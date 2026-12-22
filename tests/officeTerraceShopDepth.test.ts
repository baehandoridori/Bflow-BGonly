import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, Color, Matrix4, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { shopDepth } from '../src/features/office/render/terraceShopDepth.ts';
import { calliopeEdges, streetSheets } from '../src/features/office/render/terraceSeogyo.ts';
import { calliopeEast, calliopeWest } from '../src/features/office/render/terraceSite.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

const width = calliopeEast - calliopeWest, height = 7.2, depth = 6.7;
const [W, H] = streetSheets.calliope;

test('상가의 유리문과 창구가 서로 다른 깊이로 들어가도 도트 좌표와 간판 자리는 유지된다', t => {
  const unit = new BoxGeometry(), shops = shopDepth(unit, width, height, depth);
  const mat = new MeshBasicMaterial(), block = new Mesh(shops.wall, mat);
  t.after(() => { shops.dispose(); unit.dispose(); mat.dispose(); });
  block.scale.set(width, height, depth);
  block.position.set(0, height / 2, depth / 2);
  block.updateMatrixWorld();
  assert.equal(shops.wall.groups.length, 6);
  const ray = new Raycaster(), near = (a: number, b: number) => assert.ok(Math.abs(a - b) < .00001, `${a} ≠ ${b}`);
  function at(dot: number, y: number) {
    const x = width * (.5 - dot / W);
    ray.set(new Vector3(x, y, -2), new Vector3(0, 0, 1));
    const hit = ray.intersectObject(block)[0];
    assert.ok(hit.uv);
    near(hit.uv.x, dot / W);
    near(hit.uv.y, y / height);
    return hit.point.z;
  }
  for (let col = .5; col < W; col++) {
    near(at(col, 33 * height / H), 0);
    const glass = at(col, .43);
    assert.ok(glass > -.00001 && glass < .36);
  }
  assert.ok(at(48, .39) > at(29, .39) + .13);
  assert.ok(at(96, .39) > at(116, .39) + .16);
  assert.ok(at(190, .39) > at(168, .39) + .12);
  // 도로 쪽에서 비스듬히 봐도 문 뒤로 배경이 새지 않는다.
  for (const dx of [-.65, .65]) for (let col = 1; col < W; col++) {
    ray.set(new Vector3(width * (.5 - col / W) - dx, .49, -1), new Vector3(dx, 0, 1).normalize());
    const hit = ray.intersectObjects([block, shops.mesh])[0];
    assert.ok(hit && hit.point.z < .37, `유리 틈 ${col}`);
  }
});

test('모든 점포의 현관등은 영업시간을 따르고 문턱과 소품은 차양 아래 한 묶음에 남는다', () => {
  const unit = new BoxGeometry(), shops = shopDepth(unit, width, height, depth);
  const { mesh } = shops;
  assert.equal(mesh.geometry, unit);
  assert.ok(mesh.count < 240);
  mesh.computeBoundingBox();
  assert.ok(mesh.boundingBox && mesh.boundingBox.min.z > -.24 && mesh.boundingBox.max.y < .94);
  const night = districtLight(1170, 'sun', 9);
  const sample = (open: number) => {
    shops.paint(night, i => i === open);
    return Array.from({length: mesh.count}, (_, i) => {
      const color = new Color();
      mesh.getColorAt(i, color);
      return color;
    });
  };
  const closed = sample(-1), m = new Matrix4();
  for (let shop = 0; shop < calliopeEdges.length - 1; shop++) {
    const lit = sample(shop);
    let lamps = 0;
    lit.forEach((color, i) => {
      if (color.equals(closed[i])) return;
      mesh.getMatrixAt(i, m);
      const u = (.5 - m.elements[12] / width) * W;
      assert.ok(u >= calliopeEdges[shop] && u < calliopeEdges[shop+1]);
      assert.ok(color.r > closed[i].r);
      lamps++;
    });
    assert.ok(lamps > 0);
  }
  assert.deepEqual(sample(-1), closed);
  let shared = 0, own = 0;
  unit.addEventListener('dispose', () => shared++);
  shops.wall.addEventListener('dispose', () => own++);
  mesh.material.addEventListener('dispose', () => own++);
  mesh.addEventListener('dispose', () => own++);
  shops.dispose();
  assert.equal(own, 3);
  assert.equal(shared, 0);
  unit.dispose();
});
