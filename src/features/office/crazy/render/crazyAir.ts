/**
 * 화면의 공기 — 판 바깥을 떠도는 옅은 방귀다. 판과 같은 유체이고, 이 게임의 화면에서 스스로 움직이는 것은 이것 하나다.
 * 하는 일: 판이 끝나 갈수록 바깥에서 판 쪽으로 차오르고(level), 마우스가 지나간 길에 옅게 남고(stir), 뀌면 뭉게뭉게 피어오르고(puff), 준비 단추를 통 삼아
 * 준비한 만큼 차고(tank), 3 · 2 · 1 을 방귀로 쓰고(write), 화면이 바뀔 때 한 번 덮었다 걷힌다(cover · clear). 못 쓰는 PC 면 없는 채로 돈다 — 알려 줄
 * 것은 모두 글로도 있다. 자리는 모두 화면의 점(css)이고, 방귀의 도트 하나는 그 점으로 둘쯤이다(airDot).
 */
import { closeGl, glLayer, glPass, glTexture, openGl } from './crazyGl.ts';
import type { GlLayer, GlPass } from './crazyGl.ts';
import { GAS_TABLE, RAINBOW } from './gasHues.ts';

export interface AirRect { x: number; y: number; w: number; h: number }
export type AirTone = readonly [r: number, g: number, b: number];

/** 도트 하나의 크기(css 점). 배율이 125 · 175%여도 모니터의 점 몇 개에 딱 맞아야 도트의 크기가 고르다. */
export const airDot = (ratio: number): number => Math.max(1, Math.round(2 * ratio)) / ratio;
/** 흐름을 셈하는 칸 하나가 도트 몇 개인지. */
const CELL = 4;
const ROUNDS = 18, SPOTS = 12;
/** 덮는 시간과 걷히는 시간(초). */
const COVER = 0.46, CLEAR = 0.7;
/** 방귀로 쓴 글자가 풀리는 시간(초). */
const FADE = 0.34;

const HEAD = `#version 300 es
precision highp float; precision highp sampler2D; precision highp int;
uniform vec2 grid;
uniform float dt, time, rainbow;
out vec4 o;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
float cloud(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.3 + noise(p * 4.3 + 1.9) * 0.15; }
/** 가늘게 이어지는 연기 결(0~1). */
float wisp(vec2 p) { vec2 w = vec2(cloud(p * 0.55 + time * 0.05), cloud(p * 0.55 + 5.2 - time * 0.04)); float n = cloud(p + w * 3.4), r = 1.0 - abs(2.0 * n - 1.0); return r * r * (0.35 + 0.65 * smoothstep(0.35, 0.65, w.x)); }
/** 무지개: 옅고 부드럽게 도는 색. */
vec3 wheel(float t) { return 0.76 + 0.19 * cos(6.2832 * (t + vec3(0.0, 0.33, 0.67))); }
ivec2 inside(ivec2 p) { return clamp(p, ivec2(0), ivec2(grid) - 1); }
bool rim(ivec2 p) { return p.x <= 0 || p.y <= 0 || p.x >= int(grid.x) - 1 || p.y >= int(grid.y) - 1; }
`;
const SPOT = `
uniform vec4 spots[${SPOTS}], inks[${SPOTS}];
uniform float wide[${SPOTS}];
uniform int count;
float near(int i, vec2 p) { vec2 d = p - spots[i].xy; return exp(-dot(d, d) / (wide[i] * wide[i])); }
`;

const PASSES = {
  /** 마우스와 방귀가 미는 힘 · 늘 도는 느린 바람 · 짙은 곳은 떠오른다. */
  stir: `${HEAD}${SPOT}uniform sampler2D vel, air, glyph; uniform float loose;
void main() { ivec2 c = ivec2(gl_FragCoord.xy); vec2 p = gl_FragCoord.xy, v = texelFetch(vel, c, 0).xy;
  vec2 q = p * 0.045; float t = time * 0.07, e = 0.6;
  vec2 wind = vec2(cloud(q + vec2(t, e)) - cloud(q + vec2(t, -e)), cloud(q + vec2(t - e, 0.0)) - cloud(q + vec2(t + e, 0.0))) * 16.0;
  v = mix(v, wind, 0.9 * dt);
  v.y -= max(0.0, texelFetch(air, c, 0).a - 0.6) * 26.0 * dt;
  if (loose > 0.0) { float a = cloud(p * 0.22 + time) * 19.0; v += texture(glyph, p / grid).r * loose * vec2(cos(a), sin(a) - 0.35) * 520.0 * dt; }
  for (int i = 0; i < count; i++) { float n = near(i, p); vec2 d = p - spots[i].xy; v += (spots[i].zw + d / (length(d) + 0.4) * inks[i].a * 26.0) * n; }
  o = vec4(clamp(v, -90.0, 90.0), 0.0, 1.0); }`,
  curl: `${HEAD}uniform sampler2D vel;
void main() { ivec2 c = ivec2(gl_FragCoord.xy);
  o = vec4((texelFetch(vel, inside(c + ivec2(1, 0)), 0).y - texelFetch(vel, inside(c - ivec2(1, 0)), 0).y - texelFetch(vel, inside(c + ivec2(0, 1)), 0).x + texelFetch(vel, inside(c - ivec2(0, 1)), 0).x) * 0.5, 0.0, 0.0, 1.0); }`,
  swirl: `${HEAD}uniform sampler2D vel, curl;
void main() { ivec2 c = ivec2(gl_FragCoord.xy); vec2 v = texelFetch(vel, c, 0).xy; float w = texelFetch(curl, c, 0).x;
  vec2 g = 0.5 * vec2(abs(texelFetch(curl, inside(c + ivec2(1, 0)), 0).x) - abs(texelFetch(curl, inside(c - ivec2(1, 0)), 0).x), abs(texelFetch(curl, inside(c + ivec2(0, 1)), 0).x) - abs(texelFetch(curl, inside(c - ivec2(0, 1)), 0).x));
  g /= length(g) + 1e-4; o = vec4(v + vec2(g.y, -g.x) * w * 9.0 * dt, 0.0, 1.0); }`,
  divergence: `${HEAD}uniform sampler2D vel;
void main() { ivec2 c = ivec2(gl_FragCoord.xy);
  o = vec4(-0.5 * (texelFetch(vel, inside(c + ivec2(1, 0)), 0).x - texelFetch(vel, inside(c - ivec2(1, 0)), 0).x + texelFetch(vel, inside(c + ivec2(0, 1)), 0).y - texelFetch(vel, inside(c - ivec2(0, 1)), 0).y), 0.0, 0.0, 1.0); }`,
  pressure: `${HEAD}uniform sampler2D press, diverge;
void main() { ivec2 c = ivec2(gl_FragCoord.xy);
  o = vec4((texelFetch(diverge, c, 0).x + texelFetch(press, inside(c + ivec2(1, 0)), 0).x + texelFetch(press, inside(c - ivec2(1, 0)), 0).x + texelFetch(press, inside(c + ivec2(0, 1)), 0).x + texelFetch(press, inside(c - ivec2(0, 1)), 0).x) * 0.25, 0.0, 0.0, 1.0); }`,
  project: `${HEAD}uniform sampler2D vel, press;
void main() { ivec2 c = ivec2(gl_FragCoord.xy);
  vec2 v = texelFetch(vel, c, 0).xy - 0.5 * vec2(texelFetch(press, inside(c + ivec2(1, 0)), 0).x - texelFetch(press, inside(c - ivec2(1, 0)), 0).x, texelFetch(press, inside(c + ivec2(0, 1)), 0).x - texelFetch(press, inside(c - ivec2(0, 1)), 0).x);
  o = vec4(rim(c) ? v * 0.2 : v, 0.0, 1.0); }`,
  carry: `${HEAD}uniform sampler2D vel, src; uniform float fade;
void main() { vec2 from = gl_FragCoord.xy - texelFetch(vel, ivec2(gl_FragCoord.xy), 0).xy * dt; o = texture(src, from / grid) * exp(-fade * dt); }`,
  /** 바깥 공기를 원하는 만큼 채우고, 판 위에서는 옅어지게 하고, 방귀와 글자를 더한다. */
  fill: `${HEAD}${SPOT}uniform sampler2D src, glyph; uniform vec4 room, hole; uniform vec3 tone, letters; uniform float level, ink;
void main() { vec2 p = gl_FragCoord.xy; vec4 v = texelFetch(src, ivec2(p), 0);
  vec2 a = p - room.xy, b = room.zw - p, h = max(max(hole.xy - p, p - hole.zw), 0.0);
  float edge = max(0.0, min(min(a.x, b.x), min(a.y, b.y))), off = length(h), n = cloud(p * 0.035 + vec2(time * 0.04, -time * 0.03));
  float want = 0.0;
  if (off > 0.0) want = smoothstep(-0.3, 0.45, level * 1.5 - 0.35 + (n - 0.5) * 0.7 - edge / (edge + off + 0.001)) * (wisp(p * 0.055) * (0.75 + 0.35 * level) + 0.45 * level * level);
  float rate = v.a < want ? 0.7 + level : off > 0.0 ? 0.6 : 2.4, kept = mix(v.a, want, 1.0 - exp(-rate * dt)), more = max(0.0, kept - v.a);
  v = v * (v.a > kept ? kept / max(v.a, 1e-4) : 1.0) + vec4(tone * (0.9 + 0.2 * noise(p * 0.16 + time * 0.2)), 1.0) * more;
  for (int i = 0; i < count; i++) { float g = near(i, p), s = inks[i].a; if (s < 0.0) v *= 1.0 - min(1.0, -s * g); else v += vec4(inks[i].rgb * (0.75 + 0.5 * noise(p * 0.5 + time * 3.0)), 1.0) * s * g; }
  vec3 own = mix(tone, wheel(n + p.x * 0.01 + time * 0.03), rainbow);
  v.rgb = mix(v.rgb, own * v.a, 1.0 - exp(-0.9 * dt)); // 색을 바꾸면 떠 있던 공기도 천천히 물든다
  float mark = texture(glyph, p / grid).r * ink; v = mix(v, vec4(mix(letters, wheel(p.x * 0.02 + time * 0.1), rainbow), 1.0) * 1.25, min(1.0, mark * 14.0 * dt));
  o = v.a > 1.9 ? v * 1.9 / v.a : v; }`,
  /** 도트로 찍기. 짙기를 몇 단으로 끊고 그 사이는 점을 엇갈려 섞는다. */
  dots: `${HEAD}uniform sampler2D air, glyph; uniform vec2 size, from; uniform vec4 tank; uniform vec3 tone, letters; uniform float ink, cover, lift, filled;
void main() {
  ivec2 d = ivec2(int(gl_FragCoord.x), int(size.y - gl_FragCoord.y)); vec2 p = vec2(d) + 0.5, uv = p / size, px = 1.0 / grid;
  vec4 v = texture(air, uv); float den = v.a; vec3 hue = den > 0.002 ? v.rgb / den : tone;
  float n = 0.5, full = 0.0, dim = 1.0, mark = texture(glyph, uv).r, turn = p.x * 0.0025 + time * 0.1;
  if (mark > 0.02 && ink > 0.0) { // 글자는 결이 도는 방귀로 쓰고, 연기처럼 풀린다.
    vec2 q = p * 0.024, w = vec2(cloud(q + time * 0.5), cloud(q + 4.7 - time * 0.4));
    n = cloud(q * 1.5 + w * 2.8 - vec2(0.0, time * 0.5));
    full = mark * smoothstep(-0.1, 0.22, ink * 1.3 - n * (1.2 - 0.9 * ink));
    den = max(den, full * 1.35); hue = mix(hue, mix(letters, wheel(turn + n * 0.4), rainbow) * (0.62 + 0.3 * smoothstep(0.3, 0.7, n)), full);
  }
  if (filled > 0.001) { // 통: 둥근 네모 안에서 왼쪽부터 차오르고 앞 끝이 출렁인다. 위에 글이 얹히므로 어둡게 칠한다.
    vec2 wide = (tank.zw - tank.xy) * 0.5, k = abs(p - tank.xy - wide) - wide + 5.0;
    if (length(max(k, 0.0)) + min(max(k.x, k.y), 0.0) < 5.0) {
      vec2 q = p * 0.02, w = vec2(cloud(q + time * 0.3), cloud(q + 4.7 - time * 0.24));
      n = cloud(q * 1.6 + w * 3.0 - vec2(time * 0.22, 0.0));
      float front = mix(tank.x - 10.0, tank.z + 10.0, filled) + (cloud(vec2(p.y * 0.09, time * 0.8)) - 0.5) * 22.0;
      full = smoothstep(3.0, -3.0, p.x - front); dim = mix(1.0, 0.66, full);
      den = max(den, full * 1.6); hue = mix(hue, mix(tone, wheel(turn + n * 0.9), rainbow) * (0.5 + 0.34 * smoothstep(0.3, 0.75, n)), full);
    }
  }
  if (cover > 0.0) { // 덮을 때는 한 곳에서 퍼지고, 걷힐 때는 온 화면에서 결을 따라 흩어진다.
    dim = 1.0;
    vec2 q = p * 0.011, w = vec2(cloud(q + time * 0.16), cloud(q + 4.7 - time * 0.13));
    n = cloud(q * 1.6 + w * 3.2);
    full = lift > 0.5 ? smoothstep(-0.14, 0.14, cover * 1.3 - 0.18 - n) : smoothstep(0.0, 40.0, cover * length(size) * 1.12 - distance(p, from) + (n - 0.5) * 130.0);
    den = max(den, full * 1.6); hue = mix(hue, mix(tone, wheel(turn + n * 0.9), rainbow) * (0.5 + 0.34 * smoothstep(0.3, 0.75, n)), full);
  }
  int bx = d.x & 3, by = d.y & 3; float bayer = float(((bx ^ by) & 1) * 8 + (by & 1) * 4 + (((bx >> 1) ^ (by >> 1)) & 1) * 2 + ((by >> 1) & 1)) / 16.0 - 0.47;
  float q = den + bayer * 0.09; if (q < 0.08) discard;
  // 옅은 공기는 짙기만 몇 단으로 끊고, 짙게 피어오른 것에는 왼쪽 위에서 드는 빛의 결을 더한다.
  float body = smoothstep(0.55, 0.95, den);
  float light = ((texture(air, uv + px * 1.6).a - texture(air, uv - px * 1.6).a) * 1.5 + (dot(hue, vec3(0.34)) / max(0.05, dot(tone, vec3(0.34))) - 1.0) * 1.3 + bayer * 0.1) * body * (1.0 - full);
  float shade = light > 0.22 ? 1.22 : light > -0.06 ? 1.0 : light > -0.34 ? 0.78 : 0.58;
  if (full > 0.0) { float m = (n - 0.5) * 3.2 + bayer * 0.35; shade = mix(shade, m > 0.42 ? 1.3 : m > 0.1 ? 1.0 : m > -0.26 ? 0.78 : 0.6, full); }
  float alpha = q < 0.15 ? 0.045 : q < 0.24 ? 0.085 : q < 0.35 ? 0.135 : q < 0.5 ? 0.2 : q < 0.7 ? 0.31 : q < 0.95 ? 0.52 : q < 1.3 ? 0.78 : 0.96;
  alpha = max(alpha, step(0.98, full) * step(0.001, cover));
  o = vec4(min(vec3(1.0), hue * shade * dim) * alpha, alpha);
}`,
} as const;
type PassName = keyof typeof PASSES;

interface Spot { x: number; y: number; dx: number; dy: number; wide: number; ink: AirTone; amount: number }

export class CrazyAir {
  /** 바깥 공기가 얼마나 찼는지(0~1). 여기까지 천천히 따라간다. */
  level = 0;
  private tone: AirTone = [0.72, 0.85, 0.4];
  private rainbow = false;
  /** 통의 자리와 얼마나 찼는지(0~1). 여기까지 출렁이며 따라간다. */
  tank: { rect: AirRect; fill: number } | null = null;
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly passes = {} as Record<PassName, GlPass>;
  private readonly glyph: WebGLTexture;
  private readonly pen: CanvasRenderingContext2D;
  private layers: { vel: [GlLayer, GlLayer]; air: [GlLayer, GlLayer]; press: [GlLayer, GlLayer]; spin: GlLayer; diverge: GlLayer } | null = null;
  private grid: readonly [number, number] = [1, 1];
  private room: AirRect = { x: 0, y: 0, w: 1, h: 1 };
  private hole: AirRect = { x: 0, y: 0, w: 0, h: 0 };
  private spots: Spot[] = [];
  private letters: AirTone = this.tone;
  private ink = { from: -9, hold: 0 };
  private veil: { from: number; lift: boolean; x: number; y: number; done?: () => void } | null = null;
  private shown = 0;
  private filled = 0;
  private time = 0;
  private last = 0;
  private lost = false;
  private dot = 2;

  /** 이 PC 에서 쓸 수 없으면 null. */
  static open(canvas: HTMLCanvasElement): CrazyAir | null {
    const gl = openGl(canvas);
    if (!gl) return null;
    try { return new CrazyAir(canvas, gl); } catch (error) {
      console.warn('[crazy-arcade] 화면의 공기를 그리지 않습니다:', error);
      closeGl(gl);
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas; this.gl = gl;
    canvas.addEventListener('webglcontextlost', this.onLost);
    for (const name of Object.keys(PASSES) as PassName[]) this.passes[name] = glPass(gl, PASSES[name]);
    this.glyph = glTexture(gl, true);
    const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!pen) throw new Error('그림판을 만들 수 없다');
    this.pen = pen;
    this.resize(canvas.clientWidth, canvas.clientHeight);
  }

  private readonly onLost = (event: Event) => { event.preventDefault(); this.lost = true; };

  resize(width: number, height: number): void {
    const dot = this.dot = airDot(window.devicePixelRatio), { gl, canvas } = this, w = Math.max(CELL, Math.ceil(width / dot / CELL) * CELL), h = Math.max(CELL, Math.ceil(height / dot / CELL) * CELL);
    // 그림판이 도트의 정수 배가 되게 조금 넘겨 놓는다(넘친 만큼은 부모가 자른다).
    canvas.style.width = `${w * dot}px`; canvas.style.height = `${h * dot}px`;
    if (this.lost || (this.layers && canvas.width === w && canvas.height === h)) return;
    canvas.width = w; canvas.height = h;
    this.drop();
    const gw = w / CELL, gh = h / CELL, pair = (format: number, linear: boolean): [GlLayer, GlLayer] => [glLayer(gl, format, gw, gh, linear), glLayer(gl, format, gw, gh, linear)];
    this.grid = [gw, gh];
    this.layers = { vel: pair(gl.RG16F, true), air: pair(gl.RGBA16F, true), press: pair(gl.R16F, false), spin: glLayer(gl, gl.R16F, gw, gh, false), diverge: glLayer(gl, gl.R16F, gw, gh, false) };
    this.print('', 0, 0, 1);
  }

  private drop(): void {
    if (!this.layers) return;
    const { vel, air, press, spin, diverge } = this.layers;
    for (const { texture, buffer } of [...vel, ...air, ...press, spin, diverge]) { this.gl.deleteTexture(texture); this.gl.deleteFramebuffer(buffer); }
    this.layers = null;
  }

  /** 방귀의 색(gasHues.ts 의 번호). 무지개면 자리와 때에 따라 색이 돈다. */
  dye(hue: number): void { this.tone = GAS_TABLE[hue][1].map((v) => v / 255) as unknown as AirTone; this.rainbow = hue === RAINBOW; }

  /** 지금 새로 피어오를 방귀의 색. */
  private get now(): AirTone { return this.rainbow ? [0, 0.33, 0.67].map((part) => 0.76 + 0.19 * Math.cos(Math.PI * 2 * (this.time * 0.35 + part))) as unknown as AirTone : this.tone; }

  /** 공기가 머무는 곳과, 비워 둘 곳(판의 자리). */
  around(room: AirRect, hole: AirRect): void { this.room = room; this.hole = hole; }

  /** 손으로 휘젓기: (x, y)를 지나간 마우스가 공기를 밀고, 지나온 길에 옅은 방귀를 남긴다. */
  stir(x: number, y: number, dx: number, dy: number): void {
    const pace = Math.hypot(dx, dy);
    if (pace > 0.5) this.add({ x: x - dx / 2, y: y - dy / 2, dx: dx * 0.7, dy: dy * 0.7, wide: 17, ink: this.now, amount: Math.min(0.16, pace * 0.012) });
  }

  /** 뿡. size 는 피어오르는 크기(화면의 점). */
  puff(x: number, y: number, size: number, tone: AirTone = this.now, amount = 1): void {
    this.add({ x, y, dx: 0, dy: 0, wide: size, ink: tone, amount });
  }

  /** 방귀로 글자를 쓴다. 잠깐 또렷했다가 흩어진다. */
  write(text: string, x: number, y: number, size: number, hold = 0.3, tone: AirTone = this.tone): void {
    this.letters = tone; this.ink = { from: this.time, hold };
    this.print(text, x, y, size);
  }

  /** (x, y)에서 퍼져 화면을 다 덮는다(그동안은 그림판에 data-over 가 붙어 맨 앞으로 온다). 다 덮이면 done 을 부른다. */
  cover(x: number, y: number, done: () => void): void { this.canvas.dataset.over = ''; this.veil = { from: this.time, lift: false, x, y, done }; }
  /** 덮은 것을 걷는다. */
  clear(): void { if (this.veil && !this.veil.lift) this.veil = { ...this.veil, from: this.time, lift: true, done: undefined }; }

  dispose(): void { this.canvas.removeEventListener('webglcontextlost', this.onLost); closeGl(this.gl); }

  private add(spot: Spot): void { if (this.spots.length < SPOTS) this.spots.push(spot); }

  private print(text: string, x: number, y: number, size: number): void {
    const { gl, pen, canvas, dot } = this;
    pen.canvas.width = canvas.width; pen.canvas.height = canvas.height;
    pen.fillStyle = '#fff'; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.font = `900 ${size / dot}px ${getComputedStyle(canvas).fontFamily}`;
    pen.fillText(text, x / dot, y / dot);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.glyph);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pen.canvas);
  }

  private run(name: PassName, target: GlLayer | null, inputs: Record<string, WebGLTexture>, set?: (pass: GlPass) => void): void {
    const { gl, canvas, grid } = this, pass = this.passes[name];
    gl.useProgram(pass.program);
    let unit = 0;
    for (const [key, texture] of Object.entries(inputs)) {
      const at = pass.at(key);
      if (at) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, texture); gl.uniform1i(at, unit++); }
    }
    gl.uniform2f(pass.at('grid'), grid[0], grid[1]); gl.uniform1f(pass.at('time'), this.time); gl.uniform1f(pass.at('rainbow'), this.rainbow ? 1 : 0);
    set?.(pass);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.buffer ?? null);
    gl.viewport(0, 0, target ? grid[0] : canvas.width, target ? grid[1] : canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** 한 장. now 는 화면의 시각(ms)이다. */
  frame(now: number): void {
    const dt = Math.min(1 / 30, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.lost || !this.layers) { // 도중에 그래픽 장치가 끊겨도 화면은 넘어가야 한다
      const done = this.veil?.done;
      this.veil = null; delete this.canvas.dataset.over;
      done?.();
      return;
    }
    this.time += dt;
    this.shown += (this.level - this.shown) * (1 - Math.exp(-1.6 * dt));
    this.filled += ((this.tank?.fill ?? 0) - this.filled) * (1 - Math.exp(-5 * dt));
    // 찬 통의 위쪽 틈으로 조금씩 샌다.
    if (this.tank && Math.random() < this.filled * 14 * dt) {
      const { x, y, w } = this.tank.rect;
      this.add({ x: x + Math.random() * w * this.filled, y: y - 2, dx: 0, dy: -5, wide: 14, ink: this.now, amount: 0.3 });
    }
    const { gl, layers, time, dot } = this, { vel, air, press, spin, diverge } = layers, step = (pass: GlPass) => gl.uniform1f(pass.at('dt'), dt);
    const spots = this.spots.splice(0), unit = 1 / (dot * CELL), age = time - this.ink.from, ink = age < this.ink.hold ? Math.min(1, age / 0.08) : Math.max(0, 1 - (age - this.ink.hold) / FADE);
    const throwIn = (pass: GlPass) => {
      step(pass);
      gl.uniform1i(pass.at('count'), spots.length);
      if (spots.length === 0) return;
      gl.uniform4fv(pass.at('spots'), spots.flatMap((s) => [s.x * unit, s.y * unit, s.dx, s.dy]));
      gl.uniform4fv(pass.at('inks'), spots.flatMap((s) => [...s.ink, s.amount])); gl.uniform1fv(pass.at('wide'), spots.map((s) => s.wide * unit));
    };
    this.run('stir', vel[1], { vel: vel[0].texture, air: air[0].texture, glyph: this.glyph }, (pass) => { throwIn(pass); gl.uniform1f(pass.at('loose'), age > this.ink.hold && ink > 0 ? 1 : 0); }); vel.reverse();
    this.run('curl', spin, { vel: vel[0].texture });
    this.run('swirl', vel[1], { vel: vel[0].texture, curl: spin.texture }, step); vel.reverse();
    this.run('divergence', diverge, { vel: vel[0].texture });
    gl.bindFramebuffer(gl.FRAMEBUFFER, press[0].buffer); gl.clear(gl.COLOR_BUFFER_BIT);
    for (let round = 0; round < ROUNDS; round++) { this.run('pressure', press[1], { press: press[0].texture, diverge: diverge.texture }); press.reverse(); }
    this.run('project', vel[1], { vel: vel[0].texture, press: press[0].texture }); vel.reverse();
    const carry = (fade: number) => (pass: GlPass) => { step(pass); gl.uniform1f(pass.at('fade'), fade); };
    this.run('carry', air[1], { vel: vel[0].texture, src: air[0].texture }, carry(0)); air.reverse();
    this.run('carry', vel[1], { vel: vel[0].texture, src: vel[0].texture }, carry(1.1)); vel.reverse();
    const box = ({ x, y, w, h }: AirRect) => [x * unit, y * unit, (x + w) * unit, (y + h) * unit] as const;
    this.run('fill', air[1], { src: air[0].texture, glyph: this.glyph }, (pass) => {
      throwIn(pass);
      gl.uniform4f(pass.at('room'), ...box(this.room)); gl.uniform4f(pass.at('hole'), ...box(this.hole));
      gl.uniform3f(pass.at('tone'), ...this.tone); gl.uniform3f(pass.at('letters'), ...this.letters); gl.uniform1f(pass.at('level'), this.shown); gl.uniform1f(pass.at('ink'), ink);
    });
    air.reverse();
    const { veil } = this, passed = veil ? (time - veil.from) / (veil.lift ? CLEAR : COVER) : 0, cover = !veil ? 0 : veil.lift ? Math.max(0, 1 - passed) : Math.min(1, passed);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clear(gl.COLOR_BUFFER_BIT);
    this.run('dots', null, { air: air[0].texture, glyph: this.glyph }, (pass) => {
      gl.uniform2f(pass.at('size'), this.canvas.width, this.canvas.height); gl.uniform2f(pass.at('from'), (veil?.x ?? 0) / dot, (veil?.y ?? 0) / dot);
      gl.uniform3f(pass.at('tone'), ...this.tone); gl.uniform3f(pass.at('letters'), ...this.letters); gl.uniform1f(pass.at('ink'), ink);
      gl.uniform1f(pass.at('cover'), cover); gl.uniform1f(pass.at('lift'), veil?.lift ? 1 : 0);
      const { x, y, w, h } = this.tank?.rect ?? { x: 0, y: 0, w: 0, h: 0 };
      gl.uniform4f(pass.at('tank'), x / dot, y / dot, (x + w) / dot, (y + h) / dot); gl.uniform1f(pass.at('filled'), this.tank ? this.filled : 0);
    });
    if (!veil || passed < 1) return;
    if (veil.lift) { this.veil = null; delete this.canvas.dataset.over; }
    else if (veil.done) { const { done } = veil; veil.done = undefined; done(); }
  }
}
