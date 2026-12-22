import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  PerspectiveCamera, Scene,
} from 'three';
import { OfficeFurnitureBatches } from '../src/features/office/render/OfficeFurnitureBatches.ts';

function fixture(n: number) {
  const world = new Scene(), camera = new PerspectiveCamera(), props = new Group();
  const geometry = new BoxGeometry(2, 1, 3);
  const faces = Array.from({ length: 6 }, () => new MeshBasicMaterial());
  const batches = new OfficeFurnitureBatches();
  world.add(props);
  const parts = Array.from({ length: n }, (_, i) => {
    const parent = new Group(), part: Mesh = new Mesh(geometry, [...faces]);
    parent.position.set(3 * i, 0, i - 2);
    part.position.set(0, .5, .2);
    props.add(parent);
    parent.add(part);
    return part;
  });
  function apply() {
    world.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    batches.apply(world, camera);
    const draws: InstancedMesh[] = [];
    world.traverseVisible(o => { if (o instanceof InstancedMesh) draws.push(o); });
    return draws;
  }
  return { world, camera, props, geometry, faces, batches, parts, apply };
}

function checkTransforms(draw: InstancedMesh, parts: Mesh[]) {
  assert.equal(draw.count, parts.length);
  const actual = new Matrix4();
  parts.forEach((mesh, i) => {
    draw.getMatrixAt(i, actual);
    assert.deepEqual(actual.elements, mesh.matrixWorld.elements.map(Math.fround));
  });
}

test('같은 모양과 면별 재질이 4개 이상인 부품만 묶고 원본은 렌더 직후 복원한다', () => {
  const { world, props, parts, geometry, faces, batches, apply } = fixture(12);
  const parents = parts.map(part => part.parent);
  // 같은 색이어도 다른 재질, 다른 면 순서 또는 별도 지오메트리면 공유할 수 없다.
  parts[4].material = [...faces].reverse();
  parts[5].material = faces.map(m => m.clone());
  parts[6].geometry = geometry.clone();
  parts[7].layers.set(1);
  parts[8].add(new Group());
  parts[9].renderOrder = 1;
  parts[10].parent!.renderOrder = 1;
  parts[11].material = faces[0];
  batches.build(props);
  const draws = apply();
  assert.equal(draws.length, 1);
  assert.equal(draws[0].geometry, geometry);
  checkTransforms(draws[0], parts.slice(0, 4));
  parts.forEach((mesh, i) => {
    assert.equal(mesh.visible, i >= 4);
    assert.equal(mesh.parent, parents[i]);
  });
  batches.restore();
  assert.equal(world.children.length, 1);
  assert.equal(world.children[0], props);
  assert.ok(parts.every(m => m.visible));
  batches.clear();
});

test('정지한 부품 행렬은 재전송하지 않고 상위 가구의 이동·회전·크기 변경은 즉시 반영한다', () => {
  const { props, parts, batches, apply } = fixture(5);
  props.rotation.y = .25;
  props.position.x = -8;
  batches.build(props);
  const [draw] = apply();
  checkTransforms(draw, parts);
  const version = draw.instanceMatrix.version;
  batches.restore();
  assert.equal(apply()[0], draw);
  assert.equal(draw.instanceMatrix.version, version);
  batches.restore();
  const moving = parts[2].parent!;
  moving.position.z += 7;
  moving.rotation.y = Math.PI / 2;
  moving.scale.set(1.2, 1, .7);
  assert.equal(apply()[0], draw);
  assert.ok(draw.instanceMatrix.version > version);
  checkTransforms(draw, parts);
  batches.clear();
});

test('두 종류의 부품을 따로 묶고 편집 중 교체된 형상·자식 추가·그리기 순서 변경을 반영한다', () => {
  const { props, parts, batches, apply } = fixture(11);
  const top = new BoxGeometry(3, .2, 1);
  for (const mesh of parts.slice(7)) mesh.geometry = top;
  batches.build(props);
  const draws = apply();
  assert.equal(draws.length, 2);
  checkTransforms(draws.find(draw => draw.geometry === top)!, parts.slice(7));
  checkTransforms(draws.find(draw => draw.geometry !== top)!, parts.slice(0, 7));
  batches.restore();
  const newTop = new BoxGeometry(5, .2, 2);
  for (const mesh of parts.slice(7)) mesh.geometry = newTop;
  parts[0].add(new Group());
  parts[1].renderOrder = 2;
  parts[2].parent!.renderOrder = 3;
  const changed = apply();
  assert.equal(changed.length, 1);
  checkTransforms(changed[0], parts.slice(3, 7));
  assert.ok(parts.slice(7).every(m => m.visible));
  batches.clear();
});

test('숨긴 가구·반전·영 크기·다른 레이어는 제외하고 4개 미만이 되면 원본을 유지한다', () => {
  const { camera, props, parts, batches, apply } = fixture(9);
  batches.build(props);
  parts[0].visible = false;
  parts[2].parent!.visible = false;
  parts[4].parent!.scale.x = -1;
  parts[5].scale.y = 0;
  parts[7].layers.set(1);
  const eligible = [parts[1], parts[3], parts[6], parts[8]];
  checkTransforms(apply()[0], eligible);
  assert.ok(eligible.every(m => !m.visible));
  assert.ok([2, 4, 5, 7].every(i => parts[i].visible));
  batches.restore();
  assert.equal(parts[0].visible, false);
  assert.equal(parts[2].parent!.visible, false);
  parts[1].visible = false;
  assert.equal(apply().length, 0);
  assert.ok(parts.slice(2).every(m => m.visible));
  batches.restore();
  parts[1].visible = true;
  props.visible = false;
  assert.equal(apply().length, 0);
  batches.restore();
  props.visible = true;
  camera.layers.set(1);
  assert.equal(apply().length, 0);
  assert.ok(eligible.every(m => m.visible));
  batches.restore();
  camera.layers.set(0);
  parts[0].visible = true;
  checkTransforms(apply()[0], [parts[0], ...eligible]);
  batches.clear();
});

test('조명 전환 후 현재 재질과 그림자 수신 설정을 따르고 개별 예외는 원본으로 그린다', () => {
  const { props, parts, faces, batches, apply } = fixture(7);
  batches.build(props);
  const lit = faces.map(() => new MeshLambertMaterial());
  for (const mesh of parts) {
    mesh.material = [...lit];
    mesh.receiveShadow = true;
  }
  parts[4].receiveShadow = false;
  parts[5].material = [...lit.slice(0, 5), faces[5]];
  parts[6].geometry = parts[6].geometry.clone();
  const [draw] = apply();
  assert.equal(draw.material, parts[0].material);
  assert.equal(draw.receiveShadow, true);
  checkTransforms(draw, parts.slice(0, 4));
  assert.ok(parts.slice(4).every(m => m.visible));
  batches.restore();
  lit[1].transparent = true;
  assert.equal(apply().length, 0);
  batches.restore();
  lit[1].transparent = false;
  lit[1].visible = false;
  assert.equal(apply().length, 0);
  batches.restore();
  for (const mesh of parts) {
    mesh.material = faces;
    mesh.receiveShadow = false;
  }
  assert.equal(apply()[0], draw);
  assert.equal(draw.material, faces);
  assert.equal(draw.receiveShadow, false);
  checkTransforms(draw, parts.slice(0, 6));
  batches.clear();
});

test('렌더 중 재구성·해제 시 원본을 복원하고 인스턴스만 한 번씩 해제한다', () => {
  const { world, props, geometry, faces, parts, batches, apply } = fixture(4);
  let borrowedDisposed = 0, disposed = 0;
  geometry.addEventListener('dispose', () => borrowedDisposed++);
  for (const m of faces) m.addEventListener('dispose', () => borrowedDisposed++);
  batches.build(props);
  const [first] = apply();
  first.addEventListener('dispose', () => disposed++);
  batches.build(props);
  assert.equal(disposed, 1);
  assert.ok(parts.every(m => m.visible));
  const [second] = apply();
  assert.notEqual(second, first);
  second.addEventListener('dispose', () => disposed++);
  batches.clear();
  batches.clear();
  assert.equal(disposed, 2);
  assert.equal(borrowedDisposed, 0);
  assert.equal(world.children.length, 1);
  assert.ok(parts.every(m => m.visible));
  assert.equal(apply().length, 0);
});
