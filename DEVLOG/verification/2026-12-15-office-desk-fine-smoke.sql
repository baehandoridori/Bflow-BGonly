-- 사무실 책상 소품의 '또렷한 그림' 서버 글(DEVLOG/migrations/2026-12-15-office-desk-fine.sql)의 확인 글. 같이 있기의 서버 글(2026-12-14)이 이미 있는 서버에서 쓴다.
--
-- 쓰는 법 둘 다 같다 — 한 묶음(배치)으로 실행하고, 맨 끝에서 일부러 실패시켜 전부 되돌린다. BEGIN 을 적지 않는다
-- (명시한 BEGIN 은 오류 때 잠금을 쥔 채 남는다). 실패 글이 'OFFICE DESK FINE SMOKE OK …' 면 통과다. 다른 글이면 그것이 까닭이다.
--   예행(적용 전): 서버 글 전체 뒤에 이 글을 붙여 한 묶음으로. 끝나면 함수는 앞의 것 그대로다.
--   확인(적용 뒤): 이 글만.
-- 실제 사람의 줄은 하나도 고치지 않는다. 시험 사용자 셋과 지어낸 토큰은 이 묶음 안에서만 산다. 되돌려지므로 신호도 나가지 않는다.
-- 실행한 뒤 'idle in transaction' 이 0 인지 본다:
--   SELECT count(*) FROM pg_stat_activity WHERE state LIKE 'idle in transaction%';

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '45s';

DO $smoke$
DECLARE
  owner_id TEXT := 'fcc4b438-2696-4e88-a03f-d6f34e73e08f';
  tag TEXT := substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8);
  a_id TEXT; b_id TEXT; c_id TEXT; t_owner TEXT; t_a TEXT; t_b TEXT; t_c TEXT;
  res JSONB; code TEXT; call TEXT; before_signals BIGINT; after_signals BIGINT;
  small TEXT := repeat('A', 1366) || '=='; draw TEXT := repeat('B', 6482) || '=='; photo TEXT := repeat('C', 22866) || '==';
  plain JSONB; fine JSONB; full_desk JSONB; bad JSONB;
  lay JSONB := '{"version":1,"rooms":[{"id":"r1"}],"props":[],"wallItems":[],"spawn":{"x":1,"z":1,"dir":"D"}}'::JSONB;
BEGIN
  a_id := 'smoke-a-' || tag; b_id := 'smoke-b-' || tag; c_id := 'smoke-c-' || tag;
  t_owner := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_a := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_b := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_c := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');

  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = owner_id) THEN RAISE EXCEPTION 'SMOKE: 주인 계정이 users 에 없다'; END IF;
  INSERT INTO public.users(id, name, role, password)
    VALUES (a_id, '__소품검증 손님' || tag, 'user', 'x'), (b_id, '__소품검증 손님둘' || tag, 'user', 'x'), (c_id, '__소품검증 밖' || tag, 'admin', 'x');
  INSERT INTO public.app_sessions(token_hash, user_id, expires_at)
    SELECT encode(sha256(convert_to(x.t, 'UTF8')), 'hex'), x.u, now() + interval '5 minutes' FROM (VALUES (t_owner, owner_id), (t_a, a_id), (t_b, b_id), (t_c, c_id)) x(t, u);

  SET LOCAL ROLE anon;
  IF current_user <> 'anon' THEN RAISE EXCEPTION 'SMOKE: anon 이 아니다'; END IF;
  -- 손님 둘을 명단에 넣는다(첫 배치가 아직 없으면 하나 올린다).
  IF (public.office_session_access(t_owner)->>'version')::INTEGER = 0 THEN PERFORM public.office_session_scene_save(t_owner, 0, gen_random_uuid(), NULL, 1, lay, NULL, NULL); END IF;
  PERFORM public.office_session_viewer_set(t_owner, a_id, true);
  PERFORM public.office_session_viewer_set(t_owner, b_id, true);
  RESET ROLE;
  SELECT count(*) INTO before_signals FROM realtime.messages m WHERE m.payload->>'table' = 'office_people';
  SET LOCAL ROLE anon;

  plain := jsonb_build_object('items', '[{"kind":"drawn-1","x":0,"z":0}]'::JSONB, 'arts', jsonb_build_array(jsonb_build_object('id', 'drawn-1', 'data', small)));
  fine := jsonb_build_object('items', '[{"kind":"drawn-1","x":0,"z":0}]'::JSONB, 'arts', jsonb_build_array(
    jsonb_build_object('id', 'drawn-1', 'data', small, 'fine', draw), jsonb_build_object('id', 'drawn-2', 'data', small, 'fine', photo), jsonb_build_object('id', 'drawn-3', 'data', small)));
  full_desk := jsonb_build_object('items', '[]'::JSONB, 'arts', (SELECT jsonb_agg(jsonb_build_object('id', 'drawn-' || n, 'data', small, 'fine', photo)) FROM generate_series(1, 12) n));

  -- 1) 틀린 토큰과 명단 밖의 사람(관리자여도)은 42501.
  FOREACH call IN ARRAY ARRAY[repeat('0', 64), t_c] LOOP
    code := NULL;
    BEGIN PERFORM public.office_session_me_save(call, 'desk', fine); EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: 명단 밖의 사람이 책상을 저장했다'; END IF;
  END LOOP;

  -- 2) 예전 앱의 책상(16점만) · 또렷한 그림이 섞인 책상 · 128점 열두 장이 모두 저장되고, 같이 보는 사람에게 글자 그대로 간다.
  FOREACH bad IN ARRAY ARRAY[plain, fine, full_desk] LOOP
    res := public.office_session_me_save(t_a, 'desk', bad);
    IF public.office_session_me_save(t_a, 'desk', bad) IS DISTINCT FROM res THEN RAISE EXCEPTION 'SMOKE: 같은 책상에 번호가 올랐다'; END IF;
    IF public.office_session_sync(t_b, '{}')->'people'->'desks'->a_id IS DISTINCT FROM bad THEN RAISE EXCEPTION 'SMOKE: 같이 보는 사람이 받은 책상이 다르다'; END IF;
  END LOOP;

  -- 3) 받으면 안 되는 책상은 22023: 길이가 다른 그림 · base64 가 아닌 글자 · 글이 아닌 값 · 또렷한 그림을 뺀 크기가 예전 한도를 넘는 것.
  FOREACH bad IN ARRAY ARRAY[
    jsonb_set(plain, '{arts,0,fine}', to_jsonb(draw || 'B')), jsonb_set(plain, '{arts,0,fine}', to_jsonb('!' || substr(draw, 2))), jsonb_set(plain, '{arts,0,fine}', '1'::JSONB),
    jsonb_set(plain, '{arts,0,fine}', 'null'::JSONB), jsonb_set(fine, '{arts,0,data}', to_jsonb(draw)), fine || jsonb_build_object('look', jsonb_build_object('n', repeat('y', 24000))),
    plain || jsonb_build_object('look', jsonb_build_object('n', repeat('y', 24000)))] LOOP
    code := NULL;
    BEGIN PERFORM public.office_session_me_save(t_a, 'desk', bad); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
    IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 받으면 안 되는 책상이다(%) %', code, left(bad::TEXT, 80); END IF;
  END LOOP;

  -- 4) 신호: 바뀐 세 번에 하나씩.
  RESET ROLE;
  SELECT count(*) INTO after_signals FROM realtime.messages m WHERE m.payload->>'table' = 'office_people';
  IF after_signals - before_signals <> 3 THEN RAISE EXCEPTION 'SMOKE: 신호가 세 번이 아니다 %', after_signals - before_signals; END IF;

  RAISE EXCEPTION 'OFFICE DESK FINE SMOKE OK — 모두 되돌린다';
END $smoke$;
