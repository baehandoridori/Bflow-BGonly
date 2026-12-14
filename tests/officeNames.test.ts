import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, OFFICE_SEAT_NAME_MAX, parseOfficeSavedLayout, parseOfficeSeatTag } from '../src/shared/officeLayout.ts';
import type { OfficeLayout } from '../src/shared/officeLayout.ts';
import { OfficeArtStore, emptyOfficeArtLibrary } from '../src/features/office/domain/officeArtStore.ts';
import type { OfficeArtLibrary } from '../src/features/office/domain/officeArtStore.ts';
import { OFFICE_ROOM_NAME_INPUT, OFFICE_SEAT_NAME_INPUT, officeDecoRoomName, officeDecoSeatName, officeDefaultDeco, officeNameClean } from '../src/features/office/domain/officeDeco.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { OFFICE_RECENT_TINTS, OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import type { OfficeRecentColors } from '../src/features/office/domain/officeDecoStore.ts';
import {
  OFFICE_SEAT_LABEL_LEVELS, OFFICE_SEAT_LABEL_LEVELS_FAR, OFFICE_SEAT_LABEL_SIT_LIFT, officeRoomName, officeRoomTitle, officeSeatLabelGrow, officeSeatLabelLevels,
  officeSeatLabels, officeSeatLabelsFor, officeSeatLabelsMoved, officeSeatLabelsSat,
} from '../src/features/office/domain/officeNames.ts';
import type { OfficeSeatLabelBox } from '../src/features/office/domain/officeNames.ts';
import { officeSeatNamesFromPrefs, officeSeatNamesShown, saveOfficeSeatNames, saveOfficeStartAtDesk } from '../src/features/office/officeSeatPrefs.ts';
import { assertReleasedReadLayout, assertReleasedReadLayoutByVersion } from './helpers/officeReleased.ts';

// Round 3, piece 3-4: one colour picker with one list of recent colours, room names, and name tags on seats.
// The saved shapes: a room's name was always there; a seat's name tag is a new optional field on a prop (`seat`).

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const firstSaved = () => ({ version: 1, layout: clone(DEFAULT_OFFICE_LAYOUT), mySeat: DEFAULT_OFFICE_MY_SEAT as string | null });
const december = () => readFileSync(new URL('./fixtures/office/layout-split-rooms-2026-12.json', import.meta.url), 'utf8');
const twoRooms: OfficeLayout = {
  ...DEFAULT_OFFICE_LAYOUT,
  rooms: [
    { id: 'room-1', name: '사무실', rects: [{ x: 0, z: 0, w: 14, d: 10 }], floor: '#8a6f5a', wall: '#cfc8ba' },
    { id: 'room-2', name: '회의실', rects: [{ x: 14, z: 0, w: 6, d: 10 }], floor: '#b08b63', wall: '#ece7dc' },
  ],
};

function open(initial: OfficeDeco = officeDefaultDeco(), recent?: OfficeRecentColors) {
  const saved: OfficeDeco[] = [];
  const store = new OfficeDecoStore({ initial, canEdit: true, onCommit: (deco) => { saved.push(deco); }, recent });
  let heard = 0;
  store.subscribe(() => { heard += 1; });
  store.setOn(true);
  return { store, saved, heard: () => heard };
}

// ── the saved shape ──

test('a seat tag is read strictly, and a wrong one costs only itself — never the piece of furniture', () => {
  assert.deepEqual(parseOfficeSeatTag({ name: '한솔' }), { name: '한솔' });
  assert.deepEqual(parseOfficeSeatTag({ name: '한솔', owner: 'user-1', extra: true }), { name: '한솔', owner: 'user-1' });
  assert.deepEqual(parseOfficeSeatTag({ owner: 'user-1' }), { owner: 'user-1' });
  for (const wrong of [undefined, null, 3, 'name', [], {}, { name: '' }, { name: 7 }, { name: ' 한솔' }, { name: '한솔 ' }, { name: '한\n솔' }, { name: 'x'.repeat(OFFICE_SEAT_NAME_MAX + 1) }, { owner: '' }, { owner: 5 }]) {
    assert.equal(parseOfficeSeatTag(wrong), undefined, JSON.stringify(wrong));
  }
  // a wrong name next to a right owner: only the name goes
  assert.deepEqual(parseOfficeSeatTag({ name: '', owner: 'user-1' }), { owner: 'user-1' });
  assert.deepEqual(parseOfficeSeatTag({ name: 'x'.repeat(OFFICE_SEAT_NAME_MAX) }), { name: 'x'.repeat(OFFICE_SEAT_NAME_MAX) });

  const file = firstSaved() as Record<string, any>;
  const chair = file.layout.props.findIndex((prop: { id: string }) => prop.id === 'p-16');
  file.layout.props[chair].seat = { name: 123 };
  file.layout.props[chair + 1].seat = { name: '한솔' };
  const read = parseOfficeSavedLayout(file);
  assert.ok(read, 'the file is still read');
  assert.equal(read.layout.props.length, DEFAULT_OFFICE_LAYOUT.props.length, 'and no piece is lost');
  assert.equal('seat' in read.layout.props[chair], false, 'the wrong tag is simply not there');
  assert.deepEqual(read.layout.props[chair + 1].seat, { name: '한솔' });
  // the fields always come in the same order, the new one last
  const tinted = parseOfficeSavedLayout({ ...firstSaved(), layout: { ...clone(DEFAULT_OFFICE_LAYOUT), props: [{ seat: { name: '가' }, tint: '#55597a', rot: 0, z: 3, x: 2, kind: 'chair', id: 'c-1' }] } });
  assert.deepEqual(Object.keys(tinted!.layout.props[0]), ['id', 'kind', 'x', 'z', 'rot', 'tint', 'seat']);
});

test('a file without the new field is written back letter for letter', () => {
  const first = firstSaved();
  assert.equal(JSON.stringify(parseOfficeSavedLayout(first)), JSON.stringify(first));
  // the layout Hansol saved in December: what this version would write is what the released version would write
  const raw = JSON.parse(december());
  const now = parseOfficeSavedLayout(raw);
  assert.ok(now);
  for (const old of assertReleasedReadLayout(raw, 'the December layout as it is on disk').slice(1)) assert.equal(JSON.stringify(now), JSON.stringify(old));
  assert.equal(JSON.stringify(now).includes('"seat"'), false);
  // and a round trip through the decorating store without an edit changes nothing either
  const { store } = open({ layout: now.layout, mySeat: now.mySeat });
  assert.equal(JSON.stringify({ version: 1, layout: store.getState().deco.layout, mySeat: store.getState().deco.mySeat }), JSON.stringify(now));
});

test('released versions read a layout with name tags: the versions before 1.156.0 drop the tags and keep every piece, 1.156.0 keeps the tags', () => {
  const { store, saved } = open();
  assert.equal(store.setSeatName('p-16', '  민지  '), true);
  assert.equal(store.setSeatName('p-17', '한솔'), true);
  store.renameRoom(0, '작업실');
  const file = { version: 1, layout: saved.at(-1)!.layout, mySeat: saved.at(-1)!.mySeat };
  const now = parseOfficeSavedLayout(clone(file));
  assert.ok(now);
  assert.deepEqual(now.layout.props.find((prop) => prop.id === 'p-16')!.seat, { name: '민지' });
  const plain = clone(now) as Record<string, any>;
  for (const prop of plain.layout.props) delete prop.seat;
  for (const { version, read, old } of assertReleasedReadLayoutByVersion(now, 'name tags and a renamed room')) assert.deepEqual(read, old ? plain : now, old ? 'only the tags are gone' : `v${version} keeps the tags`);
  assert.equal(plain.layout.rooms[0].name, '작업실', 'a room name is an old field: every version keeps it');
});

test('a look (3-3) and a name tag on the same piece: one order in the file, each edit keeps the other, the versions before 1.156.0 drop both', () => {
  const props = [
    // written in a scrambled order, as another writer might
    { seat: { name: '민지' }, look: { zeta: 2, alpha: 1 }, tint: '#b9684a', rot: 0, z: 3, x: 2, kind: 'stool', id: 's-1' },
    { id: 'd-1', kind: 'desk', x: 5, z: 3, rot: 0, look: { screens: 2 } },
    { id: 's-2', kind: 'stool', x: 8, z: 3, rot: 0, look: { zeta: 2 } },
  ];
  const read = parseOfficeSavedLayout({ ...firstSaved(), layout: { ...clone(DEFAULT_OFFICE_LAYOUT), props } });
  assert.ok(read);
  assert.deepEqual(Object.keys(read.layout.props[0]), ['id', 'kind', 'x', 'z', 'rot', 'tint', 'look', 'seat']);
  assert.deepEqual(read.layout.props[0].look, { alpha: 1, zeta: 2 });
  assert.equal(JSON.stringify(parseOfficeSavedLayout(clone(read))), JSON.stringify(read), 'read again and written again: the same letters');

  // naming a seat keeps its look; clearing the name leaves the look alone
  const { store, saved } = open({ layout: read.layout, mySeat: null });
  assert.equal(store.setSeatName('s-2', '한솔'), true);
  assert.deepEqual(saved.at(-1)!.layout.props.find((prop) => prop.id === 's-2'), { id: 's-2', kind: 'stool', x: 8, z: 3, rot: 0, look: { zeta: 2 }, seat: { name: '한솔' } });
  assert.equal(store.setSeatName('s-1', ''), true);
  assert.deepEqual(saved.at(-1)!.layout.props.find((prop) => prop.id === 's-1'), { id: 's-1', kind: 'stool', x: 2, z: 3, rot: 0, tint: '#b9684a', look: { alpha: 1, zeta: 2 } });
  // a desk takes an option and never a name
  assert.equal(store.setSeatName('d-1', '책상'), false);

  // whatever order the edits left in memory, the file has one order
  const file = parseOfficeSavedLayout(clone({ version: 1, layout: saved.at(-1)!.layout, mySeat: saved.at(-1)!.mySeat }));
  assert.ok(file);
  assert.deepEqual(Object.keys(file.layout.props.find((prop) => prop.id === 's-2')!), ['id', 'kind', 'x', 'z', 'rot', 'look', 'seat']);
  const plain = clone(file) as Record<string, any>;
  for (const prop of plain.layout.props) { delete prop.seat; delete prop.look; }
  for (const { version, read, old } of assertReleasedReadLayoutByVersion(file, 'a look and a name tag together')) assert.deepEqual(read, old ? plain : file, old ? 'both new fields are dropped, every piece stays' : `v${version} keeps both`);
});

// ── names ──

test('a typed name is cleaned: control characters and runs of blanks become one blank, the ends are trimmed, the length is capped', () => {
  assert.equal(officeNameClean('  회의\n\t실   2 ', 12), '회의 실 2');
  assert.equal(officeNameClean('가나다라마바사아자차카타파하', OFFICE_ROOM_NAME_INPUT), '가나다라마바사아자차카타');
  assert.equal(officeNameClean('😀😀😀', 2), '😀😀', 'counted by letters, not by code units');
  assert.equal(officeNameClean('abc d', 4), 'abc', 'a blank left at the cut is trimmed');
  assert.equal(officeNameClean('   ', 12), '');
  assert.equal(officeNameClean(7 as unknown as string, 12), '');
});

test('a name with nothing to see is an empty name: pasted unseen letters leave no blank title and no blank tag', () => {
  // zero-width blank, the Hangul filler people paste as an "empty nickname", joiners and marks on their own, a tag letter, the second block of control letters
  for (const unseen of ['\u200b', '\u3164', '\u200b\u200d\ufe0f', ' \u2060 \u00ad ', '\u{e0001}', '\u0085', '\u115f\u1160', '\uffa0', '\u202e']) {
    assert.equal(officeNameClean(unseen, 12), '', JSON.stringify(unseen));
  }
  assert.equal(officeNameClean('가\u0085나', 12), '가 나', 'a control letter of the second block is a blank as well');
  assert.equal(officeNameClean('👨\u200d👩\u200d👧', 12), '👨\u200d👩\u200d👧', 'the joiners inside a picture letter stay');
  assert.equal(officeNameClean('\u2764\ufe0f', 12), '\u2764\ufe0f');
  assert.equal(officeNameClean('회의\u200b실', 12), '회의\u200b실', 'an unseen letter inside a name that can be read is left alone');
  assert.equal(officeNameClean('가\u3164\u3164\u3164', 2), '가\u3164');
  assert.equal(officeNameClean('\u3164\u3164가', 2), '', 'cut down to unseen letters only: empty');

  const initial: OfficeDeco = { layout: twoRooms, mySeat: null };
  const { store, saved } = open(initial);
  assert.equal(store.renameRoom(1, '\u3164'), false, 'the room keeps its name');
  assert.equal(store.getState().deco, initial);
  assert.equal(store.setSeatName('p-16', '\u200b'), false, 'no tag is made');
  assert.equal(store.setSeatName('p-16', '민지'), true);
  assert.equal(store.setSeatName('p-16', '\u200b'), true, 'like an empty name, it removes the tag');
  assert.equal('seat' in store.getState().deco.layout.props.find((prop) => prop.id === 'p-16')!, false);
  assert.equal(saved.length, 2);
  assert.equal(officeSeatLabels(DEFAULT_OFFICE_LAYOUT.props, 'p-17', '\u3164').length, 0, 'an account name nobody can see puts no tag on my seat');
});

test('renaming a room: one step that is saved and undone; an empty name keeps the old one', () => {
  const initial: OfficeDeco = { layout: twoRooms, mySeat: null };
  assert.equal(officeDecoRoomName(initial, 0, '   '), initial);
  assert.equal(officeDecoRoomName(initial, 0, '사무실'), initial);
  assert.equal(officeDecoRoomName(initial, 5, '없는 방'), initial);
  assert.equal(officeDecoRoomName(initial, 1, ' 테라스 ').layout.rooms[1].name, '테라스');
  assert.equal(officeDecoRoomName(initial, 1, 'x'.repeat(40)).layout.rooms[1].name.length, OFFICE_ROOM_NAME_INPUT);

  const { store, saved } = open(initial);
  assert.equal(store.renameRoom(1, ''), false);
  assert.equal(saved.length, 0);
  assert.equal(store.renameRoom(1, '테라스'), true);
  assert.equal(saved.length, 1);
  assert.equal(store.getState().deco.layout.rooms[1].name, '테라스');
  assert.match(store.getState().edit.message, /회의실 → 테라스/);
  assert.equal(store.getState().deco.layout.rooms[1].rects, twoRooms.rooms[1].rects, 'nothing else about the room is touched');
  assert.equal(store.getState().deco.layout.props, twoRooms.props);
  store.undo();
  assert.equal(store.getState().deco, initial, 'one step');
  store.redo();
  assert.equal(store.getState().deco.layout.rooms[1].name, '테라스');
  store.setOn(false);
  assert.equal(store.renameRoom(1, '다시'), false, 'not outside decorating');
});

test('naming a seat: only a chair takes a name; an empty name removes the field; an owner written by a later version is kept', () => {
  const initial = officeDefaultDeco();
  const desk = initial.layout.props.find((prop) => prop.kind === 'desk')!;
  assert.equal(officeDecoSeatName(initial, desk.id, '책상'), initial, 'a desk is not a seat');
  assert.equal(officeDecoSeatName(initial, 'nope', '없음'), initial);
  assert.equal(officeDecoSeatName(initial, 'p-16', ''), initial, 'nothing to remove');
  const named = officeDecoSeatName(initial, 'p-16', 'x'.repeat(30));
  assert.equal(named.layout.props.find((prop) => prop.id === 'p-16')!.seat!.name!.length, OFFICE_SEAT_NAME_INPUT);
  assert.equal(officeDecoSeatName(named, 'p-16', 'x'.repeat(OFFICE_SEAT_NAME_INPUT)), named);
  const cleared = officeDecoSeatName(named, 'p-16', '  ');
  assert.equal('seat' in cleared.layout.props.find((prop) => prop.id === 'p-16')!, false);
  assert.equal(JSON.stringify(cleared), JSON.stringify(initial), 'back to the very same file');
  // an owner (stage 2) survives naming and clearing
  const owned: OfficeDeco = { ...initial, layout: { ...initial.layout, props: initial.layout.props.map((prop) => (prop.id === 'p-16' ? { ...prop, seat: { owner: 'user-9' } } : prop)) } };
  const both = officeDecoSeatName(owned, 'p-16', '민지');
  assert.deepEqual(both.layout.props.find((prop) => prop.id === 'p-16')!.seat, { name: '민지', owner: 'user-9' });
  assert.deepEqual(officeDecoSeatName(both, 'p-16', '').layout.props.find((prop) => prop.id === 'p-16')!.seat, { owner: 'user-9' });

  const { store, saved } = open(initial);
  assert.equal(store.setSeatName('p-16', '민지'), true);
  assert.equal(saved.length, 1);
  assert.match(store.getState().edit.message, /민지/);
  // moving, turning and recolouring the chair keep its tag
  store.pointerDown({ x: 9, z: 3.5 }); store.pointerUp();
  assert.equal(store.getState().edit.selectedId, 'p-16');
  store.pickTint('#55597a');
  store.rotate();
  assert.deepEqual(store.getState().deco.layout.props.find((prop) => prop.id === 'p-16')!.seat, { name: '민지' });
  store.undo(); store.undo(); store.undo();
  assert.equal(store.getState().deco, initial, 'naming was one step of its own');
  store.setOn(false);
  assert.equal(store.setSeatName('p-16', '민지'), false, 'not outside decorating');
});

test('the room named under the title, and the tags that are shown', () => {
  assert.equal(officeRoomTitle(DEFAULT_OFFICE_LAYOUT.rooms, 0), '', 'one room called like the title is not written twice');
  assert.equal(officeRoomTitle([{ name: '작업실' }], 0), '작업실');
  assert.equal(officeRoomTitle(twoRooms.rooms, 0), '사무실', 'with more rooms than one, also the room called like the title');
  assert.equal(officeRoomTitle(twoRooms.rooms, 1), '회의실');
  assert.equal(officeRoomTitle(twoRooms.rooms, -1), '', 'off the floor');
  assert.equal(officeRoomName([{ name: '사무실' }, { name: ' ' }], 1), '방 2');

  const props = officeDecoSeatName(officeDefaultDeco(), 'p-16', '민지').layout.props;
  assert.deepEqual(officeSeatLabels(props, 'p-17', '배한솔'), [
    { id: 'p-16', x: 9, z: 3.5, text: '민지', mine: false },
    { id: 'p-17', x: 9, z: 6.5, text: '배한솔', mine: true },
  ]);
  assert.deepEqual(officeSeatLabels(props, 'p-16', '배한솔').map((label) => [label.text, label.mine]), [['민지', true]], 'a name written on my seat wins over my own');
  assert.deepEqual(officeSeatLabels(props, 'p-17', '  ').map((label) => label.text), ['민지'], 'no account name, no tag on my seat');
  assert.deepEqual(officeSeatLabels(DEFAULT_OFFICE_LAYOUT.props, null, '배한솔'), []);
  // a tag on something that is not a seat (written by hand into the file) is not shown
  const desk = DEFAULT_OFFICE_LAYOUT.props.map((prop) => (prop.kind === 'desk' ? { ...prop, seat: { name: '책상' } } : prop));
  assert.deepEqual(officeSeatLabels(desk, null, ''), []);
});

test('while a seat is dragged its tag goes with it: the layout itself changes only on the drop', () => {
  const labels = officeSeatLabels(officeDecoSeatName(officeDefaultDeco(), 'p-16', '민지').layout.props, 'p-17', '배한솔');
  assert.equal(officeSeatLabelsMoved(labels, new Map()), labels, 'nothing is dragged: the very same list, nothing to draw again');
  assert.equal(officeSeatLabelsMoved(labels, new Map([['p-1', { dx: 2, dz: 0 }]])), labels, 'a dragged piece that has no tag');
  assert.equal(officeSeatLabelsMoved(labels, new Map([['p-16', { dx: 0, dz: 0 }]])), labels, 'picked up but not moved yet');
  // one seat, or several picked together (3-7): each tag moves as far as its seat is shown moved
  const moved = officeSeatLabelsMoved(labels, new Map([['p-16', { dx: 1.5, dz: -0.5 }], ['p-3', { dx: 1.5, dz: -0.5 }]]));
  assert.deepEqual(moved.map((label) => [label.id, label.x, label.z, label.text, label.mine]), [['p-16', 10.5, 3, '민지', false], ['p-17', 9, 6.5, '배한솔', true]]);
  assert.equal(moved[1], labels[1], 'the others are left as they are');
  assert.deepEqual(labels[0], { id: 'p-16', x: 9, z: 3.5, text: '민지', mine: false }, 'the list that was given is not changed');
  // the stage hands over what it shows moved (the same values it gives movePropTo)
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /this\.syncSeatLabels\(hauled\)/);
  // (what the layer does with that list — the plate moves, its picture is not painted again — is run in tests/officeSeatLabelLayer.test.ts)
});

test('the letters of a tag never get smaller than can be read: a tag grows just as far as it needs, a long name that was squeezed grows more', () => {
  const MIN = 9;
  assert.equal(officeSeatLabelGrow(12.1, MIN), 1, 'the usual size: the picture is the old one');
  assert.equal(officeSeatLabelGrow(9, MIN), 1);
  assert.equal(officeSeatLabelGrow(0, MIN), 1, 'size not known: left alone');
  assert.equal(officeSeatLabelGrow(-3, MIN), 1);
  // stepped back while decorating: half, a quarter of the usual size
  for (const px of [6.05, 3.02, 0.4]) assert.ok(Math.abs(px * officeSeatLabelGrow(px, MIN) - MIN) < 1e-9, String(px));
  // a name squeezed to the width cap (its letters are `fit` times the usual) ends at the same size as a short one — codex found it stayed at 9 × fit
  const usual = 3.02, fit = 0.45;
  assert.ok(Math.abs(usual * fit * officeSeatLabelGrow(usual * fit, MIN) - usual * officeSeatLabelGrow(usual, MIN)) < 1e-9);
  assert.ok(officeSeatLabelGrow(12.1 * fit, MIN) > 1, 'and at the usual size it is brought up to what can be read');
  // (that the layer grows each tag by its own letters is run, not read: tests/officeSeatLabelLayer.test.ts)
});

test('tags of seats side by side do not cover each other: the one that would is raised a step, the rest stay where they were', () => {
  const H = 0.34, STEP = 0.38, GAP = 0.04;
  const box = (u: number, w: number, v = 0): OfficeSeatLabelBox => ({ u, v, w, h: H });
  /** The tags as they end up, and whether any two of them touch. */
  const covers = (boxes: OfficeSeatLabelBox[], levels: number[]) => boxes.some((a, i) => boxes.some((b, j) => {
    if (j <= i) return false;
    const av = a.v + levels[i] * STEP, bv = b.v + levels[j] * STEP;
    return Math.abs(a.u - b.u) < (a.w + b.w) / 2 && av < bv + b.h && bv < av + a.h;
  }));
  // short names (three letters are about 0.6 of a cell): nothing moves — the picture of an office with short names is the old one
  assert.deepEqual(officeSeatLabelLevels([box(0, 0.6), box(1, 0.6), box(2, 0.6)], STEP, GAP), [0, 0, 0]);
  assert.deepEqual(officeSeatLabelLevels([box(0, 1.7), box(2, 1.7)], STEP, GAP), [0, 0], 'desks two cells apart: ten letters still fit');
  assert.deepEqual(officeSeatLabelLevels([], STEP, GAP), []);
  // three stools a cell apart: a short name, six letters, ten letters. Before, the third covered half of the second.
  const stools = [box(5.5, 0.58), box(6.5, 1.13), box(7.5, 1.68)];
  assert.equal(covers(stools, [0, 0, 0]), true, 'this is what was drawn');
  assert.deepEqual(officeSeatLabelLevels(stools, STEP, GAP), [0, 0, 1]);
  assert.equal(covers(stools, officeSeatLabelLevels(stools, STEP, GAP)), false);
  // a whole row of long names goes up and down in turn
  const row = [0, 1, 2, 3, 4, 5].map((u) => box(u, 1.68));
  assert.deepEqual(officeSeatLabelLevels(row, STEP, GAP), [0, 1, 0, 1, 0, 1]);
  assert.equal(covers(row, officeSeatLabelLevels(row, STEP, GAP)), false);
  // the answer belongs to the seats, not to the order they came in
  const shuffled = [row[3], row[0], row[5], row[2], row[4], row[1]];
  assert.deepEqual(officeSeatLabelLevels(shuffled, STEP, GAP), [1, 0, 1, 0, 0, 1]);
  // a tag of the row behind is where the raised one would go: one of them takes the next step, and nothing is covered
  const twoRows = [box(0, 1.68), box(1, 1.68), box(1, 1.68, 0.4)];
  const lifted = officeSeatLabelLevels(twoRows, STEP, GAP);
  assert.equal(covers(twoRows, lifted), false, JSON.stringify(lifted));
  assert.ok(lifted.every((level) => level >= 0 && level < OFFICE_SEAT_LABEL_LEVELS));
  // every step is taken: it stays where it was (as before) instead of flying off
  const full = [box(0, 1, 0), box(0, 1, STEP), box(0, 1, STEP * 2), box(0.5, 1, 0)];
  assert.deepEqual(officeSeatLabelLevels(full, STEP, GAP), [0, 0, 0, 0]);
  // seen from far away the tags are drawn bigger (so that they can still be read): three in a row then take three steps
  const far = stools.map((b) => ({ u: b.u, v: b.v, w: b.w * 3, h: b.h * 3 }));
  assert.deepEqual(officeSeatLabelLevels(far, STEP * 3, GAP), [0, 1, 2]);
});

// ── one list of recent colours ──

test('a colour picked by hand anywhere is offered everywhere: furniture, floor, wall and the pattern\'s second colour share one list', () => {
  const { store, saved } = open();
  // floor: dragged in the colour window, then closed
  store.setRoomColor(0, 'floor', '#101010', true, true);
  store.setRoomColor(0, 'floor', '#111111', true, true);
  assert.deepEqual(store.getState().recentTints, [], 'not while dragging');
  store.setRoomColor(0, 'floor', '#111111', false, true);
  assert.deepEqual(store.getState().recentTints, ['#111111']);
  assert.equal(saved.length, 1);
  // wall: closed without a drag (typed in the window)
  store.setRoomColor(0, 'wall', '#222222', false, true);
  assert.deepEqual(store.getState().recentTints, ['#222222', '#111111']);
  // a swatch (not by hand) is not remembered, and pressing a recent colour does not reorder the list
  store.setRoomColor(0, 'wall', '#ece7dc');
  store.setRoomColor(0, 'floor', '#222222');
  assert.deepEqual(store.getState().recentTints, ['#222222', '#111111']);
  // the late "closed" that brings the colour the room already shows, with no drag before it, is nobody's pick
  store.setRoomColor(0, 'wall', '#ece7dc', false, true);
  assert.deepEqual(store.getState().recentTints, ['#222222', '#111111']);
  // the second colour of the pattern
  store.setRoomPattern(0, { kind: 'check' });
  store.setRoomPattern(0, { second: '#333333' }, true, true);
  store.setRoomPattern(0, { second: '#333333' }, false, true);
  assert.deepEqual(store.getState().recentTints, ['#333333', '#222222', '#111111']);
  store.setRoomPattern(0, { second: '#444444' }, false, false);
  assert.deepEqual(store.getState().recentTints.includes('#444444'), false, 'a recent swatch pressed for the second colour is not a new pick');
  // Esc in the window (the first colour comes again): nothing is remembered, nothing saved
  const before = saved.length;
  store.setRoomColor(0, 'wall', '#555555', true, true);
  store.setRoomColor(0, 'wall', '#ece7dc', true, true);
  assert.deepEqual([saved.length, store.getState().recentTints[0]], [before, '#333333']);
  // a drag ended by something else (another tool) is still a pick
  store.setRoomColor(0, 'wall', '#666666', true, true);
  store.setTool('floor');
  assert.equal(store.getState().recentTints[0], '#666666');
  // furniture joins the same list
  store.setTool('prop');
  store.pointerDown({ x: 9, z: 3.5 }); store.pointerUp();
  store.pickTint('#777777', { custom: true });
  assert.deepEqual(store.getState().recentTints, ['#777777', '#666666', '#333333', '#222222', '#111111']);
  // a colour that is not #rrggbb is never remembered
  store.setRoomColor(0, 'floor', 'red', false, true);
  assert.equal(store.getState().recentTints.includes('red'), false);
  assert.ok(store.getState().recentTints.length <= OFFICE_RECENT_TINTS);
});

test('the list lives in the art file\'s own colours: it is there after a restart, and a colour drawn with joins it', () => {
  const written: OfficeArtLibrary[] = [];
  const art = new OfficeArtStore({ initial: { ...emptyOfficeArtLibrary(), colors: ['#aaaaaa', '#bbbbbb'] }, onCommit: (library) => { written.push(library); } });
  const recent: OfficeRecentColors = { list: () => art.getState().colors, remember: (hex) => art.rememberColor(hex) };
  const { store, heard } = open(officeDefaultDeco(), recent);
  art.subscribe(() => store.syncRecent());
  assert.deepEqual(store.getState().recentTints, ['#aaaaaa', '#bbbbbb'], 'what was saved before is offered at once');

  store.setRoomColor(0, 'floor', '#123456', false, true);
  assert.deepEqual(art.getState().colors, ['#123456', '#aaaaaa', '#bbbbbb']);
  assert.deepEqual(written.at(-1)!.colors, ['#123456', '#aaaaaa', '#bbbbbb'], 'written to the art file');
  assert.deepEqual(store.getState().recentTints, ['#123456', '#aaaaaa', '#bbbbbb']);
  // picking an older one again by hand moves it to the front, once
  const count = written.length;
  store.setRoomColor(0, 'wall', '#bbbbbb', false, true);
  assert.deepEqual(art.getState().colors, ['#bbbbbb', '#123456', '#aaaaaa']);
  assert.equal(written.length, count + 1);
  art.rememberColor('#bbbbbb');
  assert.equal(written.length, count + 1, 'already in front: nothing is written');
  art.rememberColor('#BBBBBB'); art.rememberColor('blue');
  assert.equal(written.length, count + 1, 'only #rrggbb in small letters');
  // a colour used in the pixel editor shows up in the decorating panel
  const told = heard();
  art.noteColor('#0f0f0f');
  assert.deepEqual(store.getState().recentTints, ['#0f0f0f', '#bbbbbb', '#123456', '#aaaaaa']);
  assert.equal(heard(), told + 1, 'the panel hears of it once');
  store.syncRecent();
  assert.equal(heard(), told + 1, 'and not again when nothing changed');
  // a restart: a new pair of stores over what was written
  const art2 = new OfficeArtStore({ initial: clone(written.at(-1)!) });
  const again = open(officeDefaultDeco());
  assert.deepEqual(again.store.getState().recentTints, []);
  // the screen hands the list over right after it makes the store (OfficeView): what is there shows at once
  again.store.setRecent({ list: () => art2.getState().colors, remember: (hex) => art2.rememberColor(hex) });
  assert.deepEqual(again.store.getState().recentTints, ['#0f0f0f', '#bbbbbb', '#123456', '#aaaaaa']);
  // the file keeps twelve, the panel shows the newest six
  for (let i = 0; i < 14; i += 1) art2.rememberColor(`#0000${(i + 16).toString(16)}`);
  again.store.syncRecent();
  assert.equal(art2.getState().colors.length, 12);
  assert.deepEqual(again.store.getState().recentTints, art2.getState().colors.slice(0, OFFICE_RECENT_TINTS));
});

// ── 'show seat names' on this PC ──

test('the seat-name switch is read as off unless it was saved as on, and saving it keeps every other setting', async () => {
  assert.equal(officeSeatNamesFromPrefs(null), false);
  assert.equal(officeSeatNamesFromPrefs({}), false);
  assert.equal(officeSeatNamesFromPrefs({ officeSeatNames: 'yes' }), false);
  assert.equal(officeSeatNamesFromPrefs({ officeSeatNames: true }), true);

  let file: Record<string, unknown> | null = { theme: 'dark', officeView: { tilt: 50, fov: 0 } };
  const bridge = { load: async () => file, save: async (prefs: Record<string, unknown>) => { file = prefs; return true; } };
  assert.equal(await saveOfficeSeatNames(bridge, true, true), true);
  assert.deepEqual(file, { theme: 'dark', officeView: { tilt: 50, fov: 0 }, officeSeatNames: true });
  assert.equal(await saveOfficeSeatNames(bridge, false, true), true);
  assert.equal(file!.officeSeatNames, false);
  // the file was there when the office opened but cannot be read now: do not overwrite the other settings
  const kept = file;
  const broken = { load: async () => null, save: async (prefs: Record<string, unknown>) => { file = prefs; return true; } };
  assert.equal(await saveOfficeSeatNames(broken, true, true), false);
  assert.equal(file, kept);
  // a PC that never had the file gets one with just this
  assert.equal(await saveOfficeSeatNames(broken, true, false), true);
  assert.deepEqual(file, { officeSeatNames: true });
  assert.equal(await saveOfficeSeatNames({ load: async () => { throw new Error('no'); }, save: async () => true }, true), false);
});

test('"open the office at my desk screen" is saved by the same rule: a settings file that was there and cannot be read now is not overwritten', async () => {
  // What was there (found before 1.157.0 went out): the switch on my desk screen wrote `{ ...(read ?? {}), officeStartAtDesk }` —
  // and the read gives null for a file that is not there AND for one that could not be read this once. After one failed read the
  // whole settings file of the app (theme, motion, the office view …) became this one value.
  const before = { theme: 'dark', motionLevel: 'lite', officeView: { tilt: 50, fov: 0 }, officeSeatNames: true };
  let file: Record<string, unknown> | null = { ...before };
  let saves = 0;
  const save = async (prefs: Record<string, unknown>) => { file = prefs; saves += 1; return true; };
  // the file is read: only this value changes
  assert.equal(await saveOfficeStartAtDesk({ load: async () => file, save }, true, true), true);
  assert.deepEqual(file, { ...before, officeStartAtDesk: true });
  assert.equal(await saveOfficeStartAtDesk({ load: async () => file, save }, false, true), true);
  assert.deepEqual(file, { ...before, officeStartAtDesk: false });
  // the file was read when the office opened, and this once it is not: nothing is written, and the caller is told
  const kept = file;
  saves = 0;
  assert.equal(await saveOfficeStartAtDesk({ load: async () => null, save }, true, true), false);
  assert.deepEqual([file, saves], [kept, 0], 'the other settings are still there');
  assert.equal(await saveOfficeStartAtDesk({ load: async () => { throw new Error('no'); }, save }, true, true), false);
  assert.equal(saves, 0);
  // a PC that never had the file gets one with just this; a write that fails says so
  assert.equal(await saveOfficeStartAtDesk({ load: async () => null, save }, true, false), true);
  assert.deepEqual(file, { officeStartAtDesk: true });
  assert.equal(await saveOfficeStartAtDesk({ load: async () => file, save: async () => false }, false, true), false);
  assert.equal(await saveOfficeStartAtDesk({ load: async () => file, save: async () => { throw new Error('no'); } }, false, true), false);
  // the screen writes it through that function with what it saw when the office opened, like the view and the seat names — and
  // nowhere does it write the settings from a bare read (`existing ?? {}` with nothing asked first)
  const view = readFileSync(new URL('../src/features/office/OfficeView.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(view, /void saveOfficeStartAtDesk\(\{ load: loadPreferences, save: savePreferences \}, next, prefsExisted\.current\)\.then\(\(ok\) => \{\n[^\n]*\n\s*if \(ok\) \{ prefsExisted\.current = true; return; \}\n\s*setStartAtDesk\(!next\);\n\s*say\('설정을 저장하지 못했어요\.'\);/);
  assert.doesNotMatch(view, /loadPreferences\(\)\.then\(\(existing\) => savePreferences\(/);
  const lines = view.split('\n');
  const writes = lines.map((line, at) => ({ line, at })).filter(({ line }) => /savePreferences\(\{/.test(line));
  assert.equal(writes.length, 1, 'the one write the screen still does itself (the notes it has seen)');
  for (const { line, at } of writes) assert.equal(lines[at - 1].trim(), 'if (!existing && prefsExisted.current) return false;', `guarded on the line above: ${line.trim()}`);
});

// ── tags that stay readable (round 3, piece 3-8a) ──

test('the tag of the seat I sit on is raised above my head; the tags of empty seats stay where they were', () => {
  const labels = [{ id: 'c1', x: 2.5, z: 3.5, text: '배한솔', mine: true }, { id: 'c2', x: 4.5, z: 3.5, text: '박영희', mine: false }];
  assert.equal(officeSeatLabelsSat(labels, null), labels, 'standing: the very same list (nothing is drawn again)');
  assert.equal(officeSeatLabelsSat(labels, 'sofa-9'), labels, 'a seat without a tag');
  const sat = officeSeatLabelsSat(labels, 'c2');
  assert.deepEqual(sat, [labels[0], { ...labels[1], lift: OFFICE_SEAT_LABEL_SIT_LIFT }]);
  assert.equal(sat[0], labels[0]);
  assert.ok(OFFICE_SEAT_LABEL_SIT_LIFT > 0.15 && OFFICE_SEAT_LABEL_SIT_LIFT <= 0.5, 'clear of the head, still by the seat');
  // the stage raises it when I sit and lowers it when I stand (also when the test handle puts me somewhere)
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /list = officeSeatLabelsSat\(list, this\.seatId\);/);
  assert.match(stage, /private sit\(seat: OfficeSeat\): void \{[\s\S]{0,400}?this\.syncSeatLabels\(\);\r?\n\s*this\.wake\(\);/);
  assert.match(stage, /private standUp\(\): void \{[\s\S]{0,700}?this\.syncSeatLabels\(\);\r?\n\s*this\.wake\(\);/);
  // the layer puts the lift into both the place and the overlap rule (a raised tag must not land on its neighbour unseen)
  const render = readFileSync(new URL('../src/features/office/render/officeSeatLabels.ts', import.meta.url), 'utf8');
  assert.match(render, /plate\.up \+ plate\.lift \+ plate\.h \* grows\[index\] \* plate\.tail/);
  assert.match(render, /addScaledVector\(up, plate\.up \+ plate\.lift \+ levels\[index\] \* step \+ plate\.h \* grow \/ 2\)/);
  assert.match(render, /if \(plate\.lift !== lift\) \{ plate\.lift = lift; changed = true; \}/);
});

test('long names seen from far away do not pile up: more steps while the tags are drawn bigger, and with no free step the one that covers least', () => {
  const H = 0.34, STEP = 0.38, GAP = 0.04;
  const box = (u: number, w: number, v = 0): OfficeSeatLabelBox => ({ u, v, w, h: H });
  /** how much of the tags lies under another one */
  const covered = (boxes: OfficeSeatLabelBox[], levels: number[], step: number) => {
    let area = 0;
    boxes.forEach((a, i) => boxes.forEach((b, j) => {
      if (j <= i) return;
      const av = a.v + levels[i] * step, bv = b.v + levels[j] * step;
      const across = Math.min(a.u + a.w / 2, b.u + b.w / 2) - Math.max(a.u - a.w / 2, b.u - b.w / 2), tall = Math.min(av + a.h, bv + b.h) - Math.max(av, bv);
      if (across > 1e-9 && tall > 1e-9) area += across * tall;
    }));
    return area;
  };
  // stepped right back, the tags are three times their size: six desks in a row, a cell apart, each name five cells wide
  const far = [0, 1, 2, 3, 4, 5].map((u) => ({ u, v: 0, w: 1.68 * 3, h: H * 3 }));
  const three = officeSeatLabelLevels(far, STEP * 3, GAP);
  assert.ok(covered(far, three, STEP * 3) > 1, 'three steps: the rest lie on one another (this is what was drawn)');
  const six = officeSeatLabelLevels(far, STEP * 3, GAP, OFFICE_SEAT_LABEL_LEVELS_FAR);
  assert.deepEqual(six, [0, 1, 2, 3, 4, 5]);
  assert.equal(covered(far, six, STEP * 3), 0);
  assert.ok(OFFICE_SEAT_LABEL_LEVELS_FAR > OFFICE_SEAT_LABEL_LEVELS && OFFICE_SEAT_LABEL_LEVELS_FAR <= 8, 'a tag is never flung far from its seat');
  // no step is free: not back to where it started whatever is there — the step where the least of it is covered
  const crowded = [box(0, 2, 0), box(0.2, 2, STEP), box(-0.7, 2, STEP * 2), box(1, 2, 0)];
  const levels = officeSeatLabelLevels(crowded, STEP, GAP);
  assert.deepEqual(levels, [0, 0, 0, 2], 'the last one: under it at step 0 and 1 is a whole name, at step 2 less than half of one');
  assert.ok(covered(crowded, levels, STEP) < covered(crowded, [0, 0, 0, 0], STEP));
  // (when every step covers the same, it stays where it was — the older test above)
  // the layer asks for the extra steps only while it draws the tags bigger; close up nothing changes
  const render = readFileSync(new URL('../src/features/office/render/officeSeatLabels.ts', import.meta.url), 'utf8');
  assert.match(render, /\}\)\), step, undefined, far > 1 \? OFFICE_SEAT_LABEL_LEVELS_FAR : OFFICE_SEAT_LABEL_LEVELS\);/);
});

test('seen together: a seat shows its owner\'s name, a written name comes first, and an account that is gone shows nothing', () => {
  const seat = (id: string, x: number, tag?: { name?: string; owner?: string }) => ({ id, kind: 'chair', x, z: 2, rot: 0 as const, ...(tag ? { seat: tag } : {}) });
  const props = [seat('a', 0, { owner: 'u-1' }), seat('b', 2, { owner: 'u-2' }), seat('c', 4, { name: '회의용', owner: 'u-3' }), seat('d', 6, { name: '손님 자리' }), seat('e', 8, { owner: 'gone' }), seat('f', 10)];
  const names: Record<string, string> = { 'u-1': ' 김가나 ', 'u-2': '이다라', 'u-3': '박마바' };
  const labels = officeSeatLabelsFor(props, 'u-2', (id) => names[id]);
  assert.deepEqual(labels.map(({ id, text, mine }) => [id, text, mine]), [['a', '김가나', false], ['b', '이다라', true], ['c', '회의용', false], ['d', '손님 자리', false]]);
  // where a tag stands is where it always stood
  const alone = officeSeatLabels(props, 'b', '이다라');
  assert.deepEqual(labels.find((label) => label.id === 'b'), alone.find((label) => label.id === 'b'));
  assert.deepEqual(officeSeatLabelsFor(props, 'nobody', () => null).map((label) => [label.id, label.mine]), [['c', false], ['d', false]]);
  const long = officeSeatLabelsFor([seat('a', 0, { owner: 'u' })], 'u', () => '가'.repeat(80))[0].text;
  assert.equal([...long].length, OFFICE_SEAT_NAME_MAX, 'cut like a written one');
});

test('seat names are off for the owner and on for a guest until they choose for themselves', () => {
  for (const unset of [null, undefined, {}, { officeSeatNames: 'yes' }]) assert.deepEqual([officeSeatNamesShown(unset, true), officeSeatNamesShown(unset, false)], [false, true]);
  for (const owner of [true, false]) assert.deepEqual([true, false].map((officeSeatNames) => officeSeatNamesShown({ officeSeatNames }, owner)), [true, false]);
});
