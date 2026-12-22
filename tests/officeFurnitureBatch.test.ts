import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, Texture } from 'three';
import type { Group, MeshBasicMaterial, MeshLambertMaterial } from 'three';
import type { OfficeProp } from '../src/shared/officeLayout.ts';
import { OfficeScene } from '../src/features/office/render/OfficeScene.ts';
import { createOfficeLightLook, OfficeLitSwap } from '../src/features/office/render/light/officeLit.ts';

const tank: OfficeProp = { id: 't', kind: 'aquarium', x: 2, z: 4, rot: 0 };
const parts = (group: Group) => group.children.filter((o): o is Mesh => o instanceof Mesh);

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

test('수조의 몸체를 한 덩이로 묶어도 면 · 색 · 그림이 미리보기와 같고, 불을 껐다 켜도 돌아온다', t => {
  const scene = new OfficeScene(() => new Texture()), swap = new OfficeLitSwap(createOfficeLightLook());
  t.after(() => { swap.dispose(); scene.dispose(); });
  scene.setGhost([tank]);
  const preview = (scene as unknown as { ghost: Group }).ghost.children[0] as Group;
  const expected = triangles(preview), boxes = parts(preview).length;
  scene.setProps([tank]);
  const placed = scene.propGroup('t')!;
  assert.ok(parts(placed).length < boxes && parts(placed).length <= 2);
  assert.deepEqual(triangles(placed), expected);
  swap.sync(scene.world);
  swap.restore(scene.world);
  assert.deepEqual(triangles(placed), expected);
});

test('책상과 의자는 수조처럼 묶지 않는다 — 공용 묶음(OfficeFurnitureBatches)이 맡는다', t => {
  const scene = new OfficeScene(() => new Texture());
  t.after(() => scene.dispose());
  const desk: OfficeProp = { id: 'd', kind: 'desk', x: 2, z: 4, rot: 0 };
  scene.setProps([desk]);
  assert.ok(parts(scene.propGroup('d')!).every(mesh => mesh.geometry.type === 'BoxGeometry'));
});
