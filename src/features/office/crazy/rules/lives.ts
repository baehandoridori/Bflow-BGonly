/** 지기 · 다시 나오기 · 떨어지는 아이템 · 점수 · 승패. 방에서 고른 것(목숨의 수 · 점수전 · 재우기)이 갈리는 곳은 여기와 gas.ts 의 '조여 오는 때' 뿐이다. */
import { drawCrazy } from './create.ts';
import { closeTick, gasNow } from './gas.ts';
import { HELD, drawItem, powers } from './items.ts';
import { CRAZY_MAPS } from './maps.ts';
import { CRAZY_FIXED } from './tune.ts';
import { BLOCK, CRAZY_CELLS, CRAZY_STEP, CRAZY_TPS, CRAZY_W, CURSE, GAS, ITEM, cellOf, inCrazy } from './types.ts';
import type { CrazyEvent, CrazyMatch, CrazyPlayer } from './types.ts';
import { bodiesOn } from './walk.ts';

/** 점수전이 끝나는 틱. 점수전이 아니면 Infinity. 판을 빠르게 돌려도 실제 분은 그대로다. */
export const goalTick = ({ goal, pace }: Pick<CrazyMatch, 'goal' | 'pace'>): number => (goal.kind === 'time' ? Math.round(goal.count * 60 * CRAZY_TPS * pace) : Infinity);

export const teamScore = (match: CrazyMatch, team: number): number => match.players.reduce((sum, p) => sum + (p.team === team ? p.tally.score : 0), 0);

// ── 터져서 지기 ───────────────────────────────────────────────────────────────

/** 점수전의 점수: 손대서 터뜨린 사람, 저절로 터졌으면 가둔 사람의 것이다. 나나 우리 편을 터뜨렸으면 깎인다. */
function credit(match: CrazyMatch, p: CrazyPlayer, by: number, events: CrazyEvent[]): void {
  const seat = by >= 0 ? by : p.caughtBy;
  if (match.goal.kind !== 'time' || seat < 0) return;
  const { team, tally } = match.players[seat], n = team === p.team ? -1 : 1;
  tally.score += n;
  events.push({ t: 'score', seat, n });
}

/** 터졌다. 목숨이 남았으면 잠깐 떠났다가 다시 나온다. by 는 손댄 적의 자리이고, 저절로 터졌으면 -1 이다. */
export function lose(match: CrazyMatch, p: CrazyPlayer, by: number, events: CrazyEvent[]): void {
  credit(match, p, by, events);
  p.tally.fell++;
  if (match.goal.kind !== 'time') p.lives--;
  Object.assign(p, {
    state: match.goal.kind === 'time' || p.lives > 0 ? 'away' : 'out', outAt: match.tick, backAt: match.tick + CRAZY_FIXED.back,
    ride: 0, moving: false, colaUntil: 0, hush: 0, curse: CURSE.none,
  });
  // 가까운 창문으로 간다. 막 터진 순간에 연타하던 키가 곧바로 듣지 않게 1초 뒤부터 뀔 수 있다.
  p.window = CRAZY_MAPS[match.map].windows.reduce((best, x, i, all) => (Math.abs(x - p.x) < Math.abs(all[best] - p.x) ? i : best), 0);
  p.puffAt = match.tick + CRAZY_TPS;
  events.push({ t: 'popped', seat: p.seat, by });
  spill(match, p, events);
}

/** 아이템을 놓을 수 있는 칸: 블록 · 아이템 · 방귀 · 사람 · 풍선이 없다. 보물칸은 비워 둔다 — 차 있으면 해적 명훈카와가 나오지 못한다. */
function emptyCells(match: CrazyMatch): number[] {
  const gas = gasNow(match), { treasure } = CRAZY_MAPS[match.map];
  return match.blocks.flatMap((kind, cell) => {
    const x = cell % CRAZY_W, z = Math.floor(cell / CRAZY_W);
    return cell !== treasure && kind === BLOCK.none && match.items[cell] === ITEM.none && gas[cell] === GAS.none && bodiesOn(match, x, z) === 0
      && !match.balloons.some((b) => b.x === x && b.z === z) ? [cell] : [];
  });
}

/** 하나를 아무렇게나 골라 뺀다. */
export const pluck = <T>(match: CrazyMatch, list: T[]): T => list.splice(Math.floor(drawCrazy(match) * list.length), 1)[0];

/** 몸에 밴 것과 손에 든 것 가운데 몇 개가 빈 칸에 흩어진다. 아주 졌으면 판 어디로든, 다시 나올 사람이면 그 자리 둘레로 흘리고 나머지는 지닌다. */
function spill(match: CrazyMatch, p: CrazyPlayer, events: CrazyEvent[]): void {
  const pool = [...p.taken, ...p.hand], cells: number[] = [], back = p.state === 'away', empty = emptyCells(match);
  const far = (cell: number) => ((cell % CRAZY_W) - p.x) ** 2 + (Math.floor(cell / CRAZY_W) - p.z) ** 2;
  if (back) empty.sort((a, b) => far(a) - far(b) || a - b);
  for (let i = 0; i < CRAZY_FIXED.scatter && pool.length > 0 && empty.length > 0; i++) {
    const cell = back ? empty.shift()! : pluck(match, empty);
    match.items[cell] = pluck(match, pool);
    cells.push(cell);
  }
  if (back) {
    p.taken = pool.filter((item) => !HELD.includes(item)); p.hand = pool.filter((item) => HELD.includes(item));
    powers(p);
  }
  if (cells.length > 0) events.push({ t: 'scatter', seat: p.seat, cells });
}

// ── 다시 나오기 ───────────────────────────────────────────────────────────────

/** 이만큼 안에 조여 올 칸으로는 나오지 않는다(틱) · 적어도 이만큼은 돌아다닐 수 있는 칸이어야 한다. */
const SOON = 4 * CRAZY_TPS, ROOM = 4;

/** 걸어 들어갈 수 있는 칸인지: 블록도 풍선도 없다. */
export const vacantCell = (match: CrazyMatch, x: number, z: number): boolean => inCrazy(x, z) && match.blocks[cellOf(x, z)] === BLOCK.none && !match.balloons.some((b) => b.x === x && b.z === z);

/** 풍선을 놓고도 피할 데가 있는 칸인지: 거기서 걸어 닿는 빈 칸이 넉넉하다. */
export function roomy(match: CrazyMatch, cell: number): boolean {
  const seen = new Set([cell]);
  for (const at of seen) for (let dir = 1; dir <= 4 && seen.size < ROOM; dir++) {
    const x = (at % CRAZY_W) + CRAZY_STEP[dir][0], z = Math.floor(at / CRAZY_W) + CRAZY_STEP[dir][1];
    if (vacantCell(match, x, z)) seen.add(cellOf(x, z));
  }
  return seen.size >= ROOM;
}

/** 다시 나올 칸: 시작 자리에서 가까운 차례로, 방귀가 없고 곧 조여 오지 않으며 풍선을 놓고도 피할 데가 있는 칸. */
function backCell(match: CrazyMatch, p: CrazyPlayer): number {
  const [hx, hz] = CRAZY_MAPS[match.map].spawns[p.spot], gas = gasNow(match);
  const closes = (cell: number): number => closeTick(match, cell % CRAZY_W, Math.floor(cell / CRAZY_W));
  const far = (cell: number): number => ((cell % CRAZY_W) - hx) ** 2 + (Math.floor(cell / CRAZY_W) - hz) ** 2;
  const open = Array.from({ length: CRAZY_CELLS }, (_, cell) => cell).filter((cell) => vacantCell(match, cell % CRAZY_W, Math.floor(cell / CRAZY_W))).sort((a, b) => far(a) - far(b) || a - b);
  // 온 판이 방귀면 가장 늦게 찬 칸이다.
  return open.find((cell) => gas[cell] === GAS.none && closes(cell) > match.tick + SOON && roomy(match, cell))
    ?? open.reduce((best, cell) => (closes(cell) > closes(best) ? cell : best), open[0] ?? cellOf(hx, hz));
}

/** 떠나 있던 사람이 때가 되면 다시 나온다. 나온 뒤 잠깐은 갇히지 않는다. */
export function comeBack(match: CrazyMatch, events: CrazyEvent[]): void {
  for (const p of match.players) {
    if (p.state !== 'away' || match.tick < p.backAt) continue;
    const cell = backCell(match, p), x = cell % CRAZY_W, z = Math.floor(cell / CRAZY_W);
    Object.assign(p, { state: 'on', x, z, face: 2, safeUntil: match.tick + CRAZY_FIXED.backSafe, flushed: cell, want: 0, aim: 0, push: 0, slide: 0 });
    events.push({ t: 'back', seat: p.seat, x, z });
  }
}

/**
 * 다시 나오는 판과 재우는 판은 길어서 상자가 먼저 동난다. 그러면 빈 칸에 아이템이 하나씩 떨어진다: 바닥에 사람 수의 반만큼 있을 때까지, 사람이 많을수록 자주.
 * 이것이 없으면 뒤로 갈수록 모두 처음처럼 약해진다.
 */
export function restock(match: CrazyMatch, events: CrazyEvent[]): void {
  const { goal, players, tick } = match, count = players.length;
  if ((goal.kind === 'lives' && goal.count === 1 && !match.boss) || tick % Math.round(CRAZY_FIXED.gift / count) !== 0) return;
  const boxes = match.blocks.filter((kind) => kind === BLOCK.box || kind === BLOCK.drawer).length;
  if (boxes >= count * 2 || match.items.filter((item) => item !== ITEM.none).length >= Math.ceil(count / 2)) return;
  const cells = emptyCells(match).filter((cell) => closeTick(match, cell % CRAZY_W, Math.floor(cell / CRAZY_W)) > tick + SOON);
  if (cells.length === 0) return;
  const cell = pluck(match, cells);
  match.items[cell] = drawItem(match);
  events.push({ t: 'gift', x: cell % CRAZY_W, z: Math.floor(cell / CRAZY_W) });
}

// ── 승패 ──────────────────────────────────────────────────────────────────────

/** 값이 가장 큰 편들. */
function top(teams: readonly number[], value: (team: number) => number): number[] {
  const best = Math.max(...teams.map(value));
  return teams.filter((team) => value(team) === best);
}

/**
 * 한 편만 남았으면 끝이다. 마지막 편들이 같은 순간에 터졌으면 적을 더 많이 가둔 쪽이 이긴다. 점수전은 때가 되면 끝나고, 점수가 높은 쪽 ·
 * 덜 터진 쪽의 차례로 가린다. 재우는 판은 거대 명훈카와가 잠들면 이기고, 그 전에 모두 지면 진다.
 */
export function judge(match: CrazyMatch, events: CrazyEvent[]): void {
  const sum = (team: number, value: (p: CrazyPlayer) => number) => match.players.reduce((all, p) => all + (p.team === team ? value(p) : 0), 0);
  const teamsOf = (list: readonly CrazyPlayer[]) => [...new Set(list.map((p) => p.team))];
  let left: number[];
  if (match.boss) {
    if (match.boss.act !== 'sleep' && match.players.some((p) => p.state !== 'out')) return;
    left = [match.boss.act === 'sleep' ? 0 : 1];
  } else if (match.goal.kind === 'time') {
    if (match.tick < goalTick(match)) return;
    left = top(top(teamsOf(match.players), (team) => teamScore(match, team)), (team) => -sum(team, (p) => p.tally.fell));
  } else {
    left = teamsOf(match.players.filter((p) => p.state !== 'out'));
    if (left.length > 1) return;
    if (left.length === 0) left = top(teamsOf(match.players.filter((p) => p.outAt === match.tick)), (team) => sum(team, (p) => p.tally.caught));
  }
  const winner = left.length === 1 ? left[0] : -1;
  match.over = { at: match.tick, winner };
  events.push({ t: 'over', winner });
}
