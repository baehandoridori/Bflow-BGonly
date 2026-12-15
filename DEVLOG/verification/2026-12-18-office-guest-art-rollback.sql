-- 사무실 '손님도 그림 놓기 · 세운 그림의 옆면 · 뒷면'의 서버 글(DEVLOG/migrations/2026-12-18-office-guest-art.sql)을 되돌린다.
--
-- 먼저 생각할 것: 손님이 놓은 그림만 모두 치우고 싶으면 이것이 아니라 한 줄이면 된다(앱의 기능은 그대로 남는다).
--   UPDATE public.office_people SET deco = NULL, deco_version = deco_version + 1, updated_at = now() WHERE deco IS NOT NULL;
--
-- 이 글이 하는 일: 배치 저장(office_session_scene_save)을 같이 있기의 글(2026-12-14-office-together.sql)의 것으로, 맞추기(office_session_sync)를
--   책상에서 놀기의 글(2026-12-16-office-desk-fun.sql)의 것으로 되돌리고, 새 함수 셋과 새 칸 넷(그림의 옆면 · 뒷면, 손님 묶음과 그 번호)을 지운다.
--   두 번 실행해도 된다.
-- 사라지는 것: 세운 그림의 옆면 · 뒷면(앞면은 남는다), 손님이 그려 놓은 그림 전부.
-- 앱: v1.164.0 은 손님의 꾸미기 단추를 보이지 않고(서버가 모른다), 옆면 · 뒷면은 서버에 남지 않는다. v1.163.0 은 그대로 돈다.
-- 그 앞 글까지 되돌리려면 이 글을 먼저 실행한다.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- 같이 있기의 글의 것 그대로(실행 권한은 CREATE OR REPLACE 로 바뀌지 않는다).
CREATE OR REPLACE FUNCTION public.office_session_scene_save(
  p_session_token TEXT, p_expected_version INTEGER, p_request_id UUID, p_unanswered UUID[], p_format INTEGER, p_layout JSONB, p_arts JSONB, p_drop TEXT[])
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user TEXT := public.office_person(p_session_token, true);
  v_arts JSONB := COALESCE(NULLIF(p_arts, 'null'::JSONB), '[]'::JSONB);
  cur public.office_layout; v_next INTEGER; v_art JSONB; v_id TEXT; v_data TEXT; v_changed BOOLEAN;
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
      INSERT INTO public.office_arts AS a (id, version, data) VALUES (v_id, v_next, v_data)
        ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version, data = EXCLUDED.data, updated_at = now()
        WHERE a.data IS DISTINCT FROM EXCLUDED.data;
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

-- 책상에서 놀기의 글의 것 그대로.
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

DROP FUNCTION IF EXISTS public.office_session_deco_save(TEXT, TEXT, INTEGER, JSONB);
DROP FUNCTION IF EXISTS public.office_deco_page(JSONB, JSONB);
DROP FUNCTION IF EXISTS public.office_deco_clean(JSONB);

ALTER TABLE public.office_arts DROP COLUMN IF EXISTS side, DROP COLUMN IF EXISTS back;
ALTER TABLE public.office_people DROP COLUMN IF EXISTS deco, DROP COLUMN IF EXISTS deco_version;

NOTIFY pgrst, 'reload schema';
