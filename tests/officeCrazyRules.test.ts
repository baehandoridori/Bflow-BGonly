/** 미친놈들 아케이드 — 규칙(설계 §5): 풍선 · 줄기 · 블록 · 아이템. 갇힘부터는 officeCrazyTrap, 응가부터는 officeCrazyPoop. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { blastArms } from '../src/features/office/crazy/rules/blast.ts';
import { gasNow } from '../src/features/office/crazy/rules/gas.ts';
import { CRAZY_ITEM_WEIGHTS } from '../src/features/office/crazy/rules/tune.ts';
import { GAS, cellOf } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyItem, CrazyMatch } from '../src/features/office/crazy/rules/types.ts';
import { arena, block, blockAt, item, itemAt, put, run, tap } from './helpers/crazyMatch.ts';

const LEFT = 3, RIGHT = 4;
const BOX = 1, DRAWER = 2, WALL = 3;

const gasCells = (match: CrazyMatch): number[] => [...gasNow(match)].flatMap((kind, cell) => (kind ? [cell] : [])).sort((a, b) => a - b);
const cells = (...list: [number, number][]): number[] => list.map(([x, z]) => cellOf(x, z)).sort((a, b) => a - b);

/** (5,5) 에 풍선 하나를 놓고 두 사람을 구석으로 옮긴다. 터지기 바로 앞 틱까지 돌린 판. */
function lit(prepare?: (match: CrazyMatch) => void): CrazyMatch {
  const match = arena();
  put(match, 0, 5, 5);
  prepare?.(match);
  tap(match, 0, 'drop');
  put(match, 0, 12, 11);
  put(match, 1, 0, 11);
  run(match, match.balloons[0].at - match.tick - 1);
  return match;
}

test('처음에는 풍선을 두 개까지만 놓는다', () => {
  const match = arena();
  put(match, 0, 2, 5);
  tap(match, 0, 'drop');
  tap(match, 0, 'drop'); // 같은 칸에는 둘을 놓지 못한다
  assert.equal(match.balloons.length, 1);
  run(match, 20, { 0: { dir: RIGHT } });
  tap(match, 0, 'drop');
  assert.equal(match.balloons.length, 2);
  run(match, 20, { 0: { dir: RIGHT } });
  tap(match, 0, 'drop');
  assert.equal(match.balloons.length, 2);
});

test('풍선은 3초 뒤에 터져 네 방향으로 한 칸씩 뻗고 0.5초 남는다', () => {
  const match = lit();
  assert.equal(match.balloons[0].at - match.balloons[0].from, 180);
  assert.deepEqual(gasCells(match), []);
  const boom = run(match, 1).find((e) => e.t === 'boom');
  assert.deepEqual(boom && [boom.seat, boom.x, boom.z, boom.arms], [0, 5, 5, [1, 1, 1, 1]]);
  assert.equal(match.balloons.length, 0);
  const cross = cells([5, 5], [5, 4], [5, 6], [4, 5], [6, 5]);
  assert.deepEqual(gasCells(match), cross);
  assert.equal(gasNow(match)[cellOf(5, 5)], GAS.jet);
  run(match, 29);
  assert.deepEqual(gasCells(match), cross);
  run(match, 1);
  assert.deepEqual(gasCells(match), []);
});

test('비커를 먹으면 줄기가 한 칸 길어진다', () => {
  const match = lit((m) => item(m, 5, 5, 1));
  const boom = run(match, 1).find((e) => e.t === 'boom');
  assert.deepEqual(boom?.arms, [2, 2, 2, 2]);
});

test('줄기는 판 가장자리와 막힌 블록 앞에서 멈추고, 부서지는 블록은 하나만 부순다', () => {
  const match = lit((m) => {
    m.players[0].reach = 6; m.tune.itemChance = 0;
    block(m, 6, 5, BOX); block(m, 7, 5, BOX); block(m, 3, 5, WALL); block(m, 5, 8, DRAWER);
  });
  const events = run(match, 1);
  assert.deepEqual(events.find((e) => e.t === 'boom')?.arms, [5, 2, 1, 0]);
  assert.equal(blockAt(match, 6, 5), 0);
  assert.equal(blockAt(match, 7, 5), BOX);
  assert.equal(blockAt(match, 3, 5), WALL);
  assert.equal(blockAt(match, 5, 8), 0);
  assert.equal(gasNow(match)[cellOf(6, 5)], 0);
  assert.equal(gasNow(match)[cellOf(5, 0)], GAS.jet);
  assert.deepEqual(events.filter((e) => e.t === 'break').map((e) => [e.x, e.z, e.block, e.item]).sort(), [[5, 8, DRAWER, 0], [6, 5, BOX, 0]]);
});

test('줄기의 셈은 판을 고치지 않는다', () => {
  const blocks = arena().blocks;
  blocks[cellOf(7, 5)] = BOX;
  const before = [...blocks];
  assert.deepEqual(blastArms(blocks, 5, 5, 3), { arms: [3, 3, 3, 1], hits: [cellOf(7, 5)] });
  assert.deepEqual(blocks, before);
});

test('다른 줄기에 닿은 풍선은 같은 순간에 따라 터진다', () => {
  const match = arena();
  match.players[0].cap = 3;
  put(match, 0, 5, 5); tap(match, 0, 'drop');
  run(match, 60);
  put(match, 0, 6, 5); tap(match, 0, 'drop');
  run(match, 30);
  put(match, 0, 6, 6); tap(match, 0, 'drop');
  put(match, 0, 12, 11); put(match, 1, 0, 11);
  run(match, match.balloons[0].at - match.tick - 1);
  assert.equal(match.balloons.length, 3);
  assert.equal(run(match, 1).filter((e) => e.t === 'boom').length, 3);
  assert.equal(match.balloons.length, 0);
});

test('줄기가 남아 있는 칸에 놓은 풍선은 곧바로 터진다 — 응가 가스가 겹쳐 있어도', () => {
  for (const poop of [false, true]) {
    const match = arena();
    put(match, 0, 5, 5); put(match, 1, 12, 11);
    match.players[0].safeUntil = 1e9;
    match.jets.push({ id: match.nextId++, owner: 1, x: 5, z: 5, arms: [1, 1, 1, 1], from: 0, until: 30 });
    if (poop) {
      block(match, 7, 5, 4);
      match.poops.push({ id: match.nextId++, owner: 1, x: 7, z: 5, from: -200, stink: -90, spread: 72, until: 200, cracked: false, pass: 0 });
    }
    const events = run(match, 1, { 0: { drop: true } });
    assert.deepEqual(events.filter((e) => e.t === 'drop' || e.t === 'boom').map((e) => e.t), ['drop', 'boom'], poop ? '응가 가스와 겹친 줄기' : '줄기만');
  }
});

test('두 줄기가 한 상자를 같이 때려도 아이템은 하나다', () => {
  const match = arena();
  match.tune.itemChance = 1;
  block(match, 6, 5, BOX);
  put(match, 0, 5, 5); put(match, 1, 7, 5);
  run(match, 1, { 0: { drop: true }, 1: { drop: true } });
  put(match, 0, 12, 11); put(match, 1, 0, 11);
  const events = run(match, 180);
  assert.equal(events.filter((e) => e.t === 'boom').length, 2);
  assert.equal(events.filter((e) => e.t === 'break').length, 1);
  assert.notEqual(itemAt(match, 6, 5), 0);
});

test('바닥의 아이템은 줄기에 사라지고, 그 줄기가 부순 상자에서 나온 것은 남는다', () => {
  const match = lit((m) => { m.tune.itemChance = 1; item(m, 5, 4, 2); block(m, 6, 5, BOX); });
  const events = run(match, 1);
  assert.equal(itemAt(match, 5, 4), 0);
  assert.deepEqual(events.filter((e) => e.t === 'burn').map((e) => [e.x, e.z, e.item]), [[5, 4, 2]]);
  assert.notEqual(itemAt(match, 6, 5), 0);
  run(match, 40);
  assert.notEqual(itemAt(match, 6, 5), 0);
});

test('풍선은 길을 막지만, 놓을 때 겹쳐 서 있던 사람은 모두 걸어 나올 수 있다', () => {
  const match = arena();
  put(match, 0, 5, 5); put(match, 1, 5.4, 5);
  tap(match, 0, 'drop');
  run(match, 30, { 0: { dir: LEFT }, 1: { dir: RIGHT } });
  assert.ok(match.players[0].x < 4 && match.players[1].x > 6);
  run(match, 60, { 0: { dir: RIGHT }, 1: { dir: LEFT } }); // 나온 뒤에는 둘 다 막힌다
  assert.equal(match.players[0].x, 4);
  assert.equal(match.players[1].x, 6);
});

test('아이템은 정해진 한도까지만 듣는다', () => {
  const match = arena();
  put(match, 0, 5, 5);
  for (let i = 0; i < 12; i++) for (const kind of [1, 2, 3, 4] as CrazyItem[]) { item(match, 5, 5, kind); run(match, 1); }
  const { reach, cap, slippers, hand } = match.players[0];
  assert.deepEqual({ reach, cap, slippers, hand }, { reach: 8, cap: 8, slippers: 6, hand: [3, 3, 3] });
});

test('아이템을 주우면 누가 무엇을 주웠는지 알린다', () => {
  const match = arena();
  put(match, 0, 4, 5); item(match, 5, 5, 4);
  const events = run(match, 12, { 0: { dir: RIGHT } });
  assert.deepEqual(events.filter((e) => e.t === 'pick'), [{ t: 'pick', seat: 0, x: 5, z: 5, item: 4, got: true }]);
  assert.equal(itemAt(match, 5, 5), 0);
  assert.deepEqual(match.players[0].taken, [4]);
});

test('확률이 0이면 아이템이 없고 1이면 늘 나오며, 탈것은 앞의 셋보다 드물다', () => {
  const seen = CRAZY_ITEM_WEIGHTS.map(() => 0);
  for (let seed = 1; seed <= 300; seed++) {
    for (const chance of [0, 1]) {
      const match = arena(2, { seed });
      match.tune.itemChance = chance;
      block(match, 6, 5, BOX);
      put(match, 0, 5, 5); tap(match, 0, 'drop');
      put(match, 0, 12, 11); put(match, 1, 0, 11);
      run(match, 180);
      if (chance === 0) assert.equal(itemAt(match, 6, 5), 0); else seen[itemAt(match, 6, 5)]++;
    }
  }
  const [none, beaker, potato, poop, slipper, mh, pirate] = seen;
  assert.equal(none, 0);
  assert.ok(Math.min(beaker, potato, slipper) > poop && poop > mh && mh > pirate && pirate > 0, String(seen));
});

test('풍선 키를 조금 일찍 눌러도 놓을 수 있게 되는 순간 놓인다', () => {
  const match = lit((m) => { m.players[0].cap = 1; });
  assert.equal(match.balloons.length, 1);
  tap(match, 0, 'drop'); // 첫 풍선이 이 틱에 터지고, 자리가 나자마자 놓인다
  run(match, 6);
  assert.deepEqual(match.balloons.map((b) => [b.x, b.z]), [[12, 11]]);
});
