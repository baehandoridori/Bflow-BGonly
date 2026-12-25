/** BAE경 다른 각도: 구석의 작은 칸 누르기 (진짜 창처럼 이벤트로). */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeScreen, fire, measured, openWindow, tap } from './helpers/baeAngleRig.ts';

beforeEach(() => { fakeScreen(); measured('A'); });
const small = (el: any) => { el.clientWidth = 268; el.clientHeight = 151; };
/** 도면이 구석에 있는 창 */
async function opened() { const w = await openWindow('A'); await w.opening; small(w.els.planUi); w.c.orbit(30); return w; }

test('구석의 도면을 두 번 눌러도 도면이 크게 남고, 카메라는 그대로다', async () => {
  const { c, els } = await opened(); const cam = c.cam; tap(els.planUi, 4, 4, { at: 100 }); assert.equal(c.planBig, true);
  tap(els.paint, 130, 100, { at: 280 }); fire(els.paint, 'dblclick', { clientX: 130, clientY: 100, timeStamp: 285 }); assert.equal(c.planBig, true); assert.equal(c.cam, cam);
  tap(els.paint, 130, 100, { at: 2000 }); assert.equal(c.planBig, false, '천천히 다시 누르면 돌아온다'); tap(els.planUi, 4, 4, { at: 2150 }); assert.equal(c.planBig, false); assert.equal(c.cam, cam); c.close();
});
test('두 번 누르기의 둘째가 방금 커진 쪽에 떨어져도 카메라가 움직이지 않는다 (구석의 두 칸은 높이가 다르다)', async () => {
  const { c, els } = await opened(); const cam = c.cam; tap(els.planUi, 60, 20, { at: 100 }); els.planUi.clientWidth = 960; els.planUi.clientHeight = 600; tap(els.planUi, 700, 60, { at: 230 }); assert.equal(c.cam, cam, '커진 도면의 바닥');
  tap(els.planUi, 700, 60, { at: 900 }); assert.notEqual(c.cam, cam, '천천히 누르면 그 자리로 간다'); const then = c.cam;
  tap(els.paint, 130, 70, { at: 2000 }); assert.equal(c.planBig, false); tap(els.paint, 600, 300, { at: 2130 }); fire(els.paint, 'dblclick', { clientX: 600, clientY: 300, timeStamp: 2131 }); assert.equal(c.cam, then, '커진 그림'); c.close();
});
test('구석의 그림은 누르는 동안 조금 흔들려도 커진다. 4px 넘게 끌면 카메라가 움직인다', async () => {
  const { c, els } = await opened(); small(els.viewWrap); small(els.paint);
  for (const by of [[1, 0], [0, 1], [2, 3]] as [number, number][]) { c.planBig = true; const cam = c.cam; tap(els.paint, 130, 70, { by }); assert.equal(c.planBig, false, by.join()); assert.equal(c.cam, cam); }
  c.planBig = true; const cam = c.cam; tap(els.paint, 130, 70, { by: [30, 0] }); assert.equal(c.planBig, true); assert.notEqual(c.cam, cam); c.close();
});
test('누르다가 빼앗긴 것(취소)은 누른 것으로 치지 않는다', async () => {
  const { c, els } = await opened(); fire(els.planUi, 'pointerdown', { clientX: 4, clientY: 4 }); fire(els.planUi, 'pointercancel'); assert.equal(c.planBig, false);
  c.planBig = true; fire(els.paint, 'pointerdown', { clientX: 130, clientY: 70 }); fire(els.paint, 'pointercancel'); assert.equal(c.planBig, true); c.close();
});
