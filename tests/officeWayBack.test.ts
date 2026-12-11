import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseOfficeSavedLayout } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp, OfficeWallItem } from '../src/shared/officeLayout.ts';
import { officeFurnitureSolids, officeSeats } from '../src/features/office/domain/officeFurniture.ts';
import { buildOfficeGrid, officeCellWalkable, officeHits, officeRoomAt, officeStandSpot } from '../src/features/office/domain/officeGrid.ts';
import { createOfficeWalker, stepOfficeWalker } from '../src/features/office/domain/officeMove.ts';
import { findOfficePath } from '../src/features/office/domain/officePath.ts';
import { officePortalInReach, officePortals, officeSpaceOfRoom, officeSpaces } from '../src/features/office/domain/officeSpaces.ts';
import { OFFICE_WAY_CUT_NOTICE, officeEntrySpot, officeWayOpen } from '../src/features/office/domain/officeWayBack.ts';

// Found before 1.157.0 went out: decorating can cut the way I would walk out by. Standing on the terrace, 꾸미기 on, the door to the
// terrace taken off the wall (or the terrace room turned back into an indoor room), 꾸미기 off: the terrace is an island and I am on
// it — no door, no path. The same indoors with walls or furniture put all round me.
//
// The rule (domain/officeWayBack.ts, asked by the stage twice — when 꾸미기 goes on and when it goes off): if from where I stood the
// start spot could be reached when decorating began (walking, ordinary doors, and the doors between spaces) and cannot be when it
// ends, I am stood at the start spot the way a first entry stands me, and one line says so. If it could not be reached to begin
// with, nothing happens. Nothing is moved while decorating, and nothing is written to the layout file or to undo.
//
// The layout is the one Hansol has saved (tests/fixtures/office/layout-desks-2026-12-11.json — the office, four rooms above it
// behind doors, and 방 7: a long thin room below it with one empty row between, touching nothing).

type Spot = { x: number; z: number };
const saved = () => JSON.parse(readFileSync(new URL('./fixtures/office/layout-desks-2026-12-11.json', import.meta.url), 'utf8')) as { version: number; layout: OfficeLayout; mySeat: string | null };
const world = (layout: OfficeLayout) => {
  const grid = buildOfficeGrid(layout, officeFurnitureSolids(layout.props)), spaces = officeSpaces(grid);
  return { grid, spaces, ways: officePortals(grid, layout.wallItems, spaces) };
};
const open = (layout: OfficeLayout, at: Spot) => { const { grid, ways } = world(layout); return officeWayOpen(grid, ways, at, layout.spawn); };
/** What the stage does with the two answers: I am moved only when the way was open as decorating began and is not as it ends. */
const moved = (began: OfficeLayout, ended: OfficeLayout, at: Spot, atEnd: Spot = at) => open(began, at) && !open(ended, atEnd);

/** 방 7 (the sixth room) made a terrace, and a terrace door on the office's south wall looking straight at it — what the smoke run does by hand. */
const TERRACE_ROOM = 5;
const TERRACE_DOOR: OfficeWallItem = { id: 'terrace-1', kind: 'terrace', side: 'S', line: 10, from: 3, to: 4.5, y0: 0, y1: 2.4 };
const original = () => saved().layout;
const withTerrace = (): OfficeLayout => {
  const layout = original();
  layout.rooms[TERRACE_ROOM] = { ...layout.rooms[TERRACE_ROOM], kind: 'terrace' };
  layout.wallItems = [...layout.wallItems, TERRACE_DOOR];
  return layout;
};
const without = (layout: OfficeLayout, id: string): OfficeLayout => ({ ...layout, wallItems: layout.wallItems.filter((item) => item.id !== id) });
const indoorAgain = (layout: OfficeLayout): OfficeLayout => ({ ...layout, rooms: layout.rooms.map((room, index) => { if (index !== TERRACE_ROOM) return room; const { kind: _kind, ...rest } = room; return rest; }) });
const plus = (layout: OfficeLayout, ...props: OfficeProp[]): OfficeLayout => ({ ...layout, props: [...layout.props, ...props] });
/** Four cabinets (2×1, they block the whole cell) laid as a pinwheel: every cell round (cx, cz) is taken, the cell itself is free. */
const ring = (cx: number, cz: number, tag = 'ring'): OfficeProp[] => [
  { id: `${tag}-1`, kind: 'cabinet', x: cx - 1, z: cz - 1, rot: 0 }, { id: `${tag}-2`, kind: 'cabinet', x: cx + 1, z: cz - 1, rot: 1 },
  { id: `${tag}-3`, kind: 'cabinet', x: cx, z: cz + 1, rot: 0 }, { id: `${tag}-4`, kind: 'cabinet', x: cx - 1, z: cz, rot: 1 },
];

const ON_TERRACE: Spot = { x: 8.5, z: 12.5 };
const IN_OFFICE: Spot = { x: -8.5, z: 4.5 };
const IN_ROOM_6: Spot = { x: -1.5, z: -4.5 };

test('the layout these tests stand on: Hansol\'s saved file, 방 7 an island, and — made a terrace with a door — one way between the two spaces', () => {
  const file = saved();
  assert.equal(JSON.stringify(parseOfficeSavedLayout(file)), JSON.stringify(file), 'read and written as it is');
  const before = world(file.layout);
  assert.deepEqual([before.spaces.count, before.ways.length], [1, 0]);
  assert.equal(file.layout.rooms[TERRACE_ROOM].name, '방 7');
  for (const [name, at, room] of [['terrace', ON_TERRACE, TERRACE_ROOM], ['office', IN_OFFICE, 0], ['방 6', IN_ROOM_6, 4]] as const) {
    assert.equal(officeRoomAt(before.grid, Math.floor(at.x), Math.floor(at.z)), room, name);
    assert.equal(officeCellWalkable(before.grid, Math.floor(at.x), Math.floor(at.z)), true, `${name}: a cell one can stand on`);
  }
  assert.equal(officeHits(before.grid, file.layout.spawn.x, file.layout.spawn.z), false, 'the start spot is free');
  // with the terrace and its door: two spaces, one door between them, and it is passed from both sides
  const made = withTerrace(), after = world(made);
  assert.equal(JSON.stringify(parseOfficeSavedLayout({ version: 1, layout: made, mySeat: null })?.layout), JSON.stringify(made), 'a layout the file can hold');
  assert.deepEqual([after.spaces.count, after.ways.length], [2, 1]);
  const way = after.ways[0];
  assert.deepEqual([way.id, way.room, way.otherRoom, officeSpaceOfRoom(after.spaces, way.otherRoom)], ['terrace-1', 0, TERRACE_ROOM, 1]);
  assert.equal(officePortalInReach(after.grid, after.ways, way.far)?.toRoom, 0, 'from the terrace side in');
  assert.equal(officePortalInReach(after.grid, after.ways, way.near)?.toRoom, TERRACE_ROOM, 'from the office side out');
});

test('the start spot is where a first entry stands me: the saved spot, or — with something on it — the free cell the walker steps out to', () => {
  const free = original(), covered = plus(original(), { id: 'on-start', kind: 'cabinet', x: 7, z: 8, rot: 0 });
  for (const [name, layout, same] of [['free', free, true], ['covered', covered, false]] as const) {
    const { grid } = world(layout), spot = officeEntrySpot(grid, layout.spawn);
    assert.equal(spot.x === layout.spawn.x && spot.z === layout.spawn.z, same, name);
    assert.equal(officeHits(grid, spot.x, spot.z), false, `${name}: a place one can stand`);
    // the very rule of entering: a walker made at the saved spot, and the first frame
    const walker = createOfficeWalker(layout.spawn);
    stepOfficeWalker(walker, grid, { x: 0, z: 0 }, 1 / 60);
    assert.deepEqual({ x: walker.x, z: walker.z }, { x: spot.x, z: spot.z }, `${name}: the same cell the first frame picks`);
  }
  // nowhere at all to stand (no floor): the saved spot itself — there is nothing better, and nothing breaks
  const empty = buildOfficeGrid({ rooms: [], wallItems: [] });
  assert.deepEqual(officeEntrySpot(empty, { x: 2.5, z: 2.5 }), { x: 2.5, z: 2.5 });
  assert.equal(officeWayOpen(empty, [], { x: 0.5, z: 0.5 }, { x: 2.5, z: 2.5 }), false);
});

test('(a) on the terrace, the door to it taken off, decorating ended: the way is cut — I am moved', () => {
  const began = withTerrace(), ended = without(began, TERRACE_DOOR.id);
  assert.equal(open(began, ON_TERRACE), true, 'as decorating began: through the door, then on foot');
  assert.equal(open(ended, ON_TERRACE), false, 'as it ended: an island');
  assert.equal(moved(began, ended, ON_TERRACE), true);
  // it is the door between spaces that did it — on foot alone there never was a way (one empty row lies between)
  const { grid } = world(began);
  assert.equal(findOfficePath(grid, ON_TERRACE.x, ON_TERRACE.z, Math.floor(began.spawn.x), Math.floor(began.spawn.z)), null);
  // every cell of the terrace one can stand on is the same: open with the door, cut without
  let cells = 0;
  for (const rect of began.rooms[TERRACE_ROOM].rects) for (let z = rect.z; z < rect.z + rect.d; z++) for (let x = rect.x; x < rect.x + rect.w; x++) {
    if (!officeCellWalkable(grid, x, z)) continue;
    cells += 1;
    assert.equal(moved(began, ended, { x: x + 0.5, z: z + 0.5 }), true, `${x},${z}`);
  }
  assert.ok(cells > 30, `the whole terrace was walked: ${cells}`);
});

test('(b) on the terrace, the room turned back into an indoor room, decorating ended: no door leads anywhere now — I am moved', () => {
  const began = withTerrace(), ended = indoorAgain(began);
  // the door is still on the wall, but with one space there is nothing for it to lead to: 방 7 is a room with no way in again
  assert.deepEqual([world(ended).spaces.count, world(ended).ways.length, ended.wallItems.some((item) => item.id === TERRACE_DOOR.id)], [1, 0, true]);
  assert.equal(moved(began, ended, ON_TERRACE), true);
  assert.equal(moved(began, without(ended, TERRACE_DOOR.id), ON_TERRACE), true, 'the room turned back and the door taken off as well');
});

test('(c) the way is not cut: nothing happens — moving furniture, a colour, a bench on the terrace, and a door taken off while I stand indoors', () => {
  const began = withTerrace();
  assert.equal(moved(began, began, ON_TERRACE), false, 'nothing changed');
  assert.equal(moved(began, began, IN_OFFICE), false);
  // a bench put on the terrace (away from the door), a colour, a thing moved a cell
  const bench = plus(began, { id: 'bench-1', kind: 'bench', x: 12, z: 12, rot: 0 });
  assert.equal(moved(began, bench, ON_TERRACE), false, 'a bench on the terrace');
  const coloured = { ...began, rooms: began.rooms.map((room, index) => (index === 0 ? { ...room, floor: '#445566' } : room)) };
  assert.equal(moved(began, coloured, ON_TERRACE), false, 'a room\'s colour');
  const shifted = { ...began, props: began.props.map((prop, index) => (index === 0 ? { ...prop, x: prop.x + 1 } : prop)) };
  assert.equal(moved(began, shifted, IN_OFFICE), false, 'a piece moved one cell');
  // the door taken off — but I stand indoors: my way to the start spot never went through it
  assert.equal(moved(began, without(began, TERRACE_DOOR.id), IN_OFFICE), false);
  assert.equal(moved(began, indoorAgain(began), IN_OFFICE), false);
  // and the other way round: a terrace made and a door put on while I stand indoors, or on what becomes the terrace
  assert.equal(moved(original(), began, IN_OFFICE), false);
  // every cell of the office and the rooms behind doors one can stand on: open as it began, open as it ended — never moved
  const { grid } = world(began);
  let cells = 0, pockets = 0;
  for (let z = grid.z0; z < grid.z0 + grid.d; z++) for (let x = grid.x0; x < grid.x0 + grid.w; x++) {
    if (!officeCellWalkable(grid, x, z)) continue;
    const at = { x: x + 0.5, z: z + 0.5 };
    cells += 1;
    if (!open(began, at)) pockets += 1;
    assert.equal(moved(began, bench, at), false, `${x},${z}`);
  }
  assert.ok(cells > 300 && pockets < cells / 20, `almost every cell has a way to the start spot (${cells - pockets} of ${cells})`);
});

test('(d) a spot with no way out to begin with: nothing happens, whatever decorating does', () => {
  // Hansol's file as it is: 방 7 has no door. Standing there (put there by an earlier version, or by the room being drawn round me)
  // the start spot cannot be reached as decorating begins — that is the layout, not something this decorating did.
  const began = original();
  assert.equal(open(began, ON_TERRACE), false);
  for (const ended of [began, withTerrace(), without(withTerrace(), TERRACE_DOOR.id), plus(began, ...ring(8, 12))]) assert.equal(moved(began, ended, ON_TERRACE), false);
  // the same for a terrace whose door was never there
  const noDoor = without(withTerrace(), TERRACE_DOOR.id);
  assert.equal(moved(noDoor, noDoor, ON_TERRACE), false);
  assert.equal(moved(noDoor, indoorAgain(noDoor), ON_TERRACE), false);
});

test('(e) indoors, shut in while decorating — furniture all round me, or the only door of the room I am in taken off: I am moved', () => {
  const began = original();
  // furniture: four cabinets round the cell I stand on
  const cx = Math.floor(IN_OFFICE.x), cz = Math.floor(IN_OFFICE.z), boxed = plus(began, ...ring(cx, cz));
  const { grid } = world(boxed);
  assert.equal(officeCellWalkable(grid, cx, cz), true, 'my cell is still mine');
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) assert.equal(officeCellWalkable(grid, cx + dx, cz + dz), false, `${dx},${dz} is taken`);
  assert.equal(moved(began, boxed, IN_OFFICE), true);
  assert.equal(moved(began, boxed, { x: 5.5, z: 4.5 }), false, 'someone standing elsewhere in the office is not');
  // a wall: 방 6 has one door (door-3). Without it the room is closed
  assert.equal(open(began, IN_ROOM_6), true);
  assert.equal(moved(began, without(began, 'door-3'), IN_ROOM_6), true);
  assert.equal(moved(began, without(began, 'door-3'), IN_OFFICE), false);
  assert.equal(moved(began, without(began, 'door-1'), IN_ROOM_6), false, 'another room\'s door');
  // the terrace door blocked from the terrace side by furniture: the door is there, but I cannot get to it
  const terrace = withTerrace(), way = world(terrace).ways[0];
  const blocked = plus(terrace,
    { id: 'b-1', kind: 'cabinet', x: 2, z: 11, rot: 0 }, { id: 'b-2', kind: 'cabinet', x: 4, z: 11, rot: 1 }, { id: 'b-3', kind: 'cabinet', x: 2, z: 12, rot: 0 }, { id: 'b-4', kind: 'cabinet', x: 5, z: 11, rot: 1 });
  assert.deepEqual([way.far.x, way.far.z], [3.75, 11.5]);
  assert.equal(officePortalInReach(world(blocked).grid, world(blocked).ways, ON_TERRACE), null);
  assert.equal(moved(terrace, blocked, ON_TERRACE), true);
});

test('(f) a layout whose start spot was shut in all along: nothing happens wherever decorating ends', () => {
  const began = plus(withTerrace(), ...ring(Math.floor(original().spawn.x), Math.floor(original().spawn.z), 'start'));
  const { grid } = world(began);
  assert.equal(officeEntrySpot(grid, began.spawn), began.spawn, 'the start spot itself is free — only shut in');
  for (const at of [ON_TERRACE, IN_OFFICE, IN_ROOM_6]) {
    assert.equal(open(began, at), false, 'no way to it from anywhere');
    for (const ended of [began, without(began, TERRACE_DOOR.id), indoorAgain(began), plus(began, ...ring(Math.floor(at.x), Math.floor(at.z), 'me')), without(began, 'door-3')]) assert.equal(moved(began, ended, at), false);
  }
  // (standing on the start spot itself there is a way: none is needed)
  assert.equal(open(began, began.spawn), true);
});

test('seated: the way is looked for from where I would stand up — a bench on the terrace goes the same as standing there', () => {
  const began = plus(withTerrace(), { id: 'bench-1', kind: 'bench', x: 12, z: 12, rot: 0 });
  const seat = officeSeats(began.props).find((one) => one.id === 'bench-1#1');
  assert.ok(seat);
  const stand = (layout: OfficeLayout) => officeStandSpot(world(layout).grid, seat, { x: 0, z: 1 })!;
  assert.equal(officeRoomAt(world(began).grid, Math.floor(stand(began).x), Math.floor(stand(began).z)), TERRACE_ROOM);
  const ended = without(began, TERRACE_DOOR.id);
  assert.equal(moved(began, ended, stand(began), stand(ended)), true);
  assert.equal(moved(began, began, stand(began)), false);
  // every chair of the office as it is saved: sat on any of them, decorating that cuts nothing moves no one
  const file = original(), { grid } = world(file);
  const seats = officeSeats(file.props);
  assert.ok(seats.length >= 19);
  for (const one of seats) {
    const spot = officeStandSpot(grid, one, { x: 0, z: 1 });
    assert.ok(spot, one.id);
    assert.equal(moved(file, file, spot), false, one.id);
  }
});

test('the stage asks twice — as decorating goes on and as it goes off — moves me the way a first entry does, says one line, and writes nothing', () => {
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const code = stage.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  // one place asks, and only when 꾸미기 has just gone on or off (not at every change while decorating — nothing is moved meanwhile)
  assert.equal((code.match(/officeWayOpen\(/g) ?? []).length, 1);
  assert.match(code, /if \(state\.edit\.on !== this\.editWas\) \{\n\s*this\.editWas = state\.edit\.on;\n\s*const open = officeWayOpen\(this\.grid, this\.ways, this\.feet\(\), layout\.spawn\);\n\s*if \(state\.edit\.on\) this\.wayWas = open; else if \(this\.wayWas && !open\) this\.toEntry\(\);\n\s*\}\n\s*this\.syncSpace\(false\);/);
  assert.equal((code.match(/this\.toEntry\(\)/g) ?? []).length, 1);
  // …after the layout has been taken in (the grid and the doors between spaces are this layout's) and before the space shown is set
  assert.ok(code.indexOf('this.syncSpaces(layout.wallItems);') < code.indexOf('officeWayOpen(') && code.indexOf('this.shownLayout = layout;') < code.indexOf('officeWayOpen('));
  // seated: from where I would stand up — the same step standUp takes
  assert.match(code, /private feet\(\): \{ x: number; z: number \} \{\n\s*const seat = this\.seatOf\(this\.seatId\);\n\s*if \(!seat\) return this\.walker;\n\s*const step = seat\.open && seat\.face \? OFFICE_FACING_STEP\[seat\.face\] : officeTurnPointBack\(this\.builtTurn, 0, 1\);\n\s*return officeStandSpot\(this\.grid, seat, step\) \?\? this\.walker;/);
  // the move: up from the seat, at the entry spot facing as the file says, nothing left of a path, the camera there at once, the space
  // I am in set to that spot's (so the screen shows it — not the terrace I left), the room told again, and the one line
  const move = /private toEntry\(\): void \{\n([\s\S]*?)\n {2}\}/.exec(code)?.[1] ?? '';
  assert.match(move, /spot = officeEntrySpot\(this\.grid, spawn\);/);
  assert.match(move, /this\.seatId = null;\n\s*walker\.x = spot\.x; walker\.z = spot\.z; walker\.dir = spawn\.dir;\n\s*walker\.path = \[\]; walker\.goal = null; walker\.moving = false; walker\.walkT = 0;/);
  assert.match(move, /this\.snapCamera = true;/);
  assert.match(move, /const room = officeRoomAt\(this\.grid, Math\.floor\(spot\.x\), Math\.floor\(spot\.z\)\);\n\s*if \(room >= 0\) this\.space = officeSpaceOfRoom\(this\.spaces, room\);/);
  assert.match(move, /this\.shownRoom = null;\n\s*this\.options\.onNotice\?\.\(OFFICE_WAY_CUT_NOTICE\);/);
  assert.equal(OFFICE_WAY_CUT_NOTICE, '길이 끊겨서 시작 자리로 옮겼어요.');
  // nothing is written: the move reads the layout and asks nothing of the deco store or the desk store, and the rule's file knows neither
  assert.deepEqual(move.match(/this\.(deco|desk)\b[^;\n]*/g), ['this.deco.getState().deco.layout.spawn, spot = officeEntrySpot(this.grid, spawn)']);
  const rule = readFileSync(new URL('../src/features/office/domain/officeWayBack.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(rule, /DecoStore|officeDeco|commit|save|three|document|window/);
  // and the rule is pure: asked twice of the same layout it says the same, and the layout it was asked of is as it was
  const layout = withTerrace(), text = JSON.stringify(layout);
  assert.equal(open(layout, ON_TERRACE), open(layout, ON_TERRACE));
  assert.equal(JSON.stringify(layout), text);
});
