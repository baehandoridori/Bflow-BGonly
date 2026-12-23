/** 블록이 부서지는 일. 줄기 · 조여 오는 방귀 · 거대 명훈카와의 엉덩이가 함께 쓴다. */
import { BLOCK, CRAZY_W } from './types.ts';
import type { CrazyEvent, CrazyMatch } from './types.ts';

/** 방귀에 부서지는 블록인지. 막힌 것과 거대 명훈카와의 몸은 아니다. */
export const breakable = (kind: number): boolean => kind === BLOCK.box || kind === BLOCK.drawer || kind === BLOCK.poop;

/** 블록 하나를 부수고 그 자리에 item 을 놓는다. 응가라면 남은 가스도 바로 걷힌다. */
export function smash(match: CrazyMatch, cell: number, item: number, events: CrazyEvent[]): void {
  const x = cell % CRAZY_W, z = Math.floor(cell / CRAZY_W), block = match.blocks[cell];
  match.blocks[cell] = BLOCK.none;
  match.items[cell] = item;
  if (block === BLOCK.poop) match.poops = match.poops.filter((poop) => poop.x !== x || poop.z !== z);
  events.push({ t: 'break', x, z, block, item });
}
