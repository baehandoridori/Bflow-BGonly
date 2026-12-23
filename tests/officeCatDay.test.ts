import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout } from '../src/shared/officeLayout.ts';
import { OFFICE_CAT_TUNE } from '../src/shared/officeCat.ts';
import type { OfficeCatTune } from '../src/shared/officeCat.ts';
import { catDayOf, catHome, catMood, catSlotKind, catSlotOf, catSlotPlan, catSlotStart, catTapped, catTaps } from '../src/features/office/cat/catDay.ts';
import type { CatWorld } from '../src/features/office/cat/catDay.ts';
import { buildCatLand, catDirOf } from '../src/features/office/cat/catLand.ts';
import type { CatLand } from '../src/features/office/cat/catLand.ts';
import { CAT_BIG_FROM, CAT_BIG_SPAN, CAT_MUCH, CAT_SLOT, catTapRate } from '../src/features/office/cat/catOften.ts';
import { officeHits } from '../src/features/office/domain/officeGrid.ts';
import { catSeenAt } from '../src/features/office/cat/catPlan.ts';
import type { CatPlan, CatStep } from '../src/features/office/cat/catPlan.ts';
import { catOffice, randomCatOffice } from './helpers/officeCatWorld.ts';

const NORMAL: OfficeCatTune = [2, 2, 2, 2], TODAY = catDayOf(Date.UTC(2026, 11, 23, 3)), sunny = () => 'sun';
const worldOf = (layout: OfficeLayout, tune: OfficeCatTune = OFFICE_CAT_TUNE, sky: (at: number) => string = sunny): CatWorld => ({ land: buildCatLand(layout), tune, sky });
const one = (step: CatStep, t: number) => catSeenAt({ t0: step.t0, t1: step.t1, steps: [step] }, t);

/** Every line begins where the one before ended, and nothing on the floor stands in a wall or a piece of furniture. */
function checkPlan(land: CatLand, plan: CatPlan, name: string): void {
  let was: CatStep | null = null;
  for (const step of plan.steps) {
    assert.ok(step.t1 > step.t0, `${name}: a line of no time (${step.move})`);
    if (was) {
      assert.ok(Math.abs(step.t0 - was.t1) < 0.01, `${name}: a hole in time before ${step.move}`);
      const a = one(was, was.t1), b = one(step, step.t0);
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y) < 0.02, `${name}: ${was.move} ends elsewhere than ${step.move} begins`);
    }
    if (step.path && step.y === 0) for (let i = 0; i <= 24; i++) {
      const at = one(step, step.t0 + (step.t1 - step.t0) * i / 24);
      // Its body (0.24) may brush a corner between two looks of the path finder; the middle of it never does.
      assert.ok(!officeHits(land.grid, at.x, at.z, 0.17), `${name}: walks through something at ${at.x.toFixed(2)}, ${at.z.toFixed(2)}`);
    }
    if (!step.path && !step.to && step.y === 0) assert.ok(land.clear(step.x, step.z) || land.ground(Math.floor(step.x), Math.floor(step.z)), `${name}: ${step.move} inside something at ${step.x}, ${step.z}`);
    was = step;
  }
}

test('하루: 같은 날짜 · 칸 · 배치면 늘 같은 계획이다', () => {
  const a = worldOf(catOffice()), b = worldOf(catOffice());
  for (let k = 0; k < 144; k += 5) assert.deepEqual(catSlotPlan(a, TODAY, k), catSlotPlan(b, TODAY, k));
  assert.notDeepEqual(catSlotPlan(a, TODAY, 60)?.steps.map((step) => step.move), catSlotPlan(a, TODAY + 1, 60)?.steps.map((step) => step.move), '날마다 다르다');
});

test('하루: 시계 · 난수 · 삼각함수를 쓰지 않는다(PC 마다 답이 갈릴 수 있는 것)', () => {
  const dir = new URL('../src/features/office/cat/', import.meta.url);
  // catHome.ts is not part of the sum: it is where the clock itself comes from.
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.ts') && name !== 'catHome.ts')) {
    // How a falling thing swings on the way (catFallAt) is only looked at; where and when it lands is not in there.
    const code = readFileSync(new URL(file, dir), 'utf8').replace(/\r\n/g, '\n').replace(/export function catFallAt[\s\S]*?\n}\n/, '').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.doesNotMatch(code, /Math\.random|Date\.now|new Date\(\)|performance\.now|Math\.(sin|cos|tan|atan2?|exp|log|pow)\b/, file);
  }
});

test('하루: 어느 시각에도 벽과 가구를 뚫지 않고, 칸이 바뀔 때 자리가 이어진다', () => {
  const offices: Array<[string, OfficeLayout]> = [['처음 배치', DEFAULT_OFFICE_LAYOUT], ['고양이 사무실', catOffice()], ...Array.from({ length: 12 }, (_, i): [string, OfficeLayout] => [`무작위 ${i}`, randomCatOffice(i + 1)])];
  for (const [name, layout] of offices) {
    const world = worldOf(layout), step = name === '고양이 사무실' ? 1 : 7;
    if (!world.land.alive) continue;
    for (let k = 0; k < 144; k += step) {
      const plan = catSlotPlan(world, TODAY, k), next = catHome(world, TODAY, k + 1), t1 = catSlotStart(TODAY, k) + CAT_SLOT;
      assert.ok(plan && next, `${name} ${k}: 계획이 있다`);
      checkPlan(world.land, plan, `${name} ${k}`);
      const end = catSeenAt(plan, t1);
      assert.ok(Math.abs(plan.t1 - t1) < 1, `${name} ${k}: 칸의 끝에 끝난다`);
      assert.ok(Math.hypot(end.x - next.x, end.z - next.z, end.y - next.y) < 0.05, `${name} ${k}: 다음 칸의 자리에서 끝난다`);
    }
  }
});

test('하루: 화장실은 자리로 고르지 않고, 비 · 눈 · 뇌우인 칸에는 테라스에 있지 않다', () => {
  const dry = worldOf(catOffice()), toilet = dry.land.grid && dry.land.spots.filter((spot) => spot.x > 10 && spot.x < 14 && spot.z < 0);
  assert.deepEqual(toilet, []);
  assert.ok(dry.land.deck && dry.land.by.rail.length > 3 && dry.land.by.bench.length > 0, '테라스가 있다');
  for (const sky of ['rain', 'snow', 'storm']) {
    const wet = worldOf(catOffice(), [2, 2, 2, 4], () => sky);
    for (let k = 0; k < 144; k += 3) for (const step of catSlotPlan(wet, TODAY, k)?.steps ?? []) assert.equal(wet.land.space(step.x, step.z), 0, `${sky} ${k}`);
  }
  // It starts to rain while the cat is out: that slot begins outside and the cat runs in.
  const change = (at: number) => (catSlotOf(at) % 2 ? 'rain' : 'sun'), mixed = worldOf(catOffice(), [0, 0, 0, 4], change);
  let ran = 0;
  for (let k = 1; k < 144; k += 2) {
    if (catSlotKind(mixed, TODAY, k - 1) !== 'deck') continue;
    const plan = catSlotPlan(mixed, TODAY, k) as CatPlan;
    assert.ok(mixed.land.space(plan.steps[0].x, plan.steps[0].z) > 0, '나가 있던 자리에서 시작한다');
    assert.equal(mixed.land.space(catSeenAt(plan, plan.t0 + 60_000).x, catSeenAt(plan, plan.t0 + 60_000).z), 0, '1분 안에 들어온다');
    ran++;
  }
  assert.ok(ran > 5);
});

test('하루: 가구 하나를 옮겨도 시간표의 대부분이 그대로다', () => {
  const layout = catOffice(), moved = { ...layout, props: layout.props.map((prop) => (prop.id === 'plant-1' ? { ...prop, x: 17, z: 9 } : prop)) }, a = worldOf(layout), b = worldOf(moved);
  let same = 0;
  for (let k = 0; k < 144; k++) if (catHome(a, TODAY, k)?.id === catHome(b, TODAY, k)?.id) same++;
  assert.ok(same > 120, `${same}/144`);
});

test('하루: 자리가 없는 사무실 · 걸을 칸이 없는 사무실', () => {
  const tiny = worldOf({ ...DEFAULT_OFFICE_LAYOUT, rooms: [{ id: 'r', name: '방', rects: [{ x: 0, z: 0, w: 2, d: 1 }], floor: '#888888', wall: '#888888' }], wallItems: [], props: [] });
  assert.equal(tiny.land.alive, true);
  assert.ok(tiny.land.spots.length > 0);
  checkPlan(tiny.land, catSlotPlan(tiny, TODAY, 60) as CatPlan, '두 칸');
  const none = worldOf({ ...DEFAULT_OFFICE_LAYOUT, rooms: [], wallItems: [], props: [] });
  assert.equal(none.land.alive, false);
  assert.equal(catSlotPlan(none, TODAY, 60), null);
});

test('하루: 오르지 않을 책상(장난 받지 않기)에는 자리도 툭툭도 없다', () => {
  const land = buildCatLand(catOffice(), new Set(['user-a', 'user-b'])), refused = ['desk-n0', 'desk-s0'];
  assert.equal(land.desks.some((desk) => refused.includes(desk.id)), false);
  assert.equal(land.by.desk.some((spot) => refused.includes(spot.prop)), false);
  assert.equal(land.desks.length, 4);
});

test('하루: 툭툭의 수는 조절판을 따르고, 시간대마다의 몫이 catTapRate 와 같다', () => {
  const days = 220, sum = [0, 0, 0, 0, 0];
  const late = { from: 10, to: 12 }, night = { from: 0, to: 7 };
  let day = 0, dark = 0;
  for (let n = TODAY; n < TODAY + days; n++) for (let k = 0; k < 144; k++) for (let level = 0; level < 5; level++) {
    const many = catTaps(n, k, [level as 0, 2, 2, 2]).length;
    sum[level] += many;
    if (level === 2 && k / 6 >= late.from && k / 6 < late.to) day += many;
    if (level === 2 && k / 6 >= night.from && k / 6 < night.to) dark += many;
  }
  assert.equal(sum[0], 0, "'안 함'이면 하나도 없다");
  assert.ok(sum[1] < sum[2] && sum[2] < sum[3] && sum[3] < sum[4], sum.join(' '));
  // The moods of a day even out to about 1.19 of an ordinary one.
  const usual = day / days / 2 / catTapRate(11);
  assert.ok(usual > 0.95 && usual < 1.4, `오전 한 시간에 ${(day / days / 2).toFixed(1)}번`);
  assert.ok(dark / days / 7 < 0.5, '새벽에는 거의 없다');
});

test('하루: 칠 마음은 조절판을 따르고 10시와 19시 반 사이에만 든다', () => {
  const total = (level: number) => Array.from({ length: 300 }, (_, i) => catMood(TODAY + i, [2, level as 0, 2, 2])).flatMap((mood) => mood.big);
  assert.equal(total(0).length, 0);
  assert.ok(total(1).length < total(2).length && total(2).length < total(3).length && total(3).length < total(4).length);
  for (const mood of Array.from({ length: 60 }, (_, i) => ({ n: TODAY + i, ...catMood(TODAY + i, [2, 4, 2, 2]) }))) mood.big.forEach((want, i) => {
    const h = (want.at - catSlotStart(mood.n, 0)) / 3_600_000;
    assert.ok(h >= CAT_BIG_FROM && h <= CAT_BIG_FROM + CAT_BIG_SPAN);
    assert.equal(want.index, i + 1, '번호는 시각 순이다');
  });
  const names = new Map<string, number>();
  for (let i = 0; i < 2000; i++) { const { name } = catMood(TODAY + i, NORMAL); names.set(name, (names.get(name) ?? 0) + 1); }
  for (const [name, odds] of [['얌전한 날', 0.2], ['보통 날', 0.42], ['사고 치는 날', 0.26], ['정신없는 날', 0.12]] as const) assert.ok(Math.abs((names.get(name) ?? 0) / 2000 - odds) < 0.04, `${name} ${names.get(name)}`);
});

test('하루: 수족관 앞과 테라스에 있는 몫은 조절판의 다섯 단계에 따라 는다', () => {
  const share = (tune: OfficeCatTune, kind: string): number => {
    const world = worldOf(catOffice(), tune);
    let hit = 0, all = 0;
    for (let n = TODAY; n < TODAY + 40; n++) for (let k = 60; k < 78; k++) { all++; if (catSlotKind(world, n, k) === kind) hit++; }
    return hit / all;
  };
  const tank = ([0, 1, 2, 3, 4] as const).map((level) => share([2, 2, level, 2], 'tank')), deck = ([0, 1, 2, 3, 4] as const).map((level) => share([2, 2, 2, level], 'deck'));
  assert.equal(tank[0], 0); assert.equal(deck[0], 0);
  assert.deepEqual(tank.slice().sort((a, b) => a - b), tank); assert.deepEqual(deck.slice().sort((a, b) => a - b), deck);
  assert.ok(Math.abs(tank[2] - 0.21) < 0.05, `보통이면 열 칸에 둘쯤: ${tank[2].toFixed(2)}`);
  assert.ok(Math.abs(tank[3] - 0.21 * CAT_MUCH[3]) < 0.07, `자주: ${tank[3].toFixed(2)}`);
  // No tank and no terrace: those slots go to something else and nothing breaks.
  const bare = worldOf({ ...catOffice(), rooms: catOffice().rooms.slice(0, 2), props: catOffice().props.filter((prop) => prop.kind !== 'aquarium' && prop.id !== 'bench-1' && prop.id !== 'toilet-1') }, [4, 4, 4, 4]);
  for (let k = 0; k < 144; k++) assert.equal(['tank', 'deck'].includes(catSlotKind(bare, TODAY, k)), false);
});

test('하루: 걷는 시간에는 한도가 있고, 밤과 낮잠 때는 거의 잔다', () => {
  const world = worldOf(catOffice()), walks: number[] = [];
  let asleep = 0, night = 0;
  for (let n = TODAY; n < TODAY + 3; n++) for (let k = 0; k < 144; k++) {
    const { steps } = catSlotPlan(world, n, k) as CatPlan;
    walks.push(steps.reduce((sum, step) => sum + (step.path ? step.t1 - step.t0 : 0), 0));
    if (k < 36) { night++; if (steps.reduce((sum, step) => sum + (step.move === 'curl' || step.move === 'loaf' || step.move === 'belly' ? step.t1 - step.t0 : 0), 0) > CAT_SLOT / 2) asleep++; }
  }
  walks.sort((a, b) => a - b);
  assert.ok(walks[walks.length >> 1] < 40_000, `가운데 ${walks[walks.length >> 1]}`);
  assert.ok(walks[Math.floor(walks.length * 0.95)] < 95_000, `95% ${walks[Math.floor(walks.length * 0.95)]}`);
  assert.ok(asleep / night > 0.75, `${asleep}/${night}`);
});

test('하루: 툭툭은 시간표가 정한 때와 개수 그대로 책상 자리에서 벌어지고, 오늘의 수를 셀 수 있다', () => {
  const world = worldOf(catOffice()), day = catMood(TODAY, world.tune);
  assert.ok(day.name);
  let planned = 0, done = 0;
  for (let k = 0; k < 144; k++) {
    const want = catTaps(TODAY, k, world.tune), got = (catSlotPlan(world, TODAY, k) as CatPlan).steps.filter((step) => step.tap);
    planned += want.length; done += got.length;
    for (const step of got) {
      const from = want.find((tap) => tap.key === step.tap?.key);
      assert.ok(from, '뽑힌 것만 한다');
      assert.equal(step.tap?.beats.length, from.size); assert.equal(step.tap?.r, from.r); assert.equal(step.spot?.kind, 'desk');
    }
  }
  assert.ok(planned > 10 && done / planned > 0.95, `${done}/${planned}`);
  const noon = catSlotStart(TODAY, 72), end = catSlotStart(TODAY, 144) - 1;
  assert.ok(catTapped(world, noon) <= catTapped(world, end));
  assert.equal(catTapped(world, end), Array.from({ length: 144 }, (_, k) => catTaps(TODAY, k, world.tune).reduce((sum, tap) => sum + tap.size, 0)).reduce((sum, many) => sum + many, 0));
});

test('방향: 여덟 번호는 삼각함수 없이 기울기로 가른다', () => {
  const at = Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return catDirOf(Math.sin(a), Math.cos(a)); });
  assert.deepEqual(at, [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(catDirOf(0, 0, 5), 5);
});
