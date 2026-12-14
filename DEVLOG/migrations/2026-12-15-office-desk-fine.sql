-- 사무실 책상 소품의 '또렷한 그림'의 서버 글 (v1.161.0)
-- 이 파일: DEVLOG/migrations/2026-12-15-office-desk-fine.sql
--
-- 배경: 책상에 두는 소품을 더 또렷하게. 한솔: "여기에 책상에 두는 소품, 그것도 좀 고화질로 할수있게 해주라 ㅎ"
--   손으로 그린 소품은 64×64점, 넣은 그림은 128×128점이다. 소품 그림 한 장에 칸 하나(fine)가 는다 — 있던 칸(id · data 16×16점)은 그대로라
--   v1.159.0 · v1.160.0 앱은 같은 책상을 16점 그림으로 그린다(모르는 칸은 보지 않는다). 글의 모양: src/shared/officeArt.ts 의 officeDeskFinePack.
--
-- 이 파일이 다시 만드는 것: office_session_me_save(TEXT, TEXT, JSONB) 하나 — 책상 검사만 바뀐다. 나머지 글자는 2026-12-14-office-together.sql 의 것과 같다(테스트가 견준다).
--   소품 그림에 fine 이 있으면: 글이고 · 길이가 6,484(64점) 또는 22,868(128점)이고 · base64 글자만.
--   책상 전체는 320,000바이트까지(128점 열두 장이 291,000쯤). **fine 을 뺀 크기는 예전 한도(24,000) 그대로다** — fine 이 없는 책상은 예전과 똑같이 받고 똑같이 거절한다.
-- 표 · 다른 함수 · 정책 · 트리거 · publication 은 고치지 않는다. 신호도 있던 그대로다(내용 없는 office-scene-changed 한 번).
-- 경계(CLAUDE.md 필수 규칙 7 · 11): 누구의 책상인지는 세션 토큰이 정한다. 모양이 틀리면 22023.
--
-- 여러 번 실행해도 같은 결과다. 실행 순서: 2026-12-14-office-together.sql → 이 파일(2026-12-15-office-titles.sql 과는 앞뒤가 없다 — 서로 다른 함수다).
--   **앞 파일(2026-12-14-office-together.sql)을 다시 실행하면 이 파일도 다시 실행한다** — 앞 파일이 책상의 한도를 24,000 으로 되돌린다
--   (이미 저장된 또렷한 그림은 그대로 남고 읽히지만, 큰 책상의 다음 저장이 거절된다).
-- 서버 글이 먼저, 앱 배포가 나중이다. 이 글이 없는 서버에서 새 앱의 큰 책상은 크기로 거절되고, 앱은 이 PC 에만 저장된 채 그 까닭을 알린다.
-- 운영 적용: 2026-12-15, 20261214183329(office_desk_fine) — 설명 줄을 뺀 같은 글.
-- 확인: DEVLOG/verification/2026-12-15-office-desk-fine-smoke.sql
-- 되돌리기: DEVLOG/verification/2026-12-15-office-desk-fine-rollback.sql

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- 내 것 저장: 'desk' 는 내 책상 위, 'avatar' 는 내 캐릭터. 앞 파일의 것에서 책상 검사만 바꿨다.
CREATE OR REPLACE FUNCTION public.office_session_me_save(p_session_token TEXT, p_part TEXT, p_value JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); v_value JSONB := NULLIF(p_value, 'null'::JSONB); p public.office_people; v_version INTEGER; v_pose TEXT;
BEGIN
  IF p_part IS NULL OR p_part NOT IN ('desk', 'avatar') OR (v_value IS NOT NULL AND jsonb_typeof(v_value) <> 'object') THEN
    RAISE EXCEPTION '저장할 내용의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  IF p_part = 'desk' AND v_value IS NOT NULL THEN
    -- 소품 10개, 직접 그린 소품 12장(한 장 1,368자). 낱낱의 모양은 읽는 앱이 다시 본다.
    -- 또렷한 그림(fine)은 있어도 되고 없어도 된다. 있으면 길이가 정해진 글이다: 64점 6,484자 · 128점 22,868자(크기는 길이가 말한다).
    IF octet_length(v_value::TEXT) > 320000 OR jsonb_typeof(v_value->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(v_value->'items') > 10
       OR (v_value ? 'arts' AND jsonb_typeof(v_value->'arts') <> 'array') THEN
      RAISE EXCEPTION '저장할 책상의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
    END IF;
    IF v_value ? 'arts' AND (jsonb_array_length(v_value->'arts') > 12
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_value->'arts') x
         WHERE COALESCE(x->>'id', '') !~ '^drawn-[1-9][0-9]{0,3}$' OR length(COALESCE(x->>'data', '')) <> 1368
           OR (x ? 'fine' AND (jsonb_typeof(x->'fine') IS DISTINCT FROM 'string' OR length(x->>'fine') NOT IN (6484, 22868) OR x->>'fine' !~ '^[A-Za-z0-9+/]+={0,2}$')))) THEN
      RAISE EXCEPTION '저장할 책상의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
    END IF;
    -- 또렷한 그림을 뺀 나머지는 예전 한도 그대로다(또렷한 그림이 없는 책상은 예전과 똑같이 받고 똑같이 거절한다).
    IF octet_length((v_value || CASE WHEN v_value ? 'arts' THEN jsonb_build_object('arts', (SELECT COALESCE(jsonb_agg(x - 'fine'), '[]'::JSONB) FROM jsonb_array_elements(v_value->'arts') x))
       ELSE '{}'::JSONB END)::TEXT) > 24000 THEN
      RAISE EXCEPTION '저장할 책상의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
    END IF;
  ELSIF p_part = 'avatar' AND v_value IS NOT NULL THEN
    -- 서 있는 그림 네 장, 장마다 32 × 48점(6,144바이트 = 8,192자) 정확히.
    FOREACH v_pose IN ARRAY ARRAY['D', 'U', 'L', 'R'] LOOP
      IF length(COALESCE(v_value->>v_pose, '')) <> 8192 OR (v_value->>v_pose) !~ '^[A-Za-z0-9+/]+$' THEN
        RAISE EXCEPTION '저장할 캐릭터의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
      END IF;
    END LOOP;
    v_value := jsonb_build_object('D', v_value->'D', 'U', v_value->'U', 'L', v_value->'L', 'R', v_value->'R');
  END IF;

  -- 줄을 먼저 마련하고(신호 없음) 고친다: 신호는 고칠 때 한 번만 나간다.
  -- (INSERT … ON CONFLICT DO UPDATE 한 문장은 넣기 · 고치기 트리거를 둘 다 부른다.)
  INSERT INTO public.office_people(user_id) VALUES (v_user) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO p FROM public.office_people t WHERE t.user_id = v_user FOR UPDATE;
  IF p_part = 'desk' THEN
    IF p.desk_version > 0 AND p.desk IS NOT DISTINCT FROM v_value THEN RETURN jsonb_build_object('version', p.desk_version); END IF;
    UPDATE public.office_people t SET desk_version = t.desk_version + 1, desk = v_value, updated_at = now() WHERE t.user_id = v_user
      RETURNING t.desk_version INTO v_version;
  ELSE
    IF p.avatar_version > 0 AND p.avatar IS NOT DISTINCT FROM v_value THEN RETURN jsonb_build_object('version', p.avatar_version); END IF;
    UPDATE public.office_people t SET avatar_version = t.avatar_version + 1, avatar = v_value, updated_at = now() WHERE t.user_id = v_user
      RETURNING t.avatar_version INTO v_version;
  END IF;
  RETURN jsonb_build_object('version', v_version);
END $$;

-- 실행 권한: 있던 그대로(CREATE OR REPLACE 로 바뀌지 않지만, 이 파일만 보아도 알 수 있게 다시 적는다).
DO $$ DECLARE role_name TEXT; signature TEXT := 'public.office_session_me_save(TEXT, TEXT, JSONB)'; BEGIN
  EXECUTE 'REVOKE ALL ON FUNCTION ' || signature || ' FROM PUBLIC';
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', signature, role_name);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I', signature, role_name);
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
