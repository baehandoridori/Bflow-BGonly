/** 액팅의 서버 쪽: 메인이 줄여 보내고 받은 것을 푸는 길 · 동료 것 남겨 두기 · 서버 글의 경계와 한도 · 미리보기의 가짜 서버가 같은 규칙인지. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { createOfficeTogetherPreview } from '../src/mocks/officeTogetherPreview.ts';
import {
  OFFICE_ACTS_ASK, OFFICE_ACTS_BODY, OFFICE_ACTS_LOOK_MAX, OFFICE_ACTS_PACKED_MAX, OFFICE_ACTS_PIECES, OFFICE_ACTS_SAYS, readOfficeActsAnswer, readOfficeActsSaved, writeOfficeActsLook,
} from '../src/shared/officeActs.ts';
import type { OfficeActsAnswer, OfficeActsSaved } from '../src/shared/officeActs.ts';
import type { OfficeAnswer } from '../src/shared/officeTogether.ts';
import { togetherLayout } from './fixtures/office/together-cases.ts';

const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const load = async (path: string) => {
  const made = await build({
    entryPoints: [path], bundle: true, format: 'esm', platform: 'node', write: false,
    plugins: [{ name: 'stub', setup(builder) {
      builder.onResolve({ filter: /^\.\/supabase$/ }, () => ({ path: 'db', namespace: 'stub' }));
      builder.onLoad({ filter: /./, namespace: 'stub' }, () => ({ contents: 'export const supabase = {rpc(){throw new Error("no")}};' }));
    } }],
  });
  return import(`data:text/javascript;base64,${Buffer.from(made.outputFiles[0].text).toString('base64')}`);
};
const look = (outfit: string) => writeOfficeActsLook({ at: null, outfit, mark: 'm' });
const AT = '2026-12-24T01:00:00.000Z';

test('메인: 벌은 줄여 보내고 look 은 그대로 보낸다 · 모양과 크기가 틀리면 서버에 가지 않는다 · 읽기의 답은 줄인 글 그대로다', async () => {
  const { createOfficeServerStore } = await load('electron/officeServerStore.ts');
  const { officeActsUnpackPage } = await load('electron/officeActsPacked.ts');
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  let reply: unknown = { version: 1, at: null };
  const store = createOfficeServerStore({ rpc: (name: string, args: Record<string, unknown>) => ({ abortSignal: async () => { calls.push({ name, args }); return { data: reply, error: null }; } }) }, { tokenFor: () => 'secret' });
  const text = JSON.stringify({ v: 1, name: '빨간 후드', images: ['가'.repeat(300)] });
  assert.deepEqual(await store.actsSave('me', 'o-first', 0, text, AT), { ok: true, value: { version: 1, at: null } });
  assert.equal(calls[0].name, 'office_session_acts_save');
  assert.deepEqual(Object.keys(calls[0].args).sort(), ['p_at', 'p_data', 'p_expected', 'p_piece', 'p_session_token', 'p_user_id']);
  assert.equal(inflateRawSync(Buffer.from(calls[0].args.p_data as string, 'base64')).toString('utf8'), text);
  await store.actsSave('me', 'look', 0, look('o-first'), null);
  assert.equal(calls[1].args.p_data, look('o-first'));
  await store.actsSave('me', 'o-first', 3, null, AT);
  assert.equal(calls[2].args.p_data, null, '지우기');
  const before = calls.length;
  for (const [piece, expected, body] of [['o-first', -1, '{}'], ['../x', 0, '{}'], ['o-first', 0, 'not json'], ['look', 0, null], ['look', 0, `{${'x'.repeat(OFFICE_ACTS_LOOK_MAX)}}`]] as const) {
    assert.equal((await store.actsSave('me', piece, expected, body, null)).why, 'refused', `${piece} ${expected}`);
  }
  const noise = JSON.stringify({ v: 1, noise: Array.from({ length: 260_000 }, (_, i) => ((i * 2654435761) >>> 0).toString(36)) });
  assert.deepEqual(await store.actsSave('me', 'o-first', 0, noise, null), { ok: false, why: 'refused', message: OFFICE_ACTS_SAYS.big });
  assert.equal(calls.length, before);
  // 읽기
  const data = deflateRawSync(Buffer.from(text)).toString('base64');
  reply = { mine: null, others: { ann: { now: { look: 2, 'o-first': 5, 'o-bad': 1 }, changed: { look: { version: 2, data: look('o-first'), at: null }, 'o-first': { version: 5, data, at: AT }, 'o-bad': { version: 1, data: 'bm90IGRlZmxhdGU=', at: null } } } } };
  const got = await store.actsRead('me', { mine: null, others: { ann: { look: 1, '이상한': 3 } } });
  assert.deepEqual(calls.at(-1)!.args.p_ask, { mine: null, others: { ann: { look: 1 } } });
  const page = await officeActsUnpackPage(got.value.others.ann);
  assert.deepEqual([page.now, page.changed.look.text, page.changed['o-first'].text], [{ look: 2, 'o-first': 5, 'o-bad': 1 }, look('o-first'), text]);
  assert.equal('o-bad' in page.changed, false, '풀리지 않는 조각은 본문만 빠지고 나머지는 쓴다');
  reply = { others: [] };
  assert.equal((await store.actsRead('me', { mine: {}, others: {} })).ok, false);
});

test('동료 것 남겨 두기: 받은 본문만 적고, 다음에 켠 앱이 다시 읽으며, 명단에서 빠진 사람 · 갈아입은 옛 벌은 치운다', async () => {
  const { createOfficeActsSeen } = await load('electron/officeActsSeen.ts'), folder = mkdtempSync(join(tmpdir(), 'office-seen-'));
  try {
    const row = (version: number, data = 'AAAA') => ({ version, data, at: null });
    const seen = createOfficeActsSeen(folder);
    assert.deepEqual(await seen.all('me', ['ann']), {});
    await seen.learn('me', ['ann', 'bob'], { ann: { now: { look: 1, 'o-1': 4, 'o-late': 2 }, changed: { look: row(1, look('o-1')), 'o-1': row(4) } }, bob: { now: { look: 1 }, changed: { look: row(1, look('o-1')) } } });
    const next = createOfficeActsSeen(folder), kept = await next.all('me', ['ann', 'bob']);
    assert.deepEqual(kept.ann.now, { look: 1, 'o-1': 4 }, '번호만 온 것은 가진 것이 아니다');
    // 번호가 그대로면 받아 둔 본문을 이어 쓰고, 옷을 갈아입으면 옛 벌은 없앤다.
    await next.learn('me', ['ann'], { ann: { now: { look: 2, 'o-2': 1 }, changed: { look: row(2, look('o-2')), 'o-2': row(1) } } });
    assert.deepEqual((await next.all('me', ['ann', 'bob'])).ann.now, { look: 2, 'o-2': 1 });
    await next.learn('me', ['ann', 'bob'], { ann: { now: { look: 2, 'o-2': 1 }, changed: {} } });
    assert.deepEqual(Object.keys(await next.all('me', ['ann', 'bob'])), ['ann'], '답에 없는 사람은 이제 들어올 수 없는 사람');
    assert.deepEqual(await next.all('me', []), {});
    assert.deepEqual(await createOfficeActsSeen(folder).all('me', ['ann']), {});
    assert.deepEqual(readdirSync(folder), ['office-acts-seen.me.json']);
    writeFileSync(join(folder, 'office-acts-seen.me.json'), '{깨짐');
    assert.deepEqual(await createOfficeActsSeen(folder).all('me', ['ann']), {});
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test('서버 글: 표는 화면에 직접 열지 않고 두 래퍼만, 한도는 앱과 같은 수, 충돌은 PT409, WHERE 없는 지우기가 없다', () => {
  const sql = read('DEVLOG/migrations/2026-12-24-office-acts.sql').replace(/^--.*$/gm, '');
  assert.match(sql, /ALTER TABLE public\.office_acts ENABLE ROW LEVEL SECURITY;/);
  assert.match(sql, /REVOKE ALL PRIVILEGES ON TABLE public\.office_acts FROM PUBLIC/);
  assert.match(sql, /REVOKE ALL PRIVILEGES ON TABLE public\.office_acts FROM %I', role_name/);
  assert.doesNotMatch(sql, /GRANT [A-Z, ]+ ON (TABLE )?public\.office_acts\b|CREATE POLICY|PUBLICATION|CREATE TRIGGER/i);
  assert.deepEqual([...sql.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)/g)].map((one) => one[1]), ['office_session_acts_read', 'office_session_acts_save'], '있던 함수를 다시 짓지 않는다');
  assert.equal((sql.match(/SECURITY DEFINER SET search_path = public, pg_temp/g) ?? []).length, 2);
  assert.equal((sql.match(/public\.office_person\(p_session_token, false\)/g) ?? []).length, 2);
  assert.match(sql, /IF p_user_id IS NULL OR p_user_id <> v_user THEN/);
  assert.match(sql, /public\.office_can_enter\(o\.key\)/, '들어올 수 있는 동료의 것만');
  for (const [pattern, count] of [
    [`BETWEEN 4 AND ${OFFICE_ACTS_PACKED_MAX} `, 1], [`THEN ${OFFICE_ACTS_LOOK_MAX} ELSE ${OFFICE_ACTS_PACKED_MAX} END`, 1], [`BETWEEN 2 AND ${OFFICE_ACTS_LOOK_MAX}\n`, 1],
    [`v_left INTEGER := ${OFFICE_ACTS_BODY};`, 1], [`ORDER BY e.key LIMIT ${OFFICE_ACTS_ASK})`, 1], [`>= ${OFFICE_ACTS_PIECES} THEN`, 1],
  ] as const) assert.equal(sql.split(pattern).length - 1, count, pattern);
  for (const says of Object.values(OFFICE_ACTS_SAYS)) assert.ok(sql.includes(`RAISE EXCEPTION '${says}' USING ERRCODE = '22023';`), says);
  assert.equal((sql.match(/ERRCODE = 'PT409'/g) ?? []).length, 3);
  assert.doesNotMatch(sql, /40001|40P01/);
  for (const [statement] of sql.matchAll(/\b(?:DELETE FROM|UPDATE) public\.[\s\S]*?;/g)) assert.match(statement, /\bWHERE\b/);
  assert.match(sql, /CASE WHEN p_at IS NULL THEN NULL ELSE LEAST\(p_at, now\(\)\) END/);
  assert.match(sql, /NOTIFY pgrst, 'reload schema';/);
  const smoke = read('DEVLOG/verification/2026-12-24-office-acts-smoke.sql');
  assert.match(smoke, /RAISE EXCEPTION 'OFFICE ACTS SMOKE OK/);
  assert.doesNotMatch(smoke.replace(/^--.*$/gm, ''), /\bCOMMIT\b/);
  const ipc = read('electron/officeServerIpc.ts');
  assert.match(ipc, /ipc\.handle\('office-acts:save', [^\n]*claim: \{ as \}, write: true, later: true/);
  assert.match(ipc, /ipc\.handle\('office-acts:read', async[^\n]*\n[^\n]*claim: \{ as \}, write: false, later: true/);
});

test('미리보기의 가짜 서버: 내 것은 전부, 동료의 것은 지금 입은 것만. 번호가 같으면 본문이 없고, 어긋나면 충돌', async () => {
  const values = new Map<string, string>();
  const storage = { get length() { return values.size; }, key: (at: number) => [...values.keys()][at] ?? null, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
  let clock = Date.parse(AT);
  const server = createOfficeTogetherPreview({ users: () => [{ id: '1', name: '배한솔' }, { id: '2', name: '장삐쭈' }, { id: '3', name: '허혜원' }], storage: () => storage, locks: null, now: () => clock });
  const saved = (answer: OfficeAnswer<unknown>): OfficeActsSaved | string => (answer.ok ? readOfficeActsSaved(answer.value)! : `${answer.why} ${answer.message}`);
  const page = async (me: string, ask: unknown): Promise<OfficeActsAnswer> => { const answer = await server.actsRead(me, me, ask); assert.ok(answer.ok, JSON.stringify(answer)); return readOfficeActsAnswer(answer.value)!; };
  assert.equal((await server.actsRead('2', '2', { mine: {}, others: {} }) as { why: string }).why, 'denied', '명단 밖');
  const made = await server.sceneSave('1', { expected: 0, requestId: '00000000-0000-4000-8000-000000000001', unanswered: [], format: 1, layout: togetherLayout(1), arts: [], drop: [] });
  assert.ok(made.ok, JSON.stringify(made));
  await server.viewerSet('1', '2', true);
  const put = (me: string, piece: string, expected: number, text: string | null, at: string | null = AT) => server.actsSave(me, me, piece, expected, text, at).then(saved);
  assert.deepEqual(await put('2', 'o-1', 0, '{"a":1}'), { version: 1, at: AT });
  assert.deepEqual(await put('2', 'o-2', 0, '{"b":1}'), { version: 1, at: AT });
  assert.deepEqual(await put('2', 'look', 0, look('o-1'), '2030-01-01T00:00:00.000Z'), { version: 1, at: AT }, '앞날은 지금으로');
  assert.deepEqual(await put('2', 'o-1', 0, '{"a":1}'), { version: 1, at: AT }, '같은 것을 두 번 보낸 것은 충돌이 아니다');
  assert.match(await put('2', 'o-1', 0, '{"a":2}') as string, /^conflict/);
  assert.match(await put('2', 'o-9', 3, '{}') as string, /^conflict/);
  assert.deepEqual(await server.actsSave('1', '2', 'o-1', 1, '{"a":2}', null), { ok: false, why: 'refused', message: OFFICE_ACTS_SAYS.mine });
  const mine = await page('2', { mine: { 'o-1': 1 }, others: {} });
  assert.deepEqual([mine.mine!.now, Object.keys(mine.mine!.changed).sort()], [{ look: 1, 'o-1': 1, 'o-2': 1 }, ['look', 'o-2']]);
  const others = await page('1', { mine: null, others: { 2: { look: 1 }, 3: {} } });
  assert.deepEqual([others.mine, Object.keys(others.others), others.others[2].now, Object.keys(others.others[2].changed)], [null, ['2'], { look: 1, 'o-1': 1 }, ['o-1']], '입지 않은 벌과 명단 밖의 사람은 오지 않는다');
  clock += 1000;
  assert.deepEqual(await put('2', 'o-2', 1, null), { version: 2, at: AT });
  assert.deepEqual((await page('2', { mine: { 'o-2': 1 }, others: {} })).mine!.changed['o-2'], { version: 2, text: null, at: AT }, '지운 자리도 알린다');
  // 조각 수의 한도
  for (let i = 0; i < OFFICE_ACTS_PIECES - 3; i++) assert.equal(typeof await put('2', `o-x${i}`, 0, '{}'), 'object');
  assert.equal(await put('2', 'o-over', 0, '{}'), `refused ${OFFICE_ACTS_SAYS.many}`);
});
