-- 사무실 '손님도 그림 놓기'와 '세운 그림의 옆면 · 뒷면'의 서버 글 (v1.164.0)
-- 이 파일: DEVLOG/migrations/2026-12-18-office-guest-art.sql
--
-- 더하는 것:
--   office_arts 의 없어도 되는 칸 둘 — side(오른쪽에서 본 모습) · back(뒤에서 본 모습). 세워 두기(art-s…)에만 있고, 글의 모양과 길이는 data 와 같다.
--     없으면 그 쪽에서도 앞면(data)이 보인다. 왼쪽에서 본 모습은 앱이 side 를 좌우로 뒤집어 그린다.
--   office_people 의 없어도 되는 칸 둘 — deco(그 사람이 직접 그려 놓은 그림 묶음) · deco_version(0 이면 저장한 적 없음).
--     deco 의 모양: {"arts": [{"id","data","side"?,"back"?}, …6장까지], "items": [{"id","art","x","z","rot"}, …12개까지]}.
--     그림 한 장은 배치의 그림(office_arts)과 같은 모양 · 같은 길이 셈이다. items 는 배치의 가구(props)와 같은 이름 · 단위다(art 는 그 묶음의 그림 id).
--     한 사람의 묶음은 그 사람 것이다 — 두 사람의 art-s11-1 은 다른 그림이다(앱은 '<계정>/art-…' 를 열쇠로 그린다).
--   안쪽 함수 office_deco_clean(검사하고 정해진 모양으로 다시 적기) · office_deco_page(맞추기에 싣는 묶음), 래퍼 office_session_deco_save.
-- 다시 만드는 것:
--   office_session_scene_save(인자 여덟, 서명 · 권한 · 거절 번호 그대로) — 그림 원소의 side · back 을 받아 적는다.
--     새 앱은 세워 두기 그림의 원소에 side · back 칸을 늘 싣는다(없는 면은 JSON null). 원소에 칸이 있으면 그 값으로 바꾼다 — null 이면 비우고,
--     글이면 data 와 같은 길이 · 모양인지 보고 틀리면 22023. 바닥 그림(art-f…)에 칸이 있으면 null 만 받는다(글이면 22023).
--     칸이 없으면(v1.163.0 까지의 앱) 앞면(data)이 그대로일 때만 남기고, 앞면이 바뀌었으면 비운다(옛 앱이 고친 그림이 이긴다 — 또렷한 낙서의 fine 과
--     같은 규칙). 앞면이 같아도 옆면 · 뒷면이 달라지면 그 그림의 번호를 올리고 신호를 낸다. 셋 다 같으면 번호도 신호도 그대로다.
--   손님 묶음의 그림 원소는 새 앱만 쓴다: side · back 이 null 이거나 없으면 '없음'이다.
--   office_session_sync(TEXT, JSONB) — 2026-12-16-office-desk-fun.sql 의 것에서 둘만 다르다:
--     그림 원소에 side · back 이 있을 때만 싣는다(없는 그림의 답은 앞 글과 글자 하나 다르지 않다).
--     묻는 앱(have 에 'deco' 칸이 있는 앱)에게만 'deco' 칸을 붙인다. 묻지 않은 앱(v1.163.0 까지)의 답에는 그 칸이 아예 없다.
--
-- 권한(서버가 정한다 — 화면의 감추기는 노출용이다):
--   묶음 저장은 사무실에 들어올 수 있는 사람(명단 + 주인)이 자기 것만. 사무실의 주인은 남의 것도 저장한다(치우기용). 그 밖은 22023.
--   번호가 어긋나면 PT409(같은 사람의 다른 PC · 주인이 그사이 치움). 모양 · 한도 · 크기가 틀리면 22023. 값이 그대로면 아무것도 쓰지 않는다.
--   명단 밖 · 세션 없음은 office_person 이 내는 42501 이다(앱은 이것을 '명단에서 빠짐'으로 읽는다) · 충돌은 PT409 다.
-- 경계(CLAUDE.md 필수 규칙 7 · 10 · 11): 새 표는 없다. 래퍼만 anon/authenticated/service_role 에 열고, 안쪽 함수는 누구에게도 열지 않는다.
-- 신호: 묶음을 고치는 문장은 하나(office_people UPDATE)이고, 있던 statement 트리거 office_people_notify 가 내용 없는 신호 하나를 낸다.
--
-- 여러 번 실행해도 같은 결과다. 순수한 SQL 한 묶음이다(BEGIN · COMMIT 없음).
-- 실행 순서: … → 2026-12-16-office-desk-fun.sql → 2026-12-17-office-doodle-fine.sql → 2026-12-17-office-sticky-place.sql → 이 파일.
--   **together · titles · desk-fun 글 가운데 하나라도 다시 실행하면 그 뒤에 이 파일도 다시 실행한다**(맞추기가 옆면 · 뒷면과 손님 묶음이 없는 것으로,
--   together 면 배치 저장도 옆면 · 뒷면을 모르는 것으로 되돌아간다. 표의 칸과 값은 남는다).
-- 서버 글이 먼저, 앱 배포가 나중이다. 새 앱은 이 글이 없는 서버에서 손님의 꾸미기 단추를 보이지 않고, 옆면 · 뒷면은 서버에 남지 않는다(모르는 칸이라 버린다).
-- 확인: DEVLOG/verification/2026-12-18-office-guest-art-smoke.sql · 되돌리기: DEVLOG/verification/2026-12-18-office-guest-art-rollback.sql
-- 운영 적용: 2026-12-15 에 20261215095741 로 적용(apply_migration 'office_guest_art'). 적용 전 예행(이 파일 + 확인 글, 전부 되돌림)과 적용 뒤 확인 글 모두
--   'OFFICE GUEST ART SMOKE OK', 함수 다섯의 본문 지문(md5(prosrc))이 이 파일의 두 $$ 사이와 같고, 남은 것 없음 · 'idle in transaction' 0.
--   예행에서 확인 글의 신호 세기가 운영 서버의 신호 내용에 붙는 'id' 를 몰라 한 번 실패했다(확인 글만 고침, 서버 글은 그대로).

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- ── 1) 칸 ──────────────────────────────────────────────────────────────────

ALTER TABLE public.office_arts ADD COLUMN IF NOT EXISTS side TEXT CONSTRAINT office_arts_side_check
  CHECK (side IS NULL OR (id LIKE 'art-s%' AND length(side) = length(data) AND side ~ '^[A-Za-z0-9+/]+={0,2}$'));
ALTER TABLE public.office_arts ADD COLUMN IF NOT EXISTS back TEXT CONSTRAINT office_arts_back_check
  CHECK (back IS NULL OR (id LIKE 'art-s%' AND length(back) = length(data) AND back ~ '^[A-Za-z0-9+/]+={0,2}$'));
ALTER TABLE public.office_people ADD COLUMN IF NOT EXISTS deco_version INTEGER NOT NULL DEFAULT 0 CONSTRAINT office_people_deco_version_check CHECK (deco_version >= 0);
ALTER TABLE public.office_people ADD COLUMN IF NOT EXISTS deco JSONB CONSTRAINT office_people_deco_check
  CHECK (deco IS NULL OR (jsonb_typeof(deco) = 'object' AND octet_length(deco::TEXT) <= 420000));

COMMENT ON COLUMN public.office_arts.side IS '세워 두기 그림의 오른쪽에서 본 모습(data 와 같은 길이). 없으면 앞면이 보인다.';
COMMENT ON COLUMN public.office_arts.back IS '세워 두기 그림의 뒤에서 본 모습(data 와 같은 길이). 없으면 앞면이 보인다.';
COMMENT ON COLUMN public.office_people.deco IS '그 사람이 직접 그려 놓은 그림 묶음 {arts(6장까지), items(12개까지)}. 자기 것만 고치고, 사무실의 주인은 치운다.';
COMMENT ON COLUMN public.office_people.deco_version IS 'deco 를 저장할 때마다 하나 는다. 0 이면 저장한 적 없음.';

-- ── 2) 안쪽 함수 ───────────────────────────────────────────────────────────

-- 손님 그림 묶음을 검사해 정해진 모양으로 다시 적는다(모르는 칸은 버린다). 어긋나면 NULL.
-- 그림 한 장의 길이는 이름에 적힌 칸 수대로 정확히(가로 칸 × 세로 칸 × 4,096바이트를 글로 적은 길이 — 배치 저장과 같은 셈).
-- 한도(그림 6장 · 놓은 것 12개)는 앱의 src/shared/officeTogether.ts 의 OFFICE_GUEST_ARTS_MAX · OFFICE_GUEST_ITEMS_MAX 와 같다(테스트가 견준다).
CREATE OR REPLACE FUNCTION public.office_deco_clean(p_value JSONB)
RETURNS JSONB LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  v_art JSONB; v_item JSONB; v_id TEXT; v_data TEXT; v_len INTEGER; v_face TEXT; v_one JSONB;
  v_ids TEXT[] := ARRAY[]::TEXT[]; v_seen TEXT[] := ARRAY[]::TEXT[]; v_arts JSONB := '[]'::JSONB; v_items JSONB := '[]'::JSONB;
BEGIN
  IF jsonb_typeof(p_value) IS DISTINCT FROM 'object' OR octet_length(p_value::TEXT) > 420000
     OR jsonb_typeof(p_value->'arts') IS DISTINCT FROM 'array' OR jsonb_typeof(p_value->'items') IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_value->'arts') > 6 OR jsonb_array_length(p_value->'items') > 12 THEN
    RETURN NULL;
  END IF;
  FOR v_art IN SELECT value FROM jsonb_array_elements(p_value->'arts') LOOP
    IF jsonb_typeof(v_art) <> 'object' OR jsonb_typeof(v_art->'id') IS DISTINCT FROM 'string' OR jsonb_typeof(v_art->'data') IS DISTINCT FROM 'string' THEN RETURN NULL; END IF;
    v_id := v_art->>'id'; v_data := v_art->>'data';
    IF v_id !~ '^art-[sf][12][12]-[1-9][0-9]{0,5}$' OR v_id = ANY (v_ids) OR v_data !~ '^[A-Za-z0-9+/]+={0,2}$' THEN RETURN NULL; END IF;
    v_len := ceil(substr(v_id, 6, 1)::INTEGER * substr(v_id, 7, 1)::INTEGER * 4096 / 3.0)::INTEGER * 4;
    IF length(v_data) <> v_len THEN RETURN NULL; END IF;
    v_one := jsonb_build_object('id', v_id, 'data', v_data);
    -- 옆면 · 뒷면: 세워 두기만, 앞면과 같은 길이 · 같은 모양. null 은 없는 것이다.
    FOREACH v_face IN ARRAY ARRAY['side', 'back'] LOOP
      IF jsonb_typeof(v_art->v_face) = 'string' THEN
        IF substr(v_id, 5, 1) <> 's' OR length(v_art->>v_face) <> v_len OR (v_art->>v_face) !~ '^[A-Za-z0-9+/]+={0,2}$' THEN RETURN NULL; END IF;
        v_one := v_one || jsonb_build_object(v_face, v_art->>v_face);
      ELSIF jsonb_typeof(v_art->v_face) IS DISTINCT FROM 'null' AND v_art ? v_face THEN
        RETURN NULL;
      END IF;
    END LOOP;
    v_ids := v_ids || v_id;
    v_arts := v_arts || jsonb_build_array(v_one);
  END LOOP;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_value->'items') LOOP
    IF jsonb_typeof(v_item) <> 'object' OR jsonb_typeof(v_item->'id') IS DISTINCT FROM 'string' OR jsonb_typeof(v_item->'art') IS DISTINCT FROM 'string'
       OR jsonb_typeof(v_item->'x') IS DISTINCT FROM 'number' OR jsonb_typeof(v_item->'z') IS DISTINCT FROM 'number' OR jsonb_typeof(v_item->'rot') IS DISTINCT FROM 'number' THEN
      RETURN NULL;
    END IF;
    IF (v_item->>'id') !~ '^[A-Za-z0-9_-]{1,48}$' OR (v_item->>'id') = ANY (v_seen) OR NOT ((v_item->>'art') = ANY (v_ids))
       OR abs((v_item->>'x')::NUMERIC) > 1088 OR abs((v_item->>'z')::NUMERIC) > 1088 OR (v_item->>'rot') NOT IN ('0', '1', '2', '3') THEN
      RETURN NULL;
    END IF;
    v_seen := v_seen || (v_item->>'id');
    v_items := v_items || jsonb_build_array(jsonb_build_object('id', v_item->'id', 'art', v_item->'art', 'x', v_item->'x', 'z', v_item->'z', 'rot', v_item->'rot'));
  END LOOP;
  RETURN jsonb_build_object('arts', v_arts, 'items', v_items);
END $$;

-- 맞추기에 싣는 손님 묶음: 'now' 는 저장한 적 있는 사람의 번호, 'changed' 는 번호가 p_have 와 다른 사람의 묶음(null 이면 다 치운 것).
-- 사무실에 들어올 수 있는 사람(p_people)의 것만 싣는다 — 명단에서 빠진 사람의 그림은 보이지 않는다(줄은 남는다).
CREATE OR REPLACE FUNCTION public.office_deco_page(p_people JSONB, p_have JSONB)
RETURNS JSONB LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'now', COALESCE(jsonb_object_agg(p.user_id, p.deco_version), '{}'::JSONB),
    'changed', COALESCE(jsonb_object_agg(p.user_id, p.deco) FILTER (WHERE (p_have->p.user_id) IS DISTINCT FROM to_jsonb(p.deco_version)), '{}'::JSONB))
  FROM public.office_people p WHERE p.deco_version > 0 AND p_people ? p.user_id
$$;

-- ── 3) 손님 묶음 저장 ──────────────────────────────────────────────────────

-- p_user_id 의 묶음을 p_value 로 바꾼다(null 은 '다 치움'). p_expected 는 이 앱이 마지막으로 본 번호(저장한 적 없으면 0).
-- 값이 그대로면 아무것도 쓰지 않고 지금 번호로 답한다(번호가 어긋나도 — 같은 것을 두 번 보낸 것이다).
CREATE OR REPLACE FUNCTION public.office_session_deco_save(p_session_token TEXT, p_user_id TEXT, p_expected INTEGER, p_value JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); v_clean JSONB; p public.office_people; v_version INTEGER;
BEGIN
  IF p_user_id IS NULL OR p_expected IS NULL OR p_expected < 0 THEN
    RAISE EXCEPTION '저장할 그림의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  IF p_user_id <> v_user AND v_user <> public.office_owner_id() THEN
    RAISE EXCEPTION '내가 놓은 그림만 고칠 수 있어요.' USING ERRCODE = '22023';
  END IF;
  IF NOT public.office_can_enter(p_user_id) THEN
    RAISE EXCEPTION '고를 사람이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  IF p_value IS NOT NULL AND p_value <> 'null'::JSONB THEN
    v_clean := public.office_deco_clean(p_value);
    IF v_clean IS NULL THEN RAISE EXCEPTION '저장할 그림의 모양이 올바르지 않아요.' USING ERRCODE = '22023'; END IF;
  END IF;
  -- 줄을 먼저 마련하고(넣기에는 신호가 없다) 고친다: 신호는 고칠 때 한 번만 나간다. 치울 것도 없는데 빈 줄을 만들지는 않는다.
  IF v_clean IS NOT NULL THEN
    INSERT INTO public.office_people(user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;
  END IF;
  SELECT * INTO p FROM public.office_people t WHERE t.user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('version', 0); END IF;
  IF p.deco IS NOT DISTINCT FROM v_clean THEN RETURN jsonb_build_object('version', p.deco_version); END IF;
  IF p.deco_version <> p_expected THEN
    RAISE EXCEPTION '다른 곳에서 먼저 바뀌었어요.' USING ERRCODE = 'PT409';
  END IF;
  UPDATE public.office_people t SET deco_version = t.deco_version + 1, deco = v_clean, updated_at = now() WHERE t.user_id = p_user_id
    RETURNING t.deco_version INTO v_version;
  RETURN jsonb_build_object('version', v_version);
END $$;

COMMENT ON FUNCTION public.office_session_deco_save(TEXT, TEXT, INTEGER, JSONB) IS '세션 토큰으로 호출자를 확정한 뒤 자기(주인이면 누구의) 직접 그린 그림 묶음을 저장하는 공개 래퍼. 번호가 어긋나면 PT409.';

-- ── 4) 배치 저장: 그림의 옆면 · 뒷면을 받는다 ──────────────────────────────

-- 2026-12-14-office-together.sql 의 것에서 그림 한 장을 적는 곳만 다르다(위의 머리말).
CREATE OR REPLACE FUNCTION public.office_session_scene_save(
  p_session_token TEXT, p_expected_version INTEGER, p_request_id UUID, p_unanswered UUID[], p_format INTEGER, p_layout JSONB, p_arts JSONB, p_drop TEXT[])
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user TEXT := public.office_person(p_session_token, true);
  v_arts JSONB := COALESCE(NULLIF(p_arts, 'null'::JSONB), '[]'::JSONB);
  cur public.office_layout; v_next INTEGER; v_art JSONB; v_id TEXT; v_data TEXT; v_changed BOOLEAN;
  v_was TEXT; v_side TEXT; v_back TEXT;
BEGIN
  IF p_expected_version IS NULL OR p_expected_version < 0 OR p_request_id IS NULL OR COALESCE(array_length(p_unanswered, 1), 0) > 20
     OR p_format IS NULL OR p_format < 1
     OR p_layout IS NULL OR jsonb_typeof(p_layout) <> 'object' OR octet_length(p_layout::TEXT) > 400000
     OR p_layout->'version' IS DISTINCT FROM '1'::JSONB
     OR jsonb_typeof(p_layout->'rooms') IS DISTINCT FROM 'array' OR jsonb_array_length(p_layout->'rooms') < 1
     OR jsonb_typeof(p_layout->'props') IS DISTINCT FROM 'array' OR jsonb_typeof(p_layout->'wallItems') IS DISTINCT FROM 'array'
     OR jsonb_typeof(v_arts) <> 'array' THEN
    RAISE EXCEPTION '저장할 사무실 배치의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO cur FROM public.office_layout WHERE id = 1 FOR UPDATE;
  IF cur.request_id IS DISTINCT FROM p_request_id THEN
    IF COALESCE(cur.version, 0) <> p_expected_version AND NOT COALESCE(cur.request_id = ANY (p_unanswered), false) THEN
      RAISE EXCEPTION '다른 곳에서 먼저 바뀌었어요.' USING ERRCODE = 'PT409';
    END IF;
    IF cur.format > p_format THEN
      RAISE EXCEPTION '더 새로운 버전에서 저장한 사무실이에요. 앱을 업데이트한 뒤에 꾸며 주세요.' USING ERRCODE = '22023';
    END IF;
    v_next := COALESCE(cur.version, 0) + 1;
    v_changed := cur.version IS NULL OR cur.format <> p_format OR cur.layout <> p_layout OR COALESCE(array_length(p_unanswered, 1), 0) > 0;

    FOR v_art IN SELECT value FROM jsonb_array_elements(v_arts) LOOP
      v_id := v_art->>'id'; v_data := v_art->>'data';
      -- 크기가 이름에 적힌 규격과 정확히 같을 때만: 가로 칸 × 세로 칸 × 4,096바이트를 글로 적은 길이.
      IF v_id IS NULL OR v_id !~ '^art-[sf][12][12]-[1-9][0-9]{0,5}$' OR v_data IS NULL OR v_data !~ '^[A-Za-z0-9+/]+={0,2}$' THEN
        RAISE EXCEPTION '저장할 그림의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
      END IF;
      IF length(v_data) <> ceil(substr(v_id, 6, 1)::INTEGER * substr(v_id, 7, 1)::INTEGER * 4096 / 3.0)::INTEGER * 4 THEN
        RAISE EXCEPTION '저장할 그림의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
      END IF;
      -- 옆면 · 뒷면(v1.164.0): 원소에 칸이 있으면 그 값(null 이면 비움). 칸이 없으면(옛 앱) 앞면이 그대로일 때만 남기고, 바뀌었으면 비운다.
      v_was := NULL; v_side := NULL; v_back := NULL;
      SELECT a.data, a.side, a.back INTO v_was, v_side, v_back FROM public.office_arts a WHERE a.id = v_id;
      IF v_was IS DISTINCT FROM v_data THEN v_side := NULL; v_back := NULL; END IF;
      IF v_art ? 'side' THEN v_side := v_art->>'side'; END IF;
      IF v_art ? 'back' THEN v_back := v_art->>'back'; END IF;
      IF (v_side IS NOT NULL AND (substr(v_id, 5, 1) <> 's' OR length(v_side) <> length(v_data) OR v_side !~ '^[A-Za-z0-9+/]+={0,2}$'))
         OR (v_back IS NOT NULL AND (substr(v_id, 5, 1) <> 's' OR length(v_back) <> length(v_data) OR v_back !~ '^[A-Za-z0-9+/]+={0,2}$')) THEN
        RAISE EXCEPTION '저장할 그림의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
      END IF;
      INSERT INTO public.office_arts AS a (id, version, data, side, back) VALUES (v_id, v_next, v_data, v_side, v_back)
        ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version, data = EXCLUDED.data, side = EXCLUDED.side, back = EXCLUDED.back, updated_at = now()
        WHERE a.data IS DISTINCT FROM EXCLUDED.data OR a.side IS DISTINCT FROM EXCLUDED.side OR a.back IS DISTINCT FROM EXCLUDED.back;
      v_changed := v_changed OR FOUND;
    END LOOP;
    DELETE FROM public.office_arts WHERE id = ANY (COALESCE(p_drop, ARRAY[]::TEXT[]));
    v_changed := v_changed OR FOUND;
    IF (SELECT count(*) FROM public.office_arts) > 60 THEN
      RAISE EXCEPTION '그림은 60개까지 만들 수 있어요.' USING ERRCODE = '22023';
    END IF;

    IF cur.version IS NULL THEN
      INSERT INTO public.office_layout(id, version, request_id, format, layout, updated_by) VALUES (1, v_next, p_request_id, p_format, p_layout, v_user) ON CONFLICT (id) DO NOTHING;
      IF NOT FOUND THEN RAISE EXCEPTION '다른 곳에서 먼저 바뀌었어요.' USING ERRCODE = 'PT409'; END IF;
    ELSIF v_changed THEN
      UPDATE public.office_layout SET version = v_next, request_id = p_request_id, format = p_format, layout = p_layout, updated_by = v_user, updated_at = now() WHERE id = 1;
    END IF;
  END IF;
  RETURN (SELECT jsonb_build_object('version', t.version, 'savedAt', t.updated_at,
    'arts', (SELECT COALESCE(jsonb_object_agg(a.id, a.version), '{}'::JSONB) FROM public.office_arts a)) FROM public.office_layout t WHERE t.id = 1);
END $$;

-- ── 5) 맞추기: 그림의 옆면 · 뒷면과, 묻는 앱에게만 손님 묶음 ────────────────

-- 2026-12-16-office-desk-fun.sql 의 것에서 둘만 다르다(위의 머리말).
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
  ) || CASE WHEN jsonb_typeof(v_have->'deco') = 'object' THEN jsonb_build_object('deco', public.office_deco_page(v_access->'people', v_have->'deco')) ELSE '{}'::JSONB END;
END $$;

-- ── 6) 실행 권한: 래퍼만 연다 ──────────────────────────────────────────────

DO $$ DECLARE role_name TEXT; signature TEXT; BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.office_deco_clean(JSONB)', 'public.office_deco_page(JSONB, JSONB)',
    'public.office_session_deco_save(TEXT, TEXT, INTEGER, JSONB)',
    'public.office_session_scene_save(TEXT, INTEGER, UUID, UUID[], INTEGER, JSONB, JSONB, TEXT[])', 'public.office_session_sync(TEXT, JSONB)'] LOOP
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
