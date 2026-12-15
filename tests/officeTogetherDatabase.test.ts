/**
 * 사무실 '같이 있기'의 서버 글(DEVLOG/migrations/2026-12-14-office-together.sql)과 확인 글 · 되돌리기 글을 실제로 돌려 본다.
 * PostgreSQL 호환 실행기(BFLOW_PGLITE_MODULE, tests/officeNotesDatabase.test.ts 와 같은 방식)가 있을 때만 돈다.
 * 글자로 보는 검사는 tests/officeTogetherMigration.test.ts 가 늘 한다. 규칙의 표는 tests/fixtures/office/together-cases.ts 한 벌이다.
 * 여기서 볼 수 없는 것: 두 접속이 같은 순간에 저장하는 겹침(실행기는 접속이 하나다).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { OFFICE_OWNER_USER_ID, readOfficeAccess, readOfficeChatLine, readOfficeChatPage, readOfficeSceneSaved, readOfficeSticky, readOfficeSync } from '../src/shared/officeTogether.ts';
import { deskFineCases, deskFunCases, titleCases, togetherArt, togetherCases, togetherDoodle, togetherDoodleFine, togetherFineArt, togetherLayout } from './fixtures/office/together-cases.ts';
// 옛 앱(v1.162.0)의 읽기 코드 그대로 — 새 서버의 답을 읽을 수 있어야 한다.
import { readOfficeSync as readOfficeSyncV1162 } from './fixtures/office/released/officeTogether.v1162.ts';
import type { TogetherSignal, TogetherStep, TogetherWho } from './fixtures/office/together-cases.ts';

const runtime = process.env.BFLOW_PGLITE_MODULE;
const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const migration = file('DEVLOG/migrations/2026-12-14-office-together.sql');
const titles = { migration: file('DEVLOG/migrations/2026-12-15-office-titles.sql'), smoke: file('DEVLOG/verification/2026-12-15-office-titles-smoke.sql'), rollback: file('DEVLOG/verification/2026-12-15-office-titles-rollback.sql') };
const deskFine = { migration: file('DEVLOG/migrations/2026-12-15-office-desk-fine.sql'), smoke: file('DEVLOG/verification/2026-12-15-office-desk-fine-smoke.sql'), rollback: file('DEVLOG/verification/2026-12-15-office-desk-fine-rollback.sql') };
const deskFun = { migration: file('DEVLOG/migrations/2026-12-16-office-desk-fun.sql'), smoke: file('DEVLOG/verification/2026-12-16-office-desk-fun-smoke.sql'), rollback: file('DEVLOG/verification/2026-12-16-office-desk-fun-rollback.sql') };
const doodleFine = { migration: file('DEVLOG/migrations/2026-12-17-office-doodle-fine.sql'), smoke: file('DEVLOG/verification/2026-12-17-office-doodle-fine-smoke.sql'), rollback: file('DEVLOG/verification/2026-12-17-office-doodle-fine-rollback.sql') };
const smoke = file('DEVLOG/verification/2026-12-14-office-together-smoke.sql');
const rollback = file('DEVLOG/verification/2026-12-14-office-together-rollback.sql');
const notes = file('DEVLOG/migrations/2026-12-11-office-notes.sql');

const people = { owner: { id: OFFICE_OWNER_USER_ID, name: '한솔' }, alice: { id: 'alice', name: '앨리스' }, bob: { id: 'bob', name: '밥' }, admin: { id: 'other-admin', name: '다른 관리자' } };
const tokens: Record<TogetherWho, string> = { owner: 'a'.repeat(64), alice: 'b'.repeat(64), bob: 'c'.repeat(64), admin: 'd'.repeat(64), stranger: '0'.repeat(64) };

/** 서버 글이 기대하는 것(역할 · users · 세션 · realtime.send)과 이미 있는 공지 게시판까지만 있고, 같이 있기는 아직 없는 DB. */
async function boot() {
  const { PGlite } = await import(pathToFileURL(runtime!).href);
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon,authenticated,service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon,authenticated,service_role;
      CREATE TABLE public.users(id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT DEFAULT 'user', password TEXT, slack_id TEXT, hire_date TEXT, birthday TEXT,
        is_initial_password BOOLEAN, created_at TIMESTAMPTZ DEFAULT now(), is_compositor BOOLEAN, is_acting_supervisor BOOLEAN);
      CREATE SCHEMA realtime;CREATE TABLE realtime.messages(seq SERIAL, payload JSONB,event TEXT,topic TEXT,private BOOLEAN);
      CREATE FUNCTION realtime.send(payload JSONB,event TEXT,topic TEXT,private BOOLEAN) RETURNS VOID LANGUAGE SQL AS 'INSERT INTO realtime.messages(payload,event,topic,private) VALUES(payload,event,topic,private)';`);
    for (const [who, { id, name }] of Object.entries(people)) await db.query("INSERT INTO users(id,name,role,password) VALUES($1,$2,$3,'pw')", [id, name, who === 'owner' || who === 'admin' ? 'admin' : 'user']);
    // 진짜 세션 표와 토큰 해석기, 로그인 함수를 그대로 깐다(간트 래퍼 앞까지).
    const auth = file('DEVLOG/migrations/2026-09-05-app-sessions-gantt-auth.sql');
    await db.exec(auth.slice(0, auth.indexOf('-- ── 4)')));
    await db.exec('REVOKE ALL ON FUNCTION public.app_session_user_id(text) FROM PUBLIC,anon,authenticated');
    for (const who of Object.keys(people) as (keyof typeof people)[]) {
      await db.query("INSERT INTO app_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')", [createHash('sha256').update(tokens[who]).digest('hex'), people[who].id]);
    }
    await db.exec(notes);
    return db;
  } catch (error) { await db.close(); throw error; }
}

/** public 에 있는 것 전부의 모습: 표와 권한 · 열 · 함수의 글과 권한 · 트리거 · 색인 · 정책 · publication. prefix 로 '같이 있기가 만든 것'과 '이미 있던 것'을 가른다. */
async function snapshot(db: any): Promise<string[]> {
  return ((await db.query(`
    SELECT 'table ' || c.relname || ' rls=' || c.relrowsecurity || ' ' || COALESCE(c.relacl::text, '') AS what FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r'
    UNION ALL SELECT 'sequence ' || c.relname || ' ' || COALESCE(c.relacl::text, '') FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'S'
    UNION ALL SELECT 'column ' || a.attrelid::regclass || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0
    UNION ALL SELECT 'function ' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') definer=' || p.prosecdef || ' ' || COALESCE(array_to_string(p.proconfig, ';'), '') || ' ' || md5(p.prosrc) || ' ' || COALESCE(p.proacl::text, '') FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'
    UNION ALL SELECT 'trigger ' || t.tgname || ' ' || pg_get_triggerdef(t.oid) FROM pg_trigger t WHERE NOT t.tgisinternal
    UNION ALL SELECT 'index ' || indexname || ' ' || indexdef FROM pg_indexes WHERE schemaname = 'public'
    UNION ALL SELECT 'policy ' || policyname FROM pg_policies UNION ALL SELECT 'publication ' || pubname || ' ' || tablename FROM pg_publication_tables
    ORDER BY 1`)).rows as { what: string }[]).map((row) => row.what);
}
const isOurs = (what: string) => /^\w+ office_(?!notes)/.test(what);
const names = (all: string[], kind: string) => all.filter(isOurs).filter((what) => what.startsWith(`${kind} `)).map((what) => /^\w+ (\w+)/.exec(what)![1]).sort();

const TABLES = ['office_arts', 'office_chat', 'office_layout', 'office_people', 'office_settings', 'office_viewers'];
const WRAPPERS = ['office_session_access', 'office_session_chat_read', 'office_session_chat_send', 'office_session_live_set', 'office_session_me_save', 'office_session_scene_save', 'office_session_sync', 'office_session_viewer_set'];
const INNER = ['office_access_of', 'office_can_enter', 'office_chat_page', 'office_notify_change', 'office_owner_id', 'office_person'];
const TRIGGERS = ['office_chat_notify', 'office_layout_first_notify', 'office_layout_notify', 'office_people_notify', 'office_settings_notify', 'office_viewers_notify'];

/** 로그인한 앱처럼 부르는 손: 늘 anon 이고, owned 안에서만 DB 의 주인이다. */
async function handsOn(db: any) {
  await db.exec('SET ROLE anon');
  const owned = async (query: string, values: unknown[] = []) => { await db.exec('RESET ROLE'); try { return (await db.query(query, values)).rows; } finally { await db.exec('SET ROLE anon'); } };
  const call = async (name: string, who: TogetherWho, ...args: unknown[]) => {
    const marks = args.map((_, index) => `,$${index + 2}`).join('');
    return (await db.query(`SELECT public.office_session_${name}($1${marks}) AS value`, [tokens[who], ...args])).rows[0].value;
  };
  /** 지금까지 나간 신호를 비우며 돌려준다. 신호에는 표 이름과 종류 말고 아무것도 없고, 사무실의 신호는 지금 방 이름의 채널로만 간다. */
  const signals = async (): Promise<TogetherSignal[]> => {
    const rows = await owned('SELECT payload, event, topic, private FROM realtime.messages ORDER BY seq') as { payload: Record<string, unknown>; event: string; topic: string; private: boolean }[];
    const [{ room }] = await owned('SELECT room FROM office_settings');
    await owned('DELETE FROM realtime.messages');
    return rows.map((row) => {
      assert.deepEqual(Object.keys(row.payload).sort(), ['op', 'table']);
      assert.match(`${row.payload.table} ${row.payload.op}`, /^office_(viewers|settings|layout|people|chat|titles|doodles|stickies) (INSERT|UPDATE|DELETE)$/);
      assert.equal(row.private, false);
      const what = /^office-(access|scene|chat)-changed$/.exec(row.event)?.[1] as TogetherSignal;
      assert.equal(row.topic, what === 'access' ? 'bflow-realtime' : `bflow-office-${room}`, row.event);
      return what;
    });
  };
  return { owned, call, signals };
}

/** 서버의 답을 공용 규격의 읽는 함수에 넣어 본다: 하나도 잃지 않고 읽혀야 한다. */
function readBack(name: string, answer: any): void {
  if (name === 'access' || name === 'viewer_set' || name === 'live_set') {
    assert.deepEqual(readOfficeAccess(answer), answer.allowed ? answer : { allowed: false, owner: false, live: false, version: 0, savedAt: null, people: [], room: '' });
  } else if (name === 'sync') {
    // 칭호 칸이 없는 답(2026-12-15 의 글을 적용하기 전)은 null 로 읽힌다: 앱은 칭호를 아예 보이지 않는다. 낙서 · 쪽지 · 나간 물건의 칸도 같다.
    assert.deepEqual(readOfficeSync(answer), { ...answer, titles: answer.titles ?? null, doodles: answer.doodles ?? null, stickies: answer.stickies ?? null, loose: answer.loose ?? null, ...(answer.scene.version ? {} : { scene: { version: 0, format: 0, savedAt: null, mine: false } }) });
  } else if (name === 'scene_save') assert.deepEqual(readOfficeSceneSaved(answer), answer);
  else if (name === 'sticky_add') assert.deepEqual(readOfficeSticky(answer), answer);
  else if (name === 'chat_send') assert.deepEqual(readOfficeChatLine(answer), answer);
  else if (name === 'chat_read') assert.deepEqual(readOfficeChatPage(answer), answer);
}

async function runTogetherCases(t: { test(name: string, run: () => Promise<void>): Promise<unknown> }, hands: Awaited<ReturnType<typeof handsOn>>, chapters = togetherCases(people), wait?: (ms: number) => Promise<void>) {
  const run = async (step: TogetherStep) => {
    if ('wait' in step && wait) { await wait(step.wait); return; }
    if ('wait' in step) { await hands.owned("UPDATE office_chat SET created_at = created_at - $1 * interval '1 millisecond'", [step.wait]); return; }
    let args = step.args?.() ?? [];
    // scene_save 는 표에 OfficeSceneSave 하나로 적혀 있다. 부르는 차례는 서버 글의 인자 차례다.
    if (step.call === 'scene_save') { const s = args[0] as Record<string, unknown>; args = [s.expected, s.requestId, s.unanswered, s.format, s.layout, JSON.stringify(s.arts), s.drop]; }
    if (step.fails) {
      const { code, says } = step.fails;
      await assert.rejects(hands.call(step.call, step.who, ...args), (error: any) => { assert.deepEqual([error.code, says ? error.message : ''], [code, says]); return true; });
    } else {
      const answer = await hands.call(step.call, step.who, ...args);
      readBack(step.call, answer);
      step.see?.(answer);
    }
    assert.deepEqual(await hands.signals(), step.signals ?? []);
  };
  for (const chapter of chapters) {
    await t.test(chapter.title, async () => {
      for (const step of chapter.steps) {
        try { await run(step); } catch (error) { throw new Error(`[${step.what}] ${(error as Error).message}`, { cause: error }); }
      }
    });
  }
}

test('실제 실행: 세 번 돌려도 같은 결과(방 이름까지) · 만드는 것은 적어 둔 것뿐 · 이미 있던 것은 그대로 · anon 은 함수 여덟만', { skip: !runtime }, async () => {
  const db = await boot();
  try {
    const before = await snapshot(db);
    assert.equal(before.some((what) => what.startsWith('table office_notes ')), true, '공지 게시판이 이미 있는 DB 에서 시작한다');
    await db.exec(migration);
    const once = await snapshot(db), settings = (await db.query('SELECT * FROM office_settings')).rows;
    await db.exec(migration);
    await db.exec(migration);
    assert.deepEqual(await snapshot(db), once);
    assert.deepEqual((await db.query('SELECT * FROM office_settings')).rows, settings);
    assert.deepEqual([settings.length, settings[0].live], [1, true]);
    assert.deepEqual(once.filter((what) => !isOurs(what)), before, '이미 있던 표 · 함수 · 트리거 · 정책 · publication 은 글자 하나 다르지 않다');
    assert.deepEqual([names(once, 'table'), names(once, 'function'), names(once, 'trigger'), names(once, 'sequence'), names(once, 'policy'), names(once, 'publication')],
      [TABLES, [...WRAPPERS, ...INNER].sort(), TRIGGERS, ['office_chat_id_seq'], [], []]);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM realtime.messages')).rows[0].n, 0, '적용하는 것만으로는 신호가 나가지 않는다');
    for (const table of TABLES) assert.equal((await db.query('SELECT relrowsecurity AS on FROM pg_class WHERE oid = $1::regclass', [`public.${table}`])).rows[0].on, true, table);
    for (const role of ['anon', 'authenticated']) {
      const rights = (await db.query(`SELECT c.relname || ' ' || r.p AS what FROM pg_class c CROSS JOIN unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) r(p)
        WHERE c.relname = ANY ($2) AND has_table_privilege($1::name, c.oid, r.p)`, [role, TABLES])).rows;
      assert.deepEqual(rights, [], role);
      for (const right of ['USAGE', 'SELECT', 'UPDATE']) assert.equal((await db.query("SELECT has_sequence_privilege($1::name, 'public.office_chat_id_seq', $2) AS ok", [role, right])).rows[0].ok, false, `${role} ${right}`);
    }
    for (const role of ['anon', 'authenticated', 'service_role']) {
      const open = (await db.query("SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname LIKE 'office\\_%' AND p.proname NOT LIKE 'office\\_notes\\_%' AND has_function_privilege($1::name, p.oid, 'EXECUTE')", [role])).rows;
      assert.deepEqual(open.map((row: { proname: string }) => row.proname).sort(), WRAPPERS, role);
    }
  } finally { await db.close(); }
});

test('실제 실행: 서버의 규칙 — 출입 · 배치 저장 · 읽기 · 내 것 · 채팅 · 끄기 · 빼기(표 한 벌: together-cases.ts)', { skip: !runtime }, async (t) => {
  const db = await boot();
  try {
    await db.exec(migration);
    await runTogetherCases(t, await handsOn(db));
  } finally { await db.close(); }
});

test('실제 실행: anon 은 표와 안쪽 함수에 직접 닿지 못하고, 틀린 토큰은 여덟 함수 모두 42501', { skip: !runtime }, async () => {
  const db = await boot();
  try {
    await db.exec(migration);
    const { owned, signals } = await handsOn(db);
    for (const table of TABLES) {
      await assert.rejects(db.query(`SELECT 1 FROM public.${table}`), { code: '42501' }, table);
      await assert.rejects(db.query(`DELETE FROM public.${table}`), { code: '42501' }, table);
    }
    for (const inner of ["office_owner_id()", "office_can_enter('alice')", "office_access_of('alice')", `office_person('${tokens.owner}', false)`, 'office_chat_page(0)']) {
      await assert.rejects(db.query(`SELECT public.${inner}`), { code: '42501' }, inner);
    }
    const id = randomUUID();
    const calls: [string, unknown[]][] = [['access', []], ['viewer_set', ['alice', true]], ['live_set', [false]], ['sync', [{}]], ['scene_save', [0, id, null, 1, togetherLayout(1), null, null]],
      ['me_save', ['desk', null]], ['chat_send', [id, 'x']], ['chat_read', [0]]];
    assert.deepEqual(calls.map(([name]) => `office_session_${name}`).sort(), WRAPPERS);
    for (const [name, args] of calls) for (const token of [tokens.stranger, 'not-a-token', tokens.owner.toUpperCase(), '', null]) {
      const marks = args.map((_, index) => `,$${index + 2}`).join('');
      await assert.rejects(db.query(`SELECT public.office_session_${name}($1${marks})`, [token, ...args]), { code: '42501' }, `${name} ${token}`);
    }
    assert.deepEqual(await signals(), []);
    assert.deepEqual(await owned('SELECT (SELECT count(*) FROM office_layout)::int AS layout, (SELECT count(*) FROM office_viewers)::int AS viewers, (SELECT live FROM office_settings) AS live'), [{ layout: 0, viewers: 0, live: true }]);
  } finally { await db.close(); }
});

test('실제 실행: 대시보드에서 손으로 하는 일도 앱이 따라온다 — 명단을 지우면 방 이름이 바뀌고, 지운 계정은 어디에서도 사라진다', { skip: !runtime }, async () => {
  const db = await boot();
  try {
    await db.exec(migration);
    const { owned, call, signals } = await handsOn(db);
    await call('scene_save', 'owner', 0, randomUUID(), null, 1, togetherLayout(1), null, null);
    for (const who of ['alice', 'bob']) await call('viewer_set', 'owner', who, true);
    for (const who of ['alice', 'bob'] as const) await call('me_save', who, 'desk', { items: [] });
    const { room } = await call('access', 'owner');
    await signals();
    // 계정을 지우면: 그 세션은 끝나고, 명단에 줄이 남아 있어도 답의 사람 목록과 책상에서 빠진다.
    await owned("DELETE FROM users WHERE id = 'bob'");
    await assert.rejects(call('access', 'bob'), { code: '42501' });
    const seen = await call('sync', 'owner', {});
    assert.deepEqual([seen.access.people, Object.keys(seen.people.now), Object.keys(seen.people.desks)], [['alice', OFFICE_OWNER_USER_ID], ['alice'], ['alice']]);
    assert.equal((await owned('SELECT count(*)::int AS n FROM office_people'))[0].n, 2, '줄은 남는다');
    // 머리말에 적어 둔 두 줄.
    assert.match(migration, /--\s+UPDATE public\.office_settings SET live = false WHERE id = 1;/);
    await owned('UPDATE public.office_settings SET live = false WHERE id = 1');
    assert.deepEqual([await signals(), (await call('access', 'alice')).live, (await call('access', 'alice')).room], [['access'], false, room]);
    assert.match(migration, /--\s+DELETE FROM public\.office_viewers;/);
    await owned('DELETE FROM public.office_viewers');
    assert.deepEqual(await signals(), ['access']);
    assert.deepEqual(await call('access', 'alice'), { allowed: false });
    assert.notEqual((await call('access', 'owner')).room, room);
  } finally { await db.close(); }
});

test('실제 실행: 신호가 실패해도 저장은 남고, 표의 제약도 같은 규칙을 지킨다', { skip: !runtime }, async () => {
  const db = await boot();
  try {
    await db.exec(migration);
    const { owned, call } = await handsOn(db);
    await owned("CREATE OR REPLACE FUNCTION realtime.send(payload JSONB,event TEXT,topic TEXT,private BOOLEAN) RETURNS VOID LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION '신호가 죽었다'; END $$");
    const art = togetherArt('art-s11-1', 'A');
    assert.equal((await call('scene_save', 'owner', 0, randomUUID(), null, 1, togetherLayout(1), JSON.stringify([art]), null)).version, 1);
    assert.equal((await call('viewer_set', 'owner', 'alice', true)).people.includes('alice'), true);
    assert.equal((await call('me_save', 'alice', 'desk', { items: [] })).version, 1);
    assert.equal((await call('chat_send', 'alice', randomUUID(), '들리나요')).body, '들리나요');
    for (const broken of ["UPDATE office_arts SET id = 'mug'", "UPDATE office_arts SET data = 'A'", 'UPDATE office_layout SET version = 0', "UPDATE office_layout SET layout = '[]'", 'INSERT INTO office_layout(id,version,request_id,format,layout,updated_by) SELECT 2,version,request_id,format,layout,updated_by FROM office_layout',
      "UPDATE office_settings SET room = 'office'", "UPDATE office_chat SET body = ''", "UPDATE office_chat SET body = repeat('x', 201)", 'UPDATE office_people SET desk_version = -1', "INSERT INTO office_viewers(user_id,granted_by) VALUES('','x')"]) {
      await assert.rejects(owned(broken), { code: '23514' }, broken);
    }
  } finally { await db.close(); }
});

test('실제 실행: 겹침을 막는 잠금을 실제로 쥔다 — 읽기와 배치 저장은 배치 줄, 책상은 내 줄, 채팅은 설정 줄과 채팅의 줄 세우기', { skip: !runtime }, async () => {
  // 접속이 하나라 두 사람이 겹치는 모습은 볼 수 없다. 대신 거래를 열어 둔 채 부르고, 그 거래가 무엇을 쥐었는지 본다.
  const db = await boot();
  try {
    await db.exec(migration);
    const { owned, call } = await handsOn(db);
    await call('scene_save', 'owner', 0, randomUUID(), null, 1, togetherLayout(1), null, null);
    await call('me_save', 'owner', 'desk', { items: [] });
    const held = async (run: () => Promise<unknown>) => {
      await db.exec('BEGIN');
      try {
        await run();
        return (await owned(`SELECT (SELECT xmax = pg_current_xact_id()::xid FROM office_layout) AS layout, (SELECT xmax = pg_current_xact_id()::xid FROM office_people) AS desk,
          (SELECT xmax = pg_current_xact_id()::xid FROM office_settings) AS settings, (SELECT count(*)::int FROM pg_locks WHERE locktype = 'advisory') AS advisory`))[0];
      } finally { await db.exec('ROLLBACK'); }
    };
    const none = { layout: false, desk: false, settings: false, advisory: 0 };
    assert.deepEqual(await held(() => call('access', 'owner')), none, '출입을 묻는 것은 아무것도 쥐지 않는다');
    assert.deepEqual(await held(() => call('sync', 'owner', {})), { ...none, layout: true });
    // 저장 둘은 바뀐 것이 없는 저장으로 본다: 줄을 고쳐서가 아니라 먼저 쥐어서 남은 자국이어야 한다.
    assert.deepEqual(await held(() => call('scene_save', 'owner', 1, randomUUID(), null, 1, togetherLayout(1), null, null)), { ...none, layout: true });
    assert.deepEqual(await held(() => call('me_save', 'owner', 'desk', { items: [] })), { ...none, desk: true });
    assert.deepEqual(await held(() => call('chat_send', 'owner', randomUUID(), '줄')), { ...none, settings: true, advisory: 1 });
  } finally { await db.close(); }
});

test('실제 실행: 채팅의 하루는 서울의 자정에 바뀌고(접속의 시간대와 상관없이), 한 번에 가장 새 200줄까지 온다', { skip: !runtime }, async () => {
  const db = await boot();
  try {
    await db.exec(migration);
    const { owned, call } = await handsOn(db);
    const bodies = async () => (await call('chat_read', 'owner', 0)).lines.map((line: { body: string }) => line.body);
    for (const zone of ['UTC', 'Asia/Seoul', 'America/New_York']) {
      await db.exec(`SET timezone = '${zone}'`);
      await owned(`INSERT INTO office_chat(client_id, user_id, user_name, body, created_at)
        SELECT gen_random_uuid(), 'alice', '앨리스', x.body, (now() AT TIME ZONE 'Asia/Seoul')::date::timestamp AT TIME ZONE 'Asia/Seoul' - x.before
        FROM (VALUES ('어제의 끝', interval '1 microsecond'), ('오늘의 첫', interval '0')) x(body, before)`);
      assert.deepEqual(await bodies(), ['오늘의 첫'], zone);
      await owned('DELETE FROM office_chat');
    }
    assert.equal((await call('chat_read', 'owner', 0)).day, new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date()));
    await owned("INSERT INTO office_chat(client_id, user_id, user_name, body) SELECT gen_random_uuid(), 'alice', '앨리스', '줄 ' || n FROM generate_series(1, 250) n");
    assert.deepEqual(await bodies(), Array.from({ length: 200 }, (_, n) => `줄 ${n + 51}`));
  } finally { await db.close(); }
});

test('실제 실행: 확인 글 — 예행(서버 글에 붙여 한 묶음)과 적용 뒤 모두 끝까지 가고, 아무것도 남기거나 바꾸지 않는다', { skip: !runtime }, async () => {
  const passed = { message: /^OFFICE SMOKE OK/ };
  const db = await boot();
  try {
    const bare = await snapshot(db);
    const data = async () => JSON.stringify(await Promise.all(['office_layout', 'office_arts', 'office_people', 'office_viewers', 'office_settings', 'office_chat', 'users', 'app_sessions', 'office_notes', 'realtime.messages'].map(async (table) => (await db.query(`SELECT * FROM ${table}`)).rows)));
    // 예행: 적용 전. 끝에서 일부러 실패해 표도 함수도 남지 않는다.
    await assert.rejects(db.exec(`${migration}\n${smoke}`), passed);
    assert.deepEqual(await snapshot(db), bare);
    // 서버 글이 없으면 확인 글은 통과하지 못한다(빈 확인이 아니다).
    await assert.rejects(db.exec(smoke), (error: Error) => !passed.message.test(error.message));
    // 적용 직후, 그리고 쓰고 있는 동안(배치 · 사람 · 채팅이 있고 같이 있기가 꺼져 있을 때).
    await db.exec(migration);
    const applied = await snapshot(db);
    let before = await data();
    await assert.rejects(db.exec(smoke), passed);
    assert.equal(await data(), before);
    const { call } = await handsOn(db);
    await call('scene_save', 'owner', 0, randomUUID(), null, 3, togetherLayout(1), JSON.stringify([togetherArt('art-s12-1', 'A')]), null);
    await call('viewer_set', 'owner', 'alice', true);
    await call('me_save', 'alice', 'desk', { items: [] });
    await call('chat_send', 'alice', randomUUID(), '지워지면 안 되는 줄');
    await db.exec('RESET ROLE');
    before = await data();
    await assert.rejects(db.exec(smoke), passed);
    assert.equal(await data(), before);
    await db.exec('UPDATE office_settings SET live = false');
    before = await data();
    await assert.rejects(db.exec(smoke), passed);
    assert.equal(await data(), before);
    // 그림이 예순 장 찬 사무실에서도 끝까지 간다(시험 그림을 더할 자리가 없다).
    await db.query('INSERT INTO office_arts(id, version, data) SELECT $1 || n, 1, $2 FROM generate_series(1, 59) n', ['art-s11-', togetherArt('art-s11-1', 'A').data]);
    before = await data();
    await assert.rejects(db.exec(smoke), passed);
    assert.equal(await data(), before);
    assert.deepEqual(await snapshot(db), applied);
    // 확인 글은 실제로 어긋난 것을 잡는다: 명단 밖의 사람에게 열어 두면 실패한다.
    await db.exec("CREATE OR REPLACE FUNCTION public.office_can_enter(p_user_id TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE AS 'SELECT true'");
    await assert.rejects(db.exec(smoke), { message: /^SMOKE: 명단 밖의 답이 다르다/ });
  } finally { await db.close(); }
});

test('실제 실행: 칭호의 서버 글 — 더한 것은 적어 둔 것뿐 · 있던 것은 sync 하나만 달라지고 · 규칙의 표를 앞 표까지 통과한다', { skip: !runtime }, async (t) => {
  const db = await boot();
  try {
    await db.exec(migration);
    const before = await snapshot(db);
    await db.exec(titles.migration);
    const once = await snapshot(db), kept = new Set(before);
    await db.exec(titles.migration);
    assert.deepEqual(await snapshot(db), once, '두 번 돌려도 같다');
    const added = once.filter((what) => !kept.has(what)), gone = before.filter((what) => !once.includes(what));
    assert.deepEqual(gone.map((what) => /^function (\w+)\(/.exec(what)?.[1]), ['office_session_sync'], '있던 것 가운데 달라진 것은 이 함수 하나다');
    assert.deepEqual([names(added, 'table'), names(added, 'function'), names(added, 'trigger'), names(added, 'policy'), names(added, 'publication')],
      [['office_titles'], ['office_session_sync', 'office_session_title_set', 'office_titles_all'], ['office_titles_notify'], [], []]);
    assert.equal((await db.query("SELECT relrowsecurity AS on FROM pg_class WHERE oid = 'public.office_titles'::regclass")).rows[0].on, true);
    for (const role of ['anon', 'authenticated']) {
      const rights = (await db.query("SELECT r.p FROM unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) r(p) WHERE has_table_privilege($1::name, 'public.office_titles', r.p)", [role])).rows;
      assert.deepEqual(rights, [], role);
    }
    for (const role of ['anon', 'authenticated', 'service_role']) {
      const may = (await db.query("SELECT has_function_privilege($1::name, 'public.office_session_title_set(text,text,text,integer)', 'EXECUTE') AS set, has_function_privilege($1::name, 'public.office_session_sync(text,jsonb)', 'EXECUTE') AS sync, has_function_privilege($1::name, 'public.office_titles_all()', 'EXECUTE') AS inner", [role])).rows[0];
      assert.deepEqual(may, { set: true, sync: true, inner: false }, role);
    }
    const hands = await handsOn(db);
    await runTogetherCases(t, hands, titleCases(people));
    // 대시보드에서 한 줄로 고쳐도 앱이 따라온다. 지운 계정의 칭호는 답에서 빠진다.
    await hands.owned("INSERT INTO office_titles(user_id, title, tone, set_by) VALUES ('alice', '손으로', 3, 'x'), ('bob', '손으로', 3, 'x')");
    assert.deepEqual(await hands.signals(), ['scene']);
    await hands.owned("DELETE FROM users WHERE id = 'bob'");
    assert.deepEqual((await hands.call('sync', 'owner', {})).titles, { alice: { text: '손으로', tone: 3 } });
    for (const broken of ["UPDATE office_titles SET title = ''", "UPDATE office_titles SET title = repeat('가', 13)", 'UPDATE office_titles SET tone = 6']) await assert.rejects(hands.owned(broken), { code: '23514' }, broken);
  } finally { await db.close(); }
  // 앞 글의 규칙도 칭호의 글 위에서 하나도 달라지지 않는다.
  const again = await boot();
  try {
    await again.exec(migration);
    await again.exec(titles.migration);
    await runTogetherCases(t, await handsOn(again));
  } finally { await again.close(); }
});

test('실제 실행: 칭호의 확인 글은 예행과 적용 뒤 모두 통과하며 아무것도 남기지 않고, 되돌리기 글은 앞 글의 모습 그대로 돌려놓는다', { skip: !runtime }, async () => {
  const passed = { message: /^OFFICE TITLES SMOKE OK/ };
  const db = await boot();
  try {
    await db.exec(migration);
    const bare = await snapshot(db);
    const data = async () => JSON.stringify(await Promise.all(['office_layout', 'office_people', 'office_viewers', 'office_settings', 'users', 'app_sessions', 'realtime.messages'].map(async (table) => (await db.query(`SELECT * FROM ${table}`)).rows)));
    let before = await data();
    await assert.rejects(db.exec(`${titles.migration}\n${titles.smoke}`), passed);
    assert.deepEqual([await snapshot(db), await data()], [bare, before], '예행은 아무것도 남기지 않는다');
    await assert.rejects(db.exec(titles.smoke), (error: Error) => !passed.message.test(error.message));
    await db.exec(titles.migration);
    const { call } = await handsOn(db);
    await call('scene_save', 'owner', 0, randomUUID(), null, 1, togetherLayout(1), null, null);
    await call('title_set', 'owner', OFFICE_OWNER_USER_ID, '마감의 신', 4);
    await db.exec('RESET ROLE');
    before = await data();
    await assert.rejects(db.exec(titles.smoke), passed);
    assert.equal(await data(), before);
    assert.deepEqual((await db.query('SELECT user_id, title, tone FROM office_titles')).rows, [{ user_id: OFFICE_OWNER_USER_ID, title: '마감의 신', tone: 4 }]);
    // 앞 글만 다시 돌리면 칭호 칸이 사라지고(머리말의 순서), 이 글을 다시 돌리면 그대로 돌아온다.
    await db.exec(migration);
    assert.equal('titles' in (await call('sync', 'owner', {})), false);
    await db.exec(titles.migration);
    assert.deepEqual((await call('sync', 'owner', {})).titles, { [OFFICE_OWNER_USER_ID]: { text: '마감의 신', tone: 4 } });
    for (let turn = 0; turn < 2; turn++) { await db.exec(titles.rollback); assert.deepEqual(await snapshot(db), bare); }
    await db.exec(rollback);
  } finally { await db.close(); }
});

test('실제 실행: 또렷한 소품의 서버 글 — me_save 하나만 달라지고 · 규칙의 표를 앞 표까지 통과하고 · 확인 글은 아무것도 남기지 않으며 · 되돌리면 앞 글의 모습 그대로다', { skip: !runtime }, async (t) => {
  const passed = { message: /^OFFICE DESK FINE SMOKE OK/ };
  const db = await boot();
  try {
    await db.exec(migration);
    const bare = await snapshot(db);
    await assert.rejects(db.exec(deskFine.smoke), (error: Error) => !passed.message.test(error.message), '서버 글이 없으면 통과하지 못한다');
    await assert.rejects(db.exec(`${deskFine.migration}\n${deskFine.smoke}`), passed);
    assert.deepEqual(await snapshot(db), bare, '예행은 아무것도 남기지 않는다');
    await db.exec(deskFine.migration);
    const once = await snapshot(db);
    await db.exec(deskFine.migration);
    assert.deepEqual(await snapshot(db), once, '두 번 돌려도 같다');
    const changed = [...once.filter((what) => !bare.includes(what)), ...bare.filter((what) => !once.includes(what))];
    assert.deepEqual(changed.map((what) => /^function (\w+)\(/.exec(what)?.[1]), ['office_session_me_save', 'office_session_me_save']);
    assert.equal(changed[0].replace(/ [0-9a-f]{32} /, ' '), changed[1].replace(/ [0-9a-f]{32} /, ' '), '권한도 search_path 도 그대로다');
    const hands = await handsOn(db);
    await runTogetherCases(t, hands, deskFineCases(people));
    await db.exec('RESET ROLE');
    await assert.rejects(db.exec(deskFine.smoke), passed);
    // 되돌리면 큰 책상의 저장만 거절되고, 저장해 둔 것은 그대로 읽힌다.
    for (let turn = 0; turn < 2; turn++) { await db.exec(deskFine.rollback); assert.deepEqual(await snapshot(db), bare); }
    await db.exec('SET ROLE anon');
    assert.equal((await hands.call('sync', 'owner', {})).people.desks[OFFICE_OWNER_USER_ID].arts[1].fine.length, 22868);
    await assert.rejects(hands.call('me_save', 'alice', 'desk', { items: [], arts: [togetherFineArt('drawn-1', 'A', 128)] }), { code: '22023' });
  } finally { await db.close(); }
  const again = await boot();
  try {
    await again.exec(migration);
    await again.exec(titles.migration);
    await again.exec(deskFine.migration);
    await runTogetherCases(t, await handsOn(again));
  } finally { await again.close(); }
});

test('실제 실행: 책상에서 놀기의 서버 글 — 더한 것은 적어 둔 것뿐 · 있던 것은 sync 하나만 달라지고 · 표는 잠겨 있고 · 규칙의 표를 앞 표까지 통과한다', { skip: !runtime }, async (t) => {
  const db = await boot();
  try {
    await db.exec(migration);
    await db.exec(titles.migration);
    const before = await snapshot(db);
    await db.exec(deskFun.migration);
    const once = await snapshot(db);
    await db.exec(deskFun.migration);
    assert.deepEqual(await snapshot(db), once, '두 번 돌려도 같다');
    const added = once.filter((what) => !before.includes(what)), gone = before.filter((what) => !once.includes(what));
    assert.deepEqual(gone.map((what) => /^function (\w+)\(/.exec(what)?.[1]), ['office_session_sync'], '있던 것 가운데 달라진 것은 이 함수 하나다');
    const wrappers = ['office_session_doodle_save', 'office_session_loose_set', 'office_session_sticky_add', 'office_session_sticky_remove', 'office_session_sync'], inner = ['office_doodles_page', 'office_loose_all', 'office_stickies_page'];
    assert.deepEqual([names(added, 'table'), names(added, 'function'), names(added, 'trigger'), names(added, 'policy'), names(added, 'publication')],
      [['office_doodles', 'office_loose', 'office_stickies'], [...wrappers, ...inner].sort(), ['office_doodles_notify', 'office_stickies_notify'], [], []]);
    for (const role of ['anon', 'authenticated', 'service_role']) {
      if (role !== 'service_role') {
        const rights = (await db.query("SELECT x.t, r.p FROM unnest(array['office_doodles','office_stickies','office_loose']) x(t), unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) r(p) WHERE has_table_privilege($1::name, 'public.' || x.t, r.p)", [role])).rows;
        assert.deepEqual(rights, [], role);
      }
      const may = (await db.query("SELECT p.proname AS name FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY($2) AND has_function_privilege($1::name, p.oid, 'EXECUTE') ORDER BY 1", [role, [...wrappers, ...inner]])).rows;
      assert.deepEqual(may.map((row: { name: string }) => row.name), wrappers, role);
    }
    assert.deepEqual((await db.query("SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relname IN ('office_doodles', 'office_stickies', 'office_loose') AND relrowsecurity ORDER BY 1")).rows.length, 3);
    const hands = await handsOn(db);
    // 흐른 시간: 쪽지의 때와 물건의 날을 그만큼 앞으로 당긴다(손으로 고친 신호는 버린다).
    await runTogetherCases(t, hands, deskFunCases(people), async (ms) => {
      await hands.owned("UPDATE office_stickies SET created_at = created_at - $1 * interval '1 millisecond'", [ms]);
      await hands.owned('UPDATE office_loose SET day = day - $1::int', [Math.floor(ms / 86_400_000)]);
      await hands.signals();
    });
    // 한도는 표도 안다. 대시보드에서 한 줄로 고쳐도 앱이 따라온다. 지운 계정의 낙서는 답에서 빠진다.
    for (const broken of ["UPDATE office_doodles SET data = 'AAAA'", 'UPDATE office_doodles SET version = 0', "UPDATE office_stickies SET body = ''", "UPDATE office_stickies SET color = 'red'", "INSERT INTO office_loose(owner_id, kind, x, z, at_x, at_z, day, moved_by) VALUES ('a', 'mug', 1, 2, 1089, 0, now(), 'a')"]) await assert.rejects(hands.owned(broken), { code: '23514' }, broken);
    await hands.owned('UPDATE office_doodles SET data = NULL, version = version + 1');
    assert.deepEqual(await hands.signals(), ['scene']);
    await hands.call('doodle_save', 'owner', 'alice', 0, togetherDoodle('A'));
    await hands.owned("DELETE FROM users WHERE id = 'alice'");
    assert.deepEqual(Object.keys((await hands.call('sync', 'owner', { doodles: {} })).doodles.now), [OFFICE_OWNER_USER_ID]);
  } finally { await db.close(); }
  // 앞 글 셋의 규칙도 이 글 위에서 하나도 달라지지 않는다.
  for (const chapters of [togetherCases(people), titleCases(people), deskFineCases(people)]) {
    const again = await boot();
    try {
      for (const { migration: text } of [{ migration }, titles, deskFine, deskFun]) await again.exec(text);
      await runTogetherCases(t, await handsOn(again), chapters);
    } finally { await again.close(); }
  }
});

test('실제 실행: 책상에서 놀기의 확인 글은 예행과 적용 뒤 모두 통과하며 아무것도 남기지 않고, 되돌리기 글은 칭호까지의 모습 그대로 돌려놓는다', { skip: !runtime }, async () => {
  const passed = { message: /^OFFICE DESK FUN SMOKE OK/ };
  const db = await boot();
  try {
    await db.exec(migration);
    await assert.rejects(db.exec(deskFun.migration + '\n' + deskFun.smoke), (error: Error) => !passed.message.test(error.message), '칭호의 글이 먼저다');
    await db.exec(titles.migration);
    await db.exec(deskFine.migration);
    const bare = await snapshot(db);
    const data = async (more: string[] = []) => JSON.stringify(await Promise.all(['office_layout', 'office_people', 'office_viewers', 'office_settings', 'office_titles', 'users', 'app_sessions', 'realtime.messages', ...more].map(async (table) => (await db.query('SELECT * FROM ' + table)).rows)));
    let before = await data();
    await assert.rejects(db.exec(deskFun.migration + '\n' + deskFun.smoke), passed);
    assert.deepEqual([await snapshot(db), await data()], [bare, before], '예행은 아무것도 남기지 않는다');
    await assert.rejects(db.exec(deskFun.smoke), (error: Error) => !passed.message.test(error.message), '서버 글이 없으면 통과하지 못한다');
    await db.exec(deskFun.migration);
    const { call } = await handsOn(db), mine = ['office_doodles', 'office_stickies', 'office_loose'];
    await call('scene_save', 'owner', 0, randomUUID(), null, 1, togetherLayout(1), null, null);
    await call('doodle_save', 'owner', OFFICE_OWNER_USER_ID, 0, togetherDoodle('A'));
    await call('sticky_add', 'owner', OFFICE_OWNER_USER_ID, randomUUID(), '지난 것', 'pink');
    await call('loose_set', 'owner', OFFICE_OWNER_USER_ID, 'mug', 1, 2, 3, 4);
    await db.exec("RESET ROLE; UPDATE office_stickies SET created_at = now() - interval '20 days'");
    before = await data(mine);
    await assert.rejects(db.exec(deskFun.smoke), passed, '진짜 줄과 지난 쪽지가 있어도');
    assert.equal(await data(mine), before);
    // 앞 글 둘 가운데 하나만 다시 돌려도 칸 셋이 사라지고(머리말의 순서), 이 글을 다시 돌리면 그대로 돌아온다.
    const ask = { doodles: {}, stickies: {}, loose: true };
    for (const text of [migration, titles.migration]) {
      await db.exec(text);
      assert.equal('doodles' in (await call('sync', 'owner', ask)), false);
      for (const next of [titles, deskFine, deskFun]) await db.exec(next.migration);
      const now = await call('sync', 'owner', ask);
      assert.deepEqual([now.doodles.now, now.loose], [{ [OFFICE_OWNER_USER_ID]: 1 }, [[OFFICE_OWNER_USER_ID, 'mug', 1, 2, 3, 4]]]);
    }
    for (let turn = 0; turn < 2; turn++) { await db.exec(deskFun.rollback); assert.deepEqual(await snapshot(db), bare); }
    await db.exec(titles.rollback);
    await db.exec(rollback);
  } finally { await db.close(); }
});

/** 낙서의 또렷한 판까지 깐 DB(앞 글 넷 → 이 글). */
async function bootDoodleFine(fine = true) {
  const db = await boot();
  try {
    for (const text of [migration, titles.migration, deskFine.migration, deskFun.migration, ...(fine ? [doodleFine.migration] : [])]) await db.exec(text);
    return db;
  } catch (error) { await db.close(); throw error; }
}
/** 지운 칸은 표에 '지운 자리'로 남는다(ALTER TABLE DROP COLUMN) — 모습을 견줄 때 뺀다. */
const withoutDropped = (all: string[]) => all.filter((what) => !what.includes('pg.dropped'));

test('실제 실행: 낙서의 또렷한 판 — 더한 것은 칸 하나와 함수 하나 · 있던 낙서 함수 둘만 달라지고 · 앞 표를 통과하고 · 옛 앱의 읽기로도 읽힌다', { skip: !runtime }, async (t) => {
  const db = await bootDoodleFine(false);
  try {
    const hands = await handsOn(db);
    await hands.call('scene_save', 'owner', 0, randomUUID(), null, 1, togetherLayout(1), null, null);
    for (const who of ['alice', 'bob']) await hands.call('viewer_set', 'owner', who, true);
    await hands.call('doodle_save', 'alice', 'bob', 0, togetherDoodle('A'));
    // 적용 전의 답(또렷한 판이 없는 낙서): 적용 뒤에도 글자 하나 다르지 않아야 한다(받는 양이 늘지 않는다).
    const plain = JSON.stringify((await hands.call('sync', 'owner', { doodles: {} })).doodles);
    await db.exec('RESET ROLE');
    const before = await snapshot(db);
    await db.exec(doodleFine.migration);
    const once = await snapshot(db);
    await db.exec(doodleFine.migration);
    assert.deepEqual(await snapshot(db), once, '두 번 돌려도 같다');
    const added = once.filter((what) => !before.includes(what)), gone = before.filter((what) => !once.includes(what));
    assert.deepEqual(gone.map((what) => /^function (\w+)\(/.exec(what)?.[1]), ['office_doodles_page', 'office_session_doodle_save'], '있던 것 가운데 달라진 것은 이 둘이다');
    assert.deepEqual(added.filter((what) => !what.startsWith('function ')), ['column office_doodles.fine text false']);
    assert.deepEqual(added.filter((what) => what.startsWith('function ')).map((what) => /^function (\w+\([^)]*\))/.exec(what)![1]),
      ['office_doodles_page(p_people jsonb, p_have jsonb)', 'office_session_doodle_save(p_session_token text, p_user_id text, p_expected integer, p_data text)',
        'office_session_doodle_save(p_session_token text, p_user_id text, p_expected integer, p_data text, p_fine text)']);
    for (const role of ['anon', 'authenticated', 'service_role']) {
      const may = (await db.query("SELECT p.proname || '/' || p.pronargs AS name FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('office_doodles_page', 'office_session_doodle_save') AND has_function_privilege($1::name, p.oid, 'EXECUTE') ORDER BY 1", [role])).rows;
      assert.deepEqual(may.map((row: { name: string }) => row.name), ['office_session_doodle_save/4', 'office_session_doodle_save/5'], role);
      if (role !== 'service_role') assert.equal((await db.query("SELECT has_column_privilege($1::name, 'public.office_doodles', 'fine', 'SELECT') AS may", [role])).rows[0].may, false, role);
    }
    await db.exec('SET ROLE anon');
    assert.equal(JSON.stringify((await hands.call('sync', 'owner', { doodles: {} })).doodles), plain, '또렷한 판이 없는 낙서의 답은 그대로다');
    await db.exec('RESET ROLE; DELETE FROM realtime.messages; SET ROLE anon');

    const [A, B] = ['A', 'B'].map(togetherDoodle), [F, G] = ['F', 'G'].map(togetherDoodleFine);
    const BAD = { code: '22023', message: '저장할 낙서의 모양이 올바르지 않아요.' };
    const saved = async (who: TogetherWho, args: unknown[], want: number, signals: TogetherSignal[] = ['scene']) => {
      const answer = await hands.call('doodle_save', who, ...args);
      assert.deepEqual([answer.version, typeof answer.at], [want, 'string']);
      assert.deepEqual(await hands.signals(), signals);
    };
    const sync = async (have: Record<string, number> = {}) => {
      const answer = await hands.call('sync', 'bob', { doodles: have });
      readBack('sync', answer);
      return answer;
    };
    await saved('alice', ['bob', 1, A, F], 2);
    await saved('alice', ['bob', 1, A, F], 2, []);
    let answer = await sync();
    assert.deepEqual(answer.doodles.changed.bob, { by: 'alice', at: answer.doodles.changed.bob.at, data: A, fine: F });
    // 옛 앱(v1.162.0)의 읽기: 같은 답을 잃지 않고 읽고, 모르는 칸 fine 은 버린다.
    const old = readOfficeSyncV1162(answer);
    assert.ok(old);
    assert.deepEqual(old.doodles, { now: { bob: 2 }, changed: { bob: { by: 'alice', at: answer.doodles.changed.bob.at, data: A } } });
    assert.deepEqual({ ...old, doodles: null }, { ...readOfficeSync(answer), doodles: null });
    assert.equal(readOfficeSync(answer)!.doodles!.changed.bob.fine, F);
    // 번호가 같으면 아무것도 오지 않는다(fine 도).
    assert.deepEqual((await sync({ bob: 2 })).doodles, { now: { bob: 2 }, changed: {} });
    await saved('bob', ['bob', 2, A, G], 3);
    // 옛 앱: data 가 그대로면 아무것도 쓰지 않는다(fine 이 남는다). 고쳐 그리면 fine 을 비운다.
    await saved('owner', ['bob', 0, A], 3, []);
    assert.equal((await sync()).doodles.changed.bob.fine, G);
    await saved('owner', ['bob', 3, B], 4);
    answer = await sync();
    assert.deepEqual(answer.doodles.changed.bob, { by: OFFICE_OWNER_USER_ID, at: answer.doodles.changed.bob.at, data: B });
    // 다섯 인자로 또렷한 판 없이 걸 수도 있다(넷 인자의 것과 같다).
    await saved('alice', ['alice', 0, A, null], 1);
    assert.deepEqual(Object.keys((await sync()).doodles.changed.alice).sort(), ['at', 'by', 'data']);
    // 거절: 모양 22023 · 어긋난 번호 PT409 · 명단 밖의 모니터 22023 · 남의 것 지우기 22023.
    for (const [args, fails] of [
      [['bob', 4, null, F], BAD], [['bob', 4, A, 'F'.repeat(50_171)], BAD], [['bob', 4, A, 'F'.repeat(50_171) + '!'], BAD], [['bob', 4, 'A'.repeat(13_307), F], BAD],
      [['bob', 3, A, F], { code: 'PT409', message: '그사이 다른 사람이 먼저 그렸어요.' }], [['other-admin', 0, A, F], { code: '22023', message: '사무실에 들어올 수 있는 사람의 모니터에만 그릴 수 있어요.' }],
      [['bob', 4, null, null], { code: '22023', message: '낙서는 자리 주인과 그린 사람만 지울 수 있어요.' }],
    ] as const) {
      await assert.rejects(hands.call('doodle_save', 'alice', ...args), (error: any) => { assert.deepEqual([error.code, error.message], [fails.code, fails.message]); return true; });
      assert.deepEqual(await hands.signals(), []);
    }
    await assert.rejects(hands.call('doodle_save', 'stranger', 'bob', 4, A, F), { code: '42501' });
    await saved('bob', ['bob', 4, null, null], 5);
    assert.deepEqual((await sync()).doodles.changed.bob.data, null);
    // 표도 한도를 안다.
    for (const broken of ["UPDATE office_doodles SET fine = 'AAAA' WHERE user_id = 'alice'", "UPDATE office_doodles SET fine = repeat('!', 50172) WHERE user_id = 'alice'"]) {
      await assert.rejects(hands.owned(broken), { code: '23514' }, broken);
    }
  } finally { await db.close(); }
  // 앞 글의 규칙(낙서 · 쪽지 · 물건)은 이 글 위에서도 하나도 달라지지 않는다 — 옛 앱은 넷 인자의 것만 부른다.
  const again = await bootDoodleFine();
  try {
    const hands = await handsOn(again);
    await runTogetherCases(t, hands, deskFunCases(people), async (ms) => {
      await hands.owned("UPDATE office_stickies SET created_at = created_at - $1 * interval '1 millisecond'", [ms]);
      await hands.owned('UPDATE office_loose SET day = day - $1::int', [Math.floor(ms / 86_400_000)]);
      await hands.signals();
    });
  } finally { await again.close(); }
});

test('실제 실행: 낙서의 또렷한 판의 확인 글은 예행과 적용 뒤 모두 통과하며 아무것도 남기지 않고, 되돌리기 글은 책상에서 놀기까지의 모습 그대로 돌려놓는다', { skip: !runtime }, async () => {
  const passed = { message: /^OFFICE DOODLE FINE SMOKE OK/ };
  const db = await bootDoodleFine(false);
  try {
    const bare = await snapshot(db);
    const data = async () => JSON.stringify(await Promise.all(['office_layout', 'office_people', 'office_viewers', 'office_settings', 'office_titles', 'office_doodles', 'users', 'app_sessions', 'realtime.messages'].map(async (table) => (await db.query('SELECT * FROM ' + table)).rows)));
    let before = await data();
    await assert.rejects(db.exec(doodleFine.migration + '\n' + doodleFine.smoke), passed);
    assert.deepEqual([await snapshot(db), await data()], [bare, before], '예행은 아무것도 남기지 않는다');
    await assert.rejects(db.exec(doodleFine.smoke), (error: Error) => !passed.message.test(error.message), '서버 글이 없으면 통과하지 못한다');
    await db.exec(doodleFine.migration);
    const { call } = await handsOn(db);
    await call('scene_save', 'owner', 0, randomUUID(), null, 1, togetherLayout(1), null, null);
    await call('doodle_save', 'owner', OFFICE_OWNER_USER_ID, 0, togetherDoodle('A'), togetherDoodleFine('F'));
    await db.exec('RESET ROLE');
    before = await data();
    await assert.rejects(db.exec(doodleFine.smoke), passed, '진짜 줄이 있어도');
    await assert.rejects(db.exec(deskFun.smoke), { message: /^OFFICE DESK FUN SMOKE OK/ }, '앞 글의 확인 글도 이 글 위에서 통과한다');
    assert.equal(await data(), before);
    // 책상에서 놀기를 다시 돌리면 넷 인자의 것과 맞추기가 fine 을 모르게 되고(머리말의 순서), 이 글을 다시 돌리면 돌아온다. 칸에 든 것은 남는다.
    const ask = { doodles: {} };
    await db.exec(deskFun.migration);
    assert.equal('fine' in (await call('sync', 'owner', ask)).doodles.changed[OFFICE_OWNER_USER_ID], false);
    await db.exec(doodleFine.migration);
    assert.equal((await call('sync', 'owner', ask)).doodles.changed[OFFICE_OWNER_USER_ID].fine, togetherDoodleFine('F'));
    await db.exec('RESET ROLE');
    for (let turn = 0; turn < 2; turn++) { await db.exec(doodleFine.rollback); assert.deepEqual(withoutDropped(await snapshot(db)), bare); }
    // 되돌린 뒤에도 낙서는 data 로 남는다.
    assert.equal((await db.query('SELECT data FROM office_doodles')).rows[0].data, togetherDoodle('A'));
    await db.exec(doodleFine.migration);
    await db.exec(doodleFine.rollback);
    await db.exec(deskFun.rollback);
  } finally { await db.close(); }
});

test('실제 실행: 되돌리기 글은 이번에 만든 것만 지우고, 열려 있는 앱에 알리며, 두 번 돌려도 되고, 다시 적용할 수 있다', { skip: !runtime }, async () => {
  const db = await boot();
  try {
    const before = await snapshot(db);
    await db.exec(rollback);
    assert.deepEqual(await snapshot(db), before, '적용한 적이 없어도 된다');
    await db.exec(migration);
    const { call } = await handsOn(db);
    await call('scene_save', 'owner', 0, randomUUID(), null, 1, togetherLayout(1), null, null);
    await call('viewer_set', 'owner', 'alice', true);
    await db.exec('RESET ROLE; DELETE FROM realtime.messages');
    await db.exec(rollback);
    assert.deepEqual(await snapshot(db), before);
    const sent = (await db.query('SELECT event, topic FROM realtime.messages ORDER BY seq')).rows;
    assert.deepEqual(sent, Array.from({ length: 2 }, () => ({ event: 'office-access-changed', topic: 'bflow-realtime' })), '끄기와 명단 비우기');
    await db.exec(rollback);
    assert.deepEqual(await snapshot(db), before);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 4);
    await db.exec(migration);
    assert.deepEqual(names(await snapshot(db), 'function'), [...WRAPPERS, ...INNER].sort());
    assert.equal((await db.query('SELECT count(*)::int AS n FROM office_layout')).rows[0].n, 0);
  } finally { await db.close(); }
});
