// 일회용 시안 — 뼈대가 있는 고양이를 도트로 찍는 그리개(가벼운 판). 난수 · DOM · three 를 쓰지 않는다.
//
// 고양이 좌표: x 앞(코 쪽) · y 위 · z 고양이의 왼쪽. 1 = 도트 한 점(1칸 = 64점). 바닥은 y = 0.
// 화면 좌표: X 오른쪽 · Y 위 · Z 카메라 쪽. 살은 모두 '타원 공'과 '굵기가 변하는 통' 둘로만 만든다 —
// 화면에 수직으로 보면 앞면의 깊이를 식 하나로 바로 알 수 있어서, 한 장이 1밀리초도 걸리지 않는다.

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  mix: (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)],
};

/** 머리 같은 것의 방향: 왼쪽으로 yaw, 위로 pitch, 갸웃 roll → [앞, 위, 왼쪽]. */
export const basis = (yaw, pitch, roll) => {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  const f = [cy * cp, sp, sy * cp], s0 = [-sy, 0, cy], u0 = V.cross(s0, f);
  return [f, V.add(V.mul(u0, cr), V.mul(s0, sr)), V.add(V.mul(s0, cr), V.mul(u0, -sr))];
};

export const cap = (part, a, b, ra, rb, k = 3, extra = {}) => ({ kind: 0, part, a, b, ra, rb, k, ...extra });
export const ell = (part, c, r, m = null, k = 3, extra = {}) => ({ kind: 1, part, c, r, m: m ?? [[1, 0, 0], [0, 1, 0], [0, 0, 1]], k, ...extra });

/** yaw 0 = 카메라를 본다, +90° = 화면 오른쪽, 180° = 등. pitch 는 카메라가 내려다보는 각. */
export function viewOf(yaw, pitch) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const to = ([X, Y, Z]) => [X, Y * cp - Z * sp, Y * sp + Z * cp];
  const f = to([sy, 0, cy]), u = to([0, 1, 0]), s = to([cy, 0, -sy]);
  return {
    f, u, s,
    dir: (p) => [f[0] * p[0] + u[0] * p[1] + s[0] * p[2], f[1] * p[0] + u[1] * p[1] + s[1] * p[2], f[2] * p[0] + u[2] * p[1] + s[2] * p[2]],
    back: (q) => [V.dot(f, q), V.dot(u, q), V.dot(s, q)],
  };
}

export const SIZE = { w: 112, h: 104, ox: 56, oy: 86 };

/** 살을 깊이 그림으로: 화면의 점마다 앞면의 깊이 · 방향 · 어느 살인지. */
export function rasterCat(model, { yaw = 0, pitch = 0.42, scale = 1 } = {}, size = SIZE) {
  const { w, h, ox, oy } = size, n = w * h, view = viewOf(yaw, pitch);
  const depth = new Float32Array(n).fill(-1e9), own = new Int16Array(n).fill(-1), nx = new Float32Array(n), ny = new Float32Array(n), nz = new Float32Array(n);
  const prims = model.prims;
  const place = (at, i, k, z, ax, ay, az) => {
    const was = own[at];
    if (was < 0) { depth[at] = z; own[at] = i; nx[at] = ax; ny[at] = ay; nz[at] = az; return; }
    const kk = Math.min(k, prims[was].k) * scale, diff = z - depth[at];
    if (diff >= kk) { depth[at] = z; own[at] = i; nx[at] = ax; ny[at] = ay; nz[at] = az; return; }
    if (diff <= -kk) return;
    const g = (kk - Math.abs(diff)) / kk, t = diff > 0 ? 1 - 0.5 * g : 0.5 * g;
    depth[at] = Math.max(z, depth[at]) + g * g * kk * 0.25;
    nx[at] = nx[at] * (1 - t) + ax * t; ny[at] = ny[at] * (1 - t) + ay * t; nz[at] = nz[at] * (1 - t) + az * t;
    if (diff > 0) own[at] = i;
  };
  for (let i = 0; i < prims.length; i++) {
    const o = prims[i];
    if (o.kind === 0) {
      const a = V.mul(view.dir(o.a), scale), b = V.mul(view.dir(o.b), scale), ra = o.ra * scale, rb = o.rb * scale, dr = rb - ra;
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], L2 = ux * ux + uy * uy, L = Math.sqrt(L2), len = Math.sqrt(L2 + uz * uz) || 1, big = Math.max(ra, rb);
      const x0 = Math.max(0, Math.floor(ox + Math.min(a[0], b[0]) - big)), x1 = Math.min(w - 1, Math.ceil(ox + Math.max(a[0], b[0]) + big));
      const y0 = Math.max(0, Math.floor(oy - Math.max(a[1], b[1]) - big)), y1 = Math.min(h - 1, Math.ceil(oy - Math.min(a[1], b[1]) + big));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - ox - a[0], py = oy - y - 0.5 - a[1];
        let bh = -1, bz = 0, bq = 0;
        if (L2 > 1e-4) {
          const s = (px * ux + py * uy) / L2, perp = px * px + py * py - s * s * L2, h0 = clamp(s, 0, 1), r0 = ra + dr * h0, q2 = r0 * r0 - perp;
          if (q2 > 0) {
            for (const hh of [clamp(s + Math.sqrt(q2) * uz / (len * L), 0, 1), h0]) {
              const r = ra + dr * hh, ex = px - ux * hh, ey = py - uy * hh, d2 = r * r - ex * ex - ey * ey;
              if (d2 >= 0) { const q = Math.sqrt(d2), z = a[2] + uz * hh + q; if (bh < 0 || z > bz) { bh = hh; bz = z; bq = q; } }
            }
          }
        }
        for (const hh of [0, 1]) {
          const r = ra + dr * hh, ex = px - ux * hh, ey = py - uy * hh, d2 = r * r - ex * ex - ey * ey;
          if (d2 >= 0) { const q = Math.sqrt(d2), z = a[2] + uz * hh + q; if (bh < 0 || z > bz) { bh = hh; bz = z; bq = q; } }
        }
        if (bh < 0) continue;
        const r = ra + dr * bh || 1;
        place(y * w + x, i, o.k, bz, (px - ux * bh) / r, (py - uy * bh) / r, bq / r);
      }
    } else {
      const c = V.mul(view.dir(o.c), scale), m = o.m.map((v) => view.dir(v)), r = o.r;
      let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0, ex = 0, ey = 0;
      for (let j = 0; j < 3; j++) { const v = m[j], rr = r[j] * scale, q = 1 / (rr * rr); xx += v[0] * v[0] * q; xy += v[0] * v[1] * q; xz += v[0] * v[2] * q; yy += v[1] * v[1] * q; yz += v[1] * v[2] * q; zz += v[2] * v[2] * q; ex += (v[0] * rr) ** 2; ey += (v[1] * rr) ** 2; }
      ex = Math.sqrt(ex); ey = Math.sqrt(ey);
      const x0 = Math.max(0, Math.floor(ox + c[0] - ex)), x1 = Math.min(w - 1, Math.ceil(ox + c[0] + ex)), y0 = Math.max(0, Math.floor(oy - c[1] - ey)), y1 = Math.min(h - 1, Math.ceil(oy - c[1] + ey));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - ox - c[0], dy = oy - y - 0.5 - c[1], B = xz * dx + yz * dy, disc = B * B - zz * (xx * dx * dx + 2 * xy * dx * dy + yy * dy * dy - 1);
        if (disc < 0) continue;
        const z = (Math.sqrt(disc) - B) / zz, ax = xx * dx + xy * dy + xz * z, ay = xy * dx + yy * dy + yz * z, az = xz * dx + yz * dy + zz * z, l = Math.hypot(ax, ay, az) || 1;
        place(y * w + x, i, o.k, c[2] + z, ax / l, ay / l, az / l);
      }
    }
  }
  return { w, h, ox, oy, depth, own, nx, ny, nz, prims, view, scale, model };
}

// ─── 색 ───────────────────────────────────────────────────────────────────────────────────────────

const rgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
/** 다섯 단: 깊은 그늘 · 그늘 · 바탕 · 밝음 · 빛. 어두운 쪽은 붉게, 밝은 쪽은 노랗게 돌린다. */
const ramp = (...hex) => hex.map(rgb);

export const COATS = {
  cheese: {
    name: '치즈', pattern: 'tabby', socks: true, bib: true,
    base: ramp(0xb65c2e, 0xdc8440, 0xf5a95a, 0xfdc27a, 0xffdca3), mark: ramp(0x98461f, 0xbb5f2a, 0xd97d38, 0xe6934c, 0xf0aa66),
    white: ramp(0xcfa995, 0xecd5c4, 0xfff6ea, 0xfffbf5, 0xffffff), pink: ramp(0xc9737a, 0xe29296, 0xf6b4b3, 0xfbc8c5, 0xfddad6),
    line: rgb(0x5c2c1c), lit: rgb(0x96492a), soft: rgb(0x9a4c24), wline: rgb(0xa57d6b), iris: ramp(0x55702b, 0x8fac49, 0xd2e08a), pupil: rgb(0x23160f), nose: rgb(0xe3787f), mouth: rgb(0x7d4132),
  },
  mackerel: {
    name: '고등어', pattern: 'tabby', socks: true, bib: true,
    base: ramp(0x5b5350, 0x80766f, 0xa89e93, 0xc0b6a9, 0xd7cec1), mark: ramp(0x353032, 0x494243, 0x5f5756, 0x726968, 0x877d79),
    white: ramp(0xb7ada8, 0xdad3cc, 0xfaf6f0, 0xfdfbf7, 0xffffff), pink: ramp(0xb87277, 0xd78f93, 0xf0b0af, 0xf7c5c2, 0xfbd8d4),
    line: rgb(0x2e2729), lit: rgb(0x544b4b), soft: rgb(0x4d4545), wline: rgb(0x8b807c), iris: ramp(0x86651a, 0xcb9d33, 0xf3d272), pupil: rgb(0x18120f), nose: rgb(0xd1757b), mouth: rgb(0x4f3e3b),
  },
  black: {
    name: '까만', pattern: 'solid', socks: false, bib: false,
    base: ramp(0x191720, 0x24212d, 0x353140, 0x4b4659, 0x686179), mark: ramp(0x191720, 0x24212d, 0x353140, 0x4b4659, 0x686179),
    white: ramp(0x191720, 0x24212d, 0x353140, 0x4b4659, 0x686179), pink: ramp(0x6f4d58, 0x8a636d, 0xa67e87, 0xb9949b, 0xcbaaae),
    line: rgb(0x0d0b11), lit: rgb(0x2b2836), soft: rgb(0x100e15), wline: rgb(0x0d0b11), iris: ramp(0xa9791a, 0xe6b42f, 0xffe072), pupil: rgb(0x0d0b11), nose: rgb(0x775c67), mouth: rgb(0x0d0b11),
  },
  tuxedo: {
    name: '턱시도', pattern: 'solid', socks: true, bib: true, blaze: true,
    base: ramp(0x1d1b25, 0x2a2734, 0x3d394a, 0x524d62, 0x6d667e), mark: ramp(0x1d1b25, 0x2a2734, 0x3d394a, 0x524d62, 0x6d667e),
    white: ramp(0xaea9b8, 0xd7d3de, 0xfaf8fc, 0xfdfcfe, 0xffffff), pink: ramp(0xb2717c, 0xd29099, 0xefb1b6, 0xf7c6c9, 0xfbd9da),
    line: rgb(0x121018), lit: rgb(0x302c3b), soft: rgb(0x17151d), wline: rgb(0x827d8f), iris: ramp(0x44703a, 0x7fb554, 0xc4e48e), pupil: rgb(0x121018), nose: rgb(0xda858d), mouth: rgb(0x4f434b),
  },
  calico: {
    name: '삼색', pattern: 'calico', socks: true, bib: true,
    base: ramp(0xc8aea0, 0xe8d6c8, 0xfff7ee, 0xfffcf7, 0xffffff), mark: ramp(0xae5a2c, 0xd47d3a, 0xf0a155, 0xf9b974, 0xfed19a), dark: ramp(0x2d2629, 0x3e3538, 0x53484b, 0x695e60, 0x827576),
    white: ramp(0xc8aea0, 0xe8d6c8, 0xfff7ee, 0xfffcf7, 0xffffff), pink: ramp(0xc9737a, 0xe29296, 0xf6b4b3, 0xfbc8c5, 0xfddad6),
    line: rgb(0x4e332d), lit: rgb(0x8a6a5c), soft: rgb(0x9b7766), wline: rgb(0x9b7766), iris: ramp(0x3f6a52, 0x74ad84, 0xb8e3ba), pupil: rgb(0x1c1413), nose: rgb(0xe3787f), mouth: rgb(0x7e4e43),
  },
};

const BASE = 'base', MARK = 'mark', WHITE = 'white', PINK = 'pink', DARK = 'dark';

/** 무늬는 살의 어디인지로 정한다 — 몸을 구부리면 줄무늬도 같이 휜다. */
export function materialAt(coat, o, model, p, n) {
  if (o.mat) return o.mat;
  const tag = o.part, tabby = coat.pattern === 'tabby', calico = coat.pattern === 'calico';
  if (tag === 'ear') {
    const e = o.ear, d = V.sub(p, e.c), v = V.dot(d, e.m[1]) / e.h, s = V.dot(d, e.m[2]) / e.w, u = V.dot(n, e.m[0]);
    if (u > 0.25 && v > 0.02 && Math.abs(s) < 0.74 * (1 - v) - 0.05 && v < 0.72) return PINK;
    return calico ? (o.side > 0 ? MARK : DARK) : tabby && v > 0.72 ? MARK : BASE;
  }
  if (tag === 'head' || tag === 'cheek' || tag === 'chin') {
    const { c, m, r } = model.head, d = V.sub(p, c), f = V.dot(d, m[0]) / r[0], u = V.dot(d, m[1]) / r[1], s = V.dot(d, m[2]) / r[2], a = Math.abs(s);
    if (coat.bib && f > 0.1 && u < -0.2 - a * 0.42 + (a < 0.2 ? 0.16 : 0)) return WHITE;
    if (coat.bib && tag === 'chin') return WHITE;
    if (coat.blaze && f > 0.05 && a < 0.09 + Math.max(0, 0.1 - u) * 0.5) return WHITE;
    if (tabby) {
      if (u > 0.4 && a < 0.08) return MARK;
      if (u > 0.44 - (f > 0 ? 0 : 0.3) && a > 0.235 && a < 0.385) return MARK;
      if (a > 0.7 && f < 0.62 && ((u > 0.0 && u < 0.15) || (u > -0.42 && u < -0.27))) return MARK;
    }
    if (calico) { if (s > 0.14 + Math.sin(u * 5) * 0.06 && u > -0.04) return MARK; if (s < -0.2 + Math.sin(u * 4 + 1) * 0.07 && u > 0.04) return DARK; }
    return BASE;
  }
  if (tag === 'muzzle') return coat.bib ? WHITE : BASE;
  if (tag === 'tail') {
    const ab = V.sub(o.b, o.a), t = o.t0 + (o.t1 - o.t0) * clamp(V.dot(V.sub(p, o.a), ab) / (V.dot(ab, ab) || 1), 0, 1);
    if (tabby) return t > 0.84 || (t > 0.12 && (t * 5) % 1 > 0.6) ? MARK : BASE;
    if (calico) return t > 0.72 ? DARK : t > 0.36 && t < 0.58 ? MARK : BASE;
    return coat.blaze && t > 0.88 ? WHITE : BASE;
  }
  if (tag === 'paw') return coat.socks ? WHITE : BASE;
  if (tag === 'leg') {
    const ab = V.sub(o.b, o.a), t = clamp(V.dot(V.sub(p, o.a), ab) / (V.dot(ab, ab) || 1), 0, 1);
    if (coat.socks && t > (o.front ? 0.66 : 0.74)) return WHITE;
    if (tabby && ((t > 0.14 && t < 0.27) || (t > 0.44 && t < 0.56))) return MARK;
    return calico && o.hind && o.side > 0 ? MARK : BASE;
  }
  const { spine } = model;
  let best = 1e9, t = 0, near = spine[0], dir = [1, 0, 0];
  for (let i = 0; i + 1 < spine.length; i++) {
    const a = spine[i], ab = V.sub(spine[i + 1], a), h = clamp(V.dot(V.sub(p, a), ab) / (V.dot(ab, ab) || 1), i === 0 ? -0.6 : 0, i + 2 === spine.length ? 1.6 : 1), q = V.add(a, V.mul(ab, h)), d = V.len(V.sub(p, q));
    if (d < best) { best = d; t = (i + h) / (spine.length - 1); near = q; dir = V.norm(ab); }
  }
  const up = V.norm(V.sub(model.up, V.mul(dir, V.dot(model.up, dir)))), side = V.cross(dir, up), off = V.norm(V.sub(p, near)), belly = Math.acos(clamp(V.dot(off, up), -1, 1)) / Math.PI, lr = V.dot(off, side);
  if (tag === 'thigh') {
    if (tabby) { const d = V.sub(p, o.c), l = Math.hypot(d[0], d[1]); return l > 2.4 && l < 7.4 && ((Math.atan2(d[1], d[0] + 2) * 1.5 + 6.2) % 1) > 0.66 && d[1] > -2 ? MARK : BASE; }
    return calico && o.side > 0 ? MARK : BASE;
  }
  const rear = V.dot(V.norm(V.sub(p, spine[0])), dir) < -0.35 && t <= 0;
  if (coat.bib && !rear && (belly > 0.7 || (t > 0.74 && belly > 0.5))) return WHITE;
  if (tabby) {
    if (belly < 0.075) return MARK;
    const wave = ((t * model.long / 6.6 + belly * 0.4 + 0.2) % 1 + 1) % 1;
    if (belly < 0.58 && wave > 0.6 + belly * 0.45) return MARK;
  }
  if (calico) {
    if (t < 0.42 + Math.sin(belly * 9 + 1) * 0.07 && belly < 0.66 && lr > -0.35) return MARK;
    if (t > 0.5 && t < 0.86 && belly < 0.5 + Math.sin(t * 17) * 0.08 && lr < 0.45) return DARK;
  }
  return BASE;
}

const LIGHT = V.norm([-0.52, 0.8, 0.46]);

/** 깊이 그림을 도트로: 빛을 몇 단으로 끊고, 겹친 몸 사이의 선 · 턱 밑의 그늘 · 바깥 테두리를 넣는다. */
export function paintCat(g, coat, { outline = true, light = LIGHT, whiskers = true } = {}) {
  const { w, h, depth, own, nx, ny, nz, prims, view, model, scale, ox, oy } = g, n = w * h;
  const tone = new Int8Array(n).fill(-1), mat = new Array(n).fill(null), out = new Uint8ClampedArray(n * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const at = j * w + i;
    if (own[at] < 0) continue;
    const l0 = Math.hypot(nx[at], ny[at], nz[at]) || 1, N = [nx[at] / l0, ny[at] / l0, nz[at] / l0];
    const p = V.mul(view.back([i + 0.5 - ox, oy - j - 0.5, depth[at]]), 1 / scale), o = prims[own[at]];
    mat[at] = materialAt(coat, o, model, p, view.back(N));
    let l = V.dot(N, light) + (o.lift ?? 0) - clamp((4 - p[1]) / 4, 0, 1) * 0.12;
    // 턱 밑 · 배 밑: 빛이 오는 쪽(왼쪽 위)에 훨씬 앞으로 나온 살이 있으면 그늘.
    const si = i - Math.round(1.6 * scale), sj = j - Math.round(3.4 * scale);
    if (sj >= 0 && si >= 0 && own[sj * w + si] >= 0 && depth[sj * w + si] - depth[at] > 3.4 * scale) l -= 0.42;
    tone[at] = l < -0.2 ? 0 : l < 0.26 ? 1 : l < 0.82 ? 2 : l < 0.965 ? 3 : 4;
  }
  for (let pass = 0; pass < 2; pass++) {
    const copy = tone.slice();
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      const at = j * w + i;
      if (copy[at] < 0) continue;
      let count = 0, same = 0; const seen = [0, 0, 0, 0, 0];
      for (const k of [at - 1, at + 1, at - w, at + w]) if (copy[k] >= 0) { count++; seen[copy[k]]++; if (copy[k] === copy[at]) same++; }
      if (count >= 3 && same <= 1) { let top = 0; for (let q = 1; q < 5; q++) if (seen[q] > seen[top]) top = q; if (seen[top] >= 2) tone[at] = top; }
    }
  }
  { const copy = mat.slice(); for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const at = j * w + i; if (!copy[at]) continue; const a = copy[at - 1], b = copy[at + 1], c = copy[at - w], d = copy[at + w]; if (a && b && c && d && a !== copy[at] && b !== copy[at] && c !== copy[at] && d !== copy[at] && (a === b || c === d)) mat[at] = a === b ? a : c; } }
  const put = (at, c, a = 255) => { out[at * 4] = c[0]; out[at * 4 + 1] = c[1]; out[at * 4 + 2] = c[2]; out[at * 4 + 3] = a; };
  for (let at = 0; at < n; at++) if (own[at] >= 0) put(at, coat[mat[at]][tone[at]]);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const at = j * w + i;
    if (own[at] < 0) continue;
    let gap = 0;
    if (i > 0 && own[at - 1] >= 0) gap = Math.max(gap, depth[at - 1] - depth[at]);
    if (i < w - 1 && own[at + 1] >= 0) gap = Math.max(gap, depth[at + 1] - depth[at]);
    if (j > 0 && own[at - w] >= 0) gap = Math.max(gap, depth[at - w] - depth[at]);
    if (j < h - 1 && own[at + w] >= 0) gap = Math.max(gap, depth[at + w] - depth[at]);
    const mine = prims[own[at]].limb;
    if (mine && gap <= 3.4 * scale) for (const k of [i > 0 ? at - 1 : -1, i < w - 1 ? at + 1 : -1]) { if (k < 0 || own[k] < 0) continue; const other = prims[own[k]].limb; if (other && other !== mine && (depth[k] > depth[at] || (depth[k] === depth[at] && k < at))) { put(at, mat[at] === WHITE ? coat.white[0] : coat[mat[at]][0]); break; } }
    if (gap > 3.4 * scale) put(at, mat[at] === WHITE ? coat.white[0] : gap > 5.4 * scale ? coat.soft : coat[mat[at]][0]);
  }
  drawFace(g, coat, out, mat, whiskers);
  if (outline) {
    const solid = new Uint8Array(n);
    for (let at = 0; at < n; at++) solid[at] = own[at] >= 0 ? 1 : 0;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const at = j * w + i;
      if (solid[at]) continue;
      const L = i > 0 && solid[at - 1], R = i < w - 1 && solid[at + 1], U = j > 0 && solid[at - w], D = j < h - 1 && solid[at + w];
      if (!L && !R && !U && !D) continue;
      const white = (!L || mat[at - 1] === WHITE) && (!R || mat[at + 1] === WHITE) && (!U || mat[at - w] === WHITE) && (!D || mat[at + w] === WHITE);
      // 빛을 받는 위쪽 · 왼쪽 테두리는 한 단 부드럽게.
      put(at, white ? coat.wline : (D && !U && !L) ? coat.lit : coat.line);
    }
  }
  return { w, h, data: out, ox, oy, g };
}

// ─── 얼굴: 작은 도트를 또박또박 찍는다 ─────────────────────────────────────────────────────────────

export function drawFace(g, coat, out, mat, whiskers) {
  const { w, h, view, model, scale, ox, oy, depth, own } = g, { head, face } = model;
  if (!face) return;
  const m = head.m.map((v) => view.dir(v)), c = V.mul(view.dir(head.c), scale), r = V.mul(head.r, scale), dark = coat.pattern === 'solid' && !coat.blaze;
  const put = (x, y, color, a = 1) => { if (color === coat.iris[0] || color === coat.iris[1] || color === coat.iris[2]) (g.glow ??= []).push(Math.round(y) * w + Math.round(x)); x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return; const at = (y * w + x) * 4; if (own[y * w + x] < 0) return; for (let k = 0; k < 3; k++) out[at + k] = lerp(out[at + k], color[k], a); };
  const on = (a, b, lift = 0) => {
    const d = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)], q = [d[0] * (r[0] + lift), d[1] * (r[1] + lift), d[2] * (r[2] + lift)];
    const p = V.add(c, V.add(V.add(V.mul(m[0], q[0]), V.mul(m[1], q[1])), V.mul(m[2], q[2])));
    const nn = V.norm(V.add(V.add(V.mul(m[0], d[0] / r[0]), V.mul(m[1], d[1] / r[1])), V.mul(m[2], d[2] / r[2])));
    return { x: ox + p[0], y: oy - p[1], z: p[2], see: nn[2] };
  };
  const hidden = (at, slack = 5) => { const x = Math.floor(at.x), y = Math.floor(at.y); return x < 0 || y < 0 || x >= w || y >= h || depth[y * w + x] > at.z + slack * scale; };
  const { open = 1, pupil = 0.74, look = [0, 0], style = 'open' } = face.eyes;
  // 얼굴의 아래쪽이 화면의 어느 쪽인가 → 눈 · 입을 90도씩 돌려 찍는다(머리가 누워도 점이 또렷하다).
  const tilt = Math.abs(m[1][0]) > Math.abs(m[1][1]) * 1.25 && Math.abs(m[1][0]) > 0.45, ey = tilt ? [m[1][0] > 0 ? -1 : 1, 0] : [0, m[1][1] < -0.25 ? -1 : 1], ex = tilt ? [0, 1] : [1, 0];
  const SPREAD = face.spread ?? 0.46, LOW = face.low ?? -0.1, turn = m[0][0];
  const eyes = [1, -1].map((side) => ({ side, at: on(side * SPREAD, LOW), a: on(side * SPREAD - 0.22, LOW), b: on(side * SPREAD + 0.22, LOW) })).filter((e) => e.at.see > 0.1 && !hidden(e.at));
  if (!tilt && eyes.length === 2 && Math.abs(eyes[0].at.y - eyes[1].at.y) < 1.2) { const y = Math.round((eyes[0].at.y + eyes[1].at.y) / 2 * 2) / 2; eyes[0].at.y = eyes[1].at.y = y; }
  // 앞을 볼 때는 두 눈을 가운데 금에서 같은 거리에 둔다.
  if (!tilt && eyes.length === 2 && Math.abs(turn) < 0.12) { const mid = Math.round(eyes[0].at.x + eyes[1].at.x) / 2, half = Math.round(Math.abs(eyes[0].at.x - eyes[1].at.x)) / 2; for (const e of eyes) e.at.x = mid + (e.at.x > mid ? half : -half); }
  const mid = on(0, LOW), size = scale;
  for (const eye of eyes) {
    const squeeze = clamp((tilt ? Math.abs(eye.b.y - eye.a.y) : Math.abs(eye.b.x - eye.a.x)) / (0.44 * r[2] * 0.86), 0.34, 1), ew = Math.max(2, Math.round(7 * size * squeeze)), eh = Math.max(2, Math.round(8 * size));
    const ox0 = Math.round(eye.at.x - (tilt ? eh : ew) / 2), oy0 = Math.round(eye.at.y - (tilt ? ew : eh) / 2), x0 = 0, y0 = 0, outer = (tilt ? eye.at.y > mid.y : eye.at.x > mid.x) ? 1 : -1, dot = (i, j, color, a) => put(ox0 + (ex[0] ? i : ey[0] > 0 ? j : eh - 1 - j), oy0 + (ex[1] ? i : ey[1] > 0 ? j : eh - 1 - j), color, a), ink = dark ? coat.base[4] : coat.pupil;
    if (style === 'happy' || style === 'sleep' || open < 0.22 || face.eyes.shut === eye.side) {
      const up = style === 'happy', y = y0 + Math.round(eh * 0.56);
      for (let i = 0; i < ew; i++) { const t = (i + 0.5 - ew / 2) / (ew / 2), bend = Math.round(t * t * 1.7 * (up ? 1 : -1)); dot(x0 + i, y + bend + (up ? -1 : 0), ink); }
      dot(x0 + (outer > 0 ? ew : -1), y + (up ? 1 : -2), ink, 0.75);
      continue;
    }
    const cut = Math.round((1 - clamp(open, 0, 1)) * eh * 0.7), rows = eh - cut;
    for (let j = cut; j < eh; j++) for (let i = 0; i < ew; i++) {
      const edgeY = j === cut || j === eh - 1, edgeX = i === 0 || i === ew - 1;
      if (edgeY && edgeX && ew > 2 && rows > 2) continue;
      const u = (i + 0.5 - ew / 2) / (ew / 2) - look[0] * 0.34, v = (j + 0.5 - eh / 2) / (eh / 2) + look[1] * 0.3;
      const inside = (u / Math.max(0.22, pupil)) ** 2 + (v / Math.max(0.82, pupil * 1.05)) ** 2 < 1;
      dot(x0 + i, y0 + j, inside ? coat.pupil : v < -0.35 ? coat.iris[0] : v < 0.4 ? coat.iris[1] : coat.iris[2]);
    }
    // 윗눈꺼풀과 바깥 눈꼬리: 눈이 또렷해진다.
    for (let i = ew > 3 ? 1 : 0; i < (ew > 3 ? ew - 1 : ew); i++) dot(x0 + i, y0 + cut, coat.pupil);
    dot(x0 + (outer > 0 ? ew - 1 : 0), y0 + cut + 1, coat.pupil);
    if (rows >= 4 && ew >= 3) {
      const hx = x0 + (ew >= 5 ? 1 : 0) + (look[0] > 0.5 ? 1 : 0), hy = y0 + cut + 1;
      dot(hx, hy, [255, 255, 255]); if (rows >= 6) dot(hx, hy + 1, [255, 255, 255]);
      if (rows < 6 && ew >= 5) dot(hx + 1, hy, [255, 255, 255]);
      if (rows >= 6 && ew >= 5) { dot(hx + 1, hy, [255, 255, 255]); dot(hx + 1, hy + 1, [255, 255, 255]); dot(x0 + ew - 2, y0 + eh - 2, [255, 255, 255], 0.72); }
    }
  }
  const nose = on(0, -0.3, 2.4 * scale);
  if (nose.see > 0.02 && !hidden(nose, 6)) {
    const nx0 = Math.round(nose.x - 0.5), ny0 = Math.round(nose.y - 0.5), x = 0, y = 0, k = coat.mouth, side = Math.abs(turn) > 0.62 && !tilt, dot = (i, j, color, a) => put(nx0 + ex[0] * i + ey[0] * j, ny0 + ex[1] * i + ey[1] * j, color, a);
    dot(x, y, coat.nose); if (!side || turn > 0) dot(x - 1, y, coat.nose); if (!side || turn < 0) dot(x + 1, y, coat.nose); dot(x, y + 1, coat.nose);
    const mouth = face.mouth ?? 'w', R = turn < 0.7, L = turn > -0.7;
    if (mouth === 'w') {
      dot(x, y + 2, k, 0.85);
      if (R) { dot(x + 1, y + 3, k); dot(x + 2, y + 3, k); if (turn < 0.45) dot(x + 3, y + 2, k, 0.8); }
      if (L) { dot(x - 1, y + 3, k); dot(x - 2, y + 3, k); if (turn > -0.45) dot(x - 3, y + 2, k, 0.8); }
    } else if (mouth === 'yawn') {
      for (let j = 0; j < 6; j++) for (let i = -2; i <= 2; i++) { if ((j === 5 || j === 0) && Math.abs(i) === 2) continue; dot(x + i, y + 2 + j, j >= 3 && Math.abs(i) < 2 ? [240, 130, 138] : [122, 42, 48]); }
      dot(x - 1, y + 2, [255, 255, 255]); dot(x + 1, y + 2, [255, 255, 255]);
    } else {
      for (let j = 0; j < 3; j++) for (let i = -1; i <= 1; i++) dot(x + i, y + 2 + j, j === 2 && i ? coat.mouth : j >= 1 ? [240, 130, 138] : [122, 42, 48]);
      if (mouth === 'tongue') { dot(x, y + 4, [248, 148, 156]); dot(x, y + 5, [248, 148, 156]); }
    }
  }
  if (face.blush) for (const side of [1, -1]) { const at = on(side * 0.95, -0.34); if (at.see > 0.3 && !hidden(at)) { const x = Math.round(at.x - 1), y = Math.round(at.y); for (const [i, j] of [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]]) put(x + i, y + j, [244, 132, 132], j ? 0.22 : 0.34); } }
  if (whiskers && scale >= 0.8) for (const side of [1, -1]) for (const [b, tilt] of [[-0.3, 0.1], [-0.42, -0.14]]) {
    const at = on(side * 0.72, b, 1);
    if (at.see < 0.12 || hidden(at, 6)) continue;
    const dir = V.add(V.mul(m[2], side * 1), V.add(V.mul(m[0], 0.1), V.mul(m[1], tilt)));
    for (let i = 2; i < 9 * scale; i++) { const x = Math.round(at.x + dir[0] * i), y = Math.round(at.y - dir[1] * i), k = y * w + x; if (x < 0 || y < 0 || x >= w || y >= h) break; const o = k * 4, a = i > 6 * scale ? 0.45 : 0.8, wc = dark ? [190, 186, 204] : [255, 252, 246]; if (own[k] >= 0) { if (mat[k] === WHITE) continue; for (let q = 0; q < 3; q++) out[o + q] = lerp(out[o + q], wc[q], a * 0.75); } else { out[o] = wc[0]; out[o + 1] = wc[1]; out[o + 2] = wc[2]; out[o + 3] = Math.round(a * 200); } }
  }
}

// ─── 뼈대 → 살 ────────────────────────────────────────────────────────────────────────────────────

/** 자세(pose)를 살로 바꾼다. */
export function buildCat(pose) {
  const prims = [], { hip, belly, chest, head: hc } = pose, up = pose.up ?? [0, 1, 0], R = { hip: 8.4, belly: 8.4, chest: 7.8, neck: 6.4, ...(pose.r ?? {}) };
  prims.push(cap('body', hip, belly, R.hip, R.belly, 5), cap('body', belly, chest, R.belly, R.chest, 5));
  const hm = basis(pose.hy ?? 0, pose.hp ?? 0, pose.hr ?? 0), hr = pose.headR ?? [12, 11, 14.8];
  const at = (f, u, s) => V.add(hc, V.add(V.add(V.mul(hm[0], f), V.mul(hm[1], u)), V.mul(hm[2], s)));
  prims.push(cap('body', chest, at(-2.5, -4, 0), R.chest * 0.92, R.neck, 4));
  prims.push(ell('head', hc, hr, hm, 4), ell('chin', at(7.4, -7, 0), [4, 3, 4.8], hm, 2.4));
  for (const side of [1, -1]) {
    prims.push(ell('cheek', at(2.4, -3, side * 6.6), [7.6, 6, 7.4], hm, 4, { side }), ell('muzzle', at(10.4, -4.9, side * 2.4), [3.1, 2.7, 3.1], hm, 1.6, { side, lift: 0.08 }));
    const e = (side > 0 ? pose.earL : pose.earR) ?? {}, flat = e.flat ?? 0, turn = e.turn ?? 0, lean = 0.34 + flat * 0.95, back = 0.1 + flat * 0.75, tall = 8.8 * (1 - flat * 0.18), wide = 5.8;
    const eu = V.norm(V.add(V.add(V.mul(hm[1], Math.cos(lean)), V.mul(hm[2], side * Math.sin(lean))), V.mul(hm[0], -Math.sin(back))));
    const ef0 = V.norm(V.add(V.mul(hm[0], Math.cos(0.3 + turn)), V.mul(hm[2], side * Math.sin(0.3 + turn)))), ef = V.norm(V.sub(ef0, V.mul(eu, V.dot(ef0, eu)))), es = V.cross(ef, eu);
    const base = at(-0.4, 7.2, side * 7.6), info = { c: base, m: [ef, eu, es], w: wide, h: tall }, tip = V.add(base, V.add(V.mul(eu, tall), V.mul(es, 0)));
    for (const t of [-1, -0.5, 0, 0.5, 1]) prims.push(cap('ear', V.add(base, V.add(V.mul(es, t * (wide - 1.4)), V.mul(ef, 1.2 - Math.abs(t) * (side * t > 0 ? 3.4 : 2.2)))), tip, 1.9, 0.85, 1.2, { ear: info, side }));
  }
  for (const key of ['fl', 'fr', 'bl', 'br']) {
    const leg = pose[key];
    if (!leg) continue;
    const front = key[0] === 'f', side = key[1] === 'l' ? 1 : -1, ra = leg.ra ?? (front ? 3.4 : 4), rb = leg.rb ?? 2.6;
    if (leg.knee) { prims.push(cap('leg', leg.root, leg.knee, ra, (ra + rb) / 2, 2.4, { front, hind: !front, side, half: 0, limb: key }), cap('leg', leg.knee, V.add(leg.foot, [0, 1.5, 0]), (ra + rb) / 2, rb, 2, { front, hind: !front, side, half: 1, limb: key })); }
    else prims.push(cap('leg', leg.root, V.add(leg.foot, [0, 1.5, 0]), ra, rb, 2.4, { front, hind: !front, side, limb: key }));
    prims.push(ell('paw', V.add(leg.foot, leg.toe ?? [1.3, 1.9, 0]), leg.paw ?? [3.6, 2.4, 3], leg.pm ?? null, 1.4, { side, front, limb: key }));
  }
  for (const t of pose.thighs ?? []) prims.push(ell('thigh', t.c, t.r, t.m ?? null, t.k ?? 3, { side: t.side }));
  const tail = pose.tail, tr = pose.tailR ?? [2.7, 2.3];
  for (let i = 0; i + 1 < tail.length; i++) { const t0 = i / (tail.length - 1), t1 = (i + 1) / (tail.length - 1); prims.push(cap('tail', tail[i], tail[i + 1], lerp(tr[0], tr[1], t0), lerp(tr[0], tr[1], t1), 1.6, { t0, t1 })); }
  return { prims, spine: [hip, belly, chest], long: V.len(V.sub(belly, hip)) + V.len(V.sub(chest, belly)), up, head: { c: hc, m: hm, r: hr }, face: pose.face };
}

export function drawCat(pose, view, coat, opts = {}) { return paintCat(rasterCat(buildCat(pose), view, opts.size ?? SIZE), coat, opts); }
