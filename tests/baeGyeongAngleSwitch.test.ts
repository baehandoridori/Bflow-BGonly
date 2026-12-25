/** BAE경 다른 각도: 기다리는 사이에 창을 닫거나 기준을 바꾸기. 다른 그림의 것이 이 그림의 이름으로 나가면 안 되고, 넣어 둔 것이 말없이 사라져도 안 된다. */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { depthGate, fakeScreen, M, measured, nap, openWindow, target } from './helpers/baeAngleRig.ts';

let gl: ReturnType<typeof fakeScreen>; beforeEach(() => { gl = fakeScreen(); });
const names = (c: any) => c.ex.map((e: any) => e.name);
/** 같은 방 그림 셋 · 칠한 획 둘 · 빨간 메모 하나를 넣고 닫은 창 A */
async function left() {
  measured('A', 'B', 'x', 'y', 'z'); const { c, opening } = await openWindow('A'); await opening; for (const id of ['x', 'y', 'z']) await c.exAdd(target(id)); c.orbit(20);
  const s = { col: '#fff', w: 0.01, pts: [[0.1, 0.1], [0.2, 0.2]], seq: 1 }; c.paint.strokes = [s, { ...s, seq: 2 }]; c.paint.notes = [{ type: 'text', x: 0.5, y: 0.5, text: 'A 의 메모', size: 0.03, seq: 3 }]; c.close();
}
/** 기록을 천천히 찾는 창 (넣어 둔 것이 하나씩 되살아난다) */
const slow = { resolveResult: async (id: string) => { await nap(60); return target(id); } };

test('재는 중에 닫은 창은 다음 창의 그림판을 건드리지 않는다', async () => {
  measured('B'); const g = depthGate(); const a = await openWindow('A', { depth: g.depth }); a.c.close();
  const b = await openWindow('B'); await b.opening; b.c.orbit(20); await g.free('A'); const call = await b.c.prepare();
  assert.equal(call.record.fromId, 'B'); assert.equal(gl.drew.at(-1), 'B', '밑그림도 B 의 방'); b.c.close();
});
test('닫은 창에서 재던 같은 방 그림도 다음 창에 섞이지 않는다', async () => {
  measured('A', 'B'); const g = depthGate(); const a = await openWindow('A', { depth: g.depth }); await a.opening; void a.c.exAdd(target('x')); await nap(10); a.c.close();
  const b = await openWindow('B'); await b.opening; b.c.orbit(20); await g.free('x'); const call = await b.c.prepare(); assert.equal(gl.drew.at(-1), 'B'); assert.deepEqual(call.record.sources, []); b.c.close();
});
test('창을 닫은 뒤에 늦게 온 기준 그림은 아무것도 하지 않는다: 같이 쓰는 그림판은 다음 창의 것이다', async () => {
  measured('A', 'B', 'C', 'x'); const a = await openWindow('A'); await a.opening; a.c.orbit(20); a.c.close(); const kept = M.angleMemory.keep.get('A');
  const b = await openWindow('B'); await b.opening; await b.c.exAdd(target('x')); assert.deepEqual(gl.extras, ['x']); await a.c.open(target('C'));
  assert.deepEqual([gl.key?.split('|')[0], gl.extras], ['B', ['x']]); assert.equal(a.c.t.name, 'A'); assert.equal(M.angleMemory.keep.get('A'), kept, '닫을 때 기억한 것도 그대로'); b.c.close();
});
test('그림판에 다른 그림이 올라가 있으면 그리기 전에 내 장면을 다시 올린다', async () => {
  measured('A'); const { c, opening } = await openWindow('A'); await opening; c.orbit(20); gl.key = 'B|interior|55'; gl.extras = ['x']; await c.prepare(); assert.equal(gl.drew.at(-1), 'A'); c.close();
});
test('넣어 둔 것이 되살아나는 사이에 기준을 바꾸면 앞 기준의 것이 넘어오지 않는다', async () => {
  await left(); const { c, opening } = await openWindow('A', slow); await nap(80); assert.deepEqual(names(c), ['x']); await c.open(target('B')); await opening; await nap(150);
  assert.deepEqual([c.t.name, names(c), c.paint.strokes.length, c.paint.notes.length], ['B', [], 0, 0]); c.close(); assert.equal(M.angleMemory.keep.get('A').ex.length, 3, 'A 에 넣어 둔 것은 그대로');
});
test("'원래 그림 기준으로'가 그림을 찾는 사이에 다른 그림을 고르면, 나중에 고른 그림이 남는다", async () => {
  measured('A', 'B', 'R', 'x'); const angle = { fromId: 'A', pos: [1, 0, -1], target: [0, 0, -5], preset: null, shift: null, kind: 'interior', hfov: 55, sources: [{ kind: 'result', id: 'x', pos: [0, 0, -2], yaw: 90, size: 1, eye: null }] };
  const { c, opening } = await openWindow('R', slow, { angle }); await opening; const back = c.goBack(); await nap(10); await c.open(target('B')); await back; await nap(80);
  assert.deepEqual([c.t.name, c.key, names(c), c.getUi().back], ['B', 'B', [], null]); c.close();
});
test('되살아나기 전에 닫아도 넣어 둔 것이 남고, 카메라는 지금 자리로 남는다', async () => {
  await left(); const { c } = await openWindow('A', slow); await nap(80); c.orbit(-30); const at = c.cam; c.close();
  const kept = M.angleMemory.keep.get('A'); assert.deepEqual([kept.ex.length, kept.strokes.length, kept.notes.length], [3, 2, 1]); assert.equal(kept.cam, at);
  const again = await openWindow('A'); await again.opening; assert.deepEqual([names(again.c), again.c.paint.strokes.length, again.c.paint.notes.length, again.c.cam.pos], [['x', 'y', 'z'], 2, 1, at.pos]); again.c.close();
});
test('되살리는 동안에는 그리기를 시작하지 않고, 까닭을 말한다', async () => {
  await left(); const { c, opening } = await openWindow('A', slow); await nap(80); let u = c.getUi(); assert.equal(u.go, false); assert.match(u.est, /같은 방 그림 2장의 깊이를 재는 중/); assert.equal(await c.prepare(), null);
  await opening; u = c.getUi(); assert.equal(u.go, true); assert.match(u.est, /그림 5장을 보내요/); assert.equal((await c.prepare()).record.sources.length, 3); c.close();
});
test('방금 넣은 그림을 재는 동안에도 기다린다. 못 쟀거나 꺼 둔 그림은 기다리지 않는다', async () => {
  measured('A'); const g = depthGate(); const { c, opening } = await openWindow('A', { depth: g.depth }); await opening; c.orbit(20); assert.equal(c.getUi().go, true);
  void c.exAdd(target('x')); await nap(10); let u = c.getUi(); assert.equal(u.go, false); assert.match(u.est, /같은 방 그림 1장의 깊이를 재는 중/); assert.equal(await c.prepare(), null); c.exToggle(0); assert.equal(c.getUi().go, true); c.exToggle(0);
  await g.free('x'); u = c.getUi(); assert.equal(u.go, true); assert.match(u.est, /그림 3장을 보내요/); await c.exAdd(target('d', { src: 'dead:d' })); assert.equal(c.getUi().go, true); c.close();
});
test('다시 찾지 못한 같은 방 그림도 말없이 빠지지 않는다', async () => {
  await left(); const { c, opening } = await openWindow('A', { resolveResult: async (id: string) => (id === 'y' ? null : target(id)) }); await opening; assert.deepEqual(names(c), ['x', 'y', 'z']); c.close();
});
test('기준을 바꾸면 창 머리의 작은 그림도 새 그림이다', async () => {
  measured('A'); const g = depthGate(); const { c, opening } = await openWindow('A', { depth: g.depth }); await opening; assert.equal(c.getUi().base.thumb, 'thumb:src:A');
  const next = c.open(target('B')); assert.deepEqual([c.getUi().base.name, c.getUi().base.thumb], ['B', '']); await nap(10); assert.equal(c.getUi().base.thumb, 'thumb:src:B', '깊이를 재는 동안에도'); await g.free('B'); await next; c.orbit(10); assert.equal(c.getUi().base.thumb, 'thumb:src:B'); c.close();
});
