/** 재료를 창 없이 고치기, 지난 그림의 재료로 이어서 (설계 5.3 '재료'): 누구의 재료를 보이나, 한 벌이 없으면 무엇이 되살아나나, 언제 먼저 묻나. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { draftNeedsAsk, matOwners, matSource, recordBox } from '../src/features/bae-gyeong/state/matSource.ts';
import { BAE_MEASURED } from '../src/features/bae-gyeong/make/usual.ts';
import { clearWorld, doneRecord, nap, pin, startApp, until, world } from './helpers/baeMakeRig.ts';

beforeEach(() => { clearWorld(); localStorage.clear(); localStorage.setItem('bae-gyeong.after', JSON.stringify({ noise: false, upscale: false, save: false })); });

const rec = (id: string, kind: string, parentJobId: string | null, summary: object = {}, images: object = {}): any => ({ id, kind, parentJobId, status: 'done', summary, images });
const MARKS = { edit: { v: 1, scope: 'marks', by: 'picture', marks: [], whole: '' } }; const WHOLE = { edit: { ...MARKS.edit, scope: 'all' } }; const BY_ORDER = { edit: { ...WHOLE.edit, by: 'order' } };
const book = (...list: any[]) => new Map(list.map((x) => [x.id, x]));
const SNAP: any = { place: 'auto', placeName: '', time: 'day', request: '거실', refs: ['1'], bases: [] };

// ── 누구의 재료인가 ──
test('어느 재료를 보여 주나', () => {
  const by = book(rec('a', 'new', null), rec('m', 'edit', 'a', MARKS), rec('g', 'angle', 'a')); const ask = (id: string, of: string | null, hasKit: boolean) => matSource(by.get(id), { of, hasKit, byId: by });
  assert.deepEqual(ask('a', 'a', true), { kind: 'draft' }); assert.deepEqual(ask('a', 'zz', true), { kind: 'kit', jobId: 'a' });
  assert.deepEqual(ask('m', 'a', true), { kind: 'draft' }); assert.deepEqual(ask('m', null, false), { kind: 'record', jobId: 'a', lost: null });
  assert.deepEqual(ask('g', 'a', true), { kind: 'look', why: 'angle' });
});
test('다른 각도를 고친 그림, 불러온 그림, 4K 그림의 재료는 보기만 한다', () => {
  const by = book(rec('a', 'new', null), rec('g', 'angle', 'a'), rec('ge', 'edit', 'g', MARKS), rec('f', 'edit', null, MARKS), rec('fe', 'edit', 'f', WHOLE), rec('up', 'upscale', 'a'), rec('dn', 'denoise', null), rec('gone', 'edit', 'zz', MARKS));
  const why = (id: string) => (matSource(by.get(id), { of: 'a', hasKit: true, byId: by }) as any).why;
  assert.deepEqual(['ge', 'f', 'fe', 'up', 'dn', 'gone'].map(why), ['angle', 'import', 'import', 'tool', 'import', 'import']);
});
test('그림 전체를 고친 그림은 제 한 벌이 먼저고, 없으면 위로 올라간다', () => {
  const by = book(rec('a', 'new', null), rec('w', 'edit', 'a', WHOLE), rec('m', 'edit', 'w', MARKS), rec('o', 'edit', 'm', BY_ORDER));
  assert.deepEqual(matOwners(by.get('m'), by).map((j: any) => j.id), ['w', 'a']); assert.deepEqual(matOwners(by.get('o'), by).map((j: any) => j.id), ['o']);
  const loop = book(rec('x', 'edit', 'y', MARKS), rec('y', 'edit', 'x', WHOLE)); assert.ok(Array.isArray(matOwners(loop.get('x'), loop)));   // 돌고 도는 기록에서도 멈춘다
});

// ── 기록에서 되살리기 ──
test('한 벌이 없으면 기록에 남은 그림과 글로 되살린다', () => {
  const j = rec('a', 'new', null, { request: '거실', ratio: '9:16', place: 'interior', placeName: '한솔네', time: 'night', persp: '1p', tilt: 6, styleMode: 'manual', picks: ['L2'], refNotes: ['이 소파처럼'], from: { bases: [], refs: ['r1'] }, roughNotes: '- text "여기 문"' },
    { rough: 'https://x/rough.jpg', roughNotes: 'https://x/noted.jpg', refs: ['https://x/ref1.jpg'] });
  const { data, imageUrls, lost } = recordBox(j) as any;
  assert.equal(lost, null); assert.deepEqual(imageUrls, { 'rough.jpg': 'https://x/rough.jpg', 'ref_1.jpg': 'https://x/ref1.jpg' });
  assert.deepEqual(data.board, { ratio: '9:16', mode: 'rough', bg: { src: 'rough.jpg', fit: 'contain' }, paint: null, notes: [], tilt: 6 });
  assert.deepEqual([data.kind, data.ratio, data.place, data.placeName, data.time, data.persp, data.request, data.styleMode, data.manualPicks], ['new', '9:16', 'interior', '한솔네', 'night', '1p', '거실', 'manual', ['L2']]);
  assert.deepEqual(data.refs, [{ src: 'ref_1.jpg', note: '이 소파처럼', jobId: 'r1' }]); assert.deepEqual(data.bases, []);
});
test('통째로 보낸 기준 배경은 되살아나고, 부품으로 자른 기준 배경은 되살릴 수 없다', () => {
  const whole = recordBox(rec('s', 'same', null, { base: { mode: 'base', n: 1, painted: false, notes: ['소파 쪽'], parts: 0 }, from: { bases: ['b1'], refs: [] } }, { rough: 'u', bases: ['https://x/b1.jpg'] })) as any;
  assert.equal(whole.lost, null); assert.equal(whole.imageUrls['base_1.jpg'], 'https://x/b1.jpg'); assert.deepEqual([whole.data.kind, whole.data.bases[0].file, whole.data.bases[0].note, whole.data.bases[0].jobId], ['same', 'base_1.jpg', '소파 쪽', 'b1']);
  const cut = recordBox(rec('s', 'same', null, { base: { mode: 'sheet', n: 1, painted: false, notes: [''], parts: 3 } }, { rough: 'u', sheet: 'https://x/sheet.jpg' })) as any; assert.equal(cut.lost, 'bases'); assert.deepEqual(cut.data.bases, []);
  assert.equal(recordBox(rec('s', 'same', null, { base: { mode: 'base', n: 1, painted: false, notes: [''], parts: 0 } }, { rough: 'u' })).lost, 'bases');   // 그림을 못 올린 기록
});

// ── 먼저 물을까 ──
test('그린 뒤 고친 것이 없으면 묻지 않는다', () => {
  const at = { hasContent: true, of: { rev: 4, snap: SNAP }, rev: 4, now: SNAP };
  assert.equal(draftNeedsAsk(at), false); assert.equal(draftNeedsAsk({ ...at, rev: 5 }), true); assert.equal(draftNeedsAsk({ ...at, now: { ...SNAP, time: 'night' } }), true);
  assert.equal(draftNeedsAsk({ ...at, of: null }), true); assert.equal(draftNeedsAsk({ hasContent: false, of: null, rev: 0, now: SNAP }), false); assert.equal(draftNeedsAsk({ ...at, now: { ...SNAP, placeName: '거실' } }), false);
});

// ── 진짜 상태로 ──
const Q = { rate: 1400, usual: BAE_MEASURED, rows: [], mine: true, away: false };
async function twoPictures() {
  const app = await startApp(); const make = app.useBaeMake; const g = () => make.getState(); const board = () => (world as any).board; app.baeBoard();
  g().set('request', '거실'); board().stroke(); board().stroke(); g().setPlaceName('한솔네 거실'); await g().submitOrder(); await g().draw(); const a = g().job;
  world.rows = [doneRecord(a.id, { summary: a.summary })]; g().openMaterial('new'); await nap(2); g().set('request', '골목'); g().closeWin();
  const bench = (id: string, more: object = {}) => app.recordBench(world.rows.find((r) => r.id === id), 1400, 'blob:x', { ...Q, rows: world.rows, ...more });
  world.toasts.length = 0; return { app, make, g, board, a, bench };
}
test('새 배경을 시작하면 지난 그림의 재료는 보기만 하고, 이어서 하면 선 하나하나까지 돌아온다', async () => {
  const { g, board, a, bench } = await twoPictures(); board().stroke(); const mine = board().lines.length; assert.equal(g().placeName, '');
  const look = bench(a.id).matPane; assert.equal(look.edit, null); assert.match(look.resume.ask, /아직 그리지 않은 것이 있어요/);
  await g().resumeFrom(a.id); assert.equal(board().lines.length, 2); assert.deepEqual([g().request, g().placeName, g().of.job], ['거실', '한솔네 거실', a.id]);
  const open = bench(a.id).matPane; assert.equal(open.edit.request, '거실'); assert.equal(open.resume, null); assert.ok(open.onUndo);
  await g().undoResume(); assert.equal(board().lines.length, mine); assert.deepEqual([g().request, g().of], ['골목', null]); assert.equal(bench(a.id).matPane.onUndo, null); assert.deepEqual(world.toasts, []);
});
test('이어서 하기를 잇달아 해도 그리지 않은 러프는 남고, 되돌리기로 거슬러 올라간다', async () => {
  const { g, board, a, bench } = await twoPictures(); board().stroke(); const mine = board().lines.length; const undo = () => bench(a.id).matPane.onUndo;
  const b = doneRecord('22222222-2222-4222-8222-222222222222', { summary: { request: '교실', ratio: '16:9', time: 'day', refNotes: [], picks: [] }, images: { rough: 'https://x/rough.jpg' } }); world.rows.push(b);
  await g().resumeFrom(a.id); assert.equal(bench(b.id).matPane.resume.ask, '', '손대지 않았으면 묻지 않는다'); await g().resumeFrom(b.id); assert.equal(g().request, '교실');
  await g().undoResume(); assert.deepEqual([g().request, board().lines.length, g().of], ['골목', mine, null]); assert.equal(undo(), null);
  // 이어받은 재료를 고친 뒤 또 이어받으면, 고친 것과 그 앞의 러프를 차례로
  await g().resumeFrom(a.id); g().setRequest('거실에 창문'); await g().resumeFrom(b.id); await g().undoResume(); assert.equal(g().request, '거실에 창문'); assert.ok(undo());
  await g().undoResume(); assert.deepEqual([g().request, board().lines.length], ['골목', mine]); assert.equal(g().resumed, false);
});
test('이어받은 재료를 바꾸면 그것만 바꾼 재료로 센다', async () => {
  const { app, g, a, bench } = await twoPictures(); await g().resumeFrom(a.id); assert.deepEqual(app.baeDraftChanges(a.id), []);
  g().setTime('night'); assert.deepEqual(app.baeDraftChanges(a.id).map((c: any) => c.text), ['시간대: 낮 → 밤']); const v = bench(a.id);
  assert.deepEqual([v.mend.scope, v.pic.tint], ['all', 'night']); assert.match(v.matPane.edit.timeSay, /색만 얹어 봤어요/); app.useBaeFix.getState().pick(a.id, 'marks'); assert.equal(bench(a.id).pic.tint, null);
});
test('한 벌이 없는 그림은 이 PC 의 러프나 미리보기로 되살리고, 못 열면 재료를 건드리지 않는다', async () => {
  const { g, board, bench } = await twoPictures(); const old = doneRecord('22222222-2222-4222-8222-222222222222', { summary: { request: '교실', ratio: '16:9', time: 'day', refNotes: [], picks: [], base: { mode: 'sheet', n: 1, painted: false, notes: [''], parts: 2 } }, images: { rough: 'https://x/rough.jpg' } });
  world.rows.push(old); await g().resumeFrom(old.id); assert.deepEqual([board().bg?.fit, g().request, g().basesLost], ['contain', '교실', true]); assert.match(board().bg.src, /^data:image\/jpeg/);
  const v = () => { g().setRequest('밤의 교실'); return bench(old.id); }; assert.equal(v().mend.go.ok, false); assert.match(v().mend.note.text, /기준 배경을 다시 골라 주세요/); assert.equal(v().matPane.edit.lost, true);
  g().dropLostBases(); assert.equal(v().mend.go.ok, true);
  world.noLocal = ['rough.jpg']; (globalThis as any).fetch = async () => { throw new Error('offline'); }; const far = doneRecord('33333333-3333-4333-8333-333333333333', { summary: old.summary, images: old.images }); world.rows.push(far);
  await g().resumeFrom(far.id); assert.equal(g().of.job, old.id); assert.match(world.toasts.at(-1)![1], /러프를 열지 못했어요/);
});
test('그림을 그리는 중에는 재료를 갈아 끼우지 않는다', async () => {
  const { g, a } = await twoPictures(); world.wait.order = 30; const run = g().submitOrder(); await until(() => g().job.phase === 'ordering', '주문서'); await g().resumeFrom(a.id); assert.equal(g().request, '골목'); assert.match(world.toasts.at(-1)![1], /하던 작업이 끝나면/); await run;
});
test('막 그린 그림의 재료는 바로 고치고, 주문서를 기다리는 동안에는 보기만 한다', async () => {
  const app = await startApp(); const g = () => app.useBaeMake.getState(); const see = () => app.activeBench({ rate: 1400, usual: BAE_MEASURED, seconds: 0, fix: null, review: null, rows: world.rows }).matPane;
  g().set('request', '거실'); world.wait.order = 20; const run = g().submitOrder(); await until(() => g().job, '주문서'); assert.equal(see().edit, null); await run; assert.equal(see().edit.request, '거실');
  await g().draw(); const v = see().edit; assert.deepEqual([v.request, v.time, v.refs.length], ['거실', 'day', 0]); v.onTime('sunset'); assert.equal(g().time, 'sunset');
  app.useBaeMake.setState({ refs: [{ id: 7, src: 'data:x', note: '', img: {} }] }); assert.equal(see().edit.refs[0].fresh, true);
});
test('표시한 곳만 고친 그림에서도 처음 그림의 재료를 보고 고친다', async () => {
  const { app, g, a, bench } = await twoPictures(); await g().resumeFrom(a.id); app.useBaeMarks.getState().put(a.id, { marks: [pin('화분을 빼 줘')] });
  await app.useBaeFix.getState().go(app.fixTargetOfRecord(world.rows[0], 'blob:x')); const m = g().job; world.rows.push(doneRecord(m.id, { kind: 'edit', parentJobId: a.id, summary: { ...m.summary, edit: m.edit } }));
  assert.equal(bench(m.id).matPane.edit.request, '거실'); g().openMaterial('new'); await nap(5); assert.equal(bench(m.id).mat.desc, '거실'); await g().resumeFrom(m.id); assert.equal(g().of.job, a.id);
});
test('장소 이름을 다시 적으면 그 그림의 기록에도 남는다', async () => {
  const { app, g, a } = await twoPictures(); await g().resumeFrom(a.id); await app.namePlace(a.id, '할머니 집'); const sent = (world as any).patches; assert.deepEqual([sent.length, sent[0].id, sent[0].summary.placeName, sent[0].summary.request], [1, a.id, '할머니 집', '거실']);
  assert.equal(world.rows[0].summary.placeName, '할머니 집'); assert.equal(g().job.summary.placeName, '할머니 집'); await app.namePlace(a.id, '할머니 집'); assert.equal((world as any).patches.length, 1);
});
test('어느 그림의 재료인지 적히지 않은 예전 초안은, 보는 기록과 같으면 그 그림의 것이 된다', async () => {
  const same = doneRecord(undefined, { summary: { request: '거실', ratio: '16:9', refNotes: [], picks: [] } }); world.rows = [same];
  world.draft = { data: { v: 1, board: { notes: [1] }, kind: 'new', ratio: '16:9', request: '거실', refs: [], bases: [] }, images: {} }; const app = await startApp(); world.drawn = false; await app.readBaeDraft(); world.drawn = true;
  assert.equal(app.useBaeMake.getState().of, null); await app.baeAdoptDraft(same); assert.equal(app.useBaeMake.getState().of.job, same.id); assert.deepEqual(app.baeDraftChanges(same.id), []);
});
