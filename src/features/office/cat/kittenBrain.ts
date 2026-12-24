/**
 * 아기 고양이의 조종 — 까만 고양이의 지금 계획(CatBrain.lead)과 아기 고양이에게 한 일(번호 1 의 소식)에서 지금 따를 계획을 고른다. 까만 고양이의 조종과 같은
 * 약속을 지킨다: 시각 · 난수 · 통로 · 무대는 모두 KittenHost 로 받고, 무엇을 받아들일지는 officeCatLater 하나가 정한다.
 *
 * 계획을 고르는 규칙(모든 PC 가 같은 두 기준점을 알면 같은 답이다):
 *   1. 사람이 아기 고양이에게 한 일이 아직 유효하면(그 반응이 까만 고양이의 지금 계획보다 늦게 끝난다) 그 반응 → 끝난 자리에서 까만 고양이의 계획을 따라간다.
 *   2. 아니면 까만 고양이의 기준점에 실려 온 자리(j)에서 그 계획을 따라간다.
 *   3. 기준점이 없으면 이번 칸의 시간표를 제 자리(kittenHome)에서부터 따라간다.
 * 까만 고양이가 사람을 따라가거나 안겨 있는 동안에는 화면마다 그 뒤를 따른다(heeling) — 보내는 것이 없다.
 */
import { officeCatIsAnchor, officeCatLater, parseOfficeCatDeed } from '../../../shared/officeCat.ts';
import type { OfficeCatAct, OfficeCatAnchor, OfficeCatDeed, OfficeCatDid, OfficeCatStage } from '../../../shared/officeCat.ts';
import { officeThingKeyOf } from '../../../shared/officeDeed.ts';
import type { CatAnchor } from './catAnchor.ts';
import { catRank } from './catBrain.ts';
import type { CatBrain, CatLead, CatOther, CatSelf } from './catBrain.ts';
import { catDaily } from './catAnchor.ts';
import { catDayOf, catSlotOf, catSlotStart } from './catDay.ts';
import type { CatWorld } from './catDay.ts';
import { catFar, catSeed } from './catDice.ts';
import type { CatPoint } from './catLand.ts';
import { CAT_MINUTE, KITTEN_HELI, KITTEN_RIDE } from './catOften.ts';
import { catAsleep, catSeenAt, catYield } from './catPlan.ts';
import type { CatPlan, CatSeen } from './catPlan.ts';
import { kittenAlong, kittenHome } from './kittenDay.ts';
import type { KittenFrom } from './kittenDay.ts';
import { kittenFlies, kittenPlayOf, kittenRides, kittenSeenAt } from './kittenPlay.ts';
import type { KittenPlay } from './kittenPlay.ts';

export interface KittenHost {
  me: string;
  now(): number;
  random(): number;
  self(): CatSelf;
  others(): readonly CatOther[];
  send(deed: OfficeCatDeed): void;
  /** 나와 고양이들의 사이. 두 마리가 함께 센다. */
  stage(): OfficeCatStage;
  earn(what: 'pet' | 'call'): void;
  /** 점수가 없는 일: 일기에만 적힌다. */
  did?(what: OfficeCatDid, many?: number): void;
  /** 화면의 아기 고양이가 지금 있는 자리(사람이나 까만 고양이를 따라다니는 동안에는 이것만이 안다). */
  shown(): CatPoint | null;
  /** 누가 자거나 안겨 있는 아기 고양이를 쓰다듬었다. */
  patted(): void;
}

/** catBrain.ts 와 같은 값들: 순서 양보의 한 걸음 · 받아들이는 시각의 범위 · 다시 알리는 것이 유효한 나이 · 사라졌다고 보기까지 · 상한 뒤 스스로 떼기까지(ms). */
const TURN = 400, EARLY = 1_000, LATE = 5_000, GONE = 1_000, GRACE = 2_500, AGAIN = 40 * CAT_MINUTE;
/** 부르기의 간격 · 자는 아기 고양이를 쓰다듬었다고 알리는 간격(ms). */
const CALL = 6_000, PAT = 800;

export class KittenBrain {
  private readonly host: KittenHost;
  private readonly big: CatBrain;
  private top = { n: 0, u: '', r: 0 };
  private play: KittenPlay | null = null;
  /** 지금의 기준점을 이 PC 가 알렸나(catBrain.ts 의 것과 같다: 내 다른 PC 가 데리고 있는 것은 그 PC 가 놓는다). */
  mine = false;
  /** play 를 풀어 본 세상(배치가 달라지면 새 땅에서 다시 짓는다). */
  private world: CatWorld | null = null;
  private made: { world: CatWorld; key: string; plan: CatPlan | null } | null = null;
  /** 요즘 누른 사람들과 그때. */
  private presses: Array<{ u: string; at: number }> = [];
  private tellAt = 0;
  private toldAt = 0;
  private gone = 0;
  private called = -Infinity;
  private patAt = -Infinity;
  private lifting: { n: number; until: number } | null = null;

  constructor(host: KittenHost, big: CatBrain) { this.host = host; this.big = big; }

  // ─── 지금 ───

  /** 아직 유효한 기준점. lead 는 까만 고양이의 지금 계획이다. */
  private force(lead: CatLead): KittenPlay | null {
    const world = this.big.around;
    if (this.play && world && this.world !== world) { this.world = world; this.play = kittenPlayOf(world, this.play.anchor); }
    return this.play && (this.play.tie || this.play.busy > lead.since) ? this.play : null;
  }
  /** 지금 하고 있는 반응(끝났으면 null). */
  playing(t: number): KittenPlay | null { const lead = this.big.lead(t), own = lead && this.force(lead); return own && (own.tie || t < own.busy) ? own : null; }

  plan(t: number): CatPlan | null {
    const { big } = this, world = big.around, lead = world && big.lead(t);
    if (!world || !lead) return null;
    const own = this.force(lead);
    if (own && (own.tie || t < own.busy)) return own.plan;
    const key = `${lead.name}/${own ? [own.anchor.n, own.anchor.u, own.anchor.r].join('|') : ''}`;
    if (this.made?.world !== world || this.made.key !== key) {
      const start = this.start(world, lead, own), to = lead.play?.anchor.to;
      this.made = { world, key, plan: start && kittenAlong(world, lead.plan, start.from, start.salt, !!lead.play?.tie, lead.play?.bait, to && { x: to[0], z: to[1] }) };
    }
    return this.made.plan;
  }
  /** 까만 고양이의 계획을 어디에서부터 따라가나. */
  private start(world: CatWorld, lead: CatLead, own: KittenPlay | null): { from: KittenFrom; salt: number } | null {
    if (own) return { from: { t: own.busy, ...own.end }, salt: own.anchor.r };
    const n = catDayOf(lead.since), k = catSlotOf(lead.since), home = kittenHome(world, n, k), daily = home && { from: { t: catSlotStart(n, k), ...home }, salt: catSeed('slot', n, k) };
    if (!lead.play || !daily) return daily;
    const { j, r } = lead.play.anchor;
    if (j) return { from: { t: lead.since, x: j[0], z: j[1] }, salt: r };
    // 아기 고양이를 모르는 앱이 보낸 소식이다: 그때의 시간표에 있던 자리에서.
    const plan = catDaily(world, lead.since), at = plan && this.footOf(world, kittenSeenAt(kittenAlong(world, plan, daily.from, daily.salt), lead.since));
    return { from: { t: lead.since, ...(at ?? home) }, salt: r };
  }

  /** 계획이 말하는 지금의 아기 고양이. */
  seen(t: number): CatSeen | null { const plan = this.plan(t); return plan && catYield(kittenSeenAt(plan, t), this.big.taken); }
  /** 내가 불러서 곁에 와 있나. */
  came(): boolean { const play = this.playing(this.host.now()); return play?.anchor.a === 'call' && play.anchor.u === this.host.me; }
  /** 들려 있거나 머리 위에 있다. */
  tie(t: number): KittenPlay['tie'] { return this.playing(t)?.tie ?? null; }
  bound(t: number): string | null { return this.tie(t)?.u ?? null; }
  asleep(t: number): boolean { const seen = this.seen(t); return !!seen && !this.tie(t) && catAsleep(seen.step); }
  /** 까만 고양이가 사람에게 붙어 있어 그 뒤를 화면마다 따라다니는 중인가: 따라갈 것(까만 고양이 · 그를 안은 사람). */
  heeling(t: number): 'cat' | { u: string } | null {
    const tie = this.big.tie(t);
    return !tie || this.playing(t) ? null : tie.kind === 'greet' ? 'cat' : { u: tie.u };
  }

  /** 그 모습이 딛고 있는(또는 내려설) 바닥. */
  private footOf(world: CatWorld, seen: CatSeen): CatPoint | null {
    const { land } = world, at = seen.step.to && seen.step.to.y < 0.02 && !seen.step.kid?.ease ? seen.step.to : seen;
    return land.clear(at.x, at.z) ? { x: at.x, z: at.z } : land.near(at.x, at.z, 3);
  }
  /** 지금 있는 바닥. 까만 고양이의 새 기준점에 실어 보내고, 아기 고양이의 새 기준점도 여기에서 시작한다. */
  where(t: number): CatPoint | null {
    const world = this.big.around, seen = world && this.seen(t);
    if (!world || !seen) return null;
    const at = this.tie(t) || this.heeling(t) ? this.host.shown() : null;
    if (at) { const foot = world.land.clear(at.x, at.z) ? at : world.land.near(at.x, at.z, 6); if (foot) return { x: foot.x, z: foot.z }; }
    return this.footOf(world, seen);
  }

  /** 까만 고양이의 새 기준점에 실을 바닥: 지금 있는 데, 제 볼일로 가는 중이면 그 끝자리(둘이 같은 데에 앉지 않게). */
  resting(t: number): CatPoint | null { const play = this.playing(t); return play && !play.tie ? { x: play.end.x, z: play.end.z } : this.where(t); }

  // ─── 알리기와 듣기 ───

  private act(a: OfficeCatAct, more: Partial<OfficeCatAnchor> = {}): CatAnchor | null {
    const { host } = this, t = Math.round(host.now()), at = this.where(t), { x, z } = host.self();
    if (!at) return null;
    const deed = parseOfficeCatDeed({ k: 'd', c: 1, a, n: Math.max(this.top.n + 1, t), t, r: Math.floor(host.random() * 0x7fffffff), x: at.x, z: at.z, to: [x, z], ...more }, officeThingKeyOf);
    if (!deed || !officeCatIsAnchor(deed)) return null;
    host.send(deed);
    return this.take({ ...deed, u: host.me }, true);
  }
  private take(anchor: CatAnchor, mine = false): CatAnchor {
    const world = this.big.around;
    this.top = { n: anchor.n, u: anchor.u, r: anchor.r };
    this.mine = mine;
    this.gone = 0;
    this.world = world;
    this.play = world && kittenPlayOf(world, anchor);
    return anchor;
  }

  hear(u: string, deed: OfficeCatDeed): void {
    const { host } = this, t = host.now();
    if (deed.a === 'kpat') { host.patted(); return; }
    if (!officeCatIsAnchor(deed) || deed.c !== 1) return;
    const { again, u: first, ...rest } = deed, anchor: CatAnchor = { ...rest, u: again && first ? first : u };
    if (again) {
      if (anchor.n >= this.top.n) this.tellAt = 0;
      if (t - anchor.t > AGAIN || anchor.t - t > EARLY) return;
    } else if (anchor.t - t > EARLY || t - anchor.t > LATE) anchor.t = Math.round(t);
    const pressed = !again && anchor.a === 'pet';
    if (pressed || (!again && anchor.a === 'heli')) this.presses.push({ u: anchor.u, at: anchor.t });
    if (officeCatLater(anchor, this.top)) this.take(anchor);
    else if (anchor.n < this.top.n && this.top.u === host.me && this.playing(t) && t - this.toldAt > 2000) this.tell(t);
    // 거의 같이 눌러 서로 몰랐다: 더 늦게 누른 쪽이 헬리콥터를 띄운다.
    const mine = pressed && !this.flying(t) ? this.crowd(t).find((one) => one.u === host.me) : null;
    if (mine && (mine.at > anchor.t || (mine.at === anchor.t && host.me < anchor.u))) this.fly(t);
  }

  welcome(): void { const t = this.host.now(), lead = this.big.lead(t); if (lead && this.force(lead)) this.tellAt = t + 300 + catRank(this.host) * TURN; }
  private tell(t: number): void {
    const lead = this.big.lead(t), own = lead && this.force(lead);
    this.tellAt = 0;
    if (!own) return;
    this.toldAt = t;
    this.host.send({ ...own.anchor, again: 1 });
  }

  // ─── 한 장마다 ───

  tick(): void {
    const t = this.host.now();
    if (!this.plan(t)) return;
    // 이 PC 의 시계가 뒤로 고쳐졌다.
    if (this.play && this.play.anchor.t - t > EARLY) this.play = null;
    this.endTie(t);
    if (this.tellAt && t >= this.tellAt) this.tell(t);
    if (this.lifting) { if (t > this.lifting.until) this.lifting = null; else if (this.top.n > this.lifting.n && this.top.u !== this.host.me) { this.lifting = null; if (!this.bound(t)) this.lift(); } }
  }

  /** 들려 있기의 끝: 내 것이면 내가 알리고(머리 위에 태우고 앉으면 내려온다), 그 사람이 사라졌으면 순서대로 양보해 대신 알리고, 아무 말이 없으면 스스로 뗀다. */
  private endTie(t: number): void {
    const { play, host } = this, tie = play?.tie;
    if (!play || !tie) { this.gone = 0; return; }
    if (t >= tie.until + GRACE) { this.detach(t); return; }
    if (tie.u === host.me) {
      if (!this.mine) return;
      const self = host.self(), ride = kittenRides(play.anchor);
      if (t >= tie.until - 60) this.act('sit', ride ? {} : { m: 1 }); else if (ride && (self.seat || self.gym)) this.act('sit', { w: 6 });
      return;
    }
    if (host.others().some((one) => one.u === tie.u)) { this.gone = 0; return; }
    this.gone ||= t;
    if (t - this.gone > GONE + catRank(host) * TURN) this.act('sit');
  }
  private detach(t: number): void {
    const { play } = this, world = this.big.around, at = this.where(t);
    if (!play || !world) return;
    this.play = at ? kittenPlayOf(world, { k: 'd', c: 1, a: 'sit', n: this.top.n, r: play.anchor.r, u: play.anchor.u, t: Math.round(t), x: Math.round(at.x * 100) / 100, z: Math.round(at.z * 100) / 100 }) : null;
  }

  // ─── 손대기 ───

  /** 요즘 누른 사람들: 사람마다 마지막에 누른 때. */
  private crowd(t: number): Array<{ u: string; at: number }> {
    this.presses = this.presses.filter(({ at }) => t - at < KITTEN_HELI.window * 3);
    const last = new Map<string, number>();
    for (const { u, at } of this.presses) if (t - at < KITTEN_HELI.window) last.set(u, Math.max(at, last.get(u) ?? 0));
    return [...last].map(([u, at]) => ({ u, at }));
  }
  private flying(t: number): KittenPlay | null { const play = this.playing(t); return play && kittenFlies(play, t) ? play : null; }
  private fly(t: number): void { const i = Math.max(1, this.crowd(t).length); if (this.act('heli', { i })) this.host.did?.('heli', i); }

  /** 누른다. 3초 안에 다른 사람도 눌렀으면 헬리콥터, 혼자 세 번 누르면 돌다가 조금 뜬다. 떠 있을 때 새로 누른 사람은 더 높이 올린다. */
  pet(): 'pet' | 'pat' | 'heli' | null {
    const { host } = this, t = host.now(), seen = this.seen(t), up = this.flying(t), fresh = !this.presses.some((one) => one.u === host.me && t - one.at < KITTEN_HELI.window * 2);
    if (!seen) return null;
    host.earn('pet');
    host.did?.('kid');
    if (this.bound(t) || this.asleep(t) || (up && !fresh)) {
      if (t - this.patAt >= PAT) { this.patAt = t; host.send({ k: 'd', a: 'kpat' }); }
      host.patted();
      return 'pat';
    }
    const press = { u: host.me, at: t };
    this.presses.push(press);
    if (up) { const i = Math.min(9, (up.anchor.i ?? 1) + 1); this.act('heli', { i, y: Math.max(0.1, seen.y) }); host.did?.('heli', i); return 'heli'; }
    if (this.crowd(t).length > 1 || this.presses.filter((one) => one.u === host.me && t - one.at < KITTEN_HELI.window).length > 2) { this.fly(t); return 'heli'; }
    const told = this.act('pet', { l: host.stage() });
    // 남이 받는 숫자 그대로 적는다: 거의 같이 눌렀을 때 두 PC 가 같은 두 수를 견주어야 꼭 하나가 띄운다.
    if (told) press.at = told.t;
    return 'pet';
  }

  /** 안을 수 없는 까닭: 남이 데리고 있다. */
  liftBar(): { u: string } | null { const u = this.bound(this.host.now()); return u && u !== this.host.me ? { u } : null; }
  /** 안는다. 많이 친하면 머리 위로 올라간다. */
  lift(): boolean {
    const t = this.host.now(), l = this.host.stage();
    if (this.bound(t)) return false;
    const made = this.act('lift', { l, ...(l >= KITTEN_RIDE.stage ? { m: 1 } : {}) });
    if (made) { this.lifting = { n: made.n, until: t + 1000 }; if (made.m === 1) this.host.did?.('ride'); }
    return !!made;
  }
  /** 내가 데리고 있나: 품에 · 머리 위에. */
  holding(): 'arms' | 'head' | null { const play = this.playing(this.host.now()); return play?.tie?.u === this.host.me ? (kittenRides(play.anchor) ? 'head' : 'arms') : null; }
  putDown(at: CatPoint): boolean {
    const land = this.big.around?.land, spot = land && this.holding() ? (land.clear(at.x, at.z) ? at : land.near(at.x, at.z, 4)) : null;
    return !!spot && !!this.act('sit', { x: spot.x, z: spot.z, w: 5 });
  }
  /** 창이 가려지거나 사무실을 나간다: 데리고 있었으면 그 자리에 놓는다. */
  letGo(): void { if (this.mine && this.holding()) this.act('sit'); }

  /** 누가 채팅에서 주니어를 불렀다. 오는 것은 부른 사람의 PC 가 정한다. */
  callBy(u: string): void {
    const { host } = this, t = host.now(), self = host.self(), l = host.stage();
    if (u !== host.me) return;
    host.earn('call');
    if (!self.ready || this.bound(t) || t - this.called < CALL) return;
    this.called = t;
    // 까만 고양이가 곁에 와 있거나 오는 중이면 그가 앉을 자리는 비킨다.
    const other = this.big.resting(t);
    this.act('call', { l, w: 8 + Math.floor(host.random() * 14), ...(other && catFar(other.x, other.z, self.x, self.z) < 2 ? { j: [other.x, other.z] } : {}) });
  }
}
