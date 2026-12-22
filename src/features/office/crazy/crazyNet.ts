/**
 * '이 판을 인터넷으로 했다면' — 아무것도 보내지 않고 세기만 한다. 나중에 서버를 어떻게 할지 계산할 때 어림 대신 쓸 진짜 숫자다(설계 §7.4).
 *
 * 사람의 입력이 바뀔 때(키를 누르거나 뗄 때)마다 한 건을 보낸다고 친다. 지금 사무실의 실시간 통로는 보낸 한 건을 받는 사람 수까지 더해
 * 세고(여덟이면 8건), 게임의 하루 몫은 PC 마다 따로다(src/shared/officeLive.ts 머리말).
 */
import { OFFICE_LIVE } from '../../../shared/officeLive.ts';
import { CRAZY_TPS } from './rules/types.ts';
import type { CrazyInput } from './rules/types.ts';

const MINUTE = CRAZY_TPS * 60;
/** 빠르기를 말하려면 이만큼은 해 봐야 한다. */
const ENOUGH = CRAZY_TPS * 10;
const PEOPLE = 8;
/** 견줄 한도: 1초 · 몰아서 · 1분. */
export const CRAZY_NET_LIMITS = { second: OFFICE_LIVE.second, burst: OFFICE_LIVE.burst, minute: OFFICE_LIVE.minute, day: OFFICE_LIVE.gameBudget } as const;

export interface CrazyNetReport {
  /** 1초 · 1분 동안 한 사람이 가장 많이 보낸 수. */
  second: number;
  minute: number;
  /** 같은 빠르기로 여덟이 하면 하루에 할 수 있는 시간(분). 아직 짧게 해서 모르면 null. */
  minutesPerDay: number | null;
}

interface Sender { last: string; from: number; till: number; sent: number[]; second: number; minute: number; total: number }

export class CrazyNet {
  private readonly people = new Map<number, Sender>();

  /** 한 틱의 입력. 바뀌지 않았어도 틱마다 부른다(걸린 시간을 안다). */
  note(tick: number, seat: number, { dir, alt, drop, toss, use }: CrazyInput): void {
    let one = this.people.get(seat);
    if (!one) this.people.set(seat, one = { last: '0,0,false,false,false', from: tick, till: tick, sent: [], second: 0, minute: 0, total: 0 });
    one.till = tick;
    const now = [dir, alt, drop, toss, use].join();
    if (now === one.last) return;
    one.last = now; one.total++;
    one.sent.push(tick);
    while (one.sent[0] <= tick - MINUTE) one.sent.shift();
    one.minute = Math.max(one.minute, one.sent.length);
    one.second = Math.max(one.second, one.sent.filter((at) => at > tick - CRAZY_TPS).length);
  }

  /** 가장 바쁜 사람의 숫자. */
  report(): CrazyNetReport {
    const out: CrazyNetReport = { second: 0, minute: 0, minutesPerDay: null };
    for (const one of this.people.values()) {
      out.second = Math.max(out.second, one.second); out.minute = Math.max(out.minute, one.minute);
      const played = one.till - one.from + 1;
      if (played < ENOUGH || one.total === 0) continue;
      const left = CRAZY_NET_LIMITS.day / ((one.total / played) * MINUTE * PEOPLE);
      out.minutesPerDay = Math.min(out.minutesPerDay ?? Infinity, left);
    }
    return out;
  }
}
