/** 동일한 RGBA가 이어지는 길이를 기록한다. 무늬가 많으면 원본 바이트를 그대로 보관한다. 그림의 크기는 적지 않으므로 푸는 쪽이 안다. */
import type { OfficePixels } from './officePixels.ts';
import { createOfficePixels } from './officePixels.ts';
import { OFFICE_SPRITE_H, OFFICE_SPRITE_W } from './officeSprite.ts';

const packed = new WeakMap<OfficePixels, string>();

/** 묶은 글은 그림마다 기억한다 — 제자리에서 고치는 그림에는 쓰지 않는다. */
export function packOfficePixels(pixels: OfficePixels): string {
  const previous = packed.get(pixels);
  if (previous) return previous;
  const data = pixels.data, size = pixels.w * pixels.h * 4;
  if (data.length !== size) throw new Error('그림 크기가 맞지 않아요.');
  const bytes: number[] = [];
  for (let i = 0; i < size && bytes.length < size;) {
    let next = i + 4;
    while (next < size && next - i < 255 * 4
      && data[i] === data[next] && data[i + 1] === data[next + 1]
      && data[i + 2] === data[next + 2] && data[i + 3] === data[next + 3]) next += 4;
    bytes.push((next - i) / 4, data[i], data[i + 1], data[i + 2], data[i + 3]);
    i = next;
  }
  const encoded = bytes.length < size
    ? 'r' + btoa(String.fromCharCode(...bytes)) : 'p' + btoa(String.fromCharCode(...data));
  packed.set(pixels, encoded);
  return encoded;
}

export function unpackOfficePixels(encoded: unknown, w: number, h: number): OfficePixels {
  const bad = () => new Error('저장한 그림이 잘렸거나 잘못된 형식이에요.'), size = w * h * 4;
  if (typeof encoded !== 'string' || encoded.length > 1 + Math.ceil(size / 3) * 4) throw bad();
  const bytes = atob(encoded.slice(1)), pixels = createOfficePixels(w, h);
  if (encoded[0] === 'p') {
    if (bytes.length !== size) throw bad();
    for (let i = 0; i < size; i++) pixels.data[i] = bytes.charCodeAt(i);
  } else {
    if (encoded[0] !== 'r' || bytes.length % 5 !== 0) throw bad();
    let offset = 0;
    for (let i = 0; i < bytes.length; i += 5) {
      const n = bytes.charCodeAt(i);
      if (!n || offset + n * 4 > size) throw bad();
      for (let pixel = 0; pixel < n; pixel++) {
        for (let channel = 1; channel <= 4; channel++) pixels.data[offset++] = bytes.charCodeAt(i + channel);
      }
    }
    if (offset !== size) throw bad();
  }
  packed.set(pixels, encoded);
  return pixels;
}

/** 옛 앱의 동작 그림(32×48 고정). 옛 저장본을 읽고 옛 앱에게 보낼 때만 쓴다. */
export function packOfficeAnimationPixels(pixels: OfficePixels): string {
  if (pixels.w !== OFFICE_SPRITE_W || pixels.h !== OFFICE_SPRITE_H) throw new Error('그림 크기가 맞지 않아요.');
  return packOfficePixels(pixels);
}
export const unpackOfficeAnimationPixels = (encoded: unknown): OfficePixels => unpackOfficePixels(encoded, OFFICE_SPRITE_W, OFFICE_SPRITE_H);
