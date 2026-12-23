/**
 * 바닥에 깔린 장치의 그림: 실어 가는 벨트, 숨는 덤불, 다음 변기로 이어진 변기, 해적이 나오는 보물칸. 벨트 · 변기 · 보물칸은 바닥에 붙어 있고
 * (사람과 풍선이 그 위에 선다), 덤불은 칸보다 높이 솟아 그 안을 가린다.
 */
import { createOfficePixels as make, fillOfficeRect as rect, officeShade as shade } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';
import { CRAZY_MAPS } from '../rules/maps.ts';
import { CRAZY_STEP, CRAZY_W, beltOf, cellOf, inCrazy } from '../rules/types.ts';
import type { CrazyMapId } from '../rules/types.ts';
import { CRAZY_ANGLES } from './crazyAngles.ts';
import type { CrazyAngle } from './crazyAngles.ts';
import { dot, ellipse } from './crazyBrush.ts';

/** 벨트 한 바퀴의 장수. 한 장에 2점씩 흐르고 16점마다 같은 무늬다. */
export const BELT_FRAMES = 8;
/** 덤불이 칸 위로 솟는 높이(점). */
export const BUSH_RISE = 12;
/** 벨트 가장자리의 색: 노란 줄과 그 안쪽 그늘. */
export const BELT_EDGE = ['#f0b93a', '#363c4e'] as const;

/** 32×32 로 그린 바닥 그림을 그 각도의 칸 높이로 누른다. */
function squash(px: OfficePixels, h: number): OfficePixels {
  if (h === px.h) return px;
  const out = make(px.w, h);
  for (let y = 0; y < h; y++) { const from = Math.floor(((y + 0.5) * px.h) / h) * px.w * 4; out.data.set(px.data.subarray(from, from + px.w * 4), y * px.w * 4); }
  return out;
}

/** 벨트 한 장. 고무판의 이음새와 화살표가 dir 쪽으로 흐른다. */
function belt(dir: number, frame: number): OfficePixels {
  const px = make(32, 32), [sx, sz] = CRAZY_STEP[dir], run = frame * 2;
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    // along: 가는 쪽으로 잰 자리, off: 가운데 줄에서 떨어진 만큼.
    const along = sx > 0 ? x : sx < 0 ? 31 - x : sz > 0 ? y : 31 - y, off = Math.abs((sx !== 0 ? y : x) - 15.5);
    const at = (((along - run) % 16) + 16) % 16, tip = (((along - run + off) % 16) + 16) % 16;
    const arrow = off < 7 && tip >= 9 && tip < 12.5;
    dot(px, arrow ? '#ffd76a' : at === 0 ? '#3f475c' : at === 1 ? '#79839c' : (at + (off > 12 ? 4 : 0)) % 8 < 4 ? '#5d677f' : '#566078', x, y);
  }
  return px;
}

/** 위에서 본 변기. 물이 소용돌이친다. */
function toilet(turn: number): OfficePixels {
  const px = make(32, 32);
  ellipse(px, 'rgba(30,50,70,.24)', 16.5, 20.5, 12.5, 11.4);
  // 물통과 누름단추.
  rect(px, '#93adbb', 6, 1, 20, 8); rect(px, '#f7fbfd', 7, 1, 18, 7); rect(px, '#ffffff', 7, 1, 18, 1); rect(px, '#d3e0e7', 7, 6, 18, 2);
  rect(px, '#8fa6b3', 14, 3, 4, 2); rect(px, '#e9f2f6', 14, 3, 4, 1);
  ellipse(px, '#93adbb', 16, 19.4, 11.8, 12); ellipse(px, '#ffffff', 16, 19, 11, 11.2); ellipse(px, '#dbe7ee', 16, 19.6, 9.2, 9.3); ellipse(px, '#f4f9fb', 16, 19, 8.8, 8.9);
  ellipse(px, '#4e97c1', 16, 19.4, 7, 7.2); ellipse(px, '#79c1e4', 16, 20, 6.3, 6.2);
  for (let t = 0; t < 4.6; t += 0.06) { const r = 0.8 + t * 1.1, a = t * 1.5 + turn; dot(px, t > 2.6 ? '#d8f2fd' : '#eefaff', Math.floor(16 + Math.cos(a) * r), Math.floor(20 + Math.sin(a) * r)); }
  ellipse(px, '#2f6f97', 16, 20, 1.3, 1.2);
  return px;
}

/** 갑판에 칠한 빨간 X 와 금빛 점선. */
function treasure(): OfficePixels {
  const px = make(32, 32);
  for (let i = 0; i < 36; i++) if (i % 3 !== 2) { const a = (i / 36) * Math.PI * 2; rect(px, '#7a5a1c', Math.round(15.5 + Math.cos(a) * 14) , Math.round(16.5 + Math.sin(a) * 14), 2, 2); rect(px, '#ffd76a', Math.round(15.5 + Math.cos(a) * 14), Math.round(15.5 + Math.sin(a) * 14), 2, 2); }
  for (const [hex, dy, w] of [['#6d1c1c', 1, 6], ['#d8413c', 0, 5], ['#ff8a78', 0, 1]] as const) for (let i = 0; i < 17; i++) {
    rect(px, hex, 6 + i, 7 + i + dy, w, 2); rect(px, hex, 22 - i, 7 + i + dy, w, 2);
  }
  return px;
}

/** 칸 하나를 덮는 잎 무더기. 뒷줄부터 잎을 겹쳐 세우고, 앞줄일수록 밝다. */
function bush(kind: number, cellH: number): OfficePixels {
  const px = make(32, cellH + BUSH_RISE), tones = ['#2f7a3e', '#3d9148', '#4faa52', '#66bf5c'], tips = ['#4c9c4e', '#64b75b', '#8ad46d', '#b7eb86'];
  const roll = (n: number) => ((n * 7919 + kind * 104_729) % 97) / 97;
  rect(px, '#2a6b38', 1, BUSH_RISE, 30, cellH - 1);
  const rows = 5, reach = cellH + BUSH_RISE - 2;
  for (let row = 0; row < rows; row++) {
    const base = Math.round(13 + ((reach - 13) * row) / (rows - 1)), tone = Math.min(3, row), count = 6;
    for (let i = 0; i < count; i++) {
      const x = 3 + ((i + (row % 2 ? 0.5 : 0)) * 27) / (count - 0.5) + (roll(row * 11 + i) - 0.5) * 2, tall = 11 + roll(row * 5 + i * 3) * 4, lean = (roll(row + i * 17) - 0.5) * 5;
      for (let up = 0; up < tall; up++) {
        const t = up / tall, half = 3.1 * (1 - t * t) + 0.3, mid = x + lean * t * t, left = Math.max(0, Math.round(mid - half)), right = Math.min(32, Math.round(mid + half));
        if (right > left) { rect(px, t > 0.62 ? tips[tone] : tones[tone], left, base - up, right - left, 1); if (t < 0.7) dot(px, shade(tones[tone], -0.22), right - 1, base - up); }
      }
    }
  }
  rect(px, '#245c31', 1, cellH + BUSH_RISE - 1, 30, 1);
  // 드문드문 핀 들꽃.
  if (kind % 3 === 2) for (const [x, y] of [[8, 12], [22, 19], [13, 26]] as const) { const at = Math.min(reach - 2, y + 2); rect(px, '#fff6d8', x - 1, at, 3, 1); rect(px, '#fff6d8', x, at - 1, 1, 3); dot(px, '#f2b134', x, at); }
  return px;
}

export interface CrazyFloorArt {
  /** 방향 번호마다 여덟 장. 0 은 비어 있다. */
  belts: readonly (readonly OfficePixels[])[];
  bushes: readonly OfficePixels[];
  /** 물이 도는 차례. */
  toilets: readonly OfficePixels[];
  treasure: OfficePixels;
}

export function crazyFloor(angle: CrazyAngle): CrazyFloorArt {
  const { cellH } = CRAZY_ANGLES[angle];
  return {
    belts: [0, 1, 2, 3, 4].map((dir) => (dir === 0 ? [] : Array.from({ length: BELT_FRAMES }, (_, frame) => squash(belt(dir, frame), cellH)))),
    bushes: [0, 1, 2, 3, 4, 5].map((kind) => bush(kind, cellH)),
    toilets: Array.from({ length: 8 }, (_, i) => squash(toilet((i / 8) * Math.PI * 2), cellH)),
    treasure: squash(treasure(), cellH),
  };
}

/** 벨트 칸에서 테두리가 있는 쪽: 1 위 · 2 아래 · 4 왼쪽 · 8 오른쪽을 더한 값. 나가는 쪽과 벨트가 들어오는 쪽은 열려 있다. */
export function beltSides(map: CrazyMapId, cell: number): number {
  const { floor } = CRAZY_MAPS[map], x = cell % CRAZY_W, z = Math.floor(cell / CRAZY_W), dir = beltOf(floor[cell]);
  let sides = 0;
  for (let way = 1; way <= 4; way++) {
    const nx = x + CRAZY_STEP[way][0], nz = z + CRAZY_STEP[way][1], from = inCrazy(nx, nz) ? beltOf(floor[cellOf(nx, nz)]) : 0;
    // 1 위 ↔ 2 아래, 3 왼쪽 ↔ 4 오른쪽: 이웃이 이쪽을 보면 거기서 들어온다.
    const back = way % 2 ? way + 1 : way - 1;
    if (way !== dir && from !== back) sides |= 1 << (way - 1);
  }
  return sides;
}

/** 그 칸의 덤불 그림 번호. 이어진 덤불이 똑같아 보이지 않게 섞는다. */
export const bushKind = (cell: number): number => (cell * 5 + Math.floor(cell / CRAZY_W) * 3) % 6;
