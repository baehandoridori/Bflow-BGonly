/** 미친놈들 아케이드 — 아이템 여덟: 안전화 · 고무장갑 · 청양고추 · 콜라 · 썩은 달걀 · 바나나 껍질 · 약국 봉투 · 소리 없는 방귀. 손에 드는 것과 흩어지는 것도 본다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { CRAZY_ITEMS, pickNote } from '../src/features/office/crazy/crazyItems.ts';
import { seesBalloon } from '../src/features/office/crazy/rules/hide.ts';
import { drawItem } from '../src/features/office/crazy/rules/items.ts';
import { grantCrazy } from '../src/features/office/crazy/rules/step.ts';
import { CRAZY_FIXED, CRAZY_TUNE, itemShare } from '../src/features/office/crazy/rules/tune.ts';
import { CURSE, ITEM } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyBalloon, CrazyEvent, CrazyKit, CrazyMatch } from '../src/features/office/crazy/rules/types.ts';
import { speedOf } from '../src/features/office/crazy/rules/walk.ts';
import { arena, block, blockAt, item, near, put, run, tap } from './helpers/crazyMatch.ts';

const DOWN = 2, LEFT = 3, RIGHT = 4;
const BOX = 1, DRAWER = 2, WALL = 3;

const give = (match: CrazyMatch, seat: number, ...items: number[]): CrazyEvent[] => items.flatMap((one) => grantCrazy(match, seat, one));
const seen = (events: readonly CrazyEvent[], kind: CrazyEvent['t']): CrazyEvent[] => events.filter((e) => e.t === kind);

/** 자리 0 은 (3,5) 에서 오른쪽을 보고, 나머지는 멀리 있다. 저절로 끝나지 않게 셋이다. */
function field(): CrazyMatch {
  const match = arena(3);
  put(match, 0, 3, 5); put(match, 1, 0, 12); put(match, 2, 14, 12);
  match.players[0].face = RIGHT;
  return match;
}

function balloon(match: CrazyMatch, x: number, z: number, more: Partial<CrazyBalloon> = {}): CrazyBalloon {
  const b: CrazyBalloon = { id: match.nextId++, owner: 1, x, z, from: match.tick, at: match.tick + 900, reach: 1, pass: 0, roll: 0, hop: 0, ...more };
  match.balloons.push(b);
  return b;
}

// ── 손에 드는 것 ──────────────────────────────────────────────────────────────

test('손에 드는 것은 응가와 바나나를 합쳐 셋까지이고, 먼저 주운 것부터 쓴다', () => {
  const match = field();
  give(match, 0, ITEM.banana, ITEM.poop, ITEM.banana, ITEM.poop);
  assert.deepEqual(match.players[0].hand, [ITEM.banana, ITEM.poop, ITEM.banana]);
  tap(match, 0, 'toss');
  assert.deepEqual(match.players[0].hand, [ITEM.poop, ITEM.banana]);
  assert.deepEqual(match.peels.map(({ x, z, owner }) => ({ x, z, owner })), [{ x: 3, z: 5, owner: 0 }]);
});

test('응가를 아직 던질 수 없는 동안에는 그 뒤에 든 바나나를 먼저 쓴다', () => {
  const match = field();
  match.tune.poopFrom = 20;
  give(match, 0, ITEM.poop, ITEM.banana);
  tap(match, 0, 'toss');
  assert.deepEqual(match.players[0].hand, [ITEM.poop]);
  assert.equal(match.peels.length, 1);
  tap(match, 0, 'toss');
  assert.deepEqual(match.players[0].hand, [ITEM.poop]);
});

test('지면 몸에 밴 것과 손에 든 것만 흩어진다 — 탈것 · 콜라 · 달걀처럼 그 자리에서 쓴 것은 다시 나오지 않는다', () => {
  const match = field();
  give(match, 0, ITEM.mh, ITEM.cola, ITEM.egg, ITEM.pharmacy, ITEM.hush, ITEM.boot, ITEM.banana);
  assert.deepEqual(match.players[0].taken, [ITEM.boot]);
  Object.assign(match.players[0], { state: 'caught', caughtAt: match.tick - 100, popAt: match.tick + 1, ride: 0 });
  const scatter = seen(run(match, 1), 'scatter')[0];
  assert.ok(scatter?.t === 'scatter');
  assert.deepEqual(scatter.cells.map((cell) => match.items[cell]).sort((a, b) => a - b), [ITEM.boot, ITEM.banana]);
});

test('아이템은 열네 가지가 모두 나오고 청양고추가 가장 드물다. 처음 몫은 더하면 100이라 그대로 %다', () => {
  assert.equal(CRAZY_TUNE.weights.length, 15);
  const weights = CRAZY_TUNE.weights.slice(1), least = Math.min(...weights);
  assert.ok(least > 0);
  assert.deepEqual(weights.flatMap((w, i) => (w === least ? [i + 1] : [])), [ITEM.chili]);
  assert.equal(weights.reduce((sum, w) => sum + w, 0), 100);
  for (const item of CRAZY_ITEMS.keys()) assert.ok(near(itemShare(CRAZY_TUNE.weights, item), CRAZY_TUNE.weights[item] / 100));
});

test('몸에 배는 기본 셋(비커 · 고구마 · 슬리퍼)이 열에 여섯이라 누구나 고르게 크고, 하나로 판을 뒤집는 해적은 명훈카와보다 훨씬 드물다', () => {
  const { weights } = CRAZY_TUNE, basic = [ITEM.beaker, ITEM.potato, ITEM.slipper], rest = [...CRAZY_ITEMS.keys()].filter((item) => !basic.includes(item));
  assert.ok(basic.reduce((sum, item) => sum + weights[item], 0) >= 60);
  assert.ok(Math.min(...basic.map((item) => weights[item])) > 2 * Math.max(...rest.map((item) => weights[item])));
  assert.ok(weights[ITEM.pirate] * 2 <= weights[ITEM.mh]);
});

test('조절판에서 정한 몫대로 나온다: 0 이면 나오지 않고, 하나를 올리면 나머지가 그만큼 줄며, 모두 0 이면 빈손이다', () => {
  const draw = (weights: readonly number[]) => {
    const match = arena(2), count = weights.map(() => 0);
    match.tune.weights = weights;
    for (let i = 0; i < 6000; i++) count[drawItem(match)]++;
    return count.map((n) => n / 6000);
  };
  const mine = CRAZY_TUNE.weights.map((w, item) => (item === ITEM.beaker ? 0 : item === ITEM.banana ? 40 : w)), seen = draw(mine);
  mine.forEach((_, item) => assert.ok(near(seen[item], itemShare(mine, item), 0.02), `${item}: ${seen[item]}`));
  assert.equal(seen[ITEM.beaker], 0);
  assert.ok(itemShare(mine, ITEM.potato) < itemShare(CRAZY_TUNE.weights, ITEM.potato));
  assert.deepEqual([draw(mine.map(() => 0))[ITEM.none], itemShare(mine.map(() => 0), ITEM.potato)], [1, 0]);
});

// ── 안전화 ────────────────────────────────────────────────────────────────────

test('안전화를 신고 풍선에 대고 걸으면 뻥 차고, 풍선은 막힐 때까지 굴러간다', () => {
  const match = field(), b = balloon(match, 4, 5);
  block(match, 12, 5, BOX);
  give(match, 0, ITEM.boot);
  assert.deepEqual(seen(run(match, 2, { 0: { dir: RIGHT } }), 'kick'), [{ t: 'kick', seat: 0, id: b.id, x: 4, z: 5, dir: RIGHT }]);
  run(match, CRAZY_FIXED.kick * 7 + 6);
  assert.deepEqual([b.x, b.z, b.roll], [11, 5, 0]);
});

test('안전화가 없으면 풍선은 그대로 길을 막는다', () => {
  const match = field(), b = balloon(match, 4, 5);
  run(match, 60, { 0: { dir: RIGHT } });
  assert.deepEqual([b.x, match.players[0].x], [4, 3]);
});

test('차인 풍선은 사람 바로 앞에서 멈추고, 너머가 막힌 풍선은 차지지 않는다', () => {
  const match = field(), b = balloon(match, 4, 5);
  put(match, 1, 9, 5);
  give(match, 0, ITEM.boot);
  run(match, 80, { 0: { dir: RIGHT } });
  assert.deepEqual([b.x, b.roll], [8, 0]);

  const stuck = field(), c = balloon(stuck, 4, 5);
  block(stuck, 5, 5, WALL);
  give(stuck, 0, ITEM.boot);
  assert.equal(seen(run(stuck, 40, { 0: { dir: RIGHT } }), 'kick').length, 0);
  assert.equal(c.x, 4);
});

test('굴러가다가도 풍선은 처음 정한 때에 그 자리에서 터진다', () => {
  const match = field(), b = balloon(match, 4, 5, { at: match.tick + 20 });
  give(match, 0, ITEM.boot);
  const boom = seen(run(match, 24, { 0: { dir: RIGHT } }), 'boom')[0];
  assert.ok(boom?.t === 'boom' && boom.x > 4 && boom.x < 8);
  assert.equal(boom.x, b.x);
});

// ── 고무장갑 ──────────────────────────────────────────────────────────────────

test('고무장갑을 끼고 내 풍선 위에서 풍선 키를 한 번 더 누르면 블록을 넘어 네 칸 앞에 떨어진다', () => {
  const match = field();
  block(match, 5, 5, WALL); block(match, 6, 5, BOX);
  give(match, 0, ITEM.glove);
  assert.deepEqual(tap(match, 0, 'drop').map((e) => e.t), ['drop']);
  const [b] = match.balloons, at = b.at;
  assert.deepEqual(seen(tap(match, 0, 'drop'), 'lob'), [{ t: 'lob', seat: 0, id: b.id, fromX: 3, fromZ: 5, x: 7, z: 5 }]);
  assert.equal(match.balloons.length, 0);
  const land = seen(run(match, CRAZY_FIXED.lob), 'land');
  assert.deepEqual(land, [{ t: 'land', seat: 0, id: b.id, x: 7, z: 5 }]);
  assert.deepEqual(match.balloons.map((one) => [one.id, one.x, one.z, one.at]), [[b.id, 7, 5, at]]);
});

test('떨어질 자리가 막혀 있으면 가까운 빈 칸에 떨어지고, 판 밖으로는 나가지 않는다', () => {
  const match = field();
  block(match, 7, 5, WALL);
  give(match, 0, ITEM.glove);
  tap(match, 0, 'drop');
  const lob = seen(tap(match, 0, 'drop'), 'lob')[0];
  assert.ok(lob?.t === 'lob' && lob.z === 5 && (lob.x === 6 || lob.x === 8));

  const edge = field();
  put(edge, 0, 13, 5);
  give(edge, 0, ITEM.glove);
  tap(edge, 0, 'drop');
  const over = seen(tap(edge, 0, 'drop'), 'lob')[0];
  assert.ok(over?.t === 'lob' && over.x === 14 && over.z === 5);
});

test('날아가는 풍선도 내 풍선 수에 들고, 때가 지나면 떨어지면서 터진다', () => {
  const match = field();
  match.players[0].cap = 1;
  match.players[0].glove = true;
  tap(match, 0, 'drop');
  match.balloons[0].at = match.tick + 12;
  tap(match, 0, 'drop');
  assert.equal(match.lobs.length, 1);
  assert.equal(seen(tap(match, 0, 'drop'), 'drop').length, 0);
  const events = run(match, CRAZY_FIXED.lob);
  assert.deepEqual(events.filter((e) => e.t === 'land' || e.t === 'boom').map((e) => e.t), ['land', 'boom']);
  assert.equal(match.lobs.length, 0);
});

test('남의 풍선은 던지지 못하고, 장갑이 없으면 내 것도 못 던진다', () => {
  const match = field();
  give(match, 0, ITEM.glove);
  balloon(match, 3, 5, { owner: 1, pass: 1 });
  assert.equal(seen(tap(match, 0, 'drop'), 'lob').length, 0);

  const bare = field();
  tap(bare, 0, 'drop');
  assert.equal(seen(tap(bare, 0, 'drop'), 'lob').length, 0);
});

// ── 청양고추 · 콜라 · 약국 봉투 ───────────────────────────────────────────────

test('청양고추를 먹으면 방귀 길이가 한 번에 끝까지 늘어난다', () => {
  const match = field();
  give(match, 0, ITEM.chili);
  assert.equal(match.players[0].reach, CRAZY_FIXED.maxReach);
  give(match, 0, ITEM.beaker);
  assert.equal(match.players[0].reach, CRAZY_FIXED.maxReach);
});

test('콜라를 마시면 8초 동안 아주 빨라지고, 끝나면 트림한다. 탈것보다 빠르면 콜라의 속도로 달린다', () => {
  const match = field(), p = match.players[0];
  assert.equal(speedOf(match, p), match.tune.walk);
  give(match, 0, ITEM.cola);
  assert.equal(speedOf(match, p), CRAZY_FIXED.colaSpeed);
  p.ride = 2;
  assert.equal(speedOf(match, p), CRAZY_FIXED.colaSpeed);
  p.ride = 0;
  assert.equal(seen(run(match, CRAZY_FIXED.cola - 1), 'burp').length, 0);
  assert.equal(speedOf(match, p), CRAZY_FIXED.colaSpeed);
  assert.deepEqual(seen(run(match, 1), 'burp'), [{ t: 'burp', seat: 0 }]);
  assert.equal(speedOf(match, p), match.tune.walk);
});

test('약국 봉투는 비어 있는 비상용 칸에만 방향제나 마스크를 넣어 준다', () => {
  const got = new Set<string>();
  for (let seed = 1; seed <= 20; seed++) {
    const match = arena(2, { seed });
    give(match, 0, ITEM.pharmacy);
    got.add(match.players[0].kit);
  }
  assert.deepEqual([...got].sort(), ['mask', 'spray']);
  const match = arena(2, { kits: ['mask', 'none'] });
  give(match, 0, ITEM.pharmacy, ITEM.pharmacy, ITEM.pharmacy);
  assert.equal(match.players[0].kit, 'mask');
});

test('주워도 얻는 것이 없으면(가득 찬 손 · 있는 비상용 · 끝까지 오른 것 · 이미 탄 것) 그렇다고 알리고, 머리 위의 말도 까닭이다', () => {
  const { beaker, chili, slipper, boot, poop, banana, pharmacy, cola, hush, egg, mh, pirate } = ITEM;
  const got = (kit: CrazyKit, ...items: number[]) => { const match = arena(2, { kits: [kit, 'none'] }); return items.flatMap((item) => grantCrazy(match, 0, item)).flatMap((e) => (e.t === 'pick' ? [e.got] : [])); };
  assert.deepEqual([got('sande', pharmacy), got('none', pharmacy, pharmacy)], [[false], [true, false]]);
  assert.deepEqual(got('none', poop, banana, poop, poop, banana), [true, true, true, false, false]);
  assert.deepEqual(got('none', beaker, chili, beaker, chili, boot, boot, slipper), [true, true, false, false, true, false, true]);
  assert.deepEqual(got('none', mh, mh, pirate, mh, pirate), [true, false, true, false, false]);
  assert.deepEqual(got('none', cola, cola, hush, hush, egg, egg), [true, true, true, true, true, true]);
  assert.deepEqual([pickNote(poop, false, 'none'), pickNote(pharmacy, false, 'sande'), pickNote(beaker, false, 'none'), pickNote(mh, false, 'none')].map(({ word }) => word), ['손이 가득!', '이미 있어요', '이미 최대!', '이미 탔어요']);
});

test('머리 위에 뜨는 그림은 방금 먹은 바로 그 아이템이다. 약국 봉투만 그 안에 들어 있던 것을 보인다', () => {
  for (const [item, { art, word }] of CRAZY_ITEMS) {
    assert.equal(pickNote(item, false, 'sande').art, art);
    if (item !== ITEM.pharmacy) assert.deepEqual(pickNote(item, true, 'none'), { art, word });
  }
  assert.deepEqual([pickNote(ITEM.pharmacy, true, 'mask'), pickNote(ITEM.pharmacy, true, 'spray')], [{ art: 'mask', word: '마스크!' }, { art: 'spray', word: '방향제!' }]);
});

// ── 썩은 달걀 ─────────────────────────────────────────────────────────────────

/** 자리 0 이 그 골탕에 막 걸린 판. */
function cursed(kind: 1 | 2 | 3): CrazyMatch {
  const match = field();
  Object.assign(match.players[0], { curse: kind, curseFrom: match.tick, curseUntil: match.tick + CRAZY_FIXED.curse });
  return match;
}

test('썩은 달걀은 셋 가운데 하나에 걸리게 하고, 7초 뒤에 풀린다', () => {
  const kinds = new Set<number>();
  for (let seed = 1; seed <= 30; seed++) {
    const match = arena(2, { seed }), events = give(match, 0, ITEM.egg), { curse } = match.players[0];
    assert.deepEqual(seen(events, 'curse'), [{ t: 'curse', seat: 0, kind: curse, by: -1 }]);
    kinds.add(curse);
  }
  assert.deepEqual([...kinds].sort(), [CURSE.turn, CURSE.leak, CURSE.clog]);
  const match = cursed(CURSE.clog);
  run(match, CRAZY_FIXED.curse - 1);
  assert.equal(match.players[0].curse, CURSE.clog);
  run(match, 1);
  assert.equal(match.players[0].curse, CURSE.none);
});

test('방향키가 거꾸로: 오른쪽을 누르면 왼쪽으로 간다', () => {
  const match = cursed(CURSE.turn);
  run(match, 10, { 0: { dir: RIGHT } });
  assert.ok(match.players[0].x < 3);
  assert.equal(match.players[0].face, LEFT);
});

test('풍선이 줄줄: 누르지 않아도 지나가는 칸마다 놓이고, 장갑이 있어도 저절로 던지지는 않는다', () => {
  const match = cursed(CURSE.leak);
  match.players[0].cap = 3; match.players[0].glove = true;
  const events = run(match, 100, { 0: { dir: RIGHT } });
  assert.deepEqual(match.balloons.map((b) => b.x), [3, 4, 5]);
  assert.equal(seen(events, 'lob').length, 0);
});

test('풍선이 안 나옴: 눌러도 놓이지 않는다', () => {
  const match = cursed(CURSE.clog);
  tap(match, 0, 'drop');
  assert.equal(match.balloons.length, 0);
});

test('남과 부딪히면 옮겨 붙어 7초를 새로 세고, 1초 동안은 도로 옮겨 오지 않는다', () => {
  const match = cursed(CURSE.clog);
  run(match, 100);
  put(match, 1, 3.4, 5);
  assert.deepEqual(seen(run(match, 1), 'curse'), [{ t: 'curse', seat: 1, kind: CURSE.clog, by: 0 }]);
  assert.deepEqual([match.players[0].curse, match.players[1].curse], [CURSE.none, CURSE.clog]);
  assert.equal(match.players[1].curseUntil, match.tick + CRAZY_FIXED.curse);
  assert.equal(seen(run(match, CRAZY_FIXED.curseHold - 1), 'curse').length, 0);
  assert.deepEqual(seen(run(match, 1), 'curse'), [{ t: 'curse', seat: 0, kind: CURSE.clog, by: 1 }]);
});

test('갇힌 사람에게는 옮겨 붙지 않는다', () => {
  const match = cursed(CURSE.turn);
  put(match, 1, 3.4, 5);
  Object.assign(match.players[1], { state: 'caught', caughtAt: match.tick, popAt: match.tick + 300 });
  assert.equal(seen(run(match, 10), 'curse').length, 0);
});

// ── 바나나 껍질 ───────────────────────────────────────────────────────────────

/** 자리 0 이 (3,5) 에 껍질을 놓고 왼쪽으로 비켜난 판. */
function peeled(): CrazyMatch {
  const match = field();
  give(match, 0, ITEM.banana);
  assert.deepEqual(seen(tap(match, 0, 'toss'), 'peel'), [{ t: 'peel', seat: 0, x: 3, z: 5 }]);
  run(match, 40, { 0: { dir: LEFT } });
  assert.equal(match.players[0].slide, 0);
  assert.ok(match.players[0].x < 2);
  run(match, 1);
  return match;
}

test('껍질을 밟은 사람은 가던 쪽으로 막힐 때까지 미끄러지고, 그동안 말을 듣지 않는다', () => {
  const match = peeled();
  put(match, 1, 3, 3); block(match, 3, 10, BOX);
  const slip = seen(run(match, 32, { 1: { dir: DOWN } }), 'slip');
  assert.deepEqual(slip, [{ t: 'slip', seat: 1, x: 3, z: 5, dir: DOWN }]);
  assert.equal(match.peels.length, 0);
  const before = match.players[1].z;
  run(match, 6, { 1: { dir: RIGHT } });
  assert.ok(near(match.players[1].x, 3) && match.players[1].z > before + 0.8);
  run(match, 40);
  assert.deepEqual([match.players[1].z, match.players[1].slide], [9, 0]);
});

test('놓은 사람도 벗어났다가 다시 밟으면 미끄러진다', () => {
  const match = peeled();
  const slip = seen(run(match, 40, { 0: { dir: RIGHT } }), 'slip');
  assert.deepEqual(slip, [{ t: 'slip', seat: 0, x: 3, z: 5, dir: RIGHT }]);
});

test('방귀 쪽으로 미끄러지면 갇히고 거기서 멈춘다', () => {
  const match = peeled();
  put(match, 1, 3, 3);
  match.jets.push({ id: match.nextId++, owner: 2, x: 3, z: 8, arms: [0, 0, 0, 0], from: match.tick, until: match.tick + 300 });
  run(match, 70, { 1: { dir: DOWN } });
  assert.deepEqual([match.players[1].state, match.players[1].slide], ['caught', 0]);
  assert.ok(match.players[1].z < 8.6);
});

test('껍질은 줄기에 타고, 블록이나 응가가 덮으면 사라지고, 한 칸에 둘은 못 놓는다', () => {
  const burnt = peeled();
  balloon(burnt, 4, 5, { at: burnt.tick + 1 });
  run(burnt, 1);
  assert.equal(burnt.peels.length, 0);

  const pushed = peeled();
  put(pushed, 1, 5, 5); block(pushed, 4, 5, DRAWER);
  run(pushed, 30, { 1: { dir: LEFT } });
  assert.equal(blockAt(pushed, 3, 5), DRAWER);
  assert.equal(pushed.peels.length, 0);

  const buried = peeled();
  buried.tosses.push({ id: buried.nextId++, owner: 2, fromX: 9, fromZ: 5, x: 3, z: 5, from: buried.tick, at: buried.tick + 1 });
  run(buried, 1);
  assert.equal(buried.peels.length, 0);

  const twice = field();
  give(twice, 0, ITEM.banana, ITEM.banana);
  tap(twice, 0, 'toss'); tap(twice, 0, 'toss');
  assert.deepEqual([twice.peels.length, twice.players[0].hand.length], [1, 1]);
});

// ── 소리 없는 방귀 ────────────────────────────────────────────────────────────

test('소리 없는 방귀를 먹으면 다음 풍선 셋이 적에게 보이지 않고, 바로 곁에서만 보인다', () => {
  const match = arena(4, { mode: 'team', teams: [0, 1, 0, 1] });
  put(match, 0, 3, 5); put(match, 1, 10, 5); put(match, 2, 14, 12); put(match, 3, 4, 6);
  give(match, 0, ITEM.hush);
  match.players[0].cap = 4;
  for (let i = 0; i < 4; i++) { tap(match, 0, 'drop'); put(match, 0, 3, 6 + i); run(match, 1); }
  assert.deepEqual(match.balloons.map((b) => b.hush === true), [true, true, true, false]);
  const [b] = match.balloons, last = match.balloons[3];
  assert.deepEqual([0, 1, 2, 3].map((seat) => seesBalloon(match, seat, b)), [true, false, true, true]);
  assert.equal(seesBalloon(match, 1, last), true);
});

test('아이템을 밟으면 줍고, 주운 자리에서 바로 먹는다', () => {
  const match = field();
  item(match, 4, 5, ITEM.chili);
  const picks = seen(run(match, 30, { 0: { dir: RIGHT } }), 'pick');
  assert.deepEqual(picks, [{ t: 'pick', seat: 0, x: 4, z: 5, item: ITEM.chili, got: true }]);
  assert.equal(match.players[0].reach, CRAZY_FIXED.maxReach);
});
