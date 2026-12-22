import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, Matrix4 } from 'three';
import { signDots } from '../src/features/office/render/terraceLettering.ts';
import { storeLightX, terraceUtilities } from '../src/features/office/render/terraceUtilities.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

test('가게의 간판과 보도에 비친 빛은 정면의 방향이 달라도 왼쪽부터 같은 순서다', () => {
  const row = (far: boolean) => [0, 1, 2].map(i => storeLightX(-8, 7, 3, i, far));
  assert.deepEqual(row(true), [4.5, -.5, -5.5]);
  assert.deepEqual(row(false), [-5.5, -.5, 4.5]);
});

test('맞은편 간판은 운영 체제 글꼴과 무관하게 아홉 점 안에 받침까지 그린다', () => {
  for (const text of ['스크린야구', '김家네', '짱주먹밥', 'つける', '홍대 SMART', '홍대실가게', '복권', 'PILATES', 'zimo HAIR']) {
    const g = signDots(text)!;
    assert.ok(g && g.h <= 9 && g.w <= 56, text);
    assert.equal(g.pts.length % 2, 0);
    for (let i = 0; i < g.pts.length; i += 2) assert.ok(g.pts[i] < g.w && g.pts[i + 1] < g.h, text);
  }
  assert.equal(signDots('다른 상호'), undefined);
});

test('가로등의 전구와 광원은 전봇대보다 보도 쪽에 있고 낮밤이 바뀌어도 배선은 고정된다', () => {
  const unit = new BoxGeometry();
  const u = terraceUtilities(unit, 5, 19, -3.28);
  assert.equal(u.bulbs.count, 5);
  const m = new Matrix4();
  u.spots.forEach((spot, i) => {
    u.bulbs.getMatrixAt(i, m);
    assert.ok(spot.z < 19 - .7);
    assert.ok(Math.abs(m.elements[12] - spot.x) < .001 && Math.abs(m.elements[14] - spot.z) < .001);
    assert.ok(m.elements[13] > spot.y && m.elements[13] - spot.y < .2);
  });
  const wire = u.lines.geometry.getAttribute('position');
  assert.ok(wire.count % 2 === 0 && wire.count > 300);
  for (let i = 0; i < wire.count; i++) assert.ok(wire.getZ(i) < 19);
  const shape = Array.from(wire.array);
  u.paint(districtLight(750, 'sun', 5));
  const day = u.hardware.instanceColor!.array.slice();
  u.paint(districtLight(1320, 'rain', 5));
  assert.notDeepEqual(day, u.hardware.instanceColor!.array);
  assert.deepEqual(Array.from(wire.array), shape);
  u.dispose();
  u.bulbs.material.dispose();
  unit.dispose();
});
