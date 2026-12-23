import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, OFFICE_MY_DESK_MAX_ITEMS, OFFICE_MY_DESK_REACH, OFFICE_MY_DESK_STEP, OFFICE_TEXEL, parseOfficeMyDesk, parseOfficeSavedLayout,
} from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeMyDesk, OfficeProp } from '../src/shared/officeLayout.ts';
import { OFFICE_DESK_ART_SIZE, OFFICE_MAX_DESK_ARTS, officeBytesToBase64, officeDeskArtId, officeDeskArtNumber, parseOfficeDeskArts, parseOfficeSavedArt } from '../src/shared/officeArt.ts';
import { canEditOffice } from '../src/features/playground/featureFlag.ts';
import { OFFICE_DESK_ART_LIMIT_NOTE, OfficeArtStore, emptyOfficeArtLibrary, officeArtLibraryFromSaved, officeArtLibraryToSaved } from '../src/features/office/domain/officeArtStore.ts';
import type { OfficeArtChange, OfficeArtLibrary } from '../src/features/office/domain/officeArtStore.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { OFFICE_DESK_ITEM_FINE } from '../src/features/office/domain/officeDeskItemArt.ts';
import { OfficeDeskStore } from '../src/features/office/domain/officeDeskStore.ts';
import {
  OFFICE_DESK_ART_CELLS, OFFICE_DESK_ITEMS, OFFICE_DESK_ITEM_KINDS, OFFICE_DESK_SCREEN_LINE, emptyOfficeMyDesk, officeDeskArea, officeDeskArtKey, officeDeskArtKind,
  officeDeskHit, officeDeskItem, officeDeskItemSteps, officeDeskLooksSame, officeDeskPlaced, officeDeskStepRange, officeMyDeskAdd, officeMyDeskDropKind, officeMyDeskLook, officeMyDeskMove, officeMyDeskNudge, officeMyDeskOf,
  officeMyDeskRemove, officeMyDeskSaved, officeMyDeskScreens, officeMyDeskView, officeMyDeskWithScreens, officeOtherDeskViews, officeOtherDesksFromSame, officePersonDeskSame,
  officePropsWithDesks,
} from '../src/features/office/domain/officeDeskTop.ts';
import { officeFurniture, officePropPoint, officePropTop } from '../src/features/office/domain/officeFurniture.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { officeFAction, officeFPrompt } from '../src/features/office/domain/officeInteract.ts';
import { createOfficePixels, fillOfficeRect } from '../src/features/office/domain/officePixels.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import { officeDecoWithArt } from '../src/features/office/officeArtFile.ts';
import { loadOfficeDeco, officeDecoToSaved, saveOfficeDeco } from '../src/features/office/officeDecoFile.ts';
import { OFFICE_DESK_ITEM_BUILDERS, officeDeskBrush, officeDeskItemBuilder } from '../src/features/office/render/officeDeskItemMesh.ts';
import type { OfficeFace, OfficeFurniturePen } from '../src/features/office/render/officeFurnitureMesh.ts';
import { officeSketchParts, officeSketchShot, officeSketchSpot, officeSketchSpotBack } from '../src/features/office/render/officeFurnitureSketch.ts';
import { readPreviewOfficeArt, readPreviewOfficeLayout, writePreviewOfficeArt, writePreviewOfficeLayout } from '../src/mocks/officePreviewStore.ts';

// Round 3, piece 3-5 — my desk: which desk is mine, what may stand on it and where, how it is kept in the two files, and that
// it is mine to change whether or not I may decorate. The scene's side is in tests/officeDeskScene.test.ts; what released
// versions make of the new fields is in tests/officeReleasedRead.test.ts.

const DOT = 1 / OFFICE_TEXEL;
const desk = (id: string, x: number, z: number, rot: OfficeProp['rot'] = 0, more: Partial<OfficeProp> = {}): OfficeProp => ({ id, kind: 'desk', x, z, rot, ...more });
const chair = (id: string, x: number, z: number, rot: OfficeProp['rot'] = 0): OfficeProp => ({ id, kind: 'chair', x, z, rot });
const text = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
const now = () => JSON.parse(text('./fixtures/office/layout-desks-2026-12-11.json')) as { version: number; layout: OfficeLayout; mySeat: string | null };

test('my desk is the desk my chair faces: touching it or half a cell away, never behind or beside the chair', () => {
  const d = desk('d', 4, 4);                                             // x 4–6, z 4–5, the front is the south side
  for (const [x, z] of [[4, 5], [5, 5], [4.5, 5]] as const) assert.equal(officeMyDeskOf([d, chair('c', x, z, 0)], 'c'), d, `a chair at ${x},${z} facing north`);
  assert.equal(officeMyDeskOf([d, chair('c', 4, 5.5, 0)], 'c'), d, 'half a cell away: nobody walks through that gap');
  assert.equal(officeMyDeskOf([d, chair('c', 4, 6, 0)], 'c'), null, 'a whole cell away is a corridor');
  for (const rot of [1, 2, 3] as const) assert.equal(officeMyDeskOf([d, chair('c', 4, 5, rot)], 'c'), null, `turned ${rot}: it looks elsewhere`);
  // each turn of the chair looks its own way: north, west, south, east
  assert.equal(officeMyDeskOf([d, chair('c', 6, 4, 1)], 'c'), d, 'east of the desk, facing west');
  assert.equal(officeMyDeskOf([d, chair('c', 4, 3, 2)], 'c'), d, 'north of the desk, facing south');
  assert.equal(officeMyDeskOf([d, chair('c', 3, 4, 3)], 'c'), d, 'west of the desk, facing east');
  // a turned desk takes other cells — the rule only asks which cells it takes
  const turned = desk('d', 4, 4, 1);                                      // x 4–5, z 4–6
  assert.equal(officeMyDeskOf([turned, chair('c', 5, 4.5, 1)], 'c'), turned);
  assert.equal(officeMyDeskOf([turned, chair('c', 5.5, 5, 0)], 'c'), null);
  // no seat, a seat that is gone, something that is not a seat, a table that is not a desk
  assert.equal(officeMyDeskOf([d, chair('c', 4, 5)], null), null);
  assert.equal(officeMyDeskOf([d, chair('c', 4, 5)], 'gone'), null);
  assert.equal(officeMyDeskOf([d, chair('c', 4, 5)], 'd'), null);
  assert.equal(officeMyDeskOf([d, { id: 's', kind: 'sofa', x: 4, z: 5, rot: 2 }], 's'), null, 'a sofa is nobody\'s own seat');
  assert.equal(officeMyDeskOf([{ id: 't', kind: 'table', x: 4, z: 4, rot: 0 }, chair('c', 4, 5)], 'c'), null);
  // two desks: the one in front, and of two in front the nearer
  const far = desk('far', 4, 3);
  assert.equal(officeMyDeskOf([far, d, chair('c', 4, 5)], 'c'), d);
  assert.equal(officeMyDeskOf([desk('side', 6, 5), d, chair('c', 5, 5)], 'c'), d, 'a desk beside the chair is not the one it faces');
});

test('a stool has no front: the desk it touches, looked for north, east, south, west', () => {
  const stool = (x: number, z: number, rot: OfficeProp['rot'] = 0): OfficeProp => ({ id: 's', kind: 'stool', x, z, rot });
  const d = desk('d', 4, 4);
  for (const [x, z] of [[4, 5], [6, 4], [4, 3], [3, 4]] as const) for (const rot of [0, 1, 2, 3] as const) assert.equal(officeMyDeskOf([d, stool(x, z, rot)], 's'), d, `${x},${z} turned ${rot}`);
  assert.equal(officeMyDeskOf([d, stool(8, 8)], 's'), null);
  const north = desk('n', 4, 3), east = desk('e', 5, 4, 1);
  assert.equal(officeMyDeskOf([east, north, stool(4, 4)], 's'), north, 'north before east');
});

test('a desk on the other side of a wall is not mine', () => {
  const layout: OfficeLayout = {
    ...DEFAULT_OFFICE_LAYOUT, wallItems: [], props: [],
    rooms: [
      { id: 'room-1', name: 'A', rects: [{ x: 0, z: 0, w: 6, d: 5 }], floor: '#b08b63', wall: '#ece7dc' },
      { id: 'room-2', name: 'B', rects: [{ x: 0, z: 5, w: 6, d: 5 }], floor: '#b08b63', wall: '#ece7dc' },
    ],
  };
  const grid = buildOfficeGrid(layout);
  const d = desk('d', 2, 4), c = chair('c', 2, 5);                        // the desk in room A against the wall, the chair in room B right behind it
  assert.equal(officeMyDeskOf([d, c], 'c'), d, 'without the map the wall is not known');
  assert.equal(officeMyDeskOf([d, c], 'c', grid), null);
  const inside = [desk('d', 2, 6), chair('c', 2, 7)];
  assert.equal(officeMyDeskOf(inside, 'c', grid), inside[0], 'in one room it is');
});

test('the layouts that are out: the first layout\'s own seat has a desk, and every desk chair of the December 11 layout finds its own', () => {
  const first = officeMyDeskOf(DEFAULT_OFFICE_LAYOUT.props, DEFAULT_OFFICE_MY_SEAT, buildOfficeGrid(DEFAULT_OFFICE_LAYOUT));
  assert.equal(first?.kind, 'desk', 'an account that never decorated starts with a desk to dress');
  const saved = parseOfficeSavedLayout(now());
  assert.ok(saved);
  assert.equal(saved.mySeat, null, 'Hansol has not picked a seat yet');
  const props = saved.layout.props, grid = buildOfficeGrid(saved.layout);
  assert.equal(officeMyDeskView(props, saved.mySeat, { items: [{ kind: 'mug', x: 0, z: 0 }] }, grid), null, 'no seat: no desk, whatever is kept');
  const pairs = new Map<string, string>();
  for (const prop of props) {
    if (prop.kind !== 'chair') continue;
    const mine = officeMyDeskOf(props, prop.id, grid);
    assert.equal(mine, officeMyDeskOf(props, prop.id), `${prop.id}: no wall between a chair and its desk here`);
    if (mine) pairs.set(prop.id, mine.id);
  }
  assert.equal(pairs.get('p-34'), 'p-33');
  assert.equal(pairs.get('p-36'), 'p-35');
  const desks = props.filter((prop) => prop.kind === 'desk').length, chairs = props.filter((prop) => prop.kind === 'chair').length;
  assert.deepEqual([desks, chairs], [19, 19]);
  assert.equal(pairs.size, chairs, 'every chair sits at a desk');
  assert.equal(new Set(pairs.values()).size, desks, 'and no two share one');
});

test('the things: eleven drawn ahead, each with a name, a footprint in whole dots and a way to draw it that stays inside the footprint', () => {
  assert.equal(OFFICE_DESK_ITEM_KINDS.length, 11);
  assert.deepEqual([...OFFICE_DESK_ITEM_KINDS].sort(), Object.keys(OFFICE_DESK_ITEMS).sort());
  assert.deepEqual(Object.keys(OFFICE_DESK_ITEM_BUILDERS).sort(), Object.keys(OFFICE_DESK_ITEMS).sort(), 'the table and the builders are a pair');
  assert.equal(new Set(Object.values(OFFICE_DESK_ITEMS).map((item) => item.name)).size, 11);
  const whole = (value: number, what: string, per = 1) => assert.ok(Math.abs(value / DOT * per - Math.round(value / DOT * per)) < 1e-6, `${what}: ${value / DOT} dots`);
  const paint = (face: OfficeFace) => (typeof face === 'string' ? face : face.key);
  const pictures = new Map<string, OfficePixels>();
  for (const kind of OFFICE_DESK_ITEM_KINDS) {
    const template = OFFICE_DESK_ITEMS[kind], build = officeDeskItemBuilder(kind);
    assert.equal(template.kind, kind);
    assert.match(kind, /^[a-z][a-z0-9-]{0,23}$/, 'the file\'s rule for a kind');
    assert.equal(officeDeskItem(kind), template);
    assert.ok(build);
    whole(template.w, `${kind} w`); whole(template.d, `${kind} d`);
    // draw it with a pen that writes the boxes down: at the origin, standing on height 0
    // (faces by number: 0 east, 1 west, 2 top, 3 bottom, 4 front, 5 back)
    const boxes: Array<{ w: number; h: number; d: number; x: number; y: number; z: number; faces: OfficeFace[]; lo: number[]; hi: number[] }> = [];
    const pen: OfficeFurniturePen<null> = {
      box: (_g, w, h, d, x, y, z, top, front, side, faces) => { boxes.push({ w, h, d, x, y, z, faces: [side, side, top, side, front, side].map((face, at) => faces?.[at] ?? face), lo: [x - w / 2, y, z - d / 2], hi: [x + w / 2, y + h, z + d / 2] }); return null as never; },
      flat: () => assert.fail(`${kind}: only boxes`) as never,
      upright: () => assert.fail(`${kind}: only boxes`) as never,
    };
    build(officeDeskBrush(pen, null, 0, 0, 0));
    assert.ok(boxes.length >= 1 && boxes.length <= 40, `${kind}: ${boxes.length} boxes`);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = 0;
    for (const box of boxes) {
      // a thing is drawn four times as fine as the office: its sizes, its places and its edges are quarters of a dot
      for (const [name, value] of [['w', box.w], ['h', box.h], ['d', box.d]] as const) { whole(value, `${kind} ${name}`, OFFICE_DESK_ITEM_FINE); assert.ok(value >= DOT / OFFICE_DESK_ITEM_FINE - 1e-9, `${kind}: nothing thinner than a quarter`); }
      for (const value of [box.x, box.z, ...box.lo, ...box.hi]) whole(value, `${kind} edge`, OFFICE_DESK_ITEM_FINE);
      assert.ok(box.y >= 0, `${kind}: nothing under the top of the desk`);
      x0 = Math.min(x0, box.x - box.w / 2); x1 = Math.max(x1, box.x + box.w / 2); z0 = Math.min(z0, box.z - box.d / 2); z1 = Math.max(z1, box.z + box.d / 2); top = Math.max(top, box.y + box.h);
      // a painted face is painted dot for dot: the picture is as many fine dots as the face it goes on
      box.faces.forEach((face, at) => {
        if (typeof face === 'string') { assert.match(face, /^#[0-9a-f]{6}$/); return; }
        assert.match(face.key, /^desk:/, 'its own names in the kit\'s table of paints');
        const art = face.paint(), size = [at < 2 ? box.d : box.w, at === 2 || at === 3 ? box.d : box.h].map((value) => Math.round(value / DOT * OFFICE_DESK_ITEM_FINE));
        assert.deepEqual([art.w, art.h], size, `${kind} ${face.key}`);
        // the kit keeps one texture to a name: the same name is the same picture
        const seen = pictures.get(face.key);
        if (seen) assert.deepEqual(art, seen, face.key); else pictures.set(face.key, art);
      });
    }
    // no two faces of different colour lie in one plane over each other in the open: which is in front would be undecided, and it flickers
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-9, fine = DOT / OFFICE_DESK_ITEM_FINE;
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => [0, 1, 2, 4, 5].forEach((face) => {
      const axis = face >> 1, end = face % 2 === 0 ? 'hi' : 'lo';
      if (paint(a.faces[face]) === paint(b.faces[face]) || !near(a[end][axis], b[end][axis])) return;
      const [u, v] = [0, 1, 2].filter((other) => other !== axis), from = (at: number) => Math.max(a.lo[at], b.lo[at]) + fine / 2, to = (at: number) => Math.min(a.hi[at], b.hi[at]);
      for (let p = from(u); p < to(u); p += fine) for (let q = from(v); q < to(v); q += fine) {
        const spot = [0, 0, 0];
        spot[axis] = a[end][axis] + (end === 'hi' ? fine : -fine) / 8; spot[u] = p; spot[v] = q;
        assert.ok(boxes.some((box) => spot.every((value, at) => value > box.lo[at] && value < box.hi[at])), `${kind}: ${paint(a.faces[face])} and ${paint(b.faces[face])} on face ${face} at ${spot.map((value) => value / DOT)}`);
      }
    })));
    assert.ok(boxes.some((box) => box.y === 0), `${kind} stands on the desk`);
    assert.ok(x0 >= -template.w / 2 - 1e-9 && x1 <= template.w / 2 + 1e-9, `${kind}: ${x0 / DOT}..${x1 / DOT} dots wide in ${template.w / DOT}`);
    assert.ok(z0 >= -template.d / 2 - 1e-9 && z1 <= template.d / 2 + 1e-9, `${kind}: ${z0 / DOT}..${z1 / DOT} dots deep in ${template.d / DOT}`);
    // (to within half a dot: a round mug with its handle is a little less deep than its place)
    assert.ok((x1 - x0) >= template.w - DOT / 2 - 1e-9 && (z1 - z0) >= template.d - DOT / 2 - 1e-9, `${kind}: the footprint is what is drawn`);
    assert.ok(top <= 12 * DOT + 1e-9, `${kind}: lower than a monitor (${top / DOT} dots)`);
  }
  // a thing I drew: any `drawn-N`, half a cell of picture standing up; anything else is unknown
  assert.equal(officeDeskItem('drawn-3')?.name, '직접 그린 소품');
  assert.equal(OFFICE_DESK_ART_CELLS, OFFICE_DESK_ART_SIZE / OFFICE_TEXEL, 'a dot of the drawing is a dot of the office');
  for (const kind of ['drawn-0', 'drawn-', 'art-s11-1', 'hammock', '', 3, null]) assert.equal(officeDeskItem(kind), null, String(kind));
  assert.equal(officeDeskItemBuilder('drawn-3'), null);
  assert.equal(officeDeskItemBuilder('toString'), null);
});

test('where things may stand: the whole top without monitors, only in front of them with — what is written down is never changed for it', () => {
  const top = officeFurniture('desk')?.top;
  assert.ok(top);
  const open = officeDeskArea(0), behind = officeDeskArea(1);
  assert.ok(open.x0 > -top.w / 2 && open.x1 < top.w / 2 && open.z0 > -top.d / 2 && open.z1 < top.d / 2, 'a little in from the edge');
  assert.deepEqual([behind.x0, behind.x1, behind.z1], [open.x0, open.x1, open.z1]);
  assert.equal(behind.z0, OFFICE_DESK_SCREEN_LINE);
  for (const screens of [1, 2, 3]) assert.deepEqual(officeDeskArea(screens), behind);
  // the monitors stand at z −0.39…−0.21 (render/officeFurnitureMesh.ts): the line is in front of them
  assert.ok(OFFICE_DESK_SCREEN_LINE > -0.21);
  for (const kind of [...OFFICE_DESK_ITEM_KINDS, 'drawn-1']) {
    const template = officeDeskItem(kind);
    assert.ok(template);
    for (const screens of [0, 1]) {
      const range = officeDeskStepRange(kind, screens), area = officeDeskArea(screens);
      assert.ok(range && range.x0 < range.x1 && range.z0 < range.z1, `${kind}: room to move`);
      for (const [x, z] of [[range.x0, range.z0], [range.x1, range.z1]] as const) {
        assert.ok(Number.isInteger(x) && Number.isInteger(z));
        assert.ok(x * OFFICE_MY_DESK_STEP - template.w / 2 >= area.x0 - 1e-9 && x * OFFICE_MY_DESK_STEP + template.w / 2 <= area.x1 + 1e-9, `${kind} x`);
        assert.ok(z * OFFICE_MY_DESK_STEP - template.d / 2 >= area.z0 - 1e-9 && z * OFFICE_MY_DESK_STEP + template.d / 2 <= area.z1 + 1e-9, `${kind} z`);
      }
    }
  }
  assert.equal(officeDeskStepRange('hammock', 0), null);
  // a mug at the back of a desk without monitors; then the desk gets a monitor: it is drawn in front of it, and the file still says the back
  const mine: OfficeMyDesk = { items: [{ kind: 'mug', x: 0, z: -6 }, { kind: 'hammock', x: 1, z: 1 }, { kind: 'pot', x: 99, z: 99 }] };
  assert.deepEqual(officeDeskItemSteps(mine.items[0], 0), { x: 0, z: -6 });
  const pushed = officeDeskItemSteps(mine.items[0], 1);
  assert.ok(pushed && pushed.z > -6 && pushed.z * OFFICE_MY_DESK_STEP - OFFICE_DESK_ITEMS.mug.d / 2 >= OFFICE_DESK_SCREEN_LINE - 1e-9);
  assert.equal(officeDeskItemSteps(mine.items[1], 0), null, 'an unknown thing has no place');
  const placed = officeDeskPlaced(mine, 1);
  assert.deepEqual(placed.map((item) => [item.kind, item.index]), [['mug', 0], ['pot', 2]], 'the unknown one is skipped, the order in the list is kept');
  assert.deepEqual([placed[0].x, placed[0].z], [0, pushed.z * OFFICE_MY_DESK_STEP]);
  const corner = officeDeskStepRange('pot', 1);
  assert.deepEqual([placed[1].x, placed[1].z], [corner!.x1 * OFFICE_MY_DESK_STEP, corner!.z1 * OFFICE_MY_DESK_STEP], 'a place off the desk is drawn at the nearest edge');
  assert.deepEqual(officeDeskPlaced(mine, 0)[0], { kind: 'mug', x: 0, z: -6 * OFFICE_MY_DESK_STEP, index: 0 }, 'without the monitor it is back where I put it');
  assert.deepEqual(officeDeskPlaced(null, 1), []);
  // a step is a sixteenth of a cell: two dots of the office
  assert.equal(OFFICE_MY_DESK_STEP, 2 * DOT);
});

test('putting things on, moving them and taking them off: free places first, ten at most, and nothing changes when nothing would', () => {
  let mine = emptyOfficeMyDesk();
  assert.deepEqual(mine, { items: [] });
  assert.equal(officeMyDeskSaved(mine), undefined, 'an empty desk is not written');
  // ten mugs on a desk with one monitor: each in a place of its own, clear of the keyboard and the mouse
  const fixed = [{ x: 0, z: 0.14, w: 0.5, d: 0.16 }, { x: 0.4, z: 0.15, w: 0.08, d: 0.12 }], mug = OFFICE_DESK_ITEMS.mug;
  for (let n = 0; n < OFFICE_MY_DESK_MAX_ITEMS; n++) {
    const next = officeMyDeskAdd(mine, 'mug', 1);
    assert.ok(next && next.items.length === n + 1);
    assert.deepEqual(next.items.slice(0, n), mine.items, 'the others stay');
    mine = next;
  }
  const range = officeDeskStepRange('mug', 1);
  assert.deepEqual(mine.items[0], { kind: 'mug', x: 0, z: range!.z1 }, 'the first goes to the front, in the middle');
  for (const [index, item] of mine.items.entries()) {
    assert.ok(Number.isInteger(item.x) && Number.isInteger(item.z));
    assert.deepEqual(officeDeskItemSteps(item, 1), { x: item.x, z: item.z }, 'placed where it is drawn');
    for (const other of mine.items.slice(index + 1)) assert.ok(Math.abs(item.x - other.x) * OFFICE_MY_DESK_STEP >= mug.w - 1e-9 || Math.abs(item.z - other.z) * OFFICE_MY_DESK_STEP >= mug.d - 1e-9, 'no two overlap');
    for (const thing of fixed) assert.ok(Math.abs(item.x * OFFICE_MY_DESK_STEP - thing.x) >= (mug.w + thing.w) / 2 - 1e-9 || Math.abs(item.z * OFFICE_MY_DESK_STEP - thing.z) >= (mug.d + thing.d) / 2 - 1e-9, 'not on the keyboard');
  }
  assert.equal(officeMyDeskAdd(mine, 'pot', 1), null, 'the eleventh is refused');
  assert.equal(officeMyDeskAdd(emptyOfficeMyDesk(), 'hammock', 1), null);
  assert.deepEqual(officeMyDeskAdd(emptyOfficeMyDesk(), 'drawn-2', 0)?.items[0].kind, 'drawn-2');
  // a desk so full that no place is free: the new one goes to the front middle, over what is there
  let crowded = emptyOfficeMyDesk();
  for (let n = 0; n < OFFICE_MY_DESK_MAX_ITEMS - 1; n++) crowded = officeMyDeskAdd(crowded, 'laptop', 1)!;
  const last = officeMyDeskAdd(crowded, 'laptop', 1);
  assert.ok(last && last.items.length === OFFICE_MY_DESK_MAX_ITEMS);
  // moving: snapped to whole steps, kept on the desk, the same object when nothing moves
  const one: OfficeMyDesk = { items: [{ kind: 'mug', x: 0, z: 0 }, { kind: 'pot', x: 4, z: 2 }], look: { screens: 2 } };
  const moved = officeMyDeskMove(one, 0, 3.4, -1.6, 0);
  assert.deepEqual(moved, { items: [{ kind: 'mug', x: 3, z: -2 }, { kind: 'pot', x: 4, z: 2 }], look: { screens: 2 } });
  assert.equal(moved.items[1], one.items[1]);
  assert.equal(officeMyDeskMove(one, 0, 0.2, -0.3, 0), one);
  assert.equal(officeMyDeskMove(one, 5, 1, 1, 0), one);
  assert.equal(officeMyDeskMove(one, 0, Number.NaN, 1, 0), one);
  assert.equal(officeMyDeskMove(one, 0, Infinity, 1, 0), one);
  const far = officeMyDeskMove(one, 0, 1000, -1000, 1), edge = officeDeskStepRange('mug', 1);
  assert.deepEqual(far.items[0], { kind: 'mug', x: edge!.x1, z: edge!.z0 });
  assert.ok(Object.is(officeMyDeskMove(one, 0, -0.2, -0.2, 0).items[0].x, 0), 'never a negative zero in the file');
  // the arrow keys move from where the thing is drawn
  const back: OfficeMyDesk = { items: [{ kind: 'mug', x: 0, z: -6 }] };
  const shown = officeDeskItemSteps(back.items[0], 1)!;
  assert.deepEqual(officeMyDeskNudge(back, 0, 1, 0, 1).items[0], { kind: 'mug', x: 1, z: shown.z });
  assert.equal(officeMyDeskNudge(back, 0, 0, -1, 1).items[0].z, shown.z, 'it cannot go behind the line: it stays, written where it stands');
  assert.equal(officeMyDeskNudge(back, 3, 1, 0, 1), back);
  // taking off
  assert.deepEqual(officeMyDeskRemove(one, 0), { items: [one.items[1]], look: { screens: 2 } });
  assert.equal(officeMyDeskRemove(one, 2), one);
  assert.equal(officeMyDeskRemove(one, -1), one);
  assert.deepEqual(officeMyDeskDropKind({ items: [{ kind: 'drawn-1', x: 0, z: 0 }, { kind: 'mug', x: 2, z: 0 }, { kind: 'drawn-1', x: 4, z: 0 }] }, 'drawn-1'), { items: [{ kind: 'mug', x: 2, z: 0 }] });
  assert.equal(officeMyDeskDropKind(one, 'drawn-1'), one);
  assert.deepEqual(officeMyDeskSaved({ items: [], look: { screens: 0 } }), { items: [], look: { screens: 0 } }, 'the monitor choice alone is worth writing');
  assert.equal(officeMyDeskSaved({ items: [], look: {} }), undefined);
});

test('my monitors: my choice lies over the layout\'s, and choosing what the layout says takes mine away again', () => {
  const plain = desk('d', 4, 4), none = desk('d', 4, 4, 0, { look: { screens: 0 } });
  assert.equal(officeMyDeskScreens(plain, null), 1, 'a desk as it always was has one');
  assert.equal(officeMyDeskScreens(none, { items: [] }), 0);
  assert.equal(officeMyDeskScreens(none, { items: [], look: { screens: 3 } }), 3);
  assert.equal(officeMyDeskScreens(plain, { items: [], look: { screens: 9 } }), 1, 'a number the desk does not offer is not mine to choose');
  assert.equal(officeMyDeskLook(plain, { items: [], look: { wheels: 1 } }), plain.look, 'nor an option the desk does not have');
  assert.deepEqual(officeMyDeskLook(plain, { items: [], look: { screens: 2 } }), { screens: 2 });
  assert.equal(officeMyDeskLook(none, null), none.look);
  const mine: OfficeMyDesk = { items: [{ kind: 'mug', x: 0, z: 0 }] };
  const two = officeMyDeskWithScreens(mine, plain, 2);
  assert.deepEqual(two, { items: mine.items, look: { screens: 2 } });
  assert.equal(two.items, mine.items);
  assert.equal(officeMyDeskWithScreens(two, plain, 2), two);
  assert.deepEqual(officeMyDeskWithScreens(two, plain, 1), { items: mine.items }, 'the same as the layout: nothing of mine is kept');
  assert.equal(officeMyDeskWithScreens(mine, plain, 1), mine);
  assert.equal(officeMyDeskWithScreens(mine, plain, 4), mine);
  assert.equal(officeMyDeskWithScreens(mine, chair('c', 1, 1), 2), mine, 'a chair has no monitors');
  assert.deepEqual(officeMyDeskWithScreens(mine, none, 1), { items: mine.items, look: { screens: 1 } }, 'against a desk the layout left bare, one is a choice');
  // the layout's own piece is never touched
  assert.deepEqual(plain, desk('d', 4, 4));
});

test('pointing at my desk: the floor it stands on, or the top where the eye meets it', () => {
  const d = desk('d', 4, 4), top = officePropTop(d);
  const officeDeskAimed = (...[prop, aim]: [Parameters<typeof officeDeskHit>[0], Parameters<typeof officeDeskHit>[2]]) => officeDeskHit(prop, 0, aim) !== null;
  assert.ok(top);
  assert.equal(officeDeskAimed(d, { x: 5, z: 4.5 }), true);
  assert.equal(officeDeskAimed(d, { x: 3.9, z: 4.5 }), false);
  assert.equal(officeDeskAimed(d, { x: 5, z: 5.1 }), false);
  // looking down from the south: the line of sight meets the floor north of the desk, having passed through its top
  const ray = { ox: 5, oy: 6, oz: 10, dx: 0, dy: -1, dz: -1 };
  const t = (top.y - ray.oy) / ray.dy, over = ray.oz + ray.dz * t;
  assert.ok(over > top.z0 && over < top.z1);
  assert.equal(officeDeskAimed(d, { x: 5, z: 4, ray }), true, 'the floor point is on the edge, the top is hit');
  assert.equal(officeDeskAimed(d, { x: 5, z: 3, ray: { ...ray, oz: 9 } }), false, 'over the far edge');
  assert.equal(officeDeskAimed(d, { x: 7, z: 4, ray: { ...ray, ox: 7 } }), false, 'past its side');
  assert.equal(officeDeskAimed(d, { x: 5, z: 2, ray: { ...ray, dy: 1 } }), false, 'looking up meets nothing');
  assert.equal(officeDeskAimed(d, { x: 5, z: 2, ray: null }), false);
  assert.equal(officeDeskAimed({ kind: 'hammock', x: 4, z: 4, rot: 0 }, { x: 5, z: 4.5 }), false);
});

test('pointing at a monitor (and the papers stuck on its edge): that desk, and nearer than the desk behind it the line falls on — however the desk is turned', () => {
  for (const rot of [0, 1, 2, 3] as const) {
    const d = desk('d', 4, 4, rot), face = officePropPoint(d, 0.45, -0.275)!;
    // from the south and above, through the middle of the right one of two monitors
    const at = (y: number) => ({ x: face.x, z: face.z - y, ray: { ox: face.x, oy: y + 5, oz: face.z + 5, dx: 0, dy: -1, dz: -1 } });
    for (const y of [1, 1.21, 1.52]) assert.deepEqual([officeDeskHit(d, 2, at(y))?.screen, officeDeskHit(d, 0, at(y))?.screen === true], [true, false], `turned ${rot}, ${y}`);
    if (rot % 2 === 0) assert.notEqual(officeDeskHit(d, 2, at(1.75))?.screen, true, 'over the papers');   // (along a row turned sideways it meets the next monitor)
  }
  const d = desk('d', 4, 4), behind = desk('b', 4, 3), y = 1.21, face = officePropPoint(d, 0, -0.275)!;
  const aim = { x: face.x, z: face.z - y, ray: { ox: face.x, oy: y + 5, oz: face.z + 5, dx: 0, dy: -1, dz: -1 } };
  const near = officeDeskHit(d, 1, aim), far = officeDeskHit(behind, 1, aim);
  assert.ok(near && far && near.far < far.far, 'the one in front is met first');
});

test('what is on my desk goes with my seat, not with a desk: another chair, a copy of the desk, a desk taken away', () => {
  const props = [desk('a', 2, 2), chair('ca', 2, 3), desk('b', 8, 2, 0, { look: { screens: 0 }, tint: '#55597a' }), chair('cb', 8, 3)];
  const mine: OfficeMyDesk = { items: [{ kind: 'mug', x: 4, z: 5 }, { kind: 'pot', x: -8, z: -6 }], look: { screens: 2 } };
  const atA = officeMyDeskView(props, 'ca', mine);
  assert.ok(atA && atA.desk === props[0]);
  assert.equal(atA.screens, 2);
  assert.deepEqual(atA.look, { screens: 2 });
  // my seat moved to the other chair: the same things, at the same places of that desk — and my monitors with them
  const atB = officeMyDeskView(props, 'cb', mine);
  assert.ok(atB && atB.desk === props[2]);
  assert.deepEqual(atB.items, atA.items);
  assert.equal(atB.screens, 2);
  // (3-7) my desk copied: the copy is another desk, in front of nobody's seat — nothing on it
  const copied = [...props, desk('a2', 2, 6)];
  assert.equal(officeMyDeskView(copied, 'ca', mine)?.desk.id, 'a');
  // my desk taken away: nothing is drawn, and what I had is still what I have — a desk put back there shows it again
  const without = props.filter((prop) => prop.id !== 'a');
  assert.equal(officeMyDeskView(without, 'ca', mine), null);
  assert.deepEqual(officeMyDeskView([...without, desk('new', 2, 2)], 'ca', mine)?.items, atA.items);
  // my chair taken away: the same
  assert.equal(officeMyDeskView(props.filter((prop) => prop.id !== 'ca'), 'ca', mine), null);
  // nothing of mine: the desk is still mine, drawn as the layout has it
  const bare = officeMyDeskView(props, 'cb', null);
  assert.ok(bare && bare.screens === 0 && bare.items.length === 0 && bare.look === props[2].look);
  // however the desk is turned, each thing stays on its top
  for (const rot of [0, 1, 2, 3] as const) {
    const turned = desk('t', 10, 10, rot), top = officePropTop(turned);
    assert.ok(top);
    for (const screens of [0, 1]) for (const item of officeDeskPlaced({ items: [{ kind: 'laptop', x: -64, z: -64 }, { kind: 'mug', x: 64, z: 64 }, { kind: 'drawn-1', x: 0, z: 64 }] }, screens)) {
      const at = officePropPoint(turned, item.x, item.z), template = officeDeskItem(item.kind)!;
      assert.ok(at);
      for (const [dx, dz] of [[-1, -1], [1, 1]] as const) {
        const edge = officePropPoint(turned, item.x + dx * template.w / 2, item.z + dz * template.d / 2)!;
        assert.ok(edge.x >= top.x0 && edge.x <= top.x1 && edge.z >= top.z0 && edge.z <= top.z1, `turned ${rot}: ${item.kind} at ${edge.x},${edge.z}`);
      }
    }
  }
});

// ─── Round 4, A6: other people's desks ───

const ownedBy = (id: string, x: number, z: number, owner?: string, rot: OfficeProp['rot'] = 0): OfficeProp => ({ ...chair(id, x, z, rot), ...(owner ? { seat: { owner } } : {}) });
const mugAt = (x: number): OfficeMyDesk => ({ items: [{ kind: 'mug', x, z: 4 }] });

test('a drawn thing is called by its owner too: mine by the name in the file, theirs with their id before it', () => {
  assert.deepEqual([officeDeskArtKey(null, 'drawn-1'), officeDeskArtKey('user-2', 'drawn-1'), officeDeskArtKey('user-3', 'drawn-1')], ['drawn-1', 'user-2/drawn-1', 'user-3/drawn-1']);
  assert.deepEqual([officeDeskArtKey('user-2', 'mug'), officeDeskArtKey(null, 'mug')], ['mug', 'mug'], 'a ready-made thing is the same whoever put it there');
  for (const [key, kind] of [['drawn-1', 'drawn-1'], ['user-2/drawn-12', 'drawn-12'], ['a/b/drawn-3', 'drawn-3'], ['mug', null], ['user-2/mug', null], ['drawn-0', null], ['drawn-1/mug', null]] as const) {
    assert.equal(officeDeskArtKind(key), kind, key);
  }
  assert.equal(officeDeskItem(officeDeskArtKind('user-2/drawn-12')), officeDeskItem('drawn-12'), 'size and place go by the name in the file');
});

test('everyone\'s things stand on the desk in front of the chair that is theirs, and go along when the chair does', () => {
  const props = [desk('d1', 2, 2), ownedBy('c1', 2, 3, 'u1'), desk('d2', 6, 2), ownedBy('c2', 6, 3, 'u2'), desk('d3', 10, 2), ownedBy('c3', 10, 3)];
  const people = [{ id: 'u2', mine: { items: [{ kind: 'drawn-1', x: 0, z: 4 }], look: { screens: 3 } } }, { id: 'u1', mine: mugAt(2) }, { id: 'nobody', mine: mugAt(0) }];
  const views = officeOtherDeskViews({ people, props, taken: null, grid: null });
  assert.deepEqual(views.map((view) => [view.person, view.desk.id, view.screens, view.items.map((item) => item.kind)]), [['u1', 'd1', 1, ['mug']], ['u2', 'd2', 3, ['u2/drawn-1']]]);
  // place and size are the rule my own desk has
  assert.deepEqual({ ...views[1].items[0], kind: 'drawn-1' }, officeMyDeskView(props, 'c2', people[0].mine)!.items[0]);
  // u2 is given the third chair: the things are on the third desk, the second is bare
  const moved = props.map((prop) => (prop.id === 'c2' ? chair('c2', 6, 3) : prop.id === 'c3' ? ownedBy('c3', 10, 3, 'u2') : prop));
  assert.deepEqual(officeOtherDeskViews({ people, props: moved, taken: null, grid: null }).map((view) => [view.person, view.desk.id]), [['u1', 'd1'], ['u2', 'd3']]);
  // a chair that faces no desk, an owner who is not among them, nobody at all
  assert.deepEqual(officeOtherDeskViews({ people, props: [desk('d1', 2, 2), ownedBy('c1', 2, 6, 'u1')], taken: null, grid: null }), []);
  assert.deepEqual(officeOtherDeskViews({ people: [], props, taken: null, grid: null }), []);
  // only a chair is a seat: an owner written on something else says nothing, and does not stand in the way of the chair
  const odd = [{ ...desk('d9', 9, 9), seat: { owner: 'u1' } }, desk('d1', 2, 2), ownedBy('c1', 2, 3, 'u1')];
  assert.deepEqual(officeOtherDeskViews({ people, props: odd.slice(0, 2), taken: null, grid: null }), []);
  assert.deepEqual(officeOtherDeskViews({ people, props: odd, taken: null, grid: null }).map((view) => view.desk.id), ['d1']);
  // one person, one seat: the first of the chairs written as theirs
  const twice = [desk('d1', 2, 2), ownedBy('c1', 2, 3, 'u1'), desk('d2', 6, 2), ownedBy('c2', 6, 3, 'u1')];
  assert.deepEqual(officeOtherDeskViews({ people, props: twice, taken: null, grid: null }).map((view) => view.desk.id), ['d1']);
});

test('two at one desk: mine first, then the chair that comes first in the layout — whatever stands on it', () => {
  // a desk between two chairs: u1 below it, u2 above it
  const props = [desk('d', 4, 4), ownedBy('below', 4, 5, 'u1'), ownedBy('above', 4, 3, 'u2', 2)];
  const of = (people: { id: string; mine: OfficeMyDesk | null }[], order = props, taken: string | null = null) => officeOtherDeskViews({ people, props: order, taken, grid: null }).map((view) => [view.person, view.items.length]);
  const both = [{ id: 'u2', mine: mugAt(0) }, { id: 'u1', mine: mugAt(3) }];
  assert.ok(officeMyDeskView(props, 'below', null) && officeMyDeskView(props, 'above', null), 'both chairs face the desk');
  assert.deepEqual(of(both), [['u1', 1]]);
  assert.deepEqual(of(both, [props[0], props[2], props[1]]), [['u2', 1]], 'the other order, the other person');
  assert.deepEqual(of(both, props, 'd'), [], 'and nobody\'s when it is mine');
  // the first has put nothing on it yet: still theirs (the desk does not change hands when somebody puts down a mug)
  assert.deepEqual(of([both[0], { id: 'u1', mine: null }]), [['u1', 0]]);
});

test('each desk is drawn with the monitors its own person chose; the layout is left as it is', () => {
  const props = [desk('d1', 2, 2), ownedBy('c1', 2, 3, 'u1'), desk('d2', 6, 2, 0, { look: { screens: 2 } }), ownedBy('c2', 6, 3, 'u2'), desk('d3', 10, 2), ownedBy('c3', 10, 3, 'u3')];
  const at = (screens: Record<string, number | null>) => officeOtherDeskViews({
    people: Object.entries(screens).map(([id, count]) => ({ id, mine: count === null ? mugAt(0) : { items: [], look: { screens: count } } })), props, taken: null, grid: null,
  });
  const views = at({ u1: 3, u2: 0, u3: null }), shown = officePropsWithDesks(props, views);
  assert.deepEqual(shown.filter((prop) => prop.kind === 'desk').map((prop) => prop.look?.screens), [3, 0, undefined]);
  assert.equal(shown[4], props[4], 'a desk nobody changed is the very same one');
  assert.deepEqual(props.map((prop) => prop.look?.screens), [undefined, undefined, 2, undefined, undefined, undefined]);
  // nothing chosen, or chosen as the layout has it: the list itself comes back
  assert.equal(officePropsWithDesks(props, at({ u1: null, u2: 2 })), props);
  assert.equal(officePropsWithDesks(props, []), props);
  // the furniture is to be built again only when a look laid over it changed
  assert.equal(officeDeskLooksSame(views, at({ u1: 3, u2: 0, u3: null })), true);
  assert.equal(officeDeskLooksSame(at({ u1: null, u2: null }), at({ u2: null })), true, 'somebody without a look of their own left');
  assert.equal(officeDeskLooksSame(views, at({ u1: 2, u2: 0 })), false);
  assert.equal(officeDeskLooksSame(views, at({ u1: 3 })), false, 'u2 left: the desk goes back to the layout\'s two monitors');
  assert.equal(officeDeskLooksSame(at({ u1: 3 }), views), false);
});

test('what is standing is looked at again only when one of the four it came from changed; a desk received twice is the same desk', () => {
  const from = { people: [{ id: 'u1', mine: null }], props: [desk('d', 4, 4)], taken: null, grid: null };
  assert.equal(officeOtherDesksFromSame(from, { ...from }), true);
  for (const other of [{ people: [...from.people] }, { props: [...from.props] }, { taken: 'd' }, { grid: buildOfficeGrid(DEFAULT_OFFICE_LAYOUT) }]) assert.equal(officeOtherDesksFromSame(from, { ...from, ...other }), false);
  assert.equal(officeOtherDesksFromSame(null, from), false);
  const full = () => ({ items: [{ kind: 'mug', x: 1, z: 2 }, { kind: 'drawn-1', x: 3, z: 4 }], look: { screens: 2, size: 1 }, arts: [{ id: 'drawn-1', data: 'AAAA' }] });
  assert.equal(officePersonDeskSame(full(), full()), true);
  assert.equal(officePersonDeskSame(full(), { ...full(), look: { size: 1, screens: 2 } }), true, 'the order the options are written in says nothing');
  assert.equal(officePersonDeskSame({ items: [] }, { items: [], look: {}, arts: [] }), true);
  const others = [
    { items: full().items.slice(0, 1) }, { items: [{ kind: 'pot', x: 1, z: 2 }, full().items[1]] }, { items: [{ kind: 'mug', x: 2, z: 2 }, full().items[1]] }, { items: [{ kind: 'mug', x: 1, z: 1 }, full().items[1]] },
    { look: { screens: 3, size: 1 } }, { look: { screens: 2 } }, { look: { screens: 2, other: 1 } }, { look: undefined }, { arts: [] }, { arts: [{ id: 'drawn-1', data: 'AAAB' }] }, { arts: [{ id: 'drawn-2', data: 'AAAA' }] },
  ];
  for (const other of others) {
    assert.equal(officePersonDeskSame(full(), { ...full(), ...other }), false, JSON.stringify(other));
    assert.equal(officePersonDeskSame({ ...full(), ...other }, full()), false, JSON.stringify(other));
  }
  assert.deepEqual([officePersonDeskSame(null, null), officePersonDeskSame(null, full()), officePersonDeskSame(full(), null)], [true, false, false]);
});

// ─── My desk again: its store, its panel, its files ───

test('the store of my desk takes no permission: it changes for anyone, and saves once a change is done', () => {
  const kept: OfficeMyDesk[] = [];
  let told = 0;
  const store = new OfficeDeskStore({ onCommit: (mine) => kept.push(mine) });
  store.subscribe(() => { told += 1; });
  assert.deepEqual(store.getState(), { items: [] });
  assert.equal(store.add('mug', 1), 0);
  assert.equal(store.add('pot', 1), 1);
  assert.deepEqual([kept.length, told], [2, 2]);
  assert.equal(store.add('hammock', 1), -1);
  assert.deepEqual([kept.length, told], [2, 2], 'a refusal changes nothing');
  // dragging: the screen follows every step, the file is written when the hand lets go
  const start = store.getState().items[0];
  store.move(0, start.x + 2, start.z - 1, 1, false);
  store.move(0, start.x + 4, start.z - 1, 1, false);
  assert.deepEqual([kept.length, told], [2, 4]);
  store.commit();
  assert.equal(kept.length, 3);
  assert.equal(kept[2], store.getState());
  store.commit();
  assert.equal(kept.length, 3, 'nothing new: nothing written');
  store.move(0, start.x + 4, start.z - 1, 1);
  assert.deepEqual([kept.length, told], [3, 4], 'a move to where it is: nothing at all');
  store.nudge(1, -1, 0, 1);
  assert.deepEqual([kept.length, told], [4, 5]);
  store.setScreens(desk('d', 0, 0), 3);
  assert.deepEqual(store.getState().look, { screens: 3 });
  store.setScreens(desk('d', 0, 0), 1);
  assert.equal(store.getState().look, undefined);
  store.add('drawn-1', 1); store.add('drawn-1', 1);
  assert.equal(store.dropKind('drawn-1'), 2);
  assert.equal(store.dropKind('drawn-1'), 0);
  store.remove(0);
  assert.deepEqual(store.getState().items.map((item) => item.kind), ['pot']);
  // ten at most
  const full = new OfficeDeskStore({ initial: { items: Array.from({ length: OFFICE_MY_DESK_MAX_ITEMS }, () => ({ kind: 'mug', x: 0, z: 0 })) } });
  assert.equal(full.add('mug', 0), -1);
  // without a place to save (the file could not be read today) it still changes on the screen
  const loose = new OfficeDeskStore({ initial: { items: [{ kind: 'mug', x: 0, z: 0 }] } });
  loose.remove(0);
  assert.deepEqual(loose.getState(), { items: [] });
});

test('opening my desk is not decorating: the button, the panel and the store are there for an account that may not decorate', () => {
  const view = text('../src/features/office/OfficeView.tsx'), stage = text('../src/features/office/render/OfficeStage.ts');
  const panel = text('../src/features/office/ui/OfficeMyDeskPanel.tsx'), store = text('../src/features/office/domain/officeDeskStore.ts');
  // the button: under the same condition as 'my character' — canEdit is not in it
  assert.match(view, /\{art && store && desk && problem === 'none' && !editing && \(\r?\n\s*<button type="button" className="office-mydesk-toggle" aria-pressed=\{deskOpen\}/);
  assert.equal((view.match(/className="office-mydesk-toggle"/g) ?? []).length, 1);
  // the panel: shown when it is open, to whoever opened it; canEdit reaches it only as the wording of one hint
  assert.match(view, /const deskOpen = open\?\.type === 'mydesk' && !editing && !!store && !!art && !!desk && problem === 'none';/);
  assert.match(view, /\{deskOpen && store && art && desk && \(\r?\n\s*<OfficeMyDeskPanel deco=\{store\} desk=\{desk\} art=\{art\} note=\{note\} artNote=\{artNote\} canDecorate=\{canEdit\} shared=\{shared\} onDrawing=\{holdDesk\} onClose=\{closeMyDesk\}\r?\n\s*spotLine=\{spot\.deskLine\} things=\{things\.on \? things\.onDesk\(userId\) : undefined\} onGrab=\{things\.grab\} onCallBack=\{things\.callBack\} \/>/);
  assert.equal((panel.match(/canDecorate/g) ?? []).length, 4, 'named in the props, taken, and read twice — for the two hints');
  assert.doesNotMatch(panel, /canEdit|canEditOffice|featureFlag|setOn\(/);
  // the store is made without that value, and has no place for it
  // (made where the office is opened: the owner's saves into the layout file, a guest's goes to the shared office)
  const opening = text('../src/features/office/officeOpening.ts');
  assert.match(opening, /new OfficeDeskStore\(\{ initial: mine\.myDesk, onCommit: \(\) => commit\('layout'\) \}\)/);
  assert.match(opening, /new OfficeDeskStore\(\{ initial: givenDesk, onCommit: \(\) => \{ if \(!disposed\) sync\?\.deskChanged\(\); \} \}\)/);
  assert.doesNotMatch(opening, /new OfficeDeskStore\([^\n]*canEdit/);
  assert.doesNotMatch(store.replace(/\/\*[\s\S]*?\*\//g, ''), /canEdit|featureFlag/);
  // the stage opens it for whoever asks: not while decorating, not while something else is open — and no permission in it
  assert.match(stage, /myDesk\(\): boolean \{\r?\n\s*if \(this\.disposed \|\| this\.lost \|\| this\.open \|\| this\.deco\.getState\(\)\.edit\.on\) return false;/);
  assert.doesNotMatch(stage, /canEdit/);
  // while it is open the stage takes neither keys nor presses (the panel stands beside the stage, which stays in view)
  assert.match(stage, /if \(this\.open === 'mydesk'\) return;/);
  const seated = { holding: null, seated: true, seatIsMine: true, facing: 'U', board: 'whiteboard-1', vent: null, person: null, nearMySeat: true } as const;
  assert.deepEqual(officeFAction({ ...seated, open: null }), { type: 'desk' });
  assert.equal(officeFAction({ ...seated, open: 'mydesk' }), null, 'F does nothing while the panel is open: its button and Esc close it');
  assert.match(panel, /data-office-keys=""/);
  assert.equal((panel.match(/data-office-keys=""/g) ?? []).length, 3, 'on each of the panel\'s three faces');
  // and it works: a deco store that will not open for this account, a desk store that does what it is asked
  const outsider = { id: 'a2a5b1c0-0000-4000-8000-000000000001', name: '다른 팀원' };
  assert.equal(canEditOffice(outsider as never, false), false);
  const deco = new OfficeDecoStore({ initial: { layout: DEFAULT_OFFICE_LAYOUT, mySeat: DEFAULT_OFFICE_MY_SEAT }, canEdit: canEditOffice(outsider as never, false) });
  deco.setOn(true);
  assert.equal(deco.getState().edit.on, false);
  const mine = new OfficeDeskStore();
  const { layout, mySeat } = deco.getState().deco;
  const before = officeMyDeskView(layout.props, mySeat, mine.getState(), deco.getGrid());
  assert.ok(before, 'the seat every account starts with has a desk');
  assert.equal(mine.add('mug', before.screens), 0);
  mine.setScreens(before.desk, 2);
  const after = officeMyDeskView(layout.props, mySeat, mine.getState(), deco.getGrid());
  assert.deepEqual([after?.items.length, after?.screens], [1, 2]);
  assert.equal(deco.getState().deco.layout, DEFAULT_OFFICE_LAYOUT, 'and the layout is not touched by it');
  // seated at my seat, the line under the stage says the desk can be pressed — only when there is one
  assert.equal(officeFPrompt({ type: 'desk' }), 'F 내 자리 화면 열기 · 움직이면 일어납니다');
  assert.equal(officeFPrompt({ type: 'desk' }, { myDesk: true }), 'F 내 자리 화면 열기 · 책상을 누르면 책상 꾸미기 · 움직이면 일어납니다');
  assert.equal(officeFPrompt({ type: 'desk' }, { myDesk: true, left: true }), 'F 내 자리 화면 열기 · 책상을 누르면 온 것 보기 · 움직이면 일어납니다', '낙서나 쪽지가 걸려 있으면 누를 때 열리는 것이 다르다');
});

test('leaving the panel never saves: a drag is saved when the hand lets go or the panel is closed by a press — not when the panel goes away', () => {
  // AGENTS.md: no saving of the layout file on leaving a screen — at an account change the old account's layout could land in the new one's file.
  const panel = text('../src/features/office/ui/OfficeMyDeskPanel.tsx').replace(/\r\n/g, '\n'), view = text('../src/features/office/OfficeView.tsx');
  assert.doesNotMatch(panel, /=> \(\) => desk\.commit\(\)/, 'no effect whose cleanup saves');
  assert.doesNotMatch(panel, /return \(\) => \{?[^}\n]*commit\(/);
  assert.equal((panel.match(/desk\.commit\(\)/g) ?? []).length, 4, 'on letting go of the mouse, on letting go of an arrow key that was held (tests/officePolishVerify.test.ts), on closing by the button or Esc, and on the press that takes a thing out (들고 나가기 — the panel closes by it)');
  assert.match(panel, /const close = useCallback\(\(\) => \{\n\s*drag\.current = null;\n\s*desk\.commit\(\);\n\s*onClose\(\);\n\s*\}, \[desk, onClose\]\);/);
  // (the head row — name and 닫기 — is the kit's, the same for 내 책상 · 시점 · 내 캐릭터; Esc goes the same way)
  assert.match(panel, /const head = <DecoHead id="office-mydesk-title" title="내 책상" onClose=\{close\} \/>;/);
  assert.match(panel, /useOfficePanelEsc\(close, !!drawing\);/);
  assert.match(text('../src/features/office/ui/OfficeDecoKit.tsx'), /\{onClose && <button type="button" className="office-deco-btn" onClick=\{onClose\}>닫기<\/button>\}/);
  assert.match(panel, /onPointerUp=\{onItemUp\} onPointerCancel=\{onItemUp\} onLostPointerCapture=\{onItemUp\}/, 'a drag that is taken away is saved as far as it went');
  // the screen (OfficeView) saves the desk from a press only — the presses that take the panel down (the next test) — and never on
  // its own: the whole file has one call of commit, in one function, and that function is reached from the lines of a press and from
  // nowhere else (an effect, a cleanup or a timer that called it would be a line that is neither of the two kinds below)
  const bare = view.replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.deepEqual(bare.match(/[\w.?]*\bcommit\(/g), ['desk?.commit('], 'one call of commit in the whole screen');
  const reach = bare.split('\n').filter((line) => /keepMyDesk|closeMyDesk/.test(line));
  const made = reach.filter((line) => /^\s*const (keepMyDesk|closeMyDesk) = useCallback\(/.test(line));
  // (v1.169.0: '새 창으로' 단추도 사무실을 이 창에서 내리므로 먼저 저장한다 — 그 단추는 event 를 쓰지 않는다)
  // (꾸미기 단추의 일은 toggleDeco 하나다: 그 단추와, 꾸미기 패널의 '꾸미기를 끝내고 테라스 시간·날씨 조절' 단추(finishDecoForWeather)만 부른다 — deco-01-view)
  const pressed = reach.filter((line) => !made.includes(line) && /<button type="button" [^\n]*onClick=\{\(event\) => \{ (keepMyDesk\(\);|if \(deskOpen\) \{ pressed\(event\); closeMyDesk\(\); \}) |<button type="button" [^\n]*onClick=\{\(\) => \{ keepMyDesk\(\); openOfficeWindow\(\); \}\}|<OfficeMyDeskPanel [^\n]*onClose=\{closeMyDesk\}|^\s*const toggleDeco = \(\) => \{ keepMyDesk\(\); store\?\.setOn\(!editing\); \};$/.test(line));
  assert.deepEqual(bare.split('\n').filter((line) => /\btoggleDeco\b/.test(line)).map((line) => line.trim()), [
    'const toggleDeco = () => { keepMyDesk(); store?.setOn(!editing); };',
    'if (editing) { pressed({ detail: 1 }); toggleDeco(); }',
    '<button type="button" className="office-deco-toggle" aria-pressed={editing} onClick={(event) => { pressed(event); toggleDeco(); }}>',
  ]);
  assert.deepEqual(bare.match(/\bfinishDecoForWeather\b[^\n]*/g)?.map((line) => line.replace(/ =.*/, '').replace(/\}.*/, '}')), ['finishDecoForWeather', 'finishDecoForWeather}']);
  assert.match(bare, /<OfficeDecoPanel [^\n]*onWeather=\{finishDecoForWeather\}/);
  // (and the opener of 채팅, which the chat button alone calls: its first line, and its list of what it uses)
  const chat = /const setChatWanted = useCallback\(\(next: boolean, byKeyboard: boolean\) => \{\n\s*keepMyDesk\(\);\n[^]*?\}, \[keepMyDesk, closeSide\]\);/.exec(bare)?.[0] ?? '';
  assert.equal(chat.split('keepMyDesk').length - 1, 2);
  // (and the opener of one desk's window — 낙서 · 쪽지 · 물건 — which a press on a desk or F reaches: the same two lines)
  const spot = /const openSpot = useCallback\(\(person: string\) => \{\n\s*keepMyDesk\(\);\n[^]*?\}, \[keepMyDesk\]\);/.exec(bare)?.[0] ?? '';
  assert.equal(spot.split('keepMyDesk').length - 1, 2);
  // (v1.170.0: 게임방 대기실을 펼 때(foldClub — 판이 시작되거나 대기실 단추를 누를 때) 사무실에서 연 창 · 꾸미기를 닫으므로 먼저 저장한다. 계정이 바뀌는 길이 아니다)
  const club = reach.filter((line) => /^\s*if \((open|editing)\) \{ keepMyDesk\(\); (setOpen\(null\)|store\?\.setOn\(false\)); \}$/.test(line) || /^\s*\}, \[focusStage, open, editing, keepMyDesk, store\]\);$/.test(line));
  // (v1.186.0: the opener of the cat's notebook — its button above the stage and its name over the cat — in one line)
  const cat = reach.filter((line) => line.trim() === "const openCat = useCallback(() => { keepMyDesk(); setSide(null); setOpen({ type: 'cat', from: null }); }, [keepMyDesk]);");
  assert.deepEqual([made.length, pressed.length, club.length, cat.length, reach.length], [2, 8, 3, 1, 18], 'two functions, six buttons (including 새 창으로 and 옵션), the 꾸미기 switch (toggleDeco), the panel\'s own 닫기 · Esc, 채팅, one desk\'s window, the unfolding game-room lobby, and the cat\'s notebook — nothing else reaches the save');
  for (const effect of bare.match(/useEffect\(\(\) => \{[\s\S]*?\n {2}\}, \[[^\]]*\]\);/g) ?? []) assert.doesNotMatch(effect, /commit\(|keepMyDesk|closeMyDesk/, 'no effect saves the desk');
  assert.ok((bare.match(/useEffect\(\(\) => \{[\s\S]*?\n {2}\}, \[[^\]]*\]\);/g) ?? []).length >= 8, 'and the effects were looked at');
  // what that leaves: a drag not yet let go when the screen changes by itself is on the screen but not in the file — the store says so
  const kept: OfficeMyDesk[] = [];
  const store = new OfficeDeskStore({ initial: { items: [{ kind: 'mug', x: 0, z: 0 }] }, onCommit: (mine) => kept.push(mine) });
  store.move(0, 5, 2, 0, false);
  assert.deepEqual([store.getState().items[0], kept.length], [{ kind: 'mug', x: 5, z: 2 }, 0]);
  store.commit();
  assert.deepEqual(kept, [{ items: [{ kind: 'mug', x: 5, z: 2 }] }]);
});

test('a press that takes my desk panel down saves first: an arrow key still held when a button above the stage is pressed loses nothing', () => {
  // What happened (found before 1.157.0 went out): an arrow key held on a thing of my desk moves it on the screen at every repeat and
  // the file is written when the key is let go — in the panel. With the key still down, a press on 내 책상 · 시점 · 내 캐릭터 · 꾸미기 above
  // the stage took the panel away before the key came up: the release never reached it, and the last steps were on the screen only.
  const kept: OfficeMyDesk[] = [];
  const store = new OfficeDeskStore({ initial: { items: [{ kind: 'mug', x: 0, z: 0 }] }, onCommit: (mine) => kept.push(mine) });
  store.nudge(0, 1, 0, 0);
  for (let step = 0; step < 6; step++) store.nudge(0, 1, 0, 0, false);
  assert.deepEqual([store.getState().items[0], kept], [{ kind: 'mug', x: 7, z: 0 }, [{ items: [{ kind: 'mug', x: 1, z: 0 }] }]], 'the file is six steps behind the screen');
  // every press that takes the panel down begins with the one line that saves — the same thing letting the key go does
  const view = text('../src/features/office/OfficeView.tsx').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const keep = /const keepMyDesk = useCallback\(\(\) => \{ ([^\n]*?) \}, \[desk\]\);/.exec(view)?.[1];
  assert.equal(keep, 'desk?.commit();');
  // (the body of that function, run on this store: what the press does)
  const press = new Function('desk', keep!) as (desk: OfficeDeskStore | null) => void;
  press(store);
  assert.deepEqual([kept.length, kept[1]], [2, { items: [{ kind: 'mug', x: 7, z: 0 }] }], 'the press wrote where the thing ended');
  press(store);
  assert.equal(kept.length, 2, 'nothing unsaved: nothing written — the panel\'s own 닫기 and Esc saved already, so they write once');
  assert.doesNotThrow(() => press(null), 'before the desk is read there is nothing to save');
  // 내 책상 (its own button closes it), and the three that open something else — 꾸미기 hides the panel by `editing`, 시점 and 내 캐릭터
  // by the effect that lets one panel stand at a time. In each the save is the first thing the press does.
  assert.match(view, /const closeMyDesk = useCallback\(\(\) => \{ keepMyDesk\(\); setOpen\(/);
  assert.match(view, /className="office-mydesk-toggle" aria-pressed=\{deskOpen\} onClick=\{\(event\) => \{ if \(deskOpen\) \{ pressed\(event\); closeMyDesk\(\); \} else \{ stageRef\.current\?\.myDesk\(\); pressed\(event\); \} \}\}>/);
  assert.match(view, /className="office-view-toggle" aria-pressed=\{viewOpen\} onClick=\{\(event\) => \{ keepMyDesk\(\); /);
  assert.match(view, /className="office-char-toggle" aria-pressed=\{charOpen\} onClick=\{\(event\) => \{ keepMyDesk\(\); /);
  assert.match(view, /className="office-together-toggle" aria-pressed=\{togetherOpen\} onClick=\{\(event\) => \{ keepMyDesk\(\); /);
  assert.match(view, /office-options-toggle"[^\n]*onClick=\{\(event\) => \{ keepMyDesk\(\); pressed\(event\); setSide\('options'\);/);
  // (꾸미기를 켜고 끄는 일은 함수 하나 — 꾸미기 패널의 '꾸미기를 끝내고 테라스 시간·날씨 조절'도 같은 함수를 부른다: deco-01-view)
  assert.match(view, /const toggleDeco = \(\) => \{ keepMyDesk\(\); store\?\.setOn\(!editing\); \};/);
  assert.match(view, /className="office-deco-toggle" aria-pressed=\{editing\} onClick=\{\(event\) => \{ pressed\(event\); toggleDeco\(\); \}\}>/);
  // 새 창으로(v1.169.0): 사무실이 이 창에서 내려가니 그 누름도 저장부터 한다
  assert.match(view, /onClick=\{\(\) => \{ keepMyDesk\(\); openOfficeWindow\(\); \}\}/);
  assert.equal((view.match(/keepMyDesk\(\);/g) ?? []).length, 12, 'the six above, 새 창으로, the opener of 채팅, the opener of one desk\'s window, the two lines of the unfolding game-room lobby (v1.170.0), and the opener of the cat\'s notebook (v1.186.0)');
  // the ways the panel goes down that are not a press of the office's own stay as they were — nothing is saved there (the test above):
  // the effect that closes it when another panel opens, and the one that empties the screen when the account changes
  assert.match(view, /if \(editing \|\| side\) setOpen\(\(before\) => \(before\?\.type === 'mydesk' \? null : before\)\);/);
  assert.match(view, /setDesk\(null\);/);
  // and the stage does not take it down: while it is open the stage takes no key and no press, and F has nothing to do
  const stage = text('../src/features/office/render/OfficeStage.ts');
  assert.match(stage, /if \(this\.open === 'mydesk'\) return;/);
  assert.equal(officeFAction({ holding: null, seated: false, seatIsMine: false, facing: 'U', board: null, vent: null, person: null, nearMySeat: false, open: 'mydesk' }), null);
});

test('the layout file: `myDesk` beside `mySeat`, written only when there is something, read leniently, and an old file comes out as it went in', () => {
  const base = { version: 1, layout: DEFAULT_OFFICE_LAYOUT, mySeat: DEFAULT_OFFICE_MY_SEAT };
  // read leniently: a wrong thing drops only itself
  assert.equal(parseOfficeMyDesk(undefined), undefined);
  for (const wrong of [null, 3, 'mug', [], { items: 'mug' }, { items: [] }, { look: { screens: -1 } }, { look: { screens: 1.5 } }, { items: [], look: {} }]) assert.equal(parseOfficeMyDesk(wrong), undefined, JSON.stringify(wrong));
  // (a number of monitors this version's desk does not offer is kept like any piece's option — it is only not drawn: a later desk may offer it)
  assert.deepEqual(parseOfficeMyDesk({ look: { screens: 9 } }), { items: [], look: { screens: 9 } });
  assert.deepEqual(parseOfficeMyDesk({ items: [{ kind: 'mug', x: 1, z: -2, extra: true }], extra: 1 }), { items: [{ kind: 'mug', x: 1, z: -2 }] });
  assert.deepEqual(parseOfficeMyDesk({
    items: [
      { kind: 'mug', x: 1.5, z: 0 }, { kind: 'Mug', x: 0, z: 0 }, { kind: 'mug', x: OFFICE_MY_DESK_REACH + 1, z: 0 }, { kind: 'mug', x: 0 }, null, 'mug',
      { kind: 'kind-of-a-later-version', x: -OFFICE_MY_DESK_REACH, z: OFFICE_MY_DESK_REACH }, { kind: 'drawn-12', x: -0, z: 0 }, { kind: 'x'.repeat(25), x: 0, z: 0 },
    ],
    look: { screens: 0 },
  }), { items: [{ kind: 'kind-of-a-later-version', x: -OFFICE_MY_DESK_REACH, z: OFFICE_MY_DESK_REACH }, { kind: 'drawn-12', x: 0, z: 0 }], look: { screens: 0 } }, 'a kind this version does not know is kept: a later one may');
  assert.ok(Object.is(parseOfficeMyDesk({ items: [{ kind: 'mug', x: -0, z: -0 }] })?.items[0].x, 0));
  assert.deepEqual(parseOfficeMyDesk({ items: [], look: { screens: 2 } }), { items: [], look: { screens: 2 } });
  assert.equal(parseOfficeMyDesk({ items: Array.from({ length: 30 }, (_, n) => ({ kind: 'mug', x: n, z: 0 })) })?.items.length, OFFICE_MY_DESK_MAX_ITEMS, 'ten from the front');
  // in the file
  const mine = { items: [{ kind: 'mug', x: 3, z: 5 }, { kind: 'drawn-1', x: -4, z: 2 }], look: { screens: 2 } };
  const saved = parseOfficeSavedLayout({ ...base, myDesk: mine });
  assert.deepEqual(saved?.myDesk, mine);
  assert.deepEqual(Object.keys(saved ?? {}), ['version', 'layout', 'mySeat', 'myDesk']);
  assert.deepEqual(parseOfficeSavedLayout(JSON.parse(JSON.stringify(saved))), saved, 'read again: the same');
  const broken = parseOfficeSavedLayout({ ...base, myDesk: { items: [{ kind: 3 }], look: 'two' } });
  assert.ok(broken, 'a wrong `myDesk` does not cost the layout');
  assert.deepEqual(Object.keys(broken), ['version', 'layout', 'mySeat']);
  assert.deepEqual(broken.layout, parseOfficeSavedLayout(base)?.layout);
  // an old file, read and saved by this version, is byte for byte what it was — no `myDesk` appears
  for (const name of ['./fixtures/office/layout-desks-2026-12-11.json', './fixtures/office/layout-split-rooms-2026-12.json']) {
    const file = text(name), read = parseOfficeSavedLayout(JSON.parse(file));
    assert.ok(read);
    assert.equal('myDesk' in read, false);
    assert.equal(JSON.stringify(read), JSON.stringify(JSON.parse(file)), name);
    const loaded = { deco: { layout: read.layout, mySeat: read.mySeat } };
    assert.equal(JSON.stringify(officeDecoToSaved(loaded.deco, emptyOfficeMyDesk())), JSON.stringify(read), `${name}: through the screen with an untouched desk`);
    assert.equal(JSON.stringify(officeDecoToSaved(loaded.deco)), JSON.stringify(read));
  }
  assert.equal(JSON.stringify(parseOfficeSavedLayout(JSON.parse(text('./fixtures/office/layout-desks-2026-12-11.json')))), text('./fixtures/office/layout-desks-2026-12-11.json').trim(), 'the December 11 file, to the letter');
});

test('through the screen, main\'s check and the preview\'s mirror: what I did to my desk is loaded, saved with the layout, and kept', async () => {
  const mine: OfficeMyDesk = { items: [{ kind: 'pot', x: -10, z: 4 }], look: { screens: 0 } };
  let file: unknown = { version: 1, layout: DEFAULT_OFFICE_LAYOUT, mySeat: DEFAULT_OFFICE_MY_SEAT, myDesk: mine };
  const bridge = { officeLayoutGet: async () => file, officeLayoutPut: async (value: unknown) => { file = JSON.parse(JSON.stringify(parseOfficeSavedLayout(value))); } };
  const loaded = await loadOfficeDeco(bridge);
  assert.deepEqual(loaded.myDesk, mine);
  assert.equal(loaded.writable, true);
  // a drawing file that could not be read today turns saving off — what is on my desk is still shown
  const held = officeDecoWithArt(
    { ...loaded, deco: { ...loaded.deco, layout: { ...loaded.deco.layout, props: [...loaded.deco.layout.props, { id: 'p-900', kind: 'art-s11-1', x: 1, z: 1, rot: 0 }] } } },
    { library: emptyOfficeArtLibrary(), known: false },
  );
  assert.equal(held.writable, false);
  assert.deepEqual(held.myDesk, mine);
  assert.deepEqual(officeDecoWithArt(loaded, { library: emptyOfficeArtLibrary(), known: true }).myDesk, mine);
  // saved together: the layout as it is and the desk as it is
  const next: OfficeMyDesk = { items: [...mine.items, { kind: 'mug', x: 2, z: 6 }] };
  await saveOfficeDeco(bridge, loaded.deco, next);
  assert.deepEqual((file as { myDesk?: unknown }).myDesk, next);
  assert.deepEqual((await loadOfficeDeco(bridge)).myDesk, next);
  // an emptied desk leaves no field behind; a save that forgets the desk would too (the screen always passes it)
  await saveOfficeDeco(bridge, loaded.deco, { items: [] });
  assert.equal('myDesk' in (file as object), false);
  assert.equal('myDesk' in await loadOfficeDeco(bridge), false);
  // the preview keeps the same fields (src/mocks/officePreviewStore.ts)
  const memory = new Map<string, string>();
  const storage = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value); }, removeItem: (key: string) => { memory.delete(key); } };
  writePreviewOfficeLayout(storage as never, '1', officeDecoToSaved(loaded.deco, next));
  assert.deepEqual(readPreviewOfficeLayout(storage as never, '1')?.myDesk, next);
  const art = parseOfficeSavedArt({ version: 1, avatar: null, arts: [], colors: [], deskArts: [{ id: 'drawn-1', data: officeBytesToBase64(new Uint8Array(OFFICE_DESK_ART_SIZE * OFFICE_DESK_ART_SIZE * 4)) }] });
  assert.ok(art);
  writePreviewOfficeArt(storage as never, '1', art);
  assert.deepEqual(readPreviewOfficeArt(storage as never, '1')?.deskArts, art.deskArts);
});

test('the drawing file: `deskArts` beside `arts` — 16 by 16, named drawn-N, twelve at most, and a wrong one drops only itself', () => {
  const blank = officeBytesToBase64(new Uint8Array(OFFICE_DESK_ART_SIZE * OFFICE_DESK_ART_SIZE * 4));
  assert.equal(OFFICE_DESK_ART_SIZE, 16);
  assert.deepEqual([officeDeskArtId(1), officeDeskArtId(9999), officeDeskArtId(0), officeDeskArtId(10000), officeDeskArtId(1.5)], ['drawn-1', 'drawn-9999', null, null, null]);
  assert.deepEqual(['drawn-1', 'drawn-9999', 'drawn-0', 'drawn-01', 'drawn-10000', 'art-s11-1', 'drawn-1 ', 7].map(officeDeskArtNumber), [1, 9999, null, null, null, null, null, null]);
  assert.equal(parseOfficeDeskArts(undefined), undefined);
  for (const wrong of [null, {}, 'drawn-1', [], [{ id: 'drawn-1' }], [{ id: 'art-s11-1', data: blank }], [{ id: 'drawn-1', data: blank.slice(4) }], [{ id: 'drawn-1', data: 3 }]]) assert.equal(parseOfficeDeskArts(wrong), undefined, JSON.stringify(wrong).slice(0, 40));
  assert.deepEqual(parseOfficeDeskArts([{ id: 'drawn-2', data: blank, extra: 1 }, { id: 'drawn-2', data: blank }, null, { id: 'drawn-5', data: blank }]), [{ id: 'drawn-2', data: blank }, { id: 'drawn-5', data: blank }], 'the second of a name is dropped');
  assert.equal(parseOfficeDeskArts(Array.from({ length: 20 }, (_, n) => ({ id: `drawn-${n + 1}`, data: blank })))?.length, OFFICE_MAX_DESK_ARTS);
  // in the file: after `gas`, and not there at all when there is none
  const base = { version: 1, avatar: null, arts: [], colors: ['#7a70d8'] };
  assert.deepEqual(Object.keys(parseOfficeSavedArt(base) ?? {}), ['version', 'avatar', 'arts', 'colors']);
  assert.deepEqual(Object.keys(parseOfficeSavedArt({ ...base, deskArts: [{ id: 'drawn-1', data: blank }], gas: '#9bbf4a' }) ?? {}), ['version', 'avatar', 'arts', 'colors', 'gas', 'deskArts']);
  assert.deepEqual(Object.keys(parseOfficeSavedArt({ ...base, deskArts: [{ id: 'drawn-1', data: blank }] }) ?? {}), ['version', 'avatar', 'arts', 'colors', 'deskArts']);
  const broken = parseOfficeSavedArt({ ...base, deskArts: [{ id: 'mini-1', data: '' }] });
  assert.deepEqual(broken, parseOfficeSavedArt(base), 'a wrong `deskArts` does not cost the drawings');
  // never in `arts`: a name of a new shape there makes every released version refuse the whole file
  assert.equal(parseOfficeSavedArt({ ...base, arts: [{ id: 'drawn-1', data: blank }] }), null);
});

test('the things I draw for my desk: made, drawn, deleted — told to whoever watches, saved each time, kept apart from the furniture drawings', () => {
  const saved: OfficeArtLibrary[] = [], changes: OfficeArtChange[] = [];
  const store = new OfficeArtStore({ initial: emptyOfficeArtLibrary(), onCommit: (library) => saved.push(library) });
  store.watch((change) => changes.push(change));
  assert.deepEqual(store.getState().deskArts, []);
  assert.equal('deskArts' in store.library(), false, 'nothing drawn: no field');
  const one = store.createDeskArt();
  assert.ok(one);
  assert.deepEqual([one.id, one.pixels.w, one.pixels.h], ['drawn-1', 64, 64]);
  assert.deepEqual(changes, [{ type: 'deskArt', id: 'drawn-1' }]);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].deskArts?.length, 1);
  assert.equal(store.getState().arts.length, 0, 'not a furniture drawing');
  // drawing: the editor paints into the same picture and tells the store — each dot shown, each stroke saved
  const doc = store.deskArtDoc('drawn-1');
  assert.ok(doc && doc.layers[doc.cur] === one.pixels);
  fillOfficeRect(one.pixels, '#ff0000', 4, 4, 2, 2);
  const rev = store.getState().rev;
  store.touchDeskArt('drawn-1', false);
  assert.deepEqual([changes.length, saved.length, store.getState().rev], [2, 1, rev + 1]);
  store.touchDeskArt('drawn-1', true);
  assert.deepEqual([changes.length, saved.length], [3, 2]);
  store.touchDeskArt('drawn-9', true);
  assert.deepEqual([changes.length, saved.length], [3, 2], 'a drawing that is not there');
  assert.equal(store.deskArt('drawn-9'), null);
  assert.equal(store.deskArtDoc('drawn-9'), null);
  // through the file and back
  const file = officeArtLibraryToSaved(store.library());
  assert.deepEqual(file.deskArts?.map((item) => item.id), ['drawn-1']);
  const back = officeArtLibraryFromSaved(parseOfficeSavedArt(JSON.parse(JSON.stringify(file)))!);
  assert.deepEqual(Array.from(back.deskArts![0].pixels.data), Array.from(one.pixels.data));
  // numbers are not used twice while the higher one is there; deleting tells and saves
  const two = store.createDeskArt();
  assert.equal(two?.id, 'drawn-2');
  assert.equal(store.removeDeskArt('drawn-1'), true);
  assert.deepEqual(changes.at(-1), { type: 'deskArtRemoved', id: 'drawn-1' });
  assert.equal(store.removeDeskArt('drawn-1'), false);
  assert.equal(store.createDeskArt()?.id, 'drawn-3');
  // twelve at most
  while (store.getState().deskArts.length < OFFICE_MAX_DESK_ARTS) assert.ok(store.createDeskArt());
  assert.equal(store.createDeskArt(), null);
  assert.match(OFFICE_DESK_ART_LIMIT_NOTE, /12개/);
  // a day the file could not be read: nothing new is made (it would not be saved)
  const locked = new OfficeArtStore({ initial: emptyOfficeArtLibrary(), writable: false });
  assert.equal(locked.createDeskArt(), null);
  // more than twelve in a file made by hand: the first twelve
  const many = new OfficeArtStore({ initial: { ...emptyOfficeArtLibrary(), deskArts: Array.from({ length: 15 }, (_, n) => ({ id: `drawn-${n + 1}`, pixels: createOfficePixels(16, 16) })) } });
  assert.equal(many.getState().deskArts.length, OFFICE_MAX_DESK_ARTS);
});

test('the picture of the desk in the panel: taken with the furniture\'s own way of drawing, at a fixed size, with the place of its origin', () => {
  const parts = (screens: number) => (pen: Parameters<Parameters<typeof officeSketchShot>[0]>[0]) => officeSketchParts(pen, [{ kind: 'desk', look: { screens } }]);
  const tall = officeSketchShot(parts(2), { cell: 64 });
  assert.ok(tall);
  assert.equal(tall.cell, 64);
  // the same frame for every number of monitors: the picture does not change size as I choose
  for (const screens of [0, 1, 3]) {
    const shot = officeSketchShot(parts(screens), { cell: 64, frame: tall.frame });
    assert.ok(shot);
    assert.deepEqual([shot.pixels.w, shot.pixels.h, shot.ox, shot.oy], [tall.pixels.w, tall.pixels.h, tall.ox, tall.oy], `${screens} monitors`);
  }
  // the origin: a point of the world is where the picture says it is — the desk's top, 1.92 cells wide, is painted there
  const bare = officeSketchShot(parts(0), { cell: 64, frame: tall.frame })!, top = officeFurniture('desk')!.top!;
  const at = (x: number, z: number) => { const spot = officeSketchSpot(x, top.y, z); return [Math.floor(bare.ox + spot.x * 64), Math.floor(bare.oy + spot.y * 64)] as const; };
  const alpha = (px: number, py: number) => bare.pixels.data[(py * bare.pixels.w + px) * 4 + 3];
  for (const [x, z] of [[0, 0], [-0.9, -0.4], [0.9, 0.4]] as const) { const [px, py] = at(x, z); assert.equal(alpha(px, py), 255, `the top at ${x},${z}`); }
  // …and above a bare desk there is nothing where, in the same frame, a monitor of the two-monitor desk stands
  { const px = Math.floor(bare.ox + 0.45 * 64); assert.deepEqual([alpha(px, 4), tall.pixels.data[(4 * tall.pixels.w + px) * 4 + 3]], [0, 255]); }
  // a drag on the picture read back as a move on the top: across as it is, down the picture is toward the front and longer
  const back = officeSketchSpotBack(0.25, 0.14, 0);
  assert.equal(back.x, 0.25);
  assert.ok(back.z > 0.14);
  const there = officeSketchSpot(0.3, top.y, 0.2), again = officeSketchSpotBack(there.x, there.y, top.y);
  assert.ok(Math.abs(again.x - 0.3) < 1e-9 && Math.abs(again.z - 0.2) < 1e-9);
  // each thing has a picture of its own, drawn with its builder
  for (const kind of OFFICE_DESK_ITEM_KINDS) {
    const build = officeDeskItemBuilder(kind)!;
    const shot = officeSketchShot((pen) => build(officeDeskBrush(pen, { x: 0, z: 0 }, 0, 0, 0)), { cell: 64 });
    assert.ok(shot && shot.pixels.w >= 6 && shot.pixels.h >= 6 && shot.pixels.w <= 40 && shot.pixels.h <= 40, `${kind}: ${shot?.pixels.w}x${shot?.pixels.h}`);
    let dots = 0;
    for (let i = 3; i < shot.pixels.data.length; i += 4) if (shot.pixels.data[i] === 255) dots++;
    assert.ok(dots >= 20, `${kind}: ${dots} dots`);
    assert.ok(shot.ox > 0 && shot.ox < shot.pixels.w && shot.oy > 0 && shot.oy <= shot.pixels.h, `${kind}: stands on its origin`);
  }
  assert.equal(officeSketchShot(() => undefined, { cell: 64 }), null);
});

test('a desk that came from another PC replaces mine on the screen and is not "saved" back', () => {
  const kept: OfficeMyDesk[] = [], store = new OfficeDeskStore({ initial: { items: [{ kind: 'mug', x: 0, z: 0 }] }, onCommit: (mine) => kept.push(mine) });
  let heard = 0;
  store.subscribe(() => { heard += 1; });
  // a drag that was under way ends: letting go saves nothing over what came
  store.move(0, 3, 3, 1, false);
  const came: OfficeMyDesk = { items: [{ kind: 'pot', x: 2, z: 1 }], look: { screens: 0 } };
  heard = 0;
  store.receive(came);
  assert.deepEqual([store.getState(), heard, kept.length], [came, 1, 0]);
  store.commit();
  assert.equal(kept.length, 0);
  // the next thing I do stands on what came
  store.add('mug', 1);
  assert.deepEqual([kept.length, kept[0].items.map((item) => item.kind), kept[0].look], [1, ['pot', 'mug'], { screens: 0 }]);
});
