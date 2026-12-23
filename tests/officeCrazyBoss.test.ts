/** 미친놈들 아케이드 — 재우기: 다 같이 한 편이 되어 판 한가운데의 거대 명훈카와를 방귀로 재운다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCrazyBot } from '../src/features/office/crazy/bots/brain.ts';
import { dangerAt, forecast } from '../src/features/office/crazy/bots/forecast.ts';
import { crazyHud, crazyVerdict } from '../src/features/office/crazy/crazyHud.ts';
import { changeCrazyRoom, crazyBlocked, crazyEntry, crazyGoal, crazyRoom } from '../src/features/office/crazy/crazyRoom.ts';
import type { CrazyRoomAction } from '../src/features/office/crazy/crazyRoom.ts';
import { floorMarks } from '../src/features/office/crazy/render/CrazyBoard.ts';
import { BOSS_FACES, bossFace, crazyBossArt } from '../src/features/office/crazy/render/crazyBossArt.ts';
import { bossPose } from '../src/features/office/crazy/render/crazyBossShow.ts';
import { crazyCast, crazyDoll } from '../src/features/office/crazy/render/crazyCast.ts';
import { crazyAwards } from '../src/features/office/crazy/rules/awards.ts';
import { createCrazyMatch } from '../src/features/office/crazy/rules/create.ts';
import { gasNow, ringTick, startClosing } from '../src/features/office/crazy/rules/gas.ts';
import { CRAZY_MAPS } from '../src/features/office/crazy/rules/maps.ts';
import { stepCrazy } from '../src/features/office/crazy/rules/step.ts';
import { CRAZY_BOSS, CRAZY_FIXED, CRAZY_TUNE } from '../src/features/office/crazy/rules/tune.ts';
import { BLOCK, CRAZY_CELLS, CRAZY_W, GAS, ITEM, bossCells, cellOf } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyBoss, CrazyMapId, CrazyMatch } from '../src/features/office/crazy/rules/types.ts';
import { IDLE, arena, block, blockAt, inside, item, itemAt, put, run } from './helpers/crazyMatch.ts';
import type { ArenaOptions } from './helpers/crazyMatch.ts';

const MAPS = Object.keys(CRAZY_MAPS) as CrazyMapId[], JET = 30;

/** 상자 없는 사무실(15×13) 한가운데 (7, 6) 에 거대 명훈카와가 앉아 있다. 시키기 전에는 가만히 있는다. */
function den(players = 1, options: ArenaOptions = {}): CrazyMatch & { boss: CrazyBoss } {
  const match = arena(players, { mode: 'boss', ...options });
  match.boss!.until = 1e9;
  match.players.forEach((_, seat) => put(match, seat, seat % 15, 12));
  return match as CrazyMatch & { boss: CrazyBoss };
}
/** 곧바로 뛰어오르게 한다. */
const jump = (match: CrazyMatch & { boss: CrazyBoss }) => { Object.assign(match.boss, { hops: 1, until: match.tick + 1 }); return run(match, 1); };
/** 뛰어오른 것이 떨어지는 틱까지 돌린다. 그 뒤로는 다시 가만히 있는다. */
function fall(match: CrazyMatch & { boss: CrazyBoss }) {
  const events = run(match, match.boss.until - match.tick);
  if (match.boss.act === 'sit') match.boss.until = 1e9;
  return events;
}
const balloon = (match: CrazyMatch, owner: number, x: number, z: number, reach = 1, at = match.tick + 1): void => {
  match.balloons.push({ id: match.nextId++, owner, x, z, from: match.tick, at, reach, pass: 0, roll: 0, hop: 1e9 });
};
const body = (match: CrazyMatch): number[] => match.blocks.flatMap((kind, cell) => (kind === BLOCK.boss ? [cell] : []));

test('재우기: 모두 한 편이고, 거대 명훈카와가 한가운데 3×3칸을 깔고 앉아 있다', () => {
  for (const map of MAPS) {
    const match = createCrazyMatch({ seed: 3, mode: 'boss', map, tune: { ...CRAZY_TUNE }, players: Array.from({ length: 4 }, (_, i) => ({ team: (i % 2) as 0 | 1, kit: 'none' as const })) }), boss = match.boss!;
    assert.deepEqual([boss.x, boss.z, boss.act, boss.drowsy], [(match.w - 1) / 2, (match.h - 1) / 2, 'sit', 0], map);
    assert.deepEqual(body(match), bossCells(boss).sort((a, b) => a - b), map);
    assert.equal(body(match).length, 9);
    assert.deepEqual(match.players.map((p) => p.team), [0, 0, 0, 0]);
    assert.deepEqual(JSON.parse(JSON.stringify(match)), match);
  }
  assert.equal(arena(2).boss, null);
  assert.ok(arena(8, { mode: 'boss' }).boss!.full > arena(2, { mode: 'boss' }).boss!.full); // 사람이 많을수록 오래 걸린다
});

test('방귀 줄기를 맞을 때마다 졸음이 1 씩 는다. 몸은 부서지지 않고, 줄기는 몸에서 막힌다', () => {
  const match = den(2);
  balloon(match, 0, 4, 6, 4); balloon(match, 0, 7, 8); balloon(match, 1, 7, 2, 2); // 마지막 것은 한 칸이 모자라 닿지 않는다
  const events = run(match, 1);
  assert.equal(match.boss.drowsy, 2);
  assert.deepEqual(events.filter((e) => e.t === 'lull').map((e) => e.t === 'lull' && [e.seat, e.n]), [[0, 1], [0, 1]]);
  assert.deepEqual(match.players.map((p) => p.tally.lulls), [2, 0]);
  assert.equal(body(match).length, 9);
  assert.equal(gasNow(match)[cellOf(5, 6)], GAS.jet);
  assert.equal(gasNow(match)[cellOf(9, 6)], GAS.none);
});

test('처음 20초는 제자리에서만 뛰고, 그 뒤에는 사람이 있는 곳으로 뛴다. 구석이어도 몸은 판 안에 떨어진다', () => {
  const match = den();
  match.tune.poopFrom = 20;
  put(match, 0, 0, 0);
  assert.deepEqual(jump(match).filter((e) => e.t === 'leap'), [{ t: 'leap', x: 7, z: 6 }]);
  assert.deepEqual([match.boss.act, match.boss.until - match.tick], ['leap', CRAZY_BOSS[1].leap]);
  assert.equal(body(match).length, 0); // 떠 있는 동안에는 판 위에 없다
  fall(match);
  assert.deepEqual([match.boss.act, body(match).length], ['sit', 9]);
  match.tick = 1200;
  jump(match);
  assert.deepEqual([match.boss.x, match.boss.z, match.boss.fromX, match.boss.fromZ], [1, 1, 7, 6]);
  fall(match);
  assert.deepEqual(body(match), bossCells({ x: 1, z: 1 }).sort((a, b) => a - b));
  // 판 위에 아무도 없으면 제자리에서 뛴다.
  match.players[0].state = 'away'; match.players[0].backAt = 1e9;
  jump(match);
  assert.deepEqual([match.boss.x, match.boss.z], [1, 1]);
});

test('떨어진 자리의 것은 벽까지 모두 부서지고, 둘레 한 칸까지 방귀가 잠깐 퍼진다', () => {
  const match = den();
  put(match, 0, 3, 3); jump(match); put(match, 0, 14, 12);
  block(match, 2, 2, BLOCK.box); block(match, 3, 3, BLOCK.wall); block(match, 4, 4, BLOCK.poop); block(match, 5, 3, BLOCK.box); block(match, 3, 5, BLOCK.wall);
  match.poops.push({ id: match.nextId++, owner: 0, x: 4, z: 4, from: 0, stink: 0, spread: 0, until: 0, cracked: false, pass: 0 });
  item(match, 3, 2, ITEM.beaker); item(match, 1, 1, ITEM.potato);
  const events = fall(match);
  assert.deepEqual(events.filter((e) => e.t === 'slam'), [{ t: 'slam', x: 3, z: 3 }]);
  assert.deepEqual(events.filter((e) => e.t === 'break').map((e) => e.t === 'break' && [e.x, e.z, e.block, e.item]), [[2, 2, BLOCK.box, 0], [3, 3, BLOCK.wall, 0], [4, 4, BLOCK.poop, 0]]);
  assert.deepEqual([match.poops.length, itemAt(match, 3, 2), itemAt(match, 1, 1)], [0, ITEM.none, ITEM.potato]);
  assert.deepEqual([blockAt(match, 5, 3), blockAt(match, 3, 5)], [BLOCK.box, BLOCK.wall]);
  const gassed = () => inside(match).filter((cell) => gasNow(match)[cell] !== GAS.none);
  const ring = inside(match).filter((cell) => { const dx = Math.abs((cell % CRAZY_W) - 3), dz = Math.abs(Math.floor(cell / CRAZY_W) - 3); return Math.max(dx, dz) === 2 && match.blocks[cell] === BLOCK.none; });
  assert.equal(ring.length, 14);
  assert.deepEqual(gassed(), ring);
  run(match, JET - 1);
  assert.deepEqual(gassed(), ring);
  run(match, 1);
  assert.deepEqual(gassed(), []);
});

test('밑에 깔린 사람은 옆으로 밀려나 갇히고, 갇혀 있던 사람은 바로 터진다. 탈것은 한 번 대신 맞는다', () => {
  const match = den(4, { goal: { kind: 'lives', count: 2 } }), [a, b, c, d] = match.players;
  put(match, 0, 4, 4); put(match, 1, 4.4, 5); put(match, 2, 6, 5); put(match, 3, 12, 11);
  b.ride = 1;
  Object.assign(match.boss, { act: 'leap', fromX: 7, fromZ: 6, x: 4, z: 4, from: match.tick, until: match.tick + 3 });
  for (const cell of body(match)) match.blocks[cell] = BLOCK.none;
  Object.assign(c, { state: 'caught', caughtAt: match.tick, popAt: match.tick + 200 });
  put(match, 2, 3, 3);
  run(match, 2);
  assert.deepEqual(match.players.map((p) => p.state), ['on', 'on', 'caught', 'on']);
  const events = run(match, 1);
  assert.deepEqual([a.state, b.state, c.state, d.state], ['caught', 'on', 'away', 'on']);
  assert.equal(b.ride, 0);
  for (const p of [a, b]) {
    assert.equal(blockAt(match, Math.round(p.x), Math.round(p.z)), BLOCK.none, `자리 ${p.seat}`);
    assert.equal(Math.max(Math.abs(p.x - 4), Math.abs(p.z - 4)), 2, `자리 ${p.seat}`);
  }
  assert.deepEqual(events.filter((e) => e.t === 'caught' || e.t === 'popped').map((e) => 'by' in e && [e.t, e.seat, e.by]), [['popped', 2, -1], ['caught', 0, -1]]);
});

test('깔린 사람은 막힌 구석이 아니라 풍선을 놓고도 피할 데가 있는 칸으로 밀려난다', () => {
  // 바로 옆 (6, 4) 는 한 칸 · 두 칸짜리 막힌 구석이다.
  for (const walls of [[[6, 3], [6, 5], [7, 4]], [[6, 3], [6, 5], [7, 3], [7, 5], [8, 4]]]) {
    const match = den();
    put(match, 0, 4, 4); jump(match); put(match, 0, 5, 4);
    for (const [x, z] of walls) block(match, x, z, BLOCK.wall);
    fall(match);
    assert.deepEqual([match.players[0].state, match.players[0].x, match.players[0].z], ['caught', 5, 2]);
  }
});

test('떨어질 자리에 놓아 둔 풍선은 깔리는 순간 터지고 두 배로 졸리게 한다', () => {
  const match = den();
  put(match, 0, 3, 3); jump(match); put(match, 0, 14, 12);
  balloon(match, 0, 3, 3, 3, 1e9); balloon(match, 0, 4, 3, 3, 1e9); balloon(match, 0, 9, 3, 1, 1e9);
  const events = fall(match);
  assert.equal(match.boss.drowsy, 4);
  assert.deepEqual(events.filter((e) => e.t === 'boom').map((e) => e.t === 'boom' && [e.x, e.z, ...e.arms]), [[3, 3, 0, 0, 0, 0], [4, 3, 0, 0, 0, 3]]); // 몸 밖으로는 줄기가 샌다
  assert.equal(match.balloons.length, 1);
});

test('껍질 위에 떨어지면 벌러덩 자빠져 한참 못 일어난다', () => {
  const match = den();
  put(match, 0, 3, 3); jump(match); put(match, 0, 14, 12);
  match.boss.hops = 2;
  match.peels.push({ id: match.nextId++, owner: 0, x: 4, z: 4, pass: 0 });
  assert.equal(fall(match).filter((e) => e.t === 'flop').length, 1);
  assert.deepEqual([match.boss.act, match.boss.hops, match.peels.length, match.boss.until - match.tick], ['flop', 0, 0, CRAZY_FIXED.bossFlop]);
  run(match, CRAZY_FIXED.bossFlop);
  assert.notEqual(match.boss.act, 'flop');
});

test('힘을 준 뒤 사람 쪽으로 응가를 뿌린다. 그 냄새에 갇혀도 주인이 없을 뿐 탈이 없다', () => {
  const match = den(2);
  put(match, 0, 2, 2); put(match, 1, 12, 10);
  Object.assign(match.boss, { act: 'strain', from: match.tick, until: match.tick + 1 });
  const events = run(match, 1);
  assert.deepEqual(events.filter((e) => e.t === 'toss').map((e) => e.t === 'toss' && [e.seat, e.fromX, e.fromZ]), [[-1, 7, 6], [-1, 7, 6]]);
  assert.deepEqual(match.tosses.map(({ owner, x, z }) => [owner, x, z]).sort(), [[-1, 12, 10], [-1, 2, 2]]);
  assert.equal(match.boss.act, 'sit');
  match.boss.until = 1e9;
  const later = run(match, 400);
  assert.deepEqual(later.filter((e) => e.t === 'caught').map((e) => e.t === 'caught' && [e.by, e.gas]), [[-1, GAS.poop], [-1, GAS.poop]]);
  assert.equal(match.boss.drowsy, 0);
});

test('절반 넘게 졸리면 짜증을 내며 더 짧게 쉬고 이어서 뛴다', () => {
  const match = den();
  match.boss.full = 6;
  balloon(match, 0, 5, 6); balloon(match, 0, 9, 6);
  assert.equal(run(match, 1).filter((e) => e.t === 'grumpy').length, 0);
  balloon(match, 0, 7, 8);
  assert.equal(run(match, 1).filter((e) => e.t === 'grumpy').length, 1);
  const rests = (drowsy: number): { hops: number; rest: number } => {
    let hops = 0, rest = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const m = den(1, { seed });
      Object.assign(m.boss, { drowsy, full: 100, until: 1 });
      run(m, 1);
      if (m.boss.act !== 'leap') continue;
      hops += m.boss.hops;
      m.boss.hops = 0;
      run(m, m.boss.until - m.tick);
      rest = m.boss.until - m.tick;
    }
    return { hops, rest };
  };
  const calm = rests(0), cross = rests(60);
  assert.equal(calm.hops, 0);
  assert.ok(cross.hops > 10);
  assert.ok(cross.rest < calm.rest);
});

test('짜증이 난 뒤에는 떨어질 때 네 방향으로 줄기까지 뿜는다. 줄기는 블록 앞에서 멈추고, 닿은 풍선은 바로 터진다', () => {
  const match = den();
  match.boss.drowsy = match.boss.full - 5;
  put(match, 0, 5, 6); jump(match); put(match, 0, 14, 12);
  block(match, 9, 6, BLOCK.wall); block(match, 5, 3, BLOCK.box);
  balloon(match, 0, 5, 10, 1, 1e9);
  const events = fall(match), gas = gasNow(match);
  const lane = (cells: readonly (readonly [number, number])[]) => cells.map(([x, z]) => gas[cellOf(x, z)]);
  assert.deepEqual(lane([[7, 6], [8, 6], [9, 6]]), [GAS.jet, GAS.jet, GAS.none]); // 오른쪽: 벽 앞까지
  assert.deepEqual(lane([[3, 6], [2, 6], [1, 6], [0, 6]]), [GAS.jet, GAS.jet, GAS.jet, GAS.jet]);
  assert.deepEqual(lane([[5, 8], [5, 9], [5, 10], [5, 11]]), [GAS.jet, GAS.jet, GAS.jet, GAS.jet]);
  assert.deepEqual(lane([[5, 4], [5, 3], [5, 2]]), [GAS.jet, GAS.none, GAS.none]);
  assert.equal(blockAt(match, 5, 3), BLOCK.box);
  assert.deepEqual(events.filter((e) => e.t === 'boom').map((e) => e.t === 'boom' && [e.x, e.z]), [[5, 10]]);
  // 짜증이 나기 전에는 둘레 한 칸뿐이다.
  const calm = den();
  put(calm, 0, 5, 6); jump(calm); put(calm, 0, 14, 12); fall(calm);
  assert.equal(gasNow(calm)[cellOf(2, 6)], GAS.none);
});

test('짜증이 난 뒤에는 갇힌 사람부터 깔아뭉개러 간다', () => {
  const goes = (drowsy: number): readonly [leaps: number, onto: number] => {
    let leaps = 0, onto = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const match = den(4, { seed });
      put(match, 0, 2, 2); put(match, 1, 12, 2); put(match, 2, 2, 10); put(match, 3, 12, 10);
      Object.assign(match.players[3], { state: 'caught', caughtAt: 0, caughtBy: -1, popAt: 1e9 });
      Object.assign(match.boss, { until: 1, drowsy, full: 100 });
      run(match, 1);
      if (match.boss.act !== 'leap') continue; // 응가를 뿌리려고 힘주는 때도 있다
      leaps++;
      if (match.boss.x === 12 && match.boss.z === 10) onto++;
    }
    return [leaps, onto];
  };
  assert.equal(goes(0)[1], 0);
  const [leaps, onto] = goes(60);
  assert.ok(leaps > 10);
  assert.equal(onto, leaps);
});

test('사람이 많을수록 쉬지 않고 이어서 더 뛴다', () => {
  const most = (players: number, drowsy: number): number => {
    let hops = 0;
    for (let seed = 1; seed <= 20; seed++) { const match = den(players, { seed }); Object.assign(match.boss, { until: 1, drowsy, full: 100 }); run(match, 1); if (match.boss.act === 'leap') hops = Math.max(hops, match.boss.hops); }
    return hops;
  };
  assert.deepEqual([most(1, 0), most(3, 0), most(4, 0), most(8, 0)], [0, 0, 1, 2]);
  assert.deepEqual([most(1, 60), most(8, 60)], [2, 4]);
});

test('성깔이 매울수록 덜 쉬고 빨리 떨어지고 오래 버틴다', () => {
  const [mild, plain, hot] = ([0, 1, 2] as const).map((temper) => {
    const match = den(2, { temper });
    jump(match);
    const leap = match.boss.until - match.tick;
    match.boss.hops = 0;
    run(match, leap);
    const rest = match.boss.until - match.tick;
    match.boss.drowsy = match.boss.full - 1;
    jump(match); match.boss.hops = 0; run(match, match.boss.until - match.tick);
    return { leap, rest, cross: match.boss.until - match.tick, full: match.boss.full };
  });
  assert.ok(mild.leap > plain.leap && plain.leap > hot.leap);
  assert.ok(mild.rest > plain.rest && plain.rest > hot.rest);
  assert.ok(mild.cross > plain.cross && plain.cross > hot.cross);
  assert.ok(mild.full < plain.full && plain.full < hot.full);
  // 가장 매워도 5×5칸 밖으로 걸어 나갈 틈은 있다: 가운데에서 세 칸.
  assert.ok(hot.leap / 60 > 3 / CRAZY_TUNE.walk + 0.2, `${hot.leap}틱`);
  assert.equal(den(2).boss.temper, 1);
});

test('우리가 던진 응가의 냄새가 닿으면 2, 진 사람의 창문 방구가 닿으면 1 만큼 졸린다', () => {
  const match = den(2);
  match.tosses.push({ id: match.nextId++, owner: 0, fromX: 0, fromZ: 12, x: 10, z: 6, from: 0, at: 1 }, { id: match.nextId++, owner: -1, fromX: 7, fromZ: 6, x: 4, z: 6, from: 0, at: 1 });
  run(match, 1 + 120 + 49); // 두 칸 떨어진 몸에는 번지는 시간의 70% 에 닿는다
  assert.equal(match.boss.drowsy, 0);
  run(match, 1);
  assert.deepEqual([match.boss.drowsy, match.players[0].tally.lulls], [2, 2]);
  Object.assign(match.players[1], { state: 'out', window: 2, puffAt: 0 });
  run(match, 1, { 1: { drop: true } });
  run(match, CRAZY_FIXED.puffWarn);
  assert.deepEqual([match.boss.drowsy, match.players[1].tally.lulls], [3, 1]);
});

test('다 졸리면 잠들고 모두 이긴다. 그 전에 모두 탈락하면 진다', () => {
  const match = den(3);
  match.boss.full = 2;
  match.players[2].state = 'out';
  balloon(match, 0, 5, 6); balloon(match, 1, 9, 6); balloon(match, 1, 7, 8);
  const events = run(match, 1);
  assert.deepEqual([match.boss.act, match.boss.drowsy, match.over], ['sleep', 2, { at: 1, winner: 0 }]);
  assert.equal(events.filter((e) => e.t === 'sleep').length, 1);
  run(match, 2000);
  assert.equal(match.boss.act, 'sleep');

  const lost = den(2);
  run(lost, 60);
  assert.equal(lost.over, null);
  for (const p of lost.players) Object.assign(p, { state: 'caught', caughtAt: lost.tick, popAt: lost.tick + 5 + p.seat });
  run(lost, 5);
  assert.equal(lost.over, null);
  run(lost, 1);
  assert.equal(lost.over!.winner, 1);
});

test('방귀는 4분에 조여 오기 시작하고, 조여 와도 몸은 그대로다', () => {
  const match = den(2);
  assert.equal(ringTick(match, 0), 240 * 60);
  Object.assign(match.boss, { x: 1, z: 1 });
  for (const cell of body(match)) match.blocks[cell] = BLOCK.none;
  for (const cell of bossCells(match.boss)) match.blocks[cell] = BLOCK.boss;
  for (const p of match.players) p.safeUntil = 1e9;
  startClosing(match);
  run(match, 122 + 6 * 60 * 3);
  assert.equal(body(match).length, 9);
});

test('재우는 판에서도 상자가 동나면 아이템이 떨어진다', () => {
  const match = den(4);
  match.tune.gifts = true;
  assert.ok(run(match, 1000).some((e) => e.t === 'gift'));
});

const NAMES = ['한솔', '뿡대리', '가스과장'];

test('판 둘레: 얼마나 졸린지와 짜증이 났는지가 보이고, 팀의 합은 없다. 다른 판에는 없다', () => {
  const match = den(3, { goal: { kind: 'lives', count: 3 } }), boss = () => crazyHud(match, [0], NAMES).boss;
  match.boss.full = 40;
  assert.deepEqual(boss(), { part: 0, mood: 'calm' });
  match.boss.drowsy = 19;
  assert.deepEqual(boss(), { part: 0.475, mood: 'calm' });
  match.boss.drowsy = 20;
  assert.deepEqual(boss(), { part: 0.5, mood: 'cross' });
  match.boss.act = 'flop';
  assert.equal(boss()!.mood, 'flop');
  Object.assign(match.boss, { act: 'sleep', drowsy: 40 });
  assert.deepEqual(boss(), { part: 1, mood: 'sleep' });
  assert.deepEqual([crazyHud(match, [0], NAMES).counts, crazyHud(match, [0], NAMES).sums], [[3, 3, 3], null]);
  assert.equal(crazyHud(arena(2), [0], NAMES).boss, null);
});

test('안내: 갇히면 우리 편이 와서 닿으면 산다고 하고, 아무도 없으면 그렇다고 한다. 적 이야기는 없다', () => {
  const match = den(2), alerts = () => crazyHud(match, [0], NAMES).alerts;
  Object.assign(match.players[0], { state: 'caught', popAt: 300 });
  assert.deepEqual(alerts(), ['우리 편이 와서 닿으면 살아요']);
  match.boss.drowsy = match.boss.full - 1;
  assert.deepEqual(alerts(), ['우리 편이 와서 닿으면 살아요. 짜증 난 명훈카와가 깔아뭉개러 와요']);
  match.players[1].state = 'out';
  assert.deepEqual(alerts(), ['구해 줄 사람이 없어요']);
});

test('결과: 재웠으면 얼마 만에 재웠는지, 졌으면 얼마나 졸렸는지 말하고, 가장 많이 재운 사람에게 상을 준다', () => {
  const match = den(3, { pace: 1.5 });
  Object.assign(match.boss, { full: 40, drowsy: 40, act: 'sleep' });
  match.players[1].tally.lulls = 25; match.players[2].tally.lulls = 15;
  match.over = { at: 95 * 90, winner: 0 };
  assert.deepEqual(crazyVerdict(match, [0], NAMES), { tone: 'win', title: '재웠어요!', sub: '1분 35초 만에 잠들었어요' });
  match.over.at = 42 * 90;
  assert.equal(crazyVerdict(match, [0], NAMES).sub, '42초 만에 잠들었어요');
  assert.deepEqual(crazyAwards(match)[0], { id: 'lull', seats: [1], count: 25 });
  Object.assign(match.boss, { drowsy: 33, act: 'sit' });
  match.over = { at: 100, winner: 1 };
  assert.deepEqual(crazyVerdict(match, [0, 1], NAMES), { tone: 'lose', title: '졌어요', sub: '졸음이 82%까지 찼어요' });
});

test('바닥의 예고: 떨어질 몸과 둘레 한 칸이 물들고, 짜증이 났으면 뿜을 네 줄기까지 물든다', () => {
  const match = den(), marked = () => [...floorMarks(match)].filter(([, kind]) => kind === 'slam').map(([cell]) => cell).sort((a, b) => a - b);
  put(match, 0, 5, 6);
  assert.deepEqual(marked(), []);
  jump(match);
  const square = inside(match).filter((cell) => Math.max(Math.abs((cell % CRAZY_W) - 5), Math.abs(Math.floor(cell / CRAZY_W) - 6)) <= 2);
  assert.equal(square.length, 25);
  assert.deepEqual(marked(), square);
  match.boss.drowsy = match.boss.full - 1;
  assert.deepEqual(marked().filter((cell) => !square.includes(cell)), [cellOf(5, 1), cellOf(5, 2), cellOf(5, 3), cellOf(1, 6), cellOf(2, 6), cellOf(8, 6), cellOf(9, 6), cellOf(10, 6), cellOf(5, 9), cellOf(5, 10), cellOf(5, 11), cellOf(0, 6)].sort((a, b) => a - b));
  put(match, 0, 14, 12);
  fall(match);
  assert.deepEqual(marked(), []);
});

test('거대한 몸의 그림: 세 칸을 꽉 채우고 앉고, 표정마다 다르고, 받은 그림은 그대로다', () => {
  assert.equal(crazyCast.mh, null); // 시험에는 git 밖의 그림이 없다
  const src = crazyDoll(), before = src.data.slice(), arts = BOSS_FACES.map((face) => crazyBossArt(src, face));
  assert.deepEqual(src.data, before);
  for (const px of arts) {
    assert.deepEqual([px.w, px.h], [96, 108]);
    // 바닥에 닿는 셋째 칸은 옆이 비어 보이지 않는다: 지나갈 수 있어 보이면 안 된다.
    for (let y = 72; y < 100; y++) { let n = 0; for (let x = 0; x < 96; x++) if (px.data[(y * 96 + x) * 4 + 3]) n++; assert.ok(n >= 84, `${y}줄 ${n}`); }
  }
  assert.equal(new Set(arts.map((px) => px.data.join())).size, BOSS_FACES.length);
});

test('몸짓: 떠난 자리에서 뛰어올라 떨어질 자리에 납작하게 내려앉고, 맞으면 움찔한다. 움직임을 줄이면 뛰는 것만 남는다', () => {
  const match = den(), { boss } = match, still = bossPose(boss, match.tick, -99, true);
  assert.deepEqual([still.x, still.z, still.lift, still.w, still.h, still.dx, still.turn], [7, 6, 0, 1, 1, 0, 0]);
  put(match, 0, 5, 6);
  jump(match);
  const at = (part: number, reduce = false) => bossPose(boss, boss.from + (boss.until - boss.from) * part, -99, reduce);
  assert.deepEqual([at(0).x, at(0).lift, at(1).x, Math.round(at(1).lift)], [7, 0, 5, 0]);
  assert.ok(at(0.5).lift > 100 && at(0.5, true).lift > 100 && at(0.5).x > 5 && at(0.5).x < 7);
  assert.ok(at(0.06).lift === 0 && at(0.06).h < 0.9); // 뛰기 전에 움츠린다
  fall(match);
  const pose = (after: number, hit = -99, reduce = false) => bossPose(boss, match.tick + after, hit, reduce);
  assert.ok(pose(0).h < 0.85 && pose(0).w > 1.1 && pose(0, -99, true).h === 1);
  assert.ok(Math.abs(pose(40).h - 1) < 0.05);
  assert.ok([0, 1, 2, 3, 4].some((i) => Math.abs(pose(40 + i, match.tick + 40).dx) >= 2));
  assert.ok([0, 1, 2, 3, 4].every((i) => pose(40 + i, match.tick + 40, true).dx === 0));
  boss.act = 'flop'; boss.from = match.tick; boss.until = match.tick + 260;
  assert.deepEqual([pose(0).turn, Math.abs(pose(100).turn), pose(260).turn, Math.abs(pose(100, -99, true).turn)], [0, 4, 0, 4]); // 4 는 90도
});

test('표정: 졸릴수록 눈이 감기고, 절반을 넘으면 짜증을 내고, 하는 일에 따라 바뀐다', () => {
  const { boss } = den();
  boss.full = 100;
  const at = (drowsy: number, act: CrazyBoss['act'] = 'sit') => bossFace({ ...boss, drowsy, act });
  assert.deepEqual([at(0), at(30), at(50), at(85), at(100, 'sleep')], ['smile', 'heavy', 'angry', 'groggy', 'sleep']);
  assert.deepEqual([at(0, 'strain'), at(60, 'flop'), at(60, 'leap')], ['push', 'dizzy', 'angry']);
});

test('방: 재우기는 혼자서도 시작하고, 점수전을 골라 두었어도 목숨으로 하고, 재우면 모두 이긴 것이다', () => {
  const open = crazyRoom({ title: '점심 내기', max: 4, quick: false }, '한솔'), after = (...actions: CrazyRoomAction[]) => actions.reduce(changeCrazyRoom, open);
  const room = after({ type: 'goal', goal: 'time' }, { type: 'mode', mode: 'boss' });
  assert.deepEqual(crazyGoal(room), { kind: 'lives', count: 1 });
  assert.deepEqual(crazyGoal(changeCrazyRoom(room, { type: 'count', count: 3 })), { kind: 'lives', count: 3 });
  assert.deepEqual(crazyGoal(changeCrazyRoom(room, { type: 'mode', mode: 'solo' })), { kind: 'time', count: 3 }); // 고른 점수전은 그대로 남아 있다
  const alone = ([1, 2, 3] as const).reduce((one, at) => changeCrazyRoom(one, { type: 'leave', at }), room);
  assert.equal(crazyEntry(alone).people.length, 1);
  assert.equal(crazyBlocked(alone), null);
  assert.notEqual(crazyBlocked(changeCrazyRoom(alone, { type: 'mode', mode: 'solo' })), null);
  const won = changeCrazyRoom(room, { type: 'end', winner: 0 }), lost = changeCrazyRoom(won, { type: 'end', winner: 1 });
  assert.deepEqual(won.seats.map((seat) => seat?.wins), [1, 1, 1, 1, undefined, undefined, undefined, undefined]);
  assert.deepEqual(lost.seats.map((seat) => seat?.wins), [1, 1, 1, 1, undefined, undefined, undefined, undefined]);
  assert.deepEqual(lost.chat.map((line) => line.text), ['지난 판 — 거대 명훈카와를 재웠어요', '지난 판 — 거대 명훈카와에게 졌어요']);
});

test('예보: 떨어질 자리와 때, 깔려 터질 풍선까지 규칙과 꼭 같다', () => {
  for (let seed = 1; seed <= 24; seed++) {
    const match = createCrazyMatch({ seed, mode: 'boss', map: MAPS[seed % MAPS.length], tune: { ...CRAZY_TUNE, poopFrom: 0 }, players: Array.from({ length: 3 }, () => ({ team: 0 as const, kit: 'none' as const })) }) as CrazyMatch & { boss: CrazyBoss };
    for (const p of match.players) p.safeUntil = 1e9;
    if (seed % 2) match.boss.drowsy = match.boss.full - 1;
    jump(match);
    const cells = bossCells(match.boss).filter((cell) => match.blocks[cell] === BLOCK.none);
    cells.slice(0, 2).forEach((cell, i) => balloon(match, i, cell % CRAZY_W, Math.floor(cell / CRAZY_W), 3, match.tick + 40 + i * 100));
    const cast = forecast(match), until = match.boss.until + 150;
    while (match.tick < until) {
      stepCrazy(match, match.players.map(() => IDLE));
      const gas = gasNow(match);
      for (let cell = 0; cell < CRAZY_CELLS; cell++) if (match.blocks[cell] === BLOCK.none) assert.equal(dangerAt(cast, cell, match.tick), gas[cell] !== GAS.none, `씨앗 ${seed} ${match.map} 틱 ${match.tick} 칸 ${cell}`);
    }
  }
});

test('연습 상대: 떨어질 자리에서 비키고, 곁에 풍선을 놓아 재운다', () => {
  // 넓은 곳에서 겨누면 매운맛은 늘 비킨다.
  for (let seed = 1; seed <= 12; seed++) {
    const match = den(1, { seed }), bot = createCrazyBot(0, { skill: 2, seed });
    put(match, 0, 3 + (seed % 9), 2 + (seed % 3));
    jump(match);
    for (const until = match.boss.until; match.tick < until + JET;) stepCrazy(match, [bot.think(match)]);
    assert.equal(match.players[0].state, 'on', `씨앗 ${seed}`);
  }
  // 넷이서 끝까지: 몇 판은 재운다.
  let won = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const match = createCrazyMatch({ seed, mode: 'boss', map: 'office', tune: { ...CRAZY_TUNE }, goal: { kind: 'lives', count: 3 }, players: Array.from({ length: 4 }, () => ({ team: 0 as const, kit: 'spray' as const })) });
    const bots = match.players.map((_, seat) => createCrazyBot(seat, { skill: 2, seed: seed * 31 + seat }));
    while (!match.over && match.tick < 60 * 400) stepCrazy(match, bots.map((bot) => bot.think(match)));
    assert.ok(match.over, `씨앗 ${seed}`);
    if (match.over!.winner === 0) won++;
  }
  assert.ok(won >= 3, `${won}판 재움`);
});
