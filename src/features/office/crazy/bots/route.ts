/**
 * 길 찾기: '칸 × 안전한 때'를 마디로 하는 가장 이른 길. 같은 칸도 줄기가 지나가기 전과 뒤가 다른 마디라, 기다렸다 건너가는 길까지 찾는다.
 * 칸 사이를 건너는 순간(몸의 가운데가 넘어가는 때)에 두 칸이 모두 안전해야 한다.
 */
import { BLOCK, CRAZY_CELLS, CRAZY_H, CRAZY_STEP, CRAZY_TPS, CRAZY_W, cellOf } from '../rules/types.ts';
import type { CrazyMatch } from '../rules/types.ts';
import { speedOf } from '../rules/walk.ts';
import type { CrazyForecast } from './forecast.ts';

/** 한 칸에서 따로 보는 안전한 때의 수. */
const MAX = 4;
/** 이만큼(5초) 더 버틸 수 있는 자리를 숨을 곳으로 친다. */
const REFUGE = 300;
/** 이보다 먼 앞날의 길은 찾지 않는다. */
const FAR = 480;

/** 한 걸음: 그 칸으로 떠날 수 있는 틱. */
export interface CrazyHop { cell: number; depart: number }

export class CrazyRoutes {
  readonly tick: number;
  /** 한 칸을 걷는 틱. */
  readonly step: number;
  /** 마디마다 가장 일찍 닿는 때(못 닿으면 Infinity)와 거기서 버틸 수 있는 때. */
  readonly at = new Float64Array(CRAZY_CELLS * MAX).fill(Infinity);
  readonly end = new Float64Array(CRAZY_CELLS * MAX);
  private readonly from = new Int16Array(CRAZY_CELLS * MAX).fill(-1);
  private readonly depart = new Float64Array(CRAZY_CELLS * MAX);
  private readonly calm: (number[] | undefined)[] = new Array(CRAZY_CELLS);
  private readonly heap: number[] = [];
  private readonly match: CrazyMatch;
  private readonly cast: CrazyForecast;
  private readonly seat: number;
  private readonly lead: number;

  /** lead: 위험이 오기 몇 틱 앞까지 비키고 싶은지. */
  constructor(match: CrazyMatch, cast: CrazyForecast, seat: number, lead: number) {
    this.match = match; this.cast = cast; this.seat = seat; this.lead = lead;
    const p = match.players[seat];
    this.tick = match.tick;
    this.step = CRAZY_TPS / Math.max(0.5, speedOf(match, { ...p, aim: 0 }));
    const x = Math.round(p.x), z = Math.round(p.z), ox = p.x - x, oz = p.z - z, start = cellOf(x, z);
    // 지금 선 자리. 이미 위험한 칸이면(무적으로 서 있을 때 등) 머물 수 없는 마디로 두고 어디로든 나가게 한다.
    const windows = this.windows(start);
    let index = 0;
    while (index * 2 < windows.length && !(windows[index * 2] <= this.tick && this.tick < windows[index * 2 + 1])) index++;
    const trapped = index * 2 >= windows.length;
    if (trapped) index = 0;
    const leave = trapped ? this.tick : windows[index * 2 + 1];
    this.reach(start * MAX + index, this.tick + (Math.abs(ox) + Math.abs(oz)) * this.step, leave, this.tick, -1);
    // 두 칸 사이에 있으면 걸친 쪽 칸으로는 가운데를 거치지 않고 바로 간다(아직 위험하면 그 자리에서 기다렸다가).
    const until = trapped ? Infinity : leave;
    if (Math.abs(ox) > 0.02) this.lean(x + Math.sign(ox), z, 0.5 - Math.abs(ox) + Math.abs(oz), until);
    if (Math.abs(oz) > 0.02) this.lean(x, z + Math.sign(oz), 0.5 - Math.abs(oz) + Math.abs(ox), until);
    this.spread(trapped ? start * MAX : -1);
  }

  /** 그 칸이 비어 있고 안전한 때 [시작, 끝, …]. */
  private windows(cell: number): number[] {
    const known = this.calm[cell];
    if (known) return known;
    const { cast, seat, lead, match } = this, out: number[] = [], safe = match.players[seat].safeUntil;
    const balloon = cast.balloons.get(cell), shut = balloon && (balloon.pass & (1 << seat)) === 0 ? balloon.boom : -Infinity;
    const spans = cast.danger[cell], open = cast.open[cell];
    for (let i = 0; i < open.length && out.length < MAX * 2; i += 2) {
      let from = Math.max(open[i], shut);
      const to = open[i + 1];
      for (let k = 0; k < spans.length && from < to; k += 2) {
        if (spans[k + 1] <= from || spans[k + 1] <= safe) continue;
        const next = Math.max(spans[k], safe) - lead;
        if (next >= to) break;
        if (next > from) out.push(from, next);
        from = spans[k + 1] + 1;
      }
      if (from < to) out.push(from, to);
    }
    if (out.length > MAX * 2) out.length = MAX * 2;
    return (this.calm[cell] = out);
  }

  private lean(x: number, z: number, crossing: number, until: number): void {
    if (x < 0 || z < 0 || x >= CRAZY_W || z >= CRAZY_H) return;
    const cell = cellOf(x, z), windows = this.windows(cell), walk = crossing * this.step;
    for (let w = 0; w * 2 < windows.length; w++) {
      const cross = Math.max(this.tick + walk, windows[w * 2]), at = cross + this.step / 2;
      if (cross > until) return;
      if (at < windows[w * 2 + 1]) this.reach(cell * MAX + w, at, windows[w * 2 + 1], cross - walk, -1);
    }
  }

  private reach(state: number, at: number, end: number, depart: number, from: number): void {
    if (at >= this.at[state]) return;
    this.at[state] = at; this.end[state] = end; this.depart[state] = depart; this.from[state] = from;
    // 작은 힙에 넣는다(같은 마디가 두 번 들어가면 늦은 쪽은 꺼낼 때 버려진다).
    const { heap } = this;
    let i = heap.length / 2;
    heap.push(at, state);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (heap[up * 2] <= heap[i * 2]) break;
      this.swap(up, i);
      i = up;
    }
  }

  private swap(a: number, b: number): void {
    const { heap } = this, at = heap[a * 2], state = heap[a * 2 + 1];
    heap[a * 2] = heap[b * 2]; heap[a * 2 + 1] = heap[b * 2 + 1];
    heap[b * 2] = at; heap[b * 2 + 1] = state;
  }

  private pop(): number {
    const { heap } = this, at = heap[0], state = heap[1], last = heap.length / 2 - 1;
    this.swap(0, last);
    heap.length -= 2;
    for (let i = 0; ;) {
      let low = i;
      for (const child of [i * 2 + 1, i * 2 + 2]) if (child < last && heap[child * 2] < heap[low * 2]) low = child;
      if (low === i) break;
      this.swap(low, i);
      i = low;
    }
    return at > this.at[state] ? -1 : state;
  }

  private spread(trapped: number): void {
    const half = this.step / 2;
    while (this.heap.length > 0) {
      const state = this.pop();
      if (state < 0) continue;
      const at = this.at[state], end = this.end[state], cell = (state / MAX) | 0, x = cell % CRAZY_W, z = (cell / CRAZY_W) | 0;
      if (at > this.tick + FAR) return;
      for (let dir = 1; dir <= 4; dir++) {
        const nx = x + CRAZY_STEP[dir][0], nz = z + CRAZY_STEP[dir][1];
        if (nx < 0 || nz < 0 || nx >= CRAZY_W || nz >= CRAZY_H) continue;
        const next = cellOf(nx, nz), windows = this.windows(next);
        for (let w = 0; w * 2 < windows.length; w++) {
          const cross = Math.max(at + half, windows[w * 2]);
          if (cross > end && state !== trapped) break;
          if (cross + half < windows[w * 2 + 1]) this.reach(next * MAX + w, cross + half, windows[w * 2 + 1], cross - half, state);
        }
      }
    }
  }

  /** 그 칸에서 오래 버틸 수 있는 마디 가운데 가장 일찍 닿는 것. 없으면 -1. */
  refuge(cell: number): number {
    for (let w = 0; w < MAX; w++) if (this.at[cell * MAX + w] < Infinity && this.end[cell * MAX + w] >= this.tick + REFUGE) return cell * MAX + w;
    return -1;
  }

  /** 그만큼의 틱 안에 닿을 수 있는 숨을 곳의 수. */
  refuges(within = Infinity): number {
    let count = 0;
    for (let cell = 0; cell < CRAZY_CELLS; cell++) {
      if (this.match.blocks[cell] === BLOCK.wall) continue;
      const state = this.refuge(cell);
      if (state >= 0 && this.at[state] <= this.tick + within) count++;
    }
    return count;
  }

  /** 가서 잠깐(stay 틱) 머물 수 있는 가장 이른 마디. 없으면 -1. */
  visit(cell: number, stay: number): number {
    for (let state = cell * MAX; state < (cell + 1) * MAX; state++) if (this.at[state] < Infinity && this.end[state] >= this.at[state] + stay) return state;
    return -1;
  }

  /** 가장 가까운 숨을 곳. 하나도 없으면 가장 오래 버틸 수 있는 마디(없으면 -1). */
  nearest(): number {
    let best = -1, score = -Infinity;
    for (let state = 0; state < this.at.length; state++) {
      if (this.at[state] === Infinity) continue;
      const value = Math.min(this.end[state] - this.tick, REFUGE) * 1000 - (this.at[state] - this.tick);
      if (value > score) { score = value; best = state; }
    }
    return best;
  }

  /** 그 칸에 위험이 오기 전에 바로 닿는 마디. 바닥의 아이템은 줄기가 지나가면 타 버리므로 이때만 줍는다. */
  direct(cell: number): number {
    const first = this.windows(cell);
    return first.length > 0 && first[0] <= this.tick && this.at[cell * MAX] < Infinity ? cell * MAX : -1;
  }

  /** 그 마디까지의 걸음. */
  path(state: number): CrazyHop[] {
    const out: CrazyHop[] = [];
    for (let s = state; s >= 0; s = this.from[s]) out.push({ cell: (s / MAX) | 0, depart: this.depart[s] });
    return out.reverse();
  }

  static cell(state: number): number { return (state / MAX) | 0; }
  static states(cell: number): number[] { return [0, 1, 2, 3].map((w) => cell * MAX + w); }
}
