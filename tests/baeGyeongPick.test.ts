/** BAE경 그림 고르는 창의 셈 (설계 5.5): 조합 중에도 찾기 · 장소로 묶기 · 고른 차례 · 재료 한 문장. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { eulReul, hangulKeys } from '../src/shared/bae/hangulKeys.ts';
import { baePlaceNameOf, baeTimeOf, type BaeLineJob } from '../src/shared/bae/lineage.ts';
import { materialSentence, pickGroups, pickMatch, pickToggle, type PickRow } from '../src/features/bae-gyeong/pick/pickModel.ts';

const row = (o: Partial<PickRow> = {}): PickRow => ({ id: 'a', name: '', place: null, kind: '새 배경', by: '', said: '', at: 0, thumb: '', aspect: 16 / 9, ...o });

test('친 낱글자 차례: 겹모음과 겹받침은 치는 차례대로', () => {
  assert.equal(hangulKeys('편의점'), 'ㅍㅕㄴㅇㅡㅣㅈㅓㅁ'); assert.equal(hangulKeys('넋 과'), 'ㄴㅓㄱㅅㄱㅗㅏ'); assert.equal(hangulKeys('ㅘ 4K'), 'ㅗㅏ4k');
});
test('조합하는 중에도 찾는다', () => {
  const r = row({ name: '저녁', place: '편의점 앞' }); for (const q of ['편', '편의', '편읮', '편의ㅈ', '편의저', '편의점앞', '저녀']) assert.equal(pickMatch(r, q), true, q);
  assert.equal(pickMatch(r, '골목'), false); assert.equal(pickMatch(r, ''), true); assert.equal(pickMatch(row({ said: '간판을 지워 줘' }), '간판'), true);
  assert.equal(pickMatch(row({ name: '교실', place: '낮' }), '실낮'), false, '칸이 다른 글자를 이어서 찾지 않는다');
});
test('낱말을 띄워 치면 모두 있어야 한다', () => { assert.equal(pickMatch(row({ name: '저녁', place: '편의점 앞' }), '편의점 저녁'), true); assert.equal(pickMatch(row({ name: '낮', place: '편의점 앞' }), '편의점 저녁'), false); });
test('을 · 를', () => { assert.deepEqual(['골목', '교실', '거실 낮', '소파', '4K'].map(eulReul), ['을', '을', '을', '를', '를']); });
test('지금 장소가 맨 위, 그다음은 최근에 만든 장소, 안 적은 것은 끝', () => {
  const rows = [row({ id: 'a', place: '골목', at: 5 }), row({ id: 'b', place: '거실', at: 1 }), row({ id: 'c', place: null, at: 9 }), row({ id: 'd', place: '골목', at: 7 })];
  assert.deepEqual(pickGroups(rows, { q: '', here: '거실' }).map((x) => [x.title, x.here, x.rows.map((r) => r.id)]), [['지금 장소', true, ['b']], ['골목', false, ['d', 'a']], ['장소를 안 적은 그림', false, ['c']]]);
  assert.deepEqual(pickGroups(rows, { q: '골', here: '거실', exclude: ['a'] }).map((x) => [x.title, x.rows.map((r) => r.id)]), [['골목', ['d']]]);
});
test('고른 차례', () => { assert.deepEqual(pickToggle(['a'], 'b', 3), ['a', 'b']); assert.deepEqual(pickToggle(['a', 'b'], 'a', 3), ['b']); assert.deepEqual(pickToggle(['a'], 'b', 1), ['b']); assert.deepEqual(pickToggle(['a', 'b', 'c'], 'd', 3), ['a', 'b', 'c']); });
test('장소와 시간대는 줄을 따라 올라가 읽는다', () => {
  const rec = (id: string, parentJobId: string | null, summary: object) => ({ id, parentJobId, summary }) as BaeLineJob;
  const by = new Map([rec('a', null, { placeName: '골목', time: 'day' }), rec('b', 'a', {}), rec('c', 'b', { time: 'night' }), rec('d', 'c', { placeName: '거실' }), rec('x', 'y', {}), rec('y', 'x', {})].map((v) => [v.id, v]));
  assert.deepEqual(['b', 'c', 'd', 'x', 'none'].map((i) => baePlaceNameOf(i, by)), ['골목', '골목', '거실', null, null]); assert.deepEqual(['b', 'c', 'd'].map((i) => baeTimeOf(i, by)), ['day', 'night', 'night']);
});
test('재료를 한 문장으로', () => {
  assert.equal(materialSentence(['편의점 앞 저녁'], ['골목']), '“편의점 앞 저녁”을 기준으로, “골목”을 참고해서 그려요'); assert.equal(materialSentence([], ['골목', '거실']), '“골목”, “거실”을 참고해서 그려요');
  assert.equal(materialSentence(['교실'], []), '“교실”을 기준으로 그려요'); assert.equal(materialSentence([], []), '');
});
