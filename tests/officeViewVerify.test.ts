/**
 * 시점 조절(2차 2-2)을 따로 검증하며 깨뜨린 것들 — 가장 작은 재현과, 고친 뒤의 약속.
 * 화면 밖 창에서 그려진 점을 세어 찾았고(캐릭터를 한 가지 색으로 칠해 보이는 넓이를 잼, 그려진 보드를 눌러 봄), 여기서는 같은
 * 자리를 숫자로 다시 세운다.
 *
 *  1) 위에서 내려다보며 원근을 세게 주면(기울기 + 화각의 절반 > 90도) 카메라가 화면에 보이는 바닥의 북쪽으로 넘어갔다: 남쪽 방의
 *     벽이 보는 사람 쪽으로 누워 그 앞에 선 캐릭터의 다리를 덮었고(80/60 에서 60%만 보임) 그 벽은 내려가지 않았다.
 *  2) 벽이 내려가는 거리를 벽 선에서 쟀다: 벽 두께만큼의 구간에서 벽이 선 채로 발목이 벽 꼭대기에 가려졌다(기본 시점에서도 13%).
 *  3) 세워 그리는 그림(사람·화분)의 가려짐을 '발밑에 선 판'으로 계산하는데, 그 판의 키를 기울기 하나로 정했고 그 값도 기울기
 *     70도 남짓에서 멈췄다: 벽 바로 앞에 선 사람의 허리께가 뒤의 벽에 묻혔다 — 80/0 에서 19%, 원근이 세면 화면 아래쪽에서
 *     62/60 에 24%(기본 원근으로도 기울기 62 부터). 이제 점마다 시선이 그 판과 만나는 자리의 깊이를 쓴다.
 *  4) 보드를 누르는 자리를 벽 선에서 쟀다: 그림은 벽의 앞면에 있어서 위에서 볼수록 어긋났다 — 방 사이 벽의 보드는 80/0 에서 그림의
 *     아래 60% 가 눌리지 않고 그림 위의 빈 벽이 눌렸다. 패널이 자라나는 자리(화면의 네모)도 원근이 세면 판보다 좁았다.
 *  5) 남쪽 턱의 창문(턱 위의 유리 띠)을 누르는 자리를 '벽 선에 세운 면의 0.6칸'으로 쟀다: 기본 시점에 맞춘 값이라, 위에서 볼수록
 *     그려진 띠에서 벗어났고(62/60 과 기울기 70 위로는 띠 전체가 안 눌림) 옆에서 볼수록 그 앞의 바닥을 먹었다(기울기 30 에서 한 칸).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import { OFFICE_WALL_HEIGHT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeWallItem } from '../src/shared/officeLayout.ts';
import {
  OFFICE_VIEW_DEFAULT, OFFICE_VIEW_FOV, OFFICE_VIEW_PRESETS, OFFICE_VIEW_TILT, officeCameraFocus, officeCameraPose, officeFloorPoint,
  officeScreenPoint, officeWallHides,
} from '../src/features/office/domain/officeCamera.ts';
import type { OfficeBounds } from '../src/features/office/domain/officeCamera.ts';
import { buildOfficeGrid, officeHits } from '../src/features/office/domain/officeGrid.ts';
import { officeBoardAimed, officeBoardFaceZ, officeVentAimed } from '../src/features/office/domain/officeInteract.ts';
import { officePortals, officeSpaceAt, officeSpaceBounds, officeSpaceDoors, officeSpaces } from '../src/features/office/domain/officeSpaces.ts';
import { OFFICE_TURNS, officeTurnBounds, officeTurnEye, officeTurnPointBack, officeTurnedRoom } from '../src/features/office/domain/officeTurn.ts';
import type { OfficeTurn } from '../src/features/office/domain/officeTurn.ts';
import { OFFICE_WALL_THICKNESS, officeWallPlan } from '../src/features/office/domain/officeWalls.ts';

const read =(path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const near = (actual: number, expected: number, slack = 1e-9) => assert.ok(Math.abs(actual - expected) <= slack, `${actual} vs ${expected}`);

/** The app at 1280×720 (a 1216×664 stage drawn at twice the dot size), a full-HD window, and a small one. */
const APP = { half: 332 / 64, aspect: 608 / 332 };
const SIZES = [APP, { half: 512 / 64, aspect: 928 / 512 }, { half: 2.6, aspect: 1.2 }];
const H = OFFICE_WALL_HEIGHT, T = OFFICE_WALL_THICKNESS;

/** Hansol's two rooms as they are on disk (the furniture taken out: this is about walls). */
const hansol = (): { layout: OfficeLayout; bounds: OfficeBounds } => {
  const saved = JSON.parse(read('tests/fixtures/office/layout-split-rooms-2026-12.json')) as { layout: OfficeLayout };
  const layout = { ...saved.layout, props: [] }, grid = buildOfficeGrid(layout, []);
  return { layout, bounds: { x0: grid.x0, z0: grid.z0, x1: grid.x0 + grid.w, z1: grid.z0 + grid.d } };
};

/** The stage's camera for a view with me standing at `me` (the same steps as OfficeStage.onFrame). */
function stageCamera(bounds: OfficeBounds, me: { x: number; z: number }, half: number, aspect: number, tilt: number, fov: number, turn: OfficeTurn = 0) {
  const focus = officeCameraFocus(bounds, me, half, aspect, tilt, fov, turn), pose = officeCameraPose(focus, half, bounds, tilt, fov, turn);
  const camera = new PerspectiveCamera(30, 1, 1, 500);
  camera.position.set(pose.position.x, pose.position.y, pose.position.z);
  camera.fov = pose.fov; camera.aspect = aspect; camera.near = pose.near; camera.far = pose.far;
  camera.updateProjectionMatrix();
  camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
  camera.updateMatrixWorld();
  return { camera, pose, focus };
}

test('steep views: the floor under the camera never comes on screen — the perspective is held to where the bottom of the screen is straight below the camera', () => {
  const room = { x0: 0, z0: 0, x1: 16, z1: 11 };
  for (const { half, aspect } of SIZES) {
    for (let tilt = OFFICE_VIEW_TILT.min; tilt <= OFFICE_VIEW_TILT.max; tilt += OFFICE_VIEW_TILT.step) {
      for (let fov = OFFICE_VIEW_FOV.min; fov <= OFFICE_VIEW_FOV.max; fov += OFFICE_VIEW_FOV.step) {
        const label = `${tilt}/${fov} at ${half.toFixed(2)}`, pose = officeCameraPose({ x: 8, z: 5 }, half, room, tilt, fov);
        assert.ok(tilt + pose.fov / 2 <= 90 + 1e-9, `${label}: tilt + half the lens = ${tilt + pose.fov / 2}`);
        // the floor on the bottom row of the screen is north of the point under the camera (or is that point)
        const bottom = officeFloorPoint({ u: 0, v: -1 }, half, aspect, tilt, fov);
        assert.ok(bottom && 5 + bottom.dz <= pose.position.z + 1e-9, `${label}: the bottom row is at ${bottom && 5 + bottom.dz}, the camera over ${pose.position.z}`);
        // so whatever stands anywhere on screen is seen from its south side: up in the world is up on the screen
        for (const v of [-1, -0.5, 0, 0.9]) {
          const floor = officeFloorPoint({ u: 0, v }, half, aspect, tilt, fov);
          if (!floor) continue;
          const foot = officeScreenPoint({ dx: 0, y: 0, dz: floor.dz }, half, aspect, tilt, fov), top = officeScreenPoint({ dx: 0, y: H, dz: floor.dz }, half, aspect, tilt, fov);
          assert.ok(foot && top && top.v >= foot.v - 1e-9, `${label}: a wall standing at v ${v} leans ${top && foot ? top.v - foot.v : 'off'} up the screen`);
        }
      }
    }
  }
  // what that leaves of the perspective dial (on a screen tall enough not to be held back for the camera's height): all of it up to a
  // tilt of 60, then less and less — 40 at 70, 20 at 80. The three views to pick from and the default are as they were.
  const lens = (tilt: number, fov: number) => officeCameraPose({ x: 8, z: 5 }, 512 / 64, room, tilt, fov).fov;
  for (const tilt of [30, 40, 50, 60]) assert.equal(lens(tilt, 60), 60, `${tilt}`);
  near(lens(70, 60), 40, 1e-9); near(lens(80, 60), 20, 1e-9); near(lens(75, 46), 30, 1e-9);
  assert.equal(lens(80, 20), 20); assert.equal(lens(80, 12), 12); assert.equal(lens(70, 26), 26); assert.equal(lens(80, 0), 2);
  for (const view of [...OFFICE_VIEW_PRESETS, OFFICE_VIEW_DEFAULT]) assert.equal(lens(view.tilt, view.fov), Math.max(view.fov, 2), `${view.tilt}/${view.fov}`);
  // a tilt that cannot be picked (straight down) does not send the camera off to infinity
  const down = officeCameraPose({ x: 8, z: 5 }, APP.half, room, 90, 26);
  assert.ok(Number.isFinite(down.position.y) && down.position.y < 1000 && down.fov === 2, JSON.stringify(down));
});

test('the smallest repro of 1): Hansol\'s office at 1280×720, tilt 80 / perspective 60, standing in the south room — the camera is south of me, as at every view', () => {
  const { bounds } = hansol(), me = { x: 0.55, z: 12.5 };
  // (it used to be over z ≈ 11.2: north of me and of the wall at z = 12, which leaned over my legs and did not drop)
  const steep = stageCamera(bounds, me, APP.half, APP.aspect, 80, 60);
  assert.ok(steep.pose.position.z > me.z + 1, `the camera is over z ${steep.pose.position.z}`);
  for (const { half, aspect } of SIZES) for (const tilt of [30, 40, 50, 62, 70, 80]) for (const fov of [0, 26, 46, 60]) {
    for (const at of [{ x: 0.55, z: 12.5 }, { x: 8.5, z: 13.7 }, { x: -2.5, z: 8.7 }, { x: 8.5, z: 0.4 }, { x: 15.5, z: 5.5 }]) {
      const { camera, pose } = stageCamera(bounds, at, half, aspect, tilt, fov);
      assert.ok(pose.position.z >= at.z, `${tilt}/${fov} at ${half.toFixed(2)}: camera over z ${pose.position.z}, me at ${at.z}`);
      // my character is drawn up the screen from its feet; a post standing where I stand goes the same way
      const feet = new Vector3(at.x, 0, at.z).project(camera), head = new Vector3(at.x, 1.3, at.z).project(camera);
      assert.ok(head.y >= feet.y - 1e-9, `${tilt}/${fov}: upright things point up the screen (${head.y - feet.y})`);
    }
  }
});

/** Does the straight line from `p` to `q` pass through the box? */
function throughBox(p: number[], q: number[], lo: number[], hi: number[]): boolean {
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 3; i++) {
    const d = q[i] - p[i];
    if (Math.abs(d) < 1e-12) { if (p[i] < lo[i] || p[i] > hi[i]) return false; continue; }
    let a = (lo[i] - p[i]) / d, b = (hi[i] - p[i]) / d;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return false;
  }
  return true;
}

test('2) a wall drops as soon as its top edge on my side covers my feet: measured at the wall\'s far face, not at its line', () => {
  const { bounds } = hansol();
  // the smallest repro: the default view, standing in the big room 2.5 cells north of the south room's outer wall (z = 12, x 5–13).
  // The line from my feet to the camera clears the wall's line at 3.10 cells (the wall is 3 tall) but meets its far face at 2.73.
  const me = { x: 8.5, z: 9.5 }, wall = { line: 12, from: 5, to: 13 };
  const { pose } = stageCamera(bounds, me, APP.half, APP.aspect, OFFICE_VIEW_DEFAULT.tilt, OFFICE_VIEW_DEFAULT.fov), eye = pose.position;
  const heightAt = (z: number) => eye.y * (z - me.z) / (eye.z - me.z);
  assert.ok(heightAt(wall.line) > H && heightAt(wall.line - T) < H, `${heightAt(wall.line)} over the line, ${heightAt(wall.line - T)} at the far face`);
  assert.equal(throughBox([me.x, 0, me.z], [eye.x, eye.y, eye.z], [wall.from, 0, wall.line - T], [wall.to, H, wall.line]), true, 'my feet are behind the wall\'s box');
  assert.equal(officeWallHides(wall, me, eye), true);
  // not much sooner than it has to: a quarter of a cell further north my feet show over the wall, and it stands
  assert.equal(officeWallHides(wall, { x: 8.5, z: 9.2 }, eye), false);
  // one rule for outer walls (the box is north of the line) and walls between rooms (half of it is): never later than the box, and
  // never sooner than a wall's thickness before the line itself would
  let hidden = 0, shown = 0;
  for (const tilt of [30, 40, 50, 62, 70, 80]) for (const fov of [0, 26, 46, 60]) for (let z = 0.3; z < 12; z += 0.07) {
    const at = { x: 6 + (z * 7) % 6, z }, view = stageCamera(bounds, at, APP.half, APP.aspect, tilt, fov).pose.position, label = `${tilt}/${fov} at z ${z.toFixed(2)}`;
    const feet = [at.x, 0, at.z], cam = [view.x, view.y, view.z];
    const outer = throughBox(feet, cam, [wall.from, 0, wall.line - T], [wall.to, H, wall.line]), between = throughBox(feet, cam, [wall.from, 0, wall.line - T / 2], [wall.to, H, wall.line + T / 2]);
    const drops = officeWallHides(wall, at, view);
    if (outer || between) { hidden++; assert.equal(drops, true, `${label}: behind the wall and it stands`); }
    else if (view.y * (wall.line - T - at.z) / (view.z - at.z) > H + 1e-9) { shown++; assert.equal(drops, false, `${label}: seen over the wall and it dropped`); }
  }
  assert.ok(hidden > 200 && shown > 200, `${hidden} hidden, ${shown} shown`);
});

test('in Hansol\'s office, wherever I stand and whatever the view: an east–west wall that stands between the camera and my feet is one that drops', () => {
  const { layout, bounds } = hansol(), grid = buildOfficeGrid(layout, []), plan = officeWallPlan(grid, layout.wallItems);
  const tall = plan.pieces.filter((piece) => piece.alongX && piece.style === 'tall');
  assert.ok(tall.length >= 6, `${tall.length} tall east–west pieces`);
  const spots: Array<{ x: number; z: number }> = [];
  for (let z = bounds.z0 + 0.05; z < bounds.z1; z += 0.1) for (let x = bounds.x0 + 0.1; x < bounds.x1; x += 0.2) if (!officeHits(grid, x, z)) spots.push({ x, z });
  assert.ok(spots.length > 5000, `${spots.length} places to stand`);
  let dropped = 0;
  for (const tilt of [30, 40, 50, 62, 70, 80]) for (const fov of [0, 26, 46, 60]) {
    const left: string[] = [];
    for (const me of spots) {
      const eye = stageCamera(bounds, me, APP.half, APP.aspect, tilt, fov).pose.position;
      for (const piece of tall) {
        if (!throughBox([me.x, 0, me.z], [eye.x, eye.y, eye.z], [piece.a, 0, piece.across - piece.thick / 2], [piece.b, H, piece.across + piece.thick / 2])) continue;
        // (a wall I am standing right up against on its south side is behind me, not in front: the line starts on its face)
        if (me.z >= piece.across + piece.thick / 2 - 1e-9) continue;
        if (officeWallHides(piece.run, me, eye)) dropped++;
        else left.push(`(${me.x.toFixed(1)}, ${me.z.toFixed(2)}) behind z=${piece.run.line} x ${piece.run.from}–${piece.run.to}`);
      }
    }
    assert.deepEqual(left.slice(0, 5), [], `${tilt}/${fov}: ${left.length} places where a standing wall covers my feet`);
  }
  assert.ok(dropped > 5000, `${dropped}`);
});

test('the same ruler in all four directions the view can be turned (3-6): a wall across the screen that stands between the camera and my feet is one that drops', () => {
  // Turned, the walls are planned and dropped in the room as the screen sees it (domain/officeTurn.ts): the wall on the camera's side is
  // the kerb and the walls across the screen are the ones that drop. Walls that run up the screen never drop, in any direction (they
  // are seen end on: they cover my feet only where the camera is held at the edge of the office and I am off the middle of the screen).
  const { layout, bounds } = hansol(), grid = buildOfficeGrid(layout, []);
  const hiddenBySide: number[] = [], stood: number[] = [], grazed = [0, 0, 0, 0];
  for (const turn of OFFICE_TURNS) {
    const seen = officeTurnedRoom(grid, layout.wallItems, turn), plan = officeWallPlan(seen.grid, seen.wallItems), box = officeTurnBounds(turn, bounds);
    const across = plan.pieces.filter((piece) => piece.alongX && piece.style === 'tall'), upright = plan.pieces.filter((piece) => !piece.alongX && piece.style === 'tall');
    assert.ok(across.length >= 3 && upright.length >= 3, `turn ${turn}: ${across.length} walls across the screen, ${upright.length} up it`);
    const spots: Array<{ x: number; z: number }> = [];
    for (let z = box.z0 + 0.05; z < box.z1; z += 0.1) for (let x = box.x0 + 0.1; x < box.x1; x += 0.2) if (!officeHits(seen.grid, x, z)) spots.push({ x, z });
    assert.ok(spots.length > 5000, `turn ${turn}: ${spots.length} places to stand`);
    let dropped = 0, side = 0;
    for (const [tilt, fov] of [[30, 0], [30, 60], [40, 46], [50, 26], [62, 0], [62, 60], [80, 0], [80, 60]]) {
      const left: string[] = [];
      for (const me of spots) {
        const world = officeTurnPointBack(turn, me.x, me.z), eye = officeTurnEye(turn, stageCamera(bounds, world, APP.half, APP.aspect, tilt, fov, turn).pose.position)!;
        for (const piece of across) {
          if (!throughBox([me.x, 0, me.z], [eye.x, eye.y, eye.z], [piece.a, 0, piece.across - piece.thick / 2], [piece.b, H, piece.across + piece.thick / 2])) continue;
          if (me.z >= piece.across + piece.thick / 2 - 1e-9) continue;
          if (officeWallHides(piece.run, me, eye)) dropped++;
          else left.push(`(${me.x.toFixed(1)}, ${me.z.toFixed(2)}) behind z=${piece.run.line} x ${piece.run.from}–${piece.run.to}`);
        }
        if (tilt === 50 && fov === 26 && upright.some((piece) => throughBox([me.x, 0, me.z], [eye.x, eye.y, eye.z], [piece.across - piece.thick / 2, 0, piece.a], [piece.across + piece.thick / 2, H, piece.b]))) side++;
      }
      // Not turned: none, as above. Turned, the room is another room to the same rule, and that room has one place the first one has
      // not: at 62/60 (the camera held at the edge, the line to my feet slanting) the line clips the last 0.15 of a one-cell wall's end,
      // where the piece was lengthened into the corner — past the side margin the rule allows. One dot of ten thousand; the rule is
      // the default direction's, untouched (a mirrored room would show the same place there).
      if (turn === 0) assert.deepEqual(left.slice(0, 5), [], `${tilt}/${fov}: ${left.length} places where a standing wall across the screen covers my feet`);
      else assert.ok(left.length <= 1, `turn ${turn}, ${tilt}/${fov}: ${left.length} places where a standing wall across the screen covers my feet — ${left.slice(0, 5).join('; ')}`);
      grazed[turn] += left.length;
    }
    assert.ok(dropped > 500, `turn ${turn}: ${dropped}`);
    hiddenBySide.push(side); stood.push(spots.length);
  }
  assert.deepEqual(grazed, [0, 0, 0, 1], 'places (over the eight views) where a standing wall across the screen covers my feet, by direction');
  // What is NOT the same in every direction — measured, and left as it is: a wall that runs up the screen never drops (not turned
  // either), and it covers my feet where the camera is held at the edge of the office and I stand just beyond such a wall, off the
  // middle of the screen. At the default view, of the places above (a tenth of a cell apart): 236 not turned, 552 · 128 · 638 turned.
  // Hansol's office is wider than it is deep, so seen from the side the camera is held more of the time, and its long walls run up
  // the screen (the strip of terrace behind one is the worst of it: half of me shows there). Dropping those walls too would change
  // the default direction's picture — a decision for later (docs/superpowers/task-briefs/2026-12-10-office-common.md, 3차 3-6).
  // Held here so that it does not get worse unnoticed; a rule that drops them brings these to 0.
  assert.deepEqual(stood, [9668, 9938, 9668, 9938]);
  const measured = [236, 552, 128, 638];
  for (const turn of OFFICE_TURNS) assert.ok(hiddenBySide[turn] <= measured[turn], `turn ${turn}: ${hiddenBySide[turn]} places where a wall up the screen covers my feet (it was ${measured[turn]})`);
});

test('the same count with the strip below the office made a terrace (3-2): each space is framed and drawn on its own, its outer edge a railing', () => {
  // 3-6 asked for this once the terrace was in (3-2 독립 검증, 2026-12-11). The numbers above are for the two rooms as one space. With
  // room 2 a terrace the camera keeps to the space I stand in (officeSpaceBounds), only that space's walls are drawn — a wall between
  // the two in both — and the terrace's outer walls are railings (low and seen through: not counted). The same ruler, the default
  // view, a tenth of a cell apart: 174 · 142 · 115 · 266 where it was 236 · 552 · 128 · 638 — indoors 174 · 103 · 82 · 224, out on
  // the terrace 0 · 39 · 33 · 42. Held so that it does not get worse unnoticed; walls up the screen still never drop.
  const { layout: plain, bounds } = hansol();
  const layout: OfficeLayout = { ...plain, rooms: plain.rooms.map((room, index) => (index === 1 ? { ...room, kind: 'terrace' as const } : room)) };
  const grid = buildOfficeGrid(layout, []), spaces = officeSpaces(grid);
  assert.deepEqual(spaces, { ofRoom: [0, 1], count: 2 });
  const ways = officePortals(grid, layout.wallItems, spaces), doors = officeSpaceDoors(grid, layout.wallItems, spaces);
  const hidden: number[][] = [], stood: number[][] = [];
  for (const turn of OFFICE_TURNS) {
    const seen = officeTurnedRoom(grid, layout.wallItems, turn), plan = officeWallPlan(seen.grid, seen.wallItems), box = officeTurnBounds(turn, bounds);
    const upright = plan.pieces.filter((piece) => !piece.alongX && piece.style === 'tall');
    const bySpace: number[] = [], spots: number[] = [];
    for (let space = 0; space < spaces.count; space++) {
      const frame = officeSpaceBounds(grid, spaces, space, ways, doors)!;
      // the walls of this space, without the stretches that are railing
      const boxes: Array<[number[], number[]]> = [];
      for (const piece of upright) {
        if (spaces.ofRoom[piece.run.room] !== space && (piece.run.other < 0 || spaces.ofRoom[piece.run.other] !== space)) continue;
        let at = piece.a;
        const solid = (to: number) => { if (to > at + 1e-9) boxes.push([[piece.across - piece.thick / 2, 0, at], [piece.across + piece.thick / 2, H, to]]); };
        for (const skin of piece.skins) if (skin.kind === 'rail') { solid(skin.from); at = Math.max(at, skin.to); }
        solid(piece.b);
      }
      let side = 0, count = 0;
      for (let z = box.z0 + 0.05; z < box.z1; z += 0.1) for (let x = box.x0 + 0.1; x < box.x1; x += 0.2) {
        if (officeHits(seen.grid, x, z)) continue;
        const world = officeTurnPointBack(turn, x, z);
        if (officeSpaceAt(grid, spaces, world.x, world.z) !== space) continue;
        count++;
        const eye = officeTurnEye(turn, stageCamera(frame, world, APP.half, APP.aspect, 50, 26, turn).pose.position)!;
        if (boxes.some(([lo, hi]) => throughBox([x, 0, z], [eye.x, eye.y, eye.z], lo, hi))) side++;
      }
      bySpace.push(side); spots.push(count);
    }
    hidden.push(bySpace); stood.push(spots);
  }
  assert.deepEqual(stood, [[9004, 664], [9109, 829], [9004, 664], [9109, 829]], 'the same places as above, shared out between the two spaces');
  const measured = [[174, 0], [103, 39], [82, 33], [224, 42]];
  for (const turn of OFFICE_TURNS) for (const space of [0, 1]) {
    assert.ok(hidden[turn][space] <= measured[turn][space], `turn ${turn}, space ${space}: ${hidden[turn][space]} places where a wall up the screen covers my feet (it was ${measured[turn][space]})`);
  }
  // (the ruler measures something: not far below what was measured either — a count of 0 everywhere would mean it stopped looking)
  assert.ok(hidden.flat().reduce((sum, n) => sum + n, 0) >= 600, `${JSON.stringify(hidden)}`);
});

/** The stage's camera looking at `focus` (not following anybody: for putting a sprite anywhere on the screen). */
function cameraAt(bounds: OfficeBounds, focus: { x: number; z: number }, half: number, aspect: number, tilt: number, fov: number) {
  const pose = officeCameraPose(focus, half, bounds, tilt, fov), camera = new PerspectiveCamera(30, 1, 1, 500);
  camera.position.set(pose.position.x, pose.position.y, pose.position.z);
  camera.fov = pose.fov; camera.aspect = aspect; camera.near = pose.near; camera.far = pose.far;
  camera.updateProjectionMatrix();
  camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
  camera.updateMatrixWorld();
  return { camera, pose };
}

/**
 * The sprite shader (render/officeTexture.ts), line for line: where the corner `qy` cells up the screen from feet standing at `feet`
 * is drawn (x, y), and the depth it hands on (z: -1 at the camera's near limit, 1 at its far limit). Between corners the card
 * interpolates in a straight line; a dot is drawn at max(z, -1), and not at all past 1. The model only moves a sprite, so its origin
 * seen from the camera is the feet. (viewMatrix[2].xyz is the world's south as the camera sees it. `toward` is the level way from
 * where the camera looks to the camera, in the world — due south, (0, 0, c), unless the view is turned: tests/officeTurn.test.ts.
 * Columns first: viewMatrix[0][2] is v[2], viewMatrix[2][2] is v[10].)
 */
function spriteCorner(camera: PerspectiveCamera, feet: { x: number; y?: number; z: number }, qx: number, qy: number): { x: number; y: number; z: number } {
  const a = new Vector3(feet.x, feet.y ?? 0, feet.z).applyMatrix4(camera.matrixWorldInverse);
  const bb = new Vector3(a.x + qx, a.y + qy, a.z).applyMatrix4(camera.projectionMatrix);
  const v = camera.matrixWorldInverse.elements, toward = new Vector3(v[2], 0, v[10]);
  const n = toward.x === 0 && toward.z > 0 ? new Vector3(0, 0, 1).transformDirection(camera.matrixWorldInverse) : toward.normalize().transformDirection(camera.matrixWorldInverse);
  const f = n.dot(a), here = f + n.x * qx + n.y * qy, e = camera.projectionMatrix.elements;   // (columns first: [2][2] is e[10], [3][2] is e[14])
  return { x: bb.x, y: bb.y, z: f > -1e-4 ? -2 : -e[10] - e[14] * here / (f * a.z) };
}

test('3) a sprite is hidden like a board standing upright at its feet, wherever on the screen it stands: with my back to a wall none of me sinks into it', () => {
  const room = { x0: 0, z0: 0, x1: 16, z1: 14 }, focus = { x: 8, z: 7 }, raycaster = new Raycaster(), ROWS = 40;
  const shader = read('src/features/office/render/officeTexture.ts');
  // (the lines the copy above follows)
  assert.match(shader, /'  vec4 a = modelViewMatrix \* vec4\(0\.0, 0\.0, 0\.0, 1\.0\);',\r?\n\s*'  vec4 bb = projectionMatrix \* \(a \+ vec4\(q, 0\.0, 0\.0\)\);',/);
  assert.match(shader, /'  vec3 toward = vec3\(viewMatrix\[0\]\[2\], 0\.0, viewMatrix\[2\]\[2\]\);',\r?\n\s*'  vec3 n = toward\.x == 0\.0 && toward\.z > 0\.0 \? viewMatrix\[2\]\.xyz : mat3\(viewMatrix\) \* normalize\(toward\);',\r?\n\s*'  float feet = dot\(n, a\.xyz\), here = feet \+ dot\(n\.xy, q\);',/);
  assert.match(shader, /'  vDepth = feet > -1e-4 \? -2\.0 : -projectionMatrix\[2\]\[2\] - projectionMatrix\[3\]\[2\] \* here \/ \(feet \* a\.z\);',\r?\n\s*'  gl_Position = vec4\(bb\.xy, 0\.0, bb\.w\);',/);
  assert.match(shader, /'  if \(c\.a < 0\.5 \|\| vDepth > 1\.0\) discard;',\r?\n\s*'  gl_FragDepth = max\(vDepth, -1\.0\) \* 0\.5 \+ 0\.5;',/);
  assert.doesNotMatch(shader, /stretch/);
  // that depth is the depth of the point where the line of sight through the corner meets the upright board at the feet
  for (const [tilt, fov, v] of [[50, 26, 0.2], [62, 60, -0.7], [30, 60, 0.5], [80, 20, -0.3], [40, 0, 0]]) {
    const floor = officeFloorPoint({ u: 0.3, v }, APP.half, APP.aspect, tilt, fov), { camera } = cameraAt(room, focus, APP.half, APP.aspect, tilt, fov);
    assert.ok(floor);
    const me = { x: focus.x + floor.dx, z: focus.z + floor.dz };
    for (const [qx, qy] of [[0, 0], [-0.5, 0.7], [0.5, 1.5], [0, 2.5]]) {
      const corner = spriteCorner(camera, me, qx, qy);
      raycaster.setFromCamera(new Vector2(corner.x, corner.y), camera);
      const { origin, direction } = raycaster.ray, t = (me.z - origin.z) / direction.z;
      const onBoard = new Vector3(origin.x + t * direction.x, origin.y + t * direction.y, me.z);
      assert.ok(onBoard.y >= -1e-6, `${tilt}/${fov}: ${qy} up the screen is ${onBoard.y} up the board`);
      near(corner.z, onBoard.project(camera).z, 1e-6);
    }
  }
  /**
   * A sprite `tall` cells tall whose feet are at the height `v` of the screen (-1 the bottom, 1 the top), `gap` cells south of a wall's
   * face: how many of its rows are behind whatever part of that wall is drawn on the same dot. `old` is the way it was: the depth of
   * the point `up × old` cells above the feet (one height for the board, from the tilt alone).
   */
  const sunk = (tilt: number, fov: number, size: { half: number; aspect: number }, v: number, gap: number, tall: number, old?: number): number | null => {
    const floor = officeFloorPoint({ u: 0, v }, size.half, size.aspect, tilt, fov);
    if (!floor) return null;
    const me = { x: focus.x, z: focus.z + floor.dz }, face = me.z - gap, { camera } = cameraAt(room, focus, size.half, size.aspect, tilt, fov);
    if (me.z > room.z1 || me.z - gap - T < room.z0) return null;
    const foot = spriteCorner(camera, me, 0, 0), head = spriteCorner(camera, me, 0, tall);
    const d0 = old === undefined ? foot.z : new Vector3(me.x, 0, me.z).project(camera).z, d1 = old === undefined ? head.z : new Vector3(me.x, tall * old, me.z).project(camera).z;
    let count = 0;
    for (let i = 0; i < ROWS; i++) {
      const part = (i + 0.5) / ROWS, handed = d0 + (d1 - d0) * part, mine = Math.max(handed, -1);
      if (old === undefined) assert.ok(handed <= 1, `${tilt}/${fov} v ${v}: a row of the sprite is not drawn (${handed})`);
      raycaster.setFromCamera(new Vector2(foot.x, foot.y + (head.y - foot.y) * part), camera);
      const { origin, direction } = raycaster.ray;
      // the wall's south face (z = face, up to H), or its top (y = H, a wall's thickness deep)
      const tf = (face - origin.z) / direction.z, yf = origin.y + tf * direction.y;
      let wall: Vector3 | null = null;
      if (tf > 0 && yf >= 0 && yf <= H) wall = new Vector3(origin.x + tf * direction.x, yf, face);
      else {
        const tt = (H - origin.y) / direction.y, zt = origin.z + tt * direction.z;
        if (tt > 0 && zt <= face && zt >= face - T) wall = new Vector3(origin.x + tt * direction.x, H, zt);
      }
      const depth = wall ? wall.project(camera).z : Infinity;
      if (wall && depth >= -1 && mine >= depth) count++;
    }
    return count;
  };
  // as close to a wall as a body gets (0.39 cells from an outer wall's face, 0.24 from the face of a wall between rooms), a person
  // (1.5 tall) and the tallest drawing (2.5), from the bottom row of the screen to the top
  const HEIGHTS = [-0.99, -0.97, -0.9, -0.8, -0.6, -0.4, -0.2, 0, 0.3, 0.6, 0.8];
  let checked = 0;
  for (const size of SIZES) for (const tilt of [30, 40, 50, 62, 70, 75, 80]) for (const fov of [0, 12, 26, 46, 60]) for (const gap of [0.24, 0.39, 0.6, 1]) for (const tall of [1.5, 2.5]) for (const v of HEIGHTS) {
    const rows = sunk(tilt, fov, size, v, gap, tall);
    if (rows === null) continue;
    checked++;
    assert.equal(rows, 0, `${tilt}/${fov} at ${size.half.toFixed(2)}, feet at v ${v}, ${gap} from the wall, ${tall} tall: ${rows} of ${ROWS} rows are behind the wall`);
  }
  assert.ok(checked > 4000, `${checked}`);
  // the smallest repros, the way it was:
  // a) the board's height from the tilt alone (up × 1 / cos). Tilt 62 / perspective 60, standing near the bottom of the screen with my
  //    back to a wall — a fifth of me was inside it; with the default perspective too, against a wall between rooms
  const cos62 = Math.cos(62 * Math.PI / 180);
  assert.ok((sunk(62, 60, APP, -0.8, 0.39, 1.5, 1 / cos62) ?? 0) >= 8, `${sunk(62, 60, APP, -0.8, 0.39, 1.5, 1 / cos62)}`);
  assert.ok((sunk(62, 26, APP, -0.97, 0.24, 1.5, 1 / cos62) ?? 0) >= 8, `${sunk(62, 26, APP, -0.97, 0.24, 1.5, 1 / cos62)}`);
  assert.ok((sunk(50, 60, APP, -0.9, 0.24, 1.5, 1 / Math.cos(50 * Math.PI / 180)) ?? 0) >= 12, `${sunk(50, 60, APP, -0.9, 0.24, 1.5, 1 / Math.cos(50 * Math.PI / 180))}`);
  // b) that height held at 3 times (which is 1 / cos up to a tilt of 70.5): tilt 80 without perspective, in the middle of the screen
  assert.ok((sunk(80, 0, APP, 0, 0.24, 1.5, 3) ?? 0) >= 6, `${sunk(80, 0, APP, 0, 0.24, 1.5, 3)}`);
  assert.ok((sunk(80, 0, APP, 0, 0.39, 1.5, 3) ?? 0) >= 2, `${sunk(80, 0, APP, 0, 0.39, 1.5, 3)}`);
  // without perspective the board is 1 / cos times the drawing wherever it stands: the 'flat' view is as it was
  for (const tilt of [30, 50, 62, 70]) {
    const { camera } = cameraAt(room, focus, APP.half, APP.aspect, tilt, 0), me = { x: 6.3, z: 8.2 };
    const mine = spriteCorner(camera, me, 0.4, 1.5).z, was = new Vector3(me.x + 0.4, 1.5 / Math.cos(tilt * Math.PI / 180), me.z).project(camera).z;
    assert.ok(Math.abs(mine - was) < 0.03 * Math.abs(spriteCorner(camera, me, 0, 0).z - was), `${tilt}/0: ${mine} vs ${was} (feet ${spriteCorner(camera, me, 0, 0).z})`);
  }
});

test('3c) at the steepest views the bottom row of the screen is straight under the camera: a sprite whose feet are there or just off the screen is still drawn, in front of everything', () => {
  // the repro: Hansol's office (the furniture in) at tilt 62 / perspective 60, standing at (-1.5, 5.5). The plant in the corner by the
  // south rooms stands on the bottom edge of the screen, south of the point under the camera: no line of sight meets a board there.
  const saved = JSON.parse(read('tests/fixtures/office/layout-split-rooms-2026-12.json')) as { layout: OfficeLayout };
  const plant = saved.layout.props.find((prop) => prop.id === 'p-4');
  assert.deepEqual(plant && [plant.kind, plant.x, plant.z], ['plant', 0, 10]);
  const { bounds } = hansol(), me = { x: -1.5, z: 5.5 }, feet = { x: 0.5, z: 10.5 };
  const { camera, pose } = stageCamera(bounds, me, APP.half, APP.aspect, 62, 60);
  assert.ok(pose.position.z < feet.z && pose.position.z > feet.z - 0.5, `the camera is over z ${pose.position.z}`);
  const drawn = (cam: PerspectiveCamera, at: { x: number; z: number }, tall: number): { onScreen: number; shown: number; front: number } => {
    const foot = spriteCorner(cam, at, 0, 0), head = spriteCorner(cam, at, 0, tall);
    let onScreen = 0, shown = 0, front = 0;
    for (let i = 0; i < 40; i++) {
      const part = (i + 0.5) / 40, y = foot.y + (head.y - foot.y) * part, z = foot.z + (head.z - foot.z) * part;
      if (y < -1 || y > 1) continue;
      onScreen++;
      if (z <= 1) shown++;
      if (z <= -1) front++;
    }
    return { onScreen, shown, front };
  };
  const corner = drawn(camera, feet, 1.5);
  assert.ok(corner.onScreen >= 20 && corner.shown === corner.onScreen && corner.front === corner.onScreen, JSON.stringify(corner));
  // at every view and size, wherever the feet are — on the screen, on its bottom edge, a cell below it: every row of a sprite that
  // is on the screen is drawn
  let below = 0;
  for (const size of SIZES) for (const tilt of [30, 40, 50, 60, 62, 70, 80]) for (const fov of [0, 26, 46, 60]) for (const south of [-3, -1, -0.3, -0.05, 0, 0.05, 0.3, 1]) for (const tall of [1.5, 2.5]) {
    // (`south`: how far the feet are from the bottom edge of the screen, in cells on the floor)
    const edge = officeFloorPoint({ u: 0, v: -1 }, size.half, size.aspect, tilt, fov), view = cameraAt({ x0: 0, z0: 0, x1: 16, z1: 14 }, { x: 8, z: 7 }, size.half, size.aspect, tilt, fov);
    assert.ok(edge);
    const at = { x: 8, z: 7 + edge.dz + south }, rows = drawn(view.camera, at, tall);
    if (at.z >= view.pose.position.z) below++;
    assert.equal(rows.shown, rows.onScreen, `${tilt}/${fov} at ${size.half.toFixed(2)}, feet ${south} south of the bottom edge, ${tall} tall: ${JSON.stringify(rows)}`);
  }
  assert.ok(below > 50, `${below} of them south of the point under the camera`);
});

test('3b) what stands in front of a sprite hides exactly the part of it that the line of sight cannot reach: a desk, a counter, a wall south of me, at every view', () => {
  const room = { x0: 0, z0: 0, x1: 16, z1: 14 }, focus = { x: 8, z: 7 }, raycaster = new Raycaster(), ROWS = 60;
  let hiddenRows = 0, shownRows = 0;
  for (const tilt of [30, 40, 50, 62, 70, 80]) for (const fov of [0, 26, 46, 60]) for (const v of [-0.9, -0.5, 0, 0.5, 0.8]) for (const [from, to, top] of [[0.3, 1.1, 0.75], [0.05, 0.6, 1.2], [1.5, 1.8, H]]) {
    const floor = officeFloorPoint({ u: 0, v }, APP.half, APP.aspect, tilt, fov);
    if (!floor) continue;
    const me = { x: focus.x, z: focus.z + floor.dz }, { camera } = cameraAt(room, focus, APP.half, APP.aspect, tilt, fov);
    if (me.z + to > room.z1 || me.z < room.z0) continue;
    const foot = spriteCorner(camera, me, 0, 0), head = spriteCorner(camera, me, 0, 1.5);
    for (let i = 0; i < ROWS; i++) {
      const part = (i + 0.5) / ROWS, mine = Math.max(foot.z + (head.z - foot.z) * part, -1);
      raycaster.setFromCamera(new Vector2(foot.x, foot.y + (head.y - foot.y) * part), camera);
      const { origin, direction } = raycaster.ray;
      // the box [me.z + from, me.z + to] × [0, top]: where the line of sight first meets it (its top or its south face), if at all
      const lo = [me.x - 2, 0, me.z + from], hi = [me.x + 2, top, me.z + to];
      const o = [origin.x, origin.y, origin.z], d = [direction.x, direction.y, direction.z];
      let t0 = 0, t1 = Infinity, hit = true;
      for (let k = 0; k < 3 && hit; k++) {
        if (Math.abs(d[k]) < 1e-12) { hit = o[k] >= lo[k] && o[k] <= hi[k]; continue; }
        let a = (lo[k] - o[k]) / d[k], b = (hi[k] - o[k]) / d[k];
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b); hit = t0 <= t1;
      }
      if (!hit) { shownRows++; continue; }
      // (a hair's breadth from the box's edge the two could round differently: leave those rows out)
      if (t1 - t0 < 1e-3) continue;
      const box = new Vector3(o[0] + d[0] * t0, o[1] + d[1] * t0, o[2] + d[2] * t0).project(camera).z;
      if (box < -1) continue;   // (the box itself is in front of the camera's near limit there: not drawn)
      hiddenRows++;
      assert.ok(mine > box, `${tilt}/${fov} v ${v}, row ${i}, box ${from}–${to} × ${top}: the line of sight passes through the box, yet the sprite is drawn over it (${mine} vs ${box})`);
    }
  }
  assert.ok(hiddenRows > 2000 && shownRows > 2000, `${hiddenRows} hidden, ${shownRows} shown`);
});

test('4) a board is pressed where it is drawn: on the wall\'s face, which on a wall between rooms is half a wall\'s thickness into the room', () => {
  const layout: OfficeLayout = {
    version: 1,
    rooms: [
      { id: 'room-1', name: 'north', rects: [{ x: 0, z: 0, w: 16, d: 5 }], floor: '#8a6f5a', wall: '#cfc8ba' },
      { id: 'room-2', name: 'south', rects: [{ x: 0, z: 5, w: 16, d: 6 }], floor: '#a98a66', wall: '#b9c2c9' },
    ],
    wallItems: [
      { id: 'door-1', kind: 'door', side: 'N', line: 5, from: 1, to: 2, y0: 0, y1: 2.2 },
      { id: 'whiteboard-1', kind: 'whiteboard', side: 'N', line: 5, from: 5, to: 10, y0: 0.6, y1: 2.8 },
      { id: 'whiteboard-2', kind: 'whiteboard', side: 'N', line: 0, from: 5, to: 10, y0: 0.6, y1: 2.8 },
    ],
    props: [], spawn: { x: 7.5, z: 8.5, dir: 'U' },
  } as OfficeLayout;
  const grid = buildOfficeGrid(layout, []), bounds = { x0: 0, z0: 0, x1: 16, z1: 11 }, items = layout.wallItems;
  const between = items[1] as OfficeWallItem, outer = items[2] as OfficeWallItem;
  // where the scene draws the picture (render/OfficeScene.ts addBoard): the wall's face + 0.06
  near(officeBoardFaceZ(grid, between), 5 + T / 2 + 0.06);
  near(officeBoardFaceZ(grid, outer), 0.06);
  const scene = read('src/features/office/render/OfficeScene.ts');
  assert.match(scene, /const front = run\.other < 0 \? 0 : t \/ 2;/);
  assert.match(scene, /z = item\.line \+ front;[\s\S]{0,900}?picture\.position\.set\(cx, cy, z \+ 0\.06\);/);
  const raycaster = new Raycaster();
  /** Press the dot of the screen where this point of the board's picture is drawn (fx, fy: 0–1 across and up the picture; outside that: beside it). */
  const press = (item: OfficeWallItem, me: { x: number; z: number }, tilt: number, fov: number, fx: number, fy: number) => {
    const { camera, pose } = stageCamera(bounds, me, APP.half, APP.aspect, tilt, fov);
    const drawn = new Vector3(item.from + (item.to - item.from) * fx, item.y0 + (item.y1 - item.y0) * fy, officeBoardFaceZ(grid, item)).project(camera);
    raycaster.setFromCamera(new Vector2(drawn.x, drawn.y), camera);
    const { origin, direction } = raycaster.ray, t = -origin.y / direction.y;
    const aim = { x: origin.x + t * direction.x, z: origin.z + t * direction.z, ray: { ox: origin.x, oy: origin.y, oz: origin.z, dx: direction.x, dy: direction.y, dz: direction.z } };
    return officeBoardAimed(grid, items, aim, me, pose.position)?.id ?? null;
  };
  for (const tilt of [30, 40, 50, 62, 70, 80]) for (const fov of [0, 26, 60]) {
    for (const [item, me] of [[between, { x: 3.3, z: 7.4 }], [outer, { x: 3.3, z: 2.2 }]] as Array<[OfficeWallItem, { x: number; z: number }]>) {
      const label = `${tilt}/${fov} ${item.id}`;
      for (const fx of [0.02, 0.5, 0.98]) for (const fy of [0.03, 0.25, 0.5, 0.75, 0.97]) assert.equal(press(item, me, tilt, fov, fx, fy), item.id, `${label}: the picture at ${fx}, ${fy}`);
      // …and not the wall around it (a twentieth of the picture past each edge)
      for (const [fx, fy] of [[0.5, 1.05], [0.5, -0.05], [-0.02, 0.5], [1.02, 0.5]]) assert.equal(press(item, me, tilt, fov, fx, fy), null, `${label}: beside the picture at ${fx}, ${fy}`);
    }
  }
  // the smallest repro: tilt 80, the board on the wall between the rooms. Read at the wall's line (as it was), the middle of the
  // picture is not on the board: the line through it goes on down behind the face and meets z = 5 under the board's lower edge.
  {
    const me = { x: 3.3, z: 7.4 }, { camera } = stageCamera(bounds, me, APP.half, APP.aspect, 80, 0);
    const drawn = new Vector3(7.5, 1.7, officeBoardFaceZ(grid, between)).project(camera);
    raycaster.setFromCamera(new Vector2(drawn.x, drawn.y), camera);
    const { origin, direction } = raycaster.ray, atLine = origin.y + (5 - origin.z) / direction.z * direction.y;
    assert.ok(atLine < between.y0, `the middle of the picture, read at the wall's line, is ${atLine} cells up (the board starts at ${between.y0})`);
  }
  // the place on screen the panel grows from is the picture too: all four corners, at the depth it is drawn
  const stage = read('src/features/office/render/OfficeStage.ts');
  assert.match(stage, /private boardRect\(item: OfficeWallItem\): OfficeScreenRect \| null \{\r?\n\s*const z = officeBoardFaceZ\(this\.grid, item\);/);
  assert.match(stage, /for \(const \[x, y\] of \[\[item\.from, item\.y0\], \[item\.from, item\.y1\], \[item\.to, item\.y0\], \[item\.to, item\.y1\]\]\) \{\r?\n\s*const at = this\.project\(x, y, z\);/);
});

test('5) a window on the south kerb is pressed where its glass is drawn — the strip on top of the kerb — at every view, and the floor in front of it stays floor', () => {
  const LINE = 11;
  const layout = {
    version: 1, rooms: [{ id: 'room-1', name: 'room', rects: [{ x: 0, z: 0, w: 16, d: LINE }], floor: '#8a6f5a', wall: '#cfc8ba' }],
    wallItems: [{ id: 'window-s', kind: 'window', side: 'S', line: LINE, from: 6, to: 8, y0: 1.05, y1: 2.4 }], props: [], spawn: { x: 7.5, z: 8.5, dir: 'U' },
  } as unknown as OfficeLayout;
  const grid = buildOfficeGrid(layout, []), items = layout.wallItems, bounds = { x0: grid.x0, z0: grid.z0, x1: grid.x0 + grid.w, z1: grid.z0 + grid.d };
  // where the scene draws it: the kerb is a box 0.35 tall standing on the far side of the wall's line, the strip a box 0.1 tall on top
  // of it, 60% of the kerb's thickness and centred on it
  const scene = read('src/features/office/render/OfficeScene.ts'), CURB = 0.35, TOP = CURB + 0.1;
  assert.match(scene, /export const OFFICE_CURB_HEIGHT = 0\.35;/);
  assert.match(scene, /const strip = new Mesh\(own\(new BoxGeometry\(w, 0\.1, WALL_THICKNESS \* 0\.6\)\), shut\);\r?\n\s*strip\.position\.set\(mid, OFFICE_CURB_HEIGHT \+ 0\.05, item\.line \+ WALL_THICKNESS \/ 2\);/);
  assert.match(read('src/features/office/domain/officeWalls.ts'), /run\.side === 'S' \? run\.line \+ T \/ 2/);
  assert.match(read('src/features/office/domain/officeInteract.ts'), /const SOUTH_STRIP_DRAWN = 0\.45;/);
  const aimAt = (eye: { x: number; y: number; z: number }, x: number, y: number, z: number) => {
    const d = new Vector3(x - eye.x, y - eye.y, z - eye.z).normalize();
    return { x, z, ray: { ox: eye.x, oy: eye.y, oz: eye.z, dx: d.x, dy: d.y, dz: d.z } };
  };
  /** As it was: the line of sight read on the wall's line, taken for the window up to 0.6 of a cell above the floor. */
  const old = (eye: { x: number; y: number; z: number }, x: number, y: number, z: number): boolean => {
    const { ray } = aimAt(eye, x, y, z), t = (LINE - ray.oz) / ray.dz, at = ray.ox + t * ray.dx, up = ray.oy + t * ray.dy;
    return t > 0 && at >= 6 && at <= 8 && up >= 0 && up <= 0.6;
  };
  const glass: Array<[number, number, number, string]> = [];
  for (const x of [6.05, 6.6, 7, 7.4, 7.95]) {
    for (const part of [0.05, 0.5, 0.95]) glass.push([x, TOP, LINE + T / 2 + (part - 0.5) * T * 0.6, `its top at ${part}`]);
    for (const part of [0.1, 0.5, 0.9]) glass.push([x, CURB + part * 0.1, LINE + T * 0.8, `its south face at ${part}`]);
  }
  /** Is the kerb under the window, or the strip on it, in the way of the line of sight to that point? (Then that is what is drawn there.) */
  const kerbInTheWay = (eye: { x: number; y: number; z: number }, x: number, y: number, z: number) => throughBox([eye.x, eye.y, eye.z], [x, y, z], [6, 0, LINE], [8, TOP, LINE + T]);
  let missedBefore = 0, stolenBefore = 0, floors = 0;
  for (const size of SIZES) for (const tilt of [30, 40, 50, 62, 70, 80]) for (const fov of [0, 26, 46, 60]) for (const me of [{ x: 9.5, z: 7.5 }, { x: 7, z: 10.5 }, { x: 2.5, z: 4.5 }, { x: 13.5, z: 9.5 }]) {
    const { pose } = stageCamera(bounds, me, size.half, size.aspect, tilt, fov), eye = pose.position, label = `${tilt}/${fov} at ${size.half.toFixed(2)}, me at ${me.x}, ${me.z}`;
    const aimed = (x: number, y: number, z: number) => officeVentAimed(grid, items, aimAt(eye, x, y, z), me, eye)?.id ?? null;
    for (const [x, y, z, where] of glass) {
      assert.equal(aimed(x, y, z), 'window-s', `${label}: the strip at ${x}, ${where}`);
      if (!old(eye, x, y, z)) missedBefore++;
    }
    // the floor in front of the kerb, from half a cell away: where it is in plain sight it is floor (pressing it walks there); where
    // the kerb stands in the way of the line of sight (seen from the side it hides that much floor) the kerb is what is drawn there
    for (const x of [6.3, 7, 7.7]) for (const back of [0.52, 0.75, 1, 1.5]) {
      const hidden = kerbInTheWay(eye, x, 0, LINE - back);
      assert.equal(aimed(x, 0, LINE - back), hidden ? 'window-s' : null, `${label}: the floor ${back} in front at ${x} (${hidden ? 'behind the kerb' : 'in plain sight'})`);
      if (!hidden) { floors++; if (old(eye, x, 0, LINE - back)) stolenBefore++; }
    }
    // beside the window: the floor in front of the kerb there, and the top of the kerb
    for (const x of [5.5, 8.5]) for (const [y, z] of [[0, LINE - 0.2], [CURB, LINE + T / 2]]) {
      assert.equal(aimed(x, y, z), kerbInTheWay(eye, x, y, z) ? 'window-s' : null, `${label}: beside the window at ${x}, ${z}`);
    }
  }
  assert.ok(floors > 2000, `${floors} dots of floor in plain sight`);
  assert.ok(missedBefore > 3000 && stolenBefore > 100, `read on the wall's line, ${missedBefore} of the strip's dots were not the window and ${stolenBefore} of the floor's were`);
  // the smallest repros, at 1280×720 with me in front of the window. From above the strip is nowhere near the 0.6 above the line…
  const me = { x: 7, z: 9.5 }, at = (tilt: number, fov: number) => stageCamera(bounds, me, APP.half, APP.aspect, tilt, fov).pose.position;
  for (const [tilt, fov] of [[80, 0], [80, 60], [70, 26], [62, 60]]) {
    const eye = at(tilt, fov);
    assert.equal(old(eye, 7, TOP, LINE + T / 2), false, `${tilt}/${fov}: the middle of the strip, read on the line`);
    assert.equal(officeVentAimed(grid, items, aimAt(eye, 7, TOP, LINE + T / 2), me, eye)?.id, 'window-s', `${tilt}/${fov}`);
  }
  // …its south face never was (the default view included)…
  assert.equal(old(at(50, 26), 7, CURB + 0.05, LINE + T * 0.8), false);
  // …and seen from the side the 0.6 reached a whole cell of floor: at a tilt of 30, pressing the floor 0.9 in front opened the window
  assert.equal(old(at(30, 0), 7, 0, LINE - 0.9), true);
  assert.equal(officeVentAimed(grid, items, aimAt(at(30, 0), 7, 0, LINE - 0.9), me, at(30, 0)), null);
  // what is kept of the old reach: at the default tilt, a little of the floor right in front of the kerb still opens it (the strip is thin)
  assert.equal(kerbInTheWay(at(50, 0), 7, 0, LINE - 0.45), false);
  assert.equal(officeVentAimed(grid, items, aimAt(at(50, 0), 7, 0, LINE - 0.45), me, at(50, 0))?.id, 'window-s');
});

test('7) the view panel: the values of the view that is picked are written in the full text colour (the picked row is tinted)', () => {
  // measured in the app: the faint text colour on the tinted row is 4.3 : 1 on the dark theme (4.5 is the least for small text)
  const css = read('src/features/office/office.css');
  assert.match(css, /\.office-view-preset\[aria-pressed="true"\] span \{ color:rgb\(var\(--color-text-primary\)\); \}/);
  assert.match(css, /\.office-deco-item\[aria-pressed="true"\] \{ border-color:rgb\(var\(--color-accent\)\); background:rgb\(var\(--color-accent\) \/ 0\.18\); \}/);
  assert.match(read('src/features/office/ui/OfficeViewPanel.tsx'), /className="office-deco-item office-view-preset" aria-pressed=\{picked === preset\.id\}/);
});
