/**
 * 맵마다의 블록 그림: 부서지는 것 · 부서지고 밀리는 것 · 막힌 것 둘. 위에서 본 면(32×top)과 앞면(32×front)을 이어 붙인 한 장이다.
 * 막힌 것은 칸을 꽉 채워 지나갈 수 없어 보이게 하고, 밀리는 것은 발밑에 바퀴나 둥근 몸을 보여 '굴러갈 것 같게' 그린다.
 */
import { createOfficePixels as make, fillOfficeRect as rect, officeShade as shade } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';
import type { CrazyMapId } from '../rules/types.ts';
import { dot, ellipse } from './crazyBrush.ts';

export type CrazyBlockKey = 'box' | 'push' | 'hard' | 'post';
type Draw = (top: number, front: number) => OfficePixels;

/** 위와 앞을 칠하고 모서리를 두른 네모 덩이. */
function slab(top: number, front: number, a: string, b: string): OfficePixels {
  const px = make(32, top + front);
  rect(px, a, 0, 0, 32, top);
  rect(px, shade(a, 0.22), 1, 1, 30, 1); rect(px, shade(a, 0.22), 1, 1, 1, top - 2);
  rect(px, shade(a, -0.32), 0, 0, 32, 1); rect(px, shade(a, -0.32), 0, 0, 1, top); rect(px, shade(a, -0.32), 31, 0, 1, top);
  rect(px, b, 0, top, 32, front);
  rect(px, shade(a, 0.3), 0, top, 32, 1);
  rect(px, shade(b, -0.32), 0, top + 1, 1, front - 1); rect(px, shade(b, -0.32), 31, top + 1, 1, front - 1); rect(px, shade(b, -0.36), 0, top + front - 1, 32, 1);
  return px;
}

/** 바퀴 둘. */
function wheels(px: OfficePixels, low: number, left = 4, right = 24): void {
  for (const x of [left, right]) { rect(px, '#23252e', x, low - 3, 4, 3); dot(px, '#8a8fa0', x + 1, low - 2); }
}

// ── 사무실 · 창고 · 테라스 ────────────────────────────────────────────────────

/** 택배 상자. */
const parcel: Draw = (top, front) => {
  const px = make(32, top + front), a = '#cf9f66', b = '#a97943', mid = Math.round(top / 2);
  rect(px, a, 0, 0, 32, top);
  rect(px, shade(a, 0.12), 1, 1, 30, 1); rect(px, shade(a, 0.12), 1, 1, 1, top - 2);
  rect(px, shade(a, -0.24), 0, 0, 32, 1); rect(px, shade(a, -0.24), 0, 0, 1, top); rect(px, shade(a, -0.24), 31, 0, 1, top);
  rect(px, shade(a, -0.2), 1, mid, 30, 1); rect(px, shade(a, 0.1), 1, mid + 1, 30, 1);
  rect(px, '#ecdcb2', 12, 1, 8, top - 1); rect(px, '#d9c590', 12, 1, 1, top - 1); rect(px, '#d9c590', 19, 1, 1, top - 1); rect(px, '#d2bd87', 12, mid, 8, 1);
  rect(px, b, 0, top, 32, front);
  rect(px, shade(a, 0.22), 1, top, 30, 1);
  rect(px, '#d3bd85', 12, top, 8, 5); rect(px, '#bda56c', 12, top + 5, 8, 1);
  rect(px, shade(b, -0.28), 0, top, 1, front); rect(px, shade(b, -0.28), 31, top, 1, front); rect(px, shade(b, -0.34), 0, top + front - 1, 32, 1);
  // 옆의 '위로' 화살표 두 개.
  for (const x of [23, 27]) { dot(px, shade(b, -0.34), x + 1, top + 4); rect(px, shade(b, -0.34), x, top + 5, 3, 1); rect(px, shade(b, -0.34), x + 1, top + 6, 1, 4); }
  rect(px, shade(b, 0.18), 4, top + 5, 6, 1); rect(px, shade(b, 0.18), 4, top + 7, 4, 1);
  return px;
};

/** 바퀴 달린 서랍장. */
const drawer: Draw = (top, front) => {
  const px = make(32, top + front), a = '#8cc7ba', b = '#5f978b';
  rect(px, a, 2, 1, 28, top - 2);
  rect(px, shade(a, 0.22), 3, 2, 26, 1); rect(px, shade(a, 0.22), 3, 2, 1, top - 4);
  rect(px, shade(a, -0.26), 2, 1, 28, 1); rect(px, shade(a, -0.26), 2, 1, 1, top - 2); rect(px, shade(a, -0.26), 29, 1, 1, top - 2);
  // 위에 올려 둔 서류와 볼펜.
  const paper = Math.min(14, top - 14);
  rect(px, '#f4f1ea', 8, 8, 12, paper); rect(px, '#d9d3c7', 8, 7 + paper, 12, 1);
  for (let i = 0; i < Math.min(4, (paper - 4) >> 1); i++) rect(px, '#b9b3a6', 10, 11 + i * 2, 8 - (i % 2) * 2, 1);
  rect(px, '#e0675a', 22, 9, 1, Math.min(9, paper - 1)); dot(px, '#7a2f27', 22, 9 + Math.min(9, paper - 1));
  rect(px, b, 2, top - 1, 28, front - 2);
  rect(px, shade(a, 0.3), 3, top - 1, 26, 1);
  rect(px, shade(b, -0.24), 4, top + 1, 24, 4); rect(px, shade(b, 0.1), 5, top + 2, 22, 2); rect(px, '#e9e6da', 13, top + 2, 6, 1);
  rect(px, shade(b, -0.24), 4, top + 6, 24, 4); rect(px, shade(b, 0.1), 5, top + 7, 22, 2); rect(px, '#e9e6da', 13, top + 7, 6, 1);
  wheels(px, top + front);
  return px;
};

/** 철제 캐비닛. */
const cabinet: Draw = (top, front) => {
  const a = '#9aa2b8', b = '#5d6479', px = slab(top, front, a, b);
  rect(px, shade(a, -0.1), 4, 4, 24, top - 8); rect(px, shade(a, 0.1), 5, 5, 22, 1);
  for (const [x, y] of [[2, 2], [28, 2], [2, top - 4], [28, top - 4]]) { rect(px, shade(a, -0.3), x, y, 2, 2); dot(px, shade(a, 0.35), x, y); }
  rect(px, shade(b, -0.34), 15, top + 1, 2, front - 2);
  for (let i = 0; i < 3; i++) { rect(px, shade(b, -0.28), 4, top + 4 + i * 2, 8, 1); rect(px, shade(b, -0.28), 20, top + 4 + i * 2, 8, 1); }
  rect(px, '#e3c66d', 12, top + front - 4, 2, 2); rect(px, '#e3c66d', 18, top + front - 4, 2, 2);
  return px;
};

/** 네모난 화분. 잎의 색은 사무실 화분과 같다. */
const planter: Draw = (top, front) => {
  const px = make(32, top + front), pot = '#c8664a', wall = shade(pot, -0.2), k = top / 32;
  rect(px, pot, 0, 0, 32, top);
  rect(px, shade(pot, 0.24), 1, 1, 30, 1); rect(px, shade(pot, 0.24), 1, 1, 1, top - 2);
  rect(px, shade(pot, -0.36), 0, 0, 32, 1); rect(px, shade(pot, -0.36), 0, 0, 1, top); rect(px, shade(pot, -0.36), 31, 0, 1, top);
  rect(px, '#4a3226', 3, 3, 26, top - 6);
  rect(px, wall, 0, top, 32, front);
  rect(px, shade(pot, 0.3), 0, top, 32, 1); rect(px, shade(wall, -0.12), 1, top + 3, 30, 1);
  rect(px, shade(wall, -0.32), 0, top + 1, 1, front - 1); rect(px, shade(wall, -0.32), 31, top + 1, 1, front - 1); rect(px, shade(wall, -0.36), 0, top + front - 1, 32, 1);
  leaves(px, k);
  // 작은 꽃.
  for (const [hex, x, y] of [['#ffe08a', 12, 9], ['#ffd1dc', 25, 13], ['#ffe08a', 19, 22], ['#ffd1dc', 5, 15]] as const) { const at = Math.round(y * k); rect(px, hex, x - 1, at, 3, 1); rect(px, hex, x, at - 1, 1, 3); dot(px, '#d98a4a', x, at); }
  return px;
};

/** 칸 하나를 덮는 잎 무더기. k 는 세로로 눌린 만큼. */
function leaves(px: OfficePixels, k: number, [deep, mid, light, shine] = ['#3c6f49', '#4f8a5b', '#63a56e', '#86c08c']): void {
  const leaf = (hex: string, x: number, y: number, rx: number, ry: number) => ellipse(px, hex, x, y * k, rx, ry * k);
  for (const [x, y] of [[8, 9], [24, 8], [16, 17], [8, 24], [24, 24]]) leaf(deep, x, y, 7, 7);
  for (const [x, y] of [[9, 8], [23, 7], [16, 15], [9, 22], [23, 23]]) leaf(mid, x, y, 5.6, 5.2);
  for (const [x, y] of [[8, 6], [22, 5], [15, 13], [8, 20], [22, 21]]) leaf(light, x, y, 3.2, 2.8);
  for (const [x, y] of [[7, 5], [21, 4], [14, 12], [7, 19], [21, 20]]) rect(px, shine, x, Math.round(y * k), 2, 1);
}

// ── 서교동 골목 ───────────────────────────────────────────────────────────────

/** 벽돌 더미. */
const bricks: Draw = (top, front) => {
  const a = '#e59a63', b = '#bd6d42', px = slab(top, front, a, b), seam = shade(a, -0.26), low = shade(b, -0.28);
  for (let y = 8, row = 0; y < top; y += 8, row++) rect(px, seam, 1, y, 30, 1);
  for (let y = 1, row = 0; y < top - 1; y += 8, row++) for (let x = row % 2 ? 8 : 16; x < 31; x += 16) { rect(px, seam, x, y, 1, Math.min(7, top - 1 - y)); rect(px, shade(a, 0.2), x + 2, y + 1, 5, 1); }
  for (let y = top + 5, row = 0; y < top + front - 1; y += 5, row++) rect(px, low, 1, y, 30, 1);
  for (let y = top + 1, row = 0; y < top + front - 1; y += 5, row++) for (let x = row % 2 ? 6 : 13; x < 31; x += 13) rect(px, low, x, y, 1, Math.min(4, top + front - 1 - y));
  return px;
};

/** 바퀴 달린 초록 쓰레기통. */
const bin: Draw = (top, front) => {
  const px = make(32, top + front), a = '#6cbf72', b = '#3f8a51', low = top + front;
  rect(px, a, 3, 1, 26, top - 2); rect(px, shade(a, 0.26), 4, 2, 24, 1); rect(px, shade(a, 0.26), 4, 2, 1, top - 4);
  rect(px, shade(a, -0.34), 3, 1, 26, 1); rect(px, shade(a, -0.34), 3, 1, 1, top - 2); rect(px, shade(a, -0.34), 28, 1, 1, top - 2);
  rect(px, shade(a, -0.16), 6, 5, 20, top - 11); rect(px, shade(a, 0.12), 7, 6, 18, 1);
  // 재활용 화살표.
  const cy = Math.round(top / 2) - 1;
  rect(px, '#f2fbef', 13, cy - 4, 6, 2); rect(px, '#f2fbef', 11, cy + 1, 2, 4); rect(px, '#f2fbef', 13, cy + 4, 7, 2); rect(px, '#f2fbef', 19, cy - 2, 2, 4); dot(px, '#f2fbef', 12, cy - 2); dot(px, '#f2fbef', 20, cy + 3);
  rect(px, '#2f6b40', 9, top - 3, 14, 2);
  rect(px, b, 4, top - 1, 24, front - 1); rect(px, shade(a, 0.3), 3, top - 1, 26, 2);
  rect(px, shade(b, -0.24), 8, top + 3, 2, front - 6); rect(px, shade(b, -0.24), 15, top + 3, 2, front - 6); rect(px, shade(b, -0.24), 22, top + 3, 2, front - 6);
  rect(px, shade(b, -0.34), 4, low - 3, 24, 1);
  wheels(px, low, 5, 23);
  return px;
};

/** 지붕 있는 집. */
const house = (roof: string, wall: string): Draw => (top, front) => {
  const px = make(32, top + front), low = top + front, ridge = Math.round(top * 0.42), dark = shade(roof, -0.2);
  rect(px, roof, 0, 0, 32, ridge); rect(px, dark, 0, ridge, 32, top - ridge);
  // 기와 줄: 위쪽은 밝고 아래쪽은 그늘졌다.
  for (let y = 4; y < ridge; y += 4) for (let x = (y / 4) % 2 ? 0 : 3; x < 32; x += 6) rect(px, shade(roof, -0.16), x, y, 4, 1);
  for (let y = ridge + 5; y < top - 1; y += 4) for (let x = (y % 8) > 3 ? 1 : 4; x < 32; x += 6) rect(px, shade(dark, -0.2), x, y, 4, 1);
  rect(px, shade(roof, 0.34), 0, ridge - 1, 32, 2); rect(px, shade(roof, -0.4), 0, ridge + 1, 32, 1);
  rect(px, shade(roof, -0.42), 0, 0, 32, 1); rect(px, shade(roof, -0.42), 0, 0, 1, top); rect(px, shade(roof, -0.42), 31, 0, 1, top);
  // 굴뚝.
  rect(px, '#8e7a72', 22, 3, 6, 5); rect(px, '#c3b0a5', 22, 3, 6, 2); rect(px, '#4b3f42', 23, 4, 4, 1);
  rect(px, wall, 1, top, 30, front); rect(px, shade(roof, -0.46), 0, top, 32, 2); rect(px, shade(wall, -0.3), 1, top + 2, 30, 1);
  rect(px, shade(wall, -0.36), 0, top + 2, 1, front - 2); rect(px, shade(wall, -0.36), 31, top + 2, 1, front - 2); rect(px, shade(wall, -0.42), 0, low - 1, 32, 1);
  const door = Math.min(front - 5, 13), pane = Math.min(front - 7, 8);
  rect(px, '#5c4130', 12, low - 1 - door, 8, door); rect(px, '#8a6247', 13, low - door, 6, door - 1); dot(px, '#ffe08a', 17, low - 1 - (door >> 1));
  for (const x of [3, 23]) { rect(px, '#4b5468', x, top + 4, 6, pane); rect(px, '#ffe9a6', x + 1, top + 5, 4, pane - 2); rect(px, '#4b5468', x + 3, top + 4, 1, pane); }
  return px;
};

// ── 택배 물류센터 ─────────────────────────────────────────────────────────────

/** 짐을 실은 롤테이너. */
const cart: Draw = (top, front) => {
  const px = make(32, top + front), steel = '#8f99ad', low = top + front;
  rect(px, '#5a6377', 2, 1, 28, top - 2); rect(px, steel, 2, 1, 28, 2); rect(px, steel, 2, 1, 2, top - 2); rect(px, steel, 28, 1, 2, top - 2); rect(px, shade(steel, 0.3), 3, 1, 26, 1);
  const cut = Math.round(top * 0.5);
  for (const [hex, x, y, w, h] of [['#d6a56a', 5, 4, 12, cut - 4], ['#e8dcc0', 18, 4, 9, cut - 6], ['#c98f55', 5, cut + 1, 9, top - cut - 4], ['#7fb4d8', 15, cut, 12, top - cut - 3]] as const) {
    rect(px, hex, x, y, w, h); rect(px, shade(hex, 0.28), x, y, w, 1); rect(px, shade(hex, -0.3), x, y + h - 1, w, 1); rect(px, shade(hex, -0.3), x + w - 1, y, 1, h); rect(px, shade(hex, 0.4), x + (w >> 1) - 1, y, 2, h - 1);
  }
  rect(px, '#4a5265', 2, top - 1, 28, front - 2);
  for (const [hex, x, w] of [['#b9824c', 4, 11], ['#6a9fc4', 16, 12]] as const) { rect(px, hex, x, top + 1, w, front - 5); rect(px, shade(hex, 0.24), x, top + 1, w, 1); }
  for (let x = 2; x < 31; x += 5) rect(px, steel, x, top - 1, 1, front - 3);
  rect(px, shade(steel, 0.2), 2, top - 1, 28, 1); rect(px, steel, 2, low - 4, 28, 1);
  wheels(px, low);
  return px;
};

/** 주황 들보의 선반. */
const rack: Draw = (top, front) => {
  const px = slab(top, front, '#5b6b8c', '#39435c'), cut = Math.round(top / 2);
  for (const [hex, x, y, w, h] of [['#cf9f66', 3, 3, 12, cut - 4], ['#e0c79a', 17, 3, 12, cut - 4], ['#e0c79a', 3, cut + 1, 9, top - cut - 4], ['#cf9f66', 14, cut + 1, 15, top - cut - 4]] as const) {
    rect(px, hex, x, y, w, h); rect(px, shade(hex, 0.2), x, y, w, 1); rect(px, shade(hex, -0.26), x, y + h - 1, w, 1); rect(px, '#f3e7c4', x + (w >> 1) - 1, y, 3, h - 1);
  }
  rect(px, '#f08a3c', 0, top, 32, 3); rect(px, '#ffb877', 0, top, 32, 1);
  const gap = front - 5;
  rect(px, '#b9824c', 4, top + 4, 10, gap - 1); rect(px, '#8b9cb8', 17, top + 4, 11, gap - 1); rect(px, '#d8a56a', 4, top + 4, 10, 1); rect(px, '#b6c4da', 17, top + 4, 11, 1);
  rect(px, '#2f6fb4', 0, top, 2, front); rect(px, '#2f6fb4', 30, top, 2, front);
  return px;
};

/** 노랑 · 검정 줄을 두른 기둥. */
const pillar: Draw = (top, front) => {
  const px = slab(top, front, '#c9ccd3', '#8f939e');
  rect(px, '#b4b8c2', 6, 5, 20, top - 10); rect(px, '#dfe2e8', 7, 6, 18, 1);
  const stripe = (x: number, y: number, w: number, h: number) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) dot(px, (x + i + y + j) % 8 < 4 ? '#ffd23f' : '#2b2a33', x + i, y + j); };
  stripe(1, 1, 30, 3); stripe(1, top - 4, 30, 3); stripe(1, 4, 3, top - 8); stripe(28, 4, 3, top - 8);
  stripe(1, top + 2, 30, Math.min(8, front - 5));
  return px;
};

// ── 화장실 ────────────────────────────────────────────────────────────────────

/** 두루마리 휴지 묶음. */
const rolls: Draw = (top, front) => {
  const px = slab(top, front, '#cfe4f2', '#a9c6da'), k = top / 32;
  for (const [x, y] of [[8.5, 9], [23.5, 9], [8.5, 23.5], [23.5, 23.5]]) {
    ellipse(px, '#b8c9d6', x, y * k + 0.8, 6.9, 6.7 * k); ellipse(px, '#ffffff', x, y * k, 6.7, 6.4 * k); ellipse(px, '#e3ebf1', x, y * k, 4.2, 4 * k); ellipse(px, '#ffffff', x, y * k, 3.4, 3.2 * k); ellipse(px, '#a97f57', x, y * k, 1.8, 1.7 * k);
  }
  for (const x of [2, 17]) { rect(px, '#f6fafc', x, top + 2, 13, front - 4); rect(px, '#ffffff', x, top + 2, 13, 1); rect(px, '#d5e1ea', x + 11, top + 2, 2, front - 4); }
  rect(px, '#5aa6dc', 1, top + Math.round(front / 2) - 1, 30, 3); rect(px, '#9fd0f2', 1, top + Math.round(front / 2) - 1, 30, 1);
  return px;
};

/** 바퀴 달린 노란 청소통. */
const bucket: Draw = (top, front) => {
  const px = make(32, top + front), a = '#ffce3d', b = '#d79a1f', low = top + front, cy = top / 2;
  ellipse(px, shade(a, -0.34), 16, cy, 14.5, cy - 0.5); ellipse(px, a, 16, cy, 13.4, cy - 1.6); ellipse(px, shade(a, -0.26), 16, cy + 0.6, 11, cy - 4); ellipse(px, '#7fc4e4', 16, cy + 1.2, 10, cy - 5.2); ellipse(px, '#b9e4f5', 12.5, cy - 1.5, 3.4, 1.5);
  for (const [x, y] of [[19, 3], [22, 0], [15, 4], [11, 3]]) ellipse(px, '#f3fbff', x, cy + y, 1.7, 1.4);
  // 걸쳐 둔 대걸레 자루.
  for (let i = 0; i < 16; i++) rect(px, i < 13 ? '#c58a4d' : '#eef3f6', 25 - i, 2 + Math.round(i * (top / 40)), 2, 2);
  rect(px, b, 3, top - 5, 26, front + 2); rect(px, a, 3, top - 5, 26, 2); rect(px, shade(b, -0.24), 3, top - 3, 2, front); rect(px, shade(b, -0.24), 27, top - 3, 2, front);
  rect(px, '#2b2a33', 13, top, 7, 1); rect(px, '#2b2a33', 14, top + 1, 5, Math.min(4, front - 7)); rect(px, a, 16, top + 1, 1, 3);
  rect(px, shade(b, -0.34), 3, low - 3, 26, 1);
  wheels(px, low, 5, 23);
  return px;
};

/** 타일을 두른 세면대. */
const basin: Draw = (top, front) => {
  const a = '#6fb0bd', b = '#4a8593', px = slab(top, front, a, b), cy = top * 0.56;
  for (let x = 8; x < 31; x += 8) rect(px, '#5b9aa8', x, 1, 1, top - 1);
  for (let y = 8; y < top; y += 8) rect(px, '#5b9aa8', 1, y, 30, 1);
  ellipse(px, '#3f7886', 16, cy + 0.6, 11.4, top * 0.31); ellipse(px, '#ffffff', 16, cy, 11, top * 0.29); ellipse(px, '#bfe3f1', 16, cy + 0.8, 8.8, top * 0.21); ellipse(px, '#e5f6fc', 12.4, cy - 1, 2.8, 1.4); rect(px, '#5f7f90', 15, Math.round(cy) + 1, 2, 2);
  rect(px, '#98a5b2', 14, 2, 4, 6); rect(px, '#d8e0e8', 14, 2, 2, 6); rect(px, '#d8e0e8', 15, 7, 2, 3); rect(px, '#e2574c', 9, 3, 3, 2); rect(px, '#4a90d9', 20, 3, 3, 2);
  for (let x = 6; x < 31; x += 8) rect(px, shade(b, -0.18), x, top + 1, 1, front - 2);
  for (let y = top + 6; y < top + front - 1; y += 6) rect(px, shade(b, -0.18), 1, y, 30, 1);
  return px;
};

// ── 해적선 ────────────────────────────────────────────────────────────────────

/** 나무 궤짝. */
const crate: Draw = (top, front) => {
  const a = '#c98f52', b = '#96622f', px = slab(top, front, a, b), edge = shade(a, -0.24), light = shade(a, 0.2);
  for (let y = 6; y < top; y += 5) rect(px, edge, 1, y, 30, 1);
  // 테두리 널과 빗장.
  rect(px, light, 1, 1, 30, 4); rect(px, light, 1, top - 5, 30, 4); rect(px, light, 1, 1, 4, top - 2); rect(px, light, 27, 1, 4, top - 2);
  rect(px, edge, 5, 5, 22, 1); rect(px, edge, 5, top - 6, 22, 1); rect(px, edge, 5, 5, 1, top - 10); rect(px, edge, 26, 5, 1, top - 10);
  for (let i = 0; i < top - 10; i++) { const x = 6 + Math.round((i / (top - 11)) * 17); rect(px, light, x, 5 + i, 4, 1); dot(px, edge, x + 4, 5 + i); dot(px, edge, x - 1, 5 + i); }
  for (const [x, y] of [[2, 2], [28, 2], [2, top - 4], [28, top - 4]]) rect(px, '#5a4a3a', x, y, 2, 2);
  for (let x = 6; x < 31; x += 6) rect(px, shade(b, -0.24), x, top + 1, 1, front - 2);
  rect(px, shade(b, 0.2), 1, top + 2, 30, 2); rect(px, shade(b, 0.2), 1, top + front - 5, 30, 2);
  return px;
};

/** 구르는 술통. */
const barrel: Draw = (top, front) => {
  const px = make(32, top + front), a = '#b87a41', b = '#8a5527', iron = '#596173', low = top + front, cy = top / 2;
  rect(px, b, 2, Math.round(cy), 28, low - Math.round(cy) - 1); rect(px, b, 4, low - 1, 24, 1);
  for (let x = 6; x < 30; x += 5) rect(px, shade(b, -0.26), x, Math.round(cy), 1, low - Math.round(cy) - 1);
  rect(px, shade(b, 0.2), 9, top, 3, front - 1);
  for (const y of [top + 1, low - 5]) { rect(px, iron, 2, y, 28, 3); rect(px, shade(iron, 0.34), 2, y, 28, 1); }
  ellipse(px, iron, 16, cy, 14.6, cy - 0.4); ellipse(px, shade(iron, 0.3), 16, cy - 0.5, 13.8, cy - 1.3); ellipse(px, a, 16, cy, 12.6, cy - 2.4);
  for (let y = 5; y < top - 4; y += 5) { const half = Math.round(12 * Math.sqrt(Math.max(0, 1 - ((y - cy) / (cy - 2.4)) ** 2))); rect(px, shade(a, -0.24), 16 - half, y, half * 2, 1); }
  ellipse(px, '#4a2f1a', 16, cy, 2.6, 2.2); ellipse(px, '#d8a56a', 15.6, cy - 0.5, 1.6, 1.2);
  return px;
};

/** 앞을 겨눈 대포. */
const cannon: Draw = (top, front) => {
  const px = slab(top, front, '#8a5f3a', '#5f3f26'), iron = '#3b4152', low = top + front;
  for (let y = 6; y < top; y += 6) rect(px, '#6f4a2c', 1, y, 30, 1);
  rect(px, shade(iron, -0.3), 7, 2, 18, top - 2); rect(px, iron, 8, 2, 16, top - 2); rect(px, shade(iron, 0.3), 10, 3, 3, top - 3); rect(px, shade(iron, 0.55), 11, 4, 1, top - 6);
  for (const y of [5, Math.round(top * 0.5), top - 5]) { rect(px, shade(iron, -0.2), 6, y, 20, 3); rect(px, shade(iron, 0.4), 6, y, 20, 1); }
  rect(px, '#e8b23c', 14, 2, 4, 3);
  for (const x of [1, 26]) { ellipse(px, '#3a2716', x + 2.4, low - 6, 3.4, 5); ellipse(px, '#a87444', x + 2.4, low - 6, 2, 3.4); }
  const cy = top + front / 2 - 1, r = Math.min(8.6, front / 2);
  ellipse(px, shade(iron, 0.34), 16, cy, r + 1.4, r + 0.6); ellipse(px, iron, 16, cy, r, r - 0.6); ellipse(px, '#14151d', 16, cy + 0.4, r * 0.62, r * 0.58);
  return px;
};

// ── 뒷산 캠핑장 ───────────────────────────────────────────────────────────────

/** 쌓아 둔 통나무. */
const logs: Draw = (top, front) => {
  const a = '#b27c4a', b = '#6b4426', px = slab(top, front, a, b), third = top / 3;
  for (let i = 0; i < 3; i++) {
    const y = Math.round(i * third), h = Math.round(third);
    rect(px, shade(a, i % 2 ? -0.06 : 0.04), 0, y, 32, h); rect(px, shade(a, 0.26), 1, y + 2, 30, 2); rect(px, shade(a, -0.4), 0, y + h - 1, 32, 1);
    for (let x = 4 + i * 5; x < 30; x += 11) { rect(px, shade(a, -0.24), x, y + Math.round(h / 2), 5, 1); dot(px, shade(a, -0.4), x + 2, y + Math.round(h / 2) + 1); }
  }
  rect(px, shade(a, -0.4), 0, 0, 1, top); rect(px, shade(a, -0.4), 31, 0, 1, top); rect(px, shade(a, -0.4), 0, 0, 32, 1);
  const r = Math.min(5.4, front / 2 - 0.3);
  for (let row = 0; row * r * 1.9 < front - r; row++) for (const x of row % 2 ? [10.6, 21.4] : [5.3, 16, 26.7]) {
    const y = top + front - r - row * r * 1.9 - 0.4;
    ellipse(px, '#4a2d18', x, y, r, r); ellipse(px, '#e2b984', x, y, r - 1, r - 1); ellipse(px, '#c08f58', x, y, r - 2.4, r - 2.4); ellipse(px, '#e2b984', x, y, Math.max(0.7, r - 3.6), Math.max(0.7, r - 3.6));
  }
  return px;
};

/** 바퀴 달린 아이스박스. */
const cooler: Draw = (top, front) => {
  const px = make(32, top + front), lid = '#f2f6f9', b = '#3d8fd1', low = top + front;
  rect(px, '#9fb6c6', 2, 1, 28, top - 1); rect(px, lid, 3, 2, 26, top - 3); rect(px, '#ffffff', 4, 3, 24, 1); rect(px, '#d5e0e8', 3, top - 3, 26, 2); rect(px, '#c9d7e1', 28, 3, 1, top - 4);
  rect(px, '#d5e0e8', 6, 6, 20, top - 13); rect(px, '#e7eef3', 7, 7, 18, top - 15);
  rect(px, b, 9, Math.round(top / 2) - 3, 14, 5); rect(px, shade(b, 0.4), 9, Math.round(top / 2) - 3, 14, 1); rect(px, '#ffffff', 12, Math.round(top / 2) - 1, 8, 1);
  rect(px, b, 2, top, 28, front - 2); rect(px, shade(b, 0.36), 2, top, 28, 1); rect(px, shade(b, -0.24), 2, top + 1, 1, front - 3); rect(px, shade(b, -0.24), 29, top + 1, 1, front - 3); rect(px, shade(b, -0.34), 2, low - 3, 28, 1);
  rect(px, '#f2f6f9', 13, top - 1, 6, 5); rect(px, '#9fb6c6', 13, top + 3, 6, 1);
  rect(px, '#ffffff', 5, top + 4, 5, 2); rect(px, '#ffffff', 22, top + 4, 5, 2);
  wheels(px, low);
  return px;
};

/** 주황 텐트. */
const tent: Draw = (top, front) => {
  const a = '#f59a43', b = '#c96a22', px = slab(top, front, a, b), low = top + front;
  rect(px, shade(a, -0.16), 16, 1, 15, top - 1);
  for (let y = 5; y < top; y += 6) { rect(px, shade(a, -0.12), 2, y, 13, 1); rect(px, shade(a, -0.28), 17, y, 13, 1); }
  rect(px, '#fff0d0', 15, 0, 2, top); rect(px, '#d9b98a', 16, 1, 1, top - 1);
  rect(px, '#fff0d0', 1, 1, 2, 2); rect(px, '#fff0d0', 29, 1, 2, 2);
  // 앞의 세모 입구.
  for (let y = 0; y < front - 2; y++) { const half = 2 + Math.round((y / (front - 3)) * 8); rect(px, '#3a2230', 16 - half, top + 1 + y, half * 2, 1); rect(px, '#ffd79a', 16 - half - 2, top + 1 + y, 2, 1); rect(px, '#e58b3c', 16 + half, top + 1 + y, 2, 1); }
  rect(px, '#6e4a5c', 13, low - 4, 6, 2);
  return px;
};

/** 잎이 무성한 나무. */
const tree: Draw = (top, front) => {
  const px = make(32, top + front), k = top / 32, low = top + front;
  rect(px, '#2f5f3c', 0, 0, 32, top); leaves(px, k, ['#356b42', '#458253', '#5fa364', '#93cf83']);
  rect(px, '#25502f', 0, 0, 32, 1); rect(px, '#25502f', 0, 0, 1, top); rect(px, '#25502f', 31, 0, 1, top);
  for (const [x, y] of [[4, 14], [27, 15], [18, 25], [11, 29]]) { rect(px, '#e0574a', x, Math.round(y * k), 2, 2); dot(px, '#ffb3a4', x, Math.round(y * k)); }
  rect(px, '#2a5636', 0, top, 32, front); rect(px, '#1f4329', 0, low - 1, 32, 1);
  for (let x = 2; x < 32; x += 6) ellipse(px, '#3b7548', x + 1, top + 2, 3.6, 3);
  rect(px, '#5e3f27', 12, top + 4, 8, front - 5); rect(px, '#83593a', 13, top + 4, 3, front - 5); rect(px, '#432b19', 19, top + 4, 1, front - 5);
  return px;
};

// ── 옥상 파티 ─────────────────────────────────────────────────────────────────

/** 노란 병 상자. */
const beer: Draw = (top, front) => {
  const a = '#f4c430', b = '#cf9717', px = slab(top, front, a, b);
  rect(px, '#7a5410', 3, 3, 26, top - 6);
  const rows = 3, h = (top - 6) / rows;
  for (let j = 0; j < rows; j++) for (let i = 0; i < 4; i++) {
    const x = 6.2 + i * 6.5, y = 3 + h * (j + 0.5);
    ellipse(px, '#5b3513', x, y, 2.9, Math.min(3, h / 2)); ellipse(px, (i + j) % 3 ? '#e9edf2' : '#e2574c', x, y - 0.4, 2, 1.8); dot(px, '#ffffff', Math.round(x - 1), Math.round(y - 1));
  }
  rect(px, '#5e3f0b', 11, top + 3, 10, 3); rect(px, shade(a, 0.3), 11, top + 6, 10, 1);
  rect(px, '#ffffff', 3, top + front - 5, 26, 2); rect(px, '#e2574c', 5, top + front - 5, 22, 2);
  return px;
};

/** 구르는 은색 맥주통. */
const keg: Draw = (top, front) => {
  const px = make(32, top + front), a = '#cfd6e0', b = '#8f9aab', low = top + front, cy = top / 2;
  rect(px, b, 2, Math.round(cy), 28, low - Math.round(cy) - 1); rect(px, b, 4, low - 1, 24, 1);
  rect(px, shade(b, 0.4), 7, top - 2, 4, front); rect(px, shade(b, -0.24), 24, top - 2, 5, front);
  for (const y of [top + 2, low - 4]) { rect(px, shade(b, -0.3), 1, y, 30, 2); rect(px, shade(b, 0.5), 1, y - 1, 30, 1); }
  ellipse(px, '#69748a', 16, cy, 14.6, cy - 0.4); ellipse(px, a, 16, cy - 0.4, 13.6, cy - 1.4); ellipse(px, shade(a, -0.16), 16, cy, 10.6, cy - 4); ellipse(px, shade(a, 0.4), 11, cy - 4, 4, 1.8);
  ellipse(px, '#69748a', 16, cy + 0.4, 4, 3.4); ellipse(px, '#e9edf2', 16, cy, 3, 2.6); rect(px, '#e2574c', 15, Math.round(cy) - 1, 2, 2);
  return px;
};

/** 에어컨 실외기. */
const outdoor: Draw = (top, front) => {
  const a = '#e3e8ee', b = '#aab4c2', px = slab(top, front, a, b), cy = top / 2;
  ellipse(px, '#7c8798', 16, cy, 12.6, cy - 2.6); ellipse(px, '#4a5262', 16, cy, 11.4, cy - 3.6);
  for (let i = 0; i < 4; i++) { const t = (i * Math.PI) / 2 + 0.5; for (let r = 2; r < 9; r++) ellipse(px, '#8a95a8', 16 + Math.cos(t + r * 0.07) * r, cy + Math.sin(t + r * 0.07) * r * (cy / 16), 1.9, 1.5); }
  ellipse(px, '#dfe5ec', 16, cy, 2.6, 2.2);
  for (const r of [5, 9]) for (let t = 0; t < 6.28; t += 0.08) dot(px, 'rgba(0,0,0,0)', 16, cy) ?? dot(px, '#c3ccd8', Math.round(16 + Math.cos(t) * r), Math.round(cy + Math.sin(t) * r * (cy / 16)));
  for (const [x, y] of [[2, 2], [28, 2], [2, top - 4], [28, top - 4]]) rect(px, '#8d98a8', x, y, 2, 2);
  for (let y = top + 3; y < top + front - 2; y += 3) { rect(px, shade(b, -0.3), 3, y, 18, 1); rect(px, shade(b, 0.3), 3, y + 1, 18, 1); }
  rect(px, '#4a90d9', 24, top + 3, 5, 3); rect(px, '#7ed79f', 24, top + 7, 2, 1);
  return px;
};

// ── 맵마다의 한 벌 ────────────────────────────────────────────────────────────

const OFFICE: Readonly<Record<CrazyBlockKey, Draw>> = { box: parcel, push: drawer, hard: cabinet, post: planter };
export const CRAZY_BLOCKS: Readonly<Record<CrazyMapId, Readonly<Record<CrazyBlockKey, Draw>>>> = {
  office: OFFICE, store: OFFICE, terrace: OFFICE,
  town: { box: bricks, push: bin, hard: house('#dd5f49', '#f3e3c8'), post: house('#4f86c6', '#e9edf0') },
  belt: { box: parcel, push: cart, hard: rack, post: pillar },
  toilet: { box: rolls, push: bucket, hard: basin, post: planter },
  ship: { box: crate, push: barrel, hard: cannon, post: planter },
  camp: { box: logs, push: cooler, hard: tent, post: tree },
  roof: { box: beer, push: keg, hard: outdoor, post: planter },
};

/** 맵을 고르는 작은 그림의 색: 몸 · 무늬. 부서질 때 튀는 조각도 이 색이다. */
type Tones = readonly [body: string, mark: string];
const OFFICE_TONES: Readonly<Record<CrazyBlockKey, Tones>> = { box: ['#cf9f66', '#ecdcb2'], push: ['#8cc7ba', '#f4f1ea'], hard: ['#9aa0b6', '#4b5063'], post: ['#b0704a', '#5b9e57'] };
export const CRAZY_BLOCK_TONES: Readonly<Record<CrazyMapId, Readonly<Record<CrazyBlockKey, Tones>>>> = {
  office: OFFICE_TONES, store: OFFICE_TONES, terrace: OFFICE_TONES,
  town: { box: ['#d98a55', '#f0b887'], push: ['#5fae6a', '#eaf7e6'], hard: ['#dd5f49', '#ffb3a4'], post: ['#4f86c6', '#b6d3f3'] },
  belt: { box: ['#cf9f66', '#ecdcb2'], push: ['#7d8aa3', '#d6a56a'], hard: ['#4a5878', '#f08a3c'], post: ['#ffd23f', '#2b2a33'] },
  toilet: { box: ['#f3f8fb', '#6fb7e4'], push: ['#ffce3d', '#7fc4e4'], hard: ['#4f94a3', '#ffffff'], post: ['#b0704a', '#5b9e57'] },
  ship: { box: ['#c98f52', '#8a5a2c'], push: ['#8a5527', '#aeb7c8'], hard: ['#3b4152', '#e8b23c'], post: ['#b0704a', '#5b9e57'] },
  camp: { box: ['#8a5a32', '#e2b984'], push: ['#3d8fd1', '#f2f6f9'], hard: ['#ef8a3c', '#fff0d0'], post: ['#5e3f27', '#1f4d2d'] },
  roof: { box: ['#f4c430', '#7a5410'], push: ['#a9b4c4', '#ffffff'], hard: ['#dfe5ec', '#4a5262'], post: ['#b0704a', '#5b9e57'] },
};
