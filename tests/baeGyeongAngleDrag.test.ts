import test from 'node:test';
import assert from 'node:assert/strict';
import { M, openAngle as open, setOf, tick } from './helpers/baeAngleRig.ts';

// BAE경 '다른 각도로': 그림을 잡고 끄는 손 → 카메라 (설계 5.6, src/features/bae-gyeong/angle/drag.ts · controller.ts).
// 입체 판은 엔진 시험과 같은 진짜 깊이 값으로 짓는다 (거실 · 교실 · 실외 주차장).
const { ANG, turnCam, dragCam, wheelCam, keyCam, pinchCam, pickCam, flyAt, wallPose, wallOfYaw } = M;

const scenes = [['거실', setOf('living')], ['교실', setOf('classroom')], ['주차장', setOf('parking')]] as const;
const six = (c: any) => [c.pos, c.target].flat().map((v: number) => Math.round(v * 1e6) / 1e6 + 0);

for (const [name, S] of scenes) {
  const cam = ANG.presets(S).orig, i = (c: any) => ANG.info(S, c), g = { cam, info: i(cam), want: 1 };
  test(`${name}: 너비만큼 끌면 120도, 높이만큼 끌면 3.4m, 돌기는 110도까지`, () => {
    assert.ok(Math.abs(i(dragCam(S, g, 'orbit', 0.25, 0)).orbit - (g.info.orbit - 30)) < 0.6);
    assert.ok(Math.abs(i(dragCam(S, g, 'orbit', 0, 0.1)).floorH - (g.info.floorH + 0.34)) < 0.05);
    assert.ok(Math.abs(i(dragCam(S, g, 'orbit', -3, 0)).orbit) <= 110.01);
  });
  test(`${name}: 어떻게 끌어도 방 안이다`, () => {
    for (const m of ['orbit', 'look', 'move']) for (const [x, y] of [[2, 2], [-2, 1], [0.7, -3]]) { const c = dragCam(S, g, m, x, y); assert.deepEqual(six(ANG.fixCam(S, c)), six(c), `${m} ${x} ${y}`); }
  });
  test(`${name}: 고개 돌리기는 자리를, 옆으로 옮기기는 보는 방향을 지킨다`, () => {
    assert.deepEqual(dragCam(S, g, 'look', 0.2, 0.1).pos, cam.pos);
    assert.ok(Math.abs(i(dragCam(S, g, 'look', -0.9, 0)).yaw - (g.info.yaw + 0.9 * S.hfov)) < 0.01);
    for (const [x, y] of [[0.2, 0.1], [-0.4, 0.3], [2, 0]]) { const c = i(dragCam(S, g, 'move', x, y)); assert.ok(Math.abs(c.yaw - g.info.yaw) < 0.01 && Math.abs(c.pitch - g.info.pitch) < 0.01, `${x} ${y}`); }
  });
  test(`${name}: 돌았다 돌아와도 거리가 그대로`, () => { const away = turnCam(S, cam, 60, 1); assert.ok(Math.abs(i(turnCam(S, away, 0, 1)).dist - 1) < 1e-6); });
}

const S = scenes[0][1], P = ANG.presets(S), cam = P.orig, g = { cam, info: ANG.info(S, cam), want: 1 };
const dist = (c: any) => ANG.info(S, c).dist, orbit = (c: any) => ANG.info(S, c).orbit;
test('휠과 두 손가락은 거리, 25~250% 를 넘지 않는다', () => {
  assert.ok(dist(wheelCam(S, cam, 100)) > dist(cam)); assert.ok(dist(wheelCam(S, cam, 99999)) <= 2.5 + 1e-6); assert.ok(dist(wheelCam(S, cam, -99999)) >= 0.25 - 1e-6);
  assert.ok(dist(pinchCam(S, g, 2)) < dist(cam)); assert.ok(dist(pinchCam(S, g, 0)) <= 2.5 + 1e-6);
});
test('키: 화살표 2도 · 0.1m, Shift 는 고개, + 와 − 는 거리', () => {
  assert.ok(Math.abs(orbit(keyCam(S, cam, 'orbit', 'ArrowRight', false)) - orbit(cam) - 2) < 0.1);
  assert.ok(Math.abs(ANG.info(S, keyCam(S, cam, 'orbit', 'ArrowUp', false)).floorH - g.info.floorH - 0.1) < 1e-6);
  assert.deepEqual(keyCam(S, cam, 'orbit', 'ArrowRight', true).pos, cam.pos); assert.ok(ANG.info(S, keyCam(S, cam, 'look', 'ArrowRight', false)).yaw > 1.9);
  assert.ok(dist(keyCam(S, cam, 'orbit', '+', false)) < dist(cam)); assert.ok(dist(keyCam(S, cam, 'orbit', '-', false)) > dist(cam)); assert.equal(keyCam(S, cam, 'orbit', 'a', false), null);
});
test('투시만: 소실점이 손을 따라간다', () => {
  assert.deepEqual(dragCam(S, { ...g, cam: ANG.vpCam(S, [0, 0]) }, 'vp', 0.1, 0.1).shift, [0.2, -0.2]);
  assert.deepEqual(keyCam(S, ANG.vpCam(S, [0, 0]), 'vp', 'ArrowUp', false).shift, [0, 0.03]); assert.equal(keyCam(S, ANG.vpCam(S, [0, 0]), 'vp', '+', false), null);
});
test('날아가기의 처음과 끝', () => {
  const from = P.right45, to = P.left20;
  assert.deepEqual(flyAt(S, from, to, 0).pos, from.pos); assert.deepEqual(flyAt(S, from, to, 1), ANG.fixCam(S, to)); assert.deepEqual(flyAt(S, from, ANG.vpCam(S, [0.3, 0]), 1).shift, [0.3, 0]);
  const mid = flyAt(S, from, to, 0.5).pos; assert.ok(Math.abs(mid[0] - (from.pos[0] + to.pos[0]) / 2) < 1e-6, '가운데에서는 가운데');
});
test('벽을 고르면 그 벽을 본다', () => {
  assert.deepEqual(['front', 'right', 'back', 'left'].map((w) => wallPose(S, w).yaw), [0, 90, 180, -90]);
  for (const w of ['front', 'right', 'back', 'left']) { const q = wallPose(S, w); assert.equal(wallOfYaw(q.yaw), w); assert.ok(q.pos[0] > S.xmin && q.pos[0] < S.xmax && q.pos[2] < 0 && q.pos[2] > -S.Zback, w); }
  assert.equal(wallOfYaw(-181), 'back'); assert.equal(wallOfYaw(120), 'right');
});
test('두 번 누른 물건을 본다: 서 있는 자리는 그대로, 그 물건이 그림 가운데로', () => {
  const view = { w: 1280, h: 720 }, n = Math.floor(S.pos.length / 6) * 3 - (Math.floor(S.pos.length / 6) * 3) % 6, V = ANG.camView(S, cam, view.w, view.h);
  const p = [S.pos[n], S.pos[n + 1], S.pos[n + 2]], at = V.project(p), c = pickCam(S, cam, [at[0], at[1]], view);
  assert.deepEqual(c.pos, cam.pos); const q = ANG.camView(S, c, view.w, view.h).project(p); assert.ok(Math.hypot(q[0] - 640, q[1] - 360) < 14, JSON.stringify(q));
  assert.equal(pickCam(S, cam, [-500, -500], view), null, '아무것도 없는 곳');
  const far = { S, pose: { pos: [0, 0, 0], yaw: 0, s: 1 } }; assert.deepEqual(pickCam(S, cam, [at[0], at[1]], view, [far]).target, c.target, '더한 그림의 물건도 본다');
});
/* ── 창의 엔진 (controller.ts): 모든 길이 같은 카메라를 움직인다 ── */
test('누르기 전의 휠은 카메라를 움직이지 않는다', () => {
  const c = open(), before = c.cam; assert.equal(c.wheel(100), false); assert.equal(c.cam, before); assert.equal(c.getUi().armed, false);
  c.grab(1, 0.5, 0.5, {}); assert.equal(c.letGo(1), true, '끌지 않고 뗐다'); assert.equal(c.cam, before, '누르기만 해서는 움직이지 않는다'); assert.equal(c.getUi().armed, true);
  assert.equal(c.wheel(100), true); assert.notEqual(c.cam, before); c.close();
});
test('손잡이 · 끌기 · 키가 같은 숫자를 본다', () => {
  const c = open(); c.orbit(20); c.grab(1, 0.5, 0.5, {}); c.pull(1, 0.5 - 10 / 120, 0.5); assert.equal(c.letGo(1), false);
  assert.equal(c.getUi().orbit, 30); assert.equal(c.press({ key: 'ArrowRight', shiftKey: false }), true); assert.equal(c.getUi().orbit, 32); assert.equal(c.press({ key: 'Tab', shiftKey: false }), false); c.close();
});
test('돌았다 돌아와도 정한 거리로 돌아온다', () => {
  const c = open(); c.orbit(60); assert.ok(c.getUi().dist < 80, '벽에 막혀 가까워졌다'); c.orbit(0); assert.equal(c.getUi().dist, 100);
  c.dist(70); c.orbit(60); c.height(1.6); c.orbit(0); assert.equal(c.getUi().dist, 70); c.close();
});
test('날아가는 중에 잡으면 거기서 멈춘다', () => {
  const c = open(); c.fly('left20'); assert.equal(c.getUi().preset, 'left20', '어디로 가는지 바로 보인다'); tick(200); const mid = c.cam; assert.notDeepEqual(mid.pos, c.P.orig.pos);
  c.grab(1, 0.5, 0.5, {}); tick(700); assert.deepEqual(c.cam, mid); c.close();
});
test('날아가기가 끝나면 앞 버전의 빠른 각도와 같은 카메라다 (주문서의 문장이 그대로)', () => { const c = open(); c.fly('right45'); tick(900); assert.equal(c.cam, c.P.right45); assert.equal(c.getUi().preset, 'right45'); c.close(); });
test('날아가는 중에 창을 닫으면 멈추고, 다시 열면 가려던 자리다', () => {
  const c = open(); c.fly('left20'); tick(200); const mid = c.cam; c.close(); tick(700); assert.deepEqual(c.cam, mid); assert.equal(M.angleMemory.keep.get('base').cam.preset, 'left20');
});
test('움직임 최소면 날아가지 않고 바로 간다', () => { const c = open({ still: () => true }); c.fly('left20'); assert.equal(c.cam, c.P.left20); c.close(); });
test('끌면 하는 일을 고르면 그리기가 끝난다. 이미 고른 것을 눌러도 그렇다', () => {
  const c = open(); const now = () => [c.getUi().tool, c.getUi().mode]; c.setTool('brush'); assert.deepEqual(now(), ['brush', 'orbit']); c.setDragMode('look'); assert.deepEqual(now(), ['', 'look']);
  c.setTool('text'); c.setDragMode('look'); assert.deepEqual(now(), ['', 'look']); c.close();
});
test('그리는 동안에는 아무것도 카메라를 움직이지 않는다', () => {
  const c = open(); c.grab(1, 0.5, 0.5); c.letGo(1); c.drawing = true; const at = c.cam; c.grab(2, 0.5, 0.5); c.pull(2, 0.2, 0.2);
  assert.equal(c.wheel(100), false); assert.equal(c.press({ key: 'ArrowRight', shiftKey: false }), false); c.fly('left20'); c.setDragMode('vp'); c.look(0.5, 0.5); tick(700); assert.equal(c.cam, at); c.drawing = false; c.close();
});
test('Shift 로 끌면 고개, 두 손가락은 다가가기, 한 손가락을 떼면 거기서 이어 끈다', () => {
  const c = open(); c.grab(1, 0.5, 0.5, { shift: true }); c.pull(1, 0.4, 0.5); c.letGo(1); assert.deepEqual(c.cam.pos, [0, 0, 0]); assert.ok(ANG.info(c.S, c.cam).yaw > 1);
  const d = open(); d.grab(1, 0.4, 0.5); d.grab(2, 0.6, 0.5); d.pull(2, 0.8, 0.5); assert.equal(d.getUi().dist, 50); d.letGo(1); const at = d.cam; d.pull(2, 0.8, 0.5); assert.deepEqual(d.cam.pos.map((v: number) => +v.toFixed(6)), at.pos.map((v: number) => +v.toFixed(6))); d.letGo(2); c.close(); d.close();
});
test('투시만: 켜면 원래 자리의 소실점, 손잡이를 쓰거나 다른 방식을 고르면 풀린다', () => {
  const c = open({ still: () => true }); c.orbit(20); c.setDragMode('vp'); assert.deepEqual([c.cam.preset, c.cam.shift, c.getUi().mode], ['vp', [0, 0], 'vp']);
  c.grab(1, 0.5, 0.5); c.pull(1, 0.6, 0.5); c.letGo(1); assert.ok(Math.abs(c.cam.shift[0] - 0.2) < 1e-9); assert.equal(c.wheel(100), false, '투시만에는 거리가 없다');
  c.setDragMode('look'); assert.deepEqual([c.cam, c.getUi().mode], [c.P.orig, 'look']); c.setDragMode('vp'); c.orbit(10); assert.equal(c.getUi().mode, 'look', '손잡이를 쓰면 앞의 방식으로'); c.close();
});
test('끈 그림은 새로 그릴 곳과 보내는 그림에서 빠진다', () => {
  const c = open(), sent = () => c.exReady().map((e: any) => e.key); c.exToggle(0); assert.equal(c.getUi().chips[0].off, true); assert.deepEqual(sent(), ['b']);
  c.close(); assert.deepEqual(M.angleMemory.keep.get('base').ex.map((e: any) => e.off), [true, false], '닫았다 열어도 꺼져 있다');
  const d = open(); d.exToggle(0); d.exToggle(0); assert.deepEqual(d.exReady().map((e: any) => e.key), ['a', 'b']); d.close();
});
test('벽을 누르면 그 벽을 보고, 껐다 켜도 새 카메라는 밀리지 않는다', () => {
  const c = open(); c.exWall(1, 'left'); assert.equal(c.ex[1].pose.yaw, -90); c.exWall(0, 'back');
  assert.deepEqual(c.getUi().chips.map((x: any) => [x.n, x.wall, x.sub.split(' ')[0]]), [[1, 'back', '뒤쪽'], [2, 'left', '왼쪽']]);
  c.ex[1].pose.pos = [c.S.xmax + 0.9, 0, -2]; c.ex[1].pose.yaw = -90; c.exToggle(0); c.exToggle(0); c.set(ANG.fixCam(c.S, { pos: [99, 0, -2], target: [0, 0, -4] })); const at = c.cam; assert.ok(at.pos[0] > c.S.xmax - 0.5 + 1e-6, '더한 그림의 카메라 자리까지 간다');
  c.exToggle(1); assert.deepEqual(c.cam.pos, at.pos); c.close();
});
for (const [name, S] of scenes) test(`${name}: 도면에서 멀리 놓은 카메라(뒤쪽 벽을 보는 컷)도 잡은 자리에서 이어진다. 손잡이의 범위는 이미 놓은 카메라를 옮기지 않는다`, () => {
  const { orig } = ANG.presets(S), info = (c: any) => ANG.info(S, c), near = (a: any, b: any) => a.pos.concat(a.target).every((v: number, i: number) => Math.abs(v - [...b.pos, ...b.target][i]) < 0.02);
  const back = ANG.fixCam(S, { pos: [0.4, 0, -0.75 * S.Zback], target: [0, 0, -0.1 * S.Zback] }), i = info(back), at = { cam: back, info: i, want: i.dist }; assert.ok(Math.abs(i.orbit) > 150, `${i.orbit}`);
  assert.ok(near(dragCam(S, at, 'orbit', 0, 0), back)); assert.ok(Math.abs(Math.abs(info(dragCam(S, at, 'orbit', 0.02 * Math.sign(i.orbit), 0)).orbit) - (Math.abs(i.orbit) - 2.4)) < 0.6, '끈 만큼 돈다');
  assert.ok(Math.abs(info(keyCam(S, back, 'orbit', i.orbit > 0 ? 'ArrowLeft' : 'ArrowRight', false, i.dist)).orbit) < Math.abs(i.orbit) - 1);
  for (const far of [6, 0.1]) { const c = { ...orig, preset: null, pos: [0, 0, 0], target: [0, orig.target[1], -1 / far * 0.5] }, d = info(c).dist; if (d <= 2.5 && d >= 0.25) continue; const w = wheelCam(S, c, 1); assert.ok(Math.abs(info(w).dist / d - 1) < 0.02, `${d} → ${info(w).dist}`); }
});
test('도면에서 방향키로 돌고 다가가도 멀리 놓은 카메라가 튀지 않는다', () => {
  const c = open(), S = c.S, back = ANG.fixCam(S, { pos: [0.4, 0, -0.75 * S.Zback], target: [0, 0, -0.1 * S.Zback] }); c.set(back); const was = ANG.info(S, back); const key = (k: string) => { c.mapKey({ key: k, preventDefault() {} }); return ANG.info(S, c.cam); };
  assert.ok(Math.abs(Math.abs(key(was.orbit > 0 ? 'ArrowLeft' : 'ArrowRight').orbit) - (Math.abs(was.orbit) - 2)) < 0.5); c.set(back); const d = key('ArrowUp').dist; assert.ok(Math.abs(d - (was.dist - 0.03)) < 0.02, `${was.dist} → ${d}`); c.close();
});
