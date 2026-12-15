/**
 * 쪽지의 자리 · 메모의 크기(v1.163.0)의 서버 글(DEVLOG/migrations/2026-12-17-office-sticky-place.sql)과 확인 글 · 되돌리기 글을 실제로 돌려 본다.
 * PostgreSQL 호환 실행기(BFLOW_PGLITE_MODULE, tests/officeTogetherDatabase.test.ts 와 같은 방식)가 있을 때만 돈다.
 * 규칙의 표는 tests/fixtures/office/together-cases.ts 의 stickyPlaceCases 한 벌이다(미리보기의 가짜 서버도 같은 표를 통과한다).
 * 옛 앱(v1.162.0)이 새 줄을 읽는 것은 이 버전의 읽는 코드를 떠 둔 것(tests/fixtures/office/released/*.v1162.ts)으로 본다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { OFFICE_OWNER_USER_ID, readOfficeSticky, readOfficeSync } from '../src/shared/officeTogether.ts';
import { isOfficeNoteRow } from '../src/shared/officeNotes.ts';
import { readOfficeSticky as releasedSticky, readOfficeSync as releasedSync } from './fixtures/office/released/officeTogether.v1162.ts';
import { isOfficeNoteRow as releasedNoteRow } from './fixtures/office/released/officeNotes.v1162.ts';
import { deskFunCases, stickyPlaceCases, togetherDoodle, togetherDoodleFine, togetherLayout } from './fixtures/office/together-cases.ts';
import type { TogetherSignal, TogetherStep, TogetherWho } from './fixtures/office/together-cases.ts';

const runtime = process.env.BFLOW_PGLITE_MODULE;
const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const notes = file('DEVLOG/migrations/2026-12-11-office-notes.sql');
// 운영에 적용하는 차례: … → 책상에서 놀기(desk-fun) → 또렷한 낙서(doodle-fine) → 이 글(sticky-place).
const before = ['2026-12-14-office-together.sql', '2026-12-15-office-titles.sql', '2026-12-15-office-desk-fine.sql', '2026-12-16-office-desk-fun.sql', '2026-12-17-office-doodle-fine.sql']
  .map((name) => file(`DEVLOG/migrations/${name}`));
const [, , , deskFun, doodleFine] = before;
const place = { migration: file('DEVLOG/migrations/2026-12-17-office-sticky-place.sql'), smoke: file('DEVLOG/verification/2026-12-17-office-sticky-place-smoke.sql'), rollback: file('DEVLOG/verification/2026-12-17-office-sticky-place-rollback.sql') };

const people = { owner: { id: OFFICE_OWNER_USER_ID, name: '한솔' }, alice: { id: 'alice', name: '앨리스' }, bob: { id: 'bob', name: '밥' }, admin: { id: 'other-admin', name: '다른 관리자' } };
const tokens: Record<TogetherWho, string> = { owner: 'a'.repeat(64), alice: 'b'.repeat(64), bob: 'c'.repeat(64), admin: 'd'.repeat(64), stranger: '0'.repeat(64) };

/** 공지 게시판과 같이 있기 · 칭호 · 또렷한 소품 · 책상에서 놀기 · 또렷한 낙서까지 있는 DB(이 글을 적용하기 바로 앞의 운영 DB 와 같은 차례). */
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
    const auth = file('DEVLOG/migrations/2026-09-05-app-sessions-gantt-auth.sql');
    await db.exec(auth.slice(0, auth.indexOf('-- ── 4)')));
    await db.exec('REVOKE ALL ON FUNCTION public.app_session_user_id(text) FROM PUBLIC,anon,authenticated');
    for (const who of Object.keys(people) as (keyof typeof people)[]) {
      await db.query("INSERT INTO app_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')", [createHash('sha256').update(tokens[who]).digest('hex'), people[who].id]);
    }
    await db.exec(notes);
    for (const text of before) await db.exec(text);
    return db;
  } catch (error) { await db.close(); throw error; }
}

/** public 의 표 · 열 · 함수(글과 권한) · 트리거 · 제약의 모습. */
async function snapshot(db: any): Promise<string[]> {
  return ((await db.query(`
    SELECT 'table ' || c.relname || ' rls=' || c.relrowsecurity || ' ' || COALESCE(c.relacl::text, '') AS what FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r'
    UNION ALL SELECT 'column ' || a.attrelid::regclass || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
    UNION ALL SELECT 'function ' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') definer=' || p.prosecdef || ' ' || COALESCE(array_to_string(p.proconfig, ';'), '') || ' ' || md5(p.prosrc) || ' ' || COALESCE(p.proacl::text, '') FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'
    UNION ALL SELECT 'trigger ' || t.tgname || ' ' || pg_get_triggerdef(t.oid) FROM pg_trigger t WHERE NOT t.tgisinternal
    UNION ALL SELECT 'constraint ' || conrelid::regclass || '.' || conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace = 'public'::regnamespace
    ORDER BY 1`)).rows as { what: string }[]).map((row) => row.what);
}

/** 로그인한 앱처럼 부르는 손: 늘 anon 이고, owned 안에서만 DB 의 주인이다. */
async function handsOn(db: any) {
  await db.exec('SET ROLE anon');
  const owned = async (query: string, values: unknown[] = []) => { await db.exec('RESET ROLE'); try { return (await db.query(query, values)).rows; } finally { await db.exec('SET ROLE anon'); } };
  const call = async (name: string, who: TogetherWho, ...args: unknown[]) => {
    const marks = args.map((_, index) => `,$${index + 2}`).join('');
    return (await db.query(`SELECT public.office_session_${name}($1${marks}) AS value`, [tokens[who], ...args])).rows[0].value;
  };
  const notesCall = async (name: string, who: TogetherWho, ...args: unknown[]) => {
    const marks = args.map((_, index) => `,$${index + 2}`).join('');
    return (await db.query(`SELECT public.office_notes_session_${name}($1${marks}) AS value`, [tokens[who], ...args])).rows[0].value;
  };
  /** 지금까지 나간 신호를 비우며 돌려준다. 신호에는 표 이름과 종류 말고 아무것도 없다. */
  const signals = async (): Promise<string[]> => {
    const rows = await owned('SELECT payload, event FROM realtime.messages ORDER BY seq') as { payload: Record<string, unknown>; event: string }[];
    await owned('DELETE FROM realtime.messages WHERE true');
    return rows.map((row) => {
      assert.ok(Object.keys(row.payload).every((key) => ['op', 'table'].includes(key)), JSON.stringify(row.payload));
      return /^office-(access|scene|chat|notes)-changed$/.exec(row.event)?.[1] ?? row.event;
    });
  };
  return { owned, call, notesCall, signals };
}

async function runCases(t: { test(name: string, run: () => Promise<void>): Promise<unknown> }, hands: Awaited<ReturnType<typeof handsOn>>, chapters: ReturnType<typeof stickyPlaceCases>) {
  const run = async (step: TogetherStep) => {
    if ('wait' in step) {
      await hands.owned("UPDATE office_stickies SET created_at = created_at - $1 * interval '1 millisecond' WHERE true", [step.wait]);
      await hands.owned("UPDATE office_loose SET day = day - $1::int WHERE true", [Math.floor(step.wait / 86_400_000)]);
      await hands.signals();
      return;
    }
    let args = step.args?.() ?? [];
    if (step.call === 'scene_save') { const s = args[0] as Record<string, unknown>; args = [s.expected, s.requestId, s.unanswered, s.format, s.layout, JSON.stringify(s.arts), s.drop]; }
    if (step.fails) {
      const { code, says } = step.fails;
      await assert.rejects(hands.call(step.call, step.who, ...args), (error: any) => { assert.deepEqual([error.code, says ? error.message : ''], [code, says]); return true; });
    } else {
      const answer = await hands.call(step.call, step.who, ...args);
      // 쪽지 한 장의 답은 앱이 하나도 잃지 않고 읽고, v1.162.0 앱은 자리만 모르고 나머지를 그대로 읽는다.
      if (step.call === 'sticky_add' || step.call === 'sticky_add_at' || step.call === 'sticky_move') {
        assert.deepEqual(readOfficeSticky(answer), answer);
        const { x: _x, y: _y, size: _size, ...old } = answer;
        assert.deepEqual(releasedSticky(answer), old);
      }
      if (step.call === 'sync') {
        assert.deepEqual(readOfficeSync(answer)?.stickies, answer.stickies ?? null);
        const old = releasedSync(answer);
        assert.ok(old, 'v1.162.0 앱도 맞추기의 답을 읽는다');
        if (answer.stickies) {
          for (const [desk, papers] of Object.entries(answer.stickies.changed as Record<string, any[]>)) {
            assert.deepEqual(old!.stickies!.changed[desk], papers.map(({ x: _x, y: _y, size: _size, ...rest }) => rest), '옛 앱은 자리만 버리고 쪽지는 모두 읽는다');
          }
        }
      }
      step.see?.(answer);
    }
    assert.deepEqual(await hands.signals(), [...(step.signals ?? [])] as TogetherSignal[]);
  };
  for (const chapter of chapters) {
    await t.test(chapter.title, async () => {
      for (const step of chapter.steps) {
        try { await run(step); } catch (error) { throw new Error(`[${step.what}] ${(error as Error).message}`, { cause: error }); }
      }
    });
  }
}

test('실제 실행: 쪽지의 자리 글 — 세 번 돌려도 같고 · 더한 것은 칸 넷 · 제약 하나 · 함수 셋뿐이며 · 있던 것은 쪽지 한 쪽 읽기 하나만 달라진다 · 표는 잠겨 있다', { skip: !runtime }, async () => {
  const db = await boot();
  try {
    const bare = await snapshot(db);
    await db.exec(place.migration);
    const once = await snapshot(db);
    await db.exec(place.migration);
    await db.exec(place.migration);
    assert.deepEqual(await snapshot(db), once, '여러 번 돌려도 같다');
    const added = once.filter((what) => !bare.includes(what)), gone = bare.filter((what) => !once.includes(what));
    assert.deepEqual(gone.map((what) => /^\w+ ([\w.]+)/.exec(what)![1]), ['office_stickies_page'], '있던 것 가운데 달라진 것은 이 함수 하나다');
    assert.deepEqual(added.map((what) => /^(\w+ [\w.]+)/.exec(what)![1]).sort(), [
      'column office_notes.size', 'column office_stickies.pos_x', 'column office_stickies.pos_y', 'column office_stickies.size',
      'constraint office_notes.office_notes_size_check', 'constraint office_stickies.office_stickies_place_whole', 'constraint office_stickies.office_stickies_pos_x_check',
      'constraint office_stickies.office_stickies_pos_y_check', 'constraint office_stickies.office_stickies_size_check',
      'function office_notes_session_resize', 'function office_session_sticky_add_at', 'function office_session_sticky_move', 'function office_stickies_page',
    ].sort());
    const wrappers = ['office_notes_session_resize', 'office_session_sticky_add_at', 'office_session_sticky_move'];
    for (const role of ['anon', 'authenticated', 'service_role']) {
      const may = (await db.query("SELECT p.proname AS name FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY($2) AND has_function_privilege($1::name, p.oid, 'EXECUTE') ORDER BY 1", [role, [...wrappers, 'office_stickies_page']])).rows;
      assert.deepEqual(may.map((row: { name: string }) => row.name), wrappers, role);
      if (role === 'service_role') continue;
      for (const table of ['office_stickies', 'office_notes']) {
        const rights = (await db.query("SELECT r.p FROM unnest(array['SELECT','INSERT','UPDATE','DELETE']) r(p) WHERE has_table_privilege($1::name, $2::regclass, r.p)", [role, `public.${table}`])).rows;
        assert.deepEqual(rights, [], `${role} ${table}`);
      }
    }
    assert.equal((await db.query('SELECT count(*)::int AS n FROM realtime.messages')).rows[0].n, 0, '적용하는 것만으로는 신호가 나가지 않는다');
    // 자리는 셋이 다 있거나 다 없다 · 한도는 표도 안다.
    const hands = await handsOn(db);
    await hands.call('scene_save', 'owner', 0, randomUUID(), null, 1, togetherLayout(1), null, null);
    await hands.call('sticky_add_at', 'owner', OFFICE_OWNER_USER_ID, randomUUID(), '내 것', 'pink', 0.5, 0.5, 1);
    for (const broken of ['UPDATE office_stickies SET pos_x = NULL WHERE true', 'UPDATE office_stickies SET size = 2.5 WHERE true', 'UPDATE office_stickies SET pos_y = 1.2 WHERE true']) await assert.rejects(hands.owned(broken), { code: '23514' }, broken);
    await hands.owned('UPDATE office_stickies SET pos_x = NULL, pos_y = NULL, size = NULL WHERE true');
  } finally { await db.close(); }
});

test('실제 실행: 쪽지의 자리의 규칙(표 한 벌) · 책상에서 놀기의 규칙도 이 글 위에서 그대로 · 옛 앱이 새 줄을 읽는다', { skip: !runtime }, async (t) => {
  for (const chapters of [stickyPlaceCases(people), deskFunCases(people)]) {
    const db = await boot();
    try {
      await db.exec(place.migration);
      await runCases(t, await handsOn(db), chapters);
    } finally { await db.close(); }
  }
});

test('실제 실행: 메모의 크기 — 붙인 사람만 · 0.6~2 · 옛 앱의 고치기 · 옮기기 · 고정은 크기를 지우지 않는다 · 옛 앱이 크기가 있는 줄을 읽는다', { skip: !runtime }, async () => {
  const db = await boot();
  try {
    await db.exec(place.migration);
    const hands = await handsOn(db), id = randomUUID();
    const row = await hands.notesCall('add', 'alice', id, '회식', '7시', 'pink', 0.5, 0.5);
    assert.equal(row.size ?? null, null, '새 메모의 크기는 비어 있다(1 로 본다)');
    await hands.signals();
    const sized = await hands.notesCall('resize', 'alice', id, 1.5);
    assert.deepEqual([sized.size, sized.version], [1.5, 1], '크기는 판의 번호를 올리지 않는다(고치는 중인 다른 사람이 막히지 않는다)');
    assert.ok(isOfficeNoteRow(sized));
    assert.ok(releasedNoteRow(sized), 'v1.162.0 앱도 크기가 있는 줄을 읽는다');
    assert.deepEqual(await hands.signals(), ['notes']);
    await hands.notesCall('resize', 'alice', id, 1.5);
    assert.deepEqual(await hands.signals(), [], '같은 크기면 신호가 없다');
    // 옛 앱의 고치기 · 옮기기 · 고정은 크기를 그대로 둔다.
    const edited = await hands.notesCall('update', 'alice', id, 1, '회식(장소 바뀜)', '8시', 'blue');
    const moved = await hands.notesCall('move', 'bob', id, 0.2, 0.3);
    const pinned = await hands.notesCall('set_pinned', 'owner', id, true);
    assert.deepEqual([edited.size, moved.size, pinned.size], [1.5, 1.5, 1.5]);
    await hands.signals();
    for (const [who, size, code, says] of [
      ['bob', 1.2, '22023', '내가 붙인 메모만 크기를 바꿀 수 있어요.'], ['owner', 1.2, '22023', '내가 붙인 메모만 크기를 바꿀 수 있어요.'],
      ['alice', 0.59, '22023', '메모 요청이 올바르지 않습니다.'], ['alice', 2.01, '22023', '메모 요청이 올바르지 않습니다.'], ['alice', null, '22023', '메모 요청이 올바르지 않습니다.'],
      ['stranger', 1.2, '42501', ''],
    ] as const) {
      await assert.rejects(hands.notesCall('resize', who, id, size), (error: any) => { assert.deepEqual([error.code, says ? error.message : ''], [code, says]); return true; }, `${who} ${size}`);
    }
    await assert.rejects(hands.notesCall('resize', 'alice', randomUUID(), 1.2), { code: 'P0002', message: '이미 지워진 메모예요.' });
    assert.deepEqual(await hands.signals(), [], '거절은 신호가 없다');
    await assert.rejects(hands.owned('UPDATE office_notes SET size = 3 WHERE true'), { code: '23514' });
    // 서버가 소수 둘째 자리로 맞춰 적는다(앱의 officeNoteSizeOf 와 같다). 맞춘 값이 같으면 쓰지 않는다.
    assert.equal((await hands.notesCall('resize', 'alice', id, 1.234)).size, 1.23);
    await hands.signals();
    assert.equal((await hands.notesCall('resize', 'alice', id, 1.2349)).size, 1.23);
    assert.deepEqual(await hands.signals(), [], '맞춘 크기가 같으면 신호가 없다');
  } finally { await db.close(); }
});

test('실제 실행: 확인 글은 예행과 적용 뒤 모두 통과하며 아무것도 남기지 않고, 되돌리기 글은 책상에서 놀기까지의 모습 그대로 돌려놓는다 · 앞 글을 다시 돌리면 이 글도 다시', { skip: !runtime }, async () => {
  const passed = { message: /^OFFICE STICKY PLACE SMOKE OK/ };
  const db = await boot();
  try {
    const bare = await snapshot(db);
    const data = async () => JSON.stringify(await Promise.all(['office_stickies', 'office_notes', 'office_people', 'office_viewers', 'users', 'app_sessions', 'realtime.messages'].map(async (table) => (await db.query('SELECT * FROM ' + table)).rows)));
    let kept = await data();
    await assert.rejects(db.exec(place.migration + '\n' + place.smoke), passed);
    assert.deepEqual([await snapshot(db), await data()], [bare, kept], '예행은 아무것도 남기지 않는다');
    await assert.rejects(db.exec(place.smoke), (error: Error) => !passed.message.test(error.message), '서버 글이 없으면 통과하지 못한다');
    await db.exec(place.migration);
    const { call } = await handsOn(db);
    await call('scene_save', 'owner', 0, randomUUID(), null, 1, togetherLayout(1), null, null);
    await call('sticky_add_at', 'owner', OFFICE_OWNER_USER_ID, randomUUID(), '진짜 줄', 'pink', 0.3, 0.4, 1.2);
    await db.exec('RESET ROLE');
    kept = await data();
    await assert.rejects(db.exec(place.smoke), passed, '진짜 줄이 있어도');
    assert.equal(await data(), kept);
    // 책상에서 놀기의 글을 다시 돌리면 쪽지 한 쪽 읽기가 예전 것으로 돌아가 자리가 답에서 빠진다(칸과 값은 남는다) — 낙서 한 쪽 읽기도 또렷한 판을
    // 빼는 예전 것으로 돌아간다. 그 뒤 두 글(doodle-fine → sticky-place)을 차례로 다시 돌리면 둘 다 돌아온다.
    const doodle = await call('doodle_save', 'owner', OFFICE_OWNER_USER_ID, 0, togetherDoodle('A'), togetherDoodleFine('B'));
    assert.equal(doodle.version, 1);
    await db.exec('RESET ROLE');
    const full = await snapshot(db);
    await db.exec(deskFun);
    const ask = { stickies: {}, doodles: {} };
    const { call: again } = await handsOn(db);
    const answer = () => again('sync', 'owner', ask) as Promise<any>;
    const paper = () => answer().then((one) => one.stickies.changed[OFFICE_OWNER_USER_ID][0]);
    const fine = () => answer().then((one) => one.doodles.changed[OFFICE_OWNER_USER_ID]?.fine ?? null);
    assert.equal('x' in await paper(), false);
    assert.equal(await fine(), null);
    await db.exec('RESET ROLE');
    await db.exec(doodleFine);
    assert.equal(await fine(), togetherDoodleFine('B'), '또렷한 낙서의 글을 다시 돌리면 또렷한 판이 돌아온다');
    assert.equal('x' in await paper(), false, '쪽지의 자리는 이 글을 다시 돌려야 돌아온다');
    await db.exec('RESET ROLE');
    await db.exec(place.migration);
    assert.deepEqual(await paper().then((one: any) => [one.x, one.y, one.size]), [0.3, 0.4, 1.2]);
    assert.equal(await fine(), togetherDoodleFine('B'));
    await db.exec('RESET ROLE');
    assert.deepEqual(await snapshot(db), full, '세 글을 차례로 다시 돌리면 처음과 같다');
    for (let turn = 0; turn < 2; turn++) { await db.exec(place.rollback); assert.deepEqual(await snapshot(db), bare); }
  } finally { await db.close(); }
});
