import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, parseOfficeSavedLayout } from '../src/shared/officeLayout.ts';
import type { OfficeWallItem, OfficeWallItemKind } from '../src/shared/officeLayout.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { OFFICE_FART_AMOUNT, OfficeGas, officeFart } from '../src/features/office/domain/officeGas.ts';
import { buildOfficeGrid, officeRoomAt } from '../src/features/office/domain/officeGrid.ts';
import type { OfficeGrid, OfficeWallRun } from '../src/features/office/domain/officeGrid.ts';
import { officeRoomNeighbors } from '../src/features/office/domain/officeRooms.ts';
import { checkOffice, officeReach } from './helpers/officeInvariants.ts';

// Hundreds of floor edits in a row, picked by a seeded dice and done the way the decorating panel does them — lay (joined or as
// a new room), lift, press one cell, merge, put a door on and take it off, hang and unhang things, undo, redo — and after every
// single one the whole office is checked (tests/helpers/officeInvariants.ts): nothing blocks unseen, nothing drawn is walked
// through, the file round-trips, no room is left without floor.
//
// When it fails it prints the seed and every step up to the failure. To run one seed again:
//   OFFICE_FUZZ_SEED=7 OFFICE_FUZZ_STEPS=150 node --test ./tests/officeFloorFuzz.test.ts

const SEEDS = process.env.OFFICE_FUZZ_SEED ? [Number(process.env.OFFICE_FUZZ_SEED)] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const STEPS = Number(process.env.OFFICE_FUZZ_STEPS) || 90;

/** mulberry32: the same numbers for the same seed, on every machine */
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIXTURE = parseOfficeSavedLayout(JSON.parse(readFileSync(new URL('./fixtures/office/layout-split-rooms-2026-12.json', import.meta.url), 'utf8')))!;
const STARTS: ReadonlyArray<{ name: string; deco: OfficeDeco }> = [
  { name: 'the first room, furnished', deco: { layout: DEFAULT_OFFICE_LAYOUT, mySeat: DEFAULT_OFFICE_MY_SEAT } },
  { name: 'the saved layout with the split floor', deco: { layout: FIXTURE.layout, mySeat: FIXTURE.mySeat } },
  { name: 'one small bare room', deco: { layout: { version: 1, rooms: [{ id: 'room-1', name: '사무실', rects: [{ x: 0, z: 0, w: 4, d: 3 }], floor: '#8a6f5a', wall: '#cfc8ba' }], wallItems: [], props: [], spawn: { x: 1.5, z: 1.5, dir: 'D' } }, mySeat: null } },
];

const HANG: readonly OfficeWallItemKind[] = ['window', 'terrace', 'notice', 'calendar', 'whiteboard'];
/** a spot on the floor from which the mouse "points at" this stretch of wall */
function aimAt(spot: Pick<OfficeWallRun, 'side' | 'line'>, along: number): { x: number; z: number } {
  return spot.side === 'N' ? { x: along, z: spot.line + 0.3 } : spot.side === 'S' ? { x: along, z: spot.line - 0.3 }
    : spot.side === 'W' ? { x: spot.line + 0.3, z: along } : { x: spot.line - 0.3, z: along };
}

function run(seed: number, steps: number): { rooms: number; merges: number; doors: number; joins: number; walled: number; lifted: number } {
  const rnd = dice(seed), int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
  const start = STARTS[seed % STARTS.length], writes: OfficeDeco[] = [], log: string[] = [];
  const store = new OfficeDecoStore({ initial: start.deco, canEdit: true, onCommit: (deco) => { writes.push(deco); } });
  store.setOn(true);
  const bounds = buildOfficeGrid(start.deco.layout);
  const X0 = bounds.x0 - 3, X1 = bounds.x0 + bounds.w + 3, Z0 = bounds.z0 - 3, Z1 = bounds.z0 + bounds.d + 3;
  const tally = { rooms: 1, merges: 0, doors: 0, joins: 0, walled: 0, lifted: 0 };
  const said = () => store.getState().edit.message;
  const layout = () => store.getState().deco.layout;
  /** a cell to start from: mostly on or right beside floor that is there, so that things touch */
  const cell = (grid: OfficeGrid): [number, number] => {
    if (rnd() < 0.75) for (let tries = 0; tries < 20; tries++) {
      const cx = int(grid.x0, grid.x0 + grid.w - 1), cz = int(grid.z0, grid.z0 + grid.d - 1);
      if (officeRoomAt(grid, cx, cz) >= 0) return [Math.min(X1 - 1, Math.max(X0, cx + int(-2, 2))), Math.min(Z1 - 1, Math.max(Z0, cz + int(-2, 2)))];
    }
    return [int(X0, X1 - 1), int(Z0, Z1 - 1)];
  };
  const drag = (): [number, number, number, number] => {
    const [ax, az] = cell(store.getGrid());
    const bx = Math.min(X1 - 1, Math.max(X0, ax + int(-4, 4))), bz = Math.min(Z1 - 1, Math.max(Z0, az + int(-3, 3)));
    return [ax, az, bx, bz];
  };
  const sweep = (ax: number, az: number, bx: number, bz: number) => {
    store.pointerDown({ x: ax + 0.5, z: az + 0.5 });
    store.pointerMove({ x: bx + 0.5, z: bz + 0.5 });
    store.pointerUp();
  };

  const step = (n: number) => {
    const roll = rnd(), before = store.getState().deco, grid = store.getGrid();
    if (roll < 0.26) {
      const [ax, az, bx, bz] = drag();
      log.push(`lay join ${ax},${az} > ${bx},${bz}`);
      store.setTool('floor'); store.setFloorMode('join'); sweep(ax, az, bx, bz);
      if (/^(이어 붙였어요|넓혔어요)/.test(said())) tally.joins += 1;
    } else if (roll < 0.40) {
      const [ax, az, bx, bz] = drag();
      log.push(`lay new ${ax},${az} > ${bx},${bz}`);
      store.setTool('floor'); store.setFloorMode('new'); sweep(ax, az, bx, bz);
      if (/^새 방을 만들었어요/.test(said())) tally.walled += 1;
    } else if (roll < 0.54) {
      const [ax, az, bx, bz] = drag();
      log.push(`lift ${ax},${az} > ${bx},${bz}`);
      store.setTool('erase'); sweep(ax, az, bx, bz);
      if (/^바닥 \d+칸을 걷어 냈어요/.test(said())) tally.lifted += 1;
    } else if (roll < 0.60) {
      const [ax, az] = cell(grid), mode = rnd() < 0.8 ? 'join' : 'new';
      log.push(`press ${mode} ${ax},${az}`);
      store.setTool('floor'); store.setFloorMode(mode); sweep(ax, az, ax, az);
    } else if (roll < 0.72) {
      const rooms = layout().rooms, keep = int(0, rooms.length - 1), beside = officeRoomNeighbors(rooms, keep);
      const other = beside.length && rnd() < 0.9 ? pick(beside) : int(0, rooms.length);
      log.push(`merge ${other} into ${keep}`);
      store.pickRoom(keep); store.mergeRoom(other);
      if (/^합쳤어요/.test(said())) tally.merges += 1;
    } else if (roll < 0.82) {
      const walls = grid.walls.filter((wall) => wall.other >= 0 && (wall.side === 'N' || wall.side === 'W'));
      const wall = walls.length ? pick(walls) : null, along = wall ? wall.from + rnd() * (wall.to - wall.from) : 0;
      const aim = wall ? aimAt(wall, along) : { x: int(X0, X1) + 0.5, z: int(Z0, Z1) + 0.5 };
      log.push(`door at ${aim.x.toFixed(2)},${aim.z.toFixed(2)}`);
      store.setTool('wall'); if (store.getState().edit.wallKind !== 'door') store.chooseWall('door');
      store.pointerMove(aim); store.pointerDown(aim); store.pointerUp();
      if (/^붙였어요: 문/.test(said())) tally.doors += 1;
    } else if (roll < 0.87) {
      const kind = pick(HANG), walls = grid.walls.filter((wall) => (kind === 'window' || kind === 'terrace' ? wall.other < 0 : wall.side === 'N'));
      const wall = walls.length ? pick(walls) : null, aim = wall ? aimAt(wall, wall.from + rnd() * (wall.to - wall.from)) : { x: 0.5, z: 0.5 };
      log.push(`hang ${kind} at ${aim.x.toFixed(2)},${aim.z.toFixed(2)}`);
      store.setTool('wall'); if (store.getState().edit.wallKind !== kind) store.chooseWall(kind);
      store.pointerMove(aim); store.pointerDown(aim); store.pointerUp();
    } else if (roll < 0.91) {
      const items = layout().wallItems, item: OfficeWallItem | null = items.length ? pick(items) : null;
      const aim = item ? aimAt(item, (item.from + item.to) / 2) : { x: 0.5, z: 0.5 };
      log.push(`unhang at ${aim.x.toFixed(2)},${aim.z.toFixed(2)}`);
      store.setTool('wall'); if (store.getState().edit.wallKind) store.chooseWall('');
      store.pointerMove(aim); store.pointerDown(aim); store.pointerUp(); store.removeSelected();
    } else if (roll < 0.97) {
      log.push('undo'); store.undo();
    } else {
      log.push('redo'); store.redo();
    }

    const now = store.getState().deco, checked = checkOffice(now);
    tally.rooms = Math.max(tally.rooms, now.layout.rooms.length);
    // the panel's own picture of the office is the one just checked, and what is on disk is what is on screen
    const mine = store.getGrid();
    assert.deepEqual([[...mine.cells], mine.walls, [...mine.openEdges].sort()], [[...checked.grid.cells], checked.grid.walls, [...checked.grid.openEdges].sort()], 'the grid the stage walks on');
    assert.ok(store.getState().edit.roomIndex < now.layout.rooms.length, 'the picked room exists');
    if (now !== before) assert.equal(writes[writes.length - 1], now, 'every change is saved');
    assert.equal(store.isDragging(), false);

    // every so often, let gas loose: it stays on the side of the walls it was let out on, in every piece of every room
    if (n % 15 === 14 || n === steps - 1) {
      const grid = checked.grid, floor: Array<[number, number]> = [];
      for (let cz = grid.z0; cz < grid.z0 + grid.d; cz++) for (let cx = grid.x0; cx < grid.x0 + grid.w; cx++) if (officeRoomAt(grid, cx, cz) >= 0) floor.push([cx, cz]);
      const [fx, fz] = pick(floor), reach = officeReach(grid, fx, fz), gas = new OfficeGas(grid, now.layout.wallItems);
      log.push(`gas at ${fx},${fz}`);
      assert.equal(gas.fart(officeFart({ x: fx + 0.5, z: fz + 0.5, dir: 'D' }, '#b5d568')), true);
      for (let i = 0; i < 45; i++) gas.step();
      assert.ok(gas.total() > OFFICE_FART_AMOUNT * 0.9, 'the gas is somewhere');
      for (const [cx, cz] of floor) {
        if (reach.has(`${cx},${cz}`)) continue;
        assert.equal(gas.densityAt(cx + 0.5, cz + 0.5), 0, `gas went through a wall to ${cx},${cz}`);
        assert.equal(gas.airAt(cx + 0.5, cz + 0.5).air, 0, `the air at ${cx},${cz} is counted with a room it cannot reach`);
      }
      assert.ok(gas.airAt(fx + 0.5, fz + 0.5).air > 0);
    }
  };

  try {
    checkOffice(store.getState().deco);
    for (let n = 0; n < steps; n++) step(n);
    // all the way back: the office it started from, and it still checks out
    for (let n = 0; n < steps + 5; n++) store.undo();
    if (steps <= 80) assert.equal(store.getState().deco, start.deco, 'undone to the start');
    checkOffice(store.getState().deco);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`seed ${seed} (${start.name}), after step ${log.length}: ${message}\nsteps:\n  ${log.map((line, index) => `${index + 1}. ${line}`).join('\n  ')}\nagain: OFFICE_FUZZ_SEED=${seed} OFFICE_FUZZ_STEPS=${steps} node --test ./tests/officeFloorFuzz.test.ts`);
  }
  return tally;
}

test(`random floor edits (${SEEDS.length} seeds × ${STEPS} steps): after every one, what blocks is drawn, what is drawn blocks, and the file round-trips`, () => {
  const total = { rooms: 0, merges: 0, doors: 0, joins: 0, walled: 0, lifted: 0 };
  for (const seed of SEEDS) {
    const tally = run(seed, STEPS);
    total.rooms = Math.max(total.rooms, tally.rooms);
    total.merges += tally.merges; total.doors += tally.doors; total.joins += tally.joins; total.walled += tally.walled; total.lifted += tally.lifted;
  }
  // the dice really did all of it (a run that only ever refused would prove nothing)
  if (!process.env.OFFICE_FUZZ_SEED) {
    assert.ok(total.rooms >= 4, `most rooms at once: ${total.rooms}`);
    for (const [what, count] of Object.entries(total)) if (what !== 'rooms') assert.ok(count >= 15, `${what}: ${count}`);
  }
});

test('on the saved layout with the split floor, a run the history can hold is undone all the way back to the office it started from', () => {
  // The run above plays 90 steps — more than the history keeps (80) — so its 'undone to the start' check never runs, and the short
  // run below starts from the first room. These start from the layout that was really saved (seed % 3 === 1) and stay within the history:
  // every step is checked as above, and undoing them all must give back the very office that was loaded.
  assert.equal(STARTS[1 % STARTS.length].name, 'the saved layout with the split floor');
  const total = { merges: 0, doors: 0, joins: 0, walled: 0, lifted: 0 };
  for (const [seed, steps] of [[1, 60], [4, 80]] as const) {
    assert.ok(steps <= 80 && seed % STARTS.length === 1);
    const tally = run(seed, steps);
    total.merges += tally.merges; total.doors += tally.doors; total.joins += tally.joins; total.walled += tally.walled; total.lifted += tally.lifted;
  }
  // the dice really changed the floor on the way (a run that only ever refused would undo to the start trivially)
  for (const [what, count] of Object.entries(total)) assert.ok(count >= 5, `${what}: ${count}`);
});

test('the same seed plays the same steps', () => {
  const a = dice(42), b = dice(42), c = dice(43);
  const first = [a(), a(), a()];
  assert.deepEqual(first, [b(), b(), b()]);
  assert.notDeepEqual(first, [c(), c(), c()]);
  assert.deepEqual(run(3, 25), run(3, 25));
});
