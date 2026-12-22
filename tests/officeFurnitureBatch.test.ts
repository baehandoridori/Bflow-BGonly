import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, Raycaster, Texture, Vector3 } from 'three';
import type { Group, MeshBasicMaterial, MeshLambertMaterial } from 'three';
import { DEFAULT_OFFICE_LAYOUT, type OfficeProp } from '../src/shared/officeLayout.ts';
import { officeDeskPlaced } from '../src/features/office/domain/officeDeskTop.ts';
import { OfficeScene } from '../src/features/office/render/OfficeScene.ts';
import { createOfficeLightLook, OfficeLitSwap } from '../src/features/office/render/light/officeLit.ts';

const body = (group: Group) => group.children[0] as Mesh;
const desk: OfficeProp = { id: 'd', kind: 'desk', x: 2, z: 4, rot: 0 };
const chair: OfficeProp = { id: 'c', kind: 'chair', x: 2.5, z: 6, rot: 0 };

// 원래 상자의 각 삼각형과 묶인 삼각형을 같은 좌표계에서 비교한다. 면 순서와 모니터의 UV도 보존돼야 한다.
function triangles(group: Group) {
  const result: string[] = [];
  for (const mesh of group.children) {
    assert.ok(mesh instanceof Mesh);
    const { index, groups, attributes: { position, normal, uv, color } } = mesh.geometry;
    for (const { start, count, materialIndex } of groups) {
      const face = mesh.material[materialIndex] as MeshBasicMaterial | MeshLambertMaterial;
      for (let i = start; i < start + count; i += 3) {
        const tri = [0, 1, 2].map(j => {
          const p = index.getX(i + j);
          const rgb = face.vertexColors ? [color.getX(p), color.getY(p), color.getZ(p)] : face.color.toArray();
          return [position.getX(p) + mesh.position.x, position.getY(p) + mesh.position.y, position.getZ(p) + mesh.position.z,
            normal.getX(p), normal.getY(p), normal.getZ(p), uv.getX(p), uv.getY(p), ...rgb].map(Math.fround);
        });
        result.push(JSON.stringify([face.map?.uuid, tri]));
      }
    }
  }
  return result.sort();
}

test('책상과 의자는 미리보기의 모든 면과 색, 모니터와 선택 위치를 조명 전환 때도 유지한다', t => {
  const scene = new OfficeScene(() => new Texture()), swap = new OfficeLitSwap(createOfficeLightLook());
  t.after(() => { swap.dispose(); scene.dispose(); });
  const variants = [chair, ...[0, 1, 2, 3].map(screens => ({ ...desk, id: 'd' + screens, look: { screens } }))];
  scene.setProps(variants);
  for (const prop of variants) {
    const placed = scene.propGroup(prop.id)!;
    scene.setGhost([prop]);
    const preview = (scene as unknown as { ghost: Group }).ghost.children[0] as Group;
    const expected = triangles(preview);
    assert.equal(expected.length, preview.children.length * 12);
    assert.equal(placed.children.length, 1);
    assert.equal(body(placed).geometry.groups.length, 1 + (prop.look?.screens ?? 0));
    assert.deepEqual(triangles(placed), expected);
    const ray = new Raycaster(new Vector3(3.04, 3, prop.z + .53), new Vector3(0, -1, 0));
    const hit = (group: Group) => {
      group.updateMatrixWorld(true);
      return ray.intersectObject(group)[0].distance;
    };
    assert.ok(Math.abs(hit(preview) - hit(placed)) < 1e-6);
    swap.sync(scene.world);
    assert.ok(body(placed).castShadow && body(placed).receiveShadow);
    assert.deepEqual(triangles(placed), expected);
    swap.restore(scene.world);
    assert.deepEqual(triangles(placed), expected);
  }
});

test('기본 사무실의 책상과 의자 12개는 몸체와 모니터에 그리기 요청 18회만 쓴다', t => {
  const scene = new OfficeScene(() => new Texture());
  t.after(() => scene.dispose());
  const props = DEFAULT_OFFICE_LAYOUT.props.filter(p => p.kind === 'desk' || p.kind === 'chair');
  scene.setProps(props);
  const meshes = props.map(p => body(scene.propGroup(p.id)!));
  assert.equal(meshes.length, 12);
  assert.equal(meshes.reduce((n, mesh) => n + mesh.geometry.groups.length, 0), 18);
  assert.equal(new Set(meshes.map(mesh => mesh.geometry)).size, 2);
});

test('공유한 몸체를 움직이거나 소품을 바꿔도 다른 가구에 영향이 없고 마지막 가구를 치울 때 해제한다', t => {
  const scene = new OfficeScene(() => new Texture());
  t.after(() => scene.dispose());
  const other = { ...desk, id: 'rotated', x: 8, rot: 1 as const, look: { screens: 1 } };
  scene.setProps([desk, other, { ...desk, id: 'blue', tint: '#1050a0' }, chair, { ...chair, id: 'spare', x: 8.5 }]);
  const group = (id: string) => scene.propGroup(id)!;
  const shape = body(group('d')).geometry;
  assert.equal(body(group('rotated')).geometry, shape);
  assert.notEqual(body(group('blue')).geometry, shape);
  const old = group('spare').position.clone();
  scene.rollChair('c', { x: 4, z: 8, angle: .4, lift: .2 });
  assert.deepEqual(group('spare').position, old);
  assert.equal(group('c').rotation.y, .4);
  scene.setDeskTops([{ id: 'd', y: .77, items: officeDeskPlaced({ items: [{ kind: 'pot', x: 4, z: 5 }] }, 1) }]);
  assert.equal(group('d').children.length, 2);
  assert.equal(group('rotated').children.length, 1);
  scene.setDeskTops([]);
  assert.equal(body(group('d')).geometry, shape);
  let released = 0;
  shape.addEventListener('dispose', () => released++);
  scene.setProps([other]);
  assert.equal(released, 0);
  scene.setProps([]);
  assert.equal(released, 1);
});
