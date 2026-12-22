// 판 그리기의 순수한 셈: 그림판의 크기, 비쳐 보일 자리, 바닥의 예고. 그림 자체는 앱 엔진에서 눈으로 본다.
import assert from 'node:assert/strict';
import test from 'node:test';

import { boardLayout, floorMarks, hiddenBehind, tagTop, windowSeats } from '../src/features/office/crazy/render/CrazyBoard.ts';
import { CrazyFx, WORD_LIFE } from '../src/features/office/crazy/render/crazyFx.ts';
import { startClosing } from '../src/features/office/crazy/rules/gas.ts';
import { BLOCK, CRAZY_H, CRAZY_W, cellOf } from '../src/features/office/crazy/rules/types.ts';
import { arena, block, put, run, tap } from './helpers/crazyMatch.ts';

test('두 각도의 그림판은 시안의 크기다', () => {
  assert.deepEqual(boardLayout('a'), { w: 512, h: 482, left: 16, top: 52, cellH: 32 });
  assert.deepEqual(boardLayout('b'), { w: 512, h: 391, left: 16, top: 52, cellH: 25 });
});

test('앞 칸에 블록이 서 있는 자리만 비쳐 보인다', () => {
  const match = arena(2);
  block(match, 4, 6, BLOCK.box);
  assert.equal(hiddenBehind(match, 4, 5), true);
  assert.equal(hiddenBehind(match, 3.6, 5.4), true); // 걷는 중이면 가까운 칸으로 본다
  assert.equal(hiddenBehind(match, 3.4, 5), false);
  assert.equal(hiddenBehind(match, 4, 6), false);
  assert.equal(hiddenBehind(match, 4, CRAZY_H - 1), false); // 맨 아랫줄 앞에는 아무것도 없다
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
  assert.equal(ring.size, 2 * (CRAZY_W + CRAZY_H) - 4);
  assert.equal(ring.get(cellOf(0, 7)), 'close');
  run(match, 125);
  assert.equal(floorMarks(match).size, 0); // 찬 뒤에는 예고가 아니라 방귀다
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
