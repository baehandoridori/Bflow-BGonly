/**
 * 사무실 '같이 있기'(2단계)의 공용 규격 — 메인(서버와 말하기) · 화면(그리기) · 미리보기(가짜 서버)가 같이 쓰는 모양과 읽는 법.
 * three 도 DOM 도 Node 도 모른다.
 *
 * 규칙의 정본은 서버 글이다: DEVLOG/migrations/2026-12-14-office-together.sql. 여기의 모양은 그 글의 함수들이 실제로 주고받는 것이고,
 * 둘이 어긋나면 서버 글이 맞다(tests/officeTogetherDatabase.test.ts 가 서버의 답을 아래의 읽는 함수에 넣어 본다).
 *
 * src/shared 끼리는 서로 가져오지 않는다(메인의 빌드와 테스트가 확장자를 다르게 읽는다). 그래서 배치 · 책상 · 캐릭터 그림은 여기서
 * unknown 이나 적힌 모양으로만 두고, 낱낱의 검사는 쓰는 쪽이 officeLayout.ts · officeArt.ts 의 parse… 로 한다.
 */

// ─── 사람과 한도 ───

/** 사무실의 주인(한솔)의 계정 id. 서버의 office_owner_id() 와 featureFlag.ts 의 PLAYGROUND_HANSOL_USER_ID 와 같다(테스트가 견준다). */
export const OFFICE_OWNER_USER_ID = 'fcc4b438-2696-4e88-a03f-d6f34e73e08f';

/**
 * 배치의 칸의 세대. 배치에 새 칸(이나 새 종류)을 더하는 버전마다 하나 올린다 — 서버에 더 높은 수가 있으면 이 앱은 저장하지 못한다
 * (모르는 칸을 지운 배치로 덮지 않게). tests/officeTogetherShared.test.ts 가 칸의 목록을 이 수와 함께 쥐고 있다.
 */
export const OFFICE_SCENE_FORMAT = 1;

/** 채팅 한 줄의 글자 수. 이모지도 한 자로 센다(서버의 length 와 같다). */
export const OFFICE_CHAT_MAX = 200;

/** 답을 못 받은 저장의 번호를 기억해 두는 수. 서버도 한 번에 20개까지만 받는다. */
export const OFFICE_SYNC_PENDING_MAX = 20;

const MAX_PEOPLE = 200;

// ─── 답 ───

/**
 * 안 된 까닭. not-ready 서버 글이 아직 없음 · sign-in 다시 로그인해야 함 · denied 명단에 없음 · conflict 다른 곳에서 먼저 바뀜(PT409) ·
 * refused 서버가 까닭을 말하며 거절(22023) · offline 닿지 못함 · held 이 앱이 스스로 보내지 않음(요청 문 · 개발 실행).
 */
export type OfficeWhy = 'not-ready' | 'sign-in' | 'denied' | 'conflict' | 'refused' | 'offline' | 'held';
/** Electron IPC 를 건너면 오류의 번호가 사라지므로 메인은 던지지 않고 이 값으로 답한다. */
export type OfficeAnswer<T> = { ok: true; value: T } | { ok: false; why: OfficeWhy; message: string };

// ─── 출입 ───

export interface OfficeAccess {
  allowed: boolean; owner: boolean; live: boolean;
  /** 이 앱이 함께 보는 사무실에 저장해도 되는지. 메인이 채운다(개발 실행은 거짓). */
  canSave: boolean;
  /** 서버에 닿지 못해 live 를 꺼 둔 답이다. 메인이 그때만 채우고, 다시 닿으면 칸이 사라진다 — 화면이 '끔'과 '닿지 못함'을 가린다. */
  offline?: true;
  /** 서버 배치의 번호. 0 이면 아직 올린 적이 없다(주인만 이 값을 본다). */
  version: number; savedAt: string | null;
  /** 들어올 수 있는 사람의 계정 id(주인 포함). 받는 쪽 검사와 '보이는 사람' 체크가 이것을 본다. */
  people: readonly string[];
}
/** 닫힘. 명단 밖 · 실패 · 서버 글 없음이 모두 이 값이다. */
export const OFFICE_ACCESS_CLOSED: OfficeAccess = Object.freeze({
  allowed: false, owner: false, live: false, canSave: false, version: 0, savedAt: null, people: Object.freeze([]) as readonly string[],
});
/** 서버가 준 출입의 답. 방 이름(room)은 메인만 쥔다 — 화면으로 보내지 않는다. */
export type OfficeAccessAnswer = Omit<OfficeAccess, 'canSave' | 'offline'> & { room: string };

/** 서버의 답을 출입으로 읽는다. 모양이 어긋나면 닫힘이다(명단 밖의 답 `{"allowed": false}` 도 같은 닫힘). */
export function readOfficeAccess(value: unknown): OfficeAccessAnswer {
  const closed: OfficeAccessAnswer = { allowed: false, owner: false, live: false, version: 0, savedAt: null, people: [], room: '' };
  if (!isRecord(value) || value.allowed !== true) return closed;
  const { owner, live, version, savedAt, people, room } = value;
  if (typeof owner !== 'boolean' || typeof live !== 'boolean' || !isCount(version) || typeof room !== 'string') return closed;
  if ((savedAt !== null && typeof savedAt !== 'string') || !Array.isArray(people)) return closed;
  return { allowed: true, owner, live, version, savedAt: savedAt as string | null, people: people.filter((id): id is string => typeof id === 'string').slice(0, MAX_PEOPLE), room };
}

// ─── 함께 보는 사무실 ───

/** sync 에 싣는 '이 앱이 이미 가진 것'의 번호. 번호가 같은 것은 본문 없이 번호만 온다. */
export interface OfficeSyncHave {
  scene: number; pending: string[]; arts: Record<string, number>; people: Record<string, [desk: number, avatar: number]>;
  /** 마지막으로 본 채팅 번호. 이 칸이 있을 때만 채팅이 함께 온다. */
  chat?: number;
  /** 가진 낙서의 번호(사람 → 번호). 이 칸이 있을 때만 낙서가 온다 — 가진 것이 없어도 빈 {} 를 싣는다. */
  doodles?: Record<string, number>;
  /** 가진 쪽지의 표식(책상의 주인 → 표식). 낙서와 같은 규칙. */
  stickies?: Record<string, string>;
  /** 참이면 밖에 나가 있는 물건의 목록이 온다(작아서 늘 전부). */
  loose?: true;
  /** 가진 손님 그림 묶음의 번호(사람 → 번호, v1.164.0). 낙서와 같은 규칙이다. 옛 서버는 이 칸을 보지 않는다. */
  deco?: Record<string, number>;
  /** 참이면 '장난 받지 않기'를 계정에 적은 사람들이 온다(v1.170.0 — 작아서 늘 전부). 옛 서버는 이 칸을 보지 않는다. */
  noprank?: true;
}
/** 봉투만 검사한 답. 안의 배치 · 책상 · 캐릭터는 unknown 이고, 쓰는 쪽이 낱장마다 검사해 어긋난 것만 버린다. */
export interface OfficeSyncAnswer {
  access: OfficeAccess;
  /** mine: 서버의 마지막 저장이 내 pending 가운데 하나인가. layout 은 번호가 다를 때만 온다. */
  scene: { version: number; format: number; savedAt: string | null; mine: boolean; layout?: unknown };
  /** now 에 없는 그림은 서버에서 사라진 것이다. side · back 은 세운 그림의 옆면 · 뒷면(v1.164.0, 있을 때만 — 모양은 쓰는 쪽이 officeArt.ts 로 본다). */
  arts: { now: Record<string, number>; changed: OfficeArtSent[] };
  /** now: 사람 → [책상 번호, 캐릭터 번호]. desks · avatars 는 번호가 다른 것만 오고, null 은 '처음 모습으로 되돌렸다'는 뜻이다. */
  people: { now: Record<string, [number, number]>; desks: Record<string, unknown>; avatars: Record<string, unknown> };
  /** 묻지 않았거나 같이 있기가 꺼져 있으면 null. */
  chat: OfficeChatPage | null;
  /** 사람 → 칭호. 늘 전부가 온다. null 이면 서버에 아직 칭호 자리가 없다(서버 글 2026-12-15-office-titles.sql 앞) — 칭호 칸을 보이지 않는다. */
  titles?: Record<string, OfficeTitle> | null;
  // 아래 셋은 null 이면 서버에 아직 그 자리가 없다(2026-12-16-office-desk-fun.sql 앞) — 그 기능을 아예 보이지 않는다. now 에 없는 것은 사라진 것이다.
  doodles?: { now: Record<string, number>; changed: Record<string, OfficeDoodleSent> } | null;
  stickies?: { now: Record<string, string>; changed: Record<string, OfficeSticky[]> } | null;
  loose?: OfficeLooseRow[] | null;
  /** 손님 그림 묶음(v1.164.0). null 이면 서버에 아직 그 자리가 없다(2026-12-18-office-guest-art.sql 앞) — 손님의 꾸미기를 보이지 않는다. */
  deco?: { now: Record<string, number>; changed: Record<string, OfficeGuestDecoSent> } | null;
  /**
   * 계정에 적힌 '장난 받지 않기'(계정 id → 켬/끔, v1.170.0 — 서버 글 2026-12-20-office-noprank.sql). 적은 적 없는 사람은 없다. 물은 앱의 답에만 오고,
   * 칸이 없으면(그 글 앞의 서버) 이 칸도 없다 — 그때는 앱만 켠 동료의 설정을 모르는 것으로 본다(v1.169.0 과 같다).
   */
  noprank?: Record<string, boolean> | null;
}

/** sync 의 noprank 칸(계정 id → 켬/끔). 모양이 어긋나면 null(모르는 것으로 본다). 켬/끔이 아닌 줄만 버린다. */
export function readOfficeNoPrank(value: unknown): Record<string, boolean> | null {
  if (!isRecord(value)) return null;
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean' && entry[0].length > 0 && entry[0].length <= 200));
}

// ─── 손님 그림 묶음(v1.164.0) ───

/** 한 사람이 만들 수 있는 그림의 수. 서버 글(2026-12-18-office-guest-art.sql 의 office_deco_clean)과 같다(테스트가 견준다). */
export const OFFICE_GUEST_ARTS_MAX = 6;
/** 한 사람이 놓을 수 있는 것의 수. 서버 글과 같다. */
export const OFFICE_GUEST_ITEMS_MAX = 12;
/** 놓은 것 하나. 이름과 단위는 배치의 가구(officeLayout.ts 의 OfficeProp)와 같고, art 는 그 사람 묶음의 그림 id 다. */
export interface OfficeGuestItem { id: string; art: string; x: number; z: number; rot: 0 | 1 | 2 | 3 }
/**
 * 한 사람의 묶음. arts 의 한 장은 그림 파일의 그림 한 장과 같은 모양({ id, data, side?, back? })이다 — 낱장의 검사는 쓰는 쪽이 officeArt.ts 의
 * 그림 읽기로 한다(src/shared 끼리는 서로 가져오지 않는다).
 */
export interface OfficeGuestDeco { arts: unknown[]; items: OfficeGuestItem[] }
/** 맞추기에 실려 오는 한 사람의 것. null 이면 다 치운 것이다. */
export type OfficeGuestDecoSent = OfficeGuestDeco | null;

const GUEST_ITEM_ID = /^[A-Za-z0-9_-]{1,48}$/;
/** 놓은 것 하나를 읽는다(서버와 같은 검사). 어긋나면 null. */
export function readOfficeGuestItem(value: unknown): OfficeGuestItem | null {
  if (!isRecord(value)) return null;
  const { id, art, x, z, rot } = value;
  if (typeof id !== 'string' || !GUEST_ITEM_ID.test(id) || typeof art !== 'string' || !isNumber(x) || !isNumber(z) || Math.abs(x) > 1088 || Math.abs(z) > 1088) return null;
  if (rot !== 0 && rot !== 1 && rot !== 2 && rot !== 3) return null;
  return { id, art, x, z, rot };
}
/** 한 사람의 묶음의 봉투를 읽는다(낱장의 그림은 그대로 둔다). null 은 다 치운 것, undefined 는 읽을 수 없는 것이다. */
export function readOfficeGuestDeco(value: unknown): OfficeGuestDecoSent | undefined {
  if (value === null) return null;
  if (!isRecord(value) || !Array.isArray(value.arts) || !Array.isArray(value.items)) return undefined;
  const items = value.items.map(readOfficeGuestItem);
  if (value.arts.length > OFFICE_GUEST_ARTS_MAX || items.length > OFFICE_GUEST_ITEMS_MAX || items.some((item) => item === null)) return undefined;
  return { arts: [...value.arts], items: items as OfficeGuestItem[] };
}
/** sync 의 deco 칸. 낙서와 같은 규칙이다(읽을 수 없는 사람만 뺀다). */
export function readOfficeGuestDecos(value: unknown): NonNullable<OfficeSyncAnswer['deco']> | null {
  const read = readChanged(value, (one) => (isCount(one) ? one : null), (one) => {
    const deco = readOfficeGuestDeco(one);
    return deco === undefined ? null : { deco };
  });
  return read && { now: read.now, changed: Object.fromEntries(Object.entries(read.changed).map(([id, { deco }]) => [id, deco])) };
}

/**
 * sync 의 답을 읽는다. 봉투(번호 · 열쇠 · 바뀐 그림의 목록)가 어긋나면 통째로 null 이다 — 'now 에 없으면 사라진 것'이라, 어긋난 줄만
 * 조용히 빼면 받는 쪽이 있는 그림을 지운다. 채팅 · 칭호 · 낙서 · 쪽지 · 나가 있는 물건은 따로 본다(그것이 어긋났다고 배치를 못 보게 하지 않는다).
 */
export function readOfficeSync(value: unknown): (Omit<OfficeSyncAnswer, 'access'> & { access: OfficeAccessAnswer }) | null {
  if (!isRecord(value) || !isRecord(value.access) || !isRecord(value.arts) || !isRecord(value.people)) return null;
  const scene = readScene(value.scene), artsNow = readMap(value.arts.now, isCount), peopleNow = readMap(value.people.now, isCountPair);
  const { changed } = value.arts, { desks, avatars } = value.people;
  if (!scene || !artsNow || !peopleNow || !Array.isArray(changed) || !changed.every(isPiece) || !isRecord(desks) || !isRecord(avatars)) return null;
  return {
    access: readOfficeAccess(value.access), scene,
    arts: { now: artsNow, changed: changed.map(readArtSent) },
    people: { now: peopleNow, desks, avatars },
    chat: readOfficeChatPage(value.chat),
    titles: readOfficeTitles(value.titles),
    doodles: readOfficeDoodles(value.doodles),
    stickies: readOfficeStickies(value.stickies),
    loose: readOfficeLoose(value.loose),
    // 손님 그림 묶음(v1.164.0)은 물은 앱의 답에만 온다: 없으면 칸을 두지 않는다(읽은 값의 모양이 v1.163.0 과 같게).
    ...(value.deco === undefined ? {} : { deco: readOfficeGuestDecos(value.deco) }),
    // '장난 받지 않기'(v1.170.0)도 같다.
    ...(value.noprank === undefined ? {} : { noprank: readOfficeNoPrank(value.noprank) }),
  };
}

/**
 * 그림 한 장이 오가는 모양(서버의 답 · 배치 저장). side · back 은 세운 그림의 옆면 · 뒷면이고 없어도 된다(v1.164.0 — 옛 서버 · 옛 앱은 모른다).
 * 글의 모양(data 와 같은 길이)은 그림을 쓰는 쪽이 shared/officeArt.ts 의 officeArtFaces 로 본다.
 */
export interface OfficeArtSent { id: string; data: string; side?: string; back?: string }

/** 답의 그림 한 장: 아는 칸만 옮긴다. side · back 은 글일 때만. */
function readArtSent(piece: { id: string; data: string }): OfficeArtSent {
  const { side, back } = piece as { side?: unknown; back?: unknown };
  return { id: piece.id, data: piece.data, ...(typeof side === 'string' ? { side } : {}), ...(typeof back === 'string' ? { back } : {}) };
}

function readScene(value: unknown): OfficeSyncAnswer['scene'] | null {
  if (!isRecord(value) || !isCount(value.version)) return null;
  // 배치가 아직 없으면 서버는 {"version": 0} 만 준다.
  if (value.version === 0) return { version: 0, format: 0, savedAt: null, mine: false };
  const { version, format, savedAt, mine } = value;
  if (!isCount(format) || typeof savedAt !== 'string' || typeof mine !== 'boolean') return null;
  return 'layout' in value ? { version, format, savedAt, mine, layout: value.layout } : { version, format, savedAt, mine };
}

/**
 * 내 책상 위(서버의 한 줄). look 은 책상의 겉모습(모니터 수 …), arts 는 직접 그린 소품(`drawn-번호`).
 * 한솔의 배치 파일에 든 myDesk(officeLayout.ts)에 그림을 더한 것이다.
 */
export interface OfficePersonDesk { items: { kind: string; x: number; z: number }[]; look?: Record<string, number>; arts?: { id: string; data: string; fine?: string }[] }

/** 모르는 값을 책상 위로 읽는다. 어긋난 소품 · 옵션 · 그림은 그것만 뺀다(이름과 크기의 한도는 쓰는 쪽과 서버가 본다). 책상이 아니면 null. */
export function readOfficePersonDesk(value: unknown): OfficePersonDesk | null {
  if (!isRecord(value) || !Array.isArray(value.items)) return null;
  const desk: OfficePersonDesk = { items: [] };
  for (const item of value.items) if (isRecord(item) && typeof item.kind === 'string' && isNumber(item.x) && isNumber(item.z)) desk.items.push({ kind: item.kind, x: item.x, z: item.z });
  if (isRecord(value.look)) desk.look = Object.fromEntries(Object.entries(value.look).filter((entry): entry is [string, number] => isNumber(entry[1])));
  // fine 은 소품의 또렷한 그림이다(shared/officeArt.ts). 모양은 그림을 푸는 쪽이 본다.
  if (Array.isArray(value.arts)) desk.arts = value.arts.filter(isPiece).map((art) => ({ id: art.id, data: art.data, ...(typeof (art as { fine?: unknown }).fine === 'string' ? { fine: (art as { fine?: unknown }).fine as string } : {}) }));
  return desk;
}

/**
 * 배치 저장. expected 는 마지막으로 맞춘 번호(없으면 0), requestId 는 이번 요청의 번호(UUID), unanswered 는 앞서 보냈는데 답을 못 받은
 * 요청들이다. arts 는 새로 그렸거나 고친 그림만(세운 그림은 옆면 · 뒷면이 있으면 그것도 — 옛 서버는 그 칸을 보지 않는다), drop 은 지운 그림의 id.
 * 내용이 서버와 같으면 번호도 신호도 그대로지만, unanswered 가 있으면 같은 내용이어도 번호가 오른다(늦게 도착할 그 요청이 충돌로 걸리게).
 */
export interface OfficeSceneSave { expected: number; requestId: string; unanswered: string[]; format: number; layout: unknown; arts: OfficeArtSent[]; drop: string[] }
/** arts: 저장한 뒤 서버에 있는 그림 전부의 번호(바뀐 때의 배치 번호). */
export interface OfficeSceneSaved { version: number; savedAt: string; arts: Record<string, number> }

/** 배치 저장의 답을 읽는다. 어긋난 그림 줄은 그 줄만 버린다(모르는 그림은 다음 저장에 다시 실릴 뿐이다). 번호나 때가 어긋나면 null. */
export function readOfficeSceneSaved(value: unknown): OfficeSceneSaved | null {
  if (!isRecord(value) || !isCount(value.version) || typeof value.savedAt !== 'string' || !isRecord(value.arts)) return null;
  return { version: value.version, savedAt: value.savedAt, arts: Object.fromEntries(Object.entries(value.arts).filter((entry): entry is [string, number] => isCount(entry[1]))) };
}

/**
 * 맞추기가 패널에 알리는 상태.
 * save: none 올린 적 없음 · saved 저장됨 · waiting 손을 멈추길 기다림 · sending 보내는 중 · stuck 못 올림.
 * upload('올리기' 단추): ready 올릴 수 있음 · no-file 이 PC 에 꾸민 것이 없음 · default 처음 배치 그대로 · unread 파일을 읽지 못함 ·
 * done 이미 올림 · off 이 앱에서는 올리지 않음(개발 실행).
 */
export interface OfficeSceneStatus {
  save: 'none' | 'saved' | 'waiting' | 'sending' | 'stuck';
  savedAt: string | null;
  version: number;
  upload: 'ready' | 'no-file' | 'default' | 'unread' | 'done' | 'off';
  /** 한 줄로 보일 까닭. 없으면 빈 글. */
  note: string;
}

// ─── 채팅 ───

export interface OfficeChatLine { id: number; clientId: string; userId: string; name: string; body: string; at: string }
/** day 는 서버가 본 오늘(한국 날짜, `2026-12-14`). */
export interface OfficeChatPage { day: string; lines: OfficeChatLine[] }

/** 채팅 한 줄(보내기의 답)을 읽는다. 어긋나면 null. */
export function readOfficeChatLine(value: unknown): OfficeChatLine | null {
  if (!isRecord(value) || !isCount(value.id) || value.id < 1) return null;
  const { id, clientId, userId, name, body, at } = value;
  if (typeof clientId !== 'string' || typeof userId !== 'string' || typeof name !== 'string' || typeof body !== 'string' || typeof at !== 'string') return null;
  return { id, clientId, userId, name, body, at };
}

/** 오늘의 채팅을 읽는다. 어긋난 줄만 버린다. 날짜나 목록이 없으면 null. */
export function readOfficeChatPage(value: unknown): OfficeChatPage | null {
  if (!isRecord(value) || typeof value.day !== 'string' || !Array.isArray(value.lines)) return null;
  return { day: value.day, lines: value.lines.map(readOfficeChatLine).filter((line): line is OfficeChatLine => line !== null) };
}

/**
 * 보낼 글을 다듬는다: 줄바꿈 · 조종 글자 · 짝 잃은 반쪽 글자는 한 칸으로, 앞뒤는 자르고, 200자에서 자른다(이모지를 반으로 가르지 않는다).
 * 서버도 같은 규칙으로 다시 다듬는다 — 여기서 다듬은 글은 서버에서 그대로다. 남는 것이 없으면 빈 글.
 */
export function officeChatClean(text: string): string {
  const letters = [...text.replace(/[\s\p{Cc}\p{Cs}]+/gu, ' ').trim()];
  return letters.slice(0, OFFICE_CHAT_MAX).join('').trim();
}

// ─── 칭호 ───

/** 이름 옆에 붙는 칭호(나 별명) 하나: 글과 색의 번호(0 ~ OFFICE_TITLE_TONES - 1). */
export interface OfficeTitle { text: string; tone: number }
/** 칭호의 글자 수(이모지도 한 자), 고르는 색의 수. 서버의 검사와 같다. */
export const OFFICE_TITLE_MAX = 12, OFFICE_TITLE_TONES = 6;

/**
 * 짧은 글(칭호 · 쪽지) 하나를 다듬는다: 줄바꿈 · 조종 글자 · 보이지 않는 글자는 한 칸으로, 앞뒤는 자르고, max 자에서 자른다.
 * 이모지를 잇는 글자(U+200D)와 모양 고르는 글자(U+FE0F)는 남긴다.
 */
function cleanShort(text: string, max: number): string {
  const letters = [...text.replace(/[\s\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]+/gu, ' ').trim()];
  return letters.slice(0, max).join('').trim();
}

/** 적은 칭호를 다듬는다(12자까지). 남는 것이 없으면 빈 글(칭호 없음). */
export function officeTitleClean(text: string): string {
  return cleanShort(text, OFFICE_TITLE_MAX);
}

/** 칭호 하나를 읽는다. 모양이 어긋나면 null. */
export function readOfficeTitle(value: unknown): OfficeTitle | null {
  if (!isRecord(value) || typeof value.text !== 'string') return null;
  const text = officeTitleClean(value.text), tone = value.tone;
  return text ? { text, tone: typeof tone === 'number' && Number.isInteger(tone) && tone >= 0 && tone < OFFICE_TITLE_TONES ? tone : 0 } : null;
}

/** sync 의 titles 칸. 칸이 없으면(옛 서버) null. 읽을 수 없는 줄만 뺀다 — 칭호 때문에 사무실이 안 열리지 않게. */
export function readOfficeTitles(value: unknown): Record<string, OfficeTitle> | null {
  return readPeople(value, readOfficeTitle);
}

// ─── 낙서 · 쪽지 · 밖에 나가 있는 물건(v1.162.0) ───

/**
 * 낙서 한 장의 본문. by 는 마지막에 그린(지운) 사람. data 는 officeArt.ts 의 officeDoodlePack 이 적은 글(128 × 72)이고, null 이면 지운 것이다.
 * fine 은 또렷한 판(256 × 144, officeDoodleFinePack — v1.163.0)이다. 옛 앱이 그린 것 · 지운 것 · 그 서버 글 앞의 서버에는 없다(칸이 없다).
 */
export interface OfficeDoodleSent { by: string; at: string; data: string | null; fine?: string }
/** 쪽지 한 장. by 는 붙인 사람(계정 id). 색의 이름은 officeNotes.ts 의 OFFICE_NOTE_COLORS 다(모르는 색은 쓰는 쪽이 첫 색으로 그린다). */
export interface OfficeSticky { id: string; by: string; text: string; color: string; at: string; x?: number; y?: number; size?: number }
/** 쪽지는 직접 뗄 때까지 남는다. 글자 수 · 책상별 장수 · 남의 책상에 한 사람이 붙이는 장수는 서버와 같다. */
export const OFFICE_STICKY = { text: 80, desk: 6, each: 2 } as const;
/** 밖에 나가 있는 물건 하나: 물건의 이름 넷(주인 · 종류 · 적힌 x · 적힌 z — officeDeed.ts 의 OfficeThingKey)과 바닥의 자리. 오늘 것만 온다. */
export type OfficeLooseRow = [u: string, kind: string, x: number, z: number, atX: number, atZ: number];

/** 적은 쪽지를 다듬는다(칭호와 같은 법으로 80자까지). 줄바꿈은 한 칸이 된다. */
export function officeStickyClean(text: string): string {
  return cleanShort(text, OFFICE_STICKY.text);
}

/** 쪽지 한 장을 읽는다. 모양이 어긋나거나 다듬어 남는 글이 없으면 null. 자리(x · y · size)는 셋이 다 맞을 때만 싣는다(v1.163.0). */
export function readOfficeSticky(value: unknown): OfficeSticky | null {
  if (!isRecord(value)) return null;
  const { id, by, text, color, at } = value;
  if (typeof id !== 'string' || typeof by !== 'string' || typeof text !== 'string' || typeof color !== 'string' || typeof at !== 'string') return null;
  const clean = officeStickyClean(text);
  if (!id || !by || !clean) return null;
  const place = readOfficeStickyPlace(value);
  return place ? { id, by, text: clean, color, at, ...place } : { id, by, text: clean, color, at };
}

/**
 * 쪽지의 자리(v1.163.0): 모니터 그림 안에서 쪽지 가운데의 자리(왼쪽 위 0,0 · 오른쪽 아래 1,1)와 크기 배율. 서버는 셋을 함께 적거나 함께 비운다.
 * 자리가 없는 쪽지(v1.162.0 이 붙인 것)는 쓰는 쪽이 지금처럼 차례대로 놓는다.
 */
export const OFFICE_STICKY_SIZE = { min: 0.6, max: 2 } as const;
export type OfficeStickyPlace = { x: number; y: number; size: number };

/** 자리 셋을 읽는다(서버와 같은 자리수로 반올림). 하나라도 없거나 벗어나면 null. */
export function readOfficeStickyPlace(value: unknown): OfficeStickyPlace | null {
  if (!isRecord(value)) return null;
  const { x, y, size } = value;
  if (!isNumber(x) || !isNumber(y) || !isNumber(size) || x < 0 || x > 1 || y < 0 || y > 1 || size < OFFICE_STICKY_SIZE.min || size > OFFICE_STICKY_SIZE.max) return null;
  return { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000, size: Math.round(size * 100) / 100 };
}

/** sync 의 doodles 칸. 칸이 없으면(옛 서버 · 묻지 않았다) null. 읽을 수 없는 줄만 뺀다 — 번호가 남아 있으면 다음에 다시 묻는다. */
export function readOfficeDoodles(value: unknown): NonNullable<OfficeSyncAnswer['doodles']> | null {
  return readChanged(value, (one) => (isCount(one) ? one : null), (one): OfficeDoodleSent | null => {
    if (!isRecord(one)) return null;
    const { by, at, data, fine } = one;
    if (typeof by !== 'string' || typeof at !== 'string' || !(data === null || typeof data === 'string')) return null;
    // fine 은 글일 때만 싣는다(서버의 null · 없는 칸은 같다). 모양은 푸는 쪽이 본다 — 틀리면 data 로 그린다.
    return typeof fine === 'string' && typeof data === 'string' ? { by, at, data, fine } : { by, at, data: data as string | null };
  });
}

/** sync 의 stickies 칸. 같은 규칙이다(한 책상의 쪽지 가운데 읽을 수 없는 장만 뺀다). */
export function readOfficeStickies(value: unknown): NonNullable<OfficeSyncAnswer['stickies']> | null {
  return readChanged(value, (one) => (typeof one === 'string' && one ? one : null), (one) => (
    Array.isArray(one) ? one.map(readOfficeSticky).filter((paper): paper is OfficeSticky => paper !== null).slice(0, OFFICE_STICKY.desk) : null
  ));
}

/** sync 의 loose 칸(늘 전부 온다). 칸이 없으면 null. 어긋난 줄만 뺀다 — 이름과 자리의 한도는 쓰는 쪽이 본다(officeThingKeyOf). */
export function readOfficeLoose(value: unknown): OfficeLooseRow[] | null {
  if (!Array.isArray(value)) return null;
  const rows: OfficeLooseRow[] = [];
  for (const one of value as unknown[]) {
    if (!Array.isArray(one) || one.length !== 6) continue;
    const [u, kind, x, z, atX, atZ] = one as unknown[];
    if (typeof u === 'string' && u && typeof kind === 'string' && kind && isNumber(x) && isNumber(z) && isNumber(atX) && isNumber(atZ)) rows.push([u, kind, x, z, atX, atZ]);
  }
  return rows;
}

// ─── 내용의 표식 ───

/**
 * 내용의 표식. 칸의 순서와 없는 칸(undefined)에 흔들리지 않는다(서버의 JSONB 는 칸의 순서를 바꾼다). 배열의 순서는 지킨다.
 * 순수 해시(cyrb53, 53비트)의 16진수 14자 — 메인 · 화면 · 미리보기에서 같다. 맞춤 표에 적히는 값이라 셈하는 법을 바꾸면 모든 PC 의
 * 파일이 '모르는 파일'이 된다(한 번씩 묻게 된다).
 */
export function officeMark(value: unknown): string {
  const text = JSON.stringify(value, (_key, item: unknown) => (isRecord(item) ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]])) : item)) ?? '';
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, '0');
}

// ─── 맞춤 표 office-sync.<계정>.json (이 PC 에만 둔다) ───

export interface OfficeSyncFile {
  version: 1;
  /** 마지막으로 서버와 맞춘 배치: 서버 번호와 그때 내용의 표식. 맞춘 적이 없으면 null. */
  scene: { version: number; mark: string } | null;
  /** 이 앱이 마지막으로 배치 · 그림 파일에 쓴 내용의 표식. 지금 파일과 다르면 다른 것(옛 버전 · 개발용 앱 · 사람의 손)이 고쳐 쓴 것이다. */
  local: string | null;
  /** 보냈는데 답을 못 받은 저장의 번호(UUID, 새 것이 뒤, 20개까지). 저장이 성공했을 때만 비운다. */
  pending: string[];
  /** 맞춘 그림: id → [서버 번호, 표식]. */
  arts: Record<string, [number, string]>;
  /** 내 책상: 맞춘 번호와 표식, 그리고 아직 서버에 못 간 값 전체(손님은 배치 파일이 없으므로 여기가 유일한 사본이다). null 은 '처음 모습으로'. */
  desk: { version: number; mark: string; unsent?: OfficePersonDesk | null };
  avatar: { version: number; mark: string };
}

/** 아무것도 맞춘 적이 없는 표. 부를 때마다 새것이다(고쳐 써도 된다). */
export function emptyOfficeSyncFile(): OfficeSyncFile {
  return { version: 1, scene: null, local: null, pending: [], arts: {}, desk: { version: 0, mark: '' }, avatar: { version: 0, mark: '' } };
}

/**
 * 모르는 값을 맞춤 표로 읽는다. 이 모양의 파일이 아니면 null. **한 칸이 어긋나도 나머지는 살린다**: 어긋난 칸은 '맞춘 적 없음'으로 두고
 * (그러면 다시 견주거나 묻는다 — 잃지 않는 쪽이다), 손님의 못 보낸 책상은 다른 칸이 상했다고 함께 버려지지 않는다.
 */
export function readOfficeSyncFile(value: unknown): OfficeSyncFile | null {
  if (!isRecord(value) || value.version !== 1) return null;
  const file = emptyOfficeSyncFile(), desk = isRecord(value.desk) ? value.desk : {};
  file.scene = readSynced(value.scene);
  if (typeof value.local === 'string') file.local = value.local;
  if (Array.isArray(value.pending)) file.pending = value.pending.filter(isRequestId).slice(-OFFICE_SYNC_PENDING_MAX);
  if (isRecord(value.arts)) file.arts = Object.fromEntries(Object.entries(value.arts).filter(isSyncedArt).map(([id, [version, mark]]) => [id, [version, mark]]));
  file.desk = readSynced(desk) ?? file.desk;
  const unsent = desk.unsent === null ? null : readOfficePersonDesk(desk.unsent) ?? undefined;
  if (unsent !== undefined) file.desk.unsent = unsent;
  file.avatar = readSynced(value.avatar) ?? file.avatar;
  return file;
}

/** 한 계정의 맞춤 표의 이름. 규칙은 배치 파일(officeLayoutFileName)과 같다: 소문자·숫자·-·_ 밖의 글자가 든 id 는 UTF-8 16진수로. */
export function officeSyncFileName(userId: string): string {
  const name = /^[a-z0-9_-]{1,64}$/.test(userId) ? userId : '=' + Array.from(new TextEncoder().encode(userId), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `office-sync.${name}.json`;
}

// ─── 안쪽 ───

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
/** 번호: 0 이상의 정수. */
function isCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}
function isCountPair(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every(isCount);
}
/** 저장 요청의 번호: crypto.randomUUID() 가 만드는 소문자 UUID. 다른 글자가 하나라도 섞이면 서버가 저장을 통째로 거절한다(22P02). */
function isRequestId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
}
function isPiece(value: unknown): value is { id: string; data: string } {
  return isRecord(value) && typeof value.id === 'string' && typeof value.data === 'string';
}
function isSyncedArt(entry: [string, unknown]): entry is [string, [number, string]] {
  const value = entry[1];
  return Array.isArray(value) && value.length === 2 && isCount(value[0]) && typeof value[1] === 'string';
}
function readSynced(value: unknown): { version: number; mark: string } | null {
  return isRecord(value) && isCount(value.version) && typeof value.mark === 'string' ? { version: value.version, mark: value.mark } : null;
}
/** 사람(계정 id) → 값의 모음. 읽을 수 없는 줄만 뺀다. 모음이 아니면 null. */
function readPeople<T>(value: unknown, read: (item: unknown) => T | null): Record<string, T> | null {
  if (!isRecord(value)) return null;
  const people: Record<string, T> = {};
  for (const [id, item] of Object.entries(value).slice(0, MAX_PEOPLE)) {
    const one = read(item);
    if (one !== null && id && id !== '__proto__') people[id] = one;
  }
  return people;
}
/** { now: 사람 → 번호나 표식, changed: 사람 → 바뀐 본문 }. now 에 없는 본문은 버린다(사라진 것이 되살아나지 않게). 두 칸이 다 없으면 null. */
function readChanged<N, T>(value: unknown, mark: (item: unknown) => N | null, body: (item: unknown) => T | null): { now: Record<string, N>; changed: Record<string, T> } | null {
  const now = isRecord(value) ? readPeople(value.now, mark) : null, changed = isRecord(value) ? readPeople(value.changed, body) : null;
  return now && changed && { now, changed: Object.fromEntries(Object.entries(changed).filter(([id]) => Object.prototype.hasOwnProperty.call(now, id))) };
}
/** 열쇠 → 값의 모음. 한 줄이라도 어긋나면 null. */
function readMap<T>(value: unknown, is: (item: unknown) => item is T): Record<string, T> | null {
  return isRecord(value) && Object.values(value).every(is) ? { ...value } as Record<string, T> : null;
}
