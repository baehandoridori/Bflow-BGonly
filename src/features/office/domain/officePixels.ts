/**
 * 도트 그림판 — 점마다 빨강·초록·파랑·투명도 4바이트로 적는 작은 그림. 캔버스 없이 네모를 채우고 테두리를 두른다.
 * 줄은 위에서 아래로 적는다(0번 줄이 맨 위). three·DOM 이 없어 테스트가 그대로 가져온다.
 */

export interface OfficePixels {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

export function createOfficePixels(w: number, h: number): OfficePixels {
  return { w, h, data: new Uint8ClampedArray(w * h * 4) };
}

/** '#rrggbb' → [r, g, b]. 모양이 다르면 검정. */
export function officeHexToRgb(hex: string): [number, number, number] {
  const n = /^#[0-9a-fA-F]{6}$/.test(hex) ? parseInt(hex.slice(1), 16) : 0;
  return [n >> 16, (n >> 8) & 255, n & 255];
}

/** 색을 밝게(k > 0) 또는 어둡게(k < 0) 한다. k 는 -1~1. */
export function officeShade(hex: string, k: number): string {
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  const [r, g, b] = officeHexToRgb(hex);
  return '#' + ((1 << 24) | (f(r) << 16) | (f(g) << 8) | f(b)).toString(16).slice(1);
}

/** 네모를 한 색으로 채운다. 그림판 밖으로 나간 부분은 버린다. */
export function fillOfficeRect(px: OfficePixels, hex: string, x: number, y: number, w: number, h: number): void {
  const [r, g, b] = officeHexToRgb(hex);
  const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(px.w, x + w), y1 = Math.min(px.h, y + h);
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
    const i = (yy * px.w + xx) * 4;
    px.data[i] = r; px.data[i + 1] = g; px.data[i + 2] = b; px.data[i + 3] = 255;
  }
}

/** 16점 기준으로 적어 둔 네모를 k배로 키워 채우는 붓을 만든다. */
export function officeScaledBrush(px: OfficePixels, k: number): (hex: string, x: number, y: number, w: number, h: number) => void {
  return (hex, x, y, w, h) => {
    const x0 = Math.round(x * k), y0 = Math.round(y * k);
    fillOfficeRect(px, hex, x0, y0, Math.round((x + w) * k) - x0, Math.round((y + h) * k) - y0);
  };
}

/** 그림의 바깥 가장자리에 한 점 굵기의 테두리를 두른다(위·아래·왼쪽·오른쪽으로 맞닿은 빈 점). */
export function outlineOfficePixels(px: OfficePixels, hex = '#1d1b26'): void {
  const { w, h, data } = px, put: number[] = [];
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) put.push(x, y);
  }
  for (let i = 0; i < put.length; i += 2) fillOfficeRect(px, hex, put[i], put[i + 1], 1, 1);
}

/** 좌우를 뒤집은 새 그림. */
export function mirrorOfficePixels(src: OfficePixels): OfficePixels {
  const out = createOfficePixels(src.w, src.h), { w, h } = src;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = (y * w + x) * 4, b = (y * w + w - 1 - x) * 4;
    out.data[b] = src.data[a]; out.data[b + 1] = src.data[a + 1]; out.data[b + 2] = src.data[a + 2]; out.data[b + 3] = src.data[a + 3];
  }
  return out;
}
