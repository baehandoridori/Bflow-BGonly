/**
 * 방의 그림 — 바닥 나무판, 벽 띠, 창문·테라스 문을 도트 그림판에 그린다. 모두 임시 그림이고, 고른 바닥색·벽색에서
 * 톤 차이·띠·걸레받이·창틀 색을 계산으로 만든다. three·DOM 이 없다.
 */
import { OFFICE_TEXEL, OFFICE_WALL_HEIGHT } from '../../../shared/officeLayout.ts';
import { createOfficePixels, fillOfficeRect, officeScaledBrush, officeShade } from './officePixels.ts';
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

/** 창문·테라스 문의 닫힌 그림. width·height 는 칸 단위다. 16점 기준으로 그리고 한 칸의 점 수에 맞춰 키운다. */
export function officeVentPixels(kind: 'window' | 'terrace', wall: string, width: number, height: number): OfficePixels {
  const q = OFFICE_TEXEL / 16, bw = Math.max(4, Math.round(width * 16)), bh = Math.max(6, Math.round(height * 16));
  const px = createOfficePixels(Math.round(bw * q), Math.round(bh * q)), r = officeScaledBrush(px, q);
  const frame = officeShade(wall, -0.5), glass = '#9fd3e6', shine = '#b9e2ef', half = bw >> 1;
  r(frame, 0, 0, bw, bh);
  if (kind === 'window') {
    r(glass, 1, 1, bw - 2, bh - 4); r(shine, 3, 3, 3, bh - 8); r(shine, 8, 3, 1, bh - 8); r(frame, half, 1, 1, bh - 4);
    r(officeShade(wall, -0.38), 0, bh - 3, bw, 3);
  } else {
    r(glass, 1, 1, bw - 2, bh - 3); r(shine, 3, 3, 3, 15); r(shine, 8, 3, 1, 15); r(frame, 1, 20, bw - 2, 1);
    r('#2b2d3a', bw - 5, 22, 2, 4); r(officeShade(wall, -0.58), 0, bh - 2, bw, 2);
  }
  return px;
}
