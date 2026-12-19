-- 사무실 '장난 받지 않기를 계정에도' 서버 글(DEVLOG/migrations/2026-12-20-office-noprank.sql)의 확인 글.
-- 같이 있기 · 칭호 · … · 손님 그림(2026-12-18-office-guest-art.sql)의 서버 글이 이미 있는 서버에서 쓴다.
--
-- 쓰는 법 둘 다 같다 — 한 묶음(배치)으로 실행하고, 맨 끝에서 일부러 실패시켜 전부 되돌린다. BEGIN 을 적지 않는다
-- (명시한 BEGIN 은 오류 때 잠금을 쥔 채 남는다). 실패 글이 'OFFICE NOPRANK SMOKE OK …' 면 통과다. 다른 글이면 그것이 까닭이다.
--   예행(적용 전): 서버 글 전체 뒤에 이 글을 붙여 한 묶음으로. 끝나면 칸도 함수도 남지 않는다.
--   확인(적용 뒤): 이 글만.
-- 실제 사람의 줄은 하나도 남지 않는다(시험 사용자 셋만 쓰고, 모두 되돌린다). 되돌려지므로 신호도 나가지 않는다.
-- 실행한 뒤 'idle in transaction' 이 0 인지 본다: SELECT count(*) FROM pg_stat_activity WHERE state LIKE 'idle in transaction%';
-- 이 글은 아직 한 번도 실제 DB 에서 돌려 보지 않았다(2026-12-19 작성 — 이 PC 에 PostgreSQL 호환 실행기가 없었다). 처음 돌릴 때 실패 글이 SMOKE 의 것이
-- 아니면 이 글의 잘못일 수 있다.

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '45s';

DO $smoke$
DECLARE
  owner_id TEXT := 'fcc4b438-2696-4e88-a03f-d6f34e73e08f';
  tag TEXT := substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8);
  a_id TEXT; b_id TEXT; c_id TEXT; t_owner TEXT; t_a TEXT; t_b TEXT; t_c TEXT;
  res JSONB; code TEXT; call TEXT; before_signals BIGINT; after_signals BIGINT; before_odd BIGINT; after_odd BIGINT; plain TEXT;
  lay JSONB := '{"version":1,"rooms":[{"id":"r1"}],"props":[],"wallItems":[],"spawn":{"x":1,"z":1,"dir":"D"}}'::JSONB;
BEGIN
  a_id := 'smoke-a-' || tag; b_id := 'smoke-b-' || tag; c_id := 'smoke-c-' || tag;
  t_owner := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_a := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_b := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_c := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');

  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = owner_id) THEN RAISE EXCEPTION 'SMOKE: 주인 계정이 users 에 없다'; END IF;
  INSERT INTO public.users(id, name, role, password)
    VALUES (a_id, '__장난검증 손님' || tag, 'user', 'x'), (b_id, '__장난검증 손님둘' || tag, 'user', 'x'), (c_id, '__장난검증 밖' || tag, 'admin', 'x');
  INSERT INTO public.app_sessions(token_hash, user_id, expires_at)
    SELECT encode(sha256(convert_to(x.t, 'UTF8')), 'hex'), x.u, now() + interval '5 minutes' FROM (VALUES (t_owner, owner_id), (t_a, a_id), (t_b, b_id), (t_c, c_id)) x(t, u);
  IF (public.office_session_access(t_owner)->>'version')::INTEGER = 0 THEN PERFORM public.office_session_scene_save(t_owner, 0, gen_random_uuid(), NULL, 1, lay, NULL, NULL); END IF;
  PERFORM public.office_session_viewer_set(t_owner, a_id, true);
  PERFORM public.office_session_viewer_set(t_owner, b_id, true);
  -- 묻지 않은 앱(v1.169.0 까지)이 받는 답: 이 뒤에 설정을 바꿔도 이 답은 그대로여야 한다(칸이 아예 없다).
  plain := public.office_session_sync(t_b, '{}')::TEXT;
  SELECT count(*), count(*) FILTER (WHERE (m.payload - ARRAY['table', 'op', 'id']) <> '{}'::JSONB OR m.event <> 'office-scene-changed')
    INTO before_signals, before_odd FROM realtime.messages m WHERE m.payload->>'table' = 'office_people';

  SET LOCAL ROLE anon;
  IF current_user <> 'anon' THEN RAISE EXCEPTION 'SMOKE: anon 이 아니다'; END IF;

  -- 1) anon 은 표에 직접 닿을 수 없다(새 칸이 생겨도).
  FOREACH call IN ARRAY ARRAY['SELECT noprank FROM public.office_people', 'UPDATE public.office_people SET noprank = true WHERE user_id = ''x'''] LOOP
    code := NULL;
    BEGIN EXECUTE call; EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: anon 이 할 수 있다 — %', call; END IF;
  END LOOP;

  -- 2) 틀린 토큰과 명단 밖의 사람(관리자여도)은 42501.
  FOREACH call IN ARRAY ARRAY[repeat('0', 64), t_c] LOOP
    code := NULL;
    BEGIN PERFORM public.office_session_noprank_set(call, c_id, true); EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: 명단 밖의 사람이 설정을 적을 수 있다'; END IF;
  END LOOP;

  -- 3) 내 것만(주인도 남의 것은 22023) · 모양이 틀리면 22023 · 같은 값은 쓰지 않는다.
  FOREACH call IN ARRAY ARRAY[
    format('public.office_session_noprank_set(%L, %L, true)', t_b, a_id),
    format('public.office_session_noprank_set(%L, %L, true)', t_owner, a_id),
    format('public.office_session_noprank_set(%L, NULL, true)', t_a),
    format('public.office_session_noprank_set(%L, %L, NULL)', t_a, a_id)] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT ' || call; EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
    IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 설정의 거절이 다르다(%) %', code, left(call, 60); END IF;
  END LOOP;
  IF public.office_session_noprank_set(t_a, a_id, true) IS DISTINCT FROM '{"on": true}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 켠 답이 다르다'; END IF;
  IF public.office_session_noprank_set(t_a, a_id, true) IS DISTINCT FROM '{"on": true}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 같은 값의 답이 다르다'; END IF;
  IF public.office_session_noprank_set(t_b, b_id, false) IS DISTINCT FROM '{"on": false}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 끈 답이 다르다'; END IF;

  -- 4) 맞추기: 묻는 앱에는 적은 사람만(켬 · 끔), 묻지 않은 앱에는 칸이 아예 없고 답도 앞과 같다.
  res := public.office_session_sync(t_owner, '{"noprank":true}');
  IF res->'noprank' IS DISTINCT FROM jsonb_build_object(a_id, true, b_id, false) THEN RAISE EXCEPTION 'SMOKE: 맞추기의 설정이 다르다 %', res->'noprank'; END IF;
  IF public.office_session_sync(t_b, '{}') ? 'noprank' THEN RAISE EXCEPTION 'SMOKE: 묻지 않은 앱에 설정 칸이 실렸다'; END IF;
  IF public.office_session_sync(t_b, '{"noprank":1}') ? 'noprank' THEN RAISE EXCEPTION 'SMOKE: 참이 아닌 물음에 설정 칸이 실렸다'; END IF;
  -- 설정을 처음 적은 사람에게는 빈 사람 줄(책상 · 캐릭터 번호 0)이 생겨 people.now 에 [0, 0] 이 하나 는다 — 옛 앱도 '책상 · 캐릭터 없음'으로 읽는다.
  -- 그 두 줄만 빼면 답이 앞과 같아야 한다(2026-12-19 운영 예행에서 처음 글이 이것까지 같다고 본 것을 바로잡음).
  IF (public.office_session_sync(t_b, '{}') #- ARRAY['people', 'now', a_id] #- ARRAY['people', 'now', b_id])
    IS DISTINCT FROM (plain::JSONB #- ARRAY['people', 'now', a_id] #- ARRAY['people', 'now', b_id]) THEN RAISE EXCEPTION 'SMOKE: 묻지 않은 앱의 답이 달라졌다'; END IF;
  IF public.office_session_sync(t_b, '{}')#>ARRAY['people', 'now', a_id] IS DISTINCT FROM '[0, 0]'::JSONB THEN RAISE EXCEPTION 'SMOKE: 새 사람 줄이 빈 줄이 아니다'; END IF;
  -- 명단에서 빠진 사람의 설정은 실리지 않는다.
  RESET ROLE;
  PERFORM public.office_session_viewer_set(t_owner, b_id, false);
  SET LOCAL ROLE anon;
  res := public.office_session_sync(t_a, '{"noprank":true}');
  IF res->'noprank' IS DISTINCT FROM jsonb_build_object(a_id, true) THEN RAISE EXCEPTION 'SMOKE: 명단 밖의 설정이 실렸다 %', res->'noprank'; END IF;

  -- 5) 신호: 설정을 바꾼 문장마다 하나(a 켬 · b 끔 = 둘 — 같은 값은 없다), 내용은 없다. 명단 고치기의 신호는 office_viewers 의 것이라 세지 않는다.
  RESET ROLE;
  SELECT count(*), count(*) FILTER (WHERE (m.payload - ARRAY['table', 'op', 'id']) <> '{}'::JSONB OR m.event <> 'office-scene-changed')
    INTO after_signals, after_odd FROM realtime.messages m WHERE m.payload->>'table' = 'office_people';
  IF after_signals - before_signals <> 2 THEN RAISE EXCEPTION 'SMOKE: 신호의 수가 다르다 %', after_signals - before_signals; END IF;
  IF after_odd <> before_odd THEN RAISE EXCEPTION 'SMOKE: 신호에 내용이 실렸거나 다른 신호가 나갔다'; END IF;

  RAISE EXCEPTION 'OFFICE NOPRANK SMOKE OK — 모두 되돌린다';
END $smoke$;
