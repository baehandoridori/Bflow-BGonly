/**
 * 방귀 유체의 그래픽카드 계산(WebGL2) — 판 전체를 한 칸 16점의 격자로 나눠 흐름과 짙기를 실제로 흘린다. 규칙의 흐름표
 * (gasShapes.ts)를 작은 그림 두 장으로 올려 위험한 칸을 밀고 채우며, 나머지는 유체가 알아서 휘돈다.
 * 차례: 밀기 → 소용돌이 살리기 → 고르게 누르기(압력) → 실어 나르기 → 채우기 → 도트로 찍기.
 * 흐름을 미는 식은 CPU 쪽(gasCpu.ts)과 같다 — 한쪽을 고치면 다른 쪽도 고친다. 못 쓰는 PC 이거나 도중에 그래픽 장치가 끊기면 CPU 가 대신한다.
 */
import { CRAZY_H, CRAZY_W } from '../rules/types.ts';
import type { CrazyMatch, CrazySize } from '../rules/types.ts';
import { closeGl, glLayer, glPass, glTexture, openGl } from './crazyGl.ts';
import type { GlLayer, GlPass } from './crazyGl.ts';
import { CpuGas } from './gasCpu.ts';
import { BANDS, CEL, CEL_LOOK, CHUNK, FIRST_BAND, GAS_LOOK, GAS_TABLE, POOP_TONES, RAINBOW } from './gasHues.ts';
import { crazyGasField, readGasField } from './gasShapes.ts';
import type { CrazyGas } from './gasShapes.ts';

/** 한 칸의 점 수. */
const N = 16;
const GRID_W = CRAZY_W * N, GRID_H = CRAZY_H * N;
const PRESSURE_ROUNDS = 22;

const HEAD = `#version 300 es
precision highp float; precision highp sampler2D; precision highp int;
uniform sampler2D cells, flows, hues;
const ivec2 BOARD = ivec2(${CRAZY_W}, ${CRAZY_H});
const int N = ${N};
const float NF = ${N}.0;
/** 그 칸의 방귀가 색표(gasHues.ts)의 몇 번째 색인지. 무지개는 자리와 시각에 따라 돈다. */
float hueAt(vec2 p, float time) { float hue = texelFetch(hues, ivec2(floor(p)), 0).x; return hue == ${RAINBOW}.0 ? ${FIRST_BAND}.0 + floor(fract(p.x * 0.21 + p.y * 0.17 - time * 0.9) * ${BANDS}.0) : hue; }
/** 섞지 않고 가져올 색: at(점) 둘레 네 점 가운데 가장 짙은 점의 것. */
float nearHue(sampler2D gas, vec2 at) {
  ivec2 q = ivec2(floor(at - 0.5)); float best = -1.0, hue = 0.0;
  for (int i = 0; i < 4; i++) { vec4 v = texelFetch(gas, clamp(q + ivec2(i & 1, i >> 1), ivec2(0), BOARD * N - 1), 0); if (v.x + v.z > best) { best = v.x + v.z; hue = v.w; } }
  return hue;
}
bool wall(ivec2 p) { ivec2 c = p / N; return p.x < 0 || p.y < 0 || c.x >= BOARD.x || c.y >= BOARD.y || texelFetch(cells, c, 0).x > 0.5; }
`;

/** 위험한 칸의 흐름과 채울 것. gasCpu.ts 의 push 와 같은 식이다. */
const FLOW = `
uniform float time;
struct Gas { vec2 vel; float pull; float full; float fill; float dye; float stain; bool poop; };
bool gasHere(vec2 p, out Gas o) {
  ivec2 c = ivec2(floor(p));
  vec4 a = texelFetch(cells, c, 0), f = texelFetch(flows, c, 0);
  if (a.x > 0.5 || a.y < 0.5) return false;
  vec2 q = p - vec2(c) - 0.5;
  float t = a.z, seed = a.w;
  int kind = int(a.y + 0.5);
  o.poop = kind == 2;
  if (kind == 1 || kind == 4) {
    o.full = 1.05; o.fill = 0.3; o.pull = t < 0.42 ? 0.28 : 0.06;
    if (dot(f.xy, f.xy) < 0.5) {
      // 터진 자리: 사방으로 밀어내며 돈다.
      float r = length(q) + 0.02;
      o.vel = (q * 9.0 + vec2(-q.y, q.x) * 7.0 * sin(t * 13.0 + seed)) / r;
      o.dye = sin(atan(q.y, q.x) * 2.0 + r * 11.0 - t * 30.0 + seed) > 0.0 ? 1.0 : -1.0; o.stain = 0.4;
      return true;
    }
    vec2 d = f.xy, n = vec2(-d.y, d.x);
    float al = f.z + dot(q, d), la = dot(q, n);
    if (al > t * max(22.0, f.w / 0.16) || abs(la) > 0.42) return false;
    // 가운데는 빠르고 가장자리는 되돌아와 양쪽으로 말려 든다. 물감은 뿜는 곳에서 세게 넣고 나머지는 흐름에 맡긴다.
    float along = al > f.w - 0.15 ? 0.8 : 11.0 - 24.0 * abs(la), side = sin(al * 4.4 - t * 24.0 + seed) * 6.5;
    o.vel = d * along + n * side;
    o.dye = sin(t * 38.0 + seed + (la > 0.0 ? 1.9 : 0.0) - al * 5.0) > 0.0 ? 1.0 : -1.0; o.stain = al < 0.9 ? 0.5 : 0.06;
  } else if (kind == 2) {
    vec2 r = f.xy + q;
    // 번지는 동안에는 번지는 빠르기로 밀어내고, 다 번지면 제자리에서 돈다.
    float d = length(r) + 0.1, spin = 2.5 * exp(-d * 0.35) * sin(t * 1.7 + d * 2.2), outward = t < f.z + 0.2 ? min(3.2, 2.6 / max(0.1, f.z)) : 0.12;
    o.vel = (vec2(-r.y, r.x) * spin + r * outward) / d; o.pull = 0.05;
    o.full = 0.8; o.fill = f.w < 0.5 ? 0.14 : 0.08; o.dye = sin(atan(r.y, r.x) * 3.0 + d * 3.2 - t * 2.4 + sin(r.x * 3.1 + t * 1.3) + sin(r.y * 3.7 - t * 1.1)); o.stain = 0.035;
  } else if (kind == 5) {
    // 거대 명훈카와의 엉덩이 밑에서 한꺼번에 뿜어 나와 둘레를 휘감는다.
    vec2 r = f.xy + q;
    float d = length(r) + 0.1;
    o.vel = (r * (0.6 + 10.0 * exp(-t * 5.0)) + vec2(-r.y, r.x) * 5.0 * sin(t * 9.0 + d * 2.3 + seed)) / d; o.pull = 0.2;
    o.full = 1.0; o.fill = 0.28; o.dye = sin(atan(r.y, r.x) * 7.0 + d * 5.0 - t * 24.0 + seed) > 0.0 ? 1.0 : -1.0; o.stain = 0.22;
  } else {
    // 조여 온 방귀는 겹이 달라도 한 덩어리로 이어지게 판 전체의 시각으로 흔든다.
    float wave = sin(p.x * 1.7 + time * 1.9) + sin(p.y * 2.2 - time * 1.5);
    o.vel = f.xy * 3.0 + vec2(-f.y, f.x) * wave * 1.3; o.pull = 0.05;
    o.full = 0.85; o.fill = t < 0.6 ? 0.18 : 0.05;
    o.dye = sin(p.x * 1.8 + p.y * 1.4 + 2.2 * sin(p.y * 1.7 - time * 1.1) + 1.7 * sin(p.x * 1.5 + time * 0.9) - time * 2.2); o.stain = 0.03;
  }
  return true;
}
`;

const PASSES = {
  /** 흐름 밀기(지금 흐름 위에 섞어 칠한다). */
  push: `${HEAD}${FLOW}uniform float frames; out vec4 o;
void main() { Gas g; if (!gasHere(gl_FragCoord.xy / NF, g)) discard; o = vec4(g.vel * NF, 0.0, 1.0 - pow(1.0 - g.pull, frames)); }`,
  /** 짙기(방귀) · 결 · 짙기(응가) · 색 채우기. 무지개는 뿜는 곳과 새로 차는 곳에서만 물들고, 그 뒤로는 흐름에 실려 간다. */
  fill: `${HEAD}${FLOW}uniform sampler2D src; uniform float frames; out vec4 o;
void main() { vec2 p = gl_FragCoord.xy / NF; o = texelFetch(src, ivec2(gl_FragCoord.xy), 0); Gas g; if (!gasHere(p, g)) return;
  if (!g.poop && (texelFetch(hues, ivec2(floor(p)), 0).x != ${RAINBOW}.0 || o.x < 0.3 || g.stain > 0.2 || o.w < ${FIRST_BAND}.0)) o.w = hueAt(p, time);
  o.xz = mix(o.xz, g.poop ? vec2(0.0, g.full) : vec2(g.full, 0.0), 1.0 - pow(1.0 - g.fill, frames)); o.y = mix(o.y, g.dye, 1.0 - pow(1.0 - g.stain, frames)); }`,
  curl: `${HEAD}uniform sampler2D vel; out vec4 o;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); if (wall(p)) { o = vec4(0.0); return; }
  float r = texelFetch(vel, p + ivec2(1, 0), 0).y, l = texelFetch(vel, p - ivec2(1, 0), 0).y, d = texelFetch(vel, p + ivec2(0, 1), 0).x, u = texelFetch(vel, p - ivec2(0, 1), 0).x;
  o = vec4((r - l - d + u) * 0.5, 0.0, 0.0, 1.0); }`,
  swirl: `${HEAD}uniform sampler2D vel, curl; uniform float dt; out vec4 o;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); vec2 v = texelFetch(vel, p, 0).xy; if (wall(p)) { o = vec4(0.0); return; }
  float w = texelFetch(curl, p, 0).x;
  vec2 g = 0.5 * vec2(abs(texelFetch(curl, p + ivec2(1, 0), 0).x) - abs(texelFetch(curl, p - ivec2(1, 0), 0).x), abs(texelFetch(curl, p + ivec2(0, 1), 0).x) - abs(texelFetch(curl, p - ivec2(0, 1), 0).x));
  g /= length(g) + 1e-4;
  o = vec4(clamp(v + vec2(g.y, -g.x) * w * 22.0 * dt, -640.0, 640.0), 0.0, 1.0); }`,
  divergence: `${HEAD}uniform sampler2D vel; out vec4 o;
float vx(ivec2 p) { return wall(p) ? 0.0 : texelFetch(vel, p, 0).x; } float vy(ivec2 p) { return wall(p) ? 0.0 : texelFetch(vel, p, 0).y; }
void main() { ivec2 p = ivec2(gl_FragCoord.xy); o = vec4(wall(p) ? 0.0 : -0.5 * (vx(p + ivec2(1, 0)) - vx(p - ivec2(1, 0)) + vy(p + ivec2(0, 1)) - vy(p - ivec2(0, 1))), 0.0, 0.0, 1.0); }`,
  pressure: `${HEAD}uniform sampler2D press, diverge; out vec4 o;
float at(ivec2 p, float own) { return wall(p) ? own : texelFetch(press, p, 0).x; }
void main() { ivec2 p = ivec2(gl_FragCoord.xy); if (wall(p)) { o = vec4(0.0); return; } float c = texelFetch(press, p, 0).x;
  o = vec4((texelFetch(diverge, p, 0).x + at(p + ivec2(1, 0), c) + at(p - ivec2(1, 0), c) + at(p + ivec2(0, 1), c) + at(p - ivec2(0, 1), c)) * 0.25, 0.0, 0.0, 1.0); }`,
  project: `${HEAD}uniform sampler2D vel, press; out vec4 o;
float at(ivec2 p, float own) { return wall(p) ? own : texelFetch(press, p, 0).x; }
void main() { ivec2 p = ivec2(gl_FragCoord.xy); if (wall(p)) { o = vec4(0.0); return; } float c = texelFetch(press, p, 0).x;
  o = vec4(texelFetch(vel, p, 0).xy - 0.5 * vec2(at(p + ivec2(1, 0), c) - at(p - ivec2(1, 0), c), at(p + ivec2(0, 1), c) - at(p - ivec2(0, 1), c)), 0.0, 1.0); }`,
  /** 실어 나르기. what 0: 흐름, 1: 방귀(위험이 끝난 칸은 빨리 옅어진다). */
  carry: `${HEAD}uniform sampler2D vel, src; uniform float dt; uniform int what; out vec4 o;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); if (wall(p)) { o = vec4(0.0); return; }
  vec2 from = gl_FragCoord.xy - texelFetch(vel, p, 0).xy * dt;
  if (wall(ivec2(floor(from)))) from = gl_FragCoord.xy;
  vec4 v = texture(src, from / vec2(${GRID_W}.0, ${GRID_H}.0));
  if (what == 0) { o = v * exp(-1.5 * dt); return; }
  float den = v.x + v.z;
  o = v * exp(-(texelFetch(cells, p / N, 0).y > 0.5 ? 0.25 : den > 0.35 ? 7.0 : 3.0) * dt); o.w = nearHue(src, from); }`,
  /** 도트로 찍기. 한 점이 화면의 도트 하나다. */
  dots: `${HEAD}uniform sampler2D src; uniform vec2 size; uniform float cellH, time; uniform vec3 fart[${GAS_TABLE.length * 4}], poop[4]; out vec4 o;
const float FULL[${GAS_LOOK.length}] = float[${GAS_LOOK.length}](${GAS_LOOK.map(({ full }) => `${full}.0`).join(', ')});
const int LOOK[${GAS_LOOK.length}] = int[${GAS_LOOK.length}](${GAS_LOOK.map(({ look }) => look).join(', ')});
const vec2 PX = 1.0 / vec2(${GRID_W}.0, ${GRID_H}.0);
bool calm(ivec2 c) { return c.x < 0 || c.y < 0 || c.x >= BOARD.x || c.y >= BOARD.y || texelFetch(cells, c, 0).y < 0.5; }
/** 도트 하나의 짙기(q)와 결의 단(tone). chunk 면 네 점씩 뭉쳐 한 네모의 가운데를 읽는다. 찍지 않을 도트면 거짓이다. */
bool look(ivec2 d, bool chunk, out float q, out int tone) {
  q = 0.0; tone = 1;
  if (d.x < 0 || d.y < 0 || d.x >= int(size.x) || d.y >= int(size.y)) return false;
  vec2 p = (vec2(d) + 0.5) / vec2(32.0, cellH), uv = (chunk ? vec2((d & ivec2(~3)) + 2) / vec2(32.0, cellH) : p) / vec2(BOARD);
  ivec2 c = ivec2(floor(p));
  vec4 state = texelFetch(cells, c, 0), v = texture(src, uv);
  float den = v.x + v.z;
  if (state.x > 0.5) return false;
  bool hot = state.y > 0.5;
  if (!hot && den < 0.06) return false;
  q = den * (1.0 + 0.12 * sin(p.x * 2.3 + time * 0.9) * sin(p.y * 2.9 - time * 0.7) + 0.08 * sin((p.x + p.y) * 4.1 + time * 1.3));
  if (hot) {
    // 위험한 칸은 늘 꽉 차 보인다. 가장자리 두세 점만 일렁인다.
    vec2 l = vec2(d) - vec2(c) * vec2(32.0, cellH);
    float edge = 99.0;
    if (calm(c - ivec2(1, 0))) edge = min(edge, l.x);
    if (calm(c + ivec2(1, 0))) edge = min(edge, 31.0 - l.x);
    if (calm(c - ivec2(0, 1))) edge = min(edge, l.y);
    if (calm(c + ivec2(0, 1))) edge = min(edge, cellH - 1.0 - l.y);
    float age = state.y > 1.5 && state.y < 2.5 ? texelFetch(flows, c, 0).w : state.z;
    if (edge + 1.4 * sin(float(d.x + d.y) * 0.5 + time * 9.0) > 1.6) q = max(q, 0.6 * min(1.0, age * 12.0));
  } else q = min(q, 0.32); // 위험이 끝난 방귀는 늘 옅다.
  if (q < 0.16 || (q < 0.22 && !chunk && ((d.x + d.y) & 1) == 1)) return false;
  // 왼쪽 위에서 빛이 드는 것처럼 뭉게뭉게한 결을 더한다.
  vec4 a = texture(src, uv - PX * 1.5), b = texture(src, uv + PX * 1.5);
  float light = clamp((b.x + b.z - a.x - a.z) * 1.6, -0.5, 0.5);
  float m = v.y / max(0.12, den) + light;
  tone = m > 0.42 ? 0 : m > -0.12 ? 1 : m > -0.6 ? 2 : 3;
  return true;
}
void main() {
  ivec2 d = ivec2(int(gl_FragCoord.x), int(size.y - gl_FragCoord.y));
  vec2 p = (vec2(d) + 0.5) / vec2(32.0, cellH), uv = p / vec2(BOARD);
  vec4 state = texelFetch(cells, ivec2(floor(p)), 0), v = texture(src, uv);
  float den = v.x + v.z, q; int tone;
  bool brown = den > 0.02 ? v.z / den > (((d.x + d.y) & 1) == 1 ? 0.42 : 0.58) : state.y > 1.5 && state.y < 2.5;
  int hue = int((den > 0.05 ? nearHue(src, uv / PX) : hueAt(p, time)) + 0.5), kind = brown ? 0 : LOOK[hue];
  if (!look(d, kind == ${CHUNK}, q, tone)) discard;
  float alpha = (q < 0.33 ? 92.0 : q < 0.56 ? 158.0 : brown ? 214.0 : FULL[hue]) / 255.0;
  vec3 color = brown ? poop[tone] : fart[hue * 4 + tone];
  if (kind == ${CEL}) {
    // 셀화의 선: 덩이의 가장자리는 진한 파랑, 그늘의 가장자리는 옅은 파랑 색연필. gasCpu.ts 의 outline 과 같은 셈이다.
    alpha = (q < 0.33 ? ${CEL_LOOK.thin}.0 : ${CEL_LOOK.thick}.0) / 255.0;
    float n; int right = tone, down = tone, none;
    bool open = !look(d + ivec2(1, 0), false, n, right) || !look(d + ivec2(0, 1), false, n, down) || !look(d - ivec2(1, 0), false, n, none) || !look(d - ivec2(0, 1), false, n, none);
    if (open) { color = vec3(${CEL_LOOK.rim.join('.0, ')}.0) / 255.0; alpha = 1.0; }
    else if (((right < 2) != (tone < 2) || (down < 2) != (tone < 2)) && (d.x + d.y) % 3 != 0) { color = vec3(${CEL_LOOK.fold.join('.0, ')}.0) / 255.0; alpha = 1.0; }
  }
  o = vec4(color * alpha, alpha);
}`,
} as const;
type PassName = keyof typeof PASSES;

const tones = (list: readonly (readonly number[])[]): Float32Array => new Float32Array(list.flat().map((v) => v / 255));
const FART = tones(GAS_TABLE.flat()), POOP = tones(POOP_TONES);

export class GpuGas implements CrazyGas {
  readonly kind = 'gpu';
  /** 그래픽 장치가 끊겼는지. 끊기면 부르는 쪽이 CPU 로 바꾼다. */
  lost = false;
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly passes = {} as Record<PassName, GlPass>;
  private readonly field = crazyGasField();
  private readonly cells: WebGLTexture;
  private readonly flows: WebGLTexture;
  private readonly hues: WebGLTexture;
  private vel: [GlLayer, GlLayer];
  private gas: [GlLayer, GlLayer];
  private press: [GlLayer, GlLayer];
  private readonly spin: GlLayer;
  private readonly diverge: GlLayer;
  /** 지금 맵의 크기. 그림판은 가장 큰 맵에 맞춰 두고 이만큼만 센다. */
  private size: CrazySize = { w: CRAZY_W, h: CRAZY_H };
  private time = 0;

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas; this.gl = gl;
    canvas.addEventListener('webglcontextlost', this.onLost);
    for (const name of Object.keys(PASSES) as PassName[]) this.passes[name] = glPass(gl, PASSES[name]);
    const layer = (format: number, linear: boolean) => glLayer(gl, format, GRID_W, GRID_H, linear), pair = (format: number, linear: boolean): [GlLayer, GlLayer] => [layer(format, linear), layer(format, linear)];
    this.vel = pair(gl.RG16F, true); this.gas = pair(gl.RGBA16F, true); this.press = pair(gl.R16F, false);
    this.spin = layer(gl.R16F, false); this.diverge = layer(gl.R16F, false);
    this.cells = this.board(gl.RGBA32F); this.flows = this.board(gl.RGBA32F); this.hues = this.board(gl.R32F);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** 이 PC 에서 쓸 수 없으면 null. */
  static create(): GpuGas | null {
    const canvas = document.createElement('canvas'), gl = openGl(canvas);
    if (!gl) return null;
    try { return new GpuGas(canvas, gl); } catch (error) {
      console.warn('[crazy-arcade] 방귀 유체를 CPU 로 계산합니다:', error);
      closeGl(gl);
      return null;
    }
  }

  private readonly onLost = (event: Event) => { event.preventDefault(); this.lost = true; };

  /** 칸마다의 값을 올리는 작은 그림. */
  private board(format: number): WebGLTexture {
    const texture = glTexture(this.gl, false);
    this.gl.texStorage2D(this.gl.TEXTURE_2D, 1, format, CRAZY_W, CRAZY_H);
    return texture;
  }

  /** 한 번 훑는다. inputs 는 셰이더의 그림 이름과 그 그림. */
  private run(name: PassName, target: GlLayer | null, inputs: Record<string, WebGLTexture>, set?: (pass: GlPass) => void): void {
    const { gl } = this, pass = this.passes[name];
    gl.useProgram(pass.program);
    let unit = 0;
    for (const [key, texture] of Object.entries({ cells: this.cells, flows: this.flows, hues: this.hues, ...inputs })) {
      const at = pass.at(key);
      if (!at) continue;
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, texture); gl.uniform1i(at, unit++);
    }
    set?.(pass);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.buffer ?? null);
    gl.viewport(0, 0, target ? this.size.w * N : this.canvas.width, target ? this.size.h * N : this.canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private blend(on: boolean): void { if (on) this.gl.enable(this.gl.BLEND); else this.gl.disable(this.gl.BLEND); }

  step(dt: number, match: CrazyMatch, hues?: readonly number[]): void {
    if (this.lost) return;
    const { gl, spin, diverge } = this;
    this.time += dt;
    const clock = (pass: GlPass) => { gl.uniform1f(pass.at('frames'), dt * 60); gl.uniform1f(pass.at('time'), this.time); };
    readGasField(match, this.field, hues);
    this.size = { w: match.w, h: match.h };
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.cells); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CRAZY_W, CRAZY_H, gl.RGBA, gl.FLOAT, this.field.state);
    gl.bindTexture(gl.TEXTURE_2D, this.flows); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CRAZY_W, CRAZY_H, gl.RGBA, gl.FLOAT, this.field.flow);
    gl.bindTexture(gl.TEXTURE_2D, this.hues); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CRAZY_W, CRAZY_H, gl.RED, gl.FLOAT, this.field.hue);
    this.blend(true);
    this.run('push', this.vel[0], {}, clock);
    this.blend(false);
    this.run('curl', spin, { vel: this.vel[0].texture });
    this.run('swirl', this.vel[1], { vel: this.vel[0].texture, curl: spin.texture }, (pass) => gl.uniform1f(pass.at('dt'), dt));
    this.vel.reverse();
    this.run('divergence', diverge, { vel: this.vel[0].texture });
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.press[0].buffer); gl.clear(gl.COLOR_BUFFER_BIT);
    for (let round = 0; round < PRESSURE_ROUNDS; round++) { this.run('pressure', this.press[1], { press: this.press[0].texture, diverge: diverge.texture }); this.press.reverse(); }
    this.run('project', this.vel[1], { vel: this.vel[0].texture, press: this.press[0].texture });
    this.vel.reverse();
    const carry = (what: number) => (pass: GlPass) => { gl.uniform1f(pass.at('dt'), dt); gl.uniform1i(pass.at('what'), what); };
    this.run('carry', this.gas[1], { vel: this.vel[0].texture, src: this.gas[0].texture }, carry(1));
    this.gas.reverse();
    this.run('carry', this.vel[1], { vel: this.vel[0].texture, src: this.vel[0].texture }, carry(0));
    this.vel.reverse();
    this.run('fill', this.gas[1], { src: this.gas[0].texture }, clock);
    this.gas.reverse();
  }

  draw(g: CanvasRenderingContext2D, x: number, y: number, cellH: number): void {
    if (this.lost) return;
    const { gl, canvas, size } = this, w = size.w * 32, h = size.h * cellH;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clear(gl.COLOR_BUFFER_BIT);
    this.run('dots', null, { src: this.gas[0].texture }, (pass) => {
      gl.uniform2f(pass.at('size'), w, h); gl.uniform1f(pass.at('cellH'), cellH); gl.uniform1f(pass.at('time'), this.time);
      gl.uniform3fv(pass.at('fart'), FART); gl.uniform3fv(pass.at('poop'), POOP);
    });
    g.drawImage(canvas, x, y);
  }

  reset(): void {
    const { gl } = this;
    for (const { buffer } of [...this.vel, ...this.gas]) { gl.bindFramebuffer(gl.FRAMEBUFFER, buffer); gl.clear(gl.COLOR_BUFFER_BIT); }
  }

  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    closeGl(this.gl);
  }
}

/** 그래픽카드로 흘리다가, 도중에 장치가 끊기면 CPU 로 이어 간다. */
class SteadyGas implements CrazyGas {
  private inner: GpuGas | CpuGas;
  constructor(inner: GpuGas) { this.inner = inner; }
  get kind() { return this.inner.kind; }
  step(dt: number, match: CrazyMatch, hues?: readonly number[]): void {
    if (this.inner.kind === 'gpu' && this.inner.lost) { this.inner.dispose(); this.inner = new CpuGas(); }
    this.inner.step(dt, match, hues);
  }
  draw(g: CanvasRenderingContext2D, x: number, y: number, cellH: number): void { this.inner.draw(g, x, y, cellH); }
  reset(): void { this.inner.reset(); }
  dispose(): void { this.inner.dispose(); }
}

export function createCrazyGas(): CrazyGas {
  const gpu = GpuGas.create();
  return gpu ? new SteadyGas(gpu) : new CpuGas();
}
