import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import type { MeshLambertMaterial, PointLight, SpotLight, WebGLRenderer } from 'three';
import type { OfficeLightInput } from '../src/features/office/render/light/OfficeLighting.ts';

// 실제 OfficeLighting의 설정과 재질을 한 묶음에서 실행한다. GPU 렌더링과 시간 측정은 별도 프리뷰에서 한다.
const bundle = await build({
  stdin: {
    contents: [
      "export { Group, Mesh, MeshBasicMaterial, ShaderLib, Texture, Vector2 } from 'three';",
      "export { OfficeLighting } from './light/OfficeLighting.ts';",
      "export { createOfficeLightLook, OfficeLitSwap } from './light/officeLit.ts';",
      "export { setOfficeRenderSettings } from './officeRenderSettings.ts';",
    ].join('\n'),
    resolveDir: process.cwd() + '/src/features/office/render', loader: 'ts',
  },
  format: 'esm', platform: 'node', bundle: true, write: false, logLevel: 'silent',
});
type Render = typeof import('../src/features/office/render/light/OfficeLighting.ts')
  & typeof import('../src/features/office/render/light/officeLit.ts')
  & typeof import('../src/features/office/render/officeRenderSettings.ts')
  & typeof import('three');
const { OfficeLighting, createOfficeLightLook, OfficeLitSwap, setOfficeRenderSettings,
  Mesh, Group, MeshBasicMaterial, Texture } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64')) as Render;

test('같은 실내에서 최적화 전환 시 꺼진 손전등만 빼고 창빛과 실제 점광원은 그대로 유지한다', t => {
  const renderer = { shadowMap: { enabled: false, autoUpdate: true, needsUpdate: false } } as WebGLRenderer;
  const room = new Group(), lighting = new OfficeLighting(renderer, { bands: 5, dither: .5 });
  t.after(() => { lighting.dispose(); setOfficeRenderSettings({ optimized: true }); });
  lighting.setLayout({ props: [], wallItems: Array.from({ length: 4 }, (_, i) => ({
    id: String(i), kind: 'window', side: 'N', line: 0, from: i * 3, to: i * 3 + 2, y0: .5, y1: 2,
  })) });
  const fires = Array.from({ length: 10 }, (_, x) => ({ x, y: 1, z: 1, color: 0xffda90, reach: 2, power: 2, decay: 1.5 }));
  const read = (optimized: boolean) => {
    setOfficeRenderSettings({ optimized });
    lighting.step({ dark: true, indoor: true, fx: true, weather: 'sun', minutes: 780, blind: 0,
      me: { x: 1, z: 1 }, hands: [], reduce: false, fires }, 1 / 60);
    lighting.prepare(room);
    const lights: (SpotLight | PointLight)[] = [];
    room.traverseVisible(o => {
      if ((o as SpotLight).isSpotLight || (o as PointLight).isPointLight) lights.push(o as SpotLight | PointLight);
    });
    return {
      count: lights.length,
      on: lights.filter(l => l.intensity > 0).map(l => [l.id, l.intensity, l.color.getHex(), l.position.toArray(), l.distance]),
    };
  };
  const before = read(false), after = read(true);
  assert.equal(before.count, 19);
  assert.equal(after.count, 14);
  assert.equal(after.on.length, 14);
  assert.deepEqual(after.on, before.on);
  assert.deepEqual(read(false), before);
});

test('공유한 가구의 면에서 매번 색을 변환하지 않고, 원본과 조명 재질 어느 쪽의 수정도 놓치지 않는다', t => {
  setOfficeRenderSettings({ optimized: true });
  const source = new MeshBasicMaterial(), swap = new OfficeLitSwap(createOfficeLightLook()), room = new Group();
  const panels = Array.from({ length: 100 }, () => new Mesh(undefined, Array(6).fill(source)));
  room.add(...panels);
  const first = panels[0].material;
  const texture = new Texture();
  t.after(() => { texture.dispose(); swap.dispose(); source.dispose(); setOfficeRenderSettings({ optimized: true }); });
  let conversions = 0;
  const getHex = source.color.getHex.bind(source.color);
  source.color.getHex = () => { conversions++; return getHex(); };
  swap.sync(room);
  const twin = panels[0].material[0] as MeshLambertMaterial;
  conversions = 0;
  swap.sync(room);
  assert.equal(conversions, 0);
  source.color.setRGB(.32, .65, .9);
  source.visible = false;
  source.map = texture;
  swap.sync(room);
  assert.equal(conversions, 1);
  assert.ok(panels.every(p => p.material.every(m => m === twin)));
  assert.ok(twin.color.equals(source.color));
  assert.equal(twin.visible, false);
  assert.equal(twin.map, texture);
  twin.opacity = .47;
  twin.color.setRGB(.8, .4, .2);
  swap.sync(room);
  assert.equal(source.opacity, .47);
  assert.ok(twin.color.equals(source.color));
  setOfficeRenderSettings({ optimized: false });
  conversions = 0;
  swap.sync(room);
  assert.equal(conversions, 600);
  twin.opacity = .85;
  swap.restore(room);
  assert.equal(source.opacity, .85);
  assert.equal(panels[0].material, first);
});

test('손전등을 끈 버전은 지도를 만들지 않고 실제 손전등 세 개의 그림자는 켜진 동안 매번 갱신한다', t => {
  const renderer = { shadowMap: { enabled: false, autoUpdate: true, needsUpdate: false } } as WebGLRenderer;
  const room = new Group(), lighting = new OfficeLighting(renderer, { bands: 5, dither: .5 });
  t.after(() => { lighting.dispose(); setOfficeRenderSettings({ optimized: true }); });
  const frame = (hands: OfficeLightInput['hands']) => {
    lighting.step({ dark: true, indoor: true, fx: true, weather: 'sun', minutes: 300, blind: 0,
      me: { x: 1, z: 1 }, hands, reduce: false }, 1 / 60);
    lighting.prepare(room);
    return renderer.shadowMap.needsUpdate;
  };
  setOfficeRenderSettings({ optimized: true });
  assert.equal(frame([]), false);
  const spots: SpotLight[] = [];
  room.traverse(o => { if ((o as SpotLight).isSpotLight && o.castShadow) spots.push(o as SpotLight); });
  assert.equal(spots.length, 3);
  assert.ok(spots.every(s => !s.visible && s.shadow.needsUpdate));
  setOfficeRenderSettings({ optimized: false });
  assert.ok(frame([]));
  assert.ok(spots.every(s => s.visible && s.shadow.needsUpdate));
  setOfficeRenderSettings({ optimized: true });
  // WebGLShadowMap이 첫 장을 마친 뒤 지우는 플래그.
  for (const s of spots) s.shadow.needsUpdate = false;
  assert.equal(frame([]), false);
  const hands = Array.from({ length: 16 }, (_, i) => ({ u: String(i), x: i + 1, z: 1, angle: .1 * i, lift: 0 }));
  assert.ok(frame(hands));
  assert.ok(lighting.activeShadows && spots.every(s => s.visible && s.shadow.autoUpdate));
  assert.ok(frame(hands));
  assert.ok(frame(hands.map(h => ({ ...h, x: h.x + .07 }))));
  assert.equal(frame([]), false);
  assert.equal(lighting.activeShadows, false);
  setOfficeRenderSettings({ optimized: false });
  assert.ok(frame([]));
});
