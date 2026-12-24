/**
 * 아기 고양이 곁의 작은 것들 — 머리 위의 표시와 잠, 픽 쓰러질 때와 헬리콥터 밑의 먼지, 캣타워에 매달린 공. 무엇이 어디에 보이는지만 셈한다(그리는 것은
 * CatSprite). three 도 DOM 도 없다. 때와 모양은 시안(docs/superpowers/mockups/2026-12-24-office-kitten/)의 것이다.
 */
import { catFar } from '../catDice.ts';
import { CAT_STEP } from '../catLand.ts';
import type { CatTower } from '../catLand.ts';
import type { CatPlan, CatStep } from '../catPlan.ts';
import { CAT_DUST, catDust, catEmotes } from './catExtras.ts';
import type { CatBit } from './catExtras.ts';

type Anchor = { x: number; y: number; z: number };
type Right = readonly [number, number];

/** 쓰러지기 시작해 바닥에 닿기까지(초). */
const FALL = 0.2;
/** 헬리콥터의 먼지: 이만큼(초) 돌고부터, 화면의 옆 · 앞으로 이만큼(칸) 둘레를 1초에 이만큼(라디안) 돈다. */
const RING = { from: 1.5, side: 0.62, near: 0.42, speed: 9 } as const;

/** 이 줄에 딸린 것들. at 은 발이 닿은 자리, floor 는 그 아래 바닥의 높이. */
export function kittenBits(step: CatStep, now: number, at: Anchor, head: { u: number; v: number }, right: Right, reduce: boolean): CatBit[] {
  const out = catEmotes(step, now, at, head, reduce), since = (now - step.t0) / 1000;
  if (reduce) return out;
  if (step.move === 'belly' && since < FALL + CAT_DUST) out.push(...catDust({ ...at, y: step.y }, right, since - FALL, 0, 5));
  const spun = step.move === 'chase' && step.kid?.whirl !== undefined ? step.kid.whirl + since : 0;
  if (spun > RING.from) for (let i = 0; i < 4; i++) {
    const a = spun * RING.speed + i * Math.PI / 2, side = Math.cos(a) * RING.side, near = Math.sin(a) * RING.near;
    out.push({ art: 'dot', x: at.x + right[0] * side - right[1] * near, y: 0.05, z: at.z + right[1] * side + right[0] * near, k: 2, color: [233, 220, 196], fade: 0.7 });
  }
  return out;
}
/** 이 줄에서 먼지가 일고 있나(그동안은 자꾸 그린다). */
export const kittenDusty = ({ move, t0, kid }: CatStep, now: number): boolean => (move === 'belly' && now - t0 < (FALL + CAT_DUST) * 1000) || (move === 'chase' && kid?.whirl !== undefined);

/** 매달린 공: 줄의 길이(칸) · 흔들리는 빠르기와 크기 · 잦아드는 빠르기 · 다 잦아들 때까지(초). */
const BALL = { long: 0.68, speed: 7.4, wide: 0.34, calm: 0.75, still: 8 } as const;
/** 계획에서 그 캣타워의 공을 친 때들(다 잦아든 것은 빼고). */
export function kittenHits(plan: CatPlan | null, towers: readonly CatTower[], now: number): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const step of plan?.steps ?? []) for (const beat of step.kid?.bat ?? []) {
    const at = step.t0 + beat;
    if (at > now || now - at > BALL.still * 1000) continue;
    const tower = towers.find((one) => catFar(one.bat.x, one.bat.z, step.x, step.z) < 0.5);
    if (tower) out.set(tower.id, [...out.get(tower.id) ?? [], at]);
  }
  return out;
}
/** 공이 지금 매달려 있는 자리(줄의 끝). */
export function kittenBall({ ball, dir }: CatTower, now: number, hits: readonly number[], reduce: boolean): Anchor {
  let swing = 0;
  if (!reduce) for (const at of hits) { const t = (now - at) / 1000; swing += Math.sin(t * BALL.speed) * BALL.wide * Math.exp(-t * BALL.calm); }
  // 캣타워의 옆쪽으로 흔들린다.
  const [fx, fz] = CAT_STEP[dir], aside = Math.sin(swing) * BALL.long;
  return { x: ball.x + fz * aside, y: ball.y - Math.cos(swing) * BALL.long, z: ball.z - fx * aside };
}
/** 공의 그림. */
export const kittenBallBit = (at: Anchor): CatBit => ({ art: 'kit.ball', ...at, v: -5, lead: 0.05 });
/** 매다는 줄의 빛깔. */
export const KITTEN_STRING = [239, 230, 214] as const;
