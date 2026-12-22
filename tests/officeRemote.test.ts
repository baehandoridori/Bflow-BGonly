// 사무실 4차 B2: 남의 걷기 — 언제 알리고(OfficeMoveReporter), 받은 것으로 어떻게 걷게 하는지(OfficeRemote), 누구를 어떻게 그리는지.
// 보내는 쪽은 무대가 한 장마다 하는 것과 같은 차례로 걷고(stepOfficeWalker → update), 받는 쪽은 그것만 듣고 같은 자리에 서야 한다.
// 진짜 무대 둘을 이은 확인은 tests/officePeopleStage.test.ts 에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp } from '../src/shared/officeLayout.ts';
import { parseOfficeMove } from '../src/shared/officeLive.ts';
import type { OfficeLiveMove } from '../src/shared/officeLive.ts';
import { officeFurnitureSolids, officeSeats } from '../src/features/office/domain/officeFurniture.ts';
import { buildOfficeGrid, officeCellWalkable, officeHits, officeRoomAt } from '../src/features/office/domain/officeGrid.ts';
import type { OfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { createOfficeWalker, sendOfficeWalker, stepOfficeWalker } from '../src/features/office/domain/officeMove.ts';
import {
  OFFICE_REMOTE, OfficeMoveReporter, applyOfficeMove, createOfficeRemote, officeEntrySpot, officeRemoteAt, officeRemoteGoing, officeSeatsByOwner, officeShownAs,
  rerouteOfficeRemote, stepOfficeRemote,
} from '../src/features/office/domain/officeRemote.ts';
import type { OfficeRemote } from '../src/features/office/domain/officeRemote.ts';

/** The default office with a second room below it, through one door (5..6 on the line z = 11). */
const TWO_ROOMS: OfficeLayout = {
  ...DEFAULT_OFFICE_LAYOUT,
  rooms: [...DEFAULT_OFFICE_LAYOUT.rooms, { id: 'room-2', name: '회의실', rects: [{ x: 0, z: 11, w: 16, d: 6 }], floor: '#8a6f5a', wall: '#cfc8ba' }],
  wallItems: [...DEFAULT_OFFICE_LAYOUT.wallItems, { id: 'door-1', kind: 'door', side: 'N', line: 11, from: 5, to: 6, y0: 0, y1: 2.2 }],
};
const gridOf = (layout: OfficeLayout) => buildOfficeGrid(layout, officeFurnitureSolids(layout.props)), grid = gridOf(TWO_ROOMS), seats = officeSeats(TWO_ROOMS.props);
const still = (x: number, z: number, d: 'D' | 'U' | 'L' | 'R' = 'D'): OfficeLiveMove => ({ v: 1, x, z, k: 's', d });
const go = (x: number, z: number, ix: number, iz: number): OfficeLiveMove => ({ v: 1, x, z, k: 'g', i: [ix, iz] });
const to = (x: number, z: number, tx: number, tz: number): OfficeLiveMove => ({ v: 1, x, z, k: 'p', t: [tx, tz] });
const sat = (seat: string, x: number, z: number): OfficeLiveMove => ({ v: 1, x, z, k: 'c', d: 'U', p: seat });
const remoteAt = (at: OfficeLiveMove, first = at, map: OfficeGrid = grid) => { const remote = createOfficeRemote({ s: 'aaaaaaaa', u: 'u2' }, first); applyOfficeMove(remote, at, map, seats); return remote; };
const pass = (remote: OfficeRemote, seconds: number, dt = 1 / 60, map: OfficeGrid = grid) => { let busy = false; for (let left = seconds; left > 1e-9; left -= dt) busy = stepOfficeRemote(remote, map, Math.min(dt, left)); return busy; };
const apart = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** My side of the stage, frame by frame: the keys I hold, what I press, the chair I take, the door that carries me to another space. */
class Me {
  readonly walker = createOfficeWalker(TWO_ROOMS.spawn);
  readonly reporter = new OfficeMoveReporter();
  input = { x: 0, z: 0 };
  seat: string | null = null;
  now = 5000;
  constructor() { this.reporter.stand(this, this.now); }
  frame(dt = 1 / 60): OfficeLiveMove | null {
    if (this.seat === null) stepOfficeWalker(this.walker, grid, this.input, dt);
    this.now += dt * 1000;
    return this.reporter.update(this, this.now);
  }
  sit(id: string): void {
    const seat = seats.find((one) => one.id === id)!;
    Object.assign(this.walker, { x: seat.x, z: seat.z, dir: seat.face ?? this.walker.dir, path: [], goal: null, moving: false, walkT: 0 });
    this.seat = id;
  }
  stand(x: number, z: number): void { Object.assign(this.walker, { x, z }); this.seat = null; }
  walkTo(x: number, z: number): void { assert.ok(sendOfficeWalker(this.walker, grid, x, z)); }
}
type Act = [at: number, act: (me: Me) => void];
const keys = (x: number, z: number) => (me: Me) => { me.input = { x, z }; };
/** A minute in the office: keys, a wall walked into, places pressed (through the door), a chair taken and left, the terrace door (a jump). */
const MINUTE: Act[] = [
  [1, keys(1, 0)], [1.7, keys(1, -1)], [2.1, keys(0, -1)], [5, keys(0, 0)],
  [6, (me) => me.walkTo(7.5, 14.5)], [12, (me) => me.walkTo(2.5, 12.5)], [13, (me) => me.walkTo(10.5, 15.5)],
  [18, keys(-1, 0)], [20.3, keys(-1, -1)], [21, keys(0, -1)], [22, keys(1, -1)], [22.6, keys(0, 0)],
  [24, (me) => me.walkTo(6.5, 6.5)], [30, (me) => me.sit('p-14')], [36, (me) => me.stand(2.5, 7.5)], [37, keys(0, 1)], [37.5, keys(1, 1)], [39, keys(0, 0)],
  [41, (me) => { me.stand(3.5, 1.5); }], [42, keys(1, 0)], [44, keys(0, 0)], [45, (me) => me.walkTo(1.5, 8.5)], [51, keys(1, 0)], [56, keys(0, 0)],
];
/**
 * Plays the script on one side and hands what it tells to the other, `late` seconds after. `drop` is the message that never arrives. The
 * receiver draws at its own pace (a window behind another draws fifteen frames a second).
 */
function play(script: Act[], seconds: number, { late = 0, drop = -1, pace = 2, look }: { late?: number; drop?: number; pace?: number; look?: (at: number, me: Me, remote: OfficeRemote, told: number) => void } = {}) {
  const me = new Me(), remote = remoteAt(me.reporter.stand(me, me.now)), sent: Array<{ at: number; move: OfficeLiveMove }> = [];
  const post: Array<{ at: number; move: OfficeLiveMove }> = [];
  for (let tick = 0, next = 0; tick < seconds * 60; tick++) {
    const at = tick / 60;
    while (next < script.length && script[next][0] <= at + 1e-9) script[next++][1](me);
    const move = me.frame();
    if (move) {
      // what is told reads as it is told (the same rounding), so the line carries it whole
      assert.deepEqual(parseOfficeMove(JSON.parse(JSON.stringify(move))), move);
      if (sent.length !== drop) post.push({ at: at + late, move });
      sent.push({ at, move });
    }
    while (post.length && post[0].at <= at + 1e-9) applyOfficeMove(remote, post.shift()!.move, grid, seats);
    if (tick % pace === 0) stepOfficeRemote(remote, grid, pace / 60);
    look?.(at, me, remote, sent.length);
  }
  return { me, remote, sent };
}

test('a minute of walking, pressing, sitting and passing doors: the other side stands where I stand, whatever its own frame rate', () => {
  for (const pace of [1, 2, 4]) {
    let stood = 0, rests = 0, was = { x: 0, z: 0 };
    const { me, remote } = play(MINUTE, 60, { pace, look(at, mine, other) {
      const shown = officeRemoteAt(other);
      stood = apart(mine.walker, was) < 1e-9 ? stood + 1 : 0;
      was = { x: mine.walker.x, z: mine.walker.z };
      if (stood !== 30) return; // half a second after I stopped
      rests += 1;
      assert.ok(apart(shown, mine.walker) <= 0.05, `pace ${pace}, ${at.toFixed(1)}s: ${JSON.stringify(shown)} for ${mine.walker.x} ${mine.walker.z}`);
      assert.equal(other.seat, mine.seat);
    } });
    assert.ok(rests >= 8, `it stopped to look ${rests} times`);
    assert.deepEqual([remote.walker.dir, officeRemoteAt(remote).moving], [me.walker.dir, false]);
  }
});

test('whichever message is lost, the next one puts the other side right; one that comes 0.3 s late is made up for too', () => {
  const { sent } = play(MINUTE, 60);
  assert.ok(sent.length >= 15, String(sent.length));
  // (looked at while I walk: the other side may be two of its frames, 0.12, before or behind)
  for (let drop = 0; drop < sent.length - 1; drop++) {
    const right = sent[drop + 1].at + OFFICE_REMOTE.settle + 5 / 60;
    let checked = false;
    play(MINUTE, Math.min(60, right + 0.1), { drop, look(at, me, remote) {
      if (checked || at < right) return;
      checked = true;
      assert.ok(apart(officeRemoteAt(remote), me.walker) <= 0.13, `without message ${drop} (${JSON.stringify(sent[drop].move)}), at ${at.toFixed(2)}: ${apart(officeRemoteAt(remote), me.walker)}`);
    } });
    assert.ok(checked);
  }
  const late = play(MINUTE, 60, { late: 0.3 });
  assert.ok(apart(officeRemoteAt(late.remote), late.me.walker) <= 0.05);
});

test('standing is silent, so is walking into a wall; a minute of walking is 20 to 60 messages', () => {
  const me = new Me();
  let told = 0;
  for (let i = 0; i < 3600; i++) if (me.frame()) told += 1;
  assert.equal(told, 0, 'a minute standing');
  // up into the north wall: one message for setting off, none while pushing (a minute of it), one for letting go
  me.input = { x: 0, z: -1 };
  for (let i = 0; i < 180; i++) if (me.frame()) told += 1;
  assert.equal(told, 1);
  for (let i = 0; i < 3600; i++) if (me.frame()) told += 1;
  assert.equal(told, 1, 'a minute against the wall');
  me.input = { x: 0, z: 0 };
  for (let i = 0; i < 60; i++) if (me.frame()) told += 1;
  assert.equal(told, 2);
  // walking about for a minute, a new direction every second and a half
  const ways = [[1, 0], [0, 1], [-1, 0], [-1, -1], [1, -1], [1, 1], [0, -1]] as const;
  const { sent } = play(Array.from({ length: 40 }, (_, i): Act => [i * 1.5, keys(...ways[i % ways.length])]), 60);
  assert.ok(sent.length >= 20 && sent.length <= 60, String(sent.length));
});

test('what is told: the first look is silent; a new direction, place, seat or facing once; a jump; and a long walk once more after ten seconds', () => {
  const me = new Me(), told: string[] = [];
  const look = (frames = 1) => { for (let i = 0; i < frames; i++) { const move = me.frame(); if (move) told.push(move.k === 'g' ? `g ${move.i}` : move.k === 'p' ? `p ${move.t}` : move.k === 'c' ? `c ${move.p} ${move.d}` : `s ${move.d}`); } return told.splice(0); };
  assert.deepEqual(new OfficeMoveReporter().update(me, 0), null);
  me.input = { x: 1, z: 0 };
  assert.deepEqual(look(20), ['g 1,0']);
  me.input = { x: 0, z: 0 };
  assert.deepEqual(look(20), ['s R']);
  me.walkTo(3.5, 13.5);
  assert.deepEqual(look(1), ['p 3.5,13.5']);
  // pressed somewhere else on the way
  me.walkTo(9.5, 9.5);
  assert.deepEqual(look(600), ['p 9.5,9.5', `s ${me.walker.dir}`]);
  me.sit('p-17');
  assert.deepEqual(look(60), ['c p-17 U']);
  // a walking key held in the chair does nothing (one gets up first), so nothing is told
  me.input = { x: 1, z: 0 };
  assert.deepEqual(look(60), []);
  me.input = { x: 0, z: 0 };
  me.stand(9.5, 7.5); me.walker.dir = 'D';
  assert.deepEqual(look(60), ['s D']);
  // turned where I stand
  me.walker.dir = 'L';
  assert.deepEqual(look(60), ['s L']);
  // carried to another space with the same key held: the same direction, told again from the new place
  me.input = { x: -1, z: 0 };
  assert.deepEqual(look(5), ['g -1,0']);
  me.walker.x = 12; me.walker.z = 13;
  const move = me.frame();
  assert.ok(move && move.k === 'g' && Math.abs(move.x - 12) < 0.1 && move.z === 13, JSON.stringify(move));
  me.input = { x: 0, z: 0 }; look(5);
  // a walk longer than ten seconds says once that it is still going (the other side stops a silent walker after twelve)
  const long = buildOfficeGrid({ ...TWO_ROOMS, rooms: [{ id: 'hall', name: '복도', rects: [{ x: 0, z: 0, w: 64, d: 4 }], floor: '#8a6f5a', wall: '#cfc8ba' }], wallItems: [], props: [] });
  const walker = createOfficeWalker({ x: 1, z: 2, dir: 'R' }), reporter = new OfficeMoveReporter(), at: number[] = [];
  reporter.stand({ walker, seat: null }, 0);
  for (let i = 1; i <= 15 * 60; i++) { stepOfficeWalker(walker, long, { x: 1, z: 0 }, 1 / 60); if (reporter.update({ walker, input: { x: 1, z: 0 }, seat: null }, i * 1000 / 60)) at.push(Math.round(i / 60)); }
  assert.deepEqual(at, [0, 10]);
});

test('1인칭의 기울어진 이동은 기존 8방향 규격으로만 전송하고 오차가 커질 때만 보정한다', () => {
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  const reporter = new OfficeMoveReporter(), walker = createOfficeWalker({ x: 2, z: 3, dir: 'R' });
  const input = { x: 1, z: .35, relative: true } as const;
  const start = reporter.stand({ walker, seat: null }, 0), remote = remoteAt(start, start, grid);
  const sent: number[] = [];
  for (let n = 1; n <= 120; n++) {
    stepOfficeWalker(walker, grid, input, 1 / 60);
    const move = reporter.update({ walker, input, seat: null }, n * 1000 / 60);
    if (move) {
      assert.deepEqual(parseOfficeMove(move), move);
      assert.ok(move.k === 'g');
      assert.deepEqual(move.i, [1, 0]);
      sent.push(n);
      applyOfficeMove(remote, move, grid, seats);
    }
    stepOfficeRemote(remote, grid, 1 / 60);
    assert.ok(apart(officeRemoteAt(remote), walker) < OFFICE_REMOTE.jump);
  }
  assert.ok(sent.length >= 2 && sent.length <= 4);
  const stop = reporter.update({ walker, input: { x: 0, z: 0, relative: true }, seat: null }, 2010);
  assert.ok(stop?.k === 's');
  applyOfficeMove(remote, stop, grid, seats);
  pass(remote, .3, 1 / 60, grid);
  assert.ok(apart(officeRemoteAt(remote), walker) < .01);
});

test('1인칭 도중 8방향 경계의 작은 흔들림에는 방향 소식을 반복하지 않는다', () => {
  const reporter = new OfficeMoveReporter(), walker = createOfficeWalker(TWO_ROOMS.spawn);
  reporter.stand({ walker, seat: null }, 0);
  const report = (x: number, time: number) => reporter.update({ walker, input: { x, z: -1, relative: true }, seat: null }, time);
  assert.deepEqual(report(.05, 1), go(walker.x, walker.z, 0, -1));
  for (let n = 2; n < 30; n++) assert.equal(report(n % 2 ? .42 : .41, n * 20), null);
  assert.deepEqual(report(.9, 650), go(walker.x, walker.z, 1, -1));
  assert.deepEqual(report(-.9, 700), go(walker.x, walker.z, -1, -1));
});

test('1인칭에서 같은 방향으로 벽을 따라 걷거나 벽에 막히면 추가로 보내지 않는다', () => {
  const reporter = new OfficeMoveReporter(), walker = createOfficeWalker({ x: 4, z: .5, dir: 'U' });
  const input = { x: 1, z: -1, relative: true } as const, grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  reporter.stand({ walker, seat: null }, 0);
  for (let n = 1; n <= 60; n++) {
    stepOfficeWalker(walker, grid, input, 1 / 60);
    const move = reporter.update({ walker, input, seat: null }, n * 1000 / 60);
    if (n === 1) assert.equal(move?.k, 'g');
    else assert.equal(move, null);
  }
  assert.ok(walker.x > 6 && walker.z < .5);
});

test('where I stand, asked for: always standing or sitting, never walking — and the walk that goes on after it is told again', () => {
  const me = new Me();
  me.input = { x: 1, z: 0 };
  for (let i = 0; i < 10; i++) me.frame();
  const asked = me.reporter.stand(me, me.now);
  assert.deepEqual([asked.k, asked.x, asked.z], ['s', Math.round(me.walker.x * 100) / 100, 8.5]);
  assert.equal(me.frame()?.k, 'g', 'the window was hidden and is back, the key still held');
  me.input = { x: 0, z: 0 }; me.frame();
  me.sit('p-14');
  assert.deepEqual(me.reporter.stand(me, me.now), { v: 1, x: 2.99, z: 6.5, k: 'c', d: 'U', p: 'p-14', ...seatSpot('p-14') });
  assert.equal(me.frame(), null);
});
const seatSpot = (id: string) => { const seat = seats.find((one) => one.id === id)!; return { x: Math.round(seat.x * 100) / 100, z: Math.round(seat.z * 100) / 100 }; };

test('a correction is made up for in 0.2 s; further than a cell and a half it is a jump', () => {
  const remote = remoteAt(still(7.5, 8.5));
  applyOfficeMove(remote, still(8.5, 8.5, 'R'), grid, seats);
  assert.deepEqual([officeRemoteAt(remote).x, officeRemoteAt(remote).dir], [7.5, 'R'], 'not moved yet');
  assert.equal(stepOfficeRemote(remote, grid, 0.05), true, 'still on its way: the stage has to stay awake');
  const half = officeRemoteAt(remote);
  assert.ok(half.x > 7.7 && half.x < 7.8 && half.moving && half.walkT === 0.05, JSON.stringify(half));
  assert.equal(pass(remote, 0.16), false);
  assert.deepEqual(officeRemoteAt(remote), { x: 8.5, z: 8.5, dir: 'R', moving: false, walkT: 0 });
  applyOfficeMove(remote, still(8.5 - OFFICE_REMOTE.jump - 0.01, 8.5), grid, seats);
  assert.equal(officeRemoteAt(remote).x, 8.5 - OFFICE_REMOTE.jump - 0.01, 'there at once');
  // a new direction on the way keeps the walking picture going
  applyOfficeMove(remote, go(7, 8.5, 1, 0), grid, seats);
  pass(remote, 0.4);
  const walked = officeRemoteAt(remote).walkT;
  applyOfficeMove(remote, go(officeRemoteAt(remote).x, 8.5, 1, 1), grid, seats);
  assert.ok(walked > 0.3 && officeRemoteAt(remote).walkT === walked);
});

test('twelve seconds without a word: a walker stops where it is; a minute-long sitter stays seated', () => {
  assert.equal(OFFICE_REMOTE.silence, 12);
  assert.ok(OFFICE_REMOTE.again + 1500 < OFFICE_REMOTE.silence * 1000, 'a walk still going on is told again before that');
  const remote = remoteAt(go(1.5, 12.5, 0, 0));
  assert.equal(officeRemoteGoing(remote), false, 'no direction is standing');
  // pushing against the wall, so that it would go on for ever
  applyOfficeMove(remote, go(1.5, 12.5, -1, 0), grid, seats);
  assert.equal(pass(remote, OFFICE_REMOTE.silence - 0.1), true);
  assert.equal(pass(remote, 0.2), false);
  assert.deepEqual([officeRemoteAt(remote).moving, officeRemoteAt(remote).x < 0.5], [false, true]);
  // any word from them and it starts anew
  applyOfficeMove(remote, go(1.5, 12.5, -1, 0), grid, seats);
  assert.equal(pass(remote, 5), true);
  const sitter = remoteAt(sat('p-14', ...Object.values(seatSpot('p-14')) as [number, number]));
  assert.equal(pass(sitter, 60), false);
  assert.equal(sitter.seat, 'p-14');
});

test('a chair my layout does not have: they stand where they said; the chair comes, they sit; it goes, they stand', () => {
  const remote = remoteAt(sat('p-99', 9.5, 8.5));
  assert.deepEqual([remote.seat, officeRemoteAt(remote).x, officeRemoteAt(remote).z, officeRemoteAt(remote).dir], [null, 9.5, 8.5, 'U']);
  const chair: OfficeProp = { id: 'p-99', kind: 'chair', x: 9, z: 8, rot: 0 }, more = officeSeats([...TWO_ROOMS.props, chair]), spot = more.find((one) => one.id === 'p-99')!;
  rerouteOfficeRemote(remote, grid, more);
  assert.deepEqual([remote.seat, remote.walker.x, remote.walker.z, remote.walker.dir], ['p-99', spot.x, spot.z, spot.face]);
  // moved with the person on it
  const moved = officeSeats([{ ...chair, x: 11, z: 9, rot: 1 }]);
  rerouteOfficeRemote(remote, grid, moved);
  assert.deepEqual([remote.walker.x, remote.walker.z, remote.walker.dir, remote.told.k === 'c' && remote.told.d], [moved[0].x, moved[0].z, 'L', 'U'], 'and looks the way the chair does');
  rerouteOfficeRemote(remote, grid, seats);
  assert.deepEqual([remote.seat, remote.walker.x, remote.walker.z], [null, 9.5, 8.5]);
});

test('the layout changes under a walker: the way is looked for again; the place is taken — it stops, on this side of the wall', () => {
  const block = (...cells: Array<[number, number]>): OfficeGrid => gridOf({ ...TWO_ROOMS, props: [...TWO_ROOMS.props, ...cells.map(([x, z], n): OfficeProp => ({ id: `new-${n}`, kind: 'plant', x, z, rot: 0 }))] });
  const remote = remoteAt(to(1.5, 8.5, 12.5, 9.5));
  pass(remote, 0.5);
  const wall = block([6, 8], [6, 9]);
  rerouteOfficeRemote(remote, wall, seats);
  for (let i = 0; i < 60 * 8; i++) { stepOfficeRemote(remote, wall, 1 / 60); assert.equal(officeHits(wall, remote.walker.x, remote.walker.z), false, 'never through the new plants'); }
  assert.deepEqual([remote.walker.x, remote.walker.z], [12.5, 9.5]);
  applyOfficeMove(remote, to(1.5, 8.5, 12.5, 9.5), grid, seats);
  pass(remote, 0.5);
  const taken = block([12, 9]);
  rerouteOfficeRemote(remote, taken, seats);
  const here = { x: remote.walker.x, z: remote.walker.z };
  assert.deepEqual([officeRemoteGoing(remote), officeRemoteAt(remote).moving], [false, false]);
  pass(remote, 1, 1 / 60, taken);
  assert.deepEqual({ x: remote.walker.x, z: remote.walker.z }, here);
});

test('layouts that differ: no way here — straight there; a place taken here is walked to all the same, not the cell beside it', () => {
  // a room of its own, with no door (the sender's layout has one)
  const shut = gridOf({ ...TWO_ROOMS, wallItems: DEFAULT_OFFICE_LAYOUT.wallItems });
  const remote = remoteAt(to(7.5, 8.5, 7.5, 13.5), undefined, shut);
  pass(remote, 3, 1 / 60, shut);
  assert.deepEqual([remote.walker.x, remote.walker.z], [7.5, 13.5]);
  // the cell I was told about holds a plant here; the nearest free one is in the other room
  const plants = gridOf({ ...TWO_ROOMS, props: [...TWO_ROOMS.props, ...[[8, 10], [7, 10], [9, 10], [8, 9], [7, 9], [9, 9]].map(([x, z], n): OfficeProp => ({ id: `new-${n}`, kind: 'plant', x, z, rot: 0 }))] });
  assert.equal(officeHits(plants, 8.5, 10.5), true);
  for (const dt of [1 / 60, 1 / 30, 0.1, 0.07]) {
    const other = remoteAt(to(12.5, 8.5, 8.5, 10.5), undefined, plants);
    pass(other, 2, dt, plants);
    assert.deepEqual([other.walker.x, other.walker.z, officeRemoteAt(other).moving], [8.5, 10.5, false], `frames of ${dt}`);
  }
});

test('a place told to two decimals can lie a hair inside a piece of furniture: the walker is neither caught nor thrown out there', () => {
  // along every side of everything solid in an office as it was saved, as close as one can stand, rounded
  const { layout } = JSON.parse(readFileSync(new URL('./fixtures/office/layout-desks-2026-12-11.json', import.meta.url), 'utf8')) as { layout: OfficeLayout }, grid = gridOf(layout);
  let tried = 0;
  const edge = (v: number) => Math.round(v * 100) / 100 + 0;
  for (const s of grid.solids) for (const [x, z, ix, iz] of [[s.x1 + 0.27, (s.z0 + s.z1) / 2, 0, 1], [s.x0 - 0.27, (s.z0 + s.z1) / 2, 0, 1], [(s.x0 + s.x1) / 2, s.z1 + 0.27, 1, 0], [(s.x0 + s.x1) / 2, s.z0 - 0.27, 1, 0]]) {
    if (!officeHits(grid, edge(x), edge(z)) || officeHits(grid, x + (ix ? 0 : Math.sign(x - s.x0) * 0.01), z + (iz ? 0 : Math.sign(z - s.z0) * 0.01))) continue;
    for (const way of [1, -1]) {
      const free = createOfficeWalker({ x: x + (ix ? 0 : Math.sign(x - s.x0) * 0.004), z: z + (iz ? 0 : Math.sign(z - s.z0) * 0.004), dir: 'D' });
      for (let i = 0; i < 6; i++) stepOfficeWalker(free, grid, { x: ix * way, z: iz * way }, 1 / 60);
      const remote = remoteAt(go(edge(x), edge(z), ix * way, iz * way), still(edge(x), edge(z)), grid);
      stepOfficeRemote(remote, grid, 0.1);
      tried += 1;
      assert.ok(apart(remote.walker, free) < 0.01, `${edge(x)} ${edge(z)}: ${remote.walker.x} ${remote.walker.z}, not ${free.x} ${free.z}`);
    }
  }
  assert.ok(tried > 10, `${tried} such places`);
});

// ─── who is shown, and where they come in ───

test('who is shown how: looking at the office — walking about; only the app on — in their own chair, if they have one and it is free; else not at all', () => {
  const here = new Set(['a']), online = new Set(['a', 'b', 'c']);
  assert.equal(officeShownAs('a', here, online, 'p-1'), 'walk');
  assert.equal(officeShownAs('b', here, online, 'p-2'), 'seat');
  assert.equal(officeShownAs('c', here, online, null), 'none', 'no chair of their own');
  assert.equal(officeShownAs('d', here, online, 'p-4'), 'none', 'the app is off');
  assert.equal(officeShownAs('b', here, online, 'p-2', new Set(['p-2'])), 'none', 'somebody came and sat there');
  assert.equal(officeShownAs('a', here, online, 'p-1', new Set(['p-1'])), 'walk');
});

test('whose chair: the first chair in the layout with their name on it, and only chairs (the rule of whose desk it is, officeDeskTop.ts)', () => {
  const owned = (id: string, owner: string): OfficeProp => ({ ...TWO_ROOMS.props.find((prop) => prop.id === id)!, seat: { owner } });
  const armchair: OfficeProp = { id: 'p-90', kind: 'armchair', x: 10, z: 9, rot: 0, seat: { owner: 'u2' } };
  const props = [owned('p-6', 'u2'), armchair, owned('p-15', 'u2'), owned('p-12', 'u2'), owned('p-13', 'u3')], own = officeSeatsByOwner(props, officeSeats(props));
  assert.deepEqual([...own].map(([user, seat]) => [user, seat.id]), [['u2', 'p-15'], ['u3', 'p-13']]);
});

test('coming in: everybody gets a cell of their own near the start, the same on every PC, and the start itself stays free', () => {
  const spawn = TWO_ROOMS.spawn, people = ['id-9', 'id-2', 'id-5', 'id-1', 'id-7', 'id-3'];
  const spots = people.map((me) => officeEntrySpot(grid, spawn, people, me));
  assert.equal(new Set([...spots, spawn].map(({ x, z }) => `${x} ${z}`)).size, people.length + 1);
  for (const spot of spots) {
    assert.ok(Math.max(Math.abs(Math.floor(spot.x) - 7), Math.abs(Math.floor(spot.z) - 8)) <= OFFICE_REMOTE.entry, JSON.stringify(spot));
    assert.ok(officeCellWalkable(grid, Math.floor(spot.x), Math.floor(spot.z)));
    assert.equal(spot.dir, spawn.dir);
    assert.equal(officeRoomAt(grid, Math.floor(spot.x), Math.floor(spot.z)), 0, 'in the room one starts in');
  }
  // the order the names arrive in does not matter, nor whether I am among them, nor a name that comes twice
  assert.deepEqual(officeEntrySpot(grid, spawn, [...people].reverse(), 'id-5'), spots[2]);
  assert.deepEqual(officeEntrySpot(grid, spawn, people.filter((id) => id !== 'id-5').flatMap((id) => [id, id]), 'id-5'), spots[2]);
  // right by a door: nobody is put on its other side
  for (const me of people) {
    const { x, z } = officeEntrySpot(grid, { x: 5.5, z: 10.5, dir: 'U' }, people, me);
    assert.equal(officeRoomAt(grid, Math.floor(x), Math.floor(z)), 0, `${x} ${z}`);
  }
  // not enough room: the start
  const tiny: OfficeLayout = { ...TWO_ROOMS, rooms: [{ id: 'room-1', name: '벽장', rects: [{ x: 0, z: 0, w: 2, d: 2 }], floor: '#8a6f5a', wall: '#cfc8ba' }], wallItems: [], props: [], spawn: { x: 0.5, z: 0.5, dir: 'L' } };
  const few = people.slice().sort().map((me) => officeEntrySpot(gridOf(tiny), tiny.spawn, people, me));
  assert.equal(new Set(few.slice(0, 3).map(({ x, z }) => `${x} ${z}`)).size, 3);
  assert.deepEqual(few.slice(3), [tiny.spawn, tiny.spawn, tiny.spawn]);
});
