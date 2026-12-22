import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { BackSide, BoxGeometry, DoubleSide, Group, InstancedMesh, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3 } from 'three';
import { BoxFaceCuller } from '../src/features/office/render/BoxFaceCuller.ts';
import type { TerraceTown } from '../src/features/office/render/TerraceTown.ts';

function eye(x: number, y: number, z: number) {
  const camera = new PerspectiveCamera();
  camera.position.set(x, y, z);
  camera.updateMatrixWorld();
  return camera;
}

test('상자와 재질을 공유해도 각자의 바깥 면만 요청하고, 그리는 동안 쓴 배열은 다음 장에 재사용한다', () => {
  const culler = new BoxFaceCuller();
  const common = new MeshBasicMaterial();
  const faces = Array<MeshBasicMaterial>(6).fill(common);
  const geometry = new BoxGeometry(4, 8, 12);
  const left = new Mesh(geometry, faces), right = new Mesh(geometry, faces);
  right.position.x = 20;
  right.updateMatrixWorld();
  culler.add(left); culler.add(right);
  let scratch: MeshBasicMaterial[] | undefined;
  culler.withVisibleFaces(eye(10, 10, 0), () => {
    assert.deepEqual(left.material.map(m => m.visible), [true, false, true, false, false, false]);
    assert.deepEqual(right.material.map(m => m.visible), [false, true, true, false, false, false]);
    assert.equal(common.visible, true);
    scratch = left.material;
  });
  assert.equal(left.material, faces);
  assert.equal(right.material, faces);
  culler.withVisibleFaces(eye(0, -10, -10), () => {
    assert.equal(left.material, scratch);
    assert.deepEqual(left.material.map(m => m.visible), [false, false, false, true, false, true]);
  });
  const swap = faces.slice();
  swap[0] = new MeshBasicMaterial({ side: BackSide });
  swap[1] = new MeshBasicMaterial({ side: DoubleSide });
  swap[2] = new MeshBasicMaterial({ wireframe: true });
  left.material = swap;
  culler.withVisibleFaces(eye(0, 0, 6), () => {
    assert.deepEqual(left.material.map(m => m.visible), [true, true, true, false, true, false]);
  });
  assert.equal(left.material, swap);
  culler.clear();
  culler.withVisibleFaces(eye(0, 0, 0), () => assert.equal(left.material, swap));
});

test('회전한 문짝, 늘인 부모, 음수 배율에서도 보이는 면을 잃지 않고 퇴화한 상자는 그대로 둔다', () => {
  const culler = new BoxFaceCuller();
  const faces = Array<MeshBasicMaterial>(6).fill(new MeshBasicMaterial());
  const mesh = new Mesh(new BoxGeometry(4, 2, .1), faces);
  const parent = new Group();
  parent.add(mesh);
  parent.position.set(12, -6, 7);
  parent.rotation.set(.12, 1.9, -.4);
  parent.scale.set(3, .7, -1.2);
  mesh.rotation.y = .7;
  mesh.position.z = 3;
  parent.updateMatrixWorld(true);
  culler.add(mesh);
  const at = new Vector3(-3, 0, 12).applyMatrix4(mesh.matrixWorld);
  culler.withVisibleFaces(eye(at.x, at.y, at.z), () => {
    assert.deepEqual(mesh.material.map(m => m.visible), [false, true, false, false, true, false]);
  });
  parent.visible = false;
  culler.withVisibleFaces(eye(0, 0, 0), () => assert.equal(mesh.material, faces));
  parent.visible = true;
  mesh.scale.x = 0;
  parent.updateMatrixWorld(true);
  const shifted = new Mesh(new BoxGeometry().translate(9, 2, 3), faces);
  const repeated = new InstancedMesh(new BoxGeometry(), faces, 2);
  culler.add(shifted); culler.add(repeated);
  culler.withVisibleFaces(eye(0, 0, 0), () => {
    for (const m of [mesh, shifted, repeated]) assert.equal(m.material, faces);
  });
});

test('테라스는 완전히 잘리는 소품만 생략한다. 계단실 전등과 광원은 남고, 그리기가 실패해도 다음 그림자의 재질과 소품은 복구된다', async t => {
  const bundle = await build({
    entryPoints: ['src/features/office/render/TerraceTown.ts'],
    format: 'esm', platform: 'node', bundle: true, write: false,
  });
  const module = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => ({ getContext() { return { canvas: this, fillRect() {} }; } }) },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'document', original);
    else Reflect.deleteProperty(globalThis, 'document');
  });
  const town: TerraceTown = new module.TerraceTown();
  t.after(() => town.dispose());
  town.place(0, 25, 12, -16, 16);
  town.group.updateMatrixWorld(true);
  // 서교동의 비정형 필지와 옥상 장식은 단일 재질이다. 면별 재질을 갖는 건물만 큐브 가시성 검사 대상이다.
  const buildings = town.group.children.filter(g => g.children.length > 0 && Array.isArray((g.children[0] as Mesh).material));
  const boxes = buildings.map(g => g.children[0]) as Mesh<BoxGeometry, MeshBasicMaterial[]>[];
  const materials = boxes.map(b => b.material);
  const props = buildings.flatMap(g => g.children.slice(1)) as Mesh<BoxGeometry, MeshBasicMaterial>[];
  const lamps = props.filter(p => town.glowing().includes(p.material));
  const spots = town.lightSpots().slice();
  const camera = eye(3.1, 25, 80);
  assert.ok(boxes.length > 0 && lamps.length > 0);
  town.withVisibleFaces(camera, () => {
    assert.ok(props.every(p => p.visible));
  }, { x: 10, y: .999 });
  assert.throws(() => town.withVisibleFaces(camera, () => {
    assert.ok(boxes.every(b => b.material.filter(m => m.visible).length <= 3));
    assert.ok(props.some(p => !p.visible));
    for (const p of props) {
      const max = p.position.z + p.scale.z / 2;
      assert.equal(p.visible, max >= 9.999 || lamps.includes(p));
    }
    assert.deepEqual(town.lightSpots(), spots);
    throw new Error('draw failure');
  }, { x: 10, y: 1 }), /draw failure/);
  town.cull(0, 40, 1, true);
  const originalVisibility = buildings.map(group => group.visible);
  assert.ok(originalVisibility.includes(false));
  const restore = town.showAll();
  assert.ok(buildings.every(g => g.visible));
  assert.ok(props.every(p => p.visible));
  boxes.forEach((b, i) => assert.equal(b.material, materials[i]));
  restore();
  assert.deepEqual(buildings.map(group => group.visible), originalVisibility);
});

test('서교동 시안에서만 맞은편을 6층으로 높이고 뒤편 55m 건물과 골목 바닥을 유지한다', async t => {
  const bundle = await build({
    entryPoints: ['src/features/office/render/TerraceTown.ts'],
    format: 'esm', platform: 'node', bundle: true, write: false,
  });
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => ({ getContext() { return { canvas: this, fillRect() {} }; } }) },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'document', original);
    else Reflect.deleteProperty(globalThis, 'document');
  });
  for (const study of [false, true]) {
    const code = 'const location = {search:"' + (study ? '' : '?terrace=B') + '"};\n' + bundle.outputFiles[0].text;
    const module = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
    const town: TerraceTown = new module.TerraceTown();
    t.after(() => town.dispose());
    town.place(0, 25, 12, -16, 16);
    const buildings = town.group.children.filter(g => g.children.length).map(g => g.children[0]);
    const facing = buildings.find(m => Math.abs(m.position.x) < m.scale.x / 2 && Math.abs(m.position.z - m.scale.z / 2 - 25) < .01);
    assert.ok(facing);
    const upper = town.group.getObjectByName('calliope-cornice') as Mesh | undefined;
    assert.equal(!!upper, study);
    upper?.geometry.computeBoundingBox();
    const cap = upper?.geometry.boundingBox;
    if (upper && cap) {
      assert.ok(Math.abs(upper.position.y - (facing.position.y + facing.scale.y / 2)) < .001);
      assert.ok(Math.abs(cap.max.x - cap.min.x - facing.scale.x) < .001);
      assert.ok(Math.abs(cap.max.z - cap.min.z - facing.scale.z) < .001);
      const shape = upper.geometry.getAttribute('position');
      for (let i = 0; i < shape.count; i++) if (shape.getY(i) > 2.6) {
        assert.ok(Math.abs(shape.getX(i)) < facing.scale.x / 2 - .9);
        assert.ok(Math.abs(shape.getZ(i)) < facing.scale.z / 2 - .9);
      }
    }
    assert.ok(Math.abs(facing.scale.y + (cap?.max.y ?? 0) - 1.64 * (study ? 6 : 5)) < .001);
    assert.equal(buildings.some(m => Math.abs(m.scale.y - 55 * 1.64 / 3.45) < .001), study);
    const ground = town.group.children.find(m => (m as Mesh).geometry?.type === 'PlaneGeometry') as Mesh<import('three').PlaneGeometry, MeshBasicMaterial> | undefined;
    assert.equal(!!ground, study);
    if (ground) {
      assert.equal(ground.geometry.parameters.width, 108);
      ground.geometry.computeBoundingBox();
      assert.ok(ground.geometry.boundingBox!.min.y < -1.8);
      let disposed = 0;
      for (const item of [upper!.geometry, (upper!.material as MeshBasicMaterial).map!, ground.geometry])
        item.addEventListener('dispose', () => { disposed++; });
      let released = false;
      ground.material.map!.addEventListener('dispose', () => { released = true; });
      town.place(1, 24, 12, -16, 16);
      assert.ok(released);
      assert.equal(disposed, 3);
    }
  }
});
