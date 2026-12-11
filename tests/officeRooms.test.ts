import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, OFFICE_MAX_EXTENT, OFFICE_MAX_RECTS_PER_ROOM, OFFICE_MAX_ROOMS, parseOfficeLayout, parseOfficeSavedLayout,
} from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp, OfficeRoom, OfficeWallItem } from '../src/shared/officeLayout.ts';
import { officeDefaultDeco, sanitizeOfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { officeFurnitureSolids } from '../src/features/office/domain/officeFurniture.ts';
import { buildOfficeGrid, officeHits, officeRoomAt } from '../src/features/office/domain/officeGrid.ts';
import type { OfficeGrid, OfficeWallRun } from '../src/features/office/domain/officeGrid.ts';
import { createOfficeWalker, sendOfficeWalker, stepOfficeWalker } from '../src/features/office/domain/officeMove.ts';
import { findOfficePath } from '../src/features/office/domain/officePath.ts';
import { OFFICE_TURNS, officeTurnSideBack } from '../src/features/office/domain/officeTurn.ts';
import {
  OFFICE_FLOOR_REFUSAL, OFFICE_WALL_ITEM_SHAPES, officeCellRect, officeFloorErase, officeFloorPaint, officePickWallItem, officePruneWallItems,
  officeWallItemAdd, officeWallItemFits, officeWallItemMove, officeWallItemRemove, officeWallItemRun, officeWallSnap,
} from '../src/features/office/domain/officeRooms.ts';

// Room editing: floor is laid and lifted by dragging rectangles, walls are never drawn (they stand wherever floor ends or two
// rooms meet), and a door on the wall between two rooms is the only way through.
// Laying floor joins the room it touches by default (tests/officeFloorJoin.test.ts); the walled rooms in this file are laid
// with the 'new room' choice.

const room = (id: string, rects: Array<[number, number, number, number]>, floor = '#8a6f5a', wall = '#cfc8ba'): OfficeRoom => ({ id, name: id, rects: rects.map(([x, z, w, d]) => ({ x, z, w, d })), floor, wall });
const deco = (rooms: OfficeRoom[], more: Partial<OfficeLayout> = {}, mySeat: string | null = null): OfficeDeco => ({
  layout: { version: 1, rooms, wallItems: [], props: [], spawn: { x: 0.5, z: 0.5, dir: 'D' }, ...more }, mySeat,
});
const gridOf = (d: OfficeDeco): OfficeGrid => buildOfficeGrid(d.layout, officeFurnitureSolids(d.layout.props));
const runs = (grid: OfficeGrid, side: string) => grid.walls.filter((run: OfficeWallRun) => run.side === side).map((run) => [run.line, run.from, run.to, run.room, run.other]);
const rect = (x: number, z: number, w: number, d: number) => ({ x, z, w, d });
const painted = (d: OfficeDeco, r: ReturnType<typeof rect>, from: number, mode: 'join' | 'new' = 'join') => {
  const result = officeFloorPaint(d, r, from, { mode });
  assert.equal(result.ok, true, result.ok ? '' : result.reason);
  return result as Extract<typeof result, { ok: true }>;
};
const erased = (d: OfficeDeco, r: ReturnType<typeof rect>, standers: Array<{ x: number; z: number }> = []) => {
  const result = officeFloorErase(d, r, standers);
  assert.equal(result.ok, true, result.ok ? '' : result.reason);
  return result as Extract<typeof result, { ok: true }>;
};
const item = (kind: OfficeWallItem['kind'], side: OfficeWallItem['side'], line: number, from: number, to: number, id = `${kind}-x`): OfficeWallItem => {
  const shape = OFFICE_WALL_ITEM_SHAPES[kind];
  return { id, kind, side, line, from, to, y0: shape.y0, y1: shape.y1 };
};

test('a dragged rectangle: the two corner cells in any order make the same rectangle', () => {
  assert.deepEqual(officeCellRect(2, 3, 5, 7), { x: 2, z: 3, w: 4, d: 5 });
  assert.deepEqual(officeCellRect(5, 7, 2, 3), { x: 2, z: 3, w: 4, d: 5 });
  assert.deepEqual(officeCellRect(-3, 4, -3, 4), { x: -3, z: 4, w: 1, d: 1 });
});

test('laying floor as a new room: a wall stands by itself where the two rooms meet', () => {
  const start = deco([room('room-1', [[0, 0, 4, 3]])]);
  const made = painted(start, rect(0, 3, 4, 3), -1, 'new');
  assert.deepEqual([made.created, made.room, made.cells, made.lostItems], [true, 1, 12, 0]);
  const rooms = made.deco.layout.rooms;
  assert.equal(rooms[0], start.layout.rooms[0], 'the room that did not change is the same object');
  assert.deepEqual([rooms[1].id, rooms[1].name, rooms[1].rects], ['room-2', '방 2', [{ x: 0, z: 3, w: 4, d: 3 }]]);
  assert.notEqual(rooms[1].floor, rooms[0].floor, 'a new room starts in another colour, so it reads as another room');
  assert.ok(parseOfficeLayout(JSON.parse(JSON.stringify(made.deco.layout))), 'and the result is a layout the file accepts');
  // walls: the border between the two rooms is one run seen from each side; everything else is outer wall
  const grid = gridOf(made.deco);
  assert.deepEqual(runs(grid, 'N'), [[0, 0, 4, 0, -1], [3, 0, 4, 1, 0]]);
  assert.deepEqual(runs(grid, 'S'), [[3, 0, 4, 0, 1], [6, 0, 4, 1, -1]]);
  assert.deepEqual(runs(grid, 'W'), [[0, 0, 3, 0, -1], [0, 3, 6, 1, -1]]);
  assert.equal(officeHits(grid, 2, 3), true, 'a body cannot stand in the wall between them');
});

test('dragging from inside a room widens that room: joined rectangles are one room, with no wall at the seam', () => {
  const start = deco([room('room-1', [[0, 0, 4, 3]])]);
  // out to the east and down past the room: only the bare cells are laid, and the room becomes an L
  const wide = painted(start, rect(2, 1, 5, 4), 0);
  assert.deepEqual([wide.created, wide.room, wide.cells], [false, 0, 5 * 4 - 2 * 2]);
  assert.equal(wide.deco.layout.rooms.length, 1);
  const grid = gridOf(wide.deco);
  for (const [cx, cz] of [[0, 0], [3, 2], [6, 1], [2, 4], [6, 4]]) assert.equal(officeRoomAt(grid, cx, cz), 0, `${cx},${cz}`);
  for (const [cx, cz] of [[4, 0], [1, 3], [7, 2]]) assert.equal(officeRoomAt(grid, cx, cz), -1, `${cx},${cz}`);
  assert.equal(officeHits(grid, 4, 1.5), false, 'walking across the seam is free');
  // the rectangles are rebuilt from the cells: a few, none overlapping, covering exactly the floor
  const rects = wide.deco.layout.rooms[0].rects;
  assert.deepEqual(rects, [{ x: 0, z: 0, w: 4, d: 1 }, { x: 0, z: 1, w: 7, d: 2 }, { x: 2, z: 3, w: 5, d: 2 }]);
  // dragging from inside one room over another never takes the other room's floor
  const two = painted(start, rect(4, 0, 3, 3), -1, 'new').deco;
  const over = painted(two, rect(2, 0, 7, 3), 0);
  assert.equal(over.cells, 2 * 3, 'only the bare cells east of room 2');
  const after = gridOf(over.deco);
  assert.equal(officeRoomAt(after, 5, 1), 1);
  // the bare cells lie beyond room 2 and touch only room 2: they join it, with no wall (they used to become a piece of room 1
  // that nobody in room 1 could walk to, walled off from the room they touch)
  assert.equal(officeRoomAt(after, 8, 1), 1);
  assert.deepEqual([over.room, over.joined, over.walled], [1, [1], []]);
  assert.equal(officeHits(after, 7, 1.5), false, 'no wall between room 2 and the floor laid against it');
});

test('the office grows west and north too (cells go negative), up to 64 cells each way', () => {
  const start = deco([room('room-1', [[0, 0, 4, 3]])]);
  const west = painted(start, rect(-5, -2, 5, 4), 0);
  const grid = gridOf(west.deco);
  assert.deepEqual([grid.x0, grid.z0, grid.w, grid.d], [-5, -2, 9, 5]);
  assert.equal(officeRoomAt(grid, -5, -2), 0);
  assert.ok(parseOfficeLayout(JSON.parse(JSON.stringify(west.deco.layout))));
  // exactly 64 wide is allowed, 65 is not — whichever side it grows on
  assert.equal(officeFloorPaint(start, rect(4, 0, OFFICE_MAX_EXTENT - 4, 1), 0).ok, true);
  assert.deepEqual(officeFloorPaint(start, rect(4, 0, OFFICE_MAX_EXTENT - 3, 1), 0), { ok: false, reason: OFFICE_FLOOR_REFUSAL.extent });
  assert.deepEqual(officeFloorPaint(start, rect(-61, 0, 1, 1), -1), { ok: false, reason: OFFICE_FLOOR_REFUSAL.extent });
  assert.deepEqual(officeFloorPaint(start, rect(0, 3, 1, OFFICE_MAX_EXTENT - 2), 0), { ok: false, reason: OFFICE_FLOOR_REFUSAL.extent });
  // a rectangle from absurdly far away is refused before anything that size is built
  assert.deepEqual(officeFloorPaint(start, rect(0, 0, 4e9, 4e9), 0), { ok: false, reason: OFFICE_FLOOR_REFUSAL.extent });
  assert.deepEqual(officeFloorPaint(start, rect(-1e15, 2e15, 1, 1), -1), { ok: false, reason: OFFICE_FLOOR_REFUSAL.extent });
  assert.deepEqual(officeFloorErase(start, rect(-1e15, -1e15, 4e15, 4e15)), { ok: false, reason: OFFICE_FLOOR_REFUSAL.last });
  // and the file refuses a layout that is larger than that, however it was made
  const huge = JSON.parse(JSON.stringify(start.layout));
  huge.rooms.push({ id: 'far', name: 'far', rects: [{ x: 70, z: 0, w: 2, d: 2 }], floor: '#8a6f5a', wall: '#cfc8ba' });
  assert.equal(parseOfficeLayout(huge), null);
});

test('laying floor is refused whole when there is nothing to lay, too many rooms, or a shape the file would not take', () => {
  const start = deco([room('room-1', [[0, 0, 4, 3]])]);
  assert.deepEqual(officeFloorPaint(start, rect(1, 1, 2, 2), 0), { ok: false, reason: OFFICE_FLOOR_REFUSAL.covered });
  assert.deepEqual(officeFloorPaint(start, rect(1, 1, 2, 2), -1), { ok: false, reason: OFFICE_FLOOR_REFUSAL.covered });
  for (const bad of [rect(0.5, 0, 2, 2), rect(0, 0, 0, 2), rect(0, 0, 2, -1), rect(Number.NaN, 0, 1, 1)]) {
    assert.deepEqual(officeFloorPaint(start, bad, -1), { ok: false, reason: OFFICE_FLOOR_REFUSAL.shape });
    assert.deepEqual(officeFloorErase(start, bad), { ok: false, reason: OFFICE_FLOOR_REFUSAL.shape });
  }
  // the 65th room
  const many = deco(Array.from({ length: OFFICE_MAX_ROOMS }, (_, i) => room(`room-${i + 1}`, [[i % 8 * 2, Math.floor(i / 8) * 2, 1, 1]])));
  assert.deepEqual(officeFloorPaint(many, rect(20, 0, 2, 2), -1), { ok: false, reason: OFFICE_FLOOR_REFUSAL.rooms });
  assert.equal(officeFloorPaint(many, rect(1, 0, 1, 1), 0).ok, true, 'widening an existing room is still fine');
  // a comb with more teeth than a room may have rectangles: lifting every other cell of a long strip
  let comb = deco([room('room-1', [[0, 0, 2 * OFFICE_MAX_RECTS_PER_ROOM + 2, 2]])]);
  for (let i = 0; i < OFFICE_MAX_RECTS_PER_ROOM - 2; i++) comb = erased(comb, rect(1 + i * 2, 1, 1, 1)).deco;
  assert.equal(comb.layout.rooms[0].rects.length, OFFICE_MAX_RECTS_PER_ROOM, 'one strip and the teeth under it');
  assert.deepEqual(officeFloorErase(comb, rect(1 + (OFFICE_MAX_RECTS_PER_ROOM - 2) * 2, 1, 1, 1)), { ok: false, reason: OFFICE_FLOOR_REFUSAL.complex });
});

test('a door goes on the wall between two rooms, a whole cell at a time, and it is the way through', () => {
  const stacked = painted(deco([room('room-1', [[0, 0, 4, 3]])]), rect(0, 3, 4, 3), -1, 'new').deco;
  const closed = gridOf(stacked);
  // no door: the other room cannot be reached — by a path, or by a click that asks for one
  assert.equal(findOfficePath(closed, 1.5, 1.5, 1, 4), null);
  const stuck = createOfficeWalker({ x: 1.5, z: 1.5, dir: 'D' });
  assert.equal(sendOfficeWalker(stuck, closed, 1.5, 4.5), null);
  assert.deepEqual(stuck.path, []);
  // pointing at the floor by the wall snaps a door to the cell under the pointer
  const spot = officeWallSnap(closed, 'door', 1, { x: 2.3, z: 3.3 });
  assert.deepEqual(spot, { side: 'N', line: 3, from: 2, to: 3 });
  assert.deepEqual(officeWallSnap(closed, 'door', 1, { x: 4.4, z: 3.6 }), { side: 'N', line: 3, from: 3, to: 4 }, 'pulled inside the wall at its end');
  // the same wall from the room behind it (that room's south wall): the same door, written from the same side as ever (N) — 3-8a
  assert.deepEqual(officeWallSnap(closed, 'door', 1, { x: 2.3, z: 2.8 }), { side: 'N', line: 3, from: 2, to: 3 });
  // a board is not a door: the floor behind a north wall is the other room's, and a board hangs on the north wall only
  assert.equal(officeWallSnap(closed, 'notice', 2, { x: 2.3, z: 2.8 }), null, 'the floor behind a north wall belongs to the other room: it is not that wall\'s foot');
  assert.equal(officeWallSnap(closed, 'door', 1, { x: 2.3, z: 0.2 }), null, 'an outer wall takes no door');
  assert.equal(officeWallSnap(closed, 'door', 1, { x: 2.3, z: 1.5 }), null, 'the middle of the floor is no wall');
  const added = officeWallItemAdd(stacked, 'door', spot!);
  assert.deepEqual(added.deco.layout.wallItems, [{ id: 'door-1', kind: 'door', side: 'N', line: 3, from: 2, to: 3, y0: 0, y1: 2.2 }]);
  const open = gridOf(added.deco);
  assert.equal(officeHits(open, 2.5, 3), false);
  assert.equal(officeHits(open, 1.5, 3), true, 'beside the door is still wall');
  const path = findOfficePath(open, 1.5, 1.5, 1, 4);
  assert.ok(path && path.some((p) => p.x === 2.5 && p.z === 2.5) && path.some((p) => p.x === 2.5 && p.z === 3.5), 'the path goes through the door cell');
  // and a walker really gets there
  const walker = createOfficeWalker({ x: 1.5, z: 1.5, dir: 'D' });
  assert.deepEqual(sendOfficeWalker(walker, open, 1.5, 4.5), { x: 1.5, z: 4.5 });
  for (let i = 0; i < 600 && (walker.goal || walker.path.length); i++) stepOfficeWalker(walker, open, { x: 0, z: 0 }, 1 / 60);
  assert.deepEqual([walker.x, walker.z], [1.5, 4.5]);
  // a door is written from one side only, but one written from the other side works the same
  const fromNorth = { ...stacked, layout: { ...stacked.layout, wallItems: [item('door', 'S', 3, 2, 3)] } };
  assert.equal(officeHits(gridOf(fromNorth), 2.5, 3), false);
  assert.ok(officeWallItemRun(closed, item('door', 'S', 3, 2, 3)));
  // half a cell off: it is not a place for a door (it would open nothing)
  assert.equal(officeWallItemRun(closed, item('door', 'N', 3, 1.5, 2.5)), null);
  // rooms side by side: the door goes on the west side of the eastern room
  const beside = painted(deco([room('room-1', [[0, 0, 4, 3]])]), rect(4, 0, 3, 3), -1, 'new').deco;
  assert.deepEqual(officeWallSnap(gridOf(beside), 'door', 1, { x: 4.2, z: 1.6 }), { side: 'W', line: 4, from: 1, to: 2 });
});

test('windows and terrace doors go on outer walls only; boards only on a north wall; nothing overlaps on one wall', () => {
  const stacked = painted(deco([room('room-1', [[0, 0, 6, 3]])]), rect(0, 3, 6, 3), -1, 'new').deco;
  const grid = gridOf(stacked);
  // outer walls on all four sides take a window; the wall between the rooms does not
  assert.deepEqual(officeWallSnap(grid, 'window', 2, { x: 3.2, z: 0.3 }), { side: 'N', line: 0, from: 2, to: 4 });
  assert.deepEqual(officeWallSnap(grid, 'window', 2, { x: 0.3, z: 1.3 }), { side: 'W', line: 0, from: 0.5, to: 2.5 }, 'half a cell at a time');
  assert.deepEqual(officeWallSnap(grid, 'window', 2, { x: 5.7, z: 4.4 }), { side: 'E', line: 6, from: 3.5, to: 5.5 });
  assert.deepEqual(officeWallSnap(grid, 'terrace', 1.5, { x: 2.9, z: 5.8 }), { side: 'S', line: 6, from: 2, to: 3.5 });
  assert.equal(officeWallSnap(grid, 'window', 2, { x: 3, z: 3.2 }), null);
  assert.equal(officeWallItemRun(grid, item('window', 'N', 3, 1, 3)), null);
  // boards: the north wall of either room, outer or between rooms; never a side wall or the south kerb
  assert.deepEqual(officeWallSnap(grid, 'notice', 2, { x: 1.2, z: 3.4 }), { side: 'N', line: 3, from: 0, to: 2 });
  assert.deepEqual(officeWallSnap(grid, 'whiteboard', 3.5, { x: 3, z: 0.4 }), { side: 'N', line: 0, from: 1.5, to: 5 });
  assert.equal(officeWallSnap(grid, 'calendar', 1.5, { x: 0.2, z: 1.5 }), null);
  assert.equal(officeWallItemRun(grid, item('calendar', 'S', 6, 1, 2.5)), null);
  assert.equal(officeWallSnap(grid, 'whiteboard', 7, { x: 3, z: 0.4 }), null, 'wider than the wall');
  // overlap: a door and a board on the same wall line collide even though they are written from different sides
  const items = [item('door', 'S', 3, 2, 3, 'door-1'), item('window', 'N', 0, 0, 2, 'window-1')];
  assert.equal(officeWallItemFits(grid, items, item('notice', 'N', 3, 2.5, 4.5)), false);
  assert.equal(officeWallItemFits(grid, items, item('notice', 'N', 3, 3, 5)), true, 'touching is not overlapping');
  assert.equal(officeWallItemFits(grid, items, item('window', 'N', 0, 1.5, 3.5)), false);
  assert.equal(officeWallItemFits(grid, items, item('window', 'N', 0, 0, 2, 'window-1'), 'window-1'), true, 'itself, while being moved');
  assert.equal(officeWallItemFits(grid, items, item('window', 'W', 0, 0, 2)), true, 'another wall');
  assert.equal(officeWallItemFits(grid, items, item('window', 'N', 0, 5, 7)), false, 'past the end of the wall');
  // the first layout's own five things are all where they may be
  const first = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  for (const thing of DEFAULT_OFFICE_LAYOUT.wallItems) assert.ok(officeWallItemFits(first, DEFAULT_OFFICE_LAYOUT.wallItems, thing, thing.id), thing.id);
  assert.equal(officePruneWallItems(first, DEFAULT_OFFICE_LAYOUT.wallItems), DEFAULT_OFFICE_LAYOUT.wallItems, 'nothing to drop: the same list');
});

test('pointing at a wall: its face counts for a wall that faces the camera, and the nearer wall wins', () => {
  const stacked = painted(deco([room('room-1', [[0, 0, 6, 3]])]), rect(0, 3, 6, 3), -1, 'new').deco;
  const grid = gridOf(stacked);
  // a ray from the south, looking down at 50 degrees, that meets the wall between the rooms 1.5 up its face
  const tilt = 50 * Math.PI / 180, dy = -Math.sin(tilt), dz = -Math.cos(tilt);
  const through = (x: number, y: number, z: number) => {
    const back = 10, o = { ox: x, oy: y - dy * back, oz: z - dz * back }, t = o.oy / -dy;
    return { x, z: o.oz + dz * t, ray: { ...o, dx: 0, dy, dz } };
  };
  const face = through(2.2, 1.5, 3);
  assert.ok(face.z < 3 - 1, 'the same ray reaches the floor well behind the wall, in the north room');
  assert.deepEqual(officeWallSnap(grid, 'notice', 2, face), { side: 'N', line: 3, from: 1, to: 3 });
  assert.equal(officeWallSnap(grid, 'notice', 2, { x: face.x, z: face.z }), null, 'without the ray that floor point is no wall');
  // a ray that passes over the low part of the nearer wall's line and hits the far wall's face: the far wall
  const far = through(2.2, 2, 0);
  assert.deepEqual(officeWallSnap(grid, 'notice', 2, far), { side: 'N', line: 0, from: 1, to: 3 });
  // picking what is already there: by its face, or by the floor at its foot
  const items = [item('notice', 'N', 3, 1, 3, 'notice-1'), item('whiteboard', 'N', 0, 1, 4.5, 'whiteboard-1'), item('window', 'W', 0, 1, 3, 'window-1'), item('door', 'N', 3, 4, 5, 'door-1')];
  assert.equal(officePickWallItem(items, through(2, 1.6, 3))?.id, 'notice-1');
  assert.equal(officePickWallItem(items, through(2, 0.3, 3)), null, 'under the board is bare wall');
  assert.equal(officePickWallItem(items, { x: 2, z: 3.4 })?.id, 'notice-1');
  assert.equal(officePickWallItem(items, through(4.5, 1, 3))?.id, 'door-1', 'a door is picked through its opening');
  assert.equal(officePickWallItem(items, { x: 0.3, z: 2 })?.id, 'window-1');
  assert.equal(officePickWallItem(items, { x: 3.4, z: 3.4 }), null);
  assert.equal(officePickWallItem(items, { x: 2, z: 1.5 }), null);
});

test('adding, moving and taking things off a wall: ids count up per kind, an unchanged move is no change', () => {
  const start = officeDefaultDeco();
  const one = officeWallItemAdd(start, 'window', { side: 'W', line: 0, from: 2, to: 4 });
  assert.equal(one.id, 'window-2', 'window-1 is the first layout\'s own');
  assert.deepEqual(one.deco.layout.wallItems.at(-1), { id: 'window-2', kind: 'window', side: 'W', line: 0, from: 2, to: 4, y0: 1.05, y1: 2.4 });
  assert.equal(one.deco.layout.props, start.layout.props, 'nothing else is touched');
  const moved = officeWallItemMove(one.deco, 'window-2', { side: 'E', line: 16, from: 3, to: 5 });
  assert.deepEqual(moved.layout.wallItems.at(-1), { id: 'window-2', kind: 'window', side: 'E', line: 16, from: 3, to: 5, y0: 1.05, y1: 2.4 });
  assert.equal(officeWallItemMove(moved, 'window-2', { side: 'E', line: 16, from: 3, to: 5 }), moved);
  assert.equal(officeWallItemMove(moved, 'nobody', { side: 'E', line: 16, from: 3, to: 5 }), moved);
  // moving keeps the width it had: the first layout's terrace door is 1.4 wide and stays so
  const terrace = start.layout.wallItems[0];
  const spot = officeWallSnap(buildOfficeGrid(start.layout), 'terrace', terrace.to - terrace.from, { x: 8, z: 0.2 })!;
  assert.deepEqual([spot.from, Math.round((spot.to - spot.from) * 10) / 10], [7.5, 1.4]);
  const gone = officeWallItemRemove(moved, 'window-2');
  assert.deepEqual(gone.layout.wallItems, start.layout.wallItems);
  assert.equal(officeWallItemRemove(gone, 'window-2'), gone);
});

test('lifting floor takes the furniture on it and whatever lost its wall, in one step; a room left without floor is gone', () => {
  const props: OfficeProp[] = [
    { id: 'p-1', kind: 'desk', x: 0, z: 0, rot: 0 }, { id: 'p-2', kind: 'chair', x: 0.5, z: 1, rot: 0 },
    { id: 'p-3', kind: 'plant', x: 5, z: 2, rot: 0 }, { id: 'p-4', kind: 'rug', x: 2, z: 3, rot: 0 },
    { id: 'p-5', kind: 'hologram', x: 0, z: 0, rot: 0 },
  ];
  const wallItems = [item('window', 'N', 0, 0, 2, 'window-1'), item('whiteboard', 'N', 0, 2, 5.5, 'whiteboard-1'), item('door', 'N', 3, 4, 5, 'door-1'), item('notice', 'N', 3, 0, 2, 'notice-1')];
  const start = deco([room('room-1', [[0, 0, 6, 3]]), room('room-2', [[0, 3, 6, 4]])], { props, wallItems, spawn: { x: 1.5, z: 2.5, dir: 'D' } }, 'p-2');
  // the west two columns of the north room
  const cut = erased(start, rect(0, 0, 2, 3));
  assert.deepEqual([cut.cells, cut.lostProps, cut.lostItems, cut.lostRooms], [6, 2, 1, 0]);
  assert.deepEqual(cut.deco.layout.props.map((prop) => prop.id), ['p-3', 'p-4', 'p-5'], 'the desk and chair went with the floor; a kind this version does not know is left alone');
  assert.equal(cut.deco.mySeat, null, 'my seat was that chair');
  assert.deepEqual(cut.deco.layout.wallItems.map((thing) => thing.id), ['whiteboard-1', 'door-1', 'notice-1'], 'the window lost its wall; the notice board\'s wall is an outer wall now and still a north wall');
  assert.deepEqual(cut.deco.layout.rooms[0].rects, [{ x: 2, z: 0, w: 4, d: 3 }]);
  assert.equal(cut.deco.layout.rooms[1], start.layout.rooms[1]);
  assert.deepEqual(cut.deco.layout.spawn, { x: 2.5, z: 2.5, dir: 'D' }, 'the place to start from moved to the nearest floor');
  assert.ok(parseOfficeLayout(JSON.parse(JSON.stringify(cut.deco.layout))));
  // a strip across both rooms: half a rug's floor goes, so the rug goes; the door's wall goes, so the door goes
  const strip = erased(start, rect(4, 0, 1, 7));
  assert.deepEqual(strip.deco.layout.props.map((prop) => prop.id), ['p-1', 'p-2', 'p-3', 'p-5']);
  assert.deepEqual(strip.deco.layout.wallItems.map((thing) => thing.id), ['window-1', 'notice-1'], 'the whiteboard spanned the gap');
  assert.equal(strip.deco.mySeat, 'p-2');
  // the whole south room: the room itself is gone, with the door and the board on its wall
  const whole = erased(start, rect(-3, 3, 20, 9));
  assert.deepEqual([whole.cells, whole.lostProps, whole.lostRooms, whole.deco.layout.rooms.length], [24, 1, 1, 1]);
  assert.deepEqual(whole.deco.layout.wallItems.map((thing) => thing.id), ['window-1', 'whiteboard-1']);
  assert.deepEqual(runs(gridOf(whole.deco), 'S'), [[3, 0, 6, 0, -1]]);
  // nothing is changed in what was passed in
  assert.equal(start.layout.props.length, 5);
  assert.equal(start.layout.rooms.length, 2);
});

test('floor is not lifted from under a person, not where there is none, and never all of it', () => {
  const start = deco([room('room-1', [[0, 0, 6, 3]]), room('room-2', [[0, 3, 6, 3]])]);
  assert.deepEqual(officeFloorErase(start, rect(2, 1, 2, 1), [{ x: 3.5, z: 1.5 }]), { ok: false, reason: OFFICE_FLOOR_REFUSAL.stander });
  // the body is wider than a point: standing at the edge of a cell, the next cell is under it too
  assert.deepEqual(officeFloorErase(start, rect(2, 1, 1, 1), [{ x: 3.1, z: 1.5 }]), { ok: false, reason: OFFICE_FLOOR_REFUSAL.stander });
  assert.equal(officeFloorErase(start, rect(2, 1, 1, 1), [{ x: 3.5, z: 1.5 }]).ok, true, 'the next cell over is fine');
  assert.deepEqual(officeFloorErase(start, rect(10, 10, 3, 3)), { ok: false, reason: OFFICE_FLOOR_REFUSAL.bare });
  assert.deepEqual(officeFloorErase(start, rect(-5, -5, 30, 30)), { ok: false, reason: OFFICE_FLOOR_REFUSAL.last });
  // a hole in the middle of a room: the room is cut into rectangles around it
  const hole = erased(start, rect(2, 1, 2, 1));
  assert.deepEqual(hole.deco.layout.rooms[0].rects, [{ x: 0, z: 0, w: 6, d: 1 }, { x: 0, z: 1, w: 2, d: 1 }, { x: 4, z: 1, w: 2, d: 1 }, { x: 0, z: 2, w: 6, d: 1 }]);
  assert.equal(officeHits(gridOf(hole.deco), 3, 1.5), true);
});

test('laying a new room against an outer wall turns it into a wall between rooms: the window there comes off, the board stays', () => {
  const start: OfficeDeco = { layout: { ...DEFAULT_OFFICE_LAYOUT, props: [] }, mySeat: null };
  // a room north of the first room, over the whole width
  const north = painted(start, rect(0, -4, 16, 4), -1, 'new');
  assert.equal(north.lostItems, 2, 'the terrace door and the window');
  assert.deepEqual(north.deco.layout.wallItems.map((thing) => thing.id), ['whiteboard-1', 'notice-1', 'calendar-1']);
  // only half the width: the terrace door (x 2.6–4) is on the part that is now between rooms, the window (14.8–15.8) is not
  const half = painted(start, rect(0, -4, 8, 4), -1, 'new');
  assert.deepEqual(half.deco.layout.wallItems.map((thing) => thing.id), ['notice-1', 'calendar-1', 'window-1'], 'the whiteboard (5–10) spans the place where the wall changes, so it comes off too');
  assert.equal(half.lostItems, 2);
});

test('a file saved before room editing (PR 1-2) is read as it is, and keeps its furniture, colours and seat', () => {
  // exactly what PR 1-2 wrote: one line of JSON with the layout, the room colours and my seat
  const old = '{"version":1,"layout":{"version":1,"rooms":[{"id":"room-1","name":"사무실","rects":[{"x":0,"z":0,"w":16,"d":11}],"floor":"#4b5d7a","wall":"#ece7dc"}],'
    + '"wallItems":[{"id":"terrace-1","kind":"terrace","side":"N","line":0,"from":2.6,"to":4,"y0":0,"y1":2.4},{"id":"whiteboard-1","kind":"whiteboard","side":"N","line":0,"from":5.2,"to":8.8,"y0":0.9,"y1":2.6}],'
    + '"props":[{"id":"p-6","kind":"desk","x":2,"z":4,"rot":2,"tint":"#55597a"},{"id":"p-17","kind":"chair","x":8.5,"z":6,"rot":0},{"id":"p-21","kind":"rug","x":11.5,"z":6,"rot":1}],'
    + '"spawn":{"x":7.5,"z":8.5,"dir":"U"}},"mySeat":"p-17"}';
  const saved = parseOfficeSavedLayout(JSON.parse(old));
  assert.ok(saved);
  assert.equal(JSON.stringify(saved), old, 'nothing is added, dropped or reordered');
  const read = sanitizeOfficeDeco({ layout: saved.layout, mySeat: saved.mySeat });
  assert.equal(read.layout, saved.layout, 'nothing to repair');
  assert.equal(read.mySeat, 'p-17');
  // and it can be edited straight away: a second room and a door, saved in the same shape
  const grown = painted(read, rect(16, 2, 5, 5), -1, 'new').deco;
  const door = officeWallSnap(gridOf(grown), 'door', 1, { x: 16.2, z: 4.5 })!;
  const done = officeWallItemAdd(grown, 'door', door).deco;
  const again = parseOfficeSavedLayout(JSON.parse(JSON.stringify({ version: 1, layout: done.layout, mySeat: done.mySeat })));
  assert.deepEqual(again?.layout, done.layout);
  assert.equal(again?.layout.props.length, 3);
  // the first layout in the code is still the same one room
  assert.equal(officeDefaultDeco().mySeat, DEFAULT_OFFICE_MY_SEAT);
});

// ── aiming at a wall (round 3, piece 3-8a) ──

test('near the end of a wall the thing goes on the wall that was pointed at, not on the one next to it', () => {
  // two rooms side by side: their north walls are one line in two stretches (0–4 and 4–7)
  const beside = gridOf(painted(deco([room('room-1', [[0, 0, 4, 3]])]), rect(4, 0, 3, 3), -1, 'new').deco);
  assert.deepEqual(runs(beside, 'N').map(([line, from, to]) => [line, from, to]), [[0, 0, 4], [0, 4, 7]]);
  // a wall is still taken half a cell past its end (a pointer that slips off the end keeps the wall)…
  assert.deepEqual(officeWallSnap(beside, 'notice', 2, { x: 7.3, z: 0.4 }), { side: 'N', line: 0, from: 5, to: 7 });
  // …but where the pointer is inside one stretch, that stretch has it — on either side of the seam, whichever comes first in the list
  assert.deepEqual(officeWallSnap(beside, 'window', 2, { x: 3.8, z: 0.4 }), { side: 'N', line: 0, from: 2, to: 4 });
  assert.deepEqual(officeWallSnap(beside, 'window', 2, { x: 4.2, z: 0.4 }), { side: 'N', line: 0, from: 4, to: 6 });
  const flipped = { ...beside, walls: [...beside.walls].reverse() };
  assert.deepEqual(officeWallSnap(flipped, 'window', 2, { x: 3.8, z: 0.4 }), { side: 'N', line: 0, from: 2, to: 4 });
  assert.deepEqual(officeWallSnap(flipped, 'window', 2, { x: 4.2, z: 0.4 }), { side: 'N', line: 0, from: 4, to: 6 });
  // the same when it is the wall's face that is pointed at (a line from the camera): both stretches are as near, the one under the pointer wins
  const face = (x: number) => ({ x, z: -1.2, ray: { ox: x, oy: 8, oz: 8, dx: 0, dy: -7, dz: -8 } });
  for (const walls of [beside, flipped]) {
    assert.deepEqual(officeWallSnap(walls, 'window', 2, face(3.8)), { side: 'N', line: 0, from: 2, to: 4 });
    assert.deepEqual(officeWallSnap(walls, 'window', 2, face(4.2)), { side: 'N', line: 0, from: 4, to: 6 });
  }
  // a wall that cannot take the thing is no rival: a board by the corner still goes on the north wall
  assert.deepEqual(officeWallSnap(beside, 'notice', 2, { x: 0.2, z: 0.6 }), { side: 'N', line: 0, from: 0, to: 2 });
});

test('a door goes on the wall between two rooms by the face that is seen — from all four sides — and is written as it always was', () => {
  const stacked = painted(deco([room('room-1', [[0, 0, 4, 3]])]), rect(0, 3, 4, 3), -1, 'new').deco;
  const beside = painted(deco([room('room-1', [[0, 0, 4, 3]])]), rect(4, 0, 3, 3), -1, 'new').deco;
  // the camera stands on the side of the wall whose face it sees, eight cells back and eight up, and looks at the face a cell above the floor
  const views = {
    N: { deco: stacked, ray: { ox: 2.5, oy: 8, oz: 11, dx: 0, dy: -7, dz: -8 }, door: { side: 'N', line: 3, from: 2, to: 3 } },
    S: { deco: stacked, ray: { ox: 2.5, oy: 8, oz: -5, dx: 0, dy: -7, dz: 8 }, door: { side: 'N', line: 3, from: 2, to: 3 } },
    W: { deco: beside, ray: { ox: 12, oy: 8, oz: 1.5, dx: -8, dy: -7, dz: 0 }, door: { side: 'W', line: 4, from: 1, to: 2 } },
    E: { deco: beside, ray: { ox: -4, oy: 8, oz: 1.5, dx: 8, dy: -7, dz: 0 }, door: { side: 'W', line: 4, from: 1, to: 2 } },
  } as const;
  for (const turn of OFFICE_TURNS) {
    // the wall that faces the camera in this view; the floor under the pointer is behind it, in the other room, out of the wall's reach
    const seen = views[officeTurnSideBack(turn, 'N') as keyof typeof views], ray = seen.ray, t = ray.oy / -ray.dy;
    const aim = { x: ray.ox + ray.dx * t, z: ray.oz + ray.dz * t, ray, turn };
    const grid = gridOf(seen.deco);
    assert.equal(officeWallSnap(grid, 'door', 1, { x: aim.x, z: aim.z, turn }), null, 'turn ' + turn + ': the floor under the pointer alone is too far');
    const spot = officeWallSnap(grid, 'door', 1, aim);
    assert.deepEqual(spot, seen.door, 'turn ' + turn);
    // what is written is the same door from the same side (N · W) — the file's shape does not change, and released versions read it
    const added = officeWallItemAdd(seen.deco, 'door', spot!);
    assert.deepEqual(added.deco.layout.wallItems.map((item) => [item.side, item.line, item.from, item.to]), [[seen.door.side, seen.door.line, seen.door.from, seen.door.to]]);
    assert.ok(officeWallItemFits(grid, [], added.deco.layout.wallItems[0]));
    // and the door that is there is picked by the face that is seen, too
    assert.equal(officePickWallItem(added.deco.layout.wallItems, aim)?.id, 'door-1', 'turn ' + turn + ': picked');
  }
  // from the floor on either side of the wall, in any view (the foot of the wall is both rooms')
  for (const turn of OFFICE_TURNS) {
    for (const z of [2.7, 3.3]) assert.deepEqual(officeWallSnap(gridOf(stacked), 'door', 1, { x: 2.5, z, turn }), views.N.door, turn + ' ' + z);
    for (const x of [3.7, 4.3]) assert.deepEqual(officeWallSnap(gridOf(beside), 'door', 1, { x, z: 1.5, turn }), views.W.door, turn + ' ' + x);
  }
});
