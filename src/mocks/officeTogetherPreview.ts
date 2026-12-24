/**
 * 미리보기(?preview=1)용 가짜 — 사무실 '같이 있기'(2단계). 세 부분이다.
 * 1) createOfficeTogetherPreview: 서버. 서버 글(DEVLOG/migrations/2026-12-14-office-together.sql)의 함수 여덟과 칭호(2026-12-15-office-titles.sql),
 *    책상에서 놀기 넷(2026-12-16-office-desk-fun.sql — 낙서 · 쪽지 붙이기와 떼기 · 나가 있는 물건), 고양이의 기억 넷(2026-12-23-office-cat.sql)과 우편 · 일기 셋(2026-12-24-office-kitten.sql)을 같은 규칙과 같은 글로 흉내 낸다.
 * 2) createPreviewLive: 실시간 채널. 진짜와 같은 OfficeLiveRoom 에 BroadcastChannel 을 끼운다 — 예산과 받는 쪽 검사까지 진짜와 같다.
 * 3) createOfficeTogetherBridge: 메인. 출입을 기억하고, 화면에 주는 답에서 방 이름을 빼고, 이 PC 의 파일 몫을 계정별 값으로 둔다.
 *
 * 서버의 것은 localStorage 값 하나라 같은 브라우저의 창들이 나눠 본다(창마다 다른 계정으로 로그인하면 두 사람이다).
 * 쓰기는 Web Locks 로 창끼리 줄을 세우고, 바뀌면 BroadcastChannel 로 무엇이 바뀌었는지만 알린다(내용은 싣지 않는다).
 * 규칙을 바꿀 때는 서버 글 → tests/fixtures/office/together-cases.ts → 이 파일 차례로 고친다(같은 표를 둘 다 통과해야 한다). 고양이의 표는 tests/officeCatServer.test.ts · tests/officeKittenServer.test.ts 의 STORIES 다.
 * 진짜 앱은 이 파일을 쓰지 않는다. node --test 가 바로 읽으므로 실행 시 import 는 상대 경로와 확장자로만 한다.
 */
import type { ElectronAPI } from '@/types';
import {
  OFFICE_ACCESS_CLOSED, OFFICE_STICKY, OFFICE_TITLE_MAX, OFFICE_TITLE_TONES, officeMark, readOfficeAccess, readOfficeChatLine, readOfficeChatPage, readOfficeSceneSaved, readOfficeSticky, readOfficeStickyPlace, readOfficeSync,
  readOfficeSyncFile, readOfficeTitles,
} from '../shared/officeTogether.ts';
import type { OfficeAccess, OfficeAccessAnswer, OfficeAnswer, OfficeSceneSave, OfficeStickyPlace, OfficeSyncHave, OfficeTitle, OfficeWhy } from '../shared/officeTogether.ts';
import { OFFICE_DOODLE_CHARS, OFFICE_DOODLE_FINE_CHARS, officeArtOut, officeSavedArtProblem, parseOfficeSavedArt } from '../shared/officeArt.ts';
import { officeSavedLayoutProblem, parseOfficeSavedLayout } from '../shared/officeLayout.ts';
import { OFFICE_KIT_PARTS, OFFICE_KIT_SAYS, officeKitSaveProblem, readOfficeKitHave, readOfficeKitPage, readOfficeKitSaved } from '../shared/officeKit.ts';
import type { OfficeKitPart } from '../shared/officeKit.ts';
import { OFFICE_ACTS_BODY, OFFICE_ACTS_PIECES, OFFICE_ACTS_SAYS, officeActsSaveProblem, readOfficeActsAnswer, readOfficeActsAsk, readOfficeActsLook, readOfficeActsSaved } from '../shared/officeActs.ts';
import type { OfficeActsHave } from '../shared/officeActs.ts';
import {
  OFFICE_CAT_GIFTS, OFFICE_CAT_MESS, OFFICE_CAT_POINTS, OFFICE_CAT_TUNE, parseOfficeCatDiary, parseOfficeCatMail, parseOfficeCatMe, parseOfficeCatRead, parseOfficeCatTune, readOfficeCatDid,
} from '../shared/officeCat.ts';
import type { OfficeCatTune } from '../shared/officeCat.ts';
import { officeThingKeyOf } from '../shared/officeDeed.ts';
import { OfficeLiveRoom, officeKoreanDay, officeUsageToday } from '../shared/officeLive.ts';
import type { OfficeLiveEvent, OfficeLiveMeter, OfficeLiveUsage } from '../shared/officeLive.ts';
import type { CrazyLiveEvent } from '../shared/crazyLive.ts';
import { createUuid } from '../utils/createUuid.ts';
import { createCrazyLivePreview } from './crazyLivePreview.ts';
import { OFFICE_ART_PREVIEW_KEY, OFFICE_PREVIEW_KEY } from './officePreviewStore.ts';

export const OFFICE_TOGETHER_PREVIEW_KEY = 'bflow:preview:office-together:v1';
export const OFFICE_TOGETHER_PREVIEW_LOCK = 'bflow:preview:office-together';
export const OFFICE_TOGETHER_PREVIEW_CHANNEL = 'bflow:preview:office-together:changed';
/** 미리보기의 주인(배한솔). featureFlag.ts 의 PLAYGROUND_PREVIEW_HANSOL_USER_ID 와 같다. */
export const OFFICE_TOGETHER_PREVIEW_OWNER = '1';

// ─── 1) 서버 ───

export type OfficeTogetherSignal = 'access' | 'scene' | 'chat';
type PreviewStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
export interface OfficeTogetherLocks { request<T>(name: string, callback: () => Promise<T>): Promise<T> }
export interface OfficeTogetherChannel {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
  close?(): void;
}
export interface OfficeTogetherPreviewOptions {
  /** 지금 있는 사용자(서버의 users). 이름은 채팅에 적힌다. */
  users: () => readonly { id: string; name: string }[];
  owner?: string;
  storage?: () => PreviewStorage;
  locks?: OfficeTogetherLocks | null;
  openChannel?: () => OfficeTogetherChannel | null;
  now?: () => number;
}

interface ChatRow { id: number; clientId: string; userId: string; name: string; body: string; at: string }
/** decoVersion · deco 는 손님 그림 묶음(v1.164.0 — 서버 글 2026-12-18-office-guest-art.sql). 그 전에 적힌 글에는 없다(0 · null 과 같다). */
interface PersonRow { deskVersion: number; desk: unknown; avatarVersion: number; avatar: unknown; decoVersion?: number; deco?: unknown; noprank?: boolean }
/** place 는 모니터 화면 위의 자리와 크기(v1.163.0 — shared/officeTogether.ts 의 OfficeSticky 의 x · y · size). 옛 앱이 붙인 것에는 없다. */
interface StickyRow { id: string; desk: string; body: string; color: string; by: string; at: string; place?: OfficeStickyPlace }
interface LooseRow { of: [owner: string, kind: string, x: number, z: number]; at: [x: number, z: number]; day: string }
/** 고양이와 한 사람의 사이(표 office_cat_bonds 의 한 줄). warm 은 at 때의 정이다 — 지금 값은 읽을 때 셈한다. today 는 day 에 센 횟수(쓰다듬기 · 부르기 · 선물 · 무릎). */
interface CatBond { points: number; warm: number; at: number; day: string; today: number[]; gifts: number[]; met?: number }
/** 고양이가 맡아 둔 쪽지(표 office_cat_mail, v1.193.0). 한 사람에 한 장이고 열쇠가 맡긴 사람이다. */
interface CatMailRow { id: string; to: string; body: string; color: string; at: number; due: number }
/** 그날 있었던 일 한 갈래(표 office_cat_days). 열쇠는 `<날> <갈래>`. */
interface CatDayRow { n: number; who: string | null; what: string | null }
/** 고양이의 오늘과 조절판(표 office_cat_state 의 한 줄). */
interface CatState { day: string; used: number; usedAt: number | null; spilled: number; tune: OfficeCatTune }
/** 서버의 표들을 글 하나로. nextChat 은 지운 줄의 번호를 다시 쓰지 않게 한다(표의 IDENTITY 와 같다). */
interface Tables {
  live: boolean; room: string; viewers: string[];
  layout: { version: number; requestId: string; format: number; layout: unknown; savedAt: string } | null;
  /** side · back 은 세워 두기 그림의 옆면 · 뒷면(v1.164.0). 없으면 없는 칸이다. */
  arts: Record<string, { version: number; data: string; side?: string; back?: string }>;
  people: Record<string, PersonRow>;
  chat: ChatRow[]; nextChat: number;
  /** 칭호(표 office_titles). 이 칸이 생기기 전에 적힌 글에는 없다. */
  titles?: Record<string, OfficeTitle>;
  /** 낙서 · 쪽지 · 나가 있는 물건(표 office_doodles · office_stickies · office_loose). 이 칸들이 생기기 전에 적힌 글에는 없다. */
  /** fine 은 또렷한 판(v1.163.0 — 서버 글 2026-12-17-office-doodle-fine.sql). 옛 앱이 그렸거나 지웠으면 없다. */
  doodles?: Record<string, { version: number; data: string | null; by: string; at: string; fine?: string | null }>;
  stickies?: StickyRow[];
  loose?: LooseRow[];
  /**
   * 내 캐릭터 보관(표 office_kit, v1.170.0 — 서버 글 2026-12-20-office-kit.sql). 사람 → 갈래 → 한 줄. 진짜 서버는 글을 줄여(deflate + base64) 적지만
   * 여기서는 앱 저장소의 글 그대로 둔다(줄이고 푸는 일은 진짜 메인의 몫이다). 이 칸이 생기기 전에 적힌 글에는 없다.
   */
  kit?: Record<string, Partial<Record<OfficeKitPart, { version: number; text: string; at: string | null }>>>;
  /** 액팅(표 office_acts, v1.187.0 — 서버 글 2026-12-24-office-acts.sql). 사람 → 조각 → 한 줄. text 가 null 이면 지운 자리다. 여기서도 글을 줄이지 않는다. */
  acts?: Record<string, Record<string, { version: number; text: string | null; at: string | null }>>;
  /** 고양이의 기억(v1.186.0 — 서버 글 2026-12-23-office-cat.sql). 이 칸이 생기기 전에 적힌 글에는 없다. 떨어진 물건은 위의 loose 에 적는다. */
  cat?: { bonds: Record<string, CatBond>; state: CatState; mail?: Record<string, CatMailRow>; days?: Record<string, CatDayRow> };
}

/** 서버의 RAISE EXCEPTION. 던지면 그 부르기가 고친 것은 하나도 남지 않는다. */
class Refusal extends Error {
  readonly why: OfficeWhy;
  constructor(why: OfficeWhy, message: string) { super(message); this.why = why; }
}
const refuse = (message: string): never => { throw new Refusal('refused', message); };
const no = (why: OfficeWhy, message: string) => ({ ok: false, why, message }) as const;

const DENIED = '지금은 사무실을 볼 수 없어요.';
const SIGN_IN = '로그인 세션이 필요합니다. 다시 로그인해 주세요.';
const CONFLICT = '다른 곳에서 먼저 바뀌었어요.';
const BAD_SCENE = '저장할 사무실 배치의 모양이 올바르지 않아요.';
const BAD_ART = '저장할 그림의 모양이 올바르지 않아요.';
const BAD_DESK = '저장할 책상의 모양이 올바르지 않아요.';
const BAD_CHAT = '채팅은 200자까지 쓸 수 있어요.';
const LIVE_OFF = '지금은 같이 있기가 꺼져 있어요.';
const UNREACHABLE = '미리보기의 저장 공간에 닿지 못했어요.';
const FULL = '미리보기의 저장 공간(브라우저 5MB)이 가득 차서 저장하지 못했어요.';
const BAD_CAT_DONE = '고양이에게 한 일의 모양이 올바르지 않아요.';
const BAD_CAT_MESS = '고양이가 어지른 것의 모양이 올바르지 않아요.';
const BAD_CAT_TUNE = '고양이의 빈도는 다섯 단계 가운데에서 골라 주세요.';
const MAIL_WHO = '사무실에 들어올 수 있는 사람에게만 보낼 수 있어요.';

const POSES = ['D', 'U', 'L', 'R'] as const;
const DAY = 86_400_000, SEOUL = 9 * 3_600_000;
const STICKY_COLORS = ['yellow', 'pink', 'green', 'blue', 'purple'];
/** 고양이: 우당탕탕 뒤에 쉬는 시간, 정이 절반으로 주는 시간, 한 일의 점수(차례는 today 와 같다). */
const CAT_REST = 25 * 60_000, CAT_HALF = 7 * DAY, CAT_KINDS = [OFFICE_CAT_POINTS.pet, OFFICE_CAT_POINTS.call, OFFICE_CAT_POINTS.gift, OFFICE_CAT_POINTS.lap];
/** 그 횟수만큼의 하루 점수. 하루 한도에서 멈춘다. */
const catScore = (today: readonly number[]): number => Math.min(OFFICE_CAT_POINTS.day, today.reduce((sum, times, at) => sum + times * CAT_KINDS[at].each, 0));
/** 짧은 글(칭호 · 쪽지)의 다듬기. 서버 글의 글자 목록과 같다. */
const tidy = (text: unknown): string => String(text ?? '').replace(/[\u0001-\u0020\u007F-\u00A0\u1680\u2000-\u200C\u200E\u200F\u2028-\u202F\u205F-\u2069\u3000\uFEFF]+/g, ' ').trim();

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** 정수 칸에 들어가는 수. 소수나 너무 큰 수는 서버가 부르기를 통째로 거절한다(22P02 · 22003). */
const isInteger = (value: unknown): value is number => Number.isInteger(value) && Math.abs(value as number) < 2 ** 31;
/** UUID 칸에 들어갔다 나온 값(소문자). UUID 가 아니면 null. */
const uuid = (value: unknown): string | null => (typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) ? value.toLowerCase() : null);
/** JSONB 에 들어갔다 나온 값: 없는 칸(undefined)은 사라진다. */
const stored = (value: unknown): unknown => JSON.parse(JSON.stringify(value) ?? 'null');
/** JSONB 의 = : 칸의 순서는 보지 않고 배열의 순서는 본다. */
const inOrder = (value: unknown): string => JSON.stringify(value, (_key, item: unknown) => (isRecord(item) ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]])) : item)) ?? '';
const sameJson = (a: unknown, b: unknown): boolean => inOrder(a) === inOrder(b);
/** octet_length(값::text). PostgreSQL 은 JSONB 를 글로 적을 때 쉼표와 쌍점 뒤에 한 칸을 둔다. */
function jsonbBytes(value: unknown): number {
  const spaces = (item: unknown): number => {
    if (typeof item !== 'object' || item === null) return 0;
    const inside = Object.values(item), commas = Math.max(0, inside.length - 1);
    return inside.reduce((sum: number, one) => sum + spaces(one), commas + (Array.isArray(item) ? 0 : inside.length));
  };
  return new TextEncoder().encode(JSON.stringify(value)).length + spaces(value);
}

/** 서버의 office_deco_clean: 손님 그림 묶음을 검사해 정해진 모양으로 다시 적는다(모르는 칸은 버린다). 어긋나면 null. */
function decoClean(value: unknown): { arts: unknown[]; items: unknown[] } | null {
  if (!isRecord(value) || jsonbBytes(value) > 420_000 || !Array.isArray(value.arts) || !Array.isArray(value.items) || value.arts.length > 6 || value.items.length > 12) return null;
  const arts: Record<string, unknown>[] = [], items: Record<string, unknown>[] = [];
  for (const art of value.arts) {
    if (!isRecord(art) || typeof art.id !== 'string' || typeof art.data !== 'string') return null;
    const { id, data } = art;
    if (!/^art-[sf][12][12]-[1-9][0-9]{0,5}$/.test(id) || arts.some((one) => one.id === id) || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)
      || data.length !== Math.ceil(Number(id[5]) * Number(id[6]) * 4096 / 3) * 4) return null;
    const one: Record<string, unknown> = { id, data };
    for (const face of ['side', 'back'] as const) {
      const text = art[face];
      if (typeof text === 'string') {
        if (id[4] !== 's' || text.length !== data.length || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return null;
        one[face] = text;
      } else if (text !== null && face in art) return null;
    }
    arts.push(one);
  }
  for (const item of value.items) {
    if (!isRecord(item) || typeof item.id !== 'string' || typeof item.art !== 'string' || typeof item.x !== 'number' || typeof item.z !== 'number' || typeof item.rot !== 'number') return null;
    if (!/^[A-Za-z0-9_-]{1,48}$/.test(item.id) || items.some((one) => one.id === item.id) || !arts.some((one) => one.id === item.art)
      || Math.abs(item.x) > 1088 || Math.abs(item.z) > 1088 || ![0, 1, 2, 3].includes(item.rot)) return null;
    items.push({ id: item.id, art: item.art, x: item.x, z: item.z, rot: item.rot });
  }
  return { arts, items };
}

function isTables(value: unknown): value is Tables {
  return isRecord(value) && typeof value.live === 'boolean' && typeof value.room === 'string' && Array.isArray(value.viewers)
    && (value.layout === null || isRecord(value.layout)) && isRecord(value.arts) && isRecord(value.people) && Array.isArray(value.chat) && isInteger(value.nextChat);
}

/**
 * 가짜 서버. 첫 인자 me 는 로그인한 계정의 id 이고(진짜는 세션 토큰), 로그인이 없으면 null 이다.
 * 답의 value 는 **서버가 주는 JSON 그대로**다 — 출입의 답에 방 이름(room)이 들어 있으니, 화면에 줄 때는 다리가 뺀다.
 */
export function createOfficeTogetherPreview(options: OfficeTogetherPreviewOptions) {
  const owner = options.owner ?? OFFICE_TOGETHER_PREVIEW_OWNER, now = options.now ?? Date.now;
  const storage = options.storage ?? (() => window.localStorage);
  const openChannel = options.openChannel ?? (() => {
    if (typeof BroadcastChannel === 'undefined') return null;
    const opened = new BroadcastChannel(OFFICE_TOGETHER_PREVIEW_CHANNEL) as BroadcastChannel & { unref?: () => void };
    opened.unref?.();
    return opened as unknown as OfficeTogetherChannel;
  });
  const listeners = new Set<(what: OfficeTogetherSignal) => void>();
  let channel: OfficeTogetherChannel | null | undefined, tail: Promise<unknown> = Promise.resolve();

  const tell = (what: OfficeTogetherSignal) => { for (const listener of [...listeners]) listener(what); };
  /** 창마다 채널 하나: 보낸 채널에는 자기 글이 돌아오지 않으므로 '누가 보냈나'를 싣지 않아도 두 번 들리지 않는다. */
  function wire(): OfficeTogetherChannel | null {
    if (channel !== undefined) return channel;
    channel = openChannel();
    channel?.addEventListener('message', ({ data }) => {
      const what = isRecord(data) ? data.what : null;
      if (what === 'access' || what === 'scene' || what === 'chat') tell(what);
    });
    return channel;
  }
  function inLine<T>(run: () => Promise<T>): Promise<T> {
    const locks = options.locks === undefined ? (typeof navigator !== 'undefined' && navigator.locks) || null : options.locks;
    if (locks) return locks.request(OFFICE_TOGETHER_PREVIEW_LOCK, run);
    const turn = tail.then(run);
    tail = turn.catch(() => undefined);
    return turn;
  }
  const newRoom = () => createUuid().replace(/-/g, '');

  function open(): Tables {
    const text = storage().getItem(OFFICE_TOGETHER_PREVIEW_KEY);
    if (text !== null) {
      try { const value: unknown = JSON.parse(text); if (isTables(value)) return value; } catch { /* 깨진 글 */ }
      storage().setItem(`${OFFICE_TOGETHER_PREVIEW_KEY}.broken`, text);
    }
    return { live: true, room: newRoom(), viewers: [], layout: null, arts: {}, people: {}, chat: [], nextChat: 1 };
  }

  /** 부르기 하나 = 트랜잭션 하나: 줄을 서서 읽고, 고친 것을 글 하나로 한 번에 적고, 적힌 뒤에만 알린다. */
  async function call<T>(run: (tables: Tables, signal: (what: OfficeTogetherSignal) => void) => T): Promise<OfficeAnswer<T>> {
    const signals: OfficeTogetherSignal[] = [];
    const answer = await inLine(async (): Promise<OfficeAnswer<T>> => {
      let tables: Tables;
      try { tables = open(); } catch { return no('offline', UNREACHABLE); }
      let value: T;
      try { value = run(tables, (what) => signals.push(what)); } catch (error) {
        signals.length = 0;
        if (error instanceof Refusal) return no(error.why, error.message);
        throw error;
      }
      const next = JSON.stringify(tables);
      if (next !== storage().getItem(OFFICE_TOGETHER_PREVIEW_KEY)) {
        try { storage().setItem(OFFICE_TOGETHER_PREVIEW_KEY, next); } catch { signals.length = 0; return no('refused', FULL); }
      }
      return { ok: true, value };
    });
    for (const what of signals) { wire()?.postMessage({ what }); tell(what); }
    return answer;
  }

  // ── 안쪽 함수: 서버 글의 office_can_enter · office_access_of · office_person · office_chat_page ──

  const isUser = (id: string) => options.users().some((user) => user.id === id);
  const canEnter = (tables: Tables, id: string) => id === owner || (tables.viewers.includes(id) && tables.layout !== null);
  function accessOf(tables: Tables, me: string) {
    if (!canEnter(tables, me)) return { allowed: false };
    return {
      allowed: true, owner: me === owner, live: tables.live, room: tables.room, version: tables.layout?.version ?? 0, savedAt: tables.layout?.savedAt ?? null,
      people: options.users().map((user) => user.id).filter((id) => id === owner || tables.viewers.includes(id)).sort(),
    };
  }
  /** 로그인이 없거나, 계정이 지워져 세션도 함께 끝난 사람. */
  function signedIn(me: string | null): string {
    if (me === null || !isUser(me)) throw new Refusal('sign-in', SIGN_IN);
    return me;
  }
  function person(tables: Tables, caller: string | null, ownerOnly = false): string {
    const me = signedIn(caller);
    if (!canEnter(tables, me)) throw new Refusal('denied', DENIED);
    if (ownerOnly && me !== owner) throw new Refusal('denied', '사무실의 주인만 할 수 있어요.');
    return me;
  }
  function chatPage(tables: Tables, after: number) {
    const day = Math.floor((now() + SEOUL) / DAY);
    tables.chat = tables.chat.filter((line) => Date.parse(line.at) >= day * DAY - SEOUL);
    return { day: new Date(day * DAY).toISOString().slice(0, 10), lines: tables.chat.filter((line) => line.id > after).slice(-200) };
  }
  const titlesOf = (tables: Tables) => Object.fromEntries(Object.entries(tables.titles ?? {}).filter(([id]) => isUser(id)));
  /** 사람(계정) → 값의 모음에서, 지금 들어올 수 있는 사람의 것만. */
  const ofPeople = <T>(rows: Record<string, T>, people: readonly string[]) => Object.entries(rows).filter(([id]) => people.includes(id));
  function doodlesPage(tables: Tables, people: readonly string[], have: Record<string, unknown>) {
    const rows = ofPeople(tables.doodles ?? {}, people);
    return {
      now: Object.fromEntries(rows.map(([id, row]) => [id, row.version])),
      // 또렷한 판은 있을 때만 싣는다(서버와 같다 — 없는 낙서의 답은 예전과 글자 하나 다르지 않다).
      changed: Object.fromEntries(rows.filter(([id, row]) => have[id] !== row.version).map(([id, { by, at, data, fine }]) => [id, { by, at, data, ...(fine ? { fine } : {}) }])),
    };
  }
  const stickySent = ({ id, by, body, color, at, place }: StickyRow) => (place ? { id, by, text: body, color, at, ...place } : { id, by, text: body, color, at });
  /** 서버의 p_x · p_y · p_size 검사(숫자 · 0~1 · 0.6~2)와 반올림. */
  const stickyPlace = (x: unknown, y: unknown, size: unknown) => readOfficeStickyPlace({ x, y, size });
  /** 서버의 두 붙이기(인자 다섯 · 자리와 함께)는 자리만 다르다. */
  function addSticky(tables: Tables, signal: (what: OfficeTogetherSignal) => void, me: string | null, desk: unknown, paper: unknown, body: unknown, color: unknown, place: OfficeStickyPlace | null | undefined) {
    const caller = person(tables, me), id = uuid(paper), text = tidy(body);
    if (typeof desk !== 'string' || !isUser(desk) || !canEnter(tables, desk)) return refuse('사무실에 들어올 수 있는 사람의 책상에만 붙일 수 있어요.');
    if (!id || text === '' || [...text].length > OFFICE_STICKY.text) return refuse('쪽지는 80자까지 쓸 수 있어요.');
    if (typeof color !== 'string' || !STICKY_COLORS.includes(color)) return refuse('쪽지의 색이 올바르지 않아요.');
    if (place === null) return refuse('쪽지의 자리가 올바르지 않아요.');
    const rows = tables.stickies ??= [], sent = rows.find((row) => row.id === id);
    if (sent) return sent.by === caller ? stickySent(sent) : refuse('쪽지를 붙일 수 없어요.');
    const there = rows.filter((row) => row.desk === desk);
    if (there.length >= OFFICE_STICKY.desk) return refuse('이 책상에는 쪽지를 6장까지 붙일 수 있어요.');
    if (caller !== desk && there.filter((row) => row.by === caller).length >= OFFICE_STICKY.each) return refuse('한 책상에는 2장까지 붙일 수 있어요. 앞의 것을 떼고 붙여 주세요.');
    const row: StickyRow = { id, desk, body: text, color, by: caller, at: new Date(now()).toISOString(), ...(place ? { place } : {}) };
    rows.push(row);
    signal('scene');
    return stickySent(row);
  }
  function stickiesPage(tables: Tables, people: readonly string[], have: Record<string, unknown>) {
    const desks: Record<string, StickyRow[]> = {};
    for (const row of tables.stickies ?? []) {
      const papers = desks[row.desk] ??= [];
      papers.push(row);
      // 과거 자료가 상한을 넘으면 최근 여섯 장만 보인다. 직접 한 장 떼면 앞의 쪽지가 다시 보인다.
      if (papers.length > OFFICE_STICKY.desk) papers.shift();
    }
    // 표식의 글자는 서버의 것(md5)과 다르다. 앱은 같은지만 본다. 자리 · 크기가 바뀌면 표식도 바뀐다(서버와 같다).
    const rows = ofPeople(desks, people).map(([id, papers]) => [id, officeMark(papers.map(({ id: paper, place }) => (place ? `${paper}@${place.x},${place.y},${place.size}` : paper))), papers] as const);
    return { now: Object.fromEntries(rows.map(([id, mark]) => [id, mark])), changed: Object.fromEntries(rows.filter(([id, mark]) => have[id] !== mark).map(([id, , papers]) => [id, papers.map(stickySent)])) };
  }
  const looseToday = (tables: Tables) => (tables.loose ?? []).filter((row) => row.day === officeKoreanDay(now()));
  /** 고양이의 오늘과 조절판. 날이 지났으면 오늘의 수만 처음이다(표는 고치지 않는다 — 읽기도 이것을 쓴다). */
  function catState(tables: Tables): CatState {
    const row = tables.cat?.state, day = officeKoreanDay(now());
    return row && row.day >= day ? row : { day, used: 0, usedAt: null, spilled: 0, tune: row?.tune ?? OFFICE_CAT_TUNE };
  }
  const catTable = (tables: Tables) => tables.cat ??= { bonds: {}, state: catState(tables) };
  const catWarm = (row: CatBond) => row.warm * 0.5 ** (Math.max(0, now() - row.at) / CAT_HALF);
  /** 서버의 office_cat_note: 그날의 일에 더한다. 0 은 적지 않고, 장난 받지 않기를 켠 사람의 이름도 적지 않으며, 헬리콥터는 가장 큰 수가 남는다. */
  function catNote(tables: Tables, rows: [kind: string, n: number, who?: string | null, what?: string | null][]) {
    const days = catTable(tables).days ??= {};
    for (const [kind, more, who = null, what = null] of rows) {
      if (more <= 0) continue;
      const key = `${officeKoreanDay(now())} ${kind}`, was = days[key], named = who !== null && tables.people[who]?.noprank !== true ? who : null;
      days[key] = { n: Math.min(999, kind === 'heli' ? Math.max(was?.n ?? 0, more) : (was?.n ?? 0) + more), who: named ?? was?.who ?? null, what: what ?? was?.what ?? null };
    }
  }
  /** 서버의 office_cat_me: 줄이 없으면 모두 0. */
  function catMe(tables: Tables, id: string) {
    const row = tables.cat?.bonds[id];
    return {
      points: row?.points ?? 0, warm: row ? catWarm(row) : 0,
      today: row && row.day >= officeKoreanDay(now()) ? row.today : CAT_KINDS.map(() => 0), gifts: row?.gifts ?? OFFICE_CAT_GIFTS.map(() => 0),
      met: row?.met ?? null,
    };
  }
  const artVersions = (tables: Tables) => Object.fromEntries(Object.entries(tables.arts).map(([id, art]) => [id, art.version]));
  /** 맞추기에 싣는 그림 한 장: 옆면 · 뒷면은 있을 때만. */
  const artSent = (id: string, art: Tables['arts'][string]) => ({ id, data: art.data, ...(art.side !== undefined && { side: art.side }), ...(art.back !== undefined && { back: art.back }) });
  /** 서버의 office_deco_page: 저장한 적 있는 사람의 번호와, 번호가 다른 사람의 묶음. 들어올 수 있는 사람의 것만. */
  function decoPage(tables: Tables, people: readonly string[], have: Record<string, unknown>) {
    const rows = ofPeople(tables.people, people).filter(([, row]) => (row.decoVersion ?? 0) > 0);
    return {
      now: Object.fromEntries(rows.map(([id, row]) => [id, row.decoVersion])),
      changed: Object.fromEntries(rows.filter(([id, row]) => have[id] !== row.decoVersion).map(([id, row]) => [id, row.deco ?? null])),
    };
  }

  // ── 래퍼 여덟과 칭호 하나, 책상에서 놀기 넷, 고양이의 기억 넷 ──

  return {
    weatherOwner: owner,
    /** 내가 사무실을 볼 수 있나. 로그인한 누구나 부르고, 명단 밖이면 {"allowed": false} 뿐이다. */
    access: (me: string | null): Promise<OfficeAnswer<unknown>> => call((tables) => accessOf(tables, signedIn(me))),

    viewerSet: (me: string | null, id: unknown, on: unknown): Promise<OfficeAnswer<unknown>> => call((tables, signal) => {
      const caller = person(tables, me, true);
      if (typeof id !== 'string' || typeof on !== 'boolean' || id === owner) return refuse('고를 사람이 올바르지 않아요.');
      const there = tables.viewers.includes(id);
      if (on && !there) {
        if (!isUser(id)) return refuse('없는 사용자예요.');
        tables.viewers.push(id);
        signal('access');
      } else if (!on && there) {
        tables.viewers = tables.viewers.filter((viewer) => viewer !== id);
        tables.room = newRoom();
        signal('access');
      }
      return accessOf(tables, caller);
    }),

    liveSet: (me: string | null, on: unknown): Promise<OfficeAnswer<unknown>> => call((tables, signal) => {
      const caller = person(tables, me, true);
      if (typeof on !== 'boolean') return refuse('켤지 끌지가 올바르지 않아요.');
      if (tables.live !== on) { tables.live = on; signal('access'); }
      if (!on) tables.chat = [];
      return accessOf(tables, caller);
    }),

    sync: (me: string | null, have: unknown): Promise<OfficeAnswer<unknown>> => call((tables) => {
      const caller = person(tables, me), asked = stored(have ?? {});
      if (!isRecord(asked) || jsonbBytes(asked) > 40_000) return refuse('사무실 읽기 요청이 올바르지 않아요.');
      const { layout } = tables, arts = isRecord(asked.arts) ? asked.arts : {}, people = isRecord(asked.people) ? asked.people : {};
      const rows = Object.entries(tables.people).filter(([id]) => isUser(id));
      const changed = (part: 'desk' | 'avatar') => Object.fromEntries(rows.filter(([id, row]) => {
        const mine = people[id], version = row[`${part}Version`];
        return version > 0 && (Array.isArray(mine) ? mine[part === 'desk' ? 0 : 1] : undefined) !== version;
      }).map(([id, row]) => [id, row[part]]));
      const access = accessOf(tables, caller), inside = access.people ?? [];
      return {
        access,
        scene: layout ? {
          version: layout.version, format: layout.format, savedAt: layout.savedAt, mine: Array.isArray(asked.pending) && asked.pending.includes(layout.requestId),
          ...(asked.scene !== layout.version && { layout: layout.layout }),
        } : { version: 0 },
        arts: { now: artVersions(tables), changed: Object.keys(tables.arts).sort().filter((id) => arts[id] !== tables.arts[id].version).map((id) => artSent(id, tables.arts[id])) },
        people: { now: Object.fromEntries(rows.map(([id, row]) => [id, [row.deskVersion, row.avatarVersion]])), desks: changed('desk'), avatars: changed('avatar') },
        chat: tables.live && typeof asked.chat === 'number' ? chatPage(tables, asked.chat) : null,
        titles: titlesOf(tables),
        doodles: isRecord(asked.doodles) ? doodlesPage(tables, inside, asked.doodles) : null,
        stickies: isRecord(asked.stickies) ? stickiesPage(tables, inside, asked.stickies) : null,
        loose: asked.loose === true ? looseToday(tables).map(({ of, at }) => [...of, ...at]) : null,
        // 묻는 앱에게만 붙인다 — 묻지 않은 앱(v1.163.0)의 답에는 이 칸이 아예 없다.
        ...(isRecord(asked.deco) && { deco: decoPage(tables, inside, asked.deco) }),
        // '장난 받지 않기'(v1.170.0 — 서버 글 2026-12-20-office-noprank.sql)도 묻는 앱에게만. 들어올 수 있는 사람 가운데 계정에 적은 사람만(켬 · 끔).
        ...(asked.noprank === true && { noprank: Object.fromEntries(rows.filter(([id, row]) => typeof row.noprank === 'boolean' && inside.includes(id)).map(([id, row]) => [id, row.noprank])) }),
      };
    }),

    sceneSave: (me: string | null, save: OfficeSceneSave): Promise<OfficeAnswer<unknown>> => call((tables, signal) => {
      person(tables, me, true);
      const { expected, format } = save, requestId = uuid(save.requestId), unanswered = (save.unanswered ?? []).map(uuid), layout = stored(save.layout), arts = stored(save.arts ?? []), cur = tables.layout;
      if (!isInteger(expected) || expected < 0 || !requestId || unanswered.includes(null) || unanswered.length > 20 || !isInteger(format) || format < 1
        || !isRecord(layout) || jsonbBytes(layout) > 400_000 || layout.version !== 1 || !Array.isArray(layout.rooms) || layout.rooms.length < 1
        || !Array.isArray(layout.props) || !Array.isArray(layout.wallItems) || !Array.isArray(arts)) return refuse(BAD_SCENE);
      if (cur?.requestId !== requestId) {
        if ((cur?.version ?? 0) !== expected && !(cur && unanswered.includes(cur.requestId))) throw new Refusal('conflict', CONFLICT);
        if (cur && cur.format > format) return refuse('더 새로운 버전에서 저장한 사무실이에요. 앱을 업데이트한 뒤에 꾸며 주세요.');
        const version = (cur?.version ?? 0) + 1;
        let changed = !cur || cur.format !== format || !sameJson(cur.layout, layout) || unanswered.length > 0;
        for (const art of arts) {
          const { id, data } = isRecord(art) ? art : { id: null, data: null };
          if (typeof id !== 'string' || !/^art-[sf][12][12]-[1-9][0-9]{0,5}$/.test(id) || typeof data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)
            || data.length !== Math.ceil(Number(id[5]) * Number(id[6]) * 4096 / 3) * 4) return refuse(BAD_ART);
          // 옆면 · 뒷면(v1.164.0): 칸이 있으면 그 값(null 은 비움), 없으면(옛 앱) 앞면이 그대로일 때만 남긴다.
          const was = tables.arts[id], faces: { side?: string; back?: string } = {};
          for (const face of ['side', 'back'] as const) {
            const given = isRecord(art) && face in art ? art[face] : was?.data === data ? was[face] : undefined;
            if (given === undefined || given === null) continue;
            if (typeof given !== 'string' || id[4] !== 's' || given.length !== data.length || !/^[A-Za-z0-9+/]+={0,2}$/.test(given)) return refuse(BAD_ART);
            faces[face] = given;
          }
          if (was?.data !== data || was.side !== faces.side || was.back !== faces.back) { tables.arts[id] = { version, data, ...faces }; changed = true; }
        }
        for (const id of Object.keys(tables.arts)) if (save.drop?.includes(id)) { delete tables.arts[id]; changed = true; }
        if (Object.keys(tables.arts).length > 60) return refuse('그림은 60개까지 만들 수 있어요.');
        if (changed) {
          tables.layout = { version, requestId, format, layout, savedAt: new Date(now()).toISOString() };
          signal(cur ? 'scene' : 'access');
        }
      }
      return { version: tables.layout!.version, savedAt: tables.layout!.savedAt, arts: artVersions(tables) };
    }),

    meSave: (me: string | null, part: unknown, value: unknown): Promise<OfficeAnswer<unknown>> => call((tables, signal) => {
      const caller = person(tables, me);
      let next = stored(value ?? null);
      if ((part !== 'desk' && part !== 'avatar') || (next !== null && !isRecord(next))) return refuse('저장할 내용의 모양이 올바르지 않아요.');
      if (part === 'desk' && next) {
        const { items, arts = [] } = next;
        // 또렷한 그림(fine)은 길이가 정해진 글이고, 그것을 뺀 크기는 예전 한도 그대로다(2026-12-15-office-desk-fine.sql).
        const slim = Array.isArray(next.arts) ? stored({ ...next, arts: next.arts.map((art) => (isRecord(art) ? { ...art, fine: undefined } : art)) }) : next;
        if (jsonbBytes(next) > 320_000 || jsonbBytes(slim) > 24_000 || !Array.isArray(items) || items.length > 10 || !Array.isArray(arts) || arts.length > 12
          || arts.some((art) => !isRecord(art) || !/^drawn-[1-9][0-9]{0,3}$/.test(String(art.id)) || typeof art.data !== 'string' || art.data.length !== 1368
            || ('fine' in art && !(typeof art.fine === 'string' && [6484, 22868].includes(art.fine.length) && /^[A-Za-z0-9+/]+={0,2}$/.test(art.fine))))) return refuse(BAD_DESK);
      } else if (part === 'avatar' && next) {
        const avatar = next;
        if (POSES.some((pose) => typeof avatar[pose] !== 'string' || !/^[A-Za-z0-9+/]{8192}$/.test(avatar[pose] as string))) return refuse('저장할 캐릭터의 모양이 올바르지 않아요.');
        next = Object.fromEntries(POSES.map((pose) => [pose, avatar[pose]]));
      }
      const row = tables.people[caller] ??= { deskVersion: 0, desk: null, avatarVersion: 0, avatar: null }, number = `${part}Version` as const;
      if (row[number] === 0 || !sameJson(row[part], next)) { row[number]++; row[part] = next; signal('scene'); }
      return { version: row[number] };
    }),

    titleSet: (me: string | null, id: unknown, title: unknown, tone: unknown): Promise<OfficeAnswer<unknown>> => call((tables, signal) => {
      const caller = person(tables, me);
      if (id !== caller && caller !== owner) return refuse('칭호는 자기 것만 정할 수 있어요.');
      if (typeof id !== 'string' || !isUser(id) || !canEnter(tables, id)) return refuse('사무실에 들어올 수 있는 사람의 칭호만 정할 수 있어요.');
      const text = tidy(title), titles = tables.titles ??= {}, now = titles[id];
      if ([...text].length > OFFICE_TITLE_MAX) return refuse('칭호는 12자까지 쓸 수 있어요.');
      if (text && !(isInteger(tone) && tone >= 0 && tone < OFFICE_TITLE_TONES)) return refuse('칭호의 색이 올바르지 않아요.');
      if (!text) { if (now) { delete titles[id]; signal('scene'); } }
      else if (now?.text !== text || now.tone !== tone) { titles[id] = { text, tone: tone as number }; signal('scene'); }
      return { titles: titlesOf(tables) };
    }),

    /** 내 '장난 받지 않기'(서버의 office_session_noprank_set). 자기 것만 — 주인도 남의 것은 22023. 값이 그대로면 쓰지도 알리지도 않는다(서버와 같다). */
    noprankSet: (me: string | null, id: unknown, on: unknown): Promise<OfficeAnswer<unknown>> => call((tables, signal) => {
      const caller = person(tables, me);
      if (typeof id !== 'string' || typeof on !== 'boolean') return refuse('설정의 모양이 올바르지 않아요.');
      if (id !== caller) return refuse('내 설정만 바꿀 수 있어요.');
      const row = tables.people[caller] ??= { deskVersion: 0, desk: null, avatarVersion: 0, avatar: null };
      if (row.noprank !== on) { row.noprank = on; signal('scene'); }
      return { on };
    }),

    /**
     * data 가 null 이면 지운다. fine 을 주지 않으면(undefined — 넷 인자의 함수, 옛 앱) data 만 걸고 또렷한 판을 비우며, data 가 이미 그대로면 아무것도
     * 쓰지 않는다. fine 을 주면(다섯 인자의 함수) data · fine 이 둘 다 그대로일 때만 쓰지 않는다. 서버 글 2026-12-17-office-doodle-fine.sql 과 같다.
     */
    doodleSave: (me: string | null, id: unknown, expected: unknown, data: unknown, fine?: unknown): Promise<OfficeAnswer<unknown>> => call((tables, signal) => {
      const caller = person(tables, me), five = fine !== undefined;
      if (typeof id !== 'string' || !isUser(id) || !canEnter(tables, id)) return refuse('사무실에 들어올 수 있는 사람의 모니터에만 그릴 수 있어요.');
      if (!isInteger(expected) || expected < 0 || !(data === null || (typeof data === 'string' && data.length === OFFICE_DOODLE_CHARS && /^[A-Za-z0-9+/]+$/.test(data)))) return refuse('저장할 낙서의 모양이 올바르지 않아요.');
      if (five && !(fine === null || (data !== null && typeof fine === 'string' && fine.length === OFFICE_DOODLE_FINE_CHARS && /^[A-Za-z0-9+/]+$/.test(fine)))) return refuse('저장할 낙서의 모양이 올바르지 않아요.');
      const doodles = tables.doodles ??= {}, at = doodles[id], sharp = five ? fine as string | null : null;
      if ((at?.data ?? null) === data && (!five || (at?.fine ?? null) === sharp)) return { version: at?.version ?? 0, at: at?.at ?? null };
      if ((at?.version ?? 0) !== expected) throw new Refusal('conflict', '그사이 다른 사람이 먼저 그렸어요.');
      if (data === null && ![id, at?.by, owner].includes(caller)) return refuse('낙서는 자리 주인과 그린 사람만 지울 수 있어요.');
      const next = doodles[id] = { version: expected + 1, data, by: caller, at: new Date(now()).toISOString(), ...(sharp ? { fine: sharp } : {}) };
      signal('scene');
      return { version: next.version, at: next.at };
    }),

    stickyAdd: (me: string | null, desk: unknown, paper: unknown, body: unknown, color: unknown): Promise<OfficeAnswer<unknown>> => call((tables, signal) => (
      addSticky(tables, signal, me, desk, paper, body, color, undefined)
    )),

    /** 자리 · 크기와 함께 붙인다(v1.163.0, 서버의 office_session_sticky_add_at). */
    stickyAddAt: (me: string | null, desk: unknown, paper: unknown, body: unknown, color: unknown, x: unknown, y: unknown, size: unknown): Promise<OfficeAnswer<unknown>> => call((tables, signal) => (
      addSticky(tables, signal, me, desk, paper, body, color, stickyPlace(x, y, size))
    )),

    /** 옮기기 · 크기(서버의 office_session_sticky_move). 받은 사람 · 붙인 사람 · 사무실의 주인. 같은 자리면 쓰지 않는다. 떨어진 것은 conflict. */
    stickyMove: (me: string | null, paper: unknown, x: unknown, y: unknown, size: unknown): Promise<OfficeAnswer<unknown>> => call((tables, signal) => {
      const caller = person(tables, me), id = uuid(paper), place = stickyPlace(x, y, size);
      if (!id || !place) return refuse('쪽지의 자리가 올바르지 않아요.');
      const row = (tables.stickies ?? []).find((one) => one.id === id);
      if (!row) throw new Refusal('conflict', '그사이 쪽지가 떨어졌어요.');
      if (![row.desk, row.by, owner].includes(caller)) return refuse('쪽지는 받은 사람과 붙인 사람만 옮길 수 있어요.');
      const was = row.place;
      if (!was || was.x !== place.x || was.y !== place.y || was.size !== place.size) { row.place = place; signal('scene'); }
      return stickySent(row);
    }),

    stickyRemove: (me: string | null, paper: unknown): Promise<OfficeAnswer<unknown>> => call((tables, signal) => {
      const caller = person(tables, me), id = uuid(paper), row = (tables.stickies ?? []).find((one) => one.id === id);
      if (row) {
        if (![row.desk, row.by, owner].includes(caller)) return refuse('쪽지는 받은 사람과 붙인 사람만 뗄 수 있어요.');
        tables.stickies = tables.stickies!.filter((one) => one !== row);
        signal('scene');
      }
      return { id };
    }),

    /** 물건의 바닥 자리. 둘 다 null 이면 제자리다. 신호는 없다 — 보고 있는 사람에게는 실시간 통로가 알린다. */
    looseSet: (me: string | null, of: unknown, kind: unknown, x: unknown, z: unknown, atX: unknown, atZ: unknown): Promise<OfficeAnswer<unknown>> => call((tables) => {
      person(tables, me);
      if (typeof of !== 'string' || !isUser(of) || !canEnter(tables, of)) return refuse('지금은 그 물건을 옮길 수 없어요.');
      const step = (value: unknown): value is number => isInteger(value) && Math.abs(value) <= 64, spot = (value: unknown): value is number => Number.isFinite(value) && Math.abs(value as number) <= 1088;
      if (typeof kind !== 'string' || !/^[a-z][a-z0-9-]{0,23}$/.test(kind) || !step(x) || !step(z) || !((atX === null && atZ === null) || (spot(atX) && spot(atZ)))) return refuse('물건의 자리가 올바르지 않아요.');
      const is = (row: LooseRow) => row.of[0] === of && row.of[1] === kind && row.of[2] === x && row.of[3] === z, today = looseToday(tables), others = today.filter((row) => !is(row));
      if (atX !== null && others.length === today.length && today.length >= 40) return refuse('오늘은 바닥에 더 둘 수 없어요.');
      const round = (value: unknown) => Math.round((value as number) * 100) / 100 + 0;
      tables.loose = atX === null ? others : [...others, { of: [of, kind, x, z], at: [round(atX), round(atZ)], day: officeKoreanDay(now()) }];
      return { ok: true };
    }),

    /** 손님 그림 묶음(v1.164.0, 서버의 office_session_deco_save). 자기 것 — 사무실의 주인은 남의 것도. null 은 다 치움. */
    decoSave: (me: string | null, id: unknown, expected: unknown, value: unknown): Promise<OfficeAnswer<unknown>> => call((tables, signal) => {
      const caller = person(tables, me);
      if (typeof id !== 'string' || !isInteger(expected) || expected < 0) return refuse(BAD_ART);
      if (id !== caller && caller !== owner) return refuse('내가 놓은 그림만 고칠 수 있어요.');
      if (!isUser(id) || !canEnter(tables, id)) return refuse('고를 사람이 올바르지 않아요.');
      const asked = stored(value ?? null), clean = asked === null ? null : decoClean(asked);
      if (asked !== null && clean === null) return refuse(BAD_ART);
      if (clean !== null) tables.people[id] ??= { deskVersion: 0, desk: null, avatarVersion: 0, avatar: null };
      const row = tables.people[id];
      if (!row) return { version: 0 };
      if (sameJson(row.deco ?? null, clean)) return { version: row.decoVersion ?? 0 };
      if ((row.decoVersion ?? 0) !== expected) throw new Refusal('conflict', CONFLICT);
      row.decoVersion = expected + 1; row.deco = clean;
      signal('scene');
      return { version: row.decoVersion };
    }),

    /** 내 캐릭터 보관 읽기(서버의 office_session_kit_read). 자기 것만 — 주인도 남의 것은 22023. 번호가 have 와 다른 갈래만 글을 싣는다. */
    kitRead: (me: string | null, userId: unknown, have: unknown): Promise<OfficeAnswer<unknown>> => call((tables) => {
      const caller = person(tables, me);
      if (userId !== caller) return refuse(OFFICE_KIT_SAYS.mineRead);
      const rows = tables.kit?.[caller] ?? {}, known = readOfficeKitHave(have), parts = OFFICE_KIT_PARTS.filter((part) => rows[part]);
      return {
        now: Object.fromEntries(parts.map((part) => [part, rows[part]!.version])),
        changed: Object.fromEntries(parts.filter((part) => known[part] !== rows[part]!.version).map((part) => [part, { ...rows[part]! }])),
      };
    }),
    /** 내 캐릭터 보관 한 갈래 저장(서버의 office_session_kit_save). 같은 글이면 쓰지 않고 지금 번호, 번호가 어긋나면 conflict. 신호는 없다(서버와 같다). */
    kitSave: (me: string | null, userId: unknown, part: unknown, expected: unknown, text: unknown, at: unknown): Promise<OfficeAnswer<unknown>> => call((tables) => {
      const caller = person(tables, me);
      if (userId !== caller) return refuse(OFFICE_KIT_SAYS.mine);
      const problem = officeKitSaveProblem(part, expected, text, at);
      if (problem) return refuse(problem);
      // 앞날의 '고친 때'는 지금으로 낮춘다(서버와 같다 — 시계가 앞선 PC 가 늘 이기지 않게).
      const when = at === null ? null : new Date(Math.min(Date.parse(at as string), now())).toISOString();
      const mine = (tables.kit ??= {})[caller] ??= {}, row = mine[part as OfficeKitPart];
      if (!row) {
        if (expected !== 0) throw new Refusal('conflict', CONFLICT);
        mine[part as OfficeKitPart] = { version: 1, text: text as string, at: when };
        return { version: 1, at: when };
      }
      if (row.text === text) return { version: row.version, at: row.at };
      if (row.version !== expected) throw new Refusal('conflict', CONFLICT);
      Object.assign(row, { version: row.version + 1, text, at: when });
      return { version: row.version, at: when };
    }),

    /** 액팅 읽기(서버의 office_session_acts_read). 내 조각 전부와, 들어올 수 있는 동료의 지금 입은 것(look · wear · 그 벌). 본문은 한 번에 OFFICE_ACTS_BODY 쯤에서 끊는다. */
    actsRead: (me: string | null, userId: unknown, value: unknown): Promise<OfficeAnswer<unknown>> => call((tables) => {
      const caller = person(tables, me);
      if (userId !== caller) return refuse('로그인한 계정이 달라요.');
      const ask = readOfficeActsAsk(value);
      let left = OFFICE_ACTS_BODY;
      const page = (id: string, have: OfficeActsHave, all: boolean) => {
        const rows = tables.acts?.[id] ?? {}, worn = readOfficeActsLook(rows.look?.text)?.outfit, out: { now: OfficeActsHave; changed: Record<string, unknown> } = { now: {}, changed: {} };
        for (const [piece, row] of Object.entries(rows).sort(([a], [b]) => Number(b === 'look') - Number(a === 'look') || (a < b ? -1 : 1))) {
          if (!all && piece !== 'look' && piece !== 'wear' && piece !== worn) continue;
          out.now[piece] = row.version;
          if (have[piece] !== row.version && left > 0) { out.changed[piece] = { ...row }; left -= row.text?.length ?? 0; }
        }
        return out;
      };
      const mine = ask.mine && page(caller, ask.mine, true), others: Record<string, unknown> = {};
      for (const [id, have] of Object.entries(ask.others).sort(([a], [b]) => (a < b ? -1 : 1))) if (options.users().some((user) => user.id === id) && canEnter(tables, id)) others[id] = page(id, have, false);
      return { mine, others };
    }),
    /** 액팅 한 조각 저장 · 지우기(서버의 office_session_acts_save). 신호는 없다 — 같이 있는 사람에게는 보낸 쪽이 실시간으로 번호를 알린다. */
    actsSave: (me: string | null, userId: unknown, piece: unknown, expected: unknown, text: unknown, at: unknown): Promise<OfficeAnswer<unknown>> => call((tables) => {
      const caller = person(tables, me);
      if (userId !== caller) return refuse(OFFICE_ACTS_SAYS.mine);
      const problem = officeActsSaveProblem(piece, expected, text, at);
      if (problem) return refuse(problem);
      const when = at === null ? null : new Date(Math.min(Date.parse(at as string), now())).toISOString();
      const mine = (tables.acts ??= {})[caller] ??= {}, row = mine[piece as string];
      if (!row) {
        if (expected !== 0) throw new Refusal('conflict', CONFLICT);
        if (Object.keys(mine).length >= OFFICE_ACTS_PIECES) return refuse(OFFICE_ACTS_SAYS.many);
        mine[piece as string] = { version: 1, text: text as string | null, at: when };
        return { version: 1, at: when };
      }
      if (row.text === text) return { version: row.version, at: row.at };
      if (row.version !== expected) throw new Refusal('conflict', CONFLICT);
      Object.assign(row, { version: row.version + 1, text, at: when });
      return { version: row.version, at: when };
    }),
    /** 고양이의 기억 읽기(서버의 office_session_cat_read). 표를 고치지 않는다. 신호는 넷 다 없다(서버와 같다). */
    catRead: (me: string | null): Promise<OfficeAnswer<unknown>> => call((tables) => {
      const caller = person(tables, me), { used, usedAt, spilled, tune } = catState(tables);
      const near = Object.entries(tables.cat?.bonds ?? {}).filter(([id]) => isUser(id) && canEnter(tables, id)).map(([id, row]) => ({ id, warm: catWarm(row) }))
        .sort((a, b) => b.warm - a.warm || (a.id < b.id ? -1 : 1));
      const mail = Object.entries(tables.cat?.mail ?? {}).filter(([from, row]) => from === caller || (isUser(row.to) && canEnter(tables, row.to))).sort(([, a], [, b]) => a.due - b.due || (a.id < b.id ? -1 : 1))
        .map(([from, { to, color, due, body, at }]) => ({ to, color, due, ...(from === caller ? { text: body, at } : {}) }));
      return { now: Math.floor(now()), me: catMe(tables, caller), best: near[0]?.warm ?? 0, top: near.filter(({ warm }) => warm >= 0.05).slice(0, 3), used, usedAt, spilled, tune, mail };
    }),
    /** 일기에 쓸 지난 열나흘의 일(서버의 office_session_cat_diary). */
    catDiary: (me: string | null): Promise<OfficeAnswer<unknown>> => call((tables) => {
      person(tables, me);
      const rows = Object.entries(tables.cat?.days ?? {}).map(([key, row]) => ({ day: key.slice(0, 10), kind: key.slice(11), ...row })).sort((a, b) => (`${a.day} ${a.kind}` < `${b.day} ${b.kind}` ? -1 : 1));
      const from = officeKoreanDay(now() - 13 * DAY), named = (who: string | null) => (who !== null && isUser(who) && canEnter(tables, who) && tables.people[who]?.noprank !== true ? who : null);
      return { now: Math.floor(now()), since: rows[0]?.day ?? null, days: rows.filter(({ day }) => day >= from).map(({ day, kind, n, who, what }) => [day, kind, n, named(who), what]) };
    }),
    /** 내가 고양이에게 한 일 더하기(서버의 office_session_cat_add). 하루 한도를 넘은 몫은 조용히 버린다. */
    catAdd: (me: string | null, done: unknown): Promise<OfficeAnswer<unknown>> => call((tables) => {
      const caller = person(tables, me), asked = stored(done ?? null);
      const upTo = (value: unknown, most: number): value is number => isInteger(value) && value >= 0 && value <= most;
      if (!isRecord(asked) || !Array.isArray(asked.got) || asked.got.length > OFFICE_CAT_GIFTS.length || !asked.got.every((gift) => upTo(gift, OFFICE_CAT_GIFTS.length - 1))) return refuse(BAD_CAT_DONE);
      const { pet, call: called, lap } = asked, got = asked.got as number[], did = asked.did === undefined ? {} : readOfficeCatDid(asked.did);
      if (!upTo(pet, 100) || !upTo(called, 100) || !upTo(lap, 100) || !did || !(asked.met === undefined || typeof asked.met === 'boolean')) return refuse(BAD_CAT_DONE);
      const was = catMe(tables, caller), more = [pet, called, got.length, lap], today = was.today.map((times, at) => Math.min(CAT_KINDS[at].most, times + more[at])), given = today[2] > was.today[2];
      if (today.some((times, at) => times !== was.today[at])) {
        const points = catScore(today) - catScore(was.today), gifts = [...was.gifts];
        if (given) gifts[got[0]]++; // 선물의 수도 하루에 하나만 는다
        catTable(tables).bonds[caller] = { points: was.points + points, warm: was.warm + points, at: now(), day: officeKoreanDay(now()), today, gifts, ...(was.met === null ? {} : { met: was.met }) };
      }
      const first = asked.met === true && was.met === null;
      if (first) {
        const { bonds } = catTable(tables), day = officeKoreanDay(now());
        bonds[caller] = { ...(bonds[caller] ?? { points: 0, warm: 0, at: now(), day, today: CAT_KINDS.map(() => 0), gifts: OFFICE_CAT_GIFTS.map(() => 0) }), met: Math.floor(now()) };
      }
      catNote(tables, [['pet', pet, caller], ['call', called, caller], ['lap', lap, caller], ['gift', Number(given), caller, given ? String(got[0]) : null], ['met', Number(first), caller],
        ...Object.entries(did).map(([kind, times]): [string, number, string] => [kind, times, caller])]);
      return catMe(tables, caller);
    }),
    /** 고양이가 떨어뜨린 것과 제자리로 돌린 것(서버의 office_session_cat_mess). 번호가 있으면 우당탕탕 — 번호마다 한 번, 25분에 한 번. */
    catMess: (me: string | null, rows: unknown, index: unknown = null, count: unknown = null): Promise<OfficeAnswer<unknown>> => call((tables) => {
      person(tables, me);
      const asked = stored(rows ?? null), spot = (value: unknown): value is number => typeof value === 'number' && Math.abs(value) <= 1088;
      if (!Array.isArray(asked) || asked.length > OFFICE_CAT_MESS.rows) return refuse(BAD_CAT_MESS);
      const lines = asked.map((row: unknown) => {
        const { o, k, x, z, ax = null, az = null } = isRecord(row) ? row : {}, of = officeThingKeyOf([o, k, x, z]);
        if (!of || !((ax === null && az === null) || (spot(ax) && spot(az)))) return refuse(BAD_CAT_MESS);
        return { of: [...of] as LooseRow['of'], at: ax === null ? null : [ax, az].map((value) => Math.round((value as number) * 100) / 100 + 0) as LooseRow['at'] };
      });
      const state = catState(tables), day = officeKoreanDay(now());
      if (index !== null || count !== null) {
        if (!isInteger(index) || index < 1 || index > 99 || !isInteger(count) || count < 0 || count > OFFICE_CAT_MESS.rows) return refuse(BAD_CAT_MESS);
        if (index <= state.used || (state.usedAt !== null && now() - state.usedAt < CAT_REST)) return { ok: false, n: 0 };
        catTable(tables).state = { ...state, used: index, usedAt: Math.floor(now()), spilled: state.spilled + count };
      }
      let floor = looseToday(tables), n = 0, fixed = 0, last: LooseRow['of'] | null = null;
      for (const { of, at } of lines) {
        if (!isUser(of[0]) || !canEnter(tables, of[0])) continue;
        const rest = floor.filter((row) => !sameJson(row.of, of)), out = rest.length < floor.length;
        // 이미 나와 있는 것은 옮기지 않고, 바닥이 차거나 '장난 받지 않기'를 켠 사람의 것이면 떨어뜨리지 않는다. 제자리로 돌리기는 가리지 않는다.
        if (at === null ? !out : out || floor.length >= OFFICE_CAT_MESS.floor || tables.people[of[0]]?.noprank === true) continue;
        floor = at === null ? rest : [...floor, { of, at, day }];
        n++;
        if (at === null) fixed++; else last = of;
      }
      tables.loose = floor;
      const big = index !== null;
      catNote(tables, [['drop', big ? 0 : n - fixed, last?.[0], last?.[1]], ['fix', fixed, me], ['riot', Number(big)], ['spill', (count as number | null) ?? 0]]);
      return { ok: true, n };
    }),
    /** 고양이에게 쪽지를 맡기거나(to 가 null 이면) 되돌려 받는다(서버의 office_session_cat_mail). 신호는 없다. */
    catMail: (me: string | null, to: unknown, body: unknown, color: unknown): Promise<OfficeAnswer<unknown>> => call((tables) => {
      const caller = person(tables, me);
      if (to === null || to === undefined) {
        if (tables.cat?.mail) delete tables.cat.mail[caller];
        return { ok: true, mail: null };
      }
      if (to === caller) return refuse('내 책상으로는 보낼 수 없어요.');
      if (typeof to !== 'string' || !isUser(to) || !canEnter(tables, to)) return refuse(MAIL_WHO);
      const text = tidy(body);
      if (text === '' || [...text].length > OFFICE_STICKY.text) return refuse('쪽지는 80자까지 쓸 수 있어요.');
      if (typeof color !== 'string' || !STICKY_COLORS.includes(color)) return refuse('쪽지의 색이 올바르지 않아요.');
      const mail = catTable(tables).mail ??= {};
      if (mail[caller]) return refuse('한 번에 한 장만 맡길 수 있어요. 앞의 쪽지가 도착한 다음에 맡겨 주세요.');
      const there = [...(tables.stickies ?? []).filter((row) => row.desk === to).map((row) => row.by), ...Object.entries(mail).filter(([, row]) => row.to === to).map(([from]) => from)];
      if (there.length >= OFFICE_STICKY.desk) return refuse('이 책상에는 쪽지를 6장까지 붙일 수 있어요.');
      if (there.filter((by) => by === caller).length >= OFFICE_STICKY.each) return refuse('한 책상에는 2장까지 붙일 수 있어요. 앞의 것을 떼고 맡겨 주세요.');
      const at = Math.floor(now()), row: CatMailRow = { id: crypto.randomUUID(), to, body: text, color, at, due: at + (600 + Math.floor(Math.random() * 1801)) * 1000 };
      mail[caller] = row;
      return { ok: true, mail: { to, color, text, at, due: row.due } };
    }),
    /** 그 사람의 책상으로 갈 때가 된 쪽지를 붙인다(서버의 office_session_cat_post). 붙었을 때만 쪽지 표의 신호가 나간다. */
    catPost: (me: string | null, to: unknown): Promise<OfficeAnswer<unknown>> => call((tables, signal) => {
      person(tables, me);
      if (typeof to !== 'string' || !isUser(to) || !canEnter(tables, to)) return refuse(MAIL_WHO);
      const mail = tables.cat?.mail ?? {}, came = Object.entries(mail).filter(([, row]) => row.to === to && row.due <= now() + 60_000).sort(([, a], [, b]) => a.due - b.due || (a.id < b.id ? -1 : 1));
      if (!came.length) return { n: 0 };
      for (const [from, row] of came) {
        delete mail[from];
        (tables.stickies ??= []).push({ id: row.id, desk: to, body: row.body, color: row.color, by: from, at: new Date(now()).toISOString() });
      }
      catNote(tables, [['mail', came.length, to]]);
      signal('scene');
      return { n: came.length };
    }),
    /** 조절판(서버의 office_session_cat_tune). 사무실의 주인만. */
    catTune: (me: string | null, tune: unknown): Promise<OfficeAnswer<unknown>> => call((tables) => {
      person(tables, me, true);
      const clean = parseOfficeCatTune(stored(tune ?? null)) ?? refuse(BAD_CAT_TUNE);
      catTable(tables).state = { ...catState(tables), tune: clean };
      return { ok: true, tune: clean };
    }),

    chatSend: (me: string | null, clientId: unknown, body: unknown): Promise<OfficeAnswer<unknown>> => call((tables, signal) => {
      const caller = person(tables, me), id = uuid(clientId);
      const text = typeof body === 'string' ? body.replace(/[\s\p{Cc}\p{Cs}]+/gu, ' ').trim() : '';
      if (!id || text === '' || [...text].length > 200) return refuse(BAD_CHAT);
      if (!tables.live) return refuse(LIVE_OFF);
      const sent = tables.chat.find((line) => line.clientId === id);
      if (sent) return sent.userId === caller ? sent : refuse('채팅을 보낼 수 없어요.');
      if (tables.chat.filter((line) => line.userId === caller && Date.parse(line.at) > now() - 10_000).length >= 5) return refuse('조금만 천천히 말해 주세요.');
      const line: ChatRow = { id: tables.nextChat++, clientId: id, userId: caller, name: options.users().find((user) => user.id === caller)!.name, body: text, at: new Date(now()).toISOString() };
      tables.chat.push(line);
      signal('chat');
      return line;
    }),

    chatRead: (me: string | null, after: unknown): Promise<OfficeAnswer<unknown>> => call((tables) => {
      person(tables, me);
      return tables.live ? chatPage(tables, typeof after === 'number' ? after : 0) : refuse(LIVE_OFF);
    }),

    /** 다른 창의 것도 내 것도 듣는다(진짜 앱도 자기가 저장한 신호를 되받는다). 그만 듣는 함수를 돌려준다. */
    subscribe(listener: (what: OfficeTogetherSignal) => void): () => void {
      wire();
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** 시험용: 지금 적혀 있는 것. 아직 아무도 부르지 않았으면 null. */
    state(): unknown {
      const text = storage().getItem(OFFICE_TOGETHER_PREVIEW_KEY);
      return text === null ? null : JSON.parse(text) as unknown;
    },
    /** 시험용: 아무것도 없는 서버로 되돌리고 모든 창에 출입이 바뀌었다고 알린다. */
    async reset(): Promise<void> {
      await inLine(async () => storage().removeItem(OFFICE_TOGETHER_PREVIEW_KEY));
      wire()?.postMessage({ what: 'access' });
      tell('access');
    },
  };
}
export type OfficeTogetherPreview = ReturnType<typeof createOfficeTogetherPreview>;

// ─── 2) 실시간 ───

/** 한 방의 창들이 함께 듣는 채널(뒤에 방 이름이 붙는다). */
export const OFFICE_LIVE_PREVIEW_CHANNEL = 'bflow:preview:office-live:';
/** 프레즌스를 세는 서버가 없으므로 창끼리 2초마다 '살아 있음'을 알리고, 5초 동안 없으면 떠난 것으로 본다(말없이 닫힌 창). 미리보기에만 있다. */
const ALIVE = { every: 2000, lost: 5000 } as const;
/** 끊긴 뒤 다시 붙기까지(진짜의 첫 번째와 같다). */
const CUT = 10_000;

interface PreviewLiveOptions {
  weatherOwner: string;
  /** 지금 붙을 수 있는 방. 닫혔거나 같이 있기가 꺼져 있으면 null. */
  place(): { userId: string; room: string; people: readonly string[]; owner: boolean } | null;
  usage(userId: string): OfficeLiveUsage;
  event(event: OfficeLiveEvent): void;
  openChannel(name: string): OfficeTogetherChannel | null;
  /** 앱만 켜 둔 것으로 칠 사람들. */
  online(): readonly string[];
  now(): number;
}

/**
 * 채널을 붙이고 떼는 일의 흉내. 진짜(electron/officeLiveChannel.ts)와 다른 것: 가려지면 20초를 기다리지 않고 바로 떼고, 뗀 뒤 10초를 채우지 않고
 * 바로 다시 붙는다 — 그 때들은 tests/officeLiveMain.test.ts 가 지킨다. 본 채널도 없다.
 */
function createPreviewLive(options: PreviewLiveOptions) {
  interface Link { userId: string; room: string; s: string; hello: unknown; /** 지금의 프레즌스를 통로에 넣는다. */ share(): void; channel: OfficeTogetherChannel; here: Map<string, { hello: unknown; at: number }>; beat: ReturnType<typeof setInterval> }
  let watcher: string | null = null, mine: { userId: string; live: OfficeLiveRoom } | null = null, link: Link | null = null;
  let cut: ReturnType<typeof setTimeout> | null = null, toldOnline = '';

  function liveOf(userId: string): OfficeLiveRoom {
    if (mine?.userId === userId) return mine.live;
    mine?.live.dispose();
    const live = new OfficeLiveRoom({
      me: userId, usage: options.usage(userId), event: options.event, now: options.now, weatherOwner: options.weatherOwner,
      canSetWeather: () => options.place()?.owner === true && watcher === userId && link?.userId === userId,
      out: (payload) => link?.channel.postMessage({ t: 'm', payload }),
    });
    mine = { userId, live };
    return live;
  }
  function leave(): void {
    const old = link;
    if (!old) return;
    link = null;
    clearInterval(old.beat);
    old.channel.postMessage({ t: 'out', s: old.s });
    old.channel.close?.();
    mine?.live.leave();
  }
  function enter({ userId, room }: { userId: string; room: string }): void {
    const channel = options.openChannel(OFFICE_LIVE_PREVIEW_CHANNEL + room), live = liveOf(userId), s = createUuid().slice(0, 8);
    if (!channel) return;
    live.enter(s);
    const at: Link = { userId, room, s, hello: live.hello(), share: () => share(), channel, here: new Map(), beat: setInterval(() => {
      channel.postMessage({ t: 'in', s, hello: at.hello });
      const before = at.here.size;
      for (const [name, { at: seen }] of at.here) if (options.now() - seen > ALIVE.lost) at.here.delete(name);
      if (at.here.size !== before) share();
    }, ALIVE.every) };
    const share = () => live.presence(Object.fromEntries([[s, [at.hello]], ...[...at.here].map(([name, { hello }]) => [name, [hello]])]));
    link = at;
    channel.addEventListener('message', ({ data }) => {
      if (link !== at || !isRecord(data)) return;
      if (data.t === 'm') return live.message(data.payload);
      if (typeof data.s !== 'string') return;
      const known = at.here.get(data.s);
      if (data.t === 'in') {
        at.here.set(data.s, { hello: data.hello, at: options.now() });
        if (known && JSON.stringify(known.hello) === JSON.stringify(data.hello)) return;
        if (!known) channel.postMessage({ t: 'in', s, hello: at.hello }); // 새로 온 창에게 내가 있음을 알린다
      } else if (data.t !== 'out' || !at.here.delete(data.s)) return;
      share();
    });
    channel.postMessage({ t: 'in', s, hello: at.hello });
    share();
  }
  function tellOnline(now: ReturnType<PreviewLiveOptions['place']>, force = false): void {
    if (watcher === null) return;
    const on = options.online(), ids = now && now.userId === watcher ? now.people.filter((id) => id !== watcher && on.includes(id)) : [], text = ids.join();
    if (!force && text === toldOnline) return;
    toldOnline = text;
    options.event({ t: 'online', ids });
  }
  /** 출입이 달라졌거나 화면이 보기 시작했다: 있어야 할 모습으로 맞춘다. */
  function settle(force = false): void {
    const now = options.place();
    if (link && (link.room !== now?.room || link.userId !== now.userId)) leave();
    if (now && now.userId === watcher) {
      liveOf(now.userId).setPeople(now.people);
      if (!link && cut === null) enter(now);
    }
    tellOnline(now, force);
  }
  return {
    settle: () => settle(),
    watch(userId: string | null, at: unknown, plays = false, badge?: string): void {
      if (watcher !== null) liveOf(watcher).send(at);
      watcher = userId;
      if (userId === null) { leave(); return; }
      liveOf(userId).send(at);
      const changed = liveOf(userId).setProfile(plays, badge), before = link;
      settle(true);
      if (changed && link && link === before) { // 붙어 있는 채로 '장난 받기'를 바꿨다: 프레즌스에 다시 올린다
        link.hello = liveOf(userId).hello();
        link.channel.postMessage({ t: 'in', s: link.s, hello: link.hello });
        link.share();
      }
      liveOf(userId).tell();
    },
    move(userId: string, move: unknown): void { if (userId === watcher) liveOf(userId).send(move); },
    deed(userId: string, deed: unknown): void { if (userId === watcher) liveOf(userId).deed(deed); },
    signal(what: 'scene' | 'chat'): void { if (link) mine?.live.signal(what); },
    /** 요청의 하루 한도는 메인의 값(officeServerIpc.ts 의 OFFICE_REQUESTS.day)과 같다. */
    meter: (userId: string): OfficeLiveMeter => ({ ...liveOf(userId).meter(), requestBudget: 3000 }),
    cut(): void {
      leave();
      if (cut !== null) clearTimeout(cut);
      cut = setTimeout(() => { cut = null; settle(); }, CUT);
    },
  };
}

// ─── 3) 메인 ───

/** 계정마다 값 하나: 맞춤 표(office-sync.<계정>.json), 그리고 배치를 마지막으로 쓴 때(진짜는 파일의 고친 때다). */
export const OFFICE_SYNC_PREVIEW_KEY = 'bflow:preview:office-sync:';
export const OFFICE_SAVED_AT_PREVIEW_KEY = 'bflow:preview:office-layout-saved-at:';
/** 배치를 방금 썼다(officeLayoutPut 이 부른다). 적지 못하면 옛 시각을 지운다 — 배치는 이미 저장됐으니 실패로 알리지 않는다. */
export function stampPreviewOfficeSavedAt(storage: Pick<Storage, 'setItem' | 'removeItem'>, userId: string, when: Date): void {
  const key = OFFICE_SAVED_AT_PREVIEW_KEY + encodeURIComponent(userId);
  try { storage.setItem(key, when.toISOString()); } catch { storage.removeItem(key); }
}
/** 남긴 것의 이름은 `<본 값의 이름>:other:<시각 ms>-<번호>` 이고 세 벌까지다(진짜는 `<본 파일>.other-<시각 ms>-<번호>`). */
const KEEP_OTHER = 3;

const HELD = '로그인 세션이 변경되었습니다. 화면을 다시 열어 주세요.';
const OFFLINE = '서버에 닿지 못했어요. 인터넷 연결을 확인해 주세요.';
const NOT_READY = '서버에 같이 있기 자리가 아직 준비되지 않았어요.';

const CALLS = ['access', 'viewerSet', 'liveSet', 'sync', 'sceneSave', 'meSave', 'titleSet', 'doodleSave', 'stickyAdd', 'stickyRemove', 'looseSet', 'chatSend', 'chatRead', 'stickyAddAt', 'stickyMove', 'decoSave', 'kitRead', 'kitSave', 'noprankSet',
  'catRead', 'catAdd', 'catMess', 'catTune', 'catMail', 'catPost', 'catDiary', 'actsRead', 'actsSave'] as const;
type ServerCall = (typeof CALLS)[number];
const READS: readonly ServerCall[] = ['access', 'sync', 'chatRead', 'kitRead', 'catRead', 'catDiary', 'actsRead'];

/** 로그인한 계정. assertCurrent 는 그 로그인이 끝났으면 던진다. */
export interface OfficePreviewSession { actor: { id: string }; assertCurrent(): void }
export interface OfficeTogetherBridgeOptions {
  server: OfficeTogetherPreview;
  /** devElectronAPI.ts 의 requireOfficePreviewSession: 로그인이 없거나 as 가 그 계정이 아니면 던진다. */
  session: (as?: string) => OfficePreviewSession;
  storage?: () => PreviewStorage;
  now?: () => number;
  /** 실시간 채널을 여는 길(이름은 방마다 다르다). 보통은 BroadcastChannel. */
  openLive?: (name: string) => OfficeTogetherChannel | null;
  /** 사무실은 안 보고 앱만 켜 둔 것으로 칠 사람들(주소의 ?officeOnline=3,4). */
  online?: () => readonly string[];
}
export type OfficeTogetherBridgeApi = Required<Pick<ElectronAPI,
  | 'officeAccessGet' | 'officeAccessSetViewer' | 'officeAccessSetLive' | 'onOfficeAccessChanged' | 'officeSceneSync' | 'officeSceneSave' | 'officeMeSave' | 'officeTitleSet'
  | 'officeDoodleSave' | 'officeDoodleSaveFine' | 'officeStickyAdd' | 'officeStickyRemove' | 'officeLooseSet' | 'officeStickyAddAt' | 'officeStickyMove' | 'officeDecoSave'
  | 'officeChatSend' | 'officeChatRead' | 'officeKitRead' | 'officeKitSave' | 'officeNoPrankSet' | 'officeCatRead' | 'officeCatAdd' | 'officeCatMess' | 'officeCatTune' | 'officeCatMail' | 'officeCatPost' | 'officeCatDiary' | 'officeActsRead' | 'officeActsSave' | 'officeActsSeen' | 'officeSyncFileGet' | 'officeSyncFilePut' | 'officeLayoutKeep' | 'officeArtKeep' | 'officeLayoutSavedAt'
  | 'officeLiveWatch' | 'officeLiveMove' | 'officeLiveDeed' | 'officeLiveMeter' | 'onOfficeLive'
  | 'crazyLiveOpen' | 'crazyLiveSend' | 'crazyLiveClose' | 'crazyLiveShare' | 'onCrazyLive'>>;
/**
 * 콘솔과 화면 밖 창의 손잡이(window.__bflowMockOffice). 켜고 끄는 것은 **이 창에만**, 다음 부르기부터 듣고, 새로 고치면 풀린다.
 * (officeAccessGet() 은 기억이 있으면 부르지 않는다 — 출입을 다시 묻게 하려면 officeAccessGet(true).)
 */
export interface OfficeTogetherHandle {
  /** 다음 저장(배치 · 내 것 · 낙서 · 쪽지 · 물건 · 채팅 · 명단 · 켜고 끄기)은 되지만 답은 offline 이다. 이름을 주면 그 저장의 답만 잃는다. */
  loseNextAnswer(what?: Exclude<ServerCall, 'access' | 'sync' | 'chatRead'>): void;
  /** 인터넷이 끊김: 부르기는 offline, 신호도 안 온다. 끄면 다시 붙은 것처럼 출입을 한 번 다시 묻는다. */
  offline(on: boolean): void;
  /** 서버 글이 아직 적용되지 않은 서버. */
  notReady(on: boolean): void;
  /** 명단에서 빠진 사람처럼 답한다(가짜 서버의 명단은 그대로다). */
  deny(on: boolean): void;
  /** 로그인이 끝난 사람처럼 답한다(sign-in). */
  signOut(on: boolean): void;
  /** 이 창의 실시간 채널만 끊는다(서버에는 닿는다). 사무실을 보고 있으면 10초 뒤 스스로 다시 붙는다. */
  cutLive(): void;
  /** 이 창의 미친놈들 아케이드 방만 잠깐 끊는다. ms 뒤 스스로 다시 붙는다(보통 5초). */
  cutCrazy(ms?: number): void;
  /** 가짜 서버에 적혀 있는 것 그대로. */
  state(): unknown;
  /**
   * 이 창이 서버를 부른 횟수(끊겨서 실패한 부르기도 센다). 기억으로 답한 것은 세지 않는다.
   * 메인과 달리 출입 신호를 모으지 않고 올 때마다 다시 물으므로 access 의 횟수는 진짜 앱보다 많다 — 요청 수를 이 숫자로 판단하지 않는다.
   */
  calls(): Record<ServerCall, number>;
  /** 가짜 서버를 비우고, 이 창의 손잡이와 횟수를 처음으로. 이 PC 의 파일 몫(배치 · 그림 · 맞춤 표)은 두고 간다. */
  reset(): Promise<void>;
}

/** 메인이 하는 일의 흉내. 화면에 주는 답에는 방 이름이 없다. */
export function createOfficeTogetherBridge(options: OfficeTogetherBridgeOptions): { api: OfficeTogetherBridgeApi; handle: OfficeTogetherHandle } {
  const { server } = options, storage = options.storage ?? (() => window.localStorage), now = options.now ?? Date.now;
  const counts = Object.fromEntries(CALLS.map((name) => [name, 0])) as Record<ServerCall, number>;
  const fault = { offline: false, notReady: false, deny: false, signOut: false };
  let lose: ServerCall | 'any' | null = null;

  const isCurrent = (session: OfficePreviewSession) => { try { session.assertCurrent(); return true; } catch { return false; } };
  const sessionNow = () => { try { return options.session(); } catch { return null; } };

  /** 서버를 한 번 부른다. 손잡이가 켜져 있으면 그 사정대로 답한다. */
  async function ask(name: ServerCall, run: () => Promise<OfficeAnswer<unknown>>): Promise<OfficeAnswer<unknown>> {
    counts[name]++;
    const session = sessionNow();
    if (session) officeUsageToday(usageOf(session.actor.id), now()).requests++;
    if (fault.offline) return no('offline', OFFLINE);
    if (fault.notReady) return no('not-ready', NOT_READY);
    if (fault.signOut) return no('sign-in', SIGN_IN);
    if (fault.deny) return name === 'access' ? { ok: true, value: { allowed: false } } : no('denied', DENIED);
    const answer = await run();
    if (lose !== name && (lose !== 'any' || READS.includes(name))) return answer;
    lose = null;
    return no('offline', OFFLINE);
  }

  // ── 출입의 기억: 로그인 하나에 답 하나(안 된 까닭도 기억한다). 신호가 올 때와 시킬 때만 다시 묻는다 ──

  type No = Extract<OfficeAnswer<unknown>, { ok: false }>;
  /** said 서버가 마지막으로 한 말(방 이름은 room 에 따로) · failure 그 말이 없는 까닭 · reached 마지막 부르기가 서버에 닿았나 · shown 화면이 아는 출입(글). */
  interface Memory { session: OfficePreviewSession; said: OfficeAccess | null; room: string; failure: No | null; reached: boolean; shown: string }
  const changed = new Set<(access: OfficeAccess) => void>();
  let memory: Memory | null = null, asking: { session: OfficePreviewSession; answer: Promise<No | null> } | null = null, again = false, listening = false;

  function remembered(session: OfficePreviewSession): Memory {
    if (!memory || !isCurrent(memory.session)) memory = { session, said: null, room: '', failure: null, reached: false, shown: JSON.stringify(OFFICE_ACCESS_CLOSED) };
    return memory;
  }
  /** 화면에 주는 출입. 서버에 닿지 못하는 동안 '볼 수 있나'는 마지막 말 그대로이고 실시간만 꺼진다(offline 표와 함께). */
  const accessNow = ({ said, reached }: Memory): OfficeAccess => (said?.allowed ? { ...said, live: said.live && reached, ...(reached ? {} : { offline: true }) } : OFFICE_ACCESS_CLOSED);
  const answerNow = (at: Memory): OfficeAnswer<OfficeAccess> => (at.said ? { ok: true, value: accessNow(at) } : at.failure ?? no('offline', OFFLINE));
  /** 방 이름(room)은 메인만 쥔다. canSave 는 메인이 채우는 칸이고 미리보기에서는 늘 저장할 수 있다. */
  const forScreen = ({ allowed, owner, live, version, savedAt, people }: OfficeAccessAnswer): OfficeAccess => ({ allowed, owner, live, canSave: allowed, version, savedAt, people });
  /** 부르기 하나에서 알게 된 것을 적고, 화면이 알던 출입과 달라졌으면 알린다. access 는 답에 출입이 실려 온 때만 준다. */
  function learn(session: OfficePreviewSession, got: OfficeAnswer<unknown>, access: OfficeAccessAnswer | null = null): OfficeAccess {
    const at = remembered(session);
    if (access) { at.said = forScreen(access); at.room = access.room; at.failure = null; }
    if (got.ok || got.why === 'conflict') at.reached = true;
    else if (got.why === 'offline') at.reached = false;
    else if (got.why === 'not-ready' || got.why === 'sign-in') { at.said = null; at.failure = got; }
    live.settle(); // 방 이름만 바뀌면 화면에는 알리지 않지만 채널은 옮겨야 한다
    crazy.settle();
    const now = accessNow(at), text = JSON.stringify(now);
    if (text !== at.shown) { at.shown = text; for (const listener of [...changed]) listener(now); }
    return now;
  }
  /** 출입을 묻고 기억에 적는다. 안 됐으면 그 까닭. 같은 때의 물음은 하나로 합친다. */
  function askAccess(session: OfficePreviewSession): Promise<No | null> {
    if (asking && isCurrent(asking.session)) return asking.answer;
    const answer = (async () => {
      const got = await ask('access', () => server.access(session.actor.id));
      if (!isCurrent(session)) return no('held', HELD);
      learn(session, got, got.ok ? readOfficeAccess(got.value) : null);
      if (got.ok) return null;
      const at = remembered(session);
      if (!at.said) at.failure = got;
      return got;
    })().finally(() => {
      if (asking?.answer === answer) asking = null;
      if (again) { again = false; refresh(); }
    });
    asking = { session, answer };
    return answer;
  }
  function refresh(): void {
    const session = sessionNow();
    if (!session) return;
    if (asking && isCurrent(asking.session)) again = true; // 나가 있는 물음의 답은 신호보다 먼저의 것일 수 있다
    else void askAccess(session);
  }
  /** 신호는 화면이 처음 물을 때부터 듣는다(묻지 않는 새 창은 아무것도 부르지 않는다). */
  function listen(): void {
    if (listening) return;
    listening = true;
    server.subscribe((what) => { if (fault.offline) return; if (what === 'access') refresh(); else live.signal(what); });
  }

  /**
   * 출입이 아닌 부르기 하나: 로그인과 as 를 보고 → 부르고 → 끝난 뒤 로그인을 다시 본다.
   * as 는 '누구인가'의 주장이 아니라 어긋나면 버리는 표다. 누구인지는 늘 세션이 정한다.
   */
  async function through<T>(name: ServerCall, as: string | null, run: (me: string) => Promise<OfficeAnswer<unknown>>, read: (value: unknown, session: OfficePreviewSession) => T | null): Promise<OfficeAnswer<T>> {
    const session = sessionNow();
    if (!session) return no('sign-in', SIGN_IN);
    if (as !== null && as !== session.actor.id) return no('held', HELD);
    const answer = await ask(name, () => run(session.actor.id));
    if (!isCurrent(session)) return no('held', HELD);
    if (answer.ok) {
      const value = read(answer.value, session);
      learn(session, answer);
      return value === null ? no('refused', '') : { ok: true, value };
    }
    learn(session, answer);
    // 명단에서 빠졌는지 로그인이 끝났는지는 출입을 한 번 다시 물어 가린다.
    return (answer.why === 'denied' && await askAccess(session)) || answer;
  }
  const readAccess = (value: unknown, session: OfficePreviewSession) => learn(session, { ok: true, value }, readOfficeAccess(value));

  // ── 실시간 ──

  const hearers = new Set<(event: OfficeLiveEvent) => void>(), usages = new Map<string, OfficeLiveUsage>();
  function usageOf(userId: string): OfficeLiveUsage {
    let usage = usages.get(userId);
    if (!usage) usages.set(userId, usage = { day: '', sent: 0, received: 0, billed: 0, requests: 0 });
    return usage;
  }
  const place = () => {
    const at = memory && isCurrent(memory.session) ? memory : null, access = at && accessNow(at);
    return at && access?.live && at.room ? { userId: at.session.actor.id, room: at.room, people: access.people, owner: access.owner } : null;
  };
  const openChannel = options.openLive ?? ((name: string) => (typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(name) as unknown as OfficeTogetherChannel));
  const live = createPreviewLive({
    weatherOwner: server.weatherOwner, place, usage: usageOf, now, online: options.online ?? (() => []), openChannel,
    event: (event) => { for (const hear of [...hearers]) hear(event); },
  });
  const crazyHearers = new Set<(event: CrazyLiveEvent) => void>();
  const crazy = createCrazyLivePreview({ place, usage: usageOf, now, openChannel, event: (event) => { for (const hear of [...crazyHearers]) hear(event); } });

  // ── 이 PC 의 파일 몫 ──

  const keyFor = (key: string, as: string) => key + encodeURIComponent(options.session(as).actor.id);
  /** 고르지 않은 쪽을 남긴다. text 가 null 이면 남길 것이 없다(잃을 것도 없으므로 참). 새것을 다 적은 뒤에만 옛것을 지운다. */
  function keepOther(key: string, text: string | null): boolean {
    if (text === null) return true;
    const prefix = `${key}:other:`, box = storage(), at = now();
    const order = (name: string) => name.slice(prefix.length).split('-').map(Number);
    const others = () => Array.from({ length: box.length }, (_, index) => box.key(index) ?? '').filter((name) => name.startsWith(prefix))
      .sort((a, b) => order(b)[0] - order(a)[0] || order(b)[1] - order(a)[1]);
    // 바로 앞에 남긴 것과 글자가 같으면 또 남기지 않는다(같은 것이 세 자리를 다 채우지 않게).
    const [newest] = others();
    if (newest && box.getItem(newest) === text) return true;
    let number = 1;
    while (box.getItem(`${prefix}${at}-${number}`) !== null) number++;
    const kept = `${prefix}${at}-${number}`;
    try { box.setItem(kept, text); } catch { return false; }
    // 방금 남긴 것은 시계가 거꾸로 갔어도 지우지 않는다(메인의 keepOther 와 같다) — 참을 들은 쪽은 본 것을 덮는다.
    for (const old of others().filter((name) => name !== kept).slice(KEEP_OTHER - 1)) box.removeItem(old);
    return true;
  }
  async function keepFile(key: string, as: string, value: unknown, problem: (value: unknown) => string | null, parse: (value: unknown) => unknown): Promise<boolean> {
    let name: string;
    try { name = keyFor(key, as); } catch { return false; }
    if (value !== null && problem(value)) return false;
    return keepOther(name, value === null ? storage().getItem(name) : JSON.stringify(parse(value)));
  }
  const doodleSaved = (saved: unknown) => (isRecord(saved) && isInteger(saved.version) ? { version: saved.version, at: typeof saved.at === 'string' ? saved.at : null } : null);

  const api: OfficeTogetherBridgeApi = {
    officeAccessGet: async (refreshNow) => {
      listen();
      const session = sessionNow();
      if (!session) return no('sign-in', SIGN_IN);
      const at = remembered(session);
      if (refreshNow || (!at.said && !at.failure)) {
        const failed = await askAccess(session);
        if (failed?.why === 'held') return failed;
      }
      return answerNow(remembered(session));
    },
    officeAccessSetViewer: (userId, on) => through('viewerSet', null, (me) => server.viewerSet(me, userId, on), readAccess),
    officeAccessSetLive: (on) => through('liveSet', null, (me) => server.liveSet(me, on), readAccess),
    onOfficeAccessChanged: (callback) => { listen(); changed.add(callback); return () => { changed.delete(callback); }; },
    officeSceneSync: async (have: OfficeSyncHave, as) => {
      const answer = await through('sync', as, (me) => server.sync(me, have), (value, session) => {
        const read = readOfficeSync(value);
        return read && { ...read, access: learn(session, { ok: true, value }, read.access) };
      });
      return answer.ok && !answer.value.access.allowed ? no('denied', DENIED) : answer;
    },
    // 그림은 메인(electron/officeServerStore.ts)처럼 보낼 모양으로 고쳐 싣는다: 세워 두기에는 side · back 칸을 늘(없는 면은 null — officeArtOut).
    // 그 칸이 없으면 서버는 옛 앱의 저장으로 본다. 모양이 틀린 그림은 그대로 두어 서버가 거절한다.
    officeSceneSave: (save, as) => through('sceneSave', as, (me) => server.sceneSave(me, { ...save, arts: save.arts.map((art) => officeArtOut(art) ?? art) as OfficeSceneSave['arts'] }), readOfficeSceneSaved),
    officeMeSave: (part, value, as) => through('meSave', as, (me) => server.meSave(me, part, value), (saved) => (isRecord(saved) && isInteger(saved.version) ? { version: saved.version } : null)),
    officeTitleSet: (userId, title, as) => through('titleSet', as, (me) => server.titleSet(me, userId, title?.text ?? null, title?.tone ?? null), (saved) => (isRecord(saved) ? readOfficeTitles(saved.titles) : null)),
    officeDoodleSave: (owner, expected, data, as) => through('doodleSave', as, (me) => server.doodleSave(me, owner, expected, data), doodleSaved),
    officeDoodleSaveFine: (owner, expected, data, fine, as) => through('doodleSave', as, (me) => server.doodleSave(me, owner, expected, data, fine), doodleSaved),
    officeStickyAdd: (owner, id, text, color, as) => through('stickyAdd', as, (me) => server.stickyAdd(me, owner, id, text, color), readOfficeSticky),
    officeStickyRemove: (id, as) => through('stickyRemove', as, (me) => server.stickyRemove(me, id), () => ({ id })),
    officeStickyAddAt: (owner, id, text, color, place, as) => through('stickyAddAt', as, (me) => server.stickyAddAt(me, owner, id, text, color, place?.x, place?.y, place?.size), readOfficeSticky),
    officeStickyMove: (id, place, as) => through('stickyMove', as, (me) => server.stickyMove(me, id, place?.x, place?.y, place?.size), readOfficeSticky),
    officeDecoSave: (userId, expected, value, as) => through('decoSave', as, (me) => server.decoSave(me, userId, expected, value), (saved) => (isRecord(saved) && isInteger(saved.version) ? { version: saved.version } : null)),
    officeLooseSet: ([owner, kind, x, z], at, as) => through('looseSet', as, (me) => server.looseSet(me, owner, kind, x, z, at?.x ?? null, at?.z ?? null), () => ({ ok: true as const })),
    officeChatSend: (clientId, body, as) => through('chatSend', as, (me) => server.chatSend(me, clientId, body), readOfficeChatLine),
    officeChatRead: (after, as) => through('chatRead', as, (me) => server.chatRead(me, after), readOfficeChatPage),
    // 내 캐릭터 보관(v1.170.0). 진짜 메인처럼 누구의 것인지는 세션이 정한다(그 계정 id 를 그대로 싣는다). 글은 줄이지 않는다.
    officeKitRead: (have, as) => through('kitRead', as, (me) => server.kitRead(me, me, have), readOfficeKitPage),
    officeKitSave: (part, expected, text, at, as) => through('kitSave', as, (me) => server.kitSave(me, me, part, expected, text, at), readOfficeKitSaved),
    // 액팅의 보관(v1.187.0). 앞서 받아 남긴 것(seen)은 여기서는 두지 않는다 — 열 때마다 다시 받는다.
    officeActsRead: (ask, as) => through('actsRead', as, (me) => server.actsRead(me, me, ask), readOfficeActsAnswer),
    officeActsSave: (piece, expected, text, at, as) => through('actsSave', as, (me) => server.actsSave(me, me, piece, expected, text, at), readOfficeActsSaved),
    officeActsSeen: async () => ({}),
    // 내 '장난 받지 않기'(v1.170.0). 자기 것만 — 누구의 것인지는 세션이 정한다.
    officeNoPrankSet: (on, as) => through('noprankSet', as, (me) => server.noprankSet(me, me, on), (saved) => (isRecord(saved) && typeof saved.on === 'boolean' ? { on: saved.on } : null)),
    // 고양이의 기억(v1.186.0). 답을 읽는 법은 진짜 메인(electron/officeServerStore.ts)과 같다.
    officeCatRead: (as) => through('catRead', as, (me) => server.catRead(me), parseOfficeCatRead),
    officeCatAdd: (done, as) => through('catAdd', as, (me) => server.catAdd(me, done), parseOfficeCatMe),
    officeCatMess: (rows, index, count, as) => through('catMess', as, (me) => server.catMess(me, rows, index, count), (said) => (isRecord(said) && typeof said.ok === 'boolean' && isInteger(said.n) ? { ok: said.ok, n: said.n } : null)),
    officeCatTune: (tune, as) => through('catTune', as, (me) => server.catTune(me, tune), (said) => { const now = isRecord(said) ? parseOfficeCatTune(said.tune) : null; return now && { ok: true as const, tune: now }; }),
    officeCatMail: (to, text, color, as) => through('catMail', as, (me) => server.catMail(me, to, text, color), (said) => {
      const mail = isRecord(said) && said.mail !== null ? parseOfficeCatMail(said.mail) : null;
      return (to === null) === (mail === null) ? { mail } : null;
    }),
    officeCatPost: (to, as) => through('catPost', as, (me) => server.catPost(me, to), (said) => (isRecord(said) && isInteger(said.n) ? { n: said.n } : null)),
    officeCatDiary: (as) => through('catDiary', as, (me) => server.catDiary(me), parseOfficeCatDiary),

    officeLiveWatch: async (on, at, plays, badge) => { listen(); const session = sessionNow(); if (session || !on) live.watch(on ? session!.actor.id : null, at, plays, badge); },
    officeLiveMove: (move) => { const session = sessionNow(); if (session) live.move(session.actor.id, move); },
    officeLiveDeed: (deed) => { const session = sessionNow(); if (session) live.deed(session.actor.id, deed); },
    officeLiveMeter: async () => { const session = sessionNow(); return session && live.meter(session.actor.id); },
    onOfficeLive: (callback) => { hearers.add(callback); return () => { hearers.delete(callback); }; },
    // 미친놈들 아케이드의 인터넷 방(crazyLivePreview.ts)
    crazyLiveOpen: async (room) => { listen(); return crazy.open(room); },
    crazyLiveSend: (note) => crazy.send(note),
    crazyLiveClose: () => crazy.close(true),
    crazyLiveShare: async () => { const session = sessionNow(); return session && crazy.share(session.actor.id); },
    onCrazyLive: (callback) => { crazyHearers.add(callback); return () => { crazyHearers.delete(callback); }; },

    officeSyncFileGet: async (as) => {
      const text = storage().getItem(keyFor(OFFICE_SYNC_PREVIEW_KEY, as));
      try { return text === null ? null : JSON.parse(text) as unknown; } catch { return null; }
    },
    officeSyncFilePut: async (file, as) => {
      const key = keyFor(OFFICE_SYNC_PREVIEW_KEY, as), read = readOfficeSyncFile(file);
      if (!read) throw new Error('맞춤 표의 모양이 올바르지 않아요.');
      storage().setItem(key, JSON.stringify(read));
    },
    officeLayoutKeep: (saved, as) => keepFile(OFFICE_PREVIEW_KEY, as, saved, officeSavedLayoutProblem, parseOfficeSavedLayout),
    officeArtKeep: (saved, as) => keepFile(OFFICE_ART_PREVIEW_KEY, as, saved, officeSavedArtProblem, parseOfficeSavedArt),
    officeLayoutSavedAt: async (as) => (storage().getItem(keyFor(OFFICE_PREVIEW_KEY, as)) === null ? null : storage().getItem(keyFor(OFFICE_SAVED_AT_PREVIEW_KEY, as))),
  };

  const handle: OfficeTogetherHandle = {
    loseNextAnswer: (what) => { lose = what ?? 'any'; },
    offline: (on) => { const back = fault.offline && !on; fault.offline = on; if (back && listening) refresh(); },
    notReady: (on) => { fault.notReady = on; },
    deny: (on) => { fault.deny = on; },
    signOut: (on) => { fault.signOut = on; },
    cutLive: () => live.cut(),
    cutCrazy: (ms) => crazy.cut(ms),
    state: () => server.state(),
    calls: () => ({ ...counts }),
    reset: async () => {
      Object.assign(fault, { offline: false, notReady: false, deny: false, signOut: false });
      lose = null;
      await server.reset();
      for (const name of CALLS) counts[name] = 0;
      for (const usage of usages.values()) usage.day = ''; // 다음에 볼 때 0부터
    },
  };
  return { api, handle };
}
