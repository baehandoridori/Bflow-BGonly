-- 사무실 고양이의 셋째 차례 서버 글(DEVLOG/migrations/2026-12-24-office-kitten.sql)의 확인 글.
-- 고양이의 기억(2026-12-23-office-cat.sql)까지의 서버 글이 이미 있는 서버에서 쓴다.
--
-- 쓰는 법 둘 다 같다 — 한 묶음(배치)으로 실행하고, 맨 끝에서 일부러 실패시켜 전부 되돌린다. BEGIN 을 적지 않는다
-- (명시한 BEGIN 은 오류 때 잠금을 쥔 채 남는다). 실패 글이 'OFFICE KITTEN SMOKE OK …' 면 통과다. 다른 글이면 그것이 까닭이다.
--   예행(적용 전): 서버 글 전체 뒤에 이 글을 붙여 한 묶음으로. 끝나면 칸도 표도 함수도 남지 않는다.
--   확인(적용 뒤): 이 글만.
-- 실제 사람의 줄은 하나도 달라지지 않는다. 바닥에 나와 있는 물건 · 고양이의 오늘 · 맡긴 쪽지 · 그날의 일은 시험하는 동안만 비운다(그 사이 쪽지를 붙이거나 물건을 던지는 사람은 1~2초
-- 기다린다) — 모두 되돌려지고, 되돌려지므로 신호도 나가지 않는다.
-- 실행한 뒤 'idle in transaction' 이 0 인지 본다: SELECT count(*) FROM pg_stat_activity WHERE state LIKE 'idle in transaction%';

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '45s';

DO $smoke$
DECLARE
  tag TEXT := substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8);
  o_id TEXT := public.office_owner_id(); a_id TEXT; b_id TEXT; c_id TEXT; t_o TEXT; t_a TEXT; t_b TEXT; t_c TEXT;
  res JSONB; code TEXT; call TEXT; before_signals BIGINT; after_signals BIGINT; v_met TEXT; v_today TEXT := to_char(now() AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD');
  lay JSONB := '{"version":1,"rooms":[{"id":"r1"}],"props":[],"wallItems":[],"spawn":{"x":1,"z":1,"dir":"D"}}'::JSONB;
BEGIN
  a_id := 'smoke-a-' || tag; b_id := 'smoke-b-' || tag; c_id := 'smoke-c-' || tag;
  t_o := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_a := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_b := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_c := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');

  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = o_id) THEN RAISE EXCEPTION 'SMOKE: 주인 계정이 users 에 없다'; END IF;
  INSERT INTO public.users(id, name, role, password)
    VALUES (a_id, '__아기고양이검증 손님' || tag, 'user', 'x'), (b_id, '__아기고양이검증 손님둘' || tag, 'user', 'x'), (c_id, '__아기고양이검증 밖' || tag, 'admin', 'x');
  INSERT INTO public.app_sessions(token_hash, user_id, expires_at)
    SELECT encode(sha256(convert_to(x.t, 'UTF8')), 'hex'), x.u, now() + interval '5 minutes' FROM (VALUES (t_o, o_id), (t_a, a_id), (t_b, b_id), (t_c, c_id)) x(t, u);
  IF (public.office_session_access(t_o)->>'version')::INTEGER = 0 THEN PERFORM public.office_session_scene_save(t_o, 0, gen_random_uuid(), NULL, 1, lay, NULL, NULL); END IF;
  PERFORM public.office_session_viewer_set(t_o, a_id, true);
  PERFORM public.office_session_viewer_set(t_o, b_id, true);
  -- b 는 '장난 받지 않기'를 켠 사람이다.
  PERFORM public.office_session_noprank_set(t_b, b_id, true);
  -- 시험하는 동안만: 바닥 · 고양이의 오늘 · 맡긴 쪽지 · 그날의 일을 비운다(실제 줄이 있어도 같은 결과가 나오게). 끝에서 되돌려진다.
  PERFORM pg_advisory_xact_lock(hashtext('public.office_loose'));
  PERFORM pg_advisory_xact_lock(hashtext('public.office_stickies'));
  DELETE FROM public.office_loose l WHERE l.owner_id <> '';
  DELETE FROM public.office_cat_mail m WHERE m.from_user <> '';
  DELETE FROM public.office_cat_days d WHERE d.kind <> '';
  UPDATE public.office_cat_state SET day = (now() AT TIME ZONE 'Asia/Seoul')::DATE, used = 0, used_at = NULL, spilled = 0 WHERE id = 1;
  SELECT count(*) INTO before_signals FROM realtime.messages m WHERE m.payload->>'table' IN ('office_cat_bonds', 'office_cat_state', 'office_cat_mail', 'office_cat_days', 'office_stickies');

  SET LOCAL ROLE anon;
  IF current_user <> 'anon' THEN RAISE EXCEPTION 'SMOKE: anon 이 아니다'; END IF;

  -- 1) anon 은 두 표와 안쪽 함수에 직접 닿을 수 없다.
  FOREACH call IN ARRAY ARRAY['SELECT body FROM public.office_cat_mail', 'SELECT n FROM public.office_cat_days', 'SELECT met_at FROM public.office_cat_bonds',
    'INSERT INTO public.office_cat_days(day, kind) VALUES (current_date, ''pet'')', 'DELETE FROM public.office_cat_mail WHERE from_user = ''x''', 'UPDATE public.office_cat_mail SET body = ''x'' WHERE from_user = ''x''',
    'SELECT public.office_cat_me(''x'')', 'SELECT public.office_cat_note(current_date, ''[]''::JSONB)'] LOOP
    code := NULL;
    BEGIN EXECUTE call; EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: anon 이 할 수 있다 — %', call; END IF;
  END LOOP;

  -- 2) 틀린 토큰과 명단 밖의 사람(관리자여도)은 모두 42501.
  FOREACH call IN ARRAY ARRAY[
    format('cat_mail(%L, %L, ''글'', ''pink'')', repeat('0', 64), a_id), format('cat_post(%L, %L)', repeat('0', 64), a_id), format('cat_diary(%L)', repeat('0', 64)),
    format('cat_mail(%L, %L, ''글'', ''pink'')', t_c, a_id), format('cat_mail(%L, NULL, NULL, NULL)', t_c), format('cat_post(%L, %L)', t_c, a_id), format('cat_diary(%L)', t_c), format('cat_read(%L)', t_c)] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT public.office_session_' || call; EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
    IF code IS DISTINCT FROM '42501' THEN RAISE EXCEPTION 'SMOKE: 볼 수 없는 사람의 거절이 다르다(%) %', code, left(call, 9); END IF;
  END LOOP;

  -- 3) 모양이 어긋난 것은 22023.
  FOREACH call IN ARRAY ARRAY[
    format('cat_mail(%L, %L, ''글'', ''pink'')', t_a, a_id), format('cat_mail(%L, %L, ''글'', ''pink'')', t_a, c_id), format('cat_mail(%L, ''nobody'', ''글'', ''pink'')', t_a),
    format('cat_mail(%L, %L, '' '', ''pink'')', t_a, o_id), format('cat_mail(%L, %L, NULL, ''pink'')', t_a, o_id), format('cat_mail(%L, %L, %L, ''pink'')', t_a, o_id, repeat('가', 81)),
    format('cat_mail(%L, %L, ''글'', ''red'')', t_a, o_id), format('cat_mail(%L, %L, ''글'', NULL)', t_a, o_id), format('cat_post(%L, NULL)', t_a), format('cat_post(%L, %L)', t_a, c_id),
    format('cat_add(%L, ''{"pet": 0, "call": 0, "lap": 0, "got": [], "met": 1}'')', t_a), format('cat_add(%L, ''{"pet": 0, "call": 0, "lap": 0, "got": [], "met": null}'')', t_a),
    format('cat_add(%L, ''{"pet": 0, "call": 0, "lap": 0, "got": [], "did": []}'')', t_a), format('cat_add(%L, ''{"pet": 0, "call": 0, "lap": 0, "got": [], "did": {"pet": 1}}'')', t_a),
    format('cat_add(%L, ''{"pet": 0, "call": 0, "lap": 0, "got": [], "did": {"ride": 0}}'')', t_a), format('cat_add(%L, ''{"pet": 0, "call": 0, "lap": 0, "got": [], "did": {"ride": 101}}'')', t_a)] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT public.office_session_' || call; EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
    IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 어긋난 모양의 거절이 다르다(%) %', code, replace(call, t_a, '…'); END IF;
  END LOOP;

  -- 4) 만난 때: 처음에는 null, 상자를 열면 적히고, 다시 열어도 그대로다. 점수는 그대로다.
  res := public.office_session_cat_read(t_a);
  IF res->'me'->'met' IS DISTINCT FROM 'null'::JSONB OR res->'mail' IS DISTINCT FROM '[]'::JSONB THEN RAISE EXCEPTION 'SMOKE: 처음의 답이 다르다 %', res; END IF;
  IF public.office_session_cat_diary(t_a)->'days' IS DISTINCT FROM '[]'::JSONB THEN RAISE EXCEPTION 'SMOKE: 아무 일도 없었는데 일기거리가 있다'; END IF;
  res := public.office_session_cat_add(t_a, '{"pet": 0, "call": 0, "lap": 0, "got": [], "met": true}');
  v_met := res->>'met';
  IF v_met IS NULL OR abs(v_met::NUMERIC - extract(epoch FROM clock_timestamp()) * 1000) > 60000 OR res->'points' <> '0' THEN RAISE EXCEPTION 'SMOKE: 만난 때가 다르다 %', res; END IF;
  PERFORM pg_sleep(0.01);
  IF public.office_session_cat_add(t_a, '{"pet": 1, "call": 0, "lap": 0, "got": [], "met": true}')->>'met' IS DISTINCT FROM v_met THEN RAISE EXCEPTION 'SMOKE: 만난 때가 바뀌었다'; END IF;

  -- 5) 그날의 일: 앱이 알려 준 것과 서버가 아는 것. 헬리콥터는 가장 큰 수가 남고, 장난 받지 않기를 켠 사람의 이름은 적지 않는다.
  PERFORM public.office_session_cat_add(t_a, '{"pet": 7, "call": 2, "lap": 1, "got": [3], "did": {"ride": 1, "heli": 3, "photo": 2}}');
  PERFORM public.office_session_cat_add(t_b, '{"pet": 1, "call": 0, "lap": 0, "got": [], "did": {"ride": 1, "heli": 2, "cling": 1}}');
  res := public.office_session_cat_diary(t_a);
  IF res->>'since' IS DISTINCT FROM v_today OR res->'days' IS DISTINCT FROM jsonb_build_array(
    jsonb_build_array(v_today, 'call', 2, a_id, NULL), jsonb_build_array(v_today, 'cling', 1, NULL, NULL), jsonb_build_array(v_today, 'gift', 1, a_id, '3'), jsonb_build_array(v_today, 'heli', 3, a_id, NULL),
    jsonb_build_array(v_today, 'lap', 1, a_id, NULL), jsonb_build_array(v_today, 'met', 1, a_id, NULL), jsonb_build_array(v_today, 'pet', 9, a_id, NULL), jsonb_build_array(v_today, 'photo', 2, a_id, NULL),
    jsonb_build_array(v_today, 'ride', 2, a_id, NULL)) THEN RAISE EXCEPTION 'SMOKE: 그날의 일이 다르다 %', res; END IF;

  -- 6) 떨어뜨린 것 · 치운 것 · 우당탕탕도 그날의 일이다. 받아 주지 않은 우당탕탕은 적지 않는다.
  PERFORM public.office_session_cat_mess(t_a, jsonb_build_array(jsonb_build_object('o', a_id, 'k', 'mug', 'x', 0, 'z', 0, 'ax', 1, 'az', 1), jsonb_build_object('o', a_id, 'k', 'plant', 'x', 1, 'z', 0, 'ax', 1, 'az', 1)));
  PERFORM public.office_session_cat_mess(t_o, jsonb_build_array(jsonb_build_object('o', a_id, 'k', 'mug', 'x', 0, 'z', 0)));
  PERFORM public.office_session_cat_mess(t_o, '[]', 1, 7);
  PERFORM public.office_session_cat_mess(t_o, '[]', 2, 5);
  SELECT jsonb_object_agg(e.v->>1, jsonb_build_array(e.v->2, e.v->3, e.v->4)) INTO res FROM jsonb_array_elements(public.office_session_cat_diary(t_a)->'days') e(v) WHERE e.v->>1 IN ('drop', 'fix', 'riot', 'spill');
  IF res IS DISTINCT FROM jsonb_build_object('drop', jsonb_build_array(2, a_id, 'plant'), 'fix', jsonb_build_array(1, o_id, NULL), 'riot', jsonb_build_array(1, NULL, NULL), 'spill', jsonb_build_array(7, NULL, NULL)) THEN RAISE EXCEPTION 'SMOKE: 어지른 것의 수가 다르다 %', res; END IF;

  -- 7) 쪽지 맡기기: 10~40분 뒤, 한 사람에 한 장, 글은 맡긴 사람에게만. 되돌려 받으면 없던 일이다.
  res := public.office_session_cat_mail(t_a, o_id, E'  점심\n 뭐 먹을래? ', 'pink')->'mail';
  IF res->>'text' IS DISTINCT FROM '점심 뭐 먹을래?' OR res->>'to' IS DISTINCT FROM o_id OR res->>'color' <> 'pink' OR ((res->>'due')::NUMERIC - (res->>'at')::NUMERIC) NOT BETWEEN 600000 AND 2400000 THEN RAISE EXCEPTION 'SMOKE: 맡긴 답이 다르다 %', res; END IF;
  IF public.office_session_cat_read(t_a)->'mail' IS DISTINCT FROM jsonb_build_array(res) THEN RAISE EXCEPTION 'SMOKE: 내가 맡긴 쪽지가 다르다'; END IF;
  IF public.office_session_cat_read(t_o)->'mail' IS DISTINCT FROM jsonb_build_array(res - 'text' - 'at') THEN RAISE EXCEPTION 'SMOKE: 남에게 보이는 쪽지가 다르다'; END IF;
  code := NULL;
  BEGIN PERFORM public.office_session_cat_mail(t_a, b_id, '또', 'pink'); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
  IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 두 장을 맡았다(%)', code; END IF;
  FOR i IN 1..2 LOOP
    IF public.office_session_cat_mail(t_a, NULL, NULL, NULL) IS DISTINCT FROM '{"ok": true, "mail": null}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 되돌려 받는 답이 다르다'; END IF;
  END LOOP;
  IF public.office_session_cat_read(t_a)->'mail' <> '[]' THEN RAISE EXCEPTION 'SMOKE: 되돌려 받은 쪽지가 남았다'; END IF;

  -- 8) 배달: 때가 되기 전에는 붙지 않고 신호도 없다. 때가 되면 한 번만 붙고(맡긴 사람의 이름으로), 그날의 일에 적힌다.
  PERFORM public.office_session_cat_mail(t_o, a_id, '고맙다', 'blue');
  IF public.office_session_cat_post(t_b, a_id) IS DISTINCT FROM '{"n": 0}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 때가 되기 전에 붙었다'; END IF;
  RESET ROLE;
  SELECT count(*) INTO after_signals FROM realtime.messages m WHERE m.payload->>'table' IN ('office_cat_bonds', 'office_cat_state', 'office_cat_mail', 'office_cat_days', 'office_stickies');
  IF after_signals <> before_signals THEN RAISE EXCEPTION 'SMOKE: 신호가 나갔다 %', after_signals - before_signals; END IF;
  UPDATE public.office_cat_mail m SET due_at = now() + interval '50 seconds' WHERE m.to_user = a_id;
  SET LOCAL ROLE anon;
  IF public.office_session_cat_post(t_b, a_id) IS DISTINCT FROM '{"n": 1}'::JSONB OR public.office_session_cat_post(t_a, a_id) IS DISTINCT FROM '{"n": 0}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 한 번만 붙지 않았다'; END IF;
  res := public.office_session_sync(t_a, '{"stickies":{}}')->'stickies'->'changed'->a_id;
  IF jsonb_array_length(res) <> 1 OR res->0->>'by' IS DISTINCT FROM o_id OR res->0->>'text' <> '고맙다' OR res->0->>'color' <> 'blue' THEN RAISE EXCEPTION 'SMOKE: 붙은 쪽지가 다르다 %', res; END IF;
  IF public.office_session_cat_read(t_o)->'mail' <> '[]' THEN RAISE EXCEPTION 'SMOKE: 배달한 쪽지를 아직 물고 있다'; END IF;
  RESET ROLE;
  SELECT count(*) INTO after_signals FROM realtime.messages m WHERE m.payload->>'table' IN ('office_cat_bonds', 'office_cat_state', 'office_cat_mail', 'office_cat_days', 'office_stickies');
  IF after_signals <> before_signals + 1 THEN RAISE EXCEPTION 'SMOKE: 붙었을 때의 신호가 하나가 아니다 %', after_signals - before_signals; END IF;
  SET LOCAL ROLE anon;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.office_session_cat_diary(t_a)->'days') e(v) WHERE e.v = jsonb_build_array(v_today, 'mail', 1, a_id, NULL)) THEN RAISE EXCEPTION 'SMOKE: 배달이 그날의 일에 없다'; END IF;

  -- 9) 책상의 장수: 붙은 것과 물고 있는 것을 함께 센다(한 사람이 둘, 모두 여섯).
  PERFORM public.office_session_cat_mail(t_o, a_id, '둘째', 'blue');
  RESET ROLE;
  UPDATE public.office_cat_mail m SET due_at = now() WHERE m.to_user = a_id;
  SET LOCAL ROLE anon;
  PERFORM public.office_session_cat_post(t_o, a_id);
  code := NULL;
  BEGIN PERFORM public.office_session_cat_mail(t_o, a_id, '셋째', 'blue'); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
  IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 한 책상에 세 장을 맡았다(%)', code; END IF;
  RESET ROLE;
  INSERT INTO public.office_stickies(id, desk_user, body, color, created_by) SELECT gen_random_uuid(), a_id, '채움', 'green', 'filler-' || i FROM generate_series(1, 4) i;
  SET LOCAL ROLE anon;
  code := NULL;
  BEGIN PERFORM public.office_session_cat_mail(t_b, a_id, '일곱째', 'blue'); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
  IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 찬 책상으로 가는 쪽지를 맡았다(%)', code; END IF;

  -- 10) 일기는 열나흘까지, 지금 명단에서 빠졌거나 장난 받지 않기를 켠 사람의 이름은 보이지 않는다.
  RESET ROLE;
  INSERT INTO public.office_cat_days(day, kind, n, who) VALUES (v_today::DATE - 13, 'pet', 1, a_id), (v_today::DATE - 14, 'pet', 1, a_id);
  SET LOCAL ROLE anon;
  PERFORM public.office_session_noprank_set(t_a, a_id, true);
  res := public.office_session_cat_diary(t_o);
  IF res->>'since' IS DISTINCT FROM to_char(v_today::DATE - 14, 'YYYY-MM-DD') OR res->'days'->0 IS DISTINCT FROM jsonb_build_array(to_char(v_today::DATE - 13, 'YYYY-MM-DD'), 'pet', 1, NULL, NULL)
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(res->'days') e(v) WHERE e.v->>3 = a_id) THEN RAISE EXCEPTION 'SMOKE: 일기의 날이나 이름이 다르다 %', res; END IF;

  RAISE EXCEPTION 'OFFICE KITTEN SMOKE OK — 모두 되돌린다';
END $smoke$;
