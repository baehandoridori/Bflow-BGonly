import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp } from '../src/shared/officeLayout.ts';
import { officePropOnFloor } from '../src/features/office/domain/officeDeco.ts';
import { officeFurnitureSolids, officeNearestOpenSeat, officeSeats } from '../src/features/office/domain/officeFurniture.ts';
import { buildOfficeGrid, officeCellWalkable, officeNearestFree, officeRoomAt, officeSameRoom, officeStandSpot } from '../src/features/office/domain/officeGrid.ts';
import type { OfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { OFFICE_SEAT_REACH } from '../src/features/office/domain/officeInput.ts';

// Round three, checked by a second pair of eyes: seats and walls. A seat belongs to the room its piece stands in — it is not
// sat on from the next room, and standing up never puts me through a wall. Found with real keys in the app's own engine:
// a sofa against (or facing) the wall between two rooms let F seat me from the other side, and stood me up in the next room.

const prop = (kind: string, x: number, z: number, rot: OfficeProp['rot'] = 0, id = 'p-1'): OfficeProp => ({ id, kind, x, z, rot });
// the office with a second room below it; the wall between them runs along z = 11, with one door at x 8..9
const two: OfficeLayout = {
  ...DEFAULT_OFFICE_LAYOUT,
  rooms: [
    { id: 'room-1', name: '사무실', rects: [{ x: 0, z: 0, w: 16, d: 11 }], floor: '#8a6f5a', wall: '#cfc8ba' },
    { id: 'room-2', name: '테라스', rects: [{ x: 0, z: 11, w: 10, d: 4 }], floor: '#7d7f8c', wall: '#8a8e9c' },
  ],
  wallItems: [{ id: 'door-1', kind: 'door', side: 'N', line: 11, from: 8, to: 9, y0: 0, y1: 2.2 }],
  props: [],
};
const gridOf = (layout: OfficeLayout, props: OfficeProp[]): OfficeGrid => buildOfficeGrid(layout, officeFurnitureSolids(props));
const roomOf = (grid: OfficeGrid, at: { x: number; z: number }) => officeRoomAt(grid, Math.floor(at.x), Math.floor(at.z));
/** what the stage asks: the nearest seat anyone takes, within reach and in the room I stand in */
const reach = (grid: OfficeGrid, props: OfficeProp[], me: { x: number; z: number }) =>
  officeNearestOpenSeat(officeSeats(props), me.x, me.z, OFFICE_SEAT_REACH, (seat) => !officeSameRoom(grid, me, seat));

test('a seat on the other side of a wall is out of reach, however near it is', () => {
  // a sofa with its back to the wall between the rooms, a stool beside the door, and a chair by the same wall
  const props = [prop('sofa', 5, 10, 2, 's'), prop('stool', 8, 10, 0, 'o'), prop('chair', 2, 10, 0, 'c')];
  const grid = gridOf(two, props), seats = officeSeats(props);
  const middle = seats.find((seat) => seat.id === 's#2')!, stool = seats.find((seat) => seat.id === 'o')!, chair = seats.find((seat) => seat.id === 'c')!;
  // in the next room, a step from the wall: nearer than the reach to all three
  const behind = { x: 6.5, z: 11.4 };
  assert.ok(Math.hypot(behind.x - middle.x, behind.z - middle.z) < OFFICE_SEAT_REACH, 'by distance alone the sofa is within reach');
  assert.notEqual(roomOf(grid, behind), roomOf(grid, middle));
  assert.equal(officeSameRoom(grid, behind, middle), false);
  assert.equal(reach(grid, props, behind), null, 'no seat is offered through the wall');
  // the same sofa from its own room
  assert.equal(reach(grid, props, { x: 6.5, z: 9.4 })?.id, 's#2');
  assert.equal(reach(grid, props, { x: 5.4, z: 9.4 })?.id, 's#3', 'turned to face north, its first seat is at the east end');
  // through the open door too: a seat is taken from inside its room (one more step)
  const doorway = { x: 8.5, z: 11.3 };
  assert.ok(Math.hypot(doorway.x - stool.x, doorway.z - stool.z) < OFFICE_SEAT_REACH);
  assert.equal(reach(grid, props, doorway), null);
  assert.equal(reach(grid, props, { x: 8.5, z: 9.4 })?.id, 'o');
  // my own chair follows the same rule
  assert.ok(Math.hypot(2.5 - chair.x, 11.4 - chair.z) < OFFICE_SEAT_REACH);
  assert.equal(officeSameRoom(grid, { x: 2.5, z: 11.4 }, chair), false);
  assert.equal(officeSameRoom(grid, { x: 2.5, z: 9.4 }, chair), true);
  // off the floor is no room at all
  assert.equal(officeSameRoom(grid, { x: -3, z: -3 }, chair), false);
  assert.equal(officeSameRoom(grid, { x: -3, z: -3 }, { x: -4, z: -3 }), false);
  assert.equal(officeSameRoom(grid, { x: 12.5, z: 12.5 }, { x: 12.6, z: 12.5 }), false, 'the empty ground beside the second room');
});

test('standing up stays in the room the seat is in — a sofa that faces a wall does not put me in the next room', () => {
  // facing south, the wall between the rooms right in front of it
  const sofa = prop('sofa', 5, 10, 0, 's'), grid = gridOf(two, [sofa]);
  for (const seat of officeSeats([sofa])) {
    const before = officeNearestFree(grid, seat.x, seat.z + 1)!;
    assert.notEqual(roomOf(grid, before), roomOf(grid, seat), `${seat.id}: the nearest free cell to "in front of it" is beyond the wall`);
    const spot = officeStandSpot(grid, seat, { x: 0, z: 1 })!;
    assert.equal(officeSameRoom(grid, spot, seat), true, `${seat.id} stands up at ${spot.x},${spot.z}`);
    assert.equal(officeCellWalkable(grid, Math.floor(spot.x), Math.floor(spot.z)), true);
    assert.ok(Math.hypot(spot.x - seat.x, spot.z - seat.z) < 2.2, 'and close by');
  }
  // every turn, against every wall of the lower room and the wall between: never out of the seat's room
  for (const kind of ['sofa', 'sofa2', 'armchair', 'bench', 'toilet', 'stool', 'chair']) for (const rot of [0, 1, 2, 3] as const) {
    for (const [x, z] of [[0, 11], [4, 11], [0, 13], [6, 9], [12, 9], [8, 12]] as const) {
      const piece = prop(kind, x, z, rot, 'x'), local = gridOf(two, [piece]);
      if (!officePropOnFloor(local, piece)) continue;
      for (const seat of officeSeats([piece])) for (const step of [{ x: 0, z: 1 }, { x: 0, z: -1 }, { x: 1, z: 0 }, { x: -1, z: 0 }]) {
        const spot = officeStandSpot(local, seat, step);
        assert.ok(spot && officeSameRoom(local, spot, seat) && officeCellWalkable(local, Math.floor(spot.x), Math.floor(spot.z)), `${kind} turned ${rot} at ${x},${z} stepping ${step.x},${step.z}`);
      }
    }
  }
  // the chair's old rule (the cell to its south) put me through a wall that was right there, too
  const chair = prop('chair', 2, 10, 0, 'c'), byWall = gridOf(two, [chair]), mine = officeSeats([chair])[0];
  assert.deepEqual(officeNearestFree(byWall, mine.x, mine.z + 1), { x: 2.5, z: 11.5 });
  assert.equal(officeSameRoom(byWall, officeStandSpot(byWall, mine, { x: 0, z: 1 })!, mine), true);
  // the piece was removed from under me: I stand where it was (there is no seat any more — the stage passes where I am)
  assert.deepEqual(officeStandSpot(gridOf(two, []), { x: 6.5, z: 10.6 }, { x: 0, z: 1 }), { x: 6.5, z: 10.5 });
});

test('where nothing is in the way, standing up is where it always was', () => {
  // the first layout: every chair, the cell to its south
  const grid = gridOf(DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_LAYOUT.props);
  const seats = officeSeats(DEFAULT_OFFICE_LAYOUT.props);
  assert.ok(seats.length >= 6);
  for (const seat of seats) assert.deepEqual(officeStandSpot(grid, seat, { x: 0, z: 1 }), officeNearestFree(grid, seat.x, seat.z + 1), seat.id);
  // a sofa in the open: the cell in front of each seat
  const sofa = prop('sofa', 6, 4, 0, 's'), open = gridOf(two, [sofa]);
  assert.deepEqual(officeSeats([sofa]).map((seat) => officeStandSpot(open, seat, { x: 0, z: 1 })), [{ x: 6.5, z: 5.5 }, { x: 7.5, z: 5.5 }, { x: 8.5, z: 5.5 }]);
  // a room with no cell left to stand on (the piece fills it): out of it rather than nowhere
  const closet: OfficeLayout = { ...two, rooms: [two.rooms[0], { id: 'room-2', name: '벽장', rects: [{ x: 0, z: 11, w: 2, d: 1 }], floor: '#7d7f8c', wall: '#8a8e9c' }], wallItems: [] };
  const filled = prop('sofa2', 0, 11, 0, 'f'), full = gridOf(closet, [filled]), only = officeSeats([filled])[0];
  assert.equal(officeCellWalkable(full, 0, 11) || officeCellWalkable(full, 1, 11), false);
  assert.deepEqual(officeStandSpot(full, only, { x: 0, z: 1 }), officeNearestFree(full, only.x, only.z + 1));
  // off the floor altogether (the floor under the seat was taken up): the nearest cell anywhere
  assert.deepEqual(officeStandSpot(open, { x: 12.5, z: 12.5 }, { x: 0, z: 1 }), officeNearestFree(open, 12.5, 13.5));
});

test('the stage sits and stands by these rules, and a piece picked with the mouse gives the keys back to the stage', () => {
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /officeNearestOpenSeat\(this\.seats\(\), this\.walker\.x, this\.walker\.z, OFFICE_SEAT_REACH, \(seat\) => !officeSameRoom\(this\.grid, this\.walker, seat\)\)/);
  assert.match(stage, /Math\.hypot\(this\.walker\.x - seat\.x, this\.walker\.z - seat\.z\) < OFFICE_SEAT_REACH && officeSameRoom\(this\.grid, this\.walker, seat\)/, 'my seat too');
  assert.match(stage, /officeStandSpot\(this\.grid, seat \?\? walker, step\)/);
  assert.doesNotMatch(stage, /officeNearestFree\(/, 'the stage never looks for a free cell past the walls');
  // the furniture list moves its focus with the arrow keys (officeRoveKeys); after a mouse pick the focus goes back to the stage,
  // so the arrows walk as they did before the list was grouped. A pick by keyboard (detail 0) keeps the focus in the list.
  // The list is the panel's shared choices (round three, 3-4): the pick and the handing back are one line there.
  const read = (name: string) => readFileSync(new URL(`../src/features/office/ui/${name}`, import.meta.url), 'utf8');
  assert.match(read('OfficeDecoPanel.tsx'), /<DecoChoices id=\{bodyId\} label=\{`\$\{item\.name\} 가구`\} items=\{item\.choices\} value=\{edit\.place\} onPick=\{\(place\) => store\.choose\(place\)\} \/>/);
  const kit = read('OfficeDecoKit.tsx');
  assert.match(kit, /className="office-deco-item" aria-pressed=\{value === item\.value\} onClick=\{\(event\) => \{ onPick\(item\.value\); settle\(event\); \}\}/);
  assert.match(kit, /onKeyDown=\{\(event\) => officeRoveKeys\(event, cols\)\}/);
  assert.match(read('OfficeDecoBits.tsx'), /return \(event\) => \{ if \(event\.detail > 0\) settle\(\); \};/);
});
