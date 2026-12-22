/**
 * '미친놈들 아케이드'의 도트 그림. 사무실과 같은 붓 · 같은 색 다듬기(officeShade)로 그린다 — three · DOM 이 없다.
 * 블록의 그림은 위에서 본 면(칸 높이)과 앞면을 이어 붙인 한 장이라, 보는 각도마다 따로 만든다(설계 §6 · §9 의 시안 그대로).
 */
import type { OfficeFloorPattern } from '../../../../shared/officeLayout.ts';
import { officeFloorLook, officeFloorSwatch } from '../../domain/officeFloorArt.ts';
import { createOfficePixels as make, fillOfficeRect as rect, officeShade as shade, outlineOfficePixels as outline } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';
import { officeVentPixels, officeWallPixels } from '../../domain/officeRoomArt.ts';
import { CRAZY_MAPS } from '../rules/maps.ts';
import { BLOCK, cellOf } from '../rules/types.ts';
import type { CrazyMapId } from '../rules/types.ts';
import { INK, dot, ellipse } from './crazyBrush.ts';
import { crazyCast, crazyDoll, withEyepatch } from './crazyCast.ts';

/** 보는 각도. a: 반듯한 탑뷰, b: 사무실처럼 기울인 뷰. */
export type CrazyAngle = 'a' | 'b';

/** 한 칸의 가로 점 수. */
export const CRAZY_CELL = 32;

/** 각도마다 칸의 높이와 블록 앞면의 높이. 앞면이 높을수록 입체로 보이지만 뒤 칸을 더 가린다. */
export const CRAZY_ANGLES: Readonly<Record<CrazyAngle, { name: string; cellH: number; box: number; drawer: number; cabinet: number }>> = {
  a: { name: '반듯하게', cellH: 32, box: 10, drawer: 12, cabinet: 13 },
  b: { name: '기울여서', cellH: 25, box: 19, drawer: 19, cabinet: 24 },
};

/** 자리(0~7)의 색: 풍선, 그리고 개인전의 이름표와 발밑. */
export const CRAZY_SEAT_COLORS = ['#ad98ff', '#77d6bd', '#f9b36e', '#ee92b4', '#91c8fc', '#ffe187', '#b7dc72', '#ff7a77'] as const;
/** 두 팀의 색: 몸 둘레 · 이름표 · 발밑 · 풍선의 띠, 그리고 판 옆의 사람 목록과 방의 자리. 이름은 crazyHud.ts 의 CRAZY_TEAM_NAMES. */
export const CRAZY_TEAM_COLORS = ['#3f7dff', '#ff4f5e'] as const;
/** 그 색을 꽉 채운 바탕에 쓸 글자 색. */
export const crazyInkOn = (hex: string): string => ((CRAZY_TEAM_COLORS as readonly string[]).includes(hex) ? '#ffffff' : '#1d1b26');

export type CrazyArtKey = 'box' | 'drawer' | 'cabinet' | 'planter' | 'poop' | 'beaker' | 'potato' | 'poopItem' | 'slipper' | 'mh' | 'pirate' | 'spray' | 'mask' | `balloon${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7}`;

/** 택배 상자: 부서지는 블록. 위(32×top) + 앞(32×front). */
function box(top: number, front: number): OfficePixels {
  const px = make(32, top + front), a = '#cf9f66', b = '#a97943', mid = Math.round(top / 2);
  rect(px, a, 0, 0, 32, top);
  rect(px, shade(a, 0.12), 1, 1, 30, 1); rect(px, shade(a, 0.12), 1, 1, 1, top - 2);
  rect(px, shade(a, -0.24), 0, 0, 32, 1); rect(px, shade(a, -0.24), 0, 0, 1, top); rect(px, shade(a, -0.24), 31, 0, 1, top);
  rect(px, shade(a, -0.2), 1, mid, 30, 1); rect(px, shade(a, 0.1), 1, mid + 1, 30, 1);
  rect(px, '#ecdcb2', 12, 1, 8, top - 1); rect(px, '#d9c590', 12, 1, 1, top - 1); rect(px, '#d9c590', 19, 1, 1, top - 1); rect(px, '#d2bd87', 12, mid, 8, 1);
  rect(px, b, 0, top, 32, front);
  rect(px, shade(a, 0.22), 1, top, 30, 1);
  rect(px, '#d3bd85', 12, top, 8, 5); rect(px, '#bda56c', 12, top + 5, 8, 1);
  rect(px, shade(b, -0.28), 0, top, 1, front); rect(px, shade(b, -0.28), 31, top, 1, front); rect(px, shade(b, -0.34), 0, top + front - 1, 32, 1);
  // 옆의 '위로' 화살표 두 개.
  for (const x of [23, 27]) { dot(px, shade(b, -0.34), x + 1, top + 4); rect(px, shade(b, -0.34), x, top + 5, 3, 1); rect(px, shade(b, -0.34), x + 1, top + 6, 1, 4); }
  rect(px, shade(b, 0.18), 4, top + 5, 6, 1); rect(px, shade(b, 0.18), 4, top + 7, 4, 1);
  return px;
}

/** 바퀴 달린 서랍장: 부서지고 밀리는 블록. */
function drawer(top: number, front: number): OfficePixels {
  const px = make(32, top + front), a = '#8cc7ba', b = '#5f978b';
  rect(px, a, 2, 1, 28, top - 2);
  rect(px, shade(a, 0.22), 3, 2, 26, 1); rect(px, shade(a, 0.22), 3, 2, 1, top - 4);
  rect(px, shade(a, -0.26), 2, 1, 28, 1); rect(px, shade(a, -0.26), 2, 1, 1, top - 2); rect(px, shade(a, -0.26), 29, 1, 1, top - 2);
  // 위에 올려 둔 서류와 볼펜.
  const paper = Math.min(14, top - 14);
  rect(px, '#f4f1ea', 8, 8, 12, paper); rect(px, '#d9d3c7', 8, 7 + paper, 12, 1);
  for (let i = 0; i < Math.min(4, (paper - 4) >> 1); i++) rect(px, '#b9b3a6', 10, 11 + i * 2, 8 - (i % 2) * 2, 1);
  rect(px, '#e0675a', 22, 9, 1, Math.min(9, paper - 1)); dot(px, '#7a2f27', 22, 9 + Math.min(9, paper - 1));
  rect(px, b, 2, top - 1, 28, front - 2);
  rect(px, shade(a, 0.3), 3, top - 1, 26, 1);
  rect(px, shade(b, -0.24), 4, top + 1, 24, 4); rect(px, shade(b, 0.1), 5, top + 2, 22, 2); rect(px, '#e9e6da', 13, top + 2, 6, 1);
  rect(px, shade(b, -0.24), 4, top + 6, 24, 4); rect(px, shade(b, 0.1), 5, top + 7, 22, 2); rect(px, '#e9e6da', 13, top + 7, 6, 1);
  rect(px, '#23252e', 4, top + front - 3, 4, 3); rect(px, '#23252e', 24, top + front - 3, 4, 3); dot(px, '#8a8fa0', 5, top + front - 2); dot(px, '#8a8fa0', 25, top + front - 2);
  return px;
}

/** 철제 캐비닛: 부서지지도 밀리지도 않는 블록. */
function cabinet(top: number, front: number): OfficePixels {
  const px = make(32, top + front), a = '#9aa2b8', b = '#5d6479';
  rect(px, a, 0, 0, 32, top);
  rect(px, shade(a, 0.25), 1, 1, 30, 1); rect(px, shade(a, 0.25), 1, 1, 1, top - 2);
  rect(px, shade(a, -0.34), 0, 0, 32, 1); rect(px, shade(a, -0.34), 0, 0, 1, top); rect(px, shade(a, -0.34), 31, 0, 1, top);
  rect(px, shade(a, -0.1), 4, 4, 24, top - 8); rect(px, shade(a, 0.1), 5, 5, 22, 1);
  for (const [x, y] of [[2, 2], [28, 2], [2, top - 4], [28, top - 4]]) { rect(px, shade(a, -0.3), x, y, 2, 2); dot(px, shade(a, 0.35), x, y); }
  rect(px, b, 0, top, 32, front);
  rect(px, shade(a, 0.35), 0, top, 32, 1);
  rect(px, shade(b, -0.34), 15, top + 1, 2, front - 2); rect(px, shade(b, -0.34), 0, top + front - 1, 32, 1);
  rect(px, shade(b, -0.3), 0, top + 1, 1, front - 1); rect(px, shade(b, -0.3), 31, top + 1, 1, front - 1);
  for (let i = 0; i < 3; i++) { rect(px, shade(b, -0.28), 4, top + 4 + i * 2, 8, 1); rect(px, shade(b, -0.28), 20, top + 4 + i * 2, 8, 1); }
  rect(px, '#e3c66d', 12, top + front - 4, 2, 2); rect(px, '#e3c66d', 18, top + front - 4, 2, 2);
  return px;
}

/** 네모난 화분: 테라스의 막힌 블록. 캐비닛처럼 칸을 꽉 채워 지나갈 수 없어 보이게 한다. 잎의 색은 사무실 화분과 같다. */
function planter(top: number, front: number): OfficePixels {
  const px = make(32, top + front), pot = '#c8664a', wall = shade(pot, -0.2), k = top / 32;
  rect(px, pot, 0, 0, 32, top);
  rect(px, shade(pot, 0.24), 1, 1, 30, 1); rect(px, shade(pot, 0.24), 1, 1, 1, top - 2);
  rect(px, shade(pot, -0.36), 0, 0, 32, 1); rect(px, shade(pot, -0.36), 0, 0, 1, top); rect(px, shade(pot, -0.36), 31, 0, 1, top);
  rect(px, '#4a3226', 3, 3, 26, top - 6);
  rect(px, wall, 0, top, 32, front);
  rect(px, shade(pot, 0.3), 0, top, 32, 1); rect(px, shade(wall, -0.12), 1, top + 3, 30, 1);
  rect(px, shade(wall, -0.32), 0, top + 1, 1, front - 1); rect(px, shade(wall, -0.32), 31, top + 1, 1, front - 1); rect(px, shade(wall, -0.36), 0, top + front - 1, 32, 1);
  const deep = '#3c6f49', mid = '#4f8a5b', light = '#63a56e', shine = '#86c08c';
  const leaf = (hex: string, x: number, y: number, rx: number, ry: number) => ellipse(px, hex, x, y * k, rx, ry * k);
  for (const [x, y] of [[8, 9], [24, 8], [16, 17], [8, 24], [24, 24]]) leaf(deep, x, y, 7, 7);
  for (const [x, y] of [[9, 8], [23, 7], [16, 15], [9, 22], [23, 23]]) leaf(mid, x, y, 5.6, 5.2);
  for (const [x, y] of [[8, 6], [22, 5], [15, 13], [8, 20], [22, 21]]) leaf(light, x, y, 3.2, 2.8);
  for (const [x, y] of [[7, 5], [21, 4], [14, 12], [7, 19], [21, 20]]) rect(px, shine, x, Math.round(y * k), 2, 1);
  // 작은 꽃.
  for (const [hex, x, y] of [['#ffe08a', 12, 9], ['#ffd1dc', 25, 13], ['#ffe08a', 19, 22], ['#ffd1dc', 5, 15]] as const) { const at = Math.round(y * k); rect(px, hex, x - 1, at, 3, 1); rect(px, hex, x, at - 1, 1, 3); dot(px, '#d98a4a', x, at); }
  return px;
}

/** 응가. big 이면 굳은 블록, 아니면 아이템 · 날아가는 응가. */
function poop(big: boolean): OfficePixels {
  const w = big ? 32 : 24, h = big ? 34 : 24, px = make(w, h), a = '#8d5b33', d = '#6b4122', l = '#b88350', cx = w / 2, base = h - 2;
  const tiers = big ? [[14, 6], [11, 5.5], [7.5, 5], [3.6, 4]] : [[10, 4.6], [7.6, 4.2], [4.8, 3.8], [2.2, 3]];
  let y = base - tiers[0][1];
  tiers.forEach(([rx, ry], i) => {
    ellipse(px, d, cx, y, rx, ry); ellipse(px, a, cx - 0.4, y - 0.9, rx - 1, ry - 0.9);
    ellipse(px, l, cx - rx * 0.42, y - ry * 0.45, Math.max(1.4, rx * 0.26), Math.max(0.8, ry * 0.2));
    const next = tiers[i + 1]; if (next) y -= ry * 0.62 + next[1] * 0.62;
  });
  rect(px, a, Math.round(cx), Math.max(0, Math.round(y - 4)), 2, 3);
  outline(px, INK);
  const ey = Math.round(base - tiers[0][1] * 1.55), e = big ? 5 : 4;
  for (const s of [-1, 1]) { const x = Math.round(cx + s * e) - 1; rect(px, '#ffffff', x, ey - 1, 3, 3); rect(px, INK, x + 1, ey, 1, 2); }
  rect(px, INK, Math.round(cx) - 1, ey + 3, 3, 1); dot(px, INK, Math.round(cx) - 2, ey + 2); dot(px, INK, Math.round(cx) + 2, ey + 2);
  return px;
}

function beaker(): OfficePixels {
  const px = make(24, 24);
  rect(px, '#dff3fb', 4, 2, 15, 2); rect(px, '#dff3fb', 3, 2, 1, 1);
  rect(px, '#cfe9f2', 5, 4, 13, 17); rect(px, '#eefafd', 6, 5, 2, 15);
  rect(px, '#a4cf4f', 6, 11, 11, 9); rect(px, '#d6f08a', 6, 11, 11, 1); rect(px, '#86ae38', 6, 18, 11, 2); rect(px, '#c0e26c', 7, 13, 1, 4);
  for (const [x, y] of [[10, 15], [13, 13], [12, 17], [9, 9], [14, 8], [12, 6]]) dot(px, y < 11 ? '#c8ea7c' : '#eaf8bd', x, y);
  rect(px, '#7fa9b8', 14, 6, 3, 1); rect(px, '#7fa9b8', 14, 9, 3, 1);
  outline(px, INK);
  return px;
}

function potato(): OfficePixels {
  const px = make(24, 24);
  for (let t = 0; t <= 1.0001; t += 0.02) for (let k = -6; k <= 6; k += 0.4) {
    const r = 5.4 * Math.sin(Math.PI * Math.min(1, Math.max(0, t * 0.86 + 0.07))) ** 0.62;
    if (Math.abs(k) > r) continue;
    dot(px, k < -r * 0.45 ? '#c56f8e' : k > r * 0.5 ? '#7c3753' : '#a44f6e', Math.round(5 + t * 13 + k * 0.62), Math.round(17.5 - t * 11 + k * 0.78));
  }
  for (const [x, y] of [[9, 13], [12, 12], [14, 9], [10, 16]]) dot(px, '#6d2d47', x, y);
  ellipse(px, '#f2c65c', 18, 6.4, 3, 2.7); ellipse(px, '#fbe39c', 17.8, 6.2, 1.8, 1.5);
  outline(px, INK);
  return px;
}

/** 삼선 슬리퍼 한 켤레. */
function slipper(): OfficePixels {
  const px = make(24, 24);
  for (const [x, y] of [[4, 5], [13, 2]]) {
    ellipse(px, '#39415c', x + 4, y + 4.4, 3.9, 4.4); ellipse(px, '#39415c', x + 4, y + 13, 3.3, 3.8); rect(px, '#39415c', x + 1, y + 4, 6, 9);
    ellipse(px, '#59627f', x + 4, y + 13, 2.1, 2.5);
    rect(px, '#2f6fd0', x, y + 3, 8, 6); rect(px, '#5b95ea', x, y + 3, 8, 1);
    for (let i = 0; i < 3; i++) rect(px, '#f7f7fb', x + 1 + i * 2, y + 4, 1, 4);
  }
  outline(px, INK);
  return px;
}

/** 비상용: 방향제. */
function spray(): OfficePixels {
  const px = make(24, 24), can = '#6fc3dc';
  rect(px, can, 9, 9, 10, 13); rect(px, shade(can, 0.36), 10, 9, 2, 13); rect(px, shade(can, -0.22), 16, 9, 3, 13);
  rect(px, '#f6f8fb', 9, 13, 10, 6); rect(px, '#d7dfe8', 16, 13, 3, 6);
  rect(px, '#63a56e', 12, 15, 4, 2); dot(px, '#63a56e', 13, 14); dot(px, '#86c08c', 12, 15); dot(px, '#4f8a5b', 13, 17);
  rect(px, '#e6ebf2', 10, 6, 8, 3); rect(px, '#c3cbd6', 15, 6, 3, 3);
  rect(px, '#ff9d8a', 12, 3, 4, 3); rect(px, '#d97a69', 15, 3, 1, 3);
  outline(px, INK);
  for (const [x, y, hex] of [[9, 4, '#ffffff'], [7, 3, '#dff6ff'], [7, 5, '#dff6ff'], [5, 2, '#bfe9f7'], [5, 4, '#ffffff'], [5, 6, '#bfe9f7'], [3, 3, '#dff6ff'], [3, 5, '#dff6ff'], [2, 7, '#bfe9f7'], [2, 1, '#bfe9f7']] as const) rect(px, hex, x, y, 1, 1);
  return px;
}

/** 비상용: 마스크. */
function mask(): OfficePixels {
  const px = make(24, 24), cloth = '#eef5fa';
  for (const x of [1, 21]) { rect(px, '#ffffff', x, 9, 2, 1); rect(px, '#ffffff', x === 1 ? 1 : 22, 10, 1, 5); rect(px, '#ffffff', x, 15, 2, 1); }
  rect(px, cloth, 3, 8, 18, 9); rect(px, cloth, 5, 7, 14, 1); rect(px, cloth, 5, 17, 14, 1); rect(px, cloth, 8, 18, 8, 1);
  rect(px, '#ffffff', 4, 8, 16, 1); rect(px, '#c6d9e6', 3, 11, 18, 1); rect(px, '#c6d9e6', 3, 14, 18, 1); rect(px, '#d9e6ef', 5, 17, 14, 1);
  rect(px, '#a9c3d4', 9, 8, 6, 1);
  outline(px, INK);
  return px;
}

/** 방귀풍선: 속에서 방귀가 돈다. band 를 주면 배에 그 색(팀 색)의 굵은 띠를 두른다. */
export function crazyBalloon(hex: string, band?: string): OfficePixels {
  const px = make(28, 32), cx = 14, cy = 14, r = 12;
  ellipse(px, hex, cx, cy, r, r + 0.6);
  for (let y = 0; y < 28; y++) for (let x = 0; x < 28; x++) {
    if (!px.data[(y * px.w + x) * 4 + 3]) continue;
    const dx = (x + 0.5 - cx) / r, dy = (y + 0.5 - cy) / r, k = dx * 0.55 + dy * 0.83;
    const dark = k > 0.62 ? -0.3 : k > 0.3 ? -0.14 : k < -0.5 ? 0.24 : 0, belt = y - (12 + 3.4 * (1 - dx * dx));
    if (band && belt >= -1 && belt < 9) dot(px, belt < 0 || belt >= 8 ? '#ffffff' : shade(band, dark * 0.8), x, y);
    else if (dark) dot(px, shade(hex, dark), x, y);
  }
  for (let t = 0; t < 9.5; t += 0.08) { const q = 1.2 + t * 0.62; dot(px, t < 5 ? '#e3f3a0' : '#c3e06f', Math.round(cx + Math.cos(t) * q), Math.round(cy + 1 + Math.sin(t) * q * 0.9)); }
  ellipse(px, '#ffffff', 9, 7.5, 2.1, 2.9); dot(px, '#ffffff', 6, 12);
  rect(px, shade(hex, -0.34), 13, 27, 3, 1); rect(px, shade(hex, -0.2), 12, 28, 5, 1); rect(px, shade(hex, -0.34), 13, 29, 3, 1);
  outline(px, INK);
  return px;
}

/** 그 각도에서 쓰는 그림 한 벌. */
export function crazyArt(angle: CrazyAngle): Record<CrazyArtKey, OfficePixels> {
  const { cellH, box: a, drawer: b, cabinet: c } = CRAZY_ANGLES[angle], mh = crazyCast.mh ?? crazyDoll();
  const balloons = Object.fromEntries(CRAZY_SEAT_COLORS.map((hex, seat) => [`balloon${seat}`, crazyBalloon(hex)])) as Record<`balloon${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7}`, OfficePixels>;
  return {
    box: box(cellH, a), drawer: drawer(cellH, b), cabinet: cabinet(cellH, c), planter: planter(cellH, c), poop: poop(true),
    beaker: beaker(), potato: potato(), poopItem: poop(false), slipper: slipper(), mh, pirate: withEyepatch(mh), spray: spray(), mask: mask(), ...balloons,
  };
}

export interface CrazyRoomArt {
  /** 바닥 전체(맵의 크기, 한 칸 32점). 각도 b 에서는 세로로 눌러 그린다. */
  floor: OfficePixels;
  /** 위쪽 벽의 무늬(2점 폭, 이어 붙여 쓴다). */
  wall: OfficePixels;
  /** 벽의 윗면 · 옆면 색. */
  trim: string;
  side: string;
  window: OfficePixels;
  windowOpen: OfficePixels;
}

const ROOMS: Readonly<Record<CrazyMapId, { floor: string; wall: string; pattern?: OfficeFloorPattern }>> = {
  office: { floor: '#c8a27a', wall: '#e9e2d6' },
  store: { floor: '#b6b2a8', wall: '#cdd4da', pattern: { kind: 'tile', size: 2 } },
  terrace: { floor: '#b98d63', wall: '#e8cdb4', pattern: { kind: 'deck', size: 2 } },
  ship: { floor: '#b98352', wall: '#a9d3e2', pattern: { kind: 'deck', size: 2 } },
  roof: { floor: '#8fb59d', wall: '#dfe6ec', pattern: { kind: 'tile', size: 2 } },
};

/** 맵의 바닥 · 벽 · 창문. 바닥은 사무실의 바닥 무늬를 그대로 쓴다. */
export function crazyRoomArt(map: CrazyMapId): CrazyRoomArt {
  const { floor, wall, pattern } = ROOMS[map], { w, h } = CRAZY_MAPS[map], look = officeFloorLook(pattern ? { floor, pattern } : { floor });
  return {
    floor: officeFloorSwatch(look, w * CRAZY_CELL, h * CRAZY_CELL), wall: officeWallPixels(wall), trim: shade(wall, 0.35), side: shade(wall, -0.09),
    window: officeVentPixels('window', wall, 1.5, 1.1), windowOpen: officeVentPixels('window', wall, 1.5, 1.1, true),
  };
}

/** 상자 · 서랍장 · 막힌 것의 그림. 막힌 것은 맵이 정한 대로 캐비닛이나 화분이다. */
export function crazyBlockKey(map: CrazyMapId, cell: number, kind: number): 'box' | 'drawer' | 'cabinet' | 'planter' {
  return kind === BLOCK.box ? 'box' : kind === BLOCK.drawer ? 'drawer' : CRAZY_MAPS[map].plants[cell] ? 'planter' : 'cabinet';
}

/** 맨 윗줄 블록의 윗면이 들어갈 자리(점). */
const PHOTO_TOP = 16;
/** 맵을 실제 판의 그림 그대로 위에서 본 한 장(한 칸 32점). 방의 큰 미리보기에 쓴다. */
export function crazyMapPhoto(map: CrazyMapId): OfficePixels {
  const { w, h, blocks } = CRAZY_MAPS[map], { floor, side } = crazyRoomArt(map), art = crazyArt('a'), px = make(w * CRAZY_CELL, h * CRAZY_CELL + PHOTO_TOP);
  rect(px, side, 0, 0, px.w, PHOTO_TOP);
  px.data.set(floor.data.subarray(0, px.w * h * CRAZY_CELL * 4), PHOTO_TOP * px.w * 4);
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
    const cell = cellOf(x, z);
    if (blocks[cell] === BLOCK.none) continue;
    const image = art[crazyBlockKey(map, cell, blocks[cell])], left = x * CRAZY_CELL, top = PHOTO_TOP + (z + 1) * CRAZY_CELL - image.h;
    for (let y = 0; y < image.h; y++) for (let i = 0; i < image.w; i++) {
      const from = (y * image.w + i) * 4;
      if (image.data[from + 3]) px.data.set(image.data.subarray(from, from + 4), ((top + y) * px.w + left + i) * 4);
    }
  }
  return px;
}

/** 작은 그림의 한 칸(점). */
const MINI = 6;
/** 맵을 한눈에 보는 작은 그림(방에서 맵을 고를 때). 큰 그림을 줄이면 뭉개지므로 칸마다 6점으로 따로 그린다. */
export function crazyMapArt(map: CrazyMapId): OfficePixels {
  const { w: wide, h: tall, blocks } = CRAZY_MAPS[map], px = make(wide * MINI, tall * MINI), { floor } = ROOMS[map];
  for (let z = 0; z < tall; z++) for (let x = 0; x < wide; x++) {
    const cell = cellOf(x, z), kind = blocks[cell], left = x * MINI, top = z * MINI;
    const paint = (hex: string, dx: number, dy: number, w: number, h: number) => rect(px, hex, left + dx, top + dy, w, h);
    if (kind === BLOCK.none) { paint(shade(floor, (x + z) % 2 ? 0.05 : -0.03), 0, 0, MINI, MINI); continue; }
    const key = crazyBlockKey(map, cell, kind), body = { box: '#cf9f66', drawer: '#8cc7ba', cabinet: '#9aa0b6', planter: '#b0704a' }[key];
    paint(shade(body, 0.24), 0, 0, MINI, 1); paint(body, 0, 1, MINI, 3); paint(shade(body, -0.3), 0, 4, MINI, 2);
    if (key === 'box') { paint('#ecdcb2', 2, 0, 2, 4); paint('#c4ad75', 2, 4, 2, 1); }
    else if (key === 'drawer') { paint('#f4f1ea', 1, 1, 3, 2); paint(shade(body, -0.55), 2, 4, 2, 1); }
    else if (key === 'cabinet') paint(shade(body, -0.52), 3, 4, 1, 2);
    else { paint('#5b9e57', 0, 0, MINI, 4); paint('#8ed07f', 1, 1, 2, 1); paint('#8ed07f', 4, 2, 1, 1); paint('#3f7a45', 3, 0, 1, 1); paint('#3f7a45', 2, 3, 2, 1); }
  }
  return px;
}
