/**
 * 벽 달력에 그릴 '이번 달' — 계산만 한다(일정을 읽는 일은 OfficeView.tsx, 그리는 일은 render/officeBoardPaint.ts 와 ui/OfficeBoardPanel.tsx).
 *
 * 읽기 전용이다. 여기 담는 것은 팀이 같이 보는 캘린더의 일정뿐이다(개인 캘린더·개인 구글 일정·외부 구독은 뺀다 — 벽에 거는 달력이다).
 * 날짜는 'YYYY-MM-DD' 글자로만 다룬다(시간대에 흔들리지 않게). 한 주는 일요일부터.
 */

export interface OfficeCalendarEvent {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  /** 표시 색(#rrggbb 등 CSS 색). */
  color: string;
  /** 시간이 있는 일정의 시작 시각('14:00'). 종일이면 없다. */
  time?: string;
}

export interface OfficeMonthDay {
  date: string;
  day: number;
  /** 이번 달의 날인지(앞뒤 달의 날은 흐리게 그린다). */
  inMonth: boolean;
  today: boolean;
  /** 0 = 일요일. */
  weekday: number;
  events: OfficeCalendarEvent[];
}

export interface OfficeMonth {
  year: number;
  /** 1~12. */
  month: number;
  title: string;
  weeks: OfficeMonthDay[][];
  /** 이번 달에 걸친 일정의 수. */
  count: number;
}

const two = (n: number) => String(n).padStart(2, '0');
const keyOf = (ms: number) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`; };
const DAY_MS = 86_400_000;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** 지금의 날짜 글자(기본은 한국 시간). */
export function officeTodayKey(now: Date, timeZone = 'Asia/Seoul'): string {
  return now.toLocaleDateString('en-CA', { timeZone });
}

/** 날짜 글자에서 해와 달을 읽는다. 꼴이 틀리면 null. */
export function officeMonthOf(dateKey: string): { year: number; month: number } | null {
  if (!DATE_KEY.test(dateKey)) return null;
  const year = Number(dateKey.slice(0, 4)), month = Number(dateKey.slice(5, 7));
  return month >= 1 && month <= 12 ? { year, month } : null;
}

/** 달력 한 장이 보여 주는 날짜 범위(앞뒤 달의 날 포함, 일요일부터 토요일까지 꽉 채운 주들). */
export function officeMonthRange(year: number, month: number): { from: string; to: string } {
  const first = Date.UTC(year, month - 1, 1), last = Date.UTC(year, month, 0);
  const from = first - new Date(first).getUTCDay() * DAY_MS, to = last + (6 - new Date(last).getUTCDay()) * DAY_MS;
  return { from: keyOf(from), to: keyOf(to) };
}

/** 한 날의 일정 순서: 종일 먼저, 시간 일정은 시각순, 같으면 제목 가나다. */
function byDayOrder(a: OfficeCalendarEvent, b: OfficeCalendarEvent): number {
  if (!a.time !== !b.time) return a.time ? 1 : -1;
  if (a.time && b.time && a.time !== b.time) return a.time < b.time ? -1 : 1;
  return a.title.localeCompare(b.title, 'ko');
}

/** 이번 달의 달력 한 장. events 는 범위 밖의 것이 섞여 있어도 된다(걸치는 날에만 들어간다). */
export function officeBuildMonth(year: number, month: number, today: string, events: readonly OfficeCalendarEvent[]): OfficeMonth {
  const range = officeMonthRange(year, month), monthFrom = `${year}-${two(month)}-01`, monthTo = keyOf(Date.UTC(year, month, 0));
  const valid = events.filter((event) => DATE_KEY.test(event.startDate) && DATE_KEY.test(event.endDate) && event.endDate >= event.startDate);
  const weeks: OfficeMonthDay[][] = [];
  const start = Date.parse(`${range.from}T00:00:00Z`), end = Date.parse(`${range.to}T00:00:00Z`);
  for (let at = start; at <= end; at += DAY_MS) {
    const date = keyOf(at), weekday = new Date(at).getUTCDay();
    if (weekday === 0) weeks.push([]);
    weeks[weeks.length - 1].push({
      date, day: Number(date.slice(8, 10)), inMonth: date >= monthFrom && date <= monthTo, today: date === today, weekday,
      events: valid.filter((event) => event.startDate <= date && event.endDate >= date).sort(byDayOrder),
    });
  }
  return { year, month, title: `${year}년 ${month}월`, weeks, count: valid.filter((event) => event.startDate <= monthTo && event.endDate >= monthFrom).length };
}

/** 앱의 일정 한 건에서 여기서 읽는 칸. */
export interface OfficeCalendarSource {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  color: string;
  source?: string;
  calendarId?: string;
  allDay?: boolean;
  startTime?: string;
}

/**
 * 벽 달력에 올릴 일정만 고른다: 팀이 같이 보는 B flow 캘린더(공개 범위가 '팀' 또는 '구성원')의 일정.
 * 개인 캘린더, 개인 구글 일정, 휴가, 외부 구독은 올리지 않는다. 캘린더 목록을 아직 못 읽었으면(빈 목록) 아무것도 올리지 않는다.
 */
export function officeSharedEvents(
  events: readonly OfficeCalendarSource[],
  calendars: ReadonlyArray<{ id: string; visibility: string; isPersonal: boolean }>,
): OfficeCalendarEvent[] {
  const shared = new Set(calendars.filter((calendar) => !calendar.isPersonal && (calendar.visibility === 'team' || calendar.visibility === 'members')).map((calendar) => calendar.id));
  const out: OfficeCalendarEvent[] = [];
  for (const event of events) {
    if (!event.calendarId || !shared.has(event.calendarId) || (event.source && event.source !== 'bflow')) continue;
    const time = event.allDay === false && event.startTime ? event.startTime : undefined;
    out.push({ id: event.id, title: event.title, startDate: event.startDate, endDate: event.endDate, color: event.color, ...(time ? { time } : {}) });
  }
  return out;
}
