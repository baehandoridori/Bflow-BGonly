/**
 * 넓은 동작 그림(64×64점)과 캐릭터 기본 그림(32×48점) 사이. 순수 함수만 있다.
 *
 * 넓은 그림의 가운데 아래(좌우 16점씩, 위 16점 안쪽)가 지금 몸의 자리다 — 발 자리는 그대로고, 넓어지는 것은 양옆과 위뿐이다.
 * 동작은 늘 넓은 그림으로 들고 있되, 몸 밖에 아무것도 그리지 않은 칸은 그릴 때 32×48 로 잘라 쓴다(officeTrim): 그런 칸은 화면에
 * 예전과 똑같은 판 · 똑같은 점으로 그려진다.
 */
import { createOfficePixels } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';
import { OFFICE_FACINGS, OFFICE_SPRITE_H, OFFICE_SPRITE_W } from './officeSprite.ts';
import type { OfficeArt } from './officeSprite.ts';

export const OFFICE_WIDE = 64;
/** 넓은 그림 안에서 몸(32×48)이 시작하는 자리. */
export const OFFICE_BODY_X = (OFFICE_WIDE - OFFICE_SPRITE_W) / 2;
export const OFFICE_BODY_Y = OFFICE_WIDE - OFFICE_SPRITE_H;
/**
 * 앉았을 때 의자의 앉는 자리가 놓이는 줄(그림판의 안내선): 앉으면 몸이 0.2 낮아지고 의자의 앉는 자리는 0.48 이므로 발끝에서 0.68, 한 칸이 32점이다.
 * 이 아래는 의자와 책상에 가려질 수 있다.
 */
export const OFFICE_SEAT_Y = OFFICE_WIDE - Math.round(0.68 * OFFICE_SPRITE_W);

export const isOfficeWide = (pixels: OfficePixels): boolean => pixels.w === OFFICE_WIDE && pixels.h === OFFICE_WIDE && pixels.data.length === OFFICE_WIDE * OFFICE_WIDE * 4;
export const isOfficeBody = (pixels: OfficePixels): boolean => pixels.w === OFFICE_SPRITE_W && pixels.h === OFFICE_SPRITE_H && pixels.data.length === OFFICE_SPRITE_W * OFFICE_SPRITE_H * 4;

/** 32×48 그림을 넓은 그림의 가운데 아래에 놓은 새 그림. 이미 넓으면 그대로 돌려준다. */
export function officeWiden(pixels: OfficePixels): OfficePixels {
  if (isOfficeWide(pixels)) return pixels;
  const out = createOfficePixels(OFFICE_WIDE, OFFICE_WIDE), row = OFFICE_SPRITE_W * 4;
  for (let y = 0; y < OFFICE_SPRITE_H; y++) out.data.set(pixels.data.subarray(y * row, (y + 1) * row), ((y + OFFICE_BODY_Y) * OFFICE_WIDE + OFFICE_BODY_X) * 4);
  return out;
}
export function officeWideArt(art: OfficeArt): OfficeArt {
  const out = {} as OfficeArt;
  for (const dir of OFFICE_FACINGS) out[dir] = officeWiden(art[dir]);
  return out;
}

/** 넓은 그림마다 한 번만 센다(동작의 그림은 제자리에서 고치지 않고 갈아 끼운다 — domain/officeAnimation.ts). */
const narrowed = new WeakMap<OfficePixels, OfficePixels>(), spills = new WeakMap<OfficePixels, boolean>(), rises = new WeakMap<OfficePixels, number>();

/** 몸의 자리만 잘라 낸 32×48 그림. 이미 32×48 이면 그대로. */
export function officeNarrow(pixels: OfficePixels): OfficePixels {
  if (!isOfficeWide(pixels)) return pixels;
  let out = narrowed.get(pixels);
  if (!out) {
    out = createOfficePixels(OFFICE_SPRITE_W, OFFICE_SPRITE_H);
    const row = OFFICE_SPRITE_W * 4;
    for (let y = 0; y < OFFICE_SPRITE_H; y++) {
      const from = ((y + OFFICE_BODY_Y) * OFFICE_WIDE + OFFICE_BODY_X) * 4;
      out.data.set(pixels.data.subarray(from, from + row), y * row);
    }
    narrowed.set(pixels, out);
  }
  return out;
}

/** 몸 밖(양옆 · 위)에 그린 점이 있나. */
export function officeSpills(pixels: OfficePixels): boolean {
  if (!isOfficeWide(pixels)) return false;
  let spill = spills.get(pixels);
  if (spill === undefined) {
    spill = false;
    for (let y = 0; y < OFFICE_WIDE && !spill; y++) for (let x = 0; x < OFFICE_WIDE; x++) {
      if (y >= OFFICE_BODY_Y && x === OFFICE_BODY_X) x += OFFICE_SPRITE_W;
      if (pixels.data[(y * OFFICE_WIDE + x) * 4 + 3]) { spill = true; break; }
    }
    spills.set(pixels, spill);
  }
  return spill;
}

/** 화면에 그릴 그림: 몸 밖에 그린 것이 없으면 32×48 로 자른 것, 있으면 넓은 그림 그대로. */
export const officeTrim = (pixels: OfficePixels): OfficePixels => (officeSpills(pixels) ? pixels : officeNarrow(pixels));
/** 넓은 그림을 잘랐을 때의 답을 미리 정해 둔다(서 있는 그림: 넓히기 전의 바로 그 그림을 돌려받는다). */
export function officeTrimsTo(wide: OfficePixels, body: OfficePixels): void {
  narrowed.set(wide, body);
  spills.set(wide, false);
}

/** 몸의 맨 위(32×48 의 첫 줄)보다 위로 올라간 점의 수(0~16). 이름표 · 말풍선을 그만큼 올린다. */
export function officeRise(pixels: OfficePixels): number {
  if (!isOfficeWide(pixels)) return 0;
  let rise = rises.get(pixels);
  if (rise === undefined) {
    let top = 0;
    const row = OFFICE_WIDE * 4;
    while (top < OFFICE_BODY_Y) {
      let any = false;
      for (let i = top * row + 3; i < (top + 1) * row; i += 4) if (pixels.data[i]) { any = true; break; }
      if (any) break;
      top++;
    }
    rise = OFFICE_BODY_Y - top;
    rises.set(pixels, rise);
  }
  return rise;
}
