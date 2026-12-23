/** 지기 · 다시 나오기 · 떨어지는 아이템 · 점수 · 승패. 방에서 고른 것(목숨의 수 · 점수전 · 재우기)이 갈리는 곳은 여기와 gas.ts 의 '조여 오는 때' 뿐이다. */
import { drawCrazy } from './create.ts';
import { closeTick, gasNow } from './gas.ts';
import { HELD, drawItem, powers } from './items.ts';
import { CRAZY_MAPS } from './maps.ts';
import { CRAZY_FIXED } from './tune.ts';
import { BLOCK, CRAZY_CELLS, CRAZY_STEP, CRAZY_TPS, CRAZY_W, CURSE, GAS, ITEM, cellFar, cellOf, inCrazy } from './types.ts';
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

/** 아이템을 놓을 수 있는 칸: 블록 · 아이템 · 방귀 · 사람 · 풍선 · 바나나 껍질이 없다. 보물칸은 비워 둔다 — 차 있으면 해적 명훈카와가 나오지 못한다. */
function emptyCells(match: CrazyMatch): number[] {
  const gas = gasNow(match), { treasure } = CRAZY_MAPS[match.map];
  return match.blocks.flatMap((kind, cell) => {
    const x = cell % CRAZY_W, z = Math.floor(cell / CRAZY_W);
    return cell !== treasure && kind === BLOCK.none && match.items[cell] === ITEM.none && gas[cell] === GAS.none && bodiesOn(match, x, z) === 0
      && ![...match.balloons, ...match.peels].some((one) => one.x === x && one.z === z) ? [cell] : [];
  });
}

/** 하나를 아무렇게나 골라 뺀다. */
export const pluck = <T>(match: CrazyMatch, list: T[]): T => list.splice(Math.floor(drawCrazy(match) * list.length), 1)[0];

/** 몸에 밴 것과 손에 든 것 가운데 몇 개가 빈 칸에 흩어진다. 아주 졌으면 판 어디로든, 다시 나올 사람이면 그 자리 둘레로 흘리고 나머지는 지닌다. */
function spill(match: CrazyMatch, p: CrazyPlayer, events: CrazyEvent[]): void {
  const pool = [...p.taken, ...p.hand], cells: number[] = [], back = p.state === 'away', empty = emptyCells(match);
  const far = (cell: number) => cellFar(cell, p.x, p.z);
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
  const far = (cell: number): number => cellFar(cell, hx, hz);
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

// ── 빈 칸에 떨어지는 아이템 ───────────────────────────────────────────────────

/** 지닌 아이템의 수: 몸에 밴 것 · 손에 든 것 · 탈것. */
const holding = ({ taken, hand, ride }: CrazyPlayer): number => taken.length + hand.length + (ride === 0 ? 0 : 1);

/** 남은 사람(left) 가운데 가장 뒤처진 사람: 지닌 것이 가장 적은 사람이고, 여럿이면 하나를 뽑는다. 팀전이면 밀리는 편(남은 목숨 · 점수가 적은 쪽)에서 찾는다. 모두 같으면 없다. */
function behind(match: CrazyMatch, left: readonly CrazyPlayer[]): CrazyPlayer | null {
  const standing = (team: number): number => (match.goal.kind === 'time' ? teamScore(match, team) : left.reduce((sum, p) => sum + (p.team === team ? p.lives : 0), 0));
  const low = match.mode === 'team' ? top(teamsOf(left), (team) => -standing(team)) : teamsOf(left), pool = left.filter((p) => low.includes(p.team));
  const least = Math.min(...pool.map(holding)), last = pool.filter((p) => holding(p) === least);
  return last.length === left.length ? null : pluck(match, last);
}

/**
 * 남은 사람마다 하나씩, 조금 걸어가면 되는 빈 칸에 아이템이 떨어지고, 가장 뒤처진 사람의 바로 곁에는 덤이 더 떨어진다. 다시 나올 사람의 몫은
 * 나올 자리 곁이다. 그런 칸이 없으면 아무 빈 칸이고, 곧 조여 올 칸에는 떨어지지 않는다.
 */
export function rain(match: CrazyMatch, events: CrazyEvent[]): void {
  const left = match.players.filter((p) => p.state !== 'out'), last = behind(match, left);
  const cells: number[] = [], empty = emptyCells(match).filter((cell) => closeTick(match, cell % CRAZY_W, Math.floor(cell / CRAZY_W)) > match.tick + SOON);
  for (const [i, p] of (last ? [...left, ...Array.from({ length: match.tune.giftMore }, () => last)] : left).entries()) {
    const at = p.state === 'away' ? backCell(match, p) : -1, x = at < 0 ? p.x : at % CRAZY_W, z = at < 0 ? p.z : Math.floor(at / CRAZY_W);
    const free = empty.filter((cell) => !cells.includes(cell)), within = (far: number): number[] => free.filter((cell) => {
      const steps = Math.abs((cell % CRAZY_W) - x) + Math.abs(Math.floor(cell / CRAZY_W) - z);
      return steps >= CRAZY_FIXED.giftNear && steps <= far;
    });
    const item = drawItem(match);
    if (free.length === 0 || item === ITEM.none) break;
    const spots = [within(i < left.length ? CRAZY_FIXED.giftFar : CRAZY_FIXED.moreFar), within(CRAZY_FIXED.giftFar), free].find((list) => list.length > 0)!, cell = pluck(match, spots);
    match.items[cell] = item;
    cells.push(cell);
  }
  if (cells.length > 0) events.push({ t: 'gift', cells, more: Math.max(0, cells.length - left.length), to: last?.seat ?? -1 });
}

/** 상자가 얼마 남지 않으면 조절판의 간격마다 한 차례씩 떨어진다. 이것이 없으면 상자가 동난 뒤로 주울 것이 끊겨, 뒤진 사람이 따라잡을 길이 없다. */
export function restock(match: CrazyMatch, events: CrazyEvent[]): void {
  const { gifts, giftGap, giftFrom } = match.tune, boxes = (blocks: readonly number[]) => blocks.filter((kind) => kind === BLOCK.box || kind === BLOCK.drawer).length;
  if (gifts && match.tick % Math.round(giftGap * CRAZY_TPS) === 0 && boxes(match.blocks) <= boxes(CRAZY_MAPS[match.map].blocks) * giftFrom) rain(match, events);
}

// ── 승패 ──────────────────────────────────────────────────────────────────────

const teamsOf = (list: readonly CrazyPlayer[]): number[] => [...new Set(list.map((p) => p.team))];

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
