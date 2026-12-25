/** BAE경 다른 각도: 그래픽 문맥을 잃었다가 다시 얻기. 판이 비어 있으면 회색 그림이 그려지고, 그대로 보내면 돈만 든다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { openAngle } from './helpers/baeAngleRig.ts';

// 아무것도 그리지 않는 그림판
const ctx = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true });
const cv = () => ({ width: 320, height: 200, clientWidth: 320, clientHeight: 200, getContext: () => ctx, style: {}, hidden: false, toDataURL: () => 'data:,', classList: { toggle() {}, add() {}, remove() {} } });
(globalThis as any).document ??= { createElement: cv }; (globalThis as any).window ??= globalThis;
/** 장면 하나와 더한 그림을 몇 장 들고 있는지만 아는 가짜 그래픽. lose() 뒤에는 비어 있다. */
function opened(o: { dead?: boolean } = {}) {
  const c = openAngle({ still: () => true }), did: string[] = []; let n = 3;
  c.els = { plan: cv(), planUi: cv(), view: cv(), paint: cv(), note: cv(), noteText: { hidden: true, style: {} }, planWrap: cv(), viewWrap: cv(), vpDot: null }; c.img = {}; for (const e of c.ex) e.img = {};
  const need = (what: string) => { if (!n) throw new Error('빈 판을 그렸다'); did.push(what); };
  c.gl = {
    key: c.sceneKey(), ready: () => !o.dead, count: () => n, canMerge: true, dispose() {}, setScene: () => { if (o.dead) throw new Error('nowebgl'); did.push('scene'); n = 1; }, setExtras: (l: unknown[]) => { if (!n) return; did.push(`extras ${l.length}`); n = 1 + l.length; },
    copy: () => { need('copy'); return cv(); }, unseen: () => { need('unseen'); return { grey: 0.2, smear: 0, under: 0, all: 0.2 }; }, shares: () => { need('shares'); return { by: [0.2, 0.5, 0.2, 0.1] }; },
  };
  return { c, did, lose: () => { n = 0; did.length = 0; } };
}
test('문맥을 잃으면 그리기 전에 장면을 다시 올린다. 더한 그림도 그대로', () => {
  const { c, did, lose } = opened(); c.flush(); assert.deepEqual(did, ['copy'], '잃지 않았으면 다시 올리지 않는다');
  lose(); c.flush(); assert.deepEqual(did, ['scene', 'extras 2', 'copy']); assert.deepEqual(c.ex.map((e: any) => e.status), ['ready', 'ready']);
  lose(); c.orbit(20); c.measureNow(); assert.deepEqual(did, ['scene', 'extras 2', 'unseen', 'shares']); assert.equal(c.getUi().gap, 20); c.close();
});
test('꺼 둔 그림은 다시 올리지 않는다', () => { const { c, did, lose } = opened(); c.exToggle(0); lose(); c.flush(); assert.deepEqual(did, ['scene', 'extras 1', 'copy']); c.close(); });
test('다시 얻지 못하면 더한 그림을 버리지 않고, 다시 해 볼 수 있게 알려 준다', () => {
  const o = { dead: true }; const { c, did, lose } = opened(o); c.orbit(20); const at = c.cam; lose(); c.flush();
  const { wait } = c.getUi(); assert.deepEqual([wait.on, wait.title, wait.retry], [true, '입체 판이 멈췄어요', true]); assert.deepEqual(c.ex.map((e: any) => e.status), ['ready', 'ready']);
  c.retry(); assert.equal(c.getUi().wait.on, true); o.dead = false; c.retry(); assert.equal(c.getUi().wait.on, false); assert.deepEqual([c.cam, did.slice(0, 2)], [at, ['scene', 'extras 2']], '카메라와 더한 그림이 그대로 돌아온다'); c.close();
});
test('빈 판을 보내지 않는다: 다시 얻지 못하면 그리기를 시작하지 않는다', async () => {
  const { c, lose } = opened({ dead: true }); c.orbit(20); lose(); assert.equal(await c.prepare(), null); assert.equal(c.getUi().wait.on, true); assert.equal(c.drawing, false); c.close();
});
