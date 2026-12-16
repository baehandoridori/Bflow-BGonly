import { fitPart, type FurniturePart, type OfficeParts } from './officeParts.ts';

export const sizeKey = { x: 'w', y: 'h', z: 'd' } as const;
export type PartAxis = keyof typeof sizeKey;
export type PartField = PartAxis | typeof sizeKey[PartAxis];
export const PART_STEPS = [5, 10, 25] as const;
export type PartSnap = { enabled: boolean; step: typeof PART_STEPS[number]; align: boolean };
export const DEFAULT_PART_SNAP: PartSnap = { enabled: true, step: 5, align: true };
export type PartPreview = { part: FurniturePart; match: '격자' | '면' | '중심' | '미세' | '15°' | null };
type Modifiers = { ctrlKey?: boolean; shiftKey?: boolean; metaKey?: boolean };
type Options = Modifiers & { pin?: boolean; uniform?: boolean };

export const dragSpeed = (keys: Modifiers) => keys.shiftKey ? 0.2 : 1;
export const snapOn = (snap: PartSnap, keys: Modifiers) =>
  !keys.shiftKey && snap.enabled !== !!(keys.ctrlKey || keys.metaKey);

/** 이동은 두 끝이나 중심, 크기 조절은 늘어나는 끝을 기준으로 맞춘다. 작업판 밖의 값은 제외한다. */
function nearPart(model: OfficeParts, index: number, axis: PartAxis, size: boolean, raw: number,
                  min: number, max: number, step: number) {
  const subject = model.parts[index], key = sizeKey[axis];
  let best: { value: number; match: '면' | '중심' } | undefined;
  const radius = Math.min(2.5, step * 0.3);
  let distance = Infinity;
  const offer = (value: number, match: '면' | '중심', flush = false) => {
    const n = Math.round(value);
    const delta = Math.abs(n - raw);
    if (n < min || n > max || delta > radius) return;
    // 가까운 두 표면 중 실제 맞닿는 면이 있으면 그쪽을 우선한다.
    // 예를 들어 모니터 받침을 내릴 때 멀리 있는 키보드보다 바로 아래 상판에 붙인다.
    const score = flush ? delta - radius : delta;
    if (score > distance) return;
    distance = score;
    best = { value: n, match };
  };
  const extent = axis === 'x' ? model.width : axis === 'y' ? model.height : 100;
  function target(at: number, length: number, overlap: boolean) {
    if (size) {
      offer(at - subject[axis], '면', overlap);
      offer(at + length - subject[axis], '면');
    } else {
      offer(at, '면');
      offer(at + length, '면', overlap);
      offer(at - subject[key], '면', overlap);
      offer(at + length - subject[key], '면');
      offer(at + (length - subject[key]) / 2, '중심');
    }
  }
  target(0, extent, false);
  model.parts.forEach((part, i) => {
    if (i === index || part.rx || part.ry || part.rz) return;
    const overlap = (['x', 'y', 'z'] as const).every(a => a === axis ||
      (part[a] < subject[a] + subject[sizeKey[a]] && subject[a] < part[a] + part[sizeKey[a]]));
    target(part[axis], part[key], overlap);
  });
  return best;
}

/**
 * 드래그 중의 원본과 누적 변위로만 계산한다. 결과를 다시 입력으로 쓰면 작은 이동이 격자 사이에서 사라진다.
 * 무대의 크기 손잡이는 반대쪽을 고정하고, 숫자 칸은 입력과 마찬가지로 판 전체까지 늘릴 수 있다.
 */
export function previewPartDrag(
  model: OfficeParts, index: number, values: Partial<Record<PartField, number>>, snap: PartSnap, keys: Options,
): PartPreview {
  const base = model.parts[index], part = { ...base };
  const limit = { x: model.width, y: model.height, z: 100 };
  const snapping = snapOn(snap, keys);
  let match: PartPreview['match'] = snapping ? '격자' : keys.shiftKey ? '미세' : null;
  for (const key of Object.keys(values) as PartField[]) {
    const raw = values[key]!;
    if (Math.abs(raw - base[key]) < 0.5) continue;
    const axis = key === 'w' ? 'x' : key === 'h' ? 'y' : key === 'd' ? 'z' : key;
    const size = axis !== key, diameter = part.shape === 'cylinder' && size && axis !== 'y';
    const room = (a: PartAxis) => limit[a] - (keys.pin ? base[a] : 0);
    const min = size ? 1 : 0;
    const max = diameter ? Math.min(room('x'), room('z')) : size ? room(axis) : limit[axis] - base[sizeKey[axis]];
    // 회전 전의 보이지 않는 면을 기준으로 붙지 않도록 기울어진 부품에는 격자만 적용한다.
    const near = snapping && snap.align && !base.rx && !base.ry && !base.rz && !keys.uniform ? nearPart(model, index, axis, size, raw, min, max, snap.step) : null;
    if (near) match = near.match;
    const rounded = near?.value ?? (snapping ? Math.round(raw / snap.step) * snap.step : Math.round(raw));
    // 격자의 배수가 아닌 경계도 끝까지 끌면 닿을 수 있다.
    const n = raw >= max ? max : raw <= min ? min : Math.min(max, Math.max(min, rounded));
    if (keys.uniform && size) {
      const scale = Math.min(n / base[key], room('x') / base.w, room('y') / base.h, room('z') / base.d);
      part.w = base.w * scale; part.h = base.h * scale; part.d = base.d * scale;
      if (!keys.pin) {
        // 중앙 손잡이는 중심을 유지하고 바닥이나 벽에 닿으면 그 면에서부터 커진다.
        part.x += (base.w - part.w) / 2;
        part.y += (base.h - part.h) / 2;
        part.z += (base.d - part.d) / 2;
      }
    } else if (diameter) part.w = part.d = n;
    else part[key] = n;
  }
  return { part: fitPart(model, part), match };
}
