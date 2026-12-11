import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  OFFICE_MOVE_CODES, OFFICE_SEAT_REACH, OFFICE_UNFOCUSED_FPS, isOfficeMoveCode, isOfficeShortcutChord, isOfficeTypingTarget, officeDrawPace,
  officeEditKey, officeEditPress, officeKeyDirection, officeKeyOwner, officeNudgeKey, officeTurnKey,
} from '../src/features/office/domain/officeInput.ts';
import { officeQuickTarget } from '../src/features/office/domain/officeInteract.ts';

test('movement keys are read by their position on the keyboard, so WASD works while typing Korean', () => {
  assert.deepEqual(Object.keys(OFFICE_MOVE_CODES).sort(), ['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'KeyA', 'KeyD', 'KeyS', 'KeyW']);
  for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) assert.equal(isOfficeMoveCode(code), true, code);
  // letters as typed (the 'key' value), Tab, Space, Enter and inherited names are not movement
  for (const code of ['w', 'ㅈ', 'Tab', 'Space', 'Enter', 'Escape', 'KeyE', 'KeyG', '', 'toString', 'constructor', '__proto__']) assert.equal(isOfficeMoveCode(code), false, code);
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /isOfficeMoveCode\(event\.code\)/);
  assert.doesNotMatch(stage, /event\.key\b/, 'never the typed letter');
});

test('held keys add up to one direction; opposite keys cancel', () => {
  assert.deepEqual(officeKeyDirection([]), { x: 0, z: 0 });
  assert.deepEqual(officeKeyDirection(['KeyW']), { x: 0, z: -1 });
  assert.deepEqual(officeKeyDirection(['ArrowDown', 'KeyD']), { x: 1, z: 1 });
  assert.deepEqual(officeKeyDirection(new Set(['KeyA', 'ArrowLeft'])), { x: -1, z: 0 }, 'two keys for the same way are still one step');
  assert.deepEqual(officeKeyDirection(['KeyA', 'KeyD', 'KeyW']), { x: 0, z: -1 });
  assert.deepEqual(officeKeyDirection(['KeyW', 'ArrowDown']), { x: 0, z: 0 });
  assert.deepEqual(officeKeyDirection(['Tab', 'KeyQ', 'toString']), { x: 0, z: 0 });
});

test('app shortcuts and typing are left alone', () => {
  assert.equal(isOfficeShortcutChord({ ctrlKey: true }), true);
  assert.equal(isOfficeShortcutChord({ metaKey: true }), true);
  assert.equal(isOfficeShortcutChord({ altKey: true }), true);
  assert.equal(isOfficeShortcutChord({ shiftKey: true } as never), false, 'Shift is not a shortcut by itself');
  assert.equal(isOfficeShortcutChord({}), false);

  const element = (tagName: string, match = '', editable = false) => ({ tagName, isContentEditable: editable, closest: (selector: string) => (match && selector.includes(match) ? {} : null) });
  for (const tag of ['INPUT', 'TEXTAREA', 'SELECT', 'input']) assert.equal(isOfficeTypingTarget(element(tag)), true, tag);
  assert.equal(isOfficeTypingTarget(element('DIV', '', true)), true, 'an editable note');
  for (const role of ['[role="textbox"]', '[role="slider"]', '[role="listbox"]', '[role="menu"]', '[role="tablist"]', '[role="dialog"]', 'dialog']) {
    assert.equal(isOfficeTypingTarget(element('DIV', role)), true, role);
  }
  // the stage itself, a plain button, the page body, and nothing focused: movement goes through
  assert.equal(isOfficeTypingTarget(element('DIV')), false);
  assert.equal(isOfficeTypingTarget(element('BUTTON')), false);
  assert.equal(isOfficeTypingTarget(element('BODY')), false);
  assert.equal(isOfficeTypingTarget(null), false);
  assert.equal(isOfficeTypingTarget(undefined), false);
  assert.equal(isOfficeTypingTarget({}), false);
  assert.equal(isOfficeTypingTarget({ tagName: 'DIV', closest: () => { throw new Error('detached'); } }), false);
});

test('drawing pace: stopped when the window is not visible, fifteen a second behind another program, the monitor\'s rate otherwise', () => {
  assert.equal(OFFICE_UNFOCUSED_FPS, 15);
  assert.deepEqual(officeDrawPace({ visible: true, focused: true }), { draw: true, maxFps: undefined });
  assert.deepEqual(officeDrawPace({ visible: true, focused: false }), { draw: true, maxFps: 15 });
  assert.deepEqual(officeDrawPace({ visible: false, focused: false }), { draw: false, maxFps: undefined });
  assert.deepEqual(officeDrawPace({ visible: false, focused: true }), { draw: false, maxFps: undefined });
});

test('the stage follows the load rules through the shared helpers, not timers of its own', () => {
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /subscribeBackgroundActivity\(this\.onActivity\)/);
  assert.match(stage, /createFrameLoop\(this\.onFrame, \{ still: false, maxFps: pace\.maxFps, maxDtMs: 100 \}\)/);
  assert.match(stage, /this\.loop\?\.setStill\(!this\.busy\)/, 'nothing moving, nothing redrawn');
  assert.doesNotMatch(stage, /requestAnimationFrame|setInterval|setTimeout/);
  // leaving the screen takes everything down: the loop, the listeners, the scene, the render target and the graphics context
  for (const line of ['this.loop?.dispose()', 'this.offActivity?.()', 'this.resizeObserver?.disconnect()', 'this.themeObserver?.disconnect()',
    "window.removeEventListener('keydown', this.onKeyDown)", "window.removeEventListener('keyup', this.onKeyUp)", 'this.scene?.dispose()',
    'this.lowTarget?.dispose()', 'this.renderer.dispose()', 'this.renderer.forceContextLoss()', 'canvas.remove()']) {
    assert.equal(stage.includes(line), true, line);
  }
});

test('decorating keys: Ctrl+Z and Ctrl+Y, R, Delete and Esc — by key position, and no other chord', () => {
  assert.equal(officeEditKey({ code: 'KeyZ', ctrlKey: true }), 'undo');
  assert.equal(officeEditKey({ code: 'KeyZ', metaKey: true }), 'undo');
  assert.equal(officeEditKey({ code: 'KeyY', ctrlKey: true }), 'redo');
  assert.equal(officeEditKey({ code: 'KeyZ', ctrlKey: true, shiftKey: true }), 'redo');
  assert.equal(officeEditKey({ code: 'KeyR' }), 'rotate');
  assert.equal(officeEditKey({ code: 'Delete' }), 'remove');
  assert.equal(officeEditKey({ code: 'Backspace' }), 'remove');
  assert.equal(officeEditKey({ code: 'Escape' }), 'cancel');
  // Ctrl+R reloads the app and Ctrl+E is the dashboard's edit mode: never taken
  for (const event of [{ code: 'KeyR', ctrlKey: true }, { code: 'KeyE', ctrlKey: true }, { code: 'KeyR', altKey: true }, { code: 'Delete', ctrlKey: true }, { code: 'KeyZ', ctrlKey: true, altKey: true }, { code: 'KeyY', altKey: true }]) {
    assert.equal(officeEditKey(event), null, JSON.stringify(event));
  }
  // plain Z and Y, the movement keys and F are not decorating keys
  for (const code of ['KeyZ', 'KeyY', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'KeyF', 'Enter', 'Space', 'Tab', '']) assert.equal(officeEditKey({ code }), null, code);
  // several pieces at once: Ctrl+A picks every piece in the room, Ctrl+D copies what is picked — and not with Shift or Alt
  assert.equal(officeEditKey({ code: 'KeyA', ctrlKey: true }), 'all');
  assert.equal(officeEditKey({ code: 'KeyD', metaKey: true }), 'copy');
  for (const event of [{ code: 'KeyA', ctrlKey: true, shiftKey: true }, { code: 'KeyD', ctrlKey: true, shiftKey: true }, { code: 'KeyA', ctrlKey: true, altKey: true }, { code: 'KeyY', ctrlKey: true, shiftKey: true }]) {
    assert.equal(officeEditKey(event), null, JSON.stringify(event));
  }
  // the arrows move the picked pieces a cell (the stage asks only with several picked); WASD always walks
  assert.deepEqual([officeNudgeKey({ code: 'ArrowLeft' }), officeNudgeKey({ code: 'ArrowRight' }), officeNudgeKey({ code: 'ArrowUp' }), officeNudgeKey({ code: 'ArrowDown' })], [[-1, 0], [1, 0], [0, -1], [0, 1]]);
  for (const event of [{ code: 'KeyW' }, { code: 'KeyA' }, { code: 'KeyD' }, { code: 'Arrow' }, { code: 'ArrowLeft', shiftKey: true }, { code: 'ArrowLeft', ctrlKey: true }, { code: 'ArrowUp', altKey: true }, { code: 'ArrowUp', metaKey: true }]) {
    assert.equal(officeNudgeKey(event), null, JSON.stringify(event));
  }
  // the stage asks only while decorating, after the typing check and before the app-shortcut check lets Ctrl chords through
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /if \(owner !== 'stage'\) return;\r?\n\s*const editing = this\.deco\.getState\(\)\.edit\.on;\r?\n\s*if \(editing && this\.onEditKey\(event\)\) \{ event\.preventDefault\(\); return; \}\r?\n\s*if \(isOfficeShortcutChord\(event\)\) return;/);
});

test('who gets a key — one rule: what is open, then a field that uses keys itself, then the stage; a plain button never keeps a key from the stage', () => {
  const element = (tagName: string, match = '') => ({ tagName, closest: (selector: string) => (match && selector.includes(match) ? {} : null) });
  // something is open (a board, my desk screen, the my-desk panel): the keys are its own, wherever the focus is
  for (const focused of [element('BUTTON'), element('INPUT'), element('BODY'), null]) assert.equal(officeKeyOwner(true, focused), 'open');
  // a field that uses arrows or letters itself keeps them
  for (const focused of [element('INPUT'), element('TEXTAREA'), element('SELECT'), element('DIV', 'radiogroup'), element('DIV', 'slider'), element('DIV', 'data-office-keys')]) {
    assert.equal(officeKeyOwner(false, focused), 'field', JSON.stringify(focused.tagName));
  }
  // everything else is the stage's: a button that was just pressed or tabbed to (a tool, 'undo', the panel's opener), a link, the page, nothing
  for (const focused of [element('BUTTON'), element('A'), element('DIV'), element('BODY'), null, undefined]) assert.equal(officeKeyOwner(false, focused), 'stage');
  // …which is safe because the stage takes none of the keys a button answers to: Enter and Space press the button and do nothing else, Tab moves on
  for (const code of ['Enter', 'NumpadEnter', 'Space', 'Tab']) {
    assert.equal(isOfficeMoveCode(code), false, code);
    assert.equal(officeEditKey({ code }), null, code);
    assert.equal(officeNudgeKey({ code }), null, code);
    assert.equal(officeTurnKey({ code }), null, code);
    assert.equal(officeQuickTarget({ code }), null, code);
    assert.ok(code !== 'KeyF' && code !== 'KeyG');
  }
  // the stage asks this rule and nothing else about the focus
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /const owner = officeKeyOwner\(this\.open !== null, document\.activeElement as HTMLElement \| null\);\r?\n\s*if \(owner === 'open'\) \{/);
  assert.doesNotMatch(stage, /isOfficeTypingTarget\(/, 'no second answer to "whose key is it"');
});

test('a held decorating key acts once: undo, redo, turn, remove, cancel, pick all and copy are one press — one step, one save', () => {
  const presses = [
    [{ code: 'KeyZ', ctrlKey: true }, 'undo'], [{ code: 'KeyY', ctrlKey: true }, 'redo'], [{ code: 'KeyZ', ctrlKey: true, shiftKey: true }, 'redo'],
    [{ code: 'KeyR' }, 'rotate'], [{ code: 'Delete' }, 'remove'], [{ code: 'Backspace' }, 'remove'], [{ code: 'Escape' }, 'cancel'],
    [{ code: 'KeyA', ctrlKey: true }, 'all'], [{ code: 'KeyD', ctrlKey: true }, 'copy'],
  ] as const;
  for (const [event, key] of presses) {
    assert.deepEqual(officeEditPress(event), { key, act: true }, key);
    assert.deepEqual(officeEditPress({ ...event, repeat: false }), { key, act: true }, key);
    // held down: still this key (so it is swallowed — it must not fall through and walk, or reload the app), but nothing is done again
    assert.deepEqual(officeEditPress({ ...event, repeat: true }), { key, act: false }, key + ' held');
  }
  for (const event of [{ code: 'KeyW' }, { code: 'KeyR', ctrlKey: true }, { code: 'Enter' }, { code: 'KeyZ', repeat: true }]) assert.equal(officeEditPress(event), null, JSON.stringify(event));
  // the stage does what the press says — and has no other way from a key to these seven
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /const press = officeEditPress\(event\);\r?\n\s*if \(press\) \{\r?\n\s*if \(!press\.act\) return true;/);
  assert.doesNotMatch(stage, /officeEditKey\(/);
  for (const call of ['this.deco.undo()', 'this.deco.redo()', 'this.deco.rotate()', 'this.deco.removeSelected()', 'this.deco.duplicateSelected()']) {
    assert.equal(stage.split(call).length - 1, 1, call + ' — only from the one press');
  }
});

test('F sits and stands: within reach of my seat, and a held key counts once', () => {
  assert.equal(OFFICE_SEAT_REACH, 1.35);
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /if \(event\.code === 'KeyF'\) \{\r?\n\s*event\.preventDefault\(\);\r?\n\s*if \(!event\.repeat\) this\.interact\(\);/);
  assert.match(stage, /Math\.hypot\(this\.walker\.x - seat\.x, this\.walker\.z - seat\.z\) < OFFICE_SEAT_REACH/);
  // seated, the walk is not stepped (the chair's own cell blocks the way) and nothing keeps the loop running
  assert.match(stage, /if \(!seated\) stepOfficeWalker\(this\.walker, this\.grid, input, dt\);/);
  // (a view angle that is still gliding to the one that was picked keeps it running as well — tests/officeViewAngle.test.ts)
  // (…and a door leaf that is still folding open or shut — tests/officeWallSkins.test.ts)
  assert.match(stage, /const active = \(!seated && \(officeWalkerBusy\(this\.walker\) \|\| input\.x !== 0 \|\| input\.z !== 0\)\) \|\| !eased\.settled \|\| !turned\.settled \|\| marking \|\| dropping \|\| leafing \|\| this\.hop > 0;/);
  // …besides a cloud of gas, the little speech bubble, and air that has not cleared yet (tests/officeInteract.test.ts)
  assert.match(stage, /this\.busy = active \|\| /);
  // a wall that is still sliding down or up keeps the loop running too
  // (which walls hide me depends on where the camera is, so the stage hands that over too)
  assert.match(stage, /const dropping = this\.scene\.stepWalls\(this\.walker, dt, this\.reduce, pose\.position\);/);
});
