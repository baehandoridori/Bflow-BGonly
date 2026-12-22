/**
 * 지금 어느 칸이 위험한지. 갇히는 판정과 화면의 유체가 이 한 곳을 함께 읽는다 — 보이는 것과 판정이 어긋나지 않게(설계 §9).
 */
import { eachArmCell } from './blast.ts';
import { CRAZY_CELLS, GAS } from './types.ts';
import type { CrazyMatch } from './types.ts';

/** 지금 방귀가 있는 칸을 모두 돈다. owner 는 뀐 사람의 자리(-1 이면 아무도 아님), from 은 그 방귀가 나온 틱. */
export function eachGas(match: CrazyMatch, visit: (cell: number, kind: number, owner: number, from: number) => void): void {
  for (const jet of match.jets) eachArmCell(jet.x, jet.z, jet.arms, (cell) => visit(cell, GAS.jet, jet.owner, jet.from));
}

/** 칸마다 지금의 방귀. */
export function gasNow(match: CrazyMatch): Uint8Array {
  const out = new Uint8Array(CRAZY_CELLS);
  eachGas(match, (cell, kind) => { out[cell] = kind; });
  return out;
}
