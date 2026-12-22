/**
 * 가구에 붙이는 도트 그림 — 모니터 화면, 책장 앞면, 수납장 문, 러그, 화분, 꾸미기 격자. 모두 임시 그림이다.
 * 한 칸 = 32점 기준으로 그린다(그림의 점 수 = 붙는 면의 크기 × 32). three·DOM 이 없다.
 */
import { OFFICE_TEXEL } from '../../../shared/officeLayout.ts';
import { createOfficePixels, fillOfficeRect, officeHexToRgb, officeShade, outlineOfficePixels } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';

const px = (cells: number) => Math.max(1, Math.round(cells * OFFICE_TEXEL));

/** 사무실에서 보는 수조. 깊이별 물빛과 비스듬한 창빛은 한 면에 그려 모든 가구가 공유한다. */
export function officeAquariumPixels(side = false): OfficePixels {
  const w = side ? 20 : 56, art = createOfficePixels(w, 24);
  const rect = (hex: string, x: number, y: number, dx = 1, dy = 1) => fillOfficeRect(art, hex, x, y, dx, dy);
  const water = ['#bcf4e6', '#70dcd8', '#4dc0ce', '#389ebd', '#3479a5', '#385985', '#323e6d', '#292749'];
  const sun = ['#fff7d6', '#acf6e2', '#83ddd9', '#5dbdce', '#4591b5', '#416f97', '#38537c', '#343663'];
  for (let y = 0; y < 21; y++) {
    const band = y < 1 ? 0 : y < 3 ? 1 : y < 6 ? 2 : y < 9 ? 3 : y < 13 ? 4 : y < 16 ? 5 : y < 19 ? 6 : 7;
    rect(water[band], 0, y, w);
    for (const [k, span] of [[9, 2], [16, 4], [38, 1], [42, 3], [54, 2]]) {
      rect(sun[band], k - Math.floor(y * .57), y, span);
    }
  }
  for (const [x, len] of [[2, 4], [9, 7], [24, 3], [32, 8], [48, 5]]) {
    rect('#ffeecc', x, 0, len);
    rect('#fffada', x + len - 2, 1, 3);
    rect('#c2f8e5', x, 2, 2);
  }
  // 모래의 높낮이, 수초 아래 남색 그림자, 햇빛을 받은 잎 끝.
  rect('#c78073', 0, 21, w, 3);
  for (let x = 0; x < w; x++) {
    const y = x % 9 < 4 ? 20 : 21;
    rect('#efb67c', x, y, 1, 23 - y);
    rect(x % 4 ? '#ffd296' : '#fff0b4', x, y);
    if (x % 7 === 4) rect('#9d636a', x, 22, 2);
  }
  for (const [start, height] of [[0, 13], [4, 9], [w-8, 7], [w-4, 14]]) {
    rect('#51415d', start - 1, 21, 6);
    for (let i = 0; i < height; i++) {
      const x = start + (i % 6 < 3 ? 0 : 1);
      rect('#183557', x, 21-i, 3);
      rect(i < 4 ? '#206178' : '#239990', x+1, 20-i, 2);
      if (i % 3 === 0) {
        const leaf = i % 2 ? x - 1 : x + 2;
        rect('#57c798', leaf, 20-i, 2);
        rect('#afe4a5', leaf, 19-i);
      }
    }
  }
  for (const x of [6, 22, 46]) {
    for (const y of [4, 7, 13, 17]) rect('#d3fbf6', x+y%2, y);
    rect('#96ede7', x+2, 11, 1, 2);
  }
  rect('#87deda', 0, 0, 1, 8);
  rect('#526a89', w-1, 1, 1, 21);
  rect('#403551', 0, 23, w);
  // 배경은 한 번만 확대한다. 물고기의 실제 그림을 담을 여유를 두고, 실루엣과 광선은 원래 도트 크기를 유지한다.
  const pane = createOfficePixels(side ? 48 : 128, 48);
  const from = new Uint32Array(art.data.buffer), to = new Uint32Array(pane.data.buffer);
  for (let y = 0; y < pane.h; y++) for (let x = 0; x < pane.w; x++) {
    to[y*pane.w+x] = from[(y>>1)*w+Math.floor(x*w/pane.w)];
  }
  return pane;
}

/** 위에서 봐도 수면과 유리의 두께가 읽히게 한다. 따뜻한 창 반사 옆에 찬 물결을 남긴다. */
export function officeAquariumSurface(): OfficePixels {
  const art = createOfficePixels(50, 16);
  const rect = (hex: string, x: number, y: number, w: number, h = 1) => fillOfficeRect(art, hex, x, y, w, h);
  rect('#2d5874', 0, 0, 50, 16);
  rect('#4499ac', 1, 1, 48, 14);
  rect('#65c0c6', 2, 3, 46, 11);
  for (let y = 1; y < 15; y++) {
    const x = 14 - Math.floor(y * .65);
    rect('#89dbd2', x, y, 5);
    rect('#e7ebc7', x+1, y, 2);
    rect('#a4e9d9', x+7, y, 1);
    rect('#81d3d1', x+23, y, 4);
  }
  for (const [x, y] of [[4, 7], [15, 4], [9, 11], [34, 6], [41, 10], [26, 12]]) {
    rect('#bcf4e6', x, y, 4);
    rect('#ebf6de', x+4, y-1, 2);
  }
  rect('#ffebc8', 1, 15, 15);
  rect('#a4ded7', 16, 15, 33);
  return art;
}

/** 러닝머신의 고무 발판과 조작부. 가는 홈과 작은 버튼은 입체 상자 대신 표면에 그린다. */
export function officeTreadmillPixels(panel: boolean, color: string): OfficePixels {
  const w = panel ? 24 : 23, h = panel ? 9 : 52;
  const art = createOfficePixels(w, h);
  fillOfficeRect(art, '#252834', 0, 0, w, h);
  if (panel) {
    fillOfficeRect(art, '#152433', 2, 1, 20, 5);
    for (const [x, len] of [[3, 5], [10, 2], [14, 4]]) fillOfficeRect(art, '#7ee4c1', x, 3, len, 1);
    for (const [i, ink] of [color, '#f6c047', '#ed604f'].entries()) fillOfficeRect(art, ink, 4 + 6 * i, 7, 4, 1);
  } else {
    for (let y = 2; y < h; y += 4) fillOfficeRect(art, '#383d4e', 1, y, w - 2, 1);
    for (const x of [1, w - 2]) fillOfficeRect(art, color, x, 0, 1, h);
    for (const y of [14, 37]) for (let n = 0; n < 4; n++) {
      fillOfficeRect(art, '#858fa4', 11 - n, y + n, 1, 2);
      fillOfficeRect(art, '#858fa4', 11 + n, y + n, 1, 2);
    }
  }
  return art;
}

/** 목재 상판에 얇은 나뭇결과 가운데 배선 덮개 한 쌍. */
export function officeMeetingTopPixels(color: string): OfficePixels {
  const art = createOfficePixels(94, 55);
  fillOfficeRect(art, color, 0, 0, 94, 55);
  for (let y = 3; y < 54; y += 4) {
    fillOfficeRect(art, officeShade(color, -.055), (y * 11) % 49, y, 13 + y % 22, 1);
  }
  for (const x of [25, 57]) {
    fillOfficeRect(art, officeShade(color, -.35), x, 25, 12, 5);
    fillOfficeRect(art, '#4b4e59', x + 1, 26, 10, 3);
    fillOfficeRect(art, '#94979f', x + 1, 26, 10, 1);
    fillOfficeRect(art, '#292936', x + 3, 28, 6, 1);
  }
  return art;
}

/**
 * 책상 위 모니터의 화면. 기본은 0.86 × 0.52칸(모니터 하나 · 둘), 셋일 때는 0.6 × 0.44칸으로 좁게 그린다.
 * show 는 화면에 띄운 것: 0 문서(모니터가 하나뿐이던 때의 그림 그대로), 1 어두운 편집기, 2 막대 그림표.
 */
export function officeScreenPixels(cellsW = 0.86, cellsH = 0.52, show = 0): OfficePixels {
  const w = px(cellsW), h = px(cellsH), art = createOfficePixels(w, h);
  fillOfficeRect(art, '#23252f', 0, 0, w, h);
  if (show === 1) {
    fillOfficeRect(art, '#2b2d3a', 1, 1, w - 2, h - 2);
    fillOfficeRect(art, '#3a3d52', 1, 1, w - 2, 2);
    const inks = ['#a29bfe', '#74b9ff', '#fdcb6e', '#00b894', '#e8e8ee'];
    for (let row = 0, y = 4; y < h - 2; row++, y += 2) {
      const indent = 3 + (row % 3) * 2;
      fillOfficeRect(art, inks[row % inks.length], indent, y, Math.max(3, Math.min(w - indent - 3, 5 + (row * 7) % 9)), 1);
    }
    return art;
  }
  if (show === 2) {
    fillOfficeRect(art, '#f4f1ea', 1, 1, w - 2, h - 2);
    fillOfficeRect(art, '#d9d3c7', 3, h - 4, w - 6, 1);
    const bars = ['#6c5ce7', '#00b894', '#fdcb6e', '#74b9ff', '#e0675a'];
    for (let i = 0, x = 4; x + 2 < w - 3; i++, x += 3) {
      const tall = 2 + (i * 5) % (h - 8);
      fillOfficeRect(art, bars[i % bars.length], x, h - 4 - tall, 2, tall);
    }
    return art;
  }
  fillOfficeRect(art, '#86cfe6', 1, 1, w - 2, h - 2);
  fillOfficeRect(art, '#a8deef', 1, 1, w - 2, 1);
  // 창 제목 줄, 글 세 줄, 강조 단추. 좁은 화면에서는 줄을 화면 안으로 줄이고 단추는 뺀다.
  const line = (y: number, length: number) => fillOfficeRect(art, y < 5 ? '#e8f6fb' : '#5fb3d1', 3, y, Math.min(length, w - 6), y < 5 ? 2 : 1);
  line(3, 11); line(7, 15); line(9, 11); line(11, 13);
  if (w >= 24) {
    fillOfficeRect(art, '#6c5ce7', w - 9, h - 7, 6, 4);
    fillOfficeRect(art, '#8f83f0', w - 9, h - 7, 6, 1);
  }
  return art;
}

const BOOKS = ['#6c5ce7', '#e0675a', '#2aa198', '#e0a340', '#d9d3c7', '#4a6fb5', '#b9684a'];

/** 책장 앞면(1.9 × 2.2칸): 고른 색의 틀과 네 단의 책. */
export function officeShelfPixels(tint: string): OfficePixels {
  const w = px(1.9), h = px(2.2), art = createOfficePixels(w, h);
  const frame = officeShade(tint, -0.12), back = officeShade(tint, -0.55), lip = officeShade(tint, 0.1);
  fillOfficeRect(art, frame, 0, 0, w, h);
  fillOfficeRect(art, lip, 0, 0, w, 1);
  const rows = 4, top = 3, gap = 3, rowH = Math.floor((h - top - 1 - gap * rows) / rows);
  for (let row = 0; row < rows; row++) {
    const y = top + row * (rowH + gap);
    fillOfficeRect(art, back, 3, y, w - 6, rowH);
    for (let x = 4, i = row * 5; x < w - 6; i++) {
      const bw = 3 + (i * 7) % 3, bh = rowH - 2 - (i * 5) % 4;
      if (x + bw > w - 4) break;
      const colour = BOOKS[(i * 3 + row) % BOOKS.length];
      fillOfficeRect(art, colour, x, y + rowH - bh, bw, bh);
      fillOfficeRect(art, officeShade(colour, -0.3), x + bw - 1, y + rowH - bh, 1, bh);
      fillOfficeRect(art, officeShade(colour, 0.25), x, y + rowH - bh, bw - 1, 1);
      // 가끔 책 사이를 비워 둔다.
      x += bw + ((i * 11) % 5 === 0 ? 3 : 0);
    }
    fillOfficeRect(art, officeShade(tint, -0.3), 3, y + rowH, w - 6, 1);
  }
  return art;
}

/** 수납장 앞면(1.9 × 0.85칸): 문 두 짝과 손잡이. */
export function officeCabinetPixels(tint: string): OfficePixels {
  const w = px(1.9), h = px(0.85), art = createOfficePixels(w, h), half = w >> 1;
  const face = officeShade(tint, -0.36), line = officeShade(tint, -0.52), edge = officeShade(tint, -0.26), knob = officeShade(tint, 0.3);
  fillOfficeRect(art, face, 0, 0, w, h);
  fillOfficeRect(art, edge, 0, 0, w, 1);
  fillOfficeRect(art, line, 0, h - 2, w, 2);
  fillOfficeRect(art, line, half, 1, 1, h - 3);
  for (const x0 of [2, half + 2]) {
    const doorW = half - 4;
    fillOfficeRect(art, line, x0, 3, doorW, 1); fillOfficeRect(art, line, x0, h - 5, doorW, 1);
    fillOfficeRect(art, line, x0, 3, 1, h - 7); fillOfficeRect(art, line, x0 + doorW - 1, 3, 1, h - 7);
  }
  fillOfficeRect(art, knob, half - 4, (h >> 1) - 2, 1, 4);
  fillOfficeRect(art, knob, half + 4, (h >> 1) - 2, 1, 4);
  return art;
}

/** 러그(4 × 4칸): 고른 색의 바탕에 테두리 두 줄과 잔무늬. */
export function officeRugPixels(tint: string): OfficePixels {
  const n = px(4), art = createOfficePixels(n, n);
  const base = officeShade(tint, -0.16), border = officeShade(tint, -0.38), trim = officeShade(tint, 0.1), light = officeShade(tint, -0.04), dark = officeShade(tint, -0.3);
  fillOfficeRect(art, border, 0, 0, n, n);
  fillOfficeRect(art, base, 3, 3, n - 6, n - 6);
  fillOfficeRect(art, trim, 6, 6, n - 12, 1); fillOfficeRect(art, trim, 6, n - 7, n - 12, 1);
  fillOfficeRect(art, trim, 6, 6, 1, n - 12); fillOfficeRect(art, trim, n - 7, 6, 1, n - 12);
  for (let y = 14; y < n - 14; y += 16) for (let x = 14; x < n - 14; x += 16) {
    const odd = ((x + y) / 16) % 2 === 1;
    fillOfficeRect(art, odd ? dark : light, x, y + 1, 4, 2);
    fillOfficeRect(art, odd ? dark : light, x + 1, y, 2, 4);
  }
  return art;
}

/** 화분(가로 1칸 × 세로 1.5칸의 세워 둔 그림). pot 은 화분의 색. */
export function officePlantPixels(pot: string): OfficePixels {
  const w = OFFICE_TEXEL, h = Math.round(OFFICE_TEXEL * 1.5), art = createOfficePixels(w, h);
  const deep = '#3c6f49', mid = '#4f8a5b', light = '#63a56e', shine = '#86c08c';
  /** 모서리를 깎은 덩어리. */
  const blob = (colour: string, x: number, y: number, bw: number, bh: number) => {
    fillOfficeRect(art, colour, x + 2, y, bw - 4, bh);
    fillOfficeRect(art, colour, x, y + 2, bw, bh - 4);
    fillOfficeRect(art, colour, x + 1, y + 1, bw - 2, bh - 2);
  };
  blob(deep, 10, 3, 12, 11);
  blob(mid, 6, 9, 20, 15);
  blob(deep, 3, 15, 9, 11);
  blob(deep, 20, 17, 9, 9);
  blob(light, 12, 7, 7, 7);
  blob(light, 17, 15, 6, 5);
  fillOfficeRect(art, shine, 13, 8, 3, 1); fillOfficeRect(art, shine, 13, 9, 1, 2);
  fillOfficeRect(art, shine, 18, 16, 2, 1);
  fillOfficeRect(art, light, 5, 18, 3, 1); fillOfficeRect(art, light, 22, 20, 3, 1);
  fillOfficeRect(art, deep, 9, 21, 5, 1); fillOfficeRect(art, deep, 17, 12, 1, 3);
  // 줄기와 화분.
  fillOfficeRect(art, mid, 15, 24, 3, 9);
  fillOfficeRect(art, deep, 17, 24, 1, 9);
  fillOfficeRect(art, pot, 8, 32, 16, 3);
  fillOfficeRect(art, officeShade(pot, 0.2), 8, 32, 16, 1);
  fillOfficeRect(art, pot, 9, 35, 14, 9);
  fillOfficeRect(art, officeShade(pot, -0.14), 20, 35, 3, 9);
  fillOfficeRect(art, officeShade(pot, 0.14), 10, 36, 2, 7);
  fillOfficeRect(art, pot, 10, 44, 12, 2);
  fillOfficeRect(art, officeShade(pot, -0.24), 10, 45, 12, 1);
  outlineOfficePixels(art);
  return art;
}

// ─── 3차에 더한 가구의 그림 ───
// 쇠 · 유리 · 돌처럼 고른 색을 따르지 않는 부분의 색.
const STEEL = '#c9ccd4', STEEL_DARK = '#8a8e9c', INK = '#2b2d3a', INK_DEEP = '#1c1e27', WHITE = '#f1efe9', GLASS = '#dff1f6';

/** 문 · 서랍의 테두리 한 줄. */
function frameOfficeRect(art: OfficePixels, hex: string, x: number, y: number, w: number, h: number): void {
  fillOfficeRect(art, hex, x, y, w, 1); fillOfficeRect(art, hex, x, y + h - 1, w, 1);
  fillOfficeRect(art, hex, x, y, 1, h); fillOfficeRect(art, hex, x + w - 1, y, 1, h);
}

/** 서랍장 앞면(0.86 × 0.62칸): 서랍 세 단과 손잡이. 수납장과 같은 톤이다. */
export function officeDrawerPixels(tint: string): OfficePixels {
  const w = px(0.86), h = px(0.62), art = createOfficePixels(w, h);
  const face = officeShade(tint, -0.36), line = officeShade(tint, -0.52), edge = officeShade(tint, -0.26), knob = officeShade(tint, 0.3);
  fillOfficeRect(art, face, 0, 0, w, h);
  fillOfficeRect(art, edge, 0, 0, w, 1);
  fillOfficeRect(art, line, 0, h - 2, w, 2);
  for (let i = 0; i < 3; i++) {
    frameOfficeRect(art, line, 2, 1 + i * 6, w - 4, 5);
    fillOfficeRect(art, knob, (w >> 1) - 2, 3 + i * 6, 4, 1);
  }
  return art;
}

/** 조리대 · 싱크대 · 세면대 아래 장의 앞면(가로 cellsW칸 × 높이 cellsH칸): 문 doors 짝과 손잡이. 수납장과 같은 톤이다. */
export function officeCounterPixels(tint: string, cellsW: number, cellsH: number, doors: number): OfficePixels {
  const w = px(cellsW), h = px(cellsH), art = createOfficePixels(w, h);
  const face = officeShade(tint, -0.36), line = officeShade(tint, -0.52), edge = officeShade(tint, -0.26), knob = officeShade(tint, 0.3);
  fillOfficeRect(art, face, 0, 0, w, h);
  fillOfficeRect(art, edge, 0, 0, w, 1);
  fillOfficeRect(art, line, 0, h - 2, w, 2);
  const doorW = Math.floor((w - 2) / doors);
  for (let i = 0; i < doors; i++) {
    const x0 = 1 + i * doorW;
    if (i > 0) fillOfficeRect(art, line, x0, 1, 1, h - 3);
    frameOfficeRect(art, line, x0 + 2, 3, doorW - 3, h - 7);
    // 손잡이는 맞닿은 문끼리 마주 보게.
    fillOfficeRect(art, knob, i % 2 === 0 ? x0 + doorW - 4 : x0 + 4, (h >> 1) - 2, 1, 4);
  }
  return art;
}

/** 복합기 아래쪽 앞면(0.8 × 0.55칸): 용지함 두 단. */
export function officePrinterPixels(tint: string): OfficePixels {
  const w = px(0.8), h = px(0.55), art = createOfficePixels(w, h);
  const face = officeShade(tint, -0.17), line = officeShade(tint, -0.42), grip = officeShade(tint, -0.3);
  fillOfficeRect(art, face, 0, 0, w, h);
  fillOfficeRect(art, line, 0, h - 1, w, 1);
  for (const y of [2, 9]) {
    frameOfficeRect(art, line, 2, y, w - 4, 6);
    fillOfficeRect(art, grip, (w >> 1) - 3, y + 2, 6, 2);
  }
  return art;
}

/** 냉장고 앞면(0.86 × 1.9칸): 위는 냉동실, 아래는 냉장실. 몸통만 고른 색이고 손잡이와 받침은 쇠 · 먹색이다. */
export function officeFridgePixels(tint: string): OfficePixels {
  const w = px(0.86), h = px(1.9), art = createOfficePixels(w, h);
  const face = officeShade(tint, -0.14), line = officeShade(tint, -0.42), dim = officeShade(tint, -0.24), lip = officeShade(tint, -0.04);
  fillOfficeRect(art, face, 0, 0, w, h);
  fillOfficeRect(art, lip, 0, 0, w, 1);
  fillOfficeRect(art, dim, w - 2, 1, 2, h - 4);
  fillOfficeRect(art, line, 0, 0, 1, h); fillOfficeRect(art, line, w - 1, 0, 1, h);
  // 문 사이의 틈과 받침.
  fillOfficeRect(art, line, 1, 19, w - 2, 1);
  fillOfficeRect(art, lip, 1, 20, w - 4, 1);
  fillOfficeRect(art, INK, 0, h - 3, w, 3);
  fillOfficeRect(art, INK_DEEP, 3, h - 2, w - 6, 1);
  // 손잡이 둘과 작은 표시등.
  for (const [y, len] of [[8, 8], [23, 16]]) {
    fillOfficeRect(art, STEEL_DARK, w - 6, y, 2, len);
    fillOfficeRect(art, STEEL, w - 6, y, 1, len);
  }
  fillOfficeRect(art, STEEL_DARK, 4, 5, 4, 1);
  fillOfficeRect(art, '#74b9ff', 4, 7, 1, 1);
  return art;
}

const DRINKS = ['#e0675a', '#2aa198', '#e0a340', '#4a6fb5', '#6c5ce7', '#f4f1ea', '#3c6f49'];

/** 음료 냉장고 앞면(0.86 × 1.9칸): 유리문 안에 음료가 단마다 줄지어 보인다. 틀만 고른 색이다. */
export function officeShowcasePixels(tint: string): OfficePixels {
  const w = px(0.86), h = px(1.9), art = createOfficePixels(w, h);
  const frame = officeShade(tint, -0.14), line = officeShade(tint, -0.42), lip = officeShade(tint, 0.1);
  fillOfficeRect(art, frame, 0, 0, w, h);
  fillOfficeRect(art, lip, 0, 0, w, 1);
  fillOfficeRect(art, line, 0, 0, 1, h); fillOfficeRect(art, line, w - 1, 0, 1, h);
  // 위의 간판과 아래의 바람 구멍.
  fillOfficeRect(art, WHITE, 5, 3, w - 10, 4);
  fillOfficeRect(art, '#e0675a', 7, 4, 5, 2); fillOfficeRect(art, '#74b9ff', 14, 4, 7, 2);
  fillOfficeRect(art, INK, 0, h - 6, w, 6);
  for (let x = 3; x < w - 3; x += 2) fillOfficeRect(art, INK_DEEP, x, h - 4, 1, 2);
  // 유리 안: 불 켜진 안쪽, 단 다섯, 단마다 캔과 병.
  const gx = 3, gy = 10, gw = w - 6, gh = h - 18;
  fillOfficeRect(art, line, gx - 1, gy - 1, gw + 2, gh + 2);
  fillOfficeRect(art, GLASS, gx, gy, gw, gh);
  const rows = 5, rowH = Math.floor(gh / rows);
  for (let row = 0; row < rows; row++) {
    const floor = gy + (row + 1) * rowH - 1;
    fillOfficeRect(art, '#9db4bd', gx, floor, gw, 1);
    for (let x = gx + 1, i = row * 3; x + 3 <= gx + gw; x += 4, i++) {
      const colour = DRINKS[(i * 2 + row) % DRINKS.length], tall = row % 2 === 0 ? 5 : 6;
      fillOfficeRect(art, colour, x, floor - tall, 3, tall);
      fillOfficeRect(art, officeShade(colour, 0.3), x, floor - tall, 3, 1);
      fillOfficeRect(art, officeShade(colour, -0.3), x + 2, floor - tall + 1, 1, tall - 1);
      // 병은 목이 있다.
      if (row % 2 === 1) fillOfficeRect(art, officeShade(colour, -0.15), x + 1, floor - tall - 1, 1, 1);
    }
  }
  // 유리에 비친 빛 한 줄과 손잡이.
  fillOfficeRect(art, '#f4fbfd', gx + 1, gy + 1, 1, gh - 3);
  fillOfficeRect(art, STEEL_DARK, w - 3, gy + 12, 2, 14);
  return art;
}

/** 전자레인지 앞면(0.7 × 0.4칸): 어두운 창과 오른쪽의 누름판. */
export function officeMicrowavePixels(): OfficePixels {
  const w = px(0.7), h = px(0.4), art = createOfficePixels(w, h);
  fillOfficeRect(art, '#d9d6cf', 0, 0, w, h);
  fillOfficeRect(art, '#a3a098', 0, h - 1, w, 1);
  fillOfficeRect(art, INK_DEEP, 2, 2, 13, h - 4);
  fillOfficeRect(art, '#3a3d52', 3, 3, 11, h - 6);
  fillOfficeRect(art, '#55597a', 4, 4, 3, 1); fillOfficeRect(art, '#55597a', 4, 5, 1, 2);
  fillOfficeRect(art, '#86cfe6', 16, 2, 4, 2);
  fillOfficeRect(art, '#a3a098', 16, 5, 4, 1); fillOfficeRect(art, '#a3a098', 16, 7, 4, 1);
  fillOfficeRect(art, STEEL_DARK, 17, 9, 2, 2);
  return art;
}

/** 커피 머신 앞면(0.4 × 0.5칸): 화면과 단추, 추출구 아래의 잔. */
export function officeCoffeePixels(): OfficePixels {
  const w = px(0.4), h = px(0.5), art = createOfficePixels(w, h);
  fillOfficeRect(art, INK, 0, 0, w, h);
  fillOfficeRect(art, '#3a3d52', 0, 0, w, 2);
  fillOfficeRect(art, '#86cfe6', 2, 3, 5, 2);
  fillOfficeRect(art, '#e0675a', 9, 3, 2, 2);
  fillOfficeRect(art, INK_DEEP, 2, 8, w - 4, 6);
  fillOfficeRect(art, STEEL, 3, 7, w - 6, 2);
  fillOfficeRect(art, STEEL_DARK, 4, 9, 1, 1); fillOfficeRect(art, STEEL_DARK, 8, 9, 1, 1);
  fillOfficeRect(art, WHITE, 5, 11, 3, 3);
  fillOfficeRect(art, '#7b5a4a', 5, 11, 3, 1);
  fillOfficeRect(art, STEEL_DARK, 1, h - 2, w - 2, 1);
  return art;
}

/** 정수기 앞면(0.44 × 1.1칸): 물 나오는 자리(찬물 · 더운물)와 아래 문. 몸통만 고른 색이다. */
export function officeWaterPixels(tint: string): OfficePixels {
  const w = px(0.44), h = px(1.1), art = createOfficePixels(w, h);
  const face = officeShade(tint, -0.14), line = officeShade(tint, -0.42), lip = officeShade(tint, -0.04);
  fillOfficeRect(art, face, 0, 0, w, h);
  fillOfficeRect(art, lip, 0, 0, w, 1);
  fillOfficeRect(art, line, 0, 0, 1, h); fillOfficeRect(art, line, w - 1, 0, 1, h);
  fillOfficeRect(art, INK, 2, 4, w - 4, 9);
  fillOfficeRect(art, '#4a8fd0', 4, 5, 2, 3); fillOfficeRect(art, '#e0675a', w - 6, 5, 2, 3);
  fillOfficeRect(art, STEEL, 2, 12, w - 4, 1);
  frameOfficeRect(art, line, 2, 16, w - 4, h - 20);
  fillOfficeRect(art, INK, 0, h - 2, w, 2);
  return art;
}

/** 변기의 윗면(0.5 × 0.66칸, 위쪽이 물탱크 쪽): 앉는 테와 안쪽의 물. */
export function officeToiletSeatPixels(tint: string): OfficePixels {
  const w = px(0.5), h = px(0.66), art = createOfficePixels(w, h);
  const rim = officeShade(tint, -0.24), bowl = officeShade(tint, -0.4);
  fillOfficeRect(art, tint, 0, 0, w, h);
  frameOfficeRect(art, rim, 0, 0, w, h);
  // 안쪽: 모서리를 깎은 둥근 구멍과 물.
  fillOfficeRect(art, bowl, 5, 4, w - 10, h - 8);
  fillOfficeRect(art, bowl, 4, 6, w - 8, h - 12);
  fillOfficeRect(art, '#9cc9e6', 6, 6, w - 12, h - 12);
  fillOfficeRect(art, '#9cc9e6', 5, 8, w - 10, h - 16);
  fillOfficeRect(art, '#c3e0f0', 6, 7, 2, 1);
  return art;
}

/** 세면대의 윗면(0.9 × 0.66칸, 위쪽이 거울 쪽): 흰 도기와 둥근 대야, 물 빠지는 구멍. */
export function officeBasinPixels(): OfficePixels {
  const w = px(0.9), h = px(0.66), art = createOfficePixels(w, h);
  fillOfficeRect(art, WHITE, 0, 0, w, h);
  frameOfficeRect(art, '#c4c1b9', 0, 0, w, h);
  fillOfficeRect(art, '#c9d2d8', 6, 5, w - 12, h - 8);
  fillOfficeRect(art, '#c9d2d8', 5, 7, w - 10, h - 12);
  fillOfficeRect(art, '#dfe6ea', 7, 6, w - 14, h - 11);
  fillOfficeRect(art, STEEL_DARK, (w >> 1) - 1, (h >> 1) + 1, 2, 2);
  return art;
}

/** 세면대 거울(0.7 × 0.8칸): 쇠 테와 빛이 비낀 유리. */
export function officeMirrorPixels(): OfficePixels {
  const w = px(0.7), h = px(0.8), art = createOfficePixels(w, h);
  fillOfficeRect(art, STEEL_DARK, 0, 0, w, h);
  fillOfficeRect(art, '#cfe6ee', 1, 1, w - 2, h - 2);
  fillOfficeRect(art, '#b4d3de', 1, h - 6, w - 2, 5);
  // 비스듬한 빛 두 줄.
  for (let i = 0; i < 9; i++) {
    fillOfficeRect(art, '#eef8fb', 4 + i, 12 - i, 2, 1);
    if (i < 6) fillOfficeRect(art, '#eef8fb', 10 + i, 14 - i, 1, 1);
  }
  return art;
}

/** 파라솔 지붕의 윗면(가로세로 cells칸): 고른 색과 흰 천이 여덟 쪽으로 번갈아 가고, 가장자리에 한 줄. */
export function officeParasolPixels(tint: string, cells: number): OfficePixels {
  const n = px(cells), art = createOfficePixels(n, n), mid = (n - 1) / 2;
  const cloth = [tint, WHITE], seam = [officeShade(tint, -0.2), '#d3d0c8'];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = x - mid, dy = y - mid;
    // 여덟 쪽: 가로 · 세로 · 대각선으로 나뉜다.
    const wedge = (dx >= 0 ? 1 : 0) + (dy >= 0 ? 2 : 0) + (Math.abs(dx) >= Math.abs(dy) ? 4 : 0);
    const which = [0, 1, 1, 0, 1, 0, 0, 1][wedge];
    const edge = x === 0 || y === 0 || x === n - 1 || y === n - 1;
    fillOfficeRect(art, edge ? seam[which] : cloth[which], x, y, 1, 1);
  }
  return art;
}

/** 큰 화분의 나무(가로 1.5칸 × 세로 2.5칸의 세워 둔 그림). pot 은 화분의 색. */
export function officeTreePixels(pot: string): OfficePixels {
  const w = px(1.5), h = px(2.5), art = createOfficePixels(w, h);
  const deep = '#3c6f49', mid = '#4f8a5b', light = '#63a56e', shine = '#86c08c', bark = '#7b5a4a';
  /** 모서리를 둥글게 깎은 덩어리. */
  const blob = (colour: string, x: number, y: number, bw: number, bh: number) => {
    fillOfficeRect(art, colour, x + 4, y, bw - 8, bh);
    fillOfficeRect(art, colour, x + 2, y + 1, bw - 4, bh - 2);
    fillOfficeRect(art, colour, x + 1, y + 2, bw - 2, bh - 4);
    fillOfficeRect(art, colour, x, y + 4, bw, bh - 8);
  };
  blob(deep, 11, 2, 26, 16);
  blob(mid, 4, 9, 40, 22);
  blob(deep, 2, 22, 20, 17);
  blob(deep, 27, 24, 19, 15);
  blob(mid, 12, 27, 24, 15);
  blob(light, 16, 6, 15, 11);
  blob(light, 27, 16, 11, 8);
  blob(light, 8, 18, 9, 7);
  fillOfficeRect(art, shine, 18, 8, 5, 1); fillOfficeRect(art, shine, 18, 9, 1, 3);
  fillOfficeRect(art, shine, 29, 17, 3, 1); fillOfficeRect(art, shine, 9, 19, 3, 1);
  fillOfficeRect(art, light, 6, 28, 4, 1); fillOfficeRect(art, light, 33, 29, 4, 1); fillOfficeRect(art, light, 18, 33, 5, 1);
  fillOfficeRect(art, deep, 14, 24, 6, 1); fillOfficeRect(art, deep, 30, 13, 1, 4); fillOfficeRect(art, deep, 23, 37, 8, 1);
  // 줄기와 큰 화분.
  fillOfficeRect(art, bark, 22, 40, 4, 22);
  fillOfficeRect(art, officeShade(bark, -0.25), 25, 40, 1, 22);
  fillOfficeRect(art, bark, 19, 44, 3, 2); fillOfficeRect(art, bark, 26, 48, 3, 2);
  fillOfficeRect(art, pot, 12, 60, 24, 4);
  fillOfficeRect(art, officeShade(pot, 0.2), 12, 60, 24, 1);
  fillOfficeRect(art, pot, 14, 64, 20, 12);
  fillOfficeRect(art, officeShade(pot, -0.14), 30, 64, 4, 12);
  fillOfficeRect(art, officeShade(pot, 0.14), 16, 65, 2, 10);
  fillOfficeRect(art, pot, 15, 76, 18, 2);
  fillOfficeRect(art, officeShade(pot, -0.24), 15, 77, 18, 1);
  outlineOfficePixels(art);
  return art;
}

/** 꾸미기 격자의 한 칸(32 × 32점, 이어 붙여 쓴다): 칸의 위·왼쪽 변에 반투명한 줄, 가운데에 반 칸 표시 점. */
export function officeGridPixels(): OfficePixels {
  const n = OFFICE_TEXEL, art = createOfficePixels(n, n), [r, g, b] = officeHexToRgb('#a29bfe');
  const dot = (x: number, y: number, alpha: number) => {
    const i = (y * n + x) * 4;
    art.data[i] = r; art.data[i + 1] = g; art.data[i + 2] = b; art.data[i + 3] = alpha;
  };
  for (let i = 0; i < n; i++) { dot(i, 0, 128); dot(0, i, 128); }
  dot(n >> 1, n >> 1, 96);
  return art;
}
