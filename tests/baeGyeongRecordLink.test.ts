/** BAE경 기록의 이어짐을 사람이 고치기 (설계 5.7): 기준을 고르는 창, 되돌리기, 저장하지 못했을 때. 그리고 더 오래된 그림 불러오기. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { baePlaceNameOf } from '../src/shared/bae/lineage.ts';
import { clearWorld, doneRecord, nap, pin, startApp, until, world } from './helpers/baeMakeRig.ts';

beforeEach(() => { clearWorld(); localStorage.clear(); });
const from = (o: object = {}) => ({ bases: [], refs: [], ...o });
async function open() {
  world.rows = [doneRecord('a', { name: '거실 낮', summary: { placeName: '거실' } }), doneRecord('b', { name: '거실 창가', kind: 'same', parentJobId: 'a', summary: { from: from({ bases: ['a'] }) } }), doneRecord('c', { name: '거실 밤', kind: 'edit', parentJobId: 'b', summary: {} }), doneRecord('x', { name: '예전 거실', summary: {} })];
  const app = await startApp(); app.setPickDeps({ read: async () => { throw new Error('그림을 읽지 않는다'); }, measure: async () => ({ w: 1, h: 1 }) }); const o = () => app.usePick.getState().open; const row = (id: string) => world.rows.find((r) => r.id === id);
  const ask = async (id: string) => { const done = app.askBase(id); await until(() => !!o(), '고르는 창'); return { done, take: async (to: string) => { app.choosePick({ id: to, name: row(to).name, src: '' }); await app.goPick(); await done; } }; };
  return { app, o, row, ask };
}
test('기준으로 고를 수 없는 것은 자기와 자기에게서 나온 그림, 그리고 지금의 기준이다', async () => {
  const { app, o, ask } = await open(); const q = await ask('b'); assert.deepEqual([o().title, o().go, o().max, o().ids, o().here, [...o().exclude].sort(), o().none.label], ['이 그림은 무엇에서 나왔나요', '기준으로 정하기', 1, true, '거실', ['a', 'b', 'c'], '잇지 않기']); app.closePick(); await q.done; assert.deepEqual(world.patches, []);
  const free = await ask('x'); assert.deepEqual([o().here, [...o().exclude], o().none], [null, ['x'], undefined], '아직 이어지지 않았으면 끊을 것도 없다'); app.closePick(); await free.done;
});
test('정하면 바로 이어지고, 되돌리면 앞의 것으로 돌아간다', async () => {
  const { row, ask } = await open(); await (await ask('x')).take('a'); assert.deepEqual(row('x').summary.from, from({ set: 'a' })); assert.deepEqual([world.toasts.at(-1), world.act!.label], [['success', '“거실 낮”에 이었어요'], '되돌리기']);
  assert.equal(world.patches.at(-1).summary.from.set, 'a'); world.act!.onClick(); await until(() => world.patches.length === 2, '되돌리기'); assert.equal(row('x').summary.from, undefined); assert.equal(world.patches[1].summary.from, undefined);
});
test('잇지 않기로 하면 만들 때 적힌 기준도 따르지 않는다', async () => {
  const { app, o, row, ask } = await open(); const q = await ask('b'); o().none.act(); app.closePick(); await q.done; await until(() => world.patches.length === 1, '저장'); assert.deepEqual(row('b').summary.from, from({ bases: ['a'], set: null })); assert.match(world.toasts.at(-1)![1], /이어지지 않아요/);
});
test('팀 기록에서 본 내 예전 그림도 기준과 장소를 정할 수 있다 (내 목록에는 아직 없는 그림)', async () => {
  const { app, o } = await open(); const old = doneRecord('old', { name: '옛 그림', summary: {} }); app.useBaeTeam.setState({ rows: [old] });
  const done = app.askBase('old'); await until(() => !!o(), '고르는 창'); assert.ok(o().exclude.includes('old')); app.choosePick({ id: 'a', name: '거실 낮', src: '' }); await app.goPick(); await done;
  assert.deepEqual([world.patches.at(-1).id, world.patches.at(-1).summary.from.set], ['old', 'a']); await app.namePlace('old', '거실'); assert.equal(world.patches.at(-1).summary.placeName, '거실');
});
test('고르는 사이에 받은 팀 그림이 여기서 나온 것이면 잇지 않고 까닭을 말한다', async () => {
  const { app, ask } = await open(); const q = await ask('a'); app.useBaeTeam.setState({ rows: [doneRecord('t', { name: '남의 거실', userId: 'u2', parentJobId: 'a', summary: {} })] });
  app.choosePick({ id: 't', name: '남의 거실', src: '' }); await app.goPick(); await q.done; assert.deepEqual(world.patches, []); assert.deepEqual(world.toasts.at(-1), ['error', '이 그림에서 나온 그림은 기준이 될 수 없어요.']);
});
test('저장하지 못하면 화면도 돌아가고 까닭을 말한다', async () => {
  const { row, ask } = await open(); world.fail.patch = "Error invoking remote method 'bae:job-patch': Error: 인터넷 연결을 확인해 주세요."; await (await ask('x')).take('a'); assert.equal(row('x').summary.from, undefined); assert.deepEqual(world.toasts.at(-1), ['error', '인터넷 연결을 확인해 주세요.']);
});

test('맨 처음 그림의 이름을 바꾸면 거기서 고친 그림도 따라간다: 고친 그림은 물려받은 이름을 물려받은 것으로 적는다', async () => {
  const a = doneRecord('a', { name: '거실 낮', summary: { request: '거실', ratio: '16:9', tier: 'm', placeName: '거실', refNotes: [], picks: [] } }); world.rows = [a]; const app = await startApp(); app.useBaeMarks.getState().put('a', { marks: [pin('시계 떼기')], whole: '' });
  await app.useBaeFix.getState().go(app.fixTargetOfRecord(a, 'blob:local')); await until(() => world.lastEdit, '고쳐 그리기'); const { summary } = world.lastEdit; assert.deepEqual([summary.placeName, summary.placeKept], ['거실', true]);
  world.rows.push(doneRecord('b', { kind: 'edit', parentJobId: 'a', summary })); await app.namePlace('a', '할머니 집'); assert.equal(baePlaceNameOf('b', new Map(world.rows.map((r) => [r.id, r]))), '할머니 집');
});
test('재료에 적힌 이름도 그 그림의 이름을 따라간다. 다른 이름을 적어 두었으면 그대로 둔다', async () => {
  const { app } = await open(); const g = () => app.useBaeMake.getState(); await g().resumeFrom('b'); assert.equal(g().placeName, '거실', '물려받은 이름이 재료에도 보인다'); await app.namePlace('a', '할머니 집'); assert.equal(g().placeName, '할머니 집');
  g().setPlaceName('옥상'); await app.namePlace('a', '거실'); assert.equal(g().placeName, '옥상');
});
test('주문서로 그릴 때도 기준과 같은 이름이면 물려받은 것으로, 다른 이름이면 이 그림의 이름으로 남는다', async () => {
  const { app } = await open(); const g = () => app.useBaeMake.getState(); const draw = async (place: string) => { await g().openSame([{ jobId: 'a', name: '거실 낮', blob: new Blob([new Uint8Array([1])], { type: 'image/png' }), w: 0, h: 0, preview: false }]); g().setPlaceName(place); await g().submitOrder(); await g().draw(); const { placeName, placeKept } = world.lastDraw.summary; return [placeName, placeKept]; };
  assert.deepEqual(await draw('거실'), ['거실', true]); assert.deepEqual(await draw('옥상'), ['옥상', undefined]);
});
test('팀 그림을 기준으로 넣고 같은 이름을 적어도 물려받은 것으로 남는다. 재료를 다시 열 때도 그 그림의 지금 이름이 온다', async () => {
  const { app } = await open(); const g = () => app.useBaeMake.getState(); const team = (placeName: string) => app.useBaeTeam.setState({ rows: [doneRecord('t', { name: '남의 카페', userId: 'u2', summary: { placeName } })] }); team('카페');
  await g().openSame([{ jobId: 't', name: '남의 카페', blob: new Blob([new Uint8Array([1])], { type: 'image/png' }), w: 0, h: 0, preview: true }]); g().setPlaceName('카페'); await g().submitOrder(); await g().draw();
  const { summary } = world.lastDraw; assert.deepEqual([summary.from.bases, summary.placeName, summary.placeKept], [['t'], '카페', true]);
  world.rows.push(doneRecord('n', { kind: 'same', parentJobId: 't', summary: { ...doneRecord().summary, ...summary } })); team('할머니 카페'); await g().resumeFrom('n'); assert.equal(g().placeName, '할머니 카페');
});
test('다시 정한 뒤에 앞 알림의 되돌리기를 누르면, 새로 정한 것을 지우지 않고 까닭을 말한다', async () => {
  const { row, ask } = await open(); await (await ask('x')).take('a'); const first = world.act!; await (await ask('x')).take('b'); const n = world.patches.length; first.onClick(); await nap(10); assert.equal(world.patches.length, n); assert.equal(row('x').summary.from.set, 'b'); assert.match(world.toasts.at(-1)![1], /다시 정해서/);
});

/* ── 목록 받기 ── */
const at = (i: number) => new Date(Date.UTC(2026, 10, 1) + i * 60000).toISOString(); const job = (i: number) => ({ id: `j${i}`, updatedAt: at(i), createdAt: at(i), status: 'done', summary: {}, hidden: false });
const code = build({
  entryPoints: ['src/features/bae-gyeong/state/useBaeJobs.ts'], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'error', external: ['zustand'], alias: { '@': './src' },
  plugins: [{ name: 'gw', setup(b) { b.onResolve({ filter: /useBaeStore$|^sonner$/ }, (a) => ({ path: a.path, namespace: 'gw' })); b.onLoad({ filter: /.*/, namespace: 'gw' }, () => ({ contents: 'export const baeGw=()=>globalThis.__jobs;export const toast={error:(t)=>globalThis.__jobs.said.push(t)};' })); b.onResolve({ filter: /^zustand$/ }, () => ({ path: import.meta.resolve('zustand'), external: true })); } }],
}).then((r) => r.outputFiles[0].text);
let n = 0;
/** 서버에 total 건이 있는 목록 */
async function jobs(total: number) {
  const g: any = { asked: [] as unknown[][], said: [] as string[], fail: '', all: Array.from({ length: total }, (_, i) => job(total - 1 - i)) };
  g.jobsMine = async (since: string | null, limit = 100) => { g.asked.push([since, limit]); if (g.fail) throw new Error(g.fail); const rows = g.all.filter((j: any) => !since || j.updatedAt > since).slice(0, limit); return { rows, total: g.all.length, more: false }; };
  g.jobGet = async (id: string) => { g.asked.push(['get', id]); const j = g.all.find((x: any) => x.id === id); if (!j) throw new Error('없는 기록'); return j; };
  (globalThis as any).__jobs = g; const m = await import(`data:text/javascript;base64,${Buffer.from(await code).toString('base64')}#${++n}`); await m.useBaeJobs.getState().load(); return { g, s: () => m.useBaeJobs.getState(), more: () => m.baeJobsMore(m.useBaeJobs.getState()) };
}
test('처음에는 100건, 누르면 300건까지. 모두 받았으면 더 받을 것이 없다', async () => {
  const { g, s, more } = await jobs(420); assert.deepEqual([s().rows.length, s().total, more()], [100, 420, true]); await s().loadMore(); assert.deepEqual([g.asked.at(-1), s().rows.length, more()], [[null, 300], 300, false]);
  const few = await jobs(40); assert.equal(few.more(), false); const half = await jobs(150); assert.equal(half.more(), true); await half.s().loadMore(); assert.deepEqual([half.s().rows.length, half.more()], [150, false]);
});
test('더 받아 둔 목록은 다시 받아도 줄어들지 않는다', async () => { const { g, s } = await jobs(420); await s().loadMore(); await s().load(true); assert.deepEqual([g.asked.at(-1), s().rows.length], [[null, 300], 300]); });
test('더 불러오는 사이에 온 소식이 목록을 줄이지 않는다', async () => {
  const { g, s } = await jobs(420); const real = g.jobsMine; let free!: () => void; const held = new Promise<void>((r) => { free = r; }); g.jobsMine = async (since: string | null, limit: number) => { const got = await real(since, limit); if (since) await held; return got; };
  const news = s().load(); await s().loadMore(); assert.equal(s().rows.length, 300); free(); await news; assert.equal(s().rows.length, 300);
});
test('두 번 눌러도 한 번만 받고, 못 받으면 있던 것이 그대로 있다', async () => {
  const { g, s, more } = await jobs(420); const was = g.asked.length; await Promise.all([s().loadMore(), s().loadMore()]); assert.equal(g.asked.length, was + 1);
  const bad = await jobs(420); bad.g.fail = '연결 끊김'; await bad.s().loadMore(); assert.deepEqual([bad.s().rows.length, bad.s().loadingMore, bad.more(), bad.s().error], [100, false, true, null]); assert.match(bad.g.said[0], /더 불러오지 못했어요/); void more;
});
test('목록 밖의 한 건은 물을 때 한 번만 받고, 목록에 섞지 않는다. 지워졌으면 null', async () => {
  const { g, s } = await jobs(420); const was = g.asked.length; assert.equal((await s().peek('j5')).id, 'j5'); await s().peek('j5'); assert.equal(g.asked.length, was + 1); assert.equal(s().rows.length, 100); assert.equal(await s().peek('없음'), null); await nap(0);
});
test('저장하는 사이에 온 소식이 화면에서 고친 것을 지우지 않고, 그 줄이 서버에서 바뀌면 서버의 것을 쓴다', async () => {
  const { g, s } = await jobs(5); const row = s().rows.find((r: any) => r.id === 'j2'); s().putLocal({ ...row, summary: { placeName: '거실' }, updatedAt: at(900) }); await s().load(); assert.equal(s().local.j2?.summary.placeName, '거실', '서버의 줄은 아직 그대로다');
  g.all = g.all.map((j: any) => (j.id === 'j2' ? { ...j, summary: { placeName: '골목' }, updatedAt: at(901) } : j)); await s().load(); assert.equal(s().local.j2, undefined); assert.equal(s().rows.find((r: any) => r.id === 'j2').summary.placeName, '골목');
  const fresh = { ...job(9), updatedAt: at(902) }; s().putLocal(fresh); g.all = [fresh, ...g.all]; await s().load(); assert.equal(s().local.j9, undefined, '방금 만든 그림은 서버 줄이 오면 그것으로 바뀐다');
});
test('목록을 다시 받아 달라고 했으면 서버의 것으로', async () => { const { s } = await jobs(3); s().putLocal({ ...s().rows[0], summary: { placeName: '거실' }, updatedAt: at(900) }); await s().load(true); assert.deepEqual(s().local, {}); });
