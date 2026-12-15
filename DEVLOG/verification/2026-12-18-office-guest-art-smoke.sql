-- 사무실 '손님도 그림 놓기 · 세운 그림의 옆면 · 뒷면' 서버 글(DEVLOG/migrations/2026-12-18-office-guest-art.sql)의 확인 글.
-- 같이 있기 · 칭호 · 책상에서 놀기 · 또렷한 낙서 · 쪽지의 자리(2026-12-17)의 서버 글이 이미 있는 서버에서 쓴다.
--
-- 쓰는 법 둘 다 같다 — 한 묶음(배치)으로 실행하고, 맨 끝에서 일부러 실패시켜 전부 되돌린다. BEGIN 을 적지 않는다
-- (명시한 BEGIN 은 오류 때 잠금을 쥔 채 남는다). 실패 글이 'OFFICE GUEST ART SMOKE OK …' 면 통과다. 다른 글이면 그것이 까닭이다.
--   예행(적용 전): 서버 글 전체 뒤에 이 글을 붙여 한 묶음으로. 끝나면 칸도 함수도 남지 않는다.
--   확인(적용 뒤): 이 글만.
-- 실제 사람의 줄은 하나도 남지 않는다(시험 사용자 셋과 시험 그림 한 장만 쓰고, 모두 되돌린다). 시험 사용자와 지어낸 토큰은 이 묶음 안에서만 산다.
-- 되돌려지므로 신호도 나가지 않는다. 실행한 뒤 'idle in transaction' 이 0 인지 본다:
--   SELECT count(*) FROM pg_stat_activity WHERE state LIKE 'idle in transaction%';

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '45s';

DO $smoke$
DECLARE
  owner_id TEXT := 'fcc4b438-2696-4e88-a03f-d6f34e73e08f';
  tag TEXT := substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8);
  a_id TEXT; b_id TEXT; c_id TEXT; t_owner TEXT; t_a TEXT; t_b TEXT; t_c TEXT;
  res JSONB; code TEXT; call TEXT; before_signals BIGINT; after_signals BIGINT; before_odd BIGINT; after_odd BIGINT; said TEXT;
  one TEXT := repeat('A', 5464); two TEXT := repeat('B', 5464); side TEXT := repeat('C', 5464); back TEXT := repeat('D', 5464);
  art_id TEXT := 'art-s11-9' || substr(regexp_replace(gen_random_uuid()::TEXT, '[^0-9]', '', 'g') || '00000', 1, 5);
  deco JSONB; lay JSONB := '{"version":1,"rooms":[{"id":"r1"}],"props":[],"wallItems":[],"spawn":{"x":1,"z":1,"dir":"D"}}'::JSONB;
  scene JSONB; v INTEGER;
BEGIN
  a_id := 'smoke-a-' || tag; b_id := 'smoke-b-' || tag; c_id := 'smoke-c-' || tag;
  t_owner := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_a := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_b := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_c := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  deco := jsonb_build_object('arts', jsonb_build_array(jsonb_build_object('id', 'art-s11-1', 'data', one, 'side', side), jsonb_build_object('id', 'art-f22-2', 'data', repeat('E', 21848))),
    'items', jsonb_build_array(jsonb_build_object('id', 'g-1', 'art', 'art-s11-1', 'x', 2.5, 'z', 3, 'rot', 0), jsonb_build_object('id', 'g-2', 'art', 'art-f22-2', 'x', 4, 'z', 4, 'rot', 1)));

  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = owner_id) THEN RAISE EXCEPTION 'SMOKE: 주인 계정이 users 에 없다'; END IF;
  INSERT INTO public.users(id, name, role, password)
    VALUES (a_id, '__손님그림검증 손님' || tag, 'user', 'x'), (b_id, '__손님그림검증 손님둘' || tag, 'user', 'x'), (c_id, '__손님그림검증 밖' || tag, 'admin', 'x');
  INSERT INTO public.app_sessions(token_hash, user_id, expires_at)
    SELECT encode(sha256(convert_to(x.t, 'UTF8')), 'hex'), x.u, now() + interval '5 minutes' FROM (VALUES (t_owner, owner_id), (t_a, a_id), (t_b, b_id), (t_c, c_id)) x(t, u);
  -- 손님 둘을 명단에 넣는다(첫 배치가 아직 없으면 하나 올린다). 신호는 이 뒤부터 센다.
  IF (public.office_session_access(t_owner)->>'version')::INTEGER = 0 THEN PERFORM public.office_session_scene_save(t_owner, 0, gen_random_uuid(), NULL, 1, lay, NULL, NULL); END IF;
  PERFORM public.office_session_viewer_set(t_owner, a_id, true);
  PERFORM public.office_session_viewer_set(t_owner, b_id, true);
  -- 앞서 나간 신호(첫 배치의 출입 신호 같은 것)는 세지 않는다 — 수와 '다른 것이 실린 신호'의 수를 둘 다 앞뒤로 견준다.
  SELECT count(*), count(*) FILTER (WHERE (m.payload - ARRAY['table', 'op', 'id']) <> '{}'::JSONB OR m.event <> 'office-scene-changed')
    INTO before_signals, before_odd FROM realtime.messages m WHERE m.payload->>'table' IN ('office_people', 'office_layout');

  SET LOCAL ROLE anon;
  IF current_user <> 'anon' THEN RAISE EXCEPTION 'SMOKE: anon 이 아니다'; END IF;

  -- 1) anon 은 표에도 안쪽 함수에도 직접 닿을 수 없다(새 칸이 생겨도).
  FOREACH call IN ARRAY ARRAY['SELECT deco FROM public.office_people', 'UPDATE public.office_people SET deco = NULL WHERE user_id = ''x''', 'SELECT side FROM public.office_arts',
    'SELECT public.office_deco_page(''[]'', ''{}'')', 'SELECT public.office_deco_clean(''{}'')'] LOOP
    code := NULL;
    BEGIN EXECUTE call; EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: anon 이 할 수 있다 — %', call; END IF;
  END LOOP;

  -- 2) 틀린 토큰과 명단 밖의 사람(관리자여도)은 42501.
  FOREACH code IN ARRAY ARRAY[repeat('0', 64), t_c] LOOP
    said := NULL;
    BEGIN PERFORM public.office_session_deco_save(code, a_id, 0, deco); EXCEPTION WHEN insufficient_privilege THEN said := SQLSTATE; END;
    IF said IS NULL THEN RAISE EXCEPTION 'SMOKE: 명단 밖의 사람이 그림 묶음을 저장할 수 있다'; END IF;
  END LOOP;

  -- 3) 내 것 저장 → 같은 것 다시(그대로 — 번호가 어긋나도) → 남의 것은 22023 → 주인은 남의 것을 치운다 → 옛 번호는 PT409.
  IF public.office_session_deco_save(t_a, a_id, 0, deco)->>'version' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'SMOKE: 첫 묶음의 번호가 다르다'; END IF;
  IF public.office_session_deco_save(t_a, a_id, 0, deco)->>'version' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'SMOKE: 같은 묶음을 다시 보낸 답이 다르다'; END IF;
  IF public.office_session_deco_save(t_b, b_id, 0, NULL)->>'version' IS DISTINCT FROM '0' THEN RAISE EXCEPTION 'SMOKE: 없는 묶음을 치운 답이 다르다'; END IF;
  FOREACH call IN ARRAY ARRAY[
    format('22023 public.office_session_deco_save(%L, %L, 1, NULL)', t_b, a_id),
    format('22023 public.office_session_deco_save(%L, %L, 0, %L)', t_owner, c_id, deco),
    format('PT409 public.office_session_deco_save(%L, %L, 0, NULL)', t_a, a_id),
    format('22023 public.office_session_deco_save(%L, %L, 1, %L)', t_a, a_id, jsonb_set(deco, '{arts,0,data}', to_jsonb(left(one, 5463)))),
    format('22023 public.office_session_deco_save(%L, %L, 1, %L)', t_a, a_id, jsonb_set(deco, '{arts,1,side}', to_jsonb(repeat('E', 21848)))),
    format('22023 public.office_session_deco_save(%L, %L, 1, %L)', t_a, a_id, jsonb_set(deco, '{arts,0,back}', to_jsonb(left(back, 5460)))),
    format('22023 public.office_session_deco_save(%L, %L, 1, %L)', t_a, a_id, jsonb_set(deco, '{items,0,art}', '"art-s11-7"')),
    format('22023 public.office_session_deco_save(%L, %L, 1, %L)', t_a, a_id, jsonb_set(deco, '{items,0,rot}', '4')),
    format('22023 public.office_session_deco_save(%L, %L, 1, %L)', t_a, a_id, jsonb_set(deco, '{arts}', (SELECT jsonb_agg(jsonb_build_object('id', 'art-s11-' || n, 'data', one)) FROM generate_series(1, 7) n))),
    format('22023 public.office_session_deco_save(%L, %L, 1, %L)', t_a, a_id, jsonb_set(deco, '{items}', (SELECT jsonb_agg(jsonb_build_object('id', 'g-' || n, 'art', 'art-s11-1', 'x', n, 'z', 1, 'rot', 0)) FROM generate_series(1, 13) n)))] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT ' || substr(call, 7); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
    IF code IS DISTINCT FROM left(call, 5) THEN RAISE EXCEPTION 'SMOKE: 그림 묶음의 거절이 다르다(%) %', code, left(call, 60); END IF;
  END LOOP;

  -- 4) 맞추기: 묻는 앱에는 묶음이, 묻지 않은 앱에는 칸이 아예 없다. 번호가 같으면 본문은 오지 않는다.
  res := public.office_session_sync(t_b, '{"deco":{}}');
  IF res#>ARRAY['deco', 'changed', a_id] IS DISTINCT FROM deco OR res#>ARRAY['deco', 'now', a_id] IS DISTINCT FROM '1'::JSONB THEN RAISE EXCEPTION 'SMOKE: 맞추기의 묶음이 다르다'; END IF;
  IF public.office_session_sync(t_b, '{}') ? 'deco' THEN RAISE EXCEPTION 'SMOKE: 묻지 않은 앱에 묶음 칸이 실렸다'; END IF;
  res := public.office_session_sync(t_b, jsonb_build_object('deco', res#>'{deco,now}'));
  IF res#>'{deco,changed}' IS DISTINCT FROM '{}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 가진 묶음을 또 보낸다'; END IF;
  IF public.office_session_deco_save(t_owner, a_id, 1, NULL)->>'version' IS DISTINCT FROM '2' THEN RAISE EXCEPTION 'SMOKE: 주인이 치운 답이 다르다'; END IF;
  res := public.office_session_sync(t_b, '{"deco":{}}');
  IF res#>ARRAY['deco', 'changed', a_id] IS DISTINCT FROM 'null'::JSONB OR res#>ARRAY['deco', 'now', a_id] IS DISTINCT FROM '2'::JSONB THEN RAISE EXCEPTION 'SMOKE: 치운 묶음이 맞추기에 다르게 온다'; END IF;

  -- 5) 배치의 그림: 옆면 · 뒷면을 받는다 → 옛 앱이 앞면 그대로 다시 보내면 남는다 → 옛 앱이 앞면을 고치면 비운다 → 시험 그림을 지운다.
  res := public.office_session_sync(t_owner, '{}');
  v := (res#>>'{scene,version}')::INTEGER;
  scene := res#>'{scene,layout}';
  v := (public.office_session_scene_save(t_owner, v, gen_random_uuid(), NULL, (res#>>'{scene,format}')::INTEGER, scene,
    jsonb_build_array(jsonb_build_object('id', art_id, 'data', one, 'side', side, 'back', back)), NULL)->>'version')::INTEGER;
  res := public.office_session_sync(t_a, '{}');
  IF (SELECT x FROM jsonb_array_elements(res#>'{arts,changed}') x WHERE x->>'id' = art_id) IS DISTINCT FROM jsonb_build_object('id', art_id, 'data', one, 'side', side, 'back', back) THEN
    RAISE EXCEPTION 'SMOKE: 옆면 · 뒷면이 맞추기에 오지 않는다';
  END IF;
  v := (public.office_session_scene_save(t_owner, v, gen_random_uuid(), NULL, (res#>>'{scene,format}')::INTEGER, scene, jsonb_build_array(jsonb_build_object('id', art_id, 'data', one)), NULL)->>'version')::INTEGER;
  res := public.office_session_sync(t_a, '{}');
  IF (SELECT x ? 'side' AND x ? 'back' FROM jsonb_array_elements(res#>'{arts,changed}') x WHERE x->>'id' = art_id) IS NOT TRUE THEN RAISE EXCEPTION 'SMOKE: 옛 앱이 앞면 그대로 보냈는데 옆면이 사라졌다'; END IF;
  v := (public.office_session_scene_save(t_owner, v, gen_random_uuid(), NULL, (res#>>'{scene,format}')::INTEGER, scene, jsonb_build_array(jsonb_build_object('id', art_id, 'data', two)), NULL)->>'version')::INTEGER;
  res := public.office_session_sync(t_a, '{}');
  IF (SELECT x FROM jsonb_array_elements(res#>'{arts,changed}') x WHERE x->>'id' = art_id) IS DISTINCT FROM jsonb_build_object('id', art_id, 'data', two) THEN
    RAISE EXCEPTION 'SMOKE: 옛 앱이 앞면을 고쳤는데 옆면이 남았다';
  END IF;
  code := NULL;
  BEGIN PERFORM public.office_session_scene_save(t_owner, v, gen_random_uuid(), NULL, (res#>>'{scene,format}')::INTEGER, scene, jsonb_build_array(jsonb_build_object('id', art_id, 'data', two, 'side', left(side, 5460))), NULL);
  EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
  IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 길이가 틀린 옆면의 거절이 다르다 %', code; END IF;
  PERFORM public.office_session_scene_save(t_owner, v, gen_random_uuid(), NULL, (res#>>'{scene,format}')::INTEGER, scene, NULL, ARRAY[art_id]);

  -- 6) 신호: 묶음을 쓴 문장마다 하나(a 저장 · 주인이 치움 = 둘) + 배치 저장 넷(그림 넣기 · 그대로 · 고치기 · 지우기 가운데 그대로는 번호만 그대로라
  --    쓰지 않는다 = 셋), 내용은 없다.
  RESET ROLE;
  SELECT count(*), count(*) FILTER (WHERE (m.payload - ARRAY['table', 'op', 'id']) <> '{}'::JSONB OR m.event <> 'office-scene-changed')
    INTO after_signals, after_odd FROM realtime.messages m WHERE m.payload->>'table' IN ('office_people', 'office_layout');
  IF after_signals - before_signals <> 5 THEN RAISE EXCEPTION 'SMOKE: 신호의 수가 다르다 %', after_signals - before_signals; END IF;
  IF after_odd <> before_odd THEN RAISE EXCEPTION 'SMOKE: 신호에 내용이 실렸거나 다른 신호가 나갔다'; END IF;
  -- 표도 한도를 안다.
  code := NULL;
  BEGIN UPDATE public.office_arts a SET side = 'AAAA' WHERE a.id = (SELECT min(x.id) FROM public.office_arts x); EXCEPTION WHEN check_violation THEN code := SQLSTATE; END;
  IF code IS DISTINCT FROM '23514' AND EXISTS (SELECT 1 FROM public.office_arts) THEN RAISE EXCEPTION 'SMOKE: 표가 틀린 옆면을 받았다'; END IF;

  RAISE EXCEPTION 'OFFICE GUEST ART SMOKE OK — 모두 되돌린다';
END $smoke$;
