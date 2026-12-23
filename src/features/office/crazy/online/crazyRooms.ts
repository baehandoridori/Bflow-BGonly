/**
 * 사무실에 열려 있는 '미친놈들 아케이드' 방들. 방장이 사무실 통로로 알린 것(officeDeed.ts 의 k 'q')을 모을 뿐, 방에 붙지는 않는다. 들어가는 일은
 * crazySession.ts 가 한다. 알림은 열렸을 때 · 달라졌을 때 · 누가 물었을 때만 오므로, 사무실에 들어왔을 때와 로비를 열 때 한 번 묻는다.
 */
import type { OfficeLiveDeed } from '../../../../shared/officeDeed.ts';
import type { OfficeLiveEvent } from '../../../../shared/officeLive.ts';
import type { ClubInvite } from '../../club/clubInvite.ts';
import { memberKey } from '../../club/clubWire.ts';

export interface CrazyAd {
  room: number;
  /** 방장의 계정. */
  host: string;
  title: string;
  /** 와 있는 사람의 수(연습 상대는 빼고)와 정원. */
  count: number;
  max: number;
  playing: boolean;
  /** 방장의 앱의 규칙의 지문. 다르면 같이 할 수 없다. */
  rules: string;
  /** 와 있는 사람들과, 도는 판에 앉아 있다가 나간 사람들의 표식(memberKey). */
  crew: readonly number[];
  left: readonly number[];
}

export const CRAZY_NAME = '미친놈들 아케이드';
/** 사무실에서 방장을 눌러 들어갈 때의 초대(다른 게임의 방과 섞이지 않게 앞에 붙인다). */
const INVITE = 'crazy:';
/** 그 초대가 가리키는 방. 다른 게임의 초대면 null 이고, 그새 닫힌 방이면 undefined 다. */
export const crazyInvited = (invite: ClubInvite, list: readonly CrazyAd[]): CrazyAd | undefined | null =>
  (invite.id.startsWith(INVITE) ? list.find(({ room }) => `${INVITE}${room}` === invite.id) : null);

/** 지금 그 방에 들어갈 수 있는지: 자리가 있거나, 도는 판에 내 자리가 남아 있다. */
export const crazyOpen = ({ playing, count, max, left }: CrazyAd, me: string): boolean => (playing ? left.includes(memberKey(me)) : count < max);

/** 사무실의 머리 위에 띄울 것: 방에 와 있는 사람은 지금 하는 일, 방장은 자리가 있으면 '파티 구함' 도. */
export function crazyParties(list: readonly CrazyAd[], people: readonly string[]): { labels: Map<string, string>; invites: Map<string, ClubInvite> } {
  return {
    labels: new Map(list.flatMap(({ crew, playing }) => people.filter((id) => crew.includes(memberKey(id))).map((id) => [id, `${CRAZY_NAME} ${playing ? '플레이 중' : '대기 중'}`] as const))),
    invites: new Map(list.filter(({ playing, count, max }) => !playing && count < max).map(({ room, host, title, count, max }) => [host, { id: `${INVITE}${room}`, host, title, game: CRAZY_NAME, count, max, mine: false }])),
  };
}

/** 다시 묻기까지(ms). */
const ASK = 10_000;

export class CrazyRooms {
  list: readonly CrazyAd[] = [];
  private here: ReadonlySet<string> = new Set();
  private askedAt = -Infinity;
  private readonly tell: (deed: OfficeLiveDeed) => void;
  private readonly changed: () => void;

  constructor(tell: (deed: OfficeLiveDeed) => void, changed: () => void) { this.tell = tell; this.changed = changed; }

  /** 이미 와 있던 사람들. 사무실 통로에 뒤늦게 붙은 화면이 한 번 부른다. */
  meet(here: readonly string[]): void { if (this.here.size === 0) this.here = new Set(here); }

  /** 사무실 통로에서 온 것 하나. */
  hear(event: OfficeLiveEvent): void {
    if (event.t === 'status' && !event.on) { this.here = new Set(); this.askedAt = -Infinity; this.show([]); }
    else if (event.t === 'here') {
      this.here = new Set(event.people.map(({ u }) => u));
      this.show(this.list.filter(({ host }) => this.here.has(host)));
    } else if (event.t === 'deed' && event.deed.k === 'q' && 'c' in event.deed) {
      const { deed, u } = event, rest = this.list.filter(({ room }) => room !== deed.r);
      if (!('t' in deed)) { if (rest.length < this.list.length && this.list.some(({ room, host }) => room === deed.r && host === u)) this.show(rest); return; }
      // 방장이 바뀐 방은 새 방장이 같은 번호로 다시 알린다. 한 사람은 방 하나에만 있다.
      this.show([...rest.filter(({ host }) => host !== u), { room: deed.r, host: u, title: deed.t, count: deed.c, max: deed.m, playing: deed.p === 1, rules: deed.f, crew: deed.w.filter((one) => one > 0), left: deed.w.flatMap((one) => (one < 0 ? [-one] : [])) }]);
    }
  }

  /** 열린 방이 있는지 묻는다. */
  ask(now: number): void {
    if (this.here.size === 0 || now - this.askedAt < ASK) return;
    this.askedAt = now;
    this.tell({ v: 1, k: 'q', r: 0 });
  }

  private show(next: readonly CrazyAd[]): void {
    const list = [...next].sort((a, b) => a.room - b.room);
    if (JSON.stringify(list) === JSON.stringify(this.list)) return;
    this.list = list;
    this.changed();
  }
}
