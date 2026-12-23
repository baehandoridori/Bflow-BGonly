/** 미친놈들 아케이드 — 연습 상대(설계 §8): 앞날의 위험을 맞게 읽고, 피하고, 빠져나갈 길이 있을 때만 놓고, 구하고 터뜨린다. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { createCrazyBot } from '../src/features/office/crazy/bots/brain.ts';
import type { CrazySkill } from '../src/features/office/crazy/bots/brain.ts';
import { dangerAt, forecast } from '../src/features/office/crazy/bots/forecast.ts';
import { createCrazyMatch, drawCrazy } from '../src/features/office/crazy/rules/create.ts';
import { closeTick, gasNow } from '../src/features/office/crazy/rules/gas.ts';
import { CRAZY_MAPS } from '../src/features/office/crazy/rules/maps.ts';
import { stepCrazy } from '../src/features/office/crazy/rules/step.ts';
import { CRAZY_TUNE } from '../src/features/office/crazy/rules/tune.ts';
import { CRAZY_CELLS, CRAZY_W, CURSE, ITEM, cellOf } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyEvent, CrazyGoal, CrazyMapId, CrazyMatch, CrazyMode } from '../src/features/office/crazy/rules/types.ts';
import { IDLE, arena, block, item, put } from './helpers/crazyMatch.ts';

const WALL = 3;
const MAPS = Object.keys(CRAZY_MAPS) as CrazyMapId[];

/** 블록 · 풍선 · 응가 · 창문 방구가 아무렇게나 놓인 판. 사람은 구석에 서 있고 갇히지 않는다. */
function clutter(seed: number): CrazyMatch {
  const match = createCrazyMatch({
    seed, mode: 'solo', map: MAPS[seed % MAPS.length], tune: { ...CRAZY_TUNE },
    players: Array.from({ length: 3 }, () => ({ team: 0 as const, kit: 'none' as const })),
  });
  match.tick = seed % 4 === 0 ? 8800 : 100;
  for (const p of match.players) p.safeUntil = 1e9;
  const roll = (n: number) => Math.floor(drawCrazy(match) * n);
  const free = () => {
    for (;;) {
      const x = roll(match.w), z = roll(match.h);
      if (match.blocks[cellOf(x, z)] === 0 && !match.balloons.some((b) => b.x === x && b.z === z) && !match.players.some((p) => Math.abs(p.x - x) + Math.abs(p.z - z) < 2)) return { x, z };
    }
  };
  const { floor, toilets } = CRAZY_MAPS[match.map];
  const balloon = (spot: { x: number; z: number }, i: number, way = 0) => match.balloons.push({
    id: match.nextId++, owner: i % 3, ...spot, from: match.tick, at: match.tick + 5 + roll(170), reach: 1 + roll(5), pass: 0, roll: way as 0, hop: match.tick + 1 + (way ? roll(7) : roll(40)),
  });
  // 가만히 있는 것 · 벨트에 실려 가는 것 · 차여서 구르는 것.
  for (let i = 0; i < 9; i++) balloon(free(), i, i % 4 === 3 ? 1 + roll(4) : 0);
  if (toilets.length > 0) for (const cell of [toilets[roll(4)], toilets[0]]) { const x = cell % CRAZY_W, z = Math.floor(cell / CRAZY_W); if (!match.balloons.some((b) => b.x === x && b.z === z)) balloon({ x, z }, roll(3)); }
  if (floor.includes(4)) balloon({ x: 5, z: 3 }, 1);
  match.tosses.push({ id: match.nextId++, owner: 0, fromX: 0, fromZ: 0, ...free(), from: match.tick, at: match.tick + 1 + roll(47) });
  // 던져져 날아가는 풍선: 떨어지기 전에 때가 지나는 것도 있다.
  for (let i = 0; i < 2; i++) {
    const from = free(), to = free();
    match.lobs.push({ ball: { id: match.nextId++, owner: i, ...from, from: match.tick, at: match.tick + 5 + roll(170), reach: 1 + roll(5), pass: 0, roll: 0, hop: 0 }, ...to, from: match.tick, at: match.tick + 1 + roll(29) });
  }
  const poop = free();
  match.blocks[cellOf(poop.x, poop.z)] = 4;
  // 부글거리는 것부터 다 번진 것까지.
  const stink = match.tick + 60 - roll(160);
  match.poops.push({ id: match.nextId++, owner: 1, ...poop, from: stink - 120, stink, spread: 72, until: Math.max(match.tick, stink) + 1 + roll(200), cracked: roll(2) === 1, pass: 0 });
  match.puffs.push({ id: match.nextId++, owner: 2, x: CRAZY_MAPS[match.map].windows[2], warn: match.tick, from: match.tick + 1 + roll(47), until: match.tick + 90, len: 0 });
  return match;
}

/** 지금 예보하고 그만큼 돌리며, 블록이 없는 칸마다 예보와 실제가 같은지 본다. */
function foretold(match: CrazyMatch, ticks: number, name: string): void {
  const cast = forecast(match);
  for (let i = 0; i < ticks; i++) {
    stepCrazy(match, match.players.map(() => IDLE));
    const gas = gasNow(match);
    for (let cell = 0; cell < CRAZY_CELLS; cell++) {
      if (match.blocks[cell] !== 0) continue;
      assert.equal(dangerAt(cast, cell, match.tick), gas[cell] !== 0, `${name} · ${i + 1}틱 뒤 · (${cell % CRAZY_W}, ${Math.floor(cell / CRAZY_W)})`);
    }
  }
}

/** 블록도 풍선도 없는 100틱째의 판. 사람은 갇히지 않고 가만히 서 있다. */
function still(): CrazyMatch {
  const match = arena(3);
  match.tick = 100;
  for (const p of match.players) p.safeUntil = 1e9;
  return match;
}

test('예보한 위험은 실제로 일어나는 일과 틱까지 같다 — 연쇄 · 부서질 블록 뒤 · 응가 · 창문 · 조여 오기', () => {
  for (let seed = 1; seed <= 72; seed++) foretold(clutter(seed), 260, `씨앗 ${seed} ${MAPS[seed % MAPS.length]}`);
});

test('예보: 지금 부는 창문 방구는 밑의 풍선을 터뜨리지 않고, 남은 줄기는 응가 가스와 겹쳐 있어도 터뜨린다', () => {
  const windy = still();
  windy.balloons.push({ id: windy.nextId++, owner: 0, x: 7, z: 2, from: 100, at: 220, reach: 2, pass: 0 });
  windy.puffs.push({ id: windy.nextId++, owner: 2, x: 7, warn: 51, from: 99, until: 129, len: 6 });
  foretold(windy, 160, '창문 방구 밑의 풍선');
  const smoky = still();
  block(smoky, 7, 6, 4);
  smoky.poops.push({ id: smoky.nextId++, owner: 1, x: 7, z: 6, from: -100, stink: 20, spread: 72, until: 260, cracked: false, pass: 0 });
  smoky.jets.push({ id: smoky.nextId++, owner: 1, x: 9, z: 6, arms: [1, 1, 0, 1], from: 90, until: 120 });
  smoky.balloons.push({ id: smoky.nextId++, owner: 0, x: 9, z: 6, from: 100, at: 220, reach: 3, pass: 0 });
  foretold(smoky, 160, '응가 가스와 겹친 줄기 위의 풍선');
});

/** 사람마다 연습 상대를 붙이고 끝까지(또는 몇 틱) 돌린다. */
function play(match: CrazyMatch, skills: readonly (CrazySkill | null)[], ticks: number, seed = 1, watch?: (match: CrazyMatch) => void): CrazyMatch {
  const bots = skills.map((skill, seat) => (skill === null ? null : createCrazyBot(seat, { skill, seed: seed * 31 + seat })));
  for (let i = 0; i < ticks && !match.over; i++) { stepCrazy(match, bots.map((bot) => bot?.think(match) ?? IDLE)); watch?.(match); }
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

test('시작 구석의 첫 풍선에 스스로 갇히지 않는다 — 걷는 속도가 얼마든, 놓기로 한 그 칸에 놓는다', () => {
  for (const walk of [3, 3.6, 4.4, 5.3]) {
    for (let seed = 1; seed <= 6; seed++) {
      const match = createCrazyMatch({ seed, mode: 'solo', map: 'office', tune: { ...CRAZY_TUNE, walk }, players: Array.from({ length: 4 }, () => ({ team: 0 as const, kit: 'none' as const })) });
      play(match, [2, 2, 2, 2], 300, seed);
      assert.deepEqual(match.players.filter((p) => p.tally.self > 0).map((p) => p.seat), [], `속도 ${walk} · 씨앗 ${seed}`);
    }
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

test('덤불에 숨은 사람과 풍선은 바로 곁에 갈 때까지 모른다', () => {
  // 덤불에 놓인 풍선 곁에 세워 두고 다 터질 때까지 둔다. 보이면 피하고, 안 보이면 맞는다.
  const hurt = (dx: number) => {
    let count = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const match = arena(2, { map: 'camp', seed });
      put(match, 0, 1 + dx, 3); put(match, 1, 18, 14);
      Object.assign(match.players[0], { cap: 0 });
      match.balloons.push({ id: 90, owner: 1, x: 1, z: 3, from: 0, at: 150, reach: 6, pass: 0, roll: 0, hop: 0 });
      play(match, [2, null], 170, seed);
      if (match.players[0].tally.self > 0 || match.players[0].state !== 'on') count++;
    }
    return count;
  };
  assert.equal(hurt(1), 0);
  assert.ok(hurt(4) >= 3, String(hurt(4)));
});

test('벨트에 실려 가며 멍하니 있지 않고, 달아날 길이 변기뿐이면 변기로 달아난다', () => {
  const belt = arena(2, { map: 'belt' });
  put(belt, 0, 6, 3); put(belt, 1, 18, 14);
  belt.tune.closeAt = 600;
  let resting = 0;
  play(belt, [1, null], 600, 3, (match) => { const p = match.players[0]; if (!p.moving && p.state === 'on' && CRAZY_MAPS.belt.floor[cellOf(Math.round(p.x), Math.round(p.z))] !== 0) resting++; });
  assert.ok(resting < 120, String(resting));
  let safe = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const match = arena(2, { map: 'toilet', seed }), { toilets } = CRAZY_MAPS.toilet, x = toilets[0] % CRAZY_W, z = Math.floor(toilets[0] / CRAZY_W);
    // (x-2 ~ x, z) 세 칸짜리 막힌 방의 한쪽 끝이 변기다. 가운데에 풍선이 있다.
    for (let i = -3; i <= 1; i++) for (const dz of [-1, 1]) if (x + i >= 0) block(match, x + i, z + dz, WALL);
    block(match, x + 1, z, WALL); block(match, 0, z, WALL);
    put(match, 0, x - 1, z); put(match, 1, 8, 12);
    match.players[0].cap = 0;
    match.balloons.push({ id: 90, owner: 1, x: x - 2, z, from: 0, at: 140, reach: 6, pass: 0, roll: 0, hop: 0 });
    play(match, [2, null], 160, seed);
    if (match.players[0].state === 'on') safe++;
  }
  assert.equal(safe, 10);
});

test('응가를 겨누는 동안에도 남이 막 놓은 풍선은 알아채는 데 시간이 걸린다', () => {
  let threw = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const match = arena(2), bot = createCrazyBot(0, { skill: 0, seed });
    put(match, 0, 3, 5); put(match, 1, 9, 5);
    Object.assign(match.players[0], { cap: 0, hand: [ITEM.poop, ITEM.poop, ITEM.poop] });
    let held = 0;
    for (let i = 0; i < 1200 && (held === 0 || match.players[0].aim > 0); i++) {
      const input = bot.think(match);
      stepCrazy(match, [input, IDLE]);
      if (!input.toss) continue;
      // 겨누기 시작하자마자 곁에 곧 터질 풍선이 놓인다. 순한 맛은 빨라야 14틱 뒤에 알아챈다.
      if (held++ === 0) match.balloons.push({ id: match.nextId++, owner: 1, x: 3, z: 6, from: match.tick, at: match.tick + 60, reach: 8, pass: 0 });
    }
    if (held === 0) continue; // 줄이 맞지 않아 던지지 않은 판
    threw++;
    assert.ok(held >= 14, `씨앗 ${seed}: ${held}틱 만에 알아챘다`);
  }
  assert.ok(threw >= 10, String(threw));
});

// ── 새 아이템 ─────────────────────────────────────────────────────────────────

/** 씨앗마다 판을 차리고 연습 상대 하나를 돌려, 그 일이 일어난 판의 수. 적은 가만히 서 있다. */
function often(skill: CrazySkill, seeds: number, ticks: number, kind: CrazyEvent['t'], prepare: (match: CrazyMatch) => void): number {
  let count = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const match = arena(2, { seed }), bot = createCrazyBot(0, { skill, seed });
    match.tune.closeAt = 600;
    prepare(match);
    let hit = false;
    for (let i = 0; i < ticks && !match.over && !hit; i++) hit = stepCrazy(match, [bot.think(match), IDLE]).some((e) => e.t === kind && 'seat' in e);
    if (hit) count++;
  }
  return count;
}

test('썩은 달걀과 껍질은 돌아간다. 달아날 길이 그쪽뿐이면 밟고라도 간다', () => {
  let got = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const match = arena(2, { seed });
    put(match, 0, 3, 5); put(match, 1, 14, 12);
    Object.assign(match.players[0], { cap: 0 });
    item(match, 7, 5, ITEM.chili); item(match, 5, 5, ITEM.egg);
    match.peels.push({ id: 91, owner: 1, x: 5, z: 4, pass: 0 }, { id: 92, owner: 1, x: 5, z: 6, pass: 0 });
    play(match, [1, null], 260, seed);
    assert.deepEqual([match.players[0].curse, match.peels.length, match.items[cellOf(5, 5)]], [CURSE.none, 2, ITEM.egg], `씨앗 ${seed}`);
    if (match.players[0].reach > 1) got++;

    // (3,0)~(9,0) 의 막힌 굴. 왼쪽 끝에 풍선이 있고 오른쪽으로 나가려면 달걀을 밟아야 한다.
    const tunnel = arena(2, { seed });
    for (let x = 2; x <= 9; x++) block(tunnel, x, 1, WALL);
    block(tunnel, 2, 0, WALL);
    put(tunnel, 0, 4, 0); put(tunnel, 1, 14, 12);
    Object.assign(tunnel.players[0], { cap: 0 });
    item(tunnel, 6, 0, ITEM.egg);
    // 방향키가 거꾸로인 골탕에 걸려 잠깐 헤매더라도 빠져나갈 만큼의 시간이 있다.
    tunnel.balloons.push({ id: 90, owner: 1, x: 3, z: 0, from: 0, at: 210, reach: 8, pass: 0, roll: 0, hop: 0 });
    play(tunnel, [2, null], 230, seed);
    assert.equal(tunnel.players[0].state, 'on', `씨앗 ${seed}`);
  }
  assert.ok(got >= 8, String(got));
  // 껍질 뒤의 막다른 구석(두 칸)에 있으면 밟고 나온다.
  const pocket = arena(2);
  for (const [x, z] of [[0, 1], [1, 1], [2, 1]]) block(pocket, x, z, WALL);
  put(pocket, 0, 0, 0); put(pocket, 1, 14, 12);
  Object.assign(pocket.players[0], { cap: 0 });
  pocket.peels.push({ id: 91, owner: 0, x: 2, z: 0, pass: 0 });
  play(pocket, [1, null], 300);
  assert.equal(pocket.peels.length, 0);
});

test('안전화를 신으면 곁의 풍선을 적 쪽으로 차고, 길을 막은 풍선은 차서 치운다', () => {
  const kicks = often(2, 20, 240, 'kick', (match) => {
    put(match, 0, 3, 5); put(match, 1, 9, 5);
    Object.assign(match.players[0], { cap: 0, boot: true });
    match.balloons.push({ id: 90, owner: 1, x: 4, z: 5, from: 0, at: 9000, reach: 2, pass: 0, roll: 0, hop: 0 });
  });
  assert.ok(kicks >= 14, String(kicks));
  // 막힌 굴의 끝에 갇혀 있고, 나가는 길을 곧 터질 풍선이 막고 있다.
  let safe = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const match = arena(2, { seed });
    for (let x = 0; x <= 5; x++) block(match, x, 1, WALL);
    put(match, 0, 1, 0); put(match, 1, 14, 12);
    Object.assign(match.players[0], { cap: 0, boot: true });
    match.balloons.push({ id: 90, owner: 1, x: 2, z: 0, from: 0, at: 170, reach: 2, pass: 0, roll: 0, hop: 0 });
    play(match, [2, null], 190, seed);
    if (match.players[0].state === 'on') safe++;
  }
  assert.ok(safe >= 9, String(safe));
});

test('고무장갑을 끼면 벽 너머의 적에게 풍선을 던지고, 바나나는 적이 가까울 때 좁은 길에 놓는다', () => {
  const lobs = often(2, 20, 400, 'lob', (match) => {
    put(match, 0, 3, 5); put(match, 1, 7, 5);
    for (let z = 0; z < 13; z++) block(match, 5, z, WALL);
    Object.assign(match.players[0], { glove: true });
    match.tick = 8000; match.tune.closeAt = 600;
  });
  assert.ok(lobs >= 12, String(lobs));
  const peels = often(1, 20, 400, 'peel', (match) => {
    put(match, 0, 3, 5); put(match, 1, 6, 5);
    for (let x = 0; x < 15; x++) { block(match, x, 4, WALL); block(match, x, 6, WALL); }
    Object.assign(match.players[0], { hand: [ITEM.banana] });
  });
  assert.ok(peels >= 12, String(peels));
});

test('골탕에 걸리면 적에게 옮기러 가고, 방향키가 거꾸로여도 곧 익숙해져 제 길을 간다', () => {
  let passed = 0, got = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const match = arena(2, { seed });
    put(match, 0, 3, 5); put(match, 1, 8, 5);
    Object.assign(match.players[0], { curse: CURSE.clog, curseFrom: 0, curseUntil: 420 });
    play(match, [1, null], 300, seed);
    if (match.players[1].curse === CURSE.clog) passed++;

    const dizzy = arena(2, { seed });
    put(dizzy, 0, 5, 5); put(dizzy, 1, 14, 12);
    Object.assign(dizzy.players[0], { cap: 0, curse: CURSE.turn, curseFrom: 0, curseUntil: 9000 });
    item(dizzy, 8, 5, ITEM.beaker);
    play(dizzy, [1, null], 300, seed);
    if (dizzy.players[0].reach === 2) got++;
  }
  assert.ok(passed >= 16, String(passed));
  assert.ok(got >= 18, String(got));
});

test('소리 없는 방귀는 바로 곁에 갈 때까지 모른다', () => {
  let hurt = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const match = arena(2, { seed });
    put(match, 0, 6, 5); put(match, 1, 14, 12);
    Object.assign(match.players[0], { cap: 0 });
    match.balloons.push({ id: 90, owner: 1, x: 2, z: 5, from: 0, at: 150, reach: 8, pass: 0, roll: 0, hop: 0, hush: true });
    play(match, [2, null], 170, seed);
    if (match.players[0].tally.self > 0 || match.players[0].state !== 'on') hurt++;
  }
  assert.ok(hurt >= 2, String(hurt));
});

function full(seed: number, mode: CrazyMode, map: CrazyMapId, count: number, skill: CrazySkill, watch?: (match: CrazyMatch) => void, goal?: CrazyGoal): CrazyMatch {
  const match = createCrazyMatch({
    seed, mode, map, goal, tune: { ...CRAZY_TUNE },
    players: Array.from({ length: count }, (_, i) => ({ team: (i % 2) as 0 | 1, kit: (['spray', 'mask', 'poop'] as const)[i % 3] })),
  });
  return play(match, match.players.map(() => skill), 60 * 400, seed, watch);
}

test('적과 겹쳐 서도 멍하니 있지 않는다 — 갇히지 않았는데 5초 넘게 한자리에 서 있는 연습 상대가 없다', () => {
  for (const seed of [3, 7]) {
    const stood = Array.from({ length: 8 }, () => 0);
    let most = 0;
    full(seed, 'solo', 'terrace', 8, 1, (match) => {
      // 끝까지 조여 와서 갈 데가 없어지면 모두 가운데 몇 칸에 모여 선다. 그때는 세지 않는다.
      const crowded = match.closing !== null && match.tick >= closeTick(match, 5, 5);
      match.players.forEach((p, i) => {
        stood[i] = p.state === 'on' && !p.moving && !crowded ? stood[i] + 1 : 0;
        most = Math.max(most, stood[i]);
      });
    });
    assert.ok(most < 300, `씨앗 ${seed}: ${(most / 60).toFixed(1)}초`);
  }
});

test('규칙과 연습 상대는 어느 PC 에서나 같은 답이 나오는 셈만 쓴다', () => {
  for (const dir of ['rules', 'bots']) {
    for (const name of readdirSync(`src/features/office/crazy/${dir}`)) {
      const text = readFileSync(`src/features/office/crazy/${dir}/${name}`, 'utf8');
      const odd = text.match(/Math\.(?!(?:abs|ceil|floor|max|min|round|sign)\b)\w+|\bDate\b|\bperformance\b|from 'three/g) ?? [];
      // 거듭제곱(별표 둘)도 엔진마다 끝자리가 다를 수 있다. 설명글의 별표는 빼고 본다.
      const power = text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').match(/.*\*\*.*/g) ?? [];
      assert.deepEqual([...odd, ...power], [], `${dir}/${name}`);
    }
  }
});

test('터져서 떠나 있는 동안에는 아무 키도 누르지 않고, 다시 나오면 곧 움직인다', () => {
  const match = arena(2, { goal: { kind: 'lives', count: 3 } }), bot = createCrazyBot(0, { skill: 1, seed: 4 }), p = match.players[0];
  put(match, 0, 5, 5);
  Object.assign(p, { state: 'caught', caughtAt: 0, popAt: 1 });
  stepCrazy(match, [IDLE, IDLE]);
  assert.equal(p.state, 'away');
  while (p.state === 'away') {
    const input = bot.think(match);
    assert.deepEqual(input, IDLE);
    stepCrazy(match, [input, IDLE]);
  }
  const { x, z } = p;
  play(match, [1, null], 60, 4);
  assert.ok(Math.abs(p.x - x) + Math.abs(p.z - z) > 0.5 || match.balloons.length > 0);
});

test('목숨제와 점수전도 연습 상대끼리 끝까지 간다', () => {
  for (const [mode, map, count] of [['solo', 'office', 4], ['team', 'town', 8]] as const) {
    const lives = full(31, mode, map, count, 1, undefined, { kind: 'lives', count: 3 });
    assert.ok(lives.over && lives.over.at <= 330 * 60, `목숨 ${mode} ${map}: ${lives.tick / 60}초`);
    assert.ok(Math.max(...lives.players.map((p) => p.tally.fell)) === 3);
    const time = full(32, mode, map, count, 1, undefined, { kind: 'time', count: 2 });
    assert.equal(time.over!.at, 2 * 60 * 60);
    assert.ok(time.players.reduce((sum, p) => sum + p.tally.fell, 0) >= 4, `점수 ${mode} ${map}`);
  }
});

test('같은 씨앗이면 끝까지 같은 판이 된다', () => {
  assert.deepEqual(full(5, 'team', 'office', 4, 1), full(5, 'team', 'office', 4, 1));
});

test('연습 상대끼리의 판은 모두 3분 30초 안에 끝난다', () => {
  const plans: [CrazyMode, CrazyMapId, number, CrazySkill][] = [
    ['solo', 'office', 4, 1], ['team', 'office', 4, 2], ['solo', 'store', 4, 0], ['team', 'terrace', 4, 1], ['solo', 'terrace', 2, 2], ['team', 'store', 8, 1],
    ['solo', 'ship', 6, 1], ['team', 'ship', 8, 2], ['solo', 'roof', 8, 1], ['team', 'roof', 6, 0], ['solo', 'roof', 2, 2],
    ['solo', 'town', 8, 1], ['team', 'belt', 6, 1], ['solo', 'belt', 4, 2], ['solo', 'toilet', 6, 1], ['team', 'camp', 8, 1], ['solo', 'camp', 4, 0],
  ];
  plans.forEach(([mode, map, count, skill], i) => {
    const match = full(100 + i, mode, map, count, skill);
    assert.ok(match.over && match.over.at <= 210 * 60, `${mode} ${map} ${count}: ${match.tick / 60}초`);
  });
});
