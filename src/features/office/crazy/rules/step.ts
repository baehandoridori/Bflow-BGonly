/** 한 틱(1/60초). match 를 그 자리에서 고치고 이번 틱에 일어난 일을 돌려준다. */
import { blastArms, eachArmCell } from './blast.ts';
import type { CrazyBlast } from './blast.ts';
import { drawCrazy } from './create.ts';
import { closeRing, closeTick, gasAt, gasNow, ringTick, settleClosing } from './gas.ts';
import { CRAZY_WINDOWS } from './maps.ts';
import { handlePoop, landPoops } from './poop.ts';
import { CRAZY_FIXED, CRAZY_ITEM_WEIGHTS } from './tune.ts';
import { BLOCK, CRAZY_CELLS, CRAZY_TPS, CRAZY_W, GAS, ITEM, cellOf } from './types.ts';
import type { CrazyBalloon, CrazyEvent, CrazyInput, CrazyMatch, CrazyPlayer, CrazyPuff } from './types.ts';
import { bodiesOn, overlapsCell, poopAt, settlePasses, walkCrazy } from './walk.ts';

const REST: CrazyInput = { dir: 0, alt: 0, drop: false, toss: false, use: false };
const ticks = (seconds: number): number => Math.round(seconds * CRAZY_TPS);
/** 닿기: 몸 가운데에서 이만큼 안쪽까지 방귀여야 갇히고(스쳐서는 갇히지 않는다), 이만큼 가까우면 갇힌 사람에게 닿은 것이다. */
const GRAZE = 0.12;
const TOUCH = 0.6;

export function stepCrazy(match: CrazyMatch, inputs: readonly CrazyInput[]): CrazyEvent[] {
  const events: CrazyEvent[] = [];
  match.tick++;
  match.jets = match.jets.filter((jet) => match.tick < jet.until);
  match.puffs = match.puffs.filter((puff) => match.tick < puff.until);
  for (const p of match.players) {
    const input = inputs[p.seat] ?? REST;
    if (p.state === 'on') {
      if (input.drop && !p.held.drop) p.want = CRAZY_FIXED.want;
      handlePoop(match, p, input, events);
    }
    if (p.state === 'caught' && p.kit === 'spray' && input.use && !p.held.use) {
      p.kit = 'none';
      release(match, p, match.tune.saved);
      events.push({ t: 'spray', seat: p.seat });
    }
    if (p.state !== 'out') walkCrazy(match, p, input, events);
    else haunt(match, p, input, events);
    p.held = { ...input };
  }
  for (const p of match.players) if (p.state === 'on') { pick(match, p, events); drop(match, p, events); }
  settlePasses(match);
  landPoops(match, events);
  burst(match, events);
  for (const poop of match.poops) if (match.tick === poop.until) events.push({ t: 'harden', x: poop.x, z: poop.z });
  close(match, events);
  for (const puff of match.puffs) if (match.tick === puff.from) blow(match, puff, events);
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
  for (const cell of [...hits.keys()].sort((a, b) => a - b)) {
    if (match.blocks[cell] !== BLOCK.poop) smash(match, cell, drawCrazy(match) < match.tune.itemChance ? drawItem(match) : ITEM.none, events);
    else strikePoop(match, cell, hits.get(cell)!, events);
  }
}

/** 부서지는 블록 하나를 부순다. 응가라면 남은 가스도 바로 걷힌다. */
function smash(match: CrazyMatch, cell: number, item: number, events: CrazyEvent[]): void {
  const x = cell % CRAZY_W, z = Math.floor(cell / CRAZY_W), block = match.blocks[cell];
  match.blocks[cell] = BLOCK.none;
  match.items[cell] = item;
  if (block === BLOCK.poop) match.poops = match.poops.filter((poop) => poop.x !== x || poop.z !== z);
  events.push({ t: 'break', x, z, block, item });
}

/** 가스가 남은 응가는 풍선 두 개를 맞아야 부서진다(한 번 맞으면 금이 간다). 굳은 뒤에는 하나면 된다. */
function strikePoop(match: CrazyMatch, cell: number, strikes: number, events: CrazyEvent[]): void {
  const x = cell % CRAZY_W, z = Math.floor(cell / CRAZY_W), poop = poopAt(match, x, z);
  if (poop && match.tick < poop.until && strikes + (poop.cracked ? 1 : 0) < 2) {
    poop.cracked = true;
    events.push({ t: 'crack', x, z });
  } else smash(match, cell, ITEM.none, events);
}

function drawItem(match: CrazyMatch): number {
  let left = drawCrazy(match) * CRAZY_ITEM_WEIGHTS.reduce((sum, w) => sum + w, 0);
  for (let item = 1; item < CRAZY_ITEM_WEIGHTS.length; item++) {
    left -= CRAZY_ITEM_WEIGHTS[item];
    if (left < 0) return item;
  }
  return ITEM.beaker;
}

// ── 조여 오기 · 창문 방구 ─────────────────────────────────────────────────────

/** 때가 된 겹에 방귀가 찬다. 그 자리의 부서지는 블록은 아이템 없이 부서진다. */
function close(match: CrazyMatch, events: CrazyEvent[]): void {
  settleClosing(match);
  if (!match.closing) return;
  for (let ring = 0; ring <= 7; ring++) {
    const at = ringTick(match, ring);
    if (match.tick === at - CRAZY_FIXED.closeWarn) events.push({ t: 'close-warn', ring });
    if (match.tick !== at) continue;
    events.push({ t: 'close', ring });
    for (let cell = 0; cell < CRAZY_CELLS; cell++) {
      const kind = match.blocks[cell];
      if (kind !== BLOCK.none && kind !== BLOCK.wall && closeRing(cell % CRAZY_W, Math.floor(cell / CRAZY_W)) === ring) smash(match, cell, ITEM.none, events);
    }
  }
}

/** 진 사람: 왼쪽 · 오른쪽으로 창문을 옮겨 다니고 풍선 키로 방구를 뀐다. */
function haunt(match: CrazyMatch, p: CrazyPlayer, input: CrazyInput, events: CrazyEvent[]): void {
  if (input.dir !== p.held.dir && (input.dir === 3 || input.dir === 4)) {
    p.window = Math.min(CRAZY_WINDOWS.length - 1, Math.max(0, p.window + (input.dir === 3 ? -1 : 1)));
  }
  if (!input.drop || p.held.drop || !match.tune.puffs || match.tick < p.puffAt || match.over) return;
  const x = CRAZY_WINDOWS[p.window], from = match.tick + CRAZY_FIXED.puffWarn;
  p.puffAt = match.tick + ticks(match.tune.puffGap);
  match.puffs.push({ id: match.nextId++, owner: p.seat, x, warn: match.tick, from, until: from + ticks(match.tune.jet), len: 0 });
  events.push({ t: 'puff-warn', seat: p.seat, x });
}

/** 창문 방구가 뻗을 칸 수: 위에서 아래로, 블록 앞까지. 화면의 예고도 같은 셈을 쓴다. */
export function puffReach(match: CrazyMatch, x: number): number {
  let len = 0;
  while (len < CRAZY_FIXED.puffLen && match.blocks[cellOf(x, len)] === BLOCK.none) len++;
  return len;
}

function blow(match: CrazyMatch, puff: CrazyPuff, events: CrazyEvent[]): void {
  puff.len = puffReach(match, puff.x);
  events.push({ t: 'puff', seat: puff.owner, x: puff.x, len: puff.len });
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
    const friend = near.find((q) => q.team === p.team), foe = near.find((q) => q.team !== p.team);
    // 조여 온 방귀 속에서는 구할 수 없다 — 그러지 않으면 둘이 붙어 서서 서로 구하며 끝없이 버틴다.
    if (friend && (!match.closing || match.tick < closeTick(match, Math.round(p.x), Math.round(p.z)))) {
      release(match, p, match.tune.saved);
      friend.tally.saved++;
      events.push({ t: 'saved', seat: p.seat, by: friend.seat });
    } else if (foe) lose(match, p, foe.seat, events);
  }
}

/** 터져서 진다. 먹었던 아이템 몇 개가 빈 칸에 흩어진다. */
function lose(match: CrazyMatch, p: CrazyPlayer, by: number, events: CrazyEvent[]): void {
  Object.assign(p, { state: 'out', outAt: match.tick, ride: 0, moving: false });
  // 가까운 창문으로 간다. 막 터진 순간에 연타하던 키가 곧바로 듣지 않게 1초 뒤부터 뀔 수 있다.
  p.window = CRAZY_WINDOWS.reduce((best, x, i) => (Math.abs(x - p.x) < Math.abs(CRAZY_WINDOWS[best] - p.x) ? i : best), 0);
  p.puffAt = match.tick + CRAZY_TPS;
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
