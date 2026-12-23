import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 2026-12 점검(내 캐릭터 갈래): '내 캐릭터' 패널의 세 탭(그림 · 옷장 / 동작 / 시선)이 화면에 보이는 것. 규칙 쪽(순수 함수)은 tests/officeAuditChar.test.ts.

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ui = (name: string) => read(`src/features/office/ui/${name}`);
/** 주석을 뺀 글(화면에 나오는 것만 — 무엇이라고 설명하는 말은 빼고). */
const code = (text: string) => text.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const FILES = ['OfficeCharPanel.tsx', 'OfficeAnimator.tsx', 'OfficeWearTab.tsx', 'OfficeWearRows.tsx', 'OfficeWearBoard.tsx', 'OfficeEyes.tsx', 'OfficeWardrobe.tsx', 'OfficePixelPane.tsx'] as const;

test('char-01 · cross-01: no save button of its own in any tab — one line in one place says it saves by itself, and 다시 저장 only after a failed write', () => {
  const animator = code(ui('OfficeAnimator.tsx')), eyes = code(ui('OfficeEyes.tsx')), panel = code(ui('OfficeCharPanel.tsx'));
  assert.ok(!animator.includes('동작 저장') && !eyes.includes('시선 저장'), 'the two save buttons are gone');
  assert.ok(!animator.includes('anim.flush(); setMessage') && !eyes.includes('eyeStore.save()'), 'and nothing else writes on a press in the tabs');
  // the common 보관 group comes after the tabs' own parts, in every tab
  assert.match(panel, /<\/div>\n\n\s*<DecoGroup id="office-char-keep" title="보관">\n\s*\{tab === 'draw' && \(\n\s*<DecoActions>/);
  assert.match(panel, /<CharSaveLine tab=\{tab\} note=\{note\} shared=\{shared\} \/>\n\s*<\/DecoGroup>/);
  // 다시 저장: an accent button, only when the write failed (a failed read points to 처음으로 or starts fresh)
  assert.match(panel, /const motionWrite = motion === OFFICE_ACTS_WRITE_ERROR, eyesWrite = eyes\.failed === 'write' && !!eyes\.error;/);
  assert.match(panel, /\{motionWrite && <button type="button" className="office-deco-btn office-deco-btn--main" onClick=\{\(\) => officeAnimation\.flush\(\)\}>다시 저장<\/button>\}/);
  assert.match(panel, /\{eyesWrite && <button type="button" className="office-deco-btn office-deco-btn--main" onClick=\{\(\) => eyeStore\.save\(\)\}>다시 저장<\/button>\}/);
  assert.equal(panel.split('다시 저장</button>').length - 1, 2);
  assert.equal(panel.split('<div className="office-deco-note office-char-fail" role="alert">').length - 1, 2);
  assert.match(ui('office-wardrobe.css'), /\.office-char-fail \{ display:flex; flex-direction:column;/);
  // a failed write is shown in every tab; a failed read only in its own tab
  assert.match(panel, /\{motion && \(motionWrite \|\| tab === 'animate' \|\| tab === 'wear'\) && \(/);
  assert.match(panel, /\{eyes\.error && \(eyesWrite \|\| tab === 'eyes'\) && \(/);
  // the line, the same shape for the three tabs
  assert.match(panel, /if \(tab === 'draw'\) return `내 캐릭터는 한 획을 그릴 때마다 이 PC에 저장됩니다\. /);
  assert.match(panel, /const what = tab === 'animate' \? '동작은' : tab === 'wear' \? '표정과 모자는' : '시선은';\n\s*return `\$\{what\} 고칠 때마다 이 PC에 저장됩니다\./);
});

test('char-07 · char-14 · cross-04 · cross-10 · cross-12 · store-01: the words of the table — 이 PC, 동작, 지우기, 처음으로, 비우기, 바꾸기, 그만두기', () => {
  for (const name of FILES) {
    const shown = code(ui(name));
    for (const word of ['이 브라우저', '모션', '삭제', '초기화', '변경', '종료', '다시 실행', '치우기', '탭을 닫으면', '>확인</button>', '>취소</button>', '삭제 확인']) {
      assert.ok(!shown.includes(word), `${name}: ${word}`);
    }
  }
  const animator = code(ui('OfficeAnimator.tsx')), eyes = code(ui('OfficeEyes.tsx')), wardrobe = code(ui('OfficeWardrobe.tsx'));
  assert.match(animator, /aria-disabled=\{!chosen\(\)\.length\}>키 지우기 <kbd>Shift\+F6<\/kbd><\/button>/);
  assert.match(animator, /\{doomed === 'clear' \? '한 번 더 누르면 지워요' : '비우기'\}/);
  assert.match(eyes, /\{doomed \? '한 번 더 누르면 지워요' : '처음으로'\}/);
  assert.match(wardrobe, /\{doomed === item\.name \? '한 번 더 누르면 지워요' : '지우기'\}/);
  assert.match(wardrobe, />이름 바꾸기<\/button>/);
  assert.match(wardrobe, /onClick=\{\(\) => setEdit\(null\)\}>그만두기<\/button>/);
  assert.match(wardrobe, /'옷장 열기'/);
  assert.match(wardrobe, /지금 모습\(앞 · 뒤 · 왼쪽 · 오른쪽\)을 이 PC에 한 벌로 넣어 둬요\./);
  // a delete is asked once more on the same button, never with a row of 확인 · 취소
  for (const [name, text] of [['OfficeAnimator.tsx', animator], ['OfficeEyes.tsx', eyes], ['OfficeWardrobe.tsx', wardrobe]] as const) {
    assert.ok(/aria-pressed=\{doomed/.test(text), `${name}: the same button, pressed`);
    assert.ok(/onBlur=/.test(text), `${name}: let go when the focus leaves`);
  }
  assert.ok(eyes.includes('되돌릴 수 없어요.'), '처음으로 cannot be undone: said before the second press');
});

test('char-14 · cross-09: a button that cannot be used is dimmed with a guard, never switched off; the inputs have a guard too', () => {
  for (const name of FILES) {
    const shown = code(ui(name));
    const off = shown.match(/(?<![-\w])disabled=\{[^}]*\}/g) ?? [];
    assert.deepEqual(off, name === 'OfficeAnimator.tsx' ? ['disabled={playing}'] : [], name);
  }
  // the board stays switched off while playing (nothing in it holds the focus then — the play button is outside)
  assert.match(code(ui('OfficeAnimator.tsx')), /<fieldset className="office-anim-board" disabled=\{playing\}>/);
  const eyes = code(ui('OfficeEyes.tsx'));
  assert.match(eyes, /const clearArea = \(\) => \{\n\s*if \(!current\) return;/);
  assert.match(eyes, /aria-disabled=\{!current\} onClick=\{clearArea\}>영역 지우기<\/button>/);
  assert.match(eyes, /if \(redo \? !eyeStore\.canRedo\(\) : !eyeStore\.canUndo\(\)\) return;/);
  assert.match(eyes, /onChange=\{\(event\) => \{ if \(current\) persist\(\{ \.\.\.current, fill: /);
  assert.match(eyes, /if \(!current \|\| off\) return;/);
  const pane = code(ui('OfficePixelPane.tsx'));
  assert.match(pane, /onClick=\{\(\) => \{ if \(!trace\) return; setBackOn\(true\); setShowTrace\(true\); \}\}>내 그림<\/button>/);
  assert.match(pane, /onChange=\{\(event\) => \{ if \(backOn\) setBackStrength\(event\.currentTarget\.valueAsNumber \/ 100\); \}\}/);
  assert.match(pane, /const undo = \(\) => \{ if \(!canUndo\) return;/);
  const wardrobe = code(ui('OfficeWardrobe.tsx'));
  assert.match(wardrobe, /aria-disabled=\{closet\.blocked\}>옷장에 넣기<\/button>/);
  assert.match(wardrobe, /const submit = \(value: string, from\?: string\) => \{\n\s*if \(closet\.blocked\) return fail\(/);
});

test('char-05 · char-15 · cross-03: when the closet cannot keep the present look, the reason shows by the pressed button with 그래도 바꾸기; auto-kept outfits are folded, and cleared only when asked', () => {
  const wardrobe = code(ui('OfficeWardrobe.tsx')), panel = code(ui('OfficeCharPanel.tsx')), pane = code(ui('OfficePixelPane.tsx'));
  // the optional mark: read only when it is true, written by protect only (a name given by hand makes it mine)
  assert.match(wardrobe, /type Outfit = \{ name: string; avatar: OfficeSavedAvatar; auto\?: true \};/);
  // (v1.170.0) 옷장의 읽기는 계정 맞추기와 한 벌이다 — 옷장은 그것을 부른다.
  assert.match(wardrobe, /export function officeReadCloset\(raw: string\): Outfit\[\] \{\n\s*return officeClosetRead\(raw\);/);
  assert.match(read('src/features/office/domain/officeKitMerge.ts'), /return item\.auto === true \? \{ name: item\.name, avatar, auto: true \} : \{ name: item\.name, avatar \};/);
  assert.match(wardrobe, /if \(!save\(\[\{ name, avatar, auto: true \}, \.\.\.items\], [^\n]*\)\) return false;/);
  assert.match(wardrobe, /item\.name === from \? \{ name, avatar: item\.avatar \} : item/);
  // nothing removes them by itself: no count limit, no slice of the list
  assert.doesNotMatch(wardrobe, /items\.slice\(|\.length > \d+\)/);
  assert.match(wardrobe, /자동 보관 <span>\{autos\.length\}벌<\/span>/);
  assert.match(wardrobe, /\{doomed === AUTO \? '한 번 더 누르면 지워요' : '자동 보관 정리'\}/);
  assert.match(wardrobe, /if \(save\(items\.filter\(\(item\) => !item\.auto\), /);
  // the three places that cover the present look: the reason, then 그래도 바꾸기, with what that costs
  assert.match(wardrobe, /export const OFFICE_WARDROBE_FORCE_NOTE = '그래도 바꾸면 지금 모습은 패널을 닫기 전까지만 되돌리기로 되살릴 수 있어요\.';/);
  assert.match(wardrobe, /if \(!force && !protect\('갈아입기 전'\)\) \{ setStuck\(\{ name: item\.name, why: lastWhy\.current \}\); return; \}/);
  assert.match(wardrobe, /onClick=\{\(\) => wear\(item, true\)\}>그래도 바꾸기<\/button>/);
  assert.match(panel, /setStuck\(wardrobe\.current\?\.why\?\.\(\) \|\| '옷장에 보관하지 못했어요\.'\);/);
  assert.match(panel, /onClick=\{\(\) => toBase\(true\)\}>그래도 바꾸기<\/button>/);
  assert.match(panel, /traceWhy=\{\(\) => wardrobe\.current\?\.why\?\.\(\) \?\? ''\}/);
  assert.match(pane, /if \(!force && !onTrace\?\.\(\)\) \{ setTraceStuck\(traceWhy\?\.\(\) \|\| '옷장에 보관하지 못했어요\.'\); return; \}/);
  assert.match(pane, /onClick=\{\(\) => startTrace\(true\)\}>그래도 바꾸기<\/button>/);
  // a blocked closet says so instead of failing silently
  assert.match(wardrobe, /if \(closet\.blocked\) return fail\(OFFICE_WARDROBE_BLOCKED, quiet\);/);
  // char-15: the trace survives closing the panel and leaving the office in the same run (not written to any file) — kept by account,
  // not by the picture store (a new store is made every time the office opens); a change of account starts a fresh pane
  assert.doesNotMatch(pane, /WeakMap<OfficeArtStore/);
  assert.match(pane, /const keep = onTrace && traceKey !== undefined \? traceKey : null;/);
  assert.match(pane, /useState<Readonly<Record<string, OfficePixels>>>\(\(\) => \(keep === null \? \{\} : officeTraceRestore\(keep\)\.traces\)\);/);
  assert.match(pane, /useState\(\(\) => keep !== null && officeTraceRestore\(keep\)\.show\);/);
  assert.match(pane, /useEffect\(\(\) => \{ if \(keep !== null\) officeTraceSave\(keep, \{ traces, show: showTrace \}\); \}, \[keep, traces, showTrace\]\);/);
  assert.match(panel, /<OfficePixelPane\n\s*key=\{`pane:\$\{userId\}`\}\n[\s\S]*?traceKey=\{userId\}\n/);
  // siblings never share a key (the closet beside it is keyed by the account too — the same key would make React rebuild one of them)
  const drawing = panel.slice(panel.indexOf('<section aria-labelledby="office-char-title">'), panel.indexOf('</section>', panel.indexOf('<section aria-labelledby="office-char-title">')));
  const keys = [...drawing.matchAll(/^\s*<\w+[^\n]*?\skey=\{([^}]+\}?)\}|^\s*key=\{([^\n]+)\}$/gm)].map((m) => m[1] ?? m[2]);
  assert.ok(keys.length >= 2, keys.join(' '));
  assert.equal(new Set(keys).size, keys.length, keys.join(' '));
  // each outfit keeps its own motions: putting it on brings its bundle, once, and says so when it has none (char-03)
  assert.match(wardrobe, /officeActs\.wear\(next, before, name\);\n\s*return bare;/);
  assert.match(wardrobe, /const bare = officeWearOutfit\(avatar, art\.getState\(\)\.avatar, item\.name\);\n\s*editor\.replaceAll\(avatar, [^\n]*, OFFICE_OUTFIT_MARK\);/);
  assert.match(panel, /const without = officeWearOutfit\(base, art\.getState\(\)\.avatar, '기본 캐릭터'\);\n\s*editor\.replaceAll\(base, [\s\S]*?, OFFICE_OUTFIT_MARK\);\n\s*setBare\(without\);/);
  // what to do about it is one button under the wardrobe, gone once the change of clothes is undone or something is drawn
  assert.match(panel, /\{bare && plain && \(\n\s*<div className="office-acts-note office-char-bare" role="status">/);
  // char-03: undoing or redoing the change of clothes in the drawing takes the motions along (so '되돌리기로 취소할 수 있어요' is true of both)
  assert.match(panel, /onChange: \(_doc, save, mark\) => \{\n\s*pins\.drawing\(\(\) => art\.touchAvatar\(save\)\);\n\s*if \(mark === OFFICE_OUTFIT_MARK\) officeActs\.wear\(art\.getState\(\)\.avatar\);\n\s*if \(save\) pins\.edited\(art\.getState\(\)\.avatar\);\n\s*\},/);
  assert.equal((wardrobe + panel).split('OFFICE_OUTFIT_MARK);').length - 1, 2, 'the two changes of clothes carry the mark (the trace does not)');
  assert.doesNotMatch(pane, /OFFICE_OUTFIT_MARK/);
});

test('char-06 · key-04-char: the motion tab says the key of each motion (Ctrl+1~4), and one name for a motion on the tab and the switch', () => {
  const animator = code(ui('OfficeAnimator.tsx'));
  // (v1.187.0) the names, the words and the keys come from the one list of acts (domain/officeActs.ts)
  assert.match(animator, /\}\} \/>\{act\.name\} 사용\n/);
  assert.doesNotMatch(animator, /기본 동작/);
  // key-04-char: '켜면 사무실에서 Ctrl+N' (not '켜면 Ctrl+N 으로 써요'), and the breathing that is off says it starts when switched on
  assert.match(animator, /<span className="office-anim-key">\{enabled \? '' : '켜면 '\}\{act\.when\}\{act\.key && <> <kbd>\{act\.key\}<\/kbd><\/>\}<\/span>/);
  assert.match(code(ui('OfficeActPicker.tsx')), /\.enabled \? '' : '켜면 '\) \+ one\.when \+ \(one\.key \? ' ' \+ one\.key : ''\)\}/);
  assert.doesNotMatch(animator, /으로 써요/);
  // the line under the stage can follow the tab (an optional callback: the screen that opens the panel decides what to say)
  const panel = code(ui('OfficeCharPanel.tsx'));
  assert.match(panel, /export type OfficeCharTab = 'draw' \| 'animate' \| 'wear' \| 'eyes';/);
  assert.match(panel, /onTab\?: \(tab: OfficeCharTab\) => void;/);
  assert.match(panel, /const pick = \(next: CharTab, bringing = false\) => \{ setTab\(next\); setStuck\(null\); setBare\(false\); setBring\(bringing\); onTab\?\.\(next\); \};/);
});

test('char-09 · cross-02: the eye editor is laid out like the other boards — directions, tool names with their letter, many steps of undo, the same colours', () => {
  const eyes = code(ui('OfficeEyes.tsx'));
  assert.match(eyes, /const DIRECTIONS = \[\['D', '앞'\], \['U', '뒤'\], \['L', '왼쪽'\], \['R', '오른쪽'\]\] as const;/);
  for (const [name, letter] of [['영역', 'M'], ['연필', 'B'], ['지우개', 'E'], ['색 뽑기', 'I']]) {
    assert.match(eyes, new RegExp(`name: '${name}', code: 'Key${letter}', label: '${letter}'`), name);
  }
  assert.match(eyes, /\{item\.name\} <kbd>\{item\.label\}<\/kbd><\/button>/);
  assert.match(eyes, /\(event\.code === 'KeyZ' \|\| \(event\.code === 'KeyY' && !event\.shiftKey\)\)/);
  // the colours are the board's own parts, not the system colour box
  assert.doesNotMatch(eyes, /type="color"/);
  assert.match(eyes, /<OfficeColorPalette label="기본 색" colors=\{OFFICE_BASE_COLORS\} value=\{color\} onPick=\{pickColor\} \/>/);
  assert.match(eyes, /<OfficeColorBoard hsv=\{hsv\} color=\{color\} onHsv=\{pickHsv\} onPick=\{pickColor\} \/>/);
  // the fill colour is written once, when asked (not on every move of the colour board)
  assert.match(eyes, /if \(persist\(\{ \.\.\.current, fill: color \}\)\) used\(color\);/);
  assert.doesNotMatch(eyes, /pickHsv = [^\n]*persist/);
  // the saved shape is the same: still set through the store, one area at a time
  assert.match(eyes, /if \(!eyeStore\.setArea\(dir, i, area, group\)\) \{/);
  // the colours drawn in the motion tab go to 내 색 like the drawing tab's
  assert.match(code(ui('OfficeAnimator.tsx')), /onColorUsed: \(hex\) => art\.noteColor\(hex\),\n\s*\}\), \[art\]\);/);
});

test('char-10 · char-13: copy and paste say what they carry, and the paste row reads "…에"', () => {
  const pane = code(ui('OfficePixelPane.tsx')), animator = code(ui('OfficeAnimator.tsx'));
  assert.match(pane, /onClick=\{\(\) => pasteTo\(key\)\}>\{name\}에<\/button>/);
  assert.match(pane, /\{state\.selection \? '고른 부분 복사' : '그림 복사'\}/);
  assert.match(pane, />그림 붙여넣기<\/button>/);
  assert.match(animator, /aria-label="키 복사"[^\n]*\n[^\n]*>키 복사 <kbd>Alt\+C<\/kbd><\/button>/);
  assert.match(animator, /aria-label="키 붙여넣기"[^\n]*\n[^\n]*>키 붙여넣기 <kbd>Alt\+V<\/kbd><\/button>/);
  assert.doesNotMatch(animator, /키프레임 복사|키프레임 붙여넣기/);
  // pasting onto one side: 반대쪽에도 같이 goes off and the paste message says so (not switched back on)
  assert.match(pane, /const unlink = \(key === 'L' \|\| key === 'R'\) && state\.link;\n\s*if \(unlink\) editor\.toggleLink\(\);\n\s*editor\.paste\(unlink \? '‘반대쪽에도 같이’를 껐어요\./);
});

test('char-04 · live-03: the motion tab undoes per motion and holds the package while open', () => {
  const animator = code(ui('OfficeAnimator.tsx')), eyes = code(ui('OfficeEyes.tsx'));
  assert.match(animator, /history=\{\{ canUndo: anim\.canUndo\(slot\), canRedo: anim\.canRedo\(slot\), undo: \(\) => travel\('undo'\), redo: \(\) => travel\('redo'\) \}\}/);
  for (const text of [animator, eyes]) assert.match(text, /useEffect\(\(\) => \{\n\s*officeMotionDrawing\(true\);\n\s*return \(\) => officeMotionDrawing\(false\);\n\s*\}, \[\]\);/);
  assert.match(read('src/features/office/render/BaeMotion.ts'), /this\.unwatchDrawing = watchOfficeMotionDrawing\(\(on\) => this\.sender\?\.hold\(on\)\);/);
  assert.match(read('src/features/office/domain/officeMotion.ts'), /this\.nextGaze = Date\.now\(\) \+ Math\.max\(2000, \(this\.viewers \+ 1\) \* 200\);/);
});

test('cross-07: one panel width for the three tabs, 크게 보기 by the panel-size parts, the boards sized by the panel, 접두사 and 방구 색 outside the tabs', () => {
  const panel = code(ui('OfficeCharPanel.tsx'));
  assert.doesNotMatch(panel, /office-char-motion|office-char-eyes/);
  assert.match(panel, /<aside className=\{sizing\.className\('office-deco office-char-panel'\)\} style=\{sizing\.style\} aria-label="내 캐릭터 그리기">/);
  assert.match(panel, /<OfficePanelFitContext\.Provider value=\{sizing\.fit\}>\n\s*<OfficePanelGrip sizing=\{sizing\} \/>\n\s*<aside /);
  // the panel's own normal width (the drawing panel of 꾸미기 keeps its 380): the eye cells stay 14 dots and the motion buttons full size
  // the spec lives with the other panels' (the settings read it there too — officePanelPrefs.ts)
  assert.match(panel, /import \{ OFFICE_CHAR_PANEL \} from '\.\.\/domain\/officePanelSize';/);
  const spec = read('src/features/office/domain/officePanelSize.ts').match(/export const OFFICE_CHAR_PANEL: OfficePanelSpec = \{ base: (\d+), wideMin: (\d+), wideDefault: (\d+) \};/);
  assert.ok(spec, 'the spec of the character panel');
  const [base, wideMin, wideDefault] = spec.slice(1).map(Number);
  assert.equal(base, 500);
  assert.ok(base < wideMin && wideMin <= wideDefault);
  assert.match(panel, /spec: OFFICE_CHAR_PANEL,/);
  assert.match(panel, /let runSize: OfficePanelSize = \{ wide: false, width: OFFICE_CHAR_PANEL\.wideDefault \};/);
  const css = ui('office-animator.css');
  assert.match(css, new RegExp(`\\n\\.office-deco\\.office-char-panel \\{ flex-basis:min\\(${base}px, 100%\\); width:min\\(${base}px, 100%\\); \\}`), 'the same width in the styles');
  // the eyes are laid out large above 455 of room (padding 12 + 12 and the scroll bar of 5 come off the panel)
  assert.match(ui('office-eyes.css'), /@container eye-editor \(max-width:455px\)/);
  assert.ok(base - 24 - 5 > 455);
  // small buttons in the motion tab only in a narrow window (where the panel is 380), not always
  assert.doesNotMatch(css, /\.office-deco:not\(\.office-deco--roomy\) \.office-animator \.office-deco-btn/);
  assert.match(css, /@media \(max-width:600px\) \{\n\s*\.office-deco\.office-char-panel \{ flex-basis:min\(380px, 100%\); width:min\(380px, 100%\); \}\n\s*\.office-animator \.office-deco-btn \{ padding-inline:4px; font-size:11px; \}\n\}/);
  assert.match(panel, /boardMax=\{sizing\.fit\.board\}/);
  // the tab row stands in a group with a title (no option row alone)
  assert.match(panel, /<DecoGroup id="office-char-part" title="고칠 것">\n\s*<div className="office-deco-steps" role="group" aria-label="캐릭터 편집">/);
  // 칭호 and 방구 색 are after the drawing tab's block, so every tab shows them
  assert.match(panel, /<DecoGroup id="office-char-keep" title="보관">[\s\S]*<DecoGroup id="office-char-nametag" title="접두사">[\s\S]*<GasColorSection art=\{art\} \/>\n\s*<\/aside>/);
  const drawing = panel.slice(panel.indexOf('<div className="office-char-drawing"'), panel.indexOf('<DecoGroup id="office-char-keep"'));
  assert.ok(!drawing.includes('office-char-nametag') && !drawing.includes('<GasColorSection'));
  // the motion board is sized by the panel and, on a low office screen, kept small enough to see the time row with it —
  // by the height of the office screen the panel measures (not the window's)
  const animator = code(ui('OfficeAnimator.tsx'));
  assert.match(animator, /const size = officeAnimationBoard\(room, dress && viewHeight > ROWS_HEIGHT \? viewHeight - ROWS_HEIGHT : viewHeight, roomy\);/);
  assert.match(animator, /export function OfficeAnimator\(\{ art, viewHeight = 0, bring = false \}: \{ art: OfficeArtStore; viewHeight\?: number; bring\?: boolean \}\)/);
  assert.match(panel, /<OfficeAnimator key=\{userId\} art=\{art\} viewHeight=\{sizing\.viewHeight\} bring=\{bring\} \/>/);
  assert.match(ui('OfficePanelSize.tsx'), /return \{ width, wide, canWiden, dragging: dragWidth !== null, fit, viewHeight, style, className, toggle, gripRef, grip \};/);
  assert.doesNotMatch(animator, /innerHeight|addEventListener\('resize'/);
  // the per-tab widths are gone from the styles
  for (const css of ['office-animator.css', 'office-eyes.css']) assert.doesNotMatch(ui(css), /\.office-deco\.office-char-(motion|eyes)/, css);
});

test('cross-07 · char-06: the office remembers the character panel\'s size like 꾸미기\'s, and the line under the stage follows the tab', () => {
  const view = read('src/features/office/OfficeView.tsx').replace(/\r\n/g, '\n');
  // the size: read with the other settings, changed by the panel, written by the one helper under its own name
  assert.match(view, /const \[charSize, setCharSize\] = useState<OfficePanelSize>\(\(\) => officePanelSizeFromPrefs\(null, 'char'\)\);/);
  assert.match(view, /if \(!charSizeTouched\.current\) setCharSize\(officePanelSizeFromPrefs\(prefs, 'char'\)\);/);
  assert.match(view, /void saveOfficePanelSize\(\{ load: loadPreferences, save: savePreferences \}, 'char', next, prefsExisted\.current\)/);
  assert.match(view, /<OfficeCharPanel [^\n]*size=\{charSize\} onSize=\{changeCharSize\} onTab=\{setCharTab\}/);
  // the hint: one line per tab, back to the drawing tab whenever the panel closes (it opens there too)
  assert.match(view, /const CHAR_HINTS: Readonly<Record<OfficeCharTab, string>> = \{\n\s*draw: '[^']+',\n\s*animate: '[^']*Ctrl\+1~4[^']*',\n\s*wear: '[^']*Alt\+숫자[^']*',\n\s*eyes: "'마우스 시선 사용'[^"]*",\n\};/);
  assert.match(view, /useEffect\(\(\) => \{ if \(!charOpen\) setCharTab\('draw'\); \}, \[charOpen\]\);/);
  assert.match(view, /\{notice \|\| \(charOpen \? CHAR_HINTS\[charTab\] : deskOpen/);
  for (const hint of view.match(/^\s+(?:draw|animate|wear|eyes): ['"](.+)['"],$/gm) ?? []) assert.ok(hint.trim().length <= 62, hint);
  // the check box the eye hint names is the one on the tab
  assert.match(ui('OfficeEyes.tsx'), />마우스 시선 사용<\/label>/);
});
