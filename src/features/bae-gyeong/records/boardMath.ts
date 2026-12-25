/** 기록 판의 셈 (설계 5.7): 화살표로 옮겨 가기 · Tab 이 서는 곳 · 목록의 칸 · 포개기 · 자리를 옮길 그림 · 고른 그림에서 본 자리 · 어느 크기의 그림을 읽나. 화면은 RecordBoard.tsx. */
import type { RecBox, RecItem, RecLayout } from './layout';
import type { RecGraph } from './model';

/** 작은 그림(긴 변 320)을 조금(1.25배까지) 늘려 보이는 것은 괜찮다. 그보다 크게 보일 때만 큰 미리보기를 받는다. */
export const pictureSize = (px: number, dpr: number): 'thumb' | 'large' => (px * dpr <= 400 ? 'thumb' : 'large');

/** 포갠 묶음. all = 모두 포갰고 but 만 펼쳤다. 아니면 모두 펼쳤고 but 만 포갰다. */
export interface RecFold { all: boolean; but: readonly string[] }
export const foldOpen = (f: RecFold | undefined, id: string): boolean => !f || f.all === f.but.includes(id);
export const foldFlip = (f: RecFold | undefined, id: string): RecFold => { const { all, but } = f ?? { all: false, but: [] }; return { all, but: but.includes(id) ? but.filter((x) => x !== id) : [...but, id] }; };
export const foldAny = (f: RecFold | undefined): boolean => !!f && (f.all || f.but.length > 0);

export const itemKey = (i: RecItem): string => `${i.kind}:${i.id}`;
type Arrow = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';
/** 화살표로 옮겨 갈 곳. 옆은 같은 줄의 가까운 것이고, 줄이 끝나면 차례의 다음 것. 위아래는 가장 가까운 줄에서 가운데가 가까운 것. */
export function recStep(l: RecLayout, at: string, key: Arrow): string | null {
  const heads = new Map(l.heads.map((h) => [h.id, h])), roughs = new Map(l.roughs.map((r) => [r.id, r]));
  const spots = l.items.flatMap((i) => {
    const key = itemKey(i); if (i.kind === 'head') { const h = heads.get(i.id)!; return [{ key, x: h.x, y: h.y, mid: h.x + (h.pile ? h.w : Math.min(h.w, 160)) / 2 }]; }
    const b: RecBox | undefined = i.kind === 'card' ? l.boxes.get(i.id) : roughs.get(i.id); return b && b.pile === undefined ? [{ key, x: b.x, y: b.y, mid: b.x + b.w / 2 }] : [];
  });
  const n = spots.findIndex((s) => s.key === at); const me = spots[n]; if (!me) return spots[0]?.key ?? null;
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const dir = key === 'ArrowRight' ? 1 : -1; const beside = spots.filter((s) => Math.abs(s.y - me.y) < 8 && (s.x - me.x) * dir > 0).sort((a, b) => (a.x - b.x) * dir)[0];
    return (beside ?? spots[n + dir])?.key ?? null;
  }
  let best: string | null = null, low = Infinity;
  for (const s of spots) { const dy = key === 'ArrowDown' ? s.y - me.y : me.y - s.y; if (dy < 8) continue; const far = dy * 4 + Math.abs(s.mid - me.mid); if (far < low) { low = far; best = s.key; } }
  return best;
}

/** Tab 으로 들어오는 한 곳: 마지막에 있던 곳, 없으면 고른 그림, 그것도 없으면 맨 처음. 포갠 묶음 안의 그림이면 그 묶음의 단추에 선다. */
export function recStop(l: RecLayout | null, at: string | null, picked: string | null): string | null {
  if (!l) return null; let head: string | null = null; const stops = new Map<string, string>();
  for (const i of l.items) { const key = itemKey(i); if (i.kind === 'head') head = key; const under = i.kind === 'card' && l.boxes.get(i.id)!.pile !== undefined; stops.set(key, under && head ? head : key); }
  return (at && stops.get(at)) || (picked && stops.get(`card:${picked}`)) || [...stops.values()][0] || null;
}

/** 찾아간 그림이 다 보이려면 어디로 굴릴까 (null = 이미 다 보인다). cover = 아래에 붙은 칸이 가리는 높이. */
export function recReveal(top: number, h: number, v: { top: number; height: number; cover: number }): number | null {
  const see = v.height - v.cover; return top >= v.top && top + h <= v.top + see ? null : top - (see - h) / 2;
}

/** 목록에서 이름 곁에 서는 칸과 그 너비. 판의 너비에서 한 번만 정하고 제목 줄과 모든 줄이 같이 쓴다 (줄마다 정하면 들여 쓴 줄이 어긋난다). */
const COL = { base: 180, refs: 150, maker: 84, when: 116, stamp: 92 } as const;
export type RecCol = keyof typeof COL;
/** 좁을 때 빠지는 차례. 만든 때와 만든 사람은 이름 아래 줄로, 도장은 그림 위로 옮겨 간다 (RecordCard) */
const LEAVE: RecCol[] = ['refs', 'when', 'maker', 'stamp', 'base'];
/** NAME 이름 칸에 적어도 남길 너비, SPACE 칸 사이, EDGE 줄의 양쪽 여백 (records.css 와 같다) */
const NAME = 170, SPACE = 14, EDGE = 44;
/** pic = 그림 너비, indent = 가족을 들여 쓴 가장 깊은 너비 */
export function recCols(width: number, pic: number, indent: number, maker: boolean): RecCol[] {
  let cols = (Object.keys(COL) as RecCol[]).filter((c) => maker || c !== 'maker'); const name = () => width - EDGE - indent - pic - SPACE * (cols.length + 1) - cols.reduce((n, c) => n + COL[c], 0);
  for (const c of LEAVE) { if (name() >= NAME) break; cols = cols.filter((x) => x !== c); }
  return cols;
}
export const recTracks = (cols: readonly RecCol[]): string => ['minmax(0, 1fr)', ...cols.map((c) => `${COL[c]}px`)].join(' ');

/** dx · dy = 앞 자리에서 새 자리까지. fade = 새로 나타나거나(in) 포개지며 뒤로 사라진다(out) */
export interface RecFlight { id: string; dx: number; dy: number; fade: 'in' | 'out' | null }
/** 자리가 바뀐 그림 가운데 화면 둘레(lo~hi)에 있던 것과 올 것. 나머지는 바로 새 자리에 있다. */
export function recFlights(was: RecLayout, now: RecLayout, lo: number, hi: number): RecFlight[] {
  const seen = (b: RecBox) => b.y < hi && b.y + b.h > lo; const under = (b: RecBox) => (b.pile ?? 0) > 2; const out: RecFlight[] = [];
  for (const b of now.boxes.values()) {
    const a = was.boxes.get(b.id); if (!a) { if (seen(b) && !under(b)) out.push({ id: b.id, dx: 0, dy: 0, fade: 'in' }); continue; }
    if ((a.x === b.x && a.y === b.y && under(a) === under(b)) || (under(a) && under(b)) || (!seen(a) && !seen(b))) continue;
    out.push({ id: b.id, dx: a.x - b.x, dy: a.y - b.y, fade: under(a) === under(b) ? null : under(b) ? 'out' : 'in' });
  }
  return out;
}

/** 고른 그림에서 보면 이 그림은: 기준 · 참고 · 그 줄기의 첫 그림 · 그 밖에 이어진 그림(near) · 상관없음 */
export function recRole(g: RecGraph, picked: string | null, id: string): 'base' | 'ref' | 'first' | 'near' | null {
  const p = picked ? g.byId.get(picked) : undefined; if (!p || id === picked) return null; if (p.base === id) return 'base'; if (p.refs.includes(id)) return 'ref';
  let top = p; while (top.base) { top = g.byId.get(top.base)!; if (top.id === id) return top.base ? 'near' : 'first'; }
  for (let n = g.byId.get(id); n?.base; n = g.byId.get(n.base)) if (n.base === picked) return 'near';
  return g.users.get(picked!)?.includes(id) ? 'near' : null;
}
/** 받침 위에 놓인 것인가: 바닥색이 다르다 (제목과 이름 단추가 바닥색으로 뒤의 선을 가린다) */
export const recOnTray = (l: RecLayout, b: { x: number; y: number }): boolean => l.trays.some((t) => b.x >= t.x && b.x < t.x + t.w && b.y >= t.y && b.y < t.y + t.h);
