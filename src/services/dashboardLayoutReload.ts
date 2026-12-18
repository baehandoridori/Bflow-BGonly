/**
 * 대시보드 위젯 배치를 파일에서 다시 읽어 이 창의 기억에 넣는다(v1.169.0 — 사무실 새 창).
 *
 * 배치는 창마다 기억에 쥐고, 대시보드는 그려지거나 폭이 바뀌기만 해도 지금 쥔 배치를 곧바로 파일에 쓴다(Dashboard 의 handleLayoutChange).
 * 그래서 대시보드를 그리는 창이 둘이 되면(본 창의 대시보드 + 사무실 새 창의 '내 자리 화면') 한쪽이 옛 배치 — 또는 아예 읽지 않은
 * 처음 배치 — 를 쥔 채 그리기만 해도 다른 쪽에서 바꾼 배치를 덮는다. 그래서:
 *  - 사무실 새 창은 사무실을 그리기 전에 한 번, 그리고 그 창을 다시 볼 때마다(focus) 읽는다(useDashboardLayoutsFresh).
 *  - 본 창은 사무실 새 창이 열려 있는 동안 자기를 다시 볼 때마다, 그리고 그 창이 닫힐 때 한 번 읽는다(useDashboardLayoutsFollow).
 * 사무실 새 창을 쓰지 않는 사람의 본 창은 전과 같다(아무것도 다시 읽지 않는다).
 *
 * 읽은 것이 지금 쥔 것과 글자까지 같으면 넣지 않는다 — 넣으면 대시보드가 같은 배치를 한 번 더 쓴다.
 * 차트 모양(개인 설정의 chartTypes)도 함께 읽는다 — 새 창은 처음에 그것을 읽지 않아 모든 차트가 기본 모양으로 보인다.
 */
import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '@/stores/useAppStore';
import type { ChartType, WidgetLayoutItem } from '@/types';
import { loadLayout, loadPreferences } from './settingsService';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export async function reloadDashboardLayouts(): Promise<void> {
  const [main, all, episode, prefs] = await Promise.all([
    loadLayout(), loadLayout('all'), loadLayout('episode'), loadPreferences().catch(() => null),
  ]);
  const app = useAppStore.getState();
  const put = (next: WidgetLayoutItem[] | null, now: WidgetLayoutItem[] | null, set: (layout: WidgetLayoutItem[]) => void) => {
    if (next && !same(next, now)) set(next);
  };
  put(main, app.widgetLayout, app.setWidgetLayout);
  put(all, app.allWidgetLayout, app.setAllWidgetLayout);
  put(episode, app.episodeWidgetLayout, app.setEpisodeWidgetLayout);
  const charts = prefs?.chartTypes;
  if (charts && typeof charts === 'object') {
    for (const [widgetId, type] of Object.entries(charts)) {
      if (typeof type === 'string' && app.chartTypes[widgetId] !== type) app.setChartType(widgetId, type as ChartType);
    }
  }
}

function reloadQuietly(): Promise<void> {
  return reloadDashboardLayouts().catch((error) => { console.warn('[대시보드] 위젯 배치 다시 읽기 실패:', error); });
}

/** 사무실 새 창: 처음에 한 번 읽고(다 읽으면 참), 이 창을 다시 볼 때마다 읽는다. */
export function useDashboardLayoutsFresh(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void reloadQuietly().then(() => { if (alive) setReady(true); });
    const onFocus = () => { void reloadQuietly(); };
    window.addEventListener('focus', onFocus);
    return () => { alive = false; window.removeEventListener('focus', onFocus); };
  }, []);
  return ready;
}

/** 본 창: 대시보드를 그리는 다른 창(사무실 새 창)이 열려 있는 동안 이 창을 다시 볼 때마다, 그리고 그 창이 닫힐 때 한 번 읽는다. */
export function useDashboardLayoutsFollow(otherWindowOpen: boolean): void {
  const wasOpen = useRef(false);
  useEffect(() => {
    if (!otherWindowOpen) {
      if (wasOpen.current) { wasOpen.current = false; void reloadQuietly(); }
      return undefined;
    }
    wasOpen.current = true;
    const onFocus = () => { void reloadQuietly(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [otherWindowOpen]);
}
