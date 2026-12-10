import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, OFFICE_TEXEL } from '../src/shared/officeLayout.ts';
import type { OfficeProp } from '../src/shared/officeLayout.ts';
import {
  OFFICE_FURNITURE, OFFICE_FURNITURE_KINDS, OFFICE_SEAT_FACES, officeFurniture, officeFurnitureSolids, officePropRect, officePropSize,
  officePropSolid, officePropTint, officeSeats,
} from '../src/features/office/domain/officeFurniture.ts';
import { officeCabinetPixels, officeGridPixels, officePlantPixels, officeRugPixels, officeScreenPixels, officeShelfPixels } from '../src/features/office/domain/officeFurnitureArt.ts';
import { buildOfficeGrid, officeCellWalkable, officeHits } from '../src/features/office/domain/officeGrid.ts';
import { findOfficePath } from '../src/features/office/domain/officePath.ts';
import { OFFICE_SEAT_REACH } from '../src/features/office/domain/officeInput.ts';
import { OFFICE_FURNITURE_BUILDERS } from '../src/features/office/render/officeFurnitureMesh.ts';

const prop = (kind: string, x: number, z: number, rot: OfficeProp['rot'] = 0, id = 'p-1'): OfficeProp => ({ id, kind, x, z, rot });
/** The four sides of a rectangle, to a millionth of a cell (0.02 margins do not add up exactly in binary). */
function sides(actual: { x0: number; z0: number; x1: number; z1: number } | null, expected: [number, number, number, number], note?: string): void {
  assert.ok(actual, note);
  assert.deepEqual([actual.x0, actual.z0, actual.x1, actual.z1].map((v) => Math.round(v * 1e6) / 1e6), expected, note);
}

test('nine furniture templates, each with a name, a footprint, colours and a way to draw it', () => {
  assert.deepEqual(OFFICE_FURNITURE_KINDS, ['desk', 'chair', 'sofa', 'table', 'shelf', 'cabinet', 'partition', 'plant', 'rug']);
  assert.deepEqual(Object.keys(OFFICE_FURNITURE).sort(), [...OFFICE_FURNITURE_KINDS].sort());
  assert.deepEqual(OFFICE_FURNITURE_KINDS.map((kind) => OFFICE_FURNITURE[kind].name), ['책상', '의자', '소파', '탁자', '책장', '수납장', '칸막이', '화분', '러그']);
  assert.deepEqual(OFFICE_FURNITURE_KINDS.map((kind) => `${OFFICE_FURNITURE[kind].w}x${OFFICE_FURNITURE[kind].d}`), ['2x1', '1x1', '3x1', '1x1', '2x1', '2x1', '2x1', '1x1', '4x4']);
  for (const kind of OFFICE_FURNITURE_KINDS) {
    const template = OFFICE_FURNITURE[kind];
    assert.equal(template.kind, kind);
    assert.ok(template.colors.length >= 3, kind);
    for (const colour of template.colors) assert.match(colour, /^#[0-9a-f]{6}$/, kind);
    // the table and the drawing go together: a template with no builder would be an invisible obstacle
    assert.equal(typeof OFFICE_FURNITURE_BUILDERS[kind], 'function', kind);
  }
  assert.deepEqual(Object.keys(OFFICE_FURNITURE_BUILDERS).sort(), [...OFFICE_FURNITURE_KINDS].sort());
  // only the chair seats, only the plant stands upright, only the rug is walked over
  assert.deepEqual(OFFICE_FURNITURE_KINDS.filter((kind) => OFFICE_FURNITURE[kind].seat), ['chair']);
  assert.deepEqual(OFFICE_FURNITURE_KINDS.filter((kind) => OFFICE_FURNITURE[kind].upright), ['plant']);
  assert.deepEqual(OFFICE_FURNITURE_KINDS.filter((kind) => OFFICE_FURNITURE[kind].solid === null), ['rug']);
  // an unknown kind, an inherited name, a non-string: no template
  for (const unknown of ['bed', 'toString', 'constructor', '__proto__', '', 3, null, undefined]) assert.equal(officeFurniture(unknown), null, String(unknown));
  assert.equal(officePropTint({ kind: 'desk' }), '#d8b98f');
  assert.equal(officePropTint({ kind: 'desk', tint: '#55597a' }), '#55597a');
});

test('turning a piece turns the cells it takes: 2x1 becomes 1x2 on odd turns', () => {
  assert.deepEqual([0, 1, 2, 3].map((rot) => officePropSize({ kind: 'desk', rot: rot as OfficeProp['rot'] })), [{ w: 2, d: 1 }, { w: 1, d: 2 }, { w: 2, d: 1 }, { w: 1, d: 2 }]);
  assert.deepEqual([0, 1].map((rot) => officePropSize({ kind: 'sofa', rot: rot as OfficeProp['rot'] })), [{ w: 3, d: 1 }, { w: 1, d: 3 }]);
  assert.deepEqual([0, 1, 2, 3].map((rot) => officePropSize({ kind: 'chair', rot: rot as OfficeProp['rot'] })), Array(4).fill({ w: 1, d: 1 }));
  assert.deepEqual(officePropRect(prop('desk', 2, 4, 0)), { x0: 2, z0: 4, x1: 4, z1: 5 });
  assert.deepEqual(officePropRect(prop('desk', 2.5, 4, 1)), { x0: 2.5, z0: 4, x1: 3.5, z1: 6 });
  assert.deepEqual(officePropRect(prop('rug', 11.5, 6)), { x0: 11.5, z0: 6, x1: 15.5, z1: 10 });
  assert.equal(officePropSize({ kind: 'bed', rot: 0 }), null);
  assert.equal(officePropRect(prop('bed', 1, 1)), null);
});

test('what blocks the way: the whole footprint, a thin strip that turns with the partition, a core, or nothing', () => {
  sides(officePropSolid(prop('desk', 2, 4)), [2.02, 4.02, 3.98, 4.98]);
  sides(officePropSolid(prop('desk', 2, 4, 1)), [2.02, 4.02, 2.98, 5.98], 'turned: 1x2');
  sides(officePropSolid(prop('partition', 4, 2, 0)), [4.02, 2.4, 5.98, 2.6], 'a strip across the middle');
  sides(officePropSolid(prop('partition', 4, 2, 1)), [4.4, 2.02, 4.6, 3.98], 'turned: the strip runs north to south');
  sides(officePropSolid(prop('chair', 3, 3)), [3.2, 3.2, 3.8, 3.8]);
  sides(officePropSolid(prop('table', 3, 3)), [3.05, 3.05, 3.95, 3.95]);
  assert.equal(officePropSolid(prop('rug', 3, 3)), null, 'a rug is walked over');
  assert.equal(officePropSolid(prop('bed', 3, 3)), null, 'an unknown kind blocks nothing');
  assert.equal(officeFurnitureSolids([prop('desk', 2, 4), prop('rug', 3, 3), prop('bed', 1, 1), prop('plant', 0, 0)]).length, 2);
});

test('furniture changes the collision map and the route at once', () => {
  const empty = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  assert.equal(officeHits(empty, 3, 4.5), false);
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, officeFurnitureSolids(DEFAULT_OFFICE_LAYOUT.props));
  assert.equal(officeHits(grid, 3, 4.5), true, 'inside a desk');
  assert.equal(officeCellWalkable(grid, 2, 4), false);
  assert.equal(officeHits(grid, 13.5, 7.5), false, 'a rug does not block');
  // the first spot is free, and the walk to the seat goes round the desks
  const { spawn } = DEFAULT_OFFICE_LAYOUT;
  assert.equal(officeHits(grid, spawn.x, spawn.z), false);
  const seat = officeSeats(DEFAULT_OFFICE_LAYOUT.props).find((item) => item.id === DEFAULT_OFFICE_MY_SEAT);
  assert.deepEqual(seat, { id: 'p-17', x: 9, z: 6.5, face: 'U' });
  const path = findOfficePath(grid, spawn.x, spawn.z, 9, 7);
  assert.ok(path && path.length > 0, 'a way to the cell in front of my seat');
  assert.ok(Math.hypot(9.5 - seat!.x, 7.5 - seat!.z) < OFFICE_SEAT_REACH, 'and from there the seat is within reach');
  // a wall of desks across the room cuts the route
  const wall = Array.from({ length: 8 }, (_, i) => prop('desk', i * 2, 5, 0, `w-${i}`));
  const cut = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, officeFurnitureSolids(wall));
  assert.equal(findOfficePath(cut, 7.5, 8.5, 7, 2), null);
});

test('seats: one per chair, at its middle, facing the way the chair was turned', () => {
  assert.deepEqual(OFFICE_SEAT_FACES, ['U', 'L', 'D', 'R']);
  const seats = officeSeats([prop('chair', 2, 3, 0, 'a'), prop('chair', 4.5, 3, 1, 'b'), prop('chair', 6, 3, 2, 'c'), prop('chair', 8, 3, 3, 'd'), prop('desk', 0, 0, 0, 'e'), prop('bed', 1, 1, 0, 'f')]);
  assert.deepEqual(seats, [
    { id: 'a', x: 2.5, z: 3.5, face: 'U' }, { id: 'b', x: 5, z: 3.5, face: 'L' }, { id: 'c', x: 6.5, z: 3.5, face: 'D' }, { id: 'd', x: 8.5, z: 3.5, face: 'R' },
  ]);
  assert.equal(officeSeats(DEFAULT_OFFICE_LAYOUT.props).length, 6);
});

test('the temporary art is drawn 32 dots to a cell, to the size of the face it goes on', () => {
  assert.equal(OFFICE_TEXEL, 32);
  const sizes = (px: { w: number; h: number }) => [px.w, px.h];
  assert.deepEqual(sizes(officeScreenPixels()), [28, 17], 'a 0.86 x 0.52 cell screen');
  assert.deepEqual(sizes(officeShelfPixels('#7d6858')), [61, 70], 'a 1.9 x 2.2 cell shelf front');
  assert.deepEqual(sizes(officeCabinetPixels('#d8b98f')), [61, 27]);
  assert.deepEqual(sizes(officeRugPixels('#4b4a6a')), [128, 128], 'four cells each way');
  assert.deepEqual(sizes(officePlantPixels('#b9684a')), [32, 48], 'the same size as a person');
  assert.deepEqual(sizes(officeGridPixels()), [32, 32], 'one cell, tiled');
  const opaque = (px: { data: Uint8ClampedArray }) => { let n = 0; for (let i = 3; i < px.data.length; i += 4) if (px.data[i] === 255) n += 1; return n; };
  // faces that go on boxes have no holes; the plant is a cut-out with an outline
  for (const px of [officeScreenPixels(), officeShelfPixels('#7d6858'), officeCabinetPixels('#d8b98f'), officeRugPixels('#4b4a6a')]) assert.equal(opaque(px), px.w * px.h);
  const plant = officePlantPixels('#b9684a');
  assert.ok(opaque(plant) > 300 && opaque(plant) < 32 * 48, `a cut-out (${opaque(plant)})`);
  // the colour picked goes into the picture
  assert.notDeepEqual(Array.from(officeRugPixels('#4b4a6a').data), Array.from(officeRugPixels('#3c6f49').data));
  assert.notDeepEqual(Array.from(officePlantPixels('#b9684a').data), Array.from(officePlantPixels('#55597a').data));
  assert.notDeepEqual(Array.from(officeShelfPixels('#7d6858').data), Array.from(officeShelfPixels('#55597a').data));
  // the grid is two half-transparent lines and a half-cell dot; the rest is clear
  const grid = officeGridPixels();
  let lines = 0, clear = 0;
  for (let i = 3; i < grid.data.length; i += 4) { if (grid.data[i] === 0) clear += 1; else if (grid.data[i] === 128) lines += 1; }
  assert.deepEqual([lines, clear], [63, 32 * 32 - 64]);
});

test('a picture I drew is furniture too: its id says how many cells it takes; standing it blocks a slim strip, laid flat it is walked over', () => {
  assert.equal('art-s11-1' in OFFICE_FURNITURE, false, 'not in the table: there is one per picture');
  const stand = officeFurniture('art-s21-4')!, floor = officeFurniture('art-f21-4')!;
  assert.deepEqual([stand.name, stand.w, stand.d, stand.solid, stand.upright, stand.colors.length], ['세운 그림', 2, 1, 'slim', true, 0]);
  assert.deepEqual([floor.name, floor.w, floor.d, floor.solid, floor.upright, floor.colors.length], ['바닥 그림', 2, 1, null, undefined, 0]);
  assert.equal(officeFurniture('art-s21-9'), stand, 'one template per kind and size');
  assert.deepEqual([officeFurniture('art-s12-1')!.w, officeFurniture('art-s12-1')!.d], [1, 1], 'a tall standing picture still stands on one cell');
  assert.deepEqual([officeFurniture('art-f12-1')!.w, officeFurniture('art-f12-1')!.d], [1, 2]);
  for (const id of ['art-s13-1', 'art-x11-1', 'art-s11-0', 'art-', 'art']) assert.equal(officeFurniture(id), null, id);
  // a floor picture turns like a rug; a standing one never does
  assert.deepEqual(officePropSize(prop('art-f21-1', 0, 0, 1)), { w: 1, d: 2 });
  assert.deepEqual(officePropSize(prop('art-s21-1', 0, 0, 0)), { w: 2, d: 1 });
  assert.equal(officePropSolid(prop('art-f22-1', 3, 3)), null);
  sides(officePropSolid(prop('art-s11-1', 3, 3)), [3.2, 3.3, 3.8, 3.7], 'one cell wide: a little narrower than the cell, thin front to back');
  sides(officePropSolid(prop('art-s22-1', 3, 3)), [3.2, 3.3, 4.8, 3.7], 'two cells wide');
  // it blocks the way like any other piece
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, officeFurnitureSolids([prop('art-s21-1', 4, 4), prop('art-f22-1', 8, 4)]));
  assert.equal(officeHits(grid, 5, 4.5), true);
  assert.equal(officeHits(grid, 5, 4.1, 0.05), false, 'the cell behind the strip is free');
  assert.equal(officeHits(grid, 9, 5), false, 'a floor picture is walked over');
});
