/** 도트를 찍는 붓 — 사무실의 그림판(domain/officePixels)에 점과 타원을 더한 것. */
import { fillOfficeRect } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';

/** 사무실 도트의 테두리 색. */
export const INK = '#1d1b26';

export function dot(px: OfficePixels, hex: string, x: number, y: number): void {
  fillOfficeRect(px, hex, x, y, 1, 1);
}

export function ellipse(px: OfficePixels, hex: string, cx: number, cy: number, rx: number, ry: number): void {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
    if (dx * dx + dy * dy <= 1) dot(px, hex, x, y);
  }
}
