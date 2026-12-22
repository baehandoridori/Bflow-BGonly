import test from 'node:test';
import assert from 'node:assert/strict';
import { indexTerraceLights, TERRACE_LIGHT_GLSL, TERRACE_LIGHTS, terraceLightUniforms, type TerraceLightUniforms } from '../src/features/office/render/terraceLight.ts';

// GLSL과 같은 정밀도로 칸을 찾고, 쓰인 순서대로 목록을 읽는다.
function candidates(u: TerraceLightUniforms, x: number, z: number): number[] {
  const { x: left, y: top, z: sx, w: sz } = u.tlLightGrid.value;
  const f = Math.fround;
  const col = Math.floor(f(f(f(x) - f(left)) * f(sx)));
  const row = Math.floor(f(f(f(z) - f(top)) * f(sz)));
  const total = u.tlLightCount.value;
  if (!total || col < 0 || col >= 12 || row < 0 || row >= 6) return [];
  const bins = u.tlLightBins.value, offset = (12 * row + col) * 4;
  const last = bins[offset + 3];
  if (last < 0) return Array.from({ length: total }, (_, i) => i);
  return Array.from({ length: last >> 24 }, (_, j) =>
    (bins[offset + (j >> 2)] >> ((j & 3) * 6)) & 63);
}

test('모든 가로등과 가게의 직접광 및 물 위 반사광을 남기고, 영향권 밖의 등만 생략한다', () => {
  const u = terraceLightUniforms();
  const bins = u.tlLightBins.value;
  assert.equal(bins.byteLength, 1152);
  assert.ok(TERRACE_LIGHT_GLSL.includes('tlLightBins[72]'));
  assert.ok(TERRACE_LIGHTS < 64);
  u.tlLightCount.value = TERRACE_LIGHTS;
  for (let i = 0; i < TERRACE_LIGHTS; i++) {
    u.tlLightPos.value[i].set((i % 10) * 9.2 - 51.4, 1.4, Math.floor(i / 10) * 13.8 - 9.7, 4.3 + i % 4);
    u.tlLightCol.value[i].w = i % 3 - 1;
  }
  for (const wet of [0, 1]) {
    u.tlMisc.value.y = wet;
    indexTerraceLights(u, true);
    assert.equal(u.tlLightBins.value, bins);
    let visited = 0, count = 0;
    for (let i = 0; i < TERRACE_LIGHTS; i++) {
      const { x, z, w } = u.tlLightPos.value[i];
      for (let a = 0; a < 360; a += 5) {
        const dx = w * Math.cos(a * Math.PI / 180);
        const dz = w * Math.sin(a * Math.PI / 180);
        for (const scale of [0, .4, .999999]) {
          const hits = candidates(u, x + scale * dx / (u.tlLightCol.value[i].w > .5 ? .6 : 1), z + dz * scale);
          assert.ok(hits.includes(i));
          assert.ok(hits.every((v, k) => (!k || hits[k-1] < v) && v < TERRACE_LIGHTS));
          visited += hits.length; count++;
        }
        if (wet) assert.ok(candidates(u, x + dx * 1.25, z + dz * 1.25).includes(i));
      }
    }
    assert.ok(visited / count < 10, '분산된 불빛 전체를 돌지 않는다');
  }
});

test('좁은 곳에 불이 몰리거나 설정을 바꿔도 순서와 개수를 지킨다', () => {
  const u = terraceLightUniforms();
  for (const p of u.tlLightPos.value) p.set(0, 1, 0, 5);
  for (const n of [0, 1, 4, 5, 15, 16, 17, TERRACE_LIGHTS, 6, 0]) {
    const all = Array.from({ length: n }, (_, i) => i);
    u.tlLightCount.value = n;
    indexTerraceLights(u, true);
    assert.deepEqual(candidates(u, 0, 0), all);
    if (n > 4) assert.deepEqual(candidates(u, 20, 20), []);
    indexTerraceLights(u, false);
    assert.deepEqual(candidates(u, 20, 20), all);
  }
});
