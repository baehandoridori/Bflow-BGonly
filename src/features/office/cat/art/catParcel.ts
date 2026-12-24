/**
 * 첫 만남의 상자 그림 — 아기 고양이가 든 택배 상자의 면마다의 도트와, 손잡이 구멍으로 나오는 앞발. 입체로 세우는 것은 render/CatParcel.ts 다.
 * 한 점은 고양이의 한 점과 같은 크기다(한 칸이 64점). 빛깔 · 송장 · 발도장 · 테이프는 한솔이 확정한 시안(docs/superpowers/mockups/
 * 2026-12-24-office-kitten/gift.js)의 것을 그대로 옮겼다. 다시 그리지 않는다.
 */
import { createOfficePixels, fillOfficeRect } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';

/** 상자의 치수(도트): 반너비 · 반깊이 · 높이 · 판지의 두께 · 옆 날개(가운데에서 만난다)와 뒤 날개의 길이. */
export const CAT_PARCEL_BOX = { half: 36, deep: 25, high: 41, thick: 1.5, flap: 36, back: 19 } as const;

const K = {
  front: '#c99a5e', lit: '#dcb277', low: '#b3854c', side: '#a97b45', in: '#5f4224', deep: '#3b2817', flap: '#ddb47a', under: '#cfa367', back: '#c79c62', line: '#4d331a',
  tape: '#efe0bb', tape2: '#d9c597', paper: '#f6f2e8', ink: '#5a5563', faint: '#a8a3ac', red: '#c4584a',
} as const;
/** 그림이 없는 면의 빛깔: 바닥 · 판지의 잘린 단면. */
export const CAT_PARCEL_PLAIN = { floor: K.deep, rim: '#e3bf88' } as const;
/** 열릴 때 튀는 테이프와 종이 부스러기의 빛깔. */
export const CAT_PARCEL_SCRAPS = [K.tape, K.flap, K.paper, K.tape2] as const;

/** taped 는 닫혀 있을 때, torn 은 테이프가 뜯긴 뒤의 앞면이다. */
export type CatParcelFace = 'taped' | 'torn' | 'back' | 'side' | 'inLong' | 'inShort' | 'lidLeft' | 'lidRight' | 'under' | 'backFlap';

/** 발도장. */
const PAW = ['.x.x.', 'x.x.x', '.xxx.', 'xxxxx', '.xxx.'];
/** 손잡이 구멍의 가운데(왼쪽 · 위에서, 도트). */
const HOLE = { x: 16, y: 10 } as const;
/** 앞발이 나오는 자리: 상자의 가운데에서 오른쪽으로 · 바닥에서 위로(도트). */
export const CAT_PARCEL_HOLE = { x: HOLE.x - CAT_PARCEL_BOX.half, y: CAT_PARCEL_BOX.high - HOLE.y - 1 } as const;

function wall(w: number, base: string): { px: OfficePixels; dot(x: number, y: number, w: number, h: number, color: string): void } {
  const { high } = CAT_PARCEL_BOX, px = createOfficePixels(w, high), dot = (x: number, y: number, wide: number, tall: number, color: string) => fillOfficeRect(px, color, x, y, wide, tall);
  dot(0, 0, w, high, base);
  return { px, dot };
}
const edges = (dot: (x: number, y: number, w: number, h: number, color: string) => void, w: number): void => { const { high } = CAT_PARCEL_BOX; dot(0, 0, 1, high, K.line); dot(w - 1, 0, 1, high, K.line); dot(0, high - 1, w, 1, K.line); };

function front(open: boolean): OfficePixels {
  const w = CAT_PARCEL_BOX.half * 2, { high } = CAT_PARCEL_BOX, { px, dot } = wall(w, K.front), mid = w / 2;
  dot(0, 0, w, 1, K.lit); dot(0, high - 4, w, 4, K.low);
  // 송장: 받는 곳 · 바코드 · 발도장.
  const x = 43, y = 5; dot(x, y, 24, 17, K.paper); dot(x + 2, y + 2, 9, 1, K.ink); dot(x + 2, y + 5, 14, 1, K.faint); dot(x + 2, y + 7, 11, 1, K.faint);
  for (const at of [0, 2, 3, 5, 7, 8, 10, 12, 13, 15]) dot(x + 2 + at, y + 10, 1, 5, K.ink);
  PAW.forEach((row, j) => [...row].forEach((c, i) => { if (c === 'x') dot(x + 18 + i, y + 1 + j, 1, 1, K.red); }));
  // 테이프: 열리면 뜯긴 자국만 남는다.
  if (open) { dot(mid - 3, 2, 6, 8, K.tape); dot(mid - 3, 1, 2, 1, K.tape); dot(mid + 2, 0, 1, 2, K.tape); } else { dot(mid - 6, 0, 12, 10, K.tape); for (const at of [-6, -1, 3]) dot(mid + at, 10, 3, 1, K.tape); dot(mid - 6, 0, 1, 10, K.tape2); dot(mid + 5, 0, 1, 10, K.tape2); }
  // 손잡이 구멍.
  dot(HOLE.x - 7, HOLE.y, 14, 5, K.deep); dot(HOLE.x - 6, HOLE.y - 1, 12, 7, K.deep); dot(HOLE.x - 6, HOLE.y + 6, 12, 1, K.lit);
  edges(dot, w);
  return px;
}
function plain(w: number, base: string): OfficePixels {
  const { px, dot } = wall(w, base), { high } = CAT_PARCEL_BOX;
  dot(0, high - 4, w, 4, base === K.front ? K.low : '#94693a');
  edges(dot, w);
  return px;
}
/** 안쪽 벽: 위의 셋에 하나쯤만 밝고, 그 아래는 어둡다. */
function inside(w: number): OfficePixels { const { px, dot } = wall(w, K.in), deep = Math.round(CAT_PARCEL_BOX.high * 0.38); dot(0, deep, w, CAT_PARCEL_BOX.high - deep, K.deep); return px; }

/** 옆 날개의 겉면(접힌 데가 아래, 끝이 위): 끝에 테이프가 반씩 붙어 있다. */
function lid(): OfficePixels {
  const { deep, flap } = CAT_PARCEL_BOX, w = deep * 2, px = createOfficePixels(w, flap);
  fillOfficeRect(px, K.flap, 0, 0, w, flap);
  fillOfficeRect(px, K.tape, 0, 0, w, 6); fillOfficeRect(px, K.tape2, 0, 0, w, 1); fillOfficeRect(px, K.tape2, 0, 5, w, 1);
  fillOfficeRect(px, K.line, 0, 0, 1, flap); fillOfficeRect(px, K.line, w - 1, 0, 1, flap);
  return px;
}
function flap(w: number, h: number, base: string): OfficePixels {
  const px = createOfficePixels(w, h);
  fillOfficeRect(px, base, 0, 0, w, h);
  fillOfficeRect(px, K.line, 0, 0, w, 1); fillOfficeRect(px, K.line, 0, 0, 1, h); fillOfficeRect(px, K.line, w - 1, 0, 1, h);
  return px;
}

/** 면마다의 그림(왼쪽 위부터). */
export function catParcelPictures(): Record<CatParcelFace, OfficePixels> {
  const { half, deep, flap: long, back } = CAT_PARCEL_BOX;
  return {
    taped: front(false), torn: front(true), back: plain(half * 2, K.front), side: plain(deep * 2, K.side), inLong: inside(half * 2), inShort: inside(deep * 2),
    lidLeft: lid(), lidRight: lid(), under: flap(deep * 2, long, K.under), backFlap: flap(half * 2, back, K.back),
  };
}

/** 구멍 밖으로 long(1~12)점만큼 나온 앞발. wag(-1 · 0 · 1)는 끝이 쏠린 쪽. 그림의 가운데 위가 구멍이다. */
export function catParcelPaw(long: number, wag: number): OfficePixels {
  const W = 12, px = createOfficePixels(W, long + 2), dot = (x: number, y: number, w: number, color: string) => fillOfficeRect(px, color, x, y, w, 1);
  for (let j = 0; j < long; j++) {
    const end = long - 1 - j, wide = end === 0 ? 4 : 6, x = 3 + (end === 0 ? 1 : 0) + Math.round(wag * j * 0.12);
    dot(x - 1, j, wide + 2, '#1d1a24'); dot(x, j, wide, end > 6 ? '#2c2834' : end < 2 ? '#dcd7cf' : '#f7f4ee');
  }
  if (long > 3) { const lean = Math.round(wag * (long - 1) * 0.12); for (const at of [1, 4]) { dot(3 + at + lean, long - 1, 1, '#8d8791'); dot(3 + at + lean, long, 1, '#8d8791'); } dot(3 + lean, long + 1, 6, '#1d1a24'); }
  return px;
}
