import test from 'node:test';
import assert from 'node:assert/strict';
import { createOfficePixels, fillOfficeRect, mirrorOfficePixels, officeHexToRgb, officeShade, outlineOfficePixels } from '../src/features/office/domain/officePixels.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import {
  OFFICE_DEFAULT_PALETTE, OFFICE_FRAME_KEYS, OFFICE_SPRITE_H, OFFICE_SPRITE_W, buildOfficeFrames, deriveOfficeWalkFrame, officeArtFromPalette, officePalette,
} from '../src/features/office/domain/officeSprite.ts';

const at = (px: OfficePixels, x: number, y: number) => { const i = (y * px.w + x) * 4; return [px.data[i], px.data[i + 1], px.data[i + 2], px.data[i + 3]]; };
const hexAt = (px: OfficePixels, x: number, y: number) => { const [r, g, b, a] = at(px, x, y); return a ? '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('') : ''; };
const colours = (px: OfficePixels) => { const set = new Set<string>(); for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) set.add(hexAt(px, x, y)); return set; };
const rows = (px: OfficePixels, y0: number, y1: number) => Array.from(px.data.subarray(y0 * px.w * 4, y1 * px.w * 4));
const LEGS = 38; // 48 * 19 / 24: the first row of the legs

test('the pixel helpers: colours, shading, fills clipped to the picture, mirroring and the outline', () => {
  assert.deepEqual(officeHexToRgb('#6c5ce7'), [0x6c, 0x5c, 0xe7]);
  assert.equal(officeShade('#808080', 0), '#808080');
  assert.equal(officeShade('#000000', 1), '#ffffff');
  assert.equal(officeShade('#ffffff', -1), '#000000');
  const px = createOfficePixels(4, 3);
  fillOfficeRect(px, '#ff0000', 2, 1, 9, 9);
  fillOfficeRect(px, '#00ff00', -5, -5, 6, 6);
  assert.deepEqual([hexAt(px, 0, 0), hexAt(px, 1, 0), hexAt(px, 2, 0), hexAt(px, 2, 1), hexAt(px, 3, 2), hexAt(px, 1, 2)], ['#00ff00', '', '', '#ff0000', '#ff0000', '']);
  const mirrored = mirrorOfficePixels(px);
  assert.deepEqual([hexAt(mirrored, 3, 0), hexAt(mirrored, 1, 1), hexAt(mirrored, 0, 2)], ['#00ff00', '#ff0000', '#ff0000']);
  const dot = createOfficePixels(5, 5);
  fillOfficeRect(dot, '#ffffff', 2, 2, 1, 1);
  outlineOfficePixels(dot, '#1d1b26');
  assert.deepEqual([hexAt(dot, 2, 2), hexAt(dot, 1, 2), hexAt(dot, 3, 2), hexAt(dot, 2, 1), hexAt(dot, 2, 3), hexAt(dot, 1, 1)], ['#ffffff', '#1d1b26', '#1d1b26', '#1d1b26', '#1d1b26', '']);
});

test('four standing pictures, 32 by 48, drawn from four colours; the left one is the right one mirrored', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTE);
  for (const dir of ['D', 'U', 'L', 'R'] as const) assert.deepEqual([art[dir].w, art[dir].h], [OFFICE_SPRITE_W, OFFICE_SPRITE_H]);
  assert.deepEqual(Array.from(art.L.data), Array.from(mirrorOfficePixels(art.R).data));
  const front = colours(art.D);
  for (const hex of ['#2f2a35', '#6c5ce7', '#3a3d52', '#f1c9a5', '#1d1b26']) assert.equal(front.has(hex), true, hex);
  assert.equal(colours(art.U).has('#1d1b26'), true, 'the outline');
  // the back shows hair where the front shows a face
  assert.equal(hexAt(art.U, 16, 18), '#2f2a35');
  assert.equal(hexAt(art.D, 16, 18), '#f1c9a5');
  // every pixel is fully there or fully absent: nothing half-transparent for the dot look
  for (let i = 3; i < art.D.data.length; i += 4) assert.ok(art.D.data[i] === 0 || art.D.data[i] === 255);
  const other = officeArtFromPalette(officePalette('#e9e2d0', '#00b894', '#2d3041', '#f1c9a5'));
  assert.equal(colours(other.D).has('#00b894'), true);
  assert.equal(colours(other.D).has('#6c5ce7'), false);
});

test('walking pictures are computed from the standing one: frame 0 is a copy, and only the legs change', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTE);
  for (const dir of ['D', 'U', 'L', 'R'] as const) {
    const stand = deriveOfficeWalkFrame(art[dir], dir, 0), one = deriveOfficeWalkFrame(art[dir], dir, 1), two = deriveOfficeWalkFrame(art[dir], dir, 2);
    assert.deepEqual(Array.from(stand.data), Array.from(art[dir].data));
    assert.notEqual(stand.data, art[dir].data, 'a copy, not the same buffer');
    for (const frame of [one, two]) {
      assert.deepEqual([frame.w, frame.h], [32, 48]);
      assert.deepEqual(rows(frame, 0, LEGS), rows(art[dir], 0, LEGS), `${dir}: head and body untouched`);
      assert.notDeepEqual(rows(frame, LEGS, 48), rows(art[dir], LEGS, 48), `${dir}: legs moved`);
    }
  }
});

test('front and back: one leg lifts by a dot of the 16-wide drawing (two pixels), left on frame 1 and right on frame 2', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTE);
  for (const dir of ['D', 'U'] as const) {
    const src = art[dir], one = deriveOfficeWalkFrame(src, dir, 1), two = deriveOfficeWalkFrame(src, dir, 2);
    assert.notDeepEqual(Array.from(one.data), Array.from(two.data));
    for (let y = LEGS; y < 48; y++) for (let x = 0; x < 32; x++) {
      const lifted = y + 2 < 48 ? at(src, x, y + 2) : [0, 0, 0, 0];
      assert.deepEqual(at(one, x, y), x < 16 ? lifted : at(src, x, y), `frame 1 at ${x},${y}`);
      assert.deepEqual(at(two, x, y), x < 16 ? at(src, x, y) : lifted, `frame 2 at ${x},${y}`);
    }
  }
});

test('sideways: the feet spread apart with a gap between them, the same on both frames', () => {
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTE);
  for (const dir of ['L', 'R'] as const) {
    const src = art[dir], one = deriveOfficeWalkFrame(src, dir, 1), two = deriveOfficeWalkFrame(src, dir, 2);
    assert.deepEqual(Array.from(one.data), Array.from(two.data));
    // from the knee (row 40) down, each half moves two pixels outwards
    for (let y = 40; y < 48; y++) for (let x = 0; x < 32; x++) {
      const gap = y >= 42 && x >= 14 && x < 18;
      const from = x < 16 ? x + 2 : x - 2;
      assert.deepEqual(at(one, x, y), gap ? [0, 0, 0, 0] : at(src, from, y), `${dir} at ${x},${y}`);
    }
    assert.deepEqual(rows(one, LEGS, 40), rows(src, LEGS, 40), 'above the knee the legs stay');
  }
});

test('a finer drawing moves by proportionally more, and twelve pictures come out of four', () => {
  const big = createOfficePixels(64, 96);
  fillOfficeRect(big, '#3a3d52', 20, 76, 24, 20);
  const lifted = deriveOfficeWalkFrame(big, 'D', 1);
  assert.equal(hexAt(lifted, 20, 91), '#3a3d52');
  assert.equal(hexAt(lifted, 20, 92), '', 'four pixels cleared under the lifted leg');
  assert.equal(hexAt(lifted, 40, 95), '#3a3d52', 'the other leg stays down');
  const frames = buildOfficeFrames(officeArtFromPalette(OFFICE_DEFAULT_PALETTE));
  assert.deepEqual(Object.keys(frames).sort(), [...OFFICE_FRAME_KEYS].sort());
  assert.equal(OFFICE_FRAME_KEYS.length, 12);
  for (const key of OFFICE_FRAME_KEYS) assert.deepEqual([frames[key].w, frames[key].h, frames[key].data.length], [32, 48, 32 * 48 * 4]);
});

// ─── 3-8b: an empty direction is drawn as the default character's ───
// Hansol's saved character has an empty front (the back is the default, the two sides were redrawn): facing the screen, only the
// shadow was left. The saved picture is not touched — the stage draws the default character's picture for that direction.

test('an empty direction is shown as the default character\'s; the picture itself is left as it is', async () => {
  const { officeArtShown, officeDefaultArt, officeEmptyPoses, officePoseEmpty } = await import('../src/features/office/domain/officeSprite.ts');
  const base = officeDefaultArt();
  assert.equal(base, officeDefaultArt(), 'made once');
  assert.deepEqual(Array.from(base.D.data), Array.from(officeArtFromPalette(OFFICE_DEFAULT_PALETTE).D.data));
  // every direction drawn: the very same object comes back (nothing to rebuild, not a dot different)
  const drawn = officeArtFromPalette(officePalette({ hair: '#aa3322', top: '#226688' }));
  assert.deepEqual(officeEmptyPoses(drawn), []);
  assert.equal(officeArtShown(drawn), drawn);
  // Hansol's: the front cleared, the back the default, the sides redrawn
  const mine = { D: createOfficePixels(OFFICE_SPRITE_W, OFFICE_SPRITE_H), U: drawn.U, L: drawn.L, R: drawn.R };
  assert.equal(officePoseEmpty(mine.D), true);
  assert.deepEqual(officeEmptyPoses(mine), ['D']);
  const shown = officeArtShown(mine);
  assert.notEqual(shown, mine);
  assert.equal(shown.D, base.D, 'the default character\'s front');
  assert.deepEqual([shown.U, shown.L, shown.R], [mine.U, mine.L, mine.R], 'the drawn directions are the ones drawn');
  assert.equal(mine.D.data.every((value) => value === 0), true, 'what was saved stays empty');
  // walking and sitting come from the same four pictures: the front's three frames are the default character's
  const frames = buildOfficeFrames(shown), baseFrames = buildOfficeFrames(base), emptyFrames = buildOfficeFrames(mine);
  for (const key of ['D0', 'D1', 'D2'] as const) {
    assert.deepEqual(Array.from(frames[key].data), Array.from(baseFrames[key].data), key);
    assert.equal(emptyFrames[key].data.some((value) => value !== 0), false, `${key} was nothing but air`);
  }
  assert.deepEqual(Array.from(frames.L1.data), Array.from(buildOfficeFrames(drawn).L1.data));
  // dots too faint for the stage to draw (it draws alpha of a half and over) count as empty; one solid dot does not
  const faint = createOfficePixels(OFFICE_SPRITE_W, OFFICE_SPRITE_H);
  faint.data.set([200, 10, 10, 100], 4 * 40);
  assert.equal(officePoseEmpty(faint), true);
  faint.data.set([200, 10, 10, 128], 4 * 41);
  assert.equal(officePoseEmpty(faint), false);
  // all four empty: the whole default character
  const none = { D: mine.D, U: mine.D, L: mine.D, R: mine.D };
  assert.deepEqual(officeEmptyPoses(none), ['D', 'U', 'L', 'R']);
  assert.deepEqual(officeArtShown(none), base);
});

// ─── Round 4, A6: people who have not drawn a character yet ───

test('whoever has not drawn a character wears one of eight sets of colours, chosen by the account id and the same on every PC', async () => {
  const { OFFICE_DEFAULT_PALETTES, officeDefaultPaletteFor } = await import('../src/features/office/domain/officeSprite.ts');
  const { OFFICE_FLOOR_SWATCHES } = await import('../src/features/office/domain/officeDeco.ts');
  assert.equal(OFFICE_DEFAULT_PALETTES.length, 8);
  assert.equal(OFFICE_DEFAULT_PALETTES[0], OFFICE_DEFAULT_PALETTE, 'the first is the default there has always been');
  assert.deepEqual(OFFICE_DEFAULT_PALETTE, officePalette('#2f2a35', '#6c5ce7', '#3a3d52', '#f1c9a5'));
  // the sum of the id's character codes, the remainder by eight
  for (const [id, at] of [['', 0], ['1', 1], ['8', 0], ['a', 1], ['ab', (97 + 98) % 8], ['fcc4b438-2696-4e88-a03f-d6f34e73e08f', [...'fcc4b438-2696-4e88-a03f-d6f34e73e08f'].reduce((sum, one) => sum + one.charCodeAt(0), 0) % 8]] as const) {
    assert.equal(officeDefaultPaletteFor(id), OFFICE_DEFAULT_PALETTES[at], id);
  }
  // only hair and clothes differ; the tops are far from each other and from every floor there is to choose
  const rgb = (hex: string) => [1, 3, 5].map((from) => parseInt(hex.slice(from, from + 2), 16)), far = (a: string, b: string) => Math.hypot(...rgb(a).map((value, n) => value - rgb(b)[n]));
  OFFICE_DEFAULT_PALETTES.forEach((one, n) => {
    assert.deepEqual([one.skin, one.blush], [OFFICE_DEFAULT_PALETTE.skin, OFFICE_DEFAULT_PALETTE.blush]);
    for (const other of OFFICE_DEFAULT_PALETTES.slice(n + 1)) assert.ok(far(one.shirt, other.shirt) > 70, `${one.shirt} and ${other.shirt}`);
    for (const floor of ['#a3a3a3', ...OFFICE_FLOOR_SWATCHES]) assert.ok(far(one.shirt, floor) > 50, `${one.shirt} on ${floor}`);
  });
});
