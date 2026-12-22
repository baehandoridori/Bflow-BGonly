/**
 * 거대 명훈카와의 그림. 명훈카와의 머리(crazyCast.ts)를 그대로 쓰고, 그 아래에 같은 색으로 바닥에 퍼져 앉은 큰 몸을 그린 뒤 세 배로 키운다 —
 * 점을 그냥 부풀리지 않고 모서리를 다듬으며 키워(Scale3x) 곁의 도트와 결이 맞는다. 표정은 눈과 입을 지우고 새로 찍는다.
 */
import { createOfficePixels } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';
import type { CrazyBoss } from '../rules/types.ts';
import { INK, dot, ellipse } from './crazyBrush.ts';

/** 웃음 · 졸림 · 짜증 · 비몽사몽(짜증 난 채로 졸림) · 힘주기 · 어질어질 · 잠. */
export const BOSS_FACES = ['smile', 'heavy', 'angry', 'groggy', 'push', 'dizzy', 'sleep'] as const;
export type BossFace = (typeof BOSS_FACES)[number];

/** 키우기 전의 크기, 그리고 받은 그림에서 턱이 있는 줄. */
const W = 32, H = 36, CHIN = 31;

export function bossFace({ act, drowsy, full }: Pick<CrazyBoss, 'act' | 'drowsy' | 'full'>): BossFace {
  if (act === 'sleep') return 'sleep';
  if (act === 'flop') return 'dizzy';
  if (act === 'strain') return 'push';
  const part = drowsy / full;
  return part >= 0.8 ? 'groggy' : part >= 0.5 ? 'angry' : part >= 0.25 ? 'heavy' : 'smile';
}

type Dots = readonly (readonly [x: number, y: number])[];
/** 왼쪽 것과, 그것을 가운데 줄에서 뒤집은 오른쪽 것. */
const both = (dots: Dots): Dots => [...dots, ...dots.map(([x, y]) => [W - 1 - x, y] as const)];
const row = (x: number, y: number, n: number): Dots => Array.from({ length: n }, (_, i) => [x + i, y] as const);

/** 표정마다 새로 찍는 점. 자리는 받은 그림의 것이다. */
const BROWS: Dots = [[8, 16], [9, 16], [10, 17], [11, 17], [12, 18], [13, 18]], FROWN: Dots = [[12, 27], [13, 26], ...row(14, 25, 4), [18, 26], [19, 27]];
const FACES: Readonly<Record<Exclude<BossFace, 'smile'>, { eyes: Dots; mouth: Dots | null }>> = {
  heavy: { eyes: both([...row(9, 21, 5), [11, 22], [12, 22]]), mouth: null },
  angry: { eyes: both([...BROWS, ...row(10, 20, 2), ...row(10, 21, 2), ...row(10, 22, 2)]), mouth: FROWN },
  groggy: { eyes: both([...BROWS, ...row(9, 21, 4), [11, 22]]), mouth: FROWN },
  push: { eyes: both([[8, 18], [9, 18], [10, 19], [11, 19], [11, 20], [12, 20], [10, 21], [11, 21], [8, 22], [9, 22]]), mouth: [[12, 26], [13, 25], [14, 26], [15, 25], [16, 26], [17, 25], [18, 26], [19, 25]] },
  dizzy: { eyes: both([[9, 18], [10, 19], [11, 20], [12, 21], [13, 22], [13, 18], [12, 19], [10, 21], [9, 22]]), mouth: [...row(14, 24, 4), ...row(13, 25, 6), ...row(13, 26, 6), ...row(14, 27, 4)] },
  sleep: { eyes: both([[8, 20], [9, 21], [10, 22], [11, 22], [12, 21], [13, 20]]), mouth: [...row(15, 25, 2), ...row(15, 26, 2)] },
};

const colorAt = ({ w, data }: OfficePixels, x: number, y: number): string => {
  const i = (y * w + x) * 4;
  return data[i + 3] ? `#${[data[i], data[i + 1], data[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('')}` : '';
};

/** 옷의 색 둘(많이 쓴 것부터): 목 아래에서 테두리와 흰 것을 빼고 센다. */
function clothes(src: OfficePixels): readonly [string, string] {
  const seen = new Map<string, number>();
  for (let y = CHIN; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    const hex = colorAt(src, x, y), light = parseInt(hex.slice(3, 5), 16);
    if (hex && light > 60 && light < 235) seen.set(hex, (seen.get(hex) ?? 0) + 1);
  }
  const [first = '#ffbcd9', second = '#e58fb5'] = [...seen].sort((a, b) => b[1] - a[1]).map(([hex]) => hex);
  return [first, second];
}

/** 세 배로 키우며 비스듬한 모서리를 다듬는다: 이웃한 두 쪽의 색이 같으면 그 구석을 그 색으로 채운다. */
function scale3x(src: OfficePixels): OfficePixels {
  const { w, h } = src, out = createOfficePixels(w * 3, h * 3), read = new Int32Array(src.data.buffer, src.data.byteOffset, w * h), write = new Int32Array(out.data.buffer);
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? 0 : read[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const A = at(x - 1, y - 1), B = at(x, y - 1), C = at(x + 1, y - 1), D = at(x - 1, y), E = at(x, y), F = at(x + 1, y), G = at(x - 1, y + 1), K = at(x, y + 1), I = at(x + 1, y + 1);
    const lu = D === B && D !== K && B !== F, ru = B === F && B !== D && F !== K, ld = K === D && K !== F && D !== B, rd = F === K && F !== B && K !== D;
    const nine = [lu ? D : E, (lu && E !== C) || (ru && E !== A) ? B : E, ru ? F : E, (ld && E !== A) || (lu && E !== G) ? D : E, E, (ru && E !== I) || (rd && E !== C) ? F : E, ld ? D : E, (rd && E !== G) || (ld && E !== I) ? K : E, rd ? F : E];
    for (let i = 0; i < 9; i++) write[(y * 3 + Math.floor(i / 3)) * w * 3 + x * 3 + (i % 3)] = nine[i];
  }
  return out;
}

export function crazyBossArt(src: OfficePixels, face: BossFace): OfficePixels {
  const px = createOfficePixels(W, H), [cloth, shade] = clothes(src), skin = colorAt(src, 16, 20) || '#ffffff', head = Math.floor(src.data.findIndex((v, i) => i % 4 === 3 && v > 0) / 4 / src.w);
  // 퍼져 앉은 몸: 테두리 → 그늘 → 옷 → 단추 줄 → 앞으로 뻗은 두 발.
  ellipse(px, INK, 16, 25, 16, 11.5); ellipse(px, shade, 16, 25, 15, 10.5); ellipse(px, cloth, 16, 23.6, 14.4, 9.4);
  for (let y = 22; y < 34; y++) for (const x of [15, 16]) dot(px, y % 4 === 1 ? shade : '#ffffff', x, y);
  for (const x of [6.5, 25.5]) { ellipse(px, INK, x, 31, 6.5, 5); ellipse(px, shade, x, 31, 5.5, 4); ellipse(px, cloth, x, 30.5, 4.6, 3.2); }
  // 머리를 얹고 표정을 바꾼다.
  const wiped = face === 'smile' ? null : FACES[face];
  for (let y = head; y <= CHIN; y++) for (let x = 0; x < W; x++) {
    const hex = colorAt(src, x, y), inEyes = x >= 7 && x <= 24 && y >= 16 && y <= 22, inMouth = x >= 11 && x <= 20 && y >= 24 && y <= 28;
    if (hex) dot(px, wiped && hex === INK && (inEyes || (inMouth && wiped.mouth)) ? skin : hex, x, y - head);
  }
  if (wiped) {
    const put = (hex: string, dots: Dots) => { for (const [x, y] of dots) dot(px, hex, x, y - head); };
    put(INK, [...wiped.eyes, ...(wiped.mouth ?? [])]);
    if (face === 'dizzy') put('#e0708f', [...row(14, 26, 4), ...row(15, 25, 2)]);
    if (face === 'angry') put('#ffffff', both([[10, 20]]));
    if (face === 'push' || face === 'angry') put('#f2617f', both([...row(7, 23, 4), ...row(7, 24, 4)]));
  }
  return scale3x(px);
}
