/**
 * 새 그림이 얼마나 밀리고 커졌는지 재기 (설계 7.2). 그림 모델은 같은 그림을 다시 그리면서 화면을 조금 옮기거나 키운다.
 * 그림을 조각으로 나눠 조각마다 옮겨 간 자리를 찾고, 그 자리들에 가장 잘 맞는 이동과 크기 하나를 고른다. 표시한 곳은 보지 않는다.
 */
import type { BaeEditMark } from './marks.ts';
// @ts-ignore TS5097 — node --test 가 이 파일을 그대로 읽으므로 .ts 확장자가 있어야 한다(officeLive.ts 와 같다).
import { MEND, cellColors, markCells, mendGrid, type BaePixels, type MendMap } from './mendGrid.ts';

/** 새 그림을 가운데를 중심으로 scale 배 하고 (dx, dy) 점 옮기면 지금 그림과 겹친다. */
export interface MendFit { dx: number; dy: number; scale: number }
export const NO_FIT: MendFit = { dx: 0, dy: 0, scale: 1 };

interface Hit { x: number; y: number; dx: number; dy: number; wx: number; wy: number }
interface Shift { e: number; mx: number; my: number }
interface Plane { w: number; h: number; v: Float32Array }

const lumaOf = (rgb: Float32Array): Float32Array => { const out = new Float32Array(rgb.length / 3); for (let i = 0, o = 0; o < out.length; i += 3, o++) out[o] = 0.3 * rgb[i] + 0.59 * rgb[i + 1] + 0.11 * rgb[i + 2]; return out; };
const lumaFull = (p: BaePixels): Float32Array => { const out = new Float32Array(p.w * p.h); for (let i = 0, o = 0; o < out.length; i += 4, o++) out[o] = 0.3 * p.data[i] + 0.59 * p.data[i + 1] + 0.11 * p.data[i + 2]; return out; };

/** a 의 (x, y) 둘레 조각이 b 의 어디로 갔나: (px, py) 둘레 ±R 을 훑는다. 전체 밝기가 다른 것은 셈하지 않는다. */
function match(a: Plane, b: Plane, x: number, y: number, half: number, px: number, py: number, R: number): Hit | null {
  const side = R * 2 + 1; const cost = new Float64Array(side * side); const n = (half * 2 + 1) ** 2;
  if (x < half || y < half || x + half >= a.w || y + half >= a.h || x + px - R < half || y + py - R < half || x + px + R + half >= b.w || y + py + R + half >= b.h) return null;
  let best = 0;
  for (let k = 0; k < cost.length; k++) {
    const ox = px - R + (k % side); const oy = py - R + Math.floor(k / side); let s = 0; let q = 0;
    for (let j = -half; j <= half; j++) for (let i = x - half, p = (y + j) * a.w + i, r = (y + j + oy) * b.w + i + ox; i <= x + half; i++, p++, r++) { const d = a.v[p] - b.v[r]; s += d; q += d * d; }
    cost[k] = q - (s * s) / n; if (cost[k] < cost[best]) best = k;
  }
  const bx = best % side; const by = Math.floor(best / side); if (!bx || !by || bx === side - 1 || by === side - 1) return null;
  const c0 = cost[best]; const [l, r, u, d] = [cost[best - 1], cost[best + 1], cost[best - side], cost[best + side]];
  const cx = l + r - 2 * c0; const cy = u + d - 2 * c0; const calm = c0 + n * 4;   // 차이가 몇 단계뿐인 조각은 믿지 않는다
  return { x, y, dx: px - R + bx + (cx > 0 ? (l - r) / (2 * cx) : 0), dy: py - R + by + (cy > 0 ? (u - d) / (2 * cy) : 0), wx: Math.min(4, Math.max(0, cx / calm)), wy: Math.min(4, Math.max(0, cy / calm)) };
}

const middle = (list: readonly [number, number][]): number => {   // 무게를 둔 가운데 값
  const s = [...list].sort((a, b) => a[0] - b[0]); const half = s.reduce((t, v) => t + v[1], 0) / 2; let t = 0;
  for (const [v, w] of s) { t += w; if (t >= half) return v; } return 0;
};
/** 조각들이 옮겨 간 자리에 가장 잘 맞는 크기 e 와 이동. 어긋난 조각(따로 달라진 곳)은 점점 덜 본다. */
function solve(hits: readonly Hit[], cx: number, cy: number, zoom: boolean, floor: number): Shift | null {
  if (hits.reduce((t, h) => t + h.wx, 0) < 0.4 || hits.reduce((t, h) => t + h.wy, 0) < 0.4) return null;
  let s: Shift = { e: 0, mx: middle(hits.map((h) => [h.dx, h.wx])), my: middle(hits.map((h) => [h.dy, h.wy])) };
  for (let turn = 0; turn < 12; turn++) {
    const rs = hits.map((h) => [h.dx - s.e * (h.x - cx) - s.mx, h.dy - s.e * (h.y - cy) - s.my] as const);
    const spread = Math.max(floor, 1.5 * middle([...rs.map((r, i) => [Math.abs(r[0]), hits[i].wx] as [number, number]), ...rs.map((r, i) => [Math.abs(r[1]), hits[i].wy] as [number, number])]));
    let a = 1e-9; let b = 0; let c = 0; let nx = 1e-9; let ny = 1e-9; let p = 0; let q = 0; let r = 0;
    hits.forEach((h, i) => {
      const w1 = h.wx / (1 + (rs[i][0] / spread) ** 2) ** 2; const w2 = h.wy / (1 + (rs[i][1] / spread) ** 2) ** 2; const X = h.x - cx; const Y = h.y - cy;
      a += w1 * X * X + w2 * Y * Y; b += w1 * X; c += w2 * Y; nx += w1; ny += w2; p += w1 * X * h.dx + w2 * Y * h.dy; q += w1 * h.dx; r += w2 * h.dy;
    });
    const det = a - (b * b) / nx - (c * c) / ny; const e = zoom && det > 1e-6 * a ? (p - (b * q) / nx - (c * r) / ny) / det : 0;
    s = { e, mx: (q - e * b) / nx, my: (r - e * c) / ny };
  }
  return s;
}

export function findFit(cur: BaePixels, next: BaePixels, marks: readonly BaeEditMark[]): MendFit {
  if (next.w !== cur.w || next.h !== cur.h) return NO_FIT;
  const g = mendGrid(cur.w, cur.h); const hide = new Uint8Array(g.w * g.h);
  for (const m of marks) if (!m.keep) markCells(m, g, MEND.REACH).forEach((v, i) => { hide[i] |= v; });
  // 1) 칸으로 크게: ±6칸
  const HALF = 12; const STEP = 20; const R = 6; const spots: [number, number][] = [];
  for (let y = HALF + R; y < g.h - HALF - R; y += STEP) for (let x = HALF + R; x < g.w - HALF - R; x += STEP) {
    let hid = 0; for (let j = -HALF; j <= HALF; j += 3) for (let i = -HALF; i <= HALF; i += 3) hid += hide[(y + j) * g.w + x + i];
    if (hid <= 8) spots.push([x, y]);   // 여든한 자리 가운데 열에 하나까지만 가려진 조각
  }
  const a: Plane = { ...g, v: lumaOf(cellColors(cur, g)) }; const b: Plane = { ...g, v: lumaOf(cellColors(next, g)) };
  const big = solve(spots.map(([x, y]) => match(a, b, x, y, HALF, 0, 0, R)).filter((h): h is Hit => !!h), g.w / 2, g.h / 2, true, 0.3);
  if (!big || Math.abs(big.e) > 0.05) return NO_FIT;
  // 2) 원래 크기에서 곱게: 짐작한 자리 둘레 ±4점
  const k = cur.w / g.w; const A: Plane = { w: cur.w, h: cur.h, v: lumaFull(cur) }; const B: Plane = { w: next.w, h: next.h, v: lumaFull(next) }; const cx = (cur.w - 1) / 2; const cy = (cur.h - 1) / 2;
  const hits = spots.map(([x, y]) => match(A, B, Math.round((x + 0.5) * k), Math.round((y + 0.5) * k), 20, Math.round((big.e * (x + 0.5 - g.w / 2) + big.mx) * k), Math.round((big.e * (y + 0.5 - g.h / 2) + big.my) * k), 4)).filter((h): h is Hit => !!h);
  const fine = solve(hits, cx, cy, true, 0.3); if (!fine) return NO_FIT;
  const plus = (v: number) => (v === 0 ? 0 : v); const half = (v: number) => plus(Math.round(v * 2) / 2);
  if (Math.abs(fine.e) < 0.001) { const flat = solve(hits, cx, cy, false, 0.3)!; return { dx: half(-flat.mx), dy: half(-flat.my), scale: 1 }; }   // 크기는 그대로로 본다
  const scale = 1 / (1 + fine.e); return { dx: plus(-fine.mx * scale), dy: plus(-fine.my * scale), scale };
}

/** 지금 그림의 점이 새 그림의 어디인가. 옮길 것이 없으면 null (그대로 베낀다). */
export function mapOf(f: MendFit, w: number, h: number): MendMap | null {
  if (!f.dx && !f.dy && f.scale === 1) return null;
  const k = 1 / f.scale; const cx = (w - 1) / 2; const cy = (h - 1) / 2;
  return { k, bx: cx - k * (cx + f.dx), by: cy - k * (cy + f.dy) };
}
