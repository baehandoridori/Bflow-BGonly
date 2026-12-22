import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import { OFFICE_BODY_RADIUS, OFFICE_NORTH_PAD, buildOfficeGrid, officeHits, officeNearestFree, officeRoomAt } from '../src/features/office/domain/officeGrid.ts';
import {
  OFFICE_WALK_FRAMES_PER_SECOND, OFFICE_WALK_SPEED, createOfficeWalker, officeFacingFrom, officeWalkerBusy, officeWalkerFrame, rerouteOfficeWalker, sendOfficeWalker, stepOfficeWalker, walkOffice,
} from '../src/features/office/domain/officeMove.ts';

const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
const none = { x: 0, z: 0 };
const near = (actual: number, expected: number, slack = 1e-6) => assert.ok(Math.abs(actual - expected) <= slack, `${actual} vs ${expected}`);
const run = (walker: ReturnType<typeof createOfficeWalker>, input: { x: number; z: number }, seconds: number, dt = 1 / 60, map = grid) => {
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    stepOfficeWalker(walker, map, input, dt);
    assert.equal(officeHits(map, walker.x, walker.z), false, `inside something at ${walker.x}, ${walker.z}`);
  }
};

test('1인칭은 작은 회전각을 유지하고 대각선도 같은 속도로 걷는다', () => {
  const turn = .05 * Math.PI / 2;
  for (const length of [1, Math.SQRT2]) {
    const walker = createOfficeWalker({ x: 4, z: 3, dir: 'D' });
    const x = Math.sin(turn), z = Math.cos(turn);
    walkOffice(walker, grid, { x: length * x, z: length * z, relative: true }, 1);
    near(walker.x, 4 + OFFICE_WALK_SPEED * x);
    near(walker.z, 3 + OFFICE_WALK_SPEED * z);
    assert.equal(walker.dir, 'D');
  }
  const keys = createOfficeWalker({ x: 4, z: 3, dir: 'D' });
  walkOffice(keys, grid, { x: .05, z: 1 }, 1);
  near(keys.x - 4, keys.z - 3, 1e-6);
});

test('1인칭으로 난간에 비스듬히 다가가면 옆으로만 미끄러지고 놓으면 멈춘다', () => {
  const walker = createOfficeWalker({ x: 4, z: 10.5, dir: 'D' });
  const input = { x: .2, z: 1, relative: true } as const;
  walkOffice(walker, grid, input, 1);
  near(walker.x, 4 + OFFICE_WALK_SPEED * .2 / Math.hypot(.2, 1));
  assert.ok(walker.z > 10.5 && walker.z <= 11 - OFFICE_BODY_RADIUS);
  assert.equal(officeHits(grid, walker.x, walker.z), false);
  walkOffice(walker, grid, { ...none, relative: true }, 1 / 60);
  assert.equal(officeWalkerBusy(walker), false);
});

test('a new walker stands at the spawn, still, facing where the layout says', () => {
  const walker = createOfficeWalker(DEFAULT_OFFICE_LAYOUT.spawn);
  assert.deepEqual({ x: walker.x, z: walker.z, dir: walker.dir, moving: walker.moving, walkT: walker.walkT }, { x: 7.5, z: 8.5, dir: 'U', moving: false, walkT: 0 });
  assert.equal(officeWalkerBusy(walker), false);
  assert.equal(officeWalkerFrame(walker), 'U0');
});

test('holding a key walks at the same speed in every direction, diagonals included', () => {
  const right = createOfficeWalker({ x: 4, z: 5, dir: 'D' });
  run(right, { x: 1, z: 0 }, 1);
  near(right.x, 4 + OFFICE_WALK_SPEED, 1e-6); near(right.z, 5);
  assert.deepEqual([right.dir, right.moving], ['R', true]);
  near(right.walkT, 1, 1e-6);

  const diagonal = createOfficeWalker({ x: 4, z: 3, dir: 'D' });
  run(diagonal, { x: 1, z: 1 }, 1);
  near(Math.hypot(diagonal.x - 4, diagonal.z - 3), OFFICE_WALK_SPEED, 1e-6);
  assert.equal(diagonal.dir, 'D', 'a diagonal shows the front or the back');

  // releasing the key stops at once and resets the walk cycle
  stepOfficeWalker(diagonal, grid, none, 1 / 60);
  assert.deepEqual([diagonal.moving, diagonal.walkT, officeWalkerBusy(diagonal)], [false, 0, false]);
  assert.equal(officeWalkerFrame(diagonal), 'D0');
});

test('walls stop the walker; walking into a wall at an angle slides along it', () => {
  const up = createOfficeWalker(DEFAULT_OFFICE_LAYOUT.spawn);
  run(up, { x: 0, z: -1 }, 5);
  // stopped within one step of the north wall's standing line
  assert.ok(up.z >= OFFICE_BODY_RADIUS + OFFICE_NORTH_PAD && up.z < OFFICE_BODY_RADIUS + OFFICE_NORTH_PAD + OFFICE_WALK_SPEED / 60, String(up.z));
  near(up.x, 7.5);

  const slide = createOfficeWalker({ x: 3, z: 0.5, dir: 'D' });
  run(slide, { x: 1, z: -1 }, 1);
  assert.ok(slide.z < 0.5 && slide.z >= OFFICE_BODY_RADIUS + OFFICE_NORTH_PAD);
  assert.ok(slide.x > 3 + OFFICE_WALK_SPEED / Math.SQRT2 - 0.1, 'kept moving sideways');

  // the corner stops both axes
  const corner = createOfficeWalker({ x: 15, z: 10, dir: 'D' });
  run(corner, { x: 1, z: 1 }, 2);
  assert.ok(corner.x <= 16 - OFFICE_BODY_RADIUS && corner.z <= 11 - OFFICE_BODY_RADIUS);
  assert.ok(corner.x > 16 - OFFICE_BODY_RADIUS - 0.07 && corner.z > 11 - OFFICE_BODY_RADIUS - 0.07);
});

test('a slow frame (the 15-a-second pace, or a hitch) never carries the walker through a wall or a cabinet', () => {
  const solid = { x0: 9, z0: 8, x1: 9.3, z1: 9 };
  const map = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, [solid]);
  for (const dt of [1 / 15, 0.1]) {
    const walker = createOfficeWalker(DEFAULT_OFFICE_LAYOUT.spawn);
    run(walker, { x: 1, z: 0 }, 3, dt, map);
    assert.ok(walker.x <= 9 - OFFICE_BODY_RADIUS + 1e-9, `stopped before the thin cabinet (dt ${dt}): ${walker.x}`);
    const out = createOfficeWalker(DEFAULT_OFFICE_LAYOUT.spawn);
    run(out, { x: 0, z: 1 }, 3, dt, map);
    assert.ok(out.z <= 11 - OFFICE_BODY_RADIUS + 1e-9, `stopped at the south edge (dt ${dt}): ${out.z}`);
  }
});

test('pressing the floor walks there along the path and stops exactly on the cell', () => {
  const walker = createOfficeWalker(DEFAULT_OFFICE_LAYOUT.spawn);
  assert.deepEqual(sendOfficeWalker(walker, grid, 12.3, 3.2), { x: 12.5, z: 3.5 });
  assert.equal(officeWalkerBusy(walker), true, 'busy before the first step');
  let seconds = 0;
  while (officeWalkerBusy(walker) && seconds < 20) { stepOfficeWalker(walker, grid, none, 1 / 60); seconds += 1 / 60; assert.equal(officeHits(grid, walker.x, walker.z), false); }
  assert.deepEqual([walker.x, walker.z, walker.moving, walker.walkT], [12.5, 3.5, false, 0]);
  // five diagonal cells then none straight: 5 cells of max(5, 5); the walk takes about its length divided by the speed
  const length = 5 * Math.SQRT2;
  assert.ok(Math.abs(seconds - length / OFFICE_WALK_SPEED) < 0.2, String(seconds));
});

test('a press outside the room goes to the nearest cell within reach, and a press far outside does nothing', () => {
  const walker = createOfficeWalker(DEFAULT_OFFICE_LAYOUT.spawn);
  // on the north wall, just above the floor
  assert.deepEqual(sendOfficeWalker(walker, grid, 5.4, -0.8), { x: 5.5, z: 0.5 });
  const before = walker.path.map((step) => ({ ...step }));
  assert.equal(sendOfficeWalker(walker, grid, 5.4, -6), null);
  assert.equal(sendOfficeWalker(walker, grid, Number.NaN, 2), null);
  assert.deepEqual(walker.path, before, 'what it was doing stays');
});

test('a key press takes over from a pressed destination', () => {
  const walker = createOfficeWalker(DEFAULT_OFFICE_LAYOUT.spawn);
  sendOfficeWalker(walker, grid, 2.5, 2.5);
  run(walker, none, 0.3);
  assert.equal(officeWalkerBusy(walker), true);
  stepOfficeWalker(walker, grid, { x: 1, z: 0 }, 1 / 60);
  assert.deepEqual([walker.path.length, walker.goal, walker.dir], [0, null, 'R']);
  stepOfficeWalker(walker, grid, none, 1 / 60);
  assert.equal(officeWalkerBusy(walker), false, 'and stops when the key is released');
});

test('the walk cycle: stand, left foot, stand, right foot — eight pictures a second, and the facing follows the motion', () => {
  assert.equal(OFFICE_WALK_FRAMES_PER_SECOND, 8);
  const at = (walkT: number) => officeWalkerFrame({ dir: 'L', moving: true, walkT });
  assert.deepEqual([at(0), at(0.13), at(0.26), at(0.38), at(0.51)], ['L1', 'L0', 'L2', 'L0', 'L1']);
  assert.equal(officeWalkerFrame({ dir: 'L', moving: false, walkT: 0.3 }), 'L0');
  assert.deepEqual([officeFacingFrom(1, 0), officeFacingFrom(-1, 0.5), officeFacingFrom(0, 1), officeFacingFrom(0.2, -1), officeFacingFrom(1, 1), officeFacingFrom(-1, -1)], ['R', 'L', 'D', 'U', 'D', 'U']);
});

test('furniture dropped onto a standing walker pushes it to the nearest free cell, not through a wall', () => {
  const map = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, [{ x0: 7, z0: 8, x1: 8, z1: 9 }]);
  const walker = createOfficeWalker(DEFAULT_OFFICE_LAYOUT.spawn);
  assert.equal(officeHits(map, walker.x, walker.z), true);
  stepOfficeWalker(walker, map, none, 1 / 60);
  assert.equal(officeHits(map, walker.x, walker.z), false);
  assert.ok(Math.hypot(walker.x - 7.5, walker.z - 8.5) <= 1.01);
  assert.equal(walker.moving, false);
});

test('a walker under way finds its way again when the map changes: the same end, or a stop', () => {
  const walker = createOfficeWalker(DEFAULT_OFFICE_LAYOUT.spawn);
  assert.equal(rerouteOfficeWalker(walker, grid), false, 'standing still it stays');
  assert.equal(officeWalkerBusy(walker), false);
  sendOfficeWalker(walker, grid, 12.5, 3.5);
  run(walker, none, 0.3);
  const spot = { x: walker.x, z: walker.z }, map = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, [{ x0: 10, z0: 5, x1: 11, z1: 6 }]);
  assert.equal(rerouteOfficeWalker(walker, map), true);
  assert.deepEqual([walker.x, walker.z], [spot.x, spot.z], 'it is not moved by it');
  run(walker, none, 4, 1 / 60, map);
  assert.deepEqual([walker.x, walker.z, officeWalkerBusy(walker)], [12.5, 3.5, false]);
  // on the last step (nothing left of the path but the place itself) the place is still known
  sendOfficeWalker(walker, grid, 11.5, 3.5);
  stepOfficeWalker(walker, grid, none, 1 / 60);
  assert.deepEqual([walker.path.length, walker.goal !== null], [0, true]);
  assert.equal(rerouteOfficeWalker(walker, grid), true);
  run(walker, none, 1);
  assert.deepEqual([walker.x, walker.z], [11.5, 3.5]);
  // something stands where it was going: it stops where it is (it does not pick another place by itself)
  sendOfficeWalker(walker, grid, 7.5, 8.5);
  run(walker, none, 0.5);
  const half = { x: walker.x, z: walker.z }, taken = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, [{ x0: 7, z0: 8, x1: 8, z1: 9 }]);
  assert.equal(rerouteOfficeWalker(walker, taken), false);
  run(walker, none, 1, 1 / 60, taken);
  assert.deepEqual([walker.x, walker.z, officeWalkerBusy(walker)], [half.x, half.z, false]);
  // no way there, or something put on top of it: it stops, with nothing left to do
  const cut = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, [{ x0: 5, z0: 0, x1: 6, z1: 11 }]);
  sendOfficeWalker(walker, grid, 1.5, 8.5);
  assert.equal(rerouteOfficeWalker(walker, cut), false);
  assert.equal(officeWalkerBusy(walker), false);
  sendOfficeWalker(walker, grid, 1.5, 8.5);
  const under = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, [{ x0: Math.floor(walker.x), z0: Math.floor(walker.z), x1: Math.floor(walker.x) + 1, z1: Math.floor(walker.z) + 1 }]);
  assert.equal(rerouteOfficeWalker(walker, under), false);
  assert.equal(officeWalkerBusy(walker), false);
});

test('already in the last cell when the map changes: it walks the rest of the way to the middle of it', () => {
  for (const [toX, toZ] of [[6.5, 6.5], [3.5, 8.5], [1.5, 2.5]]) {
    const walker = createOfficeWalker({ x: 1.5, z: 6.5, dir: 'D' });
    assert.ok(sendOfficeWalker(walker, grid, toX, toZ));
    while (Math.floor(walker.x) !== Math.floor(toX) || Math.floor(walker.z) !== Math.floor(toZ)) stepOfficeWalker(walker, grid, none, 1 / 60);
    assert.ok(Math.hypot(walker.x - toX, walker.z - toZ) > 0.3, `not in the middle yet: ${walker.x}, ${walker.z}`);
    assert.equal(rerouteOfficeWalker(walker, grid), true);
    run(walker, none, 1);
    assert.deepEqual([walker.x, walker.z, officeWalkerBusy(walker)], [toX, toZ, false]);
    // standing in the middle of it there is nothing left to walk
    assert.equal(rerouteOfficeWalker(walker, grid), false);
  }
});

test('something put where it was going never sends a walker through the wall into the next room', () => {
  // the terrace lies right under the office; the only way between them is the door in the middle
  const rooms = [{ id: 'in', name: 'in', rects: [{ x: 0, z: 0, w: 8, d: 5 }], floor: '#8a6f5a', wall: '#cfc8ba' }, { id: 'out', name: 'out', rects: [{ x: 0, z: 5, w: 8, d: 3 }], floor: '#5d7a63', wall: '#cfc8ba' }];
  const layout = { rooms, wallItems: [{ id: 'door', kind: 'door' as const, side: 'N' as const, line: 5, from: 3, to: 4, y0: 0, y1: 2.2 }] };
  const cell = (x: number, z: number) => ({ x0: x, z0: z, x1: x + 1, z1: z + 1 }), open = buildOfficeGrid(layout);
  // along the terrace's wall, and along the office's: of the cells around the one that is taken, the one behind the wall comes first
  for (const [fromZ, taken] of [[5.5, [cell(0, 5)]], [4.5, [cell(0, 4), cell(0, 3), cell(1, 4)]]] as const) {
    const walker = createOfficeWalker({ x: 6.5, z: fromZ, dir: 'L' });
    sendOfficeWalker(walker, open, 0.5, fromZ);
    run(walker, none, 0.5, 1 / 60, open);
    const map = buildOfficeGrid(layout, [...taken]), spot = { x: walker.x, z: walker.z }, beside = officeNearestFree(map, 0.5, fromZ)!;
    assert.notEqual(officeRoomAt(map, Math.floor(beside.x), Math.floor(beside.z)), officeRoomAt(map, 6, Math.floor(fromZ)), 'the nearest free cell is in the other room');
    assert.equal(rerouteOfficeWalker(walker, map), false);
    run(walker, none, 3, 1 / 60, map);
    assert.deepEqual([walker.x, walker.z, walker.moving], [spot.x, spot.z, false]);
  }
});
