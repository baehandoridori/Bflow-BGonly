// 방귀 유체: 규칙의 위험한 칸과 그림이 어긋나지 않는지(설계 §9). 그래픽카드 쪽은 앱 엔진에서 눈으로 본다 — 두 계산이 같은 흐름표를 읽는다.
import assert from 'node:assert/strict';
import test from 'node:test';

import { airDot } from '../src/features/office/crazy/render/crazyAir.ts';
import { createCrazyBot } from '../src/features/office/crazy/bots/brain.ts';
import { CpuGas } from '../src/features/office/crazy/render/gasCpu.ts';
import { NapGas } from '../src/features/office/crazy/render/gasNap.ts';
import { CRAZY_HUES } from '../src/features/office/crazy/crazyStyles.ts';
import { CRAZY_SETS } from '../src/features/office/crazy/crazyWear.ts';
import { BANDS, CEL, CHUNK, FIRST_BAND, GAS_LOOK, GAS_TABLE, RAINBOW, WORN_HUE, gasColors, gasHues, gasSwatch, gasTable, styleHue } from '../src/features/office/crazy/render/gasHues.ts';
import { crazyGasField, readGasField } from '../src/features/office/crazy/render/gasShapes.ts';
import { createCrazyMatch } from '../src/features/office/crazy/rules/create.ts';
import { gasNow, startClosing } from '../src/features/office/crazy/rules/gas.ts';
import { stepCrazy } from '../src/features/office/crazy/rules/step.ts';
import { CRAZY_TUNE } from '../src/features/office/crazy/rules/tune.ts';
import { BLOCK, CRAZY_CELLS, GAS, airy, cellOf } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyMatch } from '../src/features/office/crazy/rules/types.ts';
import { arena, block, put, run } from './helpers/crazyMatch.ts';

/** 흐름표의 한 칸을 읽기 좋게. */
const at = (match: CrazyMatch, x: number, z: number) => {
  const field = readGasField(match, crazyGasField()), i = cellOf(x, z) * 4;
  return { kind: field.state[i + 1], age: field.state[i + 2], flow: [field.flow[i], field.flow[i + 1]], along: field.flow[i + 2], reach: field.flow[i + 3] };
};

test('흐름표의 칸은 규칙의 위험한 칸과 꼭 같다 — 줄기 · 응가 · 조여 옴 · 창문 · 거대 명훈카와', () => {
  const field = crazyGasField(), seen = new Set<number>(), wired = new Set<number>();
  for (let seed = 1; seed <= 4; seed++) {
    const tune = { ...CRAZY_TUNE, poopFrom: 0, poopStew: 0.5, itemChance: 1, closeAt: 15, closeGap: 3 };
    const match = createCrazyMatch({ seed, mode: seed === 4 ? 'boss' : 'solo', map: seed % 2 ? 'terrace' : 'drill', tune, players: Array.from({ length: 8 }, () => ({ team: 0, kit: 'poop' as const })) });
    const bots = match.players.map((_, seat) => createCrazyBot(seat, { skill: 2, seed: seed * 40 + seat }));
    while (!match.over && match.tick < 1900) {
      stepCrazy(match, bots.map((bot) => bot.think(match)));
      if (match.tick % 7) continue;
      const rule = gasNow(match);
      readGasField(match, field);
      for (let cell = 0; cell < CRAZY_CELLS; cell++) {
        assert.equal(field.state[cell * 4 + 1], rule[cell], `씨앗 ${seed} 틱 ${match.tick} 칸 ${cell}`);
        assert.equal(field.state[cell * 4], airy(match.blocks[cell]) ? 0 : 1);
        if (rule[cell]) seen.add(rule[cell]);
        if (rule[cell] && match.blocks[cell] === BLOCK.fence) wired.add(rule[cell]);
      }
    }
  }
  assert.deepEqual([...seen].sort(), [GAS.jet, GAS.poop, GAS.close, GAS.puff, GAS.slam].sort());
  assert.deepEqual([...wired].sort(), [GAS.jet, GAS.poop, GAS.close, GAS.puff, GAS.slam].sort()); // 철조망 칸에도 다섯 가지가 모두 찬다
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

test('방의 유체는 줄기가 난 때부터 다 사라질 때까지만 흐르고, 깨어 있는 동안은 판의 유체와 같다', (t) => {
  const match = arena(1), nap = new NapGas(), real = new CpuGas(), here = cellOf(6, 6), { step } = CpuGas.prototype;
  /** 방의 유체가 정말로 계산한 횟수. */
  let steps = 0;
  CpuGas.prototype.step = function (this: CpuGas, ...args) { if (this === nap) steps += 1; step.apply(this, args); };
  t.after(() => { CpuGas.prototype.step = step; });
  const turn = (n: number, both = true) => { for (let i = 0; i < n; i++) { match.tick += 1; match.jets = match.jets.filter(({ until }) => match.tick < until); nap.step(1 / 60, match); if (both) real.step(1 / 60, match); } };
  turn(30, false);
  assert.deepEqual([steps, nap.awake], [0, false]); // 아무도 뀌지 않았으면 아무 계산도 하지 않는다
  match.jets.push({ id: 1, owner: 0, x: 6, z: 6, arms: [1, 1, 1, 1], from: match.tick, until: match.tick + 30 });
  turn(20);
  assert.ok(nap.density(here) > 0.35, `${nap.density(here)}`); assert.equal(nap.density(here), real.density(here));
  turn(40);
  assert.equal(nap.density(here), real.density(here)); assert.ok(nap.awake);
  let left = 1;
  while (nap.awake) { left = real.density(here); turn(1); }
  assert.ok(left < 0.05, `${left}`); // 잠들 때는 이미 눈에 안 보인다
  assert.equal(nap.density(here), 0);
  assert.ok(steps > 60 && steps < 130, `${steps}`);
  const slept = steps;
  turn(60, false);
  assert.equal(steps, slept); // 잠든 뒤에는 다시 아무 계산도 하지 않는다
});

test('방에서 방귀가 남은 채로 맵을 바꾸면 앞 맵의 방귀는 새 맵에 남지 않는다', () => {
  const match = arena(1), nap = new NapGas(), here = cellOf(6, 6);
  match.jets.push({ id: 1, owner: 0, x: 6, z: 6, arms: [1, 1, 1, 1], from: match.tick, until: match.tick + 30 });
  for (let i = 0; i < 20; i++) { match.tick += 1; nap.step(1 / 60, match); }
  assert.ok(nap.density(here) > 0.35);
  nap.step(1 / 60, { ...match, map: 'roof', jets: [] });
  assert.deepEqual([nap.awake, nap.density(here)], [false, 0]);
});

/** 사람 눈에 보이는 밝기(0~1). */
const light = ([r, g, b]: readonly number[]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

test('어느 색 방귀든 밝은 것부터 네 단이고, 단마다의 밝기가 초록 방귀와 비슷하다 — 색 때문에 덜 위험해 보이지 않게', () => {
  // 초록 · 분홍 · 보라 · 불 · 무지개(자리만) · 파랑 팀 · 빨강 팀, 그다음이 치장한 줄기 일곱, 그리고 무지개의 띠 여덟
  assert.deepEqual([WORN_HUE, FIRST_BAND, GAS_TABLE.length], [7, 7 + CRAZY_SETS.length, 7 + CRAZY_SETS.length + BANDS]);
  const green = GAS_TABLE[0].map(light);
  for (const [i, tones] of GAS_TABLE.entries()) {
    if (i >= WORN_HUE && i < FIRST_BAND) continue; // 치장은 밝기 대신 짙기로 또렷하다(아래 시험)
    const steps = tones.map(light);
    assert.equal(steps.length, 4);
    for (let n = 1; n < 4; n++) assert.ok(steps[n] < steps[n - 1] - 0.08, `${i}: ${steps.map((v) => v.toFixed(2))}`);
    steps.forEach((step, n) => assert.ok(Math.abs(step - green[n]) < 0.2, `${i} ${n}: ${step.toFixed(2)} ${green[n].toFixed(2)}`));
  }
  // 무지개는 자리에 따라 여덟 띠를 돈다.
  assert.deepEqual(Array.from({ length: 16 }, (_, i) => gasTable(RAINBOW, i / 8 - 1)), [...Array(2)].flatMap(() => Array.from({ length: BANDS }, (_, i) => FIRST_BAND + i)));
  assert.equal(gasTable(2, 0.9), 2);
  assert.ok(gasColors(1).length === 3 && gasColors(RAINBOW).length === 8 && [...gasColors(1), ...gasColors(RAINBOW)].every((hex) => /^#[0-9a-f]{6}$/.test(hex)));
});

test('치장한 줄기도 여느 방귀만큼은 짙고, 밝은 톤에서 어두운 톤으로 간다', () => {
  for (const [n, { id }] of CRAZY_SETS.entries()) {
    const at = WORN_HUE + n, steps = GAS_TABLE[at].map(light);
    assert.ok(steps[0] > steps[3] + 0.1, `${id}: ${steps.map((v) => v.toFixed(2))}`);
    assert.ok(steps.every((step, i) => i === 0 || step <= steps[i - 1]), id);
    assert.ok(GAS_LOOK[at].full >= GAS_LOOK[0].full, id);
    assert.equal(GAS_LOOK[at].look, id === 'rough' ? CEL : id === 'error' ? CHUNK : 0, id);
  }
  assert.ok(GAS_LOOK.every(({ look }, i) => look === 0 || (i >= WORN_HUE && i < FIRST_BAND)));
});

test('방귀 줄기를 입으면 그 벌의 색이 고른 색보다 먼저고, 팀전에서는 그것보다 팀 색이 먼저다', () => {
  const hues = CRAZY_SETS.map((_, n) => styleHue({ hue: 3, toot: 0, wear: [0, 0, n + 1, 0] }));
  assert.deepEqual(hues, CRAZY_SETS.map((_, n) => WORN_HUE + n));
  assert.deepEqual([styleHue({ hue: 3, toot: 0, wear: [1, 1, 0, 1] }), styleHue({ hue: 3, toot: 0 }), styleHue()], [3, 3, 0]);
  assert.deepEqual(gasHues(arena(2), hues), hues.slice(0, 2));
  assert.deepEqual(gasHues(arena(4, { mode: 'team', teams: [0, 1, 1, 0] }), hues), [5, 6, 6, 5]);
});

test('팀전에서는 고른 색보다 팀 색이 먼저다', () => {
  assert.deepEqual(gasHues(arena(3), [2, 4]), [2, 4, 0]); // 고르지 않은 사람은 초록
  assert.deepEqual(gasHues(arena(4, { mode: 'team', teams: [0, 1, 1, 0] }), [2, 4, 1, 0]), [5, 6, 6, 5]);
});

test('방귀에는 뀐 사람의 색이 실리고, 흘러가 옅어질 때까지 그 색이다. 조여 온 방귀는 누구의 것도 아니라 초록이다', () => {
  const match = arena(2), gas = new CpuGas(), hues = [1, 3], field = crazyGasField();
  put(match, 0, 0, 12); put(match, 1, 14, 0);
  for (const [owner, x] of [[0, 3], [1, 11]]) match.balloons.push({ id: match.nextId++, owner, x, z: 6, from: 0, at: 1, reach: 2, pass: 0 });
  run(match, 1);
  readGasField(match, field, hues);
  assert.deepEqual([field.hue[cellOf(3, 6)], field.hue[cellOf(5, 6)], field.hue[cellOf(11, 4)]], [1, 1, 3]);
  const go = (ticks: number) => { for (let i = 0; i < ticks; i++) { run(match, 1); gas.step(1 / 60, match, hues); } };
  go(20);
  assert.deepEqual([gas.hue(cellOf(4, 6)), gas.hue(cellOf(11, 7))], [1, 3]);
  go(20); // 위험이 끝난 뒤의 옅은 방귀
  assert.equal(match.jets.length, 0);
  assert.deepEqual([gas.hue(cellOf(4, 6)), gas.hue(cellOf(11, 7))], [1, 3]);
  startClosing(match);
  go(140);
  assert.equal(gasNow(match)[cellOf(0, 5)], GAS.close);
  assert.equal(gas.hue(cellOf(0, 5)), 0);
  gas.reset();
  assert.equal(gas.hue(cellOf(4, 6)), 0);
});

test('무지개 방귀는 한 줄기 안에서도 여러 색이 흐른다', () => {
  const match = arena(2), gas = new CpuGas();
  put(match, 0, 0, 12); put(match, 1, 14, 0);
  match.balloons.push({ id: match.nextId++, owner: 0, x: 7, z: 6, from: 0, at: 1, reach: 5, pass: 0 });
  for (let i = 0; i < 24; i++) { run(match, 1); gas.step(1 / 60, match, [RAINBOW, 0]); }
  const seen = new Set(Array.from({ length: 11 }, (_, i) => gas.hue(cellOf(2 + i, 6))));
  assert.ok(seen.size >= 3 && [...seen].every((table) => table >= FIRST_BAND), [...seen].join());
});

test('색 견본: 그 색의 방귀를 한 줌 떠 놓은 것이라, 제 색표의 네 단이 모두 보이고 무지개만 여러 띠가 섞인다', () => {
  const seen = CRAZY_HUES.map((_, hue) => {
    const { w, h, data } = gasSwatch(hue), used = new Set<string>();
    assert.deepEqual([w, h, data.length], [13, 13, 13 * 13 * 4]);
    for (let i = 0; i < data.length; i += 4) if (data[i + 3]) used.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
    return used;
  });
  for (const hue of [0, 1, 2, 3]) assert.deepEqual([...seen[hue]].sort(), GAS_TABLE[hue].map(String).sort(), String(hue));
  const bands = GAS_TABLE.slice(-BANDS).filter((tones) => tones.some((tone) => seen[RAINBOW].has(String(tone))));
  assert.ok(bands.length >= 6, String(bands.length));
});

test('화면의 공기: 도트 하나가 어느 배율에서도 화면의 점 몇 개에 딱 맞고, 크기는 어디서나 비슷하다', () => {
  for (const ratio of [1, 1.1, 1.25, 1.5, 1.75, 2, 2.25, 3]) {
    const dot = airDot(ratio), points = dot * ratio;
    assert.ok(Math.abs(points - Math.round(points)) < 1e-9, `${ratio}배: 도트 하나가 화면의 점 ${points}개`);
    assert.ok(dot >= 1.75 && dot <= 2.5, `${ratio}배: ${dot}`);
  }
  assert.equal(airDot(1), 2);
});
