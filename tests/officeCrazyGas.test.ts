// 방귀 유체: 규칙의 위험한 칸과 그림이 어긋나지 않는지(설계 §9). 그래픽카드 쪽은 앱 엔진에서 눈으로 본다 — 두 계산이 같은 흐름표를 읽는다.
import assert from 'node:assert/strict';
import test from 'node:test';

import { createCrazyBot } from '../src/features/office/crazy/bots/brain.ts';
import { CpuGas } from '../src/features/office/crazy/render/gasCpu.ts';
import { crazyGasField, readGasField } from '../src/features/office/crazy/render/gasShapes.ts';
import { createCrazyMatch } from '../src/features/office/crazy/rules/create.ts';
import { gasNow, startClosing } from '../src/features/office/crazy/rules/gas.ts';
import { stepCrazy } from '../src/features/office/crazy/rules/step.ts';
import { CRAZY_TUNE } from '../src/features/office/crazy/rules/tune.ts';
import { BLOCK, CRAZY_CELLS, GAS, cellOf } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyMatch } from '../src/features/office/crazy/rules/types.ts';
import { arena, block, put, run } from './helpers/crazyMatch.ts';

/** 흐름표의 한 칸을 읽기 좋게. */
const at = (match: CrazyMatch, x: number, z: number) => {
  const field = readGasField(match, crazyGasField()), i = cellOf(x, z) * 4;
  return { kind: field.state[i + 1], age: field.state[i + 2], flow: [field.flow[i], field.flow[i + 1]], along: field.flow[i + 2], reach: field.flow[i + 3] };
};

test('흐름표의 칸은 규칙의 위험한 칸과 꼭 같다 — 줄기 · 응가 · 조여 옴 · 창문 · 거대 명훈카와', () => {
  const field = crazyGasField(), seen = new Set<number>();
  for (let seed = 1; seed <= 4; seed++) {
    const tune = { ...CRAZY_TUNE, poopFrom: 0, poopStew: 0.5, itemChance: 1, closeAt: 15, closeGap: 3 };
    const match = createCrazyMatch({ seed, mode: seed === 4 ? 'boss' : 'solo', map: 'terrace', tune, players: Array.from({ length: 8 }, () => ({ team: 0, kit: 'poop' as const })) });
    const bots = match.players.map((_, seat) => createCrazyBot(seat, { skill: 2, seed: seed * 40 + seat }));
    while (!match.over && match.tick < 1900) {
      stepCrazy(match, bots.map((bot) => bot.think(match)));
      if (match.tick % 7) continue;
      const rule = gasNow(match);
      readGasField(match, field);
      for (let cell = 0; cell < CRAZY_CELLS; cell++) {
        assert.equal(field.state[cell * 4 + 1], rule[cell], `씨앗 ${seed} 틱 ${match.tick} 칸 ${cell}`);
        assert.equal(field.state[cell * 4], match.blocks[cell] === BLOCK.none ? 0 : 1);
        if (rule[cell]) seen.add(rule[cell]);
      }
    }
  }
  assert.deepEqual([...seen].sort(), [GAS.jet, GAS.poop, GAS.close, GAS.puff, GAS.slam].sort());
});

test('줄기는 가운데에서 바깥으로 흐른다', () => {
  const match = arena(2);
  put(match, 0, 0, 12); put(match, 1, 14, 0);
  match.balloons.push({ id: match.nextId++, owner: 0, x: 6, z: 6, from: 0, at: 1, reach: 3, pass: 0 });
  block(match, 6, 4, BLOCK.wall);
  run(match, 7);
  assert.deepEqual(at(match, 8, 6), { kind: GAS.jet, age: Math.fround(0.1), flow: [1, 0], along: 2, reach: 3 });
  assert.deepEqual(at(match, 6, 5).flow, [0, -1]);
  assert.equal(at(match, 6, 5).reach, 1); // 벽에 막힌 쪽은 거기까지
  assert.deepEqual(at(match, 6, 6).flow, [0, 0]);
  assert.equal(at(match, 6, 4).kind, GAS.none);
});

/** 판을 한 틱씩 돌리며 유체도 같이 흘린다. */
const flow = (match: CrazyMatch, gas: CpuGas, ticks: number) => { for (let i = 0; i < ticks; i++) { run(match, 1); gas.step(1 / 60, match); } };

test('거대 명훈카와가 떨어진 둘레의 방귀는 몸에서 바깥으로 흐르고, 몸 속에는 없다', () => {
  const match = arena(1, { mode: 'boss' }), boss = match.boss!, gas = new CpuGas();
  put(match, 0, 0, 12);
  match.tune.poopFrom = 99; // 아직 아무도 노리지 않아 제자리에서 뛴다
  Object.assign(boss, { until: 1, hops: 1 });
  flow(match, gas, 1);
  flow(match, gas, boss.until - match.tick + 12);
  assert.deepEqual([at(match, 9, 6).kind, at(match, 9, 6).flow], [GAS.slam, [2, 0]]);
  assert.deepEqual(at(match, 5, 4).flow, [-2, -2]);
  for (const [x, z] of [[9, 6], [5, 4], [7, 8]]) assert.ok(gas.density(cellOf(x, z)) > 0.35, `${x},${z}: ${gas.density(cellOf(x, z))}`);
  assert.equal(gas.density(cellOf(7, 6)), 0);
});

test('위험한 동안은 칸이 차 있고, 위험이 끝나면 금세 옅어지고, 블록 속에는 없다', () => {
  const match = arena(2), gas = new CpuGas();
  put(match, 0, 0, 12); put(match, 1, 14, 0);
  block(match, 9, 7, BLOCK.wall);
  match.balloons.push({ id: match.nextId++, owner: 0, x: 7, z: 6, from: 0, at: 1, reach: 4, pass: 0 });
  flow(match, gas, 13); // 터지고 0.2초
  const hot = [...gasNow(match)].flatMap((kind, cell) => (kind ? [cell] : []));
  assert.equal(hot.length, 17);
  for (const cell of hot) assert.ok(gas.density(cell) > 0.3, `${cell}: ${gas.density(cell)}`);
  assert.equal(gas.density(cellOf(9, 7)), 0);
  assert.ok(gas.density(cellOf(3, 2)) < 0.02);
  flow(match, gas, 18);
  assert.equal(match.jets.length, 0);
  flow(match, gas, 36); // 끝나고 0.6초
  for (const cell of hot) assert.ok(gas.density(cell) < 0.12, `${cell}: ${gas.density(cell)}`);
});

test('응가 가스와 조여 온 방귀는 끝날 때까지 짙다', () => {
  const match = arena(2), gas = new CpuGas();
  put(match, 0, 7, 6); put(match, 1, 7, 7);
  match.players[1].team = 1;
  match.poops.push({ id: match.nextId++, owner: 0, x: 11, z: 9, from: 1, stink: 10, spread: 72, until: 200, cracked: false, pass: 0 });
  match.blocks[cellOf(11, 9)] = BLOCK.poop;
  startClosing(match);
  flow(match, gas, 170);
  const rule = gasNow(match);
  assert.equal(rule[cellOf(12, 9)], GAS.poop); assert.equal(rule[cellOf(0, 5)], GAS.close);
  for (const [x, z] of [[12, 9], [10, 8], [13, 11], [0, 5], [14, 0], [6, 12]]) assert.ok(gas.density(cellOf(x, z)) > 0.35, `${x},${z}: ${gas.density(cellOf(x, z))}`);
  gas.reset();
  assert.equal(gas.density(cellOf(0, 5)), 0);
});
