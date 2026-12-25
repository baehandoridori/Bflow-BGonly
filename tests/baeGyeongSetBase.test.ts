/** BAE경 기준 정하기 (설계 5.7): 예전 그림도 무엇에서 나왔는지 사람이 잇는다. 정한 것이 먼저고, 되돌릴 수 있고, 돌고 도는 잇기는 못 한다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { patchSummary, withBase } from '../src/features/bae-gyeong/state/patchSummary.ts';
import { baeBaseIdOf } from '../src/shared/bae/lineage.ts';
import { closePick, goPick, choosePick, openPick, addPickFiles, pickTabs, usePick } from '../src/features/bae-gyeong/pick/usePick.ts';

const rec = (id: string, o: { parent?: string; summary?: object } = {}): any => ({ id, parentJobId: o.parent ?? null, summary: o.summary ?? {} });
const rig = (o: { summary?: object } = {}): any => {
  let row: any = { id: 'x', status: 'done', summary: o.summary ?? {} };
  const d: any = { sent: [], row: () => row, put: (j: any) => { row = j; }, send: async (_j: any, s: any) => { d.sent.push(s); } }; return d;
};
const none = { bases: [], refs: [] };

test('정한 기준만 바뀌고 나머지 이어짐은 그대로', () => {
  const s: any = Object.freeze({ request: '골목', from: Object.freeze({ bases: ['b'], refs: ['r'] }) });
  assert.deepEqual(withBase(s, 'a'), { request: '골목', from: { bases: ['b'], refs: ['r'], set: 'a' } }); assert.deepEqual(withBase(s, null).from, { bases: ['b'], refs: ['r'], set: null }); assert.deepEqual(withBase({}, 'a').from, { ...none, set: 'a' });
});
test('정한 기준이 먼저고, 잇지 않기로 하면 부모가 있어도 잇지 않는다', () => {
  assert.equal(baeBaseIdOf(rec('x', { parent: 'p', summary: withBase({}, 'a') })), 'a'); assert.equal(baeBaseIdOf(rec('x', { parent: 'p', summary: withBase({}, null) })), null);
});
test('되돌리면 정하기 전의 값이 다시 간다', async () => { const d = rig({ summary: { from: { ...none, refs: ['r'] } } }); const undo = await patchSummary(d, 'x', (s) => withBase(s, 'a')); await undo(); assert.deepEqual(d.sent.at(-1), { from: { ...none, refs: ['r'] } }); });

test('기록의 번호만 고르는 자리: 파일은 없고, 그림을 읽지 않고, 고르면 바로 돌아온다', async () => {
  let read = 0; const deps = { read: async () => { read++; throw new Error('원본이 없어요'); }, measure: async () => ({ w: 1, h: 1 }) };
  const p = openPick({ title: '이 그림은 무엇에서 나왔나요', go: '기준으로 정하기', max: 1, ids: true }, deps); choosePick({ id: 'a', name: '거실 낮', src: '' }); addPickFiles([new File(['x'], 'a.png', { type: 'image/png' })]);
  assert.match(usePick.getState().error, /기록에 있는 그림만/); assert.deepEqual(usePick.getState().sel, ['a']); await goPick(); assert.deepEqual((await p).map((x) => [x.jobId, x.name]), [['a', '거실 낮']]); assert.equal(read, 0); closePick();
  assert.deepEqual(pickTabs({ canReview: true }, { ids: true }), ['mine', 'team']); assert.deepEqual(pickTabs({ canReview: false }, { ids: true }), ['mine']); assert.deepEqual(pickTabs({ canReview: true }, { own: true }), ['mine', 'file']); assert.deepEqual(pickTabs({ canReview: true }), ['mine', 'team', 'file']);
});
test('되돌리기는 그것만 되돌린다: 그사이 고친 장소 이름은 남는다', async () => {
  const d = rig({ summary: { request: '골목' } }); const undo = await patchSummary(d, 'x', (s) => withBase(s, 'a')); await patchSummary(d, 'x', (s) => ({ ...s, placeName: '거실' })); await undo(); assert.deepEqual(d.row().summary, { request: '골목', placeName: '거실' });
});
