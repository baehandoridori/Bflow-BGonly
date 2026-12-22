/**
 * 테라스 앞 골목의 건물들 — 와우산로23길의 길 건너 줄(기존 배치를 바탕으로 높이 조정)과 우리 건물 양옆의 이웃.
 * 하늘 · 먼 도시는 terraceView 의 360° 그림(무한히 먼 것)이고, 이 골목은 진짜 입체라 줌아웃 · 시점을 돌려도 제 크기와 자리를 지킨다.
 *
 * 축척은 테라스 아래 두 층과 같다: 한 층 1.6칸, 길바닥은 STREET_Y. 테라스는 3층 높이(y = 0)다.
 * 길 건너 줄은 테라스 쪽(-z)을 보고, 이웃은 길(+z)을 본다. 짱주먹밥이 테라스 한가운데 맞은편에 온다.
 * 정면 그림은 한 칸에 10점의 작은 그림판이고, 분 · 날씨가 바뀔 때만 다시 칠한다(창 불빛 · 간판 · 가게 영업 시간).
 * 이웃 가게 이름은 실제가 아니라 골목에 흔한 것으로 지었다(길 건너 줄의 간판만 로드뷰 그대로다).
 */
import { BoxGeometry, CanvasTexture, Group, Mesh, MeshBasicMaterial, NearestFilter } from 'three';
import { cuFlankSheet, cuFittings, paintCuFlank } from './terraceCuCorner.ts';
import { createSideStreet } from './terraceSideStreet.ts';
import { academyEast, calliopeEast, calliopeWest, officeSide } from './terraceSite.ts';
import { createPines } from './terracePines.ts';
import { createSideLot } from './terraceSideLot.ts';
import { createParkingBay } from './terraceParkingBay.ts';
import { createCampusShops } from './terraceCampusShops.ts';
import { createHongmun } from './terraceHongmun.ts';
import { shopDepth } from './terraceShopDepth.ts';
import { storefrontAwnings } from './terraceAwnings.ts';
import { calliopeRear } from './terraceCalliopeRear.ts';
import { cornice } from './terraceCornice.ts';
import { streetProps } from './terraceStreetProps.ts';
import { foundation, junctionSurface } from './terraceJunction.ts';
import { paintSeogyoFlank } from './terraceFlanks.ts';
import { BoxFaceCuller } from './BoxFaceCuller.ts';
import { storeLightX, terraceUtilities } from './terraceUtilities.ts';
import { officeColor } from './officeColor.ts';
import { paintWindowLight, TerraceGlazing } from './terraceGlazing.ts';
import { terraceLightEnabled, terraceStreetStudy } from './terraceVariant.ts';
import { STREET_Y } from './TerraceStreet.ts';
import { calliopeLightX, paintPlate, paintStreetFront, plateSizes, streetSheets } from './terraceSeogyo.ts';
import type { Plate, StreetFront } from './terraceSeogyo.ts';
import { signDots } from './terraceLettering.ts';
import { textPixels } from './terraceView.ts';
import type { TerraceTone } from './terraceSky.js';
import type { PerspectiveCamera, WebGLProgramParametersWithUniforms } from 'three';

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
function dissolvable(material: MeshBasicMaterial, fade: { value: number }, glass?: TerraceGlazing): void {
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.tdFade = fade;
    glass?.compile(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${DISSOLVE_GLSL}`)
      .replace('#include <clipping_planes_fragment>', 'if(tdBayer(gl_FragCoord.xy)>=tdFade)discard;\n#include <clipping_planes_fragment>');
  };
  material.customProgramCacheKey = () => glass ? 'town-dissolve-glass' : 'town-dissolve';
}

export type TownLight = { kind: 'lamp' | 'shop'; x: number; y: number; z: number; hue: string; shop?: { open: [number, number]; sunday?: boolean; neon?: boolean } };
type Shop = { name: string; bg: string; fg: string; open: [number, number]; sunday?: boolean; size?: number; neon?: boolean };
type Lot = {
  dx0: number; dx1: number; floors: number; heightM?: number; wall: string; side: 'far' | 'near';
  look: 'brick' | 'stone' | 'plain' | 'concrete' | 'graffiti' | 'zimo' | 'billboard' | 'tower';
  shops: Shop[]; front?: StreetFront; depth?: number; props?: ('tank' | 'ac' | 'hut' | 'garden')[]; seed: number; z?: number;
};

// 길 건너 줄: 왼쪽(+x)부터 — 테라스에서 보면 왼쪽이 그라피티 건물, 가운데가 zimo HAIR(1층 짱주먹밥), 오른쪽이 홍대 SMART.
const FAR: Lot[] = [
  { dx0: 36, dx1: 48, floors: 3, wall: '#c9b9a4', side: 'far', look: 'plain', seed: 1, shops: [{ name: '세탁', bg: '#3c8fd6', fg: '#ffffff', open: [480, 1260] }], props: ['tank'] },
  { dx0: 24, dx1: 36, floors: 3, wall: '#c7c3bc', side: 'far', look: 'graffiti', seed: 2, shops: [{ name: '한식뷔페', bg: '#f0c13c', fg: '#4a2f12', open: [660, 1260] }], props: ['ac'] },
  { dx0: 13, dx1: 21, floors: 6, wall: '#d8c9a8', side: 'far', look: 'plain', seed: 3, shops: [], z: 9.5, depth: 8, props: ['ac'] },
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
// 서교동 비교용. © OpenStreetMap contributors (ODbL) 도로 172023118의 축을 기준으로
// 건물 윤곽의 폭과 깊이를 약 2m/칸으로 단순화했다. 높이는 건축물 정보가 있는 경우만 별도로 적용.
// 299770504 칼리오페를 중심에 맞춘다. 굽은 골목을 따라 물러난 이웃과 뒤쪽 주상복합은 별도 동으로 표현한다.
// 2026년 6·8월 거리뷰의 상가 순서와 모서리를 반영하고, 파노라마에서 두 건물의 접점과 층별 비율을 맞췄다.
const SEOGYO: Lot[] = [
  { ...FAR[2], dx0: 10.4, dx1: 18.7, floors: 6, z: 9, depth: 8.6 },
  { ...FAR[3], dx0: academyEast, dx1: 20.45, floors: 4, heightM: 15.15, z: .57, depth: 6.4, front: 'academy', look: 'stone', props: ['hut'],
    shops: [{ name: 'C&C', bg: '#f2ede5', fg: '#695365', open: [570, 1320] }] },
  { ...FAR[4], dx0: calliopeWest, dx1: calliopeEast, floors: 6, heightM: 20.7, depth: 6.7, front: 'calliope', props: [],
    shops: [FAR[4].shops[0], FAR[4].shops[2], FAR[5].shops[0], FAR[5].shops[2], FAR[4].shops[1],
      { name: 'DOG OUT', bg: '#e35434', fg: '#ffc57d', open: [660, 1320] }] },
  // 칼리오페 옆 주차장과 내리막 너머 필지들. CU는 사무실과 같은 23길 짝수 쪽에 있다.
  { ...FAR[2], dx0: -21.8, dx1: -13.6, z: .44, depth: 8.3, floors: 4, wall: '#b6aba0', seed: 45, props: ['hut'] },
  { ...FAR[6], dx0: -29.7, dx1: -22.45, z: 3.03, depth: 7.2, floors: 3, wall: '#c79684',
    shops: [{ name: '동강', bg: '#e395a9', fg: '#fff9ee', open: [650, 1380] }], props: ['ac'] },
  { ...FAR[7], dx0: -39.6, dx1: -30.6, z: 6.16, depth: 7.6, floors: 5, wall: '#bcc3c3', shops: [] },
  { ...FAR[7], seed: 42, dx0: -49, dx1: -40.4, z: 9.6, depth: 8.7, floors: 4, wall: '#9ba1ac', props: ['hut'] },
  // 큰길 건너편에서 이어지는 캠퍼스와 내리막길 건너편의 단차가 있는 낮은 동.
  { ...FAR[2], dx0: -13.3, dx1: -8, z: 16.7, depth: 3.4, floors: 3, wall: '#bbaba3', seed: 48, props: ['ac'] },
  // 건물 정보가 없는 배경은 낮은 상가로 마무리한다.
  { dx0: 17.7, dx1: 27.4, z: 28.4, depth: 6, floors: 4, wall: '#888da2', side: 'far', look: 'plain', shops: [], props: ['ac'], seed: 37 },
  { dx0: 6.3, dx1: 16.8, z: 31.4, depth: 4.2, floors: 6, wall: '#98939c', side: 'far', look: 'plain', shops: [], props: ['tank'], seed: 36 },
  { dx0: -6, dx1: 3, z: 16.6, depth: 8.6, floors: 5, heightM: 19.4, wall: '#a2a2a7', side: 'far', look: 'stone', shops: [], props: ['ac', 'hut'], seed: 31 },
  // 55m 후경은 높이를 유지하되 사진 속 하늘과 맞도록 압축 전 깊이로 물린다.
  { dx0: -18.9, dx1: -7.6, z: 34.6, depth: 6.8, floors: 19, heightM: 55, wall: '#b0b2ba', side: 'far', look: 'tower', shops: [], props: ['hut', 'ac'], seed: 32 },
  { dx0: -33.6, dx1: -20.4, z: 37.9, depth: 7, floors: 19, heightM: 55, wall: '#9b9ca7', side: 'far', look: 'tower', shops: [], props: ['ac'], seed: 33 },
  { dx0: -54, dx1: -33.7, z: 40.2, depth: 7.5, floors: 19, heightM: 55, wall: '#b0b2ba', side: 'far', look: 'tower', shops: [], props: ['ac', 'hut'], seed: 34 },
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
type Built = { lot: Lot; ctx: CanvasRenderingContext2D; map: CanvasTexture; mesh: Mesh; flank: ReturnType<typeof canvas>; opposite?: ReturnType<typeof canvas>; rear: ReturnType<typeof canvas>; top: CanvasRenderingContext2D; topMap: CanvasTexture; group: Group; x0: number; x1: number; front: number; fade: { value: number }; glass?: TerraceGlazing };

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
function paintFacade(c: CanvasRenderingContext2D, lot: Lot, p: Paint, glass?: TerraceGlazing): void {
  const { tone } = p, W = c.canvas.width, H = c.canvas.height, fh = FLOOR * PX;
  const n = tone.n, tint = (h: string, a = 0.62) => tone.tint(h, a);
  const r = (x: number, y: number, w: number, h: number, col: string) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  const write = (text: string, x: number, y: number, size: number, col: string, vertical = false) => {
    const t = signDots(text) ?? textPixels(text, size, vertical);
    c.fillStyle = col;
    for (let k = 0; k < t.pts.length; k += 2) c.fillRect(Math.round(x + t.pts[k]), Math.round(y + t.pts[k + 1]), 1, 1);
    return t;
  };
  const slot = (f: number, k: number) => { const h = hash(lot.seed, f, k); return hash(lot.seed, f, k, Math.floor((p.minutes + h * 47) / 47)); };
  const lit = (f: number, k: number) => slot(f, k) < p.lights;
  const warm = (f: number, k: number) => { const h = hash(lot.seed + 50, f, k); return h < 0.55 ? '#f6c989' : h < 0.86 ? '#e2d8c9' : '#9ab8e6'; };
  const nightOn = Math.min(1, n * 1.4);
  glass?.begin(tone);
  if (lot.front) {
    paintStreetFront(c, lot.front, { tone, glass, lit, lamp: warm, open: i => open(lot.shops[i], p), mix });
    return;
  }
  const pane = (x: number, y: number, w: number, h: number, lamp: string | false, flush = false) => {
    const top = Math.round(y), height = Math.round(h);
    glass?.pane(x, top, w, height);
    // 창 안에 고정된 천장등 · 커튼 · 화분. 방의 배치는 불이 켜져도 바뀌지 않는다.
    const seed = hash(lot.seed, x, top, 83);
    if (lamp && w >= 8) {
      c.globalAlpha = .48 * nightOn;
      r(x + 1, top + 1, Math.round(w * .34), 1, '#fff6de');
    }
    if (seed < .32) {
      c.globalAlpha = lamp ? .25 : .16;
      r(x + 1, top, Math.floor(w * .26), height - 1, '#3e3655');
    }
    if (w >= 14 && seed < .73) {
      c.globalAlpha = lamp ? .39 : .27;
      const pot = x + (seed > .48 ? 3 : w - 6);
      r(pot, top + 8, 3, 3, '#443955');
      if (seed > .47) {
        r(pot + 1, top + 4, 1, 4, '#293348');
        r(pot - 1, top + 5, 2, 2, '#293348');
        r(pot + 2, top + 4, 2, 2, '#293348');
      } else {
        r(pot - 2, top + 7, 6, 2, '#3b3950');
        r(pot - 3, top + 9, 8, 1, '#3b3950');
      }
    }
    c.globalAlpha = 1;
    // 창살과 턱을 양쪽 시안에 똑같이 둔다. 큰 통창도 한 덩어리의 밝은 사각형으로 날아가지 않는다.
    const sill = top + height - (flush ? 2 : 0);
    c.globalAlpha = lamp ? .41 : .3;
    r(x, top, 1, sill - top, '#302f51');
    r(x, sill - 2, w, 2, '#302f51');
    if (w >= 8) {
      const bar = x + Math.floor(w * .55);
      r(bar, top, 1, sill - top, '#272c4a');
      glass?.pane(bar, top, 1, sill - top, true);
    }
    c.globalAlpha = 1;
    if (flush) {
      r(x, sill, w, 2, tint('#545260'));
      glass?.pane(x, sill, w, 2, true);
    }
    if (glass && lamp) paintWindowLight(c, x, top, w, height, lamp, nightOn * nightOn, flush);
  };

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
  if (lot.look === 'tower') {
    // 원경 아파트의 세로 기둥과 발코니. 같은 층에서도 서로 다른 창에 불이 들어온다.
    const bays = Math.floor((W - 6) / 22), bay = Math.floor((W - 6) / bays);
    for (let k = 0; k < bays; k++) {
      const x = 3 + k * bay;
      r(x, 0, bay - 4, H, tint('#697386'));
      r(x + bay - 4, 0, 2, H, tint('#d9d4cb'));
      for (let f = 1; f < lot.floors; f++) {
        const y = H - (f + 1) * fh, on = lit(f, k);
        r(x, y + 1, bay - 4, 3, tint('#bbb8b6'));
        r(x, y + 4, bay - 4, 1, tint('#4b5263'));
        for (let j = 0; j < 3; j++) {
          const w = Math.floor((bay - 4) / 3), px = x + w * j;
          const hot = on && hash(lot.seed, f, k, j + 82) < .74;
          r(px, y + 6, w - 1, 8, hot ? mix(tint('#60697a'), warm(f, k), .12 + nightOn * .83) : tint('#525d75'));
        }
        r(x, y + 12, bay - 4, 1, tint('#9b9fa9'));
      }
    }
    r(0, 0, W, 3, tint('#e0dcd4'));
  } else if (lot.look === 'zimo') {
    // 5층 파란 유리벽 · 4층 흰 띠(zimo HAIR, 주황 · 노랑 곡선) · 2~3층 큰 유리창
    const y5 = (lot.floors - 5) * fh, y4 = y5 + fh, y2 = y5 + fh * 2;
    if (y5 > 0) {
      r(0, 0, W, y5, tint('#a7a7a8'));
      r(0, 0, W, 2, tint('#ded8ca'));
      for (let x = 4; x + 11 < W; x += 16) {
        const on = lit(5, x);
        r(x - 1, 3, 13, 11, tint('#444951'));
        r(x, 4, 11, 8, on ? mix(tint('#61748a'), warm(5, x), nightOn) : tint('#61748a'));
        pane(x, 4, 11, 8, on && warm(5, x));
        r(x + 5, 4, 1, 8, tint('#666971'));
        r(x - 1, 13, 13, 1, tint('#d6d2cb'));
      }
    }
    for (let x = 0; x < W; x += 16) for (let k = 0; k < 2; k++) {
      const on = lit(4, x * 2 + k);
      r(x + 1 + k * 7, y5 + 3, 6, fh - 5, on ? mix(tint('#6f93bd'), '#cfe6ff', nightOn * 0.8) : tint('#6f93bd'));
      pane(x + 1 + k * 7, y5 + 3, 6, fh - 5, on && '#cfe6ff');
    }
    for (let x = 0; x < W; x += 16) r(x, y5, 1, fh, tint('#4a5060'));
    r(W - 49, y5 + 3, 44, 9, tint('#e5e0ed', .4)); write('PILATES', W - 47, y5 + 4, 7, '#634d99');
    glass?.pane(W - 49, y5 + 3, 44, 9, true);
    r(0, y4, W, fh - 1, mix(tint('#e3e6ea', 0.55), '#d8c7bb', nightOn * 0.7));
    for (let i = 0; i < 42; i++) {
      const t = i / 41;
      r(6 + i, y4 + 12 - Math.sin(t * Math.PI) * 6, 1, 1, '#f2cf3d');
      r(W - 50 + i, y4 + 12 - Math.sin(t * Math.PI) * 6, 1, 2, '#f08a3c');
    }
    write('zimo HAIR', W / 2 - 22, y4 + 2, 8, '#3a3a44');
    for (let f = 0; f < 2; f++) for (let k = 0; k * 22 < W; k++) {
      const x = k * 22, y = y2 + f * fh;
      r(x, y, 22, 2, tint('#3b3e48')); r(x, y, 2, fh, tint('#3b3e48'));
      const on = lit(f + 1, k);
      r(x + 2, y + 2, 20, fh - 2, on ? mix(tint('#4f6f99'), warm(f + 1, k), 0.25 + nightOn * 0.75) : mix(tint('#4f6f99'), tint('#9db4cc'), 0.2));
      pane(x + 2, y + 2, 20, fh - 2, on && warm(f + 1, k), true);
    }
  } else if (lot.look === 'billboard') {
    const bw = Math.round(W * 0.58), top = 4, bottom = H - Math.round(fh) - 4;
    // 스크린야구 벽면 광고. 코랄색 인쇄 위에 야구공의 실밥, 여백과 옆으로 빠지는 속도선.
    const paper = mix(tint('#e6e0dc', .43), '#c7bfd4', nightOn * .42);
    const rose = mix(tint('#ce7776', .54), '#98617d', nightOn * .35);
    const ink = tint('#45435d', .32), trim = tint('#8c5864', .34);
    const cx = Math.floor(bw * .34), cy = top + 23;
    r(3, top - 1, bw + 2, bottom - top + 3, ink);
    r(4, top, bw, bottom - top, paper);
    for (let y = 0; y < 40; y++) r(4, top + y, bw - Math.max(0, (y - 22) * 3), 1, rose);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 22; i++) {
      r(cx + 8 + i, cy - 11 + j * 5 - Math.floor(i / 4), 1, 2, j === 1 ? trim : paper);
    }
    for (let y = -14; y <= 14; y++) {
      const half = Math.floor(Math.sqrt(14 * 14 - y * y));
      r(cx - half, cy + y + 2, half * 2 + 1, 1, trim);
      r(cx - half, cy + y, half * 2 + 1, 1, paper);
      const seam = Math.round(5 + y * y / 24);
      for (const side of [-1, 1]) if (seam < half) {
        const cross = y % 3 === 0;
        r(cx + side * seam - (cross ? 1 : 0), cy + y, cross ? 3 : 1, 1, cross ? rose : trim);
      }
    }
    r(5, bottom - 10, bw - 2, 9, ink);
    write('HIT', 10, bottom - 9, 7, paper);
    write('스크린야구', bw - 38, bottom - 10, 8, paper);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 7; i++) {
      r(bw - 17 + j * 5 + 3 - Math.abs(3 - i), top + 28 + i, 2, 1, trim);
    }
    for (let i = 0; i < 3; i++) r(bw - 20 + i, top + 39 + i * 2, 19 - i * 4, 1, ink);
    // 광고판 아래의 조명등 넷
    for (let k = 0; k < 4; k++) {
      r(8 + k * bw / 4, bottom + 1, 4, 2, tint('#3a3a44'));
      r(8 + k * bw / 4, bottom, 4, 1, mix(tint('#bdad9e'), '#ffe1aa', nightOn));
    }
    for (let f = 1; f < lot.floors; f++) for (let k = 0; bw + 10 + k * 14 + 8 < W; k++) {
      const y = H - (f + 1) * fh + 4;
      const on = lit(f, k);
      r(bw + 10 + k * 14, y, 8, fh - 7, on ? mix(tint('#4b5368'), warm(f, k), 0.3 + nightOn * 0.7) : tint('#4b5368'));
      pane(bw + 10 + k * 14, y, 8, fh - 7, on && warm(f, k));
    }
  } else {
    for (let f = 1; f < lot.floors; f++) for (let k = 0; 5 + k * 15 + 9 < W; k++) {
      const x = 5 + k * 15, y = H - (f + 1) * fh + 4;
      const on = lit(f, k);
      r(x - 1, y - 1, 11, fh - 5, tint(shade(lot.wall, -28)));
      r(x, y, 9, fh - 7, on ? mix(tint('#4b5368'), warm(f, k), 0.3 + nightOn * 0.7) : mix(tint('#4b5368'), tint('#9db4cc'), 0.15));
      pane(x, y, 9, fh - 7, on && warm(f, k));
      if (!on && hash(lot.seed, f, k, 9) < 0.3) {
        r(x, y, 9, 3, tint('#d9d2c2')); // 블라인드
        glass?.pane(x, Math.round(y), 9, 3, true);
      }
      if (hash(lot.seed, f, k, 7) < 0.18) {
        r(x - 1, y + fh - 8, 11, 2, tint('#6d6f78')); // 실외기 받침
        glass?.pane(x - 1, Math.round(y + fh - 8), 11, 2, true);
      }
    }
  }
  // 옆 골목이 만나는 모서리의 홈통과 고정대.
  if (lot.look !== 'zimo') {
    const pipe = lot.seed % 2 ? 1 : W - 3;
    r(pipe, 2, 2, H - 19, tint(shade(lot.wall, -48)));
    r(pipe, 2, 1, H - 19, tint(shade(lot.wall, 14)));
    for (let y = 5; y < H - 18; y += 15) r(pipe - 1, y, 4, 1, tint('#696974'));
  }
  // 1층. 가게마다 출입문과 창살 간격, 차양 폭을 바꾼다. 셔터는 영업시간에 맞춰 내린다.
  const g0 = H - Math.round(fh), shops = lot.shops;
  const frame = tint('#343340'), metal = tint('#787981'), plinth = tint('#5e5b5f');
  r(0, g0, W, H - g0, frame);
  // 비점포 하부도 기둥·출입구·유리 로비로 잇는다. 상가가 없을 때 검은 띠가 남지 않게 한다.
  if (!shops.length) {
    const bays = Math.max(2, Math.round(W / 16));
    for (let j = 0; j < bays; j++) {
      const x = Math.floor(j * W / bays), w = Math.floor((j + 1) * W / bays) - x;
      const lobby = j === Math.floor(bays / 2), litEntry = lobby || lit(0, j);
      const col = mix(tint('#425869'), warm(0, j), litEntry ? nightOn * .65 : 0);
      r(x, g0, w, 2, metal);
      r(x, g0 + 2, 3, 14, tint(lot.wall));
      r(x + 3, g0 + 3, w - 4, 11, col);
      r(x + 3, g0 + 6, w - 4, 1, frame);
      r(x + w / 2, g0 + 3, 1, 11, metal);
      r(x, H - 2, w, 2, plinth);
      if (lobby) {
        r(x + 1, g0, w - 1, 3, frame);
        r(x + 4, g0 + 1, w - 8, 1, mix(tint('#f1ebe1'), '#ffe4b8', nightOn));
        r(x + 4, H - 2, w - 5, 1, tint('#c0b4a8'));
        r(x + w / 2 + 2, H - 7, 1, 3, tint('#dbd3c0'));
      } else if ((lot.seed + j) % 3 === 0) {
        for (let k = 0; k < 3; k++) r(x + 4 + k, H - 7 + k, 3, 4 - k, tint(k ? '#608363' : '#3e6353'));
        r(x + 4, H - 4, 5, 2, tint('#bd9985'));
      }
    }
  }
  const each = shops.length ? W / shops.length : W;
  shops.forEach((shop, i) => {
    const x = Math.round(i * each), right = Math.round((i + 1) * each), width = right - x;
    const on = open(shop, p), door = x + Math.floor(width * ((lot.seed + i) % 2 ? .67 : .22));
    const inside = mix(tint('#6c6d70'), '#e7c18f', .14 + nightOn * .56);
    const trim = mix(tint(shop.bg), frame, .58);
    r(x, g0, 1, H - g0, plinth);
    r(x + 1, g0 + 2, width - 2, 7, trim);
    if (on) {
      r(x + 2, g0 + 10, width - 4, 6, inside);
      // 진열창의 물건 · 유리문 · 금속 손잡이
      for (let k = 3; k < width - 6; k += 3) {
        const height = 1 + Math.floor(hash(lot.seed, i, k) * 3);
        r(x + k, H - 1 - height, 2, height, k % 2 ? plinth : trim);
      }
      for (let j = 0; j < width; j += 10 + lot.seed % 6) r(x + j, g0 + 10, 1, 6, frame);
      r(x + 2, H - 1, width - 4, 1, plinth);
      r(door - 1, g0 + 10, 7, 6, frame); r(door, g0 + 10, 5, 6, mix(inside, frame, .42));
      r(door + 3, H - 4, 1, 2, inside);
      r(x + 2, g0 + 10, width - 4, 1, mix(tint('#574f57'), shop.neon ? shop.fg : '#ffe0ab', nightOn * .72));
    } else {
      r(x + 2, g0 + 10, width - 4, 6, plinth);
      for (let k = 0; k < 3; k++) r(x + 2, g0 + 11 + k * 2, width - 4, 1, metal);
      r(door, g0 + 11, 4, 3, tint('#c2bcb4')); r(door + 1, g0 + 12, 2, 1, trim);
    }
    const size = shop.size ?? 8;
    const t = signDots(shop.name) ?? textPixels(shop.name, size, false);
    const sw = Math.min(width - 4, t.w + (width > 80 ? 17 : 8));
    const sx = x + Math.floor((width - sw) / 2);
    const weight = on ? Math.max(.25, nightOn * .48) : 0;
    const board = on ? mix(tint(shop.bg, .37), shop.bg, weight) : tint(shop.bg, .65);
    const letters = on ? mix(shop.fg, tint(shop.fg, .45), .19) : tint(shop.fg, .56);
    r(sx - 1, g0, sw + 2, 11, frame); r(sx, g0, sw, 10, board);
    r(sx, g0 + 9, sw, 1, mix(board, trim, .32));
    if (t.h <= 9) write(shop.name, sx + Math.floor((sw - t.w) / 2), g0 + Math.floor((10 - t.h) / 2), size, letters);
    else write(shop.name, sx + 1, g0, size - 1, letters);
    // 양 끝으로 드러나는 차양, 상가 벽의 금속 지지대
    for (const edge of [x + 2, right - 5]) {
      r(edge, g0 + 3, 3, 1, metal); r(edge, g0 + 7, 3, 1, metal);
    }
    if (width > 80) for (const edge of [x + 3, sx + sw + 2]) {
      for (let k = 0; k < sx - x - 5; k += 4) r(edge + k, g0 + 7, 3, 3, mix(trim, board, .36));
    }
  });
  if (tone.wet) { c.globalAlpha = 0.18; r(0, 0, W, H, '#1c2733'); c.globalAlpha = 1; }
}

/** 골목의 측벽·뒤편. 층마다 좁은 창과 계단실, 홈통·배선·실외기를 정면과 같은 격자에 찍는다. */
function paintSide(c: CanvasRenderingContext2D, lot: Lot, p: Paint, rear: boolean): void {
  const { width: W, height: H } = c.canvas, { tone } = p;
  const base = shade(lot.wall, rear ? -26 : -35);
  const wall = tone.tint(base, .7), edge = tone.tint(shade(base, -32), .6), rim = tone.tint(shade(base, 32));
  const dark = tone.tint('#373949'), glass = tone.tint('#4e6179');
  const r = (x: number, y: number, w: number, h: number, col: string) => {
    c.fillStyle = col; c.fillRect(x, y, w, h);
  };
  r(0, 0, W, H, wall);
  r(0, 0, W, 2, rim); r(0, 2, W, 2, edge);
  if (lot.look === 'brick') {
    const mortar = tone.tint(shade(base, -12), .7);
    for (let y = 5; y < H; y += 4) r(0, y, W, 1, mortar);
  }
  const pipe = lot.seed % 2 ? W - 8 : 6;
  const n = rear ? Math.floor((W - 12) / 20) : 2;
  const first = pipe < 10 ? 14 : 5;
  for (let f = 0; f < lot.floors; f++) {
    const y = Math.round(f * H / lot.floors);
    if (f) r(0, y, W, 1, edge);
    r(pipe - 1, y + 6, 5, 1, edge);
    for (let k = 0; k < n; k++) {
      const x = first + Math.floor((W - 25) * k / n);
      if (k && hash(lot.seed, f, k, 27) < (rear ? .2 : .5)) continue;
      const w = k ? 10 : 6, top = y + (k ? 5 : 7);
      const lit = hash(lot.seed, f, k, 61) < p.lights * (rear ? .67 : .36);
      const hue = hash(lot.seed, f, k, 62) < .57 ? '#d7a574' : '#9daada';
      r(x - 1, top - 1, w + 2, 8, edge);
      r(x, top, w, 6, lit ? mix(glass, hue, tone.n * .84) : glass);
      r(x + w / 2, top, 1, 6, dark);
      r(x - 1, top + 6, w + 2, 1, rim);
      if (lit && terraceLightEnabled()) paintWindowLight(c, x, top, w, 6, hue, tone.n * .7);
      if (k && hash(lot.seed, f, k, 28) < .34) {
        r(x + w + 2, top + 2, 7, 5, edge);
        r(x + w + 2, top + 1, 7, 5, rim);
        r(x + w + 3, top + 2, 3, 3, dark);
        r(x + w + 7, top + 2, 1, 3, edge);
      }
    }
  }
  r(pipe, 0, 3, H, edge); r(pipe, 0, 1, H, rim);
  for (let y = 7; y < H; y += 13) r(pipe - 1, y, 4, 1, dark);
  r(0, H - 2, W, 2, edge);
}

/** 모형과 옥상 도트 그림에서 같은 설비 자리를 쓴다. */
function roofPoint(lot: Lot, i: number) {
  return {
    x: 2 + ((i * 4.3 + lot.seed * 1.7) % Math.max(1, lot.dx1 - lot.dx0 - 4)),
    z: .45 + .15 * (i % 2),
  };
}

/** 실외기 격자와 물탱크의 띠. 모든 건물이 작은 흑백 그림 두 장만 공유한다. */
function roofTexture(kind: 'ac' | 'tank'): CanvasTexture {
  const { ctx, map } = canvas(12, 10);
  ctx.fillStyle = '#fdfdfd'; ctx.fillRect(0, 0, 12, 10);
  ctx.fillStyle = '#96969c'; ctx.fillRect(0, 9, 12, 1);
  if (kind === 'ac') {
    ctx.fillRect(1, 2, 7, 6);
    ctx.fillStyle = '#484853';
    for (let y = 2; y < 8; y += 2) ctx.fillRect(1, y, 7, 1);
    ctx.fillRect(9, 2, 1, 3);
  } else {
    ctx.fillRect(0, 1, 12, 1); ctx.fillRect(0, 7, 12, 1);
    ctx.fillStyle = '#dddddf'; ctx.fillRect(1, 2, 2, 5); ctx.fillRect(9, 2, 1, 5);
  }
  return map;
}

/** 옥상 바닥: 초록 방수 페인트나 회색 콘크리트, 이음매 · 얼룩 · 배수구, 가장자리 턱과 배관. */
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
  // 물탱크/실외기 자리에서 가장자리까지 꺾이는 관과 받침. 다른 건물로 길이·방향을 반복하지 않는다.
  const start = roofPoint(lot, 0), poolX = Math.round(start.x * 6), poolY = Math.round(start.z * H);
  const edge = lot.seed % 2 ? W - 6 : 4, left = Math.min(poolX, edge), len = Math.abs(edge - poolX);
  const pipe = tint('#aca799'), shadePipe = tint('#384651');
  r(left, poolY, len + 2, 3, shadePipe); r(edge, poolY, 3, H - poolY, shadePipe);
  r(left, poolY, len + 1, 1, pipe); r(edge, poolY, 1, H - poolY, pipe);
  for (let x = left + 4; x < left + len; x += 8) r(x, poolY - 1, 1, 3, tint('#5c6972'));
  const grate = lot.seed % 2 ? 6 : W - 15;
  r(grate, 6, 10, 6, shadePipe);
  for (let j = 0; j < 4; j++) r(grate + j * 2, 6, 1, 5, tint('#78898a'));
  lot.props?.forEach((kind, i) => {
    const at = roofPoint(lot, i), x = at.x * 6, y = at.z * H;
    c.globalAlpha = .35;
    if (kind === 'hut') r(x - 9, y - 8, 18, 16, '#252842');
    else if (kind === 'tank') r(x - 5, y - 5, 11, 11, '#252842');
    else r(x - 3, y - 2, 18, 5, '#252842');
    c.globalAlpha = 1;
  });
  if (tone.snow) {
    c.globalAlpha = .73; r(0, 0, W, H, tint('#dae6f1'));
    // 벽을 타고 쌓인 눈과 배수구에서 먼저 녹은 눈.
    c.globalAlpha = .82;
    for (let x = 0; x < W; x += 4) r(x, 0, 4, 2 + hash(lot.seed, x, 85) * 4, tint('#f5f6f8'));
    c.globalAlpha = .5; r(grate, 6, 9, 5, tint('#778797')); c.globalAlpha = 1;
  }
  else if (tone.wet) {
    c.globalAlpha = 0.22; r(0, 0, W, H, '#1f2c38'); c.globalAlpha = 1;
    // 젖은 지붕 곳곳에 크기가 다른 얕은 물자국과 하늘빛 가장자리.
    for (let k = 0; k < 4; k++) {
      const x = 2 + hash(lot.seed, k, 8) * (W - 23), y = 2 + hash(lot.seed, k, 9) * (H - 9);
      const len = 6 + Math.floor(hash(lot.seed, k, 11) * 11);
      c.globalAlpha = .31;
      r(x + 3, y, len - 3, 1, '#141d26'); r(x + 1, y + 1, len, 2, '#141d26');
      r(x, y + 3, len - 2, 1, '#141d26'); r(x + 2, y + 4, len / 2, 1, tone.sky[1]);
      c.globalAlpha = 1;
    }
  } else if (tone.fall) {
    const colors = tone.fall === 1 ? ['#ffcbd8', '#ffdfdc'] : ['#dc943f', '#bd5c42'];
    for (let k = 0; k < 22; k++) {
      const x = 3 + hash(lot.seed, k, 89) * (W - 7);
      const y = 4 + hash(lot.seed, k, 90) ** 2 * (H - 8);
      r(x, y, k % 3 ? 1 : 2, 1, tint(colors[k % 2]));
    }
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

// 큰 도로가 보도로 이어지는 곳과 상가 사이 골목을 한 장의 바닥으로 연결한다.
// 건물의 빈틈으로 지평선이 비치지 않도록 뒤쪽 동까지 덮는다.
export class TerraceTown {
  private readonly landmarks: ReturnType<typeof createSideLot>[] = [];
  private cu?: ReturnType<typeof cuFittings>;
  private doorways?: ReturnType<typeof shopDepth>;
  private awnings?: ReturnType<typeof storefrontAwnings>;
  private upper?: ReturnType<typeof cornice>;
  private rearWing?: ReturnType<typeof calliopeRear>;
  private streetDetails?: ReturnType<typeof streetProps>;
  private alleys?: ReturnType<typeof junctionSurface>;
  readonly group = new Group();
  private readonly plates: CanvasTexture[] = [];
  private readonly unit = new BoxGeometry(1, 1, 1);
  private readonly trim = { ac: roofTexture('ac'), tank: roofTexture('tank') };
  private built: Built[] = [];
  private readonly faces = new BoxFaceCuller();
  private readonly roofProps: { mesh: Mesh; hidden: boolean }[] = [];
  /** 소품의 재질 — 건물마다 따로(녹아 사라지는 정도가 건물마다 달라서). 열쇠는 '<건물>|<색>'. */
  private props = new Map<string, { hex: string; mat: MeshBasicMaterial }>();
  private lastCull = -1;
  private utilities?: ReturnType<typeof terraceUtilities>;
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
  place(cx: number, farZ: number, nearZ: number, ox0: number, ox1: number, backZ = nearZ - 32): void {
    this.clear();
    const local = terraceStreetStudy();
    const { branchX, cuLeft, cuRight, cuFront, cuDepth } = officeSide(ox0 - cx);
    if (local) {
      this.alleys = junctionSurface(branchX);
      this.landmarks.push(createSideStreet(this.unit, cx, farZ, STREET_Y, branchX, Math.min(-32, backZ - farZ - 3)));
      this.alleys.mesh.position.set(cx, STREET_Y, farZ);
      this.streetDetails = streetProps(this.unit, cx, farZ, STREET_Y);
      this.group.add(this.alleys.mesh, this.streetDetails.mesh);
      const yard = createSideLot(this.unit,cx,farZ,STREET_Y);
      yard.group.position.x = cx + calliopeEast;
      yard.group.scale.x = (academyEast - calliopeEast)/1.4;
      this.landmarks.push(yard,
        createCampusShops(this.unit,cx,farZ,STREET_Y), createHongmun(this.unit,cx,farZ,STREET_Y),
        createPines(cx,farZ,STREET_Y));
      if (nearZ < farZ-7.2) this.landmarks.push(createParkingBay(this.unit,cx,farZ,STREET_Y));
      for (const landmark of this.landmarks) this.group.add(landmark.group);
    }
    const right = local ? Math.max(ox1,cx+28) : ox1;
    // 모서리 편의점은 북서쪽을 향한 벽(+Z)과 사무실 쪽 출입구(+X)가 한 필지를 공유한다.
    // 맞은편 상가나 차로와 겹치지 않도록 두 줄 모두 같은 갈림길에서 잰다.
    const sideLots: Lot[] = local ? [
      { ...FAR[5], dx0: cuLeft, dx1: cuRight, side: 'near', z: cuFront, depth: cuDepth,
        heightM: 16.7, floors: 5, front: 'corner', props: ['ac'],
        shops: [{ name: 'CU', bg: '#8850b6', fg: '#cbeb9a', neon: true, open: [0, 1440] }] },
      { ...FAR[2], dx0: cuLeft-7.85, dx1: cuLeft-.64, z: -2.32, depth: 10.74, floors: 3, side: 'near', wall: '#bbb3a3', seed: 46, props: ['ac'] },
      { ...FAR[2], dx0: cuLeft-16.6, dx1: cuLeft-8.68, z: .57, depth: 13, floors: 4, side: 'near', wall: '#9494a2', seed: 47, props: ['ac'] },
      ...[...NEAR_LEFT, { ...NEAR_LEFT[1], seed: 39, shops: [], wall: '#a56052' }].map((lot, i) => ({
        ...lot, dx0: cuLeft - [1, 3, 1.2, 2.2][i], dx1: cuRight - .03 * (i + 1) * 9,
        z: cuFront - cuDepth - 1.15 - i * 9, depth: 8.08,
      })),
    ] : [];
    const lots: [Lot, number, number][] = [
      ...(local ? [...SEOGYO, ...sideLots] : FAR).map((lot) => [lot, cx + lot.dx0, cx + lot.dx1] as [Lot, number, number]),
      ...NEAR_RIGHT.map((lot) => [local ? { ...lot, z: -10.2 } : lot, right + lot.dx0, right + lot.dx1] as [Lot, number, number]),
      ...(local ? [] : NEAR_LEFT).map((lot) => [lot, ox0 + lot.dx0, ox0 + lot.dx1] as [Lot, number, number]),
    ];
    for (const [lot, x0, x1] of lots) {
      const w = x1 - x0, h = lot.heightM ? lot.heightM * FLOOR / 3.45 : lot.floors * FLOOR, d = lot.depth ?? (lot.side === 'far' ? 9 : 14);
      const [frontW, frontH] = lot.front ? streetSheets[lot.front] : [Math.round(w * PX), Math.round(lot.floors * FLOOR * PX)];
      const { ctx, map } = canvas(frontW, frontH);
      const front = new MeshBasicMaterial({ map });
      front.defines = { ...front.defines, TL_SHOPFRONT: 1 };
      const flank = lot.front === 'corner' ? canvas(...cuFlankSheet) : canvas(Math.round(d * PX), Math.round(lot.floors * FLOOR * PX));
      const rear = canvas(Math.round(w * PX), flank.ctx.canvas.height);
      const opposite = local ? canvas(flank.ctx.canvas.width, flank.ctx.canvas.height) : undefined;
      const side = new MeshBasicMaterial({ map: flank.map }), back = new MeshBasicMaterial({ map: rear.map });
      const roofCanvas = canvas(Math.round(w * 6), Math.round(d * 6));
      const roof = new MeshBasicMaterial({ map: roofCanvas.map });
      const fade = { value: 1 }, owner = String(lot.seed);
      const glass = terraceLightEnabled() ? new TerraceGlazing(ctx.canvas.width, ctx.canvas.height, lot.front === 'calliope') : undefined;
      dissolvable(front, fade, glass);
      for (const m of [side, back, roof]) dissolvable(m, fade);
      // 면의 순서: +x, -x, 위, 아래, +z, -z. 길 건너 줄은 -z 가, 우리 쪽 이웃은 +z 가 정면이다.
      const other = opposite ? new MeshBasicMaterial({ map: opposite.map }) : side;
      if (opposite) dissolvable(other, fade);
      const mats = lot.side === 'far' ? [side, other, roof, side, back, front] : [side, other, roof, side, front, back];
      const lowerH = lot.front === 'calliope' ? h - 2.64 : h;
      const entries = lot.front === 'calliope' ? shopDepth(this.unit, w, lowerH, d) : undefined;
      const mesh = new Mesh(entries?.wall ?? this.unit, mats);
      this.faces.add(mesh);
      const z0 = lot.side === 'far' ? farZ + (lot.z ?? 0) : (lot.z == null ? nearZ : farZ + lot.z) - d;
      // 내리막 단차는 기단으로 받친다. 건물과 그 위 설비, 점포 조명도 같은 높이를 쓴다.
      const base = local ? foundation(x0 - cx, x1 - cx, z0 - farZ, z0 + d - farZ) : undefined;
      const grade = base?.high ?? 0;
      mesh.scale.set(w, lowerH, d);
      mesh.position.set((x0 + x1) / 2, STREET_Y + lowerH / 2, z0 + d / 2);
      const group = new Group();
      group.position.y = grade;
      group.add(mesh);
      this.group.add(group);
      this.built.push({ lot, ctx, map, mesh, flank, opposite, rear, top: roofCanvas.ctx, topMap: roofCanvas.map, group, x0, x1, front: lot.side === 'far' ? z0 : z0+d, fade, glass });
      // 1층 가게마다 문 앞 보도에 불빛 하나(네온 간판이면 글자 빛깔, 아니면 가게 안의 따뜻한 빛).
      lot.shops.forEach((shop, i) => {
        this.spots.push({
          kind: 'shop',
          x: lot.front === 'corner' ? x1 + .76 : lot.front === 'calliope' ? calliopeLightX(x0, x1, i) : storeLightX(x0, x1, lot.shops.length, i, lot.side === 'far'),
          y: STREET_Y + grade + 1.2, z: lot.front === 'corner' ? z0 + d * .78 : lot.side === 'far' ? z0 - 1 : z0 + d + 1,
          hue: shop.neon ? shop.fg : mix(shop.bg, '#ffd9a0', 0.6), shop: { open: shop.open, sunday: shop.sunday, neon: shop.neon },
        });
      });
      // 옥상: 난간 턱 · 물탱크 · 실외기 · 계단실 · 스티로폼 텃밭
      const top = STREET_Y + h, put = (px: number, py: number, pz: number, bw: number, bh: number, bd: number, color: string, trim?: CanvasTexture) => {
        const m = new Mesh(this.unit, this.prop(color, owner, fade));
        if (trim) m.material.map = trim;
        this.roofProps.push({ mesh: m, hidden: false });
        m.scale.set(bw, bh, bd); m.position.set(px, top + py + bh / 2, pz); group.add(m);
        return m;
      };
      if (base && base.low < grade) {
        const drop = grade - base.low + .08;
        put((x0 + x1) / 2, -h - drop, z0 + d / 2, w, drop + .02, d, '#686574');
      }
      // 차양과 돌출 간판은 벽면의 도트 좌표에서 입체로 이어져 시점을 돌려도 떨어지지 않는다.
      if (entries) {
        this.doorways = entries;
        entries.mesh.position.set(mesh.position.x, STREET_Y, z0);
        dissolvable(entries.mesh.material, fade);
        group.add(entries.mesh);
        const upper = this.upper = cornice();
        upper.mesh.position.set(mesh.position.x, STREET_Y + lowerH, mesh.position.z);
        upper.mesh.name = 'calliope-cornice';
        dissolvable(upper.mesh.material, fade);
        group.add(upper.mesh);
        const wing = this.rearWing = calliopeRear(this.unit, lowerH);
        for (const piece of [wing.shell, wing.trim]) {
          piece.position.set(cx, STREET_Y, z0);
          dissolvable(piece.material, fade);
          group.add(piece);
        }
        const shade = this.awnings = storefrontAwnings();
        shade.mesh.scale.x = w/18;
        shade.mesh.position.set(mesh.position.x, STREET_Y, z0);
        dissolvable(shade.mesh.material, fade);
        group.add(shade.mesh);
        const unitX = w / streetSheets.calliope[0];
        const plate = (name: Plate, x: number, y: number, z: number, width: number, height: number) => {
          const [px, py] = plateSizes[name];
          const sheet = canvas(px, py);
          paintPlate(sheet.ctx, name);
          this.plates.push(sheet.map);
          const material = this.prop('#ffffff', owner + name, fade);
          material.map = sheet.map;
          const mesh = new Mesh(this.unit, material);
          mesh.scale.set(width, height, .17);
          mesh.position.set(x, STREET_Y + y + height / 2, z);
          group.add(mesh);
        };
        plate('hair', x1 - 282 * unitX, 1.91, z0 - .46, .54, 1.86);
        plate('corner', x0 + .26, 1.63, z0 - .42, .63, 5.35);
        plate('gap', x1 + .24, 1.47, z0 + .26, .46, .30);
      } else if (lot.front === 'corner') {
        const cu = this.cu = cuFittings(this.unit, w, h, d);
        cu.mesh.position.set(x1, STREET_Y, z0 + d);
        dissolvable(cu.mesh.material, fade);
        group.add(cu.mesh);
      }
      if (lot.front !== 'calliope') put((x0 + x1) / 2, 0, lot.side === 'far' ? z0 + 0.1 : z0 + d - 0.1, w, 0.3, 0.2, '#c9c4b9');
      (lot.props ?? []).forEach((kind, i) => {
        const at = roofPoint(lot, i), px = x0 + at.x, pz = z0 + d * at.z;
        if (kind === 'tank') { put(px, 0, pz, 1.4, 0.4, 1.4, '#8d9096'); put(px, 0.4, pz, 1.2, 1.2, 1.2, i % 2 ? '#d9ae48' : '#3f77b9', this.trim.tank); }
        else if (kind === 'ac') { for (let k = 0; k < 3; k++) put(px + k * 0.95, 0, pz, 0.85, 0.6, 0.45, '#e7e3dc', this.trim.ac); }
        else if (kind === 'hut') {
          put(px, 0, pz, 2.6, 1.9, 2.2, '#ddd6c9'); put(px, 1.9, pz, 2.8, 0.12, 2.4, '#b9b2a6');
          const dir = lot.side === 'far' ? -1 : 1;
          put(px - .6, 0, pz + dir * 1.115, .76, 1.44, .05, '#606875');
          put(px - .6, .96, pz + dir * 1.15, .4, .31, .03, '#424d64');
          put(px - .36, .67, pz + dir * 1.15, .1, .1, .06, '#d7bd84');
          for (let j = 0; j < 3; j++) put(px + .64, 1.28 + j * .12, pz + dir * 1.115, .65, .08, .05, '#78808c');
          const lamp = new MeshBasicMaterial({ color: officeColor('#c9c6bb') }); this.lamps.push(lamp); dissolvable(lamp, fade);
          const door = new Mesh(this.unit, lamp); door.scale.set(0.3, 0.14, 0.08); door.position.set(px - 0.6, top + 1.55, pz + (lot.side === 'far' ? -1.12 : 1.12)); group.add(door);
        }
        else { for (let k = 0; k < 3; k++) { put(px + k * 0.9, 0, pz, 0.8, 0.3, 0.55, '#f2f0ea'); put(px + k * 0.9, 0.3, pz, 0.7, 0.16, 0.45, k % 2 ? '#5e9b55' : '#7aa85a'); } }
      });
    }
    const u = this.utilities = terraceUtilities(this.unit, cx, farZ, STREET_Y, terraceStreetStudy());
    this.group.add(u.hardware, u.bulbs, u.lines);
    this.spots.push(...u.spots);
    this.lamps.push(u.bulbs.material);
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

  /** 색을 그리는 동안만, 뒤를 향한 면과 tlCutOut이 완전히 잘라낼 옥상 소품의 요청을 아낀다. */
  withVisibleFaces(camera: PerspectiveCamera, draw: () => void, cut?: { x: number; y: number }): void {
    const count = cut && cut.y >= 1 ? this.roofProps.length : 0;
    try {
      if (cut) for (let i = 0; i < count; i++) {
        const item = this.roofProps[i], mesh = item.mesh;
        // 단위 상자의 가장 앞쪽 z까지 경계 뒤에 있어야 한다. 경계의 도트와 스스로 빛나는 등은 그대로 둔다.
        const m = mesh.matrixWorld.elements;
        const zMax = m[14] + .5 * (Math.abs(m[2]) + Math.abs(m[6]) + Math.abs(m[10]));
        if (mesh.visible && zMax < cut.x - .001) {
          mesh.visible = false;
          item.hidden = true;
        }
      }
      this.faces.withVisibleFaces(camera, draw);
    } finally {
      for (let i = 0; i < count; i++) {
        const item = this.roofProps[i];
        if (item.hidden) { item.mesh.visible = true; item.hidden = false; }
      }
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
      paintFacade(b.ctx, b.lot, p, b.glass);
      if (b.lot.front === 'calliope') this.doorways?.paint(tone, i => open(b.lot.shops[i], p));
      b.map.needsUpdate = true;
      if (b.opposite) {
        if (b.lot.front === 'corner') paintCuFlank(b.flank.ctx, tone, mix);
        else paintSeogyoFlank(b.flank.ctx, b.lot, tone, false, mix, 1);
        paintSeogyoFlank(b.opposite.ctx, b.lot, tone, false, mix, -1);
        paintSeogyoFlank(b.rear.ctx, b.lot, tone, true, mix, 1);
        b.opposite.map.needsUpdate = true;
      } else {
        paintSide(b.flank.ctx, b.lot, p, false);
        paintSide(b.rear.ctx, b.lot, p, true);
      }
      b.flank.map.needsUpdate = b.rear.map.needsUpdate = true;
      paintTop(b.top, b.lot, p);
      b.topMap.needsUpdate = true;
    }
    for (const { hex, mat } of this.props.values()) mat.color.copy(officeColor(tone.snow && hex === '#c9c4b9' ? '#e8eef2' : tone.tint(hex, 0.66)));
    this.cu?.paint(tone);
    this.awnings?.paint(tone);
    this.upper?.paint(tone);
    this.rearWing?.paint(tone);
    for (const landmark of this.landmarks) landmark.paint(tone);
    this.streetDetails?.paint(tone);
    this.alleys?.paint(tone);
    this.utilities?.paint(tone);
    const lampOn = tone.n > 0.3;
    for (const lamp of this.lamps) lamp.color.copy(officeColor(lampOn ? '#ffe4a4' : tone.tint('#c9c6bb', 0.66)));
  }

  private prop(color: string, owner: string, fade: { value: number }): MeshBasicMaterial {
    const key = owner + '|' + color;
    let p = this.props.get(key);
    if (!p) { p = { hex: color, mat: new MeshBasicMaterial({ color: officeColor(color) }) }; dissolvable(p.mat, fade); this.props.set(key, p); }
    return p.mat;
  }

  private clear(): void {
    for (const map of this.plates) map.dispose();
    this.plates.length = 0;
    this.cu?.dispose(); this.cu = undefined;
    this.doorways?.dispose(); this.doorways = undefined;
    this.awnings?.dispose(); this.awnings = undefined;
    this.upper?.dispose(); this.upper = undefined;
    this.rearWing?.dispose(); this.rearWing = undefined;
    for (const landmark of this.landmarks) landmark.dispose();
    this.landmarks.length = 0;
    this.streetDetails?.dispose(); this.streetDetails = undefined;
    this.alleys?.dispose();
    this.alleys = undefined;
    this.faces.clear();
    this.roofProps.length = 0;
    for (const b of this.built) {
      b.map.dispose(); b.topMap.dispose(); b.flank.map.dispose(); b.opposite?.map.dispose(); b.rear.map.dispose(); b.glass?.mask.dispose();
      new Set(b.mesh.material as MeshBasicMaterial[]).forEach((m) => m.dispose());
    }
    this.utilities?.dispose(); this.utilities = undefined;
    for (const lamp of this.lamps) lamp.dispose();
    // 건물마다의 소품 재질은 건물과 함께 버린다(다시 세우면 새 건물의 녹는 정도에 묶인다).
    for (const { mat } of this.props.values()) mat.dispose();
    this.props.clear();
    this.built = []; this.lamps = []; this.spots = [];
    this.group.clear();
  }

  dispose(): void {
    this.clear();
    this.trim.ac.dispose(); this.trim.tank.dispose();
    this.unit.dispose();
  }
}
