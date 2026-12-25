import test from 'node:test';
import assert from 'node:assert/strict';
import { baeCallKind, baeDrawKind, baeEditOf, baeFromOf, shouldAutoDraw } from '../src/features/bae-gyeong/state/drawRecord.ts';
import { baeBaseSays, baeBasesFromDraft, baeBasesToDraft, baeEmptySwatches } from '../src/features/bae-gyeong/state/baeBases.ts';
import type { BaeEditRecord } from '../src/shared/bae/edit/marks.ts';

// 그림을 만들 때 기록에 적는 것: 종류와 부모, 무엇에서 나왔는지 (설계 6장).
const E: BaeEditRecord = { v: 1, scope: 'all', by: 'order', marks: [], whole: '간판을 지워 줘' };

test('종류와 부모', () => {
  assert.deepEqual(baeDrawKind({ edit: null, parentJobId: null, bases: [] }), { kind: 'new', parentJobId: null });
  assert.deepEqual(baeDrawKind({ edit: null, parentJobId: null, bases: [{ jobId: 'a' }, { jobId: 'b' }] }), { kind: 'same', parentJobId: 'a' });
  assert.deepEqual(baeDrawKind({ edit: null, parentJobId: null, bases: [{}] }), { kind: 'same', parentJobId: null });   // 파일에서 넣었다
  assert.deepEqual(baeDrawKind({ edit: E, parentJobId: 'p', bases: [{ jobId: 'a' }] }), { kind: 'edit', parentJobId: 'p' });
  assert.equal(baeCallKind([{}]), 'same'); assert.equal(baeCallKind([]), 'new');
});

test('바로 그리기: 켰고, 재료가 그대로이고, 어긋난 것이 없을 때만', () => {
  const ok = { on: true, stale: false, misfit: false, revising: false }; assert.equal(shouldAutoDraw(ok), true);
  for (const k of ['stale', 'misfit', 'revising']) assert.equal(shouldAutoDraw({ ...ok, [k]: true }), false, k);
  assert.equal(shouldAutoDraw({ ...ok, on: false }), false);
});

test('무엇에서 나왔는지는 순서대로, 파일은 null', () => {
  assert.deepEqual(baeFromOf([{ jobId: 'a' }, {}], [{ jobId: null }, { jobId: 'r' }], 'abcd'), { bases: ['a', null], refs: [null, 'r'], rough: 'abcd' });
  assert.deepEqual(baeFromOf([], [], ''), { bases: [], refs: [] }, '러프의 지문을 못 만들었으면 칸을 비워 두지 않고 뺀다 (같은 러프끼리 잘못 묶이지 않게)');
});

test('기준 배경이 어느 기록에서 왔는지는 초안에도 남는다', () => {
  const base = (id: number, jobId?: string) => ({ id, src: 'data:image/png;base64,iVBORw0KGgo=', w: 4, h: 3, note: '', parts: [], sw: baeEmptySwatches(), ...(jobId ? { jobId } : {}) });
  const d = baeBasesToDraft([base(1, 'a'), base(2)]);
  assert.deepEqual(baeBasesFromDraft(JSON.parse(JSON.stringify(d.list)), d.images).map((b) => b.jobId ?? null), ['a', null]);
});

test('기준 배경에 사람이 정한 것은 껐다 켜도 같고, 적은 말 · 자른 자리 · 이름 · 색 가운데 하나만 달라도 다르다', () => {
  const part = { x0: 0.1, y0: 0.2, x1: 1 / 3, y1: 0.7, name: '소파' }; const b = { id: 1, src: 'data:image/png;base64,iVBORw0KGgo=', w: 4, h: 3, note: ' 소파 쪽 ', parts: [part], sw: { auto: null, off: ['#112233'], add: ['#AABBCC'] } };
  const d = baeBasesToDraft([b]); const back = baeBasesFromDraft(JSON.parse(JSON.stringify(d.list)), d.images)[0]; assert.equal(baeBaseSays(back), baeBaseSays(b)); assert.equal(baeBaseSays({ ...b, sw: { ...b.sw, auto: ['#ffffff'] } }), baeBaseSays(b), '저절로 고른 색은 나중에 채워진다');
  for (const p of [{ note: '창문 쪽' }, { parts: [] }, { parts: [{ ...part, x1: 0.5 }] }, { parts: [{ ...part, name: '긴 소파' }] }, { sw: { ...b.sw, off: [] } }, { sw: { ...b.sw, add: [] } }]) assert.notEqual(baeBaseSays({ ...b, ...p }), baeBaseSays(b), JSON.stringify(p));
});

test('다 그린 그림을 말로 고치면 그 그림에서 나온 고친 그림이다', () => {
  assert.deepEqual(baeEditOf({ id: 'p', done: true, edit: null, parentJobId: null }, '간판을 지워 줘'), { parentJobId: 'p', edit: E });
  // 고친 그림을 또 고치면 바로 앞 그림에서 나온 것이고, 앞에서 한 말은 앞 그림의 것이다
  assert.deepEqual(baeEditOf({ id: 'q', done: true, edit: E, parentJobId: 'p' }, '더 밝게'), { parentJobId: 'q', edit: { ...E, whole: '더 밝게' } });
});

test('그리기 전에 또 고치면 말이 이어지고, 그림이 없던 작업은 앞의 관계를 물려받는다', () => {
  assert.deepEqual(baeEditOf({ id: 'q', done: false, edit: E, parentJobId: 'p' }, '더 밝게'), { parentJobId: 'p', edit: { ...E, whole: '간판을 지워 줘\n더 밝게' } });
  assert.deepEqual(baeEditOf({ id: 'q', done: false, edit: null, parentJobId: null }, '더 밝게'), { parentJobId: null, edit: null });
});
