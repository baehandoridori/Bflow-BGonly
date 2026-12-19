/**
 * 고양이가 올라앉는 자리(가구의 윗면) — 사무실 배치의 가구에서 뽑는다. three 도 DOM 도 없다.
 *
 * 높이와 넓이는 사무실의 정의를 따른다: 물건을 올리는 윗면(책상 · 탁자 · 서랍장 …)은 domain/officeFurniture.ts 의 top,
 * 그 밖의 가구(책장 · 수납장 · 소파의 방석과 등받이 · 냉장고 …)는 render/officeFurnitureMesh.ts 가 쌓는 상자의 윗면에서 옮겼다
 * (가구의 모양을 바꾸면 여기 숫자도 맞춘다). 좌표는 템플릿 좌표(가구 자리의 가운데가 원점, +z 가 가구의 앞)이고,
 * 돌린 가구는 officePropPoint 로 바닥 좌표가 된다.
 */
import type { OfficeProp } from '../../../../shared/officeLayout.ts';
import { officeFurniture, officePropPoint } from '../../../office/domain/officeFurniture.ts';

/** 템플릿 좌표의 윗면 하나: 높이 y, 가운데(x, z)와 넓이(w × d). */
interface PerchShape { y: number; w: number; d: number; x?: number; z?: number; part?: string }

/** 윗면이 따로 없는 가구의 올라앉는 자리. */
const SHAPES: Readonly<Record<string, readonly PerchShape[]>> = {
  shelf: [{ y: 2.2, w: 1.9, d: 0.7, z: -0.1 }],
  // 수납장 위의 왼쪽에는 작은 상자(라디오)가 있다 — 오른쪽 반에만 앉는다.
  cabinet: [{ y: 0.85, x: 0.45, w: 0.95, d: 0.8, z: -0.05 }],
  partition: [{ y: 1.25, w: 1.9, d: 0.14 }],
  printer: [{ y: 0.91, w: 0.7, d: 0.46, z: -0.1 }],
  sofa: [{ y: 0.42, w: 2.46, d: 0.62, z: 0.11, part: '방석' }, { y: 0.92, w: 2.9, d: 0.22, z: -0.36, part: '등받이' }],
  sofa2: [{ y: 0.42, w: 1.46, d: 0.62, z: 0.11, part: '방석' }, { y: 0.92, w: 1.9, d: 0.22, z: -0.36, part: '등받이' }],
  armchair: [{ y: 0.42, w: 0.58, d: 0.62, z: 0.11, part: '방석' }, { y: 0.92, w: 0.9, d: 0.22, z: -0.34, part: '등받이' }],
  stool: [{ y: 0.56, w: 0.4, d: 0.4 }],
  fridge: [{ y: 1.9, w: 0.86, d: 0.8, z: -0.02 }],
  showcase: [{ y: 1.9, w: 0.86, d: 0.8, z: -0.02 }],
  sink: [{ y: 0.86, x: 0.48, w: 0.9, d: 0.84, z: -0.03 }],
  microwave: [{ y: 1.26, w: 0.7, d: 0.5, z: -0.1 }],
  coffee: [{ y: 0.86, x: 0.26, w: 0.36, d: 0.7, z: -0.03 }],
  washbasin: [{ y: 0.84, w: 0.9, d: 0.66, z: -0.1 }],
  toilet: [{ y: 0.42, w: 0.5, d: 0.4, z: 0.15, part: '뚜껑' }, { y: 0.93, w: 0.66, d: 0.28, z: -0.34, part: '물통' }],
  bench: [{ y: 0.43, w: 1.84, d: 0.5, z: 0.08 }],
  gameboard: [{ y: 0.845, w: 1.68, d: 1.68 }],
  benchpress: [{ y: 0.48, w: 0.54, d: 1.21, z: -0.225 }],
};

/** 물건(책상 소품)을 얹는 윗면이 있는 가구 가운데 소품을 놓을 것. 값은 놓는 개수(최대). */
export const CAT_THING_HOMES: Readonly<Record<string, number>> = { desk: 3, meetingtable: 2, table: 1, lowtable: 1, drawer: 1, bartable: 1, patiotable: 1 };

export interface CatPerch {
  /** `가구 번호:윗면 번호`. */
  id: string;
  kind: string;
  /** 화면에 쓰는 이름(책장 · 소파 등받이 …). */
  name: string;
  /** 배치의 가구 번호. */
  prop: number;
  y: number;
  x0: number; z0: number; x1: number; z1: number;
  /** 템플릿의 윗면(top)인지 — 소품을 얹는 자리. */
  top: boolean;
}

/** 배치의 모든 가구에서 올라앉는 자리를 뽑는다. */
export function catPerchesOf(props: readonly OfficeProp[]): CatPerch[] {
  const out: CatPerch[] = [];
  props.forEach((prop, index) => {
    const template = officeFurniture(prop.kind);
    if (!template || template.upright) return;
    const shapes: Array<PerchShape & { top: boolean }> = [];
    if (template.top) shapes.push({ y: template.top.y, w: template.top.w, d: template.top.d, top: true });
    for (const shape of SHAPES[prop.kind] ?? []) shapes.push({ ...shape, top: false });
    shapes.forEach((shape, part) => {
      const cx = shape.x ?? 0, cz = shape.z ?? 0;
      const a = officePropPoint(prop, cx - shape.w / 2, cz - shape.d / 2), b = officePropPoint(prop, cx + shape.w / 2, cz + shape.d / 2);
      if (!a || !b) return;
      out.push({
        id: `${index}:${part}`, kind: prop.kind, name: shape.part ? `${template.name} ${shape.part}` : template.name, prop: index, y: shape.y,
        x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z), top: shape.top,
      });
    });
  });
  return out;
}

/** 윗면 안으로 들인 자리(가장자리에서 margin 만큼 — 윗면이 좁으면 가운데). */
export function catPerchClamp(perch: CatPerch, x: number, z: number, margin = 0.1): { x: number; z: number } {
  const mx = Math.min(margin, (perch.x1 - perch.x0) / 2), mz = Math.min(margin, (perch.z1 - perch.z0) / 2);
  return { x: Math.min(perch.x1 - mx, Math.max(perch.x0 + mx, x)), z: Math.min(perch.z1 - mz, Math.max(perch.z0 + mz, z)) };
}

export function catPerchHas(perch: CatPerch, x: number, z: number, pad = 0): boolean {
  return x >= perch.x0 - pad && x <= perch.x1 + pad && z >= perch.z0 - pad && z <= perch.z1 + pad;
}

/** 두 윗면의 가장자리 사이 바닥 거리(겹치면 0). */
export function catPerchGap(a: CatPerch, b: CatPerch): number {
  const gx = Math.max(0, a.x0 - b.x1, b.x0 - a.x1), gz = Math.max(0, a.z0 - b.z1, b.z0 - a.z1);
  return Math.hypot(gx, gz);
}

/** 한 점에서 윗면까지의 바닥 거리(안이면 0). */
export function catPerchDistance(perch: CatPerch, x: number, z: number): number {
  const gx = Math.max(0, perch.x0 - x, x - perch.x1), gz = Math.max(0, perch.z0 - z, z - perch.z1);
  return Math.hypot(gx, gz);
}

/** 윗면의 가장자리 점들(바깥쪽 방향과 함께) — 뛰어오르고 내리는 자리를 고를 때 쓴다. */
export function catPerchEdges(perch: CatPerch, per = 5): Array<{ x: number; z: number; nx: number; nz: number }> {
  const out: Array<{ x: number; z: number; nx: number; nz: number }> = [];
  for (let i = 0; i < per; i++) {
    const u = (i + 0.5) / per, x = perch.x0 + (perch.x1 - perch.x0) * u, z = perch.z0 + (perch.z1 - perch.z0) * u;
    out.push({ x, z: perch.z1, nx: 0, nz: 1 }, { x, z: perch.z0, nx: 0, nz: -1 }, { x: perch.x1, z, nx: 1, nz: 0 }, { x: perch.x0, z, nx: -1, nz: 0 });
  }
  return out;
}
