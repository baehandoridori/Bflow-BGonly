import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_TEXEL, OFFICE_WALL_HEIGHT } from '../src/shared/officeLayout.ts';
import {
  OFFICE_CAMERA_FOV_DEG, OFFICE_CAMERA_TILT_DEG, OFFICE_DOT_SCALE_MAX, OFFICE_DOT_SCALE_MIN, OFFICE_WALL_DROP_SECONDS, OFFICE_WALL_HIDE_REACH,
  OFFICE_WALL_HIDE_SIDE, OFFICE_ZOOM_MINIFY_MAX, easeOfficeFocus, officeCameraFocus, officeCameraPose, officeDeviceDotScale, officeDotScale,
  officeExpandBounds, officeFloorPoint, officeLowResView, officeScreenPoint, officeViewFits, officeWallHides, officeZoomMaxStep, officeZoomView,
} from '../src/features/office/domain/officeCamera.ts';
import { OFFICE_WALL_THICKNESS } from '../src/features/office/domain/officeWalls.ts';

const room = { x0: 0, z0: 0, x1: 16, z1: 11 };
const near = (actual: number, expected: number, slack = 1e-9) => assert.ok(Math.abs(actual - expected) <= slack, `${actual} vs ${expected}`);

test('the approved look: tilted 50 degrees, perspective 26, dots two to six times', () => {
  assert.deepEqual([OFFICE_CAMERA_TILT_DEG, OFFICE_CAMERA_FOV_DEG, OFFICE_DOT_SCALE_MIN, OFFICE_DOT_SCALE_MAX, OFFICE_TEXEL], [50, 26, 2, 6, 32]);
});

test('the dot size is the thickest whole multiple that still shows the whole room; never under 2, never over 6', () => {
  assert.equal(officeDotScale(940, 720, room), 2, 'the taster\'s stage');
  assert.equal(officeDotScale(1216, 664, room), 2, 'the app at 1280x720');
  assert.equal(officeDotScale(1856, 1024, room), 2, 'full HD: three times would cut the room off');
  assert.equal(officeDotScale(2496, 1384, room), 3);
  assert.equal(officeDotScale(3776, 2104, room), 5);
  assert.equal(officeDotScale(9000, 9000, room), 6);
  assert.equal(officeDotScale(300, 200, room), 2);
  assert.equal(officeDotScale(0, 0, room), 2);
  assert.equal(officeDotScale(Number.NaN, 700, room), 2);
  // a small room is shown bigger
  assert.equal(officeDotScale(1216, 664, { x0: 0, z0: 0, x1: 6, z1: 4 }), 4);
});

test('on screen a dot is always a whole number of real pixels, whatever the display scaling', () => {
  assert.deepEqual([1, 1.25, 1.5, 1.75, 2, 3].map((ratio) => officeDeviceDotScale(2, ratio)), [2, 3, 3, 4, 4, 6]);
  assert.deepEqual([1, 1.25, 1.5].map((ratio) => officeDeviceDotScale(3, ratio)), [3, 4, 5]);
  assert.equal(officeDeviceDotScale(2, 0), 2);
  assert.equal(officeDeviceDotScale(2, Number.NaN), 2);
  assert.equal(officeDeviceDotScale(2, 0.25), 1, 'never thinner than one pixel');
});

test('the low-resolution picture covers the screen: exact when it divides, a pixel over (cropped evenly) when it does not', () => {
  assert.deepEqual(officeLowResView(1824, 996, 3), { lowW: 608, lowH: 332, offsetX: 0, offsetY: 0 });
  assert.deepEqual(officeLowResView(1000, 701, 3), { lowW: 334, lowH: 234, offsetX: -1, offsetY: 0 });
  assert.deepEqual(officeLowResView(1001, 703, 4), { lowW: 251, lowH: 176, offsetX: -1, offsetY: 0 });
  assert.deepEqual(officeLowResView(1001, 701, 4), { lowW: 251, lowH: 176, offsetX: -1, offsetY: -1 });
  for (const [w, h, scale] of [[1824, 996, 3], [1000, 701, 3], [1001, 701, 4], [7, 5, 6]]) {
    const view = officeLowResView(w, h, scale);
    assert.ok(view.lowW * scale >= w && view.lowW * scale < w + scale);
    assert.ok(view.lowH * scale >= h && view.lowH * scale < h + scale);
    assert.ok(view.offsetX <= 0 && view.offsetX > -scale && view.offsetX + view.lowW * scale >= w);
    assert.ok(view.offsetY <= 0 && view.offsetY > -scale && view.offsetY + view.lowH * scale >= h);
  }
  assert.deepEqual(officeLowResView(0, 0, 3), { lowW: 1, lowH: 1, offsetX: -1, offsetY: -1 });
});

type P3 = { x: number; y: number; z: number };
/**
 * A plain look-at camera written out on its own (not the module's formula): where a point of the world lands on screen,
 * -1..1 both ways, right and up positive. null behind the camera. What the stage draws with is this camera (three's).
 */
function onScreen(pose: { position: P3; target: P3; fov: number }, aspect: number, point: P3): { u: number; v: number } | null {
  const sub = (a: P3, b: P3) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  const dot = (a: P3, b: P3) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a: P3, b: P3) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  const unit = (a: P3) => { const length = Math.hypot(a.x, a.y, a.z); return { x: a.x / length, y: a.y / length, z: a.z / length }; };
  const forward = unit(sub(pose.target, pose.position)), right = unit(cross(forward, { x: 0, y: 1, z: 0 })), up = cross(right, forward);
  const from = sub(point, pose.position), depth = dot(from, forward);
  if (!(depth > 0)) return null;
  const spread = Math.tan(pose.fov * Math.PI / 360);
  return { u: dot(from, right) / (depth * spread * aspect), v: dot(from, up) / (depth * spread) };
}
/** Where a point lands when the camera is where the module puts it for this character. */
function seen(bounds: { x0: number; z0: number; x1: number; z1: number }, me: { x: number; z: number }, half: number, aspect: number, tilt: number, fov: number) {
  const focus = officeCameraFocus(bounds, me, half, aspect, tilt, fov), pose = officeCameraPose(focus, half, bounds, tilt, fov);
  return { focus, pose, at: (x: number, y: number, z: number) => onScreen(pose, aspect, { x, y, z }) as { u: number; v: number } };
}
/** A small repeatable random source. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

test('the camera stays put when the room fits, and follows the character only along the side that overflows', () => {
  // a wide low screen: 40 by 9.5 cells of view at 2x on 2560x608 — the width fits, so it does not move sideways
  near(officeCameraFocus(room, { x: 2, z: 9 }, 4.75, 40 / 9.5).x, 8, 1e-9);
  near(officeCameraFocus(room, { x: 15, z: 1 }, 4.75, 40 / 9.5).x, 8, 1e-9);
  // everything fits: the room rests in the middle of the screen — as much room above the top of the north wall as below the south edge
  const all = seen(room, { x: 2, z: 9 }, 9, 2, 50, 26);
  near(all.focus.x, 8);
  const top = all.at(8, OFFICE_WALL_HEIGHT, -0.4).v, bottom = all.at(8, 0, 11.6).v;
  assert.ok(top < 1 && bottom > -1, 'both inside');
  near(1 - top, bottom + 1, 1e-6);
  assert.deepEqual(officeCameraFocus(room, { x: 14, z: 1 }, 9, 2), all.focus, 'wherever the character stands');
  // the app at 1280x720 (19 by 10.375 cells of view): the depth does not fit — it follows north and south, and stops at the edges
  const half = 332 / 64, aspect = 608 / 332;
  near(officeCameraFocus(room, { x: 8, z: 4.2 }, half, aspect).z, 4.2);
  near(seen(room, { x: 8, z: 10.5 }, half, aspect, 50, 26).at(8, 0, 11.6).v, -1, 1e-9);
  near(seen(room, { x: 8, z: 0.5 }, half, aspect, 50, 26).at(8, OFFICE_WALL_HEIGHT, -0.4).v, 1, 1e-9);
  // with perspective the near (south) rows are drawn bigger than the far ones: at that size the row at the bottom of the screen
  // is a little wider than the screen, so it follows sideways too — by under a cell — and without perspective it does not
  const west = officeCameraFocus(room, { x: 0.5, z: 4.2 }, half, aspect), east = officeCameraFocus(room, { x: 15.5, z: 4.2 }, half, aspect);
  assert.ok(west.x < 8 && west.x > 7 && east.x > 8 && east.x < 9, `${west.x} ${east.x}`);
  near(west.x + east.x, 16);
  near(officeCameraFocus(room, { x: 0.5, z: 4.2 }, half, aspect, 50, 0).x, 8);
  // a narrow window: it follows sideways, and stops where the room's edge (and someone standing at it) is still on screen
  const narrow = 1.2;
  near(officeCameraFocus(room, { x: 8.3, z: 4.2 }, half, narrow).x, 8.3);
  for (const me of [{ x: 0.5, z: 4.2 }, { x: 15.5, z: 4.2 }, { x: 0.5, z: 10.5 }, { x: 15.5, z: 0.5 }]) {
    const view = seen(room, me, half, narrow, 50, 26), sign = me.x < 8 ? -1 : 1, edge = me.x < 8 ? 0 : 16;
    // the lowest row of floor on screen: the room's south edge, or the bottom of the screen
    const row = Math.min(11.6, view.focus.z + (officeFloorPoint({ u: 0, v: -1 }, half, narrow) as { dz: number }).dz);
    const floor = view.at(edge + sign * 0.6, 0, row).u * sign, head = view.at(edge + sign * 0.3, 1.3, row).u * sign;
    assert.ok(floor <= 1 + 1e-9 && head <= 1 + 1e-9, `${JSON.stringify(me)} ${floor} ${head}`);
    near(Math.max(floor, head), 1, 1e-9);
  }
});

test('the camera eases towards its target, lands exactly, and jumps when motion is reduced', () => {
  const step = easeOfficeFocus({ x: 0, z: 0 }, { x: 1, z: 2 }, 1 / 60, false);
  assert.ok(step.x > 0 && step.x < 1 && step.z > 0 && step.z < 2 && !step.settled);
  near(step.z / step.x, 2, 1e-9);
  assert.deepEqual(easeOfficeFocus({ x: 0, z: 0 }, { x: 1, z: 2 }, 1 / 60, true), { x: 1, z: 2, settled: true });
  assert.deepEqual(easeOfficeFocus({ x: 0.999, z: 2.001 }, { x: 1, z: 2 }, 1 / 60, false), { x: 1, z: 2, settled: true });
  // a long frame never overshoots
  assert.deepEqual(easeOfficeFocus({ x: 0, z: 0 }, { x: 1, z: 2 }, 5, false), { x: 1, z: 2, settled: true });
  assert.deepEqual(easeOfficeFocus({ x: 0, z: 0 }, { x: 1, z: 2 }, -1, false), { x: 0, z: 0, settled: false });
  let at = { x: 0, z: 0 }, frames = 0;
  for (; frames < 600; frames++) { const next = easeOfficeFocus(at, { x: 3, z: 1 }, 1 / 60, false); at = next; if (next.settled) break; }
  assert.ok(frames > 10 && frames < 120, `settles in about a second (${frames} frames)`);
});

test('the camera looks down at 50 degrees, and its near and far limits hug the stage so the depth precision goes to the walls and boards', () => {
  const half = 332 / 64, focus = { x: 8, z: 5 };
  const pose = officeCameraPose(focus, half, room);
  const distance = half / Math.tan(13 * Math.PI / 180);
  assert.equal(pose.fov, 26);
  assert.deepEqual(pose.target, { x: 8, y: 0, z: 5 });
  near(Math.hypot(pose.position.y, pose.position.z - 5), distance, 1e-9);
  near(Math.atan2(pose.position.y, pose.position.z - 5) * 180 / Math.PI, 50, 1e-9);
  // (how upright sprites are hidden no longer takes a value from here: the sprite shader works it out per corner — officeViewVerify)
  assert.deepEqual(Object.keys(pose).sort(), ['far', 'fov', 'near', 'position', 'target']);
  // depth of a point along the viewing direction
  const sin = Math.sin(50 * Math.PI / 180), cos = Math.cos(50 * Math.PI / 180);
  const depth = (y: number, z: number) => distance - y * sin - (z - focus.z) * cos;
  const stage = [depth(OFFICE_WALL_HEIGHT, 11), depth(1.5, 11), depth(0, 11), depth(-1.02, 11), depth(OFFICE_WALL_HEIGHT, -0.3), depth(-1.02, -0.3), depth(0, 0)];
  for (const d of stage) assert.ok(d > pose.near && d < pose.far, `${d} within ${pose.near}..${pose.far}`);
  assert.ok(pose.near > 0.5);
  assert.ok(pose.far / pose.near < 4, `a tight range (${pose.far / pose.near})`);
  // wherever the camera follows to, the whole stage stays inside the range
  for (const z of [3.2, 5, 6.2]) {
    const followed = officeCameraPose({ x: 8, z }, half, room);
    const d = (y: number, pz: number) => distance - y * sin - (pz - z) * cos;
    for (const value of [d(OFFICE_WALL_HEIGHT, 11), d(-1.02, -0.3)]) assert.ok(value > followed.near && value < followed.far);
  }
  // perspective 0 is imitated by a very narrow angle from far away
  const flat = officeCameraPose(focus, half, room, 50, 0);
  assert.equal(flat.fov, 2);
  assert.ok(flat.near > 0.5 && flat.far > flat.near);
  // at every view the walls (and two cells over them) at the south end of the stage are inside the near limit
  for (const [tilt, fov] of [[80, 0], [80, 60], [72, 30], [62, 0], [50, 26], [30, 60], [40, 46]]) {
    const pose = officeCameraPose(focus, half, room, tilt, fov), s = Math.sin(tilt * Math.PI / 180), c = Math.cos(tilt * Math.PI / 180);
    const top = Math.hypot(pose.position.y, pose.position.z - focus.z) - (OFFICE_WALL_HEIGHT + 2) * s - (room.z1 + 1 - focus.z) * c;
    assert.ok(top > pose.near && pose.near >= 0.5 && top - pose.near < 0.5 + 1e-9, `${tilt}/${fov}: the walls' top at depth ${top}, ${pose.near}..${pose.far}`);
  }
  // where the camera is low (a tiny view, steep) or the tilt is not one to pick (straight down) the limits stay finite and in order
  for (const [tilt, fov, h] of [[75, 60, 1.9], [80, 60, 2.6], [90, 26, half], [90, 0, half]]) {
    const pose = officeCameraPose(focus, h, room, tilt, fov);
    assert.ok(Number.isFinite(pose.near) && Number.isFinite(pose.far) && pose.near >= 0.5 && pose.far > pose.near, `${tilt}/${fov} at ${h}: ${pose.near}..${pose.far}`);
  }
});

test('a big office: the camera follows the character both ways and stops at the office\'s edges', () => {
  const big = { x0: -20, z0: -10, x1: 44, z1: 54 };
  const half = 332 / 64, aspect = 608 / 332;
  assert.deepEqual(officeCameraFocus(big, { x: 3.3, z: 20.7 }, half, aspect), { x: 3.3, z: 20.7 });
  // the south-west corner: the south edge on the bottom of the screen, the west end (or someone standing at it) on its left
  const corner = seen(big, { x: -19.5, z: 53.5 }, half, aspect, 50, 26);
  near(corner.at(0, 0, 54.6).v, -1, 1e-9);
  near(Math.min(corner.at(-20.6, 0, 54.6).u, corner.at(-20.3, 1.3, 54.6).u), -1, 1e-9);
  // the north-east corner: the top of the north wall on the top of the screen; the east end is measured on the lowest row on screen
  const other = seen(big, { x: 43.5, z: -9.5 }, half, aspect, 50, 26);
  near(other.at(0, OFFICE_WALL_HEIGHT, -10.4).v, 1, 1e-9);
  const row = other.focus.z + (officeFloorPoint({ u: 0, v: -1 }, half, aspect) as { dz: number }).dz;
  near(Math.max(other.at(44.6, 0, row).u, other.at(44.3, 1.3, row).u), 1, 1e-9);
  assert.ok(Math.abs(other.at(43.5, 0, -9.5).u) < 1 && Math.abs(other.at(43.5, 0, -9.5).v) < 1, 'the character is on screen');
  assert.equal(officeViewFits(big, half, aspect), false);
  assert.equal(officeViewFits(room, half, aspect), false, 'the first room at the app\'s size: its depth does not fit');
  assert.equal(officeViewFits(room, half * 2, aspect), true);
  assert.deepEqual(officeExpandBounds(room, 6), { x0: -6, z0: -6, x1: 22, z1: 17 });
});

test('stepping back while decorating: thinner dots first, then the same picture over twice and four times the ground', () => {
  assert.equal(OFFICE_ZOOM_MINIFY_MAX, 4);
  assert.deepEqual(officeZoomView(3, 0), { scale: 3, minify: 1 });
  assert.deepEqual(officeZoomView(3, 1), { scale: 2, minify: 1 });
  assert.deepEqual(officeZoomView(3, 2), { scale: 1, minify: 1 });
  assert.deepEqual(officeZoomView(3, 3), { scale: 1, minify: 2 });
  assert.deepEqual(officeZoomView(3, 4), { scale: 1, minify: 4 });
  assert.equal(officeZoomMaxStep(3), 4);
  assert.deepEqual(officeZoomView(3, 9), { scale: 1, minify: 4 }, 'no further');
  assert.deepEqual(officeZoomView(1, 1), { scale: 1, minify: 2 });
  assert.equal(officeZoomMaxStep(1), 2);
  for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY]) assert.deepEqual(officeZoomView(2, bad), { scale: 2, minify: 1 });
  assert.deepEqual(officeZoomView(2.9, 1.9), { scale: 1, minify: 1 }, 'whole steps of whole dots');
});

test('where wall hiding is decided: an east–west wall hides my character while it stands just behind (north of) it', () => {
  // the wall is as tall as it is; seen from 50 degrees it covers the floor behind it for height / tan(50°)
  near(OFFICE_WALL_HIDE_REACH, OFFICE_WALL_HEIGHT / Math.tan(50 * Math.PI / 180));
  assert.ok(OFFICE_WALL_HIDE_REACH > 2.5 && OFFICE_WALL_HIDE_REACH < 2.53);
  assert.equal(OFFICE_WALL_DROP_SECONDS, 0.18, 'the app\'s "base" motion speed');
  const wall = { line: 11, from: 2, to: 8 };
  assert.equal(officeWallHides(wall, { x: 5, z: 10.7 }), true);
  assert.equal(officeWallHides(wall, { x: 5, z: 11 - OFFICE_WALL_HIDE_REACH + 0.01 }), true);
  assert.equal(officeWallHides(wall, { x: 5, z: 11 - OFFICE_WALL_HIDE_REACH - 0.01 }), false, 'far enough behind to be seen over it');
  assert.equal(officeWallHides(wall, { x: 5, z: 11.3 }), false, 'in front of it');
  assert.equal(officeWallHides(wall, { x: 5, z: 11 }), false, 'in the doorway itself');
  // a little past either end still counts (the body has a width)
  assert.equal(officeWallHides(wall, { x: 2 - OFFICE_WALL_HIDE_SIDE + 0.01, z: 10 }), true);
  assert.equal(officeWallHides(wall, { x: 2 - OFFICE_WALL_HIDE_SIDE - 0.01, z: 10 }), false);
  assert.equal(officeWallHides(wall, { x: 8 + OFFICE_WALL_HIDE_SIDE + 0.01, z: 10 }), false);
});

// ─── the view angle people choose: every calculation takes the tilt and the perspective ───

const VIEWS: Array<[number, number]> = [[50, 26], [62, 0], [40, 46], [30, 0], [30, 60], [80, 0], [80, 60], [55, 14]];
/** As in officeCamera.ts: a person's sprite with its bubble is this tall up the screen, and stands this far south of the north end of what is shown. */
const PERSON_TOP = 1.9, PERSON_INSET = 0.65;

test('the screen formula is the camera: a point lands where a look-at camera puts it, at every tilt and perspective', () => {
  const random = seeded(7);
  for (const [tilt, fov] of VIEWS) {
    for (let i = 0; i < 40; i++) {
      const half = 2 + random() * 20, aspect = 0.8 + random() * 2.2, focus = { x: random() * 30 - 15, z: random() * 30 - 15 };
      const pose = officeCameraPose(focus, half, room, tilt, fov);
      const point = { dx: random() * 40 - 20, y: random() * 3, dz: random() * 30 - 15 };
      const expected = onScreen(pose, aspect, { x: focus.x + point.dx, y: point.y, z: focus.z + point.dz });
      const actual = officeScreenPoint(point, half, aspect, tilt, fov);
      assert.equal(actual === null, expected === null, `${tilt}/${fov} ${JSON.stringify(point)}`);
      if (!actual || !expected) continue;
      // perspective 0 is drawn from very far away (a 2-degree lens): the same formula, a looser tolerance for the long distances
      const slack = 1e-7 * Math.max(1, Math.abs(expected.u), Math.abs(expected.v));
      near(actual.u, expected.u, slack); near(actual.v, expected.v, slack);
    }
    // the point looked at is the middle of the screen, and half the height of the screen holds `half` cells there
    const half = 12, pose = officeCameraPose({ x: 3, z: 4 }, half, room, tilt, fov), centre = onScreen(pose, 1.5, { x: 3, y: 0, z: 4 });
    near(centre?.u ?? 1, 0, 1e-9); near(centre?.v ?? 1, 0, 1e-9);
    near(Math.atan2(pose.position.y, pose.position.z - 4) * 180 / Math.PI, tilt, 1e-9);
    // the lens is the perspective that was picked — up to where the bottom of the screen would pass under the camera (tilt + half the lens = 90°)
    near(pose.fov, Math.min(Math.max(fov, 2), 2 * (90 - tilt)), 1e-9);
    near(officeScreenPoint({ dx: half * 1.5, y: 0, dz: 0 }, half, 1.5, tilt, fov)?.u ?? 0, 1, 1e-9);
  }
});

test('a narrow view with strong perspective: the camera does not come down to the walls — past that the perspective dial changes nothing', () => {
  // the app at 1280x720 with the first room (5.19 cells of half height): only the lowest tilts with the strongest perspective are held back
  const half = 332 / 64, focus = { x: 8, z: 5 };
  // (steep tilts are held back for another reason — the floor under the camera: tests/officeViewVerify.test.ts)
  for (const [tilt, fov] of [[50, 26], [62, 0], [40, 46], [50, 60], [60, 60], [80, 20], [38, 46]]) assert.equal(officeCameraPose(focus, half, room, tilt, fov).fov, Math.max(fov, 2), `${tilt}/${fov}`);
  const held = officeCameraPose(focus, half, room, 30, 60);
  assert.ok(held.fov < 60 && held.fov > 40, `${held.fov}`);
  near(held.position.y, OFFICE_WALL_HEIGHT * 2, 1e-9);
  assert.deepEqual(officeCameraPose(focus, half, room, 30, 52), held, 'the same picture from there on');
  near(Math.atan2(held.position.y, held.position.z - 5) * 180 / Math.PI, 30, 1e-9);
  // a big window is not held back at all, a tiny view (a three-cell room drawn six times) is held back more
  assert.equal(officeCameraPose(focus, 512 / 64, room, 30, 60).fov, 60);
  const tiny = officeCameraPose(focus, 1.9, room, 50, 60);
  assert.ok(tiny.fov < 30 && tiny.position.y >= OFFICE_WALL_HEIGHT * 2 - 1e-9, `${tiny.fov}`);
  // and the screen formula follows the same limit: the point under the mouse is still the point the camera draws there
  const at = officeScreenPoint({ dx: 2, y: 1, dz: 1.5 }, half, 1.8, 30, 60), drawn = onScreen(held, 1.8, { x: 10, y: 1, z: 6.5 });
  near(at?.u ?? 9, drawn?.u ?? 0, 1e-9); near(at?.v ?? 9, drawn?.v ?? 0, 1e-9);
});

test('from the screen back to the floor: what is pressed is the cell under the mouse, at the ends of both dials too', () => {
  const random = seeded(11);
  for (const [tilt, fov] of VIEWS) {
    for (let i = 0; i < 60; i++) {
      const half = 2 + random() * 20, aspect = 0.8 + random() * 2.2;
      // a point of the floor that is on screen
      const screen = { u: random() * 2 - 1, v: random() * 2 - 1 }, floor = officeFloorPoint(screen, half, aspect, tilt, fov);
      if (!floor) { assert.ok(tilt === 30 && fov === 60 && screen.v > 0.99, 'only the horizon itself points at no floor'); continue; }
      const back = officeScreenPoint({ dx: floor.dx, y: 0, dz: floor.dz }, half, aspect, tilt, fov);
      assert.ok(back);
      near(back.u, screen.u, 1e-7); near(back.v, screen.v, 1e-7);
      // and the other way round, from a cell to the screen and back
      const cell = { dx: random() * 20 - 10, dz: random() * 6 - 3 }, at = officeScreenPoint({ ...cell, y: 0 }, half, aspect, tilt, fov);
      if (!at) continue;
      const again = officeFloorPoint(at, half, aspect, tilt, fov);
      assert.ok(again);
      near(again.dx, cell.dx, 1e-6); near(again.dz, cell.dz, 1e-6);
    }
  }
  // the bottom of the screen is nearer than the top is far: perspective draws the near floor bigger
  const south = (officeFloorPoint({ u: 0, v: -1 }, 5, 1.8, 50, 26) as { dz: number }).dz, north = -(officeFloorPoint({ u: 0, v: 1 }, 5, 1.8, 50, 26) as { dz: number }).dz;
  assert.ok(south > 0 && north > south * 1.2, `${south} ${north}`);
  near((officeFloorPoint({ u: 0, v: -1 }, 5, 1.8, 50, 0) as { dz: number }).dz, 5 / Math.sin(50 * Math.PI / 180), 0.1);
});

test('whatever the tilt, the perspective, the size of the office and of the window: what fits is whole on screen, and the character never leaves it', () => {
  const random = seeded(2026), between = (a: number, b: number) => a + random() * (b - a);
  let fitted = 0, followed = 0;
  for (let i = 0; i < 1500; i++) {
    // the ends of both dials come up often
    const tilt = i % 7 === 0 ? 30 : i % 7 === 1 ? 80 : between(30, 80), fov = i % 5 === 0 ? 0 : i % 5 === 1 ? 60 : between(0, 60);
    const x0 = between(-20, 20), z0 = between(-20, 20), bounds = { x0, z0, x1: x0 + between(3, 64), z1: z0 + between(3, 64) };
    const half = between(2.5, 40), aspect = between(0.9, 3);
    const me = { x: between(bounds.x0 + 0.3, bounds.x1 - 0.3), z: between(bounds.z0 + 0.3, bounds.z1 - 0.3) };
    const view = seen(bounds, me, half, aspect, tilt, fov), label = `${i}: ${tilt.toFixed(1)}/${fov.toFixed(1)} ${JSON.stringify(bounds)} ${half.toFixed(2)}x${aspect.toFixed(2)} ${JSON.stringify(me)}`;
    const inside = (x: number, y: number, z: number, what: string) => {
      const at = onScreen(view.pose, aspect, { x, y, z });
      assert.ok(at && Math.abs(at.u) <= 1 + 1e-6 && Math.abs(at.v) <= 1 + 1e-6, `${what} — ${label} → ${JSON.stringify(at)}`);
    };
    const sin = Math.sin(tilt * Math.PI / 180), cos = Math.cos(tilt * Math.PI / 180), distance = Math.hypot(view.pose.position.y, view.pose.position.z - view.focus.z);
    // the character, feet to head, with the width of its body
    for (const side of [-0.3, 0.3]) { inside(me.x + side, 0, me.z, 'feet'); inside(me.x + side, 1.3, me.z, 'head'); }
    // …and as it is drawn: a sprite that faces the screen, 1.5 cells up the screen from its feet whatever the tilt, with the speech
    // bubble on top (1.9). Up the screen is (0, cos, -sin) in the world — the same depth as the feet.
    inside(me.x, PERSON_TOP * cos, me.z - PERSON_TOP * sin, 'the top of the sprite and its bubble');
    // whatever of the stage is on screen — floor, people, the tops of the walls — is within the camera's near and far limits
    assert.ok(view.pose.near >= 0.5 && view.pose.far > view.pose.near);
    for (let step = 0; step <= 12; step++) {
      const z = bounds.z0 - 0.4 + (bounds.z1 + 1 - bounds.z0) * step / 12;
      for (const y of [0, 1.3, OFFICE_WALL_HEIGHT]) {
        const at = onScreen(view.pose, aspect, { x: view.focus.x, y, z });
        if (!at || Math.abs(at.v) > 1) continue;
        const depth = distance - y * sin - (z - view.focus.z) * cos;
        assert.ok(depth > view.pose.near && depth < view.pose.far, `depth ${depth} in ${view.pose.near}..${view.pose.far} at y ${y} z ${z} — ${label}`);
      }
    }
    // the camera stays well above the walls, however narrow the view and strong the perspective
    assert.ok(view.pose.position.y >= OFFICE_WALL_HEIGHT * 2 - 1e-9, `camera at ${view.pose.position.y} — ${label}`);
    if (officeViewFits(bounds, half, aspect, tilt, fov)) {
      fitted++;
      for (const x of [bounds.x0 - 0.6, bounds.x1 + 0.6]) { inside(x, 0, bounds.z1 + 0.6, 'south corner'); inside(x, 0, bounds.z0 - 0.4, 'north corner'); }
      for (const x of [bounds.x0, bounds.x1]) { inside(x, OFFICE_WALL_HEIGHT, bounds.z0 - 0.4, 'top of the north wall'); inside(x, 1.3, bounds.z1, 'someone in a south corner'); }
      // and it rests there: the same wherever the character stands
      assert.deepEqual(officeCameraFocus(bounds, { x: bounds.x0 + 0.3, z: bounds.z1 - 0.3 }, half, aspect, tilt, fov), view.focus, label);
    } else {
      followed++;
      // it never shows more of the outside than it has to: past the south edge and past the top of the north wall only when the depth fits.
      // From above the wall is low on the screen and someone standing against it is taller: then the top is that person's head (and bubble).
      const south = onScreen(view.pose, aspect, { x: view.focus.x, y: 0, z: bounds.z1 + 0.6 }), wallTop = onScreen(view.pose, aspect, { x: view.focus.x, y: OFFICE_WALL_HEIGHT, z: bounds.z0 - 0.4 });
      const personTop = onScreen(view.pose, aspect, { x: view.focus.x, y: PERSON_TOP * cos, z: bounds.z0 - 0.4 + PERSON_INSET - PERSON_TOP * sin });
      const north = wallTop && personTop ? (wallTop.v > personTop.v ? wallTop : personTop) : null;
      const depthFits = !!south && !!north && south.v >= -1 - 1e-6 && north.v <= 1 + 1e-6;
      if (!depthFits) assert.ok((!south || south.v <= -1 + 1e-6) && (!north || north.v >= 1 - 1e-6), `no empty band above or below — ${label}`);
    }
  }
  assert.ok(fitted > 200 && followed > 200, `both kinds came up (${fitted} fit, ${followed} followed)`);
});

test('wall hiding follows the view: the lower the tilt and the stronger the perspective, the further behind a wall it hides', () => {
  const half = 512 / 64, focus = { x: 8, z: 5.5 }, wall = { line: 5.5, from: 0, to: 16 };
  /** How far behind (north of) the wall my character is still hidden, at this view. */
  const reach = (tilt: number, fov: number, line = wall.line) => {
    const eye = officeCameraPose(focus, half, room, tilt, fov).position;
    let lo = 0, hi = 80;
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (officeWallHides({ ...wall, line }, { x: 8, z: line - mid }, eye)) lo = mid; else hi = mid; }
    return lo;
  };
  // without perspective it is the height of the wall over the tangent of the tilt (the camera is very far away) — measured from the
  // wall's far face, the one on my side: a wall's thickness north of its line
  for (const tilt of [30, 40, 50, 62, 80]) near(reach(tilt, 0), OFFICE_WALL_HEIGHT / Math.tan(tilt * Math.PI / 180) + OFFICE_WALL_THICKNESS, 0.08);
  // at the default view, for a wall in the middle of the screen, it is about what the fixed reach was (plus that thickness)
  near(reach(50, 26), OFFICE_WALL_HIDE_REACH + OFFICE_WALL_THICKNESS, 0.4);
  // it depends on the tilt…
  assert.ok(reach(30, 26) > reach(40, 26) && reach(40, 26) > reach(50, 26) && reach(50, 26) > reach(62, 26) && reach(62, 26) > reach(80, 26));
  assert.ok(reach(30, 26) > 5 && reach(80, 26) < 1, `${reach(30, 26)} ${reach(80, 26)}`);
  // …on the perspective, and on where on screen the wall is: far (north) walls hide more than near ones
  assert.ok(reach(50, 60) > reach(50, 26) && reach(50, 26) > reach(50, 0));
  assert.ok(reach(50, 26, 1) > reach(50, 26, 5.5) && reach(50, 26, 5.5) > reach(50, 26, 10));
  // it is what the camera sees: hidden exactly when my feet are drawn below the top edge of the wall — the edge on my side (same column of the screen)
  const random = seeded(5);
  for (let i = 0; i < 400; i++) {
    const [tilt, fov] = VIEWS[i % VIEWS.length], pose = officeCameraPose(focus, half, room, tilt, fov), line = 1 + random() * 9;
    const me = { x: 8, z: line - 0.05 - random() * 12 }, feet = onScreen(pose, 1.8, { x: 8, y: 0, z: me.z }), top = onScreen(pose, 1.8, { x: 8, y: OFFICE_WALL_HEIGHT, z: line - OFFICE_WALL_THICKNESS });
    if (!feet || !top || Math.abs(feet.v - top.v) < 1e-6) continue;
    assert.equal(officeWallHides({ ...wall, line }, me, pose.position), feet.v < top.v, `${tilt}/${fov} wall ${line} me ${me.z}`);
  }
  // in front of it, in the doorway itself, and past its ends: never
  const eye = officeCameraPose(focus, half, room, 40, 46).position;
  assert.equal(officeWallHides(wall, { x: 8, z: 5.8 }, eye), false);
  assert.equal(officeWallHides(wall, { x: 8, z: 5.5 }, eye), false);
  assert.equal(officeWallHides({ line: 5.5, from: 2, to: 6 }, { x: 8, z: 5 }, eye), false, 'beside the wall');
  assert.equal(officeWallHides({ line: 5.5, from: 2, to: 7.5 }, { x: 8, z: 5 }, eye), true, 'half a body past its end still counts');
  // a wall the camera is north of hides nothing (the stage's camera never is: the floor under it is not on screen — tests/officeViewVerify.test.ts)
  assert.equal(officeWallHides({ ...wall, line: 10 }, { x: 8, z: 9.8 }, { x: 8, y: 9, z: 7 }), false);
  // no camera given: the fixed reach of the default view, as before
  assert.equal(officeWallHides(wall, { x: 8, z: 5.5 - OFFICE_WALL_HIDE_REACH + 0.01 }, null), true);
  assert.equal(officeWallHides(wall, { x: 8, z: 5.5 - OFFICE_WALL_HIDE_REACH - 0.01 }), false);
});
