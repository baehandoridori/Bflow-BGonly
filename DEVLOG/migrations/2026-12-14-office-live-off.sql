-- 사무실 '같이 있기 끄기'가 서버에서 거절되던 것을 고친다 (2026-12-14 발견, 같은 날 적용)
--
-- 증상: 주인이 '같이 있기'를 끄면 "DELETE requires a WHERE clause"(21000)로 실패하고 켜진 채로 남았다.
-- 까닭: 서버 API 로 들어온 접속에는 safeupdate 가 실려 있어(authenticator 의 session_preload_libraries) WHERE 없는 DELETE · UPDATE 를 막는다.
--       SQL 편집기 · 예행연습에는 실려 있지 않아 확인 글(smoke)이 잡지 못했다.
-- 바뀐 것: 함수 하나(office_session_live_set)에서 채팅을 비우는 DELETE 에 조건을 붙인 것뿐이다. 여러 번 실행해도 같다.
-- 2026-12-14-office-together.sql 의 같은 줄도 고쳐 두었다(그 파일을 다시 실행해도 되돌아가지 않는다).
-- 확인: 주인이 앱에서 껐다 켜 보는 것이 유일한 확인이다(SQL 편집기에서는 safeupdate 를 실을 수 없다).

CREATE OR REPLACE FUNCTION public.office_session_live_set(p_session_token TEXT, p_on BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, true);
BEGIN
  IF p_on IS NULL THEN RAISE EXCEPTION '켤지 끌지가 올바르지 않아요.' USING ERRCODE = '22023'; END IF;
  IF (SELECT s.live FROM public.office_settings s WHERE s.id = 1) IS DISTINCT FROM p_on THEN
    UPDATE public.office_settings SET live = p_on, updated_by = v_user, updated_at = now() WHERE id = 1;
  END IF;
  -- WHERE 를 꼭 적는다: 서버 API 의 접속은 조건 없는 DELETE 를 막는다(safeupdate).
  IF NOT p_on THEN DELETE FROM public.office_chat WHERE id > 0; END IF;
  RETURN public.office_access_of(v_user);
END $$;
