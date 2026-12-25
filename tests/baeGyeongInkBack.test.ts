/** 그려서 알려 준 번호를 지우면 그린 것도 함께 간다: 되돌리기를 보인다 (그린 수고가 한 번에 사라지지 않게). */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearWorld, pin, startApp, world } from './helpers/baeMakeRig.ts';

const INK = { paint: 'data:image/png;base64,AAAA', notes: null, items: [] }; const loop: [number, number][] = [[0.2, 0.3], [0.4, 0.3], [0.4, 0.5]];
beforeEach(clearWorld);
async function drawn() {
  const app = await startApp(); const M = () => app.useBaeMarks.getState(); M().put('a', { marks: [pin('문')] }); M().putInk('a', { ...INK, loop }); M().put('a', { marks: [...M().books.a.marks, pin('창')], whole: '밝게' });
  const list = () => M().books.a?.marks.map((m: any) => (m.kind === 'ink' ? '그림' : m.say)) ?? []; const drop = (what: (m: any) => boolean) => app.bookMarks('a', { marks: M().books.a.marks.filter((m: any) => !what(m)) });
  return { app, M, list, drop, ink: (m: any) => m.kind === 'ink' };
}
test('그린 번호를 지우면 되돌릴 수 있고, 되돌리면 있던 차례에 그린 것까지 돌아온다', async () => {
  const { M, list, drop, ink } = await drawn(); drop(ink); assert.deepEqual([list(), M().books.a.ink], [['문', '창'], undefined]); assert.deepEqual(world.toasts.at(-1)?.[1], '그려서 알려 준 것을 지웠어요'); assert.equal(world.act?.label, '되돌리기');
  M().put('a', { marks: [...M().books.a.marks, pin('새로 찍은 것')] }); world.act!.onClick(); assert.deepEqual([list(), M().books.a.ink, M().books.a.whole], [['문', '그림', '창', '새로 찍은 것'], INK, '밝게']);
});
test('다른 번호를 지우거나 말을 고칠 때는 아무 말도 하지 않는다', async () => {
  const { app, list, drop } = await drawn(); drop((m) => m.say === '문'); app.bookMarks('a', { whole: '어둡게' }); assert.deepEqual([list(), world.toasts], [['그림', '창'], []]);
});
test('그사이에 새로 그렸거나 자리가 다 찼으면 덮지 않는다', async () => {
  const one = await drawn(); one.drop(one.ink); one.M().putInk('a', { ...INK, paint: 'data:image/png;base64,BBBB', loop }); world.act!.onClick(); assert.equal(one.M().books.a.ink.paint, 'data:image/png;base64,BBBB'); assert.equal(one.list().filter((x: string) => x === '그림').length, 1);
  clearWorld(); const two = await drawn(); two.drop(two.ink); two.M().put('a', { marks: Array.from({ length: 12 }, (_, i) => pin(String(i))) }); world.act!.onClick(); assert.equal(two.list().length, 12); assert.match(world.toasts.at(-1)![1], /12곳까지/);
});
test('그 그림의 다른 번호까지 모두 없어진 뒤에도 되돌아온다', async () => { const { list, drop, M } = await drawn(); drop(() => true); M().put('a', { whole: '' }); assert.deepEqual(list(), []); world.act!.onClick(); assert.deepEqual(list(), ['그림']); });
