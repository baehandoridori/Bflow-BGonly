/**
 * 사무실의 오늘 채팅을 화면 쪽에서 쥔 책 — 줄, 보내는 중인 말, 서버에서 어디까지 읽었나, 안 본 수.
 * 아래의 칸(ui/OfficeChatInput.tsx)과 옆 패널(ui/OfficeChatPanel.tsx)이 같이 본다. three 도 DOM 도 React 도 없다.
 *
 * - 서버에 닿는 길은 넘겨받은 bridge 뿐이다(window.electronAPI.officeChat* — IPC → 메인 → 세션 토큰 함수).
 * - 보내기: 내 말은 바로 목록과 말풍선(onSay)에 뜨고, 서버의 답이 오면 clientId 로 바꿔 끼운다. 못 보낸 말은 'failed' 로 남아 사람이
 *   '다시'를 누르면 같은 clientId 로 다시 간다(서버는 같은 번호를 두 번 쓰지 않는다). 잇달아 한 말은 앞의 답이 온 뒤에 다음 것을
 *   보낸다 — 한꺼번에 보내면 길에서 앞뒤가 바뀐다.
 * - 받기: 줄은 서버의 번호로 서고, 같은 clientId 는 한 줄이다(답보다 신호가 먼저 와서 내 줄이 두 번 와도).
 * - **'어디까지 읽었나'(last)는 읽어 온 쪽(receive)만 올린다.** 내 말의 답에 든 번호로 올리면, 바로 앞 번호의 남의 말을 아직 읽지
 *   않았을 때 그 줄을 영영 건너뛴다.
 * - 읽는 때: 들어올 때의 sync(밖에서 receive 로 준다), 새 글 신호(0.3초 모아 한 번), 못 읽은 것이 남은 채 패널을 열 때. 되풀이해서 읽지 않는다.
 * - 안 본 수는 이 실행의 기억이다. 서버에도 파일에도 '읽음'을 적지 않는다.
 *
 * 쓰는 쪽이 지킬 것: 같이 있기가 꺼지면 setOn(false), 다시 켜지면 **setOn(true) 를 먼저** 부르고 새로 받은 것을 준다 — 꺼진 동안 받은 것은
 * 버린다(서버는 끌 때 오늘 채팅을 모두 지운다). 채널이 끊겼다 다시 붙어 밀린 글을 받을 때도 first 로 주면 옛말이 말풍선으로 뜨지 않는다.
 */
import { officeChatClean } from '../../../shared/officeTogether.ts';
import type { OfficeAnswer, OfficeChatLine, OfficeChatPage } from '../../../shared/officeTogether.ts';

/** 화면에 쥐고 있는 줄 수(서버가 한 번에 주는 수와 같다). */
export const OFFICE_CHAT_LINES = 200;
/** 새 글 신호를 모으는 시간. */
export const OFFICE_CHAT_SIGNAL_MS = 300;

/** 안 보내진 줄의 id 는 0. note 는 못 보낸 까닭(서버가 말한 글 그대로) — 까닭이 없으면(닿지 못함) 없다. */
export interface OfficeChatEntry extends OfficeChatLine { state: 'sent' | 'sending' | 'failed'; note?: string }
/** lines: 보내진 줄이 번호대로, 아직 안 보내진 내 말이 그 뒤에. day 는 서버가 본 오늘(아직 받은 적이 없으면 빈 글). */
export interface OfficeChatState { day: string; lines: readonly OfficeChatEntry[]; unread: number; on: boolean }
export interface OfficeChatBridge {
  send(clientId: string, body: string): Promise<OfficeAnswer<OfficeChatLine>>;
  read(after: number): Promise<OfficeAnswer<OfficeChatPage>>;
}
/** 시계와 타이머(테스트가 바꿔 끼운다). */
export interface OfficeChatTimers { set(run: () => void, ms: number): unknown; clear(timer: unknown): void; now(): number }
const REAL_TIMERS: OfficeChatTimers = {
  set: (run, ms) => setTimeout(run, ms), clear: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>), now: () => Date.now(),
};
export interface OfficeChatBookOptions {
  bridge: OfficeChatBridge;
  me: { id: string; name: string };
  /** 줄의 번호(UUID). */
  newId: () => string;
  timers?: OfficeChatTimers;
  /** 방금 누가 말했다(내 말 포함): 말풍선을 띄운다. 처음 받은 예전 글로는 부르지 않는다. */
  onSay: (line: OfficeChatLine) => void;
}

/**
 * 이 실행에서 채팅을 어디까지 봤나(계정 id → 번호). 사무실을 나갔다 다시 들어오면 책이 새로 서는데, 그때 이미 본 글에 점이 다시
 * 찍히지 않게 책 밖에 둔다. 앱을 끄면 사라진다.
 */
const seenInRun = new Map<string, number>();

const isSent = (line: OfficeChatEntry) => line.state === 'sent';

/** 보내진 줄은 번호대로, 안 보내진 내 말은 말한 차례대로 그 뒤에. 넘치면 옛 줄부터 뺀다(안 보내진 말은 빼지 않는다). */
function arrange(lines: readonly OfficeChatEntry[]): readonly OfficeChatEntry[] {
  const sent = lines.filter(isSent).sort((a, b) => a.id - b.id), waiting = lines.filter((line) => !isSent(line));
  return [...sent.slice(Math.max(0, sent.length + waiting.length - OFFICE_CHAT_LINES)), ...waiting];
}

export class OfficeChatBook {
  private readonly options: OfficeChatBookOptions;
  private readonly timers: OfficeChatTimers;
  private lines: readonly OfficeChatEntry[] = [];
  private day = '';
  private on = true;
  private open = false;
  /** 서버에서 읽어 온 마지막 번호. */
  private after = 0;
  private timer: unknown = null;
  private reading = false;
  /** 읽는 중에 또 신호가 왔다. */
  private again = false;
  /** 마지막 읽기가 실패했다: 다음 신호나 패널을 여는 때에 다시 읽는다. */
  private missed = false;
  /** 같이 있기가 꺼질 때마다 오른다. 그 전에 보낸 물음의 답은 버린다. */
  private round = 0;
  /** 앞의 말을 다 보낸 때. 다음 말은 이것을 기다렸다 보낸다. */
  private tail: Promise<void> = Promise.resolve();
  private disposed = false;
  private state: OfficeChatState = { day: '', lines: [], unread: 0, on: true };
  private readonly listeners = new Set<() => void>();

  constructor(options: OfficeChatBookOptions) {
    this.options = options;
    this.timers = options.timers ?? REAL_TIMERS;
  }

  getState = (): OfficeChatState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  /** 서버에서 읽어 온 마지막 번호(sync 에 싣는다). 아직 읽은 적이 없으면 0. */
  last(): number { return this.after; }

  /** 읽어 온 채팅을 받는다. first 면 목록에만 넣고 말풍선은 띄우지 않는다(처음 받는 것은 first 를 주지 않아도 그렇다). */
  receive(page: OfficeChatPage, first = false): void {
    // 앞 날의 답은 자정 전에 떠난 늦은 답이다.
    if (this.disposed || !this.on || page.day < this.day) return;
    const { id: me } = this.options.me, quiet = first || this.day === '', turned = this.day !== '' && page.day !== this.day;
    const book = new Map((turned ? this.lines.filter((line) => !isSent(line)) : this.lines).map((line) => [line.clientId, line] as const));
    const said: OfficeChatLine[] = [];
    for (const line of page.lines) {
      if (!quiet && line.userId !== me && line.id > this.after && !book.has(line.clientId)) said.push(line);
      book.set(line.clientId, { ...line, state: 'sent' });
    }
    this.after = page.lines.reduce((top, line) => Math.max(top, line.id), this.after);
    this.day = page.day;
    this.lines = arrange([...book.values()]);
    this.publish();
    for (const line of said) this.options.onSay(line);
  }

  /** 새 글이 있다는 신호(내용 없음). 0.3초 모아 한 번 읽고, 읽는 중에 왔으면 끝난 뒤 한 번 더 읽는다. */
  signal(): void {
    if (this.disposed || !this.on) return;
    if (this.reading) { this.again = true; return; }
    // 먼저 온 신호부터 0.3초다. 올 때마다 미루면 말이 쉬지 않고 오가는 동안 아무것도 못 읽는다.
    this.timer ??= this.timers.set(() => { this.timer = null; void this.read(); }, OFFICE_CHAT_SIGNAL_MS);
  }

  private async read(): Promise<void> {
    const { round } = this;
    this.reading = true;
    let page: OfficeChatPage | null = null;
    try {
      const answer = await this.options.bridge.read(this.after);
      if (answer.ok) page = answer.value;
    } catch { /* 닿지 못한 것과 같다 */ }
    this.reading = false;
    if (round === this.round) {
      this.missed = !page;
      if (page) this.receive(page);
    }
    if (this.again) { this.again = false; this.signal(); }
  }

  /** 말한다. 다듬어 남는 글이 없거나 같이 있기가 꺼져 있으면 거짓. */
  send(text: string): boolean {
    const body = officeChatClean(text);
    if (!body || this.disposed || !this.on) return false;
    const { me, newId, onSay } = this.options;
    const line: OfficeChatLine = { id: 0, clientId: newId(), userId: me.id, name: me.name, body, at: new Date(this.timers.now()).toISOString() };
    this.lines = arrange([...this.lines, { ...line, state: 'sending' }]);
    this.publish();
    onSay(line);
    this.post(line.clientId, body);
    return true;
  }

  /** 못 보낸 말을 같은 번호로 다시 보낸다. */
  retry(clientId: string): void {
    const line = this.lines.find((entry) => entry.clientId === clientId);
    if (!line || line.state !== 'failed' || this.disposed || !this.on) return;
    this.replace(clientId, { ...line, state: 'sending', note: undefined });
    this.post(clientId, line.body);
  }

  /**
   * 앞의 말이 끝난 뒤에 보낸다. 책이 치워져도(사무실을 나가도) 이미 한 말은 마저 보낸다 — 누구의 말인지는 bridge 가 싣는 계정 표(as)를
   * 메인이 견주므로, 그사이 계정이 바뀌었으면 거기서 버려진다.
   */
  private post(clientId: string, body: string): void {
    const { round } = this;
    this.tail = this.tail.then(async () => {
      if (round !== this.round) return;
      let answer: OfficeAnswer<OfficeChatLine>;
      try { answer = await this.options.bridge.send(clientId, body); }
      catch { answer = { ok: false, why: 'offline', message: '' }; }
      const line = this.lines.find((entry) => entry.clientId === clientId);
      // 답보다 신호가 먼저 와서 벌써 적혔으면 그것이 맞다(답만 잃은 것도 여기서 걸린다).
      if (round !== this.round || !line || isSent(line)) return;
      if (answer.ok) { this.replace(clientId, { ...answer.value, clientId, state: 'sent' }); return; }
      const told = answer.why === 'refused' || answer.why === 'held' ? answer.message : '';
      this.replace(clientId, { ...line, state: 'failed', note: told || undefined });
    });
  }

  /** 옆 패널이 열렸나. 열려 있는 동안 온 글은 본 것으로 친다. */
  setOpen(open: boolean): void {
    if (open === this.open) return;
    this.open = open;
    this.publish();
    if (open && this.missed) this.signal();
  }

  /**
   * 같이 있기가 켜졌나(세울 때는 켜진 것으로 본다). 끄면 목록이 비고 아무것도 보내거나 읽지 않는다. 못 보낸 내 말만은 안에 쥐고 있다가
   * 다시 켜지면 '못 보냄'으로 보인다 — 통신이 끊겨 말을 못 보낸 그 실패가 같이 있기도 끄기 때문이다(설계 2.1 의 실패 규칙).
   */
  setOn(on: boolean): void {
    if (this.disposed || on === this.on) return;
    this.on = on;
    if (!on) {
      this.round += 1;
      this.stopTimer();
      this.again = false;
      this.missed = false;
      this.lines = this.lines.filter((line) => !isSent(line)).map((line) => ({ ...line, state: 'failed' as const }));
      this.day = '';
      this.after = 0;
    }
    this.publish();
  }

  dispose(): void {
    this.disposed = true;
    this.stopTimer();
    this.listeners.clear();
  }

  private stopTimer(): void {
    if (this.timer !== null) this.timers.clear(this.timer);
    this.timer = null;
  }

  private replace(clientId: string, next: OfficeChatEntry): void {
    this.lines = arrange(this.lines.map((line) => (line.clientId === clientId ? next : line)));
    this.publish();
  }

  private publish(): void {
    if (this.disposed) return;
    const { id: me } = this.options.me;
    if (this.open) seenInRun.set(me, Math.max(seenInRun.get(me) ?? 0, this.after));
    const seen = seenInRun.get(me) ?? 0, lines = this.on ? this.lines : [];
    this.state = { day: this.day, lines, unread: this.open ? 0 : lines.filter((line) => line.userId !== me && line.id > seen).length, on: this.on };
    for (const listener of [...this.listeners]) listener();
  }
}

// ─── 화면 밖의 말 ───

/** 화면 밖에서 한 말이 아래 줄에 떠 있는 시간과, 함께 떠 있는 줄 수. */
export const OFFICE_AWAY_MS = 6000;
export const OFFICE_AWAY_LINES = 3;

export interface OfficeAwayLine { key: number; name: string; body: string }

/** 화면 밖(또는 다른 공간)에 있는 사람의 말: 화면 아래 왼쪽에 '이름: 글'로 6초, 마지막 세 줄까지. 무대의 onSpeechAway 가 말을 준다. */
export class OfficeAwaySpeech {
  private readonly timers: OfficeChatTimers;
  private lines: readonly OfficeAwayLine[] = [];
  private readonly waiting = new Map<number, unknown>();
  private serial = 0;
  private readonly listeners = new Set<() => void>();

  constructor(timers: OfficeChatTimers = REAL_TIMERS) { this.timers = timers; }

  getState = (): readonly OfficeAwayLine[] => this.lines;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  say(name: string, body: string): void {
    const key = ++this.serial, lines = [...this.lines, { key, name, body }];
    this.waiting.set(key, this.timers.set(() => this.put(this.lines.filter((line) => line.key !== key)), OFFICE_AWAY_MS));
    this.put(lines.slice(-OFFICE_AWAY_LINES));
  }

  /** 떠 있던 것을 모두 거둔다(같이 있기가 꺼질 때 · 사무실을 나갈 때). */
  clear(): void { this.put([]); }

  private put(lines: readonly OfficeAwayLine[]): void {
    this.lines = lines;
    for (const [key, timer] of [...this.waiting]) {
      if (lines.some((line) => line.key === key)) continue;
      this.timers.clear(timer);
      this.waiting.delete(key);
    }
    for (const listener of [...this.listeners]) listener();
  }
}

// ─── 칸과 패널의 작은 규칙 ───

/**
 * 채팅 칸에서 누른 키가 하는 일. send 보내기(Enter) · leave 나가기(Esc) · null 글자라 칸이 그대로 쓴다.
 * compose: 한글을 짜는 중의 키다 — 그 Enter 는 글자를 맺고 그 Esc 는 짜던 것을 버린다. 보내지도 닫지도 않는다.
 * held: 누르고 있어 되풀이된 Enter · Esc. 칸을 연 그 Enter 가 빈 칸을 바로 닫지 않게 삼킨다.
 */
export function officeChatKey(event: { key: string; keyCode?: number; isComposing?: boolean; repeat?: boolean }): 'send' | 'leave' | 'compose' | 'held' | null {
  if (event.isComposing || event.keyCode === 229) return 'compose';
  if (event.key !== 'Enter' && event.key !== 'Escape') return null;
  return event.repeat ? 'held' : event.key === 'Enter' ? 'send' : 'leave';
}

/** 붙여 넣은 여러 줄을 한 줄로: 줄마다 앞뒤를 자르고 빈 줄은 빼서 한 칸으로 잇는다. */
export function officeChatOneLine(text: string): string {
  return text.split(/[\r\n]+/).map((line) => line.trim()).filter(Boolean).join(' ');
}

/** 아래 칸의 한 줄(note): 못 보낸 말이 있으면 그 까닭과 다시 보내는 곳, 없으면 빈 글. */
export function officeChatNote(state: OfficeChatState): string {
  const failed = state.lines.filter((line) => line.state === 'failed'), last = failed[failed.length - 1];
  return last ? `${last.note ? `${last.note} ` : ''}못 보낸 채팅이 있어요. '채팅'을 열면 다시 보낼 수 있어요.` : '';
}

/** 말한 때를 HH:MM 으로(한국 시각 — '오늘'을 세는 서버의 날짜와 같은 시계). 읽을 수 없으면 빈 글. */
export function officeChatTime(at: string): string {
  const ms = Date.parse(at);
  return Number.isFinite(ms) ? new Date(ms + 9 * 3600_000).toISOString().slice(11, 16) : '';
}
