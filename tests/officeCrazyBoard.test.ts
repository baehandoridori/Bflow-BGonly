// 판 그리기의 순수한 셈: 그림판의 크기, 비쳐 보일 자리, 바닥의 예고. 그림 자체는 앱 엔진에서 눈으로 본다.
import assert from 'node:assert/strict';
import test from 'node:test';

import { balloonShape, boardLayout, floorMarks, hiddenBehind, tagTop, windowSeats } from '../src/features/office/crazy/render/CrazyBoard.ts';
import { CrazyFx, WORD_LIFE } from '../src/features/office/crazy/render/crazyFx.ts';
import { startClosing } from '../src/features/office/crazy/rules/gas.ts';
import { BLOCK, cellOf } from '../src/features/office/crazy/rules/types.ts';
import { arena, block, put, run, tap } from './helpers/crazyMatch.ts';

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
