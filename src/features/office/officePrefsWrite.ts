/**
 * 사무실의 개인 설정(preferences.json) 쓰기를 한 줄로 세운다. 사무실에서 설정을 적는 것은 모두 여기를 거친다: 시점(officeViewPrefs.ts) ·
 * 패널 크기(officePanelPrefs.ts) · 자리 이름과 내 자리 화면부터(officeSeatPrefs.ts) · 공지를 본 때(아래의 saveOfficeNotesSeen) ·
 * 내 책상의 쪽지를 본 때(saveOfficeSpotSeen).
 *
 * 설정 파일은 통째로 쓰므로 적을 때는 지금 적힌 것을 읽어 제 칸만 바꿔 쓴다. 그 '읽기 → 바꾸기 → 쓰기'가 몇 ms 안에 겹치면 둘이 같은
 * 것을 읽고, 나중에 쓴 쪽이 앞의 것을 지운다. 그래서 앞의 것을 다 쓴 뒤에 읽는다. 실패한 쓰기는 다음 쓰기를 막지 않는다.
 * 사무실 밖의 설정 쓰기는 이 줄에 서지 않는다.
 */
import type { OfficePrefsBridge } from './officeViewPrefs.ts';

/** 지금 쓰고 있는 것(없으면 끝난 약속). 아래의 일은 던지지 않으므로 줄이 막히지 않는다. */
let line: Promise<unknown> = Promise.resolve();

/**
 * 설정을 읽어 change 가 돌려준 것으로 쓴다. 썼으면(또는 change 가 null — 적을 것이 없다 — 을 돌려주면) true.
 * existed: 사무실에 들어올 때 설정 파일이 읽혔는가. 읽혔던 파일이 이번에 읽히지 않으면(잠깐의 읽기 실패) 적지 않고 false 를 돌려준다 —
 * 제 칸만 든 설정으로 덮어쓰면 다른 개인 설정이 모두 사라진다. 읽기 · 쓰기가 던져도 false 다.
 */
export function writeOfficePrefs<P extends object>(bridge: OfficePrefsBridge<P>, existed: boolean, change: (existing: P | null) => P | null): Promise<boolean> {
  const turn = line.then(async () => {
    try {
      const existing = await bridge.load();
      if (!existing && existed) return false;
      const next = change(existing);
      return next === null ? true : await bridge.save(next);
    } catch {
      return false;
    }
  });
  line = turn;
  return turn;
}

/** 공지 게시판을 본 때(preferences.json 의 officeNotesSeen — 계정 id → 그때의 가장 새 메모 시각)를 적는다. 다른 계정의 칸은 그대로 둔다. */
export function saveOfficeNotesSeen<P extends object>(bridge: OfficePrefsBridge<P>, userId: string, seen: string, existed = false): Promise<boolean> {
  return writeOfficePrefs(bridge, existed, (existing) => (
    { ...(existing ?? {}), officeNotesSeen: { ...((existing as { officeNotesSeen?: Record<string, string> } | null)?.officeNotesSeen ?? {}), [userId]: seen } } as P
  ));
}

/** 내 책상의 쪽지를 본 때(preferences.json 의 officeSpotSeen — 계정 id → 그때의 가장 새 쪽지의 시각)를 적는다. 다른 계정의 칸은 그대로 둔다. */
export function saveOfficeSpotSeen<P extends object>(bridge: OfficePrefsBridge<P>, userId: string, seen: string, existed = false): Promise<boolean> {
  return writeOfficePrefs(bridge, existed, (existing) => (
    { ...(existing ?? {}), officeSpotSeen: { ...((existing as { officeSpotSeen?: Record<string, string> } | null)?.officeSpotSeen ?? {}), [userId]: seen } } as P
  ));
}
