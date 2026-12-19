/**
 * 실험실 — 시각에 따른 사무실의 빛(여러 모드가 같이 쓴다).
 *  - 주변광 · 하늘빛: 아침 → 낮 → 노을 → 밤.
 *  - 창으로 드는 햇빛 · 달빛: 창마다 바깥에서 안으로 비추는 스포트라이트(창틀 무늬). 해의 높이와 방향에 따라 바닥의 빛 조각이 움직인다.
 *    창은 많을 수 있고 빛은 넷뿐이라, 나와 가까운 창 넷을 고른다.
 *  - 모니터 불빛: 책상 · 모니터 가구 위의 푸른 점광원(나와 가까운 것부터). 밤에 더 또렷하다.
 *  - 형광등: 사무실 전체를 고르게 밝히는 빛(주변광만 — 내 둘레에만 놓이는 점광원을 쓰지 않는다). 세기 100% 면 조명이 없던
 *    원래 사무실의 색 그대로이고, 그동안은 창빛 · 모니터 불빛 · 화면 가장자리 어둡게(비네트) · 빛무리를 끈다.
 *    위쪽 줄에서 켜고 끄고 세기를 바꾼다(api.world).
 *
 * 시각은 무대의 것(api.world.hour)이다: setHour 는 무대의 시각을 바꾸고, update 는 위쪽 줄에서 바뀐 시각을 따라간다.
 */
import { LinearSRGBColorSpace } from 'three';
import type { PointLight, SpotLight } from 'three';
import type { OfficeProp, OfficeWallItem } from '../../../shared/officeLayout.ts';
import { OFFICE_FURNITURE } from '../../office/domain/officeFurniture.ts';
import type { LabApi } from '../stage/labTypes.ts';
import { windowCookie } from './labCookies.ts';

export interface LabSky {
  ambient: number;
  ambientColor: number;
  sky: number;
  skyColor: number;
  sun: number;
  sunColor: number;
  /** 해(달)의 높이(도). */
  elevation: number;
  /** -1(아침, 동쪽) ~ 1(저녁, 서쪽). */
  azimuth: number;
  monitors: number;
  night: number;
  clear: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function mixHex(a: number, b: number, t: number): number {
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t)), g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t)), bl = Math.round(lerp(a & 255, b & 255, t));
  return (r << 16) | (g << 8) | bl;
}

// 시각별 열쇠 그림(0~24시). 사이는 섞는다.
const KEYS: Array<[number, LabSky]> = [
  [0, { ambient: 0.11, ambientColor: 0x4a5a9a, sky: 0.03, skyColor: 0x3a4a8a, sun: 0.55, sunColor: 0x8fb0ff, elevation: 40, azimuth: 0.2, monitors: 1, night: 1, clear: 0x05070d }],
  [5, { ambient: 0.11, ambientColor: 0x4a5a9a, sky: 0.03, skyColor: 0x3a4a8a, sun: 0.45, sunColor: 0x8fb0ff, elevation: 30, azimuth: 0.6, monitors: 0.9, night: 1, clear: 0x05070d }],
  [6.5, { ambient: 0.32, ambientColor: 0xc9b6d8, sky: 0.1, skyColor: 0xffc6a0, sun: 1.0, sunColor: 0xffb98a, elevation: 9, azimuth: -0.95, monitors: 0.6, night: 0.5, clear: 0x1a1824 }],
  [9, { ambient: 0.72, ambientColor: 0xf2f0ff, sky: 0.12, skyColor: 0xdfe9ff, sun: 1.4, sunColor: 0xfff1d6, elevation: 35, azimuth: -0.55, monitors: 0.25, night: 0, clear: 0x0b0d14 }],
  [13, { ambient: 0.82, ambientColor: 0xffffff, sky: 0.14, skyColor: 0xe6eeff, sun: 1.6, sunColor: 0xfffaf0, elevation: 62, azimuth: 0, monitors: 0.2, night: 0, clear: 0x0b0d14 }],
  [16.5, { ambient: 0.7, ambientColor: 0xfff0dc, sky: 0.12, skyColor: 0xffe2c0, sun: 1.5, sunColor: 0xffdca8, elevation: 30, azimuth: 0.6, monitors: 0.3, night: 0, clear: 0x0b0d14 }],
  [18.3, { ambient: 0.42, ambientColor: 0xffb48a, sky: 0.16, skyColor: 0xff9a6a, sun: 1.8, sunColor: 0xff8a4a, elevation: 7, azimuth: 0.95, monitors: 0.6, night: 0.35, clear: 0x1c1018 }],
  [20, { ambient: 0.16, ambientColor: 0x5a62a8, sky: 0.05, skyColor: 0x4a5aa0, sun: 0.4, sunColor: 0x9ab0ff, elevation: 25, azimuth: -0.3, monitors: 1, night: 0.9, clear: 0x070912 }],
  [24, { ambient: 0.11, ambientColor: 0x4a5a9a, sky: 0.03, skyColor: 0x3a4a8a, sun: 0.55, sunColor: 0x8fb0ff, elevation: 40, azimuth: 0.2, monitors: 1, night: 1, clear: 0x05070d }],
];

export function labSkyAt(hour: number): LabSky {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1][0] <= h) i++;
  const [h0, a] = KEYS[i], [h1, b] = KEYS[i + 1];
  const t = h1 === h0 ? 0 : (h - h0) / (h1 - h0);
  return {
    ambient: lerp(a.ambient, b.ambient, t), ambientColor: mixHex(a.ambientColor, b.ambientColor, t),
    sky: lerp(a.sky, b.sky, t), skyColor: mixHex(a.skyColor, b.skyColor, t),
    sun: lerp(a.sun, b.sun, t), sunColor: mixHex(a.sunColor, b.sunColor, t),
    elevation: lerp(a.elevation, b.elevation, t), azimuth: lerp(a.azimuth, b.azimuth, t),
    monitors: lerp(a.monitors, b.monitors, t), night: lerp(a.night, b.night, t), clear: mixHex(a.clear, b.clear, t),
  };
}

interface Glow { x: number; z: number; y: number; color: number; power: number; reach: number; seed: number }

/** 형광등이 켜졌을 때 주변광의 색 — 흰빛(원래 사무실의 색 그대로). */
const FLUOR_COLOR = 0xffffff;
/** 화면 가장자리 어둡게의 기본값(불이 꺼져 있을 때). */
const VIGNETTE_DARK = 0.9;

/** 가구에서 빛나는 것들(모니터 · 음료 냉장고 · 커피 머신 · 복합기). */
export function labGlowsOf(props: readonly OfficeProp[]): Glow[] {
  const glows: Glow[] = [];
  props.forEach((prop, index) => {
    const t = OFFICE_FURNITURE[prop.kind];
    if (!t) return;
    const turned = prop.rot % 2 === 1, w = turned ? t.d : t.w, d = turned ? t.w : t.d;
    const x = prop.x + w / 2, z = prop.z + d / 2;
    const seed = (index * 9301 + 49297) % 233280 / 233280;
    if (prop.kind === 'desk') glows.push({ x, z, y: 1.45, color: 0x8fb6ff, power: 0.75, reach: 3.2, seed });
    else if (prop.kind === 'monitor') glows.push({ x, z, y: 1.5, color: 0x9fc0ff, power: 0.85, reach: 3.4, seed });
    else if (prop.kind === 'showcase') glows.push({ x, z, y: 1.3, color: 0xcfefff, power: 0.8, reach: 2.8, seed });
    else if (prop.kind === 'coffee') glows.push({ x, z, y: 0.9, color: 0xffa860, power: 0.9, reach: 1.6, seed });
    else if (prop.kind === 'printer') glows.push({ x, z, y: 0.9, color: 0x7dffb0, power: 0.6, reach: 1.4, seed });
  });
  return glows;
}

export interface LabAmbienceOptions {
  /** 창빛(기본 켬). */
  windows?: boolean;
  /** 모니터 불빛을 몇 개까지 쓸지(기본 8, 0 이면 끔). */
  glows?: number;
}

export class LabAmbience {
  private readonly windows: OfficeWallItem[];
  private readonly glows: Glow[];
  private readonly sunLights: SpotLight[] = [];
  private readonly glowLights: PointLight[] = [];
  /** 형광등이 켜진 정도(0~1) — 켜고 끌 때 깜빡이며 바뀐다. */
  private fluorOn = 0;
  private fluorFlick = 0;
  private readonly cookie = windowCookie();
  private readonly blindCookie = windowCookie(true);
  private hour = 13;
  private pick = 0;
  private chosenWindows: OfficeWallItem[] = [];
  private chosenGlows: Glow[] = [];
  /** 모니터 불빛의 배율(모드가 끄고 켠다 — 정전 등). */
  glowScale = 1;
  /** 창빛의 배율. */
  sunScale = 1;
  sky: LabSky = labSkyAt(13);

  constructor(private readonly api: LabApi, options: LabAmbienceOptions = {}) {
    this.windows = options.windows === false ? [] : api.layout.wallItems.filter((item) => item.kind === 'window' || item.kind === 'terrace');
    this.glows = labGlowsOf(api.layout.props);
    if (this.windows.length) for (let i = 0; i < 4; i++) {
      const spot = api.lights.spot({ shadow: false, intensity: 0, decay: 0, distance: 0, penumbra: 0.15, map: this.cookie });
      if (spot) this.sunLights.push(spot);
    }
    this.fluorOn = api.world.lightsOn ? 1 : 0;
    const glowCount = Math.min(options.glows ?? 8, this.glows.length);
    for (let i = 0; i < glowCount; i++) {
      const point = api.lights.point({ intensity: 0 });
      if (point) this.glowLights.push(point);
    }
    this.apply(api.world.hour);
  }

  /** 시각을 바꾼다(무대의 시각도 — 위쪽 줄에 보인다). */
  setHour(hour: number): void {
    this.api.setHour(hour);
    this.apply(this.api.world.hour);
  }

  private apply(hour: number): void {
    this.hour = hour;
    this.sky = labSkyAt(hour);
    const api = this.api, sky = this.sky;
    api.setClearColor(sky.clear);
    this.applyAir();
  }

  /** 형광등이 방을 채운 정도(0~1). 1 이면 창빛 · 모니터 불빛 · 비네트 · 빛무리가 모두 빠진다. */
  private get fluorFill(): number {
    return Math.min(1, this.fluorOn * this.api.world.lightLevel);
  }

  /**
   * 주변광과 밤의 푸른 기. 형광등이 켜져 있으면(세기 1) 방 전체가 평소 사무실 밝기(빛 1.0 — 그림의 색 그대로)가 된다: 고르게 밝으면
   * 명암 단의 경계가 생기지 않아 점 섞기 무늬도 생기지 않는다. 세기를 넘기면 더 밝게, 줄이면 바깥 빛 쪽으로 어두워진다.
   */
  private applyAir(): void {
    const api = this.api, sky = this.sky, fl = this.fluorOn * api.world.lightLevel, on = this.fluorFill;
    const lit = on + Math.max(0, fl - 1) * 0.5;
    const ambient = sky.ambient * (1 - on) + lit;
    const tint = ambient > 0 ? Math.min(1, lit / ambient) : 0;
    api.lights.setAmbient(mixHex(sky.ambientColor, FLUOR_COLOR, tint), ambient);
    api.lights.setSky(sky.skyColor, 0x2a2420, sky.sky * (1 - on));
    const blue = sky.night * (1 - on);
    // 번짐(밝은 것 둘레의 빛무리)과 화면 가장자리 어둡게는 어두울 때의 것 — 불이 켜져 있으면 원래 사무실처럼 둘 다 없다.
    api.post.bloom = lerp(0.25 * (1 - on), 1.1, blue);
    api.post.vignette = VIGNETTE_DARK * (1 - on);
    api.post.threshold = lerp(0.85, 0.45, blue);
    api.post.lift = [lerp(0, 0.012, blue), lerp(0, 0.016, blue), lerp(0, 0.04, blue)];
  }

  get hourNow(): number { return this.hour; }

  update(dt: number, time: number): void {
    // 위쪽 줄에서 시각을 바꿨으면 따라간다.
    if (this.api.world.hour !== this.hour) this.apply(this.api.world.hour);
    this.pick -= dt;
    const me = this.api.me.walker;
    if (this.pick <= 0) {
      this.pick = 0.5;
      const near = (x: number, z: number) => (x - me.x) ** 2 + (z - me.z) ** 2;
      this.chosenWindows = [...this.windows].sort((a, b) => near(...mid(a)) - near(...mid(b))).slice(0, this.sunLights.length);
      this.chosenGlows = [...this.glows].sort((a, b) => near(a.x, a.z) - near(b.x, b.z)).slice(0, this.glowLights.length);
    }
    // 형광등: 켜질 때는 두어 번 깜빡이다 켜지고, 끌 때는 바로 꺼진다.
    const want = this.api.world.lightsOn ? 1 : 0;
    if (want === 0) { this.fluorOn = 0; this.fluorFlick = 0; }
    else if (this.fluorOn < 1) {
      this.fluorFlick += dt;
      const f = this.fluorFlick;
      this.fluorOn = this.api.reduce || f > 0.42 ? 1 : (f < 0.06 || (f > 0.16 && f < 0.22)) ? 0.85 : 0.08;
    }
    this.applyAir();
    // 창빛 · 모니터 불빛은 나와 가까운 몇 곳에만 놓이므로, 불이 켜진 사무실에서는 빼야 방 전체가 고르게 보인다.
    const dark = 1 - this.fluorFill;
    const sky = this.sky;
    const elev = Math.max(4, sky.elevation) * Math.PI / 180;
    this.sunLights.forEach((spot, i) => {
      const item = this.chosenWindows[i];
      if (!item) { spot.intensity = 0; return; }
      const [cx, cz] = mid(item);
      const out = outward(item.side), along: [number, number] = [-out[1], out[0]];
      const height = (item.y0 + item.y1) / 2;
      const back = 6;
      // 해가 옆으로 기울면 빛 조각도 비스듬히 들어온다.
      const slide = sky.azimuth * 3;
      const rise = back * Math.tan(elev);
      spot.position.set(cx + out[0] * back + along[0] * slide, height + rise, cz + out[1] * back + along[1] * slide);
      const reach = (height + 0.2) / Math.tan(elev);
      spot.target.position.set(cx - out[0] * reach - along[0] * slide * 0.4, 0, cz - out[1] * reach - along[1] * slide * 0.4);
      const width = Math.abs(item.to - item.from), tall = Math.max(0.6, item.y1 - item.y0);
      const dist = spot.position.distanceTo(spot.target.position);
      spot.angle = Math.min(1.2, Math.atan((Math.max(width, tall) * 0.62) / Math.max(1, dist - reach * 0.2)));
      spot.map = item.blind ? this.blindCookie : this.cookie;
      spot.color.setHex(sky.sunColor, LinearSRGBColorSpace);
      spot.intensity = sky.sun * Math.PI * this.sunScale * dark;
    });
    this.glowLights.forEach((point, i) => {
      const glow = this.chosenGlows[i];
      if (!glow) { point.intensity = 0; return; }
      point.position.set(glow.x, glow.y, glow.z);
      const flicker = 0.92 + 0.08 * Math.sin(time * (3 + glow.seed * 5) + glow.seed * 40);
      const on = glow.seed < 0.15 + sky.monitors * 0.8 ? 1 : 0;
      point.color.setHex(glow.color, LinearSRGBColorSpace);
      point.distance = glow.reach;
      point.decay = 1.5;
      // 형광등 아래에서는 모니터 불빛이 티 나지 않는다.
      point.intensity = glow.power * flicker * on * lerp(0.35, 1, sky.monitors) * this.glowScale * dark;
    });
  }

  dispose(): void {
    for (const light of this.sunLights) this.api.lights.release(light);
    for (const light of this.glowLights) this.api.lights.release(light);
    this.cookie.dispose(); this.blindCookie.dispose();
  }
}

function mid(item: OfficeWallItem): [number, number] {
  const c = (item.from + item.to) / 2;
  return item.side === 'N' || item.side === 'S' ? [c, item.line] : [item.line, c];
}

/** 방에서 본 벽의 바깥쪽(x, z). */
function outward(side: OfficeWallItem['side']): [number, number] {
  return side === 'N' ? [0, -1] : side === 'S' ? [0, 1] : side === 'W' ? [-1, 0] : [1, 0];
}
