-- 사무실 모니터 낙서의 또렷한 판(v1.163.0) — 256 × 144점
-- 이 파일: DEVLOG/migrations/2026-12-17-office-doodle-fine.sql
--
-- 하는 일: 표 office_doodles 에 없어도 되는 칸 fine 을 더하고(옛 앱이 읽는 128 × 72 의 data 는 그대로, 옆에 함께 적는다 — 또렷한 책상 소품
--   2026-12-15-office-desk-fine.sql 과 같은 방식), 다섯 인자의 저장 함수를 더하고, 넷 인자의 것과 맞추기의 안쪽 함수를 다시 만든다.
--   글의 모양은 data 와 같다: 색 표 255칸 + 점마다 1바이트의 base64, (765 + 256×144) 바이트 = 50,172자, 채움 글자 없음.
-- 만드는 것: 칸 office_doodles.fine, 래퍼 office_session_doodle_save(TEXT, TEXT, INTEGER, TEXT, TEXT)
-- 다시 만드는 것: office_session_doodle_save(TEXT, TEXT, INTEGER, TEXT) — 옛 앱이 그리면 fine 을 비운다(옛 앱의 그림이 이긴다. data 가 이미 그대로면
--   아무것도 쓰지 않는다 — 옛 앱은 fine 을 모르므로 data 가 같으면 바꾼 것이 없다), office_doodles_page(JSONB, JSONB) — 바뀐 것(번호가 다른 것)에
--   fine 이 있을 때만 그 칸을 싣는다(없는 낙서의 답은 예전과 글자 하나 다르지 않다. 번호가 같은 것은 여전히 아무것도 오지 않는다).
--   office_session_sync 는 다시 만들지 않는다(안쪽 함수만 고친다).
-- 권한 · 거절 번호 · 신호는 2026-12-16-office-desk-fun.sql 의 낙서와 같다: 22023 거절, PT409 충돌, 쓰는 문장 하나에 office-scene-changed 하나.
--   새 래퍼만 anon/authenticated/service_role 에 열고, 표에는 여전히 직접 권한이 없다.
--
-- 여러 번 실행해도 같은 결과다. 실행 순서: 2026-12-16-office-desk-fun.sql(운영 20261215012245) → 이 파일 → 2026-12-17-office-sticky-place.sql.
--   **desk-fun 을 다시 실행하면 이 파일도 다시 실행한다**(넷 인자의 함수와 안쪽 함수가 fine 을 모르는 것으로 되돌아간다 — 옛 앱이 그려도 fine 이
--   남아 새 앱에 옛 그림이 보이고, 맞추기에 fine 이 실리지 않는다. 칸에 든 것은 남는다).
-- 서버 글이 먼저, 앱 배포가 나중이다. 새 앱은 다섯 인자의 함수가 없는 서버에서는 넷 인자의 것으로 data 만 건다(electron/officeServerStore.ts).
-- 확인: DEVLOG/verification/2026-12-17-office-doodle-fine-smoke.sql · 되돌리기: DEVLOG/verification/2026-12-17-office-doodle-fine-rollback.sql
-- 운영 적용: 2026-12-15, 20261215052151(office_doodle_fine). 예행(이 글 + 확인 글 한 묶음)과 적용 뒤 확인 글 모두 'OFFICE DOODLE FINE SMOKE OK',
--   함수 본문 지문(md5)이 이 글과 같다.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- ── 1) 칸 ──────────────────────────────────────────────────────────────────

ALTER TABLE public.office_doodles ADD COLUMN IF NOT EXISTS fine TEXT
  CONSTRAINT office_doodles_fine_check CHECK (fine IS NULL OR (length(fine) = 50172 AND fine ~ '^[A-Za-z0-9+/]+$'));

-- ── 2) 맞추기에 실을 것 (누구에게도 EXECUTE 를 주지 않는다 — 래퍼 안에서만 부른다) ──────────

-- 2026-12-16-office-desk-fun.sql 의 것에 fine 만 더했다: 번호가 다른 것의 본문에, fine 이 있을 때만.
CREATE OR REPLACE FUNCTION public.office_doodles_page(p_people JSONB, p_have JSONB)
RETURNS JSONB LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'now', COALESCE(jsonb_object_agg(d.user_id, d.version), '{}'::JSONB),
    'changed', COALESCE(jsonb_object_agg(d.user_id, jsonb_build_object('by', d.drawn_by, 'at', d.drawn_at, 'data', d.data)
        || CASE WHEN d.fine IS NULL THEN '{}'::JSONB ELSE jsonb_build_object('fine', d.fine) END)
      FILTER (WHERE (p_have->d.user_id) IS DISTINCT FROM to_jsonb(d.version)), '{}'::JSONB))
  FROM public.office_doodles d WHERE p_people ? d.user_id
$$;

-- ── 3) 낙서 ────────────────────────────────────────────────────────────────

-- 옛 앱(v1.162.0)의 것. 검사와 차례는 desk-fun 의 것 그대로이고, 쓸 때 fine 을 비운다. data 가 이미 그대로면(답을 잃고 다시 보냈거나, 옛 앱이 고치지 않고
-- 다시 걸었다) 지금 것으로 답하고 아무것도 쓰지 않는다 — fine 도 그대로 남는다.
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
    INSERT INTO public.office_doodles(user_id, version, data, fine, drawn_by) VALUES (p_user_id, 1, p_data, NULL, v_user) RETURNING * INTO d;
  ELSE
    UPDATE public.office_doodles x SET version = x.version + 1, data = p_data, fine = NULL, drawn_by = v_user, drawn_at = now() WHERE x.user_id = p_user_id RETURNING x.* INTO d;
  END IF;
  RETURN jsonb_build_object('version', d.version, 'at', d.drawn_at);
END $$;

-- 새 앱(v1.163.0)의 것: data(옛 앱이 그릴 128 × 72)와 fine(256 × 144)을 함께 건다. p_data 가 null 이면 지운다(그때 p_fine 도 null 이어야 한다).
-- p_fine 이 null 이고 p_data 가 있으면 넷 인자의 것과 같다(또렷한 판이 없는 그림). 이미 그 내용이면(data 와 fine 이 둘 다 같다) 아무것도 쓰지 않는다.
CREATE OR REPLACE FUNCTION public.office_session_doodle_save(p_session_token TEXT, p_user_id TEXT, p_expected INTEGER, p_data TEXT, p_fine TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); d public.office_doodles;
BEGIN
  IF p_user_id IS NULL OR NOT public.office_can_enter(p_user_id) THEN
    RAISE EXCEPTION '사무실에 들어올 수 있는 사람의 모니터에만 그릴 수 있어요.' USING ERRCODE = '22023';
  END IF;
  IF p_expected IS NULL OR p_expected < 0 OR (p_data IS NOT NULL AND (length(p_data) <> 13308 OR p_data !~ '^[A-Za-z0-9+/]+$'))
    OR (p_fine IS NOT NULL AND (p_data IS NULL OR length(p_fine) <> 50172 OR p_fine !~ '^[A-Za-z0-9+/]+$')) THEN
    RAISE EXCEPTION '저장할 낙서의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('public.office_doodles'), hashtext(p_user_id));
  SELECT * INTO d FROM public.office_doodles x WHERE x.user_id = p_user_id FOR UPDATE;
  IF d.data IS NOT DISTINCT FROM p_data AND d.fine IS NOT DISTINCT FROM p_fine THEN
    RETURN jsonb_build_object('version', COALESCE(d.version, 0), 'at', d.drawn_at);
  END IF;
  IF COALESCE(d.version, 0) <> p_expected THEN
    RAISE EXCEPTION '그사이 다른 사람이 먼저 그렸어요.' USING ERRCODE = 'PT409';
  END IF;
  IF p_data IS NULL AND v_user NOT IN (p_user_id, d.drawn_by, public.office_owner_id()) THEN
    RAISE EXCEPTION '낙서는 자리 주인과 그린 사람만 지울 수 있어요.' USING ERRCODE = '22023';
  END IF;
  IF d.user_id IS NULL THEN
    INSERT INTO public.office_doodles(user_id, version, data, fine, drawn_by) VALUES (p_user_id, 1, p_data, p_fine, v_user) RETURNING * INTO d;
  ELSE
    UPDATE public.office_doodles x SET version = x.version + 1, data = p_data, fine = p_fine, drawn_by = v_user, drawn_at = now() WHERE x.user_id = p_user_id RETURNING x.* INTO d;
  END IF;
  RETURN jsonb_build_object('version', d.version, 'at', d.drawn_at);
END $$;

-- ── 4) 실행 권한: 래퍼만 연다 ──────────────────────────────────────────────

DO $$ DECLARE role_name TEXT; signature TEXT; BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.office_doodles_page(JSONB, JSONB)', 'public.office_session_doodle_save(TEXT, TEXT, INTEGER, TEXT)', 'public.office_session_doodle_save(TEXT, TEXT, INTEGER, TEXT, TEXT)'] LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || signature || ' FROM PUBLIC';
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', signature, role_name);
        IF signature LIKE 'public.office_session_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I', signature, role_name); END IF;
      END IF;
    END LOOP;
  END LOOP;
END $$;

COMMENT ON COLUMN public.office_doodles.fine IS '낙서의 또렷한 판(256 × 144점). data 는 옛 앱이 그릴 128 × 72 로 줄인 것이다. 옛 앱이 그리면 비워진다.';

NOTIFY pgrst, 'reload schema';
