import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeCatAnchor } from '../src/shared/officeCat.ts';
import { catDice, catFar } from '../src/features/office/cat/catDice.ts';
import { buildCatLand } from '../src/features/office/cat/catLand.ts';
import type { CatPoint } from '../src/features/office/cat/catLand.ts';
import { CAT_MEET, CAT_MEET_AT, CAT_MEET_COME, CAT_PARCEL, catParcelAt, catParcelSpot, catParcelWay } from '../src/features/office/cat/catParcel.ts';
import { catSeenAt } from '../src/features/office/cat/catPlan.ts';
import { officeHits, officeSameRoom } from '../src/features/office/domain/officeGrid.ts';
import { CatNet, catOffice, catSlotThat, checkCatPlan, randomCatOffice } from './helpers/officeCatWorld.ts';
import type { CatPc } from './helpers/officeCatWorld.ts';

/** 첫 만남의 셈: 상자를 놓을 데 · 정대준이 상자를 돌아가는 길 · 모두의 화면에서 같은 자리로 달려와 빈 상자를 차지하는 것. */

const NOW = Date.UTC(2026, 11, 24, 2), offices = [['처음 배치', DEFAULT_OFFICE_LAYOUT], ['고양이 사무실', catOffice()], ...Array.from({ length: 14 }, (_, i) => [`무작위 ${i}`, randomCatOffice(i + 1)] as const)] as const;
/** The box from the middle of it, as this screen sees it: to its right and to its front. */
const inside = (box: CatPoint, turn: number, { x, z }: CatPoint, more = 0) => {
  const right = catParcelAt({ x: 0, z: 0 }, turn, [1, 0]), front = catParcelAt({ x: 0, z: 0 }, turn, [0, 1]), dx = x - box.x, dz = z - box.z;
  return Math.abs(dx * right.x + dz * right.z) < CAT_PARCEL.wide / 2 + more && Math.abs(dx * front.x + dz * front.z) < CAT_PARCEL.deep / 2 + more;
};

test('때의 차례: 뚜껑 → 귀 → 뛰어나오기 → 만남 → 빈 상자, 모두 장면이 끝나기 전이다', () => {
  const { lid, puff, calm, peer, go, wiggle, leap, sit, glad, loaf, rise, jump, land, met, up, say, turn, end } = CAT_MEET;
  for (const line of [[0, lid, puff, calm, peer, go, wiggle, leap, sit, glad, loaf, end], [lid, rise, jump, land, met, up, say, ...turn, end]]) line.forEach((at, i) => assert.ok(i === 0 || at > line[i - 1], `${line[i - 1]} → ${at}`));
  assert.ok(land < go, '아기 고양이가 다 나온 뒤에 상자로 간다');
});

test('상자를 놓을 데: 그 사람과 같은 방의 빈 바닥이고, 발밑도 아니고 멀지도 않다. 화면을 돌려도 가까이로만 옮긴다', () => {
  let put = 0;
  for (const [name, layout] of offices) {
    let none = 0;
    const land = buildCatLand(layout);
    if (!land.by.floor.length) continue;
    const dice = catDice(name.length * 77 + 5);
    for (let i = 0; i < 24; i++) {
      const self = land.by.floor[Math.floor(dice() * land.by.floor.length)], turn = i % 4, at = catParcelSpot(land, self, turn);
      if (!at) { none++; continue; }
      put++;
      assert.ok(officeSameRoom(land.grid, at, self), `${name}: 다른 방이다`);
      assert.ok(catFar(at.x, at.z, self.x, self.z) >= 1.7 && catFar(at.x, at.z, self.x, self.z) < 9, `${name}: ${catFar(at.x, at.z, self.x, self.z)}칸`);
      assert.ok(land.clear(at.x, at.z));
      const kid = catParcelAt(at, turn, CAT_MEET_AT.land);
      assert.ok(land.clear(kid.x, kid.z) && officeSameRoom(land.grid, at, kid), `${name}: 주니어가 내려설 데가 막혔다`);
      const next = catParcelSpot(land, self, (turn + 1) % 4, at);
      if (next) assert.ok(catFar(next.x, next.z, at.x, at.z) < 9);
    }
    // 좁은 방(화장실 · 무작위 방)에서는 놓을 데가 없을 수 있다: 다른 방으로 가면 거기 놓인다.
    if (!name.startsWith('무작위')) assert.ok(none < 6, `${name}: 스물넷 가운데 ${none}번 놓지 못했다`);
  }
  assert.ok(put > 150, `놓은 것 ${put}`);
  // 여섯 사람이 같은 데에서 시작해도 저마다의 상자는 거의 흩어진다(그래도 겹치면 그동안 감춘다 — render/CatMeeting.ts 의 crossed)
  const land = buildCatLand(DEFAULT_OFFICE_LAYOUT), start = { x: 6.5, z: 7.5 }, boxes = ['user-a', 'user-b', 'user-c', 'user-d', 'user-e', 'user-f'].map((who) => { const at = catParcelSpot(land, start, 0, null, who); assert.ok(at); return at; });
  assert.ok(new Set(boxes.map(({ x, z }) => `${x},${z}`)).size >= 4, JSON.stringify(boxes));
  for (const at of boxes) assert.ok(catFar(at.x, at.z, start.x, start.z) < 6, JSON.stringify(at));
  // 어디에도 서 있지 않은 사람(벽 속)이면 놓지 않는다
  assert.equal(catParcelSpot(buildCatLand(catOffice()), { x: -50, z: -50 }, 0), null);
});

test('정대준이 오는 길: 벽도 가구도 상자도 뚫지 않는다', () => {
  let around = 0, all = 0, through = 0;
  for (const [name, layout] of offices) {
    const land = buildCatLand(layout);
    if (!land.by.floor.length) continue;
    const dice = catDice(name.length * 31 + 7);
    for (let i = 0; i < 30; i++) {
      const self = land.by.floor[Math.floor(dice() * land.by.floor.length)], turn = i % 4, box = catParcelSpot(land, self, turn), from = land.by.floor[Math.floor(dice() * land.by.floor.length)];
      if (!box || inside(box, turn, from, 0.3)) continue;
      const watch = catParcelAt(box, turn, CAT_MEET_AT.watch), way = catParcelWay(land, box, turn, from), plain = land.path(from, watch);
      if (!plain) { assert.equal(way, null); continue; }
      assert.ok(way, name);
      all++;
      const last = way.points[way.points.length - 1];
      // 길 찾기는 칸의 가운데에서 끝나기도 한다: 거기에서 폴짝 물러나는 것으로 이어진다.
      if (land.clear(watch.x, watch.z)) assert.ok(catFar(last.x, last.z, watch.x, watch.z) < 0.75, `${name}: 지켜볼 데에서 끝난다`);
      if (way.far > plain.far + 0.01) around++;
      for (let k = 1; k < way.points.length; k++) {
        const a = way.points[k - 1], b = way.points[k], n = Math.max(1, Math.ceil(catFar(a.x, a.z, b.x, b.z) / 0.1));
        for (let j = 0; j <= n; j++) {
          const at = { x: a.x + (b.x - a.x) * j / n, z: a.z + (b.z - a.z) * j / n };
          if (inside(box, turn, at, 0.05)) { assert.ok(name.startsWith('무작위'), `${name}: 상자를 뚫는다`); through++; k = way.points.length; break; }
          assert.ok(!officeHits(land.grid, at.x, at.z, 0.17), `${name}: ${at.x}, ${at.z}`);
        }
      }
    }
  }
  assert.ok(all > 150 && around > 10, `${all}번 가운데 돌아간 것 ${around}`);
  assert.ok(through <= all * 0.12, `상자를 뚫은 것 ${through}/${all} — 둘레가 다 막혀 돌아갈 데가 없는 무작위 방에서만이다`);
});

const stand = (pc: CatPc, x: number, z: number) => { Object.assign(pc.self, { x, z, seat: null, lap: false }); };
test('여섯 PC: 연 사람만 상자를 보지만 정대준은 모두의 화면에서 같은 때 같은 자리에서 지켜보고 빈 상자에 든다', async () => {
  for (const turn of [0, 1, 2, 3]) {
    const net = new CatNet({ seed: 20 + turn, start: NOW, exact: true }), [a] = net.pcs;
    for (const pc of net.pcs) pc.self.plays = false;
    await net.run(20_000);
    stand(a, 9.5, 8.5);
    const box = catParcelSpot(net.land, a.self, turn);
    assert.ok(box);
    const zero = a.brain.meet(box, turn);
    assert.ok(zero !== null && zero > net.clock && zero < net.clock + CAT_MEET_COME.most + CAT_MEET_COME.ready + 1_500, '뚜껑이 들썩이기까지');
    await net.run(1_500);
    const [{ deed }] = net.sent.filter((one) => one.deed.a === 'meet') as Array<{ deed: OfficeCatAnchor }>;
    assert.deepEqual([deed.to, deed.m ?? 0], [[box.x, box.z], turn]);
    const plan = a.brain.playing(net.clock)?.plan;
    assert.ok(plan);
    checkCatPlan(net.land, { ...plan, steps: plan.steps.filter((step) => step.t1 <= zero + CAT_MEET.go) }, `화면 ${turn}`);
    for (const [after, by] of [[CAT_MEET.puff - 300, CAT_MEET_AT.watch], [CAT_MEET.peer, CAT_MEET_AT.back], [CAT_MEET.leap - 100, CAT_MEET_AT.ready], [CAT_MEET.loaf + 500, CAT_MEET_AT.in]] as const) {
      await net.run(zero + after - net.clock);
      const to = catParcelAt(box, turn, by);
      for (const pc of net.pcs) { const seen = pc.brain.seen(net.clock); assert.ok(seen && catFar(seen.x, seen.z, to.x, to.z) < 0.06, `화면 ${turn} · ${pc.u} · ${after}ms: ${seen?.x}, ${seen?.z} (갈 데 ${to.x}, ${to.z})`); }
    }
    // 스물두 초를 채우고 나와, 하던 하루로 돌아간다
    await net.run(60_000);
    const over = a.brain.playing(net.clock);
    assert.ok(!over || over.busy < net.clock);
    assert.ok(net.apart() < 0.05);
  }
});

test('여섯 PC: 자고 있으면 깨서 오고, 남의 품에 있으면 부르지 않으며, 나를 따라오던 중이면 온다', async () => {
  const net = new CatNet({ seed: 41, start: NOW, exact: true }), [a, b] = net.pcs;
  for (const pc of net.pcs) pc.self.plays = false;
  await net.run(20_000);
  stand(a, 9.5, 8.5);
  const box = catParcelSpot(net.land, a.self, 0);
  assert.ok(box);
  const at = b.brain.seen(net.clock);
  assert.ok(at);
  stand(b, at.x + 0.4, at.z);
  assert.equal(b.brain.lift(), true);
  await net.run(1_000);
  assert.equal(a.brain.meet(box, 0), null, '남의 품에 있다');
  assert.equal(net.count('meet'), 0);
  b.brain.putDown({ x: b.self.x, z: b.self.z + 0.6 });
  await net.run(3_000);
  // 마중 나와 나를 따라오고 있다
  a.self.plays = true;
  (a.brain as unknown as { act(what: string, more: object): unknown }).act('greet', { l: 5, w: 90 });
  for (let i = 0; i < 60 && !b.brain.tie(net.clock); i++) await net.run(500);
  assert.equal(b.brain.tie(net.clock)?.u, a.u);
  assert.equal(b.brain.meet(box, 0), null, '남이 데리고 다니는 중이다');
  assert.ok(a.brain.meet(box, 0));

  const night = new CatNet({ seed: 42, start: catSlotThat(({ t0, steps }) => steps.some((step) => step.move === 'curl' && step.t0 < t0 + 60_000 && step.t1 > t0 + 200_000), NOW), exact: true }), [c] = night.pcs;
  for (const pc of night.pcs) pc.self.plays = false;
  for (let i = 0; i < 100 && !c.brain.asleep(night.clock); i++) await night.run(1_000);
  assert.ok(c.brain.asleep(night.clock));
  stand(c, 9.5, 8.5);
  const was = night.clock;
  assert.ok(c.brain.meet(box, 0));
  await night.run(1_000);
  const plan = c.brain.playing(night.clock)?.plan;
  assert.equal(plan && catSeenAt(plan, was + 400).step.move, 'yawn', '자다가 깼다');
  assert.equal((night.sent.filter((one) => one.deed.a === 'meet')[0].deed as OfficeCatAnchor).i, 1);
});
