import { Vector3 } from 'three';
import { fitPart, MAX_PARTS, type FurniturePart, type OfficeParts } from '../domain/officeParts.ts';
import { previewPartDrag, sizeKey, type PartAxis, type PartPreview, type PartSnap } from '../domain/officePartsSnap.ts';
import { partRotation } from './officePartsMesh.ts';

const axes = ['x', 'y', 'z'] as const;
const rotated = (p: FurniturePart) => !!(p.rx || p.ry || p.rz);
const center = (p: FurniturePart, a: PartAxis) => p[a] + p[sizeKey[a]] / 2;
type DragKeys = { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean };

/** 선택한 면에 맞닿는 새 부품만 반환한다. 부품 자체의 그림과 이름은 복제하지 않는다. */
export function extrudeFace(
  model: OfficeParts, index: number, axis: PartAxis, sign: 1 | -1, distance: number, snap: PartSnap, keys: DragKeys,
): PartPreview | null {
  const base = model.parts[index], key = sizeKey[axis];
  if (!base || !Number.isFinite(distance) || distance <= 0 || model.parts.length >= MAX_PARTS ||
      (base.shape !== 'box' && axis !== 'y')) return null;
  const seed = { ...base, [key]: 1 };
  delete seed.finish;
  delete seed.label;
  if (!rotated(base)) {
    const limit = axis === 'x' ? model.width : axis === 'y' ? model.height : 100;
    seed[axis] += sign > 0 ? base[key] : -1;
    if (seed[axis] < 0 || seed[axis] >= limit) return null;
    return previewFaceDrag({ ...model, parts: [seed, ...model.parts] }, 0, axis, sign, distance - 1, snap, keys);
  }
  const { match, part } = previewPartDrag({ ...model, parts: [seed] }, 0, { [key]: distance },
    { ...snap, align: false }, { ...keys, pin: false, uniform: false });
  const added = rotatedFace(model, { ...seed, [key]: base[key] }, axis, sign, part[key], true);
  return added ? { part: added, match } : null;
}

/**
 * delta는 마우스를 누른 시점부터 바깥 법선 방향으로 움직인 거리다. Shift 감속은 입력에서 적용한다.
 * 부품은 중심을 축으로 회전하므로, 크기가 달라진 만큼 중심도 법선 방향으로 절반 이동시킨다.
 */
export function previewFaceDrag(
  model: OfficeParts, index: number, axis: PartAxis, sign: 1 | -1, delta: number, snap: PartSnap,
  keys: DragKeys,
): PartPreview {
  const base = model.parts[index], key = sizeKey[axis];
  const limits = { x: model.width, y: model.height, z: 100 };
  const diameter = base.shape === 'cylinder' && axis !== 'y';
  const raw = base[key] + delta;
  const modifiers = { shiftKey: keys.shiftKey, ctrlKey: keys.ctrlKey, metaKey: keys.metaKey };
  if (!rotated(base)) {
    // 왼쪽·아래·뒤쪽 면은 작업판을 뒤집어 기존의 반대편 고정과 이웃 면 스냅을 그대로 쓴다.
    const mirror = (p: FurniturePart) => sign > 0 ? p : { ...p, [axis]: limits[axis] - p[axis] - p[key] };
    const subject = mirror(base);
    const neighbors = model.parts.filter((p, i) => i !== index && !rotated(p)).map(mirror);
    // 원기둥의 직교 축까지 한쪽 끝에 고정되지 않도록, 먼저 잡은 축만 늘리고 나머지 지름을 맞춘다.
    const first: FurniturePart = diameter ? { ...subject, shape: 'oval' } : subject;
    const { part, match } = previewPartDrag({ ...model, parts: [first, ...neighbors] }, 0, { [key]: raw },
      snap, { ...modifiers, pin: true });
    if (!diameter) return { part: mirror(part), match };
    const across = axis === 'x' ? 'z' : 'x';
    const size = Math.min(part[key], 100);
    const round = mirror({ ...base, [axis]: subject[axis], w: size, d: size, [across]: center(base, across) - size / 2 });
    return { part: fitPart(model, round), match: size === part[key] ? match : null };
  }

  // 기울어진 부품은 회전 전 좌표에 있는 가상의 면에 달라붙지 않도록 길이만 격자에 맞춘다.
  const preview = previewPartDrag(model, index, { [key]: raw }, { ...snap, align: false }, modifiers);
  const part = rotatedFace(model, base, axis, sign, preview.part[key], false);
  return { part: part ?? { ...base }, match: preview.match };
}

function rotatedFace(model: OfficeParts, base: FurniturePart, axis: PartAxis, sign: 1 | -1,
                     target: number, extrude: boolean): FurniturePart | null {
  const key = sizeKey[axis], limits = { x: model.width, y: model.height, z: 100 };
  const diameter = base.shape === 'cylinder' && axis !== 'y';
  const rotation = partRotation(base);
  const basis = {
    x: new Vector3(1, 0, 0).applyQuaternion(rotation),
    y: new Vector3(0, 1, 0).applyQuaternion(rotation),
    z: new Vector3(0, 0, 1).applyQuaternion(rotation),
  };
  const normal = basis[axis].clone().multiplyScalar(sign);
  const radius = (p: FurniturePart, a: PartAxis) => {
    const x = basis.x[a] * p.w, z = basis.z[a] * p.d;
    const span = p.shape === 'box' ? Math.abs(x) + Math.abs(z) : Math.hypot(x, z);
    return (span + Math.abs(basis.y[a]) * p.h) / 2;
  };
  // 회전으로 이미 판을 넘어간 부분은 더 늘리지 않되 다시 줄일 수 있어야 한다.
  const bounds = axes.map(a => ({
    a, min: extrude ? 0 : Math.min(0, center(base, a) - radius(base, a)),
    max: extrude ? limits[a] : Math.max(limits[a], center(base, a) + radius(base, a)),
  }));
  const part = { ...base };
  const original = extrude ? 0 : base[key];
  const step = Math.sign(target - original);
  // 정수로 저장할 때 반대편 면 중심의 각 좌표 오차가 0.5 이하인 가장 가까운 크기를 찾는다.
  for (let size = target; size !== original; size -= step) {
    part[key] = size;
    if (diameter) part.w = part.d = size;
    // 늘이기는 반대편 면을, 새 부품 뽑기는 선택한 면을 기준으로 고정한다.
    const offset = (size + (extrude ? base[key] : -base[key])) / 2;
    const fits = bounds.every(({ a, min, max }) => {
      const length = part[sizeKey[a]], extent = radius(part, a);
      const start = center(base, a) + normal[a] * offset - length / 2;
      const lo = Math.max(0, Math.ceil(min + extent - length / 2 - 1e-8));
      const hi = Math.min(limits[a] - length, Math.floor(max - extent - length / 2 + 1e-8));
      part[a] = Math.max(lo, Math.min(hi, Math.round(start)));
      return lo <= hi && Math.abs(part[a] - start) <= .50000001;
    });
    if (fits) return part;
  }
  return null;
}
