-- 사무실 책상 소품의 '또렷한 그림'의 서버 글(DEVLOG/migrations/2026-12-15-office-desk-fine.sql)을 되돌린다.
--
-- 이 글이 하는 일: office_session_me_save 를 앞 글(2026-12-14-office-together.sql)의 것으로 되돌린다. 두 번 실행해도 된다.
-- 사라지는 것은 없다: 이미 저장된 또렷한 그림은 그대로 남고 앱이 읽는다. 다만 24,000바이트가 넘는 책상은 다음 저장부터 거절된다
-- (그 사람의 PC 에는 저장되고, 앱이 그 까닭을 한 줄로 알린다).

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- 앞 글의 것 그대로(실행 권한은 CREATE OR REPLACE 로 바뀌지 않는다).
CREATE OR REPLACE FUNCTION public.office_session_me_save(p_session_token TEXT, p_part TEXT, p_value JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); v_value JSONB := NULLIF(p_value, 'null'::JSONB); p public.office_people; v_version INTEGER; v_pose TEXT;
BEGIN
  IF p_part IS NULL OR p_part NOT IN ('desk', 'avatar') OR (v_value IS NOT NULL AND jsonb_typeof(v_value) <> 'object') THEN
    RAISE EXCEPTION '저장할 내용의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  IF p_part = 'desk' AND v_value IS NOT NULL THEN
    -- 소품 10개, 직접 그린 소품 12장(한 장 1,368자). 낱낱의 모양은 읽는 앱이 다시 본다.
    IF octet_length(v_value::TEXT) > 24000 OR jsonb_typeof(v_value->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(v_value->'items') > 10
       OR (v_value ? 'arts' AND jsonb_typeof(v_value->'arts') <> 'array') THEN
      RAISE EXCEPTION '저장할 책상의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
    END IF;
    IF v_value ? 'arts' AND (jsonb_array_length(v_value->'arts') > 12
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_value->'arts') x
         WHERE COALESCE(x->>'id', '') !~ '^drawn-[1-9][0-9]{0,3}$' OR length(COALESCE(x->>'data', '')) <> 1368)) THEN
      RAISE EXCEPTION '저장할 책상의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
    END IF;
  ELSIF p_part = 'avatar' AND v_value IS NOT NULL THEN
    -- 서 있는 그림 네 장, 장마다 32 × 48점(6,144바이트 = 8,192자) 정확히.
    FOREACH v_pose IN ARRAY ARRAY['D', 'U', 'L', 'R'] LOOP
      IF length(COALESCE(v_value->>v_pose, '')) <> 8192 OR (v_value->>v_pose) !~ '^[A-Za-z0-9+/]+$' THEN
        RAISE EXCEPTION '저장할 캐릭터의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
      END IF;
    END LOOP;
    v_value := jsonb_build_object('D', v_value->'D', 'U', v_value->'U', 'L', v_value->'L', 'R', v_value->'R');
  END IF;

  -- 줄을 먼저 마련하고(신호 없음) 고친다: 신호는 고칠 때 한 번만 나간다.
  -- (INSERT … ON CONFLICT DO UPDATE 한 문장은 넣기 · 고치기 트리거를 둘 다 부른다.)
  INSERT INTO public.office_people(user_id) VALUES (v_user) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO p FROM public.office_people t WHERE t.user_id = v_user FOR UPDATE;
  IF p_part = 'desk' THEN
    IF p.desk_version > 0 AND p.desk IS NOT DISTINCT FROM v_value THEN RETURN jsonb_build_object('version', p.desk_version); END IF;
    UPDATE public.office_people t SET desk_version = t.desk_version + 1, desk = v_value, updated_at = now() WHERE t.user_id = v_user
      RETURNING t.desk_version INTO v_version;
  ELSE
    IF p.avatar_version > 0 AND p.avatar IS NOT DISTINCT FROM v_value THEN RETURN jsonb_build_object('version', p.avatar_version); END IF;
    UPDATE public.office_people t SET avatar_version = t.avatar_version + 1, avatar = v_value, updated_at = now() WHERE t.user_id = v_user
      RETURNING t.avatar_version INTO v_version;
  END IF;
  RETURN jsonb_build_object('version', v_version);
END $$;

NOTIFY pgrst, 'reload schema';
