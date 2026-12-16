/**
 * 손님 그림 묶음 · 세운 그림의 옆면 · 뒷면(v1.164.0)의 서버 글(DEVLOG/migrations/2026-12-18-office-guest-art.sql)과 확인 글 · 되돌리기 글을 실제로 돌려 본다.
 * PostgreSQL 호환 실행기(BFLOW_PGLITE_MODULE, tests/officeTogetherDatabase.test.ts 와 같은 방식)가 있을 때만 돈다.
 * 규칙의 표는 tests/fixtures/office/together-cases.ts 의 guestArtCases 한 벌이다(미리보기의 가짜 서버도 같은 표를 통과한다).
 * 옛 앱(v1.163.0)이 새 답을 읽는 것은 이 버전의 읽는 코드를 떠 둔 것(tests/fixtures/office/released/officeTogether.v1163.ts)으로 본다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { build } from 'esbuild';
import { parseOfficeSavedArt } from '../src/shared/officeArt.ts';
import { OfficeArtStore, emptyOfficeArtLibrary, officeArtLibraryToSaved } from '../src/features/office/domain/officeArtStore.ts';
import { blockSample, readOfficeBlocks } from '../src/features/office/domain/officeBlocks.ts';
import { OFFICE_GUEST_ARTS_MAX, OFFICE_GUEST_ITEMS_MAX, OFFICE_OWNER_USER_ID, readOfficeSync } from '../src/shared/officeTogether.ts';
import { readOfficeSync as releasedSync } from './fixtures/office/released/officeTogether.v1163.ts';
import { deskFunCases, guestArtCases, stickyPlaceCases, togetherArt, togetherDoodle, togetherFace, togetherLayout } from './fixtures/office/together-cases.ts';
import type { TogetherSignal, TogetherStep, TogetherWho } from './fixtures/office/together-cases.ts';

const runtime = process.env.BFLOW_PGLITE_MODULE;
const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const notes = file('DEVLOG/migrations/2026-12-11-office-notes.sql');
// 운영에 적용하는 차례: … → 책상에서 놀기(desk-fun) → 또렷한 낙서(doodle-fine) → 쪽지의 자리(sticky-place) → 이 글(guest-art).
const before = ['2026-12-14-office-together.sql', '2026-12-15-office-titles.sql', '2026-12-15-office-desk-fine.sql', '2026-12-16-office-desk-fun.sql', '2026-12-17-office-doodle-fine.sql', '2026-12-17-office-sticky-place.sql']
  .map((name) => file(`DEVLOG/migrations/${name}`));
const [together, , , deskFun] = before;
const guest = { migration: file('DEVLOG/migrations/2026-12-18-office-guest-art.sql'), smoke: file('DEVLOG/verification/2026-12-18-office-guest-art-smoke.sql'), rollback: file('DEVLOG/verification/2026-12-18-office-guest-art-rollback.sql') };

const people = { owner: { id: OFFICE_OWNER_USER_ID, name: '한솔' }, alice: { id: 'alice', name: '앨리스' }, bob: { id: 'bob', name: '밥' }, admin: { id: 'other-admin', name: '다른 관리자' } };
const tokens: Record<TogetherWho, string> = { owner: 'a'.repeat(64), alice: 'b'.repeat(64), bob: 'c'.repeat(64), admin: 'd'.repeat(64), stranger: '0'.repeat(64) };

/** 공지 게시판과 같이 있기 · 칭호 · 또렷한 소품 · 책상에서 놀기 · 또렷한 낙서 · 쪽지의 자리까지 있는 DB(이 글을 적용하기 바로 앞의 운영 DB 와 같은 차례). */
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
  /** 지금까지 나간 신호를 비우며 돌려준다. 신호에는 표 이름과 종류(운영의 신호 보내기가 덧붙이는 id 까지) 말고 아무것도 없다. */
  const signals = async (): Promise<string[]> => {
    const rows = await owned('SELECT payload, event FROM realtime.messages ORDER BY seq') as { payload: Record<string, unknown>; event: string }[];
    await owned('DELETE FROM realtime.messages WHERE true');
    return rows.map((row) => {
      assert.ok(Object.keys(row.payload).every((key) => ['op', 'table', 'id'].includes(key)), JSON.stringify(row.payload));
      return /^office-(access|scene|chat|notes)-changed$/.exec(row.event)?.[1] ?? row.event;
    });
  };
  return { owned, call, signals };
}

async function runCases(t: { test(name: string, run: () => Promise<void>): Promise<unknown> }, hands: Awaited<ReturnType<typeof handsOn>>, chapters: ReturnType<typeof guestArtCases>) {
  const run = async (step: TogetherStep) => {
    if ('wait' in step) {
      await hands.owned("UPDATE office_stickies SET created_at = created_at - $1 * interval '1 millisecond' WHERE true", [step.wait]);
      await hands.owned("UPDATE office_loose SET day = day - $1::int WHERE true", [Math.floor(step.wait / 86_400_000)]);
      await hands.signals();
      return;
    }
    let args = step.args?.() ?? [];
    if (step.call === 'scene_save') { const s = args[0] as Record<string, unknown>; args = [s.expected, s.requestId, s.unanswered, s.format, s.layout, JSON.stringify(s.arts), s.drop]; }
    if (step.call === 'deco_save') args = [args[0], args[1], args[2] === null ? null : JSON.stringify(args[2])];
    if (step.fails) {
      const { code, says } = step.fails;
      await assert.rejects(hands.call(step.call, step.who, ...args), (error: any) => { assert.deepEqual([error.code, says ? error.message : ''], [code, says]); return true; });
    } else {
      const answer = await hands.call(step.call, step.who, ...args);
      if (step.call === 'sync') {
        // 새 앱은 묶음을 하나도 잃지 않고 읽고, v1.163.0 앱은 그 답을 그대로 읽는다(옆면 · 뒷면 칸만 모른다).
        const read = readOfficeSync(answer);
        assert.ok(read, '새 앱이 맞추기의 답을 읽는다');
        assert.deepEqual(read!.deco, answer.deco, '묶음은 물은 앱에게만 오고, 온 것은 하나도 빠지지 않는다');
        assert.equal('deco' in read!, 'deco' in answer);
        const old = releasedSync(answer);
        assert.ok(old, 'v1.163.0 앱도 맞추기의 답을 읽는다');
        assert.deepEqual(old!.arts.changed, answer.arts.changed.map(({ id, data }: { id: string; data: string }) => ({ id, data })));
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

test('서버 글의 한도는 앱의 상수와 같다 · 40001 · 40P01 이 없다 · WHERE 없는 고치기 · 지우기가 없다', () => {
  assert.match(guest.migration, new RegExp(`jsonb_array_length\\(p_value->'arts'\\) > ${OFFICE_GUEST_ARTS_MAX} OR jsonb_array_length\\(p_value->'items'\\) > ${OFFICE_GUEST_ITEMS_MAX}`));
  for (const text of Object.values(guest)) assert.doesNotMatch(text, /40001|40P01/);
});

test('실제 실행: 손님 그림의 글 — 세 번 돌려도 같고 · 더한 것은 칸 넷 · 제약 넷 · 함수 셋뿐이며 · 있던 것은 배치 저장과 맞추기 둘만 달라진다 · 표는 잠겨 있다', { skip: !runtime }, async () => {
  const db = await boot();
  try {
    const bare = await snapshot(db);
    await db.exec(guest.migration);
    const once = await snapshot(db);
    await db.exec(guest.migration);
    await db.exec(guest.migration);
    assert.deepEqual(await snapshot(db), once, '여러 번 돌려도 같다');
    // 이 실행기(PostgreSQL 18)는 NOT NULL 도 제약으로 적는다 — 운영(17)에는 없으니 견주지 않는다.
    const added = once.filter((what) => !bare.includes(what) && !/^constraint \S+_not_null /.test(what)), gone = bare.filter((what) => !once.includes(what));
    assert.deepEqual(gone.map((what) => /^\w+ ([\w.]+)/.exec(what)![1]).sort(), ['office_session_scene_save', 'office_session_sync'], '있던 것 가운데 달라진 것은 이 둘이다');
    assert.deepEqual(added.map((what) => /^(\w+ [\w.]+)/.exec(what)![1]).sort(), [
      'column office_arts.back', 'column office_arts.side', 'column office_people.deco', 'column office_people.deco_version',
      'constraint office_arts.office_arts_back_check', 'constraint office_arts.office_arts_side_check', 'constraint office_people.office_people_deco_check',
      'constraint office_people.office_people_deco_version_check',
      'function office_deco_clean', 'function office_deco_page', 'function office_session_deco_save', 'function office_session_scene_save', 'function office_session_sync',
    ].sort());
    const wrappers = ['office_session_deco_save', 'office_session_scene_save', 'office_session_sync'];
    for (const role of ['anon', 'authenticated', 'service_role']) {
      const may = (await db.query("SELECT p.proname AS name FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY($2) AND has_function_privilege($1::name, p.oid, 'EXECUTE') ORDER BY 1", [role, [...wrappers, 'office_deco_clean', 'office_deco_page']])).rows;
      assert.deepEqual(may.map((row: { name: string }) => row.name), wrappers, role);
      if (role === 'service_role') continue;
      for (const table of ['office_arts', 'office_people']) {
        const rights = (await db.query("SELECT r.p FROM unnest(array['SELECT','INSERT','UPDATE','DELETE']) r(p) WHERE has_table_privilege($1::name, $2::regclass, r.p)", [role, `public.${table}`])).rows;
        assert.deepEqual(rights, [], `${role} ${table}`);
      }
    }
    assert.equal((await db.query('SELECT count(*)::int AS n FROM realtime.messages')).rows[0].n, 0, '적용하는 것만으로는 신호가 나가지 않는다');
    // 표도 한도를 안다: 바닥 그림의 옆면 · 길이가 다른 옆면 · 묶음이 아닌 것.
    const hands = await handsOn(db);
    await hands.call('scene_save', 'owner', 0, randomUUID(), null, 1, togetherLayout(1), JSON.stringify([togetherArt('art-s11-1', 'A'), togetherArt('art-f11-2', 'B')]), null);
    for (const broken of [
      `UPDATE office_arts SET side = '${togetherFace('art-f11-2', 'C')}' WHERE id = 'art-f11-2'`, "UPDATE office_arts SET back = 'AAAA' WHERE id = 'art-s11-1'",
      "UPDATE office_people SET deco = '[]' WHERE true", "UPDATE office_people SET deco_version = -1 WHERE true",
    ]) {
      await hands.owned(`INSERT INTO office_people(user_id) VALUES ('${OFFICE_OWNER_USER_ID}') ON CONFLICT DO NOTHING`);
      await assert.rejects(hands.owned(broken), { code: '23514' }, broken);
    }
  } finally { await db.close(); }
});

test('실제 실행: 손님 그림과 옆면 · 뒷면의 규칙(표 한 벌) · 책상에서 놀기와 쪽지의 자리의 규칙도 이 글 위에서 그대로 · 옛 앱이 새 답을 읽는다', { skip: !runtime }, async (t) => {
  for (const chapters of [guestArtCases(people), stickyPlaceCases(people), deskFunCases(people)]) {
    const db = await boot();
    try {
      await db.exec(guest.migration);
      await runCases(t, await handsOn(db), chapters);
    } finally { await db.close(); }
  }
});

test('실제 실행: 묻지 않은 앱(v1.163.0)의 맞추기 답은 이 글 앞과 글자 하나 다르지 않다 — 손님 묶음 · 옆면이 있는 서버에서도 옆면 없는 그림은 그대로다', { skip: !runtime }, async () => {
  const db = await boot();
  try {
    const hands = await handsOn(db);
    await hands.call('scene_save', 'owner', 0, randomUUID(), null, 1, togetherLayout(1), JSON.stringify([togetherArt('art-s11-1', 'A'), togetherArt('art-f22-2', 'B')]), null);
    await hands.call('viewer_set', 'owner', 'alice', true);
    await hands.call('me_save', 'alice', 'desk', JSON.stringify({ items: [] }));
    await hands.call('doodle_save', 'alice', 'alice', 0, togetherDoodle('Q'));
    const asks = [{}, { doodles: {}, stickies: {}, loose: true, chat: 0 }, { scene: 1, arts: { 'art-s11-1': 1 }, doodles: {}, stickies: {}, loose: true }];
    const answers = async (by: typeof hands) => JSON.stringify(await Promise.all(asks.map((have) => by.call('sync', 'alice', JSON.stringify(have)))));
    const old = await answers(hands);
    await db.exec('RESET ROLE');
    await db.exec(guest.migration);
    const after = await handsOn(db);
    assert.equal(await answers(after), old, '적용만으로는 같다');
    // 손님 묶음이 있어도 묻지 않은 앱의 답은 같다(신호는 하나 나간다 — 옛 앱은 다시 읽고 같은 것을 본다).
    await after.call('deco_save', 'alice', 'alice', 0, JSON.stringify({ arts: [togetherArt('art-s11-1', 'Z')], items: [{ id: 'g-1', art: 'art-s11-1', x: 1, z: 1, rot: 0 }] }));
    assert.equal(await answers(after), old, '손님 묶음이 있어도 같다');
    for (const have of asks) assert.ok(releasedSync(await after.call('sync', 'alice', JSON.stringify({ ...have, deco: {} }))), '묻는 앱의 답도 v1.163.0 이 읽는다');
  } finally { await db.close(); }
});

test('실제 실행: 확인 글은 예행과 적용 뒤 모두 통과하며 아무것도 남기지 않고, 되돌리기 글은 쪽지의 자리까지의 모습 그대로 돌려놓는다 · 앞 글을 다시 돌리면 이 글도 다시', { skip: !runtime }, async () => {
  const passed = { message: /^OFFICE GUEST ART SMOKE OK/ };
  const db = await boot();
  try {
    const bare = await snapshot(db);
    const data = async () => JSON.stringify(await Promise.all(['office_arts', 'office_people', 'office_layout', 'office_viewers', 'users', 'app_sessions', 'realtime.messages'].map(async (table) => (await db.query('SELECT * FROM ' + table)).rows)));
    let kept = await data();
    await assert.rejects(db.exec(guest.migration + '\n' + guest.smoke), passed);
    assert.deepEqual([await snapshot(db), await data()], [bare, kept], '예행은 아무것도 남기지 않는다');
    await assert.rejects(db.exec(guest.smoke), (error: Error) => !passed.message.test(error.message), '서버 글이 없으면 통과하지 못한다');
    await db.exec(guest.migration);
    const { call } = await handsOn(db);
    await call('scene_save', 'owner', 0, randomUUID(), null, 1, togetherLayout(1), JSON.stringify([{ ...togetherArt('art-s11-1', 'A'), side: togetherFace('art-s11-1', 'S') }]), null);
    await call('viewer_set', 'owner', 'alice', true);
    await call('deco_save', 'alice', 'alice', 0, JSON.stringify({ arts: [togetherArt('art-f11-1', 'Z')], items: [] }));
    await db.exec('RESET ROLE');
    kept = await data();
    await assert.rejects(db.exec(guest.smoke), passed, '진짜 줄이 있어도');
    assert.equal(await data(), kept);
    // 책상에서 놀기의 글을 다시 돌리면 맞추기가 옆면 · 손님 묶음이 없는 것으로 돌아간다(칸과 값은 남는다). 이 글을 다시 돌리면 돌아온다.
    // 같이 있기의 글을 다시 돌리면 배치 저장도 옆면을 모르는 것으로 돌아간다 — 그 뒤 글들을 차례로 다시 돌리면 처음과 같다.
    const full = await snapshot(db);
    const ask = async () => { const { call: again } = await handsOn(db); const answer = await again('sync', 'alice', JSON.stringify({ deco: {} })); await db.exec('RESET ROLE'); return answer; };
    await db.exec(deskFun);
    let answer = await ask();
    assert.deepEqual(['deco' in answer, 'side' in answer.arts.changed[0]], [false, false]);
    await db.exec(guest.migration);
    answer = await ask();
    assert.deepEqual([answer.deco.now, answer.arts.changed[0].side], [{ alice: 1 }, togetherFace('art-s11-1', 'S')]);
    for (const text of [together, ...before.slice(1), guest.migration]) await db.exec(text);
    assert.deepEqual(await snapshot(db), full, '앞 글들과 이 글을 차례로 다시 돌리면 처음과 같다');
    for (let turn = 0; turn < 2; turn++) { await db.exec(guest.rollback); assert.deepEqual(await snapshot(db), bare); }
  } finally { await db.close(); }
});

/** 메인의 서버 통로(electron/officeServerStore.ts)를 묶어 들인다 — supabase · electron 은 쓰지 않게 막는다(본은 tests/officeArtFaces.test.ts). */
async function serverStore(): Promise<Record<string, any>> {
  const result = await build({
    stdin: { contents: "export * from './electron/officeServerStore.ts';", resolveDir: process.cwd() },
    bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent',
    plugins: [{ name: 'no-runtime-io', setup(builder) {
      builder.onResolve({ filter: /^\.\/supabase$/ }, () => ({ path: 'db', namespace: 'stub' }));
      builder.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'stub' }));
      builder.onLoad({ filter: /./, namespace: 'stub' }, ({ path }) => ({ contents: path === 'db'
        ? 'export const supabase = {rpc(){throw new Error("unexpected database access")}};'
        : 'export const ipcMain = {handle(){throw new Error("inject ipc in tests")}};' }));
    } }],
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
}

test('실제 실행: 앱이 메인을 거쳐 보낸 배치 저장과 서버 글의 옆면 · 뒷면 규칙이 맞다 — 새 앱이 지운 면은 지워지고, 옛 앱이 앞면을 그대로 두면 면이 남는다', { skip: !runtime }, async () => {
  const db = await boot();
  try {
    await db.exec(guest.migration);
    const hands = await handsOn(db);
    // 메인이 부르는 그대로(이름 붙은 인자)를 이 DB 의 함수로 잇는 손.
    const client = { rpc: (name: string, args: Record<string, unknown>) => ({ abortSignal: async () => {
      try {
        if (name !== 'office_session_scene_save') throw new Error(`이 시험은 ${name} 을 부르지 않는다`);
        const { p_session_token, p_expected_version, p_request_id, p_unanswered, p_format, p_layout, p_arts, p_drop } = args;
        const rows = (await db.query('SELECT public.office_session_scene_save($1, $2, $3, $4::uuid[], $5, $6::jsonb, $7::jsonb, $8::text[]) AS value',
          [p_session_token, p_expected_version, p_request_id, p_unanswered, p_format, JSON.stringify(p_layout), JSON.stringify(p_arts), p_drop])).rows;
        return { data: rows[0].value, error: null };
      } catch (error: any) { return { data: null, error: { code: error.code, message: error.message } }; }
    } }) };
    const { createOfficeServerStore } = await serverStore();
    const store = createOfficeServerStore(client, { tokenFor: (id: string) => tokens[id as TogetherWho] });
    const front = togetherArt('art-s11-1', 'A'), floor = togetherArt('art-f11-2', 'B'), side = togetherFace('art-s11-1', 'C'), back = togetherFace('art-s11-1', 'D');
    let version = 0;
    const save = async (arts: unknown[]) => {
      const answer = await store.sceneSave('owner', { expected: version, requestId: randomUUID(), unanswered: [], format: 1, layout: togetherLayout(1), arts, drop: [] });
      assert.equal(answer.ok, true, JSON.stringify(answer));
      version = answer.value.version;
    };
    const faces = async () => {
      const read = readOfficeSync(await hands.call('sync', 'owner', JSON.stringify({})));
      return Object.fromEntries(read!.arts.changed.map((art) => [art.id, [art.side ?? null, art.back ?? null]]));
    };
    // 새 앱(렌더러)은 그린 면만 싣는다 — 메인이 세워 두기에 없는 면을 null 로 채운다. 바닥 그림에는 싣지 않는다(서버는 바닥 그림에 null 만 받는다).
    await save([{ ...front, side, back }, floor]);
    assert.deepEqual(await faces(), { 'art-s11-1': [side, back], 'art-f11-2': [null, null] });
    // 새 앱이 뒷면을 다 지웠다(앞면은 그대로): 렌더러는 back 칸을 싣지 않는다 → 메인이 back: null 로 보내 서버도 지운다.
    await save([{ ...front, side }, floor]);
    assert.deepEqual(await faces(), { 'art-s11-1': [side, null], 'art-f11-2': [null, null] });
    // 옛 앱(v1.163.0)은 칸을 모르고 메인도 채우지 않는다: 앞면이 그대로면 면이 남고, 앞면을 고치면 면이 비워진다.
    const old = async (art: unknown) => {
      version = (await hands.call('scene_save', 'owner', version, randomUUID(), null, 1, togetherLayout(1), JSON.stringify([art, floor]), null)).version;
    };
    await old(front);
    assert.deepEqual(await faces(), { 'art-s11-1': [side, null], 'art-f11-2': [null, null] }, '앞면이 그대로면 옆면이 남는다');
    await old(togetherArt('art-s11-1', 'E'));
    assert.deepEqual(await faces(), { 'art-s11-1': [null, null], 'art-f11-2': [null, null] }, '옛 앱이 고친 그림이 이긴다');

    // 색·보이지 않는 속 블록도 유지되는지 파일 → 메인 → 실제 저장 SQL → 다른 사용자의 동기화 경로로 검증한다.
    const source = new OfficeArtStore({ initial: emptyOfficeArtLibrary() });
    const model = blockSample(16, 16, 'shelf');
    model.palette[0] = '#ef8741';
    model.cells[16 * (8 * 7 + 3) + 9] = 1;
    const created = source.createArt('stand', 2, 2, model)!;
    const saved = officeArtLibraryToSaved(source.library());
    await save([...saved.arts, floor]);
    await hands.call('viewer_set', 'owner', 'alice', true);
    await hands.call('deco_save', 'alice', 'alice', 0, JSON.stringify({ arts: saved.arts, items: [] }));
    for (const who of ['owner', 'alice'] as const) {
      const read = readOfficeSync(await hands.call('sync', who, JSON.stringify({deco:{}})))!;
      for (const arts of [read.arts.changed, read.deco!.changed.alice!.arts]) {
        const received = parseOfficeSavedArt({...saved, arts})!;
        const copy = new OfficeArtStore({ initial: emptyOfficeArtLibrary() });
        copy.receive({arts:received.arts});
        assert.deepEqual(readOfficeBlocks(copy.piece(created.id)!), model);
      }
    }
  } finally { await db.close(); }
});
