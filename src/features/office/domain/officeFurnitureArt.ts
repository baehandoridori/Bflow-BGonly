/**
 * 가구에 붙이는 도트 그림 — 모니터 화면, 책장 앞면, 수납장 문, 러그, 화분, 꾸미기 격자. 모두 임시 그림이다.
 * 한 칸 = 32점 기준으로 그린다(그림의 점 수 = 붙는 면의 크기 × 32). three·DOM 이 없다.
 */
import { OFFICE_TEXEL } from '../../../shared/officeLayout.ts';
import { createOfficePixels, fillOfficeRect, officeHexToRgb, officeShade, outlineOfficePixels } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';

const px = (cells: number) => Math.max(1, Math.round(cells * OFFICE_TEXEL));

/** 책상 위 모니터의 화면(0.86 × 0.52칸). */
export function officeScreenPixels(): OfficePixels {
  const w = px(0.86), h = px(0.52), art = createOfficePixels(w, h);
  fillOfficeRect(art, '#23252f', 0, 0, w, h);
  fillOfficeRect(art, '#86cfe6', 1, 1, w - 2, h - 2);
  fillOfficeRect(art, '#a8deef', 1, 1, w - 2, 1);
  // 창 제목 줄, 글 세 줄, 강조 단추.
  fillOfficeRect(art, '#e8f6fb', 3, 3, 11, 2);
  fillOfficeRect(art, '#5fb3d1', 3, 7, 15, 1);
  fillOfficeRect(art, '#5fb3d1', 3, 9, 11, 1);
  fillOfficeRect(art, '#5fb3d1', 3, 11, 13, 1);
  fillOfficeRect(art, '#6c5ce7', w - 9, h - 7, 6, 4);
  fillOfficeRect(art, '#8f83f0', w - 9, h - 7, 6, 1);
  return art;
}

const BOOKS = ['#6c5ce7', '#e0675a', '#2aa198', '#e0a340', '#d9d3c7', '#4a6fb5', '#b9684a'];

/** 책장 앞면(1.9 × 2.2칸): 고른 색의 틀과 네 단의 책. */
export function officeShelfPixels(tint: string): OfficePixels {
  const w = px(1.9), h = px(2.2), art = createOfficePixels(w, h);
  const frame = officeShade(tint, -0.12), back = officeShade(tint, -0.55), lip = officeShade(tint, 0.1);
  fillOfficeRect(art, frame, 0, 0, w, h);
  fillOfficeRect(art, lip, 0, 0, w, 1);
  const rows = 4, top = 3, gap = 3, rowH = Math.floor((h - top - 1 - gap * rows) / rows);
  for (let row = 0; row < rows; row++) {
    const y = top + row * (rowH + gap);
    fillOfficeRect(art, back, 3, y, w - 6, rowH);
    for (let x = 4, i = row * 5; x < w - 6; i++) {
      const bw = 3 + (i * 7) % 3, bh = rowH - 2 - (i * 5) % 4;
      if (x + bw > w - 4) break;
      const colour = BOOKS[(i * 3 + row) % BOOKS.length];
      fillOfficeRect(art, colour, x, y + rowH - bh, bw, bh);
      fillOfficeRect(art, officeShade(colour, -0.3), x + bw - 1, y + rowH - bh, 1, bh);
      fillOfficeRect(art, officeShade(colour, 0.25), x, y + rowH - bh, bw - 1, 1);
      // 가끔 책 사이를 비워 둔다.
      x += bw + ((i * 11) % 5 === 0 ? 3 : 0);
    }
    fillOfficeRect(art, officeShade(tint, -0.3), 3, y + rowH, w - 6, 1);
  }
  return art;
}

/** 수납장 앞면(1.9 × 0.85칸): 문 두 짝과 손잡이. */
export function officeCabinetPixels(tint: string): OfficePixels {
  const w = px(1.9), h = px(0.85), art = createOfficePixels(w, h), half = w >> 1;
  const face = officeShade(tint, -0.36), line = officeShade(tint, -0.52), edge = officeShade(tint, -0.26), knob = officeShade(tint, 0.3);
  fillOfficeRect(art, face, 0, 0, w, h);
  fillOfficeRect(art, edge, 0, 0, w, 1);
  fillOfficeRect(art, line, 0, h - 2, w, 2);
  fillOfficeRect(art, line, half, 1, 1, h - 3);
  for (const x0 of [2, half + 2]) {
    const doorW = half - 4;
    fillOfficeRect(art, line, x0, 3, doorW, 1); fillOfficeRect(art, line, x0, h - 5, doorW, 1);
    fillOfficeRect(art, line, x0, 3, 1, h - 7); fillOfficeRect(art, line, x0 + doorW - 1, 3, 1, h - 7);
  }
  fillOfficeRect(art, knob, half - 4, (h >> 1) - 2, 1, 4);
  fillOfficeRect(art, knob, half + 4, (h >> 1) - 2, 1, 4);
  return art;
}

/** 러그(4 × 4칸): 고른 색의 바탕에 테두리 두 줄과 잔무늬. */
export function officeRugPixels(tint: string): OfficePixels {
  const n = px(4), art = createOfficePixels(n, n);
  const base = officeShade(tint, -0.16), border = officeShade(tint, -0.38), trim = officeShade(tint, 0.1), light = officeShade(tint, -0.04), dark = officeShade(tint, -0.3);
  fillOfficeRect(art, border, 0, 0, n, n);
  fillOfficeRect(art, base, 3, 3, n - 6, n - 6);
  fillOfficeRect(art, trim, 6, 6, n - 12, 1); fillOfficeRect(art, trim, 6, n - 7, n - 12, 1);
  fillOfficeRect(art, trim, 6, 6, 1, n - 12); fillOfficeRect(art, trim, n - 7, 6, 1, n - 12);
  for (let y = 14; y < n - 14; y += 16) for (let x = 14; x < n - 14; x += 16) {
    const odd = ((x + y) / 16) % 2 === 1;
    fillOfficeRect(art, odd ? dark : light, x, y + 1, 4, 2);
    fillOfficeRect(art, odd ? dark : light, x + 1, y, 2, 4);
  }
  return art;
}

/** 화분(가로 1칸 × 세로 1.5칸의 세워 둔 그림). pot 은 화분의 색. */
export function officePlantPixels(pot: string): OfficePixels {
  const w = OFFICE_TEXEL, h = Math.round(OFFICE_TEXEL * 1.5), art = createOfficePixels(w, h);
  const deep = '#3c6f49', mid = '#4f8a5b', light = '#63a56e', shine = '#86c08c';
  /** 모서리를 깎은 덩어리. */
  const blob = (colour: string, x: number, y: number, bw: number, bh: number) => {
    fillOfficeRect(art, colour, x + 2, y, bw - 4, bh);
    fillOfficeRect(art, colour, x, y + 2, bw, bh - 4);
    fillOfficeRect(art, colour, x + 1, y + 1, bw - 2, bh - 2);
  };
  blob(deep, 10, 3, 12, 11);
  blob(mid, 6, 9, 20, 15);
  blob(deep, 3, 15, 9, 11);
  blob(deep, 20, 17, 9, 9);
  blob(light, 12, 7, 7, 7);
  blob(light, 17, 15, 6, 5);
  fillOfficeRect(art, shine, 13, 8, 3, 1); fillOfficeRect(art, shine, 13, 9, 1, 2);
  fillOfficeRect(art, shine, 18, 16, 2, 1);
  fillOfficeRect(art, light, 5, 18, 3, 1); fillOfficeRect(art, light, 22, 20, 3, 1);
  fillOfficeRect(art, deep, 9, 21, 5, 1); fillOfficeRect(art, deep, 17, 12, 1, 3);
  // 줄기와 화분.
  fillOfficeRect(art, mid, 15, 24, 3, 9);
  fillOfficeRect(art, deep, 17, 24, 1, 9);
  fillOfficeRect(art, pot, 8, 32, 16, 3);
  fillOfficeRect(art, officeShade(pot, 0.2), 8, 32, 16, 1);
  fillOfficeRect(art, pot, 9, 35, 14, 9);
  fillOfficeRect(art, officeShade(pot, -0.14), 20, 35, 3, 9);
  fillOfficeRect(art, officeShade(pot, 0.14), 10, 36, 2, 7);
  fillOfficeRect(art, pot, 10, 44, 12, 2);
  fillOfficeRect(art, officeShade(pot, -0.24), 10, 45, 12, 1);
  outlineOfficePixels(art);
  return art;
}

/** 꾸미기 격자의 한 칸(32 × 32점, 이어 붙여 쓴다): 칸의 위·왼쪽 변에 반투명한 줄, 가운데에 반 칸 표시 점. */
export function officeGridPixels(): OfficePixels {
  const n = OFFICE_TEXEL, art = createOfficePixels(n, n), [r, g, b] = officeHexToRgb('#a29bfe');
  const dot = (x: number, y: number, alpha: number) => {
    const i = (y * n + x) * 4;
    art.data[i] = r; art.data[i + 1] = g; art.data[i + 2] = b; art.data[i + 3] = alpha;
  };
  for (let i = 0; i < n; i++) { dot(i, 0, 128); dot(0, i, 128); }
  dot(n >> 1, n >> 1, 96);
  return art;
}
