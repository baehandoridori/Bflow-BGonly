/** 응가: 겨누기 · 던지기 · 떨어지기. 화면의 표시와 실제로 떨어질 자리가 같은 셈(poopAim)에서 나온다(설계 §5.6). */
import { CRAZY_FIXED } from './tune.ts';
import { BLOCK, CRAZY_H, CRAZY_STEP, CRAZY_TPS, CRAZY_W, ITEM, cellOf } from './types.ts';
import type { CrazyEvent, CrazyInput, CrazyMatch, CrazyPlayer } from './types.ts';
import { bodiesOn } from './walk.ts';

interface Spot { x: number; z: number }

/**
 * 겨눈 칸이 비었으면 그 칸, 막혔으면(블록 · 풍선) 가까운 빈 칸. 거리가 같으면 던지는 줄 위의 것을, 그 가운데 먼 것(벽 너머)을 먼저 고르고,
 * 던지는 사람이 선 칸은 다른 빈 칸이 하나도 없을 때만 고른다.
 */
export function landing(blocks: readonly number[], balloons: readonly Spot[], target: Spot, from: Spot): Spot {
  let best = { ...from }, score = Infinity;
  for (let z = 0; z < CRAZY_H; z++) {
    for (let x = 0; x < CRAZY_W; x++) {
      if ((x === from.x && z === from.z) || blocks[cellOf(x, z)] !== BLOCK.none || balloons.some((b) => b.x === x && b.z === z)) continue;
      const far = (x - from.x) ** 2 + (z - from.z) ** 2, line = x === from.x || z === from.z ? 0 : 1;
      const cost = ((x - target.x) ** 2 + (z - target.z) ** 2) * 1000 + line * 500 - far;
      if (cost < score) { score = cost; best = { x, z }; }
    }
  }
  return best;
}

/** 지금 겨누고 있는 자리. 겨누지 않으면 null. */
export function poopAim(match: CrazyMatch, seat: number): Spot | null {
  const p = match.players[seat];
  if (p.aim === 0) return null;
  const far = Math.min(CRAZY_FIXED.aimFar, 1 + Math.floor((p.aim - 1) / CRAZY_FIXED.aimStep)), [sx, sz] = CRAZY_STEP[p.face];
  const from = { x: Math.round(p.x), z: Math.round(p.z) };
  const target = { x: Math.min(CRAZY_W - 1, Math.max(0, from.x + sx * far)), z: Math.min(CRAZY_H - 1, Math.max(0, from.z + sz * far)) };
  return landing(match.blocks, match.balloons, target, from);
}

/** 응가를 던질 수 있게 되기까지 남은 틱. 0 이면 던질 수 있다. */
export function poopWait(match: CrazyMatch): number {
  return Math.max(0, Math.ceil(match.tune.poopFrom * CRAZY_TPS) - match.tick);
}

/** 응가 키: 막 누르면 겨누기 시작하고, 누르는 동안 멀어지고, 떼면 던진다. */
export function handlePoop(match: CrazyMatch, p: CrazyPlayer, input: CrazyInput, events: CrazyEvent[]): void {
  if (input.toss) {
    if (p.aim > 0) p.aim++;
    else if (!p.held.toss && p.poops > 0 && poopWait(match) === 0) p.aim = 1;
    return;
  }
  const spot = poopAim(match, p.seat);
  if (!spot) return;
  p.aim = 0;
  p.poops--;
  const fromX = Math.round(p.x), fromZ = Math.round(p.z);
  match.tosses.push({ id: match.nextId++, owner: p.seat, fromX, fromZ, ...spot, from: match.tick, at: match.tick + CRAZY_FIXED.flight });
  events.push({ t: 'toss', seat: p.seat, fromX, fromZ, ...spot });
}

/** 줄기를 맞은 응가가 부서지는지. 가스가 걷히기 전(부글거리는 동안에도)에는 풍선 두 개를 맞아야 하고(한꺼번에 둘도 된다), 굳은 뒤에는 하나면 된다. */
export function poopBreaks(poop: { until: number; cracked: boolean }, strikes: number, tick: number): boolean {
  return tick >= poop.until || strikes + (poop.cracked ? 1 : 0) >= 2;
}

/** at 에 떨어진 응가가 냄새를 풍기기 시작하는 때 · 번지는 데 걸리는 틱 · 걷히는 때. 지금의 조절판으로 정한다. */
export function stewOf(match: CrazyMatch, at: number): { stink: number; spread: number; until: number } {
  const { poopStew, poopCreep, poopGas } = match.tune, stink = at + Math.round(poopStew * CRAZY_TPS);
  return { stink, spread: Math.round(poopCreep * CRAZY_TPS), until: stink + Math.round(poopGas * CRAZY_TPS) };
}

/** 날아가던 응가가 떨어져 블록이 된다. 그사이에 자리가 막혔으면 가까운 빈 칸에 떨어지고, 밑에 있던 아이템은 깔려 사라진다. */
export function landPoops(match: CrazyMatch, events: CrazyEvent[]): void {
  for (const toss of match.tosses.filter((t) => match.tick >= t.at)) {
    const { x, z } = landing(match.blocks, match.balloons, toss, { x: toss.fromX, z: toss.fromZ }), cell = cellOf(x, z);
    match.blocks[cell] = BLOCK.poop;
    match.items[cell] = ITEM.none;
    match.poops.push({ id: match.nextId++, owner: toss.owner, x, z, from: match.tick, ...stewOf(match, match.tick), cracked: false, pass: bodiesOn(match, x, z) });
    events.push({ t: 'splat', seat: toss.owner, x, z });
  }
  match.tosses = match.tosses.filter((t) => match.tick < t.at);
}
