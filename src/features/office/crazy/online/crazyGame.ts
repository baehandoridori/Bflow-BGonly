/**
 * 인터넷 판 하나를 이 PC 에서 돌린다: 방장의 시계에 맞춰 틱을 넘기고, 내 키를 보내고, 방장이면 도장을 찍고 빈자리에 연습 상대를 앉힌다.
 * 판의 셈은 crazySync.ts, 누가 방장인지는 crazyParty.ts 가 정한다. 화면 · 통로 · 시계를 모르고, 때(ms)는 부르는 쪽이 준다.
 */
import { createCrazyBot } from '../bots/brain.ts';
import type { CrazyBot, CrazySkill } from '../bots/brain.ts';
import { CRAZY_TPS } from '../rules/types.ts';
import type { CrazyEvent } from '../rules/types.ts';
import { CrazySync } from './crazySync.ts';
import type { CrazyReplayed } from './crazySync.ts';
import { crazyMark, packInput } from './crazyWire.ts';
import type { CrazyKey, CrazyNote, CrazySitter, CrazyWorldNote } from './crazyWire.ts';

/** 모두 ms. */
export const CRAZY_BEAT = {
  /** 바뀐 키를 모아 보내는 간격 · 도장의 간격 · 도장이 지금보다 얼마나 앞의 것까지인지. */
  keys: 50, seal: 500, slack: 300,
  /** 이만큼 조용한 사람의 자리는 연습 상대가 잇는다. */
  gone: 3000,
  /** 도장이 이만큼 막혀 있거나 내 자리가 내 것이 아니면 판을 다시 달라고 한다 · 다시 조르기까지. */
  stuck: 700, again: 2000,
  /** 끝난 판에 도장을 더 찍는 시간(마지막 도장을 놓친 사람을 위해). */
  tail: 3000,
  /** '준비' 로 서 있는 시간. 막이 걷히고 판이 보이기까지를 함께 넣었다. */
  ready: 2300,
  /** 방장에게서 오는 데 걸리는 시간을 아직 재지 못했을 때의 어림. */
  lag: 75,
} as const;

/** 방장의 시계와 이만큼(틱) 넘게 어긋나면 서서히 맞추지 않고 바로 건너뛴다 · 맞출 때 빨라지고 느려지는 몫. */
const JUMP = 30, DRIFT = 0.05;
/** 지금에서 이만큼(틱) 안의 틱에서만 새 키를 읽는다. 화면이 밀렸다가 몰아서 넘기는 앞의 틱에는 누르던 것을 그대로 둔다. */
const RECENT = 9;
/** 이보다 많이 밀렸으면 돌려서 따라잡지 않고 방장의 판을 기다린다(방장 자신은 한 번에 이만큼씩 따라잡는다). */
const FAR = 600;

/** 판이 방에게서 쓰는 것. */
export interface CrazyLine {
  readonly me: string;
  leading(): boolean;
  /** 내 줄이 끊긴 것 같은지. */
  cut(): boolean;
  term(): number;
  /** 방장의 소식이 오는 데 걸리는 시간(ms). */
  lag(): number;
  send(note: CrazyNote): void;
}

/** 한 틱을 넘길 때마다: 고쳐졌으면 그 사이의 일(mended — 넘기기 전에), 그리고 이번 틱의 일. */
export interface CrazyWatcher {
  mended(replayed: readonly CrazyReplayed[]): void;
  stepped(events: readonly CrazyEvent[]): void;
}

export class CrazyGame {
  readonly g: number;
  readonly sync: CrazySync;
  people: readonly CrazySitter[];
  owners: readonly (string | null)[];
  readonly skill: CrazySkill;
  /** 확정된 판이 끝난 때(ms). 아직이면 null. */
  overAt: number | null = null;
  /** 다른 사람이 보낸 도장과 어긋난 적이 몇 번인지(0 이어야 한다). */
  splits = 0;
  private readonly line: CrazyLine;
  private clock: number;
  private last: number;
  /** 방장의 시계보다 얼마나 늦는지(틱) 잰 것들. 가장 덜 막힌 소식이 옳으므로 큰 것을 믿는다. */
  private gaps: number[] = [];
  private bots = new Map<number, CrazyBot>();
  private queue: CrazyKey[] = [];
  /** 내가 내 자리를 맡아 키를 눌러 본 표들과, 지금 맡은 표. 예전 표로 돌아가게 되면 번호가 겹칠 수 있어 새 표를 받을 때까지 누르지 않는다. */
  private readonly used = new Set<number>();
  private stint = -1;
  private given = 0;
  private heard = new Map<string, number>();
  private sentAt: number;
  private sealAt: number;
  private askedAt = -Infinity;
  private stuckAt: number | null = null;

  constructor(note: CrazyWorldNote, line: CrazyLine, now: number) {
    this.g = note.g; this.line = line; this.skill = note.skill;
    this.people = note.people; this.owners = note.owners;
    this.sync = new CrazySync({ match: note.match, lanes: note.lanes }, note.no);
    this.last = this.sentAt = this.sealAt = now;
    this.clock = note.at + (line.leading() ? 0 : this.ticks(line.lag()));
    if (line.leading()) this.fillBots();
    this.sitDown();
  }

  private get perMs(): number { return (CRAZY_TPS / 1000) * this.sync.show.pace; }
  private ticks(ms: number): number { return ms * this.perMs; }
  /** 지금 보여야 할 틱(소수). 시작하기 전이면 0 보다 작다. */
  time(now: number): number { return this.clock + this.ticks(now - this.last); }
  /** 다음 틱까지 얼마나 왔는지(0~1). 그림을 이을 때 쓴다. */
  get part(): number { return Math.min(1, Math.max(0, this.clock - this.sync.show.tick)); }
  /** 내 자리. 이 판에 앉지 않았으면 -1. */
  get mine(): number { return this.people.findIndex(({ who }) => who === this.line.me); }
  /** 내 자리를 지금 내가 누르고 있는지. */
  get driving(): boolean { return this.owners[this.mine] === this.line.me && this.sync.stint(this.mine) === this.stint; }
  get over(): boolean { return this.sync.sure.over !== null; }

  // ── 화면 한 장마다 ──────────────────────────────────────────────────────────

  /** 시계를 지금으로 옮기고, 지난 만큼 틱을 넘긴다. press 는 지금 내가 누르고 있는 것이다. */
  advance(now: number, press: () => number, watcher: CrazyWatcher): void {
    this.settleClock(now);
    const { sync } = this;
    if (this.line.leading() || this.clock - Math.max(sync.show.tick, sync.sure.tick) <= FAR) {
      for (let left = FAR; left > 0; left--) {
        const mended = sync.mend();
        if (mended) watcher.mended(mended);
        if (sync.show.tick + 1 > this.clock) break;
        if (!sync.show.over && sync.show.tick >= this.clock - RECENT) {
          if (this.driving) this.push(sync.press(this.mine, press()));
          for (const [seat, bot] of this.bots) this.push(sync.press(seat, packInput(bot.think(sync.show))));
        }
        watcher.stepped(sync.step());
      }
    } else this.need(now);
    this.tick(now);
  }

  /**
   * 방장의 시계 쪽으로 조금씩 당기며 지금까지 온다. 방장의 시계는 화면이 1초 넘게 멈춰 있었으면 그만큼 서 있던 것으로 한다 — 오래 멈췄으면 다른 사람이
   * 방장을 이어받았을 것이고, 아무도 없었다면 판은 기다린 것이다.
   */
  private settleClock(now: number): void {
    const away = Math.max(0, now - this.last), passed = this.ticks(this.line.leading() ? Math.min(1000, away) : away), pull = this.gaps.length > 0 ? Math.max(...this.gaps) : 0;
    this.last = now;
    const fixed = passed * DRIFT * Math.max(-1, Math.min(1, pull / JUMP));
    this.clock += passed + fixed;
    this.gaps = this.gaps.map((gap) => gap - fixed);
  }

  /** 방장이 지금 몇 번째 틱이라고 했다. */
  private hearClock(at: number, now: number, jump: boolean): void {
    const gap = at + this.ticks(this.line.lag()) - this.time(now);
    this.gaps = [...this.gaps.slice(-5), gap];
    const pull = Math.max(...this.gaps);
    if (jump ? Math.abs(gap) > JUMP : pull > JUMP || (pull < -JUMP && this.gaps.length >= 3)) { this.clock += jump ? gap : pull; this.gaps = []; }
  }

  // ── 때마다 하는 일 ──────────────────────────────────────────────────────────

  /** 화면이 돌지 않아도(가려져 있어도) 때때로 부른다. */
  tick(now: number): void {
    const { sync, line } = this, leading = line.leading();
    if (this.overAt === null && this.over) this.overAt = now;
    if (leading && line.cut()) {
      // 조용한 것은 남들이 아니라 내 줄이다. 아무것도 확정하지 않고 기다린다.
      for (const who of this.heard.keys()) this.heard.set(who, now);
    } else if (leading) {
      if (!this.over) this.owners.forEach((who, seat) => { if (who !== null && who !== line.me && now - (this.heard.get(who) ?? this.heard.set(who, now).get(who)!) > CRAZY_BEAT.gone) this.vacate(seat, now); });
      const tick = Math.floor(Math.min(sync.show.tick, this.time(now)) - this.ticks(CRAZY_BEAT.slack));
      if (now - this.sealAt >= CRAZY_BEAT.seal && tick > sync.seal && (this.overAt === null || now - this.overAt < CRAZY_BEAT.tail)) {
        this.flush(now); // 도장 안에 든 방장의 키가 도장보다 먼저 가야 한다
        this.sealAt = now;
        this.send({ k: 'seal', g: this.g, e: line.term(), at: this.time(now), ...sync.stamp(tick) }, now);
      }
    } else if (!this.over) {
      if (this.stuckAt !== null && now - this.stuckAt > CRAZY_BEAT.stuck) this.need(now);
    }
    if (this.queue.length > 0 && now - this.sentAt >= CRAZY_BEAT.keys) this.flush(now);
  }

  /** 내 자리가 내 것이 아니면(비운 사이 연습 상대가 앉았으면) 돌려 달라고 한다. 화면이 보이는 동안에만 부른다. back 이면 막 돌아온 것이라 조르던 간격을 잊는다. */
  claim(now: number, back = false): void {
    if (back) this.askedAt = -Infinity;
    if (!this.over && this.mine >= 0 && !this.driving) this.need(now);
  }

  private push(key: CrazyKey | null): void { if (key) this.queue.push(key); }
  private send(note: CrazyNote, now: number): void { this.sentAt = now; this.line.send(note); }
  private flush(now: number): void {
    if (this.queue.length === 0) return;
    const list = this.queue;
    this.queue = [];
    this.send({ k: 'keys', g: this.g, l: list }, now);
  }

  /** 내 자리의 표가 처음 보는 것이면 거기서부터 맡는다. */
  private sitDown(): void {
    const { mine } = this, stint = mine >= 0 && this.owners[mine] === this.line.me ? this.sync.stint(mine) : -1;
    if (stint === this.stint) return;
    this.stint = this.used.has(stint) ? -1 : stint;
    this.used.add(stint);
  }

  /** 방장에게 판을(내 자리를) 다시 달라고 한다. */
  private need(now: number): void {
    if (this.line.leading()) { if (this.mine >= 0 && !this.driving) this.seat(this.mine, now); return; }
    if (now - this.askedAt < CRAZY_BEAT.again) return;
    this.askedAt = now;
    this.send({ k: 'need', g: this.g, ...(this.mine >= 0 && !this.driving ? { fresh: true } : {}) }, now);
  }

  // ── 받은 것 ─────────────────────────────────────────────────────────────────

  /** 그 사람에게서 무엇이든 들었다. */
  hear(who: string, now: number): void { this.heard.set(who, now); }

  /** 남의 키. */
  keys(list: readonly CrazyKey[], now: number): void {
    this.sync.take(list, this.line.leading());
    if (!this.line.leading()) this.follow(this.sync.follow(), now);
  }

  /** 지금 방장의 도장. */
  seal(note: Extract<CrazyNote, { k: 'seal' }>, now: number): void {
    this.hearClock(note.at, now, false);
    this.follow(this.sync.follow(note), now);
    // 방장이 못 받은 내 키가 있으면 다시 보낸다.
    if (this.driving && !this.over) this.queue.push(...this.sync.unheard(this.mine));
  }

  private follow(state: 'ok' | 'wait' | 'split', now: number): void {
    if (state === 'split') { this.splits++; this.askedAt = -Infinity; this.need(now); }
    this.stuckAt = state === 'ok' ? null : this.stuckAt ?? now;
  }

  /** 지금 방장이 보낸 판. */
  world(note: CrazyWorldNote, now: number): void {
    this.people = note.people; this.owners = note.owners; this.bots.clear(); this.stuckAt = null;
    const { mine, sync } = this, count = mine >= 0 ? sync.count(mine) : 0, kept = sync.adopt(note, note.no);
    // 받은 판이 너무 옛것이라 내가 누른 것이 이어지지 않으면, 같은 번호를 두 번 쓰지 않게 새 표를 받는다.
    if (mine >= 0 && sync.stint(mine) === this.stint && sync.count(mine) < count) this.stint = -1;
    else this.sitDown();
    // 내 키 가운데 방장이 아직 받지 못한 것은 다시 보낸다.
    this.queue = this.driving ? kept.filter(([seat]) => seat === this.mine) : [];
    this.hearClock(note.at, now, true);
  }

  // ── 방장의 일 ───────────────────────────────────────────────────────────────

  /** 판을 보낸다. to 가 없으면 모두에게(누가 누르는지가 달라졌거나 방장이 바뀌었다). */
  tell(now: number, to?: string): void {
    this.flush(now);
    this.send({
      k: 'world', g: this.g, e: this.line.term(), ...(to ? { to } : {}), at: this.time(now), no: this.sync.nextSeal,
      owners: this.owners, people: this.people, skill: this.skill, ...this.sync.world(),
    }, now);
  }

  private fillBots(): void { this.owners.forEach((who, seat) => { if (who === null && !this.bots.has(seat)) this.hire(seat); }); }
  /** 그 자리를 맡은 사람이 바뀌었다. 표는 방장이 둘인 동안에도 겹치지 않게 짓는다. */
  private renew(seat: number): void { this.sync.renew(seat, parseInt(crazyMark([this.line.me, this.g, ++this.given]).slice(0, 4), 16)); }
  private hire(seat: number): void {
    const { sure } = this.sync;
    this.renew(seat);
    // 연습 상대의 생각은 모두에게 같지 않아도 된다. 방장의 PC 에서만 하고, 누른 키를 사람의 키처럼 보낸다.
    this.bots.set(seat, createCrazyBot(seat, { skill: sure.boss ? 1 : this.skill, seed: (sure.rng ^ Math.imul(sure.tick + 1, 0x9e3779b1)) + seat * 7919 }));
  }

  /** 그 자리의 사람이 비웠다: 연습 상대가 이어 한다. */
  private vacate(seat: number, now: number): void {
    this.owners = this.owners.map((who, i) => (i === seat ? null : who));
    this.hire(seat);
    this.tell(now);
  }

  /** 그 자리에 제 사람이 돌아왔다. */
  private seat(seat: number, now: number): void {
    this.bots.delete(seat); this.renew(seat);
    this.owners = this.owners.map((who, i) => (i === seat ? this.people[i].who : who));
    this.sitDown();
    this.tell(now);
  }

  /** 방장: 그 사람이 비웠다(화면이 가려졌거나 나갔다). */
  leave(who: string, now: number): void { const seat = this.owners.indexOf(who); if (seat >= 0) this.vacate(seat, now); }

  /** 방장: 판을(제 자리를) 달라고 한다. */
  answer(who: string, fresh: boolean, now: number): void {
    const seat = this.people.findIndex((one) => one.who === who);
    if (seat >= 0 && (fresh || this.owners[seat] !== who) && !this.over) this.seat(seat, now);
    else this.tell(now, who);
  }

  /** 방장: 같은 계정의 사람이 새 접속으로 돌아왔다. 이 판에 앉아 있던 사람이면 참. 자리는 그 사람이 달라고 할 때(answer) 돌려준다. */
  rename(user: string, who: string, now: number): boolean {
    const seat = this.people.findIndex((one) => one.user === user);
    if (seat < 0) return false;
    if (this.people[seat].who !== who) {
      this.people = this.people.map((one, i) => (i === seat ? { ...one, who } : one));
      if (this.owners[seat] !== null) this.vacate(seat, now);
    }
    return true;
  }

  /** 내가 방장이 되었다. gone 은 앞 방장이다 — 그 자리는 연습 상대가 잇는다. */
  lead(gone: string, now: number): void {
    this.sync.lead();
    this.owners = this.owners.map((who) => (who === gone ? null : who));
    this.heard.clear(); this.stuckAt = null; this.gaps = []; this.sealAt = now;
    this.fillBots();
    this.tell(now);
  }

  /** 방장이 아니게 되었다. 새 방장의 판은 곧 온다. */
  yield(): void { this.bots.clear(); }
}
