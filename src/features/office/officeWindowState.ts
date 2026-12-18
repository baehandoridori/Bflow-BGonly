/**
 * 본 창이 아는 '사무실 새 창이 열려 있는가'(v1.169.0 — electron/officeWindow.ts). 사무실은 한 번에 한 창에서만 돈다: 새 창이 열려 있으면
 * 본 창의 사무실 자리에는 사무실 대신 안내가 뜬다(OfficeScreen.tsx). 처음에는 모른다(null) — 묻는 동안 사무실을 그렸다가 치우지 않게.
 *
 * 새 창 안에서는 쓰지 않는다(그 창은 늘 사무실을 그린다 — views/WidgetPopup.tsx). 열고 닫는 것은 위젯 새 창과 같은 길이다.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { OFFICE_WINDOW_ID, OFFICE_WINDOW_TITLE } from '../../shared/officeWindow.ts';

let open: boolean | null = null;
const listeners = new Set<() => void>();
function set(next: boolean): void {
  if (open === next) return;
  open = next;
  for (const listener of [...listeners]) listener();
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const read = () => open;

/** 마지막으로 안 값(모르면 거짓). 훅을 쓸 수 없는 곳 — 출입이 닫혔다는 알림(useOfficeAccess.ts)이 읽는다. */
export function officeWindowShown(): boolean {
  return open === true;
}

/** 본 창에서: 사무실 새 창이 열려 있는지 묻고, 열리고 닫힐 때 따라간다. 다리가 없으면(옛 실행 · 새 창을 못 여는 실행) 늘 닫힘이다. */
export function useOfficeWindowOpen(): boolean | null {
  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.officeWindowOpen) { set(false); return undefined; }
    let alive = true;
    const off = api.onOfficeWindowChanged?.((next) => set(next));
    void api.officeWindowOpen().then((next) => { if (alive) set(next === true); }, () => { if (alive) set(false); });
    return () => { alive = false; off?.(); };
  }, []);
  return useSyncExternalStore(subscribe, read);
}

/** 사무실을 새 창으로 연다(이미 열려 있으면 그 창을 앞으로). */
export function openOfficeWindow(): void {
  void window.electronAPI?.widgetOpenPopup?.(OFFICE_WINDOW_ID, OFFICE_WINDOW_TITLE);
}

/** 사무실 새 창을 닫는다 — 닫히면 본 창이 사무실을 다시 연다. */
export function closeOfficeWindow(): void {
  void window.electronAPI?.widgetClosePopup?.(OFFICE_WINDOW_ID);
}
