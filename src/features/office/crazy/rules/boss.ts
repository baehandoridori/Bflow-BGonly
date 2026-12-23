/**
 * 재우기의 거대 명훈카와. 앉아서 쉬다가 사람 쪽으로 뛰어올라 엉덩이로 떨어지거나 응가를 뿌린다. 방귀를 맞을 때마다 졸려 하고, 절반을 넘기면
 * 짜증을 내며 이어서 뛰고 네 방향으로 방귀까지 뿜고 갇힌 사람부터 깔아뭉개러 가다가, 다 졸리면 잠든다. 어디에 떨어질지는 뛰는 순간 정해지므로,
 * 거기에 풍선을 놓고 비키면 깔고 앉아 두 배로 졸린다.
 */
import { blastArms } from './blast.ts';
import { smash } from './blocks.ts';
import { drawCrazy } from './create.ts';
import { eachStink } from './gas.ts';
import { hiding } from './hide.ts';
import { lose, pluck, roomy, vacantCell } from './lives.ts';
import { landing, poopWait } from './poop.ts';
import { strike } from './trap.ts';
import { CRAZY_BOSS, CRAZY_FIXED } from './tune.ts';
import { BLOCK, CRAZY_CELLS, CRAZY_STEP, CRAZY_TPS, CRAZY_W, GAS, ITEM, bossCells, cellOf, inCrazy, onBoard } from './types.ts';
import type { CrazyBoss, CrazyEvent, CrazyJet, CrazyMatch, CrazyPlayer } from './types.ts';
import { bury, quickened } from './walk.ts';

/** 짜증이 났는지: 절반 넘게 졸렸다. */
export const crossBoss = ({ drowsy, full }: Pick<CrazyBoss, 'drowsy' | 'full'>): boolean => drowsy * 2 >= full;

/** 짜증이 난 채 (x, z) 에 떨어지면 네 방향으로 뿜을 줄기. 몸을 두른 칸에서 시작해 막힐 때까지이고, 블록을 부수지는 않는다. */
export function bossJets(blocks: readonly number[], { x, z }: { x: number; z: number }): Pick<CrazyJet, 'x' | 'z' | 'arms'>[] {
  return [1, 2, 3, 4].flatMap((dir) => {
    const [sx, sz] = CRAZY_STEP[dir], from = { x: x + sx * 2, z: z + sz * 2 };
    if (!inCrazy(from.x, from.z) || blocks[cellOf(from.x, from.z)] !== BLOCK.none) return [];
    const far = blastArms(blocks, from.x, from.z, CRAZY_FIXED.bossJet).arms[dir - 1];
    return [{ ...from, arms: [1, 2, 3, 4].map((one) => (one === dir ? far : 0)) as CrazyJet['arms'] }];
  });
}

/** 노릴 수 있는 사람. 덤불에 숨은 사람은 못 보고, 처음에는(응가를 못 던지는 동안) 아무도 노리지 않는다 — 시작 구석이 막혀 있어 피할 길이 없다. */
const preyOf = (match: CrazyMatch): CrazyPlayer[] => (poopWait(match) > 0 ? [] : match.players.filter((p) => p.state === 'on' && !hiding(match, p)));

function sit(match: CrazyMatch, boss: CrazyBoss): void {
  const { rest: calm, cross } = CRAZY_BOSS[boss.temper], rest = boss.hops > 0 ? CRAZY_FIXED.bossHop : crossBoss(boss) ? cross : calm;
  Object.assign(boss, { act: 'sit', from: match.tick, until: match.tick + rest });
}

/** 노린 사람이 선 자리로 뛰어오른다. 짜증이 난 뒤에는 갇힌 사람이 먼저다. 몸이 판 밖으로 나가지 않는 만큼만이고, 노릴 사람이 없으면 제자리에서 뛴다. */
function leap(match: CrazyMatch, boss: CrazyBoss, events: CrazyEvent[]): void {
  const stuck = crossBoss(boss) && poopWait(match) === 0 ? match.players.filter((one) => one.state === 'caught') : [];
  const prey = stuck.length > 0 ? stuck : preyOf(match), p = prey.length > 0 ? pluck(match, prey) : boss, { x: fromX, z: fromZ } = boss;
  const x = Math.min(match.w - 2, Math.max(1, Math.round(p.x))), z = Math.min(match.h - 2, Math.max(1, Math.round(p.z)));
  for (const cell of bossCells(boss)) match.blocks[cell] = BLOCK.none;
  Object.assign(boss, { id: match.nextId++, act: 'leap', x, z, fromX, fromZ, from: match.tick, until: match.tick + CRAZY_BOSS[boss.temper].leap });
  events.push({ t: 'leap', x, z });
}

/** 가까운 빈 칸으로 밀려난다. 막힌 구석으로는 밀려나지 않는다 — 동료가 닿지 못하고 풍선을 놓아도 피할 데가 없다. */
function shove(match: CrazyMatch, p: CrazyPlayer): void {
  const far = (cell: number): number => ((cell % CRAZY_W) - p.x) ** 2 + (Math.floor(cell / CRAZY_W) - p.z) ** 2;
  const free = Array.from({ length: CRAZY_CELLS }, (_, cell) => cell).filter((cell) => vacantCell(match, cell % CRAZY_W, Math.floor(cell / CRAZY_W))).sort((a, b) => far(a) - far(b) || a - b);
  const to = free.find((cell) => roomy(match, cell)) ?? free[0];
  if (to !== undefined) Object.assign(p, { x: to % CRAZY_W, z: Math.floor(to / CRAZY_W), slide: 0, push: 0 });
}

/** 떨어진 몸에 깔린 사람: 갇혀 있었으면 바로 터지고, 아니면 옆으로 밀려나며 방귀를 뒤집어쓴다. 몸이 걸치기만 했으면 비켜설 뿐이다. */
function squash(match: CrazyMatch, boss: CrazyBoss, events: CrazyEvent[]): void {
  const off = (p: CrazyPlayer): readonly [number, number] => [Math.abs(Math.round(p.x) - boss.x), Math.abs(Math.round(p.z) - boss.z)];
  const under = (p: CrazyPlayer): boolean => Math.max(...off(p)) <= 1;
  for (const p of match.players) if (p.state === 'caught' && under(p)) lose(match, p, -1, events);
  for (const p of match.players) {
    if (!onBoard(p)) continue;
    if (under(p)) { shove(match, p); strike(match, p, -1, GAS.slam, events); continue; }
    const [dx, dz] = off(p);
    if (dx > 2 || dz > 2) continue;
    if (dx === 2) p.x = Math.round(p.x);
    if (dz === 2) p.z = Math.round(p.z);
  }
}

/** 쿵: 밑에 있던 것은 벽까지 모두 부서지고, 풍선은 그 자리에서 터진다(step.ts 의 burst). 껍질이 있었으면 미끄러져 자빠진다. */
function land(match: CrazyMatch, boss: CrazyBoss, events: CrazyEvent[]): void {
  const { x, z } = boss, { tick } = match, cells = new Set(bossCells(boss)), slippery = match.peels.some((peel) => cells.has(cellOf(peel.x, peel.z)));
  events.push({ t: 'slam', x, z });
  for (const cell of cells) {
    if (match.blocks[cell] !== BLOCK.none) smash(match, cell, ITEM.none, events);
    bury(match, cell);
    match.blocks[cell] = BLOCK.boss;
  }
  for (const b of match.balloons) if (cells.has(cellOf(b.x, b.z))) b.at = tick;
  const until = tick + Math.round(match.tune.jet * CRAZY_TPS);
  boss.slam = { x, z, from: tick, until };
  if (crossBoss(boss)) for (const jet of bossJets(match.blocks, boss)) match.jets.push({ id: match.nextId++, owner: -1, ...jet, from: tick, until });
  squash(match, boss, events);
  if (slippery) {
    Object.assign(boss, { act: 'flop', hops: 0, from: tick, until: tick + CRAZY_FIXED.bossFlop });
    events.push({ t: 'flop', x, z });
  } else sit(match, boss);
}

/** 사람마다 하나씩, 셋까지 응가를 뿌린다. */
function fling(match: CrazyMatch, boss: CrazyBoss, events: CrazyEvent[]): void {
  const prey = preyOf(match), { x: fromX, z: fromZ } = boss;
  for (let i = 0; i < CRAZY_FIXED.bossPoops && prey.length > 0; i++) {
    const p = pluck(match, prey), spot = landing(match.blocks, match.balloons, { x: Math.round(p.x), z: Math.round(p.z) }, boss);
    match.tosses.push({ id: match.nextId++, owner: -1, fromX, fromZ, ...spot, from: match.tick, at: match.tick + CRAZY_FIXED.flight });
    events.push({ t: 'toss', seat: -1, fromX, fromZ, ...spot });
  }
  sit(match, boss);
}

/** 산데비스탄이 켜진 틱마다 하던 일이 뒤로 밀리는 만큼. */
const LAG = 1 - CRAZY_FIXED.sandeSlow;

/** 떠 있는 몸이 떨어질 틱. 지금 켜진 산데비스탄이 끝까지 가는 것으로 친다. 아래 moveBoss 와 같은 차례로 더해야 틱까지 맞는다. */
export function landsAt({ tick, boss, players }: CrazyMatch): number {
  const quick = Math.max(...players.map((p) => p.sandeUntil));
  let at = tick, { until } = boss!;
  do { at++; if (at < quick) until += LAG; } while (at < until);
  return at;
}

/** 때가 되면 하던 일을 마치고 다음 일을 시작한다. 판이 끝나면 떠 있던 것만 내려앉는다. */
export function moveBoss(match: CrazyMatch, events: CrazyEvent[]): void {
  const { boss, tick } = match;
  if (!boss) return;
  if (boss.slam && tick >= boss.slam.until) boss.slam = null;
  if (boss.act !== 'sleep' && quickened(match)) { boss.from += LAG; boss.until += LAG; }
  if (tick < boss.until || boss.act === 'sleep' || (match.over && boss.act !== 'leap')) return;
  if (boss.act === 'leap') land(match, boss, events);
  else if (boss.act === 'strain') fling(match, boss, events);
  else if (boss.act === 'flop') sit(match, boss);
  else if (boss.hops > 0) { boss.hops--; leap(match, boss, events); }
  else if (preyOf(match).length > 0 && drawCrazy(match) < CRAZY_FIXED.bossPoop) {
    Object.assign(boss, { act: 'strain', from: tick, until: tick + CRAZY_FIXED.bossStrain });
    events.push({ t: 'strain', x: boss.x, z: boss.z });
  } else {
    // 사람이 많으면 한 번에 여럿을 쫓는다.
    const crowd = match.players.filter((p) => p.state !== 'out').length;
    boss.hops = CRAZY_BOSS[boss.temper].hops + Math.floor((crowd - 1) / CRAZY_FIXED.bossCrowd) + (crossBoss(boss) ? 1 + Math.floor(drawCrazy(match) * 2) : 0);
    leap(match, boss, events);
  }
}

/** seat 의 방귀에 n 만큼 졸린다. 다 졸리면 잠든다. */
export function lull(match: CrazyMatch, seat: number, n: number, events: CrazyEvent[]): void {
  const { boss } = match;
  if (!boss || boss.act === 'sleep' || match.over) return;
  const calm = !crossBoss(boss), { x, z } = boss;
  boss.drowsy = Math.min(boss.full, boss.drowsy + n);
  match.players[seat].tally.lulls += n;
  events.push({ t: 'lull', seat, n });
  if (boss.drowsy === boss.full) {
    Object.assign(boss, { act: 'sleep', from: match.tick, until: match.tick, hops: 0 });
    events.push({ t: 'sleep', x, z });
  } else if (calm && crossBoss(boss)) events.push({ t: 'grumpy', x, z });
}

/** 우리가 던진 응가의 냄새가 몸에 닿으면 응가마다 한 번 2 만큼 졸린다. */
export function sniff(match: CrazyMatch, events: CrazyEvent[]): void {
  const { boss, tick } = match;
  if (!boss || boss.act === 'leap') return;
  for (const poop of match.poops) {
    if (poop.owner < 0 || poop.lulled || tick < poop.stink || tick >= poop.until) continue;
    eachStink(poop, (x, z, from) => { if (tick >= from && Math.max(Math.abs(x - boss.x), Math.abs(z - boss.z)) <= 1) poop.lulled = true; });
    if (poop.lulled) lull(match, poop.owner, 2, events);
  }
}
