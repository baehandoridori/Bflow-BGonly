import test from 'node:test';
import assert from 'node:assert/strict';
import { CircleGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Raycaster, Vector3 } from 'three';
import { MAX_PARTS, partProjections, partSample } from '../src/features/office/domain/officeParts.ts';
import { officeScreenPixels } from '../src/features/office/domain/officeFurnitureArt.ts';
import { partsGeometry } from '../src/features/office/render/officePartsMesh.ts';
import { buildOfficeProp, OfficeFurnitureKit } from '../src/features/office/render/officeFurnitureMesh.ts';
import { blockMaterial } from '../src/features/office/render/officeBlockMesh.ts';
import { createOfficeFineView } from '../src/features/office/render/officeDeskFine.ts';

function colorAt(mesh: Mesh, origin: Vector3, direction: Vector3) {
  const hit = new Raycaster(origin, direction).intersectObject(mesh, false)[0];
  assert.ok(hit?.face);
  const color = new Vector3().fromBufferAttribute(mesh.geometry.getAttribute('color'), hit.face.a);
  return color.multiplyScalar(255).round().toArray();
}

test('기본 책상의 크기와 모니터 화면을 재현하고 키보드 윗면에만 키를 표시한다', () => {
  const desk = partSample(200, 200, 'desk');
  const mesh = new Mesh(partsGeometry(desk), blockMaterial());
  mesh.geometry.computeBoundingBox();
  const bounds = mesh.geometry.boundingBox!;
  assert.deepEqual(bounds.min.clone().multiplyScalar(100).round().toArray(), [-96, 0, -47]);
  assert.deepEqual(bounds.max.clone().multiplyScalar(100).round().toArray(), [96, 147, 47]);
  const screen = officeScreenPixels();
  for (let y = 0; y < screen.h; y++) for (let x = 0; x < screen.w; x++) {
    const point = new Vector3((x + 0.5) / screen.w * 0.86 - 0.43, 1.47 - (y + 0.5) / screen.h * 0.52, 2);
    const start = (y * screen.w + x) * 4;
    assert.deepEqual(colorAt(mesh, point, new Vector3(0, 0, -1)), Array.from(screen.data.slice(start, start + 3)));
  }
  const keys = new Mesh(partsGeometry(desk, desk.parts.findIndex(p => p.finish === 'keys')), blockMaterial());
  const accent = new Vector3(26 / 29 * 0.5 - 0.25, 2, 0.06 + 0.16 * 0.55);
  assert.deepEqual(colorAt(keys, accent, new Vector3(0, -1, 0)), [143, 131, 240]);
  assert.notDeepEqual(colorAt(keys, accent.setY(0), new Vector3(0, 1, 0)), [143, 131, 240]);
});

test('타원 상판과 원기둥이 실제 곡면 윤곽대로 선택되고 편집판과 무대 위치가 같다', () => {
  const table = partSample(200, 100, 'table');
  const all = new Mesh(partsGeometry(table), blockMaterial());
  const top = new Mesh(partsGeometry(table, 0), blockMaterial());
  const column = new Mesh(partsGeometry(table, table.parts.findIndex(p => p.shape === 'cylinder')), blockMaterial());
  const pick = (mesh: Mesh, x: number, z: number) =>
    new Raycaster(new Vector3(x, 3, z), new Vector3(0, -1, 0)).intersectObject(mesh, false)[0];
  assert.equal(pick(top, 0.9, 0.39), undefined);
  assert.ok(pick(top, 0.9, 0));
  assert.ok(pick(top, 0, 0.39));
  assert.deepEqual(pick(top, 0.17, 0.12).point, pick(all, 0.17, 0.12).point);
  assert.ok(pick(column, 0.04, 0.02));
  assert.equal(pick(column, 0.05, 0.05), undefined);
});

test('최대 개수의 화면·키보드도 같은 재질과 16비트 색인을 사용한다', () => {
  const desk = partSample(200, 200, 'desk');
  for (const finish of ['screen', 'keys']) {
    const panel = desk.parts.find(p => p.finish === finish)!;
    const geometry = partsGeometry({ ...desk, parts: Array(MAX_PARTS).fill(panel) });
    assert.equal(geometry.groups.length, 0);
    assert.ok(geometry.index!.array instanceof Uint16Array);
    assert.ok(geometry.getAttribute('position').count <= 65535);
  }
});

test('손님 가구의 배치·미리보기는 방향만 돌리고 형상을 공유한다. 수정과 평면 그림 복원은 둘 다 반영한다', () => {
  const spriteGeometry = new PlaneGeometry(1, 1), released = new Set<unknown>();
  const kit = new OfficeFurnitureKit({
    own: item => item, release: item => { released.add(item); item.dispose(); }, spriteGeometry,
    shadowGeometry: new CircleGeometry(1, 8), shadowMaterial: new MeshBasicMaterial(), fine: createOfficeFineView(),
  });
  const id = 'alice/art-s22-1';
  const projection = partProjections(partSample(200, 200, 'desk'));
  assert.ok(kit.setArt(id, projection.pixels, projection));
  assert.ok(kit.hasModel(id));
  const root = new Group();
  const placed = ([0, 1, 2, 3] as const).map(rot => {
    const group = buildOfficeProp(kit, { kind: id, x: 0, z: 0, rot }, root)!;
    const mesh = group.children[1] as Mesh;
    root.updateMatrixWorld();
    const aim = new Vector3(0, 0, 1).applyAxisAngle(new Vector3(0, 1, 0), rot * Math.PI / 2);
    const origin = group.position.clone().addScaledVector(aim, 2).setY(1.15);
    assert.deepEqual(colorAt(mesh, origin, aim.negate()), [134, 207, 230]);
    return mesh;
  });
  const { geometry, material } = placed[0];
  assert.notEqual(geometry, spriteGeometry);
  for (const turn of [0, 1, 2, 3]) {
    kit.setTurn(turn);
    kit.relayArt(root);
    placed.forEach((mesh, i) => {
      assert.equal(mesh.geometry, geometry);
      assert.equal(mesh.rotation.y, i * Math.PI / 2);
    });
  }
  const next = partProjections(partSample(200, 200, 'chair'));
  kit.setArt(id, next.pixels, next);
  kit.relayArt(root, id);
  assert.ok(released.has(geometry));
  assert.ok(placed.every(m => m.geometry === placed[0].geometry && m.geometry !== geometry && m.material === material));
  kit.setArt(id, next.pixels);
  kit.relayArt(root, id);
  assert.ok(!kit.hasModel(id));
  assert.ok(released.has(material));
  assert.ok(placed.every(m => m.geometry === spriteGeometry && m.rotation.y === 0));
  kit.dropArt(id);
});
