import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { OFFICE_FLOOR_MODE_HINTS, OFFICE_SKIN_HINT, OFFICE_TOOL_HINTS } from '../src/features/office/domain/officeDecoStore.ts';
import { OFFICE_MYDESK_AWAY_NOTICE, OFFICE_MYDESK_HINT, OFFICE_MYDESK_NONE_HINT } from '../src/features/office/domain/officeDeskTop.ts';

// Round 3, piece 3-8a: the four side panels (꾸미기 · 내 책상 · 시점 · 내 캐릭터) read as one thing, the keyboard gets through them,
// and the line under the stage says only what can be done now. The rules that are plain functions are tested where they live
// (tests/officeInput.test.ts — whose key it is, a held key; tests/officeMultiSelect.test.ts — a band on a rug, where a copy lands;
// tests/officeRooms.test.ts — aiming at a wall; tests/officeNames.test.ts — the tags). Here: what the panels are made of.

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const PANELS = ['OfficeDecoPanel', 'OfficeMyDeskPanel', 'OfficeViewPanel', 'OfficeCharPanel', 'OfficeGuestDecoPanel'] as const;
const panel = (name: string) => read(`src/features/office/ui/${name}.tsx`);
/**
 * The other office screens that came later (내 캐릭터's tabs, the 3D furniture editor, photos, records, weather, the game room):
 * they keep the same words and the same dimmed buttons. Paths, not PANELS — they are not side panels.
 */
const LATER = [
  ...['OfficeAnimator', 'OfficeEyes', 'OfficeWardrobe', 'OfficePixelPane', 'OfficePartsEditor', 'BaePhoto', 'OfficeRecordPanel', 'OfficeWeatherPanel']
    .map((name) => `src/features/office/ui/${name}.tsx`),
  ...['club', 'cards', 'board'].flatMap((dir) => readdirSync(new URL(`../src/features/office/${dir}/`, import.meta.url))
    .filter((name) => name.endsWith('.tsx')).map((name) => `src/features/office/${dir}/${name}`)),
];
/** the file without its comments (what is on the screen, not what is said about it) */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

test('the four panels are made of the same parts: one head row, groups with a title, no option row standing alone', () => {
  const kit = read('src/features/office/ui/OfficeDecoKit.tsx');
  assert.match(kit, /export function DecoHead\(\{ id, title, onClose, children \}/);
  assert.match(kit, /<div className="office-px-head">\n\s*<h2 id=\{id\}>\{title\}<\/h2>\n\s*\{children\}\n\s*\{onClose && <button type="button" className="office-deco-btn" onClick=\{onClose\}>닫기<\/button>\}/);
  // the three panels that are opened and closed by a button have the kit's head (name on the left, 닫기 on the right) — not one written by hand
  assert.match(panel('OfficeViewPanel'), /<DecoHead id=\{`\$\{id\}-presets`\} title="시점" onClose=\{onClose\} \/>/);
  assert.match(panel('OfficeCharPanel'), /<DecoHead id="office-char-title" title="내 캐릭터" onClose=\{onClose\}><OfficePanelSizeButton sizing=\{sizing\} \/><\/DecoHead>/);
  assert.match(panel('OfficeMyDeskPanel'), /const head = <DecoHead id="office-mydesk-title" title="내 책상" onClose=\{close\} \/>;/);
  for (const name of ['OfficeViewPanel', 'OfficeCharPanel', 'OfficeMyDeskPanel']) {
    assert.doesNotMatch(code(panel(name)), /className="office-px-head"/, `${name}: the head row is the kit's`);
    assert.doesNotMatch(code(panel(name)), />닫기<\/button>/, `${name}: and so is its 닫기`);
  }
  // 내 캐릭터 and 내 책상: every block under the head is a group with a title (it was a bare <section><h2> in one, a row with no group in the other)
  const char = code(panel('OfficeCharPanel'));
  assert.doesNotMatch(char, /<section aria-labelledby="office-char-(gas|walk|keep)"/);
  for (const id of ['office-char-gas', 'office-char-walk', 'office-char-keep']) assert.match(char, new RegExp(`<DecoGroup id="${id}" title="`), id);
  const mydesk = code(panel('OfficeMyDeskPanel'));
  assert.match(mydesk, /<DecoGroup id="office-mydesk-desk" title="책상">\n\s*<DecoRow label="모니터" labelId="office-mydesk-screens">/);
  assert.doesNotMatch(mydesk, /\n {6}<DecoRow /, 'no option row directly under the panel');
  // the toggles above the stage keep their name while open (pressed says it is open): 시점 · 내 캐릭터 · 내 책상 alike
  const view = read('src/features/office/OfficeView.tsx');
  assert.match(view, /className="office-char-toggle" aria-pressed=\{charOpen\}[^\n]*\n\s*내 캐릭터\n\s*<\/button>/);
  assert.doesNotMatch(view, /캐릭터 그리기 끝내기/);
});

test('one word for one thing: a placed thing is 지우기, a thing on the wall 떼기, floor 걷어 내기 — never 치우기 or 삭제', () => {
  for (const name of [...PANELS, 'OfficeArtSection', 'OfficeFloorSection', 'OfficeDecoBits', 'OfficeDecoKit']) {
    const shown = code(panel(name));
    for (const word of ['치우기', '치웁니다', '치웠', '삭제', '없애기']) assert.ok(!shown.includes(word), `${name}: ${word}`);
  }
  for (const file of ['src/features/office/domain/officeDecoStore.ts', 'src/features/office/domain/officeDeskStore.ts', 'src/features/office/OfficeView.tsx']) {
    const shown = code(read(file));
    for (const word of ['치우기', '치웁니다', '치웠', '삭제']) assert.ok(!shown.includes(word), `${file}: ${word}`);
  }
  // the later screens too, and the words the audit of v1.165.0~v1.168.0 found in them (초기화 → 처음으로 · 비우기, 모션 → 동작, 종료 → 닫기 · 끝)
  assert.ok(LATER.length > 20, 'the game room files are read');
  for (const file of LATER) {
    const shown = code(read(file));
    for (const word of ['치우기', '치웁니다', '치웠', '삭제', '없애기', '초기화', '모션', '이 브라우저', '다시 실행', '종료']) assert.ok(!shown.includes(word), `${file}: ${word}`);
  }
  const mydesk = panel('OfficeMyDeskPanel');
  assert.match(mydesk, /if \(pickedItem\) removeAt\(pickedItem\.index\); \}\}>지우기 <kbd>Del<\/kbd><\/button>/, 'the same words and key as the furniture\'s');
  assert.match(panel('OfficeDecoPanel'), /store\.removeSelected\(\); \}\}>지우기 <kbd>Del<\/kbd><\/button>/);
  assert.match(panel('OfficeDecoPanel'), /store\.removeSelected\(\); \}\}>떼기 <kbd>Del<\/kbd><\/button>/);
});

test('a button that cannot be used now is dimmed, not switched off: it keeps the focus (a switched-off button drops it to the page)', () => {
  for (const name of [...PANELS, 'OfficeArtSection', 'OfficeFloorSection', 'OfficeDecoKit']) {
    const shown = code(panel(name));
    assert.doesNotMatch(shown, /<button[^>]*\sdisabled[=\s>]/, `${name}: no disabled button`);
  }
  // the later screens: no switched-off button or field either (an arrow function in a press does not end the tag — `=>` is skipped).
  // A card's `disabled` is the card part's own prop, not a switched-off button, and the motion board's fieldset while it plays is not a button.
  for (const file of LATER) {
    assert.doesNotMatch(code(read(file)), /<(?:button|input|select|textarea)(?:[^>]|=>)*?\sdisabled[=\s>{]/, `${file}: no disabled button`);
  }
  // and pressing one does nothing: the press asks the same thing the dimming does
  const deco = panel('OfficeDecoPanel');
  assert.match(deco, /aria-disabled=\{!canUndo\} onClick=\{\(\) => \{ if \(canUndo\) store\.undo\(\); \}\}>되돌리기</);
  assert.match(deco, /aria-disabled=\{!canRedo\} onClick=\{\(\) => \{ if \(canRedo\) store\.redo\(\); \}\}>다시 하기</);
  assert.match(deco, /aria-disabled=\{!selected\} onClick=\{\(\) => \{ if \(selected\) store\.removeSelected\(\); \}\}>지우기/);
  assert.match(deco, /aria-disabled=\{!selected\} onClick=\{\(\) => \{ if \(selected\) store\.duplicateSelected\(\); \}\}>하나 더</);
  for (const picker of [deco, panel('OfficeGuestDecoPanel')]) {
    assert.match(picker, /const canRotate = !!template && store\.canRotate\(/);
    assert.match(picker, /aria-disabled=\{!canRotate\} onClick=\{\(\) => \{ if \(canRotate\) store\.rotate\(\); \}\}>돌리기/);
  }
  assert.match(deco, /aria-disabled=\{!selected \|\| !template\?\.seat \|\| mine\} onClick=\{\(\) => \{ if \(selected && template\?\.seat && !mine\) store\.makeMine\(\); \}\}>내 자리로</);
  assert.match(deco, /aria-disabled=\{!wallItem\} onClick=\{\(\) => \{ if \(wallItem\) store\.removeSelected\(\); \}\}>떼기/);
  assert.match(deco, /aria-disabled=\{!skinLook\} onClick=\{\(\) => \{ if \(skinLook\) store\.removeSelected\(\); \}\}>보통 벽으로/);
  // the dimming is the same rule in the stylesheet for both ways of saying it
  assert.match(read('src/features/office/office.css'), /\.office-deco-btn:disabled, \.office-deco-btn\[aria-disabled="true"\] \{ opacity:0\.45; cursor:default; \}/);
});

test('Esc closes the innermost thing, one at a time; closing a panel opened with the keyboard gives the focus back to the button that opened it, one opened with the mouse gives it to the office', () => {
  const kit = read('src/features/office/ui/OfficeDecoKit.tsx'), view = read('src/features/office/OfficeView.tsx');
  // the panels' Esc: not one that something inside has used, not a held key, and not while it is switched off
  assert.match(kit, /export function useOfficePanelEsc\(onClose: \(\) => void, off = false\): void \{/);
  assert.match(kit, /if \(off\) return undefined;\n\s*const onKey = \(event: KeyboardEvent\) => \{\n\s*if \(event\.key !== 'Escape' \|\| event\.defaultPrevented \|\| event\.repeat\) return;\n\s*event\.preventDefault\(\);\n\s*close\.current\(\);/);
  // 시점: Esc closes it — but while a board or my desk screen is open above it, that one first
  assert.match(panel('OfficeViewPanel'), /useOfficePanelEsc\(onClose, covered\);/);
  assert.match(view, /onClose=\{closeView\} covered=\{open !== null\}/);
  // 내 책상: Esc closes it, except while its dot editor is open (there Esc lets go of the picked square)
  assert.match(panel('OfficeMyDeskPanel'), /useOfficePanelEsc\(close, !!drawing\);/);
  // 내 캐릭터 is a dot editor all the time, and 꾸미기's Esc lets go of what is held or picked: neither closes on Esc
  assert.doesNotMatch(panel('OfficeCharPanel'), /useOfficePanelEsc|'Escape'/);
  assert.doesNotMatch(panel('OfficeDecoPanel'), /useOfficePanelEsc/);
  // closing what the keyboard opened: back to the opener (a button is not a key owner — WASD walks from there at once; tests/officeInput.test.ts).
  // What the mouse opened: to the office itself — Enter on a button left in focus would press that button again (phase 2: Enter is for talking)
  assert.match(view, /const focusOpener = useCallback\(\(panel: OfficeSide \| 'mydesk'\) => \{\n\s*if \(!openedByKeys\.current\) \{ focusStage\(\); return; \}\n\s*const opener = hostRef\.current\?\.parentElement\?\.querySelector<HTMLElement>\(`\.office-\$\{panel\}-toggle`\);\n\s*if \(opener\) opener\.focus\(\{ preventScroll: true \}\); else focusStage\(\);/);
  assert.match(view, /const pressed = useCallback\(\(event: \{ detail: number \}\) => \{\n\s*openedByKeys\.current = event\.detail === 0;\n\s*if \(event\.detail > 0\) focusStage\(\);\n\s*\}, \[focusStage\]\);/);
  assert.match(view, /const closeSide = useCallback\(\(panel: OfficeSide\) => \{ setSide\(\(before\) => \(before === panel \? null : before\)\); focusOpener\(panel\); \}, \[focusOpener\]\);/);
  for (const [name, panelName] of [['View', 'view'], ['Char', 'char'], ['Together', 'together']]) assert.ok(view.includes(`const close${name} = useCallback(() => closeSide('${panelName}'), [closeSide]);`), name);
  // every button over the office says how it was pressed
  const buttons = view.match(/<button [^\n]*className="office-(?:(?:view|char|mydesk|together|deco)-toggle|quick-btn[^"]*)"[^\n]*/g) ?? [];
  assert.equal(buttons.length, 8);
  for (const button of buttons) assert.match(button, /onClick=\{\(event\) => \{[^\n]*pressed\(event\);/, button);
  // (내 책상 first saves what a held arrow key left unsaved — tests/officeDeskTop.test.ts, 'a press that takes my desk panel down')
  assert.match(view, /const closeMyDesk = useCallback\(\(\) => \{ keepMyDesk\(\); setOpen\(\(before\) => \(before\?\.type === 'mydesk' \? null : before\)\); focusOpener\('mydesk'\); \}, \[keepMyDesk, focusOpener\]\);/);
  assert.match(view, /<OfficeCharPanel art=\{art\} reduce=\{reduce\} note=\{artNote\} shared=\{shared\} onClose=\{closeChar\} size=\{charSize\} onSize=\{changeCharSize\} onTab=\{setCharTab\}\s+title=\{canTitle \? \{[^\n]*\} : null\} \/>/);
  for (const name of ['view', 'char', 'mydesk', 'together']) assert.equal(view.split(`className="office-${name}-toggle"`).length - 1, 1, `${name}: one opener to go back to`);
});

test('the line under the stage: only what can be done now, short enough for one line beside the quick buttons', () => {
  const view = read('src/features/office/OfficeView.tsx'), css = read('src/features/office/office.css');
  const walk = /const WALK_HINT = '([^']+)';/.exec(view)?.[1] ?? '';
  // walking: how to move, running right after it (a narrow window cuts the end of the line), and turning the view (Q · E) — the things with
  // a button or an F line of their own are not said twice
  assert.ok(walk.startsWith('WASD로 걷기 · Shift로 달리기') && walk.includes('Q · E'), walk);
  for (const word of ['방구', '보드', '창문']) assert.ok(!walk.includes(word), `${word} has its own button or F line`);
  assert.ok(walk.length <= 50, `one line at 1000 beside four quick buttons: ${walk.length}`);
  // 내 책상 open: with no desk of mine there is nothing to put anything on — the line does not say 'put things on it'
  assert.match(view, /deskOpen \? \(hasMyDesk \? OFFICE_MYDESK_HINT : OFFICE_MYDESK_NONE_HINT\)\s*: firstPerson \? FIRST_PERSON_HINT\s*: canWalkTerrace \? TERRACE_WALK_HINT \+ \(live\.on \? ' · Enter로 채팅' : ''\)\s*: WALK_HINT/);
  const terrace = /const TERRACE_WALK_HINT = '([^']+)';/.exec(view)?.[1] ?? '';
  const first = /const FIRST_PERSON_HINT = '([^']+)';/.exec(view)?.[1] ?? '';
  assert.ok(terrace.includes('최대 확대') && terrace.includes('1인칭') && terrace.length <= 50);
  assert.ok(first.startsWith('WASD') && first.includes('휠 내리기') && first.includes('Esc') && first.length <= 50);
  assert.match(view, /const hasMyDesk = useSyncExternalStore\(store \? store\.subscribe : noStore, \(\) => \{\n\s*if \(!store\) return false;\n\s*const \{ deco \} = store\.getState\(\);\n\s*return !!officeMyDeskOf\(deco\.layout\.props, deco\.mySeat, store\.getGrid\(\)\);/);
  assert.ok(OFFICE_MYDESK_HINT.includes('소품') && !OFFICE_MYDESK_NONE_HINT.includes('소품을 올리'));
  // every line that can stand there is short: none wraps, none is cut at the stage's width (measured in the app's engine — the brief's 1280)
  for (const line of [walk, OFFICE_MYDESK_HINT, OFFICE_MYDESK_NONE_HINT, OFFICE_MYDESK_AWAY_NOTICE, OFFICE_SKIN_HINT, ...Object.values(OFFICE_TOOL_HINTS), ...Object.values(OFFICE_FLOOR_MODE_HINTS)]) {
    assert.ok(line.length <= 60, `${line.length}: ${line}`);
    assert.ok(!line.includes('\n'));
  }
  // the hint and the quick buttons share one row: they cannot lie on each other, and the row does not block the mouse
  assert.match(css, /\.office-foot \{ position:absolute; left:12px; right:12px; bottom:12px; display:flex; align-items:flex-end; justify-content:space-between; gap:8px; pointer-events:none; \}/);
  assert.match(css, /\.office-foot > \.office-hint \{ position:static; flex:0 1 auto; min-width:0; max-width:100%; \}/);
  assert.match(css, /\.office-foot > \.office-quick \{ position:static; flex:none; margin-left:auto; pointer-events:auto; \}/);
  assert.match(view, /<div className="office-foot">[\s\S]{0,900}?<p className="office-hint" role="status">[\s\S]{0,900}?<nav className="office-quick" aria-label="바로 열기">/);
  // the keys list in 꾸미기 says Q · E too
  assert.match(panel('OfficeDecoPanel'), /<dt>돌려 보기<\/dt><dd><kbd>Q<\/kbd> · <kbd>E<\/kbd><\/dd>/);
});

test('내 책상 from another space (the terrace): the screen goes to my seat, and one line says so', () => {
  const stage = read('src/features/office/render/OfficeStage.ts');
  assert.equal(OFFICE_MYDESK_AWAY_NOTICE, '내 자리로 돌아와 앉았어요.');
  assert.match(stage, /const away = !!this\.scene && this\.viewSpace !== null && !this\.scene\.spaceShows\(mine\.x, mine\.z\);\n\s*this\.sit\(mine\);\n\s*if \(away\) this\.options\.onNotice\?\.\(OFFICE_MYDESK_AWAY_NOTICE\);/);
  // in the same space nothing is said (as before): the notice is only for the jump
  assert.equal(stage.split('OFFICE_MYDESK_AWAY_NOTICE').length - 1, 2, 'imported, and said in one place');
});
