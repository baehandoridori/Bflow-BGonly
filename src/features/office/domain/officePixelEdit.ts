/**
 * 도트 그림을 고치는 연산 — 붓 찍기, 선 긋기, 채우기, 네모 잘라 옮기기, 뒤집기, 붙여넣기, 색 바꾸기 계산.
 * 그림판(OfficePixels)의 점을 그 자리에서 바꾼다. three 도 DOM 도 없어 테스트가 그대로 가져온다.
 * 편집기의 상태(도구, 되돌리기, 선택)는 officePixelEditor.ts 가 쥐고 여기의 함수를 부른다.
 */
import { createOfficePixels } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';

/** 점 하나의 색: 빨강·초록·파랑·투명도(0~255). */
export type OfficeRgba = readonly [number, number, number, number];
/** 빈 점(지우개가 찍는 색). */
export const OFFICE_CLEAR: OfficeRgba = [0, 0, 0, 0];

/** 점 단위 네모. */
export interface OfficePixelRect { x: number; y: number; w: number; h: number }

const hex2 = (v: number) => (v < 16 ? '0' : '') + v.toString(16);

export function officeRgbToHex(r: number, g: number, b: number): string {
  return '#' + hex2(r & 255) + hex2(g & 255) + hex2(b & 255);
}

/** '#rrggbb' → 불투명한 점의 색. 모양이 다르면 검정. */
export function officeHexToRgba(hex: string): OfficeRgba {
  const n = /^#[0-9a-fA-F]{6}$/.test(hex) ? parseInt(hex.slice(1), 16) : 0;
  return [n >> 16, (n >> 8) & 255, n & 255, 255];
}

/** 색상(0~360) · 채도(0~1) · 밝기(0~1). */
export function officeRgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return [(h * 60 + 360) % 360, max ? d / max : 0, max / 255];
}

export function officeHsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const f = (n: number) => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))); };
  return [f(5), f(3), f(1)];
}

export function cloneOfficePixels(src: OfficePixels): OfficePixels {
  return { w: src.w, h: src.h, data: new Uint8ClampedArray(src.data) };
}

/** 한 점의 색. 그림판 밖이면 null. */
export function officeGetPixel(px: OfficePixels, x: number, y: number): OfficeRgba | null {
  if (x < 0 || y < 0 || x >= px.w || y >= px.h) return null;
  const i = (y * px.w + x) * 4, d = px.data;
  return [d[i], d[i + 1], d[i + 2], d[i + 3]];
}

/** 한 점을 찍는다. 그림판 밖이면 아무 일도 없다. */
export function officeSetPixel(px: OfficePixels, x: number, y: number, c: OfficeRgba): void {
  if (x < 0 || y < 0 || x >= px.w || y >= px.h) return;
  const i = (y * px.w + x) * 4, d = px.data;
  d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3];
}

/** 붓 한 번: 굵기(size)만큼의 네모로 찍는다. mirror 면 좌우 반대편에도 찍는다. */
export function officeDab(px: OfficePixels, x: number, y: number, size: number, c: OfficeRgba, mirror = false): void {
  const o = -Math.floor((size - 1) / 2);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    officeSetPixel(px, x + o + i, y + o + j, c);
    if (mirror) officeSetPixel(px, px.w - 1 - (x + o + i), y + o + j, c);
  }
}

/** 앞 점에서 이 점까지 끊기지 않게 찍는다(앞 점은 이미 찍혀 있다). */
export function officeDabLine(px: OfficePixels, x0: number, y0: number, x1: number, y1: number, size: number, c: OfficeRgba, mirror = false): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 1; i <= n; i++) officeDab(px, Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), size, c, mirror);
}

/** 채우기: (x, y) 와 같은 색으로 이어진 점들(위·아래·왼쪽·오른쪽)을 c 로 바꾼다. 바뀐 것이 있으면 true. */
export function officeFlood(px: OfficePixels, x: number, y: number, c: OfficeRgba): boolean {
  const from = officeGetPixel(px, x, y);
  if (!from || (from[0] === c[0] && from[1] === c[1] && from[2] === c[2] && from[3] === c[3])) return false;
  const { w, h, data: a } = px, stack = [x, y];
  while (stack.length) {
    const py = stack.pop() as number, qx = stack.pop() as number;
    if (qx < 0 || py < 0 || qx >= w || py >= h) continue;
    const i = (py * w + qx) * 4;
    if (a[i] !== from[0] || a[i + 1] !== from[1] || a[i + 2] !== from[2] || a[i + 3] !== from[3]) continue;
    a[i] = c[0]; a[i + 1] = c[1]; a[i + 2] = c[2]; a[i + 3] = c[3];
    stack.push(qx + 1, py, qx - 1, py, qx, py + 1, qx, py - 1);
  }
  return true;
}

/** 두 점을 모서리로 하는 네모를 그림판 안으로 잘라 돌려준다. 그림판과 겹치지 않으면 null. */
export function officeRectBetween(ax: number, ay: number, bx: number, by: number, w: number, h: number): OfficePixelRect | null {
  const x0 = Math.max(0, Math.min(ax, bx)), y0 = Math.max(0, Math.min(ay, by)), x1 = Math.min(w - 1, Math.max(ax, bx)), y1 = Math.min(h - 1, Math.max(ay, by));
  return x1 < x0 || y1 < y0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** 네모 안의 점들을 새 그림으로 떠낸다(원본은 그대로). 그림판 밖은 빈 점이다. */
export function officeCopyRect(px: OfficePixels, rect: OfficePixelRect): OfficePixels {
  const out = createOfficePixels(rect.w, rect.h);
  for (let y = 0; y < rect.h; y++) for (let x = 0; x < rect.w; x++) {
    const c = officeGetPixel(px, rect.x + x, rect.y + y);
    if (c) officeSetPixel(out, x, y, c);
  }
  return out;
}

/** 네모 안을 비운다. */
export function officeClearRect(px: OfficePixels, rect: OfficePixelRect): void {
  for (let y = 0; y < rect.h; y++) for (let x = 0; x < rect.w; x++) officeSetPixel(px, rect.x + x, rect.y + y, OFFICE_CLEAR);
}

/** 그림 조각을 (x, y) 에 얹는다. 조각의 빈 점은 아래 그림을 지우지 않는다. 그림판 밖으로 나간 부분은 버린다. */
export function officeStamp(px: OfficePixels, piece: OfficePixels, x: number, y: number): void {
  for (let j = 0; j < piece.h; j++) for (let i = 0; i < piece.w; i++) {
    const s = (j * piece.w + i) * 4;
    if (piece.data[s + 3] === 0) continue;
    officeSetPixel(px, x + i, y + j, [piece.data[s], piece.data[s + 1], piece.data[s + 2], piece.data[s + 3]]);
  }
}

/** 네모 안의 점들을 (dx, dy) 만큼 옮긴다: 떠내고, 비우고, 옮긴 자리에 얹는다. 옮겨진 네모를 돌려준다. */
export function officeMoveRect(px: OfficePixels, rect: OfficePixelRect, dx: number, dy: number): OfficePixelRect {
  const piece = officeCopyRect(px, rect);
  officeClearRect(px, rect);
  officeStamp(px, piece, rect.x + dx, rect.y + dy);
  return { x: rect.x + dx, y: rect.y + dy, w: rect.w, h: rect.h };
}

/** 그 자리에서 좌우를 뒤집는다. */
export function officeFlipInPlace(px: OfficePixels): void {
  const { w, h, data } = px;
  for (let y = 0; y < h; y++) for (let x = 0; x < w >> 1; x++) {
    const a = (y * w + x) * 4, b = (y * w + w - 1 - x) * 4;
    for (let k = 0; k < 4; k++) { const t = data[a + k]; data[a + k] = data[b + k]; data[b + k] = t; }
  }
}

/**
 * 그림 한 장을 통째로 붙여넣는다(포즈 사이 옮기기). 크기가 같으면 그대로 바꾸고, 다르면 비운 뒤 아래쪽 가운데에 맞춰
 * 들어가는 만큼만 붙인다.
 */
export function officePasteWhole(dst: OfficePixels, src: OfficePixels): void {
  if (src.w === dst.w && src.h === dst.h) { dst.data.set(src.data); return; }
  dst.data.fill(0);
  const ox = Math.floor((dst.w - src.w) / 2), oy = dst.h - src.h;
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    const s = (y * src.w + x) * 4;
    officeSetPixel(dst, x + ox, y + oy, [src.data[s], src.data[s + 1], src.data[s + 2], src.data[s + 3]]);
  }
}

/** 점이 하나도 없는 빈 그림인지. */
export function officePixelsBlank(px: OfficePixels): boolean {
  for (let i = 3; i < px.data.length; i += 4) if (px.data[i] > 0) return false;
  return true;
}
