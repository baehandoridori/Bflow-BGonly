/**
 * 사무실 공지 게시판(PR 1-6): 같이 쓰는 규칙(src/shared/officeNotes.ts)과, 마이그레이션 파일의 글자 모양, 그리고 배선(메인·preload·타입·실시간·미리보기).
 * 줄 경계는 \s* 만 쓴다(작업 트리가 CRLF).
 * 실제 SQL 실행은 tests/officeNotesDatabase.test.ts(BFLOW_PGLITE_MODULE 이 있을 때)가 한다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  OFFICE_NOTE_BODY_MAX, OFFICE_NOTE_COLORS, OFFICE_NOTE_PAPER, OFFICE_NOTE_TITLE_MAX, OFFICE_NOTES_MAX, OFFICE_NOTES_REFUSAL,
  canDeleteOfficeNote, canEditOfficeNote, canMoveOfficeNote, canPinOfficeNote, isOfficeNoteId, isOfficeNoteRow, officeNoteCharCount, officeNoteOrder,
  officeNotePaper, officeNotePos, officeNoteTextProblem, officeNotesFreshCount, officeNotesLatest, sanitizeOfficeNoteBody, sanitizeOfficeNoteTitle,
} from '../src/shared/officeNotes.ts';
import type { OfficeNoteRow } from '../src/shared/officeNotes.ts';

const read = (path: string) => readFileSync(path, 'utf8');
const MIGRATION = 'DEVLOG/migrations/2026-12-11-office-notes.sql';
const migration = read(MIGRATION).replace(/\r\n/g, '\n');
/** SQL 주석을 뺀 본문(머리말의 되돌리기 안내에는 DROP 이 적혀 있다). */
const sql = migration.replace(/--[^\n]*/g, '');
const smoke = read('DEVLOG/verification/2026-12-11-office-notes-smoke.sql');

const ID = '11111111-2222-4333-8444-555555555555';
const note = (over: Partial<OfficeNoteRow> = {}): OfficeNoteRow => ({
  id: ID, title: '회식', body: '금요일 7시', color: 'yellow', pos_x: 0.5, pos_y: 0.5, pinned: false,
  created_by: 'alice', created_by_name: '앨리스', created_at: '2026-12-11T01:00:00+00:00', updated_at: '2026-12-11T01:00:00+00:00', version: 1, ...over,
});

const WRAPPERS: Record<string, string> = {
  office_notes_session_list: 'TEXT',
  office_notes_session_add: 'TEXT, UUID, TEXT, TEXT, TEXT, REAL, REAL',
  office_notes_session_update: 'TEXT, UUID, INTEGER, TEXT, TEXT, TEXT',
  office_notes_session_move: 'TEXT, UUID, REAL, REAL',
  office_notes_session_set_pinned: 'TEXT, UUID, BOOLEAN',
  office_notes_session_delete: 'TEXT, UUID',
};

function functionBody(name: string): string {
  const match = sql.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?END \\$\\$;`));
  assert.ok(match, `${name} 정의가 있어야 한다`);
  return match[0];
}

test('다듬기: 제목은 공백을 한 칸으로, 글은 줄바꿈을 맞추고 빈 줄은 하나까지 — 길이는 글자(코드 포인트)로 센다', () => {
  assert.equal(sanitizeOfficeNoteTitle('  금요일   회식 \n 안내 '), '금요일 회식 안내');
  assert.equal(sanitizeOfficeNoteTitle(42), '');
  assert.equal(sanitizeOfficeNoteBody('\r\n 첫 줄\r\n\r\n\r\n\r\n둘째 줄 \n\t'), '첫 줄\n\n둘째 줄');
  assert.equal(sanitizeOfficeNoteBody('가\r나'), '가\n나');
  assert.equal(sanitizeOfficeNoteBody(null), '');
  assert.equal(officeNoteCharCount('가😀b'), 3);
  assert.equal(officeNoteTextProblem('', ''), OFFICE_NOTES_REFUSAL.text);
  assert.equal(officeNoteTextProblem('제목만', ''), null);
  assert.equal(officeNoteTextProblem('', '글만'), null);
  assert.equal(officeNoteTextProblem('가'.repeat(OFFICE_NOTE_TITLE_MAX), '나'.repeat(OFFICE_NOTE_BODY_MAX)), null);
  assert.equal(officeNoteTextProblem('가'.repeat(OFFICE_NOTE_TITLE_MAX + 1), ''), OFFICE_NOTES_REFUSAL.text);
  assert.equal(officeNoteTextProblem('', '😀'.repeat(OFFICE_NOTE_BODY_MAX + 1)), OFFICE_NOTES_REFUSAL.text);
  // 이모지는 한 자로 센다(서버의 length 와 같다).
  assert.equal(officeNoteTextProblem('😀'.repeat(OFFICE_NOTE_TITLE_MAX), ''), null);
});

test('자리는 0~1 로 당기고 소수 넷째 자리까지만, 숫자가 아니면 거절', () => {
  assert.equal(officeNotePos(0.123456), 0.1235);
  assert.equal(officeNotePos(-3), 0);
  assert.equal(officeNotePos(1.2), 1);
  assert.equal(officeNotePos(Number.NaN), null);
  assert.equal(officeNotePos('0.5'), null);
  assert.equal(officeNotePos(Infinity), null);
});

test('줄의 모양: 서버가 준 그대로만 받는다(틀린 id·자리·버전은 버린다). 모르는 색은 노랑으로 그린다', () => {
  assert.equal(isOfficeNoteRow(note()), true);
  assert.equal(isOfficeNoteRow(note({ id: 'note-1' })), false);
  assert.equal(isOfficeNoteRow(note({ pos_x: 1.2 })), false);
  assert.equal(isOfficeNoteRow(note({ pos_y: Number.NaN })), false);
  assert.equal(isOfficeNoteRow(note({ version: 0 })), false);
  assert.equal(isOfficeNoteRow({ ...note(), pinned: 'yes' }), false);
  assert.equal(isOfficeNoteRow({ ...note(), created_by_name: null }), false);
  assert.equal(isOfficeNoteRow(null), false);
  assert.equal(isOfficeNoteRow(note({ color: 'black' })), true);
  assert.equal(officeNotePaper('black'), OFFICE_NOTE_PAPER.yellow);
  assert.equal(officeNotePaper('pink'), OFFICE_NOTE_PAPER.pink);
  assert.equal(isOfficeNoteId(ID), true);
  assert.equal(isOfficeNoteId('1'), false);
  for (const color of OFFICE_NOTE_COLORS) assert.match(OFFICE_NOTE_PAPER[color], /^#[0-9a-f]{6}$/);
});

test('단추를 보여 줄지: 고치기는 붙인 사람, 지우기는 붙인 사람과 관리자, 고정은 관리자, 옮기기는 누구나(고정된 것은 관리자)', () => {
  const alice = { id: 'alice', role: 'user' }, bob = { id: 'bob', role: 'user' }, admin = { id: 'root', role: 'admin' };
  assert.equal(canEditOfficeNote(note(), alice), true);
  assert.equal(canEditOfficeNote(note(), bob), false);
  assert.equal(canEditOfficeNote(note(), admin), false);
  assert.equal(canDeleteOfficeNote(note(), alice), true);
  assert.equal(canDeleteOfficeNote(note(), bob), false);
  assert.equal(canDeleteOfficeNote(note(), admin), true);
  assert.equal(canPinOfficeNote(alice), false);
  assert.equal(canPinOfficeNote(admin), true);
  assert.equal(canPinOfficeNote(null), false);
  assert.equal(canMoveOfficeNote(note(), bob), true);
  assert.equal(canMoveOfficeNote(note({ pinned: true }), bob), false);
  assert.equal(canMoveOfficeNote(note({ pinned: true }), alice), false);
  assert.equal(canMoveOfficeNote(note({ pinned: true }), admin), true);
  assert.equal(canMoveOfficeNote(note(), null), false);
});

test('그리는 순서와 새 메모: 먼저 붙인 것이 아래 · 고정이 맨 위 · 남이 내가 본 뒤에 붙인 것만 새 메모', () => {
  const a = note({ id: ID.replace(/^1/, 'a'), created_at: '2026-12-11T01:00:00+00:00' });
  const b = note({ id: ID.replace(/^1/, 'b'), created_at: '2026-12-11T02:00:00.5+00:00', created_by: 'bob' });
  const c = note({ id: ID.replace(/^1/, 'c'), created_at: '2026-12-11T00:30:00+00:00', pinned: true, created_by: 'bob' });
  assert.deepEqual([b, c, a].sort(officeNoteOrder).map((row) => row.id[0]), ['a', 'b', 'c']);
  // '여기까지 봤다'는 남이 붙인 메모의 시각만으로 정한다(내 메모의 시각은 답이 오기 전에는 이 PC 의 시계다).
  assert.equal(officeNotesLatest([a, b, c], 'alice'), b.created_at);
  assert.equal(officeNotesLatest([a, b, c], 'bob'), a.created_at);
  const mineJustAdded = note({ id: ID.replace(/^1/, 'd'), created_at: '2026-12-11T09:00:00.000Z', created_by: 'alice' });
  assert.equal(officeNotesLatest([a, b, c, mineJustAdded], 'alice'), b.created_at, '시계가 빠른 PC 에서 방금 붙인 내 메모가 본 시각을 밀어 올리지 않는다');
  assert.equal(officeNotesFreshCount([a, b, c, mineJustAdded, note({ id: ID.replace(/^1/, 'e'), created_at: '2026-12-11T03:00:00+00:00', created_by: 'bob' })], officeNotesLatest([a, b, c, mineJustAdded], 'alice'), 'alice'), 1);
  assert.equal(officeNotesLatest([a], 'alice'), null);
  assert.equal(officeNotesLatest([], 'alice'), null);
  // 본 적이 없으면 남의 메모 전부.
  assert.equal(officeNotesFreshCount([a, b, c], null, 'alice'), 2);
  // 서버 시각의 표기(+00:00)와 화면이 적어 둔 표기(Z)가 달라도 시각으로 견준다.
  assert.equal(officeNotesFreshCount([a, b, c], '2026-12-11T01:30:00.000Z', 'alice'), 1);
  assert.equal(officeNotesFreshCount([a, b, c], b.created_at, 'alice'), 0);
  // 내가 붙인 것은 새 메모가 아니다.
  assert.equal(officeNotesFreshCount([a, b, c], null, 'bob'), 1);
});

test('마이그레이션: 표는 anon 직접 권한 없음(정책 0 · 권한 회수), 래퍼 여섯만 세션 토큰으로 연다', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.office_notes \(/);
  assert.match(sql, /ALTER TABLE public\.office_notes ENABLE ROW LEVEL SECURITY;/);
  assert.doesNotMatch(sql, /CREATE POLICY/i);
  assert.match(sql, /REVOKE ALL PRIVILEGES ON TABLE public\.office_notes FROM PUBLIC;/);
  assert.match(sql, /REVOKE ALL PRIVILEGES ON TABLE public\.office_notes FROM %I/);
  assert.doesNotMatch(sql, /p_actor_id|p_user_id/);
  assert.doesNotMatch(sql, /REFERENCES/i);
  for (const [name, args] of Object.entries(WRAPPERS)) {
    const body = functionBody(name);
    assert.match(body, /SECURITY DEFINER SET search_path = public, pg_temp/, name);
    assert.match(body, /v_user := public\.app_session_user_id\(p_session_token\);/, name);
    assert.match(body, /SELECT u\.name, u\.role INTO v_name, v_role FROM public\.users u WHERE u\.id = v_user;/, name);
    assert.match(body, /IF NOT FOUND THEN RAISE EXCEPTION '로그인 세션이 만료되었습니다\. 다시 로그인해 주세요\.' USING ERRCODE = '42501'; END IF;/, name);
    assert.doesNotMatch(body, /select\s+\*[\s\S]{0,60}from\s+public\.users/i, name);
    // 권한: PUBLIC 에서 거두고 세 역할에만 EXECUTE.
    assert.equal(sql.split(`public.${name}(${args})`).length - 1 >= 3, true, `${name} 의 COMMENT · REVOKE · GRANT`);
  }
  assert.match(sql, /REVOKE ALL PRIVILEGES ON FUNCTION\s+public\.office_notes_session_list\(TEXT\),/);
  assert.match(sql, /FOREACH role_name IN ARRAY ARRAY\['anon','authenticated','service_role'\] LOOP[\s\S]*?GRANT EXECUTE ON FUNCTION\s+public\.office_notes_session_list\(TEXT\),/);
  // 트리거 함수는 누구에게도 열지 않는다.
  assert.match(sql, /REVOKE ALL PRIVILEGES ON FUNCTION public\.office_notes_notify_change\(\) FROM PUBLIC;/);
  assert.doesNotMatch(sql, /GRANT[^;]*office_notes_notify_change/);
});

test('마이그레이션: 권한과 충돌 — 고치기는 붙인 사람·버전, 지우기는 붙인 사람과 관리자, 고정은 관리자, 충돌은 PT409', () => {
  const add = functionBody('office_notes_session_add');
  assert.match(add, /ON CONFLICT \(id\) DO NOTHING/);
  assert.match(add, /IF n\.created_by = v_user THEN RETURN to_jsonb\(n\); END IF;\s*RAISE EXCEPTION '[^']+' USING ERRCODE = 'PT409';/);
  assert.match(add, /VALUES \(p_id, v_title, v_body, p_color, p_x, p_y, v_user, v_name\)/);
  const update = functionBody('office_notes_session_update');
  assert.match(update, /WHERE id = p_id AND created_by = v_user AND version = p_expected_version/);
  assert.match(update, /version = version \+ 1/);
  assert.match(update, /ERRCODE = 'P0002'[\s\S]*ERRCODE = '42501'[\s\S]*ERRCODE = 'PT409';\s*END \$\$;$/);
  const move = functionBody('office_notes_session_move');
  assert.match(move, /WHERE id = p_id AND \(NOT pinned OR v_role = 'admin'\)/);
  assert.doesNotMatch(move, /version = version/);
  const pin = functionBody('office_notes_session_set_pinned');
  assert.match(pin, /IF v_role IS DISTINCT FROM 'admin' THEN\s*RAISE EXCEPTION '[^']+' USING ERRCODE = '42501';/);
  assert.doesNotMatch(pin, /version = version/);
  assert.match(functionBody('office_notes_session_delete'), /WHERE id = p_id AND \(created_by = v_user OR v_role = 'admin'\)/);
  // 필수 규칙 11: 다시 실행되는 번호를 내지 않는다.
  assert.doesNotMatch(sql, /40001|40P01|serialization_failure|deadlock_detected/i);
  assert.equal((sql.match(/ERRCODE = 'PT409'/g) ?? []).length, 3);
});

test('마이그레이션의 숫자·색·문구가 같이 쓰는 규칙(TypeScript)과 같다', () => {
  assert.match(sql, new RegExp(`CHECK \\(length\\(title\\) <= ${OFFICE_NOTE_TITLE_MAX}\\)`));
  assert.match(sql, new RegExp(`CHECK \\(length\\(body\\) <= ${OFFICE_NOTE_BODY_MAX}\\)`));
  assert.equal((sql.match(new RegExp(`length\\(v_title\\) > ${OFFICE_NOTE_TITLE_MAX} OR length\\(v_body\\) > ${OFFICE_NOTE_BODY_MAX} THEN`, 'g')) ?? []).length, 2);
  assert.match(sql, new RegExp(`count\\(\\*\\) FROM public\\.office_notes\\) >= ${OFFICE_NOTES_MAX} THEN`));
  const colors = `(${OFFICE_NOTE_COLORS.map((color) => `'${color}'`).join(', ')})`;
  assert.equal(sql.split(`IN ${colors}`).length - 1, 3, '표의 CHECK 와 붙이기·고치기의 검사');
  const said = (text: string) => sql.split(`RAISE EXCEPTION '${text}'`).length - 1;
  assert.equal(said(OFFICE_NOTES_REFUSAL.session), 6);
  assert.equal(said(OFFICE_NOTES_REFUSAL.request), 5);
  assert.equal(said(OFFICE_NOTES_REFUSAL.text), 2);
  assert.equal(said(OFFICE_NOTES_REFUSAL.full), 1);
  assert.equal(said(OFFICE_NOTES_REFUSAL.taken), 2);
  assert.equal(said(OFFICE_NOTES_REFUSAL.gone), 3);
  assert.equal(said(OFFICE_NOTES_REFUSAL.conflict), 1);
  assert.equal(said(OFFICE_NOTES_REFUSAL.editOthers), 1);
  assert.equal(said(OFFICE_NOTES_REFUSAL.deleteOthers), 1);
  assert.equal(said(OFFICE_NOTES_REFUSAL.pinAdmin), 1);
  assert.equal(said(OFFICE_NOTES_REFUSAL.movePinned), 1);
  // 다듬는 규칙도 같은 글자다.
  assert.equal(sql.split(String.raw`v_title := btrim(regexp_replace(COALESCE(p_title, ''), '\s+', ' ', 'g'));`).length - 1, 2);
  assert.equal(sql.split(String.raw`v_body := btrim(regexp_replace(regexp_replace(COALESCE(p_body, ''), E'\r\n?', E'\n', 'g'), E'\n{3,}', E'\n\n', 'g'), E' \t\n');`).length - 1, 2);
});

test('마이그레이션: 실시간은 내용 없는 신호만(publication 에 넣지 않는다 · statement 트리거 · NOTIFY)', () => {
  assert.match(sql, /realtime\.send\(jsonb_build_object\('table', TG_TABLE_NAME, 'op', TG_OP\), 'office-notes-changed', 'bflow-realtime', false\)/);
  assert.match(sql, /CREATE TRIGGER office_notes_notify_change\s+AFTER INSERT OR UPDATE OR DELETE ON public\.office_notes\s+FOR EACH STATEMENT EXECUTE FUNCTION public\.office_notes_notify_change\(\);/);
  assert.doesNotMatch(sql, /PUBLICATION/i);
  assert.match(sql, /NOTIFY pgrst, 'reload schema';/);
});

test('마이그레이션은 새것을 더하기만 한다: 지우는 문장이 없고, 만들거나 고치는 대상은 모두 office_notes 로 시작한다', () => {
  assert.doesNotMatch(sql, /\bDROP\b/i);
  assert.doesNotMatch(sql, /\bTRUNCATE\b/i);
  // 줄을 쓰고 고치고 지우는 문장의 대상은 새 표뿐이다.
  const written = [...sql.matchAll(/^\s*(?:INSERT INTO|UPDATE|DELETE FROM)\s+(\S+)/gim)].map((match) => match[1]);
  assert.equal(written.length, 5);
  for (const target of written) assert.equal(target, 'public.office_notes');
  const made = [...sql.matchAll(/\b(CREATE(?: OR REPLACE)?|ALTER)\s+(TABLE(?: IF NOT EXISTS)?|FUNCTION|TRIGGER|INDEX|POLICY|PUBLICATION|VIEW|SCHEMA|TYPE|SEQUENCE|ROLE|EXTENSION)\s+([\w.]+)/gi)]
    .map((match) => `${match[1].toUpperCase()} ${match[2].toUpperCase().replace(' IF NOT EXISTS', '')} ${match[3]}`);
  assert.deepEqual(made, [
    'CREATE TABLE public.office_notes',
    'ALTER TABLE public.office_notes',
    ...Object.keys(WRAPPERS).map((name) => `CREATE OR REPLACE FUNCTION public.${name}`),
    'CREATE OR REPLACE FUNCTION public.office_notes_notify_change',
    'CREATE TRIGGER office_notes_notify_change',
  ]);
  // 권한을 주고 거두는 대상도 새 표와 새 함수뿐이다.
  for (const match of sql.matchAll(/\b(?:GRANT|REVOKE)\b[\s\S]*?(?:TO|FROM)\s+(?:%I|PUBLIC)/gi)) {
    for (const name of match[0].matchAll(/public\.(\w+)/g)) assert.match(name[1], /^office_notes(?:_|$)/, match[0]);
  }
  // 머리말에 되돌리기(이번에 만든 것만 지우기)가 적혀 있다.
  const head = migration.slice(0, migration.indexOf('SET LOCAL'));
  assert.match(head, /-- 되돌리기/);
  assert.match(head, /--\s+DROP TABLE IF EXISTS public\.office_notes;/);
  for (const [name, args] of Object.entries(WRAPPERS)) assert.ok(head.includes(`DROP FUNCTION IF EXISTS public.${name}(${args});`), name);
  assert.ok(head.includes('DROP FUNCTION IF EXISTS public.office_notes_notify_change();'));
  // 검토한 사무실 변경만 허용한다. 포스트잇 만료 해제는 officeStickyRetentionDatabase.test.ts에서 따로 확인한다.
  assert.deepEqual(readdirSync('DEVLOG/migrations').filter((name) => /office/i.test(name)).sort(), ['2026-12-11-office-notes.sql', '2026-12-14-office-live-off.sql', '2026-12-14-office-together.sql', '2026-12-15-office-desk-fine.sql', '2026-12-15-office-titles.sql', '2026-12-16-office-desk-fun.sql', '2026-12-17-office-doodle-fine.sql', '2026-12-17-office-sticky-place.sql', '2026-12-18-office-guest-art.sql', '2026-12-19-office-sticky-retention.sql', '2026-12-20-office-kit.sql', '2026-12-20-office-noprank.sql', '2026-12-21-office-aquarium.sql', '2026-12-23-office-cat.sql', '2026-12-24-office-acts.sql', '2026-12-24-office-kitten.sql']);
});

test('확인용 SQL: 한 묶음 · ROLLBACK · anon 직접 접근 거부 · 권한 표', () => {
  assert.match(smoke, /^BEGIN;/m);
  assert.match(smoke, /SET LOCAL ROLE anon;/);
  assert.match(smoke, /PERFORM 1 FROM public\.office_notes; RAISE EXCEPTION 'anon could read office_notes'/);
  assert.match(smoke, /EXCEPTION WHEN SQLSTATE 'PT409' THEN rejected := true; END;/);
  assert.match(smoke, /IF msg NOT LIKE '%내가 붙인%' THEN RAISE; END IF;/);
  assert.match(smoke, /EXCEPTION WHEN no_data_found THEN rejected := true;/);
  assert.match(smoke, /RESET ROLE;[\s\S]*ROLLBACK;/);
  assert.doesNotMatch(smoke.replace(/--[^\n]*/g, ''), /\bCOMMIT\b/i);
  assert.match(smoke, /true AS passed/);
});

test('메인 저장소와 IPC: 세션 토큰만 보내고, 서버 적용 전이면 정해 둔 글로 답하며, 다시 부르는 반복이 없다', () => {
  const store = read('electron/officeNotesStore.ts'), ipc = read('electron/officeNotesIpc.ts');
  assert.match(store, /import \{ supabase \} from '\.\/supabase';/);
  assert.match(store, /from '\.\.\/src\/shared\/officeNotes';/);
  for (const name of Object.keys(WRAPPERS)) assert.match(store, new RegExp(`client\\.rpc\\('${name}', \\{\\s*p_session_token: token`), name);
  assert.doesNotMatch(store, /p_actor_id|p_user_id/);
  assert.match(store, /\['42P01', 'PGRST205', '42883', 'PGRST202'\]/);
  assert.match(store, /if \(missingMigration\(error\)\) throw new Error\(OFFICE_NOTES_NOT_READY\);/);
  assert.doesNotMatch(store + ipc, /setInterval|setTimeout|retry/i);
  for (const channel of ['office-notes:list', 'office-notes:add', 'office-notes:update', 'office-notes:move', 'office-notes:set-pinned', 'office-notes:resize', 'office-notes:delete']) {
    assert.match(ipc, new RegExp(`ipc\\.handle\\('${channel}'`));
  }
  // v1.163.0 의 크기 바꾸기(office-notes:resize)까지 일곱 채널, 바꾸는 여섯이 끝난 뒤 한 번씩 알린다.
  assert.equal((ipc.match(/checkRequestEpoch\(requestEpoch, origin\);/g) ?? []).length, 7);
  assert.equal((ipc.match(/notify\(\);\s*current\(origin\);/g) ?? []).length, 6);
  assert.equal((ipc.match(/throw new Error\(OFFICE_NOTES_RESPONSE_DISCARDED\)/g) ?? []).length, 2);
  assert.doesNotMatch(ipc, /origin\.role/);
});

test('배선: main 은 토큰 해석기와 IPC 와 실시간 콜백을 잇고, preload 와 타입은 신원 인자를 받지 않는다', () => {
  const main = read('electron/main.ts'), realtime = read('electron/realtime.ts'), preload = read('electron/preload.ts'), types = read('src/types/index.ts');
  assert.match(main, /import \{ registerOfficeNotesIpc \} from '\.\/officeNotesIpc';/);
  assert.match(main, /setOfficeNotesSessionTokenResolver\(\{ tokenFor: \(actorId\) => sessionManager\.getSessionTokenFor\(actorId\) \}\);/);
  assert.match(main, /registerOfficeNotesIpc\(\{ getSessionOriginOrThrow, onChanged: \(\) => broadcastToAllWindows\('office-notes:changed', \{\}\) \}\);/);
  assert.match(main, /onOfficeNotesChange: \(\) => broadcastToAllWindows\('office-notes:changed', \{\}\),/);
  assert.doesNotMatch(main, /ipcMain\.handle\('office-notes:/);
  assert.match(realtime, /onOfficeNotesChange\?: \(\) => void;/);
  assert.match(realtime, /built\.on\('broadcast', \{ event: 'office-notes-changed' \}, \(\) => callbacks\.onOfficeNotesChange\?\.\(\)\);/);
  assert.match(realtime, /if \(reconnected\) callbacks\.onOfficeNotesChange\?\.\(\);/);
  assert.match(preload, /officeNotesList: \(\) => ipcRenderer\.invoke\('office-notes:list', canonicalSessionEpoch\),/);
  assert.match(preload, /officeNotesAdd: \(id: string, draft: unknown, x: number, y: number\) => ipcRenderer\.invoke\('office-notes:add', id, draft, x, y, canonicalSessionEpoch\),/);
  assert.match(preload, /officeNotesUpdate: \(id: string, expectedVersion: number, draft: unknown\) => ipcRenderer\.invoke\('office-notes:update', id, expectedVersion, draft, canonicalSessionEpoch\),/);
  assert.match(preload, /officeNotesMove: \(id: string, x: number, y: number\) => ipcRenderer\.invoke\('office-notes:move', id, x, y, canonicalSessionEpoch\),/);
  assert.match(preload, /officeNotesSetPinned: \(id: string, pinned: boolean\) => ipcRenderer\.invoke\('office-notes:set-pinned', id, pinned, canonicalSessionEpoch\),/);
  assert.match(preload, /officeNotesDelete: \(id: string\) => ipcRenderer\.invoke\('office-notes:delete', id, canonicalSessionEpoch\),/);
  assert.match(preload, /ipcRenderer\.on\('office-notes:changed', listener\);/);
  assert.match(types, /officeNotesList: \(\) => Promise<import\('\.\.\/shared\/officeNotes'\)\.OfficeNoteRow\[\]>;/);
  assert.match(types, /officeNotesDelete: \(id: string\) => Promise<\{ ok: boolean; deleted: boolean \}>;/);
  assert.match(types, /onOfficeNotesChanged: \(callback: \(\) => void\) => \(\) => void;/);
});

test('미리보기: 가짜 서버(officePreviewStore.ts)로 넘기고, 누구인지는 미리보기의 로그인 계정이 정한다', () => {
  const mock = read('src/mocks/devElectronAPI.ts');
  assert.match(mock, /createOfficeNotesPreviewStore,/);
  for (const name of ['officeNotesList', 'officeNotesAdd', 'officeNotesUpdate', 'officeNotesMove', 'officeNotesSetPinned', 'officeNotesResize', 'officeNotesDelete']) {
    assert.match(mock, new RegExp(`${name}: async \\([^)]*\\) => \\{ const \\{[^}]*\\} = requireOfficePreviewSession\\(\\);`), name);
  }
  assert.match(mock, /officeNotesAdd: async \(id, draft, x, y\) => \{ const \{ actor, assertCurrent \} = requireOfficePreviewSession\(\); const row = await officeNotesPreviewStore\(\)\.add\(actor, id, draft, x, y\);/);
  assert.match(mock, /onOfficeNotesChanged: \(callback\) => \{ try \{ return officeNotesPreviewStore\(\)\.subscribe\(callback\); \}/);
});

test('화면은 Supabase 를 직접 부르지 않는다: 사무실 화면의 어느 파일도 supabase 를 가져오지 않고, 메모지는 electronAPI 로만 오간다', () => {
  const files = (readdirSync('src/features/office', { recursive: true }) as string[]).filter((name) => /\.(ts|tsx)$/.test(name));
  assert.ok(files.length > 20);
  for (const name of files) {
    const text = read(`src/features/office/${name}`);
    assert.doesNotMatch(text, /from\s+['"][^'"]*supabase[^'"]*['"]|createClient\(|\.rpc\(|\.from\(['"]office_/i, name);
  }
  assert.doesNotMatch(read('src/shared/officeNotes.ts'), /^import /m);
  assert.doesNotMatch(read('src/mocks/officePreviewStore.ts'), /supabase/i);
  const view = read('src/features/office/OfficeView.tsx');
  assert.match(view, /list: \(\) => api\.officeNotesList\(\)/);
  assert.match(view, /onChanged: \(callback\) => api\.onOfficeNotesChanged\(callback\)/);
  // 기다렸다가 보내는 일이 다른 세션의 이름으로 나가지 않게, 메인의 세션 방송을 메모지를 쥔 자리에 잇는다.
  assert.match(view, /onSessionChanged: \(callback\) => api\.onSessionChanged\?\.\(/);
  // 고치기는 고치기를 열 때 본 버전을 들고 간다.
  const panel = read('src/features/office/ui/OfficeNoticeBoard.tsx');
  assert.match(panel, /setSide\(\{ type: 'edit', id: note\.id, base: note\.version \}\)/);
  assert.match(panel, /board\.edit\(id, sending, base\)/);
  // 일정 간격으로 서버를 읽지 않는다.
  assert.doesNotMatch(read('src/features/office/domain/officeNoticeBoard.ts'), /setInterval/);
  assert.doesNotMatch(read('src/features/office/ui/OfficeNoticeBoard.tsx'), /setInterval/);
});
