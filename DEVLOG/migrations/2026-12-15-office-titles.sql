-- 사무실 '칭호'의 서버 글 (v1.161.0)
-- 이 파일: DEVLOG/migrations/2026-12-15-office-titles.sql
--
-- 배경: 이름 앞에 작은 색 표로 붙는 칭호(별명) 하나. 한솔: "칭호나 별명 추가, 이름 옆에 붙는거야." 예: [방구대장] 배한솔
-- 권한(서버가 정한다 — 화면의 감추기는 노출용이다):
--   명단의 사람: 자기 칭호를 정하고 뗀다. 주인(office_owner_id): 누구의 것이든 정하고 뗀다. 나중에 정한 쪽이 남는다.
--   남의 것을 정하려는 사람의 거절은 22023 이다. 42501 을 쓰지 않는다 — 앱은 42501 을 '명단에서 빠졌다'로 읽어 사무실을 닫는다.
-- 경계(CLAUDE.md 필수 규칙 7 · 10 · 11): 표는 anon/authenticated 직접 권한 없음(RLS 켜고 정책 0개 + 권한 회수). 닿는 길은 세션 토큰 래퍼 하나다.
--   publication 에 넣지 않는다 — 있던 신호 office-scene-changed(사무실 채널, 내용은 {table, op} 뿐)가 한 번 나가고, 앱은 맞추기(office_session_sync)로 다시 읽는다.
--
-- 이 파일이 만드는 것: 표 office_titles · 안쪽 함수 office_titles_all() · 래퍼 office_session_title_set(TEXT, TEXT, TEXT, INTEGER) · 트리거 office_titles_notify
-- 이 파일이 다시 만드는 것: office_session_sync(TEXT, JSONB) 하나 — 답에 'titles' 칸 하나만 더한다. 나머지 글자는 2026-12-14-office-together.sql 의 것과 같다(테스트가 견준다).
--   있던 칸의 모양은 하나도 바뀌지 않으므로 v1.159.0 · v1.160.0 앱도 그대로 읽는다(모르는 칸은 보지 않는다).
-- 있던 표 · 다른 함수 · 정책 · 트리거 · publication 은 고치지 않는다.
--
-- 여러 번 실행해도 같은 결과다. 실행 순서: 2026-12-14-office-together.sql → 이 파일.
--   **앞 파일(2026-12-14-office-together.sql)을 다시 실행하면 이 파일도 다시 실행한다** — 앞 파일이 office_session_sync 를 칭호 칸이 없는 것으로 되돌린다
--   (칭호는 표에 남아 있고, 앱에서는 칭호가 보이지 않게 될 뿐이다).
-- 서버 글이 먼저, 앱 배포가 나중이다. 새 앱은 이 글이 없는 서버에서 칭호 칸을 아예 보이지 않는다.
-- 운영 적용: 2026-12-15, 20261214182405(office_titles) — 설명 줄을 뺀 같은 글.
-- 확인: DEVLOG/verification/2026-12-15-office-titles-smoke.sql
-- 되돌리기: DEVLOG/verification/2026-12-15-office-titles-rollback.sql (앞 파일을 되돌리려면 이것부터 되돌린다 — 트리거가 앞 파일의 함수를 쓴다).

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- ── 1) 표 ──────────────────────────────────────────────────────────────────

-- 한 사람에 한 줄. 없으면 칭호가 없는 것이다. tone 은 앱이 아는 여섯 색의 차례(0~5). users FK 는 두지 않는다(있던 표들과 같다).
CREATE TABLE IF NOT EXISTS public.office_titles (
  user_id    TEXT PRIMARY KEY CHECK (length(user_id) BETWEEN 1 AND 200),
  title      TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 12),
  tone       SMALLINT NOT NULL CHECK (tone BETWEEN 0 AND 5),
  set_by     TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.office_titles ENABLE ROW LEVEL SECURITY;

DO $$ DECLARE role_name TEXT; BEGIN
  EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE public.office_titles FROM PUBLIC';
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.office_titles FROM %I', role_name);
    END IF;
  END LOOP;
END $$;

-- ── 2) 칭호 전부 (누구에게도 EXECUTE 를 주지 않는다 — 래퍼 안에서만 부른다) ──────────

-- {"<계정>": {"text": "방구대장", "tone": 2}}. 지금 있는 사용자의 것만. 아무도 없으면 빈 것({})이다.
CREATE OR REPLACE FUNCTION public.office_titles_all()
RETURNS JSONB LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT COALESCE(jsonb_object_agg(t.user_id, jsonb_build_object('text', t.title, 'tone', t.tone)), '{}'::JSONB)
  FROM public.office_titles t JOIN public.users u ON u.id = t.user_id
$$;

-- ── 3) 정하고 떼기 ─────────────────────────────────────────────────────────

-- 빈 글이나 null 이면 뗀다. 달라진 것이 없으면 아무것도 쓰지 않는다(신호도 없다). 답은 칭호 전부다.
-- 다듬기는 앱의 officeTitleClean(src/shared/officeTogether.ts)과 같다: 조종 글자 · 줄바꿈 · 보이지 않는 글자를 한 칸으로 묶고 앞뒤를 자른다.
--   이모지를 잇는 글자(U+200D · U+FE0F)는 남긴다. 글자의 종류를 접속의 언어 설정에 맡기지 않고 하나하나 적는다.
CREATE OR REPLACE FUNCTION public.office_session_title_set(p_session_token TEXT, p_user_id TEXT, p_title TEXT, p_tone INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); v_title TEXT; t public.office_titles;
BEGIN
  IF p_user_id IS DISTINCT FROM v_user AND v_user <> public.office_owner_id() THEN
    RAISE EXCEPTION '칭호는 자기 것만 정할 수 있어요.' USING ERRCODE = '22023';
  END IF;
  IF NOT public.office_can_enter(p_user_id) THEN
    RAISE EXCEPTION '사무실에 들어올 수 있는 사람의 칭호만 정할 수 있어요.' USING ERRCODE = '22023';
  END IF;
  v_title := btrim(regexp_replace(COALESCE(p_title, ''), '[\u0001-\u0020\u007F-\u00A0\u1680\u2000-\u200C\u200E\u200F\u2028-\u202F\u205F-\u2069\u3000\uFEFF]+', ' ', 'g'));
  IF length(v_title) > 12 THEN
    RAISE EXCEPTION '칭호는 12자까지 쓸 수 있어요.' USING ERRCODE = '22023';
  END IF;
  IF v_title <> '' AND (p_tone IS NULL OR p_tone NOT BETWEEN 0 AND 5) THEN
    RAISE EXCEPTION '칭호의 색이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  -- 한 줄로 세운 뒤에 있는 줄인지 보고 갈라 쓴다: 트리거는 넣기 · 고치기 · 지우기에 다 걸려 있어, 쓰는 문장이 하나여야 신호도 하나다
  -- (INSERT … ON CONFLICT DO UPDATE 한 문장은 넣기 · 고치기 트리거를 둘 다 부른다).
  PERFORM pg_advisory_xact_lock(hashtext('public.office_titles'));
  SELECT * INTO t FROM public.office_titles x WHERE x.user_id = p_user_id FOR UPDATE;
  IF v_title = '' THEN
    IF t.user_id IS NOT NULL THEN DELETE FROM public.office_titles x WHERE x.user_id = p_user_id; END IF;
  ELSIF t.user_id IS NULL THEN
    INSERT INTO public.office_titles(user_id, title, tone, set_by) VALUES (p_user_id, v_title, p_tone, v_user);
  ELSIF t.title <> v_title OR t.tone <> p_tone THEN
    UPDATE public.office_titles x SET title = v_title, tone = p_tone, set_by = v_user, updated_at = now() WHERE x.user_id = p_user_id;
  END IF;
  RETURN jsonb_build_object('titles', public.office_titles_all());
END $$;

-- ── 4) 맞추기의 답에 칭호 전부를 싣는다 ────────────────────────────────────

-- 2026-12-14-office-together.sql 의 것과 글자 하나 다르지 않고, 끝에 'titles' 칸 하나만 더했다. 작은 것이라(한 사람에 수십 글자) 번호를 견주지 않고 늘 전부 싣는다.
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
    'titles', public.office_titles_all()
  );
END $$;

-- ── 5) 신호 트리거 ─────────────────────────────────────────────────────────

-- 대시보드에서 한 줄로 고치거나 지워도 앱이 따라온다.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'office_titles_notify' AND tgrelid = 'public.office_titles'::regclass) THEN
    CREATE TRIGGER office_titles_notify AFTER INSERT OR UPDATE OR DELETE ON public.office_titles
      FOR EACH STATEMENT EXECUTE FUNCTION public.office_notify_change('office-scene-changed', 'room');
  END IF;
END $$;

-- ── 6) 실행 권한: 래퍼만 연다 ──────────────────────────────────────────────

DO $$ DECLARE role_name TEXT; signature TEXT; BEGIN
  FOREACH signature IN ARRAY ARRAY['public.office_titles_all()', 'public.office_session_title_set(TEXT, TEXT, TEXT, INTEGER)', 'public.office_session_sync(TEXT, JSONB)'] LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || signature || ' FROM PUBLIC';
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', signature, role_name);
        IF signature LIKE 'public.office_session_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I', signature, role_name); END IF;
      END IF;
    END LOOP;
  END LOOP;
END $$;

COMMENT ON TABLE public.office_titles IS '사무실에서 이름 앞에 붙는 칭호. 한 사람에 하나. 자기 것은 자기가, 주인은 누구의 것이든 정한다.';

NOTIFY pgrst, 'reload schema';
