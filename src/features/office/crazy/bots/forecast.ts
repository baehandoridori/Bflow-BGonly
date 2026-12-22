/**
 * 앞날의 위험: 아무도 새로 손대지 않는다면 어느 칸이 언제 위험하고 언제 비는지. 규칙과 같은 셈(chainBlasts · landing · poopBreaks …)을 시각
 * 차례로 돌리므로 연쇄로 앞당겨지는 폭발, 부서질 블록 뒤, 날아오는 응가, 조여 올 칸, 창문 방구까지 틱까지 맞는다.
 * 연습 상대만 쓴다 — 규칙을 건너뛰어 상태를 고치는 길은 없다.
 */
import { chainBlasts, eachArmCell, strikesOf } from '../rules/blast.ts';
import { closeRing, closeTick, puffReach, ringTick } from '../rules/gas.ts';
import { landing, poopBreaks } from '../rules/poop.ts';
import { CRAZY_FIXED } from '../rules/tune.ts';
import { BLOCK, CRAZY_CELLS, CRAZY_TPS, CRAZY_W, cellOf, inCrazy } from '../rules/types.ts';
import type { CrazyBalloon, CrazyMatch, CrazyToss } from '../rules/types.ts';

/** 얼마나 앞까지 보는지(15초). */
const AHEAD = 900;

/** 놓아 볼까 생각만 하는 풍선. */
export interface GhostBalloon { x: number; z: number; reach: number; at: number; pass: number }

export interface CrazyForecast {
  tick: number;
  /** 칸마다 위험한 때 [시작, 끝, 시작, 끝 …]. 겹치는 것은 합쳤고 시작 차례다. 끝은 들어 있지 않다. */
  danger: number[][];
  /** 칸마다 블록이 없는 때 [시작, 끝, …]. */
  open: number[][];
  /** 풍선이 막고 있는 칸: 터지는 때와 지나갈 수 있는 사람. */
  balloons: Map<number, { boom: number; pass: number }>;
  /** 지금 놓인 풍선이 부술 블록의 칸. */
  doomed: Set<number>;
}

export interface CrazyView {
  ghost?: GhostBalloon;
  /** 풍선이 이 사람 눈에 어떻게 보이는지. 아직 못 봤으면 null, 잘못 봤으면 때와 길이가 조금 다르다. */
  see?: (balloon: CrazyBalloon) => { at: number; reach: number } | null;
  /** 날아오는 응가를 아직 못 봤는지. */
  miss?: (toss: CrazyToss) => boolean;
}

export function forecast(match: CrazyMatch, view: CrazyView = {}): CrazyForecast {
  const { tick, tune } = match, jet = Math.round(tune.jet * CRAZY_TPS), until = tick + AHEAD, blocks = [...match.blocks];
  const danger: number[][] = blocks.map(() => []), open = blocks.map((kind) => (kind === BLOCK.none ? [-Infinity, Infinity] : []));
  const mark = (cell: number, from: number, to: number) => { if (from < to) danger[cell].push(from, to); };
  const poops = match.poops.map(({ x, z, from, until: end, cracked }) => ({ x, z, from, until: end, cracked, gone: false }));
  /** 그 칸의 블록이 부서진다. 응가라면 남은 가스도 그때 걷힌다. */
  const clear = (cell: number, at: number) => {
    const poop = blocks[cell] === BLOCK.poop ? poops.find((o) => cellOf(o.x, o.z) === cell && !o.gone) : undefined;
    if (poop) { poop.until = Math.min(poop.until, at); poop.gone = true; }
    blocks[cell] = BLOCK.none;
    open[cell].push(at, Infinity);
  };
  const held = new Map<number, { boom: number; pass: number }>(), doomed = new Set<number>();

  for (const j of match.jets) eachArmCell(j.x, j.z, j.arms, (cell) => mark(cell, -Infinity, j.until));

  let balloons = match.balloons.flatMap((b) => {
    const seen = view.see ? view.see(b) : b;
    return seen ? [{ x: b.x, z: b.z, reach: seen.reach, at: Math.max(seen.at, tick + 1), pass: b.pass }] : [];
  });
  if (view.ghost) balloons.push({ ...view.ghost });
  // 줄기가 남은 칸의 풍선은 바로 터진다. 창문 방구는 풍선을 터뜨리지 않으므로 이 뒤에 적는다.
  for (const b of balloons) if (danger[cellOf(b.x, b.z)].some((end, i) => i % 2 === 1 && end > tick + 1)) b.at = tick + 1;
  for (const puff of match.puffs) if (puff.from <= tick) for (let z = 0; z < puff.len; z++) mark(cellOf(puff.x, z), -Infinity, puff.until);
  let tosses = match.tosses.filter((toss) => !view.miss?.(toss)), puffs = match.puffs.filter((puff) => puff.from > tick);

  for (let now = tick; ;) {
    let t = until;
    for (const b of balloons) t = Math.min(t, b.at);
    for (const toss of tosses) t = Math.min(t, toss.at);
    for (const puff of puffs) t = Math.min(t, puff.from);
    if (ringTick(match, 0) < until) for (let ring = 0; ring <= 7; ring++) { const at = ringTick(match, ring); if (at > now) t = Math.min(t, at); }
    if (t >= until) break;
    now = t;
    for (const toss of tosses.filter((o) => o.at <= t)) {
      const spot = landing(blocks, balloons, toss, { x: toss.fromX, z: toss.fromZ }), cell = cellOf(spot.x, spot.z);
      blocks[cell] = BLOCK.poop;
      open[cell][open[cell].length - 1] = t;
      poops.push({ ...spot, from: t, until: t + Math.round(tune.poopGas * CRAZY_TPS), cracked: false, gone: false });
    }
    tosses = tosses.filter((o) => o.at > t);
    const first = balloons.filter((b) => b.at <= t);
    if (first.length > 0) {
      const blasts = chainBlasts(blocks, balloons, first), gone = new Set(blasts.map((b) => b.balloon));
      for (const { balloon, blast } of blasts) {
        held.set(cellOf(balloon.x, balloon.z), { boom: t, pass: balloon.pass });
        eachArmCell(balloon.x, balloon.z, blast.arms, (cell) => mark(cell, t, t + jet));
      }
      balloons = balloons.filter((b) => !gone.has(b));
      for (const [cell, strikes] of strikesOf(blasts)) {
        const poop = blocks[cell] === BLOCK.poop ? poops.find((o) => cellOf(o.x, o.z) === cell && !o.gone) : undefined;
        if (poop && !poopBreaks(poop, strikes, t)) { poop.cracked = true; continue; }
        doomed.add(cell);
        clear(cell, t);
      }
    }
    for (let ring = 0; ring <= 7; ring++) {
      if (ringTick(match, ring) !== t) continue;
      for (let cell = 0; cell < CRAZY_CELLS; cell++) {
        const kind = blocks[cell];
        if (kind !== BLOCK.none && kind !== BLOCK.wall && closeRing(cell % CRAZY_W, Math.floor(cell / CRAZY_W)) === ring) clear(cell, t);
      }
    }
    for (const puff of puffs.filter((o) => o.from <= t)) for (let z = 0, len = puffReach(blocks, puff.x); z < len; z++) mark(cellOf(puff.x, z), t, puff.until);
    puffs = puffs.filter((o) => o.from > t);
  }

  /** 블록이 없는 때에만 차는 방귀(응가 · 조여 오기). */
  const fill = (cell: number, from: number, to: number) => {
    for (let i = 0; i < open[cell].length; i += 2) mark(cell, Math.max(from, open[cell][i]), Math.min(to, open[cell][i + 1]));
  };
  for (const poop of poops) {
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = poop.x + dx, z = poop.z + dz, ring = Math.max(Math.abs(dx), Math.abs(dz));
        if (!inCrazy(x, z)) continue;
        if (ring === 0) mark(cellOf(x, z), poop.from, poop.until);
        else fill(cellOf(x, z), poop.from + (ring * CRAZY_FIXED.spread) / 2, poop.until);
      }
    }
  }
  if (ringTick(match, 0) < until) {
    for (let cell = 0; cell < CRAZY_CELLS; cell++) {
      const at = closeTick(match, cell % CRAZY_W, Math.floor(cell / CRAZY_W));
      if (at < until) fill(cell, at, Infinity);
    }
  }
  return { tick, danger: danger.map(merged), open, balloons: held, doomed };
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
