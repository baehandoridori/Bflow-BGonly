/** BAE경 기록의 자리와 선 (설계 5.7): 카드가 겹치거나 넘치지 않고, 선이 그림과 이름을 가리지 않는다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { recGraph, recGroups, type RecBy, type RecGraph } from '../src/features/bae-gyeong/records/model.ts';
import { layFrames, layList, layTree, type RecLayout } from '../src/features/bae-gyeong/records/layout.ts';
import { linePath, recLines, type RecLine } from '../src/features/bae-gyeong/records/lines.ts';

const WIDTHS = [390, 552, 760, 1180, 1440], SIZES = [96, 158, 280], BYS: RecBy[] = ['kin', 'place', 'sky', 'when', 'none'];
const name = (j: any): string => j.name ?? j.id; const all = () => true;
const rec = (id: string, o: { parent?: string; at?: number; refs?: string[]; rough?: string; place?: string; time?: string; kind?: string } = {}): any => ({
  id, kind: o.kind ?? 'new', status: 'done', parentJobId: o.parent ?? null, name: null, createdAt: new Date(+new Date(2026, 10, 5, 9) + (o.at ?? 0) * 60e3).toISOString(), userName: '그린이', images: {}, result: { w: 16, h: 9 },
  summary: { from: { bases: [], refs: o.refs ?? [], ...(o.rough ? { rough: o.rough } : {}) }, ...(o.place ? { placeName: o.place } : {}), ...(o.time ? { time: o.time } : {}) },
});
/** 정해진 씨앗으로 가족 · 갈래 · 참고 · 같은 러프가 섞인 기록 n 장을 만든다 */
function families(n: number, seed: number): any[] {
  let s = seed * 7919 + 1; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647; const pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)];
  const out: any[] = []; const places = ['거실', '골목', '편의점 앞', '학교 옥상으로 올라가는 계단과 철문 앞']; const times = ['day', 'sunset', 'night', 'dayflat'];
  for (let i = 0; i < n; i++) {
    const near = out.slice(-9).map((j) => j.id); const parent = near.length && rnd() < 0.62 ? pick(near) : undefined; const refs = out.length > 4 && rnd() < 0.3 ? [...new Set([pick(out).id, pick(out).id])].filter((x) => x !== parent) : [];
    out.push(rec(`n${i}`, { parent, at: i * 37, refs, place: !parent && rnd() < 0.7 ? pick(places) : undefined, time: !parent && rnd() < 0.8 ? pick(times) : undefined, rough: !parent && rnd() < 0.4 ? `R${Math.floor(rnd() * 4)}` : undefined, kind: parent && rnd() < 0.5 ? 'edit' : 'new' }));
  }
  return out;
}
type Rect = { x: number; y: number; w: number; h: number };
/** 가리면 안 되는 자리: 카드(이름까지), 포갠 묶음, 러프 카드 */
const solids = (l: RecLayout): Rect[] => [...[...l.boxes.values()].filter((b) => (b.pile ?? 0) < 3), ...l.roughs, ...l.heads.filter((h) => h.pile)];
const crossing = (x: RecLine, l: RecLayout): number => {
  let n = 0; for (let i = 1; i < x.pts.length; i++) { const [[ax, ay], [bx, by]] = [x.pts[i - 1], x.pts[i]]; for (const r of solids(l)) if (Math.max(ax, bx) > r.x + 1 && Math.min(ax, bx) < r.x + r.w - 1 && Math.max(ay, by) > r.y + 1 && Math.min(ay, by) < r.y + r.h - 1) n++; }
  return n;
};
/** 나온 그림의 가장자리에서 떠나 받는 그림의 가장자리에 닿는다 */
const joined = (x: RecLine, l: RecLayout): boolean => {
  const at = (id: string): Rect => l.boxes.get(id) ?? l.roughs.find((r) => `rough:${r.key}` === id)!; const near = (a: number, b: number) => Math.abs(a - b) < 0.5; if (x.pts.length < 2) return false;
  const edge = ([px, py]: [number, number], r: Rect) => (px >= r.x - 0.5 && px <= r.x + r.w + 0.5 && py >= r.y - 0.5 && py <= r.y + r.h + 0.5) && (near(px, r.x) || near(px, r.x + r.w) || near(py, r.y)); return edge(x.pts[0], at(x.from)) && edge(x.pts[x.pts.length - 1], at(x.to));
};
const inside = (x: RecLine, W: number) => x.pts.every(([px, py]) => px >= 0 && px <= W && py >= 0);
const some = (id: string) => id.length % 3 !== 0;
/** 고른 그림마다 다시 셈하면 오래 걸리므로 몇 장만 고른다 */
const picks = (g: RecGraph) => [null, ...g.nodes.filter((_, i) => i % 4 === 0).map((n) => n.id)];

for (const width of WIDTHS) for (const size of SIZES) test(`액자 ${width} · ${size}: 선이 그림과 이름을 가리지 않는다`, () => {
  for (const by of BYS) for (const seed of [1, 2, 3]) for (const open of [all, some]) {
    const g = recGraph(families(60, seed), name), l = layFrames(g, recGroups(g, { by, sort: 'new', hit: all }), { width, size, open });
    for (const p of picks(g)) for (const x of recLines(g, l, 'frames', by, p)) { assert.equal(crossing(x, l), 0, `${by} ${seed} ${p} ${x.kind} ${x.from}→${x.to} ${JSON.stringify(x.pts)}`); assert.ok(inside(x, width) && joined(x, l), `${by} ${seed} ${x.kind} ${x.from}→${x.to} ${JSON.stringify(x.pts)}`); }
  }
});
for (const width of WIDTHS) for (const size of SIZES) test(`이어진 그림 ${width} · ${size}: 선이 그림과 이름을 가리지 않는다`, () => {
  for (const seed of [1, 2, 3]) for (const open of [all, some]) {
    const g = recGraph(families(60, seed), name), l = layTree(g, { width, size, open, hit: all, sort: 'new' });
    for (const p of picks(g)) for (const x of recLines(g, l, 'tree', 'kin', p)) { assert.equal(crossing(x, l), 0, `${seed} ${p} ${x.kind} ${x.from}→${x.to} ${JSON.stringify(x.pts)}`); assert.ok(inside(x, width) && joined(x, l), `${seed} ${x.kind} ${x.from}→${x.to} ${JSON.stringify(x.pts)}`); }
  }
});

const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;
test('카드끼리 겹치지 않고 너비를 넘지 않는다', () => {
  for (const width of WIDTHS) for (const size of SIZES) for (const seed of [1, 2]) for (const open of [all, some]) {
    const g = recGraph(families(60, seed), name); const o = { width, size, open };
    const views: [string, RecLayout][] = [...BYS.flatMap((by): [string, RecLayout][] => { const gs = recGroups(g, { by, sort: 'new', hit: all }); return [[`액자 ${by}`, layFrames(g, gs, o)], [`목록 ${by}`, layList(g, gs, o)]]; }), ['이어진 그림', layTree(g, { ...o, hit: all, sort: 'new' })]];
    for (const [v, l] of views) {
      const at = `${v} ${width} ${size} ${seed}`; const cards: Rect[] = [...[...l.boxes.values()].filter((b) => b.pile === undefined), ...l.roughs, ...l.heads];
      cards.forEach((a, i) => { assert.ok(a.x >= 0 && a.x + a.w <= width + 0.5 && a.y >= 0 && a.y + a.h <= l.height + 0.5, `${at} 넘침 ${JSON.stringify(a)} / ${l.height}`); for (const b of cards.slice(i + 1)) assert.ok(!overlap(a, b), `${at} 겹침 ${JSON.stringify([a, b])}`); });
      for (const t of l.trays) assert.ok(t.x >= 0 && t.x + t.w <= width + 0.5, `${at} 받침`);
    }
  }
});
test('보기마다 그림은 한 번씩만 나온다. 포갠 묶음의 것까지 모두 자리가 있다', () => {
  const g = recGraph(families(60, 4), name); const gs = recGroups(g, { by: 'kin', sort: 'new', hit: all }); const o = { width: 1180, size: 158, open: some };
  assert.equal(layFrames(g, gs, o).boxes.size, 60); assert.equal(layTree(g, { ...o, open: all, hit: all, sort: 'new' }).boxes.size, 60); assert.equal(layList(g, gs, { ...o, open: all }).boxes.size, 60);
});

const F = () => recGraph([rec('a', { at: 1, place: '거실' }), rec('b', { parent: 'a', at: 2 }), rec('c', { parent: 'b', at: 3 }), rec('d', { parent: 'a', at: 4, refs: ['r'] }), rec('r', { at: 0, place: '골목' })], name);
const lines = (p: string | null, by: RecBy, open = all) => { const g = F(); return recLines(g, layFrames(g, recGroups(g, { by, sort: 'new', hit: all }), { width: 1180, size: 158, open }), 'frames', by, p); };
const kinds = (p: string | null, by: RecBy) => ({ base: lines(p, by).filter((x) => x.kind === 'base').length, ref: lines(p, by).filter((x) => x.kind === 'ref').length });
test('점선은 고른 그림의 것만, 굵은 선은 이어진 것끼리 모을 때 늘', () => {
  assert.deepEqual(kinds(null, 'kin'), { base: 3, ref: 0 }); assert.deepEqual(kinds('d', 'kin'), { base: 3, ref: 1 }); assert.deepEqual(kinds(null, 'place'), { base: 0, ref: 0 });
  assert.deepEqual(kinds('d', 'place'), { base: 1, ref: 1 }); assert.deepEqual(kinds('b', 'place'), { base: 2, ref: 0 }, '기준에서 온 것과 여기서 나온 것'); assert.deepEqual(kinds('r', 'place'), { base: 0, ref: 1 }, '참고로 쓰인 쪽에서도 보인다');
});
test('포갠 묶음에는 선이 없다', () => { assert.deepEqual(lines('d', 'kin', () => false), []); });
test('바로 옆이면 곧장 잇고, 첫 그림에서 여럿이 나왔으면 왼쪽 길로 내려간다', () => {
  const one = lines(null, 'kin').find((x) => x.from === 'b' && x.to === 'c')!; assert.equal(one.pts.length, 2); assert.equal(one.pts[0][1], one.pts[1][1]);
  const g = F(); const l = layFrames(g, recGroups(g, { by: 'kin', sort: 'new', hit: all }), { width: 1180, size: 158, open: all }); assert.equal(lines(null, 'kin').find((x) => x.to === 'd')!.pts[1][0], l.trays[0].rail);
});
test('같은 러프의 그림들은 러프 카드에서 선이 나온다', () => {
  const g = recGraph([rec('a', { rough: 'R', at: 1 }), rec('b', { rough: 'R', at: 2 }), rec('c', { parent: 'b', at: 3 })], name);
  for (const l of [layFrames(g, recGroups(g, { by: 'kin', sort: 'new', hit: all }), { width: 1180, size: 158, open: all }), layTree(g, { width: 1180, size: 158, open: all, hit: all, sort: 'new' })]) {
    assert.equal(l.roughs.length, 1); const x = recLines(g, l, l.view, 'kin', null); assert.deepEqual(x.map((e) => `${e.from}→${e.to}`).sort(), ['b→c', 'rough:R→a', 'rough:R→b']);
  }
});
test('작은 가족끼리는 그림을 조금 줄여서라도 나란히 선다', () => {
  const fam = (k: string, at: number) => [rec(`${k}1`, { at }), rec(`${k}2`, { parent: `${k}1`, at: at + 1 }), rec(`${k}3`, { parent: `${k}2`, at: at + 2 })]; const g = recGraph([...fam('a', 0), ...fam('b', 10), ...fam('c', 20)], name);
  const l = layFrames(g, recGroups(g, { by: 'kin', sort: 'old', hit: all }), { width: 1180, size: 158, open: all }); assert.equal(l.trays[0].y, l.trays[1].y); assert.ok(l.trays[2].y > l.trays[0].y); assert.ok(l.boxes.get('a1')!.w > 158 * 0.9);
});
test('첫 그림이 줄에 혼자 남지 않는다', () => {
  const g = recGraph(Array.from({ length: 7 }, (_, i) => rec(`n${i}`, { at: i, parent: i ? `n${i - 1}` : undefined })), name); const l = layFrames(g, recGroups(g, { by: 'kin', sort: 'new', hit: all }), { width: 1180, size: 158, open: all }); assert.equal(l.boxes.get('n0')!.y, l.boxes.get('n1')!.y);
});
test('서로 다른 그림에서 나온 굵은 선은 줄 사이에서 포개지지 않는다', () => {
  // 첫 줄의 세 그림이 저마다 다음 줄의 그림으로 이어진다. 한 자리에서 만나면 어느 것이 어디로 가는지 알 수 없다
  const g = recGraph([rec('a', { at: 0 }), rec('b', { parent: 'a', at: 1 }), rec('c', { parent: 'b', at: 2 }), rec('d', { parent: 'c', at: 3 }), rec('e', { parent: 'd', at: 4 }), rec('f', { parent: 'e', at: 5 }), rec('x', { parent: 'f', at: 6 }), rec('y', { parent: 'e', at: 7 }), rec('z', { parent: 'b', at: 8 })], name);
  const l = layFrames(g, recGroups(g, { by: 'kin', sort: 'old', hit: all }), { width: 1180, size: 158, open: all }); const flat = recLines(g, l, 'frames', 'kin', null).filter((x) => ['x', 'y', 'z'].includes(x.to) && x.pts.length > 3).map((x) => x.pts[x.pts.length - 2][1]);
  assert.equal(flat.length, 3); assert.equal(new Set(flat).size, 3, flat.join()); for (const y of flat) assert.ok(y > l.boxes.get('a')!.y + l.boxes.get('a')!.h && y < l.boxes.get('x')!.y);
});
test('이어진 그림: 갈래는 왼쪽에서 오른쪽으로, 장소마다 받침 하나', () => {
  const g = F(); const l = layTree(g, { width: 1180, size: 158, open: all, hit: all, sort: 'new' }); const x = (id: string) => l.boxes.get(id)!; assert.ok(x('a').x < x('b').x && x('b').x < x('c').x); assert.equal(x('a').y, x('b').y); assert.equal(x('b').y, x('c').y); assert.equal(x('d').x, x('b').x, '같은 그림에서 나온 갈래는 나란히 선다'); assert.ok(x('d').y > x('b').y);
  assert.deepEqual(l.heads.map((h) => h.title), ['거실']); assert.equal(l.trays.length, 1);
});
test('목록: 이어진 깊이만큼 들여 쓴다', () => {
  const g = F(); const l = layList(g, recGroups(g, { by: 'kin', sort: 'new', hit: all }), { width: 1180, size: 158, open: all }); assert.deepEqual(['a', 'b', 'c', 'd', 'r'].map((id) => l.boxes.get(id)!.x), [0, 24, 48, 24, 0]);
  assert.deepEqual(['a', 'b', 'c'].map((id) => layList(g, recGroups(g, { by: 'none', sort: 'new', hit: all }), { width: 390, size: 158, open: all }).boxes.get(id)!.x), [0, 0, 0]);
});
test('한 장도 없으면 빈 자리', () => { const g = recGraph([], name); assert.equal(layFrames(g, [], { width: 1180, size: 158, open: all }).height, 0); assert.equal(layTree(g, { width: 1180, size: 158, open: all, hit: all, sort: 'new' }).height, 0); });

test('선의 모서리는 둥글고, 점이 둘이면 곧은 선이다', () => {
  assert.equal(linePath([[0, 0], [10, 0]]), 'M0 0L10 0'); assert.equal(linePath([[0, 0], [20, 0], [20, 20]]), 'M0 0L14 0Q20 0 20 6L20 20'); assert.equal(linePath([[0, 0], [4, 0], [4, 20]]), 'M0 0L2 0Q4 0 4 2L4 20', '짧은 곳에서는 덜 둥글다');
});
test('300장이 0.1초 안에 바뀐다', () => {
  const jobs = families(300, 7); const o = { width: 1180, size: 158, open: all }; let best = Infinity;
  for (let i = 0; i < 5; i++) { const t = performance.now(); const g = recGraph(jobs, name), l = layFrames(g, recGroups(g, { by: 'kin', sort: 'new', hit: all }), o); recLines(g, l, 'frames', 'kin', g.nodes[9].id); best = Math.min(best, performance.now() - t); }
  assert.ok(best < 100, `${best.toFixed(1)}ms`);
  best = Infinity; for (let i = 0; i < 5; i++) { const t = performance.now(); const g = recGraph(jobs, name), l = layTree(g, { ...o, hit: all, sort: 'new' }); recLines(g, l, 'tree', 'kin', g.nodes[9].id); best = Math.min(best, performance.now() - t); } assert.ok(best < 100, `이어진 그림 ${best.toFixed(1)}ms`);
});
