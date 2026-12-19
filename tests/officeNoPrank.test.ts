/**
 * 사무실 '장난 받지 않기'를 계정에도 적기(v1.170.0, 한솔 결정 7). 사무실을 안 보고 앱만 켠 동료도 그 설정으로 보호하고, 내 모드를 화면에 늘 보인다.
 * - 서버 글(DEVLOG/migrations/2026-12-20-office-noprank.sql)의 글자 모양: 자기 것만(22023) · WHERE 있는 고치기 · 맞추기는 앞 글에서 한 줄만 더한다.
 *   권한 · 신호의 규칙 자체는 tests/fixtures/office/together-cases.ts 의 noPrankCases 한 벌을 미리보기의 가짜 서버가 통과한다(officeTogetherPreview.test.ts).
 *   진짜 SQL 로 돌리는 것은 확인 글(DEVLOG/verification/2026-12-20-office-noprank-smoke.sql)이다.
 * - 메인의 통로 · 공용 읽기 · 맞추는 줄 · 명단 · 무대(앱만 켠 동료의 의자, F 안내 줄) · 화면의 표시.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { OfficeSceneSync } from '../src/features/office/domain/officeSceneSync.ts';
import type { OfficeSceneBridge } from '../src/features/office/domain/officeSceneSync.ts';
import { officeFPrompt } from '../src/features/office/domain/officeInteract.ts';
import { officeMembersFrom } from '../src/features/office/officeOpening.ts';
import type { OfficeMember } from '../src/features/office/render/OfficeStage.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout } from '../src/shared/officeLayout.ts';
import type { OfficeLiveDeed } from '../src/shared/officeDeed.ts';
import { readOfficeNoPrank, readOfficeSync } from '../src/shared/officeTogether.ts';
import type { OfficeAnswer, OfficeSyncAnswer, OfficeSyncHave } from '../src/shared/officeTogether.ts';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import { WorldClock } from './helpers/officeTogetherWorld.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const MIGRATION = read('DEVLOG/migrations/2026-12-20-office-noprank.sql'), GUEST = read('DEVLOG/migrations/2026-12-18-office-guest-art.sql');
const SMOKE = read('DEVLOG/verification/2026-12-20-office-noprank-smoke.sql');

// ─── 서버 글 ───

/** 글 안의 함수 하나(CREATE … 부터 END $$; 까지). */
const fn = (sql: string, name: string) => {
  const at = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  assert.ok(at >= 0, name);
  return sql.slice(at, sql.indexOf('END $$;', at) + 'END $$;'.length);
};

test('서버 글: 칸 하나 · 래퍼 하나 · 맞추기는 앞 글(guest-art)의 것에서 noprank 줄만 더한다 · 40001 · 40P01 이 없다 · 운영 적용 번호가 적혀 있다', () => {
  assert.doesNotMatch(MIGRATION, /40001|40P01/);
  assert.doesNotMatch(MIGRATION, /^\s*(BEGIN|COMMIT);/m);
  assert.match(MIGRATION, /ALTER TABLE public\.office_people ADD COLUMN IF NOT EXISTS noprank BOOLEAN;/);
  assert.match(MIGRATION, /-- 운영 적용: 2026-12-19 20261219074135\(/);
  // 만드는 것은 셋뿐(칸 · 래퍼 · 맞추기). 표 · 트리거 · 정책 · publication 은 없다.
  const made = [...MIGRATION.matchAll(/^(?:CREATE|ALTER|DROP)\s+(?:OR REPLACE\s+)?(\w+)\s+(?:IF NOT EXISTS\s+)?([\w.]+)/gm)].map((m) => `${m[1]} ${m[2]}`);
  assert.deepEqual(made, ['TABLE public.office_people', 'FUNCTION public.office_session_noprank_set', 'FUNCTION public.office_session_sync']);
  assert.doesNotMatch(MIGRATION, /PUBLICATION|CREATE TRIGGER|CREATE POLICY/i);
  // 맞추기: 앞 글의 몸에 마지막 한 덩이(묻는 앱에게만 noprank)만 더한다 — 묻지 않은 앱의 답은 글자 하나 다르지 않다.
  const before = fn(GUEST, 'office_session_sync'), after = fn(MIGRATION, 'office_session_sync');
  const tail = after.slice(after.indexOf("    || CASE WHEN v_have->'noprank' = 'true'::JSONB"), after.indexOf('END $$;'));
  assert.match(tail, /^ {4}\|\| CASE WHEN v_have->'noprank' = 'true'::JSONB THEN jsonb_build_object\('noprank', /);
  assert.match(tail, /WHERE p\.noprank IS NOT NULL AND jsonb_typeof\(v_access->'people'\) = 'array' AND v_access->'people' \? p\.user_id\)\) ELSE '\{\}'::JSONB END;\n$/);
  assert.equal(after.replace(tail, '').replace(/END \$\$;$/, ''), before.replace(/;\nEND \$\$;$/, '\n'), '나머지는 앞 글 그대로');
  // 래퍼: 자기 것만(22023 — 42501 이면 앱이 사무실을 닫는다), 고치는 문장에는 WHERE, 값이 그대로면 고치지 않는다(statement 트리거의 신호).
  const set = fn(MIGRATION, 'office_session_noprank_set');
  assert.match(set, /public\.office_person\(p_session_token, false\)/);
  assert.match(set, /IF p_user_id <> v_user THEN\n\s+RAISE EXCEPTION '내 설정만 바꿀 수 있어요\.' USING ERRCODE = '22023';/);
  assert.match(set, /IF v_was IS DISTINCT FROM p_on THEN\n\s+UPDATE public\.office_people t SET noprank = p_on, updated_at = now\(\) WHERE t\.user_id = v_user;/);
  for (const line of MIGRATION.split('\n').filter((one) => /^\s*(UPDATE|DELETE)\b/.test(one))) assert.match(line, /\bWHERE\b/, line);
  assert.match(set, /SECURITY DEFINER SET search_path = public, pg_temp/);
  // 실행 권한: 둘을 거두고 office_session_ 래퍼에게만 준다.
  assert.match(MIGRATION, /FOREACH signature IN ARRAY ARRAY\['public\.office_session_noprank_set\(TEXT, TEXT, BOOLEAN\)', 'public\.office_session_sync\(TEXT, JSONB\)'\]/);
  assert.match(MIGRATION, /IF signature LIKE 'public\.office_session_%' THEN EXECUTE format\('GRANT EXECUTE/);
  assert.match(MIGRATION, /NOTIFY pgrst, 'reload schema';\n$/);
  // 머리말: 다시 실행의 차례와 되돌리기.
  assert.match(MIGRATION, /together · titles · desk-fun · guest-art 글 가운데 하나라도 다시 실행하면 그 뒤에 이 파일도 다시 실행한다/);
  assert.match(MIGRATION, /--\s+DROP FUNCTION IF EXISTS public\.office_session_noprank_set\(TEXT, TEXT, BOOLEAN\);/);
  // 확인 글은 한 묶음으로 돌고 끝에서 일부러 실패해 모두 되돌린다.
  assert.doesNotMatch(SMOKE, /^BEGIN;/m);
  assert.match(SMOKE, /RAISE EXCEPTION 'OFFICE NOPRANK SMOKE OK — 모두 되돌린다';\nEND \$smoke\$;\n$/);
});

// ─── 공용 읽기 ───

const answer = (over: Record<string, unknown> = {}) => ({
  access: { allowed: true, owner: false, live: true, version: 1, savedAt: null, people: ['me', 'mate'], room: '' },
  scene: { version: 0 }, arts: { now: {}, changed: [] }, people: { now: {}, desks: {}, avatars: {} }, chat: null, ...over,
});

test('공용 읽기: noprank 는 물은 답에만 있고(없으면 칸도 없다) · 켬/끔이 아닌 줄만 버리며 · 모양이 틀리면 모르는 것(null)이다', () => {
  assert.equal('noprank' in readOfficeSync(answer())!, false, 'v1.169.0 과 같은 모양');
  assert.deepEqual(readOfficeSync(answer({ noprank: { mate: true, me: false, odd: 'yes', '': true } }))!.noprank, { mate: true, me: false });
  assert.equal(readOfficeSync(answer({ noprank: [] }))!.noprank, null);
  assert.deepEqual(readOfficeNoPrank({}), {});
  assert.equal(readOfficeNoPrank(null), null);
});

// ─── 메인의 통로 ───

function load(entry: string): Promise<any> {
  return build({
    stdin: { contents: `export * from './${entry}';`, resolveDir: process.cwd() },
    bundle: true, format: 'esm', platform: 'node', write: false,
    plugins: [{ name: 'no-runtime-io', setup(builder) {
      builder.onResolve({ filter: /^\.\/supabase$/ }, () => ({ path: 'db', namespace: 'stub' }));
      builder.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'stub' }));
      builder.onLoad({ filter: /./, namespace: 'stub' }, ({ path }) => ({ contents: path === 'db'
        ? 'export const supabase = {rpc(){throw new Error("unexpected database access")}};'
        : 'export const ipcMain = {handle(){throw new Error("inject ipc in tests")}};' }));
    } }],
  }).then((result) => import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`));
}

test('메인: 내 설정은 세션의 계정 그대로 래퍼에 싣고 · 켬/끔이 아니면 보내지 않으며 · 그 함수가 없는 서버는 not-ready · 맞추기의 물음은 참일 때만 간다', async () => {
  const { createOfficeServerStore } = await load('electron/officeServerStore.ts');
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  let reply: { data: unknown; error: { code: string; message: string } | null } = { data: { on: true }, error: null };
  const client = { rpc: (name: string, args: Record<string, unknown>) => ({ abortSignal: async () => { calls.push({ name, args }); return reply; } }) };
  const store = createOfficeServerStore(client, { tokenFor: (id: string) => `token-${id}` });
  assert.deepEqual(await store.noprankSet('alice', true), { ok: true, value: { on: true } });
  assert.deepEqual(calls, [{ name: 'office_session_noprank_set', args: { p_session_token: 'token-alice', p_user_id: 'alice', p_on: true } }]);
  for (const bad of [null, 'true', 1, undefined]) assert.equal((await store.noprankSet('alice', bad)).why, 'refused');
  assert.equal(calls.length, 1, '틀린 것은 서버에 가지 않는다');
  reply = { data: null, error: { code: 'PGRST202', message: '' } };
  assert.equal((await store.noprankSet('alice', false)).why, 'not-ready');
  reply = { data: null, error: { code: '22023', message: '내 설정만 바꿀 수 있어요.' } };
  assert.deepEqual(await store.noprankSet('alice', false), { ok: false, why: 'refused', message: '내 설정만 바꿀 수 있어요.' });
  // 인자의 이름은 서버 글의 것 그대로다.
  assert.deepEqual(Object.keys(calls[0].args), /FUNCTION public\.office_session_noprank_set\(([^)]*)\)/.exec(MIGRATION)![1].match(/p_\w+/g));
  calls.length = 0;
  reply = { data: answer(), error: null };
  const plain = { scene: 0, pending: [], arts: {}, people: {} };
  await store.sync('alice', { ...plain, noprank: true });
  await store.sync('alice', { ...plain, noprank: 'yes' });
  assert.deepEqual(calls.map((call) => call.args.p_have), [{ ...plain, noprank: true }, plain]);
  // 채널과 다리: office-noprank:set 하나가 자기 것만 받는다(누구의 것인지는 메인의 세션이 정한다).
  assert.match(read('electron/officeServerIpc.ts'), /ipc\.handle\('office-noprank:set', async \(_event, on, as, epoch\) => call\(\{ epoch, claim: \{ as \}, write: true, later: true \}, \(me\) => store\.noprankSet\(me, on\), asIs\)\);/);
  assert.match(read('electron/preload.ts'), /officeNoPrankSet: \(on: boolean, as: string\) => ipcRenderer\.invoke\('office-noprank:set', on, as, canonicalSessionEpoch\),/);
});

// ─── 맞추는 줄 ───

const ME = 'me', MATE = 'mate';
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((done) => setImmediate(done)); };

function open(canSave = true) {
  const clock = new WorldClock(), world = { noprank: undefined as Record<string, boolean> | undefined, haves: [] as OfficeSyncHave[], saves: [] as boolean[] };
  const replies: ((answer: OfficeAnswer<{ on: boolean }>) => void)[] = [];
  const bridge: OfficeSceneBridge = {
    sync: async (have) => {
      world.haves.push(structuredClone(have));
      const value = { ...answer({ access: { allowed: true, owner: false, live: true, version: 1, savedAt: null, people: [MATE, ME], canSave: true } }), scene: { version: 1, format: 1, savedAt: null, mine: false, layout: DEFAULT_OFFICE_LAYOUT } };
      return { ok: true, value: { ...(value as unknown as OfficeSyncAnswer), ...(world.noprank === undefined ? {} : { noprank: { ...world.noprank } }) } };
    },
    saveScene: async () => { throw new Error('손님은 배치를 보내지 않는다'); }, saveMe: async () => ({ ok: true, value: { version: 1 } }),
    saveNoPrank: (on) => { world.saves.push(on); return new Promise((done) => { replies.push(done); }); },
    readFile: async () => null, writeFile: async () => undefined, keepOther: async () => true, localSavedAt: async () => null,
  };
  const sync = new OfficeSceneSync({
    bridge, clock, me: ME, owner: false, canSave, opened: { stored: false, writable: true, known: true }, lines: new Map(),
    host: { scene: () => ({ layout: DEFAULT_OFFICE_LAYOUT, arts: [] }), me: () => ({ desk: { items: [] }, avatar: null }), applyScene: async () => undefined, applyMe: async () => undefined, editing: () => false },
  });
  const pass = async (ms: number) => { for (const until = clock.time + ms; ;) { const next = clock.take(until); if (!next) { clock.time = until; break; } clock.time = Math.max(clock.time, next.at); next.run(); await settle(); } await settle(); };
  return { sync, world, replies, pass };
}

test('맞추는 줄: 늘 묻고(have.noprank) · 답의 켬/끔을 쥐되 같으면 같은 객체 · 옛 서버면 null · 내 것을 적으면 답이 온 뒤에 든다 · 개발 실행은 보내지 않는다', async () => {
  const { sync, world, replies, pass } = open();
  assert.equal(sync.getState().noPrank, null, '묻기 전에는 모른다');
  await sync.start();
  assert.equal(world.haves[0].noprank, true);
  assert.equal(sync.getState().noPrank, null, '칸이 없는 답(이 글 앞의 서버)');
  world.noprank = { [MATE]: true };
  sync.signal(); await pass(6_000);
  const first = sync.getState().noPrank;
  assert.deepEqual([...first!], [[MATE, true]]);
  sync.signal(); await pass(6_000);
  assert.equal(sync.getState().noPrank, first, '같은 답이면 같은 객체(명단을 다시 세우지 않는다)');
  // 내 것을 켠다: 답이 오기 전에는 서버가 말한 그대로, 답이 오면 든다.
  const said = sync.setNoPrank(true);
  await settle();
  assert.deepEqual(world.saves, [true]);
  assert.equal(sync.getState().noPrank, first);
  replies.shift()!({ ok: true, value: { on: true } });
  assert.equal(await said, '');
  assert.deepEqual(Object.fromEntries(sync.getState().noPrank!), { [MATE]: true, [ME]: true });
  // 안 되면 까닭 한 줄(화면은 알리지 않는다) · 쥔 것은 그대로.
  const failed = sync.setNoPrank(false);
  await settle();
  replies.shift()!({ ok: false, why: 'refused', message: '내 설정만 바꿀 수 있어요.' });
  assert.notEqual(await failed, '');
  assert.equal(sync.getState().noPrank!.get(ME), true);
  sync.dispose();
  const dev = open(false);
  await dev.sync.start();
  assert.notEqual(await dev.sync.setNoPrank(true), '');
  assert.deepEqual(dev.world.saves, [], '서버에 쓰지 않는 실행');
  dev.sync.dispose();
});

test('명단: 켠 사람에게만 noPrank 칸이 붙는다(끈 사람 · 모르는 사람은 칸이 없다 — 앞 버전과 같은 모양)', () => {
  const users = [{ id: 'a', name: '가' }, { id: 'b', name: '나' }, { id: 'me', name: '나야' }];
  const members = officeMembersFrom(['a', 'b', 'me'], users, new Map(), 'me', null, new Set(['a']));
  assert.deepEqual(members.map((one) => [one.id, 'noPrank' in one, one.noPrank]), [['a', true, true], ['b', false, undefined]]);
  assert.equal(officeMembersFrom(['a'], users, new Map(), 'me').some((one) => 'noPrank' in one), false);
});

// ─── F 안내 줄 ───

test('F 안내 줄: 할 일이 없을 때 끌 수 없는 의자의 주인을 알리고(운동 기구가 먼저) · 인사만 되는 동료에게 까닭을 붙인다', () => {
  assert.equal(officeFPrompt(null, { refuses: '허혜원' }), '허혜원 님은 장난을 받지 않아요');
  assert.equal(officeFPrompt(null, { busy: '러닝머신', refuses: '허혜원' }), '러닝머신 사용 중');
  assert.equal(officeFPrompt(null, {}), '');
  assert.equal(officeFPrompt({ type: 'person', id: 'u2' }, { person: '장삐쭈', acts: ['hi'], refuses: '장삐쭈' }), 'F 장삐쭈 님에게 인사 · 장난은 받지 않아요');
  assert.equal(officeFPrompt({ type: 'person', id: 'u2' }, { person: '장삐쭈', acts: ['hi'] }), 'F 장삐쭈 님에게 인사');
  assert.equal(officeFPrompt({ type: 'chair', id: 'u2' }, { person: '장삐쭈' }), 'F 장삐쭈 님 의자 끌기');
});

// ─── 무대: 앱만 켠 동료의 의자 ───

const member = (id: string, name: string, noPrank = false): OfficeMember => ({ id, name, desk: null, avatar: null, ...(noPrank ? { noPrank: true as const } : {}) });

/** 동료 working 이 주인인 의자 하나(가운데 3.5, 4.5)와 그 곁의 나. working 은 앱만 켜 두었다(무대에 사람으로 없다). */
async function chairBeside(noPrank: boolean, plays = true) {
  const deeds: OfficeLiveDeed[] = [], prompts: string[] = [];
  const layout: OfficeLayout = { ...DEFAULT_OFFICE_LAYOUT, props: [{ id: 'p-1', kind: 'chair', x: 3, z: 4, rot: 0, seat: { owner: 'working' } }] };
  const run = await runOfficeStage({
    myId: 'me', members: [member('me', 'me'), member('working', '허혜원', noPrank)], plays, nameOf: (u) => (u === 'working' ? '허혜원' : u), terracePreview: true,
    onDeed: (deed) => { deeds.push(deed); }, onPrompt: (text) => { prompts.push(text); },
  }, layout);
  run.dev.place(4.5, 4.5, 'R');
  run.stage.applyLive({ t: 'online', ids: ['working'] });
  run.frames(6);
  const tap = (code: string) => { run.key('keydown', { code }); run.key('keyup', { code }); run.frames(8); };
  return { run, deeds, tap, prompt: () => prompts.at(-1) ?? '' };
}

test('앱만 켠 동료: 계정에 장난 받지 않기를 켰으면 의자를 끌 수 없고 F 안내 줄이 까닭을 말한다 — 끄면(명단이 바뀌면) 바로 끌 수 있다', async (t) => {
  const { run, deeds, tap, prompt } = await chairBeside(true);
  t.after(() => run.stage.dispose());
  assert.equal(prompt(), '허혜원 님은 장난을 받지 않아요');
  tap('KeyF');
  assert.deepEqual(deeds, [], 'F 는 아무 일도 하지 않는다');
  // 내 화면에서 남이 그 의자를 끄는 소식도 받지 않는다(받는 쪽이 정하는 것은 사무실을 보는 동료와 같다).
  run.stage.setMembers([member('me', 'me'), member('working', '허혜원')]);
  run.frames(4);
  assert.equal(prompt(), 'F 허혜원 님 의자 끌기');
  tap('KeyF');
  assert.equal(deeds.at(-1)?.k === 'j' && deeds.at(-1)?.a, 'tow');
});

test('앱만 켠 동료: 설정을 모르면(끈 사람 · 이 글 앞의 서버) v1.169.0 처럼 끌 수 있고, 내가 장난을 받지 않는 중이면 남의 까닭은 적지 않는다', async (t) => {
  const open1 = await chairBeside(false);
  t.after(() => open1.run.stage.dispose());
  assert.equal(open1.prompt(), 'F 허혜원 님 의자 끌기');
  const mine = await chairBeside(true, false);
  t.after(() => mine.run.stage.dispose());
  assert.equal(mine.prompt(), '', '내 모드는 화면 위의 표시가 알린다');
});

// ─── 화면 ───

test('화면: 켜 둔 동안 위쪽 단추 줄의 맨 앞에 작은 표시가 늘 있고, 누르면 끈다 · 사람이 바꾼 것만 계정에 적고, 계정의 내 값이 바뀌면 따른다', () => {
  const view = read('src/features/office/OfficeView.tsx');
  const actions = view.slice(view.indexOf('<div className="office-actions">'));
  assert.match(actions, /^<div className="office-actions">\n\s+\{\/\*[^\n]*\*\/\}\n\s+\{!plays && problem === 'none' && \(\n\s+<button type="button" className="office-noprank"[^\n]*onClick=\{\(\) => \{ changePlays\(true\); focusStage\(\); \}\}>/);
  assert.match(view, /const changePlays = useCallback\(\(next: boolean, told = false\) => \{\n\s+setPlays\(next\);\n\s+if \(!told\) void sync\?\.setNoPrank\(!next\);/);
  assert.match(view, /if \(mine === undefined\) \{ if \(!playsRef\.current\) void sync\?\.setNoPrank\(true\); return; \}\n\s+if \(mine !== before && mine === playsRef\.current\) changePlays\(!mine, true\);/);
  // 설정 파일은 늘 officePrefsWrite 를 거친다(saveOfficeNoPlay).
  assert.match(read('src/features/office/officePlayPrefs.ts'), /writeOfficePrefs/);
  assert.match(read('src/features/office/office.css'), /\.office-noprank \{[^}]*border:1px solid rgb\(var\(--color-accent-sub\)\)/);
});
