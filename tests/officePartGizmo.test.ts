import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MathUtils, Quaternion, Vector2, Vector3 } from 'three';
import { type OfficeParts } from '../src/features/office/domain/officeParts.ts';
import { DEFAULT_PART_SNAP as snap, previewPartDrag } from '../src/features/office/domain/officePartsSnap.ts';
import { axisDelta, axes, partCenter, PartGizmo, ringDelta, rotationSnap, turnPart } from '../src/features/office/render/officePartGizmo.ts';
import { partRotation } from '../src/features/office/render/officePartsMesh.ts';

const model: OfficeParts = { width: 100, height: 100, parts: [
  { shape: 'box', x: 25, y: 40, z: 35, w: 50, h: 20, d: 30, color: '#3a3756' },
] };
const part = model.parts[0];
const origin = new Vector2(237, 155);
const eye = new Vector3(1, 1, 1).normalize();
const basis = {
  x: new Vector2(Math.SQRT1_2, 1 / Math.sqrt(6)),
  y: new Vector2(0, -2 / Math.sqrt(6)),
  z: new Vector2(-Math.SQRT1_2, 1 / Math.sqrt(6)),
};

test('통합 기즈모의 세 축에 표시한 버튼과 고리, 중앙 손잡이를 각기 잡을 수 있다', () => {
  const gizmo = new PartGizmo(origin, basis, basis, eye, 1, 60, 'all', null);
  assert.deepEqual(gizmo.hit(origin), {kind: 'uniform'});
  assert.equal(gizmo.hit(new Vector2()), undefined);
  assert.equal(gizmo.arms.length, 3);
  assert.equal(gizmo.rings.length, 3);
  for (const { end, knob, key } of gizmo.arms) {
    assert.deepEqual(gizmo.hit(end), {kind: 'move', axis: key});
    assert.deepEqual(gizmo.hit(knob), {kind: 'resize', axis: key});
    const ring = gizmo.rings.find(r => r.key === key)!;
    assert.ok(ring.front.some(p => gizmo.hit(p)?.kind === 'rotate' && gizmo.hit(p)?.axis === key));
  }
});

test('면을 편집할 때 기즈모가 클릭을 가로채지 않고, 축을 잠그면 나머지 손잡이를 숨긴다', () => {
  for (const tool of ['face','extrude'] as const) {
    const clean = new PartGizmo(origin, basis, basis, eye, 1, 45, tool, null);
    assert.equal(clean.hit(origin), undefined);
    assert.deepEqual(clean.arms, []);
    assert.deepEqual(clean.rings, []);
  }
  const y = new PartGizmo(origin, basis, basis, eye, 1, 60, 'rotate', 'y');
  assert.deepEqual(y.rings.map(r => r.key), ['y']);
  assert.equal(y.arms.length, 0);
  const local = { x: basis.y, y: basis.x.clone().negate(), z: basis.z };
  const x = new PartGizmo(origin, basis, local, eye, 1, 60, 'all', 'x');
  assert.deepEqual(x.arms.map(a => a.key), ['x']);
  assert.ok(x.arms[0].knob.y < origin.y);
  assert.equal(x.arms[0].knob.x, origin.x);
  assert.ok(x.arms[0].end.x > origin.x);
});

test('스냅 15°, 임시 전환, 미세 회전과 임계점 통과', () => {
  assert.equal(rotationSnap(38, snap, {}), 45);
  assert.equal(rotationSnap(38, snap, {ctrlKey:true}), 38);
  assert.equal(rotationSnap(38, {...snap, enabled:false}, {metaKey:true}), 45);
  assert.equal(rotationSnap(-38.2, snap, {shiftKey:true}), -38);
  for (const ry of [90, 105, 165, -105, -165]) {
    const turned = turnPart(model, part, 'y', ry, snap, {}).part;
    assert.equal(turned.ry, ry);
    assert.equal(turned.rx, undefined);
    assert.equal(turned.rz, undefined);
    assert.deepEqual(partCenter(model, turned), new Vector3(0, .5, 0));
    assert.deepEqual(turnPart(model, turned, 'y', -ry, snap, {}).part, part);
  }
});

test('기울어진 부품을 세계 좌표에서 돌려도 중심과 회전 순서를 유지한다', () => {
  const base = {...part, rx: 21, ry: -37, rz: 123};
  for (const key of axes) {
    const dir = new Vector3();
    dir[key] = 1;
    const intended = new Quaternion().setFromAxisAngle(dir, Math.PI / 4).multiply(partRotation(base));
    const turned = turnPart(model, base, key, 46, snap, {}).part;
    assert.ok(MathUtils.radToDeg(partRotation(turned).angleTo(intended)) < 1.1);
    assert.deepEqual(partCenter(model, turned), partCenter(model, base));
  }
});

test('가운데 손잡이는 비율과 부품 중심을 유지하고 회전된 면에 잘못 붙지 않는다', () => {
  const scaled = previewPartDrag(model, 0, { w: 61 }, snap, { uniform: true }).part;
  assert.deepEqual([scaled.w, scaled.h, scaled.d], [60, 24, 36]);
  assert.deepEqual(partCenter(model, scaled), partCenter(model, part));
  const other = { ...part, w: 8, x: 64 };
  const moved = (ry: number, otherY: number) =>
    previewPartDrag({ ...model, parts: [{ ...part, ry }, { ...other, ry: otherY }] }, 0, { x: 14 }, snap, {});
  assert.equal(moved(0, 0).part.x, 14);
  assert.equal(moved(0, 35).part.x, 15);
  assert.equal(moved(45, 0).part.x, 15);
});

test('시점에 따라 눌린 고리를 돌릴 때 ±180°를 지나도 짧은 쪽으로 움직인다', () => {
  function on(degrees: number) {
    const a = MathUtils.degToRad(degrees);
    return origin.clone().addScaledVector(basis.z, 55 * Math.cos(a)).addScaledVector(basis.x, 55 * Math.sin(a));
  }
  for (const [from,to,delta] of [[179,-179,2], [-170,170,-20], [20,110,90]]) {
    assert.ok(Math.abs(ringDelta(on(from),on(to),origin,'y',basis,1) - delta) < 1e-6);
  }
  assert.equal(ringDelta(origin,on(45),origin,'y',basis,1),0);
  assert.equal(axisDelta(new Vector2(12,4),new Vector2(0,0),2),6);
  assert.equal(axisDelta(new Vector2(2,-12),new Vector2(0,-2),2),6);
});
