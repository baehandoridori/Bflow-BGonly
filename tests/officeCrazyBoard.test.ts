// 판 그리기의 순수한 셈: 그림판의 크기, 비쳐 보일 자리, 바닥의 예고. 그림 자체는 앱 엔진에서 눈으로 본다.
import assert from 'node:assert/strict';
import test from 'node:test';

import { balloonShape, boardLayout, floorMarks, hiddenBehind, tagTop, windowSeats } from '../src/features/office/crazy/render/CrazyBoard.ts';
import { CrazyFx, WORD_LIFE } from '../src/features/office/crazy/render/crazyFx.ts';
import { BalloonPath, SpeedTrail, rustling, watching } from '../src/features/office/crazy/render/crazySpots.ts';
import { groundOf } from '../src/features/office/crazy/rules/floor.ts';
import { startClosing } from '../src/features/office/crazy/rules/gas.ts';
import { CRAZY_MAPS } from '../src/features/office/crazy/rules/maps.ts';
import { BLOCK, CRAZY_W, cellOf } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyDir, CrazyMatch } from '../src/features/office/crazy/rules/types.ts';
import { arena, block, put, run, tap } from './helpers/crazyMatch.ts';

const RIGHT = 4;

test('두 각도의 그림판은 시안의 크기이고, 큰 맵이면 그만큼 크다', () => {
  assert.deepEqual(boardLayout('a', { w: 15, h: 13 }), { w: 496, h: 474, left: 8, top: 50, cellH: 32 });
  assert.deepEqual(boardLayout('b', { w: 15, h: 13 }), { w: 496, h: 383, left: 8, top: 50, cellH: 25 });
  assert.deepEqual(boardLayout('a', { w: 23, h: 17 }), { w: 752, h: 602, left: 8, top: 50, cellH: 32 });
});

test('앞 칸에 블록이 서 있는 자리만 비쳐 보인다', () => {
  const match = arena(2);
  block(match, 4, 6, BLOCK.box);
  assert.equal(hiddenBehind(match, 4, 5), true);
  assert.equal(hiddenBehind(match, 3.6, 5.4), true); // 걷는 중이면 가까운 칸으로 본다
  assert.equal(hiddenBehind(match, 3.4, 5), false);
  assert.equal(hiddenBehind(match, 4, 6), false);
  assert.equal(hiddenBehind(match, 4, match.h - 1), false); // 맨 아랫줄 앞에는 아무것도 없다(판 밖은 막힌 칸이지만 서 있는 것이 아니다)
});

test('바닥의 예고: 날아오는 응가의 5×5, 조여 올 겹, 창문 방구의 줄 — 블록이 있는 칸은 빼고', () => {
  const match = arena(3);
  put(match, 0, 7, 11); put(match, 1, 7, 10); put(match, 2, 8, 11);
  assert.equal(floorMarks(match).size, 0);
  block(match, 5, 5, BLOCK.wall);
  match.tosses.push({ id: 90, owner: 0, fromX: 7, fromZ: 11, x: 4, z: 5, from: 0, at: 40 });
  const poop = floorMarks(match);
  assert.equal(poop.size, 24);
  assert.deepEqual([poop.get(cellOf(2, 3)), poop.get(cellOf(6, 7)), poop.get(cellOf(5, 5)), poop.get(cellOf(7, 5))], ['poop', 'poop', undefined, undefined]);
  match.tosses = [];
  startClosing(match);
  run(match, 1);
  const ring = floorMarks(match);
  assert.equal(ring.size, 2 * (match.w + match.h) - 4);
  assert.equal(ring.get(cellOf(0, 7)), 'close');
  run(match, 125);
  assert.equal(floorMarks(match).size, 0); // 찬 뒤에는 예고가 아니라 방귀다
});

test('떨어진 응가의 5×5 는 냄새가 닿을 때까지 물들어 있고, 닿은 칸부터 예고가 걷힌다', () => {
  const match = arena(3);
  put(match, 0, 0, 12); put(match, 1, 14, 12); put(match, 2, 14, 0);
  match.tosses.push({ id: match.nextId++, owner: 0, fromX: 0, fromZ: 12, x: 7, z: 6, from: 0, at: 1 });
  run(match, 1);
  assert.equal(match.tosses.length, 0);
  assert.equal(floorMarks(match).size, 24); // 응가가 앉은 칸은 블록이다
  run(match, 120);
  assert.equal(floorMarks(match).size, 24);
  run(match, 40);
  assert.equal(floorMarks(match).size, 16); // 둘레 여덟 칸에는 이미 냄새가 닿았다
  run(match, 32);
  assert.equal(floorMarks(match).size, 0);
});

test('풍선은 천천히 숨 쉬듯 부풀다가 터지기 직전에만 빨라진다 — 판이 얼마나 지났는지와는 상관없다', () => {
  const early = { from: 0, at: 180 }, late = { from: 9000, at: 9180 };
  for (let age = 0; age < 180; age += 7) assert.deepEqual(balloonShape(late, 9000 + age), balloonShape(early, age));
  /** 그 사이에 부풀고 가라앉은 횟수. */
  const breaths = (from: number, to: number) => {
    let turns = 0, way = 0;
    for (let age = from; age < to; age++) {
      const step = Math.sign(balloonShape(early, age + 1).w - balloonShape(early, age).w);
      if (step !== 0 && way !== 0 && step !== way) turns++;
      if (step !== 0) way = step;
    }
    return turns / 2;
  };
  assert.ok(breaths(20, 120) <= 1.5, `앞의 1.7초에 ${breaths(20, 120)}번`);
  assert.ok(breaths(130, 180) >= 1.5, `끝의 0.8초에 ${breaths(130, 180)}번`);
  // 한 장 사이에 툭 튀지 않는다.
  for (let age = 20; age < 179; age++) assert.ok(Math.abs(balloonShape(early, age + 1).w - balloonShape(early, age).w) < 0.05, String(age));
});

test('진 사람은 자기 창문에 서고, 방구를 뀌려 하면 그 줄이 물든다', () => {
  const match = arena(3);
  put(match, 0, 3, 11); put(match, 1, 9, 11); put(match, 2, 3, 2);
  Object.assign(match.players[2], { state: 'out', window: 1, puffAt: 0 });
  assert.deepEqual(windowSeats(match), [[], [2], [], [], []]);
  block(match, 4, 3, BLOCK.wall);
  tap(match, 2, 'drop');
  const marks = floorMarks(match);
  assert.deepEqual([...marks].sort((a, b) => a[0] - b[0]), [[cellOf(4, 0), 'puff'], [cellOf(4, 1), 'puff'], [cellOf(4, 2), 'puff']]);
});

test('이름표는 맨 윗줄에서 탈것을 타고 있어도 판 위로 잘리지 않는다', () => {
  assert.equal(tagTop(200, 47, 19), 134);
  assert.equal(tagTop(73, 62, 19), 0);
});

test('맨 윗줄에서는 떠오르는 말이 이름을 가리므로, 말이 떠 있는 동안 그 사람의 이름을 뺀다', () => {
  const fx = new CrazyFx();
  fx.say(10, 2, 100, 13, '켁!');
  fx.say(10, 4, 200, 60, '켁!');
  assert.deepEqual(fx.hushed(12), [2]);
  assert.deepEqual(fx.hushed(10 + WORD_LIFE), []);
});

test('한 사람의 말은 겹쳐 뜨지 않는다: 새 말이 앞말을 밀어내고, 한꺼번에 뜨는 말은 위로 쌓인다', () => {
  const fx = new CrazyFx(), texts = () => fx.spoken(21).map((word) => word.text);
  fx.say(10, 1, 100, 80, '켁!');
  fx.say(20, 1, 104, 80, '살았다!');
  fx.say(20, 3, 50, 80, '마스크!');
  assert.deepEqual(texts(), ['살았다!', '마스크!']);
  fx.say(20, 1, 104, 80, '길이 +1');
  assert.deepEqual(texts(), ['살았다!', '마스크!', '길이 +1']);
  assert.deepEqual(fx.spoken(21).filter((word) => word.seat === 1).map((word) => word.y), [80, 69]);
});

const lay = (match: CrazyMatch, x: number, z: number, more: { roll?: CrazyDir; at?: number } = {}) => {
  const b = { id: match.nextId++, owner: 1, x, z, from: match.tick, at: match.tick + (more.at ?? 900), reach: 1, pass: 0, roll: more.roll ?? 0 as CrazyDir, hop: match.tick + (more.roll ? 4 : 20) };
  match.balloons.push(b);
  return b;
};

test('벨트에 실려 가는 풍선은 모퉁이에서도 툭 튀지 않고 이어져 보인다', () => {
  const match = arena(2, { map: 'belt' }), path = new BalloonPath();
  put(match, 0, 0, 0); put(match, 1, 18, 14);
  const b = lay(match, 12, 3);
  let last = path.at(groundOf(match), b, match.tick), far = 0;
  assert.deepEqual([last.x, last.z], [12, 3]);
  for (let i = 0; i < 300; i++) {
    run(match, 1);
    const spot = path.at(groundOf(match), b, match.tick);
    far = Math.max(far, Math.hypot(spot.x - last.x, spot.z - last.z));
    assert.ok(Math.hypot(spot.x - b.x, spot.z - b.z) <= 0.75, `${match.tick}: ${spot.x},${spot.z}`);
    last = spot;
  }
  assert.ok(b.x === 15 && b.z > 5, `${b.x},${b.z}`); // 모퉁이를 돌았다
  assert.ok(far < 0.06, String(far));
});

test('벨트에서 앞이 막힌 풍선은 칸 가운데에 서고, 길이 열리면 거기서 이어 간다', () => {
  const match = arena(2, { map: 'belt' }), path = new BalloonPath();
  put(match, 0, 0, 0); put(match, 1, 18, 14);
  block(match, 9, 3, BLOCK.wall);
  const b = lay(match, 7, 3);
  let last = path.at(groundOf(match), b, match.tick), far = 0;
  const follow = (ticks: number) => { for (let i = 0; i < ticks; i++) { run(match, 1); const spot = path.at(groundOf(match), b, match.tick); far = Math.max(far, Math.hypot(spot.x - last.x, spot.z - last.z)); last = spot; } };
  follow(140);
  assert.deepEqual([b.x, last.x, last.z], [8, 8, 3]);
  block(match, 9, 3, BLOCK.none);
  follow(60);
  assert.ok(last.x > 9.2, String(last.x));
  assert.ok(far < 0.1, String(far));
});

test('차인 풍선은 미끄러지듯 이어 굴러가다 막힌 칸 앞의 가운데에 선다', () => {
  const match = arena(2), path = new BalloonPath();
  put(match, 0, 0, 0); put(match, 1, 14, 12);
  block(match, 9, 5, BLOCK.wall);
  const b = lay(match, 3, 5, { roll: 4 });
  let last = path.at(groundOf(match), b, match.tick), far = 0;
  for (let i = 0; i < 70; i++) { run(match, 1); const spot = path.at(groundOf(match), b, match.tick); far = Math.max(far, spot.x - last.x); assert.ok(spot.x >= last.x - 1e-9); last = spot; }
  assert.deepEqual([b.x, b.roll, last.x], [8, 0, 8]);
  assert.ok(far < 0.3, String(far));
});

test('변기의 풍선은 물에 잠겨 내려가고 다음 변기에서 떠오른다. 다음 변기가 막혔으면 조금만 잠겨 떠 있다', () => {
  const { toilets } = CRAZY_MAPS.toilet, spot = (cell: number) => [cell % CRAZY_W, Math.floor(cell / CRAZY_W)] as const;
  const match = arena(2, { map: 'toilet' }), path = new BalloonPath();
  put(match, 0, 8, 6); put(match, 1, 8, 7);
  const b = lay(match, ...spot(toilets[0]));
  b.hop = match.tick + 24;
  const sinks = [];
  for (let i = 0; i < 23; i++) { run(match, 1); sinks.push(path.at(groundOf(match), b, match.tick).sink); }
  assert.ok(sinks[2] < 0.2 && sinks[22] > 0.9 && sinks.every((v, i) => i === 0 || v >= sinks[i - 1]), sinks.join());
  run(match, 1);
  assert.equal(cellOf(b.x, b.z), toilets[1]);
  const up = path.at(groundOf(match), b, match.tick);
  assert.ok(up.x === b.x && up.sink > 0.7, JSON.stringify(up)); // 멀리 미끄러져 가지 않고 그 자리에서 떠오른다
  run(match, 14);
  assert.equal(path.at(groundOf(match), b, match.tick).sink, 0);
  const stuck = arena(2, { map: 'toilet' }), still = new BalloonPath();
  put(stuck, 0, 8, 6); put(stuck, 1, 8, 7);
  block(stuck, ...spot(toilets[1]), BLOCK.wall);
  const one = lay(stuck, ...spot(toilets[0]));
  one.hop = stuck.tick + 24;
  run(stuck, 60);
  assert.ok(still.at(groundOf(stuck), one, stuck.tick).sink <= 0.35);
});

test('덤불에 숨은 사람은 이 화면에서 안 보인다 — 우리 편이거나 바로 곁이면 보이고, 다 졌거나 판이 끝나면 모두 보인다', () => {
  const match = arena(4, { map: 'camp', mode: 'team', teams: [0, 1, 0, 1] });
  put(match, 0, 9, 7); put(match, 1, 1, 3); put(match, 2, 17, 11); put(match, 3, 18, 0);
  assert.equal(watching(match, [0], { x: 1, z: 3, seat: 1 }), false);
  assert.equal(watching(match, [0], { x: 17, z: 11, seat: 2 }), true); // 우리 편
  assert.equal(watching(match, [0], { x: 18, z: 0, seat: 3 }), true); // 덤불 밖
  put(match, 0, 2, 3);
  assert.equal(watching(match, [0], { x: 1, z: 3, seat: 1 }), true); // 바로 곁
  put(match, 0, 9, 7);
  assert.equal(watching(match, [], { x: 1, z: 3, seat: 1 }), true); // 구경만 하는 화면
  match.players[0].state = 'out';
  assert.equal(watching(match, [0], { x: 1, z: 3, seat: 1 }), true);
  match.players[0].state = 'on'; match.over = { winner: 0, tick: 0 } as CrazyMatch['over'];
  assert.equal(watching(match, [0], { x: 1, z: 3, seat: 1 }), true);
});

test('소리 없는 방귀는 놓은 편과 바로 곁의 사람에게만 보인다', () => {
  const match = arena(2);
  put(match, 0, 3, 5); put(match, 1, 9, 5);
  const ball = { x: 3, z: 5, seat: 0, hush: true };
  assert.deepEqual([watching(match, [0], ball), watching(match, [1], ball), watching(match, [1], { ...ball, hush: false })], [true, false, true]);
  put(match, 1, 4, 6);
  assert.equal(watching(match, [1], ball), true);
});

test('빠르게 지나온 자리에는 잔상이 남고 빠를수록 길다. 여느 걸음에는 남지 않고, 멈추면 곧 사라진다', () => {
  const trail = (speed: number, rest = 0) => {
    const match = arena(2), out = new SpeedTrail();
    put(match, 0, 1, 5); put(match, 1, 1, 12); match.tune.walk = speed;
    for (let i = 0; i < 50 + rest; i++) {
      const before = match.players.map(({ x, z }) => ({ x, z }));
      run(match, 1, i < 50 ? { 0: { dir: RIGHT } } : {});
      out.note(match, before);
    }
    return out.ghosts(match.tick);
  };
  assert.equal(trail(4.4).length, 0);
  const cola = trail(7), slip = trail(9), long = (ghosts: { x: number }[]) => ghosts[ghosts.length - 1].x - ghosts[0].x;
  assert.ok(cola.length >= 3 && cola.every((ghost, i) => ghost.pose.seat === 0 && (i === 0 || (ghost.x > cola[i - 1].x && ghost.fade > cola[i - 1].fade))));
  assert.ok(long(slip) > long(cola) * 1.3, `${long(slip)} · ${long(cola)}`);
  assert.equal(trail(7, 30).length, 0);
});

test('덤불은 그 안에서 누가 걷거나 풍선이 숨 쉬면 흔들린다', () => {
  const match = arena(2, { map: 'camp' });
  put(match, 0, 1, 3); put(match, 1, 18, 0);
  assert.equal(rustling(match).size, 0); // 가만히 숨어 있으면 티가 나지 않는다
  match.players[0].moving = true;
  assert.deepEqual([...rustling(match).keys()], [cellOf(1, 3)]);
  match.players[0].moving = false;
  lay(match, 4, 5);
  assert.deepEqual([...rustling(match).keys()], CRAZY_MAPS.camp.floor[cellOf(4, 5)] ? [cellOf(4, 5)] : []);
});
