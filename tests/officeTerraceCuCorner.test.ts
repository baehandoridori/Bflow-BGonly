import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry } from 'three';
import { paintStreetFront, streetSheets } from '../src/features/office/render/terraceSeogyo.ts';
import { cuFlankSheet, cuFittings, paintCuFlank } from '../src/features/office/render/terraceCuCorner.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

const [w, h] = cuFlankSheet;
function paint(side: boolean, minutes: number) {
  const pixels = new Uint32Array(w * h);
  const ctx = {
    fillStyle: '',
    fillRect(x: number, y: number, width: number, height: number) {
      assert.ok([x, y, width, height].every(Number.isInteger));
      assert.ok(x >= 0 && y >= 0 && width > 0 && height > 0 && x + width <= w && y + height <= h);
      assert.match(this.fillStyle, /^#[0-9a-f]{6}$/i);
      const value = 0xff000000 + parseInt(this.fillStyle.slice(1), 16);
      for (let i = y; i < y + height; i++) pixels.fill(value, i * w + x, i * w + x + width);
    }
  };
  const c = ctx as unknown as CanvasRenderingContext2D;
  const tone = districtLight(minutes, 'sun', 11);
  const mix = (a: string, b: string, t: number) => t < .5 ? a : b;
  if (side) paintCuFlank(c, tone, mix);
  else paintStreetFront(c, 'corner', { tone, mix, lit: () => false, lamp: () => '#fcb397', open: () => true });
  assert.ok(!pixels.includes(0));
  return (x: number, y: number) => pixels[x + y * w] & 0xffffff;
}

test('23길 오른쪽 끝과 29가길 왼쪽 끝에 보라 띠가 이어지고, 밤에도 냉장고 뒤 진열창에 불이 켜진다', () => {
  assert.deepEqual(streetSheets.corner, cuFlankSheet);
  for (const m of [715, 1220]) {
    const front = paint(false, m), side = paint(true, m);
    for (let y = 111; y < 125; y++) assert.equal(front(w - 1, y), side(0, y));
    assert.notEqual(front(0, 112), front(w - 1, 112));
    assert.notEqual(side(0, 112), side(w - 1, 112));
    assert.equal(side(47, 114), 0xfffaf0);
    assert.equal(side(127, 115), 0xfff0d5);
  }
  assert.ok(paint(true, 1220)(29, 130) > paint(true, 715)(29, 130));
});

test('CU의 냉장고·계단·둥근 창은 29가길을 향하고 정면은 좁은 처마만 내민다', t => {
  const unit = new BoxGeometry(), height = 16.7 * 1.6 / 3.45;
  const { mesh, paint, dispose } = cuFittings(unit, 9.6, height, 9.2);
  let released = false;
  unit.addEventListener('dispose', () => { released = true; });
  t.after(() => unit.dispose());
  mesh.computeBoundingBox();
  const bounds = mesh.boundingBox!;
  assert.ok(bounds.max.x > .32 && bounds.max.x < .39);
  assert.ok(bounds.max.z > .16 && bounds.max.z <= .21);
  assert.ok(bounds.min.y > -.00001 && bounds.min.z > -9.25);
  assert.ok(bounds.max.y > height && bounds.max.y < height + .32);
  paint(districtLight(812, 'rain', 5));
  const day = mesh.instanceColor!.array.slice();
  paint(districtLight(1195, 'sun', 5));
  assert.notDeepEqual(mesh.instanceColor!.array, day);
  dispose();
  assert.equal(released, false);
});
