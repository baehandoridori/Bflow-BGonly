/**
 * 사무실의 시점(기울기와 원근) — 보는 사람이 고르고, 이 PC 의 설정에 적는다.
 * 카메라 계산(어디가 화면에 담기는지, 벽이 어디까지 가리는지)은 tests/officeCamera.test.ts 가 본다. 여기는 고르는 값의 규칙,
 * 저장과 읽기, 그리고 무대·화면이 그 값을 어떻게 쓰는지(소스의 약속)를 본다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from 'three';
import {
  OFFICE_VIEW_DEFAULT, OFFICE_VIEW_FOV, OFFICE_VIEW_PRESETS, OFFICE_VIEW_TILT, easeOfficeViewAngle, officeCameraFocus, officeCameraPose,
  officeScreenPoint, officeViewAngle, officeViewPresetOf, officeViewSame, parseOfficeViewAngle,
} from '../src/features/office/domain/officeCamera.ts';
import { officeHeadUp } from '../src/features/office/render/officePeople.ts';
import { officeViewFromPrefs, saveOfficeView } from '../src/features/office/officeViewPrefs.ts';
import { loadPreferences, savePreferences } from '../src/services/settingsService.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the three views to pick from are the taster\'s, and the default is the approved one', () => {
  assert.deepEqual(OFFICE_VIEW_DEFAULT, { tilt: 50, fov: 26 });
  assert.deepEqual(OFFICE_VIEW_PRESETS.map((preset) => [preset.id, preset.name, preset.tilt, preset.fov]), [
    ['flat', '납작 탑뷰', 62, 0], ['dp', 'DP식 2.5D', 50, 26], ['deep', '깊은 원근', 40, 46],
  ]);
  assert.deepEqual([OFFICE_VIEW_TILT, OFFICE_VIEW_FOV], [{ min: 30, max: 80, step: 1 }, { min: 0, max: 60, step: 2 }]);
  for (const preset of OFFICE_VIEW_PRESETS) {
    // each of them is a value the dials can show, and is recognised again
    assert.deepEqual(officeViewAngle(preset.tilt, preset.fov), { tilt: preset.tilt, fov: preset.fov });
    assert.equal(officeViewPresetOf({ tilt: preset.tilt, fov: preset.fov }), preset.id);
  }
  assert.equal(officeViewPresetOf(OFFICE_VIEW_DEFAULT), 'dp');
  assert.equal(officeViewPresetOf({ tilt: 51, fov: 26 }), null, 'a value set by hand is none of them');
  assert.equal(officeViewSame({ tilt: 50, fov: 26 }, { tilt: 50, fov: 26 }), true);
  assert.equal(officeViewSame({ tilt: 50, fov: 26 }, { tilt: 50, fov: 28 }), false);
});

test('v1.170.0: the view buttons say the old names (납작 탑뷰 · DP식 2.5D · 깊은 원근), on the button and under the mouse alike, from one place', () => {
  const panel = read('src/features/office/ui/OfficeViewPanel.tsx').replace(/\r\n/g, '\n');
  assert.match(panel, /<b>\{preset\.name\}<\/b>/, 'the button shows the preset\'s own name');
  assert.match(panel, /title=\{`\$\{preset\.name\} · 기울기 \$\{preset\.tilt\}° · 원근 \$\{officeFovLabel\(preset\.fov\)\}`\}/, 'and so does the name under the mouse');
  assert.doesNotMatch(panel, /PRESET_LABELS/, 'no second list of names in the panel');
  for (const word of ['위에서 보기', '기본 2.5D', '깊이감 강조']) assert.ok(!panel.includes(word), `the newer name ${word} is gone`);
});

test('a view is always one the dials can show: cut to the ends, put on the dial\'s marks', () => {
  assert.deepEqual(officeViewAngle(29, -3), { tilt: 30, fov: 0 });
  assert.deepEqual(officeViewAngle(81, 61), { tilt: 80, fov: 60 });
  assert.deepEqual(officeViewAngle(-1e9, 1e9), { tilt: 30, fov: 60 });
  assert.deepEqual(officeViewAngle(50.4, 26.9), { tilt: 50, fov: 26 });
  assert.deepEqual(officeViewAngle(50.6, 27.1), { tilt: 51, fov: 28 });
  assert.deepEqual(officeViewAngle(30, 0), { tilt: 30, fov: 0 });
  assert.deepEqual(officeViewAngle(80, 60), { tilt: 80, fov: 60 });
  // not a number: that one goes back to the default, the other is kept
  assert.deepEqual(officeViewAngle(Number.NaN, 40), { tilt: 50, fov: 40 });
  assert.deepEqual(officeViewAngle(70, Number.POSITIVE_INFINITY), { tilt: 70, fov: 26 });
  // every mark of both dials is kept as it is
  for (let tilt = 30; tilt <= 80; tilt++) assert.equal(officeViewAngle(tilt, 0).tilt, tilt);
  for (let fov = 0; fov <= 60; fov += 2) assert.equal(officeViewAngle(50, fov).fov, fov);
});

test('a saved view that is broken reads as the default; a number out of range is cut to the end', () => {
  for (const broken of [undefined, null, 'flat', 50, true, [], [62, 0], {}, { tilt: 62 }, { fov: 0 }, { tilt: '62', fov: 0 }, { tilt: 62, fov: null },
    { tilt: Number.NaN, fov: 0 }, { tilt: 62, fov: Number.POSITIVE_INFINITY }]) {
    assert.deepEqual(parseOfficeViewAngle(broken), { tilt: 50, fov: 26 }, JSON.stringify(broken));
  }
  assert.deepEqual(parseOfficeViewAngle({ tilt: 62, fov: 0 }), { tilt: 62, fov: 0 });
  assert.deepEqual(parseOfficeViewAngle({ tilt: 999, fov: -5 }), { tilt: 80, fov: 0 });
  assert.deepEqual(parseOfficeViewAngle({ tilt: 44.5, fov: 13, extra: 'kept out' }), { tilt: 45, fov: 14 });
  // what comes back is the reader's own: changing it does not change the default
  const mine = parseOfficeViewAngle(null);
  mine.tilt = 77;
  assert.deepEqual(OFFICE_VIEW_DEFAULT, { tilt: 50, fov: 26 });
  assert.deepEqual(parseOfficeViewAngle(undefined), { tilt: 50, fov: 26 });
});

test('picking one of the three views glides there in about a second; dragging a dial and reduced motion jump', () => {
  const from = { tilt: 50, fov: 26 }, to = { tilt: 62, fov: 0 };
  const step = easeOfficeViewAngle(from, to, 1 / 60, false);
  assert.ok(step.tilt > 50 && step.tilt < 62 && step.fov < 26 && step.fov > 2 && !step.settled);
  assert.deepEqual(easeOfficeViewAngle(from, to, 1 / 60, true), { tilt: 62, fov: 0, settled: true });
  assert.deepEqual(easeOfficeViewAngle(from, to, 5, false), { tilt: 62, fov: 0, settled: true }, 'a long frame never overshoots');
  assert.deepEqual(easeOfficeViewAngle(from, to, -1, false), { tilt: 50, fov: 26, settled: false });
  let at: { tilt: number; fov: number } = from, frames = 0, last = from.tilt;
  for (; frames < 600; frames++) {
    const next = easeOfficeViewAngle(at, to, 1 / 60, false);
    assert.ok(next.tilt >= last && next.tilt <= 62 && next.fov <= 26 && next.fov >= 0, 'one way, never past the target');
    last = next.tilt; at = next;
    if (next.settled) break;
  }
  assert.deepEqual(at, { tilt: 62, fov: 0, settled: true }, 'it lands exactly on what was picked');
  assert.ok(frames > 10 && frames < 120, `settles in about a second (${frames} frames)`);
  // already there: nothing to draw
  assert.deepEqual(easeOfficeViewAngle(to, to, 1 / 60, false), { tilt: 62, fov: 0, settled: true });
  // perspective 0 and 2 are the same picture (0 is drawn with a 2-degree lens): no frames are spent between them
  assert.deepEqual(easeOfficeViewAngle({ tilt: 62, fov: 0 }, { tilt: 62, fov: 2 }, 1 / 60, false), { tilt: 62, fov: 2, settled: true });
  // the other way, towards the deep view
  let deep: { tilt: number; fov: number } = { tilt: 62, fov: 0 }, count = 0;
  for (; count < 600; count++) { const next = easeOfficeViewAngle(deep, { tilt: 40, fov: 46 }, 1 / 60, false); deep = next; if (next.settled) break; }
  assert.deepEqual(deep, { tilt: 40, fov: 46, settled: true });
});

test('the view is kept in this PC\'s preferences, beside the other settings: saved without touching them, read back, and a broken value is the default', async () => {
  type Globals = Record<string, unknown>;
  const g = globalThis as Globals, before = g.window;
  const disk: Record<string, unknown> = { 'preferences.json': { motionLevel: 'lite', officeStartAtDesk: true, officeNotesSeen: { u1: '2026-12-10T00:00:00.000Z' } } };
  const writes: string[] = [];
  g.window = {
    electronAPI: {
      readSettings: async (file: string) => (file in disk ? structuredClone(disk[file]) : null),
      writeSettings: async (file: string, data: unknown) => { writes.push(file); disk[file] = structuredClone(data); return true; },
    },
  };
  const bridge = { load: loadPreferences, save: savePreferences };
  try {
    // nothing chosen yet: the default
    assert.deepEqual(officeViewFromPrefs(await loadPreferences()), { tilt: 50, fov: 26 });
    assert.equal(await saveOfficeView(bridge, { tilt: 62, fov: 0 }), true);
    assert.deepEqual(writes, ['preferences.json'], 'one write, to the preferences — not to the layout');
    assert.deepEqual(disk['preferences.json'], {
      motionLevel: 'lite', officeStartAtDesk: true, officeNotesSeen: { u1: '2026-12-10T00:00:00.000Z' }, officeView: { tilt: 62, fov: 0 },
    }, 'the other settings are as they were');
    // closed and opened again: the same view
    assert.deepEqual(officeViewFromPrefs(await loadPreferences()), { tilt: 62, fov: 0 });
    assert.equal(await saveOfficeView(bridge, { tilt: 40, fov: 46 }), true);
    assert.deepEqual(officeViewFromPrefs(await loadPreferences()), { tilt: 40, fov: 46 });
    // a value someone broke by hand: the default, and the next save puts a good one back
    for (const broken of ['deep', { tilt: 'x', fov: 1 }, [40, 46], null]) {
      disk['preferences.json'] = { motionLevel: 'lite', officeView: broken };
      assert.deepEqual(officeViewFromPrefs(await loadPreferences()), { tilt: 50, fov: 26 }, JSON.stringify(broken));
    }
    disk['preferences.json'] = { officeView: { tilt: 200, fov: 7 } };
    assert.deepEqual(officeViewFromPrefs(await loadPreferences()), { tilt: 80, fov: 8 }, 'out of range: cut, not thrown away');
    // no preferences file yet (a new PC, or the preview): the default, and saving makes one with the view alone
    delete disk['preferences.json'];
    assert.deepEqual(officeViewFromPrefs(await loadPreferences()), { tilt: 50, fov: 26 });
    assert.equal(await saveOfficeView(bridge, { tilt: 70, fov: 10 }), true);
    assert.deepEqual(disk['preferences.json'], { officeView: { tilt: 70, fov: 10 } });
    // only the two numbers are written, whatever object is handed in
    assert.equal(await saveOfficeView(bridge, { tilt: 33, fov: 4, settled: true } as never), true);
    assert.deepEqual(disk['preferences.json'], { officeView: { tilt: 33, fov: 4 } });
    // the write fails: false, and nothing is thrown (the screen says so and keeps the view)
    const original = console.error;
    console.error = () => undefined;
    try {
      (g.window as { electronAPI: Record<string, unknown> }).electronAPI.writeSettings = async () => false;
      assert.equal(await saveOfficeView(bridge, { tilt: 62, fov: 0 }), false);
      (g.window as { electronAPI: Record<string, unknown> }).electronAPI.writeSettings = async () => { throw new Error('EPERM'); };
      assert.equal(await saveOfficeView(bridge, { tilt: 62, fov: 0 }), false);
    } finally {
      console.error = original;
    }
  } finally {
    g.window = before;
  }
});

test('saving the view never wipes the other settings: a preferences file that was there and cannot be read this once is left alone', async () => {
  // The file was there when the office opened, and this once it cannot be read (a hiccup of the disk): nothing is written —
  // a file with the view alone would wipe every other setting. On a PC that never had the file, the view alone is written.
  const kept = { theme: 'light', officeStartAtDesk: true };
  let disk: Record<string, unknown> | null = { ...kept }, readable = true, writes = 0;
  const flaky = {
    load: async () => (readable && disk ? { ...disk } : null),
    save: async (prefs: Record<string, unknown>) => { writes++; disk = prefs; return true; },
  };
  readable = false;
  assert.equal(await saveOfficeView(flaky, { tilt: 62, fov: 0 }, true), false);
  assert.equal(writes, 0);
  assert.deepEqual(disk, kept, 'the other settings are still there');
  readable = true;
  assert.equal(await saveOfficeView(flaky, { tilt: 62, fov: 0 }, true), true);
  assert.deepEqual(disk, { ...kept, officeView: { tilt: 62, fov: 0 } });
  disk = null;
  assert.equal(await saveOfficeView(flaky, { tilt: 44, fov: 12 }, false), true);
  assert.deepEqual(disk, { officeView: { tilt: 44, fov: 12 } });
  // a read or a write that throws is a failed save, not an unhandled error
  assert.equal(await saveOfficeView({ load: async () => { throw new Error('EIO'); }, save: flaky.save }, { tilt: 44, fov: 12 }, true), false);
  assert.equal(await saveOfficeView({ load: flaky.load, save: async () => { throw new Error('EPERM'); } }, { tilt: 44, fov: 12 }, true), false);
  // the screen passes what it saw when the office opened, and from then on knows the file is there
  const view = read('src/features/office/OfficeView.tsx');
  assert.match(view, /saveOfficeView\(\{ load: loadPreferences, save: savePreferences \}, next, prefsExisted\.current\)\.then\(\(ok\) => \{/);
  assert.match(view, /if \(ok\) prefsExisted\.current = true;/);
});

test('three\'s own camera, set up the way the stage sets it: a cell goes to the screen and the press on it comes back to the same cell, at the ends of both dials', () => {
  const room = { x0: 0, z0: 0, x1: 16, z1: 11 }, floor = new Plane(new Vector3(0, 1, 0), 0), raycaster = new Raycaster(), hit = new Vector3();
  for (const [tilt, fov] of [[50, 26], [62, 0], [40, 46], [30, 0], [30, 60], [80, 0], [80, 60]]) {
    for (const [half, aspect] of [[332 / 64, 608 / 332], [512 / 64, 928 / 512], [2.6, 1.2]]) {
      const me = { x: 3.5, z: 7.5 }, focus = officeCameraFocus(room, me, half, aspect, tilt, fov), pose = officeCameraPose(focus, half, room, tilt, fov);
      // exactly what OfficeStage.onFrame does with the pose
      const camera = new PerspectiveCamera(30, 1, 1, 500);
      camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      camera.fov = pose.fov; camera.aspect = aspect; camera.near = pose.near; camera.far = pose.far;
      camera.updateProjectionMatrix();
      camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
      camera.updateMatrixWorld();
      for (const cell of [{ x: 3.5, z: 7.5 }, { x: 0.5, z: 0.5 }, { x: 15.5, z: 10.5 }, { x: 8.5, z: 3.5 }, { x: 12.5, z: 9.5 }]) {
        const label = `${tilt}/${fov} ${half.toFixed(2)}x${aspect.toFixed(2)} ${JSON.stringify(cell)}`;
        // OfficeStage.project: where the cell is drawn
        const drawn = new Vector3(cell.x, 0, cell.z).project(camera);
        const formula = officeScreenPoint({ dx: cell.x - focus.x, y: 0, dz: cell.z - focus.z }, half, aspect, tilt, fov);
        assert.ok(formula, label);
        // perspective 0 is drawn from hundreds of cells away: the same place to within a thousandth of a dot
        assert.ok(Math.abs(drawn.x - formula.u) < 1e-5 && Math.abs(drawn.y - formula.v) < 1e-5, `${label} drawn ${drawn.x},${drawn.y} formula ${formula.u},${formula.v}`);
        assert.ok(drawn.z > -1 && drawn.z < 1, `${label} between the near and far limits`);
        // OfficeStage.floorPoint: a press on that spot of the screen
        raycaster.setFromCamera(new Vector2(drawn.x, drawn.y), camera);
        assert.ok(raycaster.ray.intersectPlane(floor, hit), label);
        assert.ok(Math.abs(hit.x - cell.x) < 1e-3 && Math.abs(hit.z - cell.z) < 1e-3, `${label} pressed ${hit.x},${hit.z}`);
        assert.deepEqual([Math.floor(hit.x), Math.floor(hit.z)], [Math.floor(cell.x), Math.floor(cell.z)], `${label}: the cell under the mouse`);
      }
      // my character is on screen whichever view it is
      const feet = new Vector3(me.x, 0, me.z).project(camera), head = new Vector3(me.x, 1.3, me.z).project(camera);
      for (const at of [feet, head]) assert.ok(Math.abs(at.x) <= 1 && Math.abs(at.y) <= 1, `${tilt}/${fov} ${half}: character at ${at.x},${at.y}`);
    }
  }
});

/** The stage's camera for a view, with me standing at `me` (the same steps as OfficeStage.onFrame). */
function stageCamera(room: { x0: number; z0: number; x1: number; z1: number }, me: { x: number; z: number }, half: number, aspect: number, tilt: number, fov: number): PerspectiveCamera {
  const focus = officeCameraFocus(room, me, half, aspect, tilt, fov), pose = officeCameraPose(focus, half, room, tilt, fov);
  const camera = new PerspectiveCamera(30, 1, 1, 500);
  camera.position.set(pose.position.x, pose.position.y, pose.position.z);
  camera.fov = pose.fov; camera.aspect = aspect; camera.near = pose.near; camera.far = pose.far;
  camera.updateProjectionMatrix();
  camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
  camera.updateMatrixWorld();
  return camera;
}
/** OfficeStage.project: a point of the world, then `up` cells up the screen (the way a sprite that faces the screen stands). */
function stageProject(camera: PerspectiveCamera, x: number, y: number, z: number, up: number): Vector3 {
  const v = new Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse);
  v.y += up;
  return v.applyMatrix4(camera.projectionMatrix);
}

test('a person is a sprite that faces the screen — as tall on the screen at any tilt: the head and the speech bubble stay on screen against the north wall, and the bubble stays on the head', () => {
  const room = { x0: 0, z0: 0, x1: 16, z1: 11 };
  for (const [tilt, fov] of [[50, 26], [62, 0], [40, 46], [30, 0], [30, 60], [70, 0], [70, 30], [80, 0], [80, 60]]) {
    for (const [half, aspect] of [[332 / 64, 608 / 332], [282 / 64, 318 / 282], [512 / 64, 928 / 512], [9, 1.8], [2.6, 1.2]]) {
      const label = `${tilt}/${fov} ${half.toFixed(2)}x${aspect.toFixed(2)}`;
      // standing against the north wall (as close as the body gets), in the middle and at both ends
      for (const me of [{ x: 8, z: 0.27 }, { x: 0.3, z: 0.27 }, { x: 15.7, z: 0.27 }, { x: 8, z: 10.7 }]) {
        const camera = stageCamera(room, me, half, aspect, tilt, fov);
        const feet = stageProject(camera, me.x, 0, me.z, 0), head = stageProject(camera, me.x, 0, me.z, 1.5), bubbleTop = stageProject(camera, me.x, 0, me.z, 1.4 + 0.4);
        assert.ok(feet.y >= -1 - 1e-9 && feet.y <= 1, `${label} ${JSON.stringify(me)}: feet at ${feet.y}`);
        // (the smallest screen here is 5.2 cells tall — a person is 1.5: there is always room)
        assert.ok(head.y <= 1 + 1e-9, `${label} ${JSON.stringify(me)}: the top of the head at ${head.y}`);
        assert.ok(bubbleTop.y <= 1 + 1e-9, `${label} ${JSON.stringify(me)}: the top of the bubble at ${bubbleTop.y}`);
      }
    }
    // the bubble: 1.4 cells up the screen from the feet is the same share of the screen at every tilt (no perspective: the whole screen is one depth)
    if (fov === 0) {
      const half = 332 / 64, camera = stageCamera(room, { x: 8, z: 5 }, half, 608 / 332, tilt, fov);
      const feet = stageProject(camera, 8, 0, 5, 0), bubble = stageProject(camera, 8, 0, 5, 1.4);
      assert.ok(Math.abs((bubble.y - feet.y) - 1.4 / half) < 2e-3, `${tilt}: bubble ${bubble.y - feet.y} of the half screen, want ${1.4 / half}`);
      // …while a height in the world shrinks to almost nothing from above (what the bubble used to follow)
      const world = new Vector3(8, 1.75, 5).project(camera);
      assert.ok(Math.abs((world.y - feet.y) - 1.75 * Math.cos(tilt * Math.PI / 180) / half) < 2e-3);
    }
  }
  const stage = read('src/features/office/render/OfficeStage.ts'), texture = read('src/features/office/render/officeTexture.ts');
  // the sprite is drawn from its feet up the screen; what sits on it is placed the same way
  assert.match(texture, /vec4 bb = projectionMatrix \* \(a \+ vec4\(q, 0\.0, 0\.0\)\);/);
  assert.match(stage, /private project\(x: number, y: number, z: number, up = 0, right = 0, bounds\?: DOMRect\)[\s\S]{0,400}?applyMatrix4\(this\.camera\.matrixWorldInverse\);\r?\n\s*v\.x \+= right; v\.y \+= up;\r?\n\s*v\.applyMatrix4\(this\.camera\.projectionMatrix\);/);
  assert.equal(officeHeadUp(), 1.4);
  assert.match(read('src/features/office/render/officePeople.ts'), /const y = \(at\.seated \? SEATED_DROP : 0\) \+ at\.lift, [\s\S]{0,80}?head = this\.options\.project\(at\.x, y, at\.z, officeHeadUp\(at\.roll, rise\), bounds\);/);
  // (3-8b) a cell wide in the screen's own left–right, not along the world's x: seen from the side that had no width
  assert.match(stage, /const a = this\.project\(this\.walker\.x, 0, this\.walker\.z, 0\.9, -0\.6\), b = this\.project\(this\.walker\.x, 0, this\.walker\.z, 0\.05, 0\.6\);/);
});

test('the view belongs to the viewer: it is not in the room layout, and the preview goes the same way', () => {
  // the layout's own files know nothing of it
  for (const path of ['src/shared/officeLayout.ts', 'src/features/office/officeDecoFile.ts', 'src/features/office/domain/officeDecoStore.ts', 'electron/officeLayoutStore.ts']) {
    assert.doesNotMatch(read(path), /officeView|viewAngle|OfficeViewAngle/, path);
  }
  // it is a preference like 'open at my desk', read and written through the same two functions (the preview's bridge mirrors them)
  const settings = read('src/services/settingsService.ts');
  assert.match(settings, /officeStartAtDesk\?: boolean;[\s\S]{0,500}?officeView\?: \{ tilt: number; fov: number; turn\?: 1 \| 2 \| 3; near\?: number \};/);
  const view = read('src/features/office/OfficeView.tsx');
  assert.match(view, /const angle = officeViewFromPrefs\(prefs\);/);
  assert.match(view, /saveOfficeView\(\{ load: loadPreferences, save: savePreferences \}, next, prefsExisted\.current\)/);
  assert.doesNotMatch(read('src/features/office/officeViewPrefs.ts'), /localStorage|supabase|electronAPI/i);
  const mock = read('src/mocks/devElectronAPI.ts');
  assert.match(mock, /readSettings: async \(fileName: string\) => localStore\[fileName\] \?\? null,/);
  assert.match(mock, /writeSettings: async \(fileName: string, data: unknown\) => \{ localStore\[fileName\] = data; return true; \},/);
});

test('the stage: the first frame is already the saved view, a dial jumps and a picked view glides, and it rests when the view has arrived', () => {
  const stage = read('src/features/office/render/OfficeStage.ts'), view = read('src/features/office/OfficeView.tsx');
  // made with the view that was read (or the one seen last in this run), so it does not flash the default first
  assert.match(view, /viewAngle: viewAngleRef\.current,/);
  assert.match(view, /useState<OfficeViewAngle>\(\(\) => viewAngleKept \?\? OFFICE_VIEW_DEFAULT\)/);
  assert.match(stage, /const angle = options\.viewAngle \?\? OFFICE_VIEW_DEFAULT;\r?\n\s*this\.angleGoal = officeViewAngle\(angle\.tilt, angle\.fov\);\r?\n\s*this\.angle = \{ \.\.\.this\.angleGoal \};/);
  // a changed view wakes the loop; the same view again does not
  assert.match(stage, /setViewAngle\(angle: OfficeViewAngle, instant = false\): void \{[\s\S]{0,500}?this\.angleGoal = next;\r?\n\s*if \(instant\) this\.snapAngle = true;\r?\n\s*this\.wake\(\);\r?\n\s*\}/);
  assert.match(stage, /if \(officeViewSame\(next, this\.angleGoal\) && !\(instant && !officeViewSame\(next, this\.angle\)\)\) return;/);
  // each frame: towards the picked view (at once when a dial is dragged or motion is reduced), and the camera, the fit and the wall hiding all use it
  assert.match(stage, /const turned = this\.snapAngle \? \{ \.\.\.this\.angleGoal, settled: true \} : easeOfficeViewAngle\(this\.angle, this\.angleGoal, dt, this\.reduce\);/);
  // (the last value of each is the way the view is turned — tests/officeTurn.test.ts; not turned, they are the same numbers as before)
  assert.match(stage, /const focusAt = this\.chairs\.pose\(this\.myId\) \?\? this\.walker;/);
  assert.match(stage, /officeCameraFocus\(bounds, focusAt, halfHeight, aspect, turned\.tilt, turned\.fov, officeTurn\(quarter\)\)/);
  assert.match(stage, /officeCameraPose\(this\.focus, halfHeight, bounds, turned\.tilt, turned\.fov, this\.yaw\)/);
  assert.match(stage, /officeViewFits\(this\.cameraBounds\(\), this\.viewHalfHeight\(view\), view\.lowW \/ view\.lowH, this\.angleGoal\.tilt, this\.angleGoal\.fov, this\.turn\)/);
  assert.match(stage, /this\.scene\.stepWalls\(focusAt, dt, this\.reduce \|\| !!walk, pose\.position, !!walk\)/);
  // while the view is on its way the focus goes with it (no second, slower glide on top of the first)
  assert.match(stage, /const eased = this\.snapCamera \|\| \(turning && this\.focusSettled\) \? \{ \.\.\.target, settled: true \}/);
  // it keeps drawing only until the view has arrived
  assert.match(stage, /\|\| !eased\.settled \|\| !turned\.settled \|\| marking \|\| dropping \|\| leafing \|\| this\.hop > 0;/);
  // what F reaches and what the mouse points at are judged from the camera of this frame
  assert.ok(stage.indexOf('this.eye = pose.position;') > 0 && stage.indexOf('this.eye = pose.position;') < stage.indexOf('const action = this.open ? null : this.fAction()'));
  assert.match(stage, /officeBoardInReach\(this\.grid, deco\.layout\.wallItems, this\.walker, this\.eye\)/);
  // (the mouse is judged in the frame the walls were built in — the room as it is turned on screen; not turned, that is the room itself)
  assert.match(stage, /officeBoardAimed\(seen\.grid, seen\.wallItems, officeTurnAim\(turn, point\), officeTurnPoint\(turn, this\.walker\.x, this\.walker\.z\), officeTurnEye\(turn, this\.eye\)\)/);
  assert.match(stage, /officeVentAimed\(seen\.grid, seen\.wallItems, officeTurnAim\(turn, point\), officeTurnPoint\(turn, this\.walker\.x, this\.walker\.z\), officeTurnEye\(turn, this\.eye\)\)/);
  assert.equal((stage.match(/this\.boardAimed\(point\)/g) ?? []).length, 2);
  assert.equal((stage.match(/this\.ventAimed\(point\)/g) ?? []).length, 2);
  // pressing reads the floor through the very camera that drew the frame — right at any tilt and perspective
  assert.match(stage, /this\.raycaster\.setFromCamera\(this\.pointer, this\.camera\);/);
});

test('the panel: one click away in the office, dials that own their keys, saved after the hand stops, and plain theme colours', () => {
  const view = read('src/features/office/OfficeView.tsx'), panel = read('src/features/office/ui/OfficeViewPanel.tsx'), css = read('src/features/office/office.css');
  // a button beside 'my character', for everyone who is in the office; hidden while decorating, and one panel at a time
  assert.match(view, /\{art && store && problem === 'none' && !editing && \(\r?\n\s*<button type="button" className="office-view-toggle" aria-pressed=\{viewOpen\} onClick=\{\(event\) => \{ keepMyDesk\(\); activeStage\?\.setFirstPerson\(false\); pressed\(event\); setSide\(viewOpen \? null : 'view'\); \}\}>/);
  // (one value says which side panel stands — 시점 · 내 캐릭터 · 같이 있기 · 채팅 — so two cannot)
  assert.match(view, /const \[side, setSide\] = useState<OfficeSide \| null>\(null\);/);
  assert.match(view, /const sideShown = !editing && !!store && !!art && problem === 'none' \? side : null;/);
  assert.match(view, /const charOpen = sideShown === 'char', viewOpen = sideShown === 'view', togetherOpen = sideShown === 'together' && canEdit;/);
  assert.match(view, /onClick=\{\(event\) => \{ keepMyDesk\(\); pressed\(event\); setSide\(charOpen \? null : 'char'\); \}\}/);
  assert.match(view, /if \(editing\) setSide\(null\);/);
  assert.equal((view.match(/<OfficeViewPanel /g) ?? []).length, 1);
  // the screen first, the file after the hand stops (not on every mark of a drag), and at once when leaving
  assert.match(view, /stageRef\.current\?\.setViewAngle\(next, instant\);/);
  assert.match(view, /viewTimer\.current = window\.setTimeout\(saveViewAngle, VIEW_SAVE_MS\);/);
  assert.match(view, /useEffect\(\(\) => saveViewAngle, \[saveViewAngle\]\);/);
  assert.doesNotMatch(view, /setInterval/);
  // the dials are real range inputs: the stage leaves the arrow keys to them (domain/officeInput.ts), and they say their value in words
  assert.equal((panel.match(/type="range" className="office-view-range"/g) ?? []).length, 2);
  assert.match(panel, /min=\{OFFICE_VIEW_TILT\.min\} max=\{OFFICE_VIEW_TILT\.max\} step=\{OFFICE_VIEW_TILT\.step\}/);
  assert.match(panel, /min=\{OFFICE_VIEW_FOV\.min\} max=\{OFFICE_VIEW_FOV\.max\} step=\{OFFICE_VIEW_FOV\.step\}/);
  assert.equal((panel.match(/aria-valuetext=/g) ?? []).length, 2);
  assert.equal((panel.match(/<label htmlFor=/g) ?? []).length, 2);
  // a drag follows at once, a picked view and 'back to the first' glide; after a drag the keys go back to walking
  assert.equal((panel.match(/\}, true\)\} onPointerUp=\{onSettle\}/g) ?? []).length, 2);
  assert.match(panel, /onClick=\{\(\) => onChange\(\{ tilt: preset\.tilt, fov: preset\.fov \}, false\)\}/);
  assert.match(panel, /aria-pressed=\{picked === preset\.id\}/);
  // ('back to the first' is one function with the stage's middle button; what is already there is left alone — officeViewReset gives null for it)
  assert.match(panel, /aria-disabled=\{isDefault\} onClick=\{onReset\}/);
  assert.match(view, /if \(back\.angle\) changeViewAngle\(back\.angle, false\);/);
  assert.doesNotMatch(panel, / disabled[=\s>]/, 'a button that cannot be used stays reachable (aria-disabled)');
  // its own rules: theme tokens only, and none of the heavy effects
  const from = css.indexOf('/* ── 시점 ──'), to = css.indexOf('/* ── 방구와 환기 ──', from);
  assert.ok(from > 0 && to > from);
  const rules = css.slice(from, to);
  assert.doesNotMatch(rules, /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d/);
  assert.doesNotMatch(rules, /backdrop-filter|gradient|box-shadow|text-shadow|transform|transition|animation/);
  assert.match(rules, /\.office-view-dial \.office-view-range \{[^}]*width:100%; height:20px;[^}]*background:transparent;/, 'a comfortable height to press, and the selector beats the app-wide input[type="range"] background');
  assert.match(rules, /\.office-view-dial \.office-view-range::-webkit-slider-runnable-track \{ height:6px; border-radius:3px; background:rgb\(var\(--color-bg-border\)\); \}/, 'a thin line like the app\'s other dials');
  assert.match(rules, /font-variant-numeric:tabular-nums;/);
  // the button looks and focuses like its two neighbours
  assert.match(css, /\.office-deco-toggle, \.office-char-toggle, \.office-view-toggle \{/);
  assert.match(css, /\.office-view-toggle\[aria-pressed="true"\] \{/);
  assert.match(css, /\.office-view-toggle:focus-visible/);
});
