/** 미친놈들 아케이드 — 승패: 목숨제 · 시간제 점수전 · 판 빠르기. '한 번에 끝' 은 officeCrazyTrap.test.ts 가 본다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { closeTick, ringTick, startClosing } from '../src/features/office/crazy/rules/gas.ts';
import { goalTick, teamScore } from '../src/features/office/crazy/rules/lives.ts';
import { CRAZY_MAPS } from '../src/features/office/crazy/rules/maps.ts';
import { grantCrazy } from '../src/features/office/crazy/rules/step.ts';
import { BLOCK, ITEM } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyGoal, CrazyMatch } from '../src/features/office/crazy/rules/types.ts';
import { arena, block, inside, put, run } from './helpers/crazyMatch.ts';

const lives = (count: number): CrazyGoal => ({ kind: 'lives', count }), time = (count: number): CrazyGoal => ({ kind: 'time', count });
const jet = (match: CrazyMatch, owner: number, x: number, z: number, ticks = 2): void => { match.jets.push({ id: match.nextId++, owner, x, z, arms: [0, 0, 0, 0], from: match.tick, until: match.tick + ticks }); };
const home = (match: CrazyMatch, seat: number): readonly number[] => CRAZY_MAPS[match.map].spawns[match.players[seat].spot];

/** 자리 seat 을 (5,5) 에서 by 의 방귀로 가둔다. 나머지는 멀리 있다. */
function trap(match: CrazyMatch, seat = 0, by = 1): CrazyMatch {
  match.players.forEach((p, i) => { if (p.state === 'on') put(match, p.seat, 1 + i * 3, 11); });
  put(match, seat, 5, 5); match.players[seat].safeUntil = 0;
  jet(match, by, 5, 5);
  run(match, 1);
  assert.equal(match.players[seat].state, 'caught');
  return match;
}
/** 가둔 뒤 저절로 터질 때까지 돌린다. */
const pop = (match: CrazyMatch, seat = 0, by = 1) => { trap(match, seat, by); return run(match, 300); };

test('목숨제: 터지면 3초 뒤 시작 자리에서 다시 나오고, 2초 동안은 갇히지 않는다. 목숨이 다하면 탈락이다', () => {
  const match = arena(3, { goal: lives(2) }), p = match.players[0];
  assert.equal(p.lives, 2);
  assert.deepEqual(pop(match).filter((e) => e.t === 'popped'), [{ t: 'popped', seat: 0, by: -1 }]);
  assert.deepEqual([p.state, p.lives], ['away', 1]);
  run(match, 179);
  assert.equal(p.state, 'away');
  const [x, z] = home(match, 0);
  assert.deepEqual(run(match, 1).filter((e) => e.t === 'back'), [{ t: 'back', seat: 0, x, z }]);
  assert.deepEqual([p.state, p.x, p.z], ['on', x, z]);
  jet(match, 1, x, z, 200);
  run(match, 119);
  assert.equal(p.state, 'on');
  run(match, 1);
  assert.equal(p.state, 'caught');
  run(match, 300);
  assert.deepEqual([p.state, p.lives], ['out', 0]);
  run(match, 400);
  assert.equal(p.state, 'out');
});

test('떠나 있는 동안에는 판 위에 없다: 길을 막지도, 손대지도, 창문에 서지도 않는다', () => {
  const match = arena(3, { goal: lives(3) }), p = match.players[0];
  pop(match);
  put(match, 1, 5, 5.5); // 터진 자리에 서 있어도 아무 일이 없다
  assert.deepEqual(run(match, 60, { 0: { drop: true, dir: 4 } }).filter((e) => 'seat' in e && e.seat === 0), []);
  assert.deepEqual([match.balloons.length, match.puffs.length], [0, 0]);
  assert.deepEqual(grantCrazy(match, 0, ITEM.beaker), []);
  assert.equal(p.state, 'away');
});

test('다시 나올 자리가 막혔거나 방귀가 찼거나 갇힌 구석이면, 가까운 안전한 칸에서 나온다', () => {
  const back = (prepare: (match: CrazyMatch, x: number, z: number) => void): { x: number; z: number; match: CrazyMatch } => {
    const match = arena(3, { goal: lives(3) }), p = match.players[0];
    p.spot = 0;
    const [x, z] = home(match, 0);
    pop(match);
    prepare(match, x, z);
    run(match, 180);
    assert.equal(p.state, 'on');
    return { x: p.x, z: p.z, match };
  };
  const [hx, hz] = CRAZY_MAPS.office.spawns[0], dist = ({ x, z }: { x: number; z: number }) => Math.abs(x - hx) + Math.abs(z - hz);
  assert.equal(dist(back(() => undefined)), 0);
  assert.equal(dist(back((match, x, z) => block(match, x, z, BLOCK.poop))), 1);
  assert.equal(dist(back((match, x, z) => jet(match, 1, x, z, 400))), 1);
  // 둘레가 모두 막힌 칸에 나오면 풍선을 놓을 수 없다 — 움직일 수 있는 데로 나온다
  const boxed = back((match, x, z) => { for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (x + dx >= 0 && z + dz >= 0) block(match, x + dx, z + dz, BLOCK.wall); });
  assert.ok(dist(boxed) >= 2, JSON.stringify([boxed.x, boxed.z]));
  // 곧 조여 올 칸은 피한다
  const closing = back((match) => { match.closing = { from: match.tick + 100, gap: 360 }; });
  assert.ok(closeTick(closing.match, closing.x, closing.z) > closing.match.tick + 200);
});

test('다시 나올 사람은 먹은 것 가운데 다섯 개를 터진 자리 둘레에 흘리고, 나머지는 그대로 지닌다', () => {
  const match = arena(3, { goal: lives(3) }), p = match.players[0];
  put(match, 0, 5, 5);
  for (const item of [ITEM.beaker, ITEM.beaker, ITEM.beaker, ITEM.potato, ITEM.potato, ITEM.slipper, ITEM.boot, ITEM.banana, ITEM.cola, ITEM.hush, ITEM.mh]) grantCrazy(match, 0, item);
  p.ride = 0;
  const events = pop(match), dropped = inside(match).filter((cell) => match.items[cell] !== 0);
  assert.equal(dropped.length, 5);
  for (const cell of dropped) assert.ok(Math.abs((cell % 23) - 5) + Math.abs(Math.floor(cell / 23) - 5) <= 2, String(cell));
  assert.deepEqual([...(events.find((e) => e.t === 'scatter') as { cells: number[] }).cells].sort((a, b) => a - b), dropped);
  const kept = [...p.taken, ...p.hand], count = (item: number) => p.taken.filter((one) => one === item).length;
  assert.equal(kept.length, 3);
  assert.deepEqual([...kept, ...dropped.map((cell) => match.items[cell])].sort((a, b) => a - b), [1, 1, 1, 2, 2, 4, 7, 12]);
  assert.deepEqual([p.reach, p.cap, p.slippers, p.boot], [1 + count(ITEM.beaker), 2 + count(ITEM.potato), count(ITEM.slipper), count(ITEM.boot) > 0]);
  assert.deepEqual([p.colaUntil, p.hush, p.ride, p.curse], [0, 0, 0, 0]);
});

test('다시 나오는 판에서는 상자가 거의 없어지면 빈 칸에 아이템이 하나씩 떨어진다. 바닥에 넉넉하면 멈춘다', () => {
  const gifts = (goal: CrazyGoal, prepare?: (match: CrazyMatch) => void) => {
    const match = arena(4, { goal });
    prepare?.(match);
    const cells = run(match, 60 * 30).flatMap((e) => (e.t === 'gift' ? [e.x + e.z * 23] : []));
    return { match, cells };
  };
  const { match, cells } = gifts(time(3));
  assert.deepEqual([...cells].sort((a, b) => a - b), inside(match).filter((cell) => match.items[cell] !== ITEM.none));
  assert.equal(cells.length, 2);
  match.items.fill(ITEM.none);
  assert.equal(run(match, 60 * 30).filter((e) => e.t === 'gift').length, 2);
  assert.equal(gifts(lives(3)).cells.length, 2);
  assert.equal(gifts(lives(1)).cells.length, 0);
  assert.equal(gifts(time(3), (full) => { for (let x = 0; x < 9; x++) block(full, x, 5, BLOCK.box); }).cells.length, 0);
});

test('목숨이 남은 사람이 있는 편은 아직 지지 않았다. 한 편만 남으면 끝이다', () => {
  const match = arena(4, { mode: 'team', teams: [0, 0, 1, 1], goal: lives(2) });
  match.players[1].lives = 1;
  pop(match, 1, 2);
  assert.deepEqual([match.players[1].state, match.over], ['out', null]);
  pop(match, 0, 2);
  assert.deepEqual([match.players[0].state, match.over], ['away', null]);
  run(match, 180);
  pop(match, 0, 2);
  assert.equal(match.over?.winner, 1);
});

test('목숨이 하나 늘 때마다 방귀는 40초씩 늦게 조여 온다', () => {
  assert.deepEqual([1, 2, 5].map((count) => ringTick(arena(2, { goal: lives(count) }), 0)), [150, 190, 310].map((s) => s * 60));
});

test('점수전: 가둔 적이 터지면 1점, 손대서 터뜨리면 손댄 사람이 1점, 나나 우리 편을 터뜨리면 1점 깎인다', () => {
  const team = () => arena(4, { mode: 'team', teams: [0, 0, 1, 1], goal: time(2) }), scores = (match: CrazyMatch) => match.players.map((p) => p.tally.score);
  const cases: [by: number, want: number[]][] = [[2, [0, 0, 1, 0]], [0, [-1, 0, 0, 0]], [1, [0, -1, 0, 0]]];
  for (const [by, want] of cases) {
    const match = team(), events = pop(match, 0, by);
    assert.deepEqual(scores(match), want, String(by));
    assert.deepEqual(events.filter((e) => e.t === 'score'), [{ t: 'score', seat: by, n: want[by] }]);
    assert.deepEqual([match.players[0].state, match.players[0].tally.fell], ['away', 1]);
  }
  const touched = trap(team(), 0, 0);
  run(touched, 20);
  put(touched, 3, 5.4, 5);
  run(touched, 1);
  assert.deepEqual(scores(touched), [0, 0, 0, 1]);
});

test('점수전은 정한 때에 끝나고 점수가 높은 편이 이긴다. 같으면 덜 터진 쪽, 그래도 같으면 비긴다', () => {
  const end = (tallies: [score: number, fell: number][]): number | undefined => {
    const match = arena(4, { mode: 'team', teams: [0, 0, 1, 1], goal: time(3) });
    match.players.forEach((p, i) => Object.assign(p.tally, { score: tallies[i][0], fell: tallies[i][1] }));
    match.tick = 3 * 3600 - 2;
    run(match, 1);
    assert.equal(match.over, null);
    run(match, 1);
    return match.over?.winner;
  };
  assert.equal(end([[2, 0], [1, 0], [4, 0], [-2, 0]]), 0);
  assert.equal(end([[1, 0], [1, 0], [4, 0], [-1, 0]]), 1);
  assert.equal(end([[1, 2], [1, 1], [2, 0], [0, 2]]), 1);
  assert.equal(end([[1, 1], [1, 1], [2, 0], [0, 2]]), -1);
  const solo = arena(3, { goal: time(2) });
  solo.players[2].tally.score = 1;
  assert.deepEqual([0, 1, 2].map((team) => teamScore(solo, team)), [0, 0, 1]);
});

test('점수전에서는 방귀가 조여 오지 않는다 — 조절판으로 시켜도', () => {
  const match = arena(3, { goal: time(5) });
  startClosing(match);
  assert.equal(match.closing, null);
  assert.equal(ringTick(match, 0), Infinity);
  match.tick = 200 * 60;
  run(match, 5);
  assert.equal(match.closing, null);
});

test('점수전의 시간은 판이 빠르든 느리든 실제 분이다', () => {
  assert.deepEqual([0.8, 1, 1.5].map((pace) => goalTick(arena(2, { goal: time(2), pace }))), [5760, 7200, 10800]);
  assert.equal(goalTick(arena(2, { goal: lives(2) })), Infinity);
});

test('끝난 판에서는 떠나 있던 사람이 다시 나오지 않는다', () => {
  const match = arena(3, { goal: time(2) });
  match.tick = goalTick(match) - 320;
  pop(match);
  run(match, 40);
  assert.notEqual(match.over, null);
  run(match, 200);
  assert.equal(match.players[0].state, 'away');
});
