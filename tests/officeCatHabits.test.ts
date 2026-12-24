// 엉뚱한 버릇의 화면 — 상자의 몸짓 · 볕 조각 · 사이렌에 털 세우기 · 우는 입 · 수첩의 '지금'. 언제 하는지는 officeCatDay · Brain 에서, 그림이 어떻게 보이는지는 앱과 같은 엔진에서
// 따로 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_CAT_TUNE } from '../src/shared/officeCat.ts';
import type { OfficeCatStage } from '../src/shared/officeCat.ts';
import { catDaily, catPlayOf } from '../src/features/office/cat/catAnchor.ts';
import type { CatAnchor, CatPlay } from '../src/features/office/cat/catAnchor.ts';
import { catFar, catSeed } from '../src/features/office/cat/catDice.ts';
import { catBoxAt } from '../src/features/office/cat/catHabits.ts';
import { CAT_CRATE, catToday } from '../src/features/office/cat/catCrate.ts';
import type { CatCrate } from '../src/features/office/cat/catCrate.ts';
import { catDayOf, catSlotKind, catSlotPlan, catSlotStart } from '../src/features/office/cat/catDay.ts';
import type { CatWorld } from '../src/features/office/cat/catDay.ts';
import { catDoing, kittenDoing } from '../src/features/office/cat/catDoing.ts';
import { kittenAlong, kittenHome } from '../src/features/office/cat/kittenDay.ts';
import { kittenPlayOf, kittenSeenAt } from '../src/features/office/cat/kittenPlay.ts';
import { CatFollow } from '../src/features/office/cat/catFollow.ts';
import type { CatShown } from '../src/features/office/cat/catFollow.ts';
import { CAT_STEP, buildCatLand } from '../src/features/office/cat/catLand.ts';
import type { CatDir, CatLand } from '../src/features/office/cat/catLand.ts';
import { catSeenAt } from '../src/features/office/cat/catPlan.ts';
import type { CatPlan, CatStep } from '../src/features/office/cat/catPlan.ts';
import { CatSprite } from '../src/features/office/cat/render/CatSprite.ts';
import { CatCrateWalk, catCrateSeen } from '../src/features/office/cat/render/catCrateView.ts';
import { catPose } from '../src/features/office/cat/render/catManner.ts';
import { CatScare } from '../src/features/office/cat/render/catScare.ts';
import type { CatScareSense } from '../src/features/office/cat/render/catScare.ts';
import { CatSunPatch, catSunLit, catSunRay, catSunRim } from '../src/features/office/cat/render/catSunlight.ts';
import type { CatRay } from '../src/features/office/cat/render/catSunlight.ts';
import { officeRoomAt, officeSameRoom } from '../src/features/office/domain/officeGrid.ts';
import { createOfficeFineView } from '../src/features/office/render/officeDeskFine.ts';
import { catOffice, catSunOffice } from './helpers/officeCatWorld.ts';

const TODAY = catDayOf(Date.UTC(2026, 11, 23, 3)), VIEW = { yaw: 0, flat: 1, reduce: false };
const worldOf = (layout = catOffice()): CatWorld => ({ land: buildCatLand(layout), tune: OFFICE_CAT_TUNE, sky: () => 'sun' });
/** The first plans of the coming days that have this in them. */
function* plansWith(world: CatWorld, fits: (step: CatStep) => boolean, days = 20): Generator<CatPlan> {
  for (let n = TODAY; n < TODAY + days; n++) for (let k = 0; k < 144; k++) { const plan = catSlotPlan(world, n, k); if (plan?.steps.some(fits)) yield plan; }
}
const some = <T>(from: Iterable<T>, many: number): T[] => { const out: T[] = []; for (const one of from) { out.push(one); if (out.length === many) break; } assert.equal(out.length, many); return out; };

// ─── 볕 ───

test('볕 조각: 고양이가 누운 자리에 있다가 먼저 옆으로 미끄러져 가고, 고양이는 그늘에서 깨어 따라간다', () => {
  const world = worldOf(catSunOffice()), moves = (plan: CatPlan) => plan.steps.flatMap((step, i) => (step.spot?.kind === 'sun' && step.move === 'walk' && plan.steps[i - 1]?.move === 'stretch' ? [{ step, wakes: plan.steps[i - 1].t0, from: plan.steps[i - 1] }] : []));
  let slid = 0;
  for (const plan of some(plansWith(world, (step) => step.spot?.kind === 'sun' && step.move === 'walk'), 30)) {
    let was: CatRay | null = null;
    for (let t = plan.t0; t < plan.t1; t += 250) {
      const ray = catSunRay(plan, t);
      if (ray && was) {
        const jump = Math.hypot(ray.x - was.x, ray.z - was.z);
        // Another place is another ray: the old one goes out first.
        assert.ok(jump < 0.12 || was.fade < 0.2 || ray.fade < 0.2, `볕이 ${jump.toFixed(2)}칸 튄다`);
      }
      was = ray;
    }
    for (const { step, wakes, from } of moves(plan)) {
      const early = catSunRay(plan, wakes - 60_000), late = catSunRay(plan, wakes - 500), at = { x: from.x, y: from.y, z: from.z }, to = { x: step.spot?.x ?? 0, y: step.y, z: step.spot?.z ?? 0 };
      if (early && Math.hypot(early.x - at.x, early.z - at.z) < 0.1) assert.equal(catSunLit(early, at), 1, '누워 있는 동안은 볕 안이다');
      assert.ok(late && Math.hypot(late.x - to.x, late.z - to.z) < 0.1, '깰 때는 볕이 벌써 다음 자리에 가 있다');
      assert.ok(catSunLit(late, at) < 0.75, `그늘에서 깬다: ${catSunLit(late, at)}`);
      assert.equal(catSunLit(late, to), 1);
      const still = catSunRay(plan, wakes - 20_000, true);
      assert.ok(still && Math.hypot(still.x - at.x, still.z - at.z) < 0.1, '움직임 최소면 미끄러지지 않고 제때 옮겨 간다');
      slid++;
    }
  }
  assert.ok(slid > 20, `${slid}`);
  const [calm] = some(plansWith(world, (step) => step.move === 'curl'), 1);
  if (!calm.steps.some((step) => step.spot?.kind === 'sun')) assert.equal(catSunRay(calm, calm.t0), null);
  assert.equal(catSunRay(null, 0), null);
});

/** 한 장에서 다음 장까지: 옅을 때가 아니면 자리가 튀지 않고, 짙기도 한꺼번에 달라지지 않는다. */
const smooth = (was: CatRay | null, ray: CatRay | null, why: string): void => {
  assert.ok(Math.abs((ray?.fade ?? 0) - (was?.fade ?? 0)) < 0.11, `${why}: 짙기가 ${was?.fade ?? 0} → ${ray?.fade ?? 0}`);
  if (was && ray && Math.min(was.fade, ray.fade) > 0.06) assert.ok(Math.hypot(ray.x - was.x, ray.z - was.z) < 0.15, `${why}: 자리가 튄다`);
};

test('볕 조각: 칸이 볕에서 시작하면 고양이가 닿을 때 벌써 비쳐 들어 있고, 볕의 칸이 끝나면 서서히 옅어진다', () => {
  const world = worldOf(catSunOffice()), sunny = (n: number, k: number) => catSlotKind(world, n, k) === 'sun';
  let came = 0, went = 0;
  for (let n = TODAY; n < TODAY + 16; n++) for (let k = 48; k < 108; k++) {
    if (sunny(n, k) === sunny(n, k + 1)) continue;
    const patch = new CatSunPatch(), turn = catSlotStart(n, k + 1);
    let was: CatRay | null = null;
    for (let t = turn - 14_000; t < turn + 14_000; t += 100) {
      const ray = patch.step(catSunRay(catDaily(world, t), t), t, false);
      if (t > turn - 14_000) smooth(was, ray, `${n}/${k}`);
      was = ray;
      if (t !== turn) continue;
      if (sunny(n, k + 1)) { assert.ok(ray && ray.fade > 0.9, `${n}/${k}: 고양이가 왔는데 볕이 ${ray?.fade ?? 0}`); came++; }
    }
    if (sunny(n, k)) { assert.equal(was, null, '다 옅어졌다'); went++; }
  }
  assert.ok(came > 8 && went > 8, `${came} · ${went}`);
});

test('볕에서 쓰다듬으면: 볕은 그 자리에 그대로 있고, 고양이는 그 볕에서 이어서 잔다. 안아 들면 볕은 서서히 옅어진다', () => {
  // The big sofa stands by the west window: there it lies on the floor, or up there.
  const office = catSunOffice(), world = worldOf({ ...office, props: office.props.map((prop) => (prop.id === 'sofa-1' ? { ...prop, x: 1, z: 8 } : prop)) }), basks = (step: CatStep) => step.spot?.kind === 'sun' && !step.path && !step.to && step.t1 - step.t0 > 60_000;
  let kept = 0, sofa = 0;
  for (const plan of [...some(plansWith(world, (step) => basks(step) && step.y === 0), 14), ...some(plansWith(world, (step) => basks(step) && step.y > 0), 8)]) {
    const lies = plan.steps.find(basks) as CatStep, t = Math.round(lies.t0 + 9_000), round = (value: number) => Math.round(value * 100) / 100;
    const by = (more: Partial<CatAnchor>): CatPlay => catPlayOf(world, { k: 'd', c: 0, a: 'pet', n: t, t, r: 4242 + kept, u: 'user-a', x: round(lies.x), z: round(lies.z), ...(lies.y > 0 ? { y: lies.y } : {}), to: [round(lies.x + 0.8), round(lies.z)], ...more });
    if (lies.y > 0) sofa++;
    for (const l of [2, 3, 4, 5] as OfficeCatStage[]) {
      const play = by({ l, w: 12 }), patch = new CatSunPatch();
      let was = patch.step(catSunRay(plan, t - 100), t - 100, false);
      for (let now = t; now < play.busy; now += 100) {
        const ray = patch.step(catSunRay(play.plan, now), now, false);
        smooth(was, ray, `하트 ${l}`); was = ray;
        assert.ok(ray && ray.fade === 1 && Math.hypot(ray.x - lies.x, ray.z - lies.z) < 0.05, `하트 ${l}: 볕이 제자리에 있다`);
      }
      if (play.busy > plan.t1 - 90_000) continue;
      const after = catSeenAt(play.plan, play.busy + 30_000);
      assert.equal(after.step.spot?.kind, 'sun'); assert.equal(after.step.spot?.id, lies.spot?.id, '그 볕에서 이어서 잔다');
      kept++;
    }
    const lifted = by({ a: 'lift', l: 5 }), patch = new CatSunPatch();
    let was = patch.step(catSunRay(plan, t - 100), t - 100, false);
    for (let now = t; now < t + 6_000; now += 100) { const ray = patch.step(catSunRay(lifted.plan, now), now, false); smooth(was, ray, '안아 들었다'); was = ray; }
    assert.equal(was, null);
  }
  assert.ok(kept > 40 && sofa > 2, `${kept} · 소파 ${sofa}`);
});

test('볕 조각의 몸놀림: 처음과 오래 쉰 뒤에는 바로 그 자리, 가까우면 미끄러지고, 멀면 옅어졌다가 새로 비쳐 든다', () => {
  const at = (x: number, more: Partial<CatRay> = {}): CatRay => ({ x, z: 0, y: 0, flat: true, toward: 1, lean: 0.2, wide: 1.1, deep: 1.3, fade: 1, ...more });
  const patch = new CatSunPatch();
  assert.deepEqual(patch.step(at(2), 1000, false), at(2), '처음부터 볕에 있었으면 바로');
  assert.equal(patch.moving, false);
  const run = (to: CatRay | null, from: number, ms: number, reduce = false): Array<CatRay | null> => Array.from({ length: ms / 50 }, (_, i) => patch.step(to, from + i * 50, reduce));
  const near = run(at(2.75, { lean: 0.26 }), 1050, 3000);
  assert.ok(near.every((ray) => ray?.fade === 1)); assert.equal(near[near.length - 1]?.x, 2.75); assert.equal(near[near.length - 1]?.lean, 0.26); assert.equal(patch.moving, false);
  assert.ok(near.slice(1).every((ray, i) => Math.abs((ray?.x ?? 0) - (near[i]?.x ?? 0)) < 0.07));
  const far = run(at(6), 4050, 14_000), low = far.findIndex((ray) => ray?.x === 6);
  assert.ok(low > 80 && (far[low]?.fade ?? 1) < 0.1 && (far[low - 1]?.fade ?? 0) < 0.1, '다 옅어지고 나서 자리를 옮긴다'); assert.deepEqual(far[far.length - 1], at(6));
  far.slice(1).forEach((ray, i) => smooth(far[i], ray, '멀리'));
  // Another window's light, or the sofa's, does not slide over the floor either.
  assert.equal(run(at(6.2, { y: 0.45 }), 18_050, 400).at(-1)?.y, 0);
  assert.equal(patch.step(null, 60_000, false), null, '한참 만에 다시 그리면 지금의 볕 그대로'); assert.deepEqual(patch.step(at(1), 60_050, true), at(1), '움직임 최소면 바로'); assert.equal(patch.step(null, 60_100, true), null);
  assert.deepEqual(patch.step(at(3), 90_000, false), at(3));
  patch.clear();
  assert.deepEqual(patch.step(at(9), 90_050, false), at(9), '볕을 보지 않던 화면에서는 바로 켜진다');
});

test('볕을 받은 털: 창이 있는 쪽의 높은 데서 들고, 화면을 돌리면 따라 돈다', () => {
  const ray: CatRay = { x: 0, z: 0, y: 0, flat: true, toward: 1, lean: 0.2, wide: 1.1, deep: 1.3, fade: 1 };
  const north = catSunRim(ray, 0), south = catSunRim({ ...ray, toward: -1 }, 0), west = catSunRim({ ...ray, flat: false }, 0);
  assert.ok(north.dir[1] > 0.8 && south.dir[1] > 0.8);
  assert.ok(north.dir[2] < south.dir[2]); assert.ok(west.dir[0] < -0.4);
  assert.equal(new Set([north.id, south.id, west.id]).size, 3);
  assert.equal(catSunRim(ray, Math.PI).id, south.id, '반 바퀴 돌리면 뒤에서 들던 볕이 앞에서 든다');
  assert.equal(catSunLit(ray, { x: 0, y: 0, z: 0 }), 1); assert.equal(catSunLit(ray, { x: 1.2, y: 0, z: 0 }), 0); assert.equal(catSunLit(ray, { x: 0, y: 0.77, z: 0 }), 0, '책상 위에는 들지 않는다'); assert.equal(catSunLit(null, { x: 0, y: 0, z: 0 }), 0);
});

// ─── 상자 ───

/** A day with a box, and a plan of it with this in it. */
function boxed(fits: (step: CatStep) => boolean): { plan: CatPlan; land: CatLand; home: CatCrate; world: CatWorld } {
  const world = worldOf(), [plan] = some(plansWith(world, (step) => step.spot?.kind === 'box' && fits(step)), 1), land = catToday(world.land, catDayOf(plan.t0));
  assert.ok(land.crate);
  return { plan, land, home: land.crate, world };
}

test('상자: 눈만 내놓을 때와 숨을 때 고양이는 내려가고, 숨으면 뚜껑이 덮인다', () => {
  for (const tuck of ['eyes', 'lid'] as const) {
    const { plan, home } = boxed((step) => step.tuck === tuck && !step.path && step.t1 - step.t0 > 1500), step = plan.steps.find((one) => one.tuck === tuck && !one.path && one.t1 - one.t0 > 1500) as CatStep;
    const { view, sink, mid, dir } = catCrateSeen(home, plan, step.t0 + 1200, VIEW);
    assert.ok(sink > 0.25, `${tuck}: ${sink}`); assert.equal(mid, 1); assert.ok(dir !== null);
    assert.ok(tuck === 'lid' ? view.flaps.every((flap) => flap < 0.2) : view.flaps.every((flap) => flap > 0.6), `${tuck}: ${view.flaps}`);
    assert.deepEqual([view.lift, view.roll, view.pitch, view.paws], [0, 0, 0, null]);
  }
  const { plan, home } = boxed((step) => step.move === 'curl'), step = plan.steps.find((one) => one.spot?.kind === 'box' && one.move === 'curl') as CatStep, seen = catCrateSeen(home, plan, step.t0 + 5000, VIEW);
  assert.ok(seen.sink > 0 && seen.sink < 0.25, '그냥 앉거나 자면 엉덩이만 들어간다'); assert.equal(seen.mid, 0);
  // Nobody in it, or the cat is with somebody: a box with its flaps open.
  assert.deepEqual(catCrateSeen(home, null, 0, VIEW), { view: { x: home.x, z: home.z, lift: 0, roll: 0, pitch: 0, press: 1, flaps: [1, 1.7, 1.7], paws: null }, sink: 0, mid: 0, dir: null, next: Infinity });
});

test('상자: 상자째 걸으면 들려서 뒤뚱거리고, 딛고 있는 앞발은 바닥에서 미끄러지지 않는다', () => {
  const { plan, home } = boxed((step) => !!step.path), step = plan.steps.filter((one) => one.spot?.kind === 'box' && one.path).sort((a, b) => (b.path?.far ?? 0) - (a.path?.far ?? 0))[0];
  let steps = 0, rolled = 0, was: { x: number; z: number; up: number } | null = null;
  for (let t = step.t0 + 600; t < step.t1 - 600; t += 16) {
    const at = catSeenAt(plan, t), { view, next } = catCrateSeen(at, plan, t, VIEW);
    assert.equal(next, 0); assert.ok(view.paws); assert.ok(view.lift > 0.05);
    const paw = view.paws[0], here = { x: at.x + paw.x, z: at.z + paw.z, up: paw.up };
    if (was && paw.up === 0 && was.up === 0) assert.ok(Math.hypot(here.x - was.x, here.z - was.z) < 0.004, `딛은 발이 ${Math.hypot(here.x - was.x, here.z - was.z).toFixed(3)}칸 미끄러진다`);
    if (was && paw.up > 0 && was.up === 0) steps++;
    rolled = Math.max(rolled, Math.abs(view.roll) + Math.abs(view.pitch));
    was = here;
  }
  assert.ok(steps >= 3, `${steps}걸음`); assert.ok(rolled > 0.02);
  const calm = catCrateSeen(home, plan, (step.t0 + step.t1) / 2, { ...VIEW, reduce: true });
  assert.deepEqual([calm.view.lift, calm.view.roll, calm.view.paws], [0, 0, null], '움직임 최소면 뒤뚱거리지 않는다');
});

test('상자: 걸어 나온 데서 고양이만 빠져나가면 스르륵 제자리로 돌아간다', () => {
  const { plan, home } = boxed((step) => !!step.path), step = plan.steps.find((one) => one.spot?.kind === 'box' && one.path) as CatStep, walk = new CatCrateWalk();
  const out = catSeenAt(plan, step.t1 - 1);
  assert.deepEqual({ ...walk.step(home, { x: out.x, z: out.z, step }, 0.016) }, { of: `${home.x},${home.z}`, x: out.x, z: out.z });
  assert.equal(walk.away, false);
  // Somebody called it: it is gone in one leap, its box still out there.
  let at = { x: out.x, z: out.z }, frames = 0;
  do { const to = walk.step(home, { x: 1, z: 9, step: null }, 0.016); assert.ok(Math.hypot(to.x - at.x, to.z - at.z) < 0.04); at = { x: to.x, z: to.z }; } while (walk.away && ++frames < 1000);
  assert.deepEqual(at, { x: home.x, z: home.z });
  // A window that was hidden for a while finds it at home.
  walk.step(home, { x: out.x, z: out.z, step }, 0.016);
  const back = walk.step(home, null, 9);
  assert.deepEqual([back.x, back.z, walk.away], [home.x, home.z, false]);
});

test('상자: 걸어 나온 데가 벽 곁이면, 벽 너머가 아니라 같은 방의 바닥으로 뛰어내린다', () => {
  // South of the office is the terrace, behind a wall; north of it the lounge.
  for (const [x, z, out] of [[5.5, 7.5, 10.1], [3.5, 8.5, 10.4], [8.5, 2.5, 0.4], [16.5, 7.5, 10.1]]) {
    const today = buildCatLand(catOffice()).with({ x, z, out: { x, z: out } });
    for (let k = 1; k <= 13; k++) {
      const at = { x, z: z + (out - z) * k / 13 }, spot = catBoxAt(today, at.x, at.z, CAT_CRATE.floor);
      assert.ok(spot, `${x}, ${at.z.toFixed(2)}`);
      assert.ok(officeSameRoom(today.grid, at, spot.stand), `${x}, ${at.z.toFixed(2)} → ${spot.stand.x}, ${spot.stand.z}: 벽 너머다`);
      assert.ok(catFar(at.x, at.z, spot.stand.x, spot.stand.z) < 1.7, `${x}, ${at.z.toFixed(2)}: 한 번에 뛸 거리다`);
    }
  }
});

test('상자 안에서 쓰다듬으면: 낯선 손에는 뚜껑을 덮고 숨고, 아는 손에는 고개를 내밀고 비빈다. 어느 쪽이든 상자 안에 있다', () => {
  const { home, world, land, plan } = boxed((step) => step.tuck === 'eyes'), t = plan.t0 + 60_000;
  for (const stage of [1, 2, 3, 4, 5] as OfficeCatStage[]) {
    const anchor: CatAnchor = { k: 'd', c: 0, a: 'pet', n: t, t, r: 7 + stage, x: home.x, z: home.z, y: CAT_CRATE.floor, u: 'user-a', l: stage, to: [home.x + 1, home.z] }, { plan: { steps: [first, second] } } = catPlayOf(world, anchor);
    assert.equal(first.spot?.kind, 'box', `${stage}`); assert.equal(first.move, 'gaze');
    assert.equal(first.tuck, stage === 1 ? 'lid' : undefined); assert.equal(first.purr, stage === 1 ? undefined : true);
    assert.ok(second && Math.abs(second.y - first.y) < 0.02);
  }
  assert.ok(land.by.box.length === 1);
});

test('상자와 볕만 있어도 그리고, 달라졌을 때만 다시 그린다', () => {
  const sprite = new CatSprite(createOfficeFineView()), { home, plan } = boxed((step) => step.tuck === 'lid'), { view: box } = catCrateSeen(home, null, 0, VIEW), ray: CatRay = { x: 3, z: 4, y: 0, flat: true, toward: 1, lean: 0.2, wide: 1.1, deep: 1.3, fade: 1 };
  assert.equal(sprite.show({ cat: null, bits: [], box, ray: null, flat: 1 }), true); assert.equal(sprite.visible, true);
  assert.equal(sprite.show({ cat: null, bits: [], box: { ...box }, ray: null, flat: 1 }), false);
  const shut = catCrateSeen(home, plan, (plan.steps.find((step) => step.tuck === 'lid') as CatStep).t0 + 1200, VIEW).view;
  assert.equal(sprite.show({ cat: null, bits: [], box: shut, ray: null, flat: 1 }), true);
  assert.equal(sprite.show({ cat: null, bits: [], box: null, ray, flat: 1 }), true); assert.equal(sprite.visible, true);
  assert.equal(sprite.show({ cat: null, bits: [], box: null, ray: { ...ray, fade: 0.5 }, flat: 1 }), true);
  assert.equal(sprite.show({ cat: null, bits: [], box: null, ray: null, flat: 1 }), true); assert.equal(sprite.visible, false);
  sprite.dispose();
});

// ─── 털 세우기 ───

const land = buildCatLand(catOffice()), T0 = Date.UTC(2026, 11, 23, 4);
const here = (more: Partial<CatShown> = {}): CatShown => ({ x: 10.5, z: 7.5, y: 0, ground: 0, dir: 0, move: 'gaze', t: 1, alpha: 1, step: null, ...more });
const sense = (more: Partial<CatScareSense>): CatScareSense => ({ ring: false, safe: false, anchor: null, now: T0, yaw: 0, land, reduce: false, ...more });
/** The siren rings for three seconds; what the cat on the screen does until it is over it. */
function scared(from: CatShown, more: Partial<CatScareSense> = {}, rings = 3000): { frames: Array<CatShown & { at: number }>; scare: CatScare } {
  const scare = new CatScare(), frames: Array<CatShown & { at: number }> = [];
  let shown: CatShown | null = from;
  for (let at = 0; at < 20_000; at += 16) {
    const now = scare.frame(shown, sense({ now: T0 + at, ring: at < rings, ...more }));
    if (!now) { if (at > rings) break; continue; }
    frames.push({ ...now, at }); shown = now;
  }
  return { frames, scare };
}

test('사이렌: 펄쩍 뛰어 털을 세우고 옆걸음으로 물러난다. 조용해지면 그 자리에서 세수한다', () => {
  const { frames, scare } = scared(here()), puffed = frames.filter((one) => one.move === 'puff'), washing = frames.filter((one) => one.move === 'groom');
  assert.ok(frames.every((one) => one.move === 'puff' || one.move === 'groom'));
  assert.ok(Math.max(...puffed.map((one) => one.y)) > 0.5, '펄쩍 뛴다');
  assert.deepEqual([puffed[0].step?.emotes?.[0][0], puffed[0].step?.voice?.[0][0]], ['bang', 'hiss']);
  assert.ok(puffed[puffed.length - 1].at > 3000 && puffed[puffed.length - 1].at < 4600, `${puffed[puffed.length - 1].at}`);
  const end = washing[0], [dx, dz] = CAT_STEP[puffed[0].dir], back = (10.5 - end.x) * dx + (7.5 - end.z) * dz;
  assert.ok(back > 0.5, `보는 쪽의 반대로 물러난다: ${back.toFixed(2)}`);
  assert.ok(puffed[0].dir === 2 || puffed[0].dir === 6, '옆모습이 보인다');
  assert.ok(washing.length * 16 > 4800 && washing.every((one) => one.x === end.x && one.z === end.z));
  for (let i = 1; i < frames.length; i++) assert.ok(Math.hypot(frames[i].x - frames[i - 1].x, frames[i].z - frames[i - 1].z) < 0.06 && Math.abs(frames[i].y - frames[i - 1].y) < 0.12, '튀지 않는다');
  for (const one of frames) assert.ok(land.clear(one.x, one.z), '벽이나 가구 속으로 물러나지 않는다');
  assert.equal(scare.busy, false);
});

test('사이렌: 구석에서는 빈 쪽으로, 책상 위에서는 그 자리에서 놀란다. 화면을 돌려도 옆모습이다', () => {
  for (const yaw of [0, 1, 2, 3]) for (const spot of [{ x: 0.5, z: 9.5 }, { x: 19.5, z: 9.5 }, { x: 8.5, z: 4.5 }]) {
    const { frames } = scared(here(spot), { yaw });
    for (const one of frames) assert.ok(land.clear(one.x, one.z) && land.ground(Math.floor(one.x), Math.floor(one.z)), `${yaw} ${spot.x}: ${one.x.toFixed(2)}, ${one.z.toFixed(2)}`);
    assert.ok([2, 6].includes((frames[0].dir - 2 * yaw + 16) % 8), '화면에서 옆을 본다');
  }
  const { frames } = scared(here({ x: 3, z: 4.4, y: 0.77, ground: 0.77 }));
  assert.ok(frames.every((one) => one.x === 3 && one.z === 4.4 && one.y >= 0.77));
});

test('사이렌: 품 · 상자 · 무릎에서는 놀라지 않고, 새 반응이 오면 그만두며, 시계가 뒤로 맞춰져도 멈춰 있지 않다', () => {
  const calm = new CatScare();
  assert.equal(calm.frame(here(), sense({ ring: true, safe: true })), null);
  assert.equal(calm.frame(here(), sense({ ring: true, now: T0 + 16 })), null, '울리는 중에 내려놓아도 그때 새로 놀라지 않는다');
  assert.equal(new CatScare().frame(null, sense({ ring: true })), null);

  const anchor = { u: 'user-a' } as CatAnchor, busy = new CatScare();
  assert.ok(busy.frame(here(), sense({ ring: true, anchor }))); assert.ok(busy.frame(here(), sense({ ring: true, anchor, now: T0 + 500 })), '하던 반응은 그대로여도 놀란다');
  assert.equal(busy.frame(here(), sense({ ring: true, anchor: { ...anchor }, now: T0 + 600 })), null, '누가 만졌다');
  const back = new CatScare();
  assert.ok(back.frame(here(), sense({ ring: true })));
  assert.equal(back.frame(here(), sense({ ring: true, now: T0 - 60_000 })), null);

  const { frames } = scared(here(), { reduce: true });
  assert.ok(frames.every((one) => one.x === 10.5 && one.z === 7.5 && one.y === 0), '움직임 최소면 제자리에서 털만 세운다');

  // The window is hidden while it rings; an hour later nobody finds the cat still washing where it once was.
  const long = new CatScare();
  assert.ok(long.frame(here(), sense({ ring: true }))); assert.ok(long.frame(here(), sense({ ring: true, now: T0 + 500 })));
  assert.equal(long.frame(here(), sense({ now: T0 + 3_600_000 })), null); assert.equal(long.busy, false);
});

test('놀란 뒤: 가까우면 걸어서, 멀면 달려서 제 할 일로 돌아가고, 한 장에 크게 튀지 않는다', () => {
  for (const [far, gait] of [[0.9, 'walk'], [4, 'run']] as const) {
    const follow = new CatFollow(), step: CatStep = { t0: T0, t1: T0 + 60_000, move: 'gaze', x: 10.5, z: 7.5, y: 0, dir: 0 as CatDir }, plan: CatPlan = { t0: T0, t1: step.t1, steps: [step] };
    follow.stay(here({ x: 10.5 + far }), T0);
    let last = 10.5 + far, moved = 0, t = T0 + 16, shown: CatShown | null = null;
    for (; t < T0 + 6000; t += 16) {
      shown = follow.step(catSeenAt(plan, t), t, land);
      assert.ok(shown && shown.alpha === 1 && Math.abs(shown.x - last) < 0.14, `${far}칸: ${shown?.x} ← ${last}`);
      if (shown.move === gait) moved++;
      last = shown.x;
    }
    assert.ok(moved > 10, `${far}칸이면 ${gait}`); assert.ok(shown && Math.abs(shown.x - 10.5) < 0.02 && shown.move === 'gaze');
  }
});

test('놀란 사이에 제 할 일이 멀리 옮겨 갔으면: 놀라던 그 자리 · 그 모습에서 사라져 거기에 나타난다', () => {
  const follow = new CatFollow(), at = (x: number, z: number, move: 'gaze' | 'loaf'): CatPlan => ({ t0: T0, t1: T0 + 60_000, steps: [{ t0: T0, t1: T0 + 60_000, move, x, z, y: 0, dir: 0 }] });
  for (let t = T0; t < T0 + 500; t += 16) follow.step(catSeenAt(at(10.5, 7.5, 'loaf'), t), t, land);
  // It hopped back three steps, and washes there; meanwhile its day went on far away.
  let t = T0 + 500;
  for (; t < T0 + 4000; t += 16) follow.stay(here({ x: 9.6, move: 'groom' }), t);
  const seen: CatShown[] = [];
  for (const end = t + 400; t < end; t += 16) { const shown = follow.step(catSeenAt(at(2.5, -3.5, 'gaze'), t), t, land); assert.ok(shown); seen.push(shown); }
  const going = seen.filter((one) => one.alpha < 1 && one.z > 0), there = seen[seen.length - 1];
  assert.ok(going.length > 2);
  for (const one of going) assert.deepEqual([one.x, one.z, one.move], [9.6, 7.5, 'groom']);
  assert.deepEqual([there.x, there.z, there.alpha], [2.5, -3.5, 1]);
});

// ─── 수첩의 '지금' ───

test('수첩의 지금: 하루와 반응의 어느 줄에도 온전한 한 문장이 있고, 새 버릇에는 저마다의 문장이 있다', () => {
  const world = worldOf(catSunOffice()), names: Record<string, string> = { 'user-a': '가온', 'user-b': '나래' }, said = new Set<string>();
  const read = (land: CatLand, plan: CatPlan, play: CatPlay | null, me = 'user-b') => {
    for (const step of plan.steps) for (const part of [0.02, 0.6]) {
      const at = step.t0 + (step.t1 - step.t0) * part, { feeling, doing } = catDoing({ at, seen: catSeenAt(plan, at), play, tie: null, land, me, nameOf: (u) => names[u] ?? '다솜', roomOf: (x, z) => land.grid.rooms[officeRoomAt(land.grid, Math.floor(x), Math.floor(z))]?.name ?? '' });
      assert.match(doing, /^[가-힣0-9 ']+어요$|^[가-힣0-9 ']+해요$/, doing); assert.doesNotMatch(doing, / {2}/); assert.ok(['sleepy', 'excited', 'bored', 'aloof', 'relaxed'].includes(feeling));
      said.add(doing);
    }
  };
  for (let n = TODAY; n < TODAY + 9; n++) for (let k = 48; k < 120; k++) read(catToday(world.land, n), catSlotPlan(world, n, k) as CatPlan, null);
  for (const sentence of [
    '상자에서 눈만 내놓고 있어요', '상자 안에 숨어서 없는 척하고 있어요', '상자를 뒤집어쓰고 살금살금 걷고 있어요', '볕을 따라 자리를 옮기고 있어요', '냉장고 앞에서 밥 달라고 울고 있어요', '배고프지 않은 척하고 있어요',
    '러닝머신에서 뛰고 있어요', '러닝머신에 실려 뒤로 밀려나고 있어요', '러닝머신에서 굴러떨어졌어요', '원래 내리려던 참이었던 척하고 있어요',
  ]) assert.ok(said.has(sentence), sentence);
  assert.ok([...said].some((one) => one.startsWith('가온 님') && one.endsWith('드러누워 뭔가 치고 있어요')), '누구의 책상인지 적는다');

  const t = Date.UTC(2026, 11, 23, 1), at = { k: 'd', c: 0, n: t, t, r: 11, x: 10.5, z: 7.5 } as const, land = catToday(world.land, catDayOf(t)), tell = (more: Partial<CatAnchor>, me: string) => { said.clear(); const play = catPlayOf(world, { ...at, u: 'user-a', ...more } as CatAnchor); read(land, { ...play.plan, steps: play.plan.steps.filter((step) => step.t0 < play.busy) }, play, me); return [...said].join(' / '); };
  const bury = { a: 'bury', to: [12.5, 7.5] } as Partial<CatAnchor>, seat = { a: 'seat', p: 'chair-n0', w: 60, to: [9.5, 8.5] } as Partial<CatAnchor>;
  for (const words of ['이상한 냄새를 킁킁 맡고 있어요', '방구 냄새에 그대로 굳어 버렸어요', '가온 님의 방구를 열심히 묻고 있어요']) assert.ok(tell(bury, 'user-b').includes(words), words);
  assert.ok(tell(bury, 'user-a').includes('내 방구를 열심히 묻고 있어요'));
  for (const words of ['가온 님 의자를 노리고 있어요', '가온 님 의자를 차지하고 앉아 있어요']) assert.ok(tell(seat, 'user-b').includes(words), `${words}: ${tell(seat, 'user-b')}`);
  assert.ok(tell({ ...seat, m: 1 }, 'user-a').includes('나에게 의자를 비켜 주고 빤히 보고 있어요'));

  // the third turn: the post, the rod, the box that somebody opened
  const mail = { a: 'mail', p: 'desk-n1', g: 0, w: 900, to: [12.5, 7.5] } as Partial<CatAnchor>, post = { a: 'post', p: 'desk-n1', g: 0, to: [5, 6.5] } as Partial<CatAnchor>, swing = { a: 'swing', g: 1, to: [12.5, 7.5], l: 3 } as Partial<CatAnchor>, meet = { a: 'meet', to: [12.5, 7.5], m: 0, w: 22 } as Partial<CatAnchor>;
  const { owner } = land.homes.find((one) => one.desk === 'desk-n1') as { owner: string };
  for (const [what, me, words] of [
    [mail, 'user-a', '내 쪽지를 받으러 오고 있어요'], [mail, 'user-b', '가온 님의 쪽지를 받으러 가고 있어요'], [mail, 'user-b', '쪽지를 물고 딴청을 피우고 있어요'],
    [{ ...mail, w: undefined }, 'user-a', '맡았던 쪽지를 나에게 돌려주고 있어요'], [{ ...mail, w: undefined }, 'user-b', '가온 님에게 맡았던 쪽지를 돌려주고 있어요'],
    [post, owner, '내 책상에 쪽지를 가져왔어요'], [post, 'user-f', '다솜 님 책상에 쪽지를 가져다주고 있어요'],
    [swing, 'user-a', '내가 흔드는 낚싯대에 덤비고 있어요'], [swing, 'user-b', '가온 님이 흔드는 낚싯대에 덤비고 있어요'],
    [meet, 'user-a', '수상한 상자를 지켜보고 있어요'], [meet, 'user-b', '가온 님에게 온 상자를 지켜보고 있어요'],
  ] as const) assert.ok(tell(what as Partial<CatAnchor>, me).includes(words), `${words}: ${tell(what as Partial<CatAnchor>, me)}`);
});

// ─── 우는 입 ───

test('수첩의 아기 고양이: 어느 줄에도 이름 밑의 한마디가 있고, 누가 데리고 있는지와 정대준의 등을 알아본다', () => {
  const world = worldOf(), day = TODAY, said = new Set<string>(), nameOf = () => '다솜', more = { heels: false, me: 'user-a', nameOf };
  for (let n = day; n < day + 3; n++) for (let k = 0; k < 144; k += 2) {
    const big = catSlotPlan(world, n, k), home = kittenHome(world, n, k);
    assert.ok(big && home);
    const plan = kittenAlong(world, big, { t: catSlotStart(n, k), ...home }, catSeed('slot', n, k));
    for (const step of plan.steps) {
      const line = kittenDoing({ ...more, seen: kittenSeenAt(plan, (step.t0 + step.t1) / 2), play: null });
      assert.ok(line.length >= 2 && line.length <= 16 && !/undefined|null|NaN|[.]$/.test(line), line);
      said.add(line);
    }
  }
  for (const line of ['정대준 등에서 낮잠', '뒤뚱뒤뚱 걷는 중', '넘어짐', '갸웃거리는 중']) assert.ok(said.has(line), line);
  const play = (a: string, extra: object = {}) => kittenPlayOf(world, { k: 'd', c: 1, a, n: 5, t: 0, r: 3, u: 'user-b', x: 9.5, z: 8.5, ...extra } as never), now = (one: ReturnType<typeof play>, t: number, own = {}) => kittenDoing({ ...more, ...own, seen: kittenSeenAt(one.plan, t), play: one });
  assert.deepEqual([now(play('lift'), 10), now(play('lift', { u: 'user-a' }), 10), now(play('lift', { m: 1 }), 10), now(play('heli', { i: 2 }), 100), now(play('heli', { i: 2 }), 2_600)], ['다솜 님 품 안', '내 품 안', '다솜 님 머리 위', '날려는 중', '날고 있음']);
  assert.equal(kittenDoing({ ...more, heels: true, seen: kittenSeenAt(play('sit').plan, 10), play: null }), '졸졸 따라가는 중');
});

test('울면 입이 벌어지고, 다물면 원래 얼굴이다', () => {
  const at = here({ step: { t0: 0, t1: 5000, move: 'gaze', x: 0, z: 0, y: 0, dir: 0 }, opts: { eyes: { open: 1 } } }), of = (sing: Parameters<typeof catPose>[1]['sing']) => catPose(at, { yaw: 0, fish: null, twitch: null, held: null, reduce: false, sing }).frame.opts;
  assert.equal(of(null).mouth, undefined); assert.equal(of({ mouth: 'w' }).mouth, undefined);
  assert.equal(of({ mouth: 'yawn' }).mouth, 'yawn');
  assert.equal((of({ mouth: 'tongue', eyes: { open: 0.68 } }).eyes as { open: number }).open, 0.68, '눈꺼풀이 내려온다');
});
