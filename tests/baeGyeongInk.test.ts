/** BAE경 그려서 알려 주기 (설계 5.4): 그린 자리를 감싼 고리와, 그린 것이 있을 때 가는 길. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { inkLoop } from '../src/shared/bae/edit/ink.ts';
import { markCells, type MendGrid } from '../src/shared/bae/edit/mendGrid.ts';
import { baeEditCarry, fixRoute } from '../src/shared/bae/edit/route.ts';
import { editRecord, fixCount, marksText, type BaeMark } from '../src/shared/bae/edit/marks.ts';
import { useBaeMarks } from '../src/features/bae-gyeong/state/useBaeMarks.ts';
import { clearWorld, pin, startApp, until, world } from './helpers/baeMakeRig.ts';

const box = (g: MendGrid, list: [number, number, number, number][]) => { const p = new Uint8Array(g.w * g.h); for (const [x0, y0, x1, y1] of list) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) p[y * g.w + x] = 1; return p; };
const inside = (l: [number, number][], g: MendGrid) => markCells({ n: 1, kind: 'ink', x: 0, y: 0, pts: l, say: '' }, g);
const BIG: MendGrid = { w: 400, h: 225 };

test('그린 것을 감싼 고리', () => {
  const g = { w: 40, h: 20 }; const l = inkLoop(box(g, [[10, 5, 20, 9]]), g)!; const xs = l.map((q) => q[0]); const ys = l.map((q) => q[1]); assert.ok(l.length <= 40);
  assert.ok(Math.min(...xs) <= 10 / 40 && Math.max(...xs) >= 20 / 40 && Math.min(...ys) <= 5 / 20 && Math.max(...ys) >= 9 / 20); assert.ok(Math.min(...xs) >= 8 / 40 && Math.max(...xs) <= 22 / 40);
});
test('아무것도 안 그렸으면 고칠 곳이 늘지 않는다', () => { assert.equal(inkLoop(new Uint8Array(800), { w: 40, h: 20 }), null); });
test('칠한 칸은 모두 고리 안에 든다', () => {
  const thin = new Uint8Array(BIG.w * BIG.h); for (let i = 0; i < 200; i++) thin[(20 + Math.round(60 + 55 * Math.sin(i / 9))) * 400 + 60 + i] = 1;   // 구불구불한 한 획
  for (const p of [box(BIG, [[0, 0, 30, 20]]), box(BIG, [[380, 200, 400, 225]]), box(BIG, [[100, 100, 101, 101]]), thin]) { const on = inside(inkLoop(p, BIG)!, BIG); assert.ok(p.every((v, i) => !v || on[i])); }
});
test('떨어진 두 곳에 그리면 사이를 통째로 감싸지 않는다', () => {
  const p = box(BIG, [[20, 30, 60, 80], [330, 140, 370, 200]]); const l = inkLoop(p, BIG)!; const on = inside(l, BIG); assert.ok(p.every((v, i) => !v || on[i])); assert.ok(l.length <= 40);
  let mid = 0; for (let y = 0; y < 225; y++) for (let x = 80; x < 310; x++) mid += on[y * 400 + x]; assert.ok(mid < 230 * 225 * 0.08, `사이의 ${mid}칸`);
});
test('점 마흔 개로 따라갈 수 없는 획도 그림 전체를 감싸지는 않는다', () => {
  const p = new Uint8Array(BIG.w * BIG.h); for (let x = 60; x < 340; x++) for (let y = 0; y < 225; y++) if (Math.abs(y - (110 + 40 * Math.sin(x / 7))) < 4) p[y * 400 + x] = 1;
  const l = inkLoop(p, BIG)!; const on = inside(l, BIG); assert.ok(l.length <= 40 && p.every((v, i) => !v || on[i])); assert.ok(on.reduce((n, v) => n + v, 0) < 400 * 225 * 0.5);
});
test('테두리만 그린 네모의 안쪽도 그린 자리다', () => { const p = box(BIG, [[100, 50, 200, 52], [100, 148, 200, 150], [100, 50, 102, 150], [198, 50, 200, 150]]); assert.equal(inside(inkLoop(p, BIG)!, BIG)[100 * 400 + 150], 1); });
test('그린 것이 있으면 전체여도 지금 그림을 보고 그린다', () => { assert.equal(fixRoute('order', { scope: 'all', ink: true, changed: [] }).by, 'picture'); });

// ── 그린 것과 그 표시 ──
const PNG = 'data:image/png;base64,iVBORw0KGgo='; const ink = (more: Partial<BaeMark> = {}): BaeMark => ({ id: 'k1', kind: 'ink', x: 0.3, y: 0.2, pts: [[0.3, 0.2], [0.5, 0.2], [0.4, 0.5]], say: '그린 대로', ...more });
const DRAWN = { paint: PNG, notes: null, items: [] }; const put = (p: object) => useBaeMarks.getState().put('a', p as never); const book = () => useBaeMarks.getState().books.a;
test('말을 지워도 그린 것은 보낸다. 그린 자리도 고칠 곳 하나다', () => {
  assert.equal(marksText([pin('빨갛게') as BaeMark, ink({ say: ' ' })], ''), '1번 자리: 빨갛게\n2번 자리: 그린 대로'); assert.equal(fixCount([ink({ say: '' })]), 1);
  assert.deepEqual(editRecord({ scope: 'marks', by: 'picture', marks: [ink({ say: '' })], whole: '' }).marks.map((m) => [m.n, m.kind, m.say]), [[1, 'ink', '그린 대로']]);
});
test('표시를 지우면 그린 것도 가고, 다른 것을 고쳐도 그린 것은 남는다', () => {
  useBaeMarks.setState({ books: {} }); put({ marks: [ink()], ink: DRAWN }); put({ whole: '밝게' }); assert.equal(book().ink?.paint, PNG); put({ marks: [ink({ say: '빨간 우산' })] }); assert.equal(book().ink?.paint, PNG);
  put({ marks: [] }); assert.deepEqual([book().ink, book().whole], [undefined, '밝게']);
});
test('보낸 것을 지울 때 그린 것도 함께 지운다. 그리는 사이에 새로 그렸으면 남는다', () => {
  useBaeMarks.setState({ books: {} }); put({ marks: [ink()], ink: DRAWN }); useBaeMarks.getState().spend('a', { marks: [ink()], whole: '', ink: DRAWN }); assert.equal(book(), undefined);
  put({ marks: [ink()], ink: DRAWN }); const sent = { marks: [ink()], whole: '', ink: DRAWN }; put({ marks: [ink()], ink: { ...DRAWN, notes: PNG } }); useBaeMarks.getState().spend('a', sent); assert.equal(book().ink?.notes, PNG, '자리와 말이 같아도 그림이 다르면 새로 할 일이다');
});
test('초안에서 되살릴 때 그린 것과 표시는 함께 오거나 함께 빠진다', () => {
  const back = (v: object) => { useBaeMarks.setState({ books: {} }); useBaeMarks.getState().restore({ a: { at: 1, whole: '밝게', marks: [ink()], ...v } }); return [book().marks.length, !!book().ink]; };
  assert.deepEqual(back({ ink: DRAWN }), [1, true]); assert.deepEqual(back({}), [0, false]); assert.deepEqual(back({ ink: { paint: 'https://x/a.png', notes: 3, items: 'x' } }), [0, false]); assert.deepEqual(back({ marks: [], ink: DRAWN }), [0, false]);
});

// ── 보내기 ──
async function drawn() {
  clearWorld(); localStorage.clear(); localStorage.setItem('bae-gyeong.after', JSON.stringify({ noise: false, upscale: false, save: false }));
  const app = await startApp(); app.useBaeMake.setState({ request: '거실' }); await app.useBaeMake.getState().submitOrder(); await app.useBaeMake.getState().draw(); const was = app.useBaeMake.getState().job; world.calls = [];
  return { app, was, put: (p: object) => app.useBaeMarks.getState().put(was.id, p), go: () => app.useBaeFix.getState().go(app.fixTargetOfActive(app.useBaeMake.getState().job)) };
}
test('칠한 것은 그림 모델이 받는 그림에만, 빨간 것은 PD가 보는 그림에만 들어간다', async () => {
  const { put: draw, go } = await drawn(); draw({ marks: [ink()], ink: { paint: PNG, notes: PNG, items: [] } }); await go(); const q = world.lastEdit;
  assert.equal(q.images[0][0], 7, '칠한 그림'); assert.notEqual(q.source[0], 7, '끼울 때 견주는 그림은 칠하지 않은 그림'); assert.deepEqual([q.note.clean, q.note.marked], ['data:image/jpeg;base64,AA', 'data:image/jpeg;base64,BB+2']);
  assert.deepEqual(q.note.lines, [{ n: 1, say: '그린 대로', ink: true }]); assert.equal(q.edit.marks[0].kind, 'ink');
});
test('고치는 동안 첫 중간 그림이 올 때까지는, 고치기 전 그림 위에 그린 것이 보인다', async () => {
  const { app, put: draw, go } = await drawn(); const pic = () => app.activeBench({ rate: 1400, usual: app.benchUsual([], 1400), seconds: 1, rows: [], fix: null, review: null }).pic; draw({ marks: [ink()], ink: DRAWN }); world.wait.edit = 40; const run = go(); await until(() => app.useBaeMake.getState().job.phase === 'drawing', '고치기');
  assert.equal(pic().ink?.paint, PNG); const { job } = app.useBaeMake.getState(); app.useBaeMake.setState({ job: { ...job, partials: [{ url: 'blob:p', at: 1 }] } }); assert.equal(pic().ink, undefined); await run; assert.equal(pic().ink, undefined);
});
test('빨간 것만 그렸으면 그림 모델은 지금 그림을 그대로 받는다', async () => {
  const { put: draw, go } = await drawn(); draw({ marks: [ink()], ink: { paint: null, notes: PNG, items: [] } }); await go(); assert.notEqual(world.lastEdit.images[0][0], 7); assert.equal(world.lastEdit.images[0], world.lastEdit.source); assert.equal(world.lastEdit.note.marked, 'data:image/jpeg;base64,BB+1');
  assert.deepEqual(world.lastEdit.note.lines, [{ n: 1, say: '그린 대로' }], '칠한 것이 없는데 칠한 것을 그리라고 하지 않는다');
});
test('주문서부터 다시 쓸 때도 PD는 그린 것을 본다', async () => {
  const { app, put: draw, go } = await drawn(); app.useBaeMake.getState().setRequest('넓은 거실'); draw({ marks: [ink()], ink: DRAWN }); await go(); assert.deepEqual(world.calls.map((c) => c[0]), ['order', 'draw']); assert.equal(world.lastOrder.revise.reviewImage, 'data:image/jpeg;base64,MK+1');
});
test('새 주문서를 쓰면 PD는 표시한 그림을 못 본다: 그렇다고 먼저 말하고, 뜻 없는 말은 이어 보내지 않는다', () => {
  assert.equal(fixRoute('order', { scope: 'all', ink: true, changed: ['request'] }).note, '그린 것은 PD만 봐요'); assert.equal(fixRoute('mended', { scope: 'all', ink: true, changed: ['request'] }).note, '주문서를 새로 써서 그린 것은 보내지 못해요. 어떻게 바꿀지 말로 적어 주세요');
  const said = (say: string) => baeEditCarry([editRecord({ scope: 'all', by: 'order', marks: [ink({ say })], whole: '' })]); assert.deepEqual(said(''), []); assert.deepEqual(said('빨간 우산을 놓아 줘'), ['왼쪽 위: 빨간 우산을 놓아 줘']);
});
test('이어 그리면 번호와 적은 말은 그대로 두고 그림과 자리만 바뀐다. 다 지우고 마치면 그 번호도 빠진다', () => {
  const S = () => useBaeMarks.getState(); useBaeMarks.setState({ books: {} }); put({ marks: [pin('빨갛게') as BaeMark] }); const L1: [number, number][] = [[0.4, 0.5], [0.5, 0.01], [0.6, 0.5]];
  S().putInk('a', { ...DRAWN, loop: L1 }); const first = book().marks[1]; assert.deepEqual([first.kind, first.x, first.y, first.say, first.pts], ['ink', 0.5, 0.03, '그린 대로', L1]); assert.equal(book().ink?.paint, PNG);
  put({ marks: book().marks.map((m) => (m.kind === 'ink' ? { ...m, say: '빨간 우산' } : m)) }); S().putInk('a', { ...DRAWN, notes: PNG, loop: [[0.1, 0.4], [0.2, 0.3], [0.3, 0.4]] });
  assert.deepEqual(book().marks.map((m) => [m.kind, m.say]), [['pin', '빨갛게'], ['ink', '빨간 우산']]); assert.deepEqual([book().marks[1].id, book().marks[1].y, book().ink?.notes], [first.id, 0.3, PNG]);
  S().putInk('a', null); assert.deepEqual([book().marks.map((m) => m.kind), book().ink], [['pin'], undefined]); S().putInk('zz', null); assert.equal(S().books.zz, undefined);
});
test('기록에 남은 고치기를 다시 열어도 그린 것이 없는 표시는 남지 않는다', () => { useBaeMarks.setState({ books: {} }); put({ marks: [ink(), pin('빨갛게') as BaeMark] }); assert.deepEqual(book().marks.map((m) => m.kind), ['pin']); });
