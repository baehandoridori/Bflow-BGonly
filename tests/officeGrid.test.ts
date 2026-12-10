import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeWallItem } from '../src/shared/officeLayout.ts';
import { OFFICE_BODY_RADIUS, OFFICE_NORTH_PAD, buildOfficeGrid, officeCellWalkable, officeHits, officeNearestFree, officeRoomAt, officeSegmentHits } from '../src/features/office/domain/officeGrid.ts';
import type { OfficeWallRun } from '../src/features/office/domain/officeGrid.ts';

const room = (id: string, rects: Array<[number, number, number, number]>) => ({ id, name: id, rects: rects.map(([x, z, w, d]) => ({ x, z, w, d })), floor: '#8a6f5a', wall: '#cfc8ba' });
const layout = (rooms: OfficeLayout['rooms'], wallItems: OfficeWallItem[] = []) => ({ rooms, wallItems });
const door = (side: OfficeWallItem['side'], line: number, from: number, to: number): OfficeWallItem => ({ id: `door-${side}-${line}-${from}`, kind: 'door', side, line, from, to, y0: 0, y1: 2.2 });
const runsOf = (runs: readonly OfficeWallRun[], side: string) => runs.filter((run) => run.side === side).map((run) => [run.line, run.from, run.to, run.room, run.other]);
const R = OFFICE_BODY_RADIUS;

test('the first room: 16 by 11 cells of floor, four walls around it, every cell walkable', () => {
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  assert.deepEqual([grid.x0, grid.z0, grid.w, grid.d], [0, 0, 16, 11]);
  assert.equal(grid.cells.every((cell) => cell === 0), true);
  assert.equal(grid.walkable.every((cell) => cell === 1), true);
  assert.deepEqual(runsOf(grid.walls, 'N'), [[0, 0, 16, 0, -1]]);
  assert.deepEqual(runsOf(grid.walls, 'S'), [[11, 0, 16, 0, -1]]);
  assert.deepEqual(runsOf(grid.walls, 'W'), [[0, 0, 11, 0, -1]]);
  assert.deepEqual(runsOf(grid.walls, 'E'), [[16, 0, 11, 0, -1]]);
  // the terrace door and the window are on an outer wall: nothing opens
  assert.equal(grid.openEdges.size, 0);
});

test('a body keeps its radius from the walls, and a little more from the north wall', () => {
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  assert.equal(officeHits(grid, 7.5, 8.5), false);
  // exactly at the radius is still standing room; a hair past it is not
  assert.equal(officeHits(grid, R, 5), false);
  assert.equal(officeHits(grid, R - 0.01, 5), true);
  assert.equal(officeHits(grid, 16 - R, 5), false);
  assert.equal(officeHits(grid, 16 - R + 0.01, 5), true);
  assert.equal(officeHits(grid, 8, 11 - R), false);
  assert.equal(officeHits(grid, 8, 11 - R + 0.01), true);
  assert.equal(officeHits(grid, 8, R + OFFICE_NORTH_PAD), false);
  assert.equal(officeHits(grid, 8, R + OFFICE_NORTH_PAD - 0.01), true);
  // outside the map, and numbers that are not numbers
  assert.equal(officeHits(grid, -3, 5), true);
  assert.equal(officeHits(grid, 8, 40), true);
  assert.equal(officeHits(grid, Number.NaN, 5), true);
});

test('rectangles joined together are one room: no wall where they meet, walls along the outline', () => {
  // an L: 4x2 on top, 2x2 hanging under its left half
  const grid = buildOfficeGrid(layout([room('a', [[0, 0, 4, 2], [0, 2, 2, 2]])]));
  assert.deepEqual([grid.w, grid.d], [4, 4]);
  assert.equal(officeRoomAt(grid, 1, 3), 0);
  assert.equal(officeRoomAt(grid, 3, 3), -1, 'no floor in the notch');
  assert.deepEqual(runsOf(grid.walls, 'N'), [[0, 0, 4, 0, -1]]);
  assert.deepEqual(runsOf(grid.walls, 'S'), [[2, 2, 4, 0, -1], [4, 0, 2, 0, -1]]);
  assert.deepEqual(runsOf(grid.walls, 'E'), [[2, 2, 4, 0, -1], [4, 0, 2, 0, -1]]);
  // walking across the seam is free; stepping into the notch is not
  assert.equal(officeHits(grid, 1, 2), false);
  assert.equal(officeHits(grid, 3, 2.2), true);
  assert.equal(officeCellWalkable(grid, 3, 3), false);
});

test('two rooms side by side: a wall on the border, and a door opens exactly the cells it covers', () => {
  const rooms = [room('a', [[0, 0, 4, 4]]), room('b', [[4, 0, 3, 4]])];
  const closed = buildOfficeGrid(layout(rooms));
  assert.deepEqual(runsOf(closed.walls, 'E').filter((run) => run[3] === 0), [[4, 0, 4, 0, 1]], 'a\'s east wall borders b');
  assert.deepEqual(runsOf(closed.walls, 'W').filter((run) => run[3] === 1), [[4, 0, 4, 1, 0]], 'and b\'s west wall borders a');
  assert.equal(officeHits(closed, 4, 1.5), true, 'a body cannot straddle the wall');
  assert.equal(officeHits(closed, 4 - R, 1.5), false);

  const open = buildOfficeGrid(layout(rooms, [door('E', 4, 1, 2)]));
  assert.equal(open.openEdges.size, 1);
  assert.equal(officeHits(open, 4, 1.5), false, 'through the door');
  assert.equal(officeSegmentHits(open, 3.5, 1.5, 4.5, 1.5), false);
  assert.equal(officeHits(open, 4, 2.5), true, 'beside the door is still wall');
  assert.equal(officeHits(open, 4, 1.2), true, 'a shoulder past the door frame hits it');
  // a door that covers only half a cell opens nothing; one on an outer wall opens nothing
  assert.equal(buildOfficeGrid(layout(rooms, [door('E', 4, 1.5, 2)])).openEdges.size, 0);
  assert.equal(buildOfficeGrid(layout(rooms, [door('N', 0, 1, 2)])).openEdges.size, 0);
  // the same door written from the other room's side
  assert.equal(officeHits(buildOfficeGrid(layout(rooms, [door('W', 4, 1, 2)])), 4, 1.5), false);
});

test('rooms stacked north and south: the wall between them keeps the extra room on its south face', () => {
  const rooms = [room('north', [[0, 0, 3, 3]]), room('south', [[0, 3, 3, 3]])];
  const grid = buildOfficeGrid(layout(rooms, [door('S', 3, 1, 2)]));
  assert.equal(officeHits(grid, 1.5, 3), false, 'through the door');
  assert.equal(officeHits(grid, 0.5, 3 + R + OFFICE_NORTH_PAD - 0.01), true, 'the south room keeps the pad from its north wall');
  assert.equal(officeHits(grid, 0.5, 3 + R + OFFICE_NORTH_PAD), false);
  assert.equal(officeHits(grid, 0.5, 3 - R), false, 'the north room stands right up to its south wall');
});

test('furniture blocks: the body, the cell under it, and the nearest free spot beside it', () => {
  const solid = { x0: 4, z0: 4, x1: 6, z1: 5 };
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, [solid]);
  assert.equal(officeHits(grid, 5, 4.5), true);
  assert.equal(officeHits(grid, 4 - R, 4.5), false, 'touching is not hitting');
  assert.equal(officeHits(grid, 4 - R + 0.01, 4.5), true);
  assert.equal(officeCellWalkable(grid, 4, 4), false);
  assert.equal(officeCellWalkable(grid, 5, 4), false);
  assert.equal(officeCellWalkable(grid, 3, 4), true);
  assert.deepEqual(officeNearestFree(grid, 4.4, 4.5), { x: 3.5, z: 4.5 });
  assert.equal(officeNearestFree(grid, 40, 40, 1.6), null, 'nothing within reach');
});

test('a layout without floor still makes a map (one empty cell), so nothing downstream divides by zero', () => {
  const grid = buildOfficeGrid(layout([]));
  assert.deepEqual([grid.w, grid.d, grid.cells[0], grid.walls.length], [1, 1, -1, 0]);
  assert.equal(officeHits(grid, 0.5, 0.5), true);
  assert.equal(officeNearestFree(grid, 0.5, 0.5), null);
});
