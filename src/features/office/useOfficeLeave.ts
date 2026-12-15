/**
 * 사무실의 휴가 표시 — 오늘 휴가인 사람을 읽어 무대에 줄 모음으로 만든다. OfficeView 가 한 번 부르고, 무대에는 OfficeStage.setLeave 로 간다.
 *
 * 휴가는 이 앱의 서버가 아니라 휴가 시스템에서 읽는다(사무실이 열려 있고 휴가가 연동돼 있을 때만). 읽는 때는 셋뿐이다: 사무실을 열 때(같은 날
 * 10분 안에 읽은 것이 있으면 그것을 쓴다) · 휴가가 바뀌었다는 신호 · 한국 날짜가 바뀔 때. 되풀이해 묻는 시계는 없다 — 반차가 바뀌는 14시와
 * 자정에는 한 번짜리 시계로 가진 목록을 다시 셈하기만 한다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOnVacationChange } from '@/hooks/useOnVacationChange';
import { fetchAllVacationEvents } from '@/services/vacationService';
import { officeKoreanDay } from '@/shared/officeLive';
import { useAppStore } from '@/stores/useAppStore';
import { officeLeaveKept, officeLeaveNext, officeLeaveOf } from './domain/officeLeave';
import type { OfficeLeaveEvent } from './domain/officeLeave';

const NOBODY: ReadonlyMap<string, string> = new Map();
const FRESH_MS = 10 * 60_000;

/** 마지막으로 읽은 목록. 사무실을 드나들 때마다 다시 읽지 않게 앱이 켜져 있는 동안 쥔다. */
let held: { at: number; events: readonly OfficeLeaveEvent[] } | null = null;
/** 사무실을 떠나 있는 동안 휴가가 바뀌면 쥔 것을 버린다(한 번만 건다). */
let watching: unknown = null;

/** 오늘 휴가인 사람(계정 → 팻말의 글). 달라진 것이 없으면 같은 객체다. on 이 거짓이면 읽지 않는다. */
export function useOfficeLeave({ on, users }: { on: boolean; users: readonly { id: string; name: string }[] }): ReadonlyMap<string, string> {
  const active = useAppStore((s) => s.vacationConnected) && on;
  // 읽은 목록과 '지금'. 둘 가운데 하나가 바뀌면 다시 셈한다.
  const [seen, setSeen] = useState(() => ({ now: Date.now(), events: held?.events ?? null }));
  const asked = useRef(0), last = useRef(NOBODY);

  const read = useCallback(async () => {
    const turn = ++asked.current;
    try {
      const events = await fetchAllVacationEvents(), now = Date.now();
      if (turn !== asked.current) return; // 그사이 더 새로 물었다
      watching ??= window.electronAPI?.onVacationChanged?.(() => { held = null; });
      held = { at: now, events };
      setSeen({ now, events });
    } catch { /* 못 읽었으면 쥔 것을 그대로 둔다 */ }
  }, []);

  useOnVacationChange(() => { if (active) void read(); });

  useEffect(() => {
    if (!active) return undefined;
    let timer = 0;
    const look = () => {
      const now = Date.now();
      setSeen((was) => ({ now, events: held?.events ?? was.events }));
      if (!held || officeKoreanDay(held.at) !== officeKoreanDay(now)) void read();
      window.clearTimeout(timer);
      timer = window.setTimeout(look, officeLeaveNext(now) + 1_000);
    };
    const back = () => { if (document.visibilityState === 'visible') look(); };
    if (held && Date.now() - held.at > FRESH_MS) held = null;
    look();
    document.addEventListener('visibilitychange', back);
    return () => {
      asked.current++; // 떠난 뒤에 온 답은 버린다
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', back);
    };
  }, [active, read]);

  const leave = useMemo(() => (active && seen.events ? officeLeaveOf(seen.events, users, seen.now) : NOBODY), [active, seen, users]);
  last.current = officeLeaveKept(last.current, leave);
  return last.current;
}
