/** 동일한 RGBA가 이어지는 길이를 기록한다. 무늬가 많으면 원본 바이트를 그대로 보관한다. */
import type { OfficePixels } from './officePixels.ts';
import { createOfficePixels } from './officePixels.ts';
import { OFFICE_SPRITE_H, OFFICE_SPRITE_W } from './officeSprite.ts';

const BYTES = OFFICE_SPRITE_W * OFFICE_SPRITE_H * 4;
const packed = new WeakMap<OfficePixels, string>();

export function packOfficeAnimationPixels(pixels: OfficePixels): string {
  const previous = packed.get(pixels);
  if (previous) return previous;
  const data = pixels.data;
  if (data.length !== BYTES) throw new Error('그림 크기가 맞지 않아요.');
  const bytes: number[] = [];
  for (let i = 0; i < BYTES && bytes.length < BYTES;) {
    let next = i + 4;
    while (next < BYTES && next - i < 255 * 4
      && data[i] === data[next] && data[i + 1] === data[next + 1]
      && data[i + 2] === data[next + 2] && data[i + 3] === data[next + 3]) next += 4;
    bytes.push((next - i) / 4, data[i], data[i + 1], data[i + 2], data[i + 3]);
    i = next;
  }
  const encoded = bytes.length < BYTES
    ? 'r' + btoa(String.fromCharCode(...bytes)) : 'p' + btoa(String.fromCharCode(...data));
  packed.set(pixels, encoded);
  return encoded;
}

export function unpackOfficeAnimationPixels(encoded: unknown): OfficePixels {
  const bad = () => new Error('저장한 그림이 잘렸거나 잘못된 형식이에요.');
  if (typeof encoded !== 'string' || encoded.length > 1 + Math.ceil(BYTES / 3) * 4) throw bad();
  const bytes = atob(encoded.slice(1)), pixels = createOfficePixels(OFFICE_SPRITE_W, OFFICE_SPRITE_H);
  if (encoded[0] === 'p') {
    if (bytes.length !== BYTES) throw bad();
    for (let i = 0; i < BYTES; i++) pixels.data[i] = bytes.charCodeAt(i);
  } else {
    if (encoded[0] !== 'r' || bytes.length % 5 !== 0) throw bad();
    let offset = 0;
    for (let i = 0; i < bytes.length; i += 5) {
      const n = bytes.charCodeAt(i);
      if (!n || offset + n * 4 > BYTES) throw bad();
      for (let pixel = 0; pixel < n; pixel++) {
        for (let channel = 1; channel <= 4; channel++) pixels.data[offset++] = bytes.charCodeAt(i + channel);
      }
    }
    if (offset !== BYTES) throw bad();
  }
  packed.set(pixels, encoded);
  return pixels;
}
