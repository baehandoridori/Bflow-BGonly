// 테라스 너머의 실제 풍경(terraceView.ts): 방위가 사무실의 네 시점에 맞게 놓이고, 그림 한 장이 가볍다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { terraceSun, terraceViewStats, viewColumn, VIEW_W } from '../src/features/office/render/terraceView.ts';

test('the view: each of the four turns looks at the real bearing from the terrace (짱주먹밥 across the street is turn 2)', () => {
  const quarter = VIEW_W / 4;
  // 그림의 한 시점(4분의 1)의 가운데가 그 시점이 보는 방위다: 0 → 63°(북동), 1 → 333°, 2 → 243°(길 건너), 3 → 153°.
  assert.equal(viewColumn(63), quarter * 0.5);
  assert.equal(viewColumn(153), quarter * 1.5);
  assert.equal(viewColumn(243), quarter * 2.5);
  assert.equal(viewColumn(333), quarter * 3.5);
  assert.equal(viewColumn(18 + 360), 0, 'a full turn comes back to the start');
});

test('the view: one small picture of material numbers, drawn once (no canvas per minute)', () => {
  const stats = terraceViewStats();
  assert.ok(stats.bytes >= stats.width * stats.height * 2, 'the picture plus the dot clouds and the two small glow maps');
  assert.ok(stats.bytes <= 2_000_000, `about 1.3MB with the clouds and glow maps, not more: ${stats.bytes}`);
  assert.ok(stats.materials < 256, 'every material fits in the colour table');
});

test('the sun: rises in the east, stands in the south at noon, sets in the west — in winter toward 짱주먹밥', () => {
  const december = 11;
  const noon = terraceSun(12 * 60 + 10, december);
  assert.ok(noon.e > 20 && Math.abs(noon.az - 180) < 15, `noon: ${JSON.stringify(noon)}`);
  const evening = terraceSun(16 * 60 + 50, december);
  assert.ok(evening.e > 0 && evening.e < 8, `late afternoon is low: ${evening.e}`);
  assert.ok(Math.abs(evening.az - 240) < 15, `and over the street, toward 243°: ${evening.az}`);
  assert.ok(terraceSun(23 * 60, december).e < 0, 'night: below the horizon');
});
