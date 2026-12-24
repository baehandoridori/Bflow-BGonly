/**
 * 메인 전용 — 사무실 '같이 있기'(2단계)의 서버 함수 여덟과 칭호(officeTitleSet), 책상에서 놀기 넷(낙서 · 쪽지 붙이기와 떼기 · 나가 있는 물건)을
 * 부르는 얇은 층. 공지 게시판(officeNotesStore.ts)과 같은 세션 토큰 경계다:
 * 입력 검사 → 토큰 → 요청 문 → RPC(15초) → 답 읽기. 누구인지는 서버가 토큰으로 정하고, 토큰은 여기서만 쓰이며 답에 실리지 않는다.
 * 규칙의 정본은 서버 글(DEVLOG/migrations/2026-12-14-office-together.sql · 2026-12-15-office-titles.sql · 2026-12-16-office-desk-fun.sql · 2026-12-17-office-doodle-fine.sql ·
 * 2026-12-18-office-guest-art.sql · 내 캐릭터 보관 2026-12-20-office-kit.sql · 공동 수조 2026-12-21-office-aquarium.sql · 고양이의 기억 2026-12-23-office-cat.sql ·
 * 2026-12-24-office-kitten.sql · 액팅 2026-12-24-office-acts.sql),
 * 주고받는 모양은 src/shared/officeTogether.ts (보관은 src/shared/officeKit.ts · 액팅은 src/shared/officeActs.ts · 공동 수조는 src/shared/habitat.ts · 고양이는 src/shared/officeCat.ts)다.
 *
 * - **던지지 않는다**: Electron IPC 를 건너면 오류의 번호가 사라지므로 안 된 까닭을 값(OfficeAnswer)으로 답한다. 로그도 남기지 않는다.
 * - 여기서 걸러지는 입력은 서버에 가지 않는다. 번호 자리에 UUID 가 아닌 글이나 너무 큰 수가 가면 서버가 저장을 통째로 거절하기 때문이다(22P02 · 22003).
 * - 다시 부르는 반복은 없다. 다른 함수의 42501(명단에서 빠졌는지, 로그인이 끝났는지)을 가리는 일은 부르는 쪽(officeServerIpc.ts)이 한다.
 * - 답에는 방 이름(room)이 들어 있을 수 있다 — 화면에 주기 전에 부르는 쪽이 뺀다.
 */
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { encodeHabitat, isHabitatKind, readHabitatRecord, type HabitatKind, type HabitatRecord } from '../src/shared/habitat';
import { supabase } from './supabase';
import { OFFICE_ACTS_PACKED_MAX, OFFICE_ACTS_SAYS, officeActsSaveProblem, readOfficeActsAsk, readOfficeActsSaved, type OfficeActsSaved } from '../src/shared/officeActs';
import { officeActsPackText, readOfficeActsPacked, type OfficeActsPacked } from './officeActsPacked';
import {
  OFFICE_KIT_PACKED_MAX, OFFICE_KIT_SAYS, OFFICE_KIT_TEXT_MAX, isOfficeKitPart, officeKitSaveProblem, readOfficeKitAt, readOfficeKitHave, readOfficeKitSaved,
  type OfficeKitPage, type OfficeKitPart, type OfficeKitSaved,
} from '../src/shared/officeKit';
import {
  OFFICE_ART_VERSION, OFFICE_AVATAR_H, OFFICE_AVATAR_POSES, OFFICE_AVATAR_W, OFFICE_MAX_ARTS, isOfficeBase64Of, isOfficeDoodle, isOfficeDoodleFine, officeArtOut, officeArtShape,
  parseOfficeDeskArts, parseOfficeSavedArt,
} from '../src/shared/officeArt';
import {
  OFFICE_CAT_GIFTS, OFFICE_CAT_MESS, OFFICE_CAT_PAPERS, parseOfficeCatDiary, parseOfficeCatMail, parseOfficeCatMe, parseOfficeCatRead, parseOfficeCatTune, readOfficeCatDid,
  type OfficeCatDiary, type OfficeCatDone, type OfficeCatMail, type OfficeCatMe, type OfficeCatMessRow, type OfficeCatRead, type OfficeCatTune,
} from '../src/shared/officeCat';
import { officeThingKeyOf } from '../src/shared/officeDeed';
import { OFFICE_LAYOUT_VERSION, OFFICE_SAVED_LAYOUT_REFUSAL, officeSavedLayoutProblem, parseOfficeLayout, parseOfficeMyDesk, parseOfficePropLook } from '../src/shared/officeLayout';
import {
  OFFICE_OWNER_USER_ID, OFFICE_SCENE_FORMAT, OFFICE_SYNC_PENDING_MAX, OFFICE_TITLE_TONES, officeChatClean, officeStickyClean, officeTitleClean, readOfficeAccess, readOfficeChatLine,
  readOfficeChatPage, readOfficeGuestDeco, readOfficeSceneSaved, readOfficeSticky, readOfficeStickyPlace, readOfficeSync, readOfficeTitles,
  type OfficeAccessAnswer, type OfficeAnswer, type OfficeChatLine, type OfficeChatPage, type OfficeGuestDeco, type OfficePersonDesk, type OfficeSceneSaved,
  type OfficeSticky, type OfficeSyncHave, type OfficeTitle, type OfficeWhy,
} from '../src/shared/officeTogether';

type RpcError = { code?: string; message?: string };
export interface OfficeServerRpcClient {
  rpc(name: string, args: Record<string, unknown>): { abortSignal(signal: AbortSignal): PromiseLike<{ data: unknown; error: RpcError | null }> };
}
export interface OfficeServerSessionResolver {
  tokenFor(actorId: string): string;
}
/** 왜 부르나. auto 앱이 스스로 읽는 것 · person 사람이 한 일(저장 · 보내기 · '다시') · must 문과 상관없이 한 번 물어야 하는 것. */
export type OfficeAsker = 'auto' | 'person' | 'must';
/** 요청 문(officeServerIpc.ts 의 createOfficeRequestGate). 보내도 되면 null, 아니면 화면에 보일 까닭. lane 은 스스로 읽는 것의 줄 이름. */
export type OfficeRequestEnter = (who: OfficeAsker, lane: string) => Promise<string | null>;
/** 배치와 책상을 읽는 줄 둘. open 은 받아 둔 배치가 없는 첫 읽기 — 손님은 이것이 막히면 사무실이 아예 열리지 않는다. again 은 이미 연 것을 다시 읽는 것이다. */
export const OFFICE_SYNC_LANE = { open: 'office_session_sync:open', again: 'office_session_sync' } as const;
/** 안 된 답. */
export type OfficeNo = Extract<OfficeAnswer<never>, { ok: false }>;
export function officeNo(why: OfficeWhy, message: string): OfficeNo {
  return { ok: false, why, message };
}
/** 안 된 답인가. 메인의 타입 검사는 엄격하지 않아 answer.ok 만으로는 갈라지지 않는다. */
export function isOfficeNo(answer: object): answer is OfficeNo {
  return (answer as { ok?: unknown }).ok === false;
}

export const OFFICE_SERVER_TIMEOUT_MS = 15_000;
/** 서버의 까닭을 그대로 쓰지 않는 자리의 글. 서버가 사람이 읽을 글로 답하는 것(22023 · PT409 · 명단)은 그 글을 그대로 넘긴다. */
export const OFFICE_SERVER_SAYS = {
  notReady: '서버에 같이 있기 자리가 아직 준비되지 않았어요.',
  signIn: '로그인 세션이 필요합니다. 다시 로그인해 주세요.',
  denied: '지금은 사무실을 볼 수 없어요.',
  conflict: '다른 곳에서 먼저 바뀌었어요.',
  offline: '서버에 닿지 못했어요. 인터넷 연결을 확인해 주세요.',
  request: '보내려던 내용의 모양이 올바르지 않아요.',
  viewer: '고를 사람이 올바르지 않아요.',
  live: '켤지 끌지가 올바르지 않아요.',
  art: '저장할 그림의 모양이 올바르지 않아요.',
  desk: '저장할 책상의 모양이 올바르지 않아요.',
  avatar: '저장할 캐릭터의 모양이 올바르지 않아요.',
  chat: '채팅은 200자까지 쓸 수 있어요.',
  title: '칭호의 모양이 올바르지 않아요.',
  doodle: '저장할 낙서의 모양이 올바르지 않아요.',
  sticky: '쪽지는 80자까지 쓸 수 있어요.',
  stickyPlace: '쪽지의 자리가 올바르지 않아요.',
  loose: '물건의 자리가 올바르지 않아요.',
} as const;

let sessionResolver: OfficeServerSessionResolver = { tokenFor() { throw new Error(OFFICE_SERVER_SAYS.signIn); } };
/** main 이 SessionManager 를 이은 뒤 한 번 부른다. 테스트는 createOfficeServerStore 에 직접 넣는다. */
export function setOfficeServerSessionTokenResolver(resolver: OfficeServerSessionResolver): void {
  sessionResolver = resolver;
}

/**
 * 서버의 오류 번호 → 까닭. 모르는 번호(잠깐의 서버 사정 · 통신 실패)는 offline 이다 — '볼 수 없다'로 읽으면 잠깐의 일로 화면이 닫힌다.
 * 42501 은 출입 함수에서는 로그인이 끝났다는 뜻 하나지만, 다른 함수에서는 명단에서 빠진 것일 수도 있다.
 */
function refusal(error: RpcError, access: boolean): OfficeNo {
  const code = error.code ?? '', says = error.message ?? '';
  if (['42P01', 'PGRST205', '42883', 'PGRST202'].includes(code)) return officeNo('not-ready', OFFICE_SERVER_SAYS.notReady);
  if (code === '42501') return access ? officeNo('sign-in', OFFICE_SERVER_SAYS.signIn) : officeNo('denied', says || OFFICE_SERVER_SAYS.denied);
  if (code === 'PT409') return officeNo('conflict', says || OFFICE_SERVER_SAYS.conflict);
  if (code === '22023') return officeNo('refused', says || OFFICE_SERVER_SAYS.request);
  // 값의 모양이 어긋났다는 나머지 번호(22P02 · 22003 · 23514 …). 서버의 글이 영어라 우리 글로 바꾼다.
  if (/^2[23]/.test(code)) return officeNo('refused', OFFICE_SERVER_SAYS.request);
  return officeNo('offline', OFFICE_SERVER_SAYS.offline);
}

export function createOfficeServerStore(
  client: OfficeServerRpcClient = supabase,
  session: OfficeServerSessionResolver = { tokenFor: (actorId) => sessionResolver.tokenFor(actorId) },
  enter: OfficeRequestEnter = async () => null,
) {
  /**
   * 한 번 부른다. read 가 null 이면 답의 모양이 어긋난 것이다 — 서버에는 닿았으니 offline 이 아니고(실시간을 끄지 않는다), 보일 글도 없는
   * 조용한 실패다(refused · 빈 글). 받는 쪽은 기억해 둔 것을 지우지 않는다.
   */
  async function ask<T>(actorId: string, who: OfficeAsker, name: string, args: Record<string, unknown>, read: (data: unknown) => T | null, lane = name): Promise<OfficeAnswer<T>> {
    const tokenNow = () => { try { return session.tokenFor(actorId); } catch { return null; } };
    if (tokenNow() === null) return officeNo('sign-in', OFFICE_SERVER_SAYS.signIn); // 토큰이 없으면 문 앞에서 기다릴 것도 없다
    try {
      const held = await enter(who, lane);
      if (held !== null) return officeNo('held', held);
      const token = tokenNow(); // 문 앞에서 기다리는 사이 계정이 바뀌었을 수 있다
      if (token === null) return officeNo('sign-in', OFFICE_SERVER_SAYS.signIn);
      const { data, error } = await client.rpc(name, { p_session_token: token, ...args }).abortSignal(AbortSignal.timeout(OFFICE_SERVER_TIMEOUT_MS));
      if (error) return refusal(error, name === 'office_session_access');
      const value = read(data);
      return value === null ? officeNo('refused', '') : { ok: true, value };
    } catch {
      return officeNo('offline', OFFICE_SERVER_SAYS.offline);
    }
  }
  const readWorld = (actorId: string, kind: HabitatKind, conflict = false) =>
    ask(actorId, conflict ? 'person' : 'auto', 'office_session_habitat_read', { p_kind: kind },
      (data) => readHabitatRecord(kind, data, conflict), 'habitat:' + kind);
  const refused = async (message: string): Promise<OfficeNo> => officeNo('refused', message);
  /** 주인만 부르는 둘의 답은 늘 '들어올 수 있음'이다. 아니면 모양이 어긋난 답이다(그것으로 주인의 사무실을 닫지 않는다). */
  const ownerAccess = (data: unknown): OfficeAccessAnswer | null => { const access = readOfficeAccess(data); return access.allowed ? access : null; };

  return {
    /** 내가 사무실을 볼 수 있나. 로그인한 누구나 부른다. */
    access: (actorId: string, who: OfficeAsker = 'auto'): Promise<OfficeAnswer<OfficeAccessAnswer>> =>
      ask(actorId, who, 'office_session_access', {}, readOfficeAccess),

    viewerSet(actorId: string, userId: unknown, on: unknown): Promise<OfficeAnswer<OfficeAccessAnswer>> {
      if (typeof userId !== 'string' || userId.length < 1 || userId.length > 200 || userId === OFFICE_OWNER_USER_ID || typeof on !== 'boolean') return refused(OFFICE_SERVER_SAYS.viewer);
      return ask(actorId, 'person', 'office_session_viewer_set', { p_user_id: userId, p_on: on }, ownerAccess);
    },
    liveSet(actorId: string, on: unknown): Promise<OfficeAnswer<OfficeAccessAnswer>> {
      if (typeof on !== 'boolean') return refused(OFFICE_SERVER_SAYS.live);
      return ask(actorId, 'person', 'office_session_live_set', { p_on: on }, ownerAccess);
    },

    sync(actorId: string, have: unknown): Promise<OfficeAnswer<NonNullable<ReturnType<typeof readOfficeSync>>>> {
      if (!isRecord(have)) return refused(OFFICE_SERVER_SAYS.request);
      const clean = syncHave(have);
      return ask(actorId, 'auto', 'office_session_sync', { p_have: clean }, readOfficeSync, clean.scene === 0 ? OFFICE_SYNC_LANE.open : OFFICE_SYNC_LANE.again);
    },
    sceneSave(actorId: string, save: unknown): Promise<OfficeAnswer<OfficeSceneSaved>> {
      const args = sceneArgs(save);
      return typeof args === 'string' ? refused(args) : ask(actorId, 'person', 'office_session_scene_save', args, readOfficeSceneSaved);
    },

    /** 내 책상 위('desk')나 내 캐릭터('avatar'). null 은 '처음 모습으로'. */
    meSave(actorId: string, part: unknown, value: unknown): Promise<OfficeAnswer<{ version: number }>> {
      if (part !== 'desk' && part !== 'avatar') return refused(OFFICE_SERVER_SAYS.request);
      const clean = value === null ? null : part === 'desk' ? personDesk(value) : personAvatar(value);
      if (value !== null && clean === null) return refused(OFFICE_SERVER_SAYS[part]);
      return ask(actorId, 'person', 'office_session_me_save', { p_part: part, p_value: clean }, (data) => (isRecord(data) && isCount(data.version) ? { version: data.version } : null));
    },
    /** 칭호를 정하거나(title) 뗀다(null · 빈 글). 남의 것은 주인만 — 서버가 정한다. 답은 칭호 전부다. 아직 이 함수가 없는 서버면 not-ready. */
    titleSet(actorId: string, userId: unknown, title: unknown): Promise<OfficeAnswer<Record<string, OfficeTitle>>> {
      if (typeof userId !== 'string' || userId.length < 1 || userId.length > 200) return refused(OFFICE_SERVER_SAYS.title);
      if (title !== null && !(isRecord(title) && typeof title.text === 'string' && isCount(title.tone) && title.tone < OFFICE_TITLE_TONES)) return refused(OFFICE_SERVER_SAYS.title);
      const text = title === null ? '' : officeTitleClean((title as unknown as OfficeTitle).text);
      return ask(actorId, 'person', 'office_session_title_set', { p_user_id: userId, p_title: text || null, p_tone: text ? (title as unknown as OfficeTitle).tone : null },
        (data) => (isRecord(data) ? readOfficeTitles(data.titles) : null));
    },
    /**
     * 내 '장난 받지 않기'를 계정에 적는다(v1.170.0, 서버 글 2026-12-20-office-noprank.sql). 자기 것만이라 누구의 것인지는 세션이 정하고 그 계정 id 를
     * 그대로 싣는다(서버가 다시 견준다 — 남의 것은 22023). 답은 적힌 값. 아직 이 함수가 없는 서버면 not-ready(화면은 조용히 넘긴다).
     */
    noprankSet(actorId: string, on: unknown): Promise<OfficeAnswer<{ on: boolean }>> {
      if (typeof on !== 'boolean') return refused(OFFICE_SERVER_SAYS.request);
      return ask(actorId, 'person', 'office_session_noprank_set', { p_user_id: actorId, p_on: on }, (data) => (isRecord(data) && typeof data.on === 'boolean' ? { on: data.on } : null));
    },

    // 아래 넷은 남의 것에 쓰는 일이다(owner 는 그 책상의 주인). 누가 할 수 있는지는 서버가 정한다. 아직 없는 서버면 not-ready.
    /**
     * 모니터의 낙서를 건다(data). null 이면 지운다. expected 는 앱이 본 번호(없으면 0). fine 은 또렷한 판(v1.163.0, 없으면 undefined) — 있으면
     * 다섯 인자의 함수로 함께 걸고, 그 함수가 아직 없는 서버(2026-12-17-office-doodle-fine.sql 앞)면 한 번만 넷 인자의 것으로 data 만 건다 —
     * 그때의 답에는 `fine: false`(또렷한 판 없이 걸림)를 싣는다: 화면은 서버와 같게 data 만 쥔다(그린 사람만 또렷한 판을 쥐지 않게).
     */
    async doodleSave(actorId: string, owner: unknown, expected: unknown, data: unknown, fine?: unknown): Promise<OfficeAnswer<{ version: number; at: string | null; fine?: false }>> {
      if (!isPerson(owner) || !isCount(expected) || expected > INT_MAX || !(data === null || isOfficeDoodle(data))) return refused(OFFICE_SERVER_SAYS.doodle);
      if (!(fine === undefined || fine === null || (data !== null && isOfficeDoodleFine(fine)))) return refused(OFFICE_SERVER_SAYS.doodle);
      const read = (saved: unknown) => (isRecord(saved) && isCount(saved.version) ? { version: saved.version, at: typeof saved.at === 'string' ? saved.at : null } : null);
      const args = { p_user_id: owner, p_expected: expected, p_data: data };
      if (typeof fine !== 'string') return ask(actorId, 'person', 'office_session_doodle_save', args, read);
      const answer = await ask(actorId, 'person', 'office_session_doodle_save', { ...args, p_fine: fine }, read);
      if (!(isOfficeNo(answer) && answer.why === 'not-ready')) return answer;
      const plain = await ask(actorId, 'person', 'office_session_doodle_save', args, read);
      return plain.ok ? { ok: true, value: { ...plain.value, fine: false } } : plain;
    },
    /** 쪽지 한 장을 붙인다. id 는 앱이 만든 번호다 — 같은 번호로 다시 보내도 한 장이다. */
    stickyAdd(actorId: string, owner: unknown, id: unknown, text: unknown, color: unknown): Promise<OfficeAnswer<OfficeSticky>> {
      const body = typeof text === 'string' ? officeStickyClean(text) : '';
      if (!isPerson(owner) || !isUuid(id) || body === '' || typeof color !== 'string' || !/^[a-z]{1,16}$/.test(color)) return refused(OFFICE_SERVER_SAYS.sticky);
      return ask(actorId, 'person', 'office_session_sticky_add', { p_user_id: owner, p_id: id, p_body: body, p_color: color }, readOfficeSticky);
    },
    stickyRemove(actorId: string, id: unknown): Promise<OfficeAnswer<{ id: string }>> {
      if (!isUuid(id)) return refused(OFFICE_SERVER_SAYS.request);
      return ask(actorId, 'person', 'office_session_sticky_remove', { p_id: id }, (data) => (isRecord(data) ? { id } : null));
    },
    /** 쪽지를 모니터 그림의 그 자리(place) · 그 크기로 붙인다(v1.163.0). 이 함수가 없는 서버면 not-ready — 화면이 옛 붙이기로 다시 보낸다. */
    stickyAddAt(actorId: string, owner: unknown, id: unknown, text: unknown, color: unknown, place: unknown): Promise<OfficeAnswer<OfficeSticky>> {
      const body = typeof text === 'string' ? officeStickyClean(text) : '';
      if (!isPerson(owner) || !isUuid(id) || body === '' || typeof color !== 'string' || !/^[a-z]{1,16}$/.test(color)) return refused(OFFICE_SERVER_SAYS.sticky);
      const at = readOfficeStickyPlace(place);
      if (!at) return refused(OFFICE_SERVER_SAYS.stickyPlace);
      return ask(actorId, 'person', 'office_session_sticky_add_at', { p_user_id: owner, p_id: id, p_body: body, p_color: color, p_x: at.x, p_y: at.y, p_size: at.size }, readOfficeSticky);
    },
    /** 붙은 쪽지를 옮기거나 크기를 바꾼다. 그사이 떨어졌으면 conflict. */
    stickyMove(actorId: string, id: unknown, place: unknown): Promise<OfficeAnswer<OfficeSticky>> {
      const at = readOfficeStickyPlace(place);
      if (!isUuid(id) || !at) return refused(OFFICE_SERVER_SAYS.stickyPlace);
      return ask(actorId, 'person', 'office_session_sticky_move', { p_id: id, p_x: at.x, p_y: at.y, p_size: at.size }, readOfficeSticky);
    },
    /**
     * 손님 그림 묶음(v1.164.0). userId 의 묶음을 value 로 바꾼다(null 은 다 치움). 자기 것만 — 사무실의 주인은 남의 것도(치우기). 누가 되는지는 서버가 정한다.
     * expected 는 앱이 본 번호(저장한 적 없으면 0) — 어긋나면 conflict. 이 함수가 없는 서버(2026-12-18-office-guest-art.sql 앞)면 not-ready.
     */
    decoSave(actorId: string, userId: unknown, expected: unknown, value: unknown): Promise<OfficeAnswer<{ version: number }>> {
      if (!isPerson(userId) || !isCount(expected) || expected > INT_MAX) return refused(OFFICE_SERVER_SAYS.art);
      const clean = value === null ? null : guestDeco(value);
      if (value !== null && clean === null) return refused(OFFICE_SERVER_SAYS.art);
      return ask(actorId, 'person', 'office_session_deco_save', { p_user_id: userId, p_expected: expected, p_value: clean }, (data) => (isRecord(data) && isCount(data.version) ? { version: data.version } : null));
    },
    /** 책상 위 물건(of)이 나가 있는 바닥의 자리. null 이면 제자리로 돌아갔다. */
    looseSet(actorId: string, of: unknown, at: unknown): Promise<OfficeAnswer<{ ok: true }>> {
      const key = officeThingKeyOf(of);
      if (!key || !(at === null || (isRecord(at) && Number.isFinite(at.x) && Number.isFinite(at.z)))) return refused(OFFICE_SERVER_SAYS.loose);
      const [owner, kind, x, z] = key, spot = at as { x: number; z: number } | null;
      return ask(actorId, 'person', 'office_session_loose_set', { p_owner_id: owner, p_kind: kind, p_x: x, p_z: z, p_at_x: spot?.x ?? null, p_at_z: spot?.z ?? null },
        (data) => (isRecord(data) ? { ok: true as const } : null));
    },

    habitatRead(actorId: string, kind: unknown): Promise<OfficeAnswer<HabitatRecord>> {
      return isHabitatKind(kind) ? readWorld(actorId, kind) : refused(OFFICE_SERVER_SAYS.request);
    },
    async habitatSave(actorId: string, kind: unknown, expected: unknown, snapshot: unknown): Promise<OfficeAnswer<HabitatRecord>> {
      if (!isHabitatKind(kind) || !isCount(expected) || expected === Number.MAX_SAFE_INTEGER) return refused(OFFICE_SERVER_SAYS.request);
      const text = encodeHabitat(kind, snapshot);
      if (!text) return refused('공동 수조의 저장 형식이나 크기를 확인해 주세요.');
      const answer = await ask(actorId, 'person', 'office_session_habitat_save',
        { p_kind: kind, p_expected: expected, p_snapshot: text }, (data) => {
          const row = readHabitatRecord(kind, data);
          return row?.revision === expected + 1 ? row : null;
        });
      // 네트워크 실패는 성공 여부가 불명확하다. 서버가 쓰지 않았다고 확답한 PT409 에서만 한 차례 새로 읽는다.
      return isOfficeNo(answer) && answer.why === 'conflict' ? readWorld(actorId, kind, true) : answer;
    },

    chatSend(actorId: string, clientId: unknown, body: unknown): Promise<OfficeAnswer<OfficeChatLine>> {
      if (!isUuid(clientId)) return refused(OFFICE_SERVER_SAYS.request);
      const text = typeof body === 'string' ? officeChatClean(body) : '';
      if (text === '') return refused(OFFICE_SERVER_SAYS.chat);
      return ask(actorId, 'person', 'office_session_chat_send', { p_client_id: clientId, p_body: text }, readOfficeChatLine);
    },
    chatRead(actorId: string, after: unknown): Promise<OfficeAnswer<OfficeChatPage>> {
      if (!isCount(after)) return refused(OFFICE_SERVER_SAYS.request);
      return ask(actorId, 'auto', 'office_session_chat_read', { p_after: after }, readOfficeChatPage);
    },

    // 내 캐릭터 보관(v1.170.0 — 옷장 · 동작 · 시선 · 기록, 서버 글 2026-12-20-office-kit.sql). 자기 것만이라 누구의 것인지는 세션이 정하고
    // 그 계정 id 를 그대로 싣는다(서버가 다시 견준다). 글은 여기서 줄이고 푼다 — 화면은 앱 저장소의 글만 안다. 이 함수가 없는 서버면 not-ready.
    /** 내 보관의 번호 전부와, have 의 번호와 다른 갈래의 글. 풀지 못한 갈래가 있으면 모양이 어긋난 답이다(조용한 실패). */
    kitRead(actorId: string, have: unknown): Promise<OfficeAnswer<OfficeKitPage>> {
      return ask(actorId, 'auto', 'office_session_kit_read', { p_user_id: actorId, p_have: readOfficeKitHave(have) }, kitPage);
    },
    /** 한 갈래를 저장한다. expected 는 화면이 마지막으로 본 번호(없으면 0) — 어긋나면 conflict. at 은 그 글을 고친 때(모르면 null). */
    kitSave(actorId: string, part: unknown, expected: unknown, text: unknown, at: unknown): Promise<OfficeAnswer<OfficeKitSaved>> {
      const problem = officeKitSaveProblem(part, expected, text, at);
      if (problem) return refused(problem);
      const packed = deflateRawSync(Buffer.from(text as string, 'utf8')).toString('base64');
      if (packed.length > OFFICE_KIT_PACKED_MAX[part as OfficeKitPart]) return refused(OFFICE_KIT_SAYS.big);
      return ask(actorId, 'person', 'office_session_kit_save', { p_user_id: actorId, p_part: part, p_expected: expected, p_data: packed, p_at: at }, readOfficeKitSaved);
    },
    /**
     * 액팅 읽기: 내 조각 전부와 동료들의 지금 입은 것. 줄인 글 그대로 돌려준다 — 동료 것은 그대로 이 PC 에 남기고(officeActsSeen.ts), 화면에 줄 때 푼다.
     * lane 이 둘인 까닭: 내 것을 읽는 물음과 동료 것을 읽는 물음이 문 앞에서 서로를 밀어내지 않게 한다.
     */
    actsRead(actorId: string, value: unknown): Promise<OfficeAnswer<OfficeActsPacked>> {
      const p_ask = readOfficeActsAsk(value);
      return ask(actorId, 'auto', 'office_session_acts_read', { p_user_id: actorId, p_ask }, readOfficeActsPacked, p_ask.mine ? 'acts:mine' : 'acts:others');
    },
    /** 액팅 한 조각을 저장한다(null 이면 지운다). expected 는 화면이 마지막으로 본 번호(없으면 0) — 어긋나면 conflict. */
    async actsSave(actorId: string, piece: unknown, expected: unknown, text: unknown, at: unknown): Promise<OfficeAnswer<OfficeActsSaved>> {
      const problem = officeActsSaveProblem(piece, expected, text, at);
      if (problem) return refused(problem);
      const packed = await officeActsPackText(piece as string, text as string | null);
      if (packed !== null && packed.length > OFFICE_ACTS_PACKED_MAX) return refused(OFFICE_ACTS_SAYS.big);
      return ask(actorId, 'person', 'office_session_acts_save', { p_user_id: actorId, p_piece: piece, p_expected: expected, p_data: packed, p_at: at }, readOfficeActsSaved);
    },

    // 사무실 고양이의 기억(v1.186.0, 서버 글 2026-12-23-office-cat.sql). 누구의 일인지는 세션이 정하므로 계정 id 를 싣지 않는다.
    // 이 함수가 없는 서버면 not-ready — 고양이는 기억 없이 산다.
    /** 나와의 사이 · 요즘 제일 좋아하는 사람 셋 · 오늘의 우당탕탕 · 조절판. 서버의 지금(now)으로 시계도 맞춘다. */
    catRead: (actorId: string): Promise<OfficeAnswer<OfficeCatRead>> =>
      ask(actorId, 'auto', 'office_session_cat_read', {}, parseOfficeCatRead),
    /** 지난번에 알린 뒤로 고양이에게 한 일의 수를 더한다(하루 한도는 서버가 자른다). 답은 더한 뒤의 내 줄. */
    catAdd(actorId: string, done: unknown): Promise<OfficeAnswer<OfficeCatMe>> {
      const clean = catDone(done);
      return clean ? ask(actorId, 'person', 'office_session_cat_add', { p_done: clean }, parseOfficeCatMe) : refused(OFFICE_SERVER_SAYS.request);
    },
    /**
     * 고양이가 떨어뜨린(바닥의 자리 ax · az 가 있는 줄) 책상 물건과 제자리로 돌린(없는 줄) 것을 한 번에 적는다. 우당탕탕이면 오늘 몇 번째인지(index)와
     * 떨어뜨리는 수(count)를 함께 싣고, 아니면 둘 다 null. 답의 ok 가 false 면 서버가 받아 주지 않은 우당탕탕이다(남이 먼저 쳤거나 25분이 안 됐다) —
     * 아무것도 적히지 않았다. n 은 실제로 적거나 지운 줄 수.
     */
    catMess(actorId: string, rows: unknown, index: unknown, count: unknown): Promise<OfficeAnswer<{ ok: boolean; n: number }>> {
      const clean = catRows(rows), nth = index ?? null, spilled = count ?? null, quiet = nth === null && spilled === null;
      if (!clean || !(quiet || (isCount(nth) && nth >= 1 && nth <= 99 && isCount(spilled) && spilled <= OFFICE_CAT_MESS.rows))) return refused(OFFICE_SERVER_SAYS.request);
      return ask(actorId, 'person', 'office_session_cat_mess', { p_rows: clean, p_index: nth, p_count: spilled },
        (data) => (isRecord(data) && typeof data.ok === 'boolean' && isCount(data.n) ? { ok: data.ok, n: data.n } : null));
    },
    /** 조절판의 네 숫자. 사무실의 주인만 — 서버가 정한다. */
    catTune(actorId: string, tune: unknown): Promise<OfficeAnswer<{ ok: true; tune: OfficeCatTune }>> {
      const clean = parseOfficeCatTune(tune);
      if (!clean) return refused(OFFICE_SERVER_SAYS.request);
      return ask(actorId, 'person', 'office_session_cat_tune', { p_tune: clean }, (data) => {
        const now = isRecord(data) && data.ok === true ? parseOfficeCatTune(data.tune) : null;
        return now && { ok: true as const, tune: now };
      });
    },

    // 셋째 차례의 셋(v1.193.0, 서버 글 2026-12-24-office-kitten.sql). 이 함수가 없는 서버면 not-ready — 우편과 일기만 쉰다.
    /** 고양이에게 쪽지 한 장을 맡긴다. to 가 null 이면 내가 맡긴 것을 되돌려 받는다(글과 색은 보지 않는다). 답의 mail 은 맡긴 쪽지, 되돌려 받았으면 null. */
    catMail(actorId: string, to: unknown, text: unknown, color: unknown): Promise<OfficeAnswer<{ mail: OfficeCatMail | null }>> {
      const body = typeof text === 'string' ? officeStickyClean(text) : '', back = to === null;
      if (!back && (!isPerson(to) || body === '' || !(OFFICE_CAT_PAPERS as readonly unknown[]).includes(color))) return refused(OFFICE_SERVER_SAYS.sticky);
      return ask(actorId, 'person', 'office_session_cat_mail', { p_to: to, p_body: back ? null : body, p_color: back ? null : color }, (data) => {
        if (!isRecord(data) || data.ok !== true) return null;
        const mail = data.mail === null ? null : parseOfficeCatMail(data.mail);
        return back === (mail === null) ? { mail } : null;
      });
    },
    /** 그 사람의 책상으로 갈 때가 된 쪽지를 붙인다. n 은 붙은 수 — 남이 먼저 불렀거나 되돌려 받았으면 0. */
    catPost(actorId: string, to: unknown): Promise<OfficeAnswer<{ n: number }>> {
      if (!isPerson(to)) return refused(OFFICE_SERVER_SAYS.request);
      return ask(actorId, 'person', 'office_session_cat_post', { p_to: to }, (data) => (isRecord(data) && isCount(data.n) ? { n: data.n } : null));
    },
    /** 아기 고양이의 일기에 쓸 지난 열나흘의 일. 일기를 펼칠 때만 부른다. */
    catDiary: (actorId: string): Promise<OfficeAnswer<OfficeCatDiary>> =>
      ask(actorId, 'auto', 'office_session_cat_diary', {}, parseOfficeCatDiary),
  };
}

/** 서버의 읽기 답을 화면의 모양으로: 줄인 글을 푼다. 한 갈래라도 어긋나면 null. */
function kitPage(data: unknown): OfficeKitPage | null {
  if (!isRecord(data) || !isRecord(data.now) || !isRecord(data.changed)) return null;
  const page: OfficeKitPage = { now: {}, changed: {} };
  for (const [part, version] of Object.entries(data.now)) {
    if (!isOfficeKitPart(part) || !isCount(version) || version < 1) return null;
    page.now[part] = version;
  }
  for (const [part, row] of Object.entries(data.changed)) {
    if (!isOfficeKitPart(part) || !isRecord(row) || !isCount(row.version) || row.version !== page.now[part] || typeof row.data !== 'string') return null;
    const text = officeKitUnpack(part, row.data);
    if (text === null) return null;
    page.changed[part] = { version: row.version, text, at: readOfficeKitAt(row.at) };
  }
  return page;
}

/** 서버에 적힌 글(deflate raw + base64)을 푼다. 너무 크거나 풀리지 않거나 JSON 이 아니면 null. */
export function officeKitUnpack(part: OfficeKitPart, packed: string): string | null {
  if (packed.length > OFFICE_KIT_PACKED_MAX[part] || !/^[A-Za-z0-9+/]+={0,2}$/.test(packed)) return null;
  try {
    const text = inflateRawSync(Buffer.from(packed, 'base64'), { maxOutputLength: OFFICE_KIT_TEXT_MAX[part] * 4 }).toString('utf8');
    if (text.length > OFFICE_KIT_TEXT_MAX[part]) return null;
    JSON.parse(text);
    return text;
  } catch {
    return null;
  }
}
export type OfficeServerStore = ReturnType<typeof createOfficeServerStore>;

// ─── 보내기 전의 검사 ───

/** Postgres 의 INTEGER 자리에 들어가는 가장 큰 수. */
const INT_MAX = 2_147_483_647;

/** '이미 가진 것'의 번호. 어긋난 줄은 뺀다 — 없는 것으로 읽혀 본문이 다시 올 뿐이다. */
function syncHave(have: Record<string, unknown>): OfficeSyncHave {
  const clean: OfficeSyncHave = {
    scene: isCount(have.scene) ? have.scene : 0,
    pending: Array.isArray(have.pending) ? have.pending.filter(isUuid).slice(-OFFICE_SYNC_PENDING_MAX) : [],
    arts: isRecord(have.arts) ? Object.fromEntries(Object.entries(have.arts).filter((entry): entry is [string, number] => isCount(entry[1]))) : {},
    people: isRecord(have.people) ? Object.fromEntries(Object.entries(have.people).filter((entry): entry is [string, [number, number]] => isCountPair(entry[1]))) : {},
  };
  // 이 칸이 있을 때만 채팅이 함께 온다.
  if (isCount(have.chat)) clean.chat = have.chat;
  // 아래 셋도 칸이 있을 때만 온다(가진 것이 없으면 빈 칸이 온다). 여기서 빠뜨리면 낙서 · 쪽지 · 물건이 말없이 안 온다.
  if (isRecord(have.doodles)) clean.doodles = Object.fromEntries(Object.entries(have.doodles).filter((entry): entry is [string, number] => isCount(entry[1])));
  if (isRecord(have.stickies)) clean.stickies = Object.fromEntries(Object.entries(have.stickies).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].length <= 64));
  if (have.loose === true) clean.loose = true;
  // 손님 그림 묶음(v1.164.0). 낙서와 같다 — 이 칸을 빠뜨리면 남이 놓은 그림이 말없이 안 온다.
  if (isRecord(have.deco)) clean.deco = Object.fromEntries(Object.entries(have.deco).filter((entry): entry is [string, number] => isCount(entry[1])));
  // '장난 받지 않기'를 켠 사람들(v1.170.0). 이 칸을 빠뜨리면 앱만 켠 동료의 설정이 말없이 안 온다(그 사람의 의자를 끌 수 있게 된다).
  if (have.noprank === true) clean.noprank = true;
  return clean;
}

/** 저장 요청을 함수의 인자로. 배치는 이 버전의 읽기로 다시 읽은 것만 보낸다. 보낼 수 없으면 까닭(글). */
function sceneArgs(save: unknown): Record<string, unknown> | string {
  if (!isRecord(save)) return OFFICE_SERVER_SAYS.request;
  const { expected, requestId, unanswered, format, arts, drop } = save;
  if (!isCount(expected) || expected > INT_MAX || !isUuid(requestId) || format !== OFFICE_SCENE_FORMAT) return OFFICE_SERVER_SAYS.request;
  if (!Array.isArray(unanswered) || unanswered.length > OFFICE_SYNC_PENDING_MAX || !unanswered.every(isUuid)) return OFFICE_SERVER_SAYS.request;
  const layout = parseOfficeLayout(save.layout);
  if (!layout) return OFFICE_SAVED_LAYOUT_REFUSAL.shape;
  const problem = officeSavedLayoutProblem({ version: OFFICE_LAYOUT_VERSION, layout, mySeat: null });
  if (problem) return problem;
  const out = Array.isArray(arts) && arts.length <= OFFICE_MAX_ARTS ? arts.map(officeArtOut) : null;
  if (!out || out.some((piece) => piece === null)) return OFFICE_SERVER_SAYS.art;
  if (!Array.isArray(drop) || !drop.every((id) => officeArtShape(id) !== null)) return OFFICE_SERVER_SAYS.art;
  // 세운 그림의 옆면 · 뒷면(v1.164.0): 세워 두기 그림의 원소에 side · back 을 늘 싣는다(officeArtOut). 그 칸을 모르는 서버 함수(2026-12-14-office-together.sql 의
  // office_session_scene_save)는 id · data 만 읽고 나머지 칸을 보지 않는다 — 그래서 보내도 거절되지 않는다.
  return {
    p_expected_version: expected, p_request_id: requestId, p_unanswered: unanswered, p_format: format, p_layout: layout,
    p_arts: out, p_drop: drop,
  };
}

/**
 * 손님 그림 묶음. 그림은 그림 파일의 읽기(parseOfficeSavedArt)를 그대로 쓰고, 놓은 것은 그 묶음의 그림만 가리킨다. 하나라도 어긋나면 null —
 * 조용히 뺀 것을 보내지 않는다.
 */
function guestDeco(value: unknown): OfficeGuestDeco | null {
  const deco = readOfficeGuestDeco(value);
  if (!deco) return null;
  const read = parseOfficeSavedArt({ version: OFFICE_ART_VERSION, avatar: null, arts: deco.arts, colors: [] });
  if (!read || read.arts.length !== deco.arts.length) return null;
  const ids = new Set(read.arts.map((art) => art.id));
  if (!deco.items.every((item) => ids.has(item.art)) || new Set(deco.items.map((item) => item.id)).size !== deco.items.length) return null;
  // 옆면 · 뒷면은 배치 저장과 같은 한 길(officeArtOut): 세워 두기는 칸을 늘 싣고(없는 면은 null — 서버는 null 을 없는 면으로 적는다), 틀린 칸이 있으면 보내지 않는다.
  const arts = deco.arts.map(officeArtOut);
  if (arts.some((art) => art === null)) return null;
  return { arts, items: deco.items };
}

/**
 * 내 책상 위. 낱낱의 규칙은 파일의 것(officeLayout.ts · officeArt.ts)과 같고, 하나라도 빠지면 보내지 않는다(null) — 조용히 뺀 것을 보내면
 * 이 PC 의 책상과 서버의 책상이 말없이 달라진다.
 */
function personDesk(value: unknown): OfficePersonDesk | null {
  if (!isRecord(value) || !Array.isArray(value.items)) return null;
  const items = parseOfficeMyDesk({ items: value.items })?.items ?? [], look = parseOfficePropLook(value.look), arts = parseOfficeDeskArts(value.arts) ?? [];
  if (items.length !== value.items.length || !sameSize(value.look, look) || !sameSize(value.arts, arts)) return null;
  // 또렷한 그림만 틀렸어도 말없이 16점으로 낮춰 보내지 않는다.
  if (Array.isArray(value.arts) && value.arts.some(({ fine }, at) => fine !== undefined && fine !== arts[at].fine)) return null;
  return { items, ...(look ? { look } : {}), ...(arts.length > 0 ? { arts } : {}) };
}
/** 고양이에게 한 일의 수. 각 100 까지, 선물의 번호는 여덟까지(서버와 같다). 만난 것과 점수 없는 일은 있을 때만 싣는다. 어긋나면 null. */
function catDone(value: unknown): OfficeCatDone | null {
  if (!isRecord(value) || !Array.isArray(value.got) || value.got.length > OFFICE_CAT_GIFTS.length) return null;
  const { pet, call, lap } = value, got = value.got as unknown[];
  if (![pet, call, lap].every((times) => isCount(times) && times <= 100) || !got.every((gift) => isCount(gift) && gift < OFFICE_CAT_GIFTS.length)) return null;
  const did = value.did === undefined ? undefined : readOfficeCatDid(value.did);
  if (did === null || !(value.met === undefined || value.met === true)) return null;
  return { pet, call, lap, got, ...(value.met ? { met: true } : {}), ...(did ? { did } : {}) } as OfficeCatDone;
}

/** 고양이가 어지른 줄들: 아는 칸만 남긴다. 한 줄이라도 어긋나면 null — 서버도 통째로 거절한다. 빈 목록도 된다(잡동사니만 날린 우당탕탕). */
function catRows(value: unknown): OfficeCatMessRow[] | null {
  if (!Array.isArray(value) || value.length > OFFICE_CAT_MESS.rows) return null;
  const rows: OfficeCatMessRow[] = [];
  for (const row of value as unknown[]) {
    const key = isRecord(row) ? officeThingKeyOf([row.o, row.k, row.x, row.z]) : null;
    if (!key) return null;
    const [o, k, x, z] = key, { ax = null, az = null } = row as Record<string, unknown>;
    if (ax === null && az === null) rows.push({ o, k, x, z });
    else if (isFloor(ax) && isFloor(az)) rows.push({ o, k, x, z, ax, az });
    else return null;
  }
  return rows;
}

/** 없어도 되는 칸이 읽는 동안 줄지 않았나. 없는 칸과 빈 칸은 같다. */
function sameSize(from: unknown, read: object | undefined): boolean {
  if (from !== undefined && (typeof from !== 'object' || from === null)) return false;
  return Object.keys(from ?? {}).length === Object.keys(read ?? {}).length;
}

/** 내 캐릭터의 서 있는 그림 네 장. 하나라도 어긋나면 null. */
function personAvatar(value: unknown): Record<string, unknown> | null {
  const bytes = OFFICE_AVATAR_W * OFFICE_AVATAR_H * 4;
  if (!isRecord(value) || !OFFICE_AVATAR_POSES.every((pose) => isOfficeBase64Of(value[pose], bytes))) return null;
  return Object.fromEntries(OFFICE_AVATAR_POSES.map((pose) => [pose, value[pose]]));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
/** 계정 id 의 모양. */
function isPerson(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= 200;
}
function isCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}
/** 바닥의 자리 하나(칸). 서버의 office_loose 가 받는 범위다. */
function isFloor(value: unknown): value is number {
  return typeof value === 'number' && Math.abs(value) <= 1088;
}
function isCountPair(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every(isCount);
}
/** 앱이 만드는 번호(crypto.randomUUID): 소문자 UUID. */
function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
}
