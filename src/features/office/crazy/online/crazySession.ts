/**
 * 인터넷 방 하나와 이 화면을 잇는다: 통로(메인의 electron/crazyChannel.ts, 미리보기는 mocks/crazyLivePreview.ts)에서 온 것을 방(crazyParty.ts)에 넣고,
 * 방이 보낼 것을 통로로 내보내고, 방장이면 열린 방을 사무실에 알린다(officeDeed.ts 의 k 'q'). 화면 부품의 밖에 살아서, 방과 판을 오가거나 대기실을
 * 접어 두어도 그대로 이어진다.
 *
 * 때는 모두 performance.now() 다 — 화면 한 장의 때(requestAnimationFrame)와 같은 시계라야 한다.
 */
import type { CrazyLiveEvent, CrazyLiveOpened, CrazyPace } from '../../../../shared/crazyLive.ts';
import type { OfficeLiveDeed } from '../../../../shared/officeDeed.ts';
import type { OfficeLiveEvent } from '../../../../shared/officeLive.ts';
import { memberKey } from '../../club/clubWire.ts';
import type { CrazyRoom, CrazyRoomAction } from '../crazyRoom.ts';
import type { CrazyStyle } from '../crazyStyles.ts';
import type { CrazyKit, CrazyTune } from '../rules/types.ts';
import type { CrazyGame, CrazyWatcher } from './crazyGame.ts';
import { CrazyParty } from './crazyParty.ts';
import type { CrazyPartyEnd, CrazyPartyOptions } from './crazyParty.ts';
import { crazyRulesMark } from './crazyRules.ts';
import { readCrazyNote } from './crazyWire.ts';
import type { CrazyNote } from './crazyWire.ts';

/** 이 화면이 쓰는 통로. */
export interface CrazyPort {
  open(room: number): Promise<CrazyLiveOpened>;
  send(note: CrazyNote): void;
  close(): void;
  listen(hear: (event: CrazyLiveEvent) => void): () => void;
  /** 사무실 통로: 열린 방을 알리고, 누가 묻는지 듣는다. */
  tell(deed: OfficeLiveDeed): void;
  listenOffice(hear: (event: OfficeLiveEvent) => void): () => void;
}

type Api = Window['electronAPI'] | undefined;
const ports = new WeakMap<object, CrazyPort>();

/** 앱의 통로. 부를 때마다 같은 것을 준다. 이 통로가 없는 실행이면 null. */
export function crazyPort(api: Api = typeof window === 'undefined' ? undefined : window.electronAPI): CrazyPort | null {
  const { crazyLiveOpen, crazyLiveSend, crazyLiveClose, onCrazyLive } = api ?? {};
  if (!api || !crazyLiveOpen || !crazyLiveSend || !crazyLiveClose || !onCrazyLive) return null;
  let port = ports.get(api);
  if (!port) {
    ports.set(api, port = {
      open: crazyLiveOpen, send: crazyLiveSend, close: crazyLiveClose, listen: onCrazyLive,
      tell: (deed) => api.officeLiveDeed?.(deed), listenOffice: (hear) => api.onOfficeLive?.(hear) ?? (() => undefined),
    });
  }
  return port;
}

/** 통로마다 마지막에 방을 연 쪽. 통로는 방 하나만 담으므로, 뒤늦게 답을 받은 앞의 것이 새 방에 끼어들거나 닫지 않게 한다. */
const holders = new WeakMap<CrazyPort, CrazySession>();

/** 방에서 나오게 된 까닭. spent 는 오늘 몫을 다 쓴 것, off 는 같이 있기가 꺼졌거나 로그인이 바뀐 것, moved 는 같은 계정이 다른 PC 에서 들어온 것. */
export type CrazySessionEnd = CrazyPartyEnd | 'spent' | 'off' | 'moved';
export const CRAZY_END_WORDS: Readonly<Record<CrazySessionEnd, string>> = {
  version: '앱 버전이 달라서 같이 할 수 없어요. 둘 다 새 버전으로 업데이트한 뒤 다시 들어와 주세요.',
  full: '방이 꽉 찼어요.',
  playing: '판이 도는 중이에요. 끝나면 들어갈 수 있어요.',
  twice: '같은 계정이 이미 그 방에 있어요.',
  moved: '다른 PC 에서 이 방에 들어가서 여기서는 나왔어요.',
  out: '방장이 방에서 내보냈어요.',
  gone: '방이 닫혔거나 방장과 연결되지 않아요.',
  cut: '인터넷 연결이 끊겨서 방에서 나왔어요.',
  off: '사무실 같이 있기가 꺼져 있어서 인터넷으로 같이 할 수 없어요.',
  spent: '오늘 인터넷으로 같이 할 수 있는 만큼을 다 썼어요. 내일 다시 할 수 있고, 연습 상대와는 지금도 할 수 있어요.',
};

/** 방에서의 내 모습. */
export interface CrazyMe { user: string; name: string; kit: CrazyKit; style: CrazyStyle }

export interface CrazySessionOptions {
  port: CrazyPort;
  me: CrazyMe;
  /** 방에서 나오게 됐다(내가 나간 것이 아니다). */
  onEnd(why: CrazySessionEnd): void;
  now?: () => number;
  /** 이 앱의 규칙의 지문. 시험에서만 바꾼다. */
  rules?: string;
}

/** 화면에 보일 것. 하나라도 달라지면 새것이 된다. */
export interface CrazySessionView {
  /** 아직 들어가지 못했으면 null. */
  room: CrazyRoom | null;
  leading: boolean;
  /** 방장의 접속 이름. */
  host: string;
  /** 나 말고 인터넷으로 와 있는 사람의 수. */
  others: number;
  /** 방의 판이 도는 중인지. */
  playing: boolean;
  /** 마지막으로 열린 판. */
  game: CrazyGame | null;
  /** 내 인터넷이 끊긴 것 같은지. */
  cut: boolean;
  pace: CrazyPace;
}

/** 방을 알리는 간격 · 통로가 붙기를 기다리는 시간(ms). */
const AD_GAP = 2000, UP_WAIT = 8000;

export class CrazySession {
  readonly number: number;
  view: CrazySessionView = { room: null, leading: false, host: '', others: 0, playing: false, game: null, cut: false, pace: 'normal' };
  done = false;
  private readonly options: CrazySessionOptions;
  private readonly now: () => number;
  private readonly rules: string;
  private party: CrazyParty | null = null;
  private room: CrazyRoom | null = null;
  private me = '';
  private up = false;
  private readonly hearers = new Set<() => void>();
  private readonly offs: (() => void)[];
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  /** 마지막으로 알린 방과 그때 · 다음 알림을 기다리는지. */
  private told = '';
  private toldAt = -Infinity;
  private telling = false;
  /** 창이 가려졌는지 · 판이 아니라 방 화면을 보고 있는지. */
  private covered = false;
  private strayed = true;
  /** 사무실에 와 있는 다른 사람들. 새로 온 사람에게 이 방을 알린다. */
  private here: ReadonlySet<string> = new Set();
  /** 남의 방에 들어가는 것인지. */
  private readonly joins: boolean;

  private constructor(options: CrazySessionOptions, number: number, joins: boolean) {
    this.options = options; this.number = number; this.joins = joins;
    this.now = options.now ?? (() => performance.now());
    this.rules = options.rules ?? crazyRulesMark();
    this.offs = [options.port.listen(this.hear), options.port.listenOffice(this.hearOffice)];
  }

  /** 이 PC 안에서만 하던 방을 동료가 들어올 수 있게 연다. room 은 통로가 열린 순간의 방을 준다. 통로를 쓸 수 없으면 그 까닭을 준다. */
  static async open(options: CrazySessionOptions, room: () => CrazyRoom, number = 1 + Math.floor(Math.random() * 0x7ffffffe)): Promise<CrazySession | 'off' | 'spent'> {
    const session = new CrazySession(options, number, false), why = await session.link();
    if (why) return why;
    session.party = CrazyParty.open(session.partyOptions(), room(), session.now());
    session.refresh();
    return session;
  }

  /** 열린 방에 들어간다. 방장이 자리를 줄 때까지 view.room 은 null 이고, 들어가지 못하면 onEnd 가 불린다. rules 는 방장의 앱의 지문이다. */
  static async join(options: CrazySessionOptions, number: number, rules: string): Promise<CrazySession | 'off' | 'spent' | 'version'> {
    if (rules !== (options.rules ?? crazyRulesMark())) return 'version';
    const session = new CrazySession(options, number, true), why = await session.link();
    if (why) return why;
    if (session.up) session.enter(); else session.after(UP_WAIT, () => { if (!session.party) session.finish('gone'); });
    return session;
  }

  private async link(): Promise<'off' | 'spent' | null> {
    const { port } = this.options;
    holders.set(port, this);
    const opened = await port.open(this.number).catch((): CrazyLiveOpened => ({ ok: false, why: 'off' }));
    if (opened.ok && holders.get(port) === this) { this.me = opened.me; return null; }
    this.stop();
    return opened.ok ? 'off' : opened.why;
  }

  private partyOptions(): CrazyPartyOptions {
    const { port, me } = this.options;
    return {
      ...me, me: this.me, rules: this.rules, send: (note) => port.send(note),
      onRoom: (room) => { this.room = room; },
      onGame: () => { this.strayed = false; this.peek(); },
      onEnd: (why) => this.finish(why === 'twice' && this.room ? 'moved' : why),
      soon: (ms) => this.after(ms, () => this.do((party, now) => party.tick(now))),
    };
  }

  private enter(): void { this.party = CrazyParty.join(this.partyOptions(), this.now()); }

  // ── 화면이 부르는 것 ────────────────────────────────────────────────────────

  /** 보일 것이 달라질 때마다 부른다. 되돌리는 함수를 준다. */
  watch = (hear: () => void): (() => void) => { this.hearers.add(hear); return () => { this.hearers.delete(hear); }; };
  /** 지금 보일 것(useSyncExternalStore 가 읽는다). */
  look = (): CrazySessionView => this.view;

  act(action: CrazyRoomAction): void { this.do((party, now) => party.act(action, now)); }
  /** 방장: 판을 시작한다. 다른 사람이 있을 때만 — 혼자면 alone 으로 이 PC 안에서 한다. */
  start(seed: number, tune: CrazyTune): void { this.do((party, now) => { if (this.view.pace === 'normal') party.start(seed, tune, now); }); }
  /** 다른 사람이 아직 없을 때 이 PC 안에서만 연습 상대와 한다. 그동안은 아무도 들어오지 못한다. */
  alone(on: boolean): void { this.do((party, now) => party.alone(on, now)); }
  /** 그 판이 끝났다. */
  settle(winner: number): void { this.do((party, now) => { party.settle(winner, now); party.alone(false, now); }); }
  /** 판이 보이는 동안 화면 한 장마다. */
  frame(now: number, press: () => number, watcher: CrazyWatcher): void { this.party?.frame(now, press, watcher); this.refresh(); }
  /** 창이 가려졌다 · 다시 보인다. 가려진 동안 내 자리는 연습 상대가 잇는다. */
  cover(on: boolean): void { this.covered = on; this.peek(); }
  /** 방 화면으로 갔다(판이 끝났거나, 도는 판을 두고 갔다) · 도는 판으로 돌아왔다. */
  stray(on: boolean): void { this.strayed = on; this.peek(); this.rest(); }

  /** 방에서 나간다. */
  leave(): void {
    if (this.done) return;
    this.party?.leave(this.now());
    this.close();
  }

  // ── 안쪽 ────────────────────────────────────────────────────────────────────

  private do(work: (party: CrazyParty, now: number) => void): void {
    if (!this.party || this.done) return;
    work(this.party, this.now());
    this.refresh();
  }

  private peek(): void { this.do((party, now) => party.hide(this.covered || this.strayed, now, this.strayed)); }

  /** 오늘 몫을 다 썼으면 방에서 나온다. 하던 판은 끝까지 하고, 결과를 보고 방으로 돌아온 뒤다. */
  private rest(): void { if (this.view.pace !== 'normal' && this.strayed && this.view.game?.over !== false) this.finish('spent'); }

  private readonly hear = (event: CrazyLiveEvent): void => {
    if (this.done) return;
    if (event.t === 'up') { this.up = true; if (this.joins && this.me && !this.party) this.enter(); else this.tell(true); }
    else if (event.t === 'down') this.up = false;
    else if (event.t === 'closed') this.finish('off');
    else if (event.t === 'share') { this.show({ ...this.view, pace: event.pace }); if (event.pace === 'stopped') this.finish('spent'); else this.rest(); }
    else if (event.t === 'tick') { this.do((party, now) => party.tick(now)); this.rest(); }
    else if (event.t === 'sign') this.do((party, now) => party.sign(now));
    else { const note = readCrazyNote(event.note); if (note) this.do((party, now) => party.receive(event.from, event.user, note, now)); }
  };

  private refresh(): void {
    const { party, view } = this;
    if (!party || this.done) return;
    const next: CrazySessionView = { room: this.room, leading: party.leading, host: party.host, others: party.others, playing: party.playing, game: party.game, cut: party.cutOff, pace: view.pace };
    if ((Object.keys(next) as (keyof CrazySessionView)[]).every((key) => next[key] === view[key])) return;
    this.show(next);
    this.tell();
  }

  private show(view: CrazySessionView): void {
    this.view = view;
    for (const hear of [...this.hearers]) hear();
  }

  // ── 열린 방 알리기 ──────────────────────────────────────────────────────────

  private readonly hearOffice = (event: OfficeLiveEvent): void => {
    if (event.t === 'deed' && event.deed.k === 'q' && event.deed.r === 0) this.tell(true);
    else if (event.t === 'status' && !event.on) this.here = new Set();
    else if (event.t === 'here') {
      const before = this.here;
      this.here = new Set(event.people.map(({ u }) => u));
      if ([...this.here].some((who) => !before.has(who))) this.tell(true);
    }
  };

  /** 방장이면 이 방을 사무실에 알린다: 달라졌거나, 누가 묻거나 새로 왔을 때(again). AD_GAP 에 한 번까지다. */
  private tell(again = false): void {
    const { view: { room, leading, others, playing, game } } = this;
    if (!room || !leading || !this.up || this.done) { this.told = ''; return; }
    const crew = room.seats.flatMap((seat) => (seat?.user ? [seat.user] : [])), left = playing && game ? game.people.flatMap(({ user }) => (user && !crew.includes(user) ? [user] : [])) : [];
    const ad: OfficeLiveDeed = {
      v: 1, k: 'q', r: this.number, c: others + 1, m: Math.max(room.max, others + 1), t: room.title, p: playing ? 1 : 0, f: this.rules, w: [...crew.map(memberKey), ...left.map((user) => -memberKey(user))].slice(0, 8),
    }, text = JSON.stringify(ad);
    if (text === this.told && !again) return;
    this.told = '';
    if (this.telling) return;
    const wait = AD_GAP - (this.now() - this.toldAt);
    if (wait > 0) { this.telling = true; this.after(wait, () => { this.telling = false; this.tell(true); }); return; }
    this.told = text; this.toldAt = this.now();
    this.options.port.tell(ad);
  }

  // ── 끝 ──────────────────────────────────────────────────────────────────────

  private after(ms: number, work: () => void): void {
    const timer = setTimeout(() => { this.timers.delete(timer); if (!this.done) work(); }, ms);
    this.timers.add(timer);
  }

  private finish(why: CrazySessionEnd): void {
    if (this.done) return;
    this.party?.leave(this.now());
    this.close();
    this.options.onEnd(why);
  }

  private close(): void {
    // 내가 알린 방은 내가 거둔다. 다른 사람이 있으면 다음 방장이 곧바로 새로 알린다 — 그 사람까지 함께 나갔어도 끝난 방이 목록에 남지 않는다.
    if (this.view.leading) this.options.port.tell({ v: 1, k: 'q', r: this.number, c: 0 });
    this.stop();
    if (holders.get(this.options.port) === this) this.options.port.close();
  }

  private stop(): void {
    this.done = true;
    for (const off of this.offs) off();
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }
}
