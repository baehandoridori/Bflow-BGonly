-- 사무실 '액팅의 보관' 서버 글(DEVLOG/migrations/2026-12-24-office-acts.sql)의 확인 글. 같이 있기의 서버 글이 이미 있는 서버에서 쓴다.
--
-- 쓰는 법 둘 다 같다 — 한 묶음(배치)으로 실행하고, 맨 끝에서 일부러 실패시켜 전부 되돌린다. BEGIN 을 적지 않는다
-- (명시한 BEGIN 은 오류 때 잠금을 쥔 채 남는다). 실패 글이 'OFFICE ACTS SMOKE OK …' 면 통과다. 다른 글이면 그것이 까닭이다.
--   예행(적용 전): 서버 글 전체 뒤에 이 글을 붙여 한 묶음으로. 끝나면 표도 함수도 남지 않는다.
--   확인(적용 뒤): 이 글만.
-- 실제 사람의 줄은 하나도 남지 않는다(시험 사용자 셋만 쓰고, 모두 되돌린다).
-- 실행한 뒤 'idle in transaction' 이 0 인지 본다: SELECT count(*) FROM pg_stat_activity WHERE state LIKE 'idle in transaction%';

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '45s';

DO $smoke$
DECLARE
  owner_id TEXT := 'fcc4b438-2696-4e88-a03f-d6f34e73e08f';
  tag TEXT := substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8);
  a_id TEXT; b_id TEXT; c_id TEXT; t_owner TEXT; t_a TEXT; t_b TEXT; t_c TEXT;
  res JSONB; code TEXT; call TEXT; i INTEGER;
  look TEXT := '{"v":1,"at":null,"outfit":"o-first","mark":"m1"}';
  lay JSONB := '{"version":1,"rooms":[{"id":"r1"}],"props":[],"wallItems":[],"spawn":{"x":1,"z":1,"dir":"D"}}'::JSONB;
BEGIN
  a_id := 'smoke-a-' || tag; b_id := 'smoke-b-' || tag; c_id := 'smoke-c-' || tag;
  t_owner := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_a := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_b := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_c := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');

  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = owner_id) THEN RAISE EXCEPTION 'SMOKE: 주인 계정이 users 에 없다'; END IF;
  INSERT INTO public.users(id, name, role, password)
    VALUES (a_id, '__액팅검증 손님' || tag, 'user', 'x'), (b_id, '__액팅검증 손님둘' || tag, 'user', 'x'), (c_id, '__액팅검증 밖' || tag, 'admin', 'x');
  INSERT INTO public.app_sessions(token_hash, user_id, expires_at)
    SELECT encode(sha256(convert_to(x.t, 'UTF8')), 'hex'), x.u, now() + interval '5 minutes' FROM (VALUES (t_owner, owner_id), (t_a, a_id), (t_b, b_id), (t_c, c_id)) x(t, u);
  IF (public.office_session_access(t_owner)->>'version')::INTEGER = 0 THEN PERFORM public.office_session_scene_save(t_owner, 0, gen_random_uuid(), NULL, 1, lay, NULL, NULL); END IF;
  PERFORM public.office_session_viewer_set(t_owner, a_id, true);
  PERFORM public.office_session_viewer_set(t_owner, b_id, true);

  SET LOCAL ROLE anon;
  IF current_user <> 'anon' THEN RAISE EXCEPTION 'SMOKE: anon 이 아니다'; END IF;

  -- 1) anon 은 표에 직접 닿을 수 없다.
  FOREACH call IN ARRAY ARRAY['SELECT piece FROM public.office_acts', 'DELETE FROM public.office_acts WHERE user_id = ''x''',
    'INSERT INTO public.office_acts(user_id, piece, version, data) VALUES (''x'', ''o-a'', 1, ''AAAA'')'] LOOP
    code := NULL;
    BEGIN EXECUTE call; EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: anon 이 할 수 있다 — %', call; END IF;
  END LOOP;

  -- 2) 틀린 토큰과 명단 밖의 사람(관리자여도)은 42501.
  FOREACH call IN ARRAY ARRAY[repeat('0', 64), t_c] LOOP
    code := NULL;
    BEGIN PERFORM public.office_session_acts_read(call, c_id, '{"mine":{}}'); EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: 명단 밖의 사람이 읽을 수 있다'; END IF;
    code := NULL;
    BEGIN PERFORM public.office_session_acts_save(call, c_id, 'o-first', 0, 'AAAA', NULL); EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: 명단 밖의 사람이 저장할 수 있다'; END IF;
  END LOOP;

  -- 3) 내 것만(주인도 남의 것은 22023) · 모양 · 크기.
  FOREACH call IN ARRAY ARRAY[
    format('public.office_session_acts_save(%L, %L, ''o-first'', 0, ''AAAA'', NULL)', t_b, a_id),
    format('public.office_session_acts_save(%L, %L, ''o-first'', 0, ''AAAA'', NULL)', t_owner, a_id),
    format('public.office_session_acts_read(%L, %L, ''{}'')', t_b, a_id),
    format('public.office_session_acts_save(%L, %L, ''O-first'', 0, ''AAAA'', NULL)', t_a, a_id),
    format('public.office_session_acts_save(%L, %L, ''o-first'', -1, ''AAAA'', NULL)', t_a, a_id),
    format('public.office_session_acts_save(%L, %L, ''o-first'', 0, ''AAA'', NULL)', t_a, a_id),
    format('public.office_session_acts_save(%L, %L, ''o-first'', 0, ''AA A'', NULL)', t_a, a_id),
    format('public.office_session_acts_save(%L, %L, ''o-first'', 0, repeat(''A'', 1000004), NULL)', t_a, a_id),
    format('public.office_session_acts_save(%L, %L, ''look'', 0, NULL, NULL)', t_a, a_id),
    format('public.office_session_acts_save(%L, %L, ''look'', 0, ''{"outfit":"x"}'', NULL)', t_a, a_id),
    format('public.office_session_acts_save(%L, %L, ''look'', 0, ''not json'', NULL)', t_a, a_id)] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT ' || call; EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
    IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 거절이 다르다(%) %', code, left(call, 130); END IF;
  END LOOP;

  -- 4) 저장 · 같은 글 · 충돌 · 앞날의 때.
  res := public.office_session_acts_save(t_a, a_id, 'o-first', 0, 'AAAA', now() + interval '1 day');
  IF (res->>'version')::INTEGER <> 1 OR (res->>'at')::TIMESTAMPTZ > now() THEN RAISE EXCEPTION 'SMOKE: 처음 저장의 답이 다르다 %', res; END IF;
  res := public.office_session_acts_save(t_a, a_id, 'o-first', 0, 'AAAA', NULL);
  IF (res->>'version')::INTEGER <> 1 THEN RAISE EXCEPTION 'SMOKE: 같은 글의 답이 다르다 %', res; END IF;
  code := NULL;
  BEGIN PERFORM public.office_session_acts_save(t_a, a_id, 'o-first', 0, 'BBBB', NULL); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
  IF code IS DISTINCT FROM 'PT409' THEN RAISE EXCEPTION 'SMOKE: 충돌의 번호가 다르다 %', code; END IF;
  res := public.office_session_acts_save(t_a, a_id, 'o-first', 1, 'BBBB', NULL);
  IF res IS DISTINCT FROM '{"version": 2, "at": null}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 고친 답이 다르다 %', res; END IF;
  PERFORM public.office_session_acts_save(t_a, a_id, 'o-spare', 0, 'CCCC', NULL);
  PERFORM public.office_session_acts_save(t_a, a_id, 'look', 0, look, NULL);

  -- 5) 읽기: 내 것은 전부, 동료의 것은 지금 입은 모습만. 가진 번호면 본문이 없다. 명단 밖의 사람은 답에서 빠진다.
  res := public.office_session_acts_read(t_a, a_id, '{"mine":{}}');
  IF res->'mine'->'now' IS DISTINCT FROM '{"look":1,"o-first":2,"o-spare":1}'::JSONB OR res->'mine'->'changed'->'o-first'->>'data' <> 'BBBB' OR res->'others' <> '{}'::JSONB THEN
    RAISE EXCEPTION 'SMOKE: 내 읽기가 다르다 %', res; END IF;
  res := public.office_session_acts_read(t_b, b_id, jsonb_build_object('others', jsonb_build_object(a_id, '{}'::JSONB, c_id, '{}'::JSONB, b_id, '{}'::JSONB)));
  IF res->'mine' <> 'null'::JSONB OR res->'others'->a_id->'now' IS DISTINCT FROM '{"look":1,"o-first":2}'::JSONB OR res->'others'->a_id->'changed'->'look'->>'data' <> look
    OR res->'others' ? c_id OR res->'others'->b_id->'now' IS DISTINCT FROM '{}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 동료 읽기가 다르다 %', res; END IF;
  res := public.office_session_acts_read(t_b, b_id, jsonb_build_object('others', jsonb_build_object(a_id, '{"look":1,"o-first":2}'::JSONB)));
  IF res->'others'->a_id->'changed' IS DISTINCT FROM '{}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 가진 번호의 본문이 왔다 %', res; END IF;

  -- 6) 갈아입으면 새 벌만 보이고, 지운 자리는 본문이 NULL 이다.
  PERFORM public.office_session_acts_save(t_a, a_id, 'look', 1, replace(look, 'o-first', 'o-spare'), NULL);
  res := public.office_session_acts_read(t_b, b_id, jsonb_build_object('others', jsonb_build_object(a_id, '{"look":1,"o-first":2}'::JSONB)));
  IF res->'others'->a_id->'now' IS DISTINCT FROM '{"look":2,"o-spare":1}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 갈아입은 뒤가 다르다 %', res; END IF;
  res := public.office_session_acts_save(t_a, a_id, 'o-first', 2, NULL, NULL);
  IF (res->>'version')::INTEGER <> 3 THEN RAISE EXCEPTION 'SMOKE: 지운 답이 다르다 %', res; END IF;
  res := public.office_session_acts_read(t_a, a_id, '{"mine":{"look":2,"o-spare":1}}');
  IF res->'mine'->'changed' IS DISTINCT FROM '{"o-first":{"version":3,"data":null,"at":null}}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 지운 자리가 다르다 %', res; END IF;

  -- 7) 한 번에 싣는 본문: 다 싣지 못한 것은 번호만 온다.
  FOR i IN 1..4 LOOP PERFORM public.office_session_acts_save(t_a, a_id, 'o-big' || i, 0, repeat('A', 1000000), NULL); END LOOP;
  res := public.office_session_acts_read(t_a, a_id, '{"mine":{"look":2,"o-spare":1,"o-first":3}}');
  IF (SELECT count(*) FROM jsonb_object_keys(res->'mine'->'changed')) <> 2 OR NOT res->'mine'->'now' ? 'o-big4' THEN RAISE EXCEPTION 'SMOKE: 끊는 자리가 다르다'; END IF;

  -- 8) 조각은 60개까지.
  FOR i IN 1..53 LOOP PERFORM public.office_session_acts_save(t_a, a_id, 'o-n' || i, 0, 'AAAA', NULL); END LOOP;
  code := NULL;
  BEGIN PERFORM public.office_session_acts_save(t_a, a_id, 'o-over', 0, 'AAAA', NULL); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
  IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 조각 수의 거절이 다르다 %', code; END IF;

  RESET ROLE;
  -- 9) 명단에서 뺀 사람의 것은 답에서 빠진다.
  PERFORM public.office_session_viewer_set(t_owner, a_id, false);
  res := public.office_session_acts_read(t_b, b_id, jsonb_build_object('others', jsonb_build_object(a_id, '{}'::JSONB)));
  IF res->'others' <> '{}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 명단에서 뺀 사람의 것이 보인다'; END IF;

  RAISE EXCEPTION 'OFFICE ACTS SMOKE OK (모두 되돌렸다)';
END $smoke$;
