/**
 * '자리 이름 보기'(걸어 다니는 동안에도 의자 위에 이름표를 보일지)를 이 PC 의 설정에서 읽고 적는다. 방의 것이 아니라 보는 사람의
 * 것이라 배치 파일이 아니라 개인 설정(preferences.json 의 officeSeatNames)에 둔다 — 시점(officeViewPrefs.ts)과 같은 길이다.
 *
 * 설정 파일은 통째로 쓰므로, 적을 때는 지금 적힌 것을 읽어 이 값만 바꿔 쓴다 — 다른 설정을 지우지 않는다(officePrefsWrite.ts 의 한 줄을 거친다).
 * 내 자리 화면의 '사무실을 열면 내 자리 화면부터'(officeStartAtDesk)와 채팅 내역을 화면에도 보일지(officeChatLog — 계정마다 한 칸)도 여기서
 * 같은 규칙으로 적는다.
 */
import { writeOfficePrefs } from './officePrefsWrite.ts';
import type { OfficePrefsBridge } from './officeViewPrefs.ts';

/** 읽어 온 설정에서 '자리 이름 보기'를 고른다. 적힌 적이 없거나 참 · 거짓이 아니면 끔이다. */
export function officeSeatNamesFromPrefs(prefs: { officeSeatNames?: unknown } | null | undefined): boolean {
  return prefs?.officeSeatNames === true;
}

/** 자리 이름을 보일지: 고른 적이 있으면 그것, 없으면 주인(owner)은 끔이고 손님은 켬이다(같이 있기 — 어느 자리가 누구 것인지 바로 보이게). */
export function officeSeatNamesShown(prefs: { officeSeatNames?: unknown } | null | undefined, owner: boolean): boolean {
  return typeof prefs?.officeSeatNames === 'boolean' ? prefs.officeSeatNames : !owner;
}

/**
 * '자리 이름 보기'를 적는다. 썼으면 true. 다른 설정은 그대로 둔다.
 * existed: 사무실에 들어올 때 설정 파일이 읽혔는가. 읽혔던 파일이 이번에 읽히지 않으면(잠깐의 읽기 실패) 적지 않고 false 를 돌려준다 —
 * 이 값만 든 설정으로 덮어쓰면 다른 개인 설정이 모두 사라진다. 읽기 · 쓰기가 던져도 false 다.
 */
export function saveOfficeSeatNames<P extends object>(bridge: OfficePrefsBridge<P>, on: boolean, existed = false): Promise<boolean> {
  return writeOfficePrefs(bridge, existed, (existing) => ({ ...(existing ?? {}), officeSeatNames: on } as P));
}

/**
 * '사무실을 열면 내 자리 화면부터'(preferences.json 의 officeStartAtDesk)를 적는다. 썼으면 true. 다른 설정은 그대로 둔다.
 * 위의 saveOfficeSeatNames 와 같은 규칙이다 — existed: 읽혔던 파일이 이번에 읽히지 않으면 적지 않고 false 를 돌려준다
 * (이 값만 든 설정으로 덮어쓰면 앱 전체가 쓰는 다른 개인 설정이 모두 사라진다). 읽기 · 쓰기가 던져도 false 다.
 */
export function saveOfficeStartAtDesk<P extends object>(bridge: OfficePrefsBridge<P>, on: boolean, existed = false): Promise<boolean> {
  return writeOfficePrefs(bridge, existed, (existing) => ({ ...(existing ?? {}), officeStartAtDesk: on } as P));
}

/** 읽어 온 설정에서 '채팅을 화면에도 보이기'(preferences.json 의 officeChatLog — 계정 id → 켬)를 고른다. 이 계정이 고른 적이 없거나 틀린 값이면 켬이다. */
export function officeChatLogFromPrefs(prefs: { officeChatLog?: unknown } | null | undefined, userId: string): boolean {
  const byUser = prefs?.officeChatLog;
  return typeof byUser !== 'object' || byUser === null || (byUser as Record<string, unknown>)[userId] !== false;
}

/** '채팅을 화면에도 보이기'를 적는다. 위의 둘과 같은 규칙이고, 다른 계정의 칸은 그대로 둔다. */
export function saveOfficeChatLog<P extends object>(bridge: OfficePrefsBridge<P>, userId: string, on: boolean, existed = false): Promise<boolean> {
  return writeOfficePrefs(bridge, existed, (existing) => (
    { ...(existing ?? {}), officeChatLog: { ...((existing as { officeChatLog?: Record<string, boolean> } | null)?.officeChatLog ?? {}), [userId]: on } } as P
  ));
}
