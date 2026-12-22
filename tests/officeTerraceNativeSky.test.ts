import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, NearestFilter, NoBlending, ShaderMaterial, WebGLRenderTarget } from 'three';
import type { WebGLRenderer } from 'three';
import { TerraceView, VIEW_W } from '../src/features/office/render/terraceView.ts';

// 렌더러의 상태 전환과 도트 표의 범위를 검사한다. 실제 화면의 픽셀 비교는 WebGL 프리뷰에서 별도로 한다.
function fixture() {
  const view = new TerraceView();
  const scene = new WebGLRenderTarget(1920, 1080);
  const state = {
    current: scene, face: 0, mip: 0, enabled: true, fail: false,
    frames: [] as { material: ShaderMaterial; target: WebGLRenderTarget }[],
  };
  const renderer = {
    getRenderTarget: () => state.current,
    getActiveCubeFace: () => state.face,
    getActiveMipmapLevel: () => state.mip,
    setRenderTarget(target: WebGLRenderTarget, face = 0, mip = 0) {
      state.current = target; state.face = face; state.mip = mip;
    },
    extensions: { has: () => state.enabled },
    render(mesh: Mesh) {
      if (state.fail) throw new Error('draw interrupted');
      state.frames.push({ material: mesh.material as ShaderMaterial, target: state.current });
    },
  } as unknown as WebGLRenderer;
  const upper = view.mesh.children[0] as Mesh;
  const original = [view.mesh.material, upper.material];
  const at = (offset: number, time = 5, span = 2, scale = 1) => {
    view.frame(offset, .3125, .25, span, time, false, scene.width, scene.height, scale);
    view.capSky(4, scene.height);
  };
  return { view, scene, renderer, state, at, upper, original };
}

test('원경에서 구름과 건물을 도트 한 점당 한 번 칠하고 두 층이 같은 그림을 쓴다', t => {
  const { view, renderer, state, at, scene, upper } = fixture();
  t.after(() => { view.dispose(); scene.dispose(); });
  for (const offset of [-1.001, -.24, -.0001, 0, .998, 1.364]) {
    at(offset, 5 + offset, offset > .5 ? 1.17 : 2);
    assert.equal(view.prepareSky(renderer, true), 1);
    const { material, target } = state.frames.at(-1)!;
    const lower = view.mesh.material as ShaderMaterial, top = upper.material as ShaderMaterial;
    assert.equal(lower.uniforms.skyDots.value, target.texture);
    assert.equal(top.uniforms.skyDots.value, target.texture);
    assert.equal(top.uniforms.skylineBand, material.uniforms.skylineBand);
    assert.equal(top.transparent, true);
    assert.equal(material.uniforms.seconds.value, 5 + offset);
    assert.equal(target.texture.minFilter, NearestFilter);
    assert.equal(target.texture.magFilter, NearestFilter);
    assert.equal(target.depthBuffer, false);
    const { z: w, w: h } = target.viewport;
    assert.ok(w * h < scene.width * scene.height * .26);
    // 카메라가 360° 경계를 넘거나 소수 배율로 움직일 때도 각 점이 그림판 안에 있다.
    const fr = material.uniforms.frame.value, origin = material.uniforms.skyOrigin.value;
    for (let i = 0; i < scene.width; i++) {
      const u = fr.x + (i + .5) / scene.width * fr.z;
      const x = Math.floor((u - Math.floor(u)) * VIEW_W);
      const col = (x - origin.x + VIEW_W) % VIEW_W;
      assert.ok(col >= 0 && col < w);
      assert.equal((origin.x + col) % VIEW_W, x);
    }
    for (let j = 0; j < scene.height; j++) {
      const v = fr.y + (j + .5) / scene.height * fr.w;
      const row = Math.floor((1 - v) * 300) - origin.y;
      assert.ok(row >= 0 && row < h);
    }
  }
  assert.equal(state.frames.length, 6);
  assert.equal(new Set(state.frames.map(f => f.target)).size, 1);
});

test('최적화 해제, 반복되는 점이 적은 화면, 지원하지 않는 기기에서는 원래 두 층으로 돌아간다', t => {
  const { view, renderer, state, scene, at, upper, original } = fixture();
  t.after(() => { view.dispose(); scene.dispose(); });
  at(0);
  assert.equal(view.prepareSky(renderer, true), 1);
  assert.equal(view.prepareSky(renderer, false), 0);
  assert.equal(view.mesh.material, original[0]);
  assert.equal(upper.material, original[1]);
  state.enabled = false;
  assert.equal(view.prepareSky(renderer, true), 0);
  state.enabled = true;
  scene.setSize(960, 540);
  at(0, 6, 2, 2);
  assert.equal(view.prepareSky(renderer, true), 0);
  assert.equal(state.frames.length, 1);
});

test('그리기가 중단돼도 원래 그림판이 복구되고 종료 시 임시 그림판을 해제한다', () => {
  const { view, renderer, state, scene, at } = fixture();
  state.face = 2; state.mip = 1;
  at(.25);
  view.prepareSky(renderer, true);
  let released = 0;
  state.frames[0].target.addEventListener('dispose', () => released++);
  state.fail = true;
  assert.throws(() => view.prepareSky(renderer, true), /draw interrupted/);
  assert.equal(state.current, scene);
  assert.equal(state.face, 2); assert.equal(state.mip, 1);
  view.dispose(); scene.dispose();
  assert.equal(released, 1);
});

test('첫 축소와 복귀에 전경 합성과 도트 표가 같은 원경 프로그램을 재사용한다', t => {
  const { view, renderer, state, scene, at, original, upper } = fixture();
  t.after(() => { view.dispose(); scene.dispose(); });
  at(.05);
  assert.equal(view.prepareSky(renderer,true),1);
  const pass = state.frames[0].material;
  const [lower, top] = original as ShaderMaterial[];
  for (const mat of [lower,top]) {
    assert.equal(mat.vertexShader, pass.vertexShader);
    assert.equal(mat.fragmentShader, pass.fragmentShader);
    assert.deepEqual(mat.defines, pass.defines);
    assert.equal(mat.uniforms.frame, pass.uniforms.frame);
  }
  // Three의 OPAQUE 프로그램 키가 세 재질 모두 꺼져 있어야 한다.
  assert.equal(lower.blending, NoBlending);
  assert.equal(pass.blending, NoBlending);
  assert.equal(top.transparent, true);
  assert.deepEqual([pass,lower,top].map(m => m.uniforms.skyPass.value),[-1,0,1]);
  assert.equal((upper.material as ShaderMaterial).uniforms.skyPass.value,1);
  scene.setSize(960,540);
  at(.05,6,2,2);
  assert.equal(view.prepareSky(renderer,true),0);
  assert.equal(view.mesh.material,lower);
  assert.equal(upper.material,top);
});
