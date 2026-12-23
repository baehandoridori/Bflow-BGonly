/**
 * 훈련장 · 출근길 · 바닷가 · 통닭 골목의 그림: 블록 넷씩, 철조망, 여러 칸짜리 가게, 바닥에 칠한 것(흙길 · 찻길 · 물결). 크레이지 아케이드의
 * 인기 맵에서는 재미의 뼈대만 빌렸고 이름 · 그림 · 배치는 모두 새로 만든 것이다. 블록을 그리는 규칙은 crazyBlockArt.ts 와 같다.
 */
import { createOfficePixels as make, fillOfficeRect as rect, officeShade as shade } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';
import type { CrazyMapId } from '../rules/types.ts';
import type { CrazyBlockKey, CrazyDraw } from './crazyBlockArt.ts';
import { dot, ellipse, leaves, slab, wheels } from './crazyBrush.ts';

type Draw = CrazyDraw;
type Blocks = Readonly<Record<CrazyBlockKey, Draw>>;

/** 자리마다 정해진 0~1 의 수. 무작위처럼 보이지만 늘 같은 그림이 나온다. */
function speck(x: number, y: number, salt = 0): number {
  let n = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(salt + 1, 1103515245);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** 점 하나를 비치게 칠한다. */
function glaze(px: OfficePixels, [r, g, b]: readonly [number, number, number], alpha: number, x: number, y: number): void {
  if (x < 0 || y < 0 || x >= px.w || y >= px.h) return;
  const i = (y * px.w + x) * 4, under = px.data[i + 3] / 255, all = alpha + under * (1 - alpha);
  [r, g, b].forEach((v, c) => { px.data[i + c] = (v * alpha + px.data[i + c] * under * (1 - alpha)) / all; });
  px.data[i + 3] = all * 255;
}

// ── 예비군 훈련장 ─────────────────────────────────────────────────────────────

/** 위장막을 씌운 나무 상자. 초록 위장막과 모래색 위장막이 있다. */
const camo: Draw = (top, front, twin = false) => {
  const a = twin ? '#b9ab6c' : '#98a05a', b = twin ? '#8f8250' : '#6c7740', px = slab(top, front, a, b), k = top / 32, low = top + front, wood = '#b98a52';
  const blot = (hex: string, spots: readonly (readonly [number, number, number, number])[]) => { for (const [x, y, rx, ry] of spots) ellipse(px, hex, x, y * k, rx, Math.max(1.4, ry * k)); };
  if (twin) {
    blot('#7f7443', [[23, 7, 5.5, 3.6], [18, 9, 4, 2.6], [8, 13, 5.5, 4], [22, 23, 5.6, 4], [6, 27, 4, 3], [15, 24, 3.4, 2]]);
    blot('#6b4f33', [[12, 5, 4.4, 2.4], [27, 16, 3.4, 3], [10, 20, 4.4, 2.6], [25, 29, 4, 1.8]]);
    blot('#ddd2a0', [[19, 15, 3.4, 1.8], [4, 6, 2.4, 2], [28, 25, 2, 2], [13, 28, 2.6, 1.4]]);
  } else {
    blot('#5d6b35', [[8, 7, 5.5, 3.6], [13, 9, 4, 2.6], [24, 12, 5.5, 4], [11, 22, 5.6, 4], [26, 27, 4, 3], [16, 24, 3.4, 2]]);
    blot('#7d5c38', [[19, 5, 4.4, 2.4], [5, 16, 3.4, 3], [21, 20, 4.4, 2.6], [24, 21, 2.6, 3], [8, 29, 4, 1.8]]);
    blot('#c8bd80', [[13, 15, 3.4, 1.8], [28, 6, 2.4, 2], [4, 25, 2, 2], [18, 28, 2.6, 1.4], [28, 17, 1.8, 1.4]]);
  }
  // 앞으로 늘어진 위장막과 그 밑의 나무 상자.
  rect(px, wood, 1, low - Math.round(front * 0.5), 30, Math.round(front * 0.5) - 1);
  for (let x = 6; x < 31; x += 6) rect(px, shade(wood, -0.28), x, low - Math.round(front * 0.5), 1, Math.round(front * 0.5) - 1);
  for (let x = 1; x < 31; x++) {
    const hem = top + Math.round(front * 0.5) + [0, 1, 2, 2, 1, 0, 0, 1][(x >> 1) % 8], hex = [b, shade(b, -0.18), b, '#7d5c38', b][Math.floor((x + 2) / 6) % 5];
    rect(px, hex, x, top + 1, 1, hem - top - 1); dot(px, shade(b, -0.42), x, hem);
  }
  return px;
};

/** 굴러가는 빨간 기름통. */
const drum: Draw = (top, front) => {
  const px = make(32, top + front), a = '#e8604a', b = '#bd3d2c', low = top + front, cy = top / 2;
  rect(px, b, 2, Math.round(cy), 28, low - Math.round(cy) - 1); rect(px, b, 4, low - 1, 24, 1);
  rect(px, shade(b, 0.36), 6, top - 2, 4, front); rect(px, shade(b, -0.26), 24, top - 2, 6, front);
  const band = top + Math.round(front * 0.36);
  rect(px, '#f6efdf', 2, band, 28, Math.max(4, Math.round(front * 0.3))); rect(px, '#d9cdb4', 24, band, 6, Math.max(4, Math.round(front * 0.3)));
  rect(px, '#e8a92c', 14, band + 1, 4, 2);
  rect(px, shade(b, -0.34), 2, low - 3, 28, 1);
  ellipse(px, shade(b, -0.34), 16, cy, 14.7, cy - 0.4); ellipse(px, shade(a, 0.3), 16, cy - 0.3, 13.8, cy - 1.2); ellipse(px, shade(a, -0.14), 16, cy, 12.4, cy - 2.6); ellipse(px, a, 16, cy + 0.4, 11.6, cy - 3.4);
  ellipse(px, shade(a, 0.34), 11, cy - 4 * (top / 32), 4, 1.6);
  ellipse(px, shade(b, -0.3), 21, cy + 3 * (top / 32), 2.8, 2.4); ellipse(px, '#e3c66d', 21, cy + 2.4 * (top / 32), 2, 1.6);
  return px;
};

/** 총안이 뚫린 콘크리트 방호벽. */
const bunker: Draw = (top, front) => {
  const a = '#c3c6bf', b = '#8d918c', px = slab(top, front, a, b), low = top + front, k = top / 32;
  rect(px, shade(a, -0.1), 4, 4, 24, top - 8); rect(px, shade(a, -0.28), 4, 4, 24, 1); rect(px, shade(a, -0.28), 4, 4, 1, top - 8); rect(px, shade(a, 0.16), 5, top - 5, 23, 1);
  // 금 간 데와 이끼.
  for (const [x, y] of [[18, 7], [17, 8], [17, 9], [16, 10], [16, 11], [17, 12], [18, 13], [18, 14], [14, 11], [13, 12]]) dot(px, shade(a, -0.4), x, Math.round(y * k));
  for (const [x, y, w] of [[1, 24, 4], [2, 26, 6], [1, 28, 4], [25, 2, 5], [27, 4, 3]]) rect(px, '#8fa36a', x, Math.round(y * k), w, 1);
  for (const [x, y] of [[8, 20], [24, 18], [9, 9], [22, 25]]) { dot(px, shade(a, -0.24), x, Math.round(y * k)); dot(px, shade(a, 0.24), x + 1, Math.round(y * k)); }
  const slit = top + Math.max(3, Math.round(front * 0.3));
  rect(px, shade(b, -0.24), 6, slit - 1, 20, 6); rect(px, '#23262b', 7, slit, 18, 4); rect(px, shade(b, 0.3), 6, slit + 5, 20, 1); rect(px, '#4a4f52', 12, slit + 1, 8, 1);
  for (let y = slit + 9; y < low - 1; y += 5) rect(px, shade(b, -0.14), 1, y, 30, 1);
  return px;
};

/** 쌓아 둔 타이어. 맨 위의 것에는 노란 칠을 했다. */
const tires: Draw = (top, front) => {
  const px = make(32, top + front), a = '#454853', dark = '#22242a', low = top + front, cy = top / 2, k = top / 32;
  rect(px, dark, 0, 0, 32, low);
  ellipse(px, '#30323b', 16, cy, 15.9, cy); ellipse(px, a, 16, cy - 0.4, 14.6, cy - 1.2);
  for (let i = 0; i < 20; i++) { const t = (i / 20) * Math.PI * 2; rect(px, dark, Math.floor(16 + Math.cos(t) * 14), Math.floor(cy + Math.sin(t) * (cy - 1.6)), 2, 1); }
  ellipse(px, '#2b2d35', 16, cy, 11, cy - 4.4); ellipse(px, '#f2c14a', 16, cy, 10, cy - 5.4); ellipse(px, '#c98f22', 16, cy + 0.8, 8, cy - 7.2); ellipse(px, '#17181c', 16, cy + 0.6, 7.2, cy - 8);
  for (const [x, y] of [[8, 7], [9, 6], [10, 5]]) dot(px, shade(a, 0.4), x, Math.round(y * k));
  for (let y = top, row = 0; y < low - 2; y += Math.round(front / Math.max(2, Math.round(front / 7))), row++) {
    const h = Math.min(low - y, Math.round(front / Math.max(2, Math.round(front / 7)))) - 1;
    rect(px, row === 1 ? '#e9e4d6' : a, 0, y, 32, h); rect(px, shade(row === 1 ? '#e9e4d6' : a, 0.26), 2, y, 28, 1); rect(px, shade(row === 1 ? '#e9e4d6' : a, -0.3), 0, y + h - 1, 32, 1);
    for (let x = 2 + (row % 2) * 2; x < 31; x += 4) rect(px, shade(row === 1 ? '#e9e4d6' : a, -0.34), x, y + 1, 1, h - 2);
  }
  rect(px, dark, 0, low - 1, 32, 1);
  return px;
};

/** 둥글게 말린 윤형 철조망. 세로로 이어 놓으면 한 줄로 이어지고, 뒤가 비쳐 보인다. */
export function crazyFence(top: number, front: number): OfficePixels {
  const px = make(32, top + front), rings = top >= 32 ? 4 : 3, step = top / rings, ry = Math.min(9, top * 0.3), first = top + front - ry - 1 - step * (rings - 1);
  for (let y = Math.round(first - ry * 0.4); y < top + front; y++) for (let x = 3; x < 29; x++) glaze(px, [24, 22, 34], 0.2, x, y);
  const ring = (hex: string, cy: number, dx: number, dy: number) => { for (let t = 0; t < 6.283; t += 0.045) dot(px, hex, Math.floor(16 + dx + Math.cos(t) * 13.4), Math.floor(cy + dy + Math.sin(t) * ry)); };
  for (let i = 0; i < rings; i++) {
    const cy = first + step * i;
    ring('#2f333d', cy, 0, 1); ring('#7d8698', cy, 0, 0);
    // 빛을 받는 위쪽과 가시.
    for (let t = 3.5; t < 5.2; t += 0.05) dot(px, '#dfe5ee', Math.floor(16 + Math.cos(t) * 13.4), Math.floor(cy + Math.sin(t) * ry));
    for (const t of [0.35, 1.5, 2.7, 3.7, 4.7, 5.7]) { const x = Math.floor(16 + Math.cos(t + i) * 13.4), y = Math.floor(cy + Math.sin(t + i) * ry); dot(px, '#f4f7fb', x, y - 1); dot(px, '#2f333d', x + 1, y + 1); dot(px, '#f4f7fb', x - 1, y); }
  }
  return px;
}

// ── 출근길 ────────────────────────────────────────────────────────────────────

/** 공사장의 주황 방호 통. 세 개에 하나쯤은 '공사 중' 표지가 붙어 있다. */
const barricade: Draw = (top, front, twin = false) => {
  const a = '#f58f36', b = '#dd6c20', px = slab(top, front, a, b), low = top + front, mid = Math.round(top / 2);
  rect(px, shade(a, -0.14), 3, 3, 26, top - 6); rect(px, shade(a, -0.32), 3, 3, 26, 1); rect(px, shade(a, -0.32), 3, 3, 1, top - 6); rect(px, shade(a, 0.24), 4, top - 4, 25, 1);
  for (const [x, y] of [[5, 5], [25, 5], [5, top - 7], [25, top - 7]]) { rect(px, shade(b, -0.3), x, y, 2, 2); dot(px, '#ffd9a8', x, y); }
  if (twin) {
    const h = Math.min(18, top - 9), up = mid - (h >> 1);
    for (let y = 0; y < h; y++) { const half = 1 + Math.round((y / (h - 1)) * 9.4); rect(px, '#2b2430', 16 - half - 1, up + y, half * 2 + 2, 1); if (y > 2 && y < h - 2) rect(px, '#ffd23f', 16 - half + 2, up + y, half * 2 - 4, 1); }
    rect(px, '#2b2430', 15, up + Math.round(h * 0.4), 2, Math.round(h * 0.28)); rect(px, '#2b2430', 15, up + Math.round(h * 0.76), 2, 2);
  } else {
    // 물을 채우는 마개와 옆으로 난 골.
    for (const y of [Math.round(top * 0.3), Math.round(top * 0.68)]) { rect(px, shade(a, -0.3), 6, y, 20, 1); rect(px, shade(a, 0.3), 6, y + 1, 20, 1); }
    ellipse(px, shade(b, -0.3), 16, mid + 0.8, 5.4, 5 * (top / 32)); ellipse(px, shade(a, 0.44), 16, mid, 5, 4.6 * (top / 32)); ellipse(px, shade(a, 0.1), 16, mid + 0.2, 3.6, 3.2 * (top / 32)); rect(px, shade(b, -0.24), 13, mid, 6, 1);
  }
  // 앞의 하얀 띠와 빗금.
  const band = top + Math.max(2, Math.round(front * 0.2)), tall = Math.max(5, Math.round(front * 0.36));
  for (let y = 0; y < tall; y++) for (let x = 1; x < 31; x++) dot(px, (x + y) % 10 < 5 ? '#fff4e2' : '#e2483d', x, band + y);
  rect(px, shade(b, -0.3), 1, band + tall, 30, 1);
  for (const x of [6, 19]) rect(px, shade(b, -0.5), x, low - 3, 7, 2);
  return px;
};

/** 앞을 보고 선 노란 택시. */
const taxi: Draw = (top, front) => {
  const px = make(32, top + front), a = '#ffcd3c', b = '#e0a01f', low = top + front, at = (k: number) => Math.round(top * k), glass = '#48617a';
  rect(px, shade(a, -0.42), 3, 0, 26, top + 1); rect(px, a, 4, 1, 24, top - 1); rect(px, shade(a, 0.4), 5, 1, 22, 1);
  for (const x of [4, 27]) rect(px, shade(a, -0.16), x, 2, 1, top - 3);
  rect(px, glass, 7, at(0.13), 18, at(0.24) - at(0.13)); rect(px, shade(glass, 0.4), 7, at(0.13), 18, 1);
  // 지붕과 갓등.
  rect(px, shade(a, 0.16), 6, at(0.26), 20, at(0.62) - at(0.26)); rect(px, shade(a, -0.2), 6, at(0.62) - 1, 20, 1);
  const cap = at(0.38); rect(px, '#2b2d36', 9, cap - 1, 14, 6); rect(px, '#fff8e2', 10, cap, 12, 4); for (const x of [11, 14, 17, 20]) rect(px, '#e2483d', x, cap + 1, 1, 2); rect(px, '#e2483d', 11, cap + 1, 9, 1);
  // 앞 유리와 보닛, 옆 거울.
  rect(px, glass, 6, at(0.64), 20, at(0.84) - at(0.64)); rect(px, shade(glass, 0.46), 8, at(0.64) + 1, 5, 1); rect(px, shade(glass, 0.46), 7, at(0.64) + 2, 4, 1);
  for (const x of [1, 29]) { rect(px, shade(a, -0.42), x, at(0.62), 2, 4); rect(px, '#cfe4f2', x, at(0.62) + 1, 2, 2); }
  rect(px, shade(a, -0.12), 15, at(0.86), 2, top - at(0.86));
  rect(px, b, 3, top, 26, front - 2); rect(px, shade(a, 0.44), 3, top, 26, 1); rect(px, shade(b, -0.3), 3, top + 1, 1, front - 3); rect(px, shade(b, -0.3), 28, top + 1, 1, front - 3);
  const eye = top + 2; for (const x of [4, 23]) { rect(px, '#8a5f12', x, eye, 5, 4); rect(px, '#fff6cf', x, eye, 5, 3); dot(px, '#ffffff', x + 1, eye); }
  rect(px, '#33363f', 10, eye, 12, 4); for (let x = 11; x < 22; x += 2) rect(px, '#8b93a3', x, eye + 1, 1, 2);
  rect(px, '#d6dbe4', 3, low - 6, 26, 2); rect(px, '#8b93a3', 3, low - 4, 26, 1); rect(px, '#f4f7f2', 12, low - 6, 8, 3); rect(px, '#4b5468', 13, low - 5, 6, 1);
  for (const x of [4, 23]) { rect(px, '#1f2128', x, low - 4, 5, 4); rect(px, '#5b606b', x + 1, low - 2, 3, 1); }
  return px;
};

/** 불이 켜진 회사 건물. 옥상에는 헬리콥터 자리가 있다. */
const tower: Draw = (top, front) => {
  const a = '#93a6bf', b = '#3d536f', px = slab(top, front, a, b), k = top / 32, cy = top / 2;
  rect(px, shade(a, -0.24), 3, 3, 26, top - 6); rect(px, shade(a, -0.42), 3, 3, 26, 1); rect(px, shade(a, -0.42), 3, 3, 1, top - 6);
  ellipse(px, '#eef2f6', 16, cy, 9.6, 9.6 * k); ellipse(px, shade(a, -0.32), 16, cy, 8.2, 8.2 * k);
  rect(px, '#ffd76a', 12, Math.round(cy - 4 * k), 2, Math.round(8 * k)); rect(px, '#ffd76a', 18, Math.round(cy - 4 * k), 2, Math.round(8 * k)); rect(px, '#ffd76a', 13, Math.round(cy) - 1, 6, 2);
  for (const [x, y] of [[5, 5], [26, 5], [5, top - 6], [26, top - 6]]) dot(px, '#ff6b5e', x, y);
  for (let y = top + 2, row = 0; y < top + front - 2; y += 5, row++) for (let x = 2, col = 0; x < 29; x += 5, col++) {
    const lit = speck(col, row, 7), hex = lit < 0.42 ? '#ffe49a' : lit < 0.72 ? '#8fc3e8' : '#5c7695';
    rect(px, hex, x, y, 4, 3); rect(px, shade(hex, 0.4), x, y, 4, 1);
  }
  return px;
};

/** 보도의 가로수. */
const street: Draw = (top, front) => {
  const px = make(32, top + front), k = top / 32, low = top + front;
  rect(px, '#3c8246', 0, 0, 32, top); leaves(px, k, ['#3f8d4b', '#58a854', '#82c765', '#c3ea93']);
  rect(px, '#2b6636', 0, 0, 32, 1); rect(px, '#2b6636', 0, 0, 1, top); rect(px, '#2b6636', 31, 0, 1, top);
  rect(px, '#2f6c3b', 0, top, 32, front); for (let x = 2; x < 32; x += 6) ellipse(px, '#4c9a50', x + 1, top + 2, 3.8, 3);
  // 줄기와 받침목, 발밑의 쇠 덮개.
  rect(px, '#234f2d', 0, top + 5, 32, front - 5);
  for (let i = 0; i < front - 7; i++) { dot(px, '#b98a52', 10 - Math.round(i * 0.3), top + 5 + i); dot(px, '#b98a52', 21 + Math.round(i * 0.3), top + 5 + i); }
  rect(px, '#6a4a30', 13, top + 4, 6, front - 6); rect(px, '#93694a', 14, top + 4, 2, front - 6);
  rect(px, '#7d828d', 0, low - 3, 32, 2); for (let x = 2; x < 32; x += 4) rect(px, '#4b5059', x, low - 3, 2, 1); rect(px, '#3a3e47', 0, low - 1, 32, 1);
  return px;
};

// ── 워크숍 바닷가 ─────────────────────────────────────────────────────────────

/** 깃발을 꽂은 모래성. 셋에 하나쯤은 양동이로 찍어 낸 모래 더미다. */
const castle: Draw = (top, front, twin = false) => {
  const a = '#dba052', b = '#b9793a', px = slab(top, front, a, b), k = top / 32, low = top + front;
  for (let i = 0; i < 46; i++) dot(px, speck(i, 1) < 0.5 ? shade(a, -0.16) : shade(a, 0.2), 1 + Math.floor(speck(i, 2) * 30), 1 + Math.floor(speck(i, 3) * (top - 2)));
  if (twin) {
    for (const [x, y, r] of [[9, 9, 7.4], [23.5, 11, 6.8], [14.5, 23, 7.6], [27, 25.5, 4]] as const) {
      ellipse(px, shade(a, -0.36), x + 0.6, y * k + 1.2, r + 0.4, (r + 0.2) * k); ellipse(px, shade(a, 0.1), x, y * k, r, r * k); ellipse(px, shade(a, 0.34), x - 0.6, y * k - 0.8, r * 0.72, r * 0.66 * k); ellipse(px, shade(a, 0.56), x - 1.4, y * k - 1.6 * k, r * 0.3, r * 0.24 * k);
      for (let t = 0.4; t < 6.4; t += 1.05) dot(px, shade(a, -0.26), Math.round(x + Math.cos(t) * r * 0.86), Math.round((y + Math.sin(t) * r * 0.86) * k));
    }
    // 불가사리와 조개, 앞의 물결 무늬.
    const sx = 23, sy = Math.round(20 * k); rect(px, '#ef6f52', sx - 2, sy, 5, 1); rect(px, '#ef6f52', sx, sy - 2, 1, 5); dot(px, '#ef6f52', sx - 1, sy + 1); dot(px, '#ef6f52', sx + 1, sy + 1); dot(px, '#ffc9b4', sx, sy);
    ellipse(px, '#fff1e2', 5, 26 * k, 2.4, 2); dot(px, '#e6b7a0', 4, Math.round(26 * k)); dot(px, '#e6b7a0', 6, Math.round(26 * k));
    for (let x = 1; x < 31; x++) { dot(px, shade(b, 0.18), x, top + 3 + Math.round(Math.sin(x * 0.7) * 1.1)); if (front > 14) dot(px, shade(b, -0.18), x, top + 11 + Math.round(Math.sin(x * 0.7 + 2) * 1.1)); }
    ellipse(px, '#fff1e2', 22, low - 4, 2.6, 2); dot(px, '#e6b7a0', 21, low - 4); dot(px, '#e6b7a0', 23, low - 4);
    return px;
  }
  // 가운데 본채와 네 귀의 탑.
  rect(px, shade(a, -0.3), 8, Math.round(8 * k), 16, Math.round(17 * k)); rect(px, shade(a, 0.24), 8, Math.round(7 * k), 16, Math.round(16 * k)); rect(px, shade(a, 0.42), 8, Math.round(7 * k), 16, 1);
  for (let x = 9; x < 23; x += 4) rect(px, shade(a, -0.24), x, Math.round(7 * k), 2, 1);
  for (const [x, y] of [[6.5, 6.5], [25.5, 6.5], [6.5, 25], [25.5, 25]]) {
    ellipse(px, shade(a, -0.36), x, y * k + 0.8, 5.8, 5.6 * k); ellipse(px, shade(a, 0.3), x, y * k, 5.4, 5.2 * k); ellipse(px, shade(a, -0.2), x, y * k + 0.4, 3.4, 3.1 * k);
    for (const [dx, dy] of [[-4, 0], [3, 0], [0, -4], [0, 3]]) rect(px, shade(a, 0.5), Math.round(x + dx), Math.round((y + dy) * k), 2, 1);
  }
  const mast = Math.round(6 * k); rect(px, '#6e4a2a', 15, mast, 1, Math.round(12 * k)); rect(px, '#e2483d', 16, mast, 7, 2); rect(px, '#e2483d', 16, mast + 2, 5, 2); rect(px, '#ff8a78', 16, mast, 7, 1);
  // 앞의 문과 조개.
  for (let x = 4; x < 31; x += 5) rect(px, shade(b, -0.14), x, top + 2, 1, front - 4);
  const door = Math.min(front - 4, 12); ellipse(px, '#6b431f', 16, low - door, 4, 3); rect(px, '#6b431f', 12, low - door, 8, door - 1);
  for (const x of [6, 26]) { ellipse(px, '#fff1e2', x, low - 4, 2.6, 2); dot(px, '#e6b7a0', x - 1, low - 4); dot(px, '#e6b7a0', x + 1, low - 4); }
  return px;
};

/** 물놀이 튜브에 얹은 비치볼. 튜브의 앞쪽은 공 앞으로 온다. */
const ball: Draw = (top, front) => {
  const px = make(32, top + front), low = top + front, r = 15, cx = 16, cy = low - 22, hue = ['#ef5b4c', '#fffdf4', '#3f97dd', '#fffdf4', '#ffcf45', '#fffdf4'];
  const tube = (near: boolean) => {
    for (let y = low - 17; y < low; y++) for (let x = 0; x < 32; x++) {
      const u = (x + 0.5 - 16) / 15.9, v = (y + 0.5 - (low - 8.4)) / 8.2, far = Math.hypot(u, v);
      if (far > 1 || (near && (v < 0.1 || far < 0.56))) continue;
      const hex = Math.floor(((Math.atan2(v, u) + Math.PI) / (Math.PI * 2)) * 10 + 0.5) % 2 ? '#fff6ec' : '#f2647a';
      dot(px, far > 0.93 || (near && far < 0.62) ? shade(hex, -0.42) : v > 0.6 ? shade(hex, -0.22) : v < 0.3 || far < 0.74 ? shade(hex, 0.28) : hex, x, y);
    }
  };
  tube(false);
  // 축을 조금 눕힌 공: 축 둘레로 여섯 조각이다.
  const axis = [0.32, -0.72, 0.62], e1 = [0.89, 0.46, 0.07], e2 = [-0.33, 0.52, 0.78];
  for (let y = 0; y < px.h; y++) for (let x = 0; x < 32; x++) {
    const u = (x + 0.5 - cx) / r, v = (y + 0.5 - cy) / r, far = u * u + v * v;
    if (far > 1) continue;
    const p = [u, v, Math.sqrt(1 - far)], on = (e: readonly number[]) => p[0] * e[0] + p[1] * e[1] + p[2] * e[2];
    const slice = Math.floor(((Math.atan2(on(e1), on(e2)) + Math.PI) / (Math.PI * 2)) * 6) % 6, light = -0.5 * u - 0.66 * v + 0.56 * p[2];
    const hex = on(axis) > 0.95 ? '#ef5b4c' : hue[slice];
    dot(px, far > 0.9 ? shade(hex, -0.42) : shade(hex, light > 0.88 ? 0.5 : light > 0.4 ? 0 : light > 0 ? -0.14 : -0.3), x, y);
  }
  tube(true);
  return px;
};

/** 파도에 젖은 바위: 큰 것 하나에 작은 것 둘이 붙어 있다. 깎인 면마다 빛을 받는 만큼 밝다. */
const rock: Draw = (top, front) => {
  const px = make(32, top + front), k = top / 32, low = top + front;
  rect(px, '#c9ab70', 0, 0, 32, top); rect(px, '#4c5966', 0, top, 32, front);
  const stone = (cx: number, cy: number, r: number, sides: number, turn: number, foot: number) => {
    const wedge = (Math.PI * 2) / sides;
    // 반듯한 여러모꼴 안에서 얼마나 바깥인지(1 이면 가장자리)와, 어느 쪽을 보는 면인지.
    const look = (u: number, v: number) => { const a = Math.atan2(v, u) + turn + Math.PI * 4, side = Math.floor(a / wedge), off = a - (side + 0.5) * wedge; return { far: (Math.hypot(u, v) * Math.cos(off)) / Math.cos(wedge / 2), to: (side + 0.5) * wedge - turn }; };
    const face = (u: number, v: number): string => {
      if (look(u + 0.13, v + 0.16).far < 0.52) return '#cdd6de';
      const { to } = look(u, v), light = -0.55 * Math.cos(to) - 0.84 * Math.sin(to);
      return light > 0.6 ? '#e6ecf0' : light > 0 ? '#b0bcc7' : light > -0.6 ? '#8a98a6' : '#6f7e8d';
    };
    for (let i = foot; i >= 0; i--) for (let y = Math.floor((cy - r) * k); y <= (cy + r) * k; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const u = (x + 0.5 - cx) / r, v = ((y + 0.5) / k - cy) / r, { far } = look(u, v);
      if (far <= 1) dot(px, i > 0 ? (u < -0.4 ? '#7a8896' : u < 0.36 ? '#647281' : '#54616e') : far > 1 - 1.1 / r ? '#596673' : face(u, v), x, y + i);
    }
  };
  stone(26.4, 6.4, 7.6, 6, 0.3, Math.round(front * 0.6)); stone(13.6, 16.6, 16.2, 7, 0.24, front); stone(27.6, 25.6, 6.6, 6, 0.8, front - 1);
  // 젖은 밑동의 해초와 물거품.
  rect(px, '#3f5a63', 0, low - 4, 32, 4);
  for (const [x, h] of [[4, 6], [5, 9], [7, 5], [18, 5], [19, 7], [28, 6]]) rect(px, '#4f9a6b', x, low - h, 1, h - 1);
  rect(px, '#9fdbe2', 0, low - 1, 32, 1); rect(px, '#f4fdfd', 1, low - 2, 7, 1); rect(px, '#f4fdfd', 11, low - 1, 9, 1); rect(px, '#f4fdfd', 23, low - 2, 7, 1);
  return px;
};

/** 돗자리 위의 파라솔. */
const parasol: Draw = (top, front) => {
  const a = '#3f9fc2', b = '#2c718c', px = slab(top, front, a, b), low = top + front, cy = top * 0.48, ry = top * 0.47;
  for (let x = 3; x < 31; x += 6) rect(px, '#e8f6f8', x, 1, 2, top - 1);
  ellipse(px, '#2a5f74', 16, cy + 1.6, 15.6, ry);
  for (let y = 0; y < top; y++) for (let x = 0; x < 32; x++) {
    const u = (x + 0.5 - 16) / 15.4, v = (y + 0.5 - cy) / ry, far = u * u + v * v;
    if (far > 1) continue;
    const turn = ((Math.atan2(v, u) + Math.PI) / (Math.PI * 2)) * 8, hex = Math.floor(turn) % 2 ? '#fff6e4' : '#f0574b', seam = Math.abs(turn - Math.round(turn)) * Math.sqrt(far) < 0.05;
    dot(px, far > 0.88 ? shade(hex, -0.24) : seam ? shade(hex, -0.14) : v < -0.1 && u < 0.35 ? shade(hex, 0.16) : hex, x, y);
  }
  ellipse(px, '#c98f22', 16, cy + 0.4, 2.4, 2); ellipse(px, '#ffe08a', 16, cy - 0.2, 1.8, 1.5);
  // 그늘 속의 기둥과 아이스박스 · 불가사리.
  rect(px, '#1f5468', 1, top + 1, 30, Math.round(front * 0.4)); rect(px, '#f4efe2', 15, top + 1, 2, front - 2); rect(px, '#c9bfa8', 16, top + 1, 1, front - 2);
  rect(px, '#f4f7fa', 20, low - 7, 8, 2); rect(px, '#e2574c', 20, low - 5, 8, 4);
  rect(px, '#ffb04a', 6, low - 5, 5, 1); rect(px, '#ffb04a', 8, low - 7, 1, 5); dot(px, '#ffb04a', 7, low - 3); dot(px, '#ffb04a', 9, low - 3);
  return px;
};

// ── 원조 통닭 골목 ────────────────────────────────────────────────────────────

/** 닭다리 하나. (x, y) 는 살의 가운데. */
function drumstick(px: OfficePixels, x: number, y: number, k = 1): void {
  for (let i = 0; i < 9; i++) { const bx = x + 4 + i, by = y + Math.round((3 + i) * k); rect(px, '#c9b48e', bx, by + 1, 3, 2); rect(px, '#fffaf0', bx, by, 3, 2); }
  for (const [dx, dy] of [[12, 10], [14, 13]]) { ellipse(px, '#c9b48e', x + dx + 1, y + dy * k + 0.8, 2.4, 2); ellipse(px, '#fffaf0', x + dx + 1, y + dy * k, 2.2, 1.8); }
  ellipse(px, '#8f4f14', x + 0.4, y + 0.6, 8.4, 7.2 * k); ellipse(px, '#dd8b2d', x, y, 7.8, 6.6 * k); ellipse(px, '#f2ab4a', x - 1, y - 1, 5.6, 4.4 * k); ellipse(px, '#ffd68a', x - 3, y - 2.4 * k, 2.4, 1.4);
  for (const [dx, dy] of [[3, 1], [1, 3], [4, -2], [-4, 2]]) dot(px, '#a86220', x + dx, y + Math.round(dy * k));
}

/** 빨간 줄무늬 튀김 상자. 뚜껑에 닭다리가 있는 것과, 누런 종이에 '닭' 이라고만 찍은 것이 있다. */
const bucket: Draw = (top, front, twin = false) => {
  const a = twin ? '#dfae70' : '#fff0cc', px = slab(top, front, a, '#fff6ea'), k = top / 32, low = top + front;
  if (twin) {
    rect(px, shade(a, 0.16), 3, 3, 26, top - 6); rect(px, shade(a, -0.2), 3, 3, 26, 1); rect(px, shade(a, -0.2), 3, 3, 1, top - 6);
    ellipse(px, '#d8352f', 16, top / 2, 10.6, Math.min(10.4, top / 2 - 2)); ellipse(px, shade(a, 0.3), 16, top / 2, 9.4, Math.min(9.2, top / 2 - 3.2));
    write(px, '닭', '#d8352f', 10, Math.round(top / 2) - 6);
    // 배어 나온 기름.
    for (const [x, y, r] of [[25, 24, 3], [7, 7, 2.2], [27, 8, 1.6]] as const) ellipse(px, shade(a, -0.14), x, y * k, r, r * k);
  } else {
    rect(px, '#e2483d', 2, 2, 28, 2); rect(px, '#e2483d', 2, top - 4, 28, 2); rect(px, '#e2483d', 2, 2, 2, top - 4); rect(px, '#e2483d', 28, 2, 2, top - 4);
    drumstick(px, 12, Math.round(12 * k), k);
  }
  for (let x = 0; x < 32; x += 8) { rect(px, '#e2483d', x, top + 1, 4, front - 1); rect(px, '#b8322a', x, low - 3, 4, 3); rect(px, '#dccdb6', x + 4, low - 3, 4, 3); }
  rect(px, '#ffffff', 0, top, 32, 1); rect(px, '#8f2a24', 0, low - 1, 32, 1);
  return px;
};

/** 배달통을 실은 스쿠터. */
const scooter: Draw = (top, front) => {
  const px = make(32, top + front), red = '#e8483c', low = top + front, box = Math.round(top * 0.58);
  // 발판과 안장.
  rect(px, '#3a3d47', 4, box - 1, 24, top - box + 6); rect(px, '#7d828d', 5, box, 22, top - box + 3); rect(px, '#a9aeb9', 5, box, 22, 1);
  rect(px, '#23252e', 9, box - 2, 14, Math.max(6, top - box - 3)); rect(px, '#454854', 10, box - 1, 12, 2);
  // 배달통.
  rect(px, '#7d1f1a', 2, 0, 28, box + 1); rect(px, red, 3, 1, 26, box - 1); rect(px, shade(red, 0.34), 4, 1, 24, 1); rect(px, shade(red, -0.2), 3, box - 2, 26, 2);
  ellipse(px, '#fff6e2', 16, box * 0.5, 8, box * 0.37); ellipse(px, '#8f4f14', 15, box * 0.48, 4.8, box * 0.23); ellipse(px, '#f2ab4a', 14.6, box * 0.46, 4, box * 0.18); rect(px, '#c9b48e', 19, Math.round(box * 0.56), 3, 2);
  // 손잡이 · 거울 · 앞가리개 · 전조등.
  const bar = top - 5; rect(px, '#2b2d36', 1, bar, 30, 2); rect(px, '#14151b', 1, bar, 5, 3); rect(px, '#14151b', 26, bar, 5, 3);
  for (const x of [4.5, 27.5]) { ellipse(px, '#2b2d36', x, bar - 3, 3, 2.6); ellipse(px, '#cfe4f2', x, bar - 3.2, 2.2, 1.8); }
  rect(px, shade(red, -0.36), 6, top - 3, 20, front - 3); rect(px, red, 7, top - 3, 18, front - 4); rect(px, shade(red, 0.34), 8, top - 3, 16, 1); rect(px, '#fff6e2', 7, top + 4, 18, 1);
  if (front > 14) { rect(px, shade(red, -0.2), 7, top + 9, 18, 1); for (const x of [9, 21]) rect(px, '#ffb04a', x, top + 6, 2, 2); }
  ellipse(px, '#8a5f12', 16, top + 0.6, 4.4, 3.6); ellipse(px, '#fff6cf', 16, top + 0.2, 3.6, 3); dot(px, '#ffffff', 15, top - 1);
  rect(px, shade(red, -0.36), 11, low - 10, 10, 4); rect(px, shade(red, -0.1), 12, low - 10, 8, 3); rect(px, '#14151b', 12, low - 7, 8, 7); rect(px, '#5b606b', 14, low - 6, 4, 4); rect(px, '#c9ccd3', 15, low - 5, 2, 2);
  return px;
};

/** 가게 앞의 둥근 탁자와 플라스틱 의자. 맥주와 통닭이 올라가 있다. */
const table: Draw = (top, front) => {
  const px = slab(top, front, '#8b6a5a', '#5d4438'), k = top / 32, low = top + front, stool = '#3f8ad8';
  for (const [x, y] of [[5.5, 5.5], [26.5, 5.5], [5.5, 26.5], [26.5, 26.5]]) { ellipse(px, shade(stool, -0.4), x, y * k + 0.8, 5.4, 5.2 * k); ellipse(px, stool, x, y * k, 5, 4.8 * k); ellipse(px, shade(stool, 0.34), x - 0.6, y * k - 0.6, 3, 2.6 * k); }
  const cy = 16 * k; ellipse(px, '#7d1f1a', 16, cy + 1.2, 12, 11.6 * k); ellipse(px, '#e2483d', 16, cy, 12, 11.4 * k); ellipse(px, '#f2685a', 16, cy - 0.4, 10.4, 9.8 * k);
  ellipse(px, '#b8b2a6', 13, cy + 1.6 * k, 6.2, 4.8 * k); ellipse(px, '#fffaf0', 13, cy + 0.8 * k, 6, 4.6 * k); ellipse(px, '#8f4f14', 13, cy + 0.6 * k, 4.2, 3 * k); ellipse(px, '#f2ab4a', 12.6, cy, 3.4, 2.2 * k);
  rect(px, '#d99a1c', 20, Math.round(cy - 5 * k), 5, Math.round(7 * k)); rect(px, '#ffd45a', 20, Math.round(cy - 5 * k), 4, Math.round(7 * k)); rect(px, '#ffffff', 20, Math.round(cy - 7 * k), 5, 2); rect(px, '#e9e4d6', 25, Math.round(cy - 4 * k), 1, 3);
  rect(px, '#3c2b24', 1, top + 1, 30, front - 2); rect(px, '#c9ccd3', 14, top + 1, 4, front - 4); rect(px, '#8f939e', 17, top + 1, 1, front - 4); rect(px, '#8f939e', 10, low - 4, 12, 2);
  for (const x of [1, 22]) { rect(px, stool, x, top + 1, 9, 3); rect(px, shade(stool, -0.3), x, top + 4, 9, 1); rect(px, shade(stool, -0.1), x, top + 5, 2, front - 7); rect(px, shade(stool, -0.1), x + 7, top + 5, 2, front - 7); }
  return px;
};

/** 닭 얼굴이 그려진 둥근 간판. */
const sign: Draw = (top, front) => {
  const px = slab(top, front, '#a9adb8', '#747986'), k = top / 32, low = top + front, cy = top * 0.49;
  ellipse(px, '#5b606b', 16, cy + 1.2, 15.4, top * 0.485); ellipse(px, '#d8352f', 16, cy, 15.2, top * 0.48); ellipse(px, '#ff7a6b', 16, cy - 0.6, 14, top * 0.44); ellipse(px, '#ffd23f', 16, cy, 12.6, top * 0.4);
  // 볏 · 얼굴 · 부리 · 눈.
  const y = (v: number) => Math.round(cy + v * k); for (const [x, up] of [[12, -8], [15, -10], [18, -8]]) ellipse(px, '#d8352f', x + 0.6, cy + (up + 2) * k, 2.4, 3 * k);
  ellipse(px, '#c9b48e', 16, cy + 1.4 * k, 7.4, 6.6 * k); ellipse(px, '#fffaf0', 15.6, cy + 0.6 * k, 7, 6.2 * k);
  for (const x of [12, 18]) { rect(px, '#2b2430', x, y(-2), 2, 2); dot(px, '#ffffff', x, y(-2)); }
  rect(px, '#f08a2c', 14, y(1), 4, 2); rect(px, '#c96a22', 15, y(1) + 2, 2, 1); ellipse(px, '#d8352f', 16, cy + 6 * k, 1.8, 2 * k);
  rect(px, '#4b5059', 13, top + 1, 6, front - 3); rect(px, '#8b93a3', 14, top + 1, 1, front - 3); rect(px, '#4b5059', 8, low - 3, 16, 2);
  return px;
};

/** 거대 명훈카와에게 깔린 가게의 남은 자리: 벽돌 · 콘크리트 · 초록 옥상의 조각이 쌓여 있다. */
export const crazyRuin: Draw = (top, front) => {
  const px = slab(top, front, '#5a3f37', '#a9563f'), k = top / 32, hues = ['#c96a50', '#d98a6c', '#e3dccd', '#8f4a3a', '#78b893', '#b8b2a6', '#c96a50'];
  for (let i = 0; i < 44; i++) {
    const w = 4 + Math.floor(speck(i, 51) * 6), h = 3 + Math.floor(speck(i, 52) * 3), x = 1 + Math.floor(speck(i, 53) * (31 - w)), y = 1 + Math.floor(speck(i, 54) * (top - h - 2)), hex = hues[Math.floor(speck(i, 55) * hues.length)];
    rect(px, '#3c2823', x, y + 1, w, h); rect(px, hex, x, y, w, h - 1); rect(px, shade(hex, 0.28), x, y, w - 1, 1); rect(px, shade(hex, -0.24), x + w - 1, y, 1, h - 1);
  }
  // 비어져 나온 철근과 앞면의 벽돌 줄.
  for (const [x, y, n] of [[7, 5, 6], [22, 14, 7], [12, 24, 5]] as const) for (let i = 0; i < n; i++) { dot(px, '#2f333d', x + i, Math.round((y + i * 0.6) * k) + 1); dot(px, '#aab2c0', x + i, Math.round((y + i * 0.6) * k)); }
  for (let y = top + 3, row = 0; y < top + front - 1; y += 4, row++) { rect(px, '#7d3b2c', 1, y, 30, 1); for (let x = row % 2 ? 5 : 10; x < 31; x += 10) rect(px, '#7d3b2c', x, y - 3, 1, 3); }
  for (const [x, y] of [[9, 2], [10, 3], [10, 4], [11, 5], [12, 6], [21, 1], [20, 2], [20, 3]]) dot(px, '#3c2823', x, top + y);
  return px;
};

/** 간판에 쓰는 도트 글자(12줄). */
const LETTERS: Readonly<Record<string, readonly string[]>> = {
  원: ['...####...##', '..##..##..##', '..##..##..##', '...####...##', '..........##', '.########.##', '....##..####', '....##....##', '..##......##', '..##........', '..##........', '..##########'],
  조: ['..########..', '.....##.....', '.....##.....', '....####....', '...##..##...', '..##....##..', '.##......##.', '.....##.....', '.....##.....', '.....##.....', '############', '............'],
  통: ['..########..', '..##........', '..########..', '..##........', '..########..', '.....##.....', '############', '............', '...######...', '..##....##..', '..##....##..', '...######...'],
  닭: ['.######..##.', '.##......##.', '.##......##.', '.##......###', '.##......##.', '.######..##.', '.........##.', '.####.#####.', '....#.....#.', '.####.....#.', '.#........#.', '.####.....#.'],
  진: ['########..##', '...##.....##', '...##.....##', '..####....##', '.##..##...##', '##....##..##', '..........##', '..##......##', '..##........', '..##........', '..##........', '..##########'],
  짜: ['####.####.##', '.##...##..##', '.##...##..##', '.##...##..##', '####.####.##', '#..#.#..#.##', '#..#.#..#.##', '..........##', '..........##', '..........##', '..........##', '............'],
};
const wordWide = (word: string): number => [...word].reduce((sum, c) => sum + (c === ' ' ? 6 : 14), -2);
function write(px: OfficePixels, word: string, hex: string, x: number, y: number): void {
  for (const c of word) {
    LETTERS[c]?.forEach((row, dy) => [...row].forEach((on, dx) => { if (on === '#') dot(px, hex, x + dx, y + dy); }));
    x += c === ' ' ? 6 : 14;
  }
}

/** 통닭집마다의 간판과 색. 둘째가 '진짜' 원조다. */
const SHOPS = [
  { word: '원조 통닭', wall: '#d9694a', board: '#fff3d6', ink: '#d8352f', awning: '#e2483d' },
  { word: '진짜 원조 통닭', wall: '#e9b24a', board: '#c92f2a', ink: '#fff3d6', awning: '#2f7fc4' },
] as const;

/** 여러 칸짜리 통닭집 한 채(폭 w칸 · 깊이 h칸). 지붕에는 커다란 통닭이, 창 안에는 꼬치에 꿴 통닭이 있다. */
export function crazyShop(index: number, w: number, h: number, cellH: number, front: number): OfficePixels {
  const wide = w * 32, tall = h * cellH + front, face = front + 36, roof = tall - face, px = make(wide, tall), { word, wall, board, ink, awning } = SHOPS[index % SHOPS.length], mid = wide >> 1;
  // 초록 방수 칠을 한 옥상과 난간.
  rect(px, '#5e5a58', 0, 0, wide, roof + 1); rect(px, '#e9e4d8', 1, 1, wide - 2, roof - 1); rect(px, '#b8b2a6', 1, roof - 2, wide - 2, 2); rect(px, '#4f7f63', 5, 5, wide - 10, roof - 9); rect(px, '#78b893', 5, 7, wide - 10, roof - 11);
  for (let i = 0; i < 40; i++) rect(px, speck(i, 11) < 0.5 ? '#6aa984' : '#8bc8a3', 6 + Math.floor(speck(i, 12) * (wide - 14)), 8 + Math.floor(speck(i, 13) * (roof - 14)), 3, 1);
  // 왼쪽의 파란 물탱크, 오른쪽의 실외기 둘.
  const cy = roof * 0.52; ellipse(px, '#1f4a6b', 24, cy + 2, 12, Math.min(11, cy - 5)); ellipse(px, '#3f8fd0', 24, cy, 12, Math.min(11, cy - 5)); ellipse(px, '#6fb8ec', 23, cy - 1.4, 8.4, Math.min(7, cy - 9)); ellipse(px, '#1f4a6b', 24, cy - 0.6, 3.4, 2.4); ellipse(px, '#e9edf2', 24, cy - 1.2, 2.6, 1.7);
  for (const [i, x] of [wide - 38, wide - 22].entries()) { const y = Math.round(cy - 7 + i * 3); rect(px, '#6b7482', x, y + 2, 14, 10); rect(px, '#e3e8ee', x, y, 14, 9); ellipse(px, '#5b6574', x + 7, y + 4.4, 4.4, 3.4); ellipse(px, '#aab4c2', x + 7, y + 4.4, 1.6, 1.3); }
  // 지붕 위의 커다란 통닭.
  const ry = Math.min(15, roof * 0.3);
  ellipse(px, '#3f6a52', mid + 1, cy + 3.4, 29, ry); ellipse(px, '#c9ccd3', mid, cy + 2, 29, ry); ellipse(px, '#f6f8fb', mid, cy + 0.6, 27.6, ry - 1);
  for (const side of [-1, 1]) { for (let i = 0; i < 8; i++) rect(px, '#e0a550', mid + side * (13 + i) - 2, Math.round(cy + 1 + i * 0.5), 4, 4); ellipse(px, '#fffaf0', mid + side * 23, cy + 6, 3.4, 2.8); ellipse(px, '#d9cdb4', mid + side * 23, cy + 7.4, 2.6, 1.2); }
  ellipse(px, '#8f4f14', mid, cy + 0.8, 17.6, ry * 0.84); ellipse(px, '#d8842a', mid, cy - 0.6, 16.8, ry * 0.8); ellipse(px, '#f0a544', mid - 1, cy - 2, 13.4, ry * 0.58); ellipse(px, '#ffd08a', mid - 5, cy - ry * 0.34, 5.4, ry * 0.18);
  for (const side of [-1, 1]) { ellipse(px, '#8f4f14', mid + side * 11, cy + ry * 0.36, 6.6, ry * 0.42); ellipse(px, '#e2933a', mid + side * 11, cy + ry * 0.28, 6, ry * 0.36); }
  for (let y = 0; y < Math.round(ry * 0.7); y++) dot(px, '#b56d20', mid, Math.round(cy - ry * 0.3) + y);
  // 앞벽 · 간판 · 차양.
  rect(px, wall, 0, roof, wide, face); rect(px, '#5e5a58', 0, roof, wide, 1); rect(px, shade(wall, 0.24), 1, roof + 1, wide - 2, 1);
  for (let y = roof + 4; y < tall - 1; y += 4) for (let x = (y >> 2) % 2 ? 2 : 6; x < wide - 4; x += 9) rect(px, shade(wall, -0.12), x, y, 6, 1);
  const lines = roof + 3, long = Math.min(wide - 10, wordWide(word) + 34), left = mid - (long >> 1);
  rect(px, '#5a2620', left - 1, lines - 1, long + 2, 19); rect(px, board, left, lines, long, 17); rect(px, shade(board, -0.2), left, lines + 16, long, 1);
  for (let x = left + 2; x < left + long - 1; x += 6) { dot(px, '#ffe08a', x, lines); dot(px, '#ffe08a', x + 3, lines + 16); }
  write(px, word, ink, mid - (wordWide(word) >> 1), lines + 3);
  for (const side of [-1, 1]) { const x = side < 0 ? left + 9 : left + long - 10; ellipse(px, '#8f4f14', x + 0.5, lines + 8.6, 5.4, 5); ellipse(px, '#f2ab4a', x, lines + 8, 4.6, 4.2); rect(px, '#fffaf0', x + side * 5 - 1, lines + 11, 3, 3); }
  const eave = lines + 20, drop = Math.max(8, Math.round(face * 0.18));
  for (let x = 4; x < wide - 4; x += 8) { const hex = ((x - 4) >> 3) % 2 ? '#fff6ea' : awning; rect(px, hex, x, eave, 8, drop); rect(px, shade(hex, -0.22), x, eave + drop - 2, 8, 2); ellipse(px, hex, x + 4, eave + drop, 4, 2.6); }
  rect(px, shade(awning, -0.4), 4, eave, wide - 8, 1);
  // 창 안의 꼬치구이, 유리문, 불 켜진 자리.
  const sill = eave + drop + 3, deep = tall - 3 - sill, bay = mid - 26;
  rect(px, '#4a2a22', 8, sill, bay - 6, deep); rect(px, '#7a3216', 9, sill + 1, bay - 8, deep - 2); rect(px, '#ff9a3c', 9, tall - 6, bay - 8, 2);
  for (let y = sill + 4; y < tall - 6; y += 7) { rect(px, '#c9ccd3', 9, y, bay - 8, 1); for (let x = 14; x < bay - 2; x += 10) { ellipse(px, '#8f4f14', x + 0.4, y + 0.6, 4, 2.8); ellipse(px, '#f2ab4a', x, y, 3.4, 2.2); } }
  rect(px, '#4a2a22', wide - bay - 2, sill, bay - 6, deep); rect(px, '#ffe49a', wide - bay - 1, sill + 1, bay - 8, deep - 2); rect(px, '#fff6d6', wide - bay - 1, sill + 1, bay - 8, 1);
  for (let x = wide - bay + 5; x < wide - 12; x += 11) { ellipse(px, '#c98f4a', x, tall - 6, 3.2, 3.4); rect(px, '#a86a3a', x - 4, tall - 5, 8, 2); }
  rect(px, '#4a2a22', mid - 14, sill - 1, 28, deep + 2); rect(px, '#8fd0ee', mid - 12, sill + 1, 11, deep - 1); rect(px, '#8fd0ee', mid + 1, sill + 1, 11, deep - 1); rect(px, '#d8f2fd', mid - 11, sill + 2, 3, deep - 4); rect(px, '#d8f2fd', mid + 2, sill + 2, 3, deep - 4); rect(px, '#f4efe2', mid - 3, sill + Math.round(deep / 2), 1, 4); rect(px, '#f4efe2', mid + 2, sill + Math.round(deep / 2), 1, 4);
  rect(px, '#4a2a22', 0, roof, 1, face); rect(px, '#4a2a22', wide - 1, roof, 1, face); rect(px, '#4a2a22', 0, tall - 2, wide, 2);
  return px;
}

// ── 바닥에 칠한 것 ────────────────────────────────────────────────────────────

/** 아스팔트를 깐다. 자리와 크기는 칸이고, 둘레에는 연석을 두른다(판의 끝에 닿은 쪽은 빼고). */
function asphalt(px: OfficePixels, x0: number, z0: number, w: number, h: number): void {
  const left = x0 * 32, top = z0 * 32, right = left + w * 32, low = top + h * 32;
  for (let y = top; y < low; y++) for (let x = left; x < right; x++) { const n = speck(x >> 1, y >> 1, 3); dot(px, n < 0.05 ? '#747a86' : n > 0.95 ? '#585d69' : '#666c78', x, y); }
}
/** 길의 가장자리: 밝은 연석과 그 안쪽 그늘. along 이 'x' 면 가로줄이다. */
function curb(px: OfficePixels, along: 'x' | 'z', at: number, from: number, to: number, inward: 1 | -1): void {
  const long = to - from;
  if (along === 'x') { rect(px, '#dfe3e6', from, at - (inward > 0 ? 3 : 0), long, 3); rect(px, '#4d525d', from, inward > 0 ? at : at - 1, long, 1); } else { rect(px, '#dfe3e6', at - (inward > 0 ? 3 : 0), from, 3, long); rect(px, '#4d525d', inward > 0 ? at : at - 1, from, 1, long); }
}

/** 흙길: 가장자리가 들쭉날쭉한 갈색 띠와 바큇자국. */
function track(px: OfficePixels, along: 'x' | 'z', middle: number, from: number, to: number): void {
  for (let i = from; i < to; i++) {
    const half = 12 + Math.round(speck(i >> 2, middle, 21) * 4);
    for (let j = -half; j <= half; j++) {
      const [x, y] = along === 'x' ? [i, middle + j] : [middle + j, i], n = speck(x >> 1, y >> 1, 22);
      dot(px, Math.abs(j) > half - 2 ? '#a48a5c' : Math.abs(Math.abs(j) - 6) <= 1 && (i >> 1) % 3 ? '#8f744a' : n < 0.07 ? '#c9ab78' : n > 0.94 ? '#957a4e' : '#b2935f', x, y);
    }
  }
}

/** 맵마다 바닥 무늬 위에 덧칠하는 것. 그림판은 한 칸이 32점이다. */
export const CRAZY_PAINT: Readonly<Partial<Record<CrazyMapId, (px: OfficePixels) => void>>> = {
  drill(px) {
    // 마른 풀포기.
    for (let i = 0; i < 260; i++) { const x = Math.floor(speck(i, 31) * px.w), y = Math.floor(speck(i, 32) * px.h), hex = speck(i, 33) < 0.6 ? '#9fae5e' : '#d8cf94'; dot(px, hex, x, y); dot(px, hex, x + 1, y - 1); dot(px, hex, x + 2, y); }
    track(px, 'z', 4 * 32 + 16, 0, px.h); track(px, 'z', 16 * 32 + 16, 0, px.h); track(px, 'x', 7 * 32 + 16, 0, px.w);
  },
  road(px) {
    asphalt(px, 8, 0, 3, 15); curb(px, 'z', 8 * 32, 0, px.h, 1); curb(px, 'z', 11 * 32, 0, px.h, -1);
    const crossings = [2, 7, 12];
    for (let y = 6; y < px.h; y += 22) if (!crossings.some((z) => y + 12 > z * 32 - 6 && y < z * 32 + 38)) rect(px, '#ffd35a', 9 * 32 + 15, y, 2, 12);
    for (const z of crossings) for (let x = 8 * 32 + 6; x < 11 * 32 - 6; x += 12) rect(px, '#eef0ec', x, z * 32 + 3, 7, 26);
    // 횡단보도 앞의 노란 점자 블록.
    for (const z of crossings) for (const x of [7, 11]) { rect(px, '#e8b93c', x * 32 + 4, z * 32 + 4, 24, 24); for (let b = 7; b < 26; b += 5) for (let a = 7; a < 26; a += 5) { rect(px, '#c4932a', x * 32 + a, z * 32 + b + 1, 2, 2); rect(px, '#ffdf7e', x * 32 + a, z * 32 + b, 2, 2); } }
  },
  beach(px) {
    // 바람이 지나간 모래 물결.
    for (let y = 9; y < px.h - 60; y += 19) for (let x = 0; x < px.w; x++) { const on = y + Math.round(Math.sin(x / 17 + y) * 2.4); if (speck(x >> 3, y, 41) > 0.36) { dot(px, '#dcc48a', x, on); dot(px, '#fdf3d0', x, on + 1); } }
    for (const [x, y] of [[40, 120], [470, 60], [210, 250], [350, 330], [90, 380], [500, 270]]) { ellipse(px, '#f3b9a4', x, y, 3.4, 2.8); dot(px, '#fff1e6', x - 1, y - 1); dot(px, '#d98f78', x + 1, y + 1); }
    // 맨 아래로 밀려드는 물결.
    for (let x = 0; x < px.w; x++) {
      const edge = px.h - 34 + Math.round(Math.sin(x / 23) * 5 + Math.sin(x / 9 + 1) * 2);
      for (let y = edge - 9; y < px.h; y++) if (y >= 0) dot(px, y < edge ? '#d8bd82' : y < edge + 3 ? '#fbffff' : y < edge + 5 ? '#c9f0ef' : (y - edge) % 9 === 0 && speck(x >> 2, y, 42) > 0.5 ? '#c9f0ef' : y > edge + 19 ? '#6cc4d6' : '#8ed8df', x, y);
    }
  },
  chicken(px) {
    asphalt(px, 0, 6, 19, 3); asphalt(px, 8, 0, 3, 15);
    for (const [from, to] of [[0, 8 * 32], [11 * 32, px.w]]) { curb(px, 'x', 6 * 32, from, to, 1); curb(px, 'x', 9 * 32, from, to, -1); }
    for (const [from, to] of [[0, 6 * 32], [9 * 32, px.h]]) { curb(px, 'z', 8 * 32, from, to, 1); curb(px, 'z', 11 * 32, from, to, -1); }
    for (let x = 8; x < px.w; x += 24) if (x + 12 < 8 * 32 - 4 || x > 11 * 32 + 4) rect(px, '#eef0ec', x, 7 * 32 + 15, 12, 2);
    for (let y = 8; y < px.h; y += 24) if (y + 12 < 6 * 32 - 4 || y > 9 * 32 + 4) rect(px, '#eef0ec', 9 * 32 + 15, y, 2, 12);
    // 네거리의 노란 빗금과 맨홀.
    for (let y = 6 * 32 + 8; y < 9 * 32 - 8; y++) for (let x = 8 * 32 + 8; x < 11 * 32 - 8; x++) if ((x + y) % 22 < 2 || (x - y + 990) % 22 < 2) dot(px, '#c9a13a', x, y);
    for (const [x, y] of [[5 * 32 + 16, 6 * 32 + 18], [13 * 32 + 16, 8 * 32 + 12]]) { ellipse(px, '#43474f', x, y, 9, 8); ellipse(px, '#7d828d', x, y - 0.6, 8, 7); for (let i = -4; i <= 4; i += 4) rect(px, '#565b66', x - 5, y + i, 10, 1); }
  },
};

export const DRILL: Blocks = { box: camo, push: drum, hard: bunker, post: tires };
export const ROAD: Blocks = { box: barricade, push: taxi, hard: tower, post: street };
export const BEACH: Blocks = { box: castle, push: ball, hard: rock, post: parasol };
export const CHICKEN: Blocks = { box: bucket, push: scooter, hard: table, post: sign };
