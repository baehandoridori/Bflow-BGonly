-- 사무실 '책상에서 놀기'의 서버 글 (v1.162.0) — 모니터 낙서 · 쪽지 · 밖에 나가 있는 물건
-- 이 파일: DEVLOG/migrations/2026-12-16-office-desk-fun.sql
--
-- 권한(서버가 정한다 — 화면의 감추기는 노출용이다). 모두 '사무실에 들어올 수 있는 사람'(명단 + 주인) 안에서다:
--   낙서: 누구의 모니터에나 그린다. 지우기는 모니터의 주인 · 마지막으로 그린 사람 · 사무실의 주인.
--   쪽지: 누구의 책상에나 붙인다. 떼기는 받은 사람 · 붙인 사람 · 사무실의 주인.
--   물건: 누구의 것이나 옮긴다. 저장된 책상은 고치지 않는다 — 어디에 나가 있는지만 적고, 날이 바뀌면(한국) 제자리다.
--   '남의 것을 받지 않는다'는 규칙(office_session_me_save)의 예외는 이 셋뿐이다.
--   거절은 22023 이다. 42501 을 쓰지 않는다 — 앱은 42501 을 '명단에서 빠졌다'로 읽어 사무실을 닫는다.
-- 경계(CLAUDE.md 필수 규칙 7 · 10 · 11): 표는 anon/authenticated 직접 권한 없음(RLS 켜고 정책 0개 + 권한 회수). 닿는 길은 세션 토큰 래퍼뿐. publication 에 넣지 않는다.
--   낙서 · 쪽지는 있던 신호 office-scene-changed 가 나간다. 물건에는 신호가 없다 — 보고 있는 사람에게는 실시간 통로가 바로 알리고, 표는 나중에 들어온 사람이 본다.
--
-- 만드는 것: 표 office_doodles · office_stickies · office_loose, 안쪽 함수 office_doodles_page · office_stickies_page · office_loose_all,
--   래퍼 office_session_doodle_save · office_session_sticky_add · office_session_sticky_remove · office_session_loose_set, 트리거 office_doodles_notify · office_stickies_notify
-- 다시 만드는 것: office_session_sync(TEXT, JSONB) 하나 — 끝에 칸 셋(doodles · stickies · loose)만 더한다. 나머지 글자는 2026-12-15-office-titles.sql 의 것과 같다(테스트가 견준다).
--   묻지 않은 앱(v1.161.0 까지)에는 셋 다 null 이다.
--
-- 여러 번 실행해도 같은 결과다. 실행 순서: 2026-12-14-office-together.sql → 2026-12-15-office-titles.sql → 이 파일.
--   **앞의 두 파일 가운데 하나라도 다시 실행하면 이 파일도 다시 실행한다**(맞추기가 칸 셋이 없는 것으로 되돌아간다. 표에 든 것은 남는다).
-- 서버 글이 먼저, 앱 배포가 나중이다. 새 앱은 이 글이 없는 서버에서 세 기능을 아예 보이지 않는다.
-- 확인: DEVLOG/verification/2026-12-16-office-desk-fun-smoke.sql · 되돌리기: DEVLOG/verification/2026-12-16-office-desk-fun-rollback.sql
-- 운영 적용: 2026-12-15, 20261215012245(office_desk_fun) — 이 글 그대로(설명 줄 포함). 예행(이 글 + 확인 글 한 묶음)과 적용 뒤 확인 글 모두 'OFFICE DESK FUN SMOKE OK'.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- ── 1) 표 ──────────────────────────────────────────────────────────────────

-- 한 사람의 모니터에 한 장. 지우면 data 만 비고 번호는 남는다(번호가 되돌아가면 옛 그림을 쥔 앱이 새것으로 착각한다).
CREATE TABLE IF NOT EXISTS public.office_doodles (
  user_id  TEXT PRIMARY KEY CHECK (length(user_id) BETWEEN 1 AND 200),
  version  INTEGER NOT NULL CHECK (version > 0),
  data     TEXT CHECK (data IS NULL OR (length(data) = 13308 AND data ~ '^[A-Za-z0-9+/]+$')),
  drawn_by TEXT NOT NULL,
  drawn_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.office_stickies (
  id         UUID PRIMARY KEY,
  desk_user  TEXT NOT NULL CHECK (length(desk_user) BETWEEN 1 AND 200),
  body       TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 80),
  color      TEXT NOT NULL CHECK (color IN ('yellow', 'pink', 'green', 'blue', 'purple')),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS office_stickies_desk_idx ON public.office_stickies (desk_user, created_at);

-- 물건의 이름은 (주인, 종류, 책상에 적힌 자리)다. at_x · at_z 는 바닥의 자리(칸).
CREATE TABLE IF NOT EXISTS public.office_loose (
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  kind     TEXT NOT NULL CHECK (kind ~ '^[a-z][a-z0-9-]{0,23}$'),
  x        SMALLINT NOT NULL CHECK (x BETWEEN -64 AND 64),
  z        SMALLINT NOT NULL CHECK (z BETWEEN -64 AND 64),
  at_x     NUMERIC(7,2) NOT NULL CHECK (at_x BETWEEN -1088 AND 1088),
  at_z     NUMERIC(7,2) NOT NULL CHECK (at_z BETWEEN -1088 AND 1088),
  day      DATE NOT NULL,
  moved_by TEXT NOT NULL,
  moved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, kind, x, z)
);

DO $$ DECLARE role_name TEXT; table_name TEXT; BEGIN
  FOREACH table_name IN ARRAY ARRAY['office_doodles', 'office_stickies', 'office_loose'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC', table_name);
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I', table_name, role_name);
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- ── 2) 맞추기에 실을 것 (누구에게도 EXECUTE 를 주지 않는다 — 래퍼 안에서만 부른다) ──────────

-- 지금 들어올 수 있는 사람들(p_people)의 낙서: 번호 전부와, 앱이 가진 번호(p_have)와 다른 것의 본문.
CREATE OR REPLACE FUNCTION public.office_doodles_page(p_people JSONB, p_have JSONB)
RETURNS JSONB LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'now', COALESCE(jsonb_object_agg(d.user_id, d.version), '{}'::JSONB),
    'changed', COALESCE(jsonb_object_agg(d.user_id, jsonb_build_object('by', d.drawn_by, 'at', d.drawn_at, 'data', d.data))
      FILTER (WHERE (p_have->d.user_id) IS DISTINCT FROM to_jsonb(d.version)), '{}'::JSONB))
  FROM public.office_doodles d WHERE p_people ? d.user_id
$$;

-- 책상마다 열나흘 안의 쪽지와 그 묶음의 표식. 표식이 다른 책상의 것만 본문이 간다. 지난 것은 읽을 때 지우지 않는다(붙일 때 치운다).
CREATE OR REPLACE FUNCTION public.office_stickies_page(p_people JSONB, p_have JSONB)
RETURNS JSONB LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  WITH live AS (
    SELECT s.desk_user, left(md5(string_agg(s.id::TEXT, ',' ORDER BY s.created_at, s.id)), 12) AS mark,
      jsonb_agg(jsonb_build_object('id', s.id, 'by', s.created_by, 'text', s.body, 'color', s.color, 'at', s.created_at) ORDER BY s.created_at, s.id) AS papers
    FROM public.office_stickies s
    WHERE p_people ? s.desk_user AND s.created_at > now() - interval '14 days'
    GROUP BY s.desk_user
  )
  SELECT jsonb_build_object(
    'now', COALESCE(jsonb_object_agg(l.desk_user, l.mark), '{}'::JSONB),
    'changed', COALESCE(jsonb_object_agg(l.desk_user, l.papers) FILTER (WHERE (p_have->>l.desk_user) IS DISTINCT FROM l.mark), '{}'::JSONB))
  FROM live l
$$;

-- 오늘(한국) 밖에 나가 있는 물건 전부: [주인, 종류, 적힌 x, 적힌 z, 바닥 x, 바닥 z]. 많아야 마흔 줄이라 늘 전부다.
CREATE OR REPLACE FUNCTION public.office_loose_all()
RETURNS JSONB LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_array(l.owner_id, l.kind, l.x, l.z, l.at_x, l.at_z) ORDER BY l.moved_at, l.owner_id, l.kind, l.x, l.z), '[]'::JSONB)
  FROM public.office_loose l WHERE l.day = (now() AT TIME ZONE 'Asia/Seoul')::DATE
$$;

-- ── 3) 낙서 ────────────────────────────────────────────────────────────────

-- p_data 가 null 이면 지운다. p_expected 는 앱이 본 번호(없으면 0). 이미 그 내용이면(답을 잃고 다시 보냈다) 지금 것으로 답하고 아무것도 쓰지 않는다.
CREATE OR REPLACE FUNCTION public.office_session_doodle_save(p_session_token TEXT, p_user_id TEXT, p_expected INTEGER, p_data TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); d public.office_doodles;
BEGIN
  IF p_user_id IS NULL OR NOT public.office_can_enter(p_user_id) THEN
    RAISE EXCEPTION '사무실에 들어올 수 있는 사람의 모니터에만 그릴 수 있어요.' USING ERRCODE = '22023';
  END IF;
  IF p_expected IS NULL OR p_expected < 0 OR (p_data IS NOT NULL AND (length(p_data) <> 13308 OR p_data !~ '^[A-Za-z0-9+/]+$')) THEN
    RAISE EXCEPTION '저장할 낙서의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  -- 한 모니터에 한 줄로 세운다(처음 그리는 두 사람이 함께 넣지 않게).
  PERFORM pg_advisory_xact_lock(hashtext('public.office_doodles'), hashtext(p_user_id));
  SELECT * INTO d FROM public.office_doodles x WHERE x.user_id = p_user_id FOR UPDATE;
  IF d.data IS NOT DISTINCT FROM p_data THEN
    RETURN jsonb_build_object('version', COALESCE(d.version, 0), 'at', d.drawn_at);
  END IF;
  IF COALESCE(d.version, 0) <> p_expected THEN
    RAISE EXCEPTION '그사이 다른 사람이 먼저 그렸어요.' USING ERRCODE = 'PT409';
  END IF;
  IF p_data IS NULL AND v_user NOT IN (p_user_id, d.drawn_by, public.office_owner_id()) THEN
    RAISE EXCEPTION '낙서는 자리 주인과 그린 사람만 지울 수 있어요.' USING ERRCODE = '22023';
  END IF;
  -- 쓰는 문장은 하나다(문장마다 신호가 하나 나간다).
  IF d.user_id IS NULL THEN
    INSERT INTO public.office_doodles(user_id, version, data, drawn_by) VALUES (p_user_id, 1, p_data, v_user) RETURNING * INTO d;
  ELSE
    UPDATE public.office_doodles x SET version = x.version + 1, data = p_data, drawn_by = v_user, drawn_at = now() WHERE x.user_id = p_user_id RETURNING x.* INTO d;
  END IF;
  RETURN jsonb_build_object('version', d.version, 'at', d.drawn_at);
END $$;

-- ── 4) 쪽지 ────────────────────────────────────────────────────────────────

-- p_id 는 앱이 만든 번호(UUID)다. 같은 번호로 다시 부르면(답을 잃었다) 이미 붙은 것을 준다. 다듬기는 앱의 officeStickyClean 과 같다(칭호와 같은 글자 목록).
CREATE OR REPLACE FUNCTION public.office_session_sticky_add(p_session_token TEXT, p_user_id TEXT, p_id UUID, p_body TEXT, p_color TEXT)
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
    INSERT INTO public.office_stickies(id, desk_user, body, color, created_by) VALUES (p_id, p_user_id, v_body, p_color, v_user) RETURNING * INTO s;
  END IF;
  RETURN jsonb_build_object('id', s.id, 'by', s.created_by, 'text', s.body, 'color', s.color, 'at', s.created_at);
END $$;

-- 이미 없으면 된 것이다.
CREATE OR REPLACE FUNCTION public.office_session_sticky_remove(p_session_token TEXT, p_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); s public.office_stickies;
BEGIN
  SELECT * INTO s FROM public.office_stickies x WHERE x.id = p_id FOR UPDATE;
  IF s.id IS NOT NULL THEN
    IF v_user NOT IN (s.desk_user, s.created_by, public.office_owner_id()) THEN
      RAISE EXCEPTION '쪽지는 받은 사람과 붙인 사람만 뗄 수 있어요.' USING ERRCODE = '22023';
    END IF;
    DELETE FROM public.office_stickies x WHERE x.id = p_id;
  END IF;
  RETURN jsonb_build_object('id', p_id);
END $$;

-- ── 5) 밖에 나가 있는 물건 ─────────────────────────────────────────────────

-- p_at_x · p_at_z 가 둘 다 null 이면 제자리로 돌아간 것이다(줄을 지운다). 그 물건이 정말 책상에 있는지는 보지 않는다 — 앱이 맞지 않는 줄을 무시한다.
CREATE OR REPLACE FUNCTION public.office_session_loose_set(p_session_token TEXT, p_owner_id TEXT, p_kind TEXT, p_x INTEGER, p_z INTEGER, p_at_x DOUBLE PRECISION, p_at_z DOUBLE PRECISION)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); v_today DATE := (now() AT TIME ZONE 'Asia/Seoul')::DATE;
BEGIN
  IF p_owner_id IS NULL OR NOT public.office_can_enter(p_owner_id) THEN
    RAISE EXCEPTION '지금은 그 물건을 옮길 수 없어요.' USING ERRCODE = '22023';
  END IF;
  IF (p_kind ~ '^[a-z][a-z0-9-]{0,23}$' AND p_x BETWEEN -64 AND 64 AND p_z BETWEEN -64 AND 64 AND (p_at_x IS NULL) = (p_at_z IS NULL)
    AND COALESCE(abs(p_at_x) <= 1088 AND abs(p_at_z) <= 1088, true)) IS NOT TRUE THEN
    RAISE EXCEPTION '물건의 자리가 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('public.office_loose'));
  -- 어제까지의 것은 모두 제자리로 돌아갔다.
  DELETE FROM public.office_loose l WHERE l.day < v_today;
  IF p_at_x IS NULL THEN
    DELETE FROM public.office_loose l WHERE l.owner_id = p_owner_id AND l.kind = p_kind AND l.x = p_x AND l.z = p_z;
  ELSE
    IF (SELECT count(*) FROM public.office_loose l WHERE l.day = v_today) >= 40
      AND NOT EXISTS (SELECT 1 FROM public.office_loose l WHERE l.owner_id = p_owner_id AND l.kind = p_kind AND l.x = p_x AND l.z = p_z) THEN
      RAISE EXCEPTION '오늘은 바닥에 더 둘 수 없어요.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.office_loose(owner_id, kind, x, z, at_x, at_z, day, moved_by) VALUES (p_owner_id, p_kind, p_x, p_z, round(p_at_x::NUMERIC, 2), round(p_at_z::NUMERIC, 2), v_today, v_user)
      ON CONFLICT (owner_id, kind, x, z) DO UPDATE SET at_x = EXCLUDED.at_x, at_z = EXCLUDED.at_z, day = EXCLUDED.day, moved_by = EXCLUDED.moved_by, moved_at = now();
  END IF;
  RETURN jsonb_build_object('ok', true);
END $$;

-- ── 6) 맞추기의 답에 셋을 싣는다 ───────────────────────────────────────────

-- 2026-12-15-office-titles.sql 의 것과 글자 하나 다르지 않고, 끝에 칸 셋만 더했다. 묻지 않은 앱에는 null 이다.
CREATE OR REPLACE FUNCTION public.office_session_sync(p_session_token TEXT, p_have JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); v_have JSONB := COALESCE(p_have, '{}'::JSONB); l public.office_layout; v_access JSONB; v_scene JSONB;
BEGIN
  IF jsonb_typeof(v_have) <> 'object' OR octet_length(v_have::TEXT) > 40000 THEN
    RAISE EXCEPTION '사무실 읽기 요청이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  -- 배치 줄을 쥔 채 읽는다: 문장마다 새 순간을 보므로, 그사이 저장이 끼어들면 '옛 배치와 새 그림 목록'이 한 답에 실린다(저장은 같은 줄을 FOR UPDATE 로 쥔다).
  SELECT * INTO l FROM public.office_layout WHERE id = 1 FOR SHARE;
  v_access := public.office_access_of(v_user);
  IF l.version IS NULL THEN v_scene := jsonb_build_object('version', 0);
  ELSE
    v_scene := jsonb_build_object('version', l.version, 'format', l.format, 'savedAt', l.updated_at,
      'mine', jsonb_typeof(v_have->'pending') IS NOT DISTINCT FROM 'array' AND v_have->'pending' ? l.request_id::TEXT);
    IF v_have->'scene' IS DISTINCT FROM to_jsonb(l.version) THEN v_scene := v_scene || jsonb_build_object('layout', l.layout); END IF;
  END IF;
  RETURN jsonb_build_object(
    'access', v_access,
    'scene', v_scene,
    'arts', jsonb_build_object(
      'now', (SELECT COALESCE(jsonb_object_agg(a.id, a.version), '{}'::JSONB) FROM public.office_arts a),
      'changed', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'data', a.data) ORDER BY a.id), '[]'::JSONB) FROM public.office_arts a
        WHERE v_have#>ARRAY['arts', a.id] IS DISTINCT FROM to_jsonb(a.version))),
    'people', jsonb_build_object(
      'now', (SELECT COALESCE(jsonb_object_agg(p.user_id, jsonb_build_array(p.desk_version, p.avatar_version)), '{}'::JSONB)
        FROM public.office_people p JOIN public.users u ON u.id = p.user_id),
      'desks', (SELECT COALESCE(jsonb_object_agg(p.user_id, p.desk), '{}'::JSONB)
        FROM public.office_people p JOIN public.users u ON u.id = p.user_id
        WHERE p.desk_version > 0 AND v_have#>ARRAY['people', p.user_id, '0'] IS DISTINCT FROM to_jsonb(p.desk_version)),
      'avatars', (SELECT COALESCE(jsonb_object_agg(p.user_id, p.avatar), '{}'::JSONB)
        FROM public.office_people p JOIN public.users u ON u.id = p.user_id
        WHERE p.avatar_version > 0 AND v_have#>ARRAY['people', p.user_id, '1'] IS DISTINCT FROM to_jsonb(p.avatar_version))),
    'chat', CASE WHEN (v_access->>'live')::BOOLEAN AND jsonb_typeof(v_have->'chat') = 'number' THEN public.office_chat_page((v_have->>'chat')::BIGINT) END,
    'titles', public.office_titles_all(),
    'doodles', CASE WHEN jsonb_typeof(v_have->'doodles') = 'object' THEN public.office_doodles_page(v_access->'people', v_have->'doodles') END,
    'stickies', CASE WHEN jsonb_typeof(v_have->'stickies') = 'object' THEN public.office_stickies_page(v_access->'people', v_have->'stickies') END,
    'loose', CASE WHEN v_have->'loose' = 'true'::JSONB THEN public.office_loose_all() END
  );
END $$;

-- ── 7) 신호 트리거 (office_loose 에는 없다) ────────────────────────────────

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'office_doodles_notify' AND tgrelid = 'public.office_doodles'::regclass) THEN
    CREATE TRIGGER office_doodles_notify AFTER INSERT OR UPDATE OR DELETE ON public.office_doodles
      FOR EACH STATEMENT EXECUTE FUNCTION public.office_notify_change('office-scene-changed', 'room');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'office_stickies_notify' AND tgrelid = 'public.office_stickies'::regclass) THEN
    CREATE TRIGGER office_stickies_notify AFTER INSERT OR UPDATE OR DELETE ON public.office_stickies
      FOR EACH STATEMENT EXECUTE FUNCTION public.office_notify_change('office-scene-changed', 'room');
  END IF;
END $$;

-- ── 8) 실행 권한: 래퍼만 연다 ──────────────────────────────────────────────

DO $$ DECLARE role_name TEXT; signature TEXT; BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.office_doodles_page(JSONB, JSONB)', 'public.office_stickies_page(JSONB, JSONB)', 'public.office_loose_all()',
    'public.office_session_doodle_save(TEXT, TEXT, INTEGER, TEXT)', 'public.office_session_sticky_add(TEXT, TEXT, UUID, TEXT, TEXT)', 'public.office_session_sticky_remove(TEXT, UUID)',
    'public.office_session_loose_set(TEXT, TEXT, TEXT, INTEGER, INTEGER, DOUBLE PRECISION, DOUBLE PRECISION)', 'public.office_session_sync(TEXT, JSONB)'] LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || signature || ' FROM PUBLIC';
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', signature, role_name);
        IF signature LIKE 'public.office_session_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I', signature, role_name); END IF;
      END IF;
    END LOOP;
  END LOOP;
END $$;

COMMENT ON TABLE public.office_doodles IS '사무실에서 남의 모니터에 그린 낙서. 한 사람에 한 장.';
COMMENT ON TABLE public.office_stickies IS '사무실 책상에 붙인 쪽지. 14일 뒤 보이지 않는다.';
COMMENT ON TABLE public.office_loose IS '오늘 책상을 떠나 바닥에 있는 물건의 자리. 날이 바뀌면(한국) 제자리다.';

NOTIFY pgrst, 'reload schema';
