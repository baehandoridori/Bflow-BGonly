// 방의 무대와 화면의 공기: 판 위의 자리 ↔ 화면의 자리, 바라볼 쪽, 놓은 자리, 블록이 내려앉는 때, 공기가 차는 정도.
import assert from 'node:assert/strict';
import test from 'node:test';

import { crazyPressure, dropSeat, eachBeat, headSpot, lookToward, loungeJet, settle, underPointer } from '../src/features/office/crazy/crazyStage.ts';
import { boardLayout } from '../src/features/office/crazy/render/CrazyBoard.ts';
import { lastRing, ringTick, startClosing } from '../src/features/office/crazy/rules/gas.ts';
import { CRAZY_MAPS } from '../src/features/office/crazy/rules/maps.ts';
import { CRAZY_TUNE } from '../src/features/office/crazy/rules/tune.ts';
import { BLOCK, airy, cellOf } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyMapId } from '../src/features/office/crazy/rules/types.ts';
import { createCrazyMatch } from '../src/features/office/crazy/rules/create.ts';
import { arena, block } from './helpers/crazyMatch.ts';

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

test('방은 장마다 흐른다: 화면이 몇 Hz 든 온 틱을 빠짐없이 한 번씩 지난다', () => {
  for (const hz of [24, 60, 75, 144, 240]) {
    const seen: number[] = [];
    let now = 60.4;
    for (let i = 0; i < 400; i++) {
      const from = now; now += (60 / hz) * (1 + 0.3 * Math.sin(i * 1.7));
      let last = 0;
      eachBeat(from, now, (tick, k) => { seen.push(tick); assert.ok(k > last && k <= 1, `${hz}Hz ${k}`); close(from + (now - from) * k, tick, 1e-6); last = k; });
    }
    assert.deepEqual(seen, Array.from({ length: Math.floor(now) - 60 }, (_, i) => 61 + i), `${hz}Hz`);
  }
});

test('방에서 뀐 줄기는 판의 줄기와 같은 셈으로 한 칸만 뻗는다. 블록 위나 판 밖에서는 줄기가 되지 않는다', () => {
  for (const map of Object.keys(CRAZY_MAPS) as CrazyMapId[]) {
    const { spawns } = CRAZY_MAPS[map], match = createCrazyMatch({ seed: 1, mode: 'solo', map, tune: CRAZY_TUNE, players: spawns.map((_, spot) => ({ team: 0, kit: 'none', spot })) });
    const ids = new Set<number>();
    match.tick = 100.6;
    for (const [seat, [x, z]] of spawns.entries()) {
      const jet = loungeJet(match, seat, x + 0.3, z + 0.2)!;
      ids.add(jet.id);
      assert.deepEqual([jet.owner, jet.x, jet.z, jet.from, jet.until], [seat, x, z, 101, 131], map); // 온 틱에서 시작해야 무늬가 제 차례대로 나온다
      assert.ok(jet.arms.some((n) => n === 1), `${map} ${seat}: 어느 쪽으로도 안 뻗는다`);
      [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(([dx, dz], i) => assert.ok(jet.arms[i] === 0 || (jet.arms[i] === 1 && airy(match.blocks[cellOf(x + dx, z + dz)]))));
    }
    assert.ok(ids.size === spawns.length && !ids.has(match.nextId), map); // 번호가 겹치면 이미 터진 줄기로 알고 무늬가 빠진다
  }
  const match = arena(1);
  block(match, 4, 4, BLOCK.box);
  assert.deepEqual([loungeJet(match, 0, 4.2, 3.9), loungeJet(match, 0, -1, 5), loungeJet(match, 0, 5, 13), loungeJet(match, 0, 60, 60)], [null, null, null, null]);
  assert.deepEqual(loungeJet(match, 0, 4, 5)!.arms, [0, 1, 1, 1]);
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
