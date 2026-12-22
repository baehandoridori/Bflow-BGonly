/**
 * 이 PC 의 사무실과 함께 보는 사무실을 맞추는 줄 — 배치 · 그림 · 내 책상 · 내 캐릭터. React · three · DOM 이 없고, 서버와 파일은
 * 다리(OfficeSceneBridge)로, 화면의 store 는 OfficeSceneHost 로만 만진다(시계와 요청 번호도 밖에서 받을 수 있다 — 테스트).
 *
 * 원칙 하나: **확실하지 않으면 덮지 않고 묻고, 덮기 전에 반드시 남긴다.**
 *  - 주인은 늘 이 PC 의 파일로 바로 열고(여기는 그 뒤에 견준다) 손님은 서버의 것을 다 받은 뒤에 연다.
 *  - 배치를 어떻게 할지는 decideOfficeScene 하나가 정한다(설계 3.4 의 표). 번호만으로는 '누가 고쳤나'를 알 수 없어 내용의 표식
 *    (officeMark)을 함께 본다: 지금 이 PC 의 것 · 마지막으로 맞춘 것 · 이 앱이 마지막으로 파일에 쓴 것.
 *  - 저장은 손을 멈춘 뒤 10초(늦어도 30초)에 한 번, 한 번에 하나만. **보내기 전에 요청 번호를 맞춤 표에 적는다** — 답을 잃어도 다음에
 *    그것이 내 저장이었는지 안다.
 *  - 받을 때의 순서는 그림 파일 → 배치 파일(host.applyScene 이 둘을 쓴다) → 맞춤 표. 가운데에서 꺼지면 '모르는 파일'이 되어 묻는다.
 *  - 책상과 캐릭터는 한 줄이다: 내 것이 맞춘 것과 다르면 보내고, 같은데 서버의 번호가 다르면 받는다.
 *  - 되풀이 타이머가 없다. 못 보낸 것은 다음에 바꿀 때 · retry() · signal() 에만 다시 보낸다.
 *  - 떠난 실행은 남은 것을 마저 보내지만, 같은 계정으로 다시 열면 그때부터는 새 실행만 보낸다(OfficeSyncLines).
 *  - 낙서 · 쪽지 · 나가 있는 물건(v1.162.0)은 파일에도 맞춤 표에도 적지 않는다. 쥔 번호와 다른 것만 받고, 다시 들어올 때도 사본(copy)으로 이어 쥔다.
 *
 * 부르는 쪽이 지킬 것: sceneChanged · deskChanged · avatarChanged 는 **파일에 쓴 뒤에** 부른다(달라진 것이 없으면 아무 일도 없으니 셋을 함께
 * 불러도 된다). 배치나 그림 파일을 읽지 못한 날(opened.writable · known 이 거짓)의 applyScene · applyMe 는 화면만 바꾸고 파일은 쓰지 않는다
 * (그날 화면에 올라가는 것은 화면이 그 파일에 쓰지 않는 것뿐이다).
 */
import {
  OFFICE_AVATAR_H, OFFICE_AVATAR_POSES, OFFICE_AVATAR_W, OFFICE_SAVED_ART, isOfficeBase64Of, officeArtFaces, officeArtShape, officeDeskArtNumber, parseOfficeDeskArts,
} from '../../../shared/officeArt.ts';
import type { OfficeSavedArt, OfficeSavedArtPiece, OfficeSavedAvatar } from '../../../shared/officeArt.ts';
import type { OfficeThingKey } from '../../../shared/officeDeed.ts';
import { OFFICE_SAVED_LAYOUT, parseOfficeLayout, parseOfficeMyDesk } from '../../../shared/officeLayout.ts';
import type { OfficeLayout, OfficeSavedLayout } from '../../../shared/officeLayout.ts';
import { officeKoreanDay } from '../../../shared/officeLive.ts';
import { OFFICE_SCENE_FORMAT, OFFICE_SYNC_PENDING_MAX, emptyOfficeSyncFile, officeMark } from '../../../shared/officeTogether.ts';
import type {
  OfficeAnswer, OfficeChatPage, OfficeGuestDeco, OfficeLooseRow, OfficePersonDesk, OfficeSceneSave, OfficeSceneSaved, OfficeSceneStatus, OfficeSticky, OfficeStickyPlace, OfficeSyncAnswer,
  OfficeSyncFile, OfficeSyncHave, OfficeTitle,
} from '../../../shared/officeTogether.ts';
import { createUuid } from '../../../utils/createUuid.ts';
import { officeDecoDropFloorArt, officeDecoRemoveKind, officeDecoSeated, officeDefaultDeco, officeSeatOf, sanitizeOfficeDeco } from './officeDeco.ts';
import { officeDeskFewColors } from './officeDeskPicture.ts';
import { officeDoodleCopy, officeDoodleMerge, officeDoodleOnPaper, officeDoodleRead, officeDoodleSend } from './officeDoodle.ts';
import { officeGuestDecoOf, readOfficeGuestDecoFull } from './officeGuestDeco.ts';
import type { OfficeGuestDecoRead } from './officeGuestDeco.ts';
import type { OfficeDoodle } from './officeDoodle.ts';
import type { OfficePixels } from './officePixels.ts';
import { officeTitlesKept } from './officeTitles.ts';
import type { OfficeTitles } from './officeTitles.ts';

// ─── 조각 사이의 약속(설계 3.9) ───

export interface OfficeSceneBridge {
  sync(have: OfficeSyncHave): Promise<OfficeAnswer<OfficeSyncAnswer>>;
  saveScene(save: OfficeSceneSave): Promise<OfficeAnswer<OfficeSceneSaved>>;
  saveMe(part: 'desk' | 'avatar', value: unknown): Promise<OfficeAnswer<{ version: number }>>;
  /** 칭호 하나를 정하거나(null 이면) 뗀다. 답은 칭호 전부다. 예전 실행 파일에는 없다. */
  saveTitle?(userId: string, title: OfficeTitle | null): Promise<OfficeAnswer<Record<string, OfficeTitle>>>;
  // 아래 넷도 예전 실행 파일에는 없다. owner 는 그 책상의 주인이다.
  /** fine 은 또렷한 판(v1.163.0). 예전 실행 파일은 넷째 인자를 모른다 — 그러면 서버에는 data 만 가고 또렷한 판은 비워진다. */
  saveDoodle?(owner: string, expected: number, data: string | null, fine?: string | null): Promise<OfficeAnswer<{ version: number; at: string | null; fine?: false }>>;
  addSticky?(owner: string, id: string, text: string, color: string): Promise<OfficeAnswer<OfficeSticky>>;
  removeSticky?(id: string): Promise<OfficeAnswer<{ id: string }>>;
  /** 쪽지의 자리와 크기(v1.163.0). 예전 실행 파일에는 없다. */
  addStickyAt?(owner: string, id: string, text: string, color: string, place: OfficeStickyPlace): Promise<OfficeAnswer<OfficeSticky>>;
  moveSticky?(id: string, place: OfficeStickyPlace): Promise<OfficeAnswer<OfficeSticky>>;
  setLoose?(of: OfficeThingKey, at: { x: number; z: number } | null): Promise<OfficeAnswer<{ ok: true }>>;
  /** 손님 그림 묶음(v1.164.0, null 은 다 치움). 예전 실행 파일에는 없다. */
  saveDeco?(userId: string, expected: number, value: OfficeGuestDeco | null): Promise<OfficeAnswer<{ version: number }>>;
  /** 내 '장난 받지 않기'를 계정에 적는다(v1.170.0). 예전 실행 파일에는 없다. */
  saveNoPrank?(on: boolean): Promise<OfficeAnswer<{ on: boolean }>>;
  /** 맞춤 표. 파일이 없거나 깨졌으면 null, **읽지 못했으면 던진다**(그때는 아무것도 보내지도 적지도 않는다). */
  readFile(): Promise<OfficeSyncFile | null>;
  writeFile(file: OfficeSyncFile): Promise<void>;
  /** 덮기 전에 남긴다. saved 가 null 이면 지금 본 파일을 그대로 복사한다(본 파일이 없으면 남길 것이 없으니 참). 남기지 못했으면 거짓. */
  keepOther(what: 'layout' | 'art', saved: unknown | null): Promise<boolean>;
  /** 배치 파일의 고친 때(ISO). */
  localSavedAt(): Promise<string | null>;
}

/** 화면 쪽 store 를 잇는 다리. */
export interface OfficeSceneHost {
  scene(): { layout: OfficeLayout; arts: readonly OfficeSavedArtPiece[] };
  /** 내 책상(직접 그린 소품의 그림 **전부** 포함)과 내 캐릭터(고친 적이 없으면 null). */
  me(): { desk: OfficePersonDesk; avatar: OfficeSavedAvatar | null };
  /** 화면과 파일을 받은 것으로 바꾼다. 주인이면 그림 파일 → 배치 파일까지 **쓴 뒤** 끝난다(쓰지 못하면 던진다). 손님은 화면만. arts 는 전부다. */
  applyScene(layout: OfficeLayout, arts: readonly OfficeSavedArtPiece[]): Promise<void>;
  applyMe(part: 'desk' | 'avatar', value: OfficePersonDesk | OfficeSavedAvatar | null): Promise<void>;
  /** 지금 꾸미는 중인가. 그동안은 배치를 갈아 끼우지 않는다. */
  editing(): boolean;
}

export interface OfficeScenePerson { desk: OfficePersonDesk | null; avatar: OfficeSavedAvatar | null }
/** '어느 사무실을 쓸까요'에 적을 두 쪽. here 이 PC 의 것 · there 함께 보는 것. */
export interface OfficeSceneAsk { here: { props: number; savedAt: string | null }; there: { props: number; savedAt: string | null } }

export interface OfficeSceneSyncState extends OfficeSceneStatus {
  /** failed 는 손님이 처음 받기에 실패했을 때만이다(주인은 서버가 어떻든 ready 가 된다). */
  phase: 'idle' | 'loading' | 'ready' | 'failed';
  ask: OfficeSceneAsk | null;
  /** 들어올 수 있는 사람들(나를 뺀). 저장한 적이 없거나 읽을 수 없는 것은 null. 달라진 것이 없으면 같은 객체다. */
  people: ReadonlyMap<string, OfficeScenePerson>;
  /**
   * 칭호 전부(계정 → 칭호, 나도 든다). 달라진 것이 없으면 같은 객체다. null 이면 이 서버에 칭호가 없다(옛 서버 · 아직 모른다) — 칭호의 칸을 아예
   * 보이지 않는다. 방금 정한 것은 저장되기 전부터 들어 있다.
   */
  titles: OfficeTitles | null;
  // 아래 셋은 null 이면 이 서버에 그 기능이 없다(옛 서버 · 아직 모른다). 달라진 것이 없으면 같은 객체다.
  /** 모니터의 낙서(책상의 주인 → 낙서). 지운 것도 번호와 함께 들어 있다(pixels 가 null). */
  doodles: ReadonlyMap<string, OfficeDoodle> | null;
  /** 책상에 붙은 쪽지(책상의 주인 → 붙인 차례대로). */
  stickies: ReadonlyMap<string, readonly OfficeSticky[]> | null;
  /** 밖에 나가 있는 물건 전부(오늘 것만). 읽은 뒤에 내가 적은 것은 들어 있지만, 그사이 남이 옮긴 것은 다음에 읽을 때까지 옛 자리다. */
  loose: readonly OfficeLooseRow[] | null;
  /**
   * 손님이 직접 그려 놓은 그림(사람 → 묶음, v1.164.0). 다 치운 사람은 없다. 방금 고친 것은 저장되기 전부터 들어 있다(안 되면 되돌아간다).
   * null 이면 이 서버에 그 자리가 없다(옛 서버 · 아직 모른다) — 손님의 꾸미기를 보이지 않는다. 달라진 것이 없으면 같은 객체다.
   */
  decos: ReadonlyMap<string, OfficeGuestDecoRead> | null;
  /**
   * 계정에 적힌 '장난 받지 않기'(계정 → 켬/끔, 나도 든다, v1.170.0). 적은 적 없는 사람은 없다. null 이면 이 서버에 그 자리가 없다(옛 서버 · 아직
   * 모른다) — 그때는 앱만 켠 동료의 설정을 모르는 것으로 본다(v1.169.0 과 같다). 달라진 것이 없으면 같은 객체다.
   */
  noPrank: ReadonlyMap<string, boolean> | null;
  /** 이 실행이 서버의 답을 읽은 횟수(첫 답과, loose 가 있는 답마다 — 내용이 그대로여도 는다). 0 이면 보이는 것은 지난번에 쥔 사본이다. 무대에는 이 수가 늘 때의 loose 만 준다(useOfficeThings.ts). */
  reads: number;
}

export interface OfficeSyncClock { now(): number; setTimeout(run: () => void, ms: number): unknown; clearTimeout(timer: unknown): void }

/**
 * 사무실을 다시 열 때 이어 쓰는 사본(copy() 가 주고 옵션 copy 로 돌려받는다). 손님은 scene 과 desk 로 바로 그리고 번호만 오간다.
 * **copy 로 열면 바뀐 것이 없는 한 applyScene · applyMe('desk') 가 불리지 않는다** — 부르는 쪽이 scene · desk 로 먼저 그린다.
 */
export interface OfficeSceneCopy {
  me: string;
  /** 손님이 마지막으로 받은 사무실. 주인이거나 받은 적이 없으면 null(주인은 늘 자기 파일로 연다). */
  scene: { layout: OfficeLayout; arts: readonly OfficeSavedArtPiece[] } | null;
  /** 손님의 지금 책상(직접 그린 소품의 그림까지). scene 이 null 이어도 있을 수 있다. */
  desk: OfficePersonDesk | null;
  people: ReadonlyMap<string, OfficeScenePerson>;
  /** 마지막으로 본 칭호. 앱이 켜져 있는 동안의 이 사본에만 있다(파일의 모양은 그대로다). */
  titles: OfficeTitles | null;
  /** 낙서 · 쪽지 · 나가 있는 물건도 같다. 이어받지 않으면 사무실을 드나들 때마다 낙서(한 장에 13KB)를 모두 다시 받는다. */
  doodles: OfficeSceneSyncState['doodles'];
  stickies: OfficeSceneSyncState['stickies'];
  loose: OfficeSceneSyncState['loose'];
  /** 손님 그림 묶음의 서버 번호와 본문(v1.164.0). 이 칸이 없는 사본은 다시 받는다. */
  decoTold?: ReadonlyMap<string, { version: number; deco: OfficeGuestDecoRead | null }> | null;
  /** 안쪽에서 이어 쓰는 값. 밖에서 보지 않는다. unsent: desk 는 아직 서버에 못 간 것이다. stickyMarks: 쥔 쪽지의 표식. day: loose 를 받은 날(한국). */
  inner: { body: OfficeServerBody | null; deskVersion: number; unsent: boolean; numbers: Record<string, [number, number]>; later: boolean; stickyMarks: Record<string, string>; day: string };
}

/**
 * 같은 계정의 실행들이 앱이 켜져 있는 동안 함께 보는 것(계정 id → 한 줄). 사무실을 나갔다가 바로 다시 열면 떠난 실행의 저장이 아직 나가 있을 수
 * 있다. 떠난 실행이 그 뒤로도 제가 쥔 옛것을 보내면 새 실행이 이미 저장한 것을 덮고, 새 실행은 그것을 남의 손질로 알고 조용히 받는다.
 *  - run: 맡은 실행(마지막으로 연 것). 떠난 실행은 자기가 맡은 동안에만 더 보낸다.
 *  - lost: 보냈는데 답을 모르는 내 책상 · 캐릭터. 이 저장에는 요청 번호가 없어, 나중에 서버에 나타난 것이 늦게 닿은 내 옛 저장인지 이것으로
 *    알아본다. 앱을 껐다 켜면 잊는다.
 */
export type OfficeSyncLines = Map<string, OfficeSyncLine>;
interface OfficeSyncLine { run: OfficeSceneSync | null; lost: Record<'desk' | 'avatar', OfficeUnanswered[]> }
/** 보낸 내용의 표식. flying 은 아직 나가 있는 것(답이나 실패가 곧 온다), 아니면 답을 잃은 것이다. 같은 것을 두 번 보냈으면 둘이다. */
interface OfficeUnanswered { readonly mark: string; flying: boolean }
const LINES: OfficeSyncLines = new Map();

export interface OfficeSceneSyncOptions {
  bridge: OfficeSceneBridge;
  host: OfficeSceneHost;
  me: string;
  owner: boolean;
  canSave: boolean;
  /**
   * 열 때의 파일: stored 배치 파일을 실제로 읽었다(officeDecoFile.ts) · writable 배치를 저장할 수 있다 · known 그림 파일을 확인했다
   * (officeArtFile.ts). 손님은 배치 파일을 보지 않으므로 known 만 쓴다.
   */
  opened: { stored: boolean; writable: boolean; known: boolean };
  copy?: OfficeSceneCopy | null;
  clock?: OfficeSyncClock;
  /** 요청 번호. 소문자 UUID 여야 한다(서버가 돌려주는 것과 글자로 견준다). */
  newId?: () => string;
  /** 앱은 주지 않는다(창 하나에 한 벌). PC 여러 대를 한자리에서 돌리는 테스트가 PC 마다 하나씩 준다. */
  lines?: OfficeSyncLines;
}

/** 손을 멈춘 뒤 배치를 보내기까지 / 손을 멈추지 않아도 보내는 때. */
export const OFFICE_SCENE_WAIT_MS = 10_000;
export const OFFICE_SCENE_WAIT_MAX_MS = 30_000;
/** 책상 · 캐릭터: 마지막 손질 뒤 보내기까지 / 손질이 이어져도 보내는 때. 저장 한 번이 보고 있는 모두의 다시 읽기를 부른다. */
export const OFFICE_ME_WAIT_MS = 4_000;
export const OFFICE_ME_WAIT_MAX_MS = 20_000;
/** '내 책상' 창이 열려 있는 동안에는 책상을 이만큼 모아 보낸다(창을 닫으면 바로). 저장 한 번이 그림까지 통째로 보는 사람 모두에게 내려간다. */
export const OFFICE_DESK_OPEN_WAIT_MS = 120_000;
/** 신호를 모으는 시간 / 신호 때문에 다시 읽는 사이의 가장 짧은 시간. 첫 신호는 바로(0.3초), 이어지는 신호는 모아서 5초에 한 번까지다. */
export const OFFICE_SIGNAL_WAIT_MS = 300;
export const OFFICE_SIGNAL_EACH_MS = 5_000;

export const OFFICE_SYNC_NOTES = {
  artMissing: '그림 하나를 읽지 못해 올리지 않았어요.',
  artNotReceived: '함께 보는 사무실의 그림 하나를 받지 못해 이 PC의 사무실을 그대로 뒀어요.',
  keepFailed: '남겨 두지 못해 바꾸지 않았어요.',
  applyFailed: '함께 보는 사무실을 이 PC에 저장하지 못했어요.',
  unreadable: '함께 보는 사무실을 읽지 못했어요.',
  offlineChoice: '지금은 연결이 안 돼 바꾸지 않았어요. 잠시 뒤 다시 골라 주세요.',
  offlineUpload: '지금은 연결이 안 돼 올리지 못했어요. 잠시 뒤 다시 눌러 주세요.',
  fileFailed: '이 PC에 기록을 남기지 못해 올리지 않았어요.',
  /** 서버의 글과 같다(낮은 세대의 저장을 거절할 때). 저장하기 전에 알 때 이 글을 쓴다. */
  newer: '더 새로운 버전에서 저장한 사무실이에요. 앱을 업데이트한 뒤에 꾸며 주세요.',
  guestNewer: '앱을 업데이트하면 새로 놓인 것까지 보여요.',
  deskArtMissing: '책상에 올린 그림 하나를 읽지 못해 책상을 저장하지 않았어요.',
  deskNotNoted: '이 PC에 기록을 남기지 못해 책상이 아직 저장되지 않았어요.',
  titleSignIn: '다시 로그인해야 접두사를 바꿀 수 있어요.',
  titleOffline: '연결이 끊겨 접두사를 바꾸지 못했어요. 잠시 뒤에 다시 시도해 주세요.',
  titleFailed: '접두사를 저장하지 못해 이전 값으로 되돌렸어요.',
  errandSignIn: '다시 로그인해야 저장할 수 있어요.',
  errandOffline: '연결이 안 돼 저장하지 못했어요. 잠시 뒤에 다시 해 주세요.',
  errandFailed: '저장하지 못했어요. 지금은 할 수 없어요.',
} as const;

/** 칭호('title')나 낙서 · 쪽지 · 물건('errand')이 저장되지 않은 까닭 한 줄. 서버나 앱이 까닭을 말한 것은 그 글 그대로다. */
function saveFail(what: 'title' | 'errand', answer: Exclude<OfficeAnswer<unknown>, { ok: true }>): string {
  if (answer.why === 'refused' || answer.why === 'held' || answer.why === 'conflict') return answer.message || OFFICE_SYNC_NOTES[`${what}Failed`];
  return OFFICE_SYNC_NOTES[`${what}${answer.why === 'sign-in' ? 'SignIn' : answer.why === 'offline' ? 'Offline' : 'Failed'}`];
}

// ─── 읽기와 표식 ───

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const owns = (record: object, key: string): boolean => Object.prototype.hasOwnProperty.call(record, key);
const AVATAR_BYTES = OFFICE_AVATAR_W * OFFICE_AVATAR_H * 4;

/** 배치를 견주기 전에 거치는 다듬기. 서버의 것과 이 PC 의 것을 같은 길로 다듬어야 같은 내용이 같은 표식이 된다. 배치가 아니면 null. */
export function cleanOfficeScene(value: unknown): OfficeLayout | null {
  const layout = parseOfficeLayout(value);
  return layout && sanitizeOfficeDeco({ layout, mySeat: null }).layout;
}

/** 배치와 그림의 표식. artMarks 는 그림 id → officeArtMark(그림 한 장). */
export function officeSceneMark(layout: OfficeLayout, artMarks: Readonly<Record<string, string>>): string {
  return officeMark({ layout, arts: artMarks });
}

/**
 * 그림 한 장의 표식. 옆면 · 뒷면(v1.164.0)이 없는 그림은 예전 그대로 점 자료의 표식이다 — 맞춤 표에 적어 둔 옛 표식과 같아야 아무것도 다시
 * 보내지 않는다. 있으면 셋을 함께 센다(옆면만 고쳐도 보낸다).
 */
export function officeArtMark(piece: OfficeSavedArtPiece): string {
  const faces = officeArtFaces(piece);
  return faces.side === undefined && faces.back === undefined ? officeMark(piece.data) : officeMark({ data: piece.data, ...faces });
}

/** 그림 한 장을 서버 · 파일로 내보낼 모양으로: id · data 와 있는 옆면 · 뒷면만. */
function artOut(piece: OfficeSavedArtPiece): OfficeSavedArtPiece {
  return { id: piece.id, data: piece.data, ...officeArtFaces(piece) };
}

/** 화면에 있는 배치와 그림의 표식(맞춤 표의 local 에 적는 것과 같은 길로 센다). */
export function officeSceneMarkOf(scene: ReturnType<OfficeSceneHost['scene']>): string {
  return officeSceneMark(cleanOfficeScene(scene.layout) ?? scene.layout, Object.fromEntries(scene.arts.map((piece) => [piece.id, officeArtMark(piece)])));
}

/** 모르는 값을 책상 위로 읽는다. 아무것도 없으면(빈 책상) null — 쓰는 쪽과 받는 쪽이 같은 표식을 얻게 한 가지로 적는다. */
export function readOfficeDesk(value: unknown): OfficePersonDesk | null {
  const desk = parseOfficeMyDesk(value), arts = isRecord(value) ? parseOfficeDeskArts(value.arts) : undefined;
  if (!desk && !arts) return null;
  return { items: desk?.items ?? [], ...(desk?.look ? { look: desk.look } : {}), ...(arts ? { arts } : {}) };
}

/** 모르는 값을 캐릭터 그림 네 장으로 읽는다. 한 장이라도 크기가 어긋나면 null. */
export function readOfficeAvatar(value: unknown): OfficeSavedAvatar | null {
  if (!isRecord(value) || !OFFICE_AVATAR_POSES.every((pose) => isOfficeBase64Of(value[pose], AVATAR_BYTES))) return null;
  return Object.fromEntries(OFFICE_AVATAR_POSES.map((pose) => [pose, value[pose]])) as OfficeSavedAvatar;
}

/** 배치가 쓰는 직접 그린 그림(놓은 것과 바닥에 깐 것)의 id. */
export function officeArtsUsed(layout: OfficeLayout): Set<string> {
  const used = new Set<string>();
  for (const prop of layout.props) if (officeArtShape(prop.kind)) used.add(prop.kind);
  for (const room of layout.rooms) if (room.pattern?.kind === 'art' && room.pattern.art) used.add(room.pattern.art);
  return used;
}

function isArtPiece(piece: { id: string; data: string }): boolean {
  const shape = officeArtShape(piece.id);
  return shape !== null && isOfficeBase64Of(piece.data, shape.w * shape.h * 4);
}

// ─── 판정(설계 3.4) ───

export interface OfficeSceneCase {
  /** S. 서버 배치의 번호(0 이면 올린 적이 없다). */
  server: number;
  /** 서버에 있는 내용의 표식. 본문이 오지 않았으면(번호가 맞춘 것과 같으면 오지 않는다) null. */
  serverMark: string | null;
  /** s · m. 마지막으로 맞춘 번호(없으면 0)와 그때 내용의 표식. */
  synced: number;
  syncedMark: string | null;
  /** 이 앱이 마지막으로 이 PC 의 파일에 쓴 내용의 표식. */
  localMark: string | null;
  /** L. 지금 이 PC 의 내용의 표식. */
  here: string;
  /** 서버의 마지막 저장이, 내가 보냈는데 답을 못 받은 것 가운데 하나다. */
  mine: boolean;
  opened: { stored: boolean; writable: boolean; known: boolean };
  /** 이 PC 의 것이 코드에 든 처음 배치 그대로다(직접 그린 그림도 없다). */
  isDefault: boolean;
  editing: boolean;
}

/**
 * keep 이 PC 의 것을 그대로 쓴다(꾸미는 중이라 미룬 것도 이것이다) · number 번호와 표식만 적는다 · take 조용히 서버 것 · send 조용히 올린다 ·
 * ask 묻는다 · show-only 서버 것을 보여 주기만 하고 아무 데도 쓰지 않는다(배치 파일을 읽지 못한 날).
 */
export type OfficeSceneVerdict = 'keep' | 'number' | 'take' | 'send' | 'ask' | 'show-only';

export function decideOfficeScene(at: OfficeSceneCase): OfficeSceneVerdict {
  const { server, synced, here, opened } = at;
  // 0. 이 PC 에 무엇이 있는지 모른다. 배치를 읽지 못한 날은 화면이 배치 파일에 쓰지 않으므로 서버 것을 보여 주어도 된다. 그림만 읽지 못한 날은
  //    화면이 배치 파일에 계속 쓴다 — 서버 것을 올려 두면 다음 손질이 그것으로 파일을 덮는다. 그날은 이 PC 의 것을 그대로 쓴다.
  if (!opened.writable) return server > 0 ? 'show-only' : 'keep';
  if (!opened.known) return 'keep';
  // 1. 올린 적이 없다.
  if (server === 0) return 'keep';
  // 2. 같은 내용이다.
  if (here === (at.serverMark ?? (server === synced ? at.syncedMark : null))) return 'number';
  // 3. 이 PC 에 쓸 것이 없다. 다만 이 앱에서 맞춘 뒤에 사람이 '처음 배치로'를 누른 것은 꾸민 것이다 — 조용히 되돌리면 누른 일이 사라진다.
  const bare = !opened.stored || (at.isDefault && !(at.syncedMark !== null && here === at.localMark));
  // 4. 맞춘 뒤로 손대지 않았는데 서버가 바뀌었다: 다른 PC 에서 꾸민 것이다. 그런데 그것이 내 저장이면(답을 잃은 뒤 되돌리기를 눌렀다)
  //    이 PC 의 것이 더 새것이다.
  const untouched = here === at.syncedMark && server !== synced;
  if (bare || (untouched && !at.mine)) return at.editing ? 'keep' : 'take';
  // 5. 이 앱이 남긴 '아직 못 보낸 것'이다.
  if (here === at.localMark && (server === synced || at.mine)) return 'send';
  // 6. 그 밖은 모른다.
  return 'ask';
}

// ─── 안쪽의 모양 ───

interface OfficeHere { layout: OfficeLayout; arts: readonly OfficeSavedArtPiece[]; marks: Record<string, string>; mark: string }
interface OfficeServerBody {
  version: number; savedAt: string | null; layout: OfficeLayout; mark: string;
  /** piece 는 그 그림 한 장(옆면 · 뒷면이 있으면 그것까지 — artOut 의 모양). */
  arts: ReadonlyMap<string, { version: number; piece: OfficeSavedArtPiece; mark: string }>;
  /** 배치가 쓰거나 서버가 있다고 했는데 오지 않은 그림. */
  lacking: readonly string[];
}
type MePart = 'desk' | 'avatar';
interface PartState {
  due: number | null;
  /** 아직 보내지 않은 손질 가운데 첫 것의 때. */
  since: number | null;
  /** 이 실행에서 사람이 바꿨다(파일에서 읽은 그대로가 아니다). */
  touched: boolean;
  /** 열 때 · 받은 때 · 바꿨다고 들은 때의 내 것의 표식. 이것과 다르면 사람이 바꾼 것이다. */
  seen: string;
  /** 서버가 거절한 내용의 표식. 값이 바뀔 때까지 다시 보내지 않는다. */
  refused: string | null;
  /** 보냈는데 답을 모르는 것들(OfficeSyncLines 의 것 그대로 — 나갔다 다시 열어도 이어진다). */
  readonly lost: OfficeUnanswered[];
  /** 서버의 번호. */
  server: number;
}

const NO_PEOPLE: ReadonlyMap<string, OfficeScenePerson> = new Map();
const NOBODY: OfficeScenePerson = Object.freeze({ desk: null, avatar: null });
const CLOCK: OfficeSyncClock = {
  now: () => Date.now(), setTimeout: (run, ms) => globalThis.setTimeout(run, ms), clearTimeout: (timer) => { globalThis.clearTimeout(timer as ReturnType<typeof setTimeout>); },
};
/** 충돌이 잇달아 날 때 사람의 손 없이 다시 해 보는 횟수. */
const MAX_CONFLICTS = 2;

/** 달라진 것이 없으면 앞의 모음 그대로(같은 객체라야 무대가 다시 짓지 않는다). */
function sameOr<T>(before: ReadonlyMap<string, T> | null, next: ReadonlyMap<string, T>): ReadonlyMap<string, T> {
  return before && before.size === next.size && [...next].every(([id, one]) => before.get(id) === one) ? before : next;
}

async function safely<T>(run: () => Promise<OfficeAnswer<T>>): Promise<OfficeAnswer<T>> {
  try { return await run(); } catch { return { ok: false, why: 'offline', message: '' }; }
}

// ─── 맞추기 ───

export class OfficeSceneSync {
  /** 채팅이 함께 온 답이 있으면 부른다(start 에 번호를 준 때). */
  onChat?: (page: OfficeChatPage) => void;

  private readonly bridge: OfficeSceneBridge;
  private readonly host: OfficeSceneHost;
  private readonly me: string;
  private readonly owner: boolean;
  private readonly canSave: boolean;
  private readonly clock: OfficeSyncClock;
  private readonly newId: () => string;
  private readonly opened: OfficeSceneSyncOptions['opened'];
  private readonly listeners = new Set<() => void>();
  private state: OfficeSceneSyncState;

  private phase: OfficeSceneSyncState['phase'] = 'idle';
  private file: OfficeSyncFile = emptyOfficeSyncFile();
  /** 맞춤 표를 읽었다. 읽지 못했으면 아무것도 적지도 보내지도 않는다(모르는 채로 덮지 않는다). */
  private loaded = false;
  /** 파일에 적을 것이 있다 / 지금 적는 일. */
  private fileRev = 0;
  private writing: Promise<boolean> | null = null;

  /** 이 PC 에 배치가 있다: 파일에서 읽었거나, 이 실행에서 바꿨거나, 받아 썼다. */
  private stored: boolean;
  /** 지금 이 PC 의 것은 이 앱이 만든 것이다. 거짓이면 다른 것(옛 버전 · 개발용 앱 · 사람의 손)이 고쳐 쓴 파일이다. */
  private own = true;
  /** 이 PC 의 표식: 열었을 때 · 마지막으로 본 것 · 마지막으로 '파일에 썼다'고 들은 것(파일에 쓰는 동안 판정이 먼저 볼 수 있다). */
  private openedMark = '';
  /** seen() 으로 먼저 적어 두었다(start 가 쓰고 지운다). */
  private noted = false;
  private lastMark = '';
  private toldMark = '';
  private readonly artMarks = new Map<string, { data: string; side?: string; back?: string; mark: string }>();
  private defaultMarks: ReadonlySet<string> | null = null;

  private server: { version: number; format: number; savedAt: string | null; mine: boolean } | null = null;
  private body: OfficeServerBody | null = null;
  /** 화면에 보여 준 서버 배치의 번호(손님 · 보여 주기만 하는 주인). */
  private shown = 0;
  private ask: OfficeSceneAsk | null = null;
  private later = false;
  /** 꾸미는 중이라 미룬 판정이 있다. */
  private put = false;
  private sending = false;
  private raiseFailed = false;
  /** 답을 잃은 저장이 있어, 되돌려 같아졌어도 서버가 어떤지 모른다. */
  private unsure = false;
  private refused: string | null = null;
  private conflicts = 0;

  private readonly parts: Record<MePart, PartState>;
  /** 소품을 그리는 중이다(holdDesk): 그동안 책상을 보낼 때는 '아직 모른다'(Infinity)로 둔다. */
  private drawing = false;
  /** '내 책상' 창이 열려 있다(deskOpen). */
  private arranging = false;
  /** 이 실행에서 서버의 내 책상을 본문으로 한 번 견줘 봤다 — 또렷한 그림이 거기에만 남아 있을 수 있다(held). */
  private fineSeen = false;
  /** 손님: 화면에 있는 책상이 맞춘 번호의 것이다(본문을 다시 받지 않아도 된다). */
  private deskVersion = 0;
  private readonly cache = new Map<string, OfficeScenePerson>();
  private numbers: Record<string, [number, number]> = {};
  private people: ReadonlyMap<string, OfficeScenePerson> = NO_PEOPLE;

  /** 칭호: 서버가 마지막으로 말한 것 · 정했지만 아직 저장되지 않은 것(차례대로) · 그 둘을 겹친, 화면에 보이는 것. */
  private toldTitles: OfficeTitles | null = null;
  private readonly wishes: { userId: string; title: OfficeTitle | null; done(failed: string): void }[] = [];
  private titles: OfficeTitles | null = null;

  /** 낙서 · 쪽지 · 나가 있는 물건(null 이면 이 서버에 없다)과 쥔 쪽지의 표식. 서버에 적을 일은 errands 에 차례대로 선다. */
  private doodles: ReadonlyMap<string, OfficeDoodle> | null = null;
  private stickies: ReadonlyMap<string, readonly OfficeSticky[]> | null = null;
  private stickyMarks: Record<string, string> = {};
  private loose: readonly OfficeLooseRow[] | null = null;
  /** loose 가 어느 날의 것인지(한국). */
  private looseDay = '';
  private reads = 0;
  private readonly errands: (() => Promise<void>)[] = [];
  /** 손님 그림 묶음: 서버가 마지막으로 말한 것(사람 → 번호와 본문, null 이면 이 서버에 없다) · 아직 저장되지 않은 고침(차례대로) · 둘을 겹친 것. */
  private decoTold: Map<string, { version: number; deco: OfficeGuestDecoRead | null }> | null = null;
  private readonly decoWishes = new Map<string, ((deco: OfficeGuestDecoRead | null) => OfficeGuestDecoRead | null)[]>();
  private decos: ReadonlyMap<string, OfficeGuestDecoRead> | null = null;
  /** 계정에 적힌 '장난 받지 않기'(서버가 마지막으로 말한 것 — 내가 적은 것은 답이 온 뒤에 든다). null 이면 이 서버에 없다. */
  private noPrank: ReadonlyMap<string, boolean> | null = null;

  private readonly notes = { scene: '', desk: '', avatar: '' };
  private chatAfter: number | undefined;
  private choice: 'here' | 'there' | null = null;
  private raising = false;
  private syncDue: number | null = null;
  /** 신호 때문에 마지막으로 읽은(또는 읽기로 한) 때. */
  private signalled = -Infinity;
  private sceneDue: number | null = null;
  private sceneSince: number | null = null;
  private timer: unknown = null;
  private pumping: Promise<void> | null = null;
  private starting: Promise<void> | null = null;
  private started: (() => void) | null = null;
  private disposed = false;
  private readonly line: OfficeSyncLine;
  /** 내가 넘겨받은 앞의 실행. 서버를 한 번 읽을 때까지만 쥔다. */
  private before: OfficeSceneSync | null = null;
  /** 떠날 때의 값. 떠난 뒤에는 화면의 store 를 보지 않는다(다음에 연 사무실의 것일 수 있다). */
  private last: { scene: ReturnType<OfficeSceneHost['scene']>; me: ReturnType<OfficeSceneHost['me']> } | null = null;

  constructor(options: OfficeSceneSyncOptions) {
    const { copy, lines = LINES } = options;
    this.bridge = options.bridge; this.host = options.host;
    this.me = options.me; this.owner = options.owner; this.canSave = options.canSave;
    this.opened = options.opened; this.stored = options.opened.stored;
    this.clock = options.clock ?? CLOCK;
    this.newId = options.newId ?? createUuid;
    this.line = lines.get(options.me) ?? { run: null, lost: { desk: [], avatar: [] } };
    lines.set(options.me, this.line);
    this.parts = { desk: newPart(this.line.lost.desk), avatar: newPart(this.line.lost.avatar) };
    if (copy && copy.me === options.me) {
      this.people = copy.people; this.later = copy.inner.later;
      this.toldTitles = this.titles = this.off() ? null : copy.titles;
      if (!this.off()) {
        this.doodles = copy.doodles; this.stickies = copy.stickies; this.stickyMarks = { ...copy.inner.stickyMarks };
        if (copy.decoTold) { this.decoTold = new Map(copy.decoTold); this.dressDecos(); }
        // 물건은 날이 바뀌면 제자리다: 어제의 자리를 잠깐이라도 보이지 않는다.
        this.looseDay = officeKoreanDay(this.clock.now());
        this.loose = copy.loose && copy.inner.day !== this.looseDay ? [] : copy.loose;
      }
      for (const [id, person] of copy.people) this.cache.set(id, person);
      // 명단 밖이던 사람의 번호는 잇지 않는다(본문을 쥐고 있지 않다).
      this.numbers = Object.fromEntries(Object.entries(copy.inner.numbers).filter(([id]) => this.cache.has(id)));
      if (!options.owner) {
        this.body = copy.inner.body; this.shown = copy.inner.body?.version ?? 0; this.deskVersion = copy.inner.deskVersion;
        // 맞춤 표에 적지 못한 날에는 이 사본에만 있다.
        if (copy.inner.unsent) this.file.desk.unsent = copy.desk;
      }
    }
    this.state = this.look();
  }

  readonly getState = (): OfficeSceneSyncState => this.state;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  // ─── 밖에서 부르는 것 ───

  /**
   * 지금 화면에 있는 것을 '열었을 때의 것'으로 적어 둔다. start 가 스스로 하는 일이고, **열고 나서 한참 뒤에 start 할 때만** 먼저 부른다(붙기를
   * 기다린다 · 출입의 답이 늦다). 부르지 않으면 그사이 사람이 바꾼 것까지 '열었을 때의 것'이 되어, 이 앱이 고친 파일을 모르는 파일로 안다.
   */
  seen(): void {
    if (this.noted || this.starting || this.off()) return;
    this.noted = true;
    this.note();
  }

  /** 맞춤 표를 읽고 서버와 한 번 맞춘다. 받은 것을 화면에 넣은 뒤 끝난다(못 보낸 것을 올리는 일은 기다리지 않는다). 실패해도 던지지 않는다. */
  start(chatAfter?: number): Promise<void> {
    if (this.starting && this.phase !== 'failed') return this.starting;
    if (chatAfter !== undefined) this.chatAfter = chatAfter;
    if (this.disposed) return Promise.resolve();
    // 개발 실행의 주인: 이 PC 의 파일로만 쓴다. 서버에 묻지도, 맞춤 표를 건드리지도 않는다.
    if (this.off()) { this.phase = 'ready'; this.publish(); this.starting = Promise.resolve(); return this.starting; }
    if (this.line.run !== this) { this.before = this.line.run; this.line.run = this; }
    const early = this.noted;
    if (!early) this.note();
    this.noted = false;
    this.phase = this.shown > 0 ? 'ready' : 'loading';
    this.starting = new Promise((resolve) => { this.started = resolve; });
    this.syncDue = this.clock.now();
    if (early) { this.sceneChanged(); this.deskChanged(); this.avatarChanged(); }
    this.publish();
    this.pump();
    return this.starting;
  }

  /** 서버의 무언가가 바뀌었다(내용 없는 신호 · 창으로 돌아옴 · 다시 붙음). 300ms 모아 한 번 읽고, 이어지는 신호는 앞의 것에서 5초 뒤에 한 번으로 모은다. */
  signal(): void {
    if (!this.running()) return;
    this.conflicts = 0;
    // 시계가 거꾸로 갔어도 5초보다 오래 기다리지 않는다.
    const now = this.clock.now(), next = Math.min(this.signalled, now) + OFFICE_SIGNAL_EACH_MS;
    if (this.syncDue === null) this.syncDue = this.signalled = Math.max(now + OFFICE_SIGNAL_WAIT_MS, next);
    this.arm();
  }

  /** '다시': 밀린 것을 지금 다시 보낸다. '나중에'로 미룬 물음도 다시 묻는다. */
  retry(): void {
    if (!this.running()) return;
    this.later = false; this.conflicts = 0; this.refused = null;
    for (const part of PARTS) this.parts[part].refused = null;
    if (this.phase === 'failed') { void this.start(); return; }
    this.syncDue = this.clock.now();
    this.pump();
  }

  /** '올리기'. 처음 한 번만이다 — 서버에 이미 있으면 판정대로 한다. */
  upload(): void {
    if (!this.running() || this.look().upload !== 'ready') return;
    this.raising = true;
    this.pump();
  }

  /** '어느 사무실을 쓸까요'의 답. */
  choose(which: 'here' | 'there' | 'later'): void {
    if (!this.running() || !this.ask) return;
    if (which === 'later') { this.later = true; this.ask = null; this.publish(); return; }
    this.choice = which;
    this.pump();
  }

  /** 배치나 직접 그린 그림을 바꿔 이 PC 에 썼다. */
  sceneChanged(): void {
    if (!this.owner || !this.running()) return;
    const here = this.here();
    if (here.mark === this.toldMark) return;
    this.lastMark = this.toldMark = here.mark;
    this.stored = true;
    if (!this.readable()) return;
    if (this.own && this.loaded) { this.file.local = here.mark; void this.persist(); }
    const now = this.clock.now();
    if (this.ask) this.ask = { ...this.ask, here: { props: here.layout.props.length, savedAt: new Date(now).toISOString() } };
    this.conflicts = 0;
    if (here.mark === this.file.scene?.mark && !this.unsure) this.sceneDue = this.sceneSince = null;
    else if (this.file.scene && !this.ask && !this.later && !this.locked() && here.mark !== this.refused) {
      this.sceneSince ??= now;
      this.sceneDue = Math.min(now + OFFICE_SCENE_WAIT_MS, this.sceneSince + OFFICE_SCENE_WAIT_MAX_MS);
    }
    this.publish();
    this.arm();
  }

  deskChanged(): void { this.meChanged('desk'); }
  /**
   * 소품을 그리는 동안(그림판이 열려 있는 동안)에는 책상을 이 PC 에만 적고 서버로는 모아 둔다 — 획마다 그림 전부가 나가지 않게. 그리기를
   * 마치면(거짓) 바로 보낸다. 모으는 중이어도 떠날 때 · 창이 가려질 때(flush · dispose)는 보낸다.
   */
  holdDesk(on: boolean): void {
    this.drawing = on;
    const { desk } = this.parts;
    if (on) { if (desk.due !== null) desk.due = Infinity; } else if (desk.due === Infinity) { desk.due = this.clock.now(); this.pump(); }
  }
  /** '내 책상' 창이 열렸다(참) · 닫혔다(거짓). 열려 있는 동안 옮긴 것은 모아 보낸다. 닫을 때 남은 것을 보내는 일은 부르는 쪽의 flush 다. */
  deskOpen(on: boolean): void { this.arranging = on; }
  avatarChanged(): void { this.meChanged('avatar'); }

  /**
   * 내 '장난 받지 않기'를 계정에 적는다(v1.170.0 — 사무실을 안 보고 앱만 켠 동안에도 남의 화면이 알게). 읽기와 같은 줄에 서므로 옛 답이 방금 적은
   * 것을 덮지 않는다. 됐으면 빈 글, 안 됐으면 까닭 한 줄(부르는 쪽은 알리지 않는다 — 이 PC 의 설정과 사무실 안의 표시는 그대로 쓴다).
   */
  setNoPrank(on: boolean): Promise<string> {
    const save = this.bridge.saveNoPrank;
    if (!save || !this.mayWrite()) return Promise.resolve(OFFICE_SYNC_NOTES.errandFailed);
    return this.jot(() => save(on), (told) => { this.noPrank = sameOr(this.noPrank, new Map(this.noPrank ?? []).set(this.me, told.on)); });
  }

  /** 칭호를 정하거나(null 이면) 뗀다. 화면이 먼저 바뀌고, 저장이 안 되면 되돌린 뒤 까닭 한 줄을 준다(됐으면 빈 글). 누구의 것을 정할 수 있는지는 서버가 정한다. */
  setTitle(userId: string, title: OfficeTitle | null): Promise<string> {
    if (!this.running() || !this.canSave || !this.titles || !this.bridge.saveTitle) return Promise.resolve(OFFICE_SYNC_NOTES.titleFailed);
    return new Promise((done) => {
      this.wishes.push({ userId, title, done });
      this.dress();
      this.publish();
      this.pump();
    });
  }

  // ─── 낙서 · 쪽지 · 나간 물건(v1.162.0) ─── 모두 저장이 끝나면 풀리는 약속이고, 됐으면 빈 글 · 안 됐으면 보일 한 줄을 준다.

  /** owner 의 모니터에 건다. base 는 그리기 시작할 때 걸려 있던 것. 그사이 남이 걸었으면 내가 바꾼 점만 얹어 걸고 그 사람을 over 로 알린다. */
  drawDoodle(owner: string, mine: OfficePixels, base: { version: number; pixels: OfficePixels | null }): Promise<{ failed: string; over: string | null }> {
    const save = this.bridge.saveDoodle, drawn = officeDoodleCopy(mine), no = { failed: OFFICE_SYNC_NOTES.errandFailed as string, over: null };
    if (!save || !this.doodles || !this.mayWrite()) return Promise.resolve(no);
    return this.errand(async () => {
      for (let again = false; ; again = true) {
        const now = this.doodles?.get(owner) ?? null, version = now?.version ?? 0, moved = version !== base.version;
        // 남의 것이 옛 앱의 낙서(어두운 종이)면 종이째 얹는다 — 그 사람이 본 그대로(그리는 판과 같다 — officeSpotDraft).
        const next = moved ? officeDoodleMerge(base.pixels, drawn, officeDoodleOnPaper(now)) : drawn, sent = officeDoodleSend(next) ?? officeDoodleSend(officeDeskFewColors(next));
        if (sent === null) return no;
        const answer = await safely(() => save(owner, version, sent.data, sent.fine));
        if (answer.ok) {
          // 본문까지 바로 쥔다: 이 저장이 부른 다시 읽기가 방금 보낸 것을 또 받지 않게. 서버가 또렷한 판 없이 걸었으면(fine: false — 그 서버 글 앞)
          // 서버와 같게 data 만 쥔다: 그린 사람만 또렷한 판을 쥐면 남들과 다른 그림을 보고, 이어 그리면 그것이 서버의 것을 덮는다.
          const hung = officeDoodleRead(sent.data, answer.value.fine === false ? null : sent.fine);
          this.hangDoodle(owner, { version: answer.value.version, by: this.me, at: answer.value.at ?? '', pixels: hung.pixels, ...(hung.dark ? { dark: true } : {}) });
          return { failed: '', over: moved && now?.pixels && now.by !== this.me ? now.by : null };
        }
        if (answer.why === 'conflict' && !again && await this.sync()) continue;
        // 답을 잃었으면 저장은 됐을 수 있다: 서버의 것을 한 번 다시 읽는다.
        if (answer.why === 'offline') this.signal();
        return { failed: saveFail('errand', answer), over: null };
      }
    }, no);
  }
  /** 지금 보이는 낙서를 지운다. 그사이 남이 새로 그렸으면 지우지 않고 그렇게 알린다. */
  eraseDoodle(owner: string): Promise<string> {
    const save = this.bridge.saveDoodle, seen = this.doodles?.get(owner)?.version ?? 0;
    if (!save || !this.doodles || !this.mayWrite()) return Promise.resolve(OFFICE_SYNC_NOTES.errandFailed);
    return this.jot(() => save(owner, seen, null), ({ version, at }) => this.hangDoodle(owner, { version, by: this.me, at: at ?? '', pixels: null }));
  }
  /**
   * 쪽지 한 장을 붙인다. place 가 있으면 모니터 그림의 그 자리 · 그 크기로(v1.163.0). 서버에 그 함수가 아직 없으면(not-ready)
   * 같은 번호로 자리 없이 붙인다 — 쪽지는 지금처럼 차례대로 놓인다.
   */
  stick(owner: string, text: string, color: string, place?: OfficeStickyPlace): Promise<string> {
    const add = this.bridge.addSticky, at = this.bridge.addStickyAt, id = this.newId();
    if (!add || !this.stickies || !this.mayWrite()) return Promise.resolve(OFFICE_SYNC_NOTES.errandFailed);
    const save = place && at
      ? async () => { const answer = await at(owner, id, text, color, place); return !answer.ok && answer.why === 'not-ready' ? add(owner, id, text, color) : answer; }
      : () => add(owner, id, text, color);
    return this.jot(save, (paper) => this.paste(owner, [...(this.stickies?.get(owner) ?? []).filter((one) => one.id !== paper.id), paper]));
  }
  /** 붙은 쪽지를 옮기거나 크기를 바꾼다(v1.163.0). 그사이 떨어졌으면 다시 읽는다. */
  moveSticky(id: string, place: OfficeStickyPlace): Promise<string> {
    const move = this.bridge.moveSticky;
    if (!move || !this.stickies || !this.mayWrite()) return Promise.resolve(OFFICE_SYNC_NOTES.errandFailed);
    return this.jot(() => move(id, place), (paper) => {
      for (const [owner, papers] of this.stickies ?? []) if (papers.some((one) => one.id === paper.id)) this.paste(owner, papers.map((one) => (one.id === paper.id ? paper : one)));
    });
  }
  unstick(id: string): Promise<string> {
    const remove = this.bridge.removeSticky;
    if (!remove || !this.stickies || !this.mayWrite()) return Promise.resolve(OFFICE_SYNC_NOTES.errandFailed);
    return this.jot(() => remove(id), () => {
      for (const [owner, papers] of this.stickies ?? []) if (papers.some((one) => one.id === id)) this.paste(owner, papers.filter((one) => one.id !== id));
    });
  }
  /** 물건의 바닥 자리를 적는다. at 이 null 이면 제자리로 돌아갔다. */
  setLoose(of: OfficeThingKey, at: { x: number; z: number } | null): Promise<string> {
    const set = this.bridge.setLoose;
    if (!set || !this.loose || !this.mayWrite()) return Promise.resolve(OFFICE_SYNC_NOTES.errandFailed);
    const cents = (value: number) => Math.round(value * 100) / 100 + 0;
    return this.jot(() => set(of, at), () => {
      // 자정을 넘겨 처음 적는 것이면 쥔 목록은 어제의 것이다: 이어 쥐면 제자리로 간 물건이 바닥에 다시 나타난다.
      const day = officeKoreanDay(this.clock.now()), others = day !== this.looseDay ? [] : (this.loose ?? []).filter((row) => of.some((part, n) => row[n] !== part));
      this.looseDay = day;
      this.loose = at ? [...others, [...of, cents(at.x), cents(at.z)]] : others;
    });
  }

  /**
   * 손님 그림 묶음을 고친다(v1.164.0). change 는 지금 보이는 것을 받아 새것을 준다(null 은 다 치움) — 화면에는 바로 보이고, 저장은 줄을 서서
   * 한 번에 하나만 간다(잇달아 고친 것은 한 번에 실린다). 그사이 다른 곳에서 바뀌었으면(PT409) 다시 읽고 고침을 다시 얹어 한 번 더 보낸다.
   * 안 되면 서버의 것으로 되돌리고 한 줄을 준다. 남의 것(user)은 사무실의 주인만 고친다 — 서버가 정한다.
   */
  /** 손님 그림 묶음을 고칠 수 있는가(서버에 그 자리가 있고, 적을 수 있다). */
  canSaveDeco(): boolean { return !!this.bridge.saveDeco && this.decoTold !== null && this.mayWrite(); }
  saveDeco(user: string, change: (deco: OfficeGuestDecoRead | null) => OfficeGuestDecoRead | null): Promise<string> {
    const save = this.bridge.saveDeco;
    if (!save || !this.decoTold || !this.mayWrite()) return Promise.resolve(OFFICE_SYNC_NOTES.errandFailed);
    this.decoWishes.set(user, [...(this.decoWishes.get(user) ?? []), change]);
    this.dressDecos();
    this.publish();
    return this.errand(async () => {
      for (let conflicts = 0; ;) {
        const wishes = this.decoWishes.get(user) ?? [];
        // 앞의 저장이 이것까지 실어 갔다.
        if (wishes.length === 0) return '';
        const told = this.decoTold?.get(user), value = wishes.reduce<OfficeGuestDecoRead | null>((cur, one) => one(cur), told?.deco ?? null);
        const sent = value && officeGuestDecoOf(value.arts, value.items);
        const answer = await safely(() => save(user, told?.version ?? 0, sent));
        if (answer.ok) {
          const left = (this.decoWishes.get(user) ?? []).slice(wishes.length);
          if (left.length > 0) this.decoWishes.set(user, left); else this.decoWishes.delete(user);
          if (this.decoTold) this.decoTold = new Map(this.decoTold).set(user, { version: answer.value.version, deco: sent && { arts: value!.arts, items: sent.items } });
          this.dressDecos();
          if (left.length === 0) return '';
          continue;
        }
        if (answer.why === 'conflict' && conflicts++ === 0 && await this.sync()) continue;
        this.decoWishes.delete(user);
        this.dressDecos();
        // 답을 잃었으면 저장은 됐을 수 있다: 서버의 것을 한 번 다시 읽는다.
        if (answer.why === 'offline') this.signal();
        return saveFail('errand', answer);
      }
    }, OFFICE_SYNC_NOTES.errandFailed);
  }

  /** 꾸미기를 끝냈다: 모으던 것을 바로 보내고, 미뤄 둔 판정을 다시 한다. */
  editingEnded(): void {
    if (!this.running()) return;
    if (this.put) this.syncDue = this.clock.now();
    this.flush();
  }

  /** 떠날 때 · 창이 가려질 때 · 내 책상이나 캐릭터 패널을 닫을 때 · 앱을 끌 때: 모으던 것을 바로 보낸다. 모으던 것이 없으면 아무 일도 없다. 다 보내면 끝나는 약속을 준다. */
  flush(): Promise<void> | undefined {
    if (!this.running()) return undefined;
    const now = this.clock.now();
    if (this.sceneDue !== null) this.sceneDue = now;
    for (const part of PARTS) if (this.parts[part].due !== null) this.parts[part].due = now;
    this.pump();
    return this.pumping ?? undefined;
  }

  /** 다시 열 때 이어 쓸 사본. 부르는 쪽이 한 벌만 쥐고 있다가 같은 계정으로 다시 열 때 옵션 copy 로 준다. */
  copy(): OfficeSceneCopy {
    const body = this.owner ? null : this.body, unsent = this.file.desk.unsent;
    return {
      me: this.me, scene: body && this.drawn(body),
      desk: this.owner ? null : unsent !== undefined ? readOfficeDesk(unsent) : readOfficeDesk((this.last?.me ?? this.host.me()).desk),
      people: this.people, titles: this.titles, doodles: this.doodles, stickies: this.stickies, loose: this.loose, decoTold: this.decoTold,
      inner: {
        body, deskVersion: unsent === undefined ? this.deskVersion : 0, unsent: unsent !== undefined, numbers: { ...this.numbers }, later: this.later,
        stickyMarks: { ...this.stickyMarks }, day: this.looseDay,
      },
    };
  }

  /** 떠난다: 모으던 것을 보내고 그친다(그사이 다시 열면 남은 것은 새 실행이 보낸다). 나가 있는 저장은 끝까지 가지만 그 뒤로 화면은 건드리지 않는다. */
  dispose(): void {
    if (this.disposed) return;
    this.flush();
    if (this.running()) this.last = { scene: this.owner ? this.host.scene() : { layout: officeDefaultDeco().layout, arts: [] }, me: this.host.me() };
    this.disposed = true;
    this.listeners.clear();
    this.syncDue = null; this.choice = null; this.raising = false;
    if (this.timer !== null) { this.clock.clearTimeout(this.timer); this.timer = null; }
    this.started?.(); this.started = null;
    // 서버를 한 번도 읽지 못하고 떠난다(열자마자 닫았다): 나는 아무것도 보내지 못했으니, 앞의 실행이 제 것을 마저 보낸다.
    if (this.before && this.line.run === this) { this.line.run = this.before; this.before.pump(); }
    this.before = null;
  }

  // ─── 지금의 값 ───

  private note(): void {
    if (this.owner && !this.openedMark) this.openedMark = this.lastMark = this.toldMark = this.here().mark;
    this.parts.desk.seen = this.markOf('desk'); this.parts.avatar.seen = this.markOf('avatar');
  }

  /** 아무것도 하지 않는 실행(개발 실행의 주인). */
  private off(): boolean { return this.owner && !this.canSave; }
  private running(): boolean { return !this.disposed && !this.off() && this.starting !== null; }
  /** 떠난 뒤에 같은 계정으로 다시 열었다: 못 보낸 것은 새 실행이 파일과 맞춤 표에서 이어받았다. 나는 더 보내지도 적지도 않는다. */
  private over(): boolean { return this.disposed && this.line.run !== this; }
  /** 이 PC 의 배치 · 그림 파일을 읽었다(손님은 배치 파일을 보지 않는다). */
  private readable(): boolean { return this.opened.known && (!this.owner || this.opened.writable); }
  /** 서버의 것이 이 앱이 모르는 새 세대다: 받으면 모르는 칸이 빠지고, 보내면 서버가 거절한다. */
  private locked(): boolean { return (this.server?.format ?? 0) > OFFICE_SCENE_FORMAT; }

  private artMark(piece: OfficeSavedArtPiece): string {
    const known = this.artMarks.get(piece.id);
    if (known?.data === piece.data && known.side === piece.side && known.back === piece.back) return known.mark;
    const mark = officeArtMark(piece);
    this.artMarks.set(piece.id, { data: piece.data, side: piece.side, back: piece.back, mark });
    return mark;
  }

  private here(): OfficeHere {
    const { layout, arts } = this.last?.scene ?? this.host.scene();
    const clean = cleanOfficeScene(layout) ?? layout, marks: Record<string, string> = {};
    for (const piece of arts) marks[piece.id] = this.artMark(piece);
    return { layout: clean, arts, marks, mark: officeSceneMark(clean, marks) };
  }

  private isDefault(here: OfficeHere): boolean {
    if (here.arts.length > 0) return false;
    this.defaultMarks ??= new Set([officeDefaultDeco(), officeDecoSeated(officeDefaultDeco(), this.me, true)].map(({ layout }) => officeSceneMark(cleanOfficeScene(layout) ?? layout, {})));
    return this.defaultMarks.has(here.mark);
  }

  private valueOf(part: MePart): OfficePersonDesk | OfficeSavedAvatar | null {
    const me = this.last?.me ?? this.host.me();
    return part === 'desk' ? readOfficeDesk(me.desk) : readOfficeAvatar(me.avatar);
  }
  private markOf(part: MePart): string { return officeMark(this.valueOf(part)); }

  /**
   * 보낼 수 있는 '지금 내 것'. 없으면 null — 파일을 읽지 못했거나 이 PC 에 내 것이 없다(그때 빈 것을 내 것이라고 보내면 서버의 것이 지워진다).
   * 손님의 책상은 배치 파일이 없으므로 맞춤 표에 적어 둔 '못 보낸 것'만이 내 것이다.
   */
  private mine(part: MePart): { value: OfficePersonDesk | OfficeSavedAvatar | null; mark: string } | null {
    if (!this.readable()) return null;
    if (part === 'desk' && !this.owner) {
      const { unsent } = this.file.desk;
      if (unsent === undefined) return null;
      const value = readOfficeDesk(unsent);
      return { value, mark: officeMark(value) };
    }
    if (part === 'desk' && !this.opened.stored && !this.parts.desk.touched) return null;
    const value = this.valueOf(part);
    return part === 'avatar' && value === null ? null : { value, mark: officeMark(value) };
  }

  private look(): OfficeSceneSyncState {
    const version = this.server?.version ?? this.file.scene?.version ?? 0, note = this.notes.scene || this.notes.desk || this.notes.avatar;
    const base = {
      phase: this.phase, ask: this.ask, people: this.people, titles: this.titles, doodles: this.doodles, stickies: this.stickies, loose: this.loose,
      decos: this.decos, noPrank: this.noPrank, reads: this.reads, version, savedAt: this.server?.savedAt ?? null, note,
    };
    if (!this.owner) return { ...base, save: 'none', upload: 'off' };
    if (!this.canSave) return { ...base, save: 'none', upload: 'off' };
    let save: OfficeSceneStatus['save'], upload: OfficeSceneStatus['upload'];
    if (!this.readable()) save = 'none';
    else if (this.sending) save = 'sending';
    else if (version === 0) save = this.raiseFailed ? 'stuck' : 'none';
    else if (this.sceneDue !== null || (this.phase === 'loading' && this.lastMark !== this.file.scene?.mark)) save = 'waiting';
    else save = this.lastMark === this.file.scene?.mark ? 'saved' : 'stuck';
    if (version > 0) upload = 'done';
    else if (!this.readable()) upload = 'unread';
    else if (!this.stored) upload = 'no-file';
    else upload = this.starting && this.isDefault(this.here()) ? 'default' : 'ready';
    return { ...base, save, upload };
  }

  private publish(): void {
    if (this.disposed) return;
    const next = this.look(), before = this.state;
    if ((Object.keys(next) as (keyof OfficeSceneSyncState)[]).every((key) => next[key] === before[key])) return;
    this.state = next;
    for (const listener of [...this.listeners]) listener();
  }

  // ─── 줄 ───

  /** 가장 이른 때에 맞춰 시계를 하나만 건다. 보낼 것이 없으면 걸지 않는다. */
  private arm(): void {
    if (this.timer !== null) { this.clock.clearTimeout(this.timer); this.timer = null; }
    if (this.disposed || this.pumping) return;
    const dues = [this.syncDue, this.sceneDue, this.parts.desk.due, this.parts.avatar.due].filter((due): due is number => due !== null && due !== Infinity);
    if (dues.length === 0) return;
    this.timer = this.clock.setTimeout(() => { this.timer = null; this.pump(); }, Math.max(0, Math.min(...dues) - this.clock.now()));
  }

  /** 할 때가 된 것을 하나씩 한다. 서버와 주고받는 일은 모두 이 한 줄에 선다 — 저장이 나가 있는 동안 온 신호는 답이 온 뒤에 읽는다. */
  private pump(): void {
    if (this.pumping) return;
    this.pumping = this.turn().catch(() => undefined).then(() => {
      this.pumping = null;
      if (this.disposed && this.line.run === this) this.line.run = null;
      this.publish(); this.arm();
    });
    this.publish();
  }

  private async turn(): Promise<void> {
    for (;;) {
      // 칭호는 파일에도 맞춤 표에도 없다: 다시 연 실행이 이어받지 못하니, 정한 실행이 떠난 뒤에도 끝까지 보낸다.
      if (this.wishes.length > 0) { await this.postTitle(); this.publish(); continue; }
      // 낙서 · 쪽지 · 물건도 같다. 읽기와 같은 줄이라 옛 답이 방금 적은 것을 덮지 않는다.
      if (this.errands.length > 0) { await this.errands.shift()!(); continue; }
      if (this.over()) return;
      const now = this.clock.now(), ripe = (due: number | null): boolean => due !== null && due <= now;
      if (!this.disposed && this.choice) await this.chosen();
      else if (!this.disposed && this.raising) await this.raise();
      else if (!this.disposed && ripe(this.syncDue)) await this.sync();
      else if (ripe(this.sceneDue)) await this.sceneStep();
      else if (ripe(this.parts.desk.due)) await this.postMe('desk');
      else if (ripe(this.parts.avatar.due)) await this.postMe('avatar');
      else return;
      this.publish();
    }
  }

  // ─── 맞춤 표 ───

  private async load(): Promise<void> {
    if (this.loaded) return;
    let read: OfficeSyncFile | null;
    try { read = await this.bridge.readFile(); } catch { return; }
    if (this.disposed) return;
    const typed = this.file.desk.unsent, file = read ?? emptyOfficeSyncFile();
    this.loaded = true;
    this.file = file;
    if (this.owner) {
      // 맞춤 표가 처음이면 견줄 것이 없다. 있으면, 여는 때의 파일이 이 앱이 마지막에 쓴 것인지 본다.
      this.own = (file.scene === null && file.local === null && file.pending.length === 0) || this.openedMark === file.local;
      if (this.own) file.local = this.toldMark;
      if (this.own && this.toldMark !== this.openedMark) void this.persist();
      return;
    }
    if (typed !== undefined) {
      // 사본이 넘긴 것은 떠난 실행이 그 뒤에 마저 보냈을 수 있다. 그러면 맞춘 것이 그것이다.
      const sent = !this.parts.desk.touched && officeMark(readOfficeDesk(typed)) === file.desk.mark;
      if (!sent) { file.desk.unsent = typed; void this.persist(); }
    }
    if (file.desk.unsent === undefined) return;
    const desk = readOfficeDesk(file.desk.unsent);
    if (this.markOf('desk') !== officeMark(desk)) await this.applyMe('desk', desk);
  }

  /** 맞춤 표를 적는다. 겹쳐 부르면 마지막 것만 적힌다. **부른 때의 내용이 적힌 뒤에** 참으로 끝난다. 적지 못했으면 거짓. */
  private persist(): Promise<boolean> {
    if (!this.canSave || !this.loaded || (this.owner && !this.readable())) return Promise.resolve(false);
    this.fileRev++;
    this.writing ??= this.write();
    return this.writing;
  }
  private async write(): Promise<boolean> {
    let ok = true;
    for (let rev = -1; rev !== this.fileRev;) {
      rev = this.fileRev;
      try { await this.bridge.writeFile(structuredClone(this.file)); ok = true; } catch { ok = false; }
    }
    this.writing = null;
    return ok;
  }

  /**
   * 맞춤 표를 고쳐 적는다. 떠난 뒤라면 파일을 다시 읽어 그 위에 고친다. 그사이 사무실을 다시 열었으면 적지 않는다 — 이제 새 실행의 표다(나가 있던
   * 저장이 어떻게 됐는지는 새 실행이 서버를 읽어 안다). change 가 false 를 돌려줘도 적지 않는다.
   */
  private async amend(change: (file: OfficeSyncFile) => boolean): Promise<boolean> {
    if (!this.disposed) return change(this.file) ? this.persist() : true;
    change(this.file);
    try {
      if (this.writing) await this.writing;
      const file = await this.bridge.readFile() ?? emptyOfficeSyncFile();
      if (this.over() || !change(file)) return false;
      await this.bridge.writeFile(file);
      return true;
    } catch { return false; }
  }

  // ─── 읽기 ───

  /** 이미 가진 것의 번호와, 그 그림들(옆면 · 뒷면까지). 가진 그림은 **지금 실제로 든 것의 표식이 맞춘 표식과 같을 때만** 가진 것으로 센다. */
  private held(nothing: boolean): { have: OfficeSyncHave; data: Map<string, OfficeSavedArtPiece> } {
    const have: OfficeSyncHave = { scene: 0, pending: [...this.file.pending], arts: {}, people: { ...this.numbers } }, data = new Map<string, OfficeSavedArtPiece>();
    const { desk, avatar } = this.file;
    // 손님의 화면에 맞춘 책상이 그대로 있지 않으면(그린 소품의 그림을 잃었다) 본문을 다시 받는다.
    const shown = this.markOf('desk') === desk.mark ? this.deskVersion : 0, mine = this.mine('desk')?.value as OfficePersonDesk | null | undefined;
    // 또렷한 그림을 모르는 버전이 맞췄거나 다시 쓴 책상은 번호가 같아도 서버의 것과 다를 수 있다: 16점뿐인 그림이 있으면 한 번은 본문을 받아 견준다.
    const unsure = !this.fineSeen && !!mine?.arts?.some((art) => !art.fine);
    have.people[this.me] = [this.owner || desk.unsent !== undefined ? (mine !== undefined && !unsure ? desk.version : 0) : shown, this.mine('avatar') ? avatar.version : 0];
    if (this.chatAfter !== undefined) have.chat = this.chatAfter;
    // 쥔 것이 없어도 빈 칸을 싣는다 — 칸이 있어야 온다. 옛 서버는 모르는 칸을 보지 않는다.
    have.doodles = Object.fromEntries([...(this.doodles ?? [])].map(([id, { version }]) => [id, version]));
    have.stickies = { ...this.stickyMarks };
    have.loose = true;
    have.deco = Object.fromEntries([...(this.decoTold ?? [])].map(([id, { version }]) => [id, version]));
    // '장난 받지 않기'(v1.170.0). 작아서 늘 전부 받는다.
    have.noprank = true;
    if (nothing) return { have, data };
    if (this.body) {
      have.scene = this.body.version;
      for (const [id, art] of this.body.arts) { have.arts[id] = art.version; data.set(id, art.piece); }
    } else if (this.owner && this.file.scene && this.readable()) {
      const here = this.here();
      // 이 PC 의 것을 알면 번호만 묻는다. 모르는 파일이면 서버의 본문도 받는다 — 같은 것인지 견주고, 다르면 물을 때 보여 줘야 한다.
      if (this.stored && (this.own || here.mark === this.file.scene.mark)) have.scene = this.file.scene.version;
      for (const piece of here.arts) {
        const synced = this.file.arts[piece.id];
        if (synced && synced[1] === here.marks[piece.id]) { have.arts[piece.id] = synced[0]; data.set(piece.id, artOut(piece)); }
      }
    }
    return { have, data };
  }

  /** 서버와 한 번 맞춘다: 사람들 → 배치의 판정 → 내 책상과 캐릭터. 답을 받았으면 참. */
  private async sync(): Promise<boolean> {
    this.syncDue = null;
    await this.load();
    if (this.disposed) return false;
    // 맞춤 표를 읽지 못한 동안 손님이 놓은 것은 파일에도 서버에도 없다.
    if (!this.loaded && this.file.desk.unsent !== undefined) this.notes.desk = OFFICE_SYNC_NOTES.deskNotNoted;
    let ok = await this.read(false);
    // 배치가 쓰는 그림이 빠졌다(내 것이 그새 상했거나 답이 어긋났다): 가진 것이 없다고 하고 한 번 더 받는다.
    if (ok && this.body && this.body.lacking.length > 0 && this.body.version !== this.shown) ok = await this.read(true);
    if (this.disposed) return false;
    if (ok) {
      this.put = false;
      if (this.owner) await this.judge(false); else await this.show();
    }
    if (!this.disposed && ok) for (const part of PARTS) await this.judgeMe(part);
    this.bodies = {};
    if (ok) this.fineSeen = true;
    this.phase = this.owner || this.shown > 0 ? 'ready' : 'failed';
    this.publish();
    this.started?.(); this.started = null;
    return ok;
  }

  /** 이번 답에 실려 온 내 책상 · 내 캐릭터의 본문. */
  private bodies: { desk?: unknown; avatar?: unknown } = {};

  private async read(nothing: boolean): Promise<boolean> {
    const { have, data } = this.held(nothing), answer = await safely(() => this.bridge.sync(have));
    if (this.disposed || !answer.ok) return false;
    const { scene, arts, people, access, chat, titles, doodles, stickies, loose, deco, noprank } = answer.value;
    this.unsure = false; this.before = null;
    this.server = { version: scene.version, format: scene.format, savedAt: scene.savedAt, mine: scene.mine };
    if (scene.version === 0) this.body = null;
    else if ('layout' in scene) this.body = this.receive(scene, arts, have, data);
    else if (this.body && this.body.version !== scene.version) this.body = null;
    const mine = owns(people.now, this.me) ? people.now[this.me] : [0, 0];
    this.parts.desk.server = mine[0]; this.parts.avatar.server = mine[1];
    this.bodies = {};
    if (owns(people.desks, this.me)) this.bodies.desk = people.desks[this.me];
    if (owns(people.avatars, this.me)) this.bodies.avatar = people.avatars[this.me];
    this.meet(people, access.people);
    this.toldTitles = titles ? new Map(Object.entries(titles)) : null;
    this.dress();
    this.keepDoodles(doodles ?? null);
    this.keepStickies(stickies ?? null);
    this.keepDecos(deco ?? null);
    this.noPrank = noprank ? sameOr(this.noPrank, new Map(Object.entries(noprank))) : null;
    if (JSON.stringify(loose ?? null) !== JSON.stringify(this.loose)) this.loose = loose ?? null;
    this.looseDay = officeKoreanDay(this.clock.now());
    // 물건이 없는 서버의 같은 답은 알릴 것이 없다: 첫 답만 센다.
    if (this.loose || this.reads === 0) this.reads += 1;
    if (chat) { this.chatAfter = undefined; this.onChat?.(chat); }
    return true;
  }

  private receive(scene: OfficeSyncAnswer['scene'], arts: OfficeSyncAnswer['arts'], have: OfficeSyncHave, data: ReadonlyMap<string, OfficeSavedArtPiece>): OfficeServerBody | null {
    const layout = cleanOfficeScene(scene.layout);
    if (!layout) return null;
    // 옆면 · 뒷면은 모양이 맞는 것만 받는다(틀린 칸만 버리고 그림은 받는다 — 그 쪽에서는 앞면이 보인다).
    const came = new Map(arts.changed.filter(isArtPiece).map((piece) => [piece.id, artOut(piece)])), got = new Map<string, { version: number; piece: OfficeSavedArtPiece; mark: string }>();
    for (const [id, version] of Object.entries(arts.now)) {
      const piece = came.get(id) ?? (have.arts[id] === version ? data.get(id) : undefined);
      if (piece !== undefined) got.set(id, { version, piece, mark: officeArtMark(piece) });
    }
    const marks = Object.fromEntries([...got].map(([id, art]) => [id, art.mark]));
    return {
      version: scene.version, savedAt: scene.savedAt, layout, arts: got, mark: officeSceneMark(layout, marks),
      lacking: [...new Set([...officeArtsUsed(layout), ...Object.keys(arts.now)])].filter((id) => !got.has(id)),
    };
  }

  /** 다른 사람들. 명단에서 빠진 사람의 줄도 실려 오므로 access.people 로 거른다. 읽을 수 없는 것은 null(빈 책상 · 기본 캐릭터). */
  private meet(people: OfficeSyncAnswer['people'], allowed: readonly string[]): void {
    const numbers: Record<string, [number, number]> = {};
    for (const [id, [desk, avatar]] of Object.entries(people.now)) {
      if (id === this.me) continue;
      const held = this.numbers[id] ?? [0, 0], before = this.cache.get(id) ?? NOBODY, next = { ...before }, version: [number, number] = [held[0], held[1]];
      if (owns(people.desks, id)) { next.desk = readOfficeDesk(people.desks[id]); version[0] = desk; }
      if (owns(people.avatars, id)) { next.avatar = readOfficeAvatar(people.avatars[id]); version[1] = avatar; }
      if (version[0] !== held[0] || version[1] !== held[1]) this.cache.set(id, next);
      numbers[id] = version;
    }
    for (const id of [...this.cache.keys()]) if (!owns(numbers, id)) this.cache.delete(id);
    this.numbers = numbers;
    const next = new Map(allowed.filter((id) => id !== this.me).map((id) => [id, this.cache.get(id) ?? NOBODY]));
    if (next.size !== this.people.size || [...next].some(([id, person]) => this.people.get(id) !== person)) this.people = next;
  }

  // ─── 칭호 ───

  /** 화면에 보일 칭호: 서버의 것에 아직 저장되지 않은 것을 겹친다. 달라진 것이 없으면 같은 객체로 둔다. */
  private dress(): void {
    const next = this.toldTitles && new Map(this.toldTitles);
    if (next) for (const { userId, title } of this.wishes) { if (title) next.set(userId, title); else next.delete(userId); }
    this.titles = officeTitlesKept(this.titles, next);
  }

  /** 맨 앞의 것 하나를 보낸다. 읽기와 같은 줄에 서므로 옛 답이 새 칭호를 덮지 않는다. */
  private async postTitle(): Promise<void> {
    const wish = this.wishes[0], save = this.bridge.saveTitle;
    const answer = save ? await safely(() => save(wish.userId, wish.title)) : { ok: false as const, why: 'not-ready' as const, message: '' };
    this.wishes.shift();
    if (answer.ok) this.toldTitles = new Map(Object.entries(answer.value));
    this.dress();
    // 답을 잃었다: 저장은 됐을 수 있으니 서버의 것을 한 번 다시 읽는다.
    if (!answer.ok && answer.why === 'offline') this.signal();
    this.publish();
    wish.done(answer.ok ? '' : saveFail('title', answer));
  }

  // ─── 낙서 · 쪽지 · 나가 있는 물건 ───

  /**
   * 낙서: 본문이 온 것은 풀어 쥐고(또렷한 판이 있으면 그것, 없으면 옛 판을 키운 것), 안 온 것은 쥔 것의 번호가 같을 때만 그대로 둔다.
   * **풀 수 없는 글도 번호는 적는다** — 안 적으면 맞출 때마다 13KB(또렷한 판이 있으면 63KB)를 다시 받는다.
   */
  private keepDoodles(sent: NonNullable<OfficeSyncAnswer['doodles']> | null): void {
    if (!sent) { this.doodles = null; return; }
    const next = new Map<string, OfficeDoodle>();
    for (const [id, version] of Object.entries(sent.now)) {
      const held = this.doodles?.get(id);
      if (owns(sent.changed, id)) {
        const { pixels, dark } = officeDoodleRead(sent.changed[id].data, sent.changed[id].fine);
        next.set(id, { version, by: sent.changed[id].by, at: sent.changed[id].at, pixels, ...(dark ? { dark } : {}) });
      }
      else if (held?.version === version) next.set(id, held);
    }
    this.doodles = sameOr(this.doodles, next);
  }
  /** 쪽지: 표식이 달라진 책상의 것만 온다. 온 것이 쥔 것과 같은 내용이면 쥔 것을 그대로 둔다. */
  private keepStickies(sent: NonNullable<OfficeSyncAnswer['stickies']> | null): void {
    if (!sent) { this.stickies = null; this.stickyMarks = {}; return; }
    const next = new Map<string, readonly OfficeSticky[]>(), marks: Record<string, string> = {};
    for (const [id, mark] of Object.entries(sent.now)) {
      const held = this.stickies?.get(id), came = owns(sent.changed, id) ? sent.changed[id] : null, papers = came ?? (this.stickyMarks[id] === mark ? held : undefined);
      if (!papers) continue;
      next.set(id, held && came && JSON.stringify(held) === JSON.stringify(came) ? held : papers);
      marks[id] = mark;
    }
    this.stickies = sameOr(this.stickies, next); this.stickyMarks = marks;
  }
  /** 손님 그림 묶음: 본문이 온 것은 읽어 쥐고(읽을 수 없으면 빈 것으로 — 번호는 적는다), 안 온 것은 쥔 것의 번호가 같을 때만 그대로 둔다. */
  private keepDecos(sent: NonNullable<OfficeSyncAnswer['deco']> | null): void {
    if (!sent) { this.decoTold = null; this.dressDecos(); return; }
    const next = new Map<string, { version: number; deco: OfficeGuestDecoRead | null }>();
    for (const [id, version] of Object.entries(sent.now)) {
      const held = this.decoTold?.get(id);
      if (owns(sent.changed, id)) next.set(id, { version, deco: readOfficeGuestDecoFull(sent.changed[id]) ?? null });
      else if (held?.version === version) next.set(id, held);
    }
    this.decoTold = next;
    this.dressDecos();
  }
  /** 화면에 보일 손님 그림: 서버의 것에 아직 저장되지 않은 고침을 겹친다. */
  private dressDecos(): void {
    if (!this.decoTold) { this.decos = null; return; }
    const shown = new Map<string, OfficeGuestDecoRead>();
    for (const [id, { deco }] of this.decoTold) if (deco) shown.set(id, deco);
    for (const [id, changes] of this.decoWishes) {
      const value = changes.reduce<OfficeGuestDecoRead | null>((cur, change) => change(cur), shown.get(id) ?? null);
      if (value) shown.set(id, value); else shown.delete(id);
    }
    this.decos = sameOr(this.decos, shown);
  }
  private hangDoodle(owner: string, doodle: OfficeDoodle): void {
    if (this.doodles && this.doodles.get(owner)?.version !== doodle.version) this.doodles = new Map(this.doodles).set(owner, doodle);
  }
  /** 한 책상의 쪽지를 바꾼다. 표식은 서버가 세므로 비워 둔다 — 다음 읽기에 그 책상의 것만 다시 받는다(몇백 바이트). */
  private paste(owner: string, papers: readonly OfficeSticky[]): void {
    if (!this.stickies) return;
    const next = new Map(this.stickies);
    if (papers.length > 0) next.set(owner, papers); else next.delete(owner);
    this.stickies = next;
    delete this.stickyMarks[owner];
  }

  private mayWrite(): boolean { return this.running() && this.canSave; }
  /** 서버에 적는 일 하나를 줄에 세운다. 떠난 뒤에도 끝까지 간다(화면에 알리지는 않는다). */
  private errand<T>(run: () => Promise<T>, broken: T): Promise<T> {
    return new Promise((done) => {
      this.errands.push(async () => {
        let said = broken;
        try { said = await run(); } catch { /* 안 된 것이다 */ }
        this.publish();
        done(said);
      });
      this.pump();
    });
  }
  /** 한 번 적고, 됐으면 쥔 것을 고친다. 됐으면 빈 글, 안 됐으면 까닭 한 줄. */
  private jot<T>(save: () => Promise<OfficeAnswer<T>>, apply: (value: T) => void): Promise<string> {
    return this.errand(async () => {
      const answer = await safely(save);
      if (answer.ok) { apply(answer.value); return ''; }
      // 답을 잃었거나(저장은 됐을 수 있다) 그사이 바뀌었다: 서버의 것을 한 번 다시 읽는다.
      if (answer.why === 'offline' || answer.why === 'conflict') this.signal();
      return saveFail('errand', answer);
    }, OFFICE_SYNC_NOTES.errandFailed);
  }

  // ─── 손님의 배치 ───

  /** 화면에 낼 배치와 그림. 끝내 오지 않은 그림으로 놓은 것은 뺀다. */
  private drawn(body: OfficeServerBody): { layout: OfficeLayout; arts: OfficeSavedArtPiece[] } {
    let deco = { layout: body.layout, mySeat: null as string | null };
    for (const id of body.lacking) deco = officeDecoDropFloorArt(officeDecoRemoveKind(deco, id), id);
    return { layout: deco.layout, arts: [...body.arts.values()].map(({ piece }) => piece) };
  }

  private async show(): Promise<void> {
    this.notes.scene = this.locked() ? OFFICE_SYNC_NOTES.guestNewer : '';
    const { body } = this;
    if (!body) { if (this.server && this.server.version > 0) this.notes.scene = OFFICE_SYNC_NOTES.unreadable; return; }
    if (body.version === this.shown) return;
    const { layout, arts } = this.drawn(body);
    try { await this.host.applyScene(layout, arts); } catch { return; }
    this.shown = body.version;
  }

  // ─── 주인의 배치 ───

  private verdict(here: OfficeHere): OfficeSceneVerdict {
    const server = this.server!, { scene, local } = this.file;
    return decideOfficeScene({
      server: server.version, serverMark: this.body?.version === server.version ? this.body.mark : null, synced: scene?.version ?? 0, syncedMark: scene?.mark ?? null,
      localMark: this.own ? here.mark : local, here: here.mark, mine: server.mine,
      opened: { stored: this.stored, writable: this.opened.writable, known: this.opened.known }, isDefault: this.isDefault(here), editing: this.host.editing(),
    });
  }

  /** 판정하고 그대로 한다. 보낼 것은 now 일 때만 여기서 보내고, 아니면 보낼 때를 지금으로 잡아 둔다(모으는 중이면 그대로 둔다). */
  private async judge(now: boolean): Promise<void> {
    const server = this.server!, synced = this.file.scene?.version ?? 0;
    if (!this.loaded) return;
    if (this.locked()) { this.ask = null; this.notes.scene = OFFICE_SYNC_NOTES.newer; this.sceneDue = this.sceneSince = null; return; }
    if (server.version > 0 && server.version !== synced && this.body?.version !== server.version) { this.notes.scene = OFFICE_SYNC_NOTES.unreadable; return; }
    const here = this.here(), verdict = this.verdict(here);
    this.lastMark = here.mark;
    if (here.mark !== this.refused) this.notes.scene = '';
    if (verdict !== 'ask') this.ask = null;
    if (verdict === 'keep') {
      if (server.version > 0) { this.put = this.readable(); return; }
      // 서버가 비었다(되돌린 뒤 다시 적용한 날): 맞춘 적이 없는 것으로 돌아간다.
      if (this.file.scene) await this.amend((file) => { file.scene = null; file.arts = {}; return true; });
    } else if (verdict === 'number') await this.adopt(here.mark);
    else if (verdict === 'show-only') await this.showOnly();
    else if (verdict === 'take') await this.take(here, false);
    else if (verdict === 'ask') await this.wonder(here);
    else if (here.mark === this.refused) return;
    else if (!now) this.sceneDue ??= this.clock.now();
    else {
      if (server.version !== synced) this.rebase(here);
      await this.post(here);
    }
  }

  /** 서버의 지금 것을 '맞춘 것'이자 '이 PC 에 쓴 것'으로 적는다. */
  private async adopt(mark: string): Promise<void> {
    const { version } = this.server!, body = this.body;
    if (version === this.file.scene?.version && mark === this.file.scene.mark && mark === this.file.local) { this.settled(); return; }
    await this.amend((file) => {
      if (body) file.arts = Object.fromEntries([...body.arts].map(([id, art]) => [id, [art.version, art.mark]]));
      file.scene = { version, mark };
      file.local = mark;
      return true;
    });
    this.settled();
  }
  private settled(): void {
    this.own = true; this.body = null; this.ask = null; this.notes.scene = '';
    if (this.lastMark === this.file.scene?.mark) this.sceneDue = this.sceneSince = null;
  }

  /** 이 PC 의 것을 서버의 지금 것 위에 얹은 '아직 못 보낸 것'으로 적는다. 여기서 꺼져도 다음에 열 때 조용히 올라간다. */
  private rebase(here: OfficeHere): void {
    const body = this.body!;
    this.file.scene = { version: body.version, mark: body.mark };
    this.file.arts = Object.fromEntries([...body.arts].map(([id, art]) => [id, [art.version, art.mark]]));
    this.file.local = here.mark;
    this.own = true; this.body = null;
  }

  private async showOnly(): Promise<void> {
    const { body } = this;
    // 이 실행에서 손댄 것이 있으면(저장되지는 않는다) 그 화면을 갈아 끼우지 않는다.
    if (!body || body.version === this.shown || this.host.editing() || this.lastMark !== this.openedMark) return;
    const { layout, arts } = this.drawn(body), mine = this.opened.known ? this.here().arts : [];
    // 그림 파일은 읽은 날이면 화면이 그 파일에는 계속 쓴다: 이 PC 의 그림을 화면에서 빼지 않는다(빼면 다음에 쓸 때 파일에서도 사라진다).
    try { await this.host.applyScene(layout, [...mine, ...arts.filter(({ id }) => !mine.some((piece) => piece.id === id))]); } catch { return; }
    this.shown = body.version;
    this.lastMark = this.openedMark = this.here().mark;
  }

  private async wonder(here: OfficeHere): Promise<void> {
    const body = this.body;
    this.sceneDue = this.sceneSince = null;
    if (!body) { this.ask = null; return; }
    let savedAt: string | null = null;
    try { savedAt = await this.bridge.localSavedAt(); } catch { /* 때를 모르면 적지 않는다 */ }
    // '나중에'라고 했으면 다시 묻지 않는다(때를 읽는 사이에 골랐을 수도 있다).
    if (this.disposed || this.later) return;
    const ask: OfficeSceneAsk = { here: { props: here.layout.props.length, savedAt }, there: { props: body.layout.props.length, savedAt: body.savedAt } };
    if (officeMark(ask) !== officeMark(this.ask)) this.ask = ask;
  }

  /** 배치 파일과 그림 파일의 모양으로(내 책상과 캐릭터는 지금 것). */
  private asFiles(layout: OfficeLayout, arts: readonly OfficeSavedArtPiece[]): { layout: OfficeSavedLayout; art: OfficeSavedArt } {
    const me = this.host.me(), myDesk = parseOfficeMyDesk(me.desk), deskArts = parseOfficeDeskArts(me.desk.arts);
    return {
      layout: { version: OFFICE_SAVED_LAYOUT.version, layout, mySeat: officeSeatOf(layout, this.me), ...(myDesk ? { myDesk } : {}) },
      art: { version: OFFICE_SAVED_ART.version, avatar: readOfficeAvatar(me.avatar), arts: arts.map(artOut), colors: [], ...(deskArts ? { deskArts } : {}) },
    };
  }

  /** 이 PC 의 파일을 남긴다. 하나라도 남기지 못하면 거짓. */
  private async keep(parts: readonly ('layout' | 'art')[], saved: Partial<Record<'layout' | 'art', unknown>> = {}): Promise<boolean> {
    for (const what of parts) {
      let ok = false;
      try { ok = await this.bridge.keepOther(what, saved[what] ?? null); } catch { /* 남기지 못했다 */ }
      if (!ok) return false;
    }
    return true;
  }

  /** 서버 것으로 바꾼다. chosen 은 사람이 고른 것이다. */
  private async take(here: OfficeHere, chosen: boolean): Promise<void> {
    const body = this.body!, synced = this.file.scene;
    if (body.lacking.length > 0) { this.notes.scene = OFFICE_SYNC_NOTES.artNotReceived; return; }
    // 이 PC 의 것이 서버에 있던 그대로면 남길 것이 없다(그 위에서 다른 PC 가 이어 꾸몄다). 번호가 거꾸로 간 날은 서버가 새로 시작한 것이라
    // 그 말이 서지 않는다 — 남기고 받는다.
    const everything = chosen || (synced !== null && body.version < synced.version);
    const drawings = here.mark !== synced?.mark && here.arts.some((piece) => body.arts.get(piece.id)?.mark !== here.marks[piece.id]);
    if (everything || drawings) {
      const parts = everything ? ['layout', 'art'] as const : ['art'] as const;
      // 화면의 것을 파일에 쓰지 못한 채다: 본 배치 파일은 그 앞의 것이라 화면의 것을 남긴다(본 그림 파일도 남긴다 — 내가 만든 색은 거기에만 있다).
      const kept = here.mark === this.toldMark ? await this.keep(parts) : await this.keep(['art']) && await this.keep(parts, this.asFiles(here.layout, here.arts));
      if (!kept) { if (!this.disposed) this.notes.scene = OFFICE_SYNC_NOTES.keepFailed; return; }
      // 남기는 사이에 손을 댔거나 꾸미기를 켰으면 처음부터 다시 본다.
      if (this.disposed) return;
      if (this.host.editing() || this.here().mark !== here.mark) { this.syncDue = this.clock.now(); return; }
    }
    try { await this.host.applyScene(body.layout, [...body.arts.values()].map(({ piece }) => piece)); } catch {
      this.notes.scene = OFFICE_SYNC_NOTES.applyFailed;
      return;
    }
    if (this.disposed) return;
    this.stored = true;
    // 파일에 쓰는 사이에 사람이 또 바꿨을 수 있다(그 소식은 조금 뒤에 온다). 맞춘 표식은 **받은 것**으로 적는다: 그 뒤의 것은 아직 못 보낸 것이다.
    this.toldMark = body.mark;
    this.lastMark = this.here().mark;
    await this.adopt(body.mark);
    if (this.lastMark !== body.mark) this.sceneDue ??= this.clock.now() + OFFICE_SCENE_WAIT_MS;
  }

  private async chosen(): Promise<void> {
    const which = this.choice;
    this.choice = null;
    // 물은 뒤로 서버가 또 바뀌었을 수 있다: 다시 읽고, 그래도 물을 일이면 고른 대로 한다.
    if (!(await this.sync())) { if (!this.disposed) this.notes.scene = OFFICE_SYNC_NOTES.offlineChoice; return; }
    const here = this.here(), body = this.body;
    if (!this.ask || !body || this.host.editing() || this.locked() || this.verdict(here) !== 'ask') return;
    if (which === 'there') { await this.take(here, true); return; }
    // 서버의 그림이 다 오지 않았으면 남길 수 없다.
    if (body.lacking.length > 0) { this.notes.scene = OFFICE_SYNC_NOTES.artNotReceived; return; }
    if (!(await this.keep(['layout', 'art'], this.asFiles(body.layout, [...body.arts.values()].map(({ piece }) => piece))))) { if (!this.disposed) this.notes.scene = OFFICE_SYNC_NOTES.keepFailed; return; }
    if (this.disposed) return;
    this.ask = null; this.notes.scene = '';
    this.lastMark = this.here().mark;
    this.rebase({ ...here, mark: this.lastMark });
    this.sceneDue = this.clock.now();
  }

  // ─── 배치 보내기 ───

  private async raise(): Promise<void> {
    this.raising = false;
    if (!(await this.sync())) { if (!this.disposed) { this.raiseFailed = true; this.notes.scene = OFFICE_SYNC_NOTES.offlineUpload; } return; }
    if (this.look().upload !== 'ready') return;
    await this.post(this.here());
    this.raiseFailed = this.server?.version === 0;
    if (this.raiseFailed && !this.notes.scene) this.notes.scene = OFFICE_SYNC_NOTES.offlineUpload;
    // 올리기 전에는 보내지 않던 내 책상과 캐릭터.
    if (!this.raiseFailed && !this.disposed) for (const part of PARTS) await this.judgeMe(part);
  }

  private async sceneStep(): Promise<void> {
    this.sceneDue = this.sceneSince = null;
    if (this.disposed) {
      const here = this.here(), { scene } = this.file;
      if (scene && this.server?.version === scene.version && this.own && !this.locked() && here.mark !== scene.mark && here.mark !== this.refused) await this.post(here);
      return;
    }
    // 서버를 아직 모르거나, 답을 잃은 뒤 되돌려 같아졌다: 먼저 읽는다(보낼 것이 있으면 그 판정이 다시 잡는다).
    if (!this.server || (this.unsure && this.here().mark === this.file.scene?.mark)) await this.sync();
    else await this.judge(true);
  }

  private async post(here: OfficeHere): Promise<void> {
    const synced = { ...this.file.arts }, used = officeArtsUsed(here.layout);
    if ([...used].some((id) => !(id in here.marks) && !(id in synced))) { this.notes.scene = OFFICE_SYNC_NOTES.artMissing; return; }
    const requestId = this.newId(), unanswered = this.file.pending.slice(-OFFICE_SYNC_PENDING_MAX), expected = this.file.scene?.version ?? 0;
    const noted = await this.amend((file) => {
      if ((file.scene?.version ?? 0) !== expected) return false;
      file.pending = [...file.pending, requestId].slice(-OFFICE_SYNC_PENDING_MAX);
      return true;
    });
    if (!noted) {
      this.file.pending = this.file.pending.filter((id) => id !== requestId);
      this.notes.scene = OFFICE_SYNC_NOTES.fileFailed;
      return;
    }
    this.sending = true;
    this.publish();
    const answer = await safely(() => this.bridge.saveScene({
      expected, requestId, unanswered, format: OFFICE_SCENE_FORMAT, layout: here.layout,
      arts: here.arts.filter((piece) => synced[piece.id]?.[1] !== here.marks[piece.id]).map(artOut),
      // 배치가 아직 쓰는 그림은 이 PC 에 없어도 서버에서 지우지 않는다.
      drop: Object.keys(synced).filter((id) => !(id in here.marks) && !used.has(id)),
    }));
    this.sending = false;
    if (answer.ok) {
      const { version, savedAt, arts } = answer.value;
      await this.amend((file) => {
        if (!file.pending.includes(requestId)) return false;
        file.scene = { version, mark: here.mark };
        // 다른 것이 고쳐 쓴 파일이었어도 올린 뒤로는 내 것이다. 적지 않으면 그다음에 꾸민 것이 '모르는 것'이 되어 가지 않는다.
        if (!this.own) file.local = this.toldMark;
        file.arts = {};
        for (const [id, number] of Object.entries(arts)) {
          const mark = here.marks[id] ?? synced[id]?.[1];
          if (mark) file.arts[id] = [number, mark];
        }
        file.pending = file.pending.filter((id) => id !== requestId && !unanswered.includes(id));
        return true;
      });
      this.server = { version, format: OFFICE_SCENE_FORMAT, savedAt, mine: true };
      this.own = true; this.body = null; this.unsure = false; this.refused = null; this.conflicts = 0; this.raiseFailed = false; this.notes.scene = '';
    } else if (answer.why === 'offline') this.unsure = true;
    // 보내는 사이에 또 바꿨으면(맞춘 것으로 되돌린 것도) 한 번 더 본다.
    if (this.here().mark !== here.mark) { if (expected > 0 || answer.ok) this.sceneDue ??= this.clock.now() + (this.disposed ? 0 : OFFICE_SCENE_WAIT_MS); }
    else if (answer.ok) this.sceneDue = this.sceneSince = null;
    if (answer.ok || answer.why === 'offline') return;
    // 서버가 답한 요청은 늦게 닿을 일이 없다: 번호를 지운다.
    await this.amend((file) => { file.pending = file.pending.filter((id) => id !== requestId); return true; });
    if (answer.why === 'conflict') {
      if (++this.conflicts <= MAX_CONFLICTS) this.syncDue = this.clock.now();
    } else if (answer.why === 'refused') {
      this.refused = here.mark; this.notes.scene = answer.message;
      // 세대가 낮아 거절된 것인지는 서버의 지금 세대를 봐야 안다.
      this.syncDue = this.clock.now();
    } else if (answer.why === 'held') this.notes.scene = answer.message;
  }

  // ─── 내 책상과 캐릭터 ───

  private meChanged(part: MePart): void {
    if (!this.running()) return;
    const state = this.parts[part], value = this.valueOf(part), mark = officeMark(value);
    if (mark === state.seen) return;
    state.seen = mark; state.touched = true;
    if (part === 'desk' && !this.owner) { this.file.desk.unsent = value as OfficePersonDesk | null; void this.persist(); }
    if (this.canSave && this.readable()) {
      const now = this.clock.now();
      state.since ??= now;
      if (part === 'desk' && this.drawing) state.due = Infinity;
      else state.due = part === 'desk' && this.arranging ? state.since + OFFICE_DESK_OPEN_WAIT_MS : Math.min(now + OFFICE_ME_WAIT_MS, state.since + OFFICE_ME_WAIT_MAX_MS);
    }
    this.publish();
    this.arm();
  }

  private async applyMe(part: MePart, value: OfficePersonDesk | OfficeSavedAvatar | null): Promise<boolean> {
    try { await this.host.applyMe(part, value); } catch { return false; }
    this.parts[part].seen = officeMark(value);
    return true;
  }

  private async judgeMe(part: MePart): Promise<void> {
    const state = this.parts[part], synced = this.file[part], has = part in this.bodies, body = this.bodies[part];
    if (!this.loaded || (this.owner && !(this.server && this.server.version > 0))) return;
    const mine = this.mine(part), unsent = part === 'desk' && !this.owner && this.file.desk.unsent !== undefined;
    const ready = (): void => { if (this.canSave && state.refused !== mine?.mark) state.due ??= part === 'desk' && this.drawing ? Infinity : this.clock.now(); };
    if (state.server === 0) {
      if (mine?.value) ready();
      else if (unsent) await this.amend((file) => { delete file.desk.unsent; return true; });
      return;
    }
    const value = !has ? null : part === 'desk' ? readOfficeDesk(body) : readOfficeAvatar(body);
    // 읽을 수 없는 것이 왔다: 내 것을 빈 것으로 덮지 않는다.
    if (has && body !== null && (part === 'avatar' ? value === null : !isRecord(body))) return;
    const mark = has ? officeMark(value) : state.server === synced.version ? synced.mark : null;
    if (mark === null) return;
    // 서버의 것이 바뀌었는데, 그것이 내가 보내고 답을 모르던 것이다.
    const late = state.server !== synced.version && landed(state.lost, mark);
    if (mine && mine.mark === mark) { await this.agree(part, mark); return; }
    // 늦게 닿은 옛것이 나중 것을 덮었다: 서버의 지금 것 위에 얹은 '아직 못 보낸 것'으로 적고 다시 보낸다 — 이번에 못 보내도, 사무실을 나가도 이어진다.
    if (late) {
      // 손님의 책상은 보낸 뒤로 화면에만 있다: 맞춘 것이 거기 그대로 있을 때만 그것이 그 나중 것이다.
      if (part === 'desk' && !this.owner && !unsent && this.markOf('desk') === synced.mark) this.file.desk.unsent = this.valueOf('desk') as OfficePersonDesk | null;
      if (this.mine(part)) {
        this.file[part] = { ...this.file[part], version: state.server, mark };
        void this.persist(); ready();
        return;
      }
    }
    // 안 보낸 것은 받은 것으로 덮지 않는다. 맞춘 적이 없으면 이 실행에서 바꾼 것만 안 보낸 것이다(서버에 있으면 서버 것). 맞춘 것과 다른 데가
    // 지켜 둔 또렷한 그림뿐이면(takeMe) 그것은 안 보낸 손질이 아니다: 그새 바뀐 서버의 것을 받고, 그림은 거기서 다시 지킨다.
    const onlyFine = has && part === 'desk' && !!mine && mine.mark !== synced.mark && officeMark(withoutFine(mine.value as OfficePersonDesk | null)) === synced.mark;
    if (mine && !onlyFine && (unsent || (synced.version > 0 ? mine.mark !== synced.mark : state.touched))) {
      // 또렷한 그림을 모르는 버전이 이 PC 의 파일이나 못 보낸 책상을 다시 썼다: 서버에 남은 또렷한 그림을 이어 붙인 뒤에 본다.
      const whole = part === 'desk' ? withFine(mine.value as OfficePersonDesk | null, value as OfficePersonDesk | null) : null;
      if (whole && whole !== mine.value) {
        const now = officeMark(whole);
        // 잃은 것이 또렷한 그림뿐이었다: 손질한 것이 없으니 서버의 것을 받으면 된다.
        if (now === mark || now === synced.mark) { await this.takeMe(part, value, mark); return; }
        if (!(await this.applyMe(part, whole)) || this.disposed) return;
        if (!this.owner) { this.file.desk.unsent = whole; void this.persist(); }
      }
      ready();
      return;
    }
    // 파일을 읽지 못한 날 화면에서만 바꾼 것도 덮지 않는다.
    if (!mine && (part === 'desk' && !this.owner ? unsent : state.touched)) return;
    if (!this.readable() && !this.lends(part)) return;
    if (!has) return;
    await this.takeMe(part, value, mark);
  }

  /**
   * 파일을 읽지 못한 날, 서버의 것을 화면에만 올려 두어도 되는가. 그것이 사는 파일에 화면이 계속 쓰는 날이면 안 된다 — 다음 손질이 그것으로
   * 파일을 덮는다(캐릭터와 소품의 그림은 그림 파일에, 책상은 배치 파일에 있다. 손님은 배치 파일이 없다).
   */
  private lends(part: MePart): boolean { return !this.opened.known && (part === 'avatar' || !this.owner || !this.opened.writable); }

  private async takeMe(part: MePart, value: OfficePersonDesk | OfficeSavedAvatar | null, mark: string): Promise<void> {
    const before = this.valueOf(part), was = officeMark(before);
    if (was !== mark) {
      // 맞춘 적이 없는데 이 PC 에 다른 것이 있었다: 남기고 나서 받는다. 책상의 소품은 배치 파일에(주인), 그린 것은 그림 파일에 있다.
      if (this.file[part].version === 0 && before !== null && this.readable()) {
        const files: ('layout' | 'art')[] = part === 'avatar' ? ['art'] : [...(this.owner ? ['layout'] as const : []), ...((before as OfficePersonDesk).arts ? ['art'] as const : [])];
        if (!(await this.keep(files))) { if (!this.disposed) this.notes[part] = OFFICE_SYNC_NOTES.keepFailed; return; }
        if (this.disposed || this.markOf(part) !== was) return;
      }
      // 같은 계정의 예전 버전이 저장한 책상에는 또렷한 그림이 없다: 같은 그림이면 이 PC 의 또렷한 것을 지키고, 받은 것 위에 얹은 '아직 못 보낸 것'으로
      // 적어 다시 보낸다. 보낼 수 없는 날이면 받은 그대로 둔다.
      const whole = part === 'desk' && this.canSave && this.readable() ? withFine(value as OfficePersonDesk | null, before as OfficePersonDesk | null) : value;
      if (!(await this.applyMe(part, whole)) || this.disposed) return;
      if (whole !== value) {
        const { desk } = this.parts;
        this.file.desk = { version: desk.server, mark, ...(this.owner ? {} : { unsent: whole as OfficePersonDesk }) };
        this.notes.desk = '';
        void this.persist();
        if (desk.refused !== officeMark(whole)) desk.due ??= this.drawing ? Infinity : this.clock.now();
        return;
      }
    }
    await this.agree(part, mark);
  }

  /** 내 것과 서버의 것이 같아졌다. */
  private async agree(part: MePart, mark: string): Promise<void> {
    const { server } = this.parts[part], synced = this.file[part];
    this.notes[part] = '';
    if (part === 'desk' && !this.owner) this.deskVersion = server;
    if (synced.version === server && synced.mark === mark && !('unsent' in synced)) return;
    await this.amend((file) => { file[part] = { version: server, mark }; return true; });
  }

  private async postMe(part: MePart): Promise<void> {
    const state = this.parts[part];
    state.due = state.since = null;
    if (!this.canSave) return;
    if (!this.server || !this.loaded) { if (!this.disposed) this.syncDue ??= this.clock.now(); return; }
    const mine = this.mine(part), synced = this.file[part], guestDesk = part === 'desk' && !this.owner;
    if (!mine || (this.owner && this.server.version === 0) || state.refused === mine.mark) return;
    // 보낼 것이 없다 — 답을 잃은 저장이 있으면 서버에 무엇이 있는지 모르므로 그때는 보낸다.
    if (state.lost.length === 0 && (state.server === 0 ? mine.value === null : synced.version === state.server && synced.mark === mine.mark)) {
      if (guestDesk) await this.amend((file) => { delete file.desk.unsent; return true; });
      if (guestDesk && state.server > 0) this.deskVersion = state.server;
      return;
    }
    if (part === 'desk' && !wholeDesk(mine.value as OfficePersonDesk | null)) { this.notes.desk = OFFICE_SYNC_NOTES.deskArtMissing; return; }
    // 손님의 책상은 맞춤 표가 유일한 사본이다: 적힌 뒤에 보낸다(적지 못해도 보내기는 한다 — 서버에 있는 편이 낫다).
    let noted = true;
    if (guestDesk && !this.disposed) {
      noted = await this.persist();
      if (noted && this.notes.desk === OFFICE_SYNC_NOTES.deskNotNoted) this.notes.desk = '';
    }
    const sent: OfficeUnanswered = { mark: mine.mark, flying: true };
    state.lost.push(sent);
    const answer = await safely(() => this.bridge.saveMe(part, mine.value));
    sent.flying = false;
    if (this.over()) { this.passOn(part, sent, answer); return; }
    // 답을 들은 것은 늦게 닿을 일이 없다.
    if (answer.ok || answer.why !== 'offline') takeOut(state.lost, sent);
    if (answer.ok) {
      const { version } = answer.value;
      // 앞서 답을 잃은 것들이 이미 닿은 만큼 번호가 더 올랐으면, 늦게 올 것이 없다.
      if (version - state.server > state.lost.length) for (const one of state.lost.filter(({ flying }) => !flying)) takeOut(state.lost, one);
      state.server = version; state.refused = null; this.notes[part] = '';
      const written = await this.amend((file) => {
        const { unsent } = file.desk, newer = part === 'desk' && unsent !== undefined && officeMark(readOfficeDesk(unsent)) !== mine.mark;
        file[part] = { version, mark: mine.mark, ...(newer ? { unsent } : {}) };
        return true;
      });
      // 떠난 뒤에 적지 못했다(그사이 다시 열었거나 파일이 막혔다): 답은 들었지만 표에 없으니 다음 실행은 모른다.
      if (!written && this.disposed) { state.lost.push(sent); this.passOn(part, sent, answer); return; }
      if (guestDesk) this.deskVersion = version;
    } else if (answer.why === 'offline') { if (!noted) this.notes.desk = OFFICE_SYNC_NOTES.deskNotNoted; }
    else if (answer.why === 'refused') { state.refused = mine.mark; this.notes[part] = answer.message; }
    else if (answer.why === 'held') this.notes[part] = answer.message;
  }

  /**
   * 떠난 실행의 저장이 끝났는데 표에 적지 못한다(다시 열었거나 파일이 막혔다). 새 실행이 이미 그 뒤의 것까지 맞췄으면 지난 일이고, 아니면 지금
   * 서버에 이 옛것이 있을 수 있으니 알아보게 남겨 두고 읽게 한다.
   */
  private passOn(part: MePart, sent: OfficeUnanswered, answer: OfficeAnswer<{ version: number }>): void {
    const { run, lost } = this.line;
    if (!answer.ok) { if (answer.why !== 'offline') takeOut(lost[part], sent); return; }
    if (run && run.file[part].version >= answer.value.version) takeOut(lost[part], sent); else run?.signal();
  }
}

const PARTS: readonly MePart[] = ['desk', 'avatar'];

function newPart(lost: OfficeUnanswered[]): PartState {
  return { due: null, since: null, touched: false, seen: '', refused: null, lost, server: 0 };
}

function takeOut(list: OfficeUnanswered[], one: OfficeUnanswered): void {
  const at = list.indexOf(one);
  if (at >= 0) list.splice(at, 1);
}

/**
 * 서버에 나타난 이 내용이 답을 모르던 것인가. 그러면 하나를 지운다(두 번 닿을 일은 없다). 같은 것이 아직 나가 있으면 어느 쪽이 닿았는지 모르니
 * 두고, 그 답이 올 때 지운다.
 */
function landed(list: OfficeUnanswered[], mark: string): boolean {
  const same = list.filter((one) => one.mark === mark);
  if (!same.some(({ flying }) => flying)) takeOut(list, same[0]);
  return same.length > 0;
}

/**
 * 또렷한 그림(fine)을 잃은 책상에 from 의 것을 되돌려 붙인다. 잃은 것이 없으면 desk 그대로다. 이름과 16점 그림이 글자까지 같을 때만이다 — 이 버전은
 * 또렷한 그림을 떼는 일이 없으니, 16점이 같은데 또렷한 것만 없으면 그것을 모르는 버전이 다시 쓴 것이고, 그 버전에서 고친 그림은 16점이 다르다.
 */
function withFine(desk: OfficePersonDesk | null, from: OfficePersonDesk | null): OfficePersonDesk | null {
  const had = new Map(from?.arts?.map((art) => [art.id, art]));
  let back = false;
  const arts = desk?.arts?.map((art) => {
    const { data, fine } = had.get(art.id) ?? {};
    if (art.fine || !fine || data !== art.data) return art;
    back = true;
    return { ...art, fine };
  });
  return desk && back ? { ...desk, arts } : desk;
}
/** 또렷한 그림을 뗀 책상 — 그것을 모르는 버전이 저장하는 모양이다. */
function withoutFine(desk: OfficePersonDesk | null): OfficePersonDesk | null {
  return desk?.arts ? { ...desk, arts: desk.arts.map(({ id, data }) => ({ id, data })) } : desk;
}

/** 책상에 올린 직접 그린 소품의 그림이 모두 함께 있다. */
function wholeDesk(desk: OfficePersonDesk | null): boolean {
  const drawn = new Set(desk?.arts?.map((piece) => piece.id));
  return (desk?.items ?? []).every((item) => officeDeskArtNumber(item.kind) === null || drawn.has(item.kind));
}
