/** 모니터 낙서: 점을 다루는 셈(three 도 DOM 도 없다). 적는 법은 shared/officeArt.ts 의 officeDoodlePack. */
import { OFFICE_DOODLE_H, OFFICE_DOODLE_W } from '../../../shared/officeArt.ts';
import { createOfficePixels } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';

/** 한 사람의 모니터에 걸린 낙서. pixels 가 null 이면 지운 것이다(번호만 남는다). */
export interface OfficeDoodle { version: number; by: string; at: string; pixels: OfficePixels | null }

export const officeDoodleBlank = (): OfficePixels => createOfficePixels(OFFICE_DOODLE_W, OFFICE_DOODLE_H);
export const officeDoodleCopy = (px: OfficePixels | null): OfficePixels => (px ? { w: px.w, h: px.h, data: new Uint8ClampedArray(px.data) } : officeDoodleBlank());

/** 칠한 점이 하나도 없는가(빈 그림은 걸지 않는다). */
export function officeDoodleEmpty(px: OfficePixels): boolean {
  for (let i = 3; i < px.data.length; i += 4) if (px.data[i] >= 128) return false;
  return true;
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
