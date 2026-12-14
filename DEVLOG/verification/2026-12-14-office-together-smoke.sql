-- 사무실 2단계 '같이 있기' 서버 글(DEVLOG/migrations/2026-12-14-office-together.sql)의 확인 글.
--
-- 쓰는 법 둘 다 같다 — 한 묶음(배치)으로 실행하고, 맨 끝에서 일부러 실패시켜 전부 되돌린다. BEGIN 을 적지 않는다
-- (명시한 BEGIN 은 오류 때 잠금을 쥔 채 남는다). 실패 글이 'OFFICE SMOKE OK …' 면 통과다. 다른 글이면 그것이 까닭이다.
--   예행(적용 전): 마이그레이션 글 전체 뒤에 이 글을 붙여 한 묶음으로. 끝나면 표도 함수도 남지 않는다.
--   확인(적용 뒤): 이 글만.
-- 실제 사람의 줄은 하나도 고치지 않는다. 시험 사용자 둘과 지어낸 토큰은 이 묶음 안에서만 산다(주인의 토큰도 지어낸 것 — app_sessions 에 잠깐 넣는다).
-- 되돌려지므로 신호도 나가지 않는다. 실행한 뒤 'idle in transaction' 이 0 인지 본다:
--   SELECT count(*) FROM pg_stat_activity WHERE state LIKE 'idle in transaction%';

-- 기다리는 한도는 DO 앞에 둔다: 이미 돌고 있는 문장 안에서 바꾼 statement_timeout 은 그 문장에 걸리지 않는다.
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '45s';

DO $smoke$
DECLARE
  owner_id TEXT := 'fcc4b438-2696-4e88-a03f-d6f34e73e08f';
  tag TEXT := substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8);
  a_id TEXT; b_id TEXT; long_id INTEGER;
  t_owner TEXT; t_a TEXT; t_b TEXT;
  base INTEGER; v1 INTEGER; room1 TEXT; room2 TEXT; r1 UUID := gen_random_uuid(); r2 UUID := gen_random_uuid(); c1 UUID := gen_random_uuid();
  art TEXT := repeat('A', 5462) || '=='; pose TEXT := repeat('A', 8192);
  arts JSONB; res JSONB; bad TEXT; code TEXT; call TEXT;
  lay JSONB := '{"version":1,"rooms":[{"id":"r1"}],"props":[],"wallItems":[],"spawn":{"x":1,"z":1,"dir":"D"}}'::JSONB;
BEGIN
  a_id := 'smoke-a-' || tag; b_id := 'smoke-b-' || tag;
  t_owner := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_a := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  t_b := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');

  -- 준비: 주인이 실제로 있는지, 계정 id 가 자리 칸(48자)에 들어가는지 먼저 본다.
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = owner_id) THEN RAISE EXCEPTION 'SMOKE: 주인 계정이 users 에 없다'; END IF;
  SELECT max(length(u.id)) INTO long_id FROM public.users u;
  IF long_id > 48 THEN RAISE EXCEPTION 'SMOKE: 48자를 넘는 계정 id 가 있다(%) — 그 사람의 자리를 적을 수 없다', long_id; END IF;
  INSERT INTO public.users(id, name, role, password) VALUES (a_id, '__사무실검증 손님' || tag, 'user', 'x'), (b_id, '__사무실검증 밖' || tag, 'admin', 'x');
  INSERT INTO public.app_sessions(token_hash, user_id, expires_at)
    SELECT encode(sha256(convert_to(x.t, 'UTF8')), 'hex'), x.u, now() + interval '5 minutes' FROM (VALUES (t_owner, owner_id), (t_a, a_id), (t_b, b_id)) x(t, u);
  SELECT COALESCE((SELECT l.version FROM public.office_layout l WHERE l.id = 1), 0) INTO base;
  IF base > 0 THEN SELECT l.layout || jsonb_build_object('smoke', tag) INTO lay FROM public.office_layout l WHERE l.id = 1; END IF;
  -- 시험 그림 한 장. 그림 칸(60장)이 이미 찼으면 싣지 않는다.
  IF (SELECT count(*) FROM public.office_arts) < 60 THEN arts := jsonb_build_array(jsonb_build_object('id', 'art-s11-999999', 'data', art)); END IF;

  SET LOCAL ROLE anon;
  IF current_user <> 'anon' THEN RAISE EXCEPTION 'SMOKE: anon 이 아니다'; END IF;

  -- 1) anon 은 표에도 안쪽 함수에도 직접 닿을 수 없다.
  FOREACH call IN ARRAY ARRAY[
    'SELECT 1 FROM public.office_viewers', 'SELECT 1 FROM public.office_settings', 'SELECT 1 FROM public.office_layout', 'SELECT 1 FROM public.office_arts',
    'SELECT 1 FROM public.office_people', 'SELECT 1 FROM public.office_chat', 'DELETE FROM public.office_viewers', 'UPDATE public.office_settings SET live = false',
    'SELECT public.office_owner_id()', 'SELECT public.office_can_enter(''x'')', 'SELECT public.office_access_of(''x'')', 'SELECT public.office_person(''x'', false)',
    'SELECT public.office_chat_page(0)', 'SELECT nextval(''public.office_chat_id_seq'')'] LOOP
    code := NULL;
    BEGIN EXECUTE call; EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: anon 이 할 수 있다 — %', call; END IF;
  END LOOP;

  -- 2) 틀린 토큰과 명단 밖의 사람(관리자여도).
  BEGIN PERFORM public.office_session_access(repeat('0', 64)); RAISE EXCEPTION 'SMOKE: 틀린 토큰이 통했다'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF public.office_session_access(t_b) <> '{"allowed": false}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 명단 밖의 답이 다르다'; END IF;
  FOREACH call IN ARRAY ARRAY[
    format('public.office_session_viewer_set(%L, %L, true)', t_b, b_id), format('public.office_session_live_set(%L, false)', t_b), format('public.office_session_sync(%L, ''{}'')', t_b),
    format('public.office_session_scene_save(%L, 0, %L, NULL, 1, %L, NULL, NULL)', t_b, r1, lay), format('public.office_session_me_save(%L, ''desk'', NULL)', t_b),
    format('public.office_session_chat_send(%L, %L, ''x'')', t_b, c1), format('public.office_session_chat_read(%L, 0)', t_b)] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT ' || call; EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: 명단 밖의 사람이 할 수 있다 — %', left(call, 60); END IF;
  END LOOP;

  -- 3) 주인: 켜고, 고르고, 올린다.
  res := public.office_session_live_set(t_owner, true);
  IF NOT (res->>'owner')::BOOLEAN OR NOT (res->>'live')::BOOLEAN THEN RAISE EXCEPTION 'SMOKE: 주인의 답이 다르다 %', res; END IF;
  res := public.office_session_viewer_set(t_owner, a_id, true); room1 := res->>'room';
  IF NOT res->'people' ? a_id THEN RAISE EXCEPTION 'SMOKE: 명단에 안 들어갔다'; END IF;
  IF base = 0 AND (public.office_session_access(t_a)->>'allowed')::BOOLEAN THEN RAISE EXCEPTION 'SMOKE: 첫 배치 전에 손님에게 열렸다'; END IF;
  res := public.office_session_scene_save(t_owner, base, r1, NULL, GREATEST(1, COALESCE((public.office_session_sync(t_owner, '{}')->'scene'->>'format')::INTEGER, 1)), lay, arts, NULL);
  v1 := (res->>'version')::INTEGER;
  IF v1 <> base + 1 OR (res->'arts' ? 'art-s11-999999') <> (arts IS NOT NULL) THEN RAISE EXCEPTION 'SMOKE: 첫 저장이 다르다 %', res->'version'; END IF;
  -- 같은 요청이 또 와도 한 번, 답을 못 받은 뒤의 이어 쓰기는 통하고, 늦은 옛 요청은 충돌이다.
  IF (public.office_session_scene_save(t_owner, base, r1, NULL, 99, lay, NULL, NULL)->>'version')::INTEGER <> v1 THEN RAISE EXCEPTION 'SMOKE: 같은 요청이 두 번 쓰였다'; END IF;
  res := public.office_session_scene_save(t_owner, base, r2, ARRAY[r1], 99, lay || '{"smoke2":1}', NULL, ARRAY['art-s11-999999']);
  IF (res->>'version')::INTEGER <> v1 + 1 OR res->'arts' ? 'art-s11-999999' THEN RAISE EXCEPTION 'SMOKE: 이어 쓰기가 다르다'; END IF;
  code := NULL;
  BEGIN PERFORM public.office_session_scene_save(t_owner, base, gen_random_uuid(), NULL, 99, lay, NULL, NULL); EXCEPTION WHEN OTHERS THEN code := SQLSTATE; END;
  IF code IS DISTINCT FROM 'PT409' THEN RAISE EXCEPTION 'SMOKE: 충돌의 번호가 PT409 가 아니다 %', code; END IF;

  -- 4) 손님: 읽고, 자기 책상 · 캐릭터를 두고, 한 줄 말한다. 배치 · 명단 · 켜고 끄기는 못 한다.
  res := public.office_session_sync(t_a, jsonb_build_object('scene', v1 + 1, 'chat', 0));
  IF res->'scene' ? 'layout' OR NOT (res->'access'->>'allowed')::BOOLEAN OR res->'chat'->'lines' IS NULL THEN RAISE EXCEPTION 'SMOKE: 손님의 읽기가 다르다'; END IF;
  IF (public.office_session_me_save(t_a, 'desk', '{"items":[]}')->>'version')::INTEGER <> 1 OR (public.office_session_me_save(t_a, 'desk', '{"items":[]}')->>'version')::INTEGER <> 1 THEN RAISE EXCEPTION 'SMOKE: 책상 번호'; END IF;
  PERFORM public.office_session_me_save(t_a, 'avatar', jsonb_build_object('D', pose, 'U', pose, 'L', pose, 'R', pose));
  IF (public.office_session_chat_send(t_a, c1, E' 안\n녕 ')->>'body') <> '안 녕' OR jsonb_array_length(public.office_session_chat_read(t_owner, 0)->'lines') < 1 THEN RAISE EXCEPTION 'SMOKE: 채팅'; END IF;
  FOREACH call IN ARRAY ARRAY[
    format('public.office_session_viewer_set(%L, %L, true)', t_a, b_id), format('public.office_session_live_set(%L, false)', t_a),
    format('public.office_session_scene_save(%L, %s, gen_random_uuid(), NULL, 99, %L, NULL, NULL)', t_a, v1 + 1, lay)] LOOP
    code := NULL;
    BEGIN EXECUTE 'SELECT ' || call; EXCEPTION WHEN insufficient_privilege THEN code := SQLSTATE; END;
    IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: 손님이 주인의 일을 할 수 있다 — %', left(call, 60); END IF;
  END LOOP;

  -- 5) 끄면 채팅이 거절되고, 빼면 닫히며 방 이름이 바뀐다.
  PERFORM public.office_session_live_set(t_owner, false);
  code := NULL; BEGIN PERFORM public.office_session_chat_read(t_a, 0); EXCEPTION WHEN invalid_parameter_value THEN code := SQLSTATE; END;
  IF code IS NULL THEN RAISE EXCEPTION 'SMOKE: 꺼졌는데 채팅이 읽힌다'; END IF;
  room2 := public.office_session_viewer_set(t_owner, a_id, false)->>'room';
  IF room2 = room1 OR public.office_session_access(t_a) <> '{"allowed": false}'::JSONB THEN RAISE EXCEPTION 'SMOKE: 빼기가 다르다'; END IF;

  -- 6) 신호: 이 묶음이 낸 것(되돌려지므로 실제로 나가지 않는다). 글이나 이름이 실리지 않았는지.
  RESET ROLE;
  SELECT string_agg(DISTINCT m.payload::TEXT, ' ') INTO bad FROM realtime.messages m
    WHERE m.event IN ('office-access-changed', 'office-scene-changed', 'office-chat-changed') AND (m.payload - ARRAY['table', 'op', 'id']) <> '{}'::JSONB;
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'SMOKE: 신호에 다른 것이 실렸다 %', bad; END IF;
  IF NOT EXISTS (SELECT 1 FROM realtime.messages m WHERE m.event = 'office-chat-changed' AND m.topic = 'bflow-office-' || room1) THEN RAISE EXCEPTION 'SMOKE: 채팅 신호가 사무실 채널로 안 갔다'; END IF;

  RAISE EXCEPTION 'OFFICE SMOKE OK — 모두 되돌린다 (가장 긴 계정 id %자)', long_id;
END $smoke$;
