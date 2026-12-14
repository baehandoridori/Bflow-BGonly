import test from 'node:test';
import assert from 'node:assert/strict';
import { CustomBlending, DataTexture, OneFactor, ZeroFactor } from 'three';
import type { Material, Mesh, ShaderMaterial } from 'three';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp } from '../src/shared/officeLayout.ts';
import { officeDeskPlaced } from '../src/features/office/domain/officeDeskTop.ts';
import { officeFurniture } from '../src/features/office/domain/officeFurniture.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { createOfficePixels, fillOfficeRect } from '../src/features/office/domain/officePixels.ts';
import { OfficeScene } from '../src/features/office/render/OfficeScene.ts';
import { OFFICE_FINE_LAYER, OFFICE_OVER_LAYER, officeDeskModel } from '../src/features/office/render/officeDeskFine.ts';
import { officeColor } from '../src/features/office/render/officeColor.ts';

// The desk things drawn at the screen's own dots: they live on a layer the dotted world's camera does not see, the stage skips
// the whole pass when none is in sight, and a thing made of many boxes is one shape with one picture.

const painter = () => new DataTexture(new Uint8Array(4), 1, 1);
const TOP = officeFurniture('desk')!.top!.y;
function meshes(scene: OfficeScene): Mesh[] {
  const found: Mesh[] = [];
  scene.world.traverse((object) => { if ((object as Mesh).isMesh) found.push(object as Mesh); });
  return found;
}
const fineOf = (scene: OfficeScene) => meshes(scene).filter((mesh) => mesh.layers.isEnabled(OFFICE_FINE_LAYER));
const sceneOf = (layout: OfficeLayout, props: OfficeProp[] = []) => {
  const scene = new OfficeScene(painter);
  scene.setRoom(buildOfficeGrid(layout), layout);
  scene.setProps(props);
  return scene;
};
const square = (size: number, colour: string) => { const px = createOfficePixels(size, size); fillOfficeRect(px, colour, 0, 0, size, size); return px; };

test('boxes become one shape: each face keeps the colour or the picture the furniture box would give it', () => {
  const art = createOfficePixels(3, 2);
  fillOfficeRect(art, '#ff0000', 0, 0, 3, 1); fillOfficeRect(art, '#0000ff', 0, 1, 3, 1);
  const picture = { key: 'p', paint: () => art };
  const model = officeDeskModel((pen) => {
    pen.box(null, 0.2, 0.1, 0.4, 1, 2, 3, '#111111', '#222222', '#333333');
    pen.box(null, 0.2, 0.1, 0.4, 0, 0, 0, '#444444', '#555555', '#666666', { 4: picture, 2: '#777777' });
  });
  const { geometry, atlas } = model;
  const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv'), tint = geometry.getAttribute('tint');
  assert.deepEqual([model.boxes, position.count, geometry.getIndex()!.count], [2, 48, 72]);
  // +x, -x, +y, -y, +z, -z — four corners each; the first box stands on y = 2
  const tintOf = (face: number) => [tint.getX(face * 4), tint.getY(face * 4), tint.getZ(face * 4)].map((v) => Math.round(v * 255));
  const of = (hex: string) => { const { r, g, b } = officeColor(hex); return [r, g, b].map((v) => Math.round(v * 255)); };
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(tintOf), ['#333333', '#333333', '#111111', '#333333', '#222222', '#333333'].map(of));
  assert.deepEqual([6, 7, 8, 9, 10, 11].map(tintOf), ['#666666', '#666666', '#777777', '#666666', '#ffffff', '#666666'].map(of));
  const ys = [...Array(24).keys()].map((i) => Math.round(position.getY(i) * 1000) / 1000);
  assert.deepEqual([Math.min(...ys), Math.max(...ys)], [2, 2.1]);
  // what the picture's coordinates read in the one picture: the top row red, the bottom row blue; a coloured face reads white
  const read = (u: number, v: number) => { const at = (Math.floor((1 - v) * atlas.h) * atlas.w + Math.floor(u * atlas.w)) * 4; return [...atlas.data.slice(at, at + 3)]; };
  const corners = [40, 41, 42, 43].map((i) => ({ u: uv.getX(i), v: uv.getY(i), y: position.getY(i) }));
  const mid = corners.reduce((sum, { u }) => sum + u / 4, 0), top = Math.max(...corners.map(({ v }) => v)), low = Math.min(...corners.map(({ v }) => v));
  assert.ok(corners.find(({ v }) => v === top)!.y > 0.05, 'the top of the picture is at the top of the face');
  assert.deepEqual(read(mid, top - (top - low) / 4), [255, 0, 0]);
  assert.deepEqual(read(mid, low + (top - low) / 4), [0, 0, 255]);
  assert.deepEqual(read(uv.getX(0), uv.getY(0)), [255, 255, 255]);
});

test('same kind, one shape and one material; the dotted world does not see them, and nothing is left once no desk has them', () => {
  const props: OfficeProp[] = [{ id: 'a', kind: 'desk', x: 2, z: 2, rot: 0 }, { id: 'b', kind: 'desk', x: 8, z: 2, rot: 1 }];
  const scene = sceneOf(DEFAULT_OFFICE_LAYOUT, props);
  assert.equal(scene.fineShown(), false, 'empty desks: the stage has nothing to do');
  const items = officeDeskPlaced({ items: [{ kind: 'pot', x: 4, z: 5 }, { kind: 'pot', x: -8, z: 4 }] }, 1);
  scene.setDeskTops([{ id: 'a', y: TOP, items }, { id: 'b', y: TOP, items }]);
  const things = fineOf(scene);
  assert.equal(things.length, 4);
  assert.deepEqual([new Set(things.map((one) => one.geometry)).size, new Set(things.map((one) => one.material)).size], [1, 1]);
  for (const one of things) assert.equal(one.layers.isEnabled(0), false);
  assert.equal(scene.fineShown(), true);
  const kept = [things[0].geometry, things[0].material as Material, (things[0].material as ShaderMaterial).uniforms.map.value as DataTexture];
  let gone = 0;
  for (const one of kept) (one as Material).addEventListener('dispose', () => { gone++; });
  scene.setDeskTops([{ id: 'a', y: TOP, items }]);
  assert.equal(gone, 0);
  scene.setDeskTops([]);
  assert.deepEqual([gone, scene.fineShown()], [3, false]);
  scene.dispose();
});

test('a drawing goes between sixteen, sixty-four and a hundred and twenty-eight dots under the same name; the old one is let go', () => {
  const scene = sceneOf(DEFAULT_OFFICE_LAYOUT, [{ id: 'a', kind: 'desk', x: 2, z: 2, rot: 0 }]);
  scene.setDeskTops([{ id: 'a', y: TOP, items: officeDeskPlaced({ items: [{ kind: 'drawn-1', x: 0, z: 4 }] }, 1) }]);
  const standing = () => meshes(scene).filter((mesh) => Boolean((mesh.material as ShaderMaterial).uniforms?.size) && mesh.parent?.parent !== scene.world);
  const bare = new Set(standing());
  const mine = () => standing().filter((mesh) => !bare.has(mesh));
  for (const size of [16, 64, 128, 64, 16, 128]) {
    const was = mine()[0]?.material as ShaderMaterial | undefined;
    let gone = 0;
    was?.addEventListener('dispose', () => { gone++; });
    (was?.uniforms.map.value as DataTexture | undefined)?.addEventListener('dispose', () => { gone++; });
    assert.equal(scene.setDeskArt('drawn-1', square(size, '#ff0000')), true);
    const [one, ...more] = mine(), map = (one.material as ShaderMaterial).uniforms.map.value as DataTexture;
    assert.equal(more.length, 0);
    assert.equal(map.image.width, size);
    assert.deepEqual([one.layers.isEnabled(OFFICE_FINE_LAYER), one.layers.isEnabled(0), scene.fineShown()], [size !== 16, size === 16, size !== 16], `${size} dots`);
    // the see-through edge of a fine picture covers fewer samples; it does not make the canvas itself see-through (the page would shine in)
    if (size !== 16) { const { blending, blendSrc, blendDst, blendSrcAlpha, blendDstAlpha } = one.material as Material; assert.deepEqual([blending, blendSrc, blendDst, blendSrcAlpha, blendDstAlpha], [CustomBlending, OneFactor, ZeroFactor, ZeroFactor, OneFactor]); }
    assert.equal(gone, was ? 2 : 0);
    // painted again at the same size: in place
    const version = map.version;
    assert.equal(scene.setDeskArt('drawn-1', square(size, '#00ff00')), true);
    assert.ok(map.version > version && mine()[0] === one);
  }
  assert.equal(scene.setDeskArt('drawn-1', createOfficePixels(128, 64)), false, 'not a square');
  scene.dispose();
});

test('what can cover a desk thing without writing depth is drawn once more over it; a desk out of sight asks for nothing', () => {
  const layout: OfficeLayout = {
    version: 1,
    rooms: [
      { id: 'room-1', name: '사무실', rects: [{ x: 0, z: 0, w: 8, d: 4 }], floor: '#8a6f5a', wall: '#cfc8ba' },
      { id: 'room-2', name: '테라스', rects: [{ x: 0, z: 4, w: 8, d: 4 }], floor: '#8a6f5a', wall: '#8f93a6', kind: 'terrace' },
    ],
    wallItems: [], wallSkins: [{ dir: 'h', line: 0, from: 0, to: 4, kind: 'glass' }], spawn: { x: 1.5, z: 1.5, dir: 'D' }, props: [],
  } as unknown as OfficeLayout;
  const scene = sceneOf(layout, [{ id: 'a', kind: 'desk', x: 2, z: 1, rot: 0 }, { id: 't', kind: 'desk', x: 2, z: 5, rot: 0 }]);
  const clear = meshes(scene).filter((mesh) => { const material = mesh.material as Material; return !Array.isArray(mesh.material) && material.transparent && !material.depthWrite && mesh.renderOrder > 0; });
  assert.ok(clear.length > 0, 'the glass wall is there');
  for (const mesh of clear) assert.ok(mesh.layers.isEnabled(OFFICE_OVER_LAYER) && mesh.layers.isEnabled(0), mesh.name);
  const items = officeDeskPlaced({ items: [{ kind: 'mug', x: 0, z: 4 }] }, 1);
  scene.setDeskTops([{ id: 'a', y: TOP, items }]);
  scene.setSpace(0);
  assert.equal(scene.fineShown(), true);
  scene.setDeskTops([{ id: 't', y: TOP, items }]);
  assert.equal(scene.fineShown(), false, 'the terrace is not seen from inside');
  scene.setSpace(1);
  assert.equal(scene.fineShown(), true);
  scene.dispose();
});

test('a thing off its desk is built the same way on the same layer, moves without being built again, and lets its picture go once it is home', () => {
  const scene = sceneOf(DEFAULT_OFFICE_LAYOUT, []);
  assert.deepEqual([scene.setLoose([]), scene.fineShown()], [false, false], 'nothing out: nothing to do');
  for (const size of [64, 128]) scene.setDeskArt(`u2/drawn-${size}`, square(size, '#ff0000'));
  const at = (id: string, kind: string, x = 3, y = 0, roll = 0) => ({ id, kind, x, y, z: 3, roll }), list = (x = 3, y = 0, roll = 0) => [at('p', 'pot', x, y, roll), at('m', 'mug', x, y, roll), at('s', 'u2/drawn-64', x, y, roll), at('l', 'u2/drawn-128', x, y, roll)];
  assert.equal(scene.setLoose(list()), true);
  const things = fineOf(scene), built = new Set(things);
  assert.ok(scene.looseItems().every((one) => one.built && one.fine && one.shown) && things.length >= 4 && scene.fineShown());
  for (const one of things) assert.equal(one.layers.isEnabled(0), false, 'the dotted world does not see it');
  assert.equal(scene.setLoose(list()), false, 'the same again: not a frame for it');
  assert.equal(scene.setLoose(list(4, 0.4, 1)), true);
  assert.ok(fineOf(scene).every((one) => built.has(one)), 'moved, not built');
  // a drawing turns by its material, and only while this one is drawn: another of the same picture on a desk stands straight
  const drawn = things.find((one) => (one.material as ShaderMaterial).uniforms?.size)!, rot = (drawn.material as ShaderMaterial).uniforms.rot;
  const draw = (name: 'onBeforeRender' | 'onAfterRender') => (drawn[name] as () => void)();
  assert.equal(rot.value, 0); draw('onBeforeRender'); assert.equal(rot.value, 1); draw('onAfterRender'); assert.equal(rot.value, 0);
  let gone = 0;
  for (const material of new Set(things.map((one) => one.material as Material))) material.addEventListener('dispose', () => { gone++; });
  const kinds = new Set(things.map((one) => one.material)).size;
  assert.equal(scene.setLoose([]), true);
  assert.deepEqual([fineOf(scene).length, scene.fineShown(), scene.looseItems()], [0, false, []]);
  for (const size of [64, 128]) scene.dropDeskArt(`u2/drawn-${size}`);
  assert.equal(gone, kinds, 'every picture is let go');
  scene.dispose();
});
