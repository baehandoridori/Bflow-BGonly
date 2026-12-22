// '미친놈들 아케이드'의 도트 그림: 두 각도의 블록, 아이템, 풍선, 명훈카와(그림 파일은 GitHub 에 올리지 않는다).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { CRAZY_ANGLES, crazyArt, crazyMapArt, crazyRoomArt } from '../src/features/office/crazy/render/crazyArt.ts';
import { crazyCast, crazyDoll, readCrazyCast, withEyepatch } from '../src/features/office/crazy/render/crazyCast.ts';
import { CRAZY_MAPS } from '../src/features/office/crazy/rules/maps.ts';
import { BLOCK, CRAZY_H, CRAZY_W, ITEM } from '../src/features/office/crazy/rules/types.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import { officeBytesToBase64 } from '../src/shared/officeArt.ts';

const filled = (px: OfficePixels) => { let n = 0; for (let i = 3; i < px.data.length; i += 4) if (px.data[i]) n++; return n; };
const differ = (a: OfficePixels, b: OfficePixels) => { let n = 0; for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== b.data[i] || a.data[i + 3] !== b.data[i + 3]) n++; return n; };

test('블록의 높이는 칸 높이에 앞면을 더한 것이다 — A 는 10 · 12 · 13, B 는 19 · 19 · 24', () => {
  const heights = (angle: 'a' | 'b') => { const art = crazyArt(angle); return [art.box, art.drawer, art.cabinet].map((px) => [px.w, px.h - CRAZY_ANGLES[angle].cellH]); };
  assert.deepEqual(heights('a'), [[32, 10], [32, 12], [32, 13]]);
  assert.deepEqual(heights('b'), [[32, 19], [32, 19], [32, 24]]);
  assert.equal(CRAZY_ANGLES.a.cellH, 32);
  assert.equal(CRAZY_ANGLES.b.cellH, 25);
});

test('상자 · 캐비닛 · 화분은 칸을 꽉 채운다 — 지나갈 수 있어 보이면 안 된다', () => {
  for (const angle of ['a', 'b'] as const) {
    const art = crazyArt(angle), { cellH } = CRAZY_ANGLES[angle];
    for (const px of [art.box, art.cabinet, art.planter]) {
      let holes = 0;
      for (let y = px.h - cellH; y < px.h; y++) for (let x = 0; x < 32; x++) if (!px.data[(y * px.w + x) * 4 + 3]) holes++;
      assert.ok(holes <= 24, `${angle}: 빈 점 ${holes}`);
    }
  }
});

test('그림이 하나도 비어 있지 않고, 아이템마다 그림이 있다', () => {
  const art = crazyArt('a');
  for (const [key, px] of Object.entries(art)) assert.ok(filled(px) > 60, key);
  assert.deepEqual([art.beaker, art.potato, art.poopItem, art.slipper, art.mh, art.pirate].length, Object.keys(ITEM).length - 1);
  assert.equal(Object.keys(art).filter((key) => key.startsWith('balloon')).length, 8);
  assert.deepEqual([art.spray?.w, art.mask?.w], [24, 24]); // 비상용(응가 2개는 응가 그림을 쓴다)
});

test('맵마다 바닥 · 벽 · 창문이 있고 서로 다르다', () => {
  const rooms = (['office', 'store', 'terrace'] as const).map(crazyRoomArt);
  for (const room of rooms) {
    assert.deepEqual([room.floor.w, room.floor.h], [CRAZY_W * 32, CRAZY_H * 32]);
    assert.deepEqual([room.window.w, room.window.h], [room.windowOpen.w, room.windowOpen.h]);
    assert.ok(differ(room.window, room.windowOpen) > 100);
  }
  assert.ok(differ(rooms[0].floor, rooms[1].floor) > 10_000);
  assert.ok(differ(rooms[1].floor, rooms[2].floor) > 10_000);
});

test('맵의 작은 그림(방에서 고를 때): 빈 칸은 바닥이고, 상자 · 서랍장 · 캐비닛 · 화분은 서로 다르게 보인다', () => {
  for (const map of ['office', 'store', 'terrace'] as const) {
    const picture = crazyMapArt(map), size = picture.w / CRAZY_W, { blocks, plants } = CRAZY_MAPS[map];
    assert.equal(picture.h, size * CRAZY_H);
    const looks = new Map<string, Set<string>>();
    blocks.forEach((kind, cell) => {
      const dots = [];
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) dots.push([...picture.data.slice(((Math.floor(cell / CRAZY_W) * size + y) * picture.w + (cell % CRAZY_W) * size + x) * 4).slice(0, 4)].join());
      const name = plants[cell] ? 'plant' : String(kind);
      looks.set(name, (looks.get(name) ?? new Set()).add(dots.join(' ')));
    });
    // 같은 것은 어디에 있어도 같은 그림이다(바닥만 두 색으로 번갈아 깐다).
    for (const [name, seen] of looks) assert.equal(seen.size, name === String(BLOCK.none) ? 2 : 1, `${map} ${name}`);
    assert.equal(new Set([...looks.values()].flatMap((seen) => [...seen])).size, looks.size + 1);
  }
});

test('그림 파일이 없으면(시험 · 다른 PC) 분홍 인형이 대신한다', () => {
  assert.deepEqual(crazyCast, { mh: null, me: null });
  const doll = crazyDoll(), art = crazyArt('a');
  assert.deepEqual([doll.w, doll.h], [32, 48]);
  assert.equal(differ(art.mh, doll), 0);
  assert.ok(filled(doll) > 400);
});

test('해적은 같은 그림에 안대만 더한다', () => {
  const doll = crazyDoll(), before = doll.data.slice(), pirate = withEyepatch(doll);
  assert.deepEqual(doll.data, before); // 받은 그림은 고치지 않는다
  const changed = differ(doll, pirate);
  assert.ok(changed > 20 && changed < 80, String(changed));
  assert.equal(differ(crazyArt('b').pirate, pirate), 0);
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
