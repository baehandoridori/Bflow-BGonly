import test from 'node:test';
import assert from 'node:assert/strict';
import { NearestFilter, ShaderLib } from 'three';
import type { WebGLProgramParametersWithUniforms } from 'three';
import { districtLight } from '../src/features/office/render/terraceSky.js';
import { paintStreetFront, streetSheets } from '../src/features/office/render/terraceSeogyo.ts';
import { TerraceGlazing, paintWindowLight } from '../src/features/office/render/terraceGlazing.ts';

test('석양은 유리에만 비친다. 간판과 블라인드는 빠지고 마지막 창은 다음 줄로 새지 않는다', () => {
  const glass = new TerraceGlazing(8, 6);
  const { mask } = glass;
  const data = mask.image.data;
  assert.ok(data instanceof Uint8Array);
  assert.equal(data.byteLength, 8 * 6);
  assert.equal(mask.magFilter, NearestFilter);
  glass.begin(districtLight(1018, 'sun', 11));
  glass.pane(1, 1, 4, 3);
  glass.pane(3, 1, 2, 1, true);
  glass.pane(7, 2, 6, 2);
  const pixel = (x: number, y: number) => data[(5 - y) * 8 + x];
  assert.ok(0 < pixel(1, 1) && pixel(1, 1) < pixel(1, 2) && pixel(1, 2) < pixel(1, 3));
  assert.equal(pixel(3, 1), 0);
  assert.ok(pixel(3, 2) > 0);
  assert.ok(pixel(7, 2) > 0);
  for (let y = 0; y < 6; y++) assert.equal(pixel(0, y), 0);
  glass.begin(districtLight(1019, 'sun', 11));
  assert.ok(data.every(v => v === 0), '이전 마스크의 흔적이 없다');
  mask.dispose();
});

test('계절에 따라 노을 시간이 바뀌고 구름에 약해지며 한낮과 밤에는 반사 지도를 갱신하지 않는다', () => {
  const glass = new TerraceGlazing(8, 6);
  const shader = { fragmentShader: ShaderLib.basic.fragmentShader, uniforms: {} } as WebGLProgramParametersWithUniforms;
  glass.compile(shader);
  const weight = (minute: number, month: number, sky: string) => {
    glass.begin(districtLight(minute, sky, month));
    return shader.uniforms.tdSky.value.w;
  };
  assert.ok(weight(1018, 11, 'sun') > .7);
  assert.ok(weight(1018, 11, 'cloud') < .3);
  assert.ok(weight(1184, 5, 'sun') > .7);
  const version = glass.mask.version;
  assert.equal(weight(1018, 5, 'sun'), 0);
  assert.equal(weight(720, 11, 'sun'), 0);
  assert.equal(weight(1260, 11, 'sun'), 0);
  assert.equal(version, glass.mask.version);
  glass.mask.dispose();
});

test('칼리오페 반사는 낮과 밤에 같은 마스크를 재사용하고 창틀과 상호, 네온은 비워 둔다', () => {
  const [w, h] = streetSheets.calliope;
  const glass = new TerraceGlazing(w, h, true);
  const shader = { fragmentShader: ShaderLib.basic.fragmentShader, uniforms: {} } as WebGLProgramParametersWithUniforms;
  glass.compile(shader);
  const data = glass.mask.image.data!;
  const at = (x: number, y: number) => data[(h - y - 1) * w + x];
  const ctx = { fillRect() {}, globalAlpha: 1, fillStyle: '' } as unknown as CanvasRenderingContext2D;
  try {
    for (const [minute, weather] of [[790, 'cloud'], [900, 'rain'], [1020, 'sun'], [1310, 'sun']] as const) {
      const tone = districtLight(minute, weather, 11);
      glass.begin(tone);
      paintStreetFront(ctx, 'calliope', {
        tone, glass, lit: () => true, lamp: () => '#fdb889', open: () => true,
        mix: (a, b, t) => t > .5 ? b : a,
      });
      assert.equal(shader.uniforms.tdPane.value, glass.mask);
      assert.equal(glass.mask.image.data, data);
      assert.deepEqual(shader.uniforms.tdWindow.value.toArray(), [1, 1 - tone.n, tone.over, tone.wet ? 1 : 0]);
      assert.ok(at(5, 8) > 0 && at(165, 133) > 0);
      for (const [x, y] of [[0, 8], [5, 2], [14, 8], [22, 84], [158, 75], [180, 141], [276, 158]]) {
        assert.equal(at(x, y), 0, String([minute, x, y]));
      }
    }
  } finally { glass.mask.dispose(); }
});

test('창 아래 빛은 두 줄에만 닿고 통유리 아래층으로는 새지 않는다', () => {
  const rows: number[][] = [];
  const ctx = { globalAlpha: 1, fillRect(x: number, y: number, w: number, h: number) {
    rows.push([x, y, w, h, ctx.globalAlpha]);
  } } as CanvasRenderingContext2D;
  paintWindowLight(ctx, 4, 1, 8, 9, '#ffdd88', 0);
  assert.equal(rows.length, 0);
  paintWindowLight(ctx, 4, 1, 8, 9, '#ffdd88', 1);
  assert.equal(rows[0][1], 10);
  assert.equal(rows[1][1], 11);
  assert.ok(rows[0][4] > rows[1][4]);
  assert.ok(rows.every(([, y, , h]) => y + h <= 12));
  rows.length = 0;
  paintWindowLight(ctx, 4, 1, 8, 9, '#ffdd88', 1, true);
  assert.ok(rows.every(([, y, , h]) => y + h <= 10));
  assert.equal(ctx.globalAlpha, 1);
});
