import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, PerspectiveCamera } from 'three';
import type { BoxGeometry, Mesh, Object3D } from 'three';
import type { OfficeLayout, OfficeWallItem, OfficeWallSkin } from '../src/shared/officeLayout.ts';
import { buildOfficeGrid, officeHits } from '../src/features/office/domain/officeGrid.ts';
import { officeFAction, officeFPrompt, officeTerraceDoorHides, officeVentAimed } from '../src/features/office/domain/officeInteract.ts';
import type { OfficeFState } from '../src/features/office/domain/officeInteract.ts';
import { OFFICE_WALL_DROP_SECONDS, OFFICE_WALL_HIDE_REACH } from '../src/features/office/domain/officeCamera.ts';
import { officeSpaceDoorBeside, officeSpaceDoors } from '../src/features/office/domain/officeSpaces.ts';
import { OFFICE_DEFAULT_PALETTE, officeArtFromPalette } from '../src/features/office/domain/officeSprite.ts';
import type { OfficeTurn } from '../src/features/office/domain/officeTurn.ts';
import type { OfficeScene } from '../src/features/office/render/OfficeScene.ts';
import { createProbeScene } from './helpers/officeSpaceProbe.ts';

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
  assert.match(stage, /else if \(action\.type === 'walk'\) \{ const door = this\.doorBeside\(\); if \(door\) this\.walkTo\(door\.beyond\.x, door\.beyond\.z\); \}/);
  assert.match(stage, /const walkOut = action\?\.type === 'walk' \? this\.doorBeside\(\) : null;[\s\S]{0,420}?: walkOut \? \{ way: officeSpaceName\(walkOut\.to\) \}/);
  assert.doesNotMatch(stage, /로 가는 문`/);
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
