-- 사무실 '칭호' 서버 글(DEVLOG/migrations/2026-12-15-office-titles.sql)의 확인 글. 같이 있기의 서버 글(2026-12-14)이 이미 있는 서버에서 쓴다.
--
-- 쓰는 법 둘 다 같다 — 한 묶음(배치)으로 실행하고, 맨 끝에서 일부러 실패시켜 전부 되돌린다. BEGIN 을 적지 않는다
-- (명시한 BEGIN 은 오류 때 잠금을 쥔 채 남는다). 실패 글이 'OFFICE TITLES SMOKE OK …' 면 통과다. 다른 글이면 그것이 까닭이다.
--   예행(적용 전): 칭호 서버 글 전체 뒤에 이 글을 붙여 한 묶음으로. 끝나면 표도 함수도 남지 않는다.
--   확인(적용 뒤): 이 글만.
-- 실제 사람의 줄은 하나도 고치지 않는다(주인의 칭호도 시험 뒤 되돌려진다). 시험 사용자 셋과 지어낸 토큰은 이 묶음 안에서만 산다.
-- 되돌려지므로 신호도 나가지 않는다. 실행한 뒤 'idle in transaction' 이 0 인지 본다:
--   SELECT count(*) FROM pg_stat_activity WHERE state LIKE 'idle in transaction%';

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '45s';

DO $smoke$
DECLARE
  owner_id TEXT := 'fcc4b438-2696-4e88-a03f-d6f34e73e08f';
  tag TEXT := substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8);
  a_id TEXT; b_id TEXT; c_id TEXT; t_owner TEXT; t_a TEXT; t_b TEXT; t_c TEXT;
  res JSONB; code TEXT; said TEXT; call TEXT; before_signals BIGINT; after_signals BIGINT; before_titles JSONB;
  lay JSONB := '{"version":1,"rooms":[{"id":"r1"}],"props":[],"wallItems":[],"spawn":{"x":1,"z":1,"dir":"D"}}'::JSONB;
BEGIN
  a_id := 'smoke-a-' || tag; b_id := 'smoke-b-' || tag; c_id := 'smoke-c-' || tag;
  t_owner := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_a := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_b := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_c := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');

  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = owner_id) THEN RAISE EXCEPTION 'SMOKE: 주인 계정이 users 에 없다'; END IF;
  INSERT INTO public.users(id, name, role, password)
    VALUES (a_id, '__칭호검증 손님' || tag, 'user', 'x'), (b_id, '__칭호검증 손님둘' || tag, 'user', 'x'), (c_id, '__칭호검증 밖' || tag, 'admin', 'x');
  INSERT INTO public.app_sessions(token_hash, user_id, expires_at)
    SELECT encode(sha256(convert_to(x.t, 'UTF8')), 'hex'), x.u, now() + interval '5 minutes' FROM (VALUES (t_owner, owner_id), (t_a, a_id), (t_b, b_id), (t_c, c_id)) x(t, u);
  SELECT count(*) INTO before_signals FROM realtime.messages m WHERE m.payload->>'table' = 'office_titles';

  SET LOCAL ROLE anon;
  IF current_user <> 'anon' THEN RAISE EXCEPTION 'SMOKE: anon 이 아니다'; END IF;

  -- 1) anon 은 표에도 안쪽 함수에도 직접 닿을 수 없다.
  FOREACH call IN ARRAY ARRAY['SELECT 1 FROM public.office_titles', 'DELETE FROM public.office_titles WHERE user_id = ''x''', 'SELECT public.office_titles_all()'] LOOP
    code := NULL;
    BEGIN EXECUTE call; EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: anon 이 할 수 있다 — %', call; END IF;
  END LOOP;

  -- 2) 손님 둘을 명단에 넣는다(첫 배치가 아직 없으면 하나 올린다).
  IF (public.office_session_access(t_owner)->>'version')::INTEGER = 0 THEN PERFORM public.office_session_scene_save(t_owner, 0, gen_random_uuid(), NULL, 1, lay, NULL, NULL); END IF;
  PERFORM public.office_session_viewer_set(t_owner, a_id, true);
  PERFORM public.office_session_viewer_set(t_owner, b_id, true);
  before_titles := public.office_session_sync(t_owner, '{}')->'titles';
  IF jsonb_typeof(before_titles) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'SMOKE: 맞추기의 답에 칭호 칸이 없다'; END IF;

  -- 3) 틀린 토큰과 명단 밖의 사람(관리자여도)은 42501.
  FOREACH call IN ARRAY ARRAY[repeat('0', 64), t_c] LOOP
    code := NULL;
    BEGIN PERFORM public.office_session_title_set(call, c_id, '몰래', 0); EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: 명단 밖의 사람이 칭호를 정했다'; END IF;
  END LOOP;

  -- 4) 자기 것은 자기가(다듬어서), 남의 것은 못 정한다(22023 — 42501 이면 앱이 사무실을 닫는다), 주인은 누구의 것이든.
  res := public.office_session_title_set(t_a, a_id, E'  방구\n 대장 ', 2);
  IF res->'titles'->a_id IS DISTINCT FROM '{"text": "방구 대장", "tone": 2}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 정한 칭호가 다르다 %', res->'titles'->a_id; END IF;
  code := NULL;
  BEGIN PERFORM public.office_session_title_set(t_a, b_id, '남의 것', 0); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
  IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 남의 칭호를 정하는 것의 번호가 다르다 %', code; END IF;
  res := public.office_session_title_set(t_owner, b_id, '야근요정', 5);
  IF res->'titles'->b_id->>'text' IS DISTINCT FROM '야근요정' THEN RAISE EXCEPTION 'SMOKE: 주인이 정한 칭호가 다르다'; END IF;
  -- 같은 값은 아무것도 쓰지 않는다(아래에서 신호의 수로 본다).
  PERFORM public.office_session_title_set(t_b, b_id, '야근요정', 5);
  FOREACH call IN ARRAY ARRAY[
    format('public.office_session_title_set(%L, %L, %L, 0)', t_a, a_id, repeat('가', 13)), format('public.office_session_title_set(%L, %L, ''색'', 6)', t_a, a_id),
    format('public.office_session_title_set(%L, %L, ''색'', NULL)', t_a, a_id), format('public.office_session_title_set(%L, %L, ''밖'', 0)', t_owner, c_id),
    format('public.office_session_title_set(%L, NULL, ''없음'', 0)', t_owner)] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT ' || call; EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
    IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 받으면 안 되는 칭호다(%) %', code, left(call, 60); END IF;
  END LOOP;

  -- 5) 맞추기의 답에 전부 실린다. 떼면 사라진다.
  res := public.office_session_sync(t_b, '{}');
  IF res->'titles' IS DISTINCT FROM before_titles || jsonb_build_object(a_id, jsonb_build_object('text', '방구 대장', 'tone', 2), b_id, jsonb_build_object('text', '야근요정', 'tone', 5)) THEN RAISE EXCEPTION 'SMOKE: 맞추기의 칭호가 다르다'; END IF;
  IF NOT res ?& ARRAY['access', 'scene', 'arts', 'people', 'chat', 'titles'] THEN RAISE EXCEPTION 'SMOKE: 맞추기의 칸이 빠졌다'; END IF;
  PERFORM public.office_session_title_set(t_owner, a_id, NULL, NULL);
  IF public.office_session_title_set(t_b, b_id, ' ', 1)->'titles' IS DISTINCT FROM before_titles THEN RAISE EXCEPTION 'SMOKE: 뗀 칭호가 남았다'; END IF;

  -- 6) 신호: 바뀐 네 번(정하기 둘 · 떼기 둘)에 하나씩, 내용 없이.
  RESET ROLE;
  SELECT count(*), string_agg(DISTINCT m.payload::TEXT, ' ') FILTER (WHERE (m.payload - ARRAY['table', 'op', 'id']) <> '{}'::JSONB OR m.event <> 'office-scene-changed')
    INTO after_signals, said FROM realtime.messages m WHERE m.payload->>'table' = 'office_titles';
  IF after_signals - before_signals <> 4 THEN RAISE EXCEPTION 'SMOKE: 신호가 네 번이 아니다 %', after_signals - before_signals; END IF;
  IF said IS NOT NULL THEN RAISE EXCEPTION 'SMOKE: 신호에 다른 것이 실렸다 %', said; END IF;

  RAISE EXCEPTION 'OFFICE TITLES SMOKE OK — 모두 되돌린다';
END $smoke$;
