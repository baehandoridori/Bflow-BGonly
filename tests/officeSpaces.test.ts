import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { DataTexture, Object3D } from 'three';
import { DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, parseOfficeLayout, parseOfficeRoomKind, parseOfficeSavedLayout } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeRoom, OfficeWallItem } from '../src/shared/officeLayout.ts';
import { officeDecoRoomColor, officeDecoRoomIsTerrace, officeDecoRoomKind, officeDecoRoomPattern } from '../src/features/office/domain/officeDeco.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { officeFloorLookKey, officeRoomsSameShape } from '../src/features/office/domain/officeFloorArt.ts';
import { OFFICE_GAS_STEP, OFFICE_SKY_FLOW, OfficeGas, officeFart } from '../src/features/office/domain/officeGas.ts';
import { buildOfficeGrid, officeNearestFree, officeRoomAt } from '../src/features/office/domain/officeGrid.ts';
import { officeBoardInReach, officeFAction, officeFPrompt, officeNearerOnWall } from '../src/features/office/domain/officeInteract.ts';
import type { OfficeFState } from '../src/features/office/domain/officeInteract.ts';
import { createOfficeWalker, officeWalkerBusy, sendOfficeWalker, stepOfficeWalker } from '../src/features/office/domain/officeMove.ts';
import {
  OFFICE_INDOOR, OFFICE_PORTAL_REACH, OFFICE_PORTAL_TWIN, officeGasCellShown, officePersonShown, officePortalInReach, officePortalWay, officePortals, officeSpaceAt, officeSpaceBounds,
  officeNearestFreeShown, officeOffRail, officeSpaceDoorNear, officeSpaceDoors, officeSpaceName, officeSpaceOfRoom, officeSpaceOutdoor, officeSpaceShown, officeSpaces, officeWallLooksShown,
} from '../src/features/office/domain/officeSpaces.ts';
import { officeTurnPoint, officeTurnedRoom } from '../src/features/office/domain/officeTurn.ts';
import type { OfficeTurn } from '../src/features/office/domain/officeTurn.ts';
import { officeWallLooks } from '../src/features/office/domain/officeWallSkins.ts';
import { officeWallPlan } from '../src/features/office/domain/officeWalls.ts';
import { OFFICE_DEFAULT_PALETTE, officeArtFromPalette } from '../src/features/office/domain/officeSprite.ts';
import { checkOffice } from './helpers/officeInvariants.ts';
import { assertReleasedReadLayoutByVersion } from './helpers/officeReleased.ts';
import { createProbeScene, probeOffice, sceneWalls } from './helpers/officeSpaceProbe.ts';

// 3차 3-2 — the terrace. A room can be 'outdoors' (`kind: 'terrace'`): from indoors it is not drawn (only the door to it), and out
// there the inside is not drawn. These tests pin the rules (domain/officeSpaces.ts), what the gas does with them, that the scene
// switches by showing and hiding (never by rebuilding), and that files stay readable both ways.

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const room = (id: string, rects: Array<[number, number, number, number]>, more: Partial<OfficeRoom> = {}): OfficeRoom =>
  ({ id, name: id, rects: rects.map(([x, z, w, d]) => ({ x, z, w, d })), floor: '#8a6f5a', wall: '#cfc8ba', ...more });
const TERRACE = { kind: 'terrace' as const };
const terraceDoor = (id: string, side: OfficeWallItem['side'], line: number, from: number): OfficeWallItem => ({ id, kind: 'terrace', side, line, from, to: from + 1.5, y0: 0, y1: 2.4 });
const layoutOf = (rooms: OfficeRoom[], wallItems: OfficeWallItem[] = []): OfficeLayout => ({ version: 1, rooms, wallItems, props: [], spawn: { x: 2.5, z: 2.5, dir: 'U' } });

/**
 * The shape Hansol has: the office, one empty row, then a long thin room below it — which is the terrace. The office's south wall
 * carries one terrace door that looks straight at it.
 */
const APART = () => layoutOf(
  [room('in', [[0, 0, 12, 6]]), room('out', [[0, 7, 12, 2]], { ...TERRACE, floor: '#5d7a63', wall: '#d9cfa8' })],
  [terraceDoor('terrace-1', 'S', 6, 4)],
);
/** The terrace right against the office: an ordinary door in the wall between them. */
const TOUCHING = () => layoutOf(
  [room('in', [[0, 0, 8, 5]]), room('out', [[0, 5, 8, 3]], TERRACE)],
  [{ id: 'door-1', kind: 'door', side: 'N', line: 5, from: 3, to: 4, y0: 0, y1: 2.2 }],
);
const hansol = () => JSON.parse(readFileSync(new URL('./fixtures/office/layout-split-rooms-2026-12.json', import.meta.url), 'utf8')) as { version: number; layout: OfficeLayout; mySeat: string | null };
const random = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

// ─── the saved shape ───

test('a room\'s kind is one optional word: only "terrace" is kept, anything else drops that field alone, and no default is written', () => {
  assert.equal(parseOfficeRoomKind('terrace'), 'terrace');
  for (const wrong of [undefined, null, '', 'indoor', 'Terrace', 1, true, {}, ['terrace']]) assert.equal(parseOfficeRoomKind(wrong), undefined);
  const file = clone(DEFAULT_OFFICE_LAYOUT) as unknown as Record<string, any>;
  file.rooms[0].kind = 'terrace';
  const read = parseOfficeLayout(file);
  assert.ok(read);
  assert.equal(read.rooms[0].kind, 'terrace');
  assert.deepEqual(Object.keys(read.rooms[0]).at(-1), 'kind', 'the new key comes last: everything before it is where it was');
  for (const wrong of ['indoor', 'garden', 7, null]) {
    const bad = clone(file);
    bad.rooms[0].kind = wrong;
    const kept = parseOfficeLayout(bad);
    assert.ok(kept, `${wrong}: the file is still read`);
    assert.equal('kind' in kept.rooms[0], false);
    assert.deepEqual(kept, parseOfficeLayout(DEFAULT_OFFICE_LAYOUT), `${wrong}: nothing else is lost`);
  }
  // an indoor room is a room with no kind at all — a file from before this version, read and saved again, is the same bytes
  for (const old of [{ version: 1, layout: clone(DEFAULT_OFFICE_LAYOUT), mySeat: DEFAULT_OFFICE_MY_SEAT }, hansol()]) {
    const text = JSON.stringify(old);
    const read = parseOfficeSavedLayout(JSON.parse(text));
    assert.ok(read);
    assert.equal(JSON.stringify(read), text);
    // and no room of what was read, nor of what is written from it, has a `kind` key at all — looked at in the result itself
    // (a door on the wall may be of kind 'terrace' in the same file: that is a wall item, and says nothing of the rooms)
    const written = JSON.parse(JSON.stringify(read)) as { layout: { rooms: Array<Record<string, unknown>> } };
    assert.equal(written.layout.rooms.length, old.layout.rooms.length);
    assert.ok(written.layout.rooms.length > 0);
    for (const one of [...read.layout.rooms, ...written.layout.rooms]) assert.equal('kind' in one, false, `${String(one.id)}: no room read from an old file has a kind`);
  }
  // (the check above can fail: the same look at a file that has a terrace room finds the key)
  const withTerrace = parseOfficeSavedLayout({ version: 1, layout: file, mySeat: null });
  assert.ok(withTerrace);
  assert.deepEqual(withTerrace.layout.rooms.map((one) => 'kind' in one), withTerrace.layout.rooms.map((_, at) => at === 0));
});

test('released versions read a file with a terrace room and the outdoor floors: the versions before 1.157.0 drop the room\'s kind and the pattern they do not know, and nothing else (1.157.0 keeps them)', () => {
  const file = { version: 1, layout: clone(APART()), mySeat: null };
  (file.layout.rooms[1] as OfficeRoom).pattern = { kind: 'deck', second: '#3a2c20', size: 3 };
  (file.layout.rooms[0] as OfficeRoom).pattern = { kind: 'paver' };
  const saved = parseOfficeSavedLayout(file);
  assert.ok(saved);
  assert.equal(saved.layout.rooms[1].kind, 'terrace');
  assert.deepEqual(saved.layout.rooms[1].pattern, { kind: 'deck', second: '#3a2c20', size: 3 });
  const bare = clone(saved) as Record<string, any>;
  for (const one of bare.layout.rooms) { delete one.kind; delete one.pattern; }
  // to a version before 1.157.0 the terrace is an ordinary room with wooden planks, and the door on the south wall an ordinary
  // terrace door. 1.157.0 is the first that knows the kind and the two floors: it reads the file whole.
  for (const { version, read, before1157 } of assertReleasedReadLayoutByVersion(saved, 'a terrace')) assert.deepEqual(read, before1157 ? bare : saved, `v${version}`);
  // the same on the layout Hansol saved, with one of his rooms turned into a terrace
  const his = hansol();
  his.layout.rooms[1].kind = 'terrace';
  his.layout.rooms[1].pattern = { kind: 'deck' };
  const mine = parseOfficeSavedLayout(his);
  assert.ok(mine);
  const stripped = clone(mine) as Record<string, any>;
  delete stripped.layout.rooms[1].kind; delete stripped.layout.rooms[1].pattern;
  for (const { version, read, before1157 } of assertReleasedReadLayoutByVersion(mine, 'the December layout with a terrace')) assert.deepEqual(read, before1157 ? stripped : mine, `v${version}`);
  // and what a released version saves again (the kind gone) is read here as an ordinary room
  assert.equal(parseOfficeSavedLayout(stripped)?.layout.rooms[1].kind, undefined);
});

// ─── spaces ───

test('spaces: indoors is one space, terraces that share a wall are one more, and one function says what is drawn', () => {
  const none = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  assert.deepEqual(officeSpaces(none), { ofRoom: [OFFICE_INDOOR], count: 1 });
  const apart = buildOfficeGrid(APART()), spaces = officeSpaces(apart);
  assert.deepEqual(spaces, { ofRoom: [0, 1], count: 2 });
  assert.equal(officeSpaceOutdoor(0), false);
  assert.equal(officeSpaceOutdoor(1), true);
  assert.deepEqual([officeSpaceName(0), officeSpaceName(1)], ['실내', '테라스']);
  assert.deepEqual([officeSpaceAt(apart, spaces, 3.2, 2.9), officeSpaceAt(apart, spaces, 3.2, 8.1), officeSpaceAt(apart, spaces, 3.2, 6.5), officeSpaceAt(apart, spaces, -4, 0)], [0, 1, -1, -1]);
  assert.deepEqual([officeSpaceOfRoom(spaces, 0), officeSpaceOfRoom(spaces, 1), officeSpaceOfRoom(spaces, -1)], [0, 1, -1]);
  // two terraces against each other are one place to be; a third one somewhere else is another
  const three = buildOfficeGrid(layoutOf([
    room('in', [[0, 0, 6, 4]]), room('t1', [[0, 6, 3, 2]], TERRACE), room('hall', [[8, 0, 3, 4]]), room('t2', [[3, 6, 3, 2]], TERRACE), room('t3', [[12, 0, 2, 2]], TERRACE),
  ]));
  assert.deepEqual(officeSpaces(three), { ofRoom: [0, 1, 0, 1, 2], count: 3 });
  // the one rule: the same space, or nobody choosing (decorating), or a thing that stands in no space
  for (const [view, space, shown] of [[null, 0, true], [null, 1, true], [0, 0, true], [0, 1, false], [1, 0, false], [1, 1, true], [0, -1, true], [1, -1, true], [2, 1, false]] as const) {
    assert.equal(officeSpaceShown(view, space), shown, `view ${view}, space ${space}`);
  }
  // a person is drawn by the same rule, from where they stand
  assert.equal(officePersonShown(apart, spaces, 0, { x: 3, z: 3 }), true);
  assert.equal(officePersonShown(apart, spaces, 0, { x: 3, z: 8 }), false);
  assert.equal(officePersonShown(apart, spaces, 1, { x: 3, z: 8 }), true);
  assert.equal(officePersonShown(apart, spaces, 1, { x: 3, z: 3 }), false);
  assert.equal(officePersonShown(apart, spaces, null, { x: 3, z: 8 }), true);
  // the camera stays inside the space that is shown
  assert.deepEqual(officeSpaceBounds(apart, spaces, 0), { x0: 0, z0: 0, x1: 12, z1: 6 });
  assert.deepEqual(officeSpaceBounds(apart, spaces, 1), { x0: 0, z0: 7, x1: 12, z1: 9 });
  assert.equal(officeSpaceBounds(apart, spaces, 2), null);
  // …and one cell past a door that leads out of it, so the door is not at the very edge of the screen
  const ways = officePortals(apart, APART().wallItems, spaces);
  assert.deepEqual(officeSpaceBounds(apart, spaces, 0, ways), { x0: 0, z0: 0, x1: 12, z1: 7 });
  assert.deepEqual(officeSpaceBounds(apart, spaces, 1, ways), { x0: 0, z0: 6, x1: 12, z1: 9 });
});

// ─── the door between two rooms that do not touch ───

test('a terrace door that looks straight at another space, up to three empty cells away, is the way there: one saved door, a twin that is only drawn', () => {
  const layout = APART(), grid = buildOfficeGrid(layout), ways = officePortals(grid, layout.wallItems);
  assert.equal(ways.length, 1);
  const way = ways[0];
  assert.deepEqual([way.id, way.room, way.otherRoom, way.space, way.otherSpace], ['terrace-1', 0, 1, 0, 1]);
  assert.deepEqual(way.twin, { id: `terrace-1${OFFICE_PORTAL_TWIN}`, kind: 'terrace', side: 'N', line: 7, from: 4, to: 5.5, y0: 0, y1: 2.4 });
  assert.deepEqual([way.near, way.far], [{ x: 4.75, z: 5.5 }, { x: 4.75, z: 7.5 }]);
  // the twin is not in the layout, and its id is none the decorating panel ever gives (those are "kind-number")
  assert.equal(layout.wallItems.length, 1);
  assert.equal(/^[a-z]+-\d+$/.test(way.twin!.id), false);
  // out and back: to the middle of a cell in front of the other door, turned away from it
  const out = officePortalWay(grid, way, { x: 4.6, z: 5.4 });
  assert.deepEqual(out && [out.from, out.to, out.toRoom, out.toSpace, out.dir], [{ x: 4.75, z: 5.5 }, { x: 4.5, z: 7.5 }, 1, 1, 'D']);
  const back = officePortalWay(grid, way, { x: 4.5, z: 7.5 });
  assert.deepEqual(back && [back.from, back.to, back.toRoom, back.toSpace, back.dir], [{ x: 4.75, z: 7.5 }, { x: 4.5, z: 5.5 }, 0, 0, 'U']);
  assert.equal(officePortalWay(grid, way, { x: 4.5, z: 6.5 }), null, 'standing on no floor');
  // F reaches it from the cells in front of the door, on either side, and not from across the room
  assert.equal(officePortalInReach(grid, ways, { x: 4.5, z: 5.5 })?.toSpace, 1);
  assert.equal(officePortalInReach(grid, ways, { x: 5.5, z: 5.0 })?.toSpace, 1);
  assert.equal(officePortalInReach(grid, ways, { x: 4.5, z: 8.2 })?.toSpace, 0);
  assert.equal(officePortalInReach(grid, ways, { x: 9, z: 5.5 }), null);
  assert.equal(officePortalInReach(grid, ways, { x: 4.5, z: 2 }), null);
  // the far side is blocked by furniture: one lands on the nearest free cell of that room, and with the room full there is no way
  const full = buildOfficeGrid(layout, [{ x0: 4, z0: 7, x1: 6, z1: 8 }]);
  assert.deepEqual(officePortalWay(full, way, { x: 4.5, z: 5.5 })?.to, { x: 4.5, z: 8.5 });
  assert.equal(officePortalWay(buildOfficeGrid(layout, [{ x0: 0, z0: 7, x1: 12, z1: 9 }]), way, { x: 4.5, z: 5.5 }), null);
});

test('what does not make a way: the same space, too far, a door that sees only part of the other room, or something else hung on the far wall', () => {
  const door = terraceDoor('terrace-1', 'S', 6, 4);
  const count = (rooms: OfficeRoom[], items: OfficeWallItem[] = [door]) => officePortals(buildOfficeGrid(layoutOf(rooms, items)), items).length;
  const inside = room('in', [[0, 0, 12, 6]]);
  assert.equal(count([inside, room('out', [[0, 7, 12, 2]], TERRACE)]), 1);
  assert.equal(count([inside, room('out', [[0, 7, 12, 2]])]), 0, 'two indoor rooms: a terrace door between them is a vent as before');
  assert.equal(count([room('in', [[0, 0, 12, 6]], TERRACE), room('out', [[0, 7, 12, 2]], TERRACE)]), 1, 'two terraces that do not touch are two spaces: a door between them is a way too');
  for (let gap = 1; gap <= OFFICE_PORTAL_REACH + 1; gap++) {
    assert.equal(count([inside, room('out', [[0, 6 + gap, 12, 2]], TERRACE)]), gap <= OFFICE_PORTAL_REACH ? 1 : 0, `${gap} empty rows`);
  }
  assert.equal(count([inside, room('out', [[5, 7, 7, 2]], TERRACE)]), 0, 'the door (x 4 to 5.5) is only half in front of the terrace');
  const twinSpot: OfficeWallItem = { id: 'window-1', kind: 'window', side: 'N', line: 7, from: 5, to: 6.5, y0: 1.05, y1: 2.4 };
  assert.equal(count([inside, room('out', [[0, 7, 12, 2]], TERRACE)], [door, twinSpot]), 0, 'a window where the twin would be');
  // a terrace door already there on the far wall is the twin: nothing more is drawn, and each of the two is a way
  const both = [door, terraceDoor('terrace-2', 'N', 7, 4)];
  const ways = officePortals(buildOfficeGrid(layoutOf([inside, room('out', [[0, 7, 12, 2]], TERRACE)], both)), both);
  assert.deepEqual(ways.map((way) => [way.id, way.twin, way.space, way.otherSpace]), [['terrace-1', null, 0, 1], ['terrace-2', null, 1, 0]]);
  // on every side of the building
  for (const [side, line, rects] of [['N', 0, [0, -3, 12, 2]], ['W', 0, [-3, 0, 2, 6]], ['E', 12, [13, 0, 2, 6]]] as const) {
    const item = terraceDoor('t', side, line, 2);
    const list = officePortals(buildOfficeGrid(layoutOf([inside, room('out', [[...rects]], TERRACE)], [item])), [item]);
    assert.equal(list.length, 1, side);
    assert.equal(list[0].twin?.side, { N: 'S', W: 'E', E: 'W' }[side], side);
  }
});

test('seen from any of the four sides it is the same door: the room turned and then asked gives the turned answer', () => {
  const layout = APART(), grid = buildOfficeGrid(layout), [way] = officePortals(grid, layout.wallItems);
  for (const turn of [1, 2, 3] as OfficeTurn[]) {
    const seen = officeTurnedRoom(grid, layout.wallItems, turn), ways = officePortals(seen.grid, seen.wallItems);
    assert.equal(ways.length, 1, `turn ${turn}`);
    assert.deepEqual(officeSpaces(seen.grid), officeSpaces(grid), `turn ${turn}: the rooms keep their kind`);
    const near = officeTurnPoint(turn, way.near.x, way.near.z), far = officeTurnPoint(turn, way.far.x, way.far.z);
    assert.ok(Math.hypot(ways[0].near.x - near.x, ways[0].near.z - near.z) < 1e-9 && Math.hypot(ways[0].far.x - far.x, ways[0].far.z - far.z) < 1e-9, `turn ${turn}`);
    // the railing stands on the same edges, turned
    const rails = [...officeWallLooksShown(seen.grid, seen.wallItems, undefined).values()].filter((look) => look.kind === 'rail').length;
    assert.equal(rails, [...officeWallLooksShown(grid, layout.wallItems, undefined).values()].filter((look) => look.kind === 'rail').length, `turn ${turn}`);
  }
});

// ─── how a terrace looks ───

test('a terrace\'s outer edge is a railing unless it was painted, something hangs there, or it faces the building; nothing of it is saved', () => {
  const layout = APART(), grid = buildOfficeGrid(layout), [way] = officePortals(grid, layout.wallItems);
  const items = [...layout.wallItems, way.twin!];
  const looks = officeWallLooksShown(grid, items, undefined);
  const rails = [...looks.entries()].filter(([, look]) => look.kind === 'rail').map(([key]) => key).sort();
  const expected = [...Array.from({ length: 12 }, (_, x) => `h:9:${x}`), 'v:0:7', 'v:0:8', 'v:12:7', 'v:12:8'].sort();
  assert.deepEqual(rails, expected, 'south, west and east: railing. north (facing the office one row away): the building\'s wall');
  assert.equal([...looks.keys()].some((key) => key.startsWith('h:7:')), false);
  // the office's own walls are untouched
  assert.equal([...looks.keys()].some((key) => key.startsWith('h:0:') || key.startsWith('h:6:')), false);
  // painted edges stay as painted (glass here), and painting does not turn the rest into anything else
  const skins: OfficeLayout['wallSkins'] = [{ dir: 'h', line: 9, from: 2, to: 5, kind: 'glass', dim: 2 }];
  const painted = officeWallLooksShown(grid, items, skins);
  assert.deepEqual([2, 3, 4].map((x) => painted.get(`h:9:${x}`)?.kind), ['glass', 'glass', 'glass']);
  assert.deepEqual([1, 5].map((x) => painted.get(`h:9:${x}`)?.kind), ['rail', 'rail']);
  // a window on the railing side: that cell is a wall again (a window needs one)
  const windowed = officeWallLooksShown(grid, [...items, { id: 'w', kind: 'window', side: 'S', line: 9, from: 6, to: 8, y0: 1.05, y1: 2.4 }], undefined);
  assert.deepEqual([5, 6, 7, 8].map((x) => windowed.get(`h:9:${x}`)?.kind), ['rail', undefined, undefined, 'rail']);
  // a terrace far from any building is railed all round; with no terrace the answer is the painted map and nothing more
  const alone = buildOfficeGrid(layoutOf([room('in', [[0, 0, 4, 4]]), room('out', [[10, 10, 3, 2]], TERRACE)]));
  assert.equal([...officeWallLooksShown(alone, [], undefined).values()].filter((look) => look.kind === 'rail').length, 10);
  const plain = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  assert.deepEqual([...officeWallLooksShown(plain, DEFAULT_OFFICE_LAYOUT.wallItems, skins)], [...officeWallLooks(skins)]);
  // the wall plan stands the railing where the looks say (and the file has no wallSkins at all)
  const plan = officeWallPlan(grid, items, layout.wallSkins);
  const railed = plan.pieces.filter((piece) => piece.skins.some((skin) => skin.kind === 'rail'));
  assert.ok(railed.length >= 3, `${railed.length} pieces carry a railing`);
  for (const piece of railed) assert.equal(piece.run.room, 1, 'only the terrace');
  assert.equal(layout.wallSkins, undefined);
});

test('a small thing laid on a terrace floor keeps one cell off the railing (nearer, the railing hides it): from any side; other walls, the office, and a terrace too narrow for it keep it where it fell', () => {
  const off = (layout: OfficeLayout, x: number, z: number, solids: Parameters<typeof buildOfficeGrid>[1] = []) => { const grid = buildOfficeGrid(layout, solids), at = officeOffRail(grid, officeWallLooksShown(grid, layout.wallItems, layout.wallSkins), { x, z }); return [at.x, at.z]; };
  const wide = layoutOf([room('in', [[0, 0, 12, 6]]), room('out', [[0, 7, 12, 4]], TERRACE)], [terraceDoor('terrace-1', 'S', 6, 4)]);
  assert.deepEqual([off(wide, 5, 10.6), off(wide, 0.3, 9), off(wide, 11.8, 10.9)], [[5, 10], [1, 9], [11, 10]], 'south, west, the south-east corner');
  assert.deepEqual([off(wide, 5, 9.9), off(wide, 5, 7.2), off(wide, 5, 5.8)], [[5, 9.9], [5, 7.2], [5, 5.8]], 'far enough; the building\'s wall; indoors');
  assert.deepEqual(off({ ...wide, wallSkins: [{ dir: 'h', line: 11, from: 0, to: 12, kind: 'glass', dim: 2 }] }, 5, 10.6), [5, 10.6], 'glass is no railing');
  const narrow = layoutOf([room('in', [[0, 0, 12, 6]]), room('out', [[0, 8, 12, 1]], TERRACE)]);
  assert.deepEqual(off(narrow, 5, 8.6), [5, 8.6], 'a terrace one cell deep has no such spot');
});

test('turning a room into a terrace changes its kind and nothing the owner chose: colours and pattern stay, a bare floor gets the deck, and it goes back cleanly', () => {
  const start: OfficeDeco = { layout: APART(), mySeat: null };
  const indoor = officeDecoRoomKind(start, 1, false);
  assert.equal(indoor.layout.rooms[1].kind, undefined);
  assert.equal(officeDecoRoomIsTerrace(start, 1), true);
  assert.equal(officeDecoRoomIsTerrace(indoor, 1), false);
  // a room with no pattern: the deck is laid (it is the default look of a terrace), in the room's own colour
  const made = officeDecoRoomKind(indoor, 1, true);
  assert.deepEqual(made.layout.rooms[1], { ...indoor.layout.rooms[1], pattern: { kind: 'deck' }, kind: 'terrace' });
  assert.deepEqual([made.layout.rooms[1].floor, made.layout.rooms[1].wall], ['#5d7a63', '#d9cfa8']);
  assert.equal(made.layout.rooms[1].rects, indoor.layout.rooms[1].rects, 'the floor itself is the same object: nothing is rebuilt for it');
  assert.equal(made.layout.rooms[0], indoor.layout.rooms[0]);
  assert.equal(officeDecoRoomKind(made, 1, true), made, 'already a terrace');
  // and back: the untouched deck goes with it, so the room is exactly what it was
  assert.deepEqual(officeDecoRoomKind(made, 1, false), indoor);
  // a chosen pattern and chosen colours are never overwritten, either way
  const chosen = officeDecoRoomColor(officeDecoRoomPattern(indoor, 1, { kind: 'check', second: '#223344', size: 3 }), 1, 'floor', '#445566');
  const chosenOut = officeDecoRoomKind(chosen, 1, true);
  assert.deepEqual(chosenOut.layout.rooms[1].pattern, { kind: 'check', second: '#223344', size: 3 });
  assert.equal(chosenOut.layout.rooms[1].floor, '#445566');
  assert.deepEqual(officeDecoRoomKind(chosenOut, 1, false), chosen);
  // a deck the owner tuned is theirs: it stays when the room goes back indoors
  const tuned = officeDecoRoomPattern(made, 1, { size: 3 });
  assert.deepEqual(officeDecoRoomKind(tuned, 1, false).layout.rooms[1].pattern, { kind: 'deck', size: 3 });
  // the kind survives the other room edits (colour, pattern)
  assert.equal(officeDecoRoomColor(made, 1, 'wall', '#aabbcc').layout.rooms[1].kind, 'terrace');
  assert.equal(officeDecoRoomPattern(made, 1, { kind: 'paver' }).layout.rooms[1].kind, 'terrace');
  assert.equal(officeDecoRoomKind(start, 9, true), start, 'no such room');
  // the kind is part of the room's shape for the stage: walls (railings) are rebuilt when it changes, not for a colour
  assert.equal(officeRoomsSameShape(indoor.layout.rooms, made.layout.rooms), false);
  assert.equal(officeRoomsSameShape(made.layout.rooms, officeDecoRoomColor(made, 1, 'floor', '#101010').layout.rooms), true);
  assert.notEqual(officeFloorLookKey(made.layout.rooms[1]), officeFloorLookKey(indoor.layout.rooms[1]));
});

test('the panel\'s switch: one step in the history, saved once, undone and redone, and nothing when one may not decorate', () => {
  const initial: OfficeDeco = { layout: { ...APART(), rooms: APART().rooms.map(({ kind: _kind, ...bare }) => bare) }, mySeat: null };
  const saved: OfficeDeco[] = [];
  const store = new OfficeDecoStore({ initial, canEdit: true, onCommit: (deco) => { saved.push(deco); } });
  store.setOn(true);
  assert.equal(store.setRoomKind(1, true), true);
  assert.equal(store.getState().deco.layout.rooms[1].kind, 'terrace');
  assert.match(store.getState().edit.message, /^out: 테라스로 바꿨어요/);
  assert.equal(saved.length, 1);
  assert.equal(store.setRoomKind(1, true), false, 'already so: no second step');
  assert.equal(saved.length, 1);
  store.undo();
  assert.deepEqual(store.getState().deco.layout, initial.layout);
  store.redo();
  assert.equal(store.getState().deco.layout.rooms[1].kind, 'terrace');
  assert.equal(store.setRoomKind(1, false), true);
  assert.deepEqual(store.getState().deco.layout, initial.layout);
  // the file that is written is read back the same
  const written = { version: 1, layout: saved[0].layout, mySeat: null };
  assert.deepEqual(parseOfficeSavedLayout(JSON.parse(JSON.stringify(written))), written);
  const locked = new OfficeDecoStore({ initial, canEdit: false });
  locked.setOn(true);
  assert.equal(locked.setRoomKind(1, true), false);
});

test('decorating from the terrace opens the outdoor furniture first; from indoors the group one had open comes back', () => {
  const store = new OfficeDecoStore({ initial: { layout: APART(), mySeat: null }, canEdit: true });
  let at: { x: number; z: number } | null = { x: 3, z: 3 };
  store.setHere(() => at);
  store.setOn(true);
  const before = store.getState().group;
  assert.notEqual(before, 'outdoor');
  store.setOn(false);
  at = { x: 3, z: 8 };
  store.setOn(true);
  assert.equal(store.getState().group, 'outdoor');
  store.setOn(false);
  at = { x: 3, z: 3 };
  store.setOn(true);
  assert.equal(store.getState().group, before, 'back indoors: what was open before');
  // a group one opened oneself out there is kept
  store.setOn(false); at = { x: 3, z: 8 }; store.setOn(true);
  store.openGroup('rest');
  store.setOn(false); at = { x: 3, z: 3 }; store.setOn(true);
  assert.equal(store.getState().group, 'rest');
  store.setOn(false); at = null; store.setOn(true);
  assert.equal(store.getState().group, 'rest', 'nobody standing anywhere: nothing changes');
});

// ─── walking and F ───

test('walking: nothing about the terrace changes where one can walk — a gap is not crossed on foot, a door between touching rooms is', () => {
  const apart = buildOfficeGrid(APART());
  const walker = createOfficeWalker({ x: 4.5, z: 5.5, dir: 'D' });
  const far = sendOfficeWalker(walker, apart, 4.5, 7.5);
  assert.ok(!far || officeRoomAt(apart, Math.floor(far.x), Math.floor(far.z)) === 0, 'a click across the gap never leads out of the room');
  const touching = buildOfficeGrid(TOUCHING());
  const through = createOfficeWalker({ x: 3.5, z: 3.5, dir: 'D' });
  const target = sendOfficeWalker(through, touching, 3.5, 6.5);
  assert.deepEqual(target && [target.x, target.z], [3.5, 6.5]);
  assert.ok(through.path.length > 0);
  assert.equal(officePortals(touching, TOUCHING().wallItems).length, 0, 'touching rooms need no special door');
  assert.deepEqual(officeSpaces(touching), { ofRoom: [0, 1], count: 2 });
  // the ordinary door between them is known as a door to another space: where one stands in front of it on either side
  const doors = officeSpaceDoors(touching, TOUCHING().wallItems);
  assert.deepEqual(doors, [{ id: 'door-1', flat: true, line: 5, mid: 3.5, sides: [{ space: 1, front: { x: 3.5, z: 5.5 } }, { space: 0, front: { x: 3.5, z: 4.5 } }] }]);
  // near it the line under the stage can say where it leads; a click through it (the floor behind it is not shown) walks to its front
  assert.deepEqual(officeSpaceDoorNear(doors, 0, { x: 3.2, z: 4.1 }, 1, 1.4), { door: doors[0], to: 1, front: { x: 3.5, z: 4.5 }, beyond: { x: 3.5, z: 5.5 } });
  assert.deepEqual(officeSpaceDoorNear(doors, 1, { x: 3.9, z: 6.2 }, 1, 1.4), { door: doors[0], to: 0, front: { x: 3.5, z: 5.5 }, beyond: { x: 3.5, z: 4.5 } });
  assert.equal(officeSpaceDoorNear(doors, 0, { x: 6, z: 4.5 }, 1, 1.4), null, 'too far along the wall');
  assert.equal(officeSpaceDoorNear(doors, 0, { x: 3.5, z: 2 }, 1, 1.4), null, 'too far from the wall');
  assert.equal(officeSpaceDoorNear(doors, 2, { x: 3.5, z: 4.5 }, 1, 1.4), null, 'not a door of that space');
  // the camera of either space reaches one cell past that door
  const plain = officeSpaceBounds(touching, officeSpaces(touching), 0)!;
  assert.deepEqual(officeSpaceBounds(touching, officeSpaces(touching), 0, [], doors), { ...plain, z1: plain.z1 + 1 });
  const outside = officeSpaceBounds(touching, officeSpaces(touching), 1)!;
  assert.deepEqual(officeSpaceBounds(touching, officeSpaces(touching), 1, [], doors), { ...outside, z0: outside.z0 - 1 });
  // a door between two indoor rooms, and any door when there is one space, is not one of these
  assert.deepEqual(officeSpaceDoors(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT.wallItems), []);
  const indoor = TOUCHING();
  delete (indoor.rooms[1] as OfficeRoom).kind;
  assert.deepEqual(officeSpaceDoors(buildOfficeGrid({ ...indoor, rooms: [...indoor.rooms, room('t', [[20, 0, 2, 2]], TERRACE)] }), indoor.wallItems), []);
});

test('F in front of a door to another space goes through it; the line under the stage says where it leads', () => {
  const idle: OfficeFState = { open: null, holding: null, seated: false, seatIsMine: false, facing: 'D', board: null, vent: null, person: null, nearMySeat: false };
  assert.deepEqual(officeFAction({ ...idle, way: 'terrace-1' }), { type: 'way', id: 'terrace-1' });
  assert.equal(officeFPrompt({ type: 'way', id: 'terrace-1' }, { way: '테라스' }), 'F 테라스로');
  assert.equal(officeFPrompt({ type: 'way', id: 'terrace-1' }, { way: '실내' }), 'F 실내로');
  // the order: what is open and sitting come first, a board in reach too; the door comes before a seat nearby
  assert.deepEqual(officeFAction({ ...idle, way: 'terrace-1', open: 'board' }), { type: 'close' });
  assert.deepEqual(officeFAction({ ...idle, way: 'terrace-1', seated: true }), { type: 'stand' });
  assert.deepEqual(officeFAction({ ...idle, way: 'terrace-1', board: 'whiteboard-1' }), { type: 'board', id: 'whiteboard-1' });
  assert.deepEqual(officeFAction({ ...idle, way: 'terrace-1', nearMySeat: true, nearSeat: true }), { type: 'way', id: 'terrace-1' });
  assert.deepEqual(officeFAction({ ...idle, way: null, nearSeat: true }), { type: 'rest' });
  assert.deepEqual(officeFAction({ ...idle, nearSeat: true }), { type: 'rest' }, 'a state from before this field');
  // the stage: the door is found by the one rule, passing does not rebuild anything, and the push through needs a key held toward it
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /const way = seated \|\| editing \|\| !this\.ways\.length \? null : officePortalInReach\(this\.grid, this\.ways, this\.walker\);/);
  assert.match(stage, /else if \(action\.type === 'way'\) this\.passWay\(\);/);
  assert.match(stage, /private passWay\(only\?: string\): boolean \{[\s\S]{0,900}?walker\.x = way\.to\.x; walker\.z = way\.to\.z; walker\.dir = way\.dir;[\s\S]{0,300}?this\.pushRoom\(\);/);
  assert.match(stage, /this\.wayPush = way && toward > threshold \? this\.wayPush \+ dt : 0;\r?\n\s*if \(this\.wayPush >= OFFICE_WAY_PUSH_SECONDS\) this\.passWay\(\);/);
  // the space follows the room one stands in; the scene is told to show it — and setRoom is not called for that
  assert.match(stage, /if \(space !== this\.space\) \{ this\.space = space; this\.syncSpace\(true\); \}/);
  const sync = stage.slice(stage.indexOf('private syncSpace(fade: boolean): void {'), stage.indexOf('private passWay(only?: string): boolean {'));
  assert.ok(sync.length > 200 && sync.length < 3000, 'the slice is that one method');
  assert.match(sync, /this\.scene\?\.setSpace\(view\);/);
  assert.equal(/setRoom\(|setProps\(|new OfficeGas\(/.test(sync), false, 'switching spaces builds nothing');
  assert.match(sync, /const view = this\.deco\.getState\(\)\.edit\.on \|\| this\.spaces\.count < 2 \? null : this\.space;/, 'decorating shows everything');
  assert.match(sync, /if \(walked && !this\.reduce\) \{/, 'no fade with motion set to minimal');
  // out on the terrace the background is the sky; the camera keeps to the space that is shown
  assert.match(stage, /renderer\.setClearColor\(this\.viewSpace !== null && officeSpaceOutdoor\(this\.viewSpace\) \? this\.skyColor : this\.clearColor, 1\);/);
  assert.match(stage, /return this\.spaceBounds \?\? this\.bounds;/);
  // the fade is a class on the canvas, and it is switched off for reduced motion
  const css = readFileSync(new URL('../src/features/office/office.css', import.meta.url), 'utf8');
  assert.match(css, /\.office-canvas\.office-space-in \{ animation:office-space-in 200ms var\(--ease-out\) both; \}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]{0,300}?\.office-canvas\.office-space-in \{ animation:none; \}|@media \(prefers-reduced-motion: reduce\) \{[\s\S]{0,300}?\.office-canvas\.office-space-in[^{]*\{ animation:none; \}/);
});

// 3-2 독립 검증에서 찾은 것 셋(2026-12-11): 마우스만으로는 공간을 넘을 수 없었고, 보드 곁의 문 앞에서는 F 가 보드를 열었고, 넘어가는
// 순간마다 무대가 한 장 통째로 비었다.
test('the mouse alone can cross to another space; a board near that door does not take F from it; the fade never starts from an empty stage', () => {
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  // an ordinary door between touching spaces: standing beside it, the click through the doorway leads to the front on the other side — and
  // the walk gets there. (From further off the same click still only walks to the front on this side.)
  const touching = buildOfficeGrid(TOUCHING()), spaces = officeSpaces(touching), doors = officeSpaceDoors(touching, TOUCHING().wallItems);
  for (const from of [0, 1]) {
    const front = from === 0 ? { x: 3.5, z: 4.5 } : { x: 3.5, z: 5.5 }, clicked = from === 0 ? { x: 3.7, z: 6.4 } : { x: 3.3, z: 3.6 };
    const aimed = officeSpaceDoorNear(doors, from, clicked, 0.9, 2.6);
    assert.ok(aimed, 'the click through the doorway finds the door');
    assert.deepEqual(aimed.front, front);
    assert.equal(officeSpaceDoorNear(doors, from, front, 1, 1.4)?.door, aimed.door, 'standing at its front is standing beside it');
    assert.equal(officeSpaceAt(touching, spaces, aimed.beyond.x, aimed.beyond.z), aimed.to, 'beyond is the front on the other side');
    const walker = createOfficeWalker({ ...front, dir: 'D' });
    assert.ok(sendOfficeWalker(walker, touching, aimed.beyond.x, aimed.beyond.z));
    for (let i = 0; i < 600 && officeWalkerBusy(walker); i++) stepOfficeWalker(walker, touching, { x: 0, z: 0 }, 1 / 60);
    assert.equal(officeSpaceAt(touching, spaces, walker.x, walker.z), aimed.to, 'the walk ends in the other space');
  }
  assert.equal(officeSpaceDoorNear(doors, 0, { x: 3.5, z: 2.5 }, 1, 1.4), null, 'two cells from the wall is not beside the door');
  assert.match(stage, /const beside = officeSpaceDoorNear\(this\.spaceDoors, view, this\.walker, 1, 1\.4\)\?\.door === door\.door;\r?\n\s*const spot = beside \? door\.beyond : door\.front;/);
  // a door across a gap: from its front (where F reaches) a click on it passes — and only through the door that was clicked
  const two = layoutOf(APART().rooms, [terraceDoor('terrace-1', 'S', 6, 4), terraceDoor('terrace-2', 'S', 6, 6)]);
  const apart = buildOfficeGrid(two), ways = officePortals(apart, two.wallItems), between = { x: 5.6, z: 5.5 };
  assert.deepEqual(ways.map((way) => way.id), ['terrace-1', 'terrace-2']);
  assert.equal(officePortalInReach(apart, ways, between)?.portal.id, 'terrace-1', 'F takes the nearer of the two');
  const clicked = officePortalInReach(apart, ways.filter((way) => way.id === 'terrace-2'), between);
  assert.deepEqual([clicked?.portal.id, clicked?.toSpace, clicked?.to], ['terrace-2', 1, { x: 6.5, z: 7.5 }]);
  assert.equal(officePortalInReach(apart, ways.filter((way) => way.id === 'terrace-2'), { x: 4.5, z: 5.5 }), null, 'out of that door\'s reach: the click walks to its front first');
  assert.match(stage, /if \(way\) \{\r?\n\s*if \(this\.passWay\(way\.id\)\) return;/);
  assert.match(stage, /const way = officePortalInReach\(this\.grid, only === undefined \? this\.ways : this\.ways\.filter\(\(item\) => item\.id === only\), this\.walker\);/);
  // F with a board in reach as well: the nearer of the two along its own wall, as when that door was only a door to open — a board hung
  // up to the corner no longer takes F from the door in the wall beside it
  const corner = (board: OfficeWallItem) => layoutOf([room('in', [[0, 0, 10, 4]]), room('roof', [[12, 0, 4, 4]], TERRACE)], [board, terraceDoor('terrace-1', 'E', 10, 1)]);
  const wide = corner({ id: 'whiteboard-1', kind: 'whiteboard', side: 'N', line: 0, from: 4.5, to: 9.5, y0: 0.6, y1: 2.8 });
  const wideGrid = buildOfficeGrid(wide), [roof] = officePortals(wideGrid, wide.wallItems), atDoor = { x: 9.5, z: 1.5 };
  assert.deepEqual([roof.id, roof.near], ['terrace-1', { x: 9.5, z: 1.75 }]);
  const board = officeBoardInReach(wideGrid, wide.wallItems, atDoor);
  assert.deepEqual([board?.id, officePortalInReach(wideGrid, [roof], atDoor)?.portal.id], ['whiteboard-1', 'terrace-1'], 'in front of the door both are in reach');
  assert.equal(officeNearerOnWall(atDoor, board, roof.door), 'vent', 'the door is the nearer one: F goes through it');
  assert.equal(officePortalInReach(wideGrid, [roof], { x: 7, z: 1.5 }), null, 'under the middle of the board only the board is in reach');
  const small = corner({ id: 'calendar-1', kind: 'calendar', side: 'N', line: 0, from: 8, to: 9.5, y0: 1, y1: 2.5 });
  const smallGrid = buildOfficeGrid(small), [beside] = officePortals(smallGrid, small.wallItems), atBoard = { x: 9, z: 0.6 };
  const calendar = officeBoardInReach(smallGrid, small.wallItems, atBoard);
  assert.deepEqual([calendar?.id, officePortalInReach(smallGrid, [beside], atBoard)?.portal.id], ['calendar-1', 'terrace-1']);
  assert.equal(officeNearerOnWall(atBoard, calendar, beside.door), 'board', 'right under a small board next to the door it is still the board');
  assert.match(stage, /const doorFirst = !!way && pick === 'board' && officeNearerOnWall\(this\.walker, board, way\.portal\.door\) === 'vent';/);
  assert.match(stage, /board: pick === 'board' && board && !doorFirst \? board\.id : null,/);
  // the fade starts from a dimmed picture, not an empty one: back and forth over a threshold does not blink the whole stage off
  const css = readFileSync(new URL('../src/features/office/office.css', import.meta.url), 'utf8');
  assert.match(css, /@keyframes office-space-in \{ from \{ opacity:0\.4; \} to \{ opacity:1; \} \}/);
});

// ─── the air ───

/** the clock as the stage runs it: one thirtieth of a second at a time (the grid step, and the fading of what the grid no longer carries) */
const run = (gas: OfficeGas, seconds: number) => { for (let i = 0, n = Math.round(seconds / OFFICE_GAS_STEP); i < n; i++) gas.tick(OFFICE_GAS_STEP); };

test('out on the terrace a fart is gone in a few seconds while the same one indoors is nearly all still there; the meter says "outside"', () => {
  const layout = APART(), grid = buildOfficeGrid(layout);
  const indoors = new OfficeGas(grid, []), outdoors = new OfficeGas(grid, []);
  for (let n = 0; n < 3; n++) {
    assert.equal(indoors.fart(officeFart({ x: 6.5, z: 3.5, dir: 'U' }, '#b5d568')), true);
    assert.equal(outdoors.fart(officeFart({ x: 6.5, z: 8.5, dir: 'U' }, '#b5d568')), true);
    run(indoors, 0.8); run(outdoors, 0.8);
  }
  const startIn = indoors.total();
  run(indoors, 5); run(outdoors, 5);
  const leftIn = indoors.total() / startIn, leftOut = outdoors.total() / startIn;
  // measured 2026-12-11: indoors 97% of three farts is still there after five seconds; out on the terrace 0.35% of it
  assert.ok(leftIn > 0.9, `indoors after 5 s: ${leftIn}`);
  assert.ok(leftOut < 0.01, `on the terrace after 5 s: ${leftOut}`);
  assert.ok(leftIn / Math.max(leftOut, 1e-9) > 90, `far faster (${leftIn} against ${leftOut})`);
  assert.ok(OFFICE_SKY_FLOW >= 0.5);
  // the meter: always airing out there, with nothing to open; indoors as before
  const out = outdoors.airAt(6.5, 8.5), inside = outdoors.airAt(6.5, 3.5);
  assert.deepEqual([out.venting, out.outdoor, out.level], [true, true, 0]);
  assert.deepEqual([inside.venting, inside.outdoor], [false, undefined]);
  assert.equal(indoors.airAt(6.5, 3.5).outdoor, undefined);
  // a little later nothing at all is left out there, and the calculation rests
  run(outdoors, 3);
  assert.equal(outdoors.total(), 0, 'eight seconds after the last one');
  assert.equal(outdoors.live, false);
  const hud = readFileSync(new URL('../src/features/office/ui/OfficeAirHud.tsx', import.meta.url), 'utf8');
  assert.match(hud, /const vent = air\.outdoor \? '바깥' : air\.venting \? '환기 중' : '';/);
});

test('a door between the office and a terrace against it is shut to gas: neither side smells the other, and the office keeps its own air', () => {
  const layout = TOUCHING(), grid = buildOfficeGrid(layout);
  const gas = new OfficeGas(grid, layout.wallItems);
  for (let n = 0; n < 4; n++) { gas.fart(officeFart({ x: 3.5, z: 4.4, dir: 'U' }, '#b5d568')); run(gas, 0.8); }
  run(gas, 4);
  // right at the door, on the terrace side: nothing
  let leaked = 0;
  for (let x = 0; x < 8; x += 0.25) for (let z = 5.05; z < 8; z += 0.25) leaked = Math.max(leaked, gas.densityAt(x, z));
  assert.equal(leaked, 0);
  assert.equal(gas.airAt(3.5, 6).air, 0);
  assert.ok(gas.airAt(3.5, 3).air > 0);
  assert.ok(gas.total() > 0);
  // the other way: a fart on the terrace by the door does not come in
  const other = new OfficeGas(grid, layout.wallItems);
  for (let n = 0; n < 4; n++) { other.fart(officeFart({ x: 3.5, z: 5.6, dir: 'D' }, '#b5d568')); run(other, 0.4); }
  let inside = 0;
  for (let x = 0; x < 8; x += 0.25) for (let z = 0; z < 4.95; z += 0.25) inside = Math.max(inside, other.densityAt(x, z));
  assert.equal(inside, 0);
  assert.equal(other.airAt(3.5, 3).air, 0);
  // two indoor rooms with the same door still share their air (the rule is only about a change of space)
  const plain = TOUCHING();
  delete (plain.rooms[1] as OfficeRoom).kind;
  const shared = new OfficeGas(buildOfficeGrid(plain), plain.wallItems);
  for (let n = 0; n < 4; n++) { shared.fart(officeFart({ x: 3.5, z: 4.4, dir: 'U' }, '#b5d568')); run(shared, 0.8); }
  run(shared, 6);
  assert.ok(shared.airAt(3.5, 6).air > 0);
});

// 3-2 독립 검증(2026-12-11): 테라스에서 보면 실내의 구름이 사무실의 먼 벽 너머 하늘에 가는 연두색 줄로 떠 있었다. 가스의 그림은
// 가스 칸 반 개만큼 번지는데, 가려진 방 바깥의 빈 땅은 '그리는 칸'이었다.
test('the cloud of a space that is not shown is drawn nowhere — not on the bare ground past its outer edge either', () => {
  // an office, a terrace against it, and a roof terrace apart that reaches one row further north: that row north of the office is bare
  // ground inside the gas's grid, right behind the office's north wall
  const layout = layoutOf(
    [room('in', [[0, 0, 10, 4]]), room('out', [[0, 4, 10, 3]], TERRACE), room('roof', [[12, -1, 4, 4]], TERRACE)],
    [{ id: 'door-1', kind: 'door', side: 'N', line: 4, from: 4, to: 5, y0: 0, y1: 2.2 }],
  );
  const grid = buildOfficeGrid(layout), spaces = officeSpaces(grid), gas = new OfficeGas(grid, layout.wallItems);
  assert.deepEqual(spaces, { ofRoom: [0, 1, 2], count: 3 });
  assert.ok(officeRoomAt(grid, 4, -1) < 0 && gas.z0 <= -1 && gas.x0 <= 0, 'bare ground north of the office, inside the grid the cloud is drawn on');
  // the cloud does get there: a few farts by the north wall, and the picture's first row inside the room is full of it
  for (let n = 0; n < 3; n++) { gas.fart(officeFart({ x: 4.5, z: 1.2, dir: 'D' }, '#b5d568')); run(gas, 0.5); }
  assert.ok(gas.densityAt(4.5, 0.1) > 0.16, `${gas.densityAt(4.5, 0.1)} at the foot of the north wall`);
  // the rule: only cells of a room of the space that is shown
  const cells: Array<[number, number]> = [[4, 1], [4, 5], [13, 0], [4, -1], [10, 2], [11, 5]];
  assert.deepEqual(cells.map(([cx, cz]) => officeGasCellShown(grid, spaces, 0, cx, cz)), [true, false, false, false, false, false]);
  assert.deepEqual(cells.map(([cx, cz]) => officeGasCellShown(grid, spaces, 1, cx, cz)), [false, true, false, false, false, false]);
  assert.deepEqual(cells.map(([cx, cz]) => officeGasCellShown(grid, spaces, 2, cx, cz)), [false, false, true, false, false, false]);
  assert.deepEqual(cells.map(([cx, cz]) => officeGasCellShown(grid, spaces, null, cx, cz)), [true, true, true, true, true, true], 'decorating, or one space: all of it, as before');
  // …and the scene's mask is that rule, cell for cell
  const scene = createProbeScene();
  scene.setRoom(grid, layout);
  scene.setGas(gas);
  const mask = (scene as unknown as { gasLayer: { mask: DataTexture } }).gasLayer.mask;
  const drawn = (cx: number, cz: number) => (mask.image.data as Uint8Array)[((cz - gas.z0) * gas.w + (cx - gas.x0)) * 4 + 3] === 255;
  assert.equal(drawn(4, -1), true, 'with nothing hidden the whole picture is drawn');
  for (const view of [0, 1, 2]) {
    scene.setSpace(view);
    let wrong = 0, on = 0;
    for (let cz = gas.z0; cz < gas.z0 + gas.d; cz++) for (let cx = gas.x0; cx < gas.x0 + gas.w; cx++) {
      const room = officeRoomAt(grid, cx, cz), want = room >= 0 && spaces.ofRoom[room] === view;
      if (drawn(cx, cz) !== want) wrong++;
      if (want) on++;
    }
    assert.equal(wrong, 0, `view ${view}`);
    assert.equal(on, [40, 30, 16][view], `view ${view}: the cells of its rooms`);
    assert.equal(drawn(4, -1), false, `view ${view}: the bare ground behind the office's north wall`);
  }
  scene.setSpace(null);
  assert.equal(drawn(4, -1) && drawn(4, 1) && drawn(4, 5), true, 'decorating: everything again');
  scene.dispose();
});

test('a click walks to a cell of the space that is shown: the sky, bare ground or a wall never sends one into the space that is not drawn', () => {
  const touching = buildOfficeGrid(TOUCHING()), spaces = officeSpaces(touching);
  // right at the wall between the two, a little on the terrace's side: the nearest cell of all is the terrace's…
  assert.deepEqual(officeNearestFree(touching, 6.5, 5.1), { x: 6.5, z: 5.5 });
  // …but from indoors it is the office's, and from the terrace the terrace's
  assert.deepEqual(officeNearestFreeShown(touching, spaces, 0, 6.5, 5.1, 1.6), { x: 6.5, z: 4.5 });
  assert.deepEqual(officeNearestFreeShown(touching, spaces, 1, 6.5, 4.9, 1.6), { x: 6.5, z: 5.5 });
  // far up in the sky above the building, seen from the terrace: nothing within reach — no walk (it used to path indoors through the door)
  assert.deepEqual(officeNearestFree(touching, 2.5, 2.5, 1.6), { x: 2.5, z: 2.5 });
  assert.equal(officeNearestFreeShown(touching, spaces, 1, 2.5, 2.5, 1.6), null);
  assert.equal(officeNearestFreeShown(touching, spaces, 1, -6, -6, 1.6), null);
  // decorating, or one space: the very answer of officeNearestFree
  for (const [x, z] of [[6.5, 5.1], [2.5, 2.5], [-0.4, 3.2], [7.9, 7.9], [20, 20]]) {
    assert.deepEqual(officeNearestFreeShown(touching, spaces, null, x, z, 1.6), officeNearestFree(touching, x, z, 1.6), `${x},${z}`);
  }
  const one = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  for (const [x, z] of [[3.3, 3.3], [-0.6, 2], [8, 11.4]]) assert.deepEqual(officeNearestFreeShown(one, officeSpaces(one), 0, x, z, 1.6), officeNearestFree(one, x, z, 1.6));
});

// ─── the scene ───

function shownMeshes(root: Object3D): number {
  let count = 0;
  const visit = (node: Object3D): void => {
    if (!node.visible) return;
    if ((node as { isMesh?: boolean }).isMesh) count += 1;
    for (const child of node.children) visit(child);
  };
  visit(root);
  return count;
}
function allNodes(root: Object3D): Object3D[] {
  const list: Object3D[] = [];
  root.traverse((node) => { list.push(node); });
  return list;
}

test('the scene switches spaces by showing and hiding: the same objects before and after, in every one of the four views', () => {
  const layout = APART(), grid = buildOfficeGrid(layout), [way] = officePortals(grid, layout.wallItems);
  const placed = { wallItems: [...layout.wallItems, way.twin!], wallSkins: layout.wallSkins };
  for (const turn of [0, 1, 2, 3] as OfficeTurn[]) {
    const scene = createProbeScene();
    scene.setTurn(turn);
    scene.setRoom(grid, placed, new Set([way.id, way.twin!.id]));
    scene.setProps([{ id: 'p-in', kind: 'plant', x: 2, z: 2, rot: 0 }, { id: 'p-out', kind: 'ashtray', x: 8, z: 8, rot: 0 }]);
    const person = scene.addPerson(officeArtFromPalette(OFFICE_DEFAULT_PALETTE));
    const walker = createOfficeWalker({ x: 4.5, z: 5.5, dir: 'D' });
    const roomRoot = scene.world.children[0], before = allNodes(roomRoot), all = shownMeshes(roomRoot);
    assert.equal(scene.shownSpace(), null, 'nobody chose yet: everything is drawn (this is also what decorating shows)');
    assert.deepEqual(scene.spaceCounts(), { parts: 2, shown: 2, props: 2, propsShown: 2 }, `turn ${turn}`);

    assert.equal(scene.setSpace(0), true);
    assert.equal(scene.setSpace(0), false, 'no change, nothing to draw again');
    const indoor = shownMeshes(roomRoot);
    assert.deepEqual(scene.spaceCounts(), { parts: 2, shown: 1, props: 2, propsShown: 1 }, `turn ${turn}: indoors`);
    assert.ok(indoor > 0 && indoor < all, `turn ${turn}: ${indoor} of ${all}`);
    assert.deepEqual([scene.spaceShows(2.5, 2.5), scene.spaceShows(8.5, 8.5), scene.spaceShows(4.5, 6.5)], [true, false, true]);
    scene.placePerson(person, walker);
    assert.equal(person.mesh.visible, true);
    scene.placePerson(person, { ...walker, x: 4.5, z: 7.5 });
    assert.equal(person.mesh.visible, false, 'someone out on the terrace is not drawn from indoors');
    assert.equal(person.shadow.visible, false);

    assert.equal(scene.setSpace(1), true);
    const outdoor = shownMeshes(roomRoot);
    assert.deepEqual(scene.spaceCounts(), { parts: 2, shown: 1, props: 2, propsShown: 1 }, `turn ${turn}: outdoors`);
    assert.ok(outdoor > 0 && outdoor < all, `turn ${turn}: ${outdoor} of ${all}`);
    // nothing is in both: the two rooms do not touch (the veils behind the doors make up the difference)
    assert.ok(indoor + outdoor >= all, `turn ${turn}: ${indoor} + ${outdoor} against ${all}`);
    assert.deepEqual([scene.spaceShows(2.5, 2.5), scene.spaceShows(8.5, 8.5)], [false, true]);
    scene.placePerson(person, { ...walker, x: 4.5, z: 7.5 });
    assert.equal(person.mesh.visible, true);
    scene.placePerson(person, walker);
    assert.equal(person.mesh.visible, false, 'and someone indoors is not drawn from the terrace');

    // furniture laid again while out there stays hidden where it should
    scene.setProps([{ id: 'p-in', kind: 'plant', x: 3, z: 2, rot: 0 }, { id: 'p-out', kind: 'ashtray', x: 8, z: 8, rot: 0 }, { id: 'p-out-2', kind: 'bench', x: 1, z: 8, rot: 0 }]);
    assert.deepEqual(scene.spaceCounts(), { parts: 2, shown: 1, props: 3, propsShown: 2 }, `turn ${turn}: after laying furniture`);
    scene.setProps([{ id: 'p-in', kind: 'plant', x: 2, z: 2, rot: 0 }, { id: 'p-out', kind: 'ashtray', x: 8, z: 8, rot: 0 }]);

    assert.equal(scene.setSpace(null), true);
    assert.equal(shownMeshes(roomRoot), all, `turn ${turn}: decorating shows it all again`);
    // the room was never rebuilt: every object of the room is the very one that was there
    const after = allNodes(roomRoot);
    assert.ok(after.length === before.length && after.every((node, index) => node === before[index]), `turn ${turn}: the same objects in the same order`);
    scene.dispose();
  }
});

test('with one space the scene is built as it always was: no groups of its own, and the default layout draws the same walls', () => {
  const scene = createProbeScene(), grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  scene.setRoom(grid, DEFAULT_OFFICE_LAYOUT);
  assert.deepEqual(scene.spaceCounts(), { parts: 0, shown: 0, props: 0, propsShown: 0 });
  const whole = sceneWalls(scene);
  assert.equal(scene.setSpace(0), true);
  assert.deepEqual(sceneWalls(scene), whole, 'choosing the only space hides nothing');
  assert.equal(scene.spaceShows(3, 3), true);
  scene.dispose();
});

test('the wall between the office and a terrace against it is the building\'s wall: it is drawn from both sides', () => {
  const layout = TOUCHING(), grid = buildOfficeGrid(layout), scene = createProbeScene();
  scene.setRoom(grid, layout);
  // (the thin dark panel that stands in the doorway while the other side is not drawn is not a wall: only boxes with a wall's thickness)
  const between = (walls: ReturnType<typeof sceneWalls>) => walls.boxes.filter((box) => box.z0 < 5 + 0.2 && box.z1 > 5 - 0.2 && box.x1 - box.x0 > 0.5 && box.z1 - box.z0 > 0.05).length;
  assert.equal(scene.spaceCounts().parts, 3, 'indoors, outdoors, and what belongs to both');
  const all = between(sceneWalls(scene));
  assert.ok(all > 0);
  scene.setSpace(0);
  assert.equal(between(sceneWalls(scene)), all);
  const fromIn = sceneWalls(scene).boxes.length;
  scene.setSpace(1);
  assert.equal(between(sceneWalls(scene)), all);
  // but the terrace's railing is only out there, and the office's other walls only in here
  assert.notEqual(sceneWalls(scene).boxes.length + fromIn, 2 * all);
  scene.dispose();
});

test('glass between the office and a terrace does not show the side that is not drawn: a dark panel stands in it, except while decorating', () => {
  const glass: OfficeLayout = { ...TOUCHING(), wallSkins: [{ dir: 'h', line: 5, from: 5, to: 8, kind: 'glass' }] };
  assert.deepEqual(parseOfficeLayout(clone(glass))?.wallSkins, glass.wallSkins);
  // thin boxes on the wall line: the one in the doorway, and one behind the glass
  const panels = (scene: ReturnType<typeof createProbeScene>) => sceneWalls(scene).boxes
    .filter((box) => Math.abs((box.z0 + box.z1) / 2 - 5) < 0.2 && box.z1 - box.z0 <= 0.05)
    .map((box) => [Number(box.x0.toFixed(2)), Number(box.x1.toFixed(2))]).sort((a, b) => a[0] - b[0]);
  for (const layout of [TOUCHING(), glass]) {
    const scene = createProbeScene();
    scene.setRoom(buildOfficeGrid(layout), layout);
    assert.deepEqual(panels(scene), [], 'nobody chose a space (decorating): both sides are drawn, nothing is covered');
    for (const view of [0, 1]) {
      scene.setSpace(view);
      const seen = panels(scene);
      assert.equal(seen.length, layout === glass ? 2 : 1, `view ${view}`);
      assert.ok(seen[0][0] >= 3 && seen[0][1] <= 4, 'the doorway');
      if (layout === glass) assert.deepEqual(seen[1], [5, 8], 'the whole run of glass');
    }
    scene.setSpace(null);
    assert.deepEqual(panels(scene), []);
    scene.dispose();
  }
  // glass on a wall inside one space (two indoor rooms) is as it was: see-through, nothing behind it
  const indoor = { ...glass, rooms: glass.rooms.map((one) => ({ ...one })) };
  delete (indoor.rooms[1] as OfficeRoom).kind;
  const scene = createProbeScene();
  scene.setRoom(buildOfficeGrid(indoor), indoor);
  scene.setSpace(0);
  assert.deepEqual(panels(scene), []);
  scene.dispose();
});

// ─── the whole-office checks ───

test('the office with a terrace passes every whole-office check: apart, touching, and one of Hansol\'s rooms turned into one', () => {
  const his = hansol().layout;
  const mine: OfficeLayout = { ...his, rooms: his.rooms.map((one, index) => (index === 1 ? { ...one, kind: 'terrace' as const, pattern: { kind: 'deck' as const } } : one)) };
  for (const [name, layout] of [['apart', APART()], ['touching', TOUCHING()], ['december', mine]] as const) {
    const read = parseOfficeLayout(clone(layout));
    assert.ok(read, name);
    assert.deepEqual(read, layout, `${name}: read back the same`);
    checkOffice({ layout: read, mySeat: name === 'december' ? hansol().mySeat : null });
    assert.deepEqual(probeOffice(read, random(name.length * 7919)), [], name);
  }
});
