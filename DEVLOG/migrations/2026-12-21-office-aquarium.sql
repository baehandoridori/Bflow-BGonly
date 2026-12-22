-- 사무실 공동 수조 하나. 2026-12-14-office-together.sql 뒤에 적용한다.
-- 개인 연습은 이 표를 쓰지 않는다. 기존 실험용 표가 있다면 다른 종류의 행은 읽거나 바꾸지 않는다.
-- DEVLOG/verification/2026-12-21-office-aquarium-smoke.sql 은 끝에서 되돌린다.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

CREATE TABLE IF NOT EXISTS public.office_habitats (
  kind TEXT PRIMARY KEY CHECK (kind = 'aquarium'),
  revision BIGINT NOT NULL CHECK (revision BETWEEN 1 AND 9007199254740991),
  -- 클라이언트가 직렬화한 JSON 그대로 보관한다. 새 그림의 서명이 빠진 경우만 서버가 보완해 다시 직렬화한다.
  snapshot TEXT NOT NULL CHECK (octet_length(snapshot) < 262144),
  saved_at BIGINT NOT NULL,
  editor TEXT NOT NULL
);
ALTER TABLE public.office_habitats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.office_habitats FROM PUBLIC, anon, authenticated;

-- 없는 값과 숫자처럼 보이는 문자열도 거른다. 이 함수는 외부에서 직접 부르지 않는다.
CREATE OR REPLACE FUNCTION public.office_aquarium_number(v JSONB, lo NUMERIC, hi NUMERIC, whole BOOLEAN DEFAULT false)
RETURNS BOOLEAN LANGUAGE SQL IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE WHEN jsonb_typeof(v) = 'number' THEN
    (v #>> '{}')::NUMERIC BETWEEN lo AND hi AND (NOT whole OR trunc((v #>> '{}')::NUMERIC) = (v #>> '{}')::NUMERIC)
  ELSE false END
$$;
REVOKE ALL ON FUNCTION public.office_aquarium_number(JSONB,NUMERIC,NUMERIC,BOOLEAN) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.office_session_habitat_read(p_session_token TEXT, p_kind TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE h public.office_habitats;
BEGIN
  PERFORM public.office_person(p_session_token, false);
  IF p_kind IS DISTINCT FROM 'aquarium' THEN
    RAISE EXCEPTION '이 수조를 열 수 없어요.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO h FROM public.office_habitats WHERE kind = p_kind;
  RETURN jsonb_build_object(
    'kind', p_kind, 'revision', COALESCE(h.revision, 0), 'snapshot', h.snapshot,
    'savedAt', COALESCE(h.saved_at, 0), 'editor', COALESCE(h.editor, ''),
    'now', greatest(h.saved_at, floor(extract(epoch FROM clock_timestamp()) * 1000)::BIGINT)
  );
END $$;

CREATE OR REPLACE FUNCTION public.office_session_habitat_save(p_session_token TEXT, p_kind TEXT, p_expected BIGINT, p_snapshot TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user TEXT := public.office_person(p_session_token, false);
  doc JSONB;
  h public.office_habitats;
  v_name TEXT;
  v_at BIGINT;
  v_artist TEXT;
  v_whitespace CONSTANT TEXT := U&' \00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\202F\205F\3000\FEFF';
  s JSONB;
  f JSONB;
  v_fish JSONB;
  v_ticks NUMERIC;
  v_serial NUMERIC;
  v_limit CONSTANT NUMERIC := 9007199254740991;
  v_entry RECORD;
  v_signed BOOLEAN := false;
BEGIN
  IF p_kind IS DISTINCT FROM 'aquarium' OR p_expected IS NULL
     OR p_expected NOT BETWEEN 0 AND 9007199254740990 OR p_snapshot IS NULL OR octet_length(p_snapshot) >= 262144 THEN
    RAISE EXCEPTION '수조의 저장 형식이나 크기를 확인해 주세요.' USING ERRCODE = '22023';
  END IF;
  BEGIN
    doc := p_snapshot::JSONB;
  EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
    RAISE EXCEPTION '수조의 저장 형식을 확인해 주세요.' USING ERRCODE = '22023';
  END;
  IF doc->'version' IS DISTINCT FROM '1'::JSONB OR doc->'kind' IS DISTINCT FROM to_jsonb(p_kind)
     OR jsonb_typeof(doc->'state') IS DISTINCT FROM 'object' OR NOT public.office_aquarium_number(doc->'tick', 0, 1000000000000, true)
     OR jsonb_path_exists(doc, 'strict $.**{33}') THEN
    RAISE EXCEPTION '수조의 저장 형식을 확인해 주세요.' USING ERRCODE = '22023';
  END IF;

  -- 빈 자리에서 시작하는 두 사람도 한 명만 성공해야 한다. 빈 행까지 같은 잠금으로 보호한다.
  PERFORM pg_advisory_xact_lock(hashtext('public.office_habitats'), hashtext(p_kind));
  SELECT * INTO h FROM public.office_habitats WHERE kind = p_kind FOR UPDATE;
  IF p_expected <> COALESCE(h.revision, 0) THEN
    RAISE EXCEPTION '다른 사람이 먼저 수조를 바꿨어요.' USING ERRCODE = 'PT409';
  END IF;

  SELECT u.name INTO v_name FROM public.users u WHERE u.id = v_user;
  -- aquarium/model.ts의 valid와 같은 범위. 한 사람의 잘못된 저장이 모두의 입장을 막으면 안 된다.
  s := doc->'state';
  v_fish := s->'fish';
  IF NOT public.office_aquarium_number(s->'seed', 0, 4294967295, true)
     OR NOT public.office_aquarium_number(s->'care', 0, 449, true)
     OR (s ? 'clearedKelp' AND NOT public.office_aquarium_number(s->'clearedKelp', 0, 63, true))
     OR EXISTS (SELECT FROM unnest(ARRAY['ticks','serial','adopted','pearls']) k
                WHERE NOT public.office_aquarium_number(s->k, 0, v_limit, true))
     OR NOT public.office_aquarium_number(s->'water', 0, 100)
     OR NOT public.office_aquarium_number(s->'oxygen', 0, 100)
     OR EXISTS (SELECT FROM unnest(ARRAY['pump','filter','lamp']) k WHERE jsonb_typeof(s->k) IS DISTINCT FROM 'boolean')
     OR EXISTS (SELECT FROM unnest(ARRAY['fish','food','decor','waves']) k WHERE jsonb_typeof(s->k) IS DISTINCT FROM 'array') THEN
    RAISE EXCEPTION '수조의 상태를 확인해 주세요.' USING ERRCODE = '22023';
  END IF;
  v_ticks := (s->>'ticks')::NUMERIC;
  v_serial := (s->>'serial')::NUMERIC;
  IF jsonb_array_length(v_fish) NOT BETWEEN 1 AND 40
     OR jsonb_array_length(v_fish) <> (SELECT count(DISTINCT fish->'id') FROM jsonb_array_elements(v_fish) fish)
     OR jsonb_array_length(s->'food') > 30 OR jsonb_array_length(s->'decor') > 12 OR jsonb_array_length(s->'waves') > 12 THEN
    RAISE EXCEPTION '수조의 물고기와 장식 개수를 확인해 주세요.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements((s->'food') || (s->'waves')) p
      WHERE NOT public.office_aquarium_number(p->'x', 0, 1) OR NOT public.office_aquarium_number(p->'y', 0, 1)
         OR NOT public.office_aquarium_number(p->'born', 0, v_ticks, true))
     OR EXISTS (SELECT FROM jsonb_array_elements(s->'waves') p
      WHERE COALESCE(p->>'kind','') NOT IN ('ring','meal','water','birth')
         OR (p ? 'grew' AND NOT public.office_aquarium_number(p->'grew', 0, v_serial, true)))
     OR EXISTS (SELECT FROM jsonb_array_elements(s->'decor') o
      WHERE NOT public.office_aquarium_number(o->'x', 0, 1)
         OR COALESCE(o->>'kind','') NOT IN ('lamp','plant','kelp','arch','terrace','coral','vent','study')
         OR (o ? 'row' AND NOT public.office_aquarium_number(o->'row', 0, 2, true))
         OR (o ? 'level' AND (o->>'kind' <> 'terrace' OR NOT public.office_aquarium_number(o->'level', 1, 3, true)))) THEN
    RAISE EXCEPTION '수조의 먹이, 물결 또는 장식을 확인해 주세요.' USING ERRCODE = '22023';
  END IF;
  -- model.artistName과 같은 순서로 제어문자 제거, 공백 정리, 100자 제한을 적용한다.
  v_artist := regexp_replace(v_name COLLATE "C", U&'[\0001-\001F\007F-\009F\2028-\202E\2066-\2069]', '', 'g');
  v_artist := NULLIF(rtrim(left(btrim(v_artist, v_whitespace), 100), v_whitespace), '');
  -- 앞선 저장 번호의 같은 ID와 비교한다. 이름·위치 변경과 방생은 허용하고 옛 그림의 계정은 추정하지 않는다.
  FOR v_entry IN
    SELECT n.value AS fish, n.ordinality - 1 AS idx, o.value AS previous
      FROM jsonb_array_elements(v_fish) WITH ORDINALITY n
      LEFT JOIN jsonb_array_elements(h.snapshot::JSONB #> '{state,fish}') o ON o.value->'id' = n.value->'id'
  LOOP
    f := v_entry.fish;
    IF NOT public.office_aquarium_number(f->'id', 1, v_serial, true)
       OR NOT public.office_aquarium_number(f->'kind', 0, 27, true)
       OR NOT public.office_aquarium_number(f->'age', 0, 1200, true)
       OR NOT public.office_aquarium_number(f->'bite', 0, 9, true)
       OR NOT public.office_aquarium_number(f->'until', 0, v_limit, true)
       OR NOT public.office_aquarium_number(f->'full', 0, 100)
       OR EXISTS (SELECT FROM unnest(ARRAY['x','y','targetX','targetY']) k WHERE NOT public.office_aquarium_number(f->k, 0, 1))
       OR EXISTS (SELECT FROM unnest(ARRAY['vx','vy','face']) k WHERE NOT public.office_aquarium_number(f->k, -1, 1))
       OR (f ? 'name' AND (jsonb_typeof(f->'name') <> 'string' OR length(f->>'name') NOT BETWEEN 1 AND 12
          OR btrim(f->>'name', v_whitespace) <> f->>'name'
          OR (f->>'name') COLLATE "C" ~ U&'[\0001-\001F\007F-\009F\2028-\202E\2066-\2069]'))
       OR (f ?| ARRAY['artist','artistId'] AND NOT (f ? 'art')) THEN
      RAISE EXCEPTION '물고기 종류, 위치와 이름을 확인해 주세요.' USING ERRCODE = '22023';
    END IF;
    -- 24×16 도트. 색이 칠해진 곳에만 눈, 꼬리, 지느러미를 붙일 수 있다.
    IF f ? 'art' THEN
      IF f->'kind' <> '1'::JSONB OR jsonb_typeof(f->'art') <> 'object'
         OR jsonb_typeof(f #> '{art,pixels}') IS DISTINCT FROM 'string'
         OR jsonb_typeof(f #> '{art,parts}') IS DISTINCT FROM 'string'
         OR (f->'art') - 'pixels' - 'parts' <> '{}'::JSONB
         OR length(f #>> '{art,pixels}') <> 384 OR length(f #>> '{art,parts}') <> 384
         OR (f #>> '{art,pixels}') COLLATE "C" ~ '[^.A-X]' OR (f #>> '{art,parts}') ~ '[^.ETF]'
         OR (f #>> '{art,pixels}') = repeat('.',384)
         OR EXISTS (SELECT FROM generate_series(1,384) i
             WHERE substr(f #>> '{art,pixels}',i,1) = '.' AND substr(f #>> '{art,parts}',i,1) <> '.') THEN
        RAISE EXCEPTION '물고기의 그림과 움직이는 부분을 확인해 주세요.' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF v_entry.previous IS NOT NULL THEN
      IF f->'art' IS DISTINCT FROM v_entry.previous->'art'
         OR f->'artist' IS DISTINCT FROM v_entry.previous->'artist'
         OR f->'artistId' IS DISTINCT FROM v_entry.previous->'artistId' THEN
        RAISE EXCEPTION '기존 물고기의 그림과 서명은 바꿀 수 없어요.' USING ERRCODE = '22023';
      END IF;
    ELSIF f ? 'art' THEN
      -- 새 그림만 세션에 묶는다. 작가의 이름이 바뀌거나 동명이인이 있어도 같은 계정을 가리킨다.
      IF length(v_user) NOT BETWEEN 1 AND 200 OR btrim(v_user, v_whitespace) <> v_user
         OR v_user COLLATE "C" ~ U&'[\0001-\001F\007F-\009F\2028-\202E\2066-\2069]'
         OR (f ? 'artistId' AND f->'artistId' IS DISTINCT FROM to_jsonb(v_user)) THEN
        RAISE EXCEPTION '그린 사람의 계정이 다릅니다.' USING ERRCODE = '22023';
      END IF;
      IF NOT (f ? 'artistId') THEN
        doc := jsonb_set(doc, ARRAY['state','fish',v_entry.idx::TEXT,'artistId'], to_jsonb(v_user));
        v_signed := true;
      END IF;
      IF f ? 'artist' THEN
        IF f->'artist' IS DISTINCT FROM to_jsonb(v_artist) THEN
          RAISE EXCEPTION '그린 사람은 현재 계정의 이름과 같아야 해요.' USING ERRCODE = '22023';
        END IF;
      ELSIF v_artist IS NOT NULL THEN
        doc := jsonb_set(doc, ARRAY['state','fish',v_entry.idx::TEXT,'artist'], to_jsonb(v_artist));
        v_signed := true;
      END IF;
    END IF;
  END LOOP;
  IF v_signed THEN
    p_snapshot := doc::TEXT;
    IF octet_length(p_snapshot) >= 262144 THEN
      RAISE EXCEPTION '서명을 포함한 수조의 저장 크기를 확인해 주세요.' USING ERRCODE = '22023';
    END IF;
  END IF;
  v_at := greatest(h.saved_at, floor(extract(epoch FROM clock_timestamp()) * 1000)::BIGINT);
  IF h.kind IS NULL THEN
    INSERT INTO public.office_habitats(kind, revision, snapshot, saved_at, editor)
      VALUES(p_kind, 1, p_snapshot, v_at, v_name);
  ELSE
    UPDATE public.office_habitats
       SET revision = h.revision + 1, snapshot = p_snapshot, saved_at = v_at, editor = v_name
     WHERE kind = p_kind;
  END IF;
  RETURN public.office_session_habitat_read(p_session_token, p_kind);
END $$;

-- 기존 사무실 신호를 쓴다. 공개 채널에는 표 이름과 작업 종류만 가며 수조·그림·사람 정보는 싣지 않는다.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'office_habitats_notify' AND tgrelid = 'public.office_habitats'::regclass) THEN
    CREATE TRIGGER office_habitats_notify AFTER INSERT OR UPDATE OR DELETE ON public.office_habitats
      FOR EACH STATEMENT EXECUTE FUNCTION public.office_notify_change('office-habitat-changed', 'all');
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.office_session_habitat_read(TEXT,TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.office_session_habitat_save(TEXT,TEXT,BIGINT,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.office_session_habitat_read(TEXT,TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.office_session_habitat_save(TEXT,TEXT,BIGINT,TEXT) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
