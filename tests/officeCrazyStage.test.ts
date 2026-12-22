// 방의 무대와 화면의 공기: 판 위의 자리 ↔ 화면의 자리, 바라볼 쪽, 놓은 자리, 블록이 내려앉는 때, 공기가 차는 정도.
import assert from 'node:assert/strict';
import test from 'node:test';

import { crazyPressure, dropSeat, headSpot, lookToward, settle, underPointer } from '../src/features/office/crazy/crazyStage.ts';
import { boardLayout } from '../src/features/office/crazy/render/CrazyBoard.ts';
import { lastRing, ringTick, startClosing } from '../src/features/office/crazy/rules/gas.ts';
import { CRAZY_MAPS } from '../src/features/office/crazy/rules/maps.ts';
import { arena } from './helpers/crazyMatch.ts';

const close = (a: number, b: number, slack = 1e-6) => assert.ok(Math.abs(a - b) <= slack, `${a} ≈ ${b}`);

test('칸과 화면의 자리는 서로 거꾸로다: 발밑을 짚으면 그 칸이 나온다', () => {
  for (const angle of ['a', 'b'] as const) {
    const layout = boardLayout(angle, CRAZY_MAPS.town);
    for (const [x, z] of [[0, 0], [18, 14], [9, 7]]) {
      const { left, foot } = headSpot(layout, x, z), back = underPointer(layout, left, foot);
      close(back.x, x); assert.ok(Math.abs(back.z - z) < 0.5, `${back.z} ${z}`);
      assert.ok(left > 0 && left < 1 && foot > 0 && foot < 1);
    }
  }
});

test('사람은 마우스 쪽을 바라보고, 바로 곁이거나 마우스가 없으면 앞을 본다', () => {
  assert.equal(lookToward(0, 0), 2);
  assert.equal(lookToward(0.3, 0.2), 2);
  assert.equal(lookToward(5, 1), 4);
  assert.equal(lookToward(-5, 1), 3);
  assert.equal(lookToward(1, -5), 1);
  assert.equal(lookToward(1, 5), 2);
});

test('놓은 자리에서 가까운 시작 자리로 간다. 판 밖이면 내보내고, 어느 자리와도 멀면 제자리다', () => {
  const [x, z] = CRAZY_MAPS.office.spawns[2];
  assert.equal(dropSeat('office', x - 0.8, z + 0.6), 2);
  assert.equal(dropSeat('office', 4, 4), null);
  assert.equal(dropSeat('office', -2.4, 5), 'out');
  assert.equal(dropSeat('office', 7, 16), 'out');
});

test('블록은 가운데에서 바깥으로 차례차례 내려앉는다', () => {
  const size = { w: 15, h: 13 }, at = (ms: number, x: number, z: number) => settle(size, ms, x, z);
  assert.equal(at(0, 7, 6), 1);
  assert.ok(at(150, 7, 6) < at(150, 0, 0));
  for (const [x, z] of [[7, 6], [0, 0], [14, 12]]) {
    let last = 1;
    for (let ms = 0; ms <= 900; ms += 30) { const now = at(ms, x, z); assert.ok(now <= last && now >= 0); last = now; }
    assert.equal(last, 0);
  }
});

test('공기는 조여 올 때가 가까울수록 차오르고, 끝까지 차면 가장 짙다', () => {
  const match = arena(4), at = (tick: number) => { match.tick = tick; return crazyPressure(match); };
  const first = ringTick(match, 0), last = ringTick(match, lastRing(match));
  let before = at(0);
  assert.ok(before > 0 && before < 0.2);
  assert.equal(at(first - 60 * 60), before); // 1분 앞까지는 그대로다
  for (let tick = 0; tick <= last + 120; tick += 60) { const now = at(tick); assert.ok(now >= before, `${tick}`); before = now; }
  assert.ok(at(first) > at(0) + 0.1);
  assert.ok(before >= 0.8 && before <= 1);
  match.tick = 60; startClosing(match);
  assert.ok(crazyPressure(match) > 0.3); // 조절판의 '지금부터 조여 오기' 도 따른다
});

test('점수전에서는 끝나는 때가 가까울수록 공기가 짙어진다', () => {
  const match = arena(4, { goal: { kind: 'time', count: 2 } }), at = (tick: number) => { match.tick = tick; return crazyPressure(match); };
  assert.equal(at(60 * 60), at(0));
  assert.ok(at(115 * 60) > at(90 * 60) && at(90 * 60) > at(0));
  assert.ok(at(120 * 60) > 0.4 && at(120 * 60) < 0.7);
});

test('판이 끝나면 공기는 끝난 때의 짙기에 머문다', () => {
  for (const at of [300, 150 * 60 - 60, 170 * 60]) {
    const match = arena(4);
    match.tick = at;
    const before = crazyPressure(match);
    match.over = { at, winner: 0 }; match.tick = at + 500;
    assert.equal(crazyPressure(match), before, String(at));
  }
});
