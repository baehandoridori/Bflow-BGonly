/**
 * 바닥 무늬의 그림 — 방의 바탕색과 무늬(OfficeFloorPattern)에서 이어 붙일 그림 한 장을 만든다. three·DOM 이 없다.
 *
 * 장면(render/OfficeScene.ts)과 꾸미기 패널의 견본(ui/OfficeFloorSection.tsx)이 같은 함수 officeFloorLook 을 쓴다 — 견본에
 * 보이는 것이 바닥에 깔리는 것이다. 무늬는 그림일 뿐이다: 걷기 · 벽 · 가스는 방의 네모(rects)만 본다.
 *
 * 약속 셋(tests/officeFloorArt.test.ts 가 고정한다).
 *  - 무늬가 없는 방(pattern 없음)은 예전 그대로다: officeFloorPixels(floor) 와 점 하나 다르지 않다.
 *  - 그림 한 장은 가로세로로 이어 붙였을 때 이음매가 어긋나지 않는다(넘치는 부분은 반대쪽으로 돌려 그린다).
 *  - 같은 입력이면 같은 그림이다(무작위처럼 보이는 점도 정해진 수열에서 나온다).
 *
 * 가로로 누운 가는 줄은 굵기를 2점으로 둔다: 사무실은 비스듬히 내려다보여 세로가 눌리고(기울기 40°면 0.64배), 가장 가까운 점
 * 방식으로 줄이면 1점짜리 가로줄은 군데군데 통째로 빠진다. 2점이면 어느 시점에서도 한 줄은 남는다. 나무 널(기본)은 예전
 * 그림과 같아야 해서 그대로 1점이다 — 이음매가 옅어 빠져도 눈에 띄지 않는다.
 *
 * 무늬를 더하는 법: ① shared/officeLayout.ts 의 OFFICE_FLOOR_PATTERN_KINDS 에 이름, ② 여기 OFFICE_FLOOR_PATTERNS 에 한 줄과
 * PAINTERS 에 그리는 법. 그리는 법은 (바탕색, 둘째 색, 크기 단계)만 받는다.
 */
import { OFFICE_FLOOR_PATTERN_KINDS, OFFICE_TEXEL } from '../../../shared/officeLayout.ts';
import type { OfficeFloorPattern, OfficeFloorPatternKind, OfficeFloorPatternSize, OfficeRoom } from '../../../shared/officeLayout.ts';
import { createOfficePixels, fillOfficeRect, officeHexToRgb, officeShade } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';

export interface OfficeFloorPatternInfo {
  kind: OfficeFloorPatternKind;
  name: string;
  /** 둘째 색이 무엇인지(다듬기 칸의 이름). 둘째 색을 쓰지 않는 무늬면 ''. */
  second: string;
  /** 크기를 고를 수 있는지. */
  sized: boolean;
}

/** 꾸미기 패널에 보이는 순서대로. */
export const OFFICE_FLOOR_PATTERNS: Readonly<Record<OfficeFloorPatternKind, OfficeFloorPatternInfo>> = {
  wood: { kind: 'wood', name: '나무 널', second: '이음매', sized: true },
  plain: { kind: 'plain', name: '민무늬', second: '', sized: false },
  check: { kind: 'check', name: '체크', second: '둘째 칸', sized: true },
  tile: { kind: 'tile', name: '큰 타일', second: '줄눈', sized: true },
  mosaic: { kind: 'mosaic', name: '작은 타일', second: '줄눈', sized: true },
  herringbone: { kind: 'herringbone', name: '헤링본', second: '이음매', sized: true },
  carpet: { kind: 'carpet', name: '카펫', second: '점', sized: true },
  deck: { kind: 'deck', name: '데크 널', second: '틈', sized: true },
  paver: { kind: 'paver', name: '바깥 타일', second: '줄눈', sized: true },
  art: { kind: 'art', name: '직접 그린 것', second: '', sized: false },
};

export const OFFICE_FLOOR_SIZE_NAMES: Readonly<Record<OfficeFloorPatternSize, string>> = { 1: '작게', 2: '보통', 3: '크게' };

/** 바닥에 깔 그림 한 장과, 그것을 어떻게 이어 붙이는지. */
export interface OfficeFloorLook {
  pixels: OfficePixels;
  /** 그림 한 장이 덮는 칸 수(가로 · 세로). */
  cellsX: number;
  cellsZ: number;
  /** 그림의 아래(남쪽) 끝이 놓이는 z(칸). 나무 널은 예전부터 1 이다(맛보기의 방과 같은 자리). */
  anchorZ: number;
}

type Rgb = readonly [number, number, number];

/** 밝기(0~1). 둘째 색을 밝은 쪽으로 낼지 어두운 쪽으로 낼지 정할 때 쓴다. */
function luma(hex: string): number {
  const [r, g, b] = officeHexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * 둘째 색을 고르지 않았을 때의 색. 줄눈 · 이음매 · 점은 바탕보다 어둡게, 체크의 다른 칸은 바탕이 어두우면 밝게 · 밝으면 어둡게.
 * 그 무늬가 둘째 색을 쓰지 않으면 바탕색 그대로.
 */
export function officeFloorSecond(kind: OfficeFloorPatternKind, floor: string): string {
  if (kind === 'check') return luma(floor) > 0.62 ? officeShade(floor, -0.2) : officeShade(floor, 0.26);
  if (kind === 'wood' || kind === 'herringbone') return officeShade(floor, -0.2);
  if (kind === 'tile' || kind === 'mosaic') return officeShade(floor, -0.26);
  if (kind === 'carpet') return officeShade(floor, -0.14);
  if (kind === 'deck') return officeShade(floor, -0.34);
  if (kind === 'paver') return officeShade(floor, -0.24);
  return floor;
}

/** 점 하나를 찍는다(그림판 밖이면 반대쪽으로 돌린다 — 이어 붙였을 때 끊기지 않게). */
function wrapRect(px: OfficePixels, rgb: Rgb, x: number, y: number, w: number, h: number): void {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
    const i = ((((yy % px.h) + px.h) % px.h) * px.w + (((xx % px.w) + px.w) % px.w)) * 4;
    px.data[i] = rgb[0]; px.data[i + 1] = rgb[1]; px.data[i + 2] = rgb[2]; px.data[i + 3] = 255;
  }
}

/**
 * 나무 널: 조금씩 다른 네 가지 톤의 널을 한 줄씩 엇갈려 깐다. u 는 널의 두께(점). 널의 길이는 2u, 그림 한 장은 4u × 4u.
 * u 가 16 이고 이음매가 기본색이면 예전의 officeFloorPixels 와 같은 그림이다.
 */
function wood(floor: string, seam: string, u: number): OfficePixels {
  const n = u * 4, long = u * 2, px = createOfficePixels(n, n);
  const tone = [floor, officeShade(floor, -0.045), officeShade(floor, 0.04), officeShade(floor, -0.09)];
  for (let row = 0; row < 4; row++) {
    const off = (row % 2) * u;
    for (let k = 0; k < 2; k++) {
      const x0 = (off + k * long) % n;
      fillOfficeRect(px, tone[(row + k * 2) % 4], x0, row * u, long, u);
      if (x0 + long > n) fillOfficeRect(px, tone[(row + k * 2) % 4], 0, row * u, x0 + long - n, u);
      fillOfficeRect(px, seam, x0, row * u, 1, u);
    }
    fillOfficeRect(px, seam, 0, row * u + u - 1, n, 1);
  }
  return px;
}

/** 민무늬: 바탕색 하나. */
function plain(floor: string): OfficePixels {
  const px = createOfficePixels(2, 2);
  fillOfficeRect(px, floor, 0, 0, 2, 2);
  return px;
}

/** 체크: 한 변이 s 점인 네모를 두 색으로 번갈아. */
function check(floor: string, second: string, s: number): OfficePixels {
  const px = createOfficePixels(s * 2, s * 2);
  fillOfficeRect(px, floor, 0, 0, s * 2, s * 2);
  fillOfficeRect(px, second, s, 0, s, s);
  fillOfficeRect(px, second, 0, s, s, s);
  return px;
}

/** 큰 타일: 한 변이 s 점인 타일 한 장과 줄눈(가로 2점 · 세로 2점), 줄눈 옆의 옅은 그늘. */
function tile(floor: string, grout: string, s: number): OfficePixels {
  const px = createOfficePixels(s, s);
  fillOfficeRect(px, floor, 0, 0, s, s);
  // 타일의 아래 · 오른쪽 가장자리에 살짝 어두운 띠(두께가 느껴지게). 줄눈이 그 위를 덮는다.
  fillOfficeRect(px, officeShade(floor, -0.06), 0, s - 4, s, 4);
  fillOfficeRect(px, officeShade(floor, -0.06), s - 3, 0, 3, s);
  fillOfficeRect(px, officeShade(floor, 0.05), 0, 0, s - 3, 2);
  fillOfficeRect(px, grout, 0, s - 2, s, 2);
  fillOfficeRect(px, grout, s - 2, 0, 2, s);
  return px;
}

/** 작은 타일의 톤 자리(네 칸 × 네 칸이 한 장). 손으로 놓은 것처럼 보이게 정해 둔 표다. */
const MOSAIC = [0, 1, 0, 2, 2, 0, 3, 0, 0, 2, 1, 0, 1, 0, 0, 3];

/** 작은 타일: 한 변이 s 점인 타일 열여섯 장. 톤이 조금씩 다르고, 타일마다 아래 · 오른쪽에 줄눈. */
function mosaic(floor: string, grout: string, s: number): OfficePixels {
  const px = createOfficePixels(s * 4, s * 4), line = s >= 16 ? 2 : 1;
  const tone = [floor, officeShade(floor, -0.06), officeShade(floor, 0.07), officeShade(floor, -0.11)];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    fillOfficeRect(px, tone[MOSAIC[j * 4 + i]], i * s, j * s, s, s);
    fillOfficeRect(px, grout, i * s, j * s + s - line, s, line);
    fillOfficeRect(px, grout, i * s + s - 1, j * s, 1, s);
  }
  return px;
}

/**
 * 헤링본: 2u × u 널을 가로 · 세로로 번갈아 계단처럼 놓는다. 칸 (i, j) 가 어느 널의 어느 쪽인지는 (i − j) 를 4 로 나눈 나머지가
 * 정한다(0 가로 널의 왼쪽 · 1 오른쪽 · 3 세로 널의 위 · 2 아래). 네 칸마다 되풀이되어 그림 한 장은 4u × 4u.
 */
function herringbone(floor: string, seam: string, u: number): OfficePixels {
  const n = u * 4, px = createOfficePixels(n, n), line = u >= 16 ? 2 : 1;
  const across = [officeShade(floor, 0.035), officeShade(floor, -0.03)], down = [officeShade(floor, -0.075), officeShade(floor, -0.125)];
  const mod = (v: number) => ((v % 4) + 4) % 4;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const d = mod(i - j), x = i * u, y = j * u;
    if (d === 0 || d === 1) {
      // 가로 널: 왼쪽 칸(d 0)에서 시작한다. 아래에 이음매, 오른쪽 칸의 오른쪽 끝에 이음매.
      fillOfficeRect(px, across[mod(j) % 2], x, y, u, u);
      fillOfficeRect(px, seam, x, y + u - line, u, line);
      if (d === 1) fillOfficeRect(px, seam, x + u - 1, y, 1, u);
    } else {
      // 세로 널: 위 칸(d 3)에서 시작한다. 오른쪽에 이음매, 아래 칸의 아래 끝에 이음매.
      fillOfficeRect(px, down[mod(i) % 2], x, y, u, u);
      fillOfficeRect(px, seam, x + u - 1, y, 1, u);
      if (d === 2) fillOfficeRect(px, seam, x, y + u - line, u, line);
    }
  }
  return px;
}

/** 카펫: 바탕 위에 어두운 점과 밝은 점을 흩뿌린다. dot 은 점의 크기. 자리는 정해진 수열에서 나와 늘 같다. */
function carpet(floor: string, speck: string, dot: number): OfficePixels {
  const n = OFFICE_TEXEL * 2, px = createOfficePixels(n, n);
  fillOfficeRect(px, floor, 0, 0, n, n);
  const dark = officeHexToRgb(speck), light = officeHexToRgb(officeShade(floor, 0.09));
  let seed = 0x2f6e2b1;
  const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed >>> 8; };
  const count = Math.round((n * n) / (dot * dot * 9));
  for (let i = 0; i < count; i++) {
    const x = next() % n, y = next() % n;
    wrapRect(px, i % 3 === 0 ? light : dark, x, y, dot, dot);
  }
  return px;
}

/**
 * 데크 널(바깥): 긴 널을 가로로 깔고 널 사이를 2점 띄운다(틈으로 아래가 어둡게 보인다). u 는 널의 두께(점). 널 하나는 그림 한 장의
 * 폭(4u)만큼 길고, 줄마다 이음 자리가 엇갈린다. 이음 양옆에 못 자국이 둘씩 있다.
 */
function deck(floor: string, gap: string, u: number): OfficePixels {
  const n = u * 4, px = createOfficePixels(n, n), line = u >= 16 ? 2 : 1;
  const tone = [floor, officeShade(floor, -0.05), officeShade(floor, 0.045), officeShade(floor, -0.02)];
  // 못 자국은 틈의 색 그대로다(무늬는 방의 두 색과 바탕에서 조금 벗어난 톤만 쓴다).
  const nail = officeHexToRgb(gap), light = officeShade(floor, 0.08);
  const joints = [0, 2, 1, 3];
  for (let row = 0; row < 4; row++) {
    const y = row * u, joint = joints[row] * u;
    fillOfficeRect(px, tone[row], 0, y, n, u);
    // 널의 윗모서리에 밝은 줄 하나(햇빛을 받는 쪽), 아래에 틈.
    fillOfficeRect(px, light, 0, y, n, 1);
    fillOfficeRect(px, gap, 0, y + u - line, n, line);
    fillOfficeRect(px, gap, joint, y, 1, u - line);
    if (u >= 16) {
      const inset = Math.max(2, Math.round(u / 5));
      for (const dx of [-3, 3]) for (const dy of [inset, u - line - inset - 1]) wrapRect(px, nail, joint + dx, y + dy, 1, 1);
    }
  }
  return px;
}

/**
 * 바깥 타일: 한 변이 s 점인 거친 타일을 한 줄씩 반 장 엇갈려 깐다(그림 한 장은 2s × 2s — 타일 네 장). 줄눈은 2점이고, 타일마다
 * 톤이 조금 다르며 표면에 잔 점이 있다(자리는 정해진 수열에서 나와 늘 같다).
 */
function paver(floor: string, grout: string, s: number): OfficePixels {
  const n = s * 2, px = createOfficePixels(n, n), half = s / 2;
  const tones = [floor, officeShade(floor, -0.045), officeShade(floor, 0.04), officeShade(floor, -0.02)].map(officeHexToRgb);
  const line = officeHexToRgb(grout);
  for (let row = 0; row < 2; row++) for (let k = 0; k < 2; k++) {
    // 아랫줄은 반 장 밀려 있다(넘치는 반쪽은 반대쪽으로 돌려 그린다).
    const x = k * s + row * half, y = row * s;
    wrapRect(px, tones[row * 2 + k], x, y, s, s);
  }
  const dark = officeHexToRgb(officeShade(floor, -0.1)), bright = officeHexToRgb(officeShade(floor, 0.1));
  let seed = 0x51ab37;
  const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed >>> 8; };
  const count = Math.round((n * n) / 90);
  for (let i = 0; i < count; i++) wrapRect(px, i % 3 === 0 ? bright : dark, next() % n, next() % n, 1, 1);
  for (let row = 0; row < 2; row++) {
    wrapRect(px, line, 0, row * s + s - 2, n, 2);
    for (let k = 0; k < 2; k++) wrapRect(px, line, k * s + row * half + s - 2, row * s, 2, s);
  }
  return px;
}

/** 직접 그린 바닥 그림: 빈 점은 바탕색으로 채운다(바닥에는 구멍이 없다). */
function drawn(floor: string, art: OfficePixels): OfficePixels {
  const px = createOfficePixels(art.w, art.h), [r, g, b] = officeHexToRgb(floor);
  for (let i = 0; i < art.data.length; i += 4) {
    const solid = art.data[i + 3] >= 128;
    px.data[i] = solid ? art.data[i] : r; px.data[i + 1] = solid ? art.data[i + 1] : g; px.data[i + 2] = solid ? art.data[i + 2] : b; px.data[i + 3] = 255;
  }
  return px;
}

/** 크기 단계 → 그 무늬의 한 단위(점). [작게, 보통, 크게]. */
const UNITS: Readonly<Record<Exclude<OfficeFloorPatternKind, 'plain' | 'art'>, readonly [number, number, number]>> = {
  wood: [8, 16, 32],
  check: [16, 32, 64],
  tile: [32, 64, 96],
  mosaic: [8, 16, 24],
  herringbone: [8, 16, 24],
  carpet: [1, 2, 3],
  deck: [8, 16, 32],
  paver: [16, 32, 48],
};

type Painter = (floor: string, second: string, unit: number) => OfficePixels;
const PAINTERS: Readonly<Record<Exclude<OfficeFloorPatternKind, 'plain' | 'art'>, Painter>> = { wood, check, tile, mosaic, herringbone, carpet, deck, paver };

/** 무늬 종류의 목록(패널 순서). shared 의 이름 목록과 같다. */
export const OFFICE_FLOOR_PATTERN_ORDER: readonly OfficeFloorPatternKind[] = OFFICE_FLOOR_PATTERN_KINDS;

/** 방의 무늬(없으면 기본). */
export function officeFloorPatternOf(room: Pick<OfficeRoom, 'pattern'>): OfficeFloorPattern {
  return room.pattern ?? { kind: 'wood' };
}

/** 이 방이 쓰는 둘째 색: 고른 색이 있으면 그 색, 없으면 바탕색에서 계산한 색. */
export function officeFloorSecondOf(room: Pick<OfficeRoom, 'floor' | 'pattern'>): string {
  const pattern = officeFloorPatternOf(room);
  return pattern.second ?? officeFloorSecond(pattern.kind, room.floor);
}

/** 같은 그림이 나오는 방끼리 같은 이름표. 장면이 그림을 다시 만들지 정할 때 쓴다(직접 그린 그림의 내용은 담지 않는다). */
export function officeFloorLookKey(room: Pick<OfficeRoom, 'floor' | 'pattern'>): string {
  const pattern = room.pattern;
  return pattern ? `${room.floor}|${pattern.kind}|${pattern.second ?? ''}|${pattern.size ?? 2}|${pattern.art ?? ''}` : room.floor;
}

/**
 * 바닥 그림을 가로 w점 · 세로 h점만큼 이어 붙인 조각. 꾸미기 패널의 무늬 견본과, 타일을 그리는 동안의 '이어 붙인 모습'이
 * 이것이다 — 장면과 같은 그림(officeFloorLook)에서 잘라 낸다. ox · oy 는 그림의 어디서부터 자를지(음수도 된다 — 그림은 끝없이
 * 이어진다). 견본은 그림의 모서리(네 장이 만나는 곳)를 한가운데에 둔다: 큰 타일의 줄눈과 체크의 네 칸이 견본 가운데에서 만난다.
 */
export function officeFloorSwatch(look: Pick<OfficeFloorLook, 'pixels'>, w: number, h: number, ox = 0, oy = 0): OfficePixels {
  const src = look.pixels, out = createOfficePixels(w, h);
  const wrap = (v: number, size: number) => ((v % size) + size) % size;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const from = (wrap(y + oy, src.h) * src.w + wrap(x + ox, src.w)) * 4, to = (y * w + x) * 4;
    out.data[to] = src.data[from]; out.data[to + 1] = src.data[from + 1]; out.data[to + 2] = src.data[from + 2]; out.data[to + 3] = src.data[from + 3];
  }
  return out;
}

/**
 * 두 방 목록이 모양은 같고 바닥의 색 · 무늬만 다른지: 방의 수 · 순서가 같고, 방마다 네모(rects — 같은 배열 그대로)와 벽색이 같다.
 * 그렇다면 무대는 방을 다시 짓지 않고 바닥 그림만 바꾼다(벽 · 보드 · 가스는 그대로). 네모는 내용이 아니라 같은 배열인지로 본다 —
 * 색 · 무늬를 바꾸는 연산은 방을 펼쳐 담아 네모 배열을 그대로 물려주고, 모양을 바꾸는 연산은 늘 새 배열을 만든다.
 */
export function officeRoomsSameShape(a: ReadonlyArray<Pick<OfficeRoom, 'rects' | 'wall' | 'kind'>>, b: ReadonlyArray<Pick<OfficeRoom, 'rects' | 'wall' | 'kind'>>): boolean {
  if (a.length !== b.length) return false;
  // 방의 종류(실내 · 테라스)가 바뀌면 벽의 기본 모습과 보이는 공간이 달라진다: 모양이 바뀐 것으로 친다.
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && (a[i].rects !== b[i].rects || a[i].wall !== b[i].wall || a[i].kind !== b[i].kind)) return false;
  return true;
}

type ArtLookup = (id: string) => OfficePixels | null | undefined;

/** 그림 무늬가 가리키는 그림 — 있고, 바닥 그림의 크기(칸의 배수)일 때만. 다 지워 빈 그림도 그림이다. */
function laidPiece(pattern: OfficeFloorPattern, art?: ArtLookup): OfficePixels | null {
  const piece = pattern.kind === 'art' && pattern.art ? art?.(pattern.art) : null;
  return piece && piece.w > 0 && piece.h > 0 && piece.w % OFFICE_TEXEL === 0 && piece.h % OFFICE_TEXEL === 0 ? piece : null;
}

/**
 * 꾸미기 패널이 '이 방의 무늬'로 보여 줄 것 — 바닥에 보이는 그대로다(officeFloorLook 과 같은 갈래). 그림 무늬인데 그 그림이 없으면
 * 바닥이 나무 널이니 패널도 나무 널이고, 그림이 있으면 — 깐 뒤에 다 지워 비어 있어도 — 그림 무늬다: 바닥에는 그 빈 타일이 깔려 있다.
 */
export function officeFloorShown(room: Pick<OfficeRoom, 'pattern'>, art?: ArtLookup): OfficeFloorPattern {
  const pattern = officeFloorPatternOf(room);
  return pattern.kind === 'art' && !laidPiece(pattern, art) ? { kind: 'wood' } : pattern;
}

/**
 * 방의 바닥에 이어 깔 그림. art 는 직접 그린 그림을 id 로 찾아 주는 함수 — 그림 무늬인데 그 그림을 못 찾으면(지웠거나, 그림
 * 파일을 읽지 못한 날) 나무 널로 그린다.
 */
export function officeFloorLook(room: Pick<OfficeRoom, 'floor' | 'pattern'>, art?: ArtLookup): OfficeFloorLook {
  const pattern = officeFloorPatternOf(room), floor = room.floor;
  if (pattern.kind === 'art') {
    const piece = laidPiece(pattern, art);
    if (piece) return { pixels: drawn(floor, piece), cellsX: piece.w / OFFICE_TEXEL, cellsZ: piece.h / OFFICE_TEXEL, anchorZ: 0 };
    const pixels = wood(floor, officeFloorSecond('wood', floor), UNITS.wood[1]);
    return { pixels, cellsX: pixels.w / OFFICE_TEXEL, cellsZ: pixels.h / OFFICE_TEXEL, anchorZ: 1 };
  }
  if (pattern.kind === 'plain') return { pixels: plain(floor), cellsX: 1, cellsZ: 1, anchorZ: 0 };
  const unit = UNITS[pattern.kind][(pattern.size ?? 2) - 1];
  const pixels = PAINTERS[pattern.kind](floor, pattern.second ?? officeFloorSecond(pattern.kind, floor), unit);
  return { pixels, cellsX: pixels.w / OFFICE_TEXEL, cellsZ: pixels.h / OFFICE_TEXEL, anchorZ: pattern.kind === 'wood' ? 1 : 0 };
}
