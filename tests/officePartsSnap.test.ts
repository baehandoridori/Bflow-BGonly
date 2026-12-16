import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partSample, validOfficeParts } from '../src/features/office/domain/officeParts.ts';
import {
  DEFAULT_PART_SNAP as magnet, PART_STEPS, dragSpeed, previewPartDrag, snapOn,
} from '../src/features/office/domain/officePartsSnap.ts';

const grid = { ...magnet, align: false };
const free = { ...magnet, enabled: false };

test('가구 드래그는 누적 변위를 격자에 맞추고 Ctrl로 일시 전환, Shift로 미세 조절한다', () => {
  const model = partSample(200, 200, 'single');
  const original = structuredClone(model);
  const values = { x: 63.8, y: 61.2, z: 18.1 };
  const results = PART_STEPS.map(step => {
    const { part, match } = previewPartDrag(model, 0, values, { ...grid, step }, {});
    assert.equal(match, '격자');
    return [part.x, part.y, part.z];
  });
  assert.deepEqual(results, [[65, 60, 20], [60, 60, 20], [75, 50, 25]]);
  assert.equal(snapOn(free, {}), false);
  assert.equal(snapOn(free, { ctrlKey: true }), true);
  assert.equal(snapOn(grid, { metaKey: true }), false);
  assert.equal(dragSpeed({}), 1);
  assert.equal(dragSpeed({ shiftKey: true }), 0.2);
  const bypass = previewPartDrag(model, 0, values, grid, { ctrlKey: true });
  assert.equal(bypass.part.x, 64);
  assert.equal(bypass.match, null);
  assert.deepEqual(bypass, previewPartDrag(model, 0, values, free, {}));
  const fine = previewPartDrag(model, 0, values, magnet, { shiftKey: true });
  assert.equal(fine.match, '미세');
  assert.deepEqual(fine.part, bypass.part);
  assert.deepEqual(model, original);
});

test('부품의 바닥·끝·중심이 가까우면 격자보다 우선하며 본래 자신의 위치에는 붙지 않는다', () => {
  const desk = partSample(200, 200, 'desk');
  const base = previewPartDrag(desk, 3, { y: 76.3 }, magnet, {});
  assert.equal(base.match, '면');
  assert.equal(base.part.y, 77);
  assert.equal(previewPartDrag(desk, 3, { y: 76.3 }, grid, {}).part.y, 75);
  const neck = previewPartDrag(desk, 4, { h: 13.3 }, magnet, { pin: true });
  assert.equal(neck.match, '면');
  assert.equal(neck.part.y + neck.part.h, desk.parts[5].y);
  const model = partSample(200, 200, 'single');
  const middle = previewPartDrag(model, 0, { x: 67.2 }, magnet, {});
  assert.equal(middle.match, '중심');
  assert.equal(middle.part.x, 68);
  model.parts[0].x = 43;
  assert.equal(previewPartDrag(model, 0, { x: 43.8 }, magnet, {}).part.x, 45);
  assert.equal(previewPartDrag(model, 0, { x: 43.1, z: 49 }, grid, {}).part.x, 43);
  assert.equal(previewPartDrag(model, 0, { x: 135.6 }, magnet, {}).part.x, 136);
  assert.equal(previewPartDrag(model, 0, { x: 142 }, grid, {}).part.x, 136);
});

test('원기둥 지름을 조절하면 앞뒤와 좌우가 함께 바뀌며 손잡이의 고정점이 유지된다', () => {
  const model = partSample(200, 200, 'single');
  model.parts[0] = { ...model.parts[0], shape: 'cylinder', w: 20, d: 20, x: 150, z: 70 };
  for (const key of ['d', 'w']) {
    const { part } = previewPartDrag(model, 0, { [key]: 55 }, grid, { pin: true });
    assert.deepEqual([part.x, part.z, part.w, part.d], [150, 70, 30, 30]);
    const moved = previewPartDrag(model, 0, { [key]: 55 }, grid, {}).part;
    assert.deepEqual([moved.x, moved.z, moved.w, moved.d], [145, 45, 55, 55]);
  }
});

test('비율 유지 드래그는 가장 먼저 닿은 벽에서 멈추며 한 축 드래그는 다른 크기를 유지한다', () => {
  const model = partSample(200, 200, 'single');
  const sizes = (w: number, uniform: boolean) => {
    const p = previewPartDrag(model, 0, { w }, grid, { pin: true, uniform }).part;
    return [p.w, p.h, p.d];
  };
  assert.deepEqual(sizes(79, true), [80, 40, 60]);
  assert.deepEqual(sizes(79, false), [80, 32, 48]);
  assert.deepEqual(sizes(190, true), [99, 49, 74]);
  assert.deepEqual(sizes(-90, true), [1, 1, 1]);
});

test('모든 견본과 각 축에서 범위 밖까지 끌어도 저장할 수 있는 부품만 생성한다', () => {
  for (const width of [100, 200]) for (const height of [100, 200]) {
    for (const sample of ['desk', 'table', 'chair', 'single'] as const) {
      const model = partSample(width, height, sample);
      for (const index of model.parts.keys()) for (const key of ['x', 'y', 'z', 'w', 'h', 'd']) {
        for (const n of [-1, 1.2, 32.8, 235]) {
          const { part } = previewPartDrag(model, index, { [key]: n }, magnet, { pin: true });
          assert.ok(validOfficeParts({ ...model, parts: [part] }));
        }
      }
    }
  }
});
