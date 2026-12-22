import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, BoxGeometry, DataTexture, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { terraceUtilities } from '../src/features/office/render/terraceUtilities.ts';
import { districtLight } from '../src/features/office/render/terraceSky.js';

const cx = 5.25, front = 19.5, ground = -3.28;
const close = (a: number, b: number) => Math.abs(a - b) < .001;

test('서교동에서만 모퉁이에 가로등이 서고 정면 간판과 본선 차도는 배선이 가리지 않는다', t => {
  const unit = new BoxGeometry();
  const base = terraceUtilities(unit, cx, front, ground);
  const study = terraceUtilities(unit, cx, front, ground, true);
  t.after(() => {
    for (const u of [base, study]) { u.dispose(); u.bulbs.material.dispose(); }
    unit.dispose();
  });
  assert.equal(base.spots.length, 5);
  assert.equal(base.hardware.children.length, 0);
  assert.equal(study.bulbs.count, 1);
  assert.equal(study.spots.length, 1);
  const light = study.spots[0], m = new Matrix4();
  study.bulbs.getMatrixAt(0, m);
  assert.ok(close(light.x, m.elements[12]) && close(light.z, m.elements[14]));
  assert.ok(close(light.y + .13, m.elements[13]));
  assert.ok(light.x < cx - 7.35 && light.x > cx - 8.5);
  const wire = study.lines.geometry.getAttribute('position');
  let across = false, alongside = false, sag = false;
  for (let i = 0; i < wire.count; i++) {
    const dx = wire.getX(i) - cx, dz = wire.getZ(i) - front, height = wire.getY(i) - ground;
    assert.ok(dx < -7.35 && dx > -13.6 && dz > -2.25 && height > 1.6);
    if (dz > 6 && dx < -12 && height < 4.1) across = true;
    if (dz > 7 && dx > -9) alongside = true;
    if (dx < -10 && dx > -11 && height < 3.4) sag = true;
  }
  assert.ok(across && alongside && sag);
  // 전주와 애자 수가 늘어도 설비·전구·전선·양면 표지판 네 번으로 그린다.
  let draws = 0;
  for (const item of [study.hardware, study.lines, study.bulbs]) item.traverse(o => {
    if (o instanceof Mesh || o === study.lines) draws++;
  });
  assert.equal(draws, 4);
  assert.ok(study.hardware.count * 12 <= 1920 && wire.count <= 800);
  let boards = false, crates = false;
  for (let i = 0; i < study.hardware.count; i++) {
    study.hardware.getMatrixAt(i, m);
    const dx = m.elements[12] - cx, dz = m.elements[14] - front, height = m.elements[13] - ground;
    if (height < 1) assert.ok(dz > -2.25);
    if (dx > -7 && dx < 10 && dz < 0 && m.elements[6] !== 0) boards = true;
    if (dx < -13.6 && dz > 0 && dz < .44) crates = true;
  }
  assert.ok(boards && crates);
});

test('삼거리 전선 끝은 실물 부품에 닿으며 상가·돌출 간판·맞은편 외벽과 교차하지 않는다', t => {
  const unit = new BoxGeometry();
  const u = terraceUtilities(unit, cx, front, ground, true);
  t.after(() => { u.dispose(); u.bulbs.material.dispose(); unit.dispose(); });
  const local = new Vector3(cx, ground, front);
  const obstacles = [
    [-7.35, 0, 0, 10.65, 10, 6.7],           // 칼리오페
    [-7.63, 1.63, -.505, -6.71, 6.98, -.335], // 돌출 간판
    [-21.8, 0, .44, -13.6, 6.56, 8.74],      // 23길 맞은편의 상가
  ].map(([x, y, z, x1, y1, z1]) => new Box3(new Vector3(x, y, z), new Vector3(x1, y1, z1)));
  const hardware = Array.from({ length: u.hardware.count }, (_, i) => {
    const m = new Matrix4();
    u.hardware.getMatrixAt(i, m);
    return m.invert();
  });
  const endpoints = new Map<string, Vector3>();
  const attr = u.lines.geometry.getAttribute('position');
  let phases = 0, communications = 0;
  for (let i = 0; i < attr.count; i += 2) {
    const a = new Vector3().fromBufferAttribute(attr, i), b = new Vector3().fromBufferAttribute(attr, i + 1);
    for (const point of [a, b]) {
      const key = point.toArray().join(',');
      if (!endpoints.delete(key)) endpoints.set(key, point.clone());
    }
    // 선분을 감싸는 상자가 장애물과 떨어져 있으면 양 끝 사이도 안전하다.
    const segment = new Box3().setFromPoints([a.sub(local), b.sub(local)]);
    for (const wall of obstacles) assert.ok(!segment.intersectsBox(wall));
    if (a.z < 10 && b.z >= 10 && a.y > 4.5) phases++;
    if (a.z < 3 && b.z >= 3 && a.y < 4) communications++;
  }
  assert.equal(phases, 3);
  assert.equal(communications, 6);
  assert.ok(endpoints.size >= 12);
  const outline = new Box3(new Vector3(-.501, -.501, -.501), new Vector3(.501, .501, .501));
  for (const end of endpoints.values()) {
    assert.ok(hardware.some(inv => outline.containsPoint(end.clone().applyMatrix4(inv))),
      '공중에서 끊긴 선 ' + end.sub(local).toArray().map(v => v.toFixed(3)).join(','));
  }
});

test('날씨가 바뀌어도 표지판·케이블은 재사용하고 해제 시 공유 상자와 가로등 재질은 보존한다', () => {
  const unit = new BoxGeometry();
  const u = terraceUtilities(unit, cx, front, ground, true);
  const label = u.hardware.children[0];
  assert.ok(label instanceof Mesh && label.material instanceof MeshBasicMaterial);
  const map = label.material.map;
  assert.ok(map instanceof DataTexture && map.generateMipmaps);
  assert.ok(label.position.y > ground + 2.5 && label.position.y < u.spots[0].y);
  const normal = label.geometry.getAttribute('normal');
  const uv = label.geometry.getAttribute('uv');
  assert.equal(normal.getZ(0), -normal.getZ(4));
  assert.notEqual(uv.getY(0), uv.getY(4));
  const wire = u.lines.geometry.getAttribute('position');
  const colors = u.lines.geometry.getAttribute('color');
  assert.equal(colors.count, wire.count);
  let cool = false, warm = false;
  for (let i = 0; i < colors.count; i++) {
    if (wire.getY(i) - ground > 5 && colors.getZ(i) > colors.getX(i)) cool = true;
    if (wire.getY(i) - ground < 4 && colors.getX(i) > colors.getZ(i)) warm = true;
  }
  assert.ok(cool && warm);
  const original = wire.array.slice();
  u.paint(districtLight(750, 'sun', 5));
  const day = label.material.color.clone();
  const wireDay = u.lines.material.color.clone();
  u.paint(districtLight(1320, 'rain', 5));
  assert.notDeepEqual(day, label.material.color);
  assert.notDeepEqual(wireDay, u.lines.material.color);
  assert.equal(colors, u.lines.geometry.getAttribute('color'));
  assert.ok(label.material.color.r > .5 && label.material.color.b > .5);
  assert.equal(label.material.map, map);
  assert.deepEqual(wire.array, original);
  let borrowed = 0, released = 0;
  unit.addEventListener('dispose', () => borrowed++);
  u.bulbs.material.addEventListener('dispose', () => borrowed++);
  label.geometry.addEventListener('dispose', () => released++);
  label.material.addEventListener('dispose', () => released++);
  map.addEventListener('dispose', () => released++);
  u.dispose();
  assert.equal(released, 3);
  assert.equal(label.parent, null);
  assert.equal(borrowed, 0);
  unit.dispose();
  u.bulbs.material.dispose();
});
