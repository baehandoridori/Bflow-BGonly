import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, OFFICE_MAX_PROPS, officeSavedLayoutProblem } from '../src/shared/officeLayout.ts';
import type { OfficeLayout } from '../src/shared/officeLayout.ts';
import { OFFICE_SEAT_SET, officeDecoRoomIndex, officeDefaultDeco } from '../src/features/office/domain/officeDeco.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { OFFICE_FLOOR_MODE_HINTS, OFFICE_TOOL_HINTS, OfficeDecoStore, officeRoWord } from '../src/features/office/domain/officeDecoStore.ts';
import { officeFloorSecond, officeFloorSecondOf } from '../src/features/office/domain/officeFloorArt.ts';
import { officeFurniture } from '../src/features/office/domain/officeFurniture.ts';
import { officeHits, officeRoomAt } from '../src/features/office/domain/officeGrid.ts';
import { OFFICE_FLOOR_REFUSAL } from '../src/features/office/domain/officeRooms.ts';

// The one place that holds the decorating state: the layout, its undo history and the decorating mode. The stage and the panel
// both read it; here it is driven the way they drive it (floor points for the mouse, the panel's functions for its buttons).

const empty: OfficeLayout = { ...DEFAULT_OFFICE_LAYOUT, props: [] };

function open(initial: OfficeDeco = { layout: empty, mySeat: null }, canEdit = true) {
  const saved: OfficeDeco[] = [];
  const store = new OfficeDecoStore({ initial, canEdit, onCommit: (deco) => { saved.push(deco); } });
  let panel = 0, stage = 0;
  store.subscribe(() => { panel += 1; });
  store.watch(() => { stage += 1; });
  return { store, saved, heard: () => ({ panel, stage }) };
}
const props = (store: OfficeDecoStore) => store.getState().deco.layout.props;

test('decorating opens only for an account that may decorate', () => {
  const { store, saved, heard } = open(undefined, false);
  store.setOn(true);
  assert.equal(store.getState().edit.on, false);
  // and with the mode off nothing edits: not the panel's functions, not the mouse
  store.choose('desk'); store.rotate(); store.reset(); store.setRoomColor(0, 'floor', '#4b5d7a'); store.undo(); store.pickTint('#55597a');
  assert.equal(store.pointerDown({ x: 5, z: 5 }), false);
  store.pointerMove({ x: 6, z: 5 }); store.pointerUp();
  assert.equal(store.getState().deco.layout, empty);
  assert.deepEqual(saved, []);
  assert.deepEqual(heard(), { panel: 0, stage: 0 });
  assert.equal(store.getPlacement(), null);
  assert.equal(store.getSelection(), null);
  // the account that may: on and off
  const mine = open().store;
  mine.setOn(true);
  assert.equal(mine.getState().edit.on, true);
  mine.choose('desk');
  mine.setOn(false);
  assert.deepEqual(mine.getState().edit, {
    on: false, tool: 'prop', place: '', rot: 0, tint: undefined, selectedId: null, wallKind: '', wallId: null, wallSize: 'normal',
    wallLeaf: 'none', wallForm: 'normal', wallMode: 'item', skinKind: '', skinSpan: null, roomIndex: 0, floorMode: 'join', message: '',
  });
  assert.equal(mine.getPlaceShape(), null);
});

test('placing: pick a piece, point, press — it is added, saved once, and blocks the way at once', () => {
  const { store, saved } = open();
  store.setOn(true);
  store.choose('desk');
  assert.equal(store.getState().edit.place, 'desk');
  assert.equal(store.getPlacement(), null, 'no pointer on the floor yet');
  store.pointerMove({ x: 5.1, z: 4.6 });
  const placement = store.getPlacement()!;
  assert.deepEqual(placement.origin, { x: 4, z: 4 });
  assert.deepEqual(placement.box, { x0: 4, z0: 4, x1: 6, z1: 5 });
  assert.equal(placement.ok, true);
  assert.equal(officeHits(store.getGrid(), 5, 4.5), false);
  assert.equal(store.pointerDown({ x: 5.1, z: 4.6 }), false, 'placing is not a drag');
  assert.deepEqual(props(store), [{ id: 'p-1', kind: 'desk', x: 4, z: 4, rot: 0 }]);
  assert.equal(saved.length, 1);
  assert.equal(saved[0], store.getState().deco);
  assert.equal(officeHits(store.getGrid(), 5, 4.5), true, 'the route map follows');
  assert.equal(store.getState().canUndo, true);
  // the piece stays picked for the next one; the same spot is now taken
  assert.equal(store.getState().edit.place, 'desk');
  assert.equal(store.getPlacement()!.ok, false);
  store.pointerDown({ x: 5.1, z: 4.6 });
  assert.equal(props(store).length, 1);
  assert.equal(saved.length, 1, 'a refused place saves nothing');
  assert.match(store.getState().edit.message, /놓을 수 없어요/);
  // choosing the same piece again puts it down
  store.choose('desk');
  assert.equal(store.getState().edit.place, '');
  store.choose('hammock');
  assert.equal(store.getState().edit.place, '', 'an unknown piece cannot be picked');
});

test('placing stops at the number of pieces the saved file takes, so what is on the screen can always be saved', () => {
  assert.equal(OFFICE_MAX_PROPS, 1024);
  // rugs may overlap, so a full room is easy to make: one short of the limit
  const rugs = Array.from({ length: OFFICE_MAX_PROPS - 1 }, (_, n) => ({ id: `p-${n + 1}`, kind: 'rug', x: 2, z: 2, rot: 0 as const }));
  const { store, saved } = open({ layout: { ...empty, props: rugs }, mySeat: null });
  store.setOn(true);
  // a seat set is two pieces: one too many
  store.choose(OFFICE_SEAT_SET);
  store.pointerDown({ x: 10, z: 5 });
  assert.equal(props(store).length, OFFICE_MAX_PROPS - 1);
  assert.match(store.getState().edit.message, /1024개까지/);
  assert.equal(saved.length, 0);
  // one piece still fits, and the result is a file the store of main accepts
  store.choose('plant');
  store.pointerDown({ x: 10.5, z: 5.5 });
  assert.equal(props(store).length, OFFICE_MAX_PROPS);
  assert.equal(officeSavedLayoutProblem({ version: 1, layout: saved[0].layout, mySeat: null }), null);
  store.pointerDown({ x: 12.5, z: 5.5 });
  assert.equal(props(store).length, OFFICE_MAX_PROPS);
  assert.equal(saved.length, 1);
});

test('a seat set goes down as a desk and a chair in one step, turned with R before it is placed', () => {
  const { store, saved } = open();
  store.setOn(true);
  store.choose(OFFICE_SEAT_SET);
  store.rotate();
  assert.equal(store.getState().edit.rot, 1);
  store.pointerMove({ x: 5, z: 5 });
  assert.deepEqual(store.getPlacement()!.box, { x0: 4, z0: 4, x1: 6, z1: 6 });
  store.pointerDown({ x: 5, z: 5 });
  assert.deepEqual(props(store), [{ id: 'p-1', kind: 'desk', x: 4, z: 4, rot: 1 }, { id: 'p-2', kind: 'chair', x: 5, z: 4.5, rot: 1 }]);
  assert.equal(saved.length, 1, 'one save for the pair');
  store.undo();
  assert.deepEqual(props(store), [], 'and one undo takes both away');
  // a colour picked while placing goes to the desk
  store.pickTint('#55597a');
  store.pointerDown({ x: 5, z: 5 });
  assert.equal(props(store)[0].tint, '#55597a');
  assert.equal(props(store)[1].tint, undefined);
  // no placing where someone stands
  store.setStanders(() => [{ x: 10.5, z: 5.5 }]);
  store.pointerMove({ x: 10.5, z: 5.5 });
  assert.equal(store.getPlacement()!.ok, false);
  store.setStanders(() => []);
  assert.equal(store.getPlacement()!.ok, true);
});

test('a placed piece is picked by pressing it, dragged by half cells, and put back if it cannot stay', () => {
  const { store, saved, heard } = open({ layout: { ...empty, props: [{ id: 'a', kind: 'desk', x: 4, z: 4, rot: 0 }, { id: 'b', kind: 'desk', x: 8, z: 4, rot: 0 }] }, mySeat: null });
  store.setOn(true);
  assert.equal(store.pointerDown({ x: 4.6, z: 4.5 }), true, 'a drag begins');
  assert.equal(store.getState().edit.selectedId, 'a');
  assert.deepEqual(store.getSelection()!.box, { x0: 4, z0: 4, x1: 6, z1: 5 });
  // small moves that snap to the same spot tell nobody
  const before = heard();
  store.pointerMove({ x: 4.7, z: 4.55 });
  assert.deepEqual(heard(), before);
  store.pointerMove({ x: 5.2, z: 6.1 });
  assert.equal(heard().stage, before.stage + 1, 'the stage redraws');
  assert.equal(heard().panel, before.panel, 'the panel has nothing new to show');
  assert.deepEqual(store.getDrag(), { id: 'a', x: 4.5, z: 5.5 });
  assert.deepEqual(store.getSelection(), { prop: { id: 'a', kind: 'desk', x: 4.5, z: 5.5, rot: 0 }, box: { x0: 4.5, z0: 5.5, x1: 6.5, z1: 6.5 }, ok: true, dragging: true });
  assert.equal(props(store)[0].x, 4, 'not moved until it is let go');
  store.pointerUp();
  assert.deepEqual(props(store)[0], { id: 'a', kind: 'desk', x: 4.5, z: 5.5, rot: 0 });
  assert.equal(saved.length, 1);
  assert.equal(store.getDrag(), null);
  // onto the other desk: shown as impossible, and let go there it returns
  store.pointerDown({ x: 5, z: 6 });
  store.pointerMove({ x: 8, z: 4.5 });
  assert.equal(store.getSelection()!.ok, false);
  store.pointerUp();
  assert.deepEqual(props(store)[0], { id: 'a', kind: 'desk', x: 4.5, z: 5.5, rot: 0 });
  assert.equal(saved.length, 1);
  assert.match(store.getState().edit.message, /원래 자리/);
  // a drag that is cut off (the input was cancelled) moves nothing
  store.pointerDown({ x: 5, z: 6 });
  store.pointerMove({ x: 5, z: 8.5 });
  assert.deepEqual(store.getDrag(), { id: 'a', x: 4.5, z: 8 });
  store.pointerCancel();
  assert.equal(store.getDrag(), null);
  assert.equal(store.getSelection()!.dragging, false);
  assert.deepEqual(props(store)[0], { id: 'a', kind: 'desk', x: 4.5, z: 5.5, rot: 0 });
  assert.equal(saved.length, 1);
  // a press and release without moving is a pick, not an edit
  store.pointerDown({ x: 9, z: 4.5 });
  store.pointerUp();
  assert.equal(store.getState().edit.selectedId, 'b');
  assert.equal(saved.length, 1);
  // pressing bare floor lets go of the pick at once (and begins a band to pick several with — tests/officeMultiSelect.test.ts)
  assert.equal(store.pointerDown({ x: 1.5, z: 9.5 }), true);
  assert.equal(store.getState().edit.selectedId, null);
  store.pointerUp();
  assert.equal(store.isDragging(), false);
  assert.equal(saved.length, 1);
});

test('the picked piece: turn, recolour, one more, remove — each one step that undo takes back', () => {
  const { store, saved } = open({ layout: { ...empty, props: [{ id: 'a', kind: 'desk', x: 4, z: 4, rot: 0 }, { id: 'b', kind: 'plant', x: 9, z: 4, rot: 0 }, { id: 'c', kind: 'desk', x: 4.5, z: 3, rot: 0 }] }, mySeat: null });
  store.setOn(true);
  store.pointerDown({ x: 5, z: 4.5 }); store.pointerUp();
  // turning onto the desk behind is refused
  store.rotate();
  assert.equal(props(store)[0].rot, 0);
  assert.match(store.getState().edit.message, /겹쳐요/);
  assert.equal(saved.length, 0);
  // moved clear, it turns about its middle
  store.pointerDown({ x: 5, z: 4.5 }); store.pointerMove({ x: 5, z: 7.5 }); store.pointerUp();
  store.rotate();
  assert.deepEqual(props(store)[0], { id: 'a', kind: 'desk', x: 4.5, z: 6.5, rot: 1 });
  store.pickTint('#55597a');
  assert.equal(props(store)[0].tint, '#55597a');
  store.pickTint('#55597a');
  assert.equal(saved.length, 3, 'the same colour again is no edit');
  // one more: the same piece, turned and coloured the same, ready to place
  store.duplicateSelected();
  assert.deepEqual([store.getState().edit.place, store.getState().edit.rot, store.getState().edit.tint], ['desk', 1, '#55597a']);
  store.pointerDown({ x: 12.5, z: 5 });
  assert.deepEqual(props(store).at(-1), { id: 'p-1', kind: 'desk', x: 12, z: 4, rot: 1, tint: '#55597a' });
  store.cancel();
  // an upright piece does not turn
  store.pointerDown({ x: 9.5, z: 4.5 }); store.pointerUp();
  store.rotate();
  assert.match(store.getState().edit.message, /돌릴 수 없어요/);
  // remove, undo, redo
  store.removeSelected();
  assert.deepEqual(props(store).map((prop) => prop.id), ['a', 'c', 'p-1']);
  assert.equal(store.getState().edit.selectedId, null);
  store.undo();
  assert.deepEqual(props(store).map((prop) => prop.id), ['a', 'b', 'c', 'p-1']);
  assert.equal(store.getState().canRedo, true);
  store.redo();
  assert.deepEqual(props(store).map((prop) => prop.id), ['a', 'c', 'p-1']);
  assert.equal(store.getState().canRedo, false);
  // every undo and redo is saved too: the file always holds what is on the screen
  assert.equal(saved.at(-1), store.getState().deco);
  assert.equal(saved.length, 7);
});

test('Esc puts down what is being placed, then the pick; with nothing to drop it is left to others', () => {
  const { store } = open({ layout: { ...empty, props: [{ id: 'a', kind: 'desk', x: 4, z: 4, rot: 0 }] }, mySeat: null });
  assert.equal(store.cancel(), false, 'not decorating');
  store.setOn(true);
  store.choose('sofa');
  assert.equal(store.cancel(), true);
  assert.equal(store.getState().edit.place, '');
  store.pointerDown({ x: 5, z: 4.5 }); store.pointerUp();
  assert.equal(store.cancel(), true);
  assert.equal(store.getState().edit.selectedId, null);
  assert.equal(store.cancel(), false);
});

test('room colours: a swatch is one step; dragging in the colour window shows at once and is saved once', () => {
  const { store, saved } = open();
  store.setOn(true);
  store.setRoomColor(0, 'floor', '#4b5d7a');
  assert.equal(store.getState().deco.layout.rooms[0].floor, '#4b5d7a');
  assert.equal(saved.length, 1);
  store.setRoomColor(0, 'floor', '#4b5d7a');
  assert.equal(saved.length, 1, 'the same colour is no edit');
  // the colour window: many values while dragging, then closed
  for (const hex of ['#101010', '#202020', '#303030']) store.setRoomColor(0, 'wall', hex, true);
  assert.equal(store.getState().deco.layout.rooms[0].wall, '#303030', 'shown as it goes');
  assert.equal(saved.length, 1, 'not saved while dragging');
  store.setRoomColor(0, 'wall', '#303030');
  assert.equal(saved.length, 2);
  assert.equal(saved[1].layout.rooms[0].wall, '#303030');
  // one undo takes the whole drag back
  store.undo();
  assert.equal(store.getState().deco.layout.rooms[0].wall, '#cfc8ba');
  assert.equal(store.getState().deco.layout.rooms[0].floor, '#4b5d7a');
  // a swatch pressed while the window is still open is a step of its own: two undos, not one
  store.setRoomColor(0, 'wall', '#111111', true);
  store.setRoomColor(0, 'floor', '#c9a27a');
  assert.deepEqual([store.getState().deco.layout.rooms[0].wall, store.getState().deco.layout.rooms[0].floor], ['#111111', '#c9a27a']);
  assert.equal(saved.at(-1), store.getState().deco);
  store.undo();
  assert.deepEqual([store.getState().deco.layout.rooms[0].wall, store.getState().deco.layout.rooms[0].floor], ['#111111', '#4b5d7a']);
  store.undo();
  assert.deepEqual([store.getState().deco.layout.rooms[0].wall, store.getState().deco.layout.rooms[0].floor], ['#cfc8ba', '#4b5d7a']);
  // a drag left open is saved by whatever comes next (here: leaving the mode)
  store.setRoomColor(0, 'wall', '#505050', true);
  const count = saved.length;
  store.setOn(false);
  assert.equal(saved.length, count + 1);
  assert.equal(saved.at(-1)!.layout.rooms[0].wall, '#505050');
});

test('my seat is a chair I picked; removing it leaves me without one', () => {
  const { store, saved } = open(officeDefaultDeco());
  assert.equal(store.getState().deco.mySeat, DEFAULT_OFFICE_MY_SEAT);
  store.setOn(true);
  // a desk cannot be my seat
  store.pointerDown({ x: 3, z: 4.5 }); store.pointerUp();
  assert.equal(store.getState().edit.selectedId, 'p-6');
  store.makeMine();
  assert.equal(store.getState().deco.mySeat, DEFAULT_OFFICE_MY_SEAT);
  assert.equal(saved.length, 0);
  // another chair can
  store.pointerDown({ x: 3, z: 3.5 }); store.pointerUp();
  assert.equal(store.getState().edit.selectedId, 'p-12');
  store.makeMine();
  assert.equal(store.getState().deco.mySeat, 'p-12');
  assert.equal(saved.length, 1);
  assert.equal(saved[0].layout, DEFAULT_OFFICE_LAYOUT, 'the layout itself is the same');
  store.removeSelected();
  assert.equal(store.getState().deco.mySeat, null);
  store.undo();
  assert.equal(store.getState().deco.mySeat, 'p-12');
});

test('back to the first layout: furniture, colours and my seat as the code has them — and undo brings mine back', () => {
  const { store, saved } = open();
  store.setOn(true);
  store.reset();
  assert.equal(store.getState().deco.layout, DEFAULT_OFFICE_LAYOUT);
  assert.equal(store.getState().deco.mySeat, DEFAULT_OFFICE_MY_SEAT);
  assert.equal(saved.length, 1);
  // already the first layout: nothing to remember, nothing to save
  store.reset();
  assert.equal(saved.length, 1);
  store.undo();
  assert.equal(store.getState().deco.layout, empty);
  assert.equal(store.getState().canUndo, false);
  // a layout read later replaces everything and forgets the history; it is not saved back
  store.replace(officeDefaultDeco());
  assert.equal(store.getState().deco.layout, DEFAULT_OFFICE_LAYOUT);
  assert.deepEqual([store.getState().canUndo, store.getState().canRedo], [false, false]);
  assert.equal(saved.length, 2);
});

test('the value the panel reads is a new object exactly when something it shows changed', () => {
  const { store, heard } = open();
  const first = store.getState();
  assert.equal(store.getState(), first);
  store.setOn(true);
  const second = store.getState();
  assert.notEqual(second, first);
  // pointing at the floor changes the picture on the stage, not the panel
  store.choose('desk');
  const third = store.getState(), before = heard();
  store.pointerMove({ x: 5, z: 5 });
  store.pointerMove({ x: 9, z: 5 });
  store.pointerMove(null);
  assert.equal(store.getState(), third);
  assert.equal(heard().panel, before.panel);
  assert.equal(heard().stage, before.stage + 3);
  // someone who stopped listening hears no more
  let late = 0;
  const off = store.subscribe(() => { late += 1; });
  off();
  store.choose('');
  assert.equal(late, 0);
});

// ─── rooms: the floor tool, the eraser, the wall tool ───

const rooms = (store: OfficeDecoStore) => store.getState().deco.layout.rooms;
const wallItems = (store: OfficeDecoStore) => store.getState().deco.layout.wallItems;
const said = (store: OfficeDecoStore) => store.getState().edit.message;
const dragOver = (store: OfficeDecoStore, ax: number, az: number, bx: number, bz: number) => {
  const held = store.pointerDown({ x: ax, z: az });
  store.pointerMove({ x: bx, z: bz });
  return held;
};

test('the floor tool: floor laid against a room joins it with no wall; "new room" walls it off; a press picks the room or lays the one cell beside it', () => {
  const { store, saved } = open();
  store.setOn(true);
  store.setTool('floor');
  assert.deepEqual([store.getState().edit.tool, store.getState().edit.floorMode, said(store)], ['floor', 'join', OFFICE_TOOL_HINTS.floor]);
  assert.equal(store.getFloorArea(), null, 'no pointer on the ground yet');
  store.pointerMove({ x: 3.4, z: 12.2 });
  assert.deepEqual(store.getFloorArea(), { box: { x0: 3, z0: 12, x1: 4, z1: 13 }, ok: true, erase: false, dragging: false }, 'the cell under the pointer');
  // dragged on bare ground against the south side of the first room: the same room, grown — nothing stands between
  assert.equal(dragOver(store, 3.4, 11.2, 8.9, 14.5), true, 'a drag: the stage holds the pointer');
  assert.deepEqual(store.getFloorArea(), { box: { x0: 3, z0: 11, x1: 9, z1: 15 }, ok: true, erase: false, dragging: true });
  assert.equal(store.isDragging(), true);
  assert.equal(saved.length, 0, 'nothing is saved while dragging');
  store.pointerUp();
  assert.equal(store.isDragging(), false);
  assert.deepEqual(rooms(store).map((room) => room.rects), [[{ x: 0, z: 0, w: 16, d: 11 }, { x: 3, z: 11, w: 6, d: 4 }]]);
  assert.equal(saved.length, 1);
  assert.equal(said(store), '이어 붙였어요: 사무실(24칸).');
  assert.equal(store.getState().edit.roomIndex, 0);
  assert.equal(officeHits(store.getGrid(), 5.5, 11), false, 'no wall where the new floor meets the old: a body walks across');
  assert.equal(officeSavedLayoutProblem({ version: 1, layout: saved[0].layout, mySeat: saved[0].mySeat }), null);
  // the other choice: a room of its own, walled off although it touches
  store.setFloorMode('new');
  assert.deepEqual([store.getState().edit.floorMode, said(store), saved.length], ['new', OFFICE_FLOOR_MODE_HINTS.new, 1]);
  dragOver(store, 16.5, 2.5, 19.5, 5.5); store.pointerUp();
  assert.deepEqual(rooms(store).map((room) => room.id), ['room-1', 'room-2']);
  assert.equal(said(store), '새 방을 만들었어요: 방 2(16칸).');
  assert.equal(store.getState().edit.roomIndex, 1, 'the panel shows the new room');
  assert.equal(officeHits(store.getGrid(), 16, 4), true, 'the wall between the rooms stands at once');
  // in that mode a drag that starts inside a room makes a new room of the bare cells too
  dragOver(store, 15.5, 7.5, 18.5, 8.5); store.pointerUp();
  assert.equal(said(store), '새 방을 만들었어요: 방 3(6칸).');
  assert.equal(officeRoomAt(store.getGrid(), 17, 8), 2);
  // one press on bare ground never makes a one-cell room
  dragOver(store, 16.5, 9.5, 16.6, 9.6); store.pointerUp();
  assert.deepEqual([rooms(store).length, said(store), saved.length], [3, '새 방은 끌어서 네모를 잡아 주세요.', 3]);
  // back to joining. From inside the first room out to the east: that room is widened by the bare cells, and the message says
  // which neighbour it is still walled off from, and where to merge
  store.setFloorMode('join');
  dragOver(store, 15.5, 9.5, 18.5, 10.5); store.pointerUp();
  assert.equal(rooms(store).length, 3);
  assert.equal(officeRoomAt(store.getGrid(), 18, 10), 0);
  assert.equal(said(store), '넓혔어요: 사무실(6칸). 방 3 쪽과는 벽으로 나뉘어 있어요 — 아래 ‘방’에서 합칠 수 있습니다.');
  assert.deepEqual([store.getState().edit.roomIndex, saved.length], [0, 4]);
  assert.equal(officeHits(store.getGrid(), 17.5, 9), true, 'the wall to room 3 stands');
  // a press without a drag: inside a room it picks that room
  dragOver(store, 17.5, 3.5, 17.6, 3.6); store.pointerUp();
  assert.deepEqual([store.getState().edit.roomIndex, saved.length], [1, 4]);
  assert.match(said(store), /^골랐어요: 방 2\./);
  // on bare ground right beside floor it lays that one cell; far from any floor it lays nothing
  dragOver(store, 2.5, 11.5, 2.6, 11.6); store.pointerUp();
  assert.equal(officeRoomAt(store.getGrid(), 2, 11), 0);
  assert.deepEqual([said(store), saved.length], ['이어 붙였어요: 사무실(1칸).', 5]);
  dragOver(store, 25.5, 12.5, 25.6, 12.6); store.pointerUp();
  assert.equal(officeRoomAt(store.getGrid(), 25, 12), -1);
  assert.match(said(store), /^빈 곳에서는 끌어서/);
  // a rectangle with nothing to lay is shown red and refused with the reason
  dragOver(store, 2.5, 2.5, 6.5, 6.5);
  assert.equal(store.getFloorArea()?.ok, false);
  store.pointerUp();
  assert.deepEqual([said(store), saved.length], [OFFICE_FLOOR_REFUSAL.covered, 5]);
  // each edit is one step back, and each step back is saved
  store.undo();
  assert.equal(officeRoomAt(store.getGrid(), 2, 11), -1);
  store.undo(); store.undo();
  assert.equal(rooms(store).length, 2);
  store.undo(); store.undo();
  assert.equal(rooms(store).length, 1);
  assert.deepEqual([store.getState().edit.roomIndex, saved.length], [0, 10], 'the picked room no longer exists: back to the first');
  assert.equal(saved[9].layout, empty);
  store.redo();
  assert.deepEqual(rooms(store).map((room) => room.rects.length), [2]);
  // leaving decorating and coming back: joining is the choice again
  store.setFloorMode('new');
  store.setOn(false); store.setOn(true);
  assert.equal(store.getState().edit.floorMode, 'join');
});

test('merging rooms: the neighbour goes into the picked room, the wall between them and what hung on it are gone, and one undo brings it all back', () => {
  const hung: OfficeLayout['wallItems'] = [
    { id: 'door-1', kind: 'door', side: 'N', line: 11, from: 5, to: 6, y0: 0, y1: 2.2 },
    { id: 'notice-2', kind: 'notice', side: 'N', line: 11, from: 1, to: 3, y0: 1, y1: 2.5 },
  ];
  const initial: OfficeDeco = {
    layout: {
      ...officeDefaultDeco().layout, wallItems: [...DEFAULT_OFFICE_LAYOUT.wallItems, ...hung],
      rooms: [
        ...DEFAULT_OFFICE_LAYOUT.rooms, { id: 'room-2', name: '방 2', rects: [{ x: 0, z: 11, w: 8, d: 3 }], floor: '#b08b63', wall: '#ece7dc' },
        { id: 'room-3', name: '창고', rects: [{ x: 20, z: 0, w: 3, d: 3 }], floor: '#4b5d7a', wall: '#cfc8ba' },
      ],
    },
    mySeat: DEFAULT_OFFICE_MY_SEAT,
  };
  const { store, saved } = open(initial);
  store.mergeRoom(1);
  assert.equal(store.getState().deco, initial, 'not while decorating is off');
  store.setOn(true);
  assert.equal(officeHits(store.getGrid(), 3.5, 11), true, 'before: the wall between them');
  // a room that does not touch the picked one is refused with the reason
  store.mergeRoom(2);
  assert.deepEqual([said(store), saved.length], ['맞닿아 있는 방끼리만 합칠 수 있어요.', 0]);
  store.mergeRoom(0); store.mergeRoom(7);
  assert.deepEqual([said(store), saved.length], ['합칠 방을 다시 골라 주세요.', 0]);
  // the neighbour: one step
  store.mergeRoom(1);
  const merged = store.getState().deco;
  assert.deepEqual(rooms(store).map((room) => [room.id, room.name, room.floor]), [['room-1', '사무실', DEFAULT_OFFICE_LAYOUT.rooms[0].floor], ['room-3', '창고', '#4b5d7a']]);
  assert.deepEqual(rooms(store)[0].rects, [{ x: 0, z: 0, w: 16, d: 11 }, { x: 0, z: 11, w: 8, d: 3 }]);
  assert.equal(officeHits(store.getGrid(), 3.5, 11), false, 'after: a body walks across where the wall was');
  assert.deepEqual(wallItems(store).map((item) => item.id), DEFAULT_OFFICE_LAYOUT.wallItems.map((item) => item.id), 'the door and the board on that wall went with it');
  assert.equal(merged.layout.props, initial.layout.props, 'the furniture is not touched');
  assert.equal(merged.mySeat, DEFAULT_OFFICE_MY_SEAT);
  assert.equal(said(store), '합쳤어요: 방 2 → 사무실. 사이 벽이 없어졌습니다. 사이 벽에 붙어 있던 것 2개는 함께 뗐어요. 되돌리기로 취소할 수 있어요.');
  assert.deepEqual([store.getState().edit.roomIndex, saved.length], [0, 1]);
  assert.equal(officeSavedLayoutProblem({ version: 1, layout: merged.layout, mySeat: merged.mySeat }), null);
  store.undo();
  assert.equal(store.getState().deco, initial, 'everything at once');
  // merging the other way round keeps the other room's name and colours, in the earlier of the two places in the list
  store.pickRoom(1);
  store.mergeRoom(0);
  assert.deepEqual(rooms(store).map((room) => [room.id, room.floor]), [['room-2', '#b08b63'], ['room-3', '#4b5d7a']]);
  assert.equal(store.getState().edit.roomIndex, 0);
});

test('the eraser: not under a person; the furniture and wall things on lifted floor go in the same step, and one undo brings all back', () => {
  const { store, saved } = open(officeDefaultDeco());
  store.setStanders(() => [{ x: 7.5, z: 8.5 }]);
  store.setOn(true);
  store.setTool('erase');
  dragOver(store, 6.5, 7.5, 8.5, 9.5);
  assert.deepEqual(store.getFloorArea(), { box: { x0: 6, z0: 7, x1: 9, z1: 10 }, ok: false, erase: true, dragging: true });
  store.pointerUp();
  assert.deepEqual([said(store), saved.length], [OFFICE_FLOOR_REFUSAL.stander, 0]);
  // the north-west corner: a bookshelf, a plant, desks… and the terrace door on that stretch of wall
  const before = store.getState().deco;
  dragOver(store, 0.5, 0.5, 3.5, 5.5);
  assert.equal(store.getFloorArea()?.ok, true);
  store.pointerUp();
  const after = store.getState().deco;
  assert.deepEqual(after.layout.rooms[0].rects, [{ x: 4, z: 0, w: 12, d: 6 }, { x: 0, z: 6, w: 16, d: 5 }]);
  assert.ok(after.layout.props.length < before.layout.props.length);
  assert.equal(wallItems(store).some((item) => item.id === 'terrace-1'), false);
  const gone = before.layout.props.length - after.layout.props.length;
  assert.equal(said(store), `바닥 24칸을 걷어 냈어요(가구 ${gone}개, 벽에 붙인 것 1개도 함께). 되돌리기로 취소할 수 있어요.`);
  assert.equal(saved.length, 1);
  assert.equal(officeHits(store.getGrid(), 2.5, 2.5), true, 'no floor, no standing');
  store.undo();
  assert.equal(store.getState().deco, before, 'everything at once');
  // every bit of floor cannot go
  dragOver(store, -3.5, -3.5, 30.5, 30.5); store.pointerUp();
  assert.equal(said(store), OFFICE_FLOOR_REFUSAL.stander);
  store.setStanders(() => []);
  dragOver(store, -3.5, -3.5, 30.5, 30.5); store.pointerUp();
  assert.equal(said(store), OFFICE_FLOOR_REFUSAL.last);
  assert.equal(store.getState().deco, before);
});

test('the wall tool: choose, point at a wall, press; what is on a wall is picked, dragged along walls and taken off', () => {
  const { store, saved } = open();
  store.setOn(true);
  store.setTool('floor');
  // a second room, walled off from the first (doors go on the wall between rooms)
  store.setFloorMode('new');
  dragOver(store, 2.5, 11.5, 7.5, 14.5); store.pointerUp();
  store.setTool('wall');
  assert.equal(store.getWallTarget(), null);
  store.chooseWall('door');
  assert.deepEqual([store.getState().edit.wallKind, said(store)], ['door', '붙일 벽을 누르세요: 문']);
  store.pointerMove({ x: 5.5, z: 5.5 });
  assert.equal(store.getWallTarget(), null, 'the middle of the floor is no wall');
  store.pointerMove({ x: 5.4, z: 11.3 });
  assert.deepEqual(store.getWallTarget(), { side: 'N', line: 11, from: 5, to: 6, y0: 0, y1: 2.2, ok: true });
  assert.equal(officeHits(store.getGrid(), 5.5, 11), true);
  assert.equal(store.pointerDown({ x: 5.4, z: 11.3 }), false, 'placing is not a drag');
  assert.deepEqual(wallItems(store).at(-1), { id: 'door-1', kind: 'door', side: 'N', line: 11, from: 5, to: 6, y0: 0, y1: 2.2 });
  assert.equal(officeHits(store.getGrid(), 5.5, 11), false, 'the way through is open at once');
  assert.equal(saved.length, 2);
  assert.equal(store.getState().edit.wallKind, 'door', 'still in hand, for the next one');
  // the same place again, an outer wall, no wall at all: refused with the reason, nothing saved
  assert.equal(store.getWallTarget()?.ok, false);
  store.pointerDown({ x: 5.4, z: 11.3 });
  assert.equal(said(store), '여기에는 붙일 수 없어요. 벽에 붙은 다른 것과 겹쳐요.');
  store.pointerDown({ x: 5.4, z: 0.3 });
  assert.equal(said(store), '문은 방과 방 사이의 벽에 붙여요.');
  store.chooseWall('window');
  store.pointerDown({ x: 4.4, z: 11.3 });
  assert.equal(said(store), '창문은 바깥벽에 붙여요.');
  store.pointerDown({ x: 0.3, z: 5.2 });
  assert.deepEqual(wallItems(store).at(-1), { id: 'window-2', kind: 'window', side: 'W', line: 0, from: 4, to: 6, y0: 1.05, y1: 2.4 });
  assert.equal(saved.length, 3);
  // Esc puts the kind down; then a press picks what is there and a drag moves it — a door by whole cells
  assert.equal(store.cancel(), true);
  assert.equal(store.getState().edit.wallKind, '');
  assert.equal(store.pointerDown({ x: 5.5, z: 11.3 }), true, 'a drag');
  assert.equal(store.getState().edit.wallId, 'door-1');
  assert.deepEqual(store.getWallTarget(), { side: 'N', line: 11, from: 5, to: 6, y0: 0, y1: 2.2, ok: true });
  store.pointerMove({ x: 3.3, z: 11.4 });
  assert.deepEqual(store.getWallTarget(), { side: 'N', line: 11, from: 3, to: 4, y0: 0, y1: 2.2, ok: true });
  store.pointerMove({ x: 8.5, z: 5.5 });
  assert.equal(store.getWallTarget()?.from, 3, 'off every wall it waits where it last fitted');
  assert.equal(saved.length, 3);
  store.pointerUp();
  assert.deepEqual([wallItems(store).find((item) => item.id === 'door-1')?.from, saved.length, said(store)], [3, 4, '옮겼어요: 문']);
  assert.deepEqual([officeHits(store.getGrid(), 5.5, 11), officeHits(store.getGrid(), 3.5, 11)], [true, false]);
  // a press and release without moving changes nothing
  store.pointerDown({ x: 3.5, z: 11.3 }); store.pointerUp();
  assert.equal(saved.length, 4);
  // the window dragged onto the board on the north wall: it cannot stay there, so it goes back
  assert.equal(store.pointerDown({ x: 0.3, z: 5 }), true);
  assert.equal(store.getState().edit.wallId, 'window-2');
  store.pointerMove({ x: 7, z: 0.3 });
  assert.equal(store.getWallTarget()?.ok, false);
  store.pointerUp();
  assert.deepEqual([wallItems(store).at(-1)?.side, saved.length, said(store)], ['W', 4, '붙일 수 없는 자리라 원래 자리로 돌렸어요.']);
  // Delete takes the picked one off; undo puts it back
  store.removeSelected();
  assert.deepEqual([wallItems(store).some((item) => item.id === 'window-2'), store.getState().edit.wallId, saved.length], [false, null, 5]);
  assert.equal(said(store), '뗐어요: 창문. 되돌리기로 취소할 수 있어요.');
  store.undo();
  assert.equal(wallItems(store).some((item) => item.id === 'window-2'), true);
  // pressing bare wall drops the pick
  store.pointerDown({ x: 3.5, z: 11.3 });
  store.pointerUp();
  assert.equal(store.getState().edit.wallId, 'door-1');
  store.pointerDown({ x: 12.5, z: 5.5 });
  assert.equal(store.getState().edit.wallId, null);
});

test('one tool at a time: switching puts down what was in hand, and a drag that is cut off or cancelled changes nothing', () => {
  const { store, saved } = open();
  store.setOn(true);
  store.choose('desk');
  store.setTool('floor');
  assert.deepEqual([store.getState().edit.place, store.getPlaceShape()], ['', null]);
  // the other tools' buttons and keys do nothing here
  store.choose('desk'); store.rotate(); store.chooseWall('door');
  assert.deepEqual([store.getState().edit.place, store.getState().edit.wallKind], ['', '']);
  store.pointerMove({ x: 5.5, z: 5.5 });
  assert.equal(store.getPlacement(), null);
  assert.equal(store.getWallTarget(), null);
  // a drag cut off (the window lost the pointer): nothing is laid
  dragOver(store, 2.5, 11.5, 7.5, 14.5);
  store.pointerCancel();
  assert.deepEqual([store.isDragging(), rooms(store).length, saved.length], [false, 1, 0]);
  store.pointerUp();
  assert.equal(rooms(store).length, 1);
  // Esc during a drag drops the drag
  dragOver(store, 2.5, 11.5, 7.5, 14.5);
  assert.equal(store.cancel(), true);
  store.pointerUp();
  assert.deepEqual([store.isDragging(), rooms(store).length, saved.length], [false, 1, 0]);
  assert.equal(store.cancel(), false, 'nothing left to drop');
  // switching tools mid-drag drops it too
  dragOver(store, 2.5, 11.5, 7.5, 14.5);
  store.setTool('wall');
  store.pointerUp();
  assert.equal(rooms(store).length, 1);
  store.chooseWall('notice');
  store.setTool('prop');
  assert.deepEqual([store.getState().edit.wallKind, store.getFloorArea(), store.getWallTarget()], ['', null, null]);
  // the panel's room picker
  store.pickRoom(3); store.pickRoom(-1); store.pickRoom(0.5);
  assert.equal(store.getState().edit.roomIndex, 0);
  // leaving decorating puts everything down
  store.setTool('erase');
  store.setOn(false);
  assert.equal(store.getState().edit.tool, 'prop');
  assert.equal(store.getFloorArea(), null);
});

test('a picture I drew is placed like any piece; deleting the picture takes its pieces away in one saved step that undo cannot bring back', () => {
  const { store, saved } = open();
  // with decorating off nothing is dropped
  assert.equal(store.dropKind('desk'), 0);
  store.setOn(true);
  store.choose('art-s21-1');
  assert.equal(store.getState().edit.place, 'art-s21-1');
  store.pointerMove({ x: 5, z: 4.5 });
  assert.deepEqual(store.getPlacement()!.box, { x0: 4, z0: 4, x1: 6, z1: 5 }, 'two cells wide, one deep');
  store.rotate();
  assert.deepEqual(store.getPlacement()!.box, { x0: 4, z0: 4, x1: 6, z1: 5 }, 'a standing picture is not turned');
  store.pointerDown({ x: 5, z: 4.5 });
  assert.equal(officeHits(store.getGrid(), 5, 4.5), true, 'it blocks the way');
  store.choose('art-f22-2');
  store.pointerMove({ x: 9, z: 3 });
  store.pointerDown({ x: 9, z: 3 });
  assert.equal(officeHits(store.getGrid(), 9, 3), false, 'a floor picture is walked over');
  store.pointerDown({ x: 12, z: 3 });
  store.choose('desk');
  store.pointerDown({ x: 3, z: 8 });
  store.choose('art-f22-2');
  assert.deepEqual(props(store).map((prop) => prop.kind), ['art-s21-1', 'art-f22-2', 'art-f22-2', 'desk']);
  assert.equal(officeSavedLayoutProblem({ version: 1, layout: store.getState().deco.layout, mySeat: null }), null, 'the layout file takes them');
  const before = saved.length;
  // deleting the floor picture while it is in hand: both copies go, the hand is emptied, and it is saved once
  assert.equal(store.dropKind('art-f22-2'), 2);
  assert.deepEqual(props(store).map((prop) => prop.kind), ['art-s21-1', 'desk']);
  assert.equal(store.getState().edit.place, '');
  assert.equal(store.getPlaceShape(), null);
  assert.equal(saved.length, before + 1);
  assert.equal(saved.at(-1), store.getState().deco);
  assert.deepEqual([store.getState().canUndo, store.getState().canRedo], [false, false], 'no way back to a layout that points at a deleted picture');
  // a picture that is placed nowhere: nothing to save, but earlier steps that held it are forgotten all the same
  store.choose('art-s11-5');
  store.pointerDown({ x: 12, z: 8 });
  store.choose('art-s11-5');
  store.pointerDown({ x: 12, z: 8 });
  assert.equal(store.getSelection()?.prop.kind, 'art-s11-5');
  store.removeSelected();
  assert.equal(store.getState().canUndo, true);
  const count = saved.length;
  assert.equal(store.dropKind('art-s11-5'), 0);
  assert.equal(saved.length, count);
  assert.equal(store.getState().canUndo, false);
  // the picked piece is let go when its picture is deleted
  store.pointerDown({ x: 5, z: 4.5 });
  assert.equal(store.getSelection()?.prop.kind, 'art-s21-1');
  assert.equal(store.dropKind('art-s21-1'), 1);
  assert.equal(store.getSelection(), null);
  assert.deepEqual(props(store).map((prop) => prop.kind), ['desk']);
  assert.equal(officeHits(store.getGrid(), 5, 4.5), false, 'the route map follows');
  // the panel can leave a line for the person
  store.note('그림을 지웠어요.');
  assert.equal(store.getState().edit.message, '그림을 지웠어요.');
});

// ─── colours and patterns ───

const cellsOf = (store: OfficeDecoStore) => { const grid = store.getGrid(); return [[...grid.cells], grid.walls, [...grid.openEdges].sort()]; };

test('furniture colour: any #rrggbb, not only the swatches; dragging in the colour window is one undo step saved once; colours picked by hand are kept for the visit', () => {
  const { store, saved, heard } = open({ layout: { ...empty, props: [{ id: 'a', kind: 'sofa', x: 4, z: 4, rot: 0 }, { id: 'b', kind: 'chair', x: 9, z: 4, rot: 0 }] }, mySeat: null });
  store.pickTint('#123456');
  assert.equal(props(store)[0].tint, undefined, 'not while decorating is off');
  store.setOn(true);
  assert.deepEqual(store.getState().recentTints, []);
  store.pickTint('#123456');
  assert.equal(saved.length, 0, 'nothing picked, nothing coloured');
  store.pointerDown({ x: 5, z: 4.5 }); store.pointerUp();
  assert.equal(store.getState().edit.selectedId, 'a');
  // a colour that is on no swatch
  store.pickTint('#123456');
  assert.deepEqual(props(store)[0], { id: 'a', kind: 'sofa', x: 4, z: 4, rot: 0, tint: '#123456' });
  assert.equal(saved.length, 1);
  assert.match(said(store), /색을 바꿨어요: 소파/);
  assert.deepEqual(store.getState().recentTints, [], 'a swatch press is not remembered: the swatch is still there');
  // what is not a stored colour is not taken
  for (const bad of ['red', '#fff', '#ABCDEF', '', '#12345', '#1234567']) store.pickTint(bad, { custom: true });
  assert.equal(props(store)[0].tint, '#123456');
  assert.deepEqual([saved.length, store.getState().recentTints.length], [1, 0]);
  // the colour window: many values while dragging — shown at once, never saved, one step in the history
  const before = cellsOf(store);
  for (const hex of ['#200000', '#400000', '#600000', '#800000', '#a00000']) store.pickTint(hex, { live: true });
  assert.equal(props(store)[0].tint, '#a00000', 'shown as it goes');
  assert.equal(saved.length, 1, 'not saved while dragging');
  assert.deepEqual(store.getState().recentTints, [], 'nor remembered until the window closes');
  store.pickTint('#a00000', { custom: true });
  assert.equal(saved.length, 2, 'saved once when the window closes');
  assert.equal(saved[1], store.getState().deco);
  assert.deepEqual(store.getState().recentTints, ['#a00000']);
  assert.deepEqual(cellsOf(store), before, 'a colour changes nothing that is walked on');
  store.undo();
  assert.equal(props(store)[0].tint, '#123456', 'one undo takes the whole drag back');
  store.undo();
  assert.equal(props(store)[0].tint, undefined);
  assert.equal(store.getState().canUndo, false, 'two colour changes, two steps — not one per value dragged through');
  store.redo(); store.redo();
  assert.equal(props(store)[0].tint, '#a00000');
  assert.deepEqual(store.getState().recentTints, ['#a00000'], 'what I picked by hand outlives undo: it is not part of the layout');
  // the window closed on another value than the last one shown (or opened and closed with no drag): a step of its own
  store.pointerDown({ x: 5, z: 4.5 }); store.pointerUp();
  store.pickTint('#0000a0', { live: true });
  store.pickTint('#0000b0', { custom: true });
  assert.equal(props(store)[0].tint, '#0000b0');
  store.undo();
  assert.equal(props(store)[0].tint, '#0000a0');
  store.undo();
  assert.equal(props(store)[0].tint, '#a00000');
  store.redo(); store.redo();
  // most recent first, each once, six at most
  store.pointerDown({ x: 5, z: 4.5 }); store.pointerUp();
  for (const hex of ['#010101', '#020202', '#a00000', '#030303', '#040404', '#050505', '#060606']) store.pickTint(hex, { custom: true });
  assert.deepEqual(store.getState().recentTints, ['#060606', '#050505', '#040404', '#030303', '#a00000', '#020202']);
  // a remembered colour goes on another piece with one press; the same colour again is no edit
  store.pointerDown({ x: 9.5, z: 4.5 }); store.pointerUp();
  assert.equal(store.getState().edit.selectedId, 'b');
  const count = saved.length;
  store.pickTint('#a00000');
  assert.equal(props(store)[1].tint, '#a00000');
  store.pickTint('#a00000');
  assert.equal(saved.length, count + 1);
  // "closed" with nothing picked in the window (no drag, and the colour the piece already has): nothing to save, nothing to remember
  const state = store.getState();
  store.pickTint('#a00000', { custom: true });
  assert.equal(store.getState(), state);
  assert.equal(saved.length, count + 1);
  // the panel hears of a new remembered colour at the "closed" news, though the layout is the one the drag left
  store.pickTint('#a10000', { live: true });
  const panel = heard().panel, dragged = store.getState();
  store.pickTint('#a10000', { custom: true });
  assert.equal(saved.length, count + 2);
  assert.deepEqual(store.getState().recentTints[0], '#a10000');
  assert.ok(heard().panel > panel && store.getState() !== dragged);
  assert.equal(store.getState().deco, dragged.deco);
  // what is being placed is coloured the same way, with nothing saved and nothing to undo until it is put down
  store.choose('sofa');
  const steps = saved.length;
  for (const hex of ['#00a000', '#00b000']) store.pickTint(hex, { live: true });
  assert.equal(store.getState().edit.tint, '#00b000');
  store.pickTint('#00b000', { custom: true });
  assert.deepEqual([saved.length, store.getState().recentTints[0]], [steps, '#00b000']);
  store.pointerDown({ x: 5.5, z: 8.5 });
  assert.equal(props(store).at(-1)!.tint, '#00b000');
  assert.equal(saved.length, steps + 1);
  // remembered colours are not written anywhere: the saved value is the layout and my seat, as before
  assert.deepEqual(Object.keys(saved.at(-1)!).sort(), ['layout', 'mySeat']);
  assert.equal(officeSavedLayoutProblem({ version: 1, ...saved.at(-1)! }), null);
});

// The three tests below replay what the colour window really sends in the app's engine (Electron 33, measured with the real window
// in an offscreen page): `input` for every value dragged through; `change` ("closed") only when the window closes on a new value —
// about 10 ms AFTER the press that closed it has reached the stage; and on Esc one `input` with the colour the window opened with
// and no `change` at all.

test('the colour window left by pressing the floor or another piece: what was dragged is saved and remembered there and then, and the late "closed" of another piece changes nothing', () => {
  const chairColour = officeFurniture('chair')!.colors[0];
  const { store, saved } = open({ layout: { ...empty, props: [{ id: 'a', kind: 'sofa', x: 4, z: 4, rot: 0 }, { id: 'b', kind: 'chair', x: 9, z: 4, rot: 0 }] }, mySeat: null });
  store.setOn(true);
  store.pointerDown({ x: 5, z: 4.5 }); store.pointerUp();
  assert.equal(store.getState().edit.selectedId, 'a');
  // (1) the empty floor is pressed: the piece is let go and its box — the colour field with it — leaves the panel. No "closed" ever comes.
  for (const hex of ['#200000', '#400000', '#a00000']) store.pickTint(hex, { live: true });
  assert.equal(saved.length, 0);
  assert.equal(store.pointerDown({ x: 1.5, z: 9.5 }), true); store.pointerUp();
  assert.equal(store.getState().edit.selectedId, null);
  assert.equal(props(store)[0].tint, '#a00000');
  assert.equal(saved.length, 1, 'saved the moment the piece is let go — not left for whatever is edited next');
  assert.equal(saved[0], store.getState().deco);
  assert.deepEqual(store.getState().recentTints, ['#a00000'], 'and remembered: it was picked by hand');
  // nothing more is saved for it later, and one undo takes the whole drag back
  store.pointerDown({ x: 5, z: 4.5 }); store.pointerUp();
  store.setOn(false); store.setOn(true);
  assert.equal(saved.length, 1);
  store.undo();
  assert.equal(props(store)[0].tint, undefined);
  assert.equal(store.getState().canUndo, false);
  store.redo();
  // (2) another piece is pressed: the field is re-filled with THAT piece's colour, and that is what the late "closed" brings
  store.pointerDown({ x: 5, z: 4.5 }); store.pointerUp();
  for (const hex of ['#002000', '#00b000']) store.pickTint(hex, { live: true });
  const count = saved.length;
  assert.equal(store.pointerDown({ x: 9.5, z: 4.5 }), true);
  assert.equal(store.getState().edit.selectedId, 'b');
  assert.equal(saved.length, count + 1, 'the sofa is saved the moment the chair is picked');
  assert.equal(saved.at(-1)!.layout.props[0].tint, '#00b000');
  assert.deepEqual(store.getState().recentTints, ['#00b000', '#a00000']);
  const picked = store.getState();
  store.pickTint(chairColour, { custom: true });
  assert.equal(store.getState(), picked, 'the chair\'s own colour, which nobody picked: not remembered, nothing said, nothing saved');
  assert.doesNotMatch(said(store), /색을 바꿨어요: 의자/);
  store.pointerUp();
  assert.deepEqual([props(store)[0].tint, props(store)[1].tint, saved.length], ['#00b000', undefined, count + 1]);
  store.undo();
  assert.equal(props(store)[0].tint, '#a00000', 'still one step for the drag');
  // (3) the same piece is pressed (the usual way to close the window): the field stays, "closed" comes and ends it as always
  store.pointerDown({ x: 5, z: 4.5 }); store.pointerUp();
  for (const hex of ['#000020', '#0000c0']) store.pickTint(hex, { live: true });
  const before = saved.length;
  store.pointerDown({ x: 5, z: 4.5 });
  assert.equal(saved.length, before, 'still open as far as the store knows');
  store.pickTint('#0000c0', { custom: true });
  store.pointerUp();
  assert.equal(saved.length, before + 1);
  assert.deepEqual(store.getState().recentTints, ['#0000c0', '#00b000', '#a00000']);
  assert.match(said(store), /색을 바꿨어요: 소파/);
});

test('Esc in the colour window sends the first colour again and no "closed": the layout is the very one from before the drag, with nothing left to undo', () => {
  const sofaColour = officeFurniture('sofa')!.colors[0];
  const { store, saved } = open({ layout: { ...empty, props: [{ id: 'a', kind: 'sofa', x: 4, z: 4, rot: 0 }] }, mySeat: null });
  store.setOn(true);
  const pickSofa = () => { store.pointerDown({ x: 5, z: 4.5 }); store.pointerUp(); };
  pickSofa();
  // furniture that has no colour of its own
  const first = store.getState().deco;
  for (const hex of ['#200000', '#400000']) store.pickTint(hex, { live: true });
  assert.equal(store.getState().canUndo, true);
  store.pickTint(sofaColour, { live: true });
  assert.equal(store.getState().deco, first, 'not a copy with the first colour written on the piece');
  assert.equal(store.getState().canUndo, false, 'no step that undoes nothing');
  assert.deepEqual([saved.length, store.getState().recentTints.length], [0, 0]);
  // what could be redone before the cancelled pick can still be redone
  store.pickTint('#123456');
  store.undo();
  assert.equal(store.getState().canRedo, true);
  pickSofa();
  store.pickTint('#aa0000', { live: true });
  assert.equal(store.getState().canRedo, false);
  store.pickTint(sofaColour, { live: true });
  assert.deepEqual([store.getState().canUndo, store.getState().canRedo], [false, true]);
  assert.equal(store.getState().deco, first);
  // the window is still open after the first Esc: dragging on is a drag like any other — one step, saved at "closed"
  const count = saved.length;
  for (const hex of ['#bb0000', '#cc0000']) store.pickTint(hex, { live: true });
  store.pickTint('#cc0000', { custom: true });
  assert.deepEqual([props(store)[0].tint, saved.length, store.getState().recentTints[0]], ['#cc0000', count + 1, '#cc0000']);
  store.undo();
  assert.equal(store.getState().deco, first);
  assert.equal(store.getState().canUndo, false);

  // a room colour
  const wall = rooms(store)[0].wall, room = store.getState().deco;
  store.setRoomColor(0, 'wall', '#101010', true);
  store.setRoomColor(0, 'wall', wall, true);
  assert.equal(store.getState().deco, room);
  assert.equal(store.getState().canUndo, false);

  // the second colour of a pattern: the room has none of its own — the window opens with the one worked out from the floor colour
  store.setRoomPattern(0, { kind: 'tile' });
  const tiled = store.getState().deco, shown = officeFloorSecondOf(rooms(store)[0]), saves = saved.length;
  store.setRoomPattern(0, { second: shown }, true);
  assert.equal(store.getState().deco, tiled, 'a drag that begins on the colour already shown is no drag');
  store.setRoomPattern(0, { second: '#c66d2a' }, true);
  assert.deepEqual(rooms(store)[0].pattern, { kind: 'tile', second: '#c66d2a' });
  store.setRoomPattern(0, { second: shown }, true);
  assert.equal(store.getState().deco, tiled, 'Esc does not pin the worked-out colour on the room');
  assert.deepEqual(rooms(store)[0].pattern, { kind: 'tile' });
  assert.equal(saved.length, saves);
  store.undo();
  assert.equal('pattern' in rooms(store)[0], false, 'the step before the cancelled pick is the one undone');
  store.redo();
  // so the grout still follows the floor colour
  store.setRoomColor(0, 'floor', '#4b5d7a');
  assert.equal(officeFloorSecondOf(rooms(store)[0]), officeFloorSecond('tile', '#4b5d7a'));
  // and a "closed" bringing the colour the room already shows writes nothing either
  const now = store.getState().deco, kept = saved.length;
  store.setRoomPattern(0, { second: officeFloorSecondOf(rooms(store)[0]) });
  assert.equal(store.getState().deco, now);
  assert.equal(saved.length, kept);
  // a colour of its own stays when the floor colour changes, and can be taken off again (the button "match the floor colour")
  store.setRoomPattern(0, { second: '#000000' });
  store.setRoomColor(0, 'floor', '#101010');
  assert.deepEqual(rooms(store)[0].pattern, { kind: 'tile', second: '#000000' });
  store.setRoomPattern(0, { second: null });
  assert.deepEqual(rooms(store)[0].pattern, { kind: 'tile' });
});

test('a colour drag belongs to the one thing it began on: picking another room ends it there, and a drag begun on something else is a step of its own', () => {
  const initial: OfficeDeco = {
    layout: {
      ...empty, wallItems: [],
      rooms: [...DEFAULT_OFFICE_LAYOUT.rooms, { id: 'room-2', name: '방 2', rects: [{ x: 0, z: 11, w: 8, d: 3 }], floor: '#b08b63', wall: '#ece7dc' }],
    },
    mySeat: null,
  };
  const { store, saved } = open(initial);
  store.setOn(true);
  store.setRoomColor(0, 'floor', '#101010', true);
  store.pickRoom(1);
  assert.equal(saved.length, 1, 'saved when the room it was for is no longer the one in the panel');
  assert.equal(saved[0].layout.rooms[0].floor, '#101010');
  // the late "closed" brings the newly picked room's own colour: nothing to do
  const picked = store.getState();
  store.setRoomColor(1, 'floor', '#b08b63');
  assert.equal(store.getState(), picked);
  assert.equal(saved.length, 1);
  // two drags on two things with no "closed" between them
  store.setRoomColor(1, 'floor', '#202020', true);
  store.setRoomColor(1, 'wall', '#303030', true);
  assert.equal(saved.length, 2, 'the first is saved when the second begins');
  assert.equal(saved[1].layout.rooms[1].floor, '#202020');
  store.setRoomColor(1, 'wall', '#303030');
  assert.equal(saved.length, 3);
  store.undo();
  assert.deepEqual([rooms(store)[1].floor, rooms(store)[1].wall], ['#202020', '#ece7dc']);
  store.undo();
  assert.deepEqual([rooms(store)[1].floor, rooms(store)[1].wall], ['#b08b63', '#ece7dc']);
  store.undo();
  assert.equal(store.getState().deco, initial);
  // the second colour of room 2's pattern, then the furniture tool: saved there (as before)
  store.setRoomPattern(1, { kind: 'check' });
  store.setRoomPattern(1, { second: '#404040' }, true);
  const count = saved.length;
  store.setTool('floor');
  assert.equal(saved.length, count + 1);
  assert.deepEqual(saved.at(-1)!.layout.rooms[1].pattern, { kind: 'check', second: '#404040' });
  assert.deepEqual(store.getState().recentTints, [], 'a room colour is remembered only when the caller says it was picked by hand (tests/officeNames.test.ts)');
  // a furniture colour is being dragged when news of another thing comes — even news that changes nothing: the piece's colour is
  // saved and the panel hears of the remembered colour at once
  store.setTool('prop');
  store.choose('chair');
  store.pointerDown({ x: 5.5, z: 5.5 });
  store.cancel();
  store.pointerDown({ x: 5.5, z: 5.5 }); store.pointerUp();
  assert.ok(store.getState().edit.selectedId);
  store.pickTint('#123456', { live: true });
  const kept = saved.length;
  store.setRoomColor(1, 'wall', rooms(store)[1].wall, true);
  assert.equal(saved.length, kept + 1);
  assert.equal(saved.at(-1)!.layout.props.at(-1)!.tint, '#123456');
  assert.deepEqual(store.getState().recentTints, ['#123456']);
});

test('floor patterns: a kind or a tweak is one step that is saved, undone and redone; nothing that is walked on changes; a merged room keeps the pattern of the room that stays', () => {
  const initial: OfficeDeco = {
    layout: {
      ...empty, wallItems: [],
      rooms: [...DEFAULT_OFFICE_LAYOUT.rooms, { id: 'room-2', name: '방 2', rects: [{ x: 0, z: 11, w: 8, d: 3 }], floor: '#b08b63', wall: '#ece7dc' }],
    },
    mySeat: null,
  };
  const { store, saved } = open(initial);
  store.setRoomPattern(1, { kind: 'check' });
  assert.equal(store.getState().deco, initial, 'not while decorating is off');
  store.setOn(true);
  const walked = cellsOf(store);
  store.setRoomPattern(1, { kind: 'check' });
  assert.deepEqual(rooms(store)[1].pattern, { kind: 'check' });
  assert.equal(rooms(store)[0], initial.layout.rooms[0]);
  assert.equal(rooms(store)[1].rects, initial.layout.rooms[1].rects);
  assert.equal(said(store), '바닥 무늬를 바꿨어요: 방 2 · 체크');
  assert.equal(saved.length, 1);
  assert.equal(saved[0], store.getState().deco);
  assert.deepEqual(cellsOf(store), walked, 'the route map is the same');
  store.setRoomPattern(1, { kind: 'check' });
  assert.equal(saved.length, 1, 'the same pattern is no edit');
  store.setRoomPattern(5, { kind: 'check' });
  assert.equal(saved.length, 1, 'a room that is not there');
  // tweaks: a size is a step
  store.setRoomPattern(1, { size: 3 });
  assert.deepEqual(rooms(store)[1].pattern, { kind: 'check', size: 3 });
  assert.equal(saved.length, 2);
  // the second colour in the colour window: shown as it goes, one step, saved once
  for (const hex of ['#101010', '#202020', '#303030']) store.setRoomPattern(1, { second: hex }, true);
  assert.deepEqual(rooms(store)[1].pattern, { kind: 'check', second: '#303030', size: 3 });
  assert.equal(saved.length, 2);
  store.setRoomPattern(1, { second: '#303030' });
  assert.equal(saved.length, 3);
  assert.deepEqual(saved[2].layout.rooms[1].pattern, { kind: 'check', second: '#303030', size: 3 });
  store.undo();
  assert.deepEqual(rooms(store)[1].pattern, { kind: 'check', size: 3 }, 'one undo takes the whole drag back');
  store.undo();
  assert.deepEqual(rooms(store)[1].pattern, { kind: 'check' });
  store.undo();
  assert.equal(store.getState().deco, initial, 'all the way back: the very value it started from');
  assert.equal(store.getState().canUndo, false);
  store.redo(); store.redo(); store.redo();
  assert.deepEqual(rooms(store)[1].pattern, { kind: 'check', second: '#303030', size: 3 });
  assert.equal(saved.at(-1), store.getState().deco, 'every undo and redo is saved');
  assert.deepEqual(cellsOf(store), walked);
  assert.equal(officeSavedLayoutProblem({ version: 1, ...store.getState().deco }), null, 'the file takes it');
  // the room's colours and its pattern are changed apart
  store.setRoomColor(1, 'floor', '#4b5d7a');
  assert.deepEqual([rooms(store)[1].floor, rooms(store)[1].pattern], ['#4b5d7a', { kind: 'check', second: '#303030', size: 3 }]);

  // floor laid against a patterned room joins it and keeps its pattern; a new room starts with planks; lifting floor keeps what is left
  store.setTool('floor');
  dragOver(store, 8.5, 11.5, 9.5, 13.5); store.pointerUp();
  assert.match(said(store), /^(이어 붙였어요|넓혔어요)/);
  assert.deepEqual(rooms(store)[1].pattern, { kind: 'check', second: '#303030', size: 3 });
  store.setFloorMode('new');
  dragOver(store, 20.5, 0.5, 22.5, 2.5); store.pointerUp();
  assert.equal(rooms(store).length, 3);
  assert.equal('pattern' in rooms(store)[2], false, 'a new room: planks, like every room before patterns');
  store.setTool('erase');
  dragOver(store, 9.5, 13.5, 9.5, 13.5); store.pointerUp();
  assert.deepEqual(rooms(store)[1].pattern, { kind: 'check', second: '#303030', size: 3 });
  // merging: the room that stays keeps its own pattern — the picked room's, whichever of the two had one
  store.pickRoom(1); store.mergeRoom(0);
  assert.match(said(store), /^합쳤어요/);
  assert.equal(rooms(store).length, 2);
  assert.deepEqual([rooms(store)[0].id, rooms(store)[0].pattern], ['room-2', { kind: 'check', second: '#303030', size: 3 }]);
  store.undo();
  store.pickRoom(0); store.mergeRoom(1);
  assert.deepEqual([rooms(store).length, rooms(store)[0].id, 'pattern' in rooms(store)[0]], [2, 'room-1', false], 'the big room had none, so the whole floor is planks');
  store.undo();
  assert.deepEqual(rooms(store)[1].pattern, { kind: 'check', second: '#303030', size: 3 }, 'and undo brings the pattern back with the wall');

  // a tile I drew, and the picture deleted: the room is back to planks in one saved step that undo cannot bring back
  store.setRoomPattern(2, { kind: 'art', art: 'art-f11-1' });
  assert.equal(said(store), `바닥 무늬를 바꿨어요: ${rooms(store)[2].name} · 직접 그린 것`);
  store.setRoomPattern(0, { kind: 'art', art: 'art-s11-1' });
  assert.equal('pattern' in rooms(store)[0], false, 'a standing picture is no tile');
  const count = saved.length;
  assert.equal(store.dropKind('art-f11-1'), 0, 'no piece was placed with it');
  assert.equal('pattern' in rooms(store)[2], false);
  assert.deepEqual(rooms(store)[1].pattern, { kind: 'check', second: '#303030', size: 3 });
  assert.equal(saved.length, count + 1);
  assert.equal(saved.at(-1), store.getState().deco);
  assert.deepEqual([store.getState().canUndo, store.getState().canRedo], [false, false]);
  // "back to the first layout" takes the patterns too, and that can be undone
  store.reset();
  assert.equal(rooms(store).some((room) => 'pattern' in room), false);
  store.undo();
  assert.deepEqual(rooms(store)[1].pattern, { kind: 'check', second: '#303030', size: 3 });
});

test('a tile being drawn remembers its room by id: when a room before it is lifted away meanwhile, the tile still goes down on the room it was drawn for — and on none if that room is gone', () => {
  // The tile editor takes over the panel, but the stage goes on taking the eraser and Ctrl+Z. A room's place in the list is not
  // its name: with the first room lifted, the second is the first.
  const initial: OfficeDeco = {
    layout: {
      ...empty, wallItems: [],
      rooms: [
        { id: 'room-3', name: '방 3', rects: [{ x: 20, z: 0, w: 2, d: 2 }], floor: '#9a9cab', wall: '#ece7dc' },
        ...DEFAULT_OFFICE_LAYOUT.rooms,
        { id: 'room-2', name: '방 2', rects: [{ x: 0, z: 11, w: 8, d: 3 }], floor: '#b08b63', wall: '#ece7dc' },
      ],
    },
    mySeat: null,
  };
  const { store } = open(initial);
  store.setOn(true);
  const target = 'room-2', deco = () => store.getState().deco;
  assert.equal(officeDecoRoomIndex(deco(), target), 2);
  assert.equal(officeDecoRoomIndex(deco(), undefined), -1);
  assert.equal(officeDecoRoomIndex(deco(), 'room-9'), -1);
  // the small room at the head of the list is lifted away while the tile is being drawn
  store.setTool('erase');
  dragOver(store, 20.5, 0.5, 21.5, 1.5); store.pointerUp();
  assert.deepEqual(rooms(store).map((room) => room.id), ['room-1', 'room-2']);
  const at = officeDecoRoomIndex(deco(), target);
  assert.equal(at, 1, 'the number it had now names no room at all — or, with more rooms, another one');
  store.setRoomPattern(at, { kind: 'art', art: 'art-f11-1' });
  assert.deepEqual(rooms(store).map((room) => [room.id, room.pattern]), [['room-1', undefined], ['room-2', { kind: 'art', art: 'art-f11-1' }]]);
  // undo twice: the tile is off, the small room is back, and the id finds the room where it is again
  store.undo(); store.undo();
  assert.deepEqual(rooms(store).map((room) => room.id), ['room-3', 'room-1', 'room-2']);
  assert.equal(officeDecoRoomIndex(deco(), target), 2);
  // the room the tile was for is lifted away: there is no room to lay it on
  dragOver(store, 0.5, 11.5, 7.5, 13.5); store.pointerUp();
  assert.deepEqual(rooms(store).map((room) => room.id), ['room-3', 'room-1']);
  assert.equal(officeDecoRoomIndex(deco(), target), -1);
  // the screens keep to it: the floor section hands the editor the room's id, and the editor looks the room up when it lays the tile
  const section = readFileSync(new URL('../src/features/office/ui/OfficeFloorSection.tsx', import.meta.url), 'utf8');
  const editor = readFileSync(new URL('../src/features/office/ui/OfficeArtSection.tsx', import.meta.url), 'utf8');
  assert.equal(section.match(/onDraw\([^)]*\)/g)?.every((call) => call.endsWith('room.id)')), true, section.match(/onDraw\([^)]*\)/g)?.join(' '));
  assert.match(editor, /officeDecoRoomIndex\(deco, tileRoomId\)/);
  assert.match(editor, /store\.setRoomPattern\(tileIndex, /);
  assert.doesNotMatch(editor, /rooms\[tileRoom/);
  // and with the room gone it neither lays the tile elsewhere nor says it is in hand to be placed (the tool may not be the furniture tool)
  const gone = editor.indexOf('} else if (place && !blank && tile) {'), placed = editor.indexOf('store.choose(kind);');
  assert.ok(gone > 0 && gone < placed, 'the "room is gone" branch comes before the one that picks the drawing to be placed');
  assert.doesNotMatch(editor.slice(gone, editor.indexOf('} else if (place && !blank) {', gone)), /setRoomPattern|choose\(/);
});

// ─── seats that belong to somebody (seen together) ───

/** A few seats without owners and my seat in the old field, opened by me. */
function seated(canEdit = true, mySeat: string | null = 'p-2') {
  const props = [{ id: 'p-1', kind: 'chair', x: 2, z: 2, rot: 0 as const }, { id: 'p-2', kind: 'chair', x: 5, z: 2, rot: 0 as const }, { id: 'p-3', kind: 'stool', x: 8, z: 2, rot: 0 as const }];
  const saved: OfficeDeco[] = [], store = new OfficeDecoStore({ initial: { layout: { ...empty, props }, mySeat }, canEdit, me: 'me', onCommit: (deco) => { saved.push(deco); } });
  store.setOn(true);
  const owners = () => store.getState().deco.layout.props.map((prop) => prop.seat?.owner ?? null);
  return { store, saved, owners, mine: () => store.getState().deco.mySeat, says: () => store.getState().edit.message };
}

test('opening fills my old seat in without saving; giving a seat away is one step of undo and moves nobody else', () => {
  const { store, saved, owners, mine, says } = seated();
  assert.deepEqual([owners(), mine(), saved.length, store.getState().canUndo], [[null, 'me', null], 'p-2', 0, false]);
  assert.equal(store.setSeatOwner('p-1', 'u-2', '김철'), true);
  assert.deepEqual([owners(), mine(), saved.length, says()], [['u-2', 'me', null], 'p-2', 1, '이 자리의 주인을 김철로 정했어요.']);
  // my own seat to somebody else: I have none. One undo brings both back as they were.
  store.setSeatOwner('p-2', 'u-2', '김철');
  assert.deepEqual([owners(), mine()], [[null, 'u-2', null], null]);
  store.undo();
  assert.deepEqual([owners(), mine(), saved.at(-1)!.mySeat], [['u-2', 'me', null], 'p-2', 'p-2']);
  store.redo();
  assert.deepEqual([owners(), mine(), saved.at(-1)!.mySeat], [[null, 'u-2', null], null, null]);
  store.setSeatOwner('p-2', null);
  assert.deepEqual([owners(), says()], [[null, null, null], '이 자리의 주인을 비웠어요.']);
  const count = saved.length;
  assert.deepEqual([store.setSeatOwner('p-2', null), store.setSeatOwner('p-9', 'u-2'), saved.length], [false, false, count]);
  store.setOn(false);
  assert.equal(store.setSeatOwner('p-2', 'u-2'), false, 'only while decorating');
});

test('"my seat" is a shortcut for owning the chair; a copy of a chair belongs to nobody, and a chair taken away leaves its owner without one', () => {
  const { store, owners, mine, says } = seated();
  store.pointerDown({ x: 8.5, z: 2.5 }); store.pointerUp();
  store.makeMine();
  assert.deepEqual([owners(), mine(), says()], [[null, null, 'me'], 'p-3', '이 스툴을 내 자리로 정했어요.']);
  store.duplicateSelected();
  store.pointerMove({ x: 11, z: 6 }); store.pointerDown({ x: 11, z: 6 }); store.pointerUp();
  assert.deepEqual([owners(), mine()], [[null, null, 'me', null], 'p-3'], 'the copy is nobody\'s');
  store.setOn(false); store.setOn(true);
  store.pointerDown({ x: 8.5, z: 2.5 }); store.pointerUp();
  assert.equal(store.getState().edit.selectedId, 'p-3');
  store.removeSelected();
  assert.deepEqual([owners(), mine()], [[null, null, null], null]);
  store.undo();
  assert.deepEqual([owners(), mine()], [[null, null, 'me', null], 'p-3']);
});

test('a layout that came from elsewhere says itself where I sit; somebody who may not decorate is never written in', () => {
  const guest = seated(false);
  assert.deepEqual([guest.owners(), guest.mine()], [[null, null, null], null], 'the old field is not a seat, and nothing is filled in');
  const { layout } = guest.store.getState().deco;
  guest.store.replace({ layout: { ...layout, props: layout.props.map((prop) => (prop.id === 'p-3' ? { ...prop, seat: { owner: 'me' } } : prop)) }, mySeat: null });
  assert.equal(guest.mine(), 'p-3');
  // back to the first layout: its chair is mine, and pressing it when it is already that adds no step
  const first = new OfficeDecoStore({ initial: officeDefaultDeco(), canEdit: true, me: 'me' });
  first.setOn(true);
  first.reset();
  assert.deepEqual([first.getState().canUndo, first.getState().deco.mySeat], [false, DEFAULT_OFFICE_MY_SEAT]);
  const owner = seated();
  owner.store.reset();
  assert.equal(owner.mine(), DEFAULT_OFFICE_MY_SEAT);
  // without an account (a build that is not seen together) the old field is all there is, and no owner is written
  const alone = new OfficeDecoStore({ initial: { layout, mySeat: 'p-1' }, canEdit: true });
  alone.setOn(true);
  alone.pointerDown({ x: 5.5, z: 2.5 }); alone.pointerUp(); alone.makeMine();
  assert.deepEqual([alone.getState().deco.mySeat, alone.getState().deco.layout.props.some((prop) => prop.seat)], ['p-2', false]);
});

test('the little word after a name: 로 after a vowel or ㄹ, 으로 after other consonants, both when nobody can tell', () => {
  assert.deepEqual(['한솔', '가나', '김철', '박윤', '정민 ', 'Kim', '', '7'].map(officeRoWord), ['로', '로', '로', '으로', '으로', '(으)로', '(으)로', '(으)로']);
});
