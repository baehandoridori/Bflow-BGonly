import assert from 'node:assert/strict';
import test from 'node:test';
import type { OfficeCatAnchor, OfficeCatStage } from '../src/shared/officeCat.ts';
import { catFar } from '../src/features/office/cat/catDice.ts';
import { catDayOf, catMood, catSlotStart, catTaps } from '../src/features/office/cat/catDay.ts';
import { CAT_BIG_GAP, CAT_MESS } from '../src/features/office/cat/catOften.ts';
import { CatNet } from './helpers/officeCatWorld.ts';
import type { CatPc } from './helpers/officeCatWorld.ts';

const MIN = 60_000, HOUR = 60 * MIN;
/** A Wednesday morning, Korean time. */
const at = (hours: number) => Date.UTC(2026, 11, 23, 0) - 9 * HOUR + hours * HOUR;
/** Everything a person's own computer does by itself is off, so that a test sees only what it asks for. */
const still = (net: CatNet) => { for (const pc of net.pcs) pc.self.ready = false; };
const anchors = (net: CatNet, a: string) => net.sent.flatMap((one) => (one.deed.a === a ? [{ ...one, deed: one.deed as OfficeCatAnchor }] : []));
const stand = (pc: CatPc, x: number, z: number) => { Object.assign(pc.self, { x, z, seat: null, lap: false }); };
const sitOn = (net: CatNet, pc: CatPc, id: string) => { const seat = net.land.seats.find((one) => one.id === id); assert.ok(seat, id); Object.assign(pc.self, { x: seat.x, z: seat.z, seat: id, lap: !!seat.open, since: net.clock }); };

/** Until the cat is where hands reach (not up on a shelf). */
const low = async (net: CatNet) => { for (let i = 0; i < 400 && net.pcs[0].brain.liftBar(); i++) await net.run(5000, () => undefined, 250); assert.equal(net.pcs[0].brain.liftBar(), null); };

/** Six people go about their day: walk, sit, pet, lift, call, leave and come back. */
function busy(net: CatNet, much = 1): void {
  const { dice } = net, floors = net.land.by.floor, seats = net.land.seats;
  net.pcs.forEach((pc, i) => {
    if (dice() < 0.0002 * much) { if (!pc.on) net.join(pc); else if (net.pcs.filter((one) => one.on).length > 3) net.leave(pc); }
    if (!pc.on) return;
    const roll = dice();
    if (roll < 0.004) { const to = floors[Math.floor(dice() * floors.length)]; stand(pc, to.x, to.z); pc.self.active = true; }
    else if (roll < 0.0052) sitOn(net, pc, seats[Math.floor(dice() * seats.length)].id);
    else if (roll < 0.0052 + 0.0009 * much) {
      const cat = pc.brain.seen(net.clock + pc.skew);
      if (cat) { stand(pc, cat.x + 0.5, cat.z); if (dice() < 0.25) pc.brain.lift(); else pc.brain.pet(); }
    } else if (roll > 0.99995) for (const one of net.pcs) if (one.on) one.brain.callBy(pc.u);
    if (dice() < 0.003) pc.self.active = i % 2 === 0;
    if (pc.brain.holding() && dice() < 0.01) pc.brain.putDown({ x: pc.self.x + 0.4, z: pc.self.z });
    if (pc.brain.gift() && dice() < 0.02) pc.brain.takeGift();
  });
}

test('여섯 PC: 늦고 뒤섞이고 빠지는 소식 · 어긋난 시계 · 드나드는 사람 속에서도 같은 자리에 있고, 손대지 않으면 20분 안에 꼭 같아진다', async () => {
  for (const seed of [1, 2, 3]) {
    const net = new CatNet({ seed, lost: 0.004, late: 1600, start: at(14.5) });
    let same = 0, looked = 0;
    await net.run(2 * HOUR, (now) => { busy(now); if (now.clock % 5000 < 100) { looked++; if (now.apart() < 0.7) same++; } });
    assert.ok(same / looked > 0.94, `씨앗 ${seed}: ${(same / looked * 100).toFixed(1)}%`);
    still(net);
    for (const pc of net.pcs) pc.brain.letGo();
    await net.run(21 * MIN);
    assert.ok(net.apart() < 0.05, `씨앗 ${seed}: ${net.apart().toFixed(2)}칸`);
  }
});

test('소식의 수: 혼자 보면 0, 여섯이 보기만 하면 조절판 보통에 한 시간 25건 · 처음 값에 40건 안쪽', async () => {
  const alone = new CatNet({ people: 1, start: at(10) });
  await alone.run(3 * HOUR, () => undefined, 250);
  assert.equal(alone.sent.length, 0);
  for (const [tune, most] of [[[2, 2, 2, 2], 25], [undefined, 40]] as const) {
    let sent = 0;
    for (const seed of [4, 5]) { const net = new CatNet({ seed, start: at(10), ...(tune ? { tune: [...tune] as [2, 2, 2, 2] } : {}) }); await net.run(8 * HOUR, () => undefined, 250); sent += net.sent.length; }
    assert.ok(sent / 16 <= most, `${(sent / 16).toFixed(1)}건`);
    assert.ok(sent > 0);
  }
});

test('책상 물건: 한 PC 만 알리고, 모두의 바닥이 같고, 고양이 몫은 열둘에서 멈춘다', async () => {
  const net = new CatNet({ seed: 6, start: at(10), exact: true, tune: [4, 0, 0, 0] });
  for (const pc of net.pcs) pc.bond.stage = 1;
  await net.run(2 * HOUR);
  const drops = net.sent.filter((one) => one.deed.a === 'drop'), seeds = drops.map((one) => (one.deed as { r: number }).r);
  assert.ok(drops.length > 2); assert.equal(new Set(seeds).size, seeds.length, '같은 툭툭을 두 PC 가 알리지 않는다');
  const floors = net.pcs.map((pc) => [...pc.floor.entries()].map(([key, one]) => `${key}@${one.at.x},${one.at.z}`).sort());
  for (const floor of floors) assert.deepEqual(floor, floors[0]);
  assert.equal(floors[0].length, CAT_MESS.cat);
  assert.equal(net.server.loose.size, CAT_MESS.cat);
  assert.ok(net.pcs[0].brain.litter.seen(net.clock).length > 0, '모자란 만큼은 잡동사니다');
  assert.deepEqual(net.pcs[0].brain.litter.seen(net.clock).map((one) => one.fall.id), net.pcs[3].brain.litter.seen(net.clock).map((one) => one.fall.id), '잡동사니도 모두에게 같다');
  // Pressed back to where they belong: everywhere, and on the server.
  net.pcs[2].brain.tidy([...net.pcs[2].floor.values()].map((one) => one.of));
  await net.run(2000);
  for (const pc of net.pcs) assert.equal(pc.floor.size, 0);
  assert.equal(net.server.loose.size, 0);
});

test('우당탕탕: 돌아다니는 사람이 없으면 하루 종일 없고, 있으면 한 번에 하나 · 번호마다 한 번 · 25분에 한 번이다', async () => {
  let day = 0;
  while (catMood(catDayOf(at(12)) + day, [3, 3, 3, 2]).big.length < 5) day++;
  const start = at(10) + day * 24 * HOUR, quiet = new CatNet({ seed: 7, start });
  quiet.pcs[1].self.gym = true;
  sitOn(quiet, quiet.pcs[2], 'chair-n1');
  await quiet.run(9.5 * HOUR, () => undefined, 250);
  assert.equal(quiet.count('crash'), 0); assert.equal(quiet.server.used, 0);

  const net = new CatNet({ seed: 8, start, late: 900 });
  await net.run(9.5 * HOUR, (now) => { for (const pc of now.pcs) { pc.self.active = true; pc.self.x = 9.5 + (now.dice() - 0.5); } }, 200);
  const crashes = anchors(net, 'crash'), index = crashes.map((one) => one.deed.i ?? 0);
  assert.ok(crashes.length >= 2, `${crashes.length}번`);
  assert.equal(new Set(index).size, index.length); assert.deepEqual(index.slice().sort((a, b) => a - b), index);
  crashes.slice(1).forEach((one, i) => assert.ok(one.at - crashes[i].at > CAT_BIG_GAP - 5000));
  for (const pc of net.pcs) assert.ok(catFar(pc.self.x, pc.self.z, 9.5, 8.5) < 4);
  assert.equal(net.server.spilled > 0, true);
});

test('우당탕탕: 모든 PC 가 같은 사고를 본다 — 떨어지는 것 · 자리 · 때가 같다', async () => {
  const net = new CatNet({ seed: 9, start: at(13), exact: true });
  still(net);
  await net.run(1000);
  for (const m of [0, 1, 2]) {
    assert.equal(net.pcs[1].brain.riotNow(m), true);
    await net.run(1500);
    const seen = net.pcs.map((pc) => pc.brain.litter.seen(net.clock + 40_000).map(({ fall }) => [fall.id, fall.at, fall.to, fall.name]));
    for (const one of seen) assert.deepEqual(one, seen[0]);
    assert.ok(seen[0].length >= 3, `${m}: ${seen[0].length}`);
    await net.run(4 * MIN);
  }
});

test('우당탕탕: 서버를 부르지 못하면 잡동사니만 날리고, 같은 번호가 두 번 터지지 않는다', async () => {
  let day = 0;
  while (catMood(catDayOf(at(12)) + day, [3, 3, 3, 2]).big.length < 4) day++;
  const net = new CatNet({ seed: 10, start: at(10) + day * 24 * HOUR, dead: true, tune: [0, 3, 0, 0] });
  await net.run(9.5 * HOUR, (now) => { now.pcs[0].self.active = now.pcs[4].self.active = true; }, 250);
  const index = anchors(net, 'crash').map((one) => one.deed.i ?? 0);
  assert.ok(index.length >= 2); assert.equal(new Set(index).size, index.length);
  assert.equal(anchors(net, 'crash').some((one) => one.deed.of), false);
  for (const pc of net.pcs) assert.equal(pc.floor.size, 0);
});

test('안기: 친한 만큼 안고 있을 수 있고, 다 되면 스스로 내려온다', async () => {
  for (const [stage, hold] of [[1, 4], [2, 15], [3, 60]] as Array<[OfficeCatStage, number]>) {
    const net = new CatNet({ seed: 11, start: at(9), exact: true }), [me, other] = net.pcs;
    still(net);
    await net.run(1000);
    await low(net);
    me.bond.stage = stage;
    stand(me, 9.5, 8.5);
    assert.equal(me.brain.lift(), true); assert.equal(me.brain.holding(), true);
    assert.equal(me.brain.lift(), false, '이미 안고 있다');
    await net.run(hold * 1000 - 1500);
    assert.equal(other.brain.tie(net.clock)?.u, me.u, `${stage}: 아직 안고 있다`);
    assert.deepEqual(other.brain.liftBar(), { u: me.u }, '남이 안은 고양이는 안을 수 없다');
    assert.equal(other.brain.lift(), false);
    await net.run(2500);
    assert.equal(other.brain.tie(net.clock), null); assert.equal(me.brain.holding(), false);
    assert.equal(anchors(net, 'sit')[0].deed.m, 1, '버둥거리며 내려온다');
    assert.ok(net.apart() < 0.05);
  }
});

test('안기: 안은 사람이 사라지면 한 PC 가 대신 내려놓고, 그 소식마저 없으면 저마다 스스로 뗀다', async () => {
  const net = new CatNet({ seed: 12, start: at(9), exact: true });
  still(net);
  await low(net);
  net.pcs[3].bond.stage = 5;
  net.pcs[3].brain.lift();
  await net.run(1000);
  net.pcs[3].on = false;
  await net.run(4000);
  assert.equal(net.count('sit'), 1); assert.equal(anchors(net, 'sit')[0].u, net.pcs[0].u, '계정 id 가 가장 앞선 사람의 PC');
  assert.ok(net.apart() < 0.05);

  const mute = new CatNet({ seed: 13, start: at(9), exact: true, lost: 0 });
  still(mute);
  await low(mute);
  mute.pcs[0].bond.stage = 1;
  mute.pcs[0].brain.lift();
  await mute.run(1000);
  // Everything after this is lost: each lets go by itself once the limit is well past.
  for (const pc of mute.pcs) pc.brain.hear = () => undefined;
  await mute.run(10_000);
  for (const pc of mute.pcs) assert.equal(pc.brain.tie(mute.clock), null);
});

test('안기: 거의 같이 안으면 한 사람만 안고, 창이 가려지면 그 자리에 놓는다', async () => {
  const net = new CatNet({ seed: 14, start: at(9), exact: true }), [a, b] = net.pcs;
  still(net);
  a.bond.stage = b.bond.stage = 5;
  await low(net);
  b.brain.lift(); a.brain.lift();
  await net.run(3000);
  const held = net.pcs.map((pc) => pc.brain.tie(net.clock)?.u);
  assert.equal(new Set(held).size, 1); assert.ok(held[0]);
  const holder = net.pcs.find((pc) => pc.u === held[0]) as CatPc;
  assert.equal([a, b].filter((pc) => pc.brain.holding()).length, 1);
  holder.brain.letGo();
  await net.run(1000);
  for (const pc of net.pcs) assert.equal(pc.brain.tie(net.clock), null);
});

test('쓰다듬기: 자고 있으면 깨지 않고, 30초에 여섯 번을 넘기면 그만하라고 한다', async () => {
  const net = new CatNet({ seed: 15, start: at(3), exact: true }), [me] = net.pcs;
  still(net);
  let guard = 0;
  while (!me.brain.asleep(net.clock) && guard++ < 200) await net.run(5000);
  const before = me.brain.seen(net.clock)?.move;
  assert.equal(me.brain.pet(), 'pat');
  await net.run(1000);
  assert.equal(net.pcs[4].patted, 1); assert.equal(me.patted, 1); assert.equal(net.count('pet'), 0);
  assert.equal(me.brain.seen(net.clock)?.move, before, '그대로 잔다');

  const day = new CatNet({ seed: 16, start: at(9), exact: true });
  still(day);
  await day.run(1000);
  const got = Array.from({ length: 8 }, () => day.pcs[1].brain.pet());
  assert.deepEqual(got.slice(0, 7), ['pet', 'pet', 'pet', 'pet', 'pet', 'pet', 'enough']);
  await day.run(1000);
  assert.ok(day.apart() < 0.05);
});

test('쓰다듬기: 마중 나와 나를 따라오는 고양이는 내 손에 온전히 반응하고, 남이 쓰다듬으면 가벼운 소식만이다', async () => {
  const net = new CatNet({ seed: 23, start: at(9.2), exact: true }), [me, other] = net.pcs;
  still(net);
  for (const pc of net.pcs) { pc.bond.stage = 1; pc.notes.clear(); }
  await low(net);
  me.bond.stage = 5; stand(me, 9.5, 8.5); me.self.ready = true;
  let guard = 0;
  while (net.count('greet') === 0 && guard++ < 60) await net.run(500);
  assert.equal(net.count('greet'), 1);
  while (me.brain.tie(net.clock)?.kind !== 'greet' && guard++ < 120) await net.run(500);
  assert.equal(me.brain.tie(net.clock)?.u, me.u, '나를 따라온다');
  assert.equal(other.brain.pet(), 'pat');
  assert.equal(me.brain.pet(), 'pet');
  await net.run(1500);
  assert.equal(other.brain.seen(net.clock)?.move, 'belly', '하트 다섯이면 배를 보인다');
  assert.ok(net.apart() < 0.05);
});

test('선물: 바로 앞에 놓고 기다리고, 받으면 그 사람의 것이 되고, 5분을 안 받으면 물고 간다', async () => {
  const wait = async (take: boolean) => {
    const net = new CatNet({ seed: 17, start: at(9), exact: true, tune: [0, 0, 0, 0] }), [me] = net.pcs;
    still(net);
    for (const pc of net.pcs) { pc.bond.stage = 1; pc.bond.given = true; }
    me.bond.stage = 3; me.bond.given = false;
    let guard = 0;
    me.self.ready = true;
    while (net.count('gift') === 0 && guard++ < 4000) await net.run(5000);
    assert.equal(net.count('gift'), 1);
    guard = 0;
    while (!me.brain.gift() && guard++ < 60) await net.run(1000);
    const gift = me.brain.gift();
    assert.ok(gift && catFar(gift.at.x, gift.at.z, me.self.x, me.self.z) < 1.6, '바로 앞이다');
    assert.equal(net.pcs[1].brain.gift(), null, '남의 선물은 받을 수 없다');
    if (take) { assert.equal(me.brain.takeGift(), gift.g); assert.equal(me.bond.given, true); await net.run(1000); assert.equal(me.brain.gift(), null); assert.ok(net.apart() < 0.05); }
    else { me.self.ready = false; await net.run(6 * MIN); assert.equal(me.brain.gift(), null); assert.equal(me.bond.given, false); }
  };
  await wait(true); await wait(false);
});

test('무릎: 하트 셋부터 20초 앉아 있으면 올라오고, 일어나면 내려간다', async () => {
  const net = new CatNet({ seed: 18, start: at(9), exact: true, tune: [0, 0, 0, 0] }), [me, shy] = net.pcs;
  still(net);
  me.bond.stage = 3; shy.bond.stage = 2;
  await net.run(1000);
  sitOn(net, shy, 'sofa-1#1'); shy.self.ready = true;
  await net.run(40_000);
  assert.equal(net.count('lap'), 0, '아직 덜 친하다');
  shy.self.ready = false; stand(shy, 3.5, 8.5);
  sitOn(net, me, 'sofa-1#3'); me.self.ready = true; me.bond.given = true;
  await net.run(18_000);
  assert.equal(net.count('lap'), 0);
  await net.run(6000);
  assert.equal(net.count('lap'), 1);
  await net.run(40_000);
  assert.equal(net.pcs[4].brain.bound(net.clock), me.u); assert.ok((net.pcs[4].brain.seen(net.clock)?.y ?? 0) > 0.3, '무릎 위다');
  stand(me, 9.5, 8.5);
  await net.run(3000);
  assert.equal(net.pcs[4].brain.bound(net.clock), null); assert.equal(net.pcs[4].brain.seen(net.clock)?.y, 0); assert.ok(net.apart() < 0.05);
});

test('이름 부르기: 귀는 모두의 화면에서, 오는 것은 하트 셋부터', async () => {
  const net = new CatNet({ seed: 19, start: at(9), exact: true, tune: [0, 0, 0, 0] }), [me] = net.pcs, call = () => { for (const pc of net.pcs) pc.brain.callBy(me.u); };
  still(net); me.self.ready = true; me.bond.given = true;
  await net.run(1000);
  me.bond.stage = 2; stand(me, 9.5, 8.5);
  call();
  assert.ok(net.pcs.every((pc) => pc.twitched === 1)); assert.equal(net.count('call'), 1, '부른 사람의 PC 만 알린다');
  call();
  assert.equal(net.count('call'), 1, '6초에 한 번');
  await net.run(10_000);
  me.bond.stage = 3;
  call();
  await net.run(16_000);
  const seen = net.pcs[5].brain.seen(net.clock);
  assert.ok(seen && catFar(seen.x, seen.z, me.self.x, me.self.z) < 1.6, `곁에 와 있다: ${seen && catFar(seen.x, seen.z, me.self.x, me.self.z).toFixed(1)}`);
});

test('조절판: 주인의 것만 받고, 다음 칸부터 모든 PC 가 같은 시간표다', async () => {
  const net = new CatNet({ seed: 20, start: at(10.02), exact: true });
  still(net);
  await net.run(1000);
  net.pcs[1].brain.hear(net.pcs[3].u, { k: 'd', a: 'tune', m: [0, 0, 0, 0] });
  assert.deepEqual(net.pcs[1].brain.tuned, [3, 3, 3, 2], '주인이 아니면 받지 않는다');
  net.pcs[0].brain.setTune([1, 0, 4, 4], true);
  for (const pc of net.pcs.slice(1)) pc.brain.hear(net.pcs[0].u, { k: 'd', a: 'tune', m: [1, 0, 4, 4] });
  assert.ok(net.apart() < 0.05);
  for (let i = 0; i < 6; i++) { await net.run(10 * MIN, () => undefined, 250); assert.ok(net.apart() < 0.05); }
  for (const pc of net.pcs) assert.deepEqual(pc.brain.tuned, [1, 0, 4, 4]);
});

test('새로 온 사람: 지금 하던 일을 한 번 듣고 바로 같은 고양이를 본다', async () => {
  const net = new CatNet({ seed: 21, start: at(9), exact: true }), late = net.pcs[5];
  still(net);
  late.on = false;
  await low(net);
  net.pcs[2].bond.stage = 5;
  net.pcs[2].brain.lift();
  await net.run(2000);
  net.join(late);
  await net.run(1500);
  const told = net.sent.filter((one) => (one.deed as OfficeCatAnchor).again);
  assert.equal(told.length, 1, '한 PC 만 알려 준다'); assert.equal((told[0].deed as OfficeCatAnchor).u, net.pcs[2].u);
  assert.equal(net.pcs[5].brain.tie(net.clock)?.u, net.pcs[2].u);
});

test('막 들어온 사람도 지난 3분의 어질러진 바닥을 같게 본다', async () => {
  const start = at(10.5), n = catDayOf(start);
  let k = 63;
  while (!catTaps(n, k, [4, 3, 3, 2]).length) k++;
  const net = new CatNet({ seed: 22, start: catSlotStart(n, k), exact: true, tune: [4, 0, 0, 0] });
  for (const pc of net.pcs) pc.bond.stage = 1;
  net.pcs[5].on = false;
  await net.run(9 * MIN);
  net.join(net.pcs[5]);
  net.pcs[5].brain.setTune([4, 0, 0, 0]);
  await net.run(500);
  const names = (pc: CatPc) => pc.brain.litter.seen(net.clock).map((one) => `${one.fall.name}@${one.fall.to.x},${one.fall.to.z}`).sort();
  assert.deepEqual(names(net.pcs[5]), names(net.pcs[0]));
});
