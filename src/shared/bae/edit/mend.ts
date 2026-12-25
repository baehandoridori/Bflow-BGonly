/**
 * 표시한 곳만 끼우기 (설계 7.2). 그림 모델은 그림 전체를 새로 그려 준다. 거기서 표시한 자리만 떼어 지금 그림에 넣는다.
 * 이음매는 그은 선이 아니다: '꼭 새 그림'인 안쪽과 '꼭 지금 그림'인 바깥 사이에서, 두 그림이 비슷한 곳을 따라 저절로 정해진다.
 * 표시에서 REACH 칸 바깥은 지금 그림의 바이트를 그대로 둔다. 계산만 하므로 일꾼(engines/mendWorker.ts)과 시험이 그대로 부른다.
 */
import type { BaeEditMark } from './marks.ts';
import { findFit, mapOf, type MendFit } from './mendFit.ts';
import { MEND, cellColors, cellIndex, changedShare, colorDiff, distTo, growCells, markCells, mendGrid, type BaePixels, type MendGrid, type MendMap, type MendTint } from './mendGrid.ts';

export { MEND, changedShare, diffCells, markCells, mendGrid, type BaePixels, type MendGrid } from './mendGrid.ts';
export { findFit, type MendFit } from './mendFit.ts';

export interface BaeMended {
  pic: BaePixels;
  /** 달라진 칸의 몫(%): 표시 안에서, 표시 밖에서 (밖은 늘 0) */
  inside: number; outside: number;
  /** 표시마다 새 그림이 들어갈 수 있던 칸 (번호는 거기 걸친 물건까지 넓힌다) */
  areas: { n: number; cells: Uint8Array }[];
  fit: MendFit;
}

/** 둘레 6~14칸의 색 차이: 그림 모델이 전체 색을 조금 옮겨 온 만큼 조각에 더한다. 정말 달라진 칸은 빼고 잰다. */
function ringTint(shape: Uint8Array, skip: Uint8Array, base: Float32Array, fresh: Float32Array, g: MendGrid): MendTint {
  const far = distTo(shape, g); const sum = [0, 0, 0]; let n = 0; let all = 0;
  for (let i = 0; i < far.length; i++) {
    if (far[i] <= MEND.CORE || far[i] > MEND.REACH || skip[i]) continue;
    all++; const d = [0, 1, 2].map((c) => base[i * 3 + c] - fresh[i * 3 + c]); if (Math.max(...d.map(Math.abs)) > 40) continue;
    n++; d.forEach((v, c) => { sum[c] += v; });
  }
  if (n < 40 || n < all * 0.15) return [0, 0, 0];
  const [r, gg, b] = sum.map((v) => Math.min(12, Math.max(-12, v / n))); return [r, gg, b];
}

/** 번호만 찍은 자리: 거기 걸친 '달라진 덩어리'를 따라 넓힌다. 둘레까지 더해 그림의 12% 를 넘으면 번호에서 먼 쪽부터 뺀다. */
function spread(shape: Uint8Array, d: Uint8Array, g: MendGrid): Uint8Array {
  const got = shape.slice(); const line: number[] = []; for (let i = 0; i < got.length; i++) if (got[i] && d[i] > MEND.DIFF) line.push(i);
  for (let k = 0; k < line.length; k++) around(line[k], g, (j) => { if (!got[j] && d[j] > MEND.DIFF) { got[j] = 1; line.push(j); } });
  const share = (c: Uint8Array) => growCells(c, g, MEND.REACH).reduce((s, v) => s + v, 0) / c.length;
  const whole = growCells(growCells(got, g, 3), g, -3);   // 덩어리 안의 작은 구멍은 메운다
  if (share(whole) <= MEND.PIN_MAX) return whole;
  const far = distTo(shape, g); const upTo = (r: number) => whole.map((v, i) => (v && far[i] <= r ? 1 : 0)); let lo = 0; let hi = 200;
  for (let k = 0; k < 9; k++) { const mid = (lo + hi) / 2; if (share(upTo(mid)) <= MEND.PIN_MAX) lo = mid; else hi = mid; }
  return upTo(lo);
}
function around(i: number, g: MendGrid, f: (j: number) => void) {
  const x = i % g.w; if (x) f(i - 1); if (x < g.w - 1) f(i + 1); if (i >= g.w) f(i - g.w); if (i < g.w * (g.h - 1)) f(i + g.w);
}

/** 어느 칸이 새 그림에서 오나. 많이 다른 칸부터 이웃의 편을 따라가므로, 두 편은 두 그림이 비슷한 곳에서 만난다. */
function seam(core: Uint8Array, reach: Uint8Array, d: Uint8Array, g: MendGrid): Uint8Array {
  const side = new Int8Array(d.length).fill(-1); const lines: number[][] = Array.from({ length: 256 }, () => []);
  for (let i = 0; i < side.length; i++) if (core[i]) side[i] = 1; else if (!reach[i]) side[i] = 0;
  for (let i = 0; i < side.length; i++) if (side[i] >= 0) around(i, g, (j) => { if (side[j] < 0) lines[255 - d[j]].push(j, side[i]); });
  for (let level = 0; level < 256; level++) for (let k = 0; k < lines[level].length; k += 2) {
    const i = lines[level][k]; if (side[i] >= 0) continue; side[i] = lines[level][k + 1];
    around(i, g, (j) => { if (side[j] < 0) lines[Math.max(level, 255 - d[j])].push(j, side[i]); });
  }
  return Uint8Array.from(side, (v) => (v === 1 ? 1 : 0));
}

/** 가장자리를 한 칸 부드럽게 ([1,2,1]/4 를 가로 · 세로로 한 번씩). */
function soften(on: Uint8Array, g: MendGrid): Float32Array {
  let v = Float32Array.from(on);
  for (const step of [1, g.w]) {
    const next = new Float32Array(v.length);
    for (let i = 0; i < v.length; i++) {
      const lo = step === 1 ? i % g.w > 0 : i >= g.w; const hi = step === 1 ? i % g.w < g.w - 1 : i < v.length - g.w;
      next[i] = ((lo ? v[i - step] : v[i]) + 2 * v[i] + (hi ? v[i + step] : v[i])) / 4;
    }
    v = next;
  }
  return v;
}

/** 칸 자리의 값을 점으로 늘릴 때 점마다 볼 두 칸과 둘째의 몫 */
function between(n: number, cells: number): { a: Int32Array; b: Int32Array; t: Float32Array } {
  const a = new Int32Array(n); const b = new Int32Array(n); const t = new Float32Array(n);
  for (let i = 0; i < n; i++) { const u = Math.min(cells - 1, Math.max(0, ((i + 0.5) * cells) / n - 0.5)); a[i] = Math.floor(u); b[i] = Math.min(cells - 1, a[i] + 1); t[i] = u - a[i]; }
  return { a, b, t };
}

/** 점 네 개의 몫 (Catmull-Rom: 반 점을 옮겨도 선이 흐려지지 않는다) */
function cubic(t: number, out: Float64Array) {
  const u = t * t; const v = u * t; out[0] = (-v + 2 * u - t) / 2; out[1] = (3 * v - 5 * u + 2) / 2; out[2] = (-3 * v + 4 * u + t) / 2; out[3] = (v - u) / 2;
}

/** 새 그림을 몫(soft)만큼 얹는다. cells 밖의 점은 읽지도 쓰지도 않는다. */
function paste(pic: BaePixels, next: BaePixels, map: MendMap | null, soft: Float32Array, cells: Uint8Array, add: MendTint, g: MendGrid) {
  const { w, h, data } = pic; const src = next.data; const X = between(w, g.w); const Y = between(h, g.h); const ix = cellIndex(w, g.w); const iy = cellIndex(h, g.h);
  const wx = new Float64Array(4); const wy = new Float64Array(4); const at = (v: number, n: number) => (v < 0 ? 0 : v >= n ? n - 1 : v);
  let x0 = g.w; let x1 = -1; let y0 = g.h; let y1 = -1;
  for (let i = 0; i < cells.length; i++) if (cells[i]) { const x = i % g.w; const y = (i - x) / g.w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  for (let y = 0; y < h; y++) {
    if (iy[y] < y0 || iy[y] > y1) continue; const ra = Y.a[y] * g.w; const rb = Y.b[y] * g.w; const ty = Y.t[y]; const row = iy[y] * g.w;
    for (let x = 0; x < w; x++) {
      if (ix[x] < x0 || ix[x] > x1 || !cells[row + ix[x]]) continue; const tx = X.t[x];
      const m = (soft[ra + X.a[x]] * (1 - tx) + soft[ra + X.b[x]] * tx) * (1 - ty) + (soft[rb + X.a[x]] * (1 - tx) + soft[rb + X.b[x]] * tx) * ty; if (m <= 0) continue;
      const o = (y * w + x) * 4; let r: number; let gg: number; let b: number;
      if (!map) { r = src[o]; gg = src[o + 1]; b = src[o + 2]; } else {
        const qx = map.k * x + map.bx; const qy = map.k * y + map.by; const fx = Math.floor(qx); const fy = Math.floor(qy); cubic(qx - fx, wx); cubic(qy - fy, wy); r = gg = b = 0;
        for (let j = 0; j < 4; j++) { const line = at(fy - 1 + j, h) * w; for (let i = 0; i < 4; i++) { const k = wx[i] * wy[j]; const s = (line + at(fx - 1 + i, w)) * 4; r += src[s] * k; gg += src[s + 1] * k; b += src[s + 2] * k; } }
      }
      data[o] += (r + add[0] - data[o]) * m; data[o + 1] += (gg + add[1] - data[o + 1]) * m; data[o + 2] += (b + add[2] - data[o + 2]) * m;
    }
  }
}

/** 크기가 다른 그림을 지금 그림의 크기로 (줄일 때는 겹치는 점을 모두 섞는다). */
function resize(p: BaePixels, w: number, h: number): BaePixels {
  const plan = (from: number, to: number) => Array.from({ length: to }, (_, i) => {
    const k = from / to; const mid = (i + 0.5) * k - 0.5; const r = Math.max(1, k); const list: [number, number][] = []; let sum = 0;
    for (let s = Math.ceil(mid - r); s <= mid + r; s++) { const v = 1 - Math.abs(s - mid) / r; if (v > 0) { list.push([Math.min(from - 1, Math.max(0, s)), v]); sum += v; } }
    return list.map(([s, v]) => [s, v / sum] as const);
  });
  const px = plan(p.w, w); const py = plan(p.h, h); const mid = new Float32Array(w * p.h * 4); const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < w; x++) for (const [s, v] of px[x]) for (let c = 0; c < 4; c++) mid[(y * w + x) * 4 + c] += p.data[(y * p.w + s) * 4 + c] * v;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) { let t = 0; for (const [s, v] of py[y]) t += mid[(s * w + x) * 4 + c] * v; data[(y * w + x) * 4 + c] = t; }
  return { w, h, data };
}

export function mendPicture(cur: BaePixels, next: BaePixels, marks: readonly BaeEditMark[]): BaeMended {
  const g = mendGrid(cur.w, cur.h); const pic: BaePixels = { w: cur.w, h: cur.h, data: cur.data.slice() }; const mine = marks.filter((m) => !m.keep); const areas: BaeMended['areas'] = [];
  if (!mine.length) return { pic, inside: 0, outside: 0, areas, fit: { dx: 0, dy: 0, scale: 1 } };
  const src = next.w === cur.w && next.h === cur.h ? next : resize(next, cur.w, cur.h); const fit = findFit(cur, src, marks); const map = mapOf(fit, cur.w, cur.h);
  const base = cellColors(cur, g); const fresh = cellColors(src, g, map); const n = g.w * g.h;
  const hold = new Uint8Array(n); for (const m of marks) if (m.keep) markCells(m, g, MEND.KEEP).forEach((v, i) => { hold[i] |= v; });
  const shapes = mine.map((m) => markCells(m, g));
  mine.forEach((m, at) => {
    const skip = hold.slice(); shapes.forEach((s, k) => { if (k !== at) growCells(s, g, 2).forEach((v, i) => { skip[i] |= v; }); });
    let shape = shapes[at]; let add = ringTint(shape, skip, base, fresh, g);
    if (m.kind === 'pin') { shape = spread(shape, colorDiff(base, fresh, add), g); add = ringTint(shape, skip, base, fresh, g); }
    const cells = growCells(shape, g, MEND.REACH); let core = growCells(shape, g, -MEND.CORE); if (!core.includes(1)) core = shape;
    // 두 칸 덜 간다: 부드럽게 하는 한 칸과 점으로 늘리는 반 칸까지 REACH 안에 든다
    const on = seam(core, growCells(shape, g, MEND.REACH - 2), colorDiff(base, fresh, add), g); for (let i = 0; i < n; i++) if (hold[i]) on[i] = 0;
    const soft = soften(on, g); paste(pic, src, map, soft, cells, add, g);
    for (let i = 0; i < n; i++) if (soft[i] && cells[i]) for (let c = 0; c < 3; c++) base[i * 3 + c] += (fresh[i * 3 + c] + add[c] - base[i * 3 + c]) * soft[i];   // 겹친 다음 표시는 이미 끼운 그림을 지금 그림으로 본다
    areas.push({ n: m.n, cells });
  });
  const open = new Uint8Array(n); for (const a of areas) a.cells.forEach((v, i) => { open[i] |= v; });
  return { pic, inside: changedShare(cur, pic, open).inside, outside: touched(cur, pic, open, g), areas, fit };
}

/** 달라진 곳 보기: after 에서 before 와 다른 자리에만 색이 남고 나머지는 흐린 회색이다. 두 그림의 크기는 달라도 된다. */
export function changedOnly(before: BaePixels, after: BaePixels): BaePixels {
  const g = mendGrid(after.w, after.h); const { w, h } = after; const data = new Uint8ClampedArray(after.data.length); const X = between(w, g.w); const Y = between(h, g.h);
  const on = colorDiff(cellColors(before, g), cellColors(after, g)).map((v) => (v > MEND.DIFF ? 1 : 0));
  const soft = soften(growCells(growCells(on, g, 3), g, -2), g);   // 바뀐 물건 안에 남은 작은 구멍은 메운다 (얼룩져 보이지 않게)
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const a = Y.a[y] * g.w; const b = Y.b[y] * g.w; const tx = X.t[x]; const ty = Y.t[y];
    const m = (soft[a + X.a[x]] * (1 - tx) + soft[a + X.b[x]] * tx) * (1 - ty) + (soft[b + X.a[x]] * (1 - tx) + soft[b + X.b[x]] * tx) * ty;
    const calm = 34 + (0.3 * after.data[i] + 0.59 * after.data[i + 1] + 0.11 * after.data[i + 2]) * 0.42;
    for (let c = 0; c < 3; c++) data[i + c] = calm + (after.data[i + c] - calm) * m; data[i + 3] = 255;
  }
  return { w, h, data };
}

/** 끼울 수 있던 자리의 테두리 (칸 하나가 점 둘, 안팎이 비치는 그림): 흰 줄 바깥에 어두운 줄이라 어느 그림 위에서도 보인다. */
export function areaLine(cells: Uint8Array, g: MendGrid): BaePixels {
  const w = g.w * 2; const h = g.h * 2; const data = new Uint8ClampedArray(w * h * 4); const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : cells[(y >> 1) * g.w + (x >> 1)]);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const near = at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1); const me = at(x, y);
    if (me && near < 4) data.set([255, 255, 255, 255], i); else if (!me && near) data.set([20, 20, 24, 150], i);
  }
  return { w, h, data };
}

/** 표시 밖에서 한 바이트라도 달라진 점의 몫(%). 달라 보이는지가 아니라 정말 그대로인지를 센다. */
function touched(a: BaePixels, b: BaePixels, open: Uint8Array, g: MendGrid): number {
  const ix = cellIndex(a.w, g.w); const iy = cellIndex(a.h, g.h); let n = 0; let all = 0;
  for (let y = 0, i = 0; y < a.h; y++) for (let x = 0; x < a.w; x++, i += 4) {
    if (open[iy[y] * g.w + ix[x]]) continue; all++;
    if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2] || a.data[i + 3] !== b.data[i + 3]) n++;
  }
  return all ? (n / all) * 100 : 0;
}
