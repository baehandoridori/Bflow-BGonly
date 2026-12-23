import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DataTexture, LinearFilter, LinearSRGBColorSpace, NearestFilter, NoColorSpace, RepeatWrapping } from 'three';
import type { BufferGeometry, Material, Mesh, Object3D, ShaderMaterial, Texture } from 'three';
import { DEFAULT_OFFICE_LAYOUT, OFFICE_WALL_HEIGHT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp, OfficeWallItem } from '../src/shared/officeLayout.ts';
import { OFFICE_WALL_DROP_SECONDS } from '../src/features/office/domain/officeCamera.ts';
import { OFFICE_SEAT_SET, officePlaceShape } from '../src/features/office/domain/officeDeco.ts';
import { officeFloorLook } from '../src/features/office/domain/officeFloorArt.ts';
import { OFFICE_FURNITURE_KINDS } from '../src/features/office/domain/officeFurniture.ts';
import { OfficeGas, officeFart } from '../src/features/office/domain/officeGas.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { createOfficeWalker } from '../src/features/office/domain/officeMove.ts';
import { createOfficePixels, fillOfficeRect } from '../src/features/office/domain/officePixels.ts';
import { officeFloorPaint } from '../src/features/office/domain/officeRooms.ts';
import { OFFICE_FLOOR_TILE_CELLS, officeFloorPixels, officeVentPixels, officeWallPixels, officeWallTones } from '../src/features/office/domain/officeRoomArt.ts';
import { OFFICE_DEFAULT_PALETTE, officeArtFromPalette } from '../src/features/office/domain/officeSprite.ts';
import { officeTurnPointBack } from '../src/features/office/domain/officeTurn.ts';
import type { OfficeTurn } from '../src/features/office/domain/officeTurn.ts';
import { OFFICE_CURB_HEIGHT, OfficeScene, officePixelTexture } from '../src/features/office/render/OfficeScene.ts';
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
/** What the scene asked the painter for, in order: the kind, the size in cells and which wall item it is. */
const asked: Array<{ kind: string; width: number; height: number; id: string }> = [];
const painter = (kind: string, width: number, height: number, id: string) => {
  const texture = new DataTexture(new Uint8Array(4), 1, 1);
  painted.push(texture); asked.push({ kind, width, height, id });
  return texture;
};

test('colours go in exactly as written: no conversion on the way in, none on the way out', () => {
  const colour = officeColor('#8a6f5a');
  assert.equal('#' + hex2(colour.r) + hex2(colour.g) + hex2(colour.b), '#8a6f5a');
  const number = officeColor(0x6c5ce7);
  assert.equal('#' + hex2(number.r) + hex2(number.g) + hex2(number.b), '#6c5ce7');
  const css = officeColor('rgb(15, 17, 23)');
  assert.equal('#' + hex2(css.r) + hex2(css.g) + hex2(css.b), '#0f1117');
  assert.equal(OFFICE_OUTPUT_COLOR_SPACE, LinearSRGBColorSpace);
  // every colour in the office's render code is made by officeColor, and no texture is tagged with a colour space
  // 아래 폴더(light/ — 불 끈 사무실의 조명, v1.172.0)의 것도 같은 규칙이다.
  const renderFiles = (readdirSync(new URL('../src/features/office/render/', import.meta.url), { recursive: true }) as string[])
    .map((file) => file.replaceAll('\\', '/')).filter((file) => /\.[jt]sx?$/.test(file) && file !== 'officeColor.ts');
  for (const file of ['OfficeScene.ts', 'OfficeStage.ts', 'officeFurnitureMesh.ts', 'officeTexture.ts']) assert.ok(renderFiles.includes(file), file);
  for (const file of renderFiles) {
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
  painted.length = 0; asked.length = 0;
  const scene = new OfficeScene(painter);
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  scene.setRoom(grid, DEFAULT_OFFICE_LAYOUT);
  // each board's picture is asked for by its wall item's id (so the stage can paint that board's own drawing) and its size in cells
  assert.deepEqual(asked.map((entry) => [entry.id, entry.kind, entry.width, Math.round(entry.height * 10) / 10]),
    [['whiteboard-1', 'whiteboard', 5, 2.2], ['notice-1', 'notice', 2, 1.5], ['calendar-1', 'calendar', 1.5, 1.5]]);
  let worldMeshes = 0, sharpMeshes = 0;
  scene.world.traverse((object) => { if ((object as Mesh).isMesh) worldMeshes += 1; });
  scene.sharp.traverse((object) => { if ((object as Mesh).isMesh) sharpMeshes += 1; });
  // floor + the decorating grid over it + the grid over the bare ground around it
  // + the north wall (standing, and its low kerb for when it drops) + west + east + the south kerb and the base under it
  // + 2 openings and their sun patches + 3 board frames and holes + the destination mark + the two decorating highlights
  // + the marks over several picked pieces (one mesh however many) and the fill of the band that picks them
  assert.equal(worldMeshes, 1 + 1 + 1 + 2 + 1 + 1 + 2 + 4 + 6 + 1 + 2 + 2);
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

test('a person who leaves takes their twelve pictures and materials along: a hundred come and go, the scene holds what it held', () => {
  const scene = new OfficeScene(painter), art = officeArtFromPalette(OFFICE_DEFAULT_PALETTE), owned = (scene as unknown as { owned: Set<unknown> }).owned;
  scene.setRoom(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT);
  const me = scene.addPerson(art, true), standing = scene.actors.children.length, held = [...owned], mine = watch([...resources(scene), ...Object.values(me.textures)]);
  for (let n = 0; n < 100; n++) {
    const person = scene.addPerson(art, n % 2 === 0), theirs = watch([...Object.values(person.textures), person.mesh.material as Material]);
    assert.ok(owned.size > held.length);
    scene.removePerson(person);
    assert.deepEqual([theirs.disposed, theirs.total], [13, 13]);
    // taken away twice: once is enough
    scene.removePerson(person);
    assert.equal(theirs.disposed, 13);
  }
  assert.deepEqual([...owned], held);
  assert.equal(scene.actors.children.length, standing);
  assert.equal(mine.disposed, 0, 'what everybody shares — and I — stay');
  scene.dispose();
});

test('rebuilding the room disposes the old room and keeps the people', () => {
  painted.length = 0;
  const scene = new OfficeScene(painter);
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  // what the scene itself holds whatever the room is (the destination mark, the decorating highlight)
  const fixed = resources(scene);
  scene.setRoom(grid, DEFAULT_OFFICE_LAYOUT);
  const person = scene.addPerson(officeArtFromPalette(OFFICE_DEFAULT_PALETTE));
  const shared = new Set<unknown>([person.mesh.geometry, person.mesh.material, person.shadow.geometry, person.shadow.material, ...Object.values(person.textures), ...fixed]);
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
  // one size for the drawing (a cell wide, a cell and a half tall); how it is hidden takes nothing from the scene (the sprite shader
  // works it out from the camera, per corner — tests/officeViewVerify.test.ts)
  assert.deepEqual((uniforms.size.value as { x: number; y: number }).x + ',' + (uniforms.size.value as { x: number; y: number }).y, '1,1.5');
  assert.deepEqual(Object.keys(uniforms).sort(), ['axis', 'ghost', 'map', 'rot', 'size']);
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

/** The meshes under the world right now, the ones that are drawn. */
function meshes(scene: OfficeScene): Mesh[] {
  const found: Mesh[] = [];
  scene.world.traverse((object) => { if ((object as Mesh).isMesh) found.push(object as Mesh); });
  return found;
}

test('furniture: every kind is drawn, an unknown one is skipped, and rebuilding the list makes nothing new', () => {
  const scene = new OfficeScene(painter);
  scene.setRoom(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT);
  const bare = meshes(scene).length;
  let before = bare;
  for (const [index, kind] of OFFICE_FURNITURE_KINDS.entries()) {
    scene.setProps([{ id: `p-${index}`, kind, x: 4, z: 4, rot: 0 }]);
    const drawn = meshes(scene).length - bare;
    assert.ok(drawn >= 1, `${kind} draws something (${drawn})`);
    before = drawn;
  }
  assert.ok(before >= 1);
  scene.setProps([{ id: 'x', kind: 'hammock', x: 4, z: 4, rot: 0 }]);
  assert.equal(meshes(scene).length, bare, 'an unknown kind draws nothing');
  // the first layout: twenty pieces
  scene.setProps(DEFAULT_OFFICE_LAYOUT.props);
  const full = meshes(scene).length;
  assert.ok(full - bare >= 20 * 1 && full - bare < 400, `${full - bare} meshes of furniture`);
  // the same list again: the same count, and not one new geometry, material or texture (the kit hands the old ones out)
  const held = resources(scene);
  scene.setProps([...DEFAULT_OFFICE_LAYOUT.props]);
  assert.equal(meshes(scene).length, full);
  const again = resources(scene);
  assert.equal(again.size, held.size);
  for (const thing of again) assert.ok(held.has(thing));
  // rebuilding the room (a colour change) leaves the furniture standing
  scene.setRoom(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT);
  assert.equal(meshes(scene).length, full);
  // an empty list takes it all away; leaving disposes everything that was ever made for it
  const seen = watch(resources(scene));
  scene.setProps([]);
  assert.equal(meshes(scene).length, bare);
  scene.dispose();
  assert.equal(seen.disposed, seen.total);
  scene.setProps(DEFAULT_OFFICE_LAYOUT.props);
  assert.equal(meshes(scene).length, 0, 'nothing is built after leaving');
});

test('a piece sits at the middle of the cells it takes, turned a quarter at a time; an upright picture is never turned', () => {
  const scene = new OfficeScene(painter);
  scene.setRoom(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT);
  const groupOf = (prop: OfficeProp) => {
    const known = new Set(scene.world.children.flatMap((child) => child.children));
    const upright = new Set(scene.actors.children.flatMap((child) => child.children));
    scene.setProps([prop]);
    const added = [...scene.world.children.flatMap((child) => child.children), ...scene.actors.children.flatMap((child) => child.children)].filter((child) => !known.has(child) && !upright.has(child));
    assert.equal(added.length, 1, prop.kind);
    return added[0];
  };
  const desk = groupOf({ id: 'a', kind: 'desk', x: 4, z: 4, rot: 0 });
  assert.deepEqual([desk.position.x, desk.position.z, desk.rotation.y], [5, 4.5, 0]);
  const turned = groupOf({ id: 'a', kind: 'desk', x: 4, z: 4, rot: 1 });
  assert.deepEqual([turned.position.x, turned.position.z], [4.5, 5]);
  assert.ok(Math.abs(turned.rotation.y - Math.PI / 2) < 1e-9);
  const plant = groupOf({ id: 'a', kind: 'plant', x: 4, z: 4, rot: 3 });
  assert.deepEqual([plant.position.x, plant.position.z, plant.rotation.y], [4.5, 4.5, 0]);
  // dragging moves that one group and builds nothing
  scene.setProps([{ id: 'a', kind: 'desk', x: 4, z: 4, rot: 0 }, { id: 'b', kind: 'chair', x: 8, z: 4, rot: 0 }]);
  const count = meshes(scene).length;
  scene.movePropTo('a', 7.5, 6);
  scene.movePropTo('nobody', 1, 1);
  assert.equal(meshes(scene).length, count);
  const moved = scene.world.children.flatMap((child) => child.children).filter((child) => child.position.x === 7.5 && child.position.z === 6);
  assert.equal(moved.length, 1);
  scene.dispose();
});

test('decorating overlays: the grid over the floor, the preview of what is being placed, and the square that turns red', () => {
  const scene = new OfficeScene(painter);
  scene.setRoom(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT);
  const visible = () => meshes(scene).filter((mesh) => { let on = true; for (let node: Object3D | null = mesh; node; node = node.parent) on = on && node.visible; return on; }).length;
  const idle = visible();
  // the grid: one more thing drawn, and it stays on when the room is rebuilt
  scene.setGridVisible(true);
  assert.equal(visible(), idle + 1);
  scene.setRoom(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT);
  assert.equal(visible(), idle + 1);
  scene.setGridVisible(false);
  assert.equal(visible(), idle);
  // the preview: built once, hidden until it has a spot, moved without rebuilding
  const set = officePlaceShape(OFFICE_SEAT_SET, 0)!;
  scene.setGhost(set.parts);
  assert.equal(visible(), idle, 'no spot yet');
  scene.placeGhost({ x: 4, z: 4 });
  const shown = visible();
  assert.ok(shown > idle + 4, 'a desk and a chair');
  scene.placeGhost({ x: 6.5, z: 2 });
  assert.equal(visible(), shown);
  scene.placeGhost(null);
  assert.equal(visible(), idle);
  scene.setGhost(null);
  scene.placeGhost({ x: 4, z: 4 });
  assert.equal(visible(), idle, 'nothing to show');
  // the square: over the box given, the accent colour where the piece may go and red where it may not
  const colourOf = () => {
    const mesh = meshes(scene).find((item) => item.visible && item.renderOrder === 5)!;
    const colour = (mesh.material as unknown as { color: { r: number; g: number; b: number } }).color;
    return { hex: '#' + hex2(colour.r) + hex2(colour.g) + hex2(colour.b), at: [mesh.position.x, mesh.position.z], size: [mesh.scale.x, mesh.scale.y] };
  };
  scene.setHighlight({ x0: 4, z0: 4, x1: 6, z1: 6 }, true);
  assert.deepEqual(colourOf(), { hex: '#a29bfe', at: [5, 5], size: [2, 2] });
  scene.setHighlight({ x0: 4.5, z0: 4, x1: 6.5, z1: 5 }, false);
  assert.deepEqual(colourOf(), { hex: '#e0675a', at: [5.5, 4.5], size: [2, 1] });
  assert.equal(visible(), idle + 1);
  scene.setHighlight(null);
  assert.equal(visible(), idle);
  const seen = watch(resources(scene));
  scene.dispose();
  assert.equal(seen.disposed, seen.total);
});

test('seated: the body is lowered onto the chair and the shadow under the feet is hidden', () => {
  const scene = new OfficeScene(painter);
  const person = scene.addPerson(officeArtFromPalette(OFFICE_DEFAULT_PALETTE));
  const walker = createOfficeWalker({ x: 9, z: 6.5, dir: 'U' });
  scene.placePerson(person, walker, true);
  assert.deepEqual(person.mesh.position.toArray(), [9, -0.2, 6.5]);
  assert.equal(person.shadow.visible, false);
  assert.equal(person.frame, 'U0');
  scene.placePerson(person, walker);
  assert.deepEqual(person.mesh.position.toArray(), [9, 0, 6.5]);
  assert.equal(person.shadow.visible, true);
  scene.dispose();
});

// ─── several rooms: walls that drop, doors, things on walls ───

/** The first room, a second room south of it (x 2–8, z 11–15), a door and a notice board on the wall between them. */
const twoRooms = (more: OfficeWallItem[] = []): OfficeLayout => ({
  ...DEFAULT_OFFICE_LAYOUT,
  props: [],
  rooms: [...DEFAULT_OFFICE_LAYOUT.rooms, { id: 'room-2', name: '방 2', rects: [{ x: 2, z: 11, w: 6, d: 4 }], floor: '#b08b63', wall: '#ece7dc' }],
  wallItems: [
    ...DEFAULT_OFFICE_LAYOUT.wallItems,
    { id: 'door-1', kind: 'door', side: 'N', line: 11, from: 4, to: 5, y0: 0, y1: 2.2 },
    { id: 'notice-2', kind: 'notice', side: 'N', line: 11, from: 5.5, to: 7.5, y0: 1, y1: 2.5 },
    ...more,
  ],
});
const shown = (object: Object3D) => { let on = true; for (let node: Object3D | null = object; node; node = node.parent) on = on && node.visible; return on; };
const visibleMeshes = (scene: OfficeScene) => { const found: Mesh[] = []; for (const root of [scene.world, scene.sharp]) root.traverse((object) => { if ((object as Mesh).isMesh && shown(object)) found.push(object as Mesh); }); return found; };

test('the wall between two rooms hides what stands behind it, so it drops to a kerb while my character is there and comes back after', () => {
  const scene = new OfficeScene(painter);
  const layout = twoRooms(), grid = buildOfficeGrid(layout);
  scene.setRoom(grid, layout);
  // far from the wall: it stands, with the door's frame and the board on it
  assert.equal(scene.stepWalls({ x: 5, z: 5 }, 1 / 60, false), false);
  assert.equal(scene.wallsDown(), 0);
  const standing = visibleMeshes(scene);
  const tall = (list: Mesh[]) => list.filter((mesh) => mesh.position.z === 11 && mesh.geometry.type === 'BoxGeometry' && (mesh.geometry as unknown as { parameters: { height: number } }).parameters.height === OFFICE_WALL_HEIGHT);
  const kerbs = (list: Mesh[]) => list.filter((mesh) => mesh.position.z === 11 && mesh.geometry.type === 'BoxGeometry' && (mesh.geometry as unknown as { parameters: { height: number } }).parameters.height === OFFICE_CURB_HEIGHT);
  assert.equal(tall(standing).length, 2, 'the wall on either side of the door');
  assert.equal(kerbs(standing).length, 0);
  const boardParts = standing.filter((mesh) => Math.abs(mesh.position.x - 6.5) < 1e-9 && mesh.position.z > 11 && mesh.position.z < 11.3);
  assert.equal(boardParts.length, 4, 'frame, hole, rim, picture');
  // walking up behind it (north of it, within the stretch it covers on screen): it slides down — the loop must keep drawing
  const behind = { x: 5, z: 10.3 };
  assert.equal(scene.stepWalls(behind, OFFICE_WALL_DROP_SECONDS / 3, false), true);
  assert.equal(scene.wallsDown(), 1);
  const sliding = visibleMeshes(scene);
  assert.equal(tall(sliding).length, 2, 'still the tall wall, squashed');
  const group = tall(sliding)[0].parent!;
  assert.ok(group.scale.y < 1 && group.scale.y > OFFICE_CURB_HEIGHT / OFFICE_WALL_HEIGHT);
  assert.equal(sliding.includes(boardParts[0]), false, 'what hangs on it is put away as soon as it moves');
  assert.equal(scene.stepWalls(behind, OFFICE_WALL_DROP_SECONDS / 3, false), true);
  assert.equal(scene.stepWalls(behind, OFFICE_WALL_DROP_SECONDS / 3 + 1e-6, false), false, 'down after about 0.18 s');
  const down = visibleMeshes(scene);
  assert.deepEqual([tall(down).length, kerbs(down).length], [0, 2]);
  assert.equal(scene.stepWalls(behind, 1 / 60, false), false, 'nothing more to draw');
  // the outer north wall of the first room never drops for somebody standing in front of it
  assert.equal(down.filter((mesh) => mesh.geometry.type === 'BoxGeometry' && Math.abs(mesh.position.y - OFFICE_WALL_HEIGHT / 2) < 1e-9 && mesh.position.z < 0).length, 1);
  // in front of the wall (south of it), far behind it, or beside its end: back up
  for (const me of [{ x: 5, z: 12 }, { x: 5, z: 7 }, { x: 10, z: 10.3 }]) {
    assert.equal(scene.stepWalls(behind, 1, false), false);
    assert.equal(scene.wallsDown(), 1);
    assert.equal(scene.stepWalls(me, OFFICE_WALL_DROP_SECONDS / 2, false), true, JSON.stringify(me));
    assert.equal(scene.stepWalls(me, OFFICE_WALL_DROP_SECONDS, false), false);
    assert.equal(scene.wallsDown(), 0);
  }
  assert.equal(visibleMeshes(scene).length, standing.length);
  assert.equal(shown(boardParts[0]), true);
  // reduced motion: one step, no sliding
  assert.equal(scene.stepWalls(behind, 1 / 60, true), false);
  assert.deepEqual([tall(visibleMeshes(scene)).length, kerbs(visibleMeshes(scene)).length], [0, 2]);
  // a rebuilt room starts in the state it should be in, without sliding from "up"
  scene.setRoom(grid, layout);
  assert.equal(scene.stepWalls(behind, 1 / 60, false), false);
  assert.equal(scene.wallsDown(), 1);
  // decorating lowers every wall between rooms (not the outer ones); switching the drop off stands them all up
  scene.setWallsAllDown(true);
  scene.stepWalls({ x: 5, z: 3 }, 1, false);
  assert.equal(scene.wallsDown(), 1);
  scene.setWallsAllDown(false);
  scene.stepWalls({ x: 5, z: 3 }, 1, false);
  assert.equal(scene.wallsDown(), 0);
  scene.setWallDropEnabled(false);
  scene.stepWalls(behind, 1, false);
  assert.equal(scene.wallsDown(), 0);
  const seen = watch(resources(scene));
  scene.dispose();
  assert.equal(seen.disposed, seen.total);
});

test('floor joined to a room: nothing stands, drops or is marked where the two meet; a wall that is left between rooms is marked while decorating', () => {
  const scene = new OfficeScene(painter);
  const joined = officeFloorPaint({ layout: { ...DEFAULT_OFFICE_LAYOUT, props: [] }, mySeat: null }, { x: 2, z: 11, w: 6, d: 4 }, -1, { start: { x: 2, z: 11 } });
  assert.equal(joined.ok, true);
  if (!joined.ok) return;
  scene.setRoom(buildOfficeGrid(joined.deco.layout), joined.deco.layout);
  const span = (mesh: Mesh) => {
    const size = (mesh.geometry as unknown as { parameters: { width: number; depth?: number; height: number } }).parameters, flat = mesh.geometry.type === 'PlaneGeometry';
    const half = (flat ? size.height : size.depth ?? 0) / 2;
    return { x0: mesh.position.x - size.width / 2, x1: mesh.position.x + size.width / 2, z0: mesh.position.z - half, z1: mesh.position.z + half };
  };
  /** every mesh above the floor that reaches over the seam (x 2–8 on the line z = 11), shown or not */
  const overSeam = () => {
    const found: Mesh[] = [];
    scene.world.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh || mesh.position.y <= 0.01 || (mesh.geometry.type !== 'BoxGeometry' && mesh.geometry.type !== 'PlaneGeometry')) return;
      const at = span(mesh);
      if (at.x0 < 7.8 && at.x1 > 2.2 && at.z0 < 11.2 && at.z1 > 10.8) found.push(mesh);
    });
    return found;
  };
  assert.deepEqual(overSeam(), [], 'no wall, no kerb, no mark: one floor');
  // nothing to lower either: standing right above the seam, while walking or while decorating
  assert.equal(scene.stepWalls({ x: 5, z: 10.3 }, 1, false), false);
  assert.equal(scene.wallsDown(), 0);
  scene.setWallsAllDown(true);
  scene.stepWalls({ x: 5, z: 10.3 }, 1, false);
  assert.equal(scene.wallsDown(), 0);
  scene.setWallsAllDown(false);

  // a room laid as a "new room" east of the joined part: its north wall (x 8–12 on z = 11) is a wall between rooms
  const walled = officeFloorPaint(joined.deco, { x: 8, z: 11, w: 4, d: 4 }, -1, { mode: 'new' });
  assert.equal(walled.ok, true);
  if (!walled.ok) return;
  const layout = walled.deco.layout, grid = buildOfficeGrid(layout);
  scene.setRoom(grid, layout);
  const marks = () => {
    const found: Mesh[] = [];
    scene.world.traverse((object) => { const mesh = object as Mesh; if (mesh.isMesh && mesh.geometry.type === 'PlaneGeometry' && Math.abs(mesh.position.y - (OFFICE_CURB_HEIGHT + 0.006)) < 1e-9) found.push(mesh); });
    return found;
  };
  const [mark, ...more] = marks();
  assert.deepEqual(more, []);
  // it lies on the top of the lowered wall, from the corner where the wall turns (7.85) to the outer wall (12)
  assert.deepEqual([span(mark).x0, span(mark).x1, mark.position.z].map((n) => +n.toFixed(6)), [7.85, 12, 11]);
  const color = (mark.material as unknown as { color: { r: number; g: number; b: number } }).color;
  assert.equal(`#${hex2(color.r)}${hex2(color.g)}${hex2(color.b)}`, '#6c5ce7', 'the accent colour: not a colour any wall or floor is');
  assert.deepEqual(overSeam(), [], 'the joined part is still open');
  // walking: the wall stands; behind it, it drops to a kerb — the mark is for decorating only
  scene.stepWalls({ x: 5, z: 5 }, 1, false);
  assert.deepEqual([scene.wallsDown(), shown(mark)], [0, false]);
  scene.stepWalls({ x: 5, z: 10.3 }, 1, false);
  assert.equal(scene.wallsDown(), 0, 'above the joined part there is no wall to drop');
  scene.stepWalls({ x: 10, z: 10.3 }, 1, false);
  assert.deepEqual([scene.wallsDown(), shown(mark)], [1, false]);
  // decorating: every wall between rooms is lowered, and each lowered wall carries its mark
  scene.setWallsAllDown(true);
  scene.stepWalls({ x: 5, z: 5 }, 1, false);
  assert.deepEqual([scene.wallsDown(), shown(mark)], [1, true]);
  // the wall tool stands them up again (things are hung on standing walls): no mark
  scene.setWallsAllDown(false);
  scene.stepWalls({ x: 5, z: 5 }, 1, false);
  assert.deepEqual([scene.wallsDown(), shown(mark)], [0, false]);
  // a room rebuilt in the middle of decorating (every edit rebuilds it) comes back marked
  scene.setWallsAllDown(true);
  scene.setRoom(grid, layout);
  scene.stepWalls({ x: 5, z: 5 }, 1 / 60, false);
  assert.deepEqual(marks().map(shown), [true]);
  // a door in such a wall: the mark stops either side of the doorway
  const withDoor: OfficeLayout = { ...layout, wallItems: [...layout.wallItems, { id: 'door-1', kind: 'door', side: 'N', line: 11, from: 9, to: 10, y0: 0, y1: 2.2 }] };
  scene.setRoom(buildOfficeGrid(withDoor), withDoor);
  assert.deepEqual(marks().map((mesh) => [span(mesh).x0, span(mesh).x1].map((n) => +n.toFixed(6))), [[7.85, 9], [10, 12]]);
  const seen = watch(resources(scene));
  scene.dispose();
  assert.equal(seen.disposed, seen.total);
});

test('things on walls are drawn only where they may be, on every side; sunlight stays on the room\'s own floor', () => {
  const scene = new OfficeScene(painter);
  const sunny = (list: Mesh[]) => list.filter((mesh) => (mesh.material as Material).transparent && (mesh.material as Material).opacity === 0.1);
  const base = twoRooms(), plain = (() => { scene.setRoom(buildOfficeGrid(base), base); return visibleMeshes(scene).length; })();
  assert.equal(sunny(visibleMeshes(scene)).length, 2, 'the first room\'s terrace door and window');
  // a window on the west wall, the east wall and the south kerb: a picture (and sun) each; on the kerb a strip of glass, no sun
  const sides = twoRooms([
    { id: 'window-w', kind: 'window', side: 'W', line: 0, from: 4, to: 6, y0: 1.05, y1: 2.4 },
    { id: 'window-e', kind: 'window', side: 'E', line: 16, from: 4, to: 6, y0: 1.05, y1: 2.4 },
    { id: 'window-s', kind: 'window', side: 'S', line: 15, from: 4, to: 6, y0: 1.05, y1: 2.4 },
  ]);
  scene.setRoom(buildOfficeGrid(sides), sides);
  assert.equal(visibleMeshes(scene).length, plain + 2 + 2 + 1);
  assert.equal(sunny(visibleMeshes(scene)).length, 4);
  // written where they may not be (a window on the wall between rooms, a board on a side wall, a door on an outer wall): not drawn,
  // and the outer wall is not opened
  const wrong = twoRooms([
    { id: 'window-x', kind: 'window', side: 'N', line: 11, from: 2, to: 4, y0: 1.05, y1: 2.4 },
    { id: 'calendar-x', kind: 'calendar', side: 'W', line: 0, from: 4, to: 5.5, y0: 1, y1: 2.5 },
    { id: 'door-x', kind: 'door', side: 'W', line: 0, from: 7, to: 8, y0: 0, y1: 2.2 },
  ]);
  scene.setRoom(buildOfficeGrid(wrong), wrong);
  assert.equal(visibleMeshes(scene).length, plain);
  // a shallow room: the patch of sun from its north window stops where its floor stops; one cell deep there is no room for any
  const shallow = (depth: number): OfficeLayout => ({
    ...DEFAULT_OFFICE_LAYOUT, props: [], wallItems: [{ id: 'window-1', kind: 'window', side: 'N', line: 20, from: 1, to: 3, y0: 1.05, y1: 2.4 }],
    rooms: [...DEFAULT_OFFICE_LAYOUT.rooms, { id: 'room-2', name: '방 2', rects: [{ x: 0, z: 20, w: 4, d: depth }], floor: '#b08b63', wall: '#ece7dc' }],
  });
  const reach = (depth: number) => {
    const layout = shallow(depth);
    scene.setRoom(buildOfficeGrid(layout), layout);
    return sunny(visibleMeshes(scene)).map((mesh) => mesh.position.z + (mesh.geometry as unknown as { parameters: { height: number } }).parameters.height / 2);
  };
  assert.deepEqual(reach(6), [23.5]);
  assert.deepEqual(reach(2), [22]);
  assert.deepEqual(reach(1), []);
  scene.dispose();
});

test('more decorating overlays: the grid over the bare ground while laying floor, and the mark on a wall', () => {
  const scene = new OfficeScene(painter);
  const layout = twoRooms();
  scene.setRoom(buildOfficeGrid(layout), layout);
  const idle = visibleMeshes(scene).length;
  scene.setGroundVisible(true);
  assert.equal(visibleMeshes(scene).length, idle + 1);
  scene.setRoom(buildOfficeGrid(layout), layout);
  assert.equal(visibleMeshes(scene).length, idle + 1, 'it stays on when the room is rebuilt');
  scene.setGroundVisible(false);
  assert.equal(visibleMeshes(scene).length, idle);
  const mark = () => {
    const mesh = visibleMeshes(scene).find((item) => item.renderOrder === 6)!;
    const colour = (mesh.material as unknown as { color: { r: number; g: number; b: number } }).color;
    return { hex: '#' + hex2(colour.r) + hex2(colour.g) + hex2(colour.b), at: mesh.position.toArray(), along: [mesh.scale.x, mesh.scale.z].map((v) => Math.round(v * 100) / 100), tall: Math.round(mesh.scale.y * 100) / 100 };
  };
  // a door on a wall that runs east–west, a window on one that runs north–south, a window on the low south kerb
  scene.setWallMark({ side: 'N', line: 11, from: 4, to: 5, y0: 0, y1: 2.2 }, true);
  assert.deepEqual(mark(), { hex: '#a29bfe', at: [4.5, 1.1, 11], along: [1, 0.7], tall: 2.2 });
  scene.setWallMark({ side: 'W', line: 0, from: 4, to: 6, y0: 1.05, y1: 2.4 }, false);
  assert.deepEqual(mark(), { hex: '#e0675a', at: [0, 1.725, 5], along: [0.7, 2], tall: 1.35 });
  scene.setWallMark({ side: 'S', line: 15, from: 4, to: 6, y0: 1.05, y1: 2.4 }, true);
  assert.deepEqual([mark().at[1], mark().tall], [0.25, 0.5], 'on the kerb, at the kerb\'s height');
  assert.equal(visibleMeshes(scene).length, idle + 1);
  scene.setWallMark(null);
  assert.equal(visibleMeshes(scene).length, idle);
  scene.dispose();
});

test('a picture I drew: drawn like furniture once the scene has it, repainted in place when I edit it, and gone when I delete it', () => {
  const scene = new OfficeScene(painter);
  scene.setRoom(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT);
  const room = new Set(meshes(scene)), bare = room.size, added = () => meshes(scene).filter((mesh) => !room.has(mesh));
  const standing: OfficeProp = { id: 'a', kind: 'art-s12-1', x: 4, z: 4, rot: 3 };
  scene.setProps([standing]);
  assert.equal(meshes(scene).length, bare, 'a picture the scene was never given is not drawn');
  const tall = createOfficePixels(32, 64);
  fillOfficeRect(tall, '#ff0000', 0, 0, 32, 1);                       // a red line along the top
  assert.equal(scene.setArt('art-s12-1', createOfficePixels(32, 32)), false, 'the size must be the one the id says');
  assert.equal(scene.setArt('desk', tall), false);
  assert.equal(scene.setArt('art-s12-1', tall), true);
  scene.setProps([standing, { ...standing, id: 'b', x: 8 }]);
  const drawn = added();
  assert.equal(drawn.length, 4, 'each: a shadow under it and the picture');
  const sprites = drawn.filter((mesh) => (mesh.material as unknown as { uniforms?: unknown }).uniforms);
  assert.equal(sprites.length, 2);
  assert.equal(sprites[0].material, sprites[1].material, 'one material for every copy of the picture');
  const uniforms = (sprites[0].material as unknown as { uniforms: Record<string, { value: unknown }> }).uniforms;
  const size = uniforms.size.value as { x: number; y: number }, texture = uniforms.map.value as DataTexture;
  assert.deepEqual([size.x, size.y], [1, 2], 'a cell wide, two cells tall');
  assert.deepEqual(Object.keys(uniforms).sort(), ['axis', 'ghost', 'map', 'rot', 'size']);
  assert.match((sprites[0].material as unknown as { vertexShader: string }).vertexShader, /float feet = dot\(n, a\.xyz\), here = feet \+ dot\(n\.xy, q\);/, 'hidden behind walls the way people are: a board standing at its feet');
  assert.deepEqual([texture.image.width, texture.image.height, texture.magFilter], [32, 64, NearestFilter]);
  const bytes = texture.image.data as Uint8Array;
  assert.deepEqual(Array.from(bytes.slice(63 * 32 * 4, 63 * 32 * 4 + 4)), [255, 0, 0, 255], 'rows flipped for the GPU: the top line is the last row');
  const group = sprites[0].parent!;
  assert.deepEqual([group.position.x, group.position.z, group.rotation.y], [4.5, 4.5, 0], 'standing things are never turned');
  // edited: the same texture, painted again — nothing is rebuilt
  const version = texture.version;
  fillOfficeRect(tall, '#0000ff', 0, 63, 32, 1);
  assert.equal(scene.setArt('art-s12-1', tall), true);
  assert.equal(uniforms.map.value, texture);
  assert.ok(texture.version > version);
  assert.deepEqual(Array.from(bytes.slice(0, 4)), [0, 0, 255, 255]);
  assert.equal(meshes(scene).length, bare + 4);

  // laid on the floor: a flat plane the size of its cells, turned like a rug, empty dots cut out
  assert.equal(scene.setArt('art-f21-2', createOfficePixels(64, 32)), true);
  scene.setProps([{ id: 'c', kind: 'art-f21-2', x: 4, z: 4, rot: 1 }]);
  const flat = added();
  assert.equal(flat.length, 1);
  const material = flat[0].material as unknown as { map: DataTexture; alphaTest: number };
  assert.deepEqual([material.map.image.width, material.map.image.height, material.alphaTest], [64, 32, 0.5]);
  const laid = flat[0].parent!;
  assert.deepEqual([laid.position.x, laid.position.z], [4.5, 5]);
  assert.ok(Math.abs(laid.rotation.y - Math.PI / 2) < 1e-9);
  assert.ok(flat[0].position.y > 0 && flat[0].position.y < 0.05, 'just above the floor');
  // the preview of what is being placed uses the same picture
  scene.setGhost([{ kind: 'art-f21-2', x: 0, z: 0, rot: 0 }]);
  scene.placeGhost({ x: 2, z: 2 });
  assert.equal(meshes(scene).length, bare + 2);
  scene.setGhost(null);

  // deleted: its texture and material are disposed at once, and pieces of it are no longer built
  const gone = watch([texture, sprites[0].material as Material]);
  scene.dropArt('art-s12-1');
  assert.deepEqual([gone.disposed, gone.total], [2, 2]);
  scene.dropArt('art-s12-1');
  scene.setProps([standing, { id: 'c', kind: 'art-f21-2', x: 4, z: 4, rot: 0 }]);
  assert.equal(meshes(scene).length, bare + 1, 'only the floor picture is left');
  // leaving disposes what is still held
  const rest = watch([material.map, flat[0].material as Material]);
  scene.dispose();
  assert.deepEqual([rest.disposed, rest.total], [2, 2]);
  assert.equal(scene.setArt('art-s12-1', tall), false, 'nothing is made after leaving');
});

test('my character redrawn: the twelve walking pictures are made again from the four poses and painted into the same textures', () => {
  const scene = new OfficeScene(painter);
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTE);
  const person = scene.addPerson(art);
  const textures = { ...person.textures }, versions = Object.fromEntries(Object.entries(textures).map(([key, texture]) => [key, texture.version]));
  const before = Array.from(textures.D0.image.data as Uint8Array);
  // a red dot at the top-left corner of the front pose
  art.D.data.set([255, 0, 0, 255], 0);
  scene.setPersonArt(person, art);
  for (const [key, texture] of Object.entries(person.textures)) {
    assert.equal(texture, textures[key as keyof typeof textures], `${key}: the same texture`);
    assert.ok(texture.version > versions[key], `${key}: painted again`);
  }
  const after = Array.from(textures.D0.image.data as Uint8Array), corner = 47 * 32 * 4;
  assert.deepEqual(after.slice(corner, corner + 4), [255, 0, 0, 255]);
  assert.notDeepEqual(after, before);
  // the walking pictures of that pose carry the dot too (they are made from it), and the other poses do not
  assert.deepEqual(Array.from((textures.D1.image.data as Uint8Array).slice(corner, corner + 4)), [255, 0, 0, 255]);
  assert.equal((textures.U0.image.data as Uint8Array)[corner + 3], 0);
  scene.dispose();
  scene.setPersonArt(person, art);
});

test('gas: two flat layers over the floor, fed by the calculation\'s own bytes, shown only while there is a cloud', () => {
  const scene = new OfficeScene(painter);
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  scene.setRoom(grid, DEFAULT_OFFICE_LAYOUT);
  const plain = visibleMeshes(scene).length;
  assert.equal(scene.syncGas(false), false, 'nothing to draw before the stage hands over a gas');
  const gas = new OfficeGas(grid, DEFAULT_OFFICE_LAYOUT.wallItems);
  scene.setGas(gas);
  const layersOf = () => { const found: Mesh[] = []; scene.world.traverse((object) => { const mesh = object as Mesh; if (mesh.isMesh && (mesh.material as ShaderMaterial).uniforms?.lift) found.push(mesh); }); return found; };
  const layers = layersOf(), materials = layers.map((mesh) => mesh.material as ShaderMaterial);
  // knee height and head height; the upper one shows only where the gas is thick; drawn after the floor marks, before the decorating boxes
  assert.deepEqual(layers.map((mesh, index) => [mesh.position.y, materials[index].uniforms.lift.value, mesh.renderOrder]), [[0.5, 0, 3], [1, 0.3, 4]]);
  for (const material of materials) assert.deepEqual([material.transparent, material.depthWrite, material.depthTest], [true, false, true]);
  assert.equal(layers[0].geometry, layers[1].geometry);
  assert.deepEqual(Array.from(layers[0].geometry.getAttribute('position').array), [0, 0, 0, 16, 0, 0, 0, 0, 11, 16, 0, 11], 'spread over the whole office');
  assert.deepEqual(Array.from(layers[0].geometry.getAttribute('uv').array), [0, 0, 1, 0, 0, 1, 1, 1], 'the first row of the picture is the north edge');
  const texture = materials[0].uniforms.map.value as DataTexture;
  assert.equal(materials[1].uniforms.map.value, texture);
  assert.equal(texture.image.data, gas.pixels, 'the very bytes the calculation writes');
  assert.deepEqual([texture.image.width, texture.image.height, texture.magFilter, texture.minFilter, texture.colorSpace, texture.flipY], [64, 44, LinearFilter, LinearFilter, NoColorSpace, false]);
  // clean air: hidden, nothing to redraw
  assert.equal(visibleMeshes(scene).length, plain);
  assert.equal(scene.syncGas(false), false);
  // a cloud: shown, and the picture is sent again each time the calculation ran — not in between
  gas.fart(officeFart({ x: 7.5, z: 6.5, dir: 'U' }, '#b5d568'));
  assert.equal(gas.tick(0.04), 1);
  const version = texture.version;
  assert.equal(scene.syncGas(false), true);
  assert.equal(visibleMeshes(scene).length, plain + 2);
  assert.equal(texture.version, version + 1);
  assert.equal(scene.syncGas(false), false);
  assert.equal(gas.tick(0.01), 0);
  assert.equal(scene.syncGas(false), false);
  assert.equal(texture.version, version + 1);
  // the shimmer clock comes from the gas; with motion set to minimal the layers are told to stay calm (no shimmer, fainter)
  assert.ok(materials[0].uniforms.time.value > 0);
  assert.deepEqual(materials.map((material) => material.uniforms.calm.value), [0, 0]);
  scene.syncGas(true);
  assert.deepEqual(materials.map((material) => material.uniforms.calm.value), [1, 1]);
  for (const material of materials) {
    assert.match(material.fragmentShader, /if \(d < 0\.16\) discard;/, 'too thin to see is not drawn');
    assert.match(material.fragmentShader, /floor\(\(gl_FragCoord\.xy - dots\.xy\) \/ dots\.z\);\s*if \(d < 0\.2 && mod\(at\.x \+ at\.y, 2\.0\) < 1\.0\) discard;/, 'a dotted edge, a dot being a dot of the office wherever it is drawn');
    assert.match(material.fragmentShader, /float al = d < 0\.33 \? 0\.2 : \(d < 0\.56 \? 0\.36 : 0\.52\);/, 'three bands');
    assert.match(material.fragmentShader, /n \* \(1\.0 - calm\)/);
  }
  // a rebuilt room brings a new gas: the old layers are disposed and replaced; leaving disposes the last ones
  const first = watch([layers[0].geometry, texture, ...materials]);
  scene.setGas(new OfficeGas(grid, DEFAULT_OFFICE_LAYOUT.wallItems));
  assert.equal(first.disposed, 4);
  assert.equal(visibleMeshes(scene).length, plain);
  const next = layersOf(), second = watch([next[0].geometry, (next[0].material as ShaderMaterial).uniforms.map.value as DataTexture, next[0].material as ShaderMaterial, next[1].material as ShaderMaterial]);
  assert.equal(next.length, 2);
  scene.dispose();
  assert.equal(second.disposed, 4);
  scene.setGas(gas);
  assert.equal(layersOf().length, 0, 'nothing is built after leaving');
});

test('a window and the terrace door have a shut picture and an open one, swapped in place; a fart lifts the body for a moment', () => {
  for (const kind of ['window', 'terrace'] as const) {
    const shut = officeVentPixels(kind, '#cfc8ba', 1.4, 2.4), open = officeVentPixels(kind, '#cfc8ba', 1.4, 2.4, true);
    assert.deepEqual([open.w, open.h], [shut.w, shut.h]);
    assert.notDeepEqual(open.data, shut.data);
    assert.deepEqual(officeVentPixels(kind, '#cfc8ba', 1.4, 2.4, false).data, shut.data);
    // the open one shows the sky
    const sky = (px: typeof open) => { let n = 0; for (let i = 0; i < px.data.length; i += 4) if (px.data[i] === 0xdf && px.data[i + 1] === 0xf3 && px.data[i + 2] === 0xfb) n += 1; return n; };
    assert.ok(sky(open) > 100 && sky(shut) === 0, kind);
  }
  const scene = new OfficeScene(painter);
  const layout = twoRooms([{ id: 'window-s', kind: 'window', side: 'S', line: 15, from: 4, to: 6, y0: 1.05, y1: 2.4 }, { id: 'window-w', kind: 'window', side: 'W', line: 0, from: 4, to: 6, y0: 1.05, y1: 2.4 }]);
  const grid = buildOfficeGrid(layout);
  scene.setRoom(grid, layout);
  const count = visibleMeshes(scene).length;
  /** each mesh's picture (or, for a strip painted with flat colours, its materials) */
  const looks = () => visibleMeshes(scene).map((mesh) => (Array.isArray(mesh.material) ? mesh.material.map((material) => material.uuid).join() : (mesh.material as unknown as { map?: Texture | null }).map?.uuid ?? ''));
  const changed = (a: string[], b: string[]) => a.filter((look, index) => look !== b[index]).length;
  const shut = looks();
  for (const id of ['window-1', 'terrace-1', 'window-w', 'window-s']) {
    assert.equal(scene.setVentOpen(id, true), true, id);
    assert.equal(changed(looks(), shut), 1, `${id}: one picture changed`);
    assert.equal(scene.setVentOpen(id, false), true);
    assert.deepEqual(looks(), shut, `${id}: and back`);
  }
  assert.equal(visibleMeshes(scene).length, count, 'nothing is added or removed');
  // boards, doors and things that are not there are not windows
  for (const id of ['whiteboard-1', 'door-1', 'nothing']) assert.equal(scene.setVentOpen(id, true), false, id);
  // both pictures belong to the room: a rebuilt room starts shut again with new pictures, and the old ones are disposed
  scene.setVentOpen('window-1', true);
  const open = looks(), held = watch([...resources(scene)].filter((thing) => (thing as Texture).isTexture && !painted.includes(thing as DataTexture)));
  scene.setRoom(grid, layout);
  assert.equal(held.disposed, held.total);
  const fresh = looks();
  assert.ok(changed(fresh, open) >= 4, 'new pictures all round');
  assert.equal(scene.setVentOpen('window-1', true), true);
  assert.equal(changed(looks(), fresh), 1, 'the rebuilt room started shut');
  // the little hop: the body is lifted, the shadow stays on the floor
  const person = scene.addPerson(officeArtFromPalette(OFFICE_DEFAULT_PALETTE)), walker = createOfficeWalker({ x: 5, z: 5, dir: 'D' });
  scene.placePerson(person, walker, false, 0.14);
  assert.deepEqual([person.mesh.position.y, person.shadow.position.y], [0.14, 0.02]);
  scene.placePerson(person, walker);
  assert.equal(person.mesh.position.y, 0);
  scene.dispose();
});

// ─── floor patterns and furniture colours ───

/** the first room and a second one south of it, with a door between */
const pair = twoRooms();

/** The floors, in the order of the rooms: flat at y = 0, laid with a picture that repeats. */
function floorsOf(scene: OfficeScene): Mesh[] {
  return meshes(scene).filter((mesh) => {
    const map = (mesh.material as unknown as { map?: DataTexture | null }).map, position = mesh.geometry.getAttribute('position');
    if (Array.isArray(mesh.material) || !map || map.wrapS !== RepeatWrapping || mesh.geometry.type !== 'BufferGeometry' || !position) return false;
    for (let i = 0; i < position.count; i++) if (position.getY(i) !== 0) return false;
    return true;
  });
}
const mapOf = (mesh: Mesh) => (mesh.material as unknown as { map: DataTexture }).map;
const bytesOf = (texture: DataTexture) => Array.from(texture.image.data as Uint8Array);
const bytesFor = (px: { w: number; h: number; data: Uint8ClampedArray | Uint8Array }) => { const made = officePixelTexture(px as never, true), bytes = bytesOf(made); made.dispose(); return bytes; };
/** every corner of a floor: where it is on the ground and where in the picture */
function corners(mesh: Mesh): Array<[number, number, number, number]> {
  const position = mesh.geometry.getAttribute('position'), uv = mesh.geometry.getAttribute('uv'), list: Array<[number, number, number, number]> = [];
  for (let i = 0; i < position.count; i++) list.push([position.getX(i), position.getZ(i), uv.getX(i), uv.getY(i)]);
  return list;
}

test('a floor with no pattern is laid exactly as before: the old planks, two cells a tile, at the same place in the picture', () => {
  const scene = new OfficeScene(painter);
  scene.setRoom(buildOfficeGrid(pair), pair);
  const floors = floorsOf(scene);
  assert.equal(floors.length, 2, 'one floor a room');
  pair.rooms.forEach((room, index) => {
    const map = mapOf(floors[index]);
    assert.deepEqual([map.image.width, map.image.height, map.magFilter, map.minFilter, map.wrapS, map.wrapT, map.colorSpace], [64, 64, NearestFilter, NearestFilter, RepeatWrapping, RepeatWrapping, NoColorSpace]);
    assert.deepEqual(bytesOf(map), bytesFor(officeFloorPixels(room.floor)), `${room.id}: the old picture, dot for dot`);
    // the old rule, written out: u = x / 2, v = (1 - z) / 2
    for (const [x, z, u, v] of corners(floors[index])) assert.deepEqual([u, v], [x / OFFICE_FLOOR_TILE_CELLS, (1 - z) / OFFICE_FLOOR_TILE_CELLS], `${room.id} at ${x},${z}`);
  });
  assert.deepEqual(scene.floorLooks(), ['#8a6f5a', '#b08b63']);
  scene.dispose();
});

test('a new colour or pattern repaints that one floor: one picture a room, the old one disposed, nothing else in the room rebuilt', () => {
  painted.length = 0;
  const scene = new OfficeScene(painter);
  scene.setRoom(buildOfficeGrid(pair), pair);
  const boards = painted.length, all = meshes(scene), held = resources(scene);
  const [first, second] = floorsOf(scene), firstMap = mapOf(first), planks = mapOf(second);
  // a check of the usual size is a picture of the same size: painted into the same texture, nothing made, nothing thrown away
  const check = pair.rooms.map((room, index) => (index === 1 ? { ...room, pattern: { kind: 'check' as const } } : room));
  const seen = watch([planks]);
  assert.equal(scene.setFloorLooks(check), 1, 'one floor changed');
  assert.equal(mapOf(second), planks);
  assert.equal(seen.disposed, 0);
  assert.deepEqual(bytesOf(planks), bytesFor(officeFloorLook(check[1]).pixels));
  for (const [x, z, u, v] of corners(second)) assert.deepEqual([u, v], [x / 2, (0 - z) / 2], 'a check starts on a cell line');
  assert.deepEqual(scene.floorLooks(), ['#8a6f5a', '#b08b63|check||2|']);
  // the same again: nothing to do
  const version = planks.version;
  assert.equal(scene.setFloorLooks(check), 0);
  assert.equal(planks.version, version);
  // big tiles are a bigger picture: a new texture, the old one disposed there and then, the corners moved to three cells a tile
  const tiles = pair.rooms.map((room, index) => (index === 1 ? { ...room, pattern: { kind: 'tile' as const, size: 3 as const } } : room));
  assert.equal(scene.setFloorLooks(tiles), 1);
  const big = mapOf(second);
  assert.notEqual(big, planks);
  assert.equal(seen.disposed, 1, 'the old picture is disposed');
  assert.deepEqual([big.image.width, big.image.height, big.magFilter, big.minFilter, big.wrapS, big.wrapT, big.generateMipmaps, big.colorSpace], [96, 96, NearestFilter, NearestFilter, RepeatWrapping, RepeatWrapping, false, NoColorSpace]);
  assert.deepEqual(bytesOf(big), bytesFor(officeFloorLook(tiles[1]).pixels));
  for (const [x, z, u, v] of corners(second)) assert.deepEqual([u, v], [Math.fround(x / 3), Math.fround((0 - z) / 3)]);
  // only that floor's picture changed: the same meshes, the same geometries, the other room's picture untouched, no board painted again
  assert.deepEqual(meshes(scene), all);
  assert.equal(mapOf(first), firstMap);
  assert.deepEqual(bytesOf(firstMap), bytesFor(officeFloorPixels('#8a6f5a')));
  assert.equal(painted.length, boards);
  const now = resources(scene);
  assert.equal(now.size, held.size, 'as many things held as before');
  assert.deepEqual([...now].filter((thing) => !held.has(thing)), [big]);
  // a colour alone goes the same way
  assert.equal(scene.setFloorLooks(tiles.map((room, index) => (index === 0 ? { ...room, floor: '#4b5d7a' } : room))), 1);
  assert.equal(mapOf(first), firstMap, 'same size: the same texture');
  assert.deepEqual(bytesOf(firstMap), bytesFor(officeFloorPixels('#4b5d7a')));
  // through every pattern and size and back, time after time: never more than one picture a floor
  const kinds = ['wood', 'plain', 'check', 'tile', 'mosaic', 'herringbone', 'carpet'] as const, made = new Set<DataTexture>();
  let gone = 0;
  const note = () => { for (const floor of floorsOf(scene)) { const map = mapOf(floor); if (!made.has(map)) { made.add(map); map.addEventListener('dispose', () => { gone += 1; }); } } };
  note();
  for (let round = 0; round < 3; round++) for (const kind of kinds) for (const size of [1, 2, 3] as const) {
    scene.setFloorLooks(pair.rooms.map((room) => ({ ...room, pattern: { kind, size } })));
    note();
    assert.equal(resources(scene).size, held.size, `${kind} ${size}`);
    assert.equal(made.size - gone, 2, `${kind} ${size}: two floors, two pictures alive`);
  }
  assert.equal(floorsOf(scene).length, 2);
  assert.ok(made.size > 30, `${made.size} pictures were made on the way`);
  // a rebuilt room starts from the layout's own patterns, and the pictures of the old room go with it
  const patterned = { ...pair, rooms: tiles };
  scene.setRoom(buildOfficeGrid(patterned), patterned);
  assert.equal(gone, made.size, 'every floor picture made on the way is gone');
  assert.deepEqual(bytesOf(mapOf(floorsOf(scene)[1])), bytesFor(officeFloorLook(tiles[1]).pixels));
  assert.deepEqual(scene.floorLooks(), ['#8a6f5a', '#b08b63|tile||3|']);
  const last = watch(resources(scene));
  scene.dispose();
  assert.equal(last.disposed, last.total);
  assert.equal(scene.setFloorLooks(check), 0, 'nothing after leaving');
});

test('a tile I drew is laid over the whole floor, repainted in place as I draw, and gives way to planks when the picture is deleted', () => {
  const scene = new OfficeScene(painter);
  const tiled = { ...pair, rooms: pair.rooms.map((room, index) => (index === 1 ? { ...room, pattern: { kind: 'art' as const, art: 'art-f11-1' } } : room)) };
  scene.setRoom(buildOfficeGrid(tiled), tiled);
  const floor = floorsOf(scene)[1];
  // the picture has not come yet: planks for now
  assert.deepEqual(bytesOf(mapOf(floor)), bytesFor(officeFloorPixels('#b08b63')));
  const art = createOfficePixels(32, 32);
  fillOfficeRect(art, '#e0675a', 0, 0, 16, 16);
  assert.equal(scene.setArt('art-f11-1', art), true);
  const laid = mapOf(floor);
  assert.deepEqual([laid.image.width, laid.image.height, laid.wrapS], [32, 32, RepeatWrapping]);
  assert.deepEqual(bytesOf(laid), bytesFor(officeFloorLook(tiled.rooms[1], () => art).pixels), 'my picture, its empty dots in the room\'s colour');
  for (const [x, z, u, v] of corners(floor)) assert.deepEqual([u, v], [x, 0 - z], 'one cell a tile');
  // the other floor is not a tile of it
  assert.deepEqual(bytesOf(mapOf(floorsOf(scene)[0])), bytesFor(officeFloorPixels('#8a6f5a')));
  // a stroke more: the same texture, painted again
  const version = laid.version;
  fillOfficeRect(art, '#2aa198', 16, 16, 16, 16);
  assert.equal(scene.setArt('art-f11-1', art), true);
  assert.equal(mapOf(floor), laid);
  assert.ok(laid.version > version);
  assert.deepEqual(bytesOf(laid), bytesFor(officeFloorLook(tiled.rooms[1], () => art).pixels));
  // the same picture can lie on the floor as a rug of its own at the same time
  const bare = meshes(scene).length;
  scene.setProps([{ id: 'r', kind: 'art-f11-1', x: 3, z: 12, rot: 0 }]);
  assert.equal(meshes(scene).length, bare + 1);
  scene.setProps([]);
  // deleted: planks again, the tile's texture disposed
  const gone = watch([laid]);
  scene.dropArt('art-f11-1');
  assert.equal(gone.disposed, 1);
  assert.deepEqual(bytesOf(mapOf(floor)), bytesFor(officeFloorPixels('#b08b63')));
  for (const [x, z, u, v] of corners(floor)) assert.deepEqual([u, v], [x / 2, (1 - z) / 2]);
  const rest = watch(resources(scene));
  scene.dispose();
  assert.equal(rest.disposed, rest.total);
});

test('furniture colours: dragging through a hundred colours leaves only the ones in use; black and white pieces still show their faces', () => {
  const scene = new OfficeScene(painter);
  scene.setRoom(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT);
  const kinds = OFFICE_FURNITURE_KINDS.map((kind, index): OfficeProp => ({ id: `p-${index}`, kind, x: 1 + index, z: 4, rot: 0 }));
  scene.setProps(kinds);
  const settled = scene.furniturePaints(), held = resources(scene).size;
  // the colour window, dragged: every value on the way is a rebuilt list
  const seen = new Set<Material | Texture>();
  let disposed = 0;
  for (let n = 0; n < 100; n++) {
    const tint = `#${(0x400000 + n * 0x010203).toString(16)}`;
    scene.setProps(kinds.map((prop) => ({ ...prop, tint })));
    for (const thing of resources(scene)) {
      if (!((thing as Material).isMaterial || (thing as Texture).isTexture) || seen.has(thing as Material | Texture)) continue;
      seen.add(thing as Material | Texture);
      (thing as Material).addEventListener('dispose', () => { disposed += 1; });
    }
    assert.ok(scene.furniturePaints() <= settled, `${scene.furniturePaints()} colours and pictures held after ${n + 1} colours (${settled} to begin with)`);
  }
  assert.ok(seen.size > 300, `${seen.size} things were made for colours passed through`);
  // back to the first colours: as many things as at the start, and everything made on the way that is not on screen is disposed
  scene.setProps(kinds);
  assert.equal(scene.furniturePaints(), settled);
  assert.equal(resources(scene).size, held);
  const still = resources(scene);
  assert.equal(disposed, [...seen].filter((thing) => !still.has(thing)).length, 'each colour passed through was disposed when it left the screen');
  assert.ok(disposed > 300);
  // what the preview is drawn with is kept while it is shown, whatever the list does
  scene.setGhost([{ kind: 'sofa', x: 0, z: 0, rot: 0, tint: '#123456' }]);
  scene.placeGhost({ x: 2, z: 8 });
  const withGhost = scene.furniturePaints();
  assert.ok(withGhost > settled);
  scene.setProps(kinds.map((prop) => ({ ...prop, tint: '#654321' })));
  scene.setProps(kinds);
  assert.equal(scene.furniturePaints(), withGhost, 'the preview keeps its colours');
  scene.setGhost(null);
  assert.equal(scene.furniturePaints(), settled);

  // the faces of a piece: as many different colours on a black one or a white one (or the loudest red) as on the usual one
  const faces = (prop: OfficeProp) => {
    scene.setProps([]);
    const before = new Set(meshes(scene));
    scene.setProps([prop]);
    const colours = new Set<string>();
    for (const mesh of meshes(scene)) {
      if (before.has(mesh)) continue;
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const flat = material as unknown as { color?: { r: number; g: number; b: number }; map?: Texture | null };
        if (flat.map || !flat.color) continue;
        if (!material.vertexColors) {
          colours.add(hex2(flat.color.r) + hex2(flat.color.g) + hex2(flat.color.b));
          continue;
        }
        // Merged furniture stores the untextured faces in vertex colours. Exclude the monitor's UV group.
        const { groups, attributes: { color }, index } = mesh.geometry;
        for (const group of groups) {
          if (Array.isArray(mesh.material) && mesh.material[group.materialIndex!] !== material) continue;
          for (let n = group.start; n < group.start + group.count; n++) {
            const i = index ? index.getX(n) : n;
            colours.add(hex2(color.getX(i)) + hex2(color.getY(i)) + hex2(color.getZ(i)));
          }
        }
      }
    }
    return colours.size;
  };
  for (const kind of ['desk', 'chair', 'sofa', 'table', 'partition']) {
    const usual = faces({ id: 'x', kind, x: 4, z: 4, rot: 0 });
    assert.ok(usual >= 3, `${kind}: ${usual} face colours`);
    for (const tint of ['#000000', '#0a0a0a', '#ffffff', '#fdfdfd', '#ff0000', '#00ff00', '#0000ff', '#ffff00']) {
      assert.equal(faces({ id: 'x', kind, x: 4, z: 4, rot: 0, tint }), usual, `${kind} in ${tint}: a face has run into the one beside it`);
    }
  }
  scene.dispose();
  assert.equal(disposed, seen.size, 'and leaving disposes the rest');
});

test('foot shadows lie wide across the screen whichever way the view is turned: people, plants, and the thing about to be put down', () => {
  const scene = new OfficeScene(painter);
  scene.setRoom(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT);
  const art = officeArtFromPalette(OFFICE_DEFAULT_PALETTE);
  const plants: OfficeProp[] = [{ id: 'a', kind: 'plant', x: 2, z: 2, rot: 0 }, { id: 'b', kind: 'tree', x: 4, z: 2, rot: 1 }];
  const blobs = () => {
    const found: Mesh[] = [];
    scene.world.traverse((object) => { if ((object as Mesh).isMesh && (object as Mesh).geometry.type === 'CircleGeometry') found.push(object as Mesh); });
    return found;
  };
  // The circle lies on the floor: its own x is the floor's x and its own y is the floor's z. Seen from the side (turned once or three
  // times) the floor's z is what runs across the screen, so that is where the long axis has to be.
  const check = (turn: OfficeTurn, count: number, label: string) => {
    const across = Math.abs(officeTurnPointBack(turn, 1, 0).x) === 1 ? 'x' : 'y', into = across === 'x' ? 'y' : 'x', found = blobs();
    assert.equal(found.length, count, `${label}: every shadow is there`);
    for (const blob of found) {
      assert.ok([0.3, 0.42].includes(blob.scale[across]), `${label}: as wide across the screen as it was made (${blob.scale[across]})`);
      assert.equal(blob.scale[into], blob.scale[across] * 0.75, `${label}: and three quarters of that into the screen`);
      assert.equal(blob.scale.z, 1);
    }
  };
  scene.addPerson(art);
  scene.setProps(plants);
  scene.setGhost([{ kind: 'plant', x: 0, z: 0, rot: 0 }]);
  check(0, 4, 'not turned');
  assert.deepEqual(blobs().map((blob) => [blob.scale.x, blob.scale.y]).sort((one, other) => one[0] - other[0]), [[0.3, 0.3 * 0.75], [0.3, 0.3 * 0.75], [0.3, 0.3 * 0.75], [0.42, 0.42 * 0.75]], 'the numbers they always had');
  for (const turn of [1, 2, 3, 0, 3, 1, 0] as OfficeTurn[]) {
    scene.setTurn(turn);
    check(turn, 4, `turned to ${turn}`);
  }
  assert.deepEqual(blobs().map((blob) => [blob.scale.x, blob.scale.y]).sort((one, other) => one[0] - other[0]), [[0.3, 0.3 * 0.75], [0.3, 0.3 * 0.75], [0.3, 0.3 * 0.75], [0.42, 0.42 * 0.75]], 'and back: exactly the numbers they had');
  // made while the view is turned: someone who comes in, furniture rebuilt, another thing picked to put down
  scene.setTurn(1);
  scene.addPerson(art);
  check(1, 5, 'someone came in while turned');
  scene.setProps([...plants, { id: 'c', kind: 'plant', x: 6, z: 2, rot: 0 }]);
  check(1, 6, 'furniture rebuilt while turned');
  scene.setGhost([{ kind: 'tree', x: 0, z: 0, rot: 0 }, { kind: 'plant', x: 1, z: 0, rot: 0 }]);
  check(1, 7, 'another thing to put down while turned');
  scene.setTurn(2);
  check(2, 7, 'turned to the back');
  scene.setProps(plants);
  scene.setGhost(null);
  check(2, 4, 'rebuilt at the back');
  scene.setTurn(3);
  check(3, 4, 'turned to the other side');
  scene.dispose();
});
