// 시안 — 새 가구를 사무실과 같은 방법으로 그린다: 면마다 색을 정한 상자들을 사무실의 카메라로 옮겨 낮은 그림판에 찍고, 점마다 깊이를 남긴다.
// 상자 하나는 [가로, 높이, 깊이, x, 바닥 y, z, 윗면, 앞면, 옆면, 다른 면, 속]. 앱의 가구를 짓는 법과 차례가 같아 그대로 옮겨 쓸 수 있다.
import { at3 } from './stage.js';
const { min, max, floor, ceil, round, abs } = Math;

export const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
/** 앱의 officeShade 와 같다: 어둡게(k < 0) 또는 밝게. */
export const tone = (hex, k) => '#' + rgb(hex).map((v) => max(0, min(255, round(k < 0 ? v * (1 + k) : v + (255 - v) * k))).toString(16).padStart(2, '0')).join('');
export const blend = (a, b, k) => { const p = rgb(a), q = rgb(b); return '#' + p.map((v, i) => round(v + (q[i] - v) * k).toString(16).padStart(2, '0')).join(''); };

/** 도트 그림을 붙이는 면. at(i, j) 가 색을 돌려준다(왼쪽 위부터, 한 칸에 32점). 색이 없으면 뚫린다. */
export const picture = (w, h, at) => { const list = []; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const c = at(i, j); list.push(c ? rgb(c) : null); } return { w, h, list }; };
/** 글로 찍은 도트를 면으로. 모르는 글자는 바탕색. */
export const drawn = (rows, colors, back) => picture(rows[0].length, rows.length, (i, j) => colors[rows[j][i]] ?? back);

/** 상자를 받아 적는 붓. */
export function pen() {
  const list = [];
  const box = (w, h, d, x, y, z, top, front = typeof top === 'string' ? tone(top, -0.2) : top, side = typeof top === 'string' ? tone(top, -0.32) : front, faces = null, tag = 0) => { list.push([w, h, d, x, y, z, top, front, side, faces, tag]); };
  /** 둥근 것: 겹친 상자 셋으로 모서리를 두 번 깎는다. */
  /** 윗면이 그림이면 상자마다 그 크기로 다시 그린다(가운데가 맞는다). */
  const round3 = (w, h, d, cut, x, y, z, top, front, side, faces, tag) => { for (const [a, b] of [[w, d - cut * 2], [w - cut * 0.9, d - cut * 0.9], [w - cut * 2, d]]) box(a, h, b, x, y, z, typeof top === 'function' ? top(a, b) : top, front, side, faces, tag); };
  return { list, box, round: round3 };
}

/** 상자들을 (X, Z) 에 놓고 찍는다. 돌려주는 것: 그림판 한 조각과 점마다의 깊이(작을수록 앞) · 속의 이름. */
export function stamp(list, X, Z) {
  let u0 = 1e9, v0 = 1e9, u1 = -1e9, v1 = -1e9; const quads = [];
  for (const [w, h, d, x, y, z, top, front, side, faces, tag] of list) {
    const a = X + x - w / 2, b = X + x + w / 2, n = Z + z - d / 2, f = Z + z + d / 2, t = y + h, q = (px, py, pz) => { const p = at3(px, py, pz); u0 = min(u0, p[0]); u1 = max(u1, p[0]); v0 = min(v0, p[1]); v1 = max(v1, p[1]); return p; };
    const A = [q(a, t, n), q(b, t, n), q(b, t, f), q(a, t, f)], B = [q(a, y, n), q(b, y, n), q(b, y, f), q(a, y, f)];
    // 앱의 상자와 같은 면 번호: 0 동 · 1 서 · 2 위 · 3 아래 · 4 앞(남) · 5 뒤(북). 점의 차례는 그림의 왼쪽 위부터 시계 방향.
    const all = [[A[2], A[1], B[1], B[2]], [A[0], A[3], B[3], B[0]], A, [B[3], B[2], B[1], B[0]], [A[3], A[2], B[2], B[3]], [A[1], A[0], B[0], B[1]]];
    const paint = [side, side, top, tone(typeof side === 'string' ? side : '#555555', -0.3), front, side]; if (faces) for (const k of Object.keys(faces)) paint[k] = faces[k];
    all.forEach((corner, i) => quads.push({ corner, paint: typeof paint[i] === 'string' ? rgb(paint[i]) : paint[i], tag }));
  }
  u0 = floor(u0); v0 = floor(v0); const W = ceil(u1) - u0, H = ceil(v1) - v0, depth = new Float32Array(W * H).fill(9), tags = new Uint8Array(W * H), data = new Uint8ClampedArray(W * H * 4);
  for (const { corner, paint, tag } of quads) for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) {
    const p = corner[i], q = corner[j], r = corner[k], area = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); if (abs(area) < 1e-9) continue;
    const S = [0, 1, 1, 0], T = [0, 0, 1, 1], ip = 1 / p[2], iq = 1 / q[2], ir = 1 / r[2];
    for (let y = max(0, floor(min(p[1], q[1], r[1]) - v0)); y < min(H, ceil(max(p[1], q[1], r[1]) - v0)); y++) for (let x = max(0, floor(min(p[0], q[0], r[0]) - u0)); x < min(W, ceil(max(p[0], q[0], r[0]) - u0)); x++) {
      const cx = x + u0 + 0.5, cy = y + v0 + 0.5, l1 = ((cx - p[0]) * (r[1] - p[1]) - (cy - p[1]) * (r[0] - p[0])) / area, l2 = ((q[0] - p[0]) * (cy - p[1]) - (q[1] - p[1]) * (cx - p[0])) / area, l0 = 1 - l1 - l2; if (l0 < -1e-6 || l1 < -1e-6 || l2 < -1e-6) continue;
      const over = l0 * ip + l1 * iq + l2 * ir, w = 1 / over, at = y * W + x; if (w >= depth[at]) continue;
      let c = paint; if (paint.list) { const s = (l0 * S[i] * ip + l1 * S[j] * iq + l2 * S[k] * ir) * w, t = (l0 * T[i] * ip + l1 * T[j] * iq + l2 * T[k] * ir) * w; c = paint.list[min(paint.h - 1, max(0, floor(t * paint.h))) * paint.w + min(paint.w - 1, max(0, floor(s * paint.w)))]; if (!c) continue; }
      depth[at] = w; tags[at] = tag; data.set([c[0], c[1], c[2], 255], at * 4);
    }
  }
  const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').putImageData(new ImageData(data, W, H), 0, 0);
  return { c, u: u0, v: v0, w: W, h: H, depth, tags };
}
