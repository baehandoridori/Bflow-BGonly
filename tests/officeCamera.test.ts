import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_TEXEL, OFFICE_WALL_HEIGHT } from '../src/shared/officeLayout.ts';
import {
  OFFICE_CAMERA_FOV_DEG, OFFICE_CAMERA_TILT_DEG, OFFICE_DOT_SCALE_MAX, OFFICE_DOT_SCALE_MIN, OFFICE_WALL_DROP_SECONDS, OFFICE_WALL_HIDE_REACH,
  OFFICE_WALL_HIDE_SIDE, OFFICE_ZOOM_MINIFY_MAX, easeOfficeFocus, officeCameraFocus, officeCameraPose, officeDeviceDotScale, officeDotScale,
  officeExpandBounds, officeLowResView, officeViewFits, officeWallHides, officeZoomMaxStep, officeZoomView,
} from '../src/features/office/domain/officeCamera.ts';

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

test('the camera stays put when the room fits, and follows the character only along the side that overflows', () => {
  // a wide low screen: 40 by 9.5 cells of view at 2x on 2560x608
  const wide = officeCameraFocus(room, { x: 2, z: 9 }, 4.75, 40 / 9.5);
  near(wide.x, 8, 1e-9);
  // everything fits: centre of the room plus the standing north wall
  const all = officeCameraFocus(room, { x: 2, z: 9 }, 9, 2);
  near(all.x, 8);
  near(all.z, (0 - OFFICE_WALL_HEIGHT / Math.tan(50 * Math.PI / 180) - 0.4 + 11.6) / 2);
  assert.deepEqual(officeCameraFocus(room, { x: 14, z: 1 }, 9, 2), all, 'wherever the character stands');
  // the app at 1280x720 (19 by 10.375 cells of view): the width fits, the depth does not — it follows north and south only
  const half = 332 / 64, aspect = 608 / 332, depth = half / Math.sin(50 * Math.PI / 180);
  const middle = officeCameraFocus(room, { x: 2, z: 4.2 }, half, aspect);
  near(middle.x, 8); near(middle.z, 4.2);
  near(officeCameraFocus(room, { x: 8, z: 10.5 }, half, aspect).z, 11.6 - depth);
  near(officeCameraFocus(room, { x: 8, z: 0.5 }, half, aspect).z, -OFFICE_WALL_HEIGHT / Math.tan(50 * Math.PI / 180) - 0.4 + depth);
  // a narrow window: it follows sideways too, and stops at the room's edges
  const narrow = 1.2;
  near(officeCameraFocus(room, { x: 8.3, z: 4.2 }, half, narrow).x, 8.3);
  near(officeCameraFocus(room, { x: 0.5, z: 4.2 }, half, narrow).x, -0.6 + half * narrow);
  near(officeCameraFocus(room, { x: 15.5, z: 4.2 }, half, narrow).x, 16.6 - half * narrow);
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
  near(pose.stretch, 1 / Math.cos(50 * Math.PI / 180), 1e-9);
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
  assert.equal(officeCameraPose(focus, half, room, 90, 26).stretch, 3, 'looking straight down the stretch is capped');
});

test('a big office: the camera follows the character both ways and stops at the office\'s edges', () => {
  const big = { x0: -20, z0: -10, x1: 44, z1: 54 };
  const half = 332 / 64, aspect = 608 / 332, depth = half / Math.sin(50 * Math.PI / 180), back = OFFICE_WALL_HEIGHT / Math.tan(50 * Math.PI / 180);
  assert.deepEqual(officeCameraFocus(big, { x: 3.3, z: 20.7 }, half, aspect), { x: 3.3, z: 20.7 });
  const corner = officeCameraFocus(big, { x: -19.5, z: 53.5 }, half, aspect);
  near(corner.x, -20.6 + half * aspect); near(corner.z, 54.6 - depth);
  const other = officeCameraFocus(big, { x: 43.5, z: -9.5 }, half, aspect);
  near(other.x, 44.6 - half * aspect); near(other.z, -10 - back - 0.4 + depth);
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
