/**
 * 볕 조각 — 고양이가 누운 창가의 볕 한 칸. 조각이 먼저 옆으로 미끄러져 가고, 그늘에 남은 고양이가 뒤늦게 깨어 따라간다. three 도 DOM 도 없다.
 *
 * 자리는 지금의 계획(어느 PC 나 같다)에서 셈하므로 따로 알리는 것이 없다. 볕에 누운 고양이를 쓰다듬는 동안에도 볕은 그 자리에 있고, 고양이가 볕을 떠나면
 * 옅어진다. 계획이 갑자기 갈려도(누가 안아 들었다 · 칸이 바뀌었다) 화면의 볕(CatSunPatch)은 한 장 만에 켜지거나 꺼지지 않는다.
 */
import { CAT_DOTS } from '../art/catArt.ts';
import { catClamp, catFar, catLerp, catSoft } from '../catDice.ts';
import type { CatPlan } from '../catPlan.ts';
import type { CatSpot } from '../catLand.ts';
import type { CatRgb, CatRim } from './catLight.ts';

/** 볕 조각 하나: 한가운데와 높이, 벽을 따라가는 폭 · 벽에서 멀어지는 길이(칸), 옆으로 기운 만큼, 창이 난 쪽(-1 이면 안쪽이 +z · +x), 짙기(0~1). */
export interface CatRay { x: number; z: number; y: number; flat: boolean; toward: 1 | -1; lean: number; wide: number; deep: number; fade: number }

/** 고양이가 깨기 이만큼(ms) 전부터 미끄러지기 시작해 이만큼 전에 다 간다 · 고양이가 오기 전에 비쳐 들고, 떠난 뒤에 옅어지는 시간. */
const SLIDE = 36_000, THERE = 4_000, COMES = 7_000, GOES = 5_000;
/** 벽에서 멀어지는 쪽의 길이(칸): 바닥 · 소파. */
const DEEP = { floor: 1.3, sofa: 0.6 } as const;
/** 계획이 갈렸을 때: 같은 볕으로 치는 거리(칸), 옮겨 가는 빠르기(초당 칸), 기울기와 너비가 바뀌는 빠르기. 이만큼(ms) 만에 다시 그리면 그사이의 일은 건너뛴다. */
const SAME = 1.2, DRIFT = 0.5, TURN = 0.15, SLEPT = 1_200;
/** 그림이 한 점씩만 움직이게 끊는다(고양이의 점 둘). */
const snap = (value: number): number => Math.round(value * CAT_DOTS / 2) / CAT_DOTS * 2, inked = (fade: number): number => Math.round(catClamp(fade, 0, 1) * 20) / 20;
const toward = (from: number, to: number, most: number): number => (Math.abs(to - from) <= most ? to : from + Math.sign(to - from) * most);

/** 지금의 볕 조각. 볕에 눕는 계획이 아니면 null. */
export function catSunRay(plan: CatPlan | null, now: number, reduce = false): CatRay | null {
  if (!plan) return null;
  const stays: Array<{ spot: CatSpot; t0: number; t1: number }> = [];
  for (const { spot, path, to, t0, t1 } of plan.steps) {
    if (!spot?.ray || spot.kind !== 'sun' || path || to) continue;
    const last = stays[stays.length - 1];
    if (last && last.spot.id === spot.id) last.t1 = t1; else stays.push({ spot, t0, t1 });
  }
  // 다음 칸을 볕에서 시작하면, 고양이가 닿기 전에 비쳐 든다.
  const { end, steps: [first] } = plan, rests = stays[stays.length - 1];
  if (end?.ray && end.kind === 'sun') { if (rests?.spot.id === end.id) rests.t1 = Infinity; else stays.push({ spot: end, t0: plan.t1, t1: Infinity }); }
  // 볕에 있던 고양이가 잠깐 나갔다 그 자리로 돌아오면(다리를 감고 돈다), 볕은 그동안에도 거기에 있다.
  if (stays.length && first && catFar(first.x, first.z, stays[0].spot.x, stays[0].spot.z) < 0.06 && Math.abs(first.y - stays[0].spot.y) < 0.06) stays[0].t0 = plan.t0;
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
    lean: ray.lean, wide: ray.wide, deep: spot.y > 0 ? DEEP.sofa : DEEP.floor, fade: inked(fade),
  };
}

/** 화면의 볕 조각: 계획의 볕을 따라가되, 갑자기 생기거나 없어진 것은 서서히 비쳐 들고 옅어진다. */
export class CatSunPatch {
  private ray: CatRay | null = null;
  private at = -Infinity;
  /** 자리를 옮기는 중이다(다음 장을 곧 그려야 한다). */
  moving = false;

  /** 볕을 그리지 않는 화면이다: 다음에는 처음부터 본다. */
  clear(): null { this.at = -Infinity; this.moving = false; return this.ray = null; }

  step(to: CatRay | null, now: number, reduce: boolean): CatRay | null {
    const s = (now - this.at) / 1000;
    this.at = now;
    this.moving = false;
    if (reduce || !(s >= 0 && s * 1000 < SLEPT)) return this.ray = to;
    // 다른 창의 볕이거나 멀면 자리를 끌고 가지 않는다: 여기서 옅어진 다음 거기에 새로 비친다.
    let { ray } = this;
    if (!ray && to) ray = { ...to, fade: 0 };
    if (!ray) return null;
    const same = !!to && to.y === ray.y && to.flat === ray.flat && to.toward === ray.toward && catFar(to.x, to.z, ray.x, ray.z) < SAME, fade = toward(ray.fade, same ? to.fade : 0, s * 1000 / (same && to.fade > ray.fade ? COMES : GOES));
    if (!same) { this.ray = fade > 0 ? { ...ray, fade } : to && { ...to, fade: 0 }; return this.drawn(); }
    const far = catFar(to.x, to.z, ray.x, ray.z), k = far > DRIFT * s ? DRIFT * s / far : 1;
    this.moving = k < 1;
    this.ray = { ...to, x: catLerp(ray.x, to.x, k), z: catLerp(ray.z, to.z, k), lean: toward(ray.lean, to.lean, TURN * s), wide: toward(ray.wide, to.wide, TURN * s), fade };
    return this.drawn();
  }
  private drawn(): CatRay | null { const { ray } = this, fade = inked(ray?.fade ?? 0); return ray && fade > 0 ? { ...ray, x: snap(ray.x), z: snap(ray.z), fade } : null; }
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
