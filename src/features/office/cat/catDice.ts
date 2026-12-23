/**
 * 고양이의 씨앗과 난수. 어느 PC 에서나 같은 값이 나와야 하므로 정수 셈과 사칙 · 제곱근만 쓴다(Math.random · 시계 · 삼각함수 · exp 를 쓰지 않는다).
 * 여기의 셈을 바꾸면 옛 앱과 새 앱이 다른 고양이를 본다 — catOften.ts 의 CAT_RULES 번호를 올린다.
 */
export type CatDice = () => number;

/** 씨앗 하나로 정해지는 난수(0 이상 1 미만). 시안 crash.js 의 dice 와 같은 셈이다. */
export function catDice(seed: number): CatDice {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 글자와 숫자들을 섞어 씨앗 하나(32비트)를 만든다. 가구 id · 칸의 좌표처럼 바뀌지 않는 이름에 쓴다. */
export function catSeed(...parts: ReadonlyArray<string | number>): number {
  let h = 0x811c9dc5;
  for (const part of parts) {
    const text = typeof part === 'number' ? String(part) : part;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    h = Math.imul(h ^ 0x1f, 0x01000193);
  }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** 씨앗 하나에서 바로 뽑은 수 하나. */
export const catDraw = (...parts: ReadonlyArray<string | number>): number => catSeed(...parts) / 4294967296;

export const catPick = <T>(dice: CatDice, list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(dice() * list.length))];

/** 차례를 섞은 새 목록. */
export function catMix<T>(dice: CatDice, list: readonly T[]): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(dice() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** e 의 -x 제곱. 급수로 셈한다(Math.exp 의 끝자리에 기대지 않게). x 는 0~20 에서 쓴다. */
export function catFade(x: number): number {
  let halves = 0, y = x;
  while (y > 0.5) { y /= 2; halves++; }
  let sum = 1, term = 1;
  for (let i = 1; i <= 12; i++) { term *= -y / i; sum += term; }
  for (; halves > 0; halves--) sum *= sum;
  return sum;
}

/** 평균이 mean 인 때의 횟수 하나(포아송). most 에서 멈춘다. */
export function catCount(dice: CatDice, mean: number, most: number): number {
  const u = dice();
  let count = 0, odds = catFade(mean), sum = odds;
  while (u > sum && count < most) { count++; odds *= mean / count; sum += odds; }
  return count;
}

export const catFar = (ax: number, az: number, bx: number, bz: number): number => Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
export const catClamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));
export const catLerp = (a: number, b: number, k: number): number => a + (b - a) * k;
export const catSoft = (k: number): number => k * k * (3 - 2 * k);
/** 0 에서 1 사이에서 한 번 솟았다 내려오는 모양(가운데가 1). */
export const catHop = (k: number): number => 4 * k * (1 - k);
