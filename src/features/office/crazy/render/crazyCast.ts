/**
 * 명훈카와 그림 — GitHub 에 올리지 않기로 했다(한솔 2026-12-22). git 이 무시하는 crazy-arcade.local 에서 묶을 때만 읽고
 * (vite.config.ts 의 officeCrazyCast), 그 파일이 없는 PC 와 시험에서는 코드로 그린 분홍 인형이 대신한다.
 * 그림 데이터를 이 저장소의 코드 · 문서 · 시험에 옮겨 적지 않는다(tests/officeCrazyArt.test.ts 가 본다).
 */
import { OFFICE_AVATAR_H, OFFICE_AVATAR_W, officeBase64ToBytes } from '../../../../shared/officeArt.ts';
import { createOfficePixels, fillOfficeRect as rect, outlineOfficePixels } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';
import type { OfficeArt } from '../../domain/officeSprite.ts';
import { INK, dot, ellipse } from './crazyBrush.ts';

export interface CrazyCast {
  /** 명훈카와의 정면. */
  mh: OfficePixels | null;
  /** 이 PC 의 내 캐릭터 — 개발 실행에만 들어온다(미리보기의 가짜 계정에는 내 그림이 없다). */
  me: OfficeArt | null;
}

declare const __BFLOW_CRAZY_CAST__: unknown;

function picture(text: unknown): OfficePixels | null {
  const data = officeBase64ToBytes(text, OFFICE_AVATAR_W * OFFICE_AVATAR_H * 4);
  return data && { w: OFFICE_AVATAR_W, h: OFFICE_AVATAR_H, data };
}

/** 그림 파일에 적힌 것을 읽는다. 크기가 다르거나 깨진 그림은 없는 것으로 친다. */
export function readCrazyCast(saved: unknown): CrazyCast {
  const { mh, me } = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  const poses = (me && typeof me === 'object' ? me : {}) as Record<string, unknown>;
  const [D, U, L, R] = [poses.D, poses.U, poses.L, poses.R].map(picture);
  return { mh: picture(mh), me: D && U && L && R ? { D, U, L, R } : null };
}

export const crazyCast: CrazyCast = readCrazyCast(typeof __BFLOW_CRAZY_CAST__ === 'undefined' ? null : __BFLOW_CRAZY_CAST__);

/** 그림 파일이 없을 때의 분홍 인형. */
export function crazyDoll(): OfficePixels {
  const px = createOfficePixels(OFFICE_AVATAR_W, OFFICE_AVATAR_H), pink = '#ffbcd9', deep = '#e58fb5';
  for (const x of [8, 24]) { ellipse(px, deep, x, 12.5, 4, 4.6); ellipse(px, pink, x, 12.2, 2.6, 3.2); }
  ellipse(px, deep, 16, 37, 8.6, 6.6); ellipse(px, pink, 16, 36, 7.8, 6);
  ellipse(px, '#fff4f9', 16, 37, 4.4, 3.8);
  for (const x of [11.5, 20.5]) { ellipse(px, deep, x, 42.4, 3.2, 2); ellipse(px, pink, x, 42, 2.4, 1.4); }
  ellipse(px, deep, 16, 22, 12.6, 10.8); ellipse(px, pink, 16, 21.2, 12, 10);
  ellipse(px, '#fff4f9', 16, 22.6, 9, 7);
  outlineOfficePixels(px, INK);
  for (const x of [11, 20]) { rect(px, INK, x, 20, 2, 3); dot(px, '#ffffff', x, 20); }
  for (const x of [8, 21]) rect(px, '#ff9fc1', x, 24, 3, 2);
  rect(px, INK, 15, 25, 2, 1); dot(px, INK, 14, 24); dot(px, INK, 17, 24);
  return px;
}

/** 해적 안대: 왼쪽 위에서 오른쪽 눈을 지나 볼 옆까지의 끈과 검은 안대. 받은 그림은 그대로 두고 새 그림을 준다. */
export function withEyepatch(src: OfficePixels): OfficePixels {
  const px = { w: src.w, h: src.h, data: src.data.slice() };
  const strap = [[5, 15], [6, 15], [7, 16], [8, 16], [9, 16], [10, 17], [11, 17], [12, 17], [13, 18], [14, 18], [15, 18], [16, 19], [17, 19], [23, 21], [24, 21], [25, 22], [26, 22], [27, 22]];
  for (const [x, y] of strap) dot(px, INK, x, y);
  rect(px, INK, 18, 18, 5, 1); rect(px, INK, 17, 19, 7, 4); rect(px, INK, 18, 23, 5, 1); rect(px, INK, 19, 24, 3, 1);
  rect(px, '#4a4560', 18, 19, 2, 1); dot(px, '#4a4560', 18, 20);
  return px;
}
