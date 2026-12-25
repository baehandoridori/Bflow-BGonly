/** BAE경 표시한 곳만 끼우기 (설계 7.2): 표시 밖은 바이트까지 그대로, 표시한 자리에는 새 그림. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { MEND, areaLine, changedOnly, changedShare, diffCells, findFit, markCells, mendGrid, mendPicture, type BaePixels, type MendGrid } from '../src/shared/bae/edit/mend.ts';
import type { BaeEditMark } from '../src/shared/bae/edit/marks.ts';

type RGB = [number, number, number];
type Paint = (u: number, v: number) => RGB | null;

/** 크고 작은 네모가 흩어진 그림. 자리는 0~1 이라 크기가 달라도 같은 그림이다. */
const RECTS = (() => { let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; return Array.from({ length: 60 }, () => { const w = 0.03 + r() * 0.12, h = 0.03 + r() * 0.16; return { x: r() * (1 - w), y: r() * (1 - h), w, h, c: [60 + r() * 160, 60 + r() * 160, 60 + r() * 160] as RGB }; }); })();
function scene(w: number, h: number, paint: Paint | null = null): BaePixels {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / w, v = (y + 0.5) / h; let c: RGB = [150 + 60 * v, 190 + 20 * v, 230 - 40 * v];
    for (const q of RECTS) if (u >= q.x && u < q.x + q.w && v >= q.y && v < q.y + q.h) c = q.c;
    const over = paint?.(u, v); if (over) c = over;
    data.set([c[0], c[1], c[2], 255], (y * w + x) * 4);
  }
  return { w, h, data };
}
const flat = (w: number, h: number, c: RGB): BaePixels => { const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) data.set([...c, 255], i * 4); return { w, h, data }; };
/** 네모의 한 변은 그림의 몫 (0.2 면 넓이 4%) */
const redBoxAt = (x: number, y: number, side = 0.08): Paint => (u, v) => (Math.abs(u - x) < side / 2 && Math.abs(v - y) < side / 2 ? [230, 30, 30] : null);
const brighter = (p: BaePixels, by: number): BaePixels => ({ ...p, data: p.data.map((v, i) => (i % 4 === 3 ? v : v + by)) });
const sample = (p: BaePixels, x: number, y: number, c: number) => {
  const cx = Math.min(p.w - 1, Math.max(0, x)), cy = Math.min(p.h - 1, Math.max(0, y)), x0 = Math.floor(cx), y0 = Math.floor(cy), x1 = Math.min(p.w - 1, x0 + 1), y1 = Math.min(p.h - 1, y0 + 1), a = cx - x0, b = cy - y0;
  const at = (i: number, k: number) => p.data[(k * p.w + i) * 4 + c]; return (at(x0, y0) * (1 - a) + at(x1, y0) * a) * (1 - b) + (at(x0, y1) * (1 - a) + at(x1, y1) * a) * b;
};
const warp = (p: BaePixels, from: (x: number, y: number) => [number, number]): BaePixels => { const data = new Uint8ClampedArray(p.data.length); for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const [sx, sy] = from(x, y); for (let c = 0; c < 4; c++) data[(y * p.w + x) * 4 + c] = Math.round(sample(p, sx, sy, c)); } return { ...p, data }; };
const moved = (p: BaePixels, dx: number, dy: number) => warp(p, (x, y) => [x - dx, y - dy]);
const scaled = (p: BaePixels, k: number) => { const cx = (p.w - 1) / 2, cy = (p.h - 1) / 2; return warp(p, (x, y) => [cx + (x - cx) / k, cy + (y - cy) / k]); };

const pin = (x: number, y: number, n = 1): BaeEditMark => ({ n, kind: 'pin', x, y, say: '' });
const unit = (v: number) => Math.min(1, Math.max(0, v));
/** 반지름은 그림 너비의 몫. 화면에서처럼 그림 밖으로 나간 점은 가장자리에 붙는다. */
const loop = (cx: number, cy: number, r: number, n = 2, aspect = 16 / 9): BaeEditMark => ({ n, kind: 'loop', x: cx, y: unit(cy - r * aspect), say: '', pts: Array.from({ length: 24 }, (_, i) => { const t = (i / 24) * Math.PI * 2; return [unit(cx + r * Math.cos(t)), unit(cy + r * aspect * Math.sin(t))] as [number, number]; }) });

const cellOf = (x: number, y: number, g: MendGrid, p: BaePixels) => Math.min(g.h - 1, Math.floor(((y + 0.5) * g.h) / p.h)) * g.w + Math.min(g.w - 1, Math.floor(((x + 0.5) * g.w) / p.w));
const pixel = (p: BaePixels, u: number, v: number) => { const i = (Math.floor(v * p.h) * p.w + Math.floor(u * p.w)) * 4; return [...p.data.slice(i, i + 3)]; };
const isRed = ([r, g, b]: number[]) => r > 200 && g < 70 && b < 70;
const share = (cells: Uint8Array) => cells.reduce((s, v) => s + v, 0) / cells.length;
const same = (a: ArrayLike<number>, b: ArrayLike<number>) => a.length === b.length && Array.prototype.every.call(a, (v: number, i: number) => v === b[i]);
const maxDiff = (a: BaePixels, b: BaePixels) => a.data.reduce((m, v, i) => Math.max(m, Math.abs(v - b.data[i])), 0);
/** 표시(와 넓힌 자리) 밖에서 바이트가 달라진 점의 수 */
function touchedOutside(cur: BaePixels, r: ReturnType<typeof mendPicture>): number {
  const g = mendGrid(cur.w, cur.h), inside = new Uint8Array(g.w * g.h); let n = 0;
  for (const a of r.areas) a.cells.forEach((v, i) => { inside[i] |= v; });
  for (let y = 0; y < cur.h; y++) for (let x = 0; x < cur.w; x++) if (!inside[cellOf(x, y, g, cur)]) for (let c = 0, i = (y * cur.w + x) * 4; c < 4; c++) if (r.pic.data[i + c] !== cur.data[i + c]) { n++; break; }
  return n;
}

const CUR = scene(800, 450), NEXT_RED = scene(800, 450, redBoxAt(0.5, 0.5)), GRID = mendGrid(800, 450);

for (const [name, marks] of [['가운데 번호', [pin(0.5, 0.5)]], ['모서리에 걸친 동그라미', [loop(0.02, 0.03, 0.09)]], ['겹친 둘', [pin(0.5, 0.5), loop(0.53, 0.5, 0.08)]]] as [string, BaeEditMark[]][]) for (const [w, h] of [[800, 450], [450, 800], [640, 640]])
  test(`${name} ${w}×${h}: 표시 밖은 바이트까지 그대로`, () => {
    const cur = scene(w, h), next = brighter(scene(w, h, redBoxAt(0.5, 0.5)), 6), r = mendPicture(cur, next, marks);
    assert.equal(touchedOutside(cur, r), 0); assert.equal(r.outside, 0); assert.deepEqual([r.pic.w, r.pic.h], [w, h]);
    assert.deepEqual(r.areas.map((a) => a.n), marks.map((m) => m.n));
  });

test('표시한 자리에는 새 그림이 오고, 받은 두 그림은 건드리지 않는다', () => {
  const before = CUR.data.slice(), r = mendPicture(CUR, NEXT_RED, [pin(0.5, 0.5)]);
  assert.ok(isRed(pixel(r.pic, 0.5, 0.5))); assert.ok(r.inside > 0); assert.ok(same(CUR.data, before)); assert.notEqual(r.pic.data, CUR.data);
});

test('밀려 온 그림을 맞춘다', () => {
  const f = findFit(CUR, moved(CUR, 5, -3), [pin(0.5, 0.5)]); assert.ok(Math.abs(f.dx + 5) <= 0.5 && Math.abs(f.dy - 3) <= 0.5, JSON.stringify(f)); assert.equal(f.scale, 1);
  const z = findFit(CUR, scaled(CUR, 1.01), [pin(0.5, 0.5)]); assert.ok(Math.abs(z.scale - 1 / 1.01) < 0.002, JSON.stringify(z));
  assert.deepEqual(findFit(CUR, CUR, []), { dx: 0, dy: 0, scale: 1 }); const f0 = flat(800, 450, [120, 130, 140]); assert.deepEqual(findFit(f0, brighter(f0, 9), []), { dx: 0, dy: 0, scale: 1 });
});
test('표시 안이 통째로 달라져도 맞추는 데는 표시 밖만 본다', () => {
  const next = moved(scene(800, 450, redBoxAt(0.4, 0.5, 0.45)), 4, 2), f = findFit(CUR, next, [loop(0.4, 0.5, 0.26)]);
  assert.ok(Math.abs(f.dx + 4) <= 0.5 && Math.abs(f.dy + 2) <= 0.5, JSON.stringify(f));
});
test('밀려 온 그림도 제자리에 끼운다: 새 네모의 가장자리가 밀린 만큼 어긋나지 않는다', () => {
  const r = mendPicture(CUR, moved(NEXT_RED, 5, -3), [pin(0.5, 0.5)]), want = mendPicture(CUR, NEXT_RED, [pin(0.5, 0.5)]);
  assert.equal(touchedOutside(CUR, r), 0); let off = 0; for (let i = 0; i < CUR.data.length; i += 4) if (Math.abs(r.pic.data[i] - want.pic.data[i]) > 60) off++; assert.ok(off < 40, `어긋난 점 ${off}`);
});
test('크기가 다른 그림이 와도 결과는 지금 그림의 크기이고 표시 밖은 그대로', () => {
  const r = mendPicture(CUR, scene(1024, 576, redBoxAt(0.5, 0.5)), [pin(0.5, 0.5)]);
  assert.deepEqual([r.pic.w, r.pic.h, r.outside, touchedOutside(CUR, r)], [800, 450, 0, 0]); assert.ok(isRed(pixel(r.pic, 0.5, 0.5)));
});
test('색이 옮겨 온 그림은 둘레의 색으로 맞춘다', () => {
  const f = flat(800, 450, [120, 130, 140]); assert.ok(maxDiff(mendPicture(f, brighter(f, 9), [pin(0.5, 0.5)]).pic, f) <= 1);
  assert.ok(maxDiff(mendPicture(CUR, brighter(CUR, 8), [loop(0.5, 0.5, 0.12)]).pic, CUR) <= 2);
});
test('지킬 자리는 표시가 겹쳐도 그대로', () => {
  const keep = { ...pin(0.5, 0.5, 2), keep: true as const }, r = mendPicture(CUR, scene(800, 450, redBoxAt(0.5, 0.5, 0.3)), [loop(0.5, 0.5, 0.2, 1), keep]);
  const inside = markCells(keep, GRID); for (let y = 0; y < 450; y++) for (let x = 0; x < 800; x++) if (inside[cellOf(x, y, GRID, CUR)]) for (let c = 0, i = (y * 800 + x) * 4; c < 3; c++) if (r.pic.data[i + c] !== CUR.data[i + c]) assert.fail(`지킬 자리가 바뀜 ${x},${y}`);
  assert.deepEqual(r.areas.map((a) => a.n), [1]); assert.ok(isRed(pixel(r.pic, 0.5, 0.38)));
});
test('번호보다 큰 물건은 끝까지, 다만 그림의 12% 까지', () => {
  const box = mendPicture(CUR, scene(800, 450, redBoxAt(0.5, 0.5, 0.2)), [pin(0.5, 0.5)]), small = share(box.areas[0].cells); assert.ok(small >= 0.04 && small <= MEND.PIN_MAX, String(small));
  for (const [u, v] of [[0.405, 0.41], [0.595, 0.59], [0.41, 0.59]]) assert.ok(isRed(pixel(box.pic, u, v)), `네모의 귀퉁이 ${u},${v}`);
  assert.ok(share(mendPicture(CUR, brighter(CUR, 60), [pin(0.5, 0.5)]).areas[0].cells) <= 0.121);
  // 동그라미는 넓히지 않는다: 그린 만큼이 말한 자리다
  assert.ok(same(mendPicture(CUR, scene(800, 450, redBoxAt(0.5, 0.5, 0.5)), [loop(0.5, 0.5, 0.08)]).areas[0].cells, markCells(loop(0.5, 0.5, 0.08), GRID, MEND.REACH)));
});
test('표시를 칸으로: 넓히고 좁히기, 스스로 겹친 동그라미의 안쪽도 안이다', () => {
  const p = pin(0.5, 0.5), n = (grow?: number) => markCells(p, GRID, grow).reduce((s, v) => s + v, 0), r = 0.055 * 400; assert.ok(Math.abs(n() - Math.PI * r * r) < 30); assert.ok(n(6) > n() && n() > n(-6)); assert.equal(n(-40), 0);
  const twice: BaeEditMark = { ...loop(0.5, 0.5, 0.1), pts: [...loop(0.5, 0.5, 0.1).pts!, ...loop(0.5, 0.5, 0.1).pts!.slice(0, 10)] }; assert.equal(markCells(twice, GRID)[112 * 400 + 200], 1);
  assert.deepEqual(mendGrid(2048, 1152), { w: 400, h: 225 }); assert.deepEqual(mendGrid(1152, 2048), { w: 225, h: 400 });
});
test('얼마나 달라졌나: 표시 안과 밖을 따로', () => {
  const cells = markCells(pin(0.5, 0.5), GRID, MEND.REACH), s = changedShare(CUR, NEXT_RED, cells); assert.ok(s.inside > 5); assert.equal(s.outside, 0);
  assert.ok(changedShare(CUR, scene(800, 450, redBoxAt(0.1, 0.1)), cells).outside > 0.3); assert.equal(Math.max(...diffCells(CUR, CUR, GRID)), 0);
});
test('달라진 곳 보기: 바뀐 자리에만 색이 남는다 (크기가 달라도)', () => {
  for (const before of [CUR, scene(1600, 900)]) {
    const p = changedOnly(before, NEXT_RED), calm = pixel(p, 0.08, 0.92); assert.deepEqual([p.w, p.h], [800, 450]); assert.ok(isRed(pixel(p, 0.5, 0.5))); assert.deepEqual([calm[1], calm[2]], [calm[0], calm[0]]);
  }
});
test('넓힌 자리의 테두리는 가는 줄 하나다', () => {
  const cells = markCells(pin(0.5, 0.5), GRID, MEND.REACH), p = areaLine(cells, GRID); assert.deepEqual([p.w, p.h], [800, 450]);
  const seen = (u: number, v: number) => p.data[(Math.floor(v * p.h) * p.w + Math.floor(u * p.w)) * 4 + 3]; assert.equal(seen(0.5, 0.5), 0); assert.equal(seen(0.1, 0.1), 0); const on = share(cells); let n = 0; for (let i = 3; i < p.data.length; i += 4) if (p.data[i] > 200) n++; assert.ok(n > 400 && n / (p.w * p.h) < on / 2);
});
test('2048×1152 에 2초 안쪽', () => {
  const a = scene(2048, 1152), b = moved(scene(2048, 1152, redBoxAt(0.5, 0.5, 0.15)), 6, 4); const t = performance.now(), r = mendPicture(a, b, [pin(0.5, 0.5), loop(0.3, 0.4, 0.1)]), ms = performance.now() - t;
  assert.ok(ms < 2000, `${ms}ms`); assert.equal(r.outside, 0); assert.ok(isRed(pixel(r.pic, 0.5, 0.5)));
});
