/**
 * 아기 고양이 '정대준주니어'의 털 그림 한 장(512×512) — 왼쪽 위가 얼굴, 오른쪽 위가 몸 앞, 왼쪽 아래가 등, 오른쪽 아래가 흰 발과 까만 다리다. 몇 개
 * 안 되는 면(render/KittenModel.ts)에 이 그림을 입힌다.
 *
 * 한솔이 확정한 시안(docs/superpowers/mockups/2026-12-24-office-kitten/kitten.js 의 paintFur, 턱시도)의 붓질을 그대로 옮긴 것이다. 다시 그리거나
 * 숫자를 바꾸지 않는다 — tests/officeKittenArt.test.ts 가 붓질 하나하나를 시안과 견준다. 난수는 정해 둔 씨앗이라 늘 같은 그림이고, 눈을 감은 얼굴은
 * 눈 말고는 뜬 얼굴과 한 점도 다르지 않다.
 */
export const KITTEN_FUR = 512;

type Rgb = readonly [number, number, number];
const { PI, sin, cos, abs, max, floor, hypot, atan2, round, sqrt } = Math, TAU = PI * 2, S = 256;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v), lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const css = (c: Rgb, a = 1): string => `rgba(${round(c[0])},${round(c[1])},${round(c[2])},${a})`;

const BACK: Rgb = [30, 26, 28], WARM: Rgb = [74, 52, 40], PALE: Rgb = [246, 240, 234], PATCH: Rgb = [112, 84, 68], IRIS: Rgb = [44, 50, 70], DEEP: Rgb = [20, 22, 34], NOSE: Rgb = [236, 150, 146];
const WHITE: Rgb = [255, 255, 255], BLACK: Rgb = [6, 5, 8], LASH: Rgb = [10, 6, 6];
/** 코와 눈의 자리. */
const NX = 128, NY = 172, EX = 43, EYE = 130, R = 24;

function faceColor(x: number, y: number): Rgb {
  const dx = abs(x - NX), up = NY - y, cheek = 58 * sqrt(max(0, 1 - ((y - 190) / 46) ** 2)), blaze = max(up > 0 && up < 118 ? 8 + max(0, 92 - up) * 0.2 + max(0, 34 - up) * 0.5 : 0, cheek);
  return dx < blaze ? mix(PALE, [226, 196, 184], clamp(dx / blaze, 0, 1) ** 2 * 0.7) : mix(BACK, WARM, clamp(1 - (dx - blaze) / 26, 0, 1) * 0.62);
}

/** 512×512 의 빈 그림판에 털을 그린다. shut 이면 눈을 감은 얼굴이다. */
export function paintKittenFur(g: CanvasRenderingContext2D, shut = false): void {
  let seed = 7;
  const rnd = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const jitter = (col: Rgb, k: number): Rgb => { const d = (rnd() - 0.5) * k; return [clamp(col[0] + d, 0, 255), clamp(col[1] + d, 0, 255), clamp(col[2] + d * 0.92, 0, 255)]; };
  /** 털 한 가닥. */
  const strand = (x: number, y: number, a: number, l: number, col: Rgb, w: number, al: number): void => {
    g.strokeStyle = css(col, al); g.lineWidth = w; g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo(x + cos(a) * l * 0.5 + (rnd() - 0.5) * 2, y + sin(a) * l * 0.5 + (rnd() - 0.5) * 2, x + cos(a + (rnd() - 0.5) * 0.3) * l, y + sin(a + (rnd() - 0.5) * 0.3) * l);
    g.stroke();
  };
  /** 번지는 얼룩. */
  const soft = (x: number, y: number, rx: number, ry: number, col: Rgb, al: number, rot = 0): void => {
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(rx, ry);
    const q = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    q.addColorStop(0, css(col, al)); q.addColorStop(0.55, css(col, al * 0.72)); q.addColorStop(1, css(col, 0));
    g.fillStyle = q; g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill(); g.restore();
  };

  // ─── 얼굴 ───
  g.save(); g.beginPath(); g.rect(0, 0, S, S); g.clip();
  for (let y = 0; y < S; y += 4) for (let x = 0; x < S; x += 4) { g.fillStyle = css(faceColor(x + 2, y + 2)); g.fillRect(x, y, 5, 5); }
  for (const s of [1, -1]) { soft(NX + s * 88, 36, 20, 30, [226, 158, 150], 0.9, s * 0.5); soft(NX + s * 84, 48, 10, 18, [160, 96, 92], 0.5, s * 0.5); }
  for (let i = 0; i < 11500; i++) {
    const x = rnd() * S, y = rnd() * S, a = atan2(y - NY + (y < NY ? -14 : 8), (x - NX) * (y < NY ? 0.72 : 1.05)), col = jitter(faceColor(x, y), 40);
    strand(x, y, a, 5 + rnd() * 11, col, 0.6 + rnd() * 1.1, 0.34 + rnd() * 0.4);
  }
  for (const s of [1, -1]) for (let i = 0; i < 34; i++) strand(NX + s * (66 + rnd() * 24), 66 + rnd() * 8, -PI / 2 + s * (0.3 + rnd() * 0.5), 20 + rnd() * 20, jitter(PALE, 20), 0.9, 0.55);

  for (const s of [1, -1]) {
    const x = NX + s * EX, y = EYE;
    if (shut) {
      // 눈두덩의 털은 그대로 보이고, 아래로 휜 줄 하나만 남는다. 뜬 눈이 쓴 만큼 난수를 버려 그 뒤의 털이 달라지지 않게 한다.
      for (let i = 0; i < 140; i++) rnd();
      const line = (w: number, col: Rgb, a: number, dy = 0): void => { g.strokeStyle = css(col, a); g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - s * 21, y + 3 + dy); g.quadraticCurveTo(x + s * 1, y + 21 + dy, x + s * 23, y + 1 + dy); g.stroke(); };
      soft(x, y - 2, 27, 19, mix(WARM, PALE, 0.16), 0.42); soft(x, y + 14, 24, 9, LASH, 0.7);
      line(8, LASH, 0.95); line(4.4, mix(WARM, PALE, 0.62), 1, 1.4);
      continue;
    }
    soft(x, y + 2, R * 1.5, R * 1.4, [16, 10, 10], 0.75); g.save(); g.beginPath(); g.ellipse(x, y, R, R * 0.98, s * 0.12, 0, TAU); g.clip();
    const q = g.createRadialGradient(x, y + 6, 4, x, y, R);
    q.addColorStop(0, css(mix(IRIS, WHITE, 0.15))); q.addColorStop(0.7, css(IRIS)); q.addColorStop(1, css(DEEP)); g.fillStyle = q; g.fillRect(x - R, y - R, R * 2, R * 2);
    for (let i = 0; i < 70; i++) { const a = rnd() * TAU; g.strokeStyle = css(rnd() < 0.5 ? mix(IRIS, WHITE, 0.3) : DEEP, 0.35); g.lineWidth = 0.8; g.beginPath(); g.moveTo(x + cos(a) * 12, y + sin(a) * 12); g.lineTo(x + cos(a) * R, y + sin(a) * R); g.stroke(); }
    soft(x, y, R * 0.82, R * 0.86, BLACK, 1); g.fillStyle = css(BLACK); g.beginPath(); g.ellipse(x, y, R * 0.62, R * 0.68, 0, 0, TAU); g.fill();
    // 눈에 비친 창.
    soft(x, y + R * 0.62, R * 0.62, R * 0.26, [150, 176, 214], 0.5); soft(x - 8, y - 9, 8, 7, WHITE, 1);
    g.fillStyle = 'rgba(255,255,255,.96)'; g.beginPath(); g.ellipse(x - 8, y - 9, 4.6, 5.2, 0.3, 0, TAU); g.fill(); g.beginPath(); g.arc(x + 8, y + 9, 2, 0, TAU); g.fill();
    const lid = g.createLinearGradient(0, y - R, 0, y - R * 0.2);
    lid.addColorStop(0, 'rgba(8,4,4,.85)'); lid.addColorStop(1, 'rgba(8,4,4,0)'); g.fillStyle = lid; g.fillRect(x - R, y - R, R * 2, R); g.restore();
    g.strokeStyle = 'rgba(14,8,8,.9)'; g.lineWidth = 3; g.beginPath(); g.ellipse(x, y, R, R * 0.98, s * 0.12, 0, TAU); g.stroke(); soft(x - s * 23, y + 13, 6, 5, [226, 156, 148], 0.75);
  }

  // 코와 입, 수염.
  soft(NX, NY + 2, 20, 15, mix(NOSE, PALE, 0.35), 0.9); g.fillStyle = css(NOSE); g.beginPath(); g.moveTo(NX - 12, NY - 6); g.quadraticCurveTo(NX, NY - 11, NX + 12, NY - 6); g.quadraticCurveTo(NX + 7, NY + 6, NX, NY + 9); g.quadraticCurveTo(NX - 7, NY + 6, NX - 12, NY - 6); g.fill();
  soft(NX, NY - 5, 8, 3, [255, 226, 220], 0.75); soft(NX - 6, NY + 1, 3.4, 2.4, [120, 56, 56], 0.8); soft(NX + 6, NY + 1, 3.4, 2.4, [120, 56, 56], 0.8);
  g.strokeStyle = 'rgba(110,62,60,.75)'; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath(); g.moveTo(NX, NY + 9); g.lineTo(NX, NY + 17); g.moveTo(NX, NY + 17); g.quadraticCurveTo(NX - 9, NY + 27, NX - 20, NY + 20); g.moveTo(NX, NY + 17); g.quadraticCurveTo(NX + 9, NY + 27, NX + 20, NY + 20); g.stroke();
  for (const s of [1, -1]) {
    for (let i = 0; i < 9; i++) soft(NX + s * (16 + (i % 3) * 7), NY + 6 + floor(i / 3) * 5, 1.5, 1.5, [70, 46, 44], 0.55);
    for (let i = 0; i < 6; i++) { g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(NX + s * 18, NY + 6 + i * 2.4); g.quadraticCurveTo(NX + s * 60, NY - 4 + i * 6, NX + s * 104, NY - 14 + i * 14); g.stroke(); }
  }
  g.restore();

  // ─── 몸 앞 · 등 · 흰 발 · 까만 다리 ───
  const plain = (x0: number, y0: number, wide: number, color: (x: number, y: number) => Rgb, count: number): void => {
    g.save(); g.beginPath(); g.rect(x0, y0, wide, wide); g.clip();
    for (let y = 0; y < wide; y += 4) for (let x = 0; x < wide; x += 4) { g.fillStyle = css(color(x, y)); g.fillRect(x0 + x, y0 + y, 5, 5); }
    for (let i = 0; i < count; i++) { const x = rnd() * wide, y = rnd() * wide; strand(x0 + x, y0 + y, PI / 2 + (rnd() - 0.5) * 0.7, 7 + rnd() * 13, jitter(color(x, y), 44), 0.7 + rnd() * 1.2, 0.3 + rnd() * 0.4); }
    g.restore();
  };
  plain(S, 0, S, (x, y) => mix(BACK, PATCH, clamp((1.08 - hypot((x - 128) / 40, (y - 160) / 58)) * 3, 0, 1) * 0.85), 6500);
  plain(0, S, S, () => BACK, 6500);
  plain(S, S, 128, () => PALE, 1300);
  plain(S + 128, S, 128, () => BACK, 1300);
}
