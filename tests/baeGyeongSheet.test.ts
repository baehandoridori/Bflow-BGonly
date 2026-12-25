import test from 'node:test';
import assert from 'node:assert/strict';
import { liftAt, sheetEar, sheetFold, sheetPixels, sheetsToDrop, type Pt } from '../src/features/bae-gyeong/make/sheet/sheetMath.ts';

// 작화지: 종이 넘기듯 쌓이고 들춰 보는 그림의 셈 (설계 5.2)
test('위쪽 핀이 종이를 잡고 있다: 아무리 끌어도 접히는 금이 핀을 넘지 않는다', () => {
  assert.equal(sheetFold([1, 0.5], [1, 0.5]), null);
  for (const m of [[0.5, 0.2], [-3, -3], [1.4, -2]] as Pt[]) {
    const f = sheetFold(sheetEar(9 / 16), m)!; const dot = (p: Pt) => p[0] * f.dir[0] + p[1] * f.dir[1];
    assert.ok(f.L >= Math.max(dot([-0.03, -0.018]), dot([1.03, -0.018])) - 1e-9); assert.ok(f.R >= 0.018 && f.R <= 0.075);
    assert.ok(Math.abs(Math.hypot(...f.dir) - 1) < 1e-9 && f.dir[1] > 0, '종이는 늘 아래에서 위로 넘어간다');
  }
});
test('손잡이 0 은 내려놓은 자리, 100 은 거의 다 넘긴 자리', () => { assert.deepEqual(liftAt(0, 0.5625), [1, 0.5625]); assert.deepEqual(liftAt(100, 0.5625), [0.1, -0.05]); });
test('다시 들어왔을 때는 이미 온 장이 내려오지 않는다', () => {
  assert.deepEqual(sheetsToDrop(new Set(), ['rough', 'p1'], true), []);
  assert.deepEqual(sheetsToDrop(new Set(['rough', 'p1']), ['rough', 'p1', 'p2'], false), ['p2']);
  assert.deepEqual(sheetsToDrop(new Set(['rough']), ['rough', 'p1', 'done'], false), ['done']);   // 한꺼번에 오면 맨 위 한 장만
  assert.deepEqual(sheetsToDrop(new Set(['rough', 'p1']), ['rough', 'p1'], false), []);
});
test('캔버스는 배율 2 · 320만 화소까지', () => {
  assert.deepEqual(sheetPixels(800, 450, 3), [1600, 900]); assert.deepEqual(sheetPixels(800, 450, 1), [800, 450]);
  const [w, h] = sheetPixels(2400, 1350, 2); assert.ok(w * h <= 3_200_000); assert.deepEqual(sheetPixels(0, 0, Number.NaN), [1, 1], '아직 자리가 없을 때');
});
