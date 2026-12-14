import test from 'node:test';
import assert from 'node:assert/strict';
import { createOfficePixels, fillOfficeRect, mirrorOfficePixels } from '../src/features/office/domain/officePixels.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import { officeGetPixel, officeRgbToHex } from '../src/features/office/domain/officePixelEdit.ts';
import { OFFICE_BASE_COLORS, OFFICE_PIXEL_UNDO_LIMIT, OfficePixelEditor } from '../src/features/office/domain/officePixelEditor.ts';
import type { OfficePixelDoc } from '../src/features/office/domain/officePixelEditor.ts';
import { OFFICE_DEFAULT_PALETTE, officeArtFromPalette } from '../src/features/office/domain/officeSprite.ts';

// The dot editor's state, driven the way its screen drives it: board positions for the mouse, its functions for the buttons
// and keys. One editor draws both my character (four poses) and a drawn picture (one board).

const hexAt = (px: OfficePixels, x: number, y: number) => { const c = officeGetPixel(px, x, y); return c && c[3] ? officeRgbToHex(c[0], c[1], c[2]) : ''; };
const count = (px: OfficePixels) => { let n = 0; for (let i = 3; i < px.data.length; i += 4) if (px.data[i]) n++; return n; };
const same = (a: OfficePixels, b: OfficePixels) => assert.deepEqual(Array.from(a.data), Array.from(b.data));

function open(doc: OfficePixelDoc) {
  const changes: boolean[] = [], used: string[] = [];
  const editor = new OfficePixelEditor({ onChange: (_doc, save) => { changes.push(save); }, onColorUsed: (hex) => { used.push(hex); } });
  let heard = 0;
  editor.subscribe(() => { heard += 1; });
  editor.open(doc);
  return { editor, changes, used, heard: () => heard };
}
const blankArt = (w = 8, h = 8): OfficePixelDoc => ({ kind: 'art', layers: { A: createOfficePixels(w, h) }, cur: 'A' });
const blankChar = (): OfficePixelDoc => ({ kind: 'char', layers: { D: createOfficePixels(32, 48), U: createOfficePixels(32, 48), L: createOfficePixels(32, 48), R: createOfficePixels(32, 48) }, cur: 'D' });

test('twenty-four base colours, and the editor starts closed with the pencil, the thin brush and the accent colour', () => {
  assert.equal(OFFICE_BASE_COLORS.length, 24);
  assert.equal(new Set(OFFICE_BASE_COLORS).size, 24);
  for (const hex of OFFICE_BASE_COLORS) assert.match(hex, /^#[0-9a-f]{6}$/);
  const editor = new OfficePixelEditor();
  const state = editor.getState();
  assert.deepEqual([state.open, state.tool, state.size, state.color], [false, 'pen', 1, '#6c5ce7']);
  assert.equal(editor.layer(), null);
  // closed, nothing draws
  assert.equal(editor.pointerDown(1, 1), false);
  editor.undo(); editor.paste(); editor.flip(); editor.clear();
  assert.equal(editor.key({ code: 'KeyZ', ctrlKey: true }), false);
});

test('a pencil stroke: dots while dragging, one save when the mouse is let go, and undo takes the whole stroke back', () => {
  const doc = blankArt(), { editor, changes, heard } = open(doc), board = doc.layers.A;
  assert.deepEqual([editor.getState().open, editor.getState().w, editor.getState().h, editor.getState().kind], [true, 8, 8, 'art']);
  assert.equal(editor.pointerDown(1, 1), true, 'the screen keeps the pointer');
  editor.pointerMove(5, 1);
  editor.pointerMove(5, 1);
  assert.deepEqual(changes, [false, false], 'drawn at once, not yet saved; a move to the same dot is nothing');
  assert.equal(count(board), 5);
  editor.pointerUp();
  assert.deepEqual(changes, [false, false, true]);
  assert.equal(hexAt(board, 3, 1), '#6c5ce7');
  const state = editor.getState();
  assert.deepEqual([state.canUndo, state.canRedo], [true, false]);
  // a press outside the board is not a stroke
  assert.equal(editor.pointerDown(-1, 3), false);
  assert.equal(editor.pointerDown(8, 3), false);
  editor.undo();
  assert.equal(count(board), 0);
  assert.deepEqual([editor.getState().canUndo, editor.getState().canRedo, editor.getState().message], [false, true, '한 단계 되돌렸어요.']);
  editor.redo();
  assert.equal(count(board), 5);
  assert.equal(changes.at(-1), true, 'undo and redo are saved');
  // a new stroke forgets what could be redone
  editor.undo();
  editor.pointerDown(0, 7); editor.pointerUp();
  assert.equal(editor.getState().canRedo, false);
  assert.ok(heard() > 5, 'the screen is told');
  // each change makes a new value, and the revision goes up so the board is redrawn
  const before = editor.getState();
  editor.pointerDown(7, 7); editor.pointerUp();
  assert.notEqual(editor.getState(), before);
  assert.ok(editor.getState().rev > before.rev);
});

test('brush widths, the eraser, and the mirror — on by default for my character, off for a drawn picture', () => {
  const art = blankArt(), a = open(art);
  assert.equal(a.editor.getState().mirror, false);
  a.editor.setSize(3);
  a.editor.pointerDown(1, 1); a.editor.pointerUp();
  assert.equal(count(art.layers.A), 9);
  a.editor.setSize(5 as never);
  assert.equal(a.editor.getState().size, 3, 'only the widths there are (4 and 8 are offered by the 64 by 64 board alone)');
  a.editor.setTool('erase'); a.editor.setSize(1);
  a.editor.pointerDown(1, 1); a.editor.pointerUp();
  assert.equal(count(art.layers.A), 8);
  a.editor.toggleMirror();
  assert.equal(a.editor.getState().mirror, true);
  a.editor.setTool('pen');
  a.editor.pointerDown(0, 7); a.editor.pointerUp();
  assert.deepEqual([hexAt(art.layers.A, 0, 7), hexAt(art.layers.A, 7, 7)], ['#6c5ce7', '#6c5ce7']);

  const char = blankChar(), c = open(char);
  assert.deepEqual([c.editor.getState().mirror, c.editor.getState().cur, c.editor.getState().side], [true, 'D', false]);
  c.editor.pointerDown(3, 10); c.editor.pointerUp();
  assert.deepEqual([hexAt(char.layers.D, 3, 10), hexAt(char.layers.D, 28, 10)], ['#6c5ce7', '#6c5ce7'], 'the front is drawn on both halves');
  assert.equal(count(char.layers.U), 0, 'only the pose being drawn');
  // the two switches are remembered apart: turning the character's off leaves the picture's as it was
  c.editor.toggleMirror();
  assert.equal(c.editor.getState().mirror, false);
  c.editor.open(blankArt());
  assert.equal(c.editor.getState().mirror, false);
});

test('side poses: with the link on, what is drawn on one side appears flipped on the other; off, they are drawn apart', () => {
  const char = blankChar(), { editor } = open(char);
  editor.setPose('L');
  assert.deepEqual([editor.getState().cur, editor.getState().side, editor.getState().link], ['L', true, true]);
  editor.pointerDown(3, 10);
  assert.equal(hexAt(char.layers.R, 28, 10), '#6c5ce7', 'already while dragging');
  assert.equal(hexAt(char.layers.L, 28, 10), '', 'a side pose is not drawn symmetrically');
  editor.pointerUp();
  same(char.layers.R, mirrorOfficePixels(char.layers.L));
  // undo restores both sides as they were, without flipping one over the other again
  editor.setPose('R');
  editor.toggleLink();
  assert.equal(editor.getState().link, false);
  assert.match(editor.getState().message, /따로/);
  editor.pointerDown(0, 0); editor.pointerUp();
  assert.equal(hexAt(char.layers.R, 0, 0), '#6c5ce7');
  assert.equal(hexAt(char.layers.L, 31, 0), '', 'the other side is left alone');
  editor.toggleLink();
  assert.match(editor.getState().message, /반대쪽/);
  editor.undo();
  assert.equal(hexAt(char.layers.R, 0, 0), '');
  assert.equal(hexAt(char.layers.L, 3, 10), '#6c5ce7');
  assert.equal(hexAt(char.layers.R, 28, 10), '#6c5ce7');
  // an unknown pose is not opened
  editor.setPose('X');
  assert.equal(editor.getState().cur, 'R');
  // front and back are never linked
  editor.setPose('U');
  editor.pointerDown(5, 5); editor.pointerUp();
  assert.equal(count(char.layers.D), 0);
});

test('filling and picking a colour: a fill is one saved step, a pick takes the colour under the mouse and goes back to the pencil', () => {
  const doc = blankArt(4, 4), { editor, changes, used } = open(doc), board = doc.layers.A;
  fillOfficeRect(board, '#ff0000', 0, 0, 2, 4);
  editor.setTool('fill');
  assert.equal(editor.pointerDown(3, 3), false, 'nothing to drag');
  assert.deepEqual(changes, [true]);
  assert.equal(count(board), 16);
  assert.equal(hexAt(board, 0, 0), '#ff0000');
  // filling with the colour that is already there changes nothing and leaves no undo step
  editor.pointerDown(3, 3);
  assert.deepEqual(changes, [true]);
  editor.undo();
  assert.equal(count(board), 8);
  assert.equal(editor.getState().canUndo, false);
  // pick: a drawn dot gives its colour (and the pencil); an empty dot gives the eraser
  editor.setTool('pick');
  editor.pointerDown(0, 0);
  assert.deepEqual([editor.getState().color, editor.getState().tool], ['#ff0000', 'pen']);
  editor.setTool('pick');
  editor.pointerDown(3, 3);
  assert.equal(editor.getState().tool, 'erase');
  // colours outside the base palette are reported when they are drawn with — not when merely chosen, and not by the eraser
  assert.deepEqual(used, []);
  editor.pointerDown(3, 0); editor.pointerUp();
  assert.deepEqual(used, []);
  editor.setColor('#ff0000');
  assert.equal(editor.getState().tool, 'pen', 'choosing a colour puts the eraser down');
  editor.pointerDown(3, 0); editor.pointerUp();
  assert.deepEqual(used, ['#ff0000']);
  editor.setColor('#6c5ce7');
  editor.pointerDown(3, 1); editor.pointerUp();
  assert.deepEqual(used, ['#ff0000'], 'a base colour is not');
});

test('the colour board: a chosen colour sets the board, the board sets the colour, and grey keeps the hue strip where it was', () => {
  const { editor } = open(blankArt());
  editor.setColor('#0000ff');
  assert.deepEqual(editor.getState().hsv, [240, 1, 1]);
  editor.setColor('#808080');
  assert.equal(editor.getState().hsv[0], 240);
  assert.equal(editor.getState().hsv[1], 0);
  editor.setHsv(120, 1, 1);
  assert.equal(editor.getState().color, '#00ff00');
  editor.setHsv(999, 5, -3);
  assert.deepEqual(editor.getState().hsv.slice(1), [1, 0], 'clamped to the board');
  assert.equal(editor.getState().color, '#000000');
  editor.setColor('red');
  editor.setColor('#FF0000');
  assert.equal(editor.getState().color, '#000000', 'only #rrggbb in lower case');
});

test('copy and paste between poses, flip, and clear — each one undo step', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTE), front = { ...art.D, data: new Uint8ClampedArray(art.D.data) };
  const doc: OfficePixelDoc = { kind: 'char', layers: art, cur: 'D' }, { editor } = open(doc);
  assert.equal(editor.getState().canPaste, false);
  editor.paste();
  assert.match(editor.getState().message, /복사/);
  assert.equal(editor.getState().canUndo, false, 'nothing was pasted');
  editor.copy();
  assert.equal(editor.getState().canPaste, true);
  editor.setPose('U');
  editor.paste();
  same(art.U, front);
  editor.undo();
  assert.notDeepEqual(Array.from(art.U.data), Array.from(front.data));
  // flip the right-hand pose with the link on: the left follows as the flipped picture
  editor.setPose('R');
  const right = { ...art.R, data: new Uint8ClampedArray(art.R.data) };
  editor.flip();
  same(art.R, mirrorOfficePixels(right));
  same(art.L, right);
  editor.undo();
  same(art.R, right);
  editor.setPose('D');
  editor.clear();
  assert.equal(count(art.D), 0);
  assert.match(editor.getState().message, /비웠/);
  editor.undo();
  same(art.D, front);
  // what was copied goes along to another picture of another size: bottom-centre
  const big = blankArt(64, 64);
  editor.open(big);
  assert.equal(editor.getState().canPaste, true);
  assert.equal(editor.getState().canUndo, false, 'a newly opened picture has no history');
  editor.paste();
  assert.equal(count(big.layers.A), count(front));
  assert.equal(hexAt(big.layers.A, 16 + 16, 16 + 18), hexAt(front, 16, 18));
});

test('the select tool: drag a rectangle, drag it away; the piece floats until it is let go, so it carries nothing along', () => {
  const doc = blankArt(8, 8), { editor, changes } = open(doc), board = doc.layers.A;
  fillOfficeRect(board, '#ff0000', 0, 0, 2, 2);
  fillOfficeRect(board, '#0000ff', 4, 0, 4, 8);
  editor.setTool('select');
  assert.equal(editor.pointerDown(0, 0), true);
  assert.equal(editor.getState().selection, null, 'a press alone selects nothing');
  editor.pointerMove(2, 2);
  assert.deepEqual(editor.getState().selection, { x: 0, y: 0, w: 3, h: 3 });
  editor.pointerMove(40, 40);
  assert.deepEqual(editor.getState().selection, { x: 0, y: 0, w: 8, h: 8 }, 'clipped to the board');
  editor.pointerMove(1, 1);
  editor.pointerUp();
  assert.deepEqual(editor.getState().selection, { x: 0, y: 0, w: 2, h: 2 });
  assert.deepEqual(changes, [], 'selecting changes no dots');
  assert.equal(editor.getState().canUndo, false);
  // drag from inside: the block goes over the blue
  editor.pointerDown(1, 1);
  editor.pointerMove(1, 1);
  assert.equal(editor.getState().canUndo, false, 'not moved yet');
  editor.pointerMove(6, 4);
  assert.deepEqual(editor.getState().selection, { x: 5, y: 3, w: 2, h: 2 });
  assert.deepEqual([hexAt(board, 0, 0), hexAt(board, 5, 3), hexAt(board, 6, 4)], ['', '#ff0000', '#ff0000']);
  editor.pointerUp();
  assert.deepEqual(changes, [false, true]);
  // and back out again: the blue it sat on is whole, because the piece never merged with it
  editor.pointerDown(5, 3);
  editor.pointerMove(1, 3);
  editor.pointerUp();
  assert.deepEqual(editor.getState().selection, { x: 1, y: 3, w: 2, h: 2 });
  assert.deepEqual([hexAt(board, 5, 3), hexAt(board, 6, 4), hexAt(board, 1, 3), hexAt(board, 2, 4)], ['#0000ff', '#0000ff', '#ff0000', '#ff0000']);
  assert.equal(count(board), 32 + 4);
  // each drag is one undo step; undoing lets the selection go
  editor.undo();
  assert.equal(editor.getState().selection, null);
  assert.equal(hexAt(board, 5, 3), '#ff0000');
  editor.undo();
  assert.equal(hexAt(board, 0, 0), '#ff0000');
  assert.equal(hexAt(board, 5, 3), '#0000ff');
  // a press outside the selection lets it go; a press on nothing selects nothing
  editor.pointerDown(0, 0); editor.pointerMove(1, 1); editor.pointerUp();
  editor.pointerDown(7, 7); editor.pointerUp();
  assert.equal(editor.getState().selection, null);
  // the piece cannot be dragged wholly off the board
  editor.pointerDown(0, 0); editor.pointerMove(1, 1); editor.pointerUp();
  editor.pointerDown(0, 0); editor.pointerMove(-50, -50); editor.pointerUp();
  assert.deepEqual(editor.getState().selection, { x: -1, y: -1, w: 2, h: 2 });
  assert.equal(hexAt(board, 0, 0), '#ff0000', 'one dot of it still shows');
  editor.pointerDown(0, 0); editor.pointerMove(3, 3); editor.pointerUp();
  assert.deepEqual([hexAt(board, 2, 2), hexAt(board, 3, 3)], ['#ff0000', '#ff0000'], 'and it comes back whole');
  // switching to another tool lets the selection go
  editor.setTool('pen');
  assert.equal(editor.getState().selection, null);
});

test('the selection by keys: arrows move a dot at a time, Delete clears it, Ctrl+C/X/V copy, cut and paste a floating piece, Esc lets go', () => {
  const doc = blankArt(8, 8), { editor } = open(doc), board = doc.layers.A;
  fillOfficeRect(board, '#ff0000', 2, 2, 2, 2);
  // with nothing selected the arrows, Delete and Esc are not the editor's
  for (const code of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Delete', 'Backspace', 'Escape']) assert.equal(editor.key({ code }), false, code);
  assert.equal(editor.key({ code: 'KeyX', ctrlKey: true }), false, 'nothing to cut');
  editor.setTool('select');
  editor.pointerDown(2, 2); editor.pointerMove(3, 3); editor.pointerUp();
  assert.equal(editor.key({ code: 'ArrowRight' }), true);
  assert.equal(editor.key({ code: 'ArrowDown' }), true);
  assert.deepEqual(editor.getState().selection, { x: 3, y: 3, w: 2, h: 2 });
  assert.deepEqual([hexAt(board, 2, 2), hexAt(board, 4, 4)], ['', '#ff0000']);
  assert.equal(editor.key({ code: 'ArrowLeft' }), true);
  assert.equal(editor.key({ code: 'ArrowUp' }), true);
  assert.equal(hexAt(board, 2, 2), '#ff0000');
  // copy, then paste: a second block, floating where the first was copied, ready to be moved
  assert.equal(editor.key({ code: 'KeyC', ctrlKey: true }), true);
  assert.equal(editor.key({ code: 'ArrowRight' }), true);
  assert.equal(editor.key({ code: 'ArrowRight' }), true);
  assert.equal(editor.key({ code: 'ArrowRight' }), true);
  assert.equal(editor.key({ code: 'KeyV', ctrlKey: true }), true);
  assert.deepEqual(editor.getState().selection, { x: 2, y: 2, w: 2, h: 2 });
  assert.equal(count(board), 8);
  assert.equal(editor.key({ code: 'ArrowDown' }), true);
  assert.equal(editor.key({ code: 'ArrowDown' }), true);
  assert.equal(editor.key({ code: 'ArrowDown' }), true);
  assert.deepEqual([hexAt(board, 2, 2), hexAt(board, 2, 5), hexAt(board, 5, 2)], ['', '#ff0000', '#ff0000']);
  // cut takes the selected piece out; Delete does too, without copying
  assert.equal(editor.key({ code: 'KeyX', ctrlKey: true }), true);
  assert.equal(count(board), 4);
  assert.equal(editor.getState().selection, null);
  assert.equal(editor.key({ code: 'KeyV', metaKey: true }), true);
  assert.equal(count(board), 8);
  assert.equal(editor.key({ code: 'Delete' }), true);
  assert.equal(count(board), 4);
  // Ctrl+A selects the whole board; flipping a selection flips the piece in its place
  assert.equal(editor.key({ code: 'KeyA', ctrlKey: true }), true);
  assert.deepEqual(editor.getState().selection, { x: 0, y: 0, w: 8, h: 8 });
  editor.flip();
  assert.deepEqual([hexAt(board, 5, 2), hexAt(board, 2, 2)], ['', '#ff0000']);
  assert.equal(editor.key({ code: 'Escape' }), true);
  assert.equal(editor.getState().selection, null);
  assert.equal(editor.key({ code: 'Escape' }), false);
  // undo and redo by keys; Alt chords and other Ctrl chords are left to the app
  const drawn = count(board);
  assert.equal(editor.key({ code: 'KeyZ', ctrlKey: true }), true);
  assert.notEqual(hexAt(board, 5, 2), '');
  assert.equal(editor.key({ code: 'KeyY', ctrlKey: true }), true);
  assert.equal(editor.key({ code: 'KeyZ', ctrlKey: true }), true);
  assert.equal(editor.key({ code: 'KeyZ', ctrlKey: true, shiftKey: true }), true);
  assert.equal(count(board), drawn);
  for (const event of [{ code: 'KeyZ', ctrlKey: true, altKey: true }, { code: 'KeyR', ctrlKey: true }, { code: 'KeyS', ctrlKey: true }, { code: 'KeyC', ctrlKey: true, shiftKey: true }, { code: 'KeyW' }, { code: 'KeyF' }]) {
    assert.equal(editor.key(event), false, JSON.stringify(event));
  }
});

test('changing pose or opening another picture lets a floating piece go, and the history holds fifty steps', () => {
  const char = blankChar(), { editor } = open(char);
  fillOfficeRect(char.layers.D, '#ff0000', 0, 0, 2, 2);
  editor.setTool('select');
  editor.pointerDown(0, 0); editor.pointerMove(1, 1); editor.pointerUp();
  editor.key({ code: 'ArrowRight' });
  editor.setPose('U');
  assert.equal(editor.getState().selection, null);
  assert.equal(hexAt(char.layers.D, 1, 0), '#ff0000', 'it stays where it was put');
  assert.equal(count(char.layers.U), 0);
  editor.setTool('pen');
  for (let i = 0; i < OFFICE_PIXEL_UNDO_LIMIT + 10; i++) { editor.pointerDown(i % 32, 20); editor.pointerUp(); }
  let steps = 0;
  while (editor.getState().canUndo) { editor.undo(); steps++; }
  assert.equal(steps, OFFICE_PIXEL_UNDO_LIMIT);
  editor.close();
  assert.equal(editor.getState().open, false);
  assert.equal(editor.layer(), null);
});

test('back to the default character: every pose is replaced in one step that undo takes back, and a drag cut short by closing is saved', () => {
  const char = blankChar(), { editor, changes } = open(char);
  editor.pointerDown(3, 3); editor.pointerUp();
  const drawn = { ...char.layers.D, data: new Uint8ClampedArray(char.layers.D.data) };
  const base = officeArtFromPalette(OFFICE_DEFAULT_PALETTE);
  editor.setTool('select');
  editor.pointerDown(0, 0); editor.pointerMove(5, 5); editor.pointerUp();
  editor.replaceAll(base, '기본 캐릭터로 바꿨어요.');
  for (const pose of ['D', 'U', 'L', 'R'] as const) same(char.layers[pose], base[pose]);
  assert.notEqual(char.layers.D, base.D, 'copied in, not swapped: the boards stay the store\'s own');
  assert.deepEqual([editor.getState().selection, editor.getState().message, changes.at(-1)], [null, '기본 캐릭터로 바꿨어요.', true]);
  editor.undo();
  same(char.layers.D, drawn);
  assert.equal(count(char.layers.U), 0);
  // a layer of another name or size is left alone
  editor.replaceAll({ D: createOfficePixels(8, 8), X: base.U }, '');
  same(char.layers.D, drawn);
  // closing in the middle of a stroke: what was drawn so far is saved
  editor.setTool('pen');
  const before = changes.length;
  editor.pointerDown(9, 9);
  editor.close();
  assert.deepEqual(changes.slice(before), [false, true]);
  assert.equal(hexAt(char.layers.D, 9, 9), '#6c5ce7');
  editor.replaceAll(base, '');
  same(char.layers.D, { ...drawn, data: char.layers.D.data }, 'closed: nothing is replaced');
});

test('a drag cut short — by Esc, a tool key, another pose, select-all, another press or another picture — keeps and saves what was drawn', () => {
  const doc = blankArt(), { editor, changes } = open(doc), board = doc.layers.A;
  const cutShort = (what: string, during: () => void, saves = 1) => {
    const before = changes.length;
    during();
    const after = changes.slice(before);
    assert.equal(after.filter(Boolean).length, saves, `${what}: saved`);
    const at = changes.length, dots = count(board);
    editor.pointerMove(7, 7);
    editor.pointerUp();
    assert.deepEqual([changes.length, count(board)], [at, dots], `${what}: the rest of the drag is not drawn, and nothing more is saved`);
  };
  // Esc in the middle of a pencil stroke
  cutShort('Esc', () => { editor.pointerDown(1, 1); editor.pointerMove(3, 1); assert.equal(editor.key({ code: 'Escape' }), true); });
  assert.equal(count(board), 3);
  editor.undo();
  assert.equal(count(board), 0, 'one undo step, as if the mouse had been let go');
  editor.redo();
  // a tool key in the middle of a stroke: the stroke ends there (it does not go on with the other tool)
  cutShort('tool', () => { editor.pointerDown(1, 3); editor.pointerMove(2, 3); editor.setTool('erase'); });
  assert.deepEqual([count(board), editor.getState().tool], [5, 'erase']);
  editor.setTool('pen');
  // select-all in the middle of a stroke
  cutShort('select all', () => { editor.pointerDown(1, 5); editor.key({ code: 'KeyA', ctrlKey: true }); });
  assert.deepEqual(editor.getState().selection, { x: 0, y: 0, w: 8, h: 8 });
  editor.key({ code: 'Escape' });
  // Esc while a chosen piece is being dragged: it stays where it was dragged to
  editor.setTool('select');
  editor.pointerDown(0, 0); editor.pointerMove(3, 1); editor.pointerUp();
  const dots = count(board);
  cutShort('Esc while moving', () => { editor.pointerDown(1, 1); editor.pointerMove(1, 2); assert.equal(editor.key({ code: 'Escape' }), true); });
  assert.deepEqual([editor.getState().selection, count(board), hexAt(board, 1, 2), hexAt(board, 1, 1)], [null, dots, '#6c5ce7', '']);
  // a press that arrives while a drag is still open (the letting go was missed): the first stroke is saved, then the new one starts
  editor.setTool('pen');
  const before = changes.length;
  editor.pointerDown(6, 0);
  editor.pointerDown(6, 2);
  assert.deepEqual(changes.slice(before), [false, true, false]);
  editor.pointerUp();
  assert.deepEqual(changes.slice(before), [false, true, false, true]);

  // my character: going to another pose in the middle of a stroke saves it; so does opening another picture
  const char = blankChar(), mine = open(char);
  mine.editor.pointerDown(4, 4);
  mine.editor.setPose('U');
  assert.deepEqual([mine.changes, hexAt(char.layers.D, 4, 4), mine.editor.getState().cur], [[false, true], '#6c5ce7', 'U']);
  mine.editor.pointerMove(9, 9);
  assert.equal(count(char.layers.U), 0, 'the drag does not go on into the other pose');
  mine.editor.pointerDown(5, 5);
  const other = blankArt();
  mine.editor.open(other);
  assert.deepEqual(mine.changes, [false, true, false, true]);
  assert.equal(hexAt(char.layers.U, 5, 5), '#6c5ce7');
  mine.editor.pointerMove(6, 6);
  assert.equal(count(other.layers.A), 0);
});

// ─── 3-8b: how a whole direction of my character could end up empty ───
// Hansol's saved character had an empty front (the back untouched, both sides redrawn). Looked for a way the editor empties a
// direction that was not asked for. Found one: 'clear' took the whole pose even with a rectangle selected (copy and flip keep to
// the rectangle). The rest hold: drawing on one direction, changing direction, and saving leave the other directions alone.

test('clear with a rectangle selected clears that rectangle only — it used to wipe the whole pose', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTE), front = { ...art.D, data: new Uint8ClampedArray(art.D.data) };
  const doc: OfficePixelDoc = { kind: 'char', layers: art, cur: 'D' }, { editor, changes } = open(doc);
  const whole = count(art.D);
  // select the head (the top rows) and press 'clear'
  editor.setTool('select');
  editor.pointerDown(0, 0); editor.pointerMove(31, 11); editor.pointerUp();
  assert.deepEqual(editor.getState().selection, { x: 0, y: 0, w: 32, h: 12 });
  let head = 0;
  for (let y = 0; y < 12; y++) for (let x = 0; x < 32; x++) if (hexAt(art.D, x, y)) head++;
  assert.ok(head > 0 && head < whole, `${head} of ${whole} dots are in the rectangle`);
  editor.clear();
  assert.equal(count(art.D), whole - head, 'only what was inside the rectangle is gone (before the fix: 0 left)');
  for (let y = 12; y < 48; y++) for (let x = 0; x < 32; x++) assert.equal(hexAt(art.D, x, y), hexAt(front, x, y));
  assert.match(editor.getState().message, /고른 부분/);
  assert.equal(changes[changes.length - 1], true, 'saved');
  // one step back brings the head back
  editor.undo();
  same(art.D, front);
  // with nothing selected it clears the pose, as before — that pose only
  editor.key({ code: 'Escape' });
  assert.equal(editor.getState().selection, null);
  const others = (['U', 'L', 'R'] as const).map((pose) => Array.from(art[pose].data));
  editor.clear();
  assert.equal(count(art.D), 0);
  assert.deepEqual((['U', 'L', 'R'] as const).map((pose) => Array.from(art[pose].data)), others, 'the other directions are untouched');
  editor.undo();
  same(art.D, front);
});

test('drawing on one direction, changing direction and saving never empties another direction', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTE), before = { D: count(art.D), U: count(art.U), L: count(art.L), R: count(art.R) };
  const doc: OfficePixelDoc = { kind: 'char', layers: art, cur: 'D' }, { editor } = open(doc);
  const now = () => ({ D: count(art.D), U: count(art.U), L: count(art.L), R: count(art.R) });
  // walk through the directions and back, drawing a stroke on each (the sides are linked: one stroke shows on both)
  for (const pose of ['D', 'U', 'L', 'R', 'D', 'R', 'U'] as const) {
    editor.setPose(pose);
    assert.deepEqual(now(), before, `arriving at ${pose} changes nothing`);
    editor.pointerDown(15, 20); editor.pointerMove(16, 20); editor.pointerUp();
    assert.deepEqual(now(), before, `a stroke over the body on ${pose} adds or removes no dots anywhere`);
  }
  // select all, copy, paste on another direction, undo: nothing is left empty
  editor.setPose('L');
  editor.key({ code: 'KeyA', ctrlKey: true });
  editor.copy();
  editor.setPose('D');
  assert.ok(count(art.L) > 0 && count(art.R) > 0 && count(art.U) > 0);
  editor.paste();
  assert.ok(count(art.D) > 0, 'the front is the side picture now, not empty');
  editor.undo();
  assert.deepEqual(now(), before);
  // the ways a direction does become empty are the ones that say so: clear, or select-all and Delete — on that direction only
  editor.key({ code: 'KeyA', ctrlKey: true });
  editor.key({ code: 'Delete' });
  assert.deepEqual(now(), { ...before, D: 0 });
});
