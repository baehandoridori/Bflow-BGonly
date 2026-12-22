/** 한 틱(1/60초). match 를 그 자리에서 고치고 이번 틱에 일어난 일을 돌려준다. */
import { chainBlasts, eachArmCell, strikesOf } from './blast.ts';
import { drawCrazy } from './create.ts';
import { restOf, rollBalloons } from './floor.ts';
import { closeRing, closeTick, gasAt, gasNow, lastRing, puffReach, ringTick, settleClosing } from './gas.ts';
import { take } from './items.ts';
import { balloonsOf, landLobs, lob } from './lob.ts';
import { CRAZY_MAPS } from './maps.ts';
import { handleHand, landPoops, poopBreaks } from './poop.ts';
import { slip, turned, wear } from './tricks.ts';
import { CRAZY_FIXED, CRAZY_ITEM_WEIGHTS } from './tune.ts';
import { BLOCK, CRAZY_CELLS, CRAZY_TPS, CRAZY_W, CURSE, FLOOR, GAS, ITEM, cellOf } from './types.ts';
import type { CrazyEvent, CrazyInput, CrazyMatch, CrazyPlayer, CrazyPuff } from './types.ts';
import { bodiesOn, overlapsCell, poopAt, rideFloor, settlePasses, walkCrazy } from './walk.ts';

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
    const keys = inputs[p.seat] ?? REST, input = p.slide !== 0 ? REST : p.state === 'on' && p.curse === CURSE.turn ? turned(keys) : keys;
    if (p.state === 'on') {
      if (input.drop && !p.held.drop) p.want = CRAZY_FIXED.want;
      handleHand(match, p, input, events);
    }
    if (p.state === 'caught' && p.kit === 'spray' && input.use && !p.held.use) {
      p.kit = 'none';
      release(match, p, match.tune.saved);
      events.push({ t: 'spray', seat: p.seat });
    }
    if (p.state !== 'out') { walkCrazy(match, p, input, events); rideFloor(match, p, events); }
    else haunt(match, p, input, events);
    p.held = { ...keys };
  }
  fillTreasure(match, events);
  for (const p of match.players) if (p.state === 'on') { pick(match, p, events); drop(match, p, events); }
  settlePasses(match);
  slip(match, events);
  landPoops(match, events);
  landLobs(match, events);
  rollBalloons(match, events);
  burst(match, events);
  for (const poop of match.poops) {
    if (match.tick === poop.stink) events.push({ t: 'stink', x: poop.x, z: poop.z });
    if (match.tick === poop.until) events.push({ t: 'harden', x: poop.x, z: poop.z });
  }
  close(match, events);
  for (const puff of match.puffs) if (match.tick === puff.from) blow(match, puff, events);
  wear(match, events);
  if (!match.over) {
    trap(match, events);
    touch(match, events);
    for (const p of match.players) if (p.state === 'caught' && match.tick >= p.popAt) lose(match, p, -1, events);
    judge(match, events);
  }
  return events;
}

// ── 풍선 놓기 · 줍기 ──────────────────────────────────────────────────────────

/** 누른 것을 잠깐 기억해 두었다가 놓을 수 있게 되는 순간 놓는다. 장갑을 꼈으면 내 풍선 위에서 막 누른 것은 던지기다. */
function drop(match: CrazyMatch, p: CrazyPlayer, events: CrazyEvent[]): void {
  const pressed = p.want === CRAZY_FIXED.want;
  if (p.curse === CURSE.clog) p.want = 0;
  if (p.curse === CURSE.leak && p.want === 0) p.want = 1;
  if (p.want === 0) return;
  p.want--;
  const x = Math.round(p.x), z = Math.round(p.z), here = match.balloons.find((b) => b.x === x && b.z === z);
  if (here && pressed && p.glove && here.owner === p.seat && lob(match, p, here, events)) p.want = 0;
  if (here || match.blocks[cellOf(x, z)] !== BLOCK.none || balloonsOf(match, p.seat) >= p.cap) return;
  p.want = 0;
  match.balloons.push({
    id: match.nextId++, owner: p.seat, x, z, from: match.tick, at: match.tick + ticks(match.tune.fuse), reach: p.reach, pass: bodiesOn(match, x, z),
    roll: 0, hop: match.tick + restOf(CRAZY_MAPS[match.map].floor[cellOf(x, z)]), ...(p.hush > 0 ? { hush: true } : {}),
  });
  if (p.hush > 0) p.hush--;
  events.push({ t: 'drop', seat: p.seat, x, z });
}

function pick(match: CrazyMatch, p: CrazyPlayer, events: CrazyEvent[]): void {
  const x = Math.round(p.x), z = Math.round(p.z), cell = cellOf(x, z), item = match.items[cell];
  if (item === ITEM.none) return;
  match.items[cell] = ITEM.none;
  if (CRAZY_MAPS[match.map].floor[cell] === FLOOR.treasure) match.treasureAt = match.tick + CRAZY_FIXED.treasure;
  events.push({ t: 'pick', seat: p.seat, x, z, item });
  take(match, p, item, events);
}

/** 비어 있는 보물칸에 때가 되면 해적 명훈카와가 나온다. 막혀 있으면 열릴 때까지 기다린다. */
function fillTreasure(match: CrazyMatch, events: CrazyEvent[]): void {
  const { treasure } = CRAZY_MAPS[match.map];
  if (treasure < 0 || match.tick < match.treasureAt || match.items[treasure] !== ITEM.none || match.blocks[treasure] !== BLOCK.none) return;
  match.items[treasure] = ITEM.pirate;
  events.push({ t: 'treasure', x: treasure % CRAZY_W, z: Math.floor(treasure / CRAZY_W) });
}

/** 조절판의 '아이템 받기': 서 있는 자리에서 주운 것과 같다. 진 사람은 받지 않는다. */
export function grantCrazy(match: CrazyMatch, seat: number, item: number): CrazyEvent[] {
  const p = match.players[seat];
  if (p.state === 'out') return [];
  const events: CrazyEvent[] = [{ t: 'pick', seat, x: Math.round(p.x), z: Math.round(p.z), item }];
  take(match, p, item, events);
  return events;
}

// ── 터지기 ────────────────────────────────────────────────────────────────────

/** 이번 틱에 터질 풍선(때가 된 것과 줄기가 남은 칸에 놓인 것)을 연쇄까지 모두 찾아 한꺼번에 터뜨린다. */
function burst(match: CrazyMatch, events: CrazyEvent[]): void {
  const jets = new Set<number>();
  for (const jet of match.jets) eachArmCell(jet.x, jet.z, jet.arms, (cell) => jets.add(cell));
  const first = match.balloons.filter((b) => b.at <= match.tick || jets.has(cellOf(b.x, b.z)));
  if (first.length === 0) return;
  const blasts = chainBlasts(match.blocks, match.balloons, first), going = new Set(blasts.map((b) => b.balloon)), burnt = new Set<number>();
  match.balloons = match.balloons.filter((b) => !going.has(b));
  for (const { balloon, blast } of blasts) {
    const { owner, x, z, reach } = balloon;
    match.jets.push({ id: match.nextId++, owner, x, z, arms: blast.arms, from: match.tick, until: match.tick + ticks(match.tune.jet) });
    events.push({ t: 'boom', seat: owner, x, z, reach, arms: blast.arms });
    eachArmCell(x, z, blast.arms, (cell) => burnt.add(cell));
  }
  const { treasure } = CRAZY_MAPS[match.map];
  for (const cell of [...burnt].sort((m, n) => m - n)) {
    if (match.items[cell] === ITEM.none || cell === treasure) continue;
    events.push({ t: 'burn', x: cell % CRAZY_W, z: Math.floor(cell / CRAZY_W), item: match.items[cell] });
    match.items[cell] = ITEM.none;
  }
  match.peels = match.peels.filter((peel) => !burnt.has(cellOf(peel.x, peel.z)));
  for (const [cell, strikes] of strikesOf(blasts)) {
    if (match.blocks[cell] === BLOCK.poop) strikePoop(match, cell, strikes, events);
    else smash(match, cell, drawCrazy(match) < match.tune.itemChance ? drawItem(match) : ITEM.none, events);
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

/** 응가를 때린다: 가스가 남아 있으면 두 번째에 부서지고, 한 번 맞으면 금이 간다. */
function strikePoop(match: CrazyMatch, cell: number, strikes: number, events: CrazyEvent[]): void {
  const x = cell % CRAZY_W, z = Math.floor(cell / CRAZY_W), poop = poopAt(match, x, z);
  if (!poop || poopBreaks(poop, strikes, match.tick)) { smash(match, cell, ITEM.none, events); return; }
  poop.cracked = true;
  events.push({ t: 'crack', x, z });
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
  for (let ring = 0; ring <= lastRing(match); ring++) {
    const at = ringTick(match, ring);
    if (match.tick === at - CRAZY_FIXED.closeWarn) events.push({ t: 'close-warn', ring });
    if (match.tick !== at) continue;
    events.push({ t: 'close', ring });
    for (let cell = 0; cell < CRAZY_CELLS; cell++) {
      const kind = match.blocks[cell];
      if (kind !== BLOCK.none && kind !== BLOCK.wall && closeRing(match, cell % CRAZY_W, Math.floor(cell / CRAZY_W)) === ring) smash(match, cell, ITEM.none, events);
    }
  }
}

/** 진 사람: 왼쪽 · 오른쪽으로 창문을 옮겨 다니고 풍선 키로 방구를 뀐다. */
function haunt(match: CrazyMatch, p: CrazyPlayer, input: CrazyInput, events: CrazyEvent[]): void {
  const { windows } = CRAZY_MAPS[match.map];
  if (input.dir !== p.held.dir && (input.dir === 3 || input.dir === 4)) {
    p.window = Math.min(windows.length - 1, Math.max(0, p.window + (input.dir === 3 ? -1 : 1)));
  }
  if (!input.drop || p.held.drop || !match.tune.puffs || match.tick < p.puffAt || match.over) return;
  const x = windows[p.window], from = match.tick + CRAZY_FIXED.puffWarn;
  p.puffAt = match.tick + ticks(match.tune.puffGap);
  match.puffs.push({ id: match.nextId++, owner: p.seat, x, warn: match.tick, from, until: from + ticks(match.tune.jet), len: 0 });
  events.push({ t: 'puff-warn', seat: p.seat, x });
}

function blow(match: CrazyMatch, puff: CrazyPuff, events: CrazyEvent[]): void {
  puff.len = puffReach(match.blocks, puff.x);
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
    Object.assign(p, { state: 'caught', caughtAt: match.tick, popAt: match.tick + ticks(match.tune.trap), want: 0, aim: 0, push: 0, slide: 0 });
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

/** 터져서 진다. 몸에 밴 것과 손에 든 것 가운데 몇 개가 빈 칸에 흩어진다. */
function lose(match: CrazyMatch, p: CrazyPlayer, by: number, events: CrazyEvent[]): void {
  Object.assign(p, { state: 'out', outAt: match.tick, ride: 0, moving: false, colaUntil: 0, curse: CURSE.none });
  // 가까운 창문으로 간다. 막 터진 순간에 연타하던 키가 곧바로 듣지 않게 1초 뒤부터 뀔 수 있다.
  p.window = CRAZY_MAPS[match.map].windows.reduce((best, x, i, all) => (Math.abs(x - p.x) < Math.abs(all[best] - p.x) ? i : best), 0);
  p.puffAt = match.tick + CRAZY_TPS;
  events.push({ t: 'popped', seat: p.seat, by });
  const gas = gasNow(match), taken = [...p.taken, ...p.hand], cells: number[] = [];
  const empty = match.blocks.flatMap((kind, cell) => {
    const x = cell % CRAZY_W, z = Math.floor(cell / CRAZY_W);
    return kind === BLOCK.none && match.items[cell] === ITEM.none && gas[cell] === GAS.none && bodiesOn(match, x, z) === 0
      && !match.balloons.some((b) => b.x === x && b.z === z) ? [cell] : [];
  });
  const one = <T>(list: T[]): T => list.splice(Math.floor(drawCrazy(match) * list.length), 1)[0];
  for (let i = 0; i < CRAZY_FIXED.scatter && taken.length > 0 && empty.length > 0; i++) {
    const cell = one(empty);
    match.items[cell] = one(taken);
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
