/**
 * 사무실 고양이의 기억(v1.183.0) — 사람마다의 사이 · 오늘의 우당탕탕 · 조절판 · 떨어뜨린 책상 물건.
 * - 서버 글 셋(DEVLOG/migrations/2026-12-23-office-cat.sql 과 확인 글 · 되돌리는 글)의 글자: 권한 · 거절 번호 · WHERE · 잠금의 차례 · 앱과 같은 숫자.
 * - 실행: 임시 PGlite 에 사무실의 앞 서버 글을 모두 깔고 돌린다(네트워크 없음). 같은 이야기(STORIES)를 진짜 서버 글과 미리보기의 가짜 서버
 *   (src/mocks/officeTogetherPreview.ts)가 함께 지나야 한다 — 규칙을 바꿀 때는 서버 글 → 이야기 → 가짜 서버 차례로 고친다.
 * - 메인의 통로(electron/officeServerStore.ts · officeServerIpc.ts)와 미리보기의 다리: 무엇을 보내고 무엇을 보내지 않으며 답을 어떻게 읽나.
 * 여기서 볼 수 없는 것: 두 접속이 같은 순간에 부르는 겹침(실행기는 접속이 하나다). 그래서 잠금은 글자로 쥔다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { build } from 'esbuild';
import { createOfficeTogetherBridge, createOfficeTogetherPreview } from '../src/mocks/officeTogetherPreview.ts';
import { OFFICE_CAT_GIFTS, OFFICE_CAT_MESS, OFFICE_CAT_POINTS, OFFICE_CAT_TUNE, parseOfficeCatMe, parseOfficeCatRead } from '../src/shared/officeCat.ts';
import { OFFICE_OWNER_USER_ID } from '../src/shared/officeTogether.ts';
import { togetherLayout } from './fixtures/office/together-cases.ts';

const NAME = '2026-12-23-office-cat';
const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const migration = (name: string) => read(`DEVLOG/migrations/${name}.sql`);
const MIGRATION = migration(NAME), SMOKE = read(`DEVLOG/verification/${NAME}-smoke.sql`), ROLLBACK = read(`DEVLOG/verification/${NAME}-rollback.sql`);
/** 주석을 뺀 글. */
const code = (text: string) => text.replace(/--[^\n]*/g, '');
const sql = code(MIGRATION);

const TABLES = ['office_cat_bonds', 'office_cat_state'];
const INNER = ['office_cat_number(JSONB, NUMERIC, NUMERIC, BOOLEAN)', 'office_cat_warm(DOUBLE PRECISION, TIMESTAMPTZ, TIMESTAMPTZ)', 'office_cat_me(TEXT)'];
const WRAPPERS = ['office_session_cat_read(TEXT)', 'office_session_cat_add(TEXT, JSONB)', 'office_session_cat_mess(TEXT, JSONB, INTEGER, INTEGER)', 'office_session_cat_tune(TEXT, JSONB)'];
const nameOf = (signature: string) => signature.slice(0, signature.indexOf('('));
function functionBody(text: string, name: string): string {
  const match = text.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?\\n(?:END )?\\$\\$;`));
  assert.ok(match, `${name} 정의가 있어야 한다`);
  return match[0];
}

// ─── 서버 글의 글자 ───

test('서버 글은 새것을 더하기만 한다: 만드는 것은 표 둘 · 함수 일곱뿐이고, 있던 표에는 바닥의 물건에만 적고 지운다', () => {
  const made = [...sql.matchAll(/\b(CREATE(?: OR REPLACE)?|ALTER)\s+(TABLE(?: IF NOT EXISTS)?|FUNCTION|TRIGGER|INDEX|POLICY|PUBLICATION|VIEW|SCHEMA|TYPE|SEQUENCE|ROLE|EXTENSION|DEFAULT PRIVILEGES)\s+([\w.%]+)/gi)].map((match) => `${match[1]} ${match[2]} ${match[3]}`);
  assert.deepEqual(made, [
    ...TABLES.map((table) => `CREATE TABLE IF NOT EXISTS public.${table}`), 'ALTER TABLE public.%I',
    ...[...INNER, ...WRAPPERS].map((signature) => `CREATE OR REPLACE FUNCTION public.${nameOf(signature)}`),
  ]);
  assert.doesNotMatch(sql, /\b(?:DROP|TRUNCATE|REFERENCES|PUBLICATION|TRIGGER|POLICY)\b|realtime\./i, '신호도 정책도 users 를 가리키는 FK 도 없다');
  const written = [...sql.matchAll(/\b(INSERT INTO|DELETE FROM|(?<!FOR |DO )UPDATE)\s+(public\.\w+)/g)].map((match) => `${match[1]} ${match[2].replace('public.', '')}`);
  assert.deepEqual([...new Set(written)].sort(), ['DELETE FROM office_loose', 'INSERT INTO office_cat_bonds', 'INSERT INTO office_cat_state', 'INSERT INTO office_loose', 'UPDATE office_cat_bonds', 'UPDATE office_cat_state']);
  assert.match(functionBody(sql, 'office_session_cat_mess'), /ON CONFLICT \(owner_id, kind, x, z\) DO NOTHING;/, '이미 나와 있는 것을 옮기지 않는다');
  for (const name of ['office_cat_me', 'office_session_cat_read']) assert.doesNotMatch(functionBody(sql, name), /\b(?:INSERT|UPDATE|DELETE)\b/, `${name}: 읽기는 표를 고치지 않는다`);
});

test('서버 글: 표 둘은 권한을 거두고, 세션 토큰 래퍼 넷만 연다 — 조절판은 주인만, 누구라고 주장하는 인자가 없다', () => {
  const tables = sql.slice(sql.indexOf('FOREACH table_name'), sql.indexOf('CREATE OR REPLACE FUNCTION'));
  assert.match(tables, /IN ARRAY ARRAY\['office_cat_bonds', 'office_cat_state'\] LOOP/);
  for (const line of ["'ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY'", "'REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC'", "'REVOKE ALL PRIVILEGES ON TABLE public.%I FROM %I'"]) assert.ok(tables.includes(line), line);
  assert.ok(tables.includes("ARRAY['anon', 'authenticated']"));
  for (const signature of WRAPPERS) {
    const body = functionBody(sql, nameOf(signature));
    assert.match(body, /LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS/, signature);
    assert.match(body, /^CREATE OR REPLACE FUNCTION public\.\w+\(p_session_token TEXT\b/, signature);
    assert.ok(body.includes(`public.office_person(p_session_token, ${/_tune\(/.test(signature)});`), signature);
    assert.equal((body.match(/office_person\(/g) ?? []).length, 1, signature);
    assert.doesNotMatch(body, /p_user_id|p_actor/, signature);
  }
  for (const signature of INNER) assert.match(functionBody(sql, nameOf(signature)), /SECURITY INVOKER SET search_path = public, pg_temp AS/, signature);
  assert.doesNotMatch(sql, /public\.users\b/, 'users 를 직접 읽지 않는다');
  const grants = sql.slice(sql.indexOf('FOREACH signature IN ARRAY'));
  assert.deepEqual([...grants.matchAll(/'public\.(office_\w+\([^)]*\))'/g)].map((match) => match[1]), [...INNER, ...WRAPPERS]);
  assert.match(grants, /EXECUTE 'REVOKE ALL ON FUNCTION ' \|\| signature \|\| ' FROM PUBLIC';/);
  assert.match(grants, /IF signature LIKE 'public\.office_session_%' THEN EXECUTE format\('GRANT EXECUTE ON FUNCTION %s TO %I', signature, role_name\); END IF;/);
  assert.equal((sql.match(/\bGRANT\b/g) ?? []).length, 1);
  assert.match(MIGRATION, /NOTIFY pgrst, 'reload schema';\n$/);
});

test('서버 글: 거절은 22023 뿐이고(42501 은 앱이 명단에서 빠진 것으로 읽는다), 고치고 지우는 문장마다 WHERE 가 있으며, 운영(17)에 없는 문법이 없다', () => {
  const codes = [...sql.matchAll(/ERRCODE = '(\w+)'/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(codes)], ['22023']);
  assert.equal((sql.match(/RAISE EXCEPTION/g) ?? []).length, codes.length, '거절마다 번호가 있다');
  for (const text of [MIGRATION, SMOKE, ROLLBACK]) {
    assert.doesNotMatch(text, /40001|40P01|serialization_failure|deadlock_detected/i);
    // 서버 API 의 접속에는 safeupdate 가 실려 있어 함수 안에서도 WHERE 없는 것은 거절된다. 괄호 안의 WHERE 는 그 문장의 것이 아니다.
    for (const [, statement] of code(text).matchAll(/((?:\bDELETE FROM|(?<!FOR |DO )\bUPDATE)\s+public\.[^;]*);/g)) {
      let own = statement;
      while (/\([^()]*\)/.test(own)) own = own.replace(/\([^()]*\)/g, '');
      assert.match(own, /\bWHERE\b/, statement);
    }
    assert.doesNotMatch(code(text), /\buuidv7\(|\buuidv4\(|\buuid_extract|\bcasefold\(|\barray_sort\(|\barray_reverse\(|\bcrc32c?\(|\bRETURNING\s+(?:WITH\b|old\.|new\.)|\bVIRTUAL\b|\bNOT ENFORCED\b|\bWITHOUT OVERLAPS\b|\bPERIOD\b|\bgamma\(/i);
    assert.doesNotMatch(text, /eyJ[A-Za-z0-9_-]{10,}|sb_(?:publishable|secret)_|https?:\/\/|\.supabase\.(?:co|in)/, '비밀값이 없다');
  }
});

test('서버 글의 숫자가 앱의 것과 같다: 점수와 하루 한도 · 한 번에 싣는 줄과 바닥의 수 · 조절판의 처음 값 · 선물 여덟', () => {
  const { pet, call, gift, lap, day } = OFFICE_CAT_POINTS, kinds = [pet, call, gift, lap];
  const add = functionBody(sql, 'office_session_cat_add'), mess = functionBody(sql, 'office_session_cat_mess');
  assert.ok(add.includes(`v_each CONSTANT INTEGER[] := ARRAY[${kinds.map(({ each }) => each).join(', ')}];`));
  assert.ok(add.includes(`v_most CONSTANT INTEGER[] := ARRAY[${kinds.map(({ most }) => most).join(', ')}];`));
  assert.ok(add.includes(`v_cap CONSTANT INTEGER := ${day};`));
  assert.ok(add.includes(`jsonb_array_length(p_done->'got') <= ${OFFICE_CAT_GIFTS.length}`) && add.includes(`office_cat_number(e.v, 0, ${OFFICE_CAT_GIFTS.length - 1}, true)`));
  assert.ok(sql.includes(`CHECK (cardinality(gifts) = ${OFFICE_CAT_GIFTS.length} AND`) && sql.includes(`DEFAULT '{${OFFICE_CAT_GIFTS.map(() => 0).join(',')}}'`));
  assert.ok(mess.includes(`v_rows CONSTANT INTEGER := ${OFFICE_CAT_MESS.rows}; v_floor CONSTANT INTEGER := ${OFFICE_CAT_MESS.floor};`));
  assert.ok(mess.includes("s.used_at > v_now - interval '25 minutes'"));
  assert.ok(sql.includes(`tune       INTEGER[] NOT NULL DEFAULT '{${OFFICE_CAT_TUNE.join(',')}}'`) && functionBody(sql, 'office_session_cat_read').includes(`'[${OFFICE_CAT_TUNE.join(', ')}]'::JSONB`));
  assert.match(functionBody(sql, 'office_cat_warm'), /power\(0\.5::DOUBLE PRECISION, .*\) \/ 604800\)/);
  assert.ok(functionBody(sql, 'office_session_cat_read').includes('WHERE near.warm >= 0.05 ORDER BY near.warm DESC, near.user_id LIMIT 3'));
  // 바닥의 물건은 사람이 던질 때(office_session_loose_set)와 같은 잠금 · 같은 이름의 모양이고, 고양이의 한도는 사람의 마흔보다 작다.
  const loose = functionBody(code(migration('2026-12-16-office-desk-fun')), 'office_session_loose_set');
  for (const same of ["pg_advisory_xact_lock(hashtext('public.office_loose'));", "~ '^[a-z][a-z0-9-]{0,23}$'", 'DELETE FROM public.office_loose l WHERE l.day < v_today;']) assert.ok(loose.includes(same) && mess.includes(same), same);
  assert.ok(OFFICE_CAT_MESS.floor < Number(/>= (\d+)\n/.exec(loose)?.[1]));
});

test('서버 글의 잠금: 바닥의 물건 → 오늘의 줄, 쥔 뒤에 시각을 읽고, 그 뒤에만 적는다', () => {
  assert.match(sql.trimStart(), /^SET LOCAL lock_timeout = '5s';\nSET LOCAL statement_timeout = '45s';\n/);
  const inOrder = (name: string, marks: string[]) => {
    const body = functionBody(sql, name), at = marks.map((mark) => body.indexOf(mark));
    assert.ok(at.every((one) => one > 0), `${name}: ${marks[at.indexOf(-1)] ?? ''}`);
    assert.deepEqual([...at].sort((a, b) => a - b), at, name);
  };
  inOrder('office_session_cat_mess', [
    "ERRCODE = '22023'", "PERFORM pg_advisory_xact_lock(hashtext('public.office_loose'));", 'SELECT * INTO s FROM public.office_cat_state WHERE id = 1 FOR UPDATE;', 'v_now := clock_timestamp();',
    "RETURN jsonb_build_object('ok', false, 'n', 0);", 'UPDATE public.office_cat_state SET', 'DELETE FROM public.office_loose l WHERE l.day < v_today;', 'INSERT INTO public.office_loose(',
  ]);
  inOrder('office_session_cat_add', ["ERRCODE = '22023'", 'ON CONFLICT (user_id) DO NOTHING;', 'WHERE t.user_id = v_user FOR UPDATE;', 'v_now := clock_timestamp();', 'UPDATE public.office_cat_bonds t']);
  // 바닥의 물건을 쥐는 것은 한 번뿐이고, 오늘의 줄을 쥔 채 바닥을 쥐러 가는 함수가 없다.
  assert.equal(sql.split('pg_advisory_xact_lock').length - 1, 1);
  assert.doesNotMatch(functionBody(sql, 'office_session_cat_tune'), /office_loose/);
});

test('세 글이 서로의 이름을 맞게 적고 BEGIN · COMMIT 이 없다: 확인 글은 일부러 실패하며 끝나고, 되돌리는 글은 만든 것만 빠짐없이 지운다', () => {
  for (const name of [`DEVLOG/migrations/${NAME}.sql`, `DEVLOG/verification/${NAME}-smoke.sql`, `DEVLOG/verification/${NAME}-rollback.sql`]) {
    assert.ok(existsSync(new URL(`../${name}`, import.meta.url)) && MIGRATION.includes(name), name);
  }
  for (const text of [MIGRATION, SMOKE, ROLLBACK]) assert.doesNotMatch(code(text), /\bBEGIN\s*(?:;|TRANSACTION|WORK)|\bSTART\s+TRANSACTION\b|\bCOMMIT\b|\bROLLBACK\b/i);
  assert.match(code(SMOKE).trimStart(), /^SET LOCAL lock_timeout = '3s';\nSET LOCAL statement_timeout = '45s';\s+DO \$smoke\$\n/);
  assert.match(SMOKE, /SET LOCAL ROLE anon;/);
  assert.match(SMOKE, /RAISE EXCEPTION 'OFFICE CAT SMOKE OK — 모두 되돌린다';\nEND \$smoke\$;\n$/);
  const dropped = [...code(ROLLBACK).matchAll(/DROP (FUNCTION|TABLE) IF EXISTS public\.([^;]+);/g)].map((match) => match[2]);
  assert.deepEqual([...dropped].sort(), [...TABLES, ...INNER, ...WRAPPERS].sort());
  assert.equal((code(ROLLBACK).match(/\bDROP\b/g) ?? []).length, dropped.length);
  assert.doesNotMatch(code(ROLLBACK), /\bCASCADE\b/i);
});

// ─── 두 서버: 진짜 서버 글(PGlite)과 미리보기의 가짜 ───

const DAY = 86_400_000, MINUTE = 60_000, NOON = Date.parse('2026-12-23T03:00:00Z'); // 한국 시각 낮 12시
/** 캐럴은 명단 밖이다. */
const USERS = { owner: OFFICE_OWNER_USER_ID, alice: 'alice', bob: 'bob', carol: 'carol' } as const;
type Who = keyof typeof USERS;
const OWNER = USERS.owner;
const WHY: Record<string, string> = { 42501: 'denied', 22023: 'refused', PT409: 'conflict' };

interface World {
  /** 서버 함수 하나(office_session_ 뒤의 이름). 되면 답, 아니면 { why, message }. */
  call(name: string, who: Who, ...args: unknown[]): Promise<any>;
  /** 같은 날 안에서 몇 분이 · 며칠이 지난다. */
  minutes(count: number): Promise<void>;
  days(count: number): Promise<void>;
  now(): number;
  /** 지금까지 나간 신호의 수. */
  signals(): Promise<number>;
  /** 고양이의 기억과 바닥을 처음으로, 앨리스와 밥은 명단에, 장난 받지 않기는 끔. */
  fresh(): Promise<void>;
  close(): Promise<void>;
}

const tokenOf = (who: string) => String(Object.keys(USERS).indexOf(who) + 1).repeat(64);
/** 고양이의 글 앞까지 깔린 서버: 역할 · users · 세션 · 실시간 보내기 · 사무실의 앞 서버 글 모두. */
async function boot(): Promise<PGlite> {
  // 서울의 자정이 코앞이면 지나서 시작한다 — 시험하는 도중에 날이 바뀌지 않게.
  const left = DAY - (Date.now() + 9 * 3_600_000) % DAY;
  if (left < MINUTE) await new Promise((wake) => setTimeout(wake, left + 100));
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon,authenticated,service_role;
      CREATE TABLE public.users(id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT DEFAULT 'user', password TEXT, slack_id TEXT, hire_date TEXT, birthday TEXT,
        is_initial_password BOOLEAN, created_at TIMESTAMPTZ DEFAULT now(), is_compositor BOOLEAN, is_acting_supervisor BOOLEAN);
      CREATE SCHEMA realtime; CREATE TABLE realtime.messages(payload JSONB,event TEXT,topic TEXT,private BOOLEAN);
      CREATE FUNCTION realtime.send(payload JSONB,event TEXT,topic TEXT,private BOOLEAN) RETURNS VOID LANGUAGE SQL AS 'INSERT INTO realtime.messages VALUES(payload,event,topic,private)';`);
    const auth = migration('2026-09-05-app-sessions-gantt-auth');
    await db.exec(auth.slice(0, auth.indexOf('-- ── 4)')));
    await db.exec('REVOKE ALL ON FUNCTION public.app_session_user_id(text) FROM PUBLIC,anon,authenticated');
    for (const [who, id] of Object.entries(USERS)) {
      await db.query("INSERT INTO users(id,name,role) VALUES($1,$1,'admin')", [id]);
      await db.query("INSERT INTO app_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')", [createHash('sha256').update(tokenOf(who)).digest('hex'), id]);
    }
    for (const name of ['11-office-notes', '14-office-together', '15-office-titles', '15-office-desk-fine', '16-office-desk-fun', '17-office-doodle-fine', '17-office-sticky-place', '18-office-guest-art',
      '19-office-sticky-retention', '20-office-kit', '20-office-noprank', '21-office-aquarium']) await db.exec(migration(`2026-12-${name}`));
    return db;
  } catch (error) { await db.close(); throw error; }
}
/** 객체와 배열은 JSONB 로 간다. */
const jsonb = (value: unknown) => (typeof value === 'object' && value !== null ? JSON.stringify(value) : value);
const layoutSave = () => [0, randomUUID(), null, 1, togetherLayout(1), [], null];

async function database(): Promise<World & { db: PGlite }> {
  const db = await boot();
  /** DB 의 주인으로. 부르기는 늘 anon 이다. */
  const owned = async (text: string) => { await db.exec('RESET ROLE'); try { return await db.exec(text); } finally { await db.exec('SET ROLE anon'); } };
  const call: World['call'] = async (name, who, ...args) => {
    const values = [tokenOf(who), ...args.map(jsonb)];
    try {
      return ((await db.query(`SELECT public.office_session_${name}(${values.map((_, at) => `$${at + 1}`).join(', ')}) AS value`, values)).rows[0] as { value: unknown }).value;
    } catch (error) { const { code: number, message } = error as { code: string; message: string }; return { why: WHY[number] ?? number, message }; }
  };
  await db.exec(MIGRATION);
  await db.exec('SET ROLE anon');
  await call('scene_save', 'owner', ...layoutSave());
  return {
    db, call, now: Date.now,
    // 시계를 밀 수 없으므로 적힌 때를 당긴다.
    minutes: async (count) => { await owned(`UPDATE office_cat_state SET used_at = used_at - interval '${count} minutes'; UPDATE office_cat_bonds SET warm_at = warm_at - interval '${count} minutes';`); },
    days: async (count) => {
      await owned(`UPDATE office_cat_state SET day = day - ${count}, used_at = used_at - interval '${count} days'; UPDATE office_cat_bonds SET day = day - ${count}, warm_at = warm_at - interval '${count} days';
        UPDATE office_loose SET day = day - ${count};`);
    },
    signals: async () => ((await owned('SELECT count(*)::INTEGER AS sent FROM realtime.messages'))[0].rows[0] as { sent: number }).sent,
    fresh: async () => {
      await owned("DELETE FROM office_cat_bonds; DELETE FROM office_loose; UPDATE office_cat_state SET used = 0, used_at = NULL, spilled = 0, tune = DEFAULT, day = DEFAULT; UPDATE office_people SET noprank = false;");
      for (const id of [USERS.alice, USERS.bob]) await call('viewer_set', 'owner', id, true);
    },
    close: () => db.close(),
  };
}

function memory() {
  const values = new Map<string, string>();
  return { get length() { return values.size; }, key: (at: number) => [...values.keys()][at] ?? null, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, text: string) => { values.set(key, text); }, removeItem: (key: string) => { values.delete(key); } };
}
function preview(): World & { server(): ReturnType<typeof createOfficeTogetherPreview> } {
  let clock = NOON, sent = 0, server!: ReturnType<typeof createOfficeTogetherPreview>;
  const call: World['call'] = async (name, who, ...args) => {
    const me = USERS[who], does: Record<string, (...args: any[]) => Promise<any>> = {
      cat_read: server.catRead, cat_add: server.catAdd, cat_mess: server.catMess, cat_tune: server.catTune, loose_set: server.looseSet, noprank_set: server.noprankSet, viewer_set: server.viewerSet, sync: server.sync,
    };
    const answer = await does[name](me, ...args);
    return answer.ok ? answer.value : { why: answer.why, message: answer.message };
  };
  return {
    call, now: () => clock, server: () => server, signals: async () => sent,
    minutes: async (count) => { clock += count * MINUTE; }, days: async (count) => { clock += count * DAY; },
    fresh: async () => {
      const shared = memory();
      clock = NOON;
      server = createOfficeTogetherPreview({ users: () => Object.values(USERS).map((id) => ({ id, name: id })), owner: OWNER, storage: () => shared, locks: null, openChannel: () => ({ postMessage: () => { sent++; }, addEventListener: () => undefined }), now: () => clock });
      const [expected, requestId, unanswered, format, layout, arts, drop] = layoutSave();
      assert.equal((await server.sceneSave(OWNER, { expected, requestId, unanswered, format, layout, arts, drop } as never)).ok, true);
      for (const id of [USERS.alice, USERS.bob]) await call('viewer_set', 'owner', id, true);
    },
    close: async () => undefined,
  };
}

// ─── 이야기 ───

const NONE = { points: 0, warm: 0, today: [0, 0, 0, 0], gifts: OFFICE_CAT_GIFTS.map(() => 0) };
const gifts = (...got: number[]) => NONE.gifts.map((_, at) => got.filter((one) => one === at).length);
const done = (over: Record<string, unknown> = {}) => ({ pet: 0, call: 0, lap: 0, got: [], ...over });
const EVERYTHING = { pet: 5, call: 2, lap: 1, got: [3] };
/** 정은 둘째 자리까지 견준다(시험이 도는 동안에도 아주 조금씩 준다). */
const round = (value: number) => Math.round(value * 100) / 100 + 0;
/** 내 줄: 앱의 읽기를 하나도 잃지 않고 지나야 한다. */
function meOf(answer: any) {
  assert.deepEqual(parseOfficeCatMe(answer), answer);
  return { ...answer, warm: round(answer.warm) };
}
const add = async (world: World, who: Who, over: Record<string, unknown>) => meOf(await world.call('cat_add', who, done(over)));
/** 읽기의 답. usedAt 은 몇 분 전인가(ago)로 본다. */
async function pageOf(world: World, who: Who) {
  const answer = await world.call('cat_read', who);
  assert.deepEqual(parseOfficeCatRead(answer), answer);
  const { now, usedAt, me, best, top, ...rest } = answer;
  assert.ok(Math.abs(now - world.now()) < MINUTE, '서버의 지금');
  for (const one of top) assert.deepEqual(Object.keys(one).sort(), ['id', 'warm'], '남의 점수와 선물은 싣지 않는다');
  return { ...rest, ago: usedAt === null ? null : Math.round((now - usedAt) / MINUTE), me: meOf(me), best: round(best), top: top.map((one: any) => `${one.id} ${round(one.warm)}`) };
}
const FIRST = { me: NONE, best: 0, top: [], used: 0, ago: null, spilled: 0, tune: [...OFFICE_CAT_TUNE] };

/** 떨어뜨리는 줄과 제자리로 돌리는 줄(책상에 적힌 z 는 늘 0). */
const drop = (o: string, k: string, x: number, ax = 1, az = 1) => ({ o, k, x, z: 0, ax, az });
const home = (o: string, k: string, x: number) => ({ o, k, x, z: 0 });
const mugs = (from: number, count: number) => Array.from({ length: count }, (_, at) => drop('alice', 'mug', from + at));
/** 바닥의 물건: 옛 앱도 쓰는 맞추기(office_session_sync)로 본다. */
const floorOf = async (world: World) => ((await world.call('sync', 'bob', { loose: true })).loose as unknown[][]).map((row) => row.join(' ')).sort();
const OK = (n: number) => ({ ok: true, n }), LATE = { ok: false, n: 0 };

/** 모양이 어긋난 것: 두 서버가 거절하고, 메인은 서버에 보내지도 않는다. */
const ROW = { o: 'alice', k: 'mug', x: 0, z: 0 };
const BAD_DONE: unknown[] = [
  null, [], {}, done({ pet: -1 }), done({ call: 101 }), done({ lap: 1.5 }), done({ pet: '1' }), done({ pet: null }), done({ got: null }), done({ got: {} }), done({ got: [8] }), done({ got: [-1] }), done({ got: [0.5] }), done({ got: ['0'] }),
  done({ got: Array(9).fill(0) }),
];
const BAD_MESS: [rows: unknown, index?: unknown, count?: unknown][] = [
  [null], [{}], [[1]], [[null]], [[{ ...ROW, o: '' }]], [[{ ...ROW, o: 1 }]], [[{ ...ROW, k: 'Mug' }]], [[{ ...ROW, k: 'm'.repeat(25) }]], [[{ ...ROW, x: 65 }]], [[{ ...ROW, z: -65 }]], [[{ ...ROW, x: 0.5 }]], [[{ ...ROW, x: '0' }]],
  [[{ ...ROW, ax: 1 }]], [[{ ...ROW, az: 1 }]], [[{ ...ROW, ax: 1, az: 1089 }]], [[{ ...ROW, ax: '1', az: 1 }]], [[drop('alice', 'mug', 1), { ...ROW, ax: 1 }]], [mugs(0, 13)],
  [[], 0, 1], [[], 100, 1], [[], 1, -1], [[], 1, 13], [[], 1, null], [[], null, 1],
];
const BAD_TUNE: unknown[] = [null, {}, [3, 3, 3], [3, 3, 3, 2, 2], [3, 3, 3, 5], [3, 3, 3, -1], [3, 3, 3, 0.5], [3, 3, 3, '2'], [3, 3, 3, null]];

const STORIES: [title: string, run: (world: World) => Promise<void>][] = [
  ['처음: 줄이 없는 사람은 모두 0 이고, 읽거나 빈 것을 더해도 아무것도 생기지 않는다', async (world) => {
    assert.deepEqual(await pageOf(world, 'alice'), FIRST);
    assert.deepEqual(await add(world, 'alice', {}), NONE);
    assert.deepEqual(await pageOf(world, 'owner'), FIRST);
  }],
  ['더하기: 갈래마다의 한도와 하루 10점에서 멈추고, 넘은 몫은 조용히 버린다 · 선물은 하루에 하나', async (world) => {
    assert.deepEqual(await add(world, 'alice', { pet: 2, got: [3] }), { points: 4, warm: 4, today: [2, 0, 1, 0], gifts: gifts(3) });
    for (const turn of ['넘치게', '또']) assert.deepEqual(await add(world, 'alice', { pet: 100, call: 100, lap: 100, got: [4, 5] }), { points: 10, warm: 10, today: [5, 2, 1, 1], gifts: gifts(3) }, turn);
    assert.deepEqual((await pageOf(world, 'alice')).me.points, OFFICE_CAT_POINTS.day);
    // 한 갈래만 많이 해도 그 갈래의 몫뿐이다. 네 갈래의 몫을 더하면 하루 한도보다 크다 — 위의 10 은 한도에서 멈춘 것이다.
    let sum = 0;
    for (const [at, [kind, over]] of ([['pet', { pet: 9 }], ['call', { call: 9 }], ['gift', { got: [1, 1, 2] }], ['lap', { lap: 9 }]] as const).entries()) {
      const { each, most } = OFFICE_CAT_POINTS[kind], now = await add(world, 'bob', over);
      sum += each * most;
      assert.deepEqual([now.points, now.today], [sum, NONE.today.map((_, one) => (one === at ? most : 0))], kind);
      await world.days(1);
    }
    assert.ok(sum > OFFICE_CAT_POINTS.day);
    assert.deepEqual((await pageOf(world, 'bob')).me.gifts, gifts(1), '첫 선물 하나만 센다');
  }],
  ['요즘 정: 이레에 절반으로 줄고, 점수와 선물은 줄지 않으며, 다음 날의 몫은 새로 센다', async (world) => {
    await add(world, 'alice', EVERYTHING);
    await world.days(7);
    assert.deepEqual((await pageOf(world, 'alice')).me, { points: 10, warm: 5, today: [0, 0, 0, 0], gifts: gifts(3) });
    assert.deepEqual(await add(world, 'alice', { pet: 1, got: [3] }), { points: 13, warm: 8, today: [1, 0, 1, 0], gifts: gifts(3, 3) }, '줄어든 정에 더한다');
    await world.days(14);
    assert.deepEqual((await pageOf(world, 'alice')).me, { points: 13, warm: 2, today: [0, 0, 0, 0], gifts: gifts(3, 3) });
    await world.days(5_000);
    assert.equal((await pageOf(world, 'alice')).me.warm, 0, '아주 오래되어도 오류가 아니다');
  }],
  ['요즘 제일 좋아하는 사람 셋: 큰 순서로, 들어올 수 있는 사람만, 아주 작은 정은 뺀다', async (world) => {
    await add(world, 'alice', EVERYTHING);
    await add(world, 'bob', { pet: 3 });
    await add(world, 'owner', { pet: 4, call: 2 });
    const all = { best: 10, top: ['alice 10', `${OWNER} 6`, 'bob 3'] }, seen = async (who: Who) => { const { best, top } = await pageOf(world, who); return { best, top }; };
    assert.deepEqual(await seen('bob'), all);
    await world.call('viewer_set', 'owner', 'alice', false);
    assert.deepEqual(await seen('bob'), { best: 6, top: [`${OWNER} 6`, 'bob 3'] }, '명단에서 빠진 사람은 세지 않는다');
    await world.call('viewer_set', 'owner', 'alice', true);
    assert.deepEqual(await seen('alice'), all, '돌아오면 기억은 그대로다');
    await world.days(42);
    assert.deepEqual(await seen('alice'), { best: 0.16, top: ['alice 0.16', `${OWNER} 0.09`] });
  }],
  ['떨어뜨리기와 제자리로: 명단 밖 · 장난 받지 않기 · 이미 나와 있는 것은 그 줄만 건너뛴다', async (world) => {
    const mess = (...rows: unknown[]) => world.call('cat_mess', 'alice', rows);
    assert.deepEqual(await mess(drop('alice', 'mug', 0, 3.456, 4), drop(OWNER, 'cup', 1, -5, 6.1), drop('carol', 'mug', 0), drop('nobody', 'mug', 0), drop('alice', 'mug', 0, 9, 9)), OK(2));
    const two = ['alice mug 0 0 3.46 4', `${OWNER} cup 1 0 -5 6.1`].sort();
    assert.deepEqual(await floorOf(world), two, '옛 앱도 다음 맞추기에 바닥에 있는 것으로 본다');
    assert.deepEqual(await mess(drop('alice', 'mug', 0, 9, 9)), OK(0));
    assert.deepEqual(await floorOf(world), two, '이미 나와 있는 것은 옮기지 않는다');
    // 사람이 던져 둔 것도 옮기지 않지만, 제자리로는 돌린다. 장난 받지 않기를 켠 사람의 것은 떨어뜨리지 않고, 제자리로 돌리기는 가리지 않는다.
    assert.deepEqual(await world.call('loose_set', 'bob', 'bob', 'cup', 2, 0, 7, 8), { ok: true });
    assert.deepEqual(await mess(drop('bob', 'cup', 2)), OK(0));
    await world.call('noprank_set', 'bob', 'bob', true);
    assert.deepEqual(await mess(drop('bob', 'mug', 0)), OK(0));
    assert.deepEqual(await floorOf(world), [...two, 'bob cup 2 0 7 8'].sort());
    assert.deepEqual(await mess(home('bob', 'cup', 2), home('bob', 'cup', 2), home('alice', 'none', 0), home('carol', 'mug', 0)), OK(1), '바닥에 있던 것만 센다');
    assert.deepEqual(await floorOf(world), two);
    // 한 번에 떨어뜨리고 돌리면 적힌 차례대로다. 고양이가 떨어뜨린 것을 사람이 다시 옮기고 집는 것은 전과 같다.
    assert.deepEqual(await mess(drop('alice', 'pen', 5), home('alice', 'pen', 5)), OK(2));
    assert.deepEqual(await world.call('loose_set', 'bob', 'alice', 'mug', 0, 0, 2, 2), { ok: true });
    assert.deepEqual(await world.call('loose_set', 'bob', OWNER, 'cup', 1, 0, null, null), { ok: true });
    assert.deepEqual(await floorOf(world), ['alice mug 0 0 2 2']);
  }],
  ['바닥에 스물여덟이 나와 있으면 더 떨어뜨리지 않는다: 사람은 마흔까지 던지고, 다음 날이면 모두 제자리다', async (world) => {
    const counts: number[] = [];
    for (const from of [0, 12, 24]) counts.push((await world.call('cat_mess', 'alice', mugs(from, OFFICE_CAT_MESS.rows))).n);
    assert.deepEqual(counts, [12, 12, 4]);
    for (let at = 0; at < 12; at++) assert.deepEqual(await world.call('loose_set', 'bob', 'bob', 'cup', at, 0, 1, 1), { ok: true }, `${at}`);
    assert.deepEqual(await world.call('loose_set', 'bob', 'bob', 'cup', 12, 0, 1, 1), { why: 'refused', message: '오늘은 바닥에 더 둘 수 없어요.' });
    assert.deepEqual(await world.call('cat_mess', 'bob', mugs(40, 1)), OK(0));
    // 치운 만큼만 자리가 난다. 받아 주지 않아도 오류가 아니다.
    assert.deepEqual(await world.call('cat_mess', 'bob', Array.from({ length: 12 }, (_, at) => home('bob', 'cup', at))), OK(12));
    assert.equal((await floorOf(world)).length, OFFICE_CAT_MESS.floor);
    assert.deepEqual(await world.call('cat_mess', 'bob', mugs(40, 1)), OK(0));
    assert.deepEqual(await world.call('cat_mess', 'bob', [home('alice', 'mug', 0), ...mugs(40, 2)]), OK(2));
    await world.days(1);
    assert.deepEqual(await floorOf(world), []);
    assert.deepEqual(await world.call('cat_mess', 'bob', mugs(0, 12)), OK(12), '어제의 스물여덟은 세지 않는다');
    assert.equal((await floorOf(world)).length, 12);
  }],
  ['우당탕탕: 번호마다 한 번, 25분에 한 번 — 받아 주지 않으면 물건도 적지 않고, 날이 바뀌면 처음부터다', async (world) => {
    const crash = (who: Who, index: number, count: number, ...rows: unknown[]) => world.call('cat_mess', who, rows, index, count), today = async () => { const { used, ago, spilled } = await pageOf(world, 'bob'); return [used, ago, spilled]; };
    assert.deepEqual(await crash('alice', 2, 7), OK(0), '빈 목록도 된다 — 잡동사니만 날렸다');
    assert.deepEqual(await today(), [2, 0, 7]);
    for (const index of [1, 2, 3]) assert.deepEqual(await crash('bob', index, 3, drop('alice', 'late', index)), LATE, `${index}`);
    await world.minutes(24);
    assert.deepEqual(await crash('bob', 3, 3, drop('alice', 'late', 0)), LATE);
    assert.deepEqual([await floorOf(world), await today()], [[], [2, 24, 7]]);
    // 번호가 없는 것(툭툭 · 제자리로)은 우당탕탕과 상관없다.
    assert.deepEqual(await world.call('cat_mess', 'bob', mugs(0, 1)), OK(1));
    await world.minutes(1);
    assert.deepEqual(await crash('bob', 2, 3), LATE, '쓴 번호는 25분이 지나도 다시 내주지 않는다');
    assert.deepEqual(await crash('bob', 4, 3, drop('alice', 'late', 0), drop('carol', 'late', 0)), OK(1));
    assert.deepEqual([await floorOf(world), await today()], [['alice late 0 0 1 1', 'alice mug 0 0 1 1'], [4, 0, 10]]);
    await world.days(1);
    assert.deepEqual(await today(), [0, null, 0]);
    assert.deepEqual(await crash('alice', 1, 0), OK(0), '어제 마지막에 친 때는 상관없다');
    assert.deepEqual(await today(), [1, 0, 0]);
  }],
  ['조절판: 주인만 바꾸고 모두가 읽으며, 오늘의 수와 따로다 — 날이 바뀌어도 남는다', async (world) => {
    assert.equal((await world.call('cat_tune', 'alice', [0, 0, 0, 0])).why, 'denied');
    await world.call('cat_mess', 'alice', [], 1, 2);
    assert.deepEqual(await world.call('cat_tune', 'owner', [0, 1, 2, 4]), { ok: true, tune: [0, 1, 2, 4] });
    const now = await pageOf(world, 'alice');
    assert.deepEqual([now.tune, now.used, now.spilled], [[0, 1, 2, 4], 1, 2]);
    await world.days(1);
    assert.deepEqual(await pageOf(world, 'bob'), { ...FIRST, tune: [0, 1, 2, 4] });
    await world.call('cat_mess', 'alice', [], 1, 2);
    assert.deepEqual((await pageOf(world, 'bob')).tune, [0, 1, 2, 4]);
  }],
  ['모양이 어긋난 것은 통째로 거절하고 아무것도 남기지 않는다 · 명단 밖의 사람은 넷 다 볼 수 없다 · 신호는 하나도 없다', async (world) => {
    const before = await world.signals(), refused = (message: string) => ({ why: 'refused', message });
    for (const [at, bad] of BAD_DONE.entries()) assert.deepEqual(await world.call('cat_add', 'alice', bad), refused('고양이에게 한 일의 모양이 올바르지 않아요.'), `더하기 ${at}`);
    for (const [at, bad] of BAD_MESS.entries()) assert.deepEqual(await world.call('cat_mess', 'alice', ...bad), refused('고양이가 어지른 것의 모양이 올바르지 않아요.'), `어지르기 ${at}`);
    for (const [at, bad] of BAD_TUNE.entries()) assert.deepEqual(await world.call('cat_tune', 'owner', bad), refused('고양이의 빈도는 다섯 단계 가운데에서 골라 주세요.'), `조절판 ${at}`);
    assert.deepEqual([await pageOf(world, 'alice'), await floorOf(world)], [FIRST, []]);
    for (const [name, ...args] of [['cat_read'], ['cat_add', done({ pet: 1 })], ['cat_mess', mugs(0, 1), 1, 1], ['cat_tune', [1, 1, 1, 1]]] as const) assert.equal((await world.call(name, 'carol', ...args)).why, 'denied', name);
    assert.deepEqual([await pageOf(world, 'alice'), await floorOf(world)], [FIRST, []]);
    await add(world, 'alice', EVERYTHING);
    await world.call('cat_mess', 'alice', mugs(0, 2), 1, 2);
    await world.call('cat_tune', 'owner', [1, 1, 1, 1]);
    assert.equal(await world.signals(), before, '남의 PC 를 깨우지 않는다');
  }],
];

test('가짜 서버(미리보기): 이야기 전부', async (t) => {
  const world = preview();
  for (const [title, run] of STORIES) await t.test(title, async () => { await world.fresh(); await run(world); });
});

test('진짜 서버 글(PGlite): 이야기 전부, 그리고 메인의 통로가 그 서버를 그대로 부른다', async (t) => {
  const world = await database();
  try {
    for (const [title, run] of STORIES) await t.test(title, async () => { await world.fresh(); await run(world); });
    await t.test('메인의 통로: 이름 붙인 인자로 부르고 답을 읽는다(서버 API 와 같은 길)', async () => {
      await world.fresh();
      const { createOfficeServerStore } = await main();
      const rpc = async (name: string, args: Record<string, unknown>) => {
        const keys = Object.keys(args);
        try { return { data: ((await world.db.query(`SELECT public.${name}(${keys.map((key, at) => `${key} => $${at + 1}`).join(', ')}) AS value`, keys.map((key) => jsonb(args[key])))).rows[0] as { value: unknown }).value, error: null }; } catch (error) { return { data: null, error }; }
      };
      const store = createOfficeServerStore({ rpc: (name: string, args: Record<string, unknown>) => ({ abortSignal: () => rpc(name, args) }) }, { tokenFor: (id: string) => tokenOf(Object.entries(USERS).find(([, one]) => one === id)![0]) });
      const got = await store.catAdd('alice', done({ pet: 1, got: [0] }));
      assert.deepEqual([got.ok, meOf(got.value)], [true, { points: 3, warm: 3, today: [1, 0, 1, 0], gifts: gifts(0) }]);
      assert.deepEqual(await store.catMess('alice', mugs(0, 2), 1, 5), { ok: true, value: OK(2) });
      assert.deepEqual(await store.catMess('bob', mugs(2, 1), 2, 1), { ok: true, value: LATE });
      assert.deepEqual(await store.catMess('bob', [home('alice', 'mug', 1)], null, null), { ok: true, value: OK(1) });
      assert.deepEqual(await store.catTune(OWNER, [4, 0, 1, 2]), { ok: true, value: { ok: true, tune: [4, 0, 1, 2] } });
      assert.equal((await store.catTune('alice', [4, 0, 1, 2])).why, 'denied');
      assert.equal((await store.catRead('carol')).why, 'denied');
      const page = (await store.catRead('bob')).value;
      assert.deepEqual([page.used, page.spilled, page.tune, page.top.map((one: any) => one.id)], [1, 5, [4, 0, 1, 2], ['alice']]);
    });
  } finally { await world.close(); }
});

/** public 에 있는 것 전부의 모습: 표 · 열 · 함수의 글과 권한 · 트리거 · 색인 · 정책 · publication. */
async function snapshot(db: PGlite): Promise<string[]> {
  return ((await db.query(`
    SELECT 'table ' || c.relname || ' rls=' || c.relrowsecurity || ' ' || COALESCE(c.relacl::text, '') AS what FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r'
    UNION ALL SELECT 'column ' || c.relname || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0
    UNION ALL SELECT 'function ' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') definer=' || p.prosecdef || ' ' || COALESCE(array_to_string(p.proconfig, ';'), '') || ' ' || md5(p.prosrc) || ' ' || COALESCE(p.proacl::text, '') FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'
    UNION ALL SELECT 'trigger ' || t.tgname || ' ' || pg_get_triggerdef(t.oid) FROM pg_trigger t WHERE NOT t.tgisinternal
    UNION ALL SELECT 'index ' || indexname || ' ' || indexdef FROM pg_indexes WHERE schemaname = 'public'
    UNION ALL SELECT 'policy ' || policyname FROM pg_policies UNION ALL SELECT 'publication ' || pubname || ' ' || tablename FROM pg_publication_tables
    ORDER BY 1`)).rows as { what: string }[]).map((row) => row.what);
}

test('진짜 서버 글(PGlite): 예행은 아무것도 남기지 않고, 여러 번 돌려도 같으며, 있던 것과 적힌 줄은 그대로다 · 되돌리면 처음 모습이다', async () => {
  const db = await boot();
  const smoke = (text = SMOKE) => assert.rejects(db.exec(text), { message: /^OFFICE CAT SMOKE OK/ });
  try {
    const before = await snapshot(db);
    await smoke(`${MIGRATION}\n${SMOKE}`);
    assert.deepEqual(await snapshot(db), before, '예행 뒤에는 표도 함수도 남지 않는다');
    await db.exec(MIGRATION);
    const once = await snapshot(db), ours = once.filter((what) => !before.includes(what));
    for (let turn = 0; turn < 2; turn++) await db.exec(MIGRATION);
    assert.deepEqual(await snapshot(db), once);
    assert.deepEqual(before.filter((what) => !once.includes(what)), [], '있던 것은 하나도 달라지지 않는다');
    const named = (kind: string) => ours.filter((what) => what.startsWith(`${kind} `)).map((what) => /^\w+ (\w+)/.exec(what)![1]);
    assert.deepEqual([named('table'), named('function'), named('index')], [TABLES, [...INNER, ...WRAPPERS].map(nameOf).sort(), ['office_cat_bonds_pkey', 'office_cat_state_pkey']]);
    assert.ok(ours.every((what) => /^(?:table|column|function|index) office_(?:session_)?cat_/.test(what)), '트리거 · 정책 · publication 이 없다');
    // 닿을 수 있는 것: 로그인한 앱(anon)은 래퍼 넷만.
    for (const role of ['anon', 'authenticated']) {
      const can = async (query: string, name: string) => ((await db.query(`SELECT ${query} AS can`, [role, name])).rows[0] as { can: boolean }).can;
      for (const table of TABLES) for (const right of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) assert.equal(await can(`has_table_privilege($1, $2, '${right}')`, `public.${table}`), false, `${role} ${right} ${table}`);
      for (const signature of [...INNER, ...WRAPPERS]) assert.equal(await can("has_function_privilege($1, $2, 'EXECUTE')", `public.${signature}`), WRAPPERS.includes(signature), `${role} ${signature}`);
    }
    await smoke();
    // 실제 사람의 줄이 있어도 확인 글이 통하고, 다시 적용해도 확인해도 그 줄은 글자 하나 달라지지 않는다.
    const call = (name: string, who: Who, ...args: unknown[]) => { const values = [tokenOf(who), ...args.map(jsonb)]; return db.query(`SELECT public.office_session_${name}(${values.map((_, at) => `$${at + 1}`).join(', ')})`, values); };
    await call('scene_save', 'owner', ...layoutSave());
    for (const id of ['alice', 'bob']) await call('viewer_set', 'owner', id, true);
    for (const who of ['owner', 'alice', 'bob'] as const) await call('cat_add', who, done(EVERYTHING));
    await call('cat_tune', 'owner', [4, 4, 0, 1]);
    for (const from of [0, 12, 24]) await call('cat_mess', 'alice', mugs(from, 12), ...(from ? [] : [3, 12]));
    await call('noprank_set', 'bob', 'bob', true);
    const rows = async () => JSON.stringify(await Promise.all(['office_cat_bonds', 'office_cat_state', 'office_loose', 'office_people', 'office_viewers', 'users'].map(async (table) => (await db.query(`SELECT * FROM ${table} ORDER BY 1, 2, 3`)).rows)));
    const real = await rows();
    await smoke();
    await db.exec(MIGRATION);
    await smoke();
    assert.equal(await rows(), real);
    for (let turn = 0; turn < 2; turn++) await db.exec(ROLLBACK);
    assert.deepEqual(await snapshot(db), before);
    assert.equal(((await db.query('SELECT count(*)::INTEGER AS left FROM office_loose')).rows[0] as { left: number }).left, OFFICE_CAT_MESS.floor, '바닥의 물건은 건드리지 않는다');
  } finally { await db.close(); }
});

// ─── 메인의 통로 ───

let bundled: Promise<any> | null = null;
/** 메인의 두 파일. electron 과 supabase 는 가짜다. */
const main = () => bundled ??= build({
  stdin: { contents: "export * from './electron/officeServerStore.ts'; export * from './electron/officeServerIpc.ts';", resolveDir: process.cwd() },
  bundle: true, format: 'esm', platform: 'node', write: false,
  plugins: [{ name: 'no-runtime-io', setup(builder) {
    builder.onResolve({ filter: /^(?:electron|\.\/supabase)$/ }, () => ({ path: 'io', namespace: 'stub' }));
    builder.onLoad({ filter: /./, namespace: 'stub' }, () => ({ contents: 'export const supabase = {}, ipcMain = {};' }));
  } }],
}).then((result) => import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString('base64')}`));

const READ = { now: NOON, me: NONE, best: 2.5, top: [{ id: 'alice', warm: 2.5 }], used: 1, usedAt: NOON - MINUTE, spilled: 4, tune: [3, 3, 3, 2] };
type Reply = { data: unknown; error: { code: string; message: string } | null };
/** 부른 것을 적어 두는 가짜 서버. reply 를 정하면 그 답을, 아니면 잘된 답을 준다. */
function fakeServer() {
  const good: Record<string, unknown> = { office_session_cat_read: READ, office_session_cat_add: NONE, office_session_cat_mess: { ok: true, n: 1 }, office_session_cat_tune: { ok: true, tune: [0, 1, 2, 4] } };
  const server = {
    calls: [] as { name: string; args: Record<string, unknown> }[], reply: null as Reply | null,
    client: { rpc: (name: string, args: Record<string, unknown>) => ({ abortSignal: async () => { server.calls.push({ name, args }); return server.reply ?? { data: good[name], error: null }; } }) },
  };
  return server;
}

test('메인: 넷을 세션 토큰으로 부르고 아는 칸만 싣는다 — 인자의 이름은 서버 글의 것 그대로, 누구인지는 싣지 않는다', async () => {
  const { createOfficeServerStore } = await main();
  const server = fakeServer(), store = createOfficeServerStore(server.client, { tokenFor: (id: string) => `token-${id}` }), token = { p_session_token: 'token-alice' };
  assert.deepEqual(await store.catRead('alice'), { ok: true, value: READ });
  assert.deepEqual(await store.catAdd('alice', { ...done({ pet: 1, got: [7, 0] }), extra: 1 }), { ok: true, value: NONE });
  assert.deepEqual(await store.catMess('alice', [{ ...drop('bob', 'mug', 0, 1.25, 2), extra: 1 }, { ...home('bob', 'cup', 1), ax: null, az: undefined }], null, null), { ok: true, value: { ok: true, n: 1 } });
  assert.deepEqual(await store.catMess('alice', [], 99, 0), { ok: true, value: { ok: true, n: 1 } });
  assert.deepEqual(await store.catMess('alice', mugs(0, 12)), { ok: true, value: { ok: true, n: 1 } });
  assert.deepEqual(await store.catTune('alice', [0, 1, 2, 4]), { ok: true, value: { ok: true, tune: [0, 1, 2, 4] } });
  assert.deepEqual(server.calls.map(({ name, args }) => [name, args]), [
    ['office_session_cat_read', token],
    ['office_session_cat_add', { ...token, p_done: done({ pet: 1, got: [7, 0] }) }],
    ['office_session_cat_mess', { ...token, p_rows: [drop('bob', 'mug', 0, 1.25, 2), home('bob', 'cup', 1)], p_index: null, p_count: null }],
    ['office_session_cat_mess', { ...token, p_rows: [], p_index: 99, p_count: 0 }],
    ['office_session_cat_mess', { ...token, p_rows: mugs(0, 12), p_index: null, p_count: null }],
    ['office_session_cat_tune', { ...token, p_tune: [0, 1, 2, 4] }],
  ]);
  for (const { name, args } of server.calls) assert.deepEqual(Object.keys(args), new RegExp(`FUNCTION public\\.${name}\\(([^)]*)\\)`).exec(sql)?.[1].match(/p_\w+/g), name);
});

test('메인: 모양이 어긋난 것은 서버에 보내지 않고, 답의 모양이 어긋나면 조용한 실패이며, 오류 번호는 옆 함수들과 같은 까닭이 된다', async () => {
  const { createOfficeServerStore } = await main();
  const server = fakeServer(), store = createOfficeServerStore(server.client, { tokenFor: (id: string) => `token-${id}` });
  const bad = [
    ...[...BAD_DONE, 'x', done({ pet: NaN }), done({ lap: Infinity })].map((one) => store.catAdd('alice', one)),
    ...[...BAD_MESS, ['x'], [[{ ...ROW, ax: NaN, az: 1 }]], [[], 1.5, 1], [[], '1', 1]].map(([rows, index, count]: any) => store.catMess('alice', rows, index, count)),
    ...[...BAD_TUNE, '3332', [3, 3, 3, NaN]].map((one) => store.catTune('alice', one)),
  ];
  for (const [at, answer] of (await Promise.all(bad)).entries()) { assert.equal(answer.why, 'refused', `${at}`); assert.match(answer.message, /[가-힣]/, `${at}`); }
  assert.equal(server.calls.length, 0, '틀린 것은 서버에 가지 않는다');
  const each = () => [store.catRead('alice'), store.catAdd('alice', done()), store.catMess('alice', [], null, null), store.catTune('alice', [0, 1, 2, 4])];
  for (const data of [null, [], {}, { ok: true }, { ...READ, now: '1' }, { ...READ, tune: [3, 3, 3, 9], n: -1 }, { ok: 'yes', n: 1, tune: [0, 0, 0] }]) {
    server.reply = { data, error: null };
    for (const answer of await Promise.all(each())) assert.deepEqual(answer, { ok: false, why: 'refused', message: '' }, JSON.stringify(data));
  }
  for (const [number, why] of [['42501', 'denied'], ['22023', 'refused'], ['PGRST202', 'not-ready'], ['42883', 'not-ready']]) {
    server.reply = { data: null, error: { code: number, message: '고양이의 빈도는 다섯 단계 가운데에서 골라 주세요.' } };
    for (const answer of await Promise.all(each())) assert.equal(answer.why, why, number);
  }
});

test('채널: 다른 화면 · 다른 사람의 요청과 개발 실행의 쓰기는 서버에 가지 않는다 · 이 서버 글이 없는 서버여도 사무실을 닫지 않는다', async () => {
  const { registerOfficeServerIpc } = await main();
  const open = (packaged: boolean) => {
    const server = fakeServer(), handlers = new Map<string, (...args: unknown[]) => Promise<any>>();
    const app = registerOfficeServerIpc({
      ipc: { handle: (channel: string, handler: (...args: unknown[]) => Promise<any>) => { handlers.set(channel, handler); } }, client: server.client, session: { tokenFor: (id: string) => `token-${id}` },
      packaged, env: {}, getSessionOriginOrThrow: () => ({ userId: 'alice', epoch: 4 }), send: () => undefined,
    });
    const each = (as: unknown, epoch: unknown) => Promise.all(([['read'], ['add', done({ pet: 1 })], ['mess', [], null, null], ['tune', [0, 1, 2, 4]]] as const).map(async ([name, ...args]) => {
      const answer = await handlers.get(`office-cat:${name}`)!({}, ...args, as, epoch);
      return answer.ok ? 'ok' : answer.why;
    }));
    return { server, app, handlers, each };
  };
  const { server, app, handlers, each } = open(true);
  for (const [as, epoch] of [['bob', 4], [undefined, 4], ['alice', 3], ['alice', undefined]]) assert.deepEqual(await each(as, epoch), Array(4).fill('held'), `${as} ${epoch}`);
  assert.equal(server.calls.length, 0);
  assert.deepEqual(await each('alice', 4), Array(4).fill('ok'));
  assert.equal(server.calls.length, 4);
  // 명단에 든 채로 고양이의 서버 글만 없다: 출입의 기억은 그대로다.
  server.reply = { data: { allowed: true, owner: false, live: true, version: 1, savedAt: null, people: ['alice'], room: 'f'.repeat(32) }, error: null };
  assert.equal((await handlers.get('office-access:get')!({}, true, 4)).ok, true);
  server.reply = { data: null, error: { code: 'PGRST202', message: '' } };
  assert.deepEqual(await each('alice', 4), Array(4).fill('not-ready'));
  assert.equal(app.access().access.allowed, true);
  // 개발 실행: 읽기만 간다.
  const dev = open(false);
  assert.deepEqual(await dev.each('alice', 4), ['ok', 'held', 'held', 'held']);
  assert.deepEqual(dev.server.calls.map(({ name }) => name), ['office_session_cat_read']);
});

test('미리보기의 다리: 네 함수가 가짜 서버에 닿고, 다른 사람의 요청은 보내지 않으며, 명단 밖이면 볼 수 없다', async () => {
  const world = preview(), storage = memory();
  await world.fresh();
  const person = (id: string) => createOfficeTogetherBridge({ server: world.server(), session: () => ({ actor: { id }, assertCurrent: () => undefined }), storage: () => storage, now: world.now, openLive: () => null, online: () => [] });
  const alice = person('alice'), owner = person(OWNER), carol = person('carol');
  const got = await alice.api.officeCatAdd(done({ call: 1 }) as never, 'alice');
  assert.deepEqual(got, { ok: true, value: { ...NONE, points: 1, warm: 1, today: [0, 1, 0, 0] } });
  assert.deepEqual(await alice.api.officeCatMess(mugs(0, 3), 1, 3, 'alice'), { ok: true, value: OK(3) });
  assert.deepEqual(await owner.api.officeCatMess([], 1, 3, OWNER), { ok: true, value: LATE });
  assert.deepEqual(await owner.api.officeCatTune([4, 3, 2, 1], OWNER), { ok: true, value: { ok: true, tune: [4, 3, 2, 1] } });
  assert.deepEqual(await alice.api.officeCatRead('alice'), {
    ok: true, value: { now: NOON, me: { ...NONE, points: 1, warm: 1, today: [0, 1, 0, 0] }, best: 1, top: [{ id: 'alice', warm: 1 }], used: 1, usedAt: NOON, spilled: 3, tune: [4, 3, 2, 1] },
  });
  assert.equal(((await alice.api.officeCatTune([0, 0, 0, 0], 'alice')) as { why?: string }).why, 'denied');
  assert.equal(((await carol.api.officeCatRead('carol')) as { why?: string }).why, 'denied');
  const { catRead, catAdd, catMess, catTune } = alice.handle.calls();
  for (const answer of [await alice.api.officeCatRead('bob'), await alice.api.officeCatAdd(done() as never, 'bob'), await alice.api.officeCatMess([], null, null, 'bob'), await alice.api.officeCatTune([0, 0, 0, 0], 'bob')]) assert.equal((answer as { why?: string }).why, 'held');
  assert.deepEqual([alice.handle.calls().catRead, alice.handle.calls().catAdd, alice.handle.calls().catMess, alice.handle.calls().catTune], [catRead, catAdd, catMess, catTune]);
});
