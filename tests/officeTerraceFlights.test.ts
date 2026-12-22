import test from 'node:test';
import assert from 'node:assert/strict';
import { TerraceView, VIEW_W } from '../src/features/office/render/terraceView.ts';
import {
  CLOUD_ROWS_ABOVE, FLOW_PERIOD, HIGH_ROWS, RAIN_REPEAT, RAIN_ROWS_ABOVE, RAIN_SHIFT,
  cloudDensity, middleOpacity, terraceAir, terraceClouds, terraceDiscCover,
} from '../src/features/office/render/terraceClouds.ts';
import { terraceFlock, terraceJet } from '../src/features/office/render/terraceFlights.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

const flow = { air: terraceAir(), phase: 0, wet: 0 };

test('하늘 그림은 매번 같고, 한 점 두 바이트에 세 층 모두 들어간다', () => {
  const map = terraceClouds(VIEW_W, 128);
  assert.equal(map.length, VIEW_W * 128 * 2);
  assert.deepEqual(map, terraceClouds(VIEW_W, 128));
  const layers = [new Set<number>(), new Set<number>(), new Set<number>()];
  for (let i = 0; i < map.length; i += 2) {
    const bits = map[i] | map[i + 1] << 8;
    for (let j = 0; j < layers.length; j++) layers[j].add((bits >> (j * 5)) & (j === 1 ? 31 : 7));
  }
  assert.deepEqual([...layers[0]].sort(), [0,1,4,6,7]);
  assert.equal(layers[1].size, 32);
  assert.deepEqual([...layers[2]].sort(), [0,2,3,4,5,6,7]);
});

test('넓은 화면의 비구름은 맨 위가 비지 않고 옆으로 비껴 다음 띠와 이어진다', () => {
  const map = terraceClouds(VIEW_W, 128);
  const rain = (x: number, row: number) => map[(row * VIEW_W + x % VIEW_W) * 2 + 1] >> 2;
  for (let x = 0; x < VIEW_W; x++) {
    assert.equal(rain(x, 0), rain(x + RAIN_SHIFT, RAIN_REPEAT));
    assert.ok(rain(x, 0) > 0);
  }
  for (const y of [-400, -300, -RAIN_ROWS_ABOVE * 2.5, -120]) {
    assert.ok(terraceDiscCover(map, VIEW_W, 10, y, [0,0,0], 0, 1, flow) > .9);
  }
});

test('원반의 일부만 가려진 상태와 두 겹이 포개진 상태를 구분하고 한 바퀴 이어지는 그림', () => {
  const width = 40;
  const map = new Uint8Array(width * 128 * 2);
  const cover = (x: number, rain = 0) => terraceDiscCover(map, width, x, 20, [0,0,0], 0, rain, flow);
  assert.equal(cover(14), 0);
  for (let i = 0; i < map.length; i += 2) {
    const v = ((i / 2) % width < 20 ? 28 << 5 : 0) | 28 << 10;
    map[i] = v & 255;
    map[i + 1] = v >> 8;
  }
  const half = cover(20);
  assert.ok(half > .3 && half < .5);
  assert.equal(cover(0), cover(width));
  assert.equal(cover(-4), cover(width - 4));
  assert.ok(cover(20, .95) > half && cover(20, .95) <= 1);
});

test('한 시야 안에서 상층의 잔결과 중층의 얇은 띠·높은 구름, 빈 하늘을 함께 볼 수 있다', () => {
  const map = terraceClouds(VIEW_W, 128);
  for (let start = 0; start < VIEW_W; start += 80) {
    let high = 0, thin = 0, tall = 0, clear = 0;
    for (let x = start; x < start + 640; x++) {
      let thickness = 0;
      for (let row = 0; row < 128; row++) {
        const k = (row * VIEW_W + x % VIEW_W) * 2;
        if (row > HIGH_ROWS - 95 && (map[k] & 7)) high++;
        // 투명한 끝자락을 제외한 몸통의 두께와 해가 지나는 높이의 빈 면적을 따로 잰다.
        const d = cloudDensity(map[k] >> 5 | (map[k + 1] & 3) << 3, x, row - CLOUD_ROWS_ABOVE, VIEW_W, flow);
        if (middleOpacity(d) >= .5) thickness++;
        else if (row >= CLOUD_ROWS_ABOVE + 16 && row < CLOUD_ROWS_ABOVE + 48) clear++;
      }
      if (thickness > 0 && thickness <= 12) thin++;
      else if (thickness >= 44) tall++;
    }
    assert.ok(high > 1500 && thin > 50 && tall > 40 && clear > 640 * 32 * .25, JSON.stringify({ start, high, thin, tall, clear }));
  }
});

test('화면에서 구름이 해를 가리는 줄과 테라스의 그늘에 쓰는 줄이 일치한다', () => {
  const map = new Uint8Array(VIEW_W * 128 * 2);
  for (let y = 12; y <= 36; y++) for (let x = 80; x <= 104; x++) {
    const k = ((y + CLOUD_ROWS_ABOVE) * VIEW_W + x) * 2;
    const bits = 28 << 5;
    map[k] = bits & 255; map[k + 1] = bits >> 8;
  }
  assert.ok(terraceDiscCover(map, VIEW_W, 32, 24, [0,60.9,0], 0, 0, flow) > .98);
  assert.equal(terraceDiscCover(map, VIEW_W, 32, 24, [0,0,0], 0, 0, flow), 0);
  assert.equal(terraceDiscCover(map, VIEW_W, 32, 68, [0,60,0], 0, 0, flow), 0);
  const mist = terraceDiscCover(map, VIEW_W, 32, 24, [0,60,0], 0, 0, flow, .45);
  assert.ok(mist > .44 && mist <= .45);
});

test('바람에 실린 같은 영역에서 구름의 일부가 생기고 일부가 흩어진다', () => {
  const map = terraceClouds(VIEW_W, 128);
  const second = { ...flow, phase: 30 / FLOW_PERIOD };
  const humid = { ...second, wet: 1 };
  let appeared = 0, dispersed = 0, retained = 0, extra = 0;
  for (let i = 0; i < map.length; i += 2) {
    const guide = (map[i] | map[i + 1] << 8) >> 5 & 31;
    const x = (i / 2) % VIEW_W, y = Math.floor(i / 2 / VIEW_W) - CLOUD_ROWS_ABOVE;
    const a = middleOpacity(cloudDensity(guide, x, y, VIEW_W, flow)) >= .5;
    const b = middleOpacity(cloudDensity(guide, x, y, VIEW_W, second)) >= .5;
    const c = middleOpacity(cloudDensity(guide, x, y, VIEW_W, humid)) >= .5;
    if (a && !b) dispersed++;
    if (b && !a) appeared++;
    if (a && b) retained++;
    if (c && !b) extra++;
  }
  assert.ok(appeared > 4000 && dispersed > 4000 && retained > 30000 && extra > 8000);
});

test('흐름은 가로 경계와 시간 주기의 끝에서 이어지며 날씨 전환 때 뛰지 않는다', () => {
  for (const x of [0, 47, 853, 2455]) {
    const d = cloudDensity(17, x, -5, VIEW_W, flow);
    assert.ok(Math.abs(d - cloudDensity(17, x + VIEW_W, -5, VIEW_W, flow)) < 1e-6);
    assert.ok(Math.abs(d - cloudDensity(17, x, -5, VIEW_W, { ...flow, phase: 1 })) < 1e-6);
  }
  const view = new TerraceView();
  try {
    const u = view.mesh.material.uniforms;
    const frame = (seconds: number, mode: string, reduce = false) => {
      view.paint(districtLight(790, mode, 11), 790, 11, mode, seconds);
      view.frame(0, .32, .25, 2, seconds, reduce, 688, 417, 2);
      return [u.growth.value.x, u.growth.value.y, u.overcast.value];
    };
    const start = frame(33, 'sun');
    assert.deepEqual(frame(33, 'storm'), start);
    const next = frame(33.016, 'storm');
    assert.ok(next[0] > start[0] && next[1] > 0 && next[1] < .01 && next[2] < .01);
    const still = frame(70, 'storm', true);
    assert.deepEqual(frame(75, 'storm', true), still);
    assert.ok(still[1] > .8 && still[2] > .8);
    assert.ok(frame(76, 'sun')[0] - still[0] < .001);
  } finally { view.dispose(); }
});

test('별의 시간이 10분 경계에서 이어지고 움직임 최소에서는 멈춘다', () => {
  const v = new TerraceView();
  const u = v.mesh.material.uniforms;
  const step = (t: number, reduce = false) => {
    v.frame(0, .32, .25, 2, t, reduce, 688, 417, 2);
    return u.starTime.value;
  };
  try {
    v.paint(districtLight(124, 'sun', 11), 124, 11, 'sun', 599);
    assert.ok(u.stars.value > .9);
    const t = step(599.98), next = step(600.02);
    assert.ok(Math.abs(next - t - .04) < 1e-6);
    assert.equal(step(625, true), next);
    assert.ok(Math.abs(step(625.05) - next - .05) < 1e-6);
    v.paint(districtLight(740, 'sun', 11), 740, 11, 'sun', 626);
    assert.equal(u.stars.value, 0);
  } finally { v.dispose(); }
});

test('높은 항로는 방향을 바꾸기 전에 사라지고, 철새는 봄과 가을에 반대로 난다', () => {
  assert.equal(terraceJet(148.99).alpha, 0);
  assert.equal(terraceJet(149).alpha, 0);
  assert.ok(terraceJet(86).x > terraceJet(85).x && terraceJet(86).y < terraceJet(85).y);
  assert.ok(terraceJet(257).x < terraceJet(256).x);
  assert.deepEqual(terraceFlock(3, 0), { direction: -1, count: 11 });
  assert.deepEqual(terraceFlock(9, 0), { direction: 1, count: 11 });
  assert.equal(terraceFlock(11, 0).count, 4);
  assert.equal(terraceFlock(11, 2).count, 11);
});

test('날씨 전환과 긴 프레임 정지에도 구름이 건너뛰지 않고, 비·눈·움직임 최소에는 비행기를 숨긴다', () => {
  const view = new TerraceView();
  const u = view.mesh.material.uniforms;
  const frame = (t: number, mode: string, reduce = false) => {
    view.paint(districtLight(800, mode, 11), 800, 11, mode, t);
    view.frame(0, .32, .25, 2, t, reduce, 688, 417, 2);
    return view.light.run;
  };
  try {
    const start = frame(85, 'sun');
    assert.equal(u.jet.value.z, 1);
    assert.ok(u.plane.value.z > 0);
    for (const weather of ['rain','snow','storm','fog']) {
      assert.equal(frame(85, weather), start);
      assert.equal(u.jet.value.z, 0);
      assert.equal(u.plane.value.z, 0);
      assert.equal(u.birds.value, 0);
    }
    const next = frame(85.016, 'storm');
    assert.ok(next > start && next < start + .18);
    assert.equal(frame(86, 'sun', true), next);
    assert.equal(u.jet.value.z, 0);
    const resume = frame(3_600, 'sun');
    assert.ok(resume < next + 1.2);
    assert.equal(frame(35, 'sun'), resume);
  } finally { view.dispose(); }
});

test('앞뒤 가까운 시점에서 옥탑이 잘리지 않으며 대각선으로 돌리면 골목 끝을 숨긴다', () => {
  const v = new TerraceView();
  try {
    v.horizonPx = 170;
    const band = (far: number, side: number) => {
      v.capSky(far, 417, side);
      return v.mesh.material.uniforms.skylineBand.value.x;
    };
    assert.ok(band(2, 0) > .98);
    assert.ok(band(2, .7) < .92);
    assert.equal(band(4, 0), band(4, .7));
    for (let i = 1; i < 100; i++) assert.ok(Math.abs(band(2, i / 100) - band(2, (i - 1) / 100)) < .01);
  } finally { v.dispose(); }
});
