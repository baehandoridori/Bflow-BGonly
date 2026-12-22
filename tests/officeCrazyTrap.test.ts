/** 미친놈들 아케이드 — 규칙(설계 §5.3 · §5.7 · §5.8 · §5.1): 갇힘 · 구출 · 터뜨리기 · 탈것 · 비상용 · 이기고 비기기. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { CRAZY_FIXED, CRAZY_TUNE } from '../src/features/office/crazy/rules/tune.ts';
import { GAS } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyMatch } from '../src/features/office/crazy/rules/types.ts';
import { speedOf } from '../src/features/office/crazy/rules/walk.ts';
import { arena, item, near, put, run, tap } from './helpers/crazyMatch.ts';

const RIGHT = 4;

/** 그 칸에 줄기 하나를 바로 만든다(판정만 보는 시험용). */
function jet(match: CrazyMatch, owner: number, x: number, z: number, ticks = 30): void {
  match.jets.push({ id: match.nextId++, owner, x, z, arms: [0, 0, 0, 0], from: match.tick, until: match.tick + ticks });
}

/** 자리 0 을 (5,5) 에 두고 가둔 판. 나머지는 멀리 있다. */
function trapped(match: CrazyMatch, by = 1): CrazyMatch {
  put(match, 0, 5, 5);
  match.players.slice(1).forEach((p, i) => put(match, p.seat, 1 + i * 3, 11));
  jet(match, by, 5, 5, 2);
  run(match, 1);
  assert.equal(match.players[0].state, 'caught');
  return match;
}
const team = (): CrazyMatch => arena(4, { mode: 'team', teams: [0, 0, 1, 1] });

test('방귀에 닿으면 갇히고 5초가 지나면 터져 진다', () => {
  const match = arena(3);
  put(match, 0, 5, 5); put(match, 1, 1, 11); put(match, 2, 9, 11);
  jet(match, 1, 5, 5);
  assert.deepEqual(run(match, 1).filter((e) => e.t === 'caught'), [{ t: 'caught', seat: 0, by: 1, gas: GAS.jet }]);
  assert.equal(match.players[0].popAt - match.players[0].caughtAt, 300);
  run(match, 299);
  assert.equal(match.players[0].state, 'caught');
  assert.deepEqual(run(match, 1).filter((e) => e.t === 'popped'), [{ t: 'popped', seat: 0, by: -1 }]);
  assert.equal(match.players[0].state, 'out');
});

test('몸의 가운데로 재고 칸 가장자리는 봐준다', () => {
  for (const [x, state] of [[5.6, 'on'], [5.64, 'caught']] as const) {
    const match = arena(3);
    put(match, 0, x, 5); put(match, 1, 1, 11); put(match, 2, 9, 11);
    jet(match, 1, 6, 5);
    run(match, 1);
    assert.equal(match.players[0].state, state, String(x));
  }
});

test('내 방귀에도, 우리 팀 방귀에도 갇힌다. 방귀왕은 적을 가둔 것만, 자폭왕은 내 방귀만 센다', () => {
  const tallies = [0, 1, 2].map((by) => trapped(team(), by).players.map((p) => [p.tally.caught, p.tally.self]));
  assert.deepEqual(tallies, [
    [[0, 1], [0, 0], [0, 0], [0, 0]],
    [[0, 0], [0, 0], [0, 0], [0, 0]],
    [[0, 0], [0, 0], [1, 0], [0, 0]],
  ]);
});

test('우리 팀이 닿으면 살아나고, 1.2초 동안은 다시 갇히지 않는다', () => {
  const match = trapped(team());
  run(match, 20);
  put(match, 1, 5.5, 5);
  assert.deepEqual(run(match, 1).filter((e) => e.t === 'saved'), [{ t: 'saved', seat: 0, by: 1 }]);
  assert.equal(match.players[0].state, 'on');
  assert.equal(match.players[1].tally.saved, 1);
  put(match, 1, 1, 11);
  jet(match, 3, 5, 5, 200);
  run(match, 71);
  assert.equal(match.players[0].state, 'on');
  run(match, 1);
  assert.equal(match.players[0].state, 'caught');
});

test('적이 닿으면 바로 터진다', () => {
  const match = trapped(team());
  run(match, 20);
  put(match, 2, 5.5, 5);
  assert.deepEqual(run(match, 1).filter((e) => e.t === 'popped'), [{ t: 'popped', seat: 0, by: 2 }]);
  assert.equal(match.players[0].state, 'out');
});

test('개인전에서는 누가 닿든 적이다', () => {
  const match = trapped(arena(3));
  run(match, 20);
  put(match, 1, 5, 5.5);
  run(match, 1);
  assert.equal(match.players[0].state, 'out');
});

test('우리 팀과 적이 같은 순간에 닿으면 구출이 먼저다', () => {
  const match = trapped(team());
  run(match, 20);
  put(match, 1, 5.5, 5); put(match, 2, 4.5, 5);
  run(match, 1);
  assert.equal(match.players[0].state, 'on');
});

test('갇힌 직후 0.3초는 누가 닿아도 아무 일이 없다', () => {
  const match = trapped(arena(3));
  put(match, 1, 5, 5);
  run(match, 17);
  assert.equal(match.players[0].state, 'caught');
  run(match, 1);
  assert.equal(match.players[0].state, 'out');
});

test('갇힌 사람끼리는 구하지도 터뜨리지도 못한다', () => {
  const match = team();
  put(match, 0, 5, 5); put(match, 1, 5.3, 5); put(match, 2, 5, 5.3); put(match, 3, 12, 11);
  jet(match, 3, 5, 5, 2);
  run(match, 60);
  assert.deepEqual(match.players.map((p) => p.state), ['caught', 'caught', 'caught', 'on']);
});

test('갇힌 동안에는 아주 느리게 움직이고 풍선을 못 놓는다', () => {
  const match = trapped(arena(3));
  run(match, 60, { 0: { dir: RIGHT, drop: true } });
  assert.ok(near(match.players[0].x, 5.5, 0.01), String(match.players[0].x));
  assert.equal(match.balloons.length, 0);
});

test('명훈카와는 방귀를 한 번 대신 맞고 사라지며, 1.5초 동안은 갇히지 않는다', () => {
  const match = arena(3);
  put(match, 0, 5, 5); put(match, 1, 1, 11); put(match, 2, 9, 11);
  item(match, 5, 5, 5);
  run(match, 1);
  assert.equal(match.players[0].ride, 1);
  jet(match, 1, 5, 5, 200);
  assert.deepEqual(run(match, 1).filter((e) => e.t === 'ride-off' || e.t === 'caught'), [{ t: 'ride-off', seat: 0, ride: 1 }]);
  assert.equal(match.players[0].ride, 0);
  run(match, 89);
  assert.equal(match.players[0].state, 'on');
  run(match, 1);
  assert.equal(match.players[0].state, 'caught');
});

test('타는 동안의 속도는 탈것의 속도이고, 내리면 슬리퍼 속도다. 명훈카와는 맨몸보다 조금, 해적은 훨씬 빠르다', () => {
  const { walk, slipper, mh, pirate } = CRAZY_TUNE;
  assert.ok(mh > walk && mh < walk * 1.15 && pirate > walk * 1.6);
  for (const [ride, distance] of [[0, walk + slipper * 3], [1, mh], [2, pirate]] as const) {
    const match = arena(3);
    put(match, 0, 2, 5); put(match, 1, 1, 11); put(match, 2, 9, 11);
    Object.assign(match.players[0], { ride, slippers: 3 });
    run(match, 60, { 0: { dir: RIGHT } });
    assert.ok(near(match.players[0].x - 2, distance, 0.001), `${ride} ${match.players[0].x}`);
  }
});

test('마스크는 처음 닿은 방귀를 저절로 한 번 막고, 탈것이 있으면 탈것이 먼저다', () => {
  const match = arena(3, { kits: ['mask'] });
  put(match, 0, 5, 5); put(match, 1, 1, 11); put(match, 2, 9, 11);
  match.players[0].ride = 2;
  jet(match, 1, 5, 5, 400);
  assert.deepEqual(run(match, 1).map((e) => e.t), ['ride-off']);
  assert.equal(match.players[0].kit, 'mask');
  assert.deepEqual(run(match, 90).map((e) => e.t), ['mask']);
  assert.equal(match.players[0].kit, 'none');
  assert.deepEqual(run(match, 90).map((e) => e.t), ['caught']);
});

test('마스크를 쓰고 걸으면 숨이 차서 조금 느리다. 탈것 · 콜라의 빠르기는 그대로고, 벗겨지면 제 걸음이 돌아온다', () => {
  const match = arena(2, { kits: ['mask', 'spray'] }), [p, q] = match.players;
  p.slippers = q.slippers = 2;
  assert.ok(near(speedOf(match, p), speedOf(match, q) * CRAZY_FIXED.maskSlow) && CRAZY_FIXED.maskSlow < 0.97, String(speedOf(match, p)));
  p.ride = 1;
  assert.equal(speedOf(match, p), match.tune.mh);
  Object.assign(p, { ride: 0, colaUntil: match.tick + 60 });
  assert.equal(speedOf(match, p), CRAZY_FIXED.colaSpeed);
  Object.assign(p, { colaUntil: 0, kit: 'none' });
  assert.equal(speedOf(match, p), speedOf(match, q));
});

test('방향제는 갇혔을 때만 쓰이고, 쓰면 빠져나와 1.2초 동안 갇히지 않는다', () => {
  const match = arena(3, { kits: ['spray'] });
  put(match, 0, 5, 5); put(match, 1, 1, 11); put(match, 2, 9, 11);
  tap(match, 0, 'use');
  assert.equal(match.players[0].kit, 'spray');
  jet(match, 1, 5, 5, 400);
  run(match, 1);
  assert.deepEqual(tap(match, 0, 'use').map((e) => e.t), ['spray']);
  assert.deepEqual([match.players[0].state, match.players[0].kit], ['on', 'none']);
  run(match, 70);
  assert.equal(match.players[0].state, 'on');
  run(match, 1);
  assert.equal(match.players[0].state, 'caught');
});

test('개인전은 한 명, 팀전은 한 팀만 남으면 이기고, 갇힌 사람도 터지기 전까지는 남은 것이다', () => {
  const solo = trapped(arena(2));
  assert.equal(solo.over, null);
  assert.deepEqual(run(solo, 300).filter((e) => e.t === 'over'), [{ t: 'over', winner: 1 }]);
  assert.deepEqual(solo.over, { at: solo.tick, winner: 1 });

  const pair = arena(3, { mode: 'team', teams: [0, 0, 1] });
  put(pair, 0, 5, 5); put(pair, 1, 1, 11); put(pair, 2, 9, 11);
  jet(pair, 2, 5, 5, 2);
  run(pair, 301);
  assert.equal(pair.over, null); // 팀 0 의 한 명이 남아 있다
  put(pair, 2, 1, 5); jet(pair, 1, 1, 5, 2);
  run(pair, 301);
  assert.equal(pair.over?.winner, 0);
});

test('마지막 두 편이 같은 순간에 터지면 더 많이 가둔 쪽이 이기고, 같으면 비긴다', () => {
  for (const [first, second, winner] of [[1, 1, 1], [0, 1, -1], [0, 0, 0]] as const) {
    const match = arena(2);
    put(match, 0, 5, 5); put(match, 1, 9, 9);
    jet(match, first, 5, 5, 2); jet(match, second, 9, 9, 2);
    run(match, 301);
    assert.deepEqual(match.players.map((p) => p.state), ['out', 'out']);
    assert.equal(match.over?.winner, winner);
  }
});

test('끝난 뒤에는 아무도 새로 갇히거나 터지지 않는다', () => {
  const match = trapped(arena(2));
  run(match, 300);
  put(match, 1, 3, 3); jet(match, 0, 3, 3, 60);
  assert.deepEqual(run(match, 60).map((e) => e.t), []);
  assert.equal(match.players[1].state, 'on');
});

test('지면 먹은 아이템이 최대 다섯 개까지 빈 칸에 흩어진다', () => {
  for (const [taken, dropped] of [[[1, 1, 2], 3], [[1, 1, 2, 2, 4, 4, 3, 5], 5], [[], 0]] as const) {
    const match = trapped(arena(3));
    match.players[0].taken = [...taken];
    run(match, 300);
    assert.equal(match.players[0].state, 'out');
    assert.equal(match.items.filter((kind) => kind !== 0).length, dropped);
  }
});

test('판 중간에 조절판을 바꿔도 이미 놓인 풍선과 이미 갇힌 사람의 시각은 그대로다', () => {
  const match = arena(3);
  put(match, 0, 5, 5); put(match, 1, 9, 5); put(match, 2, 9, 11);
  jet(match, 2, 5, 5, 2);
  run(match, 1);
  assert.equal(match.players[0].state, 'caught');
  tap(match, 1, 'drop');
  put(match, 1, 1, 11);
  const { popAt } = match.players[0], { at } = match.balloons[0];
  match.tune = { ...match.tune, fuse: 1, trap: 1 };
  run(match, 90);
  assert.deepEqual([match.players[0].popAt, match.balloons[0].at], [popAt, at]);
  put(match, 1, 3, 3);
  tap(match, 1, 'drop'); // 새로 놓은 것부터 바뀐 값이다
  assert.equal(match.balloons[1].at - match.balloons[1].from, 60);
});
