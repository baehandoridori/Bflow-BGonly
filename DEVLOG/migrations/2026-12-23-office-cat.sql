-- 사무실 고양이의 기억 — 사람마다의 사이, 오늘의 우당탕탕, 조절판을 적는 서버 글 (v1.186.0)
-- 이 파일: DEVLOG/migrations/2026-12-23-office-cat.sql
--
-- 배경: 사무실의 고양이는 날짜와 시각으로 PC 마다 똑같이 계산해서 움직인다. 서버는 고양이가 어디서 무엇을 하는지 모르고, 기억만 맡는다:
--   사람마다 고양이와 얼마나 친한가 · 오늘의 큰 사고(우당탕탕)를 몇 번째까지 쳤나 · 사무실 주인이 정한 빈도(조절판).
--   고양이가 떨어뜨린 책상 물건은 새 표를 만들지 않고 사람이 던진 물건과 같은 표(office_loose)에 적는다 — 그래서 옛 앱도 다음 맞추기 때
--   바닥에 있는 것으로 보고, 누르면 바로 제자리로, 두어도 다음 날이면 제자리다. 설계: docs/superpowers/specs/2026-12-23-office-cat-design.md 의 6.6 · 6.7.
--
-- 이 파일이 만드는 것:
--   표 office_cat_bonds — 한 사람에 한 줄(고양이에게 처음 무엇인가 한 때 생긴다). points 는 줄지 않는 점수, warm 은 이레에 절반으로 줄어드는 '요즘 정'
--     (적은 때 warm_at 의 값이다. 지금 값은 읽을 때 셈한다), today 는 그날(day, 한국 날짜)에 센 횟수 넷(쓰다듬기 · 부르기 · 선물 · 무릎), gifts 는 선물 여덟 가지의 수.
--   표 office_cat_state — 늘 한 줄. used 는 오늘(day) 몇 번째 마음까지 썼나, used_at 은 마지막에 친 때, spilled 는 오늘 우당탕탕으로 떨어뜨린 수, tune 은 조절판의 네 숫자.
--     날이 바뀌면 처음 치는 쪽이 day 를 고치며 셋을 되돌린다(tune 은 그대로). 그 전에 읽으면 0 · null · 0 으로 답한다 — 읽기는 표를 고치지 않는다.
--   안쪽 함수 office_cat_number · office_cat_warm · office_cat_me
--   래퍼 office_session_cat_read(TEXT) — {now, me: {points, warm, today, gifts}, best, top: [{id, warm} 셋까지], used, usedAt, spilled, tune}. now · usedAt 은 ms.
--   래퍼 office_session_cat_add(TEXT, JSONB) — 내가 한 일의 수({pet, call, lap, got: [선물 번호…]})를 더하고 내 줄(me)을 답한다. 하루 한도는 서버가 자른다
--     (쓰다듬기 1점씩 5번 · 부르기 1점씩 2번 · 선물 2점 1번 · 무릎 2점 1번, 모두 합쳐 하루 10점 — 넘은 몫은 조용히 버린다).
--   래퍼 office_session_cat_mess(TEXT, JSONB, INTEGER, INTEGER) — 고양이가 떨어뜨리거나 제자리로 돌린 책상 물건({o, k, x, z, ax?, az?} 열둘까지)을 적는다. 답은 {ok, n}.
--     번호와 개수가 있으면 우당탕탕이다: 번호마다 한 번 · 25분에 한 번만 내준다(아니면 아무것도 적지 않고 ok 가 false).
--   래퍼 office_session_cat_tune(TEXT, JSONB) — 조절판. 답은 {ok, tune}.
-- 있던 표 · 함수 · 정책 · 트리거 · publication 은 하나도 고치지 않는다(office_loose 에는 줄을 적기만 하고, office_session_sync 도 다시 짓지 않는다).
--
-- 권한(서버가 정한다 — 화면의 감추기는 노출용이다):
--   읽기 · 더하기 · 어지르기는 사무실에 들어올 수 있는 사람(명단 + 주인), 조절판은 주인만. 명단 밖 · 세션 없음 · 주인 아님은 office_person 이 내는 42501 이다.
--   '더하기'는 늘 자기 줄이다(누구인지는 세션이 정한다 — 앱은 말하지 않는다). 모양이 어긋난 것은 22023. 충돌을 낼 일이 없다(늘 지금 값에 더한다).
--   남의 정은 '요즘 제일 좋아하는 사람 셋'과 가장 큰 값만 보인다. 점수 · 오늘 한 일 · 선물은 자기 것만 보인다.
-- 경계(CLAUDE.md 필수 규칙 7 · 10 · 11): 두 표는 anon/authenticated 직접 권한 없음(RLS 켜고 정책 0개 + 권한 회수). 닿는 길은 세션 토큰 래퍼 넷뿐이다.
--   신호(트리거)도 publication 도 없다 — 떨어뜨린 것은 보낸 PC 가 실시간 소식 하나로 알리고, 기억은 사무실 · 수첩을 열 때 읽는다(남의 PC 를 깨우지 않는다).
--   함수 안의 DELETE · UPDATE 는 모두 WHERE 가 있다(safeupdate).
--   잠금의 차례는 늘 같다: 바닥의 물건(office_session_loose_set 과 같은 잠금) → office_cat_state 의 줄. 거꾸로 잡는 함수를 만들지 않는다(교착).
--
-- 여러 번 실행해도 같은 결과다(적힌 줄은 그대로다). 순수한 SQL 한 묶음이다(BEGIN · COMMIT 없음).
-- 실행 순서: 2026-12-14-office-together.sql(office_person · office_can_enter) → 2026-12-16-office-desk-fun.sql(office_loose) → … →
--   2026-12-20-office-noprank.sql(office_people.noprank) → 이 파일. 앞 파일들을 다시 실행해도 이 파일은 다시 실행하지 않아도 된다(이 표 둘과 함수를 건드리지 않는다).
-- 서버 글이 먼저, 앱 배포가 나중이 좋다. 이 글이 없는 서버에서 새 앱의 고양이는 기억 없이 산다(not-ready — 사무실을 닫지는 않는다).
-- 확인: DEVLOG/verification/2026-12-23-office-cat-smoke.sql · 되돌리기: DEVLOG/verification/2026-12-23-office-cat-rollback.sql
-- 운영 적용: 2026-12-23, 20261223140556(앱 v1.186.0 보다 먼저). 예행이 통과했고, 적용한 뒤 함수 일곱의 글이 이 파일과 글자까지 같은 것을 확인했다(적용한 글은 이 머리말만 줄인 것이다).

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- ── 1) 표 ──────────────────────────────────────────────────────────────────

-- users FK 는 두지 않는다(있던 표들과 같다).
CREATE TABLE IF NOT EXISTS public.office_cat_bonds (
  user_id    TEXT PRIMARY KEY CHECK (length(user_id) BETWEEN 1 AND 200),
  points     INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  warm       DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (warm >= 0 AND warm < 1000000),
  warm_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  day        DATE NOT NULL,
  today      INTEGER[] NOT NULL DEFAULT '{0,0,0,0}' CHECK (cardinality(today) = 4 AND 0 <= ALL (today)),
  gifts      INTEGER[] NOT NULL DEFAULT '{0,0,0,0,0,0,0,0}' CHECK (cardinality(gifts) = 8 AND 0 <= ALL (gifts)),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.office_cat_state (
  id         SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  day        DATE NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Seoul')::DATE,
  used       INTEGER NOT NULL DEFAULT 0 CHECK (used BETWEEN 0 AND 99),
  used_at    TIMESTAMPTZ,
  spilled    INTEGER NOT NULL DEFAULT 0 CHECK (spilled >= 0),
  tune       INTEGER[] NOT NULL DEFAULT '{3,3,3,2}' CHECK (cardinality(tune) = 4 AND 0 <= ALL (tune) AND 4 >= ALL (tune)),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO public.office_cat_state(id) VALUES (1) ON CONFLICT (id) DO NOTHING;

COMMENT ON TABLE public.office_cat_bonds IS '사무실 고양이와 사람마다의 사이(점수 · 요즘 정 · 오늘 한 일 · 선물). 자기 것만 세션 토큰 래퍼로 더한다.';
COMMENT ON COLUMN public.office_cat_bonds.warm IS 'warm_at 때의 요즘 정. 이레에 절반으로 준다 — 지금 값은 office_cat_warm 으로 셈한다.';
COMMENT ON COLUMN public.office_cat_bonds.today IS 'day(한국 날짜)에 센 횟수: 쓰다듬기 · 부르기 · 선물 · 무릎. day 가 지났으면 0 으로 읽는다.';
COMMENT ON TABLE public.office_cat_state IS '사무실 고양이의 오늘(우당탕탕의 차례와 수)과 조절판. 늘 한 줄이다. day 가 지났으면 used · used_at · spilled 는 비운 것으로 읽는다.';
COMMENT ON COLUMN public.office_cat_state.tune IS '조절판의 네 숫자(0 드물게 ~ 4 정신없게): 툭툭 · 우당탕탕 · 수족관 앞 · 테라스. 주인만 바꾼다.';

DO $$ DECLARE role_name TEXT; table_name TEXT; BEGIN
  FOREACH table_name IN ARRAY ARRAY['office_cat_bonds', 'office_cat_state'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC', table_name);
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I', table_name, role_name);
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- ── 2) 안쪽 함수 (밖에서 직접 부르지 못한다) ───────────────────────────────

-- 앱이 보낸 값이 그 범위의 숫자인가. 없는 값과 숫자처럼 보이는 글자는 아니다.
CREATE OR REPLACE FUNCTION public.office_cat_number(p_value JSONB, p_low NUMERIC, p_high NUMERIC, p_whole BOOLEAN)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN jsonb_typeof(p_value) = 'number' THEN
    (p_value #>> '{}')::NUMERIC BETWEEN p_low AND p_high AND (NOT p_whole OR trunc((p_value #>> '{}')::NUMERIC) = (p_value #>> '{}')::NUMERIC)
  ELSE false END
$$;

-- p_at 때의 정 p_warm 이 p_now 에는 얼마인가: 이레(604,800초)에 절반. 백 주가 넘으면 거기서 멈춘다(아주 작은 수가 오류가 되지 않게 — 이미 0 이나 같다).
CREATE OR REPLACE FUNCTION public.office_cat_warm(p_warm DOUBLE PRECISION, p_at TIMESTAMPTZ, p_now TIMESTAMPTZ)
RETURNS DOUBLE PRECISION LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT p_warm * power(0.5::DOUBLE PRECISION, LEAST(GREATEST(extract(epoch FROM p_now - p_at)::DOUBLE PRECISION, 0), 60480000) / 604800)
$$;

-- 한 사람의 줄을 앱의 모양(me)으로. 줄이 없으면 모두 0 이고, 줄을 만들지 않는다.
CREATE OR REPLACE FUNCTION public.office_cat_me(p_user_id TEXT)
RETURNS JSONB LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'points', COALESCE(b.points, 0),
    'warm', COALESCE(public.office_cat_warm(b.warm, b.warm_at, now()), 0),
    'today', CASE WHEN b.day >= (now() AT TIME ZONE 'Asia/Seoul')::DATE THEN to_jsonb(b.today) ELSE '[0, 0, 0, 0]'::JSONB END,
    'gifts', COALESCE(to_jsonb(b.gifts), '[0, 0, 0, 0, 0, 0, 0, 0]'::JSONB))
  FROM (SELECT 1) one LEFT JOIN public.office_cat_bonds b ON b.user_id = p_user_id
$$;

-- ── 3) 읽기 ────────────────────────────────────────────────────────────────

-- 정은 모두 지금까지 줄어든 값이다. best 와 top 은 지금 사무실에 들어올 수 있는 사람들 가운데에서 고른다(명단에서 빠진 사람은 세지 않는다).
CREATE OR REPLACE FUNCTION public.office_session_cat_read(p_session_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); s public.office_cat_state; v_best DOUBLE PRECISION; v_top JSONB;
BEGIN
  SELECT * INTO s FROM public.office_cat_state WHERE id = 1;
  -- 날이 바뀐 뒤 아직 아무도 치지 않았으면 오늘은 0 번이다.
  IF (s.day >= (now() AT TIME ZONE 'Asia/Seoul')::DATE) IS NOT TRUE THEN
    s.used := 0; s.used_at := NULL; s.spilled := 0;
  END IF;
  WITH near AS (
    SELECT b.user_id, public.office_cat_warm(b.warm, b.warm_at, now()) AS warm FROM public.office_cat_bonds b WHERE public.office_can_enter(b.user_id)
  ), three AS (
    SELECT near.user_id, near.warm FROM near WHERE near.warm >= 0.05 ORDER BY near.warm DESC, near.user_id LIMIT 3
  )
  SELECT (SELECT max(near.warm) FROM near), (SELECT jsonb_agg(jsonb_build_object('id', three.user_id, 'warm', three.warm) ORDER BY three.warm DESC, three.user_id) FROM three)
    INTO v_best, v_top;
  RETURN jsonb_build_object(
    'now', floor(extract(epoch FROM clock_timestamp()) * 1000)::BIGINT,
    'me', public.office_cat_me(v_user),
    'best', COALESCE(v_best, 0), 'top', COALESCE(v_top, '[]'::JSONB),
    'used', s.used, 'usedAt', floor(extract(epoch FROM s.used_at) * 1000)::BIGINT, 'spilled', s.spilled,
    'tune', COALESCE(to_jsonb(s.tune), '[3, 3, 3, 2]'::JSONB));
END $$;

-- ── 4) 내가 한 일 더하기 ───────────────────────────────────────────────────

-- p_done: {"pet": 2, "call": 0, "lap": 1, "got": [3]} — 지난번에 알린 뒤로 한 일의 수. got 은 받은 선물의 번호(0~7)들이다.
CREATE OR REPLACE FUNCTION public.office_session_cat_add(p_session_token TEXT, p_done JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user TEXT := public.office_person(p_session_token, false);
  -- 한 번의 점수 · 하루에 세는 횟수(차례는 today 와 같다: 쓰다듬기 · 부르기 · 선물 · 무릎) · 하루에 오르는 점수. 앱의 OFFICE_CAT_POINTS 와 같다(테스트가 견준다).
  v_each CONSTANT INTEGER[] := ARRAY[1, 1, 2, 2]; v_most CONSTANT INTEGER[] := ARRAY[5, 2, 1, 1]; v_cap CONSTANT INTEGER := 10;
  b public.office_cat_bonds; v_now TIMESTAMPTZ; v_today DATE;
  v_add INTEGER[]; v_was INTEGER[]; v_new INTEGER[]; v_from INTEGER := 0; v_to INTEGER := 0; v_more INTEGER; v_gift INTEGER;
BEGIN
  IF (CASE WHEN jsonb_typeof(p_done) = 'object' AND jsonb_typeof(p_done->'got') = 'array' THEN
    public.office_cat_number(p_done->'pet', 0, 100, true) AND public.office_cat_number(p_done->'call', 0, 100, true) AND public.office_cat_number(p_done->'lap', 0, 100, true)
    AND jsonb_array_length(p_done->'got') <= 8
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_done->'got') e(v) WHERE NOT public.office_cat_number(e.v, 0, 7, true)) END) IS NOT TRUE THEN
    RAISE EXCEPTION '고양이에게 한 일의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  v_add := ARRAY[(p_done->>'pet')::NUMERIC::INTEGER, (p_done->>'call')::NUMERIC::INTEGER, jsonb_array_length(p_done->'got'), (p_done->>'lap')::NUMERIC::INTEGER];
  -- 한 일이 없으면 줄을 만들지 않는다.
  IF v_add = ARRAY[0, 0, 0, 0] THEN RETURN public.office_cat_me(v_user); END IF;

  -- 줄을 먼저 마련하고 쥔다: 같은 사람의 두 PC 가 함께 보내도 한 번씩 더해진다. 시각은 쥔 뒤에 읽는다(기다리는 사이 날이 바뀔 수 있다).
  INSERT INTO public.office_cat_bonds(user_id, day) VALUES (v_user, (now() AT TIME ZONE 'Asia/Seoul')::DATE) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO b FROM public.office_cat_bonds t WHERE t.user_id = v_user FOR UPDATE;
  v_now := clock_timestamp(); v_today := (v_now AT TIME ZONE 'Asia/Seoul')::DATE;

  v_was := CASE WHEN b.day >= v_today THEN b.today ELSE ARRAY[0, 0, 0, 0] END;
  v_new := v_was;
  FOR i IN 1..4 LOOP
    v_new[i] := LEAST(v_most[i], v_was[i] + v_add[i]);
    v_from := v_from + v_each[i] * v_was[i]; v_to := v_to + v_each[i] * v_new[i];
  END LOOP;
  -- 모두 한도에 닿아 있으면 고칠 것이 없다.
  IF v_new <> v_was THEN
    v_more := LEAST(v_cap, v_to) - LEAST(v_cap, v_from);
    -- 선물의 수도 하루에 하나만 는다: 오늘 처음 센 선물의 첫 번호.
    IF v_new[3] > v_was[3] THEN
      v_gift := (p_done#>>'{got,0}')::NUMERIC::INTEGER + 1;
      b.gifts[v_gift] := b.gifts[v_gift] + 1;
    END IF;
    UPDATE public.office_cat_bonds t
       SET points = b.points + v_more, warm = public.office_cat_warm(b.warm, b.warm_at, v_now) + v_more, warm_at = v_now,
           day = v_today, today = v_new, gifts = b.gifts, updated_at = v_now
     WHERE t.user_id = v_user;
  END IF;
  RETURN public.office_cat_me(v_user);
END $$;

-- ── 5) 어지르기와 제자리로 ─────────────────────────────────────────────────

-- p_rows: [{"o": 주인, "k": 종류, "x": 0, "z": 0, "ax": 3.5, "az": 4.25}, …] — 이름(주인 · 종류 · 책상에 적힌 칸)과 바닥의 자리는 office_session_loose_set 과 같다.
--   바닥의 자리가 없으면 제자리로 돌린다. 빈 목록도 된다(우당탕탕이 잡동사니만 날릴 때).
-- p_index · p_count: 우당탕탕일 때만. 오늘 몇 번째 마음인가(1~99)와 떨어뜨리는 수(0~12).
-- 규칙에 맞지 않는 줄(명단 밖의 주인 · 장난 받지 않기를 켠 주인 · 이미 바닥에 나와 있는 물건 · 바닥이 찬 뒤의 것)은 그 줄만 건너뛴다. n 은 실제로 적거나 지운 줄 수다.
CREATE OR REPLACE FUNCTION public.office_session_cat_mess(p_session_token TEXT, p_rows JSONB, p_index INTEGER DEFAULT NULL, p_count INTEGER DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user TEXT := public.office_person(p_session_token, false);
  -- 한 번에 적는 줄과, 바닥에 이만큼 나와 있으면 더 떨어뜨리지 않는 수. 앱의 OFFICE_CAT_MESS 와 같다(테스트가 견준다).
  -- 사람이 던지는 것까지의 한도 마흔(office_session_loose_set)은 이보다 커서 저절로 지켜진다 — 나머지는 사람이 던질 몫이다.
  v_rows CONSTANT INTEGER := 12; v_floor CONSTANT INTEGER := 28;
  s public.office_cat_state; v_now TIMESTAMPTZ; v_today DATE; r JSONB; n INTEGER := 0;
BEGIN
  -- 모양이 어긋난 줄이 하나라도 있으면 통째로 거절한다(앱이 잘못 보낸 것이다).
  IF (p_index IS NULL) <> (p_count IS NULL) OR p_index NOT BETWEEN 1 AND 99 OR p_count NOT BETWEEN 0 AND v_rows
    OR (CASE WHEN jsonb_typeof(p_rows) = 'array' THEN jsonb_array_length(p_rows) <= v_rows AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_rows) e(v) WHERE (CASE WHEN jsonb_typeof(e.v) = 'object' THEN
        jsonb_typeof(e.v->'o') = 'string' AND length(e.v->>'o') BETWEEN 1 AND 200 AND jsonb_typeof(e.v->'k') = 'string' AND (e.v->>'k') ~ '^[a-z][a-z0-9-]{0,23}$'
        AND public.office_cat_number(e.v->'x', -64, 64, true) AND public.office_cat_number(e.v->'z', -64, 64, true)
        AND ((e.v->>'ax' IS NULL AND e.v->>'az' IS NULL)
          OR (public.office_cat_number(e.v->'ax', -1088, 1088, false) AND public.office_cat_number(e.v->'az', -1088, 1088, false))) END) IS NOT TRUE) END) IS NOT TRUE THEN
    RAISE EXCEPTION '고양이가 어지른 것의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;

  -- 잠금은 여기서 한 번, 늘 이 차례로 잡는다: 바닥의 물건 → 오늘의 줄. 시각은 쥔 뒤에 읽는다(기다리는 사이 남이 쳤거나 날이 바뀔 수 있다).
  PERFORM pg_advisory_xact_lock(hashtext('public.office_loose'));
  IF p_index IS NOT NULL THEN
    INSERT INTO public.office_cat_state(id) VALUES (1) ON CONFLICT (id) DO NOTHING;
    SELECT * INTO s FROM public.office_cat_state WHERE id = 1 FOR UPDATE;
  END IF;
  v_now := clock_timestamp(); v_today := (v_now AT TIME ZONE 'Asia/Seoul')::DATE;
  IF p_index IS NOT NULL THEN
    IF s.day < v_today THEN s.used := 0; s.used_at := NULL; s.spilled := 0; END IF;
    -- 남이 먼저 쳤거나 25분이 안 됐다. 아무것도 적지 않는다.
    IF p_index <= s.used OR s.used_at > v_now - interval '25 minutes' THEN RETURN jsonb_build_object('ok', false, 'n', 0); END IF;
    UPDATE public.office_cat_state SET day = v_today, used = p_index, used_at = v_now, spilled = s.spilled + p_count, updated_at = v_now WHERE id = 1;
  END IF;

  -- 어제까지의 것은 모두 제자리로 돌아갔다.
  DELETE FROM public.office_loose l WHERE l.day < v_today;
  FOR r IN SELECT e.v FROM jsonb_array_elements(p_rows) WITH ORDINALITY e(v, i) ORDER BY e.i LOOP
    CONTINUE WHEN NOT public.office_can_enter(r->>'o');
    IF r->>'ax' IS NULL THEN
      DELETE FROM public.office_loose l WHERE l.owner_id = r->>'o' AND l.kind = r->>'k' AND l.x = (r->>'x')::NUMERIC AND l.z = (r->>'z')::NUMERIC;
    ELSE
      -- 이미 나와 있는 것은 옮기지 않는다(사람이 던져 둔 것일 수 있다).
      INSERT INTO public.office_loose(owner_id, kind, x, z, at_x, at_z, day, moved_by)
        SELECT r->>'o', r->>'k', (r->>'x')::NUMERIC, (r->>'z')::NUMERIC, round((r->>'ax')::NUMERIC, 2), round((r->>'az')::NUMERIC, 2), v_today, v_user
        WHERE (SELECT count(*) FROM public.office_loose l WHERE l.day = v_today) < v_floor
          AND NOT EXISTS (SELECT 1 FROM public.office_people p WHERE p.user_id = r->>'o' AND p.noprank)
        ON CONFLICT (owner_id, kind, x, z) DO NOTHING;
    END IF;
    IF FOUND THEN n := n + 1; END IF;
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'n', n);
END $$;

-- ── 6) 조절판 ──────────────────────────────────────────────────────────────

-- p_tune: [3, 3, 3, 2] — 툭툭 · 우당탕탕 · 수족관 앞 · 테라스(0~4). 오늘의 수(day · used · used_at · spilled)는 건드리지 않는다.
CREATE OR REPLACE FUNCTION public.office_session_cat_tune(p_session_token TEXT, p_tune JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_tune INTEGER[];
BEGIN
  PERFORM public.office_person(p_session_token, true);
  IF (CASE WHEN jsonb_typeof(p_tune) = 'array' THEN jsonb_array_length(p_tune) = 4
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_tune) e(v) WHERE NOT public.office_cat_number(e.v, 0, 4, true)) END) IS NOT TRUE THEN
    RAISE EXCEPTION '고양이의 빈도는 다섯 단계 가운데에서 골라 주세요.' USING ERRCODE = '22023';
  END IF;
  v_tune := ARRAY(SELECT (e.v #>> '{}')::NUMERIC::INTEGER FROM jsonb_array_elements(p_tune) WITH ORDINALITY e(v, i) ORDER BY e.i);
  INSERT INTO public.office_cat_state(id, tune) VALUES (1, v_tune) ON CONFLICT (id) DO UPDATE SET tune = EXCLUDED.tune, updated_at = now();
  RETURN jsonb_build_object('ok', true, 'tune', to_jsonb(v_tune));
END $$;

COMMENT ON FUNCTION public.office_session_cat_read(TEXT) IS '세션 토큰으로 호출자를 확정한 뒤 고양이의 기억을 읽는 공개 래퍼. 표를 고치지 않는다.';
COMMENT ON FUNCTION public.office_session_cat_add(TEXT, JSONB) IS '세션 토큰으로 호출자를 확정한 뒤 자기가 고양이에게 한 일만 더하는 공개 래퍼. 하루 한도는 여기서 자른다.';
COMMENT ON FUNCTION public.office_session_cat_mess(TEXT, JSONB, INTEGER, INTEGER) IS '세션 토큰으로 호출자를 확정한 뒤 고양이가 떨어뜨리거나 제자리로 돌린 책상 물건을 office_loose 에 적는 공개 래퍼. 번호가 있으면 우당탕탕이다.';
COMMENT ON FUNCTION public.office_session_cat_tune(TEXT, JSONB) IS '세션 토큰으로 호출자를 확정한 뒤 사무실의 주인만 조절판을 바꾸는 공개 래퍼.';

-- ── 7) 실행 권한: 래퍼만 연다. 안쪽 함수는 아무에게도 주지 않는다. ───────────

DO $$ DECLARE role_name TEXT; signature TEXT; BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.office_cat_number(JSONB, NUMERIC, NUMERIC, BOOLEAN)', 'public.office_cat_warm(DOUBLE PRECISION, TIMESTAMPTZ, TIMESTAMPTZ)', 'public.office_cat_me(TEXT)',
    'public.office_session_cat_read(TEXT)', 'public.office_session_cat_add(TEXT, JSONB)', 'public.office_session_cat_mess(TEXT, JSONB, INTEGER, INTEGER)',
    'public.office_session_cat_tune(TEXT, JSONB)'] LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || signature || ' FROM PUBLIC';
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', signature, role_name);
        IF signature LIKE 'public.office_session_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I', signature, role_name); END IF;
      END IF;
    END LOOP;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
