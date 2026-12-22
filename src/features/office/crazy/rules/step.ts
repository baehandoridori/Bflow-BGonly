/** 한 틱(1/60초). match 를 그 자리에서 고치고 이번 틱에 일어난 일을 돌려준다. */
import type { CrazyEvent, CrazyInput, CrazyMatch } from './types.ts';
import { settlePasses, walkCrazy } from './walk.ts';

const REST: CrazyInput = { dir: 0, alt: 0, drop: false, toss: false, use: false };

export function stepCrazy(match: CrazyMatch, inputs: readonly CrazyInput[]): CrazyEvent[] {
  const events: CrazyEvent[] = [];
  match.tick++;
  for (const p of match.players) {
    const input = inputs[p.seat] ?? REST;
    if (p.state !== 'out') walkCrazy(match, p, input, events);
    p.held = { ...input };
  }
  settlePasses(match);
  return events;
}
