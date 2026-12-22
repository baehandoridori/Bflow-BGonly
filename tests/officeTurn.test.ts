/**
 * 보는 방향 돌리기(3차 3-6): 사무실을 90도씩 네 방향으로 돌려 본다.
 *
 * 약속 둘. (1) 돌리지 않은 화면은 예전과 한 점도 다르지 않다 — 카메라의 숫자를 고정해 둔다(고치기 전 코드로 낸 값이다).
 * (2) 돌린 화면에서는 '화면에서 본 틀'(세계를 그만큼 돌려 놓은 좌표)로 예전 계산을 그대로 쓴다 — 화면의 위·오른쪽이 걷는 방향이고,
 * 카메라 쪽 벽이 낮은 턱이고, 카메라를 마주 보는 벽의 보드만 그려지고 눌린다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeFacing, OfficeLayout, OfficeWallItem, OfficeWallSide } from '../src/shared/officeLayout.ts';
import { OFFICE_VIEW_PRESETS, officeCameraFocus, officeCameraPose, officeViewFits } from '../src/features/office/domain/officeCamera.ts';
import type { OfficeBounds } from '../src/features/office/domain/officeCamera.ts';
import { buildOfficeGrid, officeHits } from '../src/features/office/domain/officeGrid.ts';
import { officeTurnKey } from '../src/features/office/domain/officeInput.ts';
import { officeBoardAimed, officeBoardInReach, officeVentAimed } from '../src/features/office/domain/officeInteract.ts';
import { officePickWallItem, officeWallSnap } from '../src/features/office/domain/officeRooms.ts';
import type { OfficeAim } from '../src/features/office/domain/officeRooms.ts';
import {
  OFFICE_TURNS, OFFICE_TURN_NORTH, OFFICE_TURN_SECONDS, officeTurn, officeTurnAim, officeTurnBounds, officeTurnEye, officeTurnFacing, officeTurnFacingBack,
  officeTurnPoint, officeTurnPointBack, officeTurnRect, officeTurnSide, officeTurnSideBack, officeTurnWallItem, officeTurnedRoom, parseOfficeTurn,
} from '../src/features/office/domain/officeTurn.ts';
import type { OfficeTurn } from '../src/features/office/domain/officeTurn.ts';
import { officeWallPlan } from '../src/features/office/domain/officeWalls.ts';
import { officeTurnFromPrefs, officeViewFromPrefs, saveOfficeView } from '../src/features/office/officeViewPrefs.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const APP = { half: 332 / 64, aspect: 608 / 332 };
const TURNED: readonly OfficeTurn[] = [1, 2, 3];
const boundsOf = (grid: { x0: number; z0: number; w: number; d: number }): OfficeBounds => ({ x0: grid.x0, z0: grid.z0, x1: grid.x0 + grid.w, z1: grid.z0 + grid.d });

/** The stage's camera for a view and a direction, with me standing at `me` (the same steps as OfficeStage.onFrame once the turn has settled). */
function stageCamera(bounds: OfficeBounds, me: { x: number; z: number }, tilt: number, fov: number, turn: OfficeTurn, size = APP) {
  const focus = officeCameraFocus(bounds, me, size.half, size.aspect, tilt, fov, turn), pose = officeCameraPose(focus, size.half, bounds, tilt, fov, turn);
  const camera = new PerspectiveCamera(30, 1, 1, 500);
  camera.position.set(pose.position.x, pose.position.y, pose.position.z);
  camera.fov = pose.fov; camera.aspect = size.aspect; camera.near = pose.near; camera.far = pose.far;
  camera.updateProjectionMatrix();
  camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
  camera.updateMatrixWorld();
  return { camera, pose, focus };
}

/** What the mouse points at when it is over the place where the world point (x, y, z) is drawn. */
function aimAt(camera: PerspectiveCamera, x: number, y: number, z: number): OfficeAim {
  const drawn = new Vector3(x, y, z).project(camera), raycaster = new Raycaster();
  raycaster.setFromCamera(new Vector2(drawn.x, drawn.y), camera);
  const { origin, direction } = raycaster.ray, t = -origin.y / direction.y;
  return { x: origin.x + t * direction.x, z: origin.z + t * direction.z, ray: { ox: origin.x, oy: origin.y, oz: origin.z, dx: direction.x, dy: direction.y, dz: direction.z } };
}

/** The first office with a window on each of the other three walls too. */
const fourWindows = (): OfficeLayout => ({
  ...DEFAULT_OFFICE_LAYOUT,
  wallItems: [
    ...DEFAULT_OFFICE_LAYOUT.wallItems,
    { id: 'window-e', kind: 'window', side: 'E', line: 16, from: 6, to: 8, y0: 1.05, y1: 2.4 },
    { id: 'window-s', kind: 'window', side: 'S', line: 11, from: 11, to: 13, y0: 1.05, y1: 2.4 },
    { id: 'window-w', kind: 'window', side: 'W', line: 0, from: 6, to: 8, y0: 1.05, y1: 2.4 },
  ],
});

test('a direction is a whole number of quarter turns to the right: folded to 0–3, and only 1 · 2 · 3 are read from what was saved', () => {
  assert.deepEqual(OFFICE_TURNS, [0, 1, 2, 3]);
  assert.deepEqual([-5, -1, 0, 1, 3, 4, 5, 8].map(officeTurn), [3, 3, 0, 1, 3, 0, 1, 0]);
  assert.deepEqual([0.5, NaN, Infinity].map(officeTurn), [0, 0, 0]);
  assert.deepEqual([1, 2, 3].map(parseOfficeTurn), [1, 2, 3]);
  for (const wrong of [0, 4, -1, 1.5, '1', null, undefined, true, {}, [1], NaN]) assert.equal(parseOfficeTurn(wrong), 0, JSON.stringify(wrong));
  assert.deepEqual(OFFICE_TURN_NORTH, { 0: '위', 1: '오른쪽', 2: '아래', 3: '왼쪽' });
  // the sweep is the app's slow motion (260 ms): under the 0.3 s the turn may take
  assert.equal(OFFICE_TURN_SECONDS, 0.26);
});

test('points turn in whole numbers and come back; sides and facings follow the same quarter turns', () => {
  // turned once to the right, north is on the right of the screen: the camera stands in the east and looks west
  assert.deepEqual([0, 1, 2, 3].map((turn) => officeTurnPoint(turn as OfficeTurn, 3, -7)), [{ x: 3, z: -7 }, { x: 7, z: 3 }, { x: -3, z: 7 }, { x: -7, z: -3 }]);
  for (const turn of OFFICE_TURNS) {
    for (const [x, z] of [[0, 0], [5, 0], [0, 5], [-2.5, 7.25], [16, 11]]) {
      const seen = officeTurnPoint(turn, x, z), back = officeTurnPointBack(turn, seen.x, seen.z);
      assert.ok(Object.is(back.x, x) && Object.is(back.z, z), `${turn}: ${x}, ${z} comes back as ${back.x}, ${back.z}`);
      assert.ok(!Object.is(seen.x, -0) && !Object.is(seen.z, -0), 'no negative zero (it would show in a saved number or a cell key)');
    }
    for (const side of ['N', 'E', 'S', 'W'] as OfficeWallSide[]) assert.equal(officeTurnSideBack(turn, officeTurnSide(turn, side)), side);
    for (const dir of ['U', 'R', 'D', 'L'] as OfficeFacing[]) assert.equal(officeTurnFacingBack(turn, officeTurnFacing(turn, dir)), dir);
  }
  // which wall faces the camera (the far wall, drawn tall with its boards) and which is on the camera's side (the kerb)
  assert.deepEqual(OFFICE_TURNS.map((turn) => officeTurnSideBack(turn, 'N')), ['N', 'W', 'S', 'E']);
  assert.deepEqual(OFFICE_TURNS.map((turn) => officeTurnSideBack(turn, 'S')), ['S', 'E', 'N', 'W']);
  // walking up the screen, and to its right, in the world
  assert.deepEqual(OFFICE_TURNS.map((turn) => officeTurnPointBack(turn, 0, -1)), [{ x: 0, z: -1 }, { x: -1, z: 0 }, { x: 0, z: 1 }, { x: 1, z: 0 }]);
  assert.deepEqual(OFFICE_TURNS.map((turn) => officeTurnPointBack(turn, 1, 0)), [{ x: 1, z: 0 }, { x: 0, z: -1 }, { x: -1, z: 0 }, { x: 0, z: 1 }]);
  // somebody who looks north shows the back at first, then the right side, the face, the left side
  assert.deepEqual(OFFICE_TURNS.map((turn) => officeTurnFacing(turn, 'U')), ['U', 'R', 'D', 'L']);
  // standing up from a chair faces the screen: which way that is in the world
  assert.deepEqual(OFFICE_TURNS.map((turn) => officeTurnFacingBack(turn, 'D')), ['D', 'R', 'U', 'L']);
});

test('not turned, every helper hands back what it was given — the same object', () => {
  const bounds = { x0: 0, z0: 0, x1: 16, z1: 11 }, rect = { x: 1, z: 2, w: 3, d: 4 }, eye = { x: 1, y: 2, z: 3 };
  const item = DEFAULT_OFFICE_LAYOUT.wallItems[0], aim: OfficeAim = { x: 1, z: 2, ray: { ox: 0, oy: 9, oz: 9, dx: 0, dy: -1, dz: -1 } };
  assert.equal(officeTurnBounds(0, bounds), bounds);
  assert.equal(officeTurnRect(0, rect), rect);
  assert.equal(officeTurnWallItem(0, item), item);
  assert.equal(officeTurnAim(0, aim), aim);
  assert.equal(officeTurnEye(0, eye), eye);
  assert.equal(officeTurnEye(2, null), null);
  assert.deepEqual(officeTurnPoint(0, 3, -7), { x: 3, z: -7 });
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, []), seen = officeTurnedRoom(grid, DEFAULT_OFFICE_LAYOUT.wallItems, 0);
  assert.equal(seen.grid, grid);
  assert.equal(seen.wallItems, DEFAULT_OFFICE_LAYOUT.wallItems);
});

test('a place on a wall turns with the room: the side, the line and the span; everything else on it is kept', () => {
  const board = { id: 'whiteboard-1', kind: 'whiteboard', side: 'N', line: 0, from: 5, to: 10, y0: 0.6, y1: 2.8, later: { glass: 0.4 } } as unknown as OfficeWallItem;
  assert.deepEqual(TURNED.map((turn) => { const { side, line, from, to } = officeTurnWallItem(turn, board); return { side, line, from, to }; }), [
    { side: 'E', line: 0, from: 5, to: 10 }, { side: 'S', line: 0, from: -10, to: -5 }, { side: 'W', line: 0, from: -10, to: -5 },
  ]);
  const east = { side: 'E', line: 16, from: 6, to: 8 } as const;
  assert.deepEqual(TURNED.map((turn) => officeTurnWallItem(turn, east)), [
    { side: 'S', line: 16, from: -8, to: -6 }, { side: 'W', line: -16, from: -8, to: -6 }, { side: 'N', line: -16, from: 6, to: 8 },
  ]);
  for (const turn of TURNED) {
    const seen = officeTurnWallItem(turn, board) as unknown as Record<string, unknown>;
    assert.deepEqual([seen.id, seen.kind, seen.y0, seen.y1, seen.later], ['whiteboard-1', 'whiteboard', 0.6, 2.8, { glass: 0.4 }]);
    // …and comes back
    for (const item of fourWindows().wallItems) assert.deepEqual(officeTurnWallItem(officeTurn(4 - turn), officeTurnWallItem(turn, item)), item, `${turn}: ${item.id}`);
    // a span handed over backwards (the middle of a narrow thing, officePickWallItem) keeps its two ends apart by the same amount
    const narrow = officeTurnWallItem(turn, { side: 'N' as OfficeWallSide, line: 3, from: 5.5, to: 4.5 });
    assert.equal(Math.abs(narrow.to - narrow.from), 1);
    assert.deepEqual(officeTurnWallItem(officeTurn(4 - turn), narrow), { side: 'N', line: 3, from: 5.5, to: 4.5 });
  }
  // a door is written on the north or the west of the wall it stands in (shared/officeLayout): turned, it still is
  const door = { id: 'door-1', kind: 'door', side: 'N', line: -1, from: 12, to: 13, y0: 0, y1: 2.2 } as OfficeWallItem;
  assert.deepEqual(TURNED.map((turn) => officeTurnWallItem(turn, door).side), ['W', 'N', 'W']);
  assert.deepEqual(TURNED.map((turn) => officeTurnWallItem(turn, { ...door, side: 'W' }).side), ['N', 'W', 'N']);
});

test('the room turned as the screen sees it: the same rooms in the same order, the same floor and walls, only the places turn', () => {
  const saved = JSON.parse(read('tests/fixtures/office/layout-split-rooms-2026-12.json')) as { layout: OfficeLayout };
  const layout = saved.layout, grid = buildOfficeGrid(layout, []);
  for (const turn of TURNED) {
    const seen = officeTurnedRoom(grid, layout.wallItems, turn);
    assert.equal(seen.turn, turn);
    assert.deepEqual(seen.grid.rooms.map((room) => [room.id, room.name, room.floor, room.wall]), grid.rooms.map((room) => [room.id, room.name, room.floor, room.wall]));
    assert.deepEqual(seen.wallItems.map((item) => [item.id, item.kind, item.y0, item.y1]), layout.wallItems.map((item) => [item.id, item.kind, item.y0, item.y1]));
    assert.deepEqual(boundsOf(seen.grid), officeTurnBounds(turn, boundsOf(grid)));
    // the same floor: a place is floor, wall or outside in the turned room exactly when it is in the world
    let floor = 0;
    for (let z = grid.z0 - 0.75; z < grid.z0 + grid.d + 1; z += 0.5) for (let x = grid.x0 - 0.75; x < grid.x0 + grid.w + 1; x += 0.5) {
      const at = officeTurnPoint(turn, x, z), here = officeHits(grid, x, z);
      assert.equal(officeHits(seen.grid, at.x, at.z), here, `${turn}: (${x}, ${z})`);
      if (!here) floor++;
    }
    assert.ok(floor > 500, `${floor}`);
    // the same outer walls, each on the side the screen sees it on
    const length = (walls: typeof grid.walls, side: OfficeWallSide) => walls.filter((run) => run.side === side && run.other < 0).reduce((sum, run) => sum + run.to - run.from, 0);
    for (const side of ['N', 'E', 'S', 'W'] as OfficeWallSide[]) assert.equal(length(seen.grid.walls, officeTurnSide(turn, side)), length(grid.walls, side), `${turn}: the ${side} outer walls`);
    // the kerb is the outer wall on the camera's side, in every direction
    const plan = officeWallPlan(seen.grid, seen.wallItems), kerbs = plan.pieces.filter((piece) => piece.style === 'curb');
    assert.ok(kerbs.length > 0 && kerbs.every((piece) => piece.alongX && piece.outer && piece.run.side === 'S'), `${turn}: ${kerbs.length} kerbs`);
  }
});

test('the default direction is the camera it always was: the numbers of the default view and the flat view, and the turn left out or 0 is the same call', () => {
  // (taken from the code before the direction could be turned: Hansol's office, me at the first place, the app at 1280×720)
  const bounds = { x0: -15, z0: -15, x1: 21, z1: 13 }, me = { x: 7.5, z: 8.5 };
  const focus = officeCameraFocus(bounds, me, APP.half, APP.aspect, 50, 26);
  assert.deepEqual(focus, { x: 7.5, z: 7.927151851466324 });
  assert.deepEqual(officeCameraPose(focus, APP.half, bounds, 50, 26), {
    position: { x: 7.5, y: 17.21265943699634, z: 22.370288036630082 }, target: { x: 7.5, y: 0, z: 7.927151851466324 }, fov: 26, near: 14.235757336868879, far: 39.498674507738414,
  });
  assert.deepEqual(officeCameraPose(officeCameraFocus(bounds, me, APP.half, APP.aspect, 62, 0), APP.half, bounds, 62, 0), {
    position: { x: 7.5, y: 262.4046749062077, z: 147.30185993102498 }, target: { x: 7.5, y: 0, z: 7.778819371330151 }, fov: 2, near: 289.35627060315494, far: 310.17957684031467,
  });
  for (const preset of OFFICE_VIEW_PRESETS) for (const at of [me, { x: -14, z: -14 }, { x: 20.5, z: 12.5 }, { x: 3, z: 0.5 }]) {
    const plain = officeCameraFocus(bounds, at, APP.half, APP.aspect, preset.tilt, preset.fov);
    assert.deepEqual(officeCameraFocus(bounds, at, APP.half, APP.aspect, preset.tilt, preset.fov, 0), plain);
    assert.deepEqual(officeCameraPose(plain, APP.half, bounds, preset.tilt, preset.fov, 0), officeCameraPose(plain, APP.half, bounds, preset.tilt, preset.fov));
    assert.equal(officeViewFits(bounds, APP.half, APP.aspect, preset.tilt, preset.fov, 0), officeViewFits(bounds, APP.half, APP.aspect, preset.tilt, preset.fov));
    // the camera stands due south of what it looks at — the sprite shader's old line is the one that runs (officeViewVerify)
    const { camera } = stageCamera(bounds, at, preset.tilt, preset.fov, 0), v = camera.matrixWorldInverse.elements;
    assert.ok(v[2] === 0 && v[10] > 0, `${preset.id}: ${v[2]}, ${v[10]}`);
  }
  // the stage and the scene take the old path when the direction is 0
  const stage = read('src/features/office/render/OfficeStage.ts'), scene = read('src/features/office/render/OfficeScene.ts');
  assert.match(stage, /const input = dashing && pressed\.x === 0 && pressed\.z === 0 \? OFFICE_FACING_STEP\[this\.walker\.dir\]\s*: this\.firstPerson \? terraceWalkInput\(this\.firstPerson, pressed\)\s*: this\.builtTurn === 0 \? pressed : officeTurnPointBack\(this\.builtTurn, pressed\.x, pressed\.z\);/);
  assert.match(scene, /const at = this\.turn === 0 \? me : officeTurnPoint\(this\.turn, me\.x, me\.z\), from = eye \? officeTurnEye\(this\.turn, eye\) : eye;/);
  assert.match(scene, /officeWalkerFrame\(this\.turn === 0 \? walker : \{ \.\.\.walker, dir: officeTurnFacing\(this\.turn, walker\.dir\) \}\)/);
  // standing up (with 3-3's sofas and benches): a seat that faces somewhere lets me out in front of it, wherever the camera is;
  // a chair or a stool lets me out towards the bottom of the screen — south, as before, when the view is not turned
  assert.match(stage, /const seat = this\.seatOf\(this\.seatId\), faced = seat\?\.open && seat\.face \? seat\.face : null;\r?\n\s*const step = faced \? OFFICE_FACING_STEP\[faced\] : officeTurnPointBack\(this\.builtTurn, 0, 1\);/);
  assert.match(stage, /walker\.dir = faced \?\? officeTurnFacingBack\(this\.builtTurn, 'D'\);/);
  assert.deepEqual(officeTurnPointBack(0, 0, 1), { x: 0, z: 1 });
  assert.equal(officeTurnFacingBack(0, 'D'), 'D');
});

test('turned, the camera is the same camera seen from the turned room: up the screen is the far wall, I stay on screen, and everything is between near and far', () => {
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, []), bounds = boundsOf(grid);
  for (const turn of OFFICE_TURNS) for (const preset of OFFICE_VIEW_PRESETS) for (const me of [{ x: 7.5, z: 6.5 }, { x: 0.5, z: 0.5 }, { x: 15.5, z: 10.5 }, { x: 0.5, z: 10.5 }, { x: 15.5, z: 0.5 }]) {
    const label = `turn ${turn}, ${preset.id}, me at ${me.x}, ${me.z}`;
    // the definition: the focus is the default direction's focus in the turned room, brought back
    const seenMe = officeTurnPoint(turn, me.x, me.z), seenFocus = officeCameraFocus(officeTurnBounds(turn, bounds), seenMe, APP.half, APP.aspect, preset.tilt, preset.fov);
    const { camera, pose, focus } = stageCamera(bounds, me, preset.tilt, preset.fov, turn);
    assert.deepEqual(focus, officeTurnPointBack(turn, seenFocus.x, seenFocus.z), label);
    const on = (x: number, y: number, z: number) => new Vector3(x, y, z).project(camera);
    const here = on(me.x, 0, me.z), up = officeTurnPointBack(turn, 0, -1), right = officeTurnPointBack(turn, 1, 0);
    assert.ok(Math.abs(here.x) <= 1 && Math.abs(here.y) <= 1, `${label}: I am at ${here.x}, ${here.y} of the screen`);
    const above = on(me.x + up.x, 0, me.z + up.z), beside = on(me.x + right.x, 0, me.z + right.z);
    assert.ok(above.y > here.y + 0.05 && beside.x > here.x + 0.05, `${label}: a step up the screen is at ${above.y - here.y}, a step right at ${beside.x - here.x}`);
    // a line across the screen stays level, a line up it stays upright at the middle of the screen
    assert.ok(Math.abs(beside.y - here.y) < 1e-9, `${label}: a step to the right moves ${beside.y - here.y} up`);
    const mid = on(pose.target.x, 0, pose.target.z), midUp = on(pose.target.x + up.x, 0, pose.target.z + up.z);
    assert.ok(Math.abs(mid.x) < 1e-9 && Math.abs(midUp.x) < 1e-9, label);
    // the whole office (floor to the top of the walls) is between the near and the far limit
    for (const x of [bounds.x0, bounds.x1]) for (const z of [bounds.z0, bounds.z1]) for (const y of [0, 3]) {
      const depth = -new Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse).z;
      assert.ok(depth >= pose.near - 1e-6 && depth <= pose.far + 1e-6, `${label}: (${x}, ${y}, ${z}) is ${depth} away, limits ${pose.near}–${pose.far}`);
    }
  }
});

test('while it turns the camera swings round what it looks at: the same height and distance all the way, and it arrives exactly at the next direction', () => {
  const bounds = { x0: 0, z0: 0, x1: 16, z1: 11 }, focus = { x: 7.5, z: 5.5 };
  for (const preset of OFFICE_VIEW_PRESETS) {
    const from = officeCameraPose(focus, APP.half, bounds, preset.tilt, preset.fov, 0), reach = Math.hypot(from.position.x - focus.x, from.position.z - focus.z);
    let last = from.position;
    for (let quarter = 0.05; quarter < 4; quarter += 0.05) {
      const pose = officeCameraPose(focus, APP.half, bounds, preset.tilt, preset.fov, quarter);
      assert.ok(Math.abs(pose.position.y - from.position.y) < 1e-9 && Math.abs(Math.hypot(pose.position.x - focus.x, pose.position.z - focus.z) - reach) < 1e-9, `${preset.id} at ${quarter}`);
      assert.ok(pose.fov === from.fov && pose.near > 0 && pose.far > pose.near, `${preset.id} at ${quarter}`);
      // no jump on the way: each twentieth of a quarter turn moves the camera by the same small arc
      assert.ok(Math.hypot(pose.position.x - last.x, pose.position.z - last.z) < reach * 0.09, `${preset.id} at ${quarter}`);
      last = pose.position;
    }
    for (const turn of TURNED) {
      const settled = officeCameraPose(focus, APP.half, bounds, preset.tilt, preset.fov, turn), nearly = officeCameraPose(focus, APP.half, bounds, preset.tilt, preset.fov, turn - 1e-7);
      assert.ok(Math.hypot(settled.position.x - nearly.position.x, settled.position.z - nearly.position.z) < 1e-4, `${preset.id}: arriving at ${turn}`);
      // settled, the camera stands exactly on the room's axis (the dots do not shimmer)
      const side = officeTurnPointBack(turn, 0, 1);
      assert.ok(side.x === 0 ? settled.position.x === focus.x : settled.position.z === focus.z, `${preset.id}: settled at ${turn}`);
    }
  }
  const stage = read('src/features/office/render/OfficeStage.ts');
  // the stage: a quarter turn the short way, eased, at once when motion is reduced; the walls are rebuilt for the nearest direction
  assert.match(stage, /import \{[^}]*OFFICE_TURN_SECONDS[^}]*\} from '\.\.\/domain\/officeTurn';/);
  assert.match(stage, /this\.swingT = this\.snapTurn \|\| this\.reduce \? 1 : Math\.min\(1, this\.swingT \+ Math\.max\(0, dt\) \/ OFFICE_TURN_SECONDS\);/);
  assert.match(stage, /const near = officeTurn\(Math\.round\(this\.yaw\)\);\r?\n\s*if \(near !== this\.builtTurn\) this\.buildTurn\(near\);/);
  assert.match(stage, /const pose = walk \? terraceWalkPose\(walk, this\.walker, aspect, lift\)\s+: officeCameraPose\(this\.focus, halfHeight, bounds, turned\.tilt, turned\.fov, this\.yaw\);/);
  // nothing is drawn after it has arrived: the frame that moved it asks for one drawing, and the loop rests like after any other change
  assert.match(stage, /const swinging = !walk && this\.yaw !== this\.yawGoal;\r?\n\s*if \(swung\) this\.mustDraw = true;/);
  assert.match(stage, /if \(swinging\) this\.busy = true;\r?\n\s*this\.loop\?\.setStill\(!this\.busy\);/);
});

test('boards: only the ones on the wall that faces the camera are pressed; F reaches a board whichever way the screen is turned', () => {
  const layout = fourWindows(), grid = buildOfficeGrid(layout, []), bounds = boundsOf(grid), items = layout.wallItems;
  const board = items.find((item) => item.id === 'whiteboard-1')!, me = { x: 7.5, z: 2.2 };
  for (const turn of OFFICE_TURNS) for (const preset of OFFICE_VIEW_PRESETS) {
    const label = `turn ${turn}, ${preset.id}`, { camera, pose } = stageCamera(bounds, me, preset.tilt, preset.fov, turn), seen = officeTurnedRoom(grid, items, turn);
    const pressed = (x: number, y: number, z: number) => officeBoardAimed(seen.grid, seen.wallItems, officeTurnAim(turn, aimAt(camera, x, y, z)), officeTurnPoint(turn, me.x, me.z), officeTurnEye(turn, pose.position))?.id ?? null;
    for (const fx of [0.1, 0.5, 0.9]) for (const fy of [0.2, 0.5, 0.8]) {
      const got = pressed(board.from + (board.to - board.from) * fx, board.y0 + (board.y1 - board.y0) * fy, 0.06);
      assert.equal(got, turn === 0 ? 'whiteboard-1' : null, `${label}: the board at ${fx}, ${fy}`);
    }
    // F is about where I stand, not about the screen
    assert.equal(officeBoardInReach(grid, items, me, pose.position)?.id, 'whiteboard-1', label);
  }
  const stage = read('src/features/office/render/OfficeStage.ts');
  assert.match(stage, /const board = seated \|\| editing \? null : officeBoardInReach\(this\.grid, deco\.layout\.wallItems, this\.walker, this\.eye\);/);
});

test('windows: pressed where they are drawn in every direction — on the far wall, and on the kerb on the camera\'s side', () => {
  const layout = fourWindows(), grid = buildOfficeGrid(layout, []), bounds = boundsOf(grid), items = layout.wallItems;
  const OUT: Record<OfficeWallSide, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
  const windows: Record<OfficeWallSide, { id: string; x: number; z: number; me: { x: number; z: number } }> = {
    N: { id: 'window-1', x: 15.3, z: 0, me: { x: 14.5, z: 3.5 } }, E: { id: 'window-e', x: 16, z: 7, me: { x: 12.5, z: 7.5 } },
    S: { id: 'window-s', x: 12, z: 11, me: { x: 11.5, z: 8.5 } }, W: { id: 'window-w', x: 0, z: 7, me: { x: 3.5, z: 7.5 } },
  };
  for (const turn of OFFICE_TURNS) for (const preset of OFFICE_VIEW_PRESETS) {
    const seen = officeTurnedRoom(grid, items, turn);
    const pressed = (me: { x: number; z: number }, x: number, y: number, z: number) => {
      const { camera, pose } = stageCamera(bounds, me, preset.tilt, preset.fov, turn);
      return officeVentAimed(seen.grid, seen.wallItems, officeTurnAim(turn, aimAt(camera, x, y, z)), officeTurnPoint(turn, me.x, me.z), officeTurnEye(turn, pose.position))?.id ?? null;
    };
    const far = windows[officeTurnSideBack(turn, 'N')], kerbSide = officeTurnSideBack(turn, 'S'), kerb = windows[kerbSide];
    assert.equal(pressed(far.me, far.x, 1.7, far.z), far.id, `turn ${turn}, ${preset.id}: the window on the far wall`);
    // the strip of glass lies on top of the kerb, outside the wall's line
    assert.equal(pressed(kerb.me, kerb.x + OUT[kerbSide][0] * 0.15, 0.44, kerb.z + OUT[kerbSide][1] * 0.15), kerb.id, `turn ${turn}, ${preset.id}: the window on the kerb`);
    // the floor in the middle of the room is nobody's window
    assert.equal(pressed({ x: 7.5, z: 5.5 }, 7.5, 0, 5.5), null);
  }
});

test('decorating: a thing goes on the wall the mouse points at, and the thing under the mouse is picked, in every direction', () => {
  const layout = fourWindows(), grid = buildOfficeGrid(layout, []), bounds = boundsOf(grid);
  const spots: Record<OfficeWallSide, { x: number; z: number; me: { x: number; z: number } }> = {
    N: { x: 1.3, z: 0, me: { x: 3.5, z: 3.5 } }, W: { x: 0, z: 2.5, me: { x: 3.5, z: 3.5 } }, S: { x: 3.5, z: 11, me: { x: 4.5, z: 7.5 } }, E: { x: 16, z: 2.5, me: { x: 12.5, z: 3.5 } },
  };
  for (const turn of OFFICE_TURNS) for (const preset of OFFICE_VIEW_PRESETS) {
    const side = officeTurnSideBack(turn, 'N'), spot = spots[side], label = `turn ${turn}, ${preset.id}`;
    const { camera } = stageCamera(bounds, spot.me, preset.tilt, preset.fov, turn), aim: OfficeAim = aimAt(camera, spot.x, 1.7, spot.z);
    if (turn !== 0) aim.turn = turn;
    // the far wall: the window lands on that wall of the world, round the place that was pointed at
    const snapped = officeWallSnap(grid, 'window', 2, aim), along = side === 'N' || side === 'S' ? spot.x : spot.z;
    assert.ok(snapped, `${label}: nothing on the ${side} wall`);
    assert.deepEqual([snapped!.side, snapped!.line], [side, side === 'N' || side === 'S' ? spot.z : spot.x], label);
    assert.ok(snapped!.from <= along && snapped!.to >= along && snapped!.to - snapped!.from === 2, `${label}: ${snapped!.from}–${snapped!.to} round ${along}`);
    // the window that hangs on the far wall is the one picked when its glass is pointed at
    const hung = layout.wallItems.find((item) => item.kind === 'window' && item.side === side)!, flat = side === 'N' || side === 'S';
    const mid = (hung.from + hung.to) / 2, at = flat ? { x: mid, z: hung.line } : { x: hung.line, z: mid };
    const pick: OfficeAim = aimAt(stageCamera(bounds, spot.me, preset.tilt, preset.fov, turn).camera, at.x, 1.7, at.z);
    if (turn !== 0) pick.turn = turn;
    assert.equal(officePickWallItem(layout.wallItems, pick)?.id, hung.id, label);
  }
  const stage = read('src/features/office/render/OfficeStage.ts');
  assert.match(stage, /if \(this\.builtTurn !== 0\) aim\.turn = this\.builtTurn;/);
});

test('Q and E turn the view: once per press, never with a modifier (but Shift, which is running), and never while the key repeats', () => {
  const key = (code: string, more: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat', boolean>> = {}) =>
    officeTurnKey({ code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...more } as never);
  assert.deepEqual([key('KeyQ'), key('KeyE'), key('KeyW'), key('KeyR'), key('ArrowLeft')], [-1, 1, null, null, null]);
  for (const held of ['ctrlKey', 'metaKey', 'altKey', 'repeat'] as const) assert.deepEqual([key('KeyQ', { [held]: true }), key('KeyE', { [held]: true })], [null, null], held);
  assert.deepEqual([key('KeyQ', { shiftKey: true }), key('KeyE', { shiftKey: true })], [-1, 1]);
  const stage = read('src/features/office/render/OfficeStage.ts');
  // the stage: after the keys that already had a meaning, before the move keys; not while a panel is open or a field is typed in (the
  // lines above it return first)
  const at = stage.indexOf("if (event.code === 'KeyQ' || event.code === 'KeyE') {");
  assert.ok(at > 0 && at < stage.indexOf('if (!isOfficeMoveCode(event.code)) return;', at) && at - stage.lastIndexOf('private readonly onKeyDown = (event: KeyboardEvent)', at) < 6000);
  assert.match(stage.slice(at, at + 400), /const swing = officeTurnKey\(event\);\r?\n\s*if \(swing !== null\) \{\s*event\.preventDefault\(\);\s*if \(this\.firstPerson\) \{ this\.firstPerson\.yaw -= swing; this\.wake\(\); \}\s*else this\.turnBy\(swing\);\s*\}\s*return;/);
});

test('the direction is kept with the view on this PC: an optional field, written only when turned, and a version that does not know it reads the rest', async () => {
  let file: Record<string, unknown> | null = { theme: 'dark', officeView: { tilt: 50, fov: 26 } };
  const bridge = { load: async () => file, save: async (next: Record<string, unknown>) => { file = JSON.parse(JSON.stringify(next)); return true; } };
  assert.equal(officeTurnFromPrefs(file), 0);
  // not turned: the file is written exactly as it was before there was a direction
  assert.equal(await saveOfficeView(bridge, { tilt: 62, fov: 0, turn: 0 }), true);
  assert.equal(JSON.stringify(file), '{"theme":"dark","officeView":{"tilt":62,"fov":0}}');
  assert.equal(await saveOfficeView(bridge, { tilt: 62, fov: 0 }), true);
  assert.equal(JSON.stringify(file), '{"theme":"dark","officeView":{"tilt":62,"fov":0}}');
  for (const turn of TURNED) {
    assert.equal(await saveOfficeView(bridge, { tilt: 62, fov: 0, turn }), true);
    assert.equal(JSON.stringify(file), `{"theme":"dark","officeView":{"tilt":62,"fov":0,"turn":${turn}}}`);
    assert.equal(officeTurnFromPrefs(file), turn);
    // the reader of the version that is out (it has not changed: it takes the tilt and the perspective and nothing else)
    assert.deepEqual(officeViewFromPrefs(file), { tilt: 62, fov: 0 });
  }
  // turned back: the field goes away again
  assert.equal(await saveOfficeView(bridge, { tilt: 62, fov: 0, turn: 0 }), true);
  assert.equal(JSON.stringify(file), '{"theme":"dark","officeView":{"tilt":62,"fov":0}}');
  // a wrong value drops that field only
  for (const wrong of [0, 4, -1, 1.5, '2', null, {}, [2]]) {
    assert.equal(officeTurnFromPrefs({ officeView: { tilt: 40, fov: 46, turn: wrong } }), 0, JSON.stringify(wrong));
    assert.deepEqual(officeViewFromPrefs({ officeView: { tilt: 40, fov: 46, turn: wrong } }), { tilt: 40, fov: 46 });
    assert.equal(await saveOfficeView(bridge, { tilt: 40, fov: 46, turn: wrong as never }), true);
    assert.equal(JSON.stringify(file), '{"theme":"dark","officeView":{"tilt":40,"fov":46}}');
  }
  for (const broken of [null, undefined, {}, { officeView: null }, { officeView: 'x' }, { officeView: [1, 2, 3] }]) assert.equal(officeTurnFromPrefs(broken as never), 0);
  // the reader of the released version is the one in domain/officeCamera — untouched by this change (it reads two numbers by name)
  const camera = read('src/features/office/domain/officeCamera.ts');
  assert.match(camera, /export function parseOfficeViewAngle\(value: unknown\): OfficeViewAngle \{/);
  // the screen: the direction read with the view, kept with it, and handed to the stage
  const view = read('src/features/office/OfficeView.tsx');
  assert.match(view, /officeTurnFromPrefs\(prefs\)/);
  assert.match(view, /viewTurn: viewTurnRef\.current, onViewTurn: keepViewTurn/);
  // the layout and the art files do not know the direction
  for (const path of ['src/shared/officeLayout.ts', 'src/shared/officeArt.ts', 'src/features/office/domain/officeDecoStore.ts']) assert.doesNotMatch(read(path), /officeTurn|OfficeTurn/, path);
});

test('the view panel: two buttons that turn, where north is in words and as a mark, and "처음으로" brings the direction back too', () => {
  const panel = read('src/features/office/ui/OfficeViewPanel.tsx'), css = read('src/features/office/office.css');
  assert.match(panel, /<button type="button" className="office-deco-btn" aria-keyshortcuts="Q" onClick=\{\(\) => onTurn\(officeTurn\(turn - 1\)\)\}>왼쪽으로 <kbd>Q<\/kbd><\/button>/);
  assert.match(panel, /<button type="button" className="office-deco-btn" aria-keyshortcuts="E" onClick=\{\(\) => onTurn\(officeTurn\(turn \+ 1\)\)\}>오른쪽으로 <kbd>E<\/kbd><\/button>/);
  // the words are what a screen reader hears when it changes; the mark is for the eye only
  assert.match(panel, /<span className="office-view-north" role="status">북쪽이 \{OFFICE_TURN_NORTH\[turn\]\}<\/span>/);
  assert.match(panel, /<span className="office-view-compass" aria-hidden="true"><i style=\{\{ transform: `rotate\(\$\{turn \* 90\}deg\)` \}\} \/><\/span>/);
  // (the button is the stage's middle button too: one function that brings the angle, the direction and the distance back — tests/officeViewMouse.test.ts)
  assert.match(panel, /isDefault = officeViewSame\(angle, OFFICE_VIEW_DEFAULT\) && turn === 0 && near === 0;/);
  assert.match(panel, /onClick=\{onReset\}>처음으로<\/button>/);
  assert.match(read('src/features/office/OfficeView.tsx'), /if \(back\.turn !== null\) changeViewTurn\(back\.turn\);/);
  // the app's own colours (they follow the light and the dark theme), and the row does not wrap in the narrow panel
  assert.match(css, /\.office-view-compass \{[^}]*border:1px solid rgb\(var\(--color-bg-border\)\)/);
  assert.match(css, /\.office-view-compass > i::before \{[^}]*rgb\(var\(--color-accent\)\)/);
  assert.match(css, /\.office-view-north \{ color:rgb\(var\(--color-text-secondary\)\);/);
});
