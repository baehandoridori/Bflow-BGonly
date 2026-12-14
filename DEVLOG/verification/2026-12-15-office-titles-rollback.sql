-- 사무실 '칭호'의 서버 글(DEVLOG/migrations/2026-12-15-office-titles.sql)을 되돌린다.
--
-- 먼저 생각할 것: 칭호만 없애려면 이것이 아니라 한 줄이면 된다(앱에는 그대로 칭호를 다는 칸이 남는다).
--   DELETE FROM public.office_titles WHERE user_id <> '';
--
-- 이 글이 하는 일: office_session_sync 를 앞 글(2026-12-14-office-together.sql)의 것으로 되돌리고, 새 함수 둘과 표를 지운다. 두 번 실행해도 된다.
-- 사라지는 것: 사람들이 단 칭호. 남기려면 먼저 SELECT * FROM public.office_titles; 의 답을 파일로 남긴다.
-- 앱: v1.161.0 은 칭호 칸이 없는 답을 받으면 칭호를 아예 보이지 않는다. 앱을 되돌릴 필요가 없다(열려 있는 앱은 다음에 맞출 때 따라온다).
-- 앞 글까지 되돌리려면 이 글을 먼저 실행한다: 칭호 표의 트리거가 앞 글의 함수(office_notify_change)를 쓴다.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- 앞 글의 것 그대로(실행 권한은 CREATE OR REPLACE 로 바뀌지 않는다).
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
    'chat', CASE WHEN (v_access->>'live')::BOOLEAN AND jsonb_typeof(v_have->'chat') = 'number' THEN public.office_chat_page((v_have->>'chat')::BIGINT) END
  );
END $$;

DROP FUNCTION IF EXISTS public.office_session_title_set(TEXT, TEXT, TEXT, INTEGER);
DROP FUNCTION IF EXISTS public.office_titles_all();
-- 표를 지우면 트리거도 함께 사라진다.
DROP TABLE IF EXISTS public.office_titles;

NOTIFY pgrst, 'reload schema';
