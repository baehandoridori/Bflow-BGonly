import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, BoxGeometry, DataTexture, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { officeSide } from '../src/features/office/render/terraceSite.ts';
import { lane23, lane29 } from '../src/features/office/render/terraceJunction.ts';
import { createSideStreet } from '../src/features/office/render/terraceSideStreet.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

test('29가길은 삼거리의 끝에서 시작해 사무실 뒤까지 한 면으로 이어진다', t => {
  const unit = new BoxGeometry();
  const cx = 4, far = 26.162, y = -4.5;
  t.after(() => unit.dispose());
  for (const [branch, end] of [[-22.4, -54], [-19.2, -30.33]]) {
    const lane = createSideStreet(unit, cx, far, y, branch, end);
    t.after(() => lane.dispose());
    lane.paint(districtLight(735, 'sun', 6));
    lane.group.updateMatrixWorld();
    const [road, fittings] = lane.group.children;
    assert.ok(road instanceof Mesh && road.material instanceof MeshBasicMaterial);
    assert.ok(fittings instanceof InstancedMesh && lane.group.children.length === 2);
    const tex = road.material.map;
    assert.ok(tex instanceof DataTexture && tex.image.width * tex.image.height < 100000);
    const { width, height, data } = tex.image;
    assert.ok(data instanceof Uint8Array);
    const ray = new Raycaster();
    const hit = (x: number, z: number) => {
      ray.set(new Vector3(cx + branch + x, 3, far + z), new Vector3(0, -1, 0));
      return ray.intersectObject(road)[0];
    };
    const color = (x: number, z: number) => {
      const dot = hit(x, z);
      assert.ok(dot && dot.uv && Math.abs(dot.point.y - (y + .019)) < .001);
      const i = 4 * (Math.floor(dot.uv.y * height) * width + Math.floor(dot.uv.x * width));
      return data[i] << 16 | data[i + 1] << 8 | data[i + 2];
    };
    assert.equal(hit(0, -9.98), undefined);
    assert.equal(hit(0, end - .02), undefined);
    assert.equal(hit(-3.7, -10.1), undefined);
    assert.ok(hit(-3.7, -15));
    assert.equal(hit(3.42, -15), undefined);
    for (let z = -10.02; z > end; z -= .22) {
      const x = .03 * (z + 10);
      for (const off of [-1.61, 0, 1.61]) {
        assert.ok([0x595c68, 0x5f616c, 0x66646b, 0xdbd6c6].includes(color(x + off, z)));
      }
    }
    // 안쪽(-Z)을 향하는 화살표는 머리 쪽만 넓다.
    assert.equal(color(-.03 * 4.6 + .23, -14.6), 0xdbd6c6);
    assert.notEqual(color(-.03 * 3.6 + .23, -13.6), 0xdbd6c6);
    const daylight = color(0, -10.1);
    lane.paint(districtLight(1260, 'rain', 11));
    assert.notEqual(color(0, -10.1), daylight);
  }
});

test('낮은 설비는 편의점과 사무실 사이의 차도를 비우고, 해제할 때 공유 상자는 남긴다', () => {
  const unit = new BoxGeometry();
  const lane = createSideStreet(unit, 4, 26.162, -4.5, -22.4, -54);
  lane.paint(districtLight(1140, 'sun', 11));
  const [road, fittings] = lane.group.children;
  assert.ok(road instanceof Mesh && road.material instanceof MeshBasicMaterial && road.material.map);
  assert.ok(fittings instanceof InstancedMesh && fittings.material instanceof MeshBasicMaterial);
  unit.computeBoundingBox();
  const bound = new Box3(), m = new Matrix4();
  let transformer = 0, cables = 0;
  for (let i = 0; i < fittings.count; i++) {
    fittings.getMatrixAt(i, m);
    bound.copy(unit.boundingBox!).applyMatrix4(m);
    if (bound.min.y < 3) assert.ok(bound.max.x < -2.02 + .03 * bound.min.z || bound.min.x > 2.02);
    if (bound.min.y > 4 && bound.max.y < 5 && bound.min.z < -7 && bound.max.y - bound.min.y > .5) transformer++;
    if (bound.min.y > 5 && bound.max.z - bound.min.z > 1.5) cables++;
  }
  assert.equal(transformer, 2);
  assert.equal(cables, 3 * 2 * 6);
  let shared = false, disposed = 0;
  unit.addEventListener('dispose', () => { shared = true; });
  for (const child of [road.geometry, road.material, road.material.map, fittings, fittings.material]) {
    child.addEventListener('dispose', () => { disposed++; });
  }
  lane.dispose();
  assert.equal(disposed, 5);
  assert.equal(shared, false);
  assert.equal(lane.group.children.length, 0);
  unit.dispose();
});

test('플레이 필지가 넓어져도 23길의 같은 쪽에서 사무실과 CU 사이로 29가길이 지난다', () => {
  for (const edge of [-12, -19, -22, -26]) {
    const { branchX, cuRight, cuLeft, cuDepth, cuFront } = officeSide(edge);
    assert.ok(cuFront < lane23(cuRight) - 1.6);
    assert.ok(cuLeft < cuRight);
    for (let z = cuFront; z >= cuFront - cuDepth; z -= .2) {
      const middle = lane29(z, branchX);
      assert.ok(cuRight + 3 < middle && middle + 3 < edge);
    }
  }
});
