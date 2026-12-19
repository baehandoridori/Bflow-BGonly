/** 실험실 모드들이 같이 쓰는 작은 셈. */
import type { OfficeFacing } from '../../../shared/officeLayout.ts';

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** 프레임 빠르기와 상관없이 부드럽게 따라가기(rate: 초당 얼마나 빨리). */
export const damp = (current: number, target: number, rate: number, dt: number): number => lerp(current, target, 1 - Math.exp(-rate * dt));

/** 보는 쪽의 바닥 방향(x, z). U 는 북쪽(화면 위). */
export function facingVec(dir: OfficeFacing): [number, number] {
  return dir === 'U' ? [0, -1] : dir === 'D' ? [0, 1] : dir === 'L' ? [-1, 0] : [1, 0];
}

/** 바닥 방향 → 보는 쪽. */
export function facingOf(dx: number, dz: number): OfficeFacing {
  return Math.abs(dx) > Math.abs(dz) ? (dx < 0 ? 'L' : 'R') : (dz < 0 ? 'U' : 'D');
}

/** 시드로 정해지는 난수(0~1). 같은 시드면 같은 순서. */
export function seeded(seed: number): () => number {
  let s = (Math.floor(seed) >>> 0) || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function hourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
