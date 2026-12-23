import assert from 'node:assert/strict';
import test from 'node:test';
import { OFFICE_CLIPS } from '../src/features/office/domain/officeActs.ts';
import { OfficeAnimationStore } from '../src/features/office/domain/officeAnimation.ts';
import { OfficeHeadFinder, officeHeadAnchor, officeHeadGuess } from '../src/features/office/domain/officeHead.ts';
import { createOfficePixels } from '../src/features/office/domain/officePixels.ts';
import type { OfficePixels } from '../src/features/office/domain/officePixels.ts';
import { OFFICE_FACINGS, deriveOfficeWalkFrame, officeDefaultArt } from '../src/features/office/domain/officeSprite.ts';
import { officeWiden } from '../src/features/office/domain/officeWide.ts';

const base = officeDefaultArt();
/** 넓은 그림을 통째로 옮긴 것. */
const moved = (from: OfficePixels, dx: number, dy: number) => {
  const wide = officeWiden(from), out = createOfficePixels(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const tx = x + dx, ty = y + dy, i = (y * 64 + x) * 4;
    if (tx >= 0 && ty >= 0 && tx < 64 && ty < 64) out.data.set(wide.data.subarray(i, i + 4), (ty * 64 + tx) * 4);
  }
  return out;
};
const fill = (to: OfficePixels, x0: number, y0: number, w: number, h: number) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) to.data.set([1, 2, 3, 255], (y * to.w + x) * 4); return to; };

test('머리 상자: 목이 보이는 옆모습에서 목을 찾아 네 방향이 함께 쓴다', () => {
  const heads = officeHeadGuess(base);
  for (const dir of OFFICE_FACINGS) {
    const box = heads[dir]!;
    assert.equal(box.y, 3, dir);
    assert.ok(box.h >= 20 && box.h <= 24, dir + ' ' + box.h);
    assert.deepEqual([box.x, box.w], [5, 22], dir);
  }
  assert.deepEqual(officeHeadAnchor(heads.D!), { x: 16, y: 3 });
});
test('머리 상자: 빈 방향에는 없고, 목이 없는 덩어리는 키의 절반이다', () => {
  const blob = fill(createOfficePixels(32, 48), 8, 10, 16, 30), art = { D: blob, U: blob, L: createOfficePixels(32, 48), R: blob };
  const heads = officeHeadGuess(art);
  assert.equal(heads.L, undefined);
  assert.deepEqual(heads.D, { x: 8, y: 10, w: 16, h: 15 });
});
test('머리 찾기: 통째로 옮긴 그림에서 옮긴 만큼을 찾고, 손이 머리를 조금 가려도 찾는다', () => {
  const finder = new OfficeHeadFinder(base);
  for (const dir of OFFICE_FACINGS) for (const [x, y] of [[0, 0], [5, -3], [-12, 9], [16, -16]]) {
    if (dir === 'L' || dir === 'R' || dir === 'D') assert.deepEqual(finder.find(dir, moved(base[dir], x, y), {}), { dir, x, y }, dir + x + ',' + y);
  }
  const waved = fill(moved(base.D, 3, 0), 16 + 20, 16 + 4, 8, 12);
  assert.deepEqual(finder.find('D', waved, {}), { dir: 'D', x: 3, y: 0 });
  assert.equal(finder.find('D', createOfficePixels(64, 64), {}), null);
  assert.equal(finder.find('D', fill(createOfficePixels(64, 64), 10, 10, 40, 40), {}), null);
});
test('머리 찾기: 다른 방향의 그림이면 그 방향의 머리로 본다(한 바퀴 돌기)', () => {
  const finder = new OfficeHeadFinder(base);
  assert.deepEqual(finder.find('D', officeWiden(base.L), {}), { dir: 'L', x: 0, y: 0 });
  assert.deepEqual(finder.find('D', officeWiden(base.U), {}), { dir: 'U', x: 0, y: 0 });
});
test('머리 찾기: 걷는 그림의 머리는 서 있는 자리 그대로다', () => {
  const finder = new OfficeHeadFinder(base);
  for (const dir of OFFICE_FACINGS) for (const step of [1, 2] as const) assert.deepEqual(finder.find(dir, deriveOfficeWalkFrame(base[dir], dir, step), {}), { dir, x: 0, y: 0 });
});
test('머리 찾기: 예시 동작의 모든 칸에서 찾는다', () => {
  const finder = new OfficeHeadFinder(base);
  for (const [clip, { sample: kind }] of OFFICE_CLIPS.entries()) {
    if (kind === null) continue;
    const store = new OfficeAnimationStore();
    store.sample(clip, base);
    const { length } = store.getState().slots[clip];
    for (const dir of OFFICE_FACINGS) for (let frame = 0; frame < length; frame++) {
      const found = finder.at(store, clip, dir, frame, {});
      assert.notEqual(found.how, 'lost', kind + dir + frame);
      assert.ok(found.at, kind + dir + frame);
    }
  }
});
test('손으로 맞춘 자리가 먼저이고, 못 찾은 키는 앞 키의 자리를 쓰고, 빈 키에는 놓지 않는다', () => {
  const store = new OfficeAnimationStore(), finder = new OfficeHeadFinder(base), clip = 1, blob = fill(createOfficePixels(64, 64), 10, 10, 40, 40);
  store.setPixels(clip, 'D', 2, moved(base.D, 4, -2), base);
  store.setPixels(clip, 'D', 5, blob, base);
  const at = (frame: number) => finder.at(store, clip, 'D', frame, {});
  assert.deepEqual(at(0), { at: { dir: 'D', x: 0, y: 0 }, how: 'still' });
  assert.deepEqual(at(3), { at: { dir: 'D', x: 4, y: -2 }, how: 'found' });
  assert.deepEqual(at(5), { at: { dir: 'D', x: 4, y: -2 }, how: 'lost' });
  store.setHead(clip, 'D', 5, { x: -7, y: 1 }, base);
  assert.deepEqual(at(6), { at: { dir: 'D', x: -7, y: 1 }, how: 'set' });
  store.setHead(clip, 'D', 5, null, base);
  assert.deepEqual(at(6), { at: null, how: 'hidden' });
  store.setHead(clip, 'D', 5, undefined, base);
  assert.equal(at(6).how, 'lost');
});
