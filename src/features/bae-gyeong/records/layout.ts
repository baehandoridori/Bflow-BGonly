/**
 * 기록의 자리 (설계 5.7): 카드 · 묶음 제목 · 받침 · 러프 카드가 놓일 곳을 정한다. 화면 없이 돈다.
 * 나란히 선 묶음들은 그림의 높이를 맞춘다. 그래야 줄 사이가 끝까지 비어 있어서 선이 지나갈 수 있다 (lines.ts).
 */
import { recGroups, type RecGraph, type RecGroup, type RecSort } from './model.ts';

export type RecView = 'frames' | 'tree' | 'list';
/** GAP 칸 사이, TREE 이어진 그림의 칸 사이, ROW 줄 사이, HEAD 제목 높이, LEAD 제목과 첫 줄 사이(선이 지나간다), SLIM 이보다 좁으면 여백을 줄인다 */
export const REC = { GAP: 18, TREE: 30, ROW: 26, HEAD: 36, LEAD: 24, SLIM: 520, MIN: 96, MAX: 280 } as const;

/** ih = 그림 높이, h = 이름까지. pile = 포갠 묶음에서 몇째 장 (0 이 맨 위, 3 부터는 안 보인다) */
export interface RecBox { id: string; x: number; y: number; w: number; ih: number; h: number; pile?: number }
/** pile = 한 장으로 포갠 묶음 (제목이 그림 아래에 있다) */
export interface RecHead { id: string; title: string; note: string; span: string; open: boolean; pile: boolean; x: number; y: number; w: number; h: number }
/** rail = 받침 왼쪽으로 선이 내려가는 자리 */
export interface RecTray { id: string; x: number; y: number; w: number; h: number; rail: number }
export interface RecRough { key: string; id: string; x: number; y: number; w: number; ih: number; h: number }
/** 읽는 차례의 한 칸: 묶음 제목 · 러프 카드(그 묶음의 id) · 그림 */
export interface RecItem { kind: 'head' | 'rough' | 'card'; id: string }
export interface RecLayout { view: RecView; width: number; gap: number; items: RecItem[]; boxes: ReadonlyMap<string, RecBox>; heads: RecHead[]; trays: RecTray[]; roughs: RecRough[]; height: number }
export interface RecLayOpts { width: number; size: number; open: (groupId: string) => boolean }

const ROUGH = Symbol('rough'); type Cell = [string | typeof ROUGH, number, number];
/** 글자를 재지 않고 어림한 너비: 한글은 글자 크기만큼, 나머지는 그 절반 남짓 */
const textW = (s: string, px: number) => [...s].reduce((n, c) => n + (c > '⺀' ? px : px * 0.56), 0);
export const recCount = (x: RecGroup): string => (x.kin ? `이어진 그림 ${x.count}장` : `${x.count}장`);

function grid(W: number, size: number, tray: boolean, gap: number) {
  const slim = W < REC.SLIM; const R = tray ? (slim ? 8 : 12) : 0; let L = tray ? (slim ? 16 : 22) : 0; let want = Math.min(size, W);
  if (slim && want <= 200) want = Math.min(want, (W - L - R - gap) / 2);   // 좁아도 두 장은 나란히
  if (W - L - R < want * 2 + gap) L = tray ? 26 : 18;                      // 한 줄에 한 장이면 선이 왼쪽으로 내려간다
  const n = Math.max(1, Math.floor((W - L - R + gap) / (want + gap) + 1e-6)); const w = Math.floor((W - L - R - (n - 1) * gap) / n); const ih = Math.round((w * 9) / 16); const name = size < 120 ? 26 : 46;   // 작은 그림에는 이름 한 줄만
  return { L, R, n, w, ih, name, h: ih + name, row: ih + name + REC.ROW };
}

/** 묶음 하나를 칸에 채운다. 갈래(unit)는 한 줄에 들어가면 갈라놓지 않는다. 다만 줄이 반 넘게 비면 이어 붙인다 (첫 그림이 혼자 남지 않게). */
function fill(x: RecGroup, n: number): { at: Cell[]; cols: number; rows: number } {
  const at: Cell[] = []; let c = 0, r = 0, cols = 1; if (x.rough) at.push([ROUGH, c++, r]);
  for (const u of x.units) {
    if (c && c + u.length > n && u.length <= n && n - c <= n / 2) { c = 0; r++; }
    for (const id of u) { if (c === n) { c = 0; r++; } at.push([id, c++, r]); cols = Math.max(cols, c); }
  }
  return { at, cols, rows: r + 1 };
}

/** 액자: 묶음이 낱말처럼 흐른다. 가족은 받침 위에, 포갠 묶음은 한 장으로. 나란히 세우려고 그림을 조금(8%까지) 줄이기도 한다. */
export function layFrames(_g: RecGraph, groups: readonly RecGroup[], o: RecLayOpts): RecLayout {
  const G = REC.GAP, W = o.width; const up = (x: RecGroup) => !x.title || o.open(x.id); const tray = groups.some((x) => x.kin && up(x)); const { L, R, n, w: full, name } = grid(W, o.size, tray, G);
  const boxes = new Map<string, RecBox>(); const heads: RecHead[] = [], trays: RecTray[] = [], roughs: RecRough[] = [], items: RecItem[] = [];
  interface Put { x: RecGroup; on: boolean; cells: ReturnType<typeof fill> | null; cols: number }
  const lead = (p: Put, i: number) => (p.on || !i ? L : 0); const gapTo = (p: Put) => (p.on ? 14 : G); let shelf: Put[] = [], y = 0;
  /** 이 묶음들을 나란히 세울 때의 그림 너비 */
  const fit = (s: readonly Put[]) => Math.min(full, Math.floor((W - s.reduce((sum, p, i) => sum + lead(p, i) + (p.cols - 1) * G + (p.on ? R : 0) + (i ? gapTo(s[i - 1]) : 0), 0)) / s.reduce((sum, p) => sum + p.cols, 0)));
  const flush = () => {
    const w = fit(shelf), ih = Math.round((w * 9) / 16), h = ih + name, row = h + REC.ROW; let x = 0, tall = 0;
    const titled = shelf.some((p) => p.cells && p.x.title); const top = titled ? REC.HEAD + REC.LEAD + (tray ? 6 : 0) : shelf.some((p) => p.cells) ? REC.LEAD : 12; const y0 = y + top;
    shelf.forEach((p, i) => {
      const left = x + lead(p, i), wide = lead(p, i) + p.cols * (w + G) - G + (p.on ? R : 0); const head = { id: p.x.id, title: p.x.title, note: recCount(p.x), span: p.x.span }; if (p.x.title) items.push({ kind: 'head', id: p.x.id });
      if (!p.cells) {
        p.x.units.flat().forEach((id, k) => { const d = Math.min(k, 2); items.push({ kind: 'card', id }); boxes.set(id, { id, x: left + d * 6, y: y0 + 12 - d * 6, w: w - 12, ih: ih - 12, h: ih - 12, pile: k }); });
        heads.push({ ...head, note: `${p.x.count}장`, open: false, pile: true, x: left, y: y0, w, h }); tall = Math.max(tall, top + h);
      } else {
        for (const [id, c, r] of p.cells.at) { const b = { x: left + c * (w + G), y: y0 + r * row, w, ih, h }; if (id === ROUGH) { items.push({ kind: 'rough', id: p.x.id }); roughs.push({ key: p.x.rough!, id: p.x.id, ...b }); } else { items.push({ kind: 'card', id }); boxes.set(id, { id, ...b }); } }
        const H = top + p.cells.rows * row - REC.ROW + (p.on ? 10 : 0), hx = p.on ? x + 8 : Math.max(0, left - 6); tall = Math.max(tall, H);
        if (p.x.title) heads.push({ ...head, open: true, pile: false, x: hx, y: y + (tray ? 6 : 0), w: x + wide - hx - (p.on ? 8 : 0), h: REC.HEAD });
        if (p.on) trays.push({ id: p.x.id, x, y, w: i === shelf.length - 1 ? W - x : wide, h: H, rail: left - 12 });
      }
      x += wide + gapTo(p);
    });
    y += tall + (tray ? 16 : 20); shelf = [];
  };
  for (const x of groups) {
    const cells = up(x) ? fill(x, n) : null; const title = cells && x.title ? Math.min(n, Math.ceil((44 + textW(x.title, 16) + textW(recCount(x), 14) + G) / (full + G))) : 1;
    const p: Put = { x, on: !!cells && tray && x.kin, cells, cols: Math.max(cells?.cols ?? 1, title) }; if (shelf.length && fit([...shelf, p]) < full * 0.92) flush(); shelf.push(p);
  }
  if (shelf.length) flush();
  return { view: 'frames', width: W, gap: G, items, boxes, heads, trays, roughs, height: y };
}

/** 이어진 그림: 장소마다 받침 하나. 갈래는 왼쪽에서 오른쪽으로 가고, 오른쪽 끝에 닿으면 다음 줄로 내려온다. 장소를 안 적은 가족은 저희끼리 받침 하나, 곁에 이어진 그림이 없는 것들은 받침 없이 뒤에. */
export function layTree(g: RecGraph, o: RecLayOpts & { hit: (id: string) => boolean; sort: RecSort }): RecLayout {
  const G = REC.TREE, W = o.width; const { L, n, w, ih, h, row } = grid(W, o.size, true, G);
  const boxes = new Map<string, RecBox>(); const heads: RecHead[] = [], trays: RecTray[] = [], roughs: RecRough[] = [], items: RecItem[] = []; let y = 0;
  interface Sec { id: string; title: string; kin: RecGroup[]; ones: string[] }
  const groups = recGroups(g, { by: 'kin', sort: o.sort, hit: o.hit }); const secs = new Map<string, Sec>(); const rest: Sec[] = [];
  for (const x of groups) if (x.kin) { const place = g.byId.get(x.id)!.place; const id = place ? `place:${place}` : x.id; const s = secs.get(id); if (s) s.kin.push(x); else secs.set(id, { id, title: place ?? x.title, kin: [x], ones: [] }); }
  for (const x of groups) if (x.lone) { const s: Sec = { id: x.id, title: x.title, kin: [], ones: [] }; for (const id of x.units.flat()) (secs.get(`place:${g.byId.get(id)!.place}`) ?? s).ones.push(id); if (s.ones.length) rest.push(s); }
  for (const s of [...secs.values(), ...rest]) {
    const open = o.open(s.id); const on = !rest.includes(s); items.push({ kind: 'head', id: s.id }); heads.push({ id: s.id, title: s.title, note: `${s.kin.reduce((c, x) => c + x.count, s.ones.length)}장`, span: '', open, pile: false, x: on ? 8 : 0, y: y + 6, w: W - (on ? 16 : 0), h: REC.HEAD });
    if (!open) { if (on) trays.push({ id: s.id, x: 0, y, w: W, h: REC.HEAD + 12, rail: L - 12 }); y += REC.HEAD + 12 + 16; continue; }
    const y0 = y + 6 + REC.HEAD + REC.LEAD; const put = (r: number, c: number) => ({ x: L + c * (w + G), y: y0 + r * row, w, ih, h }); const card = (id: string, r: number, c: number) => { items.push({ kind: 'card', id }); boxes.set(id, { id, ...put(r, c) }); };
    /** 나온 그림들을 놓고 마지막 줄을 돌려준다: 갈래가 이어지는 것은 저마다 한 줄, 나머지는 나란히 */
    const grow = (kids: readonly string[], r: number, c: number): number => {
      const next = c + 1 < n ? c + 1 : Math.min(1, n - 1); let line = c + 1 < n ? r : r + 1, last = r; const more = (id: string) => g.kids.get(id) ?? [];
      for (const id of kids) if (more(id).length) { card(id, line, next); last = grow(more(id), line, next); line = last + 1; }
      let at = next; for (const id of kids) if (!more(id).length) { if (at === n) { at = next; line++; } card(id, line, at++); last = line; }
      return last;
    };
    /** 저희끼리 이어진 것이 없는 그림들: 왼쪽부터 나란히 */
    const flat = (ids: readonly string[], r: number): number => { ids.forEach((id, i) => card(id, r + Math.floor(i / n), i % n)); return r + Math.ceil(ids.length / n); };
    let r = 0;
    for (const x of s.kin) {
      const tops = x.units.flat().filter((id) => !g.byId.get(id)!.base); const same = x.rough ? tops.filter((id) => { const n = g.byId.get(id)!; return n.rough === x.rough && !n.far; }) : [];
      if (same.length) { items.push({ kind: 'rough', id: x.id }); roughs.push({ key: x.rough!, id: x.id, ...put(r, 0) }); r = grow(same, r, 0) + 1; }
      const rest = tops.filter((id) => !same.includes(id)); for (const id of rest) { const kids = g.kids.get(id); if (kids?.length) { card(id, r, 0); r = grow(kids, r, 0) + 1; } }
      r = flat(rest.filter((id) => !g.kids.get(id)?.length), r);
    }
    r = flat(s.ones, r); const H = y0 - y + r * row - REC.ROW + 10; if (on) trays.push({ id: s.id, x: 0, y, w: W, h: H, rail: L - 12 }); y += H + 16;
  }
  return { view: 'tree', width: W, gap: G, items, boxes, heads, trays, roughs, height: y };
}

/** 목록: 한 줄에 한 장. 가족으로 모았으면 이어진 깊이만큼 들여 쓴다. */
export function layList(g: RecGraph, groups: readonly RecGroup[], o: RecLayOpts): RecLayout {
  const W = o.width; const step = W < REC.SLIM ? 12 : 24; const ih = Math.round((Math.min(170, Math.max(72, o.size * 0.62)) * 9) / 16), h = ih + 14; const boxes = new Map<string, RecBox>(); const heads: RecHead[] = [], items: RecItem[] = []; let y = 0;
  for (const x of groups) {
    const open = !x.title || o.open(x.id); if (x.title) { items.push({ kind: 'head', id: x.id }); heads.push({ id: x.id, title: x.title, note: recCount(x), span: x.span, open, pile: false, x: 0, y, w: W, h: REC.HEAD }); y += REC.HEAD + 8; }
    if (open) for (const id of x.units.flat()) { const d = x.kin ? Math.min(3, g.depth.get(id) ?? 0) * step : 0; items.push({ kind: 'card', id }); boxes.set(id, { id, x: d, y, w: W - d, ih, h }); y += h; }
    if (x.title) y += 10;
  }
  return { view: 'list', width: W, gap: 0, items, boxes, heads, trays: [], roughs: [], height: y };
}
