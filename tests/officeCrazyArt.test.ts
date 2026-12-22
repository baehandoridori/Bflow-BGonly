// '미친놈들 아케이드'의 도트 그림: 두 각도의 블록, 아이템, 풍선, 명훈카와(그림 파일은 GitHub 에 올리지 않는다).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { CRAZY_ANGLES, CRAZY_SEAT_COLORS, CRAZY_TEAM_COLORS, crazyArt, crazyBalloon, crazyBlocks, crazyInkOn, crazyMapArt, crazyMapPhoto, crazyRoomArt } from '../src/features/office/crazy/render/crazyArt.ts';
import { crazyCast, crazyDoll, readCrazyCast, withEyepatch } from '../src/features/office/crazy/render/crazyCast.ts';
import { beltSides, crazyFloor } from '../src/features/office/crazy/render/crazyFloorArt.ts';
import { CRAZY_MAPS } from '../src/features/office/crazy/rules/maps.ts';
import { BLOCK, CRAZY_W, FLOOR, ITEM, cellOf } from '../src/features/office/crazy/rules/types.ts';
import type { CrazyMapId } from '../src/features/office/crazy/rules/types.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import { officeBytesToBase64 } from '../src/shared/officeArt.ts';

const filled = (px: OfficePixels) => { let n = 0; for (let i = 3; i < px.data.length; i += 4) if (px.data[i]) n++; return n; };
const differ = (a: OfficePixels, b: OfficePixels) => { let n = 0; for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== b.data[i] || a.data[i + 3] !== b.data[i + 3]) n++; return n; };

const MAPS = Object.keys(CRAZY_MAPS) as CrazyMapId[];

test('블록의 높이는 칸 높이에 앞면을 더한 것이다 — A 는 10 · 12 · 13, B 는 19 · 19 · 24', () => {
  const heights = (angle: 'a' | 'b') => MAPS.map((map) => { const { box, push, hard, post } = crazyBlocks(map, angle); return [box, push, hard, post].map((px) => `${px.w}:${px.h - CRAZY_ANGLES[angle].cellH}`).join(' '); });
  assert.deepEqual(new Set(heights('a')), new Set(['32:10 32:12 32:13 32:13']));
  assert.deepEqual(new Set(heights('b')), new Set(['32:19 32:19 32:24 32:24']));
  assert.equal(CRAZY_ANGLES.a.cellH, 32);
  assert.equal(CRAZY_ANGLES.b.cellH, 25);
});

test('부서지는 것 · 막힌 것은 칸을 꽉 채운다 — 지나갈 수 있어 보이면 안 된다', () => {
  for (const map of MAPS) for (const angle of ['a', 'b'] as const) {
    const { box, hard, post } = crazyBlocks(map, angle), { cellH } = CRAZY_ANGLES[angle];
    for (const px of [box, hard, post]) {
      let holes = 0;
      for (let y = px.h - cellH; y < px.h; y++) for (let x = 0; x < 32; x++) if (!px.data[(y * px.w + x) * 4 + 3]) holes++;
      assert.ok(holes <= 24, `${map} ${angle}: 빈 점 ${holes}`);
    }
  }
});

test('맵마다 부서지는 것 · 밀리는 것 · 막힌 것이 한눈에 서로 다르다', () => {
  for (const map of MAPS) for (const angle of ['a', 'b'] as const) {
    const { box, push, hard, post } = crazyBlocks(map, angle), { cellH } = CRAZY_ANGLES[angle], tops = [box, push, hard, post];
    for (const [i, a] of tops.entries()) for (const b of tops.slice(i + 1)) {
      let n = 0;
      for (let at = 0; at < 32 * cellH * 4; at += 4) if (Math.abs(a.data[at] - b.data[at]) + Math.abs(a.data[at + 1] - b.data[at + 1]) + Math.abs(a.data[at + 2] - b.data[at + 2]) > 60) n++;
      assert.ok(n > 32 * cellH * 0.45, `${map} ${angle}: ${n}`);
    }
  }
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
  assert.deepEqual([art.beaker, art.potato, art.poopItem, art.slipper, art.mh, art.pirate].length, Object.keys(ITEM).length - 1);
  assert.equal(Object.keys(art).filter((key) => key.startsWith('balloon')).length, 8);
  assert.deepEqual([art.spray?.w, art.mask?.w], [24, 24]); // 비상용(응가 2개는 응가 그림을 쓴다)
  for (const map of MAPS) for (const [key, px] of Object.entries(crazyBlocks(map, 'b'))) assert.ok(filled(px) > 900, `${map} ${key}`);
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

test('이름표의 글자는 자리 색에서도 팀 색에서도 잘 읽힌다', () => {
  const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const hex of [...CRAZY_SEAT_COLORS, ...CRAZY_TEAM_COLORS]) {
    const [a, b] = [light(hex), light(crazyInkOn(hex))].sort((x, y) => y - x);
    assert.ok((a + 0.05) / (b + 0.05) >= 3.2, `${hex}: ${((a + 0.05) / (b + 0.05)).toFixed(2)}`);
  }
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

test('맵의 작은 그림(방에서 고를 때): 빈 칸은 바닥이고, 블록 넷과 바닥 장치는 서로 다르게 보인다', () => {
  for (const map of MAPS) {
    const { w, h, blocks, second, floor } = CRAZY_MAPS[map], picture = crazyMapArt(map), size = picture.w / w;
    assert.equal(picture.h, size * h);
    const looks = new Map<string, Set<string>>();
    blocks.forEach((kind, cell) => {
      const dots = [];
      if (cell % CRAZY_W >= w || cell >= h * CRAZY_W) return; // 맵 바깥은 그리지 않는다
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) dots.push([...picture.data.slice(((Math.floor(cell / CRAZY_W) * size + y) * picture.w + (cell % CRAZY_W) * size + x) * 4).slice(0, 4)].join());
      const name = kind === BLOCK.none ? `floor ${floor[cell]}` : second[cell] ? 'second' : String(kind);
      looks.set(name, (looks.get(name) ?? new Set()).add(dots.join(' ')));
    });
    // 같은 것은 어디에 있어도 같은 그림이다(바닥만 두 색으로 번갈아 깐다).
    for (const [name, seen] of looks) assert.equal(seen.size, name === `floor ${FLOOR.none}` ? 2 : 1, `${map} ${name}`);
    assert.equal(new Set([...looks.values()].flatMap((seen) => [...seen])).size, looks.size + 1);
  }
});

test('맵의 큰 그림(방의 미리보기): 실제 판과 같은 바닥에 블록이 제자리에 서 있다', () => {
  for (const map of MAPS) {
    const { w, h, blocks, floor: ground } = CRAZY_MAPS[map], photo = crazyMapPhoto(map), { floor } = crazyRoomArt(map), rise = photo.h - h * 32;
    assert.equal(photo.w, w * 32);
    assert.ok(rise >= 13 && rise <= 20, String(rise)); // 맨 윗줄 블록의 윗면이 잘리지 않을 만큼
    for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
      const at = (x * 32 + 16), same = [4, 12, 28].every((dy) => { const i = ((rise + z * 32 + dy) * photo.w + at) * 4, j = ((z * 32 + dy) * floor.w + at) * 4; return photo.data[i] === floor.data[j] && photo.data[i + 2] === floor.data[j + 2]; });
      if (blocks[cellOf(x, z)] !== BLOCK.none || ground[cellOf(x, z)] !== FLOOR.none) assert.equal(same, false, `${map} ${x},${z}`);
      else if (z === h - 1 || (blocks[cellOf(x, z + 1)] === BLOCK.none && ground[cellOf(x, z + 1)] !== FLOOR.bush)) assert.equal(same, true, `${map} ${x},${z}`);
    }
  }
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
