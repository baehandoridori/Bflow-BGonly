import test from 'node:test';
import assert from 'node:assert/strict';
import { PHRASE_MS, letterTilt, wordsOutMs } from '../src/features/bae-gyeong/make/makingStageLogic.ts';

test('오려 붙인 글자: HTML 과 같은 간격 · 기울기 · 빠지는 시간', () => {
  assert.equal(PHRASE_MS, 4300);
  for (let i = 0; i < 30; i++) {
    assert.equal(letterTilt(i), (((i * 37) % 11) - 5) * 2);
    assert.ok(Math.abs(letterTilt(i)) <= 10);
  }
  assert.equal(wordsOutMs('조금만 더요'), 240 + 6 * 14);
});
