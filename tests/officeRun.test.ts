// 사무실 v1.160.0: 달리기(Shift) — 빠르기와 걷는 그림, 한 장이 길어도 벽을 뚫지 않는 것, 남에게 알리고 받는 것, 무대의 키.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout } from '../src/shared/officeLayout.ts';
import { parseOfficeMove } from '../src/shared/officeLive.ts';
import type { OfficeLiveMove } from '../src/shared/officeLive.ts';
import { OFFICE_BODY_RADIUS, buildOfficeGrid, officeRoomAt } from '../src/features/office/domain/officeGrid.ts';
import type { OfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { OFFICE_RUN_SPEED, OFFICE_WALK_SPEED, createOfficeWalker, officeWalkerBusy, officeWalkerFrame, sendOfficeWalker, walkOffice } from '../src/features/office/domain/officeMove.ts';
import type { OfficeWalker } from '../src/features/office/domain/officeMove.ts';
import { OfficeMoveReporter, applyOfficeMove, createOfficeRemote, officeRemoteAt, stepOfficeRemote } from '../src/features/office/domain/officeRemote.ts';

const none = { x: 0, z: 0 }, right = { x: 1, z: 0 };
const room = (id: string, x: number, z: number, w: number, d: number, more: object = {}) => ({ id, name: id, rects: [{ x, z, w, d }], floor: '#8a6f5a', wall: '#cfc8ba', ...more });
const map = (rooms: OfficeLayout['rooms'], solids: Parameters<typeof buildOfficeGrid>[1] = []): OfficeGrid => buildOfficeGrid({ rooms, wallItems: [] }, solids);
/** One long corridor: nothing in the way. */
const HALL = map([room('hall', 0, 0, 120, 4)]);
const at = (x: number, z: number, run = true): OfficeWalker => ({ ...createOfficeWalker({ x, z, dir: 'D' }), speed: run ? OFFICE_RUN_SPEED : OFFICE_WALK_SPEED });
const pass = (walker: OfficeWalker, grid: OfficeGrid, input: { x: number; z: number }, seconds: number, dt: number) => { for (let left = seconds; left > 1e-9; left -= dt) walkOffice(walker, grid, input, dt); };
const near = (actual: number, expected: number, slack: number, what = '') => assert.ok(Math.abs(actual - expected) <= slack, `${what} ${actual} vs ${expected}`);

test('running is 6.3 cells a second, the same at any frame rate; the feet keep up; letting go in between goes on without a jump', () => {
  assert.equal(OFFICE_RUN_SPEED, 6.3);
  for (const dt of [1 / 144, 1 / 60, 1 / 15, 0.1]) {
    const walker = at(1, 2);
    pass(walker, HALL, right, 2, dt);
    near(walker.x, 1 + 2 * OFFICE_RUN_SPEED, OFFICE_RUN_SPEED * dt + 1e-6, `dt ${dt}`);
  }
  // the walk cycle goes round 6.3 / 3.6 times as fast
  const walked = at(1, 2, false), ran = at(1, 2);
  pass(walked, HALL, right, 1, 1 / 60); pass(ran, HALL, right, 1, 1 / 60);
  near(ran.walkT / walked.walkT, OFFICE_RUN_SPEED / OFFICE_WALK_SPEED, 1e-6);
  // the speed changes on the way: the same picture goes on from where it was
  const { x } = ran, frame = officeWalkerFrame(ran);
  ran.speed = OFFICE_WALK_SPEED;
  assert.equal(officeWalkerFrame(ran), frame);
  walkOffice(ran, HALL, right, 1 / 60);
  near(ran.x - x, OFFICE_WALK_SPEED / 60, 1e-9);
});

test('a place pressed on the floor is run to, and reached exactly, whatever the frame', () => {
  for (const dt of [1 / 60, 1 / 15, 0.1]) {
    const walker = at(1.5, 2.5);
    assert.ok(sendOfficeWalker(walker, HALL, 20.5, 1.5));
    let seconds = 0;
    while (officeWalkerBusy(walker) && seconds < 20) { walkOffice(walker, HALL, none, dt); seconds += dt; }
    assert.deepEqual([walker.x, walker.z, walker.moving, walker.walkT], [20.5, 1.5, false, 0]);
    assert.ok(seconds > 19 / OFFICE_RUN_SPEED - 0.1 && seconds < 19.5 / OFFICE_RUN_SPEED + 0.6, `${seconds}`);
  }
});

test('a long frame (fifteen a second, or a hitch) never carries a runner through a thin wall, a thin fence, or out of a closed place', () => {
  // two rooms side by side with no door between them, and a fence a tenth of a cell thick in a room of its own
  const wall = map([room('in', 0, 0, 6, 4), room('next', 6, 0, 6, 4)]);
  const fence = map([room('yard', 0, 0, 12, 4)], [{ x0: 6, z0: 0, x1: 6.1, z1: 4 }]);
  const cell = map([room('cell', 4, 4, 3, 3), room('out', 0, 8, 12, 4, { kind: 'terrace' })]);
  for (const dt of [1 / 15, 0.1]) {
    for (let from = 1; from < 2; from += 0.07) {
      const a = at(from, 2), b = at(from, 2), c = at(4 + from / 1.5, 5.5);
      pass(a, wall, right, 2, dt);
      assert.equal(officeRoomAt(wall, Math.floor(a.x), 2), 0, `through the wall from ${from} (dt ${dt}): ${a.x}`);
      near(a.x, 6 - OFFICE_BODY_RADIUS, 0.12, 'and it stands at the wall:');
      pass(b, fence, right, 2, dt);
      assert.ok(b.x <= 6 - OFFICE_BODY_RADIUS + 1e-9, `through the fence from ${from} (dt ${dt}): ${b.x}`);
      for (const way of [{ x: 1, z: 1 }, { x: -1, z: 1 }, { x: 0, z: 1 }, { x: -1, z: -1 }]) {
        pass(c, cell, way, 1, dt);
        assert.ok(c.x > 4 && c.x < 7 && c.z > 4 && c.z < 7, `out of the closed room (dt ${dt}): ${c.x} ${c.z}`);
      }
    }
  }
});

test('told to the others: r while running only; a new word when Shift goes down or up, and no more words than walking the same way', () => {
  const told = (dt: number, speeds: ReadonlyArray<[from: number, run: boolean]>, seconds = 6): OfficeLiveMove[] => {
    const walker = at(1, 2, false), reporter = new OfficeMoveReporter(), sent: OfficeLiveMove[] = [];
    reporter.stand({ walker, seat: null }, 0);
    for (let t = 0; t < seconds; t += dt) {
      walker.speed = speeds.findLast(([from]) => from <= t)![1] ? OFFICE_RUN_SPEED : OFFICE_WALK_SPEED;
      const input = t < seconds - 1 ? right : none;
      walkOffice(walker, HALL, input, dt);
      const move = reporter.update({ walker, input, seat: null }, t * 1000);
      if (move) sent.push(move);
    }
    return sent;
  };
  for (const dt of [1 / 60, 0.1]) {
    assert.deepEqual(told(dt, [[0, false]]).map((move) => [move.k, 'r' in move]), [['g', false], ['s', false]], `walking (dt ${dt})`);
    assert.deepEqual(told(dt, [[0, true]]).map((move) => [move.k, 'r' in move]), [['g', true], ['s', false]], `running (dt ${dt})`);
    assert.deepEqual(told(dt, [[0, false], [2, true], [4, false]]).map((move) => [move.k, 'r' in move]), [['g', false], ['g', true], ['g', false], ['s', false]]);
  }
  // Shift alone, standing: nothing to tell
  const walker = at(1, 2), reporter = new OfficeMoveReporter();
  reporter.stand({ walker, seat: null }, 0);
  assert.equal(reporter.update({ walker, input: none, seat: null }, 16), null);
  // what is read: 1 and nothing else; a move with another r is the same move without it
  const run: OfficeLiveMove = { v: 1, x: 1, z: 2, k: 'g', i: [1, 0], r: 1 }, send: OfficeLiveMove = { v: 1, x: 1, z: 2, k: 'p', t: [3.5, 2.5], r: 1 };
  for (const move of [run, send]) {
    assert.deepEqual(parseOfficeMove({ ...move, s: 'aaaaaaaa' }), move);
    const { r: _, ...walk } = move;
    for (const r of [0, 2, true, '1', null]) assert.deepEqual(parseOfficeMove({ ...move, r }), walk);
  }
  assert.deepEqual(parseOfficeMove({ v: 1, x: 1, z: 2, k: 's', d: 'D', r: 1 }), { v: 1, x: 1, z: 2, k: 's', d: 'D' });
});

test('the other side runs too: the same place in between and at the end; one that does not know r is put right by the next word', () => {
  for (const knows of [true, false]) {
    const me = at(1, 2, false), reporter = new OfficeMoveReporter(), other = createOfficeRemote({ s: 'aaaaaaaa', u: 'u2' }, reporter.stand({ walker: me, seat: null }, 0));
    for (let i = 0; i < 300; i++) {
      const input = i < 240 ? right : none;
      me.speed = i >= 60 && i < 180 ? OFFICE_RUN_SPEED : OFFICE_WALK_SPEED;
      walkOffice(me, HALL, input, 1 / 60);
      const move = reporter.update({ walker: me, input, seat: null }, i * 1000 / 60);
      if (move) { const { r: _, ...old } = move as OfficeLiveMove & { r?: 1 }; applyOfficeMove(other, knows ? move : old as OfficeLiveMove, HALL, []); }
      if (i % 4 === 0) stepOfficeRemote(other, HALL, 4 / 60);
      if (knows && i === 170) near(officeRemoteAt(other).x, me.x, 0.45, 'running, two frames apart at most:');
    }
    near(officeRemoteAt(other).x, me.x, 0.011, `${knows}`);
    assert.deepEqual([other.walker.speed, other.walker.moving], [OFFICE_WALK_SPEED, false]);
  }
});

/** A press on the floor, well to the right of me. */
const walkThere = (run: OfficeStageRun) => { const spot = { ...run.dev.toClient(16.5, 10.5)!, button: 0, buttons: 1 }; run.press(spot); run.release(spot); };
const field = { tagName: 'INPUT', closest: () => null, matches: () => false };
/** The stage with nothing but floor, me in the middle, and how fast I went over some frames. */
async function stage(): Promise<{ run: OfficeStageRun; speed(frames?: number): number; place(): void }> {
  const layout: OfficeLayout = { ...DEFAULT_OFFICE_LAYOUT, rooms: [room('hall', 0, 0, 60, 20)], wallItems: [], props: [], spawn: { x: 5.5, z: 10.5, dir: 'D' } };
  const run = await runOfficeStage({}, layout), me = () => run.dev.stats().me;
  return {
    run, place: () => run.dev.place(5.5, 10.5, 'D'),
    speed(frames = 12) { run.frames(1); const from = { ...me() }; run.frames(frames); const to = me(); return Math.round(Math.hypot(to.x - from.x, to.z - from.z) / frames * 60 * 10) / 10; },
  };
}

test('the stage: Shift before, after and off again — with the keys (a Korean keyboard too) and with a place pressed on the floor', async () => {
  const { run, speed, place } = await stage();
  // Shift first, then the key
  run.key('keydown', { code: 'ShiftLeft', shiftKey: true });
  assert.equal(run.asks(), false, 'Shift alone wakes nothing');
  run.key('keydown', { code: 'KeyD', key: 'ㅇ', shiftKey: true });
  assert.equal(speed(), OFFICE_RUN_SPEED);
  run.key('keyup', { code: 'ShiftLeft' });
  assert.equal(speed(), OFFICE_WALK_SPEED, 'let go: walking at once');
  run.key('keydown', { code: 'ShiftRight', shiftKey: true });
  assert.equal(speed(), OFFICE_RUN_SPEED, 'pressed on the way');
  run.key('keyup', { code: 'KeyD', shiftKey: true });
  assert.equal(speed(), 0);
  run.key('keyup', { code: 'ShiftRight' });
  // a place pressed on the floor
  place(); run.frames(30);
  walkThere(run);
  // (a little less than on the keys: the step that reaches a cell's middle ends there)
  near(speed(24), OFFICE_WALK_SPEED, 0.4);
  run.key('keydown', { code: 'ShiftLeft', shiftKey: true });
  near(speed(24), OFFICE_RUN_SPEED, 0.9);
  run.key('keyup', { code: 'ShiftLeft' });
  near(speed(24), OFFICE_WALK_SPEED, 0.4);
  run.frames(600);
  assert.equal(run.asks(), false, 'and then the stage rests');
});

test('the stage: Shift never stays down — the window loses the keys, a panel opens, the focus goes to a field; Q · E turn while running', async () => {
  const { run, speed, place } = await stage();
  const start = () => { place(); run.key('keydown', { code: 'ShiftLeft', shiftKey: true }); run.key('keydown', { code: 'KeyD', shiftKey: true }); assert.equal(speed(6), OFFICE_RUN_SPEED); };
  start();
  // a panel: everything held is let go, and what is pressed next without Shift walks
  run.stage.setOpen('board'); run.stage.setOpen(null);
  assert.equal(speed(), 0);
  run.key('keydown', { code: 'KeyD' });
  assert.equal(speed(), OFFICE_WALK_SPEED);
  run.key('keyup', { code: 'KeyD' });
  // the window is left (covered) with both down: the keyup never comes
  start();
  await run.hide(true); await run.hide(false);
  run.key('keydown', { code: 'KeyD' });
  assert.equal(speed(), OFFICE_WALK_SPEED);
  // the keyup of Shift was missed, the next key says so
  start();
  run.key('keydown', { code: 'KeyS' });
  assert.equal(speed(), OFFICE_WALK_SPEED);
  run.key('keyup', { code: 'KeyS' }); run.key('keyup', { code: 'KeyD' });
  // a capital letter typed in a field is not running
  place();
  walkThere(run);
  run.focus(field);
  run.key('keydown', { code: 'ShiftLeft', shiftKey: true });
  near(speed(24), OFFICE_WALK_SPEED, 0.4);
  run.focus(null);
  run.key('keyup', { code: 'ShiftLeft' });
  // turning the view goes on working with Shift held
  start();
  assert.equal(run.key('keydown', { code: 'KeyE', shiftKey: true }).defaultPrevented, true);
  assert.deepEqual(run.told.filter(([name]) => name === 'turn').length, 1);
});
