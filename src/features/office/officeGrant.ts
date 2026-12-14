/**
 * 이 실행에서 사무실이 허락된 계정 하나와 그때 받은 출입의 답. 서버의 명단이 정한 것을 화면이 기억하는 자리다.
 *
 * 채우는 것은 본 창의 useOfficeAccess.ts 이고, 문(features/playground/featureFlag.ts 의 canAccessOffice)과 메뉴(Sidebar) · 화면(App) ·
 * 사무실(OfficeView)이 읽는다. 비어 있으면(처음 · 실패 · 로그아웃 · 명단 밖) 한솔 말고는 아무에게도 사무실이 없다.
 * 화면을 속여 여기를 채워도 얻는 것은 빈 화면뿐이다 — 줄지 말지는 서버가 부를 때마다 다시 정한다.
 *
 * featureFlag.ts 가 이것을 가져오므로 여기서는 다른 파일을 가져오지 않는다(돌고 도는 가져오기가 생기지 않게. 타입만 빌린다).
 */
import type { OfficeAccess } from '../../shared/officeTogether.ts';

export interface OfficeGrant { userId: string; access: OfficeAccess }

const NOBODY: readonly string[] = Object.freeze([]) as readonly string[];
const listeners = new Set<() => void>();
let grant: OfficeGrant | null = null;
let ids: readonly string[] = NOBODY;

export function getOfficeGrant(): OfficeGrant | null {
  return grant;
}

/** 답을 넣는다(비우려면 null). 같은 내용이면 쥐고 있던 객체를 그대로 두고 알리지 않는다. 모양이 어긋난 답은 안 온 것과 같다. */
export function setOfficeGrant(next: OfficeGrant | null): void {
  if (next && !isAccess(next.access)) return;
  if (sameGrant(grant, next)) return;
  grant = next;
  const id = next?.access.allowed ? next.userId : '';
  if ((ids[0] ?? '') !== id) ids = id ? Object.freeze([id]) as readonly string[] : NOBODY;
  for (const listener of [...listeners]) listener();
}

export function subscribeOfficeGrant(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * 사무실이 보이는 계정(한솔 말고): 허락됐을 때만 그 계정 하나, 아니면 빈 목록. 사람이 그대로면 늘 같은 배열 객체다 — 메뉴와 화면은
 * 이 값을 지켜보고, 배치 번호나 켜고 끄기가 바뀐 것만으로는 다시 그리지 않는다.
 */
export function officeTrialUserIds(): readonly string[] {
  return ids;
}

/** 타입은 실행 중에는 없다. 어긋난 답을 쥐면 그다음에 온 바른 답까지 견주다가 멈추므로, 여기서 쓰는 두 칸을 보고 받는다. */
function isAccess(value: unknown): value is OfficeAccess {
  const access = value as Partial<OfficeAccess> | null | undefined;
  return typeof access?.allowed === 'boolean' && Array.isArray(access.people);
}

function sameGrant(a: OfficeGrant | null, b: OfficeGrant | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.userId !== b.userId) return false;
  const x = a.access, y = b.access;
  return x.allowed === y.allowed && x.owner === y.owner && x.live === y.live && x.canSave === y.canSave && x.offline === y.offline
    && x.version === y.version && x.savedAt === y.savedAt
    && x.people.length === y.people.length && x.people.every((id, i) => id === y.people[i]);
}
