import assert from 'node:assert/strict';
import test from 'node:test';
import { OFFICE_CAT_PAPERS } from '../src/shared/officeCat.ts';
import type { OfficeCatAnchor } from '../src/shared/officeCat.ts';
import { catPlayOf } from '../src/features/office/cat/catAnchor.ts';
import { catFar } from '../src/features/office/cat/catDice.ts';
import { buildCatLand } from '../src/features/office/cat/catLand.ts';
import { CatMail } from '../src/features/office/cat/catMail.ts';
import { CAT_MAIL } from '../src/features/office/cat/catOften.ts';
import { CatNet, catOffice, checkCatPlan } from './helpers/officeCatWorld.ts';
import type { CatPc } from './helpers/officeCatWorld.ts';

/**
 * 고양이 우편 — 물고 있는 쪽지의 목록(catMail.ts), 맡기고 되돌려 주고 붙이는 몸짓의 셈(catAnchor.ts), 여섯 PC 가운데 하나만 배달을 알리고 하나만 서버에
 * 붙이는 것(catBrain.ts).
 */

const MIN = 60_000, NOW = Date.UTC(2026, 11, 23, 5);
const stand = (pc: CatPc, x: number, z: number) => { Object.assign(pc.self, { x, z, seat: null, lap: false }); };
const mouths = (net: CatNet) => net.pcs.filter((one) => one.on).map((one) => one.brain.mail.held(net.clock).map(({ to, g }) => `${to}/${g}`).join(' '));
/** Nobody does anything to the cat by themselves (it is neither greeted nor visited). */
const still = (net: CatNet) => { for (const pc of net.pcs) pc.self.plays = false; };

test('물고 있는 쪽지: 서버의 답이 맞되, 방금 들은 것은 답에 없어도 두고 방금 붙인 것은 답에 있어도 붙인 것으로 본다', () => {
  const mail = new CatMail(), a = { to: 'a', g: 0, due: NOW + 5 * MIN }, b = { to: 'b', g: 1, due: NOW + 9 * MIN };
  mail.set([b, a], NOW);
  assert.deepEqual(mail.held(NOW).map(({ to }) => to), ['a', 'b'], '먼저 가져다줄 것이 앞이다');
  assert.equal(mail.next(NOW)?.to, 'a');
  // 같은 쪽지를 소식으로도 들었다(때는 초까지만 실린다)
  mail.add({ ...a, due: a.due + 400 }, NOW);
  assert.equal(mail.held(NOW).length, 2);
  // 누가 방금 맡겼는데 답은 그 앞의 것이다
  mail.add({ to: 'c', g: 2, due: NOW + 3 * MIN }, NOW + 2_000);
  assert.equal(mail.held(NOW).length, 2, '아직 건네는 중이다');
  mail.set([a, b], NOW + 4_000);
  assert.deepEqual(mail.held(NOW + 4_000).map(({ to }) => to), ['c', 'a', 'b']);
  mail.set([a, b], NOW + 20_000);
  assert.deepEqual(mail.held(NOW + 20_000).map(({ to }) => to), ['a', 'b'], '한참 뒤의 답에도 없으면 없는 것이다');
  // 붙였는데 답에는 아직 있다: 때가 되지 않은 다음 쪽지는 남는다
  mail.post('a', NOW + 5 * MIN);
  mail.set([a, { to: 'a', g: 3, due: NOW + 30 * MIN }, b], NOW + 5 * MIN + 2_000);
  assert.deepEqual(mail.held(NOW + 5 * MIN + 2_000).map(({ to, g }) => `${to}${g}`), ['b1', 'a3']);
  // 붙이지 못했다고 하면 다음 답에서 다시 문다
  mail.unpost('a');
  mail.set([a], NOW + 5 * MIN + 3_000);
  assert.deepEqual(mail.held(NOW + 5 * MIN + 3_000).map(({ to, g }) => `${to}${g}`), ['a0']);
});

test('물고 있는 쪽지: 되돌려 주러 가는 동안에는 물고 있고, 그동안에는 배달하러 나서지 않는다', () => {
  const mail = new CatMail(), a = { to: 'a', g: 0, due: NOW - MIN };
  mail.set([a], NOW);
  mail.close(a, NOW + 4_000);
  assert.equal(mail.held(NOW + 3_000).length, 1);
  assert.equal(mail.next(NOW + 3_000), null);
  assert.equal(mail.held(NOW + 4_000).length, 0);
  mail.set([], NOW + 2_000);
  assert.equal(mail.held(NOW + 3_000).length, 1, '서버에는 벌써 없지만 아직 입에 있다');
  // 같은 사람에게 가는 같은 색이 둘이면 때가 가까운 것을 돌려준다(소식에는 남은 분만 실린다)
  for (const [back, left] of [[4, 21], [21, 4]]) {
    const two = new CatMail();
    two.set([4, 21].map((far) => ({ to: 'a', g: 0, due: NOW + far * MIN })), NOW);
    two.close({ to: 'a', g: 0, due: NOW + back * MIN + 29_000 }, NOW);
    assert.deepEqual(two.held(NOW).map((one) => (one.due - NOW) / MIN), [left]);
  }
});

test('몸짓: 맡기기 · 되돌려 주기 · 붙이기가 벽과 가구를 뚫지 않고, 쪽지는 손 → 입 → 모니터로 간다', () => {
  const land = buildCatLand(catOffice()), world = { land, tune: { tap: 3, big: 3, tank: 3, out: 2 }, sky: () => 'sun' }, floors = land.by.floor;
  assert.ok(land.homes.length >= 6);
  for (let i = 0; i < 120; i++) {
    const from = floors[i * 7 % floors.length], who = floors[i * 13 % floors.length], home = land.homes[i % land.homes.length], t = NOW + i * 7 * MIN, base = { k: 'd', c: 0, n: t, t, r: 1 + i * 7919, u: 'user-a', x: from.x, z: from.z, p: home.desk, g: i % 5, ...(i % 3 === 0 ? { m: 1 } : {}) } as const;
    const given = catPlayOf(world as never, { ...base, a: 'mail', w: 600, to: [who.x, who.z] } as never), back = catPlayOf(world as never, { ...base, a: 'mail', to: [who.x, who.z] } as never), post = catPlayOf(world as never, { ...base, a: 'post', to: [home.foot.x, home.foot.z] } as never);
    for (const [name, one] of [['맡기기', given], ['되돌려 주기', back], ['붙이기', post]] as const) {
      checkCatPlan(land, one.plan, `${name} ${i}`);
      assert.ok(one.paper && one.paper.at > t && one.paper.at < one.busy, `${name} ${i}: 쪽지가 오가는 때`);
      assert.equal(one.paper.g, i % 5);
      assert.equal(one.tie, null);
    }
    assert.ok(given.paper?.from && !given.paper.to && back.paper?.to && !back.paper.from && post.paper?.to && !post.paper.from);
    assert.ok(catFar(post.paper.to.x, post.paper.to.z, home.x, home.z) < 0.01, '그 사람의 모니터다');
  }
});

test('여섯 PC: 누가 맡기면 모두의 고양이가 물고 있고, 때가 되면 하나만 나서고 하나만 서버에 붙인다', async () => {
  for (const [seed, exact] of [[1, true], [2, true], [3, true], [4, false], [5, false], [6, false]] as const) {
    // 시계가 맞고 길이 짧으면 하나만 나선다. 시계가 어긋나고 소식이 늦으면 둘이 나설 수 있지만, 서버에 붙이는 것은 그래도 한 번이다.
    const net = new CatNet({ seed, exact, late: exact ? 300 : 1_500, start: NOW }), [a, , , , , f] = net.pcs;
    still(net);
    await net.run(30_000);
    const letter = net.mail(a, f.u, 3, 6);
    await net.run(20_000);
    const calls = net.sent.filter((one) => one.deed.a === 'mail').map((one) => one.deed as OfficeCatAnchor);
    assert.equal(calls.filter((one) => !one.again).length, 1);
    assert.equal(net.land.homes.find((one) => one.desk === calls[0].p)?.owner, f.u);
    assert.ok(Math.abs((calls[0].w ?? 0) * 1000 - 6 * MIN) < 2_000);
    assert.deepEqual(new Set(mouths(net)), new Set([`${f.u}/3`]), `씨앗 ${seed}: 모두 물고 있다`);
    // 때가 되기 전에는 아무도 나서지 않는다
    await net.run(letter.due - net.clock - 2_000);
    assert.equal(net.count('post'), 0);
    if (exact) assert.ok(net.apart() < 0.05);
    // 맡긴 사람은 퇴근했다: 남은 사람들 가운데 하나가 한다
    net.leave(a);
    await net.run(4 * MIN);
    const told = net.sent.filter((one) => one.deed.a === 'post' && !(one.deed as OfficeCatAnchor).again).length;
    assert.ok(told >= 1 && told <= (exact ? 1 : 3), `씨앗 ${seed}: 배달을 ${told}번 알렸다`);
    assert.deepEqual(net.server.posts.map(({ to, found }) => [to, found]), [[f.u, 1]], `씨앗 ${seed}: 서버에는 한 번만 붙인다`);
    assert.deepEqual(new Set(mouths(net)), new Set(['']));
    const [{ by }] = net.server.posts, others = net.pcs.filter((one) => one.on && one.u !== by);
    assert.ok(others.every((one) => one.came.join() === f.u), '나머지는 도착한 것만 안다');
    if (exact) assert.ok(net.apart() < 0.05);
  }
});

test('여섯 PC: 되돌려 받으면 배달하지 않고, 한꺼번에 때가 된 두 장은 차례로 간다', async () => {
  const net = new CatNet({ seed: 5, start: NOW }), [a, b, c, d, e] = net.pcs;
  still(net);
  await net.run(30_000);
  net.mail(a, d.u, 0, 4);
  await net.run(15_000);
  net.unmail(a);
  await net.run(20_000);
  assert.deepEqual(new Set(mouths(net)), new Set(['']));
  net.mail(b, d.u, 1, 3); await net.run(15_000);
  net.mail(c, e.u, 2, 3); await net.run(15_000);
  assert.deepEqual(new Set(mouths(net)), new Set([`${d.u}/1 ${e.u}/2`]));
  await net.run(6 * MIN);
  assert.deepEqual(net.server.posts.map(({ to, found }) => [to, found]), [[d.u, 1], [e.u, 1]]);
  assert.equal(net.count('post'), 2);
});

test('여섯 PC: 두 사람이 같은 사람에게 같은 색을 맡기고 하나가 되돌려 받아도, 남은 쪽지는 제때 간다', async () => {
  for (const [first, second] of [[3, 9], [9, 3]]) {
    const net = new CatNet({ seed: 6, start: NOW }), [a, b, , , , f] = net.pcs;
    still(net);
    await net.run(30_000);
    const kept = net.mail(a, f.u, 2, first); await net.run(15_000);
    net.mail(b, f.u, 2, second); await net.run(15_000);
    net.unmail(b); await net.run(15_000);
    assert.deepEqual(new Set(mouths(net)), new Set([`${f.u}/2`]));
    await net.run(12 * MIN);
    assert.deepEqual([net.server.posts.reduce((sum, one) => sum + one.found, 0), net.server.mail.size, net.count('post')], [1, 0, 1], `${first}분 · ${second}분`);
    const late = net.server.posts[0].at - kept.due;
    assert.ok(late > 0 && late < 2 * MIN, `${first}분 뒤의 쪽지가 ${Math.round(late / 1000)}초 늦었다`);
  }
});

test('여섯 PC: 누가 안고 있으면 내려놓을 때까지 기다리고, 배달하러 가는 길에 안아 가면 내려놓은 뒤에 다시 나선다', async () => {
  const net = new CatNet({ seed: 8, start: NOW }), [a, b, , d] = net.pcs;
  still(net);
  await net.run(30_000);
  net.mail(a, d.u, 4, 2);
  await net.run(20_000);
  const lift = async () => { const seen = b.brain.seen(net.clock + b.skew); assert.ok(seen); stand(b, seen.x + 0.4, seen.z); assert.equal(b.brain.lift(), true); await net.run(1_000); };
  await lift();
  assert.deepEqual(b.brain.mailBar(), { u: b.u });
  await net.run(2.5 * MIN, () => { if (!b.brain.holding()) return; });
  if (b.brain.holding()) { assert.equal(net.count('post'), 0); b.brain.putDown({ x: b.self.x, z: b.self.z + 0.6 }); }
  for (let i = 0; i < 600 && net.count('post') === 0; i++) await net.run(200);
  assert.equal(net.count('post'), 1);
  const leg = net.pcs[0].brain.playing(net.clock)?.paper?.at ?? 0;
  if (leg - net.clock > 1_500) { await net.run(600); await lift(); assert.deepEqual(net.server.posts, [], '아직 붙이지 않았다'); await net.run(4_000); b.brain.putDown({ x: b.self.x, z: b.self.z + 0.6 }); }
  await net.run(3 * MIN);
  assert.deepEqual(net.server.posts.map(({ to, found }) => [to, found]), [[d.u, 1]]);
  assert.deepEqual(new Set(mouths(net)), new Set(['']));
});

test('여섯 PC: 붙이겠다고 알린 PC 가 가는 길에 꺼져도 쪽지는 붙고, 서버에 닿지 못하면 나중에 다시 가져간다', async () => {
  const net = new CatNet({ seed: 11, start: NOW });
  still(net);
  await net.run(30_000);
  net.mail(net.pcs[0], net.pcs[5].u, 0, 2);
  for (let i = 0; i < 2_000 && net.count('post') === 0; i++) await net.run(200);
  const { u } = net.sent.filter((one) => one.deed.a === 'post')[0], runner = net.pcs.find((one) => one.u === u);
  assert.ok(runner);
  net.leave(runner);
  await net.run(2 * MIN);
  assert.equal(net.server.posts.reduce((sum, one) => sum + one.found, 0), 1, '남은 PC 하나가 대신 붙인다');

  const dead = new CatNet({ seed: 11, start: NOW, dead: true });
  still(dead);
  await dead.run(30_000);
  const letter = dead.mail(dead.pcs[0], dead.pcs[5].u, 0, 2);
  await dead.run(5 * MIN);
  assert.equal(dead.count('post'), 1, '되풀이해 나서지 않는다');
  const reader = dead.pcs.find((one) => one.brain.playing(dead.clock)?.anchor.u === one.u) ?? dead.pcs[0];
  const { u: tried } = dead.sent.filter((one) => one.deed.a === 'post')[0], first = dead.pcs.find((one) => one.u === tried) ?? reader;
  first.brain.setMail([letter]);
  assert.equal(first.brain.mail.held(dead.clock).length, 1, '다음에 읽으면 다시 물고 있다');
});

test('여섯 PC: 나선 사람이 가는 길에 창을 가리면 그 자리에서 붙인다 — 남들에게는 한동안 사무실에 있는 것으로 보인다', async () => {
  for (const seed of [11, 12, 13, 14]) {
    const net = new CatNet({ seed, start: NOW });
    still(net);
    await net.run(30_000);
    net.mail(net.pcs[0], net.pcs[5].u, 0, 2);
    for (let i = 0; i < 2_000 && net.count('post') === 0; i++) await net.run(200);
    const { u } = net.sent.filter((one) => one.deed.a === 'post')[0], runner = net.pcs.find((one) => one.u === u);
    assert.ok(runner);
    net.hide(runner);
    await net.run(20_000);
    runner.on = false;
    await net.run(5 * MIN);
    assert.deepEqual([net.server.posts.reduce((sum, one) => sum + one.found, 0), net.server.mail.size, net.count('post')], [1, 0, 1], `씨앗 ${seed}`);
    assert.deepEqual(new Set(mouths(net)), new Set(['']));
  }
});

test('책상이 없어진 사람에게 가는 쪽지는 나서지 않고 붙여만 둔다. 막 들어온 PC 는 서두르지 않는다', async () => {
  const net = new CatNet({ seed: 4, start: NOW, people: 2 }), [a] = net.pcs;
  still(net);
  net.server.mail.set('user-z', { to: 'nobody', g: 1, due: NOW - MIN });
  a.brain.setMail([{ to: 'nobody', g: 1, due: NOW - MIN }]);
  await net.run(CAT_MAIL.settle - 1_000);
  assert.equal(net.server.posts.length, 0, '무엇이 벌써 붙었는지 읽을 틈을 둔다');
  await net.run(10_000);
  assert.deepEqual([net.count('post'), net.server.posts.length], [0, 1]);
});

test('색의 번호는 규격의 다섯 가지다', () => { assert.equal(OFFICE_CAT_PAPERS.length, 5); });
