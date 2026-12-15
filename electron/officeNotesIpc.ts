/**
 * 사무실 공지 게시판 IPC(사무실 대시보드 PR 1-6) — 팀 할 일(threadTodoIpc.ts)과 같은 모양.
 * 화면은 메모지의 내용·자리·id 만 보내고, 누구인지는 메인의 세션에서 정한다(actor id 를 받지 않는다).
 * 권한 판정(붙인 사람·관리자)은 서버 래퍼만 한다 — 세션의 role 은 받지도 쓰지도 않는다.
 */
import { ipcMain } from 'electron';
import { OFFICE_NOTES_RESPONSE_DISCARDED } from '../src/shared/officeNotes';
import {
  addOfficeNote, listOfficeNotes, moveOfficeNote, removeOfficeNote, resizeOfficeNote, setOfficeNotePinned, updateOfficeNote,
  type OfficeNotesStore,
} from './officeNotesStore';

interface SessionOrigin { userId: string; epoch: number }
interface OfficeNotesIpcDependencies {
  getSessionOriginOrThrow(): SessionOrigin;
  onChanged(): void;
  /** 테스트가 Electron 과 DB 없이 돌 수 있게 넣는 자리. */
  ipc?: { handle(channel: string, handler: (_event: unknown, ...args: unknown[]) => Promise<unknown>): void };
  store?: OfficeNotesStore;
}
const SESSION_REQUIRED = '로그인 세션이 필요합니다. 다시 로그인해 주세요.';

export function registerOfficeNotesIpc(deps: OfficeNotesIpcDependencies): void {
  const ipc = deps.ipc ?? ipcMain;
  const store = deps.store ?? {
    list: listOfficeNotes, add: addOfficeNote, update: updateOfficeNote, move: moveOfficeNote, setPinned: setOfficeNotePinned, remove: removeOfficeNote, resize: resizeOfficeNote,
  };
  // 세션이 없을 때 메인의 원래 문구가 게시판에 새지 않게 맞춘다.
  function originOrThrow(): SessionOrigin {
    try {
      const origin = deps.getSessionOriginOrThrow();
      return { userId: origin.userId, epoch: origin.epoch };
    } catch {
      throw new Error(SESSION_REQUIRED);
    }
  }
  function current(origin: SessionOrigin) {
    let now: SessionOrigin;
    // 저장한 뒤 세션이 사라진 경우(로그아웃)도 '버림'이다 — 서버에는 저장됐으므로 실패로 보이면 안 된다.
    try { now = originOrThrow(); } catch { throw new Error(OFFICE_NOTES_RESPONSE_DISCARDED); }
    if (origin.userId !== now.userId || origin.epoch !== now.epoch) throw new Error(OFFICE_NOTES_RESPONSE_DISCARDED);
  }
  function checkRequestEpoch(requestEpoch: unknown, origin: SessionOrigin) {
    if (!Number.isSafeInteger(requestEpoch) || requestEpoch !== origin.epoch) throw new Error('로그인 세션이 변경되었습니다. 화면을 다시 열어 주세요.');
  }
  // 저장된 변경은 요청한 세션이 바뀌었어도 다른 창이 다시 읽어야 한다 → onChanged 를 current 검사보다 먼저.
  function notify() {
    try { deps.onChanged(); } catch (error) { console.warn('[office-notes] 변경 알림 실패:', error); }
  }
  ipc.handle('office-notes:list', async (_event, requestEpoch) => {
    const origin = originOrThrow();
    checkRequestEpoch(requestEpoch, origin);
    const result = await store.list(origin.userId);
    current(origin);
    return result;
  });
  ipc.handle('office-notes:add', async (_event, id, draft, x, y, requestEpoch) => {
    const origin = originOrThrow();
    checkRequestEpoch(requestEpoch, origin);
    const result = await store.add(origin.userId, id, draft, x, y);
    notify();
    current(origin);
    return result;
  });
  ipc.handle('office-notes:update', async (_event, id, expectedVersion, draft, requestEpoch) => {
    const origin = originOrThrow();
    checkRequestEpoch(requestEpoch, origin);
    const result = await store.update(origin.userId, id, expectedVersion, draft);
    notify();
    current(origin);
    return result;
  });
  ipc.handle('office-notes:move', async (_event, id, x, y, requestEpoch) => {
    const origin = originOrThrow();
    checkRequestEpoch(requestEpoch, origin);
    const result = await store.move(origin.userId, id, x, y);
    notify();
    current(origin);
    return result;
  });
  ipc.handle('office-notes:set-pinned', async (_event, id, pinned, requestEpoch) => {
    const origin = originOrThrow();
    checkRequestEpoch(requestEpoch, origin);
    const result = await store.setPinned(origin.userId, id, pinned);
    notify();
    current(origin);
    return result;
  });
  ipc.handle('office-notes:resize', async (_event, id, size, requestEpoch) => {
    const origin = originOrThrow();
    checkRequestEpoch(requestEpoch, origin);
    const result = await store.resize(origin.userId, id, size);
    notify();
    current(origin);
    return result;
  });
  ipc.handle('office-notes:delete', async (_event, id, requestEpoch) => {
    const origin = originOrThrow();
    checkRequestEpoch(requestEpoch, origin);
    const result = await store.remove(origin.userId, id);
    notify();
    current(origin);
    return result;
  });
}
