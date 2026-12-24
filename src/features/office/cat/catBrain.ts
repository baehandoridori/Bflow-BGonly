/**
 * 고양이의 조종 — 이 PC 가 지금 따를 계획을 고르고, 남의 소식을 받아들이고, 이 PC 가 정할 일을 정한다. three 도 DOM 도 없고, 시각 · 난수 · 통로 ·
 * 서버 · 무대의 일은 모두 CatHost 로 받는다(그래서 여섯 PC 를 한 시험 안에서 돌려 볼 수 있다).
 *
 * 계획은 셋 가운데 하나다: 보통 시간표(catDay) · 기준점에서 이어 지은 것(catAnchor) · 사람에게 붙어 있기(tie). 무엇을 받아들일지는
 * officeCatLater 하나가 정하므로 소식이 어떤 차례로 와도 모두 같은 답에 이른다.
 *
 * 누가 정하나: 어느 사람에게 하는 일(찾아가기 · 마중 · 선물 · 무릎 · 부르면 오기 · 방구 묻기 · 자리 뺏기 — '장난 받지 않기'를 켠 사람에게는 부르면 오기만)과 우당탕탕은 그 사람의 PC 가, 고양이가 혼자 하는 일 가운데 알려야 하는 것
 * (책상 물건 떨어뜨리기 · 새로 온 사람에게 알리기 · 사라진 사람 대신 내려놓기 · 맡은 쪽지 가져다주기)은 계정 id 순서대로 0.4초씩 양보해 한 PC 만 한다.
 */
import { OFFICE_CAT_LOAD, OFFICE_CAT_MESS, OFFICE_CAT_TUNE, officeCatIsAnchor, officeCatLater, parseOfficeCatDeed } from '../../../shared/officeCat.ts';
import type { OfficeCatAct, OfficeCatAnchor, OfficeCatDeed, OfficeCatDid, OfficeCatMessRow, OfficeCatStage, OfficeCatTune } from '../../../shared/officeCat.ts';
import { officeThingKeyOf } from '../../../shared/officeDeed.ts';
import type { OfficeThingKey } from '../../../shared/officeDeed.ts';
import { CAT_BIG_ORDER, CAT_REACH_Y, catDaily, catPlayOf } from './catAnchor.ts';
import type { CatAnchor, CatPlay } from './catAnchor.ts';
import { catGiftNext } from './catBond.ts';
import { catCrashNear, catCrashSpots } from './catCrash.ts';
import { catBigCount, catDayOf, catMood, catSlotOf, catSlotStart, catTapBeats, catTapped, catVisits } from './catDay.ts';
import type { CatWorld } from './catDay.ts';
import { catToday } from './catCrate.ts';
import { catClamp, catFar } from './catDice.ts';
import { CAT_GYM, catBeside } from './catLand.ts';
import type { CatLand, CatPoint } from './catLand.ts';
import { CatMail } from './catMail.ts';
import type { CatLetter } from './catMail.ts';
import { CatLitter, catCrashFalls, catDeskOfOwner, catLandsAt, catPickThings, catRoomLeft, catTapFalls, catTapSeated, catThingFall } from './catMess.ts';
import type { CatDeskThing, CatFall } from './catMess.ts';
import {
  CAT_BIG_GAP, CAT_BIG_REACH, CAT_BURY, CAT_CLING, CAT_DESK_NAP, CAT_GIFT_ODDS, CAT_POSE, CAT_GREET_GAP, CAT_LAP, CAT_MAIL, CAT_MINUTE, CAT_PET_MOST, CAT_PET_WINDOW, CAT_ROD, CAT_SLOT, CAT_STEAL, CAT_TAP_AHEAD, CAT_VISIT_STAY,
} from './catOften.ts';
import { officeSameRoom } from '../domain/officeGrid.ts';
import { catAsleep, catSeenAt, catYield } from './catPlan.ts';
import type { CatPlan, CatSeen } from './catPlan.ts';

/** 무대가 알려 주는 나. */
export interface CatSelf {
  x: number; z: number;
  /** 앉은 자리의 id 와 앉아 있은 시간(ms), 고양이가 무릎에 오를 수 있는 자리(소파 · 벤치)인가. */
  seat: string | null; sat: number; lap: boolean;
  /** 운동 기구 위에 있다. */
  gym: boolean;
  /** 장난을 받는다. '장난 받지 않기'를 켜 두었으면 고양이가 먼저 다가가지 않는다(부르거나 쓰다듬으면 반응한다). */
  plays: boolean;
  /** 이 PC 가 고양이의 일을 정해도 되는 때: 사무실이 보이고, 꾸미는 중 · 얼음땡 · 게임 중이 아니다. */
  ready: boolean;
  /** 돌아다니는 사람: 창을 보고 있고 30초 안에 직접 걷기 · 장난 · 인사 · 채팅 · 고양이 만지기를 했다. */
  active: boolean;
}
export interface CatOther { u: string; x: number; z: number; seat?: string | null }

export interface CatHost {
  me: string;
  /** 서버에 맞춘 지금(ms). */
  now(): number;
  random(): number;
  self(): CatSelf;
  /** 같이 보고 있는 남들(통로의 사람 — 시험용 인물은 빼고). */
  others(): readonly CatOther[];
  /** 그 운동 기구를 지금 누가(나도) 쓰고 있나. */
  gym(id: string): boolean;
  /** 그 사람이 사무실의 주인인가(조절판). */
  owner(u: string): boolean;
  /** 오늘 보낼 몫이 얼마 안 남았다. */
  slow(): boolean;
  send(deed: OfficeCatDeed): void;
  /** 그 책상들 위에 지금 있는 물건들. */
  things(desk: string): readonly CatDeskThing[];
  /** 바닥에 나와 있는 물건들. */
  floor(): ReadonlyArray<{ of: OfficeThingKey; at: CatPoint }>;
  /** 책상 물건이 떨어진다(때가 되면 스스로 떨어지기 시작한다) · 제자리로 돌아간다. */
  fall(fall: CatFall): void;
  tidy(of: readonly OfficeThingKey[]): void;
  /** 서버에 적는다. 적었으면 true, 받아 주지 않았으면 false, 부르지 못했으면 null. */
  mess(rows: OfficeCatMessRow[], index: number | null, count: number | null): Promise<boolean | null>;
  /** 화면의 고양이가 지금 있는 자리(사람에게 붙어 있는 동안에는 이것만이 안다). */
  shown(): { x: number; z: number; y: number } | null;
  /** 아기 고양이가 지금 있는 바닥(kittenBrain.ts). 알리는 일마다 싣는다: 아기 고양이는 거기에서 새 계획을 따라간다. */
  beside?(): CatPoint | null;
  bond(): { stage: OfficeCatStage; warm: number; given: boolean; gifts: readonly number[] };
  earn(what: 'pet' | 'call' | 'lap' | 'gift', gift?: number): void;
  /** 점수가 없는 일: 아기 고양이의 일기에만 적힌다. */
  did?(what: OfficeCatDid, many?: number): void;
  /** 그 사람의 책상으로 갈 때가 된 쪽지를 서버에 붙인다. 부르지 못했으면 false. */
  post?(to: string): Promise<boolean>;
  /** 남이 알린 배달이 그 사람의 책상에 닿았다(붙이는 것은 알린 PC 가 한다). */
  arrived?(to: string): void;
  /** 이 PC 의 기억(마지막 마중 · 서버 없이 친 우당탕탕의 번호). */
  recall(key: string): string | null;
  keep(key: string, value: string): void;
  /** 귀가 까딱한다 · 누가 품에 있는(자는) 고양이를 쓰다듬었다. 화면에만 있는 일이다. */
  twitch(): void;
  patted(u: string): void;
}

/** 순서 양보의 한 걸음(ms) · 받아들이는 시각의 범위(ms) · 새로 온 사람에게 다시 알리는 것이 유효한 나이(ms). */
const TURN = 400, EARLY = 1_000, LATE = 5_000, AGAIN = 40 * CAT_MINUTE;
/** 붙어 있던 사람이 말없이 사라졌다고 보기까지 · 상한이 지난 뒤 스스로 떼기까지(ms). */
const GONE = 1_000, GRACE = 2_500;
const HEAR_TAPS = 180_000;

/** 계정 id 순서로 몇 번째인가(0부터). 순서대로 0.4초씩 기다렸다가 아무도 말하지 않았으면 내가 한다. */
export const catRank = ({ me, others }: Pick<CatHost, 'me' | 'others'>): number => new Set(others().filter((one) => one.u < me).map((one) => one.u)).size;

/** 아기 고양이가 따라갈 까만 고양이의 계획. 책상의 물건을 보고 고쳐 앉기 전의 것이라 모든 PC 에서 같다. name 이 같으면 같은 계획이다. */
export interface CatLead { name: string; plan: CatPlan; since: number; play: CatPlay | null }

export class CatBrain {
  private readonly host: CatHost;
  private world: CatWorld | null = null;
  private tune: OfficeCatTune = OFFICE_CAT_TUNE;
  /** 다음 칸부터 쓸 조절판(주인이 바꾼 것). */
  private nextTune: OfficeCatTune | null = null;
  /** 이긴 소식의 차례. */
  private top = { n: 0, u: '', r: 0 };
  private play: CatPlay | null = null;
  /**
   * 지금의 기준점을 이 PC 가 알렸나. 한 계정으로 PC 두 대를 켜 두면 내 다른 PC 의 것도 내 것으로 온다: 그 끝은 그 PC 가 정한다(여기에서 앉거나 창을 열거나 나간다고
   * 그쪽 품의 고양이를 놓지 않는다).
   */
  mine = false;
  private daily: { n: number; k: number; plan: CatPlan | null; first?: CatPlan } | null = null;
  /** 이미 다룬 톡톡(이름)과, 이 PC 가 물건을 골라 알릴 때. */
  private readonly tapped = new Set<string>();
  private readonly due = new Map<string, number>();
  /** 들은 drop 의 씨앗들(같은 것이 두 번 떨어지지 않게). */
  private readonly dropped = new Set<number>();
  private pets: number[] = [];
  /** 새로 온 사람에게 마지막 기준점을 알릴 때 · 마지막으로 다시 알린 때. */
  private tellAt = 0;
  private toldAt = 0;
  private gone = 0;
  private lifting: { n: number; until: number } | null = null;
  private asking: { at: number; due: number } | null = null;
  private visited = 0;
  private since = 0;
  private greeted = false;
  private lapped = -Infinity;
  private called = -Infinity;
  private giftSaid = -Infinity;
  /** 방구를 묻으러 온 때 · 내 의자 곁에 있었나 · 마지막으로 의자를 빼앗긴 때. */
  private buried = -Infinity;
  private home = false;
  private stolen = -Infinity;
  /** 우당탕탕: 오늘 쓴 번호 · 마지막에 친 때 · 이 PC 가 물어본 번호 · 이번에 터뜨릴 때. */
  private big = { day: 0, used: 0, at: -Infinity, spilled: 0 };
  private bigAsked = 0;
  private bigDue: { index: number; at: number } | null = null;
  /** 서버를 부르지 못한 채 터뜨릴 것: 순서대로 양보하는 사이에 남이 같은 번호를 쳤으면 버린다. */
  private bigBlind: { index: number; at: number; go: () => void } | null = null;
  private asked = false;
  /** 쪽지를 가져다주러 나설 때(0 이면 아직 정하지 않았다)와, 마지막으로 붙인 배달의 차례. */
  private postDue = 0;
  private postedN = 0;
  /** 물고 있는 쪽지들. */
  readonly mail = new CatMail();
  /** 바닥의 잡동사니. */
  readonly litter = new CatLitter();
  /** 계획이 달라질 때마다 1 씩 는다. */
  rev = 0;

  constructor(host: CatHost) { this.host = host; }

  // ─── 세상 ───

  /** 배치 · 날씨가 달라졌다. 하던 반응도 새 땅에서 다시 짓는다. 땅이 없으면 고양이가 없다. clock 은 주인이 고정해 둔 테라스의 시각(분)이다. */
  setLand(land: CatLand | null, sky: (at: number) => string, clock: number | null = null): void {
    this.world = land ? { land, sky, clock, tune: this.tune } : null;
    this.daily = null;
    if (this.play && this.world) this.play = catPlayOf(this.world, this.play.anchor);
    this.rev++;
  }

  /** 서버에서 읽은 조절판은 바로, 주인이 방금 바꾼 것(later)은 다음 칸부터. */
  setTune(tune: OfficeCatTune, later = false): void {
    if (later) { this.nextTune = tune; return; }
    this.nextTune = null;
    if (tune.every((one, i) => one === this.tune[i])) return;
    this.tune = tune;
    if (this.world) this.world = { ...this.world, tune };
    this.daily = null; this.rev++;
  }
  get tuned(): OfficeCatTune { return this.nextTune ?? this.tune; }

  /** 서버에서 읽은 오늘의 우당탕탕. */
  setBig(used: number, at: number | null, spilled: number): void {
    this.turnDay();
    if (used >= this.big.used) this.big = { ...this.big, used, at: Math.max(this.big.at, at ?? -Infinity), spilled: Math.max(spilled, this.big.spilled) };
  }
  get spilled(): number { this.turnDay(); return this.big.spilled; }
  /** 오늘 이 시각까지 떨어뜨린 수: 시간표의 툭툭과 서버가 센 우당탕탕. 모든 PC 가 같은 수다. */
  spilledBy(t: number): number { return (this.world ? catTapped(this.world, t) : 0) + this.spilled; }

  private turnDay(): void {
    const day = catDayOf(this.host.now());
    if (day !== this.big.day) { this.big = { day, used: 0, at: this.big.at, spilled: 0 }; this.bigAsked = 0; this.bigDue = this.bigBlind = null; }
  }

  // ─── 지금 ───

  /** 오늘의 땅(상자가 있는 날이면 상자까지). */
  get land(): CatLand | null { return this.world && catToday(this.world.land, catDayOf(this.host.now())); }
  /** 계획을 짓는 세상(배치 · 날씨 · 조절판). 하나라도 달라지면 새 값이다. */
  get around(): CatWorld | null { return this.world; }
  lead(t: number): CatLead | null {
    const plan = this.plan(t), play = this.playing(t), { daily } = this;
    if (!plan) return null;
    if (play) return { name: [play.anchor.a, play.anchor.n, play.anchor.u, play.anchor.r].join('|'), plan: play.first ?? plan, since: play.anchor.t, play };
    return daily && { name: `${daily.n}.${daily.k}`, plan: daily.first ?? plan, since: catSlotStart(daily.n, daily.k), play: null };
  }
  /** 지금의 기준점과 그 계획(끝났으면 null). 사람에게 붙어 있는 것은 상한이 지나도 뗄 때까지(endTie) 이어진다. */
  playing(t: number): CatPlay | null { return this.play && (this.play.tie || t < this.play.until) ? this.play : null; }

  plan(t: number): CatPlan | null {
    if (!this.world?.land.alive) return null;
    const play = this.playing(t);
    if (play) return play.plan;
    const n = catDayOf(t), k = catSlotOf(t);
    if (!this.daily || this.daily.n !== n || this.daily.k !== k) {
      if (this.nextTune && this.daily) { this.tune = this.nextTune; this.nextTune = null; this.world = { ...this.world, tune: this.tune }; }
      this.daily = { n, k, plan: catDaily(this.world, t) };
      this.rev++;
    }
    return this.daily.plan;
  }

  /** 계획이 말하는 지금의 고양이. 사람이 앉아 있는 자리면 그 곁의 바닥이다. */
  seen(t: number): CatSeen | null {
    const plan = this.plan(t);
    return plan && catYield(catSeenAt(plan, t), this.taken);
  }
  /** 지금 누가 앉아 있거나 쓰고 있는 자리인가. */
  readonly taken = (seat: string): boolean => (seat.startsWith(CAT_GYM) ? this.host.gym(seat.slice(CAT_GYM.length)) : this.host.self().seat === seat || this.host.others().some((one) => one.seat === seat));

  /** 사람에게 붙어 있는 중인가(들려 있거나 따라간다). */
  tie(t: number): CatPlay['tie'] { const tie = this.playing(t)?.tie; return tie && t >= tie.from ? tie : null; }
  /** 고양이가 지금 매인 사람: 품 · 따라가기 · 무릎 · 선물을 기다리는 상대. */
  bound(t: number): string | null {
    const play = this.playing(t);
    if (!play) return null;
    if (play.tie) return play.tie.u;
    return (play.anchor.a === 'lap' || play.anchor.a === 'gift') && t < play.busy ? play.anchor.u : null;
  }
  /** 나에게 와 있는 고양이인가: 찾아왔거나 마중 · 부름 · 선물 · 쓰다듬기로 내 곁에 있고, 아직 제 할 일로 돌아가지 않았다. */
  came(): boolean {
    const t = this.host.now(), play = this.playing(t);
    return !!play && play.anchor.u === this.host.me && t < play.busy && !(['crash', 'enough', 'bury', 'seat', 'post'] as readonly OfficeCatAct[]).includes(play.anchor.a);
  }
  asleep(t: number): boolean { const seen = this.seen(t); return !!seen && !this.tie(t) && catAsleep(seen.step); }
  /** 시간표대로 지내는 중인가(반응이 끝났다). */
  private free(t: number): boolean { const play = this.playing(t); return !play || (!play.tie && t >= play.busy); }

  /** 새 기준점에 적을 자리. 뛰는 중이면 내려설 곳이다. */
  private base(t: number): { x: number; z: number; y: number } | null {
    if (this.tie(t)) {
      const at = this.host.shown(), land = this.land, foot = at && land?.near(at.x, at.z, 6);
      return at && foot ? (land?.clear(at.x, at.z) ? { x: at.x, z: at.z, y: 0 } : { ...foot, y: 0 }) : null;
    }
    const seen = this.seen(t);
    return seen && (seen.step.to && seen.move !== 'stand' ? { ...seen.step.to } : { x: seen.x, z: seen.z, y: seen.y });
  }
  /** 하던 일을 마치고 앉아 있을 자리: 사람에게 오는 중이면 거기, 아니면 지금 있는 데. 아기 고양이가 거기를 비킨다. */
  resting(t: number): CatPoint | null { const play = this.playing(t); return play && !play.tie && t < play.busy ? catSeenAt(play.plan, play.busy - 1) : this.seen(t); }

  // ─── 알리기와 듣기 ───

  /** 내가 정한 일 하나: 알리고, 알린 그 값(반올림된 것)으로 나도 계산한다. */
  private act(a: OfficeCatAct, more: Partial<OfficeCatAnchor> = {}): CatAnchor | null {
    const t = Math.round(this.host.now()), at = this.world ? this.base(t) : null, kid = this.host.beside?.();
    if (!at) return null;
    const draft = { k: 'd', c: 0, a, n: Math.max(this.top.n + 1, t), t, r: Math.floor(this.host.random() * 0x7fffffff), x: at.x, z: at.z, ...(at.y > 0 ? { y: at.y } : {}), ...(kid ? { j: [kid.x, kid.z] } : {}), ...more };
    const deed = parseOfficeCatDeed(draft, officeThingKeyOf);
    if (!deed || !officeCatIsAnchor(deed)) return null;
    this.host.send(deed);
    return this.take({ ...deed, u: this.host.me }, true);
  }
  private get here(): [number, number] { const { x, z } = this.host.self(); return [x, z]; }

  private take(anchor: CatAnchor, mine = false): CatAnchor {
    const { world, host } = this, t = host.now();
    this.top = { n: anchor.n, u: anchor.u, r: anchor.r };
    this.mine = mine;
    this.gone = 0; this.bigDue = null;
    if (world) {
      const play = catPlayOf(world, anchor);
      this.play = play;
      if (anchor.a === 'crash') {
        const kind = CAT_BIG_ORDER[anchor.m ?? 0] ?? 'dash', of = anchor.of ?? [], things = this.found(of);
        if (play.crash) this.spill(catCrashFalls(world.land, play.crash, anchor.r, kind === 'shelf', things)); else this.spill(this.loose(of, anchor.r, anchor.t + 900));
        this.turnDay();
        if (catDayOf(anchor.t) === this.big.day && (anchor.i ?? 0) > this.big.used) this.big = { ...this.big, used: anchor.i ?? 0, at: Math.max(this.big.at, anchor.t), spilled: this.big.spilled + catBigCount(kind, anchor.r) };
      }
      if (anchor.a === 'gift' && anchor.u === host.me) this.giftSaid = t;
      if (anchor.a === 'lap' && anchor.u === host.me) this.lapped = play.busy;
      const to = anchor.a === 'mail' && world.land.homes.find((one) => one.desk === anchor.p)?.owner, g = anchor.g ?? 0, at = play.paper?.at ?? anchor.t;
      if (to) { if (anchor.w) this.mail.add({ to, g, due: anchor.t + anchor.w * 1000 }, at); else this.mail.close({ to, g, due: anchor.t + (anchor.i ?? 0) * CAT_MINUTE }, at); }
    }
    this.rev++;
    return anchor;
  }

  /** 남의 소식 하나(내 다른 PC 의 것일 수도 있다). 아기 고양이의 것(번호 1 · kpat)과 낚싯대질(cast)은 여기로 오지 않는다. */
  hear(u: string, deed: OfficeCatDeed): void {
    const { host } = this, t = host.now();
    if (!officeCatIsAnchor(deed)) {
      if (deed.a === 'pat') host.patted(u);
      else if (deed.a === 'tidy') host.tidy(deed.of);
      else if (deed.a === 'tune') { if (host.owner(u)) this.setTune(deed.m, true); }
      else if (deed.a === 'drop') this.drop(deed.r, Math.abs(deed.t - t) <= LATE ? deed.t : t, deed.of);
      return;
    }
    if (deed.c !== 0) return;
    const { again, u: first, ...rest } = deed, anchor: CatAnchor = { ...rest, u: again && first ? first : u };
    if (again) {
      if (anchor.n >= this.top.n) this.tellAt = 0;
      if (t - anchor.t > AGAIN || anchor.t - t > EARLY) return;
    } else if (anchor.t - t > EARLY || t - anchor.t > LATE) anchor.t = Math.round(t);
    if (officeCatLater(anchor, this.top)) { this.take(anchor); return; }
    // 뒤처진 PC 가 있다: 지금의 기준점을 만든 것이 나면 한 번 알려 준다.
    if (anchor.n < this.top.n && this.top.u === host.me && this.playing(t) && t - this.toldAt > 2000) this.tell(t);
  }

  /** 새로 온 사람이 있다: 지금의 기준점을 한 PC 가 한 번 알려 준다. */
  welcome(): void { const t = this.host.now(); if (this.playing(t)) this.tellAt = t + 300 + this.rank() * TURN; }
  private tell(t: number): void {
    const play = this.playing(t);
    this.tellAt = 0;
    if (!play) return;
    this.toldAt = t;
    this.host.send({ ...play.anchor, again: 1 });
  }

  private rank(): number { return catRank(this.host); }

  // ─── 떨어지는 것 ───

  private spill(falls: readonly CatFall[]): void {
    this.litter.add(falls);
    for (const fall of falls) if (fall.of) this.host.fall(fall);
  }
  /** 이 PC 가 아는, 지금 책상 위에 있는 것들(적힌 차례대로). */
  private found(of: readonly OfficeThingKey[]): CatDeskThing[] {
    const { land } = this;
    if (!land) return [];
    return of.flatMap((key) => {
      const desk = catDeskOfOwner(land, key[0]), one = desk && this.host.things(desk.id).find((thing) => thing.of.join('|') === key.join('|'));
      return one ? [one] : [];
    });
  }
  /** 치는 고양이 없이 떨어지는 것(그 줄을 모르는 PC): 때는 씨앗에서 나온다. */
  private loose(of: readonly OfficeThingKey[], r: number, at: number): CatFall[] {
    const { land } = this, beats = catTapBeats(r, of.length);
    return !land ? [] : this.found(of).flatMap((thing, i) => { const desk = catDeskOfOwner(land, thing.of[0]), fall = desk && catThingFall(land, desk, thing, r, at + beats[i]); return fall ? [fall] : []; });
  }

  /** 책상 물건이 떨어진다는 소식(내가 고른 것도 이 길로 온다). 고양이가 그 뒤 들려 가도 물건은 떨어진다 — 서버에 벌써 적혔다. */
  private drop(r: number, at: number, of: readonly OfficeThingKey[]): void {
    const { land } = this, t = this.host.now(), plan = this.plan(t), step = plan?.steps.find((one) => one.tap && !one.tap.stare && !one.tap.books && one.tap.r === r && one.tap.desk);
    if (!land || this.dropped.has(r)) return;
    this.dropped.add(r);
    if (!plan || !step?.tap || this.tapped.has(step.tap.key)) { this.spill(this.loose(of, r, at)); return; }
    const things = this.found(of).filter((thing) => catDeskOfOwner(land, thing.of[0])?.id === step.tap?.desk);
    this.tapped.add(step.tap.key);
    this.spill(catTapFalls(land, step, things));
    if (t < step.t0) this.replace(plan, catTapSeated(plan, land, step.tap.key, things));
  }
  private replace(old: CatPlan, plan: CatPlan): void {
    if (this.play?.plan === old) this.play = { ...this.play, first: this.play.first ?? old, plan }; else if (this.daily?.plan === old) this.daily = { ...this.daily, first: this.daily.first ?? old, plan };
    this.rev++;
  }

  /** 시간표의 톡톡: 3초 전에 한 PC 가 물건을 골라 알리고, 때가 되면 모자란 만큼 잡동사니가 떨어진다. */
  private tapping(t: number): void {
    const { host, land } = this, plan = this.plan(t);
    if (!plan || !land) return;
    for (const step of plan.steps) {
      const { tap } = step;
      if (!tap || step.t0 > t + CAT_TAP_AHEAD) { if (step.t0 > t + CAT_TAP_AHEAD) break; continue; }
      if (tap.stare || tap.books || !tap.desk || step.t0 < t - HEAR_TAPS || tap.key.includes('#') || this.tapped.has(tap.key)) continue;
      if (t < step.t0) {
        const due = this.due.get(tap.key) ?? Math.max(step.t0 - CAT_TAP_AHEAD, t) + this.rank() * TURN + host.random() * 120;
        this.due.set(tap.key, due);
        if (t < due || !host.self().ready || host.slow()) continue;
        this.due.set(tap.key, Infinity);
        const things = catPickThings(host.things(tap.desk), Math.min(tap.beats.length, catRoomLeft(land, host.floor(), OFFICE_CAT_MESS.floor)), tap.r), rows = this.rows(things, tap.r);
        if (!rows.length) continue;
        const of = things.map((thing) => thing.of);
        host.send({ k: 'd', a: 'drop', t: Math.round(step.t0), r: tap.r, of });
        void host.mess(rows, null, null);
        this.drop(tap.r, step.t0, of);
        return;
      }
      // 때가 됐다(또는 막 들어왔다): 이미 바닥에 있는 것을 뺀 만큼이 잡동사니다.
      this.tapped.add(tap.key);
      const fallen = host.floor().flatMap(({ of, at }): CatDeskThing[] => { const desk = catDeskOfOwner(land, of[0]), to = desk?.id === tap.desk ? catLandsAt(land, desk, of, tap.r) : null; return to && catFar(to.x, to.z, at.x, at.z) < 0.02 ? [{ of, x: step.x, z: step.z, y: step.y }] : []; });
      this.litter.add(catTapFalls(land, step, fallen));
    }
    if (this.tapped.size > 400) { this.tapped.clear(); this.due.clear(); this.dropped.clear(); }
  }
  private rows(things: readonly CatDeskThing[], r: number): OfficeCatMessRow[] {
    const { land } = this;
    return !land ? [] : things.flatMap(({ of }) => { const desk = catDeskOfOwner(land, of[0]), at = desk && catLandsAt(land, desk, of, r); return at ? [{ o: of[0], k: of[1], x: of[2], z: of[3], ax: at.x, az: at.z }] : []; });
  }

  // ─── 한 장마다 ───

  tick(): void {
    const t = this.host.now();
    if (!this.world?.land.alive || !this.plan(t)) return;
    this.since ||= t;
    this.turnDay();
    // 이 PC 의 시계가 뒤로 고쳐졌다: 앞날의 기준점은 버린다(그때까지 고양이가 멈춰 서 있지 않게).
    if (this.play && this.play.anchor.t - t > EARLY) { this.play = null; this.rev++; }
    this.endTie(t);
    if (this.tellAt && t >= this.tellAt) this.tell(t);
    this.posting(t);
    this.tapping(t);
    const blind = this.bigBlind;
    if (blind && (blind.index <= this.big.used || t >= blind.at)) { this.bigBlind = null; if (blind.index > this.big.used) blind.go(); }
    // 거의 같이 만져 내 들기가 밀렸다: 1초 안이면 한 번 더.
    if (this.lifting) { if (t > this.lifting.until) this.lifting = null; else if (this.top.n > this.lifting.n && this.top.u !== this.host.me) { this.lifting = null; this.act('lift', { l: this.host.bond().stage }); } }
    const self = this.host.self();
    if (!self.ready) { this.bigDue = null; this.postDue = 0; return; }
    this.greet(t, self);
    this.deliver(t);
    // 장난을 받지 않으면 먼저 다가가지 않는다. 자리 뺏기는 땅이 가르고(그 사람의 책상이 빠져 있다), 우당탕탕은 누구에게 하는 일이 아니다.
    if (self.plays) this.sitOn(t, self);
    this.steal(t, self);
    if (self.plays) this.visit(t, self);
    this.riot(t, self);
  }

  /** 붙어 있기의 끝: 내 것이면 내가(두 대를 켜 두었으면 알린 PC 가) 알리고, 그 사람이 사라졌으면 순서대로 양보해 대신 알리고, 아무 말이 없으면 스스로 뗀다. */
  private endTie(t: number): void {
    const { play, host } = this, u = this.bound(t);
    if (play?.tie && t >= play.tie.until + GRACE) { this.detach(t); return; }
    if (!play || !u) { this.gone = 0; return; }
    const self = host.self();
    if (u === host.me) {
      if (!this.mine) return;
      if (play.tie?.kind === 'lift' && t >= play.tie.until - 60) this.act('sit', { m: 1, to: this.here });
      else if (play.tie?.kind === 'cling' && t >= play.tie.until - 60) this.unstick(null);
      else if (play.tie?.kind === 'greet' && t >= play.tie.from && (self.seat || t >= play.tie.until - 60)) this.act('sit', { w: 20 + Math.floor(host.random() * 25), to: this.here });
      else if (play.anchor.a === 'lap' && self.seat !== play.anchor.p) this.act('sit', { w: 4, to: this.here });
      return;
    }
    const one = host.others().find((other) => other.u === u);
    if (one && (play.anchor.a !== 'lap' || one.seat === play.anchor.p || t - play.anchor.t < 3000)) { this.gone = 0; return; }
    this.gone ||= t;
    if (t - this.gone > GONE + this.rank() * TURN) this.act('sit');
  }

  /** 아무도 끝났다고 하지 않았다: 차례는 그대로 두고 이 화면에서만 뗀다. 나중에 오는 진짜 소식은 언제나 이긴다. */
  private detach(t: number): void {
    const { play, world, host } = this, at = host.shown(), foot = at && world?.land.near(at.x, at.z, 6), kid = host.beside?.();
    if (!play || !world) return;
    this.play = foot ? catPlayOf(world, { k: 'd', c: 0, a: 'sit', n: this.top.n, r: play.anchor.r, u: play.anchor.u, t: Math.round(t), x: Math.round(foot.x * 100) / 100, z: Math.round(foot.z * 100) / 100, ...(kid ? { j: [kid.x, kid.z] as [number, number] } : {}) }) : null;
    this.rev++;
  }

  // ─── 이 PC 가 정하는 일 ───

  private greet(t: number, self: CatSelf): void {
    if (this.greeted || t < this.since + 1800) return;
    this.greeted = true;
    const { host } = this, last = Number(host.recall('greet') ?? 0), { stage } = host.bond();
    if (!self.plays || stage < 4 || this.bound(t) || !this.free(t) || t - last < CAT_GREET_GAP) return;
    host.keep('greet', String(Math.round(t)));
    this.act('greet', { l: stage, to: this.here });
  }

  private sitOn(t: number, self: CatSelf): void {
    const { stage } = this.host.bond();
    if (!self.lap || !self.seat || self.sat < CAT_LAP.after || stage < 3 || this.bound(t) || !this.free(t) || t - this.lapped < CAT_LAP.rest) return;
    this.lapped = t;
    const made = this.act('lap', { l: stage, p: self.seat, to: this.here });
    // 거기까지 갈 길이 없으면 오지 못한다: 세지 않는다.
    if (made && this.play && this.play.busy - t > 60_000) this.host.earn('lap'); else this.lapped = t;
  }

  /** 자리 뺏기: 내 의자에서 일어나 네 칸 넘게 멀어지면 가끔 그 의자를 차지하고, 내가 돌아와 앉으면 책상 위로 비켜 준다. */
  private steal(t: number, self: CatSelf): void {
    const { host, land } = this, chair = land && catDeskOfOwner(land, host.me)?.chair, seat = chair && land?.seats.find((one) => one.id === chair), play = this.playing(t);
    if (!land || !chair || !seat) { this.home = false; return; }
    if (self.seat === chair && play?.anchor.a === 'seat' && play.anchor.p === chair && !play.anchor.m) {
      // 차지하기로 한 때가 지나도 의자에서 더 자고 있을 수 있다: 의자에 있는 동안에는 언제나 비켜 준다.
      const { step } = catSeenAt(play.plan, t), up = step.spot?.seat === chair && (step.to?.y ?? step.y) > 0 ? step.spot : null;
      // 의자 위에 있었으면 바닥을 거치지 않고 거기서 곧장 책상으로 뛴다.
      if (up || t < play.busy) { this.act('seat', { p: chair, m: 1, to: this.here, w: 20, ...(up ? { x: up.x, z: up.z, y: up.y } : {}) }); return; }
    }
    const far = catFar(seat.x, seat.z, self.x, self.z);
    if (self.seat === chair || far < 1.2) this.home = true;
    if (!this.home || far < CAT_STEAL.far) return;
    // 일어날 때마다 한 번만 뽑는다.
    this.home = false;
    const seen = this.seen(t);
    if (t - this.stolen < CAT_STEAL.gap || host.random() >= CAT_STEAL.odds || !seen || catFar(seen.x, seen.z, seat.x, seat.z) > CAT_STEAL.reach || this.taken(chair) || this.bound(t) || !this.free(t) || this.asleep(t) || host.slow()) return;
    this.stolen = t;
    this.act('seat', { p: chair, to: this.here, w: Math.floor(CAT_STEAL.stay[0] + host.random() * (CAT_STEAL.stay[1] - CAT_STEAL.stay[0])) });
  }

  private visit(t: number, self: CatSelf): void {
    const { host, land } = this, now = catVisits(catDayOf(t), catSlotOf(t)).find((one) => t >= one.at && t < one.at + 6000);
    if (!now || this.visited === now.at || !land) return;
    const { stage, warm, given, gifts } = host.bond();
    // 점수가 좋을수록 빨리 말한다: 친한 만큼 무거운 제비다.
    if (this.asking?.at !== now.at) this.asking = { at: now.at, due: Math.max(t, now.at) + 2500 * (1 - host.random() ** (1 / (stage * stage * (0.5 + warm)))) };
    if (t < this.asking.due) return;
    this.visited = now.at;
    if (this.top.n >= now.at || this.bound(t) || !this.free(t) || this.asleep(t) || host.slow()) return;
    const h = catSlotOf(t) / 6, evening = h >= 17 && h < 20 ? 2 : 1, w = Math.floor((CAT_VISIT_STAY[0] + host.random() * (CAT_VISIT_STAY[1] - CAT_VISIT_STAY[0])) * evening), to = this.here;
    if (self.gym) { this.act('visit', { l: stage, to, w, m: 2 }); return; }
    // 쪽지를 물고 있으면 입이 없다.
    if (stage >= 3 && !given && !this.mail.held(t).length && t - this.giftSaid > 2 * 60 * CAT_MINUTE && host.random() < CAT_GIFT_ODDS) { this.act('gift', { l: stage, to, g: catGiftNext(gifts, host.random()) }); return; }
    const desk = catDeskOfOwner(land, host.me);
    if (stage >= 4 && desk && catFar(desk.stand.x, desk.stand.z, self.x, self.z) < 2.6 && host.random() < CAT_DESK_NAP) {
      const left = (catSlotStart(catDayOf(t), catSlotOf(t)) + CAT_SLOT - t) / 1000 - 15;
      this.act('visit', { l: stage, to, m: 1, p: `${desk.id}/${host.random() < 0.5 ? 0 : 1}`, w: Math.max(60, Math.floor(left)) });
      return;
    }
    this.act('visit', { l: stage, to, w });
  }

  // ─── 우편 ───

  /** 서버에서 읽은, 고양이가 물고 있는 쪽지들. */
  setMail(list: readonly CatLetter[]): void { this.mail.set(list, this.host.now()); }

  /** 쪽지를 주고받을 수 없는 까닭: 누구의 품 · 얼굴 · 무릎에 있거나 선물을 받아 주기를 기다린다(그 사람). 그냥 따라다니는 중이면 괜찮다. */
  mailBar(): { u: string } | null { const t = this.host.now(), u = this.bound(t); return u && this.playing(t)?.anchor.a !== 'greet' ? { u } : null; }
  /** 서버가 내 쪽지를 맡아 주었다: 고양이가 받으러 온다. 그사이 누가 안아 갔으면 받은 셈 치고 물고 있다(남들은 다음에 읽을 때 안다). */
  giveMail({ to, g, due }: CatLetter): boolean {
    const { host, land } = this, t = host.now(), home = land?.homes.find((one) => one.owner === to);
    const made = home && !this.mailBar() && this.act('mail', { p: home.desk, g, to: this.here, w: catClamp(Math.round((due - t) / 1000), 1, 3600), ...(this.asleep(t) ? { m: 1 } : {}) });
    if (!made) this.mail.add({ to, g, due }, t);
    return !!made;
  }
  /** 서버에서 내 쪽지를 뺐다: 고양이가 돌려주러 온다. 남이 같은 사람에게 같은 색을 맡겨 두었을 수 있어, 어느 것인지 남은 분(i)으로 알린다. */
  takeMail({ to, g, due }: CatLetter): boolean {
    const { host, land } = this, t = host.now(), home = land?.homes.find((one) => one.owner === to);
    const made = home && !this.mailBar() && this.act('mail', { p: home.desk, g, to: this.here, i: catClamp(Math.round((due - t) / CAT_MINUTE), 0, 99), ...(this.asleep(t) ? { m: 1 } : {}) });
    if (!made) this.mail.close({ to, g, due }, t);
    return !!made;
  }

  /** 때가 된 쪽지를 물고 나선다. 사람에게 매여 있거나 하던 일이 있으면 기다리고, 한 PC 만 알린다. */
  private deliver(t: number): void {
    const { host, land } = this, letter = this.mail.next(t);
    if (!land || !letter || t < Math.max(letter.due, this.since + CAT_MAIL.settle) || this.bound(t) || !this.free(t)) { this.postDue = 0; return; }
    this.postDue ||= t + CAT_MAIL.pause + this.rank() * TURN;
    if (t < this.postDue) return;
    this.postDue = 0;
    const home = land.homes.find((one) => one.owner === letter.to);
    // 책상이 없어진 사람이다: 갈 데가 없으니 그냥 붙여 둔다(책상이 다시 생기면 거기 있다).
    if (!home) { this.stick(letter.to, t); return; }
    this.act('post', { p: home.desk, g: letter.g, to: [home.foot.x, home.foot.z], ...(this.asleep(t) ? { m: 1 } : {}) });
  }
  /** 배달하는 고양이가 쪽지를 붙이는 순간: 모두의 화면에서 입을 떠나고, 알린 사람의 PC(사라졌으면 순서가 앞선 PC)가 서버에 붙인다. */
  private posting(t: number): void {
    const { host } = this, play = this.playing(t);
    if (play?.anchor.a !== 'post' || !play.paper || t < play.paper.at || this.postedN === play.anchor.n) return;
    this.postedN = play.anchor.n;
    const to = this.land?.homes.find((one) => one.desk === play.anchor.p)?.owner, { u } = play.anchor;
    if (!to) return;
    if (u === host.me || (this.rank() === 0 && !host.others().some((one) => one.u === u))) this.stick(to, t); else { this.mail.post(to, t); host.arrived?.(to); }
  }
  private stick(to: string, t: number): void {
    this.mail.post(to, t);
    void this.host.post?.(to).then((ok) => { if (!ok) this.mail.unpost(to); });
  }

  /** 내가 아기 고양이의 상자(at)를 열었다: 정대준이 달려와 지켜본다. turn 은 내 화면이 돌아간 만큼. 뚜껑이 들썩이기 시작할 때를 돌려준다 — 부를 수 없으면 null. */
  meet(at: CatPoint, turn: number): number | null {
    const t = this.host.now(), u = this.bound(t);
    if (u && u !== this.host.me) return null;
    return this.act('meet', { to: [at.x, at.z], m: turn, w: 22, ...(this.asleep(t) ? { i: 1 } : {}) }) ? this.play?.zero ?? null : null;
  }

  /** 우당탕탕: 내가 돌아다니고 있고, 칠 마음이 들었고, 25분이 지났고, 가까이에 칠 데가 있으면 조금 뒤에 터뜨린다. */
  private riot(t: number, self: CatSelf): void {
    const { host, land, big } = this;
    const want = !self.active || !land || this.asked ? null : catMood(big.day, this.tune).big.filter((one) => one.at <= t && one.index > Math.max(big.used, this.bigAsked)).pop();
    // 자정 앞 1분은 묻지 않는다: 답이 날을 넘기면 새날의 번호로 적힌다.
    if (!want || !land || t - big.at < CAT_BIG_GAP || this.bound(t) || catSlotStart(big.day + 1, 0) - t < CAT_MINUTE) { this.bigDue = null; return; }
    const spot = catCrashNear(land, want.kind, self, CAT_BIG_REACH);
    if (!spot) { this.bigDue = null; return; }
    if (this.bigDue?.index !== want.index) this.bigDue = { index: want.index, at: t + want.wait + host.random() * 1200 };
    if (t < this.bigDue.at) return;
    this.bigDue = null; this.bigAsked = want.index;
    // 물건을 고르고 서버에 묻는다. 서버는 번호마다 한 번, 25분에 한 번만 내준다.
    const { r } = want, room = host.slow() ? 0 : Math.min(want.count, catRoomLeft(land, host.floor(), OFFICE_CAT_MESS.floor)), things = catPickThings(spot.desks.flatMap((desk) => host.things(desk)), room, r), rows = this.rows(things, r), { x, z } = self;
    const kept = `${big.day}.${want.index}`;
    if (host.recall('big') === kept) return;
    this.asked = true;
    void host.mess(rows, want.index, want.count).then((ok) => {
      this.asked = false;
      if (ok === false || !this.world) return;
      const crash = { m: CAT_BIG_ORDER.indexOf(spot.kind), p: spot.p, to: [x, z] as [number, number], r, i: want.index }, at = Math.round(host.now());
      if (ok === null) { host.keep('big', kept); this.bigBlind = { index: want.index, at: at + 400 + this.rank() * TURN, go: () => { if (!this.bound(host.now())) this.act('crash', crash); } }; return; }
      const of = rows.length ? things.map((thing) => thing.of).slice(0, OFFICE_CAT_LOAD.drop) : undefined;
      // 묻는 사이에 누가 안아 갔다: 사고는 없던 일이지만 물건은 서버에 적혔으니 떨어진다.
      if (this.bound(at)) { if (of) { host.send({ k: 'd', a: 'drop', t: at, r, of }); this.drop(r, at, of); } return; }
      this.act('crash', { ...crash, ...(of ? { of } : {}) });
    });
  }

  // ─── 손대기 ───

  /** 쓰다듬는다. 자고 있거나 누구에게 매여 있으면 가벼운 소식만(귀 까딱 · 하트). 마중 나와 나를 따라오던 고양이는 온전히 반응하고 그 자리에 머문다. */
  pet(): 'pet' | 'pat' | 'enough' | null {
    const { host } = this, t = host.now(), seen = this.seen(t), { stage } = host.bond();
    if (!seen) return null;
    host.earn('pet');
    this.pets = [...this.pets.filter((at) => t - at < CAT_PET_WINDOW), t];
    const u = this.bound(t), mine = u === host.me && this.playing(t)?.anchor.a === 'greet';
    if (u && !mine) { host.send({ k: 'd', a: 'pat' }); host.patted(host.me); return 'pat'; }
    if (this.pets.length > CAT_PET_MOST) { this.pets = []; this.act('enough', { l: stage, to: this.here }); return 'enough'; }
    if (this.asleep(t)) { host.send({ k: 'd', a: 'pat' }); host.patted(host.me); return 'pat'; }
    this.act('pet', { l: stage, to: this.here, ...(stage >= 4 ? { w: 10 } : stage >= 2 ? { w: 4 } : {}) });
    return 'pet';
  }

  /** 안을 수 없는 까닭: 남에게 매여 있거나(그 사람), 손이 안 닿는 높은 데 있다('high'). 안을 수 있으면 null. */
  liftBar(): { u: string } | 'high' | null {
    const t = this.host.now(), u = this.bound(t), at = this.tie(t) ? null : this.seen(t);
    return u && u !== this.host.me ? { u } : at && at.y > CAT_REACH_Y ? 'high' : null;
  }
  lift(): boolean {
    const t = this.host.now();
    if (this.liftBar() || this.tie(t)?.kind === 'lift') return false;
    const made = this.act('lift', { l: this.host.bond().stage });
    if (made) this.lifting = { n: made.n, until: t + 1000 };
    return !!made;
  }
  /** 내가 안고 있나. */
  holding(): boolean { const tie = this.tie(this.host.now()); return tie?.kind === 'lift' && tie.u === this.host.me; }
  /** 던지려 한다: 던져지지 않고 내 얼굴에 달라붙는다. */
  fling(): boolean {
    if (!this.holding() || !this.act('cling', { l: this.host.bond().stage, to: this.here })) return false;
    this.host.did?.('cling');
    return true;
  }
  /** 내 얼굴에 달라붙어 있나. */
  clung(): boolean { const tie = this.tie(this.host.now()); return tie?.kind === 'cling' && tie.u === this.host.me; }
  /** 얼굴에서 뛰어내린다: 그쪽, 없으면 사람의 앞 왼쪽이나 오른쪽(아기 고양이가 있는 데는 비킨다). */
  private unstick(at: CatPoint | null): boolean {
    const { host, land } = this, { x, z } = host.self(), side = host.random() < 0.5 ? CAT_CLING.aside : -CAT_CLING.aside, other = host.beside?.() ?? null;
    const fits = (to: CatPoint | null | undefined): to is CatPoint => !!land && !!to && land.clear(to.x, to.z) && land.space(to.x, to.z) === land.space(x, z);
    const spot = fits(at) ? at : [side, -side].map((far) => ({ x: x + far, z: z + CAT_CLING.front })).find((to) => fits(to) && (!other || catFar(to.x, to.z, other.x, other.z) > 0.5)) ?? (land && catBeside(land, { x, z }, at ?? { x, z }, 0.8, other));
    return !!this.act('sit', spot ? { m: 2, x: spot.x, z: spot.z, to: this.here } : {});
  }
  /** 내려놓는다: 배를 보여 주는 사이면 곁에 남는다. 얼굴에 달라붙어 있었으면 떼어 낸다. */
  putDown(at: CatPoint): boolean {
    if (this.clung()) return this.unstick(at);
    if (!this.holding() || !this.land) return false;
    const spot = this.land.clear(at.x, at.z) ? at : this.land.near(at.x, at.z, 4), { stage } = this.host.bond();
    return !!spot && !!this.act('sit', { x: spot.x, z: spot.z, w: stage === 5 ? 90 + Math.floor(this.host.random() * 60) : 5, to: this.here });
  }
  /** 창이 가려지거나 사무실을 나간다: 나에게 붙어 있던 고양이를 그 자리에 놓는다. 내가 나선 배달은 지금 붙인다 — 남들에게는 한동안 내가 더 보여, 내가 붙이는 줄 안다. */
  letGo(): void {
    const t = this.host.now(), play = this.playing(t);
    if (!play || !this.mine) return;
    if (play.anchor.a === 'post') this.posting(play.paper?.at ?? t); else if (this.bound(t) === this.host.me && play.anchor.a !== 'gift') this.act('sit');
  }

  /** 나에게 가져온 선물(번호)과 놓인 자리. 아직 입에 물고 있거나 남의 것이면 null. */
  gift(): { g: number; at: CatPoint } | null {
    const t = this.host.now(), play = this.playing(t);
    if (play?.anchor.a !== 'gift' || play.anchor.u !== this.host.me || t >= play.busy) return null;
    const { gift } = this.seen(t)?.step ?? {};
    return gift?.at ? { g: gift.g, at: gift.at } : null;
  }
  takeGift(): number | null {
    const gift = this.gift();
    if (!gift || !this.act('took', { g: gift.g, l: this.host.bond().stage, to: this.here, w: 20 })) return null;
    this.host.earn('gift', gift.g);
    return gift.g;
  }

  /** 내가 사진 모드를 켰다: 벌써 곁에 와 있지 않으면 구경하러 온다. 자고 있으면 친한 사람에게만 하품하며 온다. */
  join(): void {
    const { host } = this, t = host.now(), { stage } = host.bond(), asleep = this.asleep(t);
    if (!host.self().ready || host.slow() || this.bound(t) || this.came() || t - this.called < CAT_POSE.gap || (asleep && stage < 3)) return;
    this.called = t;
    this.act(asleep ? 'call' : 'visit', { l: stage, to: this.here, w: CAT_POSE.stay, ...(asleep ? { m: 1 } : {}) });
  }

  /** 누가 채팅에서 이름을 불렀다. 귀는 모두의 화면에서 까딱하고, 오는 것은 부른 사람의 PC 가 정한다. */
  callBy(u: string): void {
    const { host } = this, t = host.now(), self = host.self(), { stage } = host.bond();
    host.twitch();
    if (u !== host.me) return;
    host.earn('call');
    if (!self.ready || this.bound(t) || t - this.called < 6000) return;
    const asleep = this.asleep(t);
    if (asleep && stage < 3) return;
    this.called = t;
    this.act('call', { l: stage, to: this.here, ...(asleep ? { m: 1 } : {}), ...(stage >= 3 ? { w: 20 + Math.floor(host.random() * 25) } : {}) });
  }

  /** 내가 방구를 뀌었다(at 은 그 자리): 가까이에 깨어 있던 고양이가 와서 묻는다. */
  smell(at: CatPoint): void {
    const { host, land } = this, t = host.now(), seen = this.seen(t), self = host.self();
    if (!land || !seen || !self.ready || !self.plays || t - this.buried < CAT_BURY.gap || catFar(seen.x, seen.z, at.x, at.z) > CAT_BURY.reach || !officeSameRoom(land.grid, seen, at)) return;
    if (this.bound(t) || !(this.free(t) || this.came()) || this.asleep(t) || host.slow()) return;
    this.buried = t;
    if (this.act('bury', { to: [at.x, at.z] })) host.did?.('dig');
  }

  /**
   * 낚싯대를 휘둘렀다: to 는 끝이 떨어질 자리, g 는 끝에 단 것, i 는 이어서 휘두른 수. 고양이가 덤벼들면 true 이고, 못 봤거나 · 자고 있거나 · 누구와
   * 있거나 · 하던 짓이 있으면 false 다(그때는 낚싯대만 보인다).
   */
  swing(to: CatPoint, g: number, i: number): boolean {
    const { host, land } = this, t = host.now(), seen = this.seen(t), u = this.bound(t), play = this.playing(t);
    if (!land || !seen || !host.self().ready || catFar(seen.x, seen.z, to.x, to.z) > CAT_ROD.reach || !officeSameRoom(land.grid, seen, to)) return false;
    if (u && (u !== host.me || play?.anchor.a !== 'greet')) return false;
    if (play && t < play.busy && (['crash', 'bury', 'enough', 'cling', 'mail', 'post', 'meet'] as readonly OfficeCatAct[]).includes(play.anchor.a)) return false;
    if (this.asleep(t) && host.random() >= CAT_ROD.wake) return false;
    return !!this.act('swing', { to: [to.x, to.z], g, i, l: host.bond().stage });
  }

  /** 고양이가 떨어뜨린 것을 제자리로(누른 것 하나 또는 모두). 바닥에 있는 것 가운데 사람이 던진 것은 그대로다. */
  tidy(of: readonly OfficeThingKey[]): void {
    for (let i = 0; i < of.length; i += OFFICE_CAT_LOAD.tidy) {
      const some = of.slice(i, i + OFFICE_CAT_LOAD.tidy);
      this.host.tidy(some);
      this.host.send({ k: 'd', a: 'tidy', of: [...some] });
      void this.host.mess(some.map(([o, k, x, z]) => ({ o, k, x, z })), null, null);
    }
  }

  /** 시험과 점검: 이 종류의 우당탕탕을 지금 이 사람 곁에서(서버에 묻지 않고 잡동사니만). */
  riotNow(m: number): boolean {
    const { land } = this, self = this.host.self(), kind = CAT_BIG_ORDER[m] ?? 'dash', spot = land && (catCrashNear(land, kind, self, 60) ?? catCrashSpots(land, kind)[0]);
    return !!spot && !!this.act('crash', { m: CAT_BIG_ORDER.indexOf(spot.kind), p: spot.p, to: [self.x, self.z] });
  }
}
