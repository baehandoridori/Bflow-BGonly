/**
 * 룩 규칙 · 구조: docs/superpowers/specs/2026-12-19-office-terrace-light.md (고치기 전에 §1 과 §9 를 읽는다).
 *
 * 테라스 너머의 풍경 — 코덱스 시안(v1.165.0 terraceSky 의 makeSky · makeBlocks)의 배치와 도트를 360° 한 바퀴로 이은 그림.
 *
 * 배치(시안 그대로): 하늘 → 낮은 구릉 두 겹 → 멀리 늘어선 오피스텔 → (정면) 홍대 정문 같은 쌍둥이 동 → 몇 블록 너머의 건물 두 겹
 * (창틀 · 창의 밝은 윗줄 · 실외기 · 옥탑 · 안테나 · 옥상 화분) → 간판(노래방 · 홍대 · 만화) · 옥상 간판 VINYL · 전봇대와 전깃줄 · 골목 나무.
 * 한 시점이 시안의 한 장(640칸)을 보고, 장마다 간판 글씨와 옥상 간판 자리가 다르다(시안처럼). 건물 줄은 장의 경계에서 끊기지 않게 한 바퀴로 잇는다.
 * 먼 구릉 너머에는 실제 방위의 이정표 몇(남산타워 · 롯데타워 · 63 · 파크원 · 당인리 굴뚝 · 상암 DMC · 메세나폴리스)이 하늘빛으로 옅게 선다.
 *
 * 방향: 테라스는 길 건너 짱주먹밥 쪽(서남서, 약 243°)을 본다. 사무실의 세계에서 +z(난간 쪽)가 243°, -z 가 63° 다. 시점 0(정면)이 63°.
 * 해 · 달은 시안처럼 정면 하늘을 왼쪽에서 오른쪽으로 건너고(늘 보인다), 빛과 그림자도 그림 속 해 · 달의 방향에서 온다.
 *
 * 메모리: 풍경은 '재질 번호' 한 장(2560×220, 한 칸 2바이트 — 약 1.1MB)과 도트 구름 한 장(2560×128, 한 칸 2바이트 — 세 층)으로
 * 흐름 표(128×128, 32KB)와 함께 한 번만 만든다. 중층은 수분량을 저장해 매 장마다 새 윤곽을 만든다. 시각 · 날씨 · 계절은 재질 256개의 색표(3KB)만 바꾸고, 하늘 · 해 · 달 · 별 · 무지개 · 비행기 · 번개 · 창의 불빛
 * · 구름의 흐름은 그리는 장마다 셰이더가 계산한다. 하늘빛을 띠는 먼 것(구릉 · 오피스텔 · 쌍둥이 동 · 이정표)은 색표를 칠할 때
 * 시안의 하늘 색표(districtLight)로 섞는다.
 *
 * 화면 배율이 달라져도 같은 물리 위치의 하늘을 본다. 화면의 한 점에 한 가지 재질만 그려 윤곽을 보존한다.
 */
import { Camera, DataTexture, FloatType, LinearFilter, Mesh, NearestFilter, NoBlending, PlaneGeometry, RepeatWrapping, RGBAFormat, RGFormat, ShaderMaterial, UnsignedByteType, Vector2, Vector3, Vector4, WebGLRenderTarget } from 'three';
import type { WebGLRenderer } from 'three';
import type { TerraceTone } from './terraceSky.js';
import {
  type CloudFlow, FLOW_PERIOD, FLOW_SIZE, HIGH_ROWS, RAIN_REPEAT, RAIN_ROWS_ABOVE, RAIN_SHIFT,
  TERRACE_CLOUD_GLSL, terraceAir, terraceClouds, terraceDiscCover,
} from './terraceClouds.ts';
import { terraceFlock, terraceJet, TERRACE_FLIGHT_GLSL } from './terraceFlights.ts';
import { inkUpperCirrus, satellitePass } from './terraceUpperSky.ts';

export const VIEW_W = 2560;
/** 지평선(먼 도시의 밑동)의 줄. 그림의 줄은 시안의 줄과 같다(시안의 골목 윗변 232 보다 조금 위에서 끊는다). */
const HZ = 200;
/** 그림은 지평선 아래 20줄까지만 — 그 아래는 셰이더의 안개다. */
export const VIEW_H = HZ + 20;
/** 화면 높이를 셀 때의 한 단위(줄). 그림 높이와 따로 둔다. */
const SPAN = 300;
/** 도트 구름 그림의 높이(하늘 쪽 줄만). */
const CLOUD_H = 128;
/** 높이 1도 = 5칸. 무지개를 둘 때 쓴다. */
const EV = 5;
/** 그림 왼쪽 끝(0칸)의 방위. 시점 0 의 가운데(320칸)가 63° 가 되게 한다. */
const FROM = 18;
const DEG = VIEW_W / 360;
/** 화면 맨 윗줄이 내려가도 되는 가장 아래(시안의 하늘 — 해가 한낮에 22줄까지 오른다). */
const SKY_TOP = 6;
/** 시안의 한 장(한 시점)의 너비. */
const SEC = 640;
/** 칸의 둘째 바이트: 아래 6비트는 창의 켜짐 순서, 64 는 윗면(눈이 쌓인다), 128 은 창의 밝은 윗줄 · 비친 자리. */
const TOP = 64;
const BAND = 128;

const K_WALL = 0, K_WIN = 1, K_NEON = 2, K_BOX = 3, K_CROSS = 4, K_BEACON = 5, K_TOWER = 6, K_LAMP = 7, K_GOLD = 8, K_TREE = 9, K_SHOP = 10, K_JJ = 11;
type Rgb = [number, number, number];
/** sky: 하늘빛을 띠는 먼 것 — 칠할 때 시안의 하늘 색표(위 · 가운데 · 지평선 · 구름 · 그늘 · 원경 · 햇빛)로 색을 정하고, 바탕 빛을 곱하지 않는다. */
type Mat = { hex: string; layer: number; kind: number; on: string; sky?: (s: readonly Rgb[]) => Rgb };

/** 방위(도) → 그림의 칸. */
export function viewColumn(bearing: number): number {
  return ((((bearing - FROM) % 360) + 360) % 360) * DEG;
}
const X = (bearing: number) => Math.round(viewColumn(bearing));

type Built = { data: Uint8Array; mats: Mat[]; clouds: Uint8Array; air: Uint8Array; near: Uint8Array; nearW: number; nearH: number; wide: Uint8Array; wideW: number; wideH: number };
let built: Built | null = null;

/** 글자를 점 그림으로(흐림 없이). 간판 글씨에 쓴다. */
export function textPixels(text: string, size: number, vertical: boolean): { pts: number[]; w: number; h: number } {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return { pts: [], w: vertical ? size : text.length * size, h: vertical ? text.length * size : size };
  canvas.width = vertical ? size + 4 : text.length * (size + 2) + 4;
  canvas.height = vertical ? text.length * (size + 1) + 4 : size + 6;
  g.fillStyle = '#fff'; g.font = `bold ${size}px sans-serif`; g.textBaseline = 'top';
  if (vertical) [...text].forEach((ch, i) => g.fillText(ch, 1, 1 + i * (size + 1)));
  else g.fillText(text, 1, 1);
  const d = g.getImageData(0, 0, canvas.width, canvas.height)?.data, pts: number[] = [];
  if (!d) return { pts, w: 0, h: 0 };
  let w = 0, h = 0;
  for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
    if (d[(y * canvas.width + x) * 4 + 3] > 120) { pts.push(x, y); w = Math.max(w, x + 1); h = Math.max(h, y + 1); }
  }
  return { pts, w, h };
}

const seeded = (s: number) => () => ((s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296);
function mixHex(a: string, b: string, t: number): string {
  t = Math.min(1, Math.max(0, t));
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const lerp = (n: number) => Math.round(((x >> n) & 255) * (1 - t) + ((y >> n) & 255) * t);
  return '#' + (0x1000000 + lerp(16) * 65536 + lerp(8) * 256 + lerp(0)).toString(16).slice(1);
}
const mixRgb = (a: readonly number[], b: readonly number[], t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** 시안의 7×10 한글 도트 글씨. */
const GLYPHS: Record<string, string[]> = {
  홍: ['0011100', '1111111', '0111110', '0100010', '0111110', '0001000', '1111111', '0011100', '0100010', '0011100'],
  대: ['0000101', '1110101', '1000101', '1000101', '1000111', '1000101', '1000101', '1110101', '0000101', '0000101'],
  노: ['1000000', '1000000', '1000000', '1000000', '1111110', '0000000', '0001000', '0001000', '1111111', '0000000'],
  래: ['1110101', '0010101', '0010101', '1110101', '1000111', '1000101', '1110101', '0000101', '0000101', '0000101'],
  방: ['0000010', '1010010', '1110011', '1010010', '1110010', '0000000', '0111100', '1000010', '1000010', '0111100'],
  만: ['1110010', '1010010', '1010011', '1010010', '1110010', '0000010', '0100000', '0100000', '0111110', '0000000'],
  화: ['0100010', '1111010', '0110010', '1001010', '1001011', '0110010', '0100010', '0100010', '1111010', '0000010'],
};
/** 이정표가 서는 먼 땅(구릉 너머)의 줄. */
const FAR_BASE = 104;

function build(): Built {
  const data = new Uint8Array(VIEW_W * VIEW_H * 2);
  const mats: Mat[] = [{ hex: '#000000', layer: 0, kind: K_WALL, on: '#000000' }];
  const ids = new Map<string, number>();
  const mk = (hex: string, layer: number, kind = K_WALL, on = '#000000') => {
    const key = `${hex}|${layer}|${kind}|${on}`;
    let id = ids.get(key);
    if (id === undefined) { mats.push({ hex, layer, kind, on }); id = mats.length - 1; ids.set(key, id); }
    return id;
  };
  const skyMat = (key: string, fn: (s: readonly Rgb[]) => Rgb, kind = K_WALL, on = '#ffd48a') => {
    const k = `sky:${key}|${kind}`;
    let id = ids.get(k);
    if (id === undefined) { mats.push({ hex: '#000000', layer: 0, kind, on, sky: fn }); id = mats.length - 1; ids.set(k, id); }
    return id;
  };
  // 장식(간판 · 전봇대 · 전깃줄 · 골목 나무)은 시안처럼 자기 장(640칸) 안에만 그린다.
  let clip0 = -1e9, clip1 = 1e9;
  const put = (x: number, y: number, m: number, g = 0) => {
    x = Math.round(x); y = Math.round(y);
    if (y < 0 || y >= VIEW_H || x < clip0 || x >= clip1) return;
    const i = (y * VIEW_W + (((x % VIEW_W) + VIEW_W) % VIEW_W)) * 2;
    data[i] = m; data[i + 1] = g;
  };
  /** 시안의 rect: 칸에 맞춰 반올림한 네모. top 이면 맨 윗줄에 윗면 표시(눈). */
  const rect = (x: number, y: number, w: number, h: number, m: number, g = 0, top = false) => {
    const x0 = Math.round(x), y0 = Math.round(y), ww = Math.round(w), hh = Math.round(h);
    for (let j = 0; j < hh; j++) for (let i = 0; i < ww; i++) put(x0 + i, y0 + j, m, g | (top && j === 0 ? TOP : 0));
  };
  const oval = (x: number, y: number, rx: number, ry: number, m: number) => {
    ry = Math.max(1, Math.round(ry));
    for (let i = -ry; i <= ry; i++) { const r = Math.round(rx * Math.sqrt(1 - (i * i) / ((ry + 0.35) ** 2))); rect(x - r, y + i, r * 2 + 1, 1, m); }
  };
  const thr = seeded(424242);
  /** 창마다의 켜짐 순서(1~62). 셰이더가 밤의 깊이에 따라 켠다. */
  const lit = () => 1 + Math.floor(thr() * 62);
  /** 한 바퀴(2560칸)에 꼭 n 번 도는 물결 — 시안의 sin(x/k) 를 이음매 없이. */
  const P = (x: number, n: number) => (2 * Math.PI * n * x) / VIEW_W;
  const wrapd = (d: number) => ((((d + VIEW_W / 2) % VIEW_W) + VIEW_W) % VIEW_W) - VIEW_W / 2;

  // ── 낮은 구릉 두 겹(시안: 지평선 빛과 원경 빛 사이) ──
  {
    const r = seeded(911);
    for (let k = 0; k < 2; k++) {
      const m = skyMat(`hill${k}`, (s) => mixRgb(s[2], s[5], 0.47 + 0.36 * k));
      for (let x = 0; x < VIEW_W; x += 2) {
        const y = Math.round(86 + 9 * k + 6 * Math.sin(P(x, 11) + 4 * k) + 6 * Math.cos(P(x, 6)) + 1.3 * Math.sin(P(x, 81)) + r() * 1.8);
        rect(x, y, 2, HZ + 4 - y, m);
      }
    }
  }

  // ── 먼 이정표(실제 방위, 구릉 너머 하늘빛으로) ──
  const farWall = skyMat('far', (s) => mixRgb(s[5], s[2], 0.08));
  const farLight = skyMat('farL', (s) => mixRgb(s[5], [240, 236, 226], 0.3));
  const farWin = skyMat('farWin', (s) => mixRgb(mixRgb(s[5], s[2], 0.2), s[1], 0.5), K_WIN);
  const beacon = mk('#7a4a4a', 1, K_BEACON, '#ff4a3a');
  const tower = (bearing: number, h: number, w: number, m = farWall, top = true) => {
    const x0 = X(bearing) - Math.floor(w / 2);
    for (let i = 0; i < w; i++) for (let y = FAR_BASE - h; y < HZ; y++) put(x0 + i, y, m, y === FAR_BASE - h ? TOP : 0);
    for (let y = FAR_BASE - h + 2; y < FAR_BASE; y += 3) for (let i = 1; i < w - 1; i += 2) put(x0 + i, y, farWin, lit());
    if (top) put(x0 + Math.floor(w / 2), FAR_BASE - h - 1, beacon);
  };
  { // 남산 N서울타워: 구릉 위
    const x = X(91), b = 96, lamp = skyMat('tower', (s) => mixRgb(s[5], [240, 236, 226], 0.45), K_TOWER, '#8ec8ff');
    for (let y = b - 24; y < b; y++) { put(x, y, farLight); put(x + 1, y, farLight); }
    for (let y = b - 29; y < b - 23; y++) for (let i = -2; i <= 3; i++) put(x + i, y, lamp);
    for (let y = b - 40; y < b - 29; y++) put(x, y, farLight);
    put(x, b - 41, beacon);
  }
  { const x = X(105); for (let y = 0; y < 26; y++) { const hw = y < 6 ? 0 : y < 16 ? 1 : 2; for (let i = -hw; i <= hw; i++) put(x + i, FAR_BASE - 26 + y, farLight); } } // 롯데월드타워
  { // 63빌딩: 위로 갈수록 좁아지는 금빛 유리
    const x0 = X(156), gold = mk('#b48c3c', 1, K_GOLD, '#ffd36a');
    for (let y = FAR_BASE - 40; y < HZ; y++) { const hw = Math.round(2 + Math.min(1, (y - (FAR_BASE - 40)) / 46) * 3); for (let i = -hw; i <= hw; i++) put(x0 + i, y, gold, y === FAR_BASE - 40 ? TOP : 0); }
    put(x0, FAR_BASE - 41, beacon);
  }
  tower(169.4, 50, 8); tower(171.2, 43, 8); tower(173.6, 36, 6); tower(175, 30, 6); // 파크원 · IFC
  tower(237, 30, 4, farWall, false); tower(238.3, 33, 4); tower(239.6, 28, 4, farWall, false); // 목동
  tower(250.8, 40, 8, farLight); tower(252.6, 46, 8, farLight); tower(254.5, 42, 8, farLight); // 메세나폴리스(합정)
  tower(311.8, 34, 7); tower(313.9, 40, 7); tower(316.4, 28, 8); tower(318.4, 24, 6, farWall, false); // 상암 DMC
  { // 당인리 발전소 굴뚝(연기는 셰이더가)
    const red = skyMat('stackR', (s) => mixRgb(s[5], [184, 82, 74], 0.55));
    for (const [b, h] of STACK_SPOTS) { const x0 = X(b); for (let y = FAR_BASE - h; y < HZ; y++) { const band = y - (FAR_BASE - h) < 12 && Math.floor((y - (FAR_BASE - h)) / 3) % 2 === 0; put(x0, y, band ? red : farLight); put(x0 + 1, y, band ? red : farLight); } put(x0, FAR_BASE - h - 1, beacon); }
  }

  // ── 멀리 늘어선 오피스텔(시안 그대로: 좁고 높은 몸, 윗변 한 줄, 옥탑, 드문드문한 창) ──
  {
    const r = seeded(4119);
    const bodies = [0, 1, 2, 3].map((q) => skyMat(`ot${q}`, (s) => mixRgb(s[5], s[2], q * 0.13)));
    const roofs = [0, 1, 2, 3].map((q) => skyMat(`otr${q}`, (s) => mixRgb(mixRgb(s[5], s[2], q * 0.13), s[2], 0.5)));
    const win = skyMat('otWin', (s) => mixRgb(mixRgb(s[5], s[2], 0.2), s[1], 0.5), K_WIN);
    for (let i = 0; i < VIEW_W;) {
      const w = Math.floor(4 + r() * 15), h = Math.floor(7 + r() * 24), y = 106 - h + Math.floor(6 * Math.sin(P(i, 14))), q = Math.min(3, Math.floor(r() * 4));
      rect(i, y, w, h + 16, bodies[q]); rect(i, y, w, 1, roofs[q], 0, true); rect(i + 2, y - r() * 4, w / 3, 5, bodies[q], 0, true);
      for (let a = i + 2; a < i + w - 1; a += 3) for (let j = y + 3; j < y + h; j += 4) if (r() < 0.31) put(a, j, win, lit());
      i += w + Math.floor(r() * 3);
    }
  }

  // ── 정면: 캠퍼스 정문을 연상시키는 쌍둥이 동과 위층을 잇는 연결층(시안 그대로) ──
  {
    const DARK: Rgb = [52, 55, 83];
    const dark = skyMat('archD', (s) => mixRgb(s[5], DARK, 0.42)), face = skyMat('archF', (s) => mixRgb(s[5], s[2], 0.16));
    const row = skyMat('archR', (s) => mixRgb(mixRgb(s[5], DARK, 0.42), s[5], 0.28));
    const win = skyMat('archW', (s) => mixRgb(mixRgb(s[5], DARK, 0.42), s[5], 0.28), K_WIN, '#fcd697');
    const bridge = skyMat('archB', (s) => mixRgb(s[5], s[2], 0.1), K_WIN, '#ffe299');
    const r = seeded(3301), x = 153, y = 53;
    for (const j of [x, x + 35]) {
      rect(j, y, 19, 77, face); rect(j + 14, y, 5, 76, dark); rect(j + 2, y - 2, 16, 2, dark, 0, true);
      for (let k = 4; k < 62; k += 4) {
        rect(j + 1, y + k, 12, 2, row);
        if (r() > 0.5) rect(j + Math.round(r() * 8) + 1, y + k, 4, 1, win, lit());
      }
      for (let a = 2; a < 14; a += 4) rect(j + a, y + 4, 1, 51, face);
    }
    rect(x + 14, y + 3, 21, 10, face, 0, true); rect(x + 14, y + 6, 21, 4, dark);
    for (let i = 0; i < 4; i++) rect(x + 16 + i * 5, y + 7, 2, 2, bridge, lit());
    rect(x + 14, y + 13, 21, 2, dark);
  }

  // ── 몇 블록 너머의 건물 두 겹(시안의 building): 뒤 겹은 원경 빛에 반쯤 묻히고, 앞 겹은 창틀 · 실외기 · 옥탑 · 화분까지 ──
  const BASES = ['#c58773', '#9a8991', '#d1bfad', '#af6757', '#d89e7e', '#758699', '#bea897'];
  const DARK = '#373850', LOW = '#f3ead8', FAR = '#9cbccb';
  const leaves = ['#264652', '#336159', '#4c815e', '#7c9f63', '#a5b675'].map((h) => mk(h, 3, K_TREE));
  const foliage = (x: number, y: number, r: number, seed: number) => {
    const rng = seeded(seed);
    for (let i = 0; i < r * 2; i++) {
      const u = rng() * 2 - 1, v = (rng() * 2 - 1) * Math.sqrt(1 - u * u), a = Math.round(x + u * r), b = Math.round(y + v * r * 0.72), s = Math.round(2 + rng() * r * 0.29);
      const k = Math.min(3, Math.max(0, 1 - Math.floor(v * 2 + rng() - 0.6)));
      rect(a - s, b - s * 0.5, s * 2, s, leaves[k], 0, true); rect(a - s * 0.6, b - s * 0.8, s * 1.1, s * 1.5, leaves[k], 0, true);
      for (let j = 0; j < 5; j++) rect(a + rng() * s * 2 - s, b - rng() * s, 1 + Math.floor(rng() * 4), 2, leaves[k + 1]);
    }
  };
  const rowRng = seeded(80417);
  const ac = (x: number, y: number, layer: number) => {
    const edge = mk('#56556a', layer);
    rect(x, y, 13, 7, edge); rect(x, y, 12, 6, mk('#cec7bd', layer), 0, true); rect(x + 2, y + 1, 4, 4, mk('#7e8188', layer));
    rect(x + 3, y + 2, 2, 2, mk('#aaabab', layer)); rect(x + 8, y + 1, 3, 1, edge); rect(x + 8, y + 3, 3, 1, edge);
  };
  const building = (x: number, y: number, w: number, i: number, back: boolean) => {
    const rng = rowRng, layer = back ? 1 : 2, base = BASES[i % 7];
    const wall = mk(base, layer), deepHex = mixHex(base, DARK, 0.44), deep = mk(deepHex, layer), rimHex = mixHex(base, LOW, 0.52), rim = mk(rimHex, layer);
    const glass = mk(mixHex(DARK, FAR, back ? 0.62 : 0.36), layer, K_WIN), dark = mk(DARK, layer);
    rect(x, y, w, VIEW_H - y, wall); rect(x + w - 6, y, 6, VIEW_H - y, deep);
    if (!back) {
      const texL = mk(mixHex(base, rimHex, 0.36), layer), texD = mk(mixHex(base, deepHex, 0.36), layer);
      for (let j = 0; j < 80; j++) rect(x + 1 + rng() * (w - 12), y + 3 + rng() * 106, 6, 1, rng() > 0.5 ? texL : texD);
    }
    for (let j = y + 6; j < VIEW_H; j += back ? 8 : 12) {
      if (!back) rect(x, j - 2, w, 1, deep);
      for (let a = x + 4; a < x + w - 8; a += back ? 6 : 9) {
        rng(); // 시안의 '켜진 창' 뽑기 자리(켜짐은 셰이더가 정한다) — 난수 순서를 시안과 같게 둔다.
        const W = back ? 3 : 6, H = back ? 4 : 6, th = lit();
        rect(a - 1, j, W + 1, H + 1, deep);
        rect(a, j, W, H, glass, th);
        rect(a, j, W, 2, glass, th | BAND);
        if (!back) {
          rect(a + 3, j, 1, H, deep); rect(a - 1, j + H, W + 2, 1, rim);
          rect(a + 1, j + 1, 2, 3, glass, th | BAND);
          if (rng() < 0.055 && a + 12 < x + w) ac(a - 1, j + 3, layer);
        }
      }
    }
    if (i % 3 !== 2) {
      rect(x + w * 0.29, y - 7, w * 0.46, 7, deep, 0, true);
      rect(x + w * 0.29, y - 8, w * 0.46, 1, rim, 0, true);
      rect(x + w * 0.62, y - 6, 3, 6, glass, lit());
    }
    if (i % 3 === 1) { rect(x + 7, y - 13, 1, 13, dark); rect(x + 3, y - 12, 8, 1, dark); rect(x + 4, y - 10, 8, 1, dark); }
    if (!back && i % 2 === 0) ac(x + 6, y - 7, layer);
    rect(x - 1, y, w + 2, 2, deep); rect(x - 1, y - 1, w + 2, 1, rim, 0, true);
    if (!back && i % 3 === 0) foliage(x + w - 6, y + 2, 9, i * 6 + 77);
  };
  // 뒤 겹: 낮은 언덕을 따라 출렁인다.
  for (let x = 0, i = 0; x < VIEW_W; i++) {
    const w = Math.floor(14 + rowRng() * 18);
    building(x, Math.floor(103 + 31 * rowRng() + 7 * Math.sin(P(x, 8))), w, i, true); x += w;
  }
  // 앞 겹: 골목의 빈틈을 남기고 기존 전봇대와 간판이 있는 두 곳은 높게 세운다.
  const bump = (x: number) => {
    let b = 0;
    for (let s = 0; s < 4; s++) b = Math.max(b, 1 - Math.abs(wrapd(x - (s * SEC + 19))) / 116, 1 - Math.abs(wrapd(x - (s * SEC + 610))) / 96);
    return b;
  };
  for (let x = 0, i = 0; x < VIEW_W; i++) {
    const w = Math.floor(21 + rowRng() * 29);
    building(x, Math.floor(139 + 26 * rowRng() - bump(x) * 23), w, i, false); x += w;
  }

  // ── 장마다의 장식(시안의 makeBlocks 뒤쪽): 간판 · 옥상 간판 · 전봇대 · 전깃줄 · 골목 나무 ──
  const dark = mk(DARK, 3), edge = mk('#56556a', 3);
  const glyphText = (text: string, x: number, y: number, m: number, vertical: boolean) => {
    [...text].forEach((ch, i) => (GLYPHS[ch] ?? []).forEach((row, k) => [...row].forEach((p, j) => {
      if (p === '1') put(x + j + (vertical ? 0 : i * 9), y + k + (vertical ? i * 12 : 0), m);
    })));
  };
  const sign = (x: number, y: number, text: string, col: string, vertical = true) => {
    const w = vertical ? 13 : text.length * 9 + 4, h = vertical ? text.length * 12 + 4 : 16;
    rect(x + 1, y + 1, w + 1, h + 1, dark);
    rect(x, y, w, h, mk(mixHex(col, DARK, 0.32), 3), 0, true);
    rect(x + 1, y + 1, w - 2, h - 2, mk(mixHex(col, DARK, 0.86), 3));
    glyphText(text, x + 3, y + 3, mk(col, 3, K_NEON, mixHex(col, '#ffffff', 0.39)), vertical);
  };
  const roofSign = (x: number, y: number) => {
    rect(x + 3, y + 10, 2, 29, dark); rect(x + 39, y + 10, 2, 29, dark);
    rect(x, y, 45, 15, dark, 0, true); rect(x + 1, y + 1, 43, 13, mk('#924b5f', 3)); rect(x + 2, y + 2, 41, 11, dark);
    const c = mk('#f7bbb6', 3, K_NEON, '#ff97a4');
    const pats: Record<string, string> = { V: '101101101101010', I: '111010010010111', N: '101111111111101', Y: '101101010010010', L: '100100100100111' };
    [...'VINYL'].forEach((ch, i) => { const pat = pats[ch]; for (let k = 0; k < 15; k++) if (pat[k] === '1') put(x + 14 + 5 * i + (k % 3), y + 5 + Math.floor(k / 3), c); });
    oval(x + 8, y + 7, 4, 4, c); oval(x + 8, y + 7, 2, 2, dark); put(x + 8, y + 7, c);
  };
  const wires = (x: number, y: number, x2: number, y2: number, sag: number) => {
    for (let q = 0; q < x2 - x; q++) { const u = q / (x2 - x); rect(x + q, y + (y2 - y) * u + sag * 4 * u * (1 - u), 1, 1, dark); }
  };
  const insulator = mk('#bec3c6', 3), coil = mk('#acacb6', 3), red = mk('#7a3a36', 3, K_BEACON, '#e77465');
  for (let s = 0; s < 4; s++) {
    const o = s * SEC - 145, rng = seeded(80417 + s * 455);
    clip0 = s * SEC; clip1 = s * SEC + SEC;
    sign(o + 181, 124, s % 2 ? '만화' : '노래방', '#ff86aa');
    sign(o + 686, 141, s === 2 ? '만화' : '홍대', '#ffd181', false);
    sign(o + 747, 116, '만화', '#8ae8d8');
    if (s !== 1) roofSign(o + 254 + s * 70, 128);
    for (const bx of [109, 221, 370, 605, 728, 802]) {
      const x = o + bx, y = bx === 221 ? 99 : bx === 728 ? 84 : 121 + Math.round(rng() * 21);
      if (bx === 221 || bx === 728) {
        rect(x, y, 3, 178, edge); rect(x + 2, y, 1, 178, dark);
        for (let i = 5; i < 22; i += 10) {
          rect(x - 8, y + i, 19, 2, dark, 0, true);
          for (let k = -7; k <= 9; k += 5) { rect(x + k, y + i - 4, 2, 4, dark); rect(x + k, y + i - 4, 2, 1, insulator, 0, true); }
        }
        // 배선함과 주름진 변압기, 애자에서 내려오는 짧은 인입선.
        rect(x - 6, y + 24, 6, 12, dark, 0, true);
        rect(x - 5, y + 25, 5, 10, edge);
        rect(x - 4, y + 26, 1, 9, coil);
        for (let j = 26; j < 35; j += 3) rect(x - 6, y + j, 6, 1, dark);
        wires(x - 7, y + 17, x - 3, y + 24, 1);
        wires(x + 2, y + 16, x + 8, y + 13, 11);
        rect(x + 3, y + 30, 6, 7, dark, 0, true);
        rect(x + 4, y + 31, 4, 5, edge);
        rect(x + 4, y + 31, 3, 1, insulator, 0, true);
        rect(x + 6, y + 37, 1, 4, dark);
        wires(x + 2, y + 38, x + 7, y + 39, 4);
      } else {
        rect(x, y, 1, 22, dark); rect(x - 2, y + 3, 5, 1, dark); put(x, y, red);
      }
    }
    for (const [x, y, u, v, d] of [[0, 59, 221, 71, 19], [0, 69, 221, 81, 21], [221, 76, 385, 111, 12], [587, 118, 728, 58, 11], [728, 58, 929, 76, 22], [728, 67, 929, 78, 23]]) {
      wires(o + x, y + 30, o + u, v + 30, d); wires(o + x, y + 33, o + u, v + 32, d + 2);
    }
    for (const bx of [65, 135, 196, 363, 673, 751, 835]) {
      rect(o + bx, 183, 3, 53, dark); foliage(o + bx, 186, 18, bx + s * 1009); foliage(o + bx + 7, 197, 10, bx + 32 + s * 1009);
    }
  }
  clip0 = -1e9; clip1 = 1e9;

  const clouds = terraceClouds(VIEW_W, CLOUD_H);
  inkUpperCirrus(clouds, VIEW_W, CLOUD_H);
  return { data, mats, clouds, air: terraceAir(), ...glowMaps(data, mats) };
}
/** 당인리 발전소 굴뚝: 방위와 높이. */
const STACK_SPOTS = [[203.4, 44], [204.6, 41]] as const;

/** 바람: 1 을 가운데로 0.3~1.7 배를 오가는 세기(돌풍)의 적분 — 흐른 거리. */
function windRun(t: number): number {
  return t + (0.45 / 0.031) * (1 - Math.cos(0.031 * t)) + (0.25 / 0.117) * (Math.cos(1) - Math.cos(0.117 * t + 1));
}
function windNow(t: number): number { return 1 + 0.45 * Math.sin(0.031 * t) + 0.25 * Math.sin(0.117 * t + 1); }
/** 층마다 흐르는 빠르기(먼 층 1). */
const LAYER_SPEED = [1, 1.7, 2.8];

/**
 * 밤에 불빛이 번지는 지도 둘: 4칸마다 한 점(가까운 번짐)과 16칸마다 한 점(넓은 번짐). 채널은 간판 · 창 · 가게 · 등.
 * 그릴 때 부드럽게 늘려(선형) 읽으므로, 작게 만들어도 둘레의 벽과 하늘이 고르게 물든다.
 */
function glowMaps(data: Uint8Array, mats: Mat[]) {
  const channel = (kind: number) => kind === K_NEON || kind === K_BOX ? 0 : kind === K_WIN ? 1 : kind === K_SHOP || kind === K_JJ ? 2
    : kind === K_LAMP || kind === K_BEACON || kind === K_TOWER || kind === K_CROSS || kind === K_GOLD ? 3 : -1;
  const shrink = (w: number, h: number, sx: number, sy: number, read: (x: number, y: number, c: number) => number) => {
    const out = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
      let sum = 0;
      for (let j = 0; j < sy; j++) for (let i = 0; i < sx; i++) sum += read(x * sx + i, y * sy + j, c);
      out[(y * w + x) * 4 + c] = sum / (sx * sy);
    }
    return out;
  };
  const blur = (src: Float32Array, w: number, h: number, r: number) => {
    const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
      let s = 0; for (let k = -r; k <= r; k++) s += src[(y * w + ((x + k + w) % w)) * 4 + c];
      tmp[(y * w + x) * 4 + c] = s / (2 * r + 1);
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
      let s = 0; for (let k = -r; k <= r; k++) s += tmp[(Math.min(h - 1, Math.max(0, y + k)) * w + x) * 4 + c];
      out[(y * w + x) * 4 + c] = s / (2 * r + 1);
    }
    return out;
  };
  const bytes = (src: Float32Array, gain: readonly number[]) => {
    const out = new Uint8Array(src.length);
    for (let i = 0; i < src.length; i++) out[i] = Math.min(255, Math.round(src[i] * gain[i & 3] * 255));
    return out;
  };
  const kinds = mats.map((m) => channel(m.kind));
  const nearW = VIEW_W / 4, nearH = VIEW_H / 4;
  const fine = shrink(nearW, nearH, 4, 4, (x, y, c) => { const k = kinds[data[(y * VIEW_W + x) * 2]]; return k === c ? 1 : 0; });
  const near = blur(blur(fine, nearW, nearH, 1), nearW, nearH, 1);
  const wideW = nearW / 4, wideH = Math.floor(nearH / 3);
  const wide = blur(shrink(wideW, wideH, 4, 3, (x, y, c) => fine[(y * nearW + x) * 4 + c]), wideW, wideH, 2);
  return { near: bytes(near, [2.4, 0.9, 2.2, 4.5]), nearW, nearH, wide: bytes(wide, [3, 1.1, 2.6, 4]), wideW, wideH };
}

// ── 해 · 달: 서울(북위 37.5°)의 대략적인 길. 해 뜨고 지는 시각은 terraceSky 의 표와 같다 ──
const RISE = [463, 438, 402, 355, 322, 312, 326, 350, 376, 404, 434, 458];
const SET = [1055, 1092, 1123, 1153, 1181, 1196, 1192, 1164, 1121, 1076, 1044, 1036];
export function terraceSun(minutes: number, month: number): { az: number; e: number } {
  const rise = RISE[month], set = SET[month], doy = month * 30.4 + 15;
  const decl = 23.44 * Math.sin((2 * Math.PI * (doy - 81)) / 365), top = 52.5 + decl, span = 90 + 1.3 * decl;
  const m = ((minutes % 1440) + 1440) % 1440;
  if (m >= rise && m <= set) { const f = (m - rise) / (set - rise); return { e: Math.sin(Math.PI * f) * top, az: 180 + (f - 0.5) * 2 * span }; }
  const f = ((m - set + 1440) % 1440) / (1440 - (set - rise));
  return { e: -Math.sin(Math.PI * f) * (52.5 - decl), az: (180 + span + f * (360 - 2 * span)) % 360 };
}
/** 오늘의 달 위상(0 = 삭, 0.5 = 보름). */
function moonPhase(at: number): number { return ((((at / 864e5 - 10962.76) / 29.530588) % 1) + 1) % 1; }


const hex3 = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix3 = (a: readonly number[], b: readonly number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cl = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const ss = (a: number, b: number, v: number) => { const t = cl((v - a) / (b - a)); return t * t * (3 - 2 * t); };
function seasonLeaf(c: [number, number, number], month: number): [number, number, number] {
  if (month === 3) return mix3(c, [226, 186, 200], 0.42);                // 4월: 벚꽃
  if (month === 2 || month === 4) return mix3(c, [150, 196, 112], 0.3);
  if (month >= 5 && month <= 7) return mix3(c, [52, 110, 60], 0.25);
  if (month === 8) return mix3(c, [150, 150, 70], 0.2);
  if (month === 9 || month === 10) return mix3(c, month === 9 ? [214, 116, 52] : [178, 116, 70], 0.55); // 단풍
  return mix3(c, [128, 112, 100], 0.6);                                   // 겨울: 마른 가지
}

// ── 밤의 하늘: 시안의 밤빛(남보라) 그대로, 자정을 지나면 더 짙은 남색으로 가라앉는다(새벽 두세 시가 가장 짙다) ──
const DEEP: readonly [number, number, number] = [0.7, 0.74, 0.86];
function deepNight(minutes: number, n: number): number {
  const m = ((minutes % 1440) + 1440) % 1440;
  return n * cl(Math.cos(((m - 150) / 1440) * 2 * Math.PI) * 1.3) * 0.75;
}
/**
 * 그림 속 해 · 달의 길(시안 그대로): 뜨기 전 32분부터 진 뒤 34분까지 보이고, 정면 하늘을 왼쪽(138칸)에서 오른쪽(478칸)으로 건너며
 * 한낮에 22줄까지 오른다(달은 29줄). f 는 길의 몇 분의 몇, seen 은 보이는 정도(뜨고 질 때 옅어진다).
 */
export function terraceStageArc(minutes: number, month: number, moon = false): { f: number; seen: number; column: number; row: number; az: number } {
  const rise = RISE[month], set = SET[month], m = ((minutes % 1440) + 1440) % 1440;
  const f = cl((m - rise) / (set - rise)), seen = cl((m - rise + 32) / 32) * cl((set + 34 - m) / 34);
  const column = 138 + f * 340, row = 84 - (moon ? 55 : 62) * Math.sin(Math.PI * f);
  return { f, seen, column, row, az: FROM + column / DEG };
}
/** 당인리 발전소 굴뚝 꼭대기(연기가 오르는 곳). */
const STACKS = STACK_SPOTS.map(([b, h]) => [viewColumn(b) + 1, FAR_BASE - h]);

// 그림 아래쪽은 골목 뒤에, 높은 쪽은 골목 위에 그린다. 좁은 경계만 겹쳐 같은 풍경으로 잇는다.
// 하늘을 그리는 세 경로가 하나의 GPU 프로그램을 쓴다. 줌을 처음 바꿀 때 큰 구름 셰이더를
// 다시 링크하면 첫 프레임이 멈춘다. -1은 도트 표, 0은 하층, 1은 지평선 위 합성이다.
const VERTEX = `
 uniform float skyPass;
 varying vec2 vUv;
 uniform vec2 skylineBand;
 void main(){
  vUv=uv;
  if(skyPass>0.)vUv.y=mix(skylineBand.x,1.,uv.y);
  else if(skyPass==0.)vUv.y*=skylineBand.y;
  gl_Position=vec4(position.x,vUv.y*2.-1.,.9999,1.);
 }
`;
// 원경을 바로 그릴 때와 이미 칠한 점을 읽을 때 같은 식으로 그 점을 고른다.
const SKY_POINT = `
  vec4 fr=frame;
  float u=fr.x+vUv.x*fr.z, v=fr.y+vUv.y*fr.w;
  float x=floor(fract(u)*W), y=floor((1.-v)*SPAN);
`;
const SKY_OUTPUT = `
  gl_FragColor=vec4(col,skyPass>0.?smoothstep(skylineBand.x,skylineBand.y,vUv.y):1.);
`;
const SKY_READ = `
 uniform float skyPass;
 uniform sampler2D skyDots;
 uniform vec2 skyOrigin,skylineBand;
 uniform vec4 frame;
 varying vec2 vUv;
 const float W=${VIEW_W}.,SPAN=${SPAN}.;
 void main(){
  ${SKY_POINT}
  if(x<skyOrigin.x)x+=W;
  vec3 col=texelFetch(skyDots,ivec2(vec2(x,y)-skyOrigin),0).rgb;
  ${SKY_OUTPUT}
 }`;
const FRAGMENT = `
 uniform float skyPass;
 uniform vec2 skyOrigin;
 uniform sampler2D viewMap,palette,glowNear,glowWide,cloudMap;
 uniform vec4 frame,sun,moon,plane,bolt,bow,glowLevel,meteor,satellite;
 uniform float distanceHaze;
 uniform vec2 skylineBand;
 uniform vec3 farColor,skyTop,skyMid,skyLow,cloudLit,cloudShade,cityGlow,ambient,hazeColor,sunColor,sunDisc,sunGlow,floorTop,floorDeep;
 uniform vec3 drifts;
 uniform float bob,cloudAlpha,overcast,curtain;
 uniform float lights,night,dusk,seconds,stars,starTime,snow,flash,fog,clock,birds,smoke,mist;
 varying vec2 vUv;
 const float W=${VIEW_W}.,H=${VIEW_H}.,HZ=${HZ}.,SPAN=${SPAN}.,CH=${CLOUD_H}.;
 float hash(vec2 p){vec3 k=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));k+=dot(k,k.yzx+33.33);return fract((k.x+k.y)*k.z);}
 float wrapd(float a,float b){float d=a-b;return d-W*floor(d/W+.5);}
 // 밤에 간판 · 창 · 가게 · 등의 불빛이 둘레로 번진 빛(가까운 번짐 + 넓은 번짐).
 vec3 glowAt(vec2 uv,float wide){
  vec4 g=texture2D(glowNear,uv)+texture2D(glowWide,uv)*wide;
  return g.r*vec3(1.,.45,.66)*glowLevel.x+g.g*vec3(1.,.72,.42)*glowLevel.y+g.b*vec3(1.,.86,.66)*glowLevel.z+g.a*vec3(1.,.58,.36)*glowLevel.w;
 }
 // 하늘: 두 줄씩 끊어 칠한 그러데이션(시안 그대로 — 위 · 가운데 · 지평선 세 빛을 지평선 위 104줄에 걸쳐 섞는다).
 vec3 skyAt(float y){float t=clamp(floor(y/2.)*2./104.,0.,1.);vec3 c=t<.56?mix(skyTop,skyMid,t/.56):mix(skyMid,skyLow,(t-.56)/.44);
  float high=smoothstep(0.,110.,max(0.,-floor(y/3.)*3.));
  return c*(1.-high*(.14+night*.19))+cityGlow*exp(-max(0.,HZ-y)/26.);}
 // 시안의 둥근 도트(oval): 줄마다 반올림한 반폭.
 bool oval(float dx,float dy,float r){return abs(dy)<=r&&abs(dx)<=floor(r*sqrt(max(0.,1.-dy*dy/((r+.35)*(r+.35))))+.5);}
 const float TB[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
 float bayer4(vec2 p){ivec2 q=ivec2(mod(floor(p),4.));return (TB[q.x+q.y*4]+.5)/16.;}
 float vn1(float p){float i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(hash(vec2(i,7.)),hash(vec2(i+1.,7.)),f);}
 ${TERRACE_FLIGHT_GLSL}
 // 도트 구름의 세 층. 중층은 5비트 모두 수분량이다.
 int cloudBits(float cx,float cy){
  if(cy<0.||cy>=CH)return 0;
  vec2 s=texture2D(cloudMap,vec2((mod(floor(cx),W)+.5)/W,(cy+.5)/CH)).rg;
  return int(s.r*255.+.5)+(int(s.g*255.+.5)<<8);
 }
 ${TERRACE_CLOUD_GLSL}
 vec2 cloudLayer(float L,float cx,float cy){
  if(L==1.)return growingCloud(vec2(cx,cy));
  vec2 wave=texture2D(airMap,vec2(cx*11./W,cy/132.)+growth.x*vec2(6.,-7.)).rg-.5;
  // 상공의 꼬리가 풀리는 결, 비구름의 낮아지는 밑면을 서로 다른 비율로 움직인다.
  if(L<.5)cx+=floor(wave.y*12.+.5);
  cy+=floor(wave.x*(L<.5?5.:14.)+.5);
  float row=L<.5?cy+${HIGH_ROWS}.:floor(max(cy,0.)+min(cy,0.)*2./5.)+${RAIN_ROWS_ABOVE}.;
  // 작은 창에는 기존 상층의 빈 곳에만 가닥이 보인다. 더 높은 곳은 가로로 엇갈려 이음매를 감춘다.
  float strip=L<.5&&row<0.?ceil(-row/CH):0.;
  if(strip>0.){row+=strip*CH;cx+=853.*strip;}
  if(L>1.5&&row<0.){
   float above=ceil(-row/${RAIN_REPEAT}.);
   row+=${RAIN_REPEAT}.*above;
   cx+=${RAIN_SHIFT}.*above;
  }
  int cell=cloudBits(cx,row);
  int bits=(cell>>(5*int(L)))&31;
  if(L<.5&&(strip>0.||(bits&7)==0)){
   if((cell>>15)==0)return vec2(0.);
   float density=clamp(.19+.58*wave.y+.17*wave.x,0.,.39);
   return vec2(wave.x>.12?5.:7.,density*(1.-.82*overcast));
  }
  float tone=float(bits&7);
  if(tone<.5)return vec2(0.);
  float k=float(bits>>3);
  float weight=L<.5?(.13+.115*k)*clamp(.79+wave.y*2.7+growth.y*.23,0.,1.55):.49+.15*k;
  if(L>1.5&&cy>20.)weight*=clamp(1.+wave.y*1.2,.54,1.);
  if(L<.5&&tone==1.)weight*=.75;
  return vec2(tone,weight*(tone==2.?.49:1.));
 }
 vec3 cloudPaint(vec3 col,vec2 c,float a,float light,float silver){
  if(c.x<.5||a<=0.)return col;
  float value=c.x==1.?.9:c.x==2.?.57:c.x==3.?0.:c.x==4.?.52:c.x==5.?1.:c.x==6.?.27:.81;
  // 구름 속 파란 반사광, 볕에 씻긴 윗면과 노을의 금빛 가장자리를 따로 칠한다.
  vec3 base=mix(cloudShade,skyTop,.21+.11*overcast+.23*dusk);
  vec3 top=mix(cloudLit,sunDisc,(.06+.44*dusk)*light);
  vec3 paint=mix(base,top,value*(1.-night*.47));
  if(c.x==5.)paint=mix(paint,sunDisc,light*.24+dusk*.15);
  if(c.x==3.)paint=mix(paint,skyTop,.2+.1*overcast);
  paint=mix(paint,skyLow,.21*light*dusk);
  paint=mix(paint,vec3(.84,.88,1.),silver*value*value*.36);
  return mix(col,paint,c.y*a*(1.-night*.28));
 }
 // 지평선 아래: 먼 도시 대신 옅은 안개. 두 점 무늬로 끊어 칠하고, 낮게 깔린 안개 줄이 천천히 흐른다.
 vec3 floorAt(float x,float y,float bay,vec2 uv){
  float t=clamp((y-HZ)/120.,0.,1.);
  t=floor(t*18.+bay)/18.;
  vec3 c=mix(mix(floorTop,farColor,.65),floorDeep,.23+t*.77);
  c+=cityGlow*.7*exp(-max(0.,y-HZ)/30.);
  c+=glowAt(uv,1.4)*night*.35*exp(-max(0.,y-H)/24.);
  float k=float(cloudBits(x+floor(drifts.x*.45),mod(y-HZ+24.,CH))&7);
  if(k>.5&&k<2.5)c=mix(c,floorTop*1.05+cityGlow*.6,.2);
  return c;
 }
 void main(){
  ${SKY_POINT}
  if(skyPass<0.){
   x=skyOrigin.x+floor(gl_FragCoord.x);
   y=skyOrigin.y+floor(gl_FragCoord.y);
   if(x>=W)x-=W;
  }
  float bay=mod(mod(x,2.)*2.+mod(y,2.)*3.,4.)/4.;
  vec2 uv=vec2((x+.5)/W,(clamp(y,0.,H-1.)+.5)/H);
  float m=0.,g=0.;
  if(y>=0.&&y<H){vec2 s=floor(texture2D(viewMap,uv).rg*255.+.5);m=s.x;g=s.y;}
  vec3 col;
  if(m<.5&&y>HZ){
   col=floorAt(x,y,bay,uv);
  }else if(m<.5){
   col=skyAt(y);
   // 별의 위치와 밝기를 따로 뽑는다. 별 대부분은 그대로 두고 일부만 서로 다른 시간 간격으로 흔들린다.
   if(stars>0.&&y<HZ-16.){
    vec2 p=vec2(x,y);
    if(hash(p*1.37)>.9978){
     float magnitude=hash(p+vec2(127.,-53.));
     float intensity=.088+.56*magnitude*magnitude*magnitude;
     float rate=hash(p+vec2(11.,29.));
     if(rate>.8){
      float epoch=hash(p+vec2(-41.,37.))*743.;
      float t=starTime*(.32+.61*hash(p+vec2(19.,127.)));
      float air=.72*vn1(epoch+t)+.28*vn1(epoch*.67+t*2.43);
      intensity+=(air-.5)*(.102+.21*magnitude);
     }
     vec3 tint=mix(vec3(.76,.84,1.),vec3(1.,.92,.79),hash(p+vec2(31.,11.)));
     float clear=1.-smoothstep(12.,100.,y);
     col+=tint*stars*intensity*clear;
    }
   }
   // 인공위성은 하늘 한 점. 햇빛을 정면으로 반사할 때만 이웃한 점에 빛이 걸린다.
   if(satellite.z>0.&&abs(y-satellite.y)<=1.){
    float dist=abs(wrapd(x,satellite.x))+abs(y-satellite.y);
    float gleam=dist==0.?.39+.55*satellite.w:dist==1.?.22*satellite.w:0.;
    col+=vec3(.81,.91,1.)*satellite.z*gleam;
   }
   // 별똥별(맑은 밤에 가끔)
   if(meteor.z>0.){vec2 d=vec2(wrapd(x,meteor.x),y-meteor.y);float along=-d.x*.89+d.y*.45,across=abs(d.x*.45+d.y*.89);
    if(across<.8&&along>0.&&along<meteor.w)col+=vec3(.95,.96,1.)*meteor.z*(1.-along/meteor.w);}
   // 해(시안 그대로): 넓은 번짐 · 옅은 테 · 둥근 도트 원반. 지평선에 닿으면 먼 건물 뒤로 진다.
   float dx=wrapd(x,sun.x),dy=y-sun.y;
   if(sun.z>0.){
    col=mix(col,sunGlow,.43*sun.z*max(0.,1.-length(vec2(dx,dy))/90.));
    if(oval(dx,dy,19.))col=mix(col,sunDisc,.13*sun.z);
    if(oval(dx,dy,14.))col=mix(col,sunDisc,sun.z);
   }
   // 달(시안 그대로의 크기와 번짐): 오늘의 위상만큼 하늘빛 원으로 가린다(차는 달은 오른쪽, 기우는 달은 왼쪽이 밝다).
   if(moon.z>0.){
    float mdx=wrapd(x,moon.x),mdy=y-moon.y;
    vec3 back=col;
    col=mix(col,vec3(1.,.97,.93),.43*moon.z*night*max(0.,1.-length(vec2(mdx,mdy))/50.));
    if(oval(mdx,mdy,15.))col=mix(col,vec3(1.,.97,.86),.13*moon.z);
    if(oval(mdx,mdy,10.)){
     float d=mix(1.,20.,1.-abs(moon.w-.5)*2.);
     vec2 o=floor(vec2(moon.w<.5?-.8:.8,-.6)*d+.5);
     col=oval(mdx-o.x,mdy-o.y,9.)?mix(col,back,moon.z*.92):mix(col,vec3(1.,.97,.86),moon.z);
    }
   }
   // 무지개: 해 반대편 42° 둘레
   if(bow.z>0.){float az=radians(${FROM}.+x*360./W),el=radians((HZ-y)/${EV}.);
    vec3 d=vec3(cos(el)*sin(az),sin(el),cos(el)*cos(az));float aaz=radians(bow.x),ael=radians(bow.y);
    vec3 a=vec3(cos(ael)*sin(aaz),sin(ael),cos(ael)*cos(aaz));float ang=degrees(acos(clamp(dot(d,a),-1.,1.)));
    float k=(ang-40.4)/2.2;
    if(k>0.&&k<1.){vec3 rb=k<.17?vec3(.55,.35,.9):k<.34?vec3(.3,.45,.95):k<.5?vec3(.3,.8,.45):k<.67?vec3(.95,.9,.35):k<.84?vec3(1.,.6,.25):vec3(.95,.3,.3);col=mix(col,rb,bow.z*.45*sin(k*3.1416));}}
   // 굴뚝 연기: 바람에 오른쪽으로 기울며 오른다(도트 덩어리).
   if(smoke>0.){
    ${STACKS.map(([sx, sy]) => `{float h=${sy.toFixed(1)}-y;if(h>0.&&h<70.){float cx=${sx.toFixed(1)}+h*h*.012+sin(h*.12-seconds*.9)*2.;
     float wdt=1.5+h*.12,dd=abs(x-cx)/wdt;float puff=hash(vec2(floor(x/3.),floor((y+seconds*6.)/3.)));
     float a=step(dd,1.)*step(.25,puff+.5-dd*.5)*smoothstep(70.,10.,h)*smoke;col=mix(col,mix(vec3(.86,.86,.88)*ambient*1.1,cityGlow*2.+vec3(.12),night),a*.55);}}`).join('\n    ')}
   }
   float b4=bayer4(vec2(x,y));
   // 높은 비행운은 구름 뒤로, 동네 새는 구름 앞으로 지나간다.
   if(jet.z>0.){
    if(night<.98)col=jetTrail(col,x,y);
    col=aircraft(col,jet,x,y);
   }
   float rim=sun.z*max(0.,1.-(abs(dx)+abs(dy)*1.8)/270.);
   float silver=moon.z*night*max(0.,1.-(abs(wrapd(x,moon.x))+abs(y-moon.y)*1.3)/128.);
   col=cloudPaint(col,cloudLayer(0.,x+floor(drifts.x),y),cloudAlpha,rim,silver);
   float cx=x+floor(drifts.y);
   vec2 body=cloudLayer(1.,cx,y);
   col=cloudPaint(col,body,cloudAlpha,rim,silver);
   // 역광선은 광원 쪽 가장자리에만 한두 칸 두께로 끊어 놓는다. 달은 푸르게, 석양은 금빛으로.
   if(body.x>2.&&max(rim,silver)>.05){
    vec2 toSource=rim>silver?vec2(-dx,-dy):vec2(wrapd(moon.x,x),moon.y-y);
    vec2 stepPx=floor(toSource*1.6/max(length(toSource),1.)+.5);
    float edge=1.-middleOpacity(moisture(vec2(cx,y)+stepPx));
    vec3 gleam=rim>silver?sunDisc:vec3(.75,.85,1.);
    col=mix(col,gleam,edge*body.y*cloudAlpha*(rim*(.24+.55*dusk)+silver*.32));
   }
   if(overcast>0.)col=cloudPaint(col,cloudLayer(2.,x+floor(drifts.z),y-bob),overcast,rim,silver);
   // 번개: 구름 밑에서 지평선까지 꺾이며 내리친다.
   if(bolt.z>0.&&y>bolt.y&&y<HZ-4.){
    float yy=y-bolt.y,seg=floor(yy/5.),fy=fract(yy/5.);
    float off=mix((hash(vec2(seg,bolt.w))-.5)*7.,(hash(vec2(seg+1.,bolt.w))-.5)*7.,fy)+yy*.22*(hash(vec2(bolt.w,3.))-.5);
    float bd=abs(wrapd(x,bolt.x+off));
    if(bd<.8)col=vec3(.96,.94,1.);else if(bd<2.5)col=mix(col,vec3(.72,.68,1.),.4);
   }
   // 비: 구름 밑에서 지평선으로 비스듬히 내리는 먼 빗줄기 커튼.
   if(curtain>0.&&y>HZ-80.){float rc=x+drifts.y-(HZ-y)*.35,wide=(curtain-1.)*.6;float cv=smoothstep(.42-wide,.72-wide,vn1(rc/48.))*smoothstep(HZ-80.,HZ-42.,y);
    float hatch=step(mod(x-y*.35+floor(seconds*16.),4.),.9);col=mix(col,cloudShade*1.05+cityGlow*.5,curtain*cv*(.16+.24*hatch*step(b4,.7)));}
   if(plane.z>0.)col=aircraft(col,plane,x,y);
   if(birds>0.)col=passingFlock(col,x,y);
   col+=glowAt(uv,1.4)*(.2+fog*.25)*night;
  }else{
   vec4 base=texture2D(palette,vec2((m+.5)/256.,1./6.));
   vec4 on=texture2D(palette,vec2((m+.5)/256.,.5));
   vec4 extra=texture2D(palette,vec2((m+.5)/256.,5./6.));
   float kind=floor(base.a*255.+.5);
   vec3 light=glowAt(uv,1.)*night;
   // 하늘빛을 띠는 먼 것(구릉 · 오피스텔 · 쌍둥이 동 · 이정표)은 색표의 색 그대로 — 바탕 빛을 곱하지 않는다.
   col=mix(base.rgb*(ambient+light*1.25),base.rgb+light*.35,extra.g);
   float level=on.a, lit=0., th=mod(g,64.), top=mod(floor(g/64.),2.), band=floor(g/128.);
   if(kind==${K_WIN}.){
    float h=hash(vec2(th,m));
    // 창은 오래 켜 두었다가 끄고, 다른 창이 켜진다(묶음마다 약 47분에 한 번).
    float th2=mod(th+floor((clock+h*47.)/47.)*29.,63.)+1.;
    if(th>0.&&th2<lights*63.){
     vec3 wc=h<.55?vec3(1.,.8,.52):h<.86?vec3(.96,.92,.84):vec3(.62,.76,1.);
     if(h>.93)wc=vec3(.48,.66,1.)*(.7+.3*sin(seconds*6.+h*40.));
     lit=.25+.75*smoothstep(.05,.55,night);
     col=mix(col,wc*(.82+.18*hash(vec2(x*.13,y)))*(1.+.14*band),lit);
    }else{
     col=mix(col,skyMid*.6+col*.4,.3*(1.-night*.5));
     // 창의 윗줄과 비친 자리: 하늘이 비쳐 밝다(시안의 창).
     col=mix(col,farColor*(.55+.45*ambient),band*.5*(1.-night*.6));
    }
   }
   else if(kind==${K_BEACON}.)level*=step(.55,fract(seconds*.6+hash(vec2(x,1.))));
   else if(kind==${K_NEON}.)level*=.85+.15*step(.08,fract(seconds*1.7+hash(vec2(m,3.))));
   else if(kind==${K_TOWER}.)on.rgb=mix(vec3(.45,.62,1.),vec3(.85,.5,1.),.5+.5*sin(seconds*.25));
   col=mix(col,on.rgb,level);
   lit=max(lit,level);
   if(snow>0.&&top>.5)col=mix(col,vec3(.9,.94,1.)*(ambient*1.05+light*.5),snow*.92);
   col=mix(col,farColor+light*.25,extra.r*(1.-.55*lit));
   // 골목 건너보다 멀리 있는 창문과 외벽은 지평선 색으로 눌러 거리감을 남긴다.
   col=mix(col,farColor+cityGlow*.22,distanceHaze*(1.-extra.g)*(.85-.25*lit));
   // 지평선 아래로 내려갈수록 건물의 밑동이 안개에 묻힌다.
   if(y>HZ)col=mix(col,floorAt(x,y,bay,uv),smoothstep(HZ,H-1.,y)*(1.-.6*lit));
  }
  // 안개: 지평선 둘레가 가장 짙고 위로 옅어진다. 천천히 흐르는 결이 있고, 도트 단(여섯)으로 끊는다.
  if(mist>0.){
   float band=1.-smoothstep(0.,130.,abs(y-HZ+18.)),drift=vn1((x+seconds*3.)/70.+floor(y/6.)*.37);
   float mq=floor(clamp(mist*(.25+.75*band)*(.75+.35*drift),0.,1.)*6.+bay)/6.;
   col=mix(col,farColor*(1.+night*.15),mq*.85);
  }
  col+=vec3(.85,.88,1.)*flash*.55;
  ${SKY_OUTPUT}
 }`;

function glowTexture(data: Uint8Array, w: number, h: number): DataTexture {
  const t = new DataTexture(data, w, h, RGBAFormat, UnsignedByteType);
  t.minFilter = t.magFilter = LinearFilter; t.wrapS = RepeatWrapping; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

/**
 * 낮은 해상도의 그림판과 화면의 배율은 줌 첫 장에 바뀌지만 실제 시점은 그 뒤로도 움직인다.
 * 화면에서 필요한 점의 크기를 먼저 정한 뒤 현재 그림판 단위로 옮긴다. 같은 원경을 두 벌 섞지 않는다.
 * 먼 그림은 화면의 두 픽셀 이상, 한 화면에는 360° 그림의 3/4 이하. 재질은 한 점씩만 읽는다.
 */
export function terraceOutlookDots(width: number, height: number, dotScale: number, span: number): number {
  const physical = Math.max(1, dotScale);
  const min = Math.max(2 / physical, width / (VIEW_W * .75));
  // 기본 화면에서는 2px 격자를 그대로 쓰고 큰 창에서는 기울기와 거리에 맞춰 연속해서 좁힌다.
  return Math.max(min, height / (SPAN * 1.2 * span));
}

/** 원경과 중간 건물이 함께 쓰는 화면 아래 기준 지평선. */
export function terraceOutlookPlace(k: number, horizon: number, centre: number, width: number, height: number): { frame: [number, number, number, number]; horizonPx: number } {
  const cols = VIEW_W * k, repeat = width / cols;
  const px = Math.round(horizon * height);
  return { frame: [Math.round((centre - repeat / 2) * cols) / cols, 1 - (HZ + px / k) / SPAN, repeat, height / (SPAN * k)], horizonPx: px };
}

// 각 도트의 색은 장마다 한 번만 계산한다. 구름, 창문, 별은 그 장의 시각 그대로이고,
// 지평선의 반투명 경계는 원래 해상도에서 합성한다. 도트 격자와 화면의 배율은 정수가 아닐 수 있다.
function skyDots(material: ShaderMaterial, geometry: Mesh['geometry']) {
  const target = new WebGLRenderTarget(1, 1, {
    type: FloatType, depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
    minFilter: NearestFilter, magFilter: NearestFilter,
  });
  const skyOrigin = { value: new Vector2() };
  const pass = new Mesh(geometry, new ShaderMaterial({
    uniforms: { ...material.uniforms, skyOrigin, skyPass: { value: -1 } },
    vertexShader: VERTEX, blending: NoBlending,
    fragmentShader: FRAGMENT, depthTest: false, depthWrite: false,
  }));
  pass.frustumCulled = false;
  const uniforms = { ...material.uniforms, skyOrigin, skyDots: { value: target.texture } };
  const read = { uniforms, vertexShader: VERTEX, fragmentShader: SKY_READ, depthTest: false, depthWrite: false };
  const lower = new ShaderMaterial({ ...read, blending: NoBlending });
  const upper = new ShaderMaterial({ ...read, uniforms: { ...uniforms, skyPass: { value: 1 } }, transparent: true });
  return {
    pass, target, lower, upper, camera: new Camera(), origin: skyOrigin.value,
    dispose() { target.dispose(); pass.material.dispose(); lower.dispose(); upper.dispose(); },
  };
}

export class TerraceView {
  readonly mesh: Mesh;
  private readonly material: ShaderMaterial;
  private readonly upper: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly upperMaterial: ShaderMaterial;
  private dots?: ReturnType<typeof skyDots>;
  private readonly map: DataTexture;
  private readonly clouds: DataTexture;
  private readonly air: DataTexture;
  private readonly flow: CloudFlow;
  private readonly palette: DataTexture;
  private readonly near: DataTexture;
  private readonly wide: DataTexture;
  private readonly paletteData = new Uint8Array(256 * 3 * 4);
  private weather = '';
  private bowFrom = -1e9;
  private sunAz = 0;
  private sunE = -10;
  /** 그림 속 해 · 달의 줄(화면 위로 벗어나면 frame 이 내려 그린다). */
  private sunRow = 0;
  private moonRow = 0;
  /** 마지막 장의 지평선: 화면 아래에서 센 점(그림판의 점)과 먼 풍경 한 점의 크기. 둘레 동네가 지평선 위를 비운다. */
  horizonPx = 1e5;
  dotPx = 1;
  private sunCol = 0;
  private rain = false;
  private storm = false;
  private over = 0;
  private overcast = 0;
  private cloudAlpha = 1;
  private lastFrame = Number.NaN;
  /** 바깥의 빛(OfficeTerrace 가 골목 · 옥상 · 데크에 쓴다): 해의 방위 · 높이, 해가 구름에 가린 정도, 번개, 바람, 안개의 빛. */
  readonly light = { az: 0, e: -10, moonAz: 0, moonE: -10, moonLit: 0, cover: 0, flash: 0, wind: 1, run: 0, haze: [0.8, 0.85, 0.9] as [number, number, number], sunColor: [1, 0.95, 0.85] as [number, number, number] };
  private n = 0;
  private clear = false;
  private windTime = 0;
  constructor() {
    const b = built ??= build();
    this.map = new DataTexture(b.data, VIEW_W, VIEW_H, RGFormat, UnsignedByteType);
    this.map.minFilter = this.map.magFilter = NearestFilter; this.map.generateMipmaps = false; this.map.needsUpdate = true;
    this.clouds = new DataTexture(b.clouds, VIEW_W, CLOUD_H, RGFormat, UnsignedByteType);
    this.clouds.minFilter = this.clouds.magFilter = NearestFilter; this.clouds.generateMipmaps = false; this.clouds.needsUpdate = true;
    this.flow = { air: b.air, phase: 0, wet: 0 };
    this.air = new DataTexture(b.air, FLOW_SIZE, FLOW_SIZE, RGFormat, UnsignedByteType);
    this.air.minFilter = this.air.magFilter = LinearFilter;
    this.air.wrapS = this.air.wrapT = RepeatWrapping;
    this.air.generateMipmaps = false; this.air.needsUpdate = true;
    this.palette = new DataTexture(this.paletteData, 256, 3, RGBAFormat, UnsignedByteType);
    this.palette.minFilter = this.palette.magFilter = NearestFilter; this.palette.generateMipmaps = false; this.palette.needsUpdate = true;
    this.near = glowTexture(b.near, b.nearW, b.nearH);
    this.wide = glowTexture(b.wide, b.wideW, b.wideH);
    const v2 = () => ({ value: new Vector2() }), v3 = () => ({ value: new Vector3() }), v4 = () => ({ value: new Vector4() }), f = (value: number) => ({ value });
    this.material = new ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, blending: NoBlending, depthTest: false, depthWrite: false,
      uniforms: {
        skyPass: f(0), skyOrigin: v2(),
        viewMap: { value: this.map }, palette: { value: this.palette }, glowNear: { value: this.near }, glowWide: { value: this.wide }, cloudMap: { value: this.clouds },
        airMap: { value: this.air }, growth: v2(),
        frame: { value: new Vector4(0, 0, 0.25, 1) }, distanceHaze: f(0), skylineBand: { value: new Vector2(1, 1) },
        farColor: v3(), skyTop: v3(), skyMid: v3(), skyLow: v3(), cloudLit: v3(), cloudShade: v3(), cityGlow: v3(), ambient: v3(), hazeColor: v3(), sunColor: v3(), sunDisc: v3(), sunGlow: v3(), floorTop: v3(), floorDeep: v3(),
        sun: v4(), moon: v4(), plane: v4(), jet: v4(), wake: { value: new Vector2() }, flock: v4(), bolt: v4(), bow: v4(), glowLevel: v4(), meteor: v4(), satellite: v4(), drifts: v3(),
        cloudAlpha: f(1), overcast: f(0), bob: f(0), curtain: f(0), mist: f(0),
        lights: f(0), night: f(0), dusk: f(0), seconds: f(0), stars: f(0), starTime: f(0), snow: f(0), flash: f(0), fog: f(0), clock: f(0), birds: f(0), smoke: f(1),
      },
    });
    this.mesh = new Mesh(new PlaneGeometry(2, 2), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.upper = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { ...this.material.uniforms, skyPass: f(1) },
      transparent: true, depthTest: false, depthWrite: false,
    }));
    this.upper.frustumCulled = false;
    this.upperMaterial = this.upper.material;
    this.upper.renderOrder = 1000;
    this.upper.visible = false;
    this.mesh.add(this.upper);
  }
  /** frame, capSky 뒤에 호출한다. 같은 도트가 충분히 반복될 때만 한 번 더 그릴 비용을 쓴다. */
  prepareSky(renderer: WebGLRenderer, optimized: boolean): number {
    this.mesh.material = this.material;
    this.upper.material = this.upperMaterial;
    if (!optimized || this.dotPx < 1.5) return 0;
    const before = renderer.getRenderTarget();
    const fr: Vector4 = this.material.uniforms.frame.value;
    // 한 칸의 여유를 양 끝에 둬 화면 경계의 반올림과 음수 방향으로 0°를 지날 때를 함께 처리한다.
    const w = Math.ceil(fr.z * VIEW_W) + 3, h = Math.ceil(fr.w * SPAN) + 3;
    if (!before || w * h * 2 > before.width * before.height || w > 2048 || h > 2048 ||
        !renderer.extensions.has('EXT_color_buffer_float')) return 0;
    const dots = this.dots ??= skyDots(this.material, this.mesh.geometry);
    const { target } = dots;
    // 줌이 한 점씩 달라져도 같은 메모리를 쓰고 실제 필요한 부분만 칠한다.
    if (w > target.width || h > target.height) {
      target.setSize(Math.max(target.width, Math.ceil(w / 64) * 64), Math.max(target.height, Math.ceil(h / 64) * 64));
    }
    target.viewport.set(0, 0, w, h);
    const x0 = Math.floor(fr.x * VIEW_W) - 1;
    dots.origin.set((x0 % VIEW_W + VIEW_W) % VIEW_W, Math.floor((1 - fr.y - fr.w) * SPAN) - 1);
    const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    try {
      renderer.setRenderTarget(target);
      renderer.render(dots.pass, dots.camera);
    } finally {
      renderer.setRenderTarget(before, face, mip);
    }
    this.mesh.material = dots.lower;
    this.upper.material = dots.upper;
    return 1;
  }
  /** 대각선에서 골목 모형의 잘린 끝이 하늘 한가운데로 튀어나오지 않게 한다. */
  capSky(far: number, height: number, side = 1, overhead = 0): void {
    // 정면과 뒷면의 첫 축소에서는 옥탑과 배관이 화면 위까지 닿는다. 대각선·원경에서만 골목 끝을 덮는다.
    const headOn = (1 - ss(.06, .52, side)) * (1 - ss(2, 3.9, far));
    const away = ss(1.25, 3.9, far) * (1 - .94 * headOn) * (1 - overhead);
    const end = Math.min(1, 1 - away + away * (this.horizonPx / height + .16));
    this.upper.visible = end < 1 && away > 0;
    this.material.uniforms.skylineBand.value.set(end - .108 * away, end);
  }
  /** 분 · 날씨 · 달이 바뀔 때 한 번: 재질 색표와 해 · 달 · 하늘빛 · 바탕 빛을 정한다. */
  paint(tone: TerraceTone, minutes: number, month: number, weather: string, seconds: number, at = Date.now()): void {
    const u = this.material.uniforms, b = built!;
    const vec = (v: Vector3, c: readonly number[], k = 1 / 255) => v.set(c[0] * k, c[1] * k, c[2] * k);
    const n = tone.n, over = tone.over;
    // 하늘 · 구름의 빛은 시안의 색표(districtLight) 그대로. 자정이 지나면 한 단 더 짙은 남색으로 가라앉는다.
    const deep = deepNight(minutes, n), sink = (c: readonly number[]) => mix3(c, [c[0] * DEEP[0], c[1] * DEEP[1], c[2] * DEEP[2]], deep);
    const sky = tone.sky.map(hex3).map(sink);
    const top = sky[0], mid = sky[1], low = sky[2];
    vec(u.skyTop.value, top); vec(u.skyMid.value, mid); vec(u.skyLow.value, low);
    // 먼 건물이 묻히는 빛(시안: 원경 빛으로 섞는다).
    vec(u.farColor.value, sky[5]);
    vec(u.cloudLit.value, sky[3]);
    vec(u.cloudShade.value, sky[4]);
    // 밤에 서울의 불빛이 지평선 위를 옅은 보랏빛으로 들뜨게 한다(흐리면 조금 더). 갈색으로 물들이지 않는다.
    vec(u.cityGlow.value, [n * (8 + over * 8) * (1 - deep * 0.5), n * (8 + over * 7) * (1 - deep * 0.5), n * (18 + over * 10) * (1 - deep * 0.5)]);
    const sp = terraceSun(minutes, month);
    // 그림 속 해는 시안처럼 정면 하늘을 건넌다. 빛과 그림자도 그 방향에서 오고, 높이(그림자의 길이)는 실제 해의 높이다.
    const arc = terraceStageArc(minutes, month);
    this.sunAz = arc.az; this.sunE = sp.e; this.light.az = arc.az; this.light.e = sp.e; this.n = n; this.rain = tone.wet;
    this.clear = weather === 'sun' || weather === 'cloud' || tone.fall > 0;
    this.storm = tone.storm;
    // 해: 시안의 원반과 번짐(흐릴수록 옅다). 뜨기 전 32분부터 진 뒤 34분까지 구릉 위로 보인다.
    // 안개 속의 해는 흐린 날보다 또렷한 젖빛 원반이다.
    const sunSeen = arc.seen * (tone.fog ? 0.42 : 1 - over * 0.99);
    this.sunRow = Math.round(arc.row); this.sunCol = Math.round(arc.column);
    u.sun.value.set(this.sunCol, this.sunRow, sunSeen, 0);
    vec(u.sunColor.value, mix3(hex3(tone.sky[6] ?? '#fff6ce'), [255, 118, 58], ss(16, 0, sp.e)).map((c) => c * 0.9));
    vec(u.sunDisc.value, mix3(hex3('#ffffeb'), hex3('#fff1ac'), tone.dusk));
    vec(u.sunGlow.value, hex3('#ffdb80'));
    // 달: 위상만큼 늦게 뜨고 지며, 해와 같은 정면 하늘 길(조금 낮게)을 건넌다.
    const phase = moonPhase(at), mp = terraceSun(minutes - phase * 1440, month), marc = terraceStageArc(minutes - phase * 1440, month, true);
    const moonUp = phase > 0.06 && phase < 0.94 ? (0.35 + 0.65 * n) * (1 - over * 0.95) * marc.seen : 0;
    this.moonRow = Math.round(marc.row);
    u.moon.value.set(Math.round(marc.column), this.moonRow, moonUp, phase);
    // 달빛(그림자를 드리우는 빛): 보름일수록 · 높이 뜰수록 밝고, 구름에 가리면 약하다.
    this.light.moonAz = marc.az; this.light.moonE = mp.e;
    this.light.moonLit = mp.e > 0 && phase > 0.06 && phase < 0.94 ? (0.25 + 0.75 * (1 - Math.abs(phase - 0.5) * 2)) * ss(-1, 8, mp.e) * (1 - over * 0.9) : 0;
    // 바탕 빛: 낮은 흰빛, 노을은 주황, 흐리면 잿빛, 밤은 달빛 섞인 짙은 파랑.
    let amb = mix3([1, 1, 1], [1, 0.76, 0.6], tone.dusk * 0.85);
    amb = mix3(amb, [0.8, 0.83, 0.9], over * 0.5);
    amb = mix3(amb, [0.15 + moonUp * 0.06 + over * 0.05, 0.18 + moonUp * 0.07 + over * 0.03, 0.31 + moonUp * 0.09], n);
    if (tone.snow) amb = amb.map((c) => c * 1.08) as [number, number, number];
    vec(u.ambient.value, amb, 1);
    const hazeC = mix3(low, [low[0] + n * 6, low[1] + n * 6, low[2] + n * 14], 0.6);
    vec(u.hazeColor.value, hazeC);
    // 지평선 아래의 안개: 위는 지평선 빛, 아래로 갈수록 잿빛으로 조금 어둡게(물처럼 보이지 않게 파랑을 빼고, 밤은 거의 검은 남색).
    const lum = (hazeC[0] + hazeC[1] + hazeC[2]) / 3;
    vec(u.floorTop.value, mix3(hazeC, [lum, lum, lum], 0.15));
    vec(u.floorDeep.value, mix3(mix3(hazeC, [lum * 0.96, lum * 0.96, lum], 0.55).map((c) => c * 0.86), [7, 9, 22], n));
    u.night.value = n;
    u.dusk.value = tone.dusk;
    u.clock.value = minutes;
    u.stars.value = ss(0.6, 0.95, n) * (1 - over);
    // 비구름은 강수에 따라 짙어진다. 안개와 눈에는 윤곽을 누그러뜨린다.
    this.overcast = over * (tone.fog ? .33 : tone.snow ? .69 : 1);
    // 안개 속에서는 구름이 흐릿하다.
    this.cloudAlpha = tone.fog ? 0.45 : 1;
    u.curtain.value = tone.storm ? 1.45 : tone.wet ? 1 : 0;
    u.mist.value = tone.fog;
    this.over = over;
    this.light.haze = hazeC.map((c) => c / 255) as [number, number, number];
    this.light.sunColor = mix3(hex3(tone.sky[6] ?? '#fff6ce'), [255, 118, 58], ss(16, 0, sp.e)).map((c) => c / 255) as [number, number, number];
    u.snow.value = tone.snow ? 1 : 0;
    u.fog.value = cl(over * 0.8 + (tone.wet ? 0.3 : 0) + (tone.snow ? 0.2 : 0) + tone.fog * 0.3);
    const flock = terraceFlock(month, tone.fall);
    u.flock.value.z = flock.direction;
    u.flock.value.w = flock.count;
    u.birds.value = this.clear ? (1 - ss(.23, .52, n)) * (1 - over * .54) : 0;
    // 창의 불빛: 저녁에 많고 새벽엔 적다.
    const m = ((minutes % 1440) + 1440) % 1440;
    const band = (a: number, c: number) => ss(a - 40, a + 40, m) * (1 - ss(c - 40, c + 40, m));
    u.lights.value = cl(0.06 + 0.42 * n + 0.12 * band(1020, 1380) - 0.3 * band(60, 330) + over * 0.08, 0.04, 0.75);
    // 비가 그친 뒤 해가 낮게 있으면 해 반대편에 무지개가 선다(10분).
    if ((this.weather === 'rain' || this.weather === 'storm') && !tone.wet && !tone.snow) this.bowFrom = seconds;
    this.weather = weather;
    // 재질 색: 바탕색(알베도) · 켜진 빛 · 안개. 밤의 어둠은 바탕 빛이 정하므로 여기서 어둡게 칠하지 않는다.
    const day = new Date(at + 9 * 3_600_000).getUTCDay();
    const jjOpen = day !== 0 && m >= 690 && m < 1140;
    const shopOpen = m >= 540 && m < 1380;
    // 원경 빛에 묻히는 정도: 하늘빛의 먼 것(0) · 뒤 겹(시안 .52) · 앞 겹(시안 .13) · 간판 · 전봇대 · 나무.
    const haze = [0, 0.5, 0.13, 0.05, 0.03, 0.02];
    const signs = ss(0.15, 0.45, n), shops = shopOpen ? ss(0.12, 0.45, n) * 0.9 : 0, lamps = ss(0.15, 0.4, n);
    u.glowLevel.value.set(signs, u.lights.value * ss(0.1, 0.45, n), shops, lamps);
    const d = this.paletteData;
    for (let id = 1; id < b.mats.length; id++) {
      const mat = b.mats[id];
      let c: number[] = mat.sky ? mat.sky(sky) : hex3(mat.hex);
      // 꽃비 · 낙엽 날에는 그 철이 아니어도 먼 나무가 벚꽃 · 단풍 빛이다.
      if (mat.kind === K_TREE) c = seasonLeaf(c as [number, number, number], tone.fall === 1 ? 3 : tone.fall === 2 ? 9 : month);
      if (tone.wet && !mat.sky) c = [c[0] * 0.8, c[1] * 0.82, c[2] * 0.9];
      let level = 0;
      if (mat.kind === K_NEON) level = signs;
      else if (mat.kind === K_BOX) level = m >= 600 ? 0.3 * ss(0.05, 0.3, n) + 0.7 * ss(0.1, 0.45, n) : 0;
      else if (mat.kind === K_SHOP) level = shops;
      else if (mat.kind === K_JJ) level = jjOpen ? 0.25 + 0.75 * ss(0.05, 0.4, n) : 0;
      else if (mat.kind === K_CROSS) level = ss(0.3, 0.6, n);
      else if (mat.kind === K_BEACON) level = 0.3 + 0.7 * ss(0.1, 0.4, n);
      else if (mat.kind === K_TOWER) level = ss(0.2, 0.5, n);
      else if (mat.kind === K_LAMP) level = lamps;
      else if (mat.kind === K_GOLD) level = Math.max((1 - over) * ss(-1, 4, sp.e) * (1 - ss(12, 28, sp.e)) * (sp.az > 200 ? 0.85 : 0.3), n * 0.55);
      const on = hex3(mat.on);
      const o = id * 4, p = (256 + id) * 4, q = (512 + id) * 4;
      d[o] = cl(c[0], 0, 255); d[o + 1] = cl(c[1], 0, 255); d[o + 2] = cl(c[2], 0, 255); d[o + 3] = mat.kind;
      d[p] = on[0]; d[p + 1] = on[1]; d[p + 2] = on[2]; d[p + 3] = Math.round(cl(level) * 255);
      // 안개: 뒤 겹은 거의 사라지고 앞 겹 · 간판 · 전봇대도 반쯤 묻힌다.
      d[q] = Math.round(cl(haze[mat.layer] * (1 + over * 0.7) + (tone.wet || tone.snow ? haze[mat.layer] * 0.4 : 0) + (mat.layer > 0 ? tone.fog * [0, 0.5, 0.52, 0.42, 0.36, 0.32][mat.layer] : 0)) * 255);
      d[q + 1] = mat.sky ? 255 : 0;
    }
    this.palette.needsUpdate = true;
  }
  /**
   * 그리는 장마다: 보는 방향과 흐르는 것들(구름 · 비행기 · 번개 · 무지개 · 별똥별).
   * horizon: 지평선이 화면의 어디에 오나(0 = 아래 끝, 1 = 위 끝). span: 화면 높이에 그림이 몇 배(SPAN 줄 단위) 들어가나.
   */
  frame(offsetX: number, horizon: number, repeatX: number, span: number, seconds: number, reduce = false, width = 0, height = 0, dotScale = 1): void {
    const u = this.material.uniforms;
    u.distanceHaze.value = .055 + .28 * ss(1.16, 2.55, span);
    if (width > 0 && height > 0) {
      const k = terraceOutlookDots(width, height, dotScale, span);
      const now = terraceOutlookPlace(k, horizon, offsetX + repeatX / 2, width, height);
      u.frame.value.fromArray(now.frame);
      span = now.frame[3];
      this.horizonPx = now.horizonPx; this.dotPx = k;
    } else {
      // 하늘이 늘 보이게(시안처럼): 맨 윗줄이 시안의 하늘 윗부분(SKY_TOP)보다 아래로 내려가면 그림을 내려 맨 윗줄을 하늘에 붙인다.
      if (HZ - (1 - horizon) * span * SPAN > SKY_TOP) horizon = 1 - (HZ - SKY_TOP) / (span * SPAN);
      u.frame.value.set(offsetX, 1 - HZ / SPAN - horizon * span, repeatX, span); this.horizonPx = horizon * height; this.dotPx = 1;
    }
    // 해 · 달이 화면 위로 벗어나는 높이면 화면 안(맨 윗줄 아래)으로 내려 그린다.
    const topRow = (1 - u.frame.value.y - span) * SPAN;
    u.sun.value.y = Math.max(this.sunRow, Math.ceil(topRow) + 20);
    u.moon.value.y = Math.max(this.moonRow, Math.ceil(topRow) + 16);
    u.seconds.value = seconds % 600;
    // 구름: 바람은 돌풍처럼 세졌다 약해지고, 층마다 빠르기가 다르다(가까울수록 빠르다).
    // 돌풍 적분에 지금 날씨의 배율을 통째로 곱하면 비가 올 때 그동안의 구름 위치가 건너뛴다.
    // 이번 장의 이동량에만 속도를 적용한다. 긴 정지 · 시간 되감기 뒤에는 남은 이동을 몰아 그리지 않는다.
    const first = !Number.isFinite(this.lastFrame);
    const dt = first || reduce ? 0 : Math.max(0, Math.min(.25, seconds - this.lastFrame));
    const before = this.windTime;
    this.windTime = first ? seconds : before + dt;
    u.starTime.value = this.windTime;
    const speed = this.storm ? 6.4 : this.weather === 'rain' ? 4.6 : 2.6;
    const run = this.light.run + (windRun(this.windTime) - windRun(before)) * speed;
    const bob = Math.round(Math.sin(this.windTime * .05) * 1.5);
    const drifts = LAYER_SPEED.map((k) => (run * k) % VIEW_W);
    u.drifts.value.set(drifts[0], drifts[1], drifts[2]);
    u.bob.value = bob;
    this.light.wind = windNow(this.windTime);
    // 내부 흐름은 위치와 별도로 적분한다. 날씨 전환 시 수분량은 약 10초에 걸쳐 달라진다.
    const blend = first || reduce ? 1 : 1 - Math.exp(-dt * .24);
    u.cloudAlpha.value += (this.cloudAlpha - u.cloudAlpha.value) * blend;
    u.overcast.value += (this.overcast - u.overcast.value) * blend;
    if (Math.abs(this.overcast - u.overcast.value) < .001) u.overcast.value = this.overcast;
    const target = Math.min(1, this.overcast + (this.rain ? .18 : 0));
    const flow = this.flow;
    flow.wet += (target - flow.wet) * blend;
    const rate = (.57 + this.light.wind * .44) * (1 + flow.wet * .39);
    flow.phase = (first ? this.windTime / FLOW_PERIOD : flow.phase + dt * rate / FLOW_PERIOD) % 1;
    u.growth.value.set(flow.phase, flow.wet);
    this.light.run = run;
    // 움직이는 구름이 실제 해의 원반을 덮은 비율만큼 그림자도 누그러진다.
    const covered = this.sunE > -1
      ? terraceDiscCover(built!.clouds, VIEW_W, this.sunCol, u.sun.value.y, drifts, bob, u.overcast.value, flow, u.cloudAlpha.value) : 0;
    this.lastFrame = seconds;
    this.light.cover += (covered - this.light.cover) * (first || reduce ? 1 : 1 - Math.exp(-dt * 1.6));

    // 김포 쪽으로 내려오는 낮은 비행기, 그보다 멀고 높은 항로를 서로 다른 시계로 움직인다.
    const cycle = seconds % 75;
    if (this.clear && !reduce && cycle < 46) {
      const t = cycle / 46;
      u.plane.value.set(viewColumn(196 + t * 84), 62 + t * 26, Math.min(1, t * 8, (1 - t) * 8), 1);
    } else u.plane.value.set(0, 0, 0, 0);
    if (this.clear && !reduce) {
      const jet = terraceJet(seconds);
      u.jet.value.set(jet.x, jet.y, jet.alpha * (1 - this.over), jet.direction);
      u.wake.value.set(jet.age, jet.slope);
    } else u.jet.value.set(0, 0, 0, 0);
    const dir = u.flock.value.z;
    u.flock.value.x = (394 + (seconds - 85) * dir * (u.flock.value.w > 5 ? 8.3 : 12.5)) % VIEW_W;
    u.flock.value.y = 43 + 10 * Math.sin(seconds * .065);
    const pass = !reduce && this.clear && this.over === 0 && u.stars.value > 0 ? satellitePass(seconds, VIEW_W) : null;
    if (pass) {
      // 세로가 짧은 창도 궤도의 굽은 모양을 유지한다. 하늘 자체가 사라지는 탑뷰에서는 감춘다.
      const row = pass.y + Math.max(0, Math.ceil(topRow) + 134);
      u.satellite.value.set(pass.x, row, pass.light * u.stars.value * (1 - ss(HZ - 110, HZ - 60, row)), pass.glint);
    } else u.satellite.value.set(0, 0, 0, 0);
    // 별똥별: 맑은 밤, 40초에 한 번쯤 어딘가에.
    const mk = Math.floor(seconds / 40), mr = Math.abs(Math.sin(mk * 78.233) * 43758.5453) % 1, mAge = seconds - mk * 40 - mr * 30;
    if ((this.weather === 'sun' || this.weather === 'petal' || this.weather === 'leaf') && this.n > 0.7 && !reduce && mAge > 0 && mAge < 0.7) {
      u.meteor.value.set(viewColumn(mr * 360) + mAge * 60, 20 + mr * 40 + mAge * 30, 1 - mAge / 0.7, 14 + mr * 10);
    } else u.meteor.value.set(0, 0, 0, 0);
    // 번개: 비 오는 날 저녁 · 밤에 가끔 친다.
    let flash = 0, boltSeen = 0, bx = 0, by = 0, key = 0;
    // 번개: 비 오는 날 저녁 · 밤에 가끔, 뇌우는 낮에도 자주(5초 마디마다 열에 일곱) 친다.
    if (this.rain && !reduce && (this.storm || this.n > 0.25)) {
      const beat = this.storm ? 5 : 9;
      key = Math.floor(seconds / beat);
      const r = Math.abs(Math.sin(key * 12.9898) * 43758.5453) % 1, at = key * beat + r * (beat - 1);
      if (r < (this.storm ? 0.7 : 0.45) && seconds >= at) { const age = seconds - at; flash = Math.exp(-age * 7) * 0.9; boltSeen = age < 0.25 ? 1 : 0; bx = viewColumn(180 + r * 160); by = 12 + r * 30; }
    }
    u.flash.value = flash; u.bolt.value.set(bx, by, boltSeen, key);
    this.light.flash = flash;
    // 무지개: 해 반대편, 해의 높이가 1~40° 일 때만
    const age = seconds - this.bowFrom;
    const strength = age >= 0 && age < 600 ? Math.min(1, age / 20) * (1 - age / 600) : 0;
    u.bow.value.set((this.sunAz + 180) % 360, -this.sunE, strength * (this.sunE > 1 && this.sunE < 40 ? 1 : 0), 0);
    u.smoke.value = reduce ? 0.6 : 1;
  }
  /** 날씨 창에서 고르지 않아도 무지개를 볼 수 있게: 미리보기 · 시험용. */
  showRainbow(seconds: number): void { this.bowFrom = seconds; }
  dispose(): void {
    this.dots?.dispose();
    this.upperMaterial.dispose(); this.upper.geometry.dispose();
    this.map.dispose(); this.clouds.dispose(); this.air.dispose(); this.palette.dispose(); this.near.dispose(); this.wide.dispose(); this.material.dispose(); this.mesh.geometry.dispose();
  }
}

/** 풍경 그림(점검용): 크기 · 바이트(재질 번호 + 도트 구름 + 불빛 번짐 둘) · 재질의 수. */
export function terraceViewStats(): { width: number; height: number; bytes: number; materials: number } {
  const b = built ??= build();
  return { width: VIEW_W, height: VIEW_H, bytes: b.data.length + b.clouds.length + b.air.length + b.near.length + b.wide.length, materials: b.mats.length };
}
