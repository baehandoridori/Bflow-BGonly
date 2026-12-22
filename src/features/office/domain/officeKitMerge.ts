/**
 * 내 캐릭터 보관(옷장 · 동작 · 시선 · 기록)을 계정과 맞추는 규칙 — 순수 함수만 있다(저장소 · 화면 · 서버를 모른다).
 * 부르는 쪽은 domain/officeKitSync.ts 다. 원칙은 배치 맞추기(officeSceneSync.ts)와 같다: **확실하지 않으면 덮지 않고 묻고, 덮기 전에 반드시 남긴다.**
 *
 * - 서버가 비었으면(올린 적 없음) 이 PC 의 것을 올린다. 이 PC 도 비었으면 할 일이 없다.
 * - 마지막으로 맞춘 뒤 서버가 그대로면: 이 PC 에서 고쳤으면 올린다.
 * - 서버가 바뀌었으면: 글이 같으면 번호만 적고, 이 PC 가 비었거나 맞춘 뒤 고치지 않았으면 받는다. 둘 다 고쳤으면 —
 *   옷장은 두 목록을 합치고(맞춘 때의 목록으로 '어느 쪽에서 지웠나'를 가린다 — 아무것도 잃지 않는다),
 *   기록은 맞춘 때보다 이 PC 에서 는 만큼을 서버 것에 더하고,
 *   동작 · 시선은 고친 때가 늦은 쪽을 쓰되 덮이는 쪽은 이 PC 에 한 벌 남긴다. 어느 쪽이든 고친 때를 모르면 묻는다.
 */
import { parseOfficeSavedArt, OFFICE_AVATAR_POSES, OFFICE_SAVED_ART } from '../../../shared/officeArt.ts';
import type { OfficeSavedAvatar } from '../../../shared/officeArt.ts';
import type { OfficeKitPart } from '../../../shared/officeKit.ts';
import { latestOfficeBadge, officeBadgeChoice } from './officeRecords.ts';
import type { OfficeBadgeChoice } from './officeRecords.ts';

/** 글의 표식(길이와 FNV-1a 32비트): 같은 글인지만 본다. 없는 글은 ''. */
export function officeKitMark(text: string | null): string {
  if (text === null) return '';
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${text.length}:${hash.toString(16)}`;
}

/**
 * 마지막으로 서버와 같았던 때의 기록(이 PC). version 은 그때의 서버 번호, mark 는 그때의 글의 표식.
 * 기록은 '맞춘 때보다 는 만큼'을 알아야 하므로 그때의 글(text)을, 옷장은 '어느 쪽에서 지웠나'를 알아야 하므로 그때 있던 옷의 표식(ids)을 함께 둔다.
 */
export interface OfficeKitBase { version: number; mark: string; text?: string; ids?: string[] }
/** 서버에 있는 한 갈래(번호가 맞춘 때와 다를 때만 온다). */
export interface OfficeKitServer { version: number; text: string; at: string | null }

export type OfficeKitVerdict =
  /** 할 일이 없다(같다 · 둘 다 비었다). */
  | { do: 'none' }
  /** 이 PC 의 것을 읽지 못했다(또는 아직 적지 못한 바꿈이 있다) — 건드리지 않는다. */
  | { do: 'unreadable' }
  /** 글은 같다 — 맞춘 기록만 서버의 번호로. */
  | { do: 'number' }
  /** 이 PC 의 것을 올린다. */
  | { do: 'send' }
  /** 서버의 것을 받는다(이 PC 가 비었거나 맞춘 뒤 고치지 않았다). */
  | { do: 'take' }
  /** 둘을 합친 글(옷장 · 기록): 이 PC 에 두고 올린다. */
  | { do: 'merge'; text: string }
  /** 서버의 것이 늦게 고쳐졌다: 이 PC 의 것을 남기고 받는다. */
  | { do: 'take-keep' }
  /** 이 PC 의 것이 늦게 고쳐졌다: 서버의 것을 남기고 올린다. */
  | { do: 'send-keep' }
  /** 어느 쪽이 늦은지 모른다 — 고를 때까지 둘 다 그대로 둔다. */
  | { do: 'ask' };

export interface OfficeKitSituation {
  part: OfficeKitPart;
  /** 이 PC 의 글. 없으면 null, 읽지 못했으면 undefined. */
  local: string | null | undefined;
  /** 이 PC 에서 고친 때(ISO). 모르면 null. */
  localAt: string | null;
  base: OfficeKitBase | null;
  /** 서버의 번호(없으면 0). */
  serverVersion: number;
  /** 서버의 번호가 맞춘 번호와 다르면 그 글. */
  server: OfficeKitServer | null;
}

export function decideOfficeKit(s: OfficeKitSituation): OfficeKitVerdict {
  const { part, local, base } = s;
  if (local === undefined) return { do: 'unreadable' };
  const empty = officeKitEmpty(part, local), mark = officeKitMark(local);
  // 서버가 비었다(올린 적이 없거나, 서버에서 줄이 사라졌다).
  if (s.serverVersion === 0) return empty ? { do: 'none' } : { do: 'send' };
  // 맞춘 뒤 서버가 그대로다. 이 PC 의 글이 아예 없어졌으면(저장소가 비워졌다) 빈 것을 올리지 않는다.
  if (base && base.version === s.serverVersion) return local === null || mark === base.mark ? { do: 'none' } : { do: 'send' };
  const server = s.server;
  // 번호는 다른데 글이 오지 않았다 — 다음 읽기를 기다린다(덮지 않는다).
  if (!server || server.version !== s.serverVersion) return { do: 'none' };
  if (officeKitMark(server.text) === mark) return { do: 'number' };
  if (empty) return { do: 'take' };
  if (base && base.mark === mark) {
    // 옛 앱이 통계만 올려도 이미 동기화한 칭호가 사라지지 않게 한다. '떼기'는 시각이 있는 명시적인 선택이다.
    if (part === 'records' && local) {
      const mine = readRecords(local)?.badge, theirs = readRecords(server.text);
      if (mine && theirs && latestOfficeBadge(mine, theirs.badge) !== theirs.badge) {
        return { do: 'merge', text: JSON.stringify({ ...theirs, badge: mine }) };
      }
    }
    return { do: 'take' };
  }
  if (part === 'closet') {
    const text = mergeOfficeCloset(base?.ids ?? [], local!, server.text);
    return text === null ? { do: 'ask' } : { do: 'merge', text };
  }
  if (part === 'records') {
    const text = mergeOfficeRecords(base?.text ?? null, local!, server.text);
    return text === null ? { do: 'ask' } : { do: 'merge', text };
  }
  const mine = s.localAt === null ? NaN : Date.parse(s.localAt), theirs = server.at === null ? NaN : Date.parse(server.at);
  if (!Number.isFinite(mine) || !Number.isFinite(theirs) || mine === theirs) return { do: 'ask' };
  return mine > theirs ? { do: 'send-keep' } : { do: 'take-keep' };
}

/** 비어 있나: 없는 글, 옷이 없는 옷장, 꺼져 있고 눈이 없는 시선, 센 것이 없는 기록. 동작은 저장한 적이 없을 때만 비었다(켜고 끄기도 고친 것이다). */
export function officeKitEmpty(part: OfficeKitPart, text: string | null): boolean {
  if (text === null) return true;
  try {
    const data: unknown = JSON.parse(text);
    if (part === 'closet') return Array.isArray(data) && data.length === 0;
    if (part === 'eyes') {
      if (!isRecord(data) || data.enabled !== false || !isRecord(data.poses)) return false;
      return Object.values(data.poses).every((pair) => Array.isArray(pair) && pair.every((eye) => eye === null));
    }
    if (part === 'records') return isRecord(data) && !officeBadgeChoice(data.badge) && isRecord(data.counts) && isRecord(data.games) && Object.keys(data.counts).length === 0 && Object.keys(data.games).length === 0;
  } catch { /* 읽히지 않는 글은 빈 것이 아니다 */ }
  return false;
}

// ─── 옷장 ───

/** 옷 한 벌(ui/OfficeWardrobe.tsx 와 같은 모양). auto: 입기 · 기본으로 · 밑그림 전에 저절로 넣은 것. */
export type OfficeOutfit = { name: string; avatar: OfficeSavedAvatar; auto?: true };

/**
 * 저장된 옷장 글을 읽는다(옷장의 읽기 — ui/OfficeWardrobe.tsx 의 officeReadCloset 이 이것이다). 모양이 틀리면 throw.
 * auto 는 꼭 true 일 때만 남긴다(다른 값 · 모르는 칸은 버린다).
 */
export function officeClosetRead(raw: string): OfficeOutfit[] {
  const data: unknown = JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error();
  const names = new Set<string>();
  return data.map((item) => {
    const avatar = parseOfficeSavedArt({ version: OFFICE_SAVED_ART.version, avatar: item?.avatar, arts: [], colors: [] })?.avatar;
    if (!avatar || typeof item.name !== 'string' || !item.name.trim() || names.has(item.name)) throw new Error();
    names.add(item.name);
    return item.auto === true ? { name: item.name, avatar, auto: true } : { name: item.name, avatar };
  });
}

/** 옷 한 벌의 표식: 이름 · 네 장 · 자동 보관 여부가 모두 같아야 같은 옷이다. */
export function officeOutfitId(outfit: OfficeOutfit): string {
  return officeKitMark([outfit.name, ...OFFICE_AVATAR_POSES.map((pose) => outfit.avatar[pose]), outfit.auto ? 'auto' : ''].join('\n'));
}
/** 옷장 글에 있는 옷들의 표식(맞춘 때의 기록용). 읽지 못하면 []. */
export function officeClosetIds(text: string | null): string[] {
  if (text === null) return [];
  try { return officeClosetRead(text).map(officeOutfitId); } catch { return []; }
}

/**
 * 두 옷장을 합친다. baseIds 는 맞춘 때 있던 옷들(없으면 []). 한쪽에서 지운 옷(맞춘 때 있었는데 지금 없는 것)은 합친 것에도 없고,
 * 한쪽에서 넣은 옷은 있다. 순서는 이 PC 의 것 먼저, 그다음 서버에만 있는 것. 이름이 겹치면 뒤의 것에 ' 2' · ' 3' … 을 붙인다.
 * 둘 중 하나라도 읽지 못하면 null.
 */
export function mergeOfficeCloset(baseIds: readonly string[], local: string, server: string): string | null {
  let mine: OfficeOutfit[], theirs: OfficeOutfit[];
  try { mine = officeClosetRead(local); theirs = officeClosetRead(server); } catch { return null; }
  const base = new Set(baseIds), mineIds = new Set(mine.map(officeOutfitId)), theirIds = new Set(theirs.map(officeOutfitId));
  const out: OfficeOutfit[] = [], seen = new Set<string>();
  const put = (outfit: OfficeOutfit) => { const id = officeOutfitId(outfit); if (!seen.has(id)) { seen.add(id); out.push(outfit); } };
  for (const outfit of mine) if (!(base.has(officeOutfitId(outfit)) && !theirIds.has(officeOutfitId(outfit)))) put(outfit);
  for (const outfit of theirs) if (!(base.has(officeOutfitId(outfit)) && !mineIds.has(officeOutfitId(outfit)))) put(outfit);
  const names = new Set<string>();
  const named = out.map((outfit) => {
    let name = outfit.name;
    for (let n = 2; names.has(name); n++) name = `${outfit.name} ${n}`;
    names.add(name);
    return name === outfit.name ? outfit : { ...outfit, name };
  });
  return JSON.stringify(named);
}

// ─── 기록 ───

type Tally = { win: number; loss: number; draw: number };
type Game = { practice: Tally; real: Tally; cooperative: boolean; peers: Record<string, Tally & { name: string }> };
type Records = { v: 1; since: number; counts: Record<string, number>; games: Record<string, Game>; recent: string[]; applied: string[]; badge?: OfficeBadgeChoice };
const KEEP_MATCHES = 256;

/**
 * 두 기록을 합친다: 서버의 것에, 맞춘 때(base — 없으면 빈 기록)보다 이 PC 에서 는 만큼을 더한다(줄어든 것은 0 으로 본다).
 * 모양은 domain/officeRecords.ts 의 합계 그대로다(applied 는 비운다 — 이 PC 의 임시 묶음 표는 이 PC 가 다시 붙인다). 읽지 못하면 null.
 */
export function mergeOfficeRecords(base: string | null, local: string, server: string): string | null {
  const b = base === null ? blankRecords() : readRecords(base), l = readRecords(local), s = readRecords(server);
  if (!b || !l || !s) return null;
  const grow = (now: number, then: number) => Math.max(0, now - then);
  const counts = { ...s.counts };
  for (const [key, value] of Object.entries(l.counts)) {
    const more = grow(value, b.counts[key] ?? 0);
    if (more > 0) counts[key] = Math.min(Number.MAX_SAFE_INTEGER, (counts[key] ?? 0) + (key.endsWith('Sec') ? more : Math.round(more)));
  }
  const tally = (into: Tally, now: Tally, then: Tally | undefined): Tally => ({
    win: into.win + grow(now.win, then?.win ?? 0), loss: into.loss + grow(now.loss, then?.loss ?? 0), draw: into.draw + grow(now.draw, then?.draw ?? 0),
  });
  const zero = (): Tally => ({ win: 0, loss: 0, draw: 0 });
  const games: Record<string, Game> = {};
  for (const [id, game] of Object.entries(s.games)) games[id] = { ...game, practice: { ...game.practice }, real: { ...game.real }, peers: { ...game.peers } };
  for (const [id, game] of Object.entries(l.games)) {
    const then = b.games[id], into = games[id] ?? { practice: zero(), real: zero(), cooperative: game.cooperative, peers: {} };
    into.practice = tally(into.practice, game.practice, then?.practice);
    into.real = tally(into.real, game.real, then?.real);
    for (const [peer, row] of Object.entries(game.peers)) {
      const before = into.peers[peer], added = tally(before ?? zero(), row, then?.peers[peer]);
      into.peers[peer] = { ...added, name: row.name || before?.name || '' };
    }
    games[id] = into;
  }
  const recent = [...s.recent];
  for (const id of l.recent) if (!recent.includes(id)) recent.push(id);
  const since = [s.since, l.since].filter((at) => at > 0);
  const out: Records = { v: 1, since: since.length ? Math.min(...since) : 0, counts, games, recent: recent.slice(-KEEP_MATCHES), applied: [], badge: latestOfficeBadge(l.badge, s.badge) };
  return JSON.stringify(out);
}

function blankRecords(): Records {
  return { v: 1, since: 0, counts: {}, games: {}, recent: [], applied: [] };
}
/** 합계 글을 읽는다(모양 검사는 domain/officeRecords.ts 가 이 PC 에 둘 때 다시 한다). 틀리면 null. */
function readRecords(text: string): Records | null {
  try {
    const data: unknown = JSON.parse(text);
    if (!isRecord(data) || data.v !== 1 || !isRecord(data.counts) || !isRecord(data.games) || !Array.isArray(data.recent)) return null;
    if (typeof data.since !== 'number' || !Object.values(data.counts).every((n) => typeof n === 'number' && n >= 0)) return null;
    for (const game of Object.values(data.games)) {
      if (!isRecord(game) || !isTally(game.practice) || !isTally(game.real) || typeof game.cooperative !== 'boolean' || !isRecord(game.peers)) return null;
      if (!Object.values(game.peers).every((peer) => isTally(peer) && typeof (peer as { name?: unknown }).name === 'string')) return null;
    }
    if (!data.recent.every((id) => typeof id === 'string')) return null;
    return { v: 1, since: data.since, counts: data.counts as Records['counts'], games: data.games as Records['games'], recent: data.recent as string[], applied: [], badge: officeBadgeChoice(data.badge) };
  } catch {
    return null;
  }
}
function isTally(value: unknown): value is Tally {
  return isRecord(value) && [value.win, value.loss, value.draw].every((n) => Number.isInteger(n) && (n as number) >= 0);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
