import test from 'node:test';
import assert from 'node:assert/strict';
import { DataTexture, Vector3 } from 'three';
import type { BufferGeometry, Material, Mesh, Object3D, Texture } from 'three';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeProp } from '../src/shared/officeLayout.ts';
import { OFFICE_DESK_ART_CELLS, OFFICE_DESK_ITEM_KINDS, officeDeskArtKey, officeDeskPlaced, officeMyDeskView } from '../src/features/office/domain/officeDeskTop.ts';
import { officeFurniture, officePropPoint, officePropTop } from '../src/features/office/domain/officeFurniture.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { createOfficePixels, fillOfficeRect } from '../src/features/office/domain/officePixels.ts';
import { OFFICE_TURNS } from '../src/features/office/domain/officeTurn.ts';
import { OfficeScene } from '../src/features/office/render/OfficeScene.ts';
import { officeDeskItemBoxes } from './helpers/officeDeskItemBoxes.ts';

// Round 3, piece 3-5 — the things on my desk in the scene: built inside the desk's own group, so they stand on its top however
// the desk is turned, moved or looked at; nothing left behind when they change; the drawings I made standing among them.

const painter = () => new DataTexture(new Uint8Array(4), 1, 1);
const TOP = officeFurniture('desk')!.top!.y;

function meshes(scene: OfficeScene): Mesh[] {
  const found: Mesh[] = [];
  scene.world.traverse((object) => { if ((object as Mesh).isMesh) found.push(object as Mesh); });
  return found;
}
function resources(scene: OfficeScene): Set<BufferGeometry | Material | Texture> {
  const found = new Set<BufferGeometry | Material | Texture>();
  for (const mesh of meshes(scene)) {
    found.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      found.add(material);
      const map = (material as unknown as { map?: Texture | null }).map;
      if (map) found.add(map);
      const uniforms = (material as unknown as { uniforms?: Record<string, { value: unknown }> }).uniforms;
      if (uniforms) for (const uniform of Object.values(uniforms)) if ((uniform.value as Texture | null)?.isTexture) found.add(uniform.value as Texture);
    }
  }
  return found;
}
function watch(things: Iterable<{ addEventListener(type: 'dispose', listener: () => void): void }>): { disposed: number; total: number } {
  const count = { disposed: 0, total: 0 };
  for (const thing of things) { count.total += 1; thing.addEventListener('dispose', () => { count.disposed += 1; }); }
  return count;
}
const fresh = () => {
  const scene = new OfficeScene(painter);
  scene.setRoom(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT);
  return scene;
};
/** Where a mesh is in the world (the middle of a box, the feet of a standing picture). */
const worldOf = (scene: OfficeScene, mesh: Object3D) => { scene.world.updateMatrixWorld(true); return mesh.getWorldPosition(new Vector3()); };
const everything = { items: OFFICE_DESK_ITEM_KINDS.map((kind, n) => ({ kind, x: -12 + (n % 6) * 5, z: n < 6 ? -3 : 4 })) };

test('the things on my desk are built on that desk and nowhere else; changing them rebuilds only them', () => {
  const scene = fresh();
  const props: OfficeProp[] = [{ id: 'a', kind: 'desk', x: 2, z: 2, rot: 0 }, { id: 'b', kind: 'desk', x: 8, z: 2, rot: 0 }, { id: 'c', kind: 'chair', x: 2, z: 3, rot: 0 }];
  scene.setProps(props);
  const bare = new Set(meshes(scene));
  assert.equal(scene.deskItems(), 0);
  const items = officeDeskPlaced({ items: [{ kind: 'mug', x: 4, z: 5 }, { kind: 'pot', x: -8, z: 4 }] }, 1);
  scene.setDeskTops([{ id: 'a', y: TOP, items }]);
  assert.equal(scene.deskItems(), 2);
  const added = meshes(scene).filter((mesh) => !bare.has(mesh));
  assert.equal(added.length, officeDeskItemBoxes('mug', 'pot'), 'the boxes of a mug and those of a pot');
  for (const mesh of bare) assert.ok(meshes(scene).includes(mesh), 'the furniture was not rebuilt for it');
  for (const mesh of added) {
    const at = worldOf(scene, mesh);
    assert.ok(at.x > 2 && at.x < 4 && at.z > 2 && at.z < 3 && at.y >= TOP, `on desk a: ${at.x},${at.y},${at.z}`);
  }
  // the same list again: nothing new is made; another desk: they are there instead
  const held = resources(scene);
  scene.setDeskTops([{ id: 'a', y: TOP, items: [...items] }]);
  const again = resources(scene);
  assert.equal(again.size, held.size);
  for (const thing of again) assert.ok(held.has(thing));
  scene.setDeskTops([{ id: 'b', y: TOP, items }]);
  for (const mesh of meshes(scene).filter((mesh) => !bare.has(mesh))) assert.ok(worldOf(scene, mesh).x > 8, 'on desk b now');
  // a desk the scene does not have, an empty list, nothing: not drawn
  scene.setDeskTops([{ id: 'gone', y: TOP, items }]);
  assert.deepEqual([scene.deskItems(), meshes(scene).length], [0, bare.size]);
  scene.setDeskTops([{ id: 'a', y: TOP, items: [] }]);
  assert.equal(meshes(scene).length, bare.size);
  scene.setDeskTops([{ id: 'a', y: TOP, items }]);
  scene.setDeskTops([]);
  assert.equal(meshes(scene).length, bare.size);
  // a kind without a way to draw it is skipped, the rest is drawn
  scene.setDeskTops([{ id: 'a', y: TOP, items: [{ kind: 'hammock', x: 0, z: 0, index: 0 }, ...items] }]);
  assert.equal(scene.deskItems(), 2);
  // rebuilding the furniture puts them back on the rebuilt desk — or changes them, when told to
  scene.setProps([...props]);
  assert.equal(scene.deskItems(), 2);
  assert.equal(meshes(scene).length, bare.size + added.length);
  scene.setProps(props, [{ id: 'a', y: TOP, items: items.slice(0, 1) }]);
  assert.equal(scene.deskItems(), 1);
  scene.setProps(props, []);
  assert.equal(meshes(scene).length, bare.size);
  // while the desk is dragged its things go with it (the group is moved, nothing is rebuilt)
  scene.setDeskTops([{ id: 'a', y: TOP, items }]);
  const mug = meshes(scene).filter((mesh) => !bare.has(mesh))[0], before = worldOf(scene, mug).clone(), count = meshes(scene).length;
  scene.movePropTo('a', 3 + 5, 2.5 + 3);
  const after = worldOf(scene, mug);
  assert.deepEqual([after.x - before.x, after.y - before.y, after.z - before.z].map((value) => Math.round(value * 1e6) / 1e6), [5, 0, 3]);
  assert.equal(meshes(scene).length, count);
  scene.dispose();
  scene.setDeskTops([{ id: 'a', y: TOP, items }]);
  assert.equal(scene.deskItems(), 0, 'nothing is built after leaving');
});

test('every thing stays on the top of the desk: four turns of the desk, four turns of the view, with and without monitors', () => {
  const scene = fresh();
  const art = createOfficePixels(16, 16);
  fillOfficeRect(art, '#ff0000', 6, 10, 4, 6);
  assert.equal(scene.setDeskArt('drawn-1', art), true);
  const mine = { items: [...everything.items.slice(0, 9), { kind: 'drawn-1', x: 0, z: 6 }] };
  for (const rot of [0, 1, 2, 3] as const) for (const screens of [0, 2]) {
    const desk: OfficeProp = { id: 'd', kind: 'desk', x: 4, z: 4, rot, look: { screens } };
    const chairAt = officePropPoint(desk, 0, 1)!;
    const chair: OfficeProp = { id: 'c', kind: 'chair', x: Math.floor(chairAt.x), z: Math.floor(chairAt.z), rot };
    scene.setProps([desk], []);
    const plain = new Set(meshes(scene));
    const view = officeMyDeskView([desk, chair], 'c', mine);
    assert.ok(view && view.screens === screens, `the chair in front of a desk turned ${rot} faces it`);
    scene.setDeskTops([{ id: 'd', y: TOP, items: view.items }]);
    assert.equal(scene.deskItems(), 10);
    const top = officePropTop(desk)!, things = meshes(scene).filter((mesh) => !plain.has(mesh));
    assert.ok(things.length >= 10);
    const places = () => things.map((mesh) => { const at = worldOf(scene, mesh); return [at.x, at.y, at.z]; });
    const first = places();
    for (const [x, y, z] of first) {
      assert.ok(x >= top.x0 && x <= top.x1 && z >= top.z0 && z <= top.z1, `turned ${rot}, ${screens} monitors: ${x},${z} on the top ${JSON.stringify(top)}`);
      assert.ok(y >= TOP - 1e-9 && y < TOP + 0.4, `standing on it: ${y}`);
    }
    // the feet of each thing are where the rule says (the template place turned with the desk)
    const sprite = things.find((mesh) => (mesh.material as unknown as { uniforms?: unknown }).uniforms)!;
    const feet = worldOf(scene, sprite), said = officePropPoint(desk, view.items[9].x, view.items[9].z)!;
    assert.ok(Math.abs(feet.x - said.x) < 1e-9 && Math.abs(feet.z - said.z) < 1e-9 && Math.abs(feet.y - TOP) < 1e-9);
    // turning the view turns the room's frame, not the furniture: the things are where they were
    for (const turn of OFFICE_TURNS) {
      scene.setTurn(turn);
      scene.setRoom(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT);
      assert.deepEqual(places(), first, `view turned ${turn}`);
      assert.equal(scene.deskItems(), 10);
    }
    scene.setTurn(0);
    scene.setRoom(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT);
  }
  scene.dispose();
});

test('a thing I drew stands on the desk as a small picture facing the screen: repainted in place, gone with its drawing, nothing left on the GPU', () => {
  const scene = fresh();
  const desk: OfficeProp = { id: 'd', kind: 'desk', x: 4, z: 4, rot: 1 };
  const items = officeDeskPlaced({ items: [{ kind: 'drawn-1', x: 0, z: 4 }, { kind: 'drawn-1', x: 6, z: 4 }, { kind: 'mug', x: -6, z: 4 }] }, 1);
  scene.setProps([desk], [{ id: 'd', y: TOP, items }]);
  assert.equal(scene.deskItems(), 1, 'a drawing the scene was never given is not drawn');
  const before = new Set(meshes(scene));
  assert.equal(scene.setDeskArt('drawn-1', createOfficePixels(32, 32)), false, 'sixteen by sixteen, nothing else');
  assert.equal(scene.setDeskArt('art-s11-1', createOfficePixels(16, 16)), false, 'and only under a name of its own kind');
  const art = createOfficePixels(16, 16);
  fillOfficeRect(art, '#ff0000', 0, 0, 16, 1);
  assert.equal(scene.setDeskArt('drawn-1', art), true);
  assert.equal(scene.deskItems(), 3, 'given the drawing, the things made of it appear without being asked again');
  const sprites = meshes(scene).filter((mesh) => (mesh.material as unknown as { uniforms?: unknown }).uniforms && !before.has(mesh));
  assert.equal(sprites.length, 2);
  assert.equal(sprites[0].material, sprites[1].material, 'one material for every copy');
  const uniforms = (sprites[0].material as unknown as { uniforms: Record<string, { value: unknown }> }).uniforms;
  const size = uniforms.size.value as { x: number; y: number }, texture = uniforms.map.value as DataTexture;
  assert.deepEqual([size.x, size.y], [OFFICE_DESK_ART_CELLS, OFFICE_DESK_ART_CELLS], 'half a cell: a dot of the drawing is a dot of the office');
  assert.deepEqual([texture.image.width, texture.image.height], [16, 16]);
  assert.equal(sprites[0].rotation.y, 0);
  // edited: the same texture painted again, nothing rebuilt; a picture of another size is refused
  const version = texture.version, count = meshes(scene).length;
  fillOfficeRect(art, '#0000ff', 0, 15, 16, 1);
  assert.equal(scene.setDeskArt('drawn-1', art), true);
  assert.ok(texture.version > version);
  assert.equal(meshes(scene).length, count);
  assert.equal(scene.setDeskArt('drawn-1', createOfficePixels(32, 32)), false);
  // the paints of the things are kept while they are on the desk, and swept when they are not
  const mugPaints = scene.furniturePaints();
  scene.setDeskTops([{ id: 'd', y: TOP, items: items.slice(0, 2) }]);
  assert.ok(scene.furniturePaints() < mugPaints, 'the mug\'s colours are swept with the mug');
  scene.setDeskTops([{ id: 'd', y: TOP, items }]);
  assert.equal(scene.furniturePaints(), mugPaints);
  // deleted: the things made of it go first, then its texture and material are disposed
  const gone = watch([texture, sprites[0].material as Material]);
  scene.dropDeskArt('drawn-1');
  assert.deepEqual([gone.disposed, gone.total], [2, 2]);
  assert.equal(scene.deskItems(), 1, 'the mug is still there');
  scene.dropDeskArt('drawn-1');
  scene.setProps([desk]);
  assert.equal(scene.deskItems(), 1);
  // leaving disposes all that is left — the things\' boxes, their colours and painted faces, a drawing still held
  assert.equal(scene.setDeskArt('drawn-2', art), true);
  scene.setDeskTops([{ id: 'd', y: TOP, items: [...officeDeskPlaced(everything, 1), { kind: 'drawn-2', x: 0, z: 0.3, index: 99 }].slice(1) }]);
  const seen = watch(resources(scene));
  scene.dispose();
  assert.equal(seen.disposed, seen.total);
  assert.equal(scene.setDeskArt('drawn-3', art), false, 'nothing is made after leaving');
});

// ─── Round 4, A6: several people's desks ───

test('several desks at once: only the desk whose things changed is built again, and each is counted by itself', () => {
  const scene = fresh();
  const props: OfficeProp[] = [{ id: 'a', kind: 'desk', x: 2, z: 2, rot: 0 }, { id: 'b', kind: 'desk', x: 8, z: 2, rot: 1 }];
  scene.setProps(props);
  const bare = new Set(meshes(scene));
  const on = (...kinds: string[]) => officeDeskPlaced({ items: kinds.map((kind, n) => ({ kind, x: -8 + n * 5, z: 4 })) }, 1);
  scene.setDeskTops([{ id: 'a', y: TOP, items: on('mug', 'pot') }, { id: 'b', y: TOP, items: on('mug') }]);
  assert.deepEqual([scene.deskItems(), scene.deskItems('a'), scene.deskItems('b'), scene.deskItems('none')], [3, 2, 1, 0]);
  const on1 = meshes(scene).filter((mesh) => !bare.has(mesh)), isOnB = (mesh: Mesh) => worldOf(scene, mesh).x > 7;
  const ofA = on1.filter((mesh) => !isOnB(mesh)), ofB = on1.filter(isOnB);
  assert.deepEqual([ofA.length, ofB.length], [officeDeskItemBoxes('mug', 'pot'), officeDeskItemBoxes('mug')], 'the boxes of a mug and those of a pot');
  // b's one thing moves: a keeps the very same meshes, and so does every piece of furniture
  scene.setDeskTops([{ id: 'a', y: TOP, items: on('mug', 'pot') }, { id: 'b', y: TOP, items: on('mug', 'mug') }]);
  const after = new Set(meshes(scene));
  for (const mesh of [...bare, ...ofA]) assert.ok(after.has(mesh), 'not built again');
  for (const mesh of ofB) assert.ok(!after.has(mesh), 'that desk alone is new');
  assert.equal(scene.deskItems('b'), 2);
  // paints are swept only when no desk uses them: the pot is a's alone, the mug is on both
  const paints = scene.furniturePaints();
  scene.setDeskTops([{ id: 'a', y: TOP, items: on('mug', 'pot') }]);
  assert.deepEqual([scene.deskItems(), scene.furniturePaints()], [2, paints], 'the mug\'s colours are still on desk a');
  scene.setDeskTops([{ id: 'a', y: TOP, items: on('mug') }]);
  assert.ok(scene.furniturePaints() < paints, 'the pot\'s colours went with the pot');
  // two for one desk: the first is the one drawn — never both in one place
  scene.setDeskTops([{ id: 'a', y: TOP, items: on('mug') }, { id: 'a', y: TOP, items: on('pot', 'pot') }]);
  assert.equal(scene.deskItems(), 1);
  // rebuilding the furniture puts every desk's things back
  scene.setDeskTops([{ id: 'a', y: TOP, items: on('mug', 'pot') }, { id: 'b', y: TOP, items: on('mug') }]);
  scene.setProps([...props]);
  assert.deepEqual([scene.deskItems('a'), scene.deskItems('b')], [2, 1]);
  scene.dispose();
});

test('two people\'s drawn-1 are two drawings: each on its own desk, dropped by itself', () => {
  const scene = fresh(), red = createOfficePixels(16, 16), blue = createOfficePixels(16, 16);
  fillOfficeRect(red, '#ff0000', 0, 0, 16, 16);
  fillOfficeRect(blue, '#0000ff', 0, 0, 16, 16);
  const hers = officeDeskArtKey('user-2', 'drawn-1');
  assert.equal(scene.setDeskArt('drawn-1', red), true);
  assert.equal(scene.setDeskArt(hers, blue), true);
  const item = (kind: string) => [{ kind, x: 0, z: 0.2, index: 0 }];
  scene.setProps([{ id: 'a', kind: 'desk', x: 2, z: 2, rot: 0 }, { id: 'b', kind: 'desk', x: 8, z: 2, rot: 0 }], [{ id: 'a', y: TOP, items: item('drawn-1') }, { id: 'b', y: TOP, items: item(hers) }]);
  assert.equal(scene.deskItems(), 2);
  const colourAt = (far: boolean) => {
    const sprite = meshes(scene).find((mesh) => (mesh.material as unknown as { uniforms?: { map?: unknown } }).uniforms?.map && mesh.position.y === TOP && (worldOf(scene, mesh).x > 7) === far);
    if (!sprite) return null;
    const map = (sprite.material as unknown as { uniforms: Record<string, { value: unknown }> }).uniforms.map.value as DataTexture;
    return Array.from((map.image.data as Uint8Array).slice(0, 3));
  };
  assert.deepEqual([colourAt(false), colourAt(true)], [[255, 0, 0], [0, 0, 255]]);
  // hers edited, then hers deleted: mine stays as it is
  fillOfficeRect(blue, '#00ff00', 0, 0, 16, 16);
  scene.setDeskArt(hers, blue);
  assert.deepEqual([colourAt(false), colourAt(true)], [[255, 0, 0], [0, 255, 0]]);
  scene.dropDeskArt(hers);
  assert.deepEqual([colourAt(false), colourAt(true)], [[255, 0, 0], null]);
  scene.dropDeskArt('drawn-1');
  assert.equal(scene.deskItems(), 0);
  scene.dispose();
});

test('a hundred people come and go with their drawings: the scene holds what it held before', () => {
  const scene = fresh(), owned = (scene as unknown as { owned: Set<unknown> }).owned;
  scene.setProps([{ id: 'a', kind: 'desk', x: 2, z: 2, rot: 0 }, { id: 'b', kind: 'desk', x: 8, z: 2, rot: 0 }]);
  const art = createOfficePixels(16, 16);
  fillOfficeRect(art, '#ff0000', 0, 0, 16, 16);
  const round = (n: number) => {
    const key = officeDeskArtKey(`user-${n}`, 'drawn-1');
    scene.setDeskArt(key, art);
    scene.setDeskTops([{ id: n % 2 ? 'a' : 'b', y: TOP, items: [{ kind: key, x: 0, z: 0.2, index: 0 }, { kind: 'pot', x: 0.4, z: 0.2, index: 1 }] }]);
    assert.equal(scene.deskItems(), 2);
    scene.setDeskTops([]);
    scene.dropDeskArt(key);
  };
  round(0);
  // (the shapes of the pot are kept for the next pot: counted after the first round)
  const held = owned.size;
  for (let n = 1; n <= 100; n++) round(n);
  assert.equal(owned.size, held);
  scene.dispose();
  assert.equal(owned.size, 0);
});
