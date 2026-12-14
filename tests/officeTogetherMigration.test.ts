/**
 * 사무실 '같이 있기' 서버 글 셋의 글자 모양: 서버 글(DEVLOG/migrations) · 확인 글 · 되돌리기 글(DEVLOG/verification).
 * 늘 돈다. 실제로 돌려 보는 것은 tests/officeTogetherDatabase.test.ts(BFLOW_PGLITE_MODULE 이 있을 때)가 한다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { OFFICE_CHAT_MAX, OFFICE_OWNER_USER_ID, OFFICE_SYNC_PENDING_MAX } from '../src/shared/officeTogether.ts';
import { OFFICE_AVATAR_H, OFFICE_AVATAR_POSES, OFFICE_AVATAR_W, OFFICE_DESK_ART_SIZE, OFFICE_MAX_ARTS, OFFICE_MAX_DESK_ARTS, officeArtShape, officeBase64Length } from '../src/shared/officeArt.ts';
import { OFFICE_LAYOUT_VERSION, OFFICE_MY_DESK_MAX_ITEMS } from '../src/shared/officeLayout.ts';

const DATE = '2026-12-14';
const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const migration = read(`DEVLOG/migrations/${DATE}-office-together.sql`);
const smoke = read(`DEVLOG/verification/${DATE}-office-together-smoke.sql`);
const rollback = read(`DEVLOG/verification/${DATE}-office-together-rollback.sql`);
/** 주석을 뺀 글. */
const code = (text: string) => text.replace(/--[^\n]*/g, '');
const sql = code(migration);

const TABLES = ['office_viewers', 'office_settings', 'office_layout', 'office_arts', 'office_people', 'office_chat'];
const INNER = ['office_owner_id()', 'office_can_enter(TEXT)', 'office_access_of(TEXT)', 'office_person(TEXT, BOOLEAN)', 'office_chat_page(BIGINT)', 'office_notify_change()'];
const WRAPPERS = [
  'office_session_access(TEXT)', 'office_session_viewer_set(TEXT, TEXT, BOOLEAN)', 'office_session_live_set(TEXT, BOOLEAN)', 'office_session_sync(TEXT, JSONB)',
  'office_session_scene_save(TEXT, INTEGER, UUID, UUID[], INTEGER, JSONB, JSONB, TEXT[])', 'office_session_me_save(TEXT, TEXT, JSONB)',
  'office_session_chat_send(TEXT, UUID, TEXT)', 'office_session_chat_read(TEXT, BIGINT)',
];
const nameOf = (signature: string) => signature.slice(0, signature.indexOf('('));

function functionBody(name: string): string {
  const match = sql.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?\\n(?:END )?\\$\\$;`));
  assert.ok(match, `${name} 정의가 있어야 한다`);
  return match[0];
}

test('서버 글은 새것을 더하기만 한다: 만드는 것은 표 6 · 함수 14 · 트리거 6 뿐이고, 이미 있는 표와 함수를 고치는 문장이 없다', () => {
  assert.doesNotMatch(sql, /\b(?:DROP|TRUNCATE)\b/i);
  const made = [...sql.matchAll(/\b(CREATE(?: OR REPLACE)?|ALTER)\s+(TABLE(?: IF NOT EXISTS)?|FUNCTION|TRIGGER|INDEX|POLICY|PUBLICATION|VIEW|SCHEMA|TYPE|SEQUENCE|ROLE|EXTENSION|DEFAULT PRIVILEGES)\s+([\w.]+)/gi)].map((match) => `${match[1]} ${match[2]} ${match[3]}`);
  assert.deepEqual(made, [
    ...TABLES.map((table) => `CREATE TABLE IF NOT EXISTS public.${table}`), ...TABLES.map((table) => `ALTER TABLE public.${table}`),
    ...[...INNER, ...WRAPPERS].map((signature) => `CREATE OR REPLACE FUNCTION public.${nameOf(signature)}`),
    ...['viewers', 'settings', 'layout_first', 'layout', 'people', 'chat'].map((name) => `CREATE TRIGGER office_${name}_notify`),
  ]);
  for (const table of TABLES) assert.match(sql, new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`));
  // 줄을 쓰고 고치고 지우는 대상과 트리거를 거는 표도 새 표뿐이다(office_notes 도 아니다).
  const written = [...sql.matchAll(/\b(?:INSERT INTO|DELETE FROM|(?<!FOR |DO |OR |AFTER )UPDATE)\s+(public\.\w+)/g)].map((match) => match[1]);
  assert.ok(written.length >= 15, `${written.length}`);
  for (const target of [...written, ...[...sql.matchAll(/CREATE TRIGGER \w+ AFTER [A-Z ]+?(?:OF live )?ON (\S+)/g)].map((match) => match[1])]) assert.ok(TABLES.includes(target.replace('public.', '')), target);
  assert.doesNotMatch(sql, /office_notes/);
  assert.doesNotMatch(sql, /\bREFERENCES\b/i, 'users 를 가리키는 FK 를 두지 않는다(계정 지우기를 막지 않게)');
});

test('서버 글: 실시간은 내용 없는 신호만(publication 없음), 충돌은 PT409 뿐, 운영(17)에 없는 문법을 쓰지 않는다', () => {
  assert.doesNotMatch(sql, /publication/i);
  assert.equal((sql.match(/realtime\.send\(/g) ?? []).length, 1);
  assert.match(functionBody('office_notify_change'), /PERFORM realtime\.send\(jsonb_build_object\('table', TG_TABLE_NAME, 'op', TG_OP\), TG_ARGV\[0\], v_channel, false\);/);
  for (const text of [migration, smoke, rollback]) assert.doesNotMatch(text, /40001|40P01|serialization_failure|deadlock_detected/i);
  const codes = [...sql.matchAll(/ERRCODE = '(\w+)'/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(codes)].sort(), ['22023', '42501', 'PT409']);
  assert.equal((sql.match(/RAISE EXCEPTION/g) ?? []).length, codes.length, '거절마다 번호가 있다');
  assert.match(sql, /RAISE EXCEPTION '다른 곳에서 먼저 바뀌었어요\.' USING ERRCODE = 'PT409'/);
  // PostgreSQL 18 에서 새로 생긴 것들(시험하는 실행기는 18 이라 거기서는 통과해 버린다).
  for (const text of [sql, code(smoke), code(rollback)]) {
    assert.doesNotMatch(text, /\buuidv7\(|\buuidv4\(|\buuid_extract|\bcasefold\(|\barray_sort\(|\barray_reverse\(|\bcrc32c?\(|\bRETURNING\s+(?:WITH\b|old\.|new\.)|\bVIRTUAL\b|\bNOT ENFORCED\b|\bWITHOUT OVERLAPS\b|\bPERIOD\b|\bgamma\(/i);
  }
});

test('서버 글: 래퍼 여덟만 세션 토큰으로 열리고, users 는 id · name 만 읽으며, 누구라고 주장하는 인자가 없다', () => {
  for (const signature of WRAPPERS) {
    const body = functionBody(nameOf(signature));
    assert.match(body, /LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS/, signature);
    assert.match(body, /^CREATE OR REPLACE FUNCTION public\.\w+\(\s*p_session_token TEXT\b/, signature);
    // 토큰을 보는 일이 늘 먼저다: 출입은 아무나, 주인의 일 셋은 office_person(…, true), 나머지는 office_person(…, false).
    const gate = nameOf(signature) === 'office_session_access' ? 'app_session_user_id(p_session_token)'
      : /viewer_set|live_set|scene_save/.test(signature) ? 'office_person(p_session_token, true)' : 'office_person(p_session_token, false)';
    assert.ok(body.includes(`public.${gate};`), signature);
    assert.equal((body.match(/office_person\(|app_session_user_id\(/g) ?? []).length, 1, signature);
  }
  for (const signature of INNER) assert.match(functionBody(nameOf(signature)), /SECURITY INVOKER SET search_path = public, pg_temp AS/, signature);
  assert.doesNotMatch(sql, /p_actor_id|p_actor\b/);
  // 남의 계정 id 를 받는 것은 '고르기' 하나다(주인만 부른다).
  assert.deepEqual([...sql.matchAll(/FUNCTION public\.(\w+)\([^)]*p_user_id/g)].map((match) => match[1]), ['office_can_enter', 'office_access_of', 'office_session_viewer_set']);
  // users: 통째로 읽지 않고, 별명 u 에서 꺼내는 칸은 id 와 name 뿐이다.
  assert.doesNotMatch(sql, /select\s+(?:u\.)?\*[^;]{0,200}?from\s+public\.users/i);
  assert.ok((sql.match(/public\.users\b/g) ?? []).length >= 6);
  for (const match of sql.matchAll(/public\.users\b(.{0,3})/g)) assert.match(match[1], /^ u\b/);
  assert.deepEqual([...new Set([...sql.matchAll(/\bu\.(\w+)/g)].map((match) => match[1]))].sort(), ['id', 'name']);
  // 권한: 목록에 열넷이 다 있고, EXECUTE 는 래퍼 이름에만 준다.
  const grants = sql.slice(sql.indexOf('FOREACH signature IN ARRAY'));
  for (const signature of [...INNER, ...WRAPPERS]) assert.ok(grants.includes(`'public.${signature}'`), signature);
  assert.match(grants, /EXECUTE 'REVOKE ALL ON FUNCTION ' \|\| signature \|\| ' FROM PUBLIC';/);
  assert.match(grants, /IF signature LIKE 'public\.office_session_%' THEN EXECUTE format\('GRANT EXECUTE ON FUNCTION %s TO %I', signature, role_name\); END IF;/);
  assert.equal((sql.match(/\bGRANT\b/g) ?? []).length, 1);
});

test('서버 글의 사람과 숫자가 앱의 것과 같다: 주인 · 채팅 · 그림 · 책상 · 캐릭터 · 답을 못 받은 요청', () => {
  const flag = read('src/features/playground/featureFlag.ts').match(/const PLAYGROUND_HANSOL_USER_ID = '([^']+)';/);
  assert.equal(flag?.[1], OFFICE_OWNER_USER_ID);
  assert.ok(functionBody('office_owner_id').includes(`SELECT '${OFFICE_OWNER_USER_ID}'::TEXT`));
  assert.ok(smoke.includes(`owner_id TEXT := '${OFFICE_OWNER_USER_ID}';`));
  assert.equal(sql.split(OFFICE_OWNER_USER_ID).length - 1, 1, '주인의 id 는 한 곳에만 적는다');
  assert.ok(sql.includes(`CHECK (length(body) BETWEEN 1 AND ${OFFICE_CHAT_MAX})`) && sql.includes(`length(v_body) > ${OFFICE_CHAT_MAX} THEN`) && sql.includes(`채팅은 ${OFFICE_CHAT_MAX}자까지`));
  assert.ok(sql.includes(`COALESCE(array_length(p_unanswered, 1), 0) > ${OFFICE_SYNC_PENDING_MAX}`));
  assert.ok(sql.includes(`(SELECT count(*) FROM public.office_arts) > ${OFFICE_MAX_ARTS} THEN`) && sql.includes(`그림은 ${OFFICE_MAX_ARTS}개까지`));
  assert.ok(smoke.includes(`IF (SELECT count(*) FROM public.office_arts) < ${OFFICE_MAX_ARTS} THEN arts := `), '확인 글은 자리가 있으면 시험 그림을 싣는다');
  assert.ok(sql.includes(`p_layout->'version' IS DISTINCT FROM '${OFFICE_LAYOUT_VERSION}'::JSONB`));
  assert.ok(sql.includes(`jsonb_array_length(v_value->'items') > ${OFFICE_MY_DESK_MAX_ITEMS}`));
  assert.ok(sql.includes(`jsonb_array_length(v_value->'arts') > ${OFFICE_MAX_DESK_ARTS}`));
  assert.ok(sql.includes(`length(COALESCE(x->>'data', '')) <> ${officeBase64Length(OFFICE_DESK_ART_SIZE ** 2 * 4)}`));
  assert.ok(sql.includes(`length(COALESCE(v_value->>v_pose, '')) <> ${officeBase64Length(OFFICE_AVATAR_W * OFFICE_AVATAR_H * 4)}`));
  assert.ok(sql.includes(`FOREACH v_pose IN ARRAY ARRAY[${OFFICE_AVATAR_POSES.map((pose) => `'${pose}'`).join(', ')}]`));
  // 그림 한 장의 글자 수: 표의 CHECK 는 가장 작은 것과 가장 큰 것, 저장은 이름에 적힌 크기와 정확히.
  const size = (id: string) => { const shape = officeArtShape(id)!; return officeBase64Length(shape.w * shape.h * 4); };
  assert.ok(sql.includes(`CHECK (length(data) BETWEEN ${size('art-s11-1')} AND ${size('art-f22-1')})`));
  for (const [tw, th] of [[1, 1], [1, 2], [2, 1], [2, 2]]) assert.equal(Math.ceil(tw * th * 4096 / 3) * 4, size(`art-s${tw}${th}-1`));
  assert.match(sql, /ceil\(substr\(v_id, 6, 1\)::INTEGER \* substr\(v_id, 7, 1\)::INTEGER \* 4096 \/ 3\.0\)::INTEGER \* 4/);
  assert.equal(sql.split("'^art-[sf][12][12]-[1-9][0-9]{0,5}$'").length - 1, 2);
});

test('서버 글의 잠금과 한도: 겹침은 실행해 볼 수 없으므로 글자로 쥔다 — 하나라도 빠지면 여기서 실패한다', () => {
  assert.match(sql.trimStart(), /^SET LOCAL lock_timeout = '5s';\nSET LOCAL statement_timeout = '45s';\n/);
  // 읽기: 배치 줄을 먼저 쥐고 나서 출입 · 그림 · 사람을 읽는다. 그사이 저장이 끼어들어 '옛 배치와 새 그림'이 한 답에 실리지 않게.
  const sync = functionBody('office_session_sync'), lock = sync.indexOf('SELECT * INTO l FROM public.office_layout WHERE id = 1 FOR SHARE;');
  assert.ok(lock > 0);
  for (const later of ['public.office_access_of(', 'public.office_arts', 'public.office_people']) assert.ok(sync.indexOf(later) > lock, later);
  assert.equal(sync.split('public.office_layout ').length - 1, 1, '배치는 한 번만 읽는다');
  // 저장 둘과 채팅: 견주기 전에 줄을 쥔다.
  const before = (name: string, first: string, then: string) => {
    const body = functionBody(name);
    assert.ok(body.includes(first), `${name}: ${first}`);
    assert.ok(body.indexOf(first) < body.indexOf(then), `${name}: ${then}`);
  };
  before('office_session_scene_save', 'SELECT * INTO cur FROM public.office_layout WHERE id = 1 FOR UPDATE;', 'IF cur.request_id IS DISTINCT FROM p_request_id');
  before('office_session_me_save', 'SELECT * INTO p FROM public.office_people t WHERE t.user_id = v_user FOR UPDATE;', 'IF p.desk_version > 0');
  before('office_session_chat_send', 'FROM public.office_settings s WHERE s.id = 1 FOR SHARE)', 'pg_advisory_xact_lock(');
  before('office_session_chat_send', "PERFORM pg_advisory_xact_lock(hashtext('public.office_chat'));", 'FROM public.office_chat WHERE client_id');
  // 크기와 줄 수, 그리고 하루의 경계(서울의 자정).
  assert.ok(functionBody('office_session_scene_save').includes('octet_length(p_layout::TEXT) > 400000'));
  assert.ok(functionBody('office_session_me_save').includes('octet_length(v_value::TEXT) > 24000'));
  assert.ok(functionBody('office_session_sync').includes('octet_length(v_have::TEXT) > 40000'));
  assert.ok(functionBody('office_chat_page').includes('ORDER BY c.id DESC LIMIT 200)'));
  assert.ok(functionBody('office_chat_page').includes("WHERE created_at < date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul';"));
});

/**
 * WHERE 없는 DELETE · UPDATE 문. 조건은 그 문장의 것만 친다(괄호 안의 SELECT 에 있는 것은 아니다). EXECUTE 로 넘기는 글도 본다.
 * ON CONFLICT DO UPDATE · FOR UPDATE · AFTER UPDATE · GRANT UPDATE 는 문장이 아니다.
 */
function unconditional(text: string): string[] {
  const bare = code(text.replace(/\/\*[\s\S]*?\*\//g, '')), quoted: string[] = [], found: string[] = [];
  const body = bare.replace(/'((?:[^']|'')*)'/g, (_, inner: string) => { quoted.push(inner.replace(/''/g, "'")); return "''"; });
  for (const match of body.matchAll(/\b(?:DELETE\s+FROM|UPDATE(?=\s+(?:ONLY\s+)?[\w."]+(?:\s+(?:AS\s+)?\w+)?\s+SET\b))\s+(?:ONLY\s+)?([\w."]+)/gi)) {
    let own = '', depth = 0;
    for (const letter of body.slice(match.index)) {
      if (letter === ';' || (letter === ')' && --depth < 0)) break;
      if (letter === '(') depth++;
      if (depth === 0) own += letter;
    }
    if (!/\bWHERE\b/i.test(own)) found.push(match[0].replace(/\s+/g, ' '));
  }
  return [...found, ...quoted.filter((one) => /\b(?:DELETE|UPDATE)\b/i.test(one)).flatMap(unconditional)];
}

test('2026-12-14 뒤의 서버 글에는 WHERE 없는 DELETE · UPDATE 가 없다 — 서버 API 의 접속에는 safeupdate 가 실려 있어 함수 안에서도 21000 으로 거절된다', () => {
  // 찾는 법부터 본다
  for (const bad of [
    'DELETE FROM public.office_chat;', 'IF NOT p_on THEN DELETE FROM public.office_chat; END IF;', 'UPDATE public.a SET x = 1;', 'update only a t\n  set x = (SELECT 1 FROM b WHERE b.id = t.id);',
    'WITH gone AS (DELETE FROM a RETURNING id) INSERT INTO b SELECT id FROM gone WHERE id > 0;', "EXECUTE 'DELETE FROM a';", 'DELETE FROM a -- WHERE id > 0\n;',
  ]) assert.equal(unconditional(bad).length, 1, bad);
  for (const good of [
    'DELETE FROM a WHERE id > 0;', "UPDATE a SET x = ';' WHERE id = 1;", 'INSERT INTO a VALUES (1) ON CONFLICT (id) DO UPDATE SET live = true;', 'SELECT 1 FROM a WHERE id = 1 FOR UPDATE;',
    'CREATE TRIGGER t AFTER INSERT OR UPDATE OR DELETE ON a FOR EACH ROW EXECUTE FUNCTION f();', 'CREATE TRIGGER t AFTER UPDATE OF live ON a FOR EACH ROW EXECUTE FUNCTION f();', 'GRANT UPDATE ON a TO anon;', '-- DELETE FROM a;',
  ]) assert.deepEqual(unconditional(good), [], good);
  // 파일 이름은 2026-12-14-… 과 20261214104157_… 두 모양이다
  const files = readdirSync('DEVLOG/migrations').filter((name) => name.endsWith('.sql') && Number(name.replace(/\D/g, '').slice(0, 8)) >= 20261214);
  assert.ok(files.includes(`${DATE}-office-together.sql`) && files.includes(`${DATE}-office-live-off.sql`));
  for (const name of files) assert.deepEqual(unconditional(read(`DEVLOG/migrations/${name}`)), [], `${name}: 조건을 적는다(모두 지우려면 WHERE id > 0 처럼)`);
});

test('같이 있기 끄기를 고친 글: 함수 하나만 다시 짓고, 처음 글의 그 함수와 같다 — 처음 글을 다시 실행해도 되돌아가지 않는다', () => {
  const off = code(read(`DEVLOG/migrations/${DATE}-office-live-off.sql`)).trim();
  const squeeze = (text: string) => text.replace(/\s+/g, ' ').trim();
  assert.equal(squeeze(off), squeeze(functionBody('office_session_live_set')));
  assert.match(off, /DELETE FROM public\.office_chat WHERE id > 0;/);
});

test('되돌리기 글은 마이그레이션 폴더에 없고, 서버 글이 만든 것만 빠짐없이 지운다', () => {
  const together = readdirSync('DEVLOG/migrations').filter((name) => /office-together/.test(name));
  assert.deepEqual(together, [`${DATE}-office-together.sql`]);
  assert.doesNotMatch(readdirSync('DEVLOG/migrations').join('\n'), /office.*rollback/i);
  const text = code(rollback);
  const tables = text.match(/DROP TABLE IF EXISTS ([^;]+);/)![1].split(',').map((name) => name.trim().replace('public.', ''));
  assert.deepEqual(tables.sort(), [...TABLES].sort());
  assert.deepEqual([...text.matchAll(/DROP FUNCTION IF EXISTS public\.([^;]+);/g)].map((match) => match[1]).sort(), [...INNER, ...WRAPPERS].sort());
  assert.equal((text.match(/\bDROP\b/g) ?? []).length, 1 + INNER.length + WRAPPERS.length);
  assert.doesNotMatch(text, /\bCASCADE\b/i);
  // 지우기 전에 남길 것을 머리말이 말한다(팀원의 책상은 서버에만 있다).
  assert.match(rollback, /--\s+SELECT \* FROM public\.office_people;/);
});

test('세 글이 서로의 이름을 맞게 적고, 확인 글에는 명시한 BEGIN 이 없으며 일부러 실패하며 끝난다', () => {
  for (const name of [`DEVLOG/migrations/${DATE}-office-together.sql`, `DEVLOG/verification/${DATE}-office-together-smoke.sql`, `DEVLOG/verification/${DATE}-office-together-rollback.sql`]) {
    assert.ok(existsSync(name), name);
    assert.ok(migration.includes(name), name);
  }
  for (const text of [migration, smoke, rollback]) {
    assert.doesNotMatch(text, /날짜>/, '날짜를 채우지 않은 자리');
    // 거래를 여닫는 문장이 없다: 한 묶음으로 실행되고, 실패하면 통째로 되돌려진다(BEGIN; 은 오류 때 잠금을 쥔 채 남는다).
    assert.doesNotMatch(code(text), /\bBEGIN\s*(?:;|TRANSACTION|WORK)|\bSTART\s+TRANSACTION\b|\bCOMMIT\b|\bROLLBACK\b/i);
  }
  // 기다리는 한도는 DO 앞에 건다: 이미 돌고 있는 문장 안에서 바꾼 statement_timeout 은 그 문장에 걸리지 않는다.
  assert.match(code(smoke).trimStart(), /^SET LOCAL lock_timeout = '3s';\nSET LOCAL statement_timeout = '45s';\s+DO \$smoke\$\n/);
  assert.equal((code(smoke).match(/_timeout\b/g) ?? []).length, 2);
  assert.match(smoke, /SET LOCAL ROLE anon;/);
  assert.match(code(smoke).trimEnd(), /RAISE EXCEPTION 'OFFICE SMOKE OK [^']*', long_id;\s*END \$smoke\$;$/);
  assert.doesNotMatch(code(smoke), /EXCEPTION WHEN OTHERS THEN NULL/i);
});

test('비밀값이 적혀 있지 않다: 세 글과 공용 규격에 열쇠 · 토큰 · 주소가 없다', () => {
  for (const text of [migration, smoke, rollback, read('src/shared/officeTogether.ts'), read('src/shared/officeLive.ts')]) {
    assert.doesNotMatch(text, /eyJ[A-Za-z0-9_-]{10,}|sb_(?:publishable|secret)_|https?:\/\/|\.supabase\.(?:co|in)/);
  }
});
