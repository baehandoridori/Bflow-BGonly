-- 사무실 낙서의 또렷한 판 서버 글(DEVLOG/migrations/2026-12-17-office-doodle-fine.sql)을 되돌린다.
--
-- 이 글이 하는 일: 넷 인자의 낙서 저장과 맞추기의 안쪽 함수를 책상에서 놀기의 글(2026-12-16-office-desk-fun.sql)의 것으로 되돌리고,
--   다섯 인자의 함수와 칸 fine 을 지운다. 두 번 실행해도 된다.
-- 사라지는 것: 걸린 낙서의 또렷한 판뿐이다. 낙서는 data(128 × 72)로 남아 모든 앱에 그대로 보인다(조금 거칠어진다).
-- 앱: v1.163.0 은 다섯 인자의 함수가 없으면 넷 인자의 것으로 data 만 건다(되돌릴 필요가 없다). v1.162.0 은 처음부터 이 칸을 모른다.
-- 쪽지의 자리(2026-12-17-office-sticky-place.sql)와는 서로 닿지 않는다 — 어느 것을 먼저 되돌려도 된다.
-- 책상에서 놀기까지 되돌리려면 이 글을 먼저 실행한다(그 되돌리기 글은 여기서 더한 다섯 인자의 함수를 모른다).
-- 열려 있는 v1.163.0 은 번호가 그대로라 쥐고 있던 또렷한 판을 다음 낙서까지 보인다(새로 연 앱은 data 로 그린다).

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

DROP FUNCTION IF EXISTS public.office_session_doodle_save(TEXT, TEXT, INTEGER, TEXT, TEXT);

-- 책상에서 놀기의 글의 것 그대로(실행 권한은 CREATE OR REPLACE 로 바뀌지 않는다).
CREATE OR REPLACE FUNCTION public.office_doodles_page(p_people JSONB, p_have JSONB)
RETURNS JSONB LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'now', COALESCE(jsonb_object_agg(d.user_id, d.version), '{}'::JSONB),
    'changed', COALESCE(jsonb_object_agg(d.user_id, jsonb_build_object('by', d.drawn_by, 'at', d.drawn_at, 'data', d.data))
      FILTER (WHERE (p_have->d.user_id) IS DISTINCT FROM to_jsonb(d.version)), '{}'::JSONB))
  FROM public.office_doodles d WHERE p_people ? d.user_id
$$;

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
    INSERT INTO public.office_doodles(user_id, version, data, drawn_by) VALUES (p_user_id, 1, p_data, v_user) RETURNING * INTO d;
  ELSE
    UPDATE public.office_doodles x SET version = x.version + 1, data = p_data, drawn_by = v_user, drawn_at = now() WHERE x.user_id = p_user_id RETURNING x.* INTO d;
  END IF;
  RETURN jsonb_build_object('version', d.version, 'at', d.drawn_at);
END $$;

ALTER TABLE public.office_doodles DROP COLUMN IF EXISTS fine;

NOTIFY pgrst, 'reload schema';
