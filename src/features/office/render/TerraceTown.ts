/**
 * 테라스 앞 골목의 건물들 — 와우산로23길의 길 건너 줄(로드뷰로 본 그대로)과 우리 건물 양옆의 이웃.
 * 하늘 · 먼 도시는 terraceView 의 360° 그림(무한히 먼 것)이고, 이 골목은 진짜 입체라 줌아웃 · 시점을 돌려도 제 크기와 자리를 지킨다.
 *
 * 축척은 테라스 아래 두 층과 같다: 한 층 1.6칸, 길바닥은 STREET_Y. 테라스는 3층 높이(y = 0)다.
 * 길 건너 줄은 테라스 쪽(-z)을 보고, 이웃은 길(+z)을 본다. 짱주먹밥이 테라스 한가운데 맞은편에 온다.
 * 정면 그림은 한 칸에 10점의 작은 그림판이고, 분 · 날씨가 바뀔 때만 다시 칠한다(창 불빛 · 간판 · 가게 영업 시간).
 * 이웃 가게 이름은 실제가 아니라 골목에 흔한 것으로 지었다(길 건너 줄의 간판만 로드뷰 그대로다).
 */
import { BoxGeometry, BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, NearestFilter } from 'three';
import { officeColor } from './officeColor.ts';
import { STREET_Y } from './TerraceStreet.ts';
import { textPixels } from './terraceView.ts';
import type { TerraceTone } from './terraceSky.js';
import type { WebGLProgramParametersWithUniforms } from 'three';

const PX = 10;
const FLOOR = -STREET_Y / 2;
/** 카메라를 가리는 건물이 빠지거나 돌아오는 데 걸리는 시간(초). 도트가 4×4 차례로 하나씩 빠진다. */
const FADE_SECONDS = 0.45;
const DISSOLVE_GLSL = `uniform float tdFade;
float tdBayer(vec2 p){
 const float m[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
 ivec2 q=ivec2(mod(floor(p),4.));return (m[q.x+q.y*4]+.5)/16.;
}
`;

/**
 * 건물 하나의 재질에 '도트로 녹아 사라지기'를 끼운다. 반투명이 아니라 화면의 점을 4×4 차례대로 버리므로
 * 앞뒤가 꼬이지 않고, 깊이 그림(테라스 빛 · 그림자 계산)도 남은 점끼리 맞는다. fade 는 건물마다 하나다.
 */
function dissolvable(material: MeshBasicMaterial, fade: { value: number }): void {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.tdFade = fade;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${DISSOLVE_GLSL}`)
      .replace('#include <clipping_planes_fragment>', 'if(tdBayer(gl_FragCoord.xy)>=tdFade)discard;\n#include <clipping_planes_fragment>');
  };
  material.customProgramCacheKey = () => 'town-dissolve';
}

export type TownLight = { kind: 'lamp' | 'shop'; x: number; y: number; z: number; hue: string; shop?: { open: [number, number]; sunday?: boolean; neon?: boolean } };
type Shop = { name: string; bg: string; fg: string; open: [number, number]; sunday?: boolean; size?: number; neon?: boolean };
type Lot = {
  dx0: number; dx1: number; floors: number; wall: string; side: 'far' | 'near';
  look: 'brick' | 'stone' | 'plain' | 'concrete' | 'graffiti' | 'zimo' | 'billboard';
  shops: Shop[]; depth?: number; props?: ('tank' | 'ac' | 'hut' | 'garden')[]; seed: number; z?: number;
};

// 길 건너 줄: 왼쪽(+x)부터 — 테라스에서 보면 왼쪽이 그라피티 건물, 가운데가 zimo HAIR(1층 짱주먹밥), 오른쪽이 홍대 SMART.
const FAR: Lot[] = [
  { dx0: 36, dx1: 48, floors: 3, wall: '#c9b9a4', side: 'far', look: 'plain', seed: 1, shops: [{ name: '세탁', bg: '#3c8fd6', fg: '#ffffff', open: [480, 1260] }], props: ['tank'] },
  { dx0: 24, dx1: 36, floors: 3, wall: '#c7c3bc', side: 'far', look: 'graffiti', seed: 2, shops: [{ name: '한식뷔페', bg: '#f0c13c', fg: '#4a2f12', open: [660, 1260] }], props: ['ac'] },
  { dx0: 13, dx1: 21, floors: 8, wall: '#d8c9a8', side: 'far', look: 'plain', seed: 3, shops: [], z: 7, depth: 8, props: ['tank', 'ac'] },
  { dx0: 11, dx1: 24, floors: 5, wall: '#cdb48e', side: 'far', look: 'billboard', seed: 4, shops: [{ name: '스크린야구', bg: '#d8473f', fg: '#ffffff', open: [600, 1500], neon: true }], props: ['ac'] },
  { dx0: -8, dx1: 7, floors: 5, wall: '#5a6070', side: 'far', look: 'zimo', seed: 5, shops: [
    { name: '김家네', bg: '#f3f1ea', fg: '#2b2b33', open: [600, 1290] },
    { name: '짱주먹밥', bg: '#f1e6cf', fg: '#c0392b', open: [690, 1140], sunday: false, size: 9 },
    { name: 'つける', bg: '#d8d2c4', fg: '#2b2b33', open: [690, 1290] },
  ], props: ['tank', 'ac', 'ac'] },
  { dx0: -26, dx1: -8, floors: 4, wall: '#a9a6a0', side: 'far', look: 'stone', seed: 6, shops: [
    { name: '홍대 SMART', bg: '#f3f1ea', fg: '#2f62c5', open: [540, 1260] },
    { name: '홍대실가게', bg: '#2f62c5', fg: '#ffffff', open: [600, 1320] },
    { name: '복권', bg: '#d33a32', fg: '#f2c33a', open: [540, 1260] },
  ], props: ['hut'] },
  { dx0: -40, dx1: -26, floors: 4, wall: '#b79380', side: 'far', look: 'brick', seed: 7, shops: [{ name: 'PC방', bg: '#2a2140', fg: '#7df0ff', open: [0, 1440], neon: true }], props: ['tank', 'garden'] },
  { dx0: -54, dx1: -40, floors: 3, wall: '#cfc4b6', side: 'far', look: 'concrete', seed: 8, shops: [{ name: '꽃집', bg: '#f6e7ee', fg: '#c2437a', open: [600, 1200] }], props: ['ac'] },
];
// 우리 건물(MK크리에이티브) 양옆의 이웃. ox0 · ox1 은 우리 건물의 양 끝에서 잰다.
const NEAR_RIGHT: Lot[] = [
  { dx0: 0, dx1: 11, floors: 4, wall: '#b06a52', side: 'near', look: 'brick', seed: 11, shops: [{ name: '카페', bg: '#3b2a22', fg: '#ffd9a0', open: [600, 1320] }], props: ['garden', 'tank'] },
  { dx0: 11, dx1: 21, floors: 3, wall: '#e2ddd3', side: 'near', look: 'plain', seed: 12, shops: [{ name: '코인노래방', bg: '#2b1d3f', fg: '#ff7fd0', open: [0, 1440], neon: true }], props: ['ac'] },
  { dx0: 21, dx1: 33, floors: 5, wall: '#9ea8b2', side: 'near', look: 'stone', seed: 13, shops: [{ name: '편의점', bg: '#e9f3ea', fg: '#2f8a4c', open: [0, 1440] }], props: ['tank', 'hut'] },
];
const NEAR_LEFT: Lot[] = [
  { dx0: -11, dx1: 0, floors: 4, wall: '#d4c6b2', side: 'near', look: 'plain', seed: 14, shops: [{ name: '네일', bg: '#f7e1e8', fg: '#c2437a', open: [660, 1260] }], props: ['ac', 'garden'] },
  { dx0: -22, dx1: -11, floors: 3, wall: '#a8a39e', side: 'near', look: 'concrete', seed: 15, shops: [{ name: '분식', bg: '#ffcf3a', fg: '#a3261b', open: [600, 1290] }], props: ['tank'] },
  { dx0: -34, dx1: -22, floors: 5, wall: '#c48a6c', side: 'near', look: 'brick', seed: 16, shops: [{ name: '고깃집', bg: '#7a1f1a', fg: '#ffe2a0', open: [960, 1440], neon: true }], props: ['ac', 'tank'] },
];

function hash(a: number, b: number, c: number, d = 0): number {
  let h = Math.imul(a + 0x9e37, 0x85ebca6b) ^ Math.imul(b + 0x27d4, 0xc2b2ae35) ^ Math.imul(c + 0x1656, 0x27d4eb2d) ^ Math.imul(d + 0x7f4a, 0x165667b1);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

type Paint = { tone: TerraceTone; minutes: number; lights: number; sunday: boolean };
type Built = { lot: Lot; ctx: CanvasRenderingContext2D; map: CanvasTexture; mesh: Mesh; side: MeshBasicMaterial; top: CanvasRenderingContext2D; topMap: CanvasTexture; group: Group; x0: number; x1: number; front: number; fade: { value: number } };

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w); c.height = Math.max(1, h);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const map = new CanvasTexture(c);
  map.minFilter = map.magFilter = NearestFilter; map.generateMipmaps = false;
  return { ctx, map };
}

function open(shop: Shop, p: Paint): boolean {
  if (shop.sunday === false && p.sunday) return false;
  const m = p.minutes;
  return shop.open[1] > 1440 ? m >= shop.open[0] || m < shop.open[1] - 1440 : m >= shop.open[0] && m < shop.open[1];
}

/** 정면 한 장: 벽 재질 · 위층 창(밤에 몇 개씩 켜지고 꺼진다) · 1층 가게와 간판. */
function paintFacade(c: CanvasRenderingContext2D, lot: Lot, p: Paint): void {
  const { tone } = p, W = c.canvas.width, H = c.canvas.height, fh = FLOOR * PX;
  const n = tone.n, tint = (h: string, a = 0.62) => tone.tint(h, a);
  const r = (x: number, y: number, w: number, h: number, col: string) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const glow = (x: number, y: number, rad: number, col: string, a: number) => {
    if (a <= 0.01) return;
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, col); g.addColorStop(1, col.slice(0, 7) + '00');
    c.globalAlpha = a; c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2); c.globalAlpha = 1;
  };
  const write = (text: string, x: number, y: number, size: number, col: string, vertical = false) => {
    const t = textPixels(text, size, vertical);
    c.fillStyle = col;
    for (let k = 0; k < t.pts.length; k += 2) c.fillRect(Math.round(x + t.pts[k]), Math.round(y + t.pts[k + 1]), 1, 1);
    return t;
  };
  const slot = (f: number, k: number) => { const h = hash(lot.seed, f, k); return hash(lot.seed, f, k, Math.floor((p.minutes + h * 47) / 47)); };
  const lit = (f: number, k: number) => slot(f, k) < p.lights;
  const warm = (f: number, k: number) => { const h = hash(lot.seed + 50, f, k); return h < 0.55 ? '#ffcf8a' : h < 0.86 ? '#f4ecd8' : '#9fc0ff'; };
  const nightOn = Math.min(1, n * 1.4);

  // 벽
  r(0, 0, W, H, tint(lot.wall));
  if (lot.look === 'brick') for (let y = 2; y < H; y += 3) r(0, y, W, 1, tint(shade(lot.wall, -18)));
  if (lot.look === 'stone') { for (let x = 0; x < W; x += 30) r(x, 0, 1, H, tint(shade(lot.wall, -16))); for (let y = 0; y < H; y += Math.round(fh)) r(0, y, W, 1, tint(shade(lot.wall, -16))); }
  if (lot.look === 'concrete') { for (let x = 0; x < W; x += 20) r(x, 0, 1, H, tint(shade(lot.wall, -12))); for (let x = 5; x < W; x += 10) for (let y = 4; y < H; y += 8) r(x, y, 1, 1, tint(shade(lot.wall, -30))); }
  if (lot.look === 'graffiti') {
    const cols = ['#e2577d', '#4aa3d8', '#f0c445', '#7a5cc8', '#5cc98a'];
    for (let k = 0; k < 40; k++) r(hash(lot.seed, k, 1) * (W - 12), H - fh * 1.05 - hash(lot.seed, k, 2) * fh * 1.7, 3 + hash(lot.seed, k, 3) * 10, 2 + hash(lot.seed, k, 4) * 3, tint(cols[k % cols.length], 0.5));
  }
  // 위층
  if (lot.look === 'zimo') {
    // 5층 파란 유리벽 · 4층 흰 띠(zimo HAIR, 주황 · 노랑 곡선) · 2~3층 큰 유리창
    const y5 = 0, y4 = fh, y2 = fh * 2;
    for (let x = 0; x < W; x += 16) for (let k = 0; k < 2; k++) {
      const on = lit(4, x * 2 + k);
      r(x + 1 + k * 7, y5 + 3, 6, fh - 5, on ? mix(tint('#6f93bd'), '#cfe6ff', nightOn * 0.8) : tint('#6f93bd'));
    }
    for (let x = 0; x < W; x += 16) r(x, y5, 1, fh, tint('#4a5060'));
    r(W - 46, y5 + 3, 40, 9, tint('#f1eff4', 0.4)); write('PILATES', W - 44, y5 + 4, 7, '#7b55c9');
    r(0, y4, W, fh - 1, mix(tint('#e3e6ea', 0.55), '#fff3dc', nightOn * 0.85));
    for (let i = 0; i < 42; i++) {
      const t = i / 41;
      r(6 + i, y4 + 12 - Math.sin(t * Math.PI) * 6, 1, 1, '#f2cf3d');
      r(W - 50 + i, y4 + 12 - Math.sin(t * Math.PI) * 6, 1, 2, '#f08a3c');
    }
    write('zimo HAIR', W / 2 - 24, y4 + 4, 8, '#3a3a44');
    glow(W / 2, y4 + 8, 70, '#fff0d0', nightOn * 0.35);
    for (let f = 0; f < 2; f++) for (let k = 0; k * 22 < W; k++) {
      const x = k * 22, y = y2 + f * fh;
      r(x, y, 22, 2, tint('#3b3e48')); r(x, y, 2, fh, tint('#3b3e48'));
      r(x + 2, y + 2, 20, fh - 2, lit(f + 1, k) ? mix(tint('#4f6f99'), warm(f + 1, k), 0.25 + nightOn * 0.75) : mix(tint('#4f6f99'), tint('#9db4cc'), 0.2));
    }
  } else if (lot.look === 'billboard') {
    const bw = Math.round(W * 0.58), top = 4, bottom = H - fh - 4;
    r(4, top, bw, bottom - top, mix(tint('#efe6e8', 0.45), '#fff7f2', nightOn * 0.7));
    r(4, top, bw, (bottom - top) * 0.55, mix(tint('#e8b9c4', 0.45), '#ffd2dc', nightOn * 0.7));
    const cx = 4 + bw * 0.34, cy = top + 12;
    c.fillStyle = tint('#8a6f78', 0.4);
    c.beginPath(); c.arc(cx, cy, 7, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.moveTo(cx - 14, bottom); c.lineTo(cx - 6, cy + 8); c.lineTo(cx + 6, cy + 8); c.lineTo(cx + 14, bottom); c.fill();
    for (let k = 0; k < 4; k++) r(4 + bw * 0.62, top + 10 + k * 6, bw * 0.3 - (k % 2) * 6, 2, tint('#5b4a7a', 0.4));
    // 광고판 아래의 조명등 넷
    for (let k = 0; k < 4; k++) { r(8 + k * bw / 4, bottom + 1, 4, 2, tint('#3a3a44')); glow(10 + k * bw / 4, bottom - 6, 18, '#fff3d8', nightOn * 0.5); }
    for (let f = 1; f < lot.floors; f++) for (let k = 0; bw + 10 + k * 14 + 8 < W; k++) {
      const y = H - (f + 1) * fh + 4;
      r(bw + 10 + k * 14, y, 8, fh - 7, lit(f, k) ? mix(tint('#4b5368'), warm(f, k), 0.3 + nightOn * 0.7) : tint('#4b5368'));
    }
  } else {
    for (let f = 1; f < lot.floors; f++) for (let k = 0; 5 + k * 15 + 9 < W; k++) {
      const x = 5 + k * 15, y = H - (f + 1) * fh + 4;
      const on = lit(f, k);
      r(x - 1, y - 1, 11, fh - 5, tint(shade(lot.wall, -28)));
      r(x, y, 9, fh - 7, on ? mix(tint('#4b5368'), warm(f, k), 0.3 + nightOn * 0.7) : mix(tint('#4b5368'), tint('#9db4cc'), 0.15));
      if (!on && hash(lot.seed, f, k, 9) < 0.3) r(x, y, 9, 3, tint('#d9d2c2'));            // 블라인드
      if (hash(lot.seed, f, k, 7) < 0.18) r(x - 1, y + fh - 8, 11, 2, tint('#6d6f78'));       // 실외기 받침
    }
  }
  // 1층: 가게들
  const g0 = H - fh, shops = lot.shops.length ? lot.shops : [];
  r(0, g0, W, fh, tint('#2e3039'));
  const each = shops.length ? W / shops.length : W;
  shops.forEach((shop, i) => {
    const x = i * each, on = open(shop, p);
    const inside = on ? mix(tint('#55606f'), '#ffe2b0', 0.2 + nightOn * 0.7) : tint('#3a3f4a');
    r(x + 2, g0 + 8, each - 4, fh - 8, inside);
    if (on) for (let k = 4; k < each - 6; k += 9) r(x + k, g0 + fh - 5, 5, 4, tint('#6b5a4a'));     // 안쪽 진열대
    r(x + each / 2 - 1, g0 + 8, 2, fh - 8, tint('#2a2c35'));
    const size = shop.size ?? 8;
    const t = textPixels(shop.name, size, false);
    const sw = Math.min(each - 4, t.w + 6), sx = x + (each - sw) / 2;
    const signLit = on ? Math.max(0.25, nightOn) : 0;
    r(sx, g0 + 1, sw, 8, signLit ? mix(tint(shop.bg, 0.4), shop.bg, signLit) : tint(shop.bg, 0.7));
    write(shop.name, sx + (sw - t.w) / 2, g0 + 1, size, signLit ? shop.fg : tint(shop.fg, 0.7));
    if (signLit) glow(sx + sw / 2, g0 + 5, shop.neon ? 34 : 24, shop.neon ? shop.fg : '#fff1d6', nightOn * (shop.neon ? 0.55 : 0.35));
    if (on) glow(x + each / 2, H, 26, '#ffd9a0', nightOn * 0.4);
  });
  if (tone.wet) { c.globalAlpha = 0.18; r(0, 0, W, H, '#1c2733'); c.globalAlpha = 1; }
}

/** 옥상 바닥: 초록 방수 페인트나 회색 콘크리트, 이음매 · 얼룩 · 배수구, 가장자리 턱. 밤에는 계단실 문등이 둘레를 비춘다. */
function paintTop(c: CanvasRenderingContext2D, lot: Lot, p: Paint): void {
  const { tone } = p, W = c.canvas.width, H = c.canvas.height, tint = (h: string) => tone.tint(h, 0.62);
  const r = (x: number, y: number, w: number, h: number, col: string) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const green = lot.seed % 3 !== 0, base = green ? '#5f8f6d' : '#9a9da3';
  r(0, 0, W, H, tint(base));
  for (let y = 0; y < H; y += 12) r(0, y, W, 1, tint(shade(base, -10)));
  for (let x = 0; x < W; x += 18) r(x, 0, 1, H, tint(shade(base, -10)));
  for (let k = 0; k < (W * H) / 120; k++) r(hash(lot.seed, k, 3) * W, hash(lot.seed, k, 4) * H, 2 + hash(lot.seed, k, 5) * 5, 1 + hash(lot.seed, k, 6) * 2, tint(shade(base, hash(lot.seed, k, 7) < 0.5 ? -16 : 12)));
  r(0, 0, W, 2, tint('#c9c4b9')); r(0, H - 2, W, 2, tint('#c9c4b9')); r(0, 0, 2, H, tint('#c9c4b9')); r(W - 2, 0, 2, H, tint('#c9c4b9'));
  r(W - 8, H - 6, 4, 3, tint('#3d4a44'));
  if (tone.snow) { c.globalAlpha = 0.85; r(0, 0, W, H, '#e3ecf2'); c.globalAlpha = 1; }
  else if (tone.wet) {
    c.globalAlpha = 0.22; r(0, 0, W, H, '#1f2c38'); c.globalAlpha = 1;
    // 물웅덩이: 바닥보다 어둡게 고인 자리(비친 불빛은 바깥의 빛이 그린다).
    for (let k = 0; k < 5; k++) { const x = hash(lot.seed, k, 8) * (W - 18), y = hash(lot.seed, k, 9) * (H - 7); c.globalAlpha = 0.34; r(x + 2, y, 14, 6, '#141d26'); r(x, y + 2, 18, 2, '#141d26'); c.globalAlpha = 1; }
  }
  if (tone.n > 0.2) {
    const g = c.createRadialGradient(W * 0.3, H * 0.45, 0, W * 0.3, H * 0.45, 26);
    g.addColorStop(0, '#ffd99a'); g.addColorStop(1, '#ffd99a00');
    c.globalAlpha = Math.min(1, tone.n) * 0.45; c.fillStyle = g; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
  }
}

function shade(hex: string, by: number): string {
  const v = parseInt(hex.slice(1, 7), 16), f = (s: number) => Math.max(0, Math.min(255, ((v >> s) & 255) + by));
  return '#' + ((1 << 24) + (f(16) << 16) + (f(8) << 8) + f(0)).toString(16).slice(1);
}
function mix(a: string, b: string, t: number): string {
  const x = parseInt(a.slice(1, 7), 16), y = parseInt(b.slice(1, 7), 16), k = Math.max(0, Math.min(1, t));
  const l = (s: number) => Math.round(((x >> s) & 255) * (1 - k) + ((y >> s) & 255) * k);
  return '#' + ((1 << 24) + (l(16) << 16) + (l(8) << 8) + l(0)).toString(16).slice(1);
}

export class TerraceTown {
  readonly group = new Group();
  private readonly unit = new BoxGeometry(1, 1, 1);
  private built: Built[] = [];
  /** 소품의 재질 — 건물마다 따로(녹아 사라지는 정도가 건물마다 달라서). 열쇠는 '<건물>|<색>'. */
  private props = new Map<string, { hex: string; mat: MeshBasicMaterial }>();
  private lastCull = -1;
  private wires: { line: Line; material: LineBasicMaterial }[] = [];
  private lamps: MeshBasicMaterial[] = [];
  private spots: TownLight[] = [];

  /** 밤에 둘레를 비추는 자리(세계 좌표): 전봇대의 가로등과 1층 가게 앞. 가게가 문을 열었는지는 OfficeTerrace 가 시각으로 본다. */
  lightSpots(): readonly TownLight[] { return this.spots; }
  /** 스스로 빛나는 재질(등) — 바깥의 빛을 받지 않는다. */
  glowing(): readonly MeshBasicMaterial[] { return this.lamps; }

  /**
   * 골목을 테라스에 맞춰 세운다. cx: 테라스 가운데의 x, farZ: 길 건너 건물의 정면, nearZ: 우리 쪽 건물의 정면,
   * ox0 · ox1: 우리 건물의 양 끝 x(이웃은 그 바깥에 붙는다).
   */
  place(cx: number, farZ: number, nearZ: number, ox0: number, ox1: number): void {
    this.clear();
    const lots: [Lot, number, number][] = [
      ...FAR.map((lot) => [lot, cx + lot.dx0, cx + lot.dx1] as [Lot, number, number]),
      ...NEAR_RIGHT.map((lot) => [lot, ox1 + lot.dx0, ox1 + lot.dx1] as [Lot, number, number]),
      ...NEAR_LEFT.map((lot) => [lot, ox0 + lot.dx0, ox0 + lot.dx1] as [Lot, number, number]),
    ];
    for (const [lot, x0, x1] of lots) {
      const w = x1 - x0, h = lot.floors * FLOOR, d = lot.depth ?? (lot.side === 'far' ? 9 : 14);
      const { ctx, map } = canvas(Math.round(w * PX), Math.round(h * PX));
      const front = new MeshBasicMaterial({ map });
      const side = new MeshBasicMaterial({ color: officeColor(shade(lot.wall, -22)) });
      const roofCanvas = canvas(Math.round(w * 6), Math.round(d * 6));
      const roof = new MeshBasicMaterial({ map: roofCanvas.map });
      const fade = { value: 1 }, owner = String(lot.seed);
      for (const m of [front, side, roof]) dissolvable(m, fade);
      // 면의 순서: +x, -x, 위, 아래, +z, -z. 길 건너 줄은 -z 가, 우리 쪽 이웃은 +z 가 정면이다.
      const mats = lot.side === 'far' ? [side, side, roof, side, side, front] : [side, side, roof, side, front, side];
      const mesh = new Mesh(this.unit, mats);
      const z0 = lot.side === 'far' ? farZ + (lot.z ?? 0) : nearZ - d;
      mesh.scale.set(w, h, d);
      mesh.position.set((x0 + x1) / 2, STREET_Y + h / 2, z0 + d / 2);
      const group = new Group();
      group.add(mesh);
      this.group.add(group);
      this.built.push({ lot, ctx, map, mesh, side, top: roofCanvas.ctx, topMap: roofCanvas.map, group, x0, x1, front: lot.side === 'far' ? z0 : nearZ, fade });
      // 1층 가게마다 문 앞 보도에 불빛 하나(네온 간판이면 글자 빛깔, 아니면 가게 안의 따뜻한 빛).
      lot.shops.forEach((shop, i) => {
        this.spots.push({
          kind: 'shop', x: x0 + ((i + 0.5) * w) / lot.shops.length, y: STREET_Y + 1.2, z: lot.side === 'far' ? z0 - 1 : nearZ + 1,
          hue: shop.neon ? shop.fg : mix(shop.bg, '#ffd9a0', 0.6), shop: { open: shop.open, sunday: shop.sunday, neon: shop.neon },
        });
      });
      // 옥상: 난간 턱 · 물탱크 · 실외기 · 계단실 · 스티로폼 텃밭
      const top = STREET_Y + h, put = (px: number, py: number, pz: number, bw: number, bh: number, bd: number, color: string) => {
        const m = new Mesh(this.unit, this.prop(color, owner, fade)); m.scale.set(bw, bh, bd); m.position.set(px, top + py + bh / 2, pz); group.add(m);
      };
      put((x0 + x1) / 2, 0, lot.side === 'far' ? z0 + 0.1 : z0 + d - 0.1, w, 0.3, 0.2, '#c9c4b9');
      (lot.props ?? []).forEach((kind, i) => {
        const px = x0 + 2 + ((i * 4.3 + lot.seed * 1.7) % Math.max(1, w - 4)), pz = z0 + d * (0.45 + 0.15 * (i % 2));
        if (kind === 'tank') { put(px, 0, pz, 1.4, 0.4, 1.4, '#8d9096'); put(px, 0.4, pz, 1.2, 1.2, 1.2, i % 2 ? '#d9ae48' : '#3f77b9'); }
        else if (kind === 'ac') { for (let k = 0; k < 3; k++) put(px + k * 0.95, 0, pz, 0.85, 0.6, 0.45, '#e7e3dc'); }
        else if (kind === 'hut') {
          put(px, 0, pz, 2.6, 1.9, 2.2, '#ddd6c9'); put(px, 1.9, pz, 2.8, 0.12, 2.4, '#b9b2a6');
          const lamp = new MeshBasicMaterial({ color: officeColor('#c9c6bb') }); this.lamps.push(lamp); dissolvable(lamp, fade);
          const door = new Mesh(this.unit, lamp); door.scale.set(0.3, 0.14, 0.08); door.position.set(px - 0.6, top + 1.55, pz + (lot.side === 'far' ? -1.12 : 1.12)); group.add(door);
        }
        else { for (let k = 0; k < 3; k++) { put(px + k * 0.9, 0, pz, 0.8, 0.3, 0.55, '#f2f0ea'); put(px + k * 0.9, 0.3, pz, 0.7, 0.16, 0.45, k % 2 ? '#5e9b55' : '#7aa85a'); } }
      });
    }
    // 길 건너 보도의 전봇대와 늘어진 전선(서울 골목의 그것)
    const poleZ = farZ - 0.7, poles = [-34, -14, 4, 22, 40].map((dx) => cx + dx);
    for (const px of poles) {
      const pole = this.prop('#5a5c66');
      const add = (x: number, y: number, z: number, bw: number, bh: number, bd: number, m: MeshBasicMaterial) => { const o = new Mesh(this.unit, m); o.scale.set(bw, bh, bd); o.position.set(x, y, z); this.group.add(o); };
      add(px, STREET_Y + 3.9, poleZ, 0.22, 7.8, 0.22, pole);
      add(px, STREET_Y + 7.2, poleZ, 1.9, 0.12, 0.12, pole);
      add(px, STREET_Y + 6.6, poleZ, 1.4, 0.1, 0.1, pole);
      add(px - 0.35, STREET_Y + 5.7, poleZ, 0.42, 0.6, 0.42, this.prop('#7d8088'));
      add(px + 0.5, STREET_Y + 4.6, poleZ + 0.4, 0.5, 0.1, 0.8, pole);
      const lamp = new MeshBasicMaterial({ color: officeColor('#c9c6bb') });
      this.lamps.push(lamp);
      add(px + 0.5, STREET_Y + 4.5, poleZ + 0.75, 0.35, 0.12, 0.3, lamp);
      this.spots.push({ kind: 'lamp', x: px + 0.5, y: STREET_Y + 4.3, z: poleZ + 0.75, hue: '#ffd9a0' });
    }
    for (let i = 0; i + 1 < poles.length; i++) for (const [y, sag, dz] of [[7.2, 1.1, -0.8], [7.2, 1.4, 0.8], [6.6, 0.9, 0]] as const) {
      const pts: number[] = [];
      for (let k = 0; k <= 16; k++) { const t = k / 16; pts.push(poles[i] + (poles[i + 1] - poles[i]) * t, STREET_Y + y - sag * 4 * t * (1 - t), poleZ + dz * 0.5); }
      const geometry = new BufferGeometry(); geometry.setAttribute('position', new Float32BufferAttribute(pts, 3));
      const material = new LineBasicMaterial({ color: officeColor('#2c2e36') });
      const line = new Line(geometry, material); this.group.add(line); this.wires.push({ line, material });
    }
    // 길을 건너 우리 건물로 오는 전선 한 가닥
    {
      const pts: number[] = [], from = poles[2], to = cx - 2;
      for (let k = 0; k <= 16; k++) { const t = k / 16; pts.push(from + (to - from) * t, STREET_Y + 7.2 + (3.4 - STREET_Y - 7.2) * t - 1.2 * 4 * t * (1 - t), poleZ + (nearZ - 1.2 - poleZ) * t); }
      const geometry = new BufferGeometry(); geometry.setAttribute('position', new Float32BufferAttribute(pts, 3));
      const material = new LineBasicMaterial({ color: officeColor('#2c2e36') });
      const line = new Line(geometry, material); this.group.add(line); this.wires.push({ line, material });
    }
  }

  /**
   * 줌아웃한 카메라가 건물 뒤(길 건너 줄을 넘어서거나 이웃 건물 뒤)로 가면 그 건물을 치운다 — 미니어처를 위에서 보듯,
   * 카메라와 테라스 사이를 막는 건물만 빠진다. 툭 없어지지 않고 FADE_SECONDS 동안 도트로 녹아 빠지고, 돌아올 때도 같다.
   * now: 초(이어지는 시계), instant: 움직임 최소 — 바로 바뀐다.
   */
  cull(cameraX: number, cameraZ: number, now: number, instant = false): void {
    const dt = this.lastCull < 0 ? FADE_SECONDS : Math.min(0.1, Math.max(0, now - this.lastCull));
    this.lastCull = now;
    const step = instant ? 1 : dt / FADE_SECONDS;
    for (const b of this.built) {
      const inside = cameraX > b.x0 - 4 && cameraX < b.x1 + 4;
      const want = !inside || (b.lot.side === 'far' ? cameraZ < b.front + 0.5 : cameraZ > b.front - 0.5) ? 1 : 0;
      b.fade.value = want ? Math.min(1, b.fade.value + step) : Math.max(0, b.fade.value - step);
      b.group.visible = b.fade.value > 0;
    }
  }

  /** 그림자 지도를 그리는 동안만 모든 건물을 세운다(카메라 때문에 빠진 건물도 그림자는 드리운다). 돌려놓는 함수를 준다. */
  showAll(): () => void {
    const off = this.built.filter((b) => !b.group.visible);
    for (const b of off) b.group.visible = true;
    return () => { for (const b of off) b.group.visible = false; };
  }

  /** 분 · 날씨가 바뀔 때: 정면 그림(창 · 간판 · 가게)과 옆면 · 옥상 · 소품의 빛깔. */
  paint(tone: TerraceTone, minutes: number, at = Date.now()): void {
    const m = ((minutes % 1440) + 1440) % 1440;
    const band = (a: number, c: number) => { const s = (lo: number, hi: number, v: number) => { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); }; return s(a - 40, a + 40, m) * (1 - s(c - 40, c + 40, m)); };
    const lights = Math.max(0.06, Math.min(0.78, 0.08 + 0.45 * tone.n + 0.12 * band(1020, 1380) - 0.3 * band(60, 330)));
    const p: Paint = { tone, minutes: m, lights, sunday: new Date(at + 9 * 3_600_000).getUTCDay() === 0 };
    for (const b of this.built) {
      paintFacade(b.ctx, b.lot, p);
      b.map.needsUpdate = true;
      b.side.color.copy(officeColor(tone.tint(shade(b.lot.wall, -22), 0.66)));
      paintTop(b.top, b.lot, p);
      b.topMap.needsUpdate = true;
    }
    for (const { hex, mat } of this.props.values()) mat.color.copy(officeColor(tone.snow && hex === '#c9c4b9' ? '#e8eef2' : tone.tint(hex, 0.66)));
    for (const { material } of this.wires) material.color.copy(officeColor(tone.tint('#2c2e36', 0.4)));
    const lampOn = tone.n > 0.3;
    for (const lamp of this.lamps) lamp.color.copy(officeColor(lampOn ? '#ffe4a4' : tone.tint('#c9c6bb', 0.66)));
  }

  private prop(color: string, owner = 'street', fade?: { value: number }): MeshBasicMaterial {
    const key = owner + '|' + color;
    let p = this.props.get(key);
    if (!p) { p = { hex: color, mat: new MeshBasicMaterial({ color: officeColor(color) }) }; if (fade) dissolvable(p.mat, fade); this.props.set(key, p); }
    return p.mat;
  }

  private clear(): void {
    for (const b of this.built) { b.map.dispose(); b.topMap.dispose(); new Set(b.mesh.material as MeshBasicMaterial[]).forEach((m) => m.dispose()); }
    for (const { line, material } of this.wires) { line.geometry.dispose(); material.dispose(); }
    for (const lamp of this.lamps) lamp.dispose();
    // 건물마다의 소품 재질은 건물과 함께 버린다(다시 세우면 새 건물의 녹는 정도에 묶인다).
    for (const [key, { mat }] of this.props) if (!key.startsWith('street|')) { mat.dispose(); this.props.delete(key); }
    this.built = []; this.wires = []; this.lamps = []; this.spots = [];
    this.group.clear();
  }

  dispose(): void {
    this.clear();
    for (const { mat } of this.props.values()) mat.dispose();
    this.props.clear();
    this.unit.dispose();
  }
}
