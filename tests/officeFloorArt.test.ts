import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { officeArtShape } from '../src/shared/officeArt.ts';
import {
  DEFAULT_OFFICE_LAYOUT, OFFICE_FLOOR_PATTERN_KINDS, OFFICE_TEXEL, isOfficeFloorArtId, parseOfficeFloorPattern, parseOfficeLayout, parseOfficeSavedLayout,
} from '../src/shared/officeLayout.ts';
import type { OfficeFloorPattern, OfficeFloorPatternKind, OfficeFloorPatternSize, OfficeRoom } from '../src/shared/officeLayout.ts';
import {
  OFFICE_FLOOR_PATTERNS, OFFICE_FLOOR_PATTERN_ORDER, OFFICE_FLOOR_SIZE_NAMES, officeFloorLook, officeFloorLookKey, officeFloorPatternOf, officeFloorSecond,
  officeFloorSecondOf, officeFloorShown, officeFloorSwatch, officeRoomsSameShape,
} from '../src/features/office/domain/officeFloorArt.ts';
import { createOfficePixels, fillOfficeRect, officeHexToRgb, officeShade } from '../src/features/office/domain/officePixels.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import { OFFICE_FLOOR_TILE_CELLS, officeFloorPixels } from '../src/features/office/domain/officeRoomArt.ts';

// The floor's pattern is a picture and nothing else: a room's base colour and its optional `pattern` make one tile that is laid
// edge to edge. These tests pin the three promises the module makes — a room with no pattern is painted dot for dot as it always
// was, every tile meets itself without a seam, and the same input always gives the same picture — and the rule that keeps old
// files and old versions safe: `pattern` is optional, read strictly, and dropped alone when it is off.

const FLOORS = ['#8a6f5a', '#c9a27a', '#4b5d7a', '#e9e4d8', '#23252f'];
const SIZES: readonly OfficeFloorPatternSize[] = [1, 2, 3];
const DRAWN: readonly OfficeFloorPatternKind[] = ['wood', 'check', 'tile', 'mosaic', 'herringbone', 'carpet', 'deck', 'paver'];
const room = (floor: string, pattern?: OfficeFloorPattern): Pick<OfficeRoom, 'floor' | 'pattern'> => (pattern ? { floor, pattern } : { floor });
const at = (px: OfficePixels, x: number, y: number) => {
  const i = ((((y % px.h) + px.h) % px.h) * px.w + (((x % px.w) + px.w) % px.w)) * 4;
  return (px.data[i] << 16) | (px.data[i + 1] << 8) | px.data[i + 2];
};
const rgb = (hex: string) => parseInt(hex.slice(1), 16);

/**
 * The picture as a torus (its right edge meets its left, its bottom its top — which is how it is laid): the sizes of the
 * connected patches of dots that are not the given colour. A tile cut wrongly at an edge shows up as patches of odd sizes.
 */
function patches(px: OfficePixels, wall: number): number[] {
  const seen = new Uint8Array(px.w * px.h), sizes: number[] = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || at(px, start % px.w, Math.floor(start / px.w)) === wall) continue;
    let size = 0;
    const queue = [start];
    seen[start] = 1;
    while (queue.length) {
      const k = queue.pop()!, x = k % px.w, y = Math.floor(k / px.w);
      size += 1;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const wx = (nx + px.w) % px.w, wy = (ny + px.h) % px.h, n = wy * px.w + wx;
        if (!seen[n] && at(px, wx, wy) !== wall) { seen[n] = 1; queue.push(n); }
      }
    }
    sizes.push(size);
  }
  return sizes.sort((a, b) => a - b);
}

test('a room with no pattern is painted exactly as before: the same planks, the same two cells a tile, the same place on the floor', () => {
  for (const floor of FLOORS) {
    const look = officeFloorLook(room(floor)), old = officeFloorPixels(floor);
    assert.deepEqual([look.pixels.w, look.pixels.h], [old.w, old.h], floor);
    assert.deepEqual(Array.from(look.pixels.data), Array.from(old.data), `${floor}: dot for dot`);
    assert.deepEqual([look.cellsX, look.cellsZ, look.anchorZ], [OFFICE_FLOOR_TILE_CELLS, OFFICE_FLOOR_TILE_CELLS, 1], 'laid as it was: two cells a tile, from z = 1');
    // "wood, nothing tuned" said out loud is the same picture — and the parser never keeps it (see below)
    assert.deepEqual(Array.from(officeFloorLook(room(floor, { kind: 'wood' })).pixels.data), Array.from(old.data));
    assert.equal(officeFloorLookKey(room(floor)), floor, 'the name the scene knows the picture by is the colour alone');
  }
  assert.deepEqual(officeFloorPatternOf({}), { kind: 'wood' });
});

test('the list of patterns: ten kinds in the panel\'s order (the two outdoor ones before the drawn one), each with a name; the table and the shared list go together', () => {
  assert.deepEqual([...OFFICE_FLOOR_PATTERN_KINDS], ['wood', 'plain', 'check', 'tile', 'mosaic', 'herringbone', 'carpet', 'deck', 'paver', 'art']);
  assert.deepEqual(OFFICE_FLOOR_PATTERN_ORDER, OFFICE_FLOOR_PATTERN_KINDS);
  assert.deepEqual(Object.keys(OFFICE_FLOOR_PATTERNS).sort(), [...OFFICE_FLOOR_PATTERN_KINDS].sort());
  assert.deepEqual(OFFICE_FLOOR_PATTERN_KINDS.map((kind) => OFFICE_FLOOR_PATTERNS[kind].name), ['나무 널', '민무늬', '체크', '큰 타일', '작은 타일', '헤링본', '카펫', '데크 널', '바깥 타일', '직접 그린 것']);
  for (const kind of OFFICE_FLOOR_PATTERN_KINDS) assert.equal(OFFICE_FLOOR_PATTERNS[kind].kind, kind);
  // what can be tuned: a second colour and a size for everything that has lines or spots; nothing for the plain floor or a drawn tile
  assert.deepEqual(OFFICE_FLOOR_PATTERN_KINDS.filter((kind) => !OFFICE_FLOOR_PATTERNS[kind].second), ['plain', 'art']);
  assert.deepEqual(OFFICE_FLOOR_PATTERN_KINDS.filter((kind) => !OFFICE_FLOOR_PATTERNS[kind].sized), ['plain', 'art']);
  assert.deepEqual(OFFICE_FLOOR_SIZE_NAMES, { 1: '작게', 2: '보통', 3: '크게' });
});

test('every pattern at every size: whole cells, no holes, the same picture every time, and a different one for a different colour', () => {
  for (const kind of DRAWN) for (const size of SIZES) for (const floor of FLOORS) {
    const pattern: OfficeFloorPattern = size === 2 ? { kind } : { kind, size }, name = `${kind} ${size} ${floor}`;
    const look = officeFloorLook(room(floor, pattern));
    assert.ok(Number.isInteger(look.cellsX) && Number.isInteger(look.cellsZ) && look.cellsX >= 1 && look.cellsX <= 4, `${name}: ${look.cellsX} cells`);
    assert.deepEqual([look.pixels.w, look.pixels.h], [look.cellsX * OFFICE_TEXEL, look.cellsZ * OFFICE_TEXEL], `${name}: 32 dots to a cell`);
    for (let i = 3; i < look.pixels.data.length; i += 4) assert.equal(look.pixels.data[i], 255, `${name}: a hole in the floor`);
    assert.deepEqual(Array.from(officeFloorLook(room(floor, { ...pattern })).pixels.data), Array.from(look.pixels.data), `${name}: the same again`);
    assert.notDeepEqual(Array.from(officeFloorLook(room('#6f8a5a', pattern)).pixels.data), Array.from(look.pixels.data), `${name}: follows the room's colour`);
    assert.equal(at(look.pixels, 3, 3) === rgb(floor) || kind !== 'check', true, `${name}: the first square of a check is the base colour`);
  }
  // the plain floor is one colour (a tile of a single cell, however small the picture)
  const plain = officeFloorLook(room('#4b5d7a', { kind: 'plain' }));
  assert.deepEqual([plain.cellsX, plain.cellsZ], [1, 1]);
  for (let y = 0; y < plain.pixels.h; y++) for (let x = 0; x < plain.pixels.w; x++) assert.equal(at(plain.pixels, x, y), rgb('#4b5d7a'));
  // three sizes are three pictures
  for (const kind of DRAWN) {
    const sizes = SIZES.map((size) => officeFloorLook(room('#8a6f5a', { kind, size })).pixels);
    assert.notDeepEqual([sizes[0].w, Array.from(sizes[0].data)], [sizes[1].w, Array.from(sizes[1].data)], kind);
    assert.notDeepEqual([sizes[1].w, Array.from(sizes[1].data)], [sizes[2].w, Array.from(sizes[2].data)], kind);
  }
});

test('laid edge to edge the tiles meet without a seam: every plank, tile and square is whole across the edges of the picture', () => {
  const second = '#ff00ff', wall = rgb(second);
  for (const size of SIZES) {
    const look = (kind: OfficeFloorPatternKind) => officeFloorLook(room('#8a6f5a', { kind, second, size })).pixels;
    // planks: eight to a picture, all the same size — the one that runs off the right edge comes back on the left
    const wood = patches(look('wood'), wall), u = [8, 16, 32][size - 1];
    assert.deepEqual(wood, new Array(8).fill((2 * u - 1) * (u - 1)), `wood ${size}`);
    // herringbone: eight planks of two squares each — four lying, four standing — stepping down the picture and round its edges
    // (a lying plank and a standing one differ only by the seam they carry: the seam across is thicker — see the next test)
    const herring = patches(look('herringbone'), wall), h = [8, 16, 24][size - 1], line = h >= 16 ? 2 : 1;
    assert.deepEqual(herring, [...new Array(4).fill((2 * h - 1) * (h - line)), ...new Array(4).fill((h - 1) * (2 * h - line))].sort((a, b) => a - b), `herringbone ${size}`);
    // big tiles: one tile to a picture, the grout two dots wide on both sides
    const tile = look('tile'), s = tile.w;
    assert.deepEqual(patches(tile, wall), [(s - 2) * (s - 2)], `tile ${size}`);
    // small tiles: sixteen, all the same
    const mosaic = patches(look('mosaic'), wall), m = [8, 16, 24][size - 1];
    assert.deepEqual(mosaic, new Array(16).fill((m - 1) * (m - (m >= 16 ? 2 : 1))), `mosaic ${size}`);
    // check: the picture is the rule itself, square by square
    const check = look('check'), c = check.w / 2;
    for (let y = 0; y < check.h; y++) for (let x = 0; x < check.w; x++) {
      assert.equal(at(check, x, y), (Math.floor(x / c) + Math.floor(y / c)) % 2 === 0 ? rgb('#8a6f5a') : wall, `check ${size} at ${x},${y}`);
    }
    // carpet: every spot is a whole square of its size, even the ones that fall over an edge
    const carpet = look('carpet'), dot = size, base = rgb('#8a6f5a');
    let spots = 0;
    for (let y = 0; y < carpet.h; y++) for (let x = 0; x < carpet.w; x++) {
      if (at(carpet, x, y) === base) continue;
      spots += 1;
      let whole = false;
      for (let oy = 0; oy < dot && !whole; oy++) for (let ox = 0; ox < dot && !whole; ox++) {
        let all = true;
        for (let yy = 0; yy < dot && all; yy++) for (let xx = 0; xx < dot && all; xx++) all = at(carpet, x - ox + xx, y - oy + yy) !== base;
        whole = all;
      }
      assert.ok(whole, `carpet ${size}: a spot cut off at ${x},${y}`);
    }
    assert.ok(spots > 40 && spots < carpet.w * carpet.h / 4, `carpet ${size}: ${spots} dots of spots`);
  }
});

test('lines that lie across the view are two dots thick in the new patterns, so a tilted camera never drops one whole', () => {
  // the room is seen from above at a slant: down the screen a cell is squashed to as little as 0.64 of its size, and a
  // one-dot line picked by nearest point can vanish along its whole length. Two dots always leave one.
  const second = '#ff00ff', wall = rgb(second);
  for (const [kind, sizes] of [['tile', [1, 2, 3]], ['mosaic', [2, 3]], ['herringbone', [2, 3]]] as Array<[OfficeFloorPatternKind, OfficeFloorPatternSize[]]>) for (const size of sizes) {
    const px = officeFloorLook(room('#8a6f5a', { kind, second, size })).pixels;
    let across = 0;
    for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) {
      // a dot inside a line that runs across: the line's colour on both sides of it
      if (at(px, x, y) !== wall || at(px, x - 1, y) !== wall || at(px, x + 1, y) !== wall || at(px, x - 2, y) !== wall || at(px, x + 2, y) !== wall) continue;
      across += 1;
      assert.ok(at(px, x, y - 1) === wall || at(px, x, y + 1) === wall, `${kind} ${size}: a one-dot line across at ${x},${y}`);
    }
    assert.ok(across > 0, `${kind} ${size} has lines across`);
  }
});

test('the second colour: worked out from the base when none is chosen — darker for seams and grout, the other way for a check', () => {
  assert.equal(officeFloorSecond('wood', '#8a6f5a'), officeShade('#8a6f5a', -0.2));
  assert.equal(officeFloorSecond('herringbone', '#8a6f5a'), officeShade('#8a6f5a', -0.2));
  assert.equal(officeFloorSecond('tile', '#8a6f5a'), officeShade('#8a6f5a', -0.26));
  assert.equal(officeFloorSecond('mosaic', '#8a6f5a'), officeShade('#8a6f5a', -0.26));
  assert.equal(officeFloorSecond('carpet', '#8a6f5a'), officeShade('#8a6f5a', -0.14));
  // a check on a dark floor gets lighter squares, on a light floor darker ones: the two are always told apart
  assert.equal(officeFloorSecond('check', '#23252f'), officeShade('#23252f', 0.26));
  assert.equal(officeFloorSecond('check', '#e9e4d8'), officeShade('#e9e4d8', -0.2));
  for (const floor of ['#000000', '#ffffff', ...FLOORS]) assert.notEqual(officeFloorSecond('check', floor), floor, floor);
  assert.equal(officeFloorSecond('plain', '#8a6f5a'), '#8a6f5a');
  assert.equal(officeFloorSecond('art', '#8a6f5a'), '#8a6f5a');
  // what a room uses: its own second colour if it has one
  assert.equal(officeFloorSecondOf(room('#8a6f5a')), officeShade('#8a6f5a', -0.2));
  assert.equal(officeFloorSecondOf(room('#8a6f5a', { kind: 'tile' })), officeShade('#8a6f5a', -0.26));
  assert.equal(officeFloorSecondOf(room('#8a6f5a', { kind: 'tile', second: '#112233' })), '#112233');
  // and the chosen colour is what is painted
  const has = (px: OfficePixels, hex: string) => { for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) if (at(px, x, y) === rgb(hex)) return true; return false; };
  for (const kind of DRAWN) {
    const chosen = officeFloorLook(room('#8a6f5a', { kind, second: '#112233' })).pixels, usual = officeFloorLook(room('#8a6f5a', { kind })).pixels;
    assert.equal(has(chosen, '#112233'), true, kind);
    assert.equal(has(usual, '#112233'), false, kind);
    assert.equal(has(usual, officeFloorSecond(kind, '#8a6f5a')), true, kind);
  }
});

test('the name the scene knows a floor by changes exactly when its picture can', () => {
  const keys = [
    room('#8a6f5a'), room('#8a6f5b'), room('#8a6f5a', { kind: 'plain' }), room('#8a6f5a', { kind: 'check' }), room('#8a6f5a', { kind: 'check', second: '#112233' }),
    room('#8a6f5a', { kind: 'check', size: 1 }), room('#8a6f5a', { kind: 'check', size: 3 }), room('#8a6f5a', { kind: 'art', art: 'art-f11-1' }), room('#8a6f5a', { kind: 'art', art: 'art-f11-2' }),
  ].map(officeFloorLookKey);
  assert.equal(new Set(keys).size, keys.length, keys.join(' / '));
  assert.equal(officeFloorLookKey(room('#8a6f5a', { kind: 'check', size: 2 })), officeFloorLookKey(room('#8a6f5a', { kind: 'check' })), 'the usual size, written or not');
});

test('a tile I drew: laid by its own size, holes filled with the room\'s colour; without the picture the floor is planks again', () => {
  const art = createOfficePixels(32, 32);
  fillOfficeRect(art, '#e0675a', 0, 0, 16, 16);
  fillOfficeRect(art, '#2aa198', 16, 16, 16, 16);
  const find = (id: string) => (id === 'art-f11-1' ? art : null);
  const look = officeFloorLook(room('#8a6f5a', { kind: 'art', art: 'art-f11-1' }), find);
  assert.deepEqual([look.pixels.w, look.pixels.h, look.cellsX, look.cellsZ, look.anchorZ], [32, 32, 1, 1, 0]);
  assert.deepEqual([at(look.pixels, 2, 2), at(look.pixels, 20, 20), at(look.pixels, 20, 2), at(look.pixels, 2, 20)], [rgb('#e0675a'), rgb('#2aa198'), rgb('#8a6f5a'), rgb('#8a6f5a')]);
  for (let i = 3; i < look.pixels.data.length; i += 4) assert.equal(look.pixels.data[i], 255, 'no hole is left in the floor');
  assert.equal(art.data[(2 * 32 + 20) * 4 + 3], 0, 'the picture itself is not touched');
  // a two-by-one picture covers two cells by one
  const wide = createOfficePixels(64, 32);
  fillOfficeRect(wide, '#111111', 0, 0, 64, 32);
  const laid = officeFloorLook(room('#8a6f5a', { kind: 'art', art: 'art-f21-3' }), () => wide);
  assert.deepEqual([laid.cellsX, laid.cellsZ], [2, 1]);
  // the picture is gone (deleted, or its file could not be read today), or it is not the size a floor picture has: planks, as if no pattern
  const usual = officeFloorLook(room('#8a6f5a'));
  for (const lost of [officeFloorLook(room('#8a6f5a', { kind: 'art', art: 'art-f11-9' }), find), officeFloorLook(room('#8a6f5a', { kind: 'art', art: 'art-f11-1' })),
    officeFloorLook(room('#8a6f5a', { kind: 'art', art: 'art-f11-1' }), () => createOfficePixels(20, 20))]) {
    assert.deepEqual([Array.from(lost.pixels.data), lost.cellsX, lost.cellsZ, lost.anchorZ], [Array.from(usual.pixels.data), usual.cellsX, usual.cellsZ, usual.anchorZ]);
  }
});

test('what the panel names as the room\'s pattern is what the floor shows: planks when the drawn tile is gone, the tile itself when it is only empty', () => {
  const art = createOfficePixels(32, 32);
  fillOfficeRect(art, '#e0675a', 0, 0, 16, 16);
  const blank = createOfficePixels(32, 32);
  const find = (id: string) => (id === 'art-f11-1' ? art : id === 'art-f11-2' ? blank : id === 'art-f11-3' ? createOfficePixels(20, 20) : null);
  const planks = officeFloorLook(room('#8a6f5a')), same = (a: { pixels: OfficePixels }, b: { pixels: OfficePixels }) => Buffer.from(a.pixels.data).equals(Buffer.from(b.pixels.data));
  // no pattern, and a pattern that is not a drawn tile: as saved
  assert.deepEqual(officeFloorShown(room('#8a6f5a'), find), { kind: 'wood' });
  assert.deepEqual(officeFloorShown(room('#8a6f5a', { kind: 'check', size: 3 }), find), { kind: 'check', size: 3 });
  // a drawn tile that is there
  const laid: OfficeFloorPattern = { kind: 'art', art: 'art-f11-1' };
  assert.equal(officeFloorShown(room('#8a6f5a', laid), find), laid);
  // gone, unreadable today, or not the size of a floor picture: the floor is planks, and so the panel says planks
  for (const lost of [room('#8a6f5a', { kind: 'art', art: 'art-f11-9' }), room('#8a6f5a', { kind: 'art', art: 'art-f11-3' })]) {
    assert.deepEqual(officeFloorShown(lost, find), { kind: 'wood' });
    assert.ok(same(officeFloorLook(lost, find), planks));
  }
  assert.deepEqual(officeFloorShown(room('#8a6f5a', laid)), { kind: 'wood' }, 'no pictures at all');
  // every dot rubbed out after it was laid: the empty tile is still what lies on the floor (the room's colour and nothing else) —
  // the panel must not call that planks, and must keep the way back to drawing on it
  const empty: OfficeFloorPattern = { kind: 'art', art: 'art-f11-2' };
  assert.equal(officeFloorShown(room('#8a6f5a', empty), find), empty);
  const flat = officeFloorLook(room('#8a6f5a', empty), find);
  assert.equal(same(flat, planks), false);
  for (let y = 0; y < flat.pixels.h; y++) for (let x = 0; x < flat.pixels.w; x++) assert.equal(at(flat.pixels, x, y), rgb('#8a6f5a'));
  // the panel asks this function (and lists the laid tile even when it is empty, so that it can be mended)
  const section = readFileSync(new URL('../src/features/office/ui/OfficeFloorSection.tsx', import.meta.url), 'utf8');
  assert.match(section, /const pattern = officeFloorShown\(room, lookup\);/);
  assert.match(section, /piece\.id === laid \|\| !officePixelsBlank\(piece\.pixels\)/);
});

test('the swatch in the panel is cut from the very picture the floor is laid with, wrapped round its edges', () => {
  const look = officeFloorLook(room('#8a6f5a', { kind: 'tile' })), sw = officeFloorSwatch(look, 48, 32, look.pixels.w >> 1, look.pixels.h >> 1);
  assert.deepEqual([sw.w, sw.h], [48, 32]);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 48; x++) assert.equal(at(sw, x, y), at(look.pixels, x + 32, y + 32));
  // started from the middle of the tile, the grout crosses the swatch instead of hiding at its edge
  assert.equal(at(sw, 30, 5), rgb(officeFloorSecond('tile', '#8a6f5a')));
  assert.equal(at(sw, 5, 30), rgb(officeFloorSecond('tile', '#8a6f5a')));
  // the floor has no first tile: a piece may start left of and above the picture
  const back = officeFloorSwatch(look, 64, 40, -32, -20);
  for (let y = 0; y < 40; y++) for (let x = 0; x < 64; x++) assert.equal(at(back, x, y), at(look.pixels, x - 32, y - 20));
  // the panel's swatch (64 by 40 dots, the corner of the picture in its middle): at every size, a pattern that has a second
  // colour shows it — a big check is not one flat square, a big tile is not a tile with no grout
  for (const kind of DRAWN) for (const size of SIZES) for (const floor of FLOORS) {
    const picture = officeFloorLook(room(floor, { kind, size })), piece = officeFloorSwatch(picture, 64, 40, -32, -20), second = rgb(officeFloorSecond(kind, floor));
    let seams = 0;
    for (let y = 0; y < 40; y++) for (let x = 0; x < 64; x++) if (at(piece, x, y) === second) seams += 1;
    assert.ok(seams >= 12, `${kind} ${size} on ${floor}: the swatch shows ${seams} dots of the second colour`);
    assert.ok(seams <= 64 * 40 * 0.6, `${kind} ${size} on ${floor}: the swatch is nearly all second colour (${seams})`);
  }
  // three by three of a drawn tile: nine copies side by side
  const art = createOfficePixels(32, 32);
  fillOfficeRect(art, '#e0675a', 0, 0, 4, 4);
  const nine = officeFloorSwatch(officeFloorLook(room('#8a6f5a', { kind: 'art', art: 'art-f11-1' }), () => art), 96, 96);
  for (const [x, y] of [[1, 1], [33, 1], [65, 65], [1, 65]]) assert.equal(at(nine, x, y), rgb('#e0675a'));
  assert.equal(at(nine, 40, 40), rgb('#8a6f5a'));
});

test('same shape, different look: the stage repaints the floor instead of rebuilding the room only when the rectangles and wall colours are the very same', () => {
  const rooms = DEFAULT_OFFICE_LAYOUT.rooms;
  assert.equal(officeRoomsSameShape(rooms, rooms), true);
  assert.equal(officeRoomsSameShape(rooms, rooms.map((item) => ({ ...item, floor: '#112233' }))), true, 'a new floor colour');
  assert.equal(officeRoomsSameShape(rooms, rooms.map((item) => ({ ...item, pattern: { kind: 'check' as const } }))), true, 'a pattern');
  assert.equal(officeRoomsSameShape(rooms, rooms.map((item) => ({ ...item, wall: '#112233' }))), false, 'the walls are drawn in that colour');
  assert.equal(officeRoomsSameShape(rooms, rooms.map((item) => ({ ...item, rects: [...item.rects] }))), false, 'rectangles that may have changed');
  assert.equal(officeRoomsSameShape(rooms, [...rooms, { ...rooms[0], id: 'room-2' }]), false);
  assert.equal(officeRoomsSameShape(rooms, []), false);
});

test('in the file a pattern is optional and read strictly: an odd value drops the pattern alone, never the room', () => {
  const p = parseOfficeFloorPattern;
  // what is kept, in its one stored form: the usual size and a plain "wood" are never written
  assert.deepEqual(p({ kind: 'check' }), { kind: 'check' });
  assert.deepEqual(p({ kind: 'check', second: '#112233', size: 3 }), { kind: 'check', second: '#112233', size: 3 });
  assert.deepEqual(p({ kind: 'tile', size: 2 }), { kind: 'tile' });
  assert.deepEqual(p({ kind: 'wood', size: 1 }), { kind: 'wood', size: 1 });
  assert.deepEqual(p({ kind: 'wood', second: '#112233' }), { kind: 'wood', second: '#112233' });
  assert.equal(p({ kind: 'wood' }), undefined);
  assert.equal(p({ kind: 'wood', size: 2 }), undefined);
  assert.deepEqual(p({ kind: 'art', art: 'art-f11-1' }), { kind: 'art', art: 'art-f11-1' });
  assert.deepEqual(p({ kind: 'plain', art: 'art-f11-1', extra: 1, onload: 'x' }), { kind: 'plain' }, 'unknown keys and a picture a plain floor has no use for');
  // a part that is off is dropped by itself
  assert.deepEqual(p({ kind: 'check', second: 'red', size: 9 }), { kind: 'check' });
  assert.deepEqual(p({ kind: 'check', second: '#ABCDEF' }), { kind: 'check' }, 'upper-case hex is not the stored form');
  assert.deepEqual(p({ kind: 'check', size: '3' }), { kind: 'check' });
  assert.deepEqual(p({ kind: 'check', size: 1.5 }), { kind: 'check' });
  // a pattern that cannot be drawn at all is no pattern
  for (const bad of [null, undefined, 3, 'check', [], {}, { kind: 'lava' }, { kind: 3 }, { kind: 'toString' }, { kind: 'art' }, { kind: 'art', art: 'art-s11-1' }, { kind: 'art', art: 'art-f33-1' },
    { kind: 'art', art: '../x' }, { kind: 'art', art: 7 }]) assert.equal(p(bad), undefined, JSON.stringify(bad));
  // the ids a floor may be tiled with are exactly the ids of pictures laid flat
  for (const id of ['art-f11-1', 'art-f12-7', 'art-f21-30', 'art-f22-999999', 'art-s11-1', 'art-f31-1', 'art-f11-0', 'art-f11-1234567', 'art-f11', 'desk', '']) {
    assert.equal(isOfficeFloorArtId(id), officeArtShape(id)?.kind === 'floor', id);
  }

  // in a whole layout: the room lives, the rest of the file is untouched
  const layout = JSON.parse(JSON.stringify(DEFAULT_OFFICE_LAYOUT));
  layout.rooms[0].pattern = { kind: 'lava', second: '#112233' };
  assert.deepEqual(parseOfficeLayout(layout), DEFAULT_OFFICE_LAYOUT, 'an unknown pattern: the room as it was before patterns');
  layout.rooms[0].pattern = { kind: 'herringbone', second: 'nope', size: 3 };
  const read = parseOfficeLayout(layout)!;
  assert.deepEqual(read.rooms[0], { ...DEFAULT_OFFICE_LAYOUT.rooms[0], pattern: { kind: 'herringbone', size: 3 } });
  assert.deepEqual({ ...read, rooms: DEFAULT_OFFICE_LAYOUT.rooms }, DEFAULT_OFFICE_LAYOUT);
  // written and read again: the same
  assert.deepEqual(parseOfficeLayout(JSON.parse(JSON.stringify(read))), read);
  assert.equal('pattern' in parseOfficeLayout(DEFAULT_OFFICE_LAYOUT)!.rooms[0], false, 'no pattern, no key');
});

/** What an old file must still be: read whole, not a key added, and every floor painted with the old planks. */
function unchanged(text: string, name: string): void {
  const raw = JSON.parse(text), saved = parseOfficeSavedLayout(raw);
  assert.ok(saved, `${name} is read`);
  assert.deepEqual(saved, raw, `${name}: read back exactly as written`);
  assert.equal(JSON.stringify(saved), JSON.stringify(raw), `${name}: and written again letter for letter`);
  for (const item of saved.layout.rooms) {
    assert.equal('pattern' in item, false, `${name} ${item.id}: no pattern appears from nowhere`);
    const look = officeFloorLook(item), old = officeFloorPixels(item.floor);
    assert.deepEqual([look.cellsX, look.cellsZ, look.anchorZ, Array.from(look.pixels.data)], [2, 2, 1, Array.from(old.data)], `${name} ${item.id}: the floor is the picture it always was`);
    assert.equal(officeFloorLookKey(item), item.floor);
  }
}

test('an old file (saved before there were patterns) reads as it always did, and its floors are painted exactly as before', () => {
  unchanged(readFileSync(new URL('./fixtures/office/layout-split-rooms-2026-12.json', import.meta.url), 'utf8'), 'the saved layout with the split floor');
  // one more old file from outside the repository, when its path is given (a real layout from a PC):
  //   OFFICE_OLD_LAYOUT=<path to office-layout.<id>.json> node --test ./tests/officeFloorArt.test.ts
  const extra = process.env.OFFICE_OLD_LAYOUT;
  if (extra) {
    assert.ok(existsSync(extra), `OFFICE_OLD_LAYOUT points at nothing: ${extra}`);
    unchanged(readFileSync(extra, 'utf8'), extra);
  }
});

test('a pattern stays in the room\'s own colours: every dot is the base, the second colour, or a shade a little off the base', () => {
  // nothing bright or foreign creeps in: each dot is within a short step of the base colour, or it is the second colour itself
  for (const kind of DRAWN) for (const floor of FLOORS) {
    const px = officeFloorLook(room(floor, { kind })).pixels, [r, g, b] = officeHexToRgb(floor), [sr, sg, sb] = officeHexToRgb(officeFloorSecond(kind, floor));
    for (let i = 0; i < px.data.length; i += 4) {
      const near = Math.max(Math.abs(px.data[i] - r), Math.abs(px.data[i + 1] - g), Math.abs(px.data[i + 2] - b)) <= 36;
      const second = px.data[i] === sr && px.data[i + 1] === sg && px.data[i + 2] === sb;
      assert.ok(near || second, `${kind} on ${floor}: a dot of ${px.data[i]},${px.data[i + 1]},${px.data[i + 2]}`);
    }
  }
});
