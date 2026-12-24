// 시안 — 밧줄 기둥과 도넛 방석. 상자로만 지어 앱의 가구 코드로 그대로 옮길 수 있다.
import { pen, picture, drawn, tone, blend } from './solid.js';
const { floor, abs, min, max, hypot, round } = Math;
/** 늘 같은 값이 나오는 얼룩(난수가 아니다). */
const speck = (i, j, n = 7) => { const h = ((i * 374761393 + j * 668265263 + n * 1274126177) >>> 0) ^ ((i * 1103515245 + j * 12345) >>> 0); return ((h ^ (h >>> 13)) >>> 0) % 1000 / 1000; };

// ─── 면에 붙이는 그림 ─────────────────────────────────────────────────────────────────────────────
const ROPE = ['#e2c794', '#c9a467', '#a67f4a'];
/** 밧줄 감은 기둥: 비스듬히 감긴 줄. 한쪽 끝은 그늘. */
const rope = (w, h, shade = 0) => picture(w, h, (i, j) => { const c = ((j * 2 + i) % 7 + 7) % 7; return tone(c < 4 ? (i < 2 && !shade ? ROPE[0] : c === 0 ? ROPE[0] : '#d6b680') : ROPE[c === 4 ? 1 : 2], shade - (i > w - 3 ? 0.12 : 0)); });
/** 나무껍질: 세로로 길게 난 골. */
const bark = (w, h, k = 0, ring = 0) => picture(w, h, (i, j) => { const n = speck(i, floor((j + i * 3) / 9) + ring, 3); return tone(n < 0.17 ? '#73503a' : n > 0.9 ? '#a27a57' : '#8d6748', k); });
/** 잎: 고른 색 위에 짧은 획 몇 개. */
const leafy = (c, w, h, n, k = 0) => picture(w, h, (i, j) => { const a = speck(floor((i + (j % 3)) / 3), j, n); return tone(c, k + (a < 0.09 ? -0.16 : a > 0.93 ? 0.3 : a > 0.8 ? 0.13 : 0)); });
const straw = (w, h, n, k = 0) => picture(w, h, (i, j) => { const a = speck(floor((i + j * (n % 2 ? 1 : -1)) / 3), j, n); return tone(a < 0.24 ? '#8a6233' : a > 0.76 ? '#e6c580' : a > 0.5 ? '#cfa659' : '#b78a45', k); });

// ─── 캣타워 ───────────────────────────────────────────────────────────────────────────────────────
const RED = '#c4584a';
/** 앞이 둥글게 뚫린 집. 속은 어둡고 이름이 1 이다(속에 든 것은 구멍으로만 보인다). */
function den(p, x, z, { w, h, d, y, hole, tall, wall, front, side, faceOf = () => front, dark = '#3d2c2b', sill = 0.08, bed = RED }) {
  const f = z + d / 2 - 0.03, jamb = (w - hole) / 2, up = h - sill - tall, one = (bw, bh, bx, by) => p.box(bw, bh, 0.06, bx, by, f, wall, faceOf(bw, bh, bx, by), side);
  p.box(w - 0.04, h - 0.03, d - 0.08, x, y, z - 0.02, wall, picture(24, 20, (i, j) => (j > 16 ? tone(bed, j === 17 ? 0.05 : -0.2) : tone(dark, j < 5 ? -0.25 : j < 11 ? 0 : 0.1))), side, null, 1);
  p.box(0.05, h, d - 0.04, x - w / 2 + 0.025, y, z - 0.02, wall, front, side); p.box(0.05, h, d - 0.04, x + w / 2 - 0.025, y, z - 0.02, wall, front, side); p.box(w, h, 0.05, x, y, z - d / 2 + 0.025, wall, front, side);
  one(jamb, h, x - hole / 2 - jamb / 2, y); one(jamb, h, x + hole / 2 + jamb / 2, y); one(hole, sill, x, y); one(hole, up, x, y + sill + tall);
  const c = 0.075; for (const s of [-1, 1]) { one(c, c * 2.2, x + s * (hole / 2 - c / 2), y + sill + tall - c * 2.2); one(c, c * 1.1, x + s * (hole / 2 - c * 1.5), y + sill + tall - c * 1.1); p.box(c, c * 1.6, 0.06, x + s * (hole / 2 - c / 2), y + sill, f, front, faceOf(c, c * 1.6, x, y), side); }
}

/** 보송한 천: 군데군데 밝고 어두운 점. */
const fleece = (c, w, d, n, k = 0) => picture(max(2, floor(w * 32)), max(2, floor(d * 32)), (i, j) => { const a = speck(i, j, n); return tone(c, k + (a > 0.86 ? 0.14 : a < 0.1 ? -0.07 : 0)); });

export const TOWERS = {
  /** 밧줄 기둥: 방석 얹은 높은 자리와 동그란 집, 매달린 공. */
  rope: {
    name: '밧줄 기둥', tints: ['#dccdb4', '#8f93a6', '#7a70d8', '#5a8f68'],
    build(c, toy = true) {
      const p = pen(), f = tone(c, -0.2), s = tone(c, -0.34), hi = tone(c, 0.22), line = tone(c, -0.42);
      p.box(1.88, 0.05, 0.94, 0, 0, 0, line, line, tone(c, -0.5)); p.box(1.84, 0.06, 0.9, 0, 0.05, 0, fleece(c, 1.84, 0.9, 3), f, s);
      const post = (w, h, x, y, z) => { const n = floor(h * 32), k = max(3, floor(w * 32)); p.box(w, h, w, x, y, z, ROPE[1], rope(k, n), rope(k, n, -0.22), { 5: rope(k, n, -0.3) }); };
      // 집과 그 위의 방석.
      den(p, 0.42, 0.02, { w: 0.96, h: 0.82, d: 0.76, y: 0.11, hole: 0.56, tall: 0.6, sill: 0.1, wall: c, front: f, side: s });
      p.box(1.06, 0.05, 0.86, 0.42, 0.93, 0.02, line, line, tone(c, -0.5)); p.box(1.04, 0.07, 0.84, 0.42, 0.98, 0.02, fleece(c, 1.04, 0.84, 5, 0.06), f, s);
      p.round(0.84, 0.06, 0.64, 0.08, 0.42, 1.05, 0.02, tone(RED, 0.02), tone(RED, -0.18), tone(RED, -0.3)); p.round(0.72, 0.02, 0.52, 0.07, 0.42, 1.11, 0.02, tone(RED, 0.14), RED, RED); for (const x of [-0.16, 0.16]) for (const z of [-0.1, 0.12]) p.box(0.05, 0.012, 0.05, 0.42 + x, 1.13, 0.02 + z, tone(RED, -0.24));
      // 높은 기둥과 꼭대기.
      post(0.21, 1.98, -0.5, 0.11, -0.08); p.box(0.36, 0.05, 0.36, -0.5, 0.11, -0.08, line, line, s);
      p.round(0.98, 0.05, 0.82, 0.14, -0.48, 2.05, -0.04, line, line, tone(c, -0.5)); p.round(0.96, 0.08, 0.8, 0.14, -0.48, 2.1, -0.04, hi, f, s);
      p.box(0.66, 0.16, 0.09, -0.48, 2.16, -0.39, fleece(c, 0.66, 0.09, 7, 0.16), f, s); p.box(0.09, 0.16, 0.5, -0.91, 2.16, -0.04, fleece(c, 0.09, 0.5, 8, 0.16), f, s); p.box(0.09, 0.16, 0.5, -0.05, 2.16, -0.04, fleece(c, 0.09, 0.5, 9, 0.16), f, s); p.box(0.66, 0.13, 0.09, -0.48, 2.16, 0.31, fleece(c, 0.66, 0.09, 11, 0.16), f, s);
      for (const [x, z] of [[-0.84, -0.33], [-0.12, -0.33], [-0.84, 0.25], [-0.12, 0.25]]) p.box(0.12, 0.145, 0.12, x, 2.16, z, tone(c, 0.18), f, s);
      p.box(0.74, 0.03, 0.6, -0.48, 2.18, -0.04, tone(RED, 0.04), tone(RED, -0.2), tone(RED, -0.3));
      // 매달린 공.
      if (toy) { p.box(0.03, 0.62, 0.03, -0.82, 1.45, 0.3, '#efe6d6'); p.round(0.17, 0.19, 0.17, 0.035, -0.82, 1.27, 0.3, tone(RED, 0.2), RED, tone(RED, -0.2)); }
      return p.list;
    },
    top: { x: -0.48, y: 2.21, z: -0.04 }, mid: { x: 0.42, y: 1.1, z: 0.02 }, low: { x: 0.42, y: -0.18, z: 0.36, inside: 1 }, toy: { x: -0.82, y: 1.36, z: 0.3 },
  },
};

// ─── 방석 ─────────────────────────────────────────────────────────────────────────────────────────
/** 둥근 고리: 깊이 쪽으로 얇게 썬 상자들. 구멍이 없으면 둥근 판이다. */
function hoop(p, { rx, rz, ix = 0, iz = 0, y, h, top, front, side, n = 14 }) {
  const d = rz * 2 / n; for (let i = 0; i < n; i++) {
    const c = -rz + d * (i + 0.5), a = rx * Math.sqrt(1 - (c / rz) ** 2), b = iz > abs(c) ? ix * Math.sqrt(1 - (c / iz) ** 2) : 0, lay = (w, at) => p.box(w, h, d, at, y, c, typeof top === 'function' ? top(w, d, at, c) : top, front, side);
    if (b > 0.03) { lay(a - b, (a + b) / 2); lay(a - b, -(a + b) / 2); } else lay(a * 2, 0);
  }
}
export const BEDS = {
  donut: {
    name: '도넛 방석', tints: ['#c9604c', '#e4d9c6', '#7a70d8'],
    build(c) {
      const p = pen();
      // 납작한 바닥 위에 도톰한 고리 세 겹: 위로 갈수록 좁고 밝다.
      const fur = (n, k) => (w, d, x, z) => picture(max(1, round(w * 32)), max(1, round(d * 32)), (i, j) => { const a = speck(round((x - w / 2) * 32) + i, round((z - d / 2) * 32) + j, n); return tone(c, k + (a > 0.86 ? 0.13 : a < 0.12 ? -0.08 : 0)); });
      hoop(p, { rx: 0.53, rz: 0.49, y: 0, h: 0.1, top: tone(c, -0.2), front: tone(c, -0.34), side: tone(c, -0.42) });
      hoop(p, { rx: 0.52, rz: 0.48, ix: 0.27, iz: 0.23, y: 0.08, h: 0.08, top: fur(1, -0.1), front: tone(c, -0.22), side: tone(c, -0.34) });
      hoop(p, { rx: 0.49, rz: 0.44, ix: 0.3, iz: 0.26, y: 0.16, h: 0.05, top: fur(3, 0.02), front: tone(c, -0.12), side: tone(c, -0.26) });
      hoop(p, { rx: 0.44, rz: 0.39, ix: 0.34, iz: 0.3, y: 0.21, h: 0.03, top: fur(5, 0.17), front: tone(c, 0.02), side: tone(c, -0.12) }); return p.list;
    }, seat: { x: 0, y: 0.1, z: 0.03 },
  },
};
