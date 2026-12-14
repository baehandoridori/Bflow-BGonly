-- 사무실 2단계 '같이 있기'의 서버 글(DEVLOG/migrations/2026-12-14-office-together.sql)을 되돌린다.
--
-- 먼저 생각할 것: 대개는 이것이 아니라 '끄기'면 된다(표와 내용이 남고 언제든 다시 켤 수 있다).
--   UPDATE public.office_settings SET live = false WHERE id = 1;   -- 걷기 · 채팅만 끈다
--   DELETE FROM public.office_viewers;                             -- 한솔만 보이게 한다
--
-- 이 글이 하는 일: 켜고 끄기를 끄고 명단을 비워(신호 → 열려 있는 앱이 출입을 다시 묻는다) 새로 만든 표 여섯 · 함수 열넷을 지운다.
--   이미 있던 것은 하나도 건드리지 않는다. 두 번 실행해도 된다.
-- 사라지는 것: 올려 둔 배치 · 그림 · 명단 · 오늘 채팅과 **팀원들이 꾸민 책상 · 캐릭터**.
--   배치의 원본은 한솔 PC 의 파일에 남지만, 팀원의 책상은 서버에만 있다 → 지우기 전에 아래 두 줄의 답을 파일로 남긴다.
--   SELECT * FROM public.office_people;
--   SELECT * FROM public.office_layout;
-- 앱: 새 앱은 서버 글이 없으면 v1.157.0 처럼 돈다(한솔은 혼자 쓰는 사무실, 그 밖의 사람은 메뉴 없음). 앱을 되돌릴 필요가 없다.
--   서버 글을 다시 적용하면 번호가 1부터 다시 시작한다 — 앱은 '맞춘 번호와 다르다'로 보고 견준다(작은 번호도 다른 번호다).

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

DO $$ BEGIN
  IF to_regclass('public.office_settings') IS NOT NULL THEN EXECUTE 'UPDATE public.office_settings SET live = false WHERE id = 1 AND live'; END IF;
  IF to_regclass('public.office_viewers') IS NOT NULL THEN EXECUTE 'DELETE FROM public.office_viewers'; END IF;
END $$;

-- 표를 지우면 트리거도 함께 사라진다.
DROP TABLE IF EXISTS public.office_chat, public.office_people, public.office_arts, public.office_layout, public.office_settings, public.office_viewers;

DROP FUNCTION IF EXISTS public.office_session_access(TEXT);
DROP FUNCTION IF EXISTS public.office_session_viewer_set(TEXT, TEXT, BOOLEAN);
DROP FUNCTION IF EXISTS public.office_session_live_set(TEXT, BOOLEAN);
DROP FUNCTION IF EXISTS public.office_session_sync(TEXT, JSONB);
DROP FUNCTION IF EXISTS public.office_session_scene_save(TEXT, INTEGER, UUID, UUID[], INTEGER, JSONB, JSONB, TEXT[]);
DROP FUNCTION IF EXISTS public.office_session_me_save(TEXT, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.office_session_chat_send(TEXT, UUID, TEXT);
DROP FUNCTION IF EXISTS public.office_session_chat_read(TEXT, BIGINT);
DROP FUNCTION IF EXISTS public.office_chat_page(BIGINT);
DROP FUNCTION IF EXISTS public.office_person(TEXT, BOOLEAN);
DROP FUNCTION IF EXISTS public.office_access_of(TEXT);
DROP FUNCTION IF EXISTS public.office_can_enter(TEXT);
DROP FUNCTION IF EXISTS public.office_owner_id();
DROP FUNCTION IF EXISTS public.office_notify_change();

NOTIFY pgrst, 'reload schema';
