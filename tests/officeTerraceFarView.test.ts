// 2026-12-19 한솔 피드백(v1.170.1):
//  - 맑은 날 건물 그림자가 테라스를 거의 다 덮었다 — 그림 속 해가 우리 건물 너머에 있고 겨울 한낮 해가 낮아서(약 29°).
//    빛 · 그림자를 만들 때만 해를 조금 높게 친다(하늘에 그리는 해는 그대로).
//  - 크게 물러나면 야경을 보려는 것: 사무실 · 테라스를 화면 아래쪽으로.
//  - 물러날수록 · 기울기를 낮출수록 먼 풍경은 더 촘촘하게(그 전에는 거꾸로 도트가 굵어졌다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { officeTerraceLift, terraceZoomSpan } from '../src/features/office/domain/officeCamera.ts';

const bundle = await build({
  stdin: { contents: `export {terraceShadeElevation,terraceOutlookSpan} from './OfficeTerrace.ts';`, resolveDir: process.cwd() + '/src/features/office/render' },
  format: 'esm', platform: 'node', bundle: true, write: false, logLevel: 'silent',
});
const { terraceShadeElevation, terraceOutlookSpan } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')) as {
  terraceShadeElevation: (e: number) => number; terraceOutlookSpan: (pitch: number, far: number) => number;
};
const read = (path: string) => readFileSync(path, 'utf8');

test('그림자의 해 높이: 지평선 가까이는 그대로, 겨울 한낮은 벽 쪽 일부에만 그림자가 지는 높이', () => {
  for (const e of [-10, 0, 1, 2]) assert.equal(terraceShadeElevation(e), e, `${e}° 는 그대로(해 뜰 때 · 질 때의 긴 그림자)`);
  const winter = terraceShadeElevation(29);
  assert.ok(winter > 50 && winter < 56, `겨울 한낮 29° → ${winter.toFixed(1)}°`);
  // 벽 3m 의 그림자가 데크(약 4m)의 절반 남짓 아래로.
  assert.ok(3 / Math.tan(winter * Math.PI / 180) < 2.5);
  const summer = terraceShadeElevation(76);
  assert.ok(summer >= 76 && summer < 90);
  let before = -Infinity;
  for (let e = -5; e <= 90; e += 0.5) {
    const lifted = terraceShadeElevation(e);
    assert.ok(lifted >= before - 1e-9, `높이가 오를수록 그림자의 해도 오른다(${e}°)`);
    assert.ok(lifted >= Math.min(e, 90) - 1e-9 && lifted <= 90, `실제보다 낮아지지 않는다(${e}°)`);
    before = lifted;
  }
  assert.match(read('src/features/office/render/OfficeTerrace.ts'), /const e=terraceShadeElevation\(moon\?L\.moonE:L\.e\)\*Math\.PI\/180/, '빛 · 그림자의 방향이 이 높이를 쓴다');
});

test('먼 풍경의 촘촘함: 기본 거리 · 기울기는 예전 그대로, 멀리 · 낮은 기울기일수록 촘촘하게', () => {
  const old = (pitch: number) => Math.max(0.9, Math.min(1.36, 1.16 + (pitch - 0.87) * 0.92));
  for (const pitch of [0.87, 1, 1.2, 1.4]) assert.equal(terraceOutlookSpan(pitch, 1), Math.max(1.16, old(pitch)), `기본 거리 · 기울기 ${pitch} 는 예전 값`);
  assert.equal(terraceOutlookSpan(0.87, 0.5), terraceOutlookSpan(0.87, 1), '가까이 가도 굵어지지 않는다');
  let prev = 0;
  for (const far of [1, 1.5, 2, 3, 4, 6, 8, 16]) {
    const span = terraceOutlookSpan(0.87, far);
    assert.ok(span >= prev, `멀수록 촘촘하다(far ${far})`);
    prev = span;
  }
  assert.ok(terraceOutlookSpan(0.87, 4) > 1.16 * 1.9, '네 배 멀리서는 두 배쯤 촘촘하다');
  // 기울기를 낮추면(멀리 바라보면) 촘촘해진다 — 예전에는 거꾸로 굵어졌다(0.9 까지).
  assert.ok(terraceOutlookSpan(0.52, 1) > terraceOutlookSpan(0.87, 1));
  assert.ok(terraceOutlookSpan(0.52, 1) > old(0.52));
  // 아주 멀리서도 예전의 2.5 배에서 멈춘다(사진처럼 보이지 않게).
  assert.ok(terraceOutlookSpan(0.35, 1000) <= 1.16 * 2.5 + 1e-9);
  assert.equal(terraceOutlookSpan(0.87, Number.NaN), 1.16);
  const terrace = read('src/features/office/render/OfficeTerrace.ts');
  assert.match(terrace, /terraceOutlookSpan\(pitch,far\),t,reduce,width,height,dotScale\)/, '먼 풍경이 이 값을 쓴다');
});

test('기본 거리에서는 이동이 우선이고 뒤를 볼 때 옥상 자리를 더 많이 비운다', () => {
  for (const far of [0.5,1,NaN]) assert.equal(officeTerraceLift(far,2,50,0),0);
  let last = 0;
  for (let i=0;i<500;i++) {
    const far=1+i/50, lift=officeTerraceLift(far,2,50,0);
    assert.ok(lift>=last && lift-last<.01);
    assert.ok(lift>=officeTerraceLift(far,0,50,0));
    assert.ok(officeTerraceLift(far,2,30,0)>=lift);
    assert.ok(officeTerraceLift(far,2,30,-.7)<=.050001);
    last=lift;
  }
  assert.ok(last>.29 && last<.33);
  assert.equal(officeTerraceLift(8,0,50,0),officeTerraceLift(8,4,50,0));
  const stage=read('src/features/office/render/OfficeStage.ts');
  assert.match(stage,/!landscape && this\.viewFits/);
  assert.match(stage,/camera\.setViewOffset/);
  assert.match(stage,/camera\.clearViewOffset/);
});

test('테라스는 휠을 연달아 굴려도 첫 장에서 폭이 뛰지 않고 목표 거리까지 수렴한다', () => {
  for(const start of [.25,.5,2,4]) {
    assert.equal(terraceZoomSpan(start,0),start);
    assert.ok(Math.abs(terraceZoomSpan(start,1/60)/start-1)<.01);
    let error=Math.abs(1-start);
    for(let i=1;i<=40;i++){
      const next=Math.abs(1-terraceZoomSpan(start,i/60));
      assert.ok(next<=error);
      error=next;
    }
    assert.equal(error,0);
  }
});

test('서교동 정면에서는 상층부를 더 보여 주되 발밑과 최대 축소 구도는 유지한다', () => {
  assert.equal(officeTerraceLift(1, 2, 41, 0, true), .174);
  assert.equal(officeTerraceLift(1, 0, 41, 0, true), 0);
  assert.ok(officeTerraceLift(1, 2, 41, -.55, true) < .07);
  assert.equal(officeTerraceLift(4, 2, 41, 0, true), officeTerraceLift(4, 2, 41, 0));
});

test('서교동 탑뷰에서는 지평선과 데크를 올리던 구도가 점진적으로 사라진다', () => {
  for (const far of [1, 2, 4, 8]) {
    let before = officeTerraceLift(far, 2, 55, 0, true);
    assert.ok(before > 0);
    for (let tilt = 56; tilt <= 80; tilt++) {
      const next = officeTerraceLift(far, 2, tilt, 0, true);
      assert.ok(next <= before && before - next < .025);
      before = next;
    }
    assert.equal(before, 0);
  }
});
