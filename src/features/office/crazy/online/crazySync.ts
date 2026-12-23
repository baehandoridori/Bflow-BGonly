/**
 * 판 맞추기: 이 PC 가 가진 판 두 벌과 모두의 키. 화면 · 통로 · 시계를 모르는 셈이다.
 *
 * - **확정된 판(sure)**: 방장이 도장을 찍은 데까지. 모두의 PC 에서 끝자리까지 같다.
 * - **보이는 판(show)**: 확정된 판에서 지금까지 앞당겨 돌린 것. 남의 키가 아직 안 왔으면 '아까 누르던 키를 계속 누른다'고 치고, 늦게 온 키가
 *   다르면 확정된 판에서부터 다시 돌려 고친다(mend).
 *
 * 흉내에서 판이 갈렸던 빈틈 둘을 막는 규칙(설계 문서 2026-12-23-crazy-arcade-online.md §7):
 *  1. 도장에는 때와 함께 자리마다 몇 번째 키까지 넣었는지(have)를 적는다. 그 뒤 번호의 키가 도장 안의 때로 오면 버리지 않고 도장 바로 뒤로 민다.
 *     방장이 민 키는 다음 도장(late)에 실어 모두가 같은 때로 옮긴다.
 *  2. 키에는 자리마다 번호가 있고, 번호가 건너뛰면 빠진 것이 올 때까지 넣지 않는다.
 * 방장이 바뀌거나 자리를 맡은 사람이 바뀔 때 갈리지 않게 하는 것 둘:
 *  3. 키마다 누른 사람이 처음 보낸 때(raw)를 남긴다. 방장이 바뀌면 앞 방장이 민 것은 잊고 그것부터 다시 센다.
 *  4. 번호는 자리를 맡은 동안(stint)의 것이다. 표가 다른 키는 넣지 않고 두었다가, 그 표를 준 판이 오면 그때 넣는다.
 */
import { stepCrazy } from '../rules/step.ts';
import type { CrazyEvent, CrazyInput, CrazyMatch } from '../rules/types.ts';
import { crazyMark, unpackInput } from './crazyWire.ts';
import type { CrazyKey, CrazyLanePack, CrazyLate, CrazySeal, CrazyWorld } from './crazyWire.ts';

/** 확정된 판보다 이만큼 앞선 키부터 지운다(틱). 방장이 바뀌면 확정된 데가 앞으로 돌아갈 수 있어 넉넉히 남긴다. */
const KEEP = 900;
/** 보낸 지 이만큼 지난 때까지 도장이 찍혔는데도 거기에 들지 않은 내 키는 가다가 사라진 것으로 본다(틱). */
const LOST = 15;
/** 표가 다른 키를 이만큼까지 둔다. */
const STRAYS = 200;

/**
 * 키 하나. tick 은 지금 방장이 정한 때이고 raw 는 누른 사람이 처음 보낸 때다 — 방장이 바뀌면 앞 방장이 민 것은 잊고 raw 부터 다시 센다(다시 보낼 때도
 * raw 를 보낸다). since 는 보낸(다시 보냈으면 그) 틱이다.
 */
interface Key { n: number; tick: number; raw: number; v: number; since: number }

/** 자리 하나의 키. keys[i] 는 (gone + i) 번째 키다. */
class Lane {
  stint: number;
  gone: number;
  held: number;
  keys: Key[];
  /** 번호가 건너뛰어 기다리는 키 · 아직 안 온 키의 때를 방장이 먼저 알려 준 것. */
  wait = new Map<number, Key>();
  fix = new Map<number, number>();
  /** 마지막 도장에 든 키의 수. */
  heard: number;

  constructor({ stint, gone, held, keys }: CrazyLanePack) {
    this.stint = stint; this.gone = gone; this.held = held; this.heard = gone;
    this.keys = keys.map(([tick, v], i) => ({ n: gone + i, tick, raw: tick, v, since: tick }));
  }

  get count(): number { return this.gone + this.keys.length; }
  get last(): number { return this.keys.length > 0 ? this.keys[this.keys.length - 1].tick : -1; }
  /** 가장 나중에 누른 것. */
  get now(): number { return this.keys.length > 0 ? this.keys[this.keys.length - 1].v : this.held; }

  /** 그 틱에 누르고 있던 것. */
  at(tick: number): number {
    for (let i = this.keys.length - 1; i >= 0; i--) if (this.keys[i].tick <= tick) return this.keys[i].v;
    return this.held;
  }

  /** 그 틱 앞의 키가 몇 개인지(지운 것까지). */
  before(tick: number): number {
    let k = this.keys.length;
    while (k > 0 && this.keys[k - 1].tick >= tick) k--;
    return this.gone + k;
  }

  /** n 번째부터의 키가 모두 tick 뒤에, 하나씩 차례로 먹게 민다. 달라졌으면 참. */
  pushBack(n: number, tick: number): boolean {
    let moved = false;
    for (let i = Math.max(0, n - this.gone); i < this.keys.length; i++) {
      const at = Math.max(tick, i > 0 ? this.keys[i - 1].tick + 1 : 0);
      if (this.keys[i].tick < at) { this.keys[i].tick = at; moved = true; }
    }
    return moved;
  }

  trim(tick: number): void {
    let k = 0;
    while (k < this.keys.length && this.keys[k].tick < tick) k++;
    if (k > 0) { this.held = this.keys[k - 1].v; this.gone += k; this.keys.splice(0, k); }
  }

  /** 그 틱부터의 것만 남긴 꾸러미. */
  pack(tick: number): CrazyLanePack {
    const gone = this.before(tick), k = gone - this.gone;
    return { stint: this.stint, gone, held: k > 0 ? this.keys[k - 1].v : this.held, keys: this.keys.slice(k).map((key) => [key.tick, key.v] as const) };
  }
}

/** 고쳐 돌리며 다시 나온 일. */
export interface CrazyReplayed { tick: number; event: CrazyEvent }

export class CrazySync {
  sure: CrazyMatch;
  show: CrazyMatch;
  private lanes: Lane[];
  /** 아직 넣지 못한 도장(번호 차례)과, 다음에 넣을(방장이면 찍을) 도장의 번호. */
  private seals: CrazySeal[] = [];
  private turn: number;
  /** 방장: 어디까지 도장을 찍었나 · 그 뒤로 때를 민 키. */
  private sealed: number;
  private late: CrazyLate[] = [];
  private dirty = false;
  /** 고치기를 기다리는 동안 확정된 틱의 일. 다음 mend() 가 함께 돌려준다. */
  private passed: CrazyReplayed[] = [];
  private strays: CrazyKey[] = [];

  constructor(world: CrazyWorld, turn = 0) {
    this.sure = world.match; this.show = structuredClone(world.match);
    this.lanes = world.lanes.map((lane) => new Lane(lane));
    this.turn = turn; this.sealed = this.sure.tick;
  }

  get seal(): number { return this.sealed; }
  get nextSeal(): number { return this.turn; }
  stint(seat: number): number { return this.lanes[seat].stint; }
  count(seat: number): number { return this.lanes[seat].count; }

  private inputs(match: CrazyMatch): CrazyInput[] {
    // 끝난 판은 모두 손을 뗀 채로 돈다.
    return this.lanes.map((lane) => unpackInput(match.over ? 0 : lane.at(match.tick)));
  }

  // ── 앞으로 ──────────────────────────────────────────────────────────────────

  /** 이 PC 가 누르는 자리(나, 방장이면 연습 상대까지)의 지금 키. 앞과 다를 때만 새 키가 되고, 모두에게 보낼 그것을 돌려준다. */
  press(seat: number, v: number): CrazyKey | null {
    const lane = this.lanes[seat], { tick } = this.show;
    if (lane.now === v) return null;
    const at = Math.max(tick, lane.last + 1), key: Key = { n: lane.count, tick: at, raw: at, v, since: tick };
    lane.keys.push(key);
    return [seat, key.n, at, v, lane.stint];
  }

  /** 보이는 판을 한 틱 앞으로. 고칠 것이 있으면 mend() 를 먼저 부른다. */
  step(): CrazyEvent[] { return stepCrazy(this.show, this.inputs(this.show)); }

  /** 늦게 온 것이 있으면 확정된 판에서부터 다시 돌려 보이는 판을 고치고, 그 사이의 일을 모두 돌려준다. 고칠 것이 없으면 null. */
  mend(): CrazyReplayed[] | null {
    if (!this.dirty) return null;
    const until = Math.max(this.show.tick, this.sure.tick), match = structuredClone(this.sure), out = this.passed;
    while (match.tick < until) for (const event of stepCrazy(match, this.inputs(match))) out.push({ tick: match.tick, event });
    this.show = match; this.dirty = false; this.passed = [];
    return out;
  }

  // ── 키 받기 ─────────────────────────────────────────────────────────────────

  /** 남이 누른 키들. leading: 내가 방장이라, 도장보다 늦은 것은 도장 바로 뒤로 밀고 적어 둔다. */
  take(list: readonly CrazyKey[], leading: boolean): void {
    for (const one of list) {
      const [seat, n, tick, v, stint] = one, lane = this.lanes[seat];
      if (!lane) continue;
      if (stint !== lane.stint) { this.strays.push(one); if (this.strays.length > STRAYS) this.strays.shift(); continue; }
      if (n < lane.count) continue; // 이미 받은 것(다시 보낸 것)
      if (!lane.wait.has(n)) lane.wait.set(n, { n, tick, raw: tick, v, since: tick });
      for (let key = lane.wait.get(lane.count); key; key = lane.wait.get(lane.count)) {
        lane.wait.delete(key.n);
        const fixed = lane.fix.get(key.n);
        if (fixed !== undefined) { key.tick = fixed; lane.fix.delete(key.n); }
        else if (leading) {
          const at = Math.max(key.tick, this.sealed, lane.last + 1);
          if (at !== key.tick) { key.tick = at; this.late.push([seat, key.n, at]); }
        }
        lane.keys.push(key);
        if (key.tick < this.show.tick) this.dirty = true;
      }
    }
  }

  // ── 도장 ────────────────────────────────────────────────────────────────────

  private settle(tick: number): void {
    while (this.sure.tick < tick) {
      const events = stepCrazy(this.sure, this.inputs(this.sure));
      if (this.dirty) for (const event of events) this.passed.push({ tick: this.sure.tick, event });
    }
    if (this.show.tick < this.sure.tick) this.dirty = true;
    for (const lane of this.lanes) lane.trim(tick - KEEP);
  }

  /** 방장: 그 틱 앞까지를 확정하고, 모두에게 보낼 도장을 준다. */
  stamp(tick: number): CrazySeal {
    const have = this.lanes.map((lane) => lane.heard = lane.before(tick)), { late } = this;
    this.late = []; this.sealed = tick;
    this.settle(tick);
    return { no: this.turn++, tick, have, late, mark: crazyMark(this.sure) };
  }

  /**
   * 방장의 도장을 받아, 넣을 수 있는 데까지 넣는다. wait: 빠진 도장이나 키가 있어 기다린다. split: 확정된 판이 방장의 것과 갈렸다 — 방장의 판을 다시
   * 받아야 한다. seal 없이 부르면 기다리던 것만 다시 본다.
   */
  follow(seal?: CrazySeal): 'ok' | 'wait' | 'split' {
    if (seal && seal.no >= this.turn && !this.seals.some((one) => one.no === seal.no)) { this.seals.push(seal); this.seals.sort((a, b) => a.no - b.no); }
    for (let next = this.seals[0]; next; next = this.seals[0]) {
      const { no, tick, have, late, mark } = next;
      if (no !== this.turn || this.lanes.some((lane, seat) => lane.count < (have[seat] ?? 0))) return 'wait';
      for (const [seat, n, at] of late) this.retime(seat, n, at);
      this.lanes.forEach((lane, seat) => { lane.heard = have[seat] ?? 0; if (lane.pushBack(lane.heard, tick)) this.dirty = true; });
      this.seals.shift(); this.turn = no + 1;
      this.settle(tick);
      if (this.sure.tick === tick && crazyMark(this.sure) !== mark) return 'split';
    }
    return 'ok';
  }

  /** 방장이 때를 민 키. 아직 안 왔으면 적어 두었다가 올 때 고친다. */
  private retime(seat: number, n: number, tick: number): void {
    const lane = this.lanes[seat], key = lane?.keys[n - lane.gone];
    if (!lane || n < lane.gone) return;
    if (!key) lane.fix.set(n, tick);
    else if (key.tick !== tick) { this.dirty ||= Math.min(key.tick, tick) < this.show.tick; key.tick = tick; }
  }

  /** 보낸 지 오래됐는데 마지막 도장에 들지 않은 그 자리의 키. 다시 보내면 받은 쪽은 이미 있는 번호를 버린다. */
  unheard(seat: number): CrazyKey[] {
    const lane = this.lanes[seat], { tick } = this.sure;
    if (!lane.keys.some((key) => key.n >= lane.heard && tick - key.since > LOST)) return [];
    // 하나가 빠졌으면 그 뒤의 것도 방장에게는 '건너뛴 번호'다. 처음 빠진 것부터 모두 보낸다.
    return lane.keys.filter((key) => key.n >= lane.heard).map((key) => { key.since = tick; return [seat, key.n, key.raw, key.v, lane.stint] as const; });
  }

  // ── 판 건네기 ───────────────────────────────────────────────────────────────

  /** 확정된 판과 그 뒤의 키. 판은 살아 있는 그것이므로 바로 보내거나 베껴 쓴다. */
  world(): CrazyWorld {
    const { tick } = this.sure;
    return { match: this.sure, lanes: this.lanes.map((lane) => lane.pack(tick)) };
  }

  /**
   * 방장이 보낸 판으로 갈아 끼운다. 보이던 틱은 그대로여서 다음 mend() 가 거기까지 다시 돌린다. 맡은 사람이 그대로인 자리면 그 사람의 키 가운데 받은 판에
   * 아직 없는 것은 남긴다. 남긴 키를 돌려주므로, 내 자리의 것이면 방장이 못 받은 것이라 다시 보낸다.
   */
  adopt(world: CrazyWorld, turn: number): CrazyKey[] {
    const old = this.lanes, kept: CrazyKey[] = [], { strays } = this;
    this.sure = world.match; this.turn = turn; this.sealed = this.sure.tick; this.seals = []; this.late = []; this.passed = [];
    this.lanes = world.lanes.map((pack, seat) => {
      const lane = new Lane(pack), was = old[seat];
      if (was?.stint !== lane.stint || was.gone > lane.count) return lane;
      for (const key of was.keys) if (key.n === lane.count) { lane.keys.push({ ...key, tick: Math.max(key.raw, lane.last + 1) }); kept.push([seat, key.n, key.raw, key.v, lane.stint]); }
      for (const [n, key] of was.wait) if (n >= lane.count) lane.wait.set(n, key);
      return lane;
    });
    this.strays = [];
    this.take(strays, false);
    this.dirty = true;
    return kept;
  }

  /** 방장: 그 자리를 맡은 사람이 바뀌었다. 번호는 이어지고, 앞 사람의 뒤늦은 키는 이제 들지 않는다. */
  renew(seat: number, stint: number): void {
    const lane = this.lanes[seat];
    lane.stint = stint; lane.wait.clear(); lane.fix.clear();
  }

  /** 내가 방장이 된다. 확정된 데서부터 도장을 잇고, 아직 확정되지 않은 키의 때를 한 줄로 세운다. */
  lead(): void {
    this.seals = []; this.late = []; this.sealed = this.sure.tick;
    for (const lane of this.lanes) {
      lane.fix.clear(); lane.heard = lane.before(this.sealed);
      if (lane.pushBack(lane.heard, this.sealed)) this.dirty = true;
    }
  }
}
