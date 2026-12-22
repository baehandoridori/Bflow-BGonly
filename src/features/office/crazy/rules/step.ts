/** 한 틱(1/60초). match 를 그 자리에서 고치고 이번 틱에 일어난 일을 돌려준다. */
import { blastArms, eachArmCell } from './blast.ts';
import type { CrazyBlast } from './blast.ts';
import { drawCrazy } from './create.ts';
import { gasNow } from './gas.ts';
import { CRAZY_FIXED, CRAZY_ITEM_WEIGHTS } from './tune.ts';
import { BLOCK, CRAZY_TPS, CRAZY_W, GAS, ITEM, cellOf } from './types.ts';
import type { CrazyBalloon, CrazyEvent, CrazyInput, CrazyMatch, CrazyPlayer } from './types.ts';
import { bodiesOn, settlePasses, walkCrazy } from './walk.ts';

const REST: CrazyInput = { dir: 0, alt: 0, drop: false, toss: false, use: false };
const ticks = (seconds: number): number => Math.round(seconds * CRAZY_TPS);

export function stepCrazy(match: CrazyMatch, inputs: readonly CrazyInput[]): CrazyEvent[] {
  const events: CrazyEvent[] = [];
  match.tick++;
  match.jets = match.jets.filter((jet) => match.tick < jet.until);
  for (const p of match.players) {
    const input = inputs[p.seat] ?? REST;
    if (p.state === 'on') {
      if (input.drop && !p.held.drop) p.want = CRAZY_FIXED.want;
      walkCrazy(match, p, input, events);
    }
    p.held = { ...input };
  }
  for (const p of match.players) if (p.state === 'on') { pick(match, p, events); drop(match, p, events); }
  settlePasses(match);
  burst(match, events);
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
