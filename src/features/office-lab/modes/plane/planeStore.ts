/**
 * 종이비행기 — 이 PC 에만 두는 편지함(localStorage). 서버에 보내지 않는다.
 * 날린 비행기는 '도착할 시각(dueAt)'을 품고 기다리다가, 실험실의 종이비행기 놀이가 열려 있는 동안 그 시각이 되면 날아온다.
 */

export const PLANE_STORE_KEY = 'bflow.officeLab.planes.v1';
/** 편지함에 남기는 최대 수(넘치면 다 읽고 오래된 것부터 버린다). */
const KEEP = 40;

export interface PlaneLetter {
  id: string;
  /** 쪽지 글(80자까지). */
  memo: string;
  /** 낙서(48×32 그림, PNG 주소). 없으면 null. */
  doodle: string | null;
  to: string;
  from: string;
  /** 날린 때 · 도착할 때 · 실제로 내려앉은 때 · 읽은 때(ms). */
  sentAt: number;
  dueAt: number;
  arrivedAt: number | null;
  readAt: number | null;
  /** 내려앉은 자리(칸). 다시 열어도 그 자리에 있다. */
  spot: { x: number; z: number } | null;
  /** 시험용 동료가 보낸 것. */
  test: boolean;
}

function isLetter(value: unknown): value is PlaneLetter {
  const v = value as PlaneLetter;
  return !!v && typeof v === 'object' && typeof v.id === 'string' && typeof v.memo === 'string' && typeof v.to === 'string' && typeof v.from === 'string'
    && typeof v.sentAt === 'number' && typeof v.dueAt === 'number' && (v.doodle === null || typeof v.doodle === 'string');
}

export function loadPlaneLetters(): PlaneLetter[] {
  try {
    const raw = window.localStorage.getItem(PLANE_STORE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isLetter).map((letter) => ({
      ...letter,
      memo: letter.memo.slice(0, 80),
      arrivedAt: typeof letter.arrivedAt === 'number' ? letter.arrivedAt : null,
      readAt: typeof letter.readAt === 'number' ? letter.readAt : null,
      spot: letter.spot && typeof letter.spot.x === 'number' && typeof letter.spot.z === 'number' ? { x: letter.spot.x, z: letter.spot.z } : null,
      test: !!letter.test,
    }));
  } catch {
    return [];
  }
}

export function savePlaneLetters(letters: readonly PlaneLetter[]): void {
  let list = [...letters];
  if (list.length > KEEP) {
    // 아직 안 온 것 · 안 읽은 것은 남기고, 읽은 것 중 오래된 것부터 뺀다.
    const drop = list.filter((one) => one.readAt !== null).sort((a, b) => (a.readAt ?? 0) - (b.readAt ?? 0)).slice(0, list.length - KEEP).map((one) => one.id);
    list = list.filter((one) => !drop.includes(one.id));
  }
  try {
    window.localStorage.setItem(PLANE_STORE_KEY, JSON.stringify(list));
  } catch {
    /* 저장 공간이 모자라도 이번 화면에서는 그대로 논다. */
  }
}

export function newPlaneId(): string {
  return `plane-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 'HH:MM' → 오늘(이미 지났으면 내일) 그 시각의 ms. 형식이 틀리면 null. */
export function planeTimeToday(hhmm: string, now = Date.now()): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const h = Number(match[1]), m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  const at = new Date(now);
  at.setHours(h, m, 0, 0);
  if (at.getTime() <= now) at.setDate(at.getDate() + 1);
  return at.getTime();
}

export function planeClock(ms: number, now = Date.now()): string {
  const d = new Date(ms), today = new Date(now);
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (d.toDateString() === today.toDateString()) return hhmm;
  const tomorrow = new Date(now); tomorrow.setDate(tomorrow.getDate() + 1);
  if (d.toDateString() === tomorrow.toDateString()) return `내일 ${hhmm}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${hhmm}`;
}
