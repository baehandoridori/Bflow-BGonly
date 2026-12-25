/** 보는 법 넷 · 고친 순서 · 고칠 수 있는 그림인가 (설계 5.3). */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { baeEditChain } from '../src/shared/bae/lineage.ts';
import { fixGate } from '../src/features/bae-gyeong/state/fixGate.ts';
import { compareKey, diffSay, lookSources, lookWords, roughOwner } from '../src/features/bae-gyeong/home/looks/looks.ts';
import { moreItems } from '../src/features/bae-gyeong/home/menuItems.ts';
import { BAE_MEASURED } from '../src/features/bae-gyeong/make/usual.ts';
import { clearWorld, doneRecord, pin, startApp, until, world } from './helpers/baeMakeRig.ts';

const rec = (id: string, kind: string, parentJobId: string | null = null, at = 0, more: object = {}): any => ({ id, kind, parentJobId, status: 'done', summary: {}, createdAt: `2026-12-24T00:0${at}:00Z`, ...more });
const by = (how: 'picture' | 'order') => ({ summary: { edit: { v: 1, scope: 'all', by: how, marks: [], whole: '' } } });

test('고친 순서: 첫 그림에서 만든 때 순서로, 갈라진 자리를 적는다', () => {
  const jobs = [rec('a', 'new'), rec('e1', 'edit', 'a', 1), rec('e2', 'edit', 'e1', 2), rec('e3', 'edit', 'e1', 3), rec('up', 'upscale', 'e1', 4), rec('z', 'edit', 'other', 5), rec('bad', 'edit', 'e1', 6, { status: 'failed' })];
  const see = (id: string) => baeEditChain(id, jobs).map((x) => [x.job.id, x.n, x.from]);
  assert.deepEqual(see('e3'), [['a', 0, null], ['e1', 1, null], ['e2', 2, null], ['e3', 3, 1]]); assert.deepEqual(see('a'), see('e2'));
  assert.deepEqual(see('z'), [['z', 1, null]], '첫 그림이 없는 (불러온 그림을 고친) 것은 1번부터'); assert.deepEqual(see('none'), []);
  const round = [rec('x', 'edit', 'y', 1), rec('y', 'edit', 'x', 2)]; assert.equal(baeEditChain('x', round).length, 2, '돌고 도는 기록에서도 멈춘다');
});
test('고칠 수 있는 그림인가', () => {
  const me = { mine: true, local: true };
  assert.deepEqual(fixGate({ kind: 'new', parentJobId: null }, me), { go: 'fix', note: null });
  assert.match((fixGate({ kind: 'edit', parentJobId: 'p' }, { ...me, local: false }) as any).note, /원본이 없어서 미리보기\(긴 변 1600\)로 고쳐요/);
  assert.deepEqual(fixGate({ kind: 'upscale', parentJobId: 'p' }, me), { go: 'ask', parentId: 'p', text: '키우기 전 그림을 고치고, 끝나면 다시 키울까요?' });
  assert.equal(fixGate({ kind: 'upscale', parentJobId: null }, me).go, 'fix', '불러온 그림을 키운 것은 그 앞의 기록이 없다');
  assert.equal(fixGate({ kind: 'layers', parentJobId: 'p' }, me).go, 'zoom'); assert.equal(fixGate({ kind: 'new', parentJobId: null }, { ...me, mine: false }).go, 'zoom');
});
test('무엇과 견주나', () => {
  assert.equal(lookSources(rec('a', 'new')).before, null); assert.deepEqual(lookSources(rec('e', 'edit', 'p', 0, by('picture'))).before, { jobId: 'e', name: 'source' });
  assert.deepEqual(lookSources(rec('e', 'edit', 'p', 0, by('order'))).before, { jobId: 'p', name: 'result' }, '주문서부터 다시 쓴 그림은 앞 그림의 결과와'); assert.deepEqual(lookSources(rec('o', 'edit', 'p')).before, { jobId: 'p', name: 'result' });
  assert.deepEqual(lookSources(rec('u', 'upscale', 'p')).before, { jobId: 'p', name: 'result' }); assert.deepEqual(lookSources(rec('u', 'upscale')).before, { jobId: 'u', name: 'source' }); assert.deepEqual(lookSources(rec('d', 'denoise', 'p')).before, { jobId: 'd', name: 'source' });
  assert.deepEqual(['new', 'angle', 'import', 'layers'].map((k) => lookSources(rec('g', k, 'p')).under), ['rough', 'underlay', null, null]);
  assert.deepEqual(lookSources(rec('g', 'angle', 'p')).before, { jobId: 'g', name: 'rough' }, '다른 각도로 그린 그림은 보낸 밑그림과');
});
test('앞 그림을 부르는 말: 다른 각도로 그린 그림의 앞은 고치기 전이 아니라 밑그림이다', () => {
  const none = lookWords(null), was = lookWords({}), under = lookWords({ name: '밑그림' });
  assert.deepEqual([none.canDiff, none.compare, none.diff], [false, '한 번 고친 뒤에 볼 수 있어요', '한 번 고친 뒤에 볼 수 있어요']);
  assert.deepEqual([was.was, was.now, was.canDiff, was.compare], ['앞', '뒤', true, '왼쪽이 앞 그림이에요. 좌우로 끌어요']);
  const base = lookWords({ name: '기준' }); assert.deepEqual([base.was, base.now, base.canDiff, base.compare], ['기준', '이 그림', false, '왼쪽이 기준이 된 그림이에요. 좌우로 끌어요'], '기록의 오른쪽 칸');
  assert.deepEqual([under.was, under.now, under.canDiff, under.compare], ['밑그림', '그린 그림', false, '왼쪽이 보낸 밑그림이에요. 좌우로 끌어요'], '온통 새로 그린 그림이라 달라진 곳은 셈하지 않는다');
});
test('겹쳐 볼 러프는 주문서로 그린 그림의 것이다', () => {
  const jobs = [rec('a', 'new'), rec('e1', 'edit', 'a', 1, by('picture')), rec('up', 'upscale', 'e1', 2), rec('g', 'angle', 'a', 3), rec('g1', 'edit', 'g', 4, by('picture')), rec('f', 'edit', null, 5, by('picture'))];
  const see = (id: string) => roughOwner(id, new Map(jobs.map((j) => [j.id, j])))?.id ?? null;
  assert.deepEqual(['a', 'e1', 'up', 'g1', 'f', 'none'].map(see), ['a', 'a', 'a', 'g', null, null]);
  const out = [rec('u', 'upscale', 'gone'), rec('e2', 'edit', 'u', 1, by('picture')), rec('i', 'import'), rec('d', 'denoise', 'i', 2)]; const up = (id: string) => roughOwner(id, new Map(out.map((j) => [j.id, j])));
  assert.deepEqual([up('u'), up('e2'), up('d')], ['far', 'far', null], '따라 올라가다 목록 밖으로 나간 것과, 처음부터 러프가 없는 것은 다르다');
});
test('겹쳐 볼 러프가 목록 밖에 있으면 그렇게 넘긴다. 받은 목록에 없는 한 건을 열어 봐도 제 러프는 보인다', async () => {
  const app = await startApp(); const see = (j: any, rows: any[]) => { const v = app.recordLooks(j, rows); return [v.under?.src ?? null, v.far ?? false]; }; const own = rec('a', 'new', null, 0, { images: { rough: '/r.jpg' }, result: { w: 2048, h: 1152 } }); const up = rec('u', 'upscale', 'a', 1, { images: {}, result: { w: 3840, h: 2160 } });
  assert.deepEqual([see(own, []), see(up, [own, up]), see(up, [up]), see(rec('i', 'import', null, 0, { images: {}, result: {} }), [])], [['/r.jpg', false], ['/r.jpg', false], [null, true], [null, false]]);
  const now = (from: string | null, rows: any[]) => { const v = app.activeLooks({ id: 'e', result: { w: 2048, h: 1152, variant: {} }, parentJobId: from, edit: { by: 'picture' }, fix: null, inputs: null }, rows); return [v.under?.src ?? null, v.far ?? false]; };
  assert.deepEqual([now('a', [own]), now('a', []), now(null, [])], [['/r.jpg', false], [null, true], [null, false]], '막 고친 그림');
});
test('미는 손잡이의 키', () => { assert.deepEqual([compareKey(50, 'ArrowLeft'), compareKey(98, 'ArrowRight'), compareKey(50, 'Home'), compareKey(50, 'End'), compareKey(50, 'a')], [45, 100, 0, 100, null]); });

test('달라진 곳의 말', () => {
  assert.equal(diffSay({ inside: 37.31, outside: 0 }, 2), '표시 안은 37%, 표시 밖은 0% 달라졌어요.'); assert.equal(diffSay({ inside: 0.42, outside: 0.04 }, 1), '표시 안은 0.4%, 표시 밖은 0% 달라졌어요.');
  assert.equal(diffSay({ inside: 0, outside: 28.4 }, 0), '그림의 28%가 달라졌어요.');
});
test('더 하기: 그림 아래 있던 도구가 모두 들어 있고, 누르면 그 일을 한다', () => {
  const did: string[] = []; const go = (k: string) => () => { did.push(k); }; const plain = { on: false, label: '', title: '', busy: '' };
  const tools: any = { noise: plain, lock: { ...plain, on: true }, note: '', away: false, upscale: { disabled: false, title: '', busy: '' } };
  const all = { onNoise: go('noise'), onLock: go('lock'), onUpscale: go('upscale'), onBig: go('big'), onLayers: go('layers'), onAngle: go('angle'), onUseBase: go('same') };
  const list = moreItems(tools, all, false); list.forEach((i) => i.go()); const at = (l: typeof list, id: string) => l.find((i) => i.id === id)!;
  assert.deepEqual([...did].sort(), ['angle', 'big', 'layers', 'lock', 'noise', 'same', 'upscale']); assert.deepEqual(list.map((i) => i.id), did);
  assert.deepEqual([at(list, 'noise').on, at(list, 'lock').on, at(list, 'layers').on], [false, true, undefined], '켜고 끄는 것만 켜짐을 말한다');
  assert.doesNotMatch(at(list, 'noise').text, /표시 밖/); assert.match(at(moreItems(tools, all, true), 'noise').text, /표시 밖도 함께 바뀌어요/);
  assert.deepEqual(moreItems({ ...tools, lock: null, upscale: null }, { onNoise: go('noise'), onLock: go('lock'), onUpscale: go('upscale') }, false).map((i) => i.id), ['noise'], '할 수 없는 일은 없다');
  const stuck = at(moreItems({ ...tools, upscale: { disabled: true, title: '이미 3840×2160 이상이에요', busy: '' } }, all, false), 'upscale'); assert.deepEqual([stuck.off, stuck.text], [true, '이미 3840×2160 이상이에요']);
});

// ── 화면에 넘기는 것 ──
beforeEach(() => { clearWorld(); localStorage.clear(); localStorage.setItem('bae-gyeong.after', JSON.stringify({ noise: false, upscale: false, save: false })); });
const A = '11111111-1111-4111-8111-111111111111'; const E = '22222222-2222-4222-8222-222222222222'; const U = '33333333-3333-4333-8333-333333333333';
const G = '44444444-4444-4444-8444-444444444444';
const EDIT = { v: 1, scope: 'marks', by: 'picture', marks: [{ n: 1, kind: 'pin', x: 0.5, y: 0.5, say: '화분을 빼 줘' }], whole: '' };
const three = () => [doneRecord(U, { kind: 'upscale', parentJobId: E, createdAt: '2026-12-24T00:02:00Z', images: { result: 'https://x/u.jpg' } }),
  doneRecord(E, { kind: 'edit', parentJobId: A, createdAt: '2026-12-24T00:01:00Z', summary: { request: '옥상', edit: EDIT }, images: { result: 'https://x/e.jpg', rough: 'https://x/was.jpg', thumb: 'https://x/e_s.jpg' }, result: { w: 2048, h: 1152, finish: { inset: { on: true, inside: 8, outside: 0 } } } }),
  doneRecord(A, { images: { result: 'https://x/a.jpg', rough: 'https://x/rough.jpg', thumb: 'https://x/a_s.jpg' } })];
const open = (app: any, id: string, more: object = {}) => { const rows = world.rows; return app.recordBench(rows.find((j: any) => j.id === id), 1400, 'blob:x', { mine: true, usual: BAE_MEASURED, rows, away: false, ...more }); };
test('기록의 보는 법: 앞 그림은 이 PC 의 원본부터, 러프는 주문서로 그린 그림의 것', async () => {
  const app = await startApp(); world.rows = three(); const e = open(app, E).looks;
  assert.deepEqual(e.before, { src: 'https://x/was.jpg', file: { jobId: E, name: 'source' } }); assert.deepEqual([e.under.src, e.under.name, e.under.lines], ['https://x/rough.jpg', '러프', true]);
  assert.deepEqual([e.edit.marks.length, e.share], [1, { inside: 8, outside: 0 }]); assert.equal(open(app, A).looks.before, null);
  assert.deepEqual(open(app, U).looks.before, { src: 'https://x/e.jpg', file: { jobId: E, name: 'result' } });
  world.rows = world.rows.map((j: any) => (j.id === A ? { ...j, summary: { ...j.summary, tilt: 6 } } : j)); assert.equal(open(app, A).looks.under, null, '기울인 컷의 저장된 러프는 틀이 다르다');
});
test('다른 각도로 그린 그림: 보낸 밑그림과 밀어서 견준다. 밑그림은 이 PC 의 것부터 읽는다', async () => {
  const app = await startApp(); world.rows = [doneRecord(G, { kind: 'angle', parentJobId: A, images: { result: 'https://x/g.jpg', rough: 'https://x/under.jpg' } }), doneRecord(A)];
  assert.deepEqual(open(app, G).looks.before, { src: 'https://x/under.jpg', file: { jobId: G, name: 'rough' }, name: '밑그림' });
  app.useBaeLocal.getState().ensure(G, 'rough'); await until(() => typeof app.useBaeLocal.getState().urls[`${G}/rough`] === 'string', '밑그림'); assert.deepEqual(world.read.filter((n: string) => n.startsWith('rough')), ['rough.jpg']);
  world.rows = [doneRecord(G, { kind: 'angle', parentJobId: A, images: { result: 'https://x/g.jpg' } }), doneRecord(A)]; assert.equal(open(app, G).looks.before, null, '남은 밑그림이 없으면 견줄 것이 없다');
});
test('막 그린 다른 각도 그림도 보낸 밑그림과 견준다', async () => {
  const app = await startApp(); world.rows = [doneRecord(A)];
  const j: any = { id: G, kind: 'angle', parentJobId: A, phase: 'done', edit: null, fix: null, inputs: null, angle: { rough: 'data:under' }, result: { w: 2048, h: 1152, variant: { alt: false }, inset: null } };
  assert.deepEqual(app.activeLooks(j, world.rows).before, { src: 'data:under', file: { jobId: G, name: 'rough' }, name: '밑그림' });
});
test('고친 순서의 카드: 첫 그림과 고친 말, 지금 보는 것', async () => {
  const app = await startApp(); world.rows = three(); const cards = open(app, E).chain;
  assert.deepEqual(cards.map((c: any) => [c.id, c.name, c.text, c.on, c.from]), [[A, '첫 그림', '', false, ''], [E, '1', '화분을 빼 줘', true, '']]); assert.deepEqual(open(app, U).chain, [], '고친 적 없는 그림에는 없다');
});
test('4K 로 키운 그림: 키우기 전 그림을 고칠지 묻고, 이번 한 번만 끝나면 다시 키운다', async () => {
  const app = await startApp(); world.rows = three(); const v = open(app, U); assert.deepEqual([v.mend, v.pic.canMark, v.gate.id, v.gate.again], [null, false, E, true]); assert.match(v.gate.text, /다시 키울까요/);
  const after = app.useBaeAfter; after.getState().askAgain(E); assert.match(open(app, E).mend.note.text, /끝나면 이어서 4K/); assert.equal(open(app, A).mend.note, null);
  app.useBaeMarks.getState().put(E, { marks: [pin('더 작게')] }); await app.useBaeFix.getState().go(app.fixTargetOfRecord(world.rows[1], 'blob:x')); await until(() => world.tools.length, '4K');
  assert.equal(after.getState().pick.upscale, false, '늘 고르는 것은 그대로'); assert.equal(after.getState().again, null);
});
test('레이어로 나눈 기록에는 원래 그림을 여는 단추가 있다', async () => {
  const app = await startApp(); world.rows = [doneRecord(U, { kind: 'layers', parentJobId: A, images: { result: 'https://x/l.jpg' } }), doneRecord(A)]; const v = open(app, U);
  assert.deepEqual([v.mend, v.gate.id, v.gate.act, v.gate.again], [null, A, '원래 그림 열기', false]); world.rows = world.rows.slice(0, 1); assert.equal(open(app, U).gate, null, '원래 그림이 목록에 없으면 단추도 없다');
});
test('불러온 그림 고치기: 기록 없이 그 그림을 보고 고치고, 나온 그림에는 부모가 없다', async () => {
  const app = await startApp(); const t = await app.fixTargetOfFile(new File(['x'], '복도.jpg', { type: 'image/jpeg' })); assert.match(t.key, /^file:/); assert.deepEqual([t.jobId, t.label, t.pic, t.w, t.h], [null, '복도', 'other', 2048, 1152]);
  const b = app.fileBench(t, { rows: [], rate: 1400, usual: BAE_MEASURED }); assert.deepEqual([b.id, b.title, b.pic.canMark, b.tools, b.looks.before], [t.key, '복도', true, null, null]);
  (globalThis as any).fetch = async () => ({ ok: true, blob: async () => new Blob(['복'], { type: 'image/jpeg' }) });
  app.useBaeMarks.getState().put(t.key, { marks: [pin('포스터를 빼 줘')] }); let on = 0; await app.useBaeFix.getState().go(t, { onStarted: () => { on++; } });
  assert.deepEqual([on, world.lastEdit.parentJobId, world.lastEdit.summary.source, world.read.includes('result.png')], [1, null, '복도', false]); assert.equal(app.useBaeMake.getState().job.phase, 'done'); assert.deepEqual(app.useBaeMarks.getState().books, {});
});
