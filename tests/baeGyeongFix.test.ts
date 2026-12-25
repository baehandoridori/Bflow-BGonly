/** 고치기 (설계 5.3 · 7장): 표시한 곳만 끼우기, 어느 길로 무엇을 보내나, 단추 한 번으로 끝까지. 진짜 상태 코드를 그대로 돌린다. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { insetJob } from '../src/features/bae-gyeong/state/insetJob.ts';
import { editsBefore, fixPlan, fixSummary, matJobOf, nearTier } from '../src/features/bae-gyeong/state/fixPlan.ts';
import { BAE_MEASURED } from '../src/features/bae-gyeong/make/usual.ts';
import { clearWorld, doneRecord, nap, pin, startApp, until, world } from './helpers/baeMakeRig.ts';

beforeEach(() => { clearWorld(); localStorage.clear(); localStorage.setItem('bae-gyeong.after', JSON.stringify({ noise: false, upscale: false, save: false })); });

// ── 표시한 곳만 끼우기 ──
const EDIT = { v: 1, scope: 'marks', by: 'picture', marks: [{ n: 1, kind: 'pin', x: 0.5, y: 0.5, say: '지워 줘' }], whole: '' };
const EDIT_JOB: any = { id: 'e1', summary: { edit: EDIT } };
const png = (t: string) => new Blob([t], { type: 'image/png' });
const D = { read: async () => new Uint8Array([1]), mend: async () => ({ blob: png('끼운 것'), inside: 6, outside: 0, areas: [] }), set: async () => ({ ok: true }) };
test('정상일 때와 수습할 때가 같은 길이다: 이 PC 의 두 그림으로 끼운다', async () => {
  const seen: string[] = []; const sent: any[] = [];
  const r = await insetJob({ ...D, read: async (_id, n) => { seen.push(n); return new Uint8Array([1]); }, set: async (c) => { sent.push(c); } }, EDIT_JOB);
  assert.deepEqual(seen.sort(), ['gpt.png', 'source.png']); assert.deepEqual([sent[0].jobId, sent[0].variant, sent[0].inset], ['e1', { alt: true, noise: false }, { on: true, inside: 6, outside: 0 }]);
  assert.deepEqual([r.inside, r.outside, await r.blob.text()], [6, 0, '끼운 것']);
});
test('노이즈를 뺀 그림이었으면 조각도 빼서 끼운다', async () => {
  let n = 0; const clean = async (b: Blob) => { n++; return b; };
  await insetJob({ ...D, clean }, EDIT_JOB); assert.equal(n, 0); await insetJob({ ...D, clean }, { ...EDIT_JOB, summary: { edit: { ...EDIT, clean: true } } }); assert.equal(n, 1);
});
test('원본이 이 PC 에 없거나 저장하지 못하면 까닭을 말한다', async () => {
  await assert.rejects(insetJob({ ...D, read: async () => null }, EDIT_JOB), /만든 PC 에서 열면 표시한 곳만 이어 붙여요/);
  await assert.rejects(insetJob({ ...D, set: async () => ({ ok: false, message: '디스크가 꽉 찼어요.' }) }, EDIT_JOB), /디스크가 꽉 찼어요/);
});

// ── 계획: 화면에 보이는 것과 단추가 하는 일이 같은 셈에서 나온다 ──
const ask = (o: object = {}): any => ({ pic: 'order', marks: [pin('빨갛게')], whole: '', changed: [], first: 'marks', picked: null, ...o });
const TIME = { field: 'time', text: '시간대: 낮 → 밤', name: '시간대', from: '낮', to: '밤' }; const DESC = { field: 'request', text: '설명', name: '설명' };
test('고치기 한 번의 계획', () => {
  const go = (o?: object) => { const p = fixPlan(ask(o)); return [p.scope, p.route.by, p.route.carry, p.ready.label]; };
  assert.deepEqual(go(), ['marks', 'picture', null, '1곳 고쳐 그리기']);
  assert.deepEqual(go({ whole: '밝게' }), ['all', 'picture', null, '전체 다시 그리기']);
  assert.deepEqual(go({ changed: [TIME] }), ['all', 'picture', null, '전체 다시 그리기']);
  assert.deepEqual(go({ changed: [DESC] }), ['all', 'order', null, '전체 다시 그리기']);
  assert.deepEqual(go({ changed: [DESC], pic: 'mended' }), ['all', 'order', 'orders', '전체 다시 그리기']);
  assert.deepEqual(go({ changed: [DESC], picked: 'marks' }), ['marks', 'picture', null, '1곳 고쳐 그리기']);
});
test('그림을 보고 고친 그림의 재료는 부모의 것이다. 재료가 그 그림의 것으로 바뀌어 있으면 거기서 멈춘다', () => {
  const by = new Map([{ id: 'a' }, { id: 'm', parentJobId: 'a', edit: EDIT }, { id: 'm2', parentJobId: 'm', edit: { ...EDIT, whole: '밝게' } }, { id: 'o', parentJobId: 'm', edit: { ...EDIT, by: 'order' } }].map(({ id, parentJobId = null, edit }: any) => [id, { id, parentJobId, summary: edit ? { edit } : {} }]));
  const find = (id: string): any => by.get(id);
  assert.equal(matJobOf('m2', null, find), 'a'); assert.equal(matJobOf('m2', 'm', find), 'm'); assert.equal(matJobOf('o', 'a', find), 'o'); assert.equal(matJobOf('a', 'zz', find), 'a');
  assert.deepEqual(editsBefore('m2', find).map((e) => e.whole), ['', '밝게']); assert.deepEqual(editsBefore('o', find), []);
  by.get('a').summary = { edit: EDIT }; by.get('a').parentJobId = 'm2'; assert.equal(typeof matJobOf('m2', null, find), 'string');   // 돌고 도는 기록에서도 멈춘다
});
test('고친 그림의 기록에는 무엇을 그린 그림인지가 남고, 바꾼 것만 바뀐다', () => {
  const base: any = { request: '거실', ratio: '16:9', place: 'interior', time: 'day', timeLabel: '낮', placeName: '한솔네', refNotes: ['소파'], picks: ['L2'], edit: EDIT, from: { bases: ['x'], refs: [] } };
  assert.deepEqual(fixSummary(base, { label: '거실', size: [2048, 1152], tier: 'm', refs: [] }), { request: '거실', ratio: '16:9', place: 'interior', time: 'day', timeLabel: '낮', placeName: '한솔네', placeKept: true, size: [2048, 1152], tier: 'm', refNotes: [], from: { bases: [], refs: [] } });
  const night = fixSummary(base, { label: '거실', size: [2048, 1152], tier: 'm', time: { id: 'night', label: '밤' }, refs: [{ note: '이 등처럼', jobId: 'r1' }] });
  assert.deepEqual([night.time, night.timeLabel, night.refNotes, night.from], ['night', '밤', ['이 등처럼'], { bases: [], refs: ['r1'] }]);
  assert.equal(fixSummary({}, { label: '복도.png', size: [2048, 1152], tier: 'm', refs: [] }).source, '복도.png');
  assert.deepEqual([nearTier(2048, 1152), nearTier(1152, 2048), nearTier(3840, 2160), nearTier(1600, 900)], ['m', 'm', 'x', 's']);
});

// ── 단추 한 번 ──
async function drawnApp() {
  const app = await startApp(); const make = app.useBaeMake;
  make.getState().set('request', '거실'); await make.getState().submitOrder(); await make.getState().draw();
  const was = make.getState().job; assert.equal(was.phase, 'done'); world.calls.length = 0; world.toasts.length = 0; world.kits.length = 0;
  const put = (p: object, pic = was.id) => app.useBaeMarks.getState().put(pic, p); const go = (hook?: object) => app.useBaeFix.getState().go(app.fixTargetOfActive(make.getState().job), hook);
  return { app, make, was, put, go, fix: app.useBaeFix };
}
const says = (app: any, pic: string) => app.marksOf(app.useBaeMarks.getState().books, pic).map((m: { say: string }) => m.say);
const did = () => world.calls.map((c) => c[0]);

test('단추 한 번에 지금 그림을 보고 그리고, 표시한 곳만 끼운 뒤에 다 됐다고 한다', async () => {
  const { app, make, was, put, go } = await drawnApp(); put({ marks: [pin('화분을 빼 줘')] }); world.wait.mend = 30;
  const run = go(); await until(() => make.getState().job.finishing, '이어 붙이기'); assert.equal(make.getState().job.phase, 'drawing'); assert.equal(make.getState().job.result, null); await run;
  const { job } = make.getState(); assert.deepEqual(did(), ['edit']); assert.deepEqual([job.kind, job.parentJobId, job.phase], ['edit', was.id, 'done']);
  assert.deepEqual(world.sets.map((s) => [s.jobId, s.variant.alt, s.inset]), [[job.id, true, { on: true, inside: 8.2, outside: 0 }]]);
  assert.deepEqual([job.result.variant, job.result.inset, job.result.heard], [{ alt: true, noise: false }, { inside: 8.2, outside: 0 }, '그렇게 알아들었어요.']);
  assert.deepEqual(says(app, was.id), []); assert.equal(world.lastEdit.parentJobId, was.id); assert.equal(world.lastEdit.summary.request, '거실'); assert.deepEqual(world.lastEdit.size, [2048, 1152]);
  assert.deepEqual(world.lastEdit.note, { clean: 'data:image/jpeg;base64,AA', marked: 'data:image/jpeg;base64,BB', lines: [{ n: 1, say: '화분을 빼 줘' }], whole: '' });
});
test('고쳐 그리지 못하면 앞 그림으로 돌아오고 찍은 것과 까닭이 남는다. 저절로 다시 부르지 않는다', async () => {
  const { app, make, was, put, go } = await drawnApp(); put({ marks: [pin('화분을 빼 줘')] }); world.fail.edit = '그림 모델이 답하지 않았어요.';
  await go(); assert.deepEqual(did(), ['edit']); assert.equal(make.getState().job.id, was.id); assert.deepEqual(make.getState().fixFail, { id: was.id, text: '그림 모델이 답하지 않았어요.' }); assert.deepEqual(says(app, was.id), ['화분을 빼 줘']);
  world.fail.edit = undefined; await go(); assert.equal(make.getState().fixFail, null); assert.equal(make.getState().job.kind, 'edit');
});
test('그만두면 고치기 통로로 말하고 앞 그림으로 돌아온다', async () => {
  const { app, make, was, put, go } = await drawnApp(); put({ marks: [pin('화분을 빼 줘')] }); world.wait.edit = 40;
  const run = go(); await until(() => make.getState().job.kind === 'edit', '그리기'); const { id } = make.getState().job; await make.getState().stop(); await run;
  assert.deepEqual(world.aborts, [id]); assert.equal(make.getState().job.id, was.id); assert.equal(make.getState().fixFail, null); assert.deepEqual(says(app, was.id), ['화분을 빼 줘']); assert.match(world.toasts.at(-1)![1], /그만뒀어요/);
});
test('두 번 눌러도, 다른 그림을 그리는 중이어도 돈은 한 번만 쓴다', async () => {
  const { make, put, go } = await drawnApp(); put({ marks: [pin('화분을 빼 줘')] }); world.wait.edit = 20; await Promise.all([go(), go()]); assert.deepEqual(did(), ['edit']);
  const { app } = await drawnApp(); world.wait.draw = 40; const mk = app.useBaeMake; await mk.getState().revise('더 밝게'); const run = mk.getState().draw(); await until(() => mk.getState().job.phase === 'drawing', '그리기'); world.calls.length = 0;
  app.useBaeMarks.getState().put('11111111-1111-4111-8111-111111111111', { marks: [pin('지워 줘')] });
  await app.useBaeFix.getState().go(app.fixTargetOfRecord(doneRecord(), null)); assert.deepEqual(did(), []); assert.match(world.toasts.at(-1)![1], /하던 작업이 끝나면/); await run; assert.ok(make);
});
test('기록에서 고치면 새 작업이 작업대에 오르고, 못 하면 그 기록으로 돌아간다', async () => {
  const app = await startApp(); const rec = doneRecord(); let on = 0; let back = 0; app.useBaeMarks.getState().put(rec.id, { marks: [pin('지워 줘')] }); world.rows = [rec];
  const go = () => app.useBaeFix.getState().go(app.fixTargetOfRecord(rec, 'blob:local'), { onStarted: () => { on++; }, onBack: () => { back++; } });
  world.fail.edit = '안 돼요.'; await go(); assert.deepEqual([on, back, app.useBaeMake.getState().job], [1, 1, null]); assert.equal(app.useBaeMake.getState().fixFail.id, rec.id);
  world.fail.edit = undefined; await go(); assert.deepEqual([on, back], [2, 1]); assert.equal(app.useBaeMake.getState().job.parentJobId, rec.id); assert.equal(app.useBaeMake.getState().job.fix.src, 'blob:local');
});
test('이 PC 에 원본이 없으면 미리보기로 고친다고 먼저 말하고, 그 그림을 그대로 끼우기에 쓴다', async () => {
  const app = await startApp(); const rec = doneRecord(undefined, { images: { result: 'https://x/result_1600.jpg' } }); world.noLocal = ['result.png']; world.rows = [rec];
  (globalThis as any).fetch = async () => ({ ok: true, blob: async () => new Blob(['미'], { type: 'image/jpeg' }) }); app.useBaeMarks.getState().put(rec.id, { marks: [pin('지워 줘')] });
  const t = app.fixTargetOfRecord(rec, null); assert.equal(t.away, true); assert.match(app.fixViewOf(t, { rows: [], rate: 1400, usual: BAE_MEASURED, busy: '' }).note.text, /미리보기\(긴 변 1600\)로 고쳐요/);
  await app.useBaeFix.getState().go(t); assert.deepEqual(did(), ['edit']); assert.equal(world.lastEdit.source[0], 9); assert.equal(world.lastEdit.images[0], world.lastEdit.source);
});
test('PD 를 못 불렀으면 적은 말 그대로 그렸다고 말하고, 다시 부르지 않는다', async () => {
  const { make, put, go } = await drawnApp(); put({ marks: [pin('화분을 빼 줘')] }); world.raw = true; await go();
  assert.deepEqual(did(), ['edit']); assert.match(make.getState().job.result.heard, /적은 말을 그대로 보냈어요/);
});
test('이어 붙이지 못하면 완성이라고 하지 않고, 0원으로 다시 붙인다', async () => {
  const { app, make, put, go } = await drawnApp(); put({ marks: [pin('화분을 빼 줘')] }); app.useBaeAfter.setState({ pick: { noise: false, upscale: false, save: true }, folder: '그림' }); world.fail.mend = '메모리가 모자라요.'; await go();
  const { job } = make.getState(); assert.deepEqual([job.phase, job.result.variant.alt, job.result.inset], ['done', false, null]); assert.deepEqual(world.saved, []);
  const usual = BAE_MEASURED; const look = () => app.activeBench({ rate: 1400, usual, seconds: 0, fix: null, review: null, target: null, rows: [] }).fixed; assert.equal(look().title, '아직 이어 붙이지 않은 그림이에요'); assert.match(look().why, /메모리가 모자라요/);
  world.fail.mend = undefined; world.calls.length = 0; await app.useBaeTools.getState().insetNow(job.id, job.edit); assert.deepEqual(did(), []); assert.deepEqual([make.getState().job.result.variant.alt, make.getState().job.result.inset], [true, { inside: 8.2, outside: 0 }]); assert.equal(look().title, '다 고쳤어요');
});
test('표시와 떨어진 자리에도 붙였으면, 표시 밖은 그대로라고 하지 않고 확인해 달라고 한다', async () => {
  const { app, make, put, go } = await drawnApp(); put({ marks: [pin('의자를 창가로 옮겨 줘')] }); world.apart = true; await go(); const { job } = make.getState();
  assert.deepEqual([world.sets[0].inset, job.result.inset], [{ on: true, inside: 8.2, outside: 0, apart: true }, { inside: 8.2, outside: 0, apart: true }]);
  const text = /표시에서 떨어진 곳도 바뀌었어요/; assert.match(app.activeBench({ rate: 1400, usual: BAE_MEASURED, seconds: 0, fix: null, review: null, target: null, rows: [] }).fixed.text, text);
  const rec = doneRecord(undefined, { kind: 'edit', summary: { edit: job.edit }, result: { finish: { inset: { on: true, ...job.result.inset } } } }); assert.match(app.recordBench(rec, 1400, 'blob:x', { mine: true, usual: BAE_MEASURED, rows: [rec], away: false }).fixed.text, text);
});
test('불러온 그림은 다른 그림을 보거나 다른 메뉴에 다녀와도 적은 말과 함께 남고, 고친 그림이 나오면 내려간다', async () => {
  const app = await startApp(); const fix = () => app.useBaeFix.getState(); const file = (name: string, at = 5) => app.fixTargetOfFile(new File(['x'], name, { type: 'image/jpeg', lastModified: at }));
  const t = await file('복도.jpg'); fix().openFile(t); assert.deepEqual([fix().file.key, fix().fileOn, app.fileWaits()], [t.key, true, false]);
  fix().lookFile(false); assert.equal(app.fileWaits(), false, '적은 것이 없으면 알릴 것도 없다'); app.useBaeMarks.getState().put(t.key, { marks: [pin('포스터를 빼 줘')] });
  assert.deepEqual([fix().file.key, app.fileWaits()], [t.key, true]); fix().lookFile(true); assert.equal(app.fileWaits(), false);
  assert.equal((await file('복도.jpg')).key, t.key, '같은 파일을 다시 불러도 적어 둔 것이 그대로다'); assert.notEqual((await file('복도.jpg', 6)).key, t.key); assert.notEqual((await file('교실.jpg')).key, t.key);
  (globalThis as any).fetch = async () => ({ ok: true, blob: async () => new Blob(['복'], { type: 'image/jpeg' }) });
  world.fail.edit = '그림 모델이 답하지 않았어요.'; await fix().go(t, { onStarted: () => fix().lookFile(false) }); assert.deepEqual([fix().file.key, app.fileWaits()], [t.key, true]);
  world.fail.edit = undefined; await fix().go(t); assert.equal(app.useBaeMake.getState().job.phase, 'done'); assert.deepEqual([fix().file, fix().fileOn, app.fileWaits()], [null, false, false]);
});
test("'그리기 전에 주문서 보기'를 켰으면, 빠르게 두 번 눌러도 읽기 전에 그리지 않는다", async () => {
  const { was, put, go, fix } = await drawnApp(); put({ marks: [pin('화분을 빼 줘')] }); fix.getState().setReviewFirst(true);
  await go(); await go(); assert.deepEqual([did(), fix.getState().review], [[], was.id]); await nap(500); await go(); assert.deepEqual(did(), ['edit']);
});
test('표시한 곳만과 새 그림 전체를 0원으로 오간다', async () => {
  const { app, make, put, go } = await drawnApp(); put({ marks: [pin('화분을 빼 줘')] }); await go(); world.calls.length = 0; world.sets.length = 0; const { job } = make.getState();
  await app.useBaeTools.getState().toggleInset({ jobId: job.id, variant: job.result.variant, hasLock: false }); assert.equal(make.getState().job.result.variant.alt, false); assert.deepEqual(make.getState().job.result.inset, { inside: 8.2, outside: 0 });
  await app.useBaeTools.getState().toggleInset({ jobId: job.id, variant: make.getState().job.result.variant, hasLock: false }); assert.equal(make.getState().job.result.variant.alt, true); assert.deepEqual(did(), []); assert.deepEqual(world.sets.map((s) => [s.variant.alt, s.png]), [[false, null], [true, null]]);
});
test('새로 더한 참고 그림만 보내고, 한 번 보낸 것은 다시 보내지 않는다', async () => {
  const { make, put, go } = await drawnApp(); make.setState({ refs: [{ id: 7, src: 'data:x', note: '이 소파처럼', img: {}, jobId: 'r1' }] }); put({ marks: [pin('소파를 바꿔 줘')] }); await go();
  assert.equal(world.lastEdit.images.length, 2); assert.equal(world.lastEdit.previews.refs.length, 1); assert.match(world.lastEdit.note.whole, /참고 그림 1: 이 소파처럼/); assert.equal(world.lastEdit.edit.whole, ''); assert.deepEqual(world.lastEdit.summary.from.refs, ['r1']);
  put({ marks: [pin('창문을 크게')] }, make.getState().job.id); await go(); assert.equal(world.lastEdit.images.length, 1);
});
test('참고 그림에 적은 말을 고치면 그 그림을 고친 말과 함께 한 번 더 보낸다. 지우기만 했으면 보내지 않는다', async () => {
  const app = await startApp(); const make = app.useBaeMake; const g = () => make.getState(); g().set('request', '거실'); make.setState({ refs: [{ id: 7, src: 'data:x', note: '이 소파처럼', img: {}, jobId: 'r1' }, { id: 8, src: 'data:y', note: '이 색으로', img: {} }] });
  await g().submitOrder(); await g().draw(); const was = g().job; const fresh = (id: string) => app.baeNewRefs(id).map((r: any) => r.id); assert.deepEqual(fresh(was.id), []);
  g().setRefNote(7, '이 소파의 천만'); g().setRefNote(8, ''); assert.deepEqual([fresh(was.id), app.baeDraftChanges(was.id).map((c: any) => c.text)], [[7], ['참고 그림']]);
  app.useBaeMarks.getState().put(was.id, { marks: [pin('소파를 바꿔 줘')] }); await app.useBaeFix.getState().go(app.fixTargetOfActive(was)); assert.equal(world.lastEdit.images.length, 2); assert.match(world.lastEdit.note.whole, /참고 그림 1: 이 소파의 천만/);
  assert.deepEqual([fresh(g().job.id), app.baeDraftChanges(g().job.id)], [[], []], '한 번 보낸 말은 다시 보내지 않는다');
});
test('기준 배경에 적은 말이나 자른 자리, 투시, 그림체 기준만 바꿔도 바꾼 재료로 세고 주문서부터 다시 쓴다', async () => {
  const app = await startApp(); const make = app.useBaeMake; const g = () => make.getState(); const sw = { auto: null, off: [], add: [] }; const base = { id: 3, src: 'data:b', w: 2048, h: 1152, note: '소파 쪽', parts: [], sw };
  g().set('request', '거실'); make.setState({ bases: [base], kind: 'same' }); await g().submitOrder(); await g().draw(); const was = g().job; const told = () => app.baeDraftChanges(was.id).map((c: any) => c.text); const now = (p: object) => make.setState({ bases: [{ ...base, ...p }] });
  now({ sw: { ...sw, auto: ['#ffffff'] } }); assert.deepEqual(told(), [], '색 견본은 나중에 저절로 골라진다');
  for (const p of [{ note: '창문 쪽' }, { parts: [{ x0: 0.1, y0: 0.1, x1: 0.4, y1: 0.5, name: '소파' }] }, { sw: { ...sw, add: ['#AA0000'] } }]) { now(p); assert.deepEqual(told(), ['기준 배경'], JSON.stringify(p)); } now({}); assert.deepEqual(told(), []);
  g().setPersp('1p'); assert.deepEqual(told(), ['투시']); g().setPersp('auto'); assert.deepEqual(told(), []);
  now({ note: '창문 쪽' }); world.calls.length = 0; const t = app.fixTargetOfActive(was); assert.deepEqual([app.fixViewOf(t, { rows: [], rate: 1400, usual: BAE_MEASURED, busy: '' }).go.ok, app.fixPlanOf(t).scope], [true, 'all']); await app.useBaeFix.getState().go(t);
  assert.deepEqual(did(), ['order', 'draw']); assert.deepEqual(g().job.edit.changed, ['기준 배경']); assert.deepEqual(app.baeDraftChanges(g().job.id), []);
});
test('시간대만 바꾸면 지금 그림을 보고 전체를 다시 그리고, 그 재료는 새 그림의 것이 된다', async () => {
  const { app, make, was, go } = await drawnApp(); make.getState().setTime('night'); await go(); const { job } = make.getState();
  assert.deepEqual(did(), ['edit']); assert.deepEqual([world.lastEdit.edit.scope, world.lastEdit.edit.changed], ['all', ['시간대: 낮 → 밤']]); assert.match(world.lastEdit.note.whole, /시간대를 낮에서 밤으로 바꿔 줘/); assert.equal(world.lastEdit.summary.timeLabel, '밤');
  assert.deepEqual(world.sets, []); assert.deepEqual(world.kits, [job.id]); assert.equal(make.getState().of.job, job.id); assert.deepEqual(app.baeDraftChanges(job.id), []); assert.notEqual(job.id, was.id);
});
test('러프를 바꾸면 주문서를 고치고 이어서 그린다', async () => {
  const { app, make, was, go } = await drawnApp(); (world as any).board.stroke(); app.useBaeMarks.getState().put(was.id, { marks: [pin('문을 크게')] }); await go();
  assert.deepEqual(did(), ['order', 'draw']); assert.equal(world.lastOrder.revise.text, '1번 자리: 문을 크게\n러프'); assert.equal(world.lastOrder.revise.reviewImage !== null, true); assert.deepEqual(make.getState().job.edit.changed, ['러프']); assert.equal(make.getState().job.edit.by, 'order');
});
test('말 없이 재료만 바꿨으면 바꾼 것을 말로 적어 보낸다', async () => {
  const { make, go } = await drawnApp(); make.getState().setRequest('부엌'); await go(); assert.deepEqual(did(), ['order', 'draw']); assert.equal(world.lastOrder.revise.text, '설명을 바꿨어요');
});
test('이어 고친 그림의 설명을 바꾸면 새 주문서를 쓰면서 앞서 적은 말을 이어 보낸다', async () => {
  const { app, make, put, go } = await drawnApp(); put({ marks: [pin('화분을 빼 줘')] }); await go(); make.getState().setRequest('부엌'); app.useBaeMarks.getState().put(make.getState().job.id, { whole: '밝게' }); world.calls.length = 0; await go();
  assert.deepEqual(did(), ['order', 'draw']); assert.equal(world.lastOrder.revise, null); assert.equal(world.lastOrder.prevOrder, null); assert.deepEqual(world.lastOrder.carry, ['가운데: 화분을 빼 줘 (그렇게 알아들었어요.)', '그림 전체: 밝게, 설명']);
});
test('러프까지 바꾸면 이번 말만 보내고, 앞서 적은 말은 설명에 넣을 수 있게 보여 준다', async () => {
  const { app, make, put, go } = await drawnApp(); put({ marks: [pin('화분을 빼 줘')] }); await go(); (world as any).board.stroke(); app.useBaeMarks.getState().put(make.getState().job.id, { whole: '밝게' });
  const view = () => app.fixViewOf(app.fixTargetOfActive(make.getState().job), { rows: [], rate: 1400, usual: BAE_MEASURED, busy: '' }); assert.deepEqual(view().carried, ['가운데: 화분을 빼 줘 (그렇게 알아들었어요.)']);
  app.useBaeFix.getState().carryIn(app.fixTargetOfActive(make.getState().job)); assert.match(make.getState().request, /거실\n가운데: 화분을 빼 줘/); assert.deepEqual(view().carried, []);
  world.calls.length = 0; await go(); assert.equal(world.lastOrder.revise, null); assert.deepEqual(world.lastOrder.carry, ['그림 전체: 밝게, 러프, 설명']);
});
test('그리기 전에 보기를 켜면 0원으로 먼저 보여 주고, 다시 적거나 그대로 그린다', async () => {
  const { app, was, put, go, fix } = await drawnApp(); put({ marks: [pin('화분을 빼 줘')] }); fix.getState().setReviewFirst(true); const at = () => app.fixTargetOfActive(app.useBaeMake.getState().job); const q = { rows: [], rate: 1400, usual: BAE_MEASURED, busy: '' };
  await go(); assert.deepEqual(did(), []); assert.deepEqual(app.fixViewOf(at(), q).brief, ['1번 자리: 화분을 빼 줘']); fix.getState().rewrite(); assert.equal(app.fixViewOf(at(), q).brief, null);
  await go(); await nap(500); await go(); assert.deepEqual(did(), ['edit']); assert.equal(fix.getState().review, null); assert.notEqual(app.useBaeMake.getState().job.id, was.id);
});
test('주문서부터 고칠 때 그리기 전에 보기를 켜면 주문서에서 멈추고, 다시 적기로 앞 그림에 돌아간다', async () => {
  const { app, make, was, put, go, fix } = await drawnApp(); fix.getState().setReviewFirst(true); (world as any).board.stroke(); put({ marks: [pin('문을 크게')] }); await go();
  assert.deepEqual(did(), ['order']); assert.equal(make.getState().job.phase, 'ordered'); assert.ok(!make.getState().job.going); assert.equal(make.getState().rewindFix(), was.id); assert.equal(make.getState().job.id, was.id); assert.deepEqual(says(app, was.id), ['문을 크게']);
  await go(); await make.getState().draw(); assert.equal(make.getState().job.phase, 'done'); assert.deepEqual(says(app, was.id), []);
});
test('범위를 고르면 이 PC 가 기억하고, 고른 것은 그 고치기가 끝나면 풀린다', async () => {
  const { app, make, was, put, go, fix } = await drawnApp(); put({ marks: [pin('화분을 빼 줘')], whole: '밝게' }); const plan = () => app.fixPlanOf(app.fixTargetOfActive(make.getState().job));
  assert.equal(plan().scope, 'all'); fix.getState().pick(was.id, 'marks'); assert.equal(plan().scope, 'marks'); assert.match(plan().warn, /전체에 할 말은 이번에 쓰지 않아요/); assert.equal(localStorage.getItem('bae-gyeong.scope'), '"marks"');
  await go(); assert.equal(world.lastEdit.edit.whole, ''); assert.equal(app.useBaeMarks.getState().books[was.id].whole, '밝게'); assert.deepEqual(fix.getState().picked, {});
});
test('고치는 동안의 중간 그림은 표시한 자리만 보인다', async () => {
  const { make, put, go } = await drawnApp(); put({ marks: [pin('화분을 빼 줘')] }); world.wait.edit = 60; const run = go(); await until(() => make.getState().job.kind === 'edit' && world.calls.length, '그리기'); const { id } = make.getState().job;
  for (const hear of world.listeners) { hear({ jobId: id, memo: 'reading' }); hear({ jobId: id, partial: { dataUrl: 'data:image/png;base64,AA' } }); }
  await until(() => make.getState().job.partials.length, '중간 그림'); assert.match(make.getState().job.partials[0], /^blob:/); assert.equal(make.getState().job.memo, 'reading'); await run; await nap(0);
});
test('단추 옆의 값: 표시한 곳만은 재 본 값, 재 보지 않은 크기는 더 든다고 말한다', async () => {
  const { app, make, put } = await drawnApp(); put({ marks: [pin('화분을 빼 줘')] }); const t = app.fixTargetOfActive(make.getState().job); const q = { rows: [], rate: 1400, usual: BAE_MEASURED, busy: '' };
  assert.equal(app.fixViewOf(t, q).cost, '약 90~95원보다 더 들어요'); make.getState().setQuality('high');   // 재 본 것은 '높음'이다
  assert.equal(app.fixViewOf(t, q).cost, '약 90~95원 · 25초쯤'); assert.equal(app.fixViewOf({ ...t, w: 3840, h: 2160 }, q).cost, '약 90~95원보다 더 들어요'); assert.equal(app.fixViewOf(t, { ...q, busy: '지금 그리는 그림이 끝나면 고칠 수 있어요.' }).go.ok, false);
  // 지금 그림을 보고 고친 그림의 크기는 늘 지금 그림과 같다: 크기는 주문서부터 다시 쓸 때만 고른다
  assert.deepEqual(app.fixViewOf(t, q).opts.tiers, []); app.useBaeFix.getState().pick(t.key, 'all'); assert.deepEqual(app.fixViewOf(t, q).opts.tiers, []);
  (world as any).board.stroke(); assert.equal(app.fixViewOf(t, q).opts.tiers.length > 1, true); assert.equal(app.fixViewOf(t, q).cost, '약 140~175원 · 1분쯤');
});
test('그림을 보고 고친 기록: 밑그림은 러프가 아니라 고치기 전 그림이고, 이어 붙이는 동안에는 붙이는 중이라고 한다', async () => {
  const app = await startApp(); const edit = { v: 1, scope: 'marks', by: 'picture', marks: [], whole: '' };
  const rec = doneRecord(undefined, { kind: 'edit', summary: { request: '학교 옥상', edit }, images: { result: 'https://x/r.jpg', rough: 'https://x/was.jpg', roughNotes: 'https://x/marked.jpg' } });
  const see = () => app.recordBench(rec, 1400, 'blob:x', { mine: true, usual: BAE_MEASURED, rows: [rec], away: false }); const v = see();
  assert.deepEqual([v.pic.under, v.pic.strip[0].label, v.pic.sheets[0].kind, v.mat.rough.name], ['고치기 전', '고치기 전', 'picture', '고치기 전 그림과 표시']);
  assert.match(v.fixed.why, /이어 붙이기 전에 멈췄어요/); app.useBaeTools.setState({ busy: { [rec.id]: { what: 'inset', step: '' } } });
  assert.deepEqual([see().fixed.title, see().fixed.why, see().fixed.inset.busy], ['표시한 곳만 이어 붙이는 중이에요', '', true]);
});
test('이어 붙이는 중인 그림을 기록에서 열어도 한 번만 붙인다', async () => {
  const { app, make, put, go } = await drawnApp(); put({ marks: [pin('화분을 빼 줘')] }); world.wait.mend = 30; world.sets = [];
  const run = go(); await until(() => make.getState().job.finishing === '이어 붙이는 중', '이어 붙이기'); const { id, edit } = make.getState().job;
  await app.useBaeTools.getState().insetNow(id, edit); await run; assert.equal(world.sets.length, 1); assert.equal(make.getState().job.phase, 'done');
});
test('한 건 보기: 고친 그림에는 짚은 곳과 적은 말, 바꾼 재료, PD 가 알아들은 말이 나온다', async () => {
  const app = await startApp(); const see = (r: any) => app.jobViewProps(r, 1400, null, {}); const marks = [{ n: 1, kind: 'pin', x: 0.3, y: 0.4, say: '간판을 지워 줘' }, { n: 2, kind: 'loop', x: 0.7, y: 0.5, r: 0.1, say: '', keep: true }];
  const edit = { v: 1, scope: 'marks', by: 'picture', marks, whole: '조금 더 밝게', changed: ['시간대를 노을로'], heard: '간판 하나를 지워요.' };
  const inset = (on: boolean) => ({ w: 2048, h: 1152, finish: { inset: { on, inside: 6, outside: 0 } } });
  const v = see(doneRecord(undefined, { kind: 'edit', result: inset(true), summary: { request: '옥상', edit }, images: { result: 'https://x/r.jpg', roughNotes: 'https://x/m.jpg' }, pd: { prompt: 'EDIT', notesKo: ['간판 하나를 지워요.'] } }));
  assert.deepEqual([v.fix.title, v.fix.marks.map((m: any) => [m.id, m.say, !!m.keep]), v.fix.whole, v.fix.changed, v.fix.heard], ['표시한 곳만 고쳤어요', [['e1', '간판을 지워 줘', false], ['e2', '', true]], '조금 더 밝게', ['시간대를 노을로'], '간판 하나를 지워요.']);
  // 알아들은 말은 한 번만 (PD 메모로 또 적지 않는다). 새 주문서가 없으니 PD 글 칸에는 그림 모델에게 보낸 글뿐이다. 참고 그림이 없으면 그 묶음도 없다
  assert.deepEqual([v.pd.summary, v.pd.notes, v.pd.prompt, v.orderPane, v.mat.refMax, v.mat.refsLabel], ['', [], 'EDIT', null, 0, '참고']);
  const o = see(doneRecord(undefined, { summary: { request: '옥상', edit: { ...edit, scope: 'all', by: 'order' } } })); assert.equal(o.fix.title, '그림 전체를 다시 그렸어요'); assert.ok(o.orderPane.summary);
  assert.equal(see(doneRecord()).fix, null); assert.equal(see(doneRecord(undefined, { kind: 'edit', result: inset(false), summary: { edit } })).fix.title, '새로 그린 그림 전체를 보고 있어요', '바꿔 볼 수 있다: 지금 보이는 것을 말한다');
});
test('한 건 보기: 표시한 곳만 이어 붙이기 전이면 고쳤다고 하지 않고, 저장하거나 이어 만들 수 없다. 원본이 있는 PC 에서는 여기서 붙인다', async () => {
  const app = await startApp(); const no = () => undefined; const DO = ['onSave', 'onSaveAs', 'onNoise', 'onLock', 'onUpscale', 'onUseBase', 'onLayers', 'onAngle']; const did = (v: any) => DO.filter((k) => v[k]);
  const all = { backLabel: '기록으로', onBack: no, review: null, saves: { fhd: [1920, 1080], side: true }, ...Object.fromEntries(DO.map((k) => [k, no])) }; const edit = { v: 1, scope: 'marks', by: 'picture', marks: [{ n: 1, kind: 'pin', x: 0.3, y: 0.4, say: '간판을 지워 줘' }], whole: '' };
  const rec = (finish?: object) => doneRecord('h', { kind: 'edit', summary: { request: '옥상', edit }, images: { result: 'https://x/r.jpg' }, result: { w: 2048, h: 1152, ...(finish ? { finish } : {}) } }); const see = (r: any, away = false) => app.jobViewProps(r, 1400, away ? null : 'blob:local', { ...all, away });
  const v = see(rec()); assert.deepEqual([v.half.title, v.half.text, !!v.half.inset], ['아직 이어 붙이지 않은 그림이에요', '새로 그린 그림 전체가 보여요. 표시 밖도 조금 달라요.', true]); assert.deepEqual([did(v), !!v.saves, v.result.tools, v.fix.title, v.backLabel], [[], false, null, '아직 이어 붙이지 않았어요', '기록으로']);
  const far = see(rec(), true).half; assert.deepEqual([far.why, far.inset], ['이 PC 에 원본이 없어요. 만든 PC 에서 열면 표시한 곳만 이어 붙여요.', null]);
  const ok = see(rec({ inset: { on: true, inside: 6, outside: 0 } })); assert.deepEqual([ok.half, did(ok), ok.fix.title], [null, DO, '표시한 곳만 고쳤어요']); assert.ok(ok.result.tools && ok.saves); assert.equal(see(doneRecord()).half, null);
});
test('팀 기록에서 연 내 예전 그림도 이어 붙이면 그 줄이 바로 다 된 그림이 된다 (내 목록에는 없는 그림)', async () => {
  const app = await startApp(); const edit = { v: 1, scope: 'marks', by: 'picture', marks: [{ n: 1, kind: 'pin', x: 0.3, y: 0.4, say: '간판을 지워 줘' }], whole: '' }; app.useBaeTeam.setState({ rows: [doneRecord('old', { kind: 'edit', summary: { edit } })] });
  await app.useBaeTools.getState().insetNow('old', edit); assert.deepEqual(app.useBaeTeam.getState().rows[0].result.finish.inset, { on: true, inside: 8.2, outside: 0 });
});
