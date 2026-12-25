import test from 'node:test';
import assert from 'node:assert/strict';
import { baeAncestors, baeBaseIdOf, baeRefIdsOf, type BaeLineJob } from '../src/shared/bae/lineage.ts';

// 어떤 그림에서 나왔는지 읽는 차례 (설계 6장): 사람이 정한 것 → 부모 → 다른 각도의 원래 그림 → 첫 기준 배경.
const j = (id: string, parentJobId: string | null = null, summary: Record<string, unknown> = {}) => ({ id, parentJobId, summary }) as unknown as BaeLineJob;

test('기준을 읽는 차례: 정한 것, 부모, 다른 각도, 첫 기준 배경', () => {
  const all = { from: { bases: ['b1', 'b2'], refs: [], set: 's' }, angle: { fromId: 'a', sources: [] } };
  assert.equal(baeBaseIdOf(j('x', 'p', all)), 's');
  assert.equal(baeBaseIdOf(j('x', 'p', { ...all, from: { bases: ['b1'], refs: [] } })), 'p');
  assert.equal(baeBaseIdOf(j('x', null, { ...all, from: { bases: ['b1'], refs: [] } })), 'a');
  assert.equal(baeBaseIdOf(j('x', null, { from: { bases: ['b1'], refs: [] } })), 'b1');
  assert.equal(baeBaseIdOf(j('x', null, { from: { bases: [null, 'b2'], refs: [] } })), null);
  assert.equal(baeBaseIdOf(j('x', 'p', { from: { bases: ['b1'], refs: [], set: null } })), null);   // 잇지 않는다고 정한 것
  assert.equal(baeBaseIdOf(j('x', null, {})), null);
});

test('자기를 기준으로 적은 기록은 기준이 없는 것으로 읽는다', () => {
  assert.equal(baeBaseIdOf(j('x', 'x')), null);
  assert.equal(baeBaseIdOf(j('x', 'p', { from: { bases: [], refs: [], set: 'x' } })), null);
});

test('참고: 보낸 참고 그림과 같은 공간 그림, 겹침과 기준은 뺀다', () => {
  assert.deepEqual(baeRefIdsOf(j('x', 'p', { from: { bases: [], refs: ['r', null, 'r', 'x', 'p'] }, angle: { fromId: 'p', sources: [{ id: 'q' }, { id: null }] } })), ['r', 'q']);
  assert.deepEqual(baeRefIdsOf(j('x')), []);
});

test('둘째 기준 배경부터는 참고로 친다', () => {
  assert.deepEqual(baeRefIdsOf(j('x', 'b1', { from: { bases: ['b1', 'b2', null], refs: ['r'] } })), ['b2', 'r']);
});

test('돌고 도는 잇기와 없는 기준에서 멈춘다', () => {
  const m = new Map([j('a', 'b'), j('b', 'a'), j('c', 'gone')].map((v) => [v.id, v] as const));
  assert.deepEqual(baeAncestors('a', m), ['b']); assert.deepEqual(baeAncestors('c', m), []);
});

test('가까운 것부터 끝까지 올라간다', () => {
  const m = new Map([j('d', 'c'), j('c', 'b'), j('b', 'a'), j('a')].map((v) => [v.id, v] as const));
  assert.deepEqual(baeAncestors('d', m), ['c', 'b', 'a']);
});
