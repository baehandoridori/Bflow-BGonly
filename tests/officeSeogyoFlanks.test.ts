import test from 'node:test';
import assert from 'node:assert/strict';
import { paintSeogyoFlank } from '../src/features/office/render/terraceFlanks.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

type Building = Parameters<typeof paintSeogyoFlank>[1] & { width: number; depth: number };
const corner = { front: 'corner', seed: 6, floors: 3, width: 82, depth: 32, wall: '#a9a6a0' };
const hair = { front: 'calliope', seed: 5, floors: 6, width: 180, depth: 67, wall: '#5a6070' };
const tower = { seed: 34, floors: 19, width: 205, depth: 75, wall: '#b0b2ba' };
const lots: Building[] = [
  corner, hair, tower,
  { front: 'academy', seed: 4, floors: 5, width: 84, depth: 64, wall: '#cdb48e' },
  { front: 'brickWing', seed: 39, floors: 5, width: 82, depth: 55, wall: '#a56052' },
  { seed: 11, floors: 4, width: 110, depth: 140, wall: '#b06a52' },
  { seed: 14, floors: 4, width: 110, depth: 140, wall: '#d4c6b2' },
];

function mix(a: string, b: string, t: number) {
  const component = (at: number) => Math.round(parseInt(a.slice(at, at + 2), 16) * (1 - t)
    + parseInt(b.slice(at, at + 2), 16) * t).toString(16).padStart(2, '0');
  return '#' + component(1) + component(3) + component(5);
}

// 브라우저 없이 실제 캔버스 크기로 마지막 덧칠까지 합친다. 0은 칠하지 않은 점이다.
function render(lot: Building, face: 1 | -1, rear = false, minute = 1200, weather = 'sun') {
  const width = rear ? lot.width : lot.depth, height = Math.round(lot.floors * 16.4);
  const pixels = new Uint32Array(width * height);
  const ctx = {
    canvas: { width, height }, globalAlpha: .3, fillStyle: '',
    fillRect(x: number, y: number, w: number, h: number) {
      assert.equal(this.globalAlpha, 1);
      assert.match(this.fillStyle, /^#[0-9a-f]{6}$/i);
      assert.ok([x, y, w, h].every(Number.isInteger));
      assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= width && y + h <= height);
      const color = 0xff000000 + parseInt(this.fillStyle.slice(1), 16);
      for (let row = y; row < y + h; row++) pixels.fill(color, row * width + x, row * width + x + w);
    },
  };
  paintSeogyoFlank(ctx as unknown as CanvasRenderingContext2D, lot, districtLight(minute, weather, 11), rear, mix, face);
  assert.equal(pixels.includes(0), false);
  return pixels;
}

test('서교동 측면은 두 방향을 구분하고 후면은 방향과 무관하게 도트와 불빛을 재현한다', () => {
  for (const lot of lots) {
    const east = render(lot, 1);
    assert.deepEqual(render(lot, 1), east);
    assert.notDeepEqual(render(lot, -1), east);
    assert.deepEqual(render(lot, 1, true), render(lot, -1, true));
    assert.notDeepEqual(render(lot, 1, false, 720), east);
    assert.notDeepEqual(render(lot, 1, false, 1200, 'rain'), east);
  }
});

test('편의점의 자주색 띠와 연두 막대는 오른쪽 모서리까지 이어지고 밤에도 창이 켜져 있다', () => {
  const night = render(corner, 1, false, 210);
  const at = (x: number, y: number) => night[y * corner.depth + x];
  assert.equal(at(1, 31), at(31, 31));
  assert.notEqual(at(31, 31), at(31, 28));
  assert.equal(at(31, 28), at(0, 28));
  assert.equal(at(27, 40), render(corner, 1)[40 * corner.depth + 27]);
  assert.ok(((at(27, 40) >>> 16) & 255) > 160);
});

test('야간 계단실과 사무실은 자정 이후 점등 수가 줄어들고 편의점 외의 창은 모두 켜지지 않는다', () => {
  const count = (minute: number) => render(tower, -1, true, minute)
    .filter(pixel => ((pixel >>> 16) & 255) > 135).length;
  assert.ok(count(1200) > count(210));
  assert.ok(count(1200) < tower.width * 16.4 * tower.floors * .5);
});
