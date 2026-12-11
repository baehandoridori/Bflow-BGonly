import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, parseOfficeSavedLayout } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeRoom, OfficeWallItem } from '../src/shared/officeLayout.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { buildOfficeGrid, officeDoorRun, officeEdgePassable, officeHits, officeWallCorner } from '../src/features/office/domain/officeGrid.ts';
import { findOfficePath, officeCanStep } from '../src/features/office/domain/officePath.ts';
import { officeFloorErase, officeFloorPaint, officeRoomsMerge } from '../src/features/office/domain/officeRooms.ts';
import { OFFICE_WALL_THICKNESS, officeWallAt, officeWallPlan } from '../src/features/office/domain/officeWalls.ts';
import type { OfficeWallPiece } from '../src/features/office/domain/officeWalls.ts';
import { checkOffice } from './helpers/officeInvariants.ts';

// Where walls stand, piece by piece — worked out from the same cell map that decides where a body may walk.
// The shapes below are the ones that used to go wrong: corners, a wall meeting another, the stretch beside a door, a one-cell jut.

const T = OFFICE_WALL_THICKNESS;
const room = (id: string, rects: Array<[number, number, number, number]>): OfficeRoom => ({ id, name: id, rects: rects.map(([x, z, w, d]) => ({ x, z, w, d })), floor: '#8a6f5a', wall: '#cfc8ba' });
const deco = (rooms: OfficeRoom[], wallItems: OfficeWallItem[] = []): OfficeDeco => ({ layout: { version: 1, rooms, wallItems, props: [], spawn: { x: 0.5, z: 0.5, dir: 'D' } }, mySeat: null });
const door = (id: string, side: 'N' | 'W', line: number, from: number): OfficeWallItem => ({ id, kind: 'door', side, line, from, to: from + 1, y0: 0, y1: 2.2 });
const round = (value: number) => +value.toFixed(6);
/** a piece as plain numbers: which wall, from where to where, where across, how tall */
const brief = (piece: OfficeWallPiece) => [`${piece.run.side}${piece.run.line}`, round(piece.a), round(piece.b), round(piece.across), piece.style, piece.outer ? 'outer' : 'between'];
const briefs = (d: OfficeDeco) => checkOffice(d).plan.pieces.map(brief).sort((p, q) => String(p[0]).localeCompare(String(q[0])) || Number(p[1]) - Number(q[1]));

test('one room: four walls outside the floor; the north wall covers both back corners, the side walls come down over the front ones', () => {
  const d = deco([room('a', [[0, 0, 4, 3]])]);
  assert.deepEqual(briefs(d), [
    ['E4', 0, 3.3, 4.15, 'tall', 'outer'],
    ['N0', -0.3, 4.3, -0.15, 'tall', 'outer'],
    ['S3', 0, 4, 3.15, 'curb', 'outer'],
    ['W0', 0, 3.3, -0.15, 'tall', 'outer'],
  ]);
  const { plan, edges } = checkOffice(d);
  assert.deepEqual([plan.posts, edges], [[], { blocked: 14, doors: 0, open: 17 }]);
  // on the floor there is no wall anywhere; just outside it, all the way round, there is
  assert.equal(officeWallAt(plan, 0.01, 0.01), null);
  assert.equal(officeWallAt(plan, 3.99, 2.99), null);
  for (const [x, z] of [[-0.15, -0.15], [4.15, -0.15], [-0.15, 3.15], [4.15, 3.15], [2, -0.01], [2, 3.01], [-0.01, 1.5], [4.01, 1.5]]) assert.ok(officeWallAt(plan, x, z), `${x}, ${z}`);
  assert.equal(officeWallAt(plan, -0.31, 1.5), null, 'and no further out than its thickness');
});

test('a wall between two rooms stands once, on the line, and stops against the outer walls it meets; a door is a gap in it', () => {
  const rooms = [room('a', [[0, 0, 6, 3]]), room('b', [[0, 3, 6, 3]])];
  const shut = deco(rooms), open = deco(rooms, [door('door-1', 'N', 3, 2)]);
  const between = (d: OfficeDeco) => checkOffice(d).plan.pieces.filter((piece) => !piece.outer);
  assert.deepEqual(between(shut).map(brief), [['N3', 0, 6, 3, 'tall', 'between']], 'written on both rooms, built once');
  assert.deepEqual(between(open)[0].doors.map((gap) => [gap.item.id, gap.from, gap.to]), [['door-1', 2, 3]]);
  // the two west walls (one per room) meet end to end at the line: neither is cut short, neither overlaps
  assert.deepEqual(briefs(shut).filter((piece) => piece[0] === 'W0'), [['W0', 0, 3, -0.15, 'tall', 'outer'], ['W0', 3, 6.3, -0.15, 'tall', 'outer']]);
  const plan = checkOffice(open).plan;
  assert.equal(officeWallAt(plan, 2.5, 3), null, 'in the doorway');
  assert.ok(officeWallAt(plan, 1.9, 3));
  assert.ok(officeWallAt(plan, 3.1, 3));
  assert.deepEqual([checkOffice(shut).edges.doors, checkOffice(open).edges.doors], [0, 1]);
  // a door right at the end of the wall, against the outer wall
  const ends = deco(rooms, [door('door-1', 'N', 3, 0), door('door-2', 'N', 3, 5)]);
  assert.deepEqual(between(ends)[0].doors.map((gap) => [gap.from, gap.to]), [[0, 1], [5, 6]]);
  // a wall that runs north–south, with a door
  const side = deco([room('a', [[0, 0, 3, 4]]), room('b', [[3, 0, 3, 4]])], [door('door-1', 'W', 3, 1)]);
  assert.deepEqual(between(side).map((piece) => [...brief(piece), piece.doors.map((gap) => [gap.from, gap.to])]), [['W3', 0, 4, 3, 'tall', 'between', [[1, 2]]]]);
});

test('a door is one thing for walking and for drawing: either it opens the way and the wall, or it does neither', () => {
  const rooms = [room('a', [[0, 0, 6, 3]]), room('b', [[0, 3, 3, 3]]), room('c', [[3, 3, 3, 3]])];
  const grid = buildOfficeGrid({ rooms, wallItems: [] });
  const on = (item: Pick<OfficeWallItem, 'side' | 'line' | 'from' | 'to'>) => officeDoorRun(grid.walls, item) !== null;
  assert.equal(on({ side: 'N', line: 3, from: 1, to: 2 }), true);
  assert.equal(on({ side: 'S', line: 3, from: 1, to: 2 }), true, 'written from the other room: the same wall');
  assert.equal(on({ side: 'N', line: 3, from: 2.5, to: 3.5 }), false, 'across the corner where b ends and c begins');
  assert.equal(on({ side: 'N', line: 3, from: 1.5, to: 2.5 }), false, 'not on whole cells');
  assert.equal(on({ side: 'N', line: 0, from: 1, to: 2 }), false, 'an outer wall');
  assert.equal(on({ side: 'N', line: 2, from: 1, to: 2 }), false, 'no wall on that line');
  // whatever is written in the file, the two agree
  for (const item of [door('door-1', 'N', 3, 1), { ...door('door-2', 'N', 3, 2), from: 2.5, to: 3.5 }, door('door-3', 'N', 0, 1), door('door-4', 'W', 3, 4)]) {
    const built = buildOfficeGrid({ rooms, wallItems: [item] }), plan = officeWallPlan(built, [item]);
    const walked = item.side === 'N' ? officeEdgePassable(built, Math.floor(item.from), item.line, false) : officeEdgePassable(built, item.line, Math.floor(item.from), true);
    const gaps = plan.pieces.reduce((sum, piece) => sum + piece.doors.length, 0);
    assert.equal(gaps, walked ? 1 : 0, item.id);
    assert.equal(walked, on(item), item.id);
  }
});

test('where walls meet: each corner square is filled by exactly one piece, and the others stop short of it', () => {
  // an L-shaped room: the inner (concave) corner at 3,2 — the north wall of the low part runs into the corner, the side wall stops above it
  const bent = deco([room('a', [[0, 0, 3, 5], [3, 2, 3, 3]])]);
  assert.deepEqual(briefs(bent).filter((piece) => piece[0] === 'N2' || piece[0] === 'E3'), [['E3', 0, 1.7, 3.15, 'tall', 'outer'], ['N2', 3, 6.3, 1.85, 'tall', 'outer']]);
  // four rooms round one corner: the east–west wall goes straight through, the north–south one stops either side of it
  const four = deco([room('a', [[0, 0, 2, 2]]), room('b', [[2, 0, 2, 2]]), room('c', [[0, 2, 2, 2]]), room('d', [[2, 2, 2, 2]])]);
  assert.deepEqual(briefs(four).filter((piece) => piece[5] === 'between'), [
    ['N2', 0, 2, 2, 'tall', 'between'], ['N2', 2, 4, 2, 'tall', 'between'],
    ['W2', 0, 1.85, 2, 'tall', 'between'], ['W2', 2.15, 4, 2, 'tall', 'between'],
  ]);
  assert.deepEqual(checkOffice(four).plan.posts, []);
  // a room in the corner of another: the wall turns, and the turn is filled once
  const nested = deco([room('big', [[0, 0, 6, 3], [0, 3, 3, 3]]), room('nook', [[3, 3, 3, 3]])]);
  assert.deepEqual(briefs(nested).filter((piece) => piece[5] === 'between'), [['N3', 2.85, 6, 3, 'tall', 'between'], ['W3', 3.15, 6, 3, 'tall', 'between']]);
  // two floors that touch only corner to corner: two separate corners, nothing standing on either floor's tip
  const pinch = deco([room('a', [[0, 0, 2, 2]]), room('b', [[2, 2, 2, 2]])]);
  const pinched = checkOffice(pinch).plan;
  assert.deepEqual(pinched.posts, []);
  assert.equal(officeWallAt(pinched, 1.95, 1.95), null);
  assert.equal(officeWallAt(pinched, 2.05, 2.05), null);
  // three rooms and bare ground round one corner, each wall with a different footing: no piece fits, so a post stands there
  const three = deco([room('a', [[0, 2, 2, 2]]), room('b', [[2, 0, 2, 2]]), room('c', [[2, 2, 2, 2]])]);
  assert.deepEqual(checkOffice(three).plan.posts.map((post) => [round(post.x0), round(post.x1), round(post.z0), round(post.z1), post.room]), [[1.7, 2.15, 1.7, 2.15, 1]]);
  // a one-cell jut out of a wall, a one-cell notch into it, a one-cell-wide corridor, a hole in the middle of the floor
  for (const shape of [
    [room('a', [[0, 0, 5, 3], [2, 3, 1, 1]])], [room('a', [[0, 0, 5, 3], [0, 3, 2, 1], [3, 3, 2, 1]])],
    [room('a', [[0, 0, 3, 3], [3, 1, 4, 1], [7, 0, 3, 3]])], [room('a', [[0, 0, 5, 1], [0, 1, 2, 1], [3, 1, 2, 1], [0, 2, 5, 1]])],
    [room('a', [[0, 0, 5, 3]]), room('b', [[2, 3, 1, 1]])], [room('a', [[0, 0, 5, 1], [0, 1, 2, 1], [3, 1, 2, 1], [0, 2, 5, 1]]), room('b', [[2, 1, 1, 1]])],
  ]) checkOffice(deco(shape));
});

test('every shape made with the floor tools keeps walking and walls in step — the first room, joined floor, new rooms, a merge, a strip lifted', () => {
  let d: OfficeDeco = { layout: DEFAULT_OFFICE_LAYOUT, mySeat: DEFAULT_OFFICE_MY_SEAT };
  const first = checkOffice(d);
  assert.deepEqual(first.plan.pieces.map((piece) => piece.run.side).sort(), ['E', 'N', 'S', 'W']);
  const steps: Array<(now: OfficeDeco) => ReturnType<typeof officeFloorPaint> | ReturnType<typeof officeRoomsMerge> | ReturnType<typeof officeFloorErase>> = [
    (now) => officeFloorPaint(now, { x: 3, z: 11, w: 6, d: 4 }, -1, { start: { x: 3, z: 11 } }),
    (now) => officeFloorPaint(now, { x: 16, z: 2, w: 4, d: 4 }, -1, { mode: 'new' }),
    (now) => officeFloorPaint(now, { x: 9, z: 11, w: 5, d: 3 }, -1, { mode: 'new' }),
    (now) => officeFloorPaint(now, { x: 14, z: 6, w: 5, d: 7 }, -1, { start: { x: 18, z: 6 } }),
    (now) => officeRoomsMerge(now, 0, 2),
    (now) => officeFloorErase(now, { x: 6, z: 4, w: 1, d: 12 }),
    (now) => officeFloorPaint(now, { x: -2, z: -2, w: 3, d: 3 }, -1, { start: { x: -2, z: -2 } }),
  ];
  const seen: number[] = [];
  for (const step of steps) {
    const result = step(d);
    assert.equal(result.ok, true, result.ok ? '' : result.reason);
    if (!result.ok) return;
    d = result.deco;
    seen.push(d.layout.rooms.length);
    checkOffice(d);
  }
  assert.deepEqual(seen, [1, 2, 3, 3, 2, 2, 2]);
});

test('the saved layout with the split floor: before the merge and after it, what blocks is drawn and what is drawn blocks', () => {
  const saved = parseOfficeSavedLayout(JSON.parse(readFileSync(new URL('./fixtures/office/layout-split-rooms-2026-12.json', import.meta.url), 'utf8')));
  assert.ok(saved);
  const before = checkOffice({ layout: saved.layout, mySeat: saved.mySeat });
  // the corridor that comes down out of the office (x 2–5, z 11–13) and the strip laid round it: a wall under it and one beside it
  assert.deepEqual(before.plan.pieces.filter((piece) => !piece.outer).map(brief), [['N13', 2, 5.15, 13, 'tall', 'between'], ['W5', 12, 12.85, 5, 'tall', 'between']]);
  const one = officeRoomsMerge({ layout: saved.layout, mySeat: saved.mySeat }, 0, 1);
  assert.equal(one.ok, true);
  if (!one.ok) return;
  const after = checkOffice(one.deco);
  assert.deepEqual(after.plan.pieces.filter((piece) => !piece.outer), []);
  assert.equal(after.edges.blocked < before.edges.blocked, true);
  assert.equal(after.edges.open + after.edges.blocked, before.edges.open + before.edges.blocked, 'the same edges, fewer of them blocked');
});

test('two doors that meet at a corner: each is walked through, the post between them is not cut across', () => {
  // a nook in the corner of a bigger room, a door on its north wall and one on its west wall, both right at the corner (3,3)
  const rooms = [room('big', [[0, 0, 6, 3], [0, 3, 3, 3]]), room('nook', [[3, 3, 3, 3]])];
  const d = deco(rooms, [door('door-1', 'N', 3, 3), door('door-2', 'W', 3, 3)]);
  const { grid, plan, edges } = checkOffice(d);
  assert.equal(edges.doors, 2);
  assert.equal(officeWallCorner(grid, 3, 3), true);
  assert.equal(officeWallCorner(grid, 3, 1), false, 'the middle of a floor');
  assert.equal(officeWallCorner(grid, 4, 3), false, 'along a straight wall');
  assert.equal(officeWallCorner(grid, 0, 0), true, 'an outer corner');
  assert.ok(officeWallAt(plan, 2.9, 3), 'the corner piece stands at floor level');
  assert.equal(officeHits(grid, 3.5, 3), false, 'through the north door');
  assert.equal(officeHits(grid, 3, 3.5), false, 'through the west door');
  for (const [x, z] of [[3, 3], [2.9, 2.9], [3.2, 3.1], [2.8, 3.2]]) assert.equal(officeHits(grid, x, z), true, `across the corner at ${x}, ${z}`);
  // a click from the cell diagonally outside the corner into the nook goes in by one of the doors — two steps, never one over the post
  assert.equal(officeCanStep(grid, 2, 2, 1, 1), false);
  assert.equal(officeCanStep(grid, 3, 3, -1, -1), false);
  assert.deepEqual(findOfficePath(grid, 2.5, 2.5, 3, 3), [{ x: 3.5, z: 2.5 }, { x: 3.5, z: 3.5 }]);
  assert.deepEqual(findOfficePath(grid, 3.5, 2.5, 3, 3), [{ x: 3.5, z: 3.5 }], 'straight through a door: one step');
  // with the walls shut there was never a way across; with no walls at all (one room) the same diagonal is free
  assert.equal(officeHits(buildOfficeGrid({ rooms, wallItems: [] }), 3, 3), true);
  const one = buildOfficeGrid({ rooms: [room('big', [[0, 0, 6, 6]])], wallItems: [] });
  assert.deepEqual([officeHits(one, 3, 3), officeCanStep(one, 2, 2, 1, 1)], [false, true]);
});

test('the thickness is one number, shared by the plan and the picture', () => {
  assert.equal(T, 0.3);
  const layout: Pick<OfficeLayout, 'rooms' | 'wallItems'> = { rooms: [room('a', [[0, 0, 2, 2]])], wallItems: [] };
  for (const piece of officeWallPlan(buildOfficeGrid(layout), []).pieces) assert.equal(piece.thick, T);
});
