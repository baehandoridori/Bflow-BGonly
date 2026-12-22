/** 한 틱(1/60초). match 를 그 자리에서 고치고 이번 틱에 일어난 일을 돌려준다. */
import { blastArms, eachArmCell } from './blast.ts';
import type { CrazyBlast } from './blast.ts';
import { drawCrazy } from './create.ts';
import { gasAt, gasNow } from './gas.ts';
import { CRAZY_FIXED, CRAZY_ITEM_WEIGHTS } from './tune.ts';
import { BLOCK, CRAZY_TPS, CRAZY_W, GAS, ITEM, cellOf } from './types.ts';
import type { CrazyBalloon, CrazyEvent, CrazyInput, CrazyMatch, CrazyPlayer } from './types.ts';
import { bodiesOn, overlapsCell, settlePasses, walkCrazy } from './walk.ts';

const REST: CrazyInput = { dir: 0, alt: 0, drop: false, toss: false, use: false };
const ticks = (seconds: number): number => Math.round(seconds * CRAZY_TPS);
/** 닿기: 몸 가운데에서 이만큼 안쪽까지 방귀여야 갇히고(스쳐서는 갇히지 않는다), 이만큼 가까우면 갇힌 사람에게 닿은 것이다. */
const GRAZE = 0.12;
const TOUCH = 0.6;

export function stepCrazy(match: CrazyMatch, inputs: readonly CrazyInput[]): CrazyEvent[] {
  const events: CrazyEvent[] = [];
  match.tick++;
  match.jets = match.jets.filter((jet) => match.tick < jet.until);
  for (const p of match.players) {
    const input = inputs[p.seat] ?? REST;
    if (p.state === 'on' && input.drop && !p.held.drop) p.want = CRAZY_FIXED.want;
    if (p.state === 'caught' && p.kit === 'spray' && input.use && !p.held.use) {
      p.kit = 'none';
      release(match, p, match.tune.saved);
      events.push({ t: 'spray', seat: p.seat });
    }
    if (p.state !== 'out') walkCrazy(match, p, input, events);
    p.held = { ...input };
  }
  for (const p of match.players) if (p.state === 'on') { pick(match, p, events); drop(match, p, events); }
  settlePasses(match);
  burst(match, events);
  if (!match.over) {
    trap(match, events);
    touch(match, events);
    for (const p of match.players) if (p.state === 'caught' && match.tick >= p.popAt) lose(match, p, -1, events);
    judge(match, events);
  }
  return events;
}

// ── 풍선 놓기 · 줍기 ──────────────────────────────────────────────────────────

/** 누른 것을 잠깐 기억해 두었다가 놓을 수 있게 되는 순간 놓는다. */
function drop(match: CrazyMatch, p: CrazyPlayer, events: CrazyEvent[]): void {
  if (p.want === 0) return;
  p.want--;
  const x = Math.round(p.x), z = Math.round(p.z);
  if (match.blocks[cellOf(x, z)] !== BLOCK.none || match.balloons.some((b) => b.x === x && b.z === z)) return;
  if (match.balloons.filter((b) => b.owner === p.seat).length >= p.cap) return;
  p.want = 0;
  match.balloons.push({
    id: match.nextId++, owner: p.seat, x, z, from: match.tick, at: match.tick + ticks(match.tune.fuse), reach: p.reach, pass: bodiesOn(match, x, z),
  });
  events.push({ t: 'drop', seat: p.seat, x, z });
}

function pick(match: CrazyMatch, p: CrazyPlayer, events: CrazyEvent[]): void {
  const x = Math.round(p.x), z = Math.round(p.z), cell = cellOf(x, z), item = match.items[cell];
  if (item === ITEM.none) return;
  match.items[cell] = ITEM.none;
  p.taken.push(item);
  if (item === ITEM.beaker) p.reach = Math.min(CRAZY_FIXED.maxReach, p.reach + 1);
  else if (item === ITEM.potato) p.cap = Math.min(CRAZY_FIXED.maxCap, p.cap + 1);
  else if (item === ITEM.slipper) p.slippers = Math.min(CRAZY_FIXED.maxSlippers, p.slippers + 1);
  else if (item === ITEM.poop) p.poops = Math.min(CRAZY_FIXED.maxPoops, p.poops + 1);
  else p.ride = item === ITEM.pirate ? 2 : 1;
  events.push({ t: 'pick', seat: p.seat, x, z, item });
}

// ── 터지기 ────────────────────────────────────────────────────────────────────

/**
 * 이번 틱에 터질 풍선을 연쇄까지 모두 찾아 한꺼번에 터뜨린다. 줄기는 모두 이 틱의 처음 블록으로 셈한 뒤에 부순다 — 한 상자를
 * 두 줄기가 같이 때려도 하나만 부서지고, 부서진 자리로 다른 줄기가 새지 않는다.
 */
function burst(match: CrazyMatch, events: CrazyEvent[]): void {
  const gas = gasNow(match);
  const queue = match.balloons.filter((b) => b.at <= match.tick || gas[cellOf(b.x, b.z)] === GAS.jet);
  if (queue.length === 0) return;
  const going = new Set<CrazyBalloon>(queue), burnt = new Set<number>(), hits = new Map<number, number>();
  const blasts: { balloon: CrazyBalloon; blast: CrazyBlast }[] = [];
  for (const balloon of queue) {
    const blast = blastArms(match.blocks, balloon.x, balloon.z, balloon.reach);
    blasts.push({ balloon, blast });
    for (const cell of blast.hits) hits.set(cell, (hits.get(cell) ?? 0) + 1);
    eachArmCell(balloon.x, balloon.z, blast.arms, (cell) => {
      burnt.add(cell);
      for (const other of match.balloons) if (cellOf(other.x, other.z) === cell && !going.has(other)) { going.add(other); queue.push(other); }
    });
  }
  match.balloons = match.balloons.filter((b) => !going.has(b));
  for (const { balloon, blast } of blasts) {
    match.jets.push({
      id: match.nextId++, owner: balloon.owner, x: balloon.x, z: balloon.z, arms: blast.arms, from: match.tick, until: match.tick + ticks(match.tune.jet),
    });
    events.push({ t: 'boom', seat: balloon.owner, x: balloon.x, z: balloon.z, reach: balloon.reach, arms: blast.arms });
  }
  for (const cell of [...burnt].sort((a, b) => a - b)) {
    if (match.items[cell] === ITEM.none) continue;
    events.push({ t: 'burn', x: cell % CRAZY_W, z: Math.floor(cell / CRAZY_W), item: match.items[cell] });
    match.items[cell] = ITEM.none;
  }
  for (const cell of [...hits.keys()].sort((a, b) => a - b)) smash(match, cell, events);
}

/** 부서지는 블록 하나를 부수고 아이템을 뽑는다. */
function smash(match: CrazyMatch, cell: number, events: CrazyEvent[]): void {
  const kind = match.blocks[cell];
  match.blocks[cell] = BLOCK.none;
  match.items[cell] = drawCrazy(match) < match.tune.itemChance ? drawItem(match) : ITEM.none;
  events.push({ t: 'break', x: cell % CRAZY_W, z: Math.floor(cell / CRAZY_W), block: kind, item: match.items[cell] });
}

function drawItem(match: CrazyMatch): number {
  let left = drawCrazy(match) * CRAZY_ITEM_WEIGHTS.reduce((sum, w) => sum + w, 0);
  for (let item = 1; item < CRAZY_ITEM_WEIGHTS.length; item++) {
    left -= CRAZY_ITEM_WEIGHTS[item];
    if (left < 0) return item;
  }
  return ITEM.beaker;
}

// ── 갇힘 · 구출 · 터짐 ─────────────────────────────────────────────────────────

/** 몸이 방귀 안에 있는지: 가운데 둘레의 네 점이 모두 위험한 칸이어야 한다. */
function soaked(gas: Uint8Array, p: CrazyPlayer): boolean {
  for (const dx of [-GRAZE, GRAZE]) {
    for (const dz of [-GRAZE, GRAZE]) if (gas[cellOf(Math.round(p.x + dx), Math.round(p.z + dz))] === GAS.none) return false;
  }
  return true;
}

/** 방귀에 닿은 사람: 탈것이 먼저 대신하고, 그다음 마스크, 아니면 갇힌다. */
function trap(match: CrazyMatch, events: CrazyEvent[]): void {
  const gas = gasNow(match);
  for (const p of match.players) {
    if (p.state !== 'on' || match.tick < p.safeUntil || !soaked(gas, p)) continue;
    if (p.ride !== 0) {
      events.push({ t: 'ride-off', seat: p.seat, ride: p.ride });
      p.ride = 0;
      p.safeUntil = match.tick + ticks(match.tune.lost);
      continue;
    }
    if (p.kit === 'mask') {
      events.push({ t: 'mask', seat: p.seat });
      p.kit = 'none';
      p.safeUntil = match.tick + ticks(match.tune.lost);
      continue;
    }
    const hit = gasAt(match, cellOf(Math.round(p.x), Math.round(p.z)), p.seat), by = hit?.owner ?? -1;
    Object.assign(p, { state: 'caught', caughtAt: match.tick, popAt: match.tick + ticks(match.tune.trap), want: 0, aim: 0, push: 0 });
    if (by === p.seat) p.tally.self++;
    else if (by >= 0 && match.players[by].team !== p.team) match.players[by].tally.caught++;
    events.push({ t: 'caught', seat: p.seat, by, gas: hit?.kind ?? GAS.none });
  }
}

function release(match: CrazyMatch, p: CrazyPlayer, safe: number): void {
  p.state = 'on';
  p.safeUntil = match.tick + ticks(safe);
}

/** 갇힌 사람에게 닿기: 우리 팀이면 살리고 적이면 터뜨린다. 같은 순간이면 구출이 먼저다. */
function touch(match: CrazyMatch, events: CrazyEvent[]): void {
  const free = match.players.filter((p) => p.state === 'on');
  for (const p of match.players) {
    if (p.state !== 'caught' || match.tick - p.caughtAt < CRAZY_FIXED.grace) continue;
    const near = free.filter((q) => overlapsCell(q, p.x, p.z, TOUCH));
    const friend = near.find((q) => q.team === p.team);
    if (friend) {
      release(match, p, match.tune.saved);
      friend.tally.saved++;
      events.push({ t: 'saved', seat: p.seat, by: friend.seat });
    } else if (near.length > 0) lose(match, p, near[0].seat, events);
  }
}

/** 터져서 진다. 먹었던 아이템 몇 개가 빈 칸에 흩어진다. */
function lose(match: CrazyMatch, p: CrazyPlayer, by: number, events: CrazyEvent[]): void {
  p.state = 'out';
  p.outAt = match.tick;
  p.ride = 0;
  events.push({ t: 'popped', seat: p.seat, by });
  const gas = gasNow(match), taken = [...p.taken], cells: number[] = [];
  const empty = match.blocks.flatMap((kind, cell) => {
    const x = cell % CRAZY_W, z = Math.floor(cell / CRAZY_W);
    return kind === BLOCK.none && match.items[cell] === ITEM.none && gas[cell] === GAS.none && bodiesOn(match, x, z) === 0
      && !match.balloons.some((b) => b.x === x && b.z === z) ? [cell] : [];
  });
  const take = <T>(list: T[]): T => list.splice(Math.floor(drawCrazy(match) * list.length), 1)[0];
  for (let i = 0; i < CRAZY_FIXED.scatter && taken.length > 0 && empty.length > 0; i++) {
    const cell = take(empty);
    match.items[cell] = take(taken);
    cells.push(cell);
  }
  if (cells.length > 0) events.push({ t: 'scatter', seat: p.seat, cells });
}

/** 한 편만 남았으면 끝이다. 마지막 편들이 같은 순간에 터졌으면 적을 더 많이 가둔 쪽이 이긴다. */
function judge(match: CrazyMatch, events: CrazyEvent[]): void {
  const alive = new Set(match.players.filter((p) => p.state !== 'out').map((p) => p.team));
  if (alive.size > 1) return;
  let winner = alive.size === 1 ? [...alive][0] : -1;
  if (alive.size === 0) {
    const last = [...new Set(match.players.filter((p) => p.outAt === match.tick).map((p) => p.team))];
    const score = last.map((team) => match.players.reduce((sum, p) => sum + (p.team === team ? p.tally.caught : 0), 0));
    const best = Math.max(...score);
    if (score.filter((n) => n === best).length === 1) winner = last[score.indexOf(best)];
  }
  match.over = { at: match.tick, winner };
  events.push({ t: 'over', winner });
}
