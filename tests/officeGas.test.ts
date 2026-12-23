import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeWallItem } from '../src/shared/officeLayout.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { officeFloorPaint, officeRoomsMerge } from '../src/features/office/domain/officeRooms.ts';
import {
  OFFICE_AIR_AT, OFFICE_AIR_NAMES, OFFICE_FART_AMOUNT, OFFICE_FART_COOLDOWN, OFFICE_FART_MAX_AMOUNT, OFFICE_GAS_CELLS, OFFICE_GAS_COLORS,
  OFFICE_GAS_DEFAULT_COLOR, OFFICE_GAS_STEP, OFFICE_GULP, OFFICE_HAZE_MAX, OfficeGas, officeAirLevel, officeFart, parseOfficeFart,
} from '../src/features/office/domain/officeGas.ts';

const room = (id: string, rects: Array<[number, number, number, number]>) => ({ id, name: id, rects: rects.map(([x, z, w, d]) => ({ x, z, w, d })), floor: '#8a6f5a', wall: '#cfc8ba' });
const layout = (rooms: OfficeLayout['rooms'], wallItems: OfficeWallItem[] = []) => ({ rooms, wallItems });
const door = (side: OfficeWallItem['side'], line: number, from: number, to: number): OfficeWallItem => ({ id: `door-${side}-${line}-${from}`, kind: 'door', side, line, from, to, y0: 0, y1: 2.2 });
const win = (id: string, side: OfficeWallItem['side'], line: number, from: number, to: number): OfficeWallItem => ({ id, kind: 'window', side, line, from, to, y0: 1.05, y1: 2.4 });
/** two rooms of 6×5 side by side: a on the west, b on the east, the wall between them at x = 6 */
const TWO = [room('a', [[0, 0, 6, 5]]), room('b', [[6, 0, 6, 5]])];
const gasOf = (rooms: OfficeLayout['rooms'], items: OfficeWallItem[] = []) => new OfficeGas(buildOfficeGrid(layout(rooms, items)), items);
const firstRoom = () => new OfficeGas(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT.wallItems);
const steps = (seconds: number) => Math.round(seconds / OFFICE_GAS_STEP);
/** run the clock one calculation step at a time */
function run(gas: OfficeGas, seconds: number, each?: (step: number) => void): void {
  for (let i = 0, n = steps(seconds); i < n; i++) { gas.step(); each?.(i); }
}
const ME = { x: 7.5, z: 6.5, dir: 'U' as const };
const lit = (gas: OfficeGas) => { let n = 0; for (let k = 3; k < gas.pixels.length; k += 4) if (gas.pixels[k] > 0) n += 1; return n; };

test('one fart is a small record: where, which way, what colour, how much — and nothing else gets through', () => {
  assert.deepEqual(officeFart({ x: 3.25, z: 4.5, dir: 'L' }, '#f0a6c8'), { x: 3.25, z: 4.5, dir: 'L', color: '#f0a6c8', amount: OFFICE_FART_AMOUNT });
  assert.equal(officeFart(ME, 'pink').color, OFFICE_GAS_DEFAULT_COLOR, 'a colour that is not #rrggbb falls back to the default');
  assert.equal(OFFICE_GAS_DEFAULT_COLOR, OFFICE_GAS_COLORS[0]);
  const good = { x: 1, z: 2, dir: 'D', color: '#a29bfe', amount: 12 };
  assert.deepEqual(parseOfficeFart({ ...good, extra: 'dropped', who: 'me' }), good);
  for (const bad of [
    null, 'fart', [good], {}, { ...good, x: '1' }, { ...good, z: Number.NaN }, { ...good, x: Infinity }, { ...good, dir: 'N' }, { ...good, color: '#A29BFE' },
    { ...good, color: 'red' }, { ...good, amount: 0 }, { ...good, amount: -1 }, { ...good, amount: OFFICE_FART_MAX_AMOUNT + 1 }, { ...good, amount: '12' },
  ]) assert.equal(parseOfficeFart(bad), null, JSON.stringify(bad));
  assert.equal(OFFICE_FART_COOLDOWN, 0.8);
});

test('four levels of air, by how much gas the room holds', () => {
  assert.deepEqual([...OFFICE_AIR_NAMES], ['상쾌함', '꿉꿉함', '독함', '숨 못 쉼']);
  assert.deepEqual([0, 0.0119, 0.012, 0.0349, 0.035, 0.0799, 0.08, 5].map(officeAirLevel), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.deepEqual([...OFFICE_AIR_AT], [0.012, 0.035, 0.08]);
});

test('the first room: about four farts make it stuffy, about eight foul, about two dozen unbreathable', () => {
  const gas = firstRoom();
  const reached: number[] = [];
  for (let n = 1; n <= 26; n++) {
    assert.equal(gas.fart(officeFart(ME, '#b5d568')), true);
    run(gas, OFFICE_FART_COOLDOWN);
    const level = gas.airAt(ME.x, ME.z).level;
    while (reached.length < level) reached.push(n);
  }
  assert.equal(reached.length, 3, 'all three thresholds were crossed');
  assert.ok(reached[0] >= 3 && reached[0] <= 5, `stuffy after ${reached[0]}`);
  assert.ok(reached[1] >= 7 && reached[1] <= 10, `foul after ${reached[1]}`);
  assert.ok(reached[2] >= 18 && reached[2] <= 26, `unbreathable after ${reached[2]}`);
  const air = gas.airAt(ME.x, ME.z);
  assert.equal(air.pct, 100);
  assert.ok(air.haze > 0.2 && air.haze <= OFFICE_HAZE_MAX, `the screen is hazy: ${air.haze}`);
  assert.equal(air.venting, false);
});

test('the amount never grows on its own: it rises only while a fart is coming out, by no more than that fart', () => {
  const gas = firstRoom();
  const walker = { x: 2, z: 6.5 };
  let before = 0, sinceFart = 99, farts = 0;
  for (let i = 0; i < steps(40); i++) {
    if (i % steps(1.6) === 0 && farts < 12) { gas.fart(officeFart(ME, OFFICE_GAS_COLORS[farts % 6])); farts += 1; sinceFart = 0; }
    // someone walks back and forth through the cloud, stirring it
    walker.x = 2 + 11 * Math.abs(((i * OFFICE_GAS_STEP * 3.6 / 11) % 2) - 1);
    gas.tick(OFFICE_GAS_STEP, [walker]);
    const now = gas.total();
    if (sinceFart > 13) assert.ok(now <= before * (1 + 1e-6) + 1e-9, `step ${i}: ${before} -> ${now}`);
    else assert.ok(now <= before + OFFICE_FART_AMOUNT / 12 * 1.01 + 1e-6, `step ${i} while emitting: ${before} -> ${now}`);
    before = now; sinceFart += 1;
  }
  assert.ok(before > 0 && before < 12 * OFFICE_FART_AMOUNT);
  // one fart puts out exactly its amount (less the little that fades meanwhile)
  const one = firstRoom();
  one.fart(officeFart(ME, '#b5d568'));
  run(one, 0.5);
  assert.ok(one.total() <= OFFICE_FART_AMOUNT && one.total() > OFFICE_FART_AMOUNT * 0.99, `${one.total()}`);
});

test('gas does not cross a wall: with no door, the next room stays perfectly clean', () => {
  const gas = gasOf(TWO);
  // standing right at the wall with my back to it, then facing it, then beside it
  const spots = [{ x: 5.9, z: 2.5, dir: 'L' as const }, { x: 5.9, z: 1.5, dir: 'R' as const }, { x: 5.6, z: 3.5, dir: 'U' as const }];
  const walker = { x: 5.8, z: 0.5 };
  for (let i = 0; i < steps(45); i++) {
    if (i % steps(0.8) === 0 && i < steps(16)) gas.fart(officeFart(spots[(i / steps(0.8)) % 3], '#f0a6c8'));
    walker.z = 0.5 + 4 * Math.abs(((i * OFFICE_GAS_STEP * 3.6 / 4) % 2) - 1);
    gas.tick(OFFICE_GAS_STEP, [walker]);
  }
  assert.ok(gas.roomTotal(0) > 100, `room a is full: ${gas.roomTotal(0)}`);
  assert.equal(gas.roomTotal(1), 0);
  assert.equal(gas.airAt(8, 2.5).air, 0);
  assert.equal(gas.airAt(8, 2.5).level, 0);
  assert.equal(gas.airAt(3, 2.5).level, 3);
  for (let j = 0; j < gas.nz; j++) for (let i = 6 * OFFICE_GAS_CELLS; i < gas.nx; i++) {
    assert.equal(gas.pixels[(i + j * gas.nx) * 4 + 3], 0, `nothing drawn at ${i},${j}`);
    assert.equal(gas.densityAt(gas.x0 + (i + 0.5) / OFFICE_GAS_CELLS, gas.z0 + (j + 0.5) / OFFICE_GAS_CELLS), 0);
  }
  // only the room with gas is being calculated
  assert.equal(gas.activeCells, 6 * 5 * OFFICE_GAS_CELLS * OFFICE_GAS_CELLS);
});

test('gas does spread through a door: it reaches the next room there first, and only there', () => {
  const items = [door('E', 6, 2, 3)];
  const gas = gasOf(TWO, items);
  const from = { x: 2.5, z: 4.2, dir: 'U' as const };
  for (let n = 0; n < 4; n++) { gas.fart(officeFart(from, '#86cfe6')); run(gas, 0.8); }
  assert.ok(gas.densityAt(6.1, 2.5) > 0, 'it shows up just past the door first');
  assert.equal(gas.densityAt(6.1, 0.4), 0, 'while the wall beside the door has let nothing through');
  assert.equal(gas.densityAt(6.1, 4.4), 0);
  for (let n = 0; n < 6; n++) { gas.fart(officeFart(from, '#86cfe6')); run(gas, 0.8); }
  const beyondDoor = gas.densityAt(6.1, 2.5), beyondWall = gas.densityAt(6.1, 0.4);
  assert.ok(beyondDoor > 0.02, `through the door: ${beyondDoor}`);
  assert.ok(beyondWall < beyondDoor / 2, `the wall beside the door still blocks: ${beyondWall} against ${beyondDoor}`);
  assert.ok(gas.roomTotal(1) > 1, `room b has some: ${gas.roomTotal(1)}`);
  assert.ok(gas.roomTotal(1) < gas.roomTotal(0), 'but less than the room it came from');
  assert.ok(gas.airAt(9, 2.5).air > 0 && gas.airAt(9, 2.5).air < gas.airAt(3, 2.5).air, 'each room has its own air');
  // both rooms are one body of air now, so both are calculated
  assert.equal(gas.activeCells, gas.nx * gas.nz);
});

test('opening a window or the terrace door lets it out — only on an outer wall, only for the rooms it reaches', () => {
  const fill = (gas: OfficeGas) => { for (let n = 0; n < 10; n++) { gas.fart(officeFart(ME, '#b5d568')); run(gas, 0.8); } };
  const shut = firstRoom(), open = firstRoom();
  assert.deepEqual(shut.vents().map((vent) => [vent.id, vent.kind, vent.room, vent.open]), [['terrace-1', 'terrace', 0, false], ['window-1', 'window', 0, false]]);
  fill(shut); fill(open);
  assert.equal(open.setVentOpen('terrace-1', true), true);
  assert.equal(open.setVentOpen('window-1', true), true);
  assert.equal(open.ventOpen('window-1'), true);
  assert.equal(open.airAt(ME.x, ME.z).venting, true);
  const start = open.total();
  let last = start;
  run(open, 13, () => { const now = open.total(); assert.ok(now <= last * (1 + 1e-6)); last = now; });
  run(shut, 13);
  assert.ok(open.total() < start * 0.25, `open: ${start} -> ${open.total()}`);
  assert.ok(shut.total() > start * 0.85, `shut: ${start} -> ${shut.total()}`);
  assert.equal(open.airAt(ME.x, ME.z).level, 0, 'fresh again in about thirteen seconds');
  // closing it again stops the draught
  open.setVentOpen('terrace-1', false); open.setVentOpen('window-1', false);
  assert.equal(open.airAt(ME.x, ME.z).venting, false);

  // a window on the wall between two rooms is not a way out; one in a room that no door reaches does not help this room
  const inner = win('inner', 'E', 6, 1, 2), far = win('far', 'N', 0, 8, 10);
  const apart = gasOf(TWO, [inner, far]);
  assert.deepEqual(apart.vents().map((vent) => [vent.id, vent.room]), [['far', 1]]);
  assert.equal(apart.setVentOpen('inner', true), false);
  assert.equal(apart.setVentOpen('nothing', true), false);
  const same = gasOf(TWO, [inner, far]);
  apart.setVentOpen('far', true);
  for (const gas of [apart, same]) { gas.fart(officeFart({ x: 3, z: 2.5, dir: 'U' }, '#b5d568')); run(gas, 10); }
  assert.equal(apart.total(), same.total(), 'room a keeps its gas');
  assert.equal(apart.airAt(3, 2.5).venting, false);
  assert.equal(apart.airAt(9, 2.5).venting, true);
  // with a door between them the same window airs both rooms
  const joined = gasOf(TWO, [far, door('E', 6, 2, 3)]);
  joined.setVentOpen('far', true);
  joined.fart(officeFart({ x: 3, z: 2.5, dir: 'U' }, '#b5d568')); run(joined, 10);
  assert.ok(joined.total() < same.total() * 0.5, `${joined.total()} against ${same.total()}`);
  assert.equal(joined.airAt(3, 2.5).venting, true);
});

test('windows on the west, east and south walls work the same as the north one', () => {
  for (const item of [win('w', 'W', 0, 1, 3), win('e', 'E', 6, 1, 3), win('s', 'S', 5, 2, 4), win('n', 'N', 0, 2, 4)]) {
    const gas = gasOf([TWO[0]], [item]);
    assert.equal(gas.vents().length, 1, item.id);
    gas.setVentOpen(item.id, true);
    for (let n = 0; n < 4; n++) { gas.fart(officeFart({ x: 3, z: 2.5, dir: 'U' }, '#b5d568')); run(gas, 0.8); }
    const start = gas.total();
    run(gas, 6);
    assert.ok(gas.total() < start * 0.2, `${item.id}: ${start} -> ${gas.total()}`);
  }
});

test('with everything shut it thins out slowly: about a third is left after three minutes', () => {
  const gas = firstRoom();
  for (let n = 0; n < 24; n++) { gas.fart(officeFart(ME, '#b5d568')); run(gas, 0.8); }
  const start = gas.total();
  for (let i = 0; i < steps(180); i++) gas.tick(OFFICE_GAS_STEP);
  const left = gas.total() / start;
  assert.ok(left > 0.28 && left < 0.4, `${left}`);
});

test('when it is too faint to see, the grid calculation stops and one number per room carries on', () => {
  const gas = gasOf(TWO, [win('far', 'N', 0, 8, 10)]);
  assert.equal(gas.live, false);
  assert.equal(gas.tick(1), 0, 'clean air costs nothing');
  gas.fart(officeFart({ x: 3, z: 2.5, dir: 'U' }, '#b5d568'));
  assert.equal(gas.live, true);
  assert.equal(gas.activeCells, 6 * 5 * 16);
  let stoppedAt = -1;
  for (let i = 0; i < steps(120) && stoppedAt < 0; i++) { gas.tick(OFFICE_GAS_STEP); if (!gas.live) stoppedAt = i * OFFICE_GAS_STEP; }
  assert.ok(stoppedAt > 3 && stoppedAt < 60, `stopped after ${stoppedAt} s`);
  assert.equal(gas.activeCells, 0);
  assert.equal(lit(gas), 0, 'nothing is drawn any more');
  assert.equal(gas.densityAt(3, 2.5), 0);
  // what was left is still in the room's air, as a number
  const left = gas.airAt(3, 2.5).air;
  assert.ok(left > 0.01 && left < 0.03, `${left}`);
  assert.equal(gas.airAt(3, 2.5).level, 1);
  assert.equal(gas.airAt(9, 2.5).air, 0, 'the other room got none of it');
  const rev = gas.rev;
  assert.equal(gas.tick(0.1), 0, 'no more grid steps');
  assert.equal(gas.rev, rev, 'and the picture is not touched');
  assert.ok(gas.airAt(3, 2.5).air < left, 'the number keeps fading');
  for (let i = 0; i < 20 * 60; i++) gas.tick(1);
  assert.equal(gas.airAt(3, 2.5).air, 0, 'and reaches zero');
  assert.equal(gas.total(), 0);
  // a new fart wakes it up again
  gas.fart(officeFart({ x: 3, z: 2.5, dir: 'U' }, '#b5d568'));
  assert.equal(gas.live, true);
  assert.equal(gas.tick(OFFICE_GAS_STEP * 1.01), 1);
  assert.ok(lit(gas) > 0);
});

test('the calculation runs at a fixed thirtieth of a second, however the frames fall', () => {
  const gas = firstRoom();
  gas.fart(officeFart(ME, '#b5d568'));
  assert.equal(gas.tick(1 / 120), 0);
  assert.equal(gas.tick(1 / 120), 0);
  assert.equal(gas.tick(1 / 120), 0);
  assert.equal(gas.tick(1 / 120 + 1e-9), 1, 'four short frames make one step');
  assert.equal(gas.tick(5), 3, 'a long pause is not caught up beyond a tenth of a second');
  assert.equal(gas.tick(0), 0);
  assert.equal(gas.tick(Number.NaN), 0);
  assert.equal(gas.tick(-1), 0);
});

test('a fart comes out behind the person, colours mix, and a spot without floor takes none', () => {
  const gas = firstRoom();
  assert.equal(gas.fart(officeFart({ x: -2, z: 3, dir: 'U' }, '#b5d568')), false);
  assert.equal(gas.fart(officeFart({ x: 3, z: 40, dir: 'U' }, '#b5d568')), false);
  assert.equal(gas.fart({ ...officeFart(ME, '#b5d568'), amount: 0 }), false);
  assert.equal(gas.fart({ ...officeFart(ME, '#b5d568'), color: 'green' }), false);
  assert.equal(gas.live, false);
  // facing up: the gas goes down the screen (south)
  gas.fart(officeFart(ME, '#ff0000'));
  run(gas, 0.6);
  assert.ok(gas.densityAt(ME.x, ME.z + 1) > gas.densityAt(ME.x, ME.z - 1) * 3, `${gas.densityAt(ME.x, ME.z + 1)} behind, ${gas.densityAt(ME.x, ME.z - 1)} in front`);
  const at = (Math.floor(ME.x * 4) + Math.floor((ME.z + 0.5) * 4) * gas.nx) * 4;
  assert.ok(gas.pixels[at] > 0 && gas.pixels[at + 2] === 0, 'red only');
  gas.fart(officeFart(ME, '#0000ff'));
  run(gas, 0.6);
  assert.ok(gas.pixels[at] > 0 && gas.pixels[at + 2] > 0 && gas.pixels[at + 1] === 0, 'red and blue mixed');
  assert.ok(gas.pixels[at + 3] >= gas.pixels[at] && gas.pixels[at + 3] >= gas.pixels[at + 2], 'colour is stored multiplied by its strength');
});

test('someone walking through stirs the cloud; standing still does not', () => {
  const make = () => { const gas = firstRoom(); gas.fart(officeFart(ME, '#b5d568')); for (let i = 0; i < steps(1); i++) gas.tick(OFFICE_GAS_STEP, [{ x: 7.5, z: 7.5 }]); return gas; };
  const calm = make(), still = make(), stirred = make();
  for (let i = 0; i < steps(1.5); i++) {
    calm.tick(OFFICE_GAS_STEP);
    still.tick(OFFICE_GAS_STEP, [{ x: 7.5, z: 7.5 }]);
    stirred.tick(OFFICE_GAS_STEP, [{ x: 5 + i * OFFICE_GAS_STEP * 3.6, z: 7.5 }]);
  }
  assert.deepEqual(still.pixels, calm.pixels);
  assert.notDeepEqual(stirred.pixels, calm.pixels);
  // the walker carried it along: more of it lies to the east
  const east = (gas: OfficeGas) => gas.densityAt(9.5, 7.5);
  assert.ok(east(stirred) > east(calm), `${east(stirred)} against ${east(calm)}`);
});

test('with motion set to minimal the air does not move: the gas only spreads where it is, and the shimmer clock stands still', () => {
  const gas = firstRoom();
  gas.reduce = true;
  gas.fart(officeFart(ME, '#b5d568'));
  const walker = { x: 5, z: 6.75 };
  for (let i = 0; i < steps(3); i++) { walker.x += OFFICE_GAS_STEP * 3.6; gas.tick(OFFICE_GAS_STEP, [walker]); }
  assert.equal(gas.time, 0);
  // it came out one gas cell behind (south of) the person and stayed centred there
  const cx = ME.x, cz = ME.z + 0.25;
  for (const d of [0.25, 0.5, 0.75]) {
    assert.ok(Math.abs(gas.densityAt(cx - d, cz) - gas.densityAt(cx + d, cz)) < 1e-6, `left and right at ${d}`);
    assert.ok(Math.abs(gas.densityAt(cx, cz - d) - gas.densityAt(cx, cz + d)) < 1e-6, `front and back at ${d}`);
  }
  assert.ok(gas.densityAt(cx, cz) > gas.densityAt(cx + 0.75, cz));
  assert.ok(gas.total() > OFFICE_FART_AMOUNT * 0.97, 'the amount is the same as with motion on');
  // the usual way: the same fart drifts away from where it came out
  const moving = firstRoom();
  moving.fart(officeFart(ME, '#b5d568'));
  for (let i = 0; i < steps(3); i++) moving.tick(OFFICE_GAS_STEP);
  assert.ok(moving.time > 2.9);
  assert.ok(Math.abs(moving.densityAt(cx, cz - 0.5) - moving.densityAt(cx, cz + 0.5)) > 1e-3);
});

test('when the rooms are rebuilt, what was open stays open and each room keeps its air', () => {
  const items = [win('wa', 'N', 0, 1, 3), win('wb', 'N', 0, 8, 10)];
  const old = gasOf(TWO, items);
  old.reduce = true;
  old.setVentOpen('wb', true);
  for (let n = 0; n < 6; n++) { old.fart(officeFart({ x: 3, z: 2.5, dir: 'U' }, '#b5d568')); run(old, 0.8); }
  const airA = old.airAt(3, 2.5).air;
  assert.ok(airA > 0.1);
  // room b grows, room c appears, room a keeps its id
  const rooms = [TWO[0], room('b', [[6, 0, 8, 5]]), room('c', [[0, 5, 6, 3]])];
  const next = new OfficeGas(buildOfficeGrid(layout(rooms, items)), items, old);
  assert.equal(next.reduce, true);
  assert.equal(next.ventOpen('wb'), true);
  assert.equal(next.ventOpen('wa'), false);
  assert.equal(next.live, false, 'the shape of the cloud is dropped');
  assert.ok(Math.abs(next.airAt(3, 2.5).air - airA) < 1e-9, 'room a has the same air as before');
  assert.equal(next.airAt(9, 2.5).air, 0);
  assert.equal(next.airAt(3, 6).air, 0, 'the new room starts clean');
  assert.equal(next.airAt(3, 2.5).level, 3);
});

test('time that passed while nobody was counting is made up in one go: the leftover air fades the same either way', () => {
  const make = () => { const gas = firstRoom(); gas.fart(officeFart(ME, '#b5d568')); for (let i = 0; i < steps(60) && (i < 10 || gas.live); i++) gas.tick(OFFICE_GAS_STEP); return gas; };
  const ticked = make(), settled = make(), aired = make();
  assert.equal(ticked.live, false);
  const before = ticked.airAt(ME.x, ME.z).air;
  assert.ok(before > 0);
  for (let i = 0; i < 90; i++) ticked.tick(1);
  settled.settle(90);
  assert.ok(Math.abs(ticked.airAt(ME.x, ME.z).air - settled.airAt(ME.x, ME.z).air) < 1e-12);
  assert.ok(settled.airAt(ME.x, ME.z).air < before * 0.6 && settled.airAt(ME.x, ME.z).air > before * 0.5, 'a minute and a half shut: a little over half is left');
  // with a window open the leftover goes much faster
  aired.setVentOpen('window-1', true);
  aired.settle(90);
  assert.equal(aired.airAt(ME.x, ME.z).air, 0);
  for (const bad of [0, -5, Number.NaN]) { settled.settle(bad); assert.ok(settled.airAt(ME.x, ME.z).air > 0); }
});

test('one room in two pieces (a strip of floor erased): each piece has its own air and answers only to its own window', () => {
  // room 'a' is two islands of 5×5 with a gap of bare ground between them; each island has a window on the north wall
  const items = [win('west', 'N', 0, 1, 3), win('east', 'N', 0, 8, 10)];
  const rooms = [room('a', [[0, 0, 5, 5], [7, 0, 5, 5]])];
  const foul = () => {
    const gas = gasOf(rooms, items);
    for (let n = 0; n < 6; n++) { gas.fart(officeFart({ x: 9.5, z: 3, dir: 'U' }, '#b5d568')); run(gas, OFFICE_FART_COOLDOWN); }
    return gas;
  };
  const gas = foul();
  // the cloud stays on its own island, and so does the air: the other piece of the same room is clean
  assert.ok(gas.airAt(9.5, 3).level >= 2);
  assert.deepEqual([gas.airAt(2.5, 3).air, gas.densityAt(2.5, 3)], [0, 0]);
  assert.ok(Math.abs(gas.airOfRoom(0) - gas.airAt(9.5, 3).air / 2) < 1e-9, 'the room as a whole: the two pieces averaged by size');
  assert.ok(Math.abs(gas.total() - gas.roomTotal(0)) < 1e-6);
  // let it thin out until only the number is left
  for (let i = 0; i < steps(600) && gas.live; i++) gas.step();
  assert.equal(gas.live, false);
  const left = gas.airAt(9.5, 3).air;
  assert.ok(left > 0.005);
  assert.equal(gas.airAt(2.5, 3).air, 0);
  // the window on the other island does nothing for this one — and is not reported as airing here
  gas.setVentOpen('west', true);
  assert.deepEqual([gas.airAt(9.5, 3).venting, gas.airAt(2.5, 3).venting], [false, true]);
  gas.settle(10);
  assert.ok(Math.abs(gas.airAt(9.5, 3).air - left * Math.exp(-10 / 165)) < 1e-9, 'only the slow fade');
  // its own window clears it
  gas.setVentOpen('east', true);
  assert.equal(gas.airAt(9.5, 3).venting, true);
  gas.settle(10);
  assert.ok(gas.airAt(9.5, 3).air < left * 0.01, 'nearly all of it in ten seconds');
  gas.settle(10);
  assert.equal(gas.airAt(9.5, 3).air, 0);
  // the same while the cloud is still there: the far window leaves this island's cloud alone
  const far = foul(), near = foul(), shut = foul();
  far.setVentOpen('west', true); near.setVentOpen('east', true);
  for (const each of [far, near, shut]) run(each, 6);
  assert.ok(Math.abs(far.airAt(9.5, 3).air - shut.airAt(9.5, 3).air) < 1e-9);
  assert.ok(near.airAt(9.5, 3).air < shut.airAt(9.5, 3).air * 0.6);
  // rebuilt (decorating): both pieces of the room carry on from the room's air
  const again = new OfficeGas(buildOfficeGrid(layout(rooms, items)), items, shut);
  assert.ok(Math.abs(again.airAt(9.5, 3).air - shut.airOfRoom(0)) < 1e-9);
  assert.ok(Math.abs(again.airAt(2.5, 3).air - shut.airOfRoom(0)) < 1e-9);
});

// ─── rooms that change shape: floor joined on, rooms merged (tests/officeFloorJoin.test.ts has the rules for the floor itself) ───

const decoOf = (rooms: OfficeLayout['rooms'], wallItems: OfficeWallItem[] = []): OfficeDeco => ({ layout: { version: 1, rooms, wallItems, props: [], spawn: { x: 0.5, z: 0.5, dir: 'D' } }, mySeat: null });
const rebuilt = (deco: OfficeDeco, before?: OfficeGas) => new OfficeGas(buildOfficeGrid(deco.layout), deco.layout.wallItems, before);
/** room a foul, room b clean */
function foulA(): OfficeGas {
  const gas = gasOf(TWO);
  for (let n = 0; n < 6; n++) { gas.fart(officeFart({ x: 3, z: 2.5, dir: 'U' }, '#b5d568')); run(gas, OFFICE_FART_COOLDOWN); }
  return gas;
}
const close = (a: number, b: number, why = '') => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${why} ${a} against ${b}`);

test('rooms merged or floor joined on while the air is foul: no gas is lost and none is made — it is spread over the new shape', () => {
  const old = foulA(), airA = old.airAt(3, 2.5).air, total = old.total();
  assert.ok(airA > 0.1);
  assert.equal(old.airAt(9, 2.5).air, 0);
  // merged into one room: twice the floor, so half the air — the same on both sides of where the wall was
  const merged = officeRoomsMerge(decoOf(TWO), 0, 1);
  assert.equal(merged.ok, true);
  if (!merged.ok) return;
  const one = rebuilt(merged.deco, old);
  close(one.airAt(3, 2.5).air, airA / 2, 'west');
  close(one.airAt(9, 2.5).air, airA / 2, 'east');
  close(one.total(), total, 'the amount');
  // merged the other way round (b keeps its name): the same air — it is the floor that counts, not whose name is kept
  const other = officeRoomsMerge(decoOf(TWO), 1, 0);
  assert.equal(other.ok, true);
  if (other.ok) { close(rebuilt(other.deco, old).airAt(3, 2.5).air, airA / 2); close(rebuilt(other.deco, old).total(), total); }
  // floor joined onto the foul room (as much again, south of it): it thins out by that much; the room next door is untouched
  const joined = officeFloorPaint(decoOf(TWO), { x: 0, z: 5, w: 6, d: 5 }, -1);
  assert.equal(joined.ok && !joined.created, true);
  if (!joined.ok) return;
  const grown = rebuilt(joined.deco, old);
  close(grown.airAt(3, 2.5).air, airA / 2);
  close(grown.airAt(3, 7.5).air, airA / 2, 'the new part is the same room: the same air');
  assert.equal(grown.airAt(9, 2.5).air, 0);
  close(grown.total(), total);
  // the same floor laid as a room of its own: the foul room keeps its air, the new room starts clean
  const apart = officeFloorPaint(decoOf(TWO), { x: 0, z: 5, w: 6, d: 5 }, -1, { mode: 'new' });
  assert.equal(apart.ok && apart.created, true);
  if (!apart.ok) return;
  const walled = rebuilt(apart.deco, old);
  close(walled.airAt(3, 2.5).air, airA);
  assert.equal(walled.airAt(3, 7.5).air, 0);
  close(walled.total(), total);
  // and merging that clean room in afterwards: half again
  const later = officeRoomsMerge(apart.deco, 0, 2);
  assert.equal(later.ok, true);
  if (later.ok) { close(rebuilt(later.deco, walled).airAt(3, 7.5).air, airA / 2); close(rebuilt(later.deco, walled).total(), total); }
  // a foul room merged into a clean one three times its size: a quarter
  const big = [TWO[0], room('b', [[6, 0, 18, 5]])], bigOld = new OfficeGas(buildOfficeGrid(layout(big)), [], old);
  close(bigOld.airAt(3, 2.5).air, airA);
  const all = officeRoomsMerge(decoOf(big), 1, 0);
  assert.equal(all.ok, true);
  if (all.ok) close(rebuilt(all.deco, bigOld).airAt(20, 2.5).air, airA / 4);
});

test('joined floor is one body of air with the room it joined; the wall to the room it did not join still stops gas, and a door there lets it through', () => {
  // a 6×5, b 6×5 east of it; floor joined south of a, reaching under b as well (x 0–12, z 5–8): it joins a, and a wall stands to b
  const joined = officeFloorPaint(decoOf(TWO), { x: 0, z: 5, w: 12, d: 3 }, -1, { start: { x: 0, z: 5 } });
  assert.equal(joined.ok, true);
  if (!joined.ok) return;
  assert.deepEqual([joined.room, joined.walled], [0, [1]]);
  // let out in the joined part, a step south of where a ends and a step west of where b's wall begins
  const from = { x: 5, z: 6, dir: 'U' as const };
  /** how much of the cloud is over this stretch of floor (cells) */
  const over = (gas: OfficeGas, x0: number, z0: number, x1: number, z1: number) => {
    let sum = 0;
    for (let z = z0 + 0.5 / OFFICE_GAS_CELLS; z < z1; z += 1 / OFFICE_GAS_CELLS) for (let x = x0 + 0.5 / OFFICE_GAS_CELLS; x < x1; x += 1 / OFFICE_GAS_CELLS) sum += gas.densityAt(x, z);
    return sum;
  };
  const shut = rebuilt(joined.deco);
  for (let n = 0; n < 8; n++) { shut.fart(officeFart(from, '#86cfe6')); run(shut, OFFICE_FART_COOLDOWN); }
  run(shut, 4);
  // it drifts up into the old part of a (the same room: nothing stands on the seam) …
  assert.ok(over(shut, 0, 4, 6, 5) > 0.5, `across the seam: ${over(shut, 0, 4, 6, 5)}`);
  close(shut.airAt(3, 2.5).air, shut.airAt(9, 6.5).air, 'one room, one air');
  assert.ok(shut.airAt(3, 2.5).air > 0);
  // … and b, just as near, stays perfectly clean behind its wall
  assert.equal(shut.roomTotal(1), 0);
  assert.equal(over(shut, 6, 0, 12, 5), 0);
  assert.equal(shut.airAt(9, 2.5).air, 0);
  assert.equal(shut.activeCells, (6 * 5 + 12 * 3) * OFFICE_GAS_CELLS * OFFICE_GAS_CELLS, 'only the room with gas is calculated');
  // a door in that wall (z = 5, the first cell under b): now b gets some, less than the room it came from
  const withDoor: OfficeDeco = { ...joined.deco, layout: { ...joined.deco.layout, wallItems: [door('N', 5, 6, 7)] } };
  const open = rebuilt(withDoor);
  for (let n = 0; n < 8; n++) { open.fart(officeFart(from, '#86cfe6')); run(open, OFFICE_FART_COOLDOWN); }
  run(open, 4);
  assert.ok(over(open, 6, 4, 7, 5) > 0, 'through the door, into the cell behind it');
  assert.ok(open.roomTotal(1) > 0.5, `room b has some: ${open.roomTotal(1)}`);
  assert.ok(open.airAt(9, 2.5).air > 0 && open.airAt(9, 2.5).air < open.airAt(9, 6.5).air);
  // merged: the wall is gone altogether, the door with it, and the three parts are one air
  const merged = officeRoomsMerge(withDoor, 0, 1);
  assert.equal(merged.ok && merged.lostItems, 1);
  if (!merged.ok) return;
  const one = rebuilt(merged.deco, open);
  close(one.total(), open.total());
  close(one.airAt(9, 2.5).air, one.airAt(3, 7).air);
});

test('방구 역류: 변기 둘레의 가스가 사라졌다가 다른 방에서 같은 양 · 같은 색으로 한꺼번에 나온다', () => {
  const gas = gasOf(TWO), bowl = { x: 3, z: 2.5 }, out = { x: 9, z: 1, dx: 0, dz: 1 }, done: number[] = [];
  const run = (one: OfficeGas, seconds: number) => { for (let i = 0, n = steps(seconds); i < n; i++) one.tick(OFFICE_GAS_STEP); };
  assert.equal(gas.backflow(bowl, out), false, '가스가 없으면 아무 일도 없다');
  const fart = () => { gas.fart(officeFart({ x: 3, z: 3.2, dir: 'D' }, '#f0a6c8')); run(gas, OFFICE_FART_COOLDOWN); };
  fart();
  assert.equal(gas.backflow(bowl, out), false, '한 방으로는 모자라다');
  fart(); fart(); fart();
  const all = gas.total(), here = () => gas.roomTotal(0), there = () => gas.roomTotal(1), before = here();
  assert.equal(there(), 0);
  assert.equal(gas.backflow(bowl, out, (amount) => done.push(amount)), true);
  assert.equal(gas.backflow(bowl, out), false, '빨아들이는 동안 또 빨아들이지 않는다');
  run(gas, OFFICE_GULP.secs + OFFICE_GULP.pipe * 0.5);
  assert.ok(here() < before * 0.1, `안에 남은 것 ${here()} / ${before}`);
  assert.equal(there(), 0, '배수관을 지나는 중');
  assert.deepEqual(done, []);
  run(gas, OFFICE_GULP.pipe * 0.5 + OFFICE_GULP.spew + 0.2);
  assert.equal(done.length, 1);
  assert.ok(there() > all * 0.8 && gas.total() <= all + 1e-3, `나온 것 ${there()} / ${all}`);
  let k = -1;
  for (let i = 3; i < gas.pixels.length; i += 4) if (gas.pixels[i] > (k < 0 ? 0 : gas.pixels[k])) k = i;
  const [r, g, b] = [gas.pixels[k - 3], gas.pixels[k - 2], gas.pixels[k - 1]];
  assert.ok(r > g && b > g, `색 ${r} ${g} ${b}`);
});
