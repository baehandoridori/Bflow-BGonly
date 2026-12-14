-- 사무실 2단계 '같이 있기' 첫 시험 묶음의 서버 글 (v1.159.0)
-- 이 파일: DEVLOG/migrations/2026-12-14-office-together.sql
--
-- 배경:
--   사무실(v1.154.0~)은 배치 · 그림 · 내 책상을 이 PC 의 파일에만 두었다. 한솔이 고른 몇 사람이 같은 사무실을 같이 보고,
--   걷고, 자기 책상을 꾸미고, 짧게 채팅할 수 있게 서버에 자리를 만든다.
-- 권한(모두 서버가 정한다 — 화면의 감추기는 노출용이다):
--   주인(한솔) 한 사람: 보이는 사람 고르기 · 켜고 끄기 · 배치와 그림 저장(자리의 주인은 배치 안의 의자에 적힌다).
--   명단의 사람: 읽기, 자기 책상과 자기 캐릭터 저장, 채팅. 첫 배치가 올라온 뒤부터다(빈 사무실을 보지 않게).
--   그 밖의 사람: '볼 수 있나'를 물으면 아니라는 답만 받는다. 나머지는 모두 거절(42501).
--   주인은 users.role 이 아니라 계정 id 상수(office_owner_id)로 정한다: 관리자는 여럿이고 관리자끼리 서로 만들 수 있어
--   '관리자면 된다'로는 한 사람으로 좁힐 수 없다. 상수는 src/features/playground/featureFlag.ts 의
--   PLAYGROUND_HANSOL_USER_ID 와 같아야 한다(테스트가 견준다).
-- 경계(CLAUDE.md 필수 규칙 7 · 10 · 11):
--   표는 anon/authenticated 직접 권한 없음(RLS 켜고 정책 0개 + 권한 회수). 앱이 닿는 길은 office_session_* 래퍼 여덟뿐이며
--   래퍼는 세션 토큰으로 호출자를 정한다(누구라고 주장하는 인자를 받지 않는다). users 는 id · name 만 읽는다. users FK 는 두지 않는다.
--   '다른 곳에서 먼저 바뀜'은 PT409 로 낸다. publication 에 넣지 않는다 — 트리거가 내용 없는 신호만 보낸다.
-- 신호(내용은 {table, op} 뿐):
--   'office-access-changed' → 채널 bflow-realtime (모든 앱이 이미 듣는 채널). 명단 · 켜고 끄기 · 첫 배치가 올라온 때. 한 달에 몇 번이다.
--   'office-scene-changed' · 'office-chat-changed' → 채널 bflow-office-<방 이름> (사무실을 보고 있는 앱만 붙어 있다 — 안 보는 사람에게는 0건).
--   방 이름은 office_settings.room 의 무작위 글자다. 들어올 수 있는 사람에게만 알려 주고, 누군가를 명단에서 빼면 새로 바꾼다.
--
-- 이 파일이 만드는 것(전부 새것이다. 이미 있는 표 · 함수 · 정책 · 트리거 · publication 은 하나도 고치거나 지우지 않는다 — office_notes 도 그대로):
--   표 6     office_viewers · office_settings · office_layout · office_arts · office_people · office_chat
--   안쪽 함수 6 (누구에게도 EXECUTE 를 주지 않는다)
--            office_owner_id() · office_can_enter(TEXT) · office_access_of(TEXT) · office_person(TEXT, BOOLEAN) · office_chat_page(BIGINT) · office_notify_change()
--   래퍼 8   office_session_access(TEXT)
--            office_session_viewer_set(TEXT, TEXT, BOOLEAN)
--            office_session_live_set(TEXT, BOOLEAN)
--            office_session_sync(TEXT, JSONB)
--            office_session_scene_save(TEXT, INTEGER, UUID, UUID[], INTEGER, JSONB, JSONB, TEXT[])
--            office_session_me_save(TEXT, TEXT, JSONB)
--            office_session_chat_send(TEXT, UUID, TEXT)
--            office_session_chat_read(TEXT, BIGINT)
--   트리거 6 office_viewers_notify · office_settings_notify · office_layout_first_notify · office_layout_notify · office_people_notify · office_chat_notify
--
-- 여러 번 실행해도 같은 결과다: 표는 IF NOT EXISTS, 함수는 위 이름들만 CREATE OR REPLACE, 트리거와 설정 한 줄은 없을 때만 만든다.
-- 순서: 서버 글이 먼저, 앱 배포가 나중이다. 서버 글만 있고 새 앱이 없으면 아무 일도 일어나지 않는다.
-- 확인: DEVLOG/verification/2026-12-14-office-together-smoke.sql
-- 되돌리기: DEVLOG/verification/2026-12-14-office-together-rollback.sql (이 폴더에 두지 않는다 — 폴더를 차례로 돌리는 사람이 지워 버리지 않게).
--
-- 앱을 다시 배포하지 않고 끄는 법(대시보드의 SQL 편집기에서 한 줄):
--   UPDATE public.office_settings SET live = false WHERE id = 1;      -- 걷기 · 채팅이 꺼진다(배치와 책상은 그대로 보인다)
--   DELETE FROM public.office_viewers;                                -- 한솔만 보인다(방 이름도 새로 바뀐다)

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

-- ── 1) 표 ──────────────────────────────────────────────────────────────────

-- 사무실이 보이는 사람(한솔은 늘 보이므로 적지 않는다). users 에서 사라진 사람의 줄은 아무 권한도 주지 않는다(office_can_enter).
CREATE TABLE IF NOT EXISTS public.office_viewers (
  user_id    TEXT PRIMARY KEY CHECK (length(user_id) BETWEEN 1 AND 200),
  granted_by TEXT NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 설정 한 줄. live 를 끄면 걷기 · 채팅 · 실시간 채널이 모두 꺼진다. room 은 그 채널 이름의 뒷부분이다.
CREATE TABLE IF NOT EXISTS public.office_settings (
  id         SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  live       BOOLEAN NOT NULL DEFAULT true,
  room       TEXT NOT NULL DEFAULT replace(gen_random_uuid()::TEXT, '-', '') CHECK (room ~ '^[0-9a-f]{32}$'),
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 함께 보는 배치 한 벌. version 은 배치나 그림이 바뀔 때마다 하나씩 오른다(저장의 견주기에 쓴다).
-- request_id 는 마지막으로 받아들인 저장 요청의 번호다: 답을 못 받은 앱이 '그때 저장된 것이 내 것인지' 알 수 있다.
-- format 은 저장한 앱이 아는 배치의 칸의 세대다: 더 낮은 세대의 앱은 덮어쓰지 못한다(모르는 칸을 지우지 않게).
CREATE TABLE IF NOT EXISTS public.office_layout (
  id         SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  version    INTEGER NOT NULL CHECK (version >= 1),
  request_id UUID NOT NULL,
  format     INTEGER NOT NULL CHECK (format >= 1),
  layout     JSONB NOT NULL CHECK (jsonb_typeof(layout) = 'object'),
  updated_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 배치가 쓰는 직접 그린 그림(가구 · 바닥). 한 장이 한 줄. version 은 마지막으로 바뀐 때의 배치 version 이다
-- (지웠다가 같은 이름으로 다시 만들어도 늘 커진다 — 받아 둔 옛 그림을 새 그림으로 잘못 알지 않게).
CREATE TABLE IF NOT EXISTS public.office_arts (
  id         TEXT PRIMARY KEY CHECK (id ~ '^art-[sf][12][12]-[1-9][0-9]{0,5}$'),
  version    INTEGER NOT NULL CHECK (version >= 1),
  data       TEXT NOT NULL CHECK (length(data) BETWEEN 5464 AND 21848),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 사람마다 한 줄: 자기 책상 위(소품 · 모니터 수 · 직접 그린 소품)와 자기 캐릭터. 둘의 version 은 따로 오른다.
CREATE TABLE IF NOT EXISTS public.office_people (
  user_id        TEXT PRIMARY KEY CHECK (length(user_id) BETWEEN 1 AND 200),
  desk_version   INTEGER NOT NULL DEFAULT 0 CHECK (desk_version >= 0),
  desk           JSONB,
  avatar_version INTEGER NOT NULL DEFAULT 0 CHECK (avatar_version >= 0),
  avatar         JSONB,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 오늘의 채팅. 어제까지의 줄은 다음에 누가 읽을 때 지워지고, 같이 있기를 끄면 모두 지워진다.
CREATE TABLE IF NOT EXISTS public.office_chat (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  client_id  UUID NOT NULL UNIQUE,
  user_id    TEXT NOT NULL,
  user_name  TEXT NOT NULL,
  body       TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.office_viewers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.office_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.office_layout ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.office_arts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.office_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.office_chat ENABLE ROW LEVEL SECURITY;

DO $$ DECLARE role_name TEXT; table_name TEXT; BEGIN
  FOREACH table_name IN ARRAY ARRAY['office_viewers','office_settings','office_layout','office_arts','office_people','office_chat'] LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC', table_name);
    FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I', table_name, role_name);
      END IF;
    END LOOP;
  END LOOP;
  -- 번호 매기는 것도 닫는다(기본 권한이 anon 에게 자동으로 준다).
  EXECUTE 'REVOKE ALL PRIVILEGES ON SEQUENCE public.office_chat_id_seq FROM PUBLIC';
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE public.office_chat_id_seq FROM %I', role_name);
    END IF;
  END LOOP;
END $$;

-- ── 2) 안쪽 함수 (누구에게도 EXECUTE 를 주지 않는다 — 래퍼 안에서만 부른다) ──────────

-- 사무실의 주인. featureFlag.ts 의 PLAYGROUND_HANSOL_USER_ID 와 같은 값이다.
CREATE OR REPLACE FUNCTION public.office_owner_id()
RETURNS TEXT LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT 'fcc4b438-2696-4e88-a03f-d6f34e73e08f'::TEXT
$$;

-- 들어올 수 있는 사람인지: 지금 있는 사용자이고, 주인이거나(늘), 명단에 있다(첫 배치가 올라온 뒤부터).
CREATE OR REPLACE FUNCTION public.office_can_enter(p_user_id TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_user_id AND (u.id = public.office_owner_id()
    OR (EXISTS (SELECT 1 FROM public.office_viewers v WHERE v.user_id = u.id) AND EXISTS (SELECT 1 FROM public.office_layout))))
$$;

-- 그 사람에게 줄 출입의 답. 못 들어오면 {"allowed": false} 뿐이다(명단도 방 이름도 알려 주지 않는다).
CREATE OR REPLACE FUNCTION public.office_access_of(p_user_id TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE l public.office_layout; s public.office_settings;
BEGIN
  IF NOT public.office_can_enter(p_user_id) THEN RETURN jsonb_build_object('allowed', false); END IF;
  SELECT * INTO l FROM public.office_layout WHERE id = 1;
  SELECT * INTO s FROM public.office_settings WHERE id = 1;
  RETURN jsonb_build_object(
    'allowed', true, 'owner', p_user_id = public.office_owner_id(), 'live', COALESCE(s.live, false), 'room', COALESCE(s.room, ''),
    'version', COALESCE(l.version, 0), 'savedAt', l.updated_at,
    'people', (SELECT COALESCE(jsonb_agg(u.id ORDER BY u.id), '[]'::JSONB) FROM public.users u
      WHERE u.id = public.office_owner_id() OR EXISTS (SELECT 1 FROM public.office_viewers v WHERE v.user_id = u.id)));
END $$;

-- 세션의 사람. 들어올 수 없으면(또는 주인만 하는 일에 주인이 아니면) 42501. app_session_user_id 가 마지막 쓴 때를 고치므로 STABLE 이 아니다.
CREATE OR REPLACE FUNCTION public.office_person(p_session_token TEXT, p_owner_only BOOLEAN)
RETURNS TEXT LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.app_session_user_id(p_session_token);
BEGIN
  IF v_user IS NULL OR NOT public.office_can_enter(v_user) THEN
    RAISE EXCEPTION '지금은 사무실을 볼 수 없어요.' USING ERRCODE = '42501';
  END IF;
  IF p_owner_only AND v_user <> public.office_owner_id() THEN
    RAISE EXCEPTION '사무실의 주인만 할 수 있어요.' USING ERRCODE = '42501';
  END IF;
  RETURN v_user;
END $$;

-- 오늘(서울) 채팅 가운데 p_after 번 뒤의 것. 처음이면 0 — 가장 새 것 200줄까지. 어제까지의 줄은 여기서 지운다
-- (신호 트리거는 넣을 때만 서므로 지우기가 다시 읽기를 부르지 않는다).
CREATE OR REPLACE FUNCTION public.office_chat_page(p_after BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM public.office_chat WHERE created_at < date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul';
  RETURN jsonb_build_object(
    'day', to_char(now() AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD'),
    'lines', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'clientId', t.client_id, 'userId', t.user_id, 'name', t.user_name, 'body', t.body, 'at', t.created_at) ORDER BY t.id), '[]'::JSONB)
      FROM (SELECT * FROM public.office_chat c WHERE c.id > COALESCE(p_after, 0) ORDER BY c.id DESC LIMIT 200) t));
END $$;

-- 내용 없는 신호 하나. 트리거의 인자: 신호 이름, 보낼 곳('all' = 모든 앱이 듣는 채널, 'room' = 사무실 채널). 신호가 실패해도 저장은 되돌리지 않는다.
-- 명단에서 누가 빠지면(대시보드에서 손으로 지워도) 방 이름을 새로 바꾼다: 빠진 사람이 외워 둔 채널에는 더 아무것도 오지 않는다.
CREATE OR REPLACE FUNCTION public.office_notify_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE v_channel TEXT := 'bflow-realtime';
BEGIN
  IF TG_TABLE_NAME = 'office_viewers' AND TG_OP = 'DELETE' THEN
    UPDATE public.office_settings SET room = replace(gen_random_uuid()::TEXT, '-', ''), updated_at = now() WHERE id = 1;
  END IF;
  IF TG_ARGV[1] = 'room' THEN SELECT 'bflow-office-' || s.room INTO v_channel FROM public.office_settings s WHERE s.id = 1; END IF;
  BEGIN
    IF v_channel IS NOT NULL THEN PERFORM realtime.send(jsonb_build_object('table', TG_TABLE_NAME, 'op', TG_OP), TG_ARGV[0], v_channel, false); END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING '[office] 신호 전송 실패(%): %', TG_ARGV[0], SQLERRM;
  END;
  RETURN NULL;
END $$;

-- ── 3) 출입 ────────────────────────────────────────────────────────────────

-- 내가 사무실을 볼 수 있나. 로그인한 누구나 부른다(명단 밖이면 {"allowed": false}). 앱이 켜지거나 로그인한 뒤 한 번, 그리고 신호가 올 때만.
CREATE OR REPLACE FUNCTION public.office_session_access(p_session_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.app_session_user_id(p_session_token);
BEGIN
  RETURN public.office_access_of(v_user);
END $$;

-- 보이는 사람에 넣고 뺀다(주인만). 이미 그대로면 아무것도 쓰지 않는다 — 빈 신호가 나가지 않게.
CREATE OR REPLACE FUNCTION public.office_session_viewer_set(p_session_token TEXT, p_user_id TEXT, p_on BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, true); v_there BOOLEAN;
BEGIN
  IF p_user_id IS NULL OR p_on IS NULL OR p_user_id = public.office_owner_id() THEN
    RAISE EXCEPTION '고를 사람이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  v_there := EXISTS (SELECT 1 FROM public.office_viewers v WHERE v.user_id = p_user_id);
  IF p_on AND NOT v_there THEN
    IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_user_id) THEN
      RAISE EXCEPTION '없는 사용자예요.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.office_viewers(user_id, granted_by) VALUES (p_user_id, v_user) ON CONFLICT (user_id) DO NOTHING;
  ELSIF NOT p_on AND v_there THEN
    DELETE FROM public.office_viewers WHERE user_id = p_user_id;
  END IF;
  RETURN public.office_access_of(v_user);
END $$;

-- 같이 있기를 켜고 끈다(주인만). 끄면 오늘 채팅도 지운다(꺼 둔 동안 읽는 사람이 없어 어제 줄이 남는 일이 없게).
CREATE OR REPLACE FUNCTION public.office_session_live_set(p_session_token TEXT, p_on BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, true);
BEGIN
  IF p_on IS NULL THEN RAISE EXCEPTION '켤지 끌지가 올바르지 않아요.' USING ERRCODE = '22023'; END IF;
  IF (SELECT s.live FROM public.office_settings s WHERE s.id = 1) IS DISTINCT FROM p_on THEN
    UPDATE public.office_settings SET live = p_on, updated_by = v_user, updated_at = now() WHERE id = 1;
  END IF;
  -- WHERE 를 꼭 적는다: 서버 API 의 접속은 조건 없는 DELETE 를 막는다(safeupdate).
  IF NOT p_on THEN DELETE FROM public.office_chat WHERE id > 0; END IF;
  RETURN public.office_access_of(v_user);
END $$;

-- ── 4) 함께 보는 사무실: 읽기 하나, 저장 둘 ───────────────────────────────

-- 지금의 사무실. p_have 는 이 앱이 이미 가진 것의 번호다:
--   {"scene": 12, "pending": ["<답을 못 받은 저장 번호>"], "arts": {"art-s22-1": 3}, "people": {"<계정>": [2, 1]}, "chat": 41}
-- 번호가 같은 것은 본문 없이 번호만 답한다. 'now' 에 없는 그림 · 사람은 서버에서 사라진 것이다(받는 쪽이 치운다).
-- 출입의 답(access)을 늘 함께 싣고, 'chat' 칸이 있고 같이 있기가 켜져 있으면 그 번호 뒤의 채팅도 싣는다 — 사무실을 여는 값이 요청 하나다.
CREATE OR REPLACE FUNCTION public.office_session_sync(p_session_token TEXT, p_have JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); v_have JSONB := COALESCE(p_have, '{}'::JSONB); l public.office_layout; v_access JSONB; v_scene JSONB;
BEGIN
  IF jsonb_typeof(v_have) <> 'object' OR octet_length(v_have::TEXT) > 40000 THEN
    RAISE EXCEPTION '사무실 읽기 요청이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  -- 배치 줄을 쥔 채 읽는다: 문장마다 새 순간을 보므로, 그사이 저장이 끼어들면 '옛 배치와 새 그림 목록'이 한 답에 실린다(저장은 같은 줄을 FOR UPDATE 로 쥔다).
  SELECT * INTO l FROM public.office_layout WHERE id = 1 FOR SHARE;
  v_access := public.office_access_of(v_user);
  IF l.version IS NULL THEN v_scene := jsonb_build_object('version', 0);
  ELSE
    v_scene := jsonb_build_object('version', l.version, 'format', l.format, 'savedAt', l.updated_at,
      'mine', jsonb_typeof(v_have->'pending') IS NOT DISTINCT FROM 'array' AND v_have->'pending' ? l.request_id::TEXT);
    IF v_have->'scene' IS DISTINCT FROM to_jsonb(l.version) THEN v_scene := v_scene || jsonb_build_object('layout', l.layout); END IF;
  END IF;
  RETURN jsonb_build_object(
    'access', v_access,
    'scene', v_scene,
    'arts', jsonb_build_object(
      'now', (SELECT COALESCE(jsonb_object_agg(a.id, a.version), '{}'::JSONB) FROM public.office_arts a),
      'changed', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'data', a.data) ORDER BY a.id), '[]'::JSONB) FROM public.office_arts a
        WHERE v_have#>ARRAY['arts', a.id] IS DISTINCT FROM to_jsonb(a.version))),
    'people', jsonb_build_object(
      'now', (SELECT COALESCE(jsonb_object_agg(p.user_id, jsonb_build_array(p.desk_version, p.avatar_version)), '{}'::JSONB)
        FROM public.office_people p JOIN public.users u ON u.id = p.user_id),
      'desks', (SELECT COALESCE(jsonb_object_agg(p.user_id, p.desk), '{}'::JSONB)
        FROM public.office_people p JOIN public.users u ON u.id = p.user_id
        WHERE p.desk_version > 0 AND v_have#>ARRAY['people', p.user_id, '0'] IS DISTINCT FROM to_jsonb(p.desk_version)),
      'avatars', (SELECT COALESCE(jsonb_object_agg(p.user_id, p.avatar), '{}'::JSONB)
        FROM public.office_people p JOIN public.users u ON u.id = p.user_id
        WHERE p.avatar_version > 0 AND v_have#>ARRAY['people', p.user_id, '1'] IS DISTINCT FROM to_jsonb(p.avatar_version))),
    'chat', CASE WHEN (v_access->>'live')::BOOLEAN AND jsonb_typeof(v_have->'chat') = 'number' THEN public.office_chat_page((v_have->>'chat')::BIGINT) END
  );
END $$;

-- 배치와 그림을 함께 저장한다(주인만). 한 묶음이라 '그림 없는 가구'가 잠깐 보이는 일이 없고, 신호도 한 번이다.
-- p_expected_version: 이 앱이 마지막으로 맞춘 번호(아직 없으면 0).
-- p_request_id: 이번 요청의 번호(앱이 만든 UUID). 같은 번호가 다시 오면 다시 쓰지 않고 지금 번호로 답한다.
-- p_unanswered: 앞서 보냈는데 답을 못 받은 요청들. 서버의 마지막 저장이 그중 하나면 '내가 쓴 것 위에 이어 쓰는 것'이라 받아들인다.
-- 둘 다 아니면 PT409 — 다른 PC 에서 먼저 바뀐 것이다(늦게 도착한 옛 요청도 여기서 걸린다).
-- p_arts: 새로 그렸거나 고친 그림만 [{"id","data"}]. p_drop: 지운 그림의 id.
-- 달라진 것이 없으면 번호도 신호도 그대로다. 단 p_unanswered 가 있으면 같은 내용이어도 번호를 올린다: 아직 길에 있는 그 요청이 나중에 닿아도
-- 옛 번호가 되어 PT409 로 걸린다(번호를 그대로 두면 받아들여져, 그사이 되돌린 편집이 묻지 않고 살아난다).
CREATE OR REPLACE FUNCTION public.office_session_scene_save(
  p_session_token TEXT, p_expected_version INTEGER, p_request_id UUID, p_unanswered UUID[], p_format INTEGER, p_layout JSONB, p_arts JSONB, p_drop TEXT[])
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user TEXT := public.office_person(p_session_token, true);
  v_arts JSONB := COALESCE(NULLIF(p_arts, 'null'::JSONB), '[]'::JSONB);
  cur public.office_layout; v_next INTEGER; v_art JSONB; v_id TEXT; v_data TEXT; v_changed BOOLEAN;
BEGIN
  IF p_expected_version IS NULL OR p_expected_version < 0 OR p_request_id IS NULL OR COALESCE(array_length(p_unanswered, 1), 0) > 20
     OR p_format IS NULL OR p_format < 1
     OR p_layout IS NULL OR jsonb_typeof(p_layout) <> 'object' OR octet_length(p_layout::TEXT) > 400000
     OR p_layout->'version' IS DISTINCT FROM '1'::JSONB
     OR jsonb_typeof(p_layout->'rooms') IS DISTINCT FROM 'array' OR jsonb_array_length(p_layout->'rooms') < 1
     OR jsonb_typeof(p_layout->'props') IS DISTINCT FROM 'array' OR jsonb_typeof(p_layout->'wallItems') IS DISTINCT FROM 'array'
     OR jsonb_typeof(v_arts) <> 'array' THEN
    RAISE EXCEPTION '저장할 사무실 배치의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO cur FROM public.office_layout WHERE id = 1 FOR UPDATE;
  IF cur.request_id IS DISTINCT FROM p_request_id THEN
    IF COALESCE(cur.version, 0) <> p_expected_version AND NOT COALESCE(cur.request_id = ANY (p_unanswered), false) THEN
      RAISE EXCEPTION '다른 곳에서 먼저 바뀌었어요.' USING ERRCODE = 'PT409';
    END IF;
    IF cur.format > p_format THEN
      RAISE EXCEPTION '더 새로운 버전에서 저장한 사무실이에요. 앱을 업데이트한 뒤에 꾸며 주세요.' USING ERRCODE = '22023';
    END IF;
    v_next := COALESCE(cur.version, 0) + 1;
    v_changed := cur.version IS NULL OR cur.format <> p_format OR cur.layout <> p_layout OR COALESCE(array_length(p_unanswered, 1), 0) > 0;

    FOR v_art IN SELECT value FROM jsonb_array_elements(v_arts) LOOP
      v_id := v_art->>'id'; v_data := v_art->>'data';
      -- 크기가 이름에 적힌 규격과 정확히 같을 때만: 가로 칸 × 세로 칸 × 4,096바이트를 글로 적은 길이.
      IF v_id IS NULL OR v_id !~ '^art-[sf][12][12]-[1-9][0-9]{0,5}$' OR v_data IS NULL OR v_data !~ '^[A-Za-z0-9+/]+={0,2}$' THEN
        RAISE EXCEPTION '저장할 그림의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
      END IF;
      IF length(v_data) <> ceil(substr(v_id, 6, 1)::INTEGER * substr(v_id, 7, 1)::INTEGER * 4096 / 3.0)::INTEGER * 4 THEN
        RAISE EXCEPTION '저장할 그림의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
      END IF;
      INSERT INTO public.office_arts AS a (id, version, data) VALUES (v_id, v_next, v_data)
        ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version, data = EXCLUDED.data, updated_at = now()
        WHERE a.data IS DISTINCT FROM EXCLUDED.data;
      v_changed := v_changed OR FOUND;
    END LOOP;
    DELETE FROM public.office_arts WHERE id = ANY (COALESCE(p_drop, ARRAY[]::TEXT[]));
    v_changed := v_changed OR FOUND;
    IF (SELECT count(*) FROM public.office_arts) > 60 THEN
      RAISE EXCEPTION '그림은 60개까지 만들 수 있어요.' USING ERRCODE = '22023';
    END IF;

    IF cur.version IS NULL THEN
      INSERT INTO public.office_layout(id, version, request_id, format, layout, updated_by) VALUES (1, v_next, p_request_id, p_format, p_layout, v_user) ON CONFLICT (id) DO NOTHING;
      IF NOT FOUND THEN RAISE EXCEPTION '다른 곳에서 먼저 바뀌었어요.' USING ERRCODE = 'PT409'; END IF;
    ELSIF v_changed THEN
      UPDATE public.office_layout SET version = v_next, request_id = p_request_id, format = p_format, layout = p_layout, updated_by = v_user, updated_at = now() WHERE id = 1;
    END IF;
  END IF;
  RETURN (SELECT jsonb_build_object('version', t.version, 'savedAt', t.updated_at,
    'arts', (SELECT COALESCE(jsonb_object_agg(a.id, a.version), '{}'::JSONB) FROM public.office_arts a)) FROM public.office_layout t WHERE t.id = 1);
END $$;

-- 내 것 저장: 'desk' 는 내 책상 위, 'avatar' 는 내 캐릭터. 누구의 줄인지는 토큰이 정한다 — 남의 책상을 고치는 길이 아예 없다.
-- 나중에 저장한 쪽이 남는다(한 사람의 두 PC). 값이 그대로면 아무것도 쓰지 않는다. null 은 '처음 모습으로'.
CREATE OR REPLACE FUNCTION public.office_session_me_save(p_session_token TEXT, p_part TEXT, p_value JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); v_value JSONB := NULLIF(p_value, 'null'::JSONB); p public.office_people; v_version INTEGER; v_pose TEXT;
BEGIN
  IF p_part IS NULL OR p_part NOT IN ('desk', 'avatar') OR (v_value IS NOT NULL AND jsonb_typeof(v_value) <> 'object') THEN
    RAISE EXCEPTION '저장할 내용의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
  END IF;
  IF p_part = 'desk' AND v_value IS NOT NULL THEN
    -- 소품 10개, 직접 그린 소품 12장(한 장 1,368자). 낱낱의 모양은 읽는 앱이 다시 본다.
    IF octet_length(v_value::TEXT) > 24000 OR jsonb_typeof(v_value->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(v_value->'items') > 10
       OR (v_value ? 'arts' AND jsonb_typeof(v_value->'arts') <> 'array') THEN
      RAISE EXCEPTION '저장할 책상의 모양이 올바르지 않아요.' USING ERRCODE = '22023';
    END IF;
    IF v_value ? 'arts' AND (jsonb_array_length(v_value->'arts') > 12
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_value->'arts') x
         WHERE COALESCE(x->>'id', '') !~ '^drawn-[1-9][0-9]{0,3}$' OR length(COALESCE(x->>'data', '')) <> 1368)) THEN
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

-- ── 5) 채팅 (같이 있기가 켜져 있을 때만) ───────────────────────────────────

-- 한 줄 말한다. p_client_id 는 앱이 만든 번호다 — 같은 요청이 두 번 와도 한 줄만 남는다. 이름은 서버가 users 에서 채운다. 도배 막기: 10초에 다섯 줄.
CREATE OR REPLACE FUNCTION public.office_session_chat_send(p_session_token TEXT, p_client_id UUID, p_body TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_user TEXT := public.office_person(p_session_token, false); v_name TEXT; v_body TEXT; c public.office_chat;
BEGIN
  v_body := btrim(regexp_replace(COALESCE(p_body, ''), '[[:cntrl:][:space:]]+', ' ', 'g'));
  IF p_client_id IS NULL OR v_body = '' OR length(v_body) > 200 THEN
    RAISE EXCEPTION '채팅은 200자까지 쓸 수 있어요.' USING ERRCODE = '22023';
  END IF;
  -- 끄기와 쓰기를 한 줄로 세운다: 설정 줄을 쥔 채 확인하므로, 막 끈 뒤에 늦은 한 줄이 남지 않는다.
  IF NOT COALESCE((SELECT s.live FROM public.office_settings s WHERE s.id = 1 FOR SHARE), false) THEN
    RAISE EXCEPTION '지금은 같이 있기가 꺼져 있어요.' USING ERRCODE = '22023';
  END IF;
  -- 쓰기끼리도 한 줄로 세운다: 번호의 차례와 끝난 차례가 같아진다(번호만 보고 이어 읽는 쪽이 한 줄을 건너뛰지 않게).
  PERFORM pg_advisory_xact_lock(hashtext('public.office_chat'));
  SELECT * INTO c FROM public.office_chat WHERE client_id = p_client_id;
  IF FOUND THEN
    IF c.user_id <> v_user THEN RAISE EXCEPTION '채팅을 보낼 수 없어요.' USING ERRCODE = '22023'; END IF;
  ELSE
    IF (SELECT count(*) FROM public.office_chat t WHERE t.user_id = v_user AND t.created_at > now() - interval '10 seconds') >= 5 THEN
      RAISE EXCEPTION '조금만 천천히 말해 주세요.' USING ERRCODE = '22023';
    END IF;
    SELECT u.name INTO v_name FROM public.users u WHERE u.id = v_user;
    INSERT INTO public.office_chat(client_id, user_id, user_name, body) VALUES (p_client_id, v_user, v_name, v_body) RETURNING * INTO c;
  END IF;
  RETURN jsonb_build_object('id', c.id, 'clientId', c.client_id, 'userId', c.user_id, 'name', c.user_name, 'body', c.body, 'at', c.created_at);
END $$;

-- p_after 번 뒤의 오늘 채팅(새 글 신호를 받은 앱이 부른다).
CREATE OR REPLACE FUNCTION public.office_session_chat_read(p_session_token TEXT, p_after BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM public.office_person(p_session_token, false);
  IF NOT COALESCE((SELECT s.live FROM public.office_settings s WHERE s.id = 1), false) THEN
    RAISE EXCEPTION '지금은 같이 있기가 꺼져 있어요.' USING ERRCODE = '22023';
  END IF;
  RETURN public.office_chat_page(p_after);
END $$;

-- ── 6) 설정 한 줄과 신호 트리거 ────────────────────────────────────────────

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.office_settings WHERE id = 1) THEN INSERT INTO public.office_settings(id) VALUES (1); END IF;
END $$;

-- 트리거로 보내므로 대시보드에서 한 줄로 고쳐도 앱이 따라온다. 채팅은 넣을 때만, 사람 줄은 고칠 때만 건다 — 지우기나 빈 줄이 신호를 내지 않게.
-- 설정은 live 를 고칠 때만 건다: 방 이름만 바꾸는 것은 명단 쪽 신호 하나로 충분하다.
-- 문장 단위 트리거는 바뀐 줄이 0이어도 선다: 위의 래퍼들은 바뀔 것이 있을 때만 쓴다.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'office_viewers_notify' AND tgrelid = 'public.office_viewers'::regclass) THEN
    CREATE TRIGGER office_viewers_notify AFTER INSERT OR DELETE ON public.office_viewers
      FOR EACH STATEMENT EXECUTE FUNCTION public.office_notify_change('office-access-changed', 'all');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'office_settings_notify' AND tgrelid = 'public.office_settings'::regclass) THEN
    CREATE TRIGGER office_settings_notify AFTER UPDATE OF live ON public.office_settings
      FOR EACH STATEMENT EXECUTE FUNCTION public.office_notify_change('office-access-changed', 'all');
  END IF;
  -- 첫 배치가 올라오면 그때부터 명단의 사람에게 열린다.
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'office_layout_first_notify' AND tgrelid = 'public.office_layout'::regclass) THEN
    CREATE TRIGGER office_layout_first_notify AFTER INSERT ON public.office_layout
      FOR EACH STATEMENT EXECUTE FUNCTION public.office_notify_change('office-access-changed', 'all');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'office_layout_notify' AND tgrelid = 'public.office_layout'::regclass) THEN
    CREATE TRIGGER office_layout_notify AFTER UPDATE ON public.office_layout
      FOR EACH STATEMENT EXECUTE FUNCTION public.office_notify_change('office-scene-changed', 'room');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'office_people_notify' AND tgrelid = 'public.office_people'::regclass) THEN
    CREATE TRIGGER office_people_notify AFTER UPDATE ON public.office_people
      FOR EACH STATEMENT EXECUTE FUNCTION public.office_notify_change('office-scene-changed', 'room');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'office_chat_notify' AND tgrelid = 'public.office_chat'::regclass) THEN
    CREATE TRIGGER office_chat_notify AFTER INSERT ON public.office_chat
      FOR EACH STATEMENT EXECUTE FUNCTION public.office_notify_change('office-chat-changed', 'room');
  END IF;
END $$;

-- ── 7) 실행 권한: 래퍼 여덟만 연다 ─────────────────────────────────────────

DO $$ DECLARE role_name TEXT; signature TEXT; BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.office_owner_id()', 'public.office_can_enter(TEXT)', 'public.office_access_of(TEXT)', 'public.office_person(TEXT, BOOLEAN)',
    'public.office_chat_page(BIGINT)', 'public.office_notify_change()',
    'public.office_session_access(TEXT)', 'public.office_session_viewer_set(TEXT, TEXT, BOOLEAN)', 'public.office_session_live_set(TEXT, BOOLEAN)',
    'public.office_session_sync(TEXT, JSONB)', 'public.office_session_scene_save(TEXT, INTEGER, UUID, UUID[], INTEGER, JSONB, JSONB, TEXT[])',
    'public.office_session_me_save(TEXT, TEXT, JSONB)', 'public.office_session_chat_send(TEXT, UUID, TEXT)', 'public.office_session_chat_read(TEXT, BIGINT)'] LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || signature || ' FROM PUBLIC';
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', signature, role_name);
        IF signature LIKE 'public.office_session_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I', signature, role_name); END IF;
      END IF;
    END LOOP;
  END LOOP;
END $$;

COMMENT ON TABLE public.office_viewers IS '사무실이 보이는 사람(한솔이 앱에서 고른다). 주인은 office_owner_id() 로 늘 보인다.';
COMMENT ON TABLE public.office_settings IS '사무실 설정 한 줄. live = false 면 걷기 · 채팅 · 실시간 채널이 꺼진다. room 은 사무실 채널 이름의 무작위 부분.';
COMMENT ON TABLE public.office_layout IS '함께 보는 사무실 배치 한 벌. 자리의 주인은 배치 안의 의자(props[].seat.owner)에 적힌다.';
COMMENT ON TABLE public.office_arts IS '배치가 쓰는 직접 그린 그림. 한 장이 한 줄.';
COMMENT ON TABLE public.office_people IS '사람마다 자기 책상 위와 자기 캐릭터. 자기 줄만 쓴다.';
COMMENT ON TABLE public.office_chat IS '사무실의 오늘 채팅. 어제까지의 줄은 다음에 읽을 때, 전부는 같이 있기를 끌 때 지워진다.';

NOTIFY pgrst, 'reload schema';
