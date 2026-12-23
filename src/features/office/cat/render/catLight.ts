/**
 * 고양이가 받는 빛 — 불 꺼진 방의 눈빛과 물빛, 테라스의 밤 · 노을 · 벽등 · 볕. three 도 DOM 도 없다.
 *
 * 또렷한 층(render/officeDeskFine.ts)은 테라스의 빛 셰이더(OfficeTerrace.ts 의 figure)를 지나지 않는다. 그래서 그 식을 고양이가 앉은 자리에서 한 번
 * 셈해 재질의 색에 곱하고 더한다. 숫자는 terraceLight.ts 의 TERRACE_FIGURE 하나를 둘이 같이 쓴다. 해 그림자는 받지 않는다.
 * 방의 어둠은 책상 소품과 같은 길(OfficeLighting 의 dim)로 곱해지고, 눈빛 · 물빛은 그 뒤에 따로 얹는다.
 */
import { TERRACE_FIGURE, TERRACE_LAMP_Y } from '../../render/terraceLight.ts';

export type CatRgb = readonly [number, number, number];

/** 한쪽에서 오는 빛(shineCat). dir 은 화면의 오른쪽 · 위 · 보는 사람 쪽. */
export interface CatRim { id: string; dir: CatRgb; color: CatRgb; power: number; from: number; gain: number }

export interface CatLook {
  /** 고른 색에 곱하고 더하는 값. */
  mul: CatRgb; add: CatRgb;
  /** 어둠 위에 따로 얹는 층의 세기(0 이면 얹지 않는다)와, 거기에 눈빛이 드는가, 한쪽에서 드는 빛. */
  glow: number; eyes: boolean; rim: CatRim | null;
}
export const CAT_PLAIN: CatLook = { mul: [1, 1, 1], add: [0, 0, 0], glow: 0, eyes: false, rim: null };

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const each = (make: (i: 0 | 1 | 2) => number): CatRgb => [make(0), make(1), make(2)];

/** 불 꺼진 방에서 눈이 반짝이기 시작하는 밝기와, 다 켜지는 데 드는 폭. */
const DARK = { from: 0.85, wide: 0.4 } as const;
/** 물빛이 닿는 거리(칸)와 그 빛(시안 out.js 의 WATER). */
export const CAT_WATER_REACH = 3;
const WATER = { color: [58, 176, 200], power: 1, from: 0.02, gain: 4.4 } as const;

/**
 * 방의 빛. dim 은 방의 밝기(1 이 켜진 방), water 는 고양이에게서 수조가 있는 쪽(화면의 오른쪽 · 보는 사람 쪽 — 길이는 상관없다)이고 세 칸 밖이면 null.
 * 켜진 방이면 아무것도 바꾸지 않는다.
 */
export function catRoomLook(dim: number, water: { x: number; z: number } | null): CatLook {
  const glow = Math.round(clamp((DARK.from - dim) / DARK.wide, 0, 1) * 20) / 20;
  if (glow === 0) return CAT_PLAIN;
  if (!water) return { ...CAT_PLAIN, glow, eyes: true };
  // 여덟 쪽으로 끊는다: 쪽마다 그림이 하나씩이다.
  const n = ((Math.round(Math.atan2(water.x, water.z) / (Math.PI / 4)) % 8) + 8) % 8, turn = n * (Math.PI / 4);
  return { ...CAT_PLAIN, glow, eyes: true, rim: { id: `w${n}`, dir: [0.1 + Math.sin(turn) * 0.62, 0.62, Math.cos(turn) * 0.62], ...WATER } };
}

/** 테라스의 빛깔: 밤 · 노을 · 흐림(0~1, terraceSky.js 의 districtLight)과, 해 · 달빛의 세기와 빛깔(0~1). */
export interface CatSky { n: number; dusk: number; over: number; sun: number; sunColor: CatRgb }
// 시안 out.js 의 NIGHT · DUSK.
const NIGHT: CatRim = { id: 'night', dir: [0, 0.6, -0.7], color: [96, 78, 150], power: 0.9, from: 0.05, gain: 4 };
const DUSK: CatRim = { id: 'dusk', dir: [0.1, 0.78, -0.5], color: [150, 84, 34], power: 1, from: 0.1, gain: 4 };

/** 벽등이 이 자리에 주는 세기(0~1): 북쪽 벽(wallZ)에 4칸마다 선 등 가운데 가까운 셋. 셰이더의 tlBand 처럼 다섯 단으로 끊는다. */
function lampAt(at: { x: number; y: number; z: number }, wallZ: number, power: number): number {
  const { lamp } = TERRACE_FIGURE, lx = at.x - ((((at.x + 2) % 4) + 4) % 4 - 2);
  let f = 0;
  for (let k = -1; k <= 1; k++) { const g = clamp((lamp.far - Math.hypot(at.x - (lx + k * 4), at.y - TERRACE_LAMP_Y, at.z - (wallZ + 0.2))) / lamp.wide, 0, 1); f += g * g; }
  const lit = Math.min(f, 1) * lamp.power * power * Math.max(...lamp.color);
  return lit < 1e-4 ? 0 : (Math.floor(Math.sqrt(lit) * lamp.bands + 0.5) / lamp.bands) ** 2;
}

/** 테라스의 그 자리에 선 것이 받는 빛. 셰이더와 같은 차례로 셈한다: 색 x 곱 + 더하기. wallZ 는 그 줄의 북쪽 벽. */
export function catTerraceLook(at: { x: number; y: number; z: number }, wallZ: number, sky: CatSky): CatLook {
  const { night, lift, over, overcast, dusk, lamp, sunlit, sunColor } = TERRACE_FIGURE;
  const power = clamp(sky.n * lamp.night + sky.dusk * lamp.dusk + sky.over * lamp.over, 0, 1), lit = lampAt(at, wallZ, power);
  const air = each((i) => mix(1, over[i], sky.over * overcast) * (1 + dusk[i] * sky.dusk)), day = each((i) => mix(1, sunlit + sunColor * sky.sunColor[i], sky.sun));
  const mul = each((i) => (mix(1, night[i], sky.n) * air[i] + lit * lamp.color[i]) * day[i]), add = each((i) => lift[i] * sky.n * air[i] * day[i]);
  // 밤에는 눈이 반짝이고 등줄기에 보랏빛이, 노을에는 주황빛이 든다.
  const [glow, rim] = sky.n > 0.35 ? [sky.n, NIGHT] : sky.dusk > 0.25 ? [sky.dusk, DUSK] : [0, null];
  return { mul, add, glow: Math.round(glow * 20) / 20, eyes: rim === NIGHT, rim };
}

/** 고양이가 선 줄에서 북쪽으로 같은 공간이 끝나는 줄(테라스의 북쪽 벽). */
export function catWallLine(space: (x: number, z: number) => number, x: number, z: number): number {
  const here = space(x, z);
  let row = Math.floor(z);
  for (let i = 0; i < 64 && space(x, row - 0.5) === here; i++) row--;
  return row;
}
