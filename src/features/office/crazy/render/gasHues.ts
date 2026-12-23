/**
 * 방귀의 색. 번호 하나에 밝은 것부터 네 단이고, 어느 색이든 단마다의 밝기는 초록 방귀와 비슷하다 — 색을 바꿔도 위험한 칸이 똑같이 또렷하다.
 * 번호 0~4 는 사람이 고르는 것(crazyStyles.ts 의 CRAZY_HUES 와 짝), 5 · 6 은 두 팀의 색이다. 규칙은 색을 모른다.
 */
import { createOfficePixels } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';
import type { CrazyMatch } from '../rules/types.ts';

export type GasTones = readonly (readonly [number, number, number])[];

/** 무지개의 번호와 두 팀 가운데 첫째의 번호. */
export const RAINBOW = 4, TEAM_HUE = 5;
/** 무지개가 도는 띠의 수. */
export const BANDS = 8;

/** 번호 차례의 색. 무지개(4)의 자리에는 초록을 적어 둔다 — 실제로는 뒤에 붙인 띠를 쓴다. */
const PLAIN = ['ecf7ac c5e26e 96bd46 6a8f2e', 'f6d6df e7a9bc c57896 8a4a63', 'e1d6f3 bfabe8 9079c8 604a96', 'ffeaae ffbd66 e87d42 a5472f', 'ecf7ac c5e26e 96bd46 6a8f2e', 'd8e7ff a3c4fa 6693e8 3a5ea6', 'ffdcd8 fbaeab e4707a 9c3f48'];
const BAND = ['fbdce1 ecafb9 d37b8a b74f60', 'f9decf e7b497 c8835b 945d3c', 'f5e3ab dabd60 aa8f39 776631', 'caf296 97d447 72a035 54712e', 'acf5d3 62daa2 39ab76 317756', 'c4eaf8 85c9e2 45a0c1 377186', 'dee2fb b3bbed 818cd5 5563ba', 'f3dcfb deaeec be7ad3 9e4db6'];
const parse = (text: string): GasTones => text.split(' ').map((hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]);

/** 색표 한 장: 번호마다 하나씩, 그 뒤에 무지개의 띠 여덟. */
export const GAS_TABLE: readonly GasTones[] = [...PLAIN, ...BAND].map(parse);
/** 응가 가스의 색. */
export const POOP_TONES: GasTones = parse('eedea0 d0ba62 a48c3e 766028');

/** 그 색의 방귀가 색표의 몇 번째를 쓰는지. at 은 무지개의 어디쯤인지(1 이 한 바퀴). */
export const gasTable = (hue: number, at: number): number => (hue === RAINBOW ? PLAIN.length + Math.floor((at - Math.floor(at)) * BANDS) : hue);

const hex = (tone: readonly number[]): string => `#${tone.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
/** 튀는 조각에 쓸 색들. */
export const gasColors = (hue: number): readonly string[] => (hue === RAINBOW ? BAND.map((_, i) => hex(GAS_TABLE[PLAIN.length + i][1])) : GAS_TABLE[hue].slice(0, 3).map(hex));

/** 색 견본(13×13): 그 색의 방귀를 한 줌 떠 놓은 것. */
export function gasSwatch(hue: number): OfficePixels {
  const px = createOfficePixels(13, 13);
  for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) {
    if ((x % 12) + (y % 12) === 0) continue; // 네 귀는 깎는다
    const swirl = Math.sin(x * 0.62 + 1.7 * Math.sin(y * 0.5 + 0.6)) + Math.sin(y * 0.8 - x * 0.3 + 1.2), tone = swirl > 0.95 ? 0 : swirl > -0.2 ? 1 : swirl > -1.15 ? 2 : 3;
    px.data.set([...GAS_TABLE[gasTable(hue, (x + y + swirl * 1.5) / 24)][tone], 255], (y * 13 + x) * 4);
  }
  return px;
}

/** 자리마다의 방귀 색. 팀전이면 고른 색보다 팀 색이 먼저다. */
export const gasHues = (match: CrazyMatch, picks: readonly number[]): number[] => match.players.map(({ seat, team }) => (match.mode === 'team' ? TEAM_HUE + team : picks[seat] ?? 0));
