import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { OfficeAccess } from '@/shared/officeTogether';
import { OFFICE_ACTS_LOOK } from '@/shared/officeActs';
import { officeActs } from '../domain/officeActsBook';
import type { OfficeActsFiles, OfficeActsOld } from '../domain/officeActsBook';
import { officeActsPeers } from '../domain/officeActsPeers';
import { OfficeActsSync, officeActsBoard } from '../domain/officeActsSync';
import type { OfficeActsView } from '../domain/officeActsSync';
import { officeAnimationKey } from '../domain/officeAnimation';
import type { OfficeArtStore } from '../domain/officeArtStore';
import { officeKitEditedAt } from '../domain/officeKitEdits';
import { officeKitSynced } from '../domain/officeKitSync';

/** 고친 것을 올려 보는 간격(고친 것이 없으면 아무것도 부르지 않는다)과, 갈아입은 뒤 모으는 시간. */
const PUSH_MS = 60_000, LOOK_MS = 800;

/** 옛 앱(v1.185.0 이하)이 이 PC 에 남긴 동작. 읽기만 한다 — 옛 앱으로 돌아가도 그대로 있다. */
function oldActs(userId: string): OfficeActsOld | null {
  try {
    const key = officeAnimationKey(userId), raw = window.localStorage.getItem(key);
    return raw === null ? null : { raw, at: officeKitEditedAt(window.localStorage, key), synced: officeKitSynced(window.localStorage, userId, 'motion', raw) };
  } catch {
    return null;
  }
}

/**
 * 사무실이 열려 있는 동안 내 캐릭터의 액팅 보관을 열고(domain/officeActsBook.ts — 내 그림이 바뀌면 그 옷의 벌로 바꾼다), 들어올 수 있으면(access)
 * 계정과 맞추고(domain/officeActsSync.ts) 동료들의 것을 받는다(domain/officeActsPeers.ts).
 * 내 것은 열 때 · '내 캐릭터' 창을 열 때 · 가려졌다 다시 보일 때(shown — 1분에 한 번까지) 읽고, 그 창을 닫을 때 · 가려질 때 · 나갈 때 · 1분마다 고친 것만
 * 올린다. 갈아입은 것은 바로 올린다.
 * 개발용 앱은 서버에 쓰지 않으므로 내 것은 이 PC 에만 있고, 동료의 것은 읽어 보인다.
 */
export function useOfficeActs(userId: string, art: OfficeArtStore | null, access: OfficeAccess | null, shown: boolean, charOpen: boolean) {
  const bridge = typeof window !== 'undefined' ? window.electronAPI : undefined;
  const all = bridge?.officeActsAll, put = bridge?.officeActsPut, read = bridge?.officeActsRead, save = bridge?.officeActsSave, seen = bridge?.officeActsSeen;
  const allowed = !!access?.allowed, canSave = !!access?.canSave, offline = !!access?.offline;
  const sync = useRef<OfficeActsSync | null>(null), readAt = useRef(0);
  // 아래의 '여는 일'보다 먼저 적는다: 떠날 때 보관이 닫히기 전에 고친 것을 떠서 올린다.
  useEffect(() => {
    if (!userId || !art || !all || !put || !allowed || !canSave || !read || !save) {
      officeActsBoard.attach(null, !userId ? 'off' : offline ? 'offline' : allowed && !canSave ? 'dev' : 'off');
      return undefined;
    }
    const made = new OfficeActsSync(userId, officeActs, {
      read: (ask) => read(ask, userId),
      save: (piece, expected, text, at) => save(piece, expected, text, at, userId),
    }, window.localStorage);
    sync.current = made;
    officeActsBoard.attach(made);
    readAt.current = Date.now();
    void made.pull();
    let look: number | undefined;
    officeActs.onDropped = (piece) => { made.dropped(piece); };
    officeActs.onSaved = (piece, dressed) => {
      // 표정 · 모자만 바꾼 것은 실시간으로 이미 알렸다: 계정에는 1분 모음에 싣는다.
      if (piece !== OFFICE_ACTS_LOOK || !dressed) return;
      window.clearTimeout(look);
      look = window.setTimeout(() => { void made.push(); }, LOOK_MS);
    };
    const timer = window.setInterval(() => { void made.push(); }, PUSH_MS);
    const leave = () => { void made.push(true); };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      clearInterval(timer);
      window.clearTimeout(look);
      officeActs.onSaved = officeActs.onDropped = null;
      leave();
      made.dispose();
      made.close();
      officeActsBoard.detach(made);
      if (sync.current === made) sync.current = null;
    };
  }, [userId, art, all, put, allowed, canSave, offline, read, save]);
  useEffect(() => {
    if (!userId || !art || !all || !put) return undefined;
    const files: OfficeActsFiles = { all: () => all(userId), put: (piece, text) => put(piece, text, userId) };
    void officeActs.open(userId, files, () => art.getState().avatar, oldActs(userId));
    const unwatch = art.watch((change) => { if (change.type === 'avatar') officeActs.seen(); });
    const unflush = window.electronAPI?.onBeforeQuitFlush?.(() => officeActs.settled());
    return () => { unwatch(); if (typeof unflush === 'function') unflush(); officeActs.close(); };
  }, [userId, art, all, put]);
  // 동료들의 것
  useEffect(() => {
    if (!userId || !allowed || !read) return undefined;
    officeActsPeers.attach({ seen: (ids) => seen?.(ids, userId) ?? Promise.resolve({}), read: (ask) => read(ask, userId) });
    return () => officeActsPeers.attach(null);
  }, [userId, allowed, read, seen]);
  // '내 캐릭터' 창을 열거나 사무실이 다시 보이면 읽고(다른 PC 에서 고친 것), 닫거나 가려지면 고친 것을 올린다. 처음 그린 때에는 아무것도 하지 않는다.
  const was = useRef({ charOpen, shown });
  useEffect(() => {
    const { current } = was, opened = charOpen && !current.charOpen, back = shown && !current.shown;
    if (current.charOpen === charOpen && current.shown === shown) return;
    was.current = { charOpen, shown };
    if (back) officeActsPeers.refresh();
    if (opened || (back && Date.now() - readAt.current > PUSH_MS)) { readAt.current = Date.now(); void sync.current?.pull(); }
    else if (!opened && !back) void sync.current?.push();
  }, [charOpen, shown]);
}

/** 지금 액팅이 어디에 저장되는지(화면 글 — domain/officeActsSync.ts 의 officeActsLine). */
export function useOfficeActsView(): OfficeActsView {
  return useSyncExternalStore(officeActsBoard.subscribe, officeActsBoard.get);
}
