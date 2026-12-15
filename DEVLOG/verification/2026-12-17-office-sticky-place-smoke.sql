-- 사무실 '끌어 붙이는 쪽지 · 메모 크기' 서버 글(DEVLOG/migrations/2026-12-17-office-sticky-place.sql)의 확인 글. 책상에서 놀기(2026-12-16)와 공지 게시판(2026-12-11)의 서버 글이 이미 있는 서버에서 쓴다.
--
-- 쓰는 법 둘 다 같다 — 한 묶음(배치)으로 실행하고, 맨 끝에서 일부러 실패시켜 전부 되돌린다. BEGIN 을 적지 않는다
-- (명시한 BEGIN 은 오류 때 잠금을 쥔 채 남는다). 실패 글이 'OFFICE STICKY PLACE SMOKE OK …' 면 통과다. 다른 글이면 그것이 까닭이다.
--   예행(적용 전): 서버 글 전체 뒤에 이 글을 붙여 한 묶음으로. 끝나면 칸도 함수도 남지 않는다.
--   확인(적용 뒤): 이 글만.
-- 실제 사람의 줄은 하나도 고치지 않는다(시험 사용자 셋의 책상에만 붙이고, 시험 사용자가 붙인 메모만 바꾼다). 시험 사용자와 지어낸 토큰은 이 묶음 안에서만 산다.
-- 되돌려지므로 신호도 나가지 않는다. 실행한 뒤 'idle in transaction' 이 0 인지 본다:
--   SELECT count(*) FROM pg_stat_activity WHERE state LIKE 'idle in transaction%';

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '45s';

DO $smoke$
DECLARE
  owner_id TEXT := 'fcc4b438-2696-4e88-a03f-d6f34e73e08f';
  tag TEXT := substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8);
  a_id TEXT; b_id TEXT; c_id TEXT; t_owner TEXT; t_a TEXT; t_b TEXT; t_c TEXT;
  res JSONB; code TEXT; call TEXT; paper UUID := gen_random_uuid(); old_paper UUID := gen_random_uuid(); note UUID := gen_random_uuid();
  mark TEXT; before_signals BIGINT; after_signals BIGINT; before_notes BIGINT; after_notes BIGINT; stale INTEGER;
  lay JSONB := '{"version":1,"rooms":[{"id":"r1"}],"props":[],"wallItems":[],"spawn":{"x":1,"z":1,"dir":"D"}}'::JSONB;
BEGIN
  a_id := 'smoke-a-' || tag; b_id := 'smoke-b-' || tag; c_id := 'smoke-c-' || tag;
  t_owner := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_a := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_b := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_c := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');

  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = owner_id) THEN RAISE EXCEPTION 'SMOKE: 주인 계정이 users 에 없다'; END IF;
  INSERT INTO public.users(id, name, role, password)
    VALUES (a_id, '__쪽지검증 손님' || tag, 'user', 'x'), (b_id, '__쪽지검증 손님둘' || tag, 'user', 'x'), (c_id, '__쪽지검증 밖' || tag, 'admin', 'x');
  INSERT INTO public.app_sessions(token_hash, user_id, expires_at)
    SELECT encode(sha256(convert_to(x.t, 'UTF8')), 'hex'), x.u, now() + interval '5 minutes' FROM (VALUES (t_owner, owner_id), (t_a, a_id), (t_b, b_id), (t_c, c_id)) x(t, u);
  SELECT count(*) INTO before_signals FROM realtime.messages m WHERE m.payload->>'table' = 'office_stickies';
  SELECT count(*) INTO before_notes FROM realtime.messages m WHERE m.event = 'office-notes-changed';
  stale := (EXISTS (SELECT 1 FROM public.office_stickies s WHERE s.created_at <= now() - interval '14 days'))::INTEGER;

  SET LOCAL ROLE anon;
  IF current_user <> 'anon' THEN RAISE EXCEPTION 'SMOKE: anon 이 아니다'; END IF;

  -- 1) anon 은 표에도 안쪽 함수에도 직접 닿을 수 없다.
  FOREACH call IN ARRAY ARRAY['SELECT 1 FROM public.office_stickies', 'UPDATE public.office_stickies SET size = 1 WHERE desk_user = ''x''', 'UPDATE public.office_notes SET size = 1 WHERE created_by = ''x''',
    'SELECT public.office_stickies_page(''[]'', ''{}'')'] LOOP
    code := NULL;
    BEGIN EXECUTE call; EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: anon 이 할 수 있다 — %', call; END IF;
  END LOOP;

  -- 2) 손님 둘을 명단에 넣는다(첫 배치가 아직 없으면 하나 올린다).
  IF (public.office_session_access(t_owner)->>'version')::INTEGER = 0 THEN PERFORM public.office_session_scene_save(t_owner, 0, gen_random_uuid(), NULL, 1, lay, NULL, NULL); END IF;
  PERFORM public.office_session_viewer_set(t_owner, a_id, true);
  PERFORM public.office_session_viewer_set(t_owner, b_id, true);

  -- 3) 틀린 토큰과 명단 밖의 사람(관리자여도)은 42501.
  FOREACH code IN ARRAY ARRAY[repeat('0', 64), t_c] LOOP
    FOREACH call IN ARRAY ARRAY[
      format('public.office_session_sticky_add_at(%L, %L, %L, ''몰래'', ''pink'', 0.5, 0.5, 1)', code, a_id, paper), format('public.office_session_sticky_move(%L, %L, 0.5, 0.5, 1)', code, paper)] LOOP
      res := NULL;
      BEGIN EXECUTE 'SELECT ' || call; res := '{}'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
      IF res IS NOT NULL THEN RAISE EXCEPTION 'SMOKE: 명단 밖의 사람이 할 수 있다 — %', left(call, 40); END IF;
    END LOOP;
  END LOOP;

  -- 4) 자리와 함께 붙인다(셋째 자리에서 반올림) · 같은 번호로 다시: 그 한 장 · 자리가 벗어나면 22023 · 한도는 옛 붙이기와 같다.
  res := public.office_session_sticky_add_at(t_b, a_id, paper, E'  자리\n 있음 ', 'blue', 0.12345, 0.9, 1.234);
  IF res - 'at' IS DISTINCT FROM jsonb_build_object('id', paper, 'by', b_id, 'text', '자리 있음', 'color', 'blue', 'x', 0.123, 'y', 0.9, 'size', 1.23) THEN RAISE EXCEPTION 'SMOKE: 자리와 함께 붙인 쪽지가 다르다 %', res; END IF;
  IF public.office_session_sticky_add_at(t_b, a_id, paper, '다른 글', 'pink', 0.5, 0.5, 2) IS DISTINCT FROM res THEN RAISE EXCEPTION 'SMOKE: 같은 번호로 다시 붙인 답이 다르다'; END IF;
  FOREACH call IN ARRAY ARRAY[
    format('public.office_session_sticky_add_at(%L, %L, %L, ''밖'', ''pink'', 1.01, 0.5, 1)', t_b, a_id, gen_random_uuid()), format('public.office_session_sticky_add_at(%L, %L, %L, ''밖'', ''pink'', 0.5, -0.01, 1)', t_b, a_id, gen_random_uuid()),
    format('public.office_session_sticky_add_at(%L, %L, %L, ''작음'', ''pink'', 0.5, 0.5, 0.59)', t_b, a_id, gen_random_uuid()), format('public.office_session_sticky_add_at(%L, %L, %L, ''큼'', ''pink'', 0.5, 0.5, 2.01)', t_b, a_id, gen_random_uuid()),
    format('public.office_session_sticky_add_at(%L, %L, %L, ''없음'', ''pink'', NULL, 0.5, 1)', t_b, a_id, gen_random_uuid()), format('public.office_session_sticky_add_at(%L, %L, %L, ''수가 아님'', ''pink'', ''NaN'', 0.5, 1)', t_b, a_id, gen_random_uuid()),
    format('public.office_session_sticky_add_at(%L, %L, %L, ''밖'', ''pink'', 0.5, 0.5, 1)', t_owner, c_id, gen_random_uuid())] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT ' || call; EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
    IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 받으면 안 되는 자리다(%) %', code, left(call, 60); END IF;
  END LOOP;
  -- 옛 붙이기(인자 다섯)는 그대로 붙고, 자리가 없다. 남의 책상에 셋째 장은 두 길 모두 막힌다.
  res := public.office_session_sticky_add(t_b, a_id, old_paper, '옛 앱', 'yellow');
  IF res ?| ARRAY['x', 'y', 'size'] THEN RAISE EXCEPTION 'SMOKE: 옛 붙이기에 자리가 실렸다 %', res; END IF;
  code := NULL;
  BEGIN PERFORM public.office_session_sticky_add_at(t_b, a_id, gen_random_uuid(), '셋', 'green', 0.5, 0.5, 1); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
  IF code IS DISTINCT FROM '22023' THEN RAISE EXCEPTION 'SMOKE: 남의 책상에 셋째 장의 답이 다르다 %', code; END IF;

  -- 5) 맞추기: 자리가 있는 것만 x · y · size 가 실리고, 옮기면 그 책상의 표식이 달라진다.
  -- (한 묶음 안에서는 붙인 시각이 같아 차례가 번호 순이다 — 번호로 찾는다.)
  res := public.office_session_sync(t_a, '{"stickies":{}}');
  mark := res#>>ARRAY['stickies', 'now', a_id];
  IF ((SELECT e - 'at' FROM jsonb_array_elements(res#>ARRAY['stickies', 'changed', a_id]) e WHERE e->>'id' = paper::TEXT)
      = jsonb_build_object('id', paper, 'by', b_id, 'text', '자리 있음', 'color', 'blue', 'x', 0.123, 'y', 0.9, 'size', 1.23)
    AND NOT (SELECT e FROM jsonb_array_elements(res#>ARRAY['stickies', 'changed', a_id]) e WHERE e->>'id' = old_paper::TEXT) ?| ARRAY['x', 'y', 'size']) IS NOT TRUE
  THEN RAISE EXCEPTION 'SMOKE: 맞추기의 쪽지가 다르다 %', res->'stickies'; END IF;

  -- 6) 옮기기 · 크기: 받은 사람 · 붙인 사람 · 사무실의 주인만. 같은 자리면 쓰지 않는다. 떨어진 것은 PT409.
  res := public.office_session_sticky_move(t_a, old_paper, 0.25, 0.75, 0.6);
  IF res - 'at' IS DISTINCT FROM jsonb_build_object('id', old_paper, 'by', b_id, 'text', '옛 앱', 'color', 'yellow', 'x', 0.25, 'y', 0.75, 'size', 0.6) THEN RAISE EXCEPTION 'SMOKE: 받은 사람이 옮긴 답이 다르다 %', res; END IF;
  PERFORM public.office_session_sticky_move(t_a, old_paper, 0.25, 0.75, 0.6);
  PERFORM public.office_session_sticky_move(t_b, paper, 1, 0, 2);
  PERFORM public.office_session_sticky_move(t_owner, paper, 0.5, 0.5, 1);
  IF public.office_session_sync(t_a, jsonb_build_object('stickies', jsonb_build_object(a_id, mark)))#>ARRAY['stickies', 'changed', a_id] IS NULL THEN RAISE EXCEPTION 'SMOKE: 옮겨도 표식이 그대로다'; END IF;
  res := public.office_session_sticky_add(t_owner, b_id, gen_random_uuid(), '주인의 것', 'purple');
  FOREACH call IN ARRAY ARRAY[
    format('22023 public.office_session_sticky_move(%L, %L, 0.5, 0.5, 1)', t_a, res->>'id'), format('22023 public.office_session_sticky_move(%L, %L, 0.5, 0.5, 2.5)', t_owner, paper),
    format('22023 public.office_session_sticky_move(%L, NULL, 0.5, 0.5, 1)', t_owner), format('PT409 public.office_session_sticky_move(%L, %L, 0.5, 0.5, 1)', t_owner, gen_random_uuid())] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT ' || substr(call, 7); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
    IF code IS DISTINCT FROM left(call, 5) THEN RAISE EXCEPTION 'SMOKE: 옮기기의 거절이 다르다(%) %', code, left(call, 50); END IF;
  END LOOP;

  -- 7) 메모 크기: 붙인 사람만 · 버전은 그대로 · 옛 고치기와 옮기기는 크기를 지우지 않는다 · 없는 메모는 P0002.
  res := public.office_notes_session_add(t_a, note, '크기', '메모 크기 확인', 'yellow', 0.5, 0.5);
  res := public.office_notes_session_resize(t_a, note, 1.5);
  IF (res->>'size' = '1.5' AND res->>'version' = '1') IS NOT TRUE THEN RAISE EXCEPTION 'SMOKE: 메모 크기의 답이 다르다 %', res; END IF;
  -- 소수 둘째 자리로 맞춰 적으므로 1.504 는 1.5 와 같다(쓰지 않는다 — 신호 없음).
  res := public.office_notes_session_resize(t_a, note, 1.504);
  IF res->>'size' IS DISTINCT FROM '1.5' THEN RAISE EXCEPTION 'SMOKE: 메모 크기를 맞추지 않았다 %', res; END IF;
  res := public.office_notes_session_update(t_a, note, 1, '크기', '고쳐도 크기는 남는다', 'pink');
  res := public.office_notes_session_move(t_a, note, 0.25, 0.25);
  IF res->>'size' IS DISTINCT FROM '1.5' THEN RAISE EXCEPTION 'SMOKE: 고치고 옮긴 메모의 크기가 사라졌다 %', res; END IF;
  FOREACH call IN ARRAY ARRAY[
    format('22023 public.office_notes_session_resize(%L, %L, 1)', t_b, note), format('22023 public.office_notes_session_resize(%L, %L, 2.5)', t_a, note),
    format('22023 public.office_notes_session_resize(%L, %L, NULL)', t_a, note), format('P0002 public.office_notes_session_resize(%L, %L, 1)', t_a, gen_random_uuid())] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT ' || substr(call, 7); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
    IF code IS DISTINCT FROM left(call, 5) THEN RAISE EXCEPTION 'SMOKE: 메모 크기의 거절이 다르다(%) %', code, left(call, 50); END IF;
  END LOOP;

  -- 8) 신호: 쪽지 붙이기 셋 · 옮기기 셋(같은 자리 한 번은 없음)에 하나씩, 메모는 붙이기 · 크기 · 고치기 · 옮기기에 하나씩. 내용은 없다.
  RESET ROLE;
  SELECT count(*), string_agg(DISTINCT m.payload::TEXT, ' ') FILTER (WHERE (m.payload - ARRAY['table', 'op', 'id']) <> '{}'::JSONB OR m.event <> 'office-scene-changed')
    INTO after_signals, call FROM realtime.messages m WHERE m.payload->>'table' = 'office_stickies';
  IF after_signals - before_signals <> 6 + stale THEN RAISE EXCEPTION 'SMOKE: 쪽지 신호의 수가 다르다 % (지난 쪽지 %)', after_signals - before_signals, stale; END IF;
  IF call IS NOT NULL THEN RAISE EXCEPTION 'SMOKE: 신호에 다른 것이 실렸다 %', call; END IF;
  SELECT count(*) INTO after_notes FROM realtime.messages m WHERE m.event = 'office-notes-changed';
  IF after_notes - before_notes <> 4 THEN RAISE EXCEPTION 'SMOKE: 메모 신호의 수가 다르다 %', after_notes - before_notes; END IF;

  RAISE EXCEPTION 'OFFICE STICKY PLACE SMOKE OK — 모두 되돌린다';
END $smoke$;
