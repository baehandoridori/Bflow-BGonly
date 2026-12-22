/** 아이템을 뽑고, 먹었을 때 생기는 일. */
import { drawCrazy } from './create.ts';
import { catchCurse } from './tricks.ts';
import { CRAZY_FIXED, CRAZY_ITEM_WEIGHTS } from './tune.ts';
import { ITEM } from './types.ts';
import type { CrazyCurse, CrazyEvent, CrazyMatch, CrazyPlayer } from './types.ts';

/** 한 번 먹으면 계속 지니는 것. */
const KEPT: readonly number[] = [ITEM.beaker, ITEM.potato, ITEM.slipper, ITEM.boot, ITEM.glove, ITEM.chili];

/** 손에 들고 있다가 쓰는 것. */
export const HELD: readonly number[] = [ITEM.poop, ITEM.banana];

/** 상자에서 나올 아이템 하나를 뽑는다. */
export function drawItem(match: CrazyMatch): number {
  let left = drawCrazy(match) * CRAZY_ITEM_WEIGHTS.reduce((sum, w) => sum + w, 0);
  for (let item = 1; item < CRAZY_ITEM_WEIGHTS.length; item++) {
    left -= CRAZY_ITEM_WEIGHTS[item];
    if (left < 0) return item;
  }
  return ITEM.beaker;
}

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
  else if (HELD.includes(item)) { if (p.hand.length < CRAZY_FIXED.maxHand) p.hand.push(item); }
  else if (item === ITEM.cola) p.colaUntil = match.tick + CRAZY_FIXED.cola;
  else if (item === ITEM.egg) catchCurse(match, p, (1 + Math.floor(drawCrazy(match) * 3)) as CrazyCurse, -1, events);
  else if (item === ITEM.pharmacy) { if (p.kit === 'none') p.kit = drawCrazy(match) < 0.5 ? 'spray' : 'mask'; }
  else if (item === ITEM.hush) p.hush += CRAZY_FIXED.hush;
  else p.ride = item === ITEM.pirate || p.ride === 2 ? 2 : 1;
}
