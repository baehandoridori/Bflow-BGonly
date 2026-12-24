import assert from 'node:assert/strict';
import test from 'node:test';
import type { OfficeCatAnchor } from '../src/shared/officeCat.ts';
import { catHoldFor } from '../src/features/office/cat/catAnchor.ts';
import { catFar } from '../src/features/office/cat/catDice.ts';
import { KITTEN_HELI, KITTEN_RIDE } from '../src/features/office/cat/catOften.ts';
import { KITTEN_FLIGHT, kittenHigh } from '../src/features/office/cat/kittenPlay.ts';
import { CatNet } from './helpers/officeCatWorld.ts';
import type { CatPc } from './helpers/officeCatWorld.ts';

const MIN = 60_000, HOUR = 60 * MIN;
/** A Wednesday, Korean time. */
const at = (hours: number) => Date.UTC(2026, 11, 23, 0) - 9 * HOUR + hours * HOUR;
const still = (net: CatNet) => { for (const pc of net.pcs) pc.self.ready = false; };
const stand = (pc: CatPc, x: number, z: number) => { Object.assign(pc.self, { x, z, seat: null, lap: false }); };
const sent = (net: CatNet, a: string) => net.sent.flatMap((one) => (one.deed.a === a && (one.deed as OfficeCatAnchor).c === 1 ? [{ ...one, deed: one.deed as OfficeCatAnchor }] : []));
/** Until the kitten is awake and on the floor. */
const awake = async (net: CatNet) => { const { kid } = net.pcs[0]; for (let i = 0; i < 400; i++) { const seen = kid.seen(net.clock); if (seen && seen.y < 0.02 && !kid.asleep(net.clock) && !net.pcs[0].brain.tie(net.clock)) return; await net.run(2000, () => undefined, 250); } assert.fail('it sleeps all day'); };

/** Six people go about their day and touch both cats. */
function busy(net: CatNet, much = 1): void {
  const { dice } = net, floors = net.land.by.floor, seats = net.land.seats;
  for (const pc of net.pcs) {
    if (dice() < 0.0002 * much) { if (!pc.on) net.join(pc); else if (net.pcs.filter((one) => one.on).length > 3) net.leave(pc); }
    if (!pc.on) continue;
    const roll = dice(), t = net.clock + pc.skew;
    if (roll < 0.004) { const to = floors[Math.floor(dice() * floors.length)]; stand(pc, to.x, to.z); }
    else if (roll < 0.0048) { const seat = seats[Math.floor(dice() * seats.length)]; Object.assign(pc.self, { x: seat.x, z: seat.z, seat: seat.id, lap: !!seat.open, since: net.clock }); }
    else if (roll < 0.0048 + 0.0009 * much) { const cat = pc.kid.seen(t); if (cat) { stand(pc, cat.x + 0.5, cat.z); if (dice() < 0.25) pc.kid.lift(); else pc.kid.pet(); } }
    else if (roll < 0.0052 + 0.0013 * much) { const cat = pc.brain.seen(t); if (cat) { stand(pc, cat.x + 0.5, cat.z); if (dice() < 0.25) pc.brain.lift(); else pc.brain.pet(); } }
    else if (roll > 0.99993) for (const one of net.pcs) if (one.on) one.kid.callBy(pc.u);
    if (pc.kid.holding() && dice() < 0.01) pc.kid.putDown({ x: pc.self.x + 0.4, z: pc.self.z });
    if (pc.brain.holding() && dice() < 0.01) pc.brain.putDown({ x: pc.self.x + 0.4, z: pc.self.z });
  }
}

test('아기 고양이도 여섯 PC 에서 같은 자리에 있다: 늦고 뒤섞이고 빠지는 소식 · 어긋난 시계 · 드나드는 사람 속에서', async () => {
  for (const seed of [1, 2, 3]) {
    const net = new CatNet({ seed, lost: 0.004, late: 1600, start: at(14.5) });
    let same = 0, looked = 0;
    await net.run(2 * HOUR, (now) => { busy(now); if (now.clock % 5000 < 100) { looked++; if (now.strayed() < 0.9) same++; } });
    for (const a of ['heli', 'pet', 'call', 'lift', 'sit']) assert.ok(sent(net, a).length > 0, `${a} 가 한 번도 없었다`);
    still(net);
    for (const pc of net.pcs) { pc.kid.letGo(); pc.brain.letGo(); }
    await net.run(21 * MIN);
    assert.ok(same / looked > 0.9, `씨앗 ${seed}: ${(same / looked * 100).toFixed(1)}%`);
    assert.ok(net.strayed() < 0.05, `씨앗 ${seed}: ${net.strayed().toFixed(2)}칸`);
  }
});

/** Six computers with nothing going on, the kitten awake on the floor. */
const quiet = async (seed: number, options: ConstructorParameters<typeof CatNet>[0] = {}) => {
  const net = new CatNet({ seed, start: at(14.5), exact: true, ...options });
  for (const pc of net.pcs) pc.self.plays = false;
  await net.run(5_000);
  await awake(net);
  net.sent.length = 0;
  return net;
};
const beside = (net: CatNet, pc: CatPc, far = 0.5) => { const seen = pc.kid.seen(net.clock); assert.ok(seen); stand(pc, seen.x + far, seen.z); };
/** How high it gets in the next seconds. */
const highest = async (net: CatNet, ms: number) => { let top = 0; await net.run(ms, () => { top = Math.max(top, net.pcs[2].kid.seen(net.clock)?.y ?? 0); }, 50); return top; };

test('헬리콥터: 둘이 3초 안에 누르면 뜨고, 거의 같이 눌러 서로 몰랐어도 하나만 뜨며, 여럿이 누를수록 높다', async () => {
  for (const gap of [1_500, 0]) {
    const net = await quiet(3), [a, b] = net.pcs;
    beside(net, a); beside(net, b, -0.5);
    assert.equal(a.kid.pet(), 'pet');
    if (gap) await net.run(gap);
    b.kid.pet();
    await net.run(1_000);
    const helis = sent(net, 'heli');
    assert.equal(helis.length, 1, `사이가 ${gap}ms`);
    assert.equal(helis[0].deed.i, 2);
    const top = await highest(net, KITTEN_FLIGHT.warm + KITTEN_FLIGHT.rise + KITTEN_FLIGHT.stay);
    assert.ok(Math.abs(top - kittenHigh(2)) < 0.02, `${top}칸`);
    await net.run(20_000);
    assert.equal(net.pcs[2].kid.playing(net.clock), null);
    assert.ok((net.pcs[2].kid.seen(net.clock)?.y ?? 1) < 0.8, '내려왔다');
    assert.ok(net.strayed() < 0.05);
  }
  assert.ok([1, 2, 3, 4, 9].every((many, i, all) => i === 0 || kittenHigh(many) >= kittenHigh(all[i - 1])));
});

test('헬리콥터: 1/1000초 안에 겹쳐 눌러도 꼭 한 사람의 PC 가 띄운다', async () => {
  for (const [mine, yours] of [[0.6, 0.7], [0.7, 0.6], [0.2, 0.9], [0.5, 0.5], [0.4, 1.4], [0, 0]]) {
    const net = await quiet(15), [a, b] = net.pcs, cat = net.pcs[0].kid.seen(net.clock);
    assert.ok(cat);
    stand(a, cat.x + 0.6, cat.z); stand(b, cat.x - 0.6, cat.z);
    a.skew = mine; b.skew = yours;
    a.kid.pet(); b.kid.pet();
    await net.run(1_500);
    assert.equal(sent(net, 'heli').length, 1, `${mine} · ${yours}: 띄운 것 ${sent(net, 'heli').length}`);
  }
});

test('헬리콥터: 혼자 세 번 누르면 조금 뜨고, 떠 있을 때 다른 사람이 누르면 거기서부터 더 높이 오른다', async () => {
  const net = await quiet(6), [a, b] = net.pcs;
  beside(net, a);
  assert.deepEqual([a.kid.pet(), a.kid.pet()], ['pet', 'pet']);
  await net.run(400);
  assert.equal(a.kid.pet(), 'heli');
  assert.equal(sent(net, 'heli').length, 1);
  await net.run(KITTEN_FLIGHT.warm + KITTEN_FLIGHT.rise - 200);
  const was = net.pcs[2].kid.seen(net.clock)?.y ?? 0;
  assert.ok(was > 0.2 && was <= kittenHigh(1) + 0.01);
  assert.equal(b.kid.pet(), 'heli');
  await net.run(400);
  assert.equal(sent(net, 'heli').at(-1)?.deed.i, 2);
  assert.ok((net.pcs[2].kid.seen(net.clock)?.y ?? 0) > was - 0.05, '떨어졌다가 다시 오르지 않는다');
  // 이미 띄운 사람이 또 누르는 것은 쓰다듬기로만 센다
  assert.equal(a.kid.pet(), 'pat');
  assert.ok(Math.abs(await highest(net, 3_000) - kittenHigh(2)) < 0.02);
  assert.deepEqual(a.did.filter(([what]) => what === 'heli'), [['heli', 1]]);
  assert.deepEqual(b.did.filter(([what]) => what === 'heli'), [['heli', 2]]);
  assert.ok(KITTEN_HELI.window === 3_000);
});

test('안기와 머리 위: 하트 넷부터 머리 위에 타고, 앉으면 내려온다. 품에서는 하트마다의 시간이 지나면 버둥거리다 뛰어내린다', async () => {
  const net = await quiet(9), [a, b] = net.pcs;
  a.bond.stage = KITTEN_RIDE.stage as never;
  beside(net, a);
  assert.equal(a.kid.lift(), true);
  await net.run(1_000);
  assert.equal(a.kid.holding(), 'head');
  assert.deepEqual(net.pcs.map((one) => one.kid.bound(net.clock)), net.pcs.map(() => a.u));
  assert.deepEqual(b.kid.liftBar(), { u: a.u });
  assert.equal(b.kid.lift(), false, '남이 데리고 있다');
  assert.deepEqual(a.did.at(-1), ['ride', 1]);
  stand(a, 15.5, 9.5);
  Object.assign(a.self, { seat: 'sofa-1#0' });
  await net.run(1_500);
  assert.equal(net.pcs[2].kid.bound(net.clock), null, '앉으면 내려온다');
  const down = net.pcs[2].kid.seen(net.clock);
  assert.ok(down && catFar(down.x, down.z, 15.5, 9.5) < 1.6, '앉은 사람 곁이다');
  Object.assign(a.self, { seat: null });

  await awake(net);
  b.bond.stage = 1;
  beside(net, b);
  const from = net.clock;
  assert.equal(b.kid.lift(), true);
  assert.equal(b.kid.holding(), 'arms');
  for (let i = 0; i < 3_000 && b.kid.holding(); i++) await net.run(200);
  assert.ok(Math.abs(net.clock - from - catHoldFor(1)) < 1_500, `${(net.clock - from) / 1000}초`);
  const last = sent(net, 'sit').at(-1)?.deed;
  assert.equal(last?.m, 1, '버둥거리다 뛰어내렸다');
  await net.run(3_000);
  assert.ok(net.strayed() < 0.05);
});

test('데리고 있던 사람이 꺼지면 남은 PC 하나가 내려놓고, 아무 말이 없어도 저마다 떼어 낸다', async () => {
  const net = await quiet(12), [a] = net.pcs;
  a.bond.stage = 5;
  beside(net, a);
  a.kid.lift();
  await net.run(1_000);
  a.on = false;                                    // 인사 없이 꺼졌다
  await net.run(6_000);
  assert.equal(sent(net, 'sit').length, 1);
  assert.deepEqual(net.pcs.filter((one) => one.on).map((one) => one.kid.bound(net.clock)), [null, null, null, null, null]);
  await net.run(3_000);
  assert.ok(net.strayed() < 0.05);
});

test('부르면 부른 사람 곁에 온다. 정대준이 벌써 곁에 와 앉아 있으면 다른 자리에 앉는다', async () => {
  const net = await quiet(15), [a] = net.pcs;
  a.bond.stage = 5;
  stand(a, 9.5, 8.5);
  a.brain.callBy(a.u);
  for (let i = 0; i < 100 && !a.brain.came(); i++) await net.run(300);
  await net.run(12_000);
  const big = a.brain.seen(net.clock);
  assert.ok(big && catFar(big.x, big.z, 9.5, 8.5) < 1.6);
  for (const pc of net.pcs) pc.kid.callBy(a.u);
  await net.run(500);
  assert.equal(sent(net, 'call').length, 1, '부른 사람의 PC 만 정한다');
  await net.run(9_000);
  const kid = net.pcs[3].kid.seen(net.clock), him = net.pcs[3].brain.seen(net.clock);
  assert.ok(kid && catFar(kid.x, kid.z, 9.5, 8.5) < 1.6, `${kid?.x}, ${kid?.z}`);
  if (him && catFar(him.x, him.z, 9.5, 8.5) < 1.6) assert.ok(catFar(kid.x, kid.z, him.x, him.z) > 0.45, '겹쳐 앉지 않는다');
  assert.ok(a.kid.came());
});

test('둘을 잇달아 불러도, 어느 쪽을 먼저 불러도 한자리에 겹쳐 앉지 않는다', async () => {
  let both = 0;
  for (const first of ['big', 'kid'] as const) for (let i = 0; i < 12; i++) {
    const net = await quiet(30 + i), [a] = net.pcs, floors = net.land.by.floor, to = floors[Math.floor(net.dice() * floors.length)];
    a.bond.stage = 5;
    stand(a, to.x, to.z);
    const call = (who: 'big' | 'kid') => { for (const pc of net.pcs) (who === 'big' ? pc.brain : pc.kid).callBy(a.u); };
    call(first); await net.run(300 + i * 250); call(first === 'big' ? 'kid' : 'big');
    // 둘 다 와서 앉은 때를 본다.
    for (let k = 0; k < 60; k++) {
      await net.run(500);
      const kid = a.kid.seen(net.clock), big = a.brain.seen(net.clock);
      if (!kid || !big || !a.kid.came() || !a.brain.came() || kid.step.to || big.step.to || kid.step.path || big.step.path) continue;
      if (catFar(kid.x, kid.z, to.x, to.z) > 1.6 || catFar(big.x, big.z, to.x, to.z) > 1.6) continue;
      both++;
      assert.ok(catFar(kid.x, kid.z, big.x, big.z) > 0.45, `${first} 먼저 ${i}: ${kid.x}, ${kid.z} · ${big.x}, ${big.z}`);
      break;
    }
  }
  assert.ok(both > 12, `둘 다 와서 앉은 것 ${both}`);
});

test('자는 아기 고양이를 쓰다듬으면 깨지 않는다: 가벼운 소식만 가고, 잦으면 그것도 줄인다', async () => {
  const net = new CatNet({ seed: 18, start: at(14.5), exact: true }), [a] = net.pcs;
  for (const pc of net.pcs) pc.self.plays = false;
  for (let i = 0; i < 4_000 && !a.kid.asleep(net.clock); i++) await net.run(2_000, () => undefined, 500);
  assert.ok(a.kid.asleep(net.clock));
  net.sent.length = 0;
  for (let i = 0; i < 8; i++) { assert.equal(a.kid.pet(), 'pat'); await net.run(200); }
  await net.run(1_000);
  assert.ok(net.count('kpat') >= 1 && net.count('kpat') <= 3, `${net.count('kpat')}번`);
  assert.equal(net.sent.length, net.count('kpat'));
  assert.equal(net.pcs[4].stroked, net.count('kpat'));
  assert.ok(a.kid.asleep(net.clock));
});

test('아기 고양이를 모르는 앱(v1.192.0 까지)이 정대준에게 한 일 뒤에도 새 앱들의 아기 고양이는 같은 자리에 있다', async () => {
  const net = await quiet(21), [old] = net.pcs;
  // 그 앱의 소식에는 j 가 없다
  (old.kid as unknown as { where: () => null }).where = () => null;
  for (let i = 0; i < 6; i++) {
    for (let k = 0; k < 900 && old.brain.asleep(net.clock); k++) await net.run(2_000, () => undefined, 500);
    const cat = old.brain.seen(net.clock);
    assert.ok(cat);
    stand(old, cat.x + 0.5, cat.z);
    old.brain.pet();
    await net.run(40_000);
    const news = net.pcs.slice(1), spots = news.map((one) => one.kid.seen(net.clock));
    assert.ok(spots.every((one) => one && spots[0] && catFar(one.x, one.z, spots[0].x, spots[0].z) < 0.05), `${i}번째`);
  }
  assert.ok(net.sent.some(({ deed }) => deed.a === 'pet' && !('j' in deed)));
});
