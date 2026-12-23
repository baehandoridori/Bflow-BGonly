/**
 * 색 맞춰 복사 — 한 옷에서 그린 동작을 다른 옷의 색으로 옮긴다. 순수 함수만 있다. 누를 때와 새 이름으로 옷장에 넣을 때만 셈한다.
 *
 * 1. 두 옷의 서 있는 그림(네 방향)을 겹쳐, 색마다 같은 자리에서 가장 많이 만난 색을 짝으로 삼는다(살은 살과, 셔츠는 셔츠와 만난다).
 * 2. 서 있는 그림에 없던 색(그늘을 더 그렸다든지)은 가장 가까운 색의 짝을 따라가되 밝기 차이를 그대로 옮긴다. 그 짝이 바뀌지 않은 색이면 그대로 두고,
 *    서 있는 그림의 어느 색과도 멀면(손에 든 하트처럼 옷의 색이 아닌 것) 그대로 둔다.
 * 3. 이미 새 옷에 있는 색은 그대로 둔다(옷을 고친 뒤에 그린 칸).
 * 사람이 고른 짝이 늘 먼저다.
 */
import { createOfficePixels, officeHexToRgb } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';
import type { OfficeAnimationSlot, OfficeAnimationTrack, OfficeKeyPixels } from './officeAnimation.ts';
import { OFFICE_FACINGS } from './officeSprite.ts';
import type { OfficeArt } from './officeSprite.ts';

/** 색 → 색('#rrggbb'). */
export type OfficeColorPairs = Map<string, string>;
const hexOf = (rgb: number) => '#' + (0x1000000 | rgb).toString(16).slice(1);
const rgbAt = (data: Uint8ClampedArray, i: number) => data[i] << 16 | data[i + 1] << 8 | data[i + 2];
const parts = (rgb: number): [number, number, number] => [rgb >> 16, (rgb >> 8) & 255, rgb & 255];
const numberOf = (hex: string) => { const [r, g, b] = officeHexToRgb(hex); return r << 16 | g << 8 | b; };
const apart = (a: number, b: number) => { const [r, g, l] = parts(a), [x, y, z] = parts(b); return Math.hypot(r - x, g - y, l - z); };
const light = (rgb: number) => { const [r, g, b] = parts(rgb); return 0.299 * r + 0.587 * g + 0.114 * b; };
/** 서 있는 그림의 색과 이보다 멀면 옷의 색으로 보지 않는다(0~441). */
const FAR = 72;

/** 서 있는 두 그림에서 색의 짝을 찾는다. from 의 색 가운데 to 의 색과 한 번도 겹치지 않은 것(없어진 장식)은 짝이 없다. */
export function matchOfficeColors(from: OfficeArt, to: OfficeArt): OfficeColorPairs {
  const met = new Map<number, Map<number, number>>();
  for (const dir of OFFICE_FACINGS) {
    const a = from[dir].data, b = to[dir].data;
    for (let i = 0; i < a.length && i < b.length; i += 4) {
      if (!a[i + 3] || !b[i + 3]) continue;
      const was = rgbAt(a, i), now = rgbAt(b, i), seen = met.get(was) ?? new Map<number, number>();
      seen.set(now, (seen.get(now) ?? 0) + 1);
      met.set(was, seen);
    }
  }
  const pairs: OfficeColorPairs = new Map();
  for (const [was, seen] of met) {
    // 똑같이 많이 만났으면 그대로인 색, 그다음 가까운 색.
    const [now] = [...seen].sort((x, y) => y[1] - x[1] || Number(y[0] === was) - Number(x[0] === was) || apart(x[0], was) - apart(y[0], was))[0];
    pairs.set(hexOf(was), hexOf(now));
  }
  return pairs;
}

/** 그림들에 쓰인 색(많이 쓰인 차례). */
export function officeColorsOf(pictures: Iterable<OfficePixels>): string[] {
  const count = new Map<number, number>();
  for (const { data } of pictures) for (let i = 0; i < data.length; i += 4) if (data[i + 3]) { const rgb = rgbAt(data, i); count.set(rgb, (count.get(rgb) ?? 0) + 1); }
  return [...count].sort((a, b) => b[1] - a[1]).map(([rgb]) => hexOf(rgb));
}

/** 색 하나하나가 무엇이 되는지. chosen: 사람이 고른 짝(먼저 쓴다). */
export function officeColorPlan(colors: Iterable<string>, from: OfficeArt, to: OfficeArt, chosen: ReadonlyMap<string, string> = new Map()): OfficeColorPairs {
  const pairs = matchOfficeColors(from, to), known = [...pairs].map(([was, now]) => [numberOf(was), numberOf(now)] as const);
  const mine = new Set(officeColorsOf(OFFICE_FACINGS.map((dir) => to[dir]))), plan: OfficeColorPairs = new Map();
  for (const hex of colors) {
    const pick = chosen.get(hex) ?? pairs.get(hex);
    if (pick) { plan.set(hex, pick); continue; }
    plan.set(hex, hex);
    if (mine.has(hex) || !known.length) continue;
    const rgb = numberOf(hex), near = known.reduce((best, one) => (apart(one[0], rgb) < apart(best[0], rgb) ? one : best));
    if (near[0] === near[1] || apart(near[0], rgb) > FAR) continue;
    const lift = light(rgb) - light(near[0]), [r, g, b] = parts(near[1]).map((v) => Math.max(0, Math.min(255, Math.round(v + lift))));
    plan.set(hex, hexOf(r << 16 | g << 8 | b));
  }
  return plan;
}

/** 색을 짝대로 바꾼 새 그림. 바뀐 점이 없으면 같은 그림을 돌려준다. */
export function recolorOfficePixels(pixels: OfficePixels, plan: ReadonlyMap<string, string>): OfficePixels {
  const to = new Map<number, number>();
  for (const [was, now] of plan) if (was !== now) to.set(numberOf(was), numberOf(now));
  let out: OfficePixels | null = null;
  for (let i = 0; i < pixels.data.length; i += 4) {
    const now = pixels.data[i + 3] ? to.get(rgbAt(pixels.data, i)) : undefined;
    if (now === undefined) continue;
    if (!out) { out = createOfficePixels(pixels.w, pixels.h); out.data.set(pixels.data); }
    const [r, g, b] = parts(now);
    out.data[i] = r; out.data[i + 1] = g; out.data[i + 2] = b;
  }
  return out ?? pixels;
}
export function recolorOfficeArt(art: OfficeArt, plan: ReadonlyMap<string, string>): OfficeArt {
  const out = {} as OfficeArt;
  for (const dir of OFFICE_FACINGS) out[dir] = recolorOfficePixels(art[dir], plan);
  return out;
}

/** 색을 맞춘 서 있는 그림과 지금 그림을 겹쳐 본다. same: 어느 한쪽이라도 점이 있는 자리 가운데 색까지 같은 자리의 몫(0~1). differs: 다른 자리만 칠한 그림(#fff). */
export function officeColorFit(from: OfficeArt, to: OfficeArt, plan: ReadonlyMap<string, string>): { same: number; shown: OfficeArt; differs: OfficeArt } {
  const shown = recolorOfficeArt(from, plan), differs = {} as OfficeArt;
  let all = 0, off = 0;
  for (const dir of OFFICE_FACINGS) {
    const a = shown[dir], b = to[dir], mask = differs[dir] = createOfficePixels(a.w, a.h);
    for (let i = 0; i < a.data.length; i += 4) {
      if (!a.data[i + 3] && !b.data[i + 3]) continue;
      all++;
      if (a.data[i + 3] && b.data[i + 3] && rgbAt(a.data, i) === rgbAt(b.data, i)) continue;
      off++;
      mask.data.fill(255, i, i + 4);
    }
  }
  return { same: all ? (all - off) / all : 1, shown, differs };
}

/** 칸 줄들의 키 그림(겹치는 그림은 한 번). */
export function officeSlotPictures(slots: Iterable<OfficeAnimationSlot>): Set<OfficePixels> {
  const pictures = new Set<OfficePixels>();
  for (const slot of slots) for (const dir of OFFICE_FACINGS) for (const pixels of Object.values(slot.tracks[dir])) if (pixels) pictures.add(pixels);
  return pictures;
}
/** 칸 줄들의 색을 바꾼다. 같은 그림을 여러 칸에서 쓰면 바꾼 뒤에도 같은 그림이다(적을 때 한 번만 적힌다). */
export function recolorOfficeSlots(slots: readonly OfficeAnimationSlot[], plan: ReadonlyMap<string, string>): OfficeAnimationSlot[] {
  const done = new Map<OfficePixels, OfficePixels>();
  for (const pixels of officeSlotPictures(slots) as Set<OfficeKeyPixels>) {
    const next: OfficeKeyPixels = recolorOfficePixels(pixels, plan);
    // 손으로 맞춘 머리의 자리는 색과 상관없다.
    if (next !== pixels && pixels.head !== undefined) next.head = pixels.head;
    done.set(pixels, next);
  }
  return slots.map((slot) => {
    const tracks = {} as OfficeAnimationSlot['tracks'];
    let moved = false;
    for (const dir of OFFICE_FACINGS) {
      const track: OfficeAnimationTrack = {};
      for (const [key, pixels] of Object.entries(slot.tracks[dir])) {
        track[Number(key)] = pixels && done.get(pixels)!;
        if (pixels && done.get(pixels) !== pixels) moved = true;
      }
      tracks[dir] = track;
    }
    return moved ? { ...slot, tracks } : slot;
  });
}
