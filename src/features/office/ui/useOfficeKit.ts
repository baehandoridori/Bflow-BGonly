import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { OfficeAccess } from '@/shared/officeTogether';
import { officeActs } from '../domain/officeActsBook';
import { officeKitLocal } from '../domain/officeKitLocal';
import { OFFICE_BADGE_CHANGED } from '../domain/officeRecords';
import type { OfficeBadgeChange } from '../domain/officeRecords';
import { OfficeKitSync, officeKitBoard } from '../domain/officeKitSync';
import type { OfficeKitView } from '../domain/officeKitSync';

/** 고친 것을 올려 보는 간격(고친 것이 없으면 아무것도 부르지 않는다). 기록은 쉬지 않고 쌓이므로 드물게. */
const PUSH_MS = 60_000, RECORDS_MS = 600_000;
const LOOKS = ['closet', 'eyes'] as const;

/**
 * 내 캐릭터 보관(옷장 · 시선 · 기록)을 계정과 맞춘다(v1.170.0 — domain/officeKitSync.ts). 사무실이 보이고 들어올 수 있는 동안만 붙는다:
 * 붙을 때와 '내 캐릭터' 창을 열 때 읽고, 창을 닫을 때 · 사무실을 나갈 때 · 1분마다(기록은 10분마다) 고친 것만 올린다.
 * access 가 없거나(명단 밖 · 서버 글 없음 · 닿지 못함) 개발용 앱이면 붙지 않는다 — 앞 버전처럼 이 PC 에만 있다.
 */
export function useOfficeKit(userId: string, access: OfficeAccess | null, charOpen: boolean) {
  const bridge = typeof window !== 'undefined' ? window.electronAPI : undefined;
  const read = bridge?.officeKitRead, save = bridge?.officeKitSave;
  const allowed = !!access?.allowed, canSave = !!access?.canSave, offline = !!access?.offline;
  const sync = useRef<OfficeKitSync | null>(null);
  useEffect(() => {
    if (!userId || !allowed || !canSave || !read || !save) {
      officeKitBoard.attach(null, !userId ? 'off' : offline ? 'offline' : allowed && !canSave ? 'dev' : 'off');
      return;
    }
    const made = new OfficeKitSync(userId, officeKitLocal(userId), {
      read: (have) => read(have, userId),
      save: (part, expected, text, at) => save(part, expected, text, at, userId),
    }, window.localStorage, {
      // 옛 앱이 계정에 올려 둔 동작: 새 보관으로 옮겨 온다(domain/officeActsBook.ts 의 moveIn).
      spare: (part, text, at, done) => { if (part === 'motion') officeActs.offer(userId, { raw: text, at }, done); },
    });
    sync.current = made;
    officeKitBoard.attach(made);
    void made.pull();
    const looks = window.setInterval(() => { void made.push(LOOKS); }, PUSH_MS);
    const records = window.setInterval(() => { void made.push(['records']); }, RECORDS_MS);
    const leave = () => { void made.push(); };
    // 칭호를 직접 달거나 떼면 다음 기록 주기까지 기다리지 않는다. 서버에서 받은 변경은 다시 보내지 않는다.
    const badgeChanged = (event: Event) => {
      const change = (event as CustomEvent<OfficeBadgeChange>).detail;
      if (change?.local && change.userId === userId) void made.push(['records']);
    };
    window.addEventListener(OFFICE_BADGE_CHANGED, badgeChanged);
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener(OFFICE_BADGE_CHANGED, badgeChanged);
      window.removeEventListener('pagehide', leave);
      clearInterval(looks);
      clearInterval(records);
      leave();
      made.dispose();
      officeKitBoard.detach(made);
      if (sync.current === made) sync.current = null;
    };
  }, [userId, allowed, canSave, offline, read, save]);
  // '내 캐릭터' 창: 열 때 다시 읽고(다른 PC 에서 고친 것), 닫을 때 고친 것을 올린다. 처음 그린 때에는 아무것도 하지 않는다.
  const was = useRef(charOpen);
  useEffect(() => {
    if (was.current === charOpen) return;
    was.current = charOpen;
    const made = sync.current;
    if (!made) return;
    if (charOpen) void made.pull();
    else void made.push(LOOKS);
  }, [charOpen]);
}

/** 지금 내 캐릭터 보관이 어디에 저장되는지(화면 글 — domain/officeKitSync.ts 의 officeKitLine). */
export function useOfficeKitView(): OfficeKitView {
  return useSyncExternalStore(officeKitBoard.subscribe, officeKitBoard.get);
}
