/**
 * 실험실 — 빛이 비추는 무늬(쿠키). 스포트라이트에 달면 그 무늬대로 바닥 · 벽에 빛이 떨어진다.
 * 그림은 가장 가까운 점으로 읽어 도트처럼 또렷하게 떨어진다.
 */
import { CanvasTexture, ClampToEdgeWrapping, DataTexture, NearestFilter } from 'three';

function cookie(size: number, paint: (x: number, y: number) => [number, number, number]): DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, g, b] = paint(x, y);
    const i = (y * size + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
  }
  const texture = new DataTexture(data, size, size);
  texture.magFilter = NearestFilter; texture.minFilter = NearestFilter;
  texture.wrapS = ClampToEdgeWrapping; texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** 창틀 무늬: 네 칸 유리(가운데 십자 창살), 가장자리는 어둡게. blinds 면 가로 블라인드 줄. */
export function windowCookie(blinds = false): DataTexture {
  const size = 32;
  return cookie(size, (x, y) => {
    const edge = x < 4 || x > 27 || y < 4 || y > 27;
    const bar = (x >= 15 && x <= 16) || (y >= 15 && y <= 16);
    const slat = blinds && y % 4 === 0;
    const v = edge || bar || slat ? 0 : 255;
    return [v, v, v];
  });
}

/**
 * 손전등: 가운데가 밝고 가장자리로 갈수록 고르게 옅어지는 빛. 둘레의 고리(반사판 자국)와 가운데의 밝은 점은 넣지 않는다
 * (한솔 2026-12-19 — 원을 감싸는 띠가 보인다).
 */
export function flashlightCookie(): DataTexture {
  const size = 32;
  return cookie(size, (x, y) => {
    const dx = (x + 0.5) / size - 0.5, dy = (y + 0.5) / size - 0.5;
    const r = Math.sqrt(dx * dx + dy * dy) * 2;
    const v = r > 1 ? 0 : 1 - 0.45 * r * r;
    const c = Math.round(Math.max(0, Math.min(1, v)) * 255);
    return [c, Math.round(c * 0.97), Math.round(c * 0.86)];
  });
}

/** 프로젝터: 그림판(캔버스)을 그대로 비춘다. 그림판이 바뀌면 needsUpdate 를 켠다. */
export function canvasCookie(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.magFilter = NearestFilter; texture.minFilter = NearestFilter;
  texture.wrapS = ClampToEdgeWrapping; texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  return texture;
}
