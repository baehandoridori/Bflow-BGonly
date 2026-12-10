import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DataTexture, LinearSRGBColorSpace, NearestFilter, NoColorSpace, RepeatWrapping } from 'three';
import type { BufferGeometry, Material, Mesh, Object3D, Texture } from 'three';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { createOfficeWalker } from '../src/features/office/domain/officeMove.ts';
import { createOfficePixels, fillOfficeRect } from '../src/features/office/domain/officePixels.ts';
import { OFFICE_FLOOR_TILE_CELLS, officeFloorPixels, officeVentPixels, officeWallPixels, officeWallTones } from '../src/features/office/domain/officeRoomArt.ts';
import { OFFICE_DEFAULT_PALETTE, officeArtFromPalette } from '../src/features/office/domain/officeSprite.ts';
import { OfficeScene, officePixelTexture } from '../src/features/office/render/OfficeScene.ts';
import { OFFICE_OUTPUT_COLOR_SPACE, officeColor } from '../src/features/office/render/officeColor.ts';

const hex2 = (v: number) => Math.round(v * 255).toString(16).padStart(2, '0');

/** Everything on the GPU side that the two scenes hold right now. */
function resources(scene: OfficeScene): Set<BufferGeometry | Material | Texture> {
  const found = new Set<BufferGeometry | Material | Texture>();
  const visit = (object: Object3D) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    found.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      found.add(material);
      const map = (material as unknown as { map?: Texture | null }).map;
      if (map) found.add(map);
      const uniforms = (material as unknown as { uniforms?: Record<string, { value: unknown }> }).uniforms;
      if (uniforms) for (const uniform of Object.values(uniforms)) if ((uniform.value as Texture | null)?.isTexture) found.add(uniform.value as Texture);
    }
  };
  scene.world.traverse(visit);
  scene.sharp.traverse(visit);
  return found;
}

function watch(things: Iterable<{ addEventListener(type: 'dispose', listener: () => void): void }>): { disposed: number; total: number } {
  const count = { disposed: 0, total: 0 };
  for (const thing of things) { count.total += 1; thing.addEventListener('dispose', () => { count.disposed += 1; }); }
  return count;
}

const painted: DataTexture[] = [];
const painter = () => { const texture = new DataTexture(new Uint8Array(4), 1, 1); painted.push(texture); return texture; };

test('colours go in exactly as written: no conversion on the way in, none on the way out', () => {
  const colour = officeColor('#8a6f5a');
  assert.equal('#' + hex2(colour.r) + hex2(colour.g) + hex2(colour.b), '#8a6f5a');
  const number = officeColor(0x6c5ce7);
  assert.equal('#' + hex2(number.r) + hex2(number.g) + hex2(number.b), '#6c5ce7');
  const css = officeColor('rgb(15, 17, 23)');
  assert.equal('#' + hex2(css.r) + hex2(css.g) + hex2(css.b), '#0f1117');
  assert.equal(OFFICE_OUTPUT_COLOR_SPACE, LinearSRGBColorSpace);
  // every colour in the office's render code is made by officeColor, and no texture is tagged with a colour space
  for (const file of ['OfficeScene.ts', 'OfficeStage.ts']) {
    const source = readFileSync(new URL(`../src/features/office/render/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /new Color\(|\.colorSpace\s*=|SRGBColorSpace/, file);
    assert.doesNotMatch(source, /color:\s*(0x|'#|")/, `${file}: a bare colour on a material would be converted`);
  }
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.match(stage, /renderer\.outputColorSpace = OFFICE_OUTPUT_COLOR_SPACE/);
  assert.doesNotMatch(stage, /ColorManagement/, 'the global switch is shared with the background map 3D and stays untouched');
});

test('a pixel picture becomes a texture read by nearest point, rows flipped for the GPU', () => {
  const px = createOfficePixels(2, 3);
  fillOfficeRect(px, '#ff0000', 0, 0, 2, 1); // top row
  fillOfficeRect(px, '#0000ff', 0, 2, 2, 1); // bottom row
  const texture = officePixelTexture(px);
  const data = texture.image.data as Uint8Array;
  assert.deepEqual([texture.image.width, texture.image.height], [2, 3]);
  assert.deepEqual(Array.from(data.subarray(0, 4)), [0, 0, 255, 255], 'the first row in memory is the bottom of the picture');
  assert.deepEqual(Array.from(data.subarray(16, 20)), [255, 0, 0, 255]);
  assert.deepEqual([texture.magFilter, texture.minFilter, texture.generateMipmaps, texture.colorSpace], [NearestFilter, NearestFilter, false, NoColorSpace]);
  assert.equal(officePixelTexture(px, true).wrapS, RepeatWrapping);
  texture.dispose();
});

test('the room\'s temporary art: floor planks that tile, a wall strip, glass for the window and the terrace door', () => {
  const floor = officeFloorPixels('#8a6f5a');
  assert.deepEqual([floor.w, floor.h, OFFICE_FLOOR_TILE_CELLS], [64, 64, 2]);
  const seen = new Set<string>();
  for (let i = 0; i < floor.data.length; i += 4) {
    assert.equal(floor.data[i + 3], 255, 'the floor has no holes');
    seen.add('#' + [floor.data[i], floor.data[i + 1], floor.data[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join(''));
  }
  assert.equal(seen.has('#8a6f5a'), true, 'the room\'s own colour is the main plank');
  assert.ok(seen.size >= 4 && seen.size <= 8, `a handful of plank tones (${seen.size})`);
  assert.notDeepEqual(Array.from(officeFloorPixels('#4b5d7a').data), Array.from(floor.data));
  const wall = officeWallPixels('#cfc8ba');
  assert.deepEqual([wall.w, wall.h], [2, 96]);
  const tones = officeWallTones('#cfc8ba');
  for (const tone of [tones.top, tones.side, tones.inner]) assert.match(tone, /^#[0-9a-f]{6}$/);
  assert.equal(new Set([tones.top, tones.side, tones.inner]).size, 3);
  const glass = officeVentPixels('window', '#cfc8ba', 1.8, 1.35), terrace = officeVentPixels('terrace', '#cfc8ba', 1.4, 2.4);
  assert.deepEqual([glass.w, glass.h], [58, 44], 'drawn 16 dots to a cell, then doubled');
  assert.deepEqual([terrace.w, terrace.h], [44, 76]);
});

test('the first room: floor, walls on three sides, two openings with sun, three blank boards on the sharp layer', () => {
  painted.length = 0;
  const scene = new OfficeScene(painter);
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  scene.setRoom(grid, DEFAULT_OFFICE_LAYOUT);
  let worldMeshes = 0, sharpMeshes = 0;
  scene.world.traverse((object) => { if ((object as Mesh).isMesh) worldMeshes += 1; });
  scene.sharp.traverse((object) => { if ((object as Mesh).isMesh) sharpMeshes += 1; });
  // base + floor + 3 walls (no south wall) + 2 openings and their sun patches + 3 board frames and holes + the destination mark
  assert.equal(worldMeshes, 1 + 1 + 3 + 4 + 6 + 1);
  assert.equal(sharpMeshes, 6, 'a rim and a picture per board');
  assert.equal(painted.length, 3, 'whiteboard, notice board, calendar');
  // the punched hole and the sharp picture share one shape, so they cannot drift apart
  const holes: Mesh[] = [], pictures: Mesh[] = [];
  scene.world.traverse((object) => { const mesh = object as Mesh; if (mesh.isMesh && (mesh.material as Material).type === 'ShaderMaterial' && mesh.geometry.type === 'PlaneGeometry') holes.push(mesh); });
  scene.sharp.traverse((object) => { const mesh = object as Mesh; if (mesh.isMesh && mesh.renderOrder === 1) pictures.push(mesh); });
  assert.equal(holes.length, 3);
  for (const [index, hole] of holes.entries()) {
    assert.equal(hole.geometry, pictures[index].geometry);
    assert.deepEqual(hole.position.toArray(), pictures[index].position.toArray());
  }
  scene.dispose();
});

test('leaving disposes every geometry, material and texture the scenes held, the painted boards included', () => {
  painted.length = 0;
  const scene = new OfficeScene(painter);
  scene.setRoom(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT);
  const person = scene.addPerson(officeArtFromPalette(OFFICE_DEFAULT_PALETTE));
  const held = resources(scene);
  for (const texture of Object.values(person.textures)) held.add(texture);
  assert.ok(held.size > 40, `plenty to clean up (${held.size})`);
  const seen = watch(held);
  scene.dispose();
  assert.equal(seen.disposed, seen.total);
  assert.equal(scene.world.children.length + scene.sharp.children.length + scene.actors.children.length, 0);
  // disposing twice, or building after disposing, does nothing and leaves nothing
  scene.dispose();
  scene.setRoom(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT);
  assert.equal(resources(scene).size, 0);
  assert.equal(seen.disposed, seen.total, 'each thing exactly once');
});

test('rebuilding the room disposes the old room and keeps the people', () => {
  painted.length = 0;
  const scene = new OfficeScene(painter);
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  scene.setRoom(grid, DEFAULT_OFFICE_LAYOUT);
  const person = scene.addPerson(officeArtFromPalette(OFFICE_DEFAULT_PALETTE));
  const shared = new Set<unknown>([person.mesh.geometry, person.mesh.material, person.shadow.geometry, person.shadow.material, ...Object.values(person.textures)]);
  const firstRoom = [...resources(scene)].filter((thing) => !shared.has(thing) && (thing as Material).type !== 'ShaderMaterial' && (thing as BufferGeometry).type !== 'RingGeometry'
    && !(thing as Material & { opacity?: number }).transparent);
  const seen = watch(firstRoom);
  scene.setRoom(grid, DEFAULT_OFFICE_LAYOUT);
  assert.ok(seen.total > 20);
  assert.equal(seen.disposed, seen.total, 'the whole first room');
  assert.equal(painted.length, 6, 'boards painted again');
  assert.equal(scene.actors.children.includes(person.mesh), true);
  const after = watch(resources(scene));
  scene.dispose();
  assert.equal(after.disposed, after.total);
});

test('a person: twelve pictures, switched as it walks; the shadow stays under the feet', () => {
  const scene = new OfficeScene(painter);
  const person = scene.addPerson(officeArtFromPalette(OFFICE_DEFAULT_PALETTE));
  assert.equal(Object.keys(person.textures).length, 12);
  const walker = createOfficeWalker({ x: 3, z: 4, dir: 'L' });
  scene.placePerson(person, walker);
  const uniforms = (person.mesh.material as unknown as { uniforms: Record<string, { value: unknown }> }).uniforms;
  assert.equal(person.frame, 'L0');
  assert.equal(uniforms.map.value, person.textures.L0);
  assert.deepEqual([person.mesh.position.x, person.mesh.position.z, person.shadow.position.x, person.shadow.position.z], [3, 4, 3, 4]);
  scene.placePerson(person, { ...walker, moving: true, walkT: 0.01, x: 2.9 });
  assert.equal(uniforms.map.value, person.textures.L1);
  scene.placePerson(person, { ...walker, moving: true, walkT: 0.3, dir: 'D' });
  assert.equal(uniforms.map.value, person.textures.D2);
  // one size for the drawing (a cell wide, a cell and a half tall), one shared value for the occlusion stretch
  assert.deepEqual((uniforms.size.value as { x: number; y: number }).x + ',' + (uniforms.size.value as { x: number; y: number }).y, '1,1.5');
  assert.equal(uniforms.stretch, scene.stretch);
  scene.dispose();
});

test('the destination mark shows, fades over about half a second, and hides; with reduced motion it does not fade', () => {
  const scene = new OfficeScene(painter);
  assert.equal(scene.stepMark(0.1, false), false, 'nothing to show yet');
  scene.showMark(5.5, 6.5);
  let ring: Mesh | null = null;
  scene.world.traverse((object) => { if ((object as Mesh).isMesh && (object as Mesh).geometry.type === 'RingGeometry') ring = object as Mesh; });
  assert.ok(ring);
  const mark = ring as Mesh, material = mark.material as Material;
  assert.deepEqual([mark.visible, material.opacity, mark.position.x, mark.position.z], [true, 1, 5.5, 6.5]);
  assert.equal(scene.stepMark(0.3, false), true);
  assert.ok(material.opacity > 0.3 && material.opacity < 0.7);
  assert.equal(scene.stepMark(0.4, false), false);
  assert.equal(mark.visible, false);
  scene.showMark(1, 1);
  assert.equal(scene.stepMark(0.3, true), true);
  assert.equal(material.opacity, 1, 'steady, then gone');
  assert.equal(scene.stepMark(0.4, true), false);
  assert.equal(mark.visible, false);
  scene.dispose();
});
