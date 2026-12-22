import { challenges, officeBadgeCode } from '../../../shared/officeChallenges.ts';
import type { OfficeRecordBadge } from './officeRecordBadge.ts';

/** 도전과제 순서가 바뀌어도 같은 칭호가 보인다. 잠시 입어 보는 칭호는 보내지 않는다. */
export function encodeOfficeBadge(badge: OfficeRecordBadge | null): string | undefined {
  if (!badge) return undefined;
  const entry = challenges.find(([, , , title]) => title === badge.title);
  return entry && officeBadgeCode(entry[0] + '.' + badge.look);
}

export function decodeOfficeBadge(value?: string): OfficeRecordBadge | null {
  const code = officeBadgeCode(value);
  if (!code) return null;
  const entry = challenges.find(([key]) => key === code.slice(0, -2));
  return entry ? { title: entry[3], look: Number(code.slice(-1)) } : null;
}
