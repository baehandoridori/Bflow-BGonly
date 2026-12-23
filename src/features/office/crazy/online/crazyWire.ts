/**
 * 인터넷 판에서 오가는 소식의 모양과, 받은 것을 읽는 법. 누가 언제 보내는지는 crazyGame.ts(판)와 crazyParty.ts(방)가 정하고, 실어 나르는 길은
 * crazySession.ts 다. 저마다 제 PC 에서 같은 판을 돌리고 **누른 키만** 나눈다 — 왜 이렇게 하고 얼마나 드는지는
 * docs/superpowers/specs/2026-12-23-crazy-arcade-online.md.
 *
 * 받은 것은 여기서 모양을 보고, 어긋나면 통째로 버린다. 모양을 바꾸면 CRAZY_WIRE 를 올린다(다른 번호의 앱은 방에 들어오지 못한다).
 */
import type { CrazySkill } from '../bots/brain.ts';
import { CRAZY_SEATS } from '../crazyRoom.ts';
import type { CrazyRoom, CrazyRoomAction, CrazySeat } from '../crazyRoom.ts';
import { CRAZY_HUES, CRAZY_TOOTS } from '../crazyStyles.ts';
import type { CrazyStyle } from '../crazyStyles.ts';
import { crazyTuned } from '../crazyTuned.ts';
import { CRAZY_MAPS } from '../rules/maps.ts';
import { CRAZY_PACES, readCrazyTune } from '../rules/tune.ts';
import { CRAZY_CELLS } from '../rules/types.ts';
import type { CrazyDir, CrazyInput, CrazyKit, CrazyMapId, CrazyMatch, CrazyMode } from '../rules/types.ts';

/** 소식의 모양의 번호. */
export const CRAZY_WIRE = 1;

// ── 판의 소식 ─────────────────────────────────────────────────────────────────

/**
 * 바뀐 키 하나: 어느 자리의 · 몇 번째 키이고 · 몇 번째 틱부터 먹고 · 무엇을 누르고 있나(packInput) · 누가 그 자리를 맡은 동안의 것인가(stint).
 * 자리를 맡은 사람이 바뀔 때마다(사람 ↔ 연습 상대, 연습 상대를 돌리는 방장) 방장이 새 표(stint)를 준다 — 같은 번호의 다른 키가 섞이지 않는다.
 */
export type CrazyKey = readonly [seat: number, n: number, tick: number, v: number, stint: number];
/** 방장이 늦게 온 키의 때를 뒤로 민 것: 어느 자리의 · 몇 번째 키가 · 이 틱부터 먹는다. */
export type CrazyLate = readonly [seat: number, n: number, tick: number];

/** 방장의 도장: tick 앞까지는 이제 바뀌지 않는다. have 는 자리마다 거기에 넣은 키의 수, mark 는 그때 판의 지문이다. */
export interface CrazySeal { no: number; tick: number; have: readonly number[]; late: readonly CrazyLate[]; mark: string }

/** 자리 하나의 키: 지금 맡은 사람의 표, 이미 확정된 판에 든 키의 수와 그 마지막 값, 그 뒤의 키들. */
export interface CrazyLanePack { stint: number; gone: number; held: number; keys: readonly (readonly [tick: number, v: number])[] }
/** 확정된 판과 그 뒤의 키. 이것만 있으면 누구든 판을 이어 돌릴 수 있다. */
export interface CrazyWorld { match: CrazyMatch; lanes: readonly CrazyLanePack[] }

/** 판에 앉은 한 사람. who 는 접속 이름, user 는 계정 — 연습 상대면 둘 다 null 이다. */
export interface CrazySitter { name: string; look: number; style: CrazyStyle; who: string | null; user: string | null }

/** 방장이 보내는 판 하나. owners 는 자리마다 지금 누가 누르는지(null 이면 방장의 PC 가 돌리는 연습 상대), at 은 방장의 지금 틱(시작 전이면 0 보다 작다). */
export interface CrazyWorldNote extends CrazyWorld {
  k: 'world'; g: number; e: number; to?: string;
  at: number; no: number; owners: readonly (string | null)[]; people: readonly CrazySitter[]; skill: CrazySkill;
}

// ── 방의 소식 ─────────────────────────────────────────────────────────────────

/** 인터넷 방에서 나누는 방. 사람은 모두 'net' 이고(제 PC 에서만 'me' 로 바꿔 본다), host 는 방장의 접속 이름이다. */
export interface CrazySharedRoom extends CrazyRoom {
  host: string;
  /** 방장이 방을 고칠 때마다 하나씩 오른다. 받은 방보다 큰 번호를 들으면 하나를 놓친 것이다. */
  rev: number;
  /** 지금까지 연 판의 수와, 지금 판이 도는지. */
  games: number;
  playing: boolean;
  /** 사람마다 방장이 받아 준 마지막 부탁의 번호. */
  acts: Readonly<Record<string, number>>;
}

/** 들여보내지 않는 까닭: 버전이 다르다 · 자리가 없다 · 판이 도는 중이다 · 같은 계정이 다른 PC 에서 들어왔다 · 방장이 내보냈다. */
export type CrazyRefusal = 'version' | 'full' | 'playing' | 'twice' | 'out';

/** 손님이 방장에게 할 수 있는 부탁: 제 자리의 것만이다. */
export type CrazyAsk = Extract<CrazyRoomAction, { type: 'ready' | 'team' | 'move' | 'kit' | 'style' | 'say' }>;

/** 보낸 사람(접속 이름 · 계정)은 소식 안에 없다. 통로가 붙여 준다. */
export type CrazyNote =
  /** 들어가고 싶다(이미 들어온 사람이면 방을 다시 보내 달라). rules 는 규칙의 지문이다(crazyRules.ts) — 다르면 같은 판이 되지 않는다. */
  | { k: 'hello'; v: number; rules: string; name: string; kit: CrazyKit; style: CrazyStyle }
  | { k: 'no'; to: string; why: CrazyRefusal }
  /** e 는 방장의 차례다: 방장이 바뀔 때마다 커지고, 큰 쪽이 진짜 방장이다. */
  | { k: 'room'; e: number; room: CrazySharedRoom }
  /** 방장에게 하는 부탁. n 은 내 부탁의 번호. */
  | { k: 'act'; n: number; a: CrazyAsk }
  /** 나 아직 있다. 방장이면 차례와 지금 방의 번호를 함께 싣는다. */
  | { k: 'beat'; e?: number; rev?: number }
  | { k: 'bye' }
  /** 갔다 오는 시간 재기. at 은 물은 쪽의 시계 그대로다. */
  | { k: 'ping'; at: number } | { k: 'pong'; to: string; at: number }
  /** 판: 바뀐 키 · 도장 · 판 하나 · 판을(내 자리를) 다시 주세요 · 화면이 가려져 잠깐 비웁니다. */
  | { k: 'keys'; g: number; l: readonly CrazyKey[] }
  | ({ k: 'seal'; g: number; e: number; at: number } & CrazySeal)
  | CrazyWorldNote
  /** fresh: 내 자리에 새 표를 달라(예전에 쓰던 표로 돌아가 있어 번호가 겹칠 수 있다). */
  | { k: 'need'; g: number; fresh?: boolean }
  | { k: 'away'; g: number };

// ── 키 하나를 수 하나로 ───────────────────────────────────────────────────────

/** 입력을 수 하나로: 방향 0~4, 함께 누른 앞의 방향 0~4, 풍선 · 손에 든 것 · 비상용. */
export const packInput = (i: CrazyInput): number => i.dir | (i.alt << 3) | (i.drop ? 64 : 0) | (i.toss ? 128 : 0) | (i.use ? 256 : 0);

const opened = new Map<number, CrazyInput>();
/** 같은 수에는 같은 것을 준다(규칙은 받은 입력을 고치지 않는다). */
export function unpackInput(v: number): CrazyInput {
  let input = opened.get(v);
  if (!input) opened.set(v, input = Object.freeze({ dir: (v & 7) as CrazyDir, alt: ((v >> 3) & 7) as CrazyDir, drop: (v & 64) !== 0, toss: (v & 128) !== 0, use: (v & 256) !== 0 }));
  return input;
}

// ── 지문 ──────────────────────────────────────────────────────────────────────

const real = new Float64Array(1), halves = new Uint32Array(real.buffer);

/** 값 전체(소수의 마지막 자리까지)를 두 개의 32비트 수로 뭉친 것. 하나라도 다르면 달라진다 — PC 끼리 판이 같은지 볼 때 쓴다. */
export function crazyMark(value: unknown): string {
  let a = 0x811c9dc5 | 0, b = 0x9e3779b9 | 0;
  const mix = (n: number) => { a = Math.imul(a ^ n, 16777619); b = Math.imul(b ^ (n + (b << 6) + (b >>> 2)), 0x85ebca6b) | 0; };
  const walk = (v: unknown): void => {
    if (typeof v === 'number') { real[0] = v === 0 ? 0 : v; mix(halves[0]); mix(halves[1]); mix(1); }
    else if (typeof v === 'string') { for (let i = 0; i < v.length; i++) mix(v.charCodeAt(i)); mix(2); }
    else if (typeof v === 'boolean') mix(v ? 3 : 4);
    else if (v === null || v === undefined) mix(5);
    else if (Array.isArray(v)) { mix(v.length); for (const one of v) walk(one); mix(8); }
    else { for (const key of Object.keys(v as object)) { walk(key); walk((v as Record<string, unknown>)[key]); } mix(11); }
  };
  walk(value);
  return `${(a >>> 0).toString(16).padStart(8, '0')}${(b >>> 0).toString(16).padStart(8, '0')}`;
}

// ── 받은 것 읽기 ──────────────────────────────────────────────────────────────

type Loose = Record<string, unknown>;
const isRecord = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const whole = (v: unknown, least: number, most: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= least && v <= most;
const text = (v: unknown, most: number): v is string => typeof v === 'string' && v.length <= most;
const oneOf = <T>(list: readonly T[], v: unknown): v is T => list.includes(v as T);
const rows = (v: unknown, most: number, ok: (one: unknown) => boolean): boolean => Array.isArray(v) && v.length <= most && v.every(ok);

/** 한 판이 아무리 길어도 이 틱을 넘지 않는다(30분을 가장 빠르게). 접속 이름 · 계정 · 이름의 길이. */
const TICKS = 60 * 60 * 30 * 2, KEYS = 200_000, WHO = 16, USER = 64, NAME = 40, SAID = 200;
const MODES: readonly CrazyMode[] = ['solo', 'team', 'boss'], KITS: readonly CrazyKit[] = ['none', 'spray', 'mask', 'poop', 'sande'], WHYS: readonly CrazyRefusal[] = ['version', 'full', 'playing', 'twice', 'out'];

const isGame = (v: unknown) => whole(v, 1, 1e6), isTerm = (v: unknown) => whole(v, 0, 1e6), isAt = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < TICKS;
const isWho = (v: unknown): v is string => text(v, WHO) && v.length > 0;
export const isCrazyStyle = (v: unknown): v is CrazyStyle => isRecord(v) && whole(v.hue, 0, CRAZY_HUES.length - 1) && whole(v.toot, 0, CRAZY_TOOTS.length - 1);
export const isCrazyKit = (v: unknown): v is CrazyKit => oneOf(KITS, v);
const isMap = (v: unknown): v is CrazyMapId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(CRAZY_MAPS, v);
const isStint = (v: unknown) => whole(v, 0, 0xffff);
const isKey = (v: unknown) => Array.isArray(v) && v.length === 5 && whole(v[0], 0, CRAZY_SEATS - 1) && whole(v[1], 0, KEYS) && whole(v[2], 0, TICKS) && whole(v[3], 0, 511) && isStint(v[4]);
const isLate = (v: unknown) => Array.isArray(v) && v.length === 3 && whole(v[0], 0, CRAZY_SEATS - 1) && whole(v[1], 0, KEYS) && whole(v[2], 0, TICKS);
const isLane = (v: unknown) => isRecord(v) && isStint(v.stint) && whole(v.gone, 0, KEYS) && whole(v.held, 0, 511) && rows(v.keys, KEYS, (one) => Array.isArray(one) && one.length === 2 && whole(one[0], 0, TICKS) && whole(one[1], 0, 511));
const isSitter = (v: unknown) => isRecord(v) && text(v.name, NAME) && whole(v.look, 0, CRAZY_SEATS - 1) && isCrazyStyle(v.style) && (v.who === null || isWho(v.who)) && (v.user === null || text(v.user, USER));
const isMatch = (v: unknown, seats: number) => isRecord(v) && whole(v.tick, 0, TICKS) && isMap(v.map) && oneOf(MODES, v.mode) && Array.isArray(v.players) && v.players.length === seats && Array.isArray(v.blocks) && v.blocks.length === CRAZY_CELLS;

function isWorld(v: Loose): boolean {
  if (!isGame(v.g) || !isTerm(v.e) || !(v.to === undefined || isWho(v.to)) || !isAt(v.at) || !whole(v.no, 0, 1e6) || !whole(v.skill, 0, 2)) return false;
  const seats = Array.isArray(v.people) ? v.people.length : 0;
  return seats >= 1 && rows(v.people, CRAZY_SEATS, isSitter) && rows(v.owners, CRAZY_SEATS, (one) => one === null || isWho(one)) && (v.owners as unknown[]).length === seats
    && rows(v.lanes, CRAZY_SEATS, isLane) && (v.lanes as unknown[]).length === seats && isMatch(v.match, seats);
}

const isSeat = (v: unknown): v is CrazySeat => isRecord(v) && (v.kind === 'net' || v.kind === 'bot') && text(v.name, NAME) && whole(v.look, 0, CRAZY_SEATS - 1) && isCrazyKit(v.kit) && isCrazyStyle(v.style)
  && typeof v.ready === 'boolean' && whole(v.wins, 0, 1e6) && (v.kind === 'bot' || (isWho(v.who) && text(v.user, USER)));
const isLine = (v: unknown) => isRecord(v) && whole(v.id, 0, 1e9) && (v.at === null || whole(v.at, 0, CRAZY_SEATS - 1)) && text(v.name, NAME) && text(v.text, SAID);

function isRoom(v: unknown): v is CrazySharedRoom {
  return isRecord(v) && isWho(v.host) && text(v.title, NAME) && whole(v.max, 1, CRAZY_SEATS) && oneOf(MODES, v.mode) && (v.goal === 'lives' || v.goal === 'time') && whole(v.lives, 1, 5) && whole(v.minutes, 1, 10)
    && whole(v.pace, 0, CRAZY_PACES.length - 1) && isMap(v.map) && whole(v.skill, 0, 2) && isCrazyStyle(v.guest) && whole(v.said, 0, 1e9) && whole(v.rev, 0, 1e9) && whole(v.games, 0, 1e6) && typeof v.playing === 'boolean'
    && Array.isArray(v.seats) && v.seats.length === CRAZY_SEATS && v.seats.every((seat) => seat === null || isSeat(seat)) && rows(v.chat, 100, isLine)
    && isRecord(v.acts) && Object.values(v.acts).every((n) => whole(n, 0, 1e9));
}

/** 세부 규칙은 성한 값만 살린다. 없어도 되는 칸이라(v1.182.0 의 방에는 없다) 어긋나도 방까지 버리지 않는다. */
function readRoom({ tune, ...room }: CrazySharedRoom): CrazySharedRoom {
  const tuned = crazyTuned(readCrazyTune(tune));
  return tuned ? { ...room, tune: tuned } : room;
}

function isAsk(v: unknown): v is CrazyAsk {
  if (!isRecord(v) || !whole(v.at, 0, CRAZY_SEATS - 1)) return false;
  return v.type === 'ready' || v.type === 'team' || (v.type === 'move' && whole(v.to, 0, CRAZY_SEATS - 1)) || (v.type === 'kit' && isCrazyKit(v.kit)) || (v.type === 'style' && isCrazyStyle(v.style)) || (v.type === 'say' && text(v.text, SAID));
}

/** 받은 소식 하나를 읽는다. 모양이 어긋나면 null — 그 소식만 버린다. */
export function readCrazyNote(v: unknown): CrazyNote | null {
  if (!isRecord(v)) return null;
  const ok = ((): boolean => {
    switch (v.k) {
      case 'hello': return whole(v.v, 1, 1e6) && text(v.rules, 64) && text(v.name, NAME) && isCrazyKit(v.kit) && isCrazyStyle(v.style);
      case 'no': return isWho(v.to) && oneOf(WHYS, v.why);
      case 'room': return isTerm(v.e) && isRoom(v.room);
      case 'act': return whole(v.n, 1, 1e9) && isAsk(v.a);
      case 'beat': return (v.e === undefined || isTerm(v.e)) && (v.rev === undefined || whole(v.rev, 0, 1e9));
      case 'bye': return true;
      case 'ping': return typeof v.at === 'number';
      case 'pong': return isWho(v.to) && typeof v.at === 'number';
      case 'keys': return isGame(v.g) && rows(v.l, 400, isKey);
      case 'seal': return isGame(v.g) && isTerm(v.e) && isAt(v.at) && whole(v.no, 0, 1e6) && whole(v.tick, 0, TICKS) && rows(v.have, CRAZY_SEATS, (n) => whole(n, 0, KEYS)) && rows(v.late, 2000, isLate) && text(v.mark, 16);
      case 'world': return isWorld(v);
      case 'need': return isGame(v.g) && (v.fresh === undefined || typeof v.fresh === 'boolean');
      case 'away': return isGame(v.g);
      default: return false;
    }
  })();
  if (!ok) return null;
  const note = v as unknown as CrazyNote;
  return note.k === 'room' ? { ...note, room: readRoom(note.room) } : note;
}
