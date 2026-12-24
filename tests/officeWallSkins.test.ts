import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { BoxGeometry, Material, Mesh, Object3D } from 'three';
import {
  DEFAULT_OFFICE_LAYOUT, OFFICE_WALL_HEIGHT, OFFICE_WALL_ITEM_KINDS, parseOfficeLayout, parseOfficeSavedLayout, parseOfficeWallSkins,
} from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeWallItem, OfficeWallSkin } from '../src/shared/officeLayout.ts';
import { sanitizeOfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { officeDoorLeafPixels, officeGlassAlpha, officeGlassPixels, officeRailPixels, officeVentPixels } from '../src/features/office/domain/officeRoomArt.ts';
import { officeFloorErase, officeRoomsMerge, officeWallAlongAim, officeWallItemAdd, officeWindowReshape } from '../src/features/office/domain/officeRooms.ts';
import {
  OFFICE_RAIL_HEIGHT, OFFICE_WALL_SKIN_REFUSAL, OFFICE_WINDOW_SHAPES, officePruneWallSkins, officeWallItemWith, officeWallLookClear, officeWallSkinPaint,
  officeWallSpanTo,
} from '../src/features/office/domain/officeWallSkins.ts';
import { officeTurnWallSkins } from '../src/features/office/domain/officeTurn.ts';
import { officeWallPlan } from '../src/features/office/domain/officeWalls.ts';
import { OFFICE_CURB_HEIGHT } from '../src/features/office/render/OfficeScene.ts';
import { checkOffice } from './helpers/officeInvariants.ts';
import { createProbeScene, probeOffice, sceneWalls } from './helpers/officeSpaceProbe.ts';

// The walls' materials (plain · clear glass · frosted glass · railing), the leaf of a door and the shape of a window.
// They are pictures: nothing here may change where anybody walks, where gas goes, or what a released version can read.

/** The first room and a second room south of it (x 2–8, z 11–15): the wall between them runs along z = 11. */
const twoRooms = (items: OfficeWallItem[] = [], wallSkins?: OfficeWallSkin[]): OfficeLayout => ({
  ...DEFAULT_OFFICE_LAYOUT,
  props: [],
  rooms: [...DEFAULT_OFFICE_LAYOUT.rooms, { id: 'room-2', name: '방 2', rects: [{ x: 2, z: 11, w: 6, d: 4 }], floor: '#b08b63', wall: '#ece7dc' }],
  wallItems: [...DEFAULT_OFFICE_LAYOUT.wallItems, ...items],
  ...(wallSkins ? { wallSkins } : {}),
});
const DOOR: OfficeWallItem = { id: 'door-1', kind: 'door', side: 'N', line: 11, from: 4, to: 5, y0: 0, y1: 2.2 };
const decoOf = (layout: OfficeLayout): OfficeDeco => ({ layout, mySeat: null });
const hansol = () => JSON.parse(readFileSync(new URL('./fixtures/office/layout-split-rooms-2026-12.json', import.meta.url), 'utf8')) as Record<string, any>;

function open(layout: OfficeLayout) {
  const saved: OfficeDeco[] = [];
  const store = new OfficeDecoStore({ initial: decoOf(layout), canEdit: true, onCommit: (deco) => { saved.push(deco); } });
  store.setOn(true); store.setTool('wall');
  return { store, saved, skins: () => store.getState().deco.layout.wallSkins, said: () => store.getState().edit.message };
}
/** drag along the wall between the two rooms, pointing at the floor just south of it */
const sweep = (store: OfficeDecoStore, from: number, to: number, z = 11.3) => {
  store.pointerMove({ x: from, z }); store.pointerDown({ x: from, z }); store.pointerMove({ x: to, z }); store.pointerUp();
};

test('the file: a wall material is a new optional key — absent it stays absent, and a wrong entry drops only itself', () => {
  // an old file read and written again is the very same text
  const old = hansol(), read = parseOfficeSavedLayout(old);
  assert.ok(read);
  assert.equal('wallSkins' in read.layout, false);
  assert.equal(JSON.stringify(read), JSON.stringify(old));
  assert.equal('wallSkins' in parseOfficeLayout(JSON.parse(JSON.stringify(DEFAULT_OFFICE_LAYOUT)))!, false);
  // defaults are not written; a railing has neither a see-through level nor a blind
  assert.deepEqual(parseOfficeWallSkins([
    { dir: 'h', line: 11, from: 2, to: 4, kind: 'glass', dim: 1, blind: 0 },
    { dir: 'v', line: 0, from: 0, to: 3, kind: 'frost', dim: 3, blind: 2 },
    { dir: 'h', line: 0, from: 0, to: 2, kind: 'rail', dim: 4, blind: 1 },
  ]), [
    { dir: 'h', line: 11, from: 2, to: 4, kind: 'glass' },
    { dir: 'v', line: 0, from: 0, to: 3, kind: 'frost', dim: 3, blind: 2 },
    { dir: 'h', line: 0, from: 0, to: 2, kind: 'rail' },
  ]);
  // one wrong entry is dropped, the others stay; a wrong option is dropped and the entry stays
  assert.deepEqual(parseOfficeWallSkins([
    { dir: 'x', line: 1, from: 0, to: 1, kind: 'glass' }, { dir: 'h', line: 1.5, from: 0, to: 1, kind: 'glass' }, { dir: 'h', line: 1, from: 3, to: 3, kind: 'glass' },
    { dir: 'h', line: 1, from: 0, to: 1, kind: 'brick' }, null, 'glass', { dir: 'h', line: 2, from: 0, to: 1, kind: 'glass', dim: 9, blind: 'down' },
  ]), [{ dir: 'h', line: 2, from: 0, to: 1, kind: 'glass' }]);
  assert.equal(parseOfficeWallSkins([]), undefined);
  assert.equal(parseOfficeWallSkins('glass'), undefined);
  assert.equal(parseOfficeWallSkins([{ kind: 'glass' }]), undefined);
  // a wrong key never refuses the layout
  const bad = parseOfficeLayout({ ...JSON.parse(JSON.stringify(DEFAULT_OFFICE_LAYOUT)), wallSkins: { glass: true } });
  assert.ok(bad);
  assert.equal('wallSkins' in bad, false);
  // the options of a door and a window: only on their own kinds, only known values
  const items = parseOfficeLayout({ ...JSON.parse(JSON.stringify(twoRooms([
    { ...DOOR, leaf: 'glass' },
    { id: 'window-2', kind: 'window', side: 'W', line: 0, from: 2, to: 5, y0: 0.12, y1: 2.88, form: 'full', blind: 2 },
  ]))) })!.wallItems;
  assert.equal(items.find((item) => item.id === 'door-1')!.leaf, 'glass');
  assert.deepEqual([items.find((item) => item.id === 'window-2')!.form, items.find((item) => item.id === 'window-2')!.blind], ['full', 2]);
  const wrong = JSON.parse(JSON.stringify(twoRooms([DOOR])));
  wrong.wallItems.forEach((item: Record<string, unknown>) => { item.leaf = item.kind === 'door' ? 'steel' : 'wood'; item.form = 'full'; item.blind = item.kind === 'window' ? 3 : 1; });
  for (const item of parseOfficeLayout(wrong)!.wallItems) {
    assert.equal('leaf' in item, item.kind === 'terrace', `${item.id}: leaf`);
    assert.equal('form' in item, item.kind === 'window', `${item.id}: form`);
    assert.equal('blind' in item, false, `${item.id}: blind`);
  }
  // no new kind of thing on a wall: released versions refuse a file with a kind they do not know
  assert.deepEqual([...OFFICE_WALL_ITEM_KINDS], ['door', 'terrace', 'window', 'whiteboard', 'notice', 'calendar']);
});

test('painting: only edges where a wall stands, one way of writing it, glass keeps its options from glass to glass', () => {
  const layout = twoRooms([DOOR]), grid = buildOfficeGrid(layout), deco = decoOf(layout);
  // z = 11 carries the wall between the rooms at x 2–8 and the outer (south) wall of the first room elsewhere
  const glass = officeWallSkinPaint(deco, grid, { dir: 'h', line: 11, from: 2, to: 8 }, { kind: 'glass' });
  assert.ok(glass.ok);
  assert.deepEqual([glass.changed, glass.walls, glass.kept], [6, 6, 0]);
  assert.deepEqual(glass.deco.layout.wallSkins, [{ dir: 'h', line: 11, from: 2, to: 8, kind: 'glass' }]);
  assert.equal(glass.deco.layout.wallItems, layout.wallItems, 'what hangs on the wall stays');
  checkOffice(glass.deco);
  // where no wall stands nothing is painted, and a stroke with no wall under it at all is refused
  const inside = officeWallSkinPaint(deco, grid, { dir: 'h', line: 5, from: 0, to: 9 }, { kind: 'glass' });
  assert.deepEqual(inside, { ok: false, reason: OFFICE_WALL_SKIN_REFUSAL.none });
  // options: dim and blind tune glass only; frost keeps them; the same again changes nothing and gives back the same layout
  const tuned = officeWallSkinPaint(glass.deco, grid, { dir: 'h', line: 11, from: 2, to: 5 }, { dim: 3, blind: 1 });
  assert.ok(tuned.ok);
  assert.deepEqual(tuned.deco.layout.wallSkins, [{ dir: 'h', line: 11, from: 2, to: 5, kind: 'glass', dim: 3, blind: 1 }, { dir: 'h', line: 11, from: 5, to: 8, kind: 'glass' }]);
  const frosted = officeWallSkinPaint(tuned.deco, grid, { dir: 'h', line: 11, from: 2, to: 8 }, { kind: 'frost' });
  assert.ok(frosted.ok);
  assert.deepEqual(frosted.deco.layout.wallSkins, [{ dir: 'h', line: 11, from: 2, to: 5, kind: 'frost', dim: 3, blind: 1 }, { dir: 'h', line: 11, from: 5, to: 8, kind: 'frost' }]);
  const again = officeWallSkinPaint(frosted.deco, grid, { dir: 'h', line: 11, from: 2, to: 8 }, { kind: 'frost' });
  assert.ok(again.ok);
  assert.equal(again.changed, 0);
  assert.equal(again.deco, frosted.deco);
  // a railing has no options, and the options of the glass it replaces are gone for good
  const rail = officeWallSkinPaint(frosted.deco, grid, { dir: 'h', line: 11, from: 2, to: 4 }, { kind: 'rail' });
  assert.ok(rail.ok);
  assert.deepEqual(rail.deco.layout.wallSkins![0], { dir: 'h', line: 11, from: 2, to: 4, kind: 'rail' });
  const none = officeWallSkinPaint(rail.deco, grid, { dir: 'h', line: 11, from: 2, to: 4 }, { dim: 4 });
  assert.ok(none.ok);
  assert.equal(none.changed, 0);
  checkOffice(rail.deco);
  // plain takes the record away, and the last one takes the key away
  const plain = officeWallSkinPaint(rail.deco, grid, { dir: 'h', line: 11, from: 0, to: 16 }, { kind: 'plain' });
  assert.ok(plain.ok);
  assert.equal('wallSkins' in plain.deco.layout, false);
  assert.deepEqual(plain.deco.layout, layout);
  // a railing leaves the edges with a board, a window or a terrace door alone (nothing may hang in the air); a door is fine
  const north = officeWallSkinPaint(deco, grid, { dir: 'h', line: 0, from: 0, to: 16 }, { kind: 'rail' });
  assert.ok(north.ok);
  assert.ok(north.kept > 0 && north.changed + north.kept === 16);
  checkOffice(north.deco);
  const doorway = officeWallSkinPaint(deco, grid, { dir: 'h', line: 11, from: 4, to: 5 }, { kind: 'rail' });
  assert.ok(doorway.ok);
  assert.deepEqual([doorway.changed, doorway.kept], [1, 0]);
  // a stroke stops where the wall ends
  assert.deepEqual(officeWallSpanTo(grid, { dir: 'v', line: 2, at: 12 }, 99), { dir: 'v', line: 2, from: 12, to: 15 });
  assert.deepEqual(officeWallSpanTo(grid, { dir: 'v', line: 2, at: 12 }, -99), { dir: 'v', line: 2, from: 11, to: 13 });
  // what is seen through: a railing and clear glass with no blind
  assert.deepEqual([null, { kind: 'rail', dim: 1, blind: 0 }, { kind: 'glass', dim: 2, blind: 0 }, { kind: 'glass', dim: 3, blind: 0 }, { kind: 'glass', dim: 1, blind: 1 }, { kind: 'frost', dim: 1, blind: 0 }]
    .map((look) => officeWallLookClear(look as never)), [false, true, true, false, false, false]);
});

test('when the wall goes, its material goes with it: merging rooms, lifting floor, reading a file', () => {
  const skins: OfficeWallSkin[] = [{ dir: 'h', line: 11, from: 2, to: 8, kind: 'frost', dim: 2 }, { dir: 'v', line: 2, from: 11, to: 15, kind: 'rail' }];
  const layout = twoRooms([DOOR], skins), deco = decoOf(layout);
  checkOffice(deco);
  // merged: the wall between the rooms is gone, the outer wall of the second room is still a railing
  const merged = officeRoomsMerge(deco, 0, 1);
  assert.ok(merged.ok);
  assert.deepEqual(merged.deco.layout.wallSkins, [{ dir: 'v', line: 2, from: 11, to: 15, kind: 'rail' }]);
  checkOffice(merged.deco);
  // lifted: the second room is gone whole, and so is everything painted on its walls — but z = 11 is now the first room's outer wall
  const lifted = officeFloorErase(deco, { x: 2, z: 11, w: 6, d: 4 });
  assert.ok(lifted.ok);
  assert.deepEqual(lifted.deco.layout.wallSkins, [{ dir: 'h', line: 11, from: 2, to: 8, kind: 'frost', dim: 2 }]);
  checkOffice(lifted.deco);
  // a file with materials on edges that have no wall (and written in pieces) is tidied on reading, nothing else is touched
  const messy = decoOf(twoRooms([DOOR], [
    { dir: 'h', line: 11, from: 5, to: 8, kind: 'glass' }, { dir: 'h', line: 11, from: 2, to: 5, kind: 'glass' }, { dir: 'h', line: 5, from: 0, to: 4, kind: 'rail' },
  ]));
  const tidy = sanitizeOfficeDeco(messy);
  assert.deepEqual(tidy.layout.wallSkins, [{ dir: 'h', line: 11, from: 2, to: 8, kind: 'glass' }]);
  assert.equal(tidy.layout.rooms, messy.layout.rooms);
  assert.equal(sanitizeOfficeDeco(tidy), tidy);
  const grid = buildOfficeGrid(layout);
  assert.equal(officePruneWallSkins(grid, skins), skins, 'nothing to tidy: the same list');
  assert.equal(officePruneWallSkins(grid, [{ dir: 'h', line: 5, from: 0, to: 4, kind: 'rail' }]), undefined);
});

test('the plan carries the material on its pieces, and the pieces are the same with or without it', () => {
  const skins: OfficeWallSkin[] = [{ dir: 'h', line: 11, from: 2, to: 6, kind: 'glass', dim: 2 }, { dir: 'h', line: 11, from: 6, to: 8, kind: 'rail' }, { dir: 'v', line: 0, from: 3, to: 5, kind: 'frost', blind: 2 }];
  const layout = twoRooms([DOOR], skins), grid = buildOfficeGrid(layout);
  const plan = officeWallPlan(grid, layout.wallItems, skins), bare = officeWallPlan(grid, layout.wallItems);
  const shape = (it: typeof plan) => [it.pieces.map((piece) => [piece.alongX, piece.across, piece.thick, piece.a, piece.b, piece.doors]), it.posts];
  assert.deepEqual(shape(plan), shape(bare));
  assert.ok(bare.pieces.every((piece) => piece.skins.length === 0));
  const between = plan.pieces.find((piece) => piece.alongX && piece.run.line === 11 && !piece.outer)!;
  assert.deepEqual(between.skins.map((span) => [span.kind, span.dim, span.blind, span.to - span.from > 1.5]), [['glass', 2, 0, true], ['rail', 1, 0, true]]);
  // the first and the last span reach the piece's own ends (the corner belongs to the wall that fills it)
  assert.equal(between.skins[0].from, between.a);
  assert.equal(between.skins[1].to, between.b);
  const west = plan.pieces.find((piece) => !piece.alongX && piece.run.line === 0)!;
  assert.deepEqual(west.skins.map((span) => [span.kind, span.from, span.to, span.blind]), [['frost', 3, 5, 2]]);
  checkOffice(decoOf(layout));
});

const height = (mesh: Mesh) => (mesh.geometry as BoxGeometry).parameters.height;
const shown = (object: Object3D) => { let on = true; for (let node: Object3D | null = object; node; node = node.parent) on = on && node.visible; return on; };
const seen = (root: Object3D) => { const found: Mesh[] = []; root.traverse((object) => { if ((object as Mesh).isMesh && shown(object)) found.push(object as Mesh); }); return found; };
const materials = (mesh: Mesh) => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as Array<Material & { map?: unknown }>;

test('the scene: glass and railings are standing walls — full boxes on the floor that the probe counts, see-through faces that write no depth', () => {
  const scene = createProbeScene();
  const skins: OfficeWallSkin[] = [
    { dir: 'h', line: 11, from: 2, to: 5, kind: 'glass' }, { dir: 'h', line: 11, from: 5, to: 8, kind: 'frost', dim: 3, blind: 2 },
    { dir: 'v', line: 2, from: 11, to: 15, kind: 'rail' }, { dir: 'h', line: 15, from: 2, to: 8, kind: 'glass', dim: 2 }, { dir: 'v', line: 16, from: 0, to: 4, kind: 'frost' },
  ];
  const layout = twoRooms([{ ...DOOR, leaf: 'glass' }], skins);
  // the independent probe: every blocked edge has a box along all of it, nothing overlaps, bodies and gas stay on their side
  assert.deepEqual(probeOffice(layout, () => 0.37, { scene, heavy: true }), []);
  scene.setRoom(buildOfficeGrid(layout), layout);
  scene.stepWalls({ x: 1e6, z: 1e6 }, 1, true);
  // (the room is the first group of the world: floors, walls and what is on them — the marks and the people are elsewhere)
  const all = seen(scene.world.children[0]).filter((mesh) => mesh.geometry.type === 'BoxGeometry');
  const panes = all.filter((mesh) => materials(mesh).some((material) => material.transparent && !material.depthWrite));
  assert.ok(panes.length >= 4);
  for (const pane of panes) assert.equal(pane.renderOrder, 2, 'glass is drawn after the walls and the furniture, before the gas');
  const fullGlass = panes.filter((mesh) => Math.abs(height(mesh) - OFFICE_WALL_HEIGHT) < 0.01 && Math.abs(mesh.position.y - height(mesh) / 2) < 0.01);
  assert.ok(fullGlass.length >= 3, 'glass walls stand on the floor at full height');
  // a railing: waist high, drawn with holes (not blended), and it stands whether or not walls are dropped
  const rails = all.filter((mesh) => Math.abs(height(mesh) - OFFICE_RAIL_HEIGHT) < 1e-9 && materials(mesh).some((material) => material.alphaTest === 0.5));
  assert.equal(rails.length, 1);
  assert.ok(OFFICE_RAIL_HEIGHT > 0.85 && OFFICE_RAIL_HEIGHT < 1);
  // the low outer wall on the camera's side keeps its kerb and gets a waist-high strip of glass on it
  const strip = panes.filter((mesh) => Math.abs(mesh.position.y - (OFFICE_RAIL_HEIGHT + OFFICE_CURB_HEIGHT) / 2) < 1e-9);
  assert.equal(strip.length, 1);
  assert.ok(sceneWalls(scene).boxes.some((box) => Math.abs(box.y1 - OFFICE_CURB_HEIGHT) < 1e-9 && box.z0 >= 15 - 1e-9));
});

test('a wall that is seen through does not drop when it hides me; an opaque one does; while decorating every wall between rooms is down', () => {
  const scene = createProbeScene();
  const build = (skins?: OfficeWallSkin[]) => { const layout = twoRooms([DOOR], skins); scene.setRoom(buildOfficeGrid(layout), layout); scene.setWallsAllDown(false); };
  const behind = { x: 6.5, z: 10.2 };
  const downAt = () => { scene.stepWalls({ x: 1e6, z: 1e6 }, 1, true); scene.stepWalls(behind, 1, true); return scene.wallsDown(); };
  build();
  const plainDown = downAt();
  assert.ok(plainDown >= 1, 'the plain wall between the rooms hides me and drops');
  build([{ dir: 'h', line: 11, from: 2, to: 8, kind: 'glass' }]);
  assert.equal(downAt(), plainDown - 1, 'clear glass stays up');
  build([{ dir: 'h', line: 11, from: 2, to: 8, kind: 'rail' }]);
  assert.equal(downAt(), plainDown - 1, 'a railing stays as it is');
  build([{ dir: 'h', line: 11, from: 2, to: 8, kind: 'glass', dim: 2 }]);
  assert.equal(downAt(), plainDown - 1);
  for (const skin of [
    { dir: 'h', line: 11, from: 2, to: 8, kind: 'frost' }, { dir: 'h', line: 11, from: 2, to: 8, kind: 'glass', dim: 3 },
    { dir: 'h', line: 11, from: 2, to: 8, kind: 'glass', blind: 1 }, { dir: 'h', line: 11, from: 2, to: 4, kind: 'glass' },
  ] as OfficeWallSkin[]) { build([skin]); assert.equal(downAt(), plainDown, `${skin.kind} ${skin.dim ?? 1} ${skin.blind ?? 0} ${skin.to}: hides me, drops`); }
  // a board hung on clear glass hides what is behind it: that wall drops like a plain one, and the board goes with it
  const hung = twoRooms([DOOR, { id: 'notice-2', kind: 'notice', side: 'N', line: 11, from: 5.5, to: 7.5, y0: 1.0, y1: 2.5 }], [{ dir: 'h', line: 11, from: 2, to: 8, kind: 'glass' }]);
  checkOffice(decoOf(hung));
  scene.setRoom(buildOfficeGrid(hung), hung); scene.setWallsAllDown(false);
  assert.equal(downAt(), plainDown, 'clear glass with a board on it hides me, drops');
  // decorating: down, glass or not — the floor behind must be reachable with the mouse
  build([{ dir: 'h', line: 11, from: 2, to: 8, kind: 'glass' }]);
  scene.setWallsAllDown(true);
  scene.stepWalls({ x: 1e6, z: 1e6 }, 1, true);
  assert.ok(scene.wallsDown() >= 1);
});

test('a door leaf: drawn between the posts, folds open when somebody is near and shut when nobody is; with motion off it is there at once', () => {
  const scene = createProbeScene();
  const leaves = () => scene.doorsOpen();
  const plain = twoRooms([DOOR]);
  scene.setRoom(buildOfficeGrid(plain), plain);
  assert.deepEqual(leaves(), [], 'a door with no leaf is the doorway it always was');
  const before = seen(scene.world).length;
  for (const leaf of ['wood', 'glass', 'frost'] as const) {
    const layout = twoRooms([{ ...DOOR, leaf }]);
    // the leaf is a picture: the doorway is walked through as before, and the probe sees no new wall in it
    assert.deepEqual(probeOffice(layout, () => 0.61, { scene }), []);
    scene.setRoom(buildOfficeGrid(layout), layout);
    assert.equal(seen(scene.world).length, before + 1, `${leaf}: one more thing is drawn`);
    assert.deepEqual(leaves(), [0]);
  }
  const far = [{ x: 12, z: 3 }], near = [{ x: 4.5, z: 10.4 }], beside = [{ x: 7.5, z: 10.4 }];
  // the first frame after building: no motion, whatever it is — open if I stand in the doorway
  assert.equal(scene.stepDoors(near, 1 / 60, false), false);
  assert.deepEqual(leaves(), [1]);
  // walking away: it closes over a few frames, and says so until it is shut
  assert.equal(scene.stepDoors(far, 1 / 60, false), true);
  assert.ok(leaves()[0] > 0 && leaves()[0] < 1);
  let frames = 1;
  while (scene.stepDoors(far, 1 / 60, false)) frames += 1;
  assert.deepEqual(leaves(), [0]);
  assert.ok(frames >= 6 && frames <= 20, `${frames} frames to close`);
  assert.equal(scene.stepDoors(far, 1 / 60, false), false, 'shut and nobody near: nothing to draw');
  // standing along the wall but not at the door does not open it
  assert.equal(scene.stepDoors(beside, 1 / 60, false), false);
  // anybody near opens it; with motion off it is open at once
  assert.equal(scene.stepDoors([...far, ...near], 1 / 60, true), false);
  assert.deepEqual(leaves(), [1]);
  assert.equal(scene.stepDoors(far, 1 / 60, true), false);
  assert.deepEqual(leaves(), [0]);
  // two doors side by side are one wide door: no post between them, the two leaves fold to the outer posts
  const wide = twoRooms([{ ...DOOR, leaf: 'wood' }, { ...DOOR, id: 'door-2', from: 5, to: 6, leaf: 'wood' }]);
  assert.deepEqual(probeOffice(wide, () => 0.2, { scene }), []);
  scene.setRoom(buildOfficeGrid(wide), wide);
  assert.deepEqual(leaves(), [0, 0]);
  scene.stepDoors([{ x: 5, z: 11.6 }], 1 / 60, true);
  assert.deepEqual(leaves(), [1, 1]);
  // …and it opens as one: standing in front of either half opens both
  scene.stepDoors(far, 1 / 60, true);
  assert.deepEqual(leaves(), [0, 0]);
  scene.stepDoors([{ x: 4.5, z: 11.6 }], 1 / 60, true);
  assert.deepEqual(leaves(), [1, 1]);
  // a door in a wall that runs north–south opens the same way
  const upright = twoRooms([{ id: 'door-3', kind: 'door', side: 'W', line: 8, from: 12, to: 13, y0: 0, y1: 2.2, leaf: 'frost' }]);
  upright.rooms = [...upright.rooms, { id: 'room-3', name: '방 3', rects: [{ x: 8, z: 11, w: 4, d: 4 }], floor: '#8a6f5a', wall: '#cfc8ba' }];
  assert.deepEqual(probeOffice(upright, () => 0.83, { scene }), []);
  scene.setRoom(buildOfficeGrid(upright), upright);
  scene.stepDoors([{ x: 8.6, z: 12.5 }], 1 / 60, true);
  assert.deepEqual(leaves(), [1]);
  checkOffice(decoOf(upright));
});

test('pictures: the default window and terrace door are the bytes they were; shapes, blinds and leaves change the picture and nothing else', () => {
  const bytes = (px: { data: Uint8ClampedArray | Uint8Array }) => Buffer.from(px.data).toString('base64');
  for (const kind of ['window', 'terrace'] as const) for (const open of [false, true]) {
    assert.equal(bytes(officeVentPixels(kind, '#cfc8ba', 1.4, 2.4, open, {})), bytes(officeVentPixels(kind, '#cfc8ba', 1.4, 2.4, open)));
  }
  const plain = bytes(officeVentPixels('window', '#cfc8ba', 3, 2.76, false));
  const looks = [{ form: 'wide' }, { form: 'full' }, { blind: 1 }, { blind: 2 }, { form: 'full', blind: 2 }] as const;
  const made = looks.map((look) => bytes(officeVentPixels('window', '#cfc8ba', 3, 2.76, false, look)));
  assert.equal(new Set([plain, ...made]).size, looks.length + 1, 'every shape and blind is its own picture');
  assert.notEqual(bytes(officeVentPixels('window', '#cfc8ba', 3, 2.76, true, { form: 'full' })), made[1], 'a wall of glass still opens');
  const door = bytes(officeVentPixels('terrace', '#cfc8ba', 1.4, 2.4, false));
  const leaves = (['wood', 'glass', 'frost'] as const).flatMap((leaf) => [false, true].map((open) => bytes(officeVentPixels('terrace', '#cfc8ba', 1.4, 2.4, open, { leaf }))));
  assert.equal(new Set([door, ...leaves]).size, 7);
  // glass: the frame is made from the room's wall colour; four see-through levels, each more opaque; frost more than clear
  const tile = officeGlassPixels('#cfc8ba', 'glass', 1), other = officeGlassPixels('#3a4a6a', 'glass', 1);
  assert.deepEqual([tile.w, tile.h], [32, 96]);
  assert.notEqual(bytes(tile), bytes(other));
  const alphas = ([1, 2, 3, 4] as const).map((dim) => officeGlassAlpha('glass', dim)), frosts = ([1, 2, 3, 4] as const).map((dim) => officeGlassAlpha('frost', dim));
  for (let i = 1; i < 4; i++) { assert.ok(alphas[i] > alphas[i - 1]); assert.ok(frosts[i] > frosts[i - 1]); }
  assert.ok(frosts[0] > alphas[1] && alphas[0] < 64 && frosts[3] < 255);
  // a blind covers: half way down the top half is opaque, all the way down every row is
  const opaqueRows = (px: { w: number; h: number; data: Uint8ClampedArray | Uint8Array }) => { let rows = 0; for (let y = 0; y < px.h; y++) if (px.data[(y * px.w + px.w / 2) * 4 + 3] === 255) rows += 1; return rows; };
  const open = opaqueRows(officeGlassPixels('#cfc8ba', 'glass', 1, 0)), half = opaqueRows(officeGlassPixels('#cfc8ba', 'glass', 1, 1)), down = opaqueRows(officeGlassPixels('#cfc8ba', 'glass', 1, 2));
  assert.ok(open < 12 && half > 36 && half < 64 && down > 84, `${open} · ${half} · ${down} opaque rows`);
  // a railing has gaps to see through; a leaf is as big as its doorway
  const rail = officeRailPixels('#cfc8ba');
  let gaps = 0;
  for (let i = 3; i < rail.data.length; i += 4) if (rail.data[i] === 0) gaps += 1;
  assert.ok(gaps > rail.w * rail.h * 0.3 && gaps < rail.w * rail.h * 0.8);
  const leaf = officeDoorLeafPixels('#cfc8ba', 'wood', 0.84, 2.1);
  assert.ok(Math.abs(leaf.w - 0.84 * 32) <= 1 && Math.abs(leaf.h - 2.1 * 32) <= 1, `${leaf.w} × ${leaf.h}`);
});

test('window shapes: each has its own height inside the wall, the width goes a cell at a time, and it never leaves its wall or lands on another thing', () => {
  for (const shape of Object.values(OFFICE_WINDOW_SHAPES)) assert.ok(shape.y0 >= 0 && shape.y1 <= OFFICE_WALL_HEIGHT && shape.y1 > shape.y0);
  const base = twoRooms([{ id: 'window-2', kind: 'window', side: 'W', line: 0, from: 4, to: 6, y0: 1.05, y1: 2.4 }]), grid = buildOfficeGrid(base), deco = decoOf(base);
  const win = (it: OfficeDeco) => it.layout.wallItems.find((item) => item.id === 'window-2')!;
  const full = officeWindowReshape(grid, deco, 'window-2', { form: 'full' })!;
  assert.deepEqual(win(full), { id: 'window-2', kind: 'window', side: 'W', line: 0, from: 3.5, to: 6.5, y0: 0.12, y1: 2.88, form: 'full' });
  checkOffice(full);
  const wide = officeWindowReshape(grid, full, 'window-2', { form: 'wide' })!;
  assert.deepEqual([win(wide).form, win(wide).to - win(wide).from, win(wide).y0, win(wide).y1], ['wide', 4, 0.8, 2.5]);
  const back = officeWindowReshape(grid, wide, 'window-2', { form: 'normal' })!;
  assert.deepEqual(win(back), win(deco), 'back to the plain window: no key left behind');
  // width: one cell wider keeps the middle; the wall's end and the limits stop it
  const wider = officeWindowReshape(grid, full, 'window-2', { width: 4 })!;
  assert.deepEqual([win(wider).from, win(wider).to, win(wider).form], [3, 7, 'full']);
  assert.equal(officeWindowReshape(grid, full, 'window-2', { width: 12 }), null, 'the west wall is 11 long');
  assert.equal(officeWindowReshape(grid, full, 'window-2', { width: 3 }), full);
  const whole = officeWindowReshape(grid, full, 'window-2', { width: 11 })!;
  assert.deepEqual([win(whole).from, win(whole).to], [0, 11]);
  checkOffice(whole);
  // another window in the way
  const crowded = officeWallItemAdd(full, 'window', { side: 'W', line: 0, from: 7, to: 9 }).deco;
  assert.equal(officeWindowReshape(grid, crowded, 'window-2', { width: 5 }), null);
  // options on a thing of another kind are ignored; taking an option off removes its key
  const board = base.wallItems.find((item) => item.kind === 'whiteboard')!;
  assert.equal(officeWallItemWith(board, { leaf: 'wood', form: 'full', blind: 2 }), board);
  assert.deepEqual(officeWallItemWith({ ...DOOR, leaf: 'wood' }, { leaf: 'none' }), DOOR);
  assert.deepEqual(officeWallItemAdd(deco, 'door', { side: 'N', line: 11, from: 4, to: 5 }, 'normal', { leaf: 'frost', form: 'full' }).deco.layout.wallItems.at(-1), { ...DOOR, leaf: 'frost' });
});

test('the panel: a stroke of material is one step back and one save; a painted wall is picked by pressing it and tuned below', () => {
  const { store, saved, skins, said } = open(twoRooms([DOOR]));
  store.setWallMode('skin');
  assert.equal(store.getState().edit.wallMode, 'skin');
  // nothing in hand: pressing a plain wall says so and paints nothing
  sweep(store, 3.5, 6.5);
  assert.equal(skins(), undefined);
  assert.match(said(), /보통 벽/);
  // glass in hand: the stroke shows where it will go while dragging, and paints on release
  store.chooseSkin('glass');
  store.pointerMove({ x: 2.5, z: 11.3 }); store.pointerDown({ x: 2.5, z: 11.3 });
  assert.equal(store.isDragging(), true);
  store.pointerMove({ x: 6.5, z: 11.3 });
  assert.deepEqual(store.getWallTarget(), { side: 'N', line: 11, from: 2, to: 7, y0: 0, y1: OFFICE_WALL_HEIGHT, ok: true });
  assert.equal(saved.length, 0);
  store.pointerUp();
  assert.deepEqual(skins(), [{ dir: 'h', line: 11, from: 2, to: 7, kind: 'glass' }]);
  assert.equal(saved.length, 1);
  assert.match(said(), /^칠했어요: 투명 유리 5칸/);
  assert.deepEqual(store.getState().edit.skinSpan, { dir: 'h', line: 11, from: 2, to: 7 });
  // the options of what was just painted: each change is one step and one save
  store.setSkinOption({ dim: 3 });
  store.setSkinOption({ blind: 2 });
  store.setSkinOption({ blind: 2 });
  assert.deepEqual(skins(), [{ dir: 'h', line: 11, from: 2, to: 7, kind: 'glass', dim: 3, blind: 2 }]);
  assert.equal(saved.length, 3);
  // frosted over it: the options ride along
  store.chooseSkin('frost');
  sweep(store, 2.5, 4.5);
  assert.deepEqual(skins(), [{ dir: 'h', line: 11, from: 2, to: 5, kind: 'frost', dim: 3, blind: 2 }, { dir: 'h', line: 11, from: 5, to: 7, kind: 'glass', dim: 3, blind: 2 }]);
  assert.equal(saved.length, 4);
  // back, one stroke at a time
  store.undo();
  assert.deepEqual(skins(), [{ dir: 'h', line: 11, from: 2, to: 7, kind: 'glass', dim: 3, blind: 2 }]);
  store.undo();
  assert.deepEqual(skins(), [{ dir: 'h', line: 11, from: 2, to: 7, kind: 'glass', dim: 3 }]);
  store.undo(); store.undo();
  assert.equal(skins(), undefined);
  assert.equal(store.getState().edit.skinSpan, null);
  store.redo(); store.redo(); store.redo(); store.redo();
  assert.equal(skins()!.length, 2);
  // put the brush down (the same swatch again, or Esc), press the painted wall: that stretch is picked; Delete makes it plain
  store.chooseSkin('frost');
  assert.equal(store.getState().edit.skinKind, '');
  store.pointerMove({ x: 6.2, z: 11.3 }); store.pointerDown({ x: 6.2, z: 11.3 }); store.pointerUp();
  assert.deepEqual(store.getState().edit.skinSpan, { dir: 'h', line: 11, from: 5, to: 7 });
  store.removeSelected();
  assert.deepEqual(skins(), [{ dir: 'h', line: 11, from: 2, to: 5, kind: 'frost', dim: 3, blind: 2 }]);
  assert.equal(store.getState().edit.skinSpan, null);
  // a stroke on the floor away from any wall is refused, in words
  store.chooseSkin('rail');
  const before = saved.length;
  sweep(store, 6, 9, 5.5);
  assert.equal(saved.length, before);
  assert.match(said(), /벽을 눌러 주세요/);
  // a railing: nothing may hang on it — placing is refused there, and what hangs is left on plain wall when the railing is painted
  sweep(store, 5.5, 7.5);
  assert.deepEqual(skins()!.at(-1), { dir: 'h', line: 11, from: 5, to: 8, kind: 'rail' });
  store.setWallMode('item');
  assert.equal(store.getState().edit.wallMode, 'item');
  store.chooseWall('notice');
  store.pointerMove({ x: 6.5, z: 11.3 });
  assert.equal(store.getWallTarget()!.ok, false);
  store.pointerDown({ x: 6.5, z: 11.3 }); store.pointerUp();
  assert.match(said(), /난간에는 걸 수 없어요/);
  assert.equal(store.getState().deco.layout.wallItems.some((item) => item.kind === 'notice' && item.line === 11), false);
  checkOffice(store.getState().deco);
  // leaving the tool drops what was in hand, and coming back to the wall tool is where I left it
  store.setTool('prop'); store.setTool('wall');
  assert.deepEqual([store.getState().edit.wallMode, store.getState().edit.wallKind, store.getState().edit.skinKind], ['item', '', '']);
});

test('the panel: a door gets its leaf and a window its shape, width and blind — before it is put up, or after by picking it', () => {
  const { store, saved } = open(twoRooms([DOOR]));
  const items = () => store.getState().deco.layout.wallItems, find = (id: string) => items().find((item) => item.id === id)!;
  // pick the door that is there, give it a leaf: one step
  store.pointerMove({ x: 4.5, z: 11.3 }); store.pointerDown({ x: 4.5, z: 11.3 }); store.pointerUp();
  assert.equal(store.getState().edit.wallId, 'door-1');
  store.chooseDoorLeaf('wood');
  assert.equal(find('door-1').leaf, 'wood');
  assert.equal(saved.length, 1);
  store.chooseDoorLeaf('wood');
  assert.equal(saved.length, 1, 'the same leaf again: nothing to save');
  const withWood = JSON.stringify(store.getState().deco);
  store.chooseDoorLeaf('none');
  assert.equal('leaf' in find('door-1'), false);
  store.undo();
  assert.equal(find('door-1').leaf, 'wood');
  assert.equal(JSON.stringify(store.getState().deco), withWood, 'undo gives back the whole layout from before, to the letter — not only that leaf');
  // a new door comes with the leaf that was chosen for it
  store.chooseWall('door');
  store.chooseDoorLeaf('frost');
  assert.equal(saved.length, 3, 'choosing for the next door saves nothing');
  store.pointerMove({ x: 6.5, z: 11.3 }); store.pointerDown({ x: 6.5, z: 11.3 }); store.pointerUp();
  assert.equal(items().at(-1)!.leaf, 'frost');
  // a new window in the shape that was chosen for it
  store.chooseWall('window');
  store.chooseWindowForm('full');
  store.pointerMove({ x: 0.3, z: 5 }); store.pointerDown({ x: 0.3, z: 5 }); store.pointerUp();
  const made = items().at(-1)!;
  assert.deepEqual([made.kind, made.form, made.to - made.from, made.y0, made.y1], ['window', 'full', 3, 0.12, 2.88]);
  // pick it: wider, narrower, a blind — each one step; the shape back to plain takes the key off
  store.chooseWall('');
  store.pointerMove({ x: 0.3, z: (made.from + made.to) / 2 }); store.pointerDown({ x: 0.3, z: (made.from + made.to) / 2 }); store.pointerUp();
  assert.equal(store.getState().edit.wallId, made.id);
  const steps = saved.length;
  store.nudgeWindowWidth(1);
  assert.equal(find(made.id).to - find(made.id).from, 4);
  store.nudgeWindowWidth(-1); store.nudgeWindowWidth(-1); store.nudgeWindowWidth(-1); store.nudgeWindowWidth(-1);
  assert.equal(find(made.id).to - find(made.id).from, 1, 'never narrower than one cell');
  assert.equal(saved.length, steps + 4);
  store.setWindowBlind(2);
  assert.equal(find(made.id).blind, 2);
  store.setWindowBlind(0);
  assert.equal('blind' in find(made.id), false);
  store.chooseWindowForm('normal');
  assert.deepEqual(['form' in find(made.id), find(made.id).y0, find(made.id).y1], [false, 1.05, 2.4]);
  checkOffice(store.getState().deco);
  // the terrace door takes a leaf too (its picture; it still opens with F)
  const terrace = items().find((item) => item.kind === 'terrace')!;
  store.pointerMove({ x: (terrace.from + terrace.to) / 2, z: 0.3 }); store.pointerDown({ x: (terrace.from + terrace.to) / 2, z: 0.3 }); store.pointerUp();
  assert.equal(store.getState().edit.wallId, terrace.id);
  store.chooseDoorLeaf('glass');
  assert.equal(find(terrace.id).leaf, 'glass');
  checkOffice(store.getState().deco);
});

test('each of the panel\'s wall edits is one step back and one step forward for the whole layout: leaf, window shape, width, blind, material, see-through', () => {
  // 3-8c: the checks above look at the one field that was edited. A step back must give the whole layout from before the edit, to the
  // letter (the other windows, the furniture, the rooms, my seat), and a step forward the whole layout from after it — and each edit is
  // exactly one step. Widening or narrowing a window and its blind had no undo check at all.
  const start = twoRooms([DOOR, { id: 'window-9', kind: 'window', side: 'W', line: 0, from: 7, to: 9, y0: 1.05, y1: 2.4, blind: 1 }], [{ dir: 'h', line: 0, from: 2, to: 5, kind: 'frost', dim: 2 }]);
  const first: OfficeDeco = { layout: { ...start, props: [{ id: 'p-1', kind: 'desk', x: 3, z: 3, rot: 0, look: { screens: 2 } }, { id: 'p-2', kind: 'chair', x: 3.5, z: 4, rot: 0, seat: { name: '민지' } }] }, mySeat: 'p-2' };
  const saved: OfficeDeco[] = [];
  const store = new OfficeDecoStore({ initial: first, canEdit: true, onCommit: (deco) => { saved.push(deco); } });
  store.setOn(true); store.setTool('wall');
  const whole = () => JSON.stringify(store.getState().deco);
  const pick = (x: number, z: number) => { store.pointerMove({ x, z }); store.pointerDown({ x, z }); store.pointerUp(); };
  /** One edit: it changes the layout, saves once, undo gives the text from before, redo the text from after. Undo lets go of what was picked, so the caller picks again. */
  const step = (name: string, again: () => void, edit: () => void) => {
    again();
    const before = whole(), saves = saved.length;
    edit();
    const after = whole();
    assert.notEqual(after, before, `${name}: the edit changed the layout`);
    assert.equal(saved.length, saves + 1, `${name}: one edit, one save`);
    store.undo();
    assert.equal(whole(), before, `${name}: one step back is the whole layout from before`);
    store.redo();
    assert.equal(whole(), after, `${name}: one step forward is the whole layout from after`);
    checkOffice(store.getState().deco);
  };
  const door = () => pick(4.5, 11.3), window9 = () => pick(0.3, 8);
  step('a leaf on the door', door, () => store.chooseDoorLeaf('glass'));
  step('another leaf', door, () => store.chooseDoorLeaf('wood'));
  step('the leaf taken off', door, () => store.chooseDoorLeaf('none'));
  step('a window made wide', window9, () => store.chooseWindowForm('wide'));
  step('a window made a wall of glass', window9, () => store.chooseWindowForm('full'));
  step('a window one cell wider', window9, () => store.nudgeWindowWidth(1));
  step('a window one cell narrower', window9, () => store.nudgeWindowWidth(-1));
  step('the blind pulled down', window9, () => store.setWindowBlind(2));
  step('the blind taken off', window9, () => store.setWindowBlind(0));
  step('a window made plain again', window9, () => store.chooseWindowForm('normal'));
  // materials: a stroke, then its see-through and its blind
  const paint = () => { store.setWallMode('skin'); store.chooseSkin('glass'); };
  step('a stroke of glass', paint, () => sweep(store, 6.5, 8.5));
  const stroke = () => { store.setWallMode('skin'); store.chooseSkin(''); pick(7.5, 11.3); };
  step('the glass made dimmer', stroke, () => store.setSkinOption({ dim: 4 }));
  step('a blind on the glass', stroke, () => store.setSkinOption({ blind: 1 }));
  // all the way back: the file we started from, to the letter; all the way forward: the last one
  const last = whole();
  let steps = 0;
  while (store.getState().canUndo) { store.undo(); steps += 1; }
  assert.equal(steps, 13);
  assert.equal(whole(), JSON.stringify(first), 'all the way back: the layout we started from, to the letter');
  while (store.getState().canRedo) store.redo();
  assert.equal(whole(), last);
});

test('the stage keeps drawing while a leaf folds, and rebuilds the room when a material changes', () => {
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  // (the fourth argument — me and the camera — is how a shut leaf that would hide me is opened: tests/officeWallKindsVerify.test.ts)
  // (the first — everybody who walks about, me first and the cats last: tests/officePeopleStage.test.ts · officeCatStage.test.ts)
  assert.match(stage, /const focusAt = this\.chairs\.pose\(this\.myId\) \?\? this\.walker;/);
  assert.match(stage, /const leafing = this\.scene\.stepDoors\(\[this\.walker, \.\.\.\(this\.people\?\.walkers\(\) \?\? \[\]\), \.\.\.this\.chairs\.poses\(\), \.\.\.\(this\.cat\?\.at \?\? \[\]\)\], dt, this\.reduce, walk \? undefined : \{ me: focusAt, eye: pose\.position \}\);/);
  assert.match(stage, /before\.wallSkins !== layout\.wallSkins/);
  // while painting materials the walls stand (the wall tool never drops them), so a stroke is seen at once
  assert.match(stage, /scene\.setWallsAllDown\(state\.edit\.on && tool !== 'wall'\);/);
});

test('turned views: dragging a stroke along the wall that faces the camera follows the wall face, as the press does', () => {
  // seen from the east (turn 1) a wall along z (x = 5) faces the camera: the pointer's line meets it at height 1.5, z = 7,
  // while the floor under the pointer is at z ≈ 6.29 — the stroke must reach the cell on the wall face
  const ray = { ox: 20, oy: 12, oz: 12, dx: -15, dy: -10.5, dz: -5 }, k = 12 / 10.5;
  const floor = { x: 20 - 15 * k, z: 12 - 5 * k };
  assert.ok(Math.abs(officeWallAlongAim('v', 5, { ...floor, ray, turn: 1 }) - 7) < 1e-9);
  // the same pointer, not turned: a wall along z is a side wall, measured on the floor as before
  assert.equal(officeWallAlongAim('v', 5, { ...floor, ray }), floor.z);
  // turned, a wall along x is a side wall: the floor again
  assert.ok(Math.abs(officeWallAlongAim('h', 3, { ...floor, ray, turn: 1 }) - floor.x) < 1e-9);
  // not turned, the wall along x that faces the camera is met on its face (unchanged)
  const north = { ox: 6, oy: 12, oz: 20, dx: 1, dy: -10.5, dz: -15 };
  assert.ok(Math.abs(officeWallAlongAim('h', 5, { x: 6 + 12 / 10.5, z: 20 - 15 * (12 / 10.5), ray: north }) - 7) < 1e-9);
});

test('turned views: the materials turn with the room — glass and a railing are built in each of the four directions, and a leaf opens for somebody at the door', () => {
  const skins: OfficeWallSkin[] = [{ dir: 'h', line: 11, from: 2, to: 8, kind: 'glass' }, { dir: 'v', line: 2, from: 11, to: 15, kind: 'rail' }];
  // a quarter turn makes a wall along x a wall along z; the material and its options stay; not turned is the very same list
  assert.equal(officeTurnWallSkins(0, skins), skins);
  assert.equal(officeTurnWallSkins(2, undefined), undefined);
  assert.deepEqual(officeTurnWallSkins(1, skins), [{ dir: 'v', line: -11, from: 2, to: 8, kind: 'glass' }, { dir: 'h', line: 2, from: -15, to: -11, kind: 'rail' }]);
  let round: readonly OfficeWallSkin[] | undefined = [{ ...skins[0], dim: 3, blind: 1 }, skins[1]];
  for (let i = 0; i < 4; i++) round = officeTurnWallSkins(1, round);
  assert.deepEqual(round, [{ ...skins[0], dim: 3, blind: 1 }, skins[1]]);
  const layout = twoRooms([{ ...DOOR, leaf: 'wood' }], skins), grid = buildOfficeGrid(layout);
  const scene = createProbeScene();
  for (const turn of [0, 1, 2, 3] as const) {
    scene.setTurn(turn);
    scene.setRoom(grid, layout);
    scene.stepWalls({ x: 1e6, z: 1e6 }, 1, true);
    const all = seen(scene.world.children[0]).filter((mesh) => mesh.geometry.type === 'BoxGeometry');
    const panes = all.filter((mesh) => materials(mesh).some((material) => material.transparent && !material.depthWrite) && Math.abs(height(mesh) - OFFICE_WALL_HEIGHT) < 0.01);
    assert.ok(panes.length >= 2, `turn ${turn}: the glass wall stands at full height on both sides of the door (${panes.length})`);
    const rails = all.filter((mesh) => Math.abs(height(mesh) - OFFICE_RAIL_HEIGHT) < 1e-9 && materials(mesh).some((material) => material.alphaTest === 0.5));
    assert.equal(rails.length, 1, `turn ${turn}: the railing`);
    // people are where they are in the world, whichever way the room is seen
    assert.deepEqual(scene.doorsOpen(), [0]);
    scene.stepDoors([{ x: 4.5, z: 10.4 }], 1 / 60, true);
    assert.deepEqual(scene.doorsOpen(), [1], `turn ${turn}: somebody at the door`);
    scene.stepDoors([{ x: 7.5, z: 10.4 }], 1 / 60, true);
    assert.deepEqual(scene.doorsOpen(), [0], `turn ${turn}: beside it, not at it`);
  }
});
