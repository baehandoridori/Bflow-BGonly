/**
 * 사무실 불을 끈 실내의 빛(v1.172.0) — 시각에 따른 바깥빛, 빛나는 가구, 손전등이 비추는 쪽. 그림 엔진(three)도 DOM 도 모른다.
 *
 * 밤 사무실 실험실(src/features/office-lab/modes/labAmbience.ts)의 값을 그대로 옮겨 왔다 — 한솔이 실험실에서 보고 고른 빛이다.
 * 시각은 사무실의 시각(테라스 날씨 창 — 서울 현재 시각이거나 한솔이 고정한 시각)이고, 날씨가 흐리거나 비가 오면 창빛이 약해진다.
 */
import type { OfficeProp } from '../../../shared/officeLayout.ts';
import { OFFICE_DEED } from '../../../shared/officeDeed.ts';
import { officeFurniture } from './officeFurniture.ts';

export interface OfficeLightSky {
  /** 주변광의 세기(1 = 빛 없는 그림과 같은 밝기)와 색. */
  ambient: number;
  ambientColor: number;
  /** 하늘빛(위에서 오는 은은한 빛). */
  sky: number;
  skyColor: number;
  /** 창으로 드는 해(달)빛의 세기와 색. */
  sun: number;
  sunColor: number;
  /** 해(달)의 높이(도). */
  elevation: number;
  /** -1(아침, 동쪽) ~ 1(저녁, 서쪽). */
  azimuth: number;
  /** 모니터가 켜져 있는 정도(밤일수록 많다). */
  monitors: number;
  /** 밤의 정도(0~1) — 어두운 곳의 푸른 기. */
  night: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export function officeMixHex(a: number, b: number, t: number): number {
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t)), g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t)), bl = Math.round(lerp(a & 255, b & 255, t));
  return (r << 16) | (g << 8) | bl;
}

// 시각별 열쇠 그림(0~24시). 사이는 섞는다. 실험실과 같은 값이다.
const KEYS: ReadonlyArray<readonly [number, OfficeLightSky]> = [
  [0, { ambient: 0.11, ambientColor: 0x4a5a9a, sky: 0.03, skyColor: 0x3a4a8a, sun: 0.55, sunColor: 0x8fb0ff, elevation: 40, azimuth: 0.2, monitors: 1, night: 1 }],
  [5, { ambient: 0.11, ambientColor: 0x4a5a9a, sky: 0.03, skyColor: 0x3a4a8a, sun: 0.45, sunColor: 0x8fb0ff, elevation: 30, azimuth: 0.6, monitors: 0.9, night: 1 }],
  [6.5, { ambient: 0.32, ambientColor: 0xc9b6d8, sky: 0.1, skyColor: 0xffc6a0, sun: 1.0, sunColor: 0xffb98a, elevation: 9, azimuth: -0.95, monitors: 0.6, night: 0.5 }],
  [9, { ambient: 0.72, ambientColor: 0xf2f0ff, sky: 0.12, skyColor: 0xdfe9ff, sun: 1.4, sunColor: 0xfff1d6, elevation: 35, azimuth: -0.55, monitors: 0.25, night: 0 }],
  [13, { ambient: 0.82, ambientColor: 0xffffff, sky: 0.14, skyColor: 0xe6eeff, sun: 1.6, sunColor: 0xfffaf0, elevation: 62, azimuth: 0, monitors: 0.2, night: 0 }],
  [16.5, { ambient: 0.7, ambientColor: 0xfff0dc, sky: 0.12, skyColor: 0xffe2c0, sun: 1.5, sunColor: 0xffdca8, elevation: 30, azimuth: 0.6, monitors: 0.3, night: 0 }],
  [18.3, { ambient: 0.42, ambientColor: 0xffb48a, sky: 0.16, skyColor: 0xff9a6a, sun: 1.8, sunColor: 0xff8a4a, elevation: 7, azimuth: 0.95, monitors: 0.6, night: 0.35 }],
  [20, { ambient: 0.16, ambientColor: 0x5a62a8, sky: 0.05, skyColor: 0x4a5aa0, sun: 0.4, sunColor: 0x9ab0ff, elevation: 25, azimuth: -0.3, monitors: 1, night: 0.9 }],
  [24, { ambient: 0.11, ambientColor: 0x4a5a9a, sky: 0.03, skyColor: 0x3a4a8a, sun: 0.55, sunColor: 0x8fb0ff, elevation: 40, azimuth: 0.2, monitors: 1, night: 1 }],
];

/** 이 시각(0~24, 넘거나 모자라면 돌려 맞춘다)의 바깥빛. */
export function officeLightSkyAt(hour: number): OfficeLightSky {
  const h = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 13;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1][0] <= h) i++;
  const [h0, a] = KEYS[i], [h1, b] = KEYS[i + 1];
  const t = h1 === h0 ? 0 : (h - h0) / (h1 - h0);
  return {
    ambient: lerp(a.ambient, b.ambient, t), ambientColor: officeMixHex(a.ambientColor, b.ambientColor, t),
    sky: lerp(a.sky, b.sky, t), skyColor: officeMixHex(a.skyColor, b.skyColor, t),
    sun: lerp(a.sun, b.sun, t), sunColor: officeMixHex(a.sunColor, b.sunColor, t),
    elevation: lerp(a.elevation, b.elevation, t), azimuth: lerp(a.azimuth, b.azimuth, t),
    monitors: lerp(a.monitors, b.monitors, t), night: lerp(a.night, b.night, t),
  };
}

/** 날씨가 창빛 · 주변광에 곱하는 값. 흐리고 비 오는 날은 해가 약하고 방도 조금 어둡다. 모르는 날씨는 맑음이다. */
export function officeLightWeather(weather: string): { sun: number; ambient: number } {
  if (weather === 'cloud' || weather === 'fog') return { sun: 0.45, ambient: 0.85 };
  if (weather === 'rain' || weather === 'storm') return { sun: 0.3, ambient: 0.75 };
  if (weather === 'snow') return { sun: 0.55, ambient: 0.95 };
  return { sun: 1, ambient: 1 };
}

/** 사무실의 시각(분, 0~1439)과 날씨로 본 바깥빛. */
export function officeLightOutside(minutes: number, weather: string): OfficeLightSky {
  const sky = officeLightSkyAt(minutes / 60), dim = officeLightWeather(weather);
  return { ...sky, sun: sky.sun * dim.sun, ambient: sky.ambient * dim.ambient };
}

/** 가구에서 빛나는 것 하나(모니터 · 음료 냉장고 · 커피 머신 · 복합기 · 수족관). */
export interface OfficeGlow { x: number; z: number; y: number; color: number; power: number; reach: number; seed: number }

export function officeLightGlows(props: readonly OfficeProp[]): OfficeGlow[] {
  const glows: OfficeGlow[] = [];
  props.forEach((prop, index) => {
    const t = officeFurniture(prop.kind);
    if (!t) return;
    const turned = prop.rot % 2 === 1, w = turned ? t.d : t.w, d = turned ? t.w : t.d;
    const x = prop.x + w / 2, z = prop.z + d / 2;
    const seed = (index * 9301 + 49297) % 233280 / 233280;
    if (prop.kind === 'desk') glows.push({ x, z, y: 1.45, color: 0x8fb6ff, power: 0.75, reach: 3.2, seed });
    else if (prop.kind === 'monitor') glows.push({ x, z, y: 1.5, color: 0x9fc0ff, power: 0.85, reach: 3.4, seed });
    else if (prop.kind === 'showcase') glows.push({ x, z, y: 1.3, color: 0xcfefff, power: 0.8, reach: 2.8, seed });
    else if (prop.kind === 'coffee') glows.push({ x, z, y: 0.9, color: 0xffa860, power: 0.9, reach: 1.6, seed });
    else if (prop.kind === 'printer') glows.push({ x, z, y: 0.9, color: 0x7dffb0, power: 0.6, reach: 1.4, seed });
    // 수조등은 사무실 불이 꺼져도 늘 켜져 있다. 기존 광원 수 한도 안에서 가장 가까운 것부터 쓴다.
    else if (prop.kind === 'aquarium') glows.push({ x, z, y: 1.35, color: 0x66d9f5, power: 1.25, reach: 2.9, seed: 0 });
  });
  return glows;
}

/** 이 시각에 그 모니터가 켜져 있나(밤일수록 많이 켜져 있다 — 늘 같은 것이 켜진다). */
export const officeGlowOn = (glow: OfficeGlow, sky: OfficeLightSky): boolean => glow.seed < 0.15 + sky.monitors * 0.8;

// ─── 손전등이 비추는 쪽 ───

/**
 * 손전등을 쓸 수 있나(v1.173.2 — 한솔 2026-12-21 "구현만 하고 꺼 둬. 아무도 못 쓰게"). 거짓이면 아무도 손전등을 켜지 못한다: 불이 꺼져도
 * 내 손전등은 켜지지 않고(toggleHand 도 아무것도 하지 않는다), 남의 손전등도 그리지 않는다(옛 앱이 켜 두었다고 알려 와도). 불이 꺼질 때와
 * 새로 온 사람에게는 '꺼짐'(h, o 0)을 알린다 — 옛 앱(v1.172.0~v1.173.1)은 들은 적 없는 사람의 손전등을 켜진 것으로 그리기 때문이다.
 * 다시 열 때는 이것만 참으로 바꾸고, 켜고 끄는 단추 · 키를 달 때는 toggleHand 만 부른다.
 */
export const OFFICE_HAND_ON: boolean = false;

/** 세계의 방향(x, z)을 16방위로. 0 이 북(-z), 시계 방향(동 = 4, 남 = 8, 서 = 12). 길이가 0 이면 null. */
export function officeHandAim(dx: number, dz: number): number | null {
  if (!Number.isFinite(dx) || !Number.isFinite(dz) || Math.hypot(dx, dz) < 1e-6) return null;
  const angle = Math.atan2(dx, -dz);
  const step = (Math.PI * 2) / OFFICE_DEED.aims;
  return ((Math.round(angle / step) % OFFICE_DEED.aims) + OFFICE_DEED.aims) % OFFICE_DEED.aims;
}

/** 16방위 하나의 세계 방향(길이 1). */
export function officeHandAimVec(index: number): [number, number] {
  const angle = (index * Math.PI * 2) / OFFICE_DEED.aims;
  return [Math.sin(angle) + 0, -Math.cos(angle) + 0];
}

/** 보는 쪽(D 남 · U 북 · L 서 · R 동)의 16방위 — 비추는 쪽을 들은 적이 없는 사람(옛 앱 포함)은 보는 쪽을 비춘다. */
export function officeFacingAim(dir: 'D' | 'U' | 'L' | 'R'): number {
  return dir === 'U' ? 0 : dir === 'R' ? 4 : dir === 'D' ? 8 : 12;
}

// ─── 이 PC 에 기억하는 것 ───

/**
 * 도트 명암(빛을 몇 단으로 끊을지 · 단 사이를 점으로 얼마나 섞을지). 기본은 명암 단 7 · 점 섞기 0.20(한솔 2026-12-19).
 * 한솔 계정의 설정 '실험 › 밤 사무실'이 적는 열쇠를 같이 읽는다 — 거기서 고친 값이 이 PC 의 사무실에도 그대로 보인다.
 */
export const OFFICE_LIGHT_LOOK = { bands: 7, dither: 0.2, bandsMax: 12, ditherMax: 1.5 } as const;
const LOOK_KEY = 'bflow.officeLab.look.v3';

export function officeLightLook(storage: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): { bands: number; dither: number } {
  const out = { bands: OFFICE_LIGHT_LOOK.bands as number, dither: OFFICE_LIGHT_LOOK.dither as number };
  try {
    const raw = JSON.parse(storage?.getItem(LOOK_KEY) ?? 'null') as { bands?: unknown; dither?: unknown } | null;
    if (raw && typeof raw === 'object') {
      if (typeof raw.bands === 'number' && Number.isFinite(raw.bands)) out.bands = Math.round(Math.min(OFFICE_LIGHT_LOOK.bandsMax, Math.max(0, raw.bands)));
      if (typeof raw.dither === 'number' && Number.isFinite(raw.dither)) out.dither = Math.min(OFFICE_LIGHT_LOOK.ditherMax, Math.max(0, raw.dither));
    }
  } catch { /* 못 읽으면 기본값 */ }
  return out;
}

/**
 * '조명 효과'(불 끈 사무실의 그림자 · 손전등 빛)를 이 PC 에서 볼지. 끄면 불이 꺼져도 어둡게만 보인다(느린 PC). 기본은 켬.
 * 화면이 느려서 저절로 끈 것도 여기 적는다 — 다시 켜면 다시 본다.
 */
const FX_KEY = 'bflow.office.lightFx.v1';
export function officeLightFxOn(storage: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): boolean {
  try { return storage?.getItem(FX_KEY) !== 'off'; } catch { return true; }
}
export function saveOfficeLightFx(on: boolean, storage: Pick<Storage, 'setItem' | 'removeItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): void {
  try { if (on) storage?.removeItem(FX_KEY); else storage?.setItem(FX_KEY, 'off'); } catch { /* 못 적어도 이번 화면은 그대로 */ }
}
