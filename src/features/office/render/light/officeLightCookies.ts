/**
 * 사무실 불을 끈 실내(v1.172.0) — 빛이 비추는 무늬(쿠키). 스포트라이트에 달면 그 무늬대로 바닥 · 벽에 빛이 떨어진다.
 * 그림은 가장 가까운 점으로 읽어 도트처럼 또렷하게 떨어진다. 밤 사무실 실험실(office-lab/modes/labCookies.ts)과 같은 그림이다.
 */
import { ClampToEdgeWrapping, DataTexture, NearestFilter } from 'three';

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
export function officeWindowCookie(blinds = false): DataTexture {
  const size = 32;
  return cookie(size, (x, y) => {
    const edge = x < 4 || x > 27 || y < 4 || y > 27;
    const bar = (x >= 15 && x <= 16) || (y >= 15 && y <= 16);
    const slat = blinds && y % 4 === 0;
    const v = edge || bar || slat ? 0 : 255;
    return [v, v, v];
  });
}

/** 손전등: 가운데가 밝고 가장자리로 갈수록 고르게 옅어지는 빛. 둘레의 고리는 넣지 않는다(한솔 2026-12-19 — 원을 감싸는 띠가 보인다). */
export function officeFlashlightCookie(): DataTexture {
  const size = 32;
  return cookie(size, (x, y) => {
    const dx = (x + 0.5) / size - 0.5, dy = (y + 0.5) / size - 0.5;
    const r = Math.sqrt(dx * dx + dy * dy) * 2;
    const v = r > 1 ? 0 : 1 - 0.45 * r * r;
    const c = Math.round(Math.max(0, Math.min(1, v)) * 255);
    return [c, Math.round(c * 0.97), Math.round(c * 0.86)];
  });
}
