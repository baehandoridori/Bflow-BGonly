/**
 * 고양이의 상자 그림 — 누가 매직으로 '대준이네'라고 써 놓은 택배 상자. 면마다의 도트만 짓는다(입체로 세우는 것은 render/CatBox.ts).
 * 한 점은 고양이의 한 점과 같은 크기다(한 칸이 64점). 빛깔은 한솔이 고른 시안(docs/superpowers/mockups/2026-12-23-office-cat/scenes.js 의 KRAFT)이다.
 */
import { createOfficePixels, fillOfficeRect, officeShade } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';

/** 상자의 치수(도트): 반너비 · 반깊이 · 높이 · 판지의 두께 · 날개의 길이. */
export const CAT_BOX = { half: 28, deep: 21, high: 30, thick: 1.5, flap: 19 } as const;

const KRAFT = { front: '#c99a5e', side: '#a97b45', in: '#835b32', flap: '#ddb47a', line: '#4d331a', tape: '#e9d9b8', ink: '#33261d' } as const;
/** 날개의 아랫면 · 판지의 잘린 단면 · 상자의 바닥. */
export const CAT_BOX_PLAIN = { under: '#b58a50', rim: '#ecca94', floor: '#543a20' } as const;

export type CatBoxFace = 'front' | 'back' | 'side' | 'inLong' | 'inShort' | 'flapLong' | 'flapShort';

/** 판지의 결: 가로로 짧은 올이 드문드문 있다. */
function fibers(px: OfficePixels, base: string, seed: number): void {
  fillOfficeRect(px, base, 0, 0, px.w, px.h);
  let a = seed >>> 0;
  const next = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
  for (let i = 0; i < px.w * px.h / 34; i++) fillOfficeRect(px, officeShade(base, next() < 0.5 ? 0.09 : -0.07), Math.floor(next() * px.w), Math.floor(next() * px.h), 2 + Math.floor(next() * 4), 1);
}
/** 글자 도트를 찍는다. */
function stamp(px: OfficePixels, rows: readonly string[], x: number, y: number, color: string): void {
  rows.forEach((row, dy) => [...row].forEach((dot, dx) => { if (dot === '#') fillOfficeRect(px, color, x + dx, y + dy, 1, 1); }));
}
const edge = (px: OfficePixels): void => { const { w, h } = px; fillOfficeRect(px, KRAFT.line, 0, 0, 1, h); fillOfficeRect(px, KRAFT.line, w - 1, 0, 1, h); fillOfficeRect(px, KRAFT.line, 0, h - 1, w, 1); };

/** 매직으로 굵게 쓴 네 글자. 삐뚤빼뚤하게 놓는다(글자마다의 높이). */
const MARKER: ReadonlyArray<{ x: number; y: number; rows: readonly string[] }> = [
  { x: 3, y: 12, rows: ['......##..##', '#####.##..##', '#####.##..##', '##....##..##', '##....######', '##....######', '##....##..##', '#####.##..##', '#####.##..##', '......##..##', '......##..##'] },
  { x: 17, y: 10, rows: ['.#########.', '.#########.', '....###....', '..###.###..', '.##.....##.', '...........', '###########', '###########', '.##..##....', '.##..##....', '.##........', '.#########.', '.#########.'] },
  { x: 30, y: 11, rows: ['.......##', '.####..##', '######.##', '##..##.##', '##..##.##', '##..##.##', '##..##.##', '######.##', '.####..##', '.......##', '.......##'] },
  { x: 41, y: 12, rows: ['......##..##', '##....##..##', '##....##..##', '##....##..##', '##..####..##', '##..####..##', '##....##..##', '##....##..##', '#####.##..##', '#####.##..##', '......##..##'] },
];
/** 상자 옆면의 표시: 이쪽이 위. */
const UPWARD = ['..#.....#..', '.###...###.', '#####.#####', '..#.....#..', '..#.....#..', '..#.....#..', '..#.....#..', '...........', '###########'];
/** 송장의 받는 사람. */
const NAME: ReadonlyArray<{ x: number; rows: readonly string[] }> = [
  { x: 0, rows: ['#####..#', '..#....#', '..#..###', '.#.#...#', '#...#..#', '.......#', '..####..', '.#....#.', '.#....#.', '..####..'] },
  { x: 10, rows: ['......#.#', '####..#.#', '#.....#.#', '#.....###', '#.....#.#', '#.....#.#', '####..#.#', '......#.#', '......#.#'] },
  { x: 21, rows: ['.#####.', '...#...', '..#.#..', '.#...#.', '.......', '#######', '...#...', '.#.#...', '.#.....', '.#####.'] },
];

function front(): OfficePixels {
  const px = createOfficePixels(CAT_BOX.half * 2, CAT_BOX.high);
  fibers(px, KRAFT.front, 5);
  // 아래로 갈수록 한 단 어둡다.
  shadeRows(px, 24, 0.1);
  edge(px);
  // 뜯다 만 테이프.
  fillOfficeRect(px, KRAFT.tape, 23, 0, 10, 5); stamp(px, ['##.###.##.', '.#..##..#.', '....#.....'], 23, 5, KRAFT.tape);
  fillOfficeRect(px, officeShade(KRAFT.tape, -0.14), 23, 0, 1, 6); fillOfficeRect(px, officeShade(KRAFT.tape, -0.14), 32, 0, 1, 5);
  for (const { x, y, rows } of MARKER) stamp(px, rows, x, y, KRAFT.ink);
  return px;
}
function back(): OfficePixels {
  const px = createOfficePixels(CAT_BOX.half * 2, CAT_BOX.high);
  fibers(px, KRAFT.front, 9);
  shadeRows(px, 24, 0.1);
  edge(px);
  // 송장: 받는 사람은 정대준이다.
  fillOfficeRect(px, '#b8b2a4', 9, 4, 38, 23); fillOfficeRect(px, '#f3f0e8', 10, 5, 36, 21);
  fillOfficeRect(px, '#4b5578', 10, 5, 36, 3);
  for (const { x, rows } of NAME) stamp(px, rows, 14 + x, 10, '#2c2f42');
  for (let i = 0, x = 12; x < 44; i++) { const w = [1, 2, 1, 1, 3, 1, 2][i % 7]; fillOfficeRect(px, '#2c2f42', x, 22, w, 3); x += w + [1, 1, 2, 1, 1, 2][i % 6]; }
  return px;
}
function side(): OfficePixels {
  const px = createOfficePixels(CAT_BOX.deep * 2, CAT_BOX.high);
  fibers(px, KRAFT.side, 13);
  shadeRows(px, 24, 0.1);
  edge(px);
  // 손잡이 구멍과 '이쪽이 위' 표시.
  fillOfficeRect(px, KRAFT.line, 14, 5, 14, 4); fillOfficeRect(px, '#2f1f10', 15, 5, 12, 3); fillOfficeRect(px, KRAFT.side, 14, 5, 1, 1); fillOfficeRect(px, KRAFT.side, 27, 5, 1, 1); fillOfficeRect(px, KRAFT.side, 14, 8, 1, 1); fillOfficeRect(px, KRAFT.side, 27, 8, 1, 1);
  stamp(px, UPWARD, 16, 14, officeShade(KRAFT.line, 0.12));
  return px;
}
/** 안쪽 벽: 깊을수록 어둡다. */
function inside(w: number, seed: number): OfficePixels {
  const px = createOfficePixels(w, CAT_BOX.high);
  fibers(px, KRAFT.in, seed);
  shadeRows(px, 7, 0.17); shadeRows(px, 16, 0.2);
  return px;
}
/** 날개의 윗면(접힌 데가 아래, 끝이 위). */
function flap(w: number, seed: number, tape: boolean): OfficePixels {
  const px = createOfficePixels(w, CAT_BOX.flap), h = px.h;
  fibers(px, KRAFT.flap, seed);
  fillOfficeRect(px, officeShade(KRAFT.flap, -0.22), 0, h - 2, w, 1); fillOfficeRect(px, officeShade(KRAFT.flap, -0.1), 0, h - 1, w, 1);
  if (tape) { fillOfficeRect(px, KRAFT.tape, w / 2 - 5, 0, 10, 9); stamp(px, ['##.##.###.', '.#..#.##..'], w / 2 - 5, 9, KRAFT.tape); }
  fillOfficeRect(px, officeShade(KRAFT.flap, 0.3), 0, 0, w, 1);
  fillOfficeRect(px, officeShade(KRAFT.line, 0.2), 0, 0, 1, h); fillOfficeRect(px, officeShade(KRAFT.line, 0.2), w - 1, 0, 1, h);
  return px;
}
/** y 줄부터 아래를 k 만큼 어둡게. 경계의 한 줄은 한 점 걸러 섞는다. */
function shadeRows(px: OfficePixels, y: number, k: number): void {
  for (let at = y * px.w; at < px.w * px.h; at++) { if (at < (y + 1) * px.w && at % 2) continue; for (let i = 0; i < 3; i++) px.data[at * 4 + i] *= 1 - k; }
}

/** 면마다의 그림(왼쪽 위부터). */
export function catBoxPictures(): Record<CatBoxFace, OfficePixels> {
  const { half, deep } = CAT_BOX;
  return { front: front(), back: back(), side: side(), inLong: inside(half * 2, 17), inShort: inside(deep * 2, 21), flapLong: flap(half * 2, 25, true), flapShort: flap(deep * 2, 29, false) };
}

/** 상자가 걸을 때 밑으로 나오는 앞발 하나(고양이의 털빛). */
export const CAT_BOX_PAW: { colors: Readonly<Record<string, string>>; rows: readonly string[] } = {
  colors: { o: '#0d0b11', a: '#353140', b: '#24212d' },
  rows: ['.oaaaao.', 'oaaaaaao', 'oaaaaaao', 'oabaabao', 'oabaabao', '.oooooo.'],
};
