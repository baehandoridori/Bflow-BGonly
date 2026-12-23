/**
 * 미리보기용 가짜 — 메인이 계정별 파일에 쓰는 사무실 배치(electron/officeLayoutStore.ts)를, 계정마다 브라우저 저장소의 값 하나로 흉내 낸다.
 * 같은 규칙을 지킨다: 저장하기 전에 모양을 검사하고, 읽을 때 모양이 틀리면 없는 것으로 본다(틀린 값은 옆 이름으로 옮겨 둔다).
 * 내 캐릭터 그림과 직접 그린 그림(office-art.<계정>.json)도 같은 방식으로 값 하나를 더 둔다.
 * 진짜 앱은 이 파일을 쓰지 않는다(브라우저 저장소에 배치를 두지 않는다).
 */
import {
  OFFICE_SNAPSHOT_LIST_LIMIT, isOfficeBoardNumber, officeSnapshotFileName, officeSnapshotOrder, officeSnapshotProblem, officeWhiteboardDataProblem,
  parseOfficeSnapshotName,
} from '../shared/officeBoards.ts';
import type { OfficeSnapshotInfo } from '../shared/officeBoards.ts';
import { isOfficeActsPiece, officeActsFileProblem } from '../shared/officeActs.ts';
import { officeSavedArtProblem, parseOfficeSavedArt } from '../shared/officeArt.ts';
import type { OfficeSavedArt } from '../shared/officeArt.ts';
import { officeSavedLayoutProblem, parseOfficeSavedLayout } from '../shared/officeLayout.ts';
import type { OfficeSavedLayout } from '../shared/officeLayout.ts';
import {
  OFFICE_NOTE_SIZE, OFFICE_NOTES_MAX, OFFICE_NOTES_REFUSAL, canDeleteOfficeNote, canMoveOfficeNote, canPinOfficeNote, isOfficeNoteColor, isOfficeNoteId, isOfficeNoteRow,
  officeNotePos, officeNoteTextProblem, sanitizeOfficeNoteBody, sanitizeOfficeNoteTitle,
} from '../shared/officeNotes.ts';
import type { OfficeNoteRow } from '../shared/officeNotes.ts';
import { createUuid } from '../utils/createUuid.ts';

export const OFFICE_PREVIEW_KEY = 'bflow:preview:office-layout:';
export const OFFICE_ART_PREVIEW_KEY = 'bflow:preview:office-art:';

type PreviewStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const keyOf = (userId: string) => OFFICE_PREVIEW_KEY + encodeURIComponent(userId);

/** 저장해 둔 배치. 없거나 모양이 틀리면 null. */
export function readPreviewOfficeLayout(storage: PreviewStorage, userId: string): OfficeSavedLayout | null {
  const key = keyOf(userId), text = storage.getItem(key);
  if (text === null) return null;
  let saved: OfficeSavedLayout | null = null;
  try { saved = parseOfficeSavedLayout(JSON.parse(text)); } catch { /* 깨진 글 */ }
  if (saved) return saved;
  storage.setItem(`${key}.broken`, text);
  storage.removeItem(key);
  return null;
}

/** 배치를 저장한다. 모양이 틀리면 던지고 아무것도 쓰지 않는다. */
export function writePreviewOfficeLayout(storage: PreviewStorage, userId: string, value: unknown): void {
  const problem = officeSavedLayoutProblem(value);
  if (problem) throw new Error(problem);
  storage.setItem(keyOf(userId), JSON.stringify(parseOfficeSavedLayout(value)));
}

const artKeyOf = (userId: string) => OFFICE_ART_PREVIEW_KEY + encodeURIComponent(userId);

/** 저장해 둔 그림. 없거나 모양이 틀리면 null(틀린 값은 옆 이름으로 옮겨 둔다). */
export function readPreviewOfficeArt(storage: PreviewStorage, userId: string): OfficeSavedArt | null {
  const key = artKeyOf(userId), text = storage.getItem(key);
  if (text === null) return null;
  let saved: OfficeSavedArt | null = null;
  try { saved = parseOfficeSavedArt(JSON.parse(text)); } catch { /* 깨진 글 */ }
  if (saved) return saved;
  storage.setItem(`${key}.broken`, text);
  storage.removeItem(key);
  return null;
}

/** 그림을 저장한다. 모양이 틀리면 던지고 아무것도 쓰지 않는다. */
export function writePreviewOfficeArt(storage: PreviewStorage, userId: string, value: unknown): void {
  const problem = officeSavedArtProblem(value);
  if (problem) throw new Error(problem);
  storage.setItem(artKeyOf(userId), JSON.stringify(parseOfficeSavedArt(value)));
}

// ─── 내 캐릭터의 액팅(electron/officeActsFiles.ts 의 흉내): 조각마다 값 하나 ───
export const OFFICE_ACTS_PREVIEW_KEY = 'bflow:preview:office-acts:';
const actsHeadOf = (userId: string) => OFFICE_ACTS_PREVIEW_KEY + encodeURIComponent(userId) + ':';
export function readPreviewOfficeActs(storage: PreviewStorage & Pick<Storage, 'key' | 'length'>, userId: string): Record<string, string> {
  const head = actsHeadOf(userId), texts: Record<string, string> = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i), piece = key?.startsWith(head) ? key.slice(head.length) : '';
    if (isOfficeActsPiece(piece)) texts[piece] = storage.getItem(key!) ?? '';
  }
  return texts;
}
export function writePreviewOfficeActs(storage: PreviewStorage, userId: string, piece: string, text: string | null): void {
  const problem = text === null && isOfficeActsPiece(piece) ? null : officeActsFileProblem(piece, text);
  if (problem) throw new Error(problem);
  if (text === null) storage.removeItem(actsHeadOf(userId) + piece); else storage.setItem(actsHeadOf(userId) + piece, text);
}

// ─── 벽의 화이트보드(electron/officeBoardFiles.ts 의 흉내) ───
// 공유 폴더의 번호별 파일을 번호마다 값 하나로 둔다(계정과 무관 — 공유 폴더가 그렇다). 보관함의 PNG 는 크기가 커서 저장소에 넣지 않고
// 이 탭의 기억에만 둔다. 규칙(번호·모양 검사·이름·순서)은 진짜와 같은 것을 쓴다.

export const OFFICE_BOARD_PREVIEW_KEY = 'bflow:preview:office-board:';

/** 그 번호의 보드에 저장해 둔 것. 없으면 null. 깨진 글이면 던진다(진짜와 같다 — 빈 보드로 덮어쓰지 않게). */
export function readPreviewOfficeBoard(storage: PreviewStorage, board: unknown): unknown | null {
  if (!isOfficeBoardNumber(board)) throw new Error('보드 번호가 올바르지 않아요.');
  const text = storage.getItem(OFFICE_BOARD_PREVIEW_KEY + board);
  return text === null ? null : JSON.parse(text) as unknown;
}

export function writePreviewOfficeBoard(storage: PreviewStorage, board: unknown, data: unknown): void {
  if (!isOfficeBoardNumber(board)) throw new Error('보드 번호가 올바르지 않아요.');
  const problem = officeWhiteboardDataProblem(data);
  if (problem) throw new Error(problem);
  storage.setItem(OFFICE_BOARD_PREVIEW_KEY + board, JSON.stringify(data));
}

const previewSnapshots = new Map<string, Uint8Array>();

export function savePreviewOfficeSnapshot(board: unknown, png: unknown, when: Date): OfficeSnapshotInfo {
  if (!isOfficeBoardNumber(board)) throw new Error('보드 번호가 올바르지 않아요.');
  const problem = officeSnapshotProblem(png);
  if (problem) throw new Error(problem);
  for (let serial = 1; serial <= 99; serial++) {
    const name = officeSnapshotFileName(board, when, serial), info = parseOfficeSnapshotName(name);
    if (previewSnapshots.has(name) || !info) continue;
    previewSnapshots.set(name, (png as Uint8Array).slice());
    return info;
  }
  throw new Error('같은 시각에 저장한 그림이 너무 많아요. 잠시 뒤에 다시 눌러 주세요.');
}

export function listPreviewOfficeSnapshots(): OfficeSnapshotInfo[] {
  const found: OfficeSnapshotInfo[] = [];
  for (const name of previewSnapshots.keys()) { const info = parseOfficeSnapshotName(name); if (info) found.push(info); }
  return found.sort(officeSnapshotOrder).slice(0, OFFICE_SNAPSHOT_LIST_LIMIT);
}

export function readPreviewOfficeSnapshot(name: unknown): Uint8Array {
  const bytes = typeof name === 'string' ? previewSnapshots.get(name) : undefined;
  if (!bytes) throw new Error('보관함에 없는 그림이에요.');
  return bytes.slice();
}

/** 시험용: 이 탭이 기억하는 보관함을 비운다. */
export function clearPreviewOfficeSnapshots(): void {
  previewSnapshots.clear();
}

// ─── 공지 게시판의 메모지(서버의 office_notes 와 office_notes_session_* 의 흉내) ───
// 진짜는 서버 표에 두고 팀 전체가 같이 본다. 미리보기도 같은 동작을 볼 수 있게(서버에 적용하기 전에도)
// - localStorage 값 하나에 둔다(새로 고쳐도 남는다. 쓸 수 없는 환경이면 이 창의 기억으로 대신한다).
// - 쓰기는 navigator.locks 로 창끼리 줄을 세운다(없으면 이 창 안에서만 차례로).
// - 바뀌면 이 창의 구독자와, BroadcastChannel 로 다른 탭·창에 내용 없는 신호만 한 번씩 보낸다(브라우저 창 둘로 두 사람을 흉내 낸다).
// 규칙과 문구는 서버 래퍼(DEVLOG/migrations/2026-12-11-office-notes.sql)와 같다: 다듬기·길이·색, 같은 id 는 한 장만,
// 고치기는 붙인 사람(버전이 다르면 충돌), 옮기기는 누구나(고정된 메모는 관리자), 고정은 관리자, 지우기는 붙인 사람과 관리자.

export const OFFICE_NOTES_PREVIEW_KEY = 'bflow:preview:office-notes:v1';
export const OFFICE_NOTES_PREVIEW_LOCK = 'bflow:preview:office-notes';
export const OFFICE_NOTES_PREVIEW_CHANNEL = 'bflow:preview:office-notes:changed';

export interface OfficeNotesPreviewActor { id: string; name: string; role?: string }
export interface OfficeNotesPreviewStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
export interface OfficeNotesPreviewLocks { request<T>(name: string, callback: () => Promise<T>): Promise<T> }
export interface OfficeNotesPreviewChannel {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
  close(): void;
}
export interface OfficeNotesPreviewOptions {
  storage?: OfficeNotesPreviewStorage | null;
  locks?: OfficeNotesPreviewLocks | null;
  openChannel?: (() => OfficeNotesPreviewChannel | null) | null;
  now?: () => string;
  newId?: () => string;
}

function defaultNotesStorage(): OfficeNotesPreviewStorage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch { /* 저장소에 닿을 수 없는 환경 */ }
  return null;
}
function defaultNotesLocks(): OfficeNotesPreviewLocks | null {
  return typeof navigator !== 'undefined' && navigator.locks ? navigator.locks : null;
}
function defaultNotesChannel(): OfficeNotesPreviewChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  try { return new BroadcastChannel(OFFICE_NOTES_PREVIEW_CHANNEL) as unknown as OfficeNotesPreviewChannel; } catch { return null; }
}

export function createOfficeNotesPreviewStore(options: OfficeNotesPreviewOptions = {}) {
  const storage = options.storage === undefined ? defaultNotesStorage() : options.storage;
  const locks = options.locks === undefined ? defaultNotesLocks() : options.locks;
  const openChannel = options.openChannel === undefined ? defaultNotesChannel : options.openChannel;
  const now = options.now ?? (() => new Date().toISOString());
  const newId = options.newId ?? (() => createUuid());
  const sourceId = newId(); // 이 창이 보낸 신호를 되받았을 때 두 번 알리지 않기 위한 표시
  let memoryRows: OfficeNoteRow[] = [];
  // 저장소를 못 쓰게 되면(읽기·쓰기 예외) 그 뒤로는 이 창의 기억만 기준으로 삼는다 — 읽기만 되는 저장소의 옛 값이 방금 한 일을 되돌리지 않게.
  let memoryOnly = !storage;
  let localTail: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();

  function readRows(): OfficeNoteRow[] {
    if (memoryOnly || !storage) return memoryRows.map((row) => ({ ...row }));
    let raw: string | null = null;
    try { raw = storage.getItem(OFFICE_NOTES_PREVIEW_KEY); } catch { memoryOnly = true; return memoryRows.map((row) => ({ ...row })); }
    let rows: OfficeNoteRow[] = [];
    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw);
        rows = Array.isArray(parsed) ? parsed.filter(isOfficeNoteRow).map((row) => ({ ...row })) : [];
      } catch {
        rows = []; // 깨진 미리보기 값은 빈 게시판으로 시작한다(다음 쓰기가 덮어쓴다)
      }
    }
    memoryRows = rows.map((row) => ({ ...row }));
    return rows;
  }
  function writeRows(rows: OfficeNoteRow[]): void {
    memoryRows = rows.map((row) => ({ ...row }));
    if (memoryOnly || !storage) return;
    try { storage.setItem(OFFICE_NOTES_PREVIEW_KEY, JSON.stringify(rows)); } catch { memoryOnly = true; /* 용량·권한 문제 — 이 뒤로는 이 창의 기억만 쓴다 */ }
  }
  function withLock<T>(run: () => T): Promise<T> {
    if (locks) return locks.request(OFFICE_NOTES_PREVIEW_LOCK, async () => run());
    const next = localTail.then(run, run);
    localTail = next.then(() => undefined, () => undefined);
    return next;
  }
  function notifyChanged(): void {
    for (const listener of [...listeners]) {
      try { listener(); } catch { /* 화면의 오류가 끝난 쓰기를 되돌리지 않는다 */ }
    }
    const channel = openChannel?.();
    if (!channel) return;
    try { channel.postMessage({ source: sourceId }); } catch { /* 다음에 읽을 때 저장된 값을 본다 */ } finally { channel.close(); }
  }
  function textOf(draft: unknown): { title: string; body: string; color: string } {
    const input = (draft && typeof draft === 'object' ? draft : {}) as { title?: unknown; body?: unknown; color?: unknown };
    if (!isOfficeNoteColor(input.color)) throw new Error(OFFICE_NOTES_REFUSAL.request);
    const title = sanitizeOfficeNoteTitle(input.title), body = sanitizeOfficeNoteBody(input.body);
    const problem = officeNoteTextProblem(title, body);
    if (problem) throw new Error(problem);
    return { title, body, color: input.color };
  }
  function posOf(value: unknown): number {
    const pos = officeNotePos(value);
    if (pos === null) throw new Error(OFFICE_NOTES_REFUSAL.request);
    return pos;
  }
  const byCreated = (a: OfficeNoteRow, b: OfficeNoteRow) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);

  return {
    async list(): Promise<OfficeNoteRow[]> {
      return readRows().sort(byCreated);
    },
    async add(actor: OfficeNotesPreviewActor, id: unknown, draft: unknown, x: unknown, y: unknown): Promise<OfficeNoteRow> {
      if (!isOfficeNoteId(id)) throw new Error(OFFICE_NOTES_REFUSAL.request);
      const text = textOf(draft), px = posOf(x), py = posOf(y);
      let created = false;
      const row = await withLock(() => {
        const rows = readRows();
        const existing = rows.find((candidate) => candidate.id === id);
        if (existing) {
          if (existing.created_by === actor.id) return existing;
          throw new Error(OFFICE_NOTES_REFUSAL.taken);
        }
        if (rows.length >= OFFICE_NOTES_MAX) throw new Error(OFFICE_NOTES_REFUSAL.full);
        const at = now();
        const made: OfficeNoteRow = {
          id, title: text.title, body: text.body, color: text.color, pos_x: px, pos_y: py, pinned: false,
          created_by: actor.id, created_by_name: actor.name, created_at: at, updated_at: at, version: 1,
        };
        writeRows([...rows, made]);
        created = true;
        return made;
      });
      if (created) notifyChanged();
      return { ...row };
    },
    async update(actor: OfficeNotesPreviewActor, id: unknown, expectedVersion: unknown, draft: unknown): Promise<OfficeNoteRow> {
      if (!isOfficeNoteId(id) || !Number.isSafeInteger(expectedVersion)) throw new Error(OFFICE_NOTES_REFUSAL.request);
      const text = textOf(draft);
      const row = await withLock(() => {
        const rows = readRows();
        const target = rows.find((candidate) => candidate.id === id);
        if (!target) throw new Error(OFFICE_NOTES_REFUSAL.gone);
        if (target.created_by !== actor.id) throw new Error(OFFICE_NOTES_REFUSAL.editOthers);
        if (target.version !== expectedVersion) throw new Error(OFFICE_NOTES_REFUSAL.conflict);
        target.title = text.title; target.body = text.body; target.color = text.color;
        target.version += 1; target.updated_at = now();
        writeRows(rows);
        return target;
      });
      notifyChanged();
      return { ...row };
    },
    async move(actor: OfficeNotesPreviewActor, id: unknown, x: unknown, y: unknown): Promise<OfficeNoteRow> {
      if (!isOfficeNoteId(id)) throw new Error(OFFICE_NOTES_REFUSAL.request);
      const px = posOf(x), py = posOf(y);
      const row = await withLock(() => {
        const rows = readRows();
        const target = rows.find((candidate) => candidate.id === id);
        if (!target) throw new Error(OFFICE_NOTES_REFUSAL.gone);
        if (!canMoveOfficeNote(target, actor)) throw new Error(OFFICE_NOTES_REFUSAL.movePinned);
        target.pos_x = px; target.pos_y = py; target.updated_at = now();
        writeRows(rows);
        return target;
      });
      notifyChanged();
      return { ...row };
    },
    /** 크기(서버의 office_notes_session_resize): 붙인 사람만, 버전은 그대로, 같은 크기면 쓰지 않는다. */
    async resize(actor: OfficeNotesPreviewActor, id: unknown, size: unknown): Promise<OfficeNoteRow> {
      // 서버처럼 소수 둘째 자리로 맞춰 적는다.
      const scale = typeof size === 'number' && Number.isFinite(size) && size >= OFFICE_NOTE_SIZE.min && size <= OFFICE_NOTE_SIZE.max ? Math.round(size * 100) / 100 : null;
      if (!isOfficeNoteId(id) || scale === null) throw new Error(OFFICE_NOTES_REFUSAL.request);
      let changed = false;
      const row = await withLock(() => {
        const rows = readRows();
        const target = rows.find((candidate) => candidate.id === id);
        if (!target) throw new Error(OFFICE_NOTES_REFUSAL.gone);
        if (target.created_by !== actor.id) throw new Error(OFFICE_NOTES_REFUSAL.resizeOthers);
        if (target.size !== scale) { target.size = scale; target.updated_at = now(); writeRows(rows); changed = true; }
        return target;
      });
      if (changed) notifyChanged();
      return { ...row };
    },
    async setPinned(actor: OfficeNotesPreviewActor, id: unknown, pinned: unknown): Promise<OfficeNoteRow> {
      if (!isOfficeNoteId(id) || typeof pinned !== 'boolean') throw new Error(OFFICE_NOTES_REFUSAL.request);
      if (!canPinOfficeNote(actor)) throw new Error(OFFICE_NOTES_REFUSAL.pinAdmin);
      const row = await withLock(() => {
        const rows = readRows();
        const target = rows.find((candidate) => candidate.id === id);
        if (!target) throw new Error(OFFICE_NOTES_REFUSAL.gone);
        target.pinned = pinned; target.updated_at = now();
        writeRows(rows);
        return target;
      });
      notifyChanged();
      return { ...row };
    },
    async remove(actor: OfficeNotesPreviewActor, id: unknown): Promise<{ ok: boolean; deleted: boolean }> {
      if (!isOfficeNoteId(id)) throw new Error(OFFICE_NOTES_REFUSAL.request);
      const deleted = await withLock(() => {
        const rows = readRows();
        const index = rows.findIndex((candidate) => candidate.id === id);
        if (index < 0) return false;
        if (!canDeleteOfficeNote(rows[index], actor)) throw new Error(OFFICE_NOTES_REFUSAL.deleteOthers);
        writeRows(rows.filter((_, i) => i !== index));
        return true;
      });
      if (deleted) notifyChanged();
      return { ok: true, deleted };
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      const channel = openChannel?.() ?? null;
      channel?.addEventListener('message', (event) => {
        const source = (event.data as { source?: unknown } | null)?.source;
        if (source === sourceId) return;
        try { listener(); } catch { /* 넘어간다 */ }
      });
      return () => { listeners.delete(listener); channel?.close(); };
    },
  };
}
export type OfficeNotesPreviewStore = ReturnType<typeof createOfficeNotesPreviewStore>;
