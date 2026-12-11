import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OfficeArtStore } from '../src/features/office/domain/officeArtStore.ts';
import { OfficePixelEditor } from '../src/features/office/domain/officePixelEditor.ts';
import { officeDefaultArt, officeEmptyPoses } from '../src/features/office/domain/officeSprite.ts';
import { cloneOfficePixels } from '../src/features/office/domain/officePixelEdit.ts';

// Round 3, piece 3-8b, checked by a second pair of eyes — what broke under a real mouse in the app's own engine.
//
// The note about an empty direction ('빈 방향(앞)은 사무실에서 기본 캐릭터로 보입니다.') sat between the pose buttons and the
// drawing board, and was there only while a direction was empty. The first dot drawn on the empty direction made it not empty:
// the line vanished under the pen and the board moved up by its height (25px) — the rest of that stroke landed three dots lower
// (a line dragged along row 20 bent down to row 23). The owner's own character has an empty front, and drawing on it is the very
// next thing he will do. The note now shows in the status line below the board, whose room is always kept.

const require = createRequire(import.meta.url);
const read = (file: string) => readFileSync(new URL(`../src/features/office/${file}`, import.meta.url), 'utf8');

type PaneProps = { editor: OfficePixelEditor; art: OfficeArtStore; above?: React.ReactNode; hint?: string };
async function loadPane(): Promise<(props: PaneProps) => React.ReactNode> {
  const result = await build({
    entryPoints: ['src/features/office/ui/OfficePixelPane.tsx'], bundle: true, platform: 'node', format: 'cjs', write: false, jsx: 'automatic',
    external: ['react', 'react/jsx-runtime'], logLevel: 'silent',
  });
  const module = { exports: {} as Record<string, (props: PaneProps) => React.ReactNode> };
  // a page with no browser behind it: the stores are read as they are now (no server snapshot is given in the app)
  const react = { ...React, useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get() };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)((id: string) => (id === 'react' ? react : require(id)), module, module.exports);
  return module.exports.OfficePixelPane;
}

function openCharacter(emptyFront: boolean) {
  const base = officeDefaultArt();
  const avatar = { D: cloneOfficePixels(base.D), U: cloneOfficePixels(base.U), L: cloneOfficePixels(base.L), R: cloneOfficePixels(base.R) };
  if (emptyFront) avatar.D.data.fill(0);
  const art = new OfficeArtStore({ initial: { avatar, arts: [], colors: [] } });
  const editor = new OfficePixelEditor({ onChange: (_doc, save) => art.touchAvatar(save) });
  editor.open(art.avatarDoc('D'));
  return { art, editor };
}

test('the note about an empty direction never moves the drawing board: it shows below the board, in the line whose room is always kept', async () => {
  const Pane = await loadPane();
  const note = '빈 방향(앞)은 사무실에서 기본 캐릭터로 보입니다.';
  const poses = React.createElement('div', { className: 'office-px-poses' }, 'poses');
  const render = (editor: OfficePixelEditor, art: OfficeArtStore, hint: string) => renderToStaticMarkup(React.createElement(Pane, { editor, art, above: poses, hint }));
  const { art, editor } = openCharacter(true);
  const withNote = render(editor, art, note), without = render(editor, art, '');
  const board = (html: string) => html.indexOf('office-px-stage');
  assert.ok(board(withNote) > 0, 'the board is on the page');
  // everything above the board is the same with and without the note: nothing there comes and goes with what is drawn
  assert.equal(withNote.slice(0, board(withNote)), without.slice(0, board(without)));
  // the note is in the status line, after the board
  assert.match(withNote, new RegExp(`<p class="office-px-say" role="status">${note.replace(/[()]/g, '\\$&')}</p>`));
  assert.ok(withNote.indexOf(note) > board(withNote), 'below the board');
  assert.equal(without.includes(note), false);
  assert.match(without, /<p class="office-px-say" role="status"><\/p>/, 'the line keeps its place when there is nothing to say');
  // the first dot on the empty direction: the front is no longer empty, the note goes — and the page above the board is the same still
  assert.deepEqual(officeEmptyPoses(art.getState().avatar), ['D']);
  editor.pointerDown(10, 20);
  assert.deepEqual(officeEmptyPoses(art.getState().avatar), [], 'one dot and the direction is no longer empty (mid-stroke)');
  const midStroke = render(editor, art, '');
  assert.equal(midStroke.slice(0, board(midStroke)), withNote.slice(0, board(withNote)), 'the board has not moved under the pen');
  editor.pointerUp();
  // what the editor has to say comes first; the note waits until it has nothing to say
  editor.clear();
  const cleared = render(editor, art, note);
  assert.match(cleared, /<p class="office-px-say" role="status">비웠어요\. 되돌리기로 취소할 수 있어요\.<\/p>/);
  assert.equal(cleared.includes(note), false);
});

test('the character panel hands the note to the status line and keeps only the pose buttons above the board', () => {
  const panel = read('ui/OfficeCharPanel.tsx'), pane = read('ui/OfficePixelPane.tsx'), css = read('office.css');
  assert.match(panel, /hint=\{emptyNames \? `빈 방향\(\$\{emptyNames\}\)은 사무실에서 기본 캐릭터로 보입니다\.` : ''\}/);
  // the slot above the board holds one thing — the pose buttons — and nothing that depends on what is drawn
  const above = panel.slice(panel.indexOf('above={('), panel.indexOf('/>', panel.indexOf('above={(')));
  assert.match(above, /^above=\{\(\s*<div className="office-px-poses" role="group" aria-label="포즈">/);
  assert.equal(/emptyNames|&& <p|\? <p/.test(above), false, 'no line that comes and goes above the board');
  assert.equal(panel.includes('office-px-blank'), false);
  assert.equal(css.includes('office-px-blank'), false);
  // the empty direction is still marked on its button, with words for a screen reader
  assert.match(panel, /aria-label=\{blank \? `\$\{item\.name\}, 빈 그림` : undefined\}/);
  assert.match(panel, /\{blank && <i className="office-px-empty" aria-hidden="true" \/>\}/);
  // the status line: the editor's own words first, then the note; its height is kept either way
  assert.match(pane, /<p className="office-px-say" role="status">\{state\.message \|\| hint\}<\/p>/);
  assert.match(css, /\.office-px-say \{ min-height:18px;/);
});
