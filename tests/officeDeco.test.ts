import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, parseOfficeLayout } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp } from '../src/shared/officeLayout.ts';
import {
  OFFICE_FLOOR_SWATCHES, OFFICE_HISTORY_LIMIT, OFFICE_SEAT_SET, OFFICE_WALL_SWATCHES, emptyOfficeHistory, officeDecoAdd, officeDecoDropFloorArt, officeDecoMySeat,
  officeDecoPatchProp, officeDecoRemove, officeDecoRoomColor, officeDecoRoomPattern, officeDefaultDeco, officeDragSpot, officeHistoryPush, officeHistoryRedo,
  officeDecoSeatName, officeDecoSeatOwner, officeDecoSeated, officeHistoryUndo, officePartsBox, officePickProp, officePlaceOrigin, officePlaceParts, officePlaceShape, officePropFits, officePropOnFloor,
  officeRotatedProp, officeSeatOf, officeSnapHalf, sanitizeOfficeDeco,
} from '../src/features/office/domain/officeDeco.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { officeFurnitureSolids, officeSeats } from '../src/features/office/domain/officeFurniture.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';

const prop = (kind: string, x: number, z: number, rot: OfficeProp['rot'] = 0, id = 'p-1'): OfficeProp => ({ id, kind, x, z, rot });
const empty: OfficeLayout = { ...DEFAULT_OFFICE_LAYOUT, props: [] };
const grid = buildOfficeGrid(empty);
/** Two rooms side by side: 6x6 and, to its east, 4x6. */
const twoRooms: OfficeLayout = {
  ...empty,
  rooms: [
    { id: 'a', name: '큰 방', rects: [{ x: 0, z: 0, w: 6, d: 6 }], floor: '#8a6f5a', wall: '#cfc8ba' },
    { id: 'b', name: '작은 방', rects: [{ x: 6, z: 0, w: 4, d: 6 }], floor: '#4b5d7a', wall: '#ece7dc' },
  ],
  wallItems: [],
};

test('pieces snap to half a cell', () => {
  // never -0: the file writes it as 0, and what was saved would not read back the same
  assert.deepEqual([0, 0.2, 0.25, 0.3, 0.74, 0.75, 3.49, -0.2, -0.3].map(officeSnapHalf), [0, 0, 0.5, 0.5, 0.5, 1, 3.5, 0, -0.5]);
});

test('where a piece may go: on the floor of one room, clear of other pieces and of people standing; a rug may overlap anything', () => {
  const desk = prop('desk', 4, 4, 0, 'desk');
  assert.equal(officePropFits(grid, [], prop('desk', 0, 0)), true, 'right in the corner');
  assert.equal(officePropFits(grid, [], prop('desk', 14, 10)), true, 'the far corner');
  // off the floor
  for (const [x, z] of [[14.5, 10], [-0.5, 3], [3, -0.5], [3, 10.5], [16, 3], [3, 11]]) assert.equal(officePropFits(grid, [], prop('desk', x, z)), false, `${x},${z}`);
  assert.equal(officePropFits(grid, [], prop('rug', 12.5, 6)), false, 'a rug hanging over the edge');
  assert.equal(officePropFits(grid, [], prop('bed', 3, 3)), false, 'an unknown kind');
  assert.equal(officePropFits(grid, [], prop('desk', Number.NaN, 3)), false);
  // other pieces: touching is fine, sharing floor is not — half a cell of overlap is enough
  assert.equal(officePropFits(grid, [desk], prop('desk', 6, 4)), true, 'side by side');
  assert.equal(officePropFits(grid, [desk], prop('desk', 4, 5)), true, 'back to back');
  assert.equal(officePropFits(grid, [desk], prop('desk', 5.5, 4)), false);
  assert.equal(officePropFits(grid, [desk], prop('chair', 4.5, 4.5)), false);
  assert.equal(officePropFits(grid, [desk], prop('desk', 4, 4)), false, 'the same spot');
  assert.equal(officePropFits(grid, [desk], prop('desk', 4.5, 4, 0, 'desk'), { skipId: 'desk' }), true, 'a piece does not block its own move');
  // a turned piece is checked by the cells it takes turned
  assert.equal(officePropFits(grid, [desk], prop('desk', 3, 3, 1)), true, '1x2 standing west of it');
  assert.equal(officePropFits(grid, [desk], prop('desk', 4, 3, 1)), false);
  // people standing (not the ones seated — those are left out by the caller)
  assert.equal(officePropFits(grid, [], prop('desk', 4, 4), { standers: [{ x: 5, z: 4.5 }] }), false, 'under the desk');
  assert.equal(officePropFits(grid, [], prop('desk', 4, 4), { standers: [{ x: 6.1, z: 4.5 }] }), false, 'within the margin');
  assert.equal(officePropFits(grid, [], prop('desk', 4, 4), { standers: [{ x: 6.3, z: 4.5 }] }), true);
  assert.equal(officePropFits(grid, [], prop('desk', 4, 4), { standers: [] }), true);
  // a rug goes under furniture and people, and furniture goes onto a rug
  const rug = prop('rug', 3, 3, 0, 'rug');
  assert.equal(officePropFits(grid, [desk], rug, { standers: [{ x: 5, z: 5 }] }), true);
  assert.equal(officePropFits(grid, [rug], prop('desk', 4, 4)), true);
  assert.equal(officePropFits(grid, [rug], prop('rug', 4, 4)), true, 'rugs overlap too');
});

test('a piece stays inside one room: it cannot straddle the wall between two', () => {
  const two = buildOfficeGrid(twoRooms);
  assert.equal(officePropOnFloor(two, prop('desk', 4, 2)), true);
  assert.equal(officePropOnFloor(two, prop('desk', 6, 2)), true, 'wholly in the second room');
  assert.equal(officePropOnFloor(two, prop('desk', 5, 2)), false, 'one cell in each room');
  assert.equal(officePropOnFloor(two, prop('desk', 5.5, 2)), false);
  assert.equal(officePropFits(two, [], prop('rug', 4, 1)), false, 'not even a rug');
});

test('a seat set puts a desk and a chair face to face in 2x2 cells, a different way round for each of the four turns', () => {
  const at = (rot: OfficeProp['rot']) => officePlaceParts(officePlaceShape(OFFICE_SEAT_SET, rot)!, { x: 4, z: 4 });
  assert.deepEqual(at(0), [{ kind: 'desk', x: 4, z: 4, rot: 0 }, { kind: 'chair', x: 4.5, z: 5, rot: 0 }], 'chair to the south');
  assert.deepEqual(at(1), [{ kind: 'desk', x: 4, z: 4, rot: 1 }, { kind: 'chair', x: 5, z: 4.5, rot: 1 }], 'chair to the east');
  assert.deepEqual(at(2), [{ kind: 'chair', x: 4.5, z: 4, rot: 2 }, { kind: 'desk', x: 4, z: 5, rot: 2 }], 'chair to the north');
  assert.deepEqual(at(3), [{ kind: 'chair', x: 4, z: 4.5, rot: 3 }, { kind: 'desk', x: 5, z: 4, rot: 3 }], 'chair to the west');
  for (const rot of [0, 1, 2, 3] as const) {
    const shape = officePlaceShape(OFFICE_SEAT_SET, rot)!, parts = at(rot);
    assert.deepEqual([shape.w, shape.d], [2, 2]);
    // the two never overlap, they fill the 2x2 box exactly, and the chair looks at the desk
    assert.deepEqual(officePartsBox(parts), { x0: 4, z0: 4, x1: 6, z1: 6 });
    const placed = officeDecoAdd({ layout: empty, mySeat: null }, parts).deco.layout.props;
    assert.equal(officePropFits(grid, [placed[0]], parts[1]), true, `turn ${rot}`);
    const seat = officeSeats(placed)[0], desk = placed.find((item) => item.kind === 'desk')!;
    const ahead = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] }[seat.face];
    const size = rot % 2 ? { w: 1, d: 2 } : { w: 2, d: 1 };
    const lookAt = { x: seat.x + ahead[0], z: seat.z + ahead[1] };
    assert.ok(lookAt.x > desk.x && lookAt.x < desk.x + size.w && lookAt.z > desk.z && lookAt.z < desk.z + size.d, `turn ${rot}: the chair faces the desk`);
  }
  // the colour picked goes to the desk; the chair keeps its own
  assert.deepEqual(officePlaceShape(OFFICE_SEAT_SET, 0, '#55597a')!.parts, [{ kind: 'desk', x: 0, z: 0, rot: 0, tint: '#55597a' }, { kind: 'chair', x: 0.5, z: 1, rot: 0 }]);
});

test('placing: the thing follows the pointer by its middle, snapped to half a cell and kept on the map', () => {
  const desk = officePlaceShape('desk', 0)!;
  assert.deepEqual(desk, { parts: [{ kind: 'desk', x: 0, z: 0, rot: 0 }], w: 2, d: 1 });
  assert.deepEqual(officePlaceOrigin(grid, desk, { x: 5.1, z: 4.6 }), { x: 4, z: 4 });
  assert.deepEqual(officePlaceOrigin(grid, desk, { x: 5.3, z: 4.8 }), { x: 4.5, z: 4.5 });
  assert.deepEqual(officePlaceOrigin(grid, desk, { x: -3, z: 40 }), { x: 0, z: 10 }, 'pulled back onto the map');
  assert.deepEqual(officePlaceOrigin(grid, officePlaceShape(OFFICE_SEAT_SET, 0)!, { x: 15.9, z: 0.1 }), { x: 14, z: 0 });
  assert.deepEqual(officePlaceShape('desk', 1), { parts: [{ kind: 'desk', x: 0, z: 0, rot: 1 }], w: 1, d: 2 });
  assert.deepEqual(officePlaceShape('desk', 0, '#8a6f5a')!.parts[0].tint, '#8a6f5a');
  // an upright picture is never turned
  assert.deepEqual(officePlaceShape('plant', 3), { parts: [{ kind: 'plant', x: 0, z: 0, rot: 0 }], w: 1, d: 1 });
  assert.equal(officePlaceShape('bed', 0), null);
  assert.equal(officePlaceShape('toString', 0), null);
  // dragging keeps the grabbed point under the pointer, snapped and on the map
  assert.deepEqual(officeDragSpot(grid, { kind: 'desk', rot: 0 }, 6.2, 3.3), { x: 6, z: 3.5 });
  assert.deepEqual(officeDragSpot(grid, { kind: 'desk', rot: 0 }, 15.4, 12), { x: 14, z: 10 });
  assert.deepEqual(officeDragSpot(grid, { kind: 'desk', rot: 1 }, 15.4, 12), { x: 15, z: 9 });
  assert.equal(officeDragSpot(grid, { kind: 'bed', rot: 0 }, 1, 1), null);
});

test('turning a placed piece keeps its middle (to half a cell) and swaps the cells it takes', () => {
  assert.deepEqual(officeRotatedProp(grid, prop('desk', 4, 4, 0)), { id: 'p-1', kind: 'desk', x: 4.5, z: 3.5, rot: 1 });
  assert.deepEqual(officeRotatedProp(grid, prop('desk', 4.5, 3.5, 1)), { id: 'p-1', kind: 'desk', x: 4, z: 4, rot: 2 });
  assert.deepEqual(officeRotatedProp(grid, prop('chair', 4.5, 3, 3)), { id: 'p-1', kind: 'chair', x: 4.5, z: 3, rot: 0 }, 'four turns come round');
  assert.deepEqual(officeRotatedProp(grid, prop('sofa', 0, 0, 0)), { id: 'p-1', kind: 'sofa', x: 1, z: 0, rot: 1 }, 'kept on the map at the edge');
  assert.equal(officeRotatedProp(grid, prop('plant', 4, 4)), null, 'an upright picture always faces the screen');
  assert.equal(officeRotatedProp(grid, prop('bed', 4, 4)), null);
  // the tint and anything else on the piece comes along
  assert.equal(officeRotatedProp(grid, { ...prop('desk', 4, 4), tint: '#55597a' })?.tint, '#55597a');
});

test('picking: furniture before the rug under it, and the piece placed last before the others', () => {
  const props = [prop('rug', 2, 2, 0, 'rug'), prop('desk', 3, 3, 0, 'desk'), prop('rug', 4, 2, 0, 'rug-2')];
  assert.equal(officePickProp(props, 3.5, 3.5)?.id, 'desk');
  assert.equal(officePickProp(props, 2.5, 5.5)?.id, 'rug');
  assert.equal(officePickProp(props, 5.5, 5.5)?.id, 'rug-2', 'the rug on top');
  assert.equal(officePickProp(props, 12, 9), null);
  assert.equal(officePickProp([prop('bed', 3, 3)], 3.5, 3.5), null);
});

test('the first layout fits its own rules: every piece is known, on the floor, and overlaps nothing', () => {
  const { layout, mySeat } = officeDefaultDeco();
  assert.equal(layout, DEFAULT_OFFICE_LAYOUT);
  assert.equal(mySeat, DEFAULT_OFFICE_MY_SEAT);
  for (const item of layout.props) assert.equal(officePropFits(grid, layout.props, item, { skipId: item.id, standers: [layout.spawn] }), true, item.id);
  assert.equal(sanitizeOfficeDeco({ layout, mySeat }).layout, layout, 'nothing to drop');
});

test('edits give a new value and leave the old one as it was', () => {
  const start: OfficeDeco = { layout: empty, mySeat: null };
  const added = officeDecoAdd(start, [{ kind: 'desk', x: 4, z: 4, rot: 0 }, { kind: 'chair', x: 4.5, z: 5, rot: 0 }]);
  assert.deepEqual(added.ids, ['p-1', 'p-2']);
  assert.deepEqual(added.deco.layout.props, [{ id: 'p-1', kind: 'desk', x: 4, z: 4, rot: 0 }, { id: 'p-2', kind: 'chair', x: 4.5, z: 5, rot: 0 }]);
  assert.equal(start.layout.props.length, 0);
  assert.equal(added.deco.layout.rooms, start.layout.rooms, 'the rooms are shared, not copied');
  // new ids go past the biggest in use, whatever was removed in between
  const more = officeDecoAdd(officeDecoRemove(added.deco, 'p-1'), [{ kind: 'plant', x: 1, z: 1, rot: 0 }]);
  assert.deepEqual(more.ids, ['p-3']);
  assert.deepEqual(officeDecoAdd(officeDefaultDeco(), [{ kind: 'plant', x: 1, z: 1, rot: 0 }]).ids, ['p-21']);
  // moving, turning, tinting
  const moved = officeDecoPatchProp(added.deco, 'p-1', { x: 6, z: 2, rot: 1, tint: '#55597a' });
  assert.deepEqual(moved.layout.props[0], { id: 'p-1', kind: 'desk', x: 6, z: 2, rot: 1, tint: '#55597a' });
  assert.equal(moved.layout.props[1], added.deco.layout.props[1]);
  assert.equal(officeDecoPatchProp(added.deco, 'nobody', { x: 1 }), added.deco);
  // my seat: a chair only; removing it clears it
  const mine = officeDecoMySeat(added.deco, 'p-2');
  assert.equal(mine.mySeat, 'p-2');
  assert.equal(mine.layout, added.deco.layout, 'the layout itself did not change');
  assert.equal(officeDecoMySeat(added.deco, 'p-1'), added.deco, 'a desk is no seat');
  assert.equal(officeDecoMySeat(added.deco, 'nobody'), added.deco);
  assert.equal(officeDecoRemove(mine, 'p-2').mySeat, null);
  assert.equal(officeDecoRemove(mine, 'p-1').mySeat, 'p-2');
  assert.equal(officeDecoRemove(mine, 'nobody'), mine);
  // room colours: lower-case #rrggbb only, a room that exists only
  const painted = officeDecoRoomColor(start, 0, 'floor', '#4b5d7a');
  assert.equal(painted.layout.rooms[0].floor, '#4b5d7a');
  assert.equal(painted.layout.rooms[0].wall, '#cfc8ba');
  assert.equal(start.layout.rooms[0].floor, '#8a6f5a');
  assert.equal(painted.layout.props, start.layout.props);
  assert.equal(officeDecoRoomColor(painted, 0, 'wall', '#ece7dc').layout.rooms[0].wall, '#ece7dc');
  for (const bad of ['#4B5D7A', 'red', '#fff', '', '#4b5d7a00']) assert.equal(officeDecoRoomColor(start, 0, 'floor', bad), start, bad);
  assert.equal(officeDecoRoomColor(start, 1, 'floor', '#4b5d7a'), start);
  assert.equal(officeDecoRoomColor(start, 0, 'floor', '#8a6f5a'), start, 'the same colour is no change');
  assert.equal(officeDecoRoomColor({ layout: twoRooms, mySeat: null }, 1, 'wall', '#4b4a6a').layout.rooms[1].wall, '#4b4a6a');
  // eight swatches each, the first of each being the first room's colours
  assert.deepEqual([OFFICE_FLOOR_SWATCHES.length, OFFICE_WALL_SWATCHES.length], [8, 8]);
  assert.deepEqual([OFFICE_FLOOR_SWATCHES[0], OFFICE_WALL_SWATCHES[0]], [DEFAULT_OFFICE_LAYOUT.rooms[0].floor, DEFAULT_OFFICE_LAYOUT.rooms[0].wall]);
});

test('undo and redo remember the furniture and the room colours as one', () => {
  let history = emptyOfficeHistory<OfficeDeco>();
  const a: OfficeDeco = { layout: empty, mySeat: null };
  assert.equal(officeHistoryUndo(history, a), null);
  assert.equal(officeHistoryRedo(history, a), null);
  const b = officeDecoAdd(a, [{ kind: 'desk', x: 4, z: 4, rot: 0 }]).deco;
  history = officeHistoryPush(history, a);
  const c = officeDecoRoomColor(b, 0, 'floor', '#4b5d7a');
  history = officeHistoryPush(history, b);
  // back twice, forward twice
  const back1 = officeHistoryUndo(history, c)!;
  assert.equal(back1.state, b);
  const back2 = officeHistoryUndo(back1.history, back1.state)!;
  assert.equal(back2.state, a);
  assert.equal(officeHistoryUndo(back2.history, back2.state), null);
  const again1 = officeHistoryRedo(back2.history, back2.state)!;
  assert.equal(again1.state, b);
  const again2 = officeHistoryRedo(again1.history, again1.state)!;
  assert.equal(again2.state, c);
  assert.equal(again2.state.layout.rooms[0].floor, '#4b5d7a');
  assert.equal(again2.state.layout.props.length, 1);
  assert.equal(officeHistoryRedo(again2.history, again2.state), null);
  // a new edit after going back forgets what could be redone
  const forked = officeHistoryPush(back1.history, back1.state);
  assert.deepEqual([forked.past.length, forked.future.length], [2, 0]);
  // the oldest steps are forgotten past the limit
  let long = emptyOfficeHistory<number>();
  for (let i = 0; i < OFFICE_HISTORY_LIMIT + 5; i++) long = officeHistoryPush(long, i);
  assert.equal(long.past.length, OFFICE_HISTORY_LIMIT);
  assert.equal(long.past[0], 5);
  assert.equal(officeHistoryUndo(long, -1)!.state, OFFICE_HISTORY_LIMIT + 4);
});

test('a layout read from a file: pieces off the floor are dropped, my seat must be a chair, and an unknown kind is kept but never drawn or in the way', () => {
  const layout: OfficeLayout = {
    ...empty,
    props: [prop('desk', 4, 4, 0, 'a'), prop('hammock', 6, 6, 0, 'b'), prop('chair', 4.5, 5, 0, 'c'), prop('sofa', 15, 3, 0, 'd'), prop('toString', 1, 1, 0, 'e'), prop('rug', 20, 20, 0, 'f')],
  };
  const clean = sanitizeOfficeDeco({ layout, mySeat: 'c' });
  // the hammock and the piece with an inherited name are of no kind this version knows: kept in the list, so that saving
  // again does not delete what a newer version placed
  assert.deepEqual(clean.layout.props.map((item) => item.id), ['a', 'b', 'c', 'e']);
  assert.equal(clean.mySeat, 'c');
  // ...and skipped by everything that draws, blocks, picks or checks room: they are not there as far as the room goes
  assert.equal(officePickProp(clean.layout.props, 6.5, 6.5), null);
  assert.equal(officePropFits(grid, clean.layout.props, prop('desk', 6, 6)), true, 'a desk goes right where the hammock is');
  assert.deepEqual(officeSeats(clean.layout.props).map((seat) => seat.id), ['c']);
  assert.equal(clean.layout.rooms, layout.rooms);
  assert.equal(layout.props.length, 6, 'the value read is left alone');
  // my seat that is a desk, a piece of an unknown kind, or nothing at all: no seat
  for (const mySeat of ['a', 'b', 'nobody']) assert.equal(sanitizeOfficeDeco({ layout, mySeat }).mySeat, null, mySeat);
  assert.equal(sanitizeOfficeDeco({ layout, mySeat: null }).mySeat, null);
  // only the pieces of a known kind block the way
  assert.equal(officeFurnitureSolids(clean.layout.props).length, 2);
  // nothing to fix: the very same value comes back
  const fine = { layout: { ...empty, props: [prop('desk', 4, 4, 0, 'a')] }, mySeat: null };
  assert.equal(sanitizeOfficeDeco(fine), fine);
});

test('a room\'s floor pattern: a kind, a second colour, a size — the picture alone changes; the shape, the walls and the furniture are the very same objects', () => {
  const start: OfficeDeco = { layout: { ...twoRooms, props: [prop('desk', 1, 1, 0, 'a')] }, mySeat: null };
  const checked = officeDecoRoomPattern(start, 1, { kind: 'check' });
  assert.deepEqual(checked.layout.rooms[1].pattern, { kind: 'check' });
  assert.equal(checked.layout.rooms[0], start.layout.rooms[0], 'the other room is not touched');
  assert.equal(checked.layout.rooms[1].rects, start.layout.rooms[1].rects, 'the floor\'s shape is the same array');
  assert.deepEqual({ ...checked.layout.rooms[1], pattern: undefined }, { ...start.layout.rooms[1], pattern: undefined });
  assert.equal(checked.layout.props, start.layout.props);
  assert.equal(checked.layout.wallItems, start.layout.wallItems);
  assert.equal(checked.layout.spawn, start.layout.spawn);
  assert.equal('pattern' in start.layout.rooms[1], false, 'the old value is left as it was');
  // what is walked on is the same: the cell map does not know about patterns
  const a = buildOfficeGrid(start.layout), b = buildOfficeGrid(checked.layout);
  assert.deepEqual([[...b.cells], b.walls, [...b.openEdges]], [[...a.cells], a.walls, [...a.openEdges]]);
  // tuning keeps the kind; the usual size is not written down
  const tuned = officeDecoRoomPattern(officeDecoRoomPattern(checked, 1, { second: '#112233' }), 1, { size: 3 });
  assert.deepEqual(tuned.layout.rooms[1].pattern, { kind: 'check', second: '#112233', size: 3 });
  assert.deepEqual(officeDecoRoomPattern(tuned, 1, { size: 2 }).layout.rooms[1].pattern, { kind: 'check', second: '#112233' });
  assert.deepEqual(officeDecoRoomPattern(tuned, 1, { second: null }).layout.rooms[1].pattern, { kind: 'check', size: 3 }, 'back to the colour worked out from the base');
  // another kind starts from its own first look: the second colour and the size are not carried over
  assert.deepEqual(officeDecoRoomPattern(tuned, 1, { kind: 'tile' }).layout.rooms[1].pattern, { kind: 'tile' });
  assert.deepEqual(officeDecoRoomPattern(tuned, 1, { kind: 'tile', size: 1 }).layout.rooms[1].pattern, { kind: 'tile', size: 1 });
  assert.equal(officeDecoRoomPattern(tuned, 1, { kind: 'check' }), tuned, 'the same kind again changes nothing');
  // back to plain planks: the key is gone, the room is the room it was before patterns
  const bare = officeDecoRoomPattern(tuned, 1, { kind: 'wood' });
  assert.equal('pattern' in bare.layout.rooms[1], false);
  assert.deepEqual(bare.layout.rooms[1], start.layout.rooms[1]);
  // planks can be tuned too, and then they are written
  assert.deepEqual(officeDecoRoomPattern(start, 0, { size: 3 }).layout.rooms[0].pattern, { kind: 'wood', size: 3 });
  assert.deepEqual(officeDecoRoomPattern(start, 0, { second: '#112233' }).layout.rooms[0].pattern, { kind: 'wood', second: '#112233' });
  // a tile I drew: by the id of a picture laid flat, and only by such an id
  const drawn = officeDecoRoomPattern(start, 0, { kind: 'art', art: 'art-f11-3' });
  assert.deepEqual(drawn.layout.rooms[0].pattern, { kind: 'art', art: 'art-f11-3' });
  assert.deepEqual(officeDecoRoomPattern(drawn, 0, { kind: 'art', art: 'art-f22-4' }).layout.rooms[0].pattern, { kind: 'art', art: 'art-f22-4' });
  assert.deepEqual(officeDecoRoomPattern(drawn, 0, { kind: 'carpet' }).layout.rooms[0].pattern, { kind: 'carpet' }, 'the picture is not carried to another kind');
  // no change, or nothing that could be written: the very same value comes back
  for (const patch of [{}, { kind: 'wood' as const }, { size: 2 as const }, { second: null }, { kind: 'art' as const }, { kind: 'art' as const, art: 'art-s11-1' }, { kind: 'art' as const, art: 'desk' },
    { kind: 'lava' as never }, { second: 'red' }, { second: '#ABCDEF' }, { size: 4 as never }]) assert.equal(officeDecoRoomPattern(start, 0, patch), start, JSON.stringify(patch));
  assert.equal(officeDecoRoomPattern(start, 2, { kind: 'check' }), start, 'a room that is not there');
  assert.equal(officeDecoRoomPattern(checked, 1, { kind: 'check' }), checked);
  // a change of colour leaves the pattern, a change of pattern leaves the colours
  const recoloured = officeDecoRoomColor(tuned, 1, 'floor', '#c9a27a');
  assert.deepEqual(recoloured.layout.rooms[1].pattern, { kind: 'check', second: '#112233', size: 3 });
  assert.deepEqual([tuned.layout.rooms[1].floor, tuned.layout.rooms[1].wall], ['#4b5d7a', '#ece7dc']);
  // nothing here needs mending when read back, and the file takes it
  assert.equal(sanitizeOfficeDeco(tuned), tuned);
  assert.deepEqual(parseOfficeLayout(JSON.parse(JSON.stringify(tuned.layout))), tuned.layout);

  // the picture is deleted: every room tiled with it is back to planks, the others keep theirs
  const both = officeDecoRoomPattern(drawn, 1, { kind: 'art', art: 'art-f11-3' });
  assert.deepEqual(both.layout.rooms.map((item) => item.pattern?.art), ['art-f11-3', 'art-f11-3']);
  const dropped = officeDecoDropFloorArt(officeDecoRoomPattern(both, 1, { kind: 'art', art: 'art-f22-4' }), 'art-f11-3');
  assert.equal('pattern' in dropped.layout.rooms[0], false);
  assert.deepEqual(dropped.layout.rooms[1].pattern, { kind: 'art', art: 'art-f22-4' });
  assert.equal(dropped.layout.rooms[0].rects, both.layout.rooms[0].rects);
  assert.equal(officeDecoDropFloorArt(dropped, 'art-f11-3'), dropped, 'nothing left to drop');
  assert.equal(officeDecoDropFloorArt(tuned, 'art-f11-3'), tuned);
  assert.deepEqual(officeDecoDropFloorArt(both, 'art-f11-3').layout.rooms, start.layout.rooms, 'both rooms as they were before patterns');
});

// Seen together: a seat belongs to somebody (seat.owner, an account id), and 'my seat' is the seat that belongs to me.
test('one person, one seat: giving somebody a chair takes them off the one they had', () => {
  const start: OfficeDeco = { layout: { ...empty, props: [prop('chair', 1, 1, 0, 'a'), prop('stool', 3, 1, 0, 'b'), prop('chair', 5, 1, 0, 'c'), prop('desk', 5, 4, 0, 'd')] }, mySeat: null };
  const seats = (deco: OfficeDeco) => deco.layout.props.map((item) => item.seat ?? null);
  const one = officeDecoSeatOwner(start, 'a', 'u-1');
  assert.deepEqual(seats(one), [{ owner: 'u-1' }, null, null, null]);
  assert.deepEqual([officeSeatOf(one.layout, 'u-1'), officeSeatOf(one.layout, 'u-2')], ['a', null]);
  // a written name stays with the chair, the person moves
  const named = officeDecoSeatName(one, 'a', '창가'), moved = officeDecoSeatOwner(named, 'b', 'u-1');
  assert.deepEqual(seats(moved), [{ name: '창가' }, { owner: 'u-1' }, null, null]);
  // two people, two chairs; one takes the other's place and the other has none
  const both = officeDecoSeatOwner(moved, 'c', 'u-2'), taken = officeDecoSeatOwner(both, 'c', 'u-1');
  assert.deepEqual(seats(taken), [{ name: '창가' }, null, { owner: 'u-1' }, null]);
  // emptied: the chair is what it was before anybody had it, key for key
  assert.deepEqual(officeDecoSeatOwner(one, 'a', null).layout.props, start.layout.props);
  assert.equal('seat' in officeDecoSeatOwner(one, 'a', null).layout.props[0], false);
  // a desk, a chair that is not there, the same owner again, an empty id: nothing changes, not even the object
  for (const [id, who] of [['d', 'u-1'], ['x', 'u-1'], ['a', 'u-1'], ['b', null], ['b', '']] as const) assert.equal(officeDecoSeatOwner(one, id, who), one, id);
  assert.equal(parseOfficeLayout(JSON.parse(JSON.stringify(both.layout)))?.props[2].seat?.owner, 'u-2', 'and the file keeps it');
});

test('my seat is the chair that is mine; a file from before owners is filled in once, when it is read', () => {
  // the shape of an office decorated before today: 21 chairs, not one owner, my seat beside the layout
  const chairs = Array.from({ length: 21 }, (_, n) => prop('chair', n % 7 * 2, Math.floor(n / 7) * 3, 0, `p-${n + 20}`));
  const old: OfficeDeco = { layout: { ...empty, props: chairs }, mySeat: 'p-34' };
  const filled = officeDecoSeated(old, 'me', true);
  assert.deepEqual([filled.mySeat, filled.layout.props.filter((item) => item.seat).map((item) => [item.id, item.seat])], ['p-34', [['p-34', { owner: 'me' }]]]);
  assert.equal(officeDecoSeated(filled, 'me', true), filled, 'once');
  // without 'fill' nobody is written in: the owners alone decide
  assert.deepEqual(officeDecoSeated(old, 'me'), { ...old, mySeat: null });
  // an owner written in the layout wins over the old field, and somebody else's chair is never taken over
  const other = officeDecoSeatOwner(old, 'p-21', 'me');
  assert.equal(officeDecoSeated(other, 'me', true).mySeat, 'p-21');
  const theirs = officeDecoSeatOwner(old, 'p-34', 'you');
  assert.deepEqual(officeDecoSeated(theirs, 'me', true), { ...theirs, mySeat: null });
  assert.equal(officeDecoSeated({ ...old, mySeat: 'gone' }, 'me', true).mySeat, null);
});
