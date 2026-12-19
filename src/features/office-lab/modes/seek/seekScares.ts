/**
 * 숨바꼭질의 무서운 일들(실험실 — 한솔만 본다). 귀신(seekHaunt.ts 의 SeekGhost)과 따로, 어둠 속에서 가끔 벌어진다.
 *
 *  - 치지직: 같은 공간의 모니터가 한꺼번에 잡음 화면으로 지지직거린다.
 *  - 모니터 손바닥: 가까운 모니터 한 대가 하얗게 번쩍이며 화면 안쪽에서 손바닥이 '퍽' 찍힌다. 손자국은 판이 끝날 때까지 남는다.
 *  - 유리벽 손바닥: 가까운 유리벽(투명 · 젖빛)에 피 묻은 손바닥이 퍽퍽퍽 줄지어 찍힌다(벽 저편에서 누가 두드리며 지나간다).
 *  - 피 발자국: 보이지 않는 누군가가 먼 곳에서 걸어와 내 바로 뒤에서 멈춘다. 발자국은 갈수록 옅어진다.
 *  - 깜빡임(백룸): 꺼진 형광등이 누런빛으로 몇 번 깜빡이고, 깜빡일 때마다 키 큰 귀신이 한 걸음씩 가까이 서 있다. 마지막엔 바로 앞.
 *
 * 핏자국은 빛을 받는 판이라 손전등 · 모니터 빛에 비칠 때 또렷하고, 어둠 속에서는 아주 희미하게만 보인다.
 * 움직임 줄이기면 번쩍임 · 흔들림 없이 자국만 남는다. 소리는 SeekSound 가 아주 작게 낸다.
 */
import { DoubleSide, LinearSRGBColorSpace, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import type { DataTexture, Material } from 'three';
import { createOfficePixels } from '../../../office/domain/officePixels.ts';
import type { OfficePixels } from '../../../office/domain/officePixels.ts';
import { officeSpaceAt, officeSpaces } from '../../../office/domain/officeSpaces.ts';
import type { OfficeSpaces } from '../../../office/domain/officeSpaces.ts';
import { OFFICE_WALL_THICKNESS } from '../../../office/domain/officeWalls.ts';
import { officePixelTexture } from '../../../office/render/officeTexture.ts';
import type { LabApi } from '../../stage/labTypes.ts';
import type { SeekGhost, SeekMonitor, SeekMonitors, SeekSound } from './seekHaunt.ts';

type RGB = readonly [number, number, number];

/** 0~1 을 주는 작은 난수(같은 seed 면 같은 그림). */
function seeded(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

function put(px: OfficePixels, x: number, y: number, c: RGB, a = 255): void {
  if (x < 0 || y < 0 || x >= px.w || y >= px.h) return;
  const k = (y * px.w + x) * 4;
  px.data[k] = c[0]; px.data[k + 1] = c[1]; px.data[k + 2] = c[2]; px.data[k + 3] = a;
}

/** 굵기 있는 선(모양 그리기용 — 칸 표에 1 을 적는다). */
function stroke(mask: Uint8Array, w: number, h: number, x0: number, y0: number, x1: number, y1: number, r: number): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, cx = x0 + (x1 - x0) * t, cy = y0 + (y1 - y0) * t;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) mask[y * w + x] = 1;
    }
  }
}

function blob(mask: Uint8Array, w: number, h: number, cx: number, cy: number, rx: number, ry: number): void {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) mask[y * w + x] = 1;
  }
}

// ─── 그림 ──────────────────────────────────────────────────────────────────────────────────────

const BLOOD: RGB = [118, 9, 12], BLOOD_HI: RGB = [158, 22, 20], BLOOD_DARK: RGB = [64, 3, 6];

export const HAND_W = 20, HAND_H = 32;

/**
 * 피 묻은 손바닥 자국(20×32 점, 손가락이 위). right 면 오른손. 찍힌 자국이라 군데군데 비고, smear 면 아래로 흘러내린다.
 * pale 이면 핏자국이 아니라 화면 안쪽에서 누른 손(흐릿한 회색 — 모니터).
 */
export function handPixels(seed: number, right: boolean, options: { smear?: boolean; pale?: boolean } = {}): OfficePixels {
  const w = HAND_W, h = HAND_H, rand = seeded(seed), mask = new Uint8Array(w * h);
  const spread = (rand() - 0.5) * 1.2;
  blob(mask, w, h, 10, 17.5, 5.8, 6.2);
  const fingers: Array<[number, number]> = [[5.6, 7.2], [8.7, 9.2], [11.9, 8.6], [15, 6.6]];
  fingers.forEach(([bx, len], i) => {
    const lean = (i - 1.5) * (0.9 + spread * 0.4);
    stroke(mask, w, h, bx, 13, bx + lean, 13 - len, 1.25);
  });
  // 엄지(손바닥 옆에서 비스듬히).
  stroke(mask, w, h, 5, 18.5, 1.4, 12.8 + spread, 1.3);
  if (options.smear) {
    // 아래로 미끄러진 자국: 손바닥 폭 그대로 몇 줄이 흘러내린다.
    for (let x = 5; x <= 15; x++) {
      if (rand() < 0.45) continue;
      const len = 3 + Math.floor(rand() * 9);
      for (let y = 22; y < Math.min(h, 22 + len); y++) mask[y * w + x] = 1;
    }
  }
  // 떨어지는 방울 두셋.
  for (let d = 0; d < 3; d++) {
    if (rand() < 0.35) continue;
    const x = 6 + Math.floor(rand() * 9), len = 2 + Math.floor(rand() * 7);
    for (let y = 22; y < Math.min(h, 22 + len); y++) mask[y * w + x] = 1;
    if (22 + len < h) mask[(22 + len) * w + x] = 1;
  }
  const px = createOfficePixels(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!mask[y * w + x]) continue;
    // 찍힌 자국은 가장자리가 진하고 가운데는 군데군데 빈다(손금 · 지문).
    let edge = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || !mask[ny * w + nx]) edge++;
    }
    const inner = y > 12 && y < 23;
    if (!edge && inner && rand() < 0.24) continue;
    if (!edge && rand() < 0.08) continue;
    const tx = right ? w - 1 - x : x;
    if (options.pale) {
      const g = edge ? 70 : 96 + Math.floor(rand() * 26);
      put(px, tx, y, [g, g - 4, g - 2]);
    } else {
      const c = edge ? BLOOD_DARK : rand() < 0.2 ? BLOOD_HI : BLOOD;
      put(px, tx, y, c);
    }
  }
  return px;
}

export const FOOT_W = 10, FOOT_H = 20;

/** 맨발 핏자국(10×20 점, 발가락이 위). strength 가 작을수록 피가 말라 듬성듬성하다. */
export function footPixels(seed: number, left: boolean, strength: number): OfficePixels {
  const w = FOOT_W, h = FOOT_H, rand = seeded(seed), mask = new Uint8Array(w * h);
  blob(mask, w, h, 5, 9.5, 3.1, 4.3); // 발볼
  blob(mask, w, h, 5.4, 16, 2.5, 2.9); // 뒤꿈치
  stroke(mask, w, h, 3.6, 11, 4.4, 15, 1.4); // 아치(안쪽이 좁다)
  const toes: Array<[number, number, number]> = [[2.6, 3.6, 1.25], [4.5, 2.6, 1], [6, 2.7, 0.9], [7.4, 3.3, 0.8], [8.4, 4.4, 0.7]];
  for (const [tx, ty, r] of toes) blob(mask, w, h, tx, ty, r, r * 1.15);
  const px = createOfficePixels(w, h);
  const holes = 0.08 + (1 - strength) * 0.55;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!mask[y * w + x] || rand() < holes) continue;
    const tx = left ? x : w - 1 - x;
    put(px, tx, y, rand() < 0.25 ? BLOOD_DARK : BLOOD);
  }
  return px;
}

export const CRAWL_W = 44, CRAWL_H = 26;

/** 네 발로 기어 오는 것(44×26 점, 바닥이 아래). 머리를 숙여 긴 머리카락이 얼굴을 덮고, 팔다리가 거미처럼 꺾였다. */
export function crawlerPixels(): OfficePixels {
  const w = CRAWL_W, h = CRAWL_H, body = new Uint8Array(w * h), hair = new Uint8Array(w * h);
  blob(body, w, h, 22, 11, 8.5, 4.6); // 굽은 등
  // 다리(뒤에서 무릎이 위로 솟았다).
  stroke(body, w, h, 18, 9, 11, 2, 1); stroke(body, w, h, 11, 2, 12, 15, 0.9);
  stroke(body, w, h, 26, 9, 33, 2, 1); stroke(body, w, h, 33, 2, 32, 15, 0.9);
  // 팔(어깨에서 바깥으로 꺾여 바닥을 짚는다).
  stroke(body, w, h, 15, 13, 6, 10, 1); stroke(body, w, h, 6, 10, 3, 23, 0.9);
  stroke(body, w, h, 29, 13, 38, 10, 1); stroke(body, w, h, 38, 10, 41, 23, 0.9);
  // 손가락(길게 펼쳐 바닥에).
  for (const [x0, x1] of [[3, 0], [3, 2], [3, 5], [41, 44], [41, 42], [41, 39]] as Array<[number, number]>) stroke(body, w, h, x0, 23, x1, 25, 0.6);
  blob(body, w, h, 22, 16.5, 3.4, 3.2); // 숙인 머리
  // 머리카락: 머리에서 바닥까지 늘어진다.
  for (let x = 18; x <= 26; x++) {
    const len = 19 + ((x * 7) % 5);
    for (let y = 13; y <= Math.min(h - 1, len + 4); y++) hair[y * w + x] = 1;
  }
  const px = createOfficePixels(w, h);
  const base: RGB = [186, 182, 170], shade: RGB = [140, 136, 126], line: RGB = [50, 47, 44], dark: RGB = [22, 20, 24];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x;
    if (hair[k]) { put(px, x, y, (x + y) % 3 === 0 ? [40, 37, 42] : dark); continue; }
    if (body[k]) { put(px, x, y, y > 12 && x > 22 ? shade : base); continue; }
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const nx = x + dx, ny = y + dy;
      return nx >= 0 && ny >= 0 && nx < w && ny < h && (body[ny * w + nx] === 1);
    });
    if (near) put(px, x, y, line);
  }
  return px;
}

/** 동료를 닮은 것의 얼굴: 정면 그림의 살색을 까맣게 비우고, 아주 작은 흰 눈 둘만 남긴다. */
export function hollowFace(front: OfficePixels, skin: RGB, blush: RGB): OfficePixels {
  const px = createOfficePixels(front.w, front.h);
  px.data.set(front.data);
  const top = Math.floor(front.h * 0.55);
  let x0 = front.w, x1 = -1, y0 = front.h, y1 = -1;
  const same = (k: number, c: RGB) => Math.abs(px.data[k] - c[0]) < 10 && Math.abs(px.data[k + 1] - c[1]) < 10 && Math.abs(px.data[k + 2] - c[2]) < 10;
  for (let y = 0; y < top; y++) for (let x = 0; x < front.w; x++) {
    const k = (y * front.w + x) * 4;
    if (px.data[k + 3] < 128) continue;
    if (same(k, skin) || same(k, blush) || (px.data[k] < 70 && px.data[k + 1] < 60 && y > 4 && x > 2 && x < front.w - 3 && y < top - 2 && (same(k - 4, skin) || same(k + 4, skin)))) {
      px.data[k] = 12; px.data[k + 1] = 10; px.data[k + 2] = 14;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  if (x1 > x0 && y1 > y0) {
    const ey = Math.round(y0 + (y1 - y0) * 0.42);
    put(px, Math.round(x0 + (x1 - x0) * 0.3), ey, [238, 236, 226]);
    put(px, Math.round(x0 + (x1 - x0) * 0.7), ey, [238, 236, 226]);
    // 턱 아래로 한 줄 흘러내린다.
    for (let y = Math.round(y0 + (y1 - y0) * 0.75); y <= y1 + 1; y++) put(px, Math.round((x0 + x1) / 2), y, BLOOD_DARK);
  }
  return px;
}

// ─── 자국(손바닥 · 발자국) ──────────────────────────────────────────────────────────────────────

interface Decal {
  mesh: Mesh;
  material: Material;
  texture: DataTexture;
  /** 찍힌 뒤 흐른 초(퍽 — 크게 찍혔다 제자리로). */
  age: number;
  sx: number;
  sy: number;
}

/** 손바닥 · 발자국. 판이 끝나면(clear) 모두 지운다. */
export class SeekDecals {
  private readonly list: Decal[] = [];
  private readonly geometry = new PlaneGeometry(1, 1);

  constructor(private readonly api: LabApi) {}

  get count(): number { return this.list.length; }

  private add(material: Material, texture: DataTexture, w: number, h: number): Mesh {
    const mesh = new Mesh(this.geometry, material);
    mesh.userData.labNoCast = true;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.scale.set(w, h, 1);
    mesh.renderOrder = 2;
    this.api.fx.add(mesh);
    this.list.push({ mesh, material, texture, age: 0, sx: w, sy: h });
    return mesh;
  }

  /** 빛을 받는 핏자국 재질(아주 희미하게 스스로 빛나 어둠 속에서도 겨우 보인다). */
  private bloodMaterial(texture: DataTexture, glow: number): Material {
    const material = this.api.litMaterial({ map: texture, alphaTest: 0.5, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    material.emissive.setRGB(glow, glow * 0.08, glow * 0.08, LinearSRGBColorSpace);
    material.emissiveMap = texture;
    return material;
  }

  /** 벽(유리)에 손바닥. at 은 벽 앞면의 점, normal 은 벽이 보는 쪽(바닥 평면). */
  wallHand(at: { x: number; y: number; z: number }, normal: { x: number; z: number }, seed: number, right: boolean, smear = false): void {
    const px = handPixels(seed, right, { smear });
    const texture = officePixelTexture(px);
    const size = 0.34 + (seed % 5) * 0.012;
    const mesh = this.add(this.bloodMaterial(texture, 0.55), texture, size, size * HAND_H / HAND_W);
    mesh.position.set(at.x, at.y, at.z);
    mesh.rotation.set(0, Math.atan2(normal.x, normal.z), ((seed % 7) - 3) * 0.09);
  }

  /** 모니터 화면 안쪽에서 누른 손바닥(빛을 받지 않는 판 — 화면이 밝을 때 검붉게 보인다). */
  screenHand(m: SeekMonitor, screen: number, seed: number, right: boolean): void {
    const target = m.screens[screen]?.mesh;
    if (!target) return;
    const px = handPixels(seed, right, { smear: seed % 2 === 0 });
    const texture = officePixelTexture(px);
    const material = new MeshBasicMaterial({ map: texture, alphaTest: 0.5, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    material.color.setRGB(0.55, 0.06, 0.06, LinearSRGBColorSpace);
    const h = target.scale.y * 0.95, w = h * HAND_W / HAND_H;
    const mesh = this.add(material, texture, w, h);
    mesh.userData.labSkip = true;
    const side = ((seed % 3) - 1) * target.scale.x * 0.22;
    mesh.position.set(target.position.x + m.nx * 0.006 - m.nz * side, target.position.y, target.position.z + m.nz * 0.006 + m.nx * side);
    mesh.rotation.set(0, target.rotation.y, ((seed % 5) - 2) * 0.12);
  }

  /** 바닥에 맨발 자국. (dx, dz) 는 걷는 쪽. */
  foot(x: number, z: number, dx: number, dz: number, left: boolean, strength: number, seed: number): void {
    const px = footPixels(seed, left, strength);
    const texture = officePixelTexture(px);
    const mesh = this.add(this.bloodMaterial(texture, 0.45), texture, 0.2, 0.4);
    mesh.position.set(x, 0.012, z);
    const len = Math.hypot(dx, dz) || 1;
    mesh.rotation.set(-Math.PI / 2, 0, Math.atan2(-dx / len, -dz / len));
  }

  /** 바닥에 손바닥(기어 온 자국). */
  floorHand(x: number, z: number, dx: number, dz: number, right: boolean, seed: number): void {
    const px = handPixels(seed, right, { smear: true });
    const texture = officePixelTexture(px);
    const mesh = this.add(this.bloodMaterial(texture, 0.45), texture, 0.28, 0.28 * HAND_H / HAND_W);
    mesh.position.set(x, 0.013, z);
    const len = Math.hypot(dx, dz) || 1;
    mesh.rotation.set(-Math.PI / 2, 0, Math.atan2(-dx / len, -dz / len));
  }

  update(dt: number): void {
    const reduce = this.api.reduce;
    for (const decal of this.list) {
      if (decal.age > 0.2) continue;
      decal.age += dt;
      // 퍽: 처음 0.06초는 조금 크게, 0.16초에 제자리.
      const t = Math.min(1, decal.age / 0.16), k = reduce ? 1 : 1 + 0.22 * (1 - t) * (1 - t);
      decal.mesh.scale.set(decal.sx * k, decal.sy * k, 1);
    }
  }

  clear(): void {
    for (const decal of this.list) {
      this.api.fx.remove(decal.mesh);
      decal.material.dispose();
      decal.texture.dispose();
    }
    this.list.length = 0;
  }

  dispose(): void {
    this.clear();
    this.geometry.dispose();
  }
}

// ─── 사건 ──────────────────────────────────────────────────────────────────────────────────────

export const SEEK_SCARES = ['static', 'monitorHand', 'glassHands', 'footprints', 'flicker'] as const;
export type SeekScareId = typeof SEEK_SCARES[number];
export const SEEK_SCARE_NAMES: Readonly<Record<SeekScareId, string>> = {
  static: '모니터 치지직', monitorHand: '모니터 손바닥', glassHands: '유리벽 손바닥', footprints: '피 발자국', flicker: '형광등 깜빡임',
};

export interface SeekScareHost {
  api: LabApi;
  sound: SeekSound;
  monitors: SeekMonitors;
  ghost: SeekGhost;
  decals: SeekDecals;
  /** 지금 비추는 곳(바닥). */
  aim(): { x: number; z: number };
}

interface Step { at: number; run: () => void }

/** 유리벽의 한 면(내가 있는 공간 쪽, 카메라가 보는 쪽). */
interface GlassFace { dir: 'h' | 'v'; line: number; from: number; to: number; side: 1 | -1 }

export class SeekScares {
  private steps: Step[] = [];
  private clock = 0;
  private readonly spaces: OfficeSpaces;
  /** 깜빡임: 방 전체 빛(0~1)과 색 — 숨바꼭질이 주변광에 더한다. */
  room = 0;
  roomColor = 0xe6dc98;
  /** 깜빡임 마지막의 완전한 어둠(손전등도 꺼진다). */
  blackout = false;
  /** 지금 벌어지는 일(확인용). */
  running: SeekScareId | null = null;
  /** 마지막에 한 일(확인용). */
  last = '';
  private seed = 1;

  constructor(private readonly host: SeekScareHost) {
    this.spaces = officeSpaces(host.api.grid);
  }

  get busy(): boolean { return this.steps.length > 0; }

  reset(): void {
    this.steps = [];
    this.room = 0; this.blackout = false; this.running = null;
    this.host.decals.clear();
  }

  private at(seconds: number, run: () => void): void { this.steps.push({ at: this.clock + seconds, run }); }

  private next(): number { this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff; return this.seed; }

  /** 일 하나를 시작한다. 못 하면(유리벽이 없다 등) false. monitor 를 주면 그 번호의 모니터에(영상용). */
  run(id: SeekScareId, monitor?: number): boolean {
    let ok = false;
    if (id === 'static') ok = this.staticAll();
    else if (id === 'monitorHand') ok = this.monitorHand(monitor);
    else if (id === 'glassHands') ok = this.glassHands();
    else if (id === 'footprints') ok = this.footprints();
    else if (id === 'flicker') ok = this.flicker();
    this.last = `${id}:${ok ? 'ok' : 'skip'}`;
    if (ok) this.running = id;
    return ok;
  }

  private mySpace(): number {
    const me = this.host.api.me.walker;
    return officeSpaceAt(this.host.api.grid, this.spaces, me.x, me.z);
  }

  private staticAll(): boolean {
    const { monitors, sound, api } = this.host;
    const me = api.me.walker, space = this.mySpace();
    const near = monitors.list.filter((m) => (m.space === space || m.space < 0) && Math.hypot(m.x - me.x, m.z - me.z) < 16);
    if (!near.length) return false;
    near.forEach((m, i) => this.at(i * 0.03, () => monitors.noise(m, 2.1 + Math.random() * 0.6)));
    sound.staticBurst(2.4, 1);
    this.at(2.8, () => { this.running = null; });
    return true;
  }

  private monitorHand(index?: number): boolean {
    const { monitors, sound, api, decals } = this.host;
    const me = api.me.walker, space = this.mySpace(), cam = api.camera.position;
    const pool = monitors.list
      // 화면이 카메라 쪽을 보는 것만(뒷면에 찍히면 보이지 않는다).
      .filter((m) => (m.space === space || m.space < 0) && m.mode === 'idle' && ((cam.x - m.x) * m.nx + (cam.z - m.z) * m.nz) / (Math.hypot(cam.x - m.x, cam.z - m.z) || 1) > 0.55)
      .map((m) => ({ m, d: Math.hypot(m.x - me.x, m.z - me.z), at: api.project(m.x, m.y, m.z) }))
      .filter((one) => one.d >= 1.2 && one.d <= 9 && one.at)
      .sort((a, b) => Math.abs(a.d - 3.5) - Math.abs(b.d - 3.5));
    const pick = index !== undefined ? monitors.list[index] : pool[0]?.m;
    if (!pick) return false;
    monitors.hold(pick, 'white', 1.1);
    const seed = this.next();
    this.at(0.14, () => { decals.screenHand(pick, 0, seed, seed % 2 === 0); sound.thud(1); api.shake(0.06, 0.15); });
    if (pick.screens.length > 1) this.at(0.42, () => { decals.screenHand(pick, pick.screens.length - 1, seed + 3, seed % 2 !== 0); sound.thud(0.8); api.shake(0.05, 0.12); });
    // 지직거린 뒤 켜진 채로 남는다 — 화면에 손자국이 그대로 비친다.
    this.at(1.1, () => { pick.on = true; monitors.noise(pick, 0.7); });
    this.at(1.9, () => { this.running = null; });
    return true;
  }

  /** 내 공간을 보는 유리벽 면들(카메라 쪽 면만). */
  private glassFaces(): GlassFace[] {
    const { api } = this.host, grid = api.grid, cam = api.camera.position;
    const me = api.me.walker, space = this.mySpace();
    const faces: GlassFace[] = [];
    for (const skin of api.layout.wallSkins ?? []) {
      if (skin.kind !== 'glass' && skin.kind !== 'frost') continue;
      for (const side of [1, -1] as const) {
        // 벽 앞면의 한 점이 내 공간에 있어야 한다(내 쪽에서 본 면).
        const mid = (skin.from + skin.to) / 2;
        const px = skin.dir === 'h' ? mid : skin.line + side * 0.5, pz = skin.dir === 'h' ? skin.line + side * 0.5 : mid;
        if (officeSpaceAt(grid, this.spaces, px, pz) !== space) continue;
        // 카메라가 그 면을 본다.
        const toCam = skin.dir === 'h' ? (cam.z - skin.line) * side : (cam.x - skin.line) * side;
        if (toCam <= 0) continue;
        faces.push({ dir: skin.dir, line: skin.line, from: skin.from, to: skin.to, side });
      }
    }
    return faces.sort((a, b) => this.faceDistance(a, me) - this.faceDistance(b, me));
  }

  private faceDistance(face: GlassFace, me: { x: number; z: number }): number {
    const along = face.dir === 'h' ? me.x : me.z, across = face.dir === 'h' ? me.z : me.x;
    const clamped = Math.max(face.from, Math.min(face.to, along));
    return Math.hypot(along - clamped, across - face.line);
  }

  private glassHands(count = 8): boolean {
    const { api, sound, decals } = this.host;
    const face = this.glassFaces()[0];
    if (!face) return false;
    const me = api.me.walker;
    const along = face.dir === 'h' ? me.x : me.z;
    const length = face.to - face.from;
    const gap = 0.46;
    const span = gap * (count - 1);
    // 내 앞을 지나가도록: 내 자리 둘레에서 시작해 한쪽으로.
    const dirSign = along - face.from > face.to - along ? -1 : 1;
    let start = Math.max(face.from + 0.3, Math.min(face.to - 0.3, along - dirSign * span * 0.35));
    if (dirSign > 0) start = Math.min(start, face.to - 0.3 - span); else start = Math.max(start, face.from + 0.3 + span);
    if (length < 1.2) return false;
    const offset = face.side * (OFFICE_WALL_THICKNESS / 2 + 0.025);
    const normal = face.dir === 'h' ? { x: 0, z: face.side } : { x: face.side, z: 0 };
    const base = this.next();
    for (let i = 0; i < count; i++) {
      const t = start + dirSign * gap * i;
      if (t < face.from + 0.15 || t > face.to - 0.15) break;
      const y = 1.05 + ((base >> (i % 13)) & 7) * 0.11 + (i % 2) * 0.12;
      const at = face.dir === 'h' ? { x: t, y, z: face.line + offset } : { x: face.line + offset, y, z: t };
      // 빨라졌다 느려졌다(퍽퍽 퍽퍽퍽 퍽).
      const when = 0.05 + i * 0.17 + (i > 3 ? 0.08 : 0) + (i > 5 ? 0.06 : 0);
      this.at(when, () => {
        decals.wallHand(at, normal, base + i * 17, i % 2 === 1, i === count - 1);
        sound.thud(0.9);
        api.shake(0.05, 0.1);
      });
    }
    this.at(0.05 + count * 0.2 + 0.4, () => { this.running = null; });
    return true;
  }

  private footprints(): boolean {
    const { api, sound, decals } = this.host;
    const me = api.me.walker, aim = this.host.aim();
    // 내 등 뒤(비추는 반대쪽)에서 멈추도록, 그쪽에서 걸어 오는 곧은 길을 찾는다.
    const ax = aim.x - me.x, az = aim.z - me.z, al = Math.hypot(ax, az) || 1;
    const back = { x: -ax / al, z: -az / al };
    let best: { sx: number; sz: number; ex: number; ez: number; len: number } | null = null;
    for (let tries = 0; tries < 24; tries++) {
      const turn = (tries % 2 ? 1 : -1) * Math.floor((tries + 1) / 2) * 0.32;
      const c = Math.cos(turn), s = Math.sin(turn);
      // 걸어 오는 쪽: 앞에서 나를 지나 등 뒤로가 아니라, 옆 · 뒤에서 와서 등 뒤에 선다.
      const from = { x: back.x * c - back.z * s, z: back.x * s + back.z * c };
      const end = { x: me.x + back.x * 0.9, z: me.z + back.z * 0.9 };
      let len = 0;
      for (let d = 0.5; d <= 8; d += 0.25) {
        if (!api.walkable(end.x + from.x * d, end.z + from.z * d)) break;
        len = d;
      }
      if (len >= 3 && (!best || len > best.len)) best = { sx: end.x + from.x * len, sz: end.z + from.z * len, ex: end.x, ez: end.z, len };
      if (best && best.len >= 6) break;
    }
    if (!best) return false;
    const dx = best.ex - best.sx, dz = best.ez - best.sz, len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len, stride = 0.42;
    const count = Math.max(4, Math.floor(len / stride));
    const base = this.next();
    for (let i = 0; i <= count; i++) {
      const t = Math.min(len, i * stride), left = i % 2 === 0, side = left ? -0.1 : 0.1;
      const x = best.sx + ux * t - uz * side, z = best.sz + uz * t + ux * side;
      // 처음엔 진하고 갈수록 옅어진다 — 마지막 두 걸음은 나란히 멈춘다.
      const strength = Math.max(0.25, 1 - i / (count + 3));
      this.at(0.1 + i * 0.4 + (i === count ? 0.35 : 0), () => {
        decals.foot(x, z, ux, uz, left, strength, base + i * 31);
        sound.step(0.6 + 0.4 * (i / count));
      });
    }
    this.at(0.1 + (count + 1) * 0.4 + 0.6, () => {
      if (!api.reduce) api.me.say(['…', '…누구야?', '…뒤에 누구 있어?'][base % 3], 2);
      this.running = null;
    });
    return true;
  }

  /** 백룸: 누런 형광등이 깜빡일 때마다 키 큰 귀신이 한 걸음씩 다가와 있다. */
  private flicker(): boolean {
    const { api, sound, ghost } = this.host;
    const me = api.me.walker, aim = this.host.aim();
    const ax = aim.x - me.x, az = aim.z - me.z, al = Math.hypot(ax, az) || 1;
    const ux = ax / al, uz = az / al;
    // 비추는 쪽으로 곧게 걸을 수 있는 만큼(멀리 서 있다가 다가온다).
    let reach = 1.4;
    for (let d = 1.4; d <= 8; d += 0.25) { if (!api.walkable(me.x + ux * d, me.z + uz * d)) break; reach = d; }
    const far = Math.max(2.4, Math.min(7.5, reach));
    const flashes: Array<[number, number, number]> = [
      // [시작 초, 켜진 초, 귀신과의 거리]
      [0.0, 0.07, far], [0.32, 0.05, far], [0.9, 0.16, far * 0.78], [1.45, 0.09, far * 0.56],
      [1.9, 0.12, Math.max(1.5, far * 0.38)], [2.28, 0.07, 1.25], [2.6, 0.22, 0.95],
    ];
    const reduce = api.reduce;
    for (const [start, on, d] of flashes) {
      this.at(start, () => {
        this.room = reduce ? 0.35 : 1;
        ghost.stage('tall', me.x + ux * d, me.z + uz * d);
        sound.buzz(on + 0.05);
      });
      this.at(start + on, () => { this.room = 0; });
    }
    const end = 2.6 + 0.22;
    this.at(end, () => { this.blackout = true; ghost.release(); if (!reduce) sound.sting(); api.shake(0.18, 0.35); });
    this.at(end + 0.9, () => {
      this.blackout = false;
      // 불이 돌아오면 아무도 없고, 가까운 유리벽에 손자국만.
      this.glassHands(6);
      this.running = 'flicker';
    });
    this.at(end + 3.2, () => { this.running = null; });
    return true;
  }

  /** 덮침: 하얗게 번쩍 + 끽 + 흔들림. 기어 오는 것이 닿았을 때. */
  jump(): void {
    const { api, sound } = this.host, reduce = api.reduce;
    this.roomColor = 0xfff4e0;
    this.room = reduce ? 0.3 : 1;
    if (!reduce) { sound.sting(); api.shake(0.28, 0.45); }
    this.at(0.07, () => { this.room = 0; this.roomColor = 0xe6dc98; });
    this.at(0.5, () => { if (!reduce) api.me.say('으악!!', 1.6); });
    this.last = 'jump';
  }

  update(dt: number): void {
    this.clock += dt;
    if (this.steps.length) {
      const due = this.steps.filter((step) => step.at <= this.clock);
      if (due.length) {
        this.steps = this.steps.filter((step) => step.at > this.clock);
        due.sort((a, b) => a.at - b.at).forEach((step) => step.run());
      }
    }
    this.host.decals.update(dt);
  }
}
