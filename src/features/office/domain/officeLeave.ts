/**
 * 사무실의 휴가 표시 — 휴가 시스템의 목록에서 '지금 자리에 없는 사람'을 고른다. 시계도 읽기도 없다(때는 밖에서 받는다).
 * 읽고 다시 셈하는 때는 useOfficeLeave.ts, 자리에 세우는 일은 무대(OfficeStage.setLeave)의 몫이다.
 */
import { officeKoreanDay } from '../../../shared/officeLive.ts';

const HOUR = 3_600_000, DAY = 24 * HOUR;
/** 반차가 바뀌는 때(한국 시각의 시). 그 앞은 오전 반차, 그때부터는 오후 반차인 사람이 자리에 없다. */
export const OFFICE_HALF_DAY_HOUR = 14;

export interface OfficeLeaveEvent { name: string; type: string; startDate: string; endDate: string }

/** 오늘 0시부터 지난 시간(ms, 한국 시각). */
const sinceMidnight = (at: number): number => (((at + 9 * HOUR) % DAY) + DAY) % DAY;
const nameOf = (name: string): string => name.normalize('NFC').trim();

/**
 * 지금 자리에 없는 사람(계정 → 팻말의 글: '휴가' · '오전 반차' · '오후 반차'). at 은 ms.
 * **휴가의 종류(연차 · 대체 · 특별)는 가려 보이지 않는다** — 반차가 아닌 것은 모두 '휴가'다. 이름이 꼭 같은 한 사람에게만 단다: 같은 이름의 사용자가
 * 둘이면 누구의 것인지 알 수 없으니 아무에게도 달지 않는다.
 */
export function officeLeaveOf(events: readonly OfficeLeaveEvent[], users: readonly { id: string; name: string }[], at: number): ReadonlyMap<string, string> {
  const today = officeKoreanDay(at), morning = sinceMidnight(at) < OFFICE_HALF_DAY_HOUR * HOUR, ids = new Map<string, string | null>(), leave = new Map<string, string>();
  for (const { id, name } of users) { const key = nameOf(name); if (key) ids.set(key, ids.has(key) ? null : id); }
  for (const { name, type, startDate, endDate } of events) {
    if (typeof name !== 'string' || !(startDate <= today && today <= endDate)) continue;
    const id = ids.get(nameOf(name)), half = type === '오전반차' ? '오전 반차' : type === '오후반차' ? '오후 반차' : null;
    if (!id || (half && (half === '오전 반차') !== morning)) continue;
    // 같은 날 둘이면 종일이 이긴다.
    if (!half || !leave.has(id)) leave.set(id, half ?? '휴가');
  }
  return leave;
}

/** 다음에 다시 볼 때까지(ms): 오늘 14시나 자정(한국) 가운데 먼저 오는 것. */
export function officeLeaveNext(at: number): number {
  const since = sinceMidnight(at), half = OFFICE_HALF_DAY_HOUR * HOUR;
  return (since < half ? half : DAY) - since;
}

/** 달라진 것이 없으면 앞의 것 그대로(같은 객체라야 무대가 다시 짓지 않는다). */
export function officeLeaveKept(before: ReadonlyMap<string, string>, next: ReadonlyMap<string, string>): ReadonlyMap<string, string> {
  return before.size === next.size && [...next].every(([id, sign]) => before.get(id) === sign) ? before : next;
}
