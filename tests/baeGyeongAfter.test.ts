import test from 'node:test';
import assert from 'node:assert/strict';
import { afterFailText, afterSteps, baePngName, runAfter, type BaeAfterAt, type BaeAfterStep } from '../src/features/bae-gyeong/state/afterSteps.ts';

import { baeTitleOf } from '../src/features/bae-gyeong/state/drawRecord.ts';

// 끝나면 이어서 (설계 5.2): 노이즈 제거 → 4K → 저장
type Now = Pick<BaeAfterAt, 'done' | 'doing' | 'failed'>;

test('차례는 노이즈, 4K, 저장. 표시한 곳만이면 노이즈를 따로 하지 않는다', () => {
  const all = { noise: true, upscale: true, save: true };
  assert.deepEqual(afterSteps(all, null), ['noise', 'upscale', 'save']); assert.deepEqual(afterSteps(all, 'all'), ['noise', 'upscale', 'save']);
  assert.deepEqual(afterSteps(all, 'marks'), ['upscale', 'save']); assert.deepEqual(afterSteps({ noise: false, upscale: false, save: true }, null), ['save']);
});

test('한 가지씩 차례로 하고, 하는 일과 한 일을 그때그때 알린다', async () => {
  const seen: Now[] = []; let busy = 0;
  const one = async () => { busy++; assert.equal(busy, 1, '겹쳐 하지 않는다'); await null; busy--; };
  await runAfter(['noise', 'save'], { noise: one, upscale: one, save: one }, (a) => seen.push(a));
  assert.deepEqual(seen.map((a) => [a.done.join('+'), a.doing]), [['', 'noise'], ['noise', 'save'], ['noise+save', null]]);
});

test('하나가 실패하면 멈추고 어디까지 했는지 남는다', async () => {
  const seen: BaeAfterStep[] = []; let last: Now | null = null;
  await runAfter(['noise', 'upscale', 'save'], { noise: async () => { seen.push('noise'); }, upscale: async () => { throw new Error('메모리가 모자라요.'); }, save: async () => { seen.push('save'); } }, (a) => { last = a; });
  assert.deepEqual(seen, ['noise']); assert.deepEqual(last, { done: ['noise'], doing: null, failed: { step: 'upscale', message: '메모리가 모자라요.' } });
});

test('실패한 말: 어디에서 멈췄고 어디까지 했나', () => {
  assert.equal(afterFailText({ done: ['noise'], failed: { step: 'upscale', message: '메모리가 모자라요.' } }), '4K에서 멈췄어요: 메모리가 모자라요. 노이즈 제거까지 했어요.');
  assert.equal(afterFailText({ done: [], failed: { step: 'noise', message: '지우기 전 그림이 이 PC 에 없어요' } }), '노이즈 제거에서 멈췄어요: 지우기 전 그림이 이 PC 에 없어요.');
  assert.equal(afterFailText({ done: ['noise', 'upscale'], failed: { step: 'save', message: '저장할 폴더를 찾지 못했어요. 폴더를 다시 골라 주세요.' } }), '저장에서 멈췄어요: 저장할 폴더를 찾지 못했어요. 폴더를 다시 골라 주세요. 4K까지 했어요.');
  assert.equal(afterFailText({ done: ['noise'], failed: null }), '');
});

test('제목은 설명에서: 지문은 빼고 40자까지, 설명이 없으면 새 배경', () => {
  assert.equal(baeTitleOf('학교  옥상 {난간은 낮게} 낮'), '학교 옥상 낮'); assert.equal(baeTitleOf(' {난간은 낮게} '), '새 배경'); assert.equal(baeTitleOf('가'.repeat(41)), '가'.repeat(40) + '…');
});

test('저장하는 파일 이름: 제목에서 쓸 수 없는 글자를 빼고, 비면 작업 번호로', () => {
  assert.equal(baePngName('옥상: 낮/밤?', 'abcdef1234'), 'BAE경_옥상 낮밤.png'); assert.equal(baePngName(' ', 'abcdef1234'), 'BAE경_abcdef12.png');
  assert.equal(baePngName('옥상', 'abcdef1234', '_4K'), 'BAE경_옥상_4K.png');
});
