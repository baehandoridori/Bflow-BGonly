/**
 * 모니터 낙서: 점을 다루는 셈(three 도 DOM 도 없다). 적는 법은 shared/officeArt.ts 의 officeDoodleFinePack(또렷한 판)과 officeDoodlePack(옛 판).
 * v1.163.0 부터 앱 안의 낙서는 늘 또렷한 판(256 × 144)이다: 옛 앱이 그린 것(fine 없음)은 받을 때 두 배로 키운다(officeDoodleFromSent).
 */
import {
  OFFICE_DOODLE_FINE_H, OFFICE_DOODLE_FINE_W, officeDoodleFinePack, officeDoodleFineUnpack, officeDoodleLarge, officeDoodlePack, officeDoodleSmall, officeDoodleUnpack,
} from '../../../shared/officeArt.ts';
import { createOfficePixels } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';

/** 한 사람의 모니터에 걸린 낙서. pixels 가 null 이면 지운 것이다(번호만 남는다). 그림은 늘 256 × 144 다. */
export interface OfficeDoodle { version: number; by: string; at: string; pixels: OfficePixels | null }

/** 낙서의 빈 점이 보이는 색: 흰 화면(한솔: '모니터 화면은 기본 하얀색으로'). 그리는 판 · 무대의 모니터 · 크게 보기가 같이 쓴다. 지우개는 빈 점이다. */
export const OFFICE_DOODLE_PAPER = '#ffffff';

export const officeDoodleBlank = (): OfficePixels => createOfficePixels(OFFICE_DOODLE_FINE_W, OFFICE_DOODLE_FINE_H);
export const officeDoodleCopy = (px: OfficePixels | null): OfficePixels => (px ? { w: px.w, h: px.h, data: new Uint8ClampedArray(px.data) } : officeDoodleBlank());

/** 칠한 점이 하나도 없는가(빈 그림은 걸지 않는다). */
export function officeDoodleEmpty(px: OfficePixels): boolean {
  for (let i = 3; i < px.data.length; i += 4) if (px.data[i] >= 128) return false;
  return true;
}

/** 서버의 본문(data · fine)을 그림으로: 또렷한 판이 맞으면 그것, 아니면 옛 판을 두 배로 키운 것. 둘 다 풀 수 없으면 null. */
export function officeDoodleFromSent(data: string | null, fine?: string | null): OfficePixels | null {
  if (data === null) return null;
  const sharp = officeDoodleFineUnpack(fine);
  if (sharp) return sharp;
  const old = officeDoodleUnpack(data);
  return old && officeDoodleLarge(old);
}

/** 걸 그림(256 × 144)을 서버에 보낼 두 글로: 옛 앱이 읽을 data(줄인 것)와 fine. 색이 255가지를 넘거나 크기가 다르면 null(부르는 쪽이 먼저 색을 줄인다). */
export function officeDoodleSend(px: OfficePixels): { data: string; fine: string } | null {
  const fine = officeDoodleFinePack(px), data = fine === null ? null : officeDoodlePack(officeDoodleSmall(px));
  return fine !== null && data !== null ? { data, fine } : null;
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
