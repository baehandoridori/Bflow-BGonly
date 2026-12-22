import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, BoxGeometry, InstancedMesh, Matrix4, Vector3 } from 'three';
import { createParkingBay } from '../src/features/office/render/terraceParkingBay.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

test('외부 계단과 차고는 보행로·기본 테라스·옥상 벽을 피하고 날씨가 바뀌어도 배치를 유지한다', () => {
  const unit = new BoxGeometry();
  const bay = createParkingBay(unit, 4, 21.162, -3.28);
  assert.deepEqual(bay.group.position.toArray(), [4, -3.28, 21.162]);
  assert.equal(bay.group.children.length, 1);
  const mesh = bay.group.children[0];
  assert.ok(mesh instanceof InstancedMesh && !Array.isArray(mesh.material));
  const matrix = new Matrix4(), bounds = new Box3();
  const low = new Vector3(-.5, -.5, -.5), high = new Vector3(.5, .5, .5);
  const pieces: Box3[] = [];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    bounds.set(low, high).applyMatrix4(matrix);
    const { min, max } = bounds;
    assert.ok(min.x >= 17 && max.x <= 20.45 && min.z >= -11.66 && max.z <= -6.2);
    assert.ok(min.x >= 17.5 || min.z >= -10.162);
    assert.ok(max.y <= .1 || max.z < -6.55);
    assert.ok(max.y <= 5);
    pieces.push(bounds.clone());
  }
  const filled = (x: number, y: number, z: number) => pieces.some(piece => piece.containsPoint(new Vector3(x, y, z)));
  // 계단참이 문턱까지 이어지고, 주차장 뒤 외벽과 차 위층이 닫혀 있어야 한다.
  for (let i = 0; i <= 8; i++) assert.ok(filled(17.5, 1.69, -9.33 - i * .1));
  assert.ok(filled(17.5, 2.26, -10.02));
  for (const y of [.3, 1.7, 3.2, 4.56]) assert.ok(filled(18.59, y, -11.45));
  assert.ok(filled(19.38, 4.6, -8.3));
  assert.ok(!filled(19.38, 1.4, -8.3));
  const layout = mesh.instanceMatrix.array.slice();
  const swatches = ['sun', 'rain', 'snow'].map(weather => {
    bay.paint(districtLight(790, weather, 5));
    return mesh.instanceColor!.array[0];
  });
  assert.equal(new Set(swatches).size, 3);
  assert.deepEqual(mesh.instanceMatrix.array, layout);
  let freed = 0;
  mesh.addEventListener('dispose', () => freed++);
  mesh.material.addEventListener('dispose', () => freed++);
  unit.addEventListener('dispose', () => assert.fail('공용 지오메트리는 사용처에서 해제하지 않는다'));
  bay.dispose();
  assert.equal(freed, 2);
});
