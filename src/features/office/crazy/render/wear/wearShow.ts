/**
 * 판에서 입은 것을 움직이고 그리는 곳. CrazyBoard 는 때와 자리를 알려 주고 줄마다 부르기만 한다. 판을 읽기만 하므로 규칙에는 아무 일도 없다.
 * 그리는 차례: floor(바닥 자국) → 줄마다 trails(풍선 · 사람보다 먼저) · follow(그 사람 바로 뒤) · bits(그 줄의 방귀 뒤) → top(모든 줄 뒤).
 */
import { AURA, BALLOON, CRAZY_BARE, JET, TRAIL, crazySetOf } from '../../crazyWear.ts';
import type { CrazyPart, CrazySetId, CrazyWear } from '../../crazyWear.ts';
import type { CrazyJet, CrazyMatch, CrazyPlayer } from '../../rules/types.ts';
import { gone } from '../crazyTrails.ts';
import type { Before } from '../crazyTrails.ts';
import { AURAS } from './auras.ts';
import type { Aura } from './auras.ts';
import { JETS, JET_LIFE } from './jets.ts';
import type { Burst } from './jets.ts';
import { Bits } from './kit.ts';
import type { Near, Pen, Pic } from './kit.ts';
import { TRAILS } from './trails.ts';
import type { Trail, Walker } from './trails.ts';

/** 판의 자리를 도트로: 칸의 가운데 x · 그 줄에 선 사람의 발 · 칸의 높이, 그리고 도트의 발이 몇째 줄인지. */
export interface WearPlace { x(x: number): number; foot(z: number): number; cellH: number; row(y: number): number; lift: number }
/** 이 화면에서 그 사람을 어떻게 보는지. */
export interface WearEyes { pic(p: CrazyPlayer): Pic; unseen(p: CrazyPlayer): boolean }

interface Dressed { wear: CrazyWear; set: CrazySetId | null; trail: Trail | null; walker: Walker | null }
interface Blown { set: CrazySetId; burst: Burst; bits: Bits }

export class WearShow {
  private people: Dressed[] = [];
  private blown: Blown[] = [];
  /** 이미 본 줄기의 번호. 같은 줄기를 두 번 터뜨리지 않는다. */
  private seen = new Set<number>();

  /** 자리마다 입은 것. 바뀐 사람의 샤샤샥만 새로 시작한다. was 는 저마다 앞에서는 몇 번째였는지다(새로 온 사람은 -1): 방에서는 사람이 들고 나며 차례가 밀린다. */
  dress(wears: readonly CrazyWear[], was?: readonly number[]): void {
    const before = this.people;
    this.people = wears.map((wear, seat) => {
      const set = crazySetOf(wear, TRAIL)?.id ?? null, old = before[was ? was[seat] : seat];
      return old && old.set === set ? { ...old, wear } : { wear, set, trail: set && TRAILS[set](), walker: null };
    });
  }

  clear(): void {
    this.blown = []; this.seen.clear();
    this.people = this.people.map(({ wear, set }) => ({ wear, set, trail: set && TRAILS[set](), walker: null }));
  }

  private id(seat: number, part: CrazyPart): CrazySetId | null { return crazySetOf(this.people[seat]?.wear ?? CRAZY_BARE, part)?.id ?? null; }
  /** 그 사람이 입은 풍선. */
  ball(seat: number): CrazySetId | null { return this.id(seat, BALLOON); }
  aura(seat: number): Aura | null { const id = this.id(seat, AURA); return id && AURAS[id]; }
  /** 샤샤샥을 입어서 여느 잔상이 남지 않는 사람인지. */
  trailing(seat: number): boolean { return this.people[seat]?.set != null; }

  /** 판에서 틱을 돌린 뒤에 부른다. */
  step(match: CrazyMatch, before: Before, at: WearPlace, eyes: WearEyes): void {
    for (const p of match.players) {
      if (!this.trailing(p.seat)) continue;
      if (p.state !== 'on' && p.state !== 'caught') { this.stroll(p.seat, null); continue; }
      // 덤불에 숨은 동안 · 미끄러지는 동안에는 남기지 않는다. 산데비스탄을 켠 동안은 갈라진 모습이 대신 남는다.
      const moving = gone(p, before) > 0 && p.slide === 0 && match.tick >= p.sandeUntil && !eyes.unseen(p), y = at.foot(p.z);
      this.stroll(p.seat, { x: at.x(p.x), y, ground: y, moving, tick: match.tick, pic: eyes.pic(p) });
    }
    this.blow(match.jets, match.tick, at);
  }

  /** 한 사람이 한 틱을 지냈다. 간 거리는 앞 틱의 자리에서 잰다. null 이면 보이지 않는 동안이다: 비워 두었다가 돌아오면 새로 시작한다. */
  stroll(seat: number, now: Omit<Walker, 'dx' | 'dy'> | null): void {
    const one = this.people[seat];
    if (!one?.set) return;
    if (!now) { if (one.walker) { one.trail = TRAILS[one.set](); one.walker = null; } return; }
    const from = now.moving && one.walker ? one.walker : now;
    one.walker = { ...now, dx: now.x - from.x, dy: now.y - from.y };
    one.trail!.step(one.walker);
  }

  /** 처음 보는 줄기마다 임자가 입은 무늬를 한 번 터뜨리고, 튄 조각을 한 틱 나아가게 한다. */
  blow(jets: readonly CrazyJet[], tick: number, at: WearPlace): void {
    for (const jet of jets) {
      if (this.seen.has(jet.id)) continue;
      this.seen.add(jet.id);
      const set = this.id(jet.owner, JET);
      if (!set) continue;
      const burst: Burst = { cx: at.x(jet.x), cy: at.foot(jet.z) + 4 - at.cellH / 2 - at.lift, ch: at.cellH, arms: jet.arms, born: jet.from }, one: Blown = { set, burst, bits: new Bits() };
      this.blown.push(one);
      if (tick - jet.from < 6) this.sprinkle(one, () => JETS[set].start?.(one.bits, burst));
    }
    if (this.seen.size > 200) this.seen = new Set(jets.map(({ id }) => id));
    for (const one of this.blown) { const age = tick - one.burst.born; one.bits.step(); this.sprinkle(one, () => JETS[one.set].step?.(one.bits, one.burst, age)); }
    this.blown = this.blown.filter(({ burst, bits }) => tick - burst.born <= JET_LIFE || bits.list.length > 0);
  }

  /** 새로 나온 조각에 제 줄을 적는다: 떨어질 자리가 없는 것은 나온 자리의 바닥이다. */
  private sprinkle({ bits, burst }: Blown, more: () => void): void {
    const from = bits.list.length;
    more();
    for (let i = from; i < bits.list.length; i++) { const bit = bits.list[i]; bit.base ??= bit.floor ?? bit.y + burst.ch * 0.4; }
  }

  /** 바닥에 남은 자국. 모든 줄보다 먼저. */
  floor(g: Pen, now: number): void { for (const { set, burst } of this.blown) JETS[set].under?.(g, burst, now - burst.born); }

  /** 그 줄에 남은 샤샤샥. near 는 그 사람의 것이 그 자리에서 보이는지까지 본다. */
  trails(g: Pen, near: (seat: number) => Near): void { this.people.forEach(({ trail, walker }, seat) => { if (trail && walker) trail.under(g, walker, near(seat)); }); }
  /** 몸에 붙어 다니는 것. */
  follow(g: Pen, seat: number, x: number, y: number): void { const one = this.people[seat]; if (one?.trail && one.walker) one.trail.over(g, { ...one.walker, x, y }); }
  /** 그 줄에 튄 조각. */
  bits(g: Pen, near: Near): void { for (const { bits } of this.blown) bits.draw(g, near); }
  /** 터진 자리의 무늬. 모든 줄 뒤에. */
  top(g: Pen, now: number, reduce: boolean): void { for (const { set, burst } of this.blown) JETS[set].over?.(g, burst, Math.floor(now) - burst.born, now, reduce); }
}
