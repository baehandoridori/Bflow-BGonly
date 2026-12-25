/**
 * 기록의 이어짐 (설계 5.7): 무엇을 기준으로 나왔고 무엇을 참고했나를 한 번 훑어 표로 만들고, 모으고 정렬하고, 한 문장으로 말한다. 화면 없이 돈다.
 * 장소와 시간대는 그림마다 적혀 있지 않으면 기준에서 물려받는다. 돌고 도는 기록은 먼저 만든 그림에서 끊는다.
 */
import { baeNeedsInset, type BaeJob, type BaeJobKind } from '../../../shared/bae/jobs.ts';
import { baeBaseIdOf, baeOwnPlace, baeRefIdsOf } from '../../../shared/bae/lineage.ts';
import { eulReul } from '../../../shared/bae/hangulKeys.ts';

/** 이어진 것끼리 · 장소 · 시간대 · 만든 때 · 안 모으기 */
export type RecBy = 'kin' | 'place' | 'sky' | 'when' | 'none';
/** 최근 먼저 · 오래된 것 먼저 · 이름순 · 많이 이어진 것 먼저 */
export type RecSort = 'new' | 'old' | 'name' | 'kin';
/** 그림자 없는 낮은 낮, 그림자 없는 밤은 밤 */
export type RecSky = 'day' | 'sunset' | 'night' | null;
/** base = 기준 (받은 목록 안), far = 목록 밖에 있는 기준의 id, refs = 참고한 그림 (받은 목록 안), rough = 같은 러프인지 알아보는 글자 */
export interface RecNode { id: string; name: string; at: number; base: string | null; far: string | null; refs: string[]; place: string | null; sky: RecSky; kind: BaeJobKind; by: string; rough: string | null; aspect: number }
/** kids = 여기서 나온 그림, users = 이 그림을 참고한 그림, family = 가족의 이름(첫 그림의 id), ties = 이어진 수, depth = 첫 그림에서 몇 걸음 */
export interface RecGraph {
  nodes: RecNode[]; byId: ReadonlyMap<string, RecNode>; kids: ReadonlyMap<string, readonly string[]>; users: ReadonlyMap<string, readonly string[]>;
  family: ReadonlyMap<string, string>; ties: ReadonlyMap<string, number>; depth: ReadonlyMap<string, number>;
}
/** units = 갈라지지 않게 함께 놓을 그림들. rough = 묶음 머리에 세울 러프. lone = 곁에 이어진 그림이 없는 것들의 묶음 */
export interface RecGroup { id: string; title: string; kin: boolean; lone: boolean; units: string[][]; count: number; span: string; rough: string | null }

export const REC_LONE = '아직 이어지지 않은 그림', REC_FAR = '기준이 목록 밖에 있는 그림', REC_NO_PLACE = '장소를 안 적은 그림', REC_NO_SKY = '적히지 않은 그림';
const SKY_OF: Record<string, RecSky> = { day: 'day', dayflat: 'day', sunset: 'sunset', night: 'night', nightflat: 'night' };
const SKY_NAME = { day: '낮', sunset: '노을', night: '밤' } as const;
const SKY_ORDER = ['낮', '노을', '밤', REC_NO_SKY];
const abc = new Intl.Collator('ko', { numeric: true }).compare;
const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
const older = (a: RecNode, b: RecNode) => a.at - b.at || (a.id < b.id ? -1 : 1);

function aspectOf(j: BaeJob): number {
  const { w, h } = j.result ?? {}; if (w && h) return w / h;
  const [a, b] = (j.summary?.ratio ?? '').split(':').map(Number); return a > 0 && b > 0 ? a / b : 16 / 9;
}

export function recGraph(jobs: readonly BaeJob[], nameOf: (j: BaeJob) => string): RecGraph {
  const has = new Set(jobs.map((j) => j.id)); const own = new Map(jobs.map((j) => [j.id, j]));
  const nodes = [...own.values()].map((j): RecNode => {
    const up = baeBaseIdOf(j); const known = !!up && has.has(up);
    return { id: j.id, name: nameOf(j), at: +new Date(j.createdAt), base: known ? up : null, far: up && !known ? up : null, refs: baeRefIdsOf(j).filter((id) => has.has(id)), place: null, sky: null, kind: j.kind, by: j.userName ?? '', rough: j.summary?.from?.rough ?? null, aspect: aspectOf(j) };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  cutRounds(nodes, byId);
  const kids = new Map<string, string[]>(), users = new Map<string, string[]>();
  for (const n of [...nodes].sort(older)) { if (n.base) push(kids, n.base, n.id); for (const r of n.refs) push(users, r, n.id); }
  // 첫 그림부터 내려가며: 깊이, 물려받는 장소와 시간대
  const depth = new Map<string, number>(); const time = new Map<string, string | null>();
  for (const list = nodes.filter((n) => !n.base); list.length;) {
    const n = list.pop()!; const s = own.get(n.id)!.summary; const up = n.base ? byId.get(n.base)! : null;
    depth.set(n.id, up ? depth.get(up.id)! + 1 : 0); n.place = baeOwnPlace(s, !!up) || up?.place || null; time.set(n.id, s?.time || (up && time.get(up.id)) || null); n.sky = SKY_OF[time.get(n.id) ?? ''] ?? null;
    for (const k of kids.get(n.id) ?? []) list.push(byId.get(k)!);
  }
  const ties = new Map(nodes.map((n) => [n.id, (kids.get(n.id)?.length ?? 0) + (users.get(n.id)?.length ?? 0) + n.refs.length + (n.base || n.far ? 1 : 0)]));
  return { nodes, byId, kids, users, family: families(nodes, byId, users), ties, depth };
}

/** 돌고 도는 잇기를 끊는다: 한 바퀴 안에서 먼저 만든 그림이 첫 그림이 된다. */
function cutRounds(nodes: readonly RecNode[], byId: ReadonlyMap<string, RecNode>): void {
  const done = new Set<string>();
  for (const from of nodes) {
    const path: RecNode[] = []; const here = new Set<string>(); let n: RecNode | undefined = from;
    while (n && !done.has(n.id) && !here.has(n.id)) { here.add(n.id); path.push(n); n = n.base ? byId.get(n.base) : undefined; }
    if (n && here.has(n.id)) [...path.slice(path.indexOf(n))].sort(older)[0].base = null;
    for (const x of path) done.add(x.id);
  }
}

/** 첫 그림끼리 한 가족인지 아는 것: 목록 밖에 있는 같은 기준, 없으면 같은 러프 */
const rootOfFamily = (n: RecNode): string => (n.far ? `far:${n.far}` : n.rough ? `rough:${n.rough}` : '');
/** 가족: 첫 그림이 같은 그림들. 목록 밖의 같은 기준에서 나왔거나 같은 러프에서 나온 첫 그림끼리도 한 가족이고, 참고로만 쓰인 그림은 그것을 가장 많이 쓴 가족에 들어간다. */
function families(nodes: readonly RecNode[], byId: ReadonlyMap<string, RecNode>, users: ReadonlyMap<string, readonly string[]>): Map<string, string> {
  const fam = new Map<string, string>(); const size = new Map<string, number>(); const roots = new Map<string, string>(); const line = [...nodes].sort(older);
  for (const n of line) if (!n.base) { const root = rootOfFamily(n); const first = root ? roots.get(root) : undefined; fam.set(n.id, first ?? n.id); if (root && !first) roots.set(root, n.id); }
  const rootOf = (n: RecNode): string => { const path: string[] = []; let x = n; while (!fam.has(x.id)) { path.push(x.id); x = byId.get(x.base!)!; } const f = fam.get(x.id)!; for (const id of path) fam.set(id, f); return f; };
  for (const n of line) { const f = rootOf(n); size.set(f, (size.get(f) ?? 0) + 1); }
  const many = (id: string) => { const f = fam.get(id)!; return size.get(f)! > 1 ? f : null; };
  const join = (id: string, f: string) => { fam.set(id, f); size.set(f, (size.get(f) ?? 0) + 1); };
  let loose = line.filter((n) => !many(n.id));
  for (let before = -1; before !== loose.length;) {
    before = loose.length;
    loose = loose.filter((n) => {
      const votes = new Map<string, number>(); for (const u of users.get(n.id) ?? []) { const f = many(u); if (f) votes.set(f, (votes.get(f) ?? 0) + 1); }
      const to = [...votes].sort((a, b) => b[1] - a[1] || size.get(b[0])! - size.get(a[0])! || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? n.refs.map(many).find(Boolean);
      if (to) join(n.id, to); return !to;
    });
  }
  // 남은 것끼리 참고로만 이어졌으면 저희끼리 한 가족
  const left = new Set(loose.map((n) => n.id));
  for (const n of loose) {
    if (!left.delete(n.id)) continue;
    for (const todo = [n]; todo.length;) { const x = todo.pop()!; for (const id of [...x.refs, ...(users.get(x.id) ?? [])]) if (left.delete(id)) { join(id, n.id); todo.push(byId.get(id)!); } }
  }
  return fam;
}

/** 이 그림과, 기준을 따라 올라가며 만나는 그림들과, 여기서 나온 그림들 */
export function recChain(g: RecGraph, id: string): string[] {
  const out = [id]; for (let n = g.byId.get(id); n?.base; n = g.byId.get(n.base)) out.push(n.base);
  for (const list = [...(g.kids.get(id) ?? [])]; list.length;) { const k = list.pop()!; out.push(k); list.push(...(g.kids.get(k) ?? [])); }
  return out;
}

/** 올해가 아니면 해까지 적는다 */
const dayText = (t: number, now: number) => { const d = new Date(t); const y = d.getFullYear(); return `${y === new Date(now).getFullYear() ? '' : `${y}년 `}${d.getMonth() + 1}월 ${d.getDate()}일`; };
/** '11월 5일 저녁': 하루를 새벽 · 오전 · 오후 · 저녁 넷으로 */
export const slotText = (at: number, now = Date.now()): string => `${dayText(at, now)} ${['새벽', '오전', '오후', '저녁'][Math.floor(new Date(at).getHours() / 6)]}`;
function daysOf(l: readonly RecNode[], now: number): string { let a = Infinity, b = -Infinity; for (const n of l) { a = Math.min(a, n.at); b = Math.max(b, n.at); } const [from, to] = [dayText(a, now), dayText(b, now)]; return from === to ? from : `${from}~${to}`; }
function placesOf(l: readonly RecNode[]): string { const p = [...new Set(l.map((n) => n.place).filter(Boolean))]; return p.slice(0, 2).join(', ') + (p.length > 2 ? ` 외 ${p.length - 2}곳` : ''); }

/** 모으고 정렬한다. 첫 그림은 늘 앞에 있고, 갈래(그림과 거기서 나온 것들)는 한 덩어리로 움직인다. now = 올해가 언제인지 (시험에서만 준다) */
export function recGroups(g: RecGraph, o: { by: RecBy; sort: RecSort; hit: (id: string) => boolean; now?: number }): RecGroup[] {
  const now = o.now ?? Date.now(); const at = (id: string) => g.byId.get(id)!; const same = (a: RecNode, b: RecNode) => b.at - a.at || (a.id < b.id ? -1 : 1);
  const main: Record<RecSort, (a: RecNode, b: RecNode) => number> = { new: (a, b) => b.at - a.at, old: (a, b) => a.at - b.at, name: (a, b) => abc(a.name, b.name), kin: (a, b) => g.ties.get(b.id)! - g.ties.get(a.id)! };
  const cmp = (a: RecNode, b: RecNode) => main[o.sort](a, b) || same(a, b);
  const make = (id: string, title: string, units: RecNode[][], more: Partial<RecGroup> = {}): RecGroup => { const l = units.flat(); return { id, title, kin: false, lone: false, units: units.map((u) => u.map((n) => n.id)), count: l.length, span: o.by === 'when' ? placesOf(l) : daysOf(l, now), rough: null, ...more }; };
  const singles = (l: RecNode[]) => l.sort(cmp).map((n) => [n]);
  if (o.by === 'none') { const l = g.nodes.filter((n) => o.hit(n.id)); return l.length ? [make('', '', singles(l))] : []; }
  if (o.by === 'kin') {
    const fams = new Map<string, RecNode[]>(); for (const n of g.nodes) push(fams, g.family.get(n.id)!, n);
    // 갈래와 가족은 그 안의 가장 최근(또는 가장 오래된) 그림으로 줄을 선다
    const rank: Record<RecSort, (l: readonly RecNode[]) => number> = { new: (l) => -Math.max(...l.map((n) => n.at)), old: (l) => Math.min(...l.map((n) => n.at)), kin: (l) => -l.length, name: () => 0 };
    const order = (a: RecNode[], b: RecNode[]) => rank[o.sort](a) - rank[o.sort](b) || cmp(a[0], b[0]);
    const branch = (n: RecNode): RecNode[] => [n, ...branches(n).flat()]; const branches = (n: RecNode): RecNode[][] => (g.kids.get(n.id) ?? []).map((k) => branch(at(k))).sort(order);
    const kin: [RecNode[], RecGroup][] = []; const lone: RecNode[] = [], far: RecNode[] = [];
    for (const [id, l] of fams) {
      if (l.length < 2) { if (o.hit(id)) (l[0].far ? far : lone).push(l[0]); continue; } if (!l.some((n) => o.hit(n.id))) continue;
      const first = at(id), root = rootOfFamily(first); const sibling = (n: RecNode) => !n.base && n !== first && !!root && rootOfFamily(n) === root;
      const units = [[first], ...[...branches(first), ...l.filter(sibling).map(branch)].sort(order)]; const got = new Set(units.flat());
      const rest = l.filter((n) => !got.has(n) && !n.base).map(branch).sort(order); const all = [first, ...l.filter((n) => n !== first)];
      kin.push([all, make(id, first.name, [...units, ...rest], { kin: true, rough: sharedRough(l) })]);
    }
    kin.sort((a, b) => order(a[0], b[0])); const groups = kin.map((x) => x[1]);
    if (far.length) groups.push(make('far', REC_FAR, singles(far), { lone: true })); if (lone.length) groups.push(make('lone', REC_LONE, singles(lone), { lone: true })); return groups;
  }
  const titleOf = (n: RecNode) => (o.by === 'place' ? n.place ?? REC_NO_PLACE : o.by === 'when' ? slotText(n.at, now) : n.sky ? SKY_NAME[n.sky] : REC_NO_SKY);
  const by = new Map<string, RecNode[]>(); for (const n of g.nodes.filter((x) => o.hit(x.id)).sort(cmp)) push(by, titleOf(n), n);
  const list = [...by].map(([title, l]) => ({ l, g: make(title, title, l.map((n) => [n])) }));
  if (o.by === 'sky') list.sort((a, b) => SKY_ORDER.indexOf(a.g.title) - SKY_ORDER.indexOf(b.g.title));
  else if (o.by === 'when') list.sort((a, b) => (o.sort === 'old' ? 1 : -1) * (a.l[0].at - b.l[0].at));
  else { const late = (x: { g: RecGroup }) => (x.g.title === REC_NO_PLACE ? 1 : 0); list.sort((a, b) => late(a) - late(b) || (o.sort === 'name' ? abc(a.g.title, b.g.title) : 0)); }
  return list.map((x) => x.g);
}
/** 묶음 머리에 세울 러프: 처음부터 그 러프로 그린 그림이 있고, 둘 이상이 쓴 것 가운데 가장 많이 쓴 것 */
function sharedRough(l: readonly RecNode[]): string | null {
  const first = new Set(l.filter((x) => !x.base && !x.far).map((x) => x.rough)); const n = new Map<string, number>(); for (const x of l) if (x.rough && first.has(x.rough)) n.set(x.rough, (n.get(x.rough) ?? 0) + 1);
  const [best] = [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)); return best && best[1] > 1 ? best[0] : null;
}

/** 이 그림이 어떻게 나왔는지 한 문장. nameOf 가 null 이면 받은 목록에 없는 그림이다. */
export function recSentence(j: BaeJob, nameOf: (id: string) => string | null): string {
  if (j.status !== 'done') return j.status === 'failed' ? '만들다가 실패했어요.' : j.status === 'stopped' ? '만들다가 그만뒀어요.' : '아직 만드는 중이에요.';
  const up = baeBaseIdOf(j); const known = up && nameOf(up); const { from } = j.summary ?? {}; const cut = from?.set === null;   // 사람이 잇지 않기로 했다: 무엇에서 나왔는지 말하지 않는다
  const base = known ? `“${known}”` : up ? '목록 밖의 그림' : cut || j.kind === 'new' || j.kind === 'import' ? '' : j.kind === 'same' && !from ? '다른 그림' : '파일에서 불러온 그림'; const on = base + eulReul(known || '그림');
  const refs = baeRefIdsOf(j).map(nameOf).filter((n): n is string => !!n); const more = refs.length - 2; const seen = refs.slice(0, 2);
  const used = refs.length ? `${seen.map((n) => `“${n}”`).join(', ')}${more > 0 ? ` 외 ${more}장을` : eulReul(seen[seen.length - 1])} 참고해서` : ''; const n = j.summary?.edit?.marks.length ?? 0;
  switch (j.kind) {
    case 'edit': { const some = n && j.summary.edit!.scope === 'marks'; const left = baeNeedsInset(j) ? ' 표시한 곳만 이어 붙이는 일이 남았어요.' : '';
      if (cut) return some ? `${n}곳을 고친 그림이에요.${left}` : '전체를 다시 그린 그림이에요.'; return some ? `${base}에서 ${n}곳을 고쳤어요.${left}` : `${on} 전체 다시 그렸어요.`; }
    case 'upscale': return cut ? '4K로 키운 그림이에요.' : `${on} 4K로 키웠어요.`;
    case 'denoise': return cut ? '노이즈를 뺀 그림이에요.' : `${base}에서 노이즈를 뺐어요.`;
    case 'layers': return cut ? '레이어로 나눈 그림이에요.' : `${on} 레이어로 나눴어요.`;
    case 'angle': if (cut) return `${used ? `${used} ` : ''}다른 각도에서 그린 그림이에요.`; return used ? `${on} 기준으로, ${used} 다른 각도에서 그렸어요.` : `${on} 다른 각도에서 그렸어요.`;
    default: if (base) return `${on} 기준으로${used ? `, ${used}` : ''} 그렸어요.`; return used ? `${used} 새로 그렸어요.` : j.kind === 'import' ? '파일에서 불러온 그림이에요.' : '새로 그린 배경이에요.';
  }
}
