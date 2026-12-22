/** 아이템을 먹었을 때 생기는 일. */
import { drawCrazy } from './create.ts';
import { catchCurse } from './tricks.ts';
import { CRAZY_FIXED } from './tune.ts';
import { ITEM } from './types.ts';
import type { CrazyCurse, CrazyEvent, CrazyMatch, CrazyPlayer } from './types.ts';

/** 한 번 먹으면 계속 지니는 것. */
const KEPT: readonly number[] = [ITEM.beaker, ITEM.potato, ITEM.slipper, ITEM.boot, ITEM.glove, ITEM.chili];

/** 몸에 밴 아이템(taken)에서 길이 · 풍선 수 · 속도 · 신발 · 장갑을 다시 셈한다. */
export function powers(p: CrazyPlayer): void {
  const count = (item: number): number => p.taken.filter((one) => one === item).length;
  p.reach = count(ITEM.chili) > 0 ? CRAZY_FIXED.maxReach : Math.min(CRAZY_FIXED.maxReach, CRAZY_FIXED.reach + count(ITEM.beaker));
  p.cap = Math.min(CRAZY_FIXED.maxCap, CRAZY_FIXED.cap + count(ITEM.potato));
  p.slippers = Math.min(CRAZY_FIXED.maxSlippers, count(ITEM.slipper));
  p.boot = count(ITEM.boot) > 0;
  p.glove = count(ITEM.glove) > 0;
}

/** 손이 가득 찼거나 비상용이 이미 있으면 주워도 버린다(남이 못 줍게는 된다). */
export function take(match: CrazyMatch, p: CrazyPlayer, item: number, events: CrazyEvent[]): void {
  if (KEPT.includes(item)) { p.taken.push(item); powers(p); }
  else if (item === ITEM.poop || item === ITEM.banana) { if (p.hand.length < CRAZY_FIXED.maxHand) p.hand.push(item); }
  else if (item === ITEM.cola) p.colaUntil = match.tick + CRAZY_FIXED.cola;
  else if (item === ITEM.egg) catchCurse(match, p, (1 + Math.floor(drawCrazy(match) * 3)) as CrazyCurse, -1, events);
  else if (item === ITEM.pharmacy) { if (p.kit === 'none') p.kit = drawCrazy(match) < 0.5 ? 'spray' : 'mask'; }
  else if (item === ITEM.hush) p.hush += CRAZY_FIXED.hush;
  else p.ride = item === ITEM.pirate || p.ride === 2 ? 2 : 1;
}
