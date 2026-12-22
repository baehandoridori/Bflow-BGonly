/**
 * 사무실 기록 미리보기. 계정마다 이 PC에 합계를 보관하고, 계정 맞추기(v1.170.0 — domain/officeKitSync.ts)가 그 합계를 계정에도 한 벌 올려
 * 다른 PC 의 것과 더한다(officeRecordsText · officeRecordsReplace). 대화·그림·쪽지 원문은 받지 않는다.
 */
import type { MatchRecord } from '../club/matchRecords.ts';
import { officeBadgeCode } from '../../../shared/officeChallenges.ts';

export type Tally = { win: number; loss: number; draw: number };
type Game = { practice: Tally; real: Tally; cooperative: boolean; peers: Record<string, Tally & { name: string }> };
export type OfficeRecords = { counts: Record<string, number>; games: Record<string, Game>; since: number };
/** 기록에서 얻은 칭호. 떼기도 변경 시각과 함께 남겨 오래된 PC에서 다시 달리지 않게 한다. */
export type OfficeBadgeChoice = { key: string | null; look: number; at: number };
type Snapshot = OfficeRecords & { v: 1; recent: string[]; applied: string[]; badge?: OfficeBadgeChoice };
type Batch = { since: number; counts: Record<string, number>; matches: MatchRecord[]; badge?: OfficeBadgeChoice };

const SAVE_MS = 5000;
const KEEP_MATCHES = 256;
const keyOf = (userId: string) => 'baeside:records:v1:' + JSON.stringify(userId);
const tally = (): Tally => ({ win: 0, loss: 0, draw: 0 });
const blank = (): Snapshot => ({ v: 1, since: 0, counts: {}, games: {}, recent: [], applied: [] });
const empty = (): Batch => ({ since: 0, counts: {}, matches: [] });
const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const id = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 512 && !(x in Object.prototype);
const key = (x: unknown): x is string => id(x) && /^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/.test(x);
const num = (x: unknown): x is number => typeof x === 'number' && x >= 0 && x <= Number.MAX_SAFE_INTEGER;
const validAmount = (k: string, n: unknown): n is number => key(k) && num(n) && (k.endsWith('Sec') || Number.isInteger(n));
const counts = (x: unknown) => object(x) && Object.entries(x).every(([k, n]) => validAmount(k, n));
const scores = (x: unknown) => object(x) && [x.win, x.loss, x.draw].every(n => num(n) && Number.isInteger(n));
const result = (x: unknown) => x === 'win' || x === 'loss' || x === 'draw';

/** 옛 저장본이나 알 수 없는 칭호는 통계를 그대로 두고 칭호만 건너뛴다. */
export function officeBadgeChoice(x: unknown): OfficeBadgeChoice | undefined {
  if (!object(x) || !num(x.at) || !Number.isSafeInteger(x.at)) return;
  if (x.key === null) return { key: null, look: 0, at: x.at };
  if (typeof x.key !== 'string' || !num(x.look) || !officeBadgeCode(x.key + '.' + x.look)) return;
  return { key: x.key, look: x.look, at: x.at };
}

/** 동시 변경은 해제를 우선하고 나머지는 두 PC가 같은 값으로 수렴하게 한다. */
export function latestOfficeBadge(a?: OfficeBadgeChoice, b?: OfficeBadgeChoice): OfficeBadgeChoice | undefined {
  if (!a || !b) return a ?? b;
  if (a.at !== b.at) return a.at > b.at ? a : b;
  if (a.key === null || b.key === null) return b.key === null ? b : a;
  return a.key + a.look > b.key + b.look ? a : b;
}

function isMatch(x: unknown): x is MatchRecord {
  return object(x) && id(x.id) && key(x.game) && typeof x.practice === 'boolean' && typeof x.cooperative === 'boolean'
    && result(x.outcome) && Array.isArray(x.peers) && x.peers.length <= 32
    && x.peers.every(p => object(p) && id(p.id) && result(p.outcome) && typeof p.name === 'string' && p.name.length <= 200);
}

function validSnapshot(x: unknown): x is Snapshot {
  return object(x) && x.v === 1 && num(x.since) && counts(x.counts) && Array.isArray(x.recent) && x.recent.every(id)
    && Array.isArray(x.applied) && x.applied.every(id) && object(x.games) && Object.entries(x.games).every(([game, g]) =>
      key(game) && object(g) && scores(g.practice) && scores(g.real) && typeof g.cooperative === 'boolean'
      && object(g.peers) && Object.entries(g.peers).every(([i, p]) => id(i) && object(p) && typeof p.name === 'string' && scores(p)));
}

function add(counts: Record<string, number>, k: string, amount: number) {
  counts[k] = Math.min(Number.MAX_SAFE_INTEGER, (counts[k] ?? 0) + amount);
}

/** 확정된 묶음 하나를 더한다. 최근 경기 번호만 남겨 결과 화면을 다시 열어도 같은 판을 또 세지 않는다. */
export function reduceOfficeRecords(before: Snapshot, batch: Batch): Snapshot {
  const out = { ...before, counts: { ...before.counts }, games: { ...before.games }, recent: [...before.recent] };
  const badge = officeBadgeChoice(batch.badge);
  if (badge) out.badge = latestOfficeBadge(out.badge, badge);
  if (!out.since || batch.since < out.since) out.since = batch.since;
  for (const [k, n] of Object.entries(batch.counts)) add(out.counts, k, n);
  for (const m of batch.matches) {
    if (out.recent.includes(m.id)) continue;
    out.recent.push(m.id);
    const prev = out.games[m.game];
    const game: Game = {
      practice: prev?.practice ?? tally(), real: prev?.real ?? tally(), cooperative: m.cooperative, peers: { ...prev?.peers },
    };
    out.games[m.game] = game;
    const lane = m.practice ? 'practice' : 'real';
    game[lane] = { ...game[lane], [m.outcome]: game[lane][m.outcome] + 1 };
    if (m.practice) continue;
    const seen = new Set<string>();
    for (const p of m.peers) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      const old = game.peers[p.id] ?? tally();
      game.peers[p.id] = { ...old, name: p.name, [p.outcome]: old[p.outcome] + 1 };
    }
  }
  out.recent = out.recent.slice(-KEEP_MATCHES);
  return out;
}

// 여러 창이 동시에 닫혀도 마지막 저장이 앞 창을 지우지 않도록, 잠금을 기다리기 전에 창마다 고유한 묶음을 잠시 남긴다.
// 합계에 넣은 직후 창이 닫혀 원래 묶음이 남은 경우 applied로 건너뛴다. 손상되거나 모르는 버전의 합계는 덮어쓰지 않는다.
function snapshot(raw: string | null) {
  if (raw === null) return blank();
  const sum: unknown = JSON.parse(raw);
  if (!validSnapshot(sum)) throw new Error('이 버전에서 읽을 수 없는 사무실 기록입니다.');
  if ('badge' in sum) sum.badge = officeBadgeChoice(sum.badge);
  return sum;
}

function load(storage: Storage, name: string, retry = true): Snapshot {
  const raw = storage.getItem(name);
  const sum = snapshot(raw);
  const prefix = name + ':';
  const pending: { token: string; batch: Batch }[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (!k?.startsWith(prefix) || !id(k.slice(prefix.length))) continue;
    try {
      const batch = JSON.parse(storage.getItem(k) ?? 'null');
      if (batch && num(batch.since) && counts(batch.counts) && Array.isArray(batch.matches) && batch.matches.every(isMatch)) {
        pending.push({ token: k.slice(prefix.length), batch });
      }
    } catch { /* 다른 묶음은 정상적으로 읽는다. */ }
  }
  // 읽는 도중 다른 창이 묶음을 합치고 지웠다면 새 합계로 다시 읽는다.
  if (retry && raw !== storage.getItem(name)) return load(storage, name, false);
  const done = new Set(sum.applied);
  let value = sum;
  for (const { token, batch } of pending.sort((a, b) => a.batch.since - b.batch.since)) {
    if (!done.has(token)) value = reduceOfficeRecords(value, batch);
    done.add(token);
  }
  value.applied = pending.map(p => p.token);
  return value;
}

function compact(name: string) {
  const run = () => {
    try {
      const store = window.localStorage;
      const all = load(store, name);
      if (!all.applied.length) return;
      store.setItem(name, JSON.stringify(all));
      for (const token of all.applied) store.removeItem(name + ':' + token);
    } catch { /* 묶음은 그대로 남아서 다음에 합친다. */ }
  };
  if (window.navigator?.locks) void window.navigator.locks.request(name, run).catch(() => {});
  else run();
}

type Queue = { batch: Batch; timer?: ReturnType<typeof setTimeout> };
const queues = new Map<string, Queue>();
const watches = new Map<string, { refs: number; close(): void }>();

function flush(userId: string, badge?: OfficeBadgeChoice): boolean {
  const q = queues.get(userId);
  if (!q && !badge) return true;
  if (q) { clearTimeout(q.timer); q.timer = undefined; }
  const name = keyOf(userId);
  try {
    snapshot(window.localStorage.getItem(name)); // 기존 합계가 손상됐을 때는 임시 묶음이 무한히 쌓이지 않게 한다.
    // 막 달성한 과제까지 같은 묶음에 넣는다. 열려 있는 다른 창의 기록이나 계정 맞추기의 합계를 직접 덮지 않는다.
    const batch = q?.batch ?? { ...empty(), since: Date.now() };
    window.localStorage.setItem(name + ':' + crypto.randomUUID(), JSON.stringify(badge ? { ...batch, badge } : batch));
    queues.delete(userId);
  } catch { return false; } // 저장 실패 시 메모리에 보관하고 다음 변경이나 종료 때 다시 시도한다.
  compact(name);
  return true;
}

export const OFFICE_BADGE_CHANGED = 'bflow:office-record-badge';
export type OfficeBadgeChange = { userId: string; local: boolean };
function changedBadge(userId: string, local: boolean) {
  if (typeof window !== 'undefined') window.dispatchEvent?.(new CustomEvent<OfficeBadgeChange>(OFFICE_BADGE_CHANGED, { detail: { userId, local } }));
}

export function saveOfficeBadgeChoice(userId: string, badge: OfficeBadgeChoice): boolean {
  if (!id(userId) || typeof window === 'undefined' || !officeBadgeChoice(badge) || !flush(userId, badge)) return false;
  changedBadge(userId, true);
  return true;
}

function queue(userId: string): Batch {
  let q = queues.get(userId);
  if (!q) {
    q = { batch: { ...empty(), since: Date.now() } };
    queues.set(userId, q);
  }
  if (q.timer === undefined) q.timer = setTimeout(() => flush(userId), SAVE_MS);
  return q.batch;
}

export function addOfficeCount(userId: string, k: string, amount: number): void {
  if (!id(userId) || !validAmount(k, amount) || amount <= 0 || typeof window === 'undefined') return;
  add(queue(userId).counts, k, amount);
}

// ─── 계정 맞추기(v1.170.0 — domain/officeKitLocal.ts) ───

/** 계정에 올리는 모양: 임시 묶음까지 더한 합계에서 이 PC 의 묶음 표(applied)를 뺀 것 — 묶음을 합쳐도 글이 그대로다. */
const shared = (sum: Snapshot) => JSON.stringify({ v: 1, since: sum.since, counts: sum.counts, games: sum.games, recent: sum.recent, applied: [], badge: sum.badge });
type RecordStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
/** 묶음을 합치는 일과 같은 잠금(창의 navigator.locks 와 같은 꼴). */
export type OfficeRecordLocks = { request<T>(name: string, run: () => Promise<T>): Promise<T> };
const browserLocks = (): OfficeRecordLocks | null => (typeof window !== 'undefined' ? (window.navigator?.locks as unknown as OfficeRecordLocks | undefined) ?? null : null);
const browserStorage = (): RecordStorage => window.localStorage;

/** 이 PC 의 합계 글(계정에 올리는 모양). 아무것도 적힌 적이 없으면 null, 읽지 못하면 undefined. 아직 묶음으로도 적지 않은 것(메모리의 몫)은 빠진다. */
export function officeRecordsText(userId: string, storage: RecordStorage = browserStorage()): string | null | undefined {
  if (!id(userId)) return undefined;
  const name = keyOf(userId);
  try {
    const all = load(storage as Storage, name);
    return storage.getItem(name) === null && all.applied.length === 0 ? null : shared(all);
  } catch {
    return undefined;
  }
}

/**
 * 계정 맞추기가 합계를 바꾼다. 묶음을 합치는 일(compact)과 같은 잠금 안에서 지금 글(officeRecordsText 와 같은 모양)을 change 에 주고, 돌려받은
 * 글을 새 합계로 적은 뒤 그 안에 든 임시 묶음을 지운다. written 은 적은 바로 뒤에 부른다(계정 맞추기가 '맞춘 때'를 그 자리에서 적는다 — 그사이
 * 창이 닫혀 서버의 몫을 두 번 더하는 일이 없게). change 가 false 를 돌려주거나 글의 모양이 틀렸거나 쓰지 못하면 false — 아무것도 바뀌지 않는다.
 */
export async function officeRecordsReplace(userId: string, change: (local: string | null) => string | false,
  options: { storage?: RecordStorage; locks?: OfficeRecordLocks | null; written?: () => void } = {}): Promise<boolean> {
  if (!id(userId)) return false;
  const name = keyOf(userId), storage = options.storage ?? browserStorage(), locks = options.locks === undefined ? browserLocks() : options.locks;
  const run = async () => {
    let all: Snapshot;
    try { all = load(storage as Storage, name); } catch { return false; }
    const next = change(storage.getItem(name) === null && all.applied.length === 0 ? null : shared(all));
    if (next === false) return false;
    let sum: unknown;
    try { sum = JSON.parse(next); } catch { return false; }
    if (!validSnapshot(sum)) return false;
    try { storage.setItem(name, JSON.stringify({ ...sum, applied: all.applied })); } catch { return false; }
    options.written?.();
    for (const token of all.applied) storage.removeItem(name + ':' + token);
    if (all.badge || sum.badge) changedBadge(userId, false);
    return true;
  };
  return locks ? locks.request(name, run).catch(() => false) : run();
}

export function officeRecordsWithBadge(userId: string): OfficeRecords & { badge?: OfficeBadgeChoice } {
  let saved = blank();
  if (id(userId) && typeof window !== 'undefined') {
    try { saved = load(window.localStorage, keyOf(userId)); } catch { /* 임시 기록만 표시 */ }
  }
  const q = queues.get(userId);
  return q ? reduceOfficeRecords(saved, q.batch) : saved;
}

export function readOfficeRecords(userId: string): OfficeRecords {
  const { since, counts, games } = officeRecordsWithBadge(userId);
  return { since, counts, games };
}

export function watchOfficeRecords(userId: string): () => void {
  if (!id(userId) || typeof window === 'undefined') return () => {};
  if (!watches.has(userId)) {
    const activity = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.userId === userId) addOfficeCount(userId, d.key, d.amount);
    };
    const match = (e: Event) => {
      const d = (e as CustomEvent<{ userId: string; match: unknown }>).detail;
      if (d?.userId !== userId || !isMatch(d.match)) return;
      const { id, game, practice, cooperative, outcome, peers } = d.match;
      const batch = queue(userId);
      if (batch.matches.some(m => m.id === id)) return;
      batch.matches.push({ id, game, practice, cooperative, outcome,
        peers: practice ? [] : peers.map(({ id, name, outcome }) => ({ id, name, outcome })) });
    };
    const save = () => flush(userId);
    const hidden = () => { if (document.hidden) save(); };
    window.addEventListener('baeside:activity', activity);
    window.addEventListener('baeside:match', match);
    window.addEventListener('pagehide', save);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', hidden);
    compact(keyOf(userId));
    watches.set(userId, { refs: 0, close() {
      window.removeEventListener('baeside:activity', activity);
      window.removeEventListener('baeside:match', match);
      window.removeEventListener('pagehide', save);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', hidden);
      save();
    } });
  }
  const watch = watches.get(userId)!;
  watch.refs++;
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    if (--watch.refs === 0) {
      watch.close();
      watches.delete(userId);
    }
  };
}
