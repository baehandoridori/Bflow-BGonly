/**
 * 볕 조각 — 고양이가 누운 창가의 볕 한 칸. 조각이 먼저 옆으로 미끄러져 가고, 그늘에 남은 고양이가 뒤늦게 깨어 따라간다. three 도 DOM 도 없다.
 *
 * 자리는 그 칸의 계획(어느 PC 나 같다)에서 셈하므로 따로 알리는 것이 없다. 누가 고양이를 만지고 있어도 볕은 계획대로 그 자리에 있다.
 */
import { CAT_DOTS } from '../art/catArt.ts';
import { catClamp, catLerp, catSoft } from '../catDice.ts';
import type { CatPlan } from '../catPlan.ts';
import type { CatSpot } from '../catLand.ts';
import type { CatRgb, CatRim } from './catLight.ts';

/** 볕 조각 하나: 한가운데와 높이, 벽을 따라가는 폭 · 벽에서 멀어지는 길이(칸), 옆으로 기운 만큼, 창이 난 쪽(-1 이면 안쪽이 +z · +x), 짙기(0~1). */
export interface CatRay { x: number; z: number; y: number; flat: boolean; toward: 1 | -1; lean: number; wide: number; deep: number; fade: number }

/** 고양이가 깨기 이만큼(ms) 전부터 미끄러지기 시작해 이만큼 전에 다 간다 · 고양이가 오기 전에 비쳐 들고, 떠난 뒤에 옅어지는 시간. */
const SLIDE = 36_000, THERE = 4_000, COMES = 7_000, GOES = 5_000;
/** 벽에서 멀어지는 쪽의 길이(칸): 바닥 · 소파. */
const DEEP = { floor: 1.3, sofa: 0.6 } as const;
/** 그림이 한 점씩만 움직이게 끊는다(고양이의 점 둘). */
const snap = (value: number): number => Math.round(value * CAT_DOTS / 2) / CAT_DOTS * 2;

/** 지금의 볕 조각. 볕에 눕는 계획이 아니면 null. */
export function catSunRay(plan: CatPlan | null, now: number, reduce = false): CatRay | null {
  const stays: Array<{ spot: CatSpot; t0: number; t1: number }> = [];
  for (const { spot, path, to, t0, t1 } of plan?.steps ?? []) {
    if (!spot?.ray || spot.kind !== 'sun' || path || to) continue;
    const last = stays[stays.length - 1];
    if (last && last.spot.id === spot.id) last.t1 = t1; else stays.push({ spot, t0, t1 });
  }
  const i = stays.findIndex((stay) => now < stay.t1), stay = i < 0 ? stays[stays.length - 1] : stays[i], next = i < 0 ? undefined : stays[i + 1];
  if (!stay) return null;
  const { spot } = stay, ray = spot.ray as NonNullable<CatSpot['ray']>, was = stays[i - 1], joined = was?.spot.ray?.pane === ray.pane;
  const fade = i < 0 ? 1 - (now - stay.t1) / GOES : now >= stay.t0 || (joined && stay.t0 - was.t1 < COMES) ? 1 : 1 - (stay.t0 - now) / COMES;
  if (fade <= 0) return null;
  // 다음 자리도 같은 창의 볕이고 바로 이어질 때만 미끄러진다.
  const goes = next && next.spot.ray?.pane === ray.pane && next.t0 - stay.t1 < COMES ? next.spot : null;
  const k = !goes ? 0 : reduce ? (now >= stay.t1 - THERE ? 1 : 0) : catSoft(catClamp((now - (stay.t1 - Math.min(SLIDE, (stay.t1 - stay.t0) * 0.6))) / (Math.min(SLIDE, (stay.t1 - stay.t0) * 0.6) - THERE), 0, 1));
  return {
    x: snap(catLerp(spot.x, goes?.x ?? spot.x, k)), z: snap(catLerp(spot.z, goes?.z ?? spot.z, k)), y: spot.y, flat: ray.side === 'N' || ray.side === 'S', toward: ray.side === 'N' || ray.side === 'W' ? 1 : -1,
    lean: ray.lean, wide: ray.wide, deep: spot.y > 0 ? DEEP.sofa : DEEP.floor, fade: Math.round(catClamp(fade, 0, 1) * 20) / 20,
  };
}

/** 그 자리가 볕을 얼마나 받나(0~1): 조각의 가장자리에서 서서히 옅어진다. */
export function catSunLit(ray: CatRay | null, at: { x: number; y: number; z: number }): number {
  if (!ray || Math.abs(at.y - ray.y) > 0.2) return 0;
  const along = ray.flat ? at.x - ray.x : at.z - ray.z, across = ray.flat ? at.z - ray.z : at.x - ray.x;
  return catClamp((ray.wide / 2 + 0.12 - Math.abs(along)) / 0.32, 0, 1) * catClamp((ray.deep / 2 + 0.3 - Math.abs(across)) / 0.3, 0, 1) * ray.fade;
}

/** 볕을 받은 털: 높은 데서 등 너머로 드는 금빛 한 줄기. 까만 털은 까만 채로 두고, 정수리와 등줄기의 가장자리에만 얹는다. */
const GOLD: Omit<CatRim, 'id' | 'dir'> = { color: [196, 138, 56], power: 0.86, from: 0.52, gain: 5 }, WARM: CatRgb = [0.028, 0.019, 0.004];
/** 볕을 받은 만큼(0~1)의 털빛. turn 은 화면이 돌아간 각도(라디안). */
export function catSunRim(ray: CatRay, turn: number): CatRim {
  // 고양이에게서 창이 있는 쪽(세계) → 화면의 오른쪽 · 보는 사람 쪽. 여덟 쪽으로 끊는다(쪽마다 그림이 하나씩이다).
  const x = ray.flat ? 0 : -ray.toward, z = ray.flat ? -ray.toward : 0, right = x * Math.cos(turn) - z * Math.sin(turn), front = x * Math.sin(turn) + z * Math.cos(turn), n = ((Math.round(Math.atan2(right, front) / (Math.PI / 4)) % 8) + 8) % 8, a = n * Math.PI / 4;
  return { id: `s${n}`, dir: [Math.sin(a) * 0.5, 0.9, Math.cos(a) * 0.2 - 0.45], ...GOLD };
}
export const catSunWarm = (lit: number): CatRgb => [WARM[0] * lit, WARM[1] * lit, WARM[2] * lit];
