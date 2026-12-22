/**
 * 바닥 위의 풍선: 차이면 막힐 때까지 구르고, 벨트에 실려 가고, 변기로 내려간다. 풍선은 늘 칸 하나에 있고(줄기 · 막힘은 칸으로 셈한다) 화면만
 * 그 사이를 이어 그린다. 사람이 실려 가는 것은 walk.ts 에 있다.
 */
import { CRAZY_MAPS, nextToilet } from './maps.ts';
import { CRAZY_FIXED } from './tune.ts';
import { BLOCK, CRAZY_STEP, CRAZY_W, FLOOR, beltOf, cellOf, inCrazy } from './types.ts';
import type { CrazyBalloon, CrazyEvent, CrazyMatch } from './types.ts';
import { bodiesOn } from './walk.ts';

export type Roller = Pick<CrazyBalloon, 'x' | 'z' | 'roll' | 'hop' | 'flushed'>;

/** 풍선이 굴러다니는 판. crowd 는 그 칸에 사람의 몸이 걸쳐 있는지. */
export interface CrazyGround {
  floor: readonly number[];
  toilets: readonly number[];
  blocks: readonly number[];
  balloons: readonly { x: number; z: number }[];
  crowd(x: number, z: number): boolean;
}

/** 그 바닥에 막 놓인 풍선이 처음 움직이기까지의 틱. 벨트에서는 칸 가운데에서 떠나므로 반 칸만큼이다. */
export const restOf = (floor: number): number => (floor === FLOOR.toilet ? CRAZY_FIXED.gulp : CRAZY_FIXED.belt / 2);

/** 그 자리에서 저절로 움직이는 풍선인지. */
export const restless = (ground: Pick<CrazyGround, 'floor'>, b: Roller): boolean => {
  const floor = ground.floor[cellOf(b.x, b.z)];
  return b.roll !== 0 || beltOf(floor) !== 0 || (floor === FLOOR.toilet && !b.flushed);
};

/** 때가 된 풍선을 한 칸 옮긴다. 옮겼으면 참. 연습 상대의 예보와 화면도 이 셈을 쓴다. */
export function hopBalloon(ground: CrazyGround, b: Roller, tick: number): boolean {
  if (tick < b.hop || !restless(ground, b)) return false;
  const { floor, toilets, blocks, balloons } = ground, cell = cellOf(b.x, b.z), taken = (x: number, z: number) => balloons.some((o) => o.x === x && o.z === z);
  if (b.roll === 0 && floor[cell] === FLOOR.toilet) {
    const to = nextToilet(toilets, cell), x = to % CRAZY_W, z = Math.floor(to / CRAZY_W);
    if (blocks[to] !== BLOCK.none || taken(x, z)) return false;
    Object.assign(b, { x, z, flushed: true });
    return true;
  }
  const [sx, sz] = CRAZY_STEP[b.roll || beltOf(floor[cell])], x = b.x + sx, z = b.z + sz;
  if (!inCrazy(x, z) || blocks[cellOf(x, z)] !== BLOCK.none || taken(x, z) || ground.crowd(x, z)) {
    if (b.roll !== 0) { b.roll = 0; b.hop = tick + restOf(floor[cell]); }
    return false;
  }
  b.x = x; b.z = z;
  // 구르다가 변기를 만나면 빠진다.
  if (floor[cellOf(x, z)] === FLOOR.toilet && !b.flushed) { b.roll = 0; b.hop = tick + CRAZY_FIXED.gulp; }
  else b.hop = tick + (b.roll !== 0 ? CRAZY_FIXED.kick : CRAZY_FIXED.belt);
  return true;
}

export const groundOf = (match: CrazyMatch): CrazyGround => {
  const { floor, toilets } = CRAZY_MAPS[match.map];
  return { floor, toilets, blocks: match.blocks, balloons: match.balloons, crowd: (x, z) => bodiesOn(match, x, z) !== 0 };
};

/** 거기에 지금 놓은 풍선이 그만큼의 틱 뒤에 있을 칸. 사람은 비켜설 것으로 친다. */
export function driftOf(match: CrazyMatch, cell: number, ticks: number): number {
  const ground = { ...groundOf(match), crowd: () => false }, b: Roller = { x: cell % CRAZY_W, z: Math.floor(cell / CRAZY_W), roll: 0, hop: restOf(ground.floor[cell]) };
  while (b.hop < ticks && hopBalloon(ground, b, b.hop)) { /* 한 칸 더 */ }
  return cellOf(b.x, b.z);
}

export function rollBalloons(match: CrazyMatch, events: CrazyEvent[]): void {
  const ground = groundOf(match);
  for (const b of match.balloons) {
    const { x, z } = b, down = b.roll === 0 && ground.floor[cellOf(x, z)] === FLOOR.toilet;
    if (!hopBalloon(ground, b, match.tick)) continue;
    b.pass = bodiesOn(match, b.x, b.z);
    if (down) events.push({ t: 'gulp', id: b.id, x, z, toX: b.x, toZ: b.z });
  }
}
