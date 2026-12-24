-- 사무실 고양이의 셋째 차례 — 아기 고양이를 만난 때 · 고양이 우편 · 주니어 일기에 쓸 그날의 일 (v1.193.0)
-- 이 파일: DEVLOG/migrations/2026-12-24-office-kitten.sql
--
-- 배경: 아기 고양이 '정대준주니어'가 온다. 어디서 무엇을 하는지는 까만 고양이처럼 PC 마다 똑같이 계산하므로 서버는 여기서도 기억만 맡는다:
--   누가 상자를 열어 아기 고양이를 만났나 · 고양이가 물고 있는 쪽지 · 그날 사무실에서 정말 있었던 일의 수(일기는 앱이 이것만으로 쓴다).
--   설계: docs/superpowers/specs/2026-12-23-office-cat-design.md 의 8.
--
-- 이 파일이 만드는 것:
--   칸 office_cat_bonds.met_at — 이 사람이 상자를 연 때. 아직이면 NULL(앱은 아기 고양이를 보이지 않는다). 한번 적히면 바뀌지 않는다.
--   표 office_cat_mail — 고양이가 맡아 둔 쪽지. 한 사람이 한 번에 한 장. due_at 은 가져다줄 때(맡긴 뒤 10~40분, 서버가 뽑는다).
--   표 office_cat_days — 하루(한국 날짜)의 한 갈래(kind)에 한 줄: 몇 번(n) · 마지막 사람(who) · 무엇(what). 작아서 지우지 않는다.
--     갈래: 서버가 아는 것 pet(쓰다듬기) · call(부르기) · lap(무릎) · gift(선물, what 은 번호) · met(처음 만남) · drop(툭툭 떨어뜨린 수, what 은 물건의 종류, who 는 물건의 주인)
--       · riot(우당탕탕의 수) · spill(우당탕탕으로 떨어뜨린 수) · fix(제자리로 돌린 수) · mail(배달한 수, who 는 받은 사람),
--       앱이 알려 주는 것 kid(아기 고양이 쓰다듬기) · ride(머리 위에 타기) · heli(헬리콥터 — 함께 누른 사람이 가장 많았던 수) · dig(방구 묻기) · rod(낚싯대) · cling(얼굴에 달라붙기) · photo(사진).
--   안쪽 함수 office_cat_note(DATE, JSONB) — 그날의 일에 더한다.
--   래퍼 office_session_cat_mail(TEXT, TEXT, TEXT, TEXT) — 쪽지를 맡긴다(받을 사람 · 글 · 색). 받을 사람이 NULL 이면 내가 맡긴 것을 되돌려 받는다. 답은 {ok, mail}.
--   래퍼 office_session_cat_post(TEXT, TEXT) — 그 사람의 책상으로 갈 때가 된 쪽지를 모두 쪽지 표(office_stickies)로 옮긴다. 여러 PC 가 불러도 한 번만 붙는다. 답은 {n}.
--   래퍼 office_session_cat_diary(TEXT) — 지난 열나흘의 일 {now, since, days: [[날, 갈래, 수, 누구, 무엇], …]}. 일기를 펼칠 때만 부른다.
-- 다시 짓는 것(2026-12-23-office-cat.sql 의 넷 — 인자와 권한은 그대로, 이미 배포된 앱이 읽는 칸도 그대로다. 모르는 칸은 옛 앱이 버린다):
--   office_cat_me — 답에 met(ms, 아직이면 null)을 더한다.
--   office_session_cat_read — 답에 mail([{to, color, due}] — 내가 맡긴 것에는 text · at)을 더한다.
--   office_session_cat_add — 싣는 것에 없어도 되는 met(true — 상자를 열었다) · did({"ride": 1, …} — 위의 '앱이 알려 주는 것')를 더 받고, 한 일을 그날의 일에도 적는다.
--   office_session_cat_mess — 떨어뜨리고 치운 수를 그날의 일에도 적는다.
--
-- 권한(서버가 정한다 — 화면의 감추기는 노출용이다):
--   모두 사무실에 들어올 수 있는 사람(명단 + 주인)만. 명단 밖 · 세션 없음은 office_person 이 내는 42501, 모양이 어긋나거나 규칙에 맞지 않으면 22023. 충돌을 낼 일이 없다.
--   맡긴 쪽지의 글은 맡긴 사람에게만 보인다(도착하면 여느 쪽지와 같다 — 사무실에 들어온 사람은 누구나 읽는다). 남에게는 어느 책상으로 가는 무슨 색 쪽지인지만 보인다.
--   일기에는 '장난 받지 않기'를 켠 사람의 이름을 적지도 보이지도 않는다. 명단에서 빠진 사람도 그렇다.
-- 경계(CLAUDE.md 필수 규칙 7 · 10 · 11): 두 표는 anon/authenticated 직접 권한 없음(RLS 켜고 정책 0개 + 권한 회수). 닿는 길은 세션 토큰 래퍼뿐이다.
--   새 신호는 없다: 쪽지가 도착하면 쪽지 표의 있던 신호가 나가고(실제로 붙었을 때만), 나머지는 보낸 PC 의 실시간 소식 하나와 사무실 · 수첩을 열 때의 읽기로 안다.
--   함수 안의 DELETE · UPDATE 는 모두 WHERE 가 있다(safeupdate).
--   잠금의 차례는 늘 같다: (바닥의 물건 → 오늘의 줄) · (나와의 사이) · (쪽지) 가운데 하나를 쥔 다음에 그날의 일. 그날의 일은 갈래의 가나다차례로만 쥔다. 거꾸로 잡는 함수를 만들지 않는다(교착).
--
-- 여러 번 실행해도 같은 결과다(적힌 줄은 그대로다). 순수한 SQL 한 묶음이다(BEGIN · COMMIT 없음).
-- 실행 순서: 2026-12-16-office-desk-fun.sql(office_stickies) → … → 2026-12-20-office-noprank.sql → 2026-12-23-office-cat.sql → 이 파일.
--   2026-12-23-office-cat.sql 을 다시 실행하면 이 파일도 다시 실행한다(그 파일이 넷을 처음 모습으로 되돌려, 상자를 또 열게 되고 일기가 비며 물고 있던 쪽지가 보이지 않는다).
--   그 앞의 파일들을 다시 실행해도 이 파일은 다시 실행하지 않아도 된다.
-- 서버 글이 먼저, 앱 배포가 나중이다. 이 글이 없는 서버에서 새 앱은 아기 고양이의 상자를 놓지 않고, 우편과 일기는 '아직 쓸 수 없어요'로 보인다(사무실을 닫지는 않는다).
-- 확인: DEVLOG/verification/2026-12-24-office-kitten-smoke.sql · 되돌리기: DEVLOG/verification/2026-12-24-office-kitten-rollback.sql
-- 운영 적용: 2026-12-24, 20261224124807(앱 v1.193.0 보다 먼저). 예행이 통과했고, 적용한 뒤 함수 여덟의 글이 이 파일과 글자까지 같은 것과 확인 글이 다시 통과하는 것을 보았다(적용한 글은 이 머리말만 줄인 것이다).

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- 앞 글이 먼저 있어야 한다.
DO $$ BEGIN
  PERFORM 'public.office_cat_bonds'::regclass, 'public.office_cat_state'::regclass, 'public.office_stickies'::regclass,
          'public.office_cat_number(jsonb,numeric,numeric,boolean)'::regprocedure, 'public.office_cat_warm(double precision,timestamptz,timestamptz)'::regprocedure;
END $$;

-- ── 1) 표 ──────────────────────────────────────────────────────────────────

ALTER TABLE public.office_cat_bonds ADD COLUMN IF NOT EXISTS met_at TIMESTAMPTZ;

-- users FK 는 두지 않는다(있던 표들과 같다). 글과 색의 규칙은 office_stickies 와 같다 — 도착하면 그 표로 옮긴다(번호 id 도 그대로).
CREATE TABLE IF NOT EXISTS public.office_cat_mail (
  from_user TEXT PRIMARY KEY CHECK (length(from_user) BETWEEN 1 AND 200),
  id        UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  to_user   TEXT NOT NULL CHECK (length(to_user) BETWEEN 1 AND 200 AND to_user <> from_user),
  body      TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 80),
  color     TEXT NOT NULL CHECK (color IN ('yellow', 'pink', 'green', 'blue', 'purple')),
  given_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  due_at    TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS public.office_cat_days (
  day  DATE NOT NULL,
  kind TEXT NOT NULL CHECK (kind ~ '^[a-z]{2,12}$'),
  n    INTEGER NOT NULL DEFAULT 0 CHECK (n BETWEEN 0 AND 999),
  who  TEXT CHECK (length(who) BETWEEN 1 AND 200),
  what TEXT CHECK (length(what) BETWEEN 1 AND 24),
  PRIMARY KEY (day, kind)
);

COMMENT ON COLUMN public.office_cat_bonds.met_at IS '상자를 열어 아기 고양이를 만난 때. 아직이면 NULL.';
COMMENT ON TABLE public.office_cat_mail IS '사무실 고양이가 맡아 둔 쪽지. 한 사람에 한 장. 때(due_at)가 되면 office_stickies 로 옮긴다.';
COMMENT ON TABLE public.office_cat_days IS '사무실 고양이의 그날(한국 날짜) 있었던 일의 수. 아기 고양이의 일기를 앱이 이것만으로 쓴다.';

DO $$ DECLARE role_name TEXT; table_name TEXT; BEGIN
  FOREACH table_name IN ARRAY ARRAY['office_cat_mail', 'office_cat_days'] LOOP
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

-- 한 사람의 줄을 앱의 모양(me)으로. 줄이 없으면 모두 0 이고, 줄을 만들지 않는다. met 은 아기 고양이를 만난 때(ms).
CREATE OR REPLACE FUNCTION public.office_cat_me(p_user_id TEXT)
RETURNS JSONB LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'points', COALESCE(b.points, 0),
    'warm', COALESCE(public.office_cat_warm(b.warm, b.warm_at, now()), 0),
    'today', CASE WHEN b.day >= (now() AT TIME ZONE 'Asia/Seoul')::DATE THEN to_jsonb(b.today) ELSE '[0, 0, 0, 0]'::JSONB END,
    'gifts', COALESCE(to_jsonb(b.gifts), '[0, 0, 0, 0, 0, 0, 0, 0]'::JSONB),
    'met', floor(extract(epoch FROM b.met_at) * 1000)::BIGINT)
  FROM (SELECT 1) one LEFT JOIN public.office_cat_bonds b ON b.user_id = p_user_id
$$;

-- 그날의 일에 더한다. p_rows: [{"kind": "ride", "n": 1, "who": "…", "what": "…"}, …] — 갈래는 한 번씩만 싣고, n 이 0 인 것은 적지 않는다.
-- 장난 받지 않기를 켠 사람의 이름은 적지 않는다. 헬리콥터(heli)는 더하지 않고 가장 큰 수를 남긴다(같이 누른 사람마다 알려 온다).
CREATE OR REPLACE FUNCTION public.office_cat_note(p_day DATE, p_rows JSONB)
RETURNS VOID LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  INSERT INTO public.office_cat_days(day, kind, n, who, what)
    SELECT p_day, e.v->>'kind', LEAST((e.v->>'n')::INTEGER, 999),
      CASE WHEN NOT EXISTS (SELECT 1 FROM public.office_people p WHERE p.user_id = e.v->>'who' AND p.noprank) THEN e.v->>'who' END, e.v->>'what'
    FROM jsonb_array_elements(p_rows) e(v) WHERE (e.v->>'n')::INTEGER > 0
    ORDER BY e.v->>'kind'
  ON CONFLICT (day, kind) DO UPDATE SET
    n = CASE WHEN EXCLUDED.kind = 'heli' THEN GREATEST(office_cat_days.n, EXCLUDED.n) ELSE LEAST(office_cat_days.n + EXCLUDED.n, 999) END,
    who = COALESCE(EXCLUDED.who, office_cat_days.who), what = COALESCE(EXCLUDED.what, office_cat_days.what)
$$;

-- ── 3) 읽기 ────────────────────────────────────────────────────────────────

-- 정은 모두 지금까지 줄어든 값이다. best 와 top 은 지금 사무실에 들어올 수 있는 사람들 가운데에서 고른다(명단에서 빠진 사람은 세지 않는다).
-- mail 은 고양이가 물고 있는 쪽지(가져다줄 차례대로). 누가 맡겼는지는 싣지 않고, 글과 맡긴 때는 내 것에만 싣는다.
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
    'tune', COALESCE(to_jsonb(s.tune), '[3, 3, 3, 2]'::JSONB),
    'mail', COALESCE((SELECT jsonb_agg(jsonb_build_object('to', m.to_user, 'color', m.color, 'due', floor(extract(epoch FROM m.due_at) * 1000)::BIGINT)
        || CASE WHEN m.from_user = v_user THEN jsonb_build_object('text', m.body, 'at', floor(extract(epoch FROM m.given_at) * 1000)::BIGINT) ELSE '{}'::JSONB END ORDER BY m.due_at, m.id)
      FROM public.office_cat_mail m WHERE m.from_user = v_user OR public.office_can_enter(m.to_user)), '[]'::JSONB));
END $$;

-- 일기에 쓸 지난 열나흘의 일. since 는 처음 적힌 날(아직 아무 일도 없었으면 null). 이름은 지금 들어올 수 있고 장난 받지 않기를 켜지 않은 사람의 것만.
CREATE OR REPLACE FUNCTION public.office_session_cat_diary(p_session_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.office_person(p_session_token, false);
  RETURN jsonb_build_object(
    'now', floor(extract(epoch FROM clock_timestamp()) * 1000)::BIGINT,
    'since', (SELECT to_char(min(d.day), 'YYYY-MM-DD') FROM public.office_cat_days d),
    'days', COALESCE((SELECT jsonb_agg(jsonb_build_array(to_char(d.day, 'YYYY-MM-DD'), d.kind, d.n,
        CASE WHEN public.office_can_enter(d.who) AND NOT EXISTS (SELECT 1 FROM public.office_people p WHERE p.user_id = d.who AND p.noprank) THEN d.who END, d.what) ORDER BY d.day, d.kind)
      FROM public.office_cat_days d WHERE d.day > (now() AT TIME ZONE 'Asia/Seoul')::DATE - 14), '[]'::JSONB));
END $$;

-- ── 4) 내가 한 일 더하기 ───────────────────────────────────────────────────

-- p_done: {"pet": 2, "call": 0, "lap": 1, "got": [3], "met": true, "did": {"ride": 1, "heli": 3}} — 지난번에 알린 뒤로 한 일의 수. got 은 받은 선물의 번호(0~7)들이다.
--   met(상자를 열었다)과 did(점수가 없는 일 — 일기에만 적는다)는 없어도 된다.
CREATE OR REPLACE FUNCTION public.office_session_cat_add(p_session_token TEXT, p_done JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user TEXT := public.office_person(p_session_token, false);
  -- 한 번의 점수 · 하루에 세는 횟수(차례는 today 와 같다: 쓰다듬기 · 부르기 · 선물 · 무릎) · 하루에 오르는 점수. 앱의 OFFICE_CAT_POINTS 와 같다(테스트가 견준다).
  v_each CONSTANT INTEGER[] := ARRAY[1, 1, 2, 2]; v_most CONSTANT INTEGER[] := ARRAY[5, 2, 1, 1]; v_cap CONSTANT INTEGER := 10;
  -- 앱이 알려 주는 일의 이름. 앱의 OFFICE_CAT_DID 와 같다(테스트가 견준다).
  v_names CONSTANT TEXT[] := ARRAY['kid', 'ride', 'heli', 'dig', 'rod', 'cling', 'photo'];
  b public.office_cat_bonds; v_now TIMESTAMPTZ := clock_timestamp(); v_today DATE; v_did JSONB; v_met BOOLEAN; v_notes JSONB;
  v_add INTEGER[]; v_was INTEGER[]; v_new INTEGER[]; v_from INTEGER := 0; v_to INTEGER := 0; v_more INTEGER; v_gift INTEGER;
BEGIN
  IF (CASE WHEN jsonb_typeof(p_done) = 'object' AND jsonb_typeof(p_done->'got') = 'array' THEN
    public.office_cat_number(p_done->'pet', 0, 100, true) AND public.office_cat_number(p_done->'call', 0, 100, true) AND public.office_cat_number(p_done->'lap', 0, 100, true)
    AND jsonb_array_length(p_done->'got') <= 8
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_done->'got') e(v) WHERE NOT public.office_cat_number(e.v, 0, 7, true))
    AND COALESCE(jsonb_typeof(p_done->'met') = 'boolean', true)
    AND (CASE WHEN p_done->'did' IS NULL THEN true WHEN jsonb_typeof(p_done->'did') = 'object' THEN
      NOT EXISTS (SELECT 1 FROM jsonb_each(p_done->'did') e(k, v) WHERE e.k <> ALL (v_names) OR NOT public.office_cat_number(e.v, 1, 100, true)) ELSE false END) END) IS NOT TRUE THEN
    RAISE EXCEPTION '고양이에게 한 일의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  v_add := ARRAY[(p_done->>'pet')::NUMERIC::INTEGER, (p_done->>'call')::NUMERIC::INTEGER, jsonb_array_length(p_done->'got'), (p_done->>'lap')::NUMERIC::INTEGER];
  v_met := COALESCE((p_done->>'met')::BOOLEAN, false); v_did := COALESCE(p_done->'did', '{}'::JSONB);
  -- 한 일이 없으면 줄을 만들지 않는다.
  IF v_add = ARRAY[0, 0, 0, 0] AND NOT v_met AND v_did = '{}'::JSONB THEN RETURN public.office_cat_me(v_user); END IF;

  IF v_add <> ARRAY[0, 0, 0, 0] OR v_met THEN
    -- 줄을 먼저 마련하고 쥔다: 같은 사람의 두 PC 가 함께 보내도 한 번씩 더해진다. 시각은 쥔 뒤에 읽는다(기다리는 사이 날이 바뀔 수 있다).
    INSERT INTO public.office_cat_bonds(user_id, day) VALUES (v_user, (now() AT TIME ZONE 'Asia/Seoul')::DATE) ON CONFLICT (user_id) DO NOTHING;
    SELECT * INTO b FROM public.office_cat_bonds t WHERE t.user_id = v_user FOR UPDATE;
    v_now := clock_timestamp();
  END IF;
  v_today := (v_now AT TIME ZONE 'Asia/Seoul')::DATE;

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
  -- 만난 때는 처음 한 번만 적는다(두 PC 에서 상자를 열어도 앞의 것이 남는다).
  v_met := v_met AND b.met_at IS NULL;
  IF v_met THEN UPDATE public.office_cat_bonds t SET met_at = v_now, updated_at = v_now WHERE t.user_id = v_user; END IF;

  -- 그날의 일. 점수와 달리 쓰다듬기 · 부르기 · 무릎은 한 만큼 모두 센다. 선물은 오늘의 하나만.
  v_notes := jsonb_build_array(
    jsonb_build_object('kind', 'pet', 'n', v_add[1], 'who', v_user), jsonb_build_object('kind', 'call', 'n', v_add[2], 'who', v_user), jsonb_build_object('kind', 'lap', 'n', v_add[4], 'who', v_user),
    jsonb_build_object('kind', 'gift', 'n', COALESCE(sign(v_gift), 0)::INTEGER, 'who', v_user, 'what', (v_gift - 1)::TEXT), jsonb_build_object('kind', 'met', 'n', v_met::INTEGER, 'who', v_user))
    || COALESCE((SELECT jsonb_agg(jsonb_build_object('kind', e.k, 'n', (e.v #>> '{}')::NUMERIC::INTEGER, 'who', v_user)) FROM jsonb_each(v_did) e(k, v)), '[]'::JSONB);
  PERFORM public.office_cat_note(v_today, v_notes);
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
  s public.office_cat_state; v_now TIMESTAMPTZ; v_today DATE; r JSONB; n INTEGER := 0; v_fixed INTEGER := 0; v_last JSONB;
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
      IF FOUND THEN n := n + 1; v_fixed := v_fixed + 1; END IF;
    ELSE
      -- 이미 나와 있는 것은 옮기지 않는다(사람이 던져 둔 것일 수 있다).
      INSERT INTO public.office_loose(owner_id, kind, x, z, at_x, at_z, day, moved_by)
        SELECT r->>'o', r->>'k', (r->>'x')::NUMERIC, (r->>'z')::NUMERIC, round((r->>'ax')::NUMERIC, 2), round((r->>'az')::NUMERIC, 2), v_today, v_user
        WHERE (SELECT count(*) FROM public.office_loose l WHERE l.day = v_today) < v_floor
          AND NOT EXISTS (SELECT 1 FROM public.office_people p WHERE p.user_id = r->>'o' AND p.noprank)
        ON CONFLICT (owner_id, kind, x, z) DO NOTHING;
      IF FOUND THEN n := n + 1; v_last := r; END IF;
    END IF;
  END LOOP;
  -- 그날의 일: 우당탕탕은 친 수와 떨어뜨린 수, 툭툭은 떨어뜨린 수와 마지막 물건. 치운 사람은 부른 사람이다.
  PERFORM public.office_cat_note(v_today, jsonb_build_array(
    jsonb_build_object('kind', 'drop', 'n', CASE WHEN p_index IS NULL THEN n - v_fixed ELSE 0 END, 'who', v_last->>'o', 'what', v_last->>'k'),
    jsonb_build_object('kind', 'fix', 'n', v_fixed, 'who', v_user),
    jsonb_build_object('kind', 'riot', 'n', (p_index IS NOT NULL)::INTEGER), jsonb_build_object('kind', 'spill', 'n', COALESCE(p_count, 0))));
  RETURN jsonb_build_object('ok', true, 'n', n);
END $$;

-- ── 6) 고양이 우편 ─────────────────────────────────────────────────────────

-- 쪽지를 맡긴다. 글과 색 · 책상마다의 장수(모두 여섯, 한 사람이 둘)는 쪽지 붙이기(office_session_sticky_add)와 같은 규칙이고, 고양이가 물고 있는 것도 함께 센다.
-- p_to 가 NULL 이면 내가 맡긴 것을 되돌려 받는다(없으면 아무 일도 없다 — 벌써 도착했을 수 있다).
CREATE OR REPLACE FUNCTION public.office_session_cat_mail(p_session_token TEXT, p_to TEXT, p_body TEXT, p_color TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user TEXT := public.office_person(p_session_token, false);
  -- 빈칸 한 칸으로 줄이는 글자들: 쪽지 붙이기가 적은 것과 같은 글자들을 번호로 적는다(테스트가 글자마다 견준다).
  v_blank CONSTANT TEXT := '[' || chr(1) || '-' || chr(32) || chr(127) || '-' || chr(160) || chr(5760) || chr(8192) || '-' || chr(8204) || chr(8206) || chr(8207)
    || chr(8232) || '-' || chr(8239) || chr(8287) || '-' || chr(8297) || chr(12288) || chr(65279) || ']+';
  v_body TEXT; v_now TIMESTAMPTZ; v_all INTEGER; v_mine INTEGER; m public.office_cat_mail;
BEGIN
  IF p_to IS NULL THEN
    DELETE FROM public.office_cat_mail x WHERE x.from_user = v_user;
    RETURN jsonb_build_object('ok', true, 'mail', NULL);
  END IF;
  IF p_to = v_user THEN RAISE EXCEPTION '내 책상으로는 보낼 수 없어요.' USING ERRCODE = '22023'; END IF;
  IF NOT public.office_can_enter(p_to) THEN RAISE EXCEPTION '사무실에 들어올 수 있는 사람에게만 보낼 수 있어요.' USING ERRCODE = '22023'; END IF;
  v_body := btrim(regexp_replace(COALESCE(p_body, ''), v_blank, ' ', 'g'));
  IF length(v_body) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION '쪽지는 80자까지 쓸 수 있어요.' USING ERRCODE = '22023'; END IF;
  IF p_color IS NULL OR p_color NOT IN ('yellow', 'pink', 'green', 'blue', 'purple') THEN RAISE EXCEPTION '쪽지의 색이 올바르지 않아요.' USING ERRCODE = '22023'; END IF;

  -- 쪽지 붙이기와 같은 잠금: 붙이는 사람과 맡기는 사람이 겹쳐도 장수를 넘지 않는다.
  PERFORM pg_advisory_xact_lock(hashtext('public.office_stickies'));
  v_now := clock_timestamp();
  IF EXISTS (SELECT 1 FROM public.office_cat_mail x WHERE x.from_user = v_user) THEN
    RAISE EXCEPTION '한 번에 한 장만 맡길 수 있어요. 앞의 쪽지가 도착한 다음에 맡겨 주세요.' USING ERRCODE = '22023';
  END IF;
  SELECT count(*), count(*) FILTER (WHERE x.by_user = v_user) INTO v_all, v_mine FROM (
    SELECT s.created_by AS by_user FROM public.office_stickies s WHERE s.desk_user = p_to UNION ALL SELECT c.from_user FROM public.office_cat_mail c WHERE c.to_user = p_to) x;
  IF v_all >= 6 THEN RAISE EXCEPTION '이 책상에는 쪽지를 6장까지 붙일 수 있어요.' USING ERRCODE = '22023'; END IF;
  IF v_mine >= 2 THEN RAISE EXCEPTION '한 책상에는 2장까지 붙일 수 있어요. 앞의 것을 떼고 맡겨 주세요.' USING ERRCODE = '22023'; END IF;
  -- 세수하고 자느라 한참 늦는다: 10~40분.
  INSERT INTO public.office_cat_mail(from_user, to_user, body, color, given_at, due_at)
    VALUES (v_user, p_to, v_body, p_color, v_now, v_now + make_interval(secs => 600 + floor(random() * 1801))) RETURNING * INTO m;
  RETURN jsonb_build_object('ok', true, 'mail', jsonb_build_object('to', m.to_user, 'color', m.color, 'text', m.body,
    'at', floor(extract(epoch FROM m.given_at) * 1000)::BIGINT, 'due', floor(extract(epoch FROM m.due_at) * 1000)::BIGINT));
END $$;

-- 그 사람의 책상으로 갈 때가 된 쪽지를 붙인다. 때는 1분까지 이르게 받아 준다(PC 마다의 시계). 옮길 것이 없으면 아무것도 적지 않고 신호도 나가지 않는다.
-- 그사이 책상이 찼어도 붙인다: 화면에는 가장 새 여섯 장이 보이고, 떼면 가려진 것이 나온다.
CREATE OR REPLACE FUNCTION public.office_session_cat_post(p_session_token TEXT, p_to TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_now TIMESTAMPTZ; n INTEGER := 0;
BEGIN
  PERFORM public.office_person(p_session_token, false);
  IF p_to IS NULL OR NOT public.office_can_enter(p_to) THEN RAISE EXCEPTION '사무실에 들어올 수 있는 사람에게만 보낼 수 있어요.' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('public.office_stickies'));
  v_now := clock_timestamp();
  IF EXISTS (SELECT 1 FROM public.office_cat_mail x WHERE x.to_user = p_to AND x.due_at <= v_now + interval '1 minute') THEN
    WITH came AS (DELETE FROM public.office_cat_mail x WHERE x.to_user = p_to AND x.due_at <= v_now + interval '1 minute' RETURNING x.id, x.to_user, x.body, x.color, x.from_user, x.due_at)
    INSERT INTO public.office_stickies(id, desk_user, body, color, created_by, created_at)
      SELECT came.id, came.to_user, came.body, came.color, came.from_user, v_now FROM came ORDER BY came.due_at, came.id ON CONFLICT (id) DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    PERFORM public.office_cat_note((v_now AT TIME ZONE 'Asia/Seoul')::DATE, jsonb_build_array(jsonb_build_object('kind', 'mail', 'n', n, 'who', p_to)));
  END IF;
  RETURN jsonb_build_object('n', n);
END $$;

COMMENT ON FUNCTION public.office_session_cat_mail(TEXT, TEXT, TEXT, TEXT) IS '세션 토큰으로 호출자를 확정한 뒤 고양이에게 쪽지 한 장을 맡기거나 되돌려 받는 공개 래퍼.';
COMMENT ON FUNCTION public.office_session_cat_post(TEXT, TEXT) IS '세션 토큰으로 호출자를 확정한 뒤 때가 된 쪽지를 그 책상에 붙이는 공개 래퍼. 여러 번 불러도 한 번만 붙는다.';
COMMENT ON FUNCTION public.office_session_cat_diary(TEXT) IS '세션 토큰으로 호출자를 확정한 뒤 아기 고양이의 일기에 쓸 지난 열나흘의 일을 읽는 공개 래퍼. 표를 고치지 않는다.';

-- ── 7) 실행 권한: 래퍼만 연다. 안쪽 함수는 아무에게도 주지 않는다. ───────────

DO $$ DECLARE role_name TEXT; signature TEXT; BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.office_cat_me(TEXT)', 'public.office_cat_note(DATE, JSONB)',
    'public.office_session_cat_read(TEXT)', 'public.office_session_cat_diary(TEXT)', 'public.office_session_cat_add(TEXT, JSONB)', 'public.office_session_cat_mess(TEXT, JSONB, INTEGER, INTEGER)',
    'public.office_session_cat_mail(TEXT, TEXT, TEXT, TEXT)', 'public.office_session_cat_post(TEXT, TEXT)'] LOOP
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
