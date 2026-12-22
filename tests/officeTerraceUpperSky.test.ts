import assert from 'node:assert/strict';
import test from 'node:test';
import type { Mesh, ShaderMaterial } from 'three';
import { inkUpperCirrus, satellitePass } from '../src/features/office/render/terraceUpperSky.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';
import { TerraceView, VIEW_W } from '../src/features/office/render/terraceView.ts';

test('상공 권운은 각 방위에 여백을 남기고 기존 세 층의 15비트를 온전히 보존한다', () => {
  const height = 128;
  const map = new Uint8Array(VIEW_W * height * 2).fill(93);
  inkUpperCirrus(map, VIEW_W, height);
  const coverage = [0, 0, 0, 0];
  for (let y = 0; y < height; y++) for (let x = 0; x < VIEW_W; x++) {
    const i = (y * VIEW_W + x) * 2;
    assert.equal(map[i], 93);
    assert.equal(map[i + 1] & 127, 93);
    if (map[i + 1] & 128) {
      coverage[Math.floor(4 * x / VIEW_W)]++;
      assert.ok(y >= 4 && y < height - 4);
    }
  }
  for (const count of coverage) assert.ok(count > 900 && count < VIEW_W * height / 4 * .13);
  const same = map.slice();
  inkUpperCirrus(same, VIEW_W, height);
  assert.deepEqual(same, map);
});

test('위성이 궤도를 바꿀 때는 보이지 않고 횡단 도중에만 잠깐 밝아진다', () => {
  assert.equal(satellitePass(0, VIEW_W), null);
  assert.equal(satellitePass(136.99, VIEW_W), null);
  assert.equal(satellitePass(137, VIEW_W), null);
  const a = satellitePass(39, VIEW_W)!, b = satellitePass(41, VIEW_W)!, c = satellitePass(43, VIEW_W)!;
  assert.ok(a.x < b.x && b.x < c.x && b.y < 0);
  assert.deepEqual([a.glint, b.glint, c.glint], [0, 1, 0]);
  assert.ok(satellitePass(4.1, VIEW_W)!.light < .05);
});

test('위성은 두 하늘 층이 공유하고 낮이나 강수, 모션 감소 설정에서는 사라진다', () => {
  const view = new TerraceView();
  try {
    const upper = view.mesh.children[0] as Mesh;
    const uniforms = (upper.material as ShaderMaterial).uniforms;
    assert.equal(uniforms.satellite, view.mesh.material.uniforms.satellite);
    assert.equal(uniforms.cloudMap, view.mesh.material.uniforms.cloudMap);
    const visible = (minutes: number, weather: string, reduce = false) => {
      view.paint(districtLight(minutes, weather, 11), minutes, 11, weather, 41);
      view.frame(0, .32, .25, 2, 41, reduce);
      return view.mesh.material.uniforms.satellite.value.z > 0;
    };
    assert.ok(visible(0, 'sun'));
    for (const height of [360, 540, 720, 1080]) {
      view.frame(.5, .34, .25, 2, 41, false, Math.round(height * 16 / 9), height, 2);
      const {x,y,z} = uniforms.satellite.value;
      const f = uniforms.frame.value;
      assert.ok(z > 0 && x / VIEW_W >= f.x && x / VIEW_W < f.x + f.z);
      assert.ok(y >= Math.floor((1 - f.y - f.w) * 300) + 16 && y < 140);
    }
    assert.equal(visible(720, 'sun'), false);
    assert.equal(visible(0, 'storm'), false);
    assert.equal(visible(0, 'cloud'), false);
    assert.equal(visible(0, 'rain'), false);
    assert.equal(visible(0, 'sun', true), false);
  } finally { view.dispose(); }
});
