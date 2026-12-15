-- 사무실 '책상에서 놀기' 서버 글(DEVLOG/migrations/2026-12-16-office-desk-fun.sql)의 확인 글. 같이 있기(2026-12-14)와 칭호(2026-12-15)의 서버 글이 이미 있는 서버에서 쓴다.
--
-- 쓰는 법 둘 다 같다 — 한 묶음(배치)으로 실행하고, 맨 끝에서 일부러 실패시켜 전부 되돌린다. BEGIN 을 적지 않는다
-- (명시한 BEGIN 은 오류 때 잠금을 쥔 채 남는다). 실패 글이 'OFFICE DESK FUN SMOKE OK …' 면 통과다. 다른 글이면 그것이 까닭이다.
--   예행(적용 전): 서버 글 전체 뒤에 이 글을 붙여 한 묶음으로. 끝나면 표도 함수도 남지 않는다.
--   확인(적용 뒤): 이 글만.
-- 실제 사람의 줄은 하나도 고치지 않는다(시험 사용자 셋의 모니터와 책상에만 그리고 붙인다). 시험 사용자와 지어낸 토큰은 이 묶음 안에서만 산다.
-- 되돌려지므로 신호도 나가지 않는다. 실행한 뒤 'idle in transaction' 이 0 인지 본다:
--   SELECT count(*) FROM pg_stat_activity WHERE state LIKE 'idle in transaction%';

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '45s';

DO $smoke$
DECLARE
  owner_id TEXT := 'fcc4b438-2696-4e88-a03f-d6f34e73e08f';
  tag TEXT := substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8);
  a_id TEXT; b_id TEXT; c_id TEXT; t_owner TEXT; t_a TEXT; t_b TEXT; t_c TEXT;
  res JSONB; code TEXT; said TEXT; call TEXT; paper UUID := gen_random_uuid(); n INTEGER; stale INTEGER; before_signals BIGINT; after_signals BIGINT;
  one TEXT := repeat('A', 13308); two TEXT := repeat('B', 13308);
  lay JSONB := '{"version":1,"rooms":[{"id":"r1"}],"props":[],"wallItems":[],"spawn":{"x":1,"z":1,"dir":"D"}}'::JSONB;
BEGIN
  a_id := 'smoke-a-' || tag; b_id := 'smoke-b-' || tag; c_id := 'smoke-c-' || tag;
  t_owner := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_a := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_b := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_c := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');

  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = owner_id) THEN RAISE EXCEPTION 'SMOKE: 주인 계정이 users 에 없다'; END IF;
  INSERT INTO public.users(id, name, role, password)
    VALUES (a_id, '__놀기검증 손님' || tag, 'user', 'x'), (b_id, '__놀기검증 손님둘' || tag, 'user', 'x'), (c_id, '__놀기검증 밖' || tag, 'admin', 'x');
  INSERT INTO public.app_sessions(token_hash, user_id, expires_at)
    SELECT encode(sha256(convert_to(x.t, 'UTF8')), 'hex'), x.u, now() + interval '5 minutes' FROM (VALUES (t_owner, owner_id), (t_a, a_id), (t_b, b_id), (t_c, c_id)) x(t, u);
  SELECT count(*) INTO before_signals FROM realtime.messages m WHERE m.payload->>'table' IN ('office_doodles', 'office_stickies', 'office_loose');
  -- 열나흘이 지난 쪽지가 실제로 있으면 처음 붙일 때 그것을 치우는 신호가 하나 더 나간다.
  stale := (EXISTS (SELECT 1 FROM public.office_stickies s WHERE s.created_at <= now() - interval '14 days'))::INTEGER;

  SET LOCAL ROLE anon;
  IF current_user <> 'anon' THEN RAISE EXCEPTION 'SMOKE: anon 이 아니다'; END IF;

  -- 1) anon 은 표에도 안쪽 함수에도 직접 닿을 수 없다.
  FOREACH call IN ARRAY ARRAY['SELECT 1 FROM public.office_doodles', 'SELECT 1 FROM public.office_stickies', 'SELECT 1 FROM public.office_loose', 'DELETE FROM public.office_stickies WHERE desk_user = ''x''',
    'SELECT public.office_doodles_page(''[]'', ''{}'')', 'SELECT public.office_stickies_page(''[]'', ''{}'')', 'SELECT public.office_loose_all()'] LOOP
    code := NULL;
    BEGIN EXECUTE call; EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: anon 이 할 수 있다 — %', call; END IF;
  END LOOP;

  -- 2) 손님 둘을 명단에 넣는다(첫 배치가 아직 없으면 하나 올린다).
  IF (public.office_session_access(t_owner)->>'version')::INTEGER = 0 THEN PERFORM public.office_session_scene_save(t_owner, 0, gen_random_uuid(), NULL, 1, lay, NULL, NULL); END IF;
  PERFORM public.office_session_viewer_set(t_owner, a_id, true);
  PERFORM public.office_session_viewer_set(t_owner, b_id, true);

  -- 3) 틀린 토큰과 명단 밖의 사람(관리자여도)은 넷 다 42501.
  FOREACH code IN ARRAY ARRAY[repeat('0', 64), t_c] LOOP
    FOREACH call IN ARRAY ARRAY[
      format('public.office_session_doodle_save(%L, %L, 0, %L)', code, a_id, one), format('public.office_session_sticky_add(%L, %L, %L, ''몰래'', ''pink'')', code, a_id, paper),
      format('public.office_session_sticky_remove(%L, %L)', code, paper), format('public.office_session_loose_set(%L, %L, ''mug'', 1, 2, 3, 4)', code, a_id)] LOOP
      said := NULL;
      BEGIN EXECUTE 'SELECT ' || call; EXCEPTION WHEN insufficient_privilege THEN said := SQLSTATE; END;
      IF said IS NULL THEN RAISE EXCEPTION 'SMOKE: 명단 밖의 사람이 할 수 있다 — %', left(call, 40); END IF;
    END LOOP;
  END LOOP;

  -- 4) 낙서: 남의 모니터에 그린다 → 같은 것 다시(그대로) → 어긋난 번호는 PT409 → 남은 못 지운다(22023) → 그린 사람이 지운다(번호는 는다).
  IF public.office_session_doodle_save(t_b, a_id, 0, one)->>'version' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'SMOKE: 첫 낙서의 번호가 다르다'; END IF;
  IF public.office_session_doodle_save(t_b, a_id, 0, one)->>'version' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'SMOKE: 같은 낙서를 다시 보낸 답이 다르다'; END IF;
  FOREACH call IN ARRAY ARRAY[
    format('PT409 public.office_session_doodle_save(%L, %L, 0, %L)', t_a, a_id, two), format('22023 public.office_session_doodle_save(%L, %L, 0, ''AAAA'')', t_a, b_id),
    format('22023 public.office_session_doodle_save(%L, %L, 0, %L)', t_owner, c_id, one), format('22023 public.office_session_doodle_save(%L, NULL, 0, %L)', t_a, one)] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT ' || substr(call, 7); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
    IF code IS DISTINCT FROM left(call, 5) THEN RAISE EXCEPTION 'SMOKE: 낙서의 거절이 다르다(%) %', code, left(call, 45); END IF;
  END LOOP;
  IF public.office_session_doodle_save(t_a, b_id, 0, two)->>'version' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'SMOKE: 둘째 낙서의 번호가 다르다'; END IF;
  IF public.office_session_doodle_save(t_b, a_id, 1, NULL)->>'version' IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'SMOKE: 그린 사람이 지운 답이 다르다'; END IF;
  IF public.office_session_doodle_save(t_owner, b_id, 1, one)->>'version' IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'SMOKE: 덮어 그린 답이 다르다'; END IF;
  -- b 의 모니터에 마지막으로 그린 사람은 이제 주인이다: a 는 자리 주인도 그린 사람도 아니다.
  code := NULL;
  BEGIN PERFORM public.office_session_doodle_save(t_a, b_id, 2, NULL); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
  IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 남의 낙서를 지우는 것의 번호가 다르다 %', code; END IF;

  -- 5) 쪽지: 다듬어 붙는다 · 같은 번호는 한 장 · 남의 책상에는 두 장 · 한 책상에 여섯 장 · 남은 못 뗀다 · 없는 것은 뗀 것이다.
  res := public.office_session_sticky_add(t_b, a_id, paper, E'  커피\n 고마워요 ', 'pink');
  IF res - 'at' IS DISTINCT FROM jsonb_build_object('id', paper, 'by', b_id, 'text', '커피 고마워요', 'color', 'pink') THEN RAISE EXCEPTION 'SMOKE: 붙인 쪽지가 다르다 %', res; END IF;
  IF public.office_session_sticky_add(t_b, a_id, paper, '다른 글', 'blue') IS DISTINCT FROM res THEN RAISE EXCEPTION 'SMOKE: 같은 번호로 다시 붙인 답이 다르다'; END IF;
  PERFORM public.office_session_sticky_add(t_b, a_id, gen_random_uuid(), '둘', 'blue');
  FOR n IN 1..4 LOOP PERFORM public.office_session_sticky_add(t_a, a_id, gen_random_uuid(), '내 것 ' || n, 'yellow'); END LOOP;
  FOREACH call IN ARRAY ARRAY[
    format('public.office_session_sticky_add(%L, %L, %L, ''일곱'', ''pink'')', t_a, a_id, gen_random_uuid()), format('public.office_session_sticky_add(%L, %L, %L, %L, ''pink'')', t_a, b_id, gen_random_uuid(), repeat('가', 81)),
    format('public.office_session_sticky_add(%L, %L, %L, ''  '', ''pink'')', t_a, b_id, gen_random_uuid()), format('public.office_session_sticky_add(%L, %L, %L, ''색'', ''red'')', t_a, b_id, gen_random_uuid()),
    format('public.office_session_sticky_add(%L, %L, %L, ''남의 번호'', ''pink'')', t_a, b_id, paper), format('public.office_session_sticky_add(%L, %L, %L, ''밖'', ''pink'')', t_owner, c_id, gen_random_uuid())] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT ' || call; EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
    IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 받으면 안 되는 쪽지다(%) %', code, left(call, 45); END IF;
  END LOOP;
  PERFORM public.office_session_sticky_remove(t_a, paper);
  PERFORM public.office_session_sticky_remove(t_a, paper);
  PERFORM public.office_session_sticky_add(t_b, a_id, gen_random_uuid(), '다시 둘', 'blue');
  PERFORM public.office_session_sticky_add(t_a, b_id, paper, 'b 의 것', 'green');
  PERFORM public.office_session_sticky_add(t_a, b_id, gen_random_uuid(), '둘', 'green');
  code := NULL;
  BEGIN PERFORM public.office_session_sticky_add(t_a, b_id, gen_random_uuid(), '셋', 'green'); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; said := SQLERRM; END;
  IF code IS DISTINCT FROM '22023' OR said NOT LIKE '한 책상에는 2장%' THEN RAISE EXCEPTION 'SMOKE: 남의 책상에 셋째 장의 답이 다르다 % %', code, said; END IF;
  -- 주인이 a 에게 붙인 것을 b 는 못 뗀다(자리가 차 있으니 하나 떼고 붙인다).
  PERFORM public.office_session_sticky_remove(t_owner, (public.office_session_sync(t_a, '{"stickies":{}}')#>>ARRAY['stickies', 'changed', a_id, '0', 'id'])::UUID);
  res := public.office_session_sticky_add(t_owner, a_id, gen_random_uuid(), '주인의 것', 'purple');
  code := NULL;
  BEGIN PERFORM public.office_session_sticky_remove(t_b, (res->>'id')::UUID); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
  IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 남의 쪽지를 떼는 것의 번호가 다르다 %', code; END IF;

  -- 6) 물건: 놓는다 → 옮긴다(한 줄) → 제자리. 자리가 반쪽이거나 벗어나면 22023.
  PERFORM public.office_session_loose_set(t_b, a_id, 'mug', 1, 2, 10.126, -3.5);
  PERFORM public.office_session_loose_set(t_owner, a_id, 'mug', 1, 2, 11, 5);
  PERFORM public.office_session_loose_set(t_b, b_id, 'drawn-1', -3, 4, 10.126, 0);
  FOREACH call IN ARRAY ARRAY[
    format('public.office_session_loose_set(%L, %L, ''mug'', 1, 2, NULL, 4)', t_a, a_id), format('public.office_session_loose_set(%L, %L, ''mug'', 1, 2, 1089, 4)', t_a, a_id),
    format('public.office_session_loose_set(%L, %L, ''mug'', 1, 2, ''NaN'', 4)', t_a, a_id), format('public.office_session_loose_set(%L, %L, ''머그'', 1, 2, 3, 4)', t_a, a_id),
    format('public.office_session_loose_set(%L, %L, ''mug'', 65, 2, 3, 4)', t_a, a_id), format('public.office_session_loose_set(%L, %L, ''mug'', 1, 2, 3, 4)', t_owner, c_id)] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT ' || call; EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
    IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 받으면 안 되는 물건의 자리다(%) %', code, left(call, 45); END IF;
  END LOOP;

  -- 7) 맞추기: 묻지 않으면(예전 앱) 셋 다 null. 물으면 전부, 같은 번호 · 같은 표식이면 본문이 없다. 있던 칸은 그대로다.
  res := public.office_session_sync(t_a, '{}');
  IF NOT res ?& ARRAY['access', 'scene', 'arts', 'people', 'chat', 'titles', 'doodles', 'stickies', 'loose'] THEN RAISE EXCEPTION 'SMOKE: 맞추기의 칸이 빠졌다'; END IF;
  IF (res->'doodles' = 'null'::JSONB AND res->'stickies' = 'null'::JSONB AND res->'loose' = 'null'::JSONB) IS NOT TRUE THEN RAISE EXCEPTION 'SMOKE: 묻지 않은 앱에 실렸다'; END IF;
  res := public.office_session_sync(t_a, '{"doodles":{},"stickies":{},"loose":true}');
  IF (res#>ARRAY['doodles', 'now', a_id] = '2'::JSONB AND res#>ARRAY['doodles', 'changed', a_id, 'data'] = 'null'::JSONB AND res#>>ARRAY['doodles', 'changed', b_id, 'data'] = one) IS NOT TRUE THEN RAISE EXCEPTION 'SMOKE: 맞추기의 낙서가 다르다'; END IF;
  IF (jsonb_array_length(res#>ARRAY['stickies', 'changed', a_id]) = 6 AND jsonb_array_length(res#>ARRAY['stickies', 'changed', b_id]) = 2) IS NOT TRUE THEN RAISE EXCEPTION 'SMOKE: 맞추기의 쪽지가 다르다'; END IF;
  IF (res->'loose' @> jsonb_build_array(jsonb_build_array(a_id, 'mug', 1, 2, 11, 5), jsonb_build_array(b_id, 'drawn-1', -3, 4, 10.13, 0))) IS NOT TRUE THEN RAISE EXCEPTION 'SMOKE: 맞추기의 물건이 다르다 %', res->'loose'; END IF;
  res := public.office_session_sync(t_a, jsonb_build_object('doodles', res#>'{doodles,now}', 'stickies', res#>'{stickies,now}', 'loose', true));
  IF (res#>'{doodles,changed}' = '{}'::JSONB AND res#>'{stickies,changed}' = '{}'::JSONB) IS NOT TRUE THEN RAISE EXCEPTION 'SMOKE: 가진 것을 또 보낸다'; END IF;
  PERFORM public.office_session_loose_set(t_a, a_id, 'mug', 1, 2, NULL, NULL);
  IF public.office_session_sync(t_a, '{"loose":true}')->'loose' @> jsonb_build_array(jsonb_build_array(a_id, 'mug')) THEN RAISE EXCEPTION 'SMOKE: 제자리로 돌아간 물건이 남았다'; END IF;

  -- 8) 어제의 물건은 보이지 않는다. 신호: 낙서 넷 · 쪽지 열둘에 하나씩, 물건에는 없다. 내용도 없다.
  RESET ROLE;
  UPDATE public.office_loose l SET day = l.day - 1 WHERE l.owner_id = b_id;
  IF public.office_loose_all() @> jsonb_build_array(jsonb_build_array(b_id)) THEN RAISE EXCEPTION 'SMOKE: 어제의 물건이 보인다'; END IF;
  SELECT count(*), string_agg(DISTINCT m.payload::TEXT, ' ') FILTER (WHERE (m.payload - ARRAY['table', 'op', 'id']) <> '{}'::JSONB OR m.event <> 'office-scene-changed' OR m.payload->>'table' = 'office_loose')
    INTO after_signals, said FROM realtime.messages m WHERE m.payload->>'table' IN ('office_doodles', 'office_stickies', 'office_loose');
  IF after_signals - before_signals <> 16 + stale THEN RAISE EXCEPTION 'SMOKE: 신호의 수가 다르다 % (지난 쪽지 %)', after_signals - before_signals, stale; END IF;
  IF said IS NOT NULL THEN RAISE EXCEPTION 'SMOKE: 신호에 다른 것이 실렸다 %', said; END IF;

  RAISE EXCEPTION 'OFFICE DESK FUN SMOKE OK — 모두 되돌린다';
END $smoke$;
