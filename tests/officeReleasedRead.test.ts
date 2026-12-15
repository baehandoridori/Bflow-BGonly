import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, parseOfficeSavedLayout } from '../src/shared/officeLayout.ts';
import { officeDeskFinePack, parseOfficeSavedArt } from '../src/shared/officeArt.ts';
import {
  OFFICE_RELEASED_ART, OFFICE_RELEASED_LAYOUT, assertReleasedReadArt, assertReleasedReadArtByVersion, assertReleasedReadLayout, assertReleasedReadLayoutByVersion,
  officeReleasedBefore1157,
} from './helpers/officeReleased.ts';

// Versions that are already out move a saved file they cannot read to `.broken-…` and start over with the first layout.
// So whatever this version writes, every released version must still read. New information goes in new optional fields only
// (see tests/helpers/officeReleased.ts). A PR that touches the saved shapes adds its new shapes here.

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const firstSaved = () => ({ version: 1, layout: clone(DEFAULT_OFFICE_LAYOUT), mySeat: DEFAULT_OFFICE_MY_SEAT as string | null });
const hansol = () => JSON.parse(readFileSync(new URL('./fixtures/office/layout-split-rooms-2026-12.json', import.meta.url), 'utf8')) as Record<string, any>;

// 1.156.0 (round three) is the first version that knows wall materials, door leaves, window shapes, blinds, the desk option and
// seat name tags: it keeps them. The two versions before it drop those fields and keep everything else (`old` below).
// 1.157.0 (the second bundle of round three) is the first that knows a room's kind, the outdoor floors, my desk and — in the
// art file — the things drawn for the desk: it keeps them, the three versions before it drop them (`before1157` below).
const releasedReads = assertReleasedReadLayoutByVersion;

test('the frozen readers are the four layout versions and the six art versions that are out', () => {
  assert.deepEqual(OFFICE_RELEASED_LAYOUT.map((reader) => reader.version), ['1.154.0', '1.155.0', '1.156.0', '1.157.0']);
  assert.deepEqual(OFFICE_RELEASED_ART.map((reader) => reader.version), ['1.154.0 · 1.155.0 · 1.156.0', '1.157.0', '1.161.0', '1.162.0', '1.163.0', '1.164.0']);
  // which of them know the fields of 1.157.0: that version and the ones after it
  assert.deepEqual(OFFICE_RELEASED_LAYOUT.map((reader) => officeReleasedBefore1157(reader.version)), [true, true, true, false]);
  assert.deepEqual(OFFICE_RELEASED_ART.map((reader) => officeReleasedBefore1157(reader.version)), [true, false, false, false, false, false]);
  assert.deepEqual(releasedReads(firstSaved()).map(({ version, old, before1157 }) => [version, old, before1157]), [
    ['1.154.0', true, true], ['1.155.0', true, true], ['1.156.0', false, true], ['1.157.0', false, false],
  ]);
});

test('released versions read what this version saves: the first layout', () => {
  const saved = parseOfficeSavedLayout(firstSaved());
  assert.ok(saved);
  for (const read of assertReleasedReadLayout(saved, 'the first layout')) assert.deepEqual(read, saved);
});

test('released versions read what this version saves: the layout Hansol saved in December', () => {
  const saved = parseOfficeSavedLayout(hansol());
  assert.ok(saved);
  for (const read of assertReleasedReadLayout(saved, 'the December layout')) assert.deepEqual(read, saved);
});

test('released versions read a floor pattern as far as they know it: 1.154.0 drops it, 1.155.0 and the versions after it keep it, none refuses the file', () => {
  const file = firstSaved();
  (file.layout.rooms[0] as Record<string, unknown>).pattern = { kind: 'check', second: '#3a3d52', size: 3 };
  const saved = parseOfficeSavedLayout(file);
  assert.ok(saved);
  const [old, ...later] = assertReleasedReadLayout(saved, 'a checked floor') as Array<Record<string, any>>;
  assert.equal(old.layout.rooms[0].pattern, undefined);
  assert.equal(later.length, 3);
  for (const read of later) assert.deepEqual(read.layout.rooms[0].pattern, { kind: 'check', second: '#3a3d52', size: 3 });
});

test('released versions read walls of glass and railings, door leaves, window shapes and blinds: the versions before 1.156.0 drop the new keys and lose nothing else, 1.156.0 keeps them', () => {
  // 3차 3-1. What a released version shows instead: a plain wall where the glass or the railing is, a doorway with no leaf,
  // and a plain window of the very same place and size (a wall of glass is a tall wide window to it) with no blind.
  const strip = (saved: unknown) => {
    const bare = clone(saved) as Record<string, any>;
    delete bare.layout.wallSkins;
    for (const item of bare.layout.wallItems) { delete item.leaf; delete item.form; delete item.blind; }
    return bare;
  };
  const first = firstSaved() as Record<string, any>;
  first.layout.wallSkins = [
    { dir: 'h', line: 0, from: 0, to: 2, kind: 'glass', dim: 3, blind: 2 }, { dir: 'h', line: 11, from: 0, to: 16, kind: 'frost' },
    { dir: 'v', line: 16, from: 2, to: 6, kind: 'rail' }, { dir: 'v', line: 0, from: 0, to: 1, kind: 'glass', blind: 1 },
  ];
  first.layout.wallItems.find((item: Record<string, unknown>) => item.kind === 'terrace').leaf = 'glass';
  first.layout.wallItems.push(
    { id: 'window-2', kind: 'window', side: 'W', line: 0, from: 2, to: 10, y0: 0.12, y1: 2.88, form: 'full', blind: 2 },
    // the widest window there is (12 cells), and the narrowest
    { id: 'window-3', kind: 'window', side: 'S', line: 11, from: 2, to: 14, y0: 0.8, y1: 2.5, form: 'wide', blind: 1 },
    { id: 'window-4', kind: 'window', side: 'E', line: 16, from: 8, to: 9, y0: 1.05, y1: 2.4, blind: 2 },
  );
  const saved = parseOfficeSavedLayout(first);
  assert.ok(saved);
  // this version keeps every one of them, written as they were
  assert.deepEqual(saved, first);
  for (const { version, read, old } of releasedReads(saved, 'glass, a railing, a leaf, a wall of glass, blinds')) assert.deepEqual(read, old ? strip(saved) : saved, `v${version}`);

  // on the layout that was really saved: a door with a leaf in the wall between its two rooms, that wall of glass, a railing round
  // the room at the bottom (the terrace), the terrace door with a leaf, the window made a wall of glass with its blind half down
  const real = hansol();
  real.layout.wallItems.push({ id: 'door-1', kind: 'door', side: 'W', line: 5, from: 12, to: 13, y0: 0, y1: 2.2, leaf: 'wood' });
  for (const item of real.layout.wallItems) {
    if (item.kind === 'terrace') item.leaf = 'frost';
    if (item.kind === 'window') Object.assign(item, { y0: 0.12, y1: 2.88, form: 'full', blind: 1 });
  }
  real.layout.wallSkins = [
    { dir: 'h', line: 14, from: -1, to: 13, kind: 'rail' }, { dir: 'v', line: -1, from: 12, to: 14, kind: 'rail' },
    { dir: 'v', line: 5, from: 12, to: 13, kind: 'glass', dim: 2 }, { dir: 'v', line: 13, from: 12, to: 14, kind: 'frost', dim: 4, blind: 2 },
  ];
  const realSaved = parseOfficeSavedLayout(real);
  assert.ok(realSaved);
  assert.deepEqual(realSaved, real);
  for (const { version, read, old } of releasedReads(realSaved, 'the December layout with leaves and materials')) assert.deepEqual(read, old ? strip(realSaved) : realSaved, `v${version}`);
});

test('released versions read a layout with the furniture and the desk options added in round three: the pieces stay in the file, only the option is dropped (1.156.0 keeps the option too)', () => {
  const file = firstSaved() as Record<string, any>;
  const desk = file.layout.props.find((prop: { kind: string }) => prop.kind === 'desk');
  desk.look = { screens: 3 };
  const added = [
    { id: 'p-901', kind: 'fridge', x: 1, z: 1, rot: 0 }, { id: 'p-902', kind: 'showcase', x: 2, z: 1, rot: 0, tint: '#a8453c' },
    { id: 'p-903', kind: 'sink', x: 3, z: 1, rot: 2 }, { id: 'p-904', kind: 'toilet', x: 6, z: 1, rot: 1 }, { id: 'p-905', kind: 'parasol', x: 7.5, z: 1, rot: 0 },
    { id: 'p-906', kind: 'stool', x: 9, z: 1, rot: 3 }, { id: 'p-907', kind: 'desk', x: 11, z: 1, rot: 1, tint: '#55597a', look: { screens: 0 } },
  ];
  file.layout.props.push(...added);
  // my seat may now be a stool
  file.mySeat = 'p-906';
  const saved = parseOfficeSavedLayout(file) as Record<string, any> | null;
  assert.ok(saved);
  assert.deepEqual(saved.layout.props.filter((prop: { look?: unknown }) => prop.look).map((prop: { id: string; look: unknown }) => [prop.id, prop.look]), [[desk.id, { screens: 3 }], ['p-907', { screens: 0 }]]);
  for (const { version, read, old } of releasedReads(saved, 'new furniture and desk options')) {
    // the version that knows the option reads the file whole
    if (!old) { assert.deepEqual(read, saved, `v${version}`); continue; }
    // every piece is still there, in place, with its colour — a version that does not know the kind skips drawing it but keeps it
    assert.deepEqual(read.layout.props.map((prop: { id: string }) => prop.id), saved.layout.props.map((prop: { id: string }) => prop.id));
    assert.deepEqual(read.layout.props.filter((prop: { id: string }) => prop.id > 'p-900'), added.map(({ look: _look, ...rest }: Record<string, unknown>) => rest));
    assert.equal(read.layout.props.some((prop: Record<string, unknown>) => 'look' in prop), false, 'the option alone is dropped: the desk goes back to one monitor');
    assert.equal(read.mySeat, 'p-906');
    // and nothing else moved
    const bare = clone(saved);
    for (const prop of bare.layout.props) delete prop.look;
    assert.deepEqual(read, bare);
  }
});

test('a field no released version knows is dropped by them and nothing else is lost', () => {
  const plain = firstSaved();
  const file = clone(plain) as Record<string, any>;
  file.extra = { note: 'new in a later version' };
  file.layout.extra = [{ side: 'N', line: 0, from: 0, to: 4 }];
  file.layout.rooms[0].extra = 'outdoor';
  file.layout.wallItems[0].extra = 'glass';
  file.layout.props[0].extra = { screens: 2 };
  for (const read of assertReleasedReadLayout(file, 'unknown fields at every level')) assert.deepEqual(read, plain);
});

test('the check catches the shapes a released version refuses: a new wall item kind, a value out of the old range', () => {
  const kind = firstSaved() as Record<string, any>;
  kind.layout.wallItems[0].kind = 'glass-wall';
  assert.throws(() => assertReleasedReadLayout(kind), /읽지 못한다/);
  const height = firstSaved() as Record<string, any>;
  height.layout.wallItems[0].y1 = 3.5;
  assert.throws(() => assertReleasedReadLayout(height), /읽지 못한다/);
  const tint = firstSaved() as Record<string, any>;
  tint.layout.props[0].tint = '#ABCDEF';
  assert.throws(() => assertReleasedReadLayout(tint), /읽지 못한다/);
});

test('released versions read the art file this version saves, and refuse a drawing whose id they do not know', () => {
  const empty = parseOfficeSavedArt({ version: 1, avatar: null, arts: [], colors: ['#7a70d8'], gas: '#9bbf4a' });
  assert.ok(empty);
  for (const read of assertReleasedReadArt(empty, 'an empty library')) assert.deepEqual(read, empty);
  const withExtra = { ...clone(empty), extra: [{ id: 'mini-1', data: '' }] };
  for (const read of assertReleasedReadArt(withExtra, 'an unknown field')) assert.deepEqual(read, empty);
  const unknownId = { ...clone(empty), arts: [{ id: 'art-d11-1', data: '' }] };
  assert.throws(() => assertReleasedReadArt(unknownId), /읽지 못한다/);
});

// Round 3, piece 3-4: a seat's name tag — a new optional field on a prop (`seat: { name?, owner? }`).
test('the versions before 1.156.0 read a seat name tag by dropping it: the chair stays, with its place, turn and colour (1.156.0 keeps the tag)', () => {
  const file = firstSaved() as Record<string, any>;
  const plain = clone(file);
  const chair = file.layout.props.findIndex((prop: { kind: string }) => prop.kind === 'chair');
  file.layout.props[chair].tint = '#55597a';
  plain.layout.props[chair].tint = '#55597a';
  file.layout.props[chair].seat = { name: '한솔' };
  file.layout.props[chair + 1].seat = { name: '민지', owner: 'user-2' };
  const saved = parseOfficeSavedLayout(file);
  assert.ok(saved);
  assert.deepEqual(saved.layout.props[chair], { ...plain.layout.props[chair], seat: { name: '한솔' } });
  assert.deepEqual(saved.layout.props[chair + 1].seat, { name: '민지', owner: 'user-2' });
  for (const { version, read, old } of releasedReads(saved, 'seat name tags')) assert.deepEqual(read, old ? plain : saved, old ? 'only the tags are lost' : `v${version} keeps the tags`);
  // the recent colours of the decorating panel are the art file's own colours — a field every released version reads (at most 12)
  const art = parseOfficeSavedArt({ version: 1, avatar: null, arts: [], colors: Array.from({ length: 12 }, (_, i) => `#0000${(i + 16).toString(16)}`) });
  assert.ok(art);
  for (const read of assertReleasedReadArt(art, 'twelve own colours')) assert.deepEqual(read, art);
});

// Round 3, piece 3-2: a room's kind (`kind: 'terrace'`, a new optional field on a room) and two outdoor floor patterns
// (`pattern.kind` 'deck' · 'paver'). The full set of cases is in tests/officeSpaces.test.ts.
test('released versions read a terrace room and the outdoor floors: the versions before 1.157.0 drop the kind and the pattern they do not know and the room stays, 1.157.0 keeps them', () => {
  const file = hansol();
  const plain = clone(file);
  Object.assign(file.layout.rooms[1], { kind: 'terrace', pattern: { kind: 'deck', second: '#3a3d52' } });
  Object.assign(file.layout.rooms[0], { pattern: { kind: 'paver', size: 3 } });
  // the one door that joins two rooms a few cells apart is an ordinary terrace door in the file (its other side is only drawn)
  const door = { id: 'terrace-2', kind: 'terrace', side: 'S', line: 11, from: 6, to: 7.5, y0: 0, y1: 2.4 };
  file.layout.wallItems.push(door);
  plain.layout.wallItems.push(door);
  const saved = parseOfficeSavedLayout(file);
  assert.ok(saved);
  assert.equal(saved.layout.rooms[1].kind, 'terrace');
  assert.deepEqual(saved.layout.rooms[1].pattern, { kind: 'deck', second: '#3a3d52' });
  assert.deepEqual(saved.layout.rooms[0].pattern, { kind: 'paver', size: 3 });
  assert.equal(saved.layout.wallItems.some((item) => item.id.includes('~')), false, 'nothing of the drawn other side is saved');
  // to a version before 1.157.0: an ordinary room with wooden planks, seen from indoors, and a terrace door on the office wall.
  // 1.157.0 reads the file whole.
  for (const { version, read, before1157 } of releasedReads(saved, 'a terrace room with a deck')) {
    assert.deepEqual(read, before1157 ? parseOfficeSavedLayout(plain) : saved, before1157 ? `v${version}: only the kind and the outdoor floors are lost` : `v${version} keeps the terrace`);
  }
  // a kind this version does not know is dropped alone; a room with no kind is written with no kind
  file.layout.rooms[1].kind = 'garden';
  const unknown = parseOfficeSavedLayout(file);
  assert.ok(unknown);
  assert.equal('kind' in unknown.layout.rooms[1], false);
  assert.deepEqual(unknown.layout.rooms[1].pattern, { kind: 'deck', second: '#3a3d52' });
  assert.equal(parseOfficeSavedLayout(plain)!.layout.rooms.some((room) => 'kind' in room), false);
});

// Round 3, piece 3-5: my desk — `myDesk` beside `mySeat` in the layout file, `deskArts` beside `arts` in the art file.
test('released versions read a layout with my desk on it and an art file with the things I drew for it: the versions before 1.157.0 lose only those two fields, 1.157.0 keeps them', () => {
  const mine = { items: [{ kind: 'mug', x: 3, z: 5 }, { kind: 'pot', x: -10, z: 4 }, { kind: 'drawn-1', x: 0, z: 6 }], look: { screens: 2 } };
  for (const [label, file] of [['the first layout', firstSaved()], ['the December layout', hansol()]] as const) {
    const plain = parseOfficeSavedLayout(clone(file));
    const saved = parseOfficeSavedLayout({ ...clone(file), myDesk: mine });
    assert.ok(plain && saved);
    assert.deepEqual(saved.myDesk, mine);
    for (const { version, read, before1157 } of releasedReads(saved, `${label} with my desk`)) {
      assert.deepEqual(read, before1157 ? plain : saved, before1157 ? `v${version}: the layout and my seat are all there` : `v${version} keeps my desk`);
    }
  }
  // the monitor choice alone, and the most a desk can hold
  const full = parseOfficeSavedLayout({ ...firstSaved(), myDesk: { items: Array.from({ length: 10 }, (_, n) => ({ kind: 'laptop', x: n - 5, z: -64 })), look: { screens: 0 } } });
  assert.ok(full && full.myDesk?.items.length === 10);
  for (const { version, read, before1157 } of releasedReads(full, 'a full desk')) assert.deepEqual(read, before1157 ? parseOfficeSavedLayout(firstSaved()) : full, `v${version}`);
  // the art file: twelve drawings for the desk beside a library the released version knows
  const data = Buffer.alloc(16 * 16 * 4, 0x7f).toString('base64');
  const base = { version: 1, avatar: null, arts: [], colors: ['#7a70d8'], gas: '#9bbf4a' };
  const art = parseOfficeSavedArt({ ...base, deskArts: Array.from({ length: 12 }, (_, n) => ({ id: `drawn-${n + 1}`, data })) });
  assert.ok(art && art.deskArts?.length === 12);
  for (const { version, read, before1157 } of assertReleasedReadArtByVersion(art, 'desk drawings')) {
    assert.deepEqual(read, before1157 ? parseOfficeSavedArt(base) : art, before1157 ? `v${version}: the avatar, the furniture drawings, the colours and the gas colour are all there` : `v${version} keeps the desk drawings`);
  }
  // and the same name in `arts` is what every one of them refuses (1.157.0 too) — which is why it is never written there
  for (const { version, parse } of OFFICE_RELEASED_ART) assert.equal(parse({ ...base, arts: [{ id: 'drawn-1', data }] }), null, `v${version}`);
  assert.throws(() => assertReleasedReadArt({ ...base, arts: [{ id: 'drawn-1', data }] }), /읽지 못한다/);
});

// 1.161.0: the sharp picture of a thing on my desk — `fine` beside `data` in a `deskArts` entry.
test('released versions read a desk drawing with a sharp picture: 1.157.0 loses only the sharp picture and keeps the 16-dot one, 1.161.0 keeps both', () => {
  const data = Buffer.alloc(16 * 16 * 4, 0x7f).toString('base64');
  const fine = officeDeskFinePack({ w: 64, h: 64, data: new Uint8ClampedArray(64 * 64 * 4).fill(255) });
  assert.ok(fine);
  const base = { version: 1, avatar: null, arts: [], colors: ['#7a70d8'], gas: '#9bbf4a' };
  const saved = parseOfficeSavedArt({ ...base, deskArts: [{ id: 'drawn-1', data, fine }, { id: 'drawn-2', data }] });
  assert.ok(saved);
  assert.equal(saved.deskArts?.[0].fine, fine);
  const plain = parseOfficeSavedArt({ ...base, deskArts: [{ id: 'drawn-1', data }, { id: 'drawn-2', data }] });
  for (const { version, read, before1157 } of assertReleasedReadArtByVersion(saved, 'a sharp desk drawing')) {
    const expected = before1157 ? parseOfficeSavedArt(base) : version === '1.157.0' ? plain : saved;
    assert.deepEqual(read, expected, `v${version}`);
  }
});

// 1.164.0: the side and the back of a standing drawing — `side` · `back` beside `data` in an `arts` entry (only for `art-s…`).
test('released versions read a standing drawing with its side and back: every one before 1.164.0 drops only those two and keeps the front, the floor drawings and the rest', () => {
  const stand = 32 * 32 * 4, wide = 64 * 64 * 4, dots = (bytes: number, value: number) => Buffer.alloc(bytes, value).toString('base64');
  const base = { version: 1, avatar: null, colors: ['#7a70d8'], gas: '#9bbf4a' };
  const plainArts = [
    { id: 'art-s11-1', data: dots(stand, 0x11) },
    { id: 'art-s22-2', data: dots(wide, 0x22) },
    { id: 'art-f11-3', data: dots(stand, 0x33) },
  ];
  const faced = [
    { ...plainArts[0], side: dots(stand, 0x44), back: dots(stand, 0x55) },
    { ...plainArts[1], back: dots(wide, 0x66) },
    plainArts[2],
  ];
  const saved = parseOfficeSavedArt({ ...base, arts: faced, deskArts: [{ id: 'drawn-1', data: dots(16 * 16 * 4, 0x77) }] });
  assert.ok(saved);
  assert.deepEqual(saved.arts, faced, 'this version keeps both faces, in the order id · data · side · back');
  const plain = parseOfficeSavedArt({ ...base, arts: plainArts, deskArts: [{ id: 'drawn-1', data: dots(16 * 16 * 4, 0x77) }] });
  for (const { version, read, before1157 } of assertReleasedReadArtByVersion(saved, 'a standing drawing with its side and back')) {
    // 1.164.0 (this version, frozen) keeps both; the ones before it lose only the side and the back
    if (version === '1.164.0') { assert.deepEqual(read, saved, 'v1.164.0 keeps them'); continue; }
    assert.deepEqual(read, before1157 ? parseOfficeSavedArt({ ...base, arts: plainArts }) : plain, `v${version}: only the side and the back are lost`);
  }
  // the most this version writes: sixty standing drawings of two cells by two with both faces — still a file every one of them reads
  const full = parseOfficeSavedArt({ ...base, arts: Array.from({ length: 60 }, (_, n) => ({ id: `art-s22-${n + 1}`, data: dots(wide, n), side: dots(wide, n + 1), back: dots(wide, n + 2) })) });
  assert.ok(full && full.arts.every((piece) => piece.side && piece.back));
  for (const read of assertReleasedReadArt(full, 'sixty standing drawings with both faces')) assert.equal((read as { arts: unknown[] }).arts.length, 60);
});
