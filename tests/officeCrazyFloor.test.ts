/** 미친놈들 아케이드 — 맵마다의 장치: 덤불(숨기) · 벨트(실어 나르기) · 변기(다음 변기로) · 보물칸(해적 명훈카와). */
import assert from 'node:assert/strict';
import test from 'node:test';
import { CRAZY_MAPS } from '../src/features/office/crazy/rules/maps.ts';
import { bossJets } from '../src/features/office/crazy/rules/boss.ts';
import { gasNow, puffReach } from '../src/features/office/crazy/rules/gas.ts';
import { seesBalloon, seesPerson } from '../src/features/office/crazy/rules/hide.ts';
import { throwSpot } from '../src/features/office/crazy/rules/poop.ts';
import { stepCrazy } from '../src/features/office/crazy/rules/step.ts';
import { CRAZY_STEP, CRAZY_W, FLOOR, ITEM, cellOf } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyDir, CrazyMapId, CrazyMatch } from '../src/features/office/crazy/rules/types.ts';
import { IDLE, arena, block, blockAt, itemAt, near, put, run, tap } from './helpers/crazyMatch.ts';

const UP = 1, DOWN = 2, LEFT = 3, RIGHT = 4, BOX = 1, WALL = 3, FENCE = 6;
const at = (cell: number) => ({ x: cell % CRAZY_W, z: Math.floor(cell / CRAZY_W) });
/** 그 맵에서 그 바닥이 깔린 칸 모두. */
const cellsOf = (map: CrazyMapId, kind: number): number[] => CRAZY_MAPS[map].floor.flatMap((floor, cell) => (floor === kind ? [cell] : []));
const spot = (match: CrazyMatch, seat = 0) => [match.players[seat].x, match.players[seat].z];

test('벨트는 고리로 이어져 있고, 변기는 넷이 시계 방향이며, 보물칸은 해적선의 한가운데다', () => {
  const { floor } = CRAZY_MAPS.belt, belts = [1, 2, 3, 4].flatMap((dir) => cellsOf('belt', dir));
  assert.ok(belts.length >= 30, String(belts.length));
  // 어디에서 실려 가도 벨트를 벗어나지 않고 한 바퀴를 돌아 제자리로 온다.
  let cell = belts[0];
  for (let i = 0; i < belts.length; i++) {
    const [sx, sz] = CRAZY_STEP[floor[cell]], { x, z } = at(cell);
    cell = cellOf(x + sx, z + sz);
    assert.ok(floor[cell] >= 1 && floor[cell] <= 4, `${at(cell).x},${at(cell).z}`);
  }
  assert.equal(cell, belts[0]);
  const { toilets, w, h } = CRAZY_MAPS.toilet;
  assert.deepEqual([...toilets].sort((a, b) => a - b), cellsOf('toilet', FLOOR.toilet));
  assert.deepEqual(toilets.map((t) => [at(t).x < w / 2 ? 'L' : 'R', at(t).z < h / 2 ? 'T' : 'B'].join('')), ['LT', 'RT', 'RB', 'LB']);
  assert.deepEqual(cellsOf('ship', FLOOR.treasure), [cellOf(9, 7)]);
  // 덤불은 서교동 · 캠핑장 · 훈련장에만 있고, 캠핑장은 빈 칸의 절반이 넘는다.
  assert.deepEqual((Object.keys(CRAZY_MAPS) as CrazyMapId[]).filter((map) => cellsOf(map, FLOOR.bush).length > 0), ['town', 'camp', 'drill']);
  const camp = CRAZY_MAPS.camp, open = camp.blocks.filter((kind, i) => kind === 0 && at(i).x < camp.w && at(i).z < camp.h).length;
  assert.ok(cellsOf('camp', FLOOR.bush).length > open / 2);
});

// ── 철조망 ────────────────────────────────────────────────────────────────────

const lone = (x: number, z: number, over: object = {}) => ({ id: 1, owner: 1, x, z, from: 0, at: 1, reach: 4, pass: 0, roll: 0 as const, hop: 0, ...over });

test('철조망: 방귀 줄기는 지나가 너머의 사람을 가두고 상자를 부순다. 철조망은 그대로 남는다', () => {
  const match = arena(2);
  put(match, 0, 7, 5); put(match, 1, 14, 12);
  block(match, 6, 5, FENCE); block(match, 8, 5, BOX);
  match.balloons.push(lone(5, 5));
  run(match, 2);
  assert.deepEqual([match.jets[0].arms[3], blockAt(match, 6, 5), blockAt(match, 8, 5)], [2, FENCE, 0]);
  assert.deepEqual([match.players[0].state, match.players[0].caughtBy, gasNow(match)[cellOf(7, 5)]], ['caught', 1, 1]);
});

test('철조망: 사람도 찬 풍선도 지나가지 못하고, 밀거나 부술 수 없다', () => {
  const match = arena(2);
  put(match, 0, 3, 5); put(match, 1, 14, 12);
  match.players[0].boot = true;
  for (const z of [4, 5, 6]) block(match, 6, z, FENCE);
  match.balloons.push(lone(4, 5, { owner: 0, at: 300, reach: 1 }));
  run(match, 90, { 0: { dir: RIGHT } });
  assert.deepEqual([match.balloons[0].x, match.balloons[0].roll], [5, 0]);
  match.balloons.length = 0;
  run(match, 120, { 0: { dir: RIGHT } });
  assert.deepEqual([spot(match), blockAt(match, 6, 5)], [[5, 5], FENCE]);
});

test('철조망 너머로 던질 수 있고, 철조망 위에는 아무것도 떨어지지 않는다', () => {
  const match = arena(2);
  block(match, 6, 5, FENCE);
  assert.deepEqual([throwSpot(match, { x: 4, z: 5 }, RIGHT, 2), throwSpot(match, { x: 4, z: 5 }, RIGHT, 4)], [{ x: 7, z: 5 }, { x: 8, z: 5 }]);
});

test('창문 방구와 거대 명훈카와의 줄기도 철조망을 지나간다', () => {
  const match = arena(2), free = puffReach(match.blocks, 7);
  block(match, 7, 2, FENCE);
  assert.equal(puffReach(match.blocks, 7), free);
  const boss = arena(1, { mode: 'boss' }), open = bossJets(boss.blocks, boss.boss!);
  for (const [x, z] of [[9, 6], [7, 9], [4, 6]]) block(boss, x, z, FENCE);
  assert.deepEqual([open.length, bossJets(boss.blocks, boss.boss!)], [4, open]);
});

// ── 덤불 ──────────────────────────────────────────────────────────────────────

test('덤불에 들어간 사람은 바로 곁에서만 보이고, 우리 편에게는 늘 보인다', () => {
  const match = arena(3, { map: 'camp', mode: 'team', teams: [0, 0, 1] }), [first] = cellsOf('camp', FLOOR.bush), { x, z } = at(first);
  put(match, 0, x, z); put(match, 1, 18, 14); put(match, 2, x + 4, z);
  assert.equal(seesPerson(match, 2, match.players[0]), false);
  assert.equal(seesPerson(match, 1, match.players[0]), true);
  assert.equal(seesPerson(match, 0, match.players[0]), true);
  put(match, 2, x + 1.4, z);
  assert.equal(seesPerson(match, 2, match.players[0]), true);
  // 방울에 갇히면 떠올라서 누구에게나 보인다.
  put(match, 2, x + 4, z);
  match.players[0].state = 'caught';
  assert.equal(seesPerson(match, 2, match.players[0]), true);
});

test('덤불 속에 놓은 풍선도 숨는다. 덤불 밖의 풍선은 누구에게나 보인다', () => {
  const match = arena(2, { map: 'camp' }), { floor } = CRAZY_MAPS.camp, [bush] = cellsOf('camp', FLOOR.bush), plain = floor.findIndex((kind, cell) => kind === 0 && at(cell).x < 19 && at(cell).z < 15);
  put(match, 1, 18, 14);
  const balloon = (cell: number) => ({ id: 1, owner: 0, ...at(cell), from: 0, at: 180, reach: 1, pass: 0, roll: 0 as const, hop: 0 });
  assert.deepEqual([seesBalloon(match, 0, balloon(bush)), seesBalloon(match, 1, balloon(bush)), seesBalloon(match, 1, balloon(plain))], [true, false, true]);
});

// ── 벨트 ──────────────────────────────────────────────────────────────────────

/** 오른쪽으로 가는 벨트의 첫 칸. 거기서부터 오른쪽으로 열 칸 넘게 이어진다. */
const RIGHTWARD = at(cellsOf('belt', RIGHT)[0]);

test('벨트는 가만히 선 사람을 1초에 한 칸 반 실어 가고, 앞이 막히면 칸 가운데에 멈춘다', () => {
  const match = arena(2, { map: 'belt' }), { x, z } = RIGHTWARD;
  put(match, 0, x, z); put(match, 1, 18, 14);
  run(match, 60);
  assert.ok(near(match.players[0].x, x + 1.5, 0.01) && match.players[0].z === z, spot(match).join());
  block(match, x + 4, z, BOX);
  run(match, 240);
  assert.deepEqual(spot(match), [x + 3, z]);
});

test('벨트를 따라 걸으면 빠르고 거슬러 걸으면 느리다. 갇힌 방울도 실려 간다', () => {
  const walk = (dir: CrazyDir) => {
    const match = arena(2, { map: 'belt' });
    put(match, 0, RIGHTWARD.x + 5, RIGHTWARD.z); put(match, 1, 18, 14);
    run(match, 60, { 0: { dir } });
    return Math.abs(match.players[0].x - RIGHTWARD.x - 5);
  };
  const tune = arena(2).tune;
  assert.ok(near(walk(RIGHT), tune.walk + 1.5, 0.05), String(walk(RIGHT)));
  assert.ok(near(walk(LEFT), tune.walk - 1.5, 0.05), String(walk(LEFT)));
  const match = arena(2, { map: 'belt' });
  put(match, 0, RIGHTWARD.x, RIGHTWARD.z); put(match, 1, 18, 14);
  Object.assign(match.players[0], { state: 'caught', caughtAt: 0, popAt: 9999 });
  run(match, 60);
  assert.ok(near(match.players[0].x, RIGHTWARD.x + 1.5, 0.01));
});

test('상자가 늘어선 벨트에서도 걸쳐 선 사람과 갇힌 방울이 줄 가운데로 모이며 실려 가고, 모퉁이를 돌아 한 바퀴를 돈다', () => {
  const belts = [UP, DOWN, LEFT, RIGHT].flatMap((dir) => cellsOf('belt', dir)).sort((a, b) => a - b);
  for (const state of ['on', 'caught'] as const) {
    const match = arena(2, { map: 'belt' }), { x, z } = RIGHTWARD, seen = new Set<number>();
    match.blocks = [...CRAZY_MAPS.belt.blocks];
    put(match, 0, x + 2, z + 0.3); put(match, 1, 18, 14);
    Object.assign(match.players[0], { state, popAt: 99999 });
    run(match, 60);
    assert.ok(match.players[0].x > x + 3 && match.players[0].z === z, spot(match).join());
    for (let i = 0; i < belts.length * 45; i++) { run(match, 1); seen.add(cellOf(Math.round(match.players[0].x), Math.round(match.players[0].z))); }
    assert.deepEqual([...seen].sort((a, b) => a - b), belts, state);
  }
});

test('벨트를 가로질러 걷는 사람은 줄 가운데로 끌려가지 않는다', () => {
  const match = arena(2, { map: 'belt' }), { x, z } = RIGHTWARD;
  put(match, 0, x + 5, z); put(match, 1, 18, 14);
  run(match, 6, { 0: { dir: UP } });
  assert.ok(near(match.players[0].z, z - (6 * match.tune.walk) / 60), spot(match).join());
});

test('벨트 위의 풍선은 한 칸씩 실려 가고, 막히면 기다리며, 터지는 때는 그대로다', () => {
  const match = arena(2, { map: 'belt' }), { x, z } = RIGHTWARD;
  put(match, 0, x, z); put(match, 1, 18, 14);
  tap(match, 0, 'drop');
  put(match, 0, 0, 14);
  const { at: boom } = match.balloons[0];
  run(match, 90);
  assert.equal(match.balloons[0].x, x + 2);
  block(match, x + 4, z, BOX);
  run(match, 60);
  assert.deepEqual([match.balloons[0].x, match.balloons[0].z, match.balloons[0].at], [x + 3, z, boom]);
  const events = run(match, boom - match.tick);
  assert.deepEqual(events.flatMap((e) => (e.t === 'boom' ? [[e.x, e.z]] : [])), [[x + 3, z]]);
});

test('실려 가는 풍선은 사람이 서 있는 칸으로는 들어가지 않는다', () => {
  const match = arena(2, { map: 'belt' }), { x, z } = RIGHTWARD;
  block(match, x + 4, z, WALL); // 사람이 여기서 멈춘다
  put(match, 0, 0, 14); put(match, 1, x + 3, z);
  match.balloons.push({ id: 90, owner: 0, x, z, from: 0, at: 400, reach: 1, pass: 0, roll: 0, hop: 0 });
  run(match, 300);
  assert.deepEqual([match.balloons[0].x, match.players[1].x], [x + 2, x + 3]);
});

// ── 변기 ──────────────────────────────────────────────────────────────────────

test('변기에 들어가면 시계 방향으로 다음 변기에서 솟아나고, 벗어났다 들어가야 다시 내려간다', () => {
  const match = arena(2, { map: 'toilet' }), [one, two, three] = CRAZY_MAPS.toilet.toilets.map(at);
  put(match, 0, one.x - 1, one.z); put(match, 1, 8, 6);
  const events = run(match, 30, { 0: { dir: RIGHT } });
  assert.deepEqual(events.filter((e) => e.t === 'flush'), [{ t: 'flush', seat: 0, x: one.x, z: one.z, toX: two.x, toZ: two.z }]);
  // 솟아난 뒤에도 누르고 있으니 오른쪽으로 걸어 나왔다.
  assert.ok(match.players[0].x > two.x && match.players[0].z === two.z, spot(match).join());
  put(match, 0, two.x, two.z);
  match.players[0].flushed = cellOf(two.x, two.z);
  assert.deepEqual(run(match, 60).filter((e) => e.t === 'flush'), []); // 가만히 서 있으면 그대로다
  run(match, 20, { 0: { dir: LEFT } });
  run(match, 40, { 0: { dir: RIGHT } });
  assert.ok(Math.abs(match.players[0].z - three.z) < 0.01, spot(match).join());
});

test('갇힌 방울도 변기로 내려가고, 다음 변기가 풍선이나 블록으로 막혀 있으면 내려가지 않는다', () => {
  const match = arena(2, { map: 'toilet' }), [one, two] = CRAZY_MAPS.toilet.toilets.map(at);
  put(match, 0, one.x, one.z); put(match, 1, 8, 6);
  Object.assign(match.players[0], { state: 'caught', caughtAt: 0, popAt: 9999 });
  block(match, two.x, two.z, BOX);
  run(match, 5);
  assert.deepEqual(spot(match), [one.x, one.z]);
  block(match, two.x, two.z, 0);
  run(match, 1);
  assert.deepEqual(spot(match), [two.x, two.z]);
});

test('변기에 놓은 풍선은 잠깐 뒤 다음 변기로 내려가 거기서 터진다. 두 번 내려가지는 않는다', () => {
  const match = arena(2, { map: 'toilet' }), [one, two] = CRAZY_MAPS.toilet.toilets.map(at);
  put(match, 0, one.x, one.z); put(match, 1, 8, 6);
  match.players[0].flushed = cellOf(one.x, one.z);
  tap(match, 0, 'drop');
  put(match, 0, 8, 7);
  assert.deepEqual([match.balloons[0].x, match.balloons[0].z], [one.x, one.z]);
  const { at: boom } = match.balloons[0], down = run(match, 40);
  assert.deepEqual([match.balloons[0].x, match.balloons[0].z, match.balloons[0].at], [two.x, two.z, boom]);
  assert.deepEqual(down.filter((e) => e.t === 'gulp'), [{ t: 'gulp', id: match.balloons[0].id, x: one.x, z: one.z, toX: two.x, toZ: two.z }]);
  const events = run(match, boom - match.tick);
  assert.deepEqual(events.flatMap((e) => (e.t === 'boom' ? [[e.x, e.z]] : [])), [[two.x, two.z]]);
});

test('다음 변기에 풍선이 있으면 내려가지 못하고 그 자리에서 터진다', () => {
  const match = arena(2, { map: 'toilet' }), [one, two] = CRAZY_MAPS.toilet.toilets.map(at);
  put(match, 0, 8, 7); put(match, 1, 8, 6);
  match.balloons.push({ id: 90, owner: 0, ...two, from: 0, at: 500, reach: 1, pass: 0, roll: 0, hop: 0, flushed: true });
  match.balloons.push({ id: 91, owner: 0, ...one, from: 0, at: 100, reach: 1, pass: 0, roll: 0, hop: 24 });
  const events = run(match, 100);
  assert.deepEqual(events.flatMap((e) => (e.t === 'boom' ? [[e.x, e.z]] : [])), [[one.x, one.z]]);
});

// ── 보물칸 ────────────────────────────────────────────────────────────────────

test('해적선의 보물칸에는 처음부터 해적 명훈카와가 있고, 타 버리지 않으며, 가져가면 40초 뒤에 다시 나온다', () => {
  const match = arena(2, { map: 'ship' });
  put(match, 0, 0, 0); put(match, 1, 18, 14);
  run(match, 1);
  assert.equal(itemAt(match, 9, 7), ITEM.pirate);
  match.balloons.push({ id: 90, owner: 0, x: 8, z: 7, from: 0, at: match.tick + 1, reach: 3, pass: 0, roll: 0, hop: 0 });
  run(match, 40);
  assert.equal(itemAt(match, 9, 7), ITEM.pirate);
  put(match, 0, 9, 7);
  run(match, 1);
  assert.deepEqual([match.players[0].ride, itemAt(match, 9, 7)], [2, 0]);
  put(match, 0, 0, 0);
  run(match, 60 * 40 - 2);
  assert.equal(itemAt(match, 9, 7), 0);
  const events = run(match, 2);
  assert.deepEqual([itemAt(match, 9, 7), events.filter((e) => e.t === 'treasure').length], [ITEM.pirate, 1]);
});

test('다른 맵에는 보물이 나오지 않는다', () => {
  const match = arena(2, { map: 'office' });
  for (let i = 0; i < 60 * 50; i++) stepCrazy(match, [IDLE, IDLE]);
  assert.equal(match.items.some((kind) => kind !== 0), false);
});

test('보물칸에는 터진 사람이 흘린 것이 놓이지 않아 해적 명훈카와가 제때 나온다', () => {
  const match = arena(3, { map: 'ship', goal: { kind: 'lives', count: 3 } }), [treasure] = cellsOf('ship', FLOOR.treasure), { x, z } = at(treasure);
  match.treasureAt = 60;
  put(match, 0, x + 1, z); put(match, 1, 0, 0); put(match, 2, 18, 14);
  Object.assign(match.players[0], { state: 'caught', caughtAt: 0, popAt: 2, taken: new Array(6).fill(ITEM.beaker) });
  run(match, 10);
  assert.deepEqual([match.items.filter((one) => one === ITEM.beaker).length, match.items[treasure]], [5, ITEM.none]);
  run(match, 60);
  assert.equal(match.items[treasure], ITEM.pirate);
});
