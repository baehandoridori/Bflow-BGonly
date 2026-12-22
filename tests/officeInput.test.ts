import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  OFFICE_MOVE_CODES, OFFICE_SEAT_REACH, OFFICE_UNFOCUSED_FPS, OfficeFocusPick, isOfficeChatKey, isOfficeJumpKey, isOfficeMoveCode, isOfficeShortcutChord, isOfficeTypingTarget, officeDrawPace,
  officeEditKey, officeEditPress, officeKeyDirection, officeKeyOwner, officeModalOpen, officeNudgeKey, officePickPerson, officeTurnKey,
} from '../src/features/office/domain/officeInput.ts';
import { officeQuickTarget } from '../src/features/office/domain/officeInteract.ts';

test('게임판이나 기구와 겹쳐도 가까운 사람부터 고르고 Alt로 한 바퀴 돈다',()=>{
  const hits=[{id:'b',distance:5},{id:'a',distance:5},{id:'c',distance:1}];
  assert.equal(officePickPerson([]),null);
  assert.equal(officePickPerson(hits),'c');
  assert.equal(officePickPerson(hits,'c'),'a');
  assert.equal(officePickPerson(hits,'a'),'b');
  assert.equal(officePickPerson(hits,'b'),'c');
  assert.equal(officePickPerson(hits,'gone'),'c');
});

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
  assert.match(stage, /if \(owner !== 'stage'\) return;\r?\n\s*this\.running = event\.shiftKey;\r?\n\s*const editing = this\.deco\.getState\(\)\.edit\.on;\r?\n\s*if \(editing && this\.onEditKey\(event\)\) \{ event\.preventDefault\(\); return; \}\r?\n\s*if \(isOfficeShortcutChord\(event\)\) return;/);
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
  // …which is safe because none of the stage's walking, turning or decorating keys is one a button answers to, and Tab moves on.
  // Enter and Space are the two a button also answers to — Enter opens the chat, Space jumps (in the lab) — and neither is the stage's
  // while the button was picked with the keyboard (isOfficeChatKey · isOfficeJumpKey, below)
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
  // one place asks it (a modal dialog over the office — the 3D furniture editor, the records — counts as open too: officeModalOpen)
  assert.match(stage, /private keyOwner\(\) \{\r?\n\s*return officeKeyOwner\(this\.open !== null \|\| officeModalOpen\(document\), document\.activeElement as HTMLElement \| null\);/);
  assert.match(stage, /const owner = this\.keyOwner\(\);\r?\n\s*if \(owner === 'open'\) \{/);
  assert.doesNotMatch(stage, /isOfficeTypingTarget\(/, 'no second answer to "whose key is it"');
});

test('Enter opens the chat, unless it is the button\'s: one picked with the keyboard keeps it, one left over from a mouse press does not', () => {
  const PRESSABLE = /(^|,)button(,|$)/;
  /** What has the focus: a button or a link (or something inside one), or not. */
  const element = (tagName: string, pressable: boolean) => ({ tagName, closest: (selector: string) => (pressable && PRESSABLE.test(selector) ? {} : null) });
  const enter = { code: 'Enter' };
  // on the stage, on nothing, and after a button was pressed with the mouse
  for (const [focused, byKeyboard] of [[element('DIV', false), true], [element('BODY', false), false], [null, true], [undefined, false], [element('BUTTON', true), false], [element('A', true), false]] as const) {
    assert.equal(isOfficeChatKey(enter, focused, byKeyboard), true);
  }
  assert.equal(isOfficeChatKey({ code: 'NumpadEnter' }, null, false), true);
  // tabbed to 'view' and pressed Enter: it opens the view
  for (const focused of [element('BUTTON', true), element('A', true), element('SPAN', true)]) assert.equal(isOfficeChatKey(enter, focused, true), false);
  // not while a Korean letter is being put together, not a held key, not with another key
  for (const more of [{ isComposing: true }, { keyCode: 229 }, { repeat: true }, { shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }]) assert.equal(isOfficeChatKey({ ...enter, ...more }, null, false), false, JSON.stringify(more));
  // and Space is not the chat (it is the jump — isOfficeJumpKey, below)
  for (const code of ['Space', 'Tab', 'KeyE', 'Escape']) assert.equal(isOfficeChatKey({ code }, null, false), false, code);
});

test('how a button got the focus is read as it gets it: the engine calls every focused button keyboard-picked as soon as any key is pressed', () => {
  /** A button as Chromium 130 answers: what it says changes with the next key. */
  const button = (visible: boolean) => { const one = { tagName: 'BUTTON', visible, asked: 0, matches: (selector: string) => { assert.equal(selector, ':focus-visible'); one.asked += 1; return one.visible; } }; return one; };
  const pick = new OfficeFocusPick(), pressed = button(false), tabbed = button(true);
  assert.equal(pick.byKeyboard(null), false);
  pick.enter(pressed);
  pressed.visible = true; // D to walk, or Enter itself
  assert.equal(pick.byKeyboard(pressed), false);
  // off to another program and back: the same place gets the focus again, and the engine says 'visible' now
  pick.enter(pressed);
  assert.deepEqual([pick.byKeyboard(pressed), pressed.asked], [false, 1]);
  pick.enter(tabbed);
  assert.equal(pick.byKeyboard(tabbed), true);
  // away (nowhere) and back to the first with Tab: asked anew
  pick.leave(); pick.enter(pressed);
  assert.deepEqual([pick.byKeyboard(pressed), pressed.asked], [true, 2]);
  // one nobody announced is asked when it is needed; one that cannot say counts as picked with the keyboard
  assert.equal(pick.byKeyboard(button(false)), false);
  assert.equal(pick.byKeyboard({ tagName: 'BUTTON', matches: () => { throw new Error('unknown pseudo-class'); } }), true);
  assert.equal(pick.byKeyboard({ tagName: 'BUTTON' }), true);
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
  assert.match(stage, /if \(!seated && !held\) walkOffice\(this\.walker, this\.grid, input, dt\);/);
  // (a view angle that is still gliding to the one that was picked keeps it running as well — tests/officeViewAngle.test.ts)
  // (…and a door leaf that is still folding open or shut — tests/officeWallSkins.test.ts)
  assert.match(stage, /const active = \(!seated && \(officeWalkerBusy\(this\.walker\) \|\| input\.x !== 0 \|\| input\.z !== 0\)\) \|\| !eased\.settled \|\| !turned\.settled \|\| marking \|\| dropping \|\| leafing \|\| this\.hop > 0;/);
  // …besides a cloud of gas, the little speech bubble, and air that has not cleared yet (tests/officeInteract.test.ts)
  assert.match(stage, /this\.busy = active \|\| /);
  // a wall that is still sliding down or up keeps the loop running too
  // (which walls hide me depends on where the camera is, so the stage hands that over too)
  assert.match(stage, /const focusAt = this\.chairs\.pose\(this\.myId\) \?\? this\.walker;/);
  assert.match(stage, /const dropping = this\.scene\.stepWalls\(focusAt, dt, this\.reduce \|\| !!walk, pose\.position, !!walk\);/);
});

test('Space jumps, unless it is the button\'s: one picked with the keyboard keeps it (it presses the button), one left over from a mouse press does not', () => {
  const PRESSABLE = /(^|,)button(,|$)/;
  const element = (tagName: string, pressable: boolean) => ({ tagName, closest: (selector: string) => (pressable && PRESSABLE.test(selector) ? {} : null) });
  const space = { code: 'Space' };
  // on the stage, on nothing, and after a button was pressed with the mouse: the stage's jump
  for (const [focused, byKeyboard] of [[element('DIV', false), true], [element('BODY', false), false], [null, true], [undefined, false], [element('BUTTON', true), false], [element('A', true), false]] as const) {
    assert.equal(isOfficeJumpKey(space, focused, byKeyboard), true);
  }
  assert.equal(isOfficeJumpKey({ ...space, shiftKey: true } as { code: string }, null, false), true, 'running and jumping');
  // tabbed to a button and pressed Space: it presses the button, nothing jumps
  for (const focused of [element('BUTTON', true), element('A', true), element('SPAN', true)]) assert.equal(isOfficeJumpKey(space, focused, true), false);
  // not with an app chord, and no other key
  for (const more of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }]) assert.equal(isOfficeJumpKey({ ...space, ...more }, null, false), false, JSON.stringify(more));
  for (const code of ['Enter', 'KeyF', 'Tab', 'Escape', 'KeyW']) assert.equal(isOfficeJumpKey({ code }, null, false), false, code);
  // the same list of what a key presses as Enter's
  const input = readFileSync(new URL('../src/features/office/domain/officeInput.ts', import.meta.url), 'utf8');
  assert.match(input, /export function isOfficeJumpKey\([^)]*\): boolean \{\r?\n\s*if \(event\.code !== 'Space' \|\| isOfficeShortcutChord\(event\)\) return false;\r?\n\s*return !byKeyboard \|\| !focused\?\.closest\?\.\(PRESSED_BY_ENTER\);/);
  // the stage asks it with how the focus got there — and watches the focus whenever the lab is on, with the chat or without it
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /const focused=document\.activeElement as HTMLElement\|null;\r?\n\s*if\(event\.code==='Space'&&!this\.seatId&&!this\.acting&&this\.play\?\.mine\(\)\.state==='none'&&isOfficeJumpKey\(event,focused,this\.focusPick\.byKeyboard\(focused\)\)\)\{/);
  assert.match(stage, /if \(this\.options\.onChatKey \|\| this\.lab\) \{\r?\n\s*this\.focusPick\.enter\(document\.activeElement as HTMLElement \| null\);/);
});

test('the keys taken before the key owner is asked: only two intended exceptions — any key back from the flight and Esc for the alarm; Ctrl+1~4 follows the owner', () => {
  const input = readFileSync(new URL('../src/features/office/domain/officeInput.ts', import.meta.url), 'utf8');
  const head = input.slice(0, input.indexOf('*/'));
  for (const word of ['onPreviewCapture', '의도한 예외 둘', "'아무 키로 돌아오기'", '공습경보가 울리는 동안의 Esc', 'Ctrl+1~4(동작)는 예외가 아니다']) assert.ok(head.includes(word), word);
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  const at = stage.indexOf('private readonly onPreviewCapture'), capture = stage.slice(at, stage.indexOf('private gameKey(', at));
  // nothing at all while a text entry has the focus (or a game board has the keys, or somebody already used the key)
  assert.match(capture, /if\(this\.clubActive\|\|!this\.lab \|\| event\.defaultPrevented \|\| isOfficeTextEntry\(document\.activeElement as HTMLElement\|null\)\)return;/);
  // ① back from the flight, ② the alarm's Esc, ③ Ctrl+1~4 only when the stage owns the key (a field that uses keys itself gets it)
  assert.match(capture, /if \(this\.lab\.flying\) \{/);
  assert.match(capture, /else if\(this\.lab\.alarm&&event\.code==='Escape'\)this\.lab\.quiet\(\);/);
  assert.match(capture, /else if\(this\.keyOwner\(\)==='stage'&&!this\.deco\.getState\(\)\.edit\.on&&event\.ctrlKey&&!event\.altKey&&!event\.shiftKey&&!event\.metaKey&&\/\^\(Digit\|Numpad\)\[1-4\]\$\/\.test\(event\.code\)\)\{/);
  assert.match(capture, /\}else return;\r?\n\s*event\.preventDefault\(\);event\.stopImmediatePropagation\(\);/);
  // nothing else: F, the jump and the letters are the stage's own, after the owner
  assert.doesNotMatch(capture, /KeyF|KeyG|KeyC|'Space'/);
  // the alarm picture still hears Esc itself: when the stage passes the key on (a text entry has the focus — the chat input),
  // it is the one that stops the alarm, as up to v1.168.0 (taking it away would send that Esc to the chat input instead)
  const alarm = readFileSync(new URL('../src/features/office/ui/BaeAlarm.tsx', import.meta.url), 'utf8');
  assert.match(alarm, /if \(e\.key !== 'Escape' \|\| e\.isComposing\) return;\r?\n\s*e\.preventDefault\(\);\r?\n\s*e\.stopPropagation\(\);\r?\n\s*onStop\(\);/);
  assert.match(alarm, /window\.addEventListener\('keydown', stop, true\);/);
  assert.match(alarm, /<button className="bae-alarm-stop" type="button" onClick=\{onStop\} aria-keyshortcuts="Escape">/);
});

test('a modal dialog over the office (the 3D furniture editor, the records) counts as open: the stage does not take the keys behind it', () => {
  const asked: string[] = [];
  const page = (open: boolean) => ({ querySelector: (selector: string) => { asked.push(selector); return open ? {} : null; } });
  assert.equal(officeModalOpen(page(true)), true);
  assert.equal(officeModalOpen(page(false)), false);
  assert.deepEqual(asked, ['dialog:modal', 'dialog:modal']);
  // a page that cannot be asked (the tests' stand-in) has none open
  assert.equal(officeModalOpen({}), false);
  assert.equal(officeModalOpen(null), false);
  assert.equal(officeKeyOwner(officeModalOpen(page(true)), null), 'open');
});
