/**
 * 테라스 너머의 실제 풍경 — 서교동 와우산로23길, MK크리에이티브 건물 테라스에서 둘러본 360° 그림.
 *
 * 방향: 테라스는 길 건너 짱주먹밥 쪽(서남서, 약 243°)을 본다. 사무실의 세계에서 +z(난간 쪽)가 243°, -z 가 63°,
 * +x 가 153°, -x 가 333° 다. 그래서 시점 0(카메라가 북쪽 = -z 를 봄)은 동북동 — 북한산 · 인왕산 · 남산타워,
 * 시점 1(-x)은 북북서 — 상암 DMC · 하늘공원, 시점 2(+z)는 길 건너 짱주먹밥 줄과 그 너머 합정 · 당인리 · 목동,
 * 시점 3(+x)은 남남동 — 홍문관 · 와우산 · 여의도 · 관악산이다. 방위는 카카오맵 위치로 셌다(가까운 것은 ±10° 남짓).
 *
 * 메모리: 풍경은 '재질 번호' 한 장(2560×168, 한 칸 2바이트 — 약 0.86MB)과 도트 구름 한 장(2560×128, 한 칸 2바이트 — 세 층)으로
 * 처음 한 번만 그린다. 시각 · 날씨 · 계절은 재질 256개의 색표(2KB)만 바꾸고, 하늘 · 해 · 달 · 별 · 무지개 · 비행기 · 번개 · 창의 불빛
 * · 구름의 흐름은 그리는 장마다 셰이더가 계산한다.
 *
 * 높이: 지평선(HZ)은 세계의 한 점 — 길 건너 줄 바로 뒤, 3층 지붕 높이 — 이 화면에 놓이는 자리에 붙는다(OfficeTerrace). 그래서
 * 줌을 빼도 먼 건물 줄은 늘 골목 뒤에 서고, 지평선 아래는 건물 대신 옅은 안개라 모형 아래로 먼 도시의 창이 비치지 않는다.
 */
import { DataTexture, LinearFilter, Mesh, NearestFilter, PlaneGeometry, RepeatWrapping, RGBAFormat, RGFormat, ShaderMaterial, UnsignedByteType, Vector2, Vector3, Vector4 } from 'three';
import type { TerraceTone } from './terraceSky.js';

export const VIEW_W = 2560;
/** 지평선(먼 도시의 밑동)의 줄. */
const HZ = 150;
/** 그림은 지평선 아래 18줄까지만 — 그 아래는 셰이더의 안개다. */
export const VIEW_H = HZ + 18;
/** 화면 높이를 셀 때의 한 단위(줄). 그림 높이와 따로 둔다. */
const SPAN = 300;
/** 도트 구름 그림의 높이(하늘 쪽 줄만). */
const CLOUD_H = 128;
/** 높이 1도 = 5칸. 해 · 달 · 무지개를 둘 때 쓴다. */
const EV = 5;
/** 그림 왼쪽 끝(0칸)의 방위. 시점 0 의 가운데(320칸)가 63° 가 되게 한다. */
const FROM = 18;
const DEG = VIEW_W / 360;
const TOP = 64;

const K_WALL = 0, K_WIN = 1, K_NEON = 2, K_BOX = 3, K_CROSS = 4, K_BEACON = 5, K_TOWER = 6, K_LAMP = 7, K_GOLD = 8, K_TREE = 9, K_SHOP = 10, K_JJ = 11;
type Mat = { hex: string; layer: number; kind: number; on: string };

/** 방위(도) → 그림의 칸. */
export function viewColumn(bearing: number): number {
  return ((((bearing - FROM) % 360) + 360) % 360) * DEG;
}
const X = (bearing: number) => Math.round(viewColumn(bearing));

type Built = { data: Uint8Array; mats: Mat[]; clouds: Uint8Array; near: Uint8Array; nearW: number; nearH: number; wide: Uint8Array; wideW: number; wideH: number };
let built: Built | null = null;

/** 글자를 점 그림으로(흐림 없이). 간판 글씨에 쓴다. */
export function textPixels(text: string, size: number, vertical: boolean): { pts: number[]; w: number; h: number } {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return { pts: [], w: vertical ? size : text.length * size, h: vertical ? text.length * size : size };
  canvas.width = vertical ? size + 4 : text.length * (size + 2) + 4;
  canvas.height = vertical ? text.length * (size + 1) + 4 : size + 6;
  g.fillStyle = '#fff'; g.font = `bold ${size}px sans-serif`; g.textBaseline = 'top';
  if (vertical) [...text].forEach((ch, i) => g.fillText(ch, 1, 1 + i * (size + 1)));
  else g.fillText(text, 1, 1);
  const d = g.getImageData(0, 0, canvas.width, canvas.height)?.data, pts: number[] = [];
  if (!d) return { pts, w: 0, h: 0 };
  let w = 0, h = 0;
  for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
    if (d[(y * canvas.width + x) * 4 + 3] > 120) { pts.push(x, y); w = Math.max(w, x + 1); h = Math.max(h, y + 1); }
  }
  return { pts, w, h };
}

function build(): Built {
  const data = new Uint8Array(VIEW_W * VIEW_H * 2);
  const mats: Mat[] = [{ hex: '#000000', layer: 0, kind: K_WALL, on: '#000000' }];
  const mk = (hex: string, layer: number, kind = K_WALL, on = '#000000') => { mats.push({ hex, layer, kind, on }); return mats.length - 1; };
  let seed = 20261218;
  const rnd = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const put = (x: number, y: number, m: number, w = 0, f = 0) => {
    if (y < 0 || y >= VIEW_H) return;
    x = ((Math.round(x) % VIEW_W) + VIEW_W) % VIEW_W;
    const i = (Math.round(y) * VIEW_W + x) * 2;
    data[i] = m; data[i + 1] = (w & 63) | f;
  };
  const col = (x: number, y0: number, y1: number, m: number, f = 0) => {
    const a = Math.max(0, Math.round(y0)), b = Math.min(VIEW_H, Math.round(y1));
    for (let y = a; y < b; y++) put(x, y, m, 0, y === a ? f : 0);
  };
  const box = (x: number, y: number, w: number, h: number, m: number, f = 0) => {
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) put(x + i, y + j, m, 0, j === 0 ? f : 0);
  };
  const lit = () => 1 + Math.floor(rnd() * 62);
  const angd = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180;
  const bump = (a: number, c: number, hw: number) => { const d = Math.abs(angd(a, c)) / hw; return d < 1 ? 0.5 + 0.5 * Math.cos(Math.PI * d) : 0; };
  const vn = (x: number, period: number, s: number) => {
    const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
    const h = (n: number) => { n = ((n % period) + period) % period; let v = Math.imul(n ^ Math.imul(s, 0x9e3779b1), 0x27d4eb2d); v ^= v >>> 15; v = Math.imul(v, 0x85ebca6b); v ^= v >>> 13; return (v >>> 0) / 4294967296; };
    return h(i) * (1 - u) + h(i + 1) * u;
  };
  const text = (x: number, y: number, str: string, size: number, m: number, vertical = false) => {
    const t = textPixels(str, size, vertical);
    for (let k = 0; k < t.pts.length; k += 2) put(x + t.pts[k], y + t.pts[k + 1], m);
    return t;
  };
  const windows = (x0: number, w: number, y0: number, y1: number, m: number, cw: number, ch: number, gx: number, gy: number, chance = 1) => {
    for (let y = y0; y + ch <= y1; y += ch + gy) for (let x = x0; x + cw <= x0 + w; x += cw + gx) {
      if (rnd() > chance) continue;
      const th = lit();
      for (let i = 0; i < cw; i++) for (let j = 0; j < ch; j++) put(x + i, y + j, m, th);
    }
  };

  // ── 재질 ──
  const HILL = mk('#8d97b0', 1), ROCK = mk('#a4abbd', 1), HILL2 = mk('#7a8ba0', 2), HILL_G = mk('#6d8a74', 2, K_TREE);
  const FAR = ['#a3a9ba', '#969fb3', '#aeb0b9', '#8e9aae'].map((h) => mk(h, 2));
  const FARWIN = mk('#727b94', 2, K_WIN);
  const GOLD = mk('#b48c3c', 2, K_GOLD, '#ffd36a'), GLASS2 = mk('#7d90a8', 2), PARC = mk('#a9433c', 2), DOME = mk('#7f9a8c', 2);
  const TOWER = mk('#dcd8cf', 2), TOWER_L = mk('#ece6da', 2, K_TOWER, '#8ec8ff'), BEACON = mk('#7a4a4a', 2, K_BEACON, '#ff4a3a');
  const STACK = mk('#c9c6c0', 2), STACK_R = mk('#b8524a', 2), LOTTE = mk('#a9b6c8', 1);
  const MESE = mk('#d3cbbd', 3), MESE_G = mk('#8aa0b6', 3), MIDWIN = mk('#5b6680', 3, K_WIN);
  const MID = ['#b9aa9c', '#a8a2a3', '#c8bdab', '#9ea8b2', '#b79380', '#cfc4b6', '#a7b0a0'].map((h) => mk(h, 3));
  const MIDROOF = mk('#8e9298', 3), CROSS = mk('#5c3238', 3, K_CROSS, '#ff4040'), NEON3P = mk('#6a3d50', 3, K_NEON, '#ff6fb0'), NEON3B = mk('#33456a', 3, K_NEON, '#58b8ff');
  const HONG = mk('#d6d1c6', 4), HONG_D = mk('#56607a', 4, K_WIN), HONG_E = mk('#a7a196', 4), WAWOO = mk('#56805e', 3, K_TREE);
  // 몇 블록 너머의 건물 두 겹(예전 도트 시안의 결 — 창틀 · 위쪽 밝은 테 · 옥탑 · 안테나 · 옥상 간판).
  const BACKS = ['#b98f80', '#9a8f9a', '#c9baa8', '#a87466', '#cfa184', '#7e8ea0', '#b8a594'].map((h) => mk(h, 3));
  const BACK_D = mk('#6f6779', 3), BACK_RIM = mk('#ddd2c4', 3), BACK_WIN = mk('#59607a', 3, K_WIN), ANT3 = mk('#5a5a68', 3);
  const FRONTS = ['#c58773', '#9a8991', '#d1bfad', '#af6757', '#d89e7e', '#758699', '#bea897', '#c9c1b4'].map((h) => mk(h, 4));
  const FRONT_D = mk('#5d5568', 4), FRONT_RIM = mk('#e6dacb', 4), FRONT_WIN = mk('#4b5368', 4, K_WIN), FRONT_AC = mk('#d6d0c6', 4);
  const ANT4 = mk('#43434f', 4), OKTAP = mk('#e1dacd', 4), DOOR_G = mk('#4f9a6a', 4), TANK_B = mk('#3f77b9', 4), TANK_Y = mk('#d9ae48', 4);
  const SIGNS = [mk('#6a3d50', 4, K_NEON, '#ff6fb0'), mk('#33456a', 4, K_NEON, '#58b8ff'), mk('#6b5a2a', 4, K_NEON, '#ffd06a'), mk('#2f5a4a', 4, K_NEON, '#7df0c0')];
  const SIGN_BOX = mk('#e9e2d6', 4, K_BOX, '#fff4e2'), LEAF4 = mk('#4f7a52', 4, K_TREE);

  // ── 먼 산: 북한산(북북동) · 관악산(남남동) · 계양산(서) ──
  for (let x = 0; x < VIEW_W; x++) {
    const a = FROM + x / DEG;
    const far = 3 + 3 * vn(x / 40, 64, 1)
      + bump(a, 24, 19) * (24 + 11 * vn(x / 22, 117, 2) + 5 * vn(x / 7, 366, 3))
      + bump(a, 22, 2.6) * 12 + bump(a, 25.6, 2) * 9 + bump(a, 18.6, 2.4) * 7
      + bump(a, 163, 12) * (14 + 8 * vn(x / 18, 143, 4)) + bump(a, 161.5, 2) * 5
      + bump(a, 268, 5) * 10;
    const rocky = bump(a, 23, 6) > 0.25 && far > 30;
    for (let y = Math.round(HZ - far); y < HZ + 4; y++) put(x, y, rocky && y < HZ - far + 4 ? ROCK : HILL);
    // 가까운 산: 인왕산(바위) · 안산 · 남산 · 하늘공원
    const mid = bump(a, 47, 6) * (19 + 5 * vn(x / 9, 285, 5)) + bump(a, 36, 5) * 13 + bump(a, 91, 5.5) * 16;
    if (mid > 1) for (let y = Math.round(HZ + 2 - mid); y < HZ + 4; y++) put(x, y, bump(a, 47, 6) > 0.35 && y < HZ + 6 - mid ? ROCK : HILL_G);
    const sky = Math.abs(angd(a, 297)), park = sky < 3 ? 9 : sky < 4.6 ? 9 * (4.6 - sky) / 1.6 : 0;
    if (park > 0.5) for (let y = Math.round(HZ - park); y < HZ + 4; y++) put(x, y, y < HZ - park + 2 ? HILL2 : HILL_G);
  }
  // 남산 N서울타워 · 하늘공원 풍차 · 롯데월드타워(아주 멀리)
  { const x = X(91), b = HZ - 14;
    for (let y = b - 24; y < b; y++) { put(x, y, TOWER); put(x + 1, y, TOWER); }
    for (let y = b - 29; y < b - 23; y++) for (let i = -2; i <= 3; i++) put(x + i, y, TOWER_L);
    for (let y = b - 40; y < b - 29; y++) put(x, y, TOWER);
    put(x, b - 41, BEACON); }
  for (let k = 0; k < 5; k++) { const x = X(295.2 + k * 0.9), b = HZ - 9;
    for (let y = b - 7; y < b; y++) put(x, y, TOWER);
    put(x - 1, b - 8, TOWER); put(x + 1, b - 8, TOWER); put(x, b - 9, TOWER); put(x, b - 7, TOWER); }
  { const x = X(105);
    for (let y = 0; y < 26; y++) { const hw = y < 6 ? 0 : y < 16 ? 1 : 2; for (let i = -hw; i <= hw; i++) put(x + i, HZ - 26 + y, LOTTE); } }

  // ── 먼 도시: 여의도 · 당산 · 목동 · DMC · 신촌 ──
  for (let x = 0; x < VIEW_W;) {
    const a = FROM + x / DEG;
    const w = 3 + Math.floor(rnd() * 7);
    const h = 3 + rnd() * 7 + bump(a, 168, 12) * (8 + rnd() * 12) + bump(a, 218, 18) * (5 + rnd() * 6) + bump(a, 236, 7) * (8 + rnd() * 8)
      + bump(a, 314, 7) * (10 + rnd() * 14) + bump(a, 68, 10) * (5 + rnd() * 7) + bump(a, 8, 14) * (4 + rnd() * 6);
    const m = FAR[Math.floor(rnd() * FAR.length)], top = Math.round(HZ - h);
    for (let i = 0; i < w; i++) col(x + i, top, HZ + 6, m, TOP);
    for (let y = top + 2; y < HZ + 2; y += 3) for (let i = 1; i < w - 1; i += 2) if (rnd() < 0.7) put(x + i, y, FARWIN, lit());
    x += w + (rnd() < 0.2 ? 1 : 0);
  }
  const tower = (bearing: number, h: number, w: number, m: number, edge = -1, beacon = true) => {
    const x0 = X(bearing) - Math.floor(w / 2);
    for (let i = 0; i < w; i++) for (let y = HZ - h; y < HZ + 6; y++) put(x0 + i, y, edge >= 0 && (i === 0 || i === w - 1) ? edge : m, 0, y === HZ - h ? TOP : 0);
    for (let y = HZ - h + 2; y < HZ + 2; y += 3) for (let i = 1; i < w - 1; i += 2) put(x0 + i, y, FARWIN, lit());
    if (beacon) put(x0 + Math.floor(w / 2), HZ - h - 1, BEACON);
  };
  // 63빌딩: 위로 갈수록 좁아지는 금빛 유리
  { const x0 = X(156);
    for (let y = HZ - 40; y < HZ + 6; y++) { const hw = Math.round(2 + ((y - (HZ - 40)) / 46) * 3);
      for (let i = -hw; i <= hw; i++) put(x0 + i, y, GOLD, (y - HZ) % 4 === 0 && i % 2 === 0 && Math.abs(i) < hw ? lit() : 0, y === HZ - 40 ? TOP : 0); }
    for (let y = HZ - 45; y < HZ - 40; y++) put(x0, y, TOWER);
    put(x0, HZ - 46, BEACON); }
  tower(169.4, 50, 8, GLASS2, PARC); tower(171.2, 43, 8, GLASS2, PARC);   // 파크원: 붉은 기둥
  tower(173.6, 36, 6, GLASS2); tower(175.0, 30, 6, GLASS2); tower(176.3, 26, 5, GLASS2); // IFC
  { const x0 = X(198); box(x0 - 10, HZ - 7, 21, 13, FAR[2], TOP);           // 국회의사당과 초록 돔
    for (let j = 0; j < 6; j++) { const hw = Math.round(Math.sqrt(36 - j * j)); for (let i = -hw; i <= hw; i++) put(x0 + i, HZ - 7 - j, DOME, 0, j === 5 ? TOP : 0); } }
  for (const [b, h] of [[203.4, 44], [204.6, 41]] as const) {                 // 당인리 발전소 굴뚝
    const x0 = X(b);
    for (let y = HZ - h; y < HZ + 6; y++) { const band = y - (HZ - h) < 12 && Math.floor((y - (HZ - h)) / 3) % 2 === 0; put(x0, y, band ? STACK_R : STACK); put(x0 + 1, y, band ? STACK_R : STACK); }
    put(x0, HZ - h - 1, BEACON);
  }
  tower(237.0, 30, 4, GLASS2, -1, false); tower(238.3, 33, 4, GLASS2); tower(239.6, 28, 4, GLASS2, -1, false); // 목동 하이페리온
  tower(311.8, 34, 7, GLASS2); tower(313.9, 40, 7, GLASS2); tower(316.4, 28, 8, FAR[3]); tower(318.4, 24, 6, GLASS2, -1, false); // 상암 DMC
  // 메세나폴리스(합정): 크림색 주상복합 셋
  for (const [b, h] of [[250.8, 40], [252.6, 46], [254.5, 42]] as const) {
    const x0 = X(b) - 4;
    for (let i = 0; i < 9; i++) for (let y = HZ - h; y < HZ + 10; y++) put(x0 + i, y, i === 0 || i === 8 ? MESE_G : MESE, 0, y === HZ - h ? TOP : 0);
    for (let y = HZ - h + 3; y < HZ + 6; y += 3) for (let i = 2; i < 7; i += 2) put(x0 + i, y, MIDWIN, lit());
    put(x0 + 4, HZ - h - 1, BEACON);
  }

  // ── 가까운 도시(수백 m): 교회 십자가 · 낮은 지붕 — 아래 두 겹에 가려 틈으로만 보인다 ──
  for (let x = 0; x < VIEW_W;) {
    const w = 8 + Math.floor(rnd() * 18);
    const top = Math.round(HZ - (16 + rnd() * 16));
    const m = MID[Math.floor(rnd() * MID.length)];
    for (let i = 0; i < w; i++) col(x + i, top, VIEW_H, i === w - 1 ? MIDROOF : m, TOP);
    windows(x + 2, w - 3, top + 3, VIEW_H, MIDWIN, 2, 2, 2, 2, 0.75);
    if (rnd() < 0.08) { const cx = x + Math.floor(w / 2); for (let y = top - 9; y < top; y++) put(cx, y, CROSS); for (let i = -2; i <= 2; i++) put(cx + i, top - 7, CROSS); }
    if (rnd() < 0.06) box(x + 1, top + 4, 2, 5, rnd() < 0.5 ? NEON3P : NEON3B);
    x += w;
  }
  // 와우산(홍대 뒷산)
  for (let x = X(92); x < X(118); x++) { const a = FROM + x / DEG, h = bump(a, 104, 13) * 30 + 2 * vn(x / 5, 512, 9); col(x, HZ - h, VIEW_H, WAWOO, TOP); }

  // ── 몇 블록 너머의 건물 두 겹: 골목 뒤로 솟는 '뒷배경'. 뒤 겹은 더 높고 흐리며, 앞 겹은 창틀 · 실외기 · 옥상 간판까지 ──
  const dense = (a: number) => bump(a, 245, 24) + bump(a, 118, 18) + 0.6 * bump(a, 330, 18) + 0.5 * bump(a, 60, 16);
  for (let x = 0; x < VIEW_W;) {
    const a = FROM + x / DEG, w = 13 + Math.floor(rnd() * 20);
    const top = Math.round(HZ - (16 + rnd() * 14 + dense(a) * rnd() * 16));
    const m = BACKS[Math.floor(rnd() * BACKS.length)];
    for (let i = 0; i < w; i++) col(x + i, top, VIEW_H, i >= w - 3 ? BACK_D : m, TOP);
    for (let i = 0; i < w; i++) put(x + i, top, BACK_RIM, 0, TOP);
    for (let y = top + 4; y + 4 <= VIEW_H; y += 7) for (let wx = x + 2; wx + 3 <= x + w - 4; wx += 5) {
      if (rnd() > 0.84) continue;
      const th = lit();
      for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) put(wx + i, y + j, BACK_WIN, th);
    }
    const r = rnd();
    if (r < 0.32) { const hx = x + 2 + Math.floor(rnd() * Math.max(1, w - 10)); box(hx, top - 4, 7, 4, BACK_D, TOP); box(hx, top - 4, 7, 1, BACK_RIM, TOP); }
    else if (r < 0.55) { const ax = x + 3 + Math.floor(rnd() * Math.max(1, w - 6)); for (let y = top - 10; y < top; y++) put(ax, y, ANT3); for (let i = -2; i <= 2; i++) put(ax + i, top - 8, ANT3); for (let i = -1; i <= 1; i++) put(ax + i, top - 5, ANT3); }
    if (top < HZ - 32 && rnd() < 0.6) put(x + Math.floor(w / 2), top - 1, BEACON);
    x += w + (rnd() < 0.15 ? 1 : 0);
  }
  for (let x = 0; x < VIEW_W;) {
    const a = FROM + x / DEG, w = 22 + Math.floor(rnd() * 26);
    const top = Math.round(HZ - (6 + rnd() * 12 + dense(a) * rnd() * 10));
    const m = FRONTS[Math.floor(rnd() * FRONTS.length)];
    for (let i = 0; i < w; i++) col(x + i, top, VIEW_H, i >= w - 4 ? FRONT_D : m, TOP);
    for (let i = -1; i <= w; i++) { put(x + i, top - 1, FRONT_RIM, 0, TOP); put(x + i, top, FRONT_D); }
    for (let y = top + 4; y + 5 <= VIEW_H; y += 9) for (let wx = x + 3; wx + 5 <= x + w - 5; wx += 8) {
      box(wx - 1, y - 1, 7, 7, FRONT_D);
      const th = rnd() < 0.9 ? lit() : 0;
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) put(wx + i, y + j, FRONT_WIN, th);
      for (let i = -1; i < 6; i++) put(wx + i, y + 6, FRONT_RIM);
      if (rnd() < 0.1) box(wx - 1, y + 3, 4, 3, FRONT_AC);
    }
    const r = rnd();
    if (r < 0.3) { const hx = x + Math.round(w * 0.29), hw = Math.round(w * 0.46); box(hx, top - 6, hw, 6, OKTAP, TOP); box(hx, top - 7, hw, 1, FRONT_RIM, TOP); box(hx + 2, top - 5, 3, 5, DOOR_G); }
    else if (r < 0.45) { const tx = x + 3 + Math.floor(rnd() * Math.max(1, w - 9)); box(tx, top - 6, 6, 5, rnd() < 0.6 ? TANK_B : TANK_Y, TOP); box(tx + 1, top - 1, 1, 1, ANT4); box(tx + 4, top - 1, 1, 1, ANT4); }
    else if (r < 0.58) {
      // 옥상 간판: 앵글 위의 네모 판(밤에 켜진다)
      const sx = x + 2 + Math.floor(rnd() * Math.max(1, w - 18)), sy = top - 12;
      for (const px of [sx + 3, sx + 12]) for (let y = sy + 6; y < top; y++) put(px, y, ANT4);
      box(sx, sy, 16, 7, FRONT_D); box(sx + 1, sy + 1, 14, 5, rnd() < 0.5 ? SIGN_BOX : SIGNS[Math.floor(rnd() * SIGNS.length)]);
    }
    if (rnd() < 0.3) { const ax = x + w - 6; for (let y = top - 12; y < top - 1; y++) put(ax, y, ANT4); for (let i = -3; i <= 3; i++) put(ax + i, top - 10, ANT4); for (let i = -2; i <= 2; i++) put(ax + i, top - 7, ANT4); }
    if (rnd() < 0.12) box(x + 1, top + 5, 3, 12, SIGNS[Math.floor(rnd() * SIGNS.length)]);   // 세로 간판
    if (rnd() < 0.2) { const px = x + 2 + Math.floor(rnd() * Math.max(1, w - 8)); box(px, top - 4, 5, 3, LEAF4); }
    x += w;
  }
  // 홍대 정문의 홍문관: 두 동을 위층이 잇는 큰 문
  { const x0 = X(119), x1 = X(131), w = x1 - x0, top = 86, gate = Math.round(w * 0.34);
    for (let i = 0; i < w; i++) {
      const inGate = i > gate && i < w - gate;
      col(x0 + i, top, inGate ? top + 30 : VIEW_H, i % 9 === 4 ? HONG_E : HONG, TOP);
      if (!inGate) for (let y = top + 4; y < VIEW_H; y += 5) if (i % 3 !== 0) put(x0 + i, y, HONG_D, lit());
    }
    for (let i = gate + 1; i < w - gate; i++) for (let y = top + 3; y < top + 28; y += 4) if (i % 3) put(x0 + i, y, HONG_D, lit());
    put(x0 + Math.floor(w / 2), top - 1, BEACON); }

  // 길 건너 줄(196°~300°)은 TerraceTown 이 입체로 세운다. 그 뒤로 위의 두 겹이 솟는다.
  return { data, mats, clouds: cloudMap(), ...glowMaps(data, mats) };
}

/**
 * 도트 구름 한 장(예전 시안의 구름 그리기 그대로): 스물두 기둥으로 부푼 몸통 · 위의 밝은 테 · 아래 그늘 · 밑의 가는 줄.
 * 높이로 나눈 세 층(먼 · 가운데 · 가까운)이 따로 흐른다 — 지평선 가까이(멀리) 있는 구름은 느리고, 위(가까이)는 빠르다.
 * 한 칸 2바이트(16비트)에 세 층을 5비트씩: 아래 3비트는 그림의 값, 위 2비트는 덩이 가장자리에서 안쪽으로 몇 칸인지(0~3).
 * 셰이더는 이 깊이로 덩이를 가장자리부터 도트 무늬로 깎아 — 구름이 천천히 부풀고, 줄고, 흩어지고, 다시 생긴다.
 * 맨 위 1비트는 '흐린 날에만 보이는 큰 구름'(가까운 층)의 표시다.
 * 값: 1 옅은 줄 · 2 밑줄 · 3 그늘 · 4 몸통 · 5 밝은 테.
 */
function cloudMap(): Uint8Array {
  const N = VIEW_W * CLOUD_H;
  const tones = [new Uint8Array(N), new Uint8Array(N), new Uint8Array(N)], over = new Uint8Array(N);
  let seed = 7443;
  const rnd = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  let overcast = false;
  const set = (L: number, x: number, y: number, w: number, h: number, v: number) => {
    for (let j = 0; j < h; j++) {
      const yy = Math.round(y) + j;
      if (yy < 0 || yy >= CLOUD_H) continue;
      for (let i = 0; i < w; i++) {
        const xx = ((Math.round(x) + i) % VIEW_W + VIEW_W) % VIEW_W, k = yy * VIEW_W + xx;
        tones[L][k] = v;
        if (L === 2) over[k] = overcast ? 1 : 0;
      }
    }
  };
  const cloud = (L: number, x: number, y: number, w: number, h: number) => {
    const a = Math.max(2, Math.round(w / 22)), puffs: number[] = [];
    for (let j = 0; j < 22; j++) { const u = j / 22; puffs.push(Math.round(((0.24 + 0.65 * Math.sin(Math.PI * u) ** 2 + 0.14 * Math.sin(u * 26)) * h * (0.85 + rnd() * 0.35)) / 2) * 2); }
    for (let j = 0; j < 22; j++) {
      const left = x + a * j, top = y - puffs[j], s = Math.round(puffs[j] * 0.3);
      set(L, left, top, a, puffs[j], 4);
      set(L, left, top, a, 2 + Math.round(rnd()), 5);
      set(L, left, y - s, a, s, 3);
      if (j % 3 === 0) set(L, left - a, y + 2 + Math.floor(rnd() * 3), a * 3, 1, 2);
    }
    set(L, x - 8, y, w + 20, 1, 2);
  };
  // 시안의 한 화면(640칸)에 놓였던 구름 여덟 — 네 방향에 조금씩 다르게. 지평선에서 37~87줄 위에 뜬다(가운데 층).
  const skies = [[-35, 35, 112, 24], [82, 50, 76, 14], [182, 19, 65, 8], [225, 63, 100, 12], [355, 42, 83, 12], [515, 34, 161, 33], [468, 65, 74, 9], [20, 69, 63, 11]];
  const LIFT = HZ - 106;
  for (let s = 0; s < 4; s++) {
    const x0 = s * 640 + Math.floor(rnd() * 90);
    // 먼 층: 지평선 바로 위의 옅은 줄과 납작한 작은 구름
    for (let i = 0; i < 70; i++) set(0, x0 + rnd() * 640, Math.floor(rnd() * 34 + 50) + LIFT, 3 + Math.floor(rnd() * 32), 1, 1);
    for (let i = 0; i < 9; i++) cloud(0, x0 + rnd() * 640, LIFT + 66 + Math.floor(rnd() * 16), 38 + rnd() * 54, 5 + rnd() * 6);
    // 가운데 층: 시안의 여덟 덩이와 조금 더
    for (const [x, y, w, h] of skies) cloud(1, x0 + x + Math.floor(rnd() * 40 - 20), y + LIFT + Math.floor(rnd() * 8 - 4), w, h);
    for (let i = 0; i < 5; i++) cloud(1, x0 + rnd() * 640, LIFT + 24 + Math.floor(rnd() * 36), 60 + rnd() * 60, 8 + rnd() * 8);
    // 가까운 층: 흐린 날에만 보이는 큰 구름(먼저 깔고), 그 위에 맑은 날에도 가끔 지나가는 큰 뭉게구름
    overcast = true;
    for (let i = 0; i < 10; i++) cloud(2, x0 + rnd() * 750 - 140, LIFT + 10 + rnd() * 66, 130 + rnd() * 89, 15 + rnd() * 17);
    overcast = false;
    for (let i = 0; i < 4; i++) cloud(2, x0 + rnd() * 640, LIFT - 20 + rnd() * 50, 140 + rnd() * 110, 20 + rnd() * 18);
  }
  // 덩이 가장자리에서 안쪽으로 몇 칸인지(0~3): 여덟 이웃이 모두 구름이면 한 칸 더 깊다(옆은 한 바퀴 이어진다).
  const out = new Uint8Array(N * 2);
  const depths = tones.map((tone) => {
    let d = new Uint8Array(N);
    for (let level = 1; level <= 3; level++) {
      const next = d.slice();
      for (let y = 1; y < CLOUD_H - 1; y++) for (let x = 0; x < VIEW_W; x++) {
        const k = y * VIEW_W + x;
        if (!tone[k] || d[k] !== level - 1) continue;
        let deep = true;
        for (let j = -1; j <= 1 && deep; j++) for (let i = -1; i <= 1; i++) {
          const q = (y + j) * VIEW_W + (x + i + VIEW_W) % VIEW_W;
          if (!tone[q] || d[q] < level - 1) { deep = false; break; }
        }
        if (deep) next[k] = level;
      }
      d = next;
    }
    return d;
  });
  for (let k = 0; k < N; k++) {
    let v = 0;
    for (let L = 0; L < 3; L++) if (tones[L][k]) v |= (tones[L][k] | (depths[L][k] << 3)) << (5 * L);
    if (over[k] && tones[2][k]) v |= 1 << 15;
    out[k * 2] = v & 255; out[k * 2 + 1] = v >> 8;
  }
  return out;
}

/** 구름 덩이가 지금 보이는 정도(0~1). 층마다 80칸씩 32 묶음이 53초쯤에 한 번 새 값으로 천천히 옮겨 간다. 셰이더의 presence 와 같다. */
function chash(x: number): number {
  x >>>= 0; x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0; x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0; x ^= x >>> 16;
  return x >>> 0;
}
function h2(i: number, j: number): number { return (chash((i + chash((j + 0x9e37) >>> 0)) >>> 0) & 0xffffff) / 16777216; }
function cloudPresence(L: number, cx: number, time: number, cover: number): number {
  const c = (((cx % VIEW_W) + VIEW_W) % VIEW_W) / 80, i = Math.floor(c), sm = (v: number) => v * v * (3 - 2 * v), f = sm(c - i);
  const e = time + L * 7.3, ei = Math.floor(e), ef = sm(e - ei), i1 = (i + 1) % 32;
  const a = h2(i + L * 32, ei) * (1 - ef) + h2(i + L * 32, ei + 1) * ef, b = h2(i1 + L * 32, ei) * (1 - ef) + h2(i1 + L * 32, ei + 1) * ef;
  return Math.max(0, Math.min(1, (a * (1 - f) + b * f - (1 - cover)) * 4 + 0.5));
}
/** 바람: 1 을 가운데로 0.3~1.7 배를 오가는 세기(돌풍)의 적분 — 흐른 거리. */
function windRun(t: number): number {
  return t + (0.45 / 0.031) * (1 - Math.cos(0.031 * t)) + (0.25 / 0.117) * (Math.cos(1) - Math.cos(0.117 * t + 1));
}
function windNow(t: number): number { return 1 + 0.45 * Math.sin(0.031 * t) + 0.25 * Math.sin(0.117 * t + 1); }
/** 층마다 흐르는 빠르기(먼 층 1). */
const LAYER_SPEED = [1, 1.7, 2.8];

/**
 * 밤에 불빛이 번지는 지도 둘: 4칸마다 한 점(가까운 번짐)과 16칸마다 한 점(넓은 번짐). 채널은 간판 · 창 · 가게 · 등.
 * 그릴 때 부드럽게 늘려(선형) 읽으므로, 작게 만들어도 둘레의 벽과 하늘이 고르게 물든다.
 */
function glowMaps(data: Uint8Array, mats: Mat[]) {
  const channel = (kind: number) => kind === K_NEON || kind === K_BOX ? 0 : kind === K_WIN ? 1 : kind === K_SHOP || kind === K_JJ ? 2
    : kind === K_LAMP || kind === K_BEACON || kind === K_TOWER || kind === K_CROSS || kind === K_GOLD ? 3 : -1;
  const shrink = (w: number, h: number, sx: number, sy: number, read: (x: number, y: number, c: number) => number) => {
    const out = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
      let sum = 0;
      for (let j = 0; j < sy; j++) for (let i = 0; i < sx; i++) sum += read(x * sx + i, y * sy + j, c);
      out[(y * w + x) * 4 + c] = sum / (sx * sy);
    }
    return out;
  };
  const blur = (src: Float32Array, w: number, h: number, r: number) => {
    const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
      let s = 0; for (let k = -r; k <= r; k++) s += src[(y * w + ((x + k + w) % w)) * 4 + c];
      tmp[(y * w + x) * 4 + c] = s / (2 * r + 1);
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
      let s = 0; for (let k = -r; k <= r; k++) s += tmp[(Math.min(h - 1, Math.max(0, y + k)) * w + x) * 4 + c];
      out[(y * w + x) * 4 + c] = s / (2 * r + 1);
    }
    return out;
  };
  const bytes = (src: Float32Array, gain: readonly number[]) => {
    const out = new Uint8Array(src.length);
    for (let i = 0; i < src.length; i++) out[i] = Math.min(255, Math.round(src[i] * gain[i & 3] * 255));
    return out;
  };
  const kinds = mats.map((m) => channel(m.kind));
  const nearW = VIEW_W / 4, nearH = VIEW_H / 4;
  const fine = shrink(nearW, nearH, 4, 4, (x, y, c) => { const k = kinds[data[(y * VIEW_W + x) * 2]]; return k === c ? 1 : 0; });
  const near = blur(blur(fine, nearW, nearH, 1), nearW, nearH, 1);
  const wideW = nearW / 4, wideH = Math.floor(nearH / 3);
  const wide = blur(shrink(wideW, wideH, 4, 3, (x, y, c) => fine[(y * nearW + x) * 4 + c]), wideW, wideH, 2);
  return { near: bytes(near, [2.4, 0.9, 2.2, 4.5]), nearW, nearH, wide: bytes(wide, [3, 1.1, 2.6, 4]), wideW, wideH };
}

// ── 해 · 달: 서울(북위 37.5°)의 대략적인 길. 해 뜨고 지는 시각은 terraceSky 의 표와 같다 ──
const RISE = [463, 438, 402, 355, 322, 312, 326, 350, 376, 404, 434, 458];
const SET = [1055, 1092, 1123, 1153, 1181, 1196, 1192, 1164, 1121, 1076, 1044, 1036];
export function terraceSun(minutes: number, month: number): { az: number; e: number } {
  const rise = RISE[month], set = SET[month], doy = month * 30.4 + 15;
  const decl = 23.44 * Math.sin((2 * Math.PI * (doy - 81)) / 365), top = 52.5 + decl, span = 90 + 1.3 * decl;
  const m = ((minutes % 1440) + 1440) % 1440;
  if (m >= rise && m <= set) { const f = (m - rise) / (set - rise); return { e: Math.sin(Math.PI * f) * top, az: 180 + (f - 0.5) * 2 * span }; }
  const f = ((m - set + 1440) % 1440) / (1440 - (set - rise));
  return { e: -Math.sin(Math.PI * f) * (52.5 - decl), az: (180 + span + f * (360 - 2 * span)) % 360 };
}
/** 오늘의 달 위상(0 = 삭, 0.5 = 보름). */
function moonPhase(at: number): number { return ((((at / 864e5 - 10962.76) / 29.530588) % 1) + 1) % 1; }


const hex3 = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix3 = (a: readonly number[], b: readonly number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cl = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const ss = (a: number, b: number, v: number) => { const t = cl((v - a) / (b - a)); return t * t * (3 - 2 * t); };
function seasonLeaf(c: [number, number, number], month: number): [number, number, number] {
  if (month === 3) return mix3(c, [226, 186, 200], 0.42);                // 4월: 벚꽃
  if (month === 2 || month === 4) return mix3(c, [150, 196, 112], 0.3);
  if (month >= 5 && month <= 7) return mix3(c, [52, 110, 60], 0.25);
  if (month === 8) return mix3(c, [150, 150, 70], 0.2);
  if (month === 9 || month === 10) return mix3(c, month === 9 ? [214, 116, 52] : [178, 116, 70], 0.55); // 단풍
  return mix3(c, [128, 112, 100], 0.6);                                   // 겨울: 마른 가지
}

// ── 밤의 하늘: 맑으면 짙은 남색, 흐리면 도시 불빛에 물든 갈색 구름(서울의 밤) ──
const NIGHT_CLEAR = [[9, 13, 33], [22, 28, 62], [58, 50, 80]];
const NIGHT_OVER = [[24, 21, 33], [44, 37, 52], [96, 70, 72]];
/** 당인리 발전소 굴뚝 꼭대기(연기가 오르는 곳). */
const STACKS = [[viewColumn(203.4) + 1, HZ - 44], [viewColumn(204.6) + 1, HZ - 41]];

const VERTEX = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,.9999,1.);}';
const FRAGMENT = `
 uniform sampler2D viewMap,palette,glowNear,glowWide,cloudMap;
 uniform vec4 frame,sun,moon,plane,bolt,bow,glowLevel,meteor;
 uniform vec3 skyTop,skyMid,skyLow,cloudLit,cloudShade,cityGlow,ambient,hazeColor,sunColor,floorTop,floorDeep;
 uniform vec4 covers;
 uniform vec3 drifts;
 uniform float cloudTime,bob,cloudAlpha,rays,curtain;
 uniform float lights,night,dusk,seconds,stars,snow,flash,fog,clock,birds,smoke;
 varying vec2 vUv;
 const float W=${VIEW_W}.,H=${VIEW_H}.,HZ=${HZ}.,SPAN=${SPAN}.,CH=${CLOUD_H}.;
 float hash(vec2 p){vec3 k=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));k+=dot(k,k.yzx+33.33);return fract((k.x+k.y)*k.z);}
 float wrapd(float a,float b){float d=a-b;return d-W*floor(d/W+.5);}
 // 밤에 간판 · 창 · 가게 · 등의 불빛이 둘레로 번진 빛(가까운 번짐 + 넓은 번짐).
 vec3 glowAt(vec2 uv,float wide){
  vec4 g=texture2D(glowNear,uv)+texture2D(glowWide,uv)*wide;
  return g.r*vec3(1.,.45,.66)*glowLevel.x+g.g*vec3(1.,.72,.42)*glowLevel.y+g.b*vec3(1.,.86,.66)*glowLevel.z+g.a*vec3(1.,.58,.36)*glowLevel.w;
 }
 // 하늘: 두 줄씩 끊어 칠한 그러데이션(도트 그림의 하늘).
 vec3 skyAt(float y){float t=clamp(floor(y/2.)*2./(HZ+8.),0.,1.);vec3 c=t<.55?mix(skyTop,skyMid,t/.55):mix(skyMid,skyLow,(t-.55)/.45);
  return c+cityGlow*exp(-max(0.,HZ-y)/26.);}
 const float TB[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
 float bayer4(vec2 p){ivec2 q=ivec2(mod(floor(p),4.));return (TB[q.x+q.y*4]+.5)/16.;}
 float vn1(float p){float i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(hash(vec2(i,7.)),hash(vec2(i+1.,7.)),f);}
 // 도트 구름 그림의 한 칸: 세 층이 5비트씩(값 3비트 + 가장자리에서의 깊이 2비트), 맨 위 1비트는 흐린 날에만 보이는 큰 구름.
 int cloudBits(float cx,float cy){
  if(cy<0.||cy>=CH)return 0;
  vec2 s=texture2D(cloudMap,vec2((mod(floor(cx),W)+.5)/W,(cy+.5)/CH)).rg;
  return int(s.r*255.+.5)+(int(s.g*255.+.5)<<8);
 }
 uint chash(uint x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;return x;}
 float h2(float i,float j){return float(chash(uint(i)+chash(uint(j)+0x9e37u))&0xffffffu)/16777216.;}
 // 덩이가 지금 보이는 정도(0~1): 층마다 80칸씩 32 묶음이 53초쯤에 한 번 새 값으로 천천히 옮겨 간다(cloudPresence 와 같다).
 float presence(float L,float cx,float cover){
  float c=mod(cx,W)/80.,i=floor(c),f=fract(c);f=f*f*(3.-2.*f);
  float e=cloudTime+L*7.3,ei=floor(e),ef=fract(e);ef=ef*ef*(3.-2.*ef);
  float i1=mod(i+1.,32.);
  float a=mix(h2(i+L*32.,ei),h2(i+L*32.,ei+1.),ef),b=mix(h2(i1+L*32.,ei),h2(i1+L*32.,ei+1.),ef);
  return clamp((mix(a,b,f)-(1.-cover))*4.+.5,0.,1.);
 }
 // 한 층의 구름 값(0 = 없음): 덩이가 보이는 만큼만 남기고, 가장자리부터 도트 무늬로 깎는다 — 부풀고 줄고 흩어지고 다시 생긴다.
 float cloudLayer(float L,float cx,float cy,float cover,float b4){
  int v=cloudBits(cx,cy);
  int bits=(v>>(5*int(L)))&31;
  float tone=float(bits&7);
  if(tone<.5)return 0.;
  if(L>1.5&&((v>>15)&1)==1)cover=covers.w;
  float pr=presence(L,cx,cover);
  return float(bits>>3)+b4>=(1.-pr)*4.2?tone:0.;
 }
 vec3 cloudPaint(vec3 col,float k,float a,float dx,float hz){
  if(k<.5||a<=0.)return col;
  vec3 sunLit=sunColor*sun.z*.32*exp(-abs(dx)/110.);
  vec3 c;float al=.95;
  if(k<1.5){c=cloudLit;al=.2;}
  else if(k<2.5){c=cloudLit+sunLit;al=.78;}
  else if(k<3.5){c=mix(cloudLit,cloudShade,.67)+cityGlow*.9;}
  else if(k<4.5){c=mix(cloudLit,cloudShade,.35+.46*night)+sunLit*.6+cityGlow*.35;}
  else c=mix(cloudLit,skyLow,dusk*.38)+sunLit;
  c=mix(c,hazeColor,hz);
  return mix(col,c,al*a);
 }
 // 지평선 아래: 먼 도시 대신 옅은 안개. 두 점 무늬로 끊어 칠하고, 낮게 깔린 안개 줄이 천천히 흐른다.
 vec3 floorAt(float x,float y,float bay,vec2 uv){
  float t=clamp((y-HZ)/120.,0.,1.);
  t=floor(t*18.+bay)/18.;
  vec3 c=mix(floorTop,floorDeep,t);
  c+=cityGlow*1.3*exp(-max(0.,y-HZ)/30.);
  c+=glowAt(uv,1.4)*night*.35*exp(-max(0.,y-H)/24.);
  float k=float(cloudBits(x+floor(drifts.x*.45),mod(y-HZ+24.,CH))&7);
  if(k>.5&&k<2.5)c=mix(c,floorTop*1.05+cityGlow*.6,.2);
  return c;
 }
 void main(){
  float u=frame.x+vUv.x*frame.z, v=frame.y+vUv.y*frame.w;
  float x=floor(fract(u)*W), y=floor((1.-v)*SPAN);
  float bay=mod(mod(x,2.)*2.+mod(y,2.)*3.,4.)/4.;
  vec2 uv=vec2((x+.5)/W,(clamp(y,0.,H-1.)+.5)/H);
  float m=0.,g=0.;
  if(y>=0.&&y<H){vec2 s=floor(texture2D(viewMap,uv).rg*255.+.5);m=s.x;g=s.y;}
  vec3 col;
  if(m<.5&&y>HZ){
   col=floorAt(x,y,bay,uv);
  }else if(m<.5){
   col=skyAt(y);
   // 별: 서울이라 몇 개뿐. 밝은 몇 개는 십자로 반짝인다.
   if(stars>0.&&y<HZ-16.){
    float st=hash(vec2(x,y)*1.37);
    if(st>.9968)col+=vec3(.9,.92,1.)*stars*(.4+.6*sin(seconds*(1.4+st*3.)+st*90.))*smoothstep(.9968,1.,st)*2.4;
    float big=max(max(hash(vec2(x-1.,y)*1.37),hash(vec2(x+1.,y)*1.37)),max(hash(vec2(x,y-1.)*1.37),hash(vec2(x,y+1.)*1.37)));
    if(big>.99975)col+=vec3(.8,.86,1.)*stars*.55*(.5+.5*sin(seconds*1.7+x*.3));
   }
   // 별똥별(맑은 밤에 가끔)
   if(meteor.z>0.){vec2 d=vec2(wrapd(x,meteor.x),y-meteor.y);float along=-d.x*.89+d.y*.45,across=abs(d.x*.45+d.y*.89);
    if(across<.8&&along>0.&&along<meteor.w)col+=vec3(.95,.96,1.)*meteor.z*(1.-along/meteor.w);}
   // 해: 둥근 도트 원반과 옅은 테, 번짐. 낮게 뜰수록 붉고 크게 번진다.
   float dx=wrapd(x,sun.x),dy=y-sun.y,r=length(vec2(dx,dy));
   col+=sunColor*sun.z*(.55*exp(-r/(30.+sun.w*40.))+.3*exp(-r/9.));
   if(r<11.5)col=mix(col,sunColor+vec3(.2),.14*sun.z);
   if(r<6.6)col=mix(col,sunColor+vec3(.3),sun.z);
   // 달과 달무리
   float mdx=wrapd(x,moon.x),mdy=y-moon.y,mr=length(vec2(mdx,mdy));
   col+=vec3(.55,.6,.75)*moon.z*(.22*exp(-mr/16.)+.1*exp(-mr/50.)*(.4+fog));
   if(mr<8.5)col=mix(col,vec3(.9,.92,1.),.08*moon.z);
   if(mr<4.6){float lx=mdx/4.6,edge=sqrt(max(0.,1.-(mdy/4.6)*(mdy/4.6))),c=cos(moon.w*6.2832);
    float lit=moon.w<.5?step(edge*c,lx):step(lx,-edge*c);
    col=mix(col,mix(col*1.05,vec3(1.,.97,.86),lit),moon.z);}
   // 무지개: 해 반대편 42° 둘레
   if(bow.z>0.){float az=radians(${FROM}.+x*360./W),el=radians((HZ-y)/${EV}.);
    vec3 d=vec3(cos(el)*sin(az),sin(el),cos(el)*cos(az));float aaz=radians(bow.x),ael=radians(bow.y);
    vec3 a=vec3(cos(ael)*sin(aaz),sin(ael),cos(ael)*cos(aaz));float ang=degrees(acos(clamp(dot(d,a),-1.,1.)));
    float k=(ang-40.4)/2.2;
    if(k>0.&&k<1.){vec3 rb=k<.17?vec3(.55,.35,.9):k<.34?vec3(.3,.45,.95):k<.5?vec3(.3,.8,.45):k<.67?vec3(.95,.9,.35):k<.84?vec3(1.,.6,.25):vec3(.95,.3,.3);col=mix(col,rb,bow.z*.45*sin(k*3.1416));}}
   // 굴뚝 연기: 바람에 오른쪽으로 기울며 오른다(도트 덩어리).
   if(smoke>0.){
    ${STACKS.map(([sx, sy]) => `{float h=${sy.toFixed(1)}-y;if(h>0.&&h<70.){float cx=${sx.toFixed(1)}+h*h*.012+sin(h*.12-seconds*.9)*2.;
     float wdt=1.5+h*.12,dd=abs(x-cx)/wdt;float puff=hash(vec2(floor(x/3.),floor((y+seconds*6.)/3.)));
     float a=step(dd,1.)*step(.25,puff+.5-dd*.5)*smoothstep(70.,10.,h)*smoke;col=mix(col,mix(vec3(.86,.86,.88)*ambient*1.1,cityGlow*2.+vec3(.12),night),a*.55);}}`).join('\n    ')}
   }
   float b4=bayer4(vec2(x,y));
   // 빛살: 낮게 뜬 해가 구름 사이로 내리는 빛줄기. 도트 무늬로 끊었고 천천히 돈다(구름이 해를 반쯤 가리면 더 짙다).
   if(rays>0.&&r>7.){float a=atan(dy,dx);float beam=vn1(a*6.+seconds*.015)*.6+vn1(a*15.-seconds*.02+3.)*.4;
    if(b4<(beam-.5)*3.2*exp(-r/120.)*rays)col=mix(col,sunColor+vec3(.12),.3);}
   // 도트 구름: 먼 층 → 가운데 층 → 가까운 층. 층마다 빠르기가 다르고(가까울수록 빠르다), 덩이가 천천히 생기고 흩어진다.
   col=cloudPaint(col,cloudLayer(0.,x+floor(drifts.x),y,covers.x,b4),cloudAlpha*.92,dx,.22);
   col=cloudPaint(col,cloudLayer(1.,x+floor(drifts.y),y,covers.y,b4),cloudAlpha,dx,.08);
   col=cloudPaint(col,cloudLayer(2.,x+floor(drifts.z),y-bob,covers.z,b4),cloudAlpha,dx,0.);
   // 번개: 구름 밑에서 지평선까지 꺾이며 내리친다.
   if(bolt.z>0.&&y>bolt.y&&y<HZ-4.){
    float yy=y-bolt.y,seg=floor(yy/5.),fy=fract(yy/5.);
    float off=mix((hash(vec2(seg,bolt.w))-.5)*7.,(hash(vec2(seg+1.,bolt.w))-.5)*7.,fy)+yy*.22*(hash(vec2(bolt.w,3.))-.5);
    float bd=abs(wrapd(x,bolt.x+off));
    if(bd<.8)col=vec3(.96,.94,1.);else if(bd<2.5)col=mix(col,vec3(.72,.68,1.),.4);
   }
   // 비: 구름 밑에서 지평선으로 비스듬히 내리는 먼 빗줄기 커튼.
   if(curtain>0.&&y>HZ-80.){float rc=x+drifts.y-(HZ-y)*.35;float cv=smoothstep(.42,.72,vn1(rc/48.))*smoothstep(HZ-80.,HZ-42.,y);
    float hatch=step(mod(x-y*.35+floor(seconds*16.),4.),.9);col=mix(col,cloudShade*1.05+cityGlow*.5,curtain*cv*(.16+.24*hatch*step(b4,.7)));}
   // 새 떼(맑은 낮): 날갯짓하며 지나간다.
   if(birds>0.){for(int i=0;i<6;i++){float fi=float(i);
    float bx=mod(seconds*7.+fi*9.+hash(vec2(fi,2.))*20.,W*.18)+W*.47+fi*3.,by=58.+fi*2.+hash(vec2(fi,5.))*8.+sin(seconds*.7+fi)*2.;
    float ddx=x-floor(bx),ddy=y-floor(by),flap=step(.5,fract(seconds*3.+fi*.37));
    if((ddy==0.&&abs(ddx)<=1.)||(abs(ddx)==2.&&ddy==(flap>.5?-1.:1.)))col=mix(col,vec3(.18,.2,.26),birds);}}
   col+=glowAt(uv,1.4)*(.3+fog*.55)*night;
  }else{
   vec4 base=texture2D(palette,vec2((m+.5)/256.,1./6.));
   vec4 on=texture2D(palette,vec2((m+.5)/256.,.5));
   vec4 extra=texture2D(palette,vec2((m+.5)/256.,5./6.));
   float kind=floor(base.a*255.+.5);
   vec3 light=glowAt(uv,1.)*night;
   col=base.rgb*(ambient+light*1.25);
   float level=on.a, lit=0.;
   if(kind==${K_WIN}.){
    float th=mod(g,64.),h=hash(vec2(th,m));
    // 창은 오래 켜 두었다가 끄고, 다른 창이 켜진다(묶음마다 약 47분에 한 번).
    float th2=mod(th+floor((clock+h*47.)/47.)*29.,63.)+1.;
    if(th>0.&&th2<lights*63.){
     vec3 wc=h<.55?vec3(1.,.8,.52):h<.86?vec3(.96,.92,.84):vec3(.62,.76,1.);
     if(h>.93)wc=vec3(.48,.66,1.)*(.7+.3*sin(seconds*6.+h*40.));
     lit=.25+.75*smoothstep(.05,.55,night);
     col=mix(col,wc*(.82+.18*hash(vec2(x*.13,y))),lit);
    }else col=mix(col,skyMid*.6+col*.4,.3*(1.-night*.5));
   }
   else if(kind==${K_BEACON}.)level*=step(.55,fract(seconds*.6+hash(vec2(x,1.))));
   else if(kind==${K_NEON}.)level*=.85+.15*step(.08,fract(seconds*1.7+hash(vec2(m,3.))));
   else if(kind==${K_TOWER}.)on.rgb=mix(vec3(.45,.62,1.),vec3(.85,.5,1.),.5+.5*sin(seconds*.25));
   col=mix(col,on.rgb,level);
   lit=max(lit,level);
   if(snow>0.&&g>=${TOP}.&&g<128.)col=mix(col,vec3(.9,.94,1.)*(ambient*1.05+light*.5),snow*.92);
   col=mix(col,hazeColor+light*.25,extra.r*(1.-.55*lit));
   // 지평선 아래로 내려갈수록 건물의 밑동이 안개에 묻힌다.
   if(y>HZ)col=mix(col,floorAt(x,y,bay,uv),smoothstep(HZ,H-1.,y)*(1.-.6*lit));
  }
  // 비행기: 김포 쪽으로 내려가는 길. 밤에는 불빛만.
  if(plane.z>0.){float px=wrapd(x,plane.x),py=y-plane.y;
   bool body=abs(py)<.5&&px>-5.&&px<5.;bool tail=px>3.&&px<5.&&py>-2.5&&py<0.;bool wing=abs(px)<1.5&&py>0.&&py<2.;
   if(body||tail||wing)col=mix(col,mix(vec3(.82,.84,.9),vec3(.12,.13,.2),night),plane.z);
   if(abs(px)<.6&&abs(py+1.)<.6)col=mix(col,vec3(1.,.25,.2),plane.z*step(.5,fract(seconds*1.1)));
   if(abs(px+5.)<.6&&abs(py)<.6)col=mix(col,vec3(1.,1.,.92),plane.z*night);
   col+=vec3(1.,.98,.9)*plane.z*night*.35*exp(-length(vec2(px+5.,py))/4.);
  }
  col+=vec3(.85,.88,1.)*flash*.55;
  gl_FragColor=vec4(col,1.);
 }`;

function glowTexture(data: Uint8Array, w: number, h: number): DataTexture {
  const t = new DataTexture(data, w, h, RGBAFormat, UnsignedByteType);
  t.minFilter = t.magFilter = LinearFilter; t.wrapS = RepeatWrapping; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

export class TerraceView {
  readonly mesh: Mesh;
  private readonly material: ShaderMaterial;
  private readonly map: DataTexture;
  private readonly clouds: DataTexture;
  private readonly palette: DataTexture;
  private readonly near: DataTexture;
  private readonly wide: DataTexture;
  private readonly paletteData = new Uint8Array(256 * 3 * 4);
  private weather = '';
  private bowFrom = -1e9;
  private sunAz = 0;
  private sunE = -10;
  private rain = false;
  private covers = [0.6, 0.5, 0.32, 0];
  private over = 0;
  private lastFrame = 0;
  /** 바깥의 빛(OfficeTerrace 가 골목 · 옥상 · 데크에 쓴다): 해의 방위 · 높이, 해가 구름에 가린 정도, 번개, 바람, 안개의 빛. */
  readonly light = { az: 0, e: -10, cover: 0, flash: 0, wind: 1, run: 0, haze: [0.8, 0.85, 0.9] as [number, number, number], sunColor: [1, 0.95, 0.85] as [number, number, number] };
  private n = 0;
  private clear = false;
  constructor() {
    const b = built ??= build();
    this.map = new DataTexture(b.data, VIEW_W, VIEW_H, RGFormat, UnsignedByteType);
    this.map.minFilter = this.map.magFilter = NearestFilter; this.map.generateMipmaps = false; this.map.needsUpdate = true;
    this.clouds = new DataTexture(b.clouds, VIEW_W, CLOUD_H, RGFormat, UnsignedByteType);
    this.clouds.minFilter = this.clouds.magFilter = NearestFilter; this.clouds.generateMipmaps = false; this.clouds.needsUpdate = true;
    this.palette = new DataTexture(this.paletteData, 256, 3, RGBAFormat, UnsignedByteType);
    this.palette.minFilter = this.palette.magFilter = NearestFilter; this.palette.generateMipmaps = false; this.palette.needsUpdate = true;
    this.near = glowTexture(b.near, b.nearW, b.nearH);
    this.wide = glowTexture(b.wide, b.wideW, b.wideH);
    const v2 = () => ({ value: new Vector2() }), v3 = () => ({ value: new Vector3() }), v4 = () => ({ value: new Vector4() }), f = (value: number) => ({ value });
    this.material = new ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, depthTest: false, depthWrite: false,
      uniforms: {
        viewMap: { value: this.map }, palette: { value: this.palette }, glowNear: { value: this.near }, glowWide: { value: this.wide }, cloudMap: { value: this.clouds },
        frame: { value: new Vector4(0, 0, 0.25, 1) },
        skyTop: v3(), skyMid: v3(), skyLow: v3(), cloudLit: v3(), cloudShade: v3(), cityGlow: v3(), ambient: v3(), hazeColor: v3(), sunColor: v3(), floorTop: v3(), floorDeep: v3(),
        sun: v4(), moon: v4(), plane: v4(), bolt: v4(), bow: v4(), glowLevel: v4(), meteor: v4(), covers: v4(), drifts: v3(),
        cloudAlpha: f(1), cloudTime: f(0), bob: f(0), rays: f(0), curtain: f(0),
        lights: f(0), night: f(0), dusk: f(0), seconds: f(0), stars: f(0), snow: f(0), flash: f(0), fog: f(0), clock: f(0), birds: f(0), smoke: f(1),
      },
    });
    this.mesh = new Mesh(new PlaneGeometry(2, 2), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
  }
  /** 분 · 날씨 · 달이 바뀔 때 한 번: 재질 색표와 해 · 달 · 하늘빛 · 바탕 빛을 정한다. */
  paint(tone: TerraceTone, minutes: number, month: number, weather: string, seconds: number, at = Date.now()): void {
    const u = this.material.uniforms, b = built!;
    const vec = (v: Vector3, c: readonly number[], k = 1 / 255) => v.set(c[0] * k, c[1] * k, c[2] * k);
    const n = tone.n, over = tone.over;
    const night = NIGHT_CLEAR.map((c, i) => mix3(c, NIGHT_OVER[i], over));
    const sky = tone.sky.map(hex3);
    const top = mix3(sky[0], night[0], n), mid = mix3(sky[1], night[1], n), low = mix3(sky[2], night[2], n);
    vec(u.skyTop.value, top); vec(u.skyMid.value, mid); vec(u.skyLow.value, low);
    vec(u.cloudLit.value, mix3(mix3(sky[3], sky[2], over * 0.3), [58 + over * 30, 48 + over * 18, 62 + over * 4], n));
    vec(u.cloudShade.value, mix3(mix3(sky[4], sky[1], 0.25), [18, 18, 32], n));
    // 서울의 불빛이 지평선 위 하늘과 구름 밑을 물들인다(흐리면 더).
    vec(u.cityGlow.value, [n * (54 + over * 46), n * (30 + over * 26), n * (18 + over * 10)]);
    const sp = terraceSun(minutes, month);
    this.sunAz = sp.az; this.sunE = sp.e; this.light.az = sp.az; this.light.e = sp.e; this.n = n; this.rain = tone.wet;
    this.clear = weather === 'sun' || weather === 'cloud';
    const sunSeen = cl((sp.e + 2) / 4) * (1 - over * 0.92);
    u.sun.value.set(viewColumn(sp.az), HZ - sp.e * EV, sunSeen, ss(18, 0, sp.e));
    vec(u.sunColor.value, mix3(hex3(tone.sky[6] ?? '#fff6ce'), [255, 118, 58], ss(16, 0, sp.e)).map((c) => c * 0.9));
    const phase = moonPhase(at), mp = terraceSun(minutes - phase * 1440, month);
    const moonUp = mp.e > -2 && phase > 0.06 && phase < 0.94 ? (0.35 + 0.65 * n) * (1 - over * 0.9) : 0;
    u.moon.value.set(viewColumn(mp.az), HZ - mp.e * EV, moonUp, phase);
    // 바탕 빛: 낮은 흰빛, 노을은 주황, 흐리면 잿빛, 밤은 달빛 섞인 짙은 파랑(흐린 밤은 도시 불빛이 비친 갈색).
    let amb = mix3([1, 1, 1], [1, 0.76, 0.6], tone.dusk * 0.85);
    amb = mix3(amb, [0.8, 0.83, 0.9], over * 0.5);
    amb = mix3(amb, [0.15 + moonUp * 0.06 + over * 0.05, 0.18 + moonUp * 0.07 + over * 0.03, 0.31 + moonUp * 0.09], n);
    if (tone.snow) amb = amb.map((c) => c * 1.08) as [number, number, number];
    vec(u.ambient.value, amb, 1);
    const hazeC = mix3(low, [low[0] + n * 40, low[1] + n * 22, low[2] + n * 12], 0.6);
    vec(u.hazeColor.value, hazeC);
    // 지평선 아래의 안개: 위는 지평선 빛, 아래로 갈수록 잿빛으로 조금 어둡게(물처럼 보이지 않게 파랑을 빼고, 밤은 거의 검은 남색).
    const lum = (hazeC[0] + hazeC[1] + hazeC[2]) / 3;
    vec(u.floorTop.value, mix3(hazeC, [lum, lum, lum], 0.15));
    vec(u.floorDeep.value, mix3(mix3(hazeC, [lum * 0.96, lum * 0.96, lum], 0.55).map((c) => c * 0.86), [7, 9, 22], n));
    u.night.value = n;
    u.dusk.value = tone.dusk;
    u.clock.value = minutes;
    u.stars.value = ss(0.6, 0.95, n) * (1 - over);
    // 도트 구름이 덮는 정도(먼 · 가운데 · 가까운 층 · 흐린 날의 큰 구름): 맑으면 군데군데, 흐리면 큰 구름이 더해지고, 비 · 눈이면 하늘을 거의 덮는다.
    this.covers = weather === 'rain' ? [1, 1, 1, 1] : weather === 'snow' ? [0.95, 0.95, 0.9, 0.92] : weather === 'cloud' ? [0.88, 0.85, 0.75, 0.85] : [0.6, 0.5, 0.32, 0];
    u.covers.value.set(this.covers[0], this.covers[1], this.covers[2], this.covers[3]);
    u.cloudAlpha.value = weather === 'sun' ? 0.9 : 1;
    u.curtain.value = weather === 'rain' ? 1 : 0;
    this.over = over;
    this.light.haze = hazeC.map((c) => c / 255) as [number, number, number];
    this.light.sunColor = mix3(hex3(tone.sky[6] ?? '#fff6ce'), [255, 118, 58], ss(16, 0, sp.e)).map((c) => c / 255) as [number, number, number];
    u.snow.value = tone.snow ? 1 : 0;
    u.fog.value = cl(over * 0.8 + (tone.wet ? 0.3 : 0) + (tone.snow ? 0.2 : 0));
    u.birds.value = weather === 'sun' ? 1 - ss(0.2, 0.5, n) : 0;
    // 창의 불빛: 저녁에 많고 새벽엔 적다.
    const m = ((minutes % 1440) + 1440) % 1440;
    const band = (a: number, c: number) => ss(a - 40, a + 40, m) * (1 - ss(c - 40, c + 40, m));
    u.lights.value = cl(0.06 + 0.42 * n + 0.12 * band(1020, 1380) - 0.3 * band(60, 330) + over * 0.08, 0.04, 0.75);
    // 비가 그친 뒤 해가 낮게 있으면 해 반대편에 무지개가 선다(10분).
    if (this.weather === 'rain' && weather !== 'rain' && weather !== 'snow') this.bowFrom = seconds;
    this.weather = weather;
    // 재질 색: 바탕색(알베도) · 켜진 빛 · 안개. 밤의 어둠은 바탕 빛이 정하므로 여기서 어둡게 칠하지 않는다.
    const day = new Date(at + 9 * 3_600_000).getUTCDay();
    const jjOpen = day !== 0 && m >= 690 && m < 1140;
    const shopOpen = m >= 540 && m < 1380;
    const haze = [0, 0.55, 0.38, 0.2, 0.08, 0.03];
    const signs = ss(0.15, 0.45, n), shops = shopOpen ? ss(0.12, 0.45, n) * 0.9 : 0, lamps = ss(0.15, 0.4, n);
    u.glowLevel.value.set(signs, u.lights.value * ss(0.1, 0.45, n), shops, lamps);
    const d = this.paletteData;
    for (let id = 1; id < b.mats.length; id++) {
      const mat = b.mats[id];
      let c = hex3(mat.hex);
      if (mat.kind === K_TREE) c = seasonLeaf(c, month);
      if (tone.wet) c = [c[0] * 0.8, c[1] * 0.82, c[2] * 0.9];
      let level = 0;
      if (mat.kind === K_NEON) level = signs;
      else if (mat.kind === K_BOX) level = m >= 600 ? 0.3 * ss(0.05, 0.3, n) + 0.7 * ss(0.1, 0.45, n) : 0;
      else if (mat.kind === K_SHOP) level = shops;
      else if (mat.kind === K_JJ) level = jjOpen ? 0.25 + 0.75 * ss(0.05, 0.4, n) : 0;
      else if (mat.kind === K_CROSS) level = ss(0.3, 0.6, n);
      else if (mat.kind === K_BEACON) level = 0.3 + 0.7 * ss(0.1, 0.4, n);
      else if (mat.kind === K_TOWER) level = ss(0.2, 0.5, n);
      else if (mat.kind === K_LAMP) level = lamps;
      else if (mat.kind === K_GOLD) level = Math.max((1 - over) * ss(-1, 4, sp.e) * (1 - ss(12, 28, sp.e)) * (sp.az > 200 ? 0.85 : 0.3), n * 0.55);
      const on = hex3(mat.on);
      const o = id * 4, p = (256 + id) * 4, q = (512 + id) * 4;
      d[o] = cl(c[0], 0, 255); d[o + 1] = cl(c[1], 0, 255); d[o + 2] = cl(c[2], 0, 255); d[o + 3] = mat.kind;
      d[p] = on[0]; d[p + 1] = on[1]; d[p + 2] = on[2]; d[p + 3] = Math.round(cl(level) * 255);
      d[q] = Math.round(cl(haze[mat.layer] * (1 + over * 0.7) + (tone.wet || tone.snow ? haze[mat.layer] * 0.4 : 0)) * 255);
    }
    this.palette.needsUpdate = true;
  }
  /**
   * 그리는 장마다: 보는 방향과 흐르는 것들(구름 · 비행기 · 번개 · 무지개 · 별똥별).
   * horizon: 지평선이 화면의 어디에 오나(0 = 아래 끝, 1 = 위 끝). span: 화면 높이에 그림이 몇 배(SPAN 줄 단위) 들어가나.
   */
  frame(offsetX: number, horizon: number, repeatX: number, span: number, seconds: number, reduce = false): void {
    const u = this.material.uniforms;
    u.frame.value.set(offsetX, 1 - HZ / SPAN - horizon * span, repeatX, span);
    u.seconds.value = seconds % 600;
    // 구름: 바람은 돌풍처럼 세졌다 약해지고, 층마다 빠르기가 다르다. 덩이의 모양은 53초쯤마다 천천히 바뀐다.
    const run = windRun(seconds) * (this.weather === 'rain' ? 4.6 : 2.6), bob = reduce ? 0 : Math.round(Math.sin(seconds * 0.05) * 1.5);
    const drifts = LAYER_SPEED.map((k) => (run * k) % VIEW_W);
    u.drifts.value.set(drifts[0], drifts[1], drifts[2]);
    u.cloudTime.value = seconds / 53;
    u.bob.value = bob;
    this.light.wind = windNow(seconds);
    this.light.run = run;
    // 해가 구름에 가렸나: 해 둘레 다섯 점을 셰이더와 같은 규칙으로 본다. 천천히 따라가 빛이 깜빡이지 않게.
    const sx = Math.floor(viewColumn(this.sunAz)), sy = Math.floor(HZ - this.sunE * EV);
    let hit = 0;
    if (this.sunE > -1) for (const [ox, oy] of [[0, 0], [-4, 0], [4, 0], [0, -4], [0, 4]]) if (this.cloudAt(sx + ox, sy + oy, drifts, bob, seconds / 53)) hit++;
    const dt = Math.max(0, Math.min(0.5, seconds - this.lastFrame));
    this.lastFrame = seconds;
    this.light.cover += (hit / 5 - this.light.cover) * Math.min(1, dt * 1.6);
    // 빛살: 낮게 뜬 해, 맑거나 구름 조금 — 구름이 해를 반쯤 가리면 더 짙다.
    u.rays.value = this.clear && !reduce ? (1 - this.over) * ss(30, 3, this.sunE) * ss(-1, 2, this.sunE) * (0.45 + 0.9 * Math.min(this.light.cover, 1 - this.light.cover) * 2) : 0;
    // 비행기: 75초마다 남서쪽 하늘에서 김포 쪽(서쪽)으로 내려간다. 비 · 눈이 오면 구름에 가려 안 보인다.
    const cycle = seconds % 75;
    if (this.clear && !reduce && cycle < 46) { const t = cycle / 46; u.plane.value.set(viewColumn(196 + t * 84), 62 + t * 26, Math.min(1, t * 8, (1 - t) * 8), 0); }
    else u.plane.value.set(0, 0, 0, 0);
    // 별똥별: 맑은 밤, 40초에 한 번쯤 어딘가에.
    const mk = Math.floor(seconds / 40), mr = Math.abs(Math.sin(mk * 78.233) * 43758.5453) % 1, mAge = seconds - mk * 40 - mr * 30;
    if (this.weather === 'sun' && this.n > 0.7 && !reduce && mAge > 0 && mAge < 0.7) {
      u.meteor.value.set(viewColumn(mr * 360) + mAge * 60, 20 + mr * 40 + mAge * 30, 1 - mAge / 0.7, 14 + mr * 10);
    } else u.meteor.value.set(0, 0, 0, 0);
    // 번개: 비 오는 날 저녁 · 밤에 가끔 친다.
    let flash = 0, boltSeen = 0, bx = 0, by = 0, key = 0;
    if (this.rain && !reduce && this.n > 0.25) {
      key = Math.floor(seconds / 9);
      const r = Math.abs(Math.sin(key * 12.9898) * 43758.5453) % 1, at = key * 9 + r * 5;
      if (r < 0.45 && seconds >= at) { const age = seconds - at; flash = Math.exp(-age * 7) * 0.9; boltSeen = age < 0.25 ? 1 : 0; bx = viewColumn(180 + r * 160); by = 12 + r * 30; }
    }
    u.flash.value = flash; u.bolt.value.set(bx, by, boltSeen, key);
    this.light.flash = flash;
    // 무지개: 해 반대편, 해의 높이가 1~40° 일 때만
    const age = seconds - this.bowFrom;
    const strength = age >= 0 && age < 600 ? Math.min(1, age / 20) * (1 - age / 600) : 0;
    u.bow.value.set((this.sunAz + 180) % 360, -this.sunE, strength * (this.sunE > 1 && this.sunE < 40 ? 1 : 0), 0);
    u.smoke.value = reduce ? 0.6 : 1;
  }
  /** 그림의 한 칸(x, y)이 지금 구름에 덮였나(몸통 · 그늘 · 테만). 해가 가렸는지 볼 때 쓴다. */
  private cloudAt(x: number, y: number, drifts: number[], bob: number, time: number): boolean {
    const c = built!.clouds;
    for (let L = 0; L < 3; L++) {
      const cx = x + Math.floor(drifts[L]), cy = y - (L === 2 ? bob : 0);
      if (cy < 0 || cy >= CLOUD_H) continue;
      const k = (cy * VIEW_W + ((cx % VIEW_W) + VIEW_W) % VIEW_W) * 2, v = c[k] | (c[k + 1] << 8), bits = (v >> (5 * L)) & 31;
      if ((bits & 7) < 3) continue;
      const cover = L === 2 && v >> 15 ? this.covers[3] : this.covers[L];
      if ((bits >> 3) + 0.5 >= (1 - cloudPresence(L, cx, time, cover)) * 4.2) return true;
    }
    return false;
  }
  /** 날씨 창에서 고르지 않아도 무지개를 볼 수 있게: 미리보기 · 시험용. */
  showRainbow(seconds: number): void { this.bowFrom = seconds; }
  dispose(): void {
    this.map.dispose(); this.clouds.dispose(); this.palette.dispose(); this.near.dispose(); this.wide.dispose(); this.material.dispose(); this.mesh.geometry.dispose();
  }
}

/** 풍경 그림(점검용): 크기 · 바이트(재질 번호 + 도트 구름 + 불빛 번짐 둘) · 재질의 수. */
export function terraceViewStats(): { width: number; height: number; bytes: number; materials: number } {
  const b = built ??= build();
  return { width: VIEW_W, height: VIEW_H, bytes: b.data.length + b.clouds.length + b.near.length + b.wide.length, materials: b.mats.length };
}
