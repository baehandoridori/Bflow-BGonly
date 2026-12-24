-- 사무실 고양이의 셋째 차례 서버 글(DEVLOG/migrations/2026-12-24-office-kitten.sql)을 되돌린다.
--
-- 먼저 생각할 것: 한 사람이 상자를 다시 열게 하거나 잘못 맡긴 쪽지 하나를 치우려면 이것이 아니라 그 표의 한 줄이면 된다(앱의 기능은 그대로 남는다).
--   상자를 다시: UPDATE public.office_cat_bonds SET met_at = NULL WHERE user_id = '…';(그 PC 의 기억도 함께 지워야 한다 — 앱 저장소의 bflow.officeCat.<계정>.met)
--   맡긴 쪽지:   DELETE FROM public.office_cat_mail WHERE from_user = '…';   하루의 일기: DELETE FROM public.office_cat_days WHERE day = '…';
--
-- 쓰는 법: 차례가 있다. ① DEVLOG/migrations/2026-12-23-office-cat.sql 을 먼저 다시 실행한다 — 다시 지은 함수 넷(office_cat_me · office_session_cat_read · _add · _mess)이 처음 모습으로 돌아간다.
--   ② 그 뒤에 이 글을 실행한다: 이 서버 글이 만든 래퍼 셋 · 안쪽 함수 하나 · 표 둘 · 칸 하나를 지운다. 두 번 실행해도 된다.
--   ①을 빼면 고양이의 기억 전체가 멎는다(남은 함수들이 지운 표를 찾는다) — 앱의 고양이는 기억 없이 산다.
-- 사라지는 것: 누가 아기 고양이를 만났나 · 고양이가 물고 있던 쪽지(도착하지 않는다) · 그날의 일(지난 일기). 되살릴 수 없으니 남기려면 먼저 답을 파일로 남긴다:
--   SELECT user_id, met_at FROM public.office_cat_bonds WHERE met_at IS NOT NULL;   SELECT * FROM public.office_cat_mail;   SELECT * FROM public.office_cat_days ORDER BY day, kind;
--   이미 책상에 붙은 쪽지(office_stickies)와 사이 · 조절판은 그대로다.
-- 앱: 상자를 열었는지는 이 PC 의 기억만으로 알고, 우편과 일기만 쉰다(not-ready — 사무실을 닫지 않는다). 앱을 되돌릴 필요가 없다.
-- 고양이의 기억(2026-12-23-office-cat.sql)까지 되돌리려면 이 글을 먼저 끝낸 다음 그 되돌리는 글을 실행한다.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

DROP FUNCTION IF EXISTS public.office_session_cat_mail(TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.office_session_cat_post(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.office_session_cat_diary(TEXT);
DROP FUNCTION IF EXISTS public.office_cat_note(DATE, JSONB);
DROP TABLE IF EXISTS public.office_cat_mail;
DROP TABLE IF EXISTS public.office_cat_days;
ALTER TABLE IF EXISTS public.office_cat_bonds DROP COLUMN IF EXISTS met_at;

NOTIFY pgrst, 'reload schema';
