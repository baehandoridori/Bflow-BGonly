import assert from 'node:assert/strict';
import test from 'node:test';
import type { OfficeCatAnchor, OfficeCatStage } from '../src/shared/officeCat.ts';
import { catFar } from '../src/features/office/cat/catDice.ts';
import { catDayOf, catMood, catSlotStart, catTaps } from '../src/features/office/cat/catDay.ts';
import { buildCatLand } from '../src/features/office/cat/catLand.ts';
import { CAT_BIG_GAP, CAT_BURY, CAT_MESS, CAT_STEAL } from '../src/features/office/cat/catOften.ts';
import type { CatPlan } from '../src/features/office/cat/catPlan.ts';
import { officeSameRoom } from '../src/features/office/domain/officeGrid.ts';
import { catOffice, CatNet } from './helpers/officeCatWorld.ts';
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
    if (dice() < 0.0004 * much) pc.brain.smell({ x: pc.self.x, z: pc.self.z });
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
  let junk = 0;
  await net.run(2 * HOUR, (now) => {
    if (now.clock % 5000 >= 100) return;
    const [first, ...rest] = now.pcs.map((pc) => pc.brain.litter.seen(now.clock).map((one) => one.fall.id).join());
    for (const one of rest) assert.equal(one, first, '잡동사니도 모두에게 같다');
    if (first) junk++;
  });
  const drops = net.sent.filter((one) => one.deed.a === 'drop'), seeds = drops.map((one) => (one.deed as { r: number }).r);
  assert.ok(drops.length > 2); assert.equal(new Set(seeds).size, seeds.length, '같은 툭툭을 두 PC 가 알리지 않는다');
  const floors = net.pcs.map((pc) => [...pc.floor.entries()].map(([key, one]) => `${key}@${one.at.x},${one.at.z}`).sort());
  for (const floor of floors) assert.deepEqual(floor, floors[0]);
  assert.equal(floors[0].length, CAT_MESS.cat);
  assert.equal(net.server.loose.size, CAT_MESS.cat);
  assert.ok(junk > 0, '모자란 만큼은 잡동사니다');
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

/** Until the cat is awake on the floor, with nothing begun by anyone. */
const awake = async (net: CatNet) => {
  const { brain } = net.pcs[0], ready = () => { const seen = brain.seen(net.clock); return !!seen && seen.y === 0 && !brain.asleep(net.clock) && !brain.liftBar() && !seen.step.path; };
  for (let i = 0; i < 2000 && !ready(); i++) await net.run(1000);
  assert.ok(ready());
};
/** Something only this person's own computer may begin, while everything else it does by itself stays off. */
const once = (pc: CatPc, what: () => void) => { pc.self.ready = true; what(); pc.self.ready = false; };

test('방구 묻기: 여섯 칸 안에 깨어 있던 고양이가 와서 냄새를 맡고 굳었다가 묻는다 — 모두의 화면에서 똑같이', async () => {
  const net = new CatNet({ seed: 24, start: at(9), exact: true, tune: [0, 0, 0, 0] }), [me, other] = net.pcs, { land } = net;
  still(net);
  await awake(net);
  const cat = me.brain.seen(net.clock) as { x: number; z: number }, floor = land.by.floor.filter((spot) => officeSameRoom(land.grid, spot, cat) && catFar(spot.x, spot.z, cat.x, cat.z) > 2.5);
  const near = floor.find((spot) => catFar(spot.x, spot.z, cat.x, cat.z) < 5), far = land.by.floor.find((spot) => catFar(spot.x, spot.z, cat.x, cat.z) > CAT_BURY.reach + 0.5);
  assert.ok(near && far);
  once(me, () => me.brain.smell(far));
  assert.equal(net.count('bury'), 0, '멀면 못 맡는다');
  me.brain.smell(near);
  assert.equal(net.count('bury'), 0, '막 켠 PC 는 아직 아무것도 하지 않는다');
  once(me, () => me.brain.smell(near));
  assert.equal(net.count('bury'), 1);
  assert.deepEqual(anchors(net, 'bury')[0].deed.to, [near.x, near.z]);
  await net.run(700);
  once(other, () => other.brain.smell(near));
  assert.equal(net.count('bury'), 1, '묻는 중에는 또 부르지 않는다');
  const moves = (pc: CatPc) => (pc.brain.plan(net.clock) as CatPlan).steps.map((step) => `${step.move}/${step.way ?? ''}`);
  for (const pc of net.pcs) assert.deepEqual(moves(pc), moves(me));
  const order = moves(me), sniff = order.indexOf('stand/sniff');
  assert.deepEqual(order.slice(sniff, sniff + 4), ['stand/sniff', 'stink/', 'dig/', 'stand/sniff']);
  const dig = (other.brain.plan(net.clock) as CatPlan).steps.find((step) => step.move === 'dig');
  assert.ok(dig && catFar(dig.x, dig.z, near.x, near.z) < 1.5, '그 자리의 바로 곁이다');
  assert.ok(net.apart() < 0.05);
  await net.run(20_000);
  const play = me.brain.playing(net.clock);
  assert.ok(play && net.clock >= play.busy, '다 묻고 제 할 일로 돌아갔다');
  if (!me.brain.asleep(net.clock)) { const seen = me.brain.seen(net.clock) as { x: number; z: number }; once(me, () => me.brain.smell({ x: seen.x + 0.5, z: seen.z })); assert.equal(net.count('bury'), 1, '막 묻었으면 못 들은 척한다'); }
});

test('방구 묻기: 자고 있거나 누가 안고 있으면 오지 않는다', async () => {
  const night = new CatNet({ seed: 25, start: at(3), exact: true }), [me] = night.pcs;
  still(night);
  let guard = 0;
  while (!me.brain.asleep(night.clock) && guard++ < 400) await night.run(5000);
  const asleep = me.brain.seen(night.clock) as { x: number; z: number };
  once(me, () => me.brain.smell({ x: asleep.x + 1, z: asleep.z }));
  assert.equal(night.count('bury'), 0);
  const day = new CatNet({ seed: 26, start: at(9), exact: true }), [a, b] = day.pcs;
  still(day);
  await low(day);
  a.bond.stage = 5;
  a.brain.lift();
  await day.run(1000);
  for (const pc of [a, b]) once(pc, () => pc.brain.smell({ x: a.self.x + 1, z: a.self.z }));
  assert.equal(day.count('bury'), 0);
});

test('자리 뺏기: 제 자리에서 멀어지면 가끔 그 의자를 차지하고, 돌아와 앉으면 의자에서 곧장 책상 위로 비켜 준다', async () => {
  const chair = 'chair-n0', net = new CatNet({ seed: 27, start: at(10), exact: true, tune: [0, 0, 0, 0] }), [me, other] = net.pcs, seat = net.land.seats.find((one) => one.id === chair) as { x: number; z: number };
  still(net);
  // The same luck for what it does by itself: only the chair is left to it.
  const leave = async (pc: CatPc) => { sitOn(net, pc, chair); pc.self.ready = true; await net.run(400); stand(pc, 9.5, 8.5); await net.run(400); pc.self.ready = false; };
  me.notes.set('greet', String(net.clock)); me.bond.given = true;
  let tries = 0;
  while (net.count('seat') === 0 && tries++ < 60) { await awake(net); await leave(me); }
  assert.equal(net.count('seat'), 1, `${tries}번 일어나는 동안`);
  assert.deepEqual([anchors(net, 'seat')[0].deed.p, anchors(net, 'seat')[0].deed.m], [chair, undefined]);
  let guard = 0;
  while (guard++ < 40 && catFar(other.brain.seen(net.clock)?.x ?? 0, other.brain.seen(net.clock)?.z ?? 0, seat.x, seat.z) > 0.3) await net.run(1000);
  await net.run(2000);
  for (const pc of net.pcs) { const seen = pc.brain.seen(net.clock); assert.ok(seen && seen.y > 0.4 && catFar(seen.x, seen.z, seat.x, seat.z) < 0.3, '의자 위에 있다'); }
  // Somebody else sits down there first: it waits on the floor beside it.
  Object.assign(other.self, { seat: chair });
  for (const pc of net.pcs) assert.equal(pc.brain.seen(net.clock)?.y, 0);
  Object.assign(other.self, { seat: null });

  sitOn(net, me, chair); me.self.ready = true;
  await net.run(500);
  me.self.ready = false;
  assert.equal(anchors(net, 'seat')[1]?.deed.m, 1);
  const { steps } = net.pcs[4].brain.plan(net.clock) as CatPlan, [hop, look] = steps;
  assert.ok(hop.to && hop.y > 0.4 && hop.to.y > 0.7, '바닥을 거치지 않는다'); assert.equal(look.move, 'gaze'); assert.equal(look.spot?.prop, 'desk-n0');
  await net.run(3000);
  for (const pc of net.pcs) assert.ok((pc.brain.seen(net.clock)?.y ?? 0) > 0.7, '책상 위다');
  assert.ok(net.apart() < 0.05);

  // One theft in twenty minutes, however often I get up.
  const stolen = anchors(net, 'seat')[0].at;
  while (net.clock < stolen + CAT_STEAL.gap - 5000) { await awake(net); if (net.clock < stolen + CAT_STEAL.gap - 5000) await leave(me); await net.run(20_000); }
  assert.equal(net.count('seat'), 2);
});

test('자리 뺏기: 차지하기로 한 때가 지나도록 의자에 남아 있던 고양이도, 주인이 돌아와 앉으면 책상 위로 비켜 준다', async () => {
  const chair = 'chair-n0', net = new CatNet({ seed: 30, start: at(10), exact: true, tune: [0, 0, 0, 0], people: 3 }), [me, other] = net.pcs, seat = net.land.seats.find((one) => one.id === chair) as { x: number; z: number };
  still(net); me.notes.set('greet', String(net.clock)); me.bond.given = true;
  const over = () => { const play = other.brain.playing(net.clock); return !!play && play.anchor.a === 'seat' && net.clock > play.busy + 2000; };
  const on = () => { const seen = other.brain.seen(net.clock); return !!seen && seen.y > 0.4 && catFar(seen.x, seen.z, seat.x, seat.z) < 0.1 && !seen.step.to; };
  let left = 0;
  for (let i = 0; i < 40 && left < 3; i++) {
    await awake(net);
    const { x, z, y } = other.brain.seen(net.clock) as { x: number; z: number; y: number }, t = Math.round(net.clock);
    for (const pc of net.pcs) pc.brain.hear('user-a', { k: 'd', c: 0, a: 'seat', n: t, t, r: 1000 + i * 7919, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, ...(y > 0 ? { y } : {}), p: chair, to: [9.5, 8.5], w: 60 });
    for (let guard = 0; guard < 200 && !over(); guard++) await net.run(1000);
    if (!on()) { await net.run(11 * MIN, () => undefined, 1000); continue; }
    left++;
    const told = net.count('seat');
    sitOn(net, me, chair); me.self.ready = true;
    await net.run(1200);
    me.self.ready = false;
    assert.equal(net.count('seat'), told + 1, '비켜 준다');
    await net.run(2500);
    for (const pc of net.pcs) assert.ok((pc.brain.seen(net.clock)?.y ?? 0) > 0.7, '책상 위다');
    stand(me, 9.5, 8.5);
    await net.run(21 * MIN, () => undefined, 1000);
  }
  assert.ok(left >= 2, `의자에 남아 있던 때가 ${left}번`);
});

test('장난을 받지 않는 사람: 고양이가 먼저 다가가지 않고(마중 · 찾아오기 · 선물 · 무릎 · 방구 묻기), 부르거나 쓰다듬으면 전처럼 반응한다', async () => {
  const day = async (plays: boolean) => {
    const net = new CatNet({ seed: 29, start: at(9), exact: true, tune: [0, 0, 0, 0], people: 2 }), [me] = net.pcs, by = (...acts: string[]) => acts.reduce((sum, a) => sum + net.count(a), 0);
    still(net); Object.assign(me.self, { plays, ready: true }); Object.assign(me.bond, { stage: 5, given: false });
    await net.run(40_000);
    const met = by('greet');
    // Two hours standing about, and then a while on the sofa.
    await net.run(2 * HOUR, () => undefined, 500);
    const visits = by('visit', 'gift');
    sitOn(net, me, 'sofa-1#3');
    for (let i = 0; i < 40 && !by('lap'); i++) await net.run(30_000, () => undefined, 500);
    const laps = by('lap');
    stand(me, 9.5, 8.5);
    let buried = 0;
    for (let i = 0; i < 5; i++) {
      await awake(net);
      const { x, z } = me.brain.seen(net.clock) as { x: number; z: number };
      me.brain.smell({ x: x + 1, z }); buried = by('bury');
      await net.run(2 * MIN, () => undefined, 500);
    }
    // Its name, and a hand on it: as for everybody.
    await low(net);
    const { x, z } = me.brain.seen(net.clock) as { x: number; z: number };
    stand(me, x + 0.6, z);
    assert.ok(me.brain.pet());
    await net.run(MIN, () => undefined, 500);
    const called = by('call');
    me.brain.callBy(me.u);
    if (!me.brain.asleep(net.clock)) assert.equal(by('call'), called + 1);
    // Who changes their mind later is not met at the door hours after.
    Object.assign(me.self, { plays: true });
    await net.run(20_000);
    assert.equal(by('greet'), met);
    return { met, visits, laps, buried };
  };
  const open = await day(true);
  assert.ok(open.met === 1 && open.visits > 0 && open.laps > 0 && open.buried > 0, JSON.stringify(open));
  assert.deepEqual(await day(false), { met: 0, visits: 0, laps: 0, buried: 0 });
});

test('자리 뺏기: 장난을 받지 않는 사람의 자리 · 누가 앉은 자리는 건드리지 않고, 가까이 있으면 넘보지 않는다', async () => {
  const chair = 'chair-n0', tries = async (change: (net: CatNet) => void, away: readonly [number, number]) => {
    const net = new CatNet({ seed: 28, start: at(10), exact: true, tune: [0, 0, 0, 0] }), [me] = net.pcs;
    still(net); me.notes.set('greet', String(net.clock)); me.bond.given = true;
    change(net);
    for (let i = 0; i < 30; i++) { await awake(net); sitOn(net, me, chair); me.self.ready = true; await net.run(400); stand(me, ...away); await net.run(400); me.self.ready = false; }
    return net.count('seat');
  };
  assert.equal(await tries((net) => { const land = buildCatLand(catOffice(), new Set(['user-a'])); for (const pc of net.pcs) pc.brain.setLand(land, () => 'sun'); }, [9.5, 8.5]), 0, '장난 받지 않기');
  assert.equal(await tries((net) => { Object.assign(net.pcs[3].self, { seat: chair }); }, [9.5, 8.5]), 0, '누가 앉아 있다');
  assert.equal(await tries(() => undefined, [4.5, 2.5]), 0, '네 칸이 안 된다');
  assert.ok(await tries(() => undefined, [9.5, 8.5]) > 0);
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
