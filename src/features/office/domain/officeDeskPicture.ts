/**
 * 소품의 또렷한 그림을 만드는 계산 — 넣은 그림(사진 · 파일)을 128점에 맞추기, 색을 255가지로 줄이기, 16점 소품을 64점으로 늘리기.
 * DOM 도 three 도 없다: 같은 점을 주면 늘 같은 그림이 나온다. 파일을 점 자료로 여는 일은 officeDeskPictureFile.ts 가 한다.
 */
import { OFFICE_DESK_FINE_COLORS, OFFICE_DESK_FINE_DRAW, OFFICE_DESK_FINE_PHOTO } from '../../../shared/officeArt.ts';
import { createOfficePixels } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';

/** 넣을 그림의 점 자료(한 점에 4바이트, 투명도를 곱하지 않은 색). */
export interface OfficePicture { w: number; h: number; data: ArrayLike<number> }

/** 투명한 여백으로 보고 잘라 내는 투명도(이보다 옅은 점). */
const MARGIN_ALPHA = 64;

// ─── 색 줄이기 ───

/** 색 하나: 값(0xrrggbb)과, 그 색으로 칠한 점의 수. */
type Ink = { rgb: number; n: number };
const channel = (rgb: number, at: number) => (rgb >> (16 - at * 8)) & 255;

interface Box { inks: Ink[]; /** 가장 넓게 퍼진 갈래(빨강 0 · 초록 1 · 파랑 2). */ wide: number; /** 먼저 나눌 만한 정도. 한 가지 색이면 0. */ score: number }

function boxOf(inks: Ink[]): Box {
  let wide = 0, spread = 0, n = 0;
  for (const ink of inks) n += ink.n;
  for (let at = 0; at < 3; at++) {
    let low = 255, high = 0;
    for (const { rgb } of inks) { const v = channel(rgb, at); low = Math.min(low, v); high = Math.max(high, v); }
    if (high - low > spread) { spread = high - low; wide = at; }
  }
  return { inks, wide, score: spread * n };
}

/** 상자를 가장 넓게 퍼진 갈래로 줄 세워, 점의 수가 반씩 되는 데서 둘로 나눈다(둘 다 비지 않는다). */
function split({ inks, wide }: Box): [Box, Box] {
  const line = [...inks].sort((a, b) => channel(a.rgb, wide) - channel(b.rgb, wide) || a.rgb - b.rgb);
  let total = 0, sum = 0, cut = 1;
  for (const ink of line) total += ink.n;
  for (let i = 0; i < line.length - 1; i++) {
    sum += line[i].n;
    cut = i + 1;
    if (sum * 2 >= total) break;
  }
  return [boxOf(line.slice(0, cut)), boxOf(line.slice(cut))];
}

/**
 * 색을 limit 가지 안으로 줄인다(가까운 색끼리 묶어 그 평균으로 — median cut). 칠한 점은 모두 불투명해지고, 투명도가 절반이 안 되는 점은
 * 빈 점이 된다(저장하는 글이 그렇게 적는다). **이미 그 안이면 색은 하나도 바뀌지 않는다.** 받은 그림은 건드리지 않는다.
 */
export function officeDeskFewColors(px: OfficePixels, limit = OFFICE_DESK_FINE_COLORS): OfficePixels {
  const { w, h, data } = px, out = createOfficePixels(w, h), counts = new Map<number, number>();
  const rgbAt = (i: number) => (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] >= 128) { const rgb = rgbAt(i); counts.set(rgb, (counts.get(rgb) ?? 0) + 1); }
  const near = new Map<number, number>();
  if (counts.size > limit) {
    // 색의 순서가 점의 자리에 기대지 않게 값으로 세운다.
    const boxes = [boxOf([...counts].map(([rgb, n]) => ({ rgb, n })).sort((a, b) => a.rgb - b.rgb))];
    while (boxes.length < limit) {
      let at = 0;
      for (let i = 1; i < boxes.length; i++) if (boxes[i].score > boxes[at].score) at = i;
      boxes.splice(at, 1, ...split(boxes[at]));
    }
    for (const { inks } of boxes) {
      let r = 0, g = 0, b = 0, n = 0;
      for (const ink of inks) { r += channel(ink.rgb, 0) * ink.n; g += channel(ink.rgb, 1) * ink.n; b += channel(ink.rgb, 2) * ink.n; n += ink.n; }
      const mean = (Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n);
      for (const ink of inks) near.set(ink.rgb, mean);
    }
  }
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const rgb = rgbAt(i), now = near.get(rgb) ?? rgb;
    out.data[i] = now >> 16; out.data[i + 1] = (now >> 8) & 255; out.data[i + 2] = now & 255; out.data[i + 3] = 255;
  }
  return out;
}

// ─── 넣은 그림 ───

/** 보이는 점들을 둘러싼 네모. 하나도 없으면 null. */
function inkBox({ w, h, data }: OfficePicture): { x: number; y: number; w: number; h: number } | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * 4 + 3] < MARGIN_ALPHA) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** 한 줄(from 점)을 to 점으로 옮길 때, 새 점마다 덮는 옛 점들과 그 몫. 줄일 때는 덮는 점 전부의 평균이고, 늘릴 때는 점이 또렷하게 커진다. */
function spans(from: number, to: number): { at: number; part: number }[][] {
  const step = from / to;
  return Array.from({ length: to }, (_, i) => {
    const a = i * step, b = Math.min(from, a + step), out: { at: number; part: number }[] = [];
    for (let at = Math.floor(a); at < b; at++) { const part = Math.min(b, at + 1) - Math.max(a, at); if (part > 1e-9) out.push({ at, part: part / (b - a) }); }
    return out;
  });
}

/**
 * 넣은 그림을 소품 한 장(128 × 128점)으로 만든다: 투명한 여백을 잘라 내고, 비율대로 꽉 차게 맞춰(잘라 내지 않는다) 아래쪽 가운데에 둔다.
 * 줄일 때는 새 점 하나가 덮는 옛 점 전부를 투명도를 곱해 평균 낸다. 색은 255가지까지, 반투명은 없다. 보이는 점이 하나도 없으면 null.
 */
export function officeDeskPicture(from: OfficePicture): OfficePixels | null {
  const size = OFFICE_DESK_FINE_PHOTO;
  const box = from.w > 0 && from.h > 0 && from.data.length >= from.w * from.h * 4 ? inkBox(from) : null;
  if (!box) return null;
  const scale = size / Math.max(box.w, box.h), w = Math.max(1, Math.round(box.w * scale)), h = Math.max(1, Math.round(box.h * scale));
  const across = spans(box.w, w), down = spans(box.h, h), { data } = from;
  // 가로부터 줄인다(색에 투명도를 곱한 값으로 — 투명한 점의 색이 가장자리에 번지지 않게).
  const rows = new Float32Array(w * box.h * 4);
  for (let y = 0; y < box.h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (const { at, part } of across[x]) {
      const i = ((box.y + y) * from.w + box.x + at) * 4, alpha = data[i + 3] * part;
      r += data[i] * alpha; g += data[i + 1] * alpha; b += data[i + 2] * alpha; a += alpha;
    }
    const o = (y * w + x) * 4;
    rows[o] = r; rows[o + 1] = g; rows[o + 2] = b; rows[o + 3] = a;
  }
  const small = new Float32Array(w * h * 4);
  let ink = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    for (const { at, part } of down[y]) for (let k = 0; k < 4; k++) small[o + k] += rows[(at * w + x) * 4 + k] * part;
    ink += small[o + 3] / 255;
  }
  // 칠한 점으로 볼 투명도: 절반. 다만 가는 선만 있는 그림은 줄이면 어디도 절반이 안 된다 — 칠한 넓이가 남게 문턱을 낮춘다.
  const alphas = Array.from({ length: w * h }, (_, i) => small[i * 4 + 3]).sort((a, b) => b - a);
  const enough = Math.max(1, Math.min(128, alphas[Math.max(0, Math.min(alphas.length, Math.round(ink)) - 1)]));
  const out = createOfficePixels(size, size), left = Math.floor((size - w) / 2), top = size - h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, a = small[i + 3], o = ((top + y) * size + left + x) * 4;
    if (a < enough) continue;
    out.data[o] = Math.round(small[i] / a); out.data[o + 1] = Math.round(small[i + 1] / a); out.data[o + 2] = Math.round(small[i + 2] / a); out.data[o + 3] = 255;
  }
  return officeDeskFewColors(out);
}

/**
 * 그림 파일 count 장을 넣은 뒤 알릴 한 줄. said 는 넣은 것에 대한 말(하나도 못 넣었으면 빈 글), bad 는 넣지 못한 파일들이다. 한 장만 넣으려 했으면
 * 까닭만, 여러 장이면 몇 장이 왜 빠졌는지 파일 이름과 함께 말한다.
 */
export function officeDeskPicturesSay(said: string, bad: readonly { name: string; why: string }[], count: number): string {
  if (bad.length === 0 || count === 1) return bad[0]?.why ?? said;
  const names = bad.slice(0, 3).map(({ name }) => name).join(', ') + (bad.length > 3 ? ` 외 ${bad.length - 3}장` : '');
  return `${said} ${count}장 가운데 ${bad.length}장은 넣지 못했어요: ${names}${bad.length === 1 ? ` — ${bad[0].why}` : ''}`.trim();
}

/** 16점 소품을 네 배로 늘린 64점 그림(점 하나가 네모 넷 × 넷이 된다 — 모습은 그대로다). */
export function officeDeskDenser(px: OfficePixels): OfficePixels {
  const size = OFFICE_DESK_FINE_DRAW, out = createOfficePixels(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (Math.floor(y * px.h / size) * px.w + Math.floor(x * px.w / size)) * 4, o = (y * size + x) * 4;
    for (let k = 0; k < 4; k++) out.data[o + k] = px.data[i + k];
  }
  return out;
}
