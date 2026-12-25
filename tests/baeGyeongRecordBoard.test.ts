/** 기록 판의 셈 (설계 5.7): 읽는 차례 · 화살표 · 포개기 · 움직일 그림. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { recGraph, recGroups, type RecBy } from '../src/features/bae-gyeong/records/model.ts';
import { layFrames, layList, layTree, type RecLayout } from '../src/features/bae-gyeong/records/layout.ts';
import { foldAny, foldFlip, foldOpen, itemKey, recCols, recFlights, recOnTray, recReveal, recRole, recStep, recStop, type RecFold } from '../src/features/bae-gyeong/records/boardMath.ts';

const rec = (id: string, o: { parent?: string; at?: number; refs?: string[]; rough?: string; place?: string } = {}): any => ({
  id, kind: 'new', status: 'done', parentJobId: o.parent ?? null, name: null, createdAt: new Date(+new Date(2026, 10, 5, 9) + (o.at ?? 0) * 60e3).toISOString(), userName: '', images: {}, result: { w: 16, h: 9 },
  summary: { from: { bases: [], refs: o.refs ?? [], ...(o.rough ? { rough: o.rough } : {}) }, ...(o.place ? { placeName: o.place } : {}) },
});
const all = () => true; const name = (j: any) => j.id;
/** 가족 하나(a → b → c, a → d) · 참고 r · 외톨이 셋 */
const G = () => recGraph([rec('a', { at: 0 }), rec('b', { parent: 'a', at: 1 }), rec('c', { parent: 'b', at: 2 }), rec('d', { parent: 'a', at: 3, refs: ['r'] }), rec('r', { at: 4 }), rec('x', { at: 5 }), rec('y', { at: 6 }), rec('z', { at: 7 })], name);
const frames = (g = G(), o: { by?: RecBy; width?: number; open?: (id: string) => boolean } = {}) => layFrames(g, recGroups(g, { by: o.by ?? 'kin', sort: 'old', hit: all }), { width: o.width ?? 620, size: 180, open: o.open ?? all });
const keys = (l: RecLayout) => l.items.map(itemKey);

test('읽는 차례: 제목 다음에 그 묶음의 그림', () => {
  assert.deepEqual(keys(frames()), ['head:a', 'card:a', 'card:b', 'card:c', 'card:d', 'card:r', 'head:lone', 'card:x', 'card:y', 'card:z']);
  const g = recGraph([rec('a', { rough: 'R' }), rec('b', { rough: 'R', at: 1 })], name); assert.deepEqual(keys(frames(g)), ['head:a', 'rough:a', 'card:a', 'card:b']);
  assert.deepEqual(keys(layTree(G(), { width: 900, size: 158, open: all, hit: all, sort: 'old' })).sort(), keys(frames()).sort()); assert.equal(keys(layTree(G(), { width: 900, size: 158, open: all, hit: all, sort: 'old' }))[0], 'head:a');
  const l = layList(G(), recGroups(G(), { by: 'none', sort: 'old', hit: all }), { width: 900, size: 158, open: all }); assert.deepEqual(keys(l), ['a', 'b', 'c', 'd', 'r', 'x', 'y', 'z'].map((x) => `card:${x}`));
});

test('받침 위에 놓인 것을 안다: 제목과 이름 단추가 바닥색으로 뒤의 선을 가린다', () => {
  const l = frames(); const head = (id: string) => l.heads.find((h) => h.id === id)!;
  assert.ok(recOnTray(l, head('a')) && recOnTray(l, l.boxes.get('d')!)); assert.ok(!recOnTray(l, head('lone')) && !recOnTray(l, l.boxes.get('x')!)); assert.ok(!recOnTray(frames(G(), { by: 'none' }), l.boxes.get('a')!), '받침이 없는 모으기');
});

test('화살표: 옆 그림, 줄 끝에서는 다음 그림, 위아래는 가장 가까운 그림, 제목에도 선다', () => {
  const l = frames(); const y = (id: string) => l.boxes.get(id)!.y; assert.ok(y('a') === y('c') && y('d') > y('a'), '한 줄에 셋');
  assert.equal(recStep(l, 'card:a', 'ArrowRight'), 'card:b'); assert.equal(recStep(l, 'card:c', 'ArrowRight'), 'card:d'); assert.equal(recStep(l, 'card:d', 'ArrowLeft'), 'card:c'); assert.equal(recStep(l, 'card:b', 'ArrowDown'), 'card:r'); assert.equal(recStep(l, 'card:r', 'ArrowUp'), 'card:b');
  assert.equal(recStep(l, 'card:a', 'ArrowUp'), 'head:a'); assert.equal(recStep(l, 'head:a', 'ArrowDown'), 'card:a'); assert.equal(recStep(l, 'head:a', 'ArrowRight'), 'card:a'); assert.equal(recStep(l, 'card:d', 'ArrowDown'), 'head:lone');
  assert.equal(recStep(l, 'head:a', 'ArrowUp'), null); assert.equal(recStep(l, 'card:z', 'ArrowRight'), null);
});
test('화살표는 포갠 묶음의 그림에는 서지 않고 묶음에 선다', () => {
  const l = frames(G(), { open: (id) => id !== 'a' }); assert.ok(l.boxes.get('b')!.pile !== undefined); assert.equal(recStep(l, 'head:a', 'ArrowRight'), 'head:lone'); assert.equal(recStep(l, 'card:x', 'ArrowLeft'), 'head:lone');
});

test('포개기: 하나씩, 모두, 모두 펼치기', () => {
  let f: RecFold | undefined; assert.ok(foldOpen(f, 'a')); assert.ok(!foldAny(f)); f = foldFlip(f, 'a'); assert.ok(!foldOpen(f, 'a') && foldOpen(f, 'b') && foldAny(f)); f = foldFlip(f, 'a'); assert.ok(foldOpen(f, 'a') && !foldAny(f));
  f = { all: true, but: [] }; assert.ok(!foldOpen(f, 'a') && foldAny(f)); f = foldFlip(f, 'a'); assert.ok(foldOpen(f, 'a') && !foldOpen(f, 'b'));
});

test('자리가 바뀐 그림만, 보이는 둘레의 것만 움직인다', () => {
  const g = G(); const was = frames(g), now = frames(g, { by: 'none' }); const all0 = recFlights(was, now, -1e9, 1e9); const moved = [...now.boxes.values()].filter((b) => { const a = was.boxes.get(b.id)!; return a.x !== b.x || a.y !== b.y; }).map((b) => b.id);
  assert.deepEqual(all0.map((f) => f.id), moved); for (const f of all0) { const a = was.boxes.get(f.id)!, b = now.boxes.get(f.id)!; assert.deepEqual([f.dx, f.dy, f.fade], [a.x - b.x, a.y - b.y, null]); }
  const low = now.boxes.get('z')!; assert.ok(!recFlights(was, now, 0, 60).some((f) => f.id === 'z'), `${low.y}`);
  const some = layFrames(g, recGroups(g, { by: 'none', sort: 'old', hit: (id) => id !== 'x' }), { width: 620, size: 180, open: all }); assert.deepEqual(recFlights(some, now, -1e9, 1e9).find((f) => f.id === 'x'), { id: 'x', dx: 0, dy: 0, fade: 'in' });
});
test('포개지며 뒤로 사라지는 그림은 옅어지고, 펼치면 다시 나온다', () => {
  const g = G(); const open = frames(g), shut = frames(g, { open: (id) => id !== 'a' }); assert.equal(recFlights(open, shut, -1e9, 1e9).find((f) => f.id === 'd')!.fade, 'out'); assert.equal(recFlights(shut, open, -1e9, 1e9).find((f) => f.id === 'd')!.fade, 'in'); assert.equal(recFlights(open, shut, -1e9, 1e9).find((f) => f.id === 'b')!.fade, null);
});

test('찾아간 그림은 아래에 붙은 칸을 뺀 자리의 가운데로 온다. 이미 다 보이면 그대로', () => {
  assert.equal(recReveal(300, 150, { top: 0, height: 840, cover: 0 }), null); assert.equal(recReveal(1000, 150, { top: 0, height: 840, cover: 0 }), 655); assert.equal(recReveal(100, 150, { top: 400, height: 840, cover: 0 }), -245);
  assert.equal(recReveal(600, 150, { top: 0, height: 840, cover: 240 }), 375, '창 안이라도 아래에 붙은 칸에 가렸으면 옮긴다');
});
test('고른 그림에서 본 자리: 기준 · 참고 · 처음', () => {
  const g = G(); assert.equal(recRole(g, 'c', 'b'), 'base'); assert.equal(recRole(g, 'c', 'a'), 'first'); assert.equal(recRole(g, 'b', 'a'), 'base'); assert.equal(recRole(g, 'd', 'r'), 'ref'); assert.equal(recRole(g, 'b', 'c'), 'near'); assert.equal(recRole(g, 'r', 'd'), 'near'); assert.equal(recRole(g, 'b', 'd'), null); assert.equal(recRole(g, 'b', 'b'), null); assert.equal(recRole(g, null, 'b'), null);
});
test('Tab 이 서는 한 곳: 마지막에 있던 곳, 고른 그림, 맨 처음. 포갠 묶음 안의 그림이면 그 묶음에 선다', () => {
  const l = frames(); assert.equal(recStop(l, null, null), 'head:a'); assert.equal(recStop(l, null, 'x'), 'card:x'); assert.equal(recStop(l, 'card:d', 'x'), 'card:d'); assert.equal(recStop(l, 'card:지운 그림', null), 'head:a');
  const shut = frames(G(), { open: () => false }); assert.equal(recStop(shut, null, 'x'), 'head:lone', '모두 포개도 Tab 으로 들어갈 수 있다'); assert.equal(recStop(shut, 'card:d', null), 'head:a'); assert.equal(recStop(shut, 'card:a', 'x'), 'head:a', '맨 위에 보이는 그림도 묶음이다'); assert.equal(recStop(null, null, null), null);
});
test('목록의 칸은 판의 너비에서 한 번 정한다: 좁으면 참고 · 만든 때 · 만든 사람 · 도장 · 기준의 차례로 빠지고, 이름은 늘 읽힌다', () => {
  const at = (w: number, maker = false, indent = 0) => recCols(w, 98, indent, maker); assert.deepEqual(at(1100), ['base', 'refs', 'when', 'stamp']); assert.deepEqual(at(1100, true), ['base', 'refs', 'maker', 'when', 'stamp']); assert.deepEqual(at(390), []);
  const seen = new Set<string>(); for (let w = 1300; w >= 300; w--) seen.add(at(w, true).join(' ')); assert.deepEqual([...seen], ['base refs maker when stamp', 'base maker when stamp', 'base maker stamp', 'base stamp', 'base', '']);
  const W = { base: 180, refs: 150, maker: 84, when: 116, stamp: 92 }; for (let w = 480; w <= 1300; w += 7) for (const deep of [0, 72]) { const c = at(w, true, deep); const name = w - 44 - deep - 98 - 14 * (c.length + 1) - c.reduce((n, k) => n + W[k], 0); assert.ok(name >= 170 || !c.length, `${w} ${c}`); }
});
