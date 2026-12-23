/** 도트를 찍는 붓 — 사무실의 그림판(domain/officePixels)에 점과 타원, 블록에 두루 쓰는 덩이 · 바퀴 · 잎을 더한 것. */
import { createOfficePixels as make, fillOfficeRect as rect, officeShade as shade } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';

/** 사무실 도트의 테두리 색. */
export const INK = '#1d1b26';

export function dot(px: OfficePixels, hex: string, x: number, y: number): void {
  rect(px, hex, x, y, 1, 1);
}

export function ellipse(px: OfficePixels, hex: string, cx: number, cy: number, rx: number, ry: number): void {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
    if (dx * dx + dy * dy <= 1) dot(px, hex, x, y);
  }
}

/** 위와 앞을 칠하고 모서리를 두른 네모 덩이. */
export function slab(top: number, front: number, a: string, b: string): OfficePixels {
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
export function wheels(px: OfficePixels, low: number, left = 4, right = 24): void {
  for (const x of [left, right]) { rect(px, '#23252e', x, low - 3, 4, 3); dot(px, '#8a8fa0', x + 1, low - 2); }
}

/** 칸 하나를 덮는 잎 무더기. k 는 세로로 눌린 만큼. */
export function leaves(px: OfficePixels, k: number, [deep, mid, light, shine] = ['#3c6f49', '#4f8a5b', '#63a56e', '#86c08c']): void {
  const leaf = (hex: string, x: number, y: number, rx: number, ry: number) => ellipse(px, hex, x, y * k, rx, ry * k);
  for (const [x, y] of [[8, 9], [24, 8], [16, 17], [8, 24], [24, 24]]) leaf(deep, x, y, 7, 7);
  for (const [x, y] of [[9, 8], [23, 7], [16, 15], [9, 22], [23, 23]]) leaf(mid, x, y, 5.6, 5.2);
  for (const [x, y] of [[8, 6], [22, 5], [15, 13], [8, 20], [22, 21]]) leaf(light, x, y, 3.2, 2.8);
  for (const [x, y] of [[7, 5], [21, 4], [14, 12], [7, 19], [21, 20]]) rect(px, shine, x, Math.round(y * k), 2, 1);
}
