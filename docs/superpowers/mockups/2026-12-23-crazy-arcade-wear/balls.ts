// 풍선: 크기와 숨 쉬는 모양은 모두 게임의 것과 같고 겉모습만 다르다.
import { CAN, FIRE, GOLD_TWINKLE, INK, SEAL, TAU, TWINKLES, art, bake, drawAt, fill, flame, fly, line, make, outline, oval, put, rgb, rnd, shade, sheet, stepped } from './kit.ts';
import type { OfficePixels, Pen, Pic } from './kit.ts';
import { crazyBalloon } from '@office/crazy/render/crazyArt.ts';

/** left 는 터지기까지 남은 틱, sw · sh 는 숨 쉬는 배수. (cx, foot)은 칸의 바닥 가운데. */
export type Ball = (g: Pen, cx: number, foot: number, sw: number, sh: number, now: number, left: number) => void;

/** 게임의 숨(CrazyBoard 의 balloonShape 그대로): 놓자마자 부풀고, 천천히 숨 쉬다가, 터지기 직전에 빨라진다. */
export function breathing(from: number, until: number, now: number): { sw: number; sh: number } {
  const age = Math.max(0, now - from) / 60, over = Math.max(0, 0.8 - Math.max(0, until - now) / 60), rush = over / 0.8;
  const breath = Math.sin((0.7 * age + (3.3 * over * over) / 1.6) * TAU), grow = Math.min(1, 0.55 + Math.max(0, now - from) / 14) * (1 + 0.12 * rush * rush), sway = breath * (0.05 + 0.03 * rush);
  return { sw: grow * (1 + sway), sh: grow * (1 - sway) };
}

const stand = (g: Pen, pic: Pic, cx: number, foot: number, sw: number, sh: number): void => {
  const w = Math.round(pic.width * sw), h = Math.round(pic.height * sh);
  g.fillStyle = 'rgba(20,16,30,.24)'; for (let y = -3; y <= 3; y++) { const half = Math.round(10 * Math.sqrt(Math.max(0, 1 - (y * y) / 9.01))); g.fillRect(Math.round(cx) - half, Math.round(foot) - 5 + y, half * 2, 1); }
  g.drawImage(pic, Math.round(cx) - (w >> 1), Math.round(foot) - 3 - h, w, h);
};
/** 둥근 몸의 밝기: 왼쪽 위에서 빛이 든다. */
const lit = (dx: number, dy: number): number => { const k = dx * 0.55 + dy * 0.83; return k > 0.62 ? -0.3 : k > 0.3 ? -0.14 : k < -0.5 ? 0.24 : 0; };
const swirl = (px: OfficePixels, cx: number, cy: number, a: string, b: string, big = 1): void => { for (let t = 0; t < 9.5; t += 0.08) { const q = (1.2 + t * 0.62) * big; fill(px, t < 5 ? a : b, Math.round(cx + Math.cos(t) * q), Math.round(cy + Math.sin(t) * q * 0.9), 1, 1); } };
const knot = (px: OfficePixels, hex: string, cx = 14, y = 27): void => { fill(px, shade(hex, -0.34), cx - 1, y, 3, 1); fill(px, shade(hex, -0.2), cx - 2, y + 1, 5, 1); fill(px, shade(hex, -0.34), cx - 1, y + 2, 3, 1); };
/** 안쪽인지 묻는 함수로 덩이를 칠한다. */
function blob(px: OfficePixels, hex: string, cx: number, cy: number, rx: number, ry: number, inside = (dx: number, dy: number) => dx * dx + dy * dy <= 1): void {
  for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) { const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry; if (inside(dx, dy)) { const k = lit(dx, dy); fill(px, k ? shade(hex, k) : hex, x, y, 1, 1); } }
}
const gleam = (px: OfficePixels, x: number, y: number): void => { fill(px, '#ffffff', x, y + 1, 4, 4); fill(px, '#ffffff', x + 1, y, 2, 6); };

const lazy = <T>(build: () => T): (() => T) => { let made: T | undefined; return () => (made ??= build()); };

const plainBall = lazy(() => bake(crazyBalloon('#ad98ff')));

const HEART_HEX = '#ff7cbd';
const heartBall = lazy(() => {
  const px = make(30, 33);
  blob(px, HEART_HEX, 15, 13.4, 11.6, 11.4, (dx, dy) => { const x = dx * 1.12, y = -dy * 1.1 + 0.16, v = x * x + y * y - 1; return v * v * v - x * x * y * y * y <= 0; });
  swirl(px, 15, 13, '#fff1f9', '#ffd0e8', 0.86); gleam(px, 7, 6);
  outline(px, INK);
  const bow = 'aa.......aa abba...abba abbbbcbbbba .abbacabba. ..aa.c.aa.. ....aca.... ...aa.aa...'.split(' ');
  bow.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.') fill(px, { a: '#5a3f86', b: '#b89bff', c: '#fff0b5' }[c]!, x + 10, y + 25, 1, 1); }));
  return bake(px);
});

/** 떨리는 러프 선 세 장. */
const roughBalls = lazy(() => [0, 1, 2].map((v) => {
  const g = sheet(32, 36), cx = 16, cy = 16;
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const dx = (x + 0.5 - cx) / 12.4, dy = (y + 0.5 - cy) / 13;
    if (dx * dx + dy * dy > 1) continue;
    const k = dx * 0.55 + dy * 0.83;
    put(g, k > 0.34 && (x + y * 2 + v) % 4 === 0 ? '#7ea2ee' : '#fbfaf4', x, y);
  }
  for (let x = 6; x <= 26; x++) if (x % 3) put(g, '#a9c4f8', x, cy - 1); for (let y = 5; y <= 27; y++) if (y % 3) put(g, '#a9c4f8', cx, y);
  for (const [off, seed, hex] of [[0, 1, '#2f63dc'], [0.9, 2, '#6f97ee']] as const) for (let a = 0; a < TAU + 0.5; a += 0.04) { const r = 1 + (Math.sin(a * 3 + v * 2.1 + seed * 4) * 0.045 + Math.sin(a * 5 - v * 1.3 + seed) * 0.03); put(g, hex, cx + Math.cos(a) * (12.4 * r + off), cy + Math.sin(a) * (13 * r + off)); }
  for (let t = 0.5; t < 9.3; t += 0.07) { const q = 1.2 + t * 0.66 + Math.sin(t * 2.2 + v * 2) * 0.5; put(g, '#e2474b', cx + Math.cos(t) * q, cy + 1 + Math.sin(t) * q * 0.9); }
  line(g, '#2f63dc', cx - 1, 29, cx - 3, 33); line(g, '#2f63dc', cx + 1, 29, cx + 4, 33); line(g, '#2f63dc', cx - 3, 33, cx + 4, 33);
  return g.canvas;
}));

const clockBody = lazy(() => {
  const px = make(30, 34), red = '#e5484d';
  for (const x of [8, 20]) { fill(px, '#5d6377', x, 28, 3, 4); fill(px, '#8d94aa', x, 28, 1, 4); }
  for (const x of [7.5, 22.5]) blob(px, '#ffcf4a', x, 7, 5, 4.6, (dx, dy) => dx * dx + dy * dy <= 1 && dy < 0.6);
  fill(px, '#8d94aa', 14, 3, 2, 6); fill(px, '#c9cfdd', 12, 2, 6, 3);
  blob(px, red, 15, 18.5, 11.6, 11.6);
  outline(px, INK);
  for (let y = 0; y < 34; y++) for (let x = 0; x < 30; x++) { const d = Math.hypot(x + 0.5 - 15, y + 0.5 - 18.5); if (d < 8.3) fill(px, d > 7.3 ? '#c9c2ae' : '#fffdf4', x, y, 1, 1); }
  for (const [x, y, w, h] of [[14, 12, 2, 2], [14, 23, 2, 2], [9, 18, 2, 1], [19, 18, 2, 1]]) fill(px, '#7d8296', x, y, w, h);
  return bake(px);
});
const clocks = lazy(() => Array.from({ length: 12 }, (_, i) => {
  const g = sheet(30, 34), a = (i / 12) * TAU - Math.PI / 2;
  g.drawImage(clockBody(), 0, 0);
  line(g, INK, 14.5, 18, 14.5 + Math.cos(a) * 5.4, 18 + Math.sin(a) * 5.4); line(g, INK, 14.5, 18, 14.5 + Math.cos(a / 12 - 1.4) * 3.2, 18 + Math.sin(a / 12 - 1.4) * 3.2, 2); put(g, '#e5484d', 14, 18, 2, 2);
  return g.canvas;
}));

const inkBall = lazy(() => {
  const px = make(30, 33);
  blob(px, '#2b2935', 15, 14.6, 12.2, 12.6);
  for (let a = 3.5; a < 5.2; a += 0.05) for (let r = 9; r < 11; r++) if (rnd(Math.floor(a * 9) + r) > 0.25) fill(px, '#7a7788', Math.round(15 + Math.cos(a) * r), Math.round(14.6 + Math.sin(a) * r), 1, 1);
  fill(px, '#f4f1ea', 8, 5, 3, 2); fill(px, '#f4f1ea', 7, 7, 2, 2);
  outline(px, '#0e0d13'); knot(px, '#4a4756', 15, 28);
  const g = sheet(30, 33); g.drawImage(bake(px), 0, 0); g.drawImage(SEAL, 7, 7);
  return g.canvas;
});

/** 갈라진 틈이 달아올랐다 식는 여덟 장. */
const lavaBalls = lazy(() => Array.from({ length: 8 }, (_, f) => {
  const px = make(30, 33), heat = 0.5 + 0.5 * Math.sin((f / 8) * TAU);
  for (let y = 0; y < 30; y++) for (let x = 0; x < 30; x++) {
    const dx = (x + 0.5 - 15) / 12.2, dy = (y + 0.5 - 14.8) / 12.7;
    if (dx * dx + dy * dy > 1) continue;
    const n = Math.abs(Math.sin(x * 0.42 + 1.6 * Math.sin(y * 0.33 + 0.7)) + 0.9 * Math.sin(y * 0.47 - x * 0.24 + 1.2)), hot = 0.2 + heat * 0.16;
    if (n < hot * 0.42) fill(px, '#fff0a0', x, y, 1, 1); else if (n < hot * 0.8) fill(px, '#ffae2e', x, y, 1, 1); else if (n < hot * 1.25) fill(px, '#e2502a', x, y, 1, 1); else { const k = lit(dx, dy); fill(px, k ? shade('#4a3436', k) : '#4a3436', x, y, 1, 1); }
  }
  outline(px, '#1c0f10'); knot(px, '#6b3b34', 15, 28);
  return bake(px);
}));

const angelBall = lazy(() => { const px = make(28, 32); blob(px, '#fff0c2', 14, 14, 11.6, 12.2); swirl(px, 14, 15, '#e8b13c', '#f5d27c'); gleam(px, 7, 5); knot(px, '#e8c46a'); outline(px, '#7d5c1f'); return bake(px); });
const WING = 'ww....... wwww..... wwwwww... wwwwwwww. gwwwwwwww .gwwwwwww ..ggwwww. ....ggw..';
const wings = lazy(() => { const up = art(WING, { w: '#ffffff', g: '#d9cfb0' }, '#8d8468'), flip = (pic: Pic, sx: number, sy: number) => { const g = sheet(pic.width, pic.height); g.scale(sx, sy); g.drawImage(pic, sx < 0 ? -pic.width : 0, sy < 0 ? -pic.height : 0); return g.canvas; }; return { left: [up, flip(up, 1, -1)], right: [flip(up, -1, 1), flip(up, -1, -1)] }; });
export const wingPair = (g: Pen, cx: number, cy: number, apart: number, now: number): void => { const { left, right } = wings(), f = Math.floor(now / 9) % 2; drawAt(g, left[f], cx - apart, cy + f * 2); drawAt(g, right[f], cx + apart, cy + f * 2); };
/** 등에 다는 큰 날개. 옆을 볼 때는 등 쪽 하나만 보인다. */
const BIG = lazy(() => { const pic = art('.......www.... ....wwwwwwww.. ..wwwwwwwwwww. .wwwwwwwwwwwww wwwwwwwwwwwwww wwwwwwwwwwwwww gwwwgwwwwwwwww .gwwwgwwwwwww. .ggwwwgwwwww.. ..ggwwwgwww... ....gwwwgw.... .....ggww..... .......g......', { w: '#ffffff', g: '#d9cfb0' }, '#8d8468'), g = sheet(pic.width, pic.height); g.scale(-1, 1); g.drawImage(pic, -pic.width, 0); return [pic, g.canvas]; });
export function bigWings(g: Pen, cx: number, cy: number, side: 'both' | 'left' | 'right', now: number): void {
  const [left, right] = BIG(), f = Math.sin(now * 0.12), h = Math.round(left.height * (0.86 + f * 0.14)), up = Math.round(-f * 2);
  if (side !== 'right') drawAt(g, left, cx - (side === 'both' ? 16 : 13), cy + up, left.width, h);
  if (side !== 'left') drawAt(g, right, cx + (side === 'both' ? 16 : 13), cy + up, right.width, h);
}
/** 납작한 금빛 고리. part 가 'back' 이면 뒤쪽 반, 'front' 면 앞쪽 반. */
export function halo(g: Pen, cx: number, cy: number, rx: number, part?: 'back' | 'front'): void {
  for (let a = 0; a < TAU; a += 0.05) { const back = Math.sin(a) < 0; if (part && back !== (part === 'back')) continue; const x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * rx * 0.36; put(g, '#b57a1c', x - 1, y + 1, 2, 1); put(g, back ? '#ffd76a' : '#fff3b8', x - 1, y - 1, 2, 2); }
}

const bagBall = lazy(() => {
  const px = make(32, 34), hex = '#3a4152';
  blob(px, hex, 16, 20, 13, 11.6, (dx, dy) => { const w = dy < -0.2 ? 0.62 + (dy + 1) * 0.47 : 1; return Math.abs(dy) <= 1 && Math.abs(dx) <= w * Math.sqrt(Math.max(0, 1 - Math.max(0, dy) ** 3 * 0.86)); });
  for (const [x, y] of [[9, 3], [10, 4], [11, 5], [12, 6], [13, 7], [22, 3], [21, 4], [20, 5], [19, 6], [18, 7]]) fill(px, '#525b70', x, y, 3, 2);
  fill(px, '#e5484d', 13, 8, 6, 2);
  for (const [x, y, h] of [[8, 14, 6], [9, 12, 3], [13, 12, 4], [12, 17, 7], [20, 13, 5], [22, 18, 5]]) fill(px, '#6b7690', x, y, 1, h);
  for (const [x, y, h] of [[15, 13, 6], [24, 15, 6], [18, 22, 5], [10, 24, 4]]) fill(px, '#262b38', x, y, 1, h);
  // 삐져나온 생선 뼈
  fill(px, '#f3efe2', 21, 1, 1, 9); for (const y of [2, 4, 6]) fill(px, '#f3efe2', 20, y, 3, 1); fill(px, '#f3efe2', 20, 0, 3, 1);
  outline(px, INK);
  return bake(px);
});

const errorBall = lazy(() => {
  const px = make(34, 28);
  fill(px, '#eef0f6', 1, 1, 32, 26); fill(px, '#1f6fe0', 1, 1, 32, 6); fill(px, '#5b9bf5', 1, 1, 32, 1);
  for (const [x, w] of [[3, 4], [8, 7], [16, 3]]) fill(px, '#ffffff', x, 3, w, 2);
  fill(px, '#e5484d', 26, 2, 6, 4); for (const [x, y] of [[28, 2], [30, 2], [29, 3], [29, 4], [28, 5], [30, 5]]) fill(px, '#ffffff', x, y, 1, 1);
  for (let y = 9; y < 19; y++) for (let x = 3; x < 13; x++) if (Math.hypot(x + 0.5 - 8, y + 0.5 - 14) < 4.9) fill(px, '#e5484d', x, y, 1, 1);
  for (let i = 0; i < 5; i++) { fill(px, '#ffffff', 5 + i, 11 + i, 2, 1); fill(px, '#ffffff', 9 - i, 11 + i, 2, 1); }
  for (const [x, y, w] of [[16, 10, 13], [16, 13, 10], [16, 16, 12]]) fill(px, '#7b8299', x, y, w, 1);
  fill(px, '#aeb6c8', 11, 20, 13, 6); fill(px, '#ffffff', 12, 21, 11, 4); fill(px, '#4b5268', 15, 22, 2, 2); fill(px, '#4b5268', 18, 22, 2, 2);
  outline(px, INK);
  return bake(px);
});

export const BALLS: Readonly<Record<string, Ball>> = {
  plain: (g, cx, foot, sw, sh) => stand(g, plainBall(), cx, foot, sw, sh),
  shalala: (g, cx, foot, sw, sh, now) => {
    stand(g, heartBall(), cx, foot, sw, sh);
    for (let i = 0; i < 3; i++) { const t = now / 26 + i / 3, n = Math.floor(t), u = t - n, a = rnd(n * 3 + i) * TAU; if (u < 0.75) drawAt(g, TWINKLES[(n + i) % 4][[3, 2, 1, 0, 1, 2, 3][Math.floor((u / 0.75) * 7)]], cx + Math.cos(a) * 15, foot - 20 + Math.sin(a) * 14); }
  },
  rough: (g, cx, foot, sw, sh, now) => stand(g, roughBalls()[Math.floor(now / 7) % 3], cx, foot, sw, sh),
  papers: (g, cx, foot, sw, sh, now, left) => {
    const ring = left < 48, x = cx + (ring ? Math.round(Math.sin(now * 1.6) * 1.4) : 0);
    stand(g, clocks()[Math.floor(now / (ring ? 1.5 : 6)) % 12], x, foot, sw, sh);
    if (ring && Math.floor(now / 4) % 2) for (const s of [-1, 1]) { line(g, '#ffffff', cx + s * 16, foot - 32, cx + s * 20, foot - 36); line(g, '#ffffff', cx + s * 18, foot - 27, cx + s * 23, foot - 28); }
  },
  ink: (g, cx, foot, sw, sh, now) => {
    stand(g, inkBall(), cx, foot, sw, sh);
    const u = (now / 46) % 1; if (u < 0.8) put(g, INK, cx - 1, foot - 5 + u * 4, 2, 2 + (u < 0.4 ? 1 : 0));
  },
  fire: (g, cx, foot, sw, sh, now) => { flame(g, cx, foot - 27 * sh, 19, 0.3, now); flame(g, cx - 7, foot - 25 * sh, 13, 0.7, now); flame(g, cx + 7, foot - 25 * sh, 14, 0.1, now); stand(g, lavaBalls()[Math.floor(now / 6) % 8], cx, foot, sw, sh); },
  holy: (g, cx, foot, sw, sh, now) => {
    const up = Math.round(Math.sin(now * 0.07) * 1.5);
    wingPair(g, cx, foot - 20 + up, 15, now); stand(g, angelBall(), cx, foot + up - 1, sw, sh); halo(g, cx, foot - 38 * sh + up, 8);
    const t = (now % 70) / 14; if (t < 3) drawAt(g, GOLD_TWINKLE[Math.floor(t)], cx + 9, foot - 27);
  },
  stink: (g, cx, foot, sw, sh, now) => { stand(g, bagBall(), cx, foot, sw, sh); for (let i = 0; i < 2; i++) fly(g, cx + Math.sin(now * 0.09 + i * 3) * 15, foot - 27 + Math.cos(now * 0.13 + i * 2) * 8, now + i * 5); },
  error: (g, cx, foot, sw, sh, now, left) => { if (left < 40) for (let i = 2; i > 0; i--) if (left < 40 - i * 9) stand(g, errorBall(), cx - i * 3, foot - i * 4, sw, sh); stand(g, errorBall(), cx, foot, sw, sh); },
};
export { CAN, FIRE, oval, rgb, stepped };
