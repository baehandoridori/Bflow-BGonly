import test from 'node:test';
import assert from 'node:assert/strict';
import { createOfficePixels, fillOfficeRect, mirrorOfficePixels } from '../src/features/office/domain/officePixels.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import {
  OFFICE_CLEAR, cloneOfficePixels, officeClearRect, officeCopyRect, officeDab, officeDabLine, officeFlipInPlace, officeFlood, officeGetPixel,
  officeHexToRgba, officeHsvToRgb, officeMoveRect, officePasteWhole, officePixelsBlank, officeRectBetween, officeRgbToHex, officeRgbToHsv,
  officeSetPixel, officeStamp,
} from '../src/features/office/domain/officePixelEdit.ts';

// The drawing operations of the dot editor, on plain pixel boards: nothing here knows a canvas.

const RED = officeHexToRgba('#ff0000'), BLUE = officeHexToRgba('#0000ff'), GREEN = officeHexToRgba('#00ff00');
const hexAt = (px: OfficePixels, x: number, y: number) => { const c = officeGetPixel(px, x, y); return c && c[3] ? officeRgbToHex(c[0], c[1], c[2]) : ''; };
/** The picture as rows of letters: r, g, b for the three test colours, '.' for an empty dot. */
const rows = (px: OfficePixels) => Array.from({ length: px.h }, (_, y) => Array.from({ length: px.w }, (_, x) => ({ '#ff0000': 'r', '#00ff00': 'g', '#0000ff': 'b', '': '.' } as Record<string, string>)[hexAt(px, x, y)] ?? '?').join(''));
const count = (px: OfficePixels) => { let n = 0; for (let i = 3; i < px.data.length; i += 4) if (px.data[i]) n++; return n; };

test('colours: hex to a dot and back, and the colour board\'s hue, saturation and brightness', () => {
  assert.deepEqual(officeHexToRgba('#6c5ce7'), [0x6c, 0x5c, 0xe7, 255]);
  assert.deepEqual(officeHexToRgba('nonsense'), [0, 0, 0, 255]);
  assert.equal(officeRgbToHex(0x6c, 0x5c, 0xe7), '#6c5ce7');
  assert.equal(officeRgbToHex(0, 9, 255), '#0009ff');
  assert.deepEqual(officeRgbToHsv(255, 0, 0), [0, 1, 1]);
  assert.deepEqual(officeRgbToHsv(0, 0, 255), [240, 1, 1]);
  assert.deepEqual(officeRgbToHsv(0, 0, 0), [0, 0, 0]);
  assert.deepEqual(officeRgbToHsv(128, 128, 128).slice(0, 2), [0, 0], 'grey has no hue of its own');
  assert.deepEqual(officeHsvToRgb(0, 1, 1), [255, 0, 0]);
  assert.deepEqual(officeHsvToRgb(120, 1, 1), [0, 255, 0]);
  assert.deepEqual(officeHsvToRgb(240, 1, 0.5), [0, 0, 128]);
  // every base colour survives the trip through the board and back
  for (const hex of ['#1d1b26', '#6c5ce7', '#f1c9a5', '#2aa198', '#ffffff', '#e0675a']) {
    const [r, g, b] = officeHexToRgba(hex), [h, s, v] = officeRgbToHsv(r, g, b), back = officeHsvToRgb(h, s, v);
    assert.equal(officeRgbToHex(back[0], back[1], back[2]), hex);
  }
});

test('the brush: three widths, clipped at the edge, the eraser clears, and the mirror paints the other half too', () => {
  const thin = createOfficePixels(8, 4);
  officeDab(thin, 2, 1, 1, RED);
  assert.deepEqual(rows(thin), ['........', '..r.....', '........', '........']);
  const mid = createOfficePixels(8, 4);
  officeDab(mid, 2, 1, 2, RED);
  assert.deepEqual(rows(mid), ['........', '..rr....', '..rr....', '........'], 'two wide: the pressed dot and one right and below');
  const wide = createOfficePixels(8, 4);
  officeDab(wide, 2, 1, 3, RED);
  assert.deepEqual(rows(wide), ['.rrr....', '.rrr....', '.rrr....', '........'], 'three wide: centred on the pressed dot');
  const edge = createOfficePixels(8, 4);
  officeDab(edge, 0, 0, 3, RED);
  officeDab(edge, 7, 3, 3, BLUE);
  assert.deepEqual(rows(edge), ['rr......', 'rr......', '......bb', '......bb'], 'outside the board is dropped');
  officeDab(edge, 0, 0, 1, OFFICE_CLEAR);
  assert.equal(hexAt(edge, 0, 0), '');
  assert.deepEqual(Array.from(officeGetPixel(edge, 0, 0)!), [0, 0, 0, 0], 'erased to nothing, not to a faint colour');
  const both = createOfficePixels(8, 4);
  officeDab(both, 1, 1, 2, GREEN, true);
  assert.deepEqual(rows(both), ['........', '.gg..gg.', '.gg..gg.', '........']);
  assert.deepEqual(Array.from(mirrorOfficePixels(both).data), Array.from(both.data), 'a mirrored stroke is its own mirror image');
});

test('a stroke between two pointer positions leaves no gaps, however fast the mouse moved', () => {
  const px = createOfficePixels(10, 6);
  officeDab(px, 0, 0, 1, RED);
  officeDabLine(px, 0, 0, 9, 3, 1, RED);
  for (let x = 0; x < 10; x++) assert.ok(Array.from({ length: 6 }, (_, y) => hexAt(px, x, y)).some(Boolean), `column ${x} has a dot`);
  assert.equal(hexAt(px, 9, 3), '#ff0000');
  const down = createOfficePixels(4, 8);
  officeDabLine(down, 1, 0, 1, 7, 1, BLUE);
  assert.deepEqual(rows(down).slice(1), Array(7).fill('.b..'), 'the first dot was the caller\'s; the rest are drawn');
  const still = createOfficePixels(4, 4);
  officeDabLine(still, 2, 2, 2, 2, 1, RED);
  assert.equal(count(still), 1);
});

test('filling: the joined area of one colour, stopped by other colours and by the edge; diagonals do not join', () => {
  const px = createOfficePixels(6, 5);
  fillOfficeRect(px, '#ff0000', 2, 0, 1, 5);                      // a red wall down the middle
  assert.equal(officeFlood(px, 0, 0, BLUE), true);
  assert.deepEqual(rows(px), ['bbr...', 'bbr...', 'bbr...', 'bbr...', 'bbr...'], 'the empty left side only');
  assert.equal(officeFlood(px, 2, 2, GREEN), true);
  assert.deepEqual(rows(px)[0], 'bbg...', 'the wall itself is one area');
  assert.equal(officeFlood(px, 2, 2, GREEN), false, 'already that colour: nothing changes');
  assert.equal(officeFlood(px, 9, 9, GREEN), false, 'outside the board');
  const diag = createOfficePixels(3, 3);
  officeSetPixel(diag, 0, 0, RED); officeSetPixel(diag, 1, 1, RED); officeSetPixel(diag, 2, 2, RED);
  officeFlood(diag, 1, 1, BLUE);
  assert.deepEqual(rows(diag), ['r..', '.b.', '..r']);
  // the largest board the editor opens (a 2x2 cell picture) fills without running out of stack
  const big = createOfficePixels(64, 64);
  assert.equal(officeFlood(big, 31, 31, RED), true);
  assert.equal(count(big), 64 * 64);
  // an erasing fill empties an area
  assert.equal(officeFlood(big, 0, 0, OFFICE_CLEAR), true);
  assert.equal(officePixelsBlank(big), true);
});

test('a rectangle between two corners is clipped to the board, whichever way it was dragged', () => {
  assert.deepEqual(officeRectBetween(1, 1, 3, 2, 8, 8), { x: 1, y: 1, w: 3, h: 2 });
  assert.deepEqual(officeRectBetween(3, 2, 1, 1, 8, 8), { x: 1, y: 1, w: 3, h: 2 });
  assert.deepEqual(officeRectBetween(-4, -4, 2, 20, 8, 8), { x: 0, y: 0, w: 3, h: 8 });
  assert.deepEqual(officeRectBetween(5, 5, 5, 5, 8, 8), { x: 5, y: 5, w: 1, h: 1 });
  assert.equal(officeRectBetween(9, 0, 12, 3, 8, 8), null);
});

test('moving a selected rectangle: its dots go, the place it left is empty, and its empty dots do not erase what is underneath', () => {
  const px = createOfficePixels(8, 4);
  fillOfficeRect(px, '#ff0000', 0, 0, 2, 2);          // a 2x2 red block
  officeSetPixel(px, 1, 1, OFFICE_CLEAR);             // with one hole
  fillOfficeRect(px, '#0000ff', 4, 0, 4, 4);          // blue on the right
  const moved = officeMoveRect(px, { x: 0, y: 0, w: 2, h: 2 }, 4, 1);
  assert.deepEqual(moved, { x: 4, y: 1, w: 2, h: 2 });
  assert.deepEqual(rows(px), ['....bbbb', '....rrbb', '....rbbb', '....bbbb'], 'the hole shows the blue under it');
  // moved partly off the board: what falls outside is gone, the rest lands
  const off = createOfficePixels(4, 4);
  fillOfficeRect(off, '#00ff00', 0, 0, 2, 2);
  officeMoveRect(off, { x: 0, y: 0, w: 2, h: 2 }, 3, 3);
  assert.deepEqual(rows(off), ['....', '....', '....', '...g']);
  // the pieces it is made of
  const src = createOfficePixels(4, 4);
  fillOfficeRect(src, '#ff0000', 1, 1, 2, 2);
  const piece = officeCopyRect(src, { x: 0, y: 1, w: 3, h: 2 });
  assert.deepEqual([piece.w, piece.h, rows(piece)], [3, 2, ['.rr', '.rr']]);
  assert.equal(count(src), 4, 'copying leaves the picture alone');
  assert.deepEqual(rows(officeCopyRect(src, { x: 3, y: 3, w: 3, h: 3 })), ['...', '...', '...'], 'beyond the board is empty');
  officeClearRect(src, { x: 1, y: 1, w: 1, h: 9 });
  assert.deepEqual(rows(src), ['....', '..r.', '..r.', '....']);
  officeStamp(src, piece, -1, 0);
  assert.deepEqual(rows(src), ['rr..', 'rrr.', '..r.', '....']);
});

test('flipping left to right, in place; twice is where it started', () => {
  const px = createOfficePixels(5, 2);
  officeSetPixel(px, 0, 0, RED); officeSetPixel(px, 1, 0, GREEN); officeSetPixel(px, 4, 1, BLUE);
  const before = cloneOfficePixels(px);
  officeFlipInPlace(px);
  assert.deepEqual(rows(px), ['...gr', 'b....']);
  assert.deepEqual(Array.from(px.data), Array.from(mirrorOfficePixels(before).data), 'the same as the mirrored copy');
  officeFlipInPlace(px);
  assert.deepEqual(Array.from(px.data), Array.from(before.data));
  assert.notEqual(cloneOfficePixels(px).data, px.data, 'a clone has its own dots');
});

test('pasting a whole picture: the same size replaces, another size lands bottom-centre and is cut to fit', () => {
  const src = createOfficePixels(4, 4);
  fillOfficeRect(src, '#ff0000', 0, 0, 4, 1);
  const same = createOfficePixels(4, 4);
  fillOfficeRect(same, '#0000ff', 0, 0, 4, 4);
  officePasteWhole(same, src);
  assert.deepEqual(rows(same), ['rrrr', '....', '....', '....'], 'empty dots replace too: it is the whole picture');
  const larger = createOfficePixels(8, 6);
  fillOfficeRect(larger, '#0000ff', 0, 0, 8, 6);
  officePasteWhole(larger, src);
  assert.deepEqual(rows(larger), ['........', '........', '..rrrr..', '........', '........', '........']);
  const smaller = createOfficePixels(2, 2);
  officePasteWhole(smaller, src);
  assert.deepEqual(rows(smaller), ['..', '..'], 'only the bottom-centre of the source fits');
  assert.equal(officePixelsBlank(smaller), true);
  assert.equal(officePixelsBlank(larger), false);
});
