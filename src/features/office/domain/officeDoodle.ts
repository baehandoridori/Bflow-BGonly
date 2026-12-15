/**
 * 모니터 낙서: 점을 다루는 셈(three 도 DOM 도 없다). 적는 법은 shared/officeArt.ts 의 officeDoodleFinePack(또렷한 판)과 officeDoodlePack(옛 판).
 * v1.163.0 부터 앱 안의 낙서는 늘 또렷한 판(256 × 144)이다: 옛 앱이 그린 것(fine 없음)은 받을 때 두 배로 키운다(officeDoodleRead).
 *
 * 종이의 색(빈 점이 보이는 색): fine 이 있는 낙서(새 앱이 그린 것)는 흰 화면, fine 이 없는 낙서(옛 앱이 그린 것)는 그린 사람이 본 그대로
 * 어두운 화면이다(dark — v1.162.0 의 종이는 어두운 색이라 흰 붓이 가장 잘 보이는 색이었다. 흰 종이에 올리면 흰 선이 사라진다).
 * 새 앱이 걸 때 옛 앱용 data 는 빈 점을 흰색으로 칠해 보낸다(officeDoodleSend) — 어두운 종이로 보는 옛 앱에도 흰 화면에 그린 선으로 보인다.
 */
import {
  OFFICE_DOODLE_FINE_H, OFFICE_DOODLE_FINE_W, officeDoodleFinePack, officeDoodleFineUnpack, officeDoodleLarge, officeDoodlePack, officeDoodleSmall, officeDoodleUnpack,
} from '../../../shared/officeArt.ts';
import { createOfficePixels, officeHexToRgb } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';

/**
 * 한 사람의 모니터에 걸린 낙서. pixels 가 null 이면 지운 것이다(번호만 남는다). 그림은 늘 256 × 144 다.
 * dark 는 옛 앱이 그린 것(fine 없음)이라 빈 점이 어두운 종이(OFFICE_DOODLE_DARK)로 보인다는 뜻이다(officeDoodlePaper).
 */
export interface OfficeDoodle { version: number; by: string; at: string; pixels: OfficePixels | null; dark?: boolean }

/** 낙서의 빈 점이 보이는 색: 흰 화면(한솔: '모니터 화면은 기본 하얀색으로'). 그리는 판 · 무대의 모니터 · 크게 보기가 같이 쓴다. 지우개는 빈 점이다. */
export const OFFICE_DOODLE_PAPER = '#ffffff';
/** 옛 앱(v1.162.0)이 그린 낙서(fine 없음)의 종이: 그린 사람이 본 어두운 화면. v1.162.0 의 OFFICE_SCREEN_DARK(domain/officeSpot.ts)와 같은 값이다. */
export const OFFICE_DOODLE_DARK = '#141824';
/** 그 낙서의 종이 색. 낙서가 없으면 흰 화면. */
export const officeDoodlePaper = (doodle: { dark?: boolean } | null | undefined): string => (doodle?.dark ? OFFICE_DOODLE_DARK : OFFICE_DOODLE_PAPER);

export const officeDoodleBlank = (): OfficePixels => createOfficePixels(OFFICE_DOODLE_FINE_W, OFFICE_DOODLE_FINE_H);
export const officeDoodleCopy = (px: OfficePixels | null): OfficePixels => (px ? { w: px.w, h: px.h, data: new Uint8ClampedArray(px.data) } : officeDoodleBlank());

/** 칠한 점이 하나도 없는가(빈 그림은 걸지 않는다). */
export function officeDoodleEmpty(px: OfficePixels): boolean {
  for (let i = 3; i < px.data.length; i += 4) if (px.data[i] >= 128) return false;
  return true;
}

/**
 * 서버의 본문(data · fine)을 그림으로: 또렷한 판이 맞으면 그것(흰 종이), 아니면 옛 판을 두 배로 키운 것(dark — 어두운 종이). 둘 다 풀 수 없으면
 * pixels 가 null 이다.
 */
export function officeDoodleRead(data: string | null, fine?: string | null): { pixels: OfficePixels | null; dark: boolean } {
  if (data === null) return { pixels: null, dark: false };
  const sharp = officeDoodleFineUnpack(fine);
  if (sharp) return { pixels: sharp, dark: false };
  const old = officeDoodleUnpack(data);
  return old ? { pixels: officeDoodleLarge(old), dark: true } : { pixels: null, dark: false };
}
export const officeDoodleFromSent = (data: string | null, fine?: string | null): OfficePixels | null => officeDoodleRead(data, fine).pixels;

/** 빈 점(칠하지 않은 점)을 그 색으로 칠한 사본. */
function officeDoodleFilled(px: { w: number; h: number; data: ArrayLike<number> }, hex: string): OfficePixels {
  const out: OfficePixels = { w: px.w, h: px.h, data: new Uint8ClampedArray(px.data) }, [r, g, b] = officeHexToRgb(hex);
  for (let i = 0; i < out.data.length; i += 4) if (out.data[i + 3] < 128) { out.data[i] = r; out.data[i + 1] = g; out.data[i + 2] = b; out.data[i + 3] = 255; }
  return out;
}

/**
 * 그림판에 올리거나 남의 것과 합칠 그림: 어두운 종이의 낙서(dark)는 빈 점을 그 종이색으로 칠한 사본이다 — 보던 그대로 이어 그리고, 걸면 그 판이
 * fine 이 된다(지우개는 흰 종이). 흰 종이의 낙서는 그대로.
 */
export function officeDoodleOnPaper(doodle: Pick<OfficeDoodle, 'pixels' | 'dark'> | null | undefined): OfficePixels | null {
  const px = doodle?.pixels ?? null;
  return px && doodle?.dark ? officeDoodleFilled(px, OFFICE_DOODLE_DARK) : px;
}

/**
 * 걸 그림(256 × 144)을 서버에 보낼 두 글로: 옛 앱이 읽을 data(줄인 것)와 fine. 색이 255가지를 넘거나 크기가 다르면 null(부르는 쪽이 먼저 색을 줄인다).
 * data 는 빈 점을 흰색으로 칠해 보낸다 — 옛 앱(v1.162.0)은 빈 점을 어두운 화면으로 그리므로, 칠하지 않으면 흰 화면에 그린 선이 거기서는 어둠에 뜬다.
 * 흰색을 더해 색이 255가지를 넘으면 칠하지 않은 것을 보낸다. 같은 그림이면 늘 같은 글이다(서버의 '같은 내용이면 쓰지 않는다'가 그대로 맞는다).
 */
export function officeDoodleSend(px: OfficePixels): { data: string; fine: string } | null {
  const fine = officeDoodleFinePack(px);
  if (fine === null) return null;
  const small = officeDoodleSmall(px), data = officeDoodlePack(officeDoodleFilled(small, OFFICE_DOODLE_PAPER)) ?? officeDoodlePack(small);
  return data !== null ? { data, fine } : null;
}

/** 그리는 사이 남이 먼저 걸었다: 내가 바꾼 점(base 와 달라진 점 — 지운 점도)만 지금 걸린 것(theirs) 위에 얹는다. */
export function officeDoodleMerge(base: OfficePixels | null, mine: OfficePixels, theirs: OfficePixels | null): OfficePixels {
  const out = officeDoodleCopy(theirs), from = base ?? officeDoodleBlank();
  for (let i = 0; i < mine.data.length; i += 4) {
    if ([0, 1, 2, 3].every((at) => mine.data[i + at] === from.data[i + at])) continue;
    for (let at = 0; at < 4; at++) out.data[i + at] = mine.data[i + at];
  }
  return out;
}
