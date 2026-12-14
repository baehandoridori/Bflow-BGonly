import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import type { BoxGeometry, Mesh, Object3D } from 'three';
import type { OfficeLayout, OfficeWallItem, OfficeWallSkin } from '../src/shared/officeLayout.ts';
import { buildOfficeGrid, officeHits } from '../src/features/office/domain/officeGrid.ts';
import { OFFICE_WALKED_THROUGH_LET_GO, OFFICE_WALKED_THROUGH_SECONDS, officeDoorAimed, officeFAction, officeFPrompt, officeTerraceDoorHides, officeVentAimed, officeWalkedThroughLeft } from '../src/features/office/domain/officeInteract.ts';
import type { OfficeFState } from '../src/features/office/domain/officeInteract.ts';
import { OFFICE_VIEW_DEFAULT, OFFICE_VIEW_PRESETS, OFFICE_WALL_DROP_SECONDS, OFFICE_WALL_HIDE_REACH, officeCameraPose } from '../src/features/office/domain/officeCamera.ts';
import type { OfficeAim } from '../src/features/office/domain/officeRooms.ts';
import { officeSpaceAt, officeSpaceDoorBeside, officeSpaceDoors, officeSpaces } from '../src/features/office/domain/officeSpaces.ts';
import { OFFICE_DEFAULT_PALETTE, officeArtFromPalette } from '../src/features/office/domain/officeSprite.ts';
import { OFFICE_TURNS, officeTurnAim, officeTurnEye, officeTurnPoint, officeTurnWallItem, officeTurnedRoom } from '../src/features/office/domain/officeTurn.ts';
import type { OfficeTurn } from '../src/features/office/domain/officeTurn.ts';
import { OFFICE_RAIL_HEIGHT, officeDoorTop } from '../src/features/office/domain/officeWallSkins.ts';
import type { OfficeScene } from '../src/features/office/render/OfficeScene.ts';
import { createProbeScene } from './helpers/officeSpaceProbe.ts';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';

// 4차 4-2: a wall that hides me is lowered to a kerb — the door in it (frame and leaf) keeps standing.
// Before, the frame and the leaf hung in the group that is lowered, so the door went away with the wall and only a gap in the kerb was left.

const ROOM = { floor: '#8a6f5a', wall: '#cfc8ba' };
type Leaf = 'wood' | 'glass' | 'frost';
const LEAVES: readonly Leaf[] = ['wood', 'glass', 'frost'];
const FAR = { x: 1e6, z: 1e6 };

/**
 * The smallest office that shows it: a room (x 0–6, z 0–6), a terrace south of it (z 6–8) and a door (x 2–3) in the wall between them.
 * skin is what that wall is made of (nothing: a plain wall).
 */
const office = (leaf: Leaf, skin?: OfficeWallSkin['kind'], more: OfficeWallItem[] = []): OfficeLayout => ({
  version: 1,
  rooms: [
    { id: 'room-1', name: '사무실', rects: [{ x: 0, z: 0, w: 6, d: 6 }], ...ROOM },
    { id: 'room-2', name: '테라스', rects: [{ x: 0, z: 6, w: 6, d: 2 }], ...ROOM, kind: 'terrace' },
  ],
  wallItems: [{ id: 'door-1', kind: 'door', side: 'N', line: 6, from: 2, to: 3, y0: 0, y1: 2.2, leaf }, ...more],
  ...(skin ? { wallSkins: [{ dir: 'h' as const, line: 6, from: 0, to: 6, kind: skin }] } : {}),
  props: [], spawn: { x: 2.5, z: 3.5, dir: 'U' },
});

interface Shown { x: [number, number]; y: [number, number]; z: [number, number]; thin: number; flat: boolean }

/** Every mesh that is drawn now (it and all it hangs in are shown): where it stands in the world. thin is the narrower floor side of a box. */
function shown(scene: OfficeScene): Shown[] {
  const out: Shown[] = [];
  scene.world.updateMatrixWorld(true);
  const visit = (node: Object3D): void => {
    if (!node.visible) return;
    const mesh = node as Mesh;
    if (mesh.isMesh && (mesh.geometry.type === 'BoxGeometry' || mesh.geometry.type === 'PlaneGeometry')) {
      const box = new Box3().setFromObject(mesh), flat = mesh.geometry.type === 'PlaneGeometry';
      const thin = flat ? 0 : Math.min((mesh.geometry as BoxGeometry).parameters.width, (mesh.geometry as BoxGeometry).parameters.depth);
      out.push({ x: [box.min.x, box.max.x], y: [box.min.y, box.max.y], z: [box.min.z, box.max.z], thin, flat });
    }
    for (const child of node.children) visit(child);
  };
  visit(scene.world);
  return out;
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** What is drawn of the door at x 2–3 on the wall z = 6: its two jambs (floor to the top of the door), its lintel, and how wide its leaf is. */
function doorDrawn(scene: OfficeScene): { jambs: number; lintel: number; leaf: number[] } {
  const boxes = shown(scene).filter((box) => !box.flat && box.z[0] > 5.5 && box.z[1] < 6.5 && box.x[0] >= 2 - 1e-6 && box.x[1] <= 3 + 1e-6);
  return {
    jambs: boxes.filter((box) => near(box.x[1] - box.x[0], 0.08) && near(box.y[0], 0) && near(box.y[1], 2.2)).length,
    lintel: boxes.filter((box) => near(box.x[0], 2) && near(box.x[1], 3) && near(box.y[0], 2.12) && near(box.y[1], 2.2)).length,
    leaf: boxes.filter((box) => near(box.thin, 0.06)).map((box) => Number((box.x[1] - box.x[0]).toFixed(3))),
  };
}

/** How high the wall z = 6 stands beside the door (the tallest box drawn there). */
function wallTop(scene: OfficeScene): number {
  return Math.max(...shown(scene).filter((box) => !box.flat && box.z[0] > 5.5 && box.z[1] < 6.5 && (box.x[1] <= 2 + 1e-6 || box.x[0] >= 3 - 1e-6)).map((box) => box.y[1]));
}

const step = (scene: OfficeScene, me: { x: number; z: number }) => {
  scene.stepWalls(me, 1, true);
  scene.stepDoors([me], 1, true, { me });
};

const SHUT = { jambs: 2, lintel: 1, leaf: [0.84] };

test('the wall that hides me goes down to a kerb and its door keeps standing — frame and leaf, any leaf, from the office and from the terrace', () => {
  // turn 0: the camera is south, so the office (north of the wall) is behind it. turn 2: the camera is north, so the terrace is behind it.
  for (const turn of [0, 2] as OfficeTurn[]) for (const skin of [undefined, 'frost'] as const) for (const leaf of LEAVES) {
    const layout = office(leaf, skin), grid = buildOfficeGrid(layout), scene = createProbeScene(), label = `turn ${turn}, ${skin ?? 'plain'} wall, ${leaf} leaf`;
    scene.setTurn(turn);
    scene.setRoom(grid, layout);
    // as the stage shows it: only the space I am in (the wall between the two belongs to both)
    scene.setSpace(turn === 0 ? 0 : 1);
    step(scene, FAR);
    assert.equal(scene.wallsDown(), 0, label);
    assert.equal(wallTop(scene), 3, `${label}: the wall stands`);
    assert.deepEqual(doorDrawn(scene), SHUT, `${label}: the door in the standing wall`);
    // behind the wall, two cells along from the door (too far to open it)
    const aside = turn === 0 ? { x: 4.8, z: 5.2 } : { x: 4.8, z: 6.8 };
    assert.equal(officeHits(grid, aside.x, aside.z), false, `${label}: a place one can stand`);
    step(scene, aside);
    assert.equal(scene.wallsDown(), 1, `${label}: the wall is lowered`);
    assert.ok(wallTop(scene) < 0.5, `${label}: only the kerb is left of the wall (${wallTop(scene)})`);
    assert.deepEqual(scene.doorsOpen(), [0], `${label}: nobody is at the door`);
    assert.deepEqual(doorDrawn(scene), SHUT, `${label}: the door stands in the lowered wall, shut`);
    // walking up to the door behind the lowered wall: the leaf is seen folding open at its jamb
    const at = turn === 0 ? { x: 2.5, z: 5.2 } : { x: 2.5, z: 6.8 };
    step(scene, at);
    assert.equal(scene.wallsDown(), 1, label);
    assert.deepEqual(scene.doorsOpen(), [1], `${label}: the door opens for me`);
    const open = doorDrawn(scene);
    assert.deepEqual([open.jambs, open.lintel, open.leaf.length], [2, 1, 1], `${label}: the open door stands in the lowered wall`);
    assert.ok(open.leaf[0] > 0.05 && open.leaf[0] < 0.2, `${label}: the leaf is folded (${open.leaf[0]})`);
    // and back in front of the wall everything is as it was
    step(scene, FAR);
    assert.equal(wallTop(scene), 3, label);
    assert.deepEqual(doorDrawn(scene), SHUT, label);
    scene.dispose();
  }
});

test('a wooden or frosted leaf that would hide me behind the lowered wall is open while I stand there — the frame still stands', () => {
  for (const leaf of LEAVES) {
    const layout = office(leaf), scene = createProbeScene();
    scene.setRoom(buildOfficeGrid(layout), layout);
    // 1.6 cells straight behind the door: past where a door opens for nearness (1.2), still hidden by the wall and by a shut leaf
    const behind = { x: 2.5, z: 4.4 };
    step(scene, behind);
    assert.equal(scene.wallsDown(), 1, `${leaf}: the wall is lowered`);
    const drawn = doorDrawn(scene);
    assert.deepEqual([drawn.jambs, drawn.lintel, drawn.leaf.length], [2, 1, 1], `${leaf}: the door stands`);
    // glass shows me through it; wood and frost do not
    assert.deepEqual(scene.doorsOpen(), [leaf === 'glass' ? 0 : 1], leaf);
    scene.dispose();
  }
});

test('while decorating, the walls between rooms are lowered: their doors stand with the leaves folded away, and shut again afterwards', () => {
  for (const turn of [0, 2] as OfficeTurn[]) for (const skin of [undefined, 'glass', 'frost'] as const) for (const leaf of LEAVES) {
    const layout = office(leaf, skin), scene = createProbeScene(), label = `turn ${turn}, ${skin ?? 'plain'} wall, ${leaf} leaf`;
    scene.setTurn(turn);
    scene.setRoom(buildOfficeGrid(layout), layout);
    step(scene, FAR);
    assert.deepEqual(doorDrawn(scene), SHUT, label);
    scene.setWallsAllDown(true);
    step(scene, FAR);
    assert.equal(scene.wallsDown(), 1, `${label}: lowered for decorating`);
    assert.ok(wallTop(scene) < 0.5, label);
    assert.deepEqual(scene.doorsOpen(), [1], `${label}: the leaf is folded away — a shut leaf would hide the floor behind it`);
    const drawn = doorDrawn(scene);
    assert.deepEqual([drawn.jambs, drawn.lintel, drawn.leaf.length], [2, 1, 1], `${label}: the frame shows where the door is`);
    assert.ok(drawn.leaf[0] < 0.2, `${label}: folded (${drawn.leaf[0]})`);
    scene.setWallsAllDown(false);
    step(scene, FAR);
    assert.deepEqual(scene.doorsOpen(), [0], `${label}: shut again`);
    assert.deepEqual(doorDrawn(scene), SHUT, label);
    scene.dispose();
  }
  // only the leaves of walls that are lowered: a door in a wall that runs away from the camera stays as it is
  const side: OfficeLayout = {
    ...office('wood'),
    rooms: [...office('wood').rooms, { id: 'room-3', name: '옆방', rects: [{ x: 6, z: 0, w: 3, d: 6 }], ...ROOM }],
    wallItems: [...office('wood').wallItems, { id: 'door-2', kind: 'door', side: 'W', line: 6, from: 2, to: 3, y0: 0, y1: 2.2, leaf: 'wood' }],
  };
  const scene = createProbeScene();
  scene.setRoom(buildOfficeGrid(side), side);
  scene.setWallsAllDown(true);
  step(scene, FAR);
  assert.deepEqual(scene.doorsOpen().slice().sort(), [0, 1]);
  // with the lowering switched off (a check of the drawing) nothing is folded either
  scene.setWallDropEnabled(false);
  step(scene, FAR);
  assert.deepEqual(scene.doorsOpen(), [0, 0]);
  scene.dispose();
});

// ─── the frame that stands in a lowered wall, and me behind it ───

/** The stage's camera: south of the place and above it, looking down at it (turn 2: from the north). */
function cameraOn(x: number, z: number, turn: OfficeTurn): PerspectiveCamera {
  const camera = new PerspectiveCamera(26, 1.8, 1, 200);
  camera.position.set(x, 16, z + (turn === 0 ? 14 : -14));
  camera.lookAt(x, 0, z);
  camera.updateMatrixWorld();
  return camera;
}

test('the lintel that stands across me in a lowered wall lets me show through, however little it covers — and only there', () => {
  for (const turn of [0, 2] as OfficeTurn[]) {
    const layout = office('glass'), scene = createProbeScene(), label = `turn ${turn}`, away = turn === 0 ? -1 : 1;
    scene.setTurn(turn);
    scene.setRoom(buildOfficeGrid(layout), layout);
    scene.setSpace(turn === 0 ? 0 : 1);
    const me = scene.addPerson(officeArtFromPalette(OFFICE_DEFAULT_PALETTE), true);
    /** Standing `back` cells behind the wall, at x: the wall settled, then whether I am shown through. */
    const seen = (x: number, back: number): boolean => {
      const walker = { x, z: 6 + away * back, dir: 'D' as const, moving: false, walkT: 0 }, camera = cameraOn(x, walker.z, turn);
      scene.placePerson(me, walker);
      step(scene, walker);
      assert.equal(scene.wallsDown(), 1, `${label}: lowered at x ${x}, ${back} behind`);
      return scene.stepSeeThrough(me, camera);
    };
    assert.equal(seen(2.5, 0.8), true, `${label}: in front of the door the lintel crosses me`);
    assert.equal(me.through!.visible, true, label);
    assert.equal(seen(4.8, 0.8), false, `${label}: beside the door only the kerb is before me`);
    assert.equal(me.through!.visible, false, label);
    assert.equal(seen(2.5, 0.8), true, `${label}: back at the door`);
    // the wall on its way down: nothing is shown through for those few frames (the rule the walls have)
    scene.stepWalls(FAR, 1, true);
    const at = { x: 2.5, z: 6 + away * 0.8 }, camera = cameraOn(at.x, at.z, turn);
    assert.equal(scene.stepWalls(at, OFFICE_WALL_DROP_SECONDS / 2, false), true, `${label}: sliding`);
    scene.placePerson(me, { ...at, dir: 'D', moving: false, walkT: 0 });
    scene.stepSeeThrough(me, camera);
    const sliding = me.through!.visible;
    scene.stepWalls(at, OFFICE_WALL_DROP_SECONDS, false);
    assert.deepEqual([sliding, scene.stepSeeThrough(me, camera)], [false, true], label);
    // in front of a standing wall nobody is covered
    const front = { x: 2.5, z: 6 - away * 0.8 };
    scene.setSpace(null);
    scene.placePerson(me, { ...front, dir: 'D', moving: false, walkT: 0 });
    step(scene, front);
    assert.equal(scene.wallsDown(), 0, label);
    assert.equal(scene.stepSeeThrough(me, cameraOn(front.x, front.z, turn)), false, `${label}: in front of the door`);
    scene.dispose();
  }
});

test('a lowered wall shows the top of its lintel in a lighter shade; while the wall stands it has none', () => {
  const layout = office('wood'), scene = createProbeScene();
  scene.setRoom(buildOfficeGrid(layout), layout);
  const lids = () => shown(scene).filter((plane) => plane.flat && near(plane.y[0], plane.y[1]) && plane.y[0] > 2.2 && plane.y[0] < 2.21 && near(plane.x[0], 2) && near(plane.x[1], 3)).length;
  step(scene, FAR);
  assert.equal(lids(), 0);
  step(scene, { x: 4.8, z: 5.2 });
  assert.equal(scene.wallsDown(), 1);
  assert.equal(lids(), 1);
  scene.dispose();
});

// ─── the terrace door (a picture on the face of an outer wall) ───

/**
 * A room (x -2–6, z 4–8) and a room north of its east half (x 3–6, z 0–4): the stretch x -2–3 of the first room's north wall is an
 * outer wall, and standing in the north room by its west wall is standing behind the end of that stretch — it is lowered.
 */
const WINDOW: OfficeWallItem = { id: 'window-1', kind: 'window', side: 'N', line: 4, from: -1.8, to: -0.8, y0: 1.05, y1: 2.4 };
const DOOR_AWAY: OfficeWallItem = { id: 'terrace-1', kind: 'terrace', side: 'N', line: 4, from: 0.1, to: 1.5, y0: 0, y1: 2.4 };
const DOOR_BY: OfficeWallItem = { id: 'terrace-2', kind: 'terrace', side: 'N', line: 4, from: 1.6, to: 3, y0: 0, y1: 2.4 };
const corner: OfficeLayout = {
  version: 1,
  rooms: [
    { id: 'room-1', name: '남쪽 방', rects: [{ x: -2, z: 4, w: 8, d: 4 }], ...ROOM },
    { id: 'room-2', name: '북쪽 방', rects: [{ x: 3, z: 0, w: 3, d: 4 }], ...ROOM },
  ],
  wallItems: [WINDOW, DOOR_AWAY, DOOR_BY],
  props: [], spawn: { x: 2, z: 6, dir: 'U' },
};

/** Whether the picture of that window or terrace door is drawn (a standing plane exactly as wide and as high as the item). */
function pictureDrawn(scene: OfficeScene, item: OfficeWallItem): boolean {
  return shown(scene).some((plane) => plane.flat && near(plane.x[0], item.from) && near(plane.x[1], item.to) && near(plane.y[0], item.y0) && near(plane.y[1], item.y1));
}

/** A ray from the camera (south, above, looking north and down) through the point (x, y) on the plane z = line. */
function through(x: number, y: number, line: number) {
  const o = { x, y: y + 12, z: line + 10 }, len = Math.hypot(12, 10);
  return { x, z: line + 0.5, ray: { ox: o.x, oy: o.y, oz: o.z, dx: 0, dy: -12 / len, dz: -10 / len } };
}

test('a terrace door on a wall that is lowered for me keeps standing — unless it is that door that would hide me; a window goes with the wall', () => {
  const grid = buildOfficeGrid(corner), scene = createProbeScene();
  scene.setRoom(grid, corner);
  const drawn = () => [WINDOW, DOOR_AWAY, DOOR_BY].map((item) => pictureDrawn(scene, item));
  const aimed = (item: OfficeWallItem, me: { x: number; z: number }) => officeVentAimed(grid, corner.wallItems, through((item.from + item.to) / 2, 1.6, 4), me)?.id ?? null;
  const front = { x: 2, z: 6 };
  scene.stepWalls(front, 1, true);
  assert.equal(scene.wallsDown(), 0);
  assert.deepEqual(drawn(), [true, true, true], 'the wall stands: everything on it is drawn');
  assert.deepEqual([WINDOW, DOOR_AWAY, DOOR_BY].map((item) => aimed(item, front)), ['window-1', 'terrace-1', 'terrace-2']);
  // in the north room by its west wall: behind the end of the outer stretch, and behind the door next to that end — not behind the other
  const behind = { x: 3.4, z: 3.4 };
  assert.equal(officeHits(grid, behind.x, behind.z), false, 'a place one can stand');
  assert.deepEqual([DOOR_AWAY, DOOR_BY].map((item) => officeTerraceDoorHides(item, behind)), [false, true]);
  scene.stepWalls(behind, 1, true);
  assert.equal(scene.wallsDown(), 2, 'the outer stretch and the wall between the rooms are both lowered');
  assert.deepEqual(drawn(), [false, true, false], 'the window goes with the wall, the door that does not hide me stands, the door that would hide me goes');
  // what the mouse opens is what is drawn
  assert.deepEqual([WINDOW, DOOR_AWAY, DOOR_BY].map((item) => aimed(item, behind)), [null, 'terrace-1', null]);
  // further back the wall still hides me but the door, lower than the wall, no longer does: it is drawn again although no wall moves
  const back = { x: 3.4, z: 4 - OFFICE_WALL_HIDE_REACH * 0.9 };
  assert.equal(officeHits(grid, back.x, back.z), false, 'a place one can stand');
  assert.deepEqual([DOOR_AWAY, DOOR_BY].map((item) => officeTerraceDoorHides(item, back)), [false, false]);
  assert.equal(scene.stepWalls(back, 1 / 60, false), false, 'a picture switched on, not a movement');
  assert.equal(scene.wallsDown(), 2, 'both walls are still lowered');
  assert.deepEqual(drawn(), [false, true, true]);
  assert.equal(aimed(DOOR_BY, back), 'terrace-2');
  // back in front: all as it was
  scene.stepWalls(front, 1, true);
  assert.deepEqual(drawn(), [true, true, true]);
  // seen from the other side (turn 2) the same wall is a kerb toward the camera — nothing here hangs on a lowered wall; the pictures are not lost
  scene.dispose();
});

// ─── F beside a door that is walked through ───

test('F beside an ordinary door to the space next door (office ↔ terrace) walks through it — last of all that F does; the line says where to', () => {
  const idle: OfficeFState = { open: null, holding: null, seated: false, seatIsMine: false, facing: 'D', board: null, vent: null, person: null, nearMySeat: false };
  assert.deepEqual(officeFAction({ ...idle, door: 'door-13' }), { type: 'walk', id: 'door-13' });
  assert.equal(officeFPrompt({ type: 'walk', id: 'door-13' }, { way: '테라스' }), 'F 테라스로');
  assert.equal(officeFPrompt({ type: 'walk', id: 'door-13' }, { way: '실내' }), 'F 실내로');
  // everything else comes first
  assert.deepEqual(officeFAction({ ...idle, door: 'door-13', open: 'board' }), { type: 'close' });
  assert.deepEqual(officeFAction({ ...idle, door: 'door-13', seated: true }), { type: 'stand' });
  assert.deepEqual(officeFAction({ ...idle, door: 'door-13', seated: true, seatIsMine: true }), { type: 'desk' });
  assert.deepEqual(officeFAction({ ...idle, door: 'door-13', board: 'whiteboard-1' }), { type: 'board', id: 'whiteboard-1' });
  assert.deepEqual(officeFAction({ ...idle, door: 'door-13', vent: { id: 'window-1', side: 'N' } }), { type: 'vent', id: 'window-1' });
  assert.deepEqual(officeFAction({ ...idle, door: 'door-13', way: 'terrace-1' }), { type: 'way', id: 'terrace-1' });
  assert.deepEqual(officeFAction({ ...idle, door: 'door-13', nearMySeat: true }), { type: 'sit' });
  assert.deepEqual(officeFAction({ ...idle, door: 'door-13', nearSeat: true }), { type: 'rest' });
  // without such a door nothing changes
  assert.equal(officeFAction({ ...idle, door: null }), null);
  assert.equal(officeFAction(idle), null, 'a state from before this field');
  // the stage: the door beside me is found by one rule (for F and for the line), F walks to the front on the other side, and the line no longer
  // names a door that F does nothing at
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /private doorBeside\(\): ReturnType<typeof officeSpaceDoorBeside> \{\r?\n\s*return this\.viewSpace === null \|\| !this\.spaceDoors\.length \? null : officeSpaceDoorBeside\(this\.grid, this\.spaceDoors, this\.viewSpace, this\.walker\);/);
  assert.match(stage, /way: way \? way\.portal\.id : null, door: this\.doorBeside\(\)\?\.door\.id \?\? null,/);
  assert.match(stage, /else if \(action\.type === 'walk'\) \{ const door = this\.doorBeside\(\); if \(door && this\.walkTo\(door\.beyond\.x, door\.beyond\.z\)\) this\.keys\.clear\(\); \}/);
  assert.match(stage, /const walkOut = action\?\.type === 'walk' \? this\.doorBeside\(\) : null;[\s\S]{0,420}?: walkOut \? \{ way: officeSpaceName\(walkOut\.to\) \}/);
  assert.doesNotMatch(stage, /로 가는 문`/);
});

/** A key, as the window hears it. */
const key = (run: OfficeStageRun, type: 'keydown' | 'keyup', code: string) => run.glass.fire(type, { code, key: code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false });

test('F beside the door with a move key still down walks through it all the same: the held key does not throw the way away, and nothing stays pressed', async () => {
  // before: the way was made, and the very next frame the held key dropped it — the line said 'F 테라스로' and F did nothing
  const cases = [
    { label: 'S into the wall beside the door', from: { x: 3.3, z: 5 }, held: ['KeyS'], frames: 20, out: 1 },
    { label: 'past it along the wall, D', from: { x: 1, z: 5.6 }, held: ['KeyD'], frames: 20, out: 1 },
    { label: 'past it along the wall, A', from: { x: 4, z: 5.6 }, held: ['KeyA'], frames: 20, out: 1 },
    { label: 'two keys, into the corner of the frame', from: { x: 1.2, z: 5 }, held: ['KeyS', 'ArrowRight'], frames: 10, out: 1 },
    { label: 'from the terrace, W into the wall', from: { x: 3.4, z: 6.9 }, held: ['KeyW'], frames: 15, out: 0 },
  ];
  for (const { label, from, held, frames, out } of cases) {
    let prompt = '';
    const run = await runOfficeStage({ onPrompt: (text) => { prompt = text; } }, office('glass')), me = () => run.dev.stats().me;
    run.dev.place(from.x, from.z, 'D');
    run.frames(80);
    for (const code of held) key(run, 'keydown', code);
    run.frames(frames);
    assert.deepEqual([prompt, run.dev.stats().space.here], [out ? 'F 테라스로' : 'F 실내로', 1 - out], label);
    // F, and the hand stays on the move keys until long after I am through
    key(run, 'keydown', 'KeyF');
    key(run, 'keyup', 'KeyF');
    run.frames(150);
    assert.deepEqual([me().x, me().z, run.dev.stats().space.here], [2.5, out ? 6.5 : 5.5, out], `${label}: at the front on the other side`);
    // let go of, the keys are free again: nothing walks on by itself, and the next press walks
    for (const code of held) key(run, 'keyup', code);
    run.frames(30);
    assert.deepEqual([me().x, me().z, me().moving], [2.5, out ? 6.5 : 5.5, false], label);
    key(run, 'keydown', 'KeyD');
    run.frames(10);
    assert.ok(me().x > 2.9, `${label}: ${me().x}`);
    key(run, 'keyup', 'KeyD');
    run.frames(30);
    assert.equal(me().moving, false);
  }
});

/** Walking straight at the door with a move key down, from either side. */
const STRAIGHT = [
  { label: 'out to the terrace, S', from: { x: 2.5, z: 3.5 }, held: 'KeyS', out: 1 },
  { label: 'in from the terrace, W', from: { x: 2.5, z: 7.7 }, held: 'KeyW', out: 0 },
] as const;

/** The stage with a move key held until the line offers the door ahead; say() is the line as it stands. */
async function walkingAtDoor({ from, held, out }: (typeof STRAIGHT)[number]): Promise<{ run: OfficeStageRun; say: () => string }> {
  let prompt = '';
  const run = await runOfficeStage({ onPrompt: (text) => { prompt = text; } }, office('glass')), offer = out ? 'F 테라스로' : 'F 실내로';
  run.dev.place(from.x, from.z, 'D');
  run.frames(80);
  key(run, 'keydown', held);
  for (let i = 0; i < 120 && prompt !== offer; i++) run.frames(1);
  assert.deepEqual([prompt, run.dev.stats().space.here], [offer, 1 - out]);
  return { run, say: () => prompt };
}

test('a late F on the way through the door with the key still down does not take me back: wherever it falls, I end up where I was walking to', async () => {
  // before: 0.4 to 0.7 s after the line came up I was already through, the line said the other way and F walked me back in — 'F does not take me out'
  for (const walk of STRAIGHT) {
    const ended: number[] = [], late = Array.from({ length: 13 }, (_, i) => i / 10);
    for (const wait of late) {
      const { run } = await walkingAtDoor(walk);
      run.frames(Math.round(wait * 60));
      key(run, 'keydown', 'KeyF');
      key(run, 'keyup', 'KeyF');
      run.frames(90);
      key(run, 'keyup', walk.held);
      run.frames(60);
      ended.push(run.dev.stats().space.here);
    }
    assert.deepEqual(ended, late.map(() => walk.out), `${walk.label}: F at ${late.join(' · ')} s`);
  }
});

test('while a late F does nothing the line says nothing; a moment after the key is let go, or the moment past, or after a way that F itself made, F goes back as before', async () => {
  for (const walk of STRAIGHT) {
    const here = (run: OfficeStageRun) => run.dev.stats().space.here, press = (run: OfficeStageRun) => { key(run, 'keydown', 'KeyF'); key(run, 'keyup', 'KeyF'); };
    const through = async () => { const at = await walkingAtDoor(walk); for (let i = 0; i < 60 && here(at.run) !== walk.out; i++) at.run.frames(1); assert.equal(here(at.run), walk.out); return at; };
    const back = walk.out ? 'F 실내로' : 'F 테라스로';
    // through the door, the key still down: no line, and F leaves the walk as it is
    const going = await through(), plain = await through();
    assert.equal(going.say(), '', walk.label);
    press(going.run);
    going.run.frames(6); plain.run.frames(6);
    assert.deepEqual(going.run.dev.stats().me, plain.run.dev.stats().me, `${walk.label}: the walk goes on`);
    // let go of right behind the door, then F: still the late F of the way out. The stage does not rest meanwhile, so the line comes back by itself
    key(plain.run, 'keyup', walk.held);
    plain.run.frames(2);
    press(plain.run);
    assert.deepEqual([plain.say(), here(plain.run)], ['', walk.out], `${walk.label}: just let go`);
    plain.run.frames(Math.ceil(OFFICE_WALKED_THROUGH_LET_GO * 60));
    assert.deepEqual([plain.say(), here(plain.run)], [back, walk.out], `${walk.label}: let go`);
    press(plain.run);
    plain.run.frames(90);
    assert.equal(here(plain.run), 1 - walk.out, `${walk.label}: F after letting go`);
    // F made the way: the same F again turns round, also with the hand still on the key
    const led = await walkingAtDoor(walk);
    press(led.run);
    for (let i = 0; i < 90 && here(led.run) !== walk.out; i++) led.run.frames(1);
    led.run.frames(1);
    assert.deepEqual([here(led.run), led.say()], [walk.out, back], `${walk.label}: led through by F`);
    press(led.run);
    led.run.frames(90);
    assert.equal(here(led.run), 1 - walk.out, `${walk.label}: F again`);
  }
  // held against something right behind the door: after the moment it is an ordinary place beside a door again
  let prompt = '';
  const run = await runOfficeStage({ onPrompt: (text) => { prompt = text; } }, { ...office('glass'), props: [{ id: 'p-1', kind: 'cabinet', x: 2, z: 7, rot: 0 }] as OfficeLayout['props'] });
  run.dev.place(2.5, 5, 'D');
  run.frames(80);
  key(run, 'keydown', 'KeyS');
  for (let i = 0; i < 60 && run.dev.stats().space.here !== 1; i++) run.frames(1);
  run.frames(Math.floor(OFFICE_WALKED_THROUGH_SECONDS * 60) - 2);
  assert.deepEqual([prompt, run.dev.stats().space.here], ['', 1]);
  run.frames(4);
  assert.deepEqual([prompt, run.dev.stats().space.here], ['F 실내로', 1]);
  // the rule by itself: only the door that is walked through has nothing to do meanwhile
  const idle: OfficeFState = { open: null, holding: null, seated: false, seatIsMine: false, facing: 'D', board: null, vent: null, person: null, nearMySeat: false, door: 'door-1', walkedThrough: true };
  assert.equal(officeFAction(idle), null);
  assert.deepEqual(officeFAction({ ...idle, walkedThrough: false }), { type: 'walk', id: 'door-1' });
  assert.deepEqual(officeFAction({ ...idle, board: 'whiteboard-1' }), { type: 'board', id: 'whiteboard-1' });
  assert.deepEqual(officeFAction({ ...idle, vent: { id: 'window-1', side: 'N' } }), { type: 'vent', id: 'window-1' });
  assert.deepEqual(officeFAction({ ...idle, way: 'terrace-1' }), { type: 'way', id: 'terrace-1' });
  assert.deepEqual(officeFAction({ ...idle, nearMySeat: true }), { type: 'sit' });
  assert.deepEqual(officeFAction({ ...idle, nearSeat: true }), { type: 'rest' });
  assert.equal(officeWalkedThroughLeft(0, true, true, 0.016), OFFICE_WALKED_THROUGH_SECONDS);
  assert.equal(officeWalkedThroughLeft(0.5, false, true, 0.1), 0.4);
  assert.equal(officeWalkedThroughLeft(0.05, false, true, 0.1), 0);
  assert.equal(officeWalkedThroughLeft(0.75, false, false, 0.125), OFFICE_WALKED_THROUGH_LET_GO - 0.125, 'let go');
  assert.equal(officeWalkedThroughLeft(0.125, false, false, 0.0625), 0.0625, 'and goes on from there');
  assert.equal(officeWalkedThroughLeft(0.05, false, false, 0.1), 0);
  assert.equal(officeWalkedThroughLeft(0, true, false, 0.016), 0, 'led through, not walked');
});

test('F that finds no way through the door takes nothing away: the held key goes on walking', async () => {
  // squeezed in beside a bin on the terrace, with a cabinet inside right before the next cell: the door is near and free, but my own cell is not
  const props = [{ id: 'p-1', kind: 'cabinet', x: 3.5, z: 4.5, rot: 3 }, { id: 'p-2', kind: 'bin', x: 2, z: 7, rot: 2 }] as OfficeLayout['props'];
  const walked = async (press: boolean) => {
    const run = await runOfficeStage({}, { ...office('glass'), props });
    run.dev.place(3.191, 7.11, 'R');
    run.frames(80);
    key(run, 'keydown', 'KeyD');
    run.frames(2);
    if (press) key(run, 'keydown', 'KeyF');
    run.frames(20);
    return run.dev.stats().me.x;
  };
  const plain = await walked(false);
  assert.ok(plain > 4, String(plain));
  assert.equal(await walked(true), plain);
});

test('the door F offers is one that can be walked through: not a blocked one, not one of the room behind a wall', () => {
  const layout = office('glass'), at = { x: 2.5, z: 5.5 }, out = { x: 2.5, z: 6.5 };
  const beside = (plan: OfficeLayout, from: number, me: { x: number; z: number }, solids: Parameters<typeof buildOfficeGrid>[1] = []) => {
    const grid = buildOfficeGrid(plan, solids);
    return officeSpaceDoorBeside(grid, officeSpaceDoors(grid, plan.wallItems), from, me);
  };
  // from the office to the terrace and back: the front on the other side
  assert.deepEqual([beside(layout, 0, at)?.door.id, beside(layout, 0, at)?.to, beside(layout, 0, at)?.beyond], ['door-1', 1, out]);
  assert.deepEqual([beside(layout, 1, out)?.door.id, beside(layout, 1, out)?.to, beside(layout, 1, out)?.beyond], ['door-1', 0, at]);
  // too far along the wall, too far from it
  assert.equal(beside(layout, 0, { x: 3.8, z: 5.5 }), null);
  assert.equal(beside(layout, 0, { x: 2.5, z: 4.4 }), null);
  // something stands right before the door, on either side of it
  assert.equal(beside(layout, 0, at, [{ x0: 2, z0: 6, x1: 3, z1: 7 }]), null, 'blocked outside');
  assert.equal(beside(layout, 0, { x: 1.9, z: 5.5 }, [{ x0: 2, z0: 5, x1: 3, z1: 6 }]), null, 'blocked inside');
  assert.equal(beside(layout, 0, at, [{ x0: 4, z0: 6, x1: 5, z1: 7 }])?.door.id, 'door-1', 'a thing elsewhere does not matter');
  // a door two cells wide with one of them blocked is still a way out
  const wide: OfficeLayout = { ...layout, wallItems: [{ ...layout.wallItems[0], to: 4 } as OfficeWallItem] };
  assert.equal(beside(wide, 0, { x: 3, z: 5.5 }, [{ x0: 2, z0: 6, x1: 3, z1: 7 }])?.door.id, 'door-1');
  assert.equal(beside(wide, 0, { x: 3, z: 5.5 }, [{ x0: 2, z0: 6, x1: 4, z1: 7 }]), null);
  // two rooms side by side: the door to the terrace is in the left one. In the right one, the wall between them is in the way
  const pair: OfficeLayout = {
    ...layout,
    rooms: [
      { id: 'room-1', name: '왼쪽', rects: [{ x: 0, z: 0, w: 3, d: 6 }], ...ROOM },
      { id: 'room-3', name: '오른쪽', rects: [{ x: 3, z: 0, w: 3, d: 6 }], ...ROOM },
      layout.rooms[1],
    ],
  };
  assert.equal(beside(pair, 0, { x: 2.4, z: 5.5 })?.door.id, 'door-1');
  assert.equal(beside(pair, 0, { x: 3.45, z: 5.5 }), null, 'the neighbour room');
});

// ─── the mouse on a door that is walked through ───

/** The stage's own camera over `me`, turned, and the point (x, y, z) of the room as a click there sends it: where its ray meets the floor, and the ray. */
function clickAt(layout: OfficeLayout, me: { x: number; z: number }, turn: OfficeTurn, view: { tilt: number; fov: number }, x: number, y: number, z: number): { aim: OfficeAim; eye: { x: number; y: number; z: number } } {
  const grid = buildOfficeGrid(layout), pose = officeCameraPose(me, 5, { x0: grid.x0, z0: grid.z0, x1: grid.x0 + grid.w, z1: grid.z0 + grid.d }, view.tilt, view.fov, turn);
  const camera = new PerspectiveCamera(Math.max(2, view.fov), 1.8, pose.near, pose.far);
  camera.position.set(pose.position.x, pose.position.y, pose.position.z);
  camera.lookAt(me.x, 0, me.z);
  camera.updateMatrixWorld();
  const drawn = new Vector3(x, y, z).project(camera), raycaster = new Raycaster();
  raycaster.setFromCamera(new Vector2(drawn.x, drawn.y), camera);
  const { origin, direction } = raycaster.ray, t = -origin.y / direction.y;
  return {
    aim: { x: origin.x + t * direction.x, z: origin.z + t * direction.z, ray: { ox: origin.x, oy: origin.y, oz: origin.z, dx: direction.x, dy: direction.y, dz: direction.z }, turn },
    eye: pose.position,
  };
}

/** What that click aims at among the doors, asked the way the stage asks it: in the frame the room is turned to. */
function doorClicked(layout: OfficeLayout, me: { x: number; z: number }, turn: OfficeTurn, view: { tilt: number; fov: number }, x: number, y: number, z: number): { door: string | null; floor: { x: number; z: number } } {
  const grid = buildOfficeGrid(layout), seen = officeTurnedRoom(grid, layout.wallItems, turn), { aim, eye } = clickAt(layout, me, turn, view, x, y, z);
  const doors = layout.wallItems.filter((item) => item.kind === 'door').map((item) => officeTurnWallItem(turn, { ...item, y1: officeDoorTop(item, layout.wallSkins) }));
  return { door: officeDoorAimed(seen.grid, doors, officeTurnAim(turn, aim), officeTurnPoint(turn, me.x, me.z), officeTurnEye(turn, eye))?.id ?? null, floor: { x: aim.x, z: aim.z } };
}

test('a click on the standing door is a click on the door — wherever the floor seen past it lies, from either side, in every direction and view', () => {
  const layout = office('glass'), grid = buildOfficeGrid(layout), spaces = officeSpaces(grid), doors = officeSpaceDoors(grid, layout.wallItems);
  const sides = [{ space: 0, me: { x: 2.5, z: 5.5 } }, { space: 1, me: { x: 2.5, z: 6.5 } }];
  for (const turn of OFFICE_TURNS) for (const preset of OFFICE_VIEW_PRESETS) for (const { space, me } of sides) {
    const label = `turn ${turn}, ${preset.id}, from the ${space ? 'terrace' : 'office'}`;
    // the lintel, the leaf from top to bottom, the sill
    for (const y of [2.15, 1.6, 1.1, 0.3, 0.02]) assert.equal(doorClicked(layout, me, turn, preset, 2.5, y, 6).door, 'door-1', `${label}: at height ${y}`);
    // standing there, that click goes on to the front on the other side
    const beside = officeSpaceDoorBeside(grid, doors, space, me);
    assert.deepEqual([beside?.door.id, beside?.to, beside?.beyond], ['door-1', 1 - space, { x: 2.5, z: space ? 5.5 : 6.5 }], label);
    // past the jambs it is the wall or the floor, above the lintel what is behind it
    if (turn % 2 === 0) for (const x of [1.8, 3.2]) assert.equal(doorClicked(layout, me, turn, preset, x, 1.1, 6).door, null, `${label}: beside the door at x ${x}`);
    assert.equal(doorClicked(layout, me, turn, preset, 2.5, 4.2, 6).door, null, `${label}: above the door`);
  }
  // why the floor cannot decide: from the office (turn 0) the floor behind the open frame is the office's own — the click read as 'that floor',
  // and from the side the floor past the door lies along the wall, out of the door's reach
  const view = OFFICE_VIEW_DEFAULT, at = (turn: OfficeTurn, y: number) => { const { floor } = doorClicked(layout, sides[0].me, turn, view, 2.5, y, 6); return { space: officeSpaceAt(grid, spaces, floor.x, floor.z), off: Math.abs(floor.x - 2.5) }; };
  assert.equal(at(0, 1.1).space, 0);
  assert.equal(at(2, 1.1).space, 1, 'from behind, the same click sees the terrace floor');
  assert.ok(at(1, 2.15).off > 0.9 && at(3, 2.15).off > 0.9);
  // no ray, no aim
  assert.equal(officeDoorAimed(grid, layout.wallItems, { x: 2.5, z: 6 }, sides[0].me), null);
});

test('of two doors in line the nearer one is clicked; a wall that stands nearer the camera hides the door; a gate in a railing is only as high as the railing', () => {
  const view = OFFICE_VIEW_DEFAULT, second: OfficeWallItem = { id: 'door-2', kind: 'door', side: 'N', line: 6, from: 3, to: 4, y0: 0, y1: 2.2 };
  // turned to the side, the doors stand one behind the other: the ray through the far one low enough passes the near one first
  const two = office('glass', undefined, [second]), me = { x: 2.5, z: 5.5 };
  const ids = ([1, 3] as OfficeTurn[]).map((turn) => ['door-1', 'door-2'].map((_, index) => doorClicked(two, me, turn, view, 2.5 + index, 0.1, 6).door));
  assert.deepEqual(ids.map((pair) => new Set(pair).size), [1, 1], JSON.stringify(ids));
  assert.notEqual(ids[0][0], ids[1][0], 'the nearer of the two is the other one from the other side');
  // side by side, each is its own
  for (const turn of [0, 2] as OfficeTurn[]) assert.deepEqual([2.5, 3.5].map((x) => doorClicked(two, me, turn, view, x, 1.1, 6).door), ['door-1', 'door-2']);
  // a room south of the terrace: its north wall stands between the camera and the foot of the door — until it is lowered for me
  const south: OfficeLayout = { ...office('glass'), rooms: [...office('glass').rooms, { id: 'room-3', name: '남쪽 방', rects: [{ x: 0, z: 8, w: 6, d: 4 }], ...ROOM }] };
  assert.equal(doorClicked(south, { x: 2.5, z: 10.5 }, 0, view, 2.5, 0.2, 6).door, null, 'behind the standing wall');
  assert.equal(doorClicked(south, { x: 2.5, z: 10.5 }, 0, view, 2.5, 2.1, 6).door, 'door-1', 'over that wall');
  assert.equal(doorClicked(south, { x: 2.5, z: 6.5 }, 0, view, 2.5, 0.2, 6).door, 'door-1', 'the wall is lowered: I stand behind it');
  // the height that is drawn
  const [door] = office('glass').wallItems, skin = (kind: OfficeWallSkin['kind'], from: number, to: number): OfficeWallSkin[] => [{ dir: 'h', line: 6, from, to, kind }];
  assert.equal(officeDoorTop(door, undefined), 2.2);
  assert.equal(officeDoorTop(door, skin('frost', 0, 6)), 2.2);
  assert.equal(officeDoorTop(door, skin('rail', 0, 6)), OFFICE_RAIL_HEIGHT);
  assert.equal(officeDoorTop(door, skin('rail', 3, 6)), 2.2, 'a railing that begins beside the door');
  assert.equal(officeDoorTop({ ...door, side: 'W' }, skin('rail', 0, 6)), 2.2, 'a wall the other way');
  const gate = office('glass', 'rail');
  assert.deepEqual([0.4, 1.6].map((y) => doorClicked(gate, me, 0, view, 2.5, y, 6).door), ['door-1', null]);
});

test('the stage asks for the door before it reads the click as floor: to its front, and from beside it on through', () => {
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  // before the floor (of either space); a board, a window and my desk seen past the frame stay what they are
  assert.match(stage, /const standing = this.open \|\| this\.myDeskSeen\(point\) \? null : this\.spaceDoorAimed\(point\);\r?\n\s*if \(standing\) \{\r?\n\s*const beside = this\.doorBeside\(\), spot = beside\?\.door === standing\.door \? beside\.beyond : standing\.front;\r?\n\s*if \(this\.seatId\) this\.standUp\(\);\r?\n\s*this\.walkTo\(spot\.x, spot\.z\);\r?\n\s*return;\r?\n\s*\}[\s\S]{0,400}?if \(this\.scene && !this\.scene\.spaceShows\(point\.x, point\.z\)\) \{/);
  // the ray is read in the frame the room is turned to, against the doors as high as they are drawn
  assert.match(stage, /officeDoorAimed\(seen\.grid, this\.spaceDoorItems\.map\(\(item\) => officeTurnWallItem\(turn, item\)\), officeTurnAim\(turn, point\), officeTurnPoint\(turn, this\.walker\.x, this\.walker\.z\), officeTurnEye\(turn, this\.eye\)\);/);
  assert.match(stage, /this\.spaceDoorItems = items\.filter\(\(item\) => this\.spaceDoors\.some\(\(door\) => door\.id === item\.id\)\)\.map\(\(item\) => \(\{ \.\.\.item, y1: officeDoorTop\(item, skins\) \}\)\);/);
  assert.match(stage, /this\.syncSpaces\(layout\.wallItems, layout\.wallSkins\);/);
  // the hand over it
  assert.match(stage, /\|\| this\.myDeskSeen\(point\) \|\| !!this\.spaceDoorAimed\(point\) \|\| this\.spotAimed\(point\) !== null \|\| this\.thingAimed\(point\) !== null\);/);
});
