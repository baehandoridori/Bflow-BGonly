/**
 * 아기 고양이 '정대준주니어'의 몸 — 면이 몇 개 안 되는 머리 · 몸 · 팔다리 · 꼬리와, 그 조각을 움직이는 몸짓 일곱. 1 은 한 칸의 64분의 1 이다.
 *
 * 한솔이 확정한 시안(docs/superpowers/mockups/2026-12-24-office-kitten/kitten.js 의 makeKitten · poseKitten)의 꼭짓점과 숫자를 그대로 옮긴 것이다. 다시
 * 짓지 않는다(tests/officeKittenArt.test.ts 가 꼭짓점과 몸짓을 시안과 견준다). 털 그림은 art/kittenFur.ts, 화면에 놓는 일은 KittenSprite 가 한다.
 */
import { BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshLambertMaterial, SRGBColorSpace } from 'three';
import type { Texture } from 'three';
import { KITTEN_FUR, paintKittenFur } from '../art/kittenFur.ts';

/** 몸짓: 갸웃거리기 · 뒤뚱 걷기 · 제자리 돌기 · 픽 쓰러지기 · 들려 있기 · 쓰다듬어지기 · 뛰기. */
export type KittenMode = 'idle' | 'walk' | 'spin' | 'flop' | 'held' | 'pet' | 'jump';
export interface KittenPose {
  mode: KittenMode;
  /** 그 몸짓의 시각(초). 걸을 때는 다리의 박자다. */
  t: number;
  /** 고개: 끄덕(위가 -) · 도리(왼쪽이 +). 갸웃(tilt)과 nod 는 몸짓이 정한 것을 덮는다. */
  pitch?: number; yaw?: number; tilt?: number; nod?: number;
  /** 온몸이 도는 만큼(0 이 화면을 본다, + 가 오른쪽). */
  h?: number;
  /** 쓰러지기: 어느 쪽으로(-1 이면 머리가 왼쪽) · 이만큼(초) 누워 있다 · 버둥거리지 않는다. */
  side?: 1 | -1; hold?: number; sound?: boolean;
  /** 뛰기의 어디쯤(0~1). */
  k?: number;
}

const { PI, sin, cos, abs, max, floor } = Math, TAU = PI * 2;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v), ease = (t: number): number => t * t * (3 - 2 * t);

type Point = readonly [number, number, number];
/** 자리 셋과 그림의 자리 둘. */
type Corner = readonly [number, number, number, number, number];
type Face = readonly Corner[];
type Skin = (p: Point) => Corner;

/** 털 그림의 어디를 입히나: 얼굴 · 몸 앞 · 등 · 흰 발 · 까만 다리. */
const inFace: Skin = ([x, y, z]) => [x, y, z, 0.25 + x / 33 * 0.5, 0.75 + (y - 3.2) / 33 * 0.5], inBody: Skin = ([x, y, z]) => [x, y, z, 0.75 + x / 24 * 0.5, 0.52 + y / 19 * 0.46];
const inBack: Skin = ([x, y, z]) => [x, y, z, 0.25 + (x + z * 0.6) / 40 * 0.5, 0.25 + (y % 30) / 34 * 0.42 - 0.05], inPaw: Skin = ([x, y, z]) => [x, y, z, 0.56 + (x % 4) / 60, 0.44 + z / 90], inArm: Skin = ([x, y, z]) => [x, y, z, 0.86 + z / 80, 0.36 + y / 160];

/** 면마다 점을 따로 두어 각이 살아 있는 도형. */
function geometryOf(faces: readonly Face[]): BufferGeometry {
  const pos: number[] = [], uv: number[] = [];
  for (const f of faces) for (let i = 1; i + 1 < f.length; i++) for (const p of [f[0], f[i], f[i + 1]]) { pos.push(p[0], p[1], p[2]); uv.push(p[3], p[4]); }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function headFaces(): Face[] {
  const ring = (half: ReadonlyArray<readonly [number, number]>, z: number, zs: readonly number[] = []): Point[] => {
    const out: Point[] = half.map(([x, y], i) => [x, y, z + (zs[i] ?? 0)]);
    for (let i = half.length - 2; i > 0; i--) out.push([-half[i][0], half[i][1], z + (zs[i] ?? 0)]);
    return out;
  };
  const r1 = ring([[0, 3.6], [4.4, 3.8], [7, 1.6], [6.6, -2.4], [4, -5.8], [0, -6.8]], 10.6, [-0.6, -0.8, -1.2, -0.6, 0.2, 0.4]);
  const r2 = ring([[0, 9.2], [6, 9.4], [11.4, 5], [12, -1.6], [7.8, -8], [0, -9.8]], 6.6, [-0.4, -0.6, -1, -0.6, 0, 0]);
  const r3 = ring([[0, 12], [6.4, 12], [13.6, 6.4], [14.4, -1.4], [9, -8.6], [0, -10.6]], -0.6), r4 = ring([[0, 9.6], [5.4, 9.2], [9.6, 4.6], [10, -1.4], [6.4, -6.8], [0, -8]], -8.4);
  const faces: Face[] = [], n = r1.length, tip: Point = [0, -1.9, 12.2], back: Point = [0, 1, -11.4];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push([tip, r1[j], r1[i]].map(inFace), [r1[i], r1[j], r2[j], r2[i]].map(inFace), [r2[i], r2[j], r3[j], r3[i]].map(inFace), [r3[i], r3[j], r4[j], r4[i]].map(inBack), [r4[i], r4[j], back].map(inBack));
  }
  return faces;
}
function earFaces(s: number): Face[] {
  const a: Point = [1.6 * s, 12.4, 1.4], b: Point = [14 * s, 3.6, 1.4], c: Point = [8.4 * s, 9.6, -5.2], t: Point = [16.4 * s, 15.6, -0.6], flip = (f: Point[]) => (s > 0 ? f : f.slice().reverse());
  return [flip([a, b, t]).map(inFace), flip([b, c, t]).map(inBack), flip([c, a, t]).map(inBack)];
}
/** 고리들을 이어 붙인 통. 두 끝을 막는다. */
function tube(rings: readonly Point[][], skin: Skin): Face[] {
  const faces: Face[] = [], n = rings[0].length;
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; faces.push([rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]].map(skin)); }
  faces.push(rings[0].slice().reverse().map(skin), rings[rings.length - 1].map(skin));
  return faces;
}
const loop = (n: number, rx: number, rz: number, y: number, turn = 0, cx = 0, cz = 0): Point[] => Array.from({ length: n }, (_, i): Point => { const a = -i / n * TAU + turn; return [cx + sin(a) * rx, y, cz + cos(a) * rz]; });
const limb = (n: number, list: ReadonlyArray<readonly [number, number, number, number?, number?]>, skin: Skin): Face[] => tube(list.map(([rx, rz, y, cx, cz]) => loop(n, rx, rz, y, 0.4, cx ?? 0, cz ?? 0)), skin);
/** 몸: 아래가 넓은 일곱모 자루. 앞을 보는 면에는 몸 앞의 그림을 입힌다. */
const bodyFaces = (): Face[] => tube([loop(7, 7.4, 6.6, 0.8), loop(7, 9.4, 8.2, 4.4), loop(7, 7.8, 6.8, 11), loop(7, 5, 4.8, 16.6)], ([x, y, z]) => [x, y, z, 0, 0])
  .map((f) => f.map(([x, y, z]) => (f.reduce((sum, p) => sum + p[2], 0) / f.length > 0.6 ? inBody : inBack)([x, y, z])));

const furTexture = (shut: boolean): Texture => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = KITTEN_FUR;
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('2D canvas is not available.');
  paintKittenFur(pen, shut);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace; texture.generateMipmaps = true; texture.minFilter = LinearMipmapLinearFilter; texture.magFilter = LinearFilter; texture.anisotropy = 4;
  return texture;
};

export class KittenModel {
  readonly root = new Group();
  readonly material: MeshLambertMaterial;
  private readonly body = new Group();
  private readonly head = new Group();
  private readonly arm: Group[];
  private readonly foot: Group[];
  private readonly tail: Group[] = [];
  private readonly made: BufferGeometry[] = [];
  private readonly awake: Texture;
  /** 감은 얼굴은 처음 감을 때 한 번 그린다. */
  private asleep: Texture | null = null;

  constructor(fur: (shut: boolean) => Texture = furTexture) {
    this.fur = fur;
    this.awake = fur(false);
    this.material = new MeshLambertMaterial({ map: this.awake, flatShading: true, side: DoubleSide });
    const { body, head } = this, add = (parent: Group, faces: readonly Face[], x = 0, y = 0, z = 0): Group => {
      const g = new Group(), shape = geometryOf(faces);
      this.made.push(shape);
      g.position.set(x, y, z); g.add(new Mesh(shape, this.material)); parent.add(g);
      return g;
    };
    add(body, bodyFaces());
    this.arm = [1, -1].map((s) => add(body, limb(4, [[1.9, 2.4, -10.4, s * 1.2, 1.4], [2.3, 2.6, -5, s * 1.4, 0.6], [2, 2.4, 0.6, 0, 0]], inArm), s * 6.4, 13.6, 0.8));
    this.foot = [1, -1].map((s) => add(body, tube([loop(5, 2.9, 4.4, 0, 0.3), loop(5, 2.6, 3.9, 2.4, 0.3, 0, -0.3), loop(5, 1.7, 2.2, 3.8, 0.3, 0, -0.9)], inPaw), s * 4.8, 0, 6.4));
    let parent = body, y = 3.4, z = -7.2;
    for (let i = 0; i < 4; i++) { parent = add(parent, limb(4, [[1.7 - i * 0.22, 1.7 - i * 0.22, 0], [1.5 - i * 0.22, 1.5 - i * 0.22, 5.6]], i === 3 ? inPaw : inArm), 0, y, z); y = 5.4; z = 0; this.tail.push(parent); }
    head.position.set(0, 23.4, 0.8);
    add(head, headFaces());
    for (const s of [1, -1]) add(head, earFaces(s));
    body.add(head); this.root.add(body);
    this.root.rotation.order = 'YXZ';
  }
  private readonly fur: (shut: boolean) => Texture;

  /** 눈을 감기고 뜨게 한다. */
  eyes(shut: boolean): void { if (shut) this.asleep ??= this.fur(true); this.material.map = shut ? this.asleep : this.awake; }

  /** 몸짓. 일부러 뻣뻣하고 엉뚱하게: 태엽 인형처럼 뒤뚱, 갑자기 갸웃, 통째로 픽. */
  pose({ mode, t, h = 0, ...o }: KittenPose): void {
    const { root, body, head, arm, foot, tail } = this;
    body.position.set(0, 0, 0); body.rotation.set(0, 0, 0); head.rotation.set(o.pitch ?? 0, o.yaw ?? 0, 0); head.position.set(0, 23.4, 0.8); root.position.set(0, 0, 0); root.rotation.set(0, h, 0);
    arm.forEach((a, i) => a.rotation.set(-0.12, 0, (i ? -1 : 1) * 0.16)); foot.forEach((f, i) => { f.position.set((i ? -1 : 1) * 4.8, 0, 6.4); f.rotation.set(0, (i ? -1 : 1) * 0.16, 0); });
    tail.forEach((s, i) => s.rotation.set(i ? 0.34 : -1.75, 0, i ? sin(t * 2.4 - i * 0.7) * 0.34 : sin(t * 2.4) * 0.3));
    const breath = sin(t * 2.3) * 0.016;
    body.scale.set(1 - breath * 0.5, 1 + breath, 1 - breath * 0.5);
    if (mode === 'idle') {
      const c = (t % 5.4) / 5.4, way = floor(t / 5.4) % 2 ? -1 : 1, tilt = c > 0.42 && c < 0.78 ? ease(clamp((c - 0.42) / 0.035, 0, 1)) * (1 - ease(clamp((c - 0.74) / 0.04, 0, 1))) : 0;
      head.rotation.z = tilt * 0.46 * way; head.position.x = -tilt * 1.6 * way;
    } else if (mode === 'walk') {
      const c = t * 3.4 * TAU / 2, s = sin(c);
      body.rotation.z = s * 0.2; body.position.y = abs(cos(c)) * 2.2; head.rotation.z = -s * 0.26; head.rotation.y += s * 0.08; arm[0].rotation.z = 0.3 + abs(s) * 0.5; arm[1].rotation.z = -0.3 - abs(s) * 0.5;
      foot[0].position.y = max(0, s) * 3; foot[1].position.y = max(0, -s) * 3; foot[0].position.z = 6.4 + cos(c) * 3; foot[1].position.z = 6.4 - cos(c) * 3;
    } else if (mode === 'spin') {
      body.position.y = 1 + abs(sin(t * 16)) * 1.2; arm[0].rotation.z = 1.25; arm[1].rotation.z = -1.25; head.rotation.z = sin(t * 9) * 0.1; tail.forEach((s, i) => { if (i) s.rotation.set(0.05, 0, 0.3); });
    } else if (mode === 'flop') {
      const f = clamp(t / 0.26, 0, 1), bounce = t > 0.26 && t < 0.62 ? sin((t - 0.26) / 0.36 * PI) * 0.14 : 0, up = ease(clamp((t - (o.hold ?? 99)) / 0.3, 0, 1)), a = (f * f - bounce) * (1 - up), w = o.side ?? 1, kick = t % 1.6 < 0.7;
      root.rotation.z = -a * w * (PI / 2 - 0.12); root.position.x = -a * w * 13;
      if (t > 1 && up === 0 && !o.sound) { foot[0].rotation.x = sin(t * 7) * 0.4 * (kick ? 1 : 0); arm[0].rotation.z = 0.16 + (kick ? abs(sin(t * 7)) * 0.4 : 0); }
    } else if (mode === 'held') {
      arm[0].rotation.set(-1.3, 0, 0.5); arm[1].rotation.set(-1.3, 0, -0.5); foot.forEach((f, i) => { f.position.y = -3.4 + sin(t * 4 + i * 2) * 0.8; f.rotation.x = 0.9; f.position.z = 4.6; });
      body.scale.y = 1.12; head.rotation.x = -0.05; body.rotation.z = sin(t * 2.2) * 0.08; tail[0].rotation.x = -2.6;
    } else if (mode === 'pet') {
      head.rotation.z = sin(t * 8) * 0.16; head.rotation.x = -0.18; body.scale.y = 0.95; arm[0].rotation.z = 0.4; arm[1].rotation.z = -0.4;
    } else {
      const c = sin(clamp(o.k ?? 0, 0, 1) * PI);
      body.scale.set(1 - c * 0.08, 1 + c * 0.16, 1 - c * 0.08); arm[0].rotation.z = 1.6; arm[1].rotation.z = -1.6;
    }
    if (o.tilt !== undefined) head.rotation.z = o.tilt;
    if (o.nod !== undefined) head.rotation.x = o.nod;
  }

  dispose(): void { for (const shape of this.made) shape.dispose(); this.material.dispose(); this.awake.dispose(); this.asleep?.dispose(); }
}
