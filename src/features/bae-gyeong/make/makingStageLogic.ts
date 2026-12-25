/** 오려 붙인 글자(CutPaper.tsx)의 셈. HTML 기다림 화면의 say() 와 같은 식. */

/** 기다리는 문구가 바뀌는 간격 */
export const PHRASE_MS = 4300;
/** 글자 하나의 기울기(도) */
export function letterTilt(i: number): number {
  return (((i * 37) % 11) - 5) * 2;
}
/** 글자가 빠지는 시간: 240ms + 글자당 14ms */
export function wordsOutMs(text: string): number {
  return 240 + [...text].length * 14;
}
