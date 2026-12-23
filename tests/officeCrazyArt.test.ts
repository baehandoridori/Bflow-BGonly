// '미친놈들 아케이드'의 도트 그림: 두 각도의 블록, 아이템, 풍선, 명훈카와(그림 파일은 GitHub 에 올리지 않는다).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { CRAZY_ITEMS } from '../src/features/office/crazy/crazyItems.ts';
import { CRAZY_ANGLES, CRAZY_SEAT_COLORS, CRAZY_TEAM_COLORS, crazyArt, crazyBalloon, crazyBlockKey, crazyBlocks, crazyRoomArt, crazyShops, twinAt } from '../src/features/office/crazy/render/crazyArt.ts';
import { BUBBLE_FRAMES, BUBBLE_SIZE, bubbleFrame, bubbleVeil } from '../src/features/office/crazy/render/crazyBubble.ts';
import { crazyCast, crazyDoll, readCrazyCast, withEyepatch } from '../src/features/office/crazy/render/crazyCast.ts';
import { beltSides, crazyFloor } from '../src/features/office/crazy/render/crazyFloorArt.ts';
import { CRAZY_MAPS } from '../src/features/office/crazy/rules/maps.ts';
import { BLOCK, ITEM, cellOf } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyMapId } from '../src/features/office/crazy/rules/types.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import { officeBytesToBase64 } from '../src/shared/officeArt.ts';

const filled = (px: OfficePixels) => { let n = 0; for (let i = 3; i < px.data.length; i += 4) if (px.data[i]) n++; return n; };
const differ = (a: OfficePixels, b: OfficePixels) => { let n = 0; for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== b.data[i] || a.data[i + 3] !== b.data[i + 3]) n++; return n; };

const MAPS = Object.keys(CRAZY_MAPS) as CrazyMapId[];

test('블록의 높이는 칸 높이에 앞면을 더한 것이다 — A 는 10 · 12 · 13, B 는 19 · 19 · 24', () => {
  const heights = (angle: 'a' | 'b') => MAPS.map((map) => { const { box, twin, push, hard, post, fence, ruin } = crazyBlocks(map, angle); return [box, twin, push, hard, post, fence, ruin].map((px) => `${px.w}:${px.h - CRAZY_ANGLES[angle].cellH}`).join(' '); });
  assert.deepEqual(new Set(heights('a')), new Set(['32:10 32:10 32:12 32:13 32:13 32:13 32:13']));
  assert.deepEqual(new Set(heights('b')), new Set(['32:19 32:19 32:19 32:24 32:24 32:24 32:24']));
  assert.equal(CRAZY_ANGLES.a.cellH, 32);
  assert.equal(CRAZY_ANGLES.b.cellH, 25);
});

test('부서지는 것 · 막힌 것은 칸을 꽉 채운다 — 지나갈 수 있어 보이면 안 된다', () => {
  for (const map of MAPS) for (const angle of ['a', 'b'] as const) {
    const { box, twin, hard, post, ruin } = crazyBlocks(map, angle), { cellH } = CRAZY_ANGLES[angle];
    for (const px of [box, twin, hard, post, ruin]) {
      let holes = 0;
      for (let y = px.h - cellH; y < px.h; y++) for (let x = 0; x < 32; x++) if (!px.data[(y * px.w + x) * 4 + 3]) holes++;
      assert.ok(holes <= 24, `${map} ${angle}: 빈 점 ${holes}`);
    }
  }
});

test('맵마다 부서지는 것 · 밀리는 것 · 막힌 것이 한눈에 서로 다르다', () => {
  for (const map of MAPS) for (const angle of ['a', 'b'] as const) {
    const { box, twin, push, hard, post } = crazyBlocks(map, angle), { cellH } = CRAZY_ANGLES[angle], tops = [box, twin, push, hard, post];
    // 부서지는 것의 두 모습끼리만 닮아도 된다.
    for (const [i, a] of tops.entries()) for (const b of tops.slice(Math.max(i + 1, 2))) {
      let n = 0;
      for (let at = 0; at < 32 * cellH * 4; at += 4) if (Math.abs(a.data[at] - b.data[at]) + Math.abs(a.data[at + 1] - b.data[at + 1]) + Math.abs(a.data[at + 2] - b.data[at + 2]) > 60) n++;
      assert.ok(n > 32 * cellH * 0.45, `${map} ${angle}: ${n}`);
    }
  }
});

test('부서지는 것 셋에 하나쯤은 다른 모습이고, 어느 칸인지는 늘 같다', () => {
  for (const map of MAPS) {
    const { box, twin } = crazyBlocks(map, 'a'), { w, h, blocks } = CRAZY_MAPS[map];
    if (differ(box, twin) === 0) continue;
    const boxes = Array.from({ length: w * h }, (_, i) => cellOf(i % w, Math.floor(i / w))).filter((cell) => blocks[cell] === BLOCK.box), twins = boxes.filter(twinAt).length;
    assert.ok(twins > boxes.length * 0.2 && twins < boxes.length * 0.5, `${map}: ${twins} / ${boxes.length}`);
  }
  assert.deepEqual(MAPS.filter((map) => differ(crazyBlocks(map, 'a').box, crazyBlocks(map, 'a').twin) > 200), ['drill', 'road', 'beach', 'chicken']);
});

test('철조망은 뒤가 비쳐 보이고, 여러 칸짜리 가게는 제 칸들을 빈틈없이 덮는다', () => {
  for (const angle of ['a', 'b'] as const) {
    const { cellH, hard } = CRAZY_ANGLES[angle], { fence } = crazyBlocks('drill', angle);
    let solid = 0;
    for (let i = fence.data.length - 32 * cellH * 4; i < fence.data.length; i += 4) if (fence.data[i + 3] > 200) solid++;
    assert.ok(solid > 32 * cellH * 0.12 && solid < 32 * cellH * 0.5, `${angle}: ${solid}`);
    const shops = crazyShops('chicken', angle);
    assert.deepEqual(shops.map(({ w, h }) => [w, h]), CRAZY_MAPS.chicken.shops.map(({ w, h }) => [w * 32, h * cellH + hard]));
    for (const shop of shops) assert.equal(filled(shop), shop.w * shop.h);
    assert.ok(differ(shops[0], shops[1]) > 1500);
  }
  assert.deepEqual(MAPS.filter((map) => crazyShops(map, 'a').length > 0), ['chicken']);
});

test('가게의 한 칸만 남으면 무너진 벽으로 그린다', () => {
  const { x, z, w, h } = CRAZY_MAPS.chicken.shops[0];
  assert.equal(crazyBlockKey('chicken', cellOf(x, z), BLOCK.wall), 'ruin');
  assert.equal(crazyBlockKey('chicken', cellOf(x + w - 1, z + h - 1), BLOCK.wall), 'ruin');
  assert.equal(crazyBlockKey('chicken', cellOf(x + w, z), BLOCK.box), 'box');
  assert.equal(crazyBlockKey('chicken', cellOf(1, 1), BLOCK.wall), 'post');
  assert.equal(crazyBlockKey('drill', cellOf(10, 4), BLOCK.fence), 'fence');
});

test('바닥 장치: 벨트는 네 방향으로 여덟 장이 이어 돌고, 덤불은 칸보다 높고, 변기와 보물칸은 바닥에 붙어 있다', () => {
  for (const angle of ['a', 'b'] as const) {
    const { belts, bushes, toilets, treasure } = crazyFloor(angle), { cellH } = CRAZY_ANGLES[angle];
    assert.deepEqual(belts.map((frames) => frames.length), [0, 8, 8, 8, 8]);
    for (const frames of belts.slice(1)) for (const [i, px] of frames.entries()) {
      assert.deepEqual([px.w, px.h], [32, cellH]);
      assert.equal(filled(px), 32 * cellH);
      assert.ok(differ(px, frames[(i + 1) % 8]) > 40, `${angle} ${i}`);
    }
    assert.ok(differ(belts[1][0], belts[2][0]) > 40 && differ(belts[3][0], belts[4][0]) > 40);
    for (const px of [...toilets, treasure]) assert.deepEqual([px.w, px.h], [32, cellH]);
    assert.ok(bushes.length >= 3);
    for (const px of bushes) {
      assert.equal(px.w, 32);
      assert.ok(px.h - cellH >= 10 && px.h - cellH <= 16, String(px.h - cellH));
      // 칸을 거의 다 가려야 그 안에 숨은 것이 안 보인다.
      let holes = 0;
      for (let y = px.h - cellH; y < px.h; y++) for (let x = 0; x < 32; x++) if (!px.data[(y * px.w + x) * 4 + 3]) holes++;
      assert.ok(holes <= 70, `${angle}: ${holes}`);
    }
  }
});

test('벨트의 노란 테두리는 이어지지 않는 쪽에만 있다', () => {
  // 위쪽 줄은 오른쪽으로(위 · 아래가 막힘), 모퉁이는 들어오는 쪽과 나가는 쪽이 열려 있다. 1 위 · 2 아래 · 4 왼쪽 · 8 오른쪽.
  const at = (x: number, z: number) => beltSides('belt', cellOf(x, z));
  assert.equal(at(8, 3), 1 | 2);
  assert.equal(at(15, 3), 1 | 8); // 오른쪽 위 모퉁이: 왼쪽에서 들어와 아래로 나간다
  assert.equal(at(3, 3), 1 | 4);
  assert.equal(at(15, 7), 4 | 8);
});

test('그림이 하나도 비어 있지 않고, 아이템마다 그림이 있다', () => {
  const art = crazyArt();
  for (const [key, px] of Object.entries(art)) assert.ok(filled(px) > 60, key);
  const items = Object.values(ITEM).filter((item) => item !== ITEM.none).map((item) => CRAZY_ITEMS.get(item)!);
  assert.equal(new Set(items.map((item) => art[item.art])).size, items.length);
  assert.ok(items.every(({ name, short, word, about }) => (short ?? name).length <= 5 && word && about.length <= 40));
  assert.equal(Object.keys(art).filter((key) => key.startsWith('balloon')).length, 8);
  assert.deepEqual([art.spray?.w, art.mask?.w], [24, 24]); // 비상용(응가 2개는 응가 그림을 쓴다)
  for (const map of MAPS) for (const [key, px] of Object.entries(crazyBlocks(map, 'b'))) assert.ok(filled(px) > (key === 'fence' ? 300 : 900), `${map} ${key}`);
});

test('비상용 네 가지의 그림이 서로 다르고, 산데비스탄은 양옆이 청록과 자홍으로 어긋나 있다', () => {
  const { spray, mask, poopItem, sande } = crazyArt(), all = [spray, mask, poopItem, sande];
  for (const [i, a] of all.entries()) { assert.deepEqual([a.w, a.h], [24, 24]); for (const b of all.slice(i + 1)) assert.ok(differ(a, b) > 150); }
  const side = (left: boolean) => { let r = 0, b = 0; for (let y = 0; y < 24; y++) { const xs = Array.from({ length: 24 }, (_, x) => x).filter((x) => sande.data[(y * 24 + x) * 4 + 3]), x = left ? xs[0] : xs[xs.length - 1]; if (x === undefined) continue; r += sande.data[(y * 24 + x) * 4]; b += sande.data[(y * 24 + x) * 4 + 1]; } return r - b; };
  assert.ok(side(true) < -1000 && side(false) > 1000, `${side(true)} ${side(false)}`);
});

test('팀전의 풍선은 누구의 것이든 팀 색의 굵은 띠를 두르고, 생김새는 그대로다', () => {
  for (const hex of CRAZY_SEAT_COLORS) for (const [i, band] of CRAZY_TEAM_COLORS.entries()) {
    const plain = crazyBalloon(hex), team = crazyBalloon(hex, band), warm = (d: Uint8ClampedArray | Uint8Array, at: number) => d[at] - d[at + 2];
    let belt = 0;
    for (let at = 0; at < plain.data.length; at += 4) {
      assert.equal(team.data[at + 3], plain.data[at + 3]);
      if (team.data[at + 1] !== plain.data[at + 1] && Math.abs(warm(team.data, at)) > 90 && warm(team.data, at) > 0 === (i === 1)) belt++;
    }
    assert.ok(belt >= 100, `${hex} ${band}: ${belt}점`);
  }
});

test('갇힌 방울: 바닥을 다 덮는 누런 방귀색이고, 얼굴이 있는 가운데는 옅으며, 갈수록 짙어진다', () => {
  const mid = BUBBLE_SIZE >> 1, first = bubbleFrame(0);
  assert.deepEqual([bubbleFrame(BUBBLE_FRAMES).rim.length, first.back.length], [first.rim.length, BUBBLE_SIZE * BUBBLE_SIZE * 4]);
  for (const frame of [0, 9, 23]) {
    const { back, front, rim } = bubbleFrame(frame), veil = { face: 0, edge: 0 };
    for (let y = 0; y < BUBBLE_SIZE; y++) for (let x = 0; x < BUBBLE_SIZE; x++) {
      const i = (y * BUBBLE_SIZE + x) * 4, far = Math.hypot(x - mid, y - mid), [r, g, b, a] = back.slice(i, i + 4);
      if (far > 23) continue;
      assert.ok(a >= 230, `뒤가 비친다 ${x},${y}`);
      // 초록 풀밭 · 하늘색 타일 · 갈색 마루와 갈라지는 누런빛: 빨강과 초록이 비슷하고 파랑이 훨씬 적다.
      assert.ok(Math.abs(r - g) <= 16 && g - b >= 60, `${r},${g},${b}`);
      if (far < 9) veil.face += front[i + 3] / 249; else if (far > 19) veil.edge += front[i + 3] / 544;
    }
    assert.ok(veil.edge > veil.face * 1.4, JSON.stringify(veil));
    // 남은 시간의 줄은 끊기지 않고 한 바퀴를 돈다.
    assert.equal(new Set(rim.map(({ at }) => Math.floor(at * 60))).size, 60);
  }
  assert.ok(bubbleVeil(1) < bubbleVeil(0.5) && bubbleVeil(0.5) < bubbleVeil(0) && bubbleVeil(0) === 1 && bubbleVeil(1) > 0.4);
});

test('맵마다 바닥 · 벽 · 창문이 있고 서로 다르다', () => {
  const rooms = MAPS.map(crazyRoomArt);
  rooms.forEach((room, i) => {
    assert.deepEqual([room.floor.w, room.floor.h], [CRAZY_MAPS[MAPS[i]].w * 32, CRAZY_MAPS[MAPS[i]].h * 32]);
    assert.deepEqual([room.window.w, room.window.h], [room.windowOpen.w, room.windowOpen.h]);
    assert.ok(differ(room.window, room.windowOpen) > 100);
  });
  // 바닥의 색은 맵마다 다르다(가운데 칸들의 평균).
  const tone = (px: OfficePixels) => { const sum = [0, 0, 0]; for (let i = 0; i < 64 * px.w * 4; i += 4) for (let c = 0; c < 3; c++) sum[c] += px.data[i + c]; return sum.map((v) => v / (64 * px.w)); };
  const tones = rooms.map((room) => tone(room.floor));
  for (const [i, a] of tones.entries()) for (const [j, b] of tones.entries()) if (i < j) assert.ok(a.reduce((sum, v, c) => sum + Math.abs(v - b[c]), 0) > 12, `${MAPS[i]} ${MAPS[j]}`);
});

test('그림 파일이 없으면(시험 · 다른 PC) 분홍 인형이 대신한다', () => {
  assert.deepEqual(crazyCast, { mh: null, me: null });
  const doll = crazyDoll(), art = crazyArt();
  assert.deepEqual([doll.w, doll.h], [32, 48]);
  assert.equal(differ(art.mh, doll), 0);
  assert.ok(filled(doll) > 400);
});

test('해적은 같은 그림에 안대만 더한다', () => {
  const doll = crazyDoll(), before = doll.data.slice(), pirate = withEyepatch(doll);
  assert.deepEqual(doll.data, before); // 받은 그림은 고치지 않는다
  const changed = differ(doll, pirate);
  assert.ok(changed > 20 && changed < 80, String(changed));
  assert.equal(differ(crazyArt().pirate, pirate), 0);
});

test('그림 파일을 읽는다 — 크기가 다르거나 깨진 그림은 버린다', () => {
  const whole = officeBytesToBase64(new Uint8Array(32 * 48 * 4).fill(200));
  assert.deepEqual(readCrazyCast(null), { mh: null, me: null });
  assert.deepEqual(readCrazyCast({ mh: 'AAAA', me: { D: whole } }), { mh: null, me: null });
  assert.deepEqual(readCrazyCast({ mh: 7, me: 'x' }), { mh: null, me: null });
  const read = readCrazyCast({ mh: whole, me: { D: whole, U: whole, L: whole, R: whole } });
  assert.deepEqual([read.mh?.w, read.mh?.h, read.mh?.data[0]], [32, 48, 200]);
  assert.deepEqual(Object.keys(read.me ?? {}), ['D', 'U', 'L', 'R']);
});

test('명훈카와 그림은 GitHub 에 올라가지 않는다 — git 이 그 파일을 무시하고, 올라간 파일에 그 그림이 없다', (t) => {
  const root = path.resolve(import.meta.dirname, '..');
  assert.equal(execFileSync('git', ['check-ignore', 'crazy-arcade.local'], { cwd: root, encoding: 'utf8' }).trim(), 'crazy-arcade.local');
  const file = path.join(root, 'crazy-arcade.local');
  if (!fs.existsSync(file)) return t.skip('이 PC 에는 그림 파일이 없다');
  const { mh } = JSON.parse(fs.readFileSync(file, 'utf8')) as { mh: string };
  // 한 색으로 이어진 데가 아닌 조각 셋을 찾는다.
  const pieces = [];
  for (let at = 1200; at < mh.length - 60 && pieces.length < 3; at += 64) { const piece = mh.slice(at, at + 60); if (new Set(piece).size > 7) pieces.push(piece); }
  assert.equal(pieces.length, 3);
  for (const piece of pieces) {
    const found = spawnSync('git', ['grep', '-l', '-F', '-e', piece], { cwd: root, encoding: 'utf8' });
    assert.equal(found.status, 1, found.stdout || found.stderr);
  }
});
