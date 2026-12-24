/**
 * 고양이의 서버 글을 시험하는 자리 — 사무실의 앞 서버 글을 모두 깐 임시 PGlite(네트워크 없음)와 미리보기의 가짜 서버(src/mocks/officeTogetherPreview.ts)를
 * 같은 모양(World)으로 부른다. tests/officeCatServer.test.ts(첫째 차례)와 tests/officeKittenServer.test.ts(셋째 차례)가 같이 쓴다.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { build } from 'esbuild';
import { createOfficeTogetherPreview } from '../../src/mocks/officeTogetherPreview.ts';
import { OFFICE_OWNER_USER_ID } from '../../src/shared/officeTogether.ts';
import { togetherLayout } from '../fixtures/office/together-cases.ts';

export const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
export const migration = (name: string) => read(`DEVLOG/migrations/${name}.sql`);
/** 주석을 뺀 글. */
export const code = (text: string) => text.replace(/--[^\n]*/g, '');
export const nameOf = (signature: string) => signature.slice(0, signature.indexOf('('));
export function functionBody(text: string, name: string): string {
  const match = text.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?\\n(?:END )?\\$\\$;`));
  assert.ok(match, `${name} 정의가 있어야 한다`);
  return match[0];
}

export const DAY = 86_400_000, MINUTE = 60_000, NOON = Date.parse('2026-12-23T03:00:00Z'); // 한국 시각 낮 12시
/** 캐럴은 명단 밖이다. */
export const USERS = { owner: OFFICE_OWNER_USER_ID, alice: 'alice', bob: 'bob', carol: 'carol' } as const;
export type Who = keyof typeof USERS;
export const OWNER = USERS.owner;
const WHY: Record<string, string> = { 42501: 'denied', 22023: 'refused', PT409: 'conflict' };

export interface World {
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

export const tokenOf = (who: string) => String(Object.keys(USERS).indexOf(who) + 1).repeat(64);
/** 고양이의 글 앞까지 깔린 서버: 역할 · users · 세션 · 실시간 보내기 · 사무실의 앞 서버 글 모두. */
export async function boot(): Promise<PGlite> {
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
export const jsonb = (value: unknown) => (typeof value === 'object' && value !== null ? JSON.stringify(value) : value);
export const layoutSave = () => [0, randomUUID(), null, 1, togetherLayout(1), [], null];

/** 운영과 같은 차례의 고양이 서버 글들. */
export const CAT_TEXTS = ['2026-12-23-office-cat', '2026-12-24-office-kitten'];
export async function database(): Promise<World & { db: PGlite }> {
  const db = await boot();
  /** DB 의 주인으로. 부르기는 늘 anon 이다. */
  const owned = async (text: string) => { await db.exec('RESET ROLE'); try { return await db.exec(text); } finally { await db.exec('SET ROLE anon'); } };
  const call: World['call'] = async (name, who, ...args) => {
    const values = [tokenOf(who), ...args.map(jsonb)];
    try {
      return ((await db.query(`SELECT public.office_session_${name}(${values.map((_, at) => `$${at + 1}`).join(', ')}) AS value`, values)).rows[0] as { value: unknown }).value;
    } catch (error) { const { code: number, message } = error as { code: string; message: string }; return { why: WHY[number] ?? number, message }; }
  };
  for (const name of CAT_TEXTS) await db.exec(migration(name));
  await db.exec('SET ROLE anon');
  await call('scene_save', 'owner', ...layoutSave());
  return {
    db, call, now: Date.now,
    // 시계를 밀 수 없으므로 적힌 때를 당긴다.
    minutes: async (count) => {
      await owned(`UPDATE office_cat_state SET used_at = used_at - interval '${count} minutes'; UPDATE office_cat_bonds SET warm_at = warm_at - interval '${count} minutes', met_at = met_at - interval '${count} minutes';
        UPDATE office_cat_mail SET given_at = given_at - interval '${count} minutes', due_at = due_at - interval '${count} minutes';`);
    },
    days: async (count) => {
      // 그날의 일은 날이 열쇠라 멀리 옮겼다가 당긴다(옮기는 도중에 다른 날과 겹치지 않게).
      await owned(`UPDATE office_cat_state SET day = day - ${count}, used_at = used_at - interval '${count} days';
        UPDATE office_cat_bonds SET day = day - ${count}, warm_at = warm_at - interval '${count} days', met_at = met_at - interval '${count} days';
        UPDATE office_loose SET day = day - ${count}; UPDATE office_cat_mail SET given_at = given_at - interval '${count} days', due_at = due_at - interval '${count} days';
        UPDATE office_cat_days SET day = day + 100000; UPDATE office_cat_days SET day = day - 100000 - ${count};`);
    },
    signals: async () => ((await owned('SELECT count(*)::INTEGER AS sent FROM realtime.messages'))[0].rows[0] as { sent: number }).sent,
    fresh: async () => {
      await owned("DELETE FROM office_cat_mail; DELETE FROM office_cat_days; DELETE FROM office_stickies; DELETE FROM office_cat_bonds; DELETE FROM office_loose; UPDATE office_cat_state SET used = 0, used_at = NULL, spilled = 0, tune = DEFAULT, day = DEFAULT; UPDATE office_people SET noprank = false;");
      for (const id of [USERS.alice, USERS.bob]) await call('viewer_set', 'owner', id, true);
    },
    close: () => db.close(),
  };
}

export function memory() {
  const values = new Map<string, string>();
  return { get length() { return values.size; }, key: (at: number) => [...values.keys()][at] ?? null, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, text: string) => { values.set(key, text); }, removeItem: (key: string) => { values.delete(key); } };
}
export function preview(): World & { server(): ReturnType<typeof createOfficeTogetherPreview> } {
  let clock = NOON, sent = 0, server!: ReturnType<typeof createOfficeTogetherPreview>;
  const call: World['call'] = async (name, who, ...args) => {
    const me = USERS[who], does: Record<string, (...args: any[]) => Promise<any>> = {
      cat_read: server.catRead, cat_add: server.catAdd, cat_mess: server.catMess, cat_tune: server.catTune, loose_set: server.looseSet, noprank_set: server.noprankSet, viewer_set: server.viewerSet, sync: server.sync,
      cat_mail: server.catMail, cat_post: server.catPost, cat_diary: server.catDiary, sticky_add: server.stickyAdd, sticky_remove: server.stickyRemove,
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

/** public 에 있는 것 전부의 모습: 표 · 열 · 함수의 글과 권한 · 트리거 · 색인 · 정책 · publication. */
export async function snapshot(db: PGlite): Promise<string[]> {
  return ((await db.query(`
    SELECT 'table ' || c.relname || ' rls=' || c.relrowsecurity || ' ' || COALESCE(c.relacl::text, '') AS what FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r'
    UNION ALL SELECT 'column ' || c.relname || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
    UNION ALL SELECT 'function ' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') definer=' || p.prosecdef || ' ' || COALESCE(array_to_string(p.proconfig, ';'), '') || ' ' || md5(p.prosrc) || ' ' || COALESCE(p.proacl::text, '') FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'
    UNION ALL SELECT 'trigger ' || t.tgname || ' ' || pg_get_triggerdef(t.oid) FROM pg_trigger t WHERE NOT t.tgisinternal
    UNION ALL SELECT 'index ' || indexname || ' ' || indexdef FROM pg_indexes WHERE schemaname = 'public'
    UNION ALL SELECT 'policy ' || policyname FROM pg_policies UNION ALL SELECT 'publication ' || pubname || ' ' || tablename FROM pg_publication_tables
    ORDER BY 1`)).rows as { what: string }[]).map((row) => row.what);
}

/** 앱과 같은 길(서버 API)로 진짜 서버를 부르는 메인의 저장소. */
export async function storeOn(world: { db: PGlite }) {
  const { createOfficeServerStore } = await main();
  const rpc = async (name: string, args: Record<string, unknown>) => {
    const keys = Object.keys(args);
    try { return { data: ((await world.db.query(`SELECT public.${name}(${keys.map((key, at) => `${key} => $${at + 1}`).join(', ')}) AS value`, keys.map((key) => jsonb(args[key])))).rows[0] as { value: unknown }).value, error: null }; } catch (error) { return { data: null, error }; }
  };
  return createOfficeServerStore({ rpc: (name: string, args: Record<string, unknown>) => ({ abortSignal: () => rpc(name, args) }) }, { tokenFor: (id: string) => tokenOf(Object.entries(USERS).find(([, one]) => one === id)![0]) });
}

type Reply = { data: unknown; error: { code: string; message: string } | null };
/** 부른 것을 적어 두는 가짜 서버. reply 를 정하면 그 답을, 아니면 잘된 답(good — 함수 이름마다 하나)을 준다. */
export function fakeServer(good: Record<string, unknown>) {
  const server = {
    calls: [] as { name: string; args: Record<string, unknown> }[], reply: null as Reply | null,
    client: { rpc: (name: string, args: Record<string, unknown>) => ({ abortSignal: async () => { server.calls.push({ name, args }); return server.reply ?? { data: good[name], error: null }; } }) },
  };
  return server;
}

let bundled: Promise<any> | null = null;
/** 메인의 두 파일. electron 과 supabase 는 가짜다. */
export const main = () => bundled ??= build({
  stdin: { contents: "export * from './electron/officeServerStore.ts'; export * from './electron/officeServerIpc.ts';", resolveDir: process.cwd() },
  bundle: true, format: 'esm', platform: 'node', write: false,
  plugins: [{ name: 'no-runtime-io', setup(builder) {
    builder.onResolve({ filter: /^(?:electron|\.\/supabase)$/ }, () => ({ path: 'io', namespace: 'stub' }));
    builder.onLoad({ filter: /./, namespace: 'stub' }, () => ({ contents: 'export const supabase = {}, ipcMain = {};' }));
  } }],
}).then((result) => import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString('base64')}`));
