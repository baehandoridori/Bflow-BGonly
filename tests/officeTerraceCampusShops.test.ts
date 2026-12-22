import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, BoxGeometry, DataTexture, Mesh, MeshBasicMaterial, NearestFilter, Raycaster, Vector3 } from 'three';
import { createCampusShops } from '../src/features/office/render/terraceCampusShops.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

test('큰길 맞은편 상가는 정문을 비우며 +X 방향으로 바라봤을 때 간판이 좌우로 뒤집히지 않는다', t => {
  const unit = new BoxGeometry(), shops = createCampusShops(unit, 6, 10, -3);
  t.after(() => { shops.dispose(); unit.dispose(); });
  const bounds = new Box3().setFromObject(shops.group);
  assert.ok(bounds.min.distanceTo(new Vector3(35, -2.988, 0)) < .0001);
  assert.ok(bounds.max.distanceTo(new Vector3(41.4, 2.412, 20.4)) < .0001);
  const front = (z: number, y: number) => new Raycaster(
    new Vector3(10, -2.988 + y, z), new Vector3(1, 0, 0)
  ).intersectObject(shops.group)[0];
  for (const z of [1.8, 4.1, 10, 14, 16.6, 19.5]) {
    const hit = front(z, 2.1);
    assert.equal(hit.face!.normal.x, -1);
    assert.ok(Math.abs(hit.uv!.x - z / 20.4) < .0001);
    assert.ok(Math.abs(hit.uv!.y - 42 / 101) < .0001);
    assert.equal(front(z, 5.45), undefined);
  }
});

test('도트 간판은 저녁에 불을 밝히고 새벽에 꺼지며 교체 때 공유 상자를 보존한다', () => {
  const unit = new BoxGeometry(), shops = createCampusShops(unit, 0, 0, 0);
  assert.equal(shops.group.children.length, 1);
  const mesh = shops.group.children[0];
  assert.ok(mesh instanceof Mesh && mesh.material instanceof MeshBasicMaterial);
  assert.equal(mesh.geometry.groups.length, 0);
  const map = mesh.material.map;
  assert.ok(map instanceof DataTexture && map.image.data instanceof Uint8Array);
  assert.equal(map.magFilter, NearestFilter);
  const bytes = map.image.data;
  const brightness = () => bytes[(map.image.width * 28 + 370) * 4 + 2];
  shops.paint(districtLight(720, 'sun', 5));
  const day = bytes.slice();
  shops.paint(districtLight(1320, 'sun', 5));
  const evening = brightness();
  shops.paint(districtLight(140, 'sun', 5));
  assert.ok(brightness() < evening - 60);
  shops.paint(districtLight(720, 'sun', 5));
  assert.deepEqual(bytes, day);
  const disposed: string[] = [];
  mesh.geometry.addEventListener('dispose', () => disposed.push('geometry'));
  mesh.material.addEventListener('dispose', () => disposed.push('material'));
  map.addEventListener('dispose', () => disposed.push('map'));
  unit.addEventListener('dispose', () => disposed.push('shared'));
  shops.dispose();
  assert.deepEqual(disposed.sort(), ['geometry', 'map', 'material']);
  unit.dispose();
});
