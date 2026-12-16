import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { MAX_PARTS, validOfficeParts, type FurniturePart, type OfficeParts } from '../src/features/office/domain/officeParts.ts';
import { DEFAULT_PART_SNAP, sizeKey, type PartAxis } from '../src/features/office/domain/officePartsSnap.ts';
import { extrudeFace, previewFaceDrag } from '../src/features/office/render/officePartFace.ts';
import { partRotation } from '../src/features/office/render/officePartsMesh.ts';

const free = { ...DEFAULT_PART_SNAP, enabled: false };
const grid = { ...DEFAULT_PART_SNAP, align: false };
const axisList = ['x', 'y', 'z'] as const;

function model(overrides: Partial<FurniturePart> = {}): OfficeParts {
  return {
    width: 100, height: 100,
    parts: [{ shape: 'box', color: '#ffffff', x: 40, y: 40, z: 40, w: 20, h: 20, d: 20, ...overrides }],
  };
}

function face(p: FurniturePart, axis: PartAxis, sign: number) {
  const offset = new Vector3();
  offset[axis] = sign * p[sizeKey[axis]] / 2;
  return offset.applyQuaternion(partRotation(p)).add(new Vector3(p.x + p.w / 2, p.y + p.h / 2, p.z + p.d / 2));
}

test('상자 여섯 면에서 같은 색과 단면의 독립 부품을 뽑고 이름과 화면은 원본에만 남긴다', () => {
  const m = model({ w: 18, d: 24, label: '모니터 화면', finish: 'screen' });
  const before = structuredClone(m);
  for (const axis of axisList) for (const sign of [1, -1] as const) {
    const { part, match } = extrudeFace(m, 0, axis, sign, 12.8, grid, {})!;
    assert.equal(part[sizeKey[axis]], 15);
    assert.equal(match, '격자');
    assert.equal(part.color, m.parts[0].color);
    assert.equal('label' in part || 'finish' in part, false);
    assert.deepEqual(face(part, axis, -sign), face(m.parts[0], axis, sign));
    for (const a of axisList) if (a !== axis) assert.equal(part[sizeKey[a]], m.parts[0][sizeKey[a]]);
    assert.ok(validOfficeParts({ ...m, parts: [...m.parts, part] }));
  }
  assert.deepEqual(m, before);
});

test('원·타원기둥은 위아래만 뽑고, 안으로 끌거나 작업판에 여유가 없으면 만들지 않는다', () => {
  for (const shape of ['oval', 'cylinder'] as const) {
    const m = model({ shape, y: 0, w: shape === 'oval' ? 26 : 20 });
    for (const axis of ['x', 'z'] as const) assert.equal(extrudeFace(m, 0, axis, 1, 5, free, {}), null);
    assert.equal(extrudeFace(m, 0, 'y', -1, 9, free, {}), null);
    const { part } = extrudeFace(m, 0, 'y', 1, 500, free, {})!;
    assert.deepEqual(part, { ...m.parts[0], y: 20, h: 80 });
  }
  const m = model();
  for (const n of [-8, 0, NaN, Infinity]) assert.equal(extrudeFace(m, 0, 'x', 1, n, free, {}), null);
  m.parts = Array(MAX_PARTS).fill(m.parts[0]);
  assert.equal(extrudeFace(m, 0, 'x', 1, 18, free, {}), null);
});

test('뽑은 부품에 이웃 면 스냅과 미세 조절을 적용하고 기울어진 면에서도 단면을 맞춘다', () => {
  const m = model();
  m.parts.push({ ...m.parts[0], x: 8 });
  const aligned = extrudeFace(m, 0, 'x', -1, 11.3, DEFAULT_PART_SNAP, {})!;
  assert.equal(aligned.match, '면');
  assert.equal(aligned.part.x, 28);
  assert.equal(extrudeFace(m, 0, 'x', -1, 11.3, grid, { shiftKey: true })!.part.w, 11);
  const tilted = model({ rz: 90, label: '키보드', finish: 'keys' });
  const { part } = extrudeFace(tilted, 0, 'x', 1, 90, grid, {})!;
  assert.equal(part.w, 40);
  assert.equal(part.rz, 90);
  assert.equal('label' in part || 'finish' in part, false);
  assert.equal(face(part, 'x', 1).y, 100);
  assert.equal(extrudeFace({ ...tilted, parts: [part] }, 0, 'x', 1, 8, grid, {}), null);
  const round = model({ shape: 'cylinder', rx: 22, ry: 38, rz: -41 });
  const top = extrudeFace(round, 0, 'y', -1, 13, grid, { ctrlKey: true })!.part;
  assert.equal(top.h, 13);
  assert.equal(top.rx, 22);
  const diff = face(top, 'y', 1).sub(face(round.parts[0], 'y', -1));
  for (const a of axisList) assert.ok(Math.abs(diff[a]) <= .500001);
});

test('여섯 면을 각각 당기거나 밀어도 반대쪽은 그대로 두고 작업판과 최소 크기에서 멈춘다', () => {
  const m = model(), before = structuredClone(m);
  for (const axis of axisList) for (const sign of [1, -1] as const) {
    for (const [delta, size] of [[12, 32], [-4, 16], [120, 60], [-120, 1]]) {
      const { part } = previewFaceDrag(m, 0, axis, sign, delta, free, {});
      assert.equal(part[sizeKey[axis]], size);
      assert.deepEqual(face(part, axis, -sign), face(before.parts[0], axis, -sign));
      assert.ok(validOfficeParts({ ...m, parts: [part] }));
    }
  }
  assert.deepEqual(m, before);
});

test('양쪽 면 스냅과 격자, Ctrl·Command 반전, 이미 감속한 Shift 이동을 구분한다', () => {
  const m = model();
  m.parts.push({ ...m.parts[0], x: 8 }, { ...m.parts[0], x: 72 });
  for (const sign of [-1, 1] as const) {
    const { part, match } = previewFaceDrag(m, 0, 'x', sign, 11.3, DEFAULT_PART_SNAP, {});
    assert.equal(match, '면');
    assert.equal(face(part, 'x', sign).x, sign === 1 ? 72 : 28);
    assert.equal(previewFaceDrag(m, 0, 'x', sign, 11.3, grid, {}).part.w, 30);
    assert.equal(previewFaceDrag(m, 0, 'x', sign, 11.3, free, { ctrlKey: true }).part.w, 32);
    assert.equal(previewFaceDrag(m, 0, 'x', sign, 11.3, DEFAULT_PART_SNAP, { metaKey: true }).part.w, 31);
    const fine = previewFaceDrag(m, 0, 'x', sign, 11.3, DEFAULT_PART_SNAP, { shiftKey: true });
    assert.equal(fine.match, '미세');
    assert.equal(fine.part.w, 31);
  }
});

test('원기둥은 반대쪽을 잡은 채 양쪽 지름을 함께 바꾸고 직교 축은 벽에 닿기 전까지 가운데를 유지한다', () => {
  const m = model({ shape: 'cylinder' });
  for (const axis of ['x', 'z'] as const) for (const sign of [1, -1] as const) {
    const { part } = previewFaceDrag(m, 0, axis, sign, 14, free, {});
    assert.equal(part.w, 34);
    assert.equal(part.d, 34);
    assert.deepEqual(face(part, axis, -sign), face(m.parts[0], axis, -sign));
  }
  const side = model({ shape: 'cylinder', z: 80 });
  const grown = previewFaceDrag(side, 0, 'x', -1, 28, free, {}).part;
  assert.deepEqual([grown.x, grown.z, grown.w, grown.d], [12, 52, 48, 48]);
  side.width = 200;
  const largest = previewFaceDrag(side, 0, 'x', 1, 500, grid, {}).part;
  assert.deepEqual([largest.x, largest.z, largest.w, largest.d], [40, 0, 100, 100]);
});

test('90도 돌린 가로 면은 위아래로 움직이며 실제 표면이 작업판에 닿으면 정지한다', () => {
  const m = model({ rz: 90, h: 12, y: 74 });
  const { part } = previewFaceDrag(m, 0, 'x', 1, 120, free, {});
  assert.ok(face(part, 'x', -1).distanceTo(face(m.parts[0], 'x', -1)) < 1e-8);
  assert.equal(face(part, 'x', 1).y, 100);
  assert.deepEqual([part.w, part.x, part.y], [30, 35, 79]);
});

test('기울인 면과 원기둥도 정수 저장 오차 안에서 반대쪽 중심을 고정하며 격자를 적용한다', () => {
  for (const shape of ['box', 'oval', 'cylinder'] as const) {
    const m = model({ shape, rx: 21, ry: -55, rz: 9 });
    for (const axis of axisList) for (const sign of [1, -1] as const) for (const d of [0, 13, -6, 900, -900]) {
      const { part } = previewFaceDrag(m, 0, axis, sign, d, grid, {});
      assert.ok(validOfficeParts({ ...m, parts: [part] }));
      if (d === 13) assert.equal(part[sizeKey[axis]], 35);
      if (d === -6) assert.equal(part[sizeKey[axis]], 15);
      const difference = face(part, axis, -sign).sub(face(m.parts[0], axis, -sign));
      for (const a of axisList) assert.ok(Math.abs(difference[a]) < 0.500001);
    }
  }
});
