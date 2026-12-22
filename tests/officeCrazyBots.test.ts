/** 미친놈들 아케이드 — 연습 상대(설계 §8): 앞날의 위험을 맞게 읽고, 피하고, 빠져나갈 길이 있을 때만 놓고, 구하고 터뜨린다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCrazyBot } from '../src/features/office/crazy/bots/brain.ts';
import type { CrazySkill } from '../src/features/office/crazy/bots/brain.ts';
import { dangerAt, forecast } from '../src/features/office/crazy/bots/forecast.ts';
import { createCrazyMatch, drawCrazy } from '../src/features/office/crazy/rules/create.ts';
import { gasNow } from '../src/features/office/crazy/rules/gas.ts';
import { stepCrazy } from '../src/features/office/crazy/rules/step.ts';
import { CRAZY_TUNE } from '../src/features/office/crazy/rules/tune.ts';
import { CRAZY_CELLS, CRAZY_H, CRAZY_W, cellOf } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyMapId, CrazyMatch, CrazyMode } from '../src/features/office/crazy/rules/types.ts';
import { IDLE, arena, block, item, put } from './helpers/crazyMatch.ts';

const WALL = 3;

/** 블록 · 풍선 · 응가 · 창문 방구가 아무렇게나 놓인 판. 사람은 구석에 서 있고 갇히지 않는다. */
function clutter(seed: number): CrazyMatch {
  const match = createCrazyMatch({
    seed, mode: 'solo', map: (['office', 'store', 'terrace'] as CrazyMapId[])[seed % 3], tune: { ...CRAZY_TUNE },
    players: Array.from({ length: 3 }, () => ({ team: 0 as const, kit: 'none' as const })),
  });
  match.tick = seed % 4 === 0 ? 8800 : 100;
  for (const p of match.players) p.safeUntil = 1e9;
  const roll = (n: number) => Math.floor(drawCrazy(match) * n);
  const free = () => {
    for (;;) {
      const x = roll(CRAZY_W), z = roll(CRAZY_H);
      if (match.blocks[cellOf(x, z)] === 0 && !match.balloons.some((b) => b.x === x && b.z === z) && !match.players.some((p) => Math.abs(p.x - x) + Math.abs(p.z - z) < 2)) return { x, z };
    }
  };
  for (let i = 0; i < 9; i++) match.balloons.push({ id: match.nextId++, owner: i % 3, ...free(), from: match.tick, at: match.tick + 5 + roll(170), reach: 1 + roll(5), pass: 0 });
  match.tosses.push({ id: match.nextId++, owner: 0, fromX: 0, fromZ: 0, ...free(), from: match.tick, at: match.tick + 1 + roll(47) });
  const poop = free();
  match.blocks[cellOf(poop.x, poop.z)] = 4;
  match.poops.push({ id: match.nextId++, owner: 1, ...poop, from: match.tick - roll(100), until: match.tick + 1 + roll(200), cracked: roll(2) === 1, pass: 0 });
  match.puffs.push({ id: match.nextId++, owner: 2, x: 7, warn: match.tick, from: match.tick + 1 + roll(47), until: match.tick + 90, len: 0 });
  return match;
}

test('예보한 위험은 실제로 일어나는 일과 틱까지 같다 — 연쇄 · 부서질 블록 뒤 · 응가 · 창문 · 조여 오기', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const match = clutter(seed), cast = forecast(match);
    for (let i = 0; i < 260; i++) {
      stepCrazy(match, [IDLE, IDLE, IDLE]);
      const gas = gasNow(match);
      for (let cell = 0; cell < CRAZY_CELLS; cell++) {
        if (match.blocks[cell] !== 0) continue;
        assert.equal(dangerAt(cast, cell, match.tick), gas[cell] !== 0, `씨앗 ${seed} · ${i + 1}틱 뒤 · (${cell % CRAZY_W}, ${Math.floor(cell / CRAZY_W)})`);
      }
    }
  }
});

/** 사람마다 연습 상대를 붙이고 끝까지(또는 몇 틱) 돌린다. */
function play(match: CrazyMatch, skills: readonly (CrazySkill | null)[], ticks: number, seed = 1): CrazyMatch {
  const bots = skills.map((skill, seat) => (skill === null ? null : createCrazyBot(seat, { skill, seed: seed * 31 + seat })));
  for (let i = 0; i < ticks && !match.over; i++) stepCrazy(match, bots.map((bot) => bot?.think(match) ?? IDLE));
  return match;
}

test('빠져나갈 길이 없는 막다른 곳에서는 풍선을 놓지 않는다', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const match = arena(2);
    match.tune.closeAt = 600;
    // 두 칸짜리 방: (0,0) · (1,0). 옆에 부술 상자가 있지만 놓으면 숨을 곳이 없다.
    block(match, 0, 1, WALL); block(match, 1, 1, WALL); block(match, 2, 0, 1);
    put(match, 0, 0, 0); put(match, 1, 14, 12);
    play(match, [2, null], 400, seed);
    assert.equal(match.balloons.length, 0);
    assert.equal(match.blocks[cellOf(2, 0)], 1);
  }
});

/** 풍선 둘 사이에 세워 두고 다 터질 때까지 둔다. 씨앗 30개 가운데 무사한 수. */
function dodged(skill: CrazySkill): number {
  let safe = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const match = createCrazyMatch({ seed, mode: 'solo', map: 'office', tune: { ...CRAZY_TUNE }, players: [{ team: 0, kit: 'none' }, { team: 0, kit: 'none' }] });
    for (let cell = 0; cell < CRAZY_CELLS; cell++) if (match.blocks[cell] !== WALL) match.blocks[cell] = 0;
    put(match, 0, 6, 4); put(match, 1, 14, 12);
    match.players[0].cap = 0; // 자기 풍선은 놓지 않게
    match.balloons.push({ id: match.nextId++, owner: 1, x: 6, z: 5, from: 0, at: 150, reach: 4, pass: 0 });
    match.balloons.push({ id: match.nextId++, owner: 1, x: 7, z: 4, from: 0, at: 170, reach: 4, pass: 0 });
    play(match, [skill, null], 240, seed);
    if (match.players[0].state === 'on') safe++;
  }
  return safe;
}

test('곁에 놓인 풍선을 알아채고 피한다 — 매운맛은 늘, 보통 맛은 어쩌다 길이를 잘못 봐서 맞는다', () => {
  assert.equal(dodged(2), 30);
  assert.ok(dodged(1) >= 27, String(dodged(1)));
});

test('줄기 위에 서 있는 동안에는(탈것이 대신 맞은 뒤 등) 풍선을 놓지 않는다 — 놓자마자 터진다', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const match = arena(2, { seed });
    match.tick = 6000;
    put(match, 0, 7, 5); put(match, 1, 8, 6);
    Object.assign(match.players[0], { reach: 4, cap: 5, safeUntil: 6090 });
    match.players[1].safeUntil = 1e9;
    match.jets.push({ id: match.nextId++, owner: 1, x: 7, z: 5, arms: [3, 3, 3, 3], from: 6000, until: 6030 });
    play(match, [2, null], 20, seed);
    assert.equal(match.jets.length, 1, `씨앗 ${seed}: 줄기 위에서 풍선을 놓아 바로 터졌다`);
  }
});

test('갇힌 동료를 구하러 간다', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const match = arena(3, { mode: 'team', teams: [0, 0, 1] });
    put(match, 0, 8, 5); put(match, 1, 4, 5); put(match, 2, 14, 12);
    Object.assign(match.players[1], { state: 'caught', caughtAt: 0, popAt: 300 });
    play(match, [1, null, null], 150, seed);
    assert.equal(match.players[1].state, 'on', `씨앗 ${seed}`);
  }
});

test('갇힌 적을 터뜨리러 간다', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const match = arena(3);
    put(match, 0, 8, 5); put(match, 1, 4, 5); put(match, 2, 14, 12);
    Object.assign(match.players[1], { state: 'caught', caughtAt: 0, popAt: 9999 });
    play(match, [1, null, null], 200, seed);
    assert.equal(match.players[1].state, 'out', `씨앗 ${seed}`);
  }
});

test('가까운 아이템을 줍고, 상자를 부순다', () => {
  const match = arena(2);
  put(match, 0, 5, 5); put(match, 1, 14, 12);
  item(match, 7, 5, 1); block(match, 9, 5, 1); block(match, 9, 7, 1);
  play(match, [1, null], 900);
  assert.ok(match.players[0].reach >= 2);
  assert.deepEqual([match.blocks[cellOf(9, 5)], match.blocks[cellOf(9, 7)]], [0, 0]);
});

function full(seed: number, mode: CrazyMode, map: CrazyMapId, count: number, skill: CrazySkill): CrazyMatch {
  const match = createCrazyMatch({
    seed, mode, map, tune: { ...CRAZY_TUNE },
    players: Array.from({ length: count }, (_, i) => ({ team: (i % 2) as 0 | 1, kit: (['spray', 'mask', 'poop'] as const)[i % 3] })),
  });
  return play(match, match.players.map(() => skill), 60 * 400, seed);
}

test('같은 씨앗이면 끝까지 같은 판이 된다', () => {
  assert.deepEqual(full(5, 'team', 'office', 4, 1), full(5, 'team', 'office', 4, 1));
});

test('연습 상대끼리의 판은 모두 3분 30초 안에 끝난다', () => {
  const plans: [CrazyMode, CrazyMapId, number, CrazySkill][] = [
    ['solo', 'office', 4, 1], ['team', 'office', 4, 2], ['solo', 'store', 4, 0], ['team', 'terrace', 4, 1], ['solo', 'terrace', 2, 2], ['team', 'store', 8, 1],
  ];
  plans.forEach(([mode, map, count, skill], i) => {
    const match = full(100 + i, mode, map, count, skill);
    assert.ok(match.over && match.over.at <= 210 * 60, `${mode} ${map} ${count}: ${match.tick / 60}초`);
  });
});
