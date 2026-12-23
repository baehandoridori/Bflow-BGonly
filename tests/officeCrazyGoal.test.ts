/** 미친놈들 아케이드 — 승패: 목숨제 · 시간제 점수전 · 판 빠르기. '한 번에 끝' 은 officeCrazyTrap.test.ts 가 본다. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCrazyMatch } from '../src/features/office/crazy/rules/create.ts';
import { closeTick, ringTick, startClosing } from '../src/features/office/crazy/rules/gas.ts';
import { goalTick, teamScore } from '../src/features/office/crazy/rules/lives.ts';
import { CRAZY_MAPS } from '../src/features/office/crazy/rules/maps.ts';
import { grantCrazy, rainCrazy } from '../src/features/office/crazy/rules/step.ts';
import { CRAZY_TUNE } from '../src/features/office/crazy/rules/tune.ts';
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

/** 아이템이 떨어지는 빈 판. */
const rainy = (players: number, goal = lives(1)): CrazyMatch => { const match = arena(players, { goal }); match.tune.gifts = true; return match; };
/** 그동안 한꺼번에 떨어진 칸들. */
const showers = (match: CrazyMatch, seconds: number) => run(match, 60 * seconds).flatMap((e) => (e.t === 'gift' ? [e] : []));
const waves = (match: CrazyMatch, seconds: number): number[][] => showers(match, seconds).map((e) => e.cells);
/** 저마다 몸에 밴 아이템의 수를 정한다. */
const bags = (match: CrazyMatch, counts: readonly number[]): CrazyMatch => { counts.forEach((n, seat) => { match.players[seat].taken = Array<number>(n).fill(ITEM.beaker); }); return match; };
/** 지금 한 차례 뿌린다. */
const shower = (match: CrazyMatch) => { const [e] = rainCrazy(match); assert.ok(e.t === 'gift'); return e; };
const steps = (cell: number, { x, z }: { x: number; z: number }): number => Math.abs((cell % 23) - x) + Math.abs(Math.floor(cell / 23) - z);

test('상자가 얼마 남지 않으면 어떤 판에서든 15초마다, 남은 사람마다 하나씩 조금 걸어가면 되는 빈 칸에 아이템이 떨어진다', () => {
  for (const goal of [lives(1), lives(3), time(3)]) {
    const match = rainy(4, goal), fallen = waves(match, 31);
    assert.deepEqual(fallen.map((cells) => cells.length), [4, 4]);
    assert.deepEqual(fallen.flat().sort((a, b) => a - b), inside(match).filter((cell) => match.items[cell] !== ITEM.none));
    for (const cells of fallen) for (const p of match.players) assert.ok(cells.some((cell) => steps(cell, p) >= 2 && steps(cell, p) <= 6), `${p.x},${p.z}: ${cells}`);
  }
  const three = rainy(4);
  three.players[3].state = 'out';
  assert.deepEqual(waves(three, 16).map((cells) => cells.length), [3]);
});

test('상자가 처음의 다섯에 하나보다 많이 남아 있으면 떨어지지 않는다', () => {
  const match = rainy(4), cells = inside(match).filter((cell) => match.players.every((p) => steps(cell, p) > 8)).slice(0, 18); // 사무실은 처음에 86개다
  for (const cell of cells) match.blocks[cell] = BLOCK.box;
  assert.deepEqual(waves(match, 31), []);
  match.blocks[cells[0]] = BLOCK.none;
  assert.equal(waves(match, 15).length, 1);
});

test('떨어지는 것은 조절판에서 끄고, 간격과 시작하는 때를 바꿀 수 있다', () => {
  const count = (tune: Partial<CrazyMatch['tune']>) => { const match = rainy(3); for (let x = 3; x < 12; x++) for (let z = 4; z < 9; z++) block(match, x, z, BLOCK.box); Object.assign(match.tune, tune); return waves(match, 31).length; };
  assert.equal(count({}), 0); // 45개가 남아 있다
  assert.equal(count({ giftFrom: 0.6 }), 2);
  assert.equal(count({ giftFrom: 1, giftGap: 5 }), 6);
  assert.equal(count({ giftFrom: 1, giftGap: 5, gifts: false }), 0);
  assert.equal(count({ giftFrom: 1, giftGap: 5, weights: CRAZY_TUNE.weights.map(() => 0) }), 0);
});

test('바나나 껍질이 깔린 칸에는 떨어지지 않는다: 아이템에 가려 껍질이 안 보이면 안 된다', () => {
  const match = arena(2), open = [5 + 5 * 23, 9 + 5 * 23];
  match.peels = inside(match).filter((cell) => !open.includes(cell)).map((cell, i) => ({ id: 900 + i, owner: 0, x: cell % 23, z: Math.floor(cell / 23), pass: 3 }));
  const [event] = rainCrazy(match);
  assert.deepEqual(event.t === 'gift' && [...event.cells].sort((a, b) => a - b), open);
});

test('곧 조여 올 칸에는 떨어지지 않는다. 지금 뿌리기는 상자가 많이 남았어도 바로 떨어진다', () => {
  const match = rainy(4);
  match.closing = { from: 1000, gap: 360 };
  const [cells] = waves(match, 15);
  assert.equal(cells.length, 4);
  for (const cell of cells) assert.ok(closeTick(match, cell % 23, Math.floor(cell / 23)) > 1140, String(cell));
  const full = createCrazyMatch({ seed: 5, mode: 'solo', map: 'office', tune: { ...CRAZY_TUNE, gifts: false }, players: Array.from({ length: 4 }, () => ({ team: 0, kit: 'none' })) }), [event] = rainCrazy(full);
  assert.ok(event.t === 'gift' && event.cells.length === 4 && event.cells.every((cell) => full.blocks[cell] === BLOCK.none && full.items[cell] !== ITEM.none));
});

test('뒤처진 사람 덤: 지닌 아이템이 가장 적은 사람의 바로 곁에 하나 더 떨어진다. 손에 든 것과 탈것도 센다. 모두 같으면 덤은 없다', () => {
  const match = bags(rainy(4), [5, 3, 1, 4]), [{ cells, more, to }] = showers(match, 16);
  assert.deepEqual([cells.length, more, to], [5, 1, 2]);
  assert.ok(steps(cells[4], match.players[2]) >= 2 && steps(cells[4], match.players[2]) <= 3, String(cells));
  const held = bags(arena(3), [2, 2, 2]);
  held.players[0].hand = [ITEM.poop]; held.players[2].ride = 1;
  assert.equal(shower(held).to, 1);
  const even = shower(bags(arena(4), [2, 2, 2, 2]));
  assert.deepEqual([even.cells.length, even.more, even.to], [4, 0, -1]);
});

test('똑같이 뒤처진 사람이 여럿이면 그때마다 하나를 뽑는다. 진 사람은 뽑히지 않는다', () => {
  const chosen = Array.from({ length: 24 }, (_, seed) => { const match = bags(arena(5, { seed }), [3, 1, 3, 1, 0]); match.players[4].state = 'out'; return shower(match).to; });
  assert.deepEqual([...new Set(chosen)].sort(), [1, 3]);
});

test('팀전의 덤은 밀리는 편에서 지닌 것이 가장 적은 사람에게 간다: 남은 목숨이, 점수전이면 점수가 적은 쪽이다. 비기고 있으면 모두 가운데서 찾는다', () => {
  const duel = (goal: CrazyGoal) => bags(arena(4, { mode: 'team', teams: [0, 0, 1, 1], goal }), [1, 6, 5, 4]);
  assert.equal(shower(duel(lives(2))).to, 0);
  const hurt = duel(lives(2)), scored = duel(time(3));
  hurt.players[2].lives = 1; scored.players[1].tally.score = 2;
  assert.equal(shower(hurt).to, 3);
  assert.equal(shower(scored).to, 3);
});

test('덤은 조절판에서 0개부터 3개까지 바꾼다', () => {
  for (const giftMore of [0, 1, 3]) {
    const match = bags(arena(4), [5, 3, 1, 4]);
    match.tune.giftMore = giftMore;
    const { cells, more } = shower(match);
    assert.deepEqual([cells.length, more], [4 + giftMore, giftMore]);
  }
});

test('바로 곁이 막혀 있으면 덤은 조금 떨어진 곳에, 거기도 막혔으면 아무 빈 칸에 떨어진다', () => {
  const fall = (open: (n: number) => boolean) => {
    const match = bags(arena(2), [2, 0]), p = match.players[1];
    for (const cell of inside(match)) if (match.blocks[cell] === BLOCK.none && steps(cell, p) > 0 && steps(cell, p) < 9 && !open(steps(cell, p))) match.blocks[cell] = BLOCK.box;
    const { cells, more } = shower(match);
    assert.equal(more, 1);
    return steps(cells[2], p);
  };
  assert.ok(fall((n) => n > 3) <= 6);
  assert.ok(fall(() => false) >= 9);
});

test('다시 나올 사람의 몫은 터진 자리가 아니라 나올 자리 곁에 떨어진다', () => {
  const match = bags(arena(2, { goal: lives(3) }), [3, 0]), p = match.players[1], [hx, hz] = home(match, 1);
  put(match, 0, 7, 5); put(match, 1, 7, 6);
  Object.assign(p, { state: 'away', backAt: match.tick + 90 });
  const { cells, to } = shower(match);
  assert.equal(to, 1);
  for (const cell of cells.slice(1)) assert.ok(steps(cell, { x: hx, z: hz }) >= 2 && steps(cell, { x: hx, z: hz }) <= 6, `${hx},${hz}: ${cells}`);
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
