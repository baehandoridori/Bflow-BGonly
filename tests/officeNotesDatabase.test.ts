/**
 * 사무실 공지 게시판(PR 1-6): 마이그레이션(DEVLOG/migrations/2026-12-11-office-notes.sql)을 실제로 돌려 본다.
 * PostgreSQL 호환 실행기(BFLOW_PGLITE_MODULE, tests/backgroundDatabaseContract.test.ts 와 같은 방식)가 있을 때만 돈다.
 * 글자로 보는 검사는 tests/officeNotes.test.ts 가 늘 한다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { OFFICE_NOTES_MAX, OFFICE_NOTES_REFUSAL, isOfficeNoteRow, sanitizeOfficeNoteBody, sanitizeOfficeNoteTitle } from '../src/shared/officeNotes.ts';

const runtime = process.env.BFLOW_PGLITE_MODULE;
const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const migration = file('DEVLOG/migrations/2026-12-11-office-notes.sql');
const smoke = file('DEVLOG/verification/2026-12-11-office-notes-smoke.sql');

const tokens = { root: 'a'.repeat(64), alice: 'b'.repeat(64), bob: 'c'.repeat(64) };
type Who = keyof typeof tokens;

/** 마이그레이션이 기대하는 것(역할·users·세션·realtime.send)만 있고, 공지 게시판은 아직 없는 DB. */
async function boot() {
  const { PGlite } = await import(pathToFileURL(runtime!).href);
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon,authenticated;
      CREATE TABLE public.users(id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT DEFAULT 'user', password TEXT, slack_id TEXT, hire_date TEXT, birthday TEXT,
        is_initial_password BOOLEAN, created_at TIMESTAMPTZ DEFAULT now(), is_compositor BOOLEAN, is_acting_supervisor BOOLEAN);
      INSERT INTO users(id,name,role) VALUES('root','관리자','admin'),('alice','앨리스','user'),('bob','밥','user');
      CREATE SCHEMA realtime;CREATE TABLE realtime.messages(payload JSONB,event TEXT,topic TEXT,private BOOLEAN);
      CREATE FUNCTION realtime.send(payload JSONB,event TEXT,topic TEXT,private BOOLEAN) RETURNS VOID LANGUAGE SQL AS 'INSERT INTO realtime.messages VALUES(payload,event,topic,private)';`);
    // 진짜 세션 표와 토큰 해석기, 로그인 함수를 그대로 깐다(간트 래퍼 앞까지).
    const auth = file('DEVLOG/migrations/2026-09-05-app-sessions-gantt-auth.sql');
    await db.exec(auth.slice(0, auth.indexOf('-- ── 4)')));
    await db.exec('REVOKE ALL ON FUNCTION public.app_session_user_id(text) FROM PUBLIC,anon,authenticated');
    for (const who of Object.keys(tokens) as Who[]) {
      await db.query("INSERT INTO app_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')", [createHash('sha256').update(tokens[who]).digest('hex'), who]);
    }
    return db;
  } catch (error) { await db.close(); throw error; }
}
/** 이 이름으로 시작하는, public 에 있는 것 전부(표·함수·트리거·색인). */
async function made(db: any): Promise<string[]> {
  const rows = (await db.query(`
    SELECT 'table ' || c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname LIKE 'office%'
    UNION ALL SELECT 'index ' || c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'i' AND c.relname LIKE 'office%'
    UNION ALL SELECT 'function ' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname LIKE 'office%'
    UNION ALL SELECT 'trigger ' || t.tgname FROM pg_trigger t WHERE NOT t.tgisinternal AND t.tgname LIKE 'office%'
    UNION ALL SELECT 'policy ' || policyname FROM pg_policies WHERE tablename LIKE 'office%'
    ORDER BY 1`)).rows as { name: string }[];
  return rows.map((row) => row.name);
}
const MADE = [
  'function office_notes_notify_change()',
  'function office_notes_session_add(p_session_token text, p_id uuid, p_title text, p_body text, p_color text, p_x real, p_y real)',
  'function office_notes_session_delete(p_session_token text, p_id uuid)',
  'function office_notes_session_list(p_session_token text)',
  'function office_notes_session_move(p_session_token text, p_id uuid, p_x real, p_y real)',
  'function office_notes_session_set_pinned(p_session_token text, p_id uuid, p_pinned boolean)',
  'function office_notes_session_update(p_session_token text, p_id uuid, p_expected_version integer, p_title text, p_body text, p_color text)',
  'index office_notes_pkey',
  'table office_notes',
  'trigger office_notes_notify_change',
];

test('실제 실행: 두 번 돌려도 같은 결과 · 새로 만드는 것은 적어 둔 것뿐 · 표는 anon 에게 닫혀 있고 래퍼 여섯만 열려 있다', { skip: !runtime }, async () => {
  const db = await boot();
  try {
    const before = (await db.query("SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'")).rows[0].n;
    await db.exec(migration);
    assert.deepEqual(await made(db), MADE);
    await db.query("INSERT INTO office_notes(id,title,pos_x,pos_y,created_by,created_by_name) VALUES($1,'남아 있을 메모',0.5,0.5,'alice','앨리스')", [randomUUID()]);
    await db.exec(migration);
    await db.exec(migration);
    assert.deepEqual(await made(db), MADE);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM office_notes')).rows[0].n, 1, '다시 돌려도 붙어 있던 메모는 그대로');
    assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'")).rows[0].n, before + 7);
    // 표: RLS 켜짐 · 정책 0 · anon/authenticated 직접 권한 없음.
    assert.equal((await db.query("SELECT relrowsecurity FROM pg_class WHERE oid = 'public.office_notes'::regclass")).rows[0].relrowsecurity, true);
    for (const role of ['anon', 'authenticated']) {
      for (const right of ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
        assert.equal((await db.query('SELECT has_table_privilege($1, $2, $3) AS ok', [role, 'public.office_notes', right])).rows[0].ok, false, `${role} ${right}`);
      }
    }
    // 함수: 래퍼 여섯은 세 역할에게, 트리거 함수는 누구에게도.
    const open = async (role: string) => (await db.query(
      "SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname LIKE 'office%' AND has_function_privilege($1::name, p.oid, 'EXECUTE') ORDER BY 1", [role],
    )).rows.map((row: { proname: string }) => row.proname);
    const wrappers = ['office_notes_session_add', 'office_notes_session_delete', 'office_notes_session_list', 'office_notes_session_move', 'office_notes_session_set_pinned', 'office_notes_session_update'];
    for (const role of ['anon', 'authenticated', 'service_role']) assert.deepEqual(await open(role), wrappers, role);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_publication_tables WHERE tablename = 'office_notes'")).rows[0].n, 0);
    // 이미 있던 것은 그대로다.
    assert.equal((await db.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 3);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM app_sessions')).rows[0].n, 3);
  } finally { await db.close(); }
});

test('실제 실행: 붙이기·고치기·옮기기·고정·지우기의 권한과 충돌, 내용 없는 신호', { skip: !runtime }, async (t) => {
  const db = await boot();
  try {
    await db.exec(migration);
    await db.exec('SET ROLE anon');
    const call = async (name: string, who: Who | string, ...args: unknown[]) => {
      const token = typeof who === 'string' && Object.hasOwn(tokens, who) ? tokens[who as Who] : who;
      const marks = args.map((_, index) => `$${index + 2}`).join(',');
      return (await db.query(`SELECT public.office_notes_session_${name}($1${marks ? `,${marks}` : ''}) AS value`, [token, ...args])).rows[0].value;
    };
    const list = (who: Who = 'alice') => call('list', who);
    const add = (who: Who, id: string, title: string, body = '', color = 'yellow', x = 0.5, y = 0.5) => call('add', who, id, title, body, color, x, y);
    const refusal = (code: string, message: string) => (error: { code?: string; message?: string }) => error.code === code && error.message === message;
    const asOwner = async <T,>(run: () => Promise<T>): Promise<T> => { await db.exec('RESET ROLE'); try { return await run(); } finally { await db.exec('SET ROLE anon'); } };
    const signals = () => asOwner(async () => (await db.query("SELECT payload, event, topic, private FROM realtime.messages ORDER BY ctid")).rows as { payload: Record<string, unknown>; event: string; topic: string; private: boolean }[]);
    const one = randomUUID(), two = randomUUID();

    await t.test('anon 은 표에 직접 닿지 못하고, 토큰이 없거나 틀리면 여섯 함수 모두 42501', async () => {
      await assert.rejects(db.query('SELECT * FROM office_notes'), { code: '42501' });
      await assert.rejects(db.query("INSERT INTO office_notes(id,title,pos_x,pos_y,created_by,created_by_name) VALUES(gen_random_uuid(),'x',0.5,0.5,'x','x')"), { code: '42501' });
      await assert.rejects(db.query('SELECT public.office_notes_notify_change()'), { code: '42501' });
      await assert.rejects(db.query("SELECT public.app_session_user_id($1)", [tokens.alice]), { code: '42501' });
      for (const token of ['0'.repeat(64), 'not-a-token', tokens.alice.toUpperCase(), '', null]) {
        await assert.rejects(call('list', token as string), { code: '42501' });
        await assert.rejects(call('add', token as string, one, '제목', '', 'yellow', 0.5, 0.5), { code: '42501' });
        await assert.rejects(call('update', token as string, one, 1, '제목', '', 'yellow'), { code: '42501' });
        await assert.rejects(call('move', token as string, one, 0.5, 0.5), { code: '42501' });
        await assert.rejects(call('set_pinned', token as string, one, true), { code: '42501' });
        await assert.rejects(call('delete', token as string, one), { code: '42501' });
      }
      assert.deepEqual(await list(), []);
    });

    await t.test('붙이기: 서버가 다듬고(화면의 규칙과 같은 결과) 붙인 사람을 채운다. 같은 번호는 한 장, 남의 번호는 PT409', async () => {
      const title = '  금요일   회식 \n 안내 ', body = '\r\n 7시\r\n\r\n\r\n\r\n강남역 \t\n';
      const row = await add('alice', one, title, body, 'pink', 0.25, 0.75);
      assert.equal(isOfficeNoteRow(row), true, JSON.stringify(row));
      assert.deepEqual([row.id, row.title, row.body, row.color, row.pos_x, row.pos_y, row.pinned, row.created_by, row.created_by_name, row.version],
        [one, sanitizeOfficeNoteTitle(title), sanitizeOfficeNoteBody(body), 'pink', 0.25, 0.75, false, 'alice', '앨리스', 1]);
      assert.equal(row.title, '금요일 회식 안내');
      assert.equal(row.body, '7시\n\n강남역');
      assert.deepEqual(await add('alice', one, '다른 글', '', 'blue', 0.1, 0.1), row);
      await assert.rejects(add('bob', one, '남의 번호'), refusal('PT409', OFFICE_NOTES_REFUSAL.taken));
      assert.deepEqual(await list('bob'), [row]);
      // 길이는 글자로 센다: 이모지 40자 제목과 300자 글은 붙는다.
      const wide = await add('bob', two, '😀'.repeat(40), '가'.repeat(300), 'green', 0, 1);
      assert.deepEqual([[...wide.title].length, [...wide.body].length, wide.pos_x, wide.pos_y, wide.created_by_name], [40, 300, 0, 1, '밥']);
      assert.deepEqual((await list()).map((note: { id: string }) => note.id), [one, two]);
    });

    await t.test('붙이기의 틀린 입력은 22023(문구는 화면의 것과 같다)', async () => {
      const id = randomUUID();
      const text = refusal('22023', OFFICE_NOTES_REFUSAL.text), request = refusal('22023', OFFICE_NOTES_REFUSAL.request);
      await assert.rejects(add('alice', id, '   ', ' \n '), text);
      await assert.rejects(add('alice', id, '가'.repeat(41)), text);
      await assert.rejects(add('alice', id, '', '가'.repeat(301)), text);
      await assert.rejects(call('add', 'alice', id, null, null, 'yellow', 0.5, 0.5), text);
      await assert.rejects(add('alice', id, '색', '', 'black'), request);
      await assert.rejects(call('add', 'alice', id, '색', '', null, 0.5, 0.5), request);
      await assert.rejects(add('alice', id, '자리', '', 'yellow', 1.5, 0.5), request);
      await assert.rejects(add('alice', id, '자리', '', 'yellow', 0.5, -0.01), request);
      await assert.rejects(call('add', 'alice', id, '자리', '', 'yellow', null, 0.5), request);
      await assert.rejects(call('add', 'alice', id, '자리', '', 'yellow', 'NaN', 0.5), request);
      await assert.rejects(call('add', 'alice', null, '번호 없음', '', 'yellow', 0.5, 0.5), request);
      assert.equal((await list()).length, 2);
    });

    await t.test('고치기: 붙인 사람만(관리자도 아님), 내가 본 버전일 때만 — 옛 버전은 PT409, 없는 메모는 P0002', async () => {
      await assert.rejects(call('update', 'bob', one, 1, '밥이 고침', '', 'blue'), refusal('42501', OFFICE_NOTES_REFUSAL.editOthers));
      await assert.rejects(call('update', 'root', one, 1, '관리자가 고침', '', 'blue'), refusal('42501', OFFICE_NOTES_REFUSAL.editOthers));
      const edited = await call('update', 'alice', one, 1, '  고친   메모 ', '새 글', 'green');
      assert.deepEqual([edited.title, edited.body, edited.color, edited.version, edited.created_by, edited.pos_x], ['고친 메모', '새 글', 'green', 2, 'alice', 0.25]);
      await assert.rejects(call('update', 'alice', one, 1, '옛 버전으로', '', 'green'), refusal('PT409', OFFICE_NOTES_REFUSAL.conflict));
      await assert.rejects(call('update', 'alice', randomUUID(), 1, '없는 메모', '', 'green'), refusal('P0002', OFFICE_NOTES_REFUSAL.gone));
      await assert.rejects(call('update', 'alice', one, 2, '', '', 'green'), refusal('22023', OFFICE_NOTES_REFUSAL.text));
      await assert.rejects(call('update', 'alice', one, 2, '색', '', 'black'), refusal('22023', OFFICE_NOTES_REFUSAL.request));
      await assert.rejects(call('update', 'alice', one, null, '버전 없음', '', 'green'), refusal('22023', OFFICE_NOTES_REFUSAL.request));
      assert.equal((await list()).find((note: { id: string }) => note.id === one).title, '고친 메모');
    });

    await t.test('옮기기는 누구나(버전 그대로), 고정은 관리자만, 고정된 메모는 관리자만 옮긴다', async () => {
      const moved = await call('move', 'bob', one, 0.6, 0.4);
      assert.deepEqual([moved.pos_x, moved.pos_y, moved.version, moved.title], [0.6, 0.4, 2, '고친 메모']);
      await assert.rejects(call('move', 'bob', one, 1.2, 0.4), refusal('22023', OFFICE_NOTES_REFUSAL.request));
      await assert.rejects(call('set_pinned', 'alice', one, true), refusal('42501', OFFICE_NOTES_REFUSAL.pinAdmin));
      const pinned = await call('set_pinned', 'root', one, true);
      assert.deepEqual([pinned.pinned, pinned.version], [true, 2]);
      await assert.rejects(call('move', 'alice', one, 0.1, 0.1), refusal('42501', OFFICE_NOTES_REFUSAL.movePinned));
      assert.equal((await call('move', 'root', one, 0.5, 0.5)).pos_x, 0.5);
      // 고정된 메모도 붙인 사람은 고칠 수 있다.
      assert.equal((await call('update', 'alice', one, 2, '고정된 채 고침', '', 'green')).version, 3);
      assert.equal((await call('set_pinned', 'root', one, false)).pinned, false);
      assert.equal((await call('move', 'alice', one, 0.1, 0.1)).pos_x, 0.1);
      await assert.rejects(call('set_pinned', 'root', one, null), refusal('22023', OFFICE_NOTES_REFUSAL.request));
      await assert.rejects(call('set_pinned', 'root', randomUUID(), true), refusal('P0002', OFFICE_NOTES_REFUSAL.gone));
      await assert.rejects(call('move', 'bob', randomUUID(), 0.5, 0.5), refusal('P0002', OFFICE_NOTES_REFUSAL.gone));
    });

    await t.test('신호: 바뀔 때마다 한 번, 표 이름과 종류만 — 메모의 글도 붙인 사람도 싣지 않는다. 거절된 일은 알리지 않는다', async () => {
      const sent = await signals();
      // 붙이기 2 + 고치기 2 + 옮기기 3 + 고정 2 = 9 (같은 번호로 다시 붙이기와 거절된 일은 아무 줄도 바꾸지 않는다).
      assert.equal(sent.length, 9);
      for (const message of sent) {
        assert.deepEqual([message.event, message.topic, message.private], ['office-notes-changed', 'bflow-realtime', false]);
        assert.deepEqual(Object.keys(message.payload).sort(), ['op', 'table']);
        assert.equal(message.payload.table, 'office_notes');
      }
      assert.deepEqual(sent.map((message) => message.payload.op), ['INSERT', 'INSERT', ...Array.from({ length: 7 }, () => 'UPDATE')]);
      assert.equal(JSON.stringify(sent).includes('메모'), false);
    });

    await t.test('지우기: 남의 메모는 42501, 내 메모와 관리자는 지운다. 이미 없으면 deleted:false, 지운 메모를 고치면 P0002', async () => {
      await assert.rejects(call('delete', 'alice', two), refusal('42501', OFFICE_NOTES_REFUSAL.deleteOthers));
      assert.deepEqual(await call('delete', 'root', two), { ok: true, deleted: true });
      assert.deepEqual(await call('delete', 'bob', two), { ok: true, deleted: false });
      assert.deepEqual(await call('delete', 'alice', one), { ok: true, deleted: true });
      await assert.rejects(call('delete', 'alice', null), refusal('22023', OFFICE_NOTES_REFUSAL.request));
      await assert.rejects(call('update', 'alice', one, 3, '없는 메모', '', 'yellow'), refusal('P0002', OFFICE_NOTES_REFUSAL.gone));
      assert.deepEqual(await list(), []);
      // 지운 번호는 다시 쓸 수 있다(되살릴 것이 없다).
      assert.equal((await add('bob', one, '같은 번호로 새 메모')).created_by, 'bob');
      assert.deepEqual(await call('delete', 'bob', one), { ok: true, deleted: true });
    });

    await t.test(`가득 차면(${OFFICE_NOTES_MAX}장) 더 붙지 않는다. 이미 붙은 번호를 다시 보낸 것은 그대로 돌려준다`, async () => {
      await asOwner(() => db.query("INSERT INTO office_notes(id,title,pos_x,pos_y,created_by,created_by_name) SELECT gen_random_uuid(), '채움 ' || g, 0.5, 0.5, 'bob', '밥' FROM generate_series(1, $1::int) g", [OFFICE_NOTES_MAX - 1]));
      const last = randomUUID();
      const row = await add('alice', last, '마지막 한 장');
      await assert.rejects(add('alice', randomUUID(), '넘침'), refusal('22023', OFFICE_NOTES_REFUSAL.full));
      assert.deepEqual(await add('alice', last, '마지막 한 장'), row);
      assert.equal((await list()).length, OFFICE_NOTES_MAX);
      // 표의 제약도 같은 규칙을 지킨다(래퍼를 거치지 않는 길이 생겨도).
      await asOwner(async () => {
        await assert.rejects(db.query("UPDATE office_notes SET title = '', body = '' WHERE id = $1", [last]), { code: '23514' });
        await assert.rejects(db.query("UPDATE office_notes SET color = 'black' WHERE id = $1", [last]), { code: '23514' });
        await assert.rejects(db.query('UPDATE office_notes SET pos_x = 1.5 WHERE id = $1', [last]), { code: '23514' });
        await assert.rejects(db.query('UPDATE office_notes SET version = 0 WHERE id = $1', [last]), { code: '23514' });
      });
    });

    await t.test('계정을 지우면 그 세션은 끝나고(다시 로그인), 그 사람이 붙인 메모는 이름과 함께 남는다', async () => {
      await asOwner(() => db.query("DELETE FROM users WHERE id = 'alice'"));
      await assert.rejects(list('alice'), { code: '42501' });
      const kept = (await list('bob')).filter((note: { created_by: string }) => note.created_by === 'alice');
      assert.deepEqual(kept.map((note: { title: string; created_by_name: string }) => [note.title, note.created_by_name]), [['마지막 한 장', '앨리스']]);
      // 관리자는 주인 없는 메모를 지울 수 있다.
      assert.deepEqual(await call('delete', 'root', kept[0].id), { ok: true, deleted: true });
    });
  } finally { await db.close(); }
});

test('실제 실행: 확인용 SQL(smoke)이 끝까지 통과하고 아무것도 남기지 않는다', { skip: !runtime }, async () => {
  const db = await boot();
  try {
    await db.exec(migration);
    const results = await db.exec(smoke);
    const last = results[results.length - 1].rows[0] as { verification_name: string; passed: boolean };
    assert.deepEqual([last.verification_name, last.passed], ['2026-12-11-office-notes-smoke', true]);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM office_notes')).rows[0].n, 0);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 3);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM app_sessions')).rows[0].n, 3);
    assert.equal((await db.query('SELECT current_user AS who')).rows[0].who !== 'anon', true);
    // 마이그레이션이 없으면 smoke 는 통과하지 못한다(빈 확인이 아니다).
    const bare = await boot();
    try { await assert.rejects(bare.exec(smoke)); } finally { await bare.close(); }
  } finally { await db.close(); }
});

test('실제 실행: 머리말의 되돌리기 SQL 은 이번에 만든 것만 지운다', { skip: !runtime }, async () => {
  const db = await boot();
  try {
    const count = async () => (await db.query("SELECT (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname IN ('public','realtime'))::int AS relations, (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname IN ('public','realtime'))::int AS functions")).rows[0];
    const before = await count();
    await db.exec(migration);
    await db.query("INSERT INTO office_notes(id,title,pos_x,pos_y,created_by,created_by_name) VALUES(gen_random_uuid(),'지워질 메모',0.5,0.5,'alice','앨리스')");
    assert.notDeepEqual(await count(), before);
    const head = migration.replace(/\r\n/g, '\n').slice(0, migration.replace(/\r\n/g, '\n').indexOf('SET LOCAL'));
    const rollback = head.slice(head.indexOf('-- 되돌리기')).split('\n').slice(1)
      .map((line) => line.replace(/^--\s?/, '').replace(/\s+--.*$/, '').trim()).filter(Boolean);
    assert.equal(rollback.length, 9);
    assert.ok(rollback.every((line) => /^(DROP (TABLE|FUNCTION) IF EXISTS public\.office_notes\w*(\([A-Z, ]*\))?;|NOTIFY pgrst, 'reload schema';)$/.test(line)), rollback.join('\n'));
    await db.exec(rollback.join('\n'));
    assert.deepEqual(await made(db), []);
    assert.deepEqual(await count(), before);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM users')).rows[0].n, 3);
    // 되돌린 뒤 다시 적용해도 된다.
    await db.exec(rollback.join('\n'));
    await db.exec(migration);
    assert.deepEqual(await made(db), MADE);
  } finally { await db.close(); }
});
