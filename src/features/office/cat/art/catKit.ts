/**
 * 까만 도트 고양이의 살 — 자세(뼈대)를 살로 바꾸고, 그 앞면의 깊이와 방향을 화면의 점마다 잰다. three · DOM · 시계 · 난수가 없다.
 *
 * 한솔이 확정한 시안(docs/superpowers/mockups/2026-12-23-office-cat/kit.js)을 그대로 옮긴 것이다. 숫자도, 더하고 곱하는 차례도 바꾸지 않는다:
 * 그림이 달라진다(tests/officeCatArt.test.ts 가 시안과 점 하나까지 견준다). 까망이 쓰지 않는 것(다른 털색 · 무늬 · 옛 칠하기)은 옮기지 않았다.
 *
 * 고양이 좌표: x 앞(코 쪽) · y 위 · z 고양이의 왼쪽, 1 = 도트 한 점, 바닥은 y = 0. 화면 좌표: X 오른쪽 · Y 위 · Z 카메라 쪽.
 * 살은 모두 '굵기가 변하는 통'과 '타원 공' 둘로만 만든다 — 화면에 수직으로 보면 앞면의 깊이를 식 하나로 바로 알 수 있다.
 */
export type CatVec = readonly [number, number, number];
/** 물체의 세 축 [앞, 위, 왼쪽]. */
export type CatAxes = readonly [CatVec, CatVec, CatVec];

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const V = {
  add: (a: CatVec, b: CatVec): CatVec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a: CatVec, b: CatVec): CatVec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a: CatVec, k: number): CatVec => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a: CatVec, b: CatVec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  norm: (a: CatVec): CatVec => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  cross: (a: CatVec, b: CatVec): CatVec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
};

// ─── 자세 ───

export interface CatEar { flat?: number; turn?: number }

export type CatLimb = 'fl' | 'fr' | 'bl' | 'br';
export const CAT_LIMBS: readonly CatLimb[] = ['fl', 'fr', 'bl', 'br'];

/** 다리 하나: 붙은 곳 · 발 · 굵기(위, 아래) · 발끝이 나온 쪽 · 발의 크기. */
export interface CatLeg { root: CatVec; foot: CatVec; ra: number; rb: number; toe: CatVec; paw: CatVec }

/** 눈: 뜬 정도(0~1) · 보는 쪽 · 모양. shut 은 감은 한쪽(1 고양이의 왼눈). 시안의 pupil(동공)은 까망의 그림을 바꾸지 않아 옮기지 않았다. */
export interface CatEyes { open: number; look: readonly [number, number]; style: 'open' | 'happy' | 'sleep' | 'dizzy'; shut?: 1 | -1 }
export interface CatFace { eyes: CatEyes; mouth: 'w' | 'yawn' | 'tongue' }

/** 뼈대. 모든 자세가 같은 마디를 가진다: 등뼈 셋과 머리, 다리 넷, 허벅지 둘, 꼬리 열한 점. */
export interface CatPose {
  hip: CatVec; belly: CatVec; chest: CatVec; head: CatVec;
  /** 등뼈 마디마다의 굵기. */
  r: { hip: number; belly: number; chest: number; neck: number };
  /** 고개: 왼쪽으로 · 위로 · 갸웃. */
  hy: number; hp: number; hr: number;
  headR?: CatVec;
  /** 고개를 보는 사람 쪽으로 돌리지 않는다. */
  keepHead?: boolean;
  face: CatFace; earL: CatEar; earR: CatEar;
  /** 등이 향하는 쪽. 누우면 옆이나 아래다. */
  up: CatVec;
  fl: CatLeg; fr: CatLeg; bl: CatLeg; br: CatLeg;
  thighs: readonly { c: CatVec; r: CatVec }[];
  tail: readonly CatVec[];
  tailR?: readonly [number, number];
}

// ─── 뼈대 → 살 ───

export type CatPart = 'body' | 'head' | 'chin' | 'cheek' | 'muzzle' | 'ear' | 'leg' | 'paw' | 'thigh' | 'tail';

interface CatFlesh {
  part: CatPart;
  /** 옆의 살과 이만큼 부드럽게 이어 붙는다. */
  k: number;
  /** 다리와 발: 고양이의 왼쪽 1 · 오른쪽 -1, 어느 다리인지. */
  side?: 1 | -1; limb?: CatLimb;
  /** 귀: 안쪽(분홍)을 가리는 데 쓰는 자리 · 축 · 폭 · 높이. */
  ear?: { c: CatVec; m: CatAxes; w: number; h: number };
}
type CatMore = Pick<CatFlesh, 'side' | 'limb' | 'ear'>;
/** 굵기가 변하는 통: a 에서 b 까지, 반지름은 ra 에서 rb 로. */
export interface CatCap extends CatFlesh { kind: 0; a: CatVec; b: CatVec; ra: number; rb: number }
/** 타원 공: 가운데 · 세 반지름 · 축. */
export interface CatBall extends CatFlesh { kind: 1; c: CatVec; r: CatVec; m: CatAxes }
export type CatPrim = CatCap | CatBall;

export interface CatHead { c: CatVec; m: CatAxes; r: CatVec }
export interface CatModel { prims: readonly CatPrim[]; head: CatHead; face: CatFace }

const STRAIGHT: CatAxes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const cap = (part: CatPart, a: CatVec, b: CatVec, ra: number, rb: number, k: number, more?: CatMore): CatCap => ({ kind: 0, part, a, b, ra, rb, k, ...more });
const ball = (part: CatPart, c: CatVec, r: CatVec, m: CatAxes, k: number, more?: CatMore): CatBall => ({ kind: 1, part, c, r, m, k, ...more });

/** 머리 같은 것의 방향: 왼쪽으로 yaw, 위로 pitch, 갸웃 roll → [앞, 위, 왼쪽]. */
function basis(yaw: number, pitch: number, roll: number): CatAxes {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  const f: CatVec = [cy * cp, sp, sy * cp], s0: CatVec = [-sy, 0, cy], u0 = V.cross(s0, f);
  return [f, V.add(V.mul(u0, cr), V.mul(s0, sr)), V.add(V.mul(s0, cr), V.mul(u0, -sr))];
}

/** 자세를 살로 바꾼다. 살의 차례도 그림의 일부다(겹친 곳에서 먼저 그린 것과 나중 것이 이어 붙는다). */
export function buildCat(pose: CatPose): CatModel {
  const prims: CatPrim[] = [], { hip, belly, chest, head: hc, r: R } = pose;
  prims.push(cap('body', hip, belly, R.hip, R.belly, 5), cap('body', belly, chest, R.belly, R.chest, 5));

  const hm = basis(pose.hy, pose.hp, pose.hr), hr = pose.headR ?? [12, 11, 14.8];
  /** 머리에 붙은 자리: 앞 · 위 · 왼쪽으로 몇 점. */
  const at = (f: number, u: number, s: number): CatVec => V.add(hc, V.add(V.add(V.mul(hm[0], f), V.mul(hm[1], u)), V.mul(hm[2], s)));
  prims.push(cap('body', chest, at(-2.5, -4, 0), R.chest * 0.92, R.neck, 4));
  prims.push(ball('head', hc, hr, hm, 4), ball('chin', at(7.4, -7, 0), [4, 3, 4.8], hm, 2.4));

  for (const side of [1, -1]) {
    prims.push(ball('cheek', at(2.4, -3, side * 6.6), [7.6, 6, 7.4], hm, 4), ball('muzzle', at(10.4, -4.9, side * 2.4), [3.1, 2.7, 3.1], hm, 1.6));
    const { flat = 0, turn = 0 } = side > 0 ? pose.earL : pose.earR;
    const lean = 0.34 + flat * 0.95, back = 0.1 + flat * 0.75, tall = 8.8 * (1 - flat * 0.18), wide = 5.8;
    const eu = V.norm(V.add(V.add(V.mul(hm[1], Math.cos(lean)), V.mul(hm[2], side * Math.sin(lean))), V.mul(hm[0], -Math.sin(back))));
    const ef0 = V.norm(V.add(V.mul(hm[0], Math.cos(0.3 + turn)), V.mul(hm[2], side * Math.sin(0.3 + turn))));
    const ef = V.norm(V.sub(ef0, V.mul(eu, V.dot(ef0, eu)))), es = V.cross(ef, eu);
    const base = at(-0.4, 7.2, side * 7.6), tip = V.add(base, V.mul(eu, tall)), ear = { c: base, m: [ef, eu, es] as const, w: wide, h: tall };
    // 밑동의 다섯 곳에서 귀 끝으로 모이는 가는 통 다섯. 바깥쪽일수록 뒤로 물러나 귀가 오목하다.
    for (const t of [-1, -0.5, 0, 0.5, 1]) {
      const root = V.add(base, V.add(V.mul(es, t * (wide - 1.4)), V.mul(ef, 1.2 - Math.abs(t) * (side * t > 0 ? 3.4 : 2.2))));
      prims.push(cap('ear', root, tip, 1.9, 0.85, 1.2, { ear }));
    }
  }

  for (const limb of CAT_LIMBS) {
    const { root, foot, ra, rb, toe, paw } = pose[limb], side = limb[1] === 'l' ? 1 : -1;
    prims.push(cap('leg', root, V.add(foot, [0, 1.5, 0]), ra, rb, 2.4, { side, limb }), ball('paw', V.add(foot, toe), paw, STRAIGHT, 1.4, { side, limb }));
  }
  for (const thigh of pose.thighs) prims.push(ball('thigh', thigh.c, thigh.r, STRAIGHT, 3));

  const { tail, tailR = [2.7, 2.3] } = pose, last = tail.length - 1;
  for (let i = 0; i < last; i++) prims.push(cap('tail', tail[i], tail[i + 1], lerp(tailR[0], tailR[1], i / last), lerp(tailR[0], tailR[1], (i + 1) / last), 1.6));
  return { prims, head: { c: hc, m: hm, r: hr }, face: pose.face };
}

// ─── 살 → 앞면의 깊이 ───

/** 고양이 좌표를 화면 좌표로(dir), 화면 좌표를 고양이 좌표로(back). */
export interface CatView { dir(p: CatVec): CatVec; back(q: CatVec): CatVec }

/** yaw 0 = 카메라를 본다, +90도 = 화면 오른쪽, 180도 = 등. pitch 는 카메라가 내려다보는 각. */
export function viewOf(yaw: number, pitch: number): CatView {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const to = (X: number, Y: number, Z: number): CatVec => [X, Y * cp - Z * sp, Y * sp + Z * cp];
  const f = to(sy, 0, cy), u = to(0, 1, 0), s = to(cy, 0, -sy);
  return {
    dir: (p) => [f[0] * p[0] + u[0] * p[1] + s[0] * p[2], f[1] * p[0] + u[1] * p[1] + s[1] * p[2], f[2] * p[0] + u[2] * p[1] + s[2] * p[2]],
    back: (q) => [V.dot(f, q), V.dot(u, q), V.dot(s, q)],
  };
}

/** 그림 한 장의 크기와, 발밑 원점이 놓이는 점(왼쪽 위에서). */
export const CAT_SIZE = { w: 112, h: 104, ox: 56, oy: 86 } as const;

/** 화면의 점마다 앞면의 깊이 · 살의 방향 · 어느 살인지(own, 빈 점은 -1). 살이 놓인 점은 모두 left~right · top~bottom 안에 있다. */
export interface CatRelief {
  depth: Float32Array; own: Int16Array; nx: Float32Array; ny: Float32Array; nz: Float32Array;
  left: number; right: number; top: number; bottom: number;
}

export function carveCat(prims: readonly CatPrim[], view: CatView): CatRelief {
  const { w, h, ox, oy } = CAT_SIZE, n = w * h;
  const depth = new Float32Array(n).fill(-1e9), own = new Int16Array(n).fill(-1);
  const nx = new Float32Array(n), ny = new Float32Array(n), nz = new Float32Array(n);
  let left: number = w, right = -1, top: number = h, bottom = -1;

  /** 살 하나의 한 점을 놓는다. 이미 있는 살과 깊이가 비슷하면(둘 가운데 작은 k 안) 둘을 섞어 부드럽게 잇는다. */
  const place = (at: number, i: number, k: number, z: number, ax: number, ay: number, az: number): void => {
    const was = own[at];
    if (was < 0) { depth[at] = z; own[at] = i; nx[at] = ax; ny[at] = ay; nz[at] = az; return; }
    const kk = Math.min(k, prims[was].k), diff = z - depth[at];
    if (diff >= kk) { depth[at] = z; own[at] = i; nx[at] = ax; ny[at] = ay; nz[at] = az; return; }
    if (diff <= -kk) return;
    const g = (kk - Math.abs(diff)) / kk, t = diff > 0 ? 1 - 0.5 * g : 0.5 * g;
    depth[at] = Math.max(z, depth[at]) + g * g * kk * 0.25;
    nx[at] = nx[at] * (1 - t) + ax * t;
    ny[at] = ny[at] * (1 - t) + ay * t;
    nz[at] = nz[at] * (1 - t) + az * t;
    if (diff > 0) own[at] = i;
  };

  for (let i = 0; i < prims.length; i++) {
    const o = prims[i];
    let x0: number, x1: number, y0: number, y1: number;
    if (o.kind === 0) {
      const a = view.dir(o.a), b = view.dir(o.b), { ra, rb, k } = o, dr = rb - ra, big = Math.max(ra, rb);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], L2 = ux * ux + uy * uy, L = Math.sqrt(L2), len = Math.sqrt(L2 + uz * uz) || 1;
      x0 = Math.max(0, Math.floor(ox + Math.min(a[0], b[0]) - big)); x1 = Math.min(w - 1, Math.ceil(ox + Math.max(a[0], b[0]) + big));
      y0 = Math.max(0, Math.floor(oy - Math.max(a[1], b[1]) - big)); y1 = Math.min(h - 1, Math.ceil(oy - Math.min(a[1], b[1]) + big));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - ox - a[0], py = oy - y - 0.5 - a[1];
        // 통의 어느 높이(0 = a, 1 = b)가 가장 앞에 나와 있나: 식으로 구한 두 곳(near · mid)과 양 끝 가운데 깊이가 앞선 곳.
        let near = 0, mid = 0, turn = 2;
        if (L2 > 1e-4) {
          const s = (px * ux + py * uy) / L2, perp = px * px + py * py - s * s * L2, h0 = clamp(s, 0, 1), r0 = ra + dr * h0, q2 = r0 * r0 - perp;
          if (q2 > 0) { near = clamp(s + Math.sqrt(q2) * uz / (len * L), 0, 1); mid = h0; turn = 0; }
        }
        let bh = -1, bz = 0, bq = 0;
        for (; turn < 4; turn++) {
          const hh = turn === 0 ? near : turn === 1 ? mid : turn - 2;
          const r = ra + dr * hh, ex = px - ux * hh, ey = py - uy * hh, d2 = r * r - ex * ex - ey * ey;
          if (d2 < 0) continue;
          const q = Math.sqrt(d2), z = a[2] + uz * hh + q;
          if (bh < 0 || z > bz) { bh = hh; bz = z; bq = q; }
        }
        if (bh < 0) continue;
        const r = ra + dr * bh || 1;
        place(y * w + x, i, k, bz, (px - ux * bh) / r, (py - uy * bh) / r, bq / r);
      }
    } else {
      const c = view.dir(o.c), { k, r, m } = o;
      let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0, ex = 0, ey = 0;
      for (let j = 0; j < 3; j++) {
        const v = view.dir(m[j]), q = 1 / (r[j] * r[j]);
        xx += v[0] * v[0] * q; xy += v[0] * v[1] * q; xz += v[0] * v[2] * q; yy += v[1] * v[1] * q; yz += v[1] * v[2] * q; zz += v[2] * v[2] * q;
        ex += (v[0] * r[j]) ** 2; ey += (v[1] * r[j]) ** 2;
      }
      ex = Math.sqrt(ex); ey = Math.sqrt(ey);
      x0 = Math.max(0, Math.floor(ox + c[0] - ex)); x1 = Math.min(w - 1, Math.ceil(ox + c[0] + ex));
      y0 = Math.max(0, Math.floor(oy - c[1] - ey)); y1 = Math.min(h - 1, Math.ceil(oy - c[1] + ey));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - ox - c[0], dy = oy - y - 0.5 - c[1], B = xz * dx + yz * dy;
        const disc = B * B - zz * (xx * dx * dx + 2 * xy * dx * dy + yy * dy * dy - 1);
        if (disc < 0) continue;
        const z = (Math.sqrt(disc) - B) / zz;
        const ax = xx * dx + xy * dy + xz * z, ay = xy * dx + yy * dy + yz * z, az = xz * dx + yz * dy + zz * z, l = Math.hypot(ax, ay, az) || 1;
        place(y * w + x, i, k, c[2] + z, ax / l, ay / l, az / l);
      }
    }
    if (x0 > x1 || y0 > y1) continue;
    left = Math.min(left, x0); right = Math.max(right, x1); top = Math.min(top, y0); bottom = Math.max(bottom, y1);
  }
  return { depth, own, nx, ny, nz, left, right, top, bottom };
}
