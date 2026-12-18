/**
 * 로그인한 계정이 사무실에 들어올 수 있는지를 알아 officeGrant.ts 에 넣는다. 본 창에서 하나(App.tsx), 사무실 새 창(v1.169.0)에서 하나가 돈다
 * — 창마다 자기 기억을 쥔다. 다른 위젯 창은 묻지 않는다.
 *
 *  - 계정이 정해지면 **먼저 비우고** 메인에 한 번 묻는다. 그 뒤로는 메인이 '바뀌었다'고 알려 줄 때만 고친다. 되풀이해 묻는 타이머는 없다.
 *  - 물음이 실패하면(연결 안 됨 · 다시 로그인해야 함 · 서버에 아직 없음 · 어긋난 답) 허락하지 않는다. 화면은 사무실이 없는 지금과 똑같고,
 *    알리지도 로그를 남기지도 않는다. 연결이 돌아온 뒤 다시 묻는 것은 메인의 일이다.
 *  - 늦게 온 앞 계정의 답은 버린다.
 *  - 한솔 계정은 이 답과 관계없이 늘 열려 있다(canAccessOffice). 그래도 묻는다 — '같이 있기' 패널과 함께 보는 사무실이 이 답을 쓴다.
 *  - 답이 왔다고 화면을 옮기지 않는다: 기본 시작 화면을 사무실로 정해 둔 사람도 대시보드로 열리고, 메뉴에 사무실이 생길 뿐이다.
 */
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { useAppStore } from '@/stores/useAppStore';
import type { OfficeAccess } from '@/shared/officeTogether';
import { canAccessOffice } from '@/features/playground/featureFlag';
import type { PlaygroundIdentity } from '@/features/playground/featureFlag';
import { setOfficeGrant } from './officeGrant';
import { officeWindowShown } from './officeWindowState';

export const OFFICE_CLOSED_NOTE = '지금은 사무실을 볼 수 없어요. 꾸민 책상은 그대로 남아 있어요.';
/**
 * 닫힌 것을 알리기 전에 기다리는 시간. 로그아웃하면 메인의 로그인이 이 화면의 것보다 먼저 바뀐다 — 그사이에 온 '닫힘'이 로그아웃
 * 때문이었으면 이 안에 계정이 바뀌므로 알리지 않는다.
 */
const CLOSED_NOTE_MS = 300;

/** 본 창: 사무실 화면을 보고 있는가(사무실 새 창이 열려 있으면 본 창은 안내만 띄우므로 보고 있지 않다 — 알림은 그 창이 한다). */
const watchingInMain = () => useAppStore.getState().currentView === 'office' && !officeWindowShown();

/**
 * watching: 이 창이 지금 사무실을 보여 주고 있는가 — 닫혔다는 알림을 띄울지 정한다. 본 창은 기본값을 쓰고, 사무실 새 창(v1.169.0)은
 * 늘 사무실을 보여 주므로 늘 참을 넘긴다.
 */
export function useOfficeAccess(currentUser: PlaygroundIdentity, watching: () => boolean = watchingInMain): void {
  const userId = typeof currentUser?.id === 'string' ? currentUser.id : '';
  const user = useRef(currentUser);
  user.current = currentUser;
  const watchingRef = useRef(watching);
  watchingRef.current = watching;
  useEffect(() => {
    setOfficeGrant(null);
    const bridge = window.electronAPI;
    if (!userId || !bridge?.officeAccessGet) return undefined;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const take = (access: OfficeAccess) => {
      if (!alive) return;
      // 화면은 답을 넣는 순간 대시보드로 바뀐다 — 사무실을 보고 있었는지는 그 전에 본다.
      const shown = canAccessOffice(user.current) && watchingRef.current();
      setOfficeGrant({ userId, access });
      if (!shown) return;
      clearTimeout(timer);
      timer = setTimeout(() => { if (!canAccessOffice(user.current)) toast(OFFICE_CLOSED_NOTE); }, CLOSED_NOTE_MS);
    };
    const ask = async () => {
      try {
        const answer = await bridge.officeAccessGet?.();
        if (answer?.ok) take(answer.value);
      } catch { /* 던진 것도 어긋난 답도 실패한 물음이다. 여기서 끝내지 않으면 명단 밖 사람의 화면에 전역 오류 띠(index.html)가 뜬다. */ }
    };
    const off = bridge.onOfficeAccessChanged?.(take);
    void ask();
    return () => { alive = false; clearTimeout(timer); off?.(); };
  }, [userId]);
}
