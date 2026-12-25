/** BAE경 만들기의 흐름: 진짜 상태 코드를 그대로 돌려, 중간에 그만두거나 · 다른 일을 하거나 · 앱을 껐다 켰을 때를 본다. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearWorld, doneRecord, nap, pin, startApp, until, world } from './helpers/baeMakeRig.ts';
import { BAE_MEASURED } from '../src/features/bae-gyeong/make/usual.ts';

beforeEach(() => { clearWorld(); localStorage.clear(); localStorage.setItem('bae-gyeong.after', JSON.stringify({ noise: false, upscale: false, save: false })); });
/** 그림 한 장을 다 그린 앱 */
async function drawnApp() {
  const app = await startApp(); const make = app.useBaeMake;
  make.getState().set('request', '거실'); await make.getState().submitOrder(); await make.getState().draw();
  assert.equal(make.getState().job.phase, 'done'); world.calls.length = 0; world.toasts.length = 0;
  return { app, make, was: make.getState().job, marks: app.useBaeMarks };
}
const says = (app: any, pic: string) => app.marksOf(app.useBaeMarks.getState().books, pic).map((m: { say: string }) => m.say);

test('고쳐 그리기를 준비하는 동안 그만두면 PD 도 그림도 부르지 않고 앞 그림으로 돌아간다', async () => {
  const { make, was } = await drawnApp(); world.wait.thumbs = 40;
  const run = make.getState().fixByOrder({ marks: [pin('빨갛게')], whole: '', src: was.result.url });
  await until(() => make.getState().job?.going, '고치기 시작'); await make.getState().stop(); await run;
  assert.deepEqual(world.calls, []); assert.equal(make.getState().job.id, was.id); assert.equal(make.getState().job.phase, 'done');
  assert.equal(make.getState().fixFail, null); assert.deepEqual(world.toasts, [['toast', '그만뒀어요.']]);
});
test('기록에서 고쳐 그리기를 준비하는 동안 그만두어도 같다', async () => {
  const { useBaeMake: make } = await startApp(); world.wait.prepare = 40; let back = 0;
  const run = make.getState().fixByOrder({ marks: [pin('빨갛게')], whole: '', src: 'blob:x', rec: doneRecord(), onBack: () => { back++; } });
  await until(() => make.getState().job?.going, '고치기 시작'); await make.getState().stop(); await run;
  assert.deepEqual(world.calls, []); assert.equal(make.getState().job, null); assert.equal(back, 1);
});

test('저절로 이어 그릴 때는 열어 둔 창도 접어 둔 작업도 그대로 둔다', async () => {
  const { useBaeMake: make } = await startApp(); make.getState().setAutoDraw(true); world.wait.order = 30; world.wait.draw = 30;
  const run = make.getState().submitOrder(); await until(() => make.getState().job?.phase === 'ordering', '주문서'); make.setState({ win: 'denoise', makingBig: false });
  await until(() => make.getState().job?.phase === 'drawing', '그리기'); assert.equal(make.getState().win, 'denoise'); assert.equal(make.getState().makingBig, false); await run;
});

test('앱을 켜고 맨 처음 하는 일이 기록 고치기여도 중간 그림이 온다', async () => {
  world.listeners.clear(); const { useBaeMake: make } = await startApp(); world.wait.draw = 60;
  const run = make.getState().fixByOrder({ marks: [pin('빨갛게')], whole: '', src: 'blob:x', rec: doneRecord() });
  await until(() => make.getState().job?.phase === 'drawing', '그리기'); const { id } = make.getState().job;
  for (const hear of world.listeners) hear({ jobId: id, partial: { dataUrl: 'data:p1' } });
  assert.deepEqual(make.getState().job.partials, ['data:p1']); await run;
});

test('주문서를 쓰는 중에 그만두어도 러프에 찍어 둔 것은 다음 주문서로 이어진다', async () => {
  const app = await startApp(); const make = app.useBaeMake; world.wait.order = 30;
  const run = make.getState().submitOrder(); await until(() => make.getState().job?.phase === 'ordering', '주문서');
  app.useBaeMarks.getState().put(make.getState().job.id, { marks: [pin('문을 크게')] }); await make.getState().stop(); await run; assert.equal(make.getState().job, null);
  world.wait.order = 0; await make.getState().submitOrder(); assert.deepEqual(says(app, make.getState().job.id), ['문을 크게']);
});
test('그리는 중에 앱을 꺼도 찍어 둔 것은 다시 켠 뒤의 주문서로 이어지고, 새 배경으로 시작하면 이어지지 않는다', async () => {
  const one = await startApp(); await one.useBaeMake.getState().submitOrder(); world.wait.draw = 2600; const run = one.useBaeMake.getState().draw();
  await until(() => one.useBaeMake.getState().job.phase === 'drawing', '그리기'); const lost = one.useBaeMake.getState().job.id;
  one.useBaeMarks.getState().put(lost, { marks: [pin('창문을 크게')] }); await until(() => world.draft?.data?.marks?.[lost], '초안 저장');
  const two = await startApp(); await two.readBaeDraft(); await two.useBaeMake.getState().submitOrder(); assert.deepEqual(says(two, two.useBaeMake.getState().job.id), ['창문을 크게']);
  const three = await startApp(); await three.readBaeDraft(); three.useBaeMake.getState().openMaterial('new'); await three.useBaeMake.getState().submitOrder(); assert.deepEqual(says(three, three.useBaeMake.getState().job.id), []);
  await run;
});
test('그리지 못한 그림의 주문서를 말로 고치면 찍어 둔 것도 새 작업으로 따라간다', async () => {
  const app = await startApp(); const make = app.useBaeMake; await make.getState().submitOrder(); world.fail.draw = '서버가 바빠요'; await make.getState().draw();
  const old = make.getState().job; assert.equal(old.phase, 'failed'); app.useBaeMarks.getState().put(old.id, { marks: [pin('문을 크게')] });
  await make.getState().revise('더 밝게'); assert.notEqual(make.getState().job.id, old.id); assert.deepEqual(says(app, make.getState().job.id), ['문을 크게']);
});
test('고친 그림이 나오면 보낸 것만 지우고, 그리는 사이 앞 그림에 새로 적은 것은 남긴다', async () => {
  const { app, make, was, marks } = await drawnApp(); const a = pin('빨갛게'); const b = pin('의자를 지워 줘'); marks.getState().put(was.id, { marks: [a, b], whole: '전체를 밝게' }); world.wait.draw = 40;
  const run = make.getState().fixByOrder({ marks: [a, b], whole: '전체를 밝게', src: was.result.url }); await until(() => make.getState().job?.phase === 'drawing', '그리기');
  marks.getState().put(was.id, { marks: [a, { ...b, say: '의자를 옮겨 줘' }, pin('창문을 크게')] }); await run;
  assert.equal(make.getState().job.phase, 'done'); assert.deepEqual(says(app, was.id), ['의자를 옮겨 줘', '창문을 크게']); assert.equal(marks.getState().books[was.id].whole, '');
});

test('지금 재료가 그 그림의 것이 아니면 기록의 주문서 고치기가 눌리지 않고, 이어받으면 눌린다', async () => {
  const app = await startApp(); const usual = BAE_MEASURED; const rec = doneRecord(undefined, { images: { rough: 'https://x/rough.jpg' } }); world.rows = [rec];
  const revise = () => app.recordBench(rec, 1400, 'blob:x', { mine: true, usual, rows: [rec], away: false, edit: { onStarted() {}, usual } }).orderPane.revise;
  assert.equal(revise().blocked, true); assert.match(revise().note.text, /이 재료로 이어서/); await app.useBaeMake.getState().resumeFrom(rec.id); assert.deepEqual([revise().blocked, revise().note], [false, null]);
});

test('고치는 사이 재료가 바뀌면 그리지 않고 주문서에서 멈춘다', async () => {
  const { app, make, was } = await drawnApp(); world.wait.order = 30;
  const run = make.getState().fixByOrder({ marks: [pin('빨갛게')], whole: '', src: was.result.url }); await until(() => make.getState().job?.phase === 'revising', '주문서 고치기');
  make.getState().setRequest('부엌'); await run; const { job } = make.getState();
  assert.deepEqual(world.calls.map((c) => c[0]), ['order']); assert.equal(job.phase, 'ordered'); assert.ok(!job.going); assert.equal(app.baeOrderStale(), true);
  assert.match(world.toasts.at(-1)![1], /재료가 바뀌었어요/);
});

test('보낼 그림을 준비하지 못하면 알리고, 하는 중에 갇히지 않는다', async () => {
  const { app, make, was } = await drawnApp(); world.fail.list = true;
  await make.getState().fixByOrder({ marks: [pin('빨갛게')], whole: '', src: was.result.url }); const { job } = make.getState();
  assert.deepEqual(world.calls.map((c) => c[0]), ['order']); assert.ok(!app.baeWorking(job)); assert.equal(job.phase, 'ordered'); assert.match(world.toasts.at(-1)![1], /보낼 이미지를 준비하지 못했어요/);
});
test('주문서를 고치지 못해 앞 그림으로 돌아갈 때, 그사이 다듬은 결과가 그대로 있다', async () => {
  const { app, make, was } = await drawnApp(); world.wait.order = 30; world.fail.order = 'PD가 답하지 않았어요';
  const run = make.getState().fixByOrder({ marks: [pin('빨갛게')], whole: '', src: was.result.url }); await until(() => make.getState().job?.phase === 'revising', '주문서 고치기');
  app.baeSetActiveResult(was.id, { url: 'blob:clean', variant: { alt: false, noise: true } }); await run;
  assert.equal(make.getState().job.id, was.id); assert.equal(make.getState().job.result.url, 'blob:clean'); assert.equal(make.getState().job.result.variant.noise, true);
});

const PNG = () => new Blob(['x'], { type: 'image/png' });
test('손으로 4K 를 키우는 중이면 이어서 하는 4K 는 기다렸다가 하고, 보고 있던 창의 그림은 그대로다', async () => {
  const { useBaeUpscale: up } = await startApp(); world.wait.up = 40;
  await up.getState().open({ blob: PNG(), label: '내가 고른 그림', ratio: '16:9' }); const mine = up.getState().run(); await nap(5);
  const id = await up.getState().runQuiet({ blob: PNG(), label: '거실', parentJobId: 'p1', ratio: '16:9' }); await mine;
  assert.equal(typeof id, 'string'); assert.deepEqual(world.tools, ['내가 고른 그림', '거실']); assert.equal(up.getState().up.label, '내가 고른 그림'); assert.equal(up.getState().up.phase, 'done');
});
test('이어서 4K 를 키우는 동안 창에서 다른 그림을 키우려 하면 기다리라고 한다', async () => {
  const { useBaeUpscale: up, baeUpParent } = await startApp(); world.wait.up = 40;
  const quiet = up.getState().runQuiet({ blob: PNG(), label: '거실', parentJobId: 'p1', ratio: '16:9' }); await until(() => baeUpParent(up.getState()) === 'p1', '이어서 키우기'); assert.equal(up.getState().up, null);
  await up.getState().open({ blob: PNG(), label: '내가 고른 그림', ratio: '16:9' }); await up.getState().run(); assert.equal(up.getState().up.phase, 'ready'); assert.match(world.toasts.at(-1)![1], /지금 키우는 그림이 끝나면/);
  await quiet; assert.equal(baeUpParent(up.getState()), null); await up.getState().run(); assert.equal(up.getState().up.phase, 'done');
});

test('저장하지 못한 까닭은 메인이 쓴 말만 보이고, 폴더를 다시 고르면 저장만 이어서 한다', async () => {
  const { useBaeAfter: after } = await startApp(); after.setState({ pick: { noise: false, upscale: false, save: true } }); world.fail.save = "Error invoking remote method 'bae:save-auto': Error: 저장할 폴더를 찾지 못했어요. 폴더를 다시 골라 주세요.";
  await after.getState().start({ jobId: 'j1', title: '거실', w: 2048, h: 1152, ratio: '16:9', variant: { alt: false, noise: false }, hasLock: false, scope: null });
  assert.equal(after.getState().at.j1.failed.message, '저장할 폴더를 찾지 못했어요. 폴더를 다시 골라 주세요.');
  world.fail.save = undefined; await after.getState().saveAgain('j1'); const at = after.getState().at.j1;
  assert.equal(at.failed, null); assert.deepEqual(at.done, ['save']); assert.deepEqual(world.saved, [at.file]);
});

test('시험 틀: 새로 켠 앱이 있으면 앞에 켠 앱은 멈춘다 (늦은 초안 저장이 다음 시험을 덮지 않는다)', async () => {
  const before = await startApp(); await before.readBaeDraft(); before.useBaeMarks.getState().put('앞', { whole: '앞 시험의 것' }); await nap(1); before.scheduleDraftSave(20); await startApp(); await nap(60); assert.equal(world.draft, null);
});
test('초안을 저장하는 사이 바뀐 것도 이어서 저장된다', async () => {
  const app = await startApp(); await app.readBaeDraft(); world.wait.draftSave = 40; const { put } = app.useBaeMarks.getState();
  put('p', { whole: '하나' }); await nap(1); app.scheduleDraftSave(0); await nap(15); put('p', { whole: '둘' }); await nap(1); app.scheduleDraftSave(0); await nap(140);
  assert.equal(world.draft.data.marks.p.whole, '둘');
});
