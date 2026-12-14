// 사무실 4차 4-1: 마우스 시점 — 무대와 화면의 이음새. 계산(domain/officeViewMouse.ts)은 tests/officeViewMouse.test.ts 에 있고, 여기서는 진짜
// 무대를 화면 없이 돌려(tests/helpers/officeStageHarness.ts) 마우스가 들어가고 값이 나오는 길이 이어져 있는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';
import { OFFICE_DOT_SCALE_MAX } from '../src/features/office/domain/officeCamera.ts';
import { OFFICE_VIEW_DRAG_HOLD, OFFICE_VIEW_DRAG_TURN_PX, OFFICE_VIEW_DRAG_TURN_SLACK } from '../src/features/office/domain/officeViewMouse.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const at = { x: 600, y: 400 };
/** Where the hand is after turning the view by this much (a quarter turn = 1) from `at`. */
const turned = (quarters: number) => ({ x: at.x - Math.sign(quarters) * (Math.abs(quarters) * OFFICE_VIEW_DRAG_TURN_PX + OFFICE_VIEW_DRAG_TURN_SLACK), y: at.y });
const view = (run: OfficeStageRun) => { const s = run.dev.stats(); return { turn: s.turn.turn, yaw: s.turn.yaw, tilt: s.angle.tilt, near: s.near.near, zoom: s.zoom }; };
const named = (run: OfficeStageRun, name: string) => run.told.filter(([one]) => one === name);
const middle = (run: OfficeStageRun) => { run.press({ ...at, button: 1, buttons: 4 }); run.release({ ...at, button: 1 }); };

test('let go of, the stage goes and stands in the nearest direction, and says so once, not as held', async () => {
  for (const [quarters, turn] of [[0.7, 1], [0.3, 0], [-0.7, 3], [2.2, 2]]) {
    const run = await runOfficeStage();
    run.sweep(at, turned(quarters));
    assert.ok(Math.abs(view(run).yaw - quarters) < 1e-9, `the view is in the hand: ${view(run).yaw}`);
    assert.ok(named(run, 'mouse').every((one) => one[4] === true), 'while the button is down it is only shown, not saved');
    run.release(turned(quarters));
    run.frames(60);
    assert.deepEqual([view(run).turn, view(run).yaw], [turn, turn], `${quarters}: on one of the four, not in between`);
    assert.equal(run.dev.stats().turn.built, turn, 'the walls are that direction\'s');
    // (a third of a turn and back: the direction never changed, so there is nothing to keep)
    assert.deepEqual(named(run, 'mouse').filter((one) => one[4] === false).map((one) => one[2]), quarters === 0.3 ? [] : [turn]);
    assert.equal(run.asks(), false, 'and then the stage rests');
  }
});

test('while dragging: the view is wholly in the hand — nothing trails behind, nothing is pointed at, the walls are not built again and again', async () => {
  const run = await runOfficeStage();
  run.sweep(at, turned(0.4));
  // the point looked at goes with the hand: the very next picture is the last one (if it came after, the room would sway)
  const spot = run.dev.toClient(3, 3), hand = run.canvas.style.cursor;
  run.frames(60);
  assert.deepEqual(run.dev.toClient(3, 3), spot);
  assert.equal(run.asks(), false, 'a hand that holds still draws nothing');
  assert.equal(hand, 'grabbing');
  run.move({ ...turned(0.42), buttons: 2 });
  assert.equal(run.canvas.style.cursor, 'grabbing', 'what lies under the hand does not change the mark');
  // a hand that shakes on the line between two directions: one build at most
  const before = run.dev.stats().space.builds;
  for (let i = 0; i < 20; i++) { run.move({ ...turned(0.5 + (i % 2 ? 1 : -1) * (OFFICE_VIEW_DRAG_HOLD - 0.02)), buttons: 2 }); run.frames(1); }
  assert.equal(run.dev.stats().space.builds, before);
  assert.equal(run.dev.stats().turn.built, 0);
  // past the line it is built for the other side, also while the button is still down
  run.move({ ...turned(0.65), buttons: 2 });
  run.frames(1);
  assert.deepEqual([run.dev.stats().space.builds, run.dev.stats().turn.built], [before + 1, 1]);
});

test('the distance: the stage begins at the one it is given, a notch goes all the way to the next one and is told, and then it rests', async () => {
  const plain = (await runOfficeStage()).dev.stats(), run = await runOfficeStage({ viewNear: 2 });
  assert.equal(run.dev.stats().near.near, 2);
  assert.equal(run.dev.stats().scale, plain.scale + 2);
  run.wheel(-100);
  run.frames(1);
  assert.equal(run.dev.stats().near.moving, true, 'smoothly');
  const draws = run.dev.stats().draws;
  run.frames(60);
  assert.deepEqual(run.dev.stats().near, { near: 3, moving: false });
  assert.ok(run.dev.stats().draws > draws + 5, 'every step of the way is drawn');
  assert.equal(run.asks(), false);
  assert.deepEqual(named(run, 'mouse'), [['mouse', { tilt: 50, fov: 26 }, 0, 3, false]]);
  // the panel's button and 'back to the first' come in through these two
  run.stage.nearBy(-1);
  run.stage.setViewNear(0);
  run.frames(60);
  assert.equal(run.dev.stats().scale, plain.scale);
});

test('a distance this window cannot show is cut at its end, and the stage tells what it shows — the one that was picked is kept', async () => {
  const plain = await runOfficeStage(), run = await runOfficeStage({ viewNear: 24 }), told = () => named(run, 'near').map((one) => one[1]);
  const end = OFFICE_DOT_SCALE_MAX - plain.dev.stats().scale;
  assert.deepEqual(told(), [end], 'once, at the start');
  assert.equal(run.dev.stats().near.near, 24);
  // a larger window has a thicker first dot, so fewer steps are left nearer; back in the first window it is the first end again
  plain.resize(2400, 1400);
  const fewer = OFFICE_DOT_SCALE_MAX - plain.dev.stats().scale;
  assert.ok(fewer < end);
  run.resize(2400, 1400);
  run.resize(2420, 1400);
  run.resize(1280, 720);
  assert.deepEqual(told(), [end, fewer, end], 'only when it is another one');
  assert.deepEqual([run.dev.stats().scale, run.dev.stats().near.near], [OFFICE_DOT_SCALE_MAX, 24]);
  // a step from there counts from what is shown, and both are the same again
  run.stage.nearBy(-1);
  assert.deepEqual([told().at(-1), run.dev.stats().near.near], [end - 1, end - 1]);
  // a distance this window can show is told as it is
  assert.deepEqual(named(await runOfficeStage({ viewNear: -1 }), 'near'), [['near', -1]]);
  // the panel writes that number; whether there is anything to bring back is still about the one that was picked
  const panel = read('src/features/office/ui/OfficeViewPanel.tsx'), office = read('src/features/office/OfficeView.tsx');
  assert.match(panel, /role="status">\{officeNearLabel\(nearShown\)\}<\/span>/);
  assert.match(panel, /&& turn === 0 && near === 0;/);
  assert.match(office, /onViewNear: setViewNearShown,/);
  assert.match(office, /<OfficeViewPanel [^>]*near=\{viewNear\} nearShown=\{viewNearShown\}/);
});

test('the first drag and the first middle press count, also right after a list or a word in the panel: pressing the stage takes the focus', async () => {
  for (const focused of [{ tagName: 'SELECT' }, { tagName: 'INPUT', type: 'text' }, { tagName: 'DIV', isContentEditable: true }, null]) {
    const name = focused?.tagName ?? 'nothing', run = await runOfficeStage();
    run.page.focused = focused;
    run.sweep(at, turned(0.7));
    run.release(turned(0.7));
    run.frames(60);
    assert.equal(view(run).turn, 1, `${name}: the first drag turns it`);
    run.page.focused = focused;
    middle(run);
    assert.equal(named(run, 'reset').length, 1, `${name}: the first middle press is heard`);
  }
  // the wheel does not press anything: words being typed keep it off, a closed list does not
  const run = await runOfficeStage();
  run.page.focused = { tagName: 'INPUT', type: 'text' };
  run.wheel(-100);
  assert.equal(view(run).near, 0);
  run.page.focused = { tagName: 'SELECT' };
  run.wheel(-100);
  assert.equal(view(run).near, 1);
});

test('a field that keeps the focus keeps the mouse off too, for as long as that press lasts', async () => {
  const run = await runOfficeStage();
  Object.assign(run.page, { focused: { tagName: 'TEXTAREA' }, keepsFocus: true });
  run.sweep(at, turned(0.7));
  assert.deepEqual([view(run).yaw, run.told.filter(([name]) => name !== 'near').length], [0, 0]);
  // let go of the field in the middle of it: the view does not jump to where the hand has got to
  run.page.focused = null;
  run.move({ ...turned(0.9), buttons: 2 });
  run.frames(5);
  assert.equal(view(run).yaw, 0);
  run.release(turned(0.9));
  assert.equal(run.canvas.fire('contextmenu').defaultPrevented, false);
  run.page.focused = { tagName: 'TEXTAREA' };
  middle(run);
  assert.equal(named(run, 'reset').length, 0);
  // the next press is an ordinary one
  Object.assign(run.page, { focused: null, keepsFocus: false });
  run.sweep(at, turned(0.7));
  run.release(turned(0.7));
  run.frames(60);
  assert.equal(view(run).turn, 1);
});

test('something open over the stage: neither the drag nor the middle button, whatever has the focus', async () => {
  const run = await runOfficeStage();
  run.stage.setOpen('mydesk');
  run.sweep(at, turned(0.7));
  run.release(turned(0.7));
  middle(run);
  run.wheel(-100);
  run.frames(30);
  assert.deepEqual(view(run), { turn: 0, yaw: 0, tilt: 50, near: 0, zoom: 0 });
  assert.equal(named(run, 'reset').length + named(run, 'mouse').length, 0);
});

test('decorating: the middle button also takes back the steps the wheel went away, and the picked distance is where they begin', async () => {
  const run = await runOfficeStage({ viewNear: 1 });
  run.deco.setOn(true);
  const first = run.dev.stats().scale;
  run.wheel(100);
  assert.equal(view(run).zoom, 1);
  assert.equal(run.dev.stats().scale, first - 1);
  assert.equal(named(run, 'mouse').length, 0, 'stepping back is not kept');
  middle(run);
  assert.equal(view(run).zoom, 0);
  assert.equal(run.dev.stats().scale, first);
  assert.equal(named(run, 'reset').length, 1);
});

test('the screen\'s side: the kept distance reaches the stage when it begins and when the settings are read, and "back to the first" brings it back', () => {
  const office = read('src/features/office/OfficeView.tsx');
  // a stage made later (the settings were read before) begins at it; a stage that was there already is told at once, without a slide
  assert.match(office, /stage = new OfficeStage\(host, \{[\s\S]*?viewNear: viewNearRef\.current,[\s\S]*?\}\);/);
  assert.match(office, /const near = officeNearFromPrefs\(prefs\);\n\s*viewNearKept = near;\n\s*setViewNear\(near\);\n\s*stageRef\.current\?\.setViewNear\(near, true\);/);
  // the panel's button and the middle button: the stage goes back, and the value is kept along the same way as the wheel's
  const reset = office.slice(office.indexOf('const resetView = useCallback('), office.indexOf('}, [changeViewAngle, changeViewTurn, keepViewMouse]);'));
  assert.match(reset, /const back = officeViewReset\(angle, turn, viewNearKept \?\? viewNearRef\.current\);/);
  assert.match(reset, /if \(back\.near !== null\) \{ stageRef\.current\?\.setViewNear\(back\.near\); keepViewMouse\(back\.angle \?\? angle, back\.turn \?\? turn, back\.near, false\); \}/);
});
