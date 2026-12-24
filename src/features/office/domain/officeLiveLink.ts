/**
 * '같이 있기'가 켜진 동안 통로(메인) · 무대 · 채팅 책 · 맞추기를 잇는 자리. React 도 three 도 DOM 도 모른다 — 화면은 useOfficeLive.tsx 가 그린다.
 *
 * - 들고 나기: 무대가 섰고(ready) 창이 보이고(visible) 같이 있기가 켜져 있으면(live) 본다고 알리고, 하나라도 아니면 그만 본다고 알린다. 둘 다 지금
 *   선 자리를 함께 넘긴다(걷다가 가려져도 남의 화면에서 벽에 대고 걷지 않게). 가려진 뒤 20초 기다리기와 다시 붙어 보기는 메인의 일이다.
 * - 무대를 새로 세우면(그래픽 연결이 끊겼다 돌아옴) 그때까지 온 '누가 있나'와, 지금 열려 있는 창문들을 다시 넣어 준다.
 * - 한 번짜리 일(방구 · 창문 · 장난): 무대의 것은 통로로, 남의 것은 무대로 그대로 넘긴다. 창문만 열린 목록을 여기서도 적어 둔다.
 * - 채팅의 차례: 책을 켠다 → 첫 쪽(옛글이라 말풍선 없이) → 그다음에야 새 글 신호. 통로에 붙을 때마다 그사이에 놓친 것을 한 번 다시 읽는다
 *   (배치는 sync.signal(), 채팅은 여기서). 첫 쪽이 맞추기의 답에 실려 오기로 했으면(joined) 그것을 기다리고, 오지 않으면 스스로 읽는다.
 * - 안내 한 줄은 같은 것을 되풀이하지 않는다. 통로가 왜 떨어졌는지는 여기까지 오지 않는다: 오래 안 붙으면 '앱을 다시 켜면 다시 이어져요'라고 적는다.
 * - 말 하나가 시간 안에 닿지 못해도 메인은 같이 있기를 끈다(lost). 꺼진 화면에서는 아무도 서버에 묻지 않으므로, 여기서 두드려 보지 않으면
 *   앱을 껐다 켤 때까지 꺼진 채다 → 보고 있는 동안 채팅을 세 번까지(back) 읽어 본다. 닿으면 메인이 다시 켠다. 세 번 다 안 되면 어떻게 다시
 *   이어지는지를 한 번 알린다(그 뒤에도 화면이 출입을 다시 묻는 때가 있다 — officeOpening.ts 의 reaskOffice 와, 창으로 돌아왔을 때).
 * - 되풀이 타이머가 없다(모두 한 번짜리다).
 */
import { officeCatIsAnchor, officeCatLater } from '../../../shared/officeCat.ts';
import type { OfficeCatAnchor } from '../../../shared/officeCat.ts';
import type { OfficeLiveDeed } from '../../../shared/officeDeed.ts';
import type { OfficeLiveEvent, OfficeLiveMove, OfficeMotionFrame } from '../../../shared/officeLive.ts';
import type { OfficeChatPage } from '../../../shared/officeTogether.ts';
import { OfficeAwaySpeech, OfficeChatBook } from './officeChat.ts';
import type { OfficeChatBridge, OfficeChatTimers } from './officeChat.ts';

export const OFFICE_LIVE_NOTES = {
  off: '지금은 다른 사람이 안 보여요.',
  stayOff: '지금은 다른 사람이 안 보여요. 앱을 다시 켜면 다시 이어져요.',
  gone: '연결이 끊겨 다른 사람이 안 보여요. 잠시 뒤 사무실을 나갔다 다시 들어와 주세요.',
  // 움직임의 하루 몫과 게임 소식의 하루 몫은 따로 센다(v1.170.0) — 알림도 따로다.
  spent: '오늘은 내 움직임이 다른 사람에게 안 보여요. 게임은 그대로 할 수 있어요.',
  gameSpent: '오늘 게임에 쓸 수 있는 양을 다 써서 다른 사람과 하는 게임은 내일 다시 할 수 있어요. 걷는 모습은 그대로 보여요.',
} as const;

/**
 * join 맞추기가 붙기를 기다리는 시간 · page 맞추기의 답에 첫 쪽이 실려 오기를 기다리는 시간 · late 들어왔는데 아직 안 붙었으면 알리는 때
 * (떼고 10초를 쉬었다 다시 붙는 것까지는 조용히 기다린다) · stay 이만큼 안 붙었으면 스스로 돌아오지 않는 것으로 본다(메인은 10 · 30 · 60초 뒤 세 번
 * 붙어 보고 쉰다) · steady 이만큼 붙어 있었으면 다음에 끊길 때 다시 알린다 · back 서버에 닿지 못해 꺼진 뒤 다시 두드려 보기까지.
 */
export const OFFICE_LIVE_LINK = { join: 1500, page: 4000, late: 15_000, stay: 180_000, steady: 60_000, back: [5_000, 30_000, 120_000] } as const;

export interface OfficeLiveLinkBridge extends OfficeChatBridge {
  /** plays 는 장난을 받는지. 보는 동안 그것만 달라졌으면 자리 없이(null) 다시 부른다. */
  watch(on: boolean, at: OfficeLiveMove | null, plays?: boolean, badge?: string): void;
  move(move: OfficeLiveMove): void;
  /** 옛 실행 파일의 다리에는 없다. */
  deed?(deed: OfficeLiveDeed): void;
  motion?(frame: OfficeMotionFrame): void;
}
/** 무대에서 쓰는 것(render/OfficeStage.ts). */
export interface OfficeLiveLinkStage {
  applyLive(event: OfficeLiveEvent): void;
  sayOf(userId: string, text: string): void;
  liveSpot(): OfficeLiveMove;
  /** 이 무대가 사라질 때 남들에게 알릴 것(들고 있던 물건은 집기 전 자리로). 없으면 null. */
  parting?(): OfficeLiveDeed | null;
}
export interface OfficeLiveLinkOptions {
  bridge: OfficeLiveLinkBridge;
  me: { id: string; name: string };
  /** 지금 이름. 모르면 빈 글. */
  nameOf(userId: string): string;
  /** 아래 안내 줄의 한 줄 알림. */
  say(text: string): void;
  /** 배치가 바뀌었을 수 있다(서버의 신호 · 다시 붙음). */
  sceneSignal(): void;
  /** 통로에 붙었다(처음과 다시 붙은 때마다). */
  arrived?(): void;
  newId: () => string;
  timers?: OfficeChatTimers;
  activity?(id: string): string | undefined;
}
/**
 * 화면이 아는 것. owner: 주인은 이 PC 의 것으로 벌써 열었으므로, 맞추기가 붙기를 잠깐 기다려도 보는 사람이 기다리지 않는다.
 * lost: 주인이 끈 것이 아니라 서버에 닿지 못해 꺼져 있다(출입의 offline 표). plays: 장난을 받는다.
 */
export interface OfficeLiveNow { live: boolean; lost?: boolean; ready: boolean; visible: boolean; owner: boolean; plays?: boolean; badge?: string }

const REAL_TIMERS: OfficeChatTimers = {
  set: (run, ms) => setTimeout(run, ms), clear: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>), now: () => Date.now(),
};
const NOBODY: OfficeLiveEvent[] = [{ t: 'status', on: false, pace: 'normal' }, { t: 'online', ids: [] }];

export class OfficeLiveLink {
  readonly book: OfficeChatBook;
  readonly away: OfficeAwaySpeech;
  private readonly options: OfficeLiveLinkOptions;
  private readonly timers: OfficeChatTimers;
  private stage: OfficeLiveLinkStage | null = null;
  private now: OfficeLiveNow = { live: false, ready: false, visible: true, owner: false };
  private watching = false;
  /** 통로에 마지막으로 알린 '장난을 받는다'. */
  private toldPlays = false;
  private toldBadge?: string;
  /** 지금 열려 있는 창문 · 테라스 문. 아무도 만진 적이 없으면 null(새 무대에 넣을 것도 없다). */
  private vents: ReadonlySet<string> | null = null;
  /** 사무실 불(v1.172.0): 마지막으로 들은 것 — 꺼짐이면 true. 아무도 만진 적이 없으면 null. */
  private dark: boolean | null = null;
  /** 고양이들이 마지막으로 사람에게 반응한 일(번호마다 하나, 처음 한 사람과 함께). 새 무대의 고양이도 모두와 같은 데에 있게 한다. */
  private readonly cats: Array<(OfficeCatAnchor & { u: string }) | null> = [null, null];
  /** 내가 물었다고 알린 담배가 저절로 꺼지는 때. 물고 있지 않으면 0. */
  private smokeTill = 0;
  /** 무대를 치우기 앞에 물어 둔 자리. */
  private at: OfficeLiveMove | null = null;
  /** 통로에 붙어 있다 · 그때 · 하루 몫. */
  private up = false;
  private upAt = 0;
  private pace: 'normal' | 'slow' | 'spent' = 'normal';
  /** 게임 소식의 하루 몫(v1.170.0 — 움직임의 몫과 따로 센다). */
  private game: 'normal' | 'slow' | 'spent' = 'normal';
  /** 마지막 '누가 보고 있나'(움직임까지 반영한 지금 자리)와 '앱을 켜 둔 사람'. */
  private here: Extract<OfficeLiveEvent, { t: 'here' }> | null = null;
  private online: Extract<OfficeLiveEvent, { t: 'online' }> | null = null;
  private waiters: Array<{ done(after: number | undefined): void; timer: unknown }> = [];
  /** 첫 쪽을 받았다(그 뒤로는 신호를 바로 책에 준다) / 그 전에 온 신호가 있다. */
  private primed = false;
  private held = false;
  /** 같이 있기가 꺼질 때마다 오른다: 그 전에 물은 채팅의 답은 버린다. */
  private round = 0;
  private pageTimer: unknown = null;
  private offTimer: unknown = null;
  /** 켜진 때 · 서버를 두드려 본 횟수. */
  private liveAt = 0;
  private tries = 0;
  private backTimer: unknown = null;
  private toldOff = false;
  private toldStay = false;
  private toldGone = false;
  /** 방금 말한 사람의 이름(서버의 줄에 적힌 것): 사람 목록에 없을 때만 쓴다. */
  private speaker = '';
  private disposed = false;

  constructor(options: OfficeLiveLinkOptions) {
    this.options = options;
    this.timers = options.timers ?? REAL_TIMERS;
    this.away = new OfficeAwaySpeech(this.timers);
    this.book = new OfficeChatBook({
      bridge: options.bridge, me: options.me, newId: options.newId, timers: this.timers,
      activity: options.activity,
      onSay: (line) => { this.speaker = line.name; this.stage?.sayOf(line.userId, line.body); },
    });
    this.book.setOn(false);
  }

  /** 화면이 아는 것이 달라졌다. 같은 값이면 아무 일도 없다. */
  settle(next: Partial<OfficeLiveNow>): void {
    if (this.disposed) return;
    const was = this.now.live;
    this.now = { ...this.now, ...next };
    if (this.now.live && !was) { this.liveAt = this.timers.now(); this.book.setOn(true); }
    if (!this.now.live && was) this.close();
    this.aim();
    this.seek();
  }

  /** 무대를 세운 바로 뒤(stage)와 치우기 바로 앞(null). */
  attach(stage: OfficeLiveLinkStage | null): void {
    if (this.disposed || stage === this.stage) return;
    if (this.stage) {
      this.at = this.stage.liveSpot();
      // 들고 있던 물건: 통로에서 내려가기까지 20초를 더 기다려 주므로(electron/officeLiveChannel.ts), 그 안에 돌아오면 남들은 떠난 줄도 모른다.
      const last = this.stage.parting?.();
      if (last) this.deed(last);
    }
    // 자리는 치우기 전의 무대에게 물었다: 새 무대의 시작 자리를 알리지 않는다.
    this.stage = null;
    this.aim();
    this.stage = stage;
    if (stage && this.now.live) {
      for (const event of [this.here, this.online]) if (event) stage.applyLive(event);
      if (this.vents) stage.applyLive({ t: 'deed', u: this.options.me.id, deed: { v: 1, k: 'n', w: [...this.vents] } });
      if (this.dark !== null) stage.applyLive({ t: 'deed', u: this.options.me.id, deed: { v: 1, k: 'i', o: this.dark ? 0 : 1 } });
      for (const cat of this.cats) if (cat) stage.applyLive({ t: 'deed', u: this.options.me.id, deed: { v: 1, ...cat, again: 1 } });
    }
    this.aim();
  }

  /** 통로의 소식 하나(window.electronAPI.onOfficeLive). */
  hear(event: OfficeLiveEvent): void {
    if (this.disposed || !this.now.live) return;
    if (event.t === 'signal') {
      if (event.what === 'scene') this.options.sceneSignal();
      else if (this.primed) this.book.signal();
      else this.held = true;
      return;
    }
    if (event.t === 'here') this.here = event;
    else if (event.t === 'online') this.online = event;
    else if (event.t === 'move' && this.here) {
      this.here = { t: 'here', people: this.here.people.map((one) => (one.s === event.s ? { ...one, at: event.move } : one)) };
    } else if (event.t === 'deed') this.note(event.u, event.deed);
    else if (event.t === 'status' && !event.on) this.here = null;
    this.stage?.applyLive(event);
    if (event.t === 'status') this.status(event.on, event.pace, event.game ?? 'normal');
  }

  /** 내가 하는 일이 달라졌다(무대의 onMove). */
  motion(frame: OfficeMotionFrame): void {
    if (this.now.live && this.watching) this.options.bridge.motion?.(frame);
  }
  moved(move: OfficeLiveMove): void { if (this.watching) this.options.bridge.move(move); }

  /** 내가 한 번 한 일(무대의 onDeed). 창을 가리는 바로 그때의 것(들고 있던 사람을 내려놓았다)까지 보낸다 — 붙어 있는지는 메인이 본다. */
  deed(deed: OfficeLiveDeed): void {
    this.note(this.options.me.id, deed);
    if (!this.now.live || !(this.watching || this.up)) return;
    if (deed.k === 'k') this.smokeTill = deed.t > 0 ? this.timers.now() + deed.t * 1000 : 0;
    this.options.bridge.deed?.(deed);
  }
  /** 새 무대에 다시 넣을 것을 적어 둔다: 창문 · 불 · 고양이. */
  private note(u: string, deed: OfficeLiveDeed): void {
    if (deed.k === 'd') {
      if (!officeCatIsAnchor(deed)) return;
      const { again, u: first, ...rest } = deed, anchor = { ...rest, u: again && first ? first : u }, last = this.cats[deed.c];
      if (!last || officeCatLater(anchor, last)) this.cats[deed.c] = anchor;
    } else if (deed.k === 'i') this.dark = deed.o === 0;
    else if (deed.k === 'n') this.vents = new Set(deed.w);
    else if (deed.k === 'w') {
      const open = new Set(this.vents);
      if (deed.o) open.add(deed.p); else open.delete(deed.p);
      this.vents = open;
    }
  }

  /** 화면 밖에 있는 사람의 말(무대의 onSpeechAway). */
  spokeAway(userId: string, text: string): void {
    if (this.now.live) this.away.say(this.options.nameOf(userId) || this.speaker, text);
  }

  /**
   * 붙을 때까지 최대 1.5초 기다렸다가 채팅을 어디까지 읽었는지를 준다 — 맞추기의 첫 물음이 실어 보내고, 답의 첫 쪽은 receiveChat 으로 온다.
   * 꺼져 있으면 곧바로 undefined. 손님은 사무실을 받아야 무대가 서고, 무대가 서야 붙는다: 기다리지 않고 바로 묻고, 붙을 때 한 번 더 맞춘다.
   */
  joined(): Promise<number | undefined> {
    if (this.disposed || !this.now.live) return Promise.resolve(undefined);
    if (this.up || (!this.watching && !this.now.owner)) return Promise.resolve(this.book.last());
    return new Promise((resolve) => {
      const waiter = {
        done: (after: number | undefined) => {
          this.timers.clear(waiter.timer);
          this.waiters = this.waiters.filter((one) => one !== waiter);
          resolve(after);
        },
        timer: this.timers.set(() => waiter.done(this.now.live ? this.book.last() : undefined), OFFICE_LIVE_LINK.join),
      };
      this.waiters.push(waiter);
    });
  }

  /** 맞추기의 답에 실려 온 채팅. 말풍선은 띄우지 않는다(말하던 때가 지난 글이다). */
  receiveChat(page: OfficeChatPage): void {
    if (this.disposed || !this.now.live) return;
    this.book.receive(page, true);
    this.prime();
  }

  dispose(): void {
    if (this.disposed) return;
    // 사무실을 떠날 때는 무대보다 통로가 먼저 놓인다: 무대가 담배를 끄는 소식은 나갈 곳이 없으므로 여기서 먼저 알린다. 안 그러면 채널이 남아
    // 있는 동안 남의 화면에서 계속 피운다.
    if (this.smokeTill > this.timers.now()) this.deed({ v: 1, k: 'k', t: 0 });
    // 무대를 먼저 치웠으면 그때의 자리(at)를, 아니면 지금 선 자리를 남기고 간다.
    this.attach(null);
    this.now = { ...this.now, live: false };
    this.stopTimers();
    this.stopBack();
    for (const waiter of [...this.waiters]) waiter.done(undefined);
    this.away.clear();
    this.book.dispose();
    this.disposed = true;
  }

  // ── 들고 나기 ──

  private aim(): void {
    const { live, ready, visible, plays = false, badge } = this.now, want = live && ready && visible && !!this.stage, again = want === this.watching;
    if (again && (!want || (plays === this.toldPlays && badge === this.toldBadge))) return;
    this.toldBadge = badge;
    this.toldPlays = plays;
    // 보는 동안 장난 받기만 달라졌다: 자리는 싣지 않는다(걷는 중에 선 자리로 알리면 남의 화면에서 멈칫한다).
    if (again) { this.options.bridge.watch(true, null, plays, badge); return; }
    this.watching = want;
    this.options.bridge.watch(want, this.stage?.liveSpot() ?? this.at, plays, badge);
    this.stopOff();
    if (want && !this.up) this.offTimer = this.timers.set(() => this.late(), OFFICE_LIVE_LINK.late);
  }

  /** 같이 있기가 꺼졌다(주인이 끔 · 서버에 닿지 못함): 남들이 사라지고 채팅이 빈다. */
  private close(): void {
    this.round += 1;
    // 켜지자마자 또 꺼지기를 되풀이하면 두드려 보는 횟수를 이어서 센다.
    if (this.timers.now() - this.liveAt >= OFFICE_LIVE_LINK.steady) { this.tries = 0; this.toldGone = false; }
    const shown = this.up;
    this.up = false;
    this.here = this.online = null;
    for (const event of NOBODY) this.stage?.applyLive(event);
    for (const waiter of [...this.waiters]) waiter.done(undefined);
    this.stopTimers();
    this.primed = this.held = false;
    this.away.clear();
    this.book.setOn(false);
    if (shown && this.watching) this.tellOff();
  }

  /** 서버에 닿지 못해 꺼졌고 보고 있다: 조금 뒤 한 번 두드려 본다. 닿으면 메인이 출입을 다시 알려 켜진다. 창을 가렸다 오면 처음부터 다시 센다. */
  private seek(): void {
    const { live, lost, ready, visible } = this.now;
    if (live || !lost || !ready || !visible) {
      this.stopBack();
      if (!visible) this.tries = 0;
      return;
    }
    const wait = OFFICE_LIVE_LINK.back[this.tries];
    if (this.backTimer !== null || wait === undefined) return;
    this.backTimer = this.timers.set(() => {
      this.backTimer = null;
      this.tries += 1;
      this.options.bridge.read(this.book.last()).then((answer) => answer.ok, () => false).then((reached) => {
        if (this.disposed) return;
        if (!reached) this.tellGone();
        this.seek();
      });
    }, wait);
  }
  /** 두드려 볼 것을 다 썼다. 켜져 있던 적이 있을 때만 한 번 알린다(처음부터 꺼 둔 같이 있기를 끊긴 것으로 말하지 않는다). */
  private tellGone(): void {
    const { live, lost, ready, visible } = this.now;
    if (live || !lost || !ready || !visible || this.toldGone || this.liveAt === 0 || this.tries < OFFICE_LIVE_LINK.back.length) return;
    this.toldGone = true;
    this.options.say(OFFICE_LIVE_NOTES.gone);
  }
  private stopBack(): void {
    if (this.backTimer !== null) this.timers.clear(this.backTimer);
    this.backTimer = null;
  }

  // ── 통로의 상태와 안내 ──

  private status(on: boolean, pace: 'normal' | 'slow' | 'spent', game: 'normal' | 'slow' | 'spent'): void {
    const was = this.up;
    this.up = on;
    if (on && !was) {
      this.upAt = this.timers.now();
      this.toldStay = false;
      this.stopOff();
      this.arrived();
    }
    if (!on && was && this.watching) {
      this.tellOff();
      this.offTimer = this.timers.set(() => this.stayed(), OFFICE_LIVE_LINK.stay);
    }
    if (pace === 'spent' && this.pace !== 'spent' && on) this.options.say(OFFICE_LIVE_NOTES.spent);
    if (game === 'spent' && this.game !== 'spent' && on) this.options.say(OFFICE_LIVE_NOTES.gameSpent);
    if (on) { this.pace = pace; this.game = game; }
  }
  /** 붙었다 떨어졌다를 짧게 되풀이하는 동안에는 한 번만 알린다. */
  private tellOff(): void {
    if (this.toldOff && this.timers.now() - this.upAt < OFFICE_LIVE_LINK.steady) return;
    this.toldOff = true;
    this.options.say(OFFICE_LIVE_NOTES.off);
  }
  private late(): void {
    this.offTimer = this.timers.set(() => this.stayed(), OFFICE_LIVE_LINK.stay - OFFICE_LIVE_LINK.late);
    if (!this.toldOff) { this.toldOff = true; this.options.say(OFFICE_LIVE_NOTES.off); }
  }
  private stayed(): void {
    this.offTimer = null;
    if (this.toldStay) return;
    this.toldStay = true;
    this.options.say(OFFICE_LIVE_NOTES.stayOff);
  }
  private stopOff(): void {
    if (this.offTimer !== null) this.timers.clear(this.offTimer);
    this.offTimer = null;
  }

  // ── 채팅의 차례 ──

  /** 붙었다. 맞추기가 기다리고 있었으면 그 답에 첫 쪽이 온다. 아니면 붙기 전에 놓친 것을 한 번 다시 읽는다. */
  private arrived(): void {
    this.options.arrived?.();
    if (this.waiters.length > 0) {
      for (const waiter of [...this.waiters]) waiter.done(this.book.last());
      this.stopPage();
      this.pageTimer = this.timers.set(() => { this.pageTimer = null; if (!this.primed) void this.catchUp(); }, OFFICE_LIVE_LINK.page);
      return;
    }
    this.options.sceneSignal();
    void this.catchUp();
  }

  private async catchUp(): Promise<void> {
    const { round } = this;
    let page: OfficeChatPage | null = null;
    this.primed = false;
    try {
      const answer = await this.options.bridge.read(this.book.last());
      if (answer.ok) page = answer.value;
    } catch { /* 닿지 못한 것과 같다: 다음 신호에 다시 읽는다 */ }
    if (this.disposed || round !== this.round) return;
    if (page) this.book.receive(page, true);
    this.prime();
  }

  private prime(): void {
    this.primed = true;
    this.stopPage();
    if (!this.held) return;
    this.held = false;
    this.book.signal();
  }

  private stopPage(): void {
    if (this.pageTimer !== null) this.timers.clear(this.pageTimer);
    this.pageTimer = null;
  }
  private stopTimers(): void { this.stopOff(); this.stopPage(); }
}
