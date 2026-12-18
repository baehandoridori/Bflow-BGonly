/**
 * 테라스 너머의 실제 풍경 — 서교동 와우산로23길, MK크리에이티브 건물 테라스에서 둘러본 360° 그림.
 *
 * 방향: 테라스는 길 건너 짱주먹밥 쪽(서남서, 약 243°)을 본다. 사무실의 세계에서 +z(난간 쪽)가 243°, -z 가 63°,
 * +x 가 153°, -x 가 333° 다. 그래서 시점 0(카메라가 북쪽 = -z 를 봄)은 동북동 — 북한산 · 인왕산 · 남산타워,
 * 시점 1(-x)은 북북서 — 상암 DMC · 하늘공원, 시점 2(+z)는 길 건너 짱주먹밥 줄과 그 너머 합정 · 당인리 · 목동,
 * 시점 3(+x)은 남남동 — 홍문관 · 와우산 · 여의도 · 관악산이다. 방위는 카카오맵 위치로 셌다(가까운 것은 ±10° 남짓).
 *
 * 메모리: 풍경은 '재질 번호' 한 장(2560×300, 한 칸 2바이트 — 약 1.5MB)으로 처음 한 번만 그린다. 시각 · 날씨 · 계절은
 * 재질 256개의 색표(2KB)만 바꾸고, 하늘 · 구름 · 해 · 달 · 별 · 무지개 · 비행기 · 번개 · 창의 불빛은 그리는 장마다
 * 셰이더가 계산한다. 예전 그림(2560×300 캔버스 + 그 GPU 사본 + 그리는 판들, 약 8MB)보다 가볍고 매분 다시 그리지 않는다.
 */
import { DataTexture, Mesh, NearestFilter, PlaneGeometry, RGBAFormat, RGFormat, ShaderMaterial, UnsignedByteType, Vector3, Vector4 } from 'three';
import type { TerraceTone } from './terraceSky.js';

export const VIEW_W = 2560;
export const VIEW_H = 300;
/** 지평선(먼 도시의 밑동)의 줄. */
const HZ = 150;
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

type Built = { data: Uint8Array; mats: Mat[] };
let built: Built | null = null;

function textPixels(text: string, size: number, vertical: boolean): { pts: number[]; w: number; h: number } {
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
  const NEAR = ['#b06a52', '#c48a6c', '#9a6151', '#d4c6b2', '#c9bba6', '#a8a39e'].map((h) => mk(h, 4));
  const NEARWIN = mk('#4f586c', 4, K_WIN);
  const ROOF_G = mk('#5f9672', 4), ROOF_C = mk('#8f9399', 4), PARA = mk('#cbc5ba', 4), TANK_B = mk('#3f77b9', 4), TANK_Y = mk('#d9ae48', 4);
  const OKTAP = mk('#e1dacd', 4), DOOR_G = mk('#4f9a6a', 4), AC = mk('#cfcac0', 4), POT = mk('#b06a48', 4), LEAF4 = mk('#4f7a52', 4, K_TREE);
  const LAUNDRY = ['#e85d75', '#f2f2f2', '#4b7bd6', '#f2c14e'].map((h) => mk(h, 4));
  // 길 건너 줄(와우산로23길 서쪽) — 로드뷰에서 본 건물들
  const GREY5 = mk('#c7c3bc', 5), GRAF = ['#e2577d', '#4aa3d8', '#f0c445', '#7a5cc8'].map((h) => mk(h, 5));
  const BRICK = mk('#cdb48e', 5), BRICK_D = mk('#b49a75', 5), BEIGE = mk('#d8c9a8', 5), BEIGE_D = mk('#c2b290', 5);
  const BILL = mk('#efe6e8', 5, K_BOX, '#fff7f2'), BILL_P = mk('#e8b9c4', 5, K_BOX, '#ffd2dc'), BILL_D = mk('#8a6f78', 5), BILL_T = mk('#5b4a7a', 5);
  const WIN5 = mk('#4b5368', 5, K_WIN), FRAME5 = mk('#3b3e48', 5);
  const ZGLASS = mk('#6f93bd', 5, K_WIN), ZGLASS_D = mk('#4f6f99', 5), ZWIN = mk('#557aa6', 5, K_WIN), ZMULL = mk('#5a6070', 5), ZBAND = mk('#e3e6ea', 5, K_SHOP, '#fff6e8');
  const ZORANGE = mk('#f08a3c', 5), ZYELLOW = mk('#f2cf3d', 5), ZTEXT = mk('#3a3a44', 5);
  const PILA = mk('#f1eff4', 5, K_BOX, '#ffffff'), PILA_T = mk('#7b55c9', 5);
  const STONE = mk('#a9a6a0', 5), STONE_D = mk('#8f8c88', 5);
  const SHOP_W = mk('#f3f1ea', 5, K_SHOP, '#fff3da'), SHOP_B = mk('#2f62c5', 5, K_SHOP, '#5d93ff'), SHOP_R = mk('#d33a32', 5, K_SHOP, '#ff5548'), SHOP_Y = mk('#f2c33a', 5, K_SHOP, '#ffd75a');
  const JJ_BG = mk('#f1e6cf', 5, K_JJ, '#fff6dc'), JJ_TX = mk('#b8352a', 5, K_JJ, '#e8332a');
  const KIM_TX = mk('#2b2b33', 5), TSU_BG = mk('#d8d2c4', 5, K_SHOP, '#ffe9c2');
  const SCREEN = mk('#d8473f', 5, K_NEON, '#ff5a4a'), BUFFET = mk('#f0c13c', 5, K_BOX, '#ffd95c');
  const TREE5 = mk('#4c7a4e', 5, K_TREE), TREE5B = mk('#3c6342', 5, K_TREE), STAIR = mk('#3f8f6a', 5);
  const POLE = mk('#4a4c56', 5), WIRE = mk('#2c2e36', 5), TRANS = mk('#7d8088', 5), LAMP5 = mk('#d6d6cc', 5, K_LAMP, '#ffd99a');
  const WALK = mk('#a9a6a3', 5), ROAD = mk('#9c5c58', 5), ROAD_Y = mk('#e3b743', 5);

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

  // ── 가까운 도시(수백 m): 낮은 건물 · 교회 십자가 · 옥상 간판 ──
  for (let x = 0; x < VIEW_W;) {
    const a = FROM + x / DEG;
    const w = 8 + Math.floor(rnd() * 18);
    const top = Math.round(HZ - (5 + rnd() * 13 + bump(a, 70, 14) * rnd() * 10 + bump(a, 12, 16) * rnd() * 12));
    const m = MID[Math.floor(rnd() * MID.length)];
    for (let i = 0; i < w; i++) col(x + i, top, VIEW_H, i === w - 1 ? MIDROOF : m, TOP);
    windows(x + 2, w - 3, top + 3, VIEW_H, MIDWIN, 2, 2, 2, 2, 0.75);
    if (rnd() < 0.35) box(x + 2 + Math.floor(rnd() * (w - 6)), top - 3, 4, 3, MIDROOF, TOP);
    if (rnd() < 0.08) { const cx = x + Math.floor(w / 2); for (let y = top - 9; y < top; y++) put(cx, y, CROSS); for (let i = -2; i <= 2; i++) put(cx + i, top - 7, CROSS); }
    if (rnd() < 0.06) box(x + 1, top + 4, 2, 5, rnd() < 0.5 ? NEON3P : NEON3B);
    x += w;
  }
  // 와우산(홍대 뒷산)
  for (let x = X(92); x < X(118); x++) { const a = FROM + x / DEG, h = bump(a, 104, 13) * 18 + 2 * vn(x / 5, 512, 9); col(x, HZ - h, HZ + 10, WAWOO, TOP); }

  // ── 우리 쪽 옥상들(길 건너 줄이 없는 방향): 내려다보이는 초록 방수 페인트 · 물탱크 · 옥탑방 · 빨래 ──
  const roofs = (from: number, to: number) => {
    for (let x = X(from); x < X(to);) {
      const w = 30 + Math.floor(rnd() * 46), top = HZ + 4 + Math.floor(rnd() * 16);
      const wall = NEAR[Math.floor(rnd() * NEAR.length)], roof = rnd() < 0.6 ? ROOF_G : ROOF_C, deep = 3 + Math.floor(rnd() * 4);
      for (let i = 0; i < w; i++) { put(x + i, top - 1, PARA, 0, TOP); for (let y = top; y < top + deep; y++) put(x + i, y, roof, 0, y === top ? TOP : 0); put(x + i, top + deep, PARA); col(x + i, top + deep + 1, VIEW_H, wall); }
      windows(x + 3, w - 6, top + deep + 5, VIEW_H, NEARWIN, 5, 6, 5, 5, 0.85);
      const r = rnd();
      if (r < 0.35) { const tx = x + 4 + Math.floor(rnd() * (w - 14)); box(tx, top - 8, 8, 8, rnd() < 0.6 ? TANK_B : TANK_Y, TOP); }
      else if (r < 0.6) { const ox = x + 3 + Math.floor(rnd() * (w - 20)); box(ox, top - 11, 16, 11, OKTAP, TOP); box(ox + 3, top - 8, 4, 8, DOOR_G); put(ox + 10, top - 7, NEARWIN, lit()); put(ox + 11, top - 7, NEARWIN, lit()); }
      if (rnd() < 0.45) box(x + w - 10, top - 4, 6, 4, AC, TOP);
      if (rnd() < 0.3) { const lx = x + 6 + Math.floor(rnd() * (w - 18)); for (let i = 0; i < 10; i++) put(lx + i, top - 7, POLE); for (let k = 0; k < 4; k++) box(lx + 1 + k * 2 + (k > 1 ? 1 : 0), top - 6, 2, 3, LAUNDRY[k]); }
      if (rnd() < 0.3) { const px = x + 2 + Math.floor(rnd() * (w - 6)); box(px, top - 3, 3, 3, POT); box(px - 1, top - 6, 5, 3, LEAF4); }
      x += w + 1;
    }
  };
  roofs(300, 358); roofs(358, 418); roofs(130, 196);
  // 홍대 정문의 홍문관: 두 동을 위층이 잇는 큰 문
  { const x0 = X(119), x1 = X(131), w = x1 - x0, top = 86, gate = Math.round(w * 0.34);
    for (let i = 0; i < w; i++) {
      const inGate = i > gate && i < w - gate;
      col(x0 + i, top, inGate ? top + 30 : VIEW_H, i % 9 === 4 ? HONG_E : HONG, TOP);
      if (!inGate) for (let y = top + 4; y < VIEW_H; y += 5) if (i % 3 !== 0) put(x0 + i, y, HONG_D, lit());
    }
    for (let i = gate + 1; i < w - gate; i++) for (let y = top + 3; y < top + 28; y += 4) if (i % 3) put(x0 + i, y, HONG_D, lit());
    put(x0 + Math.floor(w / 2), top - 1, BEACON); }

  // ── 길 건너 줄(196°~300°): 그라피티 건물 · 큰 광고판 건물과 뒤의 베이지 탑 · 골목 · zimo HAIR 건물(짱주먹밥) · 홍대 SMART 건물 ──
  // 실제로는 길 건너 1층이 난간 아래로 숨지만, 짱주먹밥 간판까지 난간 위로 보이게 층을 낮게 눌러 그린다(난간은 대략 165줄).
  const ROOF = 100, FL = 12, GROUND = ROOF + FL * 4, WALK_Y = GROUND + 16;
  // 골목 사이로 보이는 거리 바닥
  for (let x = X(196); x < X(300); x++) { col(x, WALK_Y, WALK_Y + 7, WALK); col(x, WALK_Y + 7, VIEW_H, ROAD); put(x, WALK_Y + 9, ROAD_Y); }
  // A. 그라피티가 그려진 3층 건물
  { const x0 = X(196), w = X(209) - x0, top = ROOF + FL * 2;
    for (let i = 0; i < w; i++) col(x0 + i, top, WALK_Y, GREY5, TOP);
    for (let k = 0; k < 70; k++) { const gx = x0 + 3 + Math.floor(rnd() * (w - 10)), gy = top + 4 + Math.floor(rnd() * 28); box(gx, gy, 2 + Math.floor(rnd() * 6), 1 + Math.floor(rnd() * 2), GRAF[k % 4]); }
    windows(x0 + 4, w - 8, top + 3, GROUND, WIN5, 6, 6, 6, FL - 6, 0.9);
    const t = text(X(207), top + 1, '한식뷔페', 7, BUFFET, true); box(X(207) - 1, top, t.w + 2, 1, BUFFET); }
  // B2. 뒤의 8층 베이지 건물(위로 솟음)
  { const x0 = X(218), w = X(231) - x0, top = ROOF - 30;
    for (let i = 0; i < w; i++) col(x0 + i, top, ROOF + 10, i > w - 5 ? BEIGE_D : BEIGE, TOP);
    windows(x0 + 4, w - 10, top + 4, ROOF + 8, WIN5, 3, 3, 6, 5, 0.9); }
  // B. 광고판이 붙은 5층 벽돌 건물
  { const x0 = X(209), w = X(227) - x0, top = ROOF;
    for (let i = 0; i < w; i++) for (let y = top; y < WALK_Y; y++) put(x0 + i, y, (y - top) % 3 === 2 ? BRICK_D : BRICK, 0, y === top ? TOP : 0);
    const bw = Math.round(w * 0.55);
    const b0 = top + 4, b1 = GROUND - 6;
    for (let i = 0; i < bw; i++) for (let y = b0; y < b1; y++) put(x0 + 2 + i, y, i < 2 || i > bw - 3 ? BILL_D : y < b0 + (b1 - b0) * 0.55 ? BILL_P : BILL);
    // 광고판: 사람 실루엣과 글줄만(실제 광고는 옮기지 않는다)
    { const cx = x0 + 2 + Math.round(bw * 0.34), cy = b0 + 10;
      for (let j = -6; j <= 6; j++) { const hw = Math.round(Math.sqrt(Math.max(0, 36 - j * j)) * 0.8); for (let i = -hw; i <= hw; i++) put(cx + i, cy + j, BILL_D); }
      for (let j = 7; j < b1 - cy; j++) { const hw = Math.min(13, 4 + Math.round((j - 7) * 0.7)); for (let i = -hw; i <= hw; i++) put(cx + i, cy + j, BILL_D); }
      for (let k = 0; k < 4; k++) box(x0 + 6 + Math.round(bw * 0.6), b0 + 8 + k * 5, Math.round(bw * 0.3) - (k % 2) * 6, 2, BILL_T); }
    windows(x0 + bw + 6, w - bw - 8, top + 5, GROUND, WIN5, 4, 4, 6, FL - 4, 1);
    box(x0 + w - 12, top - 6, 9, 6, ROOF_C, TOP); }
  // C. 골목: 나무 · 초록 계단 · 스크린야구 간판
  { const x0 = X(227), x1 = X(235);
    for (let x = x0; x < x1; x++) for (let y = WALK_Y - 4; y < WALK_Y + 3; y++) if ((y + x) % 3 === 0) put(x, y, STAIR);
    for (let k = 0; k < 220; k++) { const u = rnd(), v = rnd(); const tx = x0 + Math.round(u * (x1 - x0)), ty = ROOF + 14 + Math.round(v * (WALK_Y - ROOF - 18)); if (Math.abs(u - 0.5) < 0.45) { put(tx, ty, rnd() < 0.5 ? TREE5 : TREE5B, 0, TOP); put(tx + 1, ty, TREE5B); } }
    const sx = X(232.6); box(sx - 1, ROOF + 12, 10, 42, POLE); text(sx, ROOF + 13, '스크린야구', 7, SCREEN, true); }
  // D. zimo HAIR 건물(5층): 맨 위 파란 유리 · 4층 주황 · 노랑 띠 · 2~3층 큰 유리창 · 1층 김家네 · 짱주먹밥 · つける
  { const x0 = X(235), w = X(262) - x0;
    // 창은 칸마다 한 번에 켜지고 꺼진다(유리 한 장 = 불빛 하나).
    const pane = Array.from({ length: 64 }, lit);
    for (let i = 0; i < w; i++) {
      for (let y = ROOF; y < ROOF + FL; y++) put(x0 + i, y, i % 14 === 0 || y === ROOF + FL - 1 ? ZMULL : (y - ROOF) < 3 ? ZGLASS_D : ZGLASS, (y - ROOF) < 3 ? 0 : pane[40 + Math.floor(i / 14) % 24], y === ROOF ? TOP : 0);
      for (let y = ROOF + FL; y < ROOF + FL * 2; y++) put(x0 + i, y, y === ROOF + FL * 2 - 1 ? ZMULL : ZBAND);
      for (let y = ROOF + FL * 2; y < GROUND; y++) {
        const r = (y - ROOF - FL * 2) % FL, f = Math.floor((y - ROOF - FL * 2) / FL);
        put(x0 + i, y, r < 2 || i % 22 < 2 ? FRAME5 : ZWIN, pane[(Math.floor(i / 22) * 2 + f) % 40]);
      }
      for (let y = GROUND; y < WALK_Y; y++) put(x0 + i, y, FRAME5);
    }
    // 4층 띠의 주황 · 노랑 곡선과 글자
    for (let i = 0; i < 46; i++) { const t = i / 45; put(x0 + 8 + i, ROOF + FL + 10 - Math.round(Math.sin(t * Math.PI) * 6), ZYELLOW); put(x0 + w - 54 + i, ROOF + FL + 9 - Math.round(Math.sin(t * Math.PI) * 6), ZORANGE); put(x0 + w - 54 + i, ROOF + FL + 10 - Math.round(Math.sin(t * Math.PI) * 6), ZORANGE); }
    text(x0 + 62, ROOF + FL + 1, 'zimo HAIR', 9, ZTEXT);
    // 맨 위층 오른쪽의 필라테스 현수막
    box(x0 + w - 50, ROOF + 2, 44, 9, PILA); text(x0 + w - 47, ROOF + 2, 'PILATES', 7, PILA_T);
    // 1층: 김家네(왼쪽) · 짱주먹밥(가운데) · つける(오른쪽)
    box(x0 + 4, GROUND + 2, 44, 12, SHOP_W); text(x0 + 8, GROUND + 2, '김家네', 10, KIM_TX);
    const jx = X(243.2), jw = 58;
    box(jx, GROUND + 1, jw, 14, JJ_BG); text(jx + 3, GROUND + 1, '짱주먹밥', 11, JJ_TX);
    box(X(253.5), GROUND + 2, 40, 12, TSU_BG); text(X(253.5) + 3, GROUND + 2, 'つける', 10, KIM_TX);
    // 옥상: 물탱크 · 실외기
    box(x0 + 12, ROOF - 8, 9, 8, TANK_B, TOP); box(x0 + 30, ROOF - 4, 7, 4, AC, TOP); box(x0 + 40, ROOF - 4, 7, 4, AC, TOP); }
  // E. 홍대 SMART 건물(4층, 회색 돌)과 1층 가게들
  { const x0 = X(262), w = X(300) - x0, top = ROOF + FL;
    for (let i = 0; i < w; i++) col(x0 + i, top, WALK_Y, i % 30 < 2 ? STONE_D : STONE, TOP);
    windows(x0 + 5, w - 10, top + 3, GROUND, WIN5, 9, 7, 7, FL - 7, 0.95);
    box(x0 + 3, GROUND + 2, 70, 12, SHOP_W); text(x0 + 5, GROUND + 2, '홍대 SMART', 10, SHOP_B);
    box(x0 + 76, GROUND + 2, 54, 12, SHOP_B); text(x0 + 79, GROUND + 2, '홍대실가게', 9, SHOP_W);
    box(x0 + 134, GROUND + 1, 50, 14, SHOP_R); text(x0 + 137, GROUND + 2, '복권판매', 9, SHOP_Y);
    box(x0 + 20, top - 6, 30, 6, ROOF_C, TOP); }
  // 전봇대 · 가로등 · 늘어진 전선
  const poles = [X(226.4), X(261.6), X(292)];
  for (const px of poles) {
    for (let y = ROOF - 14; y < WALK_Y + 2; y++) { put(px, y, POLE); put(px + 1, y, POLE); }
    for (let i = -6; i <= 7; i++) { put(px + i, ROOF - 11, POLE); put(px + i, ROOF - 5, POLE); }
    box(px - 4, ROOF + 2, 3, 6, TRANS); box(px + 2, ROOF + 26, 8, 2, POLE); box(px + 8, ROOF + 28, 4, 2, LAMP5);
  }
  const wire = (x0: number, x1: number, y0: number, sag: number) => { for (let x = x0; x <= x1; x++) { const u = (x - x0) / (x1 - x0); put(x, y0 + Math.round(sag * 4 * u * (1 - u)), WIRE); } };
  for (const [a, b] of [[X(196), poles[0]], [poles[0], poles[1]], [poles[1], poles[2]], [poles[2], X(300)]] as const) {
    wire(a, b, ROOF - 11, 9); wire(a, b, ROOF - 9, 13); wire(a, b, ROOF - 5, 7);
  }
  return { data, mats };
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
const mix3 = (a: number[], b: number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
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

const VERTEX = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,.9999,1.);}';
const FRAGMENT = `
 uniform sampler2D viewMap;
 uniform sampler2D palette;
 uniform vec4 frame;
 uniform vec3 skyTop,skyMid,skyLow,cloudLit,cloudShade,cityGlow;
 uniform vec4 sun,moon,plane,bolt,bow;
 uniform vec3 sunColor;
 uniform float lights,night,cover,drift,seconds,stars,snow,wet,flash;
 varying vec2 vUv;
 const float W=${VIEW_W}.,H=${VIEW_H}.,HZ=${HZ}.;
 float hash(vec2 p){vec3 k=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));k+=dot(k,k.yzx+33.33);return fract((k.x+k.y)*k.z);}
 float vnoise(vec2 p,float per){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
  float a=hash(vec2(mod(i.x,per),i.y)),b=hash(vec2(mod(i.x+1.,per),i.y)),c=hash(vec2(mod(i.x,per),i.y+1.)),d=hash(vec2(mod(i.x+1.,per),i.y+1.));
  return mix(mix(a,b,u.x),mix(c,d,u.x),u.y);}
 float wrapd(float a,float b){float d=a-b;return d-W*floor(d/W+.5);}
 vec3 skyAt(float y){float t=clamp(y/(HZ+8.),0.,1.);vec3 c=t<.55?mix(skyTop,skyMid,t/.55):mix(skyMid,skyLow,(t-.55)/.45);
  return c+cityGlow*exp(-max(0.,HZ-y)/22.);}
 void main(){
  float u=frame.x+vUv.x*frame.z, v=frame.y+vUv.y*frame.w;
  float x=floor(fract(u)*W), y=floor(clamp((1.-v)*H,0.,H-1.));
  vec2 s=floor(texture2D(viewMap,vec2((x+.5)/W,(y+.5)/H)).rg*255.+.5);
  float m=s.x, g=s.y;
  vec3 col;
  if(m<.5){
   col=skyAt(y);
   // 별(맑은 밤)
   float st=hash(vec2(x,y)*1.37);
   if(stars>0.&&st>.9965&&y<HZ-14.)col+=vec3(.9,.92,1.)*stars*(.45+.55*sin(seconds*2.+st*90.))*smoothstep(.9965,1.,st)*2.2;
   // 해
   float dx=wrapd(x,sun.x),dy=y-sun.y,r=length(vec2(dx,dy));
   col+=sunColor*sun.z*(.55*exp(-r/34.)+.35*exp(-r/9.));
   if(r<5.5)col=mix(col,sunColor+vec3(.25),sun.z*step(r,5.));
   // 달
   float mdx=wrapd(x,moon.x),mdy=y-moon.y;
   if(length(vec2(mdx,mdy))<4.3){float lx=mdx/4.3,edge=sqrt(max(0.,1.-(mdy/4.3)*(mdy/4.3))),c=cos(moon.w*6.2832);
    float lit=moon.w<.5?step(edge*c,lx):step(lx,-edge*c);
    col=mix(col,mix(col*1.05,vec3(1.,.97,.86),lit),moon.z);}
   col+=vec3(.6,.62,.7)*moon.z*.18*exp(-length(vec2(mdx,mdy))/18.);
   // 무지개: 해 반대편 42° 둘레
   if(bow.z>0.){float az=radians(${FROM}.+x*360./W),el=radians((HZ-y)/${EV}.);
    vec3 d=vec3(cos(el)*sin(az),sin(el),cos(el)*cos(az));float aaz=radians(bow.x),ael=radians(bow.y);
    vec3 a=vec3(cos(ael)*sin(aaz),sin(ael),cos(ael)*cos(aaz));float ang=degrees(acos(clamp(dot(d,a),-1.,1.)));
    float k=(ang-40.4)/2.2;
    if(k>0.&&k<1.){vec3 rb=k<.17?vec3(.55,.35,.9):k<.34?vec3(.3,.45,.95):k<.5?vec3(.3,.8,.45):k<.67?vec3(.95,.9,.35):k<.84?vec3(1.,.6,.25):vec3(.95,.3,.3);col=mix(col,rb,bow.z*.45*sin(k*3.1416));}}
   // 구름: 옆으로 천천히 흐른다
   float n=vnoise(vec2((x+drift)/64.,y/20.),40.)*.55+vnoise(vec2((x+drift*1.3)/24.,y/9.),106.67)*.3+vnoise(vec2((x+drift*1.6)/12.,y/5.),213.33)*.15;
   n*=.55+.45*smoothstep(0.,22.,y);n*=1.-.55*smoothstep(80.,HZ,y);
   float th=1.-cover*.62-.1,dens=smoothstep(th,th+.12,n);
   if(dens>0.){float top=smoothstep(th+.18,th+.02,vnoise(vec2((x+drift)/64.,(y-2.)/20.),40.)*.55+.2);
    vec3 cc=mix(cloudShade,cloudLit,clamp(.35+top*.65,0.,1.));cc+=sunColor*sun.z*.25*exp(-abs(dx)/80.);col=mix(col,cc,dens);}
   // 번개 줄기
   if(bolt.z>0.){float bx=bolt.x+6.*(vnoise(vec2(y/7.,bolt.w),1000.)-.5)*2.;if(abs(x-bx)<.7&&y>bolt.y&&y<HZ-8.)col=mix(col,vec3(.92,.94,1.),bolt.z);}
  }else{
   vec4 base=texture2D(palette,vec2((m+.5)/256.,.25));
   vec4 on=texture2D(palette,vec2((m+.5)/256.,.75));
   float kind=floor(base.a*255.+.5);
   col=base.rgb;
   float level=on.a;
   if(kind==${K_WIN}.){float th=mod(g,64.);if(th<lights*63.){float h=hash(vec2(th,m));col=h<.55?vec3(1.,.83,.56):h<.85?vec3(.95,.92,.84):vec3(.72,.84,1.);col*=.82;}}
   else if(kind==${K_BEACON}.)level*=step(.55,fract(seconds*.6+hash(vec2(x,1.))));
   else if(kind==${K_NEON}.)level*=.85+.15*step(.08,fract(seconds*1.7+hash(vec2(m,3.))));
   col=mix(col,on.rgb,level);
   if(snow>0.&&g>=${TOP}.&&g<128.)col=mix(col,vec3(.9,.94,1.)*(1.-night*.45),snow*.92);
  }
  // 비행기: 김포 쪽으로 내려가는 길
  if(plane.z>0.){float px=wrapd(x,plane.x),py=y-plane.y;
   bool body=abs(py)<.5&&px>-5.&&px<5.;bool tail=px>3.&&px<5.&&py>-2.5&&py<0.;bool wing=abs(px)<1.5&&py>0.&&py<2.;
   if(body||tail||wing)col=mix(col,mix(vec3(.82,.84,.9),vec3(.18,.2,.28),night),plane.z);
   if(abs(px)<.6&&abs(py+1.)<.6)col=mix(col,vec3(1.,.25,.2),plane.z*step(.5,fract(seconds*1.1)));
   if(abs(px+5.)<.6&&abs(py)<.6)col=mix(col,vec3(1.,1.,.92),plane.z*night);
   col+=vec3(1.,.98,.9)*plane.z*night*.35*exp(-length(vec2(px+5.,py))/4.);
  }
  col=mix(col,col*vec3(.8,.84,.92),wet*.25);
  col+=vec3(.85,.88,1.)*flash*.55;
  gl_FragColor=vec4(col,1.);
 }`;

export class TerraceView {
  readonly mesh: Mesh;
  private readonly material: ShaderMaterial;
  private readonly map: DataTexture;
  private readonly palette: DataTexture;
  private readonly paletteData = new Uint8Array(256 * 2 * 4);
  private weather = '';
  private bowFrom = -1e9;
  private sunAz = 0;
  private sunE = -10;
  private rain = false;
  private n = 0;
  constructor() {
    const b = built ??= build();
    this.map = new DataTexture(b.data, VIEW_W, VIEW_H, RGFormat, UnsignedByteType);
    this.map.minFilter = this.map.magFilter = NearestFilter; this.map.generateMipmaps = false; this.map.needsUpdate = true;
    this.palette = new DataTexture(this.paletteData, 256, 2, RGBAFormat, UnsignedByteType);
    this.palette.minFilter = this.palette.magFilter = NearestFilter; this.palette.generateMipmaps = false; this.palette.needsUpdate = true;
    this.material = new ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, depthTest: false, depthWrite: false,
      uniforms: {
        viewMap: { value: this.map }, palette: { value: this.palette }, frame: { value: new Vector4(0, 0, 0.25, 1) },
        skyTop: { value: new Vector3() }, skyMid: { value: new Vector3() }, skyLow: { value: new Vector3() },
        cloudLit: { value: new Vector3() }, cloudShade: { value: new Vector3() }, cityGlow: { value: new Vector3() },
        sun: { value: new Vector4() }, moon: { value: new Vector4() }, plane: { value: new Vector4() }, bolt: { value: new Vector4() }, bow: { value: new Vector4() },
        sunColor: { value: new Vector3() },
        lights: { value: 0 }, night: { value: 0 }, cover: { value: 0.2 }, drift: { value: 0 }, seconds: { value: 0 }, stars: { value: 0 },
        snow: { value: 0 }, wet: { value: 0 }, flash: { value: 0 },
      },
    });
    this.mesh = new Mesh(new PlaneGeometry(2, 2), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
  }
  /** 분 · 날씨 · 달이 바뀔 때 한 번: 재질 색표와 해 · 달 · 하늘색을 정한다. */
  paint(tone: TerraceTone, minutes: number, month: number, weather: string, seconds: number, at = Date.now()): void {
    const u = this.material.uniforms, b = built!;
    const sky = tone.sky.map(hex3);
    const vec = (v: Vector3, c: number[]) => v.set(c[0] / 255, c[1] / 255, c[2] / 255);
    vec(u.skyTop.value, sky[0]); vec(u.skyMid.value, sky[1]); vec(u.skyLow.value, sky[2]);
    vec(u.cloudLit.value, mix3(sky[3], sky[2], tone.over * 0.3)); vec(u.cloudShade.value, mix3(sky[4], sky[1], 0.25));
    vec(u.cityGlow.value, [tone.n * (60 + tone.over * 40), tone.n * (38 + tone.over * 30), tone.n * (26 + tone.over * 24)]);
    const sp = terraceSun(minutes, month);
    this.sunAz = sp.az; this.sunE = sp.e; this.n = tone.n; this.rain = tone.wet;
    const sunSeen = cl((sp.e + 2) / 4) * (1 - tone.over * 0.92);
    u.sun.value.set(viewColumn(sp.az), HZ - sp.e * EV, sunSeen, 0);
    vec(u.sunColor.value, mix3(hex3(tone.sky[6] ?? '#fff6ce'), [255, 122, 60], ss(16, 0, sp.e)).map((v) => v * 0.9));
    const phase = moonPhase(at), mp = terraceSun(minutes - phase * 1440, month);
    u.moon.value.set(viewColumn(mp.az), HZ - mp.e * EV, mp.e > -2 && phase > 0.06 && phase < 0.94 ? (0.35 + 0.65 * tone.n) * (1 - tone.over * 0.9) : 0, phase);
    u.night.value = tone.n;
    u.stars.value = ss(0.6, 0.95, tone.n) * (1 - tone.over);
    u.cover.value = weather === 'rain' ? 0.95 : weather === 'snow' ? 0.86 : weather === 'cloud' ? 0.6 : 0.2;
    u.snow.value = tone.snow ? 1 : 0;
    u.wet.value = tone.wet ? 1 : 0;
    // 창의 불빛: 저녁에 많고 새벽엔 적다.
    const m = ((minutes % 1440) + 1440) % 1440;
    const band = (a: number, c: number) => ss(a - 40, a + 40, m) * (1 - ss(c - 40, c + 40, m));
    u.lights.value = cl(0.06 + 0.42 * tone.n + 0.12 * band(1020, 1380) - 0.3 * band(60, 330) + tone.over * 0.08, 0.04, 0.75);
    // 비가 그친 뒤 해가 낮게 있으면 해 반대편에 무지개가 선다(10분).
    if (this.weather === 'rain' && weather !== 'rain' && weather !== 'snow') this.bowFrom = seconds;
    this.weather = weather;
    // 재질 색
    const day = new Date(at + 9 * 3_600_000).getUTCDay();
    const jjOpen = day !== 0 && m >= 690 && m < 1140;
    const haze = [0, 0.55, 0.38, 0.2, 0.08, 0.03];
    const low = sky[2];
    for (let id = 1; id < b.mats.length; id++) {
      const mat = b.mats[id];
      let c = hex3(tone.tint(mat.hex, mat.layer >= 4 ? 0.7 : 0.6));
      if (mat.kind === K_TREE) c = seasonLeaf(c, month);
      if (mat.kind === K_WIN) c = mix3(c, sky[1], 0.25);
      if (tone.wet) c = mix3(c, [c[0] * 0.78, c[1] * 0.8, c[2] * 0.88], 1);
      c = mix3(c, low, cl(haze[mat.layer] * (1 + tone.over * 0.7) + (tone.wet || tone.snow ? haze[mat.layer] * 0.4 : 0)));
      let level = 0;
      const nl = tone.n;
      if (mat.kind === K_NEON) level = ss(0.15, 0.45, nl);
      else if (mat.kind === K_BOX) level = m >= 600 ? 0.3 * ss(0.05, 0.3, nl) + 0.7 * ss(0.1, 0.45, nl) : 0;
      else if (mat.kind === K_SHOP) level = m >= 540 && m < 1380 ? ss(0.12, 0.45, nl) * 0.9 : 0;
      else if (mat.kind === K_JJ) level = jjOpen ? 0.25 + 0.75 * ss(0.05, 0.4, nl) : 0;
      else if (mat.kind === K_CROSS) level = ss(0.3, 0.6, nl);
      else if (mat.kind === K_BEACON) level = 0.3 + 0.7 * ss(0.1, 0.4, nl);
      else if (mat.kind === K_TOWER) level = ss(0.2, 0.5, nl);
      else if (mat.kind === K_LAMP) level = ss(0.15, 0.4, nl);
      else if (mat.kind === K_GOLD) level = (1 - tone.over) * ss(-1, 4, sp.e) * (1 - ss(12, 28, sp.e)) * (sp.az > 200 ? 0.85 : 0.3);
      const on = hex3(mat.on);
      const o = id * 4, p = (256 + id) * 4, d = this.paletteData;
      d[o] = cl(c[0], 0, 255); d[o + 1] = cl(c[1], 0, 255); d[o + 2] = cl(c[2], 0, 255); d[o + 3] = mat.kind;
      d[p] = on[0]; d[p + 1] = on[1]; d[p + 2] = on[2]; d[p + 3] = Math.round(cl(level) * 255);
    }
    this.palette.needsUpdate = true;
  }
  /** 그리는 장마다: 보는 방향(frame)과 흐르는 것들(구름 · 비행기 · 번개 · 무지개). */
  frame(offsetX: number, offsetY: number, repeatX: number, repeatY: number, seconds: number, reduce = false): void {
    const u = this.material.uniforms;
    u.frame.value.set(offsetX, offsetY, repeatX, repeatY);
    u.seconds.value = seconds % 600;
    u.drift.value = (seconds * (this.weather === 'rain' ? 6 : 3.2)) % VIEW_W;
    // 비행기: 75초마다 남서쪽 하늘에서 김포 쪽(서쪽)으로 내려간다. 비 · 눈이 오면 구름에 가려 안 보인다.
    const cycle = seconds % 75, clear = this.weather === 'sun' || this.weather === 'cloud';
    if (clear && !reduce && cycle < 46) { const t = cycle / 46; u.plane.value.set(viewColumn(196 + t * 84), 62 + t * 26, Math.min(1, t * 8, (1 - t) * 8), 0); }
    else u.plane.value.set(0, 0, 0, 0);
    // 번개: 비 오는 날 여름 저녁 · 밤에 가끔 친다.
    let flash = 0, boltSeen = 0, bx = 0, by = 0, key = 0;
    if (this.rain && !reduce && this.n > 0.25) {
      key = Math.floor(seconds / 9);
      const r = Math.abs(Math.sin(key * 12.9898) * 43758.5453) % 1, at = key * 9 + r * 5;
      if (r < 0.45 && seconds >= at) { const age = seconds - at; flash = Math.exp(-age * 7) * 0.9; boltSeen = age < 0.25 ? 1 : 0; bx = viewColumn(180 + r * 160); by = 12 + r * 30; }
    }
    u.flash.value = flash; u.bolt.value.set(bx, by, boltSeen, key);
    // 무지개: 해 반대편, 해의 높이가 1~40° 일 때만
    const age = seconds - this.bowFrom;
    const strength = age >= 0 && age < 600 ? Math.min(1, age / 20) * (1 - age / 600) : 0;
    const bowOk = this.sunE > 1 && this.sunE < 40 ? 1 : 0;
    u.bow.value.set((this.sunAz + 180) % 360, -this.sunE, strength * bowOk, 0);
  }
  /** 날씨 창에서 고르지 않아도 무지개를 볼 수 있게: 미리보기 · 시험용. */
  showRainbow(seconds: number): void { this.bowFrom = seconds; }
  dispose(): void {
    this.map.dispose(); this.palette.dispose(); this.material.dispose(); this.mesh.geometry.dispose();
  }
}

/** 풍경의 재질 번호 한 장(점검용): 크기와 재질의 수. */
export function terraceViewStats(): { width: number; height: number; bytes: number; materials: number } {
  const b = built ??= build();
  return { width: VIEW_W, height: VIEW_H, bytes: b.data.length, materials: b.mats.length };
}
