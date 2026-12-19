-- 사무실 '내 캐릭터' 보관 — 옷장 · 동작 · 시선 · 기록을 계정에 저장하는 서버 글 (v1.170.0)
-- 이 파일: DEVLOG/migrations/2026-12-20-office-kit.sql
--
-- 배경: 옷장 · 동작 · 시선 · 기록은 v1.169.0 까지 이 PC 의 앱 안 저장소에만 있었다(계정마다). 한솔 결정 10: "계정에 저장 — 다른 PC 에서도 같게".
--   앱은 이 PC 의 저장소를 그대로 두고(바로 열리는 사본), 그 글을 계정에 한 벌 더 올려 두고 다른 PC 에서 받아 맞춘다.
--   맞추는 규칙(처음이면 올리기 · 둘 다 있으면 고친 때가 늦은 쪽, 덮이는 쪽은 그 PC 에 한 벌 남기기 · 확실하지 않으면 묻기)은 앱의 것이다
--   (src/features/office/domain/officeKitMerge.ts). 서버는 번호를 지키고(어긋나면 PT409) 크기를 막을 뿐이다.
--
-- 이 파일이 만드는 것:
--   표 office_kit — 한 사람의 한 갈래(part)에 한 줄. part 는 'closet'(옷장) · 'motion'(동작) · 'eyes'(시선) · 'records'(기록) 넷뿐이다.
--     data 는 앱의 저장소 글(JSON)을 메인 프로세스가 deflate(raw)로 줄여 base64 로 적은 것이다. 서버는 글을 풀어 보지 않는다.
--     version 은 저장할 때마다 하나 는다(처음 1). edited_at 은 앱이 적은 '고친 때'(모르면 NULL, 앞날이면 지금으로 낮춘다).
--   래퍼 office_session_kit_read(TEXT, TEXT, JSONB) — 내 줄의 번호 전부(now)와, have 의 번호와 다른 줄의 본문(changed).
--   래퍼 office_session_kit_save(TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ) — 한 갈래를 저장한다. p_expected 는 앱이 마지막으로 본 번호(없으면 0).
--     값이 그대로면 아무것도 쓰지 않고 지금 번호로 답한다(번호가 어긋나도 — 같은 것을 두 번 보낸 것이다).
-- 있던 표 · 함수 · 정책 · 트리거 · publication 은 하나도 고치지 않는다(office_session_sync 도 다시 짓지 않는다).
--
-- 권한(서버가 정한다 — 화면의 감추기는 노출용이다):
--   읽기 · 저장 모두 사무실에 들어올 수 있는 사람(명단 + 주인)이 **자기 것만**. 주인도 남의 것은 읽지도 고치지도 못한다. 남의 것(p_user_id 가 나와 다름)은 22023.
--   명단 밖 · 세션 없음은 office_person 이 내는 42501 이다(앱은 이것을 '명단에서 빠짐'으로 읽는다). 번호가 어긋나면 PT409(같은 사람의 다른 PC).
--   한 갈래의 크기(base64 글자 수): closet 3,000,000 · motion 3,000,000 · eyes 200,000 · records 400,000. 넘거나 모양이 틀리면 22023
--   (앱은 그 갈래를 이 PC 에만 두고 까닭을 보인다). 실제 크기(2026-12-19 잰 것): 예시 동작 넷 약 3.7KB, 48칸 × 다섯 동작 × 네 방향을 모두
--   손으로 그린 동작 약 275KB, 옷 한 벌 약 2~8KB, 시선 · 기록 수 KB.
-- 경계(CLAUDE.md 필수 규칙 7 · 10 · 11): 표는 anon/authenticated 직접 권한 없음(RLS 켜고 정책 0개 + 권한 회수). 닿는 길은 세션 토큰 래퍼 둘뿐이다.
--   신호(트리거)도 publication 도 없다 — 앱은 사무실을 열 때와 '내 캐릭터' 패널을 열 때 다시 읽는다(남의 PC 를 깨우지 않는다).
--   함수 안의 UPDATE 는 모두 WHERE 가 있다(safeupdate).
--
-- 여러 번 실행해도 같은 결과다. 순수한 SQL 한 묶음이다(BEGIN · COMMIT 없음).
-- 실행 순서: 2026-12-14-office-together.sql(office_person · office_can_enter · office_owner_id 를 쓴다) → … → 2026-12-19-office-sticky-retention.sql → 이 파일.
--   앞 파일들을 다시 실행해도 이 파일은 다시 실행하지 않아도 된다(앞 파일들은 이 표와 두 래퍼를 건드리지 않는다).
--   이 파일을 다시 실행해도 저장된 줄은 그대로다.
-- 서버 글이 먼저, 앱 배포가 나중이 좋다. 새 앱은 이 글이 없는 서버에서 not-ready(42883 · PGRST202)를 받고 예전처럼 이 PC 에만 저장한다
--   (화면: '서버에 계정 저장 자리가 아직 없어 이 PC에만 저장돼요.'). 사무실을 닫지는 않는다.
-- 운영 적용: 2026-12-19 20261219074110(예행 → 적용 → 확인. 두 파일을 한 묶음으로 예행해 끝에서 되돌렸고, 적용 뒤 함수 본문이 이 파일과 같은 것을 md5 로 보고 확인 글을 다시 돌렸다).
-- 되돌리기(이 파일이 만든 것만 지운다 — 지우기 전에 남길 것: SELECT user_id, part, version, length(data), edited_at FROM public.office_kit;):
--   DROP FUNCTION IF EXISTS public.office_session_kit_read(TEXT, TEXT, JSONB);
--   DROP FUNCTION IF EXISTS public.office_session_kit_save(TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ);
--   DROP TABLE IF EXISTS public.office_kit;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- ── 1) 표 ──────────────────────────────────────────────────────────────────

-- 한 사람의 한 갈래에 한 줄. 없으면 그 갈래를 계정에 올린 적이 없는 것이다. users FK 는 두지 않는다(있던 표들과 같다).
CREATE TABLE IF NOT EXISTS public.office_kit (
  user_id    TEXT NOT NULL CHECK (length(user_id) BETWEEN 1 AND 200),
  part       TEXT NOT NULL CHECK (part IN ('closet', 'motion', 'eyes', 'records')),
  version    INTEGER NOT NULL CHECK (version >= 1),
  data       TEXT NOT NULL CHECK (length(data) BETWEEN 4 AND 3000000 AND length(data) % 4 = 0 AND data ~ '^[A-Za-z0-9+/]+={0,2}$'),
  edited_at  TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, part)
);

COMMENT ON TABLE public.office_kit IS '사무실 내 캐릭터 보관(옷장 · 동작 · 시선 · 기록)의 계정 사본. 앱 저장소 글을 deflate(raw) + base64 로 적는다. 자기 것만 세션 토큰 래퍼로 읽고 쓴다.';
COMMENT ON COLUMN public.office_kit.edited_at IS '앱이 적은 고친 때(모르면 NULL). 둘 다 고쳐졌을 때 늦은 쪽을 고르는 데만 쓴다.';

ALTER TABLE public.office_kit ENABLE ROW LEVEL SECURITY;

DO $$ DECLARE role_name TEXT; BEGIN
  EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE public.office_kit FROM PUBLIC';
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.office_kit FROM %I', role_name);
    END IF;
  END LOOP;
END $$;

-- ── 2) 읽기 ────────────────────────────────────────────────────────────────

-- p_have: {"closet": 3, "motion": 1, …} — 앱이 이미 가진 번호. 번호가 다른 갈래만 본문을 싣는다(없는 갈래는 now 에도 없다).
CREATE OR REPLACE FUNCTION public.office_session_kit_read(p_session_token TEXT, p_user_id TEXT, p_have JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); v_have JSONB;
BEGIN
  IF p_user_id IS NULL OR p_user_id <> v_user THEN
    RAISE EXCEPTION '내 것만 읽을 수 있어요.' USING ERRCODE = '22023';
  END IF;
  v_have := CASE WHEN jsonb_typeof(p_have) = 'object' THEN p_have ELSE '{}'::JSONB END;
  RETURN jsonb_build_object(
    'now', (SELECT COALESCE(jsonb_object_agg(k.part, k.version), '{}'::JSONB) FROM public.office_kit k WHERE k.user_id = v_user),
    'changed', (SELECT COALESCE(jsonb_object_agg(k.part, jsonb_build_object('version', k.version, 'data', k.data, 'at', k.edited_at)), '{}'::JSONB)
      FROM public.office_kit k WHERE k.user_id = v_user AND v_have->k.part IS DISTINCT FROM to_jsonb(k.version)));
END $$;

COMMENT ON FUNCTION public.office_session_kit_read(TEXT, TEXT, JSONB) IS '세션 토큰으로 호출자를 확정한 뒤 자기 내 캐릭터 보관(옷장 · 동작 · 시선 · 기록)의 번호와, 번호가 다른 것의 본문을 돌려주는 공개 래퍼.';

-- ── 3) 저장 ────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.office_session_kit_save(p_session_token TEXT, p_user_id TEXT, p_part TEXT, p_expected INTEGER, p_data TEXT, p_at TIMESTAMPTZ)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); k public.office_kit; v_limit INTEGER; v_at TIMESTAMPTZ; v_version INTEGER;
BEGIN
  IF p_user_id IS NULL OR p_user_id <> v_user THEN
    RAISE EXCEPTION '내 것만 저장할 수 있어요.' USING ERRCODE = '22023';
  END IF;
  v_limit := CASE p_part WHEN 'closet' THEN 3000000 WHEN 'motion' THEN 3000000 WHEN 'eyes' THEN 200000 WHEN 'records' THEN 400000 END;
  IF v_limit IS NULL OR p_expected IS NULL OR p_expected < 0 OR p_data IS NULL THEN
    RAISE EXCEPTION '저장할 내용의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  IF length(p_data) > v_limit THEN
    RAISE EXCEPTION '너무 커서 계정에 저장하지 못했어요.' USING ERRCODE = '22023';
  END IF;
  IF length(p_data) < 4 OR length(p_data) % 4 <> 0 OR p_data !~ '^[A-Za-z0-9+/]+={0,2}$' THEN
    RAISE EXCEPTION '저장할 내용의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  -- 시계가 앞선 PC 가 늘 이기지 않게 앞날은 지금으로 낮춘다. 모르면(NULL) 그대로 모른다(LEAST 는 NULL 을 건너뛰므로 따로 본다).
  v_at := CASE WHEN p_at IS NULL THEN NULL ELSE LEAST(p_at, now()) END;
  SELECT * INTO k FROM public.office_kit t WHERE t.user_id = v_user AND t.part = p_part FOR UPDATE;
  IF NOT FOUND THEN
    IF p_expected <> 0 THEN
      RAISE EXCEPTION '다른 곳에서 먼저 바뀌었어요.' USING ERRCODE = 'PT409';
    END IF;
    -- 두 PC 가 같은 때 처음으로 올리면 하나만 들어가고 다른 하나는 충돌이다.
    INSERT INTO public.office_kit(user_id, part, version, data, edited_at) VALUES (v_user, p_part, 1, p_data, v_at)
      ON CONFLICT (user_id, part) DO NOTHING;
    IF NOT FOUND THEN
      RAISE EXCEPTION '다른 곳에서 먼저 바뀌었어요.' USING ERRCODE = 'PT409';
    END IF;
    RETURN jsonb_build_object('version', 1, 'at', v_at);
  END IF;
  IF k.data = p_data THEN RETURN jsonb_build_object('version', k.version, 'at', k.edited_at); END IF;
  IF k.version <> p_expected THEN
    RAISE EXCEPTION '다른 곳에서 먼저 바뀌었어요.' USING ERRCODE = 'PT409';
  END IF;
  UPDATE public.office_kit t SET version = t.version + 1, data = p_data, edited_at = v_at, updated_at = now()
    WHERE t.user_id = v_user AND t.part = p_part
    RETURNING t.version INTO v_version;
  RETURN jsonb_build_object('version', v_version, 'at', v_at);
END $$;

COMMENT ON FUNCTION public.office_session_kit_save(TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ) IS '세션 토큰으로 호출자를 확정한 뒤 자기 내 캐릭터 보관 한 갈래를 저장하는 공개 래퍼. 번호가 어긋나면 PT409, 남의 것 · 모양 · 크기는 22023.';

-- ── 4) 실행 권한: 래퍼만 연다 ──────────────────────────────────────────────

DO $$ DECLARE role_name TEXT; signature TEXT; BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.office_session_kit_read(TEXT, TEXT, JSONB)',
    'public.office_session_kit_save(TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ)'] LOOP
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
