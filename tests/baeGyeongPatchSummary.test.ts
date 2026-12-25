/** 기록의 요약을 화면부터 고치기 (장소 이름, 뒤에는 기준 정하기). 저장하지 못하면 화면도 되돌아가고, 고친 뒤에는 되돌릴 수 있다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { patchSummary, withBase, withPlace } from '../src/features/bae-gyeong/state/patchSummary.ts';

const rig = (o: { summary?: object; fail?: boolean } = {}): any => {
  let row: any = { id: 'x', status: 'done', summary: o.summary ?? {} };
  const d: any = { fail: o.fail, seen: [], sent: [], row: () => row, put: (j: any) => { row = j; d.seen.push(j); }, send: async (_j: any, s: any) => { if (d.fail) throw new Error('저장하지 못했어요.'); d.sent.push(s); } };
  return d;
};

test('화면부터 바뀌고, 저장하지 못하면 되돌아간다', async () => {
  const d = rig({ fail: true }); await assert.rejects(patchSummary(d, 'x', (s) => withPlace(s, '골목')), /저장하지 못했어요/);
  assert.deepEqual(d.seen.map((j: any) => j.summary.placeName), ['골목', undefined]);
});
test('나머지 칸은 그대로 실어 보내고, 되돌리기는 앞의 값을 다시 보낸다', async () => {
  const d = rig({ summary: { request: '밤', placeName: '거실' } }); const undo = await patchSummary(d, 'x', (s) => withPlace(s, '골목'));
  assert.deepEqual(d.sent.at(-1), { request: '밤', placeName: '골목' }); await undo(); assert.deepEqual(d.sent.at(-1), { request: '밤', placeName: '거실' }); assert.equal(d.row().summary.placeName, '거실');
});
test('되돌리기를 저장하지 못하면 고친 값이 화면에 남는다', async () => {
  const d = rig({ summary: { placeName: '거실' } }); const undo = await patchSummary(d, 'x', (s) => withPlace(s, '골목')); d.fail = true;
  await assert.rejects(undo()); assert.equal(d.row().summary.placeName, '골목');
});
test('저장하지 못하면 이번에 바꾼 칸만 되돌린다: 그사이 고친 다른 칸은 남는다', async () => {
  const d = rig({ summary: { request: '밤', placeName: '거실' } }); let no!: () => void; d.send = () => new Promise((_, bad) => { no = () => bad(new Error('저장하지 못했어요.')); });
  const going = patchSummary(d, 'x', (s) => withPlace(s, '골목')); const now = d.row(); d.put({ ...now, summary: withBase(now.summary, 'a') }); no(); await assert.rejects(going);
  assert.deepEqual(d.row().summary, { request: '밤', placeName: '거실', from: { bases: [], refs: [], set: 'a' } });
});
test('바뀐 것이 없으면 보내지 않는다', async () => { const d = rig({ summary: { placeName: '거실' } }); await patchSummary(d, 'x', (s) => withPlace(s, ' 거실 ')); assert.deepEqual([d.seen, d.sent], [[], []]); });
test('장소 이름', () => {
  assert.equal(withPlace({}, '  편의점 앞 ').placeName, '편의점 앞'); assert.ok(!('placeName' in withPlace({ placeName: '골목' }, ''))); assert.equal(withPlace({}, 'ㄱ'.repeat(50)).placeName!.length, 40);
});
test('그사이 같은 칸을 다시 고쳤으면 앞의 되돌리기는 아무것도 하지 않고, 하지 않았다고 답한다', async () => {
  const d = rig({ summary: {} }); const first = await patchSummary(d, 'x', (s) => withBase(s, 'a')); const second = await patchSummary(d, 'x', (s) => withBase(s, 'b')); const n = d.sent.length;
  assert.equal(await first(), false); assert.deepEqual([d.sent.length, d.row().summary.from.set], [n, 'b']); assert.equal(await second(), true); assert.equal(d.row().summary.from.set, 'a');
});
test('저장하지 못하는 사이 그 줄이 사라졌어도 저장하지 못한 까닭이 전해진다', async () => {
  const d = rig({ fail: true }); const row = d.row; let gone = false; d.row = () => (gone ? undefined : row()); d.send = async () => { gone = true; throw new Error('저장하지 못했어요.'); }; await assert.rejects(patchSummary(d, 'x', (s) => withPlace(s, '골목')), /저장하지 못했어요/);
});
test('기준에서 물려받는 이름과 같은 이름을 적으면 물려받은 것으로 남는다', () => {
  assert.deepEqual(withPlace({ request: '밤' }, '거실', '거실'), { request: '밤', placeName: '거실', placeKept: true }); assert.deepEqual(withPlace({ placeName: '거실', placeKept: true }, '골목', '거실'), { placeName: '골목' }); assert.deepEqual(withPlace({ placeName: '거실', placeKept: true }, '', '거실'), {});
});
