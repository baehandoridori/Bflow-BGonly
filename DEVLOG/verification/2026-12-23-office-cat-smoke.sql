-- 사무실 고양이의 기억 서버 글(DEVLOG/migrations/2026-12-23-office-cat.sql)의 확인 글.
-- 같이 있기 · 책상에서 놀기 · … · 장난 받지 않기(2026-12-20-office-noprank.sql)의 서버 글이 이미 있는 서버에서 쓴다.
--
-- 쓰는 법 둘 다 같다 — 한 묶음(배치)으로 실행하고, 맨 끝에서 일부러 실패시켜 전부 되돌린다. BEGIN 을 적지 않는다
-- (명시한 BEGIN 은 오류 때 잠금을 쥔 채 남는다). 실패 글이 'OFFICE CAT SMOKE OK …' 면 통과다. 다른 글이면 그것이 까닭이다.
--   예행(적용 전): 서버 글 전체 뒤에 이 글을 붙여 한 묶음으로. 끝나면 표도 함수도 남지 않는다.
--   확인(적용 뒤): 이 글만.
-- 실제 사람의 줄은 하나도 달라지지 않는다. 바닥에 나와 있는 물건과 고양이의 오늘은 시험하는 동안만 비운다(그 사이 물건을 던지는 사람은 1~2초 기다린다) —
-- 모두 되돌려지고, 되돌려지므로 신호도 나가지 않는다.
-- 실행한 뒤 'idle in transaction' 이 0 인지 본다: SELECT count(*) FROM pg_stat_activity WHERE state LIKE 'idle in transaction%';

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '45s';

DO $smoke$
DECLARE
  tag TEXT := substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8);
  o_id TEXT := public.office_owner_id(); a_id TEXT; b_id TEXT; c_id TEXT; t_o TEXT; t_a TEXT; t_b TEXT; t_c TEXT;
  res JSONB; code TEXT; call TEXT; before_signals BIGINT; after_signals BIGINT;
  none JSONB := '{"points": 0, "warm": 0, "today": [0, 0, 0, 0], "gifts": [0, 0, 0, 0, 0, 0, 0, 0]}'::JSONB;
  lay JSONB := '{"version":1,"rooms":[{"id":"r1"}],"props":[],"wallItems":[],"spawn":{"x":1,"z":1,"dir":"D"}}'::JSONB;
BEGIN
  a_id := 'smoke-a-' || tag; b_id := 'smoke-b-' || tag; c_id := 'smoke-c-' || tag;
  t_o := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_a := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_b := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_c := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');

  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = o_id) THEN RAISE EXCEPTION 'SMOKE: 주인 계정이 users 에 없다'; END IF;
  INSERT INTO public.users(id, name, role, password)
    VALUES (a_id, '__고양이검증 손님' || tag, 'user', 'x'), (b_id, '__고양이검증 손님둘' || tag, 'user', 'x'), (c_id, '__고양이검증 밖' || tag, 'admin', 'x');
  INSERT INTO public.app_sessions(token_hash, user_id, expires_at)
    SELECT encode(sha256(convert_to(x.t, 'UTF8')), 'hex'), x.u, now() + interval '5 minutes' FROM (VALUES (t_o, o_id), (t_a, a_id), (t_b, b_id), (t_c, c_id)) x(t, u);
  IF (public.office_session_access(t_o)->>'version')::INTEGER = 0 THEN PERFORM public.office_session_scene_save(t_o, 0, gen_random_uuid(), NULL, 1, lay, NULL, NULL); END IF;
  PERFORM public.office_session_viewer_set(t_o, a_id, true);
  PERFORM public.office_session_viewer_set(t_o, b_id, true);
  -- b 는 '장난 받지 않기'를 켠 사람이다.
  PERFORM public.office_session_noprank_set(t_b, b_id, true);
  -- 시험하는 동안만: 바닥을 비우고 고양이의 오늘을 처음으로(실제 줄이 있어도 같은 결과가 나오게). 끝에서 되돌려진다.
  PERFORM pg_advisory_xact_lock(hashtext('public.office_loose'));
  DELETE FROM public.office_loose l WHERE l.owner_id <> '';
  UPDATE public.office_cat_state SET day = (now() AT TIME ZONE 'Asia/Seoul')::DATE, used = 0, used_at = NULL, spilled = 0, tune = '{3,3,3,2}' WHERE id = 1;
  SELECT count(*) INTO before_signals FROM realtime.messages m WHERE m.payload->>'table' IN ('office_cat_bonds', 'office_cat_state', 'office_loose');

  SET LOCAL ROLE anon;
  IF current_user <> 'anon' THEN RAISE EXCEPTION 'SMOKE: anon 이 아니다'; END IF;

  -- 1) anon 은 두 표와 안쪽 함수에 직접 닿을 수 없다.
  FOREACH call IN ARRAY ARRAY['SELECT user_id FROM public.office_cat_bonds', 'SELECT tune FROM public.office_cat_state',
    'INSERT INTO public.office_cat_bonds(user_id, day) VALUES (''x'', current_date)', 'UPDATE public.office_cat_state SET used = 0 WHERE id = 1', 'DELETE FROM public.office_cat_bonds WHERE user_id = ''x''',
    'SELECT public.office_cat_me(''x'')', 'SELECT public.office_cat_warm(1, now(), now())', 'SELECT public.office_cat_number(''1''::JSONB, 0, 1, true)'] LOOP
    code := NULL;
    BEGIN EXECUTE call; EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: anon 이 할 수 있다 — %', call; END IF;
  END LOOP;

  -- 2) 틀린 토큰과 명단 밖의 사람(관리자여도)은 넷 모두 42501, 조절판은 주인이 아니면 42501.
  FOREACH call IN ARRAY ARRAY[
    format('cat_read(%L)', repeat('0', 64)), format('cat_add(%L, ''{}'')', repeat('0', 64)), format('cat_mess(%L, ''[]'')', repeat('0', 64)), format('cat_tune(%L, ''[]'')', repeat('0', 64)),
    format('cat_read(%L)', t_c), format('cat_add(%L, ''{}'')', t_c), format('cat_mess(%L, ''[]'')', t_c), format('cat_tune(%L, ''[]'')', t_c), format('cat_tune(%L, ''[1, 1, 1, 1]'')', t_a)] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT public.office_session_' || call; EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
    IF code IS DISTINCT FROM '42501' THEN RAISE EXCEPTION 'SMOKE: 볼 수 없는 사람의 거절이 다르다(%) %', code, left(call, 9); END IF;
  END LOOP;

  -- 3) 모양이 어긋난 것은 22023.
  FOREACH call IN ARRAY ARRAY[
    format('cat_add(%L, NULL)', t_a), format('cat_add(%L, ''[]'')', t_a), format('cat_add(%L, ''{"pet": 1, "call": 0, "lap": 0}'')', t_a),
    format('cat_add(%L, ''{"pet": -1, "call": 0, "lap": 0, "got": []}'')', t_a), format('cat_add(%L, ''{"pet": 101, "call": 0, "lap": 0, "got": []}'')', t_a),
    format('cat_add(%L, ''{"pet": 1.5, "call": 0, "lap": 0, "got": []}'')', t_a), format('cat_add(%L, ''{"pet": "1", "call": 0, "lap": 0, "got": []}'')', t_a),
    format('cat_add(%L, ''{"pet": 0, "call": 0, "lap": 0, "got": [8]}'')', t_a), format('cat_add(%L, ''{"pet": 0, "call": 0, "lap": 0, "got": [0,0,0,0,0,0,0,0,0]}'')', t_a),
    format('cat_mess(%L, NULL)', t_a), format('cat_mess(%L, ''{}'')', t_a), format('cat_mess(%L, ''[1]'')', t_a), format('cat_mess(%L, ''[{"o": "x", "k": "Mug", "x": 0, "z": 0}]'')', t_a),
    format('cat_mess(%L, ''[{"o": "x", "k": "mug", "x": 65, "z": 0}]'')', t_a), format('cat_mess(%L, ''[{"o": "x", "k": "mug", "x": 0, "z": 0, "ax": 1}]'')', t_a),
    format('cat_mess(%L, ''[{"o": "x", "k": "mug", "x": 0, "z": 0, "ax": 1, "az": 1089}]'')', t_a),
    format('cat_mess(%L, (SELECT jsonb_agg(jsonb_build_object(''o'', ''x'', ''k'', ''mug'', ''x'', i, ''z'', 0)) FROM generate_series(1, 13) i))', t_a),
    format('cat_mess(%L, ''[]'', 0, 1)', t_a), format('cat_mess(%L, ''[]'', 100, 1)', t_a), format('cat_mess(%L, ''[]'', 1, 13)', t_a), format('cat_mess(%L, ''[]'', 1, NULL)', t_a),
    format('cat_tune(%L, NULL)', t_o), format('cat_tune(%L, ''[1, 1, 1]'')', t_o), format('cat_tune(%L, ''[1, 1, 1, 5]'')', t_o), format('cat_tune(%L, ''[1, 1, 1, 0.5]'')', t_o)] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT public.office_session_' || call; EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
    IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 어긋난 모양의 거절이 다르다(%) %', code, replace(replace(call, t_a, '…'), t_o, '…'); END IF;
  END LOOP;

  -- 4) 줄이 없는 사람은 모두 0 이고, 읽거나 빈 것을 더해도 줄이 생기지 않는다.
  res := public.office_session_cat_read(t_a);
  IF res->'me' IS DISTINCT FROM none OR res->'used' <> '0' OR res->'usedAt' <> 'null' OR res->'spilled' <> '0' OR res->'tune' <> '[3, 3, 3, 2]' THEN RAISE EXCEPTION 'SMOKE: 처음의 답이 다르다 %', res; END IF;
  IF abs((res->>'now')::NUMERIC - extract(epoch FROM clock_timestamp()) * 1000) > 60000 THEN RAISE EXCEPTION 'SMOKE: 서버의 지금이 다르다 %', res->>'now'; END IF;
  IF public.office_session_cat_add(t_a, '{"pet": 0, "call": 0, "lap": 0, "got": []}') IS DISTINCT FROM none THEN RAISE EXCEPTION 'SMOKE: 빈 더하기의 답이 다르다'; END IF;
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.office_cat_bonds b WHERE b.user_id = a_id) THEN RAISE EXCEPTION 'SMOKE: 한 일이 없는데 줄이 생겼다'; END IF;
  SET LOCAL ROLE anon;

  -- 5) 더하기: 하루 한도(쓰다듬기 5 · 부르기 2 · 선물 1 · 무릎 1)와 10점. 넘은 몫은 조용히 버리고, 선물의 수도 하루에 하나만 는다.
  res := public.office_session_cat_add(t_a, '{"pet": 2, "call": 0, "lap": 0, "got": [3]}');
  IF res->'points' <> '4' OR res->'today' <> '[2, 0, 1, 0]' OR res->'gifts' <> '[0, 0, 0, 1, 0, 0, 0, 0]' OR abs((res->>'warm')::NUMERIC - 4) > 0.01 THEN RAISE EXCEPTION 'SMOKE: 더한 답이 다르다 %', res; END IF;
  FOR i IN 1..2 LOOP
    res := public.office_session_cat_add(t_a, '{"pet": 100, "call": 100, "lap": 100, "got": [4, 5]}');
    IF res->'points' <> '10' OR res->'today' <> '[5, 2, 1, 1]' OR res->'gifts' <> '[0, 0, 0, 1, 0, 0, 0, 0]' OR abs((res->>'warm')::NUMERIC - 10) > 0.01 THEN RAISE EXCEPTION 'SMOKE: 하루 한도가 다르다(% 번째) %', i, res; END IF;
  END LOOP;
  IF public.office_session_cat_read(t_a)->'me'->'points' <> '10' THEN RAISE EXCEPTION 'SMOKE: 더한 것이 읽기와 다르다'; END IF;

  -- 6) 이레가 지나면 정은 절반, 점수와 선물은 그대로, 오늘 센 것은 0. 다음 날의 몫은 새로 센다.
  RESET ROLE;
  UPDATE public.office_cat_bonds b SET day = b.day - 7, warm_at = b.warm_at - interval '7 days' WHERE b.user_id = a_id;
  SET LOCAL ROLE anon;
  res := public.office_session_cat_read(t_a)->'me';
  IF res->'points' <> '10' OR res->'today' <> '[0, 0, 0, 0]' OR res->'gifts' <> '[0, 0, 0, 1, 0, 0, 0, 0]' OR abs((res->>'warm')::NUMERIC - 5) > 0.01 THEN RAISE EXCEPTION 'SMOKE: 이레 뒤의 답이 다르다 %', res; END IF;
  res := public.office_session_cat_add(t_a, '{"pet": 1, "call": 0, "lap": 0, "got": [3]}');
  IF res->'points' <> '13' OR res->'today' <> '[1, 0, 1, 0]' OR res->'gifts' <> '[0, 0, 0, 2, 0, 0, 0, 0]' OR abs((res->>'warm')::NUMERIC - 8) > 0.01 THEN RAISE EXCEPTION 'SMOKE: 다음 날의 더하기가 다르다 %', res; END IF;

  -- 7) 떨어뜨리기와 제자리로. 이미 나와 있는 것 · 명단 밖의 주인 · 장난 받지 않기를 켠 주인의 줄은 건너뛴다.
  res := public.office_session_cat_mess(t_a, jsonb_build_array(
    jsonb_build_object('o', a_id, 'k', 'mug', 'x', 0, 'z', 0, 'ax', 3.456, 'az', 4), jsonb_build_object('o', o_id, 'k', 'smoke-cup', 'x', 1, 'z', 0, 'ax', 5, 'az', 6),
    jsonb_build_object('o', b_id, 'k', 'mug', 'x', 0, 'z', 0, 'ax', 1, 'az', 1), jsonb_build_object('o', c_id, 'k', 'mug', 'x', 0, 'z', 0, 'ax', 1, 'az', 1)));
  IF res IS DISTINCT FROM '{"ok": true, "n": 2}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 떨어뜨린 답이 다르다 %', res; END IF;
  IF public.office_session_cat_mess(t_a, jsonb_build_array(jsonb_build_object('o', a_id, 'k', 'mug', 'x', 0, 'z', 0, 'ax', 9, 'az', 9))) IS DISTINCT FROM '{"ok": true, "n": 0}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 이미 나와 있는 것을 옮겼다'; END IF;
  res := public.office_session_sync(t_a, '{"loose":true}')->'loose';
  IF res IS DISTINCT FROM jsonb_build_array(jsonb_build_array(a_id, 'mug', 0, 0, 3.46, 4.00), jsonb_build_array(o_id, 'smoke-cup', 1, 0, 5.00, 6.00))
    AND res IS DISTINCT FROM jsonb_build_array(jsonb_build_array(o_id, 'smoke-cup', 1, 0, 5.00, 6.00), jsonb_build_array(a_id, 'mug', 0, 0, 3.46, 4.00)) THEN RAISE EXCEPTION 'SMOKE: 맞추기에 실린 바닥의 물건이 다르다 %', res; END IF;
  -- 사람이 던진 것도 고양이가 옮기지 않지만, 제자리로 돌리기는 가리지 않는다(장난 받지 않기를 켠 사람의 것도).
  PERFORM public.office_session_loose_set(t_b, b_id, 'cup', 2, 0, 7, 8);
  IF public.office_session_cat_mess(t_a, jsonb_build_array(jsonb_build_object('o', b_id, 'k', 'cup', 'x', 2, 'z', 0), jsonb_build_object('o', a_id, 'k', 'mug', 'x', 0, 'z', 0), jsonb_build_object('o', a_id, 'k', 'none', 'x', 0, 'z', 0)))
    IS DISTINCT FROM '{"ok": true, "n": 2}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 제자리로 돌린 답이 다르다'; END IF;
  RESET ROLE;
  IF (SELECT count(*) FROM public.office_loose) <> 1 THEN RAISE EXCEPTION 'SMOKE: 제자리로 돌린 뒤의 바닥이 다르다'; END IF;

  -- 8) 바닥에 스물여덟이 나와 있으면 더 떨어뜨리지 않는다(사람은 마흔까지). 하나를 치우면 하나가 된다. 어제 것은 치운다.
  INSERT INTO public.office_loose(owner_id, kind, x, z, at_x, at_z, day, moved_by) SELECT a_id, 'filler', i, 0, 1, 1, (now() AT TIME ZONE 'Asia/Seoul')::DATE, a_id FROM generate_series(1, 26) i;
  SET LOCAL ROLE anon;
  res := jsonb_build_array(jsonb_build_object('o', a_id, 'k', 'mug', 'x', 0, 'z', 0, 'ax', 1, 'az', 1), jsonb_build_object('o', a_id, 'k', 'mug', 'x', 1, 'z', 0, 'ax', 1, 'az', 1));
  IF public.office_session_cat_mess(t_a, res) IS DISTINCT FROM '{"ok": true, "n": 1}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 스물여덟에서 멈추지 않는다'; END IF;
  PERFORM public.office_session_loose_set(t_b, b_id, 'cup', 2, 0, 7, 8);
  IF public.office_session_cat_mess(t_a, res) IS DISTINCT FROM '{"ok": true, "n": 0}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 바닥이 찼는데 더 떨어뜨렸다'; END IF;
  RESET ROLE;
  UPDATE public.office_loose l SET day = l.day - 1 WHERE l.owner_id <> '';
  SET LOCAL ROLE anon;
  IF public.office_session_cat_mess(t_a, res) IS DISTINCT FROM '{"ok": true, "n": 2}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 다음 날의 바닥이 비지 않았다'; END IF;
  RESET ROLE;
  IF (SELECT count(*) FROM public.office_loose) <> 2 THEN RAISE EXCEPTION 'SMOKE: 어제 것이 남았다'; END IF;
  SET LOCAL ROLE anon;

  -- 9) 우당탕탕: 번호마다 한 번, 25분에 한 번. 받아 주지 않은 것은 물건도 적지 않는다.
  IF public.office_session_cat_mess(t_a, '[]', 1, 7) IS DISTINCT FROM '{"ok": true, "n": 0}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 첫 우당탕탕의 답이 다르다'; END IF;
  res := jsonb_build_array(jsonb_build_object('o', a_id, 'k', 'late', 'x', 0, 'z', 0, 'ax', 1, 'az', 1));
  IF public.office_session_cat_mess(t_o, res, 1, 3) IS DISTINCT FROM '{"ok": false, "n": 0}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 같은 번호를 두 번 내주었다'; END IF;
  IF public.office_session_cat_mess(t_o, res, 2, 3) IS DISTINCT FROM '{"ok": false, "n": 0}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 25분 안에 또 내주었다'; END IF;
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.office_loose l WHERE l.kind = 'late') THEN RAISE EXCEPTION 'SMOKE: 받아 주지 않은 우당탕탕의 물건이 적혔다'; END IF;
  UPDATE public.office_cat_state s SET used_at = s.used_at - interval '25 minutes' WHERE s.id = 1;
  SET LOCAL ROLE anon;
  IF public.office_session_cat_mess(t_o, res, 1, 3) IS DISTINCT FROM '{"ok": false, "n": 0}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 25분 뒤 같은 번호를 내주었다'; END IF;
  IF public.office_session_cat_mess(t_o, res, 3, 5) IS DISTINCT FROM '{"ok": true, "n": 1}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 25분 뒤의 우당탕탕을 받아 주지 않았다'; END IF;
  res := public.office_session_cat_read(t_a);
  IF res->'used' <> '3' OR res->'spilled' <> '12' OR abs((res->>'usedAt')::NUMERIC - (res->>'now')::NUMERIC) > 60000 THEN RAISE EXCEPTION 'SMOKE: 오늘의 우당탕탕이 다르다 %', res; END IF;

  -- 10) 조절판은 주인이 바꾸고 모두가 읽는다. 날이 바뀌면 오늘의 수만 0 이고 조절판은 그대로다.
  IF public.office_session_cat_tune(t_o, '[0, 1, 2, 4]') IS DISTINCT FROM '{"ok": true, "tune": [0, 1, 2, 4]}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 조절판의 답이 다르다'; END IF;
  RESET ROLE;
  UPDATE public.office_cat_state s SET day = s.day - 1 WHERE s.id = 1;
  SET LOCAL ROLE anon;
  res := public.office_session_cat_read(t_a);
  IF res->'used' <> '0' OR res->'usedAt' <> 'null' OR res->'spilled' <> '0' OR res->'tune' <> '[0, 1, 2, 4]' THEN RAISE EXCEPTION 'SMOKE: 다음 날의 답이 다르다 %', res; END IF;
  IF public.office_session_cat_mess(t_a, '[]', 1, 2) IS DISTINCT FROM '{"ok": true, "n": 0}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 다음 날의 첫 우당탕탕을 받아 주지 않았다'; END IF;
  res := public.office_session_cat_read(t_a);
  IF res->'used' <> '1' OR res->'spilled' <> '2' OR res->'tune' <> '[0, 1, 2, 4]' THEN RAISE EXCEPTION 'SMOKE: 다음 날의 수가 다르다 %', res; END IF;

  -- 11) 요즘 제일 좋아하는 사람 셋: 큰 순서, 들어올 수 없는 사람은 세지 않고, 아주 작은 정은 뺀다. 실제 사람의 정보다 크게 두고 본다.
  RESET ROLE;
  INSERT INTO public.office_cat_bonds(user_id, day, warm) VALUES (a_id, current_date, 900000), (b_id, current_date, 800000), (o_id, current_date, 700000), (c_id, current_date, 999999)
    ON CONFLICT (user_id) DO UPDATE SET warm = EXCLUDED.warm, warm_at = now();
  SET LOCAL ROLE anon;
  res := public.office_session_cat_read(t_b);
  IF (res->>'best')::NUMERIC <> 900000 OR (SELECT string_agg(e.v->>'id', ' ' ORDER BY e.i) FROM jsonb_array_elements(res->'top') WITH ORDINALITY e(v, i)) IS DISTINCT FROM concat_ws(' ', a_id, b_id, o_id)
    THEN RAISE EXCEPTION 'SMOKE: 좋아하는 사람 셋이 다르다 % %', res->'best', res->'top'; END IF;
  RESET ROLE;
  UPDATE public.office_cat_bonds b SET warm = 0.04 WHERE b.user_id = b_id;
  SET LOCAL ROLE anon;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(public.office_session_cat_read(t_b)->'top') e(v) WHERE e.v->>'id' = b_id) THEN RAISE EXCEPTION 'SMOKE: 아주 작은 정이 실렸다'; END IF;

  -- 12) 이 표들은 신호를 하나도 내지 않는다.
  RESET ROLE;
  SELECT count(*) INTO after_signals FROM realtime.messages m WHERE m.payload->>'table' IN ('office_cat_bonds', 'office_cat_state', 'office_loose');
  IF after_signals <> before_signals THEN RAISE EXCEPTION 'SMOKE: 신호가 나갔다 %', after_signals - before_signals; END IF;

  RAISE EXCEPTION 'OFFICE CAT SMOKE OK — 모두 되돌린다';
END $smoke$;
