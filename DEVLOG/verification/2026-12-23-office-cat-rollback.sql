-- 사무실 고양이의 기억 서버 글(DEVLOG/migrations/2026-12-23-office-cat.sql)을 되돌린다.
--
-- 먼저 생각할 것: 한 사람의 사이나 오늘의 사고만 처음으로 돌리려면 이것이 아니라 그 표의 한 줄이면 된다(앱의 기능은 그대로 남는다).
--   사이: DELETE FROM public.office_cat_bonds WHERE user_id = '…';   오늘의 사고: UPDATE public.office_cat_state SET used = 0, used_at = NULL, spilled = 0 WHERE id = 1;
--   빈도는 앱의 조절판에서 바꾼다.
--
-- 이 글이 하는 일: 이 서버 글이 만든 래퍼 넷 · 안쪽 함수 셋 · 표 둘을 지운다. 있던 것은 고치지 않았으므로 되돌릴 것이 없다. 두 번 실행해도 된다.
-- 사라지는 것: 사람마다의 사이(점수 · 요즘 정 · 받은 선물)와 조절판. 되살릴 수 없으니 남기려면 먼저 두 표의 답을 파일로 남긴다:
--   SELECT * FROM public.office_cat_bonds ORDER BY user_id;   SELECT * FROM public.office_cat_state;
--   고양이가 떨어뜨려 바닥에 있는 책상 물건(office_loose)은 그대로 두고, 다음 날이면 제자리다.
-- 앱: 고양이는 그대로 살고 기억만 쉰다(not-ready — 사무실을 닫지 않는다). 앱을 되돌릴 필요가 없다.
-- 책상에서 놀기(2026-12-16-office-desk-fun.sql)나 그 앞 글까지 되돌리려면 이 글을 먼저 실행한다: 떨어뜨리기가 그 글의 표에 적는다.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

DROP FUNCTION IF EXISTS public.office_session_cat_read(TEXT);
DROP FUNCTION IF EXISTS public.office_session_cat_add(TEXT, JSONB);
DROP FUNCTION IF EXISTS public.office_session_cat_mess(TEXT, JSONB, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public.office_session_cat_tune(TEXT, JSONB);
DROP FUNCTION IF EXISTS public.office_cat_me(TEXT);
DROP FUNCTION IF EXISTS public.office_cat_warm(DOUBLE PRECISION, TIMESTAMPTZ, TIMESTAMPTZ);
DROP FUNCTION IF EXISTS public.office_cat_number(JSONB, NUMERIC, NUMERIC, BOOLEAN);
DROP TABLE IF EXISTS public.office_cat_bonds;
DROP TABLE IF EXISTS public.office_cat_state;

NOTIFY pgrst, 'reload schema';
