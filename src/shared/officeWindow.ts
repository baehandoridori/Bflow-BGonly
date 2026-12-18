/**
 * 사무실 새 창(v1.169.0)의 이름표. 메인(electron/officeWindow.ts · main.ts 의 새 창 목록)과 화면(새 창 본문 · 사이드바 · 본 창의 안내)이
 * 같은 값을 쓴다. 새 창 id 는 화면 id('office')와 같다 — 사이드바의 '새 창으로' 단추가 화면 id 로 새 창을 연다.
 */
export const OFFICE_WINDOW_ID = 'office';
export const OFFICE_WINDOW_TITLE = '사무실';
/** 메인 → 본 창: 사무실 새 창이 열렸다(true) · 닫혔다(false). */
export const OFFICE_WINDOW_CHANGED = 'office-window:changed';
/** 본 창 → 메인: 지금 사무실 새 창이 열려 있는가. */
export const OFFICE_WINDOW_GET = 'office-window:get';
