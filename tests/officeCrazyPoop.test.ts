/** 미친놈들 아케이드 — 규칙(설계 §5.6 · §5.9 · §5.10 · §5.11): 응가 · 조여 오기 · 진 사람의 창문 방구 · 웃긴 상. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { crazyAwards } from '../src/features/office/crazy/rules/awards.ts';
import { closeTick, gasNow, startClosing } from '../src/features/office/crazy/rules/gas.ts';
import { CRAZY_MAPS } from '../src/features/office/crazy/rules/maps.ts';
import { poopAim } from '../src/features/office/crazy/rules/poop.ts';
import { GAS, ITEM, cellOf } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyMatch } from '../src/features/office/crazy/rules/types.ts';
import { arena, block, blockAt, item, itemAt, near, put, run, tap } from './helpers/crazyMatch.ts';

const LEFT = 3, RIGHT = 4;
const BOX = 1, DRAWER = 2, WALL = 3, POOP = 4;

/** 떨어진 뒤 냄새가 나기까지 · 끝까지 번지는 틱. */
const WAIT = 120, CREEP = 72;

const gasOf = (match: CrazyMatch, kind: number): number[] => [...gasNow(match)].flatMap((k, cell) => (k === kind ? [cell] : []));

/** 응가 셋을 든 자리 0 이 (2,5) 에서 오른쪽을 본다. 나머지는 멀리 있다. */
function thrower(): CrazyMatch {
  const match = arena(3);
  put(match, 0, 2, 5); put(match, 1, 0, 12); put(match, 2, 14, 12);
  Object.assign(match.players[0], { face: RIGHT, hand: [ITEM.poop, ITEM.poop, ITEM.poop] });
  return match;
}

/** 자리 1 이 던진 응가가 (7,6) 에 막 떨어진 판. 아무도 가스 안에 없다. */
function landed(prepare?: (match: CrazyMatch) => void): CrazyMatch {
  const match = arena(3);
  put(match, 0, 0, 0); put(match, 1, 0, 12); put(match, 2, 14, 12);
  prepare?.(match);
  match.tosses.push({ id: match.nextId++, owner: 1, fromX: 1, fromZ: 12, x: 7, z: 6, from: match.tick, at: match.tick + 1 });
  run(match, 1);
  assert.equal(blockAt(match, 7, 6), POOP);
  return match;
}

/** 정해진 틱에 터질 풍선을 바로 놓는다. */
function bomb(match: CrazyMatch, x: number, z: number, after: number, reach = 1): void {
  match.balloons.push({ id: match.nextId++, owner: 2, x, z, from: match.tick, at: match.tick + after, reach, pass: 0 });
}

// ── 던지기 ────────────────────────────────────────────────────────────────────

test('응가 키를 누르고 있으면 겨눈 자리가 1칸에서 6칸까지 멀어지고, 떼면 그 자리로 던진다', () => {
  const match = thrower();
  assert.equal(poopAim(match, 0), null);
  run(match, 9, { 0: { toss: true } });
  assert.deepEqual(poopAim(match, 0), { x: 3, z: 5 });
  run(match, 1, { 0: { toss: true } });
  assert.deepEqual(poopAim(match, 0), { x: 4, z: 5 });
  run(match, 90, { 0: { toss: true } });
  assert.deepEqual(poopAim(match, 0), { x: 8, z: 5 });
  assert.deepEqual(run(match, 1).filter((e) => e.t === 'toss'), [{ t: 'toss', seat: 0, fromX: 2, fromZ: 5, x: 8, z: 5 }]);
  assert.equal(match.players[0].hand.length, 2);
  assert.equal(poopAim(match, 0), null);
});

test('판이 시작되고 얼마 동안은 응가를 겨눌 수 없다 — 막힌 시작 구석에 바로 던지지 못하게', () => {
  const match = thrower();
  match.tune.poopFrom = 2;
  run(match, 119, { 0: { toss: true } });
  assert.equal(poopAim(match, 0), null);
  assert.equal(run(match, 1).filter((e) => e.t === 'toss').length, 0);
  assert.equal(match.players[0].hand.length, 3);
  run(match, 5, { 0: { toss: true } });
  assert.deepEqual(poopAim(match, 0), { x: 3, z: 5 });
});

test('겨누는 동안에는 걷는 속도가 절반이다', () => {
  const match = thrower();
  run(match, 60, { 0: { toss: true, dir: RIGHT } });
  assert.ok(near(match.players[0].x, 2 + match.tune.walk / 2, 0.001), String(match.players[0].x));
});

test('응가가 없으면 겨눌 수 없다', () => {
  const match = thrower();
  match.players[0].hand = [];
  run(match, 20, { 0: { toss: true } });
  assert.equal(poopAim(match, 0), null);
  assert.deepEqual(run(match, 1).filter((e) => e.t === 'toss'), []);
});

test('겨눈 칸이 막혀 있으면 가까운 빈 칸으로 옮겨 잡되, 내가 선 칸은 고르지 않는다', () => {
  const match = thrower();
  block(match, 3, 5, WALL);
  run(match, 1, { 0: { toss: true } });
  assert.deepEqual(poopAim(match, 0), { x: 4, z: 5 }); // 벽 너머
  block(match, 4, 5, BOX);
  const spot = poopAim(match, 0)!;
  assert.deepEqual([spot.x, Math.abs(spot.z - 5)], [3, 1]);
  put(match, 0, 13, 5);
  run(match, 60, { 0: { toss: true } });
  assert.deepEqual(poopAim(match, 0), { x: 14, z: 5 }); // 판 밖으로는 못 던진다
});

test('겨누는 중에 갇히면 겨눔이 풀리고, 키를 떼도 던져지지 않으며 응가는 줄지 않는다', () => {
  const match = thrower();
  run(match, 20, { 0: { toss: true } });
  match.jets.push({ id: match.nextId++, owner: 1, x: 2, z: 5, arms: [0, 0, 0, 0], from: match.tick, until: match.tick + 2 });
  run(match, 1, { 0: { toss: true } });
  assert.equal(match.players[0].state, 'caught');
  assert.equal(poopAim(match, 0), null);
  run(match, 5, { 0: { toss: true } });
  assert.deepEqual(run(match, 1).filter((e) => e.t === 'toss'), []);
  assert.equal(match.players[0].hand.length, 3);
});

test('응가는 0.8초 뒤에 떨어져 블록이 되고, 그사이에 자리가 막히면 가까운 빈 칸에 떨어진다', () => {
  for (const late of [false, true]) {
    const match = thrower();
    run(match, 20, { 0: { toss: true } }); // 3칸 앞
    run(match, 1);
    run(match, 46);
    if (late) block(match, 5, 5, WALL);
    run(match, 1);
    assert.notEqual(blockAt(match, 5, 5), POOP);
    const splat = run(match, 1).find((e) => e.t === 'splat')!;
    assert.deepEqual([splat.x, splat.z], late ? [6, 5] : [5, 5]);
    assert.equal(blockAt(match, splat.x, splat.z), POOP);
  }
});

// ── 가스 ──────────────────────────────────────────────────────────────────────

test('떨어진 응가는 2초 동안 부글거리기만 하다가, 가운데부터 1.2초에 걸쳐 5×5 로 둥글게 번진다', () => {
  const match = landed((m) => block(m, 9, 8, WALL));
  assert.deepEqual(run(match, WAIT - 1).map((e) => e.t), []);
  assert.equal(gasOf(match, GAS.poop).length, 0);
  assert.deepEqual(run(match, 1), [{ t: 'stink', x: 7, z: 6 }]);
  assert.deepEqual(gasOf(match, GAS.poop), [cellOf(7, 6)]);
  const sizes = new Set<number>();
  for (let i = 0; i < CREEP; i++) { sizes.add(gasOf(match, GAS.poop).length); run(match, 1); }
  assert.deepEqual([...sizes], [1, 5, 9, 13, 21]);
  assert.equal(gasOf(match, GAS.poop).length, 24); // 25칸에서 막힌 한 칸을 뺀 것
});

test('냄새는 나기 시작한 뒤로 4초 머물고, 걷히면 굳은 블록이 된다', () => {
  const match = landed();
  run(match, WAIT + 239);
  assert.equal(gasOf(match, GAS.poop).length, 25);
  assert.deepEqual(run(match, 1).map((e) => e.t), ['harden']);
  assert.equal(gasOf(match, GAS.poop).length, 0);
  assert.equal(blockAt(match, 7, 6), POOP);
});

test('부글거리는 동안 두 번 맞아 부서지면 냄새가 아예 나지 않는다', () => {
  const match = landed();
  bomb(match, 8, 6, 10); bomb(match, 6, 6, 60);
  const events = run(match, 400);
  assert.deepEqual(events.filter((e) => e.t === 'crack' || e.t === 'break' || e.t === 'stink' || e.t === 'harden').map((e) => e.t), ['crack', 'break']);
  assert.equal(match.poops.length, 0);
});

test('부글거리는 시간과 번지는 시간은 떨어질 때 정해진다 — 조절판을 바꿔도 이미 떨어진 응가는 그대로다', () => {
  const match = landed();
  match.tune = { ...match.tune, poopStew: 0, poopCreep: 0.2, poopGas: 1 };
  run(match, WAIT - 1);
  assert.equal(gasOf(match, GAS.poop).length, 0);
  run(match, 1 + CREEP);
  assert.equal(gasOf(match, GAS.poop).length, 25);
  match.tosses.push({ id: match.nextId++, owner: 1, fromX: 1, fromZ: 12, x: 2, z: 2, from: match.tick, at: match.tick + 1 });
  assert.ok(run(match, 1).some((e) => e.t === 'stink' && e.x === 2)); // 새로 떨어진 것은 바뀐 값이다: 떨어지자마자 난다
});

test('응가 가스에는 던진 사람도 갇힌다', () => {
  const match = landed((m) => put(m, 1, 9, 6));
  assert.deepEqual(run(match, WAIT).filter((e) => e.t === 'caught'), []); // 부글거리는 동안에는 괜찮다
  const caught = run(match, CREEP).filter((e) => e.t === 'caught');
  assert.deepEqual(caught, [{ t: 'caught', seat: 1, by: 1, gas: GAS.poop }]);
  assert.equal(match.players[1].tally.self, 1);
});

test('응가 가스는 블록을 부수거나 풍선을 터뜨리지 않고 아이템도 그대로 둔다', () => {
  const match = landed((m) => { block(m, 8, 6, BOX); item(m, 6, 6, 1); bomb(m, 7, 5, 9999); });
  run(match, WAIT + 100);
  assert.ok(gasOf(match, GAS.poop).includes(cellOf(6, 6)));
  assert.equal(blockAt(match, 8, 6), BOX);
  assert.equal(itemAt(match, 6, 6), 1);
  assert.equal(match.balloons.length, 1);
});

test('가스가 있는 동안의 응가는 두 번 맞아야 부서지고, 부서지면 가스도 바로 걷힌다', () => {
  const match = landed();
  run(match, WAIT + CREEP);
  bomb(match, 8, 6, 10); bomb(match, 6, 6, 60);
  const first = run(match, 50); // 첫 줄기가 0.5초 머물러도 한 번 맞은 것이다
  assert.deepEqual(first.filter((e) => e.t === 'crack' || e.t === 'break').map((e) => e.t), ['crack']);
  assert.equal(blockAt(match, 7, 6), POOP);
  const second = run(match, 10);
  assert.deepEqual(second.filter((e) => e.t === 'break').map((e) => [e.x, e.z, e.block, e.item]), [[7, 6, POOP, 0]]);
  assert.equal(blockAt(match, 7, 6), 0);
  assert.equal(gasOf(match, GAS.poop).length, 0);
});

test('두 풍선이 한꺼번에 치면 두 번 맞은 것이다', () => {
  const match = landed();
  bomb(match, 8, 6, 10); bomb(match, 6, 6, 10);
  run(match, 10);
  assert.equal(blockAt(match, 7, 6), 0);
});

test('가스가 걷힌 응가는 한 번에 부서지고 밀 수 있다. 가스가 있는 동안에는 밀리지 않는다', () => {
  const match = landed();
  match.players[0].safeUntil = 99999;
  put(match, 0, 6, 6);
  run(match, 60, { 0: { dir: RIGHT } }); // 부글거리는 동안에도 밀리지 않는다
  run(match, WAIT);
  run(match, 60, { 0: { dir: RIGHT } });
  assert.equal(blockAt(match, 7, 6), POOP);
  run(match, 120);
  run(match, 18, { 0: { dir: RIGHT } });
  assert.deepEqual([blockAt(match, 7, 6), blockAt(match, 8, 6)], [0, POOP]);
  put(match, 0, 0, 0);
  bomb(match, 9, 6, 5);
  run(match, 5);
  assert.equal(blockAt(match, 8, 6), 0);
});

test('떨어진 자리에 서 있던 사람은 걸어 나갈 수 있고, 나온 뒤에는 막힌다', () => {
  const match = landed((m) => { m.players[0].safeUntil = 99999; put(m, 0, 7.2, 6); });
  run(match, 30, { 0: { dir: RIGHT } });
  assert.ok(match.players[0].x > 8.2);
  run(match, 60, { 0: { dir: LEFT } });
  assert.equal(match.players[0].x, 8);
});

// ── 조여 오기 ─────────────────────────────────────────────────────────────────

/** 사람 셋을 가운데 모아 두고 그 틱까지 건너뛴 판(그 앞의 겹은 아직 차지 않은 때로만 건너뛴다). */
function late(tick: number): CrazyMatch {
  const match = arena(3);
  put(match, 0, 7, 6); put(match, 1, 5, 6); put(match, 2, 9, 6);
  match.tick = tick;
  return match;
}

test('2분 30초에 바깥 겹이 차고 6초마다 한 겹씩 좁아져 한가운데가 마지막이다', () => {
  const match = late(8878);
  assert.deepEqual([closeTick(match, 0, 0), closeTick(match, 14, 12), closeTick(match, 1, 1), closeTick(match, 6, 6), closeTick(match, 8, 6), closeTick(match, 7, 6)],
    [9000, 9000, 9360, 11160, 11160, 11340]);
  assert.deepEqual(run(match, 2).filter((e) => e.t === 'close-warn'), [{ t: 'close-warn', ring: 0 }]);
  assert.equal(match.tick, 8880);
  run(match, 119);
  assert.equal(gasOf(match, GAS.close).length, 0);
  assert.deepEqual(run(match, 1).filter((e) => e.t === 'close'), [{ t: 'close', ring: 0 }]);
  assert.equal(gasOf(match, GAS.close).length, 52);
  match.players.forEach((p) => { p.safeUntil = 99999; });
  run(match, 11339 - 9000);
  assert.equal(gasOf(match, GAS.close).length, 15 * 13 - 1);
  run(match, 1);
  assert.equal(gasOf(match, GAS.close).length, 15 * 13);
});

test('큰 판도 바깥부터 한 겹씩 좁아져 한가운데가 마지막이고, 판 밖에는 방귀가 없다', () => {
  for (const [map, w, h, rings] of [['ship', 19, 15, 7], ['roof', 23, 17, 8]] as const) {
    const match = arena(2, { map }), mid = [(w - 1) / 2, (h - 1) / 2] as const;
    assert.deepEqual([closeTick(match, 0, 0), closeTick(match, w - 1, h - 1), closeTick(match, mid[0] - 1, mid[1]), closeTick(match, ...mid)], [9000, 9000, 9000 + rings * 360, 9000 + rings * 360 + 180], map);
    for (const p of match.players) p.safeUntil = 99999;
    startClosing(match);
    match.tick = match.closing!.from + rings * 360 + 179;
    assert.equal(gasOf(match, GAS.close).length, w * h - 1, map);
    match.tick++;
    assert.equal(gasOf(match, GAS.close).length, w * h, map);
  }
});

test('조여 온 자리의 부서지는 블록은 아이템 없이 부서지고, 막힌 블록 · 풍선 · 아이템은 그대로다', () => {
  const match = late(8990);
  startClosing(match);
  match.tick = match.closing!.from - 1;
  match.tune.itemChance = 1;
  block(match, 0, 0, BOX); block(match, 1, 0, DRAWER); block(match, 2, 0, WALL); item(match, 4, 0, 1); bomb(match, 6, 0, 9999);
  run(match, 1);
  assert.deepEqual([blockAt(match, 0, 0), blockAt(match, 1, 0), blockAt(match, 2, 0)], [0, 0, WALL]);
  assert.deepEqual([itemAt(match, 0, 0), itemAt(match, 1, 0), itemAt(match, 4, 0)], [0, 0, 1]);
  assert.equal(match.balloons.length, 1);
  assert.equal(gasNow(match)[cellOf(2, 0)], 0);
});

test('조여 온 방귀 속에서는 우리 팀이 닿아도 못 구하지만 방향제는 듣는다', () => {
  const match = arena(4, { mode: 'team', teams: [0, 0, 1, 1], kits: ['spray'] });
  put(match, 0, 0, 5); put(match, 1, 0, 5.3); put(match, 2, 7, 6); put(match, 3, 9, 6);
  match.players[1].safeUntil = 99999;
  startClosing(match);
  match.tick = match.closing!.from;
  run(match, 40);
  assert.equal(match.players[0].state, 'caught');
  run(match, 1, { 0: { use: true } });
  assert.equal(match.players[0].state, 'on');
});

test('조여 온 방귀 속에서도 적이 닿으면 터진다', () => {
  const match = arena(3);
  put(match, 0, 0, 5); put(match, 1, 0, 5.3); put(match, 2, 7, 6);
  match.players[1].safeUntil = 99999;
  startClosing(match);
  match.tick = match.closing!.from;
  run(match, 19);
  assert.equal(match.players[0].state, 'out');
});

test('예고가 뜨기 전에는 조절판을 따르고, 뜬 뒤에는 정해진 시각을 지킨다', () => {
  const match = late(100);
  match.tune = { ...match.tune, closeAt: 60, closeGap: 2 };
  assert.equal(closeTick(match, 1, 1), 3720);
  match.tune = { ...match.tune, closeAt: 1 }; // 이미 지난 시각으로 당기면 2초 예고부터 한다
  run(match, 1);
  assert.equal(closeTick(match, 0, 0), 101 + 120);
  match.tune = { ...match.tune, closeAt: 150, closeGap: 9 };
  run(match, 1);
  assert.deepEqual([closeTick(match, 0, 0), closeTick(match, 1, 1)], [221, 341]);
});

test('지금부터 조여 오게 해도 첫 겹부터 예고가 난다', () => {
  const match = late(100);
  startClosing(match);
  assert.deepEqual(run(match, 125).filter((e) => e.t === 'close-warn' || e.t === 'close'), [{ t: 'close-warn', ring: 0 }, { t: 'close', ring: 0 }]);
});

test('판이 끝나면 더 조여 오지 않는다 — 결과를 보는 동안 예고도 없고, 이미 찬 곳은 그대로다', () => {
  const early = late(8878);
  early.over = { at: early.tick, winner: 0 };
  assert.deepEqual(run(early, 300), []);
  const half = late(8878);
  run(half, 9000 - 8878);
  assert.equal(gasOf(half, GAS.close).length, 52);
  half.over = { at: half.tick, winner: 0 };
  assert.deepEqual(run(half, 60 * 60), []);
  assert.equal(gasOf(half, GAS.close).length, 52);
});

// ── 창문 방구 ─────────────────────────────────────────────────────────────────

/** 자리 0 이 지고 가운데 창문에 서 있는 판. */
function ghost(): CrazyMatch {
  const match = arena(4);
  put(match, 1, 0, 12); put(match, 2, 14, 12); put(match, 3, 7, 12);
  Object.assign(match.players[0], { state: 'out', window: 2, puffAt: 0 });
  return match;
}

test('진 사람은 창문을 옮겨 다니며 10초에 한 번 방구를 뀌어 넣는다', () => {
  const match = ghost();
  run(match, 1, { 0: { dir: RIGHT } }); run(match, 1);
  assert.equal(match.players[0].window, 3);
  assert.deepEqual(run(match, 1, { 0: { drop: true } }), [{ t: 'puff-warn', seat: 0, x: CRAZY_MAPS.office.windows[3] }]);
  run(match, 47);
  assert.equal(gasOf(match, GAS.puff).length, 0);
  assert.deepEqual(run(match, 1), [{ t: 'puff', seat: 0, x: 10, len: 6 }]);
  assert.deepEqual(gasOf(match, GAS.puff), [0, 1, 2, 3, 4, 5].map((z) => cellOf(10, z)));
  run(match, 30);
  assert.equal(gasOf(match, GAS.puff).length, 0);
  assert.deepEqual(tap(match, 0, 'drop'), []);
  run(match, 600);
  assert.equal(tap(match, 0, 'drop').length, 1);
});

test('창문은 다섯이고 끝에서 더 가지 않는다', () => {
  const match = ghost();
  assert.equal(CRAZY_MAPS.office.windows.length, 5);
  for (let i = 0; i < 9; i++) { run(match, 1, { 0: { dir: LEFT } }); run(match, 1); }
  assert.equal(match.players[0].window, 0);
});

test('창문 방구는 블록 앞에서 멈추고 아무것도 부수지 않으며, 닿으면 갇히고 뀐 사람의 공이다', () => {
  const match = ghost();
  block(match, 7, 3, BOX); item(match, 7, 1, 1); bomb(match, 7, 0, 9999);
  put(match, 1, 7, 2);
  tap(match, 0, 'drop');
  const events = run(match, 48);
  assert.equal(events.find((e) => e.t === 'puff')?.len, 3);
  assert.deepEqual(events.filter((e) => e.t === 'caught'), [{ t: 'caught', seat: 1, by: 0, gas: GAS.puff }]);
  assert.equal(match.players[0].tally.caught, 1);
  assert.deepEqual([blockAt(match, 7, 3), itemAt(match, 7, 1), match.balloons.length], [BOX, 1, 1]);
});

test('조절판에서 끄면 뀔 수 없다', () => {
  const match = ghost();
  match.tune.puffs = false;
  assert.deepEqual(tap(match, 0, 'drop'), []);
});

test('지면 가까운 창문에 서고, 터진 직후 1초는 눌러도 듣지 않는다', () => {
  const match = arena(3);
  put(match, 0, 5, 5); put(match, 1, 0, 12); put(match, 2, 14, 12);
  Object.assign(match.players[0], { state: 'caught', caughtAt: 0, popAt: 1 });
  run(match, 1);
  assert.deepEqual([match.players[0].state, CRAZY_MAPS.office.windows[match.players[0].window]], ['out', 4]);
  assert.deepEqual(tap(match, 0, 'drop'), []);
  run(match, 60);
  assert.equal(tap(match, 0, 'drop').length, 1);
});

// ── 웃긴 상 ───────────────────────────────────────────────────────────────────

test('방귀왕 · 자폭왕 · 구조왕을 뽑고, 해당하는 사람이 없으면 뽑지 않으며, 같은 수면 함께 받는다', () => {
  const match = arena(4);
  assert.deepEqual(crazyAwards(match), []);
  match.players[1].tally = { caught: 3, self: 0, saved: 0 };
  match.players[2].tally = { caught: 3, self: 2, saved: 0 };
  assert.deepEqual(crazyAwards(match), [
    { id: 'king', seats: [1, 2], count: 3 },
    { id: 'self', seats: [2], count: 2 },
  ]);
  match.players[0].tally.saved = 1;
  assert.deepEqual(crazyAwards(match).at(-1), { id: 'saver', seats: [0], count: 1 });
});
