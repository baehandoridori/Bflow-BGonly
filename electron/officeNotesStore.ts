/**
 * 메인 전용 — 사무실 공지 게시판의 메모지 저장소(사무실 대시보드 PR 1-6). 팀 할 일(threadTodoStore.ts)과 같은 세션 토큰 경계다.
 * RPC 는 actor id 가 아니라 서버(app_login)가 발급한 세션 토큰을 받는다. 토큰이 없으면 아무 요청도 보내지 않고,
 * 메인의 SessionManager 가 지금 로그인한 계정과 같을 때만 토큰을 내준다. 토큰은 여기서만 쓰이고 답에 실리지 않는다.
 * 입력 검사는 토큰을 꺼내기 전에 끝낸다(틀린 입력으로 세션 오류를 내지 않게).
 *
 * 서버에 아직 표와 함수가 없으면(적용 전) OFFICE_NOTES_NOT_READY 로 답한다. 화면은 그 글을 보고 '서버 적용 전'이라 보여 주며
 * 다시 부르지 않는다 — 여기에도 다시 부르는 반복은 없다.
 */
import { supabase } from './supabase';
import {
  OFFICE_NOTES_NOT_READY, OFFICE_NOTES_REFUSAL, isOfficeNoteColor, isOfficeNoteId, isOfficeNoteRow, officeNotePos, officeNoteSizeOf, officeNoteTextProblem,
  sanitizeOfficeNoteBody, sanitizeOfficeNoteTitle,
  type OfficeNoteRow,
} from '../src/shared/officeNotes';

type RpcError = { code?: string; message?: string };
export interface OfficeNotesRpcClient {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: RpcError | null }>;
}
export interface OfficeNotesSessionResolver {
  tokenFor(actorId: string): string;
}
const SESSION_REQUIRED = '로그인 세션이 필요합니다. 다시 로그인해 주세요.';
let sessionResolver: OfficeNotesSessionResolver = { tokenFor() { throw new Error(SESSION_REQUIRED); } };
/** main 이 SessionManager 를 이은 뒤 한 번 부른다. 테스트는 createOfficeNotesStore 에 직접 넣는다. */
export function setOfficeNotesSessionTokenResolver(resolver: OfficeNotesSessionResolver): void {
  sessionResolver = resolver;
}

function noteId(value: unknown): string {
  if (!isOfficeNoteId(value)) throw new Error(OFFICE_NOTES_REFUSAL.request);
  return value;
}
function noteText(input: unknown): { title: string; body: string; color: string } {
  const draft = (input && typeof input === 'object' ? input : {}) as { title?: unknown; body?: unknown; color?: unknown };
  if (!isOfficeNoteColor(draft.color)) throw new Error(OFFICE_NOTES_REFUSAL.request);
  const title = sanitizeOfficeNoteTitle(draft.title), body = sanitizeOfficeNoteBody(draft.body);
  const problem = officeNoteTextProblem(title, body);
  if (problem) throw new Error(problem);
  return { title, body, color: draft.color };
}
function notePos(value: unknown): number {
  // 0~1 밖의 값은 가장자리로 당긴다(끌다 놓은 자리가 조금 벗어난 것은 틀린 요청이 아니다). 숫자가 아니면 거절.
  const pos = officeNotePos(value);
  if (pos === null) throw new Error(OFFICE_NOTES_REFUSAL.request);
  return pos;
}

function missingMigration(error: RpcError): boolean {
  return ['42P01', 'PGRST205', '42883', 'PGRST202'].includes(error.code ?? '');
}
function fail(error: RpcError): never {
  if (missingMigration(error)) throw new Error(OFFICE_NOTES_NOT_READY);
  // SQLSTATE 를 남겨 부른 쪽이 세션 만료(42501)·충돌(PT409)을 가릴 수 있게 한다. 화면은 글로 알아본다.
  throw Object.assign(new Error(error.message || '공지 게시판에 저장하지 못했어요.'), { code: error.code });
}
function row(data: unknown): OfficeNoteRow {
  if (!isOfficeNoteRow(data)) throw new Error('공지 게시판 저장 결과가 올바르지 않습니다.');
  return data;
}

export function createOfficeNotesStore(
  client: OfficeNotesRpcClient,
  session: OfficeNotesSessionResolver = { tokenFor: (actorId) => sessionResolver.tokenFor(actorId) },
) {
  async function list(actorId: string): Promise<OfficeNoteRow[]> {
    const token = session.tokenFor(actorId);
    const { data, error } = await client.rpc('office_notes_session_list', { p_session_token: token });
    if (error) fail(error);
    return Array.isArray(data) ? data.filter(isOfficeNoteRow) : [];
  }
  async function add(actorId: string, id: unknown, draft: unknown, x: unknown, y: unknown): Promise<OfficeNoteRow> {
    const note = noteId(id), text = noteText(draft), px = notePos(x), py = notePos(y);
    const token = session.tokenFor(actorId);
    const { data, error } = await client.rpc('office_notes_session_add', {
      p_session_token: token, p_id: note, p_title: text.title, p_body: text.body, p_color: text.color, p_x: px, p_y: py,
    });
    if (error) fail(error);
    return row(data);
  }
  async function update(actorId: string, id: unknown, expectedVersion: unknown, draft: unknown): Promise<OfficeNoteRow> {
    const note = noteId(id), text = noteText(draft);
    if (!Number.isSafeInteger(expectedVersion) || (expectedVersion as number) < 1) throw new Error(OFFICE_NOTES_REFUSAL.request);
    const token = session.tokenFor(actorId);
    const { data, error } = await client.rpc('office_notes_session_update', {
      p_session_token: token, p_id: note, p_expected_version: expectedVersion, p_title: text.title, p_body: text.body, p_color: text.color,
    });
    if (error) fail(error);
    return row(data);
  }
  async function move(actorId: string, id: unknown, x: unknown, y: unknown): Promise<OfficeNoteRow> {
    const note = noteId(id), px = notePos(x), py = notePos(y);
    const token = session.tokenFor(actorId);
    const { data, error } = await client.rpc('office_notes_session_move', { p_session_token: token, p_id: note, p_x: px, p_y: py });
    if (error) fail(error);
    return row(data);
  }
  async function setPinned(actorId: string, id: unknown, pinned: unknown): Promise<OfficeNoteRow> {
    const note = noteId(id);
    const token = session.tokenFor(actorId);
    const { data, error } = await client.rpc('office_notes_session_set_pinned', { p_session_token: token, p_id: note, p_pinned: pinned === true });
    if (error) fail(error);
    return row(data);
  }
  /** 크기(0.6~2, v1.163.0). 붙인 사람만 — 서버가 정한다. */
  async function resize(actorId: string, id: unknown, size: unknown): Promise<OfficeNoteRow> {
    const note = noteId(id), scale = officeNoteSizeOf(size);
    if (scale === null) throw new Error(OFFICE_NOTES_REFUSAL.request);
    const token = session.tokenFor(actorId);
    const { data, error } = await client.rpc('office_notes_session_resize', { p_session_token: token, p_id: note, p_size: scale });
    // 크기 함수만 아직 없는 서버: 게시판 전체를 '적용 전'으로 돌리지 않는다(메모는 그대로 쓴다).
    if (error && missingMigration(error)) throw new Error(OFFICE_NOTES_REFUSAL.resizeLater);
    if (error) fail(error);
    return row(data);
  }
  async function remove(actorId: string, id: unknown): Promise<{ ok: boolean; deleted: boolean }> {
    const note = noteId(id);
    const token = session.tokenFor(actorId);
    const { data, error } = await client.rpc('office_notes_session_delete', { p_session_token: token, p_id: note });
    if (error) fail(error);
    return { ok: true, deleted: (data as { deleted?: unknown } | null)?.deleted === true };
  }
  return { list, add, update, move, setPinned, remove, resize };
}
export type OfficeNotesStore = ReturnType<typeof createOfficeNotesStore>;

const persistence = createOfficeNotesStore(supabase);
export const listOfficeNotes = persistence.list;
export const addOfficeNote = persistence.add;
export const updateOfficeNote = persistence.update;
export const moveOfficeNote = persistence.move;
export const setOfficeNotePinned = persistence.setPinned;
export const removeOfficeNote = persistence.remove;
export const resizeOfficeNote = persistence.resize;
