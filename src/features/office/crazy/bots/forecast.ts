/**
 * 앞날의 위험: 아무도 새로 손대지 않는다면 어느 칸이 언제 위험하고 언제 비는지. 규칙과 같은 셈(chainBlasts · hopBalloon · landing …)을 시각
 * 차례로 돌리므로 연쇄로 앞당겨지는 폭발, 벨트 · 변기 · 발길질로 옮겨 가는 풍선, 부서질 블록 뒤, 날아오는 응가와 풍선, 조여 올 칸, 창문 방구,
 * 뛰어오른 거대 명훈카와가 떨어질 자리까지 틱까지 맞는다(사람은 지금 자리에 서 있는 것으로 치고, 거대 명훈카와가 다음에 무엇을 할지는 모른다).
 * 연습 상대만 쓴다 — 규칙을 건너뛰어 상태를 고치는 길은 없다.
 */
import { chainBlasts, eachArmCell, strikesOf } from '../rules/blast.ts';
import { breakable } from '../rules/blocks.ts';
import { bossJets, crossBoss, landsAt } from '../rules/boss.ts';
import { hopBalloon, restOf, restless } from '../rules/floor.ts';
import type { Roller } from '../rules/floor.ts';
import { closeRing, closeTick, eachAround, eachStink, lastRing, puffReach, ringTick } from '../rules/gas.ts';
import { CRAZY_MAPS } from '../rules/maps.ts';
import { landing, poopBreaks, stewOf } from '../rules/poop.ts';
import { CRAZY_FIXED } from '../rules/tune.ts';
import { BLOCK, CRAZY_CELLS, CRAZY_TPS, CRAZY_W, bossCells, cellOf } from '../rules/types.ts';
import type { CrazyBalloon, CrazyDir, CrazyMatch, CrazyToss } from '../rules/types.ts';
import { bodiesOn } from '../rules/walk.ts';

/** 얼마나 앞까지 보는지(15초). */
const AHEAD = 900;

/** 놓아 볼까 생각만 하는 풍선. */
export interface GhostBalloon extends Roller { reach: number; at: number; pass: number }

export interface CrazyForecast {
  tick: number;
  /** 칸마다 위험한 때 [시작, 끝, 시작, 끝 …]. 겹치는 것은 합쳤고 시작 차례다. 끝은 들어 있지 않다. */
  danger: number[][];
  /** 칸마다 블록이 없는 때 [시작, 끝, …]. */
  open: number[][];
  /** 풍선이 막고 있는 때: 칸마다 [시작, 끝, 지나갈 수 있는 사람의 비트, …]. */
  solid: Map<number, number[]>;
  /** 지금 놓인 풍선이 부술 블록의 칸. */
  doomed: Set<number>;
}

export interface CrazyView {
  ghost?: GhostBalloon;
  /** 지금 이 풍선을 그쪽으로 찬다고 친다. */
  kick?: { id: number; dir: CrazyDir };
  /** 풍선이 이 사람 눈에 어떻게 보이는지. 아직 못 봤으면 null, 잘못 봤으면 때와 길이가 조금 다르다. */
  see?: (balloon: CrazyBalloon) => { at: number; reach: number } | null;
  /** 날아오는 응가를 아직 못 봤는지. */
  miss?: (toss: CrazyToss) => boolean;
  /** 거대 명훈카와가 뛰어오른 것을 아직 못 봤는지. */
  dazed?: boolean;
  /** 이 사람은 비켜설 것으로 친다: 굴러오는 풍선의 길을 막지 않는다. */
  me?: number;
}

export function forecast(match: CrazyMatch, view: CrazyView = {}): CrazyForecast {
  const { tick, tune } = match, jet = Math.round(tune.jet * CRAZY_TPS), until = tick + AHEAD, blocks = [...match.blocks];
  const danger: number[][] = blocks.map(() => []), open = blocks.map((kind) => (kind === BLOCK.none ? [-Infinity, Infinity] : []));
  const mark = (cell: number, from: number, to: number) => { if (from < to) danger[cell].push(from, to); };
  const poops = match.poops.map(({ x, z, stink, spread, until: end, cracked }) => ({ x, z, stink, spread, until: end, cracked, gone: false }));
  /** 그 칸의 블록이 부서진다. 응가라면 남은 가스도 그때 걷힌다. */
  const clear = (cell: number, at: number) => {
    const poop = blocks[cell] === BLOCK.poop ? poops.find((o) => cellOf(o.x, o.z) === cell && !o.gone) : undefined;
    if (poop) { poop.until = Math.min(poop.until, at); poop.gone = true; }
    blocks[cell] = BLOCK.none;
    open[cell].push(at, Infinity);
  };
  const solid = new Map<number, number[]>(), doomed = new Set<number>();
  /** 칸마다 풍선의 줄기가 걷히는 틱. 그 안으로 굴러든 풍선은 바로 터진다(응가 가스 · 창문 방구는 터뜨리지 않는다). */
  const lit = new Float64Array(CRAZY_CELLS);
  const flare = (cell: number, from: number, to: number) => { mark(cell, from, to); lit[cell] = Math.max(lit[cell], to); };
  for (const j of match.jets) eachArmCell(j.x, j.z, j.arms, (cell) => flare(cell, -Infinity, j.until));

  /** 풍선 하나: came 은 지금 칸에 온 때. */
  interface Ball extends GhostBalloon { came: number }
  const crowd = (x: number, z: number) => (bodiesOn(match, x, z) & ~(view.me === undefined ? 0 : 1 << view.me)) !== 0;
  const look = (b: CrazyBalloon): Ball[] => {
    const seen = view.see ? view.see(b) : b, kicked = view.kick?.id === b.id;
    return seen ? [{
      x: b.x, z: b.z, roll: kicked ? view.kick!.dir : b.roll ?? 0, hop: kicked ? tick + 1 + Math.ceil(CRAZY_FIXED.kick / 2) : b.hop ?? 0, flushed: b.flushed,
      reach: seen.reach, at: Math.max(seen.at, tick + 1), pass: b.pass, came: -Infinity,
    }] : [];
  };
  const ground = { ...CRAZY_MAPS[match.map], blocks, crowd, balloons: match.balloons.flatMap(look) };
  let lobs = match.lobs.flatMap(({ ball, x, z, at }) => look(ball).map((b) => ({ ball: b, x, z, at })));
  if (view.ghost) ground.balloons.push({ ...view.ghost, came: -Infinity });
  /** 그 풍선이 지금 칸을 비운다. */
  const vacate = (b: Ball, x: number, z: number, t: number) => { const cell = cellOf(x, z), spans = solid.get(cell); if (spans) spans.push(b.came, t, b.pass); else solid.set(cell, [b.came, t, b.pass]); };
  for (const b of ground.balloons) if (lit[cellOf(b.x, b.z)] > tick + 1) b.at = tick + 1;
  for (const puff of match.puffs) if (puff.from <= tick) for (let z = 0; z < puff.len; z++) mark(cellOf(puff.x, z), -Infinity, puff.until);
  let tosses = match.tosses.filter((toss) => !view.miss?.(toss)), puffs = match.puffs.filter((puff) => puff.from > tick);
  /** 거대 명훈카와: 떨어질 것과, 떨어지며 둘레에 퍼지는 방귀. */
  let boss = match.boss?.act === 'leap' && !view.dazed ? match.boss : null;
  const crash = boss ? landsAt(match) : 0;
  const slams = match.boss?.slam ? [match.boss.slam] : [];

  // stirred: 앞의 때에 판이 달라졌다. 그러면 길이 막혀 기다리던 풍선이 바로 다음 틱에 움직일 수 있다.
  for (let now = tick, stirred = true; ;) {
    let t = until;
    for (const b of ground.balloons) {
      t = Math.min(t, b.at);
      if (restless(ground, b)) t = Math.min(t, b.hop > now ? b.hop : stirred ? now + 1 : until);
    }
    for (const flying of [...tosses, ...lobs]) t = Math.min(t, flying.at);
    if (boss) t = Math.min(t, crash);
    for (const puff of puffs) t = Math.min(t, puff.from);
    if (ringTick(match, 0) < until) for (let ring = 0; ring <= lastRing(match); ring++) { const at = ringTick(match, ring); if (at > now) t = Math.min(t, at); }
    if (t >= until) break;
    now = t; stirred = false;
    if (boss && crash <= t) {
      const cells = bossCells(boss);
      for (const cell of cells) {
        if (blocks[cell] !== BLOCK.none) clear(cell, t);
        blocks[cell] = BLOCK.boss;
        open[cell][open[cell].length - 1] = t;
      }
      if (crossBoss(boss)) for (const { x, z, arms } of bossJets(blocks, boss)) eachArmCell(x, z, arms, (cell) => flare(cell, t, t + jet));
      for (const b of ground.balloons) if (cells.includes(cellOf(b.x, b.z)) || lit[cellOf(b.x, b.z)] > t) b.at = t;
      slams.push({ x: boss.x, z: boss.z, from: t, until: t + jet });
      boss = null; stirred = true;
    }
    for (const toss of tosses.filter((o) => o.at <= t)) {
      const spot = landing(blocks, ground.balloons, toss, { x: toss.fromX, z: toss.fromZ }), cell = cellOf(spot.x, spot.z);
      blocks[cell] = BLOCK.poop;
      open[cell][open[cell].length - 1] = t;
      poops.push({ ...spot, ...stewOf(match, t), cracked: false, gone: false });
      stirred = true;
    }
    tosses = tosses.filter((o) => o.at > t);
    for (const { ball, ...to } of lobs.filter((o) => o.at <= t)) {
      const spot = landing(blocks, ground.balloons, to, ball), cell = cellOf(spot.x, spot.z);
      Object.assign(ball, spot, { roll: 0, hop: t + restOf(ground.floor[cell]), pass: bodiesOn(match, spot.x, spot.z), came: t });
      if (lit[cell] > t) ball.at = t;
      ground.balloons.push(ball);
      stirred = true;
    }
    lobs = lobs.filter((o) => o.at > t);
    for (const b of ground.balloons) {
      const { x, z } = b;
      if (!hopBalloon(ground, b, t)) continue;
      vacate(b, x, z, t);
      b.came = t; b.pass = bodiesOn(match, b.x, b.z);
      if (lit[cellOf(b.x, b.z)] > t) b.at = t;
      stirred = true;
    }
    const first = ground.balloons.filter((b) => b.at <= t);
    if (first.length > 0) {
      const blasts = chainBlasts(blocks, ground.balloons, first), gone = new Set(blasts.map((b) => b.balloon));
      for (const { balloon, blast } of blasts) {
        vacate(balloon, balloon.x, balloon.z, t);
        eachArmCell(balloon.x, balloon.z, blast.arms, (cell) => flare(cell, t, t + jet));
      }
      ground.balloons = ground.balloons.filter((b) => !gone.has(b));
      stirred = true;
      for (const [cell, strikes] of strikesOf(blasts)) {
        if (!breakable(blocks[cell])) continue;
        const poop = blocks[cell] === BLOCK.poop ? poops.find((o) => cellOf(o.x, o.z) === cell && !o.gone) : undefined;
        if (poop && !poopBreaks(poop, strikes, t)) { poop.cracked = true; continue; }
        doomed.add(cell);
        clear(cell, t);
      }
    }
    for (let ring = 0; ring <= lastRing(match); ring++) {
      if (ringTick(match, ring) !== t) continue;
      for (let cell = 0; cell < CRAZY_CELLS; cell++) {
        if (breakable(blocks[cell]) && closeRing(match, cell % CRAZY_W, Math.floor(cell / CRAZY_W)) === ring) clear(cell, t);
      }
      stirred = true;
    }
    for (const puff of puffs.filter((o) => o.from <= t)) for (let z = 0, len = puffReach(blocks, puff.x); z < len; z++) mark(cellOf(puff.x, z), t, puff.until);
    puffs = puffs.filter((o) => o.from > t);
  }
  for (const b of ground.balloons) vacate(b, b.x, b.z, Infinity);

  /** 블록이 없는 때에만 차는 방귀(응가 · 떨어진 둘레 · 조여 오기). */
  const fill = (cell: number, from: number, to: number) => {
    for (let i = 0; i < open[cell].length; i += 2) mark(cell, Math.max(from, open[cell][i]), Math.min(to, open[cell][i + 1]));
  };
  for (const poop of poops) eachStink(poop, (x, z, from) => (x === poop.x && z === poop.z ? mark : fill)(cellOf(x, z), from, poop.until));
  for (const slam of slams) eachAround(slam, (cell) => fill(cell, slam.from, slam.until));
  if (ringTick(match, 0) < until) {
    for (let cell = 0; cell < CRAZY_CELLS; cell++) {
      const at = closeTick(match, cell % CRAZY_W, Math.floor(cell / CRAZY_W));
      if (at < until) fill(cell, at, Infinity);
    }
  }
  return { tick, danger: danger.map(merged), open, solid, doomed };
}

/** 시작 차례로 늘어놓고 겹치거나 맞닿은 때를 합친다. */
function merged(spans: number[]): number[] {
  if (spans.length <= 2) return spans;
  const pairs: [number, number][] = [];
  for (let i = 0; i < spans.length; i += 2) pairs.push([spans[i], spans[i + 1]]);
  pairs.sort((a, b) => a[0] - b[0]);
  const out: number[] = [];
  for (const [from, to] of pairs) {
    if (out.length > 0 && from <= out[out.length - 1]) out[out.length - 1] = Math.max(out[out.length - 1], to);
    else out.push(from, to);
  }
  return out;
}

/** 그 칸이 그 틱에 위험한지. */
export function dangerAt(cast: CrazyForecast, cell: number, tick: number): boolean {
  const spans = cast.danger[cell];
  for (let i = 0; i < spans.length; i += 2) if (tick >= spans[i] && tick < spans[i + 1]) return true;
  return false;
}
