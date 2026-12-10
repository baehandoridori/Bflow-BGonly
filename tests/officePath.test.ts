import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeWallItem } from '../src/shared/officeLayout.ts';
import { buildOfficeGrid, officeHits } from '../src/features/office/domain/officeGrid.ts';
import { findOfficePath, officeCanStep } from '../src/features/office/domain/officePath.ts';

const room = (id: string, x: number, z: number, w: number, d: number) => ({ id, name: id, rects: [{ x, z, w, d }], floor: '#8a6f5a', wall: '#cfc8ba' });
const door = (side: OfficeWallItem['side'], line: number, from: number, to: number): OfficeWallItem => ({ id: 'door', kind: 'door', side, line, from, to, y0: 0, y1: 2.2 });

test('in an empty room the path is the fewest steps, diagonals included, and never holds the starting cell', () => {
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  assert.deepEqual(findOfficePath(grid, 7.5, 8.5, 7, 8), []);
  assert.deepEqual(findOfficePath(grid, 7.5, 8.5, 9, 8), [{ x: 8.5, z: 8.5 }, { x: 9.5, z: 8.5 }]);
  const diagonal = findOfficePath(grid, 2.5, 2.5, 6, 6);
  assert.deepEqual(diagonal, [{ x: 3.5, z: 3.5 }, { x: 4.5, z: 4.5 }, { x: 5.5, z: 5.5 }, { x: 6.5, z: 6.5 }]);
  const far = findOfficePath(grid, 0.5, 0.5, 15, 10);
  assert.equal(far?.length, 15, 'Chebyshev distance: max(15, 10)');
  assert.equal(findOfficePath(grid, 7.5, 8.5, 16, 8), null, 'outside the room');
  assert.equal(findOfficePath(grid, 7.5, 8.5, -1, 8), null);
});

test('furniture is walked around, never cut across its corner', () => {
  const solid = { x0: 4, z0: 3, x1: 5, z1: 6 };
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, [solid]);
  // straight through is blocked
  assert.equal(officeCanStep(grid, 3, 4, 1, 0), false);
  // the diagonal past the corner (3,2) -> (4,3) would clip the cabinet: both side cells must be open
  assert.equal(officeCanStep(grid, 3, 2, 1, 1), false);
  assert.equal(officeCanStep(grid, 3, 2, 1, 0), true);
  const path = findOfficePath(grid, 3.5, 4.5, 5, 4);
  assert.ok(path && path.length > 2, 'a detour');
  let from = { x: 3.5, z: 4.5 };
  for (const step of path) {
    assert.equal(officeHits(grid, step.x, step.z), false, JSON.stringify(step));
    assert.equal(officeHits(grid, (from.x + step.x) / 2, (from.z + step.z) / 2), false, `between ${JSON.stringify(from)} and ${JSON.stringify(step)}`);
    from = step;
  }
  assert.deepEqual(path.at(-1), { x: 5.5, z: 4.5 });
});

test('another room is reached only through its door; without one there is no path', () => {
  const rooms = [room('a', 0, 0, 4, 4), room('b', 4, 0, 4, 4)];
  assert.equal(findOfficePath(buildOfficeGrid({ rooms, wallItems: [] }), 1.5, 1.5, 6, 1), null);
  const grid = buildOfficeGrid({ rooms, wallItems: [door('E', 4, 3, 4)] });
  const path = findOfficePath(grid, 1.5, 0.5, 6, 0);
  assert.ok(path);
  const crossing = path.findIndex((step) => step.x > 4);
  assert.deepEqual([path[crossing - 1], path[crossing]], [{ x: 3.5, z: 3.5 }, { x: 4.5, z: 3.5 }], 'the border is crossed straight through the door cell');
  // no diagonal squeezes past the door frame
  assert.equal(officeCanStep(grid, 3, 2, 1, 1), false);
  assert.equal(officeCanStep(grid, 3, 3, 1, 0), true);
  assert.equal(officeCanStep(grid, 3, 2, 1, 0), false);
});

test('starting off-centre: if the straight line to the first cell clips something, the walker first centres itself', () => {
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, [{ x0: 4, z0: 4, x1: 5, z1: 5 }]);
  // from the cell's centre the first step goes straight down
  assert.deepEqual(findOfficePath(grid, 3.5, 3.5, 3, 5), [{ x: 3.5, z: 4.5 }, { x: 3.5, z: 5.5 }]);
  // standing in the same cell but leaning over the cabinet's corner: a straight line down would clip it
  assert.equal(officeHits(grid, 3.95, 3.7), false, 'a free spot');
  assert.deepEqual(findOfficePath(grid, 3.95, 3.7, 3, 5), [{ x: 3.5, z: 3.5 }, { x: 3.5, z: 4.5 }, { x: 3.5, z: 5.5 }]);
});

test('standing beside furniture where the own cell\'s centre is blocked: the path leaves through the nearest free cell', () => {
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, [{ x0: 4.5, z0: 4, x1: 5.5, z1: 5 }]);
  assert.equal(officeHits(grid, 4.2, 4.5), false, 'the spot itself is free');
  const path = findOfficePath(grid, 4.2, 4.5, 8, 4);
  assert.ok(path);
  assert.deepEqual(path[0], { x: 3.5, z: 4.5 });
  assert.deepEqual(path.at(-1), { x: 8.5, z: 4.5 });
  for (const step of path) assert.equal(officeHits(grid, step.x, step.z), false, JSON.stringify(step));
});
