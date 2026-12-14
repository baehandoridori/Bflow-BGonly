/**
 * 책상 위 소품에 붙이는 그림 — 책의 등과 종이 단면 · 표지, 액자 속 풍경, 노트북의 자판과 화면, 피규어의 얼굴, 달력의 낱장,
 * 휴지 상자의 윗면과 앞면, 과자 봉지. three·DOM 이 없다.
 *
 * 소품은 화면 해상도로 또렷하게 그린다: 그림은 **한 칸 = 128점**(도트 한 점의 네 배)이고 그림의 점 수 = 붙는 면의 점 수 × 4 다
 * (OFFICE_DESK_ITEM_FINE). 화면이 작으면(한 칸이 화면의 64점) 두 점에 하나만 보이므로 꼭 보여야 하는 것은 두 점보다 가늘게 그리지 않고,
 * 되풀이하는 무늬의 바탕과 줄은 밝기 차이를 작게 둔다.
 */
import { createOfficePixels, fillOfficeRect } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';

/** 그림은 면의 도트 한 점을 이만큼 잘게 나눠 그린다. */
export const OFFICE_DESK_ITEM_FINE = 4;

function sheet(w: number, h: number, base: string): OfficePixels {
  const art = createOfficePixels(w, h);
  fillOfficeRect(art, base, 0, 0, w, h);
  return art;
}

/** 책등(가로 · 세로 점): 양 끝의 띠와 가운데의 제목 줄. */
export function officeBookSpinePixels(w: number, h: number, base: string, band: string, title: string): OfficePixels {
  const art = sheet(w, h, base), y = Math.floor(h / 2) - 1;
  for (const x of [3, w - 5]) fillOfficeRect(art, band, x, 0, 2, h);
  fillOfficeRect(art, title, 9, y, Math.round(w * 0.36), 2);
  fillOfficeRect(art, title, 11 + Math.round(w * 0.36), y, Math.round(w * 0.12), 2);
  return art;
}

/** 책의 종이 단면(가로 · 세로 점): 켜켜이 쌓인 결. */
export function officeBookPagesPixels(w: number, h: number): OfficePixels {
  const art = sheet(w, h, '#efeadf');
  for (let y = 1; y < h; y += 2) fillOfficeRect(art, '#ddd6c7', 0, y, w, 1);
  for (let x = 5; x < w; x += 11) fillOfficeRect(art, '#ddd6c7', x, (x * 3) % h, 5, 1);
  return art;
}

/** 맨 위 책의 표지(28×18점): 테두리 줄과 제목 칸. 아래쪽이 책등이다. */
export function officeBookCoverPixels(): OfficePixels {
  const art = sheet(28, 18, '#e0a340');
  fillOfficeRect(art, '#c98d30', 2, 2, 24, 14);
  fillOfficeRect(art, '#e0a340', 3, 3, 22, 12);
  fillOfficeRect(art, '#f5ead2', 8, 5, 12, 5);
  fillOfficeRect(art, '#b98533', 10, 6, 8, 1);
  fillOfficeRect(art, '#b98533', 11, 8, 6, 1);
  fillOfficeRect(art, '#f1d28a', 12, 11, 4, 2);
  return art;
}

/** 액자 속 그림(24×20점): 흰 여백(내려다보면 위아래가 줄어 보여 옆보다 넓다) 안에 하늘 · 해 · 먼 산 · 언덕과 나무 · 물가. */
export function officeFramePixels(): OfficePixels {
  const art = sheet(24, 20, '#f1efe9'), x0 = 1, y0 = 2, w = 22, h = 16;
  const at = (hex: string, x: number, y: number, ww: number, hh: number) => {
    const left = Math.max(0, x), right = Math.min(w, x + ww), top = Math.max(0, y), bottom = Math.min(h, y + hh);
    fillOfficeRect(art, hex, x0 + left, y0 + top, right - left, bottom - top);
  };
  at('#8ccbe4', 0, 0, w, 4); at('#a8deef', 0, 4, w, 3); at('#cdeef4', 0, 7, w, 3);
  // 해와 구름.
  at('#fdcb6e', 14, 1, 2, 4); at('#fdcb6e', 13, 2, 4, 2);
  at('#f1fafc', 3, 2, 5, 1); at('#f1fafc', 2, 3, 7, 1);
  // 먼 산: 봉우리 둘을 한 줄씩 넓혀 내려온다.
  for (let y = 5; y < 10; y++) { at('#7fa9b8', 6 - (y - 5) * 1.5 | 0, y, 2 + (y - 5) * 3, 1); at('#93b9c4', 13 - (y - 6), Math.max(6, y), 1 + (y - 6) * 2, 1); }
  at('#eef7f8', 6, 5, 2, 1);
  // 언덕, 그 위의 나무, 앞의 물가.
  at('#74b783', 0, 9, 9, 2); at('#5fa36b', 7, 9, 13, 2); at('#5fa36b', 0, 10, w, 3); at('#4f8a5b', 11, 11, 9, 2);
  at('#6b5646', 16, 8, 1, 3); at('#3f7349', 15, 5, 3, 3); at('#3f7349', 14, 6, 5, 2);
  at('#5fb3d1', 0, 13, w, 3); at('#a8deef', 3, 14, 5, 1); at('#a8deef', 11, 15, 4, 1);
  return art;
}

/** 노트북 몸통의 윗면(48×36점): 은색 판 위의 자판(다섯 줄과 스페이스 줄)과 그 아래의 터치패드. */
export function officeLaptopKeysPixels(): OfficePixels {
  const art = sheet(48, 36, '#c9ccd4'), key = '#4b4f68', deck = '#2f3242';
  fillOfficeRect(art, deck, 4, 3, 40, 18);
  // 자판은 네 점마다 하나(세 점의 자판과 한 점의 틈)다: 화면이 작아도 줄이 고르게 남는다.
  for (let row = 0; row < 4; row++) for (let x = 5; x + 3 <= 44; x += 4) fillOfficeRect(art, key, x, 4 + row * 4, 3, row === 0 ? 2 : 3);
  fillOfficeRect(art, deck, 4, 16, 40, 1);
  for (const [x, w] of [[5, 3], [9, 3], [13, 18], [32, 3], [36, 3], [40, 3]] as const) fillOfficeRect(art, key, x, 17, w, 3);
  // 강조 자판 하나(엔터)와 터치패드.
  fillOfficeRect(art, '#8f83f0', 41, 12, 2, 3);
  fillOfficeRect(art, '#a9adba', 15, 24, 18, 10);
  fillOfficeRect(art, '#bcc0ca', 16, 25, 16, 8);
  return art;
}

/** 노트북의 켜진 화면(48×32점): 그리는 프로그램 — 왼쪽의 도구, 가운데의 그림, 아래의 타임라인. */
export function officeLaptopScreenPixels(): OfficePixels {
  const art = sheet(48, 32, '#1c1e27');
  fillOfficeRect(art, '#33364a', 2, 2, 44, 27);
  fillOfficeRect(art, '#4b4f68', 2, 2, 44, 2);
  // 도구 막대.
  for (let i = 0; i < 4; i++) fillOfficeRect(art, i === 1 ? '#a29bfe' : '#6d7190', 3, 6 + i * 3, 2, 2);
  // 그림: 밝은 하늘과 언덕, 그 앞의 인물.
  fillOfficeRect(art, '#bfe6f2', 8, 5, 28, 14);
  fillOfficeRect(art, '#fdcb6e', 29, 7, 3, 3);
  fillOfficeRect(art, '#74b783', 8, 15, 28, 4); fillOfficeRect(art, '#74b783', 10, 14, 10, 1);
  fillOfficeRect(art, '#f0c9a8', 19, 8, 4, 4); fillOfficeRect(art, '#5b4636', 18, 7, 6, 2); fillOfficeRect(art, '#6c5ce7', 18, 12, 6, 5);
  // 오른쪽의 켜(레이어) 목록.
  for (let i = 0; i < 4; i++) fillOfficeRect(art, i === 0 ? '#8f83f0' : '#565b78', 38, 5 + i * 4, 7, 2);
  // 타임라인: 색 막대 셋과 지금 자리의 선.
  fillOfficeRect(art, '#262936', 2, 21, 44, 8);
  fillOfficeRect(art, '#74b9ff', 8, 22, 16, 2); fillOfficeRect(art, '#fdcb6e', 18, 24, 20, 2); fillOfficeRect(art, '#00b894', 8, 26, 10, 2);
  fillOfficeRect(art, '#e0675a', 26, 21, 1, 8);
  return art;
}

/**
 * 탁상 달력의 앞면(22×24점): 빨간 머리띠와 일곱 칸 다섯 줄의 날짜. 오늘은 보라, 일요일은 빨강이다.
 * 날짜 칸은 세로로 길게 그린다 — 내려다보면 앞면의 높이가 줄어 보여 네모가 된다.
 */
export function officeCalendarPixels(): OfficePixels {
  const art = sheet(22, 24, '#f6f4ee');
  fillOfficeRect(art, '#e0675a', 0, 0, 22, 4);
  fillOfficeRect(art, '#f6f4ee', 7, 1, 8, 2);
  // 1일은 화요일, 31일까지.
  for (let day = 1; day <= 31; day++) {
    const at = day + 1, x = 1 + (at % 7) * 3, y = 5 + Math.floor(at / 7) * 4;
    fillOfficeRect(art, day === 15 ? '#6c5ce7' : at % 7 === 0 ? '#e79a91' : '#b4b7c4', x, y, 2, 3);
  }
  return art;
}

/** 피규어의 얼굴(14×10점): 연보라 머리에 짙은 얼굴판, 빛나는 눈 둘과 웃는 입. */
export function officeFigureFacePixels(): OfficePixels {
  const art = sheet(14, 10, '#a29bfe');
  fillOfficeRect(art, '#2b2d3a', 2, 1, 10, 8); fillOfficeRect(art, '#2b2d3a', 1, 2, 12, 6);
  fillOfficeRect(art, '#a8deef', 3, 3, 2, 3); fillOfficeRect(art, '#a8deef', 9, 3, 2, 3);
  fillOfficeRect(art, '#a8deef', 5, 7, 4, 1); fillOfficeRect(art, '#a8deef', 4, 6, 1, 1); fillOfficeRect(art, '#a8deef', 9, 6, 1, 1);
  return art;
}

/** 휴지 상자의 윗면(30×14점): 하늘색 판과 가운데의 갸름한 구멍. */
export function officeTissueTopPixels(): OfficePixels {
  const art = sheet(30, 14, '#a9cbe3');
  fillOfficeRect(art, '#c4ddec', 6, 3, 18, 8); fillOfficeRect(art, '#c4ddec', 4, 4, 22, 6);
  fillOfficeRect(art, '#4f7590', 7, 5, 16, 4); fillOfficeRect(art, '#4f7590', 6, 6, 18, 2);
  return art;
}

/** 휴지 상자의 앞면(30×11점): 하늘색 바탕에 물결치는 흰 띠. */
export function officeTissueFrontPixels(): OfficePixels {
  const art = sheet(30, 11, '#8fb8d6');
  for (let x = 0; x < 30; x++) {
    const y = 4 + [0, 0, 1, 2, 2, 2, 1, 0][(x + 1) % 8];
    fillOfficeRect(art, '#e3edf3', x, y, 1, 3);
    fillOfficeRect(art, '#a9cbe3', x, y + 3, 1, 11);
  }
  return art;
}

/** 과자 봉지의 윗자락(16×4점): 눌러 붙인 세로 주름. */
export function officeSnackTopPixels(): OfficePixels {
  const art = sheet(16, 4, '#f1d28a');
  for (let x = 2; x < 16; x += 4) fillOfficeRect(art, '#e3bf70', x, 0, 2, 4);
  fillOfficeRect(art, '#d9b45f', 0, 3, 16, 1);
  return art;
}

/** 과자 봉지의 앞면(16×14점): 겨자색 봉지에 흰 글자가 든 빨간 이름표와 감자칩. */
export function officeSnackPixels(): OfficePixels {
  const art = sheet(16, 14, '#e0a340');
  fillOfficeRect(art, '#e9b65c', 1, 0, 2, 14);
  // 이름표와 글자.
  fillOfficeRect(art, '#e0675a', 0, 1, 16, 5);
  fillOfficeRect(art, '#f6f4ee', 3, 2, 3, 3); fillOfficeRect(art, '#f6f4ee', 7, 2, 2, 3); fillOfficeRect(art, '#f6f4ee', 10, 2, 3, 3);
  // 감자칩.
  fillOfficeRect(art, '#c98d30', 4, 8, 9, 5); fillOfficeRect(art, '#c98d30', 5, 7, 7, 1);
  fillOfficeRect(art, '#fbe3a6', 4, 8, 8, 4); fillOfficeRect(art, '#fbe3a6', 5, 7, 6, 1);
  fillOfficeRect(art, '#e8c069', 5, 9, 3, 1); fillOfficeRect(art, '#e8c069', 8, 10, 3, 1);
  return art;
}
