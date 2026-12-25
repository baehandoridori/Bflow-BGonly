/**
 * 기록의 선이 지나갈 길 (설계 5.7). 세로는 칸 사이로만, 가로는 줄 사이로만 간다: 그림과 이름을 가리지 않는다. 화면 없이 돈다.
 * 굵은 선과 점선은 칸 사이에서도 줄 사이에서도 다른 자리로 다닌다. 한 그림에서 나온 굵은 선끼리는 같은 길로 겹쳐서 한 줄기로 보인다.
 */
import { recChain, type RecBy, type RecGraph } from './model.ts';
import { REC, type RecLayout } from './layout.ts';

export type RecPt = [number, number];
/** from · to 는 그림 번호. 러프 카드에서 나온 선은 from 이 'rough:<열쇠>' */
export interface RecLine { kind: 'base' | 'ref'; from: string; to: string; pts: RecPt[] }
interface Spot { x: number; y: number; w: number; ih: number; h: number }

/** 받는 그림보다 얼마나 위로 지나가나. 서로 다른 그림에서 나온 굵은 선은 SOLID 의 자리를 나눠 쓰고(첫 그림의 줄기는 둘째 자리부터), 점선은 그 위 */
const SOLID = [8, 13, 18], DOTS = 23;
const same = (a: number, b: number) => Math.abs(a - b) < 0.5;

export function recLines(g: RecGraph, l: RecLayout, view: 'frames' | 'tree', by: RecBy, picked: string | null): RecLine[] {
  const spot = (id: string): Spot | null => { const b = l.boxes.get(id); return b && b.pile === undefined ? b : null; }; const way = ways(l); const trays = new Map(l.trays.map((t) => [t.id, t]));
  const plans: Plan[] = [];
  const base = (from: string, a: Spot | null, id: string, kids: number) => {
    const b = spot(id); if (!a || !b) return; const y1 = a.y + a.ih / 2, y2 = b.y + b.ih / 2, right = a.x + a.w, cx = b.x + b.w / 2; const t = view === 'frames' ? trays.get(g.family.get(id)!) : undefined;
    if (t && kids > 1 && same(a.x - t.rail, 12)) plans.push({ from, to: id, row: b.y, first: 1, draw: (up) => [[a.x, y1], [t.rail, y1], [t.rail, b.y - up], [cx, b.y - up], [cx, b.y]] });   // 첫 그림에서 여럿: 받침 왼쪽 길로
    else if (view === 'tree' && same(b.x - right, l.gap)) { const x = right + l.gap / 3; plans.push({ from, to: id, row: null, first: 0, draw: () => (same(y1, y2) ? [[right, y1], [b.x, y1]] : [[right, y1], [x, y1], [x, y2], [b.x, y2]]) }); }   // 바로 오른쪽 칸: 옆으로 들어간다
    else plans.push({ from, to: id, row: b.y, first: 0, draw: (up) => way(a, b, up, false) });
  };
  const up = (id: string) => { const n = g.byId.get(id)!; if (n.base) base(n.base, spot(n.base), id, g.kids.get(n.base)!.length); };
  if (view === 'tree' || by === 'kin') {
    for (const n of g.nodes) up(n.id);
    for (const r of l.roughs) { const from = g.nodes.filter((n) => n.rough === r.key && !n.base && !n.far && g.family.get(n.id) === g.family.get(r.id)); for (const n of from) base(`rough:${r.key}`, r, n.id, from.length); }
  } else if (picked && spot(picked)) for (const id of recChain(g, picked)) up(id);
  const out = share(plans);
  const p = picked ? spot(picked) : null; if (!p || !picked) return out;
  for (const id of g.byId.get(picked)!.refs) { const a = spot(id); if (a) out.push({ kind: 'ref', from: id, to: picked, pts: way(a, p, DOTS, true) }); }
  for (const id of g.users.get(picked) ?? []) { const b = spot(id); if (b) out.push({ kind: 'ref', from: picked, to: id, pts: way(p, b, DOTS, true) }); }
  return out;
}

/** row = 받는 그림의 줄(위에서 들어갈 때), first = 먼저 써 볼 자리, draw = 그 자리로 지나가는 길 */
interface Plan { from: string; to: string; row: number | null; first: number; draw: (up: number) => RecPt[] }
/** 줄 사이의 자리 나누기: 한 그림에서 나온 선은 같은 자리로 겹치고, 다른 그림의 선과 겹치는 데가 있으면 다른 자리로 간다. */
function share(plans: readonly Plan[]): RecLine[] {
  const pts = plans.map((p) => p.draw(SOLID[p.first])); const rows = new Map<number, Map<string, { at: number[]; lo: number; hi: number }>>();
  plans.forEach((p, i) => {
    const n = pts[i].length; if (p.row === null || n < 4) return; const [a, b] = [pts[i][n - 3][0], pts[i][n - 2][0]]; let row = rows.get(p.row); if (!row) rows.set(p.row, (row = new Map()));
    const s = row.get(p.from); if (s) { s.at.push(i); s.lo = Math.min(s.lo, a, b); s.hi = Math.max(s.hi, a, b); } else row.set(p.from, { at: [i], lo: Math.min(a, b), hi: Math.max(a, b) });
  });
  for (const row of rows.values()) {
    const used: [number, number][][] = SOLID.map(() => []);
    for (const s of [...row.values()].sort((a, b) => a.lo - b.lo || a.hi - b.hi)) {
      const first = plans[s.at[0]].first; const order = [first, ...SOLID.keys()].filter((k, i, l) => l.indexOf(k) === i); const k = order.find((v) => !used[v].some(([lo, hi]) => lo < s.hi + 4 && hi > s.lo - 4)) ?? first;
      used[k].push([s.lo, s.hi]); if (k !== first) for (const i of s.at) pts[i] = plans[i].draw(SOLID[k]);
    }
  }
  return plans.flatMap((p, i) => (pts[i].length > 1 ? [{ kind: 'base' as const, from: p.from, to: p.to, pts: pts[i] }] : []));
}

/** 두 그림 사이의 길. 옆 칸 사이로 나와 받는 그림의 위로 들어간다. 그 칸 사이가 다른 묶음에 막혔으면 줄 사이로 나와 가장 덜 도는 세로 길을 찾는다. */
function ways(l: RecLayout): (a: Spot, b: Spot, up: number, dots: boolean) => RecPt[] {
  const walls = [...[...l.boxes.values()].filter((b) => (b.pile ?? 0) < 3), ...l.roughs, ...l.heads.filter((h) => h.pile)];
  const shut = new Map<number, [number, number][]>();
  const free = (x: number, a: number, b: number) => { let v = shut.get(x); if (!v) shut.set(x, (v = walls.filter((r) => x > r.x - 2 && x < r.x + r.w + 2).map((r): [number, number] => [r.y, r.y + r.h]))); const [lo, hi] = a < b ? [a, b] : [b, a]; return !v.some(([t, e]) => e > lo && t < hi); };
  /** 그림의 오른쪽(1)이나 왼쪽(-1) 칸 사이. 판의 끝에서 3px 안으로 들어오고, 그림에서 3px 은 떨어져야 한다 */
  const lane = (s: Spot, dir: 1 | -1, dots: boolean): number | null => {
    const off = (l.gap / 3) * (dots ? 2 : 1); const edge = dir > 0 ? s.x + s.w : s.x; const x = Math.min(l.width - 3, Math.max(3, dir > 0 ? edge + off : edge - l.gap + off)); return (x - edge) * dir >= 3 ? x : null;
  };
  const known = new Map<boolean, number[]>();
  const lanes = (dots: boolean) => { let v = known.get(dots); if (!v) known.set(dots, (v = [...new Set(walls.flatMap((w) => [lane(w as Spot, 1, dots), lane(w as Spot, -1, dots)]).filter((x): x is number => x !== null))])); return v; };
  return (a, b, up, dots) => {
    const y1 = a.y + a.ih / 2, y2 = b.y - up, cx = b.x + b.w / 2 + (dots ? 16 : 0); const between = Math.max(b.x - a.x - a.w, a.x - b.x - b.w);
    if (!dots && same(a.y, b.y) && between < 50) return b.x > a.x ? [[a.x + a.w, y1], [b.x, y1]] : [[a.x, y1], [b.x + b.w, y1]];
    let best: RecPt[] = [], cost = Infinity;
    for (const dir of [1, -1] as const) {
      const x = lane(a, dir, dots); if (x === null) continue; const side = dir > 0 ? a.x + a.w : a.x; let pts: RecPt[] = [[side, y1], [x, y1]];
      if (!free(x, y1, y2)) {
        const turn = y2 > y1 ? a.y + a.h + REC.ROW - up : a.y - up; let to: number | null = null, far = Infinity;
        for (const v of lanes(dots)) { const d = Math.abs(v - x) + Math.abs(v - cx); if (d < far && free(v, turn, y2)) { far = d; to = v; } }
        if (to === null) continue; pts = [...pts, [x, turn], [to, turn], [to, y2]];
      } else pts.push([x, y2]);
      pts.push([cx, y2], [cx, b.y]); const long = pts.reduce((n, p, i) => (i ? n + Math.abs(p[0] - pts[i - 1][0]) + Math.abs(p[1] - pts[i - 1][1]) : 0), 0) + pts.length * 24; if (long < cost) { cost = long; best = pts; }
    }
    return tidy(best);
  };
}

/** 겹친 점과 곧은 길의 가운데 점을 뺀다 */
function tidy(pts: readonly RecPt[]): RecPt[] {
  const out: RecPt[] = [];
  for (const p of pts) {
    const a = out[out.length - 1], b = out[out.length - 2]; if (a && same(a[0], p[0]) && same(a[1], p[1])) continue;
    if (a && b && ((same(a[0], p[0]) && same(b[0], p[0])) || (same(a[1], p[1]) && same(b[1], p[1])))) out.pop(); out.push(p);
  }
  return out;
}

const num = (n: number) => String(Math.round(n * 10) / 10);
/** 모서리를 6px 둥글린 SVG 길 */
export function linePath(pts: readonly RecPt[]): string {
  if (pts.length < 2) return ''; let d = `M${num(pts[0][0])} ${num(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]]; const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]); if (!l1 || !l2) continue; const r = Math.min(6, l1 / 2, l2 / 2);
    d += `L${num(b[0] - ((b[0] - a[0]) / l1) * r)} ${num(b[1] - ((b[1] - a[1]) / l1) * r)}Q${num(b[0])} ${num(b[1])} ${num(b[0] + ((c[0] - b[0]) / l2) * r)} ${num(b[1] + ((c[1] - b[1]) / l2) * r)}`;
  }
  const e = pts[pts.length - 1]; return `${d}L${num(e[0])} ${num(e[1])}`;
}
