/** 미친놈들 아케이드 — 비상용 '산데비스탄': 한 판에 한 번, 3초 동안 나만 그대로고 남들이 느려진다. 규칙 · 예보 · 연습 상대 · 화면에 적히는 말. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCrazyBot } from '../src/features/office/crazy/bots/brain.ts';
import { dangerAt, forecast } from '../src/features/office/crazy/bots/forecast.ts';
import { crazyHud } from '../src/features/office/crazy/crazyHud.ts';
import { landsAt } from '../src/features/office/crazy/rules/boss.ts';
import { createCrazyMatch } from '../src/features/office/crazy/rules/create.ts';
import { gasNow } from '../src/features/office/crazy/rules/gas.ts';
import { CRAZY_MAPS } from '../src/features/office/crazy/rules/maps.ts';
import { grantCrazy, stepCrazy } from '../src/features/office/crazy/rules/step.ts';
import { CRAZY_FIXED, CRAZY_TUNE } from '../src/features/office/crazy/rules/tune.ts';
import { BLOCK, CRAZY_CELLS, GAS, ITEM } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyBoss, CrazyEvent, CrazyMapId, CrazyMatch } from '../src/features/office/crazy/rules/types.ts';
import { speedOf } from '../src/features/office/crazy/rules/walk.ts';
import { IDLE, arena, block, near, put, run, tap } from './helpers/crazyMatch.ts';
import type { ArenaOptions } from './helpers/crazyMatch.ts';

const RIGHT = 4, WALL = 3, SLOW = CRAZY_FIXED.sandeSlow, LONG = CRAZY_FIXED.sande;
const MAPS = Object.keys(CRAZY_MAPS) as CrazyMapId[];
const seen = (events: readonly CrazyEvent[], kind: CrazyEvent['t']): CrazyEvent[] => events.filter((e) => e.t === kind);

/** 사람마다 다른 줄의 왼쪽 끝에 서 있다. */
function track(players: number, options: ArenaOptions = {}): CrazyMatch {
  const match = arena(players, options);
  match.players.forEach((_, seat) => put(match, seat, 0, seat * 3));
  return match;
}
/** 모두 오른쪽으로 걷는다. users 는 비상용 키도 누르고 있는 자리다. 한 틱에 간 거리를 돌려준다. */
function stride(match: CrazyMatch, ticks: number, users: readonly number[] = []): number[] {
  const before = match.players.map((p) => p.x);
  run(match, ticks, Object.fromEntries(match.players.map((p) => [p.seat, { dir: RIGHT, use: users.includes(p.seat) }])));
  return match.players.map((p, i) => (p.x - before[i]) / ticks);
}

// ── 규칙 ──────────────────────────────────────────────────────────────────────

test('켠 사람은 그대로 걷고, 남들은 우리 팀까지 느려진다. 켠 틱부터 모두에게 똑같이 듣는다', () => {
  const match = track(4, { mode: 'team', teams: [0, 0, 1, 1], kits: ['none', 'sande', 'none', 'none'] }), full = CRAZY_TUNE.walk / 60;
  const [a, me, b, c] = stride(match, 60, [1]);
  assert.ok(near(me, full) && near(a, full * SLOW) && near(b, full * SLOW) && near(c, full * SLOW), JSON.stringify([a, me, b, c]));
});

test('한 판에 한 번이고 3초 뒤에 풀린다', () => {
  const match = track(2, { kits: ['sande', 'none'] });
  assert.deepEqual(tap(match, 0, 'use'), [{ t: 'sande', seat: 0 }]);
  assert.equal(match.players[0].kit, 'none');
  assert.equal(LONG, 180);
  const slow = (seat: number) => near(speedOf(match, match.players[seat]), CRAZY_TUNE.walk * SLOW);
  run(match, LONG - 3);
  assert.ok(slow(1) && !slow(0));
  run(match, 1);
  assert.ok(slow(1)); // 켠 틱까지 세어 180틱째
  run(match, 1);
  assert.ok(!slow(1));
  assert.deepEqual(tap(match, 0, 'use'), []);
});

test('둘이 함께 켜면 둘 다 제 속도이고, 켜지 않은 사람만 느리다', () => {
  const match = track(3, { kits: ['sande', 'none', 'sande'] }), full = CRAZY_TUNE.walk / 60, [a, b, c] = stride(match, 30, [0, 2]);
  assert.ok(near(a, full) && near(c, full) && near(b, full * SLOW));
});

test('콜라 · 탈것 · 겨눔 · 껍질 위에서도 똑같이 느려지고, 갇힌 방울은 그대로 떠간다', () => {
  const pace = (set: (match: CrazyMatch) => void): number => {
    const speeds = [false, true].map((on) => {
      const match = track(2);
      set(match);
      if (on) match.players[0].sandeUntil = 1e6;
      return speedOf(match, match.players[1]);
    });
    return speeds[1] / speeds[0];
  };
  assert.ok(near(pace((m) => { m.players[1].colaUntil = 1e6; }), SLOW));
  assert.ok(near(pace((m) => { m.players[1].ride = 2; }), SLOW));
  assert.ok(near(pace((m) => { m.players[1].aim = 5; }), SLOW));
  assert.equal(pace((m) => { m.players[1].state = 'caught'; }), 1);
  const slid = [false, true].map((on) => { const match = track(2); if (on) match.players[0].sandeUntil = 1e6; match.players[1].slide = RIGHT; run(match, 20); return match.players[1].x; });
  assert.ok(near(slid[1] / slid[0], SLOW));
});

test('갇히면 그 자리에서 풀린다. 갇혀 있거나 미끄러지는 동안에는 켜지지 않는다', () => {
  const match = track(2, { kits: ['sande', 'none'] }), [me] = match.players;
  tap(match, 0, 'use');
  match.balloons.push({ id: 90, owner: 1, x: 0, z: 0, from: 0, at: match.tick + 1, reach: 1, pass: 3, roll: 0, hop: 1e9 });
  run(match, 2);
  assert.deepEqual([me.state, me.sandeUntil], ['caught', 0]);
  assert.ok(near(speedOf(match, match.players[1]), CRAZY_TUNE.walk));

  for (const more of [{ state: 'caught' as const, popAt: 1e6 }, { slide: 1 as const }]) {
    const stuck = track(2, { kits: ['sande', 'none'] });
    Object.assign(stuck.players[0], more);
    assert.deepEqual(seen(run(stuck, 1, { 0: { use: true } }), 'sande'), []);
    assert.equal(stuck.players[0].kit, 'sande');
  }
});

test('약국 봉투에서는 나오지 않고, 판은 여전히 글로 옮겨도 같다', () => {
  const kits = new Set<string>();
  for (let seed = 1; seed <= 60; seed++) { const match = arena(2, { seed }); grantCrazy(match, 0, ITEM.pharmacy); kits.add(match.players[0].kit); }
  assert.deepEqual([...kits].sort(), ['mask', 'spray']);
  const match = track(2, { kits: ['sande', 'none'] });
  tap(match, 0, 'use');
  assert.deepEqual(JSON.parse(JSON.stringify(match)), match);
});

// ── 재우기: 거대 명훈카와도 느려진다 ──────────────────────────────────────────

type Den = CrazyMatch & { boss: CrazyBoss };
/** 거대 명훈카와가 막 뛰어올랐다. */
function leaping(seed = 7): Den {
  const match = createCrazyMatch({ seed, mode: 'boss', map: MAPS[seed % MAPS.length], tune: { ...CRAZY_TUNE, poopFrom: 0 }, players: Array.from({ length: 3 }, () => ({ team: 0 as const, kit: 'none' as const })) }) as Den;
  for (const p of match.players) p.safeUntil = 1e9;
  Object.assign(match.boss, { hops: 1, until: match.tick + 1 });
  run(match, 1);
  return match;
}
const flight = (match: Den): number => { const from = match.tick; while (match.boss.act === 'leap') run(match, 1); return match.tick - from; };

test('거대 명훈카와도 같은 만큼 느려져, 켠 동안 늦게 떨어지고 오래 쉰다', () => {
  const usual = flight(leaping()), slowed = leaping(), rest = leaping();
  slowed.players[1].sandeUntil = 1e6;
  assert.ok(Math.abs(flight(slowed) - usual / SLOW) <= 1);
  rest.players[1].sandeUntil = rest.tick + 41; // 떠 있는 동안 40틱만
  assert.equal(flight(rest), Math.ceil(usual + 40 * (1 - SLOW) - 1e-6));
  // 하던 몸짓은 뒤로 되감기지 않고 그만큼 천천히 나아간다.
  const match = leaping();
  run(match, 20);
  match.players[1].sandeUntil = 1e6;
  const part = () => (match.tick - match.boss.from) / (match.boss.until - match.boss.from), before = part();
  run(match, 10);
  assert.ok(near(part() - before, (10 * SLOW) / (match.boss.until - match.boss.from), 1e-6));
});

test('예보: 켜져 있는 동안의 떨어질 때도 규칙과 틱까지 같다', () => {
  for (let seed = 1; seed <= 18; seed++) {
    const match = leaping(seed);
    if (seed % 2) match.boss.drowsy = match.boss.full - 1;
    run(match, seed);
    match.players[seed % 3].sandeUntil = match.tick + 1 + seed * 5;
    const cast = forecast(match), at = landsAt(match);
    let fell = 0;
    while (match.tick < at + 40) {
      if (seen(stepCrazy(match, match.players.map(() => IDLE)), 'slam').length > 0) fell = match.tick;
      const gas = gasNow(match);
      for (let cell = 0; cell < CRAZY_CELLS; cell++) if (match.blocks[cell] === BLOCK.none) assert.equal(dangerAt(cast, cell, match.tick), gas[cell] !== GAS.none, `씨앗 ${seed} 틱 ${match.tick} 칸 ${cell}`);
    }
    assert.equal(fell, at, `씨앗 ${seed}`);
  }
});

// ── 연습 상대 ─────────────────────────────────────────────────────────────────

/** 자리 1 이 한 줄 통로에 서 있고, 곧 터질 풍선의 줄기에서 벗어나려면 여섯 칸을 걸어야 한다. 제 속도면 넉넉하고 느려지면 못 벗어난다. */
function alley(seed: number): CrazyMatch {
  const match = arena(2, { seed, kits: ['sande', 'none'] });
  for (let x = 0; x < 15; x++) block(match, x, 5, WALL), block(match, x, 7, WALL);
  block(match, 1, 6, WALL);
  put(match, 0, 7, 2); put(match, 1, 3, 6);
  match.balloons.push({ id: match.nextId++, owner: 0, x: 2, z: 6, from: match.tick - 60, at: match.tick + 140, reach: 6, pass: 0, roll: 0, hop: 1e9 });
  return match;
}

test('연습 상대는 남이 느려지면 못 빠져나갈 때 켠다. 도망칠 데가 넉넉하면 아껴 둔다', () => {
  let used = 0, wasted = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const tight = alley(seed), bot = createCrazyBot(0, { skill: 2, seed });
    for (let i = 0; i < 60; i++) used += seen(stepCrazy(tight, [bot.think(tight), IDLE]), 'sande').length;
    const wide = arena(2, { seed, kits: ['sande', 'none'] }), calm = createCrazyBot(0, { skill: 2, seed });
    put(wide, 0, 2, 2); put(wide, 1, 6, 6);
    for (let i = 0; i < 60; i++) wasted += seen(stepCrazy(wide, [calm.think(wide), IDLE]), 'sande').length;
  }
  assert.deepEqual([used, wasted], [8, 0]);
});

test('연습 상대: 거대 명훈카와가 바로 위로 뛰어오르면 켜서 시간을 번다', () => {
  let used = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const match = arena(2, { mode: 'boss', seed, kits: ['sande', 'none'] }) as Den, bot = createCrazyBot(0, { skill: 2, seed });
    put(match, 0, 3, 6); put(match, 1, 14, 12);
    Object.assign(match.boss, { act: 'leap', x: 3, z: 6, fromX: 7, fromZ: 6, from: match.tick, until: match.tick + 40 });
    for (let i = 0; i < 39; i++) used += seen(stepCrazy(match, [bot.think(match), IDLE]), 'sande').length;
  }
  assert.ok(used >= 6, String(used));
});

// ── 화면에 적히는 말 ──────────────────────────────────────────────────────────

test('내 아이템: 켠 사람에게는 남은 초가, 느려진 사람에게는 누구 때문인지가 보인다', () => {
  const match = track(3, { kits: ['sande', 'none', 'none'] }), names = ['한솔', '가스과장', '뿡대리'], hud = (mine: number[]) => crazyHud(match, mine, names);
  assert.deepEqual([hud([0]).mine[0].spells, hud([1]).alerts], [[], []]);
  tap(match, 0, 'use');
  assert.deepEqual(hud([0]).mine[0].spells, [{ kind: 'sande', left: 3 }]);
  assert.deepEqual(hud([0]).alerts, []);
  assert.deepEqual(hud([1]).mine[0].spells, [{ kind: 'slow', left: 3 }]);
  assert.deepEqual(hud([1]).alerts, ['한솔의 산데비스탄! 3초 동안 느려져요']);
  match.players[1].state = 'out';
  assert.deepEqual([hud([1]).mine[0].spells, hud([1]).alerts], [[], []]);
  run(match, LONG);
  assert.deepEqual([hud([0]).mine[0].spells, hud([2]).mine[0].spells, hud([2]).alerts], [[], [], []]);
});
