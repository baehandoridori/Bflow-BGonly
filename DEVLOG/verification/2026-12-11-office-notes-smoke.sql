-- B flow 사무실 공지 게시판(office_notes) 세션 래퍼 smoke. 모든 쓰기는 ROLLBACK 된다.
-- 전제: 2026-12-11-office-notes.sql 이 적용돼 있다.
-- 이 파일 전체를 한 SQL 배치로 실행한다. 검증용 사용자 2명과 메모지는 트랜잭션 안에서만 존재한다.
-- 기존 사용자·메모 줄은 고치지 않는다. 마지막 SELECT 는 DO 블록과 ROLLBACK 이 모두 성공한 뒤에만 나온다.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '45s';

INSERT INTO public.users (id, name, role, password)
VALUES ('smoke-note-writer-' || gen_random_uuid()::TEXT, '__메모검증 작성자', 'user',  'writer-pw'),
       ('smoke-note-admin-'  || gen_random_uuid()::TEXT, '__메모검증 관리자', 'admin', 'admin-pw');

SET LOCAL ROLE anon;

DO $smoke$
DECLARE
  writer_login JSONB; admin_login JSONB;
  writer_token TEXT; admin_token TEXT; writer_id TEXT; admin_id TEXT;
  id1 UUID := gen_random_uuid(); id2 UUID := gen_random_uuid();
  row1 JSONB; row2 JSONB; result JSONB;
  msg TEXT; rejected BOOLEAN;
BEGIN
  IF current_user <> 'anon' THEN RAISE EXCEPTION 'smoke must run as anon'; END IF;

  -- 1) anon 은 표에 직접 닿을 수 없다.
  BEGIN PERFORM 1 FROM public.office_notes; RAISE EXCEPTION 'anon could read office_notes';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO public.office_notes (id, title, pos_x, pos_y, created_by, created_by_name) VALUES (id1, 'x', 0.5, 0.5, 'x', 'x');
    RAISE EXCEPTION 'anon could insert office_notes';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- 2) 위조·빈 토큰은 래퍼에서 거부된다 (42501 + '다시 로그인' 문구).
  rejected := false;
  BEGIN PERFORM public.office_notes_session_list(repeat('0', 64));
  EXCEPTION WHEN insufficient_privilege THEN
    GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT;
    IF msg NOT LIKE '%다시 로그인%' THEN RAISE; END IF; rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'forged token accepted'; END IF;
  rejected := false;
  BEGIN PERFORM public.office_notes_session_add(NULL, id1, '제목', '글', 'yellow', 0.5, 0.5);
  EXCEPTION WHEN insufficient_privilege THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'null token accepted'; END IF;

  -- 3) 로그인 2명 (작성자 user / 관리자 admin).
  writer_login := public.app_login('__메모검증 작성자', 'writer-pw');
  IF NOT (writer_login->>'ok')::BOOLEAN THEN RAISE EXCEPTION 'writer login failed: %', writer_login; END IF;
  writer_token := writer_login->>'token'; writer_id := writer_login->'user'->>'id';
  admin_login := public.app_login('__메모검증 관리자', 'admin-pw');
  IF NOT (admin_login->>'ok')::BOOLEAN THEN RAISE EXCEPTION 'admin login failed: %', admin_login; END IF;
  admin_token := admin_login->>'token'; admin_id := admin_login->'user'->>'id';

  -- 4) 붙이기: 공백 정리 + 붙인 사람 이름·id 는 서버가 채운다. 같은 번호로 다시 보내면 같은 한 장.
  row1 := public.office_notes_session_add(writer_token, id1, '  첫   메모 ', E'\r\n 한 줄\r\n\r\n\r\n\r\n둘째 줄 \n', 'pink', 0.25, 0.75);
  IF row1->>'title' <> '첫 메모' OR row1->>'body' <> E'한 줄\n\n둘째 줄' OR row1->>'color' <> 'pink'
     OR row1->>'created_by' <> writer_id OR row1->>'created_by_name' <> '__메모검증 작성자'
     OR (row1->>'pinned')::BOOLEAN OR (row1->>'version')::INT <> 1 OR (row1->>'pos_x')::REAL <> 0.25 OR (row1->>'pos_y')::REAL <> 0.75 THEN
    RAISE EXCEPTION 'add payload wrong: %', row1;
  END IF;
  result := public.office_notes_session_add(writer_token, id1, '다른 글', '', 'blue', 0.1, 0.1);
  IF result->>'title' <> '첫 메모' THEN RAISE EXCEPTION 'repeated add made a second note: %', result; END IF;
  rejected := false;
  BEGIN PERFORM public.office_notes_session_add(admin_token, id1, '남의 번호', '', 'blue', 0.1, 0.1);
  EXCEPTION WHEN SQLSTATE 'PT409' THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'another user reused a note id'; END IF;

  -- 5) 입력 검증은 22023.
  rejected := false;
  BEGIN PERFORM public.office_notes_session_add(writer_token, gen_random_uuid(), '   ', E' \n ', 'yellow', 0.5, 0.5);
  EXCEPTION WHEN invalid_parameter_value THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'blank note accepted'; END IF;
  rejected := false;
  BEGIN PERFORM public.office_notes_session_add(writer_token, gen_random_uuid(), repeat('가', 41), '', 'yellow', 0.5, 0.5);
  EXCEPTION WHEN invalid_parameter_value THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION '41 char title accepted'; END IF;
  rejected := false;
  BEGIN PERFORM public.office_notes_session_add(writer_token, gen_random_uuid(), '', repeat('가', 301), 'yellow', 0.5, 0.5);
  EXCEPTION WHEN invalid_parameter_value THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION '301 char body accepted'; END IF;
  rejected := false;
  BEGIN PERFORM public.office_notes_session_add(writer_token, gen_random_uuid(), '색', '', 'black', 0.5, 0.5);
  EXCEPTION WHEN invalid_parameter_value THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'unknown color accepted'; END IF;
  rejected := false;
  BEGIN PERFORM public.office_notes_session_add(writer_token, gen_random_uuid(), '자리', '', 'yellow', 1.5, 0.5);
  EXCEPTION WHEN invalid_parameter_value THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'position outside the board accepted'; END IF;

  -- 6) 고치기: 붙인 사람만, 버전이 맞을 때만. 남이면 42501, 옛 버전이면 PT409.
  rejected := false;
  BEGIN PERFORM public.office_notes_session_update(admin_token, id1, 1, '관리자가 고침', '', 'blue');
  EXCEPTION WHEN insufficient_privilege THEN
    GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT;
    IF msg NOT LIKE '%내가 붙인%' THEN RAISE; END IF; rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'admin edited another user''s note'; END IF;
  result := public.office_notes_session_update(writer_token, id1, 1, '고친 메모', '새 글', 'green');
  IF result->>'title' <> '고친 메모' OR result->>'body' <> '새 글' OR result->>'color' <> 'green' OR (result->>'version')::INT <> 2 THEN
    RAISE EXCEPTION 'update wrong: %', result;
  END IF;
  rejected := false;
  BEGIN PERFORM public.office_notes_session_update(writer_token, id1, 1, '옛 버전으로 고침', '', 'green');
  EXCEPTION WHEN SQLSTATE 'PT409' THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'stale version accepted'; END IF;

  -- 7) 옮기기는 누구나(버전은 그대로). 고정은 관리자만. 고정된 메모는 관리자만 옮긴다.
  result := public.office_notes_session_move(admin_token, id1, 0.6, 0.4);
  IF (result->>'pos_x')::REAL <> 0.6::REAL OR (result->>'pos_y')::REAL <> 0.4::REAL OR (result->>'version')::INT <> 2 THEN
    RAISE EXCEPTION 'move wrong: %', result;
  END IF;
  rejected := false;
  BEGIN PERFORM public.office_notes_session_set_pinned(writer_token, id1, true);
  EXCEPTION WHEN insufficient_privilege THEN
    GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT;
    IF msg NOT LIKE '%관리자만%' THEN RAISE; END IF; rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'non-admin pinned a note'; END IF;
  result := public.office_notes_session_set_pinned(admin_token, id1, true);
  IF NOT (result->>'pinned')::BOOLEAN OR (result->>'version')::INT <> 2 THEN RAISE EXCEPTION 'pin wrong: %', result; END IF;
  rejected := false;
  BEGIN PERFORM public.office_notes_session_move(writer_token, id1, 0.1, 0.1);
  EXCEPTION WHEN insufficient_privilege THEN
    GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT;
    IF msg NOT LIKE '%고정된 메모%' THEN RAISE; END IF; rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'non-admin moved a pinned note'; END IF;
  result := public.office_notes_session_move(admin_token, id1, 0.5, 0.5);
  IF (result->>'pos_x')::REAL <> 0.5::REAL THEN RAISE EXCEPTION 'admin could not move a pinned note: %', result; END IF;

  -- 8) 지우기: 남의 메모는 42501, 내 메모는 deleted:true, 다시 지우면 deleted:false, 관리자는 남의 메모도 지운다.
  row2 := public.office_notes_session_add(admin_token, id2, '관리자 메모', '', 'yellow', 0.3, 0.3);
  rejected := false;
  BEGIN PERFORM public.office_notes_session_delete(writer_token, id2);
  EXCEPTION WHEN insufficient_privilege THEN
    GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT;
    IF msg NOT LIKE '%내가 붙인%' THEN RAISE; END IF; rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'writer deleted admin note'; END IF;
  result := public.office_notes_session_list(writer_token);
  IF NOT (result @> jsonb_build_array(jsonb_build_object('id', id1::TEXT, 'title', '고친 메모', 'created_by_name', '__메모검증 작성자')))
     OR NOT (result @> jsonb_build_array(jsonb_build_object('id', id2::TEXT, 'title', '관리자 메모', 'created_by_name', '__메모검증 관리자'))) THEN
    RAISE EXCEPTION 'list content wrong: %', result;
  END IF;
  result := public.office_notes_session_delete(admin_token, id1);
  IF NOT (result->>'deleted')::BOOLEAN THEN RAISE EXCEPTION 'admin delete failed: %', result; END IF;
  result := public.office_notes_session_delete(writer_token, id1);
  IF (result->>'deleted')::BOOLEAN THEN RAISE EXCEPTION 'double delete reported deleted: %', result; END IF;
  result := public.office_notes_session_delete(admin_token, id2);
  IF NOT (result->>'deleted')::BOOLEAN THEN RAISE EXCEPTION 'own delete failed: %', result; END IF;

  -- 9) 지운 메모를 고치거나 옮기거나 고정하면 P0002.
  rejected := false;
  BEGIN PERFORM public.office_notes_session_update(writer_token, id1, 2, '없는 메모', '', 'yellow');
  EXCEPTION WHEN no_data_found THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'update on deleted note succeeded'; END IF;
  rejected := false;
  BEGIN PERFORM public.office_notes_session_move(writer_token, id1, 0.2, 0.2);
  EXCEPTION WHEN no_data_found THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'move on deleted note succeeded'; END IF;
  rejected := false;
  BEGIN PERFORM public.office_notes_session_set_pinned(admin_token, id1, false);
  EXCEPTION WHEN no_data_found THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'pin on deleted note succeeded'; END IF;
END $smoke$;

RESET ROLE;

-- 10) 표는 실시간 publication 에 들어 있지 않고(줄의 내용이 구독자에게 흘러가지 않는다), anon 에게 직접 권한이 없다.
DO $check$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE schemaname = 'public' AND tablename = 'office_notes') THEN
    RAISE EXCEPTION 'office_notes is in a publication';
  END IF;
  IF has_table_privilege('anon', 'public.office_notes', 'SELECT') OR has_table_privilege('anon', 'public.office_notes', 'INSERT')
     OR has_table_privilege('anon', 'public.office_notes', 'UPDATE') OR has_table_privilege('anon', 'public.office_notes', 'DELETE') THEN
    RAISE EXCEPTION 'anon has a direct privilege on office_notes';
  END IF;
END $check$;

ROLLBACK;

SELECT '2026-12-11-office-notes-smoke'::TEXT AS verification_name,
       true AS passed,
       'All transactional changes rolled back'::TEXT AS result;
