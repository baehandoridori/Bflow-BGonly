import test from 'node:test';
import assert from 'node:assert/strict';
import { BAE_MEASURED, aboutText, baeUsual, bothCost, middleHalf, secText, wonText } from '../src/features/bae-gyeong/make/usual.ts';
import { clockText, waitNow, waitReads, waitWords, type WaitNow } from '../src/features/bae-gyeong/make/waitWords.ts';
import { stripCells } from '../src/features/bae-gyeong/make/strip.ts';

// 기다리는 화면의 말 · 시계 · 온 그림 띠 (설계 5.2)
const LIKE = { tier: 'm', quality: 'high', model: 'img' };
const done = (o: { sec: number; tier?: string; quality?: string; model?: string; kind?: string; by?: string; orderSec?: number; usdImage?: number; usdOrder?: number; status?: string }) => ({
  kind: o.kind ?? 'new', status: o.status ?? 'done', summary: { tier: o.tier, orderSec: o.orderSec, ...(o.by ? { edit: { by: o.by } } : {}) },
  result: { sec: o.sec, quality: o.quality, model: o.model, usdImage: o.usdImage, usdOrder: o.usdOrder },
}) as any;

test('가운데 절반, 셋이 모이기 전에는 재 본 값', () => {
  assert.equal(middleHalf([10, 20]), null); assert.deepEqual(middleHalf([30, 10, 20]), [10, 30]); assert.deepEqual(middleHalf([5, 1, 4, 2, 3]), [2, 4]);
  assert.deepEqual(baeUsual([], LIKE, 1400), BAE_MEASURED);
  const u = baeUsual([30, 32, 40].map((sec) => done({ sec, ...LIKE })), LIKE, 1400); assert.deepEqual([u.draw.sec, u.mend], [[30, 40], BAE_MEASURED.mend]);
  assert.deepEqual(u.draw.won, BAE_MEASURED.draw.won, '돈이 적혀 있지 않은 기록이면 재 본 값');
  assert.deepEqual([wonText([100, 135]), wonText([40, 40]), secText([12, 22]), secText([20, 20])], ['약 100~135원', '약 40원', '12~22초', '20초']);
});

test('같은 크기 · 품질 · 모델의 끝난 기록만, 종류마다 따로', () => {
  const three = (o: object) => [30, 32, 40].map((sec) => done({ sec, ...LIKE, ...o }));
  assert.deepEqual(baeUsual([...three({ tier: 'l' }), ...three({ quality: 'low' }), ...three({ model: 'other' }), ...three({ status: 'failed' })], LIKE, 1400), BAE_MEASURED);
  // 그림을 보고 고친 것은 고치는 시간으로, 주문서부터 고친 것은 그리는 시간으로
  const u = baeUsual([...three({ kind: 'edit', by: 'picture' }), ...[50, 52, 60].map((sec) => done({ sec, ...LIKE, kind: 'edit', by: 'order' })), ...three({ kind: 'angle' })], LIKE, 1400);
  assert.deepEqual([u.mend.sec, u.draw.sec, u.angle.sec], [[30, 40], [50, 60], [30, 40]]);
  // 돈은 5원 단위로 말하고, 주문서의 시간과 돈도 기록에서
  const paid = baeUsual([0.07, 0.08, 0.09].map((usdImage, i) => done({ sec: 30, ...LIKE, usdImage, usdOrder: 0.03, orderSec: 14 + i })), LIKE, 1400);
  assert.deepEqual([wonText(paid.draw.won), wonText(paid.order.won), paid.order.sec], ['약 100~125원', '약 40원', [14, 16]]);
  // 그림을 보고 고칠 때는 PD 가 말을 옮기는 값까지 한 번에 든다
  const mended = baeUsual([0.06, 0.062, 0.064].map((usdImage) => done({ sec: 26, ...LIKE, kind: 'edit', by: 'picture', usdImage, usdOrder: 0.005 })), LIKE, 1400); assert.equal(wonText(mended.mend.won), '약 90~95원');
});

test('주문서를 고치고 이어서 그리면 둘을 더한 값을 말한다', () => {
  const c = bothCost(BAE_MEASURED.order, BAE_MEASURED.draw);
  assert.deepEqual(c, { sec: [41, 64], won: [140, 175] }); assert.equal(`${wonText(c.won)} · ${aboutText(c.sec)}`, '약 140~175원 · 1분쯤');
  assert.deepEqual([aboutText([29, 42]), aboutText([80, 110]), aboutText([50, 56])], ['35초쯤', '2분쯤', '1분쯤']);
});

const N: WaitNow = { step: 'order', sec: 0, partials: 0, reads: [], orderSec: null, drawSec: null, won: null };
const at = (step: WaitNow['step'], partials: number, reads: string[] = []): WaitNow => ({ ...N, step, partials, reads });
test('말하는 차례', () => {
  assert.deepEqual(waitWords(at('order', 0)), ['PD가 러프를 읽는 중', '주문서 쓰는 중']);
  assert.deepEqual(waitWords(at('order', 0, ['빨간 메모 읽는 중'])), ['PD가 러프를 읽는 중', '빨간 메모 읽는 중', '주문서 쓰는 중']);
  assert.deepEqual(waitWords(at('revise', 0)), ['PD가 고칠 곳 보는 중', '주문서 고치는 중']);
  assert.deepEqual(waitWords(at('draw', 0)), ['러프 따라 구도 잡는 중', '그림체 맞추는 중']);
  for (const s of ['draw', 'angle', 'mend'] as const) assert.deepEqual(waitWords(at(s, 1)), ['중간 그림이 왔어요', '조금만 더요'], s);
  assert.deepEqual(waitWords(at('memo', 0)), ['PD가 메모 읽는 중']); assert.deepEqual(waitWords(at('angle', 0)), ['입체 판 따라 구도 잡는 중', '원래 그림 색 맞추는 중', '새로 보이는 곳 칠하는 중']);
  assert.deepEqual(waitWords(at('mend', 0)), ['그 자리만 다시 그리는 중']); assert.deepEqual(waitWords(at('inset', 2)), ['이어 붙이는 중']); assert.deepEqual(waitWords(at('done', 0)), ['완성!']);
  assert.deepEqual(waitWords(at('inset', 2, ['기울기만큼 돌리는 중'])), ['기울기만큼 돌리는 중'], '이 PC 에서 마무리하는 일이 따로 있으면 그 말');
});

test('PD가 읽는 것은 재료에 있는 것만', () => {
  const j = (inputs: object | null) => ({ inputs }) as any; const rough = { noteCount: 0 };
  assert.deepEqual(waitReads(j(null), true), []); assert.deepEqual(waitReads(j({ rough, place: null, refs: [] }), false), []);
  assert.deepEqual(waitReads(j({ rough: { noteCount: 2 }, place: null, refs: [{}] }), true), ['빨간 메모 읽는 중', '참고 그림 보는 중', '비슷한 팀 배경 찾는 중']);
  assert.deepEqual(waitReads(j({ rough, place: { mode: 'base' }, refs: [] }), true), ['기준 배경 보는 중'], '기준 배경이 있으면 팀 배경은 찾지 않는다');
  assert.deepEqual(waitReads(j({ rough, place: { mode: 'sheet' }, refs: [] }), true), ['부품 시트 보는 중']);
});

test('지금 어느 걸음인지', () => {
  const j = (o: object) => ({ phase: 'drawing', partials: [], orderSec: 20, inputs: null, finishing: null, angle: undefined, result: null, ...o }) as any;
  const step = (o: object) => waitNow(j(o), 7, true, 1400).step;
  assert.deepEqual([step({ phase: 'ordering' }), step({ phase: 'revising' }), step({}), step({ angle: { memo: 'reading' } }), step({ angle: { memo: 'done' } }), step({ angle: { memo: null } })],
    ['order', 'revise', 'draw', 'memo', 'angle', 'angle']);
  // 고쳐 그리기를 막 눌러 PD 에게 보낼 것을 준비하는 동안. 주문서가 온 뒤 그림을 준비하는 동안은 그리는 걸음이다
  const going = { phase: 'ordered', going: true, fix: { src: 'x' } }; assert.deepEqual([step({ ...going, orderSec: null }), step({ ...going, orderSec: 3 })], ['revise', 'draw']);
  assert.deepEqual(waitWords(waitNow(j({ finishing: '기울기만큼 돌리는 중', partials: ['1'] }), 7, true, 1400)), ['기울기만큼 돌리는 중']);
  const end = waitNow(j({ phase: 'done', result: { sec: 35, costUsd: 0.1043 } }), 0, true, 1400);
  assert.deepEqual([end.step, clockText(end, BAE_MEASURED)], ['done', '주문서 20초 · 그림 35초 · 146원']);
});

test('시계에는 퍼센트가 없다', () => {
  const c = (n: Partial<WaitNow>) => clockText({ ...N, ...n }, BAE_MEASURED);
  assert.equal(c({ step: 'order', sec: 9 }), '주문서 9초째 · 보통 12~22초'); assert.equal(c({ step: 'draw', sec: 18 }), '그림 18초째 · 보통 29~42초');
  assert.equal(c({ step: 'revise', sec: 4 }), '주문서 4초째 · 보통 12~22초'); assert.equal(c({ step: 'angle', sec: 7 }), '그림 7초째 · 보통 25~31초');
  assert.equal(c({ step: 'mend', sec: 18 }), '고치는 중 18초째 · 보통 24~30초'); assert.equal(c({ step: 'memo', sec: 5 }), '메모 5초째'); assert.equal(c({ step: 'inset' }), '');
  assert.equal(c({ step: 'done', orderSec: 20, drawSec: 35, won: 146 }), '주문서 20초 · 그림 35초 · 146원'); assert.equal(c({ step: 'done', drawSec: 28, won: 95 }), '그림 28초 · 95원');
});

test('띠: 안 온 칸은 아직, 안 온 채 끝나면 사라진다', () => {
  const s = { first: 'r', firstLabel: '러프' as const, partials: [] as string[], result: null as string | null };
  assert.deepEqual(stripCells(s).map((c) => c.note), [null, '아직', '아직', '완성 전']);
  assert.deepEqual(stripCells({ ...s, result: 'f' }).map((c) => c.id), ['first', 'done']);
  assert.deepEqual(stripCells({ ...s, partials: ['1'], result: 'f' }).map((c) => c.label), ['러프', '중간 1', '완성']);
  assert.equal(stripCells({ ...s, partials: ['1', '2', '3'] })[2].src, '3');   // 셋째가 오면 둘째 칸이 마지막 것
});
