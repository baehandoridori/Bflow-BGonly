/**
 * '미친놈들 아케이드'의 인터넷 방 하나가 쓰는 실시간 통로의 규격 — 메인(electron/crazyChannel.ts)과 화면(features/office/crazy/online/crazySession.ts),
 * 미리보기(mocks/crazyLivePreview.ts)가 같이 쓴다. 무엇을 내보내도 되는지와 누가 보냈는지만 본다: 소식의 속은 화면(online/crazyWire.ts)이 읽는다.
 *
 * 사무실 통로(officeLive.ts)와는 채널도 하루 몫도 따로다. 방을 열었거나 들어가 있는 동안에만 붙고, 혼자 있는 방은 아무것도 보내지 않는다.
 */
// @ts-ignore TS5097 — node --test 가 이 파일을 그대로 읽으므로 .ts 확장자가 있어야 한다(officeLive.ts 와 같다).
import { Gate, officeSteadyClock, officeUsageToday } from './officeLive.ts';
import type { OfficeLiveUsage } from './officeLive.ts';

/**
 * 하루 몫(과금 환산: 보낸 1건 = 1 + 같이 있는 다른 사람 수). 여덟이 3분 한 판을 하면 방장이 약 8,400, 나머지가 약 5,200 을 쓴다 — 하루 60,000 이면
 * 방장만 해도 일곱 판쯤이다. budget 을 다 쓰면 새 판을 시작하거나 들어가지 못하고, 하던 판은 끝까지 한다. hard 는 고장을 막는 마지막 선이라 거기서는
 * 바로 멈춘다. 요금 셈은 docs/superpowers/specs/2026-12-23-crazy-arcade-online.md 4절(여덟이 평일마다 다 써도 한 달 37,000원 안쪽).
 * 요금이 걸린 값이라 한솔이 정한다(2026-12-23).
 *
 * 속도의 상한(second · burst · minute)은 매 장면 보내는 고장을 막는 문이다. 제대로 돌면 바뀐 키는 0.05초에 한 번, 방장의 도장은 0.5초에 한 번이라
 * 1초에 22건을 넘지 않는다. 넘친 것은 버린다 — 잃은 소식은 방과 판이 스스로 메운다(online/crazySync.ts).
 */
export const CRAZY_LIVE = {
  budget: 60_000, hard: 70_000,
  second: 24, burst: 48, minute: 1400,
  /** 소식 하나의 가장 큰 글자 수(판 하나가 약 8천 자다). */
  chars: 65_536,
  /** 이 안에(ms) 말한 접속을 '지금 같이 있는 사람'으로 센다. */
  near: 40_000,
  /** 받는 쪽: 기억하는 접속의 수, 한 접속이 1초에, 모두 합쳐 1초에. */
  links: 24, heard: 60, heardAll: 400,
  /** 때를 알리는 간격 · 서버가 받았다는 답을 화면에 알리는 간격. */
  tick: 1000, sign: 400,
} as const;

/** 오늘 더 해도 되나: 평소 · 새 판은 못 한다 · 바로 멈춘다. */
export type CrazyPace = 'normal' | 'spent' | 'stopped';
export interface CrazyShare { used: number; budget: number; pace: CrazyPace }

export function crazyShare(usage: OfficeLiveUsage, at: number): CrazyShare {
  const { crazy: used = 0 } = officeUsageToday(usage, at);
  return { used, budget: CRAZY_LIVE.budget, pace: used >= CRAZY_LIVE.hard ? 'stopped' : used >= CRAZY_LIVE.budget ? 'spent' : 'normal' };
}

/** 방을 열거나 들어가려는 데 대한 답. me 는 이 방에서의 내 접속 이름, off 는 같이 있기가 꺼져 있거나 로그인이 바뀐 것. */
export type CrazyLiveOpened = { ok: true; me: string } | { ok: false; why: 'off' | 'spent' };

/** 메인 → 방이 열려 있는 화면. */
export type CrazyLiveEvent =
  | { t: 'up' }                                                // 붙었다(끊겼다 다시 붙은 것도)
  | { t: 'down' }                                              // 떨어졌다. 메인이 다시 붙어 본다
  | { t: 'closed' }                                            // 그만뒀다: 같이 있기가 꺼졌거나 로그인이 바뀌었다
  | { t: 'note'; from: string; user: string; note: unknown }   // 남의 소식. from 은 접속 이름, user 는 계정
  | { t: 'sign' }                                              // 내가 보낸 것을 서버가 받았다 — 내 줄이 살아 있다
  | { t: 'tick' }                                              // 1초마다. 가려진 창에서는 화면의 시계가 1분에 한 번까지 느려진다
  | { t: 'share'; pace: CrazyPace };                           // 하루 몫의 단계가 달라졌다

/** 방 번호: 1 이상의 31비트 정수. */
export const isCrazyRoomNumber = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0 && (value as number) <= 0x7fffffff;

/** 통로로 나가는 것: 보낸 접속 · 계정 · 소식. */
export interface CrazyLivePayload { s: string; u: string; n: unknown }

const NAME = /^[0-9a-z]{8}$/i;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export interface CrazyLiveRoomOptions {
  /** 이번 방에서의 내 접속 이름(영문 · 숫자 8자)과 계정 id. */
  me: string;
  user: string;
  /** 오늘의 수. 부르는 쪽이 쥐고 있는 그 객체를 고친다(officeUsageFile.ts). */
  usage: OfficeLiveUsage;
  used?(): void;
  /** 내보낸다. 지금 못 보내면 null, 보냈으면 서버가 받았는지. */
  out(payload: CrazyLivePayload): Promise<boolean> | null;
  event(event: CrazyLiveEvent): void;
  now?: () => number;
}

/**
 * 방 하나에서 무엇을 내보내고, 받은 것 가운데 무엇을 화면에 줄지. 채널을 붙이고 떼는 일은 모른다. 끊겼다 다시 붙어도 이것 하나를 그대로 쓴다 —
 * 방은 접속 이름으로 내 자리를 알므로, 이름이 바뀌면 남들에게는 새로 온 사람이 된다.
 */
export class CrazyLiveRoom {
  readonly me: string;
  private readonly options: CrazyLiveRoomOptions;
  private readonly time: () => number;
  private people: ReadonlySet<string> = new Set();
  private links = new Map<string, { user: string; at: number; gate: Gate }>();
  private tokens: number = CRAZY_LIVE.burst;
  private filledAt: number;
  private signedAt = -Infinity;
  private told: CrazyPace;
  private readonly minute = new Gate(CRAZY_LIVE.minute, 60_000);
  private readonly heard = new Gate(CRAZY_LIVE.heardAll, 1000);

  constructor(options: CrazyLiveRoomOptions) {
    this.options = options; this.me = options.me;
    this.time = officeSteadyClock(options.now ?? Date.now);
    this.filledAt = this.time();
    this.told = this.share().pace;
  }

  share(): CrazyShare { return crazyShare(this.options.usage, (this.options.now ?? Date.now)()); }

  /** 사무실에 들어올 수 있는 사람들. 그 밖의 계정이 보낸 것은 듣지 않는다. */
  setPeople(ids: readonly string[]): void { this.people = new Set(ids); }

  /** 지금 같이 있는 다른 접속의 수(요금은 받는 사람 수만큼 세어진다). */
  others(): number {
    const at = this.time();
    for (const [name, link] of this.links) if (at - link.at > CRAZY_LIVE.near) this.links.delete(name);
    return this.links.size;
  }

  /** 화면이 보내 달라는 소식 하나. 보냈으면 참. */
  send(note: unknown): boolean {
    const at = this.time();
    if (!isRecord(note) || this.share().pace === 'stopped' || JSON.stringify(note).length > CRAZY_LIVE.chars) return false;
    this.tokens = Math.min(CRAZY_LIVE.burst, this.tokens + (at - this.filledAt) * CRAZY_LIVE.second / 1000);
    this.filledAt = at;
    if (this.tokens < 1 || !this.minute.take(at)) return false;
    const answer = this.options.out({ s: this.me, u: this.options.user, n: note });
    if (!answer) return false;
    this.tokens -= 1;
    const usage = officeUsageToday(this.options.usage, (this.options.now ?? Date.now)());
    usage.crazy = (usage.crazy ?? 0) + 1 + this.others();
    this.options.used?.();
    this.tellShare();
    void answer.then((ok) => { if (ok) this.sign(); }, () => undefined);
    return true;
  }

  /** 통로에서 하나가 왔다. */
  message(raw: unknown): void {
    if (!isRecord(raw)) return;
    const { s, u, n } = raw, at = this.time();
    if (typeof s !== 'string' || !NAME.test(s) || s === this.me || typeof u !== 'string' || !this.people.has(u)) return;
    let link = this.links.get(s);
    if (!link) {
      if (this.others() >= CRAZY_LIVE.links) return;
      this.links.set(s, link = { user: u, at, gate: new Gate(CRAZY_LIVE.heard, 1000) });
    }
    // 접속 하나는 계정 하나다. 접속의 몫을 먼저 본다 — 쏟아지는 접속 하나가 다른 사람들의 것까지 막지 않게.
    if (link.user !== u || !link.gate.take(at) || !this.heard.take(at)) return;
    link.at = at;
    this.options.event({ t: 'note', from: s, user: u, note: n });
  }

  /** 1초마다. */
  beat(): void { this.tellShare(); this.options.event({ t: 'tick' }); }

  private sign(): void {
    const at = this.time();
    if (at - this.signedAt < CRAZY_LIVE.sign) return;
    this.signedAt = at;
    this.options.event({ t: 'sign' });
  }

  private tellShare(): void {
    const { pace } = this.share();
    if (pace === this.told) return;
    this.told = pace;
    this.options.event({ t: 'share', pace });
  }
}
