/**
 * 실험실 — 빛 묶음. three 는 빛의 개수가 바뀌면 재질을 모두 다시 짓는다(잠깐 멈춘다). 그래서 빛은 처음에 정해 둔 수만큼 만들어
 * 두고, 모드가 빌려 쓰고 돌려준다. 쓰지 않는 빛은 세기 0 · 그림자 그리기 멈춤으로 둔다.
 *
 * 색은 사무실처럼 적은 값 그대로 쓴다(officeColor 와 같이 변환하지 않는다). 세기의 눈금: 주변광 1 = 빛 없는 그림과 같은 밝기,
 * 점광원 · 스포트라이트는 한 칸 떨어진 곳에서 세기 ÷ π 만큼 밝힌다(decay 가 0 이면 거리와 상관없이).
 *
 *  - 그림자를 드리우는 스포트라이트 3(손전등 · 프로젝터 · 무대 조명)
 *  - 그림자 없는 스포트라이트 4(창으로 드는 햇빛 · 달빛 — 창틀 무늬를 비추는 '쿠키' 그림을 달 수 있다)
 *  - 그림자 없는 점광원 22(형광등 · 모니터 · 스탠드 · 불꽃 · 레이저 점)
 *  - 그림자를 드리우는 점광원 1(폭발 · 라이터)
 *  - 주변광 · 하늘빛(밤이면 거의 0)
 */
import { AmbientLight, DataTexture, Group, HemisphereLight, LinearSRGBColorSpace, Object3D, PointLight, SpotLight } from 'three';
import type { Texture } from 'three';

// 쿠키(비추는 무늬)를 단 스포트라이트의 수가 바뀌어도 재질을 다시 짓는다. 그래서 스포트라이트는 늘 무늬를 달고 있다 — 쓰지 않을 때는 흰 무늬.
// 그림 칸(텍스처 단위)은 16개가 한도라: 재질 그림 1 + 노멀 1 + 스포트 그림자 3 + 점광원 그림자 1 + 무늬 7 = 13.
const WHITE_COOKIE = (() => { const t = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; })();

export const LAB_SHADOW_SPOTS = 3;
export const LAB_PLAIN_SPOTS = 4;
export const LAB_PLAIN_POINTS = 22;

export interface LabSpotOptions {
  shadow?: boolean;
  color?: number;
  intensity?: number;
  distance?: number;
  angle?: number;
  penumbra?: number;
  decay?: number;
  map?: Texture | null;
}

export interface LabPointOptions {
  shadow?: boolean;
  color?: number;
  intensity?: number;
  distance?: number;
  decay?: number;
}

export class LabLights {
  readonly group = new Group();
  readonly ambient = new AmbientLight(0xffffff, Math.PI);
  readonly hemi = new HemisphereLight(0xbfd4ff, 0x40362e, 0);
  private readonly shadowSpots: SpotLight[] = [];
  private readonly plainSpots: SpotLight[] = [];
  private readonly points: PointLight[] = [];
  private readonly shadowPoint: PointLight;
  private readonly busy = new Set<SpotLight | PointLight>();

  constructor(shadowSize = 1024) {
    this.group.add(this.ambient, this.hemi);
    for (let i = 0; i < LAB_SHADOW_SPOTS; i++) {
      const spot = this.makeSpot(true, shadowSize);
      this.shadowSpots.push(spot);
    }
    for (let i = 0; i < LAB_PLAIN_SPOTS; i++) this.plainSpots.push(this.makeSpot(false, shadowSize));
    for (let i = 0; i < LAB_PLAIN_POINTS; i++) {
      const point = new PointLight(0xffffff, 0, 6, 1.6);
      point.castShadow = false;
      this.points.push(point);
      this.group.add(point);
    }
    this.shadowPoint = new PointLight(0xffffff, 0, 8, 1.6);
    this.shadowPoint.castShadow = true;
    this.shadowPoint.shadow.mapSize.set(512, 512);
    this.shadowPoint.shadow.bias = -0.002;
    this.shadowPoint.shadow.camera.near = 0.1;
    this.shadowPoint.shadow.autoUpdate = false;
    // 그림자 그림을 한 번은 만들어 둔다(빈 그림을 그림자 칸에 물리면 그리기가 실패할 수 있다).
    this.shadowPoint.shadow.needsUpdate = true;
    this.group.add(this.shadowPoint);
  }

  private makeSpot(shadow: boolean, size: number): SpotLight {
    const spot = new SpotLight(0xffffff, 0, 12, Math.PI / 6, 0.4, 1.4);
    spot.castShadow = shadow;
    if (shadow) {
      spot.shadow.mapSize.set(size, size);
      spot.shadow.bias = -0.0008;
      spot.shadow.normalBias = 0.02;
      spot.shadow.camera.near = 0.15;
      spot.shadow.autoUpdate = false;
      spot.shadow.needsUpdate = true;
    }
    spot.map = WHITE_COOKIE;
    const target = new Object3D();
    spot.target = target;
    this.group.add(spot, target);
    return spot;
  }

  /** 스포트라이트를 빌린다. 남은 것이 없으면 null. 위치는 spot.position, 비추는 곳은 spot.target.position. */
  spot(options: LabSpotOptions = {}): SpotLight | null {
    const pool = options.shadow === false ? this.plainSpots : this.shadowSpots;
    const spot = pool.find((one) => !this.busy.has(one)) ?? null;
    if (!spot) return null;
    this.busy.add(spot);
    spot.color.setHex(options.color ?? 0xffffff, LinearSRGBColorSpace);
    spot.intensity = options.intensity ?? 20;
    spot.distance = options.distance ?? 12;
    spot.angle = options.angle ?? Math.PI / 6;
    spot.penumbra = options.penumbra ?? 0.4;
    spot.decay = options.decay ?? 1.4;
    spot.map = options.map ?? WHITE_COOKIE;
    if (spot.castShadow) { spot.shadow.autoUpdate = true; spot.shadow.needsUpdate = true; }
    return spot;
  }

  /** 점광원을 빌린다(그림자는 하나뿐). */
  point(options: LabPointOptions = {}): PointLight | null {
    const point = options.shadow ? (this.busy.has(this.shadowPoint) ? null : this.shadowPoint) : this.points.find((one) => !this.busy.has(one)) ?? null;
    if (!point) return null;
    this.busy.add(point);
    point.color.setHex(options.color ?? 0xffffff, LinearSRGBColorSpace);
    point.intensity = options.intensity ?? 6;
    point.distance = options.distance ?? 6;
    point.decay = options.decay ?? 1.6;
    if (point.castShadow) { point.shadow.autoUpdate = true; point.shadow.needsUpdate = true; }
    return point;
  }

  /** 빌린 빛을 돌려준다(끈다). */
  release(light: SpotLight | PointLight | null | undefined): void {
    if (!light || !this.busy.delete(light)) return;
    light.intensity = 0;
    if ((light as SpotLight).isSpotLight) (light as SpotLight).map = WHITE_COOKIE;
    if (light.castShadow) light.shadow.autoUpdate = false;
  }

  /** 모두 돌려준다(모드를 바꿀 때). */
  releaseAll(): void {
    for (const light of [...this.busy]) this.release(light);
  }

  /** 주변광(밤의 어둠). level 1 = 빛을 받지 않는 그림과 같은 밝기. */
  setAmbient(color: number, level: number): void {
    this.ambient.color.setHex(color, LinearSRGBColorSpace);
    this.ambient.intensity = Math.max(0, level) * Math.PI;
  }

  setSky(sky: number, ground: number, level: number): void {
    this.hemi.color.setHex(sky, LinearSRGBColorSpace); this.hemi.groundColor.setHex(ground, LinearSRGBColorSpace);
    this.hemi.intensity = Math.max(0, level) * Math.PI;
  }

  dispose(): void {
    for (const light of [...this.shadowSpots, ...this.plainSpots, this.shadowPoint]) light.shadow.dispose();
    for (const light of [...this.shadowSpots, ...this.plainSpots, ...this.points, this.shadowPoint]) light.dispose();
    this.ambient.dispose(); this.hemi.dispose();
  }
}
