-- 2026-12-11: 사무실 공지 게시판의 메모지 (사무실 대시보드 PR 1-6)
--
-- 배경:
--   사무실 화면의 벽에 걸린 공지 게시판에 메모지(제목·글·종이 색·자리·고정)를 붙인다. 팀이 같이 본다.
--   규칙의 TypeScript 짝은 src/shared/officeNotes.ts 다(길이·색·문구 — 바꿀 때는 둘 다).
-- 권한:
--   누구나 붙인다. 고치기는 붙인 사람, 지우기는 붙인 사람과 관리자(users.role = 'admin'), 고정은 관리자,
--   옮기기는 누구나(고정된 메모는 관리자만).
-- 경계(CLAUDE.md 필수 규칙 7):
--   표는 anon/authenticated 직접 권한 없음(RLS 켜고 정책 0개 + 권한 회수). 앱이 닿는 길은 SECURITY DEFINER 래퍼 여섯뿐이며,
--   래퍼는 app_session_user_id(세션 토큰)로 호출자를 정하고 붙인 사람의 이름을 서버가 users(명시 컬럼)에서 채운다.
--   users FK 는 두지 않는다(사용자 삭제 경로 회귀 방지 — 팀 할 일과 같다).
-- 충돌(필수 규칙 11): '다른 곳에서 먼저 바뀜'은 PT409 로 낸다(40001 을 쓰지 않는다).
--   요청 번호 = 메모 id(앱이 만든 UUID). 같은 붙이기 요청이 두 번 와도 한 장만 붙는다.
--   버전 번호는 내용(제목·글·색)을 고칠 때만 오른다. 옮기기와 고정은 나중에 한 쪽이 남는다.
-- 실시간: publication 에 넣지 않는다. statement 트리거가 내용 없는 신호('office-notes-changed')만 보낸다.
--
-- 이 파일이 만드는 것(전부 새것이다. 이미 있는 표·함수·정책·트리거·publication 은 하나도 고치거나 지우지 않는다):
--   표      public.office_notes  (색인은 기본 키 office_notes_pkey 하나, 정책 없음)
--   함수    public.office_notes_session_list(TEXT)
--           public.office_notes_session_add(TEXT, UUID, TEXT, TEXT, TEXT, REAL, REAL)
--           public.office_notes_session_update(TEXT, UUID, INTEGER, TEXT, TEXT, TEXT)
--           public.office_notes_session_move(TEXT, UUID, REAL, REAL)
--           public.office_notes_session_set_pinned(TEXT, UUID, BOOLEAN)
--           public.office_notes_session_delete(TEXT, UUID)
--           public.office_notes_notify_change()          (트리거 함수 — 누구에게도 EXECUTE 를 주지 않는다)
--   트리거  office_notes_notify_change  ON public.office_notes
--
-- 여러 번 실행해도 같은 결과다: 표는 IF NOT EXISTS, 함수는 위 이름들만 CREATE OR REPLACE, 트리거는 없을 때만 만든다.
-- 이 프로젝트의 default privileges 가 새 표·함수에 anon 권한을 자동으로 주므로 명시적으로 회수한다.
-- 확인: DEVLOG/verification/2026-12-11-office-notes-smoke.sql (BEGIN…ROLLBACK).
--
-- 되돌리기(이번에 새로 만든 것만 지운다. 붙여 둔 메모도 함께 사라진다):
--   DROP TABLE IF EXISTS public.office_notes;                       -- 트리거도 함께 사라진다
--   DROP FUNCTION IF EXISTS public.office_notes_session_list(TEXT);
--   DROP FUNCTION IF EXISTS public.office_notes_session_add(TEXT, UUID, TEXT, TEXT, TEXT, REAL, REAL);
--   DROP FUNCTION IF EXISTS public.office_notes_session_update(TEXT, UUID, INTEGER, TEXT, TEXT, TEXT);
--   DROP FUNCTION IF EXISTS public.office_notes_session_move(TEXT, UUID, REAL, REAL);
--   DROP FUNCTION IF EXISTS public.office_notes_session_set_pinned(TEXT, UUID, BOOLEAN);
--   DROP FUNCTION IF EXISTS public.office_notes_session_delete(TEXT, UUID);
--   DROP FUNCTION IF EXISTS public.office_notes_notify_change();
--   NOTIFY pgrst, 'reload schema';

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- ── 1) 표 ──────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.office_notes (
  id              UUID PRIMARY KEY,
  title           TEXT NOT NULL DEFAULT '' CHECK (length(title) <= 40),
  body            TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 300),
  color           TEXT NOT NULL DEFAULT 'yellow' CHECK (color IN ('yellow', 'pink', 'green', 'blue', 'purple')),
  -- 게시판 위의 자리: 메모지 가운데 점, 왼쪽 위가 (0,0) · 오른쪽 아래가 (1,1).
  pos_x           REAL NOT NULL CHECK (pos_x >= 0 AND pos_x <= 1),
  pos_y           REAL NOT NULL CHECK (pos_y >= 0 AND pos_y <= 1),
  pinned          BOOLEAN NOT NULL DEFAULT false,
  created_by      TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  version         INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  CONSTRAINT office_notes_not_blank CHECK (title <> '' OR body <> '')
);

-- RLS 를 켜고 정책은 만들지 않는다. anon 은 어떤 줄도 볼 수 없고, 래퍼(SECURITY DEFINER)만 지나간다.
ALTER TABLE public.office_notes ENABLE ROW LEVEL SECURITY;

DO $$ DECLARE role_name TEXT; BEGIN
  REVOKE ALL PRIVILEGES ON TABLE public.office_notes FROM PUBLIC;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.office_notes FROM %I', role_name);
    END IF;
  END LOOP;
END $$;

-- ── 2) 공개 래퍼 여섯 (세션 토큰 → 호출자 확정 → 본문) ────────────────────
-- 호출자 확정 세 줄은 여섯 함수에 그대로 되풀이한다(한 함수 안에서 경계를 다 본다 — 팀 할 일과 같다).
-- 세션 실패는 app_session_user_id 가 42501 로 던지고, users 에 없는 사용자(지운 계정)도 42501 로 맞춘다.

CREATE OR REPLACE FUNCTION public.office_notes_session_list(p_session_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT; v_name TEXT; v_role TEXT;
BEGIN
  v_user := public.app_session_user_id(p_session_token);
  SELECT u.name, u.role INTO v_name, v_role FROM public.users u WHERE u.id = v_user;
  IF NOT FOUND THEN RAISE EXCEPTION '로그인 세션이 만료되었습니다. 다시 로그인해 주세요.' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(to_jsonb(n) ORDER BY n.created_at, n.id) FROM public.office_notes n), '[]'::JSONB);
END $$;

-- 붙이기: p_id 는 앱이 만든 요청 번호이자 메모 id. 같은 사람이 같은 번호로 다시 보내면 이미 붙은 것을 돌려준다.
CREATE OR REPLACE FUNCTION public.office_notes_session_add(
  p_session_token TEXT, p_id UUID, p_title TEXT, p_body TEXT, p_color TEXT, p_x REAL, p_y REAL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT; v_name TEXT; v_role TEXT; v_title TEXT; v_body TEXT; n public.office_notes;
BEGIN
  v_user := public.app_session_user_id(p_session_token);
  SELECT u.name, u.role INTO v_name, v_role FROM public.users u WHERE u.id = v_user;
  IF NOT FOUND THEN RAISE EXCEPTION '로그인 세션이 만료되었습니다. 다시 로그인해 주세요.' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL OR p_color IS NULL OR p_color NOT IN ('yellow', 'pink', 'green', 'blue', 'purple')
     OR p_x IS NULL OR p_y IS NULL OR NOT (p_x >= 0 AND p_x <= 1 AND p_y >= 0 AND p_y <= 1) THEN
    RAISE EXCEPTION '메모 요청이 올바르지 않습니다.' USING ERRCODE = '22023';
  END IF;
  -- 제목: 이어진 공백은 한 칸, 앞뒤 공백 제거. 글: 줄바꿈을 \n 으로 맞추고 빈 줄은 하나까지, 앞뒤 공백·탭·줄바꿈 제거.
  -- (src/shared/officeNotes.ts 의 sanitizeOfficeNoteTitle · sanitizeOfficeNoteBody 와 같은 규칙)
  v_title := btrim(regexp_replace(COALESCE(p_title, ''), '\s+', ' ', 'g'));
  v_body := btrim(regexp_replace(regexp_replace(COALESCE(p_body, ''), E'\r\n?', E'\n', 'g'), E'\n{3,}', E'\n\n', 'g'), E' \t\n');
  IF (v_title = '' AND v_body = '') OR length(v_title) > 40 OR length(v_body) > 300 THEN
    RAISE EXCEPTION '메모는 제목 40자, 글 300자까지예요. 둘 중 하나는 적어 주세요.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO n FROM public.office_notes WHERE id = p_id;
  IF FOUND THEN
    IF n.created_by = v_user THEN RETURN to_jsonb(n); END IF;
    RAISE EXCEPTION '이미 쓰인 메모 번호예요. 다시 붙여 주세요.' USING ERRCODE = 'PT409';
  END IF;
  IF (SELECT count(*) FROM public.office_notes) >= 100 THEN
    RAISE EXCEPTION '게시판이 가득 찼어요. 지난 메모를 지운 뒤에 붙여 주세요.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.office_notes (id, title, body, color, pos_x, pos_y, created_by, created_by_name)
  VALUES (p_id, v_title, v_body, p_color, p_x, p_y, v_user, v_name)
  ON CONFLICT (id) DO NOTHING
  RETURNING * INTO n;
  IF FOUND THEN RETURN to_jsonb(n); END IF;
  -- 같은 번호가 그 사이에 들어왔다(같은 요청이 겹쳐 왔다).
  SELECT * INTO n FROM public.office_notes WHERE id = p_id;
  IF FOUND AND n.created_by = v_user THEN RETURN to_jsonb(n); END IF;
  RAISE EXCEPTION '이미 쓰인 메모 번호예요. 다시 붙여 주세요.' USING ERRCODE = 'PT409';
END $$;

-- 고치기(제목·글·색): 붙인 사람만. 내가 본 버전과 다르면 PT409, 없는 메모는 P0002. 권한·버전·부재를 UPDATE 한 문장으로 가른다.
CREATE OR REPLACE FUNCTION public.office_notes_session_update(
  p_session_token TEXT, p_id UUID, p_expected_version INTEGER, p_title TEXT, p_body TEXT, p_color TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT; v_name TEXT; v_role TEXT; v_title TEXT; v_body TEXT; n public.office_notes;
BEGIN
  v_user := public.app_session_user_id(p_session_token);
  SELECT u.name, u.role INTO v_name, v_role FROM public.users u WHERE u.id = v_user;
  IF NOT FOUND THEN RAISE EXCEPTION '로그인 세션이 만료되었습니다. 다시 로그인해 주세요.' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL OR p_expected_version IS NULL OR p_color IS NULL OR p_color NOT IN ('yellow', 'pink', 'green', 'blue', 'purple') THEN
    RAISE EXCEPTION '메모 요청이 올바르지 않습니다.' USING ERRCODE = '22023';
  END IF;
  v_title := btrim(regexp_replace(COALESCE(p_title, ''), '\s+', ' ', 'g'));
  v_body := btrim(regexp_replace(regexp_replace(COALESCE(p_body, ''), E'\r\n?', E'\n', 'g'), E'\n{3,}', E'\n\n', 'g'), E' \t\n');
  IF (v_title = '' AND v_body = '') OR length(v_title) > 40 OR length(v_body) > 300 THEN
    RAISE EXCEPTION '메모는 제목 40자, 글 300자까지예요. 둘 중 하나는 적어 주세요.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.office_notes
     SET title = v_title, body = v_body, color = p_color, version = version + 1, updated_at = now()
   WHERE id = p_id AND created_by = v_user AND version = p_expected_version
  RETURNING * INTO n;
  IF FOUND THEN RETURN to_jsonb(n); END IF;
  SELECT * INTO n FROM public.office_notes WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION '이미 지워진 메모예요.' USING ERRCODE = 'P0002'; END IF;
  IF n.created_by <> v_user THEN RAISE EXCEPTION '내가 붙인 메모만 고칠 수 있어요.' USING ERRCODE = '42501'; END IF;
  RAISE EXCEPTION '이 메모는 다른 곳에서 먼저 바뀌었어요. 새 내용을 확인한 뒤 다시 고쳐 주세요.' USING ERRCODE = 'PT409';
END $$;

-- 옮기기: 누구나. 고정된 메모는 관리자만. 버전은 올리지 않는다(나중에 옮긴 쪽이 남는다).
CREATE OR REPLACE FUNCTION public.office_notes_session_move(p_session_token TEXT, p_id UUID, p_x REAL, p_y REAL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT; v_name TEXT; v_role TEXT; n public.office_notes;
BEGIN
  v_user := public.app_session_user_id(p_session_token);
  SELECT u.name, u.role INTO v_name, v_role FROM public.users u WHERE u.id = v_user;
  IF NOT FOUND THEN RAISE EXCEPTION '로그인 세션이 만료되었습니다. 다시 로그인해 주세요.' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL OR p_x IS NULL OR p_y IS NULL OR NOT (p_x >= 0 AND p_x <= 1 AND p_y >= 0 AND p_y <= 1) THEN
    RAISE EXCEPTION '메모 요청이 올바르지 않습니다.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.office_notes SET pos_x = p_x, pos_y = p_y, updated_at = now()
   WHERE id = p_id AND (NOT pinned OR v_role = 'admin')
  RETURNING * INTO n;
  IF FOUND THEN RETURN to_jsonb(n); END IF;
  IF EXISTS (SELECT 1 FROM public.office_notes WHERE id = p_id) THEN
    RAISE EXCEPTION '고정된 메모는 관리자만 옮길 수 있어요.' USING ERRCODE = '42501';
  END IF;
  RAISE EXCEPTION '이미 지워진 메모예요.' USING ERRCODE = 'P0002';
END $$;

-- 고정: 관리자만. 버전은 올리지 않는다.
CREATE OR REPLACE FUNCTION public.office_notes_session_set_pinned(p_session_token TEXT, p_id UUID, p_pinned BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT; v_name TEXT; v_role TEXT; n public.office_notes;
BEGIN
  v_user := public.app_session_user_id(p_session_token);
  SELECT u.name, u.role INTO v_name, v_role FROM public.users u WHERE u.id = v_user;
  IF NOT FOUND THEN RAISE EXCEPTION '로그인 세션이 만료되었습니다. 다시 로그인해 주세요.' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL OR p_pinned IS NULL THEN
    RAISE EXCEPTION '메모 요청이 올바르지 않습니다.' USING ERRCODE = '22023';
  END IF;
  IF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION '메모 고정은 관리자만 할 수 있어요.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.office_notes SET pinned = p_pinned, updated_at = now() WHERE id = p_id
  RETURNING * INTO n;
  IF NOT FOUND THEN RAISE EXCEPTION '이미 지워진 메모예요.' USING ERRCODE = 'P0002'; END IF;
  RETURN to_jsonb(n);
END $$;

-- 지우기: 붙인 사람 또는 관리자. 권한·부재를 DELETE 한 문장으로 가른다. 이미 없는 메모는 성공({deleted:false}), 남의 메모는 42501.
CREATE OR REPLACE FUNCTION public.office_notes_session_delete(p_session_token TEXT, p_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT; v_name TEXT; v_role TEXT; v_deleted UUID;
BEGIN
  v_user := public.app_session_user_id(p_session_token);
  SELECT u.name, u.role INTO v_name, v_role FROM public.users u WHERE u.id = v_user;
  IF NOT FOUND THEN RAISE EXCEPTION '로그인 세션이 만료되었습니다. 다시 로그인해 주세요.' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION '메모 요청이 올바르지 않습니다.' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.office_notes
   WHERE id = p_id AND (created_by = v_user OR v_role = 'admin')
  RETURNING id INTO v_deleted;
  IF v_deleted IS NOT NULL THEN RETURN jsonb_build_object('ok', true, 'deleted', true); END IF;
  IF EXISTS (SELECT 1 FROM public.office_notes WHERE id = p_id) THEN
    RAISE EXCEPTION '내가 붙인 메모만 지울 수 있어요.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object('ok', true, 'deleted', false);
END $$;

COMMENT ON TABLE public.office_notes IS '사무실 공지 게시판의 메모지. anon 직접 권한 없음 — office_notes_session_* 래퍼로만 연다.';
COMMENT ON FUNCTION public.office_notes_session_list(TEXT) IS '세션 토큰으로 호출자를 확정한 뒤 공지 게시판의 메모지 전부를 돌려주는 공개 래퍼.';
COMMENT ON FUNCTION public.office_notes_session_add(TEXT, UUID, TEXT, TEXT, TEXT, REAL, REAL) IS '세션 토큰으로 호출자를 확정한 뒤 메모지를 붙이는 공개 래퍼(붙인 사람 이름은 서버가 채움, 같은 id 는 한 장만).';
COMMENT ON FUNCTION public.office_notes_session_update(TEXT, UUID, INTEGER, TEXT, TEXT, TEXT) IS '세션 토큰으로 호출자를 확정한 뒤 붙인 사람만 내용을 고치는 공개 래퍼(버전이 다르면 PT409).';
COMMENT ON FUNCTION public.office_notes_session_move(TEXT, UUID, REAL, REAL) IS '세션 토큰으로 호출자를 확정한 뒤 메모지를 옮기는 공개 래퍼(고정된 메모는 관리자만).';
COMMENT ON FUNCTION public.office_notes_session_set_pinned(TEXT, UUID, BOOLEAN) IS '세션 토큰으로 호출자를 확정한 뒤 관리자만 메모지를 고정·해제하는 공개 래퍼.';
COMMENT ON FUNCTION public.office_notes_session_delete(TEXT, UUID) IS '세션 토큰으로 호출자를 확정한 뒤 붙인 사람 또는 관리자만 지우는 공개 래퍼.';

-- ── 3) 권한: 래퍼만 anon/authenticated/service_role 에 EXECUTE ────────────

DO $$ DECLARE role_name TEXT; BEGIN
  REVOKE ALL PRIVILEGES ON FUNCTION
    public.office_notes_session_list(TEXT),
    public.office_notes_session_add(TEXT, UUID, TEXT, TEXT, TEXT, REAL, REAL),
    public.office_notes_session_update(TEXT, UUID, INTEGER, TEXT, TEXT, TEXT),
    public.office_notes_session_move(TEXT, UUID, REAL, REAL),
    public.office_notes_session_set_pinned(TEXT, UUID, BOOLEAN),
    public.office_notes_session_delete(TEXT, UUID)
  FROM PUBLIC;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format($g$GRANT EXECUTE ON FUNCTION
        public.office_notes_session_list(TEXT),
        public.office_notes_session_add(TEXT, UUID, TEXT, TEXT, TEXT, REAL, REAL),
        public.office_notes_session_update(TEXT, UUID, INTEGER, TEXT, TEXT, TEXT),
        public.office_notes_session_move(TEXT, UUID, REAL, REAL),
        public.office_notes_session_set_pinned(TEXT, UUID, BOOLEAN),
        public.office_notes_session_delete(TEXT, UUID) TO %I$g$, role_name);
    END IF;
  END LOOP;
END $$;

-- ── 4) 실시간: 내용 없는 변경 신호 (팀 할 일의 comment_thread_todos_notify_change 와 같은 모양) ───
-- 표를 publication 에 넣으면 줄의 내용이 anon 구독자에게 흘러간다. 대신 statement 단위 트리거가
-- 공개 채널 'bflow-realtime' 에 표 이름만 보낸다. 앱은 신호를 받으면 래퍼로 다시 읽는다.

CREATE OR REPLACE FUNCTION public.office_notes_notify_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
BEGIN
  BEGIN
    PERFORM realtime.send(jsonb_build_object('table', TG_TABLE_NAME, 'op', TG_OP), 'office-notes-changed', 'bflow-realtime', false);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING '[office-notes] realtime 변경 신호 전송 실패: %', SQLERRM;
  END;
  RETURN NULL;
END $$;
REVOKE ALL PRIVILEGES ON FUNCTION public.office_notes_notify_change() FROM PUBLIC;
DO $$ DECLARE role_name TEXT; BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON FUNCTION public.office_notes_notify_change() FROM %I', role_name);
    END IF;
  END LOOP;
END $$;

-- 트리거는 없을 때만 만든다(지우고 다시 만들지 않는다).
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
     WHERE tgrelid = 'public.office_notes'::regclass AND tgname = 'office_notes_notify_change' AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER office_notes_notify_change
      AFTER INSERT OR UPDATE OR DELETE ON public.office_notes
      FOR EACH STATEMENT EXECUTE FUNCTION public.office_notes_notify_change();
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
