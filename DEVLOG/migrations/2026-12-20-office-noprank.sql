-- 사무실 '장난 받지 않기'를 계정에도 적는 서버 글 (v1.170.0)
-- 이 파일: DEVLOG/migrations/2026-12-20-office-noprank.sql
--
-- 배경: '장난 받지 않기'(남이 나를 들거나 손을 잡거나 내 의자를 끌지 못하게 — 인사만 받는다)는 v1.169.0 까지 이 PC 의 설정에만 있었고, 사무실을
--   보는 동안에만 실시간 통로의 표시(j)로 남에게 알려졌다. 그래서 사무실 창을 닫고 앱만 켜 둔 사람(남의 화면에는 자기 자리에 앉아 일하는 모습으로
--   보인다)의 설정은 남이 알 길이 없어 의자를 끌 수 있었다. 한솔 결정 7: 앱만 켜 둔 사람도 그 설정으로 보호한다.
--
-- 더하는 것:
--   office_people 의 없어도 되는 칸 noprank BOOLEAN — NULL 은 '계정에 적은 적 없음'(옛 앱만 쓴 사람), true 는 켬, false 는 끔.
--   래퍼 office_session_noprank_set(TEXT, TEXT, BOOLEAN) — 자기 것만. 값이 그대로면 아무것도 쓰지 않는다(신호도 없다). 답은 {"on": 그 값}.
-- 다시 만드는 것:
--   office_session_sync(TEXT, JSONB) — 2026-12-18-office-guest-art.sql 의 것에서 하나만 다르다: 묻는 앱(have 에 "noprank": true)에게만 'noprank' 칸을
--     붙인다 — 사무실에 들어올 수 있는 사람 가운데 계정에 적은 사람의 { 계정 id: 켬/끔 }(작아서 늘 전부. 적은 적 없는 사람은 없다 — 앱은 '끔'과
--     '적은 적 없음'을 갈라 본다: 적은 적이 없으면 그 PC 의 설정을 한 번 올리고, 적혀 있으면 따른다). 묻지 않은 앱(v1.169.0 까지)의 답은 앞 글과
--     글자 하나 다르지 않다.
--
-- 권한(서버가 정한다 — 화면의 감추기는 노출용이다):
--   설정은 사무실에 들어올 수 있는 사람(명단 + 주인)이 자기 것만 바꾼다. 주인도 남의 것은 못 바꾼다 — 남의 것(p_user_id 가 나와 다름)은 22023.
--   명단 밖 · 세션 없음은 office_person 이 내는 42501 이다(앱은 이것을 '명단에서 빠짐'으로 읽는다).
--   읽기는 맞추기의 답으로만 — 들어올 수 있는 사람이 모두 본다(남의 의자를 끌지 말지를 그 사람의 화면이 정하므로).
-- 경계(CLAUDE.md 필수 규칙 7 · 10 · 11): 새 표는 없다. 래퍼만 anon/authenticated/service_role 에 연다. 충돌을 낼 일이 없다(같은 값을 두 번 보내도 그대로다).
--   함수 안의 UPDATE 는 WHERE 가 있다(safeupdate).
-- 신호: 고치는 문장은 하나(office_people UPDATE)이고, 있던 statement 트리거 office_people_notify 가 내용 없는 신호 하나('office-scene-changed')를 낸다 —
--   보는 사람들이 다시 맞춰 새 값을 읽는다. statement 트리거는 고친 줄이 없어도 신호를 내므로 값이 그대로면 그 문장을 건너뛴다.
--
-- 여러 번 실행해도 같은 결과다. 순수한 SQL 한 묶음이다(BEGIN · COMMIT 없음).
-- 실행 순서: … → 2026-12-18-office-guest-art.sql → 2026-12-19-office-sticky-retention.sql → 이 파일(2026-12-20-office-kit.sql 과는 서로 닿지 않는다 — 어느 쪽이 먼저여도 된다).
--   **together · titles · desk-fun · guest-art 글 가운데 하나라도 다시 실행하면 그 뒤에 이 파일도 다시 실행한다**(맞추기가 noprank 를 모르는 것으로
--   되돌아간다. 표의 칸과 값은 남는다 — 그동안 새 앱은 앱만 켠 동료의 설정을 모르는 것으로 본다(v1.169.0 과 같다)).
-- 서버 글이 먼저, 앱 배포가 나중이 좋다. 이 글이 없는 서버에서 새 앱은 앱만 켠 동료의 설정을 모른 채 예전처럼 동작하고(의자를 끌 수 있다),
--   내 설정을 계정에 올리지 못해도(not-ready) 아무것도 알리지 않고 이 PC 의 설정과 실시간 표시는 그대로 쓴다.
-- 운영 적용: 2026-12-19 20261219074135(예행 → 적용 → 확인. 두 파일을 한 묶음으로 예행해 끝에서 되돌렸고, 적용 뒤 함수 본문이 이 파일과 같은 것을 md5 로 보고 확인 글을 다시 돌렸다).
-- 되돌리기(이 파일이 만든 것만 — 지우기 전에 남길 것: SELECT user_id, noprank FROM public.office_people WHERE noprank IS NOT NULL;):
--   DROP FUNCTION IF EXISTS public.office_session_noprank_set(TEXT, TEXT, BOOLEAN);
--   그 뒤 2026-12-18-office-guest-art.sql 을 다시 실행한다(맞추기가 앞 글의 것으로 돌아간다). 칸은 남겨도 된다 — 지우려면
--   ALTER TABLE public.office_people DROP COLUMN IF EXISTS noprank;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- ── 1) 칸 ──────────────────────────────────────────────────────────────────

ALTER TABLE public.office_people ADD COLUMN IF NOT EXISTS noprank BOOLEAN;
COMMENT ON COLUMN public.office_people.noprank IS '장난 받지 않기(남이 들기 · 손잡기 · 의자 끌기를 못 함). NULL 은 계정에 적은 적 없음. 자기 것만 office_session_noprank_set 으로 바꾼다.';

-- ── 2) 설정 바꾸기 ──────────────────────────────────────────────────────────

-- 내 '장난 받지 않기'를 p_on 으로 둔다. p_user_id 는 나여야 한다(주인도 남의 것은 못 바꾼다).
CREATE OR REPLACE FUNCTION public.office_session_noprank_set(p_session_token TEXT, p_user_id TEXT, p_on BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); v_was BOOLEAN;
BEGIN
  IF p_user_id IS NULL OR p_on IS NULL THEN
    RAISE EXCEPTION '설정의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  IF p_user_id <> v_user THEN
    RAISE EXCEPTION '내 설정만 바꿀 수 있어요.' USING ERRCODE = '22023';
  END IF;
  -- 줄을 먼저 마련하고(넣기에는 신호가 없다) 고친다. 값이 그대로면 고치는 문장을 건너뛴다(그 문장만으로도 신호가 나간다).
  INSERT INTO public.office_people(user_id) VALUES (v_user) ON CONFLICT (user_id) DO NOTHING;
  SELECT t.noprank INTO v_was FROM public.office_people t WHERE t.user_id = v_user FOR UPDATE;
  IF v_was IS DISTINCT FROM p_on THEN
    UPDATE public.office_people t SET noprank = p_on, updated_at = now() WHERE t.user_id = v_user;
  END IF;
  RETURN jsonb_build_object('on', p_on);
END $$;

COMMENT ON FUNCTION public.office_session_noprank_set(TEXT, TEXT, BOOLEAN) IS '세션 토큰으로 호출자를 확정한 뒤 자기 장난 받지 않기 설정만 바꾸는 공개 래퍼. 남의 것은 22023.';

-- ── 3) 맞추기: 묻는 앱에게만 '장난 받지 않기'를 켠 사람들 ──────────────────

-- 2026-12-18-office-guest-art.sql 의 것에서 끝의 한 줄(noprank)만 다르다(위의 머리말).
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
      'changed', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'data', a.data)
          || CASE WHEN a.side IS NULL THEN '{}'::JSONB ELSE jsonb_build_object('side', a.side) END
          || CASE WHEN a.back IS NULL THEN '{}'::JSONB ELSE jsonb_build_object('back', a.back) END ORDER BY a.id), '[]'::JSONB) FROM public.office_arts a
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
  ) || CASE WHEN jsonb_typeof(v_have->'deco') = 'object' THEN jsonb_build_object('deco', public.office_deco_page(v_access->'people', v_have->'deco')) ELSE '{}'::JSONB END
    || CASE WHEN v_have->'noprank' = 'true'::JSONB THEN jsonb_build_object('noprank', (SELECT COALESCE(jsonb_object_agg(p.user_id, p.noprank), '{}'::JSONB)
      FROM public.office_people p WHERE p.noprank IS NOT NULL AND jsonb_typeof(v_access->'people') = 'array' AND v_access->'people' ? p.user_id)) ELSE '{}'::JSONB END;
END $$;

-- ── 4) 실행 권한: 래퍼만 연다 ──────────────────────────────────────────────

DO $$ DECLARE role_name TEXT; signature TEXT; BEGIN
  FOREACH signature IN ARRAY ARRAY['public.office_session_noprank_set(TEXT, TEXT, BOOLEAN)', 'public.office_session_sync(TEXT, JSONB)'] LOOP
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
