/** 기준이 받은 목록 밖에 있는 그림 (설계 5.7): 외톨이로 세우지 않고, 같은 기준에서 나온 것끼리 모으고, 어디에서 나왔는지 카드에 적는다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { REC_FAR, REC_LONE, recGraph, recGroups, type RecGraph } from '../src/features/bae-gyeong/records/model.ts';
import { layTree } from '../src/features/bae-gyeong/records/layout.ts';
import { recLines } from '../src/features/bae-gyeong/records/lines.ts';

const rec = (id: string, o: { parent?: string; at?: number; refs?: string[]; rough?: string; place?: string } = {}): any => ({
  id, kind: o.parent ? 'edit' : 'new', status: 'done', parentJobId: o.parent ?? null, name: null, createdAt: new Date(+new Date(2026, 10, 5, 9) + (o.at ?? 0) * 60e3).toISOString(), userName: '', images: {}, result: { w: 16, h: 9 },
  summary: { from: { bases: [], refs: o.refs ?? [], ...(o.rough ? { rough: o.rough } : {}) }, ...(o.place ? { placeName: o.place } : {}) },
});
const all = () => true; const graph = (jobs: any[]) => recGraph(jobs, (j) => j.id); const kin = (g: RecGraph) => recGroups(g, { by: 'kin', sort: 'old', hit: all });
const tree = (g: RecGraph) => layTree(g, { width: 900, size: 158, open: all, hit: all, sort: 'old' });

test('같은 기준에서 나온 그림들은 그 기준이 목록 밖에 있어도 한 가족이다', () => {
  const g = graph([rec('f1', { parent: 'OLD', at: 1 }), rec('f2', { parent: 'OLD', at: 2 }), rec('f3', { parent: 'f2', at: 3 }), rec('other', { parent: 'OLD2', at: 4 }), rec('z', { at: 5 })]);
  assert.deepEqual(kin(g).map((x) => [x.title, x.kin, x.units]), [['f1', true, [['f1'], ['f2', 'f3']]], [REC_FAR, false, [['other']]], [REC_LONE, false, [['z']]]]);
});
test('혼자 있어도 이어지지 않은 그림에 섞지 않는다', () => {
  const g = graph([rec('x', { parent: 'OLD' }), rec('z', {})]); const [far, lone] = kin(g); assert.equal(REC_FAR, '기준이 목록 밖에 있는 그림'); assert.deepEqual([far.title, far.lone, far.units, lone.title, lone.units], [REC_FAR, true, [['x']], REC_LONE, [['z']]]);
  assert.equal(g.ties.get('x'), 1, '이어진 그림이 하나 있다'); assert.equal(g.ties.get('z'), 0);
});
test("'이어진 그림' 보기에서도 따로 서고, 장소를 적었으면 그 장소의 받침에 간다", () => {
  const g = graph([rec('a', { place: '거실' }), rec('b', { parent: 'a', at: 1 }), rec('x', { parent: 'OLD', at: 2 }), rec('y', { parent: 'OLD2', at: 3, place: '거실' }), rec('z', { at: 4 })]); const l = tree(g);
  assert.deepEqual(l.heads.map((h) => [h.title, h.note]), [['거실', '3장'], [REC_FAR, '1장'], [REC_LONE, '1장']]); assert.deepEqual(l.trays.length, 1); assert.equal(l.boxes.size, 5);
});
test('목록 밖의 기준에서 나온 그림은, 같은 러프를 썼어도 러프에서 바로 나왔다고 하지 않는다', () => {
  const g = graph([rec('a', { rough: 'R', at: 0 }), rec('b', { rough: 'R', at: 1, refs: ['x'] }), rec('x', { parent: 'OLD', rough: 'R', at: 2 })]); assert.equal(g.family.get('x'), 'a', '참고한 그림의 가족에 들어간다');
  assert.deepEqual(kin(g)[0].units, [['a'], ['b'], ['x']]); const l = tree(g); assert.deepEqual(recLines(g, l, 'tree', 'kin', null).map((x) => x.to).sort(), ['a', 'b']);
  assert.equal(kin(graph([rec('p', { parent: 'OLD', rough: 'R' }), rec('q', { parent: 'OLD', rough: 'R', at: 1 })]))[0].rough, null);
});
