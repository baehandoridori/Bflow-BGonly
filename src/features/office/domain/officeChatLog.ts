/**
 * 사무실 왼쪽 위의 채팅 내역에 보일 줄을 고른다(그리기는 ui/OfficeChatLog.tsx). 줄은 채팅 책(officeChat.ts)의 것을 그대로 쓴다 — 새로 읽지 않는다.
 */
import type { OfficeChatEntry } from './officeChat.ts';

/** 내역에 보이는 줄 수. */
export const OFFICE_LOG_LINES = 6;
/** 그 가운데 못 보낸 말의 자리. 책은 못 보낸 말을 늘 맨 뒤에 두므로, 자리를 정해 두지 않으면 쌓인 것이 새 말을 밀어낸다. */
export const OFFICE_LOG_FAILED = 2;
/** 새 말이 온 뒤 또렷하게 보이는 시간. 그 뒤에는 조금 옅어진다(사라지지는 않는다). */
export const OFFICE_LOG_FRESH_MS = 10_000;

/** 마지막 여섯 줄(새것이 아래). 못 보낸 말은 가장 나중 둘만 — 나머지는 옆 패널 '채팅'에 있다. */
export function officeChatRecent(lines: readonly OfficeChatEntry[]): readonly OfficeChatEntry[] {
  const older = new Set(lines.filter((line) => line.state === 'failed').slice(0, -OFFICE_LOG_FAILED));
  return lines.filter((line) => !older.has(line)).slice(-OFFICE_LOG_LINES);
}

/** 내역이 달라졌는지 견주는 글: 줄이 바뀌거나 못 보낸 말이 생기면 달라진다. 보내는 중 → 보냄은 같은 것으로 본다. 줄이 없으면 빈 글. */
export function officeChatLogMark(recent: readonly OfficeChatEntry[]): string {
  return recent.map((line) => line.clientId + (line.state === 'failed' ? '!' : '')).join(' ');
}
