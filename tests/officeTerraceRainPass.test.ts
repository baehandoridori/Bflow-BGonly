import test from 'node:test';
import assert from 'node:assert/strict';
import { Camera, Mesh, NearestFilter, NoBlending, NormalBlending, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderTarget, type WebGLRenderer } from 'three';
import { TerraceRainPass } from '../src/features/office/render/TerraceRainPass.ts';

test('비가 올 때 도트 크기로 한 번만 계산하고 원래 알파와 출력 해상도로 합성한다', t => {
  const geometry = new PlaneGeometry(2, 2), pass = new TerraceRainPass(geometry);
  const scene = new Scene(), camera = new Camera(), mat = new ShaderMaterial({transparent:true});
  const saved = new WebGLRenderTarget(1920,1080);
  t.after(() => { geometry.dispose(); mat.dispose(); saved.dispose(); });
  const state = { active:saved, interrupt:false, copies:0 };
  const targets = new Set<WebGLRenderTarget>();
  const mock = {
    info:{render:{calls:1}},
    getRenderTarget:()=>state.active,
    setRenderTarget:(next:WebGLRenderTarget)=>{state.active=next;},
    render:(object: Scene | Mesh<PlaneGeometry,ShaderMaterial>)=>{
      if (object instanceof Mesh) {
        state.copies++;
        assert.equal(state.active,saved);
        assert.equal(object.material.premultipliedAlpha,true);
        assert.equal(object.material.uniforms.wetColor.value,[...targets][0].texture);
      } else {
        assert.equal(object,scene);
        assert.equal(mat.blending,NoBlending);
        assert.notEqual(state.active,saved);
        assert.equal(state.active.texture.magFilter,NearestFilter);
        assert.equal(state.active.depthBuffer,false);
        targets.add(state.active);
        if (state.interrupt) throw Error('interrupted');
      }
    },
  } as unknown as WebGLRenderer;
  for (const scale of [2,3,4,2]) {
    assert.equal(pass.draw(mock,scene,camera,mat,1920/scale,1080/scale),2);
    assert.equal([...targets][0].width,1920/scale);
    assert.equal([...targets][0].height,1080/scale);
  }
  assert.equal(targets.size,1);
  assert.equal(state.copies,4);
  state.interrupt=true;
  assert.throws(()=>pass.draw(mock,scene,camera,mat,960,540),/interrupted/);
  assert.equal(state.active,saved);
  assert.equal(mat.blending,NormalBlending);
  let released=0;
  [...targets][0].addEventListener('dispose',()=>released++);
  pass.dispose();
  assert.equal(released,1);
});
