-- 사무실 수조 저장소 확인. 사무실 서버 글과 수조 서버 글 적용 후 한 묶음으로 실행한다.
-- 마지막 ROLLBACK 까지 실행한다. 중간 오류로 접속이 열린 채 멈추면 즉시 ROLLBACK 한다.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '45s';
DO $smoke$
DECLARE
  owner_id TEXT := public.office_owner_id();
  guest_id TEXT := gen_random_uuid()::TEXT;
  other_id TEXT := gen_random_uuid()::TEXT;
  guest_name TEXT := '수조 검증 ' || left(guest_id, 8);
  owner_token TEXT := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  guest_token TEXT := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  other_token TEXT := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
  sample TEXT := '{"version":1,"kind":"aquarium","tick":128,"state":{"seed":1,"ticks":128,"serial":1,"water":94.7,"oxygen":99,
    "pearls":0,"care":0,"adopted":0,"pump":true,"filter":true,"lamp":true,"food":[],"waves":[],"decor":[],
    "fish":[{"id":1,"kind":1,"age":1200,"x":0.1234567891,"y":0.4,"vx":0,"vy":0,"face":1,"bite":0,"full":70,"until":129,"targetX":0.5,"targetY":0.6}]}}';
  tank TEXT; free_ids INTEGER[];
  saved JSONB; prev JSONB; seen JSONB;
  denied_token TEXT; invalid TEXT; before_signals BIGINT; after_signals BIGINT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = owner_id) THEN RAISE EXCEPTION '사무실 주인 계정이 없다'; END IF;
  INSERT INTO public.users(id, name, role, password)
    VALUES (guest_id, guest_name, 'user', 'x'), (other_id, '명단 밖 ' || left(other_id, 8), 'admin', 'x');
  INSERT INTO public.app_sessions(token_hash, user_id, expires_at)
    SELECT encode(sha256(convert_to(x.t, 'UTF8')), 'hex'), x.u, now() + interval '5 minutes'
      FROM (VALUES (owner_token,owner_id), (guest_token,guest_id), (other_token,other_id)) x(t,u);
  SELECT count(*) INTO before_signals FROM realtime.messages m WHERE m.event = 'office-habitat-changed';
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM 1 FROM public.office_habitats;
    RAISE EXCEPTION '직접 읽기가 열려 있다';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.office_habitats SET editor = 'x' WHERE false;
    RAISE EXCEPTION '직접 쓰기가 열려 있다';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    PERFORM public.office_aquarium_number('1'::JSONB, 0, 1);
    RAISE EXCEPTION '수조 내부 검사 함수를 직접 실행했다';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  IF (public.office_session_access(owner_token)->>'version')::INTEGER = 0 THEN
    PERFORM public.office_session_scene_save(owner_token, 0, gen_random_uuid(), NULL, 1,
      '{"version":1,"rooms":[{"id":"r1"}],"props":[],"wallItems":[],"spawn":{"x":1,"z":1,"dir":"D"}}'::JSONB, NULL, NULL);
  END IF;
  PERFORM public.office_session_viewer_set(owner_token, guest_id, true);

  FOREACH denied_token IN ARRAY ARRAY[repeat('0', 64), other_token] LOOP
    BEGIN
      PERFORM public.office_session_habitat_read(denied_token, 'aquarium');
      RAISE EXCEPTION '명단 밖 계정이 읽었다';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN
      PERFORM public.office_session_habitat_save(denied_token, 'aquarium', 0, sample);
      RAISE EXCEPTION '명단 밖 계정이 저장했다';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;

  prev := public.office_session_habitat_read(guest_token, 'aquarium');
  BEGIN
    PERFORM public.office_session_habitat_read(guest_token, 'island');
    RAISE EXCEPTION '다른 종류의 저장본을 읽었다';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.office_session_habitat_save(guest_token, 'island', 0, replace(sample,'aquarium','island'));
    RAISE EXCEPTION '다른 종류의 저장본을 바꾸었다';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  -- 이미 그림 물고기가 있는 수조에서도 기존 물고기 ID를 바꿔 쓰지 않는다.
  SELECT array_agg(free.id ORDER BY free.id) INTO free_ids FROM (
    SELECT i AS id FROM generate_series(1,42) i
    WHERE NOT EXISTS (SELECT FROM jsonb_array_elements((prev->>'snapshot')::JSONB #> '{state,fish}') f
                      WHERE f->'id' = to_jsonb(i))
    ORDER BY i LIMIT 2
  ) free;
  sample := jsonb_set(jsonb_set(sample::JSONB, '{state,serial}', to_jsonb(free_ids[1])),
                     '{state,fish,0,id}', to_jsonb(free_ids[1]))::TEXT;
  FOREACH invalid IN ARRAY ARRAY['{}', '[]', replace(sample, 'aquarium', 'island'), replace(sample, '128', '-1'), replace(sample, '128', '1.5'),
    replace(sample, 'aquarium', repeat('큰', 90000)), replace(sample, '128', '9007199254740992'),
    replace(sample, '0.1234567891', repeat('[', 31) || '0' || repeat(']', 31))] LOOP
    BEGIN
      PERFORM public.office_session_habitat_save(guest_token, 'aquarium', (prev->>'revision')::BIGINT, invalid);
      RAISE EXCEPTION '잘못된 자료가 저장됐다';
    EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  END LOOP;

  saved := public.office_session_habitat_save(guest_token, 'aquarium', (prev->>'revision')::BIGINT, sample);
  IF saved->>'editor' IS DISTINCT FROM guest_name OR saved->>'snapshot' IS DISTINCT FROM sample
     OR (saved->>'revision')::BIGINT IS DISTINCT FROM (prev->>'revision')::BIGINT + 1
     OR (saved->>'savedAt')::BIGINT NOT BETWEEN 1 AND (saved->>'now')::BIGINT THEN
    RAISE EXCEPTION '서버 시각, 편집자, 저장 번호 또는 원문이 다르다';
  END IF;
  BEGIN
    PERFORM public.office_session_habitat_save(owner_token, 'aquarium', (prev->>'revision')::BIGINT, sample);
    RAISE EXCEPTION '옛 번호의 저장이 성공했다';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL; END;
  seen := public.office_session_habitat_read(owner_token, 'aquarium');
  IF seen - 'now' IS DISTINCT FROM saved - 'now' THEN RAISE EXCEPTION '충돌 뒤 다른 계정에서 본 내용이 다르다'; END IF;
  -- 첫 저장 뒤 새 그림을 하나 추가한다. 같은 번호의 기존 물고기에 그림을 덧씌우지 않는다.
  tank := jsonb_set(jsonb_set(sample::JSONB, '{state,serial}', to_jsonb(free_ids[2])), '{state,fish,1}',
    (sample::JSONB #> '{state,fish,0}') || jsonb_build_object('id', free_ids[2],
      'art', jsonb_build_object('pixels', 'B' || repeat('.',383), 'parts', 'E' || repeat('.',383))))::TEXT;
  saved := public.office_session_habitat_save(guest_token, 'aquarium', (saved->>'revision')::BIGINT, tank);
  seen := public.office_session_habitat_read(owner_token, 'aquarium');
  IF (seen->>'snapshot')::JSONB #>> '{state,fish,1,artist}' IS DISTINCT FROM guest_name
     OR (seen->>'snapshot')::JSONB #>> '{state,fish,1,artistId}' IS DISTINCT FROM guest_id THEN
    RAISE EXCEPTION '수조에 새 그림을 올린 사람의 이름이나 계정이 다르다';
  END IF;
  BEGIN
    PERFORM public.office_session_habitat_save(owner_token, 'aquarium', (saved->>'revision')::BIGINT,
      jsonb_set((seen->>'snapshot')::JSONB, '{state,fish,1,artistId}', to_jsonb(owner_id))::TEXT);
    RAISE EXCEPTION '다른 계정에서 기존 그림의 작가 계정을 바꿨다';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN
    PERFORM public.office_session_habitat_save(owner_token, 'aquarium', (saved->>'revision')::BIGINT, tank);
    RAISE EXCEPTION '기존 그림의 서명을 지웠다';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  PERFORM public.office_session_viewer_set(owner_token, guest_id, false);
  BEGIN
    PERFORM public.office_session_habitat_read(guest_token, 'aquarium');
    RAISE EXCEPTION '출입이 해제된 뒤 수조를 읽었다';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.office_session_habitat_save(guest_token, 'aquarium', (saved->>'revision')::BIGINT, sample);
    RAISE EXCEPTION '출입이 해제된 뒤 수조를 저장했다';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
  SELECT count(*) INTO after_signals FROM realtime.messages m WHERE m.event = 'office-habitat-changed';
  IF after_signals - before_signals <> 2 THEN RAISE EXCEPTION '저장 신호 개수가 다르다'; END IF;
END $smoke$;
ROLLBACK;
