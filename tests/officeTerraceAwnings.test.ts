import assert from 'node:assert/strict';
import test from 'node:test';
import { DataTexture, MeshBasicMaterial, NearestFilter, Raycaster, Vector3 } from 'three';
import { storefrontAwnings } from '../src/features/office/render/terraceAwnings.ts';
import { canopies, streetSheets } from '../src/features/office/render/terraceSeogyo.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

test('다섯 차양의 가로 경계와 고정 높이는 간판 아래에 맞고 출입구는 열린다', t => {
  const a = storefrontAwnings();
  t.after(() => a.dispose());
  const [width, height] = streetSheets.calliope;
  const { position, normal } = a.mesh.geometry.attributes;
  const ray = new Raycaster();
  const hit = (x: number, y: number, z: number, dy: number, dz: number) => {
    ray.set(new Vector3(x, y, z), new Vector3(0, dy, dz));
    return ray.intersectObject(a.mesh)[0];
  };
  assert.equal(canopies.length, 5);
  const edges = new Set<string>();
  for (let i = 0; i < position.count; i++) {
    const z = position.getZ(i), y = position.getY(i);
    assert.ok(z <= 0 && y > .63 && y < 26 * 7.2 / height);
    if (z === 0) edges.add([position.getX(i), y].map(v => v.toFixed(4)).join('/'));
    assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal, i).length() - 1) < .001);
  }
  for (const [x, span, lift, reach] of canopies) {
    const y = lift * 7.2 / height;
    for (const edge of [x, x + span]) {
      assert.ok(edges.has([9 - edge * 18 / width, y].map(v => v.toFixed(4)).join('/')));
    }
    const mid = 9 - (x + span * .44) * 18 / width;
    const near = hit(mid, 2, -.08 * reach, -1, 0);
    const front = hit(mid, 2, -.89 * reach, -1, 0);
    assert.ok(near.point.y > front.point.y + .065);
    assert.ok(front.face!.normal.y > .8 && front.face!.normal.z < -.1);
    const below = hit(mid, 0, -.89 * reach, 1, 0);
    assert.ok(below.face!.normal.y < -.8 && below.point.y < front.point.y);
    const edge = hit(mid, 2, -reach + .004, -1, 0);
    const skirt = hit(mid, edge.point.y - .032, -1, 0, 1);
    assert.ok(skirt.face!.normal.z < -.8 && Math.abs(skirt.point.z + reach) < .015);
    assert.equal(hit(mid, 2, -reach - .003, -1, 0), undefined);
    assert.equal(hit(mid, .63, -1, 0, 1), undefined);
  }
  for (const x of [10, 72, 144, 337.5]) assert.equal(hit(9 - x * 18 / width, 2, -.1, -1, 0), undefined);
});

test('천의 색과 낡은 줄무늬는 조명과 날씨에 반응하고 다시 맑아지면 같은 무늬로 돌아온다', t => {
  const a = storefrontAwnings();
  t.after(() => a.dispose());
  const map = a.mesh.material.map;
  assert.ok(map instanceof DataTexture && map.image.data instanceof Uint8Array);
  assert.equal(map.magFilter, NearestFilter);
  const data = map.image.data, width = map.image.width;
  const pixel = (x: number, y: number) => data.slice((width * y + x) * 4, (width * y + x) * 4 + 3);
  a.paint(districtLight(750, 'sun', 5));
  const day = data.slice(), colors = new Set<number>();
  const [left, span] = canopies[3];
  for (let x = left; x < left + span; x++) colors.add(pixel(x, 5)[0]);
  assert.ok(colors.size >= 4);
  const yellow = pixel(47, 5), brown = pixel(84, 5), navy = pixel(171, 5), pink = pixel(241, 5), orange = pixel(341, 5);
  assert.ok(yellow[1] > yellow[2] && yellow[1] > brown[1]);
  assert.ok(brown[0] > brown[2] && navy[0] < navy[2]);
  assert.ok(pink[0] > pink[2] && pink[2] > pink[1] && orange[0] > orange[2] * 2);
  a.paint(districtLight(750, 'rain', 5));
  assert.ok(pixel(241, 5)[0] < pink[0]);
  a.paint(districtLight(750, 'snow', 0));
  assert.ok(pixel(171, 0)[0] > 150);
  a.paint(districtLight(1320, 'sun', 5));
  assert.ok(pixel(241, 5)[0] < pink[0]);
  a.paint(districtLight(750, 'sun', 5));
  assert.equal(map.image.data, data);
  assert.deepEqual(data, day);
});

test('가게 5곳을 단일 그리기로 처리하고 교체 시 기하·텍스처·재질을 함께 해제한다', () => {
  const a = storefrontAwnings(), { geometry, material, children } = a.mesh;
  assert.ok(material instanceof MeshBasicMaterial && !material.transparent);
  assert.equal(children.length, 0);
  assert.equal(geometry.groups.length, 0);
  assert.ok(geometry.index && geometry.index.count <= 3 * 650);
  const released: string[] = [];
  geometry.addEventListener('dispose', () => released.push('geometry'));
  material.addEventListener('dispose', () => released.push('material'));
  material.map!.addEventListener('dispose', () => released.push('texture'));
  a.dispose();
  assert.deepEqual(released.sort(), ['geometry', 'material', 'texture']);
});
