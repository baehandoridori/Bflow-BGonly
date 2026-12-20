// 2026-12-20 한솔 피드백(v1.173.1):
//  - "방구와 라이터에 조명 라이팅 효과가 없네" — v1.173.0 은 불 꺼진 실내를 조명 효과로 볼 때만 불빛이 있었다. 이제 불이 켜진 사무실 ·
//    테라스 · 조명 효과를 끈 어두운 사무실에서도 옮겨 그리는 칸이 그림판의 깊이로 둘레를 비춘다(render/officeFireGlow.ts).
//  - "야외 풍경, 기울기나 축소를 했을 때 뒷배경이 부드럽게 움직이지 않는다" — 먼 풍경이 그림 한 점(k 칸)씩 뛰고 굵기가 툭 바뀌었다.
//    이제 화면 한 칸씩 움직이고, 굵기가 바뀌면 4×4 점 차례로 녹여 바꾼다(render/terraceView.ts 의 frame).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import type { ShaderMaterial } from 'three';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout } from '../src/shared/officeLayout.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { OFFICE_GAS_STEP, OfficeGas, officeFart } from '../src/features/office/domain/officeGas.ts';

// 그림 쪽 파일은 node 가 그대로 읽지 못하는 문법(생성자 매개변수 속성)을 쓴다 — 한 묶음으로 엮어 읽는다(three 도 그 안의 것을 쓴다).
const bundle = await build({
  stdin: {
    contents: [
      "export { Group } from 'three';",
      "export { OfficeFire } from './OfficeFire.ts';",
      "export { OFFICE_FIRE_GLOW_MAX, officeFireGlowUniforms, setOfficeFireGlow } from './officeFireGlow.ts';",
      "export { TERRACE_DOT_FADE, TerraceView, VIEW_W, terraceOutlookDots, terraceOutlookPlace } from './terraceView.ts';",
    ].join('\n'),
    resolveDir: process.cwd() + '/src/features/office/render',
    loader: 'ts',
  },
  format: 'esm', platform: 'node', bundle: true, write: false, logLevel: 'silent',
});
type Render = typeof import('../src/features/office/render/OfficeFire.ts') & typeof import('../src/features/office/render/officeFireGlow.ts')
  & typeof import('../src/features/office/render/terraceView.ts') & { Group: typeof import('three').Group };
const { Group, OfficeFire, OFFICE_FIRE_GLOW_MAX, officeFireGlowUniforms, setOfficeFireGlow, TERRACE_DOT_FADE, TerraceView, VIEW_W, terraceOutlookDots, terraceOutlookPlace } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')) as Render;

const read = (path: string) => readFileSync(path, 'utf8');

test('FG-1 no fire, no light: the screen stays exactly as before', () => {
  const fire = new OfficeFire(new Group());
  assert.deepEqual(fire.glowLights(1, false), []);
  const u = officeFireGlowUniforms();
  assert.equal(setOfficeFireGlow(u, []), 0);
  assert.equal(u.fireGlowCount.value, 0, '빛이 0 개면 셰이더가 아무것도 하지 않는다');
  fire.dispose();
});

test('FG-2 a lighter alone gives a small warm light in front of the hand', () => {
  const fire = new OfficeFire(new Group());
  const spot = { x: 3, z: 4, dir: 'R' as const };
  fire.lighter('me', true, true);
  fire.step(10, () => spot, [], () => true, false, true);
  fire.step(10.1, () => spot, [], () => true, false, true);
  const glows = fire.glowLights(10.1, true);
  assert.equal(glows.length, 1);
  assert.ok(Math.abs(glows[0].x - 3.42) < 1e-9 && glows[0].z === 4, '손 앞(바라보는 쪽)');
  assert.ok(glows[0].strength > 0.5 && glows[0].reach < 3, `작고 따뜻한 빛 (${glows[0].strength}, ${glows[0].reach})`);
  // 다른 공간(테라스 ↔ 실내)이면 비추지 않는다.
  fire.step(10.2, () => spot, [], () => false, false, true);
  assert.deepEqual(fire.glowLights(10.2, true), []);
  fire.dispose();
});

test('FG-3 a burning fart lights a wide area first, then the lighter, at most four lights; it fades when the fire is out', () => {
  const gas = new OfficeGas(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT as OfficeLayout), DEFAULT_OFFICE_LAYOUT.wallItems);
  const me = { x: 7.5, z: 6.5, dir: 'U' as const };
  for (let i = 0; i < 3; i++) { gas.fart(officeFart(me, '#b5d568')); for (let s = 0; s < Math.round(0.9 / OFFICE_GAS_STEP); s++) gas.step(); }
  const fire = new OfficeFire(new Group());
  fire.setGas(gas);
  fire.lighter('me', true, true);
  // 방구는 등 뒤에 남는다 — 돌아서서(아래쪽을 보고) 라이터를 켠다.
  const turned = { ...me, dir: 'D' as const };
  let now = 20, lit = null as { x: number; z: number } | null;
  for (let i = 0; i < 10 && !lit; i++) { lit = fire.step(now, () => turned, [], () => true, false, true).lit; now += 0.05; }
  assert.ok(lit, '짙은 방구에 불이 붙었다');
  for (let i = 0; i < 10; i++) { fire.step(now, () => turned, [], () => true, false, true); now += 0.05; }
  const glows = fire.glowLights(now, true);
  assert.ok(glows.length >= 2 && glows.length <= OFFICE_FIRE_GLOW_MAX, `${glows.length}`);
  assert.ok(glows[0].reach > 2.6 && glows[0].strength > 0.5, '첫째는 번지는 불길의 넓은 빛');
  assert.ok(glows.some((glow) => glow.reach === 2.3), '라이터의 빛도 있다');
  for (let i = 0; i < 1000 && fire.active; i++) { fire.step(now, () => null, [], () => true, false, true); now += 0.05; }
  assert.equal(fire.active, false, '다 타서 꺼졌다');
  assert.deepEqual(fire.glowLights(now, true), [], '빛도 없다');
  fire.dispose();
});

test('FG-4 the light goes in four at most, and is lifted when the dark screen is multiplied afterwards', () => {
  const u = officeFireGlowUniforms();
  const glows = Array.from({ length: 6 }, (_, i) => ({ x: i, y: 1, z: 2, color: 0xffb35a, strength: 0.5, reach: 2 }));
  assert.equal(setOfficeFireGlow(u, glows, 2), OFFICE_FIRE_GLOW_MAX);
  assert.equal(u.fireGlowLift.value, 2);
  assert.deepEqual(u.fireGlowAt.value[3].toArray(), [3, 1, 2, 2]);
  assert.equal(u.fireGlowTint.value[0].w, 0.5);
  setOfficeFireGlow(u, glows, Number.NaN);
  assert.equal(u.fireGlowLift.value, 1, '이상한 값이면 키우지 않는다');
  // 옮겨 그리는 칸: 실내 · 테라스 둘 다 비추고, 조명 효과로 보는 불 꺼진 실내(진짜 점광원이 비춘다)는 쓰지 않는다.
  const blit = read('src/features/office/render/OfficeTerrace.ts');
  assert.match(blit, /if\(fireGlowCount>0\.\)gl_FragColor\.rgb=fireGlowLit\(src\.rgb,src\.rgb,src\.a,floor\(vUv\*screenDots\)\);/);
  assert.match(blit, /if\(fireGlowCount>0\.\)rgb=fireGlowLit\(rgb,src\.rgb,src\.a,dotPos\);/);
  const stage = read('src/features/office/render/OfficeStage.ts');
  assert.match(stage, /const glows = this\.fire\?\.active && mode !== 'lit' \? this\.fire\.glowLights\(began \/ 1000, this\.reduce\) : \[\];/);
});

test('TS-1 the far view keeps whole dots, but moves one screen dot at a time', () => {
  assert.equal(terraceOutlookDots(2.4, 1, 0), 2, '처음은 반올림');
  assert.equal(terraceOutlookDots(2.6, 1, 2), 2, '문턱을 조금 넘은 정도로는 바꾸지 않는다');
  assert.equal(terraceOutlookDots(2.7, 1, 2), 3);
  assert.equal(terraceOutlookDots(1.3, 1, 2), 1);
  assert.equal(terraceOutlookDots(1, 3, 1), 3, '하한');
  // 지평선을 정하는 자리가 하늘 고정(맨 윗줄을 하늘에 붙이기)에 걸리지 않는 범위에서 본다.
  const width = 1920, height = 1080;
  for (const k of [1, 2, 3, 4]) {
    let lastPx: number | null = null, lastCol: number | null = null, moved = 0;
    for (let i = 0; i < 400; i++) {
      const horizon = 0.01 + i * 0.0006, centre = 0.37 + i * 0.00002;
      const { frame, horizonPx } = terraceOutlookPlace(k, horizon, centre, width, height);
      const span = height / (frame[3] * k);
      const col = frame[0] * VIEW_W * k, row = (1 - frame[1]) * span * k;
      assert.ok(Math.abs(col - Math.round(col)) < 1e-6 && Math.abs(row - Math.round(row)) < 1e-4, `점의 경계가 화면 칸에 붙는다 (k ${k})`);
      assert.ok(Math.abs(frame[2] * VIEW_W * k - width) < 1e-6, 'k×k 그대로');
      if (lastPx !== null) { assert.ok(Math.abs(horizonPx - lastPx) <= 1, '지평선은 한 칸씩'); moved += Math.abs(horizonPx - lastPx); }
      if (lastCol !== null) assert.ok(Math.abs(Math.round(col) - lastCol) <= 1, '가로도 한 칸씩');
      lastPx = horizonPx; lastCol = Math.round(col);
    }
    assert.ok(moved > 100, '움직이긴 한다');
  }
  const shader = read('src/features/office/render/terraceView.ts');
  assert.match(shader, /vec4 fr=dotFade<1\.&&bayer4\(gl_FragCoord\.xy\)>=dotFade\?frameOld:frame;/, '굵기가 바뀌는 동안 4×4 점 차례로 녹여 바꾼다');
});

test('TS-2 when the dot size changes, the far view dissolves into it (at once with reduced motion)', () => {
  const view = new TerraceView();
  const u = (view.mesh.material as ShaderMaterial).uniforms;
  view.frame(0, 0.5, 0.25, 1.16, 10, false, 640, 360, 3);
  assert.equal(view.dotPx, 1);
  assert.equal(u.dotFade.value, 1, '처음은 바로');
  view.frame(0, 0.5, 0.25, 0.5, 10.1, false, 640, 360, 3);
  assert.equal(view.dotPx, 2);
  assert.equal(u.dotFade.value, 0, '바뀌는 순간은 앞의 굵기');
  view.frame(0, 0.5, 0.25, 0.5, 10.1 + TERRACE_DOT_FADE / 2, false, 640, 360, 3);
  assert.ok(Math.abs(u.dotFade.value - 0.5) < 1e-9, '반쯤 녹았다');
  view.frame(0, 0.5, 0.25, 0.5, 10.1 + TERRACE_DOT_FADE, false, 640, 360, 3);
  assert.equal(u.dotFade.value, 1, '다 바뀌었다');
  view.frame(0, 0.5, 0.25, 1.16, 11, true, 640, 360, 3);
  assert.equal(view.dotPx, 1);
  assert.equal(u.dotFade.value, 1, "움직임 '최소'면 바로 바꾼다");
  view.dispose();
});
