import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DataTexture } from 'three';
import type { BufferGeometry, Material, Mesh, Object3D } from 'three';
import { DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, parseOfficeSavedLayout } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp } from '../src/shared/officeLayout.ts';
import {
  OFFICE_COPY_REACH, OFFICE_HISTORY_LIMIT, OFFICE_SEAT_SET, officeFitField, officeGroupApart, officeGroupCopySpot, officeGroupFits, officeGroupTurn, officePartsBox,
  officePlaceParts, officePlaceShape, officePropFits, officePropsInBox, officePropsInRoom, sanitizeOfficeDeco,
} from '../src/features/office/domain/officeDeco.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { officeFurniture, officePropOption, officePropRect } from '../src/features/office/domain/officeFurniture.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { OFFICE_TURNS, officeTurnPoint, officeTurnPointBack } from '../src/features/office/domain/officeTurn.ts';
import { OFFICE_COPY_HIDDEN_HINT } from '../src/features/office/domain/officeDecoStore.ts';
import { OfficeScene } from '../src/features/office/render/OfficeScene.ts';
import { checkOffice } from './helpers/officeInvariants.ts';
import { assertReleasedReadLayout } from './helpers/officeReleased.ts';

// Picking several pieces at once and doing things to them together (round 3, piece 3-7): a band dragged over bare floor,
// Shift+press, everything in the room; then moving, nudging, turning, copying, recolouring and removing the lot as one step.
// The state is in OfficeDecoStore; here it is driven the way the stage drives it (floor points for the mouse, the store's
// functions for the keys and the panel's buttons). Nothing of this is saved: the file has no new field.

const P = (id: string, kind: string, x: number, z: number, rot = 0, tint?: string): OfficeProp => ({ id, kind, x, z, rot: rot as OfficeProp['rot'], ...(tint ? { tint } : {}) });
const empty: OfficeLayout = { ...DEFAULT_OFFICE_LAYOUT, props: [] };
/** a desk with its chair, a second desk, a plant and a rug — in the first room (16 × 11 cells from the corner) */
const PIECES: readonly OfficeProp[] = [P('a', 'desk', 2, 2), P('b', 'chair', 2.5, 3), P('c', 'desk', 6, 2), P('d', 'plant', 10, 2), P('e', 'rug', 5, 6)];
const TWO_ROOMS: OfficeLayout = {
  version: 1,
  rooms: [
    { id: 'room-1', name: '사무실', rects: [{ x: 0, z: 0, w: 8, d: 6 }], floor: '#8a6f5a', wall: '#cfc8ba' },
    { id: 'room-2', name: '회의실', rects: [{ x: 8, z: 0, w: 6, d: 6 }], floor: '#b08b63', wall: '#ece7dc' },
  ],
  wallItems: [{ id: 'door-1', kind: 'door', side: 'W', line: 8, from: 2, to: 3, y0: 0, y1: 2.2 }],
  props: [P('a', 'desk', 1, 1), P('b', 'chair', 1.5, 2), P('m', 'table', 10, 4)],
  spawn: { x: 4.5, z: 4.5, dir: 'D' },
};

function open(initial: OfficeDeco = { layout: { ...empty, props: [...PIECES] }, mySeat: null }) {
  const saved: OfficeDeco[] = [];
  const store = new OfficeDecoStore({ initial, canEdit: true, onCommit: (deco) => { saved.push(deco); } });
  store.setOn(true);
  return { store, saved };
}
const props = (store: OfficeDecoStore) => store.getState().deco.layout.props;
const picked = (store: OfficeDecoStore) => [...store.getState().picked];
const said = (store: OfficeDecoStore) => store.getState().edit.message;
const at = (store: OfficeDecoStore, id: string) => { const prop = props(store).find((item) => item.id === id)!; return [prop.x, prop.z, prop.rot]; };
const middle = (prop: OfficeProp) => { const rect = officePropRect(prop)!; return { x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2 }; };
/** press, drag and let go — the mouse over the floor */
function drag(store: OfficeDecoStore, from: { x: number; z: number }, to: { x: number; z: number }, add = false): boolean {
  const held = store.pointerDown(from, { add });
  store.pointerMove(to);
  store.pointerUp();
  return held;
}
function press(store: OfficeDecoStore, point: { x: number; z: number }, add = false): boolean {
  const held = store.pointerDown(point, { add });
  store.pointerUp();
  return held;
}

// ─── the rules, as plain functions ───

test('what a band takes: the pieces it overlaps, not the ones it only touches; in the order they lie', () => {
  const list = [...PIECES, P('x', 'no-such-kind', 4.2, 2)];
  // between the desk (ends at 4) and the second desk (starts at 6): nothing but a touch on either side
  assert.deepEqual(officePropsInBox(list, { x0: 4, z0: 2, x1: 6, z1: 3 }).map((prop) => prop.id), []);
  assert.deepEqual(officePropsInBox(list, { x0: 3.5, z0: 2, x1: 6.5, z1: 3 }).map((prop) => prop.id), ['a', 'c']);
  // a rug is a piece like any other; half a cell of overlap is enough
  assert.deepEqual(officePropsInBox(list, { x0: 0, z0: 0, x1: 16, z1: 11 }).map((prop) => prop.id), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(officePropsInBox(list, { x0: 8.5, z0: 9.5, x1: 12, z1: 11 }).map((prop) => prop.id), ['e']);
  // everything in one room, by the room the piece stands in
  const grid = buildOfficeGrid(TWO_ROOMS);
  assert.deepEqual(officePropsInRoom(grid, TWO_ROOMS.props, 0).map((prop) => prop.id), ['a', 'b']);
  assert.deepEqual(officePropsInRoom(grid, TWO_ROOMS.props, 1).map((prop) => prop.id), ['m']);
  assert.deepEqual(officePropsInRoom(grid, TWO_ROOMS.props, -1).map((prop) => prop.id), ['a', 'b', 'm']);
});

test('whether a group may stand somewhere is the one rule for a single piece, asked of every member', () => {
  const layout = DEFAULT_OFFICE_LAYOUT, grid = buildOfficeGrid(layout);
  let seed = 20261211;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  let fits = 0, misses = 0;
  for (let round = 0; round < 600; round++) {
    const members = layout.props.filter(() => rnd() < 0.3);
    if (!members.length) continue;
    const ids = new Set(members.map((member) => member.id)), others = layout.props.filter((prop) => !ids.has(prop.id));
    const dx = Math.round(rnd() * 16 - 8) / 2, dz = Math.round(rnd() * 16 - 8) / 2;
    const standers = rnd() < 0.5 ? [{ x: rnd() * 16, z: rnd() * 11 }] : [];
    const one = members.every((member) => officePropFits(grid, others, { ...member, x: member.x + dx, z: member.z + dz }, { standers }));
    const all = officeGroupFits(officeFitField(grid, layout.props, ids), members, dx, dz, standers);
    assert.equal(all, one, `round ${round}: ${[...ids].join(' ')} by (${dx}, ${dz})`);
    if (all) fits += 1; else misses += 1;
  }
  assert.ok(fits > 20 && misses > 20, `both answers were seen: ${fits} fit, ${misses} did not`);
});

test('a group turns about its middle the way one piece turns: a desk and its chair become the next seat set, and four turns are home', () => {
  const norm = (parts: ReadonlyArray<Pick<OfficeProp, 'kind' | 'x' | 'z' | 'rot'>>) => {
    const box = officePartsBox(parts)!;
    return parts.map((part) => [part.kind, part.x - box.x0, part.z - box.z0, part.rot]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  };
  for (const rot of [0, 1, 2, 3] as const) {
    const now = officePlaceParts(officePlaceShape(OFFICE_SEAT_SET, rot)!, { x: 6, z: 5 });
    const next = officePlaceParts(officePlaceShape(OFFICE_SEAT_SET, ((rot + 1) % 4) as OfficeProp['rot'])!, { x: 0, z: 0 });
    assert.deepEqual(norm(officeGroupTurn(now)!), norm(next), `the set turned from ${rot}`);
  }
  // any shape comes home after four turns — also the ones whose middle is off the half-cell lines (2.5 wide, 1 deep)
  const shapes: OfficeProp[][] = [
    [P('a', 'desk', 2, 2), P('b', 'chair', 2.5, 3)],
    [P('a', 'desk', 2, 2), P('b', 'chair', 4, 2)],
    [P('a', 'desk', 2, 2), P('b', 'chair', 4.5, 2)],
    [P('a', 'sofa', 1, 1, 1), P('b', 'table', 2.5, 1.5), P('c', 'plant', 4, 3), P('d', 'rug', 0.5, 0.5, 2)],
    [P('a', 'art-f22-1', 3, 3), P('b', 'art-s11-2', 5.5, 3), P('c', 'partition', 3, 5.5, 3)],
  ];
  for (const shape of shapes) {
    let turned = shape;
    for (let turn = 1; turn <= 4; turn++) {
      turned = officeGroupTurn(turned)!;
      for (const piece of turned) assert.ok(Number.isInteger(piece.x * 2) && Number.isInteger(piece.z * 2), `on the half-cell lines after turn ${turn}`);
      if (turn === 2) assert.notDeepEqual(turned, shape);
    }
    assert.deepEqual(turned, shape);
  }
  // what stands upright (a plant, a picture that stands) moves with the group and keeps facing the way it did
  const [, plant] = officeGroupTurn([P('a', 'desk', 2, 2), P('b', 'plant', 2, 3)])!;
  assert.equal(plant.rot, 0);
  assert.equal(officeGroupTurn([P('x', 'no-such-kind', 0, 0)]), null);
});

test('where a copy of a group goes: right beside it — east, south, west, north — then further, and nowhere past the reach', () => {
  const grid = buildOfficeGrid(empty);
  const group = [P('a', 'desk', 2, 2), P('b', 'chair', 2.5, 3)];
  const spot = (others: OfficeProp[], members = group) => officeGroupCopySpot(officeFitField(grid, [...members, ...others]), members);
  assert.deepEqual(spot([]), { x: 2, z: 0 }, 'east, touching');
  assert.deepEqual(spot([P('w', 'cabinet', 4, 2)]), { x: 0, z: 2 }, 'the east is taken: south');
  assert.deepEqual(spot([P('w', 'cabinet', 4, 2), P('s', 'cabinet', 2, 4)]), { x: -2, z: 0 }, 'then west');
  assert.deepEqual(spot([P('w', 'cabinet', 4, 2), P('s', 'cabinet', 2, 4), P('v', 'cabinet', 0, 2)]), { x: 0, z: -2 }, 'then north');
  // all four taken: the nearest free place, half a cell further at a time — here a cell on, past the cabinet to the south
  const ring = [P('w', 'cabinet', 4, 2), P('s', 'cabinet', 2, 4), P('v', 'cabinet', 0, 2), P('n', 'cabinet', 2, 0)];
  assert.deepEqual(spot(ring), { x: 0, z: 3 });
  assert.equal(officeGroupFits(officeFitField(grid, [...group, ...ring]), group, 0, 3), true);
  assert.equal(officeGroupFits(officeFitField(grid, [...group, ...ring]), group, 0, 2.5), false);
  // a room with no place for a second one
  const small = buildOfficeGrid({ ...empty, rooms: [{ ...empty.rooms[0], rects: [{ x: 0, z: 0, w: 3, d: 2 }] }], wallItems: [] });
  const cornered = [P('a', 'desk', 0, 0), P('b', 'chair', 0.5, 1)];
  assert.equal(officeGroupCopySpot(officeFitField(small, cornered), cornered), null);
  assert.equal(OFFICE_COPY_REACH, 12);
});

// ─── picking ───

test('a band dragged over bare floor picks every piece it overlaps; one press on bare floor lets go', () => {
  const { store, saved } = open();
  assert.equal(store.getCursor(), '', 'no cursor before the mouse is over the floor');
  store.pointerMove({ x: 1.2, z: 1.3 });
  assert.equal(store.getCursor(), 'crosshair', 'bare floor: a band can start here');
  store.pointerMove({ x: 3, z: 2.5 });
  assert.equal(store.getCursor(), 'move', 'on a piece: it can be dragged');
  // the band: it starts on bare floor and holds the pointer
  assert.equal(store.pointerDown({ x: 1.2, z: 1.3 }), true);
  assert.equal(store.isDragging(), true);
  assert.equal(store.getBand(), null, 'not a band until the mouse has moved');
  store.pointerMove({ x: 8.4, z: 4.2 });
  assert.deepEqual(store.getBand(), { x0: 1, z0: 1, x1: 8.5, z1: 4.5 }, 'on the half-cell lines, outward');
  assert.equal(store.getCursor(), 'crosshair');
  // while it is dragged: what would be picked is shown, nothing is picked yet
  const preview = store.getGroup()!;
  assert.deepEqual([preview.items.map((item) => item.id), preview.preview, preview.dragging, preview.ok], [['a', 'b', 'c'], true, false, true]);
  assert.deepEqual(picked(store), []);
  store.pointerUp();
  assert.deepEqual(picked(store), ['a', 'b', 'c']);
  assert.equal(store.getState().edit.selectedId, null, 'the single pick is for exactly one piece');
  assert.equal(store.getSelection(), null);
  assert.equal(said(store), '골랐어요: 가구 3개. 끌거나 방향키로 함께 옮깁니다.');
  const group = store.getGroup()!;
  assert.deepEqual([group.items.length, group.preview, group.dragging], [3, false, false]);
  assert.deepEqual(group.items[1], { id: 'b', box: { x0: 2.5, z0: 3, x1: 3.5, z1: 4 }, cx: 3, cz: 3.5 });
  assert.deepEqual([store.getBand(), store.isDragging()], [null, false]);
  // one press on bare floor lets go of them all (as it lets go of one)
  assert.equal(press(store, { x: 12.5, z: 8.5 }), true);
  assert.deepEqual([picked(store), store.getGroup()], [[], null]);
  // a band over one piece is that piece picked the old way; a rug counts
  drag(store, { x: 9.6, z: 1.6 }, { x: 11.4, z: 3.4 });
  assert.deepEqual([picked(store), store.getState().edit.selectedId, store.getGroup()], [['d'], 'd', null]);
  assert.equal(store.getSelection()!.prop.id, 'd');
  drag(store, { x: 4.6, z: 8 }, { x: 5.6, z: 9 });
  assert.deepEqual(picked(store), ['e']);
  // a band over nothing says so
  drag(store, { x: 12, z: 4 }, { x: 14, z: 5 });
  assert.deepEqual([picked(store), said(store)], [[], '네모 안에 가구가 없어요.']);
  // nothing of this is an edit
  assert.deepEqual([saved.length, store.getState().canUndo], [0, false]);
});

test('Shift adds and takes away: a press on a piece toggles it, a band adds what it covers', () => {
  const { store, saved } = open();
  press(store, { x: 3, z: 2.5 });
  assert.deepEqual([picked(store), store.getState().edit.selectedId], [['a'], 'a']);
  // Shift+press does not start a drag
  assert.equal(store.pointerDown({ x: 7, z: 2.5 }, { add: true }), false);
  assert.equal(store.isDragging(), false);
  store.pointerUp();
  assert.deepEqual([picked(store), store.getState().edit.selectedId], [['a', 'c'], null]);
  press(store, { x: 10.5, z: 2.5 }, true);
  assert.deepEqual(picked(store), ['a', 'c', 'd']);
  assert.equal(said(store), '골랐어요: 가구 3개. 끌거나 방향키로 함께 옮깁니다.');
  // again on one of them: out
  press(store, { x: 7, z: 2.5 }, true);
  assert.deepEqual(picked(store), ['a', 'd']);
  press(store, { x: 3, z: 2.5 }, true);
  assert.deepEqual([picked(store), store.getState().edit.selectedId], [['d'], 'd'], 'one left: the single pick again');
  press(store, { x: 10.5, z: 2.5 }, true);
  assert.deepEqual([picked(store), store.getState().edit.selectedId], [[], null]);
  // a band with Shift adds; what was picked stays picked while it is dragged, and when it covers nothing
  press(store, { x: 10.5, z: 2.5 });
  store.pointerDown({ x: 1.2, z: 1.3 }, { add: true });
  assert.deepEqual(picked(store), ['d'], 'not let go on the press');
  store.pointerMove({ x: 4.5, z: 4.4 });
  assert.deepEqual(store.getGroup()!.items.map((item) => item.id), ['a', 'b', 'd'], 'shown together while dragging');
  store.pointerUp();
  assert.deepEqual(picked(store), ['d', 'a', 'b']);
  drag(store, { x: 12, z: 4 }, { x: 14, z: 5 }, true);
  assert.deepEqual(picked(store), ['d', 'a', 'b']);
  press(store, { x: 12.5, z: 8.5 }, true);
  assert.deepEqual(picked(store), ['d', 'a', 'b'], 'Shift+press on bare floor changes nothing');
  assert.equal(saved.length, 0);
});

test('everything in the room at once; Esc lets go; choosing something to place or another tool lets go too', () => {
  const { store } = open({ layout: TWO_ROOMS, mySeat: null });
  store.pickAll({ x: 4.5, z: 4.5 });
  assert.deepEqual([picked(store), said(store)], [['a', 'b'], '골랐어요: 사무실의 가구 2개. 끌거나 방향키로 함께 옮깁니다.']);
  store.pickAll({ x: 10.5, z: 1.5 });
  assert.deepEqual([picked(store), store.getState().edit.selectedId, said(store)], [['m'], 'm', '골랐어요: 회의실의 가구 1개.']);
  // off the floor (or no place given): every piece there is
  store.pickAll(null);
  assert.deepEqual(picked(store), ['a', 'b', 'm']);
  // Esc: the pieces are let go; a second Esc has nothing left to do
  assert.equal(store.cancel(), true);
  assert.deepEqual([picked(store), said(store)], [[], '']);
  assert.equal(store.cancel(), false);
  // Esc while the band is dragged drops the band and keeps what was picked
  store.pickAll(null);
  store.pointerDown({ x: 5, z: 4 }, { add: true }); store.pointerMove({ x: 6.5, z: 5.5 });
  assert.equal(store.cancel(), true);
  assert.deepEqual([store.getBand(), store.isDragging(), picked(store)], [null, false, ['a', 'b', 'm']]);
  store.pointerUp();
  assert.deepEqual(picked(store), ['a', 'b', 'm']);
  // something to place: the pieces are let go, and bare floor places instead of starting a band
  store.choose('table');
  assert.deepEqual(picked(store), []);
  assert.equal(store.getCursor(), '');
  assert.equal(store.pointerDown({ x: 5.5, z: 4.5 }), false);
  store.pointerUp();
  assert.deepEqual([store.getBand(), props(store).length], [null, 4]);
  // Ctrl+A while placing puts the thing down first
  store.pickAll({ x: 4.5, z: 4.5 });
  assert.deepEqual([store.getState().edit.place, picked(store).length, store.getPlacement()], ['', 3, null]);
  // another tool: nothing picked there, and no band, no all
  store.setTool('floor');
  assert.deepEqual(picked(store), []);
  store.pickAll(null);
  assert.deepEqual(picked(store), []);
  assert.equal(store.getCursor(), '');
  store.setTool('prop'); store.pickAll(null);
  assert.equal(picked(store).length, 4);
  store.setOn(false);
  assert.deepEqual([picked(store), store.getGroup()], [[], null]);
  // an empty room
  const bare = open({ layout: empty, mySeat: null }).store;
  bare.pickAll({ x: 1.5, z: 1.5 });
  assert.deepEqual([picked(bare), said(bare)], [[], '사무실에는 고를 가구가 없어요.']);
});

// ─── moving ───

test('dragging one of the picked pieces moves them all by the same amount: one step to undo, one save', () => {
  const { store, saved } = open();
  const before = props(store);
  drag(store, { x: 1.2, z: 1.3 }, { x: 8.4, z: 4.2 });
  // press on the desk, a cell in from its corner
  assert.equal(store.pointerDown({ x: 3, z: 2.5 }), true);
  assert.deepEqual([store.getGroup()!.dragging, store.getCursor()], [true, 'move']);
  // a third of a cell: the desk snaps to half a cell, and so do the others — each keeps its own place on the half-cell lines
  store.pointerMove({ x: 3.3, z: 2.5 });
  assert.deepEqual(store.getGroup()!.items.map((item) => [item.id, item.box.x0, item.box.z0]), [['a', 2.5, 2], ['b', 3, 3], ['c', 6.5, 2]]);
  assert.equal(props(store), before, 'the layout is untouched while dragging');
  store.pointerMove({ x: 4, z: 5.5 });
  const shown = store.getGroup()!;
  assert.deepEqual([shown.ok, shown.items.map((item) => [item.cx, item.cz])], [true, [[4, 5.5], [4, 6.5], [8, 5.5]]]);
  store.pointerUp();
  assert.deepEqual([at(store, 'a'), at(store, 'b'), at(store, 'c'), at(store, 'd'), at(store, 'e')], [[3, 5, 0], [3.5, 6, 0], [7, 5, 0], [10, 2, 0], [5, 6, 0]]);
  assert.deepEqual(props(store).map((prop) => prop.id), ['a', 'b', 'c', 'd', 'e'], 'the order of the list is kept');
  assert.deepEqual([saved.length, saved[0] === store.getState().deco, said(store)], [1, true, '옮겼어요: 가구 3개']);
  assert.deepEqual(picked(store), ['a', 'b', 'c'], 'still picked: they can be moved again');
  assert.equal(store.isDragging(), false);
  // one undo puts all three back, one redo moves them again
  store.undo();
  assert.equal(props(store), before);
  assert.deepEqual([picked(store), store.getState().canUndo], [[], false], 'undo lets go of the pieces');
  store.redo();
  assert.deepEqual([at(store, 'a'), at(store, 'b'), at(store, 'c')], [[3, 5, 0], [3.5, 6, 0], [7, 5, 0]]);
  assert.equal(saved.length, 3);
});

test('if one of them cannot stand there, none can: shown for the whole group, and all go back on release', () => {
  const { store, saved } = open();
  const before = props(store);
  drag(store, { x: 1.2, z: 1.3 }, { x: 8.4, z: 4.2 });
  // hold the second desk and pull five cells west: it would fit, the first desk would be out through the wall
  store.pointerDown({ x: 7, z: 2.5 }); store.pointerMove({ x: 2, z: 2.5 });
  assert.deepEqual([store.getGroup()!.ok, store.getGroup()!.items[2].box.x0, store.getGroup()!.items[0].box.x0], [false, 1, -3]);
  store.pointerUp();
  assert.equal(props(store), before);
  assert.deepEqual([saved.length, store.getState().canUndo, said(store)], [0, false, '놓을 수 없는 자리라 모두 원래 자리로 돌렸어요.']);
  assert.deepEqual(picked(store), ['a', 'b', 'c']);
  // onto another piece: the second desk would land on the plant
  store.pointerDown({ x: 3, z: 2.5 }); store.pointerMove({ x: 6.5, z: 2.5 });
  assert.equal(store.getGroup()!.ok, false);
  // and back over a free place while still held: fine again
  store.pointerMove({ x: 3, z: 5.5 });
  assert.equal(store.getGroup()!.ok, true);
  // where somebody stands
  store.setStanders(() => [{ x: 3, z: 5.5 }]);
  store.pointerMove({ x: 3, z: 5 }); store.pointerMove({ x: 3, z: 5.5 });
  assert.equal(store.getGroup()!.ok, false);
  store.pointerUp();
  assert.equal(props(store), before);
  store.setStanders(() => []);
  // back where it started while held: nothing to do, nothing said
  store.pointerDown({ x: 3, z: 2.5 }); store.pointerMove({ x: 4, z: 2.5 }); store.pointerMove({ x: 3, z: 2.5 });
  store.pointerUp();
  assert.deepEqual([props(store) === before, saved.length, picked(store)], [true, 0, ['a', 'b', 'c']]);
  // Esc while held: back, still picked
  store.pointerDown({ x: 3, z: 2.5 }); store.pointerMove({ x: 4, z: 5.5 });
  assert.equal(store.cancel(), true);
  assert.deepEqual([store.isDragging(), store.getGroup()!.dragging, props(store) === before], [false, false, true]);
  store.pointerUp();
  assert.equal(saved.length, 0);
  // a press on one of them without moving picks that one alone
  press(store, { x: 7, z: 2.5 });
  assert.deepEqual([picked(store), store.getState().edit.selectedId], [['c'], 'c']);
});

test('into each other\'s places, and into another room', () => {
  // two desks side by side, moved two cells: the first lands exactly where the second was
  const row = open({ layout: { ...empty, props: [P('a', 'desk', 2, 2), P('b', 'desk', 4, 2), P('c', 'desk', 6, 2)] }, mySeat: null });
  row.store.pickAll(null);
  row.store.pointerDown({ x: 3, z: 2.5 }); row.store.pointerMove({ x: 5, z: 2.5 });
  assert.equal(row.store.getGroup()!.ok, true);
  row.store.pointerUp();
  assert.deepEqual(props(row.store).map((prop) => prop.x), [4, 6, 8]);
  assert.equal(row.saved.length, 1);
  // a desk and its chair through the wall into the next room: across the wall nothing may stand, beyond it they may
  const { store, saved } = open({ layout: TWO_ROOMS, mySeat: 'b' });
  store.pickAll({ x: 4.5, z: 4.5 });
  store.pointerDown({ x: 2, z: 1.5 });
  store.pointerMove({ x: 8.5, z: 1.5 });
  assert.equal(store.getGroup()!.ok, false, 'half in each room');
  store.pointerMove({ x: 11, z: 1.5 });
  assert.equal(store.getGroup()!.ok, true);
  store.pointerUp();
  assert.deepEqual([at(store, 'a'), at(store, 'b')], [[10, 1, 0], [10.5, 2, 0]]);
  assert.deepEqual([saved.length, saved[0].mySeat], [1, 'b'], 'my seat goes along: it is the same chair');
  checkOffice(store.getState().deco);
});

test('the arrow keys move the picked pieces a cell at a time, each press one step; with one piece or none they are not taken', () => {
  const { store, saved } = open();
  assert.equal(store.nudge(1, 0), false, 'nothing picked: the key is for walking');
  press(store, { x: 3, z: 2.5 });
  assert.equal(store.nudge(1, 0), false, 'one piece: walking, as before');
  assert.deepEqual([at(store, 'a'), saved.length], [[2, 2, 0], 0]);
  drag(store, { x: 1.2, z: 1.3 }, { x: 8.4, z: 4.2 });
  assert.equal(store.nudge(1, 0), true);
  assert.deepEqual([at(store, 'a'), at(store, 'b'), at(store, 'c'), saved.length, said(store)], [[3, 2, 0], [3.5, 3, 0], [7, 2, 0], 1, '옮겼어요: 가구 3개']);
  assert.equal(store.nudge(0, -1), true); assert.equal(store.nudge(0, -1), true);
  assert.deepEqual([at(store, 'a'), saved.length], [[3, 0, 0], 3]);
  // against the wall: taken (the character does not walk), refused, nothing saved
  assert.equal(store.nudge(0, -1), true);
  assert.deepEqual([at(store, 'a'), saved.length, said(store)], [[3, 0, 0], 3, '그쪽으로는 옮길 수 없어요. 벽이나 다른 가구, 서 있는 사람에 걸려요.']);
  // each press is its own step back
  store.undo();
  assert.deepEqual(at(store, 'a'), [3, 1, 0]);
  // not while something is being placed
  drag(store, { x: 1.2, z: 0.2 }, { x: 8.4, z: 4.2 });
  store.choose('table');
  assert.equal(store.nudge(1, 0), false);
});

// ─── the other things done together ───

test('Delete removes them all in one step; my seat goes with its chair and comes back with undo', () => {
  const { store, saved } = open({ layout: DEFAULT_OFFICE_LAYOUT, mySeat: DEFAULT_OFFICE_MY_SEAT });
  const before = store.getState().deco;
  // the desk p-11 and its chair p-17 (my seat)
  press(store, { x: 9, z: 5.5 }); press(store, { x: 9, z: 6.5 }, true);
  assert.deepEqual(picked(store), ['p-11', 'p-17']);
  store.removeSelected();
  assert.deepEqual([props(store).length, store.getState().deco.mySeat, picked(store)], [18, null, []]);
  assert.deepEqual([saved.length, saved[0].mySeat, said(store)], [1, null, '지웠어요: 가구 2개. 되돌리기로 취소할 수 있어요.']);
  assert.equal(sanitizeOfficeDeco(store.getState().deco), store.getState().deco, 'my seat does not point at a chair that is gone');
  store.undo();
  assert.equal(store.getState().deco, before);
  assert.equal(store.getState().deco.mySeat, 'p-17');
  // everything in the room
  store.pickAll(null);
  assert.equal(picked(store).length, 20);
  store.removeSelected();
  assert.deepEqual([props(store), store.getState().deco.mySeat], [[], null]);
  store.undo();
  assert.equal(store.getState().deco, before);
});

test('a copy of the group: the same arrangement in the free place beside it, new pieces with new names, picked; my seat stays the chair it was', () => {
  const { store, saved } = open({ layout: DEFAULT_OFFICE_LAYOUT, mySeat: DEFAULT_OFFICE_MY_SEAT });
  const before = store.getState().deco;
  press(store, { x: 9, z: 5.5 }); press(store, { x: 9, z: 6.5 }, true);
  store.duplicateSelected();
  const all = props(store), copies = all.slice(20);
  assert.equal(all.length, 22);
  assert.deepEqual(all.slice(0, 20), before.layout.props, 'the originals are untouched');
  assert.deepEqual(copies, [{ ...before.layout.props[10], id: 'p-21', x: 10 }, { ...before.layout.props[16], id: 'p-22', x: 10.5 }], 'two cells east, colours and turns kept');
  assert.equal(store.getState().deco.mySeat, 'p-17', 'not two seats of mine');
  assert.deepEqual([picked(store), store.getState().edit.selectedId], [['p-21', 'p-22'], null]);
  assert.deepEqual([saved.length, said(store), store.getState().edit.place], [1, '복제했어요: 가구 2개. 끌거나 방향키로 함께 옮깁니다.', '']);
  checkOffice(store.getState().deco);
  // the copies can be copied or moved on at once
  assert.equal(store.nudge(0, -3), true);
  assert.deepEqual([at(store, 'p-21'), at(store, 'p-22'), saved.length], [[10, 2, 0], [10.5, 3, 0], 2]);
  // one undo each
  store.undo(); store.undo();
  assert.equal(store.getState().deco, before);
  // no room for a second one: refused, nothing changes
  const tight = open({ layout: { ...empty, rooms: [{ ...empty.rooms[0], rects: [{ x: 0, z: 0, w: 3, d: 2 }] }], wallItems: [], props: [P('a', 'desk', 0, 0), P('b', 'chair', 0.5, 1)], spawn: { x: 2.5, z: 1.5, dir: 'D' } }, mySeat: 'b' });
  tight.store.pickAll(null);
  tight.store.duplicateSelected();
  assert.deepEqual([props(tight.store).length, tight.saved.length, said(tight.store)], [2, 0, '옆에 같은 모양으로 놓을 빈자리가 없어요. 자리를 비우거나 덜 골라 주세요.']);
  assert.deepEqual(picked(tight.store), ['a', 'b']);
  // one piece picked: as before, the same thing is held ready to place
  press(store, { x: 9, z: 5.5 });
  store.duplicateSelected();
  assert.deepEqual([store.getState().edit.place, props(store).length], ['desk', 20]);
});

test('R turns the group about its middle; where it would not fit it is refused', () => {
  const { store, saved } = open();
  const before = props(store);
  drag(store, { x: 1.2, z: 1.3 }, { x: 4.4, z: 4.2 });
  assert.deepEqual(picked(store), ['a', 'b']);
  store.rotate();
  // the desk faced south with the chair south of it; now it faces east with the chair to the east — the two cells they took are the same two
  assert.deepEqual([at(store, 'a'), at(store, 'b'), saved.length, said(store)], [[2, 2, 1], [3, 2.5, 1], 1, '돌렸어요: 가구 2개']);
  assert.deepEqual(picked(store), ['a', 'b']);
  store.rotate();
  assert.deepEqual([at(store, 'a'), at(store, 'b')], [[2, 3, 2], [2.5, 2, 2]], 'north now');
  const third = officeGroupTurn(props(store).slice(0, 2))!;
  store.rotate(); store.rotate();
  assert.deepEqual([props(store), saved.length], [before, 4]);
  store.undo();
  assert.deepEqual(props(store).slice(0, 2), third, 'each turn is a step');
  // two desks in a row along the north wall: turned, the row would stand through the wall
  const row = open({ layout: { ...empty, props: [P('a', 'desk', 0, 0), P('b', 'desk', 2, 0)] }, mySeat: null });
  row.store.pickAll(null);
  row.store.rotate();
  assert.deepEqual([props(row.store).map((prop) => [prop.x, prop.z, prop.rot]), row.saved.length, said(row.store)],
    [[[0, 0, 0], [2, 0, 0]], 0, '돌리면 벽이나 다른 가구에 걸려요. 자리를 옮긴 뒤 돌려 주세요.']);
  // a picture that stands is not turned, and this one is two cells wide: turned about the middle, the desk would stand in it
  const wide = open({ layout: { ...empty, props: [P('a', 'art-s21-1', 4, 4), P('b', 'desk', 4, 5)] }, mySeat: null });
  wide.store.pickAll(null);
  assert.equal(officeGroupApart(officeGroupTurn(props(wide.store))!), false);
  wide.store.rotate();
  assert.deepEqual([props(wide.store).map((prop) => [prop.x, prop.z, prop.rot]), wide.saved.length, said(wide.store)],
    [[[4, 4, 0], [4, 5, 0]], 0, '돌리면 고른 가구끼리 겹쳐요. 돌지 않는 것을 빼고 돌려 주세요.']);
  // (pieces that only touch, and a rug under them, are apart)
  assert.equal(officeGroupApart([P('a', 'desk', 2, 2), P('b', 'chair', 2.5, 3), P('r', 'rug', 1, 1), P('x', 'no-such-kind', 2, 2)]), true);
  assert.equal(officeGroupApart([P('a', 'desk', 2, 2), P('b', 'chair', 3.5, 2.5)]), false);
  // a plant in the group goes round with it and is not turned itself
  const mixed = open({ layout: { ...empty, props: [P('a', 'desk', 5, 5), P('b', 'plant', 5, 6)] }, mySeat: null });
  mixed.store.pickAll(null);
  mixed.store.rotate();
  assert.deepEqual(props(mixed.store).map((prop) => [prop.x, prop.z, prop.rot]), [[5, 5, 1], [6, 6, 0]]);
});

test('a colour for the group goes to the pieces that take one; dragging in the colour window is one step and one save', () => {
  const { store, saved } = open({ layout: { ...empty, props: [P('a', 'desk', 2, 2), P('b', 'chair', 2.5, 3, 0, '#7a70d8'), P('s', 'art-s11-1', 5, 2), P('f', 'art-f22-2', 6, 4)] }, mySeat: null });
  store.pickAll(null);
  store.pickTint('#3a3d52');
  assert.deepEqual(props(store).map((prop) => prop.tint), ['#3a3d52', '#3a3d52', undefined, undefined], 'the pictures I drew have no colour to take');
  assert.deepEqual([saved.length, said(store), picked(store).length], [1, '색을 바꿨어요: 가구 2개', 4]);
  // the same colour again: nothing to do
  store.pickTint('#3a3d52');
  assert.equal(saved.length, 1);
  // the colour window: shown at once while dragging, saved once when it closes, one undo for the whole drag
  for (const hex of ['#200000', '#400000', '#a00000']) store.pickTint(hex, { live: true });
  assert.deepEqual([props(store)[0].tint, props(store)[1].tint, saved.length], ['#a00000', '#a00000', 1]);
  store.pickTint('#a00000', { custom: true });
  assert.deepEqual([saved.length, store.getState().recentTints], [2, ['#a00000']]);
  store.undo();
  assert.deepEqual(props(store).map((prop) => prop.tint), ['#3a3d52', '#3a3d52', undefined, undefined]);
  assert.equal(saved.length, 3, 'the undo is saved too');
  // letting go of the group while the window is open ends the drag there and then (the window's "closed" never comes)
  store.pickAll(null);
  store.pickTint('#00a000', { live: true });
  press(store, { x: 12.5, z: 8.5 });
  assert.deepEqual([props(store)[0].tint, saved.length, picked(store)], ['#00a000', 4, []]);
  // only pictures picked: no colour, nothing happens
  press(store, { x: 5.5, z: 2.5 }); press(store, { x: 7, z: 5 }, true);
  assert.deepEqual(picked(store), ['s', 'f']);
  store.pickTint('#123456');
  assert.equal(saved.length, 4);
});

test('Esc in the colour window gives a group of mixed colours its own colours back: the window sends the colour its box showed, not theirs', () => {
  // The box shows one colour for the group: theirs when they share one, else the first swatch. Esc sends that colour once more and no
  // "closed". Painted on all of them it would leave a group of mixed colours in one colour — and the next press would save it.
  const start = { layout: { ...empty, props: [P('a', 'desk', 2, 2), P('b', 'chair', 2.5, 3, 0, '#7a70d8'), P('c', 'sofa', 6, 6, 0, '#2f8f83'), P('s', 'art-s11-1', 5, 2)] }, mySeat: null };
  const { store, saved } = open(start);
  const tints = () => props(store).map((prop) => prop.tint), shown = '#c8a26a';
  store.pickAll(null);
  const before = store.getState();
  for (const hex of ['#200000', '#400000']) store.pickTint(hex, { live: true, from: shown });
  assert.deepEqual([tints(), store.getState().canUndo], [['#400000', '#400000', '#400000', undefined], true]);
  // (the box follows the drag: what it shows now is not what the window opened with — only the first one is kept)
  store.pickTint(shown, { live: true, from: '#400000' });
  assert.deepEqual(tints(), [undefined, '#7a70d8', '#2f8f83', undefined], 'each has its own colour again — the desk has none written, as before');
  assert.equal(store.getState().deco, before.deco, 'the very layout from before the drag');
  assert.deepEqual([store.getState().canUndo, saved.length, store.getState().recentTints, picked(store).length], [false, 0, [], 4]);
  // the press that follows has nothing to save, and a new drag is a new step
  press(store, { x: 12.5, z: 8.5 });
  assert.equal(saved.length, 0);
  store.pickAll(null);
  store.pickTint('#200000', { live: true, from: shown });
  store.pickTint('#200000', { custom: true });
  assert.deepEqual([tints(), saved.length, store.getState().canUndo], [['#200000', '#200000', '#200000', undefined], 1, true]);
  store.undo();
  assert.deepEqual(tints(), [undefined, '#7a70d8', '#2f8f83', undefined]);
  // dragging back onto that colour without Esc is the same thing (as with one piece); what comes next starts over
  store.pickAll(null);
  store.pickTint('#200000', { live: true, from: shown });
  store.pickTint(shown, { live: true, from: '#200000' });
  store.pickTint('#600000', { live: true, from: shown });
  store.pickTint(shown, { live: true, from: '#600000' });
  assert.deepEqual([tints(), store.getState().canUndo], [[undefined, '#7a70d8', '#2f8f83', undefined], false]);
  // a group that shares a colour: Esc was right before and still is (with or without the box's colour)
  const one = open({ layout: { ...empty, props: [P('a', 'chair', 2, 2, 0, '#7a70d8'), P('b', 'chair', 4, 2, 0, '#7a70d8')] }, mySeat: null });
  one.store.pickAll(null);
  one.store.pickTint('#200000', { live: true, from: '#7a70d8' });
  one.store.pickTint('#7a70d8', { live: true, from: '#200000' });
  assert.deepEqual([props(one.store).map((prop) => prop.tint), one.store.getState().canUndo, one.saved.length], [['#7a70d8', '#7a70d8'], false, 0]);
  one.store.pickTint('#200000', { live: true });
  one.store.pickTint('#7a70d8', { live: true });
  assert.deepEqual([props(one.store).map((prop) => prop.tint), one.store.getState().canUndo], [['#7a70d8', '#7a70d8'], false]);
  // a colour that is no colour is not kept as the box's
  const odd = open(start);
  odd.store.pickAll(null);
  odd.store.pickTint('#200000', { live: true, from: 'red' });
  odd.store.pickTint('#200000', { custom: true });
  assert.deepEqual([props(odd.store).map((prop) => prop.tint), odd.saved.length], [['#200000', '#200000', '#200000', undefined], 1]);
  // the panel hands the box's colour over with every move of the drag
  const panel = readFileSync(new URL('../src/features/office/ui/OfficeDecoPanel.tsx', import.meta.url), 'utf8');
  // (the box shows the first swatch when the colours differ, and then no swatch is marked as the one in use)
  assert.match(panel, /value=\{many\.tint \?\? many\.colors\[0\]\} mark=\{many\.tint\}/);
  assert.match(panel, /onLive=\{\(hex\) => store\.pickTint\(hex, \{ live: true, from: many\.tint \?\? many\.colors\[0\] \}\)\}/);
  const kit = readFileSync(new URL('../src/features/office/ui/OfficeDecoKit.tsx', import.meta.url), 'utf8');
  assert.match(kit, /<Swatches label=\{label\} colors=\{swatches\} value=\{mark\} onPick=\{onPick\} wrap \/>/);
  assert.match(kit, /<ColorPick label=\{`\$\{label\} 직접 고르기`\} value=\{value\} onLive=\{onLive\} onDone=\{onDone\} \/>/);
});

test('the furniture of piece 3-3 goes along: a desk keeps its screens and a stool stays my seat through a move, a turn and a copy', () => {
  // 3-3 gave a piece a shape option (look — the screens on a desk), a stool that can be my seat, and pieces that block only part of
  // their cell (a parasol's pole). The group's work copies and patches whole pieces, so whatever a piece carries goes with it.
  const start: OfficeDeco = {
    layout: { ...empty, props: [{ ...P('k', 'desk', 6, 5), look: { screens: 3 } }, P('t', 'stool', 6.5, 6, 0, '#2f8f86'), P('o', 'sofa2', 9, 5), P('u', 'parasol', 4, 5)] },
    mySeat: 't',
  };
  const { store, saved } = open(start);
  const carried = () => props(store).map((prop) => [prop.kind, officePropOption(prop, 'screens'), prop.tint]);
  store.pickAll(null);
  assert.equal(picked(store).length, 4);
  assert.equal(store.nudge(1, 0), true);
  assert.deepEqual([at(store, 'k'), at(store, 'u'), saved.length], [[7, 5, 0], [5, 5, 0], 1]);
  store.rotate();
  assert.equal(said(store), '돌렸어요: 가구 4개');
  assert.deepEqual(carried(), [['desk', 3, undefined], ['stool', 0, '#2f8f86'], ['sofa2', 0, undefined], ['parasol', 0, undefined]]);
  assert.deepEqual([props(store)[0].look, store.getState().deco.mySeat], [{ screens: 3 }, 't']);
  checkOffice(store.getState().deco);
  store.duplicateSelected();
  assert.equal(said(store), '복제했어요: 가구 4개. 끌거나 방향키로 함께 옮깁니다.');
  const copies = props(store).slice(4);
  assert.deepEqual(copies.map((prop) => [prop.kind, prop.look, prop.tint, prop.rot]), props(store).slice(0, 4).map((prop) => [prop.kind, prop.look, prop.tint, prop.rot]));
  assert.deepEqual([picked(store), store.getState().deco.mySeat, saved.length], [copies.map((prop) => prop.id), 't', 3], 'my seat is the stool it was, not its copy');
  checkOffice(store.getState().deco);
  // what is written is read back the same here; the versions that are out keep every piece and drop only the option (as 3-3 pinned)
  const read = parseOfficeSavedLayout(JSON.parse(JSON.stringify({ version: 1, layout: saved[2].layout, mySeat: saved[2].mySeat })))!;
  assert.deepEqual(read, { version: 1, layout: saved[2].layout, mySeat: saved[2].mySeat });
  for (const old of assertReleasedReadLayout(read, 'a copied group with the furniture of 3-3') as Array<{ layout: { props: Array<{ id: string }> }; mySeat: string | null }>) {
    assert.deepEqual([old.layout.props.map((prop) => prop.id), old.mySeat], [props(store).map((prop) => prop.id), 't']);
  }
  // the option is one piece's: on the copied desk alone it changes that desk, with many picked there is nothing to set
  store.setOption('screens', 0);
  assert.equal(saved.length, 3);
  press(store, middle(copies[0]));
  store.setOption('screens', 0);
  assert.deepEqual([props(store).filter((prop) => prop.kind === 'desk').map((prop) => officePropOption(prop, 'screens')), saved.length], [[3, 0], 4]);
  // removing the lot with my stool in it leaves no seat of mine pointing at nothing
  store.pickAll(null);
  store.removeSelected();
  assert.deepEqual([props(store), store.getState().deco.mySeat], [[], null]);
  store.undo();
  assert.equal(store.getState().deco.mySeat, 't');
});

test('a seat keeps its name tag through a move, a turn and a colour; a copy of the seat starts without one', () => {
  // Piece 3-4 lets a seat carry a name tag (and, later, its owner). They are that seat's: moved, turned and recoloured they stay.
  // A copy is another seat — it gets neither, as "one more" of a single chair gets neither. Two seats with one owner must not come of a copy.
  const start: OfficeDeco = {
    layout: { ...empty, props: [P('a', 'desk', 6, 5), { ...P('b', 'chair', 6.5, 6), seat: { name: '민지', owner: 'user-7' } }, { ...P('c', 'stool', 9, 5), seat: { name: '손님' } }] },
    mySeat: 'b',
  };
  const { store, saved } = open(start);
  const tags = () => props(store).map((prop) => prop.seat);
  store.pickAll(null);
  assert.equal(store.nudge(1, 0), true);
  store.rotate();
  assert.equal(said(store), '돌렸어요: 가구 3개');
  store.pickTint('#3a3d52');
  assert.deepEqual([tags(), saved.length], [[undefined, { name: '민지', owner: 'user-7' }, { name: '손님' }], 3]);
  store.duplicateSelected();
  assert.equal(said(store), '복제했어요: 가구 3개. 끌거나 방향키로 함께 옮깁니다.');
  assert.deepEqual(tags(), [undefined, { name: '민지', owner: 'user-7' }, { name: '손님' }, undefined, undefined, undefined]);
  assert.equal(props(store).slice(3).some((prop) => 'seat' in prop), false, 'not even an empty field on the copies');
  assert.deepEqual(props(store).slice(3).map((prop) => [prop.kind, prop.tint]), [['desk', '#3a3d52'], ['chair', '#3a3d52'], ['stool', '#3a3d52']]);
  assert.equal(store.getState().deco.mySeat, 'b');
  checkOffice(store.getState().deco);
  // what is written is read back the same; the name is written on one seat by its id, whatever is picked
  const read = parseOfficeSavedLayout(JSON.parse(JSON.stringify({ version: 1, layout: saved[3].layout, mySeat: saved[3].mySeat })))!;
  assert.deepEqual(read.layout.props.map((prop) => prop.seat), tags());
  assert.equal(store.setSeatName(props(store)[4].id, '새 자리'), true);
  assert.deepEqual([tags()[4], tags()[1], picked(store).length], [{ name: '새 자리' }, { name: '민지', owner: 'user-7' }, 3]);
});

test('what is picked follows the layout: undo, a fresh layout and pieces that are gone let go; the single pick works as it did', () => {
  const { store } = open();
  store.pickAll(null);
  store.nudge(0, 1);
  assert.equal(picked(store).length, 5);
  store.undo();
  assert.deepEqual(picked(store), []);
  store.redo();
  assert.deepEqual(picked(store), []);
  store.pickAll(null);
  store.replace({ layout: { ...empty, props: [PIECES[0]] }, mySeat: null });
  assert.deepEqual([picked(store), store.getGroup()], [[], null]);
  store.setOn(true); store.pickAll(null);
  assert.deepEqual([picked(store), store.getState().edit.selectedId], [['a'], 'a']);
  store.reset();
  assert.deepEqual(picked(store), []);
  // one piece: R, Delete and the drag are the old single ones, and `picked` says the same as the single pick
  const one = open();
  press(one.store, { x: 7, z: 2.5 });
  one.store.rotate();
  assert.deepEqual([at(one.store, 'c'), said(one.store), picked(one.store)], [[6.5, 1.5, 1], '돌렸어요: 책상', ['c']]);
  drag(one.store, { x: 7, z: 2.5 }, { x: 7, z: 6.5 });
  assert.deepEqual([at(one.store, 'c'), picked(one.store), one.store.getState().edit.selectedId], [[6.5, 5.5, 1], ['c'], 'c']);
  one.store.removeSelected();
  assert.deepEqual([props(one.store).length, picked(one.store), one.store.getState().edit.selectedId], [4, [], null]);
});

// ─── the saved layout from December ───

test('on the layout saved in December: a band over the six desks and six chairs, three cells west, one undo, and the same after saving and reading', () => {
  const file = JSON.parse(readFileSync(new URL('./fixtures/office/layout-split-rooms-2026-12.json', import.meta.url), 'utf8')) as unknown;
  const start = parseOfficeSavedLayout(file)!;
  const { store, saved } = open({ layout: start.layout, mySeat: start.mySeat });
  // from the bare floor north-west of the desks to the bare floor south-east of them
  assert.equal(store.pointerDown({ x: 1.3, z: 3.3 }), true);
  store.pointerMove({ x: 10.6, z: 7.4 });
  store.pointerUp();
  const twelve = picked(store);
  assert.equal(twelve.length, 12);
  assert.deepEqual(twelve.map((id) => props(store).find((prop) => prop.id === id)!.kind).sort(), [...Array<string>(6).fill('chair'), ...Array<string>(6).fill('desk')]);
  // three cells east they would stand in the sofa: refused whole
  store.pointerDown({ x: 3, z: 4.5 }); store.pointerMove({ x: 6, z: 4.5 });
  assert.equal(store.getGroup()!.ok, false);
  store.pointerUp();
  assert.equal(store.getState().deco.layout, start.layout);
  assert.equal(saved.length, 0);
  // three cells west
  store.pointerDown({ x: 3, z: 4.5 }); store.pointerMove({ x: 0, z: 4.5 });
  assert.equal(store.getGroup()!.ok, true);
  store.pointerUp();
  const moved = store.getState().deco;
  for (const prop of start.layout.props) {
    const now = moved.layout.props.find((item) => item.id === prop.id)!;
    assert.deepEqual(now, twelve.includes(prop.id) ? { ...prop, x: prop.x - 3 } : prop, prop.id);
  }
  assert.deepEqual([saved.length, moved.mySeat], [1, 'p-17']);
  checkOffice(moved);
  // what is written is read back the same — by this version and by the ones that are out
  const written = JSON.parse(JSON.stringify({ version: 1, layout: moved.layout, mySeat: moved.mySeat })) as unknown;
  const read = parseOfficeSavedLayout(written)!;
  assert.deepEqual(read, { version: 1, layout: moved.layout, mySeat: moved.mySeat });
  for (const old of assertReleasedReadLayout(read, 'the December layout with twelve pieces moved')) assert.deepEqual(old, read);
  assert.doesNotMatch(JSON.stringify(written), /picked|picks|selected/, 'what is picked is not written');
  // one undo: all twelve back, the very layout from before
  store.undo();
  assert.equal(store.getState().deco.layout, start.layout);
  assert.deepEqual([store.getState().canUndo, saved.length, saved[1].layout === start.layout], [false, 2, true]);
  // a layout read from the file and saved without an edit is the file it was (no new field is added)
  assert.deepEqual(JSON.parse(JSON.stringify({ version: 1, layout: store.getState().deco.layout, mySeat: store.getState().deco.mySeat })), file);
});

// ─── the scene and the stage ───

const painter = () => new DataTexture(new Uint8Array(4), 1, 1);
function meshes(scene: OfficeScene): Mesh[] {
  const found: Mesh[] = [];
  scene.world.traverse((object: Object3D) => { if ((object as Mesh).isMesh) found.push(object as Mesh); });
  return found;
}

test('the marks over the picked pieces are one mesh however many; the band is a faint square with an outline', () => {
  const scene = new OfficeScene(painter);
  scene.setRoom(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT);
  const count = () => meshes(scene).length;
  const idle = count();
  const shownNow = () => meshes(scene).filter((mesh) => { let on = true; for (let node: Object3D | null = mesh; node; node = node.parent) on = on && node.visible; return on; });
  const visible = shownNow().length;
  assert.equal(scene.pickMarks(), 0);
  const boxes = (n: number) => Array.from({ length: n }, (_, i) => ({ x0: i % 16, z0: Math.floor(i / 16), x1: (i % 16) + 1, z1: Math.floor(i / 16) + 0.5 }));
  const marks = () => shownNow().find((mesh) => mesh.geometry.type === 'BufferGeometry' && mesh.renderOrder === 5 && mesh.geometry.drawRange.count !== Infinity)!;
  // the numbers as they are held (colours go in exactly as written — tests/officeScene.test.ts)
  const hex = (mesh: Mesh) => {
    const colour = (mesh.material as unknown as { color: { r: number; g: number; b: number } }).color;
    return [colour.r, colour.g, colour.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  };
  scene.setPicks(boxes(3));
  assert.deepEqual([scene.pickMarks(), count(), shownNow().length], [3, idle, visible + 1]);
  const first = marks().geometry as BufferGeometry;
  // the first square: two triangles over the box, just above the floor
  const y = Math.fround(0.04);
  assert.deepEqual(Array.from(first.getAttribute('position').array.slice(0, 18)), [0, y, 0, 0, y, 0.5, 1, y, 0.5, 0, y, 0, 1, y, 0.5, 1, y, 0]);
  assert.equal(first.drawRange.count, 18);
  // more pieces than there is room for: a bigger buffer, the old one disposed; fewer again: the same buffer, a shorter range
  let gone = 0;
  first.addEventListener('dispose', () => { gone += 1; });
  scene.setPicks(boxes(300), false);
  const big = marks().geometry as BufferGeometry;
  assert.deepEqual([scene.pickMarks(), count(), shownNow().length, gone, big !== first], [300, idle, visible + 1, 1, true]);
  assert.equal(hex(marks()), 'e0675a', 'red when the group cannot stand there');
  scene.setPicks(boxes(12), true);
  assert.deepEqual([scene.pickMarks(), marks().geometry === big, hex(marks())], [12, true, 'a29bfe']);
  scene.setPicks([]);
  assert.deepEqual([scene.pickMarks(), shownNow().length], [0, visible]);
  scene.setPicks(boxes(2)); scene.setPicks(null);
  assert.equal(shownNow().length, visible);
  // the band
  scene.setBand({ x0: 1, z0: 2, x1: 8.5, z1: 4.5 });
  const fill = shownNow().find((mesh) => mesh.renderOrder === 6)!;
  assert.deepEqual([shownNow().length, fill.parent!.position.x, fill.parent!.position.z, fill.parent!.scale.x, fill.parent!.scale.z], [visible + 1, 4.75, 3.25, 7.5, 2.5]);
  assert.ok((fill.material as Material).opacity < 0.2, 'faint: the pieces under it stay readable');
  assert.equal(fill.parent!.children.length, 2, 'the fill and its outline');
  scene.setBand(null);
  assert.equal(shownNow().length, visible);
  // leaving: everything is disposed
  scene.setPicks(boxes(5));
  const held = new Set<BufferGeometry | Material>();
  scene.world.traverse((object: Object3D) => {
    const mesh = object as Mesh;
    if (mesh.geometry) held.add(mesh.geometry);
    for (const material of mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : []) held.add(material);
  });
  let disposed = 0;
  for (const thing of held) thing.addEventListener('dispose', () => { disposed += 1; });
  scene.dispose();
  assert.equal(disposed, held.size);
});

test('the stage: Shift goes with the press, a dragged group is moved piece by piece without rebuilding the furniture, the keys reach the store', () => {
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /this\.deco\.pointerDown\(point, \{ add: event\.shiftKey \}\)/);
  // while the group is dragged: each piece's own group is moved — setProps (which rebuilds every piece) is only for when the drag ends without a move
  assert.match(stage, /if \(group\?\.dragging\) \{\r?\n\s*for \(const item of group\.items\) scene\.movePropTo\(item\.id, item\.cx, item\.cz\);\r?\n\s*this\.shownDrag = '\*';\r?\n\s*\} else if \(selection\?\.dragging\) \{/);
  // (applyProps is the stage's one way to setProps since piece 3-5: it lays my desk's own things over the layout's furniture)
  assert.match(stage, /\} else if \(this\.shownDrag\) \{\r?\n\s*if \(!rebuilt\) this\.applyProps\(\);/);
  assert.equal((stage.match(/scene\.setProps\(/g) ?? []).length, 1, 'and nothing else rebuilds the furniture');
  assert.match(stage, /scene\.setPicks\(group \? group\.items\.map\(\(item\) => item\.box\) : null, group \? group\.ok : true\);/);
  assert.match(stage, /scene\.setBand\(this\.deco\.getBand\(\)\);/);
  // Ctrl+A is the room my character stands in; a held key counts once; the arrows are taken only with several picked
  // (a held key counts once for every decorating key — officeEditPress, tests/officeInput.test.ts)
  assert.match(stage, /if \(!press\.act\) return true;[\s\S]{0,700}?else if \(key === 'all'\) this\.deco\.pickAll\(this\.walker\);\r?\n\s*else if \(key === 'copy'\) this\.deco\.duplicateSelected\(\);/);
  // (with the view turned — piece 3-6 — an arrow moves the lot toward that side of the screen, by the rule the walking keys use)
  assert.match(stage, /if \(!nudge \|\| this\.deco\.getState\(\)\.picked\.length < 2\) return false;\r?\n\s*const toward = officeTurnPointBack\(this\.builtTurn, nudge\[0\], nudge\[1\]\);\r?\n\s*return event\.repeat \|\| this\.deco\.nudge\(toward\.x, toward\.z\);/);
  assert.match(stage, /const input = dashing && pressed\.x === 0 && pressed\.z === 0 \? OFFICE_FACING_STEP\[this\.walker\.dir\]\s*: this\.firstPerson \? terraceWalkInput\(this\.firstPerson, pressed\)\s*: this\.builtTurn === 0 \? pressed : officeTurnPointBack\(this\.builtTurn, pressed\.x, pressed\.z\);/);
  for (const turn of OFFICE_TURNS) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const toward = officeTurnPointBack(turn, dx, dz);
      // a whole cell along one axis, never -0 (a -0 would be written to the file as 0 and read back unequal)
      assert.equal(Math.abs(toward.x) + Math.abs(toward.z), 1);
      assert.equal(Object.is(toward.x, -0) || Object.is(toward.z, -0), false);
      assert.deepEqual(officeTurnPoint(turn, toward.x, toward.z), { x: dx, z: dz }, 'seen on the turned screen it is the side the key names');
    }
  }
  // the panel reads the count from the store, and offers the group's own buttons
  const panel = readFileSync(new URL('../src/features/office/ui/OfficeDecoPanel.tsx', import.meta.url), 'utf8');
  assert.match(panel, /`가구 \$\{many\.count\}개`/);
  assert.match(panel, /복제 <kbd>Ctrl<\/kbd>\+<kbd>D<\/kbd>/);
});

// ─── many edits in a row ───

// Picked by a seeded dice: bands, Shift presses, the whole room, then moves, nudges, turns, copies, colours and removals of
// whatever is picked, with undo and redo in between — and after every single one the whole office is checked
// (tests/helpers/officeInvariants.ts) together with what this piece promises: nothing lands where it may not stand, the
// single pick and the list agree, my seat is one chair that is there, one edit is one save.
//   OFFICE_MULTI_SEED=7 OFFICE_MULTI_STEPS=200 node --test ./tests/officeMultiSelect.test.ts

const SEEDS = process.env.OFFICE_MULTI_SEED ? [Number(process.env.OFFICE_MULTI_SEED)] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const STEPS = Number(process.env.OFFICE_MULTI_STEPS) || 140;

function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIXTURE = parseOfficeSavedLayout(JSON.parse(readFileSync(new URL('./fixtures/office/layout-split-rooms-2026-12.json', import.meta.url), 'utf8')))!;
const STARTS: ReadonlyArray<{ name: string; deco: OfficeDeco }> = [
  { name: 'the first room, furnished', deco: { layout: DEFAULT_OFFICE_LAYOUT, mySeat: DEFAULT_OFFICE_MY_SEAT } },
  { name: 'the saved layout with the split floor', deco: { layout: FIXTURE.layout, mySeat: FIXTURE.mySeat } },
  // (the wide standing picture does not turn: a group with it in is the one shape that a turn can push into itself)
  { name: 'two rooms with a door, and pictures I drew', deco: { layout: { ...TWO_ROOMS, props: [...TWO_ROOMS.props, P('s', 'art-s11-1', 4, 4), P('w', 'art-s21-3', 2, 4), P('f', 'art-f22-2', 5, 1), P('r', 'rug', 9, 1)] }, mySeat: 'b' } },
  // (piece 3-3: a desk with three screens, a stool that is my seat, a sofa and a bench to sit on, pantry pieces, a parasol that blocks only its pole)
  {
    name: 'two rooms with the furniture of piece 3-3',
    deco: {
      layout: { ...TWO_ROOMS, props: [...TWO_ROOMS.props, { ...P('k', 'desk', 5, 3), look: { screens: 3 } }, P('t', 'stool', 5.5, 4), P('o', 'sofa2', 9, 1, 2, '#7a70d8'), P('g', 'fridge', 12, 1), P('n', 'bin', 11, 1), P('u', 'parasol', 9, 4), P('h', 'bench', 11, 4, 1)] },
      mySeat: 't',
    },
  },
];

interface Tally { bands: number; moves: number; refused: number; nudges: number; turns: number; copies: number; removals: number; tints: number; undos: number; largest: number }

function run(seed: number, steps: number): Tally {
  const rnd = dice(seed), int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
  const start = STARTS[seed % STARTS.length], writes: OfficeDeco[] = [], log: string[] = [];
  const store = new OfficeDecoStore({ initial: start.deco, canEdit: true, onCommit: (deco) => { writes.push(deco); } });
  store.setOn(true);
  const bounds = buildOfficeGrid(start.deco.layout);
  const spot = () => ({ x: bounds.x0 + rnd() * bounds.w, z: bounds.z0 + rnd() * bounds.d });
  const tally: Tally = { bands: 0, moves: 0, refused: 0, nudges: 0, turns: 0, copies: 0, removals: 0, tints: 0, undos: 0, largest: 0 };
  /** the pieces that already stand where the rule would not let them be put (none in these layouts — kept so that a start that has some still runs) */
  const misfits = (deco: OfficeDeco) => {
    const grid = buildOfficeGrid(deco.layout);
    return new Set(deco.layout.props.filter((prop) => !officePropFits(grid, deco.layout.props, prop, { skipId: prop.id })).map((prop) => prop.id));
  };
  let bad = misfits(start.deco), commits = 0;
  try {
    for (let step = 0; step < steps; step++) {
      const before = store.getState().deco, wrote = writes.length, could = store.getState().canUndo;
      const many = store.getState().picked.length > 1, roll = rnd();
      let what: string, history = false;
      if (roll < 0.16 || (!many && roll < 0.5)) {
        const a = spot(), b = spot(), add = rnd() < 0.3;
        drag(store, a, b, add);
        what = `band${add ? '+' : ''} (${a.x.toFixed(2)}, ${a.z.toFixed(2)}) → (${b.x.toFixed(2)}, ${b.z.toFixed(2)})`;
        tally.bands += 1;
      } else if (roll < 0.22 && before.layout.props.length) {
        const prop = pick(before.layout.props);
        press(store, middle(prop), true);
        what = `shift ${prop.id}`;
      } else if (roll < 0.27) {
        const where = rnd() < 0.2 ? null : spot();
        store.pickAll(where);
        what = `all ${where ? `(${where.x.toFixed(2)}, ${where.z.toFixed(2)})` : 'everywhere'}`;
      } else if (roll < 0.47 && many) {
        const id = pick(store.getState().picked), grabbed = before.layout.props.find((prop) => prop.id === id)!, from = middle(grabbed);
        const to = { x: from.x + int(-10, 10) / 2, z: from.z + int(-10, 10) / 2 };
        store.pointerDown(from); store.pointerMove({ x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 }); store.pointerMove(to);
        const shown = store.getGroup();
        store.pointerUp();
        what = `move ${grabbed.id} by (${to.x - from.x}, ${to.z - from.z})${shown && !shown.ok ? ' — shown red' : ''}`;
        if (store.getState().deco !== before) tally.moves += 1; else if (shown?.dragging && !shown.ok) tally.refused += 1;
      } else if (roll < 0.6 && many) {
        const [dx, dz] = pick([[1, 0], [-1, 0], [0, 1], [0, -1]] as const);
        assert.equal(store.nudge(dx, dz), true);
        what = `nudge (${dx}, ${dz})`;
        if (store.getState().deco !== before) tally.nudges += 1;
      } else if (roll < 0.7) {
        store.rotate();
        what = 'turn';
        if (many && store.getState().deco !== before) tally.turns += 1;
      } else if (roll < 0.78) {
        store.duplicateSelected();
        what = 'copy';
        if (store.getState().deco !== before) tally.copies += 1;
        // one piece picked: 'one more' holds the same thing ready to place — put it down so the run goes on from the plain state
        if (store.getState().edit.place) store.cancel();
      } else if (roll < 0.83) {
        store.removeSelected();
        what = 'remove';
        if (many && store.getState().deco !== before) tally.removals += 1;
      } else if (roll < 0.89) {
        const hex = pick(['#3a3d52', '#b9684a', '#4f8a5b', '#e9e4d8']);
        store.pickTint(hex);
        what = `colour ${hex}`;
        if (many && store.getState().deco !== before) tally.tints += 1;
      } else if (roll < 0.96) {
        const back = rnd() < 0.7;
        if (back) store.undo(); else store.redo();
        what = back ? 'undo' : 'redo'; history = true;
        if (store.getState().deco !== before) tally.undos += 1;
      } else {
        store.cancel();
        what = 'esc';
      }
      log.push(`${step}: ${what} → ${store.getState().picked.length} picked, ${store.getState().deco.layout.props.length} pieces${store.getState().deco === before ? '' : ' (changed)'}`);
      const { deco, edit, picked: list, canUndo } = store.getState();
      tally.largest = Math.max(tally.largest, list.length);
      // the office as a whole
      checkOffice(deco);
      // nothing was put where it may not stand
      const now = misfits(deco);
      for (const id of now) assert.ok(bad.has(id), `${id} stands where it may not`);
      bad = now;
      // the list and the single pick agree, and name pieces that are there
      const ids = new Set(deco.layout.props.map((prop) => prop.id));
      assert.equal(ids.size, deco.layout.props.length, 'piece ids are unique');
      // a piece is still what it was: nothing here changes its kind or its shape option (the screens on a desk)
      if (deco !== before) {
        const was = new Map(before.layout.props.map((prop) => [prop.id, prop]));
        for (const prop of deco.layout.props) {
          const old = was.get(prop.id);
          if (old && !history) assert.deepEqual([prop.kind, prop.look], [old.kind, old.look], `${prop.id} changed what it is`);
        }
      }
      for (const id of list) assert.ok(ids.has(id), `${id} is picked but gone`);
      assert.equal(new Set(list).size, list.length, 'picked once each');
      assert.equal(edit.selectedId, list.length === 1 ? list[0] : null);
      assert.equal(store.getGroup() !== null, list.length > 1);
      assert.equal(store.isDragging(), false);
      // one edit is one save and one step back; a change of what is picked is neither
      if (deco !== before) {
        assert.equal(writes.length, wrote + 1, 'one save');
        assert.equal(writes[writes.length - 1], deco);
        if (!history) { assert.equal(canUndo, true); commits += 1; }
      } else {
        assert.equal(writes.length, wrote, 'nothing saved');
        assert.equal(canUndo, could);
      }
      // my seat: one chair that is there (a copy never takes it, a removal clears it)
      if (deco.mySeat !== null) assert.equal(officeFurniture(deco.layout.props.find((prop) => prop.id === deco.mySeat)?.kind)?.seat, true);
    }
    // back to the start: every step undone, the very first layout (when the history held them all)
    let undone = 0;
    while (store.getState().canUndo) { store.undo(); undone += 1; checkOffice(store.getState().deco); }
    if (commits <= OFFICE_HISTORY_LIMIT) assert.equal(store.getState().deco, start.deco, `undone ${undone} steps`);
  } catch (error) {
    console.error(`seed ${seed} (${start.name}) — the steps so far:\n${log.join('\n')}`);
    throw error;
  }
  return tally;
}

test('many picks, moves, turns, copies and removals in a row: the office holds after every one', () => {
  const total: Tally = { bands: 0, moves: 0, refused: 0, nudges: 0, turns: 0, copies: 0, removals: 0, tints: 0, undos: 0, largest: 0 };
  for (const seed of SEEDS) {
    const tally = run(seed, STEPS);
    for (const key of Object.keys(total) as Array<keyof Tally>) total[key] = key === 'largest' ? Math.max(total[key], tally[key]) : total[key] + tally[key];
  }
  if (process.env.OFFICE_MULTI_SEED) return;
  // the run did what it is for: every kind of group edit happened, and was refused sometimes
  for (const key of ['bands', 'moves', 'refused', 'nudges', 'turns', 'copies', 'removals', 'tints', 'undos'] as const) assert.ok(total[key] >= 5, `${key}: ${total[key]}`);
  assert.ok(total.largest >= 10, `the largest group: ${total.largest}`);
});

// ─── the line under the stage once the group is let go (found by the independent check of 3-7) ───

test('"끌거나 방향키로 함께 옮깁니다" is said only while several are picked: letting go of the group takes the line away', () => {
  const TOGETHER = /함께 옮깁니다\.$/;
  const { store, saved } = open();
  /** the two desks, picked the way a person does it: a press, then Shift+press */
  const pair = (): void => {
    press(store, { x: 12.5, z: 8.5 });
    press(store, { x: 3, z: 2.5 });
    press(store, { x: 7, z: 2.5 }, true);
    assert.deepEqual(picked(store), ['a', 'c']);
    assert.equal(said(store), '골랐어요: 가구 2개. 끌거나 방향키로 함께 옮깁니다.');
  };
  // a press on bare floor: nothing is picked, the arrows walk again — the line must not go on saying they move furniture.
  // It is gone on the press already (that is when the picks go), not only on the release.
  pair();
  store.pointerDown({ x: 12.5, z: 8.5 });
  assert.deepEqual([picked(store), said(store)], [[], '']);
  store.pointerUp();
  assert.deepEqual([picked(store), said(store)], [[], '']);
  // one of the picked, pressed and let go without a drag: that one alone
  pair();
  press(store, { x: 3, z: 2.5 });
  assert.deepEqual([picked(store), store.getState().edit.selectedId, said(store)], [['a'], 'a', '']);
  // a piece outside the group: that one alone, from the press on
  pair();
  store.pointerDown({ x: 10.5, z: 2.5 });
  assert.deepEqual([picked(store), store.getState().edit.selectedId, said(store)], [['d'], 'd', '']);
  store.pointerUp();
  // the same line after everything in the room (Ctrl+A) and after a copy
  store.pickAll({ x: 4.5, z: 4.5 });
  assert.match(said(store), TOGETHER);
  press(store, { x: 12.5, z: 8.5 });
  assert.deepEqual([picked(store), said(store)], [[], '']);
  pair();
  store.duplicateSelected();
  assert.equal(said(store), '복제했어요: 가구 2개. 끌거나 방향키로 함께 옮깁니다.');
  assert.equal(picked(store).length, 2);
  press(store, { x: 12.5, z: 8.5 });
  assert.deepEqual([picked(store), said(store)], [[], '']);
  // while two or more stay picked the line stays: Shift+press on bare floor changes nothing, a drag out and back neither
  pair();
  press(store, { x: 12.5, z: 8.5 }, true);
  assert.deepEqual([picked(store).length, TOGETHER.test(said(store))], [2, true]);
  store.pointerDown({ x: 3, z: 2.5 });
  store.pointerMove({ x: 5, z: 2.5 });
  store.pointerMove({ x: 3, z: 2.5 });
  store.pointerUp();
  assert.deepEqual([picked(store).length, TOGETHER.test(said(store))], [2, true]);
  // what was done stays said: the line about a move is still true after the group is let go
  store.nudge(0, -1);
  assert.equal(said(store), '옮겼어요: 가구 2개');
  press(store, { x: 12.5, z: 8.5 });
  assert.deepEqual([picked(store), said(store)], [[], '옮겼어요: 가구 2개']);
  // only the copy and the move were edits
  assert.equal(saved.length, 2);
});

// ─── a press while a drag is still open (the release never came: the window lost the mouse mid-drag, or a second finger) ───

test('a new press ends the drag that was still open, without dropping it there: two drags never overlap, nothing is left following the mouse', () => {
  const { store, saved } = open();
  const still = (why: string): void => {
    assert.deepEqual([store.isDragging(), store.getBand(), store.getGroup()?.dragging ?? false, store.getDrag()], [false, null, false, null], why);
  };
  // the two desks are being hauled south when the next press comes — on bare floor (that press starts a band)
  press(store, { x: 3, z: 2.5 });
  press(store, { x: 7, z: 2.5 }, true);
  store.pointerDown({ x: 3, z: 2.5 });
  store.pointerMove({ x: 3, z: 5.5 });
  assert.deepEqual([store.getGroup()!.dragging, store.getGroup()!.items[0].box.z0], [true, 5]);
  assert.equal(store.pointerDown({ x: 12.5, z: 8.5 }), true);
  assert.equal(store.getGroup(), null, 'the haul is over on the press: the pieces are shown where they stand');
  store.pointerMove({ x: 12.6, z: 8.6 });
  store.pointerUp();
  still('one release ends everything');
  // the mouse moves on with no button held: nothing goes with it, and nothing was moved
  store.pointerMove({ x: 5, z: 8 });
  store.pointerUp();
  assert.deepEqual([props(store), saved.length, store.getState().canUndo], [PIECES, 0, false]);
  // a band left open, then a press on a piece: that piece's drag alone
  store.pointerDown({ x: 12, z: 4 });
  store.pointerMove({ x: 14, z: 5.5 });
  assert.deepEqual(store.getBand(), { x0: 12, z0: 4, x1: 14, z1: 5.5 });
  assert.equal(store.pointerDown({ x: 10.5, z: 2.5 }), true);
  assert.deepEqual([store.getBand(), store.getDrag()], [null, { id: 'd', x: 10, z: 2 }]);
  store.pointerMove({ x: 11.5, z: 2.5 });
  store.pointerUp();
  still('the plant was dragged a cell east and dropped');
  assert.deepEqual([at(store, 'd'), saved.length, said(store)], [[11, 2, 0], 1, '옮겼어요: 화분']);
  // one piece left mid-drag, then a press on bare floor: it is not dropped where the mouse had taken it
  store.pointerDown({ x: 11.5, z: 2.5 });
  store.pointerMove({ x: 13.5, z: 6.5 });
  assert.deepEqual(store.getDrag(), { id: 'd', x: 13, z: 6 });
  store.pointerDown({ x: 12.5, z: 8.5 });
  assert.equal(store.getDrag(), null);
  store.pointerUp();
  still('the press on bare floor let go of it');
  assert.deepEqual([at(store, 'd'), saved.length, picked(store)], [[11, 2, 0], 1, []]);
  // The window loses the mouse in the middle of a drag: the engine (Electron 33) sends neither a release nor a cancel, only
  // "capture lost". The stage ends the drag on that as well — after an ordinary release it comes second and finds nothing to end.
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /canvas\.addEventListener\('lostpointercapture', this\.onPointerCancel\);/);
  assert.match(stage, /canvas\.removeEventListener\('lostpointercapture', this\.onPointerCancel\);/);
  assert.match(stage, /private readonly onPointerCancel = \(\): void => \{\r?\n\s*this\.deco\.pointerCancel\(\);/);
  press(store, { x: 3, z: 2.5 });
  press(store, { x: 7, z: 2.5 }, true);
  store.pointerDown({ x: 3, z: 2.5 });
  store.pointerMove({ x: 3, z: 5.5 });
  store.pointerCancel();
  still('capture lost: the haul is over');
  store.pointerMove({ x: 9, z: 8 });
  assert.deepEqual([at(store, 'a'), at(store, 'c'), picked(store), saved.length], [[2, 2, 0], [6, 2, 0], ['a', 'c'], 1], 'nothing moved, the two are still picked');
  // after an ordinary release the same call changes nothing: the move stays
  drag(store, { x: 3, z: 2.5 }, { x: 3, z: 5.5 });
  store.pointerCancel();
  assert.deepEqual([at(store, 'a'), at(store, 'c'), saved.length, said(store)], [[2, 5, 0], [6, 5, 0], 2, '옮겼어요: 가구 2개']);
});

// ── on something laid on the floor (round 3, piece 3-8a) ──

test('on a rug: a drag is the band, a press picks the rug, and a rug that is picked is dragged like any piece', () => {
  // a rug (5–9 × 6–10) with a table and a plant standing on it
  const { store, saved } = open({ layout: { ...empty, props: [...PIECES, P('t', 'table', 6, 7), P('p', 'plant', 8, 9)] }, mySeat: null });
  const onRug = { x: 5.8, z: 6.8 };
  store.pointerMove(onRug);
  assert.equal(store.getCursor(), 'crosshair', 'a band can start here');
  // a drag that starts on the rug: the band — the pieces on the rug are picked, the rug under them is not, and nothing has moved
  assert.equal(store.pointerDown(onRug), true);
  assert.equal(store.getBand(), null);
  store.pointerMove({ x: 8.8, z: 9.8 });
  assert.deepEqual(store.getBand(), { x0: 5.5, z0: 6.5, x1: 9, z1: 10 });
  assert.deepEqual(store.getGroup()!.items.map((item) => item.id), ['t', 'p'], 'the preview is what will be picked');
  store.pointerUp();
  assert.deepEqual([picked(store), at(store, 'e'), saved.length], [['t', 'p'], [5, 6, 0], 0]);
  // a press without a drag: the rug itself, picked the way one piece is
  assert.equal(press(store, onRug), true);
  assert.deepEqual([picked(store), store.getState().edit.selectedId], [['e'], 'e']);
  assert.equal(store.getSelection()!.prop.id, 'e');
  // now it is picked: the cursor says it moves, and a drag moves it (one step, one save)
  store.pointerMove(onRug);
  assert.equal(store.getCursor(), 'move');
  drag(store, onRug, { x: 6.8, z: 6.8 });
  assert.deepEqual([at(store, 'e'), saved.length, store.getBand()], [[6, 6, 0], 1, null]);
  store.undo();
  assert.deepEqual(at(store, 'e'), [5, 6, 0]);
  // a band from the rug that goes right round it takes the rug as well (what the eye sees inside the band)
  press(store, { x: 12.5, z: 1.5 });
  assert.deepEqual(picked(store), []);
  drag(store, { x: 5.4, z: 9.6 }, { x: 9.4, z: 5.6 });
  assert.deepEqual(picked(store), ['e', 't', 'p']);
  // a band that starts on bare floor is as it was in piece 3-7: whatever it overlaps, the rug too
  press(store, { x: 12.5, z: 1.5 });
  drag(store, { x: 4.6, z: 8 }, { x: 5.6, z: 9 });
  assert.deepEqual(picked(store), ['e']);
  // Shift + press on the rug adds the rug, as it adds any piece (with a drag it is a band that adds — tests/officePolishVerify.test.ts)
  press(store, { x: 12.5, z: 1.5 });
  press(store, { x: 2.5, z: 2.5 });
  assert.equal(press(store, onRug, true), true);
  assert.deepEqual(picked(store), ['a', 'e']);
  // and Shift + press on the rug that is picked takes it out, at once
  assert.equal(press(store, onRug, true), false);
  assert.deepEqual(picked(store), ['a']);
  // a piece standing on the rug is still that piece: it is picked and dragged, no band
  press(store, { x: 12.5, z: 1.5 });
  store.pointerMove({ x: 8.5, z: 9.5 });
  assert.equal(store.getCursor(), 'move');
  press(store, { x: 8.5, z: 9.5 });
  assert.deepEqual(picked(store), ['p']);
  // none of the picking was an edit
  assert.deepEqual([saved.length, store.isDragging()], [2, false]);
  checkOffice(store.getState().deco);
});

test('where two rugs lie over each other, a band that starts there takes neither of them', () => {
  // rug e (5–9 × 6–10) and rug f (6–10 × 7–11) overlap; a plant stands where both lie
  const { store, saved } = open({ layout: { ...empty, props: [...PIECES, P('f', 'rug', 6, 7), P('p', 'plant', 8, 9)] }, mySeat: null });
  drag(store, { x: 6.8, z: 7.8 }, { x: 8.8, z: 9.8 });
  assert.deepEqual([picked(store), saved.length], [['p'], 0], 'only what stands there — not the rug on top, not the one under it');
  // a band from the same place that goes right round one of them takes that one
  press(store, { x: 12.5, z: 1.5 });
  drag(store, { x: 6.4, z: 7.4 }, { x: 10.4, z: 10.9 });
  assert.equal(picked(store).includes('f'), true, 'f (6–10 × 7–11) is all inside the band');
  assert.equal(picked(store).includes('e'), false, 'e is only partly inside');
  checkOffice(store.getState().deco);
});

test('a copy of a group lands where it can be seen: the nearest free place on the screen first — and if there is none, it says so', () => {
  const grid = buildOfficeGrid(empty);
  const group = [P('a', 'desk', 2, 2), P('b', 'chair', 2.5, 3)];
  const field = officeFitField(grid, group);
  // nothing known about the screen: as before (east, touching)
  assert.deepEqual(officeGroupCopySpot(field, group), { x: 2, z: 0 });
  assert.deepEqual(officeGroupCopySpot(field, group, [], () => true), { x: 2, z: 0 }, 'all of it on the screen: the same place');
  // the screen ends at x = 5: east would be half off it — south is the nearest place that is all on the screen
  const leftOf = (edge: number) => (box: { x0: number; z0: number; x1: number; z1: number }) => box.x1 <= edge;
  assert.deepEqual(officeGroupCopySpot(field, group, [], leftOf(5)), { x: 0, z: 2 });
  // only a strip on the far side of the room is on the screen: further, but seen
  const strip = (box: { x0: number; z0: number; x1: number; z1: number }) => box.x0 >= 9;
  const far = officeGroupCopySpot(field, group, [], strip)!;
  assert.deepEqual([far.x, far.z, far.hidden], [7, 0, undefined]);
  // nowhere on the screen: the nearest place as before, marked
  assert.deepEqual(officeGroupCopySpot(field, group, [], () => false), { x: 2, z: 0, hidden: true });
  // the store: the stage tells it what is on the screen, and the line under the stage says when the copy is not
  const { store, saved } = open();
  drag(store, { x: 1.2, z: 1.3 }, { x: 4.4, z: 4.2 });
  assert.deepEqual(picked(store), ['a', 'b']);
  store.setSeen(leftOf(5));
  store.duplicateSelected();
  assert.deepEqual([props(store).slice(-2).map((prop) => [prop.kind, prop.x, prop.z]), said(store)], [[['desk', 2, 4], ['chair', 2.5, 5]], '복제했어요: 가구 2개. 끌거나 방향키로 함께 옮깁니다.']);
  store.undo();
  drag(store, { x: 1.2, z: 1.3 }, { x: 4.4, z: 4.2 });
  store.setSeen(() => false);
  store.duplicateSelected();
  assert.deepEqual([props(store).slice(-2).map((prop) => [prop.kind, prop.x, prop.z]), said(store)], [[['desk', 4, 2], ['chair', 4.5, 3]], '복제했어요: 가구 2개. ' + OFFICE_COPY_HIDDEN_HINT]);
  assert.equal(OFFICE_COPY_HIDDEN_HINT, '화면 밖에 놓였어요. 마우스 휠로 물러나면 보입니다.');
  // the stage leaves, the question goes with it: as before
  store.undo();
  drag(store, { x: 1.2, z: 1.3 }, { x: 4.4, z: 4.2 });
  store.setSeen(null);
  store.duplicateSelected();
  assert.equal(said(store), '복제했어요: 가구 2개. 끌거나 방향키로 함께 옮깁니다.');
  assert.equal(saved.length, 5, 'three copies and two undos — each one step');
  // the stage answers with what it draws: a place in a space that is not shown, or past the edge of the canvas, is not seen
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /this\.deco\.setSeen\(\(box\) => this\.floorBoxSeen\(box\)\);/);
  assert.match(stage, /this\.deco\.setSeen\(null\);/);
  assert.match(stage, /private floorBoxSeen\(box: \{ x0: number; z0: number; x1: number; z1: number \}\): boolean \{[\s\S]{0,700}?spaceShows\(/);
});
