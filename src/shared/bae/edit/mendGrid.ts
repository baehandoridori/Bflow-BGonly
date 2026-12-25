/**
 * 끼우기의 칸 (설계 7.2): 그림을 긴 변 400칸으로 보고, 표시를 칸으로 바꾸고, 칸마다의 색과 차이를 잰다.
 * 화면도 캔버스도 쓰지 않는 계산이라 일꾼과 시험이 그대로 부른다.
 */
// @ts-ignore TS5097 — node --test 가 이 파일을 그대로 읽으므로 .ts 확장자가 있어야 한다(officeLive.ts 와 같다).
import { BAE_MARK, type BaeEditMark } from './marks.ts';

/**
 * LONG 긴 변의 칸 · CORE 이 안쪽은 꼭 새 그림 · REACH 이 바깥은 꼭 지금 그림 · KEEP 지킬 자리의 여유
 * DIFF 뚜렷하게 달라졌다고 볼 차이(0~255) · SOFT 옅게 달라졌다고 볼 차이 · GAP 건너뛸 칸 수 · FADE 방 전체가 옅게 달라져 왔을 때 물건 둘레로 볼 칸 수
 * NEAR 표시 안이 그대로일 때 변화를 찾아볼 거리 · BIT 옮겨 간 물건으로 볼 가장 작은 칸 수
 */
export const MEND = { LONG: 400, CORE: 6, REACH: 14, KEEP: 3, DIFF: 24, SOFT: 9, FADE: 12, GAP: 2, NEAR: 100, BIT: 40 } as const;

/** RGBA */
export interface BaePixels { w: number; h: number; data: Uint8ClampedArray }
export interface MendGrid { w: number; h: number }
/** 지금 그림의 점 (x, y) 는 새 그림의 (k·x + bx, k·y + by) 에 있다. */
export interface MendMap { k: number; bx: number; by: number }

export function mendGrid(w: number, h: number): MendGrid {
  const k = MEND.LONG / Math.max(w, h);
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}
/** 점 n 개를 칸 cells 개로 나눌 때 점마다의 칸 번호 */
export function cellIndex(n: number, cells: number): Int32Array {
  const out = new Int32Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.min(cells - 1, Math.floor(((i + 0.5) * cells) / n));
  return out;
}

/** 표시의 테두리를 칸 자리의 꺾은선으로 (화면의 markPath 와 같은 부드러운 선). */
function outline(m: BaeEditMark, g: MendGrid): [number, number][] {
  const p = (m.pts ?? []).map(([x, y]) => [x * g.w, y * g.h] as [number, number]); const n = p.length; const out: [number, number][] = [];
  const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  for (let i = 0; i < n; i++) {
    const a = mid(p[(i + n - 1) % n], p[i]); const c = p[i]; const b = mid(p[i], p[(i + 1) % n]);
    for (let s = 0; s < 6; s++) { const t = s / 6; const u = 1 - t; out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]); }
  }
  return out;
}

/** 꺾은선 안쪽의 칸. 스스로 겹쳐 그린 동그라미도 안쪽은 안쪽이다. */
function fillCells(line: readonly [number, number][], g: MendGrid): Uint8Array {
  const out = new Uint8Array(g.w * g.h);
  for (let y = 0; y < g.h; y++) {
    const at = y + 0.5; const cuts: [number, number][] = [];
    for (let i = 0; i < line.length; i++) {
      const a = line[i]; const b = line[(i + 1) % line.length];
      if ((a[1] <= at) === (b[1] <= at)) continue;
      cuts.push([a[0] + ((at - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), b[1] > a[1] ? 1 : -1]);
    }
    cuts.sort((p, q) => p[0] - q[0]);
    for (let i = 0, turn = 0; i < cuts.length - 1; i++) {
      turn += cuts[i][1]; if (!turn) continue;
      const x1 = Math.min(g.w - 1, Math.ceil(cuts[i + 1][0] - 0.5) - 1);
      for (let x = Math.max(0, Math.ceil(cuts[i][0] - 0.5)); x <= x1; x++) out[y * g.w + x] = 1;
    }
  }
  return out;
}

/** 표시를 칸으로 (0 · 1). grow 는 넓힐 칸 수, 음수면 안쪽으로. */
export function markCells(m: BaeEditMark, g: MendGrid, grow = 0): Uint8Array {
  let on: Uint8Array;
  if (m.pts?.length) on = fillCells(outline(m, g), g);
  else {
    on = new Uint8Array(g.w * g.h); const r = (m.r ?? BAE_MARK.R) * g.w; const cx = m.x * g.w; const cy = m.y * g.h;
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) on[y * g.w + x] = 1;
  }
  return growCells(on, g, grow);
}

const FAR = 1e12;
/** 칸마다 가장 가까운 '켜진 칸'까지의 거리 (켜진 칸은 0, 하나도 없으면 아주 큰 값). */
export function distTo(on: Uint8Array, g: MendGrid): Float32Array {
  const n = Math.max(g.w, g.h); const f = new Float64Array(n); const v = new Int32Array(n); const z = new Float64Array(n + 1);
  const d = new Float64Array(on.length); for (let i = 0; i < on.length; i++) d[i] = on[i] ? 0 : FAR;
  // 한 줄씩: 포물선들의 아래쪽 껍질 (세로 → 가로)
  const line = (from: number, step: number, len: number) => {
    for (let q = 0; q < len; q++) f[q] = d[from + q * step];
    let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < len; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    for (let q = 0, j = 0; q < len; q++) { while (z[j + 1] < q) j++; d[from + q * step] = (q - v[j]) ** 2 + f[v[j]]; }
  };
  for (let x = 0; x < g.w; x++) line(x, g.w, g.h);
  for (let y = 0; y < g.h; y++) line(y * g.w, 1, g.w);
  return Float32Array.from(d, Math.sqrt);
}
export function growCells(on: Uint8Array, g: MendGrid, grow: number): Uint8Array {
  if (!grow) return on.slice();
  const d = distTo(grow > 0 ? on : on.map((v) => (v ? 0 : 1)), g);
  return grow > 0 ? Uint8Array.from(d, (v) => (v <= grow ? 1 : 0)) : Uint8Array.from(d, (v) => (v > -grow ? 1 : 0));
}

/** 칸마다의 평균 색 (RGB 셋씩). map 이 있으면 맞춘 자리에서 읽는다. */
export function cellColors(p: BaePixels, g: MendGrid, map: MendMap | null = null): Float32Array {
  const edge = (n: number, cells: number, b: number): Int32Array => {
    const out = new Int32Array(cells * 2); const at = (v: number) => (map ? Math.round(map.k * (v - 0.5) + b + 0.5) : v);
    for (let c = 0; c < cells; c++) {
      const a = Math.max(0, Math.ceil((c * n) / cells - 0.5)); const z = c === cells - 1 ? n : Math.ceil(((c + 1) * n) / cells - 0.5);
      out[c * 2] = Math.min(n - 1, Math.max(0, at(a))); out[c * 2 + 1] = Math.min(n, Math.max(out[c * 2] + 1, at(z)));
    }
    return out;
  };
  const ex = edge(p.w, g.w, map?.bx ?? 0); const ey = edge(p.h, g.h, map?.by ?? 0); const out = new Float32Array(g.w * g.h * 3);
  for (let cy = 0, o = 0; cy < g.h; cy++) for (let cx = 0; cx < g.w; cx++, o += 3) {
    let r = 0; let gg = 0; let b = 0; const x0 = ex[cx * 2]; const x1 = ex[cx * 2 + 1]; const y0 = ey[cy * 2]; const y1 = ey[cy * 2 + 1];
    for (let y = y0; y < y1; y++) for (let x = x0, i = (y * p.w + x0) * 4; x < x1; x++, i += 4) { r += p.data[i]; gg += p.data[i + 1]; b += p.data[i + 2]; }
    const n = (x1 - x0) * (y1 - y0); out[o] = r / n; out[o + 1] = gg / n; out[o + 2] = b / n;
  }
  return out;
}

export type MendTint = readonly [number, number, number];
/** 칸마다 RGB 차이 가운데 가장 큰 것 (0~255). add 는 b 에 더할 색. */
export function colorDiff(a: Float32Array, b: Float32Array, add: MendTint = [0, 0, 0]): Uint8Array {
  const out = new Uint8Array(a.length / 3);
  for (let i = 0, o = 0; o < out.length; i += 3, o++) out[o] = Math.min(255, Math.round(Math.max(Math.abs(a[i] - b[i] - add[0]), Math.abs(a[i + 1] - b[i + 1] - add[1]), Math.abs(a[i + 2] - b[i + 2] - add[2]))));
  return out;
}
export const diffCells = (a: BaePixels, b: BaePixels, g: MendGrid): Uint8Array => colorDiff(cellColors(a, g), cellColors(b, g));

/** 달라진 칸이 몇 % 인가: 표시 안에서와 밖에서. */
export function changedShare(a: BaePixels, b: BaePixels, inside: Uint8Array, g = mendGrid(a.w, a.h)): { inside: number; outside: number } {
  const d = diffCells(a, b, g); let i1 = 0; let n1 = 0; let o1 = 0; let n0 = 0;
  for (let i = 0; i < d.length; i++) { const x = d[i] > MEND.DIFF ? 1 : 0; if (inside[i]) { n1++; i1 += x; } else { n0++; o1 += x; } }
  return { inside: n1 ? (i1 / n1) * 100 : 0, outside: n0 ? (o1 / n0) * 100 : 0 };
}
