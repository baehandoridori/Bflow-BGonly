import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CustomBlending, DataTexture, GreaterDepth, PerspectiveCamera } from 'three';
import type { Mesh, Object3D, ShaderMaterial } from 'three';
import { DEFAULT_OFFICE_LAYOUT, OFFICE_WALL_HEIGHT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeRoom, OfficeWallSkin } from '../src/shared/officeLayout.ts';
import { OFFICE_WALL_DROP_SECONDS } from '../src/features/office/domain/officeCamera.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { OFFICE_TERRACE_TAG, officeTerraceTags } from '../src/features/office/domain/officeNames.ts';
import {
  OFFICE_SEE_THROUGH_ALPHA, OFFICE_SEE_THROUGH_OFF, OFFICE_SEE_THROUGH_ON, OFFICE_SEE_THROUGH_SAMPLES, officeBodyCover, officeSeeThroughShown,
} from '../src/features/office/domain/officeSeeThrough.ts';
import type { OfficeSight, OfficeWallBox } from '../src/features/office/domain/officeSeeThrough.ts';
import { OFFICE_DEFAULT_PALETTE, officeArtFromPalette } from '../src/features/office/domain/officeSprite.ts';
import { OFFICE_RAIL_HEIGHT } from '../src/features/office/domain/officeWallSkins.ts';
import { officeWallPlan } from '../src/features/office/domain/officeWalls.ts';
import { OFFICE_FLAT_FOV_DEG, OfficeScene } from '../src/features/office/render/OfficeScene.ts';

// Round 3, piece 3-8b — what catches the eye on the stage:
//  · my character behind a wall that runs up the screen (those walls never drop): shown through the wall, faintly, once more than
//    half of the body is covered. Walls only — not railings, not glass, not furniture. The walls' own picture does not change.
//  · where railings meet at a corner the post is as tall as the railings, not as a wall.
//  · while decorating, a terrace says so on the stage.
// (The empty direction of a character is in officeSprite.test.ts, the editor's 'clear' in officePixelEditor.test.ts and standing up
// in officeSeatRoom.test.ts.)

const H = OFFICE_WALL_HEIGHT;
const painter = () => new DataTexture(new Uint8Array(4), 1, 1);
const room = (id: string, rects: Array<[number, number, number, number]>, more: Partial<OfficeRoom> = {}): OfficeRoom => ({ id, name: id, rects: rects.map(([x, z, w, d]) => ({ x, z, w, d })), floor: '#8a6f5a', wall: '#cfc8ba', ...more });
const layoutOf = (rooms: OfficeRoom[], wallSkins?: OfficeWallSkin[]): OfficeLayout => ({ ...DEFAULT_OFFICE_LAYOUT, rooms, wallItems: [], props: [], ...(wallSkins ? { wallSkins } : {}) });
const shown = (object: Object3D) => { let on = true; for (let node: Object3D | null = object; node; node = node.parent) on = on && node.visible; return on; };
const boxes = (scene: OfficeScene) => { const found: Mesh[] = []; scene.world.traverse((object) => { if ((object as Mesh).isMesh && (object as Mesh).geometry.type === 'BoxGeometry') found.push(object as Mesh); }); return found; };
const heightOf = (mesh: Mesh) => (mesh.geometry as unknown as { parameters: { height: number } }).parameters.height;

/** A camera standing at `eye`, looking at `target` (the stage's is the same kind: a lens, never rolled). */
function cameraAt(eye: [number, number, number], target: [number, number, number]) {
  const camera = new PerspectiveCamera(26, 1.8, 1, 200);
  camera.position.set(...eye);
  camera.lookAt(...target);
  camera.updateMatrixWorld();
  return camera;
}
const sightOf = (camera: PerspectiveCamera): OfficeSight => {
  const m = camera.matrixWorld.elements;
  return { right: { x: m[0], y: m[1], z: m[2] }, up: { x: m[4], y: m[5], z: m[6] }, back: { x: m[8], y: m[9], z: m[10] }, eye: { x: m[12], y: m[13], z: m[14] } };
};

test('how much of my body a wall covers: measured as the stage draws it — a board upright at my feet, seen from the camera', () => {
  // the camera south of me and above, as at the default view; I stand at the origin
  const sight = sightOf(cameraAt([0, 12, 10], [0, 0, 0])), feet = { x: 0, y: 0, z: 0 };
  const wall = (x0: number, x1: number, z0: number, z1: number, y1 = H, y0 = 0): OfficeWallBox => ({ x0, x1, y0, y1, z0, z1 });
  assert.equal(officeBodyCover(feet, sight, []), 0);
  // a wall right in front of me (between me and the camera), wide and tall: all of me
  assert.equal(officeBodyCover(feet, sight, [wall(-2, 2, 0.4, 0.7)]), 1);
  // the same wall behind me, or far off to the side, or beyond the camera: none of me
  assert.equal(officeBodyCover(feet, sight, [wall(-2, 2, -0.7, -0.4)]), 0);
  assert.equal(officeBodyCover(feet, sight, [wall(3, 6, 0.4, 0.7)]), 0);
  assert.equal(officeBodyCover(feet, sight, [wall(-2, 2, 14, 14.3)]), 0);
  // a kerb in front covers my feet and no more; taller, more of me — never less
  const kerb = officeBodyCover(feet, sight, [wall(-2, 2, 0.05, 0.35, 0.35)]), waist = officeBodyCover(feet, sight, [wall(-2, 2, 0.05, 0.35, 1.2)]);
  assert.ok(kerb > 0 && kerb < 0.35, `a kerb: ${kerb}`);
  assert.ok(waist > kerb && waist < 1, `waist high: ${waist}`);
  assert.equal(Math.round(kerb * OFFICE_SEE_THROUGH_SAMPLES), kerb * OFFICE_SEE_THROUGH_SAMPLES, 'a count of the points looked at');
  // a wall that hangs above the floor (over a door) covers my head only
  const lintel = officeBodyCover(feet, sight, [wall(-2, 2, 0.4, 0.7, H, 2.2)]);
  assert.ok(lintel < 0.5, `over a door: ${lintel}`);
  // a wall that covers the left half of me
  const half = officeBodyCover(feet, sight, [wall(-2, 0, 0.4, 0.7)]);
  assert.ok(half > 0.2 && half < 0.8, `half: ${half}`);
  // many pieces are one wall: no point is counted twice
  assert.equal(officeBodyCover(feet, sight, [wall(-2, 0, 0.4, 0.7), wall(0, 2, 0.4, 0.7), wall(-2, 2, 0.8, 1.1)]), 1);
  // lifted (the hop) or lowered (sitting): the body moves, the walls do not
  assert.ok(officeBodyCover({ x: 0, y: -0.2, z: 0 }, sight, [wall(-2, 2, 0.05, 0.35, 0.35)]) >= kerb);
  // seen from the side (the view turned): a wall east of me, between me and the camera
  const east = sightOf(cameraAt([10, 12, 0], [0, 0, 0]));
  assert.equal(officeBodyCover(feet, east, [wall(0.4, 0.7, -2, 2)]), 1);
  assert.equal(officeBodyCover(feet, east, [wall(-0.7, -0.4, -2, 2)]), 0);
  // on at more than half, and it stays on until it falls under four tenths (no flicker on the line)
  assert.deepEqual([OFFICE_SEE_THROUGH_ON, OFFICE_SEE_THROUGH_OFF], [0.5, 0.4]);
  assert.equal(officeSeeThroughShown(false, 0.5), false, 'exactly half is not "more than half"');
  assert.equal(officeSeeThroughShown(false, 0.56), true);
  assert.equal(officeSeeThroughShown(true, 0.45), true);
  assert.equal(officeSeeThroughShown(true, 0.39), false);
  assert.ok(OFFICE_SEE_THROUGH_ALPHA > 0.25 && OFFICE_SEE_THROUGH_ALPHA < 0.6, 'faint, but there');
});

test('the scene: walls are drawn first and my character\'s see-through picture right after — shown only while a wall covers more than half of me', () => {
  // two rooms side by side; the wall between them runs up the screen at x = 6 and never drops
  const layout = layoutOf([room('a', [[0, 0, 6, 6]]), room('b', [[6, 0, 6, 6]])]), scene = new OfficeScene(painter);
  scene.setRoom(buildOfficeGrid(layout), layout);
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTE);
  const me = scene.addPerson(art, true), other = scene.addPerson(art);
  assert.equal(other.through, null, 'only my character has one');
  const through = me.through!;
  assert.equal(through.visible, false, 'put away until needed: not a draw call more');
  // every wall box (all heights: tall walls, kerbs, the base under the front kerb) is drawn before everything else, the see-through picture next
  const walls = boxes(scene).filter((mesh) => mesh.renderOrder === -2);
  assert.ok(walls.length >= 6, `${walls.length} wall boxes`);
  assert.ok(walls.some((mesh) => heightOf(mesh) === H) && walls.some((mesh) => heightOf(mesh) < 0.5));
  assert.equal(through.renderOrder, -1);
  assert.equal(me.mesh.renderOrder, 0);
  // the picture: the same sprite, blended faintly where something nearer was already drawn (a wall), writing no depth; not in the
  // see-through objects' turn (they are drawn after the furniture)
  const material = through.material as ShaderMaterial, body = me.mesh.material as ShaderMaterial;
  assert.deepEqual([material.depthFunc, material.depthWrite, material.transparent, material.blending], [GreaterDepth, false, false, CustomBlending]);
  assert.equal(material.uniforms.fade.value, OFFICE_SEE_THROUGH_ALPHA);
  assert.equal(material.uniforms.map.value, body.uniforms.map.value);
  assert.equal(through.geometry, me.mesh.geometry);
  // I stand just east of that wall; the camera is held far to the west (the edge of the office), so the wall leans over me
  const walker = { x: 6.45, z: 3, dir: 'D' as const, moving: false, walkT: 0 };
  scene.placePerson(me, walker);
  assert.deepEqual(through.position.toArray(), me.mesh.position.toArray());
  const held = cameraAt([-6, 13, 14], [1, 0, 3]);
  assert.equal(scene.stepSeeThrough(me, held), true);
  assert.equal(through.visible, true);
  // walking changes the frame: the see-through picture follows
  scene.placePerson(me, { ...walker, dir: 'L', moving: true, walkT: 0.3 });
  assert.equal(material.uniforms.map.value, body.uniforms.map.value);
  assert.equal(scene.stepSeeThrough(me, held), true);
  // out in the open, or with the camera over me (the wall no longer between us): off again
  scene.placePerson(me, { ...walker, x: 9.5 });
  assert.equal(scene.stepSeeThrough(me, held), false);
  assert.equal(through.visible, false);
  scene.placePerson(me, walker);
  assert.equal(scene.stepSeeThrough(me, cameraAt([6.45, 13, 14], [6.45, 0, 3])), false);
  // somebody without one: nothing happens
  scene.placePerson(other, walker);
  assert.equal(scene.stepSeeThrough(other, held), false);
  // a rebuilt room forgets the old walls
  const open = layoutOf([room('a', [[0, 0, 12, 6]])]);
  scene.setRoom(buildOfficeGrid(open), open);
  scene.placePerson(me, walker);
  assert.equal(scene.stepSeeThrough(me, held), false, 'the wall is gone');
  scene.dispose();
});

test('the scene: a wall across the screen that has dropped covers nothing, and neither do railings', () => {
  // a room below another: the wall between them is across the screen (it drops when I stand behind it)
  const layout = layoutOf([room('a', [[0, 0, 8, 6]]), room('b', [[0, 6, 8, 5]])]), scene = new OfficeScene(painter), grid = buildOfficeGrid(layout);
  scene.setRoom(grid, layout);
  const me = scene.addPerson(officeArtFromPalette(OFFICE_DEFAULT_PALETTE), true);
  const walker = { x: 4, z: 5.5, dir: 'D' as const, moving: false, walkT: 0 }, camera = cameraAt([4, 13, 16], [4, 0, 5]);
  scene.placePerson(me, walker);
  // held up (the dev switch that keeps walls standing): it covers me — shown through
  scene.setWallDropEnabled(false);
  scene.stepWalls(walker, 1, true, camera.position);
  assert.equal(scene.wallsDown(), 0);
  assert.equal(scene.stepSeeThrough(me, camera), true);
  // as the stage runs it: the wall drops, and once it is down there is nothing to see through
  scene.setWallDropEnabled(true);
  assert.equal(scene.stepWalls(walker, OFFICE_WALL_DROP_SECONDS / 2, false, camera.position), true, 'sliding down');
  assert.equal(scene.stepSeeThrough(me, camera), false, 'a wall on its way down is not counted: no ghost flashing for the few frames it takes');
  scene.stepWalls(walker, OFFICE_WALL_DROP_SECONDS, false, camera.position);
  assert.equal(scene.wallsDown(), 1);
  assert.equal(scene.stepSeeThrough(me, camera), false);
  assert.equal(me.through!.visible, false);
  // the same wall as a railing: it stands, I am seen through its bars — it is not a wall to see through
  const railed = layoutOf(layout.rooms, [{ dir: 'h', line: 6, from: 0, to: 8, kind: 'rail' }]);
  scene.setRoom(buildOfficeGrid(railed), railed);
  scene.setWallDropEnabled(false);
  scene.stepWalls(walker, 1, true, camera.position);
  scene.placePerson(me, walker);
  assert.equal(scene.stepSeeThrough(me, camera), false);
  scene.dispose();
});

test('railings that meet at a corner get a post of their own height — a wall-high post stood there', () => {
  // three rooms round one corner at (2,2): A north-west, nothing north-east, B south-west, C south-east. The four walls that meet
  // there have bands that do not line up, so the corner is filled by a post.
  const rooms = [room('a', [[0, 0, 2, 2]]), room('b', [[0, 2, 2, 2]]), room('c', [[2, 2, 2, 2]])], grid = buildOfficeGrid(layoutOf(rooms));
  const plain = officeWallPlan(grid, []);
  const at = (plan: ReturnType<typeof officeWallPlan>) => plan.posts.filter((post) => post.x0 < 2.2 && post.x1 > 1.8 && post.z0 < 2.2 && post.z1 > 1.8);
  assert.equal(at(plain).length, 1, 'a post at that corner');
  assert.equal('rail' in at(plain)[0], false, 'plain walls: a wall-high post, and the plan says nothing new');
  const rail = (dir: 'h' | 'v', line: number, from: number): OfficeWallSkin => ({ dir, line, from, to: from + 1, kind: 'rail' });
  const allFour = [rail('v', 2, 1), rail('v', 2, 2), rail('h', 2, 1), rail('h', 2, 2)];
  const railed = officeWallPlan(grid, [], allFour);
  assert.equal(at(railed)[0].rail, true, 'railings all round: a railing-high post');
  assert.deepEqual({ ...at(railed)[0], rail: undefined }, { ...at(plain)[0], rail: undefined }, 'in the same place');
  // one of the four still a wall: the post stays as tall as that wall (nothing to hang in the air)
  for (let skip = 0; skip < 4; skip++) {
    const some = officeWallPlan(grid, [], allFour.filter((_, index) => index !== skip));
    assert.equal('rail' in at(some)[0], false, `without railing ${skip}`);
  }
  // glass is as tall as a wall: a post among glass and railings stays tall
  assert.equal('rail' in at(officeWallPlan(grid, [], [...allFour.slice(1), { dir: 'v', line: 2, from: 1, to: 2, kind: 'glass' }]))[0], false);
  // other corners of the plan are as they were
  assert.deepEqual(railed.posts.filter((post) => !at(railed).includes(post)), plain.posts.filter((post) => !at(plain).includes(post)));
  // drawn: a box of the railing's height in the railing's frame colour, not counted as a wall (not see-through, not drawn first)
  const scene = new OfficeScene(painter);
  const post = (skins?: OfficeWallSkin[]) => {
    const layout = layoutOf(rooms, skins);
    scene.setRoom(buildOfficeGrid(layout), layout);
    return boxes(scene).filter((mesh) => Math.abs(mesh.position.x - 2.075) < 0.08 && Math.abs(mesh.position.z - 1.925) < 0.08 && shown(mesh)
      && (mesh.geometry as unknown as { parameters: { width: number } }).parameters.width < 0.5 && (mesh.geometry as unknown as { parameters: { depth: number } }).parameters.depth < 0.5);
  };
  const tall = post();
  assert.deepEqual(tall.map((mesh) => [heightOf(mesh), mesh.position.y, mesh.renderOrder]), [[H, H / 2, -2]]);
  const low = post(allFour);
  assert.deepEqual(low.map((mesh) => [heightOf(mesh), mesh.position.y, mesh.renderOrder]), [[OFFICE_RAIL_HEIGHT, OFFICE_RAIL_HEIGHT / 2, 0]]);
  scene.dispose();
});

test('a terrace says so on the stage while decorating: one tag per terrace, in the middle of its largest stretch of floor', () => {
  assert.equal(OFFICE_TERRACE_TAG, '테라스');
  assert.deepEqual(officeTerraceTags(DEFAULT_OFFICE_LAYOUT.rooms), []);
  const rooms = [room('room-1', [[0, 0, 16, 11]]), room('room-7', [[0, 13, 4, 1], [0, 14, 34, 2]], { kind: 'terrace' }), room('room-8', [[40, 0, 3, 3]], { kind: 'terrace' })];
  assert.deepEqual(officeTerraceTags(rooms), [
    { id: 'terrace:room-7', x: 17, z: 15, text: '테라스', mine: false, tag: true },
    { id: 'terrace:room-8', x: 41.5, z: 1.5, text: '테라스', mine: false, tag: true },
  ]);
  // the stage adds them only while decorating; the label layer draws a tag without a tail, just above the floor
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /if \(edit\.on\) \{\s+if \(deco\.layout\.rooms !== this\.tagRooms\) \{ this\.tagRooms = deco\.layout\.rooms; this\.tagList = officeTerraceTags\(deco\.layout\.rooms\); \}/);
  const labels = readFileSync(new URL('../src/features/office/render/officeSeatLabels.ts', import.meta.url), 'utf8');
  assert.match(labels, /const tail = label\.tag \? 0 : TAIL;/);
  assert.match(labels, /plate\.up = label\.tag \? TAG_UP : LABEL_UP;/);
});

test('the stage: my character is the one seen through walls, and what is measured on screen is measured in the screen\'s own directions', () => {
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /this\.me = this\.scene\.addPerson\(drawn\.avatar, true\);/);
  // after the walls and doors have moved for this frame, with this frame's camera
  const walls = stage.indexOf('this.scene.stepWalls(this.walker'), doors = stage.indexOf('this.scene.stepDoors([this.walker, '), through = stage.indexOf('this.scene.stepSeeThrough(this.me, camera)');
  assert.ok(walls > 0 && doors > walls && through > doors, 'walls, doors, then the see-through picture');
  assert.ok(stage.indexOf('camera.updateMatrixWorld();') < through && stage.indexOf('camera.updateMatrixWorld();') > 0);
  // where my character is on screen (the seat screen grows out of it): a cell wide in the screen's left–right, whichever way the
  // view is turned — spread along the world's x it had no width seen from the side
  assert.match(stage, /const a = this\.project\(this\.walker\.x, 0, this\.walker\.z, 0\.9, -0\.6\), b = this\.project\(this\.walker\.x, 0, this\.walker\.z, 0\.05, 0\.6\);/);
  assert.match(stage, /v\.x \+= right; v\.y \+= up;/);
  // a board seen from behind is not on screen: its window opens in place instead of growing out of the back of the wall
  assert.match(stage, /private boardRect\(item: OfficeWallItem\): OfficeScreenRect \| null \{\s+const z = officeBoardFaceZ\(this\.grid, item\);\s+if \(this\.eye && this\.eye\.z <= z\) return null;/);
});

test('a window on a side wall: seen without perspective its face has no width on screen, so a strip of glass lies on the wall top — in that view only', () => {
  // (left from round 2) the picture of a side-wall window is on the wall's inner face: 1–2 dots wide once the lens is flat
  const win = (id: string, side: 'N' | 'W' | 'E', line: number) => ({ id, kind: 'window' as const, side, line, from: 2, to: 4, y0: 1.05, y1: 2.4 });
  const layout: OfficeLayout = { ...layoutOf([room('a', [[0, 0, 8, 6]])]), wallItems: [win('window-w', 'W', 0), win('window-e', 'E', 8), win('window-n', 'N', 0)] };
  const scene = new OfficeScene(painter);
  scene.setRoom(buildOfficeGrid(layout), layout);
  const lids = () => boxes(scene).filter((mesh) => Math.abs(mesh.position.y - (H + 0.02)) < 1e-9);
  assert.equal(OFFICE_FLAT_FOV_DEG < 26, true, 'the usual view (26) is not a flat one');
  assert.equal(lids().length, 2, 'one per side-wall window; the north window shows its face in every view');
  assert.deepEqual(lids().map((mesh) => mesh.visible), [false, false], 'not drawn in the usual view: not a dot, not a draw call more');
  // on the wall itself (outside the room's edge), along the window
  const [west, east] = lids().sort((a, b) => a.position.x - b.position.x);
  assert.ok(west.position.x < 0 && west.position.x > -0.3 && east.position.x > 8 && east.position.x < 8.3);
  assert.deepEqual([west.position.z, east.position.z], [3, 3]);
  assert.equal((west.geometry as unknown as { parameters: { depth: number } }).parameters.depth, 2);
  assert.equal(scene.setFlatView(true), true);
  assert.deepEqual(lids().map((mesh) => mesh.visible), [true, true]);
  assert.equal(scene.setFlatView(true), false, 'nothing changed: nothing to redraw');
  // opened, the strip is sky like the south kerb's
  const shut = west.material;
  scene.setVentOpen('window-w', true);
  assert.notEqual(west.material, shut);
  scene.setVentOpen('window-w', false);
  assert.equal(west.material, shut);
  // a rebuilt room in a flat view comes up with them shown; back in a view with perspective they go
  scene.setRoom(buildOfficeGrid(layout), layout);
  assert.deepEqual(lids().map((mesh) => mesh.visible), [true, true]);
  assert.equal(scene.setFlatView(false), true);
  assert.deepEqual(lids().map((mesh) => mesh.visible), [false, false]);
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /this\.scene\.setFlatView\(pose\.fov <= OFFICE_FLAT_FOV_DEG\);/);
  scene.dispose();
});
