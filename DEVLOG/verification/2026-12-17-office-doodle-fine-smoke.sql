-- 사무실 낙서의 또렷한 판 서버 글(DEVLOG/migrations/2026-12-17-office-doodle-fine.sql)의 확인 글. 같이 있기 · 칭호 · 책상에서 놀기(2026-12-16)의 서버 글이 이미 있는 서버에서 쓴다.
--
-- 쓰는 법 둘 다 같다 — 한 묶음(배치)으로 실행하고, 맨 끝에서 일부러 실패시켜 전부 되돌린다. BEGIN 을 적지 않는다
-- (명시한 BEGIN 은 오류 때 잠금을 쥔 채 남는다). 실패 글이 'OFFICE DOODLE FINE SMOKE OK …' 면 통과다. 다른 글이면 그것이 까닭이다.
--   예행(적용 전): 서버 글 전체 뒤에 이 글을 붙여 한 묶음으로. 끝나면 칸도 함수도 남지 않는다.
--   확인(적용 뒤): 이 글만.
-- 실제 사람의 줄은 하나도 고치지 않는다(시험 사용자 둘의 모니터에만 그린다). 시험 사용자와 지어낸 토큰은 이 묶음 안에서만 산다.
-- 되돌려지므로 신호도 나가지 않는다. 실행한 뒤 'idle in transaction' 이 0 인지 본다:
--   SELECT count(*) FROM pg_stat_activity WHERE state LIKE 'idle in transaction%';

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '45s';

DO $smoke$
DECLARE
  owner_id TEXT := 'fcc4b438-2696-4e88-a03f-d6f34e73e08f';
  tag TEXT := substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8);
  a_id TEXT; b_id TEXT; c_id TEXT; t_owner TEXT; t_a TEXT; t_b TEXT; t_c TEXT;
  res JSONB; code TEXT; call TEXT; before_signals BIGINT; after_signals BIGINT; said TEXT;
  one TEXT := repeat('A', 13308); two TEXT := repeat('B', 13308); sharp TEXT := repeat('C', 50172); sharper TEXT := repeat('D', 50172);
  lay JSONB := '{"version":1,"rooms":[{"id":"r1"}],"props":[],"wallItems":[],"spawn":{"x":1,"z":1,"dir":"D"}}'::JSONB;
BEGIN
  a_id := 'smoke-a-' || tag; b_id := 'smoke-b-' || tag; c_id := 'smoke-c-' || tag;
  t_owner := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_a := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_b := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_c := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');

  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = owner_id) THEN RAISE EXCEPTION 'SMOKE: 주인 계정이 users 에 없다'; END IF;
  INSERT INTO public.users(id, name, role, password)
    VALUES (a_id, '__또렷검증 손님' || tag, 'user', 'x'), (b_id, '__또렷검증 손님둘' || tag, 'user', 'x'), (c_id, '__또렷검증 밖' || tag, 'admin', 'x');
  INSERT INTO public.app_sessions(token_hash, user_id, expires_at)
    SELECT encode(sha256(convert_to(x.t, 'UTF8')), 'hex'), x.u, now() + interval '5 minutes' FROM (VALUES (t_owner, owner_id), (t_a, a_id), (t_b, b_id), (t_c, c_id)) x(t, u);
  SELECT count(*) INTO before_signals FROM realtime.messages m WHERE m.payload->>'table' = 'office_doodles';

  SET LOCAL ROLE anon;
  IF current_user <> 'anon' THEN RAISE EXCEPTION 'SMOKE: anon 이 아니다'; END IF;

  -- 1) anon 은 표에도 안쪽 함수에도 직접 닿을 수 없다(새 칸이 생겨도).
  FOREACH call IN ARRAY ARRAY['SELECT fine FROM public.office_doodles', 'UPDATE public.office_doodles SET fine = NULL WHERE user_id = ''x''', 'SELECT public.office_doodles_page(''[]'', ''{}'')'] LOOP
    code := NULL;
    BEGIN EXECUTE call; EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: anon 이 할 수 있다 — %', call; END IF;
  END LOOP;

  -- 2) 손님 둘을 명단에 넣는다(첫 배치가 아직 없으면 하나 올린다).
  IF (public.office_session_access(t_owner)->>'version')::INTEGER = 0 THEN PERFORM public.office_session_scene_save(t_owner, 0, gen_random_uuid(), NULL, 1, lay, NULL, NULL); END IF;
  PERFORM public.office_session_viewer_set(t_owner, a_id, true);
  PERFORM public.office_session_viewer_set(t_owner, b_id, true);

  -- 3) 틀린 토큰과 명단 밖의 사람(관리자여도)은 다섯 인자의 것도 42501.
  FOREACH code IN ARRAY ARRAY[repeat('0', 64), t_c] LOOP
    said := NULL;
    BEGIN PERFORM public.office_session_doodle_save(code, a_id, 0, one, sharp); EXCEPTION WHEN insufficient_privilege THEN said := SQLSTATE; END;
    IF said IS NULL THEN RAISE EXCEPTION 'SMOKE: 명단 밖의 사람이 또렷한 낙서를 걸 수 있다'; END IF;
  END LOOP;

  -- 4) 다섯 인자: 건다 → 같은 것 다시(그대로) → data 만 같고 fine 이 다르면 쓴다 → 넷 인자로 같은 data 는 그대로(fine 이 남는다) → 넷 인자로 다른 data 는 fine 을 비운다.
  IF public.office_session_doodle_save(t_b, a_id, 0, one, sharp)->>'version' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'SMOKE: 첫 또렷한 낙서의 번호가 다르다'; END IF;
  IF public.office_session_doodle_save(t_b, a_id, 0, one, sharp)->>'version' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'SMOKE: 같은 낙서를 다시 보낸 답이 다르다'; END IF;
  IF public.office_session_doodle_save(t_a, a_id, 1, one, sharper)->>'version' IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'SMOKE: 또렷한 판만 바꾼 답이 다르다'; END IF;
  IF public.office_session_doodle_save(t_b, a_id, 0, one)->>'version' IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'SMOKE: 옛 앱이 같은 그림을 다시 건 답이 다르다'; END IF;
  res := public.office_session_sync(t_b, '{"doodles":{}}');
  IF res#>>ARRAY['doodles', 'changed', a_id, 'fine'] IS DISTINCT FROM sharper THEN RAISE EXCEPTION 'SMOKE: 옛 앱의 같은 그림이 또렷한 판을 지웠다'; END IF;
  IF public.office_session_doodle_save(t_b, a_id, 2, two)->>'version' IS DISTINCT FROM '3' THEN RAISE EXCEPTION 'SMOKE: 옛 앱이 고쳐 그린 답이 다르다'; END IF;
  res := public.office_session_sync(t_b, '{"doodles":{}}');
  IF (res#>ARRAY['doodles', 'changed', a_id] ? 'fine' OR res#>>ARRAY['doodles', 'changed', a_id, 'data'] IS DISTINCT FROM two) IS NOT FALSE THEN RAISE EXCEPTION 'SMOKE: 옛 앱이 그린 뒤에 또렷한 판이 남았다'; END IF;
  -- 또렷한 판 없이 다섯 인자로 걸어도 된다(넷 인자의 것과 같다).
  IF public.office_session_doodle_save(t_a, b_id, 0, one, NULL)->>'version' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'SMOKE: 또렷한 판 없이 건 답이 다르다'; END IF;

  -- 5) 거절: 모양(길이 · 글자 · 지우면서 fine · data 의 길이) 22023, 어긋난 번호 PT409, 명단 밖의 모니터 22023.
  FOREACH call IN ARRAY ARRAY[
    format('22023 public.office_session_doodle_save(%L, %L, 3, %L, %L)', t_a, a_id, one, left(sharp, 50171)), format('22023 public.office_session_doodle_save(%L, %L, 3, %L, %L)', t_a, a_id, one, left(sharp, 50171) || '!'),
    format('22023 public.office_session_doodle_save(%L, %L, 3, NULL, %L)', t_a, a_id, sharp), format('22023 public.office_session_doodle_save(%L, %L, 3, %L, %L)', t_a, a_id, left(one, 13307), sharp),
    format('PT409 public.office_session_doodle_save(%L, %L, 1, %L, %L)', t_a, a_id, one, sharp), format('22023 public.office_session_doodle_save(%L, %L, 0, %L, %L)', t_owner, c_id, one, sharp)] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT ' || substr(call, 7); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
    IF code IS DISTINCT FROM left(call, 5) THEN RAISE EXCEPTION 'SMOKE: 또렷한 낙서의 거절이 다르다(%) %', code, left(call, 50); END IF;
  END LOOP;
  -- 주인이 b 의 모니터에 덮어 그린다 → a 는 자리 주인도 그린 사람도 아니라 못 지운다(22023) → 주인이 다섯 인자로 지운다(번호는 는다).
  IF public.office_session_doodle_save(t_owner, b_id, 1, one, sharp)->>'version' IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'SMOKE: 덮어 그린 답이 다르다'; END IF;
  code := NULL;
  BEGIN PERFORM public.office_session_doodle_save(t_a, b_id, 2, NULL, NULL); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
  IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 남의 낙서를 지우는 것의 번호가 다르다 %', code; END IF;
  IF public.office_session_doodle_save(t_owner, b_id, 2, NULL, NULL)->>'version' IS DISTINCT FROM '3' THEN RAISE EXCEPTION 'SMOKE: 지운 답이 다르다'; END IF;

  -- 6) 맞추기: 또렷한 판이 있는 것만 그 칸이 오고, 번호가 같으면 아무것도 오지 않는다(받는 양이 늘지 않는다). 묻지 않은 앱에는 여전히 null.
  PERFORM public.office_session_doodle_save(t_owner, a_id, 3, one, sharp);
  res := public.office_session_sync(t_a, '{"doodles":{}}');
  IF (res#>>ARRAY['doodles', 'changed', a_id, 'fine'] = sharp AND res#>>ARRAY['doodles', 'changed', a_id, 'data'] = one
    AND res#>ARRAY['doodles', 'changed', b_id] = jsonb_build_object('by', owner_id, 'at', res#>ARRAY['doodles', 'changed', b_id, 'at'], 'data', NULL)) IS NOT TRUE THEN
    RAISE EXCEPTION 'SMOKE: 맞추기의 낙서가 다르다';
  END IF;
  res := public.office_session_sync(t_a, jsonb_build_object('doodles', res#>'{doodles,now}'));
  IF res#>'{doodles,changed}' IS DISTINCT FROM '{}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 가진 것을 또 보낸다'; END IF;
  IF public.office_session_sync(t_a, '{}')->'doodles' <> 'null'::JSONB THEN RAISE EXCEPTION 'SMOKE: 묻지 않은 앱에 실렸다'; END IF;

  -- 7) 신호: 쓴 문장마다 하나(a 에 다섯 인자 둘 · 넷 인자 하나 · b 에 셋 · a 에 주인 하나 = 일곱, 그대로인 것은 없다), 내용은 없다.
  RESET ROLE;
  SELECT count(*), string_agg(DISTINCT m.payload::TEXT, ' ') FILTER (WHERE (m.payload - ARRAY['table', 'op', 'id']) <> '{}'::JSONB OR m.event <> 'office-scene-changed')
    INTO after_signals, said FROM realtime.messages m WHERE m.payload->>'table' = 'office_doodles';
  IF after_signals - before_signals <> 7 THEN RAISE EXCEPTION 'SMOKE: 신호의 수가 다르다 %', after_signals - before_signals; END IF;
  IF said IS NOT NULL THEN RAISE EXCEPTION 'SMOKE: 신호에 다른 것이 실렸다 %', said; END IF;
  -- 표도 한도를 안다.
  code := NULL;
  BEGIN UPDATE public.office_doodles d SET fine = 'AAAA' WHERE d.user_id = a_id; EXCEPTION WHEN check_violation THEN code := SQLSTATE; END;
  IF code IS DISTINCT FROM '23514' THEN RAISE EXCEPTION 'SMOKE: 표가 틀린 또렷한 판을 받았다'; END IF;

  RAISE EXCEPTION 'OFFICE DOODLE FINE SMOKE OK — 모두 되돌린다';
END $smoke$;
