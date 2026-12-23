/** 미친놈들 아케이드의 인터넷 방 시험이 같이 쓰는 흉내: 여러 PC 와 그 사이의 인터넷(늦음 · 흔들림 · 막힘 · 끊김)을 한자리에서 돌린다. */
import { createCrazyBot } from '../../src/features/office/crazy/bots/brain.ts';
import type { CrazyBot } from '../../src/features/office/crazy/bots/brain.ts';
import { crazyRoom } from '../../src/features/office/crazy/crazyRoom.ts';
import type { CrazyRoom } from '../../src/features/office/crazy/crazyRoom.ts';
import type { CrazyStyle } from '../../src/features/office/crazy/crazyStyles.ts';
import type { CrazyGame, CrazyWatcher } from '../../src/features/office/crazy/online/crazyGame.ts';
import { CrazyParty } from '../../src/features/office/crazy/online/crazyParty.ts';
import type { CrazyPartyEnd } from '../../src/features/office/crazy/online/crazyParty.ts';
import { packInput, readCrazyNote } from '../../src/features/office/crazy/online/crazyWire.ts';
import type { CrazyNote } from '../../src/features/office/crazy/online/crazyWire.ts';
import type { CrazyMatch, CrazyTune } from '../../src/features/office/crazy/rules/types.ts';

/** 씨앗 하나에서 나오는 0 이상 1 미만의 무작위. */
export function dice(seed: number): () => number {
  let a = seed | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** 인터넷의 날씨(ms). way: 보낸 것이 받는 쪽에 닿기까지, shake: 그 위에 흔들리는 평균, stall · every: 가끔 이만큼 막힌다(평균 이만큼마다), loss: 사라지는 몫. */
export interface Weather { way: number; shake: number; stall: number; every: number; loss: number }
export const CALM: Weather = { way: 73, shake: 2, stall: 0, every: 0, loss: 0 };
export const ROUGH: Weather = { way: 90, shake: 25, stall: 900, every: 20_000, loss: 0 };

export class Pc {
  readonly who: string;
  readonly user: string;
  party!: CrazyParty;
  rooms: CrazyRoom[] = [];
  games: CrazyGame[] = [];
  ended: CrazyPartyEnd | null = null;
  /** 줄이 끊겼는지 · 화면이 멈춰 있는지(창이 가려졌거나 PC 가 버벅인다). */
  cut = false;
  frozen = false;
  sent = 0;
  /** 들어올 때의 방귀와 치장. */
  style: CrazyStyle = { hue: 0, toot: 0 };
  /** 이 사람은 연습 상대처럼 생각하며 키를 누른다. 거짓이면 가만히 서 있다. */
  plays = true;
  watcher: CrazyWatcher = { mended() {}, stepped() {} };
  private readonly net: Internet;
  private brain: { game: CrazyGame; bot: CrazyBot } | null = null;
  private due = 0;
  private up = 0;
  private down = 0;
  private stallUntil = 0;

  constructor(net: Internet, who: string, user = `u-${who}`) { this.net = net; this.who = who; this.user = user; }

  private options(name: string, rules: string) {
    return {
      me: this.who, user: this.user, name, kit: 'spray' as const, style: this.style, rules,
      send: (note: CrazyNote) => this.net.post(this, note), onRoom: (room: CrazyRoom) => { this.rooms.push(room); }, onGame: (game: CrazyGame) => { this.games.push(game); },
      onEnd: (why: CrazyPartyEnd) => { this.ended = why; }, soon: (ms: number) => { this.due = Math.min(this.due || Infinity, this.net.now + ms); },
    };
  }

  open(title = '방', max = 8, rules = 'r1'): this {
    const room = crazyRoom({ title, max, quick: false }, this.who);
    this.party = CrazyParty.open(this.options(this.who, rules), { ...room, seats: room.seats.map((seat) => (seat?.kind === 'bot' ? null : seat)) }, this.net.now);
    return this;
  }
  join(rules = 'r1'): this { this.party = CrazyParty.join(this.options(this.who, rules), this.net.now); return this; }

  get room(): CrazyRoom { return this.party.room!; }
  get at(): number { return this.room.seats.findIndex((seat) => seat?.kind === 'me'); }
  get game(): CrazyGame { return this.party.game!; }
  get sure(): CrazyMatch { return this.game.sync.sure; }

  press = (): number => {
    const { game } = this.party;
    if (!game || !this.plays) return 0;
    if (this.brain?.game !== game) this.brain = { game, bot: createCrazyBot(game.mine, { skill: 1, seed: 31 * (game.mine + 1) + game.g }) };
    return packInput(this.brain.bot.think(game.sync.show));
  };

  /** 화면 한 장. */
  frame(now: number): void {
    if (this.frozen || !this.party || this.party.done) return;
    if (this.party.game) this.party.frame(now, this.press, this.watcher);
  }
  /** 화면과 상관없이 도는 때(본래는 1초마다). */
  beat(now: number): void {
    if (!this.party || this.party.done) return;
    this.party.tick(now);
    if (this.due && now >= this.due) { this.due = 0; this.party.tick(now); }
  }

  /** 이 PC 에서 나가거나(up) 이 PC 로 들어오는 데 걸리는 때. 한 줄로 가므로 앞의 것보다 먼저 닿지 않는다. */
  pass(at: number, way: 'up' | 'down', weather: Weather, roll: () => number): number {
    if (weather.every > 0 && at >= this.stallUntil && roll() < 1 / Math.max(1, (weather.every / 1000) * 12)) this.stallUntil = at + weather.stall * (0.5 + roll());
    const free = Math.max(at, this.stallUntil) + weather.way / 2 - weather.shake * Math.log(1 - roll()) / 2;
    return this[way] = Math.max(this[way] + 0.01, free);
  }
}

export class Internet {
  now = 1000;
  readonly pcs: Pc[] = [];
  weather: Weather;
  /** 오간 소식의 수(보낸 것 하나 + 받은 사람마다 하나). */
  billed = 0;
  bad = 0;
  private readonly roll: () => number;
  private mail: { at: number; to: Pc; from: Pc; text: string }[] = [];
  private acks: { at: number; to: Pc }[] = [];

  constructor(weather: Weather = CALM, seed = 1) { this.weather = weather; this.roll = dice(seed); }

  pc(who: string, user?: string): Pc { const pc = new Pc(this, who, user); this.pcs.push(pc); return pc; }

  post(from: Pc, note: CrazyNote): void {
    const text = JSON.stringify(note);
    from.sent++;
    if (from.cut) return;
    const { weather, roll } = this, at = from.pass(this.now, 'up', weather, roll);
    this.billed++;
    if (roll() < weather.loss) return;
    this.acks.push({ at: from.pass(at, 'down', weather, roll), to: from });
    for (const to of this.pcs) if (to !== from && !to.cut && to.party && !to.party.done) { this.billed++; this.mail.push({ at: to.pass(at, 'down', weather, roll), to, from, text }); }
  }

  /** 이만큼(ms) 지나게 한다. until 이 참이 되면 바로 그친다. */
  run(ms: number, until: () => boolean = () => false): boolean {
    for (const end = this.now + ms; this.now < end;) {
      this.now += 1000 / 60;
      const { now } = this, due = this.mail.filter(({ at }) => at <= now).sort((a, b) => a.at - b.at);
      if (due.length > 0) this.mail = this.mail.filter(({ at }) => at > now);
      for (const { at, to } of this.acks) if (at <= now && !to.cut) to.party.sign(at);
      this.acks = this.acks.filter(({ at }) => at > now);
      for (const { to, from, text, at } of due) {
        if (to.cut || to.party.done) continue;
        const note = readCrazyNote(JSON.parse(text));
        if (!note) { this.bad++; continue; }
        to.party.receive(from.who, from.user, note, at);
      }
      for (const pc of this.pcs) { pc.frame(now); pc.beat(now); }
      if (until()) return true;
    }
    return false;
  }
}

/** 방 하나에 여럿이 들어와 모두 준비한다. */
export function gather(net: Internet, count: number, set: (host: Pc) => void = () => undefined): Pc[] {
  const host = net.pc('p0').open(), rest = Array.from({ length: count - 1 }, (_, i) => net.pc(`p${i + 1}`));
  for (const pc of rest) { pc.join(); net.run(400); }
  net.run(1500);
  set(host);
  net.run(600);
  return [host, ...rest];
}

/** 방장이 판을 시작하고, 모두에게 판이 열릴 때까지 기다린다. tune 을 주면 방의 세부 규칙부터 그렇게 바꾼다. */
export function kick(net: Internet, pcs: readonly Pc[], seed = 5, tune?: Partial<CrazyTune>): void {
  const host = pcs.find((pc) => pc.party.leading)!, before = pcs.map((pc) => pc.games.length);
  if (tune) host.party.act({ type: 'tune', tune }, net.now);
  host.party.start(seed, net.now);
  net.run(1500, () => pcs.every((pc, i) => pc.games.length > before[i]));
}
