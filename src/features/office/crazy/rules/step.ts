/** 한 틱(1/60초). match 를 그 자리에서 고치고 이번 틱에 일어난 일을 돌려준다. */
import { chainBlasts, eachArmCell, strikesOf } from './blast.ts';
import { breakable, smash } from './blocks.ts';
import { lull, moveBoss, sniff } from './boss.ts';
import { drawCrazy } from './create.ts';
import { restOf, rollBalloons } from './floor.ts';
import { closeRing, lastRing, puffReach, ringTick, settleClosing } from './gas.ts';
import { drawItem, take } from './items.ts';
import { comeBack, judge, lose, rain, restock } from './lives.ts';
import { balloonsOf, landLobs, lob } from './lob.ts';
import { CRAZY_MAPS } from './maps.ts';
import { handleHand, landPoops, poopBreaks } from './poop.ts';
import { release, touch, trap } from './trap.ts';
import { slip, turned, wear } from './tricks.ts';
import { CRAZY_FIXED } from './tune.ts';
import { BLOCK, CRAZY_CELLS, CRAZY_TPS, CRAZY_W, CURSE, FLOOR, ITEM, cellOf, onBoard } from './types.ts';
import type { CrazyEvent, CrazyInput, CrazyMatch, CrazyPlayer, CrazyPuff } from './types.ts';
import { bodiesOn, poopAt, rideFloor, settlePasses, walkCrazy } from './walk.ts';

const REST: CrazyInput = { dir: 0, alt: 0, drop: false, toss: false, use: false };
const ticks = (seconds: number): number => Math.round(seconds * CRAZY_TPS);

export function stepCrazy(match: CrazyMatch, inputs: readonly CrazyInput[]): CrazyEvent[] {
  const events: CrazyEvent[] = [];
  match.tick++;
  match.jets = match.jets.filter((jet) => match.tick < jet.until);
  match.puffs = match.puffs.filter((puff) => match.tick < puff.until);
  if (!match.over) comeBack(match, events);
  // 켠 틱부터 모두에게 똑같이 들어야 하므로 아무도 걷기 앞에 먼저 본다.
  for (const p of match.players) {
    if (p.state !== 'on' || p.kit !== 'sande' || p.slide !== 0 || !inputs[p.seat]?.use || p.held.use) continue;
    p.kit = 'none'; p.sandeUntil = match.tick + CRAZY_FIXED.sande;
    events.push({ t: 'sande', seat: p.seat });
  }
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
    if (onBoard(p)) { walkCrazy(match, p, input, events); rideFloor(match, p, events); }
    else if (p.state === 'out') haunt(match, p, input, events);
    p.held = { ...keys };
  }
  fillTreasure(match, events);
  if (!match.over) restock(match, events);
  for (const p of match.players) if (p.state === 'on') { pick(match, p, events); drop(match, p, events); }
  settlePasses(match);
  slip(match, events);
  moveBoss(match, events);
  landPoops(match, events);
  landLobs(match, events);
  rollBalloons(match, events);
  burst(match, events);
  for (const poop of match.poops) {
    if (match.tick === poop.stink) events.push({ t: 'stink', x: poop.x, z: poop.z });
    if (match.tick === poop.until) events.push({ t: 'harden', x: poop.x, z: poop.z });
  }
  sniff(match, events);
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
  take(match, p, item, events);
}

/** 비어 있는 보물칸에 때가 되면 해적 명훈카와가 나온다. 막혀 있으면 열릴 때까지 기다린다. */
function fillTreasure(match: CrazyMatch, events: CrazyEvent[]): void {
  const { treasure } = CRAZY_MAPS[match.map];
  if (treasure < 0 || match.tick < match.treasureAt || match.items[treasure] !== ITEM.none || match.blocks[treasure] !== BLOCK.none) return;
  match.items[treasure] = ITEM.pirate;
  events.push({ t: 'treasure', x: treasure % CRAZY_W, z: Math.floor(treasure / CRAZY_W) });
}

/** 조절판의 '아이템 받기': 서 있는 자리에서 주운 것과 같다. 판 위에 없는 사람은 받지 않는다. */
export function grantCrazy(match: CrazyMatch, seat: number, item: number): CrazyEvent[] {
  const p = match.players[seat];
  if (!onBoard(p)) return [];
  const events: CrazyEvent[] = [];
  take(match, p, item, events);
  return events;
}

/** 조절판의 '지금 뿌리기': 때가 되지 않았어도 빈 칸에 한 차례 떨어진다. */
export function rainCrazy(match: CrazyMatch): CrazyEvent[] {
  const events: CrazyEvent[] = [];
  if (!match.over) rain(match, events);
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
    // 거대 명훈카와는 줄기에 맞으면 1, 풍선을 깔고 앉으면 2 만큼 졸린다. 줄기 하나가 몸의 여러 칸에 닿아도 풍선 하나로 친다.
    if (match.blocks[cellOf(x, z)] === BLOCK.boss) lull(match, owner, 2, events);
    else if (blast.hits.some((cell) => match.blocks[cell] === BLOCK.boss)) lull(match, owner, 1, events);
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
    else if (breakable(match.blocks[cell])) smash(match, cell, drawCrazy(match) < match.tune.itemChance ? drawItem(match) : ITEM.none, events);
  }
}

/** 응가를 때린다: 가스가 남아 있으면 두 번째에 부서지고, 한 번 맞으면 금이 간다. */
function strikePoop(match: CrazyMatch, cell: number, strikes: number, events: CrazyEvent[]): void {
  const x = cell % CRAZY_W, z = Math.floor(cell / CRAZY_W), poop = poopAt(match, x, z);
  if (!poop || poopBreaks(poop, strikes, match.tick)) { smash(match, cell, ITEM.none, events); return; }
  poop.cracked = true;
  events.push({ t: 'crack', x, z });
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
      if (breakable(match.blocks[cell]) && closeRing(match, cell % CRAZY_W, Math.floor(cell / CRAZY_W)) === ring) smash(match, cell, ITEM.none, events);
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
  if (puff.len < CRAZY_FIXED.puffLen && match.blocks[cellOf(puff.x, puff.len)] === BLOCK.boss) lull(match, puff.owner, 1, events);
}
