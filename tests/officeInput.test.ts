import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  OFFICE_MOVE_CODES, OFFICE_UNFOCUSED_FPS, isOfficeMoveCode, isOfficeShortcutChord, isOfficeTypingTarget, officeDrawPace, officeKeyDirection,
} from '../src/features/office/domain/officeInput.ts';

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
