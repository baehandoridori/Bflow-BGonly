/**
 * 지금 어느 칸이 위험한지. 갇히는 판정과 화면의 유체가 이 한 곳을 함께 읽는다 — 보이는 것과 판정이 어긋나지 않게(설계 §9).
 */
import { eachArmCell } from './blast.ts';
import { CRAZY_FIXED } from './tune.ts';
import { BLOCK, CRAZY_CELLS, CRAZY_H, CRAZY_TPS, CRAZY_W, GAS, cellOf, inCrazy } from './types.ts';
import type { CrazyMatch } from './types.ts';

// ── 조여 오기 ─────────────────────────────────────────────────────────────────

/** 바깥에서 몇 번째 겹인지(0~6). 한가운데 한 칸만 7이다. */
export function closeRing(x: number, z: number): number {
  return x === (CRAZY_W - 1) / 2 && z === (CRAZY_H - 1) / 2 ? 7 : Math.min(x, z, CRAZY_W - 1 - x, CRAZY_H - 1 - z);
}

/** 그 겹에 방귀가 차는 틱. 한가운데는 마지막 겹보다 반 박자 뒤다. 끝난 판은 더 조여 오지 않으므로 끝날 때까지 차지 않은 겹은 Infinity 다. */
export function ringTick(match: CrazyMatch, ring: number): number {
  const { from, gap } = match.closing ?? { from: Math.round(match.tune.closeAt * CRAZY_TPS), gap: Math.round(match.tune.closeGap * CRAZY_TPS) };
  const at = from + Math.round(gap * (ring === 7 ? 6.5 : ring));
  return match.over && at > match.over.at ? Infinity : at;
}

export function closeTick(match: CrazyMatch, x: number, z: number): number {
  return ringTick(match, closeRing(x, z));
}

/** 다음 틱부터 예고하고 2초 뒤에 조여 오게 한다. 이미 조여 오고 있으면 그대로 둔다. */
export function startClosing(match: CrazyMatch): void {
  match.closing ??= { from: match.tick + CRAZY_FIXED.closeWarn + 1, gap: Math.round(match.tune.closeGap * CRAZY_TPS) };
}

/** 조절판의 시각이 되면 예고와 함께 시각을 굳힌다. 판 중간에 지난 시각으로 당겼으면 지금부터 예고한다. */
export function settleClosing(match: CrazyMatch): void {
  if (match.closing || match.tick < ringTick(match, 0) - CRAZY_FIXED.closeWarn) return;
  const from = Math.max(ringTick(match, 0), match.tick + CRAZY_FIXED.closeWarn);
  startClosing(match);
  match.closing!.from = from;
}

// ── 창문 방구 ─────────────────────────────────────────────────────────────────

/** 창문 방구가 뻗을 칸 수: 위에서 아래로, 블록 앞까지. 화면의 예고와 연습 상대의 예보도 같은 셈을 쓴다. */
export function puffReach(blocks: readonly number[], x: number): number {
  let len = 0;
  while (len < CRAZY_FIXED.puffLen && blocks[cellOf(x, len)] === BLOCK.none) len++;
  return len;
}

// ── 지금의 방귀 ───────────────────────────────────────────────────────────────

/** 지금 방귀가 있는 칸을 모두 돈다. owner 는 뀐 사람의 자리(-1 이면 아무도 아님), from 은 그 칸에 방귀가 찬 틱. */
export function eachGas(match: CrazyMatch, visit: (cell: number, kind: number, owner: number, from: number) => void): void {
  const { tick, blocks } = match;
  for (const jet of match.jets) eachArmCell(jet.x, jet.z, jet.arms, (cell) => visit(cell, GAS.jet, jet.owner, jet.from));
  for (const poop of match.poops) {
    if (tick >= poop.until) continue;
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = poop.x + dx, z = poop.z + dz, ring = Math.max(Math.abs(dx), Math.abs(dz)), from = poop.from + (ring * CRAZY_FIXED.spread) / 2;
        // 블록이 있는 칸에는 차지 않는다(떨어진 응가 자신의 칸은 찬다 — 거기 서 있던 사람도 갇힌다).
        if (inCrazy(x, z) && tick >= from && (ring === 0 || blocks[cellOf(x, z)] === BLOCK.none)) visit(cellOf(x, z), GAS.poop, poop.owner, from);
      }
    }
  }
  for (const puff of match.puffs) {
    if (tick < puff.from) continue;
    for (let z = 0; z < puff.len; z++) visit(cellOf(puff.x, z), GAS.puff, puff.owner, puff.from);
  }
  if (match.closing && tick >= match.closing.from) {
    for (let cell = 0; cell < CRAZY_CELLS; cell++) {
      const at = closeTick(match, cell % CRAZY_W, Math.floor(cell / CRAZY_W));
      if (tick >= at && blocks[cell] === BLOCK.none) visit(cell, GAS.close, -1, at);
    }
  }
}

/** 칸마다 지금의 방귀. 겹치면 조여 온 방귀로 친다(그 안에서는 구할 수 없으므로 eachGas 가 맨 나중에 돈다). */
export function gasNow(match: CrazyMatch): Uint8Array {
  const out = new Uint8Array(CRAZY_CELLS);
  eachGas(match, (cell, kind) => { out[cell] = kind; });
  return out;
}

/** 그 칸의 방귀 하나: 가장 늦게 나온 것. 같은 때 나온 것이 여럿이면 남의 것으로 친다(누가 가뒀는지 셀 때). */
export function gasAt(match: CrazyMatch, cell: number, seat: number): { kind: number; owner: number } | null {
  let best: { kind: number; owner: number; from: number } | null = null;
  eachGas(match, (at, kind, owner, from) => {
    if (at === cell && (!best || from > best.from || (from === best.from && best.owner === seat))) best = { kind, owner, from };
  });
  return best;
}
