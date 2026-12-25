import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

// BAE경 '다른 각도로': 그림을 잡고 끄는 손 → 카메라 (설계 5.6, src/features/bae-gyeong/angle/drag.ts · controller.ts).
// 입체 판은 엔진 시험과 같은 진짜 깊이 값으로 짓는다 (거실 · 교실 · 실외 주차장).
const FIX = 'tests/fixtures/bae/angle', A = './src/features/bae-gyeong/angle';
const probe = await import(pathToFileURL(`${FIX}/engineProbe.mjs`).href) as any;
const meta = JSON.parse(fs.readFileSync(`${FIX}/disp/disp.json`, 'utf8'));
const out = await build({
  stdin: { contents: `export * from '${A}/drag'; export { ANG } from '${A}/engine'; export { AngleController, angleMemory } from '${A}/controller';`, resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', write: false, alias: { '@': './src' }, logLevel: 'silent',
});
const M = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`) as any;
const { ANG, turnCam, dragCam, wheelCam, keyCam, pinchCam, pickCam, flyAt, wallPose, wallOfYaw } = M;

const disp = (id: string) => probe.decodeDisp(fs.readFileSync(`${FIX}/disp/${id}.u16.br`), meta[id], zlib);
const setOf = (id: string) => { const D = disp(id), p = probe.PLACES[id]; return ANG.build(D.disp, D.dw, D.dh, 2048, 1152, { kind: p.kind, hfov: p.hfov, h: p.h }); };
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
