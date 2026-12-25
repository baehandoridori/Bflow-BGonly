/**
 * 표시한 곳만 끼우기 (설계 7.2). 그림 모델은 그림 전체를 새로 그려 준다. 거기서 표시한 자리만 떼어 지금 그림에 넣는다.
 * 이음매는 그은 선이 아니다: '꼭 새 그림'인 안쪽과 '꼭 지금 그림'인 바깥 사이에서, 두 그림이 비슷한 곳을 따라 저절로 정해진다.
 * 표시에서 REACH 칸 바깥은 지금 그림의 바이트를 그대로 둔다. 계산만 하므로 일꾼(engines/mendWorker.ts)과 시험이 그대로 부른다.
 */
import type { BaeEditMark } from './marks.ts';
// @ts-ignore TS5097 — node --test 가 이 파일을 그대로 읽으므로 .ts 확장자가 있어야 한다(officeLive.ts 와 같다).
import { findFit, mapOf, type MendFit } from './mendFit.ts';
// @ts-ignore TS5097
import { MEND, cellColors, cellIndex, changedShare, colorDiff, distTo, growCells, markCells, mendGrid, type BaePixels, type MendGrid, type MendMap, type MendTint } from './mendGrid.ts';

// @ts-ignore TS5097
export { MEND, changedShare, diffCells, markCells, mendGrid, type BaePixels, type MendGrid } from './mendGrid.ts';
// @ts-ignore TS5097
export { findFit, type MendFit } from './mendFit.ts';

export interface BaeMended {
  pic: BaePixels;
  /** 달라진 칸의 몫(%): 표시 안에서, 표시 밖에서 (밖은 늘 0) */
  inside: number; outside: number;
  /** 표시마다 새 그림이 들어갈 수 있던 칸 (번호는 거기 걸친 물건까지 넓힌다) */
  areas: { n: number; cells: Uint8Array }[];
  fit: MendFit;
}

/** 색 맞추기: LIKE 비슷한 색으로 볼 거리 · CALM 둘레에 없는 색이 고른 값에 기대는 무게(칸 수) · MAX 가장 많이 옮길 만큼 */
const TINT = { LIKE: 12, CALM: 4, MAX: 12 } as const;
/**
 * 그림 모델이 색을 조금 옮겨 온 만큼 조각에 더할 색 (칸마다 RGB). 둘레 6~14칸에서 재고, 정말 달라진 칸은 빼고 잰다.
 * 벽은 밝아지고 바닥은 어두워지는 식으로 색마다 다르게 옮겨 온다: 비슷한 색의 둘레를 따라가고, 둘레에 없는 색(새로 온 물건)만 고른 값을 쓴다.
 */
function ringTint(shape: Uint8Array, skip: Uint8Array, base: Float32Array, fresh: Float32Array, g: MendGrid): Float32Array {
  const add = new Float32Array(fresh.length); const far = distTo(shape, g); const seen = new Map<number, number[]>(); const mean = [0, 0, 0]; let n = 0; let all = 0;
  for (let i = 0, o = 0; i < far.length; i++, o += 3) {
    if (far[i] <= MEND.CORE || far[i] > MEND.REACH || skip[i]) continue;
    all++; const d = [0, 1, 2].map((c) => base[o + c] - fresh[o + c]); if (Math.max(...d.map(Math.abs)) > 40) continue;
    const key = ((fresh[o] >> 3) << 10) | ((fresh[o + 1] >> 3) << 5) | (fresh[o + 2] >> 3); let q = seen.get(key); if (!q) seen.set(key, (q = [0, 0, 0, 0, 0, 0, 0]));
    for (let c = 0; c < 3; c++) { q[c] += fresh[o + c]; q[c + 3] += d[c]; mean[c] += d[c]; } q[6]++; n++;
  }
  if (n < 40 || n < all * 0.15) return add;
  const list = [...seen.values()].map((q) => q.map((v, k) => (k < 6 ? v / q[6] : v)));
  for (let i = 0, o = 0; i < far.length; i++, o += 3) {
    if (far[i] > MEND.REACH + 2) continue; let w: number = TINT.CALM; const to = mean.map((v) => (v / n) * w);
    for (const q of list) {
      const d = ((fresh[o] - q[0]) ** 2 + (fresh[o + 1] - q[1]) ** 2 + (fresh[o + 2] - q[2]) ** 2) / (TINT.LIKE * TINT.LIKE); if (d > 9) continue;
      const k = q[6] * Math.exp(-d / 2); w += k; for (let c = 0; c < 3; c++) to[c] += q[c + 3] * k;
    }
    for (let c = 0; c < 3; c++) add[o + c] = Math.min(TINT.MAX, Math.max(-TINT.MAX, to[c] / w));
  }
  return add;
}

/** 다시 그리면 윤곽선 둘레는 조금씩 떨린다. 두 그림 모두 그 칸에서 색이 급히 바뀌면(윤곽선) 그만큼은 봐준다. 평평한 곳의 옅은 차이는 정말 달라진 것이다. */
function lineShake(a: Float32Array, b: Float32Array, g: MendGrid): Float32Array {
  const step = (p: Float32Array, i: number, j: number) => Math.max(Math.abs(p[i * 3] - p[j * 3]), Math.abs(p[i * 3 + 1] - p[j * 3 + 1]), Math.abs(p[i * 3 + 2] - p[j * 3 + 2]));
  const out = new Float32Array(g.w * g.h);
  for (let i = 0; i < out.length; i++) { let ea = 0; let eb = 0; around(i, g, (j) => { ea = Math.max(ea, step(a, i, j)); eb = Math.max(eb, step(b, i, j)); }); out[i] = Math.min(ea, eb) * 0.6; }
  return out;
}

/** 칸마다: 2 뚜렷하게 달라짐 · 1 옅게 달라짐 · 0 그대로 */
const changedKind = (d: Uint8Array, shake: Float32Array): Uint8Array => d.map((v, i) => (v > MEND.DIFF + shake[i] ? 2 : v > MEND.SOFT + shake[i] ? 1 : 0));

/** 그림 전체의 색이 옮겨 온 만큼. 거의 그대로인 칸이 넷 가운데 하나라도 있으면 옮겨 온 것이 아니다 (넓은 벽 색을 바꿔 달라고 한 것과 헷갈리지 않게). */
function allTint(skip: Uint8Array, base: Float32Array, fresh: Float32Array): MendTint {
  const off: number[][] = [[], [], []]; let calm = 0;
  for (let i = 0; i < skip.length; i++) if (!skip[i]) { let big = 0; for (let c = 0; c < 3; c++) { const v = base[i * 3 + c] - fresh[i * 3 + c]; off[c].push(v); big = Math.max(big, Math.abs(v)); } if (big <= 4) calm++; }
  if (!off[0].length || calm >= off[0].length / 4) return [0, 0, 0];
  const [r, g, b] = off.map((v) => Math.min(12, Math.max(-12, v.sort((x, y) => x - y)[v.length >> 1]))); return [r, g, b];
}

/**
 * 씨앗 칸에서 '바뀐 물건'을 끝까지 따라간다. 달라지지 않은 칸은 GAP 칸까지 건너뛴다.
 * 넓이로 자르지 않는다: 자르면 반만 초록색인 소파, 아래가 좁은 화분이 된다 (모델 시험 2026-12-25). 부탁하지 않은 곳은 거의 그대로 그려 오므로 끝까지 가도 새지 않는다.
 * 다만 옅은 칸이 그림의 4분의 1을 넘으면 방 전체가 옅게 달라진 것이다: 뚜렷한 칸만 따라가고 그 둘레 FADE 칸까지.
 */
function follow(seeds: readonly number[], kind: Uint8Array, g: MendGrid): Uint8Array {
  const flood = (least: number) => {
    const on = kind.map((v) => (v >= least ? 1 : 0)); const near = growCells(on, g, MEND.GAP); const got = new Uint8Array(kind.length); const line = seeds.filter((i) => on[i]); for (const i of line) got[i] = 1;
    for (let k = 0; k < line.length; k++) around(line[k], g, (j) => { if (!got[j] && near[j]) { got[j] = 1; line.push(j); } });
    return got.map((v, i) => v & on[i]);
  };
  let got = flood(1); const pale = got.reduce((s, v, i) => s + (v && kind[i] === 1 ? 1 : 0), 0);
  if (pale > kind.length / 4 && seeds.some((i) => kind[i] === 2)) { const near = growCells(flood(2), g, MEND.FADE); got = got.map((v, i) => v & near[i]); }
  return growCells(growCells(got, g, 3), g, -3);   // 물건 안의 작은 구멍은 메운다
}

/** 물건을 옮겨 달라는 말. 옮겨 간 자리는 표시와 떨어져 있으므로 따로 데려와야 한다 (아니면 물건이 사라지기만 한다). */
const MOVES = /옮|이동|보내|맞바|자리를? ?바|서로 ?바|쪽으로|위로|아래로|앞으로|뒤로|가운데로|구석으로|옆으로/;
/** 표시마다 '바뀐 물건'의 칸. 달라진 것이 없으면 null (표시한 자리만 쓴다). */
function changedThing(m: BaeEditMark, shape: Uint8Array, kind: Uint8Array, g: MendGrid): Uint8Array | null {
  const all: number[] = []; const pale: number[] = []; let size = 0; for (let i = 0; i < kind.length; i++) { if (kind[i] === 2) all.push(i); if (shape[i]) { size++; if (kind[i] === 1) pale.push(i); } }
  let seeds = all.filter((i) => shape[i]);
  if (seeds.length < 6) {
    if (pale.length > size * 0.3) seeds = pale;   // 벽 · 하늘처럼 넓은 곳의 색을 조금 바꿨다
    else {   // 표시 둘레는 그대로이고 큰 물건의 가장자리만 바뀌었다: 가장 가까운 변화를 따라간다
      const far = distTo(shape, g); const near = all.reduce((r, i) => Math.min(r, far[i]), Infinity); if (near > MEND.NEAR) return null;
      seeds = all.filter((i) => far[i] <= near + 6);
    }
  }
  const got = follow(seeds, kind, g); if (!MOVES.test(m.say)) return got;
  const seen = got.slice();
  for (const i of all) if (!seen[i]) { const other = follow([i], kind, g); const big = other.reduce((s, v) => s + v, 0) >= MEND.BIT; other.forEach((v, k) => { if (v) { seen[k] = 1; if (big) got[k] = 1; } }); }
  return got;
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

/** 새 그림을 몫(soft)만큼 얹는다. cells 밖의 점은 읽지도 쓰지도 않는다. add 는 칸마다 더할 색. */
function paste(pic: BaePixels, next: BaePixels, map: MendMap | null, soft: Float32Array, cells: Uint8Array, add: Float32Array, g: MendGrid) {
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
      const t = (row + ix[x]) * 3; data[o] += (r + add[t] - data[o]) * m; data[o + 1] += (gg + add[t + 1] - data[o + 1]) * m; data[o + 2] += (b + add[t + 2] - data[o + 2]) * m;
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
  const shapes = mine.map((m) => markCells(m, g)); const all = hold.slice(); for (const s of shapes) s.forEach((v, i) => { all[i] |= v; }); const tint = allTint(all, base, fresh);
  mine.forEach((m, at) => {
    const skip = hold.slice(); shapes.forEach((s, k) => { if (k !== at) growCells(s, g, 2).forEach((v, i) => { skip[i] |= v; }); });
    const mark = shapes[at]; const thing = changedThing(m, mark, changedKind(colorDiff(base, fresh, tint), lineShake(base, fresh, g)), g);
    // 번호는 가리키는 자리일 뿐이라 물건을 찾았으면 물건만, 동그라미는 그 안쪽도 함께
    const shape = !thing ? mark : m.kind === 'pin' ? thing : mark.map((v, i) => v | thing[i]); const add = ringTint(shape, skip, base, fresh, g); const lit = fresh.map((v, i) => v + add[i]);
    const cells = growCells(shape, g, MEND.REACH); let core = growCells(shape, g, -MEND.CORE); if (thing) thing.forEach((v, i) => { core[i] |= v; }); if (!core.includes(1)) core = shape;
    // 두 칸 덜 간다: 부드럽게 하는 한 칸과 점으로 늘리는 반 칸까지 REACH 안에 든다
    const on = seam(core, growCells(shape, g, MEND.REACH - 2), colorDiff(base, lit), g); for (let i = 0; i < n; i++) if (hold[i]) on[i] = 0;
    const soft = soften(on, g); paste(pic, src, map, soft, cells, add, g);
    for (let i = 0; i < n; i++) if (soft[i] && cells[i]) for (let c = 0; c < 3; c++) base[i * 3 + c] += (lit[i * 3 + c] - base[i * 3 + c]) * soft[i];   // 겹친 다음 표시는 이미 끼운 그림을 지금 그림으로 본다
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
