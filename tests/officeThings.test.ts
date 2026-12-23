// 책상 위 물건 들기 · 던지기의 셈(v1.162.0). 화면 여럿을 나란히 놓고 소식을 주고받게 해, 물건이 둘로 보이거나 영영 사라지지 않는지를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOfficeDeed } from '../src/shared/officeDeed.ts';
import type { OfficeLiveDeed, OfficeThingKey, OfficeThrowNear } from '../src/shared/officeDeed.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout } from '../src/shared/officeLayout.ts';
import type { OfficeLooseRow } from '../src/shared/officeTogether.ts';
import { officeFurnitureSolids } from '../src/features/office/domain/officeFurniture.ts';
import { buildOfficeGrid, officeHits } from '../src/features/office/domain/officeGrid.ts';
import { OFFICE_THINGS, OfficeThings, officeThingHand, officeThingId } from '../src/features/office/domain/officeThings.ts';

const HALL: Pick<OfficeLayout, 'rooms' | 'wallItems'> = { rooms: [{ id: 'r', name: '강당', rects: [{ x: 0, z: 0, w: 30, d: 20 }], floor: '#8a6f5a', wall: '#cfc8ba' }], wallItems: [] };
const hall = buildOfficeGrid(HALL), office = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, officeFurnitureSolids(DEFAULT_OFFICE_LAYOUT.props));
const MUG: OfficeThingKey = ['ann', 'mug', 3, -2], POT: OfficeThingKey = ['bob', 'pot', 0, 5];

interface Screen { u: string; things: OfficeThings; sent: OfficeLiveDeed[]; notes: string[]; hits: string[]; grid: typeof hall; known: Set<string> }
/** Screens side by side with one clock and one server: what one sends reaches the others read again the way the line reads it. */
function room(...people: string[]) {
  const clock = { now: 1000 }, server = new Map<string, OfficeLooseRow>(), saves: unknown[] = [];
  const screens = people.map((u): Screen => {
    const one = { u, sent: [], notes: [], hits: [], grid: hall, known: new Set([MUG, POT].map(officeThingId)) } as unknown as Screen;
    one.things = new OfficeThings({
      me: () => u, now: () => clock.now, grid: () => one.grid, known: (of) => one.known.has(officeThingId(of)), send: (deed) => one.sent.push(deed),
      save: (of, at) => { saves.push([u, of[1], at]); if (at) server.set(officeThingId(of), [...of, at.x, at.z]); else server.delete(officeThingId(of)); },
      note: (kind, by) => one.notes.push(`${kind} ${by}`), hit: (who) => one.hits.push(who),
    });
    return one;
  });
  const pass = () => {
    const out = screens.map((one) => one.sent.splice(0).map((deed) => parseOfficeDeed(JSON.parse(JSON.stringify(deed)))));
    out.forEach((deeds, i) => { for (const deed of deeds) { assert.ok(deed?.k === 'o'); for (const other of screens) if (other !== screens[i]) other.things.hear(screens[i].u, deed); } });
  };
  const wait = (ms: number, frame = 20) => { for (let t = 0; t < ms; t += frame) { clock.now += frame; for (const one of screens) one.things.step(); } };
  const rows = () => [...server.values()];
  return { screens, clock, server, saves, pass, wait, rows };
}
/** Where a thing is on one screen: somebody's hand, a spot of the floor, or the desk. */
const where = ({ things }: Screen, of: OfficeThingKey) => {
  const who = things.holder(of), shown = things.list(() => ({ x: -1, y: 1, z: -1 })).filter((one) => officeThingId(one.of) === officeThingId(of));
  assert.ok(shown.length <= 1, '하나의 물건은 한 곳에만 있다');
  assert.equal(shown.length === 1, things.isOut(of), '책상에서 빠진 것은 어딘가에 보인다');
  return who ?? (shown[0] ? [shown[0].x, shown[0].z] : 'desk');
};
const everywhere = (screens: Screen[], of: OfficeThingKey) => { const all = screens.map((one) => where(one, of)); for (const one of all) assert.deepEqual(one, all[0]); return all[0]; };

test('집고 · 내려놓고 · 다시 집어 제자리: 세 화면이 같고, 서버에는 놓을 때와 (적혀 있던 것을) 되돌릴 때만 적는다', () => {
  const { screens, pass, wait, saves, server } = room('ann', 'bob', 'cat'), [ann, bob, cat] = screens;
  assert.equal(bob.things.grab(MUG), true);
  assert.deepEqual(bob.sent, [{ v: 1, k: 'o', of: MUG, a: 'up', t: 0 }]);
  pass(); wait(3000);
  assert.equal(everywhere(screens, MUG), 'bob');
  assert.deepEqual([bob.things.mine(), bob.things.heldFor(), ann.things.mine()], [MUG, 3, null]);
  assert.equal(cat.things.grab(MUG), false, '남이 든 것은 못 집는다');
  assert.equal(bob.things.grab(POT), false, '한 번에 하나만');
  assert.equal(bob.things.put(5.123, 6.987), true);
  pass();
  assert.deepEqual(everywhere(screens, MUG), [5.12, 6.99]);
  assert.equal(cat.things.grab(MUG), true);
  pass();
  assert.equal(cat.things.home(), true);
  pass();
  assert.equal(everywhere(screens, MUG), 'desk');
  assert.deepEqual(saves, [['bob', 'mug', { x: 5.12, z: 6.99 }], ['cat', 'mug', null]], '집은 것은 적지 않고, 한 일은 한 PC 만 적는다');
  assert.equal(server.size, 0);
  // straight from the desk and back: nothing was written, so nothing is taken back
  bob.things.grab(MUG); bob.things.home(); pass();
  assert.deepEqual([saves.length, everywhere(screens, MUG)], [2, 'desk']);
  assert.deepEqual([bob.things.put(1, 1), bob.things.home(), bob.things.toss(1, 1, [1, 0], [])], [false, false, false], '든 것이 없으면 아무 일도 없다');
});

test('던지기: 모든 화면이 같은 길로 날아 같은 자리에 똑바로 서고, 맞은 사람만 휘청하며, 소식은 1,500바이트 안이다', () => {
  const { screens, pass, wait, saves, clock } = room('ann', 'bob', 'cat'), [ann, bob] = screens;
  ann.things.grab(MUG); pass();
  const near: OfficeThrowNear[] = [['bob', 9, 10, 1], ['cat', 9, 14, 1]];
  assert.equal(ann.things.toss(5.004, 10.001, [2, 0.0004], near), true);
  const [deed] = ann.sent as Array<Extract<OfficeLiveDeed, { a: 'toss' }>>;
  assert.deepEqual([deed.x, deed.z, deed.i, deed.near], [5, 10, [1, 0], near]);
  pass();
  let top = 0;
  for (let t = 0; t < 2500; t += 25) {
    clock.now += 25;
    const at = screens.map((one) => { one.things.step(); return one.things.list(() => null); });
    for (const one of at) assert.deepEqual(one, at[0]);
    top = Math.max(top, at[0][0].y);
  }
  assert.ok(top > 0.5 && top < 1, `솟은 높이 ${top}`);
  const [end] = ann.things.list(() => null);
  assert.deepEqual([end.x, end.z, end.y], [deed.e[0], deed.e[1], 0]);
  assert.ok(end.x < 9, '맞고 되튀어 돌아온다');
  assert.equal(Math.abs(end.roll), 0);
  assert.deepEqual(screens.map((one) => one.hits), [['bob'], ['bob'], ['bob']]);
  assert.deepEqual(saves, [['ann', 'mug', { x: deed.e[0], z: deed.e[1] }]]);
  assert.deepEqual(bob.things.step(), { busy: false, changed: false }, '멈추면 쉰다');
  wait(100);
  // the longest one: ten people with account ids as long as the line allows
  const long = (n: number) => `${n}`.padEnd(64, 'x'), many = Array.from({ length: 10 }, (_, n): OfficeThrowNear => [long(n), -1000.25 - n, -1000.75, 1]);
  bob.things.grab(MUG); bob.sent.length = 0;
  assert.equal(bob.things.toss(-1000.25, -1000.75, [-0.707, -0.707], many), true);
  assert.ok(JSON.stringify({ ...bob.sent[0], s: 'abcdefgh' }).length < 1500, JSON.stringify(bob.sent[0]).length.toString());
});

test('벽에 부딪히면 되튀어 설 수 있는 자리에 멈춘다 — 벽 곁의 사람은 직접 맞지 않으면 휘청하지 않는다', () => {
  const { screens, pass, wait } = room('ann', 'bob'), [ann, bob] = screens;
  ann.things.grab(MUG);
  ann.things.toss(27, 10, [1, 0], [['bob', 29.5, 10.7, 1]]); pass(); wait(2500);
  const [x, z] = where(bob, MUG) as number[];
  assert.ok(x < 29 && z === 10 && !officeHits(hall, x, z));
  assert.deepEqual([ann.hits, bob.hits], [[], []]);
});

test('둘이 거의 같이 집으면 계정 id 가 앞선 쪽이 든다. 진 사람에게만 알리고, 소식도 서버도 쓰지 않는다', () => {
  const { screens, pass, clock, saves } = room('bob', 'ann', 'cat'), [bob, ann, cat] = screens;
  bob.things.grab(MUG);
  clock.now += 300;
  ann.things.grab(MUG);
  pass();
  assert.equal(everywhere(screens, MUG), 'ann');
  assert.deepEqual([bob.notes, ann.notes, cat.notes], [['lost ann'], [], []]);
  assert.deepEqual([bob.things.mine(), bob.sent, saves], [null, [], []]);
  // the loser lets nothing go: the next put of the winner is the only one
  ann.things.put(3, 3); pass();
  assert.deepEqual(everywhere(screens, MUG), [3, 3]);
});

test('든 시간이 2초 넘게 다르면 오래 든 쪽이다(끊겼다 다시 이어져 한 번 더 알렸다). 같은 사람이 한 번 더 알린 것은 아무것도 바꾸지 않는다', () => {
  const { screens, pass, clock } = room('ann', 'bob'), [ann, bob] = screens;
  bob.things.grab(MUG); clock.now += 5000;
  ann.things.grab(MUG);   // ann 은 bob 이 든 것을 못 들었다
  ann.sent.length = 0;
  ann.things.hear('bob', { v: 1, k: 'o', of: MUG, a: 'up', t: bob.things.heldFor() });
  bob.things.hear('ann', { v: 1, k: 'o', of: MUG, a: 'up', t: 0 });
  bob.sent.length = 0; pass();
  assert.equal(everywhere(screens, MUG), 'bob');
  assert.deepEqual([ann.notes, bob.notes], [['lost bob'], []]);
  const { rev } = ann.things;
  ann.things.hear('bob', { v: 1, k: 'o', of: MUG, a: 'up', t: 6 });
  assert.equal(ann.things.rev, rev);
});

test('남이 들고 있는 것을 놓았다 · 던졌다는 남의 소식은 버린다. 제자리는 든 사람과 주인만 시킨다', () => {
  const { screens, pass } = room('ann', 'bob', 'cat'), [ann, bob, cat] = screens;
  bob.things.grab(MUG); pass();
  cat.things.hear('ann', { v: 1, k: 'o', of: MUG, a: 'put', x: 1, z: 1 });
  cat.things.hear('zed', { v: 1, k: 'o', of: MUG, a: 'home' });
  cat.things.hear('ann', { v: 1, k: 'o', of: MUG, a: 'toss', x: 1, z: 1, i: [1, 0], near: [], e: [4, 1] });
  assert.equal(where(cat, MUG), 'bob');
  cat.things.call(MUG);
  assert.equal(where(cat, MUG), 'bob', '주인이 아니면 부를 수 없다');
  ann.things.call(MUG); pass();
  assert.equal(everywhere(screens, MUG), 'desk');
  assert.deepEqual([bob.notes, cat.notes], [['called ann'], []]);
  ann.things.call(MUG);
  assert.deepEqual(ann.sent, [], '나가 있지 않으면 부를 것이 없다');
});

test('든 사람이 나가면 집기 전 자리로 돌아간다: 책상에서 집었으면 책상, 바닥에서 집었으면 그 바닥. 떠난 사람은 아무것도 적지 않는다', () => {
  const { screens, pass, saves } = room('ann', 'bob', 'cat'), [ann, bob, cat] = screens, stay = [ann, cat];
  bob.things.grab(MUG); pass();
  for (const one of stay) one.things.here(new Set(['ann', 'cat'].filter((u) => u !== one.u)));
  assert.equal(everywhere(stay, MUG), 'desk');
  ann.things.grab(MUG); ann.things.put(4, 4); pass();
  bob.things.grab(MUG); pass();
  assert.equal(where(ann, MUG), 'bob');
  for (const one of stay) one.things.here(new Set());
  assert.deepEqual(everywhere(stay, MUG), [4, 4]);
  assert.equal(saves.length, 1);
  // I am not in the list of the others: what I hold stays in my hand
  ann.things.grab(POT); ann.things.here(new Set());
  assert.equal(where(ann, POT), 'ann');
  // the put of the first was never heard, and now a second one: one person holds one thing
  cat.things.hear('bob', { v: 1, k: 'o', of: MUG, a: 'up', t: 0 });
  cat.things.hear('bob', { v: 1, k: 'o', of: POT, a: 'up', t: 0 });
  assert.deepEqual([where(cat, MUG), where(cat, POT)], [[4, 4], 'bob']);
});

test('던지는 도중 배치가 바뀌었거나 화면마다 배치가 달라도, 던진 사람이 알려 준 한 자리에 멈춘다', () => {
  const { screens, pass, wait, clock } = room('ann', 'bob', 'cat'), [ann, bob, cat] = screens;
  bob.grid = office;   // 아직 옛 배치를 보는 화면
  ann.things.grab(MUG); ann.things.toss(5, 10, [1, 0], []);
  const [{ e }] = ann.sent.filter((one) => one.k === 'o' && one.a === 'toss') as Array<Extract<OfficeLiveDeed, { a: 'toss' }>>;
  pass(); wait(400);
  cat.grid = office;   // 나는 사이에 배치가 바뀌었다
  let last = screens.map((one) => one.things.list(() => null)[0]);
  for (let t = 0; t < 2600; t += 10) {
    clock.now += 10;
    const at = screens.map((one) => { one.things.step(); return one.things.list(() => null)[0]; });
    for (const [i, one] of at.entries()) assert.ok(Math.hypot(one.x - last[i].x, one.z - last[i].z) < 1.2, '끝에 맞출 때도 크게 건너뛰지 않는다');
    last = at;
  }
  assert.deepEqual(everywhere(screens, MUG), e);
});

test('주인이 그 소품을 지우거나 옮기면 나가 있던 것은 조용히 사라진다. 들고 있던 사람의 손에서도 사라지고 남의 화면에 든 채로 남지 않는다', () => {
  const { screens, pass, wait, saves } = room('ann', 'bob', 'cat'), [ann, bob, cat] = screens;
  bob.things.grab(MUG); pass();
  for (const one of screens) one.known.delete(officeThingId(MUG));
  wait(40); pass();
  for (const one of screens) { assert.deepEqual(one.things.list(() => ({ x: 0, y: 0, z: 0 })), []); assert.equal(one.things.mine(), null); assert.equal(one.things.holder(MUG), null); assert.deepEqual(one.notes, []); }
  assert.deepEqual(saves, []);
  assert.equal(bob.things.grab(MUG), false, '없는 물건은 못 집는다');
  // on the floor: not drawn and not offered, and the desk it was made again on has it back with the next list
  wait(OFFICE_THINGS.trust, 1000);
  cat.things.take([[...MUG, 5, 5]]);
  assert.deepEqual([cat.things.list(() => null), cat.things.floor()], [[], []]);
  cat.known.add(officeThingId(MUG));
  assert.deepEqual(cat.things.floor().map(({ at }) => at), [{ x: 5, z: 5 }], '책상의 소식이 목록보다 늦게 와도 보인다');
  assert.ok(ann.things.size <= 1);
});

test('난간 앞을 피한 자리: 던진 · 놓은 사람이 다듬은 자리를 모두가 따르고, 화면에서는 건너뛰지 않고 미끄러져 간다', () => {
  const { screens, pass, clock, saves } = room('ann', 'bob'), [ann, bob] = screens;
  (ann.things as unknown as { options: { lay(at: { x: number; z: number }): { x: number; z: number } } }).options.lay = ({ x, z }) => ({ x, z: Math.min(z, 16.2) });
  ann.things.grab(MUG); ann.things.toss(5, 18, [0, 1], []); pass();
  let last = screens.map((one) => one.things.list(() => null)[0]);
  for (let t = 0; t < 2600; t += 10) {
    clock.now += 10;
    const at = screens.map((one) => { one.things.step(); return one.things.list(() => null)[0]; });
    assert.deepEqual(at[0], at[1]);
    assert.ok(Math.abs(at[0].z - last[0].z) < 0.1, `${last[0].z} → ${at[0].z}`);
    last = at;
  }
  assert.deepEqual([everywhere(screens, MUG), saves.at(-1)], [[5, 16.2], ['ann', 'mug', { x: 5, z: 16.2 }]]);
  ann.things.grab(MUG); ann.things.put(6, 19.5); pass();
  assert.deepEqual([everywhere(screens, MUG), where(bob, MUG)], [[6, 16.2], [6, 16.2]]);
});

test('든 채로 떠날 때 알리는 것: 남들의 화면에서 집기 전 자리로 간다. 든 것이 없으면 알릴 것도 없고, 서버에는 적지 않는다', () => {
  const { screens, pass, saves } = room('ann', 'bob', 'cat'), [ann, bob, cat] = screens, stay = [ann, cat];
  const leave = () => { const last = bob.things.parting(); for (const one of stay) if (last) one.things.hear('bob', parseOfficeDeed(JSON.parse(JSON.stringify(last))) as Extract<OfficeLiveDeed, { k: 'o' }>); return last; };
  assert.equal(leave(), null);
  bob.things.grab(MUG); pass(); leave();
  assert.equal(everywhere(stay, MUG), 'desk');
  bob.things.put(0, 0); pass(); ann.things.grab(MUG); ann.things.put(4, 4); pass(); bob.things.grab(MUG); pass();
  const before = saves.length;
  assert.deepEqual(leave(), { v: 1, k: 'o', of: MUG, a: 'put', x: 4, z: 4 });
  assert.deepEqual([everywhere(stay, MUG), saves.length], [[4, 4], before]);
});

test('맞추기의 목록: 내가 든 것과 10초 안에 바뀐 것은 그대로, 나머지는 목록대로. 남이 든 것은 놓은 소식을 놓쳤을 때만 따른다', () => {
  const { screens, pass, clock, rows } = room('ann', 'bob', 'cat'), [ann, bob, cat] = screens;
  // 늦게 들어온 사람은 목록으로 바닥의 것을 안다
  ann.things.grab(MUG); ann.things.put(5, 5);
  bob.things.take(rows());
  assert.deepEqual(where(bob, MUG), [5, 5]);
  assert.deepEqual(bob.sent, [], '목록으로 안 것은 알리지도 적지도 않는다');
  pass();
  // 방금 제자리에 둔 것: 아직 그 줄이 든 목록이 와도 다시 바닥에 나타나지 않는다
  const old = rows();
  cat.things.grab(MUG); pass(); cat.things.home(); pass();
  for (const one of screens) one.things.take(old);
  assert.equal(everywhere(screens, MUG), 'desk');
  clock.now += OFFICE_THINGS.trust + 1;
  for (const one of screens) one.things.take(old);
  assert.deepEqual(everywhere(screens, MUG), [5, 5], '10초가 지나면 서버의 말이 맞다');
  for (const one of screens) one.things.take([]);
  assert.equal(everywhere(screens, MUG), 'desk');
  // 남이 든 것: 목록이 집기 전과 같으면 든 채로, 다르면(놓은 소식을 놓쳤다) 목록의 자리로
  bob.things.grab(POT); pass(); clock.now += 20_000;
  for (const one of screens) one.things.take([]);
  assert.equal(everywhere(screens, POT), 'bob');
  bob.things.put(2, 2); bob.sent.length = 0;
  for (const one of screens) one.things.take(rows());
  assert.deepEqual(everywhere(screens, POT), [2, 2]);
  // 내가 든 것은 목록이 무어라 해도 내 손에 있다
  ann.things.grab(POT); clock.now += 20_000; ann.things.take([[...POT, 9, 9]]);
  assert.equal(where(ann, POT), 'ann');
});

test('자정을 넘기면 바닥의 것과 나는 것은 제자리, 든 것은 손에 있다가 놓치면 책상으로 돌아간다', () => {
  const { screens, pass, wait, saves } = room('ann', 'bob'), [ann, bob] = screens;
  ann.things.grab(MUG); ann.things.put(5, 5); pass();
  bob.things.grab(POT); bob.things.put(6, 6); pass();
  bob.things.grab(POT); pass();
  const before = saves.length;
  for (const one of screens) one.things.newDay();
  assert.deepEqual([everywhere(screens, MUG), everywhere(screens, POT)], ['desk', 'bob']);
  // 새날의 목록에는 어제의 줄이 없다: 든 것은 그대로다
  wait(OFFICE_THINGS.trust + 100, 1000);
  for (const one of screens) one.things.take([]);
  assert.equal(everywhere(screens, POT), 'bob');
  bob.things.home(); pass();
  assert.deepEqual([everywhere(screens, POT), saves.length], ['desk', before], '어제의 줄은 서버가 치운다');
  ann.things.grab(MUG); ann.things.toss(5, 10, [1, 0], []); pass(); wait(100);
  for (const one of screens) one.things.newDay();
  assert.equal(everywhere(screens, MUG), 'desk');
});

test('창이 가려져 있는 사이에 날아간 것은 돌아왔을 때 벌써 바닥에 있고, 지난 부딪힘은 일어나지 않는다', () => {
  const { screens, pass, clock } = room('ann', 'bob'), [ann, bob] = screens;
  ann.things.grab(MUG); ann.things.toss(5, 10, [1, 0], [['bob', 8, 10, 1]]);
  const [, toss] = ann.sent as Array<Extract<OfficeLiveDeed, { a: 'toss' }>>;
  pass();
  clock.now += 30_000;
  const at = [toss.e[0], toss.e[1]];
  assert.deepEqual(where(bob, MUG), at, '그리기 전에 물어도 그 자리다');
  assert.deepEqual(bob.things.step(), { busy: false, changed: true });
  assert.deepEqual([bob.hits, where(bob, MUG)], [[], at]);
  // 나는 것도 집을 수 있다(바닥에 닿을 자리가 집기 전 자리다)
  ann.things.grab(MUG); ann.things.toss(5, 10, [1, 0], []); pass(); clock.now += 100;
  assert.equal(bob.things.grab(MUG), true); pass();
  assert.equal(everywhere(screens, MUG), 'bob');
});

test('고양이가 떨어뜨리기: 때가 되기 전에는 책상 위의 물건이고, 떨어져 그 자리에 멈춘다. 소식도 서버도 쓰지 않는다', () => {
  const { screens, clock, wait, saves } = room('ann', 'bob'), [ann, bob] = screens, end = { x: 6.25, z: 7.5 };
  const look = (age: number) => ({ x: age / 100, y: 0.5, z: 1, roll: Math.PI / 2 });
  for (const one of screens) assert.equal(one.things.fall(MUG, clock.now + 1000, 800, end, look), true);
  assert.equal(ann.things.fall(MUG, clock.now, 800, end, look), false, '같은 것이 두 번 떨어지지 않는다');
  assert.equal(ann.things.fall(['ann', 'gone', 0, 0], clock.now, 800, end, look), false, '모르는 물건은 떨어지지 않는다');
  const { rev } = ann.things;
  wait(980);
  assert.deepEqual([ann.things.isOut(MUG), ann.things.floor(), ann.things.due(), ann.things.rev], [false, [], false, rev]);
  assert.equal(where(ann, MUG), 'desk');
  clock.now += 420;
  assert.equal(ann.things.due(), true);
  assert.deepEqual(ann.things.step(), { busy: true, changed: true });
  assert.deepEqual([ann.things.isOut(MUG), ann.things.floor(), ann.things.rev > rev], [true, [{ of: MUG, at: end }], true]);
  assert.deepEqual(ann.things.list(() => null), [{ of: MUG, ...look(400) }]);
  assert.deepEqual(ann.things.list(() => null, 0, true), [{ of: MUG, ...end, y: 0, roll: 0 }], '움직임을 줄이면 떨어질 자리에 바로 있다');
  wait(600);
  assert.deepEqual(everywhere(screens, MUG), [end.x, end.z]);
  assert.deepEqual(ann.things.step(), { busy: false, changed: false });
  assert.deepEqual([ann.sent, bob.sent, saves], [[], [], []]);
  // 바닥에 있는 다른 것과 똑같이 집고, 놓을 데 없이 떠나면 그 바닥이다.
  assert.equal(bob.things.grab(MUG), true);
  assert.deepEqual(bob.things.parting(), { v: 1, k: 'o', of: MUG, a: 'put', ...end });
});

test('고양이가 떨어뜨리기: 그 전에 집으면 떨어지지 않고, 목록을 받아도 앞질러 바닥에 놓이지 않으며, 모두 제자리로는 든 것을 빼고 돌린다', () => {
  const { screens, clock, pass, wait } = room('ann', 'bob'), [ann, bob] = screens, end = { x: 6.25, z: 7.5 }, look = () => ({ x: 0, y: 0, z: 0, roll: 0 });
  for (const one of screens) { one.things.fall(MUG, clock.now + 40_000, 800, end, look); one.things.fall(POT, clock.now + 500, 800, { x: 2, z: 3 }, look); }
  wait(15_000);
  // 우당탕탕은 서버에 먼저 적힌다: 맞추기의 목록에는 벌써 바닥에 있다.
  for (const one of screens) one.things.take([[...MUG, end.x, end.z], [...POT, 2, 3]]);
  assert.equal(everywhere(screens, MUG), 'desk');
  assert.deepEqual(everywhere(screens, POT), [2, 3]);
  assert.equal(bob.things.grab(MUG), true);
  pass(); wait(30_000);
  assert.equal(everywhere(screens, MUG), 'bob');
  for (const one of screens) one.things.tidy([MUG, POT, ['ann', 'gone', 0, 0]]);
  assert.deepEqual([everywhere(screens, MUG), everywhere(screens, POT)], ['bob', 'desk']);
  assert.equal(bob.things.home(), true);
  pass();
  assert.equal(everywhere(screens, MUG), 'desk');
  // 목록에서 빠졌으면(누가 벌써 치웠다) 기다리던 것도 없던 일이 된다.
  ann.things.fall(MUG, clock.now + 60_000, 800, end, look);
  wait(12_000);
  ann.things.take([]);
  wait(60_000);
  assert.equal(where(ann, MUG), 'desk');
  ann.things.fall(MUG, clock.now + 60_000, 800, end, look);
  ann.things.newDay();
  assert.equal(ann.things.size, 0);
});

test('아무것도 나가 있지 않으면 할 일이 없다', () => {
  const { screens: [ann] } = room('ann');
  ann.things.here(new Set()); ann.things.take([]); ann.things.newDay();
  assert.deepEqual([ann.things.rev, ann.things.size, ann.things.step(), ann.things.list(() => null)], [0, 0, { busy: false, changed: false }, []]);
});

test('든 손은 화면에서 늘 보이는 쪽이다: 앞뒤를 보면 몸의 옆, 옆을 보면 몸보다 카메라 쪽. 화면을 돌려도 같다', () => {
  const at = { x: 10, z: 10 };
  for (const dir of ['D', 'U', 'L', 'R'] as const) {
    const hand = officeThingHand({ ...at, dir });
    assert.ok(Math.abs(hand.x - 10) > 0.3 && hand.y === OFFICE_THINGS.hand.up);
    assert.equal(hand.z > 10, dir !== 'U', dir);
  }
  // 오른쪽으로 90도 돌린 화면: 세계의 왼쪽(-x)이 화면의 어느 쪽인지는 달라도, 몸과의 거리는 같다
  for (const turn of [1, 2, 3] as const) for (const dir of ['D', 'U', 'L', 'R'] as const) {
    const hand = officeThingHand({ ...at, dir }, turn);
    const far = Math.hypot(hand.x - 10, hand.z - 10), { side, back, front } = OFFICE_THINGS.hand;
    assert.ok([side, back].some((one) => Math.abs(far - Math.hypot(one, front)) < 1e-9));
  }
});
