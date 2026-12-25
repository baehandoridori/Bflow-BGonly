/**
 * 그려서 알려 준 자리를 고리 하나로 (설계 5.4 '그려서 알려 주기'). 끼우는 셈(mendGrid 의 markCells)은 이 고리를 동그라미처럼 읽는다.
 * 떨어진 두 곳에 그렸으면 사이를 통째로 감싸지 않고 좁은 길로만 잇는다: 고리 안은 새 그림으로 바뀌는 자리라서, 안 그린 곳은 되도록 빼야 한다.
 */
// @ts-ignore TS5097 — node --test 가 이 파일을 그대로 읽으므로 .ts 확장자가 있어야 한다(officeLive.ts 와 같다).
import { BAE_MARK } from './marks.ts';
// @ts-ignore TS5097
import { growCells, markCells, type MendGrid } from './mendGrid.ts';

type Spot = [number, number];
const DIR: readonly Spot[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

/** 켜진 칸에서 시작해 꺼진 칸을 지나 다른 덩어리에 닿을 때까지 퍼진 길. 덩어리가 하나면 null */
function bridge(on: Uint8Array, g: MendGrid): number[] | null {
  const from = new Int32Array(on.length).fill(-1); const first = on.indexOf(1); const mine = new Uint8Array(on.length); let q = [first]; mine[first] = 1;
  const near = (i: number) => DIR.map(([dx, dy]) => { const x = (i % g.w) + dx; const y = Math.floor(i / g.w) + dy; return x < 0 || y < 0 || x >= g.w || y >= g.h ? -1 : y * g.w + x; }).filter((j) => j >= 0);
  for (let k = 0; k < q.length; k++) for (const j of near(q[k])) if (on[j] && !mine[j]) { mine[j] = 1; q.push(j); }
  if (!on.some((v, i) => v && !mine[i])) return null;
  for (const i of q) from[i] = i;
  while (q.length) {
    const next: number[] = [];
    for (const i of q) for (const j of near(i)) {
      if (from[j] >= 0) continue; from[j] = i; next.push(j);
      if (on[j]) { const way: number[] = []; for (let at = j; from[at] !== at; at = from[at]) way.push(at); return way; }
    }
    q = next;
  }
  return null;
}

/** 바깥에서 닿을 수 없는 구멍을 메운다 (테두리만 그린 네모의 안쪽도 그린 자리다). */
function solid(on: Uint8Array, g: MendGrid): Uint8Array {
  const out = new Uint8Array(on.length).fill(1); const q: number[] = [];
  const open = (x: number, y: number) => { if (x < 0 || y < 0 || x >= g.w || y >= g.h) return; const i = y * g.w + x; if (!on[i] && out[i]) { out[i] = 0; q.push(i); } };
  for (let x = 0; x < g.w; x++) { open(x, 0); open(x, g.h - 1); }
  for (let y = 0; y < g.h; y++) { open(0, y); open(g.w - 1, y); }
  while (q.length) { const i = q.pop()!; const x = i % g.w; const y = Math.floor(i / g.w); open(x - 1, y); open(x + 1, y); open(x, y - 1); open(x, y + 1); }
  return out;
}

/** 덩어리의 바깥 둘레를 칸의 모서리를 따라 한 바퀴 (칸 자리의 점들). */
function rim(on: Uint8Array, g: MendGrid): Spot[] {
  const has = (x: number, y: number) => x >= 0 && y >= 0 && x < g.w && y < g.h && !!on[y * g.w + x];
  const at = on.indexOf(1); const x0 = at % g.w; const y0 = Math.floor(at / g.w); const out: Spot[] = [];
  // 오른손에 켜진 칸을 두고 걷는다: 0 → · 1 ↓ · 2 ← · 3 ↑
  let x = x0; let y = y0; let d = 0;
  do {
    out.push([x, y]);
    [x, y] = [x + [1, 0, -1, 0][d], y + [0, 1, 0, -1][d]];
    const right = has(x + [-0, -1, -1, 0][d], y + [0, 0, -1, -1][d]); const left = has(x + [0, 0, -1, -1][d], y + [-1, 0, 0, -1][d]);
    d = left ? (d + 3) % 4 : right ? d : (d + 1) % 4;
  } while (x !== x0 || y !== y0 || d !== 0);
  return out;
}

/** 없애도 모양이 가장 덜 바뀌는 점부터 지워 max 개로 줄인다. */
function fewer(pts: Spot[], max: number): Spot[] {
  const p = [...pts]; const bump = (i: number) => { const a = p[(i + p.length - 1) % p.length]; const b = p[i]; const c = p[(i + 1) % p.length]; return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])); };
  while (p.length > max) { let at = 0; let low = Infinity; for (let i = 0; i < p.length; i++) { const v = bump(i); if (v < low) { low = v; at = i; } } p.splice(at, 1); }
  return p;
}

/** 칠한 칸을 모두 품는 볼록한 테두리 (고무줄을 두른 모양). */
function band(on: Uint8Array, g: MendGrid): Spot[] {
  const p: Spot[] = [];
  for (let y = 0; y < g.h; y++) { const x0 = on.indexOf(1, y * g.w) - y * g.w; if (x0 < 0) break; if (x0 >= g.w) continue; const x1 = on.lastIndexOf(1, (y + 1) * g.w - 1) - y * g.w + 1; p.push([x0, y], [x0, y + 1], [x1, y], [x1, y + 1]); }
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Spot[]) => { const o: Spot[] = []; for (const c of list) { while (o.length > 1 && (o[o.length - 1][0] - o[o.length - 2][0]) * (c[1] - o[o.length - 2][1]) <= (o[o.length - 1][1] - o[o.length - 2][1]) * (c[0] - o[o.length - 2][0])) o.pop(); o.push(c); } return o.slice(0, -1); };
  return [...half(p), ...half(p.reverse())];
}

/** 칠한 칸(0 · 1)을 감싼 고리, 0~1. 아무것도 안 칠했으면 null. 점을 줄이고 부드럽게 해도 칠한 칸은 모두 안에 든다. */
export function inkLoop(painted: Uint8Array, g: MendGrid): [number, number][] | null {
  if (!painted.includes(1)) return null;
  // 부드러운 선은 점과 점의 가운데를 지나므로 그림의 모서리는 두 번 적어야 잘리지 않는다 (네 모서리만큼 자리를 남긴다)
  const loop = (p: Spot[]) => fewer(p, BAE_MARK.PTS - 4).map(([x, y]) => [Math.min(1, Math.max(0, x / g.w)), Math.min(1, Math.max(0, y / g.h))] as Spot).flatMap((q) => (q[0] % 1 || q[1] % 1 ? [q] : [q, q]));
  const holds = (pts: Spot[]) => { const on = markCells({ n: 1, kind: 'ink', x: 0, y: 0, pts, say: '' }, g); return painted.every((v, i) => !v || on[i]); };
  // 그린 모양을 따라서 → 점 마흔 개로 따라갈 수 없는 모양이면 고무줄을 두른 모양으로 조금씩 넓히며
  const joined = painted.slice(); for (let way = bridge(joined, g); way; way = bridge(joined, g)) for (const i of way) joined[i] = 1;
  for (let grow = Math.max(1, g.w * 0.006); grow <= g.w * 0.04; grow *= 1.6) { const pts = loop(rim(solid(growCells(joined, g, grow), g), g)); if (holds(pts)) return pts; }
  const wrap = band(painted, g); const mid = [0, 1].map((k) => wrap.reduce((n, p) => n + p[k], 0) / wrap.length);
  for (let k = 1.05; k < 40; k *= 1.08) { const pts = loop(wrap.map(([x, y]) => [mid[0] + (x - mid[0]) * k, mid[1] + (y - mid[1]) * k])); if (holds(pts)) return pts; }
  return loop([[0, 0], [g.w, 0], [g.w, g.h], [0, g.h]]);
}
