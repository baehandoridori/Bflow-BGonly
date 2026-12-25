/** 기록을 보는 모양을 이 PC 에 기억하기 (설계 5.7): 보기 · 모으기 · 정렬 · 크기. 이상한 값이면 처음 값. */
import test from 'node:test';
import assert from 'node:assert/strict';

const kept = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
const { benchPrefs: P } = await import('../src/features/bae-gyeong/state/benchPrefs.ts');
const { pictureSize } = await import('../src/features/bae-gyeong/records/boardMath.ts');

test('처음 보는 모양과 이상한 값', () => {
  assert.deepEqual([P.get('recView'), P.get('recBy').frames, P.get('recBy').list, P.get('recSort'), P.get('recSize')], ['frames', 'kin', 'none', 'new', 158]);
  localStorage.setItem('bae-gyeong.recSize', '"큰"'); assert.equal(P.get('recSize'), 158); localStorage.setItem('bae-gyeong.recSize', '9000'); assert.equal(P.get('recSize'), 158);
  localStorage.setItem('bae-gyeong.recBy', '{"frames":"place","list":"색깔"}'); assert.deepEqual(P.get('recBy'), { frames: 'kin', list: 'none' }); localStorage.setItem('bae-gyeong.recView', '"grid"'); assert.equal(P.get('recView'), 'frames');
});
test('고른 것은 다음에도 그대로', () => {
  P.set('recView', 'tree'); P.set('recBy', { frames: 'when', list: 'place' }); P.set('recSort', 'kin'); P.set('recSize', 280);
  assert.deepEqual([P.get('recView'), P.get('recBy'), P.get('recSort'), P.get('recSize')], ['tree', { frames: 'when', list: 'place' }, 'kin', 280]);
});
test('큰 그림이 필요할 때만 큰 그림을 읽는다', () => { assert.equal(pictureSize(158, 2), 'thumb'); assert.equal(pictureSize(280, 1), 'thumb'); assert.equal(pictureSize(280, 2), 'large'); });
