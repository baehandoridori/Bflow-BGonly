/** 그 자리에서 검수하기 (설계 5.8)의 흐름: 적던 검수는 앱을 껐다 켜도 남고, 어느 그림에서 검수 칸이 열리는지 정한다. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { BAE_MEASURED } from '../src/features/bae-gyeong/make/usual.ts';
import { clearWorld, doneRecord, pin, startApp, until, world } from './helpers/baeMakeRig.ts';

beforeEach(clearWorld);
const none = { rate: '', good: '', bad: '', marks: [] };
const look = (app: any, rec: any, more: object = {}) => app.recordBench(rec, 1400, 'blob:x', { mine: true, usual: BAE_MEASURED, rows: [rec], away: false, ...more });

test('적던 검수는 껐다 켜도 남는다. 검수 칸은 닫혀 있고, 이어서 적을 수 있다고 알린다', async () => {
  const rec = doneRecord(); const one = await startApp(); await one.readBaeDraft(); one.useBaeReviews.getState().open(rec.id, none); one.useBaeReviews.getState().put(rec.id, { bad: '문이 커요', marks: [pin('여기')] });
  await until(() => world.draft?.data?.reviews?.[rec.id]?.bad === '문이 커요', '초안 저장'); assert.equal(look(one, rec).stage, 'reviewing');
  world.drawn = false; const two = await startApp(); await two.readBaeDraft(); const v = look(two, rec);
  assert.deepEqual([v.stage, v.review.saved, v.review.draft.bad, v.review.draft.marks[0].say], ['record', null, '문이 커요', '여기']);
});
test('초안을 다 읽기 전에 적은 것이 앞의 초안을 덮지 않는다', async () => {
  const rec = doneRecord(); const one = await startApp(); await one.readBaeDraft(); one.useBaeReviews.getState().put('b', { good: '앞에 적은 말' }); await until(() => world.draft?.data?.reviews?.b, '초안 저장');
  world.drawn = false; const two = await startApp(); two.useBaeReviews.getState().put(rec.id, { good: '먼저 적은 말' }); await until(() => world.draft?.data?.reviews?.[rec.id], '다시 저장'); assert.equal(world.draft.data.reviews.b.good, '앞에 적은 말');
});
test('검수는 다 그린 내 그림에서만. 바로 고칠 수 없는 4K 그림에도 표시를 찍을 수 있다', async () => {
  const app = await startApp(); const src = doneRecord(); const up = doneRecord('22222222-2222-4222-8222-222222222222', { kind: 'upscale', parentJobId: src.id, selfReview: { rate: '좋음', good: '', bad: '' } }); const rows = [src, up];
  const see = (rec: any, more: object = {}) => { const v = look(app, rec, { rows, ...more }); return [v.stage, v.review && v.review.saved?.rate, v.pic.canMark]; };
  assert.deepEqual(see(up), ['record', '좋음', false]); app.useBaeReviews.getState().open(up.id, none); assert.deepEqual(see(up), ['reviewing', '좋음', true]);
  assert.deepEqual(see(up, { mine: false }), ['record', null, false], '남의 그림'); assert.deepEqual(look(app, { ...up, status: 'failed' }, { rows }).review, null, '그리지 못한 것');
});
test('열어만 보고 닫지 않은 검수는 적던 것이라고 하지 않는다', async () => {
  const app = await startApp(); const rec = doneRecord(undefined, { selfReview: { rate: '좋음', good: '빛', bad: '' } }); const R = app.useBaeReviews.getState(); R.open(rec.id, { ...none, rate: '좋음', good: '빛' });
  assert.ok(look(app, rec).review.draft); R.close(rec.id); assert.equal(look(app, rec).review.draft, null); R.put(rec.id, { good: '빛과 색' }); assert.equal(look(app, rec).review.draft.good, '빛과 색');
});
