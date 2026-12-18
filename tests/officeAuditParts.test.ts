import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import type { Plugin } from 'esbuild';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OFFICE_ART_FACE_LAYERS, OfficeArtStore } from '../src/features/office/domain/officeArtStore.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { OfficePixelEditor } from '../src/features/office/domain/officePixelEditor.ts';
import { partColorStep, partProjections, partSample } from '../src/features/office/domain/officeParts.ts';
import type { OfficeParts, PartColorEvent, PartColorLive } from '../src/features/office/domain/officeParts.ts';
import { decoratedOffice } from './helpers/officeTogetherWorld.ts';

// The audit of v1.165.0–v1.168.0, the 'parts' lane: the 3D furniture editor (and the older block editor) and what is around it in
// decorating. A button that cannot be used now keeps the focus (a switched-off one dropped it, and the next key went on to the
// office behind the dialog), a piece only looked at is not kept, a part's colour is picked like any colour in decorating, the words
// are the office's, and the decorating panel's weather button calls the one thing it is given.

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ui = (name: string) => read(`src/features/office/ui/${name}.tsx`);
/** the file without its comments (what is on the screen, not what is said about it) */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

// ─── the source ───

test('the 3D editors keep the focus: a button that cannot be used now is dimmed, not switched off, and pressing it does nothing', () => {
  for (const name of ['OfficePartsEditor', 'OfficeBlockEditor', 'OfficeArtSection']) {
    assert.doesNotMatch(code(ui(name)), /<button[^>]*\sdisabled[=\s>]/, `${name}: no switched-off button`);
  }
  const parts = code(ui('OfficePartsEditor'));
  assert.match(parts, /aria-label="되돌리기" aria-disabled=\{!canUndo\} onClick=\{\(\) => history\(false\)\}/);
  assert.match(parts, /aria-label="다시 하기" aria-disabled=\{!canRedo\} onClick=\{\(\) => history\(true\)\}/);
  // (a colour being dragged in the window is ended first — it is a step of its own, as in decorating — then the guard)
  assert.match(parts, /const history = \(redo: boolean\) => \{\n\s*colorStep\(\{ type: 'end' \}\);\n\s*const now = editor\.getState\(\);\n\s*if \(redo \? !now\.canRedo : !now\.canUndo\) return;/);
  assert.match(parts, /aria-disabled=\{atLimit\}[^\n]*\n\s*onClick=\{\(\) => \{ if \(!atLimit\) add\(shape\); \}\}/, 'adding a shape at the limit');
  assert.match(parts, /aria-label="부품 복제" aria-disabled=\{atLimit\} onClick=\{\(\) => \{ if \(!atLimit\) add\(part\.shape, true\); \}\}/);
  assert.match(parts, /aria-label="부품 지우기" aria-disabled=\{model\.parts\.length === 1\} onClick=\{\(\) => \{ if \(model\.parts\.length > 1\) remove\(\); \}\}/);
  assert.match(parts, /aria-disabled=\{surface\}/, 'the axis buttons while working on a face');
  // the depth of a cylinder (tied to its diameter) is read only, not switched off — and neither typing nor dragging changes it
  assert.match(parts, /readOnly=\{disabled\} aria-disabled=\{disabled \|\| undefined\}/);
  assert.match(parts, /onChange=\{e => \{ if \(!disabled\) setDraft\(e\.target\.value\); \}\}/);
  assert.match(parts, /if \(disabled \|\| e\.button !== 0 \|\| drag\.current \|\| draft !== null\) return;/);
  // a button that goes away under the pointer (the 'load a sample' question) hands the focus to the 3D board first
  assert.match(parts, /const dropSample = useCallback\(\(\) => \{\n\s*if \(ask\.current\?\.contains\(document\.activeElement\)\) focusCanvas\(\);\n\s*setSample\(null\);/);
  assert.match(parts, /<button type="button" onClick=\{dropSample\}>취소<\/button>/);
  // a press on an empty spot of the dialog (a label, the margin) leaves the focus on the dialog, not on the page behind it
  assert.match(parts, /<dialog className="op-editor" aria-labelledby="op-title" ref=\{dialog\} data-office-keys="" tabIndex=\{-1\}/);
  assert.match(read('src/features/office/ui/office-parts.css'), /\.op-editor:focus \{ outline:none; \}/);

  const blocks = code(ui('OfficeBlockEditor'));
  assert.match(blocks, /aria-disabled=\{!state\.canUndo\}\n\s*onClick=\{\(\) => history\(false\)\}/);
  assert.match(blocks, /aria-disabled=\{!state\.canRedo\}\n\s*onClick=\{\(\) => history\(true\)\}/);
  assert.match(blocks, /if \(redo \? !now\.canRedo : !now\.canUndo\) return;/);
  assert.match(blocks, /const dropReset = useCallback\(\(\) => \{\n\s*if \(ask\.current\?\.contains\(document\.activeElement\)\)/);
  assert.match(blocks, /onClick=\{dropReset\}>/);
  assert.doesNotMatch(blocks, /setReset\(null\);\n\s*setHint\(''\);\n\s*editor\.(undo|redo)\(\)/, 'undo and redo go through the guarded history');

  // the stylesheets dim both ways of saying it, and a dimmed button does not light up under the mouse
  const css = read('src/features/office/ui/office-parts.css');
  assert.match(css, /\.op-editor :disabled, \.op-editor \[aria-disabled="true"\] \{ opacity:\.36; cursor:default; \}/);
  assert.match(css, /\.op-editor button:enabled:not\(\[aria-disabled="true"\]\):hover \{/);
  assert.match(read('src/features/office/ui/office-blocks.css'), /\.office-blocks button:disabled, \.office-blocks button\[aria-disabled="true"\] \{ opacity:\.45; cursor:default; \}/);
});

test('the 3D editors use the office words: 다시 하기, 지우기, 처음으로, 자석, 닫기, 바꾸기, 끝내기', () => {
  const files = [
    'src/features/office/ui/OfficePartsEditor.tsx', 'src/features/office/ui/OfficeBlockEditor.tsx', 'src/features/office/ui/OfficeArtSection.tsx',
    'src/features/office/ui/OfficeDecoPanel.tsx', 'src/features/office/render/officePartsView.ts', 'src/features/office/domain/officeDecoStore.ts',
  ];
  for (const file of files) {
    const shown = code(read(file));
    for (const word of ['다시 실행', '초기화', '삭제', '스냅', '종료', '변경', '치우기', '모션']) assert.ok(!shown.includes(word), `${file}: ${word}`);
  }
  const parts = code(ui('OfficePartsEditor'));
  assert.match(parts, /title="닫기 \(Esc\)" aria-label="닫기"/);
  assert.match(parts, /aria-label="시점 처음으로" title="시점 처음으로 \(휠 클릭\)"/);
  assert.match(parts, /aria-label="자석"/);
  assert.match(parts, /aria-label="부품 지우기"/);
  const blocks = code(ui('OfficeBlockEditor'));
  assert.match(blocks, /aria-label="다시 하기"\n\s*title="다시 하기 \(Ctrl\+Shift\+Z\)"/);
  assert.match(blocks, /aria-label="시점 처음으로"\n\s*title="시점 처음으로 \(휠 클릭\)"/);
  assert.match(code(read('src/features/office/render/officePartsView.ts')), /휠 클릭으로 시점을 처음으로/);
  assert.match(code(ui('OfficeDecoPanel')), /name: '벽 재질 바꾸기'/);
  assert.match(code(read('src/features/office/domain/officeDecoStore.ts')), /Esc로 놓기 끝내기/);
});

test('keys in the 3D editor: Shift+Tab is left to move the focus back, Backspace removes a part like Delete, the key guide folds', () => {
  const parts = code(ui('OfficePartsEditor'));
  assert.doesNotMatch(parts, /'Tab'/, 'Shift+Tab is not taken for the magnet');
  assert.match(parts, /if \(\(e\.code === 'Delete' \|\| e\.code === 'Backspace'\) && !e\.repeat\) \{ e\.preventDefault\(\); remove\(\); \}/);
  // a typing field gets its keys first (Backspace in a number field deletes a digit)
  assert.ok(parts.indexOf('e.target instanceof HTMLInputElement) return;') < parts.indexOf("e.code === 'Backspace'"));
  assert.match(parts, /<details className="op-keys">\n\s*<summary>조작 키<\/summary>\n\s*<dl className="office-deco-keys">/);
  assert.match(parts, /<dt>지우기<\/dt><dd><kbd>Delete<\/kbd> · <kbd>Backspace<\/kbd><\/dd>/);
  // the one-letter tools stay as they are (Q · G · R · S · E · D)
  assert.match(parts, /\['all', '통합', 'Q', Axis3D\], \['move', '이동', 'G', Move\], \['rotate', '회전', 'R', Rotate3D\]/);
});

test('a part\'s colour is picked like any colour in decorating: swatches, a picker shown live, one save when it closes, the recent colours', () => {
  const parts = code(ui('OfficePartsEditor'));
  assert.match(parts, /<DecoColor label="부품 색" swatches=\{swatches\} value=\{shownColor\} recent=\{recent\}\n\s*onPick=\{pickColor\} onLive=\{previewColor\} onDone=\{chooseColor\} \/>/);
  assert.doesNotMatch(parts, /type="color"/, 'no colour field of its own');
  assert.doesNotMatch(parts, /function PartColor/);
  // a swatch or a picked colour moves the focus back to the 3D board, not to the office behind the dialog
  assert.match(parts, /<OfficeSettleContext\.Provider value=\{focusCanvas\}>/);
  // while the picker is being dragged only the 3D view changes; the colour is saved once, to the part it was picked for — the order of
  // things is the one rule's (partColorStep, tried below with what the window really sends), not the window's "closed"
  assert.match(parts, /if \(step\.live\) view\.current\?\.preview\(\{ \.\.\.step\.model\.parts\[step\.live\.index\], color: step\.live\.hex \}\);\n\s*else if \(before\) view\.current\?\.preview\(null\);/);
  assert.doesNotMatch(parts, /endLiveColor\(\) \?\? selected/, 'the late "closed" no longer decides which part is painted');
  assert.match(parts, /for \(const hex of step\.remember\) onRememberColor\?\.\(hex\);/);
  // the 3D view rebuilds a part whose colour is all that changed (the colour is in the shape's vertices)
  assert.match(code(read('src/features/office/render/officePartsView.ts')), /if \(src\.color !== part\.color \|\| axes\.some\(/);
  // the art screen hands over the same recent colours as decorating and keeps a picked one at the front
  assert.match(code(ui('OfficeArtSection')), /recent=\{colors\.slice\(0, OFFICE_RECENT_TINTS\)\} onRememberColor=\{\(hex\) => art\.rememberColor\(hex\)\}/);
});

// ─── a part's colour: the order of things ───
// What the colour window really sends in the app's engine (measured — ui/OfficeDecoBits.tsx ColorPick, and the decorating store's tests):
// `input` for every value dragged through (live); `change` ("closed", done) only when the window closes on a new value — about 10 ms
// AFTER the press that closed it has reached the page; on Esc one `input` with the colour the window opened with, and no `change`. The
// 3D board picks a part on the press itself. The colour field shows the dragged colour only while its part is the picked one, otherwise
// the picked part's own colour — and that is what a late "closed" brings.

/** The editor's colour wiring without a browser: the rule, the picked part, the saves and the remembered colours. */
function colourBench(start: OfficeParts = partSample(200, 200, 'desk')) {
  const bench = {
    model: start, selected: 0, live: null as PartColorLive, saved: [] as OfficeParts[], remembered: [] as string[],
    send(event: PartColorEvent, hold = false) {
      const step = partColorStep(bench.model, bench.selected, bench.live, event);
      bench.live = step.live;
      if (!hold && step.model !== bench.model) bench.saved.push(step.model);
      if (!hold) bench.model = step.model;
      bench.remembered.push(...step.remember);
      return step.model;
    },
    /** a part picked on the 3D board or in the list (the editor's choose) */
    pick(index: number) { bench.send({ type: 'select', index }); bench.selected = index; },
    /** what the colour field shows (the editor's shownColor) */
    field: () => (bench.live?.index === bench.selected ? bench.live.hex : bench.model.parts[bench.selected].color),
  };
  return bench;
}

test('a part\'s colour: the window left open while another part is pressed on the 3D board — the dragged colour stays on its part, the late "closed" changes nothing', () => {
  const bench = colourBench();
  const top = 0, leg = 1, legColour = bench.model.parts[leg].color;
  assert.notEqual(bench.model.parts[top].color, legColour);
  // dragging in the window: shown on the 3D board only — nothing saved, nothing remembered
  for (const hex of ['#200000', '#400000', '#a00000']) bench.send({ type: 'live', hex });
  assert.deepEqual(bench.live, { index: top, hex: '#a00000' });
  assert.equal(bench.field(), '#a00000');
  assert.deepEqual([bench.saved.length, bench.remembered.length], [0, 0]);
  // the leg is pressed on the board: picked at once, and the top is saved with the dragged colour there and then
  bench.pick(leg);
  assert.equal(bench.live, null);
  assert.equal(bench.saved.length, 1, 'saved once, the moment the leg is picked');
  assert.equal(bench.model.parts[top].color, '#a00000');
  assert.equal(bench.model.parts[leg].color, legColour, 'the part pressed keeps its own colour');
  assert.deepEqual(bench.remembered, ['#a00000'], 'and remembered: it was picked by hand');
  // about 10 ms later the window's "closed" comes with what the field shows now: the leg's own colour, which nobody picked
  assert.equal(bench.field(), legColour);
  bench.send({ type: 'done', hex: bench.field() });
  assert.equal(bench.saved.length, 1, 'nothing more is saved');
  assert.equal(bench.model.parts[top].color, '#a00000', 'the top keeps what was picked for it (the leg\'s colour used to be saved on it)');
  assert.equal(bench.model.parts[leg].color, legColour);
  assert.deepEqual(bench.remembered, ['#a00000'], 'the leg\'s colour is not put among the recent colours');
});

test('a part\'s colour: closing the window as usual, Esc, a swatch, "closed" with nothing picked, and a list press on the same part', () => {
  // (1) the window closed on the dragged colour (the same part pressed, or a click anywhere): saved once and remembered
  let bench = colourBench();
  for (const hex of ['#002000', '#00b000']) bench.send({ type: 'live', hex });
  bench.pick(0);
  assert.deepEqual(bench.live, { index: 0, hex: '#00b000' }, 'pressing the part being coloured keeps the drag going');
  assert.equal(bench.saved.length, 0);
  bench.send({ type: 'done', hex: bench.field() });
  assert.deepEqual([bench.saved.length, bench.model.parts[0].color, bench.remembered], [1, '#00b000', ['#00b000']]);
  // (2) Esc: the colour the window opened with comes back once and no "closed" — nothing saved, nothing remembered
  bench = colourBench();
  const own = bench.model.parts[0].color;
  bench.send({ type: 'live', hex: '#123456' });
  bench.send({ type: 'live', hex: own });
  assert.equal(bench.live, null, 'the 3D board goes back to the saved colour');
  assert.deepEqual([bench.saved.length, bench.remembered.length], [0, 0]);
  // (3) a swatch pressed while dragging: the dragged colour is dropped (not remembered), the swatch saved once
  bench = colourBench();
  bench.send({ type: 'live', hex: '#123456' });
  bench.send({ type: 'pick', hex: '#277878' });
  assert.deepEqual([bench.live, bench.saved.length, bench.model.parts[0].color, bench.remembered.length], [null, 1, '#277878', 0]);
  // the late "closed" carries the swatch now on the field: nothing more
  bench.send({ type: 'done', hex: bench.field() });
  assert.deepEqual([bench.saved.length, bench.remembered.length], [1, 0]);
  // the same swatch again is no edit
  bench.send({ type: 'pick', hex: '#277878' });
  assert.equal(bench.saved.length, 1);
  // (4) "closed" with nothing dragged: the part's own colour does nothing; another colour is saved and remembered
  bench.send({ type: 'done', hex: '#277878' });
  assert.deepEqual([bench.saved.length, bench.remembered.length], [1, 0]);
  bench.send({ type: 'done', hex: '#654321' });
  assert.deepEqual([bench.saved.length, bench.model.parts[0].color, bench.remembered], [2, '#654321', ['#654321']]);
  // what is not a #rrggbb colour is not taken
  for (const hex of ['red', '#fff', '#ABCDEF', '', '#1234567']) for (const type of ['pick', 'live', 'done'] as const) bench.send({ type, hex });
  assert.deepEqual([bench.saved.length, bench.live, bench.model.parts[0].color], [2, null, '#654321']);
});

test('a part\'s colour: when the picked part changes some other way (a part added) the dragged colour still lands on its own part; adding, removing and undoing end it first', () => {
  // a part added while the window is open (a press quicker than the window's "closed"): the new part is picked without the board's pick
  let bench = colourBench();
  bench.send({ type: 'live', hex: '#a00000' });
  const added = partSample(200, 200, 'single').parts[0];
  bench.model = { ...bench.model, parts: [...bench.model.parts, added] };
  bench.selected = bench.model.parts.length - 1;
  bench.send({ type: 'done', hex: bench.field() });
  assert.equal(bench.model.parts[0].color, '#a00000', 'the late "closed" (the new part\'s colour) ends the drag on the part it was for');
  assert.equal(bench.model.parts[bench.selected].color, added.color);
  assert.deepEqual(bench.remembered, ['#a00000']);
  // end: what is being dragged is put on its part (the editor does this before adding, removing, replacing and undoing) …
  bench = colourBench();
  bench.send({ type: 'live', hex: '#0000c0' });
  const base = bench.send({ type: 'end' }, true);
  assert.deepEqual([base.parts[0].color, bench.live, bench.saved.length, bench.remembered], ['#0000c0', null, 0, ['#0000c0']], 'held: the caller saves once, from this');
  // … so a part removed right after (the numbers move up) is no longer coloured by a late "closed"
  bench.model = { ...base, parts: base.parts.filter((_, index) => index !== 0) };
  const shifted = bench.model.parts[0].color;
  bench.send({ type: 'done', hex: bench.field() });
  assert.equal(bench.model.parts[0].color, shifted, 'the part that moved up into the removed one\'s place keeps its colour');
  assert.deepEqual(bench.remembered, ['#0000c0']);
  // (why the editor ends it first: the rule cannot know the numbers moved — left going, the late "closed" colours the part that moved up)
  const blind = colourBench();
  blind.send({ type: 'live', hex: '#0000c0' });
  blind.model = { ...blind.model, parts: blind.model.parts.filter((_, index) => index !== 0) };
  blind.send({ type: 'done', hex: blind.field() });
  assert.equal(blind.model.parts[0].color, '#0000c0');
  // with nothing being dragged, end does nothing
  const quiet = colourBench();
  assert.equal(quiet.send({ type: 'end' }), quiet.model);
  assert.deepEqual([quiet.saved.length, quiet.remembered.length], [0, 0]);
});

test('the 3D editor sends every colour news and every pick through the one rule', () => {
  const parts = code(ui('OfficePartsEditor'));
  assert.match(parts, /const step = partColorStep\(model, selected, before, event\);/);
  assert.match(parts, /const pickColor = \(hex: string\) => \{ colorStep\(\{ type: 'pick', hex \}\); \};/);
  assert.match(parts, /const previewColor = \(hex: string\) => \{ colorStep\(\{ type: 'live', hex \}\); \};/);
  assert.match(parts, /const chooseColor = \(hex: string\) => \{ colorStep\(\{ type: 'done', hex \}\); \};/);
  // the live colour is read from a ref: the board's pick comes before the editor is drawn again
  assert.match(parts, /const before = liveColorNow\.current;/);
  assert.match(parts, /liveColorNow\.current = step\.live;\n\s*setLiveColor\(step\.live\);/);
  // the 3D board picks through choose (a dragged colour is put on its part first), and so does the list
  assert.match(parts, /const choose = useCallback\(\(index: number\) => \{\n\s*colorStepNow\.current\(\{ type: 'select', index \}\);\n\s*setChoice\(index\);\n\s*\}, \[\]\);/);
  assert.match(parts, /view\.current\?\.update\(model, selected, mode, choose, save\);/);
  assert.match(parts, /view\.current\?\.update\(next, 0, 'all', choose, save\);/);
  assert.match(parts, /onClick=\{\(\) => choose\(i\)\}/);
  assert.doesNotMatch(parts, /update\([^)]*setChoice/);
  assert.doesNotMatch(parts, /onClick=\{\(\) => setChoice\(/);
  // adding and removing go on from the model with the dragged colour on it, saved once (a copy takes that colour too); replacing ends it too
  assert.match(parts, /const base = colorStep\(\{ type: 'end' \}, true\);\n\s*const next = fitPart\(model, duplicate \? \{\n\s*\.\.\.base\.parts\[selected\], x:/);
  assert.match(parts, /save\(\{ \.\.\.base, parts: \[\.\.\.base\.parts, next\] \}\);/);
  assert.match(parts, /const base = colorStep\(\{ type: 'end' \}, true\);\n\s*save\(\{ \.\.\.base, parts: base\.parts\.filter\(/);
  assert.match(parts, /function replace\(kind: PartSample\) \{\n\s*colorStep\(\{ type: 'end' \}, true\);/);
  // the 3D board puts back the part it was showing the colour on, even after it has picked another one
  const view = code(read('src/features/office/render/officePartsView.ts'));
  assert.match(view, /if \(numeric && numericAt !== selected && model\.parts\[numericAt\]\) transform\(numericAt, model\.parts\[numericAt\]\);\n\s*numeric = part;\n\s*numericAt = part \? selected : -1;/);
  assert.match(view, /if \(numeric && model\.parts\[numericAt\]\) transform\(numericAt, model\.parts\[numericAt\]\);\n\s*numeric = null;\n\s*numericAt = -1;/);
});

test('decorating: the weather button calls the one thing it is given; the furniture search does not hang on it; R is said only for what turns', () => {
  const deco = code(ui('OfficeDecoPanel'));
  assert.match(deco, /\{onWeather && <button type="button" className="office-deco-btn" onClick=\{\(\) => onWeather\(\)\} title="[^"]+">꾸미기를 끝내고 테라스 시간·날씨 조절<\/button>\}/);
  assert.doesNotMatch(deco, /office:open-weather/);
  assert.doesNotMatch(deco, /dispatchEvent/);
  assert.doesNotMatch(deco, /onWeather && <input/);
  assert.match(deco, /\{' '\}\{canRotate && <><kbd>R<\/kbd> 회전 · <\/>\}<kbd>Esc<\/kbd> 놓기 끝내기/);
  // the two making boxes are alike: a row of size buttons each, the 3D one starting at 2×2
  const section = code(ui('OfficeArtSection'));
  assert.doesNotMatch(section, /<select[^>]*aria-label="가구 크기"/);
  assert.match(section, /role="group" aria-label="3D 가구 크기\(가로×높이 칸\)"/);
  assert.match(section, /const \[furnitureSize, setFurnitureSize\] = useState\(3\);/);
});

// ─── drawn without a browser ───

const require = createRequire(import.meta.url);
type Props = Record<string, any>;
type Component = (props: never) => React.ReactNode;
/** the stores are read as they are now (the app gives no server snapshot); a layout effect (the 3D view) does not run here */
const still = { ...React, useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get(), useLayoutEffect: () => undefined };
async function load(file: string, plugins: Plugin[] = []): Promise<Record<string, Component>> {
  const result = await build({
    entryPoints: [`src/features/office/ui/${file}.tsx`], bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    external: ['react', 'react/jsx-runtime', 'react-dom'], loader: { '.css': 'empty' }, logLevel: 'silent', alias: { '@': './src' }, plugins,
  });
  const module = { exports: {} as Record<string, Component> };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)((id: string) => (id === 'react' ? still : require(id)), module, module.exports);
  return module.exports;
}
const draw = (component: Component, props: Props) => renderToStaticMarkup(React.createElement(component as unknown as React.FC<Props>, props));

test('the 3D editor says what it is doing: 만들기 or 고치기, 하나 더 놓기 for a placed piece, 자동 저장됨 only while no note says otherwise, nothing switched off', async () => {
  const { OfficePartsEditor } = await load('OfficePartsEditor');
  const model = partSample(200, 200, 'desk');
  const editor = new OfficePixelEditor({ onChange: () => undefined });
  const html = (props: Props) => draw(OfficePartsEditor, { model, editor, note: '', onFinish: () => undefined, ...props });

  const made = html({});
  assert.match(made, /<h2 id="op-title" aria-label="3D 가구 만들기">3D 가구<span> 만들기<\/span><\/h2>/, 'fresh is the default (the old shape of the call)');
  assert.match(made, /<span class="op-lead">다 만들었어요 · <\/span>놓으러 가기<\/button>/);
  assert.doesNotMatch(made, /하나 더 놓기/);
  assert.match(made, /<small class="op-saved">자동 저장됨<\/small><button type="button">목록으로<\/button>/);
  assert.doesNotMatch(made, /<button[^>]*\sdisabled=""/, 'nothing switched off');
  assert.match(made, /<dialog class="op-editor" aria-labelledby="op-title" data-office-keys="" tabindex="-1">/);
  assert.match(made, /aria-label="되돌리기" aria-disabled="true"/);
  assert.match(made, /aria-label="다시 하기" aria-disabled="true"/);
  assert.match(made, /aria-label="닫기"/);
  assert.match(made, /<details class="op-keys"><summary>조작 키<\/summary>/);
  assert.match(made, /role="group" aria-label="부품 색"/);
  assert.match(made, /aria-label="부품 색 직접 고르기"/);
  assert.doesNotMatch(made, /최근에 쓴 색/, 'no recent row without recent colours');

  const placed = html({ fresh: false, placed: true, note: '부품이 너무 커요.', recent: ['#123456', '#abcdef'] });
  assert.match(placed, /aria-label="3D 가구 고치기">3D 가구<span> 고치기<\/span>/);
  assert.match(placed, /<span class="op-lead">다 만들었어요 · <\/span>하나 더 놓기<\/button>/);
  assert.match(placed, /<span class="op-note" role="alert">부품이 너무 커요\.<\/span>/, 'the note is there');
  assert.match(placed, /aria-label="부품 색 · 최근에 쓴 색"/);
  assert.match(placed, /title="#abcdef"/);
  const kept = html({ fresh: false, placed: true });
  assert.match(kept, /<span class="op-note">이미 놓은 가구에도 바로 반영돼요\.<\/span>/);
  assert.match(kept, /<small class="op-saved">자동 저장됨<\/small>/, 'a note of what happens to a placed piece is no trouble: 자동 저장됨 stays');
  // a note (the art could not be saved on this PC) and 자동 저장됨 are never side by side — they would say opposite things
  const failed = html({ note: '그림을 이 PC에 저장하지 못했어요. 한 번 더 고치면 다시 저장해 봐요.' });
  assert.match(failed, /<span class="op-note" role="alert">그림을 이 PC에 저장하지 못했어요\./);
  assert.doesNotMatch(failed, /자동 저장됨/);
  assert.doesNotMatch(placed, /자동 저장됨/);
});

/** The art screen with the 3D editor swapped for a stand-in that hands over what it was given. */
const STUB = '__officeAuditPartsEditor';
const stub: Plugin = {
  name: 'parts-editor-stand-in',
  setup(builder) {
    builder.onResolve({ filter: /^\.\/OfficePartsEditor$/ }, () => ({ path: 'parts-editor', namespace: 'stand-in' }));
    builder.onLoad({ filter: /.*/, namespace: 'stand-in' }, () => ({ loader: 'js', contents: `export function OfficePartsEditor(props) { globalThis.${STUB} = props; return null; }` }));
  },
};
const COLORS = ['#111111', '#222222', '#333333', '#444444', '#555555', '#666666', '#777777'];
function scene(placed = false) {
  const art = new OfficeArtStore({ initial: { avatar: null, arts: [], colors: COLORS } });
  const made = art.createArt('stand', 2, 2, partSample(200, 200, 'desk'))!;
  const { layout, mySeat } = decoratedOffice();
  const props = placed ? [...layout.props, { id: 'p-art', kind: made.id, x: 10, z: 6, rot: 0 as const }] : layout.props;
  const store = new OfficeDecoStore({ initial: { layout: { ...layout, props }, mySeat }, canEdit: true, me: 'u-1' });
  store.setOn(true);
  return { art, store, id: made.id };
}
async function opened(at: ReturnType<typeof scene>, fresh: boolean) {
  const { OfficeArtDraw } = await load('OfficeArtSection', [stub]);
  let done = 0;
  const holder = globalThis as unknown as Record<string, Props | undefined>;
  holder[STUB] = undefined;
  draw(OfficeArtDraw, { store: at.store, art: at.art, id: at.id, fresh, note: '', onDone: () => { done += 1; } });
  const given = holder[STUB];
  assert.ok(given, 'the 3D editor is shown for a 3D piece');
  return { given, done: () => done };
}

test('a 3D piece only looked at is not kept: closing a new one without a change takes it away, a change or 놓으러 가기 keeps it', async () => {
  // opened and closed (목록으로 · 닫기 · Esc all call finish(false))
  let at = scene();
  let open = await opened(at, true);
  assert.deepEqual([open.given.fresh, open.given.placed], [true, false]);
  open.given.onFinish(false);
  assert.equal(at.art.piece(at.id), null, 'the untouched sample desk is not kept');
  assert.equal(at.store.getState().edit.message, '아무것도 바꾸지 않아 3D 가구를 만들지 않았어요.');
  assert.equal(open.done(), 1);

  // one change, then closed: kept (the change is in the board's undo record, read before the board is closed)
  at = scene();
  open = await opened(at, true);
  const editor = open.given.editor as OfficePixelEditor, model = open.given.model as OfficeParts;
  editor.open(at.art.artDoc(at.id)!);
  const next = { ...model, parts: model.parts.map((part, index) => (index === 0 ? { ...part, w: part.w - 10 } : part)) };
  const { pixels, side, back } = partProjections(next), keys = OFFICE_ART_FACE_LAYERS;
  editor.replaceAll({ [keys.front]: pixels, [keys.side]: side, [keys.back]: back }, '');
  open.given.onFinish(false);
  assert.ok(at.art.piece(at.id), 'a changed piece is kept');

  // 놓으러 가기 right away: the sample as it is, kept and picked for placing
  at = scene();
  open = await opened(at, true);
  open.given.onFinish(true);
  assert.ok(at.art.piece(at.id));
  assert.equal(at.store.getState().edit.message, '바닥을 클릭해 가구를 놓으세요. R로 돌릴 수 있어요.');

  // a piece opened again from the list (고치기) is never taken away for being left as it was
  at = scene();
  open = await opened(at, false);
  assert.equal(open.given.fresh, false);
  open.given.onFinish(false);
  assert.ok(at.art.piece(at.id));

  // nor is one that is placed in the office; and its finishing button says 하나 더 놓기
  at = scene(true);
  assert.ok(at.store.getState().deco.layout.props.some((prop) => prop.kind === at.id), 'placed');
  open = await opened(at, true);
  assert.equal(open.given.placed, true);
  open.given.onFinish(false);
  assert.ok(at.art.piece(at.id));
});

test('the 3D editor gets the recent colours of decorating, and a colour picked there goes to the front of them', async () => {
  const at = scene();
  const { given } = await opened(at, true);
  assert.deepEqual(given.recent, COLORS.slice(0, 6), 'the same six as the decorating colour rows');
  given.onRememberColor('#abcdef');
  assert.deepEqual(at.art.getState().colors.slice(0, 3), ['#abcdef', '#111111', '#222222']);
  given.onRememberColor('#333333');
  assert.deepEqual(at.art.getState().colors.slice(0, 3), ['#333333', '#abcdef', '#111111'], 'a known colour moves to the front');
});

test('the decorating panel: the furniture search is there with or without the weather button, R only for what turns, a drawn piece is named with its size', async () => {
  const { OfficeDecoPanel } = await load('OfficeDecoPanel');
  const { layout, mySeat } = decoratedOffice();
  const store = new OfficeDecoStore({ initial: { layout, mySeat }, canEdit: true, me: 'u-1' });
  const art = new OfficeArtStore({ initial: { avatar: null, arts: [], colors: [] } });
  store.setOn(true);
  let pressed = 0;
  const html = (props: Props = {}) => draw(OfficeDecoPanel, { store, art, note: '', artNote: '', ...props });

  const plain = html();
  assert.match(plain, /aria-label="가구 검색"/, 'the search without a weather button');
  assert.doesNotMatch(plain, /테라스 시간·날씨 조절/);
  const withWeather = html({ onWeather: () => { pressed += 1; } });
  assert.match(withWeather, /aria-label="가구 검색"/);
  assert.match(withWeather, />꾸미기를 끝내고 테라스 시간·날씨 조절<\/button>/);
  assert.equal(pressed, 0);

  store.choose('desk');
  assert.match(html(), /<kbd>R<\/kbd> 회전 · <kbd>Esc<\/kbd> 놓기 끝내기/, 'a desk turns');
  store.choose('plant');
  const plant = html();
  assert.match(plant, /<kbd>Esc<\/kbd> 놓기 끝내기/);
  assert.doesNotMatch(plant, /<kbd>R<\/kbd> 회전/, 'a plant does not');

  store.choose('art-s21-1');
  assert.match(html(), /세운 그림 2×1칸 \(놓는 중\)/, 'a drawn piece is named with its size (the name in notices is left as it is)');
  assert.equal(store.placeName('art-s21-1'), '세운 그림');
});
