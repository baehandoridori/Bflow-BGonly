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
import { BLOCK, CRAZY_STEP, FLOOR, beltOf, cellOf } from '../rules/types.ts';
import type { CrazyMapId } from '../rules/types.ts';
import { CRAZY_ANGLES, CRAZY_CELL } from './crazyAngles.ts';
import type { CrazyAngle } from './crazyAngles.ts';
import { CRAZY_BLOCKS, CRAZY_BLOCK_TONES } from './crazyBlockArt.ts';
import type { CrazyBlockKey } from './crazyBlockArt.ts';
import { INK, dot, ellipse } from './crazyBrush.ts';
import { crazyCast, crazyDoll, withEyepatch } from './crazyCast.ts';
import { BELT_EDGE, beltSides, bushKind, crazyFloor } from './crazyFloorArt.ts';

export { CRAZY_ANGLES, CRAZY_CELL } from './crazyAngles.ts';
export type { CrazyAngle } from './crazyAngles.ts';

/** 자리(0~7)의 색: 풍선, 그리고 개인전의 이름표와 발밑. */
export const CRAZY_SEAT_COLORS = ['#ad98ff', '#77d6bd', '#f9b36e', '#ee92b4', '#91c8fc', '#ffe187', '#b7dc72', '#ff7a77'] as const;
/** 두 팀의 색: 몸 둘레 · 이름표 · 발밑 · 풍선의 띠, 그리고 판 옆의 사람 목록과 방의 자리. 이름은 crazyHud.ts 의 CRAZY_TEAM_NAMES. */
export const CRAZY_TEAM_COLORS = ['#3f7dff', '#ff4f5e'] as const;
/** 그 색을 꽉 채운 바탕에 쓸 글자 색. */
export const crazyInkOn = (hex: string): string => ((CRAZY_TEAM_COLORS as readonly string[]).includes(hex) ? '#ffffff' : '#1d1b26');

export type CrazyArtKey = 'poop' | 'beaker' | 'potato' | 'poopItem' | 'slipper' | 'mh' | 'pirate' | 'spray' | 'mask' | `balloon${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7}`;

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

/** 어느 맵 · 어느 각도에서나 같은 그림 한 벌. */
export function crazyArt(): Record<CrazyArtKey, OfficePixels> {
  const mh = crazyCast.mh ?? crazyDoll();
  const balloons = Object.fromEntries(CRAZY_SEAT_COLORS.map((hex, seat) => [`balloon${seat}`, crazyBalloon(hex)])) as Record<`balloon${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7}`, OfficePixels>;
  return { poop: poop(true), beaker: beaker(), potato: potato(), poopItem: poop(false), slipper: slipper(), mh, pirate: withEyepatch(mh), spray: spray(), mask: mask(), ...balloons };
}

/** 그 맵의 블록 넷. */
export function crazyBlocks(map: CrazyMapId, angle: CrazyAngle): Record<CrazyBlockKey, OfficePixels> {
  const { cellH, box, push, hard } = CRAZY_ANGLES[angle], draw = CRAZY_BLOCKS[map];
  return { box: draw.box(cellH, box), push: draw.push(cellH, push), hard: draw.hard(cellH, hard), post: draw.post(cellH, hard) };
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
  town: { floor: '#c3b9a9', wall: '#e2a883', pattern: { kind: 'paver', size: 2 } },
  belt: { floor: '#aeb5bf', wall: '#c6d0db', pattern: { kind: 'tile', size: 3 } },
  toilet: { floor: '#d3e6ee', wall: '#bfe0ea', pattern: { kind: 'mosaic', size: 2 } },
  ship: { floor: '#b98352', wall: '#a9d3e2', pattern: { kind: 'deck', size: 2 } },
  camp: { floor: '#a3cb70', wall: '#b98f63', pattern: { kind: 'carpet', size: 3 } },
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

/** 그 칸의 블록이 그 맵의 넷 가운데 무엇인지. 막힌 것 둘은 맵이 정한 대로 나뉜다. */
export function crazyBlockKey(map: CrazyMapId, cell: number, kind: number): CrazyBlockKey {
  return kind === BLOCK.box ? 'box' : kind === BLOCK.drawer ? 'push' : CRAZY_MAPS[map].second[cell] ? 'post' : 'hard';
}

/** 맨 윗줄 블록의 윗면이 들어갈 자리(점). */
const PHOTO_TOP = 16;
/** 맵을 실제 판의 그림 그대로 위에서 본 한 장(한 칸 32점). 방의 큰 미리보기에 쓴다. */
export function crazyMapPhoto(map: CrazyMapId): OfficePixels {
  const { w, h, blocks, floor: ground, treasure } = CRAZY_MAPS[map], { floor, side } = crazyRoomArt(map), art = crazyBlocks(map, 'a'), { belts, bushes, toilets, treasure: mark } = crazyFloor('a'), px = make(w * CRAZY_CELL, h * CRAZY_CELL + PHOTO_TOP);
  const put = (image: OfficePixels, x: number, z: number) => {
    const left = x * CRAZY_CELL, top = PHOTO_TOP + (z + 1) * CRAZY_CELL - image.h;
    for (let y = 0; y < image.h; y++) for (let i = 0; i < image.w; i++) {
      const from = (y * image.w + i) * 4;
      if (image.data[from + 3] > 127) px.data.set(image.data.subarray(from, from + 4), ((top + y) * px.w + left + i) * 4);
    }
  };
  rect(px, side, 0, 0, px.w, PHOTO_TOP);
  px.data.set(floor.data.subarray(0, px.w * h * CRAZY_CELL * 4), PHOTO_TOP * px.w * 4);
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
    const cell = cellOf(x, z), dir = beltOf(ground[cell]);
    if (dir) {
      put(belts[dir][0], x, z);
      eachBeltEdge(beltSides(map, cell), CRAZY_CELL, (hex, dx, dy, wide, tall) => rect(px, hex, x * CRAZY_CELL + dx, PHOTO_TOP + z * CRAZY_CELL + dy, wide, tall));
    } else if (ground[cell] === FLOOR.toilet) put(toilets[0], x, z);
    if (cell === treasure) put(mark, x, z);
  }
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
    const cell = cellOf(x, z);
    if (blocks[cell] !== BLOCK.none) put(art[crazyBlockKey(map, cell, blocks[cell])], x, z);
    else if (ground[cell] === FLOOR.bush) put(bushes[bushKind(cell)], x, z);
  }
  return px;
}

/** 벨트 한 칸의 테두리 줄. sides 는 beltSides 의 값, 자리는 칸의 왼쪽 위에서 잰다. */
export function eachBeltEdge(sides: number, cellH: number, draw: (hex: string, x: number, y: number, w: number, h: number) => void): void {
  for (const [hex, inset, thick] of [[BELT_EDGE[1], 3, 1], [BELT_EDGE[0], 0, 3]] as const) {
    if (sides & 1) draw(hex, 0, inset, CRAZY_CELL, thick);
    if (sides & 2) draw(hex, 0, cellH - inset - thick, CRAZY_CELL, thick);
    if (sides & 4) draw(hex, inset, 0, thick, cellH);
    if (sides & 8) draw(hex, CRAZY_CELL - inset - thick, 0, thick, cellH);
  }
}

/** 작은 그림의 한 칸(점). */
const MINI = 6;
/** 맵을 한눈에 보는 작은 그림(방에서 맵을 고를 때). 큰 그림을 줄이면 뭉개지므로 칸마다 6점으로 따로 그린다. */
export function crazyMapArt(map: CrazyMapId): OfficePixels {
  const { w: wide, h: tall, blocks, floor: ground, treasure } = CRAZY_MAPS[map], px = make(wide * MINI, tall * MINI), { floor } = ROOMS[map];
  for (let z = 0; z < tall; z++) for (let x = 0; x < wide; x++) {
    const cell = cellOf(x, z), kind = blocks[cell], left = x * MINI, top = z * MINI, dir = beltOf(ground[cell]);
    const paint = (hex: string, dx: number, dy: number, w: number, h: number) => rect(px, hex, left + dx, top + dy, w, h);
    if (kind === BLOCK.none) {
      if (dir) {
        // 화살표: 넓은 밑변에서 가는 쪽으로 좁아진다.
        const [sx, sz] = CRAZY_STEP[dir], back = sx + sz > 0 ? 1 : 4;
        paint('#5a647c', 0, 0, MINI, MINI);
        for (let i = 0; i < 3; i++) { const at = back + (sx + sz) * i, half = 2 - Math.min(1, i); paint('#ffd76a', sx ? at : 3 - half, sz ? at : 3 - half, sx ? 1 : half * 2, sz ? 1 : half * 2); }
      } else if (ground[cell] === FLOOR.bush) { paint('#3d9148', 0, 0, MINI, MINI); paint('#7fd06a', 1, 0, 1, 2); paint('#7fd06a', 4, 1, 1, 2); paint('#7fd06a', 2, 3, 1, 2); paint('#2a6b38', 0, 5, MINI, 1); }
      else if (ground[cell] === FLOOR.toilet) { paint('#7f9aa8', 0, 0, MINI, MINI); paint('#ffffff', 1, 0, 4, 6); paint('#ffffff', 0, 1, 6, 4); paint('#4e9ccb', 2, 2, 2, 3); }
      else if (cell === treasure) { paint(shade(floor, -0.2), 0, 0, MINI, MINI); for (let i = 0; i < MINI; i++) { paint('#e0453f', i, i, 1, 1); paint('#e0453f', 5 - i, i, 1, 1); } }
      else paint(shade(floor, (x + z) % 2 ? 0.05 : -0.03), 0, 0, MINI, MINI);
      continue;
    }
    const key = crazyBlockKey(map, cell, kind), [body, mark] = CRAZY_BLOCK_TONES[map][key];
    paint(shade(body, 0.24), 0, 0, MINI, 1); paint(body, 0, 1, MINI, 3); paint(shade(body, -0.3), 0, 4, MINI, 2);
    if (key === 'box') { paint(mark, 2, 0, 2, 4); paint(shade(mark, -0.2), 2, 4, 2, 1); }
    else if (key === 'push') { paint(mark, 1, 1, 3, 2); paint(shade(body, -0.55), 2, 4, 2, 1); }
    else if (key === 'hard') { paint(mark, 1, 2, 4, 1); paint(shade(body, -0.52), 3, 4, 1, 2); }
    else { paint(mark, 0, 0, MINI, 4); paint(shade(mark, 0.34), 1, 1, 2, 1); paint(shade(mark, 0.34), 4, 2, 1, 1); paint(shade(mark, -0.3), 3, 0, 1, 1); paint(shade(mark, -0.3), 2, 3, 2, 1); }
  }
  return px;
}
