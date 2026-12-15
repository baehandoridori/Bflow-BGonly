/**
 * 오늘 사무실의 화이트보드(v1.163.0 까지는 1번만 같이 그렸다 — 지금은 모든 번호를 합쳐 센다)를 둘 이상이 함께 연 시간. 이 PC 의 사무실에서 연 동안만 센다(시험 계기 ui/OfficeMeter.tsx 가 보인다).
 *
 * 왜 재는가: Liveblocks 의 요금은 같은 방에 함께 붙어 있는 시간으로 매겨진다. 걷기와 채팅은 Liveblocks 를 쓰지 않으므로 사무실이 쓰는 몫은
 * 이것뿐이다. 셈을 위해 새 연결을 만들거나 서버에 묻지 않는다 — 보드를 열면 이미 붙는 방의 다른 사람 수만 본다(ui/OfficeWhiteboard.tsx).
 *
 * 값은 localStorage 하나(`{ day, seconds }`)에 둔다. 날짜는 한국 날짜이고, 날이 바뀌면 0부터 다시 센다.
 */
import { officeKoreanDay } from '../../../shared/officeLive.ts';

export const OFFICE_BOARD_TIME_KEY = 'bflow:office-board-time';
/** 함께 연 동안 이만큼마다 적는다. 앱이 갑자기 꺼져도 잃는 것은 이만큼이다. */
export const OFFICE_BOARD_TIME_EVERY_MS = 30_000;
/** 한 번에 더하는 시간의 끝: 절전에서 깨어나면 그사이가 한꺼번에 지나 있다 — 그 시간은 함께 있던 시간이 아니다. */
const MOST_MS = 3 * OFFICE_BOARD_TIME_EVERY_MS;

export interface OfficeBoardTime { day: string; seconds: number }

/** 적어 둔 값을 읽는다. 없거나, 모양이 어긋났거나, 다른 날의 것이면 오늘 0초다. */
export function officeBoardTimeRead(raw: string | null, now: number): OfficeBoardTime {
  const day = officeKoreanDay(now);
  try {
    const saved = JSON.parse(raw ?? 'null') as Partial<OfficeBoardTime> | null;
    if (saved?.day === day && typeof saved.seconds === 'number' && saved.seconds > 0 && saved.seconds <= 86_400) return { day, seconds: saved.seconds };
  } catch { /* 어긋난 글은 없는 것과 같다 */ }
  return { day, seconds: 0 };
}

/** from 부터 to 까지 함께 있었다. 자정을 넘겼으면 오늘의 몫만 남는다. */
export function officeBoardTimeAdd(time: OfficeBoardTime, from: number, to: number): OfficeBoardTime {
  const day = officeKoreanDay(to), midnight = Date.parse(`${day}T00:00:00+09:00`);
  const spent = Math.min(MOST_MS, Math.max(0, to - Math.max(from, midnight)));
  return { day, seconds: (time.day === day ? time.seconds : 0) + spent / 1000 };
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** 이 PC 에 적힌 오늘의 값. 저장소를 못 쓰면 0초다. */
export function readOfficeBoardTime(store: Store, now: number): OfficeBoardTime {
  let raw: string | null = null;
  try { raw = store.getItem(OFFICE_BOARD_TIME_KEY); } catch { /* 못 읽으면 0 */ }
  return officeBoardTimeRead(raw, now);
}

/** 함께 있던 시간을 더해 적는다. 못 적어도 보드는 그대로 쓴다. */
export function noteOfficeBoardTime(store: Store, from: number, to: number): void {
  const next = officeBoardTimeAdd(readOfficeBoardTime(store, to), from, to);
  try { store.setItem(OFFICE_BOARD_TIME_KEY, JSON.stringify(next)); } catch { /* 어림이 조금 빠질 뿐이다 */ }
}

/** 화면의 글: '12분' · '1시간 5분'. 1분이 안 되면 '1분 안 됨', 하나도 없으면 '없음'. */
export function officeBoardTimeText(seconds: number): string {
  if (!(seconds > 0)) return '없음';
  const minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60);
  if (minutes < 1) return '1분 안 됨';
  return hours === 0 ? `${minutes}분` : minutes % 60 === 0 ? `${hours}시간` : `${hours}시간 ${minutes % 60}분`;
}
