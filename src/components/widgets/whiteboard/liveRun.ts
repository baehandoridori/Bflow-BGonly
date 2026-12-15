/**
 * 같이 그리는 화이트보드가 '지금 어느 실행인가'를 읽는 자리(규칙 자체는 shared/whiteboardLive.ts — 여기는 창과 빌드 값을 읽기만 한다).
 * 위젯의 공유 탭(WhiteboardModal)과 사무실 화이트보드(OfficeWhiteboard — v1.164.0 부터 모든 번호)가 같이 쓴다.
 */
import { isExplicitPlaygroundPreviewMode } from '@/features/playground/featureFlag';
import { whiteboardBackgroundKeepAliveMs, whiteboardLiveRoomId } from '@/shared/whiteboardLive';
import type { WhiteboardLiveRun } from '@/shared/whiteboardLive';

/** 시험용: 숨은 창이 끊기기까지의 시간(ms, 15000 이상). 개발·미리보기 실행에서만 읽는다. */
export const WHITEBOARD_KEEP_ALIVE_TEST_KEY = 'bflow:dev:whiteboard-keepalive-ms';
/** 시험용: '1' 이면 미리보기 실행에서도 사무실 화이트보드를 같이 그리기로 연다(방은 '-dev'). 개발 실행에서만 읽는다. */
export const OFFICE_LIVE_IN_PREVIEW_TEST_KEY = 'bflow:dev:office-live';

function readTestValue(key: string): string | null {
  try { return typeof window === 'undefined' ? null : window.localStorage.getItem(key); } catch { return null; }
}

/** 배포 빌드에서는 dev 가 거짓이고, 미리보기 모드는 가짜 데이터가 설치된 실행에서만 참이다. */
export function whiteboardLiveRun(): WhiteboardLiveRun {
  return { dev: import.meta.env.DEV === true, preview: isExplicitPlaygroundPreviewMode() };
}

/** 이 실행이 실제로 붙을 방의 이름(배포판은 base 그대로, 개발·미리보기는 '-dev'). */
export function liveWhiteboardRoomId(base: string): string {
  return whiteboardLiveRoomId(base, whiteboardLiveRun());
}

/** LiveblocksProvider 의 backgroundKeepAliveTimeout(배포판은 늘 5분). */
export function liveWhiteboardKeepAliveMs(): number {
  const run = whiteboardLiveRun();
  return whiteboardBackgroundKeepAliveMs(run, run.dev || run.preview ? readTestValue(WHITEBOARD_KEEP_ALIVE_TEST_KEY) : undefined);
}

/** 미리보기 실행에서 사무실 1번 보드의 같이 그리기를 시험하려고 켠 경우에만 참(개발 실행 + 시험 값). */
export function officeLiveInPreview(): boolean {
  return import.meta.env.DEV === true && readTestValue(OFFICE_LIVE_IN_PREVIEW_TEST_KEY) === '1';
}
