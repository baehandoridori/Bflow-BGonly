/** BAE경 그림 고르는 창의 상태 (설계 5.5): 고른 차례, 원본이 없을 때, 닫은 뒤에 읽힌 그림, 파일. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { addPickFiles, choosePick, closePick, goPick, openPick, pickTabs, takePick, usePick, type PickDeps, type PickOptions } from '../src/features/bae-gyeong/pick/usePick.ts';

const PNG = new Blob([new Uint8Array([1])], { type: 'image/png' }); const OPT: PickOptions = { title: '어느 그림을 손볼까요', go: '이 그림 고르기', max: 1 };
const D: PickDeps = { read: async (id) => ({ blob: PNG, preview: id === 'b' }), measure: async () => ({ w: 16, h: 9 }) };
const it = (id: string, name = '') => ({ id, name, src: '' });
const gate = <T,>() => { let open!: (v: T) => void; const wait = new Promise<T>((r) => { open = r; }); return { wait, open }; };
beforeEach(() => closePick());

test('닫은 뒤에 읽힌 그림은 들어가지 않는다', async () => {
  const slow = gate<{ blob: Blob; preview: boolean }>(); const p = openPick(OPT, { ...D, read: () => slow.wait }); choosePick(it('a')); const going = goPick(); closePick();
  assert.deepEqual(await p, []); slow.open({ blob: PNG, preview: false }); await going; assert.equal(usePick.getState().open, null);
  const next = openPick(OPT, D); assert.deepEqual(usePick.getState().sel, []); closePick(); await next;
});
test('고른 차례대로 기록 번호와 함께 돌아온다. 원본이 없으면 미리보기라고 적힌다', async () => {
  const p = openPick({ ...OPT, max: 3 }, D); choosePick(it('b', '저녁')); choosePick(it('a')); void goPick();
  assert.deepEqual((await p).map((x) => [x.jobId, x.preview, x.name, x.w]), [['b', true, '저녁', 16], ['a', false, '', 16]]);
});
test('파일에는 기록 번호가 없다. 그림이 아닌 파일은 받지 않는다', async () => {
  const p = openPick(OPT, D); addPickFiles([new File(['x'], 'a.txt', { type: 'text/plain' })]); assert.match(usePick.getState().error, /그림 파일만/);
  addPickFiles([new File([PNG], '골목 낮.png', { type: 'image/png' })]); assert.equal(usePick.getState().tab, 'file'); void goPick();
  const [got] = await p; assert.deepEqual([got.jobId, got.name], [null, '골목 낮']);
});
test('읽지 못하면 창이 남고 고른 것도 그대로다. 두 번 눌러도 한 번만 읽는다', async () => {
  let n = 0; const p = openPick(OPT, { ...D, read: async () => { n++; throw new Error('그림을 찾지 못했어요.'); } }); choosePick(it('a')); await Promise.all([goPick(), goPick()]);
  assert.deepEqual([n, usePick.getState().error, usePick.getState().busy, usePick.getState().sel], [1, '그림을 찾지 못했어요.', false, ['a']]); closePick(); assert.deepEqual(await p, []);
});
test('원본이 없는 그림은 넣기 전에 알 수 있다', async () => { const p = openPick({ ...OPT, max: 3 }, D); choosePick(it('a')); choosePick(it('b')); await new Promise((r) => setTimeout(r)); assert.deepEqual(usePick.getState().far, ['b']); closePick(); await p; });
test('두 번 누르거나 Enter 면 바로 들어간다. 여러 장을 골라 두었으면 그것들이 들어간다', async () => {
  const one = openPick(OPT, D); choosePick(it('b')); void takePick(it('a')); assert.deepEqual((await one).map((x) => x.jobId), ['a']);
  const two = openPick({ ...OPT, max: 3 }, D); choosePick(it('b')); choosePick(it('a')); void takePick(it('c')); assert.deepEqual((await two).map((x) => x.jobId), ['b', 'a']);
});
test('자리가 차면 더 고르지 않고 그렇다고 적는다', async () => { const p = openPick({ ...OPT, max: 2 }, D); for (const id of ['a', 'b', 'c']) choosePick(it(id)); assert.deepEqual([usePick.getState().sel, usePick.getState().error], [['a', 'b'], '여기에는 2장까지 넣을 수 있어요']); closePick(); await p; });
test('이미 열려 있으면 앞의 것은 빈 목록으로 끝난다', async () => { const one = openPick(OPT, D); const two = openPick({ ...OPT, title: '둘째' }, D); assert.deepEqual(await one, []); assert.equal(usePick.getState().open?.title, '둘째'); closePick(); await two; });
test('팀 탭은 볼 수 있는 사람에게만, 내 그림만 받는 자리에서는 아무에게도', () => { assert.deepEqual(pickTabs({ canReview: true }, { own: true }), ['mine', 'file']); assert.deepEqual(pickTabs({ canReview: false }), ['mine', 'file']); assert.deepEqual(pickTabs({ canReview: true }), ['mine', 'team', 'file']); });
test('자리보다 많은 파일을 넣으면 몇 장까지인지 말한다. 넘친 파일도 목록에는 있어 바꿔 고를 수 있다', async () => {
  const p = openPick({ ...OPT, max: 2 }, D); const f = (n: string) => new File([PNG], n, { type: 'image/png' }); addPickFiles([f('1.png')]); assert.equal(usePick.getState().error, ''); addPickFiles([f('2.png'), f('3.png')]);
  const s = usePick.getState(); assert.deepEqual([s.sel.length, s.files.length, s.error], [2, 3, '여기에는 2장까지 넣을 수 있어요']); closePick(); await p;
});
