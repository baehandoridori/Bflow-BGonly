/**
 * '장난 받지 않기'(남이 나를 들거나 손을 잡지 못하게 — 인사만 받는다)를 이 PC 의 설정에서 읽고 적는다. 사람의 것이라 계정마다 따로 적는다
 * (preferences.json 의 officeNoPlay — 계정 id → true). 켠 적이 없으면 꺼짐이고, 다른 계정의 칸은 그대로 둔다. 쓰는 길은 '자리 이름
 * 보기'(officeSeatPrefs.ts)와 같다.
 */
import { writeOfficePrefs } from './officePrefsWrite.ts';
import type { OfficePrefsBridge } from './officeViewPrefs.ts';

type Kept = Readonly<Record<string, unknown>> | null | undefined;
const kept = (prefs: object | null | undefined): Kept => {
  const value = (prefs as { officeNoPlay?: unknown } | null | undefined)?.officeNoPlay;
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Kept : null;
};

/** 그 계정이 '장난 받지 않기'를 켜 두었는지. 적힌 적이 없거나 모양이 틀리면 꺼짐이다. */
export function officeNoPlayFromPrefs(prefs: object | null | undefined, userId: string): boolean {
  const all = kept(prefs);
  return !!userId && !!all && Object.prototype.hasOwnProperty.call(all, userId) && all[userId] === true;
}

/** 적는다. 썼으면 true. existed: 있던 설정 파일이 이번에 읽히지 않으면 적지 않는다(saveOfficeSeatNames 와 같다). */
export function saveOfficeNoPlay<P extends object>(bridge: OfficePrefsBridge<P>, userId: string, on: boolean, existed = false): Promise<boolean> {
  return writeOfficePrefs(bridge, existed, (existing) => {
    const all: Record<string, unknown> = { ...(kept(existing) ?? {}) };
    if (on) all[userId] = true; else delete all[userId];
    return { ...(existing ?? {}), officeNoPlay: all } as P;
  });
}
