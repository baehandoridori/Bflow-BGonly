/**
 * 사무실 불을 끈 실내(v1.172.0)의 빛 묶음 — 밤 사무실 실험실(office-lab/stage/labLights.ts)에서 옮겨 와 사무실에 맞게 줄였다.
 *
 * three 는 빛의 개수가 바뀌면 재질을 모두 다시 짓는다(잠깐 멈춘다). 그래서 빛은 처음에 정해 둔 수만큼 만들어 두고 쓰지 않는 빛은 세기 0 ·
 * 그림자 그리기 멈춤으로 둔다. 색은 사무실처럼 적은 값 그대로 쓴다. 세기의 눈금: 주변광 1 = 빛 없는 그림과 같은 밝기, 점광원 · 스포트라이트는
 * 한 칸 떨어진 곳에서 세기 ÷ π 만큼 밝힌다(decay 가 0 이면 거리와 상관없이).
 *
 *  - 손전등 기능을 꺼 둔 빌드에서는 아래의 손전등 전용 광원 5개를 처음부터 만들지 않는다.
 *  - 그림자를 드리우는 스포트라이트 3: 손전등(나와 가까운 사람부터)
 *  - 그림자 없는 스포트라이트 6: 창으로 드는 햇빛 · 달빛 4(창틀 무늬) + 그다음 손전등 2
 *  - 그림자 없는 점광원 10: 모니터 · 냉장고 · 커피 머신 · 복합기 · 담뱃불
 *  - 주변광 · 하늘빛
 *
 * 그림 칸(텍스처 단위)은 16개가 한도다: 재질 그림 1 + 노멀 1 + 스포트 그림자 3 + 스포트 무늬 9 = 14.
 */
import { AmbientLight, DataTexture, Group, HemisphereLight, Object3D, PointLight, SpotLight } from 'three';
import { officeColor } from '../officeColor.ts';
import type { Texture } from 'three';

// 무늬를 단 스포트라이트의 수가 바뀌어도 재질을 다시 짓는다. 그래서 스포트라이트는 늘 무늬를 달고 있다 — 쓰지 않을 때는 흰 무늬.
const WHITE_COOKIE = (() => { const t = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; })();

export const OFFICE_LIGHT_COUNTS = { shadowSpots: 3, windowSpots: 4, handSpots: 2, points: 10 } as const;

export class OfficeLights {
  readonly group = new Group();
  readonly ambient = new AmbientLight(0xffffff, Math.PI);
  readonly hemi = new HemisphereLight(0xbfd4ff, 0x40362e, 0);
  /** 그림자를 드리우는 손전등. */
  readonly shadowSpots: SpotLight[] = [];
  /** 창빛. */
  readonly windowSpots: SpotLight[] = [];
  /** 그림자 없는 손전등(가까운 셋 다음의 사람). */
  readonly handSpots: SpotLight[] = [];
  /** 빛나는 가구 · 담뱃불. */
  readonly points: PointLight[] = [];

  constructor(shadowSize = 1024, withHands = true) {
    this.group.add(this.ambient, this.hemi);
    for (let i = 0; withHands && i < OFFICE_LIGHT_COUNTS.shadowSpots; i++) this.shadowSpots.push(this.makeSpot(true, shadowSize));
    for (let i = 0; i < OFFICE_LIGHT_COUNTS.windowSpots; i++) this.windowSpots.push(this.makeSpot(false, shadowSize));
    for (let i = 0; withHands && i < OFFICE_LIGHT_COUNTS.handSpots; i++) this.handSpots.push(this.makeSpot(false, shadowSize));
    for (let i = 0; i < OFFICE_LIGHT_COUNTS.points; i++) {
      const point = new PointLight(0xffffff, 0, 6, 1.6);
      point.castShadow = false;
      this.points.push(point);
      this.group.add(point);
    }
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
      // 그림자 그림을 한 번은 만들어 둔다(빈 그림을 그림자 칸에 물리면 그리기가 실패할 수 있다).
      spot.shadow.needsUpdate = true;
    }
    spot.map = WHITE_COOKIE;
    const target = new Object3D();
    spot.target = target;
    this.group.add(spot, target);
    return spot;
  }

  /** 스포트라이트 하나를 끈다(세기 0, 흰 무늬, 그림자 멈춤). */
  static off(spot: SpotLight): void {
    spot.intensity = 0;
    spot.map = WHITE_COOKIE;
    if (spot.castShadow) spot.shadow.autoUpdate = false;
  }

  /** 스포트라이트 하나를 켠다(그림자가 있으면 장마다 다시 그린다). 무늬가 없으면 흰 무늬. */
  static on(spot: SpotLight, color: number, intensity: number, map: Texture | null = null): void {
    spot.color.copy(officeColor(color));
    spot.intensity = intensity;
    spot.map = map ?? WHITE_COOKIE;
    if (spot.castShadow) spot.shadow.autoUpdate = true;
  }

  /** 주변광(밤의 어둠). level 1 = 빛을 받지 않는 그림과 같은 밝기. */
  setAmbient(color: number, level: number): void {
    this.ambient.color.copy(officeColor(color));
    this.ambient.intensity = Math.max(0, level) * Math.PI;
  }

  setSky(sky: number, ground: number, level: number): void {
    this.hemi.color.copy(officeColor(sky)); this.hemi.groundColor.copy(officeColor(ground));
    this.hemi.intensity = Math.max(0, level) * Math.PI;
  }

  /** 모두 끈다(주변광은 그대로). */
  allOff(): void {
    for (const spot of [...this.shadowSpots, ...this.windowSpots, ...this.handSpots]) OfficeLights.off(spot);
    for (const point of this.points) point.intensity = 0;
  }

  dispose(): void {
    for (const light of this.shadowSpots) light.shadow.dispose();
    for (const light of [...this.shadowSpots, ...this.windowSpots, ...this.handSpots, ...this.points]) light.dispose();
    this.ambient.dispose(); this.hemi.dispose();
  }
}
