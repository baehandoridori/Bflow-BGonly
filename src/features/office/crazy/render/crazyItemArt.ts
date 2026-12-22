/** 판에서 줍는 아이템 그림(24×24). 사무실 도트와 같은 붓으로 그린다 — three · DOM 이 없다. */
import { createOfficePixels as make, fillOfficeRect as rect, officeShade as shade, outlineOfficePixels as outline } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';
import { INK, dot, ellipse } from './crazyBrush.ts';

/** 두꺼운 선. 도트 원을 줄지어 찍는다. */
function stroke(px: OfficePixels, hex: string, x0: number, y0: number, x1: number, y1: number, r: number): void {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
  for (let i = 0; i <= n; i++) ellipse(px, hex, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, r, r);
}

/** 안전화: 풍선을 찬다. */
export function boot(): OfficePixels {
  const px = make(24, 24), a = '#cf8f3e', d = shade(a, -0.28), l = shade(a, 0.24), cap = '#c9d2df';
  rect(px, a, 6, 4, 8, 11); rect(px, l, 7, 5, 2, 10); rect(px, d, 12, 5, 2, 9);
  rect(px, a, 6, 13, 13, 6); ellipse(px, cap, 18, 15.6, 4, 3.8); rect(px, '#f4f7fb', 16, 13, 3, 1); rect(px, shade(cap, -0.24), 16, 18, 6, 1);
  rect(px, '#f4e8cb', 5, 2, 10, 3); rect(px, '#dccba2', 5, 4, 10, 1);
  for (const y of [7, 9, 11]) { rect(px, '#fff4d6', 10, y, 5, 1); dot(px, d, 10, y + 1); }
  rect(px, '#3a3546', 5, 19, 17, 3); rect(px, '#5a5368', 5, 19, 17, 1); for (const x of [7, 11, 15, 19]) dot(px, '#1d1b26', x, 21);
  outline(px, INK);
  return px;
}

/** 고무장갑: 풍선을 집어 던진다. */
export function glove(): OfficePixels {
  const px = make(24, 24), a = '#ff7d9c', d = shade(a, -0.22), l = shade(a, 0.34);
  for (const [x, y, h] of [[5, 5, 9], [8, 3, 11], [11, 3, 11], [14, 5, 9]]) { rect(px, a, x, y + 1, 3, h); rect(px, a, x, y, 2, 1); rect(px, l, x, y + 1, 1, h - 3); rect(px, d, x + 2, y + 2, 1, h - 3); }
  rect(px, a, 5, 11, 12, 7); rect(px, a, 17, 10, 3, 4); rect(px, a, 16, 13, 3, 3); rect(px, l, 18, 10, 1, 3); rect(px, d, 6, 17, 11, 1);
  rect(px, '#ffe1e9', 5, 18, 12, 4); rect(px, '#ffffff', 5, 18, 12, 1); rect(px, '#f3b6c6', 5, 21, 12, 1);
  outline(px, INK);
  return px;
}

/** 청양고추: 방귀 길이가 한 번에 끝까지. */
export function chili(): OfficePixels {
  const px = make(24, 24), a = '#e8422f';
  for (let t = 0; t <= 1; t += 0.02) {
    const x = 5.5 + t * 13.5, y = 7.5 + Math.sin(t * 1.9) * 11.5 - t * 2.4, r = 3.5 * (1 - t * 0.82);
    ellipse(px, shade(a, -0.24), x + 0.5, y + 0.6, r, r); ellipse(px, a, x, y, r * 0.86, r * 0.86);
  }
  for (let t = 0.06; t < 0.62; t += 0.03) dot(px, '#ffb09c', Math.round(4.2 + t * 13.5), Math.round(6.4 + Math.sin(t * 1.9) * 11 - t * 2.4));
  ellipse(px, '#4f9a4a', 5.6, 5.4, 3.4, 1.9); rect(px, '#3b7a3c', 4, 1, 2, 4); rect(px, '#6cbb60', 4, 1, 1, 3);
  outline(px, INK);
  return px;
}

/** 콜라: 잠깐 엄청 빨라진다. */
export function cola(): OfficePixels {
  const px = make(24, 24), a = '#e0332f';
  rect(px, a, 7, 6, 11, 15); rect(px, shade(a, 0.3), 8, 6, 2, 15); rect(px, shade(a, -0.26), 15, 6, 3, 15);
  rect(px, '#d7dde6', 8, 4, 9, 2); rect(px, '#f7f9fc', 8, 4, 9, 1); rect(px, '#aeb7c6', 8, 21, 9, 1);
  for (let x = 7; x < 18; x++) { const y = 12 + Math.round(Math.sin((x - 7) * 0.62) * 1.9); rect(px, '#ffffff', x, y, 1, 3); }
  outline(px, INK);
  for (const [x, y] of [[9, 1], [12, 0], [15, 2], [18, 1]]) { rect(px, '#ffffff', x, y, 2, 2); dot(px, '#cfe9f2', x + 1, y + 1); }
  return px;
}

/** 소리 없는 방귀: 남에게 안 보이는 풍선. */
export function hush(): OfficePixels {
  const px = make(24, 24);
  ellipse(px, '#e9e4f7', 12, 10.5, 9, 9.2); ellipse(px, '#f8f6ff', 9.6, 7.4, 4.4, 4);
  rect(px, '#c9c2e2', 11, 20, 3, 1); rect(px, '#ddd6f0', 10, 21, 5, 1);
  outline(px, INK);
  // 테두리를 점선으로: 있는 듯 없는 듯.
  for (let i = 0; i < px.w * px.h; i++) if (((i % px.w) + Math.floor(i / px.w)) % 4 < 2 && px.data[i * 4] === 0x1d && px.data[i * 4 + 1] === 0x1b) px.data[i * 4 + 3] = 0;
  rect(px, INK, 7, 10, 3, 1); rect(px, INK, 14, 10, 3, 1); rect(px, '#f5b8c6', 6, 12, 2, 1); rect(px, '#f5b8c6', 16, 12, 2, 1);
  // 쉿 하는 손가락.
  rect(px, '#f0c49a', 11, 12, 2, 7); rect(px, '#ffe0bd', 11, 12, 1, 6); rect(px, INK, 10, 14, 1, 1); rect(px, INK, 13, 14, 1, 1);
  return px;
}

/** 썩은 달걀: 골탕. 셋 가운데 하나에 걸린다. */
export function egg(): OfficePixels {
  const px = make(24, 24), a = '#ead9b4';
  ellipse(px, shade(a, -0.2), 12, 14, 7.6, 8.2); ellipse(px, a, 11.6, 13.4, 7, 7.6); ellipse(px, a, 11.6, 9, 5.2, 5.6); ellipse(px, '#fbf0d4', 9.2, 9.4, 2, 3);
  rect(px, '#7fae3a', 13, 4, 2, 3); rect(px, '#7fae3a', 12, 7, 2, 2); rect(px, '#7fae3a', 14, 8, 3, 2); rect(px, '#a9d35c', 13, 5, 1, 2);
  rect(px, '#7fae3a', 15, 10, 2, 4); dot(px, '#a9d35c', 15, 11);
  outline(px, INK);
  rect(px, INK, 7, 13, 3, 1); dot(px, INK, 8, 12); dot(px, INK, 8, 14); rect(px, INK, 12, 13, 3, 1); dot(px, INK, 13, 12); dot(px, INK, 13, 14);
  rect(px, INK, 9, 17, 4, 1); dot(px, INK, 8, 18); dot(px, INK, 13, 18);
  for (const [x, y] of [[3, 5], [2, 3], [4, 1], [20, 3], [21, 1], [19, 5]]) rect(px, '#9dbf57', x, y, 1, 2);
  return px;
}

/** 뚫어뻥: 앞으로 날아가 처음 맞은 풍선을 터뜨린다. */
export function plunger(): OfficePixels {
  const px = make(24, 24), rubber = '#d8433a';
  stroke(px, '#a56a35', 4, 4, 14, 13, 1.4); stroke(px, '#d79a5b', 3.6, 3.4, 13, 12, 0.7);
  for (let k = -6; k <= 6; k += 0.5) for (let t = 0; t <= 5; t += 0.5) {
    const half = 3.4 + t * 0.66; if (Math.abs(k) > half) continue;
    dot(px, k < -half * 0.35 ? shade(rubber, 0.26) : k > half * 0.5 ? shade(rubber, -0.26) : rubber, Math.round(13.4 + t * 0.74 + k * 0.67), Math.round(12.4 + t * 0.7 - k * 0.72));
  }
  outline(px, INK);
  return px;
}

/** 바나나 껍질: 밟으면 벽까지 미끄러진다. */
export function banana(): OfficePixels {
  const px = make(24, 24), a = '#ffd93f', d = '#e0a92a';
  for (const [x, y, s] of [[3, 17, -1], [20, 17, 1]]) { stroke(px, d, 12, 9, x, y + 1, 2.1); stroke(px, a, 12, 8.4, x, y, 1.8); stroke(px, '#fff3b0', 12, 10, x - s * 1.6, y + 1.4, 0.7); }
  stroke(px, d, 12.6, 8, 12.4, 20, 2.5); stroke(px, a, 12, 8, 11.8, 19, 2.2); stroke(px, '#fff3b0', 11, 11, 11, 19, 0.6);
  stroke(px, a, 12, 9, 12.6, 4, 2); rect(px, '#8a5a24', 12, 1, 2, 3); for (const [x, y] of [[14, 13], [6, 14], [17, 13]]) dot(px, '#8a5a24', x, y);
  outline(px, INK);
  return px;
}

/** 선풍기: 앞의 방귀를 밀어낸다. */
export function fan(): OfficePixels {
  const px = make(24, 24), rim = '#dfe7ef';
  rect(px, '#8d98aa', 11, 16, 2, 5); rect(px, '#6b7688', 7, 20, 10, 2); rect(px, '#a9b4c5', 7, 20, 10, 1);
  ellipse(px, rim, 12, 9.4, 8.6, 8.6); ellipse(px, '#8fb7cf', 12, 9.4, 7, 7);
  for (let i = 0; i < 4; i++) { const t = (i * Math.PI) / 2 + 0.5; stroke(px, '#e9f6ff', 12 + Math.cos(t) * 1.5, 9.4 + Math.sin(t) * 1.5, 12 + Math.cos(t + 0.42) * 5, 9.4 + Math.sin(t + 0.42) * 5, 1.5); }
  ellipse(px, '#ffcf4d', 12, 9.4, 1.8, 1.8);
  outline(px, INK);
  return px;
}

/** 약국 봉투: 빈 비상용 칸을 채운다. */
export function pharmacy(): OfficePixels {
  const px = make(24, 24), a = '#f7f5ee';
  rect(px, a, 5, 6, 14, 16); rect(px, '#ffffff', 6, 6, 2, 15); rect(px, '#dcd8ca', 16, 6, 3, 16);
  for (let x = 5; x < 19; x += 2) rect(px, a, x, 5, 1, 1);
  rect(px, '#e8e4d6', 5, 8, 14, 1); rect(px, '#c9c4b2', 5, 21, 14, 1);
  rect(px, '#3fae6b', 10, 10, 4, 9); rect(px, '#3fae6b', 7, 12, 10, 4); rect(px, '#7ed79f', 10, 10, 1, 9); rect(px, '#7ed79f', 7, 12, 10, 1);
  outline(px, INK);
  return px;
}

/** 리모컨: 참는 방귀. */
export function remote(): OfficePixels {
  const px = make(24, 24), a = '#4b5570';
  rect(px, a, 7, 5, 11, 17); rect(px, shade(a, 0.28), 8, 5, 2, 16); rect(px, shade(a, -0.24), 15, 5, 3, 17);
  rect(px, '#b7c0d3', 14, 1, 1, 4); rect(px, '#ff7a77', 13, 0, 3, 2);
  ellipse(px, shade('#ff5147', -0.3), 12.5, 10.6, 3.6, 3.4); ellipse(px, '#ff5147', 12.3, 10, 3, 2.8); rect(px, '#ffc2b8', 11, 8, 2, 1);
  for (const [x, y] of [[9, 16], [12, 16], [15, 16], [9, 19], [12, 19], [15, 19]]) rect(px, '#cdd6e8', x, y, 2, 1);
  outline(px, INK);
  return px;
}

/** 방귀 방석: 밟으면 발밑에서 뿡. */
export function cushion(): OfficePixels {
  const px = make(24, 24), a = '#e8607a';
  ellipse(px, shade(a, -0.28), 12, 15.6, 9.6, 5.4); ellipse(px, a, 12, 14.2, 9.4, 5); ellipse(px, shade(a, 0.3), 9.4, 12.4, 4, 1.4);
  rect(px, a, 10, 6, 4, 5); rect(px, shade(a, 0.3), 10, 6, 1, 4); rect(px, shade(a, -0.2), 9, 5, 6, 2);
  ellipse(px, shade(a, -0.4), 12, 14.4, 1.4, 1);
  outline(px, INK);
  for (const [x, y] of [[8, 2], [11, 1], [15, 2], [18, 4]]) { rect(px, '#b9d56a', x, y, 2, 2); dot(px, '#e3f3a0', x, y); }
  return px;
}
