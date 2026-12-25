/** BAE경 그림판 창 (설계 5.4): 러프를 누르면 바로 열리고, 닫으면 열었던 자리로. 만든 그림 위에 따라 그리기. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { clearWorld, startApp, until, world } from './helpers/baeMakeRig.ts';

beforeEach(() => { clearWorld(); localStorage.clear(); });
const PNG = () => new Blob([new Uint8Array([1])], { type: 'image/png' });
const facts: never[] = [];

test('재료 칸의 러프를 누르면 그림판이 바로 열리고, 닫으면 그린 것이 초안에 남는다', async () => {
  const app = await startApp(); const g = () => app.useBaeMake.getState(); app.baeBoard();
  app.matPaneView({ id: 'x', at: 'before', target: null, rec: null, rows: [], mine: true, facts }).edit.rough.onOpen();
  assert.equal(g().win, 'board'); (world as any).board.stroke(); const n = world.drafts.length; g().closeBoard(); assert.equal(g().win, null);
  await until(() => world.drafts.length > n, '초안');
});
test('재료 창에서 크게 열었으면 닫을 때 재료 창으로 돌아간다', async () => {
  const app = await startApp(); const g = () => app.useBaeMake.getState(); app.baeBoard();
  g().openMaterial('new'); g().openBoard(); assert.deepEqual([g().win, g().boardBack], ['board', true]); g().closeBoard(); assert.equal(g().win, 'material');
  g().closeWin(); g().openBoard(); g().closeBoard(); assert.equal(g().win, null, '앞에 연 자리를 기억하고 있지 않다');
});
test('만든 그림을 깔면, 빈 종이일 때만 종이도 그 비율이 된다', async () => {
  const app = await startApp(); const board = () => (world as any).board; app.baeBoard(); const deps = { read: async () => ({ blob: PNG(), preview: false }), measure: async () => ({ w: 1152, h: 2048 }) };
  const lay = async () => { const p = app.pickUnder(); app.setPickDeps(deps); app.choosePick({ id: 'a', name: '골목', src: '' }); await app.goPick(); await p; };
  world.drawn = false; board().bg = { src: 'x' }; await lay(); assert.deepEqual([board().under(), board().bg, app.useBaeMake.getState().ratio], [true, null, '9:16']);
  app.useBaeMake.getState().setRatio('4:3'); world.drawn = true; await lay(); assert.equal(app.useBaeMake.getState().ratio, '4:3', '그린 것이 있으면 종이를 바꾸지 않는다');
});
