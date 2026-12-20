import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout } from '../src/shared/officeLayout.ts';
import { parseOfficeDeed } from '../src/shared/officeDeed.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { OFFICE_GAS_STEP, OfficeGas, officeFart } from '../src/features/office/domain/officeGas.ts';
import { OFFICE_FIRE_IGNITE, OFFICE_FIRE_SPREAD_MIN, OfficeFireFront } from '../src/features/office/domain/officeFire.ts';
import type { OfficeFireCells } from '../src/features/office/domain/officeFire.ts';

/** a strip of 6 gas cells in one row; cell 3 is cut off from 2 (a wall between them). smoke marks the cells that are mostly cigarette smoke. */
function strip(a: number[], smoke: number[] = []): OfficeFireCells & { burnt: number[] } {
  const n = a.length, amount = Float32Array.from(a), burnt: number[] = [];
  const west = Int32Array.from({ length: n }, (_, k) => (k === 0 || k === 3 ? k : k - 1));
  const east = Int32Array.from({ length: n }, (_, k) => (k === n - 1 || k === 2 ? k : k + 1));
  const self = Int32Array.from({ length: n }, (_, k) => k);
  return {
    nx: n, nz: 1, x0: 0, z0: 0, a: amount, nW: west, nE: east, nN: self, nS: self, room: new Int16Array(n), burnt,
    burn: (k) => { amount[k] = 0; burnt.push(k); },
    smoky: (k) => smoke.includes(k),
  };
}

/** run the fire for a while (seconds, in small steps). */
function burnFor(front: OfficeFireFront, from: number, seconds: number): number {
  let now = from;
  for (let t = 0; t < seconds; t += 0.02) { now += 0.02; front.burn(now); }
  return now;
}

test('OF-1 a lighter lights only dense gas; the fire eats it and walks along the gas, never through a wall', () => {
  const cells = strip([0.03, 0.05, 0.03, 0.05, 0.05, 0.01]);
  const front = new OfficeFireFront(cells);
  assert.equal(front.densest(0.1, 0.1).k, 1, 'the densest cell within reach');
  assert.ok(front.densest(0.1, 0.1).value >= OFFICE_FIRE_IGNITE);
  assert.equal(front.ignite(1, 0), true);
  assert.equal(cells.a[1], 0, 'the gas of a burning cell is gone');
  assert.equal(front.ignite(1, 0), false, 'a burning cell does not light again');
  burnFor(front, 0, 2);
  assert.deepEqual([...cells.burnt].sort(), [0, 1, 2], 'the fire spread west and east along the gas');
  assert.equal(cells.a[3], Math.fround(0.05), 'the wall between cell 2 and 3 stopped it');
  assert.equal(front.active.length, 0, 'and it burnt out');
});

test('OF-2 thin gas and cigarette smoke do not burn', () => {
  const cells = strip([OFFICE_FIRE_SPREAD_MIN / 2, 0.05, 0.05, 0.05, 0.05, 0.05], [2]);
  const front = new OfficeFireFront(cells);
  front.ignite(1, 0);
  burnFor(front, 0, 2);
  assert.deepEqual(cells.burnt, [1], 'cell 0 is too thin to catch, cell 2 is mostly smoke');
  assert.equal(front.ignite(2, 3), false, 'smoke cannot be lit directly either');
  assert.equal(new OfficeFireFront(strip([0, 0, 0, 0, 0, 0])).densest(1, 0.1).k, -1, 'no gas: nothing to light');
});

test('OF-3 on the real gas: a fart cloud catches, burns down and leaves the air cleaner', () => {
  const gas = new OfficeGas(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT as OfficeLayout), DEFAULT_OFFICE_LAYOUT.wallItems);
  const me = { x: 7.5, z: 6.5, dir: 'U' as const };
  for (let i = 0; i < 3; i++) { gas.fart(officeFart(me, '#b5d568')); for (let s = 0; s < Math.round(0.9 / OFFICE_GAS_STEP); s++) gas.step(); }
  const front = new OfficeFireFront(gas.fireCells());
  const near = front.densest(me.x, me.z + 0.4);
  assert.ok(near.k >= 0 && near.value >= OFFICE_FIRE_IGNITE, `a dense fart can be lit (${near.value})`);
  const before = gas.total();
  assert.equal(front.ignite(near.k, 0), true);
  burnFor(front, 0, 6);
  assert.ok(gas.total() < before * 0.5, `most of the gas burnt (${before} → ${gas.total()})`);
});

test('OF-4 the ignition news is a spot on the floor, rounded like the other news; the lighter news carries nothing', () => {
  assert.deepEqual(parseOfficeDeed({ v: 1, k: 'x', x: 3.14159, z: -2.005, extra: 1 }), { v: 1, k: 'x', x: 3.14, z: -2 });
  assert.deepEqual(parseOfficeDeed({ v: 1, k: 'r', x: 1 }), { v: 1, k: 'r' }, '라이터를 켠 소식은 빈 몸이다');
  assert.equal(parseOfficeDeed({ v: 2, k: 'r' }), null);
  for (const bad of [{ v: 1, k: 'x', x: 1 }, { v: 1, k: 'x', x: '1', z: 2 }, { v: 1, k: 'x', x: 1, z: 99999 }, { v: 2, k: 'x', x: 1, z: 2 }]) {
    assert.equal(parseOfficeDeed(bad), null, JSON.stringify(bad));
  }
});
