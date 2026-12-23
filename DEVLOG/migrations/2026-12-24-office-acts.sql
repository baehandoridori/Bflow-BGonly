-- 사무실 '내 캐릭터' 액팅의 보관 — 옷마다 한 벌인 동작을 계정에 두고, 같이 있는 동료가 받아 가는 서버 글 (v1.187.0)
-- 이 파일: DEVLOG/migrations/2026-12-24-office-acts.sql
--
-- 배경: v1.185.0 까지 동작은 실시간 소식 한 통(32KB)에 실어 동료에게 보냈다. 넓은 그림(64×64) · 앉은 동작 · 옷마다 한 벌은 그 길로 갈 수 없어,
--   서버에 한 벌 두고 동료는 번호가 바뀐 것만 받는다(설계: docs/superpowers/specs/2026-12-23-office-acting-design.md 7-3 · 7-5).
--   있던 office_kit 에 갈래를 더하지 않는 까닭: 이미 배포된 앱은 읽기 답에 모르는 갈래가 하나라도 있으면 계정 보관 전체를 읽지 못한 것으로 본다.
--
-- 이 파일이 만드는 것:
--   표 office_acts — 한 사람의 한 조각(piece)에 한 줄. 조각은 'o-<이름>'(옷 한 벌의 액팅) · 'look'(지금 입은 벌) · 'wear'(표정과 쓰는 것 — 다음 묶음의 자리).
--     data 는 앱의 글(JSON)을 메인 프로세스가 deflate(raw)로 줄여 base64 로 적은 것이다. 서버는 풀어 보지 않는다. look 만은 짧은 JSON 그대로다 —
--     서버가 그 안의 outfit 으로 '지금 입은 벌'을 골라 동료에게 한 번에 준다. data 가 NULL 이면 지운 자리다(다른 PC 도 지우게).
--     version 은 저장할 때마다 하나 는다(처음 1). edited_at 은 앱이 적은 '고친 때'(모르면 NULL, 앞날이면 지금으로 낮춘다).
--   래퍼 office_session_acts_read(TEXT, TEXT, JSONB) — 내 조각 전부 그리고/또는 동료들의 조각(look · wear · 지금 입은 벌)의 번호(now)와, 가진 번호와 다른 것의 본문(changed).
--     본문은 한 번에 2,000,000 글자쯤에서 끊는다(적어도 하나는 싣는다). 끊긴 것은 now 에만 있으므로 앱이 다시 묻는다. 동료는 한 번에 40명까지.
--   래퍼 office_session_acts_save(TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ) — 내 조각 하나를 저장하거나(p_data) 지운다(NULL). p_expected 는 앱이 마지막으로 본 번호(없으면 0).
--     값이 그대로면 아무것도 쓰지 않고 지금 번호로 답한다(번호가 어긋나도 — 같은 것을 두 번 보낸 것이다).
-- 있던 표 · 함수 · 정책 · 트리거 · publication 은 하나도 고치지 않는다(office_session_sync 도 다시 짓지 않는다).
--
-- 권한(서버가 정한다 — 화면의 감추기는 노출용이다):
--   읽기: 사무실에 들어올 수 있는 사람(명단 + 주인)이, 들어올 수 있는 사람의 것만. 남의 것은 지금 입은 모습(look · wear · 그 벌)뿐이다. 명단 밖의 사람은 답에서 빠진다.
--   저장: 자기 것만. 주인도 남의 것은 고치지 못한다(p_user_id 가 나와 다르면 22023).
--   명단 밖 · 세션 없음은 office_person 이 내는 42501 이다(앱은 이것을 '명단에서 빠짐'으로 읽는다). 번호가 어긋나면 PT409(같은 사람의 다른 PC).
--   크기: 조각 하나의 base64 1,000,000 글자, look 500 글자, 한 사람에 조각 60개(지운 자리도 센다 — 90일 지난 지운 자리는 새 조각을 넣을 때 치운다).
--   넘거나 모양이 틀리면 22023(앱은 그 조각을 이 PC 에만 두고 까닭을 보인다). 어림: 행동 스무 가지를 네 방향 12칸씩 그리면 약 32만 글자.
-- 경계(CLAUDE.md 필수 규칙 7 · 10 · 11): 표는 anon/authenticated 직접 권한 없음(RLS 켜고 정책 0개 + 권한 회수). 닿는 길은 세션 토큰 래퍼 둘뿐이다.
--   신호(트리거)도 publication 도 없다 — 앱은 사무실을 열 때와, 같이 있는 사람이 실시간으로 새 번호를 알릴 때 그 사람 것만 다시 읽는다.
--   함수 안의 UPDATE · DELETE 는 모두 WHERE 가 있다(safeupdate).
--
-- 여러 번 실행해도 같은 결과다. 순수한 SQL 한 묶음이다(BEGIN · COMMIT 없음).
-- 실행 순서: 2026-12-14-office-together.sql(office_person · office_can_enter 를 쓴다) → … → 2026-12-21-office-aquarium.sql → 이 파일.
--   앞 파일들을 다시 실행해도 이 파일은 다시 실행하지 않아도 된다(앞 파일들은 이 표와 두 래퍼를 건드리지 않는다).
--   이 파일을 다시 실행해도 저장된 줄은 그대로다.
-- 서버 글이 먼저, 앱 배포가 나중이다. 새 앱은 이 글이 없는 서버에서 not-ready(42883 · PGRST202)를 받고 이 PC 에만 저장하며, 동료에게는 예전 묶음을 보낸다.
-- 운영 적용: 20261223180351 (2026-12-24 — 예행을 통과한 글 그대로다. 함수 본문의 md5 가 이 파일과 같다).
-- 되돌리기(이 파일이 만든 것만 지운다 — 지우기 전에 남길 것: SELECT user_id, piece, version, length(data), edited_at FROM public.office_acts;):
--   DROP FUNCTION IF EXISTS public.office_session_acts_read(TEXT, TEXT, JSONB);
--   DROP FUNCTION IF EXISTS public.office_session_acts_save(TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ);
--   DROP TABLE IF EXISTS public.office_acts;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- ── 1) 표 ──────────────────────────────────────────────────────────────────

-- 한 사람의 한 조각에 한 줄. 없으면 그 조각을 계정에 올린 적이 없는 것이다. users FK 는 두지 않는다(있던 표들과 같다).
CREATE TABLE IF NOT EXISTS public.office_acts (
  user_id    TEXT NOT NULL CHECK (length(user_id) BETWEEN 1 AND 200),
  piece      TEXT NOT NULL CHECK (piece ~ '^(look|wear|o-[a-z0-9]{1,16})$'),
  version    INTEGER NOT NULL CHECK (version >= 1),
  data       TEXT,
  edited_at  TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, piece),
  CONSTRAINT office_acts_data_shape CHECK (CASE
    WHEN piece = 'look' THEN data IS NOT NULL AND length(data) BETWEEN 2 AND 500
    ELSE data IS NULL OR (length(data) BETWEEN 4 AND 1000000 AND length(data) % 4 = 0 AND data ~ '^[A-Za-z0-9+/]+={0,2}$') END)
);

COMMENT ON TABLE public.office_acts IS '사무실 내 캐릭터의 액팅(옷 한 벌마다 하나)과 지금 입은 벌(look). 앱의 글을 deflate(raw) + base64 로 적고 look 만 짧은 JSON 그대로다. data 가 NULL 이면 지운 자리. 세션 토큰 래퍼로만 닿는다.';
COMMENT ON COLUMN public.office_acts.edited_at IS '앱이 적은 고친 때(모르면 NULL). 두 PC 에서 다르게 고쳤을 때 늦은 쪽을 고르는 데만 쓴다.';

ALTER TABLE public.office_acts ENABLE ROW LEVEL SECURITY;

DO $$ DECLARE role_name TEXT; BEGIN
  EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE public.office_acts FROM PUBLIC';
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.office_acts FROM %I', role_name);
    END IF;
  END LOOP;
END $$;

-- ── 2) 읽기 ────────────────────────────────────────────────────────────────

-- p_ask: {"mine": {"o-first": 3, "look": 2}, "others": {"<계정>": {"look": 5, "o-abc": 7}}} — 가진 번호들. mine 이 없으면 내 것은 싣지 않는다.
-- 답: {"mine": {"now": {조각: 번호}, "changed": {조각: {version, data, at}}} | null, "others": {"<계정>": {"now", "changed"}}}.
CREATE OR REPLACE FUNCTION public.office_session_acts_read(p_session_token TEXT, p_user_id TEXT, p_ask JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user TEXT := public.office_person(p_session_token, false);
  v_ask JSONB := CASE WHEN jsonb_typeof(p_ask) = 'object' THEN p_ask ELSE '{}'::JSONB END;
  v_mine JSONB; v_others JSONB := '{}'::JSONB; v_now JSONB; v_changed JSONB; v_left INTEGER := 2000000; w RECORD; a RECORD;
BEGIN
  IF p_user_id IS NULL OR p_user_id <> v_user THEN
    RAISE EXCEPTION '로그인한 계정이 달라요.' USING ERRCODE = '22023';
  END IF;
  FOR w IN
    SELECT 0 AS turn, v_user AS id, v_ask->'mine' AS have WHERE jsonb_typeof(v_ask->'mine') = 'object'
    UNION ALL
    SELECT 1, o.key, o.value FROM (
      SELECT e.key, e.value FROM jsonb_each(CASE WHEN jsonb_typeof(v_ask->'others') = 'object' THEN v_ask->'others' ELSE '{}'::JSONB END) e ORDER BY e.key LIMIT 40) o
      WHERE jsonb_typeof(o.value) = 'object' AND public.office_can_enter(o.key)
    ORDER BY 1, 2
  LOOP
    v_now := '{}'::JSONB; v_changed := '{}'::JSONB;
    FOR a IN
      SELECT t.piece, t.version, t.edited_at, w.have->t.piece IS DISTINCT FROM to_jsonb(t.version) AS fresh,
        CASE WHEN w.have->t.piece IS DISTINCT FROM to_jsonb(t.version) THEN t.data END AS data
      FROM public.office_acts t
      WHERE t.user_id = w.id AND (w.turn = 0 OR t.piece IN ('look', 'wear')
        OR t.piece = (SELECT l.data::JSONB->>'outfit' FROM public.office_acts l WHERE l.user_id = w.id AND l.piece = 'look'))
      ORDER BY t.piece <> 'look', t.piece
    LOOP
      v_now := v_now || jsonb_build_object(a.piece, a.version);
      IF a.fresh AND v_left > 0 THEN
        v_changed := v_changed || jsonb_build_object(a.piece, jsonb_build_object('version', a.version, 'data', a.data, 'at', a.edited_at));
        v_left := v_left - COALESCE(length(a.data), 0);
      END IF;
    END LOOP;
    IF w.turn = 0 THEN v_mine := jsonb_build_object('now', v_now, 'changed', v_changed);
    ELSE v_others := v_others || jsonb_build_object(w.id, jsonb_build_object('now', v_now, 'changed', v_changed));
    END IF;
  END LOOP;
  RETURN jsonb_build_object('mine', v_mine, 'others', v_others);
END $$;

COMMENT ON FUNCTION public.office_session_acts_read(TEXT, TEXT, JSONB) IS '세션 토큰으로 호출자를 확정한 뒤 자기 액팅 전부와, 사무실에 들어올 수 있는 동료의 지금 입은 액팅(look · wear · 그 벌)의 번호 · 번호가 다른 것의 본문을 돌려주는 공개 래퍼.';

-- ── 3) 저장 ────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.office_session_acts_save(p_session_token TEXT, p_user_id TEXT, p_piece TEXT, p_expected INTEGER, p_data TEXT, p_at TIMESTAMPTZ)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); k public.office_acts; v_at TIMESTAMPTZ; v_version INTEGER; v_good BOOLEAN := false;
BEGIN
  IF p_user_id IS NULL OR p_user_id <> v_user THEN
    RAISE EXCEPTION '내 것만 저장할 수 있어요.' USING ERRCODE = '22023';
  END IF;
  IF p_piece IS NULL OR p_piece !~ '^(look|wear|o-[a-z0-9]{1,16})$' OR p_expected IS NULL OR p_expected < 0 THEN
    RAISE EXCEPTION '저장할 내용의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  IF length(p_data) > (CASE WHEN p_piece = 'look' THEN 500 ELSE 1000000 END) THEN
    RAISE EXCEPTION '그림이 너무 많아 계정에 저장하지 못했어요.' USING ERRCODE = '22023';
  END IF;
  IF p_piece = 'look' THEN
    BEGIN
      v_good := COALESCE(p_data::JSONB->>'outfit' ~ '^o-[a-z0-9]{1,16}$', false);
    EXCEPTION WHEN OTHERS THEN v_good := false;
    END;
  ELSE
    v_good := p_data IS NULL OR (length(p_data) >= 4 AND length(p_data) % 4 = 0 AND p_data ~ '^[A-Za-z0-9+/]+={0,2}$');
  END IF;
  IF NOT v_good THEN
    RAISE EXCEPTION '저장할 내용의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  -- 시계가 앞선 PC 가 늘 이기지 않게 앞날은 지금으로 낮춘다. 모르면(NULL) 그대로 모른다(LEAST 는 NULL 을 건너뛰므로 따로 본다).
  v_at := CASE WHEN p_at IS NULL THEN NULL ELSE LEAST(p_at, now()) END;
  SELECT * INTO k FROM public.office_acts t WHERE t.user_id = v_user AND t.piece = p_piece FOR UPDATE;
  IF NOT FOUND THEN
    IF p_expected <> 0 THEN
      RAISE EXCEPTION '다른 곳에서 먼저 바뀌었어요.' USING ERRCODE = 'PT409';
    END IF;
    DELETE FROM public.office_acts t WHERE t.user_id = v_user AND t.data IS NULL AND t.updated_at < now() - interval '90 days';
    IF (SELECT count(*) FROM public.office_acts t WHERE t.user_id = v_user) >= 60 THEN
      RAISE EXCEPTION '액팅을 보관하는 옷이 너무 많아요.' USING ERRCODE = '22023';
    END IF;
    -- 두 PC 가 같은 때 처음으로 올리면 하나만 들어가고 다른 하나는 충돌이다.
    INSERT INTO public.office_acts(user_id, piece, version, data, edited_at) VALUES (v_user, p_piece, 1, p_data, v_at)
      ON CONFLICT (user_id, piece) DO NOTHING;
    IF NOT FOUND THEN
      RAISE EXCEPTION '다른 곳에서 먼저 바뀌었어요.' USING ERRCODE = 'PT409';
    END IF;
    RETURN jsonb_build_object('version', 1, 'at', v_at);
  END IF;
  IF k.data IS NOT DISTINCT FROM p_data THEN RETURN jsonb_build_object('version', k.version, 'at', k.edited_at); END IF;
  IF k.version <> p_expected THEN
    RAISE EXCEPTION '다른 곳에서 먼저 바뀌었어요.' USING ERRCODE = 'PT409';
  END IF;
  UPDATE public.office_acts t SET version = t.version + 1, data = p_data, edited_at = v_at, updated_at = now()
    WHERE t.user_id = v_user AND t.piece = p_piece
    RETURNING t.version INTO v_version;
  RETURN jsonb_build_object('version', v_version, 'at', v_at);
END $$;

COMMENT ON FUNCTION public.office_session_acts_save(TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ) IS '세션 토큰으로 호출자를 확정한 뒤 자기 액팅 한 조각을 저장하거나 지우는 공개 래퍼. 번호가 어긋나면 PT409, 남의 것 · 모양 · 크기 · 조각 수는 22023.';

-- ── 4) 실행 권한: 래퍼만 연다 ──────────────────────────────────────────────

DO $$ DECLARE role_name TEXT; signature TEXT; BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.office_session_acts_read(TEXT, TEXT, JSONB)',
    'public.office_session_acts_save(TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ)'] LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || signature || ' FROM PUBLIC';
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', signature, role_name);
        IF signature LIKE 'public.office_session_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I', signature, role_name); END IF;
      END IF;
    END LOOP;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
