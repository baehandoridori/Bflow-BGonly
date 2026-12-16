import assert from 'node:assert/strict';
import test from 'node:test';
import type { MatchRecord } from '../src/features/office/club/matchRecords.ts';
import {
  addOfficeCount, readOfficeRecords, reduceOfficeRecords, watchOfficeRecords,
} from '../src/features/office/domain/officeRecords.ts';

const win: MatchRecord = {
  id: 'room:1', game: 'chess', practice: false, outcome: 'win', cooperative: false,
  peers: [{ id: 'c', name: '동료', outcome: 'win' }],
};

class Memory {
  data = new Map<string, string>();
  writes = 0;
  full = false;
  cannotRemove = false;
  get length() { return this.data.size; }
  key(i: number) { return [...this.data.keys()][i] ?? null; }
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, s: string) {
    if (this.full) throw new Error('quota');
    this.writes++;
    this.data.set(k, s);
  }
  removeItem(k: string) {
    if (this.cannotRemove) throw new Error('interrupted');
    this.data.delete(k);
  }
}

function trial(t: test.TestContext, locks?: { request: (name: string, run: () => void) => Promise<void> }) {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const store = new Memory();
  const host = Object.assign(new EventTarget(), { localStorage: store, navigator: { locks } });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: host });
  t.after(() => {
    if (saved) Object.defineProperty(globalThis, 'window', saved);
    else Reflect.deleteProperty(globalThis, 'window');
  });
  return {
    store,
    count: (userId: string, key: string, amount = 1) => host.dispatchEvent(new CustomEvent('baeside:activity', { detail: { userId, key, amount } })),
    game: (userId: string, match: unknown) => host.dispatchEvent(new CustomEvent('baeside:match', { detail: { userId, match } })),
    flush: () => host.dispatchEvent(new Event('pagehide')),
  };
}

test('통계는 계정별로 한 번만 듣고, 저장 대기 중에도 소수점 운동·플레이 시간을 포함한다', t => {
  const { count, store, flush } = trial(t);
  const stop = watchOfficeRecords('a'), again = watchOfficeRecords('a'), other = watchOfficeRecords('b');
  count('x', 'fart');
  count('b', 'smoke', 3);
  for (let i = 0; i < 100; i++) count('a', 'fart');
  count('a', 'runSec', 0.25);
  count('a', 'runSec', 0.5);
  count('a', 'liftSec', 0.125);
  addOfficeCount('a', 'playSec', 60.5);
  const a = readOfficeRecords('a');
  assert.deepEqual(a.counts, { fart: 100, runSec: .75, liftSec: .125, playSec: 60.5 });
  assert.ok(a.since > 0);
  assert.equal(readOfficeRecords('x').since, 0);
  assert.deepEqual(readOfficeRecords('b').counts, { smoke: 3 });
  stop(); stop();
  assert.equal(store.writes, 0);
  flush();
  assert.equal(store.length, 2);
  const writes = store.writes;
  flush();
  assert.equal(store.writes, writes);
  assert.deepEqual(readOfficeRecords('a'), a);
  count('a', 'newAction');
  again(); other();
  count('a', 'fart');
  assert.deepEqual(readOfficeRecords('a').counts, { ...a.counts, newAction: 1 });
  assert.equal(readOfficeRecords('a').since, a.since);
});

test('변경이 있을 때만 5초 뒤 모아서 쓰고, 추가 입력이 있어도 저장 시점을 계속 늦추지 않는다', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { store, count } = trial(t);
  const stop = watchOfficeRecords('timer');
  try {
    t.mock.timers.tick(5000);
    assert.equal(store.writes, 0);
    count('timer', 'note');
    t.mock.timers.tick(4900);
    count('timer', 'graffiti');
    assert.equal(store.writes, 0);
    t.mock.timers.tick(100);
    assert.equal(store.length, 1);
    const saved = JSON.parse(store.getItem(store.key(0)!)!);
    assert.deepEqual(saved.counts, { note: 1, graffiti: 1 });
    const writes = store.writes;
    t.mock.timers.tick(60_000);
    assert.equal(store.writes, writes);
  } finally { stop(); }
});

test('연습·실전·협동·상대별 전적을 분리하고 중복 결과와 재접속은 한 번만 센다', t => {
  const { game, flush, store } = trial(t);
  const stop = watchOfficeRecords('games');
  game('games', { ...win, secret: '비공개', peers: [...win.peers, ...win.peers] });
  game('games', win);
  flush();
  game('games', win);
  game('games', { ...win, id: 'room:2', practice: true, outcome: 'loss' });
  game('games', { ...win, id: 'room:3', outcome: 'draw', peers: [{ id: 'c', name: '새 이름', outcome: 'draw' }] });
  game('games', { ...win, id: 'room:4', cooperative: true, game: 'gang', peers: [...win.peers, { id: 'd', name: '동료 2', outcome: 'loss' }] });
  const data = readOfficeRecords('games').games;
  assert.deepEqual(data.chess.real, { win: 1, loss: 0, draw: 1 });
  assert.deepEqual(data.chess.practice, { win: 0, loss: 1, draw: 0 });
  assert.deepEqual(data.chess.peers, { c: { name: '새 이름', win: 1, loss: 0, draw: 1 } });
  assert.equal(data.gang.cooperative, true);
  assert.equal(data.gang.real.win, 1);
  assert.equal(data.gang.peers.d.loss, 1);
  stop();
  assert.deepEqual(readOfficeRecords('games').games, data);
  assert.ok(![...store.data.values()].join('').includes('비공개'));
});

test('두 창이 잠금을 기다리다 종료해도 원본을 잃지 않고 저장 도중 중단된 묶음은 중복 반영하지 않는다', t => {
  const work: (() => void)[] = [];
  const { game, count, flush, store } = trial(t, { request: async (_, run) => { work.push(run); } });
  const stop = watchOfficeRecords('tabs');
  count('tabs', 'alarm');
  game('tabs', win);
  flush();
  count('tabs', 'alarm', 2);
  game('tabs', win);
  stop();
  assert.equal(store.length, 2);
  const data = readOfficeRecords('tabs');
  assert.equal(data.counts.alarm, 3);
  assert.equal(data.games.chess.real.win, 1);
  store.cannotRemove = true;
  work.shift()!();
  assert.equal(store.length, 3);
  assert.deepEqual(readOfficeRecords('tabs'), data);
  store.cannotRemove = false;
  work.forEach(run => run());
  assert.equal(store.length, 1);
  assert.deepEqual(readOfficeRecords('tabs'), data);
});

test('잘못된 활동·경기는 버리고 저장 공간이 부족하면 메모리에 보존했다가 재시도한다', t => {
  const { count, game, store, flush } = trial(t);
  const stop = watchOfficeRecords('quota');
  for (const k of ['__proto__', 'constructor', 'toString', '']) count('quota', k);
  for (const n of [-1, 0, NaN, Infinity, .3]) count('quota', 'throw', n);
  game('quota', { ...win, outcome: 'unknown' });
  game('quota', { ...win, game: '__proto__' });
  game('quota', { ...win, peers: [{ id: 'constructor', name: '무효', outcome: 'win' }] });
  assert.equal(readOfficeRecords('quota').since, 0);
  count('quota', 'throw');
  store.full = true;
  flush();
  assert.equal(store.length, 0);
  assert.equal(readOfficeRecords('quota').counts.throw, 1);
  store.full = false;
  stop();
  assert.equal(store.length, 1);
  assert.equal(readOfficeRecords('quota').counts.throw, 1);
});

test('다른 버전의 기록을 새 기록으로 덮어쓰지 않는다', t => {
  const { count, store, flush } = trial(t);
  const stop = watchOfficeRecords('later');
  count('later', 'chair');
  flush();
  const key = store.key(0)!;
  const previous = store.getItem(key)!;
  store.setItem(key, '{"v":2}');
  count('later', 'chair');
  stop();
  assert.equal(store.getItem(key), '{"v":2}');
  store.setItem(key, previous);
  watchOfficeRecords('later')();
  assert.equal(readOfficeRecords('later').counts.chair, 2);
});

test('한 사람의 여섯 종목·동료 19명·최근 경기 번호까지 포함한 저장 크기를 잰다', t => {
  const games = ['gomoku', 'othello', 'chess', 'freeze', 'gang', 'regicide'];
  const keys = ['playSec', 'fart', 'smoke', 'throw', 'thrown', 'out', 'chair', 'alarm', 'runSec', 'liftSec', 'graffiti', 'note'];
  const peer = (n: number) => '48a71c3a-bf63-4a57-ad9c-' + String(n).padStart(12, '0');
  let data: Parameters<typeof reduceOfficeRecords>[0] = { v: 1, counts: {}, games: {}, since: 0, recent: [], applied: [] };
  for (let i = 0; i < 600; i++) {
    const game = games[i % 6];
    const id = peer(Math.floor(i / 6) % 19);
    const before = data;
    data = reduceOfficeRecords(before, { since: 1760000000000 + i, counts: Object.fromEntries(keys.map(k => [k, 1])), matches: [{
      ...win, id: id + ':1234567890:' + (1760000000000 + i), game, cooperative: game === 'gang' || game === 'regicide',
      peers: [{ id, name: '김동료', outcome: 'win' }],
    }] });
    assert.equal(before.counts.fart ?? 0, i);
    if (i === 1) assert.equal(before.games.othello, undefined);
  }
  assert.equal(Object.keys(data.games).length, 6);
  assert.ok(Object.values(data.games).every(g => Object.keys(g.peers).length === 19));
  assert.equal(data.recent.length, 256);
  const bytes = Buffer.byteLength(JSON.stringify(data));
  t.diagnostic('20인 / 6종목 / 600판, 개인 누계 JSON ' + bytes + ' UTF-8 bytes, 20인 환산 ' + bytes * 20 + ' bytes');
  assert.ok(bytes < 40 * 1024);
});
