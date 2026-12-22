/**
 * 변기에 빠지기(v1.175.0) — 던져진 사람이 변기에 닿으면 거꾸로 빠져, 물을 내린 것처럼 뱅글뱅글 돌며 빨려 내려가 사라진다. 변기는 제자리에서
 * 덜컹거리기만 한다(v1.176.0 — 한솔 "변기에다가 그냥 사람을 내리는거임". 그전에는 변기도 바닥 아래로 함께 내려갔다).
 * 변기가 하나뿐이면 빠진 사람은 잠시 뒤 실내의 자기 자리 곁으로 돌아온다(장외와 같은 길 — render/BaePlay.ts · OfficeStage 의 backFromFlight).
 *
 * 누가 빠지는지는 던지기의 계산(officeThrow.ts 의 sinks)이 정하므로 모든 PC 에서 같다. 새 소식은 없다 — 돌아왔다는 것만 장외와 같은 'back' 으로 알린다.
 * 이것을 모르는 옛 앱(v1.174.0 이하)의 화면에서는 예전처럼 변기에 튕겨 눕고, 빠진 사람이 돌아와 처음 보내는 자리로 옮겨 간다.
 * 여기에는 시간 → 모습의 계산만 있다. three 도 DOM 도 없다.
 */
import type { OfficeProp, OfficeFacing } from '../../../shared/officeLayout.ts';
import { officePropSolid } from './officeFurniture.ts';
import type { OfficeSolid } from './officeGrid.ts';
import type { OfficePose } from './officePlayTypes.ts';

/*
 * 배수관 여행(v1.178.0): 변기가 둘 이상이면 빠진 사람은 다른 변기에서 솟아난다. 어느 변기인지는 빠진 사람의 PC 가 고르고 'back' 소식의 p 로
 * 알린다(옛 앱은 그 칸을 버리고 예전처럼 다음 자리로 옮겨 그린다). 그 변기에 앉아 있던 사람은 위로 튕겨 오른다 — 일어나는 것은 그 사람의 PC 가 한다.
 */

/** 닿은 때에서 센 초: 거꾸로 꽂힌다 → 소용돌이 → 다 빨려 내려갔다 → 물이 한 번 꿀럭 넘친다 → 빠진 사람이 돌아온다. */
export const OFFICE_FLUSH = { dive: 0.42, swirl: 1.25, gone: 2.25, burp: 2.5, back: 3.6, keep: 12 } as const;
/** 다 내려갔을 때의 키(원래의 몇 배). 변기 구멍보다 작다. */
const TINY = 0.3;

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

/** 변기가 옆으로 흔들린 거리(칸). 물이 도는 동안과 꿀럭 넘칠 때만 덜컹거린다. */
export function officeFlushSway(age: number, reduce: boolean): number {
  const { dive, gone, burp } = OFFICE_FLUSH;
  if (reduce || age < dive || age >= burp + 0.4) return 0;
  if (age < burp) return Math.sin(age * 46) * 0.035 * smooth((age - dive) / 0.3) * (1 - smooth((age - gone + 0.2) / 0.3));
  return Math.sin((age - burp) * 40) * 0.05 * (1 - (age - burp) / 0.4);
}

export type OfficeFlushPose = OfficePose & { streetFall: true; gone: boolean; small: number };

/** 빠진 사람의 모습. from 은 변기에 닿은 자리(와 그때의 각), at 은 변기의 가운데. small 은 줄어든 키(1 이 원래), gone 이면 그리지 않는다. */
export function officeFlushPose(from: { x: number; z: number; roll: number }, at: { x: number; z: number }, age: number, reduce: boolean): OfficeFlushPose {
  const { dive, swirl, gone } = OFFICE_FLUSH, p = Math.max(0, Math.min(1, age / dive)), k = smooth(p);
  // 소용돌이는 갈수록 빨라지고, 구멍으로 들기 전에 한가운데로 모인다. 앞의 절반은 물 위에서 돌고, 뒤의 절반은 구멍으로 빨려 든다.
  const spin = Math.max(0, age - dive), down = smooth((age - swirl) / (gone - swirl)), sunk = smooth((age - dive) / (swirl - dive));
  const turning = !reduce && age > dive * 0.8, turn = spin * 9 + spin * spin * 5, wide = turning ? 0.15 * smooth(spin / 0.3) * (1 - smooth((age - swirl + 0.25) / 0.5)) : 0;
  // 가장 가까운 '거꾸로'(홀수 × 반 바퀴)로 돌아 꽂힌다.
  const over = (2 * Math.floor(from.roll / (2 * Math.PI)) + 1) * Math.PI;
  const small = 1 - 0.22 * sunk - (0.78 - TINY) * down;
  return {
    x: from.x + (at.x - from.x) * k + Math.cos(turn) * wide, z: from.z + (at.z + 0.12 - from.z) * k + Math.sin(turn) * wide * 0.5,
    dir: turning ? SPIN[Math.floor(turn / (Math.PI / 2)) % 4] : 'D', moving: turning, walkT: age * 2,
    // 튀어 올랐다가 물속으로: 도는 동안 머리부터 잠기고, 마지막에는 구멍 아래까지 내려간다.
    lift: 0.62 * k + (reduce ? 0.2 : 0.75) * 4 * p * (1 - p) - 0.24 * sunk - 0.95 * down,
    roll: from.roll + (over - from.roll) * k + (turning ? Math.sin(turn) * 0.3 * (1 - down * 0.5) : 0),
    streetFall: true, gone: age >= gone, small,
  };
}

/** 배수관에서 솟는 시간과, 앉아 있다 튕겨 오른 시간(초). */
export const OFFICE_RISE = { out: 0.95, popped: 1.25 } as const;

/**
 * 변기(at)에서 솟아 to 에 내려선다. popped 는 앉아 있다 튕겨 오른 사람이다: 줄어들지 않고 더 높이 두 바퀴 돈다.
 * to 는 그 사람이 지금 설 자리다 — 남의 화면에서는 그 사람이 일어났다는 소식이 조금 늦게 와도 이어져 보인다.
 */
export function officeRisePose(at: { x: number; z: number }, to: { x: number; z: number; dir: OfficeFacing }, age: number, reduce: boolean, popped: boolean): OfficeFlushPose {
  const u = Math.max(0, Math.min(1, age / (popped ? OFFICE_RISE.popped : OFFICE_RISE.out))), k = smooth(u), arc = 4 * u * (1 - u);
  return {
    x: at.x + (to.x - at.x) * k, z: at.z + 0.12 + (to.z - at.z - 0.12) * k, dir: u < 1 && !reduce ? 'D' : to.dir, moving: false, walkT: 0,
    lift: (reduce ? 0.35 : popped ? 2.3 : 1.35) * arc + 0.4 * (1 - k),
    roll: reduce ? 0 : 2 * Math.PI * (popped ? 2 : 1) * u, streetFall: true, gone: false, small: popped ? 1 : Math.min(1, TINY + u * 1.7),
  };
}
