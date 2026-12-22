/** 보는 각도. a: 반듯한 탑뷰, b: 사무실처럼 기울인 뷰. */
export type CrazyAngle = 'a' | 'b';

/** 한 칸의 가로 점 수. */
export const CRAZY_CELL = 32;

/** 각도마다 칸의 높이와 블록(부서지는 것 · 밀리는 것 · 막힌 것) 앞면의 높이. 앞면이 높을수록 입체로 보이지만 뒤 칸을 더 가린다. */
export const CRAZY_ANGLES: Readonly<Record<CrazyAngle, { name: string; cellH: number; box: number; push: number; hard: number }>> = {
  a: { name: '반듯하게', cellH: 32, box: 10, push: 12, hard: 13 },
  b: { name: '기울여서', cellH: 25, box: 19, push: 19, hard: 24 },
};
