import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout } from '../src/shared/officeLayout.ts';
import { OFFICE_CAT_TUNE } from '../src/shared/officeCat.ts';
import { catDayOf, catSlotPlan, catSlotStart } from '../src/features/office/cat/catDay.ts';
import type { CatWorld } from '../src/features/office/cat/catDay.ts';
import { catFar, catSeed } from '../src/features/office/cat/catDice.ts';
import { buildCatLand } from '../src/features/office/cat/catLand.ts';
import { CAT_SLOT } from '../src/features/office/cat/catOften.ts';
import { catAsleep, catSeenAt } from '../src/features/office/cat/catPlan.ts';
import type { CatPlan } from '../src/features/office/cat/catPlan.ts';
import { catStays, kittenAlong, kittenHome } from '../src/features/office/cat/kittenDay.ts';
import { kittenSeenAt } from '../src/features/office/cat/kittenPlay.ts';
import { catOffice, checkCatPlan, randomCatOffice } from './helpers/officeCatWorld.ts';

const TODAY = catDayOf(Date.UTC(2026, 11, 23, 3));
const worldOf = (layout: OfficeLayout): CatWorld => ({ land: buildCatLand(layout), tune: OFFICE_CAT_TUNE, sky: () => 'sun' });
/** The kitten's plan for one slot of ten minutes, as every computer works it out. */
const kid = (world: CatWorld, n: number, k: number): { big: CatPlan; plan: CatPlan } | null => {
  const big = catSlotPlan(world, n, k), home = kittenHome(world, n, k);
  return big && home && { big, plan: kittenAlong(world, big, { t: catSlotStart(n, k), ...home }, catSeed('slot', n, k)) };
};

test('아기 고양이의 하루: 같은 날짜 · 칸 · 배치면 늘 같다', () => {
  const a = worldOf(catOffice()), b = worldOf(catOffice());
  for (let k = 0; k < 144; k += 3) assert.deepEqual(kid(a, TODAY, k)?.plan, kid(b, TODAY, k)?.plan);
});

test('아기 고양이의 하루: 벽과 가구를 뚫지 않고, 칸이 바뀔 때 자리가 이어진다', () => {
  const offices: Array<[string, OfficeLayout]> = [['처음 배치', DEFAULT_OFFICE_LAYOUT], ['고양이 사무실', catOffice()], ...Array.from({ length: 12 }, (_, i): [string, OfficeLayout] => [`무작위 ${i}`, randomCatOffice(i + 1)])];
  let late = 0;
  for (const [name, layout] of offices) {
    const world = worldOf(layout), step = name === '고양이 사무실' ? 1 : 5;
    if (!world.land.alive) continue;
    for (let k = 0; k < 144; k += step) {
      const made = kid(world, TODAY, k), next = kittenHome(world, TODAY, k + 1), end = catSlotStart(TODAY, k) + CAT_SLOT;
      assert.ok(made && next, `${name} ${k}`);
      checkCatPlan(world.land, made.plan, `${name} ${k}`);
      if (made.plan.t1 > end + 1) late++;
      const at = catSeenAt(made.plan, made.plan.t1);
      assert.ok(Math.hypot(at.x - next.x, at.z - next.z, at.y) < 0.05, `${name} ${k}: ${at.x}, ${at.z} 에서 끝나고 다음은 ${next.x}, ${next.z}`);
    }
  }
  assert.equal(late, 0);
});

test('아기 고양이의 하루: 까만 고양이 곁에 있는 때가 많고, 자주 딴 데로 새고, 자는 등에 올라간다', () => {
  const world = worldOf(catOffice()), days = 5, seen = new Set<string>();
  let near = 0, looks = 0, nests = 0, asleep = 0, piled = 0, woken = 0;
  for (let n = TODAY; n < TODAY + days; n++) for (let k = 0; k < 144; k++) {
    const one = kid(world, n, k);
    if (!one) continue;
    let was = '';
    for (const { move, kid: more } of one.plan.steps) { seen.add(move); const on = more?.on ?? ''; if (on === 'stay' && was !== 'stay') nests++; was = on; }
    for (let t = one.plan.t0 + 1000; t < one.plan.t1; t += 5000) {
      const a = catSeenAt(one.big, t), b = kittenSeenAt(one.plan, t);
      looks++;
      if (catFar(a.x, a.z, b.x, b.z) < 1.6) near++;
      if (catAsleep(b.step)) asleep++;
      if (b.step.kid?.on === 'stay') { piled++; assert.ok(catFar(a.x, a.z, b.x, b.z) < 0.3, '등 위에 있을 때 그가 거기 있다'); if (!catAsleep(a.step)) woken++; }
    }
  }
  assert.ok(near / looks > 0.5, `곁에 있는 몫 ${(near / looks * 100).toFixed(0)}%`);
  assert.ok(nests / days > 2 && piled > 0, `하루에 ${nests / days}번 포개진다`);
  assert.ok(woken <= piled * 0.01, `그가 일어나 기지개를 켜면 곧바로 굴러떨어진다: 깨어 있던 몫 ${woken}/${piled}`);
  assert.ok(asleep / looks > 0.1 && asleep / looks < 0.75, `자는 몫 ${(asleep / looks * 100).toFixed(0)}%`);
  for (const move of ['walk', 'run', 'gaze', 'curl', 'belly', 'chase']) assert.ok(seen.has(move), move);
});

/** The office with the two pieces that were made for them. */
const furnished = (rot: 0 | 1 | 2 | 3 = 0) => { const office = catOffice(); return catOffice({ props: [...office.props, { id: 'tower', kind: 'cattower', x: 9, z: 1, rot }, { id: 'bed', kind: 'catbed', x: 17, z: 8, rot }] }); };

test('캣타워와 도넛 방석: 까만 고양이는 꼭대기와 방석에서 자고, 아기 고양이는 매달린 공을 치고 밑동의 구멍에 숨고 머리만 얹고 눕는다', () => {
  const world = worldOf(furnished()), days = 6, seen = new Map<string, number>(), [tower] = world.land.towers, add = (what: string) => seen.set(what, (seen.get(what) ?? 0) + 1);
  assert.ok(tower);
  for (let n = TODAY; n < TODAY + days; n++) for (let k = 0; k < 144; k++) {
    const one = kid(world, n, k);
    if (!one) continue;
    if (k % 6 === 0) { checkCatPlan(world.land, one.big, `까만 고양이 ${n} ${k}`); checkCatPlan(world.land, one.plan, `아기 고양이 ${n} ${k}`); }
    for (const step of one.big.steps) if (step.move === 'curl' && step.spot?.bed) add(`${step.spot.bed} 에서 잔다`);
    for (const { kid: more, x, z, t0, t1 } of one.plan.steps) {
      if (more?.bat) { add('공 치기'); assert.ok(catFar(x, z, tower.bat.x, tower.bat.z) < 0.7, '공 아래에서 친다'); }
      if (more?.den) add('구멍에 숨기');
      if (more?.lean) { add('머리만 얹기'); const { x: bx, z: bz, step } = catSeenAt(one.big, (t0 + t1) / 2); assert.ok(step.spot?.bed === 'donut' && catFar(x, z, bx, bz) < 1, '그가 방석에 있을 때다'); }
    }
  }
  for (const [what, least] of [['tower 에서 잔다', 0.5], ['donut 에서 잔다', 0.5], ['공 치기', 1], ['구멍에 숨기', 0.5], ['머리만 얹기', 0.5]] as const) assert.ok((seen.get(what) ?? 0) / days >= least, `${what}: 하루에 ${(seen.get(what) ?? 0) / days}번`);
});

test('캣타워를 어느 쪽으로 돌려 놓아도 꼭대기 · 공 · 구멍이 가구를 따라 돈다', () => {
  for (const rot of [0, 1, 2, 3] as const) {
    const { land } = worldOf(furnished(rot)), [tower] = land.towers, tops = land.spots.filter((spot) => spot.bed === 'tower'), rect = { x0: 9, z0: 1, x1: 9 + (rot % 2 ? 1 : 2), z1: 1 + (rot % 2 ? 2 : 1) };
    assert.ok(tower && tops.length === 2, `rot ${rot}`);
    for (const at of [...tops, tower.den, tower.ball]) assert.ok(at.x > rect.x0 - 0.5 && at.x < rect.x1 + 0.5 && at.z > rect.z0 - 0.5 && at.z < rect.z1 + 0.5, `rot ${rot}: ${at.x}, ${at.z}`);
    for (const at of [tower.bat, tower.door]) assert.ok(land.clear(at.x, at.z), `rot ${rot}`);
    assert.ok(land.spots.some((spot) => spot.bed === 'donut'));
  }
});

test('머문 데들: 계획의 차례대로이고 겹치지 않는다', () => {
  const world = worldOf(catOffice());
  for (let k = 0; k < 144; k += 7) {
    const big = catSlotPlan(world, TODAY, k); if (!big) continue;
    let last = -Infinity;
    for (const stay of catStays(big)) { assert.ok(stay.t0 >= last && stay.t1 > stay.t0); last = stay.t1; for (const step of stay.steps) assert.ok(catFar(step.x, step.z, stay.x, stay.z) < 0.6); }
  }
});
