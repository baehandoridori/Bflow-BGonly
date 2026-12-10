import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OFFICE_MAX_RECTS_PER_ROOM, parseOfficeSavedLayout } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp, OfficeRoom, OfficeWallItem } from '../src/shared/officeLayout.ts';
import { sanitizeOfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { officeFurnitureSolids } from '../src/features/office/domain/officeFurniture.ts';
import { buildOfficeGrid, officeEdgePassable, officeHits, officeRoomAt } from '../src/features/office/domain/officeGrid.ts';
import type { OfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { createOfficeWalker, sendOfficeWalker, stepOfficeWalker } from '../src/features/office/domain/officeMove.ts';
import { findOfficePath } from '../src/features/office/domain/officePath.ts';
import {
  OFFICE_FLOOR_REFUSAL, OFFICE_MERGE_REFUSAL, officeFloorErase, officeFloorPaint, officeRoomNeighbors, officeRoomsMerge,
} from '../src/features/office/domain/officeRooms.ts';
import type { OfficeFloorPaintOptions } from '../src/features/office/domain/officeRooms.ts';

// Floor laid so that it touches floor that is already there joins that room: no wall appears, and the two are one space.
// Only floor that touches nothing is a new room. Rooms that are already split are merged on request — never by just reading a file.

const room = (id: string, rects: Array<[number, number, number, number]>, floor = '#8a6f5a', wall = '#cfc8ba'): OfficeRoom => ({ id, name: id, rects: rects.map(([x, z, w, d]) => ({ x, z, w, d })), floor, wall });
const deco = (rooms: OfficeRoom[], more: Partial<OfficeLayout> = {}, mySeat: string | null = null): OfficeDeco => ({
  layout: { version: 1, rooms, wallItems: [], props: [], spawn: { x: 0.5, z: 0.5, dir: 'D' }, ...more }, mySeat,
});
const gridOf = (d: OfficeDeco): OfficeGrid => buildOfficeGrid(d.layout, officeFurnitureSolids(d.layout.props));
const rect = (x: number, z: number, w: number, d: number) => ({ x, z, w, d });
const painted = (d: OfficeDeco, r: ReturnType<typeof rect>, from: number, options?: OfficeFloorPaintOptions) => {
  const result = officeFloorPaint(d, r, from, options);
  assert.equal(result.ok, true, result.ok ? '' : result.reason);
  return result as Extract<typeof result, { ok: true }>;
};
const merged = (d: OfficeDeco, keep: number, absorb: number) => {
  const result = officeRoomsMerge(d, keep, absorb);
  assert.equal(result.ok, true, result.ok ? '' : result.reason);
  return result as Extract<typeof result, { ok: true }>;
};
/** walk a character from one spot to another the way a click does; true when it arrives */
function walks(grid: OfficeGrid, from: { x: number; z: number }, to: { x: number; z: number }): boolean {
  const walker = createOfficeWalker({ ...from, dir: 'D' });
  if (!sendOfficeWalker(walker, grid, to.x, to.z)) return false;
  for (let i = 0; i < 4000 && (walker.goal || walker.path.length); i++) stepOfficeWalker(walker, grid, { x: 0, z: 0 }, 1 / 60);
  return Math.abs(walker.x - to.x) < 1e-6 && Math.abs(walker.z - to.z) < 1e-6;
}
/** hold a direction key until the character stops moving; where it ends up */
function held(grid: OfficeGrid, from: { x: number; z: number }, input: { x: number; z: number }, seconds = 3): { x: number; z: number } {
  const walker = createOfficeWalker({ ...from, dir: 'D' });
  for (let i = 0; i < seconds * 60; i++) stepOfficeWalker(walker, grid, input, 1 / 60);
  return { x: walker.x, z: walker.z };
}

test('floor laid on bare ground against a room joins that room: one room, no wall, and a body walks straight across', () => {
  const start = deco([room('room-1', [[0, 0, 4, 3]])]);
  const more = painted(start, rect(0, 3, 4, 3), -1);
  assert.deepEqual([more.created, more.room, more.cells, more.lostItems, more.walled], [false, 0, 12, 0, []]);
  assert.deepEqual(more.deco.layout.rooms.map((item) => [item.id, item.rects]), [['room-1', [{ x: 0, z: 0, w: 4, d: 6 }]]]);
  assert.equal(more.deco.layout.rooms[0].floor, start.layout.rooms[0].floor, 'the same floor colour: nothing says "another room"');
  const grid = gridOf(more.deco);
  assert.deepEqual(grid.walls.filter((run) => run.other >= 0), [], 'no wall between rooms anywhere');
  assert.equal(officeHits(grid, 2, 3), false, 'standing on the seam');
  assert.equal(walks(grid, { x: 1.5, z: 1.5 }, { x: 2.5, z: 4.5 }), true);
  assert.deepEqual(held(grid, { x: 1.5, z: 1.5 }, { x: 0, z: 1 }).z > 5, true, 'the down key carries on into the new floor');
  // overlapping the room instead of just touching it: the same — only the bare cells are laid
  const over = painted(start, rect(2, 1, 5, 4), -1, { start: { x: 6, z: 4 } });
  assert.deepEqual([over.created, over.room, over.cells], [false, 0, 5 * 4 - 2 * 2]);
  assert.equal(over.deco.layout.rooms.length, 1);
  // touching nothing: a new room, in another colour
  const apart = painted(start, rect(6, 0, 2, 2), -1);
  assert.deepEqual([apart.created, apart.room, apart.walled], [true, 1, []]);
  assert.deepEqual([apart.deco.layout.rooms[1].id, apart.deco.layout.rooms[1].name], ['room-2', '방 2']);
  assert.notEqual(apart.deco.layout.rooms[1].floor, start.layout.rooms[0].floor);
  // touching only at a corner is not touching: nobody could step across a corner
  const corner = painted(start, rect(4, 3, 2, 2), -1);
  assert.equal(corner.created, true);
  assert.equal(findOfficePath(gridOf(corner.deco), 3.5, 2.5, 4, 3), null);
});

test('floor that touches two rooms joins the one on the side the drag started from; the wall to the other one stays, and is reported', () => {
  // a on the west, b on the east, two bare columns between them
  const start = deco([room('a', [[0, 0, 4, 4]]), room('b', [[6, 0, 4, 4]], '#b08b63')]);
  const fromWest = painted(start, rect(4, 0, 2, 4), -1, { start: { x: 4, z: 0 } });
  assert.deepEqual([fromWest.created, fromWest.room, fromWest.walled], [false, 0, [1]]);
  const west = gridOf(fromWest.deco);
  assert.equal(officeRoomAt(west, 5, 2), 0);
  assert.equal(officeHits(west, 4, 1.5), false, 'no wall on the side it joined');
  assert.equal(officeHits(west, 6, 1.5), true, 'the wall to the other room stands');
  assert.equal(findOfficePath(west, 0.5, 0.5, 8, 2), null);
  // the same rectangle dragged from its east end joins the east room
  const fromEast = painted(start, rect(4, 0, 2, 4), -1, { start: { x: 5, z: 3 } });
  assert.deepEqual([fromEast.room, fromEast.walled], [1, [0]]);
  assert.equal(officeHits(gridOf(fromEast.deco), 4, 1.5), true);
  assert.equal(officeHits(gridOf(fromEast.deco), 6, 1.5), false);
  // started inside a room it always widens that room, whatever else it touches
  const fromInside = painted(start, rect(3, 0, 3, 4), 0, { start: { x: 3, z: 0 } });
  assert.deepEqual([fromInside.created, fromInside.room, fromInside.cells, fromInside.walled], [false, 0, 8, [1]]);
  // a single bare column between two rooms, started where it touches both: the longer contact wins, then the earlier room
  const tight = (east: [number, number, number, number]) => deco([room('a', [[0, 0, 4, 4]]), room('b', [east])]);
  assert.equal(painted(tight([5, 0, 4, 2]), rect(4, 0, 1, 4), -1).room, 0, 'a touches four cells, b two');
  assert.equal(painted(tight([5, 0, 4, 4]), rect(4, 0, 1, 4), -1).room, 0, 'equal: the room earlier in the list');
  const swapped = deco([room('b', [[5, 0, 4, 4]]), room('a', [[0, 0, 4, 4]])]);
  assert.equal(painted(swapped, rect(4, 0, 1, 4), -1).deco.layout.rooms[0].id, 'b');
  assert.equal(painted(swapped, rect(4, 0, 1, 4), -1).room, 0);
  // without a start cell the rectangle's first corner stands in for it
  assert.equal(painted(start, rect(4, 0, 2, 4), -1).room, 0);
});

test('"new room" is still there for when a wall is wanted: the laid cells are a room of their own wherever the drag started', () => {
  const start = deco([room('room-1', [[0, 0, 4, 3]])]);
  const below = painted(start, rect(0, 3, 4, 3), -1, { mode: 'new' });
  assert.deepEqual([below.created, below.room, below.walled], [true, 1, [0]]);
  assert.equal(officeHits(gridOf(below.deco), 2, 3), true);
  const fromInside = painted(start, rect(2, 1, 4, 2), 0, { mode: 'new' });
  assert.deepEqual([fromInside.created, fromInside.room, fromInside.cells], [true, 1, 4]);
  assert.deepEqual(fromInside.deco.layout.rooms[0], start.layout.rooms[0], 'the room it started in is not widened');
  assert.deepEqual(officeFloorPaint(start, rect(1, 1, 2, 2), -1, { mode: 'new' }), { ok: false, reason: OFFICE_FLOOR_REFUSAL.covered });
});

test('rooms that are already split are merged on request: the wall is gone, the kept room gives its name and colours, furniture and seat stay', () => {
  const props: OfficeProp[] = [{ id: 'p-1', kind: 'desk', x: 0, z: 0, rot: 0 }, { id: 'p-2', kind: 'chair', x: 0.5, z: 4, rot: 0 }];
  const item = (id: string, kind: OfficeWallItem['kind'], side: OfficeWallItem['side'], line: number, from: number, to: number): OfficeWallItem => ({ id, kind, side, line, from, to, y0: kind === 'door' ? 0 : 1, y1: kind === 'door' ? 2.2 : 2.4 });
  const wallItems = [item('window-1', 'window', 'N', 0, 0, 2), item('door-1', 'door', 'N', 3, 4, 5), item('notice-1', 'notice', 'N', 3, 0, 2), item('window-2', 'window', 'W', 0, 3.5, 5.5), item('door-2', 'door', 'W', 6, 0, 1)];
  const start = deco(
    [room('north', [[0, 0, 6, 3]], '#8a6f5a', '#cfc8ba'), room('south', [[0, 3, 6, 4]], '#b08b63', '#ece7dc'), room('east', [[6, 0, 3, 7]], '#4b5d7a', '#c3cbdc')],
    { props, wallItems, spawn: { x: 1.5, z: 2.5, dir: 'D' } }, 'p-2',
  );
  assert.deepEqual([officeRoomNeighbors(start.layout.rooms, 0), officeRoomNeighbors(start.layout.rooms, 2), officeRoomNeighbors(start.layout.rooms, 9)], [[1, 2], [0, 1], []]);
  const one = merged(start, 0, 1);
  assert.deepEqual([one.room, one.cells, one.lostItems], [0, 24, 2]);
  const rooms = one.deco.layout.rooms;
  assert.deepEqual(rooms.map((entry) => [entry.id, entry.name, entry.floor, entry.wall]), [['north', 'north', '#8a6f5a', '#cfc8ba'], ['east', 'east', '#4b5d7a', '#c3cbdc']]);
  assert.deepEqual(rooms[0].rects, [{ x: 0, z: 0, w: 6, d: 7 }]);
  assert.equal(rooms[1], start.layout.rooms[2], 'a room that was not part of it is the same object');
  assert.deepEqual(one.deco.layout.wallItems.map((entry) => entry.id), ['window-1', 'window-2', 'door-2'], 'the door and the board on the wall that went are taken off; the outer windows and the other door stay');
  assert.equal(one.deco.layout.props, start.layout.props);
  assert.equal(one.deco.layout.spawn, start.layout.spawn);
  assert.equal(one.deco.mySeat, 'p-2');
  const grid = gridOf(one.deco);
  assert.equal(officeHits(grid, 2.5, 3), false, 'where the wall was');
  assert.equal(walks(grid, { x: 1.5, z: 2.5 }, { x: 4.5, z: 5.5 }), true);
  assert.ok(parseOfficeSavedLayout(JSON.parse(JSON.stringify({ version: 1, layout: one.deco.layout, mySeat: one.deco.mySeat }))));
  // the other way round: the south room's name and colours, in the earlier place of the two in the list
  const other = merged(start, 1, 0);
  assert.deepEqual(other.deco.layout.rooms.map((entry) => [entry.id, entry.floor]), [['south', '#b08b63'], ['east', '#4b5d7a']]);
  assert.equal(other.room, 0);
  // a door between the merged pair and a third room keeps working: the wall it is on is still a wall between rooms
  assert.equal(officeHits(gridOf(one.deco), 6, 0.5), false);
  // refusals: itself, a room that is not there, rooms that do not touch (or touch only at a corner)
  for (const [keep, absorb] of [[0, 0], [0, 5], [-1, 0], [0.5, 1]]) assert.deepEqual(officeRoomsMerge(start, keep, absorb), { ok: false, reason: OFFICE_MERGE_REFUSAL.pick });
  const far = deco([room('a', [[0, 0, 3, 3]]), room('b', [[5, 0, 3, 3]]), room('c', [[3, 3, 2, 2]])]);
  assert.deepEqual(officeRoomsMerge(far, 0, 1), { ok: false, reason: OFFICE_MERGE_REFUSAL.apart });
  assert.deepEqual(officeRoomsMerge(far, 0, 2), { ok: false, reason: OFFICE_MERGE_REFUSAL.apart }, 'corners only');
  // a shape with more rectangles than a room may have is refused whole
  const teeth: Array<[number, number, number, number]> = [[0, 0, 2 * OFFICE_MAX_RECTS_PER_ROOM, 1]];
  for (let i = 0; i < OFFICE_MAX_RECTS_PER_ROOM - 1; i++) teeth.push([i * 2, 1, 1, 1]);
  const comb = deco([room('comb', teeth), room('step', [[0, 2, 2, 1]])]);
  assert.deepEqual(officeRoomsMerge(comb, 0, 1), { ok: false, reason: OFFICE_FLOOR_REFUSAL.complex });
  // nothing is changed in what was passed in
  assert.equal(start.layout.rooms.length, 3);
  assert.equal(start.layout.wallItems.length, 5);
});

test('rooms written overlapping in an old file: merging never hands a cell to a third room', () => {
  // b lies over part of c's rectangle and owns those cells because it comes first; a is listed last
  const start = deco([room('b', [[4, 0, 4, 4]]), room('c', [[6, 0, 6, 4]]), room('a', [[0, 0, 4, 4]])]);
  const before = gridOf(start);
  assert.deepEqual([officeRoomAt(before, 7, 1), officeRoomAt(before, 9, 1)], [0, 1]);
  const one = merged(start, 2, 0);
  assert.deepEqual(one.deco.layout.rooms.map((entry) => entry.id), ['a', 'c'], 'the merged room takes the earlier place');
  const after = gridOf(one.deco);
  assert.deepEqual([officeRoomAt(after, 1, 1), officeRoomAt(after, 7, 1), officeRoomAt(after, 9, 1)], [0, 0, 1], 'b\'s cells went to a, not to c');
});

test('a room cut in two is still one room; floor laid back between the pieces joins them with no wall; a room with no floor left is gone', () => {
  const start = deco([room('room-1', [[0, 0, 9, 3]]), room('room-2', [[0, 3, 9, 2]], '#b08b63')]);
  const cut = officeFloorErase(start, rect(4, 0, 1, 3));
  assert.equal(cut.ok, true);
  if (!cut.ok) return;
  assert.deepEqual(cut.deco.layout.rooms[0].rects, [{ x: 0, z: 0, w: 4, d: 3 }, { x: 5, z: 0, w: 4, d: 3 }], 'two pieces, one room: one name, one colour');
  const apart = gridOf(cut.deco);
  assert.deepEqual([officeRoomAt(apart, 1, 1), officeRoomAt(apart, 7, 1)], [0, 0]);
  assert.equal(findOfficePath(apart, 1.5, 1.5, 7, 1), null);
  // laid back from the bare strip: both sides are the same room, so it simply closes up
  const back = painted(cut.deco, rect(4, 0, 1, 3), -1);
  assert.deepEqual([back.created, back.room, back.walled], [false, 0, [1]]);
  assert.deepEqual(back.deco.layout.rooms[0].rects, [{ x: 0, z: 0, w: 9, d: 3 }]);
  assert.equal(walks(gridOf(back.deco), { x: 1.5, z: 1.5 }, { x: 7.5, z: 1.5 }), true);
  // every cell of a room lifted: the room is taken out of the list, and the one that is left cannot be emptied
  const gone = officeFloorErase(start, rect(0, 3, 9, 2));
  assert.equal(gone.ok && gone.lostRooms, 1);
  assert.deepEqual(gone.ok && gone.deco.layout.rooms.map((entry) => entry.id), ['room-1']);
  assert.deepEqual(gone.ok && officeFloorErase(gone.deco, rect(0, 0, 9, 3)), { ok: false, reason: OFFICE_FLOOR_REFUSAL.last });
});

// ─── the layout that showed the problem (a copy of the saved file: one office, and floor laid next to it that became "방 2") ───

const FIXTURE = readFileSync(new URL('./fixtures/office/layout-split-rooms-2026-12.json', import.meta.url), 'utf8').trim();

test('the saved layout with the split floor: it is read exactly as it was written, and reading alone merges nothing', () => {
  const saved = parseOfficeSavedLayout(JSON.parse(FIXTURE));
  assert.ok(saved);
  assert.equal(JSON.stringify(saved), FIXTURE, 'nothing is added, dropped or reordered');
  const read = sanitizeOfficeDeco({ layout: saved.layout, mySeat: saved.mySeat });
  assert.equal(read.layout, saved.layout, 'nothing to repair');
  assert.deepEqual(read.layout.rooms.map((entry) => entry.id), ['room-1', 'room-2'], 'still two rooms');
  assert.equal(read.mySeat, 'p-17');
  // the trouble, as it was: the corridor (room 1) and the strip south of it (room 2) look joined but nobody gets across
  const grid = gridOf(read);
  assert.deepEqual([officeRoomAt(grid, 3, 12), officeRoomAt(grid, 3, 13), officeRoomAt(grid, 5, 12)], [0, 1, 1]);
  assert.equal(findOfficePath(grid, 3.5, 12.5, 3, 13), null);
  assert.ok(held(grid, { x: 3.5, z: 12.5 }, { x: 0, z: 1 }).z < 13, 'the down key stops at the line');
  assert.ok(held(grid, { x: 3.5, z: 12.5 }, { x: 1, z: 0 }).x < 5, 'and so does the right key');
});

test('the saved layout with the split floor: one merge, and the two rooms are one space to walk in', () => {
  const saved = parseOfficeSavedLayout(JSON.parse(FIXTURE));
  assert.ok(saved);
  const one = merged({ layout: saved.layout, mySeat: saved.mySeat }, 0, 1);
  const layout = one.deco.layout, grid = gridOf(one.deco);
  assert.deepEqual(layout.rooms.map((entry) => [entry.id, entry.name, entry.floor, entry.wall]), [['room-1', '사무실', '#8a6f5a', '#cfc8ba']]);
  assert.deepEqual(grid.walls.filter((run) => run.other >= 0), [], 'no wall between rooms is left');
  assert.equal(one.lostItems, 0);
  assert.equal(layout.wallItems, saved.layout.wallItems, 'everything on the walls stays');
  assert.equal(layout.props, saved.layout.props);
  assert.equal(one.deco.mySeat, 'p-17');
  // every pair of floor cells that touch can be stepped between — nothing blocks inside the one room
  for (let cz = grid.z0; cz < grid.z0 + grid.d; cz++) for (let cx = grid.x0; cx < grid.x0 + grid.w; cx++) {
    if (officeRoomAt(grid, cx, cz) < 0) continue;
    if (officeRoomAt(grid, cx - 1, cz) >= 0) assert.equal(officeEdgePassable(grid, cx, cz, true), true, `${cx},${cz} west`);
    if (officeRoomAt(grid, cx, cz - 1) >= 0) assert.equal(officeEdgePassable(grid, cx, cz, false), true, `${cx},${cz} north`);
  }
  // the keys that were stopped now go through, and a click in what was room 2 is walked to from the place the office starts at
  assert.ok(held(grid, { x: 3.5, z: 12.5 }, { x: 0, z: 1 }).z > 13.5);
  assert.ok(held(grid, { x: 3.5, z: 12.5 }, { x: 1, z: 0 }).x > 11);
  assert.equal(walks(grid, { x: layout.spawn.x, z: layout.spawn.z }, { x: 10.5, z: 13.5 }), true);
  assert.equal(walks(grid, { x: -0.5, z: 13.5 }, { x: layout.spawn.x, z: layout.spawn.z }), true, 'and back the other way');
  // saved and read again: the same, byte for byte
  const written = JSON.stringify({ version: 1, layout, mySeat: one.deco.mySeat });
  const again = parseOfficeSavedLayout(JSON.parse(written));
  assert.deepEqual(again?.layout, layout);
  assert.equal(JSON.stringify(again), written);
  assert.equal(sanitizeOfficeDeco({ layout: again!.layout, mySeat: again!.mySeat }).layout, again!.layout);
});

test('the saved layout with the split floor, in the decorating panel: one press merges, one undo takes it back, and the gap beside it is filled by a press', () => {
  const saved = parseOfficeSavedLayout(JSON.parse(FIXTURE));
  assert.ok(saved);
  const initial: OfficeDeco = { layout: saved.layout, mySeat: saved.mySeat }, writes: OfficeDeco[] = [];
  const store = new OfficeDecoStore({ initial, canEdit: true, onCommit: (next) => { writes.push(next); } });
  store.setOn(true);
  assert.equal(store.getState().edit.roomIndex, 0, 'the office is the picked room as decorating opens');
  store.mergeRoom(1);
  assert.equal(store.getState().deco.layout.rooms.length, 1);
  assert.equal(writes.length, 1, 'saved once');
  assert.equal(officeHits(store.getGrid(), 3.5, 13), false);
  assert.equal(store.getState().edit.message, '합쳤어요: 방 2 → 사무실. 사이 벽이 없어졌습니다. 되돌리기로 취소할 수 있어요.');
  // the one bare cell wedged between them (x 1, z 12): a press on it with the floor tool lays it
  store.setTool('floor');
  store.pointerDown({ x: 1.5, z: 12.5 }); store.pointerUp();
  assert.equal(officeRoomAt(store.getGrid(), 1, 12), 0);
  assert.equal(store.getState().edit.message, '이어 붙였어요: 사무실(1칸).');
  store.undo(); store.undo();
  assert.equal(store.getState().deco, initial, 'both steps back: the file as it was');
});
