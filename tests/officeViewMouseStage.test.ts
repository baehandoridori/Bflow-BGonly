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
  // (just past the middle the walls are still the old direction's while the button is down — let go, it is the nearer one that counts)
  for (const [quarters, turn] of [[0.7, 1], [0.3, 0], [0.55, 1], [-0.7, 3], [2.2, 2]]) {
    const run = await runOfficeStage();
    run.sweep(at, turned(quarters));
    assert.ok(Math.abs(view(run).yaw - quarters) < 1e-9, `the view is in the hand: ${view(run).yaw}`);
    assert.ok(named(run, 'mouse').every((one) => one[4] === true), 'while the button is down it is only shown, not saved');
    assert.equal(named(run, 'mouse').at(-1)?.[2], Math.abs(quarters) > 0.6 ? turn : undefined, 'and the panel hears of the direction while the button is down');
    assert.equal(run.canvas.captured, 1);
    run.release(turned(quarters));
    assert.deepEqual([run.canvas.captured, run.canvas.style.cursor], [null, ''], 'the mouse is let go of, and its mark with it');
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

test('dragging while walking: the view goes on following me as it did — it does not shake between the frames the mouse moved in and the others, and it does not jump at the start', async () => {
  /** How I move across the screen, frame by frame, while I walk to the right: the steps in pixels. */
  const walk = async (held: (run: OfficeStageRun, frame: number) => void) => {
    const run = await runOfficeStage({ viewNear: 2 });
    run.dev.place(5, 9, 'R');
    run.frames(60);
    const across = () => { const { me } = run.dev.stats(); return run.dev.toClient(me.x, me.z).x; }, still = across();
    run.glass.fire('keydown', { code: 'KeyD' });
    run.frames(20);
    const spots = [across()];
    assert.ok(spots[0] > still + 20, `the view comes after me, a little behind: ${spots[0] - still}`);
    for (let i = 0; i < 40; i++) { held(run, i); run.frames(1); spots.push(across()); }
    assert.ok(run.dev.stats().me.x > 7, 'I really walked');
    return { run, steps: spots.slice(1).map((x, i) => x - spots[i]) };
  };
  const turns = (steps: number[]) => { const seen = steps.filter((step) => Math.abs(step) > 0.5).map(Math.sign); return seen.filter((sign, i) => i > 0 && sign !== seen[i - 1]).length; };
  const most = (steps: number[]) => Math.max(...steps.map(Math.abs));
  const plain = await walk(() => {});
  assert.equal(turns(plain.steps), 0);
  // the hand goes slowly: the mouse is heard in every other frame (down, so that only the tilt changes)
  const dragged = await walk((run, i) => { if (i === 0) run.press({ ...at, button: 2, buttons: 2 }); else if (i % 2) run.move({ x: at.x, y: at.y + 14 + i, buttons: 2 }); });
  assert.ok(view(dragged.run).tilt > 55, 'and it really was dragged');
  assert.equal(turns(dragged.steps), 0, 'I do not go back and forth on the screen');
  assert.ok(most(dragged.steps) < most(plain.steps) + 3, `no jump: ${most(dragged.steps)} against ${most(plain.steps)}`);
});

test('the wheel turning a notch while it is pressed is not a notch: the middle button leaves the first view, not one step beside it', async () => {
  // walking: pressed, a notch either way while it is down, let go
  for (const deltaY of [100, -100]) {
    const run = await runOfficeStage({ viewNear: 1 });
    run.press({ ...at, button: 1, buttons: 4 });
    run.stage.setViewNear(0);
    assert.equal(run.wheel(deltaY, 4), true, 'the page does not scroll either');
    run.release({ ...at, button: 1 });
    run.frames(60);
    assert.equal(view(run).near, 0, `${deltaY}`);
    assert.equal(named(run, 'mouse').length, 0, 'nothing to keep');
    // the next notch is an ordinary one — what came meanwhile was not put aside for it
    run.wheel(deltaY / 4);
    assert.equal(view(run).near, 0);
    run.wheel(deltaY);
    assert.equal(view(run).near, deltaY > 0 ? -1 : 1);
  }
  // decorating: the same for the steps away
  const run = await runOfficeStage();
  run.deco.setOn(true);
  run.wheel(100);
  assert.equal(view(run).zoom, 1);
  run.press({ ...at, button: 1, buttons: 4 });
  assert.equal(run.wheel(100, 4), true);
  run.release({ ...at, button: 1 });
  assert.equal(view(run).zoom, 0);
  run.wheel(100);
  assert.equal(view(run).zoom, 1);
});

test('the right-click menu: kept down once after a drag, wherever on the page the button was let go — and not after a plain press', async () => {
  const run = await runOfficeStage(), menu = () => run.glass.fire('contextmenu').defaultPrevented;
  assert.equal(menu(), false);
  run.sweep(at, turned(0.7));
  run.release(turned(0.7));
  assert.equal(menu(), true, 'the one that belongs to the drag');
  assert.equal(menu(), false, 'the next one is somebody else\'s');
  run.press({ ...at, button: 2, buttons: 2 });
  run.move({ x: at.x + 2, y: at.y, buttons: 2 });
  run.release({ x: at.x + 2, y: at.y });
  assert.equal(menu(), false, 'two pixels are a press');
  // a drag whose menu never came: one that is opened later is not swallowed
  run.sweep(at, turned(0.7));
  run.release(turned(0.7));
  run.frames(120);
  run.glass.fire('keydown', { code: 'KeyD' });
  run.frames(120);
  assert.equal(menu(), false);
  // gone with the stage: the window is not heard any more
  run.sweep(at, turned(0.7));
  run.release(turned(0.7));
  run.stage.dispose();
  assert.equal(menu(), false);
  assert.deepEqual([run.canvas.heard(), run.glass.heard()], [[], []], 'nothing is listened to any more');
});

test('a press that has not moved yet holds nothing: when the view goes somewhere else meanwhile, the drag begins from there', async () => {
  const run = await runOfficeStage();
  run.press({ ...at, button: 2, buttons: 2 });
  // E (told, so that it is kept) and a dial of the panel
  run.glass.fire('keydown', { code: 'KeyE' });
  assert.deepEqual(named(run, 'turn'), [['turn', 1]]);
  run.stage.setViewAngle({ tilt: 64, fov: 26 }, true);
  run.frames(60);
  assert.deepEqual([view(run).yaw, view(run).tilt], [1, 64]);
  run.move({ ...turned(0.3), buttons: 2 });
  run.frames(1);
  assert.ok(Math.abs(view(run).yaw - 1.3) < 1e-9, `from where it is now: ${view(run).yaw}`);
  assert.equal(view(run).tilt, 64);
});

test('the wheel while the view is being dragged does nothing but keep the page still, and is not counted afterwards', async () => {
  const run = await runOfficeStage();
  run.sweep(at, turned(0.3));
  assert.equal(run.wheel(-100, 2), true);
  assert.equal(run.wheel(-50, 2), true);
  assert.equal(view(run).near, 0);
  run.release(turned(0.3));
  run.frames(60);
  run.wheel(-30);
  assert.equal(view(run).near, 0);
  run.wheel(-100);
  assert.equal(view(run).near, 1);
});

test('the least motion: the distance is there at once, and a drag goes from one of the four directions to the next', async () => {
  const run = await runOfficeStage({ reduceMotion: true });
  run.wheel(-100);
  run.frames(1);
  assert.deepEqual(run.dev.stats().near, { near: 1, moving: false });
  run.sweep(at, turned(0.4));
  assert.equal(view(run).yaw, 0);
  run.move({ ...turned(0.7), buttons: 2 });
  run.frames(1);
  assert.deepEqual([view(run).yaw, run.dev.stats().turn.moving], [1, false]);
  // picked in the settings while it is still on its way: it is there with the next picture
  const later = await runOfficeStage();
  later.wheel(-100);
  later.frames(1);
  assert.equal(later.dev.stats().near.moving, true);
  later.stage.setReduceMotion(true);
  later.frames(1);
  assert.equal(later.dev.stats().near.moving, false);
});

test('the distance: the stage begins at the one it is given, a notch goes all the way to the next one and is told, and then it rests', async () => {
  const plain = (await runOfficeStage()).dev.stats(), run = await runOfficeStage({ viewNear: 2 });
  assert.equal(run.dev.stats().near.near, 2);
  assert.equal(run.dev.stats().scale, plain.scale + 2);
  run.wheel(-30);
  run.wheel(-40);
  run.frames(1);
  assert.equal(run.dev.stats().near.moving, true, 'smoothly — and small rolls are added up');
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
  // at the end another notch is nothing: not told, so not saved again either
  run.wheel(-100);
  const count = named(run, 'mouse').length;
  run.wheel(-100);
  assert.deepEqual([told().at(-1), named(run, 'mouse').length], [end, count]);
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
  assert.equal(run.glass.fire('contextmenu').defaultPrevented, false, 'nothing was dragged: the menu is as before');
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
