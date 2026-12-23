// 방귀 줄기: 흐르는 셈은 게임의 것(CpuGas)을 그대로 쓰고, 색 · 겉모습과 그 위에 얹는 것만 다르다. 위험한 칸은 어느 것이든 똑같이 꽉 찬다.
import { Bits, FEATHER, FEATHER_R, GOLD_TWINKLE, HEART, INK, NOTES, SEAL, SHEET, SKULL, STARS, TAU, TWINKLES, art, drawAt, flame, line, oval, put, rgb, rnd, sheet, stepped } from './kit.ts';
import type { Pen, Pic, Rgb } from './kit.ts';
import { halo } from './balls.ts';
import { CpuGas } from '@office/crazy/render/gasCpu.ts';
import { CRAZY_CELLS, CRAZY_W, GAS } from '@office/crazy/rules/types.ts';
import type { CrazyMatch } from '@office/crazy/rules/types.ts';

/** 터진 자리: 가운데(도트)와 네 팔의 칸 수(위 · 아래 · 왼쪽 · 오른쪽). */
export interface Burst { cx: number; cy: number; arms: readonly number[]; born: number; id: number }
export interface JetSkin {
  /** 밝은 것부터 네 단. */ tones: readonly [Rgb, Rgb, Rgb, Rgb];
  alpha?: number; style?: 'cel' | 'block';
  /** 터질 때 한 번 · 그 뒤 틱마다. age 는 터진 뒤의 틱. */ start?(bits: Bits, b: Burst): void; step?(bits: Bits, b: Burst, age: number): void;
  under?(g: Pen, b: Burst, age: number, now: number): void; over?(g: Pen, b: Burst, age: number, now: number): void;
}
const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]] as const, LAST = 30;
const four = (text: string): JetSkin['tones'] => text.split(' ').map((hex) => rgb(`#${hex}`)) as unknown as JetSkin['tones'];
/** 줄기가 덮은 자리 아무 데나. */
function within(b: Burst): { x: number; y: number; dx: number; dy: number } {
  const all = b.arms.reduce((sum, n) => sum + n, 1), n = Math.random() * all;
  let left = n - 1; if (left < 0) return { x: b.cx + (Math.random() - 0.5) * 28, y: b.cy + (Math.random() - 0.5) * 28, dx: 0, dy: 0 };
  for (let d = 0; d < 4; d++) { if (left < b.arms[d]) { const [dx, dy] = DIRS[d], far = 16 + left * 32, side = (Math.random() - 0.5) * 24; return { x: b.cx + dx * far + dy * side, y: b.cy + dy * far + dx * side, dx, dy }; } left -= b.arms[d]; }
  return { x: b.cx, y: b.cy, dx: 0, dy: 0 };
}
/** 팔을 따라 밖으로 가며 부른다. far 는 가운데에서의 도트. */
const along = (b: Burst, gap: number, fn: (x: number, y: number, dx: number, dy: number, far: number, end: number) => void): void => DIRS.forEach(([dx, dy], d) => { const end = b.arms[d] * 32 + 16; for (let far = 10; far < end; far += gap) fn(b.cx + dx * far, b.cy + dy * far, dx, dy, far, end); });
const cells = (b: Burst, fn: (x: number, y: number, i: number) => void): void => { let i = 0; fn(b.cx, b.cy, i++); DIRS.forEach(([dx, dy], d) => { for (let n = 1; n <= b.arms[d]; n++) fn(b.cx + dx * n * 32, b.cy + dy * n * 32, i++); }); };
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

const SHOCK = '#e2474b';
const GLYPH = ['#ff3fa4', '#22d3ee', '#ffffff', '#ffe14a'];
const FACE = art('.ww......www .ww.....ww.. .......ww... .......ww... .......ww... .ww....ww... .ww.....ww.. .........www', { w: '#ffffff' });

export const JETS: Readonly<Record<string, JetSkin>> = {
  plain: { tones: four('ecf7ac c5e26e 96bd46 6a8f2e') },
  shalala: {
    tones: four('fff7fd ffc9e8 d9aef8 9fa2f2'),
    start(bits, b) {
      for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU, v = 2 + (i % 3) * 0.7; bits.add({ pic: i % 3 ? pick(TWINKLES) : [pick(STARS)], x: b.cx, y: b.cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8, drag: 0.92, life: 44 + (i % 4) * 5, rate: 5 }); }
    },
    step(bits, b, age) {
      if (age < 58 && age % 2 === 0) { const p = within(b); bits.add({ pic: pick(TWINKLES), x: p.x, y: p.y, vy: -0.25, life: 28, rate: 4, seed: 0.75 }); }
      if (age < 30 && age % 6 === 0) { const p = within(b); bits.add({ pic: [HEART], x: p.x, y: p.y, vy: -0.55, sway: 2, life: 52 }); }
    },
    over(g, b, age, now) {
      if (age > LAST) return;
      // 두 가닥 리본이 꼬이며 뻗는다
      along(b, 2, (x, y, dx, dy, far, end) => { if (far > age * 14) return; const wide = 8 * Math.min(1, (end - far) / 14); for (const [phase, hex] of [[0, '#ffffff'], [Math.PI, '#ff8fc8']] as const) { const o = Math.sin(far * 0.17 - now * 0.42 + phase) * wide; put(g, hex, x + dy * o - 1, y + dx * o - 1, 2, 2); } });
    },
  },
  rough: {
    tones: four('fbfaf4 fbfaf4 c3d4f7 c3d4f7'), style: 'cel',
    over(g, b, age, now) {
      // 임팩트 컷: 두 장은 흑백이 뒤집힌다
      if (age < 6) { oval(g, age < 3 ? INK : '#ffffff', b.cx, b.cy, 25, 22); for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU + rnd(i + age) * 0.2, r = 24 + rnd(i * 3 + age) * 22; line(g, age < 3 ? '#ffffff' : INK, b.cx + Math.cos(a) * 9, b.cy + Math.sin(a) * 8, b.cx + Math.cos(a) * r, b.cy + Math.sin(a) * r * 0.85, i % 3 ? 1 : 2); } return; }
      if (age > LAST + 6) return;
      const v = Math.floor(now / 7);
      along(b, 46, (x, y, dx, dy, far) => { if (far > age * 12) return; for (const s of [-1, 1]) { const o = s * (5 + rnd(far + s + v) * 6), long = 12 + rnd(far * 2 + s + v) * 12; line(g, SHOCK, x + dy * o, y + dx * o, x + dy * o + dx * long, y + dx * o + dy * long); } });
    },
  },
  papers: {
    tones: four('fffdf4 f0e4c8 cdb98f 8f7d5e'), alpha: 232,
    start(bits, b) {
      DIRS.forEach(([dx, dy], d) => { const reach = b.arms[d] * 32; for (let i = 0; i < b.arms[d] * 3 + 1; i++) {
        const far = ((i + 0.6) / (b.arms[d] * 3 + 1)) * reach + 6, side = (Math.random() - 0.5) * 22;
        bits.add({ pic: Math.random() < 0.28 ? [pick(NOTES)] : [SHEET], x: b.cx, y: b.cy, vx: (dx * far + dy * side) * 0.098 + (Math.random() - 0.5) * 0.2, vy: (dy * far + dx * side) * 0.098 - 0.9, fall: 0.07, drag: 0.912, floor: b.cy + dy * far + dx * side + 9, flutter: 0.12 + Math.random() * 0.1, sway: 1.5, life: 82 + Math.random() * 16, fade: 0.2, wait: Math.floor(i / 4) });
      } });
    },
  },
  ink: {
    tones: four('cfcac0 716d7b 37343f 1d1b26'), alpha: 236,
    start(bits, b) { for (let i = 0; i < 34; i++) { const a = Math.random() * TAU, v = 1.4 + Math.random() * 3, p = within(b); bits.add({ draw: (g, bit) => { if (bit.size < 3) put(g, INK, bit.x, bit.y, bit.size, bit.size); else oval(g, INK, bit.x, bit.y, bit.size - 1.4, bit.size - 1.8); }, size: 1 + Math.floor(Math.random() * 4), x: b.cx + (p.x - b.cx) * 0.6, y: b.cy + (p.y - b.cy) * 0.6, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - 1, fall: 0.14, drag: 0.94, floor: p.y + (Math.random() - 0.5) * 34 + 8, life: 70 + Math.random() * 26 }); } },
    under(g, b, age) {
      if (age < 24 || age > 96) return;
      g.globalAlpha = stepped(1 - (age - 24) / 72) * 0.5; // 마르는 먹 자국
      cells(b, (x, y, i) => { for (let n = 0; n < 9; n++) { const w = 4 + rnd(i * 9 + n) * 10; put(g, INK, x - 14 + rnd(i * 5 + n * 3) * 20, y - 12 + n * 2.8, w, 1); } });
      g.globalAlpha = 1;
    },
    over(g, b, age) { if (age > 76) return; const big = age < 4 ? 2.6 - age * 0.35 : age < 7 ? 1.1 : 1.3; g.globalAlpha = age > 60 ? stepped(1 - (age - 60) / 16) : 1; drawAt(g, SEAL, b.cx, b.cy, 17 * big, 17 * big); g.globalAlpha = 1; },
  },
  fire: {
    tones: four('fff4b8 ffc43a fb7a26 c23a1c'), alpha: 226,
    step(bits, b, age) {
      if (age < 34) for (let i = 0; i < 2; i++) { const p = within(b); bits.add({ hex: pick(['#ffe27a', '#ffae2e', '#ff6a2a']), size: 1 + Math.floor(Math.random() * 2), x: p.x, y: p.y, vx: p.dx * 0.6, vy: -1 - Math.random(), sway: 2, life: 30 + Math.random() * 16 }); }
      if (age > 24 && age < 48 && age % 4 === 0) { const p = within(b); bits.add({ draw: (g, bit, left) => { g.globalAlpha *= 0.5; oval(g, '#3a3338', bit.x, bit.y, 3 + (1 - left) * 5, 3 + (1 - left) * 4); }, x: p.x, y: p.y - 6, vy: -0.5, sway: 2, life: 40, fade: 0.6 }); }
    },
    over(g, b, age, now) { if (age > LAST + 8) return; const tall = Math.min(1, age / 5) * (age > LAST - 4 ? Math.max(0, 1 - (age - LAST + 4) / 12) : 1); cells(b, (x, y, i) => { for (let n = 0; n < 3; n++) flame(g, x - 10 + n * 10 + rnd(i * 3 + n) * 4, y + 6 - (n % 2) * 9, (19 + rnd(i + n * 7) * 12) * tall, rnd(i * 11 + n), now + i * 5); }); },
  },
  holy: {
    tones: four('ffffff fff6cf ffe08a e6b04a'),
    step(bits, b, age) {
      if (age < 40 && age % 4 === 0) { const p = within(b); bits.add({ pic: [pick([FEATHER, FEATHER_R])], x: p.x, y: p.y - 34, vy: 0.3, fall: 0.008, sway: 5, floor: p.y + 8, life: 84 }); }
      if (age < 46 && age % 3 === 0) { const p = within(b); bits.add({ pic: GOLD_TWINKLE, x: p.x, y: p.y - 8, vy: -0.5, life: 26, rate: 4, seed: 0.75 }); }
    },
    over(g, b, age) {
      if (age > LAST + 14) return;
      const on = age < 5 ? age / 5 : age > LAST ? 1 - (age - LAST) / 14 : 1, base = g.globalAlpha;
      cells(b, (x, y, i) => { for (const [w, hex, a] of [[22, '#fff3c0', 0.26], [12, '#fffbe6', 0.36], [4, '#ffffff', 0.55]] as const) { const tall = 44 + rnd(i) * 12; for (const [from, to, fade] of [[0, 0.55, 1], [0.55, 0.78, 0.55], [0.78, 1, 0.22]] as const) { g.globalAlpha = base * a * on * fade; put(g, hex, x - w / 2, Math.round(y + 12 - tall * to), w, Math.round(tall * to) - Math.round(tall * from)); } } });
      g.globalAlpha = base;
      if (age < 26) halo(g, b.cx, b.cy, 6 + age * 1.9);
    },
  },
  stink: {
    tones: four('eaff9c b9e02e 7aa51f 4a3a78'),
    start(bits, b) { for (let i = 0; i < 5; i++) { const p = i ? within(b) : { x: b.cx, y: b.cy }; bits.add({ pic: [SKULL], x: p.x, y: p.y, vy: -0.42, sway: 2.5, life: 74, fade: 0.45, wait: i * 5 }); } },
    step(bits, b, age) { if (age < 54 && age % 3 === 0) { const p = within(b), r = 2 + Math.random() * 2.4; bits.add({ draw: (g, bit, left) => { oval(g, '#4c5f16', bit.x, bit.y, r + 1, r + 1); oval(g, '#c9ee4a', bit.x, bit.y, r, r); put(g, '#f7ffd8', bit.x - r / 2, bit.y - r / 2); void left; }, x: p.x, y: p.y, vy: -0.4 - Math.random() * 0.3, sway: 1.5, life: 26 + Math.random() * 12, fade: 0.1 }); } },
  },
  error: {
    tones: four('eaf3ff 7fb6ff 1f6fe0 0b3a9c'), style: 'block', alpha: 232,
    step(bits, b, age) { if (age < 40 && age % 2 === 0) { const p = within(b); bits.add({ hex: pick(GLYPH), size: pick([3, 4, 6]), x: Math.round(p.x / 4) * 4, y: Math.round(p.y / 4) * 4, vx: p.dx * 1.2, vy: p.dy * 1.2, life: 10 + Math.random() * 22, fade: 0 }); } },
    over(g, b, age, now) {
      if (age > LAST + 4) return;
      const v = Math.floor(now / 4);
      cells(b, (x, y, i) => { if (rnd(i * 3 + v) < 0.5) { const w = 12 + rnd(i + v) * 20, h = 2 + Math.floor(rnd(i * 7 + v) * 3); put(g, pick(GLYPH.slice(0, 2)), x - w / 2 + (rnd(i + v * 3) - 0.5) * 14, y - 12 + rnd(i * 5 + v) * 22, w, h); } });
      put(g, '#1f6fe0', b.cx - 11, b.cy - 8, 22, 16); drawAt(g, FACE, b.cx, b.cy);
    },
  },
};

// ── 방귀 그리기 ── 게임의 gasCpu.ts 의 draw 와 같은 셈이고, 색과 겉모습만 바꿀 수 있게 풀었다.
const N = 8, W = CRAZY_W * N + 2;
interface Inside { a: Float32Array; s: Float32Array; time: number; field: { state: Float32Array; flow: Float32Array } }
/** CpuGas 가 읽는 만큼만 담은 판. */
export interface MiniMatch { tick: number; w: number; h: number; blocks: Uint8Array; boss: null; jets: { id: number; x: number; z: number; arms: number[]; owner: number; from: number; until: number }[]; poops: never[]; puffs: never[]; closing: null }
export const miniMatch = (w: number, h: number): MiniMatch => { const blocks = new Uint8Array(CRAZY_CELLS).fill(3); for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) blocks[z * CRAZY_W + x] = 0; return { tick: 0, w, h, blocks, boss: null, jets: [], poops: [], puffs: [], closing: null }; };

export class GasView {
  private readonly sim = new CpuGas(); private readonly pen: Pen; private readonly image: ImageData; private readonly tone: Uint8Array; private held = -1; private busy = 0;
  constructor(readonly w: number, readonly h: number) { this.pen = sheet(w * 32, h * 32); this.image = this.pen.createImageData(w * 32, h * 32); this.tone = new Uint8Array(w * h * 1024); }
  step(match: MiniMatch): void { if (match.jets.length > 0) this.busy = 150; if (this.busy <= 0) return; this.busy--; this.sim.step(1 / 60, match as unknown as CrazyMatch); }
  reset(): void { this.sim.reset(); this.busy = 0; this.held = -1; this.pen.clearRect(0, 0, this.w * 32, this.h * 32); }
  draw(g: Pen, skin: JetSkin, now: number): void {
    if (this.busy <= 0) return;
    const cel = skin.style === 'cel', beat = Math.floor(now / (cel ? 6 : skin.style === 'block' ? 3 : 1));
    if (beat !== this.held) { this.held = beat; this.paint(skin, cel, skin.style === 'block'); }
    g.drawImage(this.pen.canvas, 0, 0);
  }
  private paint(skin: JetSkin, cel: boolean, block: boolean): void {
    const { a, s, time, field: { state, flow } } = this.sim as unknown as Inside, { w, h, tone } = this, d = this.image.data, wide = w * 32, full = skin.alpha ?? 214;
    d.fill(0); if (cel) tone.fill(0);
    for (let cz = 0; cz < h; cz++) for (let cx = 0; cx < w; cx++) {
      const cell = cz * CRAZY_W + cx, hot = state[cell * 4 + 1] > 0;
      if (state[cell * 4]) continue;
      let any = hot; for (let j = 0; j < N && !any; j++) for (let i = 0; i < N; i++) if (a[cx * N + 1 + i + (cz * N + 1 + j) * W] > 0.05) { any = true; break; }
      if (!any) continue;
      const free = (ox: number, oz: number) => cx + ox < 0 || cz + oz < 0 || cx + ox >= w || cz + oz >= h || !state[((cz + oz) * CRAZY_W + cx + ox) * 4 + 1];
      const L = hot && free(-1, 0), R = hot && free(1, 0), T = hot && free(0, -1), B = hot && free(0, 1), age = state[cell * 4 + 1] === GAS.poop ? flow[cell * 4 + 3] : state[cell * 4 + 2];
      for (let ly = 0; ly < 32; ly++) for (let lx = 0; lx < 32; lx++) {
        const px = cx * 32 + lx, py = cz * 32 + ly, sx = block ? (px & ~3) + 2 : px + 0.5, sy = block ? (py & ~3) + 2 : py + 0.5;
        const gx = (sx * N) / 32 + 0.5, gy = (sy * N) / 32 + 0.5, i = gx | 0, j = gy | 0, k = i + j * W, fx = gx - i, fy = gy - j, m0 = (1 - fx) * (1 - fy), m1 = fx * (1 - fy), m2 = (1 - fx) * fy, m3 = fx * fy;
        const den = a[k] * m0 + a[k + 1] * m1 + a[k + W] * m2 + a[k + W + 1] * m3, dye = s[k] * m0 + s[k + 1] * m1 + s[k + W] * m2 + s[k + W + 1] * m3, wx = px / 32, wz = py / 32;
        let q = den * (1 + 0.12 * Math.sin(wx * 2.3 + time * 0.9) * Math.sin(wz * 2.9 - time * 0.7) + 0.08 * Math.sin((wx + wz) * 4.1 + time * 1.3));
        if (hot) { const edge = Math.min(L ? lx : 99, R ? 31 - lx : 99, T ? ly : 99, B ? 31 - ly : 99); if (edge + 1.4 * Math.sin((px + py) * 0.5 + time * 9) > 1.6) q = Math.max(q, 0.6 * Math.min(1, age * 12)); } else q = Math.min(q, 0.32);
        if (q < 0.16 || (!block && q < 0.22 && (px + py) & 1)) continue;
        const m = dye / Math.max(0.12, den), t = m > 0.42 ? 0 : m > -0.12 ? 1 : m > -0.6 ? 2 : 3, o = (py * wide + px) * 4;
        if (cel) tone[py * wide + px] = t < 2 ? 1 : 2;
        const c = skin.tones[t]; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = q < 0.33 ? 92 : q < 0.56 ? 158 : full;
        if (cel) d[o + 3] = q < 0.33 ? 150 : 244;
      }
    }
    if (cel) for (let y = 0; y < h * 32; y++) for (let x = 0; x < wide; x++) {
      // 덩이의 가장자리는 진한 파랑, 그늘의 가장자리는 옅은 파랑 색연필
      const i = y * wide + x, me = tone[i], right = x + 1 < wide ? tone[i + 1] : me, down = y + 1 < h * 32 ? tone[i + wide] : me;
      if (me === right && me === down) continue;
      const rim = !me || !right || !down, at = me ? i : right ? i + 1 : i + wide, o = at * 4;
      if (o + 3 >= d.length || (!rim && (x + y) % 3 === 0)) continue;
      const [r, g, b] = rim ? [47, 99, 220] : [111, 151, 238]; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
    }
    this.pen.putImageData(this.image, 0, 0);
  }
}
export type { Pic };
