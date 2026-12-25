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
test('벽은 밝아지고 바닥은 어두워져 와도 저마다 맞춘다 (하나로 어림하면 벽에 옅은 얼룩이 남는다)', () => {
  const room = (wall: RGB, floor: RGB, over: Paint | null = null): BaePixels => { const p = flat(800, 450, wall); for (let y = 0; y < 450; y++) for (let x = 0; x < 800; x++) { const c = over?.((x + 0.5) / 800, (y + 0.5) / 450) ?? (y > 225 ? floor : null); if (c) p.data.set([...c, 255], (y * 800 + x) * 4); } return p; };
  const cur = room([241, 238, 221], [209, 155, 89]), marks = [loop(0.5, 0.5, 0.12)];
  assert.ok(maxDiff(mendPicture(cur, room([243, 241, 223], [207, 151, 88]), marks).pic, cur) <= 1);
  // 둘레에 없는 색(새로 온 물건)은 둘레의 고른 값만큼만 옮긴다
  const blue: RGB = [90, 160, 230], r = mendPicture(cur, room([243, 241, 223], [207, 151, 88], (u, v) => (Math.abs(u - 0.5) < 0.04 && Math.abs(v - 0.5) < 0.06 ? blue : null)), marks);
  assert.ok(pixel(r.pic, 0.5, 0.5).every((v, i) => Math.abs(v - blue[i]) <= 2)); assert.ok(pixel(r.pic, 0.5, 0.36).every((v, i) => Math.abs(v - [241, 238, 221][i]) <= 1));
});
test('지킬 자리는 표시가 겹쳐도 그대로', () => {
  const keep = { ...pin(0.5, 0.5, 2), keep: true as const }, r = mendPicture(CUR, scene(800, 450, redBoxAt(0.5, 0.5, 0.3)), [loop(0.5, 0.5, 0.2, 1), keep]);
  const inside = markCells(keep, GRID); for (let y = 0; y < 450; y++) for (let x = 0; x < 800; x++) if (inside[cellOf(x, y, GRID, CUR)]) for (let c = 0, i = (y * 800 + x) * 4; c < 3; c++) if (r.pic.data[i + c] !== CUR.data[i + c]) assert.fail(`지킬 자리가 바뀜 ${x},${y}`);
  assert.deepEqual(r.areas.map((a) => a.n), [1]); assert.ok(isRed(pixel(r.pic, 0.5, 0.38)));
});
test('표시보다 큰 물건은 끝까지 따라간다 (반만 바뀐 소파가 되지 않게)', () => {
  for (const mark of [pin(0.5, 0.5), loop(0.5, 0.5, 0.08)]) for (const side of [0.2, 0.6]) {
    const r = mendPicture(CUR, scene(800, 450, redBoxAt(0.5, 0.5, side)), [mark]), e = side / 2 - 0.006;
    for (const [u, v] of [[-e, -e], [e, e], [-e, e], [e, -e], [0, e]]) assert.ok(isRed(pixel(r.pic, 0.5 + u, 0.5 + v)), `${mark.kind} ${side} 네모의 ${u},${v}`);
    assert.equal(touchedOutside(CUR, r), 0); assert.equal(r.areas[0].cells[cellOf(20, 20, GRID, CUR)], 0);
  }
});
/** 네모 자리만 색을 더하거나(add) 칠한(c) 그림 */
const over = (p: BaePixels, x0: number, y0: number, x1: number, y1: number, to: { c?: RGB; add?: number }): BaePixels => { const data = p.data.slice(); for (let y = Math.round(y0 * p.h); y < y1 * p.h; y++) for (let x = Math.round(x0 * p.w); x < x1 * p.w; x++) for (let c = 0, i = (y * p.w + x) * 4; c < 3; c++) data[i + c] = to.c ? to.c[c] : data[i + c] + to.add!; return { ...p, data }; };
test('흰 벽 앞의 흰 화분처럼 옅게만 달라 보이는 곳도 물건의 끝까지 따라간다', () => {
  const wall = flat(800, 450, [240, 242, 234]), leaf: RGB = [70, 140, 60], pot: RGB = [228, 224, 218];
  const cur = over(over(wall, 0.45, 0.3, 0.52, 0.45, { c: leaf }), 0.46, 0.45, 0.51, 0.62, { c: pot }), next = over(over(wall, 0.4, 0.15, 0.57, 0.45, { c: leaf }), 0.42, 0.45, 0.55, 0.8, { c: pot });
  const r = mendPicture(cur, next, [{ ...pin(0.48, 0.38), say: '더 크게' }]); for (const [u, v] of [[0.425, 0.79], [0.545, 0.79], [0.48, 0.79], [0.41, 0.16]]) assert.deepEqual(pixel(r.pic, u, v), pixel(next, u, v), `화분의 ${u},${v}`);
  assert.equal(touchedOutside(cur, r), 0); assert.deepEqual(pixel(r.pic, 0.2, 0.5), [240, 242, 234]);
});
test('벽 색을 조금만 바꿔 달라고 하면 벽의 끝까지 바뀌고, 벽이 아닌 곳은 그대로', () => {
  const room = over(CUR, 0.1, 0.1, 0.7, 0.7, { c: [200, 190, 170] }), next = over(room, 0.1, 0.1, 0.7, 0.7, { add: 14 }), r = mendPicture(room, next, [{ ...pin(0.4, 0.4), say: '벽을 조금 밝게' }]);
  for (const [u, v] of [[0.4, 0.4], [0.12, 0.13], [0.68, 0.68], [0.12, 0.68]]) assert.ok(Math.abs(pixel(r.pic, u, v)[0] - 214) <= 1, `벽의 ${u},${v}: ${pixel(r.pic, u, v)}`);
  assert.deepEqual(pixel(r.pic, 0.85, 0.85), pixel(room, 0.85, 0.85)); assert.equal(touchedOutside(room, r), 0);
});
test('방 전체가 옅게 달라져 왔어도 물건 하나를 고치면 그 물건 둘레까지만', () => {
  const next = over(NEXT_RED, 0, 0, 0.7, 1, { add: -13 }), r = mendPicture(CUR, next, [pin(0.5, 0.5)]);
  assert.ok(pixel(r.pic, 0.5, 0.5)[0] > 200); for (const [u, v] of [[0.1, 0.5], [0.3, 0.2], [0.35, 0.9]]) assert.deepEqual(pixel(r.pic, u, v), pixel(CUR, u, v), `${u},${v}`); assert.equal(touchedOutside(CUR, r), 0);
});
test('번호 둘레는 그대로이고 물건의 가장자리만 바뀌었으면 가장 가까운 것을 따라간다', () => {
  const big: Paint = redBoxAt(0.5, 0.5, 0.44), less: Paint = redBoxAt(0.5, 0.5, 0.36), cur = scene(800, 450, big), next = scene(800, 450, less), r = mendPicture(cur, next, [{ ...pin(0.5, 0.5), say: '조금 작게' }]);
  for (const [u, v] of [[0.3, 0.5], [0.7, 0.5], [0.5, 0.3], [0.5, 0.7]]) assert.deepEqual(pixel(r.pic, u, v), pixel(next, u, v), `가장자리 ${u},${v}`);
  assert.ok(isRed(pixel(r.pic, 0.5, 0.5)));
});
test('옮겨 달라고 했으면 옮겨 간 자리도 함께, 아니면 표시와 떨어진 변화는 넣지 않는다', () => {
  const cur = scene(800, 450, redBoxAt(0.75, 0.5, 0.1)), next = scene(800, 450, redBoxAt(0.25, 0.5, 0.1));
  const move = mendPicture(cur, next, [{ ...pin(0.75, 0.5), say: '왼쪽으로 옮겨 줘' }]); assert.ok(isRed(pixel(move.pic, 0.25, 0.5))); assert.ok(!isRed(pixel(move.pic, 0.75, 0.5))); assert.equal(touchedOutside(cur, move), 0);
  const gone = mendPicture(cur, next, [{ ...pin(0.75, 0.5), say: '지워 줘' }]); assert.deepEqual(pixel(gone.pic, 0.25, 0.5), pixel(cur, 0.25, 0.5)); assert.ok(!isRed(pixel(gone.pic, 0.75, 0.5)));
});
const boxAt = (x: number, y: number, side: number, c: RGB): Paint => (u, v) => (Math.abs(u - x) < side / 2 && Math.abs(v - y) < side / 2 ? c : null);
const all = (...list: Paint[]): Paint => (u, v) => list.reduce<RGB | null>((c, f) => f(u, v) ?? c, null);
/** 모델이 부탁하지 않았는데 바꿔 온 곳 */
const stray = boxAt(0.62, 0.5, 0.06, [30, 220, 60]), kept = (r: ReturnType<typeof mendPicture>, cur: BaePixels, u = 0.62, v = 0.5) => assert.deepEqual(pixel(r.pic, u, v), pixel(cur, u, v), `부탁하지 않은 ${u},${v}`);
test('한 물건에 번호를 둘 찍거나 동그라미 안에 번호를 찍어도, 떨어진 다른 변화는 넣지 않는다', () => {
  const next = scene(800, 450, all(redBoxAt(0.35, 0.5, 0.16), stray));
  for (const marks of [[pin(0.33, 0.5, 1), pin(0.38, 0.5, 2)], [loop(0.35, 0.5, 0.1, 1), pin(0.35, 0.5, 2)]]) { const r = mendPicture(CUR, next, marks); assert.ok(isRed(pixel(r.pic, 0.35, 0.5))); kept(r, CUR); assert.equal(r.apart, false); }
});
test('표시한 것은 그대로이고 곁의 다른 것이 바뀌어 왔으면, 떨어진 곳이 바뀌었다고 알린다', () => {
  const r = mendPicture(CUR, scene(800, 450, stray), [pin(0.45, 0.5)]); assert.deepEqual(pixel(r.pic, 0.62, 0.5), [30, 220, 60]); assert.equal(r.apart, true);
  const ring = mendPicture(scene(800, 450, redBoxAt(0.5, 0.5, 0.44)), scene(800, 450, redBoxAt(0.5, 0.5, 0.36)), [pin(0.5, 0.5)]); assert.equal(ring.apart, false);   // 표시를 둘러싼 것은 표시한 물건의 가장자리다
});
test('옮겨 달라고 하면 옮겨 간 자리 하나만 데려온다: 모델이 함께 바꿔 온 다른 것은 넣지 않는다', () => {
  const box = (x: number, dim = 0): Paint => all(boxAt(x, 0.5, 0.1, [230 - dim, 30, 30]), boxAt(x, 0.5, 0.04, [240 - dim, 220 - dim, 60]));
  const cur = scene(800, 450, box(0.85)); for (const dim of [0, 34]) {   // 옮겨 간 자리가 조금 어두워도 같은 물건이다
    const r = mendPicture(cur, scene(800, 450, all(box(0.2, dim), stray)), [{ ...pin(0.85, 0.5), say: '왼쪽으로 옮겨 줘' }]);
    assert.ok(pixel(r.pic, 0.17, 0.5)[0] > 180 && pixel(r.pic, 0.17, 0.5)[1] < 70); assert.ok(!isRed(pixel(r.pic, 0.82, 0.5))); kept(r, cur); assert.equal(r.apart, true); assert.equal(touchedOutside(cur, r), 0);
  }
});
test('방향을 말했을 뿐이면 그 자리만 고친다', () => {
  const next = scene(800, 450, all(redBoxAt(0.85, 0.5, 0.1), stray));
  for (const say of ['창문 위로 커튼을 달아 줘', '커튼을 아래로 길게 늘려 줘', '이동식 옷걸이로 바꿔 줘']) { const r = mendPicture(CUR, next, [{ ...pin(0.85, 0.5), say }]); assert.ok(isRed(pixel(r.pic, 0.85, 0.5)), say); kept(r, CUR); assert.equal(r.apart, false); }
});
test('잔변화가 수백 곳이어도 옮기는 말에 느려지지 않는다', () => {
  const dots: Paint = (u, v) => { const x = (u * 25) % 1 - 0.5, y = (v * 14) % 1 - 0.5; return x * x + y * y < 0.03 ? [90, 60, 50] : null; };
  const t = performance.now(); mendPicture(CUR, scene(800, 450, all(dots, redBoxAt(0.85, 0.5, 0.1))), [{ ...pin(0.85, 0.5), say: '옆으로 옮겨 줘' }]); const ms = performance.now() - t; assert.ok(ms < 2000, `${ms}ms`);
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
