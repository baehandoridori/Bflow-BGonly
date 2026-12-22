// 2026-12-20 한솔 피드백(v1.173.1):
//  - "방구와 라이터에 조명 라이팅 효과가 없네" — v1.173.0 은 불 꺼진 실내를 조명 효과로 볼 때만 불빛이 있었다. 이제 불이 켜진 사무실 ·
//    테라스 · 조명 효과를 끈 어두운 사무실에서도 옮겨 그리는 칸이 그림판의 깊이로 둘레를 비춘다(render/officeFireGlow.ts).
//  - "야외 풍경, 기울기나 축소를 했을 때 뒷배경이 부드럽게 움직이지 않는다" — 먼 풍경이 그림 한 점(k 칸)씩 뛰고 굵기가 툭 바뀌었다.
//    그림판이 바뀌어도 화면에서 보는 원경의 폭과 중심이 같은지 검사한다.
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
      "export { TerraceView, VIEW_W, terraceOutlookDots, terraceOutlookPlace } from './terraceView.ts';",
    ].join('\n'),
    resolveDir: process.cwd() + '/src/features/office/render',
    loader: 'ts',
  },
  format: 'esm', platform: 'node', bundle: true, write: false, logLevel: 'silent',
});
type Render = typeof import('../src/features/office/render/OfficeFire.ts') & typeof import('../src/features/office/render/officeFireGlow.ts')
  & typeof import('../src/features/office/render/terraceView.ts') & { Group: typeof import('three').Group };
const { Group, OfficeFire, OFFICE_FIRE_GLOW_MAX, officeFireGlowUniforms, setOfficeFireGlow, TerraceView, VIEW_W, terraceOutlookDots, terraceOutlookPlace } =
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

test('TS-1 원경의 실제 폭과 지평선은 그림판 해상도에 따라 뛰지 않는다', () => {
  for (const span of [1.16, 1.6, 2.1, 2.9]) {
    for (const [w,h] of [[1376,834], [1920,1080], [3840,2160], [5120,1440]]) {
      const ref = terraceOutlookDots(w, h, 1, span);
      for (const scale of [1, 2, 3, 4, 5, 6]) {
        const k = terraceOutlookDots(w / scale, h / scale, scale, span);
        assert.ok(Math.abs(ref - k * scale) < 1e-9);
        assert.ok(k * scale >= 2);
        const { frame, horizonPx } = terraceOutlookPlace(k, .341, -.4, w / scale, h / scale);
        assert.ok(frame[2] <= .7500001);
        assert.ok(Math.abs((frame[0] + frame[2] / 2 + .4) * VIEW_W * k) <= .50001);
        assert.ok(Math.abs(horizonPx * scale - h * .341) <= scale / 2 + 1e-8);
      }
    }
  }
});

test('TS-2 실제 원경은 첫 휠 장과 급반전에서도 한 위치만 그린다', () => {
  const view = new TerraceView();
  const u = (view.mesh.material as ShaderMaterial).uniforms;
  try {
    for (const reduce of [false, true]) {
      let before: number | undefined;
      for (const scale of [2,1,2,1,2,3,1]) {
        view.frame(.2,.35,.25,1.16,10,reduce,1376 / scale,834 / scale,scale);
        const repeat = u.frame.value.z;
        if (before) assert.ok(Math.abs(repeat - before) < 1e-9);
        before = repeat;
        assert.ok(Math.abs(view.horizonPx * scale - .35 * 834) <= scale / 2);
        assert.equal(u.frameOld, undefined);
      }
    }
  } finally { view.dispose(); }
});

test('TS-3 기울기와 거리에 따른 원경의 점 간격과 이동은 연속적이다', () => {
  let previous = 0;
  for (let i=0;i<400;i++) {
    const pitch = terraceOutlookDots(1920, 1080, 1, 1.16 + i / 200);
    if(i) assert.ok(previous >= pitch && previous - pitch < .015);
    previous = pitch;
  }
  for (const k of [1,2,3,4]) {
    let last = 0;
    for(let i=0;i<400;i++) {
      const {frame,horizonPx} = terraceOutlookPlace(k, .01+i*.0006, .37+i*.00002, 1920, 1080);
      const x = frame[0] * VIEW_W * k;
      assert.ok(Math.abs(Math.round(x) - x) < 1e-6 && Number.isInteger(horizonPx));
      if (i) assert.ok(Math.abs(last - x) <= 1.00001);
      last=x;
    }
  }
});
