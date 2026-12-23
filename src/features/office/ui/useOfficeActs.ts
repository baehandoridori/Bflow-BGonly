import { useEffect } from 'react';
import { officeActs } from '../domain/officeActsBook';
import type { OfficeActsFiles, OfficeActsOld } from '../domain/officeActsBook';
import { officeAnimationKey } from '../domain/officeAnimation';
import type { OfficeArtStore } from '../domain/officeArtStore';
import { officeKitEditedAt } from '../domain/officeKitEdits';

/** 옛 앱(v1.185.0 이하)이 이 PC 에 남긴 동작. 읽기만 한다 — 옛 앱으로 돌아가도 그대로 있다. */
function oldActs(userId: string): OfficeActsOld | null {
  try {
    const key = officeAnimationKey(userId), raw = window.localStorage.getItem(key);
    return raw === null ? null : { raw, at: officeKitEditedAt(window.localStorage, key) };
  } catch {
    return null;
  }
}

/** 사무실이 열려 있는 동안 내 캐릭터의 액팅 보관을 연다(domain/officeActsBook.ts). 내 그림이 바뀌면 그 옷의 벌로 바꾼다. */
export function useOfficeActs(userId: string, art: OfficeArtStore | null) {
  useEffect(() => {
    const bridge = window.electronAPI, all = bridge?.officeActsAll, put = bridge?.officeActsPut;
    if (!userId || !art || !all || !put) return undefined;
    const files: OfficeActsFiles = { all: () => all(userId), put: (piece, text) => put(piece, text, userId) };
    void officeActs.open(userId, files, () => art.getState().avatar, oldActs(userId));
    const unwatch = art.watch((change) => { if (change.type === 'avatar') officeActs.seen(); });
    const unflush = bridge.onBeforeQuitFlush?.(() => officeActs.settled());
    return () => { unwatch(); if (typeof unflush === 'function') unflush(); officeActs.close(); };
  }, [userId, art]);
}
