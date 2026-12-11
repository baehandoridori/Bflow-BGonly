/**
 * 방의 그림 — 바닥 나무판, 벽 띠, 창문·테라스 문을 도트 그림판에 그린다. 모두 임시 그림이고, 고른 바닥색·벽색에서
 * 톤 차이·띠·걸레받이·창틀 색을 계산으로 만든다. three·DOM 이 없다.
 */
import { OFFICE_TEXEL, OFFICE_WALL_HEIGHT } from '../../../shared/officeLayout.ts';
import { createOfficePixels, fillOfficeRect, officeHexToRgb, officeScaledBrush, officeShade } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';

/** 바닥 무늬 한 장이 덮는 칸 수(가로세로). */
export const OFFICE_FLOOR_TILE_CELLS = 2;

/** 바닥: 고른 색에서 조금씩 다른 네 가지 톤을 만들어 나무판처럼 엇갈려 깐다. 2×2칸을 덮고 이어 붙여 쓴다. */
export function officeFloorPixels(floor: string): OfficePixels {
  const n = OFFICE_TEXEL * OFFICE_FLOOR_TILE_CELLS, u = OFFICE_TEXEL / 2, px = createOfficePixels(n, n);
  const tone = [floor, officeShade(floor, -0.045), officeShade(floor, 0.04), officeShade(floor, -0.09)], seam = officeShade(floor, -0.2);
  for (let row = 0; row < 4; row++) {
    const off = (row % 2) * u;
    for (let k = 0; k < 2; k++) {
      const x0 = (off + k * OFFICE_TEXEL) % n;
      fillOfficeRect(px, tone[(row + k * 2) % 4], x0, row * u, OFFICE_TEXEL, u);
      if (x0 + OFFICE_TEXEL > n) fillOfficeRect(px, tone[(row + k * 2) % 4], 0, row * u, x0 + OFFICE_TEXEL - n, u);
      fillOfficeRect(px, seam, x0, row * u, 1, u);
    }
    fillOfficeRect(px, seam, 0, row * u + u - 1, n, 1);
  }
  return px;
}

/** 벽 앞면: 위는 고른 벽색, 아래쪽에 조금 어두운 띠와 걸레받이. 가로로는 무늬가 없어 2점 폭이면 된다. */
export function officeWallPixels(wall: string): OfficePixels {
  const q = OFFICE_TEXEL / 16, px = createOfficePixels(2, OFFICE_WALL_HEIGHT * OFFICE_TEXEL), r = officeScaledBrush(px, q);
  r(wall, 0, 0, 1, 48); r(officeShade(wall, -0.04), 0, 30, 1, 14); r(officeShade(wall, -0.55), 0, 44, 1, 4); r(officeShade(wall, -0.47), 0, 44, 1, 1);
  return px;
}

/** 벽에서 파생되는 면의 색: 윗면, 옆면, 방 안쪽을 보는 옆벽. */
export function officeWallTones(wall: string): { top: string; side: string; inner: string } {
  return { top: officeShade(wall, 0.35), side: officeShade(wall, -0.14), inner: officeShade(wall, -0.09) };
}

/**
 * 창문·테라스 문의 그림(open 이면 열어 둔 모습). width·height 는 칸 단위다. 16점 기준으로 그리고 한 칸의 점 수에 맞춰 키운다.
 * 열린 창은 유리 두 장이 왼쪽으로 겹쳐 있고 오른쪽으로 하늘이 보인다. 열린 테라스 문은 문짝이 왼쪽으로 접혀 있고 난간과 나무 바닥이 보인다.
 * look 은 고르는 모습(창의 모양 · 블라인드, 테라스 문의 문짝)이다 — 비어 있으면 예전 그림과 점 하나 다르지 않다.
 */
export function officeVentPixels(kind: 'window' | 'terrace', wall: string, width: number, height: number, open = false, look: OfficeVentLook = {}): OfficePixels {
  const q = OFFICE_TEXEL / 16, bw = Math.max(4, Math.round(width * 16)), bh = Math.max(6, Math.round(height * 16));
  const px = createOfficePixels(Math.round(bw * q), Math.round(bh * q)), r = officeScaledBrush(px, q);
  const frame = officeShade(wall, -0.5), glass = '#9fd3e6', shine = '#b9e2ef', half = bw >> 1, sky = '#dff3fb', cloud = '#ffffff';
  r(frame, 0, 0, bw, bh);
  if (kind === 'window') {
    // 통창은 아래 턱이 얇다(유리가 바닥 가까이까지 내려온다). 넓은 창 · 통창은 한 칸마다 창살을 세운다.
    const sill = look.form === 'full' ? 1 : 3, gh = bh - 1 - sill, panes = look.form ? Math.max(2, Math.round(bw / 16)) : 2;
    if (open) {
      r(glass, 1, 1, half - 1, gh); r(shine, 3, 3, 2, gh - 4); r(frame, half - 3, 1, 1, gh);
      r(sky, half + 1, 1, bw - half - 2, gh);
      if (bw - half - 2 >= 7) { r(cloud, half + 3, 4, 5, 2); r(cloud, half + 4, 3, 3, 1); }
      r(frame, half, 1, 1, gh);
    } else if (panes === 2) {
      r(glass, 1, 1, bw - 2, gh); r(shine, 3, 3, 3, gh - 4); r(shine, 8, 3, 1, gh - 4); r(frame, half, 1, 1, gh);
    } else {
      r(glass, 1, 1, bw - 2, gh);
      for (let i = 0; i < panes; i++) {
        const x = Math.round((i * bw) / panes);
        r(shine, x + 3, 3, 3, gh - 4); r(shine, x + 8, 3, 1, gh - 4);
        if (i > 0) r(frame, x, 1, 1, gh);
      }
    }
    if (look.blind) blindRows(r, 1, 1, bw - 2, look.blind === 2 ? 1 + gh : 1 + Math.round(gh / 2));
    r(officeShade(wall, -0.38), 0, bh - sill, bw, sill);
  } else if (open) {
    const rail = '#55586b', deck = '#b08b63', seam = '#9a7854';
    r(sky, 1, 1, bw - 2, bh - 3);
    if (bw >= 16) { r(cloud, bw - 9, 5, 5, 2); r(cloud, bw - 8, 4, 3, 1); }
    r(deck, 1, bh - 10, bw - 2, 8); r(seam, 1, bh - 7, bw - 2, 1); r(seam, 1, bh - 4, bw - 2, 1);
    r(rail, 1, bh - 18, bw - 2, 1);
    for (let x = 2; x < bw - 1; x += 3) r(rail, x, bh - 17, 1, 7);
    // 접어 둔 문짝
    if (look.leaf === 'wood') { r(WOOD_EDGE, 1, 1, 4, bh - 3); r(WOOD, 2, 2, 2, bh - 5); }
    else if (look.leaf === 'frost') { r(frame, 1, 1, 4, bh - 3); r(OFFICE_GLASS_TINT.frost, 2, 2, 2, bh - 5); }
    else { r(frame, 1, 1, 4, bh - 3); r(glass, 2, 2, 2, bh - 5); r(shine, 2, 3, 1, 12); }
    r(officeShade(wall, -0.58), 0, bh - 2, bw, 2);
  } else if (look.leaf === 'wood') {
    // 나무문: 널 두 장과 손잡이.
    r(WOOD_EDGE, 1, 1, bw - 2, bh - 3); r(WOOD, 2, 2, bw - 4, bh - 5);
    r(WOOD_PANEL, 4, 4, bw - 8, 14); r(WOOD_PANEL, 4, 21, bw - 8, bh - 27);
    r(KNOB, bw - 5, 20, 2, 2); r(officeShade(wall, -0.58), 0, bh - 2, bw, 2);
  } else if (look.leaf === 'glass') {
    // 유리문: 가운데 띠 없이 통유리.
    r(glass, 1, 1, bw - 2, bh - 3); r(shine, 3, 3, 3, bh - 9); r(shine, 8, 3, 1, bh - 9);
    r('#2b2d3a', bw - 5, 18, 1, 6); r(officeShade(wall, -0.58), 0, bh - 2, bw, 2);
  } else if (look.leaf === 'frost') {
    r(OFFICE_GLASS_TINT.frost, 1, 1, bw - 2, bh - 3); r('#f4f8f9', 1, 12, bw - 2, 10);
    r('#2b2d3a', bw - 5, 18, 1, 6); r(officeShade(wall, -0.58), 0, bh - 2, bw, 2);
  } else {
    r(glass, 1, 1, bw - 2, bh - 3); r(shine, 3, 3, 3, 15); r(shine, 8, 3, 1, 15); r(frame, 1, 20, bw - 2, 1);
    r('#2b2d3a', bw - 5, 22, 2, 4); r(officeShade(wall, -0.58), 0, bh - 2, bw, 2);
  }
  return px;
}

/** 창문 · 테라스 문의 고르는 모습(없으면 예전 그림 그대로). */
export interface OfficeVentLook { form?: 'wide' | 'full'; blind?: 1 | 2; leaf?: 'wood' | 'glass' | 'frost' }

const WOOD = '#9a6b43', WOOD_EDGE = '#74502f', WOOD_PANEL = '#87603a', KNOB = '#e3c66d';
const BLIND = '#e6e1d4', BLIND_SHADE = '#c2bbab', BLIND_BAR = '#8f897b';

/** 블라인드: 밝은 살과 그늘이 한 줄씩 번갈아 내려오고 맨 아래에 무게 막대. (x, y0) 에서 폭 w 로 y1 앞까지. 16점 기준. */
function blindRows(r: (hex: string, x: number, y: number, w: number, h: number) => void, x: number, y0: number, w: number, y1: number): void {
  for (let y = y0; y < y1 - 1; y += 2) { r(BLIND, x, y, w, 1); r(BLIND_SHADE, x, y + 1, w, 1); }
  r(BLIND_BAR, x, y1 - 1, w, 1);
}

/** 16점 기준으로 적은 네모를 k배로 키워, 투명도(0~255)와 함께 채우는 붓. */
function alphaBrush(px: OfficePixels, k: number): (hex: string, alpha: number, x: number, y: number, w: number, h: number) => void {
  return (hex, alpha, x, y, w, h) => {
    const [red, green, blue] = officeHexToRgb(hex);
    const x0 = Math.max(0, Math.round(x * k)), y0 = Math.max(0, Math.round(y * k)), x1 = Math.min(px.w, Math.round((x + w) * k)), y1 = Math.min(px.h, Math.round((y + h) * k));
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
      const i = (yy * px.w + xx) * 4;
      px.data[i] = red; px.data[i + 1] = green; px.data[i + 2] = blue; px.data[i + 3] = alpha;
    }
  };
}

/** 유리의 바탕색: 투명 유리는 창문과 같은 하늘빛, 젖빛 유리는 뿌연 흰빛. */
export const OFFICE_GLASS_TINT = { glass: '#9fd3e6', frost: '#e3ecef' } as const;
/** 유리가 뒤를 가리는 정도(0~255): 비침 네 단계. 젖빛은 가장 맑아도 윤곽만 비친다. */
const GLASS_ALPHA = { glass: [36, 74, 112, 150], frost: [132, 166, 200, 232] } as const;

export function officeGlassAlpha(kind: 'glass' | 'frost', dim: 1 | 2 | 3 | 4): number {
  return GLASS_ALPHA[kind][dim - 1];
}

/**
 * 유리 벽 한 칸의 그림(가로 한 칸 × 벽 높이). 벽을 따라 이어 붙여 쓴다 — 세로 틀은 그림의 양 끝에 반씩 있어 칸 경계마다 하나가 된다.
 * 점마다 투명도가 다르다: 유리는 비치고, 틀과 블라인드는 가린다. 틀의 색은 그 방의 벽색에서 만든다(창틀과 같은 계산).
 */
export function officeGlassPixels(wall: string, kind: 'glass' | 'frost', dim: 1 | 2 | 3 | 4 = 1, blind: 0 | 1 | 2 = 0): OfficePixels {
  const q = OFFICE_TEXEL / 16, bh = OFFICE_WALL_HEIGHT * 16, px = createOfficePixels(OFFICE_TEXEL, OFFICE_WALL_HEIGHT * OFFICE_TEXEL), r = alphaBrush(px, q);
  const frame = officeShade(wall, -0.5), alpha = officeGlassAlpha(kind, dim);
  r(OFFICE_GLASS_TINT[kind], alpha, 0, 0, 16, bh);
  if (kind === 'glass') { const lit = Math.min(255, alpha + 48); r('#d9f2f9', lit, 3, 6, 2, 16); r('#d9f2f9', lit, 7, 6, 1, 10); }
  else r('#f4f8f9', Math.min(255, alpha + 14), 0, 18, 16, 12);
  if (blind) blindRows((hex, x, y, w, h) => r(hex, 255, x, y, w, h), 0, 2, 16, blind === 2 ? bh - 2 : bh / 2);
  r(frame, 255, 0, 0, 16, 2); r(frame, 255, 0, bh - 2, 16, 2); r(officeShade(wall, -0.58), 255, 0, bh - 1, 16, 1);
  r(frame, 255, 0, 0, 0.5, bh); r(frame, 255, 15.5, 0, 0.5, bh);
  return px;
}

/** 난간 한 칸의 그림(가로 한 칸 × 난간 높이 — 16점 기준 14줄). 손잡이와 아래 가로대 사이에 살이 서 있고, 살 사이는 뚫려 있다. */
export function officeRailPixels(wall: string): OfficePixels {
  const q = OFFICE_TEXEL / 16, bh = 14, px = createOfficePixels(OFFICE_TEXEL, bh * q), r = alphaBrush(px, q);
  const frame = officeShade(wall, -0.5), dark = officeShade(wall, -0.6);
  r(frame, 255, 0, 0, 16, 2); r(dark, 255, 0, 1.5, 16, 0.5);
  for (const x of [1.5, 5.5, 9.5, 13.5]) r(frame, 255, x, 2, 1, bh - 3.5);
  r(dark, 255, 0, bh - 1.5, 16, 1.5);
  return px;
}

/**
 * 문짝 한 장의 그림(문틀 사이를 채우는 판). 나무문은 널 두 장과 손잡이, 유리문 · 젖빛 유리문은 틀을 두른 유리와 손잡이.
 * 유리는 점의 투명도로 비친다. width·height 는 칸 단위.
 */
export function officeDoorLeafPixels(wall: string, leaf: 'wood' | 'glass' | 'frost', width: number, height: number): OfficePixels {
  const q = OFFICE_TEXEL / 16, bw = Math.max(4, Math.round(width * 16)), bh = Math.max(6, Math.round(height * 16));
  const px = createOfficePixels(Math.round(bw * q), Math.round(bh * q)), r = alphaBrush(px, q);
  if (leaf === 'wood') {
    r(WOOD_EDGE, 255, 0, 0, bw, bh); r(WOOD, 255, 1, 1, bw - 2, bh - 2);
    r(WOOD_PANEL, 255, 3, 3, bw - 6, 13); r(WOOD_PANEL, 255, 3, 19, bw - 6, bh - 22);
    r(KNOB, 255, bw - 4, 17, 2, 2);
    return px;
  }
  const frame = officeShade(wall, -0.5);
  r(frame, 255, 0, 0, bw, bh);
  if (leaf === 'glass') { r(OFFICE_GLASS_TINT.glass, 86, 1, 1, bw - 2, bh - 2); r('#d9f2f9', 140, 3, 3, 2, 14); }
  else { r(OFFICE_GLASS_TINT.frost, 214, 1, 1, bw - 2, bh - 2); r('#f4f8f9', 232, 1, 12, bw - 2, 10); }
  r('#2b2d3a', 255, bw - 4, 15, 1, 6);
  return px;
}
