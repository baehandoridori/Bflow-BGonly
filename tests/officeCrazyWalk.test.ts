/** 미친놈들 아케이드 — 판의 뼈대와 걷기. 모퉁이에서 걸리지 않는 것이 이 게임의 손맛이다(설계 §7.3). */
import assert from 'node:assert/strict';
import test from 'node:test';
import { CRAZY_MAPS, CRAZY_SIDES } from '../src/features/office/crazy/rules/maps.ts';
import { createCrazyMatch } from '../src/features/office/crazy/rules/create.ts';
import { CRAZY_TUNE, readCrazyTune } from '../src/features/office/crazy/rules/tune.ts';
import { CRAZY_H, CRAZY_W, cellOf } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyMapId } from '../src/features/office/crazy/rules/types.ts';
import { arena, block, blockAt, item, itemAt, near, put, run } from './helpers/crazyMatch.ts';

const UP = 1, DOWN = 2, LEFT = 3, RIGHT = 4;
const BOX = 1, DRAWER = 2, WALL = 3, FENCE = 6;
const maps = Object.keys(CRAZY_MAPS) as CrazyMapId[];

test('맵은 저마다 크기가 있고 180도 대칭이며, 그 바깥은 모두 막힌 칸이다', () => {
  assert.deepEqual(maps.map((id) => `${id} ${CRAZY_MAPS[id].w}×${CRAZY_MAPS[id].h}`), ['office 15×13', 'store 15×13', 'terrace 15×13', 'town 19×15', 'belt 19×15', 'toilet 17×13', 'ship 19×15', 'camp 19×15', 'roof 23×17', 'drill 21×15', 'road 19×15', 'beach 17×15', 'chicken 19×15']);
  for (const id of maps) {
    const { w, h, blocks } = CRAZY_MAPS[id];
    assert.equal(blocks.length, CRAZY_W * CRAZY_H, id);
    blocks.forEach((kind, cell) => {
      const x = cell % CRAZY_W, z = Math.floor(cell / CRAZY_W);
      assert.equal(kind, x < w && z < h ? blocks[cellOf(w - 1 - x, h - 1 - z)] : WALL, `${id} ${x},${z}`);
    });
  }
});

test('어느 맵에서나 여덟이 나눠 먹을 만큼 상자가 있다', () => {
  for (const id of maps) assert.ok(CRAZY_MAPS[id].blocks.filter((kind) => kind === BOX || kind === DRAWER).length >= 60, id);
});

test('위쪽 창문 다섯은 가운데를 맞추고 고르게 벌어진다', () => {
  const windows = (id: CrazyMapId) => CRAZY_MAPS[id].windows;
  assert.deepEqual([windows('office'), windows('toilet'), windows('ship'), windows('roof')], [[1, 4, 7, 10, 13], [2, 5, 8, 11, 14], [1, 5, 9, 13, 17], [1, 6, 11, 16, 21]]);
});

test('큰 판에서는 끝까지 걸어갈 수 있고, 작은 판에서는 그 판의 끝에서 멈춘다', () => {
  for (const [map, far] of [['office', 14], ['ship', 18], ['roof', 22]] as const) {
    const match = arena(2, { map });
    put(match, 0, 4, 5);
    run(match, 60 * 7, { 0: { dir: RIGHT } });
    assert.ok(near(match.players[0].x, far, 0.001), `${map} ${match.players[0].x}`);
  }
});

test('시작 자리 여덟은 비어 있고, 저마다 풍선을 피할 만큼 둘레가 비어 있으며, 부서지는 것을 걷으면 모두 이어진다', () => {
  for (const id of maps) {
    const { blocks: cells, spawns } = CRAZY_MAPS[id];
    assert.deepEqual([spawns.length, new Set(spawns.map(String)).size, CRAZY_SIDES.length], [8, 8, 8], id);
    const flood = (from: readonly [number, number], open: (kind: number) => boolean) => {
      const seen = new Set([cellOf(from[0], from[1])]), queue = [from];
      while (queue.length) {
        const [x, z] = queue.pop()!;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, nz = z + dz;
          if (nx < 0 || nz < 0 || nx >= CRAZY_W || nz >= CRAZY_H || seen.has(cellOf(nx, nz)) || !open(cells[cellOf(nx, nz)])) continue;
          seen.add(cellOf(nx, nz)); queue.push([nx, nz]);
        }
      }
      return seen;
    };
    for (const spawn of spawns) {
      assert.equal(cells[cellOf(spawn[0], spawn[1])], 0, id);
      assert.ok(flood(spawn, (kind) => kind === 0).size >= 3, `${id} ${spawn}`);
      assert.ok(flood(spawns[0], (kind) => kind !== WALL && kind !== FENCE).has(cellOf(spawn[0], spawn[1])), `${id} ${spawn}`);
    }
  }
});

test('훈련장의 철조망은 판을 두 편으로 나누고, 위 · 아래 · 한가운데의 틈으로만 건너간다', () => {
  const { w, h, blocks } = CRAZY_MAPS.drill, mid = (w - 1) / 2, fence = blocks.flatMap((kind, cell) => (kind === FENCE ? [cell] : []));
  assert.deepEqual(fence.map((cell) => [cell % CRAZY_W, Math.floor(cell / CRAZY_W)]), [3, 4, 5, 6, 8, 9, 10, 11].map((z) => [mid, z]));
  const gaps = Array.from({ length: h }, (_, z) => z).filter((z) => blocks[cellOf(mid, z)] !== FENCE && blocks[cellOf(mid, z)] !== WALL);
  assert.ok(gaps.includes(0) && gaps.includes((h - 1) / 2) && gaps.includes(h - 1), String(gaps));
  for (const id of maps) assert.equal(CRAZY_MAPS[id].blocks.includes(FENCE), id === 'drill', id);
});

test('여러 칸짜리 가게는 통닭 골목에만 둘이고, 온 칸이 막혀 있으며 거대 명훈카와가 앉는 자리에 걸치지 않는다', () => {
  assert.deepEqual(maps.filter((id) => CRAZY_MAPS[id].shops.length > 0), ['chicken']);
  const { w, h, blocks, shops } = CRAZY_MAPS.chicken, cx = (w - 1) / 2, cz = (h - 1) / 2;
  assert.deepEqual(shops, [{ x: 2, z: 2, w: 5, h: 3 }, { x: 12, z: 10, w: 5, h: 3 }]);
  for (const shop of shops) for (let z = shop.z; z < shop.z + shop.h; z++) for (let x = shop.x; x < shop.x + shop.w; x++) {
    assert.equal(blocks[cellOf(x, z)], WALL);
    assert.ok(Math.max(Math.abs(x - cx), Math.abs(z - cz)) > 1, `${x},${z}`);
  }
});

test('판은 JSON 으로 그대로 오갈 수 있는 값만 가진다', () => {
  const match = createCrazyMatch({ seed: 3, mode: 'team', map: 'store', tune: CRAZY_TUNE, players: [{ team: 0, kit: 'mask' }, { team: 1, kit: 'poop' }] });
  assert.deepEqual(JSON.parse(JSON.stringify(match)), match);
});

test('팀전에서는 같은 팀이 같은 쪽에서 시작한다', () => {
  const match = createCrazyMatch({ seed: 3, mode: 'team', map: 'office', tune: CRAZY_TUNE, players: [0, 0, 1, 1].map((team) => ({ team: team as 0 | 1, kit: 'none' as const })) });
  const [a, b, c, d] = match.players;
  const far = (p: typeof a, q: typeof a) => Math.abs(p.x - q.x) + Math.abs(p.z - q.z);
  assert.ok(far(a, b) < far(a, c) && far(a, b) < far(a, d) && far(c, d) < far(c, a));
});

test('설 자리를 정해 주면 씨앗과 상관없이 그 자리에서 시작한다', () => {
  for (const seed of [1, 2, 3]) for (const mode of ['solo', 'team'] as const) {
    const { players } = createCrazyMatch({ seed, mode, map: 'office', tune: CRAZY_TUNE, players: [4, 7, 0].map((spot) => ({ team: CRAZY_SIDES[spot], kit: 'none' as const, spot })) });
    assert.deepEqual(players.map(({ x, z }) => [x, z]), [4, 7, 0].map((spot) => CRAZY_MAPS.office.spawns[spot]));
    assert.deepEqual(players.map(({ spot }) => spot), [4, 7, 0]);
  }
});

test('사람마다 자기 시작 자리의 번호를 안다. 자리를 섞어도 서 있는 곳과 맞고, 팀전이면 자기 편의 자리다', () => {
  for (const seed of [1, 2, 3]) for (const mode of ['solo', 'team'] as const) {
    const { players } = createCrazyMatch({ seed, mode, map: 'ship', tune: CRAZY_TUNE, players: [0, 0, 1, 1, 0].map((team) => ({ team: team as 0 | 1, kit: 'none' as const })) });
    for (const { x, z, spot, team } of players) {
      assert.deepEqual([x, z], CRAZY_MAPS.ship.spawns[spot]);
      if (mode === 'team') assert.equal(CRAZY_SIDES[spot], team);
    }
    assert.equal(new Set(players.map(({ spot }) => spot)).size, 5);
  }
});

test('저장된 조절판 값이 이상하면 처음 값으로 읽는다', () => {
  assert.deepEqual(readCrazyTune(null), CRAZY_TUNE);
  assert.deepEqual(readCrazyTune({ fuse: 'x', walk: -4, itemChance: 99, nope: 1 }), CRAZY_TUNE);
  assert.equal(readCrazyTune({ fuse: 2 }).fuse, 2);
  const { gifts, giftGap, giftFrom, giftMore } = readCrazyTune({ gifts: false, giftGap: 30, giftFrom: 1, giftMore: 3 });
  assert.deepEqual([gifts, giftGap, giftFrom, giftMore], [false, 30, 1, 3]);
  assert.equal(readCrazyTune({ giftMore: 9 }).giftMore, CRAZY_TUNE.giftMore);
});

test('아이템마다의 몫은 칸마다 읽는다: 성한 것은 살리고, 이상한 칸만 처음 값이다. 나온 몫을 고쳐도 처음 값은 그대로다', () => {
  const { weights } = CRAZY_TUNE, mine = weights.map((w, item) => (item === 3 ? 40 : item === 12 ? 0 : w));
  assert.deepEqual(readCrazyTune({ weights: mine }).weights, mine);
  assert.deepEqual(readCrazyTune({ weights: [9, 7, -1, 999, 'x', null, 5.5] }).weights, weights.map((w, item) => (item === 1 ? 7 : w)));
  for (const odd of ['x', null, {}, 3, []]) assert.deepEqual(readCrazyTune({ weights: odd }).weights, weights);
});

test('1초 걸으면 조절판의 걷는 속도만큼 간다', () => {
  const match = arena();
  put(match, 0, 2, 5);
  run(match, 60, { 0: { dir: RIGHT } });
  assert.ok(near(match.players[0].x, 2 + CRAZY_TUNE.walk, 0.001), String(match.players[0].x));
  assert.equal(match.players[0].z, 5);
  assert.equal(match.players[0].face, RIGHT);
});

test('벽에 대고 눌러도 떨리지 않는다', () => {
  const match = arena();
  put(match, 0, 0, 5);
  block(match, 1, 5, WALL);
  for (let i = 0; i < 60; i++) {
    run(match, 1, { 0: { dir: i % 2 ? LEFT : RIGHT } });
    assert.ok(near(match.players[0].x, 0, 1e-9) && near(match.players[0].z, 5, 1e-9));
  }
});

test('막힌 것 앞에서는 칸 가운데에 딱 멈춘다', () => {
  const match = arena();
  put(match, 0, 2, 5);
  block(match, 6, 5, BOX);
  run(match, 120, { 0: { dir: RIGHT } });
  assert.ok(near(match.players[0].x, 5, 1e-9));
});

test('길이 열린 쪽으로 조금 어긋난 채 꺾어도 걸리지 않고 줄 가운데로 들어간다', () => {
  for (const off of [-0.35, 0.35]) {
    const match = arena();
    // 세로로 난 길 하나(x=5): 양옆은 막혀 있다.
    for (let z = 0; z < 6; z++) { block(match, 4, z, WALL); block(match, 6, z, WALL); }
    put(match, 0, 5 + off, 6);
    let still = 0;
    for (let i = 0; i < 40; i++) {
      const { x, z } = match.players[0];
      run(match, 1, { 0: { dir: UP } });
      if (near(x, match.players[0].x, 1e-9) && near(z, match.players[0].z, 1e-9)) still++;
    }
    assert.equal(still, 0);
    assert.ok(near(match.players[0].x, 5, 1e-9) && match.players[0].z < 4.5, JSON.stringify(match.players[0]));
  }
});

test('내 줄이 막혔어도 옆 줄에 많이 걸쳐 있으면 옆 줄로 미끄러져 들어간다', () => {
  const match = arena();
  for (let x = 0; x < 15; x++) if (x !== 5) block(match, x, 4, WALL);
  put(match, 0, 4.3, 5); // 내 줄은 4(막힘), 0.3 만큼 5(열림)에 걸쳤다
  run(match, 30, { 0: { dir: UP } });
  assert.ok(near(match.players[0].x, 5, 1e-9) && match.players[0].z < 4.5, JSON.stringify(match.players[0]));
  const stuck = arena();
  for (let x = 0; x < 15; x++) if (x !== 5) block(stuck, x, 4, WALL);
  put(stuck, 0, 4.1, 5); // 조금만 걸쳤으면 딴 길로 새지 않는다
  run(stuck, 30, { 0: { dir: UP } });
  assert.ok(near(stuck.players[0].x, 4.1, 1e-9) && near(stuck.players[0].z, 5, 1e-9));
});

test('꺾을 방향을 미리 누르고 있으면 가던 길을 가다가 첫 열린 길에서 꺾는다', () => {
  const match = arena();
  for (let x = 0; x < 15; x++) if (x !== 6) block(match, x, 4, WALL);
  put(match, 0, 2, 5);
  run(match, 90, { 0: { dir: UP, alt: RIGHT } });
  assert.ok(near(match.players[0].x, 6, 1e-9) && match.players[0].z < 4, JSON.stringify(match.players[0]));
});

test('서랍장은 0.3초 밀면 한 칸 움직인다', () => {
  const match = arena();
  put(match, 0, 4, 5);
  block(match, 5, 5, DRAWER);
  run(match, 17, { 0: { dir: RIGHT } });
  assert.equal(blockAt(match, 5, 5), DRAWER);
  const events = run(match, 1, { 0: { dir: RIGHT } });
  assert.equal(blockAt(match, 5, 5), 0);
  assert.equal(blockAt(match, 6, 5), DRAWER);
  assert.deepEqual(events.filter((e) => e.t === 'push').map((e) => [e.x, e.z, e.dir]), [[5, 5, RIGHT]]);
});

test('밀다가 손을 떼면 처음부터 다시 민다', () => {
  const match = arena();
  put(match, 0, 4, 5);
  block(match, 5, 5, DRAWER);
  run(match, 12, { 0: { dir: RIGHT } });
  run(match, 1);
  run(match, 12, { 0: { dir: RIGHT } });
  assert.equal(blockAt(match, 5, 5), DRAWER);
});

test('건너편이 막혀 있거나 사람이 있으면 밀리지 않고, 아이템은 깔려 사라진다', () => {
  const blocked = arena();
  put(blocked, 0, 4, 5);
  block(blocked, 5, 5, DRAWER); block(blocked, 6, 5, BOX);
  run(blocked, 60, { 0: { dir: RIGHT } });
  assert.equal(blockAt(blocked, 5, 5), DRAWER);

  const someone = arena();
  put(someone, 0, 4, 5); put(someone, 1, 6.4, 5);
  block(someone, 5, 5, DRAWER);
  run(someone, 60, { 0: { dir: RIGHT } });
  assert.equal(blockAt(someone, 5, 5), DRAWER);

  const edge = arena();
  put(edge, 0, 13, 5);
  block(edge, 14, 5, DRAWER);
  run(edge, 60, { 0: { dir: RIGHT } });
  assert.equal(blockAt(edge, 14, 5), DRAWER);

  const crushed = arena();
  put(crushed, 0, 4, 5);
  block(crushed, 5, 5, DRAWER); item(crushed, 6, 5, 1);
  run(crushed, 18, { 0: { dir: RIGHT } });
  assert.equal(blockAt(crushed, 6, 5), DRAWER);
  assert.equal(itemAt(crushed, 6, 5), 0);
});

test('상자와 막힌 블록은 밀리지 않는다', () => {
  for (const kind of [BOX, WALL] as const) {
    const match = arena();
    put(match, 0, 4, 5);
    block(match, 5, 5, kind);
    run(match, 90, { 0: { dir: RIGHT } });
    assert.equal(blockAt(match, 5, 5), kind);
  }
});

test('아래로 걸어도 판 밖으로 나가지 않는다', () => {
  const match = arena();
  put(match, 0, 7, 11);
  run(match, 120, { 0: { dir: DOWN } });
  assert.ok(near(match.players[0].z, 12, 1e-9));
});
