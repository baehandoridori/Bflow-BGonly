/** 갇힘 · 구출 · 손대서 터뜨리기. */
import { closeTick, gasAt, gasNow } from './gas.ts';
import { lose } from './lives.ts';
import { CRAZY_FIXED } from './tune.ts';
import { CRAZY_TPS, GAS, cellOf } from './types.ts';
import type { CrazyEvent, CrazyMatch, CrazyPlayer } from './types.ts';
import { overlapsCell } from './walk.ts';

const ticks = (seconds: number): number => Math.round(seconds * CRAZY_TPS);
/** 닿기: 몸 가운데에서 이만큼 안쪽까지 방귀여야 갇히고(스쳐서는 갇히지 않는다), 이만큼 가까우면 갇힌 사람에게 닿은 것이다. */
const GRAZE = 0.12;
const TOUCH = 0.6;

/** 몸이 방귀 안에 있는지: 가운데 둘레의 네 점이 모두 위험한 칸이어야 한다. */
function soaked(gas: Uint8Array, p: CrazyPlayer): boolean {
  for (const dx of [-GRAZE, GRAZE]) {
    for (const dz of [-GRAZE, GRAZE]) if (gas[cellOf(Math.round(p.x + dx), Math.round(p.z + dz))] === GAS.none) return false;
  }
  return true;
}

/** 방귀를 뒤집어썼다: 탈것이 먼저 대신하고, 그다음 마스크, 아니면 갇힌다. by 는 뀐 사람의 자리(-1 이면 아무도 아님). */
export function strike(match: CrazyMatch, p: CrazyPlayer, by: number, gas: number, events: CrazyEvent[]): void {
  if (match.tick < p.safeUntil) return;
  if (p.ride !== 0) {
    events.push({ t: 'ride-off', seat: p.seat, ride: p.ride });
    p.ride = 0;
    p.safeUntil = match.tick + ticks(match.tune.lost);
    return;
  }
  if (p.kit === 'mask') {
    events.push({ t: 'mask', seat: p.seat });
    p.kit = 'none';
    p.safeUntil = match.tick + ticks(match.tune.lost);
    return;
  }
  Object.assign(p, { state: 'caught', caughtAt: match.tick, caughtBy: by, popAt: match.tick + ticks(match.tune.trap), want: 0, aim: 0, push: 0, slide: 0, sandeUntil: 0 });
  if (by === p.seat) p.tally.self++;
  else if (by >= 0 && match.players[by].team !== p.team) match.players[by].tally.caught++;
  events.push({ t: 'caught', seat: p.seat, by, gas });
}

/** 방귀 안에 있는 사람들. */
export function trap(match: CrazyMatch, events: CrazyEvent[]): void {
  const gas = gasNow(match);
  for (const p of match.players) {
    if (p.state !== 'on' || match.tick < p.safeUntil || !soaked(gas, p)) continue;
    const hit = gasAt(match, cellOf(Math.round(p.x), Math.round(p.z)), p.seat);
    strike(match, p, hit?.owner ?? -1, hit?.kind ?? GAS.none, events);
  }
}

/** 방울에서 나온다. 그 뒤 safe 초 동안은 갇히지 않는다. */
export function release(match: CrazyMatch, p: CrazyPlayer, safe: number): void {
  p.state = 'on';
  p.safeUntil = match.tick + ticks(safe);
}

/** 갇힌 사람에게 닿기: 우리 팀이면 살리고 적이면 터뜨린다. 같은 순간이면 구출이 먼저다. */
export function touch(match: CrazyMatch, events: CrazyEvent[]): void {
  const free = match.players.filter((p) => p.state === 'on');
  for (const p of match.players) {
    if (p.state !== 'caught' || match.tick - p.caughtAt < CRAZY_FIXED.grace) continue;
    const near = free.filter((q) => overlapsCell(q, p.x, p.z, TOUCH));
    const friend = near.find((q) => q.team === p.team), foe = near.find((q) => q.team !== p.team);
    // 조여 온 방귀 속에서는 구할 수 없다 — 그러지 않으면 둘이 붙어 서서 서로 구하며 끝없이 버틴다.
    if (friend && (!match.closing || match.tick < closeTick(match, Math.round(p.x), Math.round(p.z)))) {
      release(match, p, match.tune.saved);
      friend.tally.saved++;
      events.push({ t: 'saved', seat: p.seat, by: friend.seat });
    } else if (foe) lose(match, p, foe.seat, events);
  }
}
