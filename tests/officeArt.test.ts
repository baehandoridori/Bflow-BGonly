import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  OFFICE_ART_TEXEL, OFFICE_AVATAR_H, OFFICE_AVATAR_POSES, OFFICE_AVATAR_W, OFFICE_MAX_ARTS, OFFICE_MAX_MY_COLORS, OFFICE_SAVED_ART,
  OFFICE_SAVED_ART_REFUSAL, isOfficeBase64Of, officeArtFileName, officeArtId, officeArtShape, officeBase64Length, officeBase64ToBytes,
  officeBytesToBase64, officeSavedArtProblem, parseOfficeSavedArt,
} from '../src/shared/officeArt.ts';
import type { OfficeSavedArt } from '../src/shared/officeArt.ts';
import { DEFAULT_OFFICE_LAYOUT, OFFICE_TEXEL, officeLayoutFileName } from '../src/shared/officeLayout.ts';
import type { OfficeProp, OfficeRoom } from '../src/shared/officeLayout.ts';
import {
  OFFICE_ART_LIMIT_NOTE, OFFICE_ART_LOCKED_NOTE, OfficeArtStore, emptyOfficeArtLibrary, officeArtLibraryFromSaved, officeArtLibraryToSaved,
} from '../src/features/office/domain/officeArtStore.ts';
import type { OfficeArtChange, OfficeArtLibrary } from '../src/features/office/domain/officeArtStore.ts';
import { officeHexToRgba, officeSetPixel } from '../src/features/office/domain/officePixelEdit.ts';
import { OfficePixelEditor } from '../src/features/office/domain/officePixelEditor.ts';
import { OFFICE_DEFAULT_PALETTE, officeArtFromPalette } from '../src/features/office/domain/officeSprite.ts';
import { OFFICE_ART_NOTES, loadOfficeArt, officeDecoWithArt, saveOfficeArt } from '../src/features/office/officeArtFile.ts';
import { OFFICE_ART_PREVIEW_KEY, readPreviewOfficeArt, writePreviewOfficeArt } from '../src/mocks/officePreviewStore.ts';

// The pictures this PC keeps (phase 1): my character (four standing poses) and the pictures I drew to place like furniture.
// The rules of the shared module (sizes, ids, the file), the place that holds them while the office is open, the way the
// screen reads and writes them, main's store and its two channels in a temporary folder, and the mirror the preview keeps.

let nonce = 0;
async function load(entry: string) {
  const result = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}#${nonce++}`);
}

const AVATAR_BYTES = OFFICE_AVATAR_W * OFFICE_AVATAR_H * 4;
const blank = (bytes: number) => officeBytesToBase64(new Uint8Array(bytes));
const dotted = (bytes: number, at: number) => { const data = new Uint8Array(bytes); data[at] = 200; data[at + 3] = 255; return officeBytesToBase64(data); };
const avatar = () => ({ D: dotted(AVATAR_BYTES, 0), U: blank(AVATAR_BYTES), L: dotted(AVATAR_BYTES, 8), R: blank(AVATAR_BYTES) });
const file = (patch: Partial<OfficeSavedArt> = {}): OfficeSavedArt => ({ version: 1, avatar: null, arts: [], colors: [], ...patch });
const one = file({ avatar: avatar(), arts: [{ id: 'art-s11-1', data: dotted(32 * 32 * 4, 4) }], colors: ['#123456'] });
const two = file({ arts: [{ id: 'art-f22-1', data: blank(64 * 64 * 4) }, { id: 'art-s12-2', data: dotted(32 * 64 * 4, 0) }] });

test('OA-1: the sizes — a character is four poses of 32 by 48 dots; a drawn picture is one to two cells each way, 32 dots to a cell', () => {
  assert.equal(OFFICE_ART_TEXEL, OFFICE_TEXEL, 'the same dots to a cell as the rest of the office');
  assert.deepEqual([OFFICE_AVATAR_W, OFFICE_AVATAR_H, [...OFFICE_AVATAR_POSES]], [32, 48, ['D', 'U', 'L', 'R']]);
  // the id says the kind and the size, so a placed piece is measured without the picture
  assert.deepEqual(officeArtShape('art-s12-3'), { kind: 'stand', tw: 1, th: 2, w: 32, h: 64, n: 3 });
  assert.deepEqual(officeArtShape('art-f21-10'), { kind: 'floor', tw: 2, th: 1, w: 64, h: 32, n: 10 });
  assert.deepEqual(officeArtShape('art-f22-999999'), { kind: 'floor', tw: 2, th: 2, w: 64, h: 64, n: 999999 });
  for (const id of ['art-s13-1', 'art-s31-1', 'art-s00-1', 'art-x11-1', 'art-s11-0', 'art-s11-01', 'art-s11-1234567', 'art-s11-', 'art-s11', 'art-s11-1 ', ' art-s11-1',
    'ART-S11-1', 'desk', 'toString', '', 3, null, undefined, {}]) {
    assert.equal(officeArtShape(id), null, JSON.stringify(id));
  }
  assert.equal(officeArtId('stand', 1, 2, 3), 'art-s12-3');
  assert.equal(officeArtId('floor', 2, 2, 1), 'art-f22-1');
  for (const [kind, tw, th, n] of [['stand', 3, 1, 1], ['stand', 1, 0, 1], ['floor', 1, 1, 0], ['floor', 1, 1, 1.5], ['wall', 1, 1, 1], ['stand', 1, 1, -1]] as const) {
    assert.equal(officeArtId(kind as never, tw, th, n), null, `${kind} ${tw}x${th} #${n}`);
  }
  // all eight shapes round-trip
  for (const kind of ['stand', 'floor'] as const) for (const tw of [1, 2]) for (const th of [1, 2]) {
    const shape = officeArtShape(officeArtId(kind, tw, th, 7));
    assert.deepEqual([shape?.kind, shape?.tw, shape?.th, shape?.w, shape?.h], [kind, tw, th, tw * 32, th * 32]);
  }
});

test('OA-2: dots are written as base64, and read back only when the length is exactly the picture\'s', () => {
  for (const bytes of [0, 1, 2, 3, 4, 5, 6, 100, 6144]) {
    const data = Uint8Array.from({ length: bytes }, (_, i) => (i * 37 + 11) % 256), text = officeBytesToBase64(data);
    assert.equal(text, Buffer.from(data).toString('base64'), `${bytes} bytes: the standard writing`);
    assert.equal(text.length, officeBase64Length(bytes));
    assert.equal(isOfficeBase64Of(text, bytes), true);
    assert.deepEqual(Array.from(officeBase64ToBytes(text, bytes)!), Array.from(data));
    if (bytes > 3) assert.equal(officeBase64ToBytes(text, bytes - 3), null, 'a picture of another size');
  }
  const good = officeBytesToBase64(new Uint8Array(4));
  assert.equal(good, 'AAAAAA==');
  for (const bad of ['AAAAAA=', 'AAAAAAA=', 'AAAAA===', 'AAAA*A==', 'AAAAAA==\n', ' AAAAAA==', 'AAAA AA=', 3, null, undefined, ['AAAAAA==']]) {
    assert.equal(isOfficeBase64Of(bad, 4), false, JSON.stringify(bad));
    assert.equal(officeBase64ToBytes(bad, 4), null);
  }
  assert.equal(isOfficeBase64Of('AAAA', 3), true);
  assert.equal(isOfficeBase64Of('AAA=', 3), false, 'no padding where none belongs');
  // a long picture is written without running out of stack, and comes back the same
  const big = Uint8Array.from({ length: 64 * 64 * 4 }, (_, i) => i % 251);
  assert.deepEqual(Array.from(officeBase64ToBytes(officeBytesToBase64(big), big.length)!), Array.from(big));
});

test('OA-3: the file — its shape is checked whole, only known fields are kept, and one file per account beside the layout\'s', () => {
  assert.deepEqual(parseOfficeSavedArt(file()), file());
  assert.deepEqual(parseOfficeSavedArt(one), one);
  assert.deepEqual(parseOfficeSavedArt(two), two);
  const kept = parseOfficeSavedArt({ ...one, token: 'x', avatar: { ...avatar(), X: 'y' }, arts: [{ ...one.arts[0], name: 'cat' }] });
  assert.deepEqual(kept, one, 'unknown fields are not carried into the file');
  assert.notEqual(parseOfficeSavedArt(one), one);
  const wrong: unknown[] = [
    null, undefined, 'x', 3, [], {}, { ...file(), version: 2 }, { ...file(), version: '1' },
    { version: 1, arts: [], colors: [] },                                        // no avatar field
    file({ avatar: 'x' as never }), file({ avatar: [] as never }),
    file({ avatar: { ...avatar(), R: undefined } as never }),                    // a pose is missing
    file({ avatar: { ...avatar(), U: blank(AVATAR_BYTES - 4) } }),               // a pose of another size
    file({ avatar: { ...avatar(), U: blank(AVATAR_BYTES).replace('A', '!') } }),
    { ...file(), arts: {} }, { ...file(), arts: null },
    file({ arts: [null as never] }), file({ arts: ['art-s11-1' as never] }),
    file({ arts: [{ id: 'desk', data: blank(32 * 32 * 4) }] }),                  // not a drawn picture's id
    file({ arts: [{ id: 'art-s11-1', data: blank(64 * 32 * 4) }] }),             // dots of another size than the id says
    file({ arts: [{ id: 'art-s11-1', data: 7 as never }] }),
    file({ arts: [one.arts[0], one.arts[0]] }),                                  // the same id twice
    file({ arts: Array.from({ length: OFFICE_MAX_ARTS + 1 }, (_, i) => ({ id: `art-s11-${i + 1}`, data: blank(32 * 32 * 4) })) }),
    { ...file(), colors: null }, file({ colors: ['#12345'] }), file({ colors: ['#ABCDEF'] }), file({ colors: ['red'] }), file({ colors: [3 as never] }),
    file({ colors: ['#111111', '#111111'] }),
    file({ colors: Array.from({ length: OFFICE_MAX_MY_COLORS + 1 }, (_, i) => `#0000${(i + 16).toString(16)}`) }),
  ];
  for (const value of wrong) {
    assert.equal(parseOfficeSavedArt(value), null, JSON.stringify(value)?.slice(0, 80));
    assert.equal(officeSavedArtProblem(value), OFFICE_SAVED_ART_REFUSAL.shape);
  }
  assert.equal(officeSavedArtProblem(one), null);
  // the most the editor can make fits: sixty pictures of two cells by two, a character and twelve colours
  const full = file({
    avatar: avatar(), colors: Array.from({ length: OFFICE_MAX_MY_COLORS }, (_, i) => `#0000${(i + 16).toString(16)}`),
    arts: Array.from({ length: OFFICE_MAX_ARTS }, (_, i) => ({ id: `art-f22-${i + 1}`, data: blank(64 * 64 * 4) })),
  });
  assert.equal(officeSavedArtProblem(full), null);
  assert.ok(JSON.stringify(full).length < OFFICE_SAVED_ART.maxChars, `${JSON.stringify(full).length} characters`);
  assert.ok(JSON.stringify(full).length > 1_000_000, 'which is why it is not in the layout file');
  // the file name follows the layout file's rule
  for (const id of ['1', 'abc_9-z', 'Hansol', '한솔', 'a/b', '..', '', 'x'.repeat(65)]) {
    assert.equal(officeArtFileName(id), officeLayoutFileName(id).replace(/^office-layout\./, 'office-art.'), JSON.stringify(id));
    assert.match(officeArtFileName(id), /^office-art\.[a-z0-9_=-]+\.json$/);
  }
  assert.equal(officeArtFileName('1'), 'office-art.1.json');
});

test('OA-4: the file becomes boards to draw on and back; a default character is not written until it is drawn on', () => {
  assert.deepEqual(emptyOfficeArtLibrary(), { avatar: null, arts: [], colors: [] });
  const library = officeArtLibraryFromSaved(one);
  assert.deepEqual([library.avatar?.D.w, library.avatar?.D.h, library.avatar?.D.data.length], [32, 48, AVATAR_BYTES]);
  assert.deepEqual(Array.from(library.avatar!.D.data.slice(0, 4)), [200, 0, 0, 255]);
  assert.deepEqual(Array.from(library.avatar!.L.data.slice(8, 12)), [200, 0, 0, 255]);
  assert.deepEqual(library.arts.map((piece) => [piece.id, piece.kind, piece.tw, piece.th, piece.pixels.w, piece.pixels.h]), [['art-s11-1', 'stand', 1, 1, 32, 32]]);
  assert.deepEqual(library.colors, ['#123456']);
  assert.deepEqual(officeArtLibraryToSaved(library), one);
  assert.deepEqual(officeArtLibraryToSaved(officeArtLibraryFromSaved(two)), two);
  assert.deepEqual(officeArtLibraryToSaved(emptyOfficeArtLibrary()), file());

  const saved: OfficeArtLibrary[] = [], changes: OfficeArtChange[] = [];
  const store = new OfficeArtStore({ initial: emptyOfficeArtLibrary(), onCommit: (next) => { saved.push(next); } });
  let heard = 0;
  store.subscribe(() => { heard += 1; });
  const off = store.watch((change) => { changes.push(change); });
  const first = store.getState();
  assert.deepEqual([first.custom, first.arts.length, first.colors.length], [false, 0, 0]);
  assert.deepEqual(Array.from(first.avatar.D.data), Array.from(officeArtFromPalette(OFFICE_DEFAULT_PALETTE).D.data), 'the default character');
  assert.equal(store.library().avatar, null);
  // the editor draws on the store's own boards and says so: while dragging nothing is saved, at the end of the stroke once
  const doc = store.avatarDoc();
  assert.deepEqual([doc.kind, doc.cur, Object.keys(doc.layers).sort()], ['char', 'D', ['D', 'L', 'R', 'U']]);
  assert.equal(doc.layers.D, first.avatar.D, 'the same board, not a copy');
  officeSetPixel(doc.layers.D, 0, 0, officeHexToRgba('#ff0000'));
  store.touchAvatar(false);
  assert.deepEqual([saved.length, heard, changes], [0, 1, [{ type: 'avatar' }]]);
  assert.equal(store.getState().custom, true);
  assert.notEqual(store.getState(), first, 'a new value each time, for the panel');
  assert.ok(store.getState().rev > first.rev);
  store.touchAvatar(true);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].avatar, store.getState().avatar);
  assert.deepEqual(Array.from(officeBase64ToBytes(officeArtLibraryToSaved(saved[0]).avatar!.D, AVATAR_BYTES)!.slice(0, 4)), [255, 0, 0, 255]);
  off();
  store.touchAvatar(true);
  assert.equal(changes.length, 2, 'no longer watching');
});

test('OA-5: drawn pictures — made empty in a chosen kind and size, numbered past the last, removed by id, sixty at most; my colours keep twelve', () => {
  const saved: OfficeArtLibrary[] = [], changes: OfficeArtChange[] = [];
  const store = new OfficeArtStore({ initial: officeArtLibraryFromSaved(two), onCommit: (next) => { saved.push(next); } });
  store.watch((change) => { changes.push(change); });
  assert.deepEqual(store.getState().arts.map((piece) => piece.id), ['art-f22-1', 'art-s12-2']);
  const made = store.createArt('stand', 2, 1)!;
  assert.deepEqual([made.id, made.kind, made.tw, made.th, made.pixels.w, made.pixels.h], ['art-s21-3', 'stand', 2, 1, 64, 32]);
  assert.ok(made.pixels.data.every((byte) => byte === 0), 'empty');
  assert.deepEqual(changes, [{ type: 'art', id: 'art-s21-3' }]);
  assert.equal(saved.length, 1);
  assert.equal(store.piece('art-s21-3'), made);
  assert.equal(store.piece('art-s21-9'), null);
  assert.equal(store.createArt('stand', 3, 1), null, 'no such size');
  assert.equal(store.createArt('wall' as never, 1, 1), null);
  assert.equal(saved.length, 1);
  // the editor opens it as one board and draws
  const doc = store.artDoc(made.id)!;
  assert.deepEqual([doc.kind, doc.cur, doc.layers.A], ['art', 'A', made.pixels]);
  assert.equal(store.artDoc('art-s11-77'), null);
  const editor = new OfficePixelEditor({ onChange: (_doc, save) => store.touchArt(made.id, save), onColorUsed: (hex) => store.noteColor(hex) });
  editor.open(doc);
  editor.setColor('#abcdef');
  editor.pointerDown(3, 3); editor.pointerMove(5, 3); editor.pointerUp();
  assert.deepEqual(changes.slice(1), [{ type: 'art', id: made.id }, { type: 'art', id: made.id }, { type: 'art', id: made.id }]);
  assert.deepEqual(store.getState().colors, ['#abcdef'], 'a colour outside the base twenty-four joins my colours');
  const written = officeArtLibraryToSaved(saved.at(-1)!);
  assert.equal(parseOfficeSavedArt(written) !== null, true);
  assert.deepEqual(Array.from(officeBase64ToBytes(written.arts[2].data, 64 * 32 * 4)!.slice((3 * 64 + 4) * 4, (3 * 64 + 4) * 4 + 4)), [0xab, 0xcd, 0xef, 255]);
  store.touchArt('art-s11-77', true);
  assert.equal(changes.length, 4, 'a picture that is not there changes nothing');
  // removing: the watcher is told which, and the number is not handed out again while a later one exists
  assert.equal(store.removeArt('art-s12-2'), true);
  assert.equal(store.removeArt('art-s12-2'), false);
  assert.deepEqual(changes.at(-1), { type: 'removed', id: 'art-s12-2' });
  assert.equal(store.createArt('floor', 1, 1)!.id, 'art-f11-4');
  // my colours: newest first, no repeats, twelve at most, and only real colours
  for (let i = 0; i < 20; i++) store.noteColor(`#0000${(i + 16).toString(16)}`);
  store.noteColor('#000020'); store.noteColor('red'); store.noteColor('#ABCDEF');
  assert.equal(store.getState().colors.length, OFFICE_MAX_MY_COLORS);
  assert.equal(store.getState().colors[0], '#000023');
  assert.equal(store.getState().colors.includes('#abcdef'), false, 'the oldest fell off');
  // sixty at most
  const many = new OfficeArtStore({ initial: emptyOfficeArtLibrary() });
  for (let i = 0; i < OFFICE_MAX_ARTS; i++) assert.ok(many.createArt('floor', 1, 1));
  assert.equal(many.createArt('floor', 1, 1), null);
  assert.match(OFFICE_ART_LIMIT_NOTE, /60개/);
  assert.equal(officeSavedArtProblem(officeArtLibraryToSaved(many.library())), null, 'what the screen holds can always be saved');
  // a day the saved pictures could not be read: nothing new is made (it could be placed, and would not be there tomorrow)
  const locked = new OfficeArtStore({ initial: emptyOfficeArtLibrary(), writable: false });
  assert.deepEqual([store.writable, many.writable, locked.writable], [true, true, false]);
  assert.equal(locked.createArt('stand', 1, 1), null);
  assert.equal(locked.getState().arts.length, 0);
  assert.match(OFFICE_ART_LOCKED_NOTE, /저장할 수 없어/);
  locked.touchAvatar(true);
  assert.equal(locked.getState().custom, true, 'my character can still be tried out; it is just not kept');
});

test('OA-6: the screen reads the pictures as someone else\'s data, never writes over a file it could not read, and fits the layout to them', async () => {
  for (const bridge of [null, undefined, {}, { officeArtGet: async () => null }]) {
    const loaded = await loadOfficeArt(bridge);
    assert.deepEqual([loaded.library, loaded.writable, loaded.known, loaded.note], [emptyOfficeArtLibrary(), false, false, OFFICE_ART_NOTES.unavailable]);
  }
  const bridgeOf = (get: () => Promise<unknown>) => {
    const puts: unknown[] = [];
    return { puts, officeArtGet: get, officeArtPut: async (value: OfficeSavedArt) => { puts.push(value); } };
  };
  const fresh = await loadOfficeArt(bridgeOf(async () => null));
  assert.deepEqual([fresh.library, fresh.writable, fresh.known, fresh.note], [emptyOfficeArtLibrary(), true, true, '']);
  const kept = await loadOfficeArt(bridgeOf(async () => one));
  assert.deepEqual(officeArtLibraryToSaved(kept.library), one);
  for (const answer of [{ ...one, version: 2 }, 'x', 3, { arts: [] }]) {
    const loaded = await loadOfficeArt(bridgeOf(async () => answer));
    assert.deepEqual([loaded.library, loaded.writable, loaded.known], [emptyOfficeArtLibrary(), true, true]);
  }
  const unread = await loadOfficeArt(bridgeOf(async () => { throw new Error('EBUSY'); }));
  assert.deepEqual([unread.library, unread.writable, unread.known, unread.note], [emptyOfficeArtLibrary(), false, false, OFFICE_ART_NOTES.unreadable]);
  const bridge = bridgeOf(async () => null);
  await saveOfficeArt(bridge, kept.library);
  assert.deepEqual(bridge.puts, [one]);
  await assert.rejects(saveOfficeArt({ officeArtGet: async () => null, officeArtPut: async () => { throw new Error('the disk is full'); } }, kept.library), /the disk is full/);
  await assert.rejects(saveOfficeArt(null, kept.library));

  // the layout that was read, fitted to the pictures that were read
  const props: OfficeProp[] = [
    { id: 'a', kind: 'desk', x: 4, z: 4, rot: 0 }, { id: 'b', kind: 'art-s11-1', x: 6, z: 4, rot: 0 },
    { id: 'c', kind: 'art-f22-9', x: 2, z: 2, rot: 1 }, { id: 'd', kind: 'hammock', x: 1, z: 1, rot: 0 },
  ];
  const deco = { deco: { layout: { ...DEFAULT_OFFICE_LAYOUT, props }, mySeat: null }, writable: true, note: '' };
  const fitted = officeDecoWithArt(deco, kept);
  assert.deepEqual(fitted.deco.layout.props.map((prop) => prop.id), ['a', 'b', 'd'], 'a piece of a picture that is gone goes too; an unknown kind is not ours to drop');
  assert.deepEqual([fitted.writable, fitted.note], [true, '']);
  assert.equal(fitted.deco.layout.rooms, DEFAULT_OFFICE_LAYOUT.rooms);
  // nothing to drop: the very same value
  const whole = { ...deco, deco: { ...deco.deco, layout: { ...DEFAULT_OFFICE_LAYOUT, props: props.slice(0, 2) } } };
  assert.equal(officeDecoWithArt(whole, kept), whole);
  // the pictures could not be read: their pieces are hidden for now, and the layout is not saved without them
  const held = officeDecoWithArt(deco, unread);
  assert.deepEqual(held.deco.layout.props.map((prop) => prop.id), ['a', 'd']);
  assert.deepEqual([held.writable, held.note], [false, OFFICE_ART_NOTES.propsHeld]);
  assert.equal(officeDecoWithArt({ ...deco, note: 'x' }, unread).note, 'x', 'an earlier note is kept');
  assert.equal(officeDecoWithArt({ ...whole, deco: { ...whole.deco, layout: DEFAULT_OFFICE_LAYOUT } }, unread).writable, true, 'no drawn pieces placed: the layout is saved as ever');

  // a floor tiled with a picture: the room goes back to planks when the picture is gone, and keeps its tiles while it is there
  const tileId = 'art-f11-7';
  const withTile: OfficeArtLibrary = { ...kept.library, arts: [...kept.library.arts, { id: tileId, kind: 'floor', tw: 1, th: 1, pixels: { w: 32, h: 32, data: new Uint8ClampedArray(32 * 32 * 4) } }] };
  const second: OfficeRoom = { id: 'room-2', name: '방 2', rects: [{ x: 0, z: 11, w: 6, d: 3 }], floor: '#b08b63', wall: '#ece7dc', pattern: { kind: 'check', size: 3 } };
  const tiledRoom: OfficeRoom = { ...DEFAULT_OFFICE_LAYOUT.rooms[0], pattern: { kind: 'art', art: tileId } };
  const tiled = { deco: { layout: { ...DEFAULT_OFFICE_LAYOUT, props: props.slice(0, 1), wallItems: [], rooms: [tiledRoom, second] }, mySeat: null }, writable: true, note: '' };
  assert.equal(officeDecoWithArt(tiled, { library: withTile, known: true }), tiled, 'the picture is there: nothing to mend');
  const untiled = officeDecoWithArt(tiled, kept);
  assert.equal('pattern' in untiled.deco.layout.rooms[0], false, 'no picture, no tiles: planks, as the file would have it');
  assert.deepEqual(untiled.deco.layout.rooms[0], DEFAULT_OFFICE_LAYOUT.rooms[0]);
  assert.equal(untiled.deco.layout.rooms[1], second, 'a pattern that needs no picture is not touched');
  assert.deepEqual([untiled.deco.layout.props.map((prop) => prop.id), untiled.writable, untiled.note], [['a'], true, '']);
  // the pictures could not be read today: the tiles are not drawn (the scene falls back to planks), but the pattern stays in the
  // layout so that it is there again tomorrow — and since nothing was hidden, the layout may still be saved
  const waiting = officeDecoWithArt(tiled, unread);
  assert.equal(waiting, tiled);
  assert.deepEqual(waiting.deco.layout.rooms[0].pattern, { kind: 'art', art: tileId });
  // both at once: a piece of a lost picture and a floor of one
  const lostBoth = { ...tiled, deco: { ...tiled.deco, layout: { ...tiled.deco.layout, props } } };
  const mended = officeDecoWithArt(lostBoth, kept);
  assert.deepEqual([mended.deco.layout.props.map((prop) => prop.id), 'pattern' in mended.deco.layout.rooms[0], mended.writable], [['a', 'b', 'd'], false, true]);
  const heldBoth = officeDecoWithArt(lostBoth, unread);
  assert.deepEqual([heldBoth.deco.layout.props.map((prop) => prop.id), heldBoth.deco.layout.rooms[0].pattern, heldBoth.writable], [['a', 'd'], { kind: 'art', art: tileId }, false]);

  // opening reads both first, and saves pictures only when their read said it may (officeOpening.ts — the view only opens and closes it)
  const opening = readFileSync(new URL('../src/features/office/officeOpening.ts', import.meta.url), 'utf8');
  assert.match(opening, /loadOfficeArt\(bridge\)/);
  assert.match(opening, /officeDecoWithArt\(loaded, artLoaded\)/);
  assert.match(opening, /saveOfficeArt\(bridge, art\.library\(\), as\)/);
  assert.match(opening, /const writable: Record<Part, boolean> = \{ layout: !!mine\?\.writable, art: artLoaded\.writable \};/);
  assert.match(opening, /if \(!writable\[part\]\) \{ tell\(\); return; \}/);
  assert.match(opening, /new OfficeArtStore\(\{ initial: artLoaded\.library, writable: artLoaded\.writable, onCommit: \(\) => commit\('art'\) \}\)/);
  for (const source of [opening, readFileSync(new URL('../src/features/office/OfficeView.tsx', import.meta.url), 'utf8')]) assert.doesNotMatch(source, /localStorage|supabase/i);
});

test('OA-7: main keeps the pictures in their own file per account, through the same store and two channels of their own', async () => {
  const { createOfficeArtFileStore, createOfficeLayoutStore, registerOfficeArtIpc } = await load('electron/officeLayoutStore.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-art-'));
  try {
    const store = createOfficeArtFileStore(folder), fileOf = (userId: string) => join(folder, officeArtFileName(userId));
    assert.equal(await store.get('1'), null);
    assert.deepEqual(readdirSync(folder), []);
    await store.put('1', { ...one, token: 'x' });
    assert.equal(readFileSync(fileOf('1'), 'utf8'), JSON.stringify(one), 'one line, the known fields only');
    assert.deepEqual(await store.get('1'), one);
    await store.put('2', two);
    assert.deepEqual(await store.get('1'), one);
    assert.deepEqual(await store.get('2'), two);
    // the layout of the same account lives beside it and neither reads the other's file
    const layouts = createOfficeLayoutStore(folder);
    assert.equal(await layouts.get('1'), null);
    // (beside each file: the copy main keeps of what it wrote last — tests/officeLayoutStore.test.ts OL-8)
    assert.deepEqual(readdirSync(folder).sort(), ['1', '2'].flatMap((id) => [officeArtFileName(id), `${officeArtFileName(id)}.last`]).sort());
    // refused before anything is written
    await assert.rejects(store.put('1', { ...one, version: 2 }), /모양/);
    await assert.rejects(store.put('1', file({ arts: [{ id: 'art-s11-1', data: 'AAAA' }] })), /모양/);
    assert.deepEqual(await store.get('1'), one);
    // a file of the wrong shape is put aside, and the default character is used
    writeFileSync(fileOf('2'), '{"version":1,"avatar":null,"arts":[{"id":"desk"}],"colors":[]}');
    assert.equal(await store.get('2'), null);
    const names = readdirSync(folder).filter((name) => !name.endsWith('.last')).sort();
    assert.equal(names.length, 2);
    assert.ok(names.some((name) => name.startsWith(`${officeArtFileName('2')}.broken-`)), names.join(' '));
    await store.flush();

    type Handler = (_event: unknown, ...args: unknown[]) => Promise<unknown>;
    const handlers = new Map<string, Handler>(), session = { origin: { userId: '1', epoch: 5 } as { userId: string; epoch: number } | null };
    registerOfficeArtIpc({
      ipc: { handle: (name: string, handler: Handler) => { handlers.set(name, handler); } },
      getSessionOriginOrThrow: () => { if (!session.origin) throw new Error('로그인이 필요합니다'); return session.origin; },
      store,
    });
    assert.deepEqual([...handlers.keys()], ['office-art:get', 'office-art:put']);
    const get = handlers.get('office-art:get')!, put = handlers.get('office-art:put')!;
    assert.deepEqual(await get(undefined, 5), one);
    for (const epoch of [4, '5', undefined]) {
      await assert.rejects(get(undefined, epoch), /세션/);
      await assert.rejects(put(undefined, two, epoch), /세션/);
    }
    await put(undefined, two, 5);
    assert.deepEqual(await get(undefined, 5), two);
    await assert.rejects(put(undefined, { ...two, colors: ['x'] }, 5), /모양/);
    session.origin = { userId: '3', epoch: 6 };
    assert.equal(await get(undefined, 6), null, 'the account is the session\'s');
    session.origin = null;
    await assert.rejects(get(undefined, 6), /로그인/);
    // an answer whose session changed while the file was read is dropped
    let answer: (value: unknown) => void = () => {};
    const slow = new Map<string, Handler>(), moving = { origin: { userId: '1', epoch: 3 } };
    registerOfficeArtIpc({
      ipc: { handle: (name: string, handler: Handler) => { slow.set(name, handler); } }, getSessionOriginOrThrow: () => moving.origin,
      store: { get: () => new Promise((done) => { answer = done; }), put: async () => {}, flush: async () => {} },
    });
    const reading = slow.get('office-art:get')!(undefined, 3);
    moving.origin = { userId: '2', epoch: 4 };
    answer(one);
    await assert.rejects(reading, /사무실 그림 응답/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  // wired into the app: registered beside the layout's, waited for before quitting, and exposed with the page's epoch
  const main = readFileSync(new URL('../electron/main.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(main, /const officeArts = createOfficeArtFileStore\(getDataPath\(\)\);\nregisterOfficeArtIpc\(\{ ipc: ipcMain, getSessionOriginOrThrow, store: officeArts \}\);/);
  // the files are waited for together — one after the other could hold the quit for two seconds each
  assert.match(main, /await Promise\.all\(\[officeLayouts\.flush\(\), officeArts\.flush\(\), officeSyncs\.flush\(\), officeActsFiles\.flush\(\)\]\);/);
  assert.doesNotMatch(main, /await officeLayouts\.flush\(\);|await officeArts\.flush\(\);/);
  const preload = readFileSync(new URL('../electron/preload.ts', import.meta.url), 'utf8');
  assert.match(preload, /officeArtGet: \(\) => ipcRenderer\.invoke\('office-art:get', canonicalSessionEpoch\),/);
  assert.match(preload, /officeArtPut: \(saved: unknown, as\?: string\) => ipcRenderer\.invoke\('office-art:put', saved, canonicalSessionEpoch, as\),/);
  const types = readFileSync(new URL('../src/types/index.ts', import.meta.url), 'utf8');
  assert.match(types, /officeArtGet: \(\) => Promise<import\('\.\.\/shared\/officeArt'\)\.OfficeSavedArt \| null>;/);
  assert.match(types, /officeArtPut: \(saved: import\('\.\.\/shared\/officeArt'\)\.OfficeSavedArt, as\?: string\) => Promise<void>;/);
  // nothing of it leaves this PC
  const source = readFileSync(new URL('../electron/officeLayoutStore.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /supabase|fetch\(|https?:/i);
});

test('OA-8: the preview keeps the pictures as one more value per account, with the same checks', async () => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
  assert.equal(readPreviewOfficeArt(storage, '1'), null);
  assert.equal(values.size, 0);
  writePreviewOfficeArt(storage, '1', { ...one, token: 'x' });
  assert.equal(values.get(`${OFFICE_ART_PREVIEW_KEY}1`), JSON.stringify(one), 'the same line main writes');
  assert.deepEqual(readPreviewOfficeArt(storage, '1'), one);
  assert.equal(readPreviewOfficeArt(storage, '2'), null);
  assert.throws(() => writePreviewOfficeArt(storage, '1', { ...one, version: 2 }), /모양/);
  assert.equal(values.get(`${OFFICE_ART_PREVIEW_KEY}1`), JSON.stringify(one));
  values.set(`${OFFICE_ART_PREVIEW_KEY}1`, '{"version":1,');
  assert.equal(readPreviewOfficeArt(storage, '1'), null);
  assert.deepEqual([...values.keys()], [`${OFFICE_ART_PREVIEW_KEY}1.broken`]);
  // the preview's bridge reads and writes them for the account that is logged in
  const bridge = readFileSync(new URL('../src/mocks/devElectronAPI.ts', import.meta.url), 'utf8');
  assert.match(bridge, /officeArtGet: async \(\) => \{ const \{ actor, assertCurrent \} = requireOfficePreviewSession\(\); const saved = readPreviewOfficeArt\(window\.localStorage, actor\.id\); assertCurrent\(\); return saved; \},/);
  assert.match(bridge, /officeArtPut: async \(saved, as\) => \{ const \{ actor, assertCurrent \} = requireOfficePreviewSession\(as\); assertCurrent\(\); writePreviewOfficeArt\(window\.localStorage, actor\.id, saved\); \},/);
});

test('my fart colour rides in the same file: kept when chosen, absent until then, refused when it is not a colour', () => {
  // the file: no gas field until a colour is chosen; a bad one spoils the file like any other field
  assert.equal('gas' in parseOfficeSavedArt(file())!, false);
  assert.deepEqual(parseOfficeSavedArt(file({ gas: '#f0a6c8' })), file({ gas: '#f0a6c8' }));
  for (const gas of ['#F0A6C8', 'pink', '#f0a6c', '', 7, null]) assert.equal(parseOfficeSavedArt({ ...file(), gas }), null, String(gas));
  assert.equal(officeSavedArtProblem(file({ gas: '#f0a6c8' })), null);
  assert.equal(officeArtLibraryFromSaved(file({ gas: '#86cfe6' })).gas, '#86cfe6');
  assert.equal('gas' in officeArtLibraryFromSaved(file()), false);
  // the store: choosing saves once, choosing the same again does not, and the watcher hears it
  const saved: OfficeArtLibrary[] = [], changes: unknown[] = [];
  const store = new OfficeArtStore({ initial: emptyOfficeArtLibrary(), onCommit: (library) => saved.push(library) });
  store.watch((change) => changes.push(change));
  assert.equal(store.getState().gas, null);
  assert.equal(store.setGasColor('#a29bfe'), true);
  assert.equal(store.setGasColor('#a29bfe'), true);
  assert.equal(store.setGasColor('purple'), false);
  assert.equal(store.setGasColor('#A29BFE'), false);
  assert.deepEqual([store.getState().gas, saved.length, changes], ['#a29bfe', 1, [{ type: 'gas' }]]);
  assert.deepEqual(officeArtLibraryToSaved(saved[0]), file({ gas: '#a29bfe' }));
  // read back the next day, and carried along when something else is saved
  const next = new OfficeArtStore({ initial: officeArtLibraryFromSaved(parseOfficeSavedArt(officeArtLibraryToSaved(saved[0]))!), onCommit: (library) => saved.push(library) });
  assert.equal(next.getState().gas, '#a29bfe');
  next.noteColor('#123456');
  assert.equal(saved.at(-1)!.gas, '#a29bfe');
});

test('pictures that came from another PC: told by kind, only what really changed, and not "saved" back', () => {
  const dot = (kind: 'stand' | 'floor', at: OfficeArtStore) => at.createArt(kind, 1, 1)!;
  const saves: OfficeArtLibrary[] = [], store = new OfficeArtStore({ initial: emptyOfficeArtLibrary(), onCommit: (library) => { saves.push(library); } });
  const stays = dot('stand', store), goes = [dot('floor', store).id, dot('floor', store).id], desk = store.createDeskArt()!;
  store.noteColor('#112233'); store.rememberColor('#112233'); store.setGasColor('#445566');
  const mine = officeArtLibraryToSaved(store.library());
  const other = new OfficeArtStore({ initial: officeArtLibraryFromSaved(mine) });
  other.getState().arts[0].pixels.data.fill(200);
  for (const id of goes) other.removeArt(id);
  // a new picture takes a number that is free again: it is another picture under the same name
  const came = dot('floor', other);
  assert.equal(came.id, goes[0]);
  came.pixels.data.fill(90); other.touchArt(came.id, true);
  other.getState().avatar.D.data.set([255, 0, 0, 255], 0); other.touchAvatar(true);
  const theirs = officeArtLibraryToSaved(other.library());

  const told: OfficeArtChange[] = [], board = store.getState().arts[0].pixels, face = store.getState().avatar.D, count = saves.length;
  let heard = 0;
  store.watch((change) => { told.push(change); }); store.subscribe(() => { heard += 1; });
  store.receive({ avatar: theirs.avatar, arts: theirs.arts });
  assert.deepEqual(told.map((change) => ('id' in change ? [change.type, change.id] : [change.type])).sort(), [['art', came.id], ['art', stays.id], ['avatar'], ['removed', goes[1]]].sort());
  assert.deepEqual([heard, saves.length], [1, count]);
  assert.equal(store.getState().arts[0].pixels, board, 'the board the stage and the editor hold is the same one');
  assert.equal(store.getState().avatar.D, face);
  const now = officeArtLibraryToSaved(store.library());
  assert.deepEqual([now.avatar, now.arts], [theirs.avatar, theirs.arts]);
  assert.deepEqual([now.colors, now.gas, now.deskArts], [mine.colors, mine.gas, mine.deskArts], 'my colours and what was not sent are not touched');

  // the same thing again tells nobody
  told.length = 0; heard = 0;
  store.receive({ avatar: theirs.avatar, arts: theirs.arts, deskArts: mine.deskArts });
  assert.deepEqual([told, heard], [[], 0]);
  // no character there: back to the first one, and nothing is kept of mine in the file
  store.receive({ avatar: null, deskArts: [] });
  assert.deepEqual(told.map((change) => ('id' in change ? [change.type, change.id] : [change.type])), [['avatar'], ['deskArtRemoved', desk.id]]);
  assert.deepEqual([officeArtLibraryToSaved(store.library()).avatar, store.getState().deskArts.length], [null, 0]);
});

test('pictures are saved under the name of the account they belong to, when the screen gives it', async () => {
  const calls: unknown[][] = [], bridge = { officeArtGet: async () => null, officeArtPut: async (...args: unknown[]) => { calls.push(args); } };
  await saveOfficeArt(bridge, emptyOfficeArtLibrary());
  await saveOfficeArt(bridge, emptyOfficeArtLibrary(), 'u-1');
  assert.deepEqual(calls.map((args) => args.slice(1)), [[], ['u-1']], 'without it the call is the one it always was');
});
