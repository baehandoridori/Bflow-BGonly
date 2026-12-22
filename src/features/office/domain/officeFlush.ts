/**
 * 변기에 빠지기(v1.175.0) — 던져진 사람이 변기에 닿으면 거꾸로 빠져 뱅글뱅글 돌다가 **변기와 함께 바닥 아래로 내려가 사라진다**.
 * 변기는 혼자 다시 솟고, 빠진 사람은 잠시 뒤 실내의 자기 자리 곁으로 돌아온다(장외와 같은 길 — render/BaePlay.ts · OfficeStage 의 backFromFlight).
 *
 * 누가 빠지는지는 던지기의 계산(officeThrow.ts 의 sinks)이 정하므로 모든 PC 에서 같다. 새 소식은 없다 — 돌아왔다는 것만 장외와 같은 'back' 으로 알린다.
 * 이것을 모르는 옛 앱(v1.174.0 이하)의 화면에서는 예전처럼 변기에 튕겨 눕고, 빠진 사람이 돌아와 처음 보내는 자리로 옮겨 간다.
 * 여기에는 시간 → 모습의 계산만 있다. three 도 DOM 도 없다.
 */
import type { OfficeProp, OfficeFacing } from '../../../shared/officeLayout.ts';
import { officePropSolid } from './officeFurniture.ts';
import type { OfficeSolid } from './officeGrid.ts';
import type { OfficePose } from './officePlayTypes.ts';

/** 닿은 때에서 센 초: 거꾸로 꽂힌다 → 소용돌이 → 변기와 함께 다 내려갔다 → 변기가 솟기 시작한다 → 다 솟았다 → 빠진 사람이 돌아온다. */
export const OFFICE_FLUSH = { dive: 0.42, swirl: 1.5, gone: 2.2, rise: 2.75, up: 3.15, back: 3.6, keep: 12 } as const;
/** 변기가 내려가는 깊이(칸 — 변기 높이 0.95 보다 깊다). */
const DEEP = 1.15;

export interface OfficeSink extends OfficeSolid { readonly id: string }

/** 빠질 수 있는 자리들. 길을 막는 네모 그대로다. */
export function officeSinks(props: readonly OfficeProp[]): OfficeSink[] {
  const sinks: OfficeSink[] = [];
  for (const prop of props) {
    const solid = prop.kind === 'toilet' ? officePropSolid(prop) : null;
    if (solid) sinks.push({ ...solid, id: prop.id });
  }
  return sinks;
}

const smooth = (p: number): number => { const s = Math.max(0, Math.min(1, p)); return s * s * (3 - 2 * s); };
const SPIN: readonly OfficeFacing[] = ['D', 'L', 'U', 'R'];

/** 변기의 모습: y 는 바닥에서 내려간 높이(0 이하), sway 는 옆으로 흔들린 거리(칸). */
export function officeFlushBowl(age: number, reduce: boolean): { y: number; sway: number } {
  const { dive, swirl, gone, rise, up } = OFFICE_FLUSH;
  if (age < dive || age >= up) return { y: 0, sway: 0 };
  if (age < swirl) return { y: 0, sway: reduce ? 0 : Math.sin(age * 46) * 0.035 * smooth((age - dive) / 0.3) };
  if (age < gone) { const p = (age - swirl) / (gone - swirl); return { y: -DEEP * p * p, sway: 0 }; }
  if (age < rise) return { y: -DEEP, sway: 0 };
  // 솟을 때는 조금 지나쳤다가 앉는다.
  const p = (age - rise) / (up - rise), over = reduce ? 0 : Math.sin(p * Math.PI) * 0.16 * p;
  return { y: -DEEP * (1 - smooth(p)) + over, sway: 0 };
}

export type OfficeFlushPose = OfficePose & { streetFall: true; gone: boolean };

/** 빠진 사람의 모습. from 은 변기에 닿은 자리(와 그때의 각), at 은 변기의 가운데. gone 이면 그리지 않는다. */
export function officeFlushPose(from: { x: number; z: number; roll: number }, at: { x: number; z: number }, age: number, reduce: boolean): OfficeFlushPose {
  const { dive, swirl, gone } = OFFICE_FLUSH, p = Math.max(0, Math.min(1, age / dive)), k = smooth(p);
  const turning = !reduce && age > dive * 0.8, around = Math.sin(age * 13) * 0.07 * (turning ? 1 : 0);
  // 가장 가까운 '거꾸로'(홀수 × 반 바퀴)로 돌아 꽂힌다.
  const down = (2 * Math.floor(from.roll / (2 * Math.PI)) + 1) * Math.PI;
  const bowl = officeFlushBowl(age, reduce), sunk = smooth((age - dive) / (swirl - dive));
  return {
    x: from.x + (at.x - from.x) * k + around, z: from.z + (at.z + 0.12 - from.z) * k,
    dir: turning ? SPIN[Math.floor(age / 0.085) % 4] : 'D', moving: turning, walkT: age * 2,
    // 튀어 올랐다가 물속으로: 소용돌이치는 동안 천천히 잠기고, 변기가 내려가면 함께(조금 더 빨리) 내려간다.
    lift: 0.62 * k + (reduce ? 0.2 : 0.75) * 4 * p * (1 - p) - 0.24 * sunk + bowl.y * 1.75,
    roll: from.roll + (down - from.roll) * k + (turning ? Math.sin(age * 17) * 0.16 : 0),
    streetFall: true, gone: age >= gone,
  };
}
