/** 저마다 고르는 방귀: 색과 소리와 치장. 화면과 소리만의 것이라 규칙은 모른다. 팀전에서는 고른 색보다 팀 색이 먼저다(render/gasHues.ts). */
import { CRAZY_BARE, readCrazyWear, sameWear } from './crazyWear.ts';
import type { CrazyWear } from './crazyWear.ts';

/** wear 는 입은 것(crazyWear.ts)이고 하나도 입지 않았으면 없다. 치장을 모르는 버전(v1.187.0 이하)이 보낸 것에도 없다. */
export interface CrazyStyle { hue: number; toot: number; wear?: CrazyWear }

/** 색의 번호는 차례이고 render/gasHues.ts 의 색표와 짝이다. dark · light · ink 는 방과 판에서 눈에 띄게 쓰는 색(어두운 화면 · 밝은 화면 · 밝은 화면의 글자). */
export const CRAZY_HUES = [
  { name: '초록', hint: '늘 뀌던 그 색이에요.', dark: '#b9d96a', light: '#93b63a', ink: '#5d7a12' },
  { name: '분홍', hint: '색만 곱지 냄새는 똑같아요.', dark: '#eeb0c4', light: '#cf7f9c', ink: '#a03a62' },
  { name: '보라', hint: '무엇을 먹었는지는 묻지 말아 주세요.', dark: '#c3b0ec', light: '#9079c8', ink: '#6248a5' },
  { name: '불방귀', hint: '매운 것을 먹은 다음 날의 색이에요.', dark: '#ff9d6b', light: '#dd7038', ink: '#a8430f' },
  { name: '무지개', hint: '뀔 때마다 여러 색이 섞여 흘러요.', dark: '#e6eaf4', light: '#8b93a7', ink: '#4a5266' },
] as const;

/** 소리의 번호는 차례이고 crazySound.ts 의 toot 과 짝이다. */
export const CRAZY_TOOTS = [
  { name: '뽕', hint: '짧고 가볍게 끊어요.' },
  { name: '부우욱', hint: '묵직하고 길게 끌어요.' },
  { name: '삐이익', hint: '참고 참다가 새는 소리예요.' },
  { name: '뿌지직', hint: '조금 위험하게 들려요.' },
] as const;

/** 나와 옆 사람의 처음 것. */
export const CRAZY_STYLES: readonly CrazyStyle[] = [{ hue: 0, toot: 1 }, { hue: 2, toot: 0 }];

const pick = (value: unknown, list: readonly unknown[], first: number): number => (typeof value === 'number' && Number.isInteger(value) && list[value] !== undefined ? value : first);

/** 입은 것을 바꾼 것. 하나도 입지 않았으면 칸을 두지 않는다. */
export function dressed({ hue, toot }: CrazyStyle, wear: CrazyWear): CrazyStyle { return sameWear(wear, CRAZY_BARE) ? { hue, toot } : { hue, toot, wear }; }
export const sameCrazyStyle = (a: CrazyStyle, b: CrazyStyle): boolean => a.hue === b.hue && a.toot === b.toot && sameWear(a.wear, b.wear);

/** 이 PC 에 남긴 것을 읽는다. 성한 값만 살린다. */
export function readCrazyStyles(saved: unknown): CrazyStyle[] {
  return CRAZY_STYLES.map((first, i) => {
    const one: unknown = Array.isArray(saved) ? saved[i] : null, { hue, toot, wear } = (typeof one === 'object' && one !== null ? one : {}) as Record<string, unknown>;
    return dressed({ hue: pick(hue, CRAZY_HUES, first.hue), toot: pick(toot, CRAZY_TOOTS, first.toot) }, readCrazyWear(wear));
  });
}
