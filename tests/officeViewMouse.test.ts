// 사무실 4차 4-1: 마우스로 시점 조작 — 오른쪽 단추로 끌기(방향 · 기울기), 휠(거리), 가운데 단추(처음으로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  OFFICE_NEAR_LIMIT, OFFICE_VIEW_DEFAULT, OFFICE_VIEW_TILT, easeOfficeNear, officeNearRange, officeNearStep, officeNearView, officeZoomMaxStep, officeZoomView, parseOfficeNear,
} from '../src/features/office/domain/officeCamera.ts';
import {
  OFFICE_VIEW_DRAG_HOLD, OFFICE_VIEW_DRAG_START, OFFICE_VIEW_DRAG_TILT_PX, OFFICE_VIEW_DRAG_TILT_SLACK, OFFICE_VIEW_DRAG_TURN_PX, OFFICE_VIEW_DRAG_TURN_SLACK, OFFICE_VIEW_MOUSE_HELP,
  OFFICE_VIEW_WHEEL_STEP, officeViewDrag, officeViewDragEnd, officeViewDragTurn, officeViewMouseFree, officeViewReset, officeViewWheelStep,
} from '../src/features/office/domain/officeViewMouse.ts';
import { officeKeyOwner } from '../src/features/office/domain/officeInput.ts';
import { officeNearFromPrefs, officeTurnFromPrefs, officeViewFromPrefs, saveOfficeView } from '../src/features/office/officeViewPrefs.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const from = { yaw: 0, tilt: 50 };
const close = (a: number, b: number, why = '') => assert.ok(Math.abs(a - b) < 1e-9, `${why} ${a} ≠ ${b}`);
/** 좌우로 이만큼(90도 = 1) 돌리려면 끌 거리. 오른쪽으로 끌면 각도가 줄어든다(가까운 쪽 바닥이 손을 따라 오른쪽으로 간다). */
const across = (turns: number) => -Math.sign(turns) * (Math.abs(turns) * OFFICE_VIEW_DRAG_TURN_PX + OFFICE_VIEW_DRAG_TURN_SLACK);

test('a press that is let go within a few pixels is a press, not a drag: nothing changes', () => {
  for (const [dx, dy] of [[0, 0], [2, 2], [-3, 0], [0, 3.9]]) {
    assert.ok(Math.hypot(dx, dy) < OFFICE_VIEW_DRAG_START);
    assert.deepEqual(officeViewDrag({ yaw: 1.25, tilt: 63 }, dx, dy), { moved: false, yaw: 1.25, tilt: 63 });
  }
  // from the threshold on it is a drag, and coming back to where it began does not undo that (the values are the first ones again)
  assert.equal(officeViewDrag(from, OFFICE_VIEW_DRAG_START, 0).moved, true);
  assert.deepEqual(officeViewDrag(from, 1, 1, true), { moved: true, yaw: 0, tilt: 50 });
  // a place that is not a number is no distance
  assert.equal(officeViewDrag(from, Number.NaN, Number.NaN).moved, false);
});

test('dragging sideways turns with the hand: so many pixels are a quarter turn, the near floor follows the hand, round and round', () => {
  close(officeViewDrag(from, across(1), 0).yaw, 1, 'to the left: a quarter to the right');
  close(officeViewDrag(from, across(-1), 0).yaw, -1);
  assert.ok(officeViewDrag(from, 60, 0).yaw < 0 && officeViewDrag(from, -60, 0).yaw > 0);
  // it goes on from the angle it was caught at, and is not cut at a full turn
  close(officeViewDrag({ yaw: 2.4, tilt: 50 }, across(0.5), 0).yaw, 2.9);
  close(officeViewDrag(from, across(5), 0).yaw, 5);
  // every pixel past the little slack moves it (it follows, it does not jump)
  let last = 0;
  for (let dx = -OFFICE_VIEW_DRAG_TURN_SLACK - 1; dx >= -400; dx--) { const { yaw } = officeViewDrag(from, dx, 0, true); close(yaw - last, 1 / OFFICE_VIEW_DRAG_TURN_PX, `at ${dx}`); last = yaw; }
  // sideways alone leaves the tilt, and a hand that drifts a little up or down does too
  assert.equal(officeViewDrag(from, 200, 0).tilt, 50);
  assert.equal(officeViewDrag(from, 200, OFFICE_VIEW_DRAG_TILT_SLACK).tilt, 50);
  assert.equal(officeViewDrag(from, 200, -OFFICE_VIEW_DRAG_TILT_SLACK).tilt, 50);
});

test('dragging down looks from higher, up from lower, and it stops at the two ends of the panel\'s dial', () => {
  const down = (degrees: number) => Math.sign(degrees) * (Math.abs(degrees) * OFFICE_VIEW_DRAG_TILT_PX + OFFICE_VIEW_DRAG_TILT_SLACK);
  assert.equal(officeViewDrag(from, 0, down(10)).tilt, 60);
  assert.equal(officeViewDrag(from, 0, down(-10)).tilt, 40);
  assert.equal(officeViewDrag(from, 0, 5000).tilt, OFFICE_VIEW_TILT.max);
  assert.equal(officeViewDrag(from, 0, -5000).tilt, OFFICE_VIEW_TILT.min);
  // always a value the dial can show
  for (let dy = -300; dy <= 300; dy += 7) { const { tilt } = officeViewDrag(from, 0, dy, true); assert.ok(Number.isInteger(tilt) && tilt >= OFFICE_VIEW_TILT.min && tilt <= OFFICE_VIEW_TILT.max, String(tilt)); }
  // straight up or down does not turn, also with a hand that drifts a little
  close(officeViewDrag(from, OFFICE_VIEW_DRAG_TURN_SLACK, 200).yaw, 0);
  close(officeViewDrag(from, -OFFICE_VIEW_DRAG_TURN_SLACK, 200).yaw, 0);
});

test('let go, it stands in the nearest of the four directions, by the short way', () => {
  assert.deepEqual(officeViewDragEnd(0.2), { turn: 0, yaw: 0 });
  assert.deepEqual(officeViewDragEnd(0.51), { turn: 1, yaw: 1 });
  assert.deepEqual(officeViewDragEnd(0.49), { turn: 0, yaw: 0 });
  assert.deepEqual(officeViewDragEnd(-0.3), { turn: 0, yaw: 0 });
  assert.deepEqual(officeViewDragEnd(-0.8), { turn: 3, yaw: -1 });
  // after more than a whole turn it goes on from where it is (it does not spin back), and the direction is still one of the four
  assert.deepEqual(officeViewDragEnd(5.3), { turn: 1, yaw: 5 });
  assert.deepEqual(officeViewDragEnd(-6.4), { turn: 2, yaw: -6 });
  for (let yaw = -9; yaw <= 9; yaw += 0.07) { const end = officeViewDragEnd(yaw); assert.ok(Math.abs(end.yaw - yaw) <= 0.5 + 1e-9); assert.equal(end.turn, ((end.yaw % 4) + 4) % 4); }
  assert.ok(!Object.is(officeViewDragEnd(-0.2).yaw, -0));
});

test('while dragging, the picked direction changes a little past the middle: a hand that shakes on the middle does not build the walls again and again', () => {
  const edge = 0.5 + OFFICE_VIEW_DRAG_HOLD;
  assert.equal(officeViewDragTurn(0, 0.5), 0);
  assert.equal(officeViewDragTurn(0, edge - 0.001), 0);
  assert.equal(officeViewDragTurn(0, edge + 0.001), 1);
  // once over, it does not come back on the same spot
  assert.equal(officeViewDragTurn(1, 0.5), 1);
  assert.equal(officeViewDragTurn(1, 1 - edge + 0.001), 1);
  assert.equal(officeViewDragTurn(1, 1 - edge - 0.001), 0);
  // across the seam between 3 and 0, and after several turns
  assert.equal(officeViewDragTurn(0, -0.4), 0);
  assert.equal(officeViewDragTurn(0, -0.7), 3);
  assert.equal(officeViewDragTurn(3, -0.5), 3);
  assert.equal(officeViewDragTurn(1, 5.1), 1);
  assert.equal(officeViewDragTurn(1, 5.7), 2);
  assert.equal(officeViewDragTurn(2, Number.NaN), 2);
  // shaking by a few pixels around the middle: one change at most
  let held: 0 | 1 | 2 | 3 = 0, changes = 0;
  for (let i = 0; i < 200; i++) { const next = officeViewDragTurn(held, 0.5 + (i % 2 ? 0.06 : -0.06)); if (next !== held) changes++; held = next; }
  assert.ok(changes <= 1);
});

test('the wheel: one notch is one step — up is nearer, down is farther; small rolls are gathered, and turning back starts over', () => {
  assert.deepEqual(officeViewWheelStep(0, -100), { near: 1, rest: 0 });
  assert.deepEqual(officeViewWheelStep(0, 100), { near: -1, rest: 0 });
  assert.deepEqual(officeViewWheelStep(0, -3, 1), { near: 1, rest: 0 });
  assert.deepEqual(officeViewWheelStep(0, 1, 2), { near: -1, rest: 0 });
  assert.deepEqual(officeViewWheelStep(0, 20), { near: 0, rest: 20 });
  assert.deepEqual(officeViewWheelStep(40, 20), { near: -1, rest: 0 });
  assert.equal(officeViewWheelStep(0, 5000).near, -1, 'one roll is one step at most');
  assert.deepEqual(officeViewWheelStep(50, -20), { near: 0, rest: -20 }, 'the other way: what was gathered before does not count');
  assert.deepEqual(officeViewWheelStep(0, Number.NaN), { near: 0, rest: 0 });
  assert.ok(OFFICE_VIEW_WHEEL_STEP <= 100, 'one notch of an ordinary mouse is enough');
});

test('the distance: a step nearer is one thicker dot, always whole; farther is the same steps as while decorating; the first distance is as before', () => {
  for (const base of [2, 3, 4, 6]) {
    assert.deepEqual(officeNearView(base, 0), officeZoomView(base, 0));
    assert.deepEqual(officeNearView(base, 1), { scale: base + 1, minify: 1 });
    for (let k = 1; k <= officeZoomMaxStep(base); k++) assert.deepEqual(officeNearView(base, -k), officeZoomView(base, k));
  }
  // what the screen holds gets smaller with every step nearer and larger with every step farther
  const held = (near: number) => { const at = officeNearView(2, near); return at.minify / at.scale; };
  for (let near = -3; near < 4; near++) assert.ok(held(near) > held(near + 1), String(near));
  // the ends: the thickest dot on one side, the farthest step back on the other
  assert.deepEqual(officeNearRange(2, 6), { min: -officeZoomMaxStep(2), max: 4 });
  assert.deepEqual(officeNearRange(6, 6), { min: -officeZoomMaxStep(6), max: 0 });
  assert.equal(officeNearView(2, officeNearRange(2, 6).max).scale, 6);
});

test('a step stops at the ends, and does not go farther once the whole office is on screen', () => {
  const range = { min: -3, max: 4 };
  assert.equal(officeNearStep(0, 1, range, false), 1);
  assert.equal(officeNearStep(0, -1, range, false), -1);
  assert.equal(officeNearStep(4, 1, range, false), 4);
  assert.equal(officeNearStep(-3, -1, range, false), -3);
  assert.equal(officeNearStep(-2, -1, range, true), -2, 'everything is already in sight');
  assert.equal(officeNearStep(-2, 1, range, true), -1, 'nearer is still open');
  // a distance kept from a larger screen counts from the end this screen can show
  assert.equal(officeNearStep(9, -1, range, false), 3);
  assert.equal(officeNearStep(9, 0, range, false), 4);
});

test('the way to a new distance is smooth and ends exactly; at once when motion is reduced', () => {
  for (const start of [1.5, 0.5, 3, 0.25]) {
    let span = start, frames = 0;
    while (span !== 1 && frames < 200) {
      const next = easeOfficeNear(span, 1 / 60, false);
      assert.ok(start > 1 ? next >= 1 && next < span : next <= 1 && next > span, `${span} → ${next}`);
      span = next; frames++;
    }
    assert.equal(span, 1);
    assert.ok(frames > 5 && frames < 40, `${frames} frames from ${start}`);
    assert.equal(easeOfficeNear(start, 1 / 60, true), 1);
  }
  // a frame that took no time moves nothing; a value that cannot be is put right
  close(easeOfficeNear(1.5, 0, false), 1.5);
  assert.equal(easeOfficeNear(Number.NaN, 0.1, false), 1);
  assert.equal(easeOfficeNear(0, 0.1, false), 1);
});

test('the middle button is "back to the first": the first view, the first direction, the first distance — and nothing to do when already there', () => {
  assert.deepEqual(officeViewReset({ tilt: 71, fov: 40 }, 3, -2), { angle: { ...OFFICE_VIEW_DEFAULT }, turn: 0, near: 0 });
  assert.deepEqual(officeViewReset({ ...OFFICE_VIEW_DEFAULT }, 0, 0), { angle: null, turn: null, near: null });
  assert.deepEqual(officeViewReset({ ...OFFICE_VIEW_DEFAULT }, 2, 0), { angle: null, turn: 0, near: null });
  assert.deepEqual(officeViewReset({ ...OFFICE_VIEW_DEFAULT }, 0, 3), { angle: null, turn: null, near: 0 });
  // not the shared default itself: whoever gets it may keep it
  assert.notEqual(officeViewReset({ tilt: 71, fov: 40 }, 0, 0).angle, OFFICE_VIEW_DEFAULT);
});

test('the stage\'s mouse is off while something is open over it and while words are being typed; a dial or a button does not stop it', () => {
  assert.equal(officeViewMouseFree(false, null), true);
  assert.equal(officeViewMouseFree(true, null), false);
  assert.equal(officeViewMouseFree(false, { tagName: 'INPUT', type: 'text' }), false);
  assert.equal(officeViewMouseFree(false, { tagName: 'TEXTAREA' }), false);
  assert.equal(officeViewMouseFree(false, { tagName: 'DIV', isContentEditable: true }), false);
  assert.equal(officeViewMouseFree(false, { tagName: 'INPUT', type: 'range' }), true);
  assert.equal(officeViewMouseFree(false, { tagName: 'BUTTON' }), true);
  // a closed list holds the focus after something was picked in it, but nothing is being typed (its keys are still its own)
  assert.equal(officeViewMouseFree(false, { tagName: 'SELECT' }), true);
  assert.equal(officeKeyOwner(false, { tagName: 'SELECT' }), 'field');
  assert.equal(officeViewMouseFree(true, { tagName: 'SELECT' }), false);
});

test('the distance is kept with the view on this PC: absent when it is the first one, and a wrong value costs only itself', async () => {
  let file: Record<string, unknown> | null = { theme: 'dark', officeView: { tilt: 40, fov: 46, turn: 2 } };
  const bridge = { load: async () => file as never, save: async (next: never) => { file = next; return true; } };
  assert.equal(officeNearFromPrefs(file as never), 0, 'a file from before has no distance');
  assert.equal(await saveOfficeView(bridge as never, { tilt: 40, fov: 46, turn: 2, near: -2 }), true);
  assert.equal(JSON.stringify(file), '{"theme":"dark","officeView":{"tilt":40,"fov":46,"turn":2,"near":-2}}');
  assert.equal(officeNearFromPrefs(file as never), -2);
  assert.equal(await saveOfficeView(bridge as never, { tilt: 50, fov: 26, turn: 0, near: 0 }), true);
  assert.equal(JSON.stringify(file), '{"theme":"dark","officeView":{"tilt":50,"fov":26}}', 'never moved: the file is the one from before');
  for (const wrong of ['1', 0.5, Number.NaN, Infinity, null, {}, OFFICE_NEAR_LIMIT + 1, -OFFICE_NEAR_LIMIT - 1]) {
    const prefs = { officeView: { tilt: 40, fov: 46, turn: 1, near: wrong } };
    assert.equal(officeNearFromPrefs(prefs), 0, String(wrong));
    assert.equal(parseOfficeNear(wrong), 0);
    assert.deepEqual(officeViewFromPrefs(prefs), { tilt: 40, fov: 46 });
    assert.equal(officeTurnFromPrefs(prefs), 1);
  }
  for (const broken of [null, undefined, {}, { officeView: null }, { officeView: [1] }, { officeView: 'x' }]) assert.equal(officeNearFromPrefs(broken as never), 0);
  // a file that was there and cannot be read now is not written over (the other settings would go)
  let writes = 0;
  assert.equal(await saveOfficeView({ load: async () => null, save: async () => { writes++; return true; } }, { tilt: 50, fov: 26, near: 1 }, true), false);
  assert.equal(writes, 0);
});

test('the stage: only the right button drags, only the canvas hears it, and a drag that ended early does not come alive again while the button is down', () => {
  const stage = read('src/features/office/render/OfficeStage.ts');
  const body = (name: string) => { const at = stage.indexOf(name); assert.ok(at > 0, name); return stage.slice(at, stage.indexOf('\n  }', at)); };
  const down = body('private readonly onViewDown ='), move = body('private readonly onViewMove ='), end = body('private endViewDrag(): void {'), drop = body('private dropViewDrag(): void {');
  assert.match(down, /if \(event\.button !== 2 \|\| this\.viewDrag \|\| this\.lost \|\| !this\.view \|\| this\.open !== null\) return;/);
  // (who has the focus is asked once the hand has moved: the press itself brings it to the stage — tests/officeViewMouseStage.test.ts)
  assert.doesNotMatch(down, /officeViewMouseFree/);
  assert.ok(move.indexOf('if (!drag.moved) {') > 0 && move.indexOf('officeViewMouseFree(this.open !== null') > move.indexOf('if (!drag.moved) {') && move.indexOf('officeViewMouseFree(this.open !== null') < move.indexOf('drag.moved = true;'));
  assert.match(down, /this\.canvas\.setPointerCapture\(event\.pointerId\)/, 'let go outside the window, it still ends');
  // the button is already up (let go where it was not heard): the drag is over. One that was ended stays ended until the button is up.
  assert.ok(move.indexOf('if (!(event.buttons & 2)) { this.dropViewDrag(); return; }') > 0);
  assert.ok(move.indexOf('if (drag.done) return;') > 0 && move.indexOf('if (drag.done) return;') < move.indexOf('officeViewDrag(drag,'));
  assert.match(end, /if \(!drag \|\| !drag\.moved \|\| drag\.done\) return;\n\s*drag\.done = true;/);
  assert.doesNotMatch(end, /this\.viewDrag = null/);
  assert.match(drop, /this\.endViewDrag\(\);\n\s*this\.viewDrag = null;/);
  // what ends it early: a direction picked by key or in the panel, and something opening over the stage
  assert.match(body('setViewTurn(turn: OfficeTurn, instant = false): void {'), /this\.endViewDrag\(\);/);
  assert.match(body('setOpen(open: OfficeOpenKind | null): void {'), /if \(open !== null\) this\.endViewDrag\(\);\n\s*this\.open = open;/);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) assert.ok(stage.includes(`canvas.addEventListener('${type}', this.onViewUp);`) && stage.includes(`canvas.removeEventListener('${type}', this.onViewUp);`), type);
  // leaving the screen (another account) drops it without telling anyone: nothing is saved for whoever comes next
  const listen = body('private listenViewMouse(on: boolean): void {');
  assert.match(listen, /return;\n\s*\}\n\s*this\.viewDrag = null;/);
  // reduced motion never draws an angle in between
  assert.match(down, /const free = !this\.reduce;/);
  assert.match(move, /this\.yaw = this\.yawGoal = drag\.free \? at\.yaw : turn;/);
});

test('the stage: the wheel is the distance while walking and stepping back while decorating, and neither the menu nor the scrolling mark comes up', () => {
  const stage = read('src/features/office/render/OfficeStage.ts');
  assert.match(stage, /if \(!this\.deco\.getState\(\)\.edit\.on\) \{ this\.onViewWheel\(event\); return; \}/);
  const part = (name: string) => { const at = stage.indexOf(name); assert.ok(at > 0, name); return stage.slice(at, stage.indexOf('\n  }', at)); };
  const wheel = part('private onViewWheel(event: WheelEvent): void {'), press = part('private readonly onViewPress =');
  assert.ok(wheel.indexOf('event.preventDefault();') > 0 && wheel.indexOf('event.preventDefault();') < wheel.indexOf('this.nearBy(step.near)'));
  // the panel's two buttons go the very same way as a notch of the wheel, so the ends are the same
  const view = read('src/features/office/OfficeView.tsx'), panel = read('src/features/office/ui/OfficeViewPanel.tsx');
  assert.match(view, /const stepViewNear = useCallback\(\(step: -1 \| 1\) => stageRef\.current\?\.nearBy\(step\), \[\]\);/);
  assert.match(panel, /onClick=\{\(\) => onNear\(-1\)\}>멀리<\/button>/);
  assert.match(panel, /onClick=\{\(\) => onNear\(1\)\}>가까이<\/button>/);
  assert.match(panel, /return near === 0 \? '기본' : near > 0 \? `가까이 \$\{near\}단계` : `멀리 \$\{-near\}단계`;/);
  // the middle button: the browser's scrolling mark is stopped at the press, and another button held with it does not count
  assert.match(press, /if \(event\.button !== 1\) return;\n\s*event\.preventDefault\(\);/);
  assert.match(press, /if \(!free \|\| this\.viewDrag \|\| this\.lost \|\| \(event\.buttons & ~4\)\) return;/);
  // one function for the panel's button and the middle button
  assert.match(view, /onViewReset: resetView,/);
  assert.match(view, /<OfficeViewPanel [^>]*onReset=\{resetView\}/);
  // the menu is kept down only right after a drag: a plain right press is as before
  assert.match(part('private readonly onViewMenu ='), /if \(performance\.now\(\) - this\.viewMenuAt > OFFICE_VIEW_MENU_MS\) return;/);
  assert.match(part('private dropViewDrag(): void {'), /if \(drag\.moved\) this\.viewMenuAt = performance\.now\(\);/);
});

test('saving: not while the button is held, once after the hand stops, along the same way as the panel\'s dials', () => {
  const view = read('src/features/office/OfficeView.tsx');
  const at = view.indexOf('const keepViewMouse = useCallback('), keep = view.slice(at, view.indexOf('}, [saveViewAngle]);', at));
  // the panel follows at once, and the next thing that is picked (or 'back to the first') starts from these
  assert.match(keep, /viewAngleKept = angle;\n\s*setViewAngle\(angle\);\n\s*viewTurnKept = turn;\n\s*setViewTurn\(turn\);\n\s*viewNearKept = near;\n\s*setViewNear\(near\);/);
  assert.match(keep, /viewUnsaved\.current = \{ \.\.\.angle, turn, near \};/);
  assert.match(keep, /if \(viewTimer\.current !== null\) \{ window\.clearTimeout\(viewTimer\.current\); viewTimer\.current = null; \}\n\s*if \(!held\) viewTimer\.current = window\.setTimeout\(saveViewAngle, VIEW_SAVE_MS\);/);
  assert.doesNotMatch(keep, /saveOfficeView|savePreferences/);
  // a direction or an angle picked some other way does not lose the distance
  assert.equal((view.match(/near: viewNearKept \?\? viewNearRef\.current \}/g) ?? []).length, 2);
  // how it is used is written in one line in the panel, in the panel's own help style
  const panel = read('src/features/office/ui/OfficeViewPanel.tsx');
  assert.match(panel, /<p className="office-deco-help">\{OFFICE_VIEW_MOUSE_HELP\}<\/p>/);
  for (const word of ['오른쪽 끌기', '돌려 보기', '기울이기', '휠로 가까이, 멀리', '휠 버튼', '처음 모습']) assert.ok(OFFICE_VIEW_MOUSE_HELP.includes(word), word);
});
