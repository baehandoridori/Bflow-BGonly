-- 사무실 '끌어 붙이는 쪽지 · 메모 크기'의 서버 글(DEVLOG/migrations/2026-12-17-office-sticky-place.sql)을 되돌린다.
--
-- 먼저 생각할 것: 쪽지를 지금처럼(차례대로) 놓고 싶을 뿐이면 이것이 아니라 한 줄이면 된다(앱의 끌어 붙이기는 그대로 남는다).
--   UPDATE public.office_stickies SET pos_x = NULL, pos_y = NULL, size = NULL WHERE pos_x IS NOT NULL;
--
-- 이 글이 하는 일: 쪽지 묶음(office_stickies_page)을 책상에서 놀기의 글(2026-12-16-office-desk-fun.sql)의 것으로 되돌리고,
--   새 함수 셋과 새 칸 넷(쪽지의 자리 · 크기, 메모의 크기)을 지운다. 두 번 실행해도 된다.
-- 사라지는 것: 쪽지가 붙은 자리와 크기, 메모의 크기. 쪽지와 메모 자체는 남는다.
-- 앱: v1.163.0 은 자리가 없는 쪽지를 지금처럼 차례대로 놓고, 끌어 붙이면 자리 없이 붙인다(옛 함수로). 옮기기와 크기 바꾸기는 '지금은 할 수 없어요'로 답한다.
-- 책상에서 놀기나 앞 글까지 되돌리려면 이 글을 먼저 실행한다.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- 책상에서 놀기의 글의 것 그대로(실행 권한은 CREATE OR REPLACE 로 바뀌지 않는다).
CREATE OR REPLACE FUNCTION public.office_stickies_page(p_people JSONB, p_have JSONB)
RETURNS JSONB LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  WITH live AS (
    SELECT s.desk_user, left(md5(string_agg(s.id::TEXT, ',' ORDER BY s.created_at, s.id)), 12) AS mark,
      jsonb_agg(jsonb_build_object('id', s.id, 'by', s.created_by, 'text', s.body, 'color', s.color, 'at', s.created_at) ORDER BY s.created_at, s.id) AS papers
    FROM public.office_stickies s
    WHERE p_people ? s.desk_user AND s.created_at > now() - interval '14 days'
    GROUP BY s.desk_user
  )
  SELECT jsonb_build_object(
    'now', COALESCE(jsonb_object_agg(l.desk_user, l.mark), '{}'::JSONB),
    'changed', COALESCE(jsonb_object_agg(l.desk_user, l.papers) FILTER (WHERE (p_have->>l.desk_user) IS DISTINCT FROM l.mark), '{}'::JSONB))
  FROM live l
$$;

DROP FUNCTION IF EXISTS public.office_session_sticky_add_at(TEXT, TEXT, UUID, TEXT, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION);
DROP FUNCTION IF EXISTS public.office_session_sticky_move(TEXT, UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION);
DROP FUNCTION IF EXISTS public.office_notes_session_resize(TEXT, UUID, REAL);
-- 칸을 지우면 그 칸의 CHECK 도 함께 사라진다.
ALTER TABLE public.office_stickies DROP CONSTRAINT IF EXISTS office_stickies_place_whole;
ALTER TABLE public.office_stickies DROP COLUMN IF EXISTS pos_x, DROP COLUMN IF EXISTS pos_y, DROP COLUMN IF EXISTS size;
ALTER TABLE public.office_notes DROP COLUMN IF EXISTS size;

NOTIFY pgrst, 'reload schema';
