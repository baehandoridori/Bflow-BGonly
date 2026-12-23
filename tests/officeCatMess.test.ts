import assert from 'node:assert/strict';
import test from 'node:test';
import type { OfficeThingKey } from '../src/shared/officeDeed.ts';
import type { CatAnchor } from '../src/features/office/cat/catAnchor.ts';
import { CAT_BIG_ORDER, catPlayOf } from '../src/features/office/cat/catAnchor.ts';
import { catCrashNear, catCrashSpots, catRows } from '../src/features/office/cat/catCrash.ts';
import { catDayOf, catSlotPlan, catTapBeats } from '../src/features/office/cat/catDay.ts';
import { catSeenAt } from '../src/features/office/cat/catPlan.ts';
import type { CatPlan } from '../src/features/office/cat/catPlan.ts';
import { CAT_FALL_NAMES, CatLitter, catCrashFalls, catDropped, catFallAt, catLandsAt, catPickThings, catRoomLeft, catTapFalls, catTapSeated, catTwelve } from '../src/features/office/cat/catMess.ts';
import type { CatDeskThing } from '../src/features/office/cat/catMess.ts';
import { CAT_MESS } from '../src/features/office/cat/catOften.ts';
import { CatFollow, CatHeel } from '../src/features/office/cat/catFollow.ts';
import { buildCatLand } from '../src/features/office/cat/catLand.ts';
import type { CatSeen } from '../src/features/office/cat/catPlan.ts';
import { catClutter } from '../src/features/office/cat/art/catBits.ts';
import { catOffice } from './helpers/officeCatWorld.ts';

const land = buildCatLand(catOffice()), world = { land, tune: [3, 3, 3, 2] as [3, 3, 3, 2], sky: () => 'sun' }, NOW = Date.UTC(2026, 11, 23, 4), TODAY = catDayOf(NOW);
const desk = land.desks[0], thing = (n: number, id = desk): CatDeskThing => ({ of: [id.owner as string, 'mug', n, 1], x: id.x0 + 0.3 + n * 0.3, z: (id.z0 + id.z1) / 2, y: id.y });
const key = (of: OfficeThingKey) => of.join('|');

test('떨어질 자리: 물건마다 열두 곳이고 모두 걸을 수 있는 바닥이며, 고양이가 떨어뜨린 것을 알아본다', () => {
  for (const one of land.desks) {
    const points = catTwelve(land, one, [one.owner as string, 'pot', 0, 0]);
    assert.ok(points.length >= 10, `${one.id}: ${points.length}`);
    for (const at of points) { assert.ok(land.clear(at.x, at.z)); assert.ok(Math.hypot(at.x - (one.x0 + one.x1) / 2, at.z - (one.z0 + one.z1) / 2) < 3); }
    assert.deepEqual(points, catTwelve(buildCatLand(catOffice()), one, [one.owner as string, 'pot', 0, 0]));
  }
  const of = thing(0).of, to = catLandsAt(land, desk, of, 77);
  assert.ok(to && catDropped(land, desk, of, to));
  assert.equal(catDropped(land, desk, of, { x: (to?.x ?? 0) + 0.05, z: to?.z ?? 0 }), false, '사람이 던져 둔 것은 고양이의 것이 아니다');
  assert.equal(catDropped(land, null, of, to as { x: number; z: number }), false);
});

test('툭툭: 때마다 하나씩 떨어지고, 모자란 만큼은 잡동사니다 — 모두 씨앗에서 나온다', () => {
  let step = null;
  for (let k = 60; k < 120 && !step; k++) step = (catSlotPlan(world, TODAY, k) as CatPlan).steps.find((one) => one.tap && one.tap.beats.length >= 2) ?? null;
  assert.ok(step?.tap);
  const home = land.desks.find((one) => one.id === step.tap?.desk) as typeof desk, falls = catTapFalls(land, step, [thing(0, home)]);
  assert.equal(falls.length, step.tap.beats.length);
  assert.deepEqual(falls.map((fall) => fall.at), step.tap.beats.map((beat) => step.t0 + beat));
  assert.equal(falls.filter((fall) => fall.of).length, 1); assert.equal(falls.filter((fall) => fall.name).length, falls.length - 1);
  assert.deepEqual(falls, catTapFalls(buildCatLand(catOffice()), step, [thing(0, home)]));
  for (const fall of falls) assert.ok(land.clear(fall.to.x, fall.to.z), '바닥에 닿는다');
  assert.deepEqual(catTapBeats(step.tap.r, step.tap.beats.length), [...step.tap.beats], '줄을 모르는 PC 도 같은 때를 안다');
});

test('툭툭: 떨어뜨릴 물건을 아는 PC 는 그 곁에서 치고, 다 치면 모르는 PC 와 같은 자리로 돌아온다', () => {
  let looked = 0;
  for (let k = 60; k < 120; k++) {
    const plan = catSlotPlan(world, TODAY, k) as CatPlan;
    for (const step of plan.steps.filter((one) => one.tap)) {
      const home = land.desks.find((one) => one.id === step.tap?.desk) as typeof desk, moved = catTapSeated(plan, land, step.tap?.key ?? '', [thing(0, home), thing(4, home)].slice(0, step.tap?.beats.length));
      let was: CatPlan['steps'][number] | null = null;
      for (const one of moved.steps) {
        if (was) {
          const a = catSeenAt({ ...plan, steps: [was] }, was.t1), b = catSeenAt({ ...plan, steps: [one] }, one.t0);
          assert.ok(Math.abs(was.t1 - one.t0) < 0.01 && Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y) < 0.02, `${k}: ${was.move} → ${one.move}`);
        }
        was = one;
      }
      for (const at of [step.t1 + 1400, step.t1 + 9000, plan.t1]) { const a = catSeenAt(plan, at), b = catSeenAt(moved, at); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.01, `${k}: ${at - step.t1}`); }
      looked++;
    }
  }
  assert.ok(looked > 8);
});

test('떨어지는 길: 책상에서 떠나 바닥에 닿고, 닿은 뒤에는 움직이지 않는다', () => {
  const step = (catSlotPlan(world, TODAY, 66) as CatPlan).steps.find((one) => one.tap) ?? null;
  const crash = catPlayOf(world, { k: 'd', c: 0, a: 'crash', n: NOW, t: NOW, r: 5, x: 9.5, z: 8.5, u: 'user-a', m: 0, p: catCrashSpots(land, 'dash')[0].p, to: [9.5, 8.5] }).crash;
  const falls = [...(step ? catTapFalls(land, step, []) : []), ...(crash ? catCrashFalls(land, crash, 5, false, [thing(1)]) : [])];
  assert.ok(falls.length >= 6);
  for (const fall of falls) {
    const first = catFallAt(fall, fall.at), last = catFallAt(fall, fall.at + fall.long * 1000), later = catFallAt(fall, fall.at + 60_000);
    assert.ok(Math.hypot(first.x - fall.from.x, first.z - fall.from.z) < 0.25 && Math.abs(first.y - fall.from.y) < 0.05);
    assert.ok(Math.hypot(last.x - fall.to.x, last.z - fall.to.z) < 0.02 && Math.abs(last.y) < 0.02);
    assert.equal(later.done, true); assert.deepEqual([later.x, later.z, later.y], [fall.to.x, fall.to.z, 0]);
    for (let i = 0; i <= 20; i++) assert.ok(catFallAt(fall, fall.at + fall.long * 50 * i).y >= -1e-6);
  }
});

test('우당탕탕: 책상 줄과 책장을 찾고, 셋 모두 정한 만큼 떨어뜨리며, 끝나면 시간표로 돌아간다', () => {
  assert.equal(catRows(land).some((row) => row.desks.length === 3), true, '붙은 세 책상이 한 줄이다');
  for (const [m, kind] of CAT_BIG_ORDER.entries()) {
    const near = catCrashNear(land, kind, { x: 9.5, z: 8.5 }, 60);
    assert.ok(near, kind);
    for (const r of [1, 22, 333]) {
      const anchor: CatAnchor = { k: 'd', c: 0, a: 'crash', n: NOW, t: NOW, r, x: 9.5, z: 8.5, u: 'user-a', m, p: near.p, to: [9.5, 8.5] }, play = catPlayOf(world, anchor);
      assert.ok(play.crash && play.crash.hits.length >= (kind === 'dash' ? 6 : kind === 'shelf' ? 4 : 3), `${kind} ${play.crash?.hits.length}`);
      assert.ok(play.busy - NOW < 60_000); assert.ok(play.until > play.busy);
      const again = catPlayOf(world, anchor);
      assert.deepEqual([again.plan, again.crash?.hits, again.busy, again.until], [play.plan, play.crash.hits, play.busy, play.until], '같은 값이면 같은 사고다');
    }
  }
  assert.equal(catCrashNear(land, 'dash', { x: 900, z: 900 }, 10), null, '열 칸 안에 칠 데가 없으면 치지 않는다');
});

test('우당탕탕: 사고를 치는 동안 고양이는 한 번도 튀지 않고, 줄 위의 물건은 고양이가 지나는 그때 떨어진다', () => {
  let looked = 0, swept = 0;
  for (const kind of CAT_BIG_ORDER) for (const spot of catCrashSpots(land, kind)) for (let r = 1; r <= 6; r++) {
    const play = catPlayOf(world, { k: 'd', c: 0, a: 'crash', n: NOW, t: NOW, r, x: 9.5, z: 8.5, u: 'user-a', m: CAT_BIG_ORDER.indexOf(kind), p: spot.p, to: [9.5, 8.5] });
    if (!play.crash) continue;
    const what = `${kind} ${spot.p} r${r}`, follow = new CatFollow();
    let was = catSeenAt(play.plan, NOW);
    for (let t = NOW + 16; t < Math.min(play.busy, NOW + 40_000); t += 16) {
      const now = catSeenAt(play.plan, t), far = Math.hypot(now.x - was.x, now.z - was.z), shown = follow.step(now, t, land);
      assert.ok(far < 0.24 && Math.abs(now.y - was.y) < 0.2, `${what}: ${now.move} 이(가) ${((t - NOW) / 1000).toFixed(2)}초에 ${far.toFixed(2)}칸 튄다`);
      assert.equal(shown?.alpha, 1, `${what}: 사라졌다 나타난다`);
      was = now;
    }
    if (kind === 'dash') for (const fall of catCrashFalls(land, play.crash, r, false, [])) {
      const at = catSeenAt(play.plan, fall.at + 40), far = Math.hypot(at.x - fall.from.x, at.z - fall.from.z);
      assert.ok(far < 0.75, `${what}: 고양이가 ${far.toFixed(2)}칸 떨어져 있는데 물건이 떨어진다`); swept++;
    }
    looked++;
  }
  assert.ok(looked >= 12 && swept > 40, `${looked} ${swept}`);
});

test('우당탕탕: 없어진 책상을 가리켜도 고양이는 멈추지 않는다', () => {
  const play = catPlayOf(world, { k: 'd', c: 0, a: 'crash', n: NOW, t: NOW, r: 3, x: 9.5, z: 8.5, u: 'user-a', m: 0, p: 'gone', to: [9.5, 8.5] });
  assert.ok(play.until > NOW + 45_000); assert.ok(play.plan.steps.length > 0);
});

test('바닥의 한도: 한 번에 여덟 · 고양이 몫 열둘 · 모두 스물여덟', () => {
  const cats = Array.from({ length: 30 }, (_, i) => { const of: OfficeThingKey = [desk.owner as string, 'mug', i - 15, 0]; return { of, at: catLandsAt(land, desk, of, i) as { x: number; z: number } }; });
  const thrown = cats.map((one, i) => ({ of: one.of, at: { x: 15.123 + i * 0.013, z: 8.456 } }));
  assert.equal(catRoomLeft(land, [], 28), CAT_MESS.once);
  assert.equal(catRoomLeft(land, cats.slice(0, 7), 28), 5); assert.equal(catRoomLeft(land, cats.slice(0, 12), 28), 0); assert.equal(catRoomLeft(land, cats.slice(0, 20), 28), 0);
  assert.equal(catRoomLeft(land, thrown.slice(0, 25), 28), 3, '사람이 던져 둔 것이 많으면 덜 떨어뜨린다'); assert.equal(catRoomLeft(land, thrown.slice(0, 28), 28), 0);
});

test('고르기: 씨앗으로 뽑아 책상을 따라 놓인 차례로 세운다', () => {
  const things = Array.from({ length: 6 }, (_, i) => thing(i)), picked = catPickThings(things, 3, 9);
  assert.equal(picked.length, 3); assert.deepEqual(picked, catPickThings(things.slice().reverse(), 3, 9));
  assert.deepEqual(picked.map((one) => one.x), picked.map((one) => one.x).sort((a, b) => a - b));
  assert.deepEqual(catPickThings(things, 0, 9), []); assert.equal(new Set(picked.map((one) => key(one.of))).size, 3);
});

test('잡동사니: 스물넷까지 · 3분 뒤 흐려지며 사라지고 · 누르면 내 화면에서 치워진다', () => {
  const litter = new CatLitter(), fall = (i: number) => ({ id: `f${i}`, at: NOW + i * 10, long: 0.6, from: { x: 3, z: 4, y: 0.77 }, to: { x: 5 + i * 0.5, z: 7 }, up: 0.1, turn: 0.3, rest: 0 as const, name: 'pen' });
  litter.add(Array.from({ length: 30 }, (_, i) => fall(i)));
  assert.equal(litter.seen(NOW + 5000).length, CAT_MESS.clutter);
  assert.equal(litter.seen(NOW + 5000)[0].fall.id, 'f6', '오래된 것부터 빠진다');
  const { rev } = litter;
  litter.add([fall(20)]);
  assert.equal(litter.rev, rev, '같은 것은 두 번 놓이지 않는다');
  assert.equal(litter.at(5 + 20 * 0.5 + 0.1, 7, NOW + 5000), 'f20'); assert.equal(litter.at(50, 50, NOW + 5000), null);
  assert.equal(litter.drop('f20'), true); assert.equal(litter.drop('f20'), false); assert.equal(litter.seen(NOW + 5000).length, 23);
  assert.ok(litter.seen(NOW + CAT_MESS.clutterFor - 1500)[0].fade < 0.5);
  assert.equal(litter.seen(NOW + CAT_MESS.clutterFor + 500).length, 0);
  assert.equal(litter.busy(NOW + 5000), false);
});

test('잡동사니: 떨어뜨리는 이름마다 그림이 있다', () => { for (const name of CAT_FALL_NAMES) assert.ok(catClutter(name).data.some((value, i) => i % 4 === 3 && value > 0), name); });

// ─── 화면의 고양이 ───

const seen = (x: number, z: number, more: Partial<CatSeen> = {}): CatSeen => ({ x, z, y: 0, ground: 0, dir: 0, move: 'sit', t: 0, step: { t0: 0, t1: 1, move: 'sit', x, z, y: 0, dir: 0 }, ...more });

test('화면의 고양이: 조금 어긋나면 잇고, 같은 방이면 달려가고, 멀면 사라졌다 나타난다', () => {
  const near = new CatFollow();
  near.step(seen(9.5, 8.5), 0, land);
  let at = near.step(seen(10.2, 8.5), 16, land);
  assert.ok(at && at.x < 9.9, '한 번에 튀지 않는다');
  for (let t = 32; t < 700; t += 16) at = near.step(seen(10.2, 8.5), t, land);
  assert.ok(at && Math.abs(at.x - 10.2) < 0.02);

  const run = new CatFollow();
  run.step(seen(9.5, 8.5), 0, land);
  at = run.step(seen(14.5, 8.5), 16, land);
  let ran = 0, last = 9.5;
  for (let t = 32; t < 2000; t += 16) { at = run.step(seen(14.5, 8.5), t, land); if (at?.move === 'run') ran++; assert.ok(at && Math.abs(at.x - last) < 0.4, '걸음보다 크게 튀지 않는다'); last = at.x; assert.equal(at.alpha, 1); }
  assert.ok(ran > 20); assert.ok(at && Math.abs(at.x - 14.5) < 0.05);

  const far = new CatFollow();
  far.step(seen(2.5, 9.5), 0, land);
  let low = 1;
  for (let t = 16; t < 400; t += 16) { at = far.step(seen(18.5, 9.5), t, land); low = Math.min(low, at?.alpha ?? 1); }
  assert.ok(low < 0.4); assert.ok(at && at.x === 18.5 && at.alpha === 1);
  // A window that was hidden for a while does not run after what it missed.
  at = far.step(seen(4.5, 9.5), 60_000, land);
  assert.ok(at && at.x === 4.5 && at.alpha === 1);
  assert.equal(far.step(null, 60_016, land), null);
});

test('졸졸: 멀어지면 길을 따라 쫓고, 곁에 오면 올려다본다', () => {
  const heel = new CatHeel(), step = seen(9.5, 8.5).step;
  let t = 0, at = heel.step({ x: 9.5, z: 9.5 }, { x: 9.5, z: 8.5 }, t, land, step);
  for (; t < 6000; t += 50) { at = heel.step({ x: 16.5, z: 9.5 }, { x: 9.5, z: 8.5 }, t, land, step); assert.ok(land.clear(at.x, at.z)); }
  assert.ok(Math.hypot(at.x - 16.5, at.z - 9.5) < 1.5); assert.equal(at.move, 'gaze'); assert.equal(at.dir, 2);
});
