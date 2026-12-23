/**
 * 인터넷 방: 누가 들어와 있고 누가 방장인지, 방과 판의 소식을 누구에게서 받아들이는지. 방장의 PC 가 방(crazyRoom.ts)을 쥐고 고치며, 손님은 제 자리의
 * 것만 부탁한다. 화면 · 통로 · 시계를 모르고, 때(ms)는 부르는 쪽이 준다 — 시험은 여덟 PC 를 한자리에서 흉내 낸다.
 *
 * 방장이 둘이 되지 않게: 방장이 바뀔 때마다 차례(e)가 하나 오르고, 차례가 큰 쪽(같으면 접속 이름이 뒤인 쪽)이 방장이다. 앞 방장이 뒤늦게 제가 방장인
 * 줄 알고 말하면 아무도 듣지 않고, 지금 방장이 방과 판을 보내 준다. 조용한 것이 남이 아니라 **내 줄**일 때(받은 것도, 서버가 받았다는 답도 없을 때)는
 * 방장을 이어받지 않고 판도 확정하지 않는다 — 혼자 끊겼던 사람이 돌아와 모두의 판을 덮어쓰지 않는다.
 */
import { changeCrazyRoom, crazyBlocked, crazyEntry, crazySetup } from '../crazyRoom.ts';
import type { CrazyRoom, CrazyRoomAction, CrazySeat } from '../crazyRoom.ts';
import type { CrazyStyle } from '../crazyStyles.ts';
import { createCrazyMatch } from '../rules/create.ts';
import { CRAZY_TPS } from '../rules/types.ts';
import type { CrazyKit, CrazyTune } from '../rules/types.ts';
import { CRAZY_BEAT, CrazyGame } from './crazyGame.ts';
import type { CrazyLine, CrazyWatcher } from './crazyGame.ts';
import { CRAZY_WIRE } from './crazyWire.ts';
import type { CrazyAsk, CrazyNote, CrazyRefusal, CrazySharedRoom, CrazyWorldNote } from './crazyWire.ts';

/** 방에서 나오게 된 까닭: 막혔거나 · 방이 대답하지 않거나 · 통로가 닫혔거나. */
export type CrazyPartyEnd = CrazyRefusal | 'gone' | 'cut';

/**
 * 대기실의 때(ms): 방장과 손님이 '아직 있다'고 알리는 간격 · 방장이 이만큼 조용하면 다음 사람이 잇고(차례마다 next 만큼 더 기다린다) · 이만큼 조용한 손님은
 * 뺀다 · 이만큼 아무 기척도 없으면 내 줄이 끊긴 것이다.
 */
const LOBBY = { host: 5000, guest: 10_000, quiet: 15_000, next: 2000, alive: 24_000, gone: 35_000, cut: 11_000 } as const;
/** 판이 도는 동안의 같은 것. */
const RUN = { beat: 1000, quiet: 2500, next: 500, alive: 3500, cut: 2000 } as const;
/** 내 줄이 이만큼 끊겨 있으면 방에서 나온다. */
const LOST = 60_000;
/** 방을 보내는 간격 · 들어가겠다고 다시 말하는 간격 · 대답이 없으면 그만두기까지 · 부탁이 사라졌다고 보기까지 · 옛 방장을 고쳐 주는 간격. */
const GAP = 150, HELLO = 1500, JOIN = 6000, ASK = 3000, CORRECT = 1000;
/** 한 번에 보내는 채팅의 줄 수(받은 쪽이 번호로 잇는다)와 남겨 두는 줄 수. */
const CHAT = 12, KEEP = 50;

export interface CrazyPartyOptions {
  /** 내 접속 이름 · 계정 · 방에서의 모습. */
  me: string;
  user: string;
  name: string;
  kit: CrazyKit;
  style: CrazyStyle;
  /** 이 앱의 규칙의 지문(crazyRules.ts). */
  rules: string;
  send(note: CrazyNote): void;
  /** 보이는 방이 달라졌다. */
  onRoom(room: CrazyRoom): void;
  /** 판이 열렸다. */
  onGame(game: CrazyGame): void;
  onEnd(why: CrazyPartyEnd): void;
  /** 이만큼(ms) 뒤에 tick 을 불러 달라. */
  soon(ms: number): void;
}

const seatOf = (room: CrazyRoom | null, who: string): number => room?.seats.findIndex((seat) => seat?.who === who) ?? -1;

export class CrazyParty {
  game: CrazyGame | null = null;
  done = false;
  private readonly options: CrazyPartyOptions;
  private shared: CrazySharedRoom | null = null;
  /** 지금 방장과 그 차례 · 방장에게서 마지막으로 들은 때 · 방장이 판을 비웠는지(화면을 가렸다) · 방에서 나간다고 했는지. */
  private e = 0;
  private lead = '';
  private leadAt: number;
  private leadAway = false;
  private leadLeft = false;
  private heard = new Map<string, number>();
  private pending: { n: number; a: CrazyAsk; at: number }[] = [];
  private asked = 0;
  private hidden = false;
  /** 판을 두고 방 화면에 와 있는지. */
  private quit = false;
  /** 방에서의 내 모습. 다시 들어가게 되면 마지막으로 고른 것으로 들어간다. */
  private dress: { kit: CrazyKit; style: CrazyStyle };
  private seen = '';
  // 때
  private sentAt = -Infinity;
  private roomAt = -Infinity;
  private helloAt = -Infinity;
  private joinAt: number;
  /** 마지막으로 무엇이든 받은 때(남의 소식, 또는 내 것을 받았다는 서버의 답). */
  private signAt: number;
  private correctAt = -Infinity;
  private lackAt: number | null = null;
  private dirty = false;
  /** 방장에게서 오는 데 걸리는 시간: 가장 빨랐던 것을 믿는다. */
  private lags: number[] = [];
  private pingAt = -Infinity;
  private readonly line: CrazyLine;

  private constructor(options: CrazyPartyOptions, now: number) {
    this.options = options; this.dress = { kit: options.kit, style: options.style }; this.joinAt = this.leadAt = this.signAt = now;
    this.line = {
      me: options.me, leading: () => this.leading, cut: () => this.cutOff, term: () => this.e,
      lag: () => (this.lags.length > 0 ? Math.min(...this.lags) : CRAZY_BEAT.lag), send: (note) => this.send(note, this.now),
    };
  }

  /** 마지막으로 불린 때. 판이 보내는 소식의 때로 쓴다. */
  private now = 0;

  /** 방을 연다. room 은 이 PC 안에서만 하던 모양의 방이고, 'me' 인 자리가 내 자리가 된다. */
  static open(options: CrazyPartyOptions, room: CrazyRoom, now: number): CrazyParty {
    const party = new CrazyParty(options, now), { me, user } = options;
    party.now = now; party.e = 1; party.lead = me; party.dress = room.seats.find((seat) => seat?.kind === 'me') ?? party.dress;
    party.shared = { ...room, seats: room.seats.map((seat) => (seat?.kind === 'me' ? { ...seat, kind: 'net', who: me, user } : seat?.kind === 'bot' ? seat : null)), host: me, rev: 1, games: 0, playing: false, acts: {} };
    party.show();
    return party;
  }

  /** 열린 방에 들어간다. */
  static join(options: CrazyPartyOptions, now: number): CrazyParty {
    const party = new CrazyParty(options, now);
    party.now = now; party.hello(now);
    return party;
  }

  get leading(): boolean { return this.lead === this.options.me; }
  /** 방장의 접속 이름. */
  get host(): string { return this.lead; }
  /** 들어와 있는지(방장이 자리를 주었는지). */
  get inside(): boolean { return seatOf(this.shared, this.options.me) >= 0; }
  /** 나 말고 인터넷으로 와 있는 사람의 수. */
  get others(): number { return this.shared?.seats.filter((seat) => seat?.kind === 'net' && seat.who !== this.options.me).length ?? 0; }
  get playing(): boolean { return this.shared?.playing ?? false; }
  /** 내 줄이 끊긴 것 같은지. */
  get cutOff(): boolean { return this.others > 0 && this.now - this.signAt > (this.running ? RUN.cut : LOBBY.cut); }
  /** 아직 끝나지 않은 판이 있는지. */
  private get running(): boolean { return this.game !== null && !this.game.over; }

  /** 이 PC 에서 보이는 방: 내 자리는 'me' 이고, 아직 대답을 못 받은 내 부탁이 이미 된 것처럼 들어 있다. */
  get room(): CrazyRoom | null {
    const { shared, options: { me } } = this;
    if (!shared) return null;
    let room: CrazyRoom = { ...shared, seats: shared.seats.map((seat) => (seat?.who === me ? { ...seat, kind: 'me' } : seat)) };
    for (const { a } of this.pending) if (a.type !== 'say') room = changeCrazyRoom(room, { ...a, at: seatOf(room, me) });
    return room;
  }

  private show(): void {
    const { room } = this, text = JSON.stringify(room);
    if (!room || text === this.seen) return;
    this.seen = text;
    this.options.onRoom(room);
  }

  private send(note: CrazyNote, now: number): void { this.sentAt = now; this.options.send(note); }

  // ── 내가 하는 일 ────────────────────────────────────────────────────────────

  /** 방에서 무엇을 한다. 방장이면 바로 하고, 손님이면 방장에게 부탁한다. */
  act(action: CrazyRoomAction, now: number): void {
    const { shared, options: { me } } = this;
    this.now = now;
    if (!shared || this.done) return;
    const at = seatOf(shared, me);
    if ('at' in action && action.at === at) this.dress = { kit: action.type === 'kit' ? action.kit : this.dress.kit, style: action.type === 'style' ? action.style : this.dress.style };
    if (this.leading) return this.command(action, now);
    if (!('at' in action) || action.at !== at || !this.allowed(at, action)) return;
    const n = ++this.asked;
    this.pending.push({ n, a: action, at: now });
    this.send({ k: 'act', n, a: action }, now);
    this.show();
  }

  /** 손님이 제 자리에서 할 수 있는 것인지. */
  private allowed(at: number, action: CrazyRoomAction): action is CrazyAsk {
    const { shared } = this;
    if (!shared || !('at' in action) || action.at !== at) return false;
    if (action.type === 'say' || action.type === 'kit' || action.type === 'style') return true;
    if (shared.playing) return false;
    return action.type === 'ready' || action.type === 'team' || (action.type === 'move' && action.to < shared.max && shared.seats[action.to]?.kind !== 'net');
  }

  /** 방장이 하는 것. 옆 사람(같은 키보드)은 인터넷 방에 들이지 않고, 인터넷 판이 도는 동안에는 말 · 비상용 · 방귀 · 내보내기만 한다. */
  private command(action: CrazyRoomAction, now: number): void {
    const { shared, options: { me } } = this, { type } = action;
    if (!shared || type === 'guest' || type === 'join' || type === 'start' || type === 'end' || type === 'fold') return;
    if (shared.playing && this.game && !(type === 'say' || type === 'kit' || type === 'style' || type === 'leave')) return;
    if (type === 'leave') {
      const seat = shared.seats[action.at];
      if (!seat || seat.who === me || (shared.playing && seat.kind !== 'net')) return;
      if (seat.who) { this.send({ k: 'no', to: seat.who, why: 'out' }, now); this.heard.delete(seat.who); this.game?.leave(seat.who, now); }
    }
    this.change(changeCrazyRoom(shared, action), now);
  }

  /** 방장: 방을 고치고 모두에게 알린다. */
  private change(next: CrazyRoom, now: number): void {
    const { shared } = this;
    if (!shared || next === shared) return;
    this.shared = { ...shared, ...next, rev: shared.rev + 1 };
    this.dirty = true;
    this.flush(now);
    this.show();
  }

  private flush(now: number): void {
    if (!this.dirty || !this.shared) return;
    if (this.others === 0) { this.dirty = false; return; }
    const wait = GAP - (now - this.roomAt);
    if (wait > 0) { this.options.soon(wait); return; }
    this.dirty = false; this.roomAt = now;
    this.send({ k: 'room', e: this.e, room: { ...this.shared, chat: this.shared.chat.slice(-CHAT) } }, now);
  }

  /** 방장: 판을 시작한다. 시작할 수 없으면 null. */
  start(seed: number, tune: CrazyTune, now: number): CrazyGame | null {
    const { shared } = this;
    this.now = now;
    if (!this.leading || !shared || shared.playing || this.cutOff || crazyBlocked(shared) !== null) return null;
    const { people } = crazyEntry(shared), g = shared.games + 1, match = createCrazyMatch({ ...crazySetup(shared, seed, tune), temper: shared.skill });
    const note: CrazyWorldNote = {
      k: 'world', g, e: this.e, at: -CRAZY_BEAT.ready * (CRAZY_TPS / 1000) * match.pace, no: 0, skill: shared.skill, match, lanes: match.players.map(() => ({ stint: 0, gone: 0, held: 0, keys: [] })),
      owners: people.map(({ who }) => who ?? null), people: people.map(({ name, look, style, who, user }) => ({ name, look, style, who: who ?? null, user: user ?? null })),
    };
    const game = this.play(note, now);
    game.tell(now);
    this.change({ ...changeCrazyRoom(shared, { type: 'start' }), games: g, playing: true } as CrazySharedRoom, now);
    this.opened(game, now);
    return game;
  }

  private play(note: CrazyWorldNote, now: number): CrazyGame {
    const game = this.game = new CrazyGame(note, this.line, now);
    this.lackAt = null; this.leadAt = now; this.leadAway = false;
    return game;
  }

  /** 판이 열렸다고 알린다. 화면이 가려져 있으면 곧바로 비운다. */
  private opened(game: CrazyGame, now: number): void {
    this.options.onGame(game);
    if (this.hidden) this.send({ k: 'away', g: game.g }, now);
  }

  /** 판이 보이는 동안 화면 한 장마다. press 는 지금 내가 누르고 있는 것이다. */
  frame(now: number, press: () => number, watcher: CrazyWatcher): void {
    this.now = now;
    if (this.done || !this.game) return;
    this.game.advance(now, press, watcher);
    if (!this.hidden) this.game.claim(now);
    this.tick(now);
  }

  /** 다른 사람 없이 이 PC 안에서만 판을 한다. 그동안은 아무도 들어오지 못한다. */
  alone(on: boolean, now: number): void {
    const { shared } = this;
    if (!shared || shared.playing === on || (on && this.others > 0)) return;
    this.game = null; // 앞서 끝난 인터넷 판이 이 판의 끝으로 읽히지 않게
    // 방으로 돌아올 때 준비를 푼다. 도중에 돌아와도 저절로 다시 시작하지 않는다.
    this.change({ ...(on ? shared : changeCrazyRoom(shared, { type: 'start' })), playing: on } as CrazySharedRoom, now);
  }
  /** 이 PC 안에서만 한 판이 끝났다. */
  settle(winner: number, now: number): void { if (this.shared && this.leading) this.change(changeCrazyRoom(this.shared, { type: 'end', winner }), now); }

  /**
   * 판이 안 보이게 됐다(창이 가려졌거나 방 화면으로 갔다) · 다시 보인다. 안 보이는 동안 내 자리는 연습 상대가 잇고, 내가 방장이면 다음 사람이 방장이 된다.
   * quit 는 판을 두고 방 화면으로 간 것이다. 방장이 그랬는데 판을 하고 있는 사람이 아무도 없으면 그 판을 접는다. 저마다 창만 가린 것이면 판은 기다린다.
   */
  hide(on: boolean, now: number, quit = false): void {
    this.now = now; this.quit = on && quit;
    if (this.done) return;
    if (on !== this.hidden) {
      this.hidden = on;
      if (this.running) { if (on) this.send({ k: 'away', g: this.game!.g }, now); else this.game!.claim(now, true); }
    }
    if (this.quit) this.tick(now);
  }

  leave(now: number): void {
    if (this.done) return;
    this.done = true;
    if (this.others > 0) this.send({ k: 'bye' }, now);
  }

  /** 통로가 닫혔다. */
  cut(): void { this.end('cut'); }
  /** 내 줄이 살아 있다(남의 소식이 왔거나, 내가 보낸 것을 서버가 받았다). 끊겼다 이어진 것이면 남들이 얼마나 조용했는지를 지금부터 다시 센다. */
  sign(now: number): void {
    this.now = now;
    if (this.cutOff) {
      if (!this.leadAway) this.leadAt = now;
      for (const who of this.heard.keys()) this.heard.set(who, now);
    }
    this.signAt = now;
  }

  private end(why: CrazyPartyEnd): void {
    if (this.done) return;
    this.done = true;
    this.options.onEnd(why);
  }

  // ── 들어가기 ────────────────────────────────────────────────────────────────

  private hello(now: number): void {
    const { name, rules } = this.options;
    this.helloAt = now;
    this.send({ k: 'hello', v: CRAZY_WIRE, rules, name, ...this.dress }, now);
  }

  /** 방장: 들어오겠다는 사람. 판이 도는 동안에는 그 판에 앉아 있던 사람만 다시 들인다. */
  private admit(who: string, user: string, note: Extract<CrazyNote, { k: 'hello' }>, now: number): void {
    const refuse = (why: CrazyRefusal, to = who) => this.send({ k: 'no', to, why }, now), room = this.shared!;
    if (note.v !== CRAZY_WIRE || note.rules !== this.options.rules) return refuse('version');
    if (user === this.options.user) return refuse('twice');
    const at = room.seats.findIndex((seat) => seat?.kind === 'net' && seat.user === user), old = room.seats[at];
    if (old?.who === who) { this.dirty = true; return this.flush(now); }
    const back = this.running && room.playing && this.game!.rename(user, who, now);
    if (old) {
      // 같은 계정이 다시 들어왔다: 나중에 온 쪽을 믿는다.
      if (room.playing && !back) return refuse('playing');
      refuse('twice', old.who); this.heard.delete(old.who!);
      return this.change({ ...room, seats: room.seats.map((seat, i) => (i === at ? { ...old, who } : seat)) }, now);
    }
    if (room.playing && !back) return refuse('playing');
    const next = changeCrazyRoom(room, { type: 'join', who, user, name: note.name, kit: note.kit, style: note.style });
    if (next === room) return refuse('full');
    this.change(next, now);
  }

  // ── 받은 것 ─────────────────────────────────────────────────────────────────

  receive(from: string, user: string, note: CrazyNote, now: number): void {
    const { me } = this.options;
    if (this.done || from === me) return;
    this.sign(now);
    this.heard.set(from, now);
    this.game?.hear(from, now);
    if (from === this.lead && !this.leadAway) this.leadAt = now;
    const { game } = this, member = seatOf(this.shared, from) >= 0;
    switch (note.k) {
      case 'hello': if (this.leading) this.admit(from, user, note, now); break;
      case 'no': if (note.to === me) return this.end(note.why); break;
      case 'bye': this.left(from, now); break;
      case 'ping': if (this.leading) this.send({ k: 'pong', to: from, at: note.at }, now); break;
      case 'pong': if (note.to === me) this.lags = [...this.lags.slice(-7), Math.min(400, Math.max(5, (now - note.at) / 2))]; break;
      case 'act': if (this.leading && member) this.grant(from, note.n, note.a, now); break;
      case 'keys': if (game?.g === note.g) game.keys(note.l, now); break;
      case 'need': if (this.leading && member && game?.g === note.g) game.answer(from, note.fresh === true, now); break;
      case 'away':
        if (game?.g !== note.g || !this.running) break;
        if (this.leading) game.leave(from, now);
        else if (from === this.lead) { this.leadAway = true; this.leadAt = now - RUN.quiet; }
        break;
      case 'beat':
        if (note.e === undefined || !this.heed(from, note.e, now)) break;
        if (this.shared && note.rev !== undefined && note.rev !== this.shared.rev && now - this.helloAt > HELLO) this.hello(now);
        break;
      case 'room': if (this.heed(from, note.e, now)) this.take(note.room, now); break;
      // 도장을 찍는다는 것은 판을 보고 있다는 것이다.
      case 'seal': if (this.heed(from, note.e, now)) { this.leadAway = false; if (game?.g === note.g) game.seal(note, now); } break;
      case 'world':
        if (!this.heed(from, note.e, now) || (note.to !== undefined && note.to !== me) || !this.shared) break;
        if (note.g < Math.max(game?.g ?? 0, this.shared.games)) break; // 지난 판이거나 접은 판이다
        if (game?.g === note.g) game.world(note, now);
        else this.opened(this.play(note, now), now);
        break;
    }
    this.tick(now);
  }

  /** 방장이라고 말하는 소식을 들을지. 더 큰 차례면 그 사람이 새 방장이다. */
  private heed(from: string, e: number, now: number): boolean {
    const order = e - this.e || (from === this.lead ? 0 : from > this.lead ? 1 : -1);
    if (order < 0) {
      // 아직 제가 방장인 줄 안다. 지금의 방과 판을 보내 준다.
      if (this.leading && now - this.correctAt > CORRECT) { this.correctAt = now; this.dirty = true; this.roomAt = -Infinity; if (this.running) this.game!.tell(now); this.flush(now); }
      return false;
    }
    if (order > 0) {
      if (this.leading) this.game?.yield();
      this.e = e; this.lead = from; this.lags = []; this.pingAt = -Infinity; this.dirty = false; this.leadAway = this.leadLeft = false;
    }
    if (!this.leadAway) this.leadAt = now;
    return true;
  }

  private take(room: CrazySharedRoom, now: number): void {
    const { me } = this.options, first = room.chat[0]?.id ?? room.said, old = this.shared?.chat.filter((line) => line.id < first) ?? [], was = this.inside;
    this.shared = { ...room, chat: [...old, ...room.chat].slice(-KEEP) };
    if (this.running && !room.playing && this.game!.g < room.games) this.game = null; // 방장이 그 판을 접었다
    const heard = room.acts[me] ?? 0;
    this.pending = this.pending.filter(({ n }) => n > heard);
    // 조용하다고 빠졌으면(잠깐 끊겼다 돌아왔다) 다시 들어간다.
    if (was && !this.inside) { this.joinAt = now; this.hello(now); }
    this.show();
  }

  /** 방장: 손님의 부탁. */
  private grant(from: string, n: number, a: CrazyAsk, now: number): void {
    const room = this.shared!, at = seatOf(room, from), next = this.allowed(at, a) ? changeCrazyRoom(room, a) : room;
    this.change({ ...next, acts: { ...room.acts, [from]: n } } as CrazySharedRoom, now);
  }

  private left(who: string, now: number): void {
    this.heard.delete(who);
    if (this.leading) { this.game?.leave(who, now); this.drop([who], now); }
    else if (who === this.lead) { this.leadLeft = this.leadAway = true; this.leadAt = now - (this.running ? RUN.quiet : LOBBY.quiet); }
  }

  /** 방장: 그 사람들의 자리를 비운다. */
  private drop(list: readonly string[], now: number): void {
    const room = this.shared!;
    if (!room.seats.some((seat) => seat?.who && list.includes(seat.who))) return;
    this.change({ ...room, seats: room.seats.map((seat) => (seat?.who && list.includes(seat.who) ? null : seat?.ready && !room.playing ? { ...seat, ready: false } : seat)) }, now);
  }

  // ── 때마다 하는 일 ──────────────────────────────────────────────────────────

  /** 1초에 한 번보다 자주 부른다(판이 보이는 동안에는 화면 한 장마다). */
  tick(now: number): void {
    if (this.done) return;
    this.now = now;
    const { shared, options: { me } } = this;
    if (now - this.signAt > LOST && this.others > 0) return this.cut();
    if (!shared || !this.inside) {
      if (shared && now - this.signAt > RUN.cut) this.joinAt = now; // 들어와 있던 사람은 줄이 이어질 때까지 기다린다
      if (now - this.joinAt > JOIN) return this.end('gone');
      if (now - this.helloAt > HELLO) this.hello(now);
      return;
    }
    this.game?.tick(now);
    if (this.leading) this.keepRoom(now); else this.followRoom(now);
    if (this.done) return;
    const beat = this.running ? RUN.beat : this.leading ? LOBBY.host : LOBBY.guest;
    if (this.others > 0 && now - this.sentAt >= beat) this.send({ k: 'beat', ...(this.lead === me ? { e: this.e, rev: this.shared!.rev } : {}) }, now);
  }

  private keepRoom(now: number): void {
    const { game, options: { me } } = this, room = this.shared!;
    if (room.playing && game?.over && game.g === room.games) {
      const { over, players } = game.sync.sure, won = game.people.filter((_, seat) => players[seat].team === over!.winner).map(({ look, name }) => ({ look, name }));
      this.change({ ...changeCrazyRoom(room, { type: 'end', winner: over!.winner, won }), playing: false } as CrazySharedRoom, now);
    } else if (room.playing && this.quit && game && game.owners.every((who) => who === null || who === me)) {
      // 모두 방으로 나왔다: 판을 접는다. 판의 번호를 하나 건너뛰면 그 판을 아직 가진 사람도 접는다(take).
      this.game = null;
      this.change({ ...changeCrazyRoom(room, { type: 'fold' }), games: room.games + 1, playing: false } as CrazySharedRoom, now);
    }
    if (!this.shared!.playing && !this.cutOff) {
      const gone = this.shared!.seats.flatMap((seat) => (seat?.who && seat.who !== this.lead && now - (this.heard.get(seat.who) ?? this.heard.set(seat.who, now).get(seat.who)!) > LOBBY.gone ? [seat.who] : []));
      if (gone.length > 0) this.drop(gone, now);
    }
    this.flush(now);
  }

  private followRoom(now: number): void {
    const { game, running } = this, room = this.shared!;
    // 방장이 조용하면 자리의 차례대로 이어받는다. 판을 안 보고 있는 사람은 잇지 않지만, 방장이 아주 나갔고 판에 남은 사람도 없으면 방 화면에 있는 사람이 잇는다(이어 판을 접는다).
    const { me } = this.options, order = this.heirs(now), turn = order.indexOf(me), { quiet, next } = running ? RUN : LOBBY, wait = next * (turn < 0 ? order.length + seatOf(room, me) : turn);
    const last = () => this.quit && order.length === 0 && (this.leadLeft || now - (this.heard.get(this.lead) ?? -Infinity) >= LOBBY.quiet + wait);
    if (now - this.leadAt >= quiet + wait && (!(running && this.hidden) || last()) && !this.cutOff) return this.takeOver(now);
    // 판이 도는데 내게 없거나 다른 판이다.
    if (room.playing && game?.g !== room.games) {
      this.lackAt ??= now - CRAZY_BEAT.again + 500;
      if (now - this.lackAt >= CRAZY_BEAT.again) { this.lackAt = now; this.send({ k: 'need', g: room.games }, now); }
    } else this.lackAt = null;
    if (this.lags.length < 4 && now - this.pingAt > 1200) { this.pingAt = now; this.send({ k: 'ping', at: now }, now); }
    const kept = this.pending.filter(({ at }) => now - at < ASK);
    if (kept.length !== this.pending.length) { this.pending = kept; this.show(); }
  }

  /** 다음에 방장이 될 사람들: 말을 하고 있고, 판이 돌면 제 자리를 제가 누르고 있는 사람. 자리의 차례다. */
  private heirs(now: number): string[] {
    const { running, game, options: { me } } = this, alive = running ? RUN.alive : LOBBY.alive;
    return this.shared!.seats.flatMap((seat) => {
      const who = seat?.kind === 'net' ? seat.who! : null;
      return who && who !== this.lead && (who === me || now - (this.heard.get(who) ?? -Infinity) < alive) && (!running || game!.owners.includes(who)) ? [who] : [];
    });
  }

  private takeOver(now: number): void {
    const { me } = this.options, gone = this.lead, room = this.shared!;
    this.e += 1; this.lead = me; this.leadAt = now; this.roomAt = -Infinity;
    for (const seat of room.seats) if (seat?.who && seat.who !== gone) this.heard.set(seat.who, now);
    if (this.running) this.game!.lead(gone, now);
    // 판이 도는 동안에는 말없이 끊긴 방장의 자리를 남겨 둔다(돌아올 수 있다).
    const empty = this.leadLeft || !room.playing, asks = this.pending;
    this.leadLeft = this.leadAway = false; this.pending = [];
    // 아무도 이 판을 가지고 있지 않으면(막 돌아온 사람만 남았다) 판은 없던 것으로 한다.
    this.shared = { ...room, host: me, playing: room.playing && this.game?.g === room.games };
    this.change({ ...this.shared, seats: room.seats.map((seat): CrazySeat | null => (empty && seat?.who === gone ? null : seat)) }, now);
    for (const { a } of asks) this.command({ ...a, at: seatOf(this.shared, me) }, now);
  }
}
