/**
 * 방귀 줄기 위에 얹는 것: 터진 자리에서 튀는 조각과 무늬. 방귀의 색과 겉모습은 gasHues.ts 의 색표에 있고, 흐름과 위험한 칸은 어느 것이든 똑같다 — 여기서는
 * 위험한 칸을 덮어 가리거나 비워 보이게 하지 않는다.
 */
import { INK } from '../crazyBrush.ts';
import { halo } from './balls.ts';
import { FEATHER, FEATHER_R, GOLD_TWINKLE, HEART, NOTES, SEAL, SHEET, SKULL, STARS, TAU, TWINKLES, art, drawAt, lazy, line, oval, put, rnd, stepped } from './kit.ts';
import type { Bits, Pen } from './kit.ts';
import type { CrazySetId } from '../../crazyWear.ts';

/** 터진 자리: 가운데(도트), 칸의 높이, 네 팔의 칸 수(위 · 아래 · 왼쪽 · 오른쪽). */
export interface Burst { cx: number; cy: number; ch: number; arms: readonly number[]; born: number }
export interface JetSkin {
  /** 터질 때 한 번 · 그 뒤 틱마다. age 는 터진 뒤의 틱. */
  start?(bits: Bits, b: Burst): void;
  step?(bits: Bits, b: Burst, age: number): void;
  /** 바닥에 · 맨 위에. reduce 면 번쩍이는 것을 뺀다. */
  under?(g: Pen, b: Burst, age: number): void;
  over?(g: Pen, b: Burst, age: number, now: number, reduce: boolean): void;
}
/** 이만큼(틱)이면 조각까지 모두 사라진다. */
export const JET_LIFE = 100;
const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]] as const, LAST = 30;
/** 칸의 세로가 가로에 대해 얼마나 눌려 있는지(각도 b 에서는 낮다). */
const flat = (b: Burst): number => b.ch / 32;
/** 줄기가 덮은 자리 아무 데나. */
function within(b: Burst): { x: number; y: number; dx: number; dy: number } {
  const all = b.arms.reduce((sum, n) => sum + n, 1), n = Math.random() * all;
  let left = n - 1; if (left < 0) return { x: b.cx + (Math.random() - 0.5) * 28, y: b.cy + (Math.random() - 0.5) * 28 * flat(b), dx: 0, dy: 0 };
  for (let d = 0; d < 4; d++) { if (left < b.arms[d]) { const [dx, dy] = DIRS[d], far = 16 + left * 32, side = (Math.random() - 0.5) * 24; return { x: b.cx + dx * far + dy * side, y: b.cy + (dy * far + dx * side) * flat(b), dx, dy }; } left -= b.arms[d]; }
  return { x: b.cx, y: b.cy, dx: 0, dy: 0 };
}
/** 팔을 따라 밖으로 가며 부른다. far 는 가운데에서의 도트. */
const along = (b: Burst, gap: number, fn: (x: number, y: number, dx: number, dy: number, far: number, end: number) => void): void => DIRS.forEach(([dx, dy], d) => { const end = b.arms[d] * 32 + 16; for (let far = 10; far < end; far += gap) fn(b.cx + dx * far, b.cy + dy * far * flat(b), dx, dy, far, end); });
const cells = (b: Burst, fn: (x: number, y: number, i: number) => void): void => { let i = 0; fn(b.cx, b.cy, i++); DIRS.forEach(([dx, dy], d) => { for (let n = 1; n <= b.arms[d]; n++) fn(b.cx + dx * n * 32, b.cy + dy * n * b.ch, i++); }); };
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/** 빛기둥의 폭 · 색 · 진하기, 그리고 위로 갈수록 옅어지는 세 토막. */
const BEAMS = [[22, '#fff3c0', 0.26], [12, '#fffbe6', 0.36], [4, '#ffffff', 0.55]] as const, RISES = [[0, 0.55, 1], [0.55, 0.78, 0.55], [0.78, 1, 0.22]] as const;
/** 칸마다 솟는 빛. 위험한 칸을 넘어 솟는 데(above)는 바닥에 그린다 — 바로 위 칸에 있는 풍선과 사람을 가리지 않게. */
function pillars(g: Pen, b: Burst, age: number, above: boolean): void {
  if (age > LAST + 14) return;
  const on = age < 5 ? Math.max(0, age) / 5 : age > LAST ? 1 - (age - LAST) / 14 : 1, base = g.globalAlpha;
  cells(b, (x, y, i) => {
    const tall = 44 + rnd(i) * 12, foot = Math.round(y + 12), cut = Math.round(y - b.ch / 2);
    for (const [w, hex, a] of BEAMS) for (const [from, to, fade] of RISES) {
      const high = foot - Math.round(tall * to), low = foot - Math.round(tall * from), top = above ? high : Math.max(high, cut), bottom = above ? Math.min(low, cut) : low;
      if (bottom <= top) continue;
      g.globalAlpha = base * a * on * fade; put(g, hex, x - w / 2, top, w, bottom - top);
    }
  });
  g.globalAlpha = base;
}

const SHOCK = '#e2474b';
const GLYPH = ['#ff3fa4', '#22d3ee', '#ffffff', '#ffe14a'];
const FACE = lazy(() => art('.ww......www .ww.....ww.. .......ww... .......ww... .......ww... .ww....ww... .ww.....ww.. .........www', { w: '#ffffff' }));

export const JETS: Readonly<Record<CrazySetId, JetSkin>> = {
  shalala: {
    start(bits, b) {
      for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU, v = 2 + (i % 3) * 0.7; bits.add({ pic: i % 3 ? pick(TWINKLES()) : [pick(STARS())], x: b.cx, y: b.cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8, drag: 0.92, life: 44 + (i % 4) * 5, rate: 5 }); }
    },
    step(bits, b, age) {
      if (age < 58 && age % 2 === 0) { const p = within(b); bits.add({ pic: pick(TWINKLES()), x: p.x, y: p.y, vy: -0.25, life: 28, rate: 4, seed: 0.75 }); }
      if (age < 30 && age % 6 === 0) { const p = within(b); bits.add({ pic: [HEART()], x: p.x, y: p.y, vy: -0.55, sway: 2, life: 52 }); }
    },
    over(g, b, age, now) {
      if (age > LAST) return;
      // 두 가닥 리본이 꼬이며 뻗는다
      along(b, 2, (x, y, dx, dy, far, end) => { if (far > age * 14) return; const wide = 8 * Math.min(1, (end - far) / 14); for (const [phase, hex] of [[0, '#ffffff'], [Math.PI, '#ff8fc8']] as const) { const o = Math.sin(far * 0.17 - now * 0.42 + phase) * wide; put(g, hex, x + dy * o - 1, y + dx * o - 1, 2, 2); } });
    },
  },
  rough: {
    over(g, b, age, now, reduce) {
      // 임팩트 컷: 두 장은 흑백이 뒤집힌다
      if (age < 6) { if (reduce) return; oval(g, age < 3 ? INK : '#ffffff', b.cx, b.cy, 25, 22); for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU + rnd(i + age) * 0.2, r = 24 + rnd(i * 3 + age) * 22; line(g, age < 3 ? '#ffffff' : INK, b.cx + Math.cos(a) * 9, b.cy + Math.sin(a) * 8, b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r * 0.85, i % 3 ? 1 : 2); } return; }
      if (age > LAST + 6) return;
      const v = Math.floor(now / 7);
      along(b, 46, (x, y, dx, dy, far) => { if (far > age * 12) return; for (const s of [-1, 1]) { const o = s * (5 + rnd(far + s + v) * 6), long = 12 + rnd(far * 2 + s + v) * 12; line(g, SHOCK, x + dy * o, y + dx * o, x + dy * o + dx * long, y + dx * o + dy * long); } });
    },
  },
  papers: {
    start(bits, b) {
      DIRS.forEach(([dx, dy], d) => { const reach = b.arms[d] * 32; for (let i = 0; i < b.arms[d] * 3 + 1; i++) {
        const far = ((i + 0.6) / (b.arms[d] * 3 + 1)) * reach + 6, side = (Math.random() - 0.5) * 22;
        bits.add({ pic: Math.random() < 0.28 ? [pick(NOTES())] : [SHEET()], x: b.cx, y: b.cy, vx: (dx * far + dy * side) * 0.098 + (Math.random() - 0.5) * 0.2, vy: (dy * far + dx * side) * flat(b) * 0.098 - 0.9, fall: 0.07, drag: 0.912, floor: b.cy + (dy * far + dx * side) * flat(b) + 9, flutter: 0.12 + Math.random() * 0.1, sway: 1.5, life: 82 + Math.random() * 16, fade: 0.2, wait: Math.floor(i / 4) });
      } });
    },
  },
  ink: {
    start(bits, b) { for (let i = 0; i < 34; i++) { const a = Math.random() * TAU, v = 1.4 + Math.random() * 3, p = within(b); bits.add({ draw: (g, bit) => { if (bit.size < 3) put(g, INK, bit.x, bit.y, bit.size, bit.size); else oval(g, INK, bit.x, bit.y, bit.size - 1.4, bit.size - 1.8); }, size: 1 + Math.floor(Math.random() * 4), x: b.cx + (p.x - b.cx) * 0.6, y: b.cy + (p.y - b.cy) * 0.6, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - 1, fall: 0.14, drag: 0.94, floor: p.y + (Math.random() - 0.5) * 34 * flat(b) + 8, life: 70 + Math.random() * 26 }); } },
    under(g, b, age) {
      if (age < 24 || age > 96) return;
      const base = g.globalAlpha;
      g.globalAlpha = base * stepped(1 - (age - 24) / 72) * 0.5; // 마르는 먹 자국
      cells(b, (x, y, i) => { for (let n = 0; n < 9; n++) { const w = 4 + rnd(i * 9 + n) * 10; put(g, INK, x - 14 + rnd(i * 5 + n * 3) * 20, y + (n * 2.8 - 12) * flat(b), w, 1); } });
      g.globalAlpha = base;
    },
    over(g, b, age) { if (age > 76) return; const big = age < 4 ? 2.6 - age * 0.35 : age < 7 ? 1.1 : 1.3, base = g.globalAlpha; if (age > 60) g.globalAlpha = base * stepped(1 - (age - 60) / 16); drawAt(g, SEAL(), b.cx, b.cy, 17 * big, 17 * big); g.globalAlpha = base; },
  },
  holy: {
    step(bits, b, age) {
      if (age < 40 && age % 4 === 0) { const p = within(b); bits.add({ pic: [pick([FEATHER(), FEATHER_R()])], x: p.x, y: p.y - 34, vy: 0.3, fall: 0.008, sway: 5, floor: p.y + 8, life: 84 }); }
      if (age < 46 && age % 3 === 0) { const p = within(b); bits.add({ pic: GOLD_TWINKLE(), x: p.x, y: p.y - 8, vy: -0.5, life: 26, rate: 4, seed: 0.75 }); }
    },
    under(g, b, age) { pillars(g, b, age, true); },
    over(g, b, age) { pillars(g, b, age, false); if (age < 26) halo(g, b.cx, b.cy, 6 + Math.floor(age) * 2); },
  },
  stink: {
    start(bits, b) { for (let i = 0; i < 5; i++) { const p = i ? within(b) : { x: b.cx, y: b.cy }; bits.add({ pic: [SKULL()], x: p.x, y: p.y, vy: -0.42, sway: 2.5, life: 74, fade: 0.45, wait: i * 5 }); } },
    step(bits, b, age) { if (age < 54 && age % 3 === 0) { const p = within(b), r = 2 + Math.random() * 2.4; bits.add({ draw: (g, bit) => { oval(g, '#4c5f16', bit.x, bit.y, r + 1, r + 1); oval(g, '#c9ee4a', bit.x, bit.y, r, r); put(g, '#f7ffd8', bit.x - r / 2, bit.y - r / 2); }, x: p.x, y: p.y, vy: -0.4 - Math.random() * 0.3, sway: 1.5, life: 26 + Math.random() * 12, fade: 0.1 }); } },
  },
  error: {
    step(bits, b, age) { if (age < 40 && age % 2 === 0) { const p = within(b); bits.add({ hex: pick(GLYPH), size: pick([3, 4, 6]), x: Math.round(p.x / 4) * 4, y: Math.round(p.y / 4) * 4, vx: p.dx * 1.2, vy: p.dy * 1.2, life: 10 + Math.random() * 22, fade: 0 }); } },
    over(g, b, age, now, reduce) {
      if (age > LAST + 4) return;
      const v = Math.floor(now / 4);
      if (!reduce) cells(b, (x, y, i) => { if (rnd(i * 3 + v) < 0.5) { const w = 12 + rnd(i + v) * 20, h = 2 + Math.floor(rnd(i * 7 + v) * 3); put(g, pick(GLYPH.slice(0, 2)), x - w / 2 + (rnd(i + v * 3) - 0.5) * 14, y + (rnd(i * 5 + v) * 22 - 12) * flat(b), w, h); } });
      put(g, '#1f6fe0', b.cx - 11, b.cy - 8, 22, 16); drawAt(g, FACE(), b.cx, b.cy);
    },
  },
};
