// 치장 시안의 붓: 게임의 도트 그림판을 그대로 쓰고, 작은 그림 · 튀는 조각 · 사람 그림을 다루는 손만 더했다.
import { createOfficePixels, fillOfficeRect, officeHexToRgb, officeShade, outlineOfficePixels } from '@office/domain/officePixels.ts';
import type { OfficePixels } from '@office/domain/officePixels.ts';
import { OFFICE_DEFAULT_PALETTES, buildOfficeFrames, officeArtFromPalette } from '@office/domain/officeSprite.ts';
import { ghostKeeps } from '@office/crazy/render/crazyTrails.ts';

export type Pen = CanvasRenderingContext2D;
export type Pic = HTMLCanvasElement;
export type Rgb = readonly [number, number, number];
export type { OfficePixels };
export const TAU = Math.PI * 2, INK = '#1d1b26';
export const make = createOfficePixels, fill = fillOfficeRect, shade = officeShade, outline = outlineOfficePixels;
export const rgb = (hex: string): Rgb => officeHexToRgb(hex);
/** 번호마다 늘 같은 0~1. */
export const rnd = (n: number): number => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

export function sheet(w: number, h: number): Pen {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
  return g;
}
export function bake(px: OfficePixels): Pic {
  const g = sheet(px.w, px.h);
  g.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.w, px.h), 0, 0);
  return g.canvas;
}
/** 글자로 적은 작은 그림. line 을 주면 한 점 테두리를 두르고 사방으로 한 점 커진다. */
export function art(rows: string, pal: Record<string, string>, line?: string): Pic {
  const list = rows.trim().split(/\s+/), pad = line ? 1 : 0, px = make(list[0].length + pad * 2, list.length + pad * 2);
  list.forEach((row, y) => [...row].forEach((c, x) => { if (pal[c]) fill(px, pal[c], x + pad, y + pad, 1, 1); }));
  if (line) outline(px, line);
  return bake(px);
}
export const put = (g: Pen, hex: string, x: number, y: number, w = 1, h = 1): void => { g.fillStyle = hex; g.fillRect(Math.round(x), Math.round(y), w, h); };
export function oval(g: Pen, hex: string, cx: number, cy: number, rx: number, ry: number): void {
  g.fillStyle = hex;
  for (let y = -Math.floor(ry); y <= Math.floor(ry); y++) { const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / ((ry + 0.35) * (ry + 0.35))))); if (half > 0) g.fillRect(Math.round(cx) - half, Math.round(cy) + y, half * 2, 1); }
}
export function line(g: Pen, hex: string, x0: number, y0: number, x1: number, y1: number, size = 1): void {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  g.fillStyle = hex;
  for (let i = 0; i <= n; i++) g.fillRect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), size, size);
}
export const drawAt = (g: Pen, pic: Pic, x: number, y: number, w = pic.width, h = pic.height): void => { if (w >= 1 && h >= 1) g.drawImage(pic, Math.round(x - w / 2), Math.round(y - h / 2), Math.round(w), Math.round(h)); };
/** 네 단으로 끊은 옅기. */
export const stepped = (alpha: number): number => Math.max(0, Math.min(1, Math.ceil(alpha * 4) / 4));

// ── 사람 ──
export type Face = 'D' | 'U' | 'L' | 'R';
const FRAMES = OFFICE_DEFAULT_PALETTES.map((palette) => {
  const frames = buildOfficeFrames(officeArtFromPalette(palette));
  return Object.fromEntries(Object.entries(frames).map(([key, px]) => [key, bake(px)])) as Record<string, Pic>;
});
export const person = (face: Face, walked: number, moving: boolean, who = 0): Pic => FRAMES[who][face + (moving ? [1, 0, 2, 0][Math.floor(walked * 2.2) % 4] : 0)];

/** 사람 그림을 고쳐 만든 것은 한 번만 만든다. */
const kept = new WeakMap<Pic, Map<string, Pic>>();
function once(pic: Pic, key: string, build: () => Pic): Pic {
  let map = kept.get(pic); if (!map) kept.set(pic, map = new Map());
  let made = map.get(key); if (!made) map.set(key, made = build());
  return made;
}
/** 한 색으로 물들인 모습. mix 는 물드는 정도, step 은 도트가 성겨지는 단(0~3, 없으면 그대로). */
export const dyed = (pic: Pic, hex: string, mix = 1, step = -1): Pic => once(pic, `d${hex}${mix}${step}`, () => {
  const g = sheet(pic.width, pic.height);
  g.drawImage(pic, 0, 0);
  g.globalCompositeOperation = 'source-atop'; g.globalAlpha = mix; g.fillStyle = hex; g.fillRect(0, 0, pic.width, pic.height); g.globalAlpha = 1;
  if (step >= 0) for (let y = 0; y < pic.height; y++) for (let x = 0; x < pic.width; x++) if (!ghostKeeps(step, x, y)) g.clearRect(x, y, 1, 1);
  return g.canvas;
});
/** 러프 선으로만 그린 모습(사방으로 두 점 크다). v 는 떨리는 세 장 가운데 하나, paper 는 속에 깔 종이색의 옅기. */
export const sketch = (pic: Pic, hex: string, v: number, paper = 0): Pic => once(pic, `s${hex}${v}${paper}`, () => {
  const { width: w, height: h } = pic, src = pic.getContext('2d')!.getImageData(0, 0, w, h).data, g = sheet(w + 4, h + 4);
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && src[(y * w + x) * 4 + 3] > 0;
  const apart = (x: number, y: number, a: number, b: number) => { const i = (y * w + x) * 4, j = (b * w + a) * 4; return Math.abs(src[i] - src[j]) + Math.abs(src[i + 1] - src[j + 1]) + Math.abs(src[i + 2] - src[j + 2]) > 150; };
  if (paper) { g.globalAlpha = paper; g.fillStyle = '#fbfaf4'; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (solid(x, y)) g.fillRect(x + 2, y + 2, 1, 1); g.globalAlpha = 1; }
  g.fillStyle = hex;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!solid(x, y)) continue;
    const edge = !solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1) || !solid(x, y + 1), inner = !edge && ((solid(x + 1, y) && apart(x, y, x + 1, y)) || (solid(x, y + 1) && apart(x, y, x, y + 1)));
    if (!edge && !inner) continue;
    const bx = x >> 3, by = y >> 3, ox = Math.round((rnd(bx * 3 + by * 17 + v * 91) - 0.5) * 2.4), oy = Math.round((rnd(bx * 7 + by * 5 + v * 53 + 9) - 0.5) * 2.4);
    if (inner && rnd(x * 5 + y * 3 + v) < 0.3) continue;
    g.fillRect(x + 2 + ox, y + 2 + oy, 1, 1);
  }
  return g.canvas;
});

// ── 튀는 조각 ──
export interface Bit {
  pic?: readonly Pic[]; draw?: (g: Pen, bit: Bit, left: number) => void;
  x: number; y: number; vx: number; vy: number; /** 떨어지는 세기 */ fall: number; /** 1 이면 안 느려진다 */ drag: number; /** 여기까지만 떨어진다 */ floor?: number;
  /** 좌우로 흔들리는 폭 */ sway: number; /** 뒤집히는 빠르기 */ flutter: number; life: number; age: number; /** 그림이 바뀌는 틱 */ rate: number; seed: number; hex: string; size: number; /** 사라지는 동안의 몫 */ fade: number; /** 이만큼 뒤에 나온다 */ wait: number;
}
export class Bits {
  list: Bit[] = [];
  add(bit: Partial<Bit> & { x: number; y: number }): void { this.list.push({ vx: 0, vy: 0, fall: 0, drag: 1, sway: 0, flutter: 0, life: 40, age: 0, rate: 5, seed: Math.random(), hex: '#ffffff', size: 1, fade: 0.3, wait: 0, ...bit }); }
  step(): void {
    for (const b of this.list) {
      if (b.wait > 0) { b.wait--; continue; }
      b.age++; b.vx *= b.drag; b.vy = b.vy * b.drag + b.fall; b.x += b.vx; b.y += b.vy;
      if (b.floor !== undefined && b.y >= b.floor) { b.y = b.floor; b.vx = b.vy = b.fall = b.sway = b.flutter = 0; }
    }
    this.list = this.list.filter((b) => b.age < b.life);
  }
  draw(g: Pen): void {
    const base = g.globalAlpha;
    for (const b of this.list) {
      if (b.wait > 0) continue;
      const left = 1 - b.age / b.life, x = b.x + (b.sway ? Math.sin(b.age * 0.1 + b.seed * TAU) * b.sway : 0);
      g.globalAlpha = base * (left < b.fade ? stepped(left / b.fade) : 1);
      if (b.draw) { b.draw(g, { ...b, x }, left); continue; }
      if (!b.pic) { put(g, b.hex, x - b.size / 2, b.y - b.size / 2, b.size, b.size); continue; }
      const pic = b.pic[Math.floor(b.age / b.rate + b.seed * b.pic.length) % b.pic.length];
      drawAt(g, pic, x, b.y, b.flutter ? Math.max(1, pic.width * Math.abs(Math.cos(b.age * b.flutter + b.seed * TAU))) : pic.width);
    }
    g.globalAlpha = base;
  }
}

// ── 작은 그림 ──
const twinkle = (a: string, b = '#ffffff') => [
  art('...a... ...a... ...b... aabbbaa ...b... ...a... ...a...', { a, b }), art('....... ...a... ...a... .aabaa. ...a... ...a... .......', { a, b }),
  art('....... ....... ...a... ..aba.. ...a... ....... .......', { a, b }), art('....... ....... ....... ...b... ....... ....... .......', { a, b }),
];
const star = (a: string, l?: string) => art('...a... ...a... aaaaaaa .aaaaa. ..aaa.. .aa.aa. .a...a.', { a }, l);
export const TWINKLES = ['#ffd6ef', '#fff0b5', '#c9d8ff', '#e4c8ff'].map((hex) => twinkle(hex));
export const GOLD_TWINKLE = twinkle('#ffd76a');
export const STARS = [star('#ffe27a', '#a86a1f'), star('#ff9ed2', '#9c3f74'), star('#a8d4ff', '#3d6aa3')];
export const HEART = art('.aa.aa. abaaaaa aaaaaaa .aaaaa. ..aaa.. ...a...', { a: '#ff6fae', b: '#ffd7ea' }, '#8f2f61');
export const SHEET = art('wwwwwwww. wwwwwwwgw wlllllwww wwwwwwwww wllllllww wwwwwwwww wllllwwww wwwwwwrrw wlllwwrrw wwwwwwwww', { w: '#fdfcf6', l: '#a9aebd', g: '#d5d8e2', r: '#e5484d' }, '#565a6c');
export const NOTES = [['#ffe26b', '#d9b22c'], ['#ff9fb8', '#d46a86'], ['#9be0c0', '#5cae88']].map(([a, d]) => art('aaaaaa aaaaaa alllaa aaaaaa allaaa dddddd', { a, d, l: shade(d, -0.35) }, '#4b4a55'));
export const FEATHER = art('.........w ......wwww ...wwwwwwg .wwwwwggg. wwgggg.... g.........', { w: '#ffffff', g: '#d8d3c2' }, '#8d8468');
export const FEATHER_R = (() => { const g = sheet(FEATHER.width, FEATHER.height); g.scale(-1, 1); g.drawImage(FEATHER, -FEATHER.width, 0); return g.canvas; })();
export const SKULL = art('..wwwwwww.. .wwwwwwwww. wwwwwwwwwww wwkkwwwkkww wwkkwwwkkww wwwwwkwwwww .wwwwwwwww. ..wkwkwkw.. ..wwwwwww..', { w: '#f1ffd0', k: '#33421a' }, '#33421a');
export const CUP = art('..wwwww.. .wwwwwww. wwwwwwwww .fffffff. .bbbbbbb. .bbwwwbb. .bbbbbbb. ..fffff.. ..fffff..', { w: '#ffffff', f: '#efe6d6', b: '#9a5b34' }, INK);
export const CAN = art('.ssss. sggggs bbbbbb bbyybb byybbb bbyybb bbbbbb bbbbbb sggggs .ssss.', { s: '#e7ebf2', g: '#aab2c2', b: '#2f6fd0', y: '#ffd84a' }, INK);
export const GLASS = art('fffffffff .gyyyyyg. .gyyyyyg. ..gyyyg.. ...gyg... ....y.... ...g.g... ..g.y.g.. .g.yyy.g. .gyyyyyg. fffffffff', { f: '#7a5b34', g: '#cfe6f5', y: '#f3c05a' }, INK);
const BBUNG = '#..#.#..# #..#.#..# ####.#### #..#.#..# ####.#### ......... ######### ....#.... ...###... ..#...#.. ...###...'.split(' ');
/** 빨간 낙관. 안에 '뿡'이 새겨져 있다. */
export const SEAL = (() => {
  const px = make(17, 17); fill(px, '#cf2f28', 1, 0, 15, 17); fill(px, '#cf2f28', 0, 1, 17, 15);
  BBUNG.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') fill(px, '#fff3e4', x + 4, y + 3, 1, 1); }));
  for (const [x, y] of [[0, 5], [16, 9], [3, 0], [11, 16], [16, 3], [6, 16]]) fill(px, '#e8574f', x, y, 1, 1);
  return bake(px);
})();
const DIGITS = ['010110010010111', '110001010100111', '110001010001110', '101101111001001', '111100110001110', '011100110101010', '111001010010010', '010101010101010', '010101011001110'];
/** 동그라미 안의 원화 번호(1~9). */
export const numberTag = (hex: string): Pic[] => DIGITS.map((bits) => {
  const px = make(9, 9); fill(px, '#fbfaf4', 2, 0, 5, 9); fill(px, '#fbfaf4', 0, 2, 9, 5); fill(px, '#fbfaf4', 1, 1, 7, 7);
  for (const [x, y] of [[2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [1, 1], [7, 1], [0, 2], [8, 2], [0, 3], [8, 3], [0, 4], [8, 4], [0, 5], [8, 5], [0, 6], [8, 6], [1, 7], [7, 7], [2, 8], [3, 8], [4, 8], [5, 8], [6, 8]]) fill(px, hex, x, y, 1, 1);
  [...bits].forEach((b, i) => { if (b === '1') fill(px, hex, 3 + (i % 3), 2 + Math.floor(i / 3), 1, 1); });
  return bake(px);
});

export const FIRE = ['#b3261a', '#f0602a', '#ffae2e', '#fff0a0'] as const;
/** 불꽃 하나: 네 겹이고 위로 갈수록 가늘어지며 끝이 흔들린다. (x, y)는 밑동의 가운데다. */
export function flame(g: Pen, x: number, y: number, tall: number, seed: number, now: number): void {
  FIRE.forEach((hex, i) => {
    const high = tall * (1 - i * 0.23) * (0.88 + 0.12 * Math.sin(now * 0.31 + seed * 9)), wide = tall * 0.3 * (1 - i * 0.22);
    for (let r = 0; r < high; r++) {
      const u = r / high, half = wide * Math.sin(Math.min(1, u * 1.5 + 0.42) * Math.PI * 0.5) * Math.sqrt(1 - u) * (u < 0.14 ? Math.sqrt(1 - ((0.14 - u) / 0.14) ** 2 * 0.8) : 1), bend = Math.sin(now * 0.23 + seed * 6.3 + u * 3.4) * u * tall * 0.13;
      const a = Math.round(x + bend - half), b = Math.round(x + bend + half);
      if (b > a) put(g, hex, a, y - r - i, b - a, 1);
    }
  });
}
/** 파리 한 마리. 날개는 번갈아 보인다. */
export function fly(g: Pen, x: number, y: number, now: number): void {
  const X = Math.round(x), Y = Math.round(y), up = Math.floor(now / 2) % 2;
  g.fillStyle = 'rgba(226,236,244,.92)'; g.fillRect(X - 3, Y - 1 - up, 2, 1 + up); g.fillRect(X + 2, Y - 1 - up, 2, 1 + up);
  g.fillStyle = '#17181f'; g.fillRect(X - 1, Y - 1, 3, 3); g.fillStyle = '#c8452e'; g.fillRect(X - 1, Y - 1, 1, 1); g.fillRect(X + 1, Y - 1, 1, 1);
}
/** 구린내 한 줄기: 물결치며 오른다. */
export function reek(g: Pen, x: number, y: number, long: number, now: number, seed: number, hex = '#c4ea45'): void {
  for (let s = 0; s < long; s++) {
    const u = s / long, X = Math.round(x + Math.sin(s * 0.62 - now * 0.14 + seed) * 2.7), Y = Math.round(y - s);
    if ((u > 0.7 || u < 0.14) && (s + X) % 2) continue;
    put(g, '#6f8f1c', X + 2, Y, 1, 1); put(g, hex, X, Y, 2, 1);
  }
}
