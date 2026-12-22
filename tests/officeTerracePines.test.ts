import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, Vector3 } from 'three';
import { createPines } from '../src/features/office/render/terracePines.ts';
import { campus } from '../src/features/office/render/terraceHongmun.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

test('홍문관 수목은 하나의 불투명 메시로 차도와 정문 앞을 비워두며 계절만 바뀐다', () => {
  const trees = createPines(10, 20, -3.28);
  try {
    const { group } = trees;
    assert.deepEqual(group.position.toArray(), [10 + campus.x, -3.28, 20 + campus.z]);
    assert.equal(group.rotation.y, campus.yaw);
    assert.equal(group.children.length, 1);
    const mesh = group.children[0];
    assert.ok(mesh instanceof Mesh);
    const { position, normal, color } = mesh.geometry.attributes;
    assert.equal(mesh.material.transparent, false);
    assert.ok(position.count / 3 < 6000);
    const v = new Vector3();
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i);
      assert.ok(Math.abs(v.z) > 5.35);
      assert.ok(v.x < -5 || v.x > 12);
      assert.ok(Math.abs(v.fromBufferAttribute(normal, i).length() - 1) < .001);
    }
    const paint = (season: string) => {
      trees.paint(districtLight(720, season, 10));
      return color.array.slice();
    };
    const day = paint('sun');
    assert.notDeepEqual(paint('leaf'), day);
    assert.notDeepEqual(paint('snow'), day);
    assert.deepEqual(paint('sun'), day);
  } finally { trees.dispose(); }
});
