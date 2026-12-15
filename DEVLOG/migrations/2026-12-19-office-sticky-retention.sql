-- 사무실 책상 쪽지는 직접 뗄 때까지 보관한다.
-- 새 설치와 재설치 모두 2026-12-18-office-guest-art.sql 뒤에 적용한다.
-- 선행 절차에서 만든 함수 네 개만 바꾼다. 함수 서명, 호출 권한, 세션 검사,
-- 책상별 여섯 장과 다른 사람 책상에 한 사람당 두 장 제한은 그대로다.
-- 남아 있는 오래된 쪽지는 다시 보인다. 쪽지나 낙서의 원본 데이터는 건드리지 않는다.
-- 적용 전후 확인은 tests/officeStickyRetentionDatabase.test.ts 참고.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- 선행 설치 누락 시 권한이 다른 새 함수를 만들지 않는다.
DO $$ BEGIN
  PERFORM 'public.office_stickies_page(jsonb,jsonb)'::regprocedure,
          'public.office_session_sticky_add(text,text,uuid,text,text)'::regprocedure,
          'public.office_session_sticky_add_at(text,text,uuid,text,text,double precision,double precision,double precision)'::regprocedure,
          'public.office_session_sticky_move(text,uuid,double precision,double precision,double precision)'::regprocedure;
END $$;

-- 정상 저장은 처음부터 여섯 장 이하이다. 복구본 등에 더 많으면 최신 여섯 장부터
-- 표시하고, 한 장을 떼면 남아 있는 다음 장을 표시한다. 표식도 표시한 장으로만 만든다.

CREATE OR REPLACE FUNCTION public.office_stickies_page(p_people JSONB, p_have JSONB)
RETURNS JSONB LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  WITH ranked AS (
    SELECT s.*, row_number() OVER (PARTITION BY s.desk_user ORDER BY s.created_at DESC, s.id DESC) AS position
    FROM public.office_stickies s
    WHERE p_people ? s.desk_user
  ), live AS (
    SELECT s.desk_user,
      left(md5(string_agg(s.id::TEXT || COALESCE('@' || s.pos_x::TEXT || ',' || s.pos_y::TEXT || ',' || s.size::TEXT, ''), ',' ORDER BY s.created_at, s.id)), 12) AS mark,
      jsonb_agg(jsonb_build_object('id', s.id, 'by', s.created_by, 'text', s.body, 'color', s.color, 'at', s.created_at)
        || CASE WHEN s.pos_x IS NULL THEN '{}'::JSONB ELSE jsonb_build_object('x', s.pos_x, 'y', s.pos_y, 'size', s.size) END ORDER BY s.created_at, s.id) AS papers
    FROM ranked s
    WHERE s.position <= 6
    GROUP BY s.desk_user
  )
  SELECT jsonb_build_object(
    'now', COALESCE(jsonb_object_agg(l.desk_user, l.mark), '{}'::JSONB),
    'changed', COALESCE(jsonb_object_agg(l.desk_user, l.papers) FILTER (WHERE (p_have->>l.desk_user) IS DISTINCT FROM l.mark), '{}'::JSONB))
  FROM live l
$$;

-- 자리 정보 없이 붙이는 구버전과 자리와 크기를 지정하는 현재 버전 모두 같은 기간 동안 보관한다.

CREATE OR REPLACE FUNCTION public.office_session_sticky_add(p_session_token TEXT, p_user_id TEXT, p_id UUID, p_body TEXT, p_color TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); v_body TEXT; s public.office_stickies; v_all INTEGER; v_mine INTEGER;
BEGIN
  IF p_user_id IS NULL OR NOT public.office_can_enter(p_user_id) THEN
    RAISE EXCEPTION '사무실에 들어올 수 있는 사람의 책상에만 붙일 수 있어요.' USING ERRCODE = '22023';
  END IF;
  v_body := btrim(regexp_replace(COALESCE(p_body, ''), '[\u0001-\u0020\u007F-\u00A0\u1680\u2000-\u200C\u200E\u200F\u2028-\u202F\u205F-\u2069\u3000\uFEFF]+', ' ', 'g'));
  IF p_id IS NULL OR length(v_body) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION '쪽지는 80자까지 쓸 수 있어요.' USING ERRCODE = '22023';
  END IF;
  IF p_color IS NULL OR p_color NOT IN ('yellow', 'pink', 'green', 'blue', 'purple') THEN
    RAISE EXCEPTION '쪽지의 색이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('public.office_stickies'));
  SELECT * INTO s FROM public.office_stickies x WHERE x.id = p_id;
  IF s.id IS NOT NULL AND s.created_by <> v_user THEN
    RAISE EXCEPTION '쪽지를 붙일 수 없어요.' USING ERRCODE = '22023';
  END IF;
  IF s.id IS NULL THEN
    SELECT count(*), count(*) FILTER (WHERE x.created_by = v_user) INTO v_all, v_mine FROM public.office_stickies x WHERE x.desk_user = p_user_id;
    IF v_all >= 6 THEN
      RAISE EXCEPTION '이 책상에는 쪽지를 6장까지 붙일 수 있어요.' USING ERRCODE = '22023';
    END IF;
    IF v_user <> p_user_id AND v_mine >= 2 THEN
      RAISE EXCEPTION '한 책상에는 2장까지 붙일 수 있어요. 앞의 것을 떼고 붙여 주세요.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.office_stickies(id, desk_user, body, color, created_by) VALUES (p_id, p_user_id, v_body, p_color, v_user) RETURNING * INTO s;
  END IF;
  RETURN jsonb_build_object('id', s.id, 'by', s.created_by, 'text', s.body, 'color', s.color, 'at', s.created_at);
END $$;

CREATE OR REPLACE FUNCTION public.office_session_sticky_add_at(p_session_token TEXT, p_user_id TEXT, p_id UUID, p_body TEXT, p_color TEXT,
  p_x DOUBLE PRECISION, p_y DOUBLE PRECISION, p_size DOUBLE PRECISION)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); v_body TEXT; s public.office_stickies; v_all INTEGER; v_mine INTEGER;
BEGIN
  IF p_user_id IS NULL OR NOT public.office_can_enter(p_user_id) THEN
    RAISE EXCEPTION '사무실에 들어올 수 있는 사람의 책상에만 붙일 수 있어요.' USING ERRCODE = '22023';
  END IF;
  v_body := btrim(regexp_replace(COALESCE(p_body, ''), '[\u0001-\u0020\u007F-\u00A0\u1680\u2000-\u200C\u200E\u200F\u2028-\u202F\u205F-\u2069\u3000\uFEFF]+', ' ', 'g'));
  IF p_id IS NULL OR length(v_body) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION '쪽지는 80자까지 쓸 수 있어요.' USING ERRCODE = '22023';
  END IF;
  IF p_color IS NULL OR p_color NOT IN ('yellow', 'pink', 'green', 'blue', 'purple') THEN
    RAISE EXCEPTION '쪽지의 색이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  IF (p_x BETWEEN 0 AND 1 AND p_y BETWEEN 0 AND 1 AND p_size BETWEEN 0.6 AND 2) IS NOT TRUE THEN
    RAISE EXCEPTION '쪽지의 자리가 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('public.office_stickies'));
  SELECT * INTO s FROM public.office_stickies x WHERE x.id = p_id;
  IF s.id IS NOT NULL AND s.created_by <> v_user THEN
    RAISE EXCEPTION '쪽지를 붙일 수 없어요.' USING ERRCODE = '22023';
  END IF;
  IF s.id IS NULL THEN
    SELECT count(*), count(*) FILTER (WHERE x.created_by = v_user) INTO v_all, v_mine FROM public.office_stickies x WHERE x.desk_user = p_user_id;
    IF v_all >= 6 THEN
      RAISE EXCEPTION '이 책상에는 쪽지를 6장까지 붙일 수 있어요.' USING ERRCODE = '22023';
    END IF;
    IF v_user <> p_user_id AND v_mine >= 2 THEN
      RAISE EXCEPTION '한 책상에는 2장까지 붙일 수 있어요. 앞의 것을 떼고 붙여 주세요.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.office_stickies(id, desk_user, body, color, created_by, pos_x, pos_y, size)
      VALUES (p_id, p_user_id, v_body, p_color, v_user, round(p_x::NUMERIC, 3), round(p_y::NUMERIC, 3), round(p_size::NUMERIC, 2)) RETURNING * INTO s;
  END IF;
  RETURN jsonb_build_object('id', s.id, 'by', s.created_by, 'text', s.body, 'color', s.color, 'at', s.created_at)
    || CASE WHEN s.pos_x IS NULL THEN '{}'::JSONB ELSE jsonb_build_object('x', s.pos_x, 'y', s.pos_y, 'size', s.size) END;
END $$;

-- 직접 떼어 낸 쪽지만 옮길 수 없다.

CREATE OR REPLACE FUNCTION public.office_session_sticky_move(p_session_token TEXT, p_id UUID, p_x DOUBLE PRECISION, p_y DOUBLE PRECISION, p_size DOUBLE PRECISION)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); s public.office_stickies; v_x NUMERIC; v_y NUMERIC; v_size NUMERIC;
BEGIN
  IF p_id IS NULL OR (p_x BETWEEN 0 AND 1 AND p_y BETWEEN 0 AND 1 AND p_size BETWEEN 0.6 AND 2) IS NOT TRUE THEN
    RAISE EXCEPTION '쪽지의 자리가 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  v_x := round(p_x::NUMERIC, 3); v_y := round(p_y::NUMERIC, 3); v_size := round(p_size::NUMERIC, 2);
  SELECT * INTO s FROM public.office_stickies x WHERE x.id = p_id FOR UPDATE;
  IF s.id IS NULL THEN
    RAISE EXCEPTION '그사이 쪽지가 떨어졌어요.' USING ERRCODE = 'PT409';
  END IF;
  IF v_user NOT IN (s.desk_user, s.created_by, public.office_owner_id()) THEN
    RAISE EXCEPTION '쪽지는 받은 사람과 붙인 사람만 옮길 수 있어요.' USING ERRCODE = '22023';
  END IF;
  IF (s.pos_x, s.pos_y, s.size) IS DISTINCT FROM (v_x, v_y, v_size) THEN
    UPDATE public.office_stickies x SET pos_x = v_x, pos_y = v_y, size = v_size WHERE x.id = p_id RETURNING x.* INTO s;
  END IF;
  RETURN jsonb_build_object('id', s.id, 'by', s.created_by, 'text', s.body, 'color', s.color, 'at', s.created_at, 'x', s.pos_x, 'y', s.pos_y, 'size', s.size);
END $$;

COMMENT ON TABLE public.office_stickies IS '사무실 책상에 붙인 쪽지. 받은 사람, 붙인 사람 또는 사무실 관리자가 직접 뗄 때까지 보관한다.';

NOTIFY pgrst, 'reload schema';
