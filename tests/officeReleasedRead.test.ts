import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, parseOfficeSavedLayout } from '../src/shared/officeLayout.ts';
import { parseOfficeSavedArt } from '../src/shared/officeArt.ts';
import { OFFICE_RELEASED_ART, OFFICE_RELEASED_LAYOUT, assertReleasedReadArt, assertReleasedReadLayout } from './helpers/officeReleased.ts';

// Versions that are already out move a saved file they cannot read to `.broken-…` and start over with the first layout.
// So whatever this version writes, every released version must still read. New information goes in new optional fields only
// (see tests/helpers/officeReleased.ts). A PR that touches the saved shapes adds its new shapes here.

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const firstSaved = () => ({ version: 1, layout: clone(DEFAULT_OFFICE_LAYOUT), mySeat: DEFAULT_OFFICE_MY_SEAT as string | null });
const hansol = () => JSON.parse(readFileSync(new URL('./fixtures/office/layout-split-rooms-2026-12.json', import.meta.url), 'utf8')) as Record<string, any>;

test('the frozen readers are the two layout versions and the one art version that are out', () => {
  assert.deepEqual(OFFICE_RELEASED_LAYOUT.map((reader) => reader.version), ['1.154.0', '1.155.0']);
  assert.equal(OFFICE_RELEASED_ART.length, 1);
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

test('released versions read a floor pattern as far as they know it: 1.154.0 drops it, 1.155.0 keeps it, neither refuses the file', () => {
  const file = firstSaved();
  (file.layout.rooms[0] as Record<string, unknown>).pattern = { kind: 'check', second: '#3a3d52', size: 3 };
  const saved = parseOfficeSavedLayout(file);
  assert.ok(saved);
  const [old, last] = assertReleasedReadLayout(saved, 'a checked floor') as Array<Record<string, any>>;
  assert.equal(old.layout.rooms[0].pattern, undefined);
  assert.deepEqual(last.layout.rooms[0].pattern, { kind: 'check', second: '#3a3d52', size: 3 });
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
test('released versions read a seat name tag by dropping it: the chair stays, with its place, turn and colour', () => {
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
  for (const read of assertReleasedReadLayout(saved, 'seat name tags')) assert.deepEqual(read, plain, 'only the tags are lost');
  // the recent colours of the decorating panel are the art file's own colours — a field every released version reads (at most 12)
  const art = parseOfficeSavedArt({ version: 1, avatar: null, arts: [], colors: Array.from({ length: 12 }, (_, i) => `#0000${(i + 16).toString(16)}`) });
  assert.ok(art);
  for (const read of assertReleasedReadArt(art, 'twelve own colours')) assert.deepEqual(read, art);
});
