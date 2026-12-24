/**
 * 나와 고양이의 사이 — 점수 · 요즘 정 · 받은 선물을 이 PC 에서 바로 세고, 모아서 서버에 보낸다. 시계와 서버는 밖에서 받는다.
 *
 * 세는 규칙(하루에 몇 번까지 몇 점)은 서버와 같다(OFFICE_CAT_POINTS). 화면은 이 PC 의 셈을 바로 쓰고, 서버의 답이 오면 그 답에 아직 못 보낸 것을
 * 더한 값으로 바꾼다 — 그래서 하트가 늦게 차지도, 두 번 차지도 않는다. 서버를 못 부르면 고양이는 그대로 살고 기억만 쉰다: 모아 둔 것은 다음에 함께 간다.
 *
 * 점수가 없는 일(아기 고양이를 만났다 · 일기에 쓸 일)도 같은 길로 함께 간다.
 */
import { OFFICE_CAT_GIFTS, OFFICE_CAT_POINTS, officeCatStage } from '../../../shared/officeCat.ts';
import type { OfficeCatDid, OfficeCatDidMany, OfficeCatDone, OfficeCatMe, OfficeCatRead, OfficeCatStage } from '../../../shared/officeCat.ts';
import { catDayOf } from './catDay.ts';

export interface CatBondPort {
  /** 서버에 맞춘 지금(ms). */
  now(): number;
  /** 못 읽었으면 null. */
  read(): Promise<OfficeCatRead | null>;
  /** 못 적었으면 null. */
  add(done: OfficeCatDone): Promise<OfficeCatMe | null>;
}

/** 모아서 보내는 간격(ms). */
export const CAT_SAVE = 60_000;
const NONE: OfficeCatMe = { points: 0, warm: 0, today: [0, 0, 0, 0], gifts: OFFICE_CAT_GIFTS.map(() => 0) };
const KINDS = ['pet', 'call', 'gift', 'lap'] as const;
type Kind = typeof KINDS[number];
const nothing = (): OfficeCatDone => ({ pet: 0, call: 0, lap: 0, got: [] });
/** 점수가 없는 일을 한데 모은다(서버는 한 번에 백까지 받는다). 헬리콥터는 함께 누른 사람의 수라 더하지 않고 큰 쪽을 남긴다. */
function withDid(all: OfficeCatDidMany | undefined, more: OfficeCatDidMany | undefined): OfficeCatDidMany | undefined {
  if (!all || !more) return all ?? more;
  const sum = { ...all };
  for (const [what, many] of Object.entries(more) as Array<[OfficeCatDid, number]>) sum[what] = Math.min(100, what === 'heli' ? Math.max(sum[what] ?? 0, many) : (sum[what] ?? 0) + many);
  return sum;
}

export class CatBond {
  private readonly port: CatBondPort;
  private me: OfficeCatMe = NONE;
  /** me 의 today 가 센 날(한국). */
  private day = 0;
  private wait = nothing();
  private sending = false;
  private sentAt = 0;
  private reading: Promise<void> | null = null;
  /** 읽어 본 적이 있나: 아직(loading) · 있다(ready) · 서버를 부르지 못한다(off). */
  state: 'loading' | 'ready' | 'off' = 'loading';
  /** 가장 큰 정과 요즘 제일 좋아하는 사람들. */
  best = 0;
  top: OfficeCatRead['top'] = [];
  /** 값이 달라질 때마다 부른다(수첩). */
  onChange: (() => void) | null = null;

  constructor(port: CatBondPort) { this.port = port; this.day = catDayOf(port.now()); }

  get points(): number { return this.me.points; }
  get stage(): OfficeCatStage { return officeCatStage(this.me.points); }
  get gifts(): readonly number[] { return this.me.gifts; }
  /** 요즘 정이 모두 가운데 얼마나 되나(0~1). */
  get warm(): number { const most = Math.max(this.best, this.me.warm); return most > 0 ? this.me.warm / most : 0; }
  /** 오늘 선물을 받았나. */
  get given(): boolean { this.turn(); return this.me.today[2] > 0; }
  /** 아기 고양이를 만난 때(ms). 아직이거나 모르면 null. */
  get met(): number | null { return this.me.met ?? null; }
  /** 서버가 아직 만나지 않았다고 했나. 읽기 전이거나 그 칸이 없는 서버면 거짓이다. */
  get unmet(): boolean { return this.me.met === null; }

  /** 서버에서 읽는다. 겹쳐 부르면 하나만 나간다. onRead 는 읽은 답 전부(시계 · 조절판 · 우당탕탕의 번호)를 받는다. */
  load(onRead?: (read: OfficeCatRead) => void): Promise<void> {
    this.reading ??= this.port.read().catch(() => null).then((read) => {
      this.reading = null;
      if (!read) { if (this.state === 'loading') this.state = 'off'; this.onChange?.(); return; }
      onRead?.(read);
      this.state = 'ready';
      this.best = read.best; this.top = read.top;
      this.settle(read.me);
    });
    return this.reading;
  }

  /** 한 일 하나를 센다. 하루의 몫을 넘으면 점수는 그대로다(서버도 그렇다). */
  earn(kind: Kind, gift = 0): void {
    this.turn();
    this.count(kind, gift);
    // 서버는 한 번에 여덟 선물 · 백 번까지 받는다. 하루의 몫을 한참 넘는 수라 잘라도 점수는 같다.
    if (kind === 'gift') this.wait.got = [...this.wait.got, gift].slice(0, 8); else this.wait[kind] = Math.min(99, this.wait[kind] + 1);
    this.onChange?.();
  }

  /** 점수가 없는 일 하나(일기에만 적힌다). many 는 헬리콥터를 함께 띄운 사람의 수. */
  note(what: OfficeCatDid, many = 1): void { this.wait.did = withDid(this.wait.did, { [what]: Math.min(100, Math.max(1, Math.round(many))) }); }
  /** 상자를 열어 아기 고양이를 만났다. */
  meet(): void {
    if (this.me.met) return;
    this.me = { ...this.me, met: this.port.now() };
    this.wait.met = true;
    this.onChange?.();
  }

  /** 모아 둔 것을 보낸다. 1분에 한 번까지이고, 사무실을 닫을 때는 now 를 참으로 부른다. */
  flush(now = false): Promise<void> {
    const { wait, port } = this;
    if (this.sending || (!wait.pet && !wait.call && !wait.lap && !wait.got.length && !wait.met && !wait.did) || (!now && port.now() - this.sentAt < CAT_SAVE)) return Promise.resolve();
    this.sending = true; this.sentAt = port.now(); this.wait = nothing();
    return port.add(wait).catch(() => null).then((me) => {
      this.sending = false;
      if (me) { this.settle(me); return; }
      // 못 보냈다: 다음에 함께 보낸다. 쓰다듬은 수는 하루의 몫을 넘게 쌓아 둘 까닭이 없다.
      const cap = (kind: 'pet' | 'call' | 'lap') => Math.min(99, wait[kind] + this.wait[kind]), did = withDid(wait.did, this.wait.did);
      this.wait = { pet: cap('pet'), call: cap('call'), lap: cap('lap'), got: [...wait.got, ...this.wait.got].slice(0, 8), ...(wait.met || this.wait.met ? { met: true } : {}), ...(did ? { did } : {}) };
    });
  }

  /** 서버의 답에, 그사이 이 PC 가 더 한 일을 얹는다. */
  private settle(me: OfficeCatMe): void {
    const { wait } = this, was = this.me.met;
    // 만난 때는 서버의 것이 맞다. 서버가 아직 모르면 이 PC 가 보내려고 쥐고 있는 동안만, 그 칸이 없는 서버(셋째 차례의 글이 없다)면 이 PC 가 아는 대로 둔다.
    this.me = { ...me, today: me.today.slice(), gifts: me.gifts.slice(), met: me.met === undefined || (me.met === null && wait.met) ? was : me.met };
    this.day = catDayOf(this.port.now());
    for (const kind of ['pet', 'call', 'lap'] as const) for (let i = 0; i < wait[kind]; i++) this.count(kind, 0);
    for (const gift of wait.got) this.count('gift', gift);
    this.onChange?.();
  }

  private count(kind: Kind, gift: number): void {
    const { each, most } = OFFICE_CAT_POINTS[kind], today = this.me.today.slice(), at = KINDS.indexOf(kind), gifts = this.me.gifts.slice();
    const sum = KINDS.reduce((all, one, i) => all + Math.min(today[i], OFFICE_CAT_POINTS[one].most) * OFFICE_CAT_POINTS[one].each, 0);
    const got = today[at] < most ? Math.min(each, Math.max(0, OFFICE_CAT_POINTS.day - sum)) : 0;
    // 선물은 하루에 하나만 센다: 두 번째는 점수도 모음도 늘지 않는다.
    if (kind === 'gift' && today[at] < most) gifts[gift] = (gifts[gift] ?? 0) + 1;
    today[at]++;
    this.me = { ...this.me, points: this.me.points + got, warm: this.me.warm + got, today, gifts };
  }

  /** 날이 바뀌었으면 오늘 센 것을 비운다. */
  private turn(): void {
    const day = catDayOf(this.port.now());
    if (day === this.day) return;
    this.day = day;
    this.me = { ...this.me, today: [0, 0, 0, 0] };
  }
}

/** 물고 올 선물: 아직 없는 것 가운데 하나, 다 있으면 가장 적은 것 가운데 하나. */
export function catGiftNext(gifts: readonly number[], u: number): number {
  const least = Math.min(...gifts), list = gifts.flatMap((count, i) => (count === least ? [i] : []));
  return list[Math.min(list.length - 1, Math.floor(u * list.length))] ?? 0;
}
