/**
 * 책상 위 소품에 붙이는 도트 그림 — 머그컵의 커피, 액자 속 그림, 노트북의 자판, 달력의 낱장, 피규어의 얼굴, 휴지 상자의 윗면,
 * 과자 봉지의 앞면. 한 칸 = 32점 기준이다(그림의 점 수 = 붙는 면의 점 수). three·DOM 이 없다.
 */
import { createOfficePixels, fillOfficeRect } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';

function sheet(w: number, h: number, base: string): OfficePixels {
  const art = createOfficePixels(w, h);
  fillOfficeRect(art, base, 0, 0, w, h);
  return art;
}

/** 머그컵의 윗면(4×4점): 흰 테두리 안의 커피. */
export function officeMugTopPixels(): OfficePixels {
  const art = sheet(4, 4, '#f1efe9');
  fillOfficeRect(art, '#6b4a36', 1, 1, 2, 2);
  return art;
}

/** 액자의 앞면(7×6점): 나무 테 안에 하늘 · 해 · 언덕. */
export function officeFramePixels(): OfficePixels {
  const art = sheet(7, 6, '#8a6f5a');
  fillOfficeRect(art, '#a8deef', 1, 1, 5, 4);
  fillOfficeRect(art, '#fdcb6e', 4, 1, 1, 1);
  fillOfficeRect(art, '#4f8a5b', 1, 4, 5, 1);
  fillOfficeRect(art, '#5fa36b', 2, 3, 2, 1);
  return art;
}

/** 노트북 몸통의 윗면(12×9점): 은색 판 위의 자판과 그 아래의 터치패드. */
export function officeLaptopKeysPixels(): OfficePixels {
  const art = sheet(12, 9, '#c9ccd4');
  fillOfficeRect(art, '#3a3d52', 1, 1, 10, 4);
  for (let x = 2; x < 11; x += 2) fillOfficeRect(art, '#55597a', x, 2, 1, 1);
  for (let x = 1; x < 11; x += 2) fillOfficeRect(art, '#55597a', x, 4, 1, 1);
  fillOfficeRect(art, '#a9adba', 4, 6, 4, 2);
  return art;
}

/** 탁상 달력의 앞면(6×4점): 빨간 머리띠와 날짜 점. */
export function officeCalendarPixels(): OfficePixels {
  const art = sheet(6, 4, '#f1efe9');
  fillOfficeRect(art, '#e0675a', 0, 0, 6, 1);
  for (let y = 2; y < 4; y++) for (let x = 1; x < 6; x += 2) fillOfficeRect(art, y === 2 && x === 3 ? '#6c5ce7' : '#a9adba', x, y, 1, 1);
  return art;
}

/** 피규어의 얼굴(4×3점): 연보라 머리에 눈 둘. */
export function officeFigureFacePixels(): OfficePixels {
  const art = sheet(4, 3, '#a29bfe');
  fillOfficeRect(art, '#2b2d3a', 0, 1, 1, 1);
  fillOfficeRect(art, '#2b2d3a', 3, 1, 1, 1);
  fillOfficeRect(art, '#f1efe9', 1, 2, 2, 1);
  return art;
}

/** 휴지 상자의 윗면(8×4점): 가운데의 뽑는 구멍. */
export function officeTissueTopPixels(): OfficePixels {
  const art = sheet(8, 4, '#a9cbe3');
  fillOfficeRect(art, '#f1efe9', 2, 1, 4, 2);
  return art;
}

/** 과자 봉지의 앞면(4×6점): 겨자색 봉지에 빨간 띠. */
export function officeSnackPixels(): OfficePixels {
  const art = sheet(4, 6, '#e0a340');
  fillOfficeRect(art, '#f1d28a', 0, 0, 4, 1);
  fillOfficeRect(art, '#e0675a', 0, 2, 4, 2);
  fillOfficeRect(art, '#f1efe9', 1, 2, 2, 1);
  return art;
}
