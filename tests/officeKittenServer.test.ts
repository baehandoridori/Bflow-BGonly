/**
 * 고양이의 셋째 차례 서버 글(v1.193.0) — 아기 고양이를 만난 때 · 고양이 우편 · 주니어 일기에 쓸 그날의 일.
 * - 서버 글 셋(DEVLOG/migrations/2026-12-24-office-kitten.sql 과 확인 글 · 되돌리는 글)의 글자: 권한 · 거절 번호 · WHERE · 잠금의 차례 · 앱과 같은 이름.
 * - 실행: 같은 이야기(STORIES)를 진짜 서버 글(임시 PGlite, 네트워크 없음)과 미리보기의 가짜 서버가 함께 지나야 한다. 첫째 차례의 이야기는
 *   tests/officeCatServer.test.ts 가 이 서버 글까지 깐 자리에서 돌린다(다시 지은 네 함수가 예전과 같은지는 거기서 본다).
 * - 메인의 통로와 미리보기의 다리. 여기서 볼 수 없는 것: 두 접속이 같은 순간에 부르는 겹침 — 잠금은 글자로 쥔다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createOfficeTogetherBridge } from '../src/mocks/officeTogetherPreview.ts';
import { OFFICE_CAT_DID, OFFICE_CAT_PAPERS, parseOfficeCatDiary, parseOfficeCatMe, parseOfficeCatRead } from '../src/shared/officeCat.ts';
import { OFFICE_NOTE_COLORS } from '../src/shared/officeNotes.ts';
import { CAT_TEXTS, DAY, MINUTE, NOON, OWNER, USERS, boot, code, database, fakeServer, functionBody, jsonb, layoutSave, main, memory, migration, nameOf, preview, read, snapshot, storeOn, tokenOf } from './helpers/officeCatServer.ts';
import type { Who, World } from './helpers/officeCatServer.ts';

const [BEFORE, NAME] = CAT_TEXTS;
const MIGRATION = migration(NAME), SMOKE = read(`DEVLOG/verification/${NAME}-smoke.sql`), ROLLBACK = read(`DEVLOG/verification/${NAME}-rollback.sql`);
const sql = code(MIGRATION);
const TABLES = ['office_cat_mail', 'office_cat_days'];
/** 다시 지은 것 넷과 새 안쪽 함수 하나 · 새 래퍼 셋. */
const REBUILT = ['office_cat_me(TEXT)', 'office_session_cat_read(TEXT)', 'office_session_cat_add(TEXT, JSONB)', 'office_session_cat_mess(TEXT, JSONB, INTEGER, INTEGER)'];
const NOTE = 'office_cat_note(DATE, JSONB)', WRAPPERS = ['office_session_cat_diary(TEXT)', 'office_session_cat_mail(TEXT, TEXT, TEXT, TEXT)', 'office_session_cat_post(TEXT, TEXT)'];

// ─── 서버 글의 글자 ───

test('서버 글이 만드는 것: 표 둘 · 칸 하나 · 새 함수 넷과 다시 짓는 넷뿐이고, 신호 · 정책 · publication 은 하나도 더하지 않는다', () => {
  const made = [...sql.matchAll(/\b(CREATE(?: OR REPLACE)?|ALTER)\s+(TABLE(?: IF NOT EXISTS)?|FUNCTION|TRIGGER|INDEX|POLICY|PUBLICATION|VIEW|SCHEMA|TYPE|SEQUENCE|ROLE|EXTENSION|DEFAULT PRIVILEGES)\s+([\w.%]+)/gi)].map((match) => `${match[1]} ${match[2]} ${match[3]}`);
  const functions = made.filter((what) => what.includes('FUNCTION')).map((what) => what.replace('CREATE OR REPLACE FUNCTION public.', ''));
  assert.deepEqual(made.filter((what) => !what.includes('FUNCTION')), ['ALTER TABLE public.office_cat_bonds', ...TABLES.map((table) => `CREATE TABLE IF NOT EXISTS public.${table}`), 'ALTER TABLE public.%I']);
  assert.deepEqual([...functions].sort(), [...REBUILT, NOTE, ...WRAPPERS].map(nameOf).sort());
  assert.match(sql, /ALTER TABLE public\.office_cat_bonds ADD COLUMN IF NOT EXISTS met_at TIMESTAMPTZ;/);
  // 'drop' 은 그날의 일의 갈래 이름이기도 하다: 따옴표 안의 글은 빼고 본다.
  assert.doesNotMatch(sql.replace(/'[^'\n]*'/g, "''"), /\b(?:DROP|TRUNCATE|REFERENCES|PUBLICATION|TRIGGER|POLICY)\b|realtime\./i);
  for (const name of ['office_cat_me', 'office_session_cat_read', 'office_session_cat_diary']) assert.doesNotMatch(functionBody(sql, name), /\b(?:INSERT|UPDATE|DELETE)\b/, `${name}: 읽기는 표를 고치지 않는다`);
});

test('서버 글: 표 둘은 권한을 거두고, 래퍼만 연다 — 누구인지는 세션이 정하고, 맡긴 사람을 남에게 싣지 않는다', () => {
  assert.match(sql, /IN ARRAY ARRAY\['office_cat_mail', 'office_cat_days'\] LOOP/);
  for (const signature of [...REBUILT.slice(1), ...WRAPPERS]) {
    const body = functionBody(sql, nameOf(signature));
    assert.match(body, /LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS/, signature);
    assert.match(body, /^CREATE OR REPLACE FUNCTION public\.\w+\(p_session_token TEXT\b/, signature);
    assert.equal((body.match(/public\.office_person\(p_session_token, false\);/g) ?? []).length, 1, signature);
    assert.doesNotMatch(body, /p_user_id|p_actor|p_from/, signature);
  }
  for (const signature of [REBUILT[0], NOTE]) assert.match(functionBody(sql, nameOf(signature)), /SECURITY INVOKER SET search_path = public, pg_temp AS/, signature);
  const grants = sql.slice(sql.indexOf('FOREACH signature IN ARRAY'));
  assert.deepEqual([...grants.matchAll(/'public\.(office_\w+\([^)]*\))'/g)].map((match) => match[1]).sort(), [...REBUILT, NOTE, ...WRAPPERS].sort());
  assert.match(grants, /IF signature LIKE 'public\.office_session_%' THEN EXECUTE format\('GRANT EXECUTE ON FUNCTION %s TO %I', signature, role_name\); END IF;/);
  assert.equal((sql.match(/\bGRANT\b/g) ?? []).length, 1);
  assert.match(MIGRATION, /NOTIFY pgrst, 'reload schema';\n$/);
});

test('서버 글: 거절은 22023 뿐이고, 고치고 지우는 문장마다 WHERE 가 있으며, 역슬래시-u 로 적은 글자가 없고, 비밀값이 없다', () => {
  const codes = [...sql.matchAll(/ERRCODE = '(\w+)'/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(codes)], ['22023']);
  assert.equal((sql.match(/RAISE EXCEPTION/g) ?? []).length, codes.length, '거절마다 번호가 있다');
  // 적용하는 도구가 이 표기를 진짜 글자로 바꾼 적이 있다. 그래서 글자를 번호(chr)로 적는다.
  assert.doesNotMatch(MIGRATION, /\\u[0-9a-fA-F]{4}/);
  for (const text of [MIGRATION, SMOKE, ROLLBACK]) {
    assert.doesNotMatch(text, /40001|40P01|serialization_failure|deadlock_detected/i);
    for (const [, statement] of code(text).matchAll(/((?:\bDELETE FROM|(?<!FOR |DO )\bUPDATE)\s+public\.[^;]*);/g)) {
      let own = statement;
      while (/\([^()]*\)/.test(own)) own = own.replace(/\([^()]*\)/g, '');
      assert.match(own, /\bWHERE\b/, statement);
    }
    assert.doesNotMatch(code(text), /\buuidv7\(|\buuidv4\(|\buuid_extract|\bcasefold\(|\barray_sort\(|\bRETURNING\s+(?:WITH\b|old\.|new\.)|\bVIRTUAL\b|\bNOT ENFORCED\b|\bWITHOUT OVERLAPS\b/i);
    assert.doesNotMatch(text, /eyJ[A-Za-z0-9_-]{10,}|sb_(?:publishable|secret)_|https?:\/\/|\.supabase\.(?:co|in)/);
  }
});

test('서버 글과 앱의 이름이 같다: 점수 없는 일 일곱 · 쪽지의 색 다섯 · 책상의 장수', () => {
  assert.ok(functionBody(sql, 'office_session_cat_add').includes(`v_names CONSTANT TEXT[] := ARRAY[${OFFICE_CAT_DID.map((name) => `'${name}'`).join(', ')}];`));
  assert.deepEqual(OFFICE_CAT_PAPERS, OFFICE_NOTE_COLORS);
  const colors = `(${OFFICE_CAT_PAPERS.map((color) => `'${color}'`).join(', ')})`, mail = functionBody(sql, 'office_session_cat_mail');
  assert.ok(sql.includes(`CHECK (color IN ${colors})`) && mail.includes(`p_color NOT IN ${colors}`));
  // 쪽지 붙이기와 같은 규칙: 80자 · 책상에 여섯 · 한 사람이 둘.
  const sticky = functionBody(code(migration('2026-12-19-office-sticky-retention')), 'office_session_sticky_add');
  for (const same of ['length(v_body) NOT BETWEEN 1 AND 80', 'v_all >= 6', 'v_mine >= 2', "pg_advisory_xact_lock(hashtext('public.office_stickies'));"]) assert.ok(sticky.includes(same) && mail.includes(same), same);
  // 고친 넷은 앞 글의 한 줄 한 줄을 지닌다(인자 이름이 바뀌면 배포된 앱이 못 부른다).
  for (const signature of REBUILT) {
    const args = (text: string) => new RegExp(`FUNCTION public\\.${nameOf(signature)}\\(([^)]*)\\)`).exec(text)?.[1];
    assert.equal(args(sql), args(code(migration(BEFORE))), signature);
  }
});

test('서버 글의 잠금: 쥔 뒤에 시각을 읽고, 그날의 일은 맨 뒤에 한 번, 갈래의 차례로만 쥔다', () => {
  assert.match(sql.trimStart(), /^SET LOCAL lock_timeout = '5s';\nSET LOCAL statement_timeout = '45s';\n/);
  assert.match(functionBody(sql, 'office_cat_note'), /ORDER BY e\.v->>'kind'\n {2}ON CONFLICT \(day, kind\) DO UPDATE SET/);
  const inOrder = (name: string, marks: string[]) => {
    const body = functionBody(sql, name), at = marks.map((mark) => body.indexOf(mark));
    assert.ok(at.every((one) => one > 0), `${name}: ${marks[at.indexOf(-1)] ?? ''}`);
    assert.deepEqual([...at].sort((a, b) => a - b), at, name);
    assert.equal(body.split('office_cat_note(').length - 1, marks.some((mark) => mark.includes('office_cat_note')) ? 1 : 0, name);
  };
  inOrder('office_session_cat_add', ["ERRCODE = '22023'", 'ON CONFLICT (user_id) DO NOTHING;', 'WHERE t.user_id = v_user FOR UPDATE;', 'v_now := clock_timestamp();', 'UPDATE public.office_cat_bonds t', 'PERFORM public.office_cat_note(']);
  inOrder('office_session_cat_mess', ["pg_advisory_xact_lock(hashtext('public.office_loose'));", 'WHERE id = 1 FOR UPDATE;', 'v_now := clock_timestamp();', "RETURN jsonb_build_object('ok', false, 'n', 0);", 'PERFORM public.office_cat_note(']);
  inOrder('office_session_cat_mail', ["pg_advisory_xact_lock(hashtext('public.office_stickies'));", 'v_now := clock_timestamp();', 'SELECT 1 FROM public.office_cat_mail', 'SELECT count(*)', 'INSERT INTO public.office_cat_mail(']);
  // 옮길 것이 없으면 쪽지 표에 닿지 않는다: 문장마다 나가는 신호라, 빈 INSERT 로도 모두를 깨운다.
  inOrder('office_session_cat_post', ["pg_advisory_xact_lock(hashtext('public.office_stickies'));", 'v_now := clock_timestamp();', 'IF EXISTS (SELECT 1 FROM public.office_cat_mail', 'INSERT INTO public.office_stickies(', 'PERFORM public.office_cat_note(']);
});

test('세 글이 서로의 이름을 맞게 적고 BEGIN · COMMIT 이 없다: 되돌리는 글은 만든 것만 빠짐없이 지우고, 앞 글을 먼저 다시 실행하라고 적는다', () => {
  for (const name of [`DEVLOG/migrations/${NAME}.sql`, `DEVLOG/verification/${NAME}-smoke.sql`, `DEVLOG/verification/${NAME}-rollback.sql`]) assert.ok(existsSync(new URL(`../${name}`, import.meta.url)) && MIGRATION.includes(name), name);
  for (const text of [MIGRATION, SMOKE, ROLLBACK]) assert.doesNotMatch(code(text), /\bBEGIN\s*(?:;|TRANSACTION|WORK)|\bSTART\s+TRANSACTION\b|\bCOMMIT\b|\bROLLBACK\b/i);
  assert.match(code(SMOKE).trimStart(), /^SET LOCAL lock_timeout = '3s';\nSET LOCAL statement_timeout = '45s';\s+DO \$smoke\$\n/);
  assert.match(SMOKE, /RAISE EXCEPTION 'OFFICE KITTEN SMOKE OK — 모두 되돌린다';\nEND \$smoke\$;\n$/);
  const dropped = [...code(ROLLBACK).matchAll(/DROP (FUNCTION|TABLE) IF EXISTS public\.([^;]+);/g)].map((match) => match[2]);
  assert.deepEqual([...dropped].sort(), [...TABLES, NOTE, ...WRAPPERS].sort());
  assert.match(code(ROLLBACK), /ALTER TABLE IF EXISTS public\.office_cat_bonds DROP COLUMN IF EXISTS met_at;/);
  assert.equal((code(ROLLBACK).match(/\bDROP\b/g) ?? []).length, dropped.length + 1);
  assert.doesNotMatch(code(ROLLBACK), /\bCASCADE\b/i);
  assert.ok(ROLLBACK.includes(`DEVLOG/migrations/${BEFORE}.sql`));
});

// ─── 이야기 ───

const done = (over: Record<string, unknown> = {}) => ({ pet: 0, call: 0, lap: 0, got: [], ...over });
const add = async (world: World, who: Who, over: Record<string, unknown>) => { const me = await world.call('cat_add', who, done(over)); assert.deepEqual(parseOfficeCatMe(me), me); return me; };
const reads = async (world: World, who: Who) => { const page = await world.call('cat_read', who); assert.deepEqual(parseOfficeCatRead(page), page); return page; };
const mailOf = async (world: World, who: Who) => (await reads(world, who)).mail as any[];
const give = (world: World, who: Who, to: unknown, text: unknown = '점심 뭐 먹을래?', color: unknown = 'pink') => world.call('cat_mail', who, to, text, color);
const back = (world: World, who: Who) => world.call('cat_mail', who, null, null, null);
const refused = (message: string) => ({ why: 'refused', message });
const today = (world: World, back = 0) => new Date(world.now() - back * DAY + 9 * 3_600_000).toISOString().slice(0, 10);
/** 그날의 일: 갈래 → `수 누구 무엇`. */
async function dayOf(world: World, who: Who, ago = 0): Promise<Record<string, string>> {
  const diary = await world.call('cat_diary', who);
  assert.deepEqual(parseOfficeCatDiary(diary), diary);
  assert.ok(Math.abs(diary.now - world.now()) < MINUTE);
  return Object.fromEntries(diary.days.filter(([day]: string[]) => day === today(world, ago)).map(([, kind, n, one, what]: unknown[]) => [kind, [n, one ?? '-', what ?? '-'].join(' ')]));
}
/** 앨리스의 책상에 붙은 쪽지: `붙인 사람 글 색`. */
const papers = async (world: World, desk = 'alice') => ((await world.call('sync', 'owner', { stickies: {} })).stickies.changed[desk] ?? []).map((one: any) => `${one.by} ${one.text} ${one.color}`);
const paperId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const STORIES: [title: string, run: (world: World) => Promise<void>][] = [
  ['만난 때: 처음에는 아직이고, 상자를 열면 적히며, 다시 열어도 앞의 것이 남는다 — 점수는 그대로이고 사람마다 따로다', async (world) => {
    assert.equal((await reads(world, 'alice')).me.met, null);
    const first = await add(world, 'alice', { met: true });
    assert.ok(Math.abs(first.met - world.now()) < MINUTE);
    assert.deepEqual([first.points, first.today], [0, [0, 0, 0, 0]]);
    await world.minutes(30);
    const again = await add(world, 'alice', { met: true, pet: 1 });
    assert.deepEqual([Math.round((world.now() - again.met) / MINUTE), again.points], [30, 1]);
    assert.equal((await reads(world, 'bob')).me.met, null);
    assert.deepEqual([(await dayOf(world, 'bob')).met, (await reads(world, 'alice')).me.met], ['1 alice -', again.met], '만난 것은 한 번만 센다');
    // 점수가 먼저 있던 사람도, 뒤에 점수를 얻어도 만난 때는 그대로다.
    await add(world, 'bob', { pet: 2 });
    const bob = await add(world, 'bob', { met: true });
    assert.deepEqual([bob.points, typeof bob.met], [2, 'number']);
    assert.equal((await add(world, 'bob', { pet: 1, got: [2] })).met, bob.met);
    await world.days(3);
    assert.deepEqual([(await reads(world, 'bob')).me.points, Math.round((world.now() - (await reads(world, 'bob')).me.met) / DAY)], [5, 3]);
  }],
  ['그날의 일: 한 만큼 세고(점수의 한도와 다르다), 헬리콥터는 가장 큰 수, 마지막 사람의 이름이 남는다 — 하나도 없으면 비어 있다', async (world) => {
    assert.deepEqual(await world.call('cat_diary', 'alice').then(({ since, days }: any) => [since, days]), [null, []]);
    await add(world, 'alice', {});
    assert.deepEqual(await dayOf(world, 'alice'), {});
    await add(world, 'alice', { pet: 9, call: 3, lap: 2, got: [5, 6], did: { ride: 1, heli: 4, dig: 2, rod: 30, cling: 1, photo: 1, kid: 2 } });
    await add(world, 'bob', { pet: 1, got: [1], did: { heli: 2, kid: 1 } });
    assert.deepEqual(await dayOf(world, 'owner'), {
      pet: '10 bob -', call: '3 alice -', lap: '2 alice -', gift: '2 bob 1', ride: '1 alice -', heli: '4 bob -', dig: '2 alice -', rod: '30 alice -', cling: '1 alice -', photo: '1 alice -', kid: '3 bob -',
    });
    // 하루에 하나만 세는 선물은 두 번째부터 적지 않는다. 점수가 다 찬 뒤에도 쓰다듬은 수는 는다.
    await add(world, 'bob', { pet: 100, got: [2] });
    assert.deepEqual(await dayOf(world, 'owner').then(({ pet, gift }) => [pet, gift]), ['110 bob -', '2 bob 1']);
    for (let turn = 0; turn < 10; turn++) await add(world, 'alice', { pet: 100 });
    assert.equal((await dayOf(world, 'owner')).pet, '999 alice -', '아주 많으면 거기서 멈춘다');
  }],
  ['그날의 일: 툭툭 떨어뜨린 것 · 치운 것 · 우당탕탕. 받아 주지 않은 것은 적지 않는다', async (world) => {
    const drop = (k: string, x: number) => ({ o: 'alice', k, x, z: 0, ax: 1, az: 1 }), home = (k: string, x: number) => ({ o: 'alice', k, x, z: 0 });
    await world.call('cat_mess', 'bob', [drop('mug', 0), drop('plant', 1), drop('mug', 0)]);
    await world.call('cat_mess', 'owner', [home('mug', 0), home('none', 5)]);
    assert.deepEqual(await dayOf(world, 'alice'), { drop: '2 alice plant', fix: `1 ${OWNER} -` });
    await world.call('cat_mess', 'bob', [drop('mug', 0), drop('cup', 2)], 1, 7);
    await world.call('cat_mess', 'alice', [drop('cup', 3)], 2, 5);
    assert.deepEqual(await dayOf(world, 'alice'), { drop: '2 alice plant', fix: `1 ${OWNER} -`, riot: '1 - -', spill: '7 - -' });
  }],
  ['일기: 열나흘까지, 첫날은 늘 알려 주고, 날마다 따로 센다 · 장난 받지 않기를 켰거나 명단에서 빠진 사람의 이름은 보이지 않는다', async (world) => {
    await add(world, 'alice', { pet: 3 });
    await world.days(5);
    await add(world, 'bob', { pet: 1, did: { ride: 1 } });
    assert.deepEqual([await dayOf(world, 'alice', 5), await dayOf(world, 'alice')], [{ pet: '3 alice -' }, { pet: '1 bob -', ride: '1 bob -' }]);
    await world.call('noprank_set', 'bob', 'bob', true);
    assert.deepEqual(await dayOf(world, 'alice'), { pet: '1 - -', ride: '1 - -' }, '이미 적힌 이름도 보이지 않는다');
    await add(world, 'bob', { did: { cling: 1, ride: 1 } });
    await world.call('noprank_set', 'bob', 'bob', false);
    assert.deepEqual(await dayOf(world, 'alice'), { pet: '1 bob -', ride: '2 bob -', cling: '1 - -' }, '켜 둔 동안의 이름은 적히지 않았다');
    await world.call('viewer_set', 'owner', 'bob', false);
    assert.equal((await dayOf(world, 'alice')).ride, '2 - -');
    await world.days(8);
    assert.deepEqual([await dayOf(world, 'alice', 13), await dayOf(world, 'alice', 8)], [{ pet: '3 alice -' }, { pet: '1 - -', ride: '2 - -', cling: '1 - -' }]);
    await world.days(1);
    const { since, days } = await world.call('cat_diary', 'alice');
    assert.deepEqual([since, [...new Set(days.map(([day]: string[]) => day))]], [today(world, 14), [today(world, 9)]]);
  }],
  ['쪽지 맡기기: 10~40분 뒤로 잡고, 글은 다듬어 맡긴 사람에게만 보이며, 한 사람에 한 장이다 — 되돌려 받으면 없던 일이다', async (world) => {
    const sent = await give(world, 'alice', 'bob', '  점심\n  뭐 먹을래? '), { mail } = sent;
    assert.deepEqual({ ...sent, mail: { ...mail, at: 0, due: 0 } }, { ok: true, mail: { to: 'bob', color: 'pink', text: '점심 뭐 먹을래?', at: 0, due: 0 } });
    assert.ok(Math.abs(mail.at - world.now()) < MINUTE);
    assert.ok(mail.due - mail.at >= 10 * MINUTE && mail.due - mail.at <= 40 * MINUTE, `${(mail.due - mail.at) / MINUTE}`);
    assert.deepEqual([await mailOf(world, 'alice'), await mailOf(world, 'bob'), await mailOf(world, 'owner')], [[mail], [{ to: 'bob', color: 'pink', due: mail.due }], [{ to: 'bob', color: 'pink', due: mail.due }]]);
    assert.deepEqual(await give(world, 'alice', 'owner'), refused('사무실에 들어올 수 있는 사람에게만 보낼 수 있어요.'), '이름이 아니라 계정이다');
    assert.deepEqual(await give(world, 'alice', OWNER), refused('한 번에 한 장만 맡길 수 있어요. 앞의 쪽지가 도착한 다음에 맡겨 주세요.'));
    // 다른 사람은 맡길 수 있고, 가져다줄 차례대로 보인다.
    await give(world, 'bob', 'alice', '커피', 'blue');
    const both = await mailOf(world, 'owner');
    assert.deepEqual([both.length, both[0].due <= both[1].due, both.some((one) => 'text' in one)], [2, true, false]);
    for (let turn = 0; turn < 2; turn++) assert.deepEqual(await back(world, 'alice'), { ok: true, mail: null });
    assert.deepEqual((await mailOf(world, 'alice')).map((one) => one.to), ['alice']);
    assert.equal((await give(world, 'alice', OWNER)).ok, true);
    await world.days(2);
    assert.equal((await mailOf(world, 'alice')).length, 2, '날이 바뀌어도 그대로 물고 있다');
    assert.deepEqual(await dayOf(world, 'owner'), {}, '맡긴 것은 일기거리가 아니다');
  }],
  ['배달: 때가 되기 전에는 붙지 않고, 되면 여러 번 불러도 한 번만 붙는다 — 맡긴 사람의 이름으로, 신호는 붙었을 때 하나', async (world) => {
    await give(world, 'bob', 'alice', '고맙다', 'blue');
    const before = await world.signals(), post = (who: Who, to: unknown = 'alice') => world.call('cat_post', who, to);
    assert.deepEqual([await post('owner'), await post('alice', 'bob'), await papers(world)], [{ n: 0 }, { n: 0 }, []]);
    assert.equal(await world.signals(), before);
    await world.minutes(40);
    assert.deepEqual([await post('owner'), await post('alice'), await post('bob')], [{ n: 1 }, { n: 0 }, { n: 0 }]);
    assert.deepEqual([await papers(world), await mailOf(world, 'bob'), await world.signals() - before], [['bob 고맙다 blue'], [], 1]);
    assert.deepEqual(await dayOf(world, 'owner'), { mail: '1 alice -' });
    // 한 책상으로 가는 두 장은 한 번에 붙는다. 붙은 뒤에는 여느 쪽지라, 붙인 사람이 뗄 수 있다.
    await give(world, 'bob', 'alice', '둘째', 'green');
    await give(world, 'owner', 'alice', '셋째', 'yellow');
    await world.minutes(40);
    assert.deepEqual(await post('bob'), { n: 2 });
    assert.deepEqual((await papers(world)).sort(), ['bob 고맙다 blue', 'bob 둘째 green', `${OWNER} 셋째 yellow`].sort());
    const [first] = (await world.call('sync', 'owner', { stickies: {} })).stickies.changed.alice;
    assert.equal((await world.call('sticky_remove', 'bob', first.id)).why, undefined);
    assert.equal((await papers(world)).length, 2);
  }],
  ['책상의 장수: 붙은 것과 물고 있는 것을 함께 센다(한 사람이 둘, 모두 여섯) · 찬 책상에도 물고 온 것은 붙는다', async (world) => {
    for (const [at, who] of ([[1, 'bob'], [2, 'owner']] as const)) assert.equal((await world.call('sticky_add', who, 'alice', paperId(at), `${at}`, 'pink')).why, undefined);
    assert.equal((await give(world, 'bob', 'alice')).ok, true);
    await back(world, 'bob');
    await world.call('sticky_add', 'bob', 'alice', paperId(3), '3', 'pink');
    assert.deepEqual(await give(world, 'bob', 'alice'), refused('한 책상에는 2장까지 붙일 수 있어요. 앞의 것을 떼고 맡겨 주세요.'));
    assert.equal((await give(world, 'owner', 'alice', '물고 온 것')).ok, true);
    // 자기 책상에는 몇 장이든 붙인다: 넷에 물고 있는 하나가 더해져 다섯, 하나 더 붙이면 여섯이다.
    for (const at of [4, 5]) await world.call('sticky_add', 'alice', 'alice', paperId(at), `${at}`, 'pink');
    await world.call('viewer_set', 'owner', 'carol', true);
    assert.deepEqual(await give(world, 'carol', 'alice'), refused('이 책상에는 쪽지를 6장까지 붙일 수 있어요.'));
    await world.call('viewer_set', 'owner', 'carol', false);
    await world.call('sticky_add', 'alice', 'alice', paperId(6), '6', 'pink');
    await world.minutes(40);
    assert.deepEqual(await world.call('cat_post', 'bob', 'alice'), { n: 1 });
    const seen = await papers(world);
    assert.deepEqual([seen.length, seen.at(-1)], [6, `${OWNER} 물고 온 것 pink`], '가장 새 여섯 장이 보인다');
  }],
  ['받을 사람이 명단에서 빠지면 남에게는 보이지 않고 붙지도 않지만, 맡긴 사람은 되돌려 받을 수 있다', async (world) => {
    await give(world, 'alice', 'bob');
    await world.call('viewer_set', 'owner', 'bob', false);
    await world.minutes(40);
    assert.deepEqual([(await mailOf(world, 'alice')).length, await mailOf(world, 'owner')], [1, []]);
    assert.deepEqual(await world.call('cat_post', 'alice', 'bob'), refused('사무실에 들어올 수 있는 사람에게만 보낼 수 있어요.'));
    await back(world, 'alice');
    assert.deepEqual(await mailOf(world, 'alice'), []);
  }],
  ['모양이 어긋난 것은 거절하고 아무것도 남기지 않는다 · 명단 밖의 사람은 셋 다 볼 수 없다', async (world) => {
    const before = await world.signals(), shape = refused('고양이에게 한 일의 모양이 올바르지 않아요.');
    for (const [at, bad] of [{ met: 1 }, { met: null }, { met: 'true' }, { did: null }, { did: [] }, { did: 1 }, { did: { pet: 1 } }, { did: { ride: 0 } }, { did: { ride: 101 } }, { did: { ride: 1.5 } }, { did: { ride: '1' } }, { did: { ride: null } }].entries()) {
      assert.deepEqual(await world.call('cat_add', 'alice', done({ pet: 1, ...bad })), shape, `${at}`);
    }
    assert.deepEqual(await give(world, 'alice', 'alice'), refused('내 책상으로는 보낼 수 없어요.'));
    for (const to of ['carol', 'nobody', '']) assert.deepEqual(await give(world, 'alice', to), refused('사무실에 들어올 수 있는 사람에게만 보낼 수 있어요.'), to);
    for (const text of ['', '   ', '\n\t', null, '가'.repeat(81)]) assert.deepEqual(await give(world, 'alice', 'bob', text), refused('쪽지는 80자까지 쓸 수 있어요.'), JSON.stringify(text));
    for (const color of ['red', '', null, 'Pink']) assert.deepEqual(await give(world, 'alice', 'bob', '글', color), refused('쪽지의 색이 올바르지 않아요.'), String(color));
    for (const to of [null, 'carol', 'nobody']) assert.equal((await world.call('cat_post', 'alice', to)).why, 'refused', String(to));
    assert.deepEqual([(await reads(world, 'alice')).me.points, await mailOf(world, 'alice'), await dayOf(world, 'alice')], [0, [], {}]);
    for (const [name, ...args] of [['cat_mail', 'alice', '글', 'pink'], ['cat_mail', null, null, null], ['cat_post', 'alice'], ['cat_diary']] as const) assert.equal((await world.call(name, 'carol', ...args)).why, 'denied', name);
    assert.equal((await give(world, 'alice', 'bob', '가'.repeat(80))).ok, true, '여든 자는 된다');
    assert.equal(await world.signals(), before, '남의 PC 를 깨우지 않는다');
  }],
];

test('가짜 서버(미리보기): 이야기 전부', async (t) => {
  const world = preview();
  for (const [title, run] of STORIES) await t.test(title, async () => { await world.fresh(); await run(world); });
});

test('진짜 서버 글(PGlite): 이야기 전부, 다듬는 글자가 쪽지 붙이기와 같고, 메인의 통로가 그 서버를 그대로 부른다', async (t) => {
  const world = await database();
  try {
    for (const [title, run] of STORIES) await t.test(title, async () => { await world.fresh(); await run(world); });
    await t.test('다듬기: 글자 하나하나를 쪽지 붙이기의 것과 똑같이 본다(BMP 전부)', async () => {
      const sticky = /regexp_replace\(COALESCE\(p_body, ''\), ('\[[^']+'), ' ', 'g'\)/.exec(functionBody(migration('2026-12-19-office-sticky-retention'), 'office_session_sticky_add'))![1];
      const mine = /v_blank CONSTANT TEXT := ([\s\S]*?);/.exec(functionBody(sql, 'office_session_cat_mail'))![1];
      await world.db.exec('RESET ROLE');
      const { rows } = await world.db.query(`SELECT count(*)::INTEGER AS all, count(*) FILTER (WHERE (chr(i) ~ ${sticky}) IS DISTINCT FROM (chr(i) ~ (${mine})))::INTEGER AS differ, count(*) FILTER (WHERE chr(i) ~ (${mine}))::INTEGER AS blank
        FROM generate_series(1, 65535) i WHERE i NOT BETWEEN 55296 AND 57343`);
      await world.db.exec('SET ROLE anon');
      const [{ all, differ, blank }] = rows as { all: number; differ: number; blank: number }[];
      assert.deepEqual([all, differ, blank > 90], [63487, 0, true]);
    });
    await t.test('메인의 통로: 이름 붙인 인자로 부르고 답을 읽는다(서버 API 와 같은 길)', async () => {
      await world.fresh();
      const store = await storeOn(world);
      const met = await store.catAdd('alice', done({ met: true, did: { kid: 2 } }));
      assert.equal(typeof met.value.met, 'number');
      const sent = await store.catMail('alice', 'bob', ' 점심? ', 'green');
      assert.deepEqual([sent.ok, sent.value.mail.text, sent.value.mail.color], [true, '점심?', 'green']);
      assert.deepEqual((await store.catRead('alice')).value.mail, [sent.value.mail]);
      assert.deepEqual(await store.catPost('bob', 'bob'), { ok: true, value: { n: 0 } });
      assert.deepEqual(await store.catMail('alice', null), { ok: true, value: { mail: null } });
      assert.deepEqual((await store.catDiary('bob')).value.days.map((row: any) => row.slice(1)), [['kid', 2, 'alice', null], ['met', 1, 'alice', null]]);
      assert.equal((await store.catDiary('carol')).why, 'denied');
      assert.equal((await store.catMail('alice', 'carol', '글', 'pink')).why, 'refused');
    });
  } finally { await world.close(); }
});

test('진짜 서버 글(PGlite): 예행은 아무것도 남기지 않고, 여러 번 돌려도 같으며, 적힌 줄은 그대로다 · 앞 글을 다시 돌리고 되돌리면 앞 모습이다', async () => {
  const db = await boot(), smoke = (text = SMOKE) => assert.rejects(db.exec(text), { message: /^OFFICE KITTEN SMOKE OK/ });
  try {
    await db.exec(migration(BEFORE));
    const before = await snapshot(db);
    await smoke(`${MIGRATION}\n${SMOKE}`);
    assert.deepEqual(await snapshot(db), before, '예행 뒤에는 칸도 표도 함수도 남지 않는다');
    await db.exec(MIGRATION);
    const once = await snapshot(db), ours = once.filter((what) => !before.includes(what));
    await db.exec(MIGRATION);
    assert.deepEqual(await snapshot(db), once);
    const named = (kind: string) => ours.filter((what) => what.startsWith(`${kind} `)).map((what) => /^\w+ (\w+)/.exec(what)![1]);
    assert.deepEqual([named('table'), named('function')], [[...TABLES].sort(), [...REBUILT, NOTE, ...WRAPPERS].map(nameOf).sort()]);
    assert.ok(ours.every((what) => /^(?:table|column|function|index) office_(?:session_)?cat_/.test(what)), '트리거 · 정책 · publication 이 없다');
    const can = async (role: string, query: string, name: string) => ((await db.query(`SELECT ${query} AS can`, [role, name])).rows[0] as { can: boolean }).can;
    for (const role of ['anon', 'authenticated']) {
      for (const table of TABLES) for (const right of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) assert.equal(await can(role, `has_table_privilege($1, $2, '${right}')`, `public.${table}`), false, `${role} ${right} ${table}`);
      for (const signature of [...REBUILT, NOTE, ...WRAPPERS]) assert.equal(await can(role, "has_function_privilege($1, $2, 'EXECUTE')", `public.${signature}`), signature.startsWith('office_session_'), `${role} ${signature}`);
    }
    await smoke();
    // 실제 사람의 줄이 있어도 확인 글이 통하고, 다시 적용해도 확인해도 그 줄은 글자 하나 달라지지 않는다.
    const call = (name: string, who: Who, ...args: unknown[]) => { const values = [tokenOf(who), ...args.map(jsonb)]; return db.query(`SELECT public.office_session_${name}(${values.map((_, at) => `$${at + 1}`).join(', ')})`, values); };
    await call('scene_save', 'owner', ...layoutSave());
    for (const id of ['alice', 'bob']) await call('viewer_set', 'owner', id, true);
    for (const who of ['owner', 'alice', 'bob'] as const) await call('cat_add', who, done({ pet: 3, got: [1], met: true, did: { ride: 2 } }));
    await call('cat_mail', 'alice', 'bob', '가는 중', 'pink');
    await call('sticky_add', 'bob', 'alice', paperId(1), '붙어 있던 것', 'blue');
    const rows = async () => JSON.stringify(await Promise.all(['office_cat_bonds', 'office_cat_state', 'office_cat_mail', 'office_cat_days', 'office_stickies', 'office_people', 'users'].map(async (table) => (await db.query(`SELECT * FROM ${table} ORDER BY 1, 2`)).rows)));
    const real = await rows();
    await smoke();
    // 앞 글을 다시 돌리면 이 글도 다시 돌린다: 그러면 다시 같은 모습이고, 적힌 줄도 그대로다.
    for (const text of [migration(BEFORE), MIGRATION]) await db.exec(text);
    assert.deepEqual([await snapshot(db), await rows()], [once, real]);
    await db.exec(migration(BEFORE));
    for (let turn = 0; turn < 2; turn++) await db.exec(ROLLBACK);
    assert.deepEqual(await snapshot(db), before);
    assert.equal(((await db.query("SELECT count(*)::INTEGER AS left FROM office_cat_bonds WHERE points > 0")).rows[0] as { left: number }).left, 3, '사이는 그대로다');
  } finally { await db.close(); }
});

// ─── 메인의 통로와 미리보기의 다리 ───

const MAIL = { to: 'bob', color: 'pink', due: NOON + 20 * MINUTE, text: '점심?', at: NOON };
const ME = { points: 3, warm: 3, today: [1, 0, 1, 0], gifts: [1, 0, 0, 0, 0, 0, 0, 0], met: NOON };
const DIARY = { now: NOON, since: '2026-12-20', days: [['2026-12-23', 'ride', 1, 'alice', null], ['2026-12-23', 'drop', 2, null, 'mug']] };
const GOOD = { office_session_cat_mail: { ok: true, mail: MAIL }, office_session_cat_post: { n: 1 }, office_session_cat_diary: DIARY, office_session_cat_add: ME };

test('메인: 셋을 세션 토큰으로 부르고 아는 칸만 싣는다 — 만난 것과 점수 없는 일은 있을 때만', async () => {
  const { createOfficeServerStore } = await main();
  const server = fakeServer(GOOD), store = createOfficeServerStore(server.client, { tokenFor: (id: string) => `token-${id}` }), token = { p_session_token: 'token-alice' };
  assert.deepEqual(await store.catMail('alice', 'bob', ' 점심\n?  ', 'pink'), { ok: true, value: { mail: MAIL } });
  assert.deepEqual(await store.catPost('alice', 'bob'), { ok: true, value: { n: 1 } });
  assert.deepEqual(await store.catDiary('alice'), { ok: true, value: DIARY });
  assert.deepEqual(await store.catAdd('alice', { ...done({ met: true, did: { ride: 1 } }), extra: 1 }), { ok: true, value: ME });
  await store.catAdd('alice', done({ met: undefined, did: undefined }));
  server.reply = { data: { ok: true, mail: null }, error: null };
  assert.deepEqual(await store.catMail('alice', null, '남은 글', 'red'), { ok: true, value: { mail: null } });
  assert.deepEqual(server.calls.map(({ name, args }) => [name, args]), [
    ['office_session_cat_mail', { ...token, p_to: 'bob', p_body: '점심 ?', p_color: 'pink' }], ['office_session_cat_post', { ...token, p_to: 'bob' }], ['office_session_cat_diary', token],
    ['office_session_cat_add', { ...token, p_done: done({ met: true, did: { ride: 1 } }) }], ['office_session_cat_add', { ...token, p_done: done() }],
    ['office_session_cat_mail', { ...token, p_to: null, p_body: null, p_color: null }],
  ]);
  for (const { name, args } of server.calls) assert.deepEqual(Object.keys(args), new RegExp(`FUNCTION public\\.${name}\\(([^)]*)\\)`).exec(sql)?.[1].match(/p_\w+/g), name);
});

test('메인: 어긋난 것은 서버에 보내지 않고, 답의 모양이 어긋나면 조용한 실패이며, 이 서버 글이 없으면 not-ready 다', async () => {
  const { createOfficeServerStore } = await main();
  const server = fakeServer(GOOD), store = createOfficeServerStore(server.client, { tokenFor: (id: string) => `token-${id}` });
  const bad = [
    ...[['', '글', 'pink'], [1, '글', 'pink'], [undefined, '글', 'pink'], ['bob', '', 'pink'], ['bob', ' \n', 'pink'], ['bob', null, 'pink'], ['bob', '글', 'red'], ['bob', '글', null]].map(([to, text, color]) => store.catMail('alice', to, text, color)),
    ...[null, '', 1, {}].map((to) => store.catPost('alice', to)),
    ...[{ met: false }, { met: 1 }, { met: null }, { did: null }, { did: [] }, { did: { pet: 1 } }, { did: { ride: 0 } }, { did: { ride: 101 } }, { did: { ride: '1' } }].map((over) => store.catAdd('alice', done(over))),
  ];
  for (const [at, answer] of (await Promise.all(bad)).entries()) { assert.equal(answer.why, 'refused', `${at}`); assert.match(answer.message, /[가-힣]/, `${at}`); }
  assert.equal(server.calls.length, 0);
  const each = () => [store.catMail('alice', 'bob', '글', 'pink'), store.catPost('alice', 'bob'), store.catDiary('alice')];
  for (const data of [null, [], {}, { ok: true, mail: null, n: -1 }, { ok: true, mail: { ...MAIL, color: 'red' }, n: '1', now: NOON, since: 'x', days: [] }, { ok: true, mail: { ...MAIL, at: undefined }, now: NOON, since: null, days: [['2026-12-23', 'ride', 1, 'alice']] }, { now: NOON, since: null, days: [['2026-12-23', 'Ride', 1, null, null]] }]) {
    server.reply = { data, error: null };
    for (const answer of await Promise.all(each())) assert.deepEqual(answer, { ok: false, why: 'refused', message: '' }, JSON.stringify(data));
  }
  for (const [number, why] of [['42501', 'denied'], ['22023', 'refused'], ['PGRST202', 'not-ready'], ['42883', 'not-ready']]) {
    server.reply = { data: null, error: { code: number, message: '' } };
    for (const answer of await Promise.all(each())) assert.equal(answer.why, why, number);
  }
});

test('읽기의 답에 읽지 못할 쪽지가 섞여도 고양이의 기억은 그대로 온다', () => {
  const page = { now: NOON, me: ME, best: 3, top: [], used: 0, usedAt: null, spilled: 0, tune: [3, 3, 3, 2] };
  assert.deepEqual(parseOfficeCatRead({ ...page, mail: [MAIL, { ...MAIL, color: 'red' }, null, { to: 'bob', color: 'blue', due: NOON }] })?.mail, [MAIL, { to: 'bob', color: 'blue', due: NOON }]);
  assert.equal('mail' in parseOfficeCatRead(page)!, false, '옛 서버의 답에는 칸이 없다');
});

test('채널: 다른 사람의 요청과 개발 실행의 쓰기는 서버에 가지 않는다 · 이 서버 글만 없는 서버여도 사무실을 닫지 않는다', async () => {
  const { registerOfficeServerIpc } = await main();
  const open = (packaged: boolean) => {
    const server = fakeServer(GOOD), handlers = new Map<string, (...args: unknown[]) => Promise<any>>();
    const app = registerOfficeServerIpc({
      ipc: { handle: (channel: string, handler: (...args: unknown[]) => Promise<any>) => { handlers.set(channel, handler); } }, client: server.client, session: { tokenFor: (id: string) => `token-${id}` },
      packaged, env: {}, getSessionOriginOrThrow: () => ({ userId: 'alice', epoch: 4 }), send: () => undefined,
    });
    const each = (as: unknown, epoch: unknown) => Promise.all(([['mail', 'bob', '글', 'pink'], ['post', 'bob'], ['diary']] as const).map(async ([name, ...args]) => {
      const answer = await handlers.get(`office-cat:${name}`)!({}, ...args, as, epoch);
      return answer.ok ? 'ok' : answer.why;
    }));
    return { server, app, handlers, each };
  };
  const { server, app, handlers, each } = open(true);
  for (const [as, epoch] of [['bob', 4], [undefined, 4], ['alice', 3]]) assert.deepEqual(await each(as, epoch), Array(3).fill('held'), `${as} ${epoch}`);
  assert.equal(server.calls.length, 0);
  assert.deepEqual(await each('alice', 4), Array(3).fill('ok'));
  server.reply = { data: { allowed: true, owner: false, live: true, version: 1, savedAt: null, people: ['alice'], room: 'f'.repeat(32) }, error: null };
  assert.equal((await handlers.get('office-access:get')!({}, true, 4)).ok, true);
  server.reply = { data: null, error: { code: 'PGRST202', message: '' } };
  assert.deepEqual(await each('alice', 4), Array(3).fill('not-ready'));
  assert.equal(app.access().access.allowed, true);
  const dev = open(false);
  assert.deepEqual(await dev.each('alice', 4), ['held', 'held', 'ok'], '개발 실행은 읽기만 간다');
});

test('미리보기의 다리: 세 함수가 가짜 서버에 닿고, 다른 사람의 요청은 보내지 않는다', async () => {
  const world = preview(), storage = memory();
  await world.fresh();
  const person = (id: string) => createOfficeTogetherBridge({ server: world.server(), session: () => ({ actor: { id }, assertCurrent: () => undefined }), storage: () => storage, now: world.now, openLive: () => null, online: () => [] });
  const alice = person('alice'), bob = person('bob'), sent = await alice.api.officeCatMail('bob', '점심?', 'green', 'alice') as any;
  assert.deepEqual([sent.ok, sent.value.mail.text], [true, '점심?']);
  assert.deepEqual(await bob.api.officeCatPost('bob', 'bob'), { ok: true, value: { n: 0 } });
  assert.deepEqual(await alice.api.officeCatMail(null, null, null, 'alice'), { ok: true, value: { mail: null } });
  await alice.api.officeCatAdd(done({ did: { photo: 1 } }) as never, 'alice');
  assert.deepEqual(await bob.api.officeCatDiary('bob'), { ok: true, value: { now: NOON, since: '2026-12-23', days: [['2026-12-23', 'photo', 1, 'alice', null]] } });
  const calls = JSON.stringify(alice.handle.calls());
  for (const answer of [await alice.api.officeCatMail('bob', '글', 'pink', 'bob'), await alice.api.officeCatPost('bob', 'bob'), await alice.api.officeCatDiary('bob')]) assert.equal((answer as { why?: string }).why, 'held');
  assert.equal(JSON.stringify(alice.handle.calls()), calls);
  assert.equal(Object.values(USERS).length, 4);
});
