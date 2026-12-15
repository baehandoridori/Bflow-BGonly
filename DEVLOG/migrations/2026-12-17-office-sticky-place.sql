-- 사무실 '끌어 붙이는 쪽지'와 '메모 크기'의 서버 글 (v1.163.0)
-- 이 파일: DEVLOG/migrations/2026-12-17-office-sticky-place.sql
--
-- 더하는 것:
--   office_stickies 의 없어도 되는 칸 셋 — pos_x · pos_y(모니터 그림 안에서 쪽지 가운데의 자리, 왼쪽 위 0,0 · 오른쪽 아래 1,1) · size(크기 배율 0.6~2).
--     셋은 함께 있거나 함께 없다. 없는 줄(v1.162.0 앱이 붙인 것)은 앱이 지금처럼 차례대로 놓는다.
--   래퍼 office_session_sticky_add_at(자리 · 크기를 함께 받는 붙이기) · office_session_sticky_move(옮기기와 크기 바꾸기).
--   office_notes 의 없어도 되는 칸 size(0.6~2, 없으면 1)와 래퍼 office_notes_session_resize.
-- 다시 만드는 것: 안쪽 함수 office_stickies_page(JSONB, JSONB) 하나 — 쪽지에 자리 · 크기를 싣고, 그것을 책상 묶음의 표식에 넣는다
--   (자리나 크기가 바뀌면 표식이 달라져 다른 사람이 그 책상의 것을 다시 받는다). 자리가 없는 줄의 표식은 앞 글의 것과 글자까지 같다 —
--   적용해도 아무도 다시 받지 않는다.
-- 그대로 두는 것: office_session_sticky_add(인자 다섯 — v1.162.0 앱이 부른다) · office_session_sticky_remove · office_session_sync(다시 만들지 않는다) ·
--   office_notes_session_update · office_notes_session_move(크기를 건드리지 않는다 — 옛 앱이 메모를 고치거나 옮겨도 크기는 남는다).
--
-- 권한(서버가 정한다 — 화면의 감추기는 노출용이다):
--   쪽지 붙이기는 앞 글과 같다(사무실에 들어올 수 있는 사람의 책상에, 한 책상에 6장 · 남의 책상에 한 사람 2장).
--   쪽지 옮기기 · 크기는 떼기와 같은 셋(받은 사람 · 붙인 사람 · 사무실의 주인).
--   메모 크기는 고치기와 같다(붙인 사람만). 버전은 올리지 않는다(옮기기처럼 나중 것이 남는다).
--   거절은 22023, '그사이 떨어진 쪽지를 옮김'은 PT409 다. 42501 을 쓰지 않는다(앱은 사무실 함수의 42501 을 '명단에서 빠졌다'로 읽는다) · 40001 도 쓰지 않는다.
--   '이미 지워진 메모'는 그 표의 앞 함수들과 같은 P0002 다.
-- 경계(CLAUDE.md 필수 규칙 7 · 10 · 11): 새 표는 없다. 래퍼만 anon/authenticated/service_role 에 열고, 안쪽 함수는 누구에게도 열지 않는다.
-- 신호: 있던 statement 트리거가 그대로 낸다(쪽지 → office-scene-changed, 메모 → office-notes-changed). 같은 자리 · 크기면 쓰지 않는다(신호 없음).
--
-- 여러 번 실행해도 같은 결과다. 순수한 SQL 한 묶음이다(BEGIN · COMMIT 없음).
-- 실행 순서: 2026-12-16-office-desk-fun.sql → 2026-12-17-office-doodle-fine.sql → 이 파일.
--   **desk-fun 글(이나 그 앞 글)을 다시 실행하면 그 뒤에 이 파일도 다시 실행한다**(쪽지 묶음이 자리 없는 것으로 되돌아간다. 표의 칸과 값은 남는다).
--   공지 게시판 글(2026-12-11-office-notes.sql)을 다시 실행해도 크기 칸과 이 래퍼는 남는다.
-- 서버 글이 먼저, 앱 배포가 나중이다. 새 앱은 이 글이 없는 서버에서 쪽지를 자리 없이 붙이고(옛 함수로), 옮기기 · 크기 바꾸기는 '지금은 할 수 없어요'로 답한다.
-- 확인: DEVLOG/verification/2026-12-17-office-sticky-place-smoke.sql · 되돌리기: DEVLOG/verification/2026-12-17-office-sticky-place-rollback.sql
-- 운영 적용: 2026-12-15, 20261215052242(office_sticky_place). 예행(이 글 + 확인 글 한 묶음)과 적용 뒤 확인 글 모두 'OFFICE STICKY PLACE SMOKE OK'.
--   적용 도구가 office_session_sticky_add_at 의 공백 무늬에 적힌 역슬래시-u 표기 일부를 진짜 글자로 바꿔 넣어(뜻은 같다) 같은 날 그 함수만
--   이 글 그대로 다시 만들었다 — 이제 이 글의 네 함수 본문 지문(md5)이 모두 이 글과 같다. 운영에 글을 보낼 때는 본문 지문을 견준다.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- ── 1) 칸 ──────────────────────────────────────────────────────────────────

ALTER TABLE public.office_stickies ADD COLUMN IF NOT EXISTS pos_x NUMERIC(4,3) CHECK (pos_x BETWEEN 0 AND 1);
ALTER TABLE public.office_stickies ADD COLUMN IF NOT EXISTS pos_y NUMERIC(4,3) CHECK (pos_y BETWEEN 0 AND 1);
ALTER TABLE public.office_stickies ADD COLUMN IF NOT EXISTS size NUMERIC(3,2) CHECK (size BETWEEN 0.6 AND 2);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'office_stickies_place_whole' AND conrelid = 'public.office_stickies'::regclass) THEN
    ALTER TABLE public.office_stickies ADD CONSTRAINT office_stickies_place_whole CHECK ((pos_x IS NULL) = (pos_y IS NULL) AND (pos_x IS NULL) = (size IS NULL));
  END IF;
END $$;

ALTER TABLE public.office_notes ADD COLUMN IF NOT EXISTS size REAL CHECK (size >= 0.6 AND size <= 2);

-- ── 2) 맞추기에 실을 쪽지 (누구에게도 EXECUTE 를 주지 않는다 — 래퍼 안에서만 부른다) ──────────

-- 책상마다 열나흘 안의 쪽지와 그 묶음의 표식. 표식이 다른 책상의 것만 본문이 간다. 자리가 있는 쪽지만 x · y · size 를 싣는다.
CREATE OR REPLACE FUNCTION public.office_stickies_page(p_people JSONB, p_have JSONB)
RETURNS JSONB LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  WITH live AS (
    SELECT s.desk_user,
      left(md5(string_agg(s.id::TEXT || COALESCE('@' || s.pos_x::TEXT || ',' || s.pos_y::TEXT || ',' || s.size::TEXT, ''), ',' ORDER BY s.created_at, s.id)), 12) AS mark,
      jsonb_agg(jsonb_build_object('id', s.id, 'by', s.created_by, 'text', s.body, 'color', s.color, 'at', s.created_at)
        || CASE WHEN s.pos_x IS NULL THEN '{}'::JSONB ELSE jsonb_build_object('x', s.pos_x, 'y', s.pos_y, 'size', s.size) END ORDER BY s.created_at, s.id) AS papers
    FROM public.office_stickies s
    WHERE p_people ? s.desk_user AND s.created_at > now() - interval '14 days'
    GROUP BY s.desk_user
  )
  SELECT jsonb_build_object(
    'now', COALESCE(jsonb_object_agg(l.desk_user, l.mark), '{}'::JSONB),
    'changed', COALESCE(jsonb_object_agg(l.desk_user, l.papers) FILTER (WHERE (p_have->>l.desk_user) IS DISTINCT FROM l.mark), '{}'::JSONB))
  FROM live l
$$;

-- ── 3) 쪽지: 자리와 함께 붙이기 · 옮기기 ─────────────────────────────────────

-- office_session_sticky_add 와 같고, 자리(p_x · p_y, 0~1)와 크기(p_size, 0.6~2)를 함께 적는다. 같은 번호로 다시 부르면(답을 잃었다) 이미 붙은 것을 준다.
CREATE OR REPLACE FUNCTION public.office_session_sticky_add_at(p_session_token TEXT, p_user_id TEXT, p_id UUID, p_body TEXT, p_color TEXT,
  p_x DOUBLE PRECISION, p_y DOUBLE PRECISION, p_size DOUBLE PRECISION)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); v_body TEXT; s public.office_stickies; v_all INTEGER; v_mine INTEGER;
BEGIN
  IF p_user_id IS NULL OR NOT public.office_can_enter(p_user_id) THEN
    RAISE EXCEPTION '사무실에 들어올 수 있는 사람의 책상에만 붙일 수 있어요.' USING ERRCODE = '22023';
  END IF;
  v_body := btrim(regexp_replace(COALESCE(p_body, ''), '[\u0001-\u0020\u007F-\u00A0\u1680\u2000-\u200C\u200E\u200F\u2028-\u202F\u205F-\u2069\u3000\uFEFF]+', ' ', 'g'));
  IF p_id IS NULL OR length(v_body) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION '쪽지는 80자까지 쓸 수 있어요.' USING ERRCODE = '22023';
  END IF;
  IF p_color IS NULL OR p_color NOT IN ('yellow', 'pink', 'green', 'blue', 'purple') THEN
    RAISE EXCEPTION '쪽지의 색이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  IF (p_x BETWEEN 0 AND 1 AND p_y BETWEEN 0 AND 1 AND p_size BETWEEN 0.6 AND 2) IS NOT TRUE THEN
    RAISE EXCEPTION '쪽지의 자리가 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('public.office_stickies'));
  SELECT * INTO s FROM public.office_stickies x WHERE x.id = p_id;
  IF s.id IS NOT NULL AND s.created_by <> v_user THEN
    RAISE EXCEPTION '쪽지를 붙일 수 없어요.' USING ERRCODE = '22023';
  END IF;
  IF s.id IS NULL THEN
    -- 지난 것이 있을 때만 치운다: 줄이 없어도 DELETE 문장 하나에 신호가 하나 나간다.
    IF EXISTS (SELECT 1 FROM public.office_stickies x WHERE x.created_at <= now() - interval '14 days') THEN
      DELETE FROM public.office_stickies x WHERE x.created_at <= now() - interval '14 days';
    END IF;
    SELECT count(*), count(*) FILTER (WHERE x.created_by = v_user) INTO v_all, v_mine FROM public.office_stickies x WHERE x.desk_user = p_user_id;
    IF v_all >= 6 THEN
      RAISE EXCEPTION '이 책상에는 쪽지를 6장까지 붙일 수 있어요.' USING ERRCODE = '22023';
    END IF;
    IF v_user <> p_user_id AND v_mine >= 2 THEN
      RAISE EXCEPTION '한 책상에는 2장까지 붙일 수 있어요. 앞의 것을 떼고 붙여 주세요.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.office_stickies(id, desk_user, body, color, created_by, pos_x, pos_y, size)
      VALUES (p_id, p_user_id, v_body, p_color, v_user, round(p_x::NUMERIC, 3), round(p_y::NUMERIC, 3), round(p_size::NUMERIC, 2)) RETURNING * INTO s;
  END IF;
  RETURN jsonb_build_object('id', s.id, 'by', s.created_by, 'text', s.body, 'color', s.color, 'at', s.created_at)
    || CASE WHEN s.pos_x IS NULL THEN '{}'::JSONB ELSE jsonb_build_object('x', s.pos_x, 'y', s.pos_y, 'size', s.size) END;
END $$;

-- 붙은 쪽지의 자리와 크기를 함께 바꾼다(자리가 없던 쪽지에도 — 앱이 그때 놓여 보이던 자리를 보낸다). 같은 자리 · 크기면 쓰지 않는다.
-- 그사이 떨어졌으면(지난 것 포함) PT409 — 앱은 다시 읽는다.
CREATE OR REPLACE FUNCTION public.office_session_sticky_move(p_session_token TEXT, p_id UUID, p_x DOUBLE PRECISION, p_y DOUBLE PRECISION, p_size DOUBLE PRECISION)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); s public.office_stickies; v_x NUMERIC; v_y NUMERIC; v_size NUMERIC;
BEGIN
  IF p_id IS NULL OR (p_x BETWEEN 0 AND 1 AND p_y BETWEEN 0 AND 1 AND p_size BETWEEN 0.6 AND 2) IS NOT TRUE THEN
    RAISE EXCEPTION '쪽지의 자리가 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  v_x := round(p_x::NUMERIC, 3); v_y := round(p_y::NUMERIC, 3); v_size := round(p_size::NUMERIC, 2);
  SELECT * INTO s FROM public.office_stickies x WHERE x.id = p_id AND x.created_at > now() - interval '14 days' FOR UPDATE;
  IF s.id IS NULL THEN
    RAISE EXCEPTION '그사이 쪽지가 떨어졌어요.' USING ERRCODE = 'PT409';
  END IF;
  IF v_user NOT IN (s.desk_user, s.created_by, public.office_owner_id()) THEN
    RAISE EXCEPTION '쪽지는 받은 사람과 붙인 사람만 옮길 수 있어요.' USING ERRCODE = '22023';
  END IF;
  IF (s.pos_x, s.pos_y, s.size) IS DISTINCT FROM (v_x, v_y, v_size) THEN
    UPDATE public.office_stickies x SET pos_x = v_x, pos_y = v_y, size = v_size WHERE x.id = p_id RETURNING x.* INTO s;
  END IF;
  RETURN jsonb_build_object('id', s.id, 'by', s.created_by, 'text', s.body, 'color', s.color, 'at', s.created_at, 'x', s.pos_x, 'y', s.pos_y, 'size', s.size);
END $$;

-- ── 4) 공지 게시판 메모의 크기 ─────────────────────────────────────────────

-- 붙인 사람만(고치기와 같다). 버전은 올리지 않는다. 없는 메모는 P0002(그 표의 앞 함수들과 같다), 남의 메모는 22023.
-- 크기는 소수 둘째 자리로 맞춰 적는다(앱의 officeNoteSizeOf 와 같다 — 앱이 아닌 곳에서 불러도 같은 값이 남는다).
CREATE OR REPLACE FUNCTION public.office_notes_session_resize(p_session_token TEXT, p_id UUID, p_size REAL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT; v_name TEXT; v_role TEXT; v_size REAL; n public.office_notes;
BEGIN
  v_user := public.app_session_user_id(p_session_token);
  SELECT u.name, u.role INTO v_name, v_role FROM public.users u WHERE u.id = v_user;
  IF NOT FOUND THEN RAISE EXCEPTION '로그인 세션이 만료되었습니다. 다시 로그인해 주세요.' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL OR (p_size >= 0.6 AND p_size <= 2) IS NOT TRUE THEN
    RAISE EXCEPTION '메모 요청이 올바르지 않습니다.' USING ERRCODE = '22023';
  END IF;
  v_size := round(p_size::NUMERIC, 2)::REAL;
  SELECT * INTO n FROM public.office_notes x WHERE x.id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION '이미 지워진 메모예요.' USING ERRCODE = 'P0002'; END IF;
  IF n.created_by <> v_user THEN RAISE EXCEPTION '내가 붙인 메모만 크기를 바꿀 수 있어요.' USING ERRCODE = '22023'; END IF;
  IF n.size IS DISTINCT FROM v_size THEN
    UPDATE public.office_notes x SET size = v_size, updated_at = now() WHERE x.id = p_id RETURNING x.* INTO n;
  END IF;
  RETURN to_jsonb(n);
END $$;

COMMENT ON FUNCTION public.office_notes_session_resize(TEXT, UUID, REAL) IS '세션 토큰으로 호출자를 확정한 뒤 붙인 사람만 메모지의 크기(0.6~2)를 바꾸는 공개 래퍼(버전은 그대로).';

-- ── 5) 실행 권한: 래퍼만 연다 ──────────────────────────────────────────────

DO $$ DECLARE role_name TEXT; signature TEXT; BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.office_stickies_page(JSONB, JSONB)',
    'public.office_session_sticky_add_at(TEXT, TEXT, UUID, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION)',
    'public.office_session_sticky_move(TEXT, UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION)',
    'public.office_notes_session_resize(TEXT, UUID, REAL)'] LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || signature || ' FROM PUBLIC';
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', signature, role_name);
        IF signature NOT LIKE 'public.office_stickies_page%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I', signature, role_name); END IF;
      END IF;
    END LOOP;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
