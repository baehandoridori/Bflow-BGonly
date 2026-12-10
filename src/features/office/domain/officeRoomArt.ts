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

/**
 * 창문·테라스 문의 그림(open 이면 열어 둔 모습). width·height 는 칸 단위다. 16점 기준으로 그리고 한 칸의 점 수에 맞춰 키운다.
 * 열린 창은 유리 두 장이 왼쪽으로 겹쳐 있고 오른쪽으로 하늘이 보인다. 열린 테라스 문은 문짝이 왼쪽으로 접혀 있고 난간과 나무 바닥이 보인다.
 */
export function officeVentPixels(kind: 'window' | 'terrace', wall: string, width: number, height: number, open = false): OfficePixels {
  const q = OFFICE_TEXEL / 16, bw = Math.max(4, Math.round(width * 16)), bh = Math.max(6, Math.round(height * 16));
  const px = createOfficePixels(Math.round(bw * q), Math.round(bh * q)), r = officeScaledBrush(px, q);
  const frame = officeShade(wall, -0.5), glass = '#9fd3e6', shine = '#b9e2ef', half = bw >> 1, sky = '#dff3fb', cloud = '#ffffff';
  r(frame, 0, 0, bw, bh);
  if (kind === 'window') {
    if (open) {
      r(glass, 1, 1, half - 1, bh - 4); r(shine, 3, 3, 2, bh - 8); r(frame, half - 3, 1, 1, bh - 4);
      r(sky, half + 1, 1, bw - half - 2, bh - 4);
      if (bw - half - 2 >= 7) { r(cloud, half + 3, 4, 5, 2); r(cloud, half + 4, 3, 3, 1); }
      r(frame, half, 1, 1, bh - 4);
    } else {
      r(glass, 1, 1, bw - 2, bh - 4); r(shine, 3, 3, 3, bh - 8); r(shine, 8, 3, 1, bh - 8); r(frame, half, 1, 1, bh - 4);
    }
    r(officeShade(wall, -0.38), 0, bh - 3, bw, 3);
  } else if (open) {
    const rail = '#55586b', deck = '#b08b63', seam = '#9a7854';
    r(sky, 1, 1, bw - 2, bh - 3);
    if (bw >= 16) { r(cloud, bw - 9, 5, 5, 2); r(cloud, bw - 8, 4, 3, 1); }
    r(deck, 1, bh - 10, bw - 2, 8); r(seam, 1, bh - 7, bw - 2, 1); r(seam, 1, bh - 4, bw - 2, 1);
    r(rail, 1, bh - 18, bw - 2, 1);
    for (let x = 2; x < bw - 1; x += 3) r(rail, x, bh - 17, 1, 7);
    // 접어 둔 문짝
    r(frame, 1, 1, 4, bh - 3); r(glass, 2, 2, 2, bh - 5); r(shine, 2, 3, 1, 12);
    r(officeShade(wall, -0.58), 0, bh - 2, bw, 2);
  } else {
    r(glass, 1, 1, bw - 2, bh - 3); r(shine, 3, 3, 3, 15); r(shine, 8, 3, 1, 15); r(frame, 1, 20, bw - 2, 1);
    r('#2b2d3a', bw - 5, 22, 2, 4); r(officeShade(wall, -0.58), 0, bh - 2, bw, 2);
  }
  return px;
}
