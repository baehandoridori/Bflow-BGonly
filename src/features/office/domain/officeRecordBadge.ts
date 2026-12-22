/** 직접 쓴 접두사와 독립적인 도전과제 칭호. 저장본에는 자유 문구 대신 고정 과제 키만 남긴다. */
import { achievements, challenges, scorecard } from './officeRecordStats.ts';
import { OFFICE_BADGE_CHANGED, officeRecordsWithBadge, saveOfficeBadgeChoice } from './officeRecords.ts';

export type OfficeRecordBadge = { title: string; look: number };

// React가 같은 선택을 읽을 때마다 같은 객체를 받도록 한다. 계정별 기록 원문은 보관하지 않는다.
const badges = new Map<string, OfficeRecordBadge[]>(
  challenges.map(([key, , , title]) => [key, [0, 1, 2].map(look => Object.freeze({ title, look }))]),
);
const cache = new Map<string, OfficeRecordBadge | null>();
const listeners = new Set<() => void>();
function changed() {
  cache.clear();
  for (const listener of listeners) listener();
}
function storageChanged(event: StorageEvent) {
  if (event.key === null || event.key.startsWith('baeside:records:v1:')) changed();
}

export function subscribeOfficeRecordBadge(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const target = window;
  if (!listeners.size) {
    target.addEventListener(OFFICE_BADGE_CHANGED, changed);
    target.addEventListener('storage', storageChanged);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      target.removeEventListener(OFFICE_BADGE_CHANGED, changed);
      target.removeEventListener('storage', storageChanged);
      cache.clear();
    }
  };
}

export function readOfficeRecordBadge(userId: string): OfficeRecordBadge | null {
  if (!userId) return null;
  if (cache.has(userId)) return cache.get(userId)!;
  const records = officeRecordsWithBadge(userId), badge = records.badge;
  const worn = badge?.key && achievements(scorecard(records)).some(x => x.key === badge.key && x.earned)
    ? badges.get(badge.key)?.[badge.look] ?? null : null;
  if (listeners.size) cache.set(userId, worn);
  return worn;
}

export function setOfficeRecordBadge(userId: string, next: OfficeRecordBadge | null): boolean {
  if (!userId || typeof window === 'undefined') return false;
  const records = officeRecordsWithBadge(userId);
  let key: string | null = null;
  if (next !== null) {
    if (!next || !Number.isInteger(next.look) || next.look < 0 || next.look > 2) return false;
    const item = achievements(scorecard(records)).find(x => x.title === next.title && x.earned);
    if (!item) return false;
    key = item.key;
  }
  const look = next?.look ?? 0;
  if ((records.badge?.key ?? null) === key && (records.badge?.look ?? 0) === look) return true;
  // 같은 순간에 달고 떼거나 다른 PC의 시계가 빠르더라도 지금 선택이 그보다 뒤에 오도록 한다.
  const at = Math.max(Date.now(), (records.badge?.at ?? 0) + 1);
  return saveOfficeBadgeChoice(userId, { key, look, at });
}
