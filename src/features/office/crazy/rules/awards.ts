/** 판 끝의 웃긴 상(설계 §5.11). 해당하는 사람이 없으면 뽑지 않고, 같은 수면 함께 받는다. */
import type { CrazyMatch, CrazyTally } from './types.ts';

export interface CrazyAward {
  id: 'lull' | 'king' | 'self' | 'saver';
  seats: number[];
  count: number;
}

const KINDS: readonly (readonly [CrazyAward['id'], keyof CrazyTally])[] = [['lull', 'lulls'], ['king', 'caught'], ['self', 'self'], ['saver', 'saved']];

export function crazyAwards(match: CrazyMatch): CrazyAward[] {
  return KINDS.flatMap(([id, key]) => {
    const count = Math.max(...match.players.map((p) => p.tally[key]));
    return count > 0 ? [{ id, seats: match.players.filter((p) => p.tally[key] === count).map((p) => p.seat), count }] : [];
  });
}
