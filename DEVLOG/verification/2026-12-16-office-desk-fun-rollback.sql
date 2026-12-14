-- 사무실 '책상에서 놀기'의 서버 글(DEVLOG/migrations/2026-12-16-office-desk-fun.sql)을 되돌린다.
--
-- 먼저 생각할 것: 걸린 것만 치우려면 이것이 아니라 그 표의 한 줄이면 된다(앱에는 그리고 붙이는 칸이 그대로 남는다).
--   낙서: UPDATE public.office_doodles SET data = NULL, version = version + 1 WHERE data IS NOT NULL;   (줄을 지우지 않는다 — 번호가 되돌아가면 앱이 옛 그림을 새것으로 안다)
--   쪽지: DELETE FROM public.office_stickies WHERE desk_user <> '';   물건: DELETE FROM public.office_loose WHERE owner_id <> '';
--
-- 이 글이 하는 일: office_session_sync 를 칭호의 글(2026-12-15-office-titles.sql)의 것으로 되돌리고, 새 함수 일곱과 표 셋을 지운다. 두 번 실행해도 된다.
-- 사라지는 것: 모니터의 낙서 · 붙어 있는 쪽지 · 오늘 나가 있는 물건의 자리. 남기려면 먼저 세 표의 답을 파일로 남긴다.
-- 앱: v1.162.0 은 칸 셋이 없는 답을 받으면 세 기능을 아예 보이지 않는다. 앱을 되돌릴 필요가 없다(열려 있는 앱은 다음에 맞출 때 따라온다).
-- 칭호나 앞 글까지 되돌리려면 이 글을 먼저 실행한다: 여기 트리거가 앞 글의 함수(office_notify_change)를 쓰고, 맞추기가 칭호의 함수를 부른다.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- 칭호의 글의 것 그대로(실행 권한은 CREATE OR REPLACE 로 바뀌지 않는다).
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

DROP FUNCTION IF EXISTS public.office_session_doodle_save(TEXT, TEXT, INTEGER, TEXT);
DROP FUNCTION IF EXISTS public.office_session_sticky_add(TEXT, TEXT, UUID, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.office_session_sticky_remove(TEXT, UUID);
DROP FUNCTION IF EXISTS public.office_session_loose_set(TEXT, TEXT, TEXT, INTEGER, INTEGER, DOUBLE PRECISION, DOUBLE PRECISION);
DROP FUNCTION IF EXISTS public.office_doodles_page(JSONB, JSONB);
DROP FUNCTION IF EXISTS public.office_stickies_page(JSONB, JSONB);
DROP FUNCTION IF EXISTS public.office_loose_all();
-- 표를 지우면 트리거와 색인도 함께 사라진다.
DROP TABLE IF EXISTS public.office_doodles;
DROP TABLE IF EXISTS public.office_stickies;
DROP TABLE IF EXISTS public.office_loose;

NOTIFY pgrst, 'reload schema';
