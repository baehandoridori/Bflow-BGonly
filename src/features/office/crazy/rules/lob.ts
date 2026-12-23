/** 고무장갑: 발밑의 내 풍선을 집어 던진다. 나는 동안에도 때는 흐르고, 이미 지났으면 떨어지면서 터진다. */
import { restOf } from './floor.ts';
import { CRAZY_MAPS } from './maps.ts';
import { landing, throwSpot } from './poop.ts';
import { CRAZY_FIXED } from './tune.ts';
import { cellOf } from './types.ts';
import type { CrazyBalloon, CrazyEvent, CrazyMatch, CrazyPlayer } from './types.ts';
import { bodiesOn } from './walk.ts';

/** 그 사람이 놓아 둔 풍선의 수. 날아가는 것도 센다. */
export const balloonsOf = (match: CrazyMatch, seat: number): number =>
  match.balloons.filter((b) => b.owner === seat).length + match.lobs.filter(({ ball }) => ball.owner === seat).length;

/** 보고 있는 쪽으로 던진다. 떨어질 빈 칸이 하나도 없으면 던지지 않는다. */
export function lob(match: CrazyMatch, p: CrazyPlayer, ball: CrazyBalloon, events: CrazyEvent[]): boolean {
  const { x: fromX, z: fromZ } = ball, to = throwSpot(match, { x: fromX, z: fromZ }, p.face, CRAZY_FIXED.lobFar);
  if (to.x === fromX && to.z === fromZ) return false;
  match.balloons = match.balloons.filter((b) => b !== ball);
  match.lobs.push({ ball, ...to, from: match.tick, at: match.tick + CRAZY_FIXED.lob });
  events.push({ t: 'lob', seat: p.seat, id: ball.id, fromX, fromZ, ...to });
  return true;
}

/** 때가 된 것이 떨어진다. 그사이에 자리가 막혔으면 가까운 빈 칸에 떨어진다. */
export function landLobs(match: CrazyMatch, events: CrazyEvent[]): void {
  for (const { ball, x, z } of match.lobs.filter((one) => match.tick >= one.at)) {
    const to = landing(match.blocks, match.balloons, { x, z }, { x: ball.x, z: ball.z });
    Object.assign(ball, to, { roll: 0, hop: match.tick + restOf(CRAZY_MAPS[match.map].floor[cellOf(to.x, to.z)]), pass: bodiesOn(match, to.x, to.z) });
    match.balloons.push(ball);
    events.push({ t: 'land', seat: ball.owner, id: ball.id, ...to });
  }
  match.lobs = match.lobs.filter((one) => match.tick < one.at);
}
