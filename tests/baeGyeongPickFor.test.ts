/** BAE경 그림을 넣는 자리 (설계 5.5): 어디서든 같은 창으로 고르고, 어느 기록의 그림인지가 만든 그림의 기록에 남는다. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearWorld, doneRecord, startApp, until, world } from './helpers/baeMakeRig.ts';

beforeEach(() => { clearWorld(); localStorage.clear(); localStorage.setItem('bae-gyeong.after', JSON.stringify({ noise: false, upscale: false, save: false })); });
const PNG = (name?: string) => (name ? new File([new Uint8Array([1])], name, { type: 'image/png' }) : new Blob([new Uint8Array([1])], { type: 'image/png' }));
async function open() {
  world.rows = [doneRecord('a', { name: '편의점 앞 저녁', summary: { placeName: '편의점 앞', ratio: '16:9' } }), doneRecord('r', { name: '골목', summary: { ratio: '16:9' } })];
  const app = await startApp(); app.setPickDeps({ read: async () => ({ blob: PNG(), preview: false }), measure: async () => ({ w: 2048, h: 1152 }) });
  const g = () => app.useBaeMake.getState(); const o = () => app.usePick.getState().open;
  /** 창에서 이 기록들을 고르고 넣는다 */
  const take = async (run: () => Promise<unknown>, ...ids: string[]) => { const p = run(); await until(() => !!o(), '고르는 창'); for (const id of ids) app.choosePick({ id, name: id, src: '' }); if (ids.length) await app.goPick(); else app.closePick(); await p; };
  return { app, g, o, take };
}

test('어느 기록의 그림을 기준과 참고로 넣었는지 만든 그림의 기록에 남는다. 파일이면 비워 둔다', async () => {
  const { app, g, take } = await open(); await take(app.pickBases, 'a'); await g().addRefs([PNG('소파 사진.png') as File]); await take(app.pickRefs, 'r');
  assert.deepEqual([g().bases.map((b: any) => [b.jobId, b.name]), g().refs.map((r: any) => [r.jobId ?? null, r.name])], [[['a', 'a']], [[null, '소파 사진'], ['r', 'r']]]);
  await g().submitOrder(); await g().draw(); const { from } = world.lastDraw.summary; assert.deepEqual([from.bases, from.refs], [['a'], [null, 'r']]);
});
test('자리마다 고를 수 있는 장수는 남은 자리만큼이고, 이미 넣은 그림은 빼고 보인다', async () => {
  const { app, o, take, g } = await open(); const ask = (run: () => Promise<unknown>) => { void run(); const v = o(); app.closePick(); return [v.title, v.go, v.max, v.exclude ?? null, v.here ?? null]; };
  assert.deepEqual(ask(app.pickBases), ['어느 배경과 같은 장소인가요', '기준으로 넣기', 3, [], null]); await take(app.pickBases, 'a'); assert.deepEqual(ask(app.pickBases), ['어느 배경과 같은 장소인가요', '기준으로 넣기', 2, ['a'], '편의점 앞']);
  await take(app.pickRefs, 'r'); assert.deepEqual(ask(app.pickRefs), ['무엇을 참고할까요', '참고로 넣기', 3, ['r'], '편의점 앞']); g().setPlaceName('옥상'); assert.equal(ask(app.pickRefs)[4], '옥상', '적어 둔 장소가 먼저');
  assert.deepEqual(ask(app.pickImport).slice(0, 3), ['어느 그림을 손볼까요', '이 그림 고르기', 1]); assert.deepEqual(ask(app.pickRough).slice(0, 3), ['어느 그림을 깔까요', '그림판에 깔기', 1]);
});
test('같은 장소 다른 컷은 고르기부터. 그만두면 아무 일도 없고, 고르면 재료 창이 그 그림이 든 채로 열린다', async () => {
  const { app, g, take } = await open(); let opened = 0; const same = () => app.pickSame(() => { opened++; });
  await take(same); assert.deepEqual([opened, g().win, g().bases.length], [0, null, 0]); await take(same, 'a'); assert.deepEqual([opened, g().win, g().kind, g().bases.map((b: any) => b.jobId)], [1, 'material', 'same', ['a']]);
});
test('아직 그리지 않은 기준 배경이 있으면 또 고르게 하지 않고 재료 창에서 이어 한다', async () => {
  const { app, g, o } = await open(); await g().addBases([PNG('1.png')]); g().setPlaceName('옥상'); world.toasts = []; await app.pickSame(() => undefined);
  assert.deepEqual([o(), g().win, g().bases.length, g().placeName], [null, 'material', 1, '옥상']); assert.match(world.toasts[0][1], /고르던 기준 배경/);
});
test('이미 그림이 된 재료면, 새로 고른 배경이 앞의 기준 배경을 대신한다. 같은 배경을 또 고르면 적어 둔 것이 남는다', async () => {
  const { app, g, o, take } = await open(); await take(app.pickBases, 'a'); g().setBaseNote(g().bases[0].id, '정면'); await g().submitOrder(); await g().draw();
  const same = () => app.pickSame(() => undefined); void same(); await until(() => !!o(), '고르는 창'); assert.deepEqual([o().max, o().exclude ?? []], [3, []], '앞의 것도 다시 고를 수 있다'); app.closePick(); assert.equal(g().bases.length, 1, '그만두면 그대로');
  await take(same, 'a', 'r'); assert.deepEqual(g().bases.map((b: any) => [b.jobId, b.note]), [['a', '정면'], ['r', '']]);
  await g().submitOrder(); await g().draw(); await take(same, 'r'); assert.deepEqual(g().bases.map((b: any) => b.jobId), ['r']);
});
test('앱을 켜자마자 눌러도, 지난번에 고르던 기준 배경과 적어 둔 말이 그대로 있다', async () => {
  const one = await open(); one.app.baeBoard(); await one.g().addBases([PNG('옥상.png')]); one.g().setBaseNote(one.g().bases[0].id, '난간 쪽'); one.g().openMaterial(); one.g().closeWin(); await until(() => !!world.draft, '초안');
  const saved = world.draft; world.drawn = false; world.toasts = []; let arrive!: () => void; (world as any).draft = new Promise((r) => { arrive = () => { world.draft = saved; r(saved); }; });
  const { app, g, o } = await open(); const p = app.pickSame(() => undefined); await new Promise((r) => setTimeout(r, 20)); assert.equal(o(), null, '초안을 읽는 동안에는 아직 고르지 않는다'); arrive(); await p;
  assert.deepEqual([o(), g().win, g().bases.map((b: any) => [b.name, b.note])], [null, 'material', [['옥상', '난간 쪽']]]); assert.match(world.toasts[0][1], /고르던 기준 배경/);
});
test('보고 있는 그림의 장소가 고르는 창 맨 위로 온다', async () => {
  const { app, o } = await open(); const here = async (id: string) => { void app.pickSame(() => undefined, id); await until(() => !!o(), '고르는 창'); const v = o().here; app.closePick(); return v; }; assert.equal(await here('a'), '편의점 앞'); assert.equal(await here('r'), null);
});
test('손볼 그림은 내 그림이나 파일만. 다른 사람의 그림은 기준이나 참고로만 쓴다', async () => {
  const { app, o } = await open(); void app.pickImport(); assert.equal(o().own, true); app.closePick(); void app.pickRefs(); assert.equal(o().own, undefined); app.closePick();
});
test('파일을 기준 배경 자리에 놓아도 이름이 남는다', async () => { const { g } = await open(); await g().openSame([PNG('교실 뒤.png')]); assert.equal(g().bases[0].name, '교실 뒤'); });
test("기록의 '같은 장소 새 컷'도 고르는 창과 같은 규칙이다: 아직 그리지 않았으면 더하고, 이미 그림이 됐으면 새것이 대신한다", async () => {
  const { g } = await open(); const from = (jobId: string) => ({ jobId, name: jobId, blob: PNG(), preview: false, w: 0, h: 0 }); const ids = () => g().bases.map((b: any) => b.jobId ?? b.name);
  await g().openSame([from('a')]); assert.deepEqual([g().win, g().kind, ids()], ['material', 'same', ['a']]); await g().openSame([from('r')]); assert.deepEqual(ids(), ['a', 'r'], '아직 그리지 않았다'); assert.match(world.toasts.at(-1)![1], /고르던 기준 배경에 더했어요/, '앞의 것이 남아 있다고 말한다'); world.toasts = []; await g().openSame([from('a')]); assert.deepEqual(world.toasts, []); assert.deepEqual(ids(), ['a', 'r'], '같은 그림은 두 번 들지 않는다');
  g().setBaseNote(g().bases[1].id, '옆쪽'); await g().submitOrder(); await g().draw(); await g().openSame([from('r')]); assert.deepEqual(g().bases.map((b: any) => [b.jobId, b.note]), [['r', '옆쪽']], '앞 장소의 것은 빠지고, 남는 것에 적어 둔 말은 그대로');
  await g().submitOrder(); await g().draw(); await g().openSame([PNG('새 교실.png') as File]); assert.deepEqual(ids(), ['새 교실'], '파일도 같다');
});
test('참고 그림은 넉 장까지만 들어간다', async () => { const { g } = await open(); await Promise.all([g().addRefs([PNG('1.png'), PNG('2.png'), PNG('3.png')]), g().addRefs([PNG('4.png'), PNG('5.png')])]); assert.equal(g().refs.length, 4); });
test('재료 창은 넣은 그림을 한 문장으로 말한다', async () => {
  const { app, g, take } = await open(); const say = () => app.materialProps({ usual: app.benchUsual([], 1400) }).sentence; assert.equal(say(), ''); await take(app.pickBases, 'a'); assert.equal(say(), '“편의점 앞 저녁”을 기준으로 그려요');
  await g().addRefs([PNG() as File]); await take(app.pickRefs, 'r'); assert.equal(say(), '“편의점 앞 저녁”을 기준으로, “붙여 넣은 그림”, “골목”을 참고해서 그려요');
});
test('기록 번호와 이름이 없는 앞 버전의 초안도 그대로 열리고, 있으면 껐다 켜도 남는다', async () => {
  const { app, g, take } = await open(); app.baeBoard(); await take(app.pickBases, 'a'); await take(app.pickRefs, 'r'); await app.useBaeMake.getState().closeWin(); g().openMaterial(); g().closeWin(); for (let i = 0; i < 300 && !world.draft; i++) await new Promise((r) => setTimeout(r, 5));
  world.drawn = false; const again = await startApp(); await again.readBaeDraft(); const now = () => again.useBaeMake.getState(); assert.deepEqual([now().bases[0].jobId, now().bases[0].name, now().refs[0].jobId, now().refs[0].name], ['a', 'a', 'r', 'r']);
  for (const x of [...world.draft.data.refs, ...world.draft.data.bases]) { delete x.jobId; delete x.name; } const old = await startApp(); await old.readBaeDraft(); const was = old.useBaeMake.getState(); assert.deepEqual([was.bases.length, was.refs.length, was.bases[0].jobId, was.refs[0].jobId], [1, 1, undefined, undefined]);
});
test('장소 이름을 비워 두면 물려받을 이름이 칸에 흐리게 보인다', async () => {
  const { app, g, take } = await open(); const ask = () => app.materialProps({ usual: app.benchUsual([], 1400) }).placeAsk; assert.equal(ask(), '예) 편의점 앞, 거실');
  await take(app.pickBases, 'r'); assert.equal(ask(), '예) 편의점 앞, 거실', '이름이 없는 기준'); g().removeBase(g().bases[0].id); await take(app.pickBases, 'a'); assert.equal(ask(), '비우면 기준과 같은 ‘편의점 앞’');
  g().removeBase(g().bases[0].id); await g().addBases([PNG() as File]); await take(app.pickBases, 'a'); assert.deepEqual([g().bases.map((b: any) => b.jobId ?? null), ask()], [[null, 'a'], '예) 편의점 앞, 거실'], '첫 기준이 파일이면 물려받지 않는다: 지키지 못할 말을 하지 않는다');
});
test('팀 그림을 기준으로 넣었어도 그 장소의 그림이 먼저 보인다', async () => {
  const { app, take, o } = await open(); app.useBaeTeam.setState({ rows: [doneRecord('t', { userId: 'u9', summary: { placeName: '옥상' } })] }); await take(app.pickBases, 't'); void app.pickRefs(); assert.equal(o().here, '옥상'); app.closePick();
});
