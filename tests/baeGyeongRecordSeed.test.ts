/** BAE경 테스트 모드의 이어진 기록 (설계 5.7): 이어짐의 모양이 하나씩 다 들어 있고, 한 번만 들어간다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { baePreviewLines, baePreviewSeed } from '../src/features/bae-gyeong/previewSeed.ts';
import { createBaePreviewGateway } from '../src/features/bae-gyeong/previewGateway.ts';
import { baeSummaryProblem, parseBaeJob } from '../src/shared/bae/jobs.ts';
import { recGraph, recGroups } from '../src/features/bae-gyeong/records/model.ts';

const NOW = new Date(2026, 11, 26, 15, 0); const jobs = baePreviewLines(NOW, ['a.jpg', 'b.jpg']); const g = recGraph(jobs, (j) => j.name ?? j.kind);
test('열세 건이 모두 기록의 모양이고, 이어짐의 갈래가 하나씩 들어 있다', () => {
  assert.equal(jobs.length, 13); for (const j of jobs) { parseBaeJob(j); assert.equal(baeSummaryProblem(j.summary), null); }
  const kin = recGroups(g, { by: 'kin', sort: 'new', hit: () => true }); assert.deepEqual(kin.map((x) => [x.title, x.count]), [['편의점 앞 저녁', 3], ['거실 낮', 8], ['기준이 목록 밖에 있는 그림', 1], ['아직 이어지지 않은 그림', 1]]); assert.ok(kin[0].rough, '같은 러프에서 저녁과 밤');
  const id = (name: string) => g.nodes.find((n) => n.name === name)!; assert.equal(g.kids.get(id('거실 낮').id)!.length, 4); assert.equal(id('거실 TV 쪽').refs.length, 2); assert.deepEqual(g.users.get(id('젖은 바닥 사진').id), [id('편의점 앞 밤').id]);
  assert.deepEqual(recGroups(g, { by: 'sky', sort: 'new', hit: () => true }).map((x) => x.title), ['낮', '노을', '밤', '적히지 않은 그림']); assert.equal(id('거실 TV 쪽').place, '거실');
});
test('테스트 모드에 한 번만 들어가고, 지워도 다시 생기지 않는다', async () => {
  const kept = new Map<string, string>(); const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
  const open = () => createBaePreviewGateway({ storage, identity: () => ({ id: '1', name: '시험', role: 'admin' }), knownUserIds: () => ['1', '2', '3', '4'], seed: () => baePreviewSeed(NOW, []), lines: () => baePreviewLines(NOW, []) });
  const has = async () => (await open().jobsMine(null)).rows.length; const n = await has(); assert.equal(n, 15, '앞의 시험 자료 둘에 열세 건'); assert.equal(await has(), n);
  const K = 'bflow:preview:bae-jobs'; kept.set(K, JSON.stringify(JSON.parse(kept.get(K)!).slice(0, 5))); assert.ok((await open().jobsMine(null)).rows.length <= 5);
});
