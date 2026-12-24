/**
 * 사무실 '같이 있기'(2단계) A2: 메인의 서버 통로(electron/officeServerStore.ts)와 채널 · 출입의 기억 · 요청 문(electron/officeServerIpc.ts).
 * tests/officeNotesMain.test.ts 와 같은 esbuild 로더 — './supabase' 와 'electron' 을 가짜로 바꾸고, 시계도 가짜라 진짜로 기다리지 않는다.
 * 서버의 규칙 자체는 tests/officeTogetherDatabase.test.ts 가 진짜 SQL 로 본다. 여기서는 '메인이 무엇을 부르고 무엇을 화면에 주는가'만 본다.
 */
import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { OFFICE_ACCESS_CLOSED, OFFICE_OWNER_USER_ID } from '../src/shared/officeTogether.ts';
import { togetherArt, togetherAvatar, togetherDeskArt, togetherDoodle, togetherDoodleFine, togetherFace, togetherLayout } from './fixtures/office/together-cases.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const modules = new Map<string, Promise<any>>();
function load(entry: string): Promise<any> {
  const known = modules.get(entry);
  if (known) return known;
  const made = build({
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
  modules.set(entry, made);
  return made;
}
const openStore = () => load('electron/officeServerStore.ts');

// ─── 가짜 서버 ───

const ROOM = 'f00df00df00df00df00df00df00df00d', ID = '11111111-2222-4333-8444-555555555555', OTHER = '99999999-2222-4333-8444-555555555555';
const START = Date.parse('2026-12-14T03:00:00Z'); // 한국 시각 낮 12시
const tokenOf = (actorId: string) => `secret-token-${actorId}`;
const accessRow = (over: Record<string, unknown> = {}) => ({ allowed: true, owner: false, live: true, version: 3, savedAt: '2026-12-14T02:00:00+00:00', people: [OFFICE_OWNER_USER_ID, 'alice'], room: ROOM, ...over });
const syncRow = (access: unknown = accessRow()) => ({
  access, scene: { version: 3, format: 1, savedAt: '2026-12-14T02:00:00+00:00', mine: false, layout: togetherLayout(1) },
  arts: { now: {}, changed: [] }, people: { now: {}, desks: {}, avatars: {} }, chat: null,
});
const chatLine = { id: 7, clientId: ID, userId: 'alice', name: '앨리스', body: '안녕', at: '2026-12-14T02:00:00+00:00' };
const sceneSave = (over: Record<string, unknown> = {}) => ({ expected: 3, requestId: ID, unanswered: [OTHER], format: 1, layout: togetherLayout(2), arts: [togetherArt('art-s11-1', 'A')], drop: ['art-s11-2'], ...over });
const good: Record<string, unknown> = {
  office_session_access: accessRow(), office_session_viewer_set: accessRow({ owner: true }), office_session_live_set: accessRow({ owner: true }), office_session_sync: syncRow(),
  office_session_scene_save: { version: 4, savedAt: '2026-12-14T03:00:00+00:00', arts: { 'art-s11-1': 4 } }, office_session_me_save: { version: 2 }, office_session_title_set: { titles: {} },
  office_session_doodle_save: { version: 3, at: '2026-12-16T03:00:00+00:00' }, office_session_sticky_add: { id: ID, by: 'alice', text: '커피 고마워요', color: 'pink', at: '2026-12-16T03:00:00+00:00' },
  office_session_sticky_remove: { id: ID }, office_session_loose_set: { ok: true },
  office_session_chat_send: chatLine, office_session_chat_read: { day: '2026-12-14', lines: [chatLine] },
};
type Call = { name: string; args: Record<string, unknown>; signal: AbortSignal };
type Reply = { data: unknown; error: { code?: string; message?: string } | null };
const ok = (data: unknown): Reply => ({ data, error: null });
const fail = (code: string, message = ''): Reply => ({ data: null, error: { code, message } });
/** 부른 것을 적어 두는 가짜 서버. answer 가 무엇을 돌려줄지 정한다(안 정하면 잘된 답). */
function fakeServer(answer: (call: Call) => Reply | Promise<Reply> | undefined = () => undefined) {
  const calls: Call[] = [];
  return {
    calls, names: () => calls.map((call) => call.name.replace('office_session_', '')),
    set answer(next: typeof answer) { answer = next; },
    client: { rpc: (name: string, args: Record<string, unknown>) => ({ abortSignal: async (signal: AbortSignal) => {
      const call = { name, args, signal };
      calls.push(call);
      return await answer(call) ?? ok(good[name]);
    } }) },
  };
}

// ─── 서버 통로 ───

test('서버 통로: 여덟 함수를 세션 토큰으로 부르고, 누구인지는 싣지 않는다', async () => {
  const { createOfficeServerStore } = await openStore();
  const server = fakeServer(), store = createOfficeServerStore(server.client, { tokenFor: tokenOf });
  const desk = { items: [{ kind: 'mug', x: 1, z: 0 }], look: { screens: 2 }, arts: [togetherDeskArt('drawn-1', 'A')] };
  assert.deepEqual(await store.access('alice'), { ok: true, value: accessRow() });
  assert.equal((await store.viewerSet('alice', 'bob', true)).ok, true);
  assert.equal((await store.liveSet('alice', false)).ok, true);
  assert.equal((await store.sync('alice', { scene: 2, pending: [ID, 'r1'], arts: { 'art-s11-1': 2, broken: 'x' }, people: { bob: [1, 0], carol: [1] }, chat: 5, extra: 1 })).ok, true);
  assert.deepEqual(await store.sceneSave('alice', sceneSave({ layout: { ...togetherLayout(2), unknown: 1 }, arts: [{ ...togetherArt('art-s11-1', 'A'), extra: 1 }] })), { ok: true, value: good.office_session_scene_save });
  assert.deepEqual(await store.meSave('alice', 'desk', { ...desk, extra: 1 }), { ok: true, value: { version: 2 } });
  assert.equal((await store.meSave('alice', 'avatar', { ...togetherAvatar('A'), extra: 1 })).ok, true);
  assert.equal((await store.meSave('alice', 'desk', null)).ok, true);
  assert.deepEqual(await store.chatSend('alice', ID, ' 안녕\n\t하세요 '), { ok: true, value: chatLine });
  assert.deepEqual(await store.chatRead('alice', 6), { ok: true, value: { day: '2026-12-14', lines: [chatLine] } });
  const token = { p_session_token: tokenOf('alice') };
  assert.deepEqual(server.calls.map(({ name, args }) => [name, args]), [
    ['office_session_access', token],
    ['office_session_viewer_set', { ...token, p_user_id: 'bob', p_on: true }],
    ['office_session_live_set', { ...token, p_on: false }],
    ['office_session_sync', { ...token, p_have: { scene: 2, pending: [ID], arts: { 'art-s11-1': 2 }, people: { bob: [1, 0] }, chat: 5 } }],
    ['office_session_scene_save', {
      ...token, p_expected_version: 3, p_request_id: ID, p_unanswered: [OTHER], p_format: 1, p_layout: togetherLayout(2), p_arts: [{ ...togetherArt('art-s11-1', 'A'), side: null, back: null }], p_drop: ['art-s11-2'],
    }],
    ['office_session_me_save', { ...token, p_part: 'desk', p_value: desk }],
    ['office_session_me_save', { ...token, p_part: 'avatar', p_value: togetherAvatar('A') }],
    ['office_session_me_save', { ...token, p_part: 'desk', p_value: null }],
    ['office_session_chat_send', { ...token, p_client_id: ID, p_body: '안녕 하세요' }],
    ['office_session_chat_read', { ...token, p_after: 6 }],
  ]);
  assert.equal(JSON.stringify(server.calls.map((call) => call.args)).includes('"alice"'), false);
  // 이름이 하나라도 다르면 서버는 '그런 함수가 없다'(PGRST202)로 답해 사무실이 조용히 닫힌다 → 서버 글의 이름과 견준다
  const sql = read('DEVLOG/migrations/2026-12-14-office-together.sql');
  for (const { name, args } of server.calls) {
    const declared = new RegExp(`FUNCTION public\\.${name}\\(([^)]*)\\)`).exec(sql)?.[1].match(/p_\w+/g);
    assert.deepEqual(Object.keys(args).sort(), declared && [...declared].sort(), name);
  }
  assert.equal(new Set(server.calls.map((call) => call.signal)).size, server.calls.length, '부를 때마다 제 시간 제한이 있다');
});

test('서버 통로: 채팅 번호를 주지 않으면 싣지 않는다(그러면 채팅이 함께 오지 않는다)', async () => {
  const { createOfficeServerStore } = await openStore();
  const server = fakeServer(), store = createOfficeServerStore(server.client, { tokenFor: tokenOf });
  await store.sync('alice', { scene: 0, pending: [], arts: {}, people: {} });
  assert.deepEqual(server.calls[0].args.p_have, { scene: 0, pending: [], arts: {}, people: {} });
});

test('서버 통로: 토큰이 없으면 서버에 가지 않는다 · 토큰은 main 이 이은 곳에서 온다', async () => {
  const { createOfficeServerStore, setOfficeServerSessionTokenResolver } = await openStore();
  const server = fakeServer(), store = createOfficeServerStore(server.client);
  const signIn = { ok: false, why: 'sign-in', message: '로그인 세션이 필요합니다. 다시 로그인해 주세요.' };
  assert.deepEqual(await store.access('alice'), signIn);
  assert.deepEqual(await store.sceneSave('alice', sceneSave()), signIn);
  assert.equal(server.calls.length, 0);
  setOfficeServerSessionTokenResolver({ tokenFor: tokenOf });
  assert.equal((await store.access('alice')).ok, true);
  assert.equal(server.calls[0].args.p_session_token, tokenOf('alice'));
  // 토큰이 없으면 요청 문 앞에 서지도 않고(센 것도 없다), 문 앞에서 기다리는 사이 사라진 토큰으로는 부르지 않는다
  const doors: string[] = [];
  let token: string | null = null;
  const gated = createOfficeServerStore(server.client, { tokenFor() { if (!token) throw new Error('없음'); return token; } }, async (who: string, lane: string) => { doors.push(`${who} ${lane}`); token = null; return null; });
  assert.deepEqual(await gated.access('alice'), signIn);
  assert.deepEqual(doors, []);
  token = 'there';
  assert.deepEqual(await gated.access('alice'), signIn);
  assert.deepEqual(doors, ['auto office_session_access']);
  assert.equal(server.calls.length, 1);
});

test('서버 통로: 오류 번호 → 안 된 까닭. 서버가 사람에게 하는 말만 그대로 넘긴다', async () => {
  const { createOfficeServerStore } = await openStore();
  let reply: Reply = ok(null);
  const server = fakeServer(() => reply), store = createOfficeServerStore(server.client, { tokenFor: tokenOf });
  const table: [code: string, access: string, other: string, kept: boolean][] = [
    ['42P01', 'not-ready', 'not-ready', false], ['PGRST205', 'not-ready', 'not-ready', false], ['42883', 'not-ready', 'not-ready', false], ['PGRST202', 'not-ready', 'not-ready', false],
    ['42501', 'sign-in', 'denied', true], ['PT409', 'conflict', 'conflict', true], ['22023', 'refused', 'refused', true],
    ['22P02', 'refused', 'refused', false], ['22003', 'refused', 'refused', false], ['23514', 'refused', 'refused', false],
    ['57014', 'offline', 'offline', false], ['PGRST301', 'offline', 'offline', false], ['53300', 'offline', 'offline', false], ['', 'offline', 'offline', false],
  ];
  for (const [code, access, other, kept] of table) {
    reply = fail(code, '서버의 말');
    const asked = await store.access('alice'), sent = await store.chatSend('alice', ID, '안녕');
    assert.deepEqual([asked.ok, asked.why, sent.ok, sent.why], [false, access, false, other], `번호 ${code}`);
    assert.equal(sent.message === '서버의 말', kept, `번호 ${code} 의 글: ${sent.message}`);
    assert.match(sent.message, /[가-힣]/);
  }
  reply = { data: null, error: {} };
  assert.equal((await store.access('alice')).why, 'offline', '번호가 없는 오류(통신 실패)');
  const broken = createOfficeServerStore({ rpc() { throw new Error('socket'); } }, { tokenFor: tokenOf });
  assert.equal((await broken.access('alice')).why, 'offline', '부르다 던져도 값으로 답한다');
});

test('서버 통로: 15초 안에 답이 없으면 닿지 못한 것이다', async () => {
  const { createOfficeServerStore } = await openStore();
  const waits: { ms: number; stop: AbortController }[] = [];
  mock.method(AbortSignal, 'timeout', (ms: number) => { const stop = new AbortController(); waits.push({ ms, stop }); return stop.signal; });
  try {
    const server = fakeServer(({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))));
    const answer = createOfficeServerStore(server.client, { tokenFor: tokenOf }).sync('alice', {});
    await settle();
    assert.deepEqual(waits.map(({ ms }) => ms), [15_000]);
    waits[0].stop.abort();
    assert.equal((await answer).why, 'offline');
  } finally {
    mock.restoreAll();
  }
});

test('서버 통로: 모양이 어긋난 것은 보내지 않는다(refused)', async () => {
  const { createOfficeServerStore } = await openStore();
  const server = fakeServer(), store = createOfficeServerStore(server.client, { tokenFor: tokenOf });
  const desk = { items: [{ kind: 'mug', x: 0, z: 0 }] };
  const bad: [what: string, answer: Promise<any>][] = [
    ['주인을 명단에서 빼기', store.viewerSet('alice', OFFICE_OWNER_USER_ID, false)], ['사람이 아닌 것', store.viewerSet('alice', '', true)], ['켤지 끌지가 아닌 것', store.viewerSet('alice', 'bob', 1)],
    ['켤지 끌지가 아닌 것', store.liveSet('alice', 'on')], ['읽기 요청이 아닌 것', store.sync('alice', null)], ['저장이 아닌 것', store.sceneSave('alice', null)],
    ['소수인 번호', store.sceneSave('alice', sceneSave({ expected: 1.5 }))], ['서버의 칸보다 큰 번호', store.sceneSave('alice', sceneSave({ expected: 2_147_483_648 }))],
    ['UUID 가 아닌 요청 번호', store.sceneSave('alice', sceneSave({ requestId: 'r1' }))], ['대문자 요청 번호', store.sceneSave('alice', sceneSave({ requestId: 'ABCDEF01-2222-4333-8444-555555555555' }))],
    ['UUID 가 아닌 앞선 번호', store.sceneSave('alice', sceneSave({ unanswered: ['r1'] }))], ['앞선 번호 스물하나', store.sceneSave('alice', sceneSave({ unanswered: Array(21).fill(OTHER) }))],
    ['다른 세대', store.sceneSave('alice', sceneSave({ format: 2 }))], ['방이 없는 배치', store.sceneSave('alice', sceneSave({ layout: { ...togetherLayout(1), rooms: [] } }))],
    ['이름과 크기가 다른 그림', store.sceneSave('alice', sceneSave({ arts: [{ id: 'art-s11-1', data: togetherArt('art-s12-1', 'A').data }] }))], ['이름이 이상한 그림', store.sceneSave('alice', sceneSave({ arts: [{ id: 'mug', data: 'AAAA' }] }))],
    ['지울 그림의 이름이 이상함', store.sceneSave('alice', sceneSave({ drop: ['../x'] }))],
    ['모르는 칸', store.meSave('alice', 'seat', {})], ['소품 목록이 없는 책상', store.meSave('alice', 'desk', { look: {} })],
    ['소품 열하나', store.meSave('alice', 'desk', { items: Array.from({ length: 11 }, () => desk.items[0]) })], ['크기가 다른 소품 그림', store.meSave('alice', 'desk', { ...desk, arts: [{ id: 'drawn-1', data: 'AAAA' }] })],
    ['또렷한 그림만 틀린 소품(말없이 16점으로 낮추지 않는다)', store.meSave('alice', 'desk', { ...desk, arts: [{ ...togetherDeskArt('drawn-1', 'A'), fine: 'AAAA' }] })],
    ['이름이 이상한 겉모습', store.meSave('alice', 'desk', { ...desk, look: { screens: -1 } })], ['한 장이 모자란 캐릭터', store.meSave('alice', 'avatar', { ...togetherAvatar('A'), R: 'A' })],
    ['UUID 가 아닌 채팅 번호', store.chatSend('alice', 'c1', '안녕')], ['빈 채팅', store.chatSend('alice', ID, ' \n ')], ['글이 아닌 채팅', store.chatSend('alice', ID, 7)],
    ['소수인 채팅 번호', store.chatRead('alice', 0.5)], ['음수인 채팅 번호', store.chatRead('alice', -1)],
  ];
  for (const [what, answer] of bad) {
    const got = await answer;
    assert.deepEqual([got.ok, got.why], [false, 'refused'], what);
    assert.match(got.message, /[가-힣]/, what);
  }
  assert.equal(server.calls.length, 0);
  await store.chatSend('alice', ID, '가'.repeat(250));
  assert.equal(server.calls[0].args.p_body, '가'.repeat(200), '긴 채팅은 화면과 같은 규칙으로 자른다');
});

test('서버 통로: 답의 모양이 어긋나면 조용한 실패다 — 닿지 못한 것도, 닫힘도 아니다', async () => {
  const { createOfficeServerStore } = await openStore();
  const server = fakeServer(() => ok({ odd: true })), store = createOfficeServerStore(server.client, { tokenFor: tokenOf }), quiet = { ok: false, why: 'refused', message: '' };
  assert.deepEqual(await store.sync('alice', {}), quiet);
  assert.deepEqual(await store.sceneSave('alice', sceneSave()), quiet);
  assert.deepEqual(await store.meSave('alice', 'desk', null), quiet);
  assert.deepEqual(await store.chatSend('alice', ID, '안녕'), quiet);
  assert.deepEqual(await store.chatRead('alice', 0), quiet);
  assert.deepEqual(await store.liveSet('alice', true), quiet, '주인의 답이 어긋났다고 주인의 사무실을 닫지 않는다');
  assert.equal((await store.access('alice')).value.allowed, false, '출입의 답이 어긋나면 닫힘이다');
});

test('서버 통로: 칭호는 다듬어서 글과 색으로 보내고(떼면 둘 다 null), 답은 칭호 전부다 — 모양이 어긋난 것은 보내지 않는다', async () => {
  const { createOfficeServerStore } = await openStore();
  const server = fakeServer(() => ok({ titles: { bob: { text: '마감의 신', tone: 4 }, odd: { text: '', tone: 1 } } })), store = createOfficeServerStore(server.client, { tokenFor: tokenOf });
  assert.deepEqual(await store.titleSet('alice', 'bob', { text: '  마감의\n신 ', tone: 4 }), { ok: true, value: { bob: { text: '마감의 신', tone: 4 } } });
  for (const nothing of [null, { text: ' ', tone: 3 }]) await store.titleSet('alice', 'bob', nothing);
  assert.deepEqual(server.calls.map(({ name, args }: any) => [name, args.p_user_id, args.p_title, args.p_tone]), [
    ['office_session_title_set', 'bob', '마감의 신', 4], ['office_session_title_set', 'bob', null, null], ['office_session_title_set', 'bob', null, null],
  ]);
  for (const [userId, title] of [['', null], [7, null], ['bob', undefined], ['bob', '방구대장'], ['bob', { text: 'x', tone: 6 }], ['bob', { text: 'x', tone: 0.5 }], ['bob', { text: 7, tone: 0 }]]) {
    assert.equal((await store.titleSet('alice', userId, title)).why, 'refused', JSON.stringify([userId, title]));
  }
  assert.equal(server.calls.length, 3);
});

test('서버 통로: 낙서 · 쪽지 · 물건 — 서버 글의 이름과 인자 그대로 부르고, 모양이 어긋난 것은 보내지 않는다', async () => {
  const { createOfficeServerStore } = await openStore();
  const server = fakeServer(), store = createOfficeServerStore(server.client, { tokenFor: tokenOf }), drawn = togetherDoodle('A'), token = { p_session_token: tokenOf('alice') };
  for (const data of [drawn, null]) assert.deepEqual(await store.doodleSave('alice', 'bob', 2, data), { ok: true, value: good.office_session_doodle_save });
  assert.deepEqual(await store.stickyAdd('alice', 'bob', ID, '  커피\n고마워요 ', 'pink'), { ok: true, value: good.office_session_sticky_add });
  assert.deepEqual(await store.stickyRemove('alice', ID), { ok: true, value: { id: ID } });
  for (const at of [{ x: 3.5, z: -4, extra: 1 }, null]) assert.deepEqual(await store.looseSet('alice', ['bob', 'mug', 1, 2], at), { ok: true, value: { ok: true } });
  assert.deepEqual(server.calls.map(({ name, args }: any) => [name, args]), [
    ['office_session_doodle_save', { ...token, p_user_id: 'bob', p_expected: 2, p_data: drawn }], ['office_session_doodle_save', { ...token, p_user_id: 'bob', p_expected: 2, p_data: null }],
    ['office_session_sticky_add', { ...token, p_user_id: 'bob', p_id: ID, p_body: '커피 고마워요', p_color: 'pink' }], ['office_session_sticky_remove', { ...token, p_id: ID }],
    ['office_session_loose_set', { ...token, p_owner_id: 'bob', p_kind: 'mug', p_x: 1, p_z: 2, p_at_x: 3.5, p_at_z: -4 }], ['office_session_loose_set', { ...token, p_owner_id: 'bob', p_kind: 'mug', p_x: 1, p_z: 2, p_at_x: null, p_at_z: null }],
  ]);
  const sql = read('DEVLOG/migrations/2026-12-16-office-desk-fun.sql');
  for (const { name, args } of server.calls) assert.deepEqual(Object.keys(args), new RegExp(`FUNCTION public\\.${name}\\(([^)]*)\\)`).exec(sql)?.[1].match(/p_\w+/g), name);
  const sent = server.calls.length, bad: Promise<any>[] = [
    ...[['', 0, drawn], [7, 0, drawn], ['bob', -1, drawn], ['bob', 1.5, drawn], ['bob', null, drawn], ['bob', 0, undefined], ['bob', 0, 'AAAA'], ['bob', 0, drawn.slice(1) + '\n']].map(([who, expected, data]) => store.doodleSave('alice', who, expected, data)),
    ...[['', ID, '글', 'pink'], ['bob', 'x', '글', 'pink'], ['bob', ID, ' \n', 'pink'], ['bob', ID, 7, 'pink'], ['bob', ID, '글', 'Pink'], ['bob', ID, '글', undefined]].map(([who, id, text, color]) => store.stickyAdd('alice', who, id, text, color)),
    ...['x', null, 7].map((id) => store.stickyRemove('alice', id)),
    ...[[null, null], [['bob', 'mug', 1], null], [['bob', '머그', 1, 2], null], [['bob', 'mug', 1.5, 2], null], [['bob', 'mug', 1, 2], undefined], [['bob', 'mug', 1, 2], { x: 1 }], [['bob', 'mug', 1, 2], { x: Infinity, z: 1 }]].map(([of, at]) => store.looseSet('alice', of, at)),
  ];
  for (const [n, answer] of (await Promise.all(bad)).entries()) { assert.equal(answer.why, 'refused', `${n}`); assert.match(answer.message, /[가-힣]/, `${n}`); }
  assert.equal(server.calls.length, sent);
});

test('서버 통로: 낙서의 또렷한 판(v1.163.0) — 다섯 인자로 부르고, 그 함수가 아직 없는 서버면 옛 넷으로 한 번 더 · 모양이 어긋나면 보내지 않는다', async () => {
  const { createOfficeServerStore } = await openStore();
  const server = fakeServer(), store = createOfficeServerStore(server.client, { tokenFor: tokenOf }), drawn = togetherDoodle('A'), fine = togetherDoodleFine('B'), token = { p_session_token: tokenOf('alice') };
  assert.deepEqual(await store.doodleSave('alice', 'bob', 2, drawn, fine), { ok: true, value: good.office_session_doodle_save });
  for (const none of [undefined, null]) await store.doodleSave('alice', 'bob', 2, drawn, none);
  assert.deepEqual(server.calls.map(({ args }: any) => args), [{ ...token, p_user_id: 'bob', p_expected: 2, p_data: drawn, p_fine: fine }, ...[1, 2].map(() => ({ ...token, p_user_id: 'bob', p_expected: 2, p_data: drawn }))]);
  const sql = read('DEVLOG/migrations/2026-12-17-office-doodle-fine.sql'), shapes = [...sql.matchAll(/FUNCTION public\.office_session_doodle_save\(([^)]*)\)/g)].map((match) => match[1].match(/p_\w+/g)!.join());
  assert.deepEqual(shapes, [Object.keys(server.calls[1].args).join(), Object.keys(server.calls[0].args).join()], '서버 글의 두 모양 그대로');
  // 운영 DB 에 새 글을 적용하기 전: 다섯 인자 함수가 없다(PGRST202) → 옛 넷으로 한 번 더(옛 앱처럼 걸리고, 또렷한 판은 다음에)
  server.calls.length = 0;
  server.answer = ({ args }: any) => ('p_fine' in args ? fail('PGRST202', 'Could not find the function') : undefined);
  // 그때의 답에는 '또렷한 판 없이 걸림'(fine: false)을 싣는다 — 화면이 서버와 같게 data 만 쥔다
  assert.deepEqual(await store.doodleSave('alice', 'bob', 2, drawn, fine), { ok: true, value: { ...good.office_session_doodle_save, fine: false } });
  assert.deepEqual(server.calls.map(({ args }: any) => 'p_fine' in args), [true, false]);
  // 충돌 · 거절은 다시 부르지 않는다
  server.calls.length = 0;
  server.answer = () => fail('PT409', '그사이 다른 사람이 먼저 그렸어요.');
  assert.equal((await store.doodleSave('alice', 'bob', 2, drawn, fine)).ok, false);
  assert.equal(server.calls.length, 1);
  server.calls.length = 0;
  const bad = await Promise.all([[null, fine], [drawn, 'AAAA'], [drawn, fine.slice(1)], [drawn, `${fine.slice(1)}\n`], [drawn, 7]].map(([data, sharp]) => store.doodleSave('alice', 'bob', 2, data, sharp)));
  for (const [n, answer] of bad.entries()) assert.equal((answer as any).why, 'refused', `${n}`);
  assert.equal(server.calls.length, 0);
});

test('서버 통로: 쪽지의 자리(v1.163.0) — 서버 글의 이름과 인자 그대로 부르고, 자리가 틀리면 보내지 않으며, 그 함수가 없는 서버는 not-ready 다', async () => {
  const { createOfficeServerStore } = await openStore();
  const paper = { id: ID, by: 'alice', text: '여기', color: 'pink', at: '2026-12-17T03:00:00+00:00', x: 0.123, y: 0.9, size: 1.23 };
  const server = fakeServer(() => ok(paper)), store = createOfficeServerStore(server.client, { tokenFor: tokenOf }), token = { p_session_token: tokenOf('alice') };
  assert.deepEqual(await store.stickyAddAt('alice', 'bob', ID, ' 여기 ', 'pink', { x: 0.1234, y: 0.9, size: 1.234, extra: 1 }), { ok: true, value: paper });
  assert.deepEqual(await store.stickyMove('alice', ID, { x: 0, y: 1, size: 2 }), { ok: true, value: paper });
  assert.deepEqual(server.calls.map(({ name, args }: any) => [name, args]), [
    ['office_session_sticky_add_at', { ...token, p_user_id: 'bob', p_id: ID, p_body: '여기', p_color: 'pink', p_x: 0.123, p_y: 0.9, p_size: 1.23 }],
    ['office_session_sticky_move', { ...token, p_id: ID, p_x: 0, p_y: 1, p_size: 2 }],
  ]);
  const sql = read('DEVLOG/migrations/2026-12-17-office-sticky-place.sql');
  for (const { name, args } of server.calls) assert.deepEqual(Object.keys(args), new RegExp(`FUNCTION public\\.${name}\\(([^)]*)\\)`).exec(sql)?.[1].match(/p_\w+/g), name);
  const sent = server.calls.length, places = [null, undefined, {}, { x: 0.5, y: 0.5 }, { x: 1.01, y: 0.5, size: 1 }, { x: 0.5, y: -0.1, size: 1 }, { x: 0.5, y: 0.5, size: 0.5 }, { x: 0.5, y: 0.5, size: 2.1 }, { x: '0.5', y: 0.5, size: 1 }, { x: Number.NaN, y: 0.5, size: 1 }];
  const bad = [
    ...places.map((place) => store.stickyAddAt('alice', 'bob', ID, '글', 'pink', place)), ...places.map((place) => store.stickyMove('alice', ID, place)),
    store.stickyMove('alice', 'x', { x: 0.5, y: 0.5, size: 1 }), store.stickyAddAt('alice', 'bob', ID, ' ', 'pink', { x: 0.5, y: 0.5, size: 1 }),
  ];
  for (const [n, answer] of (await Promise.all(bad)).entries()) { assert.equal(answer.why, 'refused', `${n}`); assert.match(answer.message, /[가-힣]/, `${n}`); }
  assert.equal(server.calls.length, sent, '틀린 것은 서버에 가지 않는다');
  // 서버의 답: 떨어진 쪽지는 conflict · 거절은 refused · 그 함수가 없는 서버(적용 전)는 not-ready.
  for (const [code, why] of [['PT409', 'conflict'], ['22023', 'refused'], ['PGRST202', 'not-ready'], ['42883', 'not-ready']] as const) {
    server.answer = () => fail(code, '그사이 쪽지가 떨어졌어요.');
    assert.equal((await store.stickyMove('alice', ID, { x: 0.5, y: 0.5, size: 1 })).why, why, code);
    assert.equal((await store.stickyAddAt('alice', 'bob', ID, '글', 'pink', { x: 0.5, y: 0.5, size: 1 })).why, why, code);
  }
});

test('서버 통로: 맞출 때 낙서의 번호 · 쪽지의 표식 · 물건의 물음은 그대로 가고, 모양이 어긋난 줄만 빠진다', async () => {
  const { createOfficeServerStore } = await openStore();
  const server = fakeServer(), store = createOfficeServerStore(server.client, { tokenFor: tokenOf }), plain = { scene: 0, pending: [], arts: {}, people: {} };
  await store.sync('alice', { ...plain, doodles: { bob: 3, odd: '3', less: -1 }, stickies: { bob: 'abc123', odd: 3, long: 'x'.repeat(65) }, loose: true });
  await store.sync('alice', { ...plain, doodles: {}, stickies: {}, loose: 'yes' });
  await store.sync('alice', { ...plain, deco: { bob: 2, odd: '2', less: -1 } });
  await store.sync('alice', { ...plain, deco: 'all' });
  assert.deepEqual(server.calls.map((call: any) => call.args.p_have), [
    { ...plain, doodles: { bob: 3 }, stickies: { bob: 'abc123' }, loose: true }, { ...plain, doodles: {}, stickies: {} }, { ...plain, deco: { bob: 2 } }, plain,
  ]);
});

test('서버 통로: 손님 그림 묶음(v1.164.0) — 서버 글의 이름과 인자 그대로, 옆면 · 뒷면은 글이면 싣고 null 이면 없는 면이며, 모양이 어긋나면 보내지 않는다', async () => {
  const { createOfficeServerStore } = await openStore();
  const server = fakeServer(() => ok({ version: 2 })), store = createOfficeServerStore(server.client, { tokenFor: tokenOf }), token = { p_session_token: tokenOf('alice') };
  // 1×1 칸만 쓴다: 표의 그림(togetherArt)은 글의 길이만 맞추어, 두 칸짜리는 바이트 수까지 보는 이 층의 검사를 지나지 못한다.
  const stand = togetherArt('art-s11-1', 'A'), flat = togetherArt('art-f11-2', 'B'), side = togetherFace('art-s11-1', 'C');
  const deco = { arts: [{ ...stand, side, back: null, extra: 1 }, { ...flat, side: null }], items: [{ id: 'g-1', art: 'art-s11-1', x: 1.5, z: 2, rot: 1, more: 1 }], junk: 1 };
  assert.deepEqual(await store.decoSave('alice', 'alice', 1, deco), { ok: true, value: { version: 2 } });
  assert.deepEqual(await store.decoSave('alice', 'bob', 0, null), { ok: true, value: { version: 2 } });
  assert.deepEqual(server.calls.map(({ name, args }: any) => [name, args]), [
    ['office_session_deco_save', { ...token, p_user_id: 'alice', p_expected: 1, p_value: { arts: [{ ...stand, side, back: null }, flat], items: [{ id: 'g-1', art: 'art-s11-1', x: 1.5, z: 2, rot: 1 }] } }],
    ['office_session_deco_save', { ...token, p_user_id: 'bob', p_expected: 0, p_value: null }],
  ]);
  const sql = read('DEVLOG/migrations/2026-12-18-office-guest-art.sql');
  for (const { name, args } of server.calls) assert.deepEqual(Object.keys(args), new RegExp(`FUNCTION public\\.${name}\\(([^)]*)\\)`).exec(sql)?.[1].match(/p_\w+/g), name);
  const sent = server.calls.length;
  const bad = [
    store.decoSave('alice', 'alice', -1, null), store.decoSave('alice', 'alice', '1', null), store.decoSave('alice', '', 0, null), store.decoSave('alice', 'alice', 0, []),
    store.decoSave('alice', 'alice', 0, { ...deco, arts: [{ ...flat, side: togetherFace('art-f11-2', 'C') }], items: [] }),
    store.decoSave('alice', 'alice', 0, { ...deco, arts: [{ ...stand, back: side.slice(4) }], items: [] }),
    store.decoSave('alice', 'alice', 0, { ...deco, arts: [{ ...stand, back: 7 }], items: [] }),
    store.decoSave('alice', 'alice', 0, { ...deco, items: [{ id: 'g-1', art: 'art-s11-9', x: 0, z: 0, rot: 0 }] }),
    store.decoSave('alice', 'alice', 0, { ...deco, items: [{ id: 'g-1', art: 'art-s11-1', x: 0, z: 0, rot: 4 }] }),
    store.decoSave('alice', 'alice', 0, { arts: Array.from({ length: 7 }, (_, n) => togetherArt(`art-s11-${n + 1}`, 'A')), items: [] }),
  ];
  for (const [n, answer] of (await Promise.all(bad)).entries()) { assert.equal(answer.why, 'refused', `${n}`); assert.match(answer.message, /[가-힣]/, `${n}`); }
  assert.equal(server.calls.length, sent, '틀린 것은 서버에 가지 않는다');
  // 서버의 답: 번호가 어긋나면 conflict · 거절은 refused · 명단 밖은 denied · 그 함수가 없는 서버(적용 전)는 not-ready.
  for (const [code, why] of [['PT409', 'conflict'], ['22023', 'refused'], ['42501', 'denied'], ['PGRST202', 'not-ready'], ['42883', 'not-ready']] as const) {
    server.answer = () => fail(code, '다른 곳에서 먼저 바뀌었어요.');
    assert.equal((await store.decoSave('alice', 'alice', 2, null)).why, why, code);
  }
});

// ─── 채널 ───

/** 예약된 것 말고 이미 풀린 약속들을 모두 흘려보낸다. 시계는 가짜여도 setImmediate 는 진짜다. */
async function settle() { for (let i = 0; i < 6; i++) await new Promise((done) => setImmediate(done)); }
async function pass(ms: number) { mock.timers.tick(ms); await settle(); }

/** 메인 하나를 켠 것. 시계는 한국 시각 낮 12시에 멈춰 있고 pass() 로만 간다. */
async function open(options: Record<string, unknown> = {}) {
  const { registerOfficeServerIpc } = await load('electron/officeServerIpc.ts');
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START });
  const server = fakeServer(), sent: any[] = [], rooms: any[] = [], handlers = new Map<string, (...args: unknown[]) => Promise<any>>();
  const app = {
    session: { userId: 'alice', epoch: 4 } as { userId: string; epoch: number } | null,
    /** sent 는 본 창이, rooms 는 메인의 실시간 통로가 들은 것. */
    server, sent, rooms, handlers,
    call: (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args),
    get: (refresh = false) => app.call('office-access:get', refresh, app.session?.epoch),
    sync: (have: unknown = {}) => app.call('office-scene:sync', have, app.session?.userId, app.session?.epoch),
    save: () => app.call('office-scene:save', sceneSave(), app.session?.userId, app.session?.epoch),
    read: () => app.call('office-chat:read', 0, app.session?.userId, app.session?.epoch),
    say: () => app.call('office-chat:send', ID, '안녕', app.session?.userId, app.session?.epoch),
    main: undefined as any,
  };
  app.main = registerOfficeServerIpc({
    ipc: { handle: (channel: string, handler: (...args: unknown[]) => Promise<any>) => { handlers.set(channel, handler); } },
    client: server.client, session: { tokenFor: tokenOf }, random: () => 0.5, packaged: true, env: {},
    getSessionOriginOrThrow: () => { if (!app.session) throw new Error('세션 없음'); return app.session; },
    send: (access: unknown) => sent.push(access), onRoomChange: (now: unknown) => rooms.push(now), ...options,
  });
  return app;
}
const channelTest = (name: string, body: () => Promise<void>) => test(name, async () => { try { await body(); } finally { mock.timers.reset(); mock.restoreAll(); } });
const { room: _room, ...seen } = accessRow();
/** 화면이 보는 출입. */
const view = (over: Record<string, unknown> = {}) => ({ ...seen, canSave: true, ...over });
const READS = 40;
/** 책상에서 놀기의 부르기 넷. */
const fun = (app: { call(channel: string, ...args: unknown[]): Promise<any> }, as: unknown) => [
  app.call('office-doodle:save', 'bob', 0, null, as, 4), app.call('office-sticky:add', 'bob', ID, '글', 'pink', as, 4), app.call('office-sticky:remove', ID, as, 4), app.call('office-loose:set', ['bob', 'mug', 1, 2], null, as, 4),
];

channelTest('채널: 공동 수조 읽기와 저장까지 등록하고, 화면이 또 물으면 기억한 답을 준다(서버에는 한 번)', async () => {
  const app = await open();
  assert.deepEqual([...app.handlers.keys()].sort(), [
    'habitat:read', 'habitat:save',
    'office-access:get', 'office-access:set-live', 'office-access:set-viewer', 'office-acts:read', 'office-acts:save', 'office-acts:seen', 'office-cat:add', 'office-cat:diary', 'office-cat:mail', 'office-cat:mess', 'office-cat:post', 'office-cat:read', 'office-cat:tune', 'office-chat:read', 'office-chat:send', 'office-deco:save', 'office-doodle:save', 'office-kit:read', 'office-kit:save', 'office-loose:set', 'office-me:save', 'office-noprank:set', 'office-scene:save', 'office-scene:sync',
    'office-sticky:add', 'office-sticky:add-at', 'office-sticky:move', 'office-sticky:remove', 'office-title:set',
  ]);
  const [first, same] = await Promise.all([app.get(), app.get()]);
  assert.deepEqual(first, { ok: true, value: view() });
  assert.deepEqual(same, first, '같은 순간의 물음은 하나로 합친다');
  assert.deepEqual(await app.get(), first);
  assert.deepEqual(app.server.names(), ['access']);
  assert.deepEqual(app.sent, [view()], '화면이 아는 것과 달라졌을 때 한 번 알린다');
  assert.deepEqual(app.main.access(), { userId: 'alice', epoch: 4, access: view(), room: ROOM }, '방 이름은 메인만 쥔다');
  await app.get(true);
  assert.deepEqual(app.server.names(), ['access', 'access'], "'다시'는 새로 묻는다");
  assert.equal(app.sent.length, 1, '같은 답이면 또 알리지 않는다');
});

channelTest('채널: 다른 화면(epoch)이나 다른 사람(as)의 요청은 서버에 가지 않고, 로그인이 없으면 sign-in 이다', async () => {
  const app = await open();
  for (const epoch of [3, 5, undefined, '4', Number.NaN]) {
    assert.equal((await app.call('office-access:get', false, epoch)).why, 'held', String(epoch));
    assert.equal((await app.call('office-access:set-live', true, epoch)).why, 'held', String(epoch));
    assert.equal((await app.call('office-scene:sync', {}, 'alice', epoch)).why, 'held', String(epoch));
  }
  for (const as of ['bob', undefined, null, '']) {
    const calls = [
      app.call('office-scene:sync', {}, as, 4), app.call('office-scene:save', sceneSave(), as, 4), app.call('office-me:save', 'desk', null, as, 4),
      app.call('office-chat:send', ID, '안녕', as, 4), app.call('office-chat:read', 0, as, 4), app.call('office-title:set', 'alice', null, as, 4),
      ...fun(app, as),
    ];
    for (const answer of await Promise.all(calls)) assert.equal(answer.why, 'held', String(as));
  }
  app.session = null;
  assert.equal((await app.call('office-access:get', false, 4)).why, 'sign-in');
  assert.equal((await app.call('office-scene:sync', {}, 'alice', 4)).why, 'sign-in');
  assert.equal(app.server.calls.length, 0);
});

channelTest('채널: 답을 기다리는 사이 계정이 바뀌면 그 답을 버린다 — 기억도 남지 않고 다음 사람에게 알리지도 않는다', async () => {
  const app = await open(), late: (() => void)[] = [];
  app.server.answer = ({ name }) => new Promise((done) => late.push(() => done(ok(good[name]))));
  const answers = [app.get(), app.sync(), app.save()];
  await settle();
  app.main.forget();
  app.session = { userId: 'bob', epoch: 5 };
  for (const open of late) open();
  for (const answer of await Promise.all(answers)) assert.deepEqual([answer.ok, answer.why, 'value' in answer], [false, 'held', false]);
  assert.equal(app.main.access(), null);
  assert.deepEqual(app.sent, []);
  // 새 사람의 물음은 앞 사람의 물음에 합쳐지지 않는다
  app.server.answer = () => ok({ allowed: false });
  assert.deepEqual(await app.get(), { ok: true, value: OFFICE_ACCESS_CLOSED });
  assert.equal(app.server.calls.at(-1)!.args.p_session_token, tokenOf('bob'));
});

channelTest('채널: 앞 사람의 물음이 아직 나가 있어도 다음 사람의 물음은 따로 나가고, 늦게 온 앞 사람의 답은 다음 사람의 것이 되지 않는다', async () => {
  const app = await open(), waiting: ((reply: Reply) => void)[] = [];
  app.server.answer = () => new Promise((done) => waiting.push(done));
  const first = app.get();
  await settle();
  app.main.forget();
  app.session = { userId: 'bob', epoch: 5 };
  const second = app.get();
  await settle();
  assert.deepEqual(app.server.calls.map((call) => call.args.p_session_token), [tokenOf('alice'), tokenOf('bob')]);
  waiting[0](ok(accessRow()));
  assert.equal((await first).why, 'held');
  assert.equal(app.main.access(), null);
  waiting[1](ok({ allowed: false }));
  assert.deepEqual(await second, { ok: true, value: OFFICE_ACCESS_CLOSED });
  assert.deepEqual(app.sent, []);
  // main 이 버리는 것을 빠뜨렸어도 앞 사람의 기억으로 답하지 않는다
  app.session = { userId: 'alice', epoch: 6 };
  app.server.answer = () => undefined;
  assert.equal((await app.get()).value.allowed, true);
  app.session = { userId: 'bob', epoch: 7 };
  app.server.answer = () => fail('');
  assert.equal((await app.get()).why, 'offline');
});

channelTest('채널: 세션을 알리기 직전의 짧은 사이에도 앞 사람의 출입이 다음 사람의 화면에 가지 않는다', async () => {
  const app = await open();
  let open_: (reply: Reply) => void = () => {};
  app.server.answer = () => new Promise((done) => { open_ = done; });
  app.main.forget(); // main 은 세션을 바꾸기 조금 전에 기억을 버린다
  const old = app.get(); // 그 사이에 앞 사람의 화면이 묻는다
  await settle();
  app.session = { userId: 'bob', epoch: 5 };
  open_(ok(accessRow()));
  assert.equal((await old).why, 'held');
  assert.deepEqual(app.sent, []);
});

channelTest('출입의 기억: 신호 열 번에 물음은 한 번 — 1~3초 흩어 모은다', async () => {
  const app = await open();
  for (let i = 0; i < 10; i++) app.main.signal();
  await pass(10_000);
  assert.equal(app.server.calls.length, 0, '화면이 한 번도 묻지 않았으면 신호가 와도 묻지 않는다');
  await app.get();
  app.server.answer = () => ok(accessRow({ live: false }));
  for (let i = 0; i < 10; i++) { app.main.signal(); await pass(100); }
  await pass(999); // 처음 신호에서 1.999초
  assert.equal(app.server.calls.length, 1);
  await pass(1);
  assert.deepEqual(app.server.names(), ['access', 'access']);
  assert.deepEqual(app.sent.map((access) => access.live), [true, false], '달라졌으면 본 창에 알린다');
  await pass(600_000);
  assert.equal(app.server.calls.length, 2, '되풀이하는 타이머는 없다');
});

channelTest('출입의 기억: 흩는 폭은 1초부터 3초까지다', async () => {
  for (const [random, after] of [[0, 1000], [0.999999, 3000]] as const) {
    const app = await open({ random: () => random });
    await app.get();
    app.main.signal();
    await pass(after - 1);
    assert.equal(app.server.calls.length, 1, `${after}`);
    await pass(1);
    assert.equal(app.server.calls.length, 2, `${after}`);
    mock.timers.reset();
  }
});

channelTest('출입의 기억: 연달아 여덟 번 묻고 나면 2분에 한 번 — 넘친 물음은 하나만 남아 문이 열리면 나간다', async () => {
  const app = await open();
  for (let i = 0; i < 8; i++) { app.main.signal(); await pass(2000); } // 화면이 묻기 전의 신호는 세지도 않는다
  await app.get();
  const asked = () => app.server.calls.length - 1;
  for (let i = 1; i <= 8; i++) { app.main.signal(); await pass(2000); assert.equal(asked(), i); }
  // 첫 물음에서 14초가 지났다. 아홉째부터는 첫 물음의 2분 뒤까지 기다린다.
  for (let i = 0; i < 5; i++) { app.main.signal(); await pass(2000); }
  assert.equal(asked(), 8);
  await pass(120_000 - 24_000 - 1);
  assert.equal(asked(), 8);
  await pass(1);
  assert.equal(asked(), 9, '버리지 않고 하나가 나간다');
  app.main.signal();
  await pass(119_999);
  assert.equal(asked(), 9);
  await pass(2001);
  assert.equal(asked(), 10);
  // 한 시간 내내 거짓 신호가 와도 2분에 한 번이다
  const before = asked();
  for (let i = 0; i < 3600; i += 5) { app.main.signal(); await pass(5000); }
  assert.ok(asked() - before <= 31 && asked() - before >= 28, `한 시간에 ${asked() - before}번`);
});

channelTest('출입의 기억: 물음이 나가 있을 때 온 신호는 그 답(바뀌기 전의 것일 수 있다)에 합치지 않고 끝난 뒤 새로 묻는다', async () => {
  const app = await open();
  await app.get();
  const waiting: ((reply: Reply) => void)[] = [];
  app.server.answer = () => new Promise((done) => waiting.push(done));
  app.main.signal();
  await pass(2000);
  app.main.signal();
  await pass(2000);
  assert.equal(app.server.calls.length, 2, '앞의 것이 끝나기를 기다린다');
  waiting[0](ok(accessRow()));
  await settle();
  assert.equal(app.server.calls.length, 3);
  waiting[1](ok({ allowed: false }));
  await settle();
  assert.deepEqual(app.sent.at(-1), OFFICE_ACCESS_CLOSED);
});

channelTest('출입의 기억: 닿지 못하면 볼 수 있음은 그대로 두고 live 만 끈다 — 다시 닿으면 돌아온다', async () => {
  const app = await open();
  await app.get();
  app.server.answer = () => fail('');
  app.main.signal();
  await pass(2000);
  assert.deepEqual(await app.get(), { ok: true, value: view({ live: false, offline: true }) }, "'끔'이 아니라 '닿지 못함'임을 화면이 가린다");
  assert.deepEqual(await app.get(true), { ok: true, value: view({ live: false, offline: true }) });
  app.server.answer = () => undefined;
  assert.equal((await app.read()).ok, true, '다른 함수가 닿은 것도 닿은 것이다');
  assert.deepEqual(await app.get(), { ok: true, value: view() }, '다시 닿으면 offline 칸이 사라진다');
  assert.deepEqual(app.sent.map((access) => [access.live, access.offline]), [[true, undefined], [false, true], [true, undefined]]);
  // 같은 규칙이 다른 함수의 답에도
  for (const call of [app.sync, app.save, app.read, app.say]) {
    app.server.answer = () => fail('57014');
    assert.equal((await call()).why, 'offline');
    assert.deepEqual([app.sent.at(-1).allowed, app.sent.at(-1).live], [true, false]);
    app.server.answer = ({ name }) => (name === 'office_session_scene_save' ? fail('PT409', '다른 곳에서 먼저 바뀌었어요.') : undefined);
    await call();
    assert.equal(app.sent.at(-1).live, true);
  }
});

channelTest('출입의 기억: 같이 있기가 이미 꺼져 있었어도 닿지 못함과 다시 닿음을 화면에 알린다', async () => {
  const app = await open();
  app.server.answer = () => ok(accessRow({ live: false }));
  await app.get();
  app.server.answer = () => fail('');
  await app.read();
  app.server.answer = () => undefined;
  await app.read();
  assert.deepEqual(app.sent.map((access) => [access.live, access.offline]), [[false, undefined], [false, true], [false, undefined]]);
});

channelTest('출입의 기억: refresh 는 기억하는 로그인의 출입을 한 번 새로 묻는다 — 요청 문이 막았을 때만 false', async () => {
  let requests = 0;
  const app = await open({ load: () => ({ day: '2026-12-14', requests }), save: (next: { requests: number }) => { requests = next.requests; } });
  assert.equal(await app.main.refresh(), true, '물을 것이 없다');
  assert.equal(app.server.calls.length, 0);
  await app.get();
  assert.equal(await app.main.refresh(), true);
  app.server.answer = () => fail('');
  assert.equal(await app.main.refresh(), true, '물었으나 닿지 못했다 — live 가 꺼져서 알 수 있다');
  assert.equal(app.main.access().access.live, false);
  requests = 3000;
  assert.equal(await app.main.refresh(), false, '오늘 몫을 다 써서 묻지 못했다');
  assert.equal(app.server.calls.length, 3);
});

channelTest('출입의 기억: 먼저 부른 것이 늦게 실패해도 그 뒤에 닿은 것을 덮지 않는다', async () => {
  const app = await open();
  await app.get();
  let drop: (reply: Reply) => void = () => {};
  app.server.answer = ({ name }) => (name === 'office_session_sync' ? new Promise((done) => { drop = done; }) : undefined);
  const slow = app.sync();
  await settle();
  await app.read();
  drop(fail(''));
  assert.equal((await slow).why, 'offline');
  assert.equal((await app.get()).value.live, true);
  // 명단이 바뀐 뒤에 도착한 옛 sync 의 명단도 새 명단을 덮지 않는다
  const old = app.sync();
  await settle();
  app.server.answer = () => ok(accessRow({ owner: true, people: [OFFICE_OWNER_USER_ID, 'alice', 'bob'] }));
  await app.call('office-access:set-viewer', 'bob', true, 4);
  drop(ok(syncRow()));
  assert.deepEqual((await old).value.access.people, [OFFICE_OWNER_USER_ID, 'alice', 'bob']);
});

channelTest('출입의 기억: 서버 글이 없거나 로그인이 끝났으면 닫힘이다 — 다른 함수의 답으로 알아도 같다', async () => {
  for (const [code, why] of [['PGRST202', 'not-ready'], ['42501', 'sign-in']] as const) {
    const app = await open();
    await app.get();
    app.server.answer = () => fail(code, '서버의 말');
    app.main.signal();
    await pass(2000);
    assert.deepEqual(app.sent.at(-1), OFFICE_ACCESS_CLOSED);
    assert.equal((await app.get()).why, why);
    assert.equal(app.main.access(), null);
    app.server.answer = () => undefined;
    assert.equal((await app.get()).why, why, '안 된 까닭도 기억한다(화면을 열 때마다 묻지 않는다)');
    assert.equal(app.server.calls.length, 2);
    assert.deepEqual(await app.get(true), { ok: true, value: view() }, "'다시'로 열린다");
    app.server.answer = () => fail('PGRST202');
    assert.equal((await app.save()).why, 'not-ready');
    assert.deepEqual(app.sent.at(-1), OFFICE_ACCESS_CLOSED);
    mock.timers.reset();
  }
});

channelTest('출입의 기억: 처음 물음이 실패하면 닫힘이고, 실시간이 다시 붙을 때 다시 묻는다', async () => {
  const app = await open();
  app.server.answer = () => fail('');
  assert.equal((await app.get()).why, 'offline');
  assert.equal((await app.get()).why, 'offline');
  assert.equal(app.server.calls.length, 1, '되풀이해 묻지 않는다');
  assert.deepEqual(app.sent, [], '닫힌 화면에 또 닫힘을 알리지 않는다');
  app.server.answer = () => undefined;
  app.main.signal();
  await pass(2000);
  assert.deepEqual(app.sent, [view()]);
});

channelTest('방이 바뀜: 사람을 뺐다가 바로 다시 넣으면 화면에는 달라진 것이 없어도 메인에는 새 방을 알린다', async () => {
  const app = await open(), next = 'beef'.repeat(8);
  assert.deepEqual(app.rooms, [], '묻기 전에는 알릴 것이 없다');
  await app.get();
  assert.deepEqual(app.rooms, [{ userId: 'alice', epoch: 4, access: view(), room: ROOM }]);
  // 신호를 모으는 1~3초 사이에 뺐다가 다시 넣었다: 명단은 처음과 같고 방 이름만 다르다
  app.server.answer = () => ok(accessRow({ room: next }));
  app.main.signal();
  await pass(2000);
  assert.deepEqual(app.rooms.map((now) => now.room), [ROOM, next]);
  assert.deepEqual(app.rooms[1], app.main.access());
  // 다른 함수의 답에 실려 온 출입으로 알아도 같다
  app.server.answer = () => ok(syncRow(accessRow({ room: ROOM })));
  await app.sync();
  app.server.answer = () => ok(accessRow({ room: next }));
  await app.call('office-access:set-viewer', 'bob', true, 4);
  assert.deepEqual(app.rooms.map((now) => now.room), [ROOM, next, ROOM, next]);
  assert.deepEqual(app.sent, [view()], '화면이 보는 것은 그대로라 또 알리지 않는다');
});

channelTest('방이 바뀜: 같이 있기 · 명단 · 닫힘 · 계정도 알리고, 닫혔으면 null 이다. 채널과 상관없는 것으로는 부르지 않는다', async () => {
  const app = await open();
  const told = () => app.rooms.splice(0).map((now) => now && [now.access.live, now.access.people.length, now.room]);
  const after = async (answer: Reply) => { app.server.answer = () => answer; await app.get(true); return told(); };
  assert.deepEqual(await after(ok(accessRow())), [[true, 2, ROOM]]);
  assert.deepEqual(await after(ok(accessRow({ version: 9, savedAt: '2026-12-14T03:00:00+00:00' }))), [], '배치가 저장될 때마다 채널이 들썩이지 않는다');
  assert.equal(app.sent.length, 2, '화면은 새 번호를 듣는다');
  assert.deepEqual(await after(fail('')), [[false, 2, ROOM]], '닿지 못하면 같이 있기가 꺼진다');
  assert.deepEqual(await after(fail('')), []);
  assert.deepEqual(await after(ok(accessRow())), [[true, 2, ROOM]]);
  assert.deepEqual(await after(ok(accessRow({ people: [OFFICE_OWNER_USER_ID, 'alice', 'bob'] }))), [[true, 3, ROOM]]);
  assert.deepEqual(await after(ok({ allowed: false })), [null]);
  assert.deepEqual(await after(fail('PGRST202')), [], '닫힌 채로는 또 알리지 않는다');
  assert.deepEqual(await after(ok(accessRow())), [[true, 2, ROOM]]);
  const heard = app.sent.length;
  app.main.forget(); // 계정이 바뀌었다: 화면은 epoch 로 스스로 알지만 채널은 바로 떠나야 한다
  assert.deepEqual(told(), [null]);
  app.main.forget();
  assert.deepEqual(told(), []);
  assert.equal(app.sent.length, heard);
});

channelTest('방이 바뀜: 세션이 옮겨 간 뒤에 온 앞 사람의 답으로는 방을 알려 주지 않고, 듣는 쪽이 던져도 출입의 답은 그대로 간다', async () => {
  const app = await open();
  let open_: (reply: Reply) => void = () => {};
  app.server.answer = () => new Promise((done) => { open_ = done; });
  const old = app.get();
  await settle();
  app.session = { userId: 'bob', epoch: 5 };
  open_(ok(accessRow()));
  assert.equal((await old).why, 'held');
  assert.deepEqual(app.rooms.filter((now) => now !== null), []);
  mock.timers.reset();
  const broken = await open({ onRoomChange: () => { throw new Error('채널이 말썽'); } });
  assert.deepEqual(await broken.get(), { ok: true, value: view() });
  assert.deepEqual(broken.sent, [view()]);
  broken.main.forget();
  assert.equal(broken.main.access(), null);
});

channelTest('다른 함수의 42501: 출입을 한 번만 다시 물어 denied 와 sign-in 을 가린다', async () => {
  const app = await open();
  await app.get();
  let access: Reply = ok({ allowed: false });
  app.server.answer = ({ name }) => (name === 'office_session_access' ? access : fail('42501', '지금은 사무실을 볼 수 없어요.'));
  const asks = () => app.server.names().filter((name) => name === 'access').length;
  for (const call of [app.sync, app.save, app.read, app.say]) {
    const before = asks();
    assert.deepEqual(await call(), { ok: false, why: 'denied', message: '지금은 사무실을 볼 수 없어요.' });
    assert.equal(asks() - before, 1);
  }
  assert.deepEqual(app.sent.at(-1), OFFICE_ACCESS_CLOSED, '명단에서 빠졌으면 화면도 닫는다');
  access = fail('42501');
  const before = asks();
  assert.deepEqual((await Promise.all([app.sync(), app.read()])).map((answer) => answer.why), ['sign-in', 'sign-in']);
  assert.equal(asks() - before, 1, '함께 온 것은 한 번에 묻는다');
  access = fail('');
  assert.equal((await app.read()).why, 'offline');
});

channelTest('sync: 실려 온 출입으로 기억을 고치고, 화면에는 방 이름을 빼고 canSave 를 채워 준다', async () => {
  const app = await open();
  await app.get();
  app.server.answer = () => ok(syncRow(accessRow({ version: 9 })));
  const answer = await app.sync();
  assert.deepEqual(answer.value.access, view({ version: 9 }));
  assert.deepEqual(answer.value.scene.layout, togetherLayout(1));
  assert.deepEqual(await app.get(), { ok: true, value: view({ version: 9 }) });
  assert.deepEqual(app.server.names(), ['access', 'sync']);
});

channelTest('sync: 읽는 순간 명단에서 빠졌으면 본문이 함께 와도 닫고, 본문은 주지 않는다', async () => {
  const app = await open();
  await app.get();
  app.server.answer = () => ok(syncRow({ allowed: false }));
  assert.deepEqual(await app.sync(), { ok: false, why: 'denied', message: '지금은 사무실을 볼 수 없어요.' });
  assert.deepEqual(app.sent.at(-1), OFFICE_ACCESS_CLOSED);
  assert.equal(app.main.access(), null);
});

channelTest('명단과 켜고 끄기: 답에 실린 출입이 곧 새 기억이다', async () => {
  const app = await open();
  await app.get();
  app.server.answer = ({ name }) => ok(accessRow({ owner: true, live: name !== 'office_session_live_set', people: [OFFICE_OWNER_USER_ID, 'bob'] }));
  assert.deepEqual(await app.call('office-access:set-viewer', 'bob', true, 4), { ok: true, value: view({ owner: true, people: [OFFICE_OWNER_USER_ID, 'bob'] }) });
  assert.deepEqual(await app.call('office-access:set-live', false, 4), { ok: true, value: view({ owner: true, live: false, people: [OFFICE_OWNER_USER_ID, 'bob'] }) });
  assert.deepEqual(await app.get(), { ok: true, value: view({ owner: true, live: false, people: [OFFICE_OWNER_USER_ID, 'bob'] }) });
  assert.deepEqual(app.server.names(), ['access', 'viewer_set', 'live_set']);
});

channelTest('요청 문: 1분에 40번. 스스로 읽는 것은 줄마다 마지막 하나만 기다렸다가 나가고, 사람이 한 일은 바로 답한다', async () => {
  let count: { day: string; requests: number } | null = null;
  const app = await open({ load: () => count, save: (next: { day: string; requests: number }) => { count = next; } });
  await app.get();
  for (let i = 1; i < READS; i++) { assert.equal((await app.read()).ok, true); }
  assert.equal(app.server.calls.length, 40);
  await pass(1000);
  const done: string[] = [], old = app.sync({ scene: 1 }), last = app.sync({ scene: 2 }), chat = app.read();
  void last.then(() => done.push('sync'));
  assert.deepEqual(await old, { ok: false, why: 'held', message: '' }, '앞서 기다리던 것은 새것이 대신한다');
  const pressed = await app.save();
  assert.equal(pressed.why, 'held');
  assert.match(pressed.message, /조금 뒤에 다시/);
  assert.equal((await app.say()).why, 'held');
  assert.equal((await app.get(true)).ok, true, '문이 막은 물음은 아는 것을 지우지 않는다');
  await pass(58_999);
  assert.equal(app.server.calls.length, 40);
  assert.deepEqual(done, []);
  await pass(1);
  assert.equal((await last).ok, true);
  assert.equal((await chat).ok, true);
  assert.deepEqual(app.server.names().slice(40), ['sync', 'chat_read']);
  assert.equal((app.server.calls[40].args.p_have as { scene: number }).scene, 2);
  assert.equal((await app.save()).ok, true);
  // 보낸 것만 센다: 기다리다 나간 것이 또 세어지지 않는다
  for (let i = 0; i < READS; i++) void app.read();
  await pass(120_000);
  assert.equal(count!.requests, app.server.calls.length);
});

channelTest('요청 문: 문이 막았어도 42501 뒤의 물음 한 번은 나간다', async () => {
  const app = await open();
  await app.get();
  for (let i = 2; i < READS; i++) await app.read();
  app.server.answer = ({ name }) => (name === 'office_session_access' ? ok({ allowed: false }) : fail('42501', '지금은 사무실을 볼 수 없어요.'));
  assert.equal((await app.read()).why, 'denied'); // 40번째
  assert.equal(app.server.calls.length, 41);
  assert.deepEqual(app.sent.at(-1), OFFICE_ACCESS_CLOSED);
});

channelTest('요청 문: 하루 3,000번(한국 날짜)을 넘으면 스스로 읽기를 멈추고 사람이 한 일만 보낸다', async () => {
  let count: { day: string; requests: number } | null = { day: '2026-12-14', requests: 2998 };
  const app = await open({ load: () => count, save: (next: { day: string; requests: number }) => { count = next; } });
  await app.get();
  assert.equal((await app.read()).ok, true);
  assert.deepEqual(count, { day: '2026-12-14', requests: 3000 });
  const spent = await app.sync();
  assert.equal(spent.why, 'held');
  assert.match(spent.message, /오늘/);
  assert.equal((await app.read()).why, 'held');
  app.main.signal();
  await pass(2000);
  assert.equal(app.server.calls.length, 2);
  assert.equal((await app.get()).value.allowed, true, '문이 막았다고 닫지 않는다');
  assert.equal((await app.save()).ok, true);
  assert.equal((await app.get(true)).ok, true);
  assert.deepEqual(app.server.names().slice(2), ['scene_save', 'access']);
  assert.deepEqual(count, { day: '2026-12-14', requests: 3002 });
  // 한국의 자정(UTC 15시)에 다시 0부터
  await pass(12 * 3_600_000 - 2000 - 1);
  assert.equal((await app.read()).why, 'held');
  await pass(1);
  assert.equal((await app.read()).ok, true);
  assert.deepEqual(count, { day: '2026-12-15', requests: 1 });
});

channelTest('요청 문: 배치를 다시 읽는 일은 하루 2,400번에서 먼저 멈춘다 — 채팅 읽기와 출입은 3,000번까지, 저장과 말하기는 그 뒤에도 나간다', async () => {
  let count = { day: '2026-12-14', requests: 2398 };
  const app = await open({ load: () => count, save: (next: typeof count) => { count = next; } });
  await app.get();
  assert.equal((await app.sync({ scene: 3 })).ok, true, '2,400번째');
  const held = await app.sync({ scene: 3 });
  assert.deepEqual([held.why, count.requests], ['held', 2400]);
  assert.match(held.message, /오늘/);
  assert.equal((await app.read()).ok, true);
  assert.equal((await app.get()).value.allowed, true);
  count = { ...count, requests: 2999 };
  assert.equal((await app.read()).ok, true, '3,000번째');
  assert.equal((await app.read()).why, 'held');
  assert.equal((await app.save()).ok, true);
  assert.equal((await app.say()).ok, true);
  assert.equal((await app.call('office-me:save', 'desk', null, 'alice', 4)).ok, true, '내 책상과 캐릭터도');
});

channelTest('요청 문: 받아 둔 배치가 없는 첫 읽기(손님이 사무실을 여는 것)는 2,400번을 넘은 날에도 3,000번까지 나간다 — 막으면 그날은 사무실이 열리지 않는다', async () => {
  let count = { day: '2026-12-14', requests: 2400 };
  const app = await open({ load: () => count, save: (next: typeof count) => { count = next; } });
  await app.get();
  assert.equal((await app.sync({ scene: 0 })).ok, true);
  assert.equal((await app.sync({ scene: 3 })).why, 'held', '연 뒤의 다시 읽기는 그대로 멈춘다');
  // 1분의 문 앞에서 기다린 첫 읽기도, 문이 열리면 나간다
  for (let i = 2; i < READS; i++) await app.read();
  const waiting = app.sync({ scene: 0 });
  await pass(60_000);
  assert.equal((await waiting).ok, true);
  assert.deepEqual(app.server.names().filter((name: string) => name === 'sync').length, 2);
  count = { ...count, requests: 3000 };
  assert.equal((await app.sync({ scene: 0 })).why, 'held', '하루 3,000번은 첫 읽기도 넘지 못한다');
});

channelTest('요청 문: 하루를 다 쓴 채 처음 물으면 닫힘이지만 기억하지 않는다 — 다음 날 물으면 열린다', async () => {
  const app = await open({ load: () => ({ day: '2026-12-14', requests: 3000 }), save: () => {} });
  assert.equal((await app.get()).why, 'held');
  await pass(12 * 3_600_000);
  assert.deepEqual(await app.get(), { ok: true, value: view() });
});

test('요청 문: 파일을 잇기 전에는 이 실행 동안의 기억으로 하루를 센다', async () => {
  const { createOfficeRequestGate } = await load('electron/officeServerIpc.ts');
  let at = START;
  const gate = createOfficeRequestGate({ now: () => at });
  for (let i = 0; i < 3000; i++) { at += 1500; assert.equal(await gate.enter('auto', 'sync'), null, `${i + 1}번째`); }
  assert.match(await gate.enter('auto', 'sync'), /오늘/);
});

channelTest('요청 문: 하루의 수를 잇는 파일이 말썽이어도(던져도) 마지막으로 안 수로 계속 돌고, 기다리던 읽기도 풀린다', async () => {
  let broken = false, count = { day: '2026-12-14', requests: 2950 };
  const trouble = () => { if (broken) throw new Error('파일을 못 읽음'); };
  const app = await open({ load: () => { trouble(); return count; }, save: (next: typeof count) => { trouble(); count = next; } });
  await app.get();
  for (let i = 1; i < READS; i++) await app.read();
  const waiting = app.read();
  broken = true;
  await pass(60_000);
  assert.equal((await waiting).ok, true);
  for (let i = 0; i < 9; i++) assert.equal((await app.read()).ok, true);
  assert.match((await app.read()).message, /오늘/, '던지는 동안에도 하루 3,000 에서 멈춘다');
  assert.equal(app.server.calls.length, 50);
  assert.equal(count.requests, 2990, '파일에 적힌 것은 그대로다');
});

channelTest('칭호의 서버 글이 아직 없는 서버: 칭호만 안 되고(not-ready), 사무실은 열린 채다', async () => {
  const app = await open();
  await app.get();
  app.server.answer = ({ name }: any) => (name === 'office_session_title_set' ? fail('PGRST202') : undefined);
  const told = app.sent.length;
  assert.equal((await app.call('office-title:set', 'alice', { text: '방구대장', tone: 0 }, 'alice', 4)).why, 'not-ready');
  assert.deepEqual([app.main.access().access.allowed, app.sent.length], [true, told]);
});

channelTest('책상에서 놀기의 서버 글이 아직 없는 서버: 그 넷만 안 되고(not-ready), 사무실은 열린 채다 · 남이 먼저 그렸으면 conflict 다', async () => {
  const app = await open();
  await app.get();
  app.server.answer = ({ name }: any) => (/doodle|sticky|loose/.test(name) ? fail('PGRST202') : undefined);
  const told = app.sent.length;
  assert.deepEqual((await Promise.all(fun(app, 'alice'))).map((answer) => answer.why), ['not-ready', 'not-ready', 'not-ready', 'not-ready']);
  assert.deepEqual([app.main.access().access.allowed, app.sent.length], [true, told]);
  app.server.answer = ({ name }: any) => (name === 'office_session_doodle_save' ? fail('PT409', '그사이 다른 사람이 먼저 그렸어요.') : undefined);
  const [drawn, ...rest] = await Promise.all(fun(app, 'alice'));
  assert.deepEqual([drawn.why, drawn.message, rest.every((answer) => answer.ok)], ['conflict', '그사이 다른 사람이 먼저 그렸어요.', true]);
});

channelTest('낙서의 또렷한 판(v1.163.0): 같은 통로의 epoch 뒤 자리로 와서 다섯 인자로 간다 · 그 자리가 없으면(옛 화면) 예전 그대로 넷이다', async () => {
  const app = await open();
  await app.get();
  const drawn = togetherDoodle('A'), fine = togetherDoodleFine('B'), before = app.server.calls.length;
  for (const answer of await Promise.all([app.call('office-doodle:save', 'bob', 0, drawn, 'alice', 4, fine), app.call('office-doodle:save', 'bob', 1, drawn, 'alice', 4)])) assert.equal(answer.ok, true);
  assert.deepEqual(app.server.calls.slice(before).map(({ name, args }: any) => [name, args.p_data === drawn, args.p_fine ?? null]), [['office_session_doodle_save', true, fine], ['office_session_doodle_save', true, null]]);
  assert.equal((await app.call('office-doodle:save', 'bob', 0, drawn, 'alice', 3, fine)).why, 'held', '지난 로그인의 것은 그대로 막힌다');
});

channelTest('개발 실행: 서버에 쓰는 열은 나가지 않는다(held) — 읽기는 되고 canSave 는 거짓이다', async () => {
  const app = await open({ packaged: false });
  assert.deepEqual(await app.get(), { ok: true, value: view({ canSave: false }) });
  assert.equal((await app.sync()).value.access.canSave, false);
  const reads = app.server.calls.length;
  const writes = [
    app.call('office-access:set-viewer', 'bob', true, 4), app.call('office-access:set-live', true, 4), app.save(), app.call('office-me:save', 'desk', null, 'alice', 4), app.say(),
    app.call('office-title:set', 'alice', { text: '방구대장', tone: 0 }, 'alice', 4), ...fun(app, 'alice'),
  ];
  for (const answer of await Promise.all(writes)) {
    assert.equal(answer.why, 'held');
    assert.match(answer.message, /개발용/);
  }
  assert.equal(app.server.calls.length, reads, 'rpc 호출 0');
  mock.timers.reset();
  for (const value of ['0', 'true', '']) {
    assert.equal((await (await open({ packaged: false, env: { BFLOW_OFFICE_DEV_WRITE: value } })).save()).why, 'held', `'${value}' 로는 열리지 않는다`);
    mock.timers.reset();
  }
  const opened = await open({ packaged: false, env: { BFLOW_OFFICE_DEV_WRITE: '1' } });
  assert.deepEqual([(await opened.get()).value.canSave, (await opened.save()).ok], [true, true]);
});

channelTest('어떤 답 · 알림 · 로그에도 토큰과 방 이름이 실리지 않는다', async () => {
  const logs: unknown[] = [];
  for (const name of ['log', 'info', 'warn', 'error', 'debug'] as const) mock.method(console, name, (...args: unknown[]) => { logs.push(args); });
  const app = await open(), answers: unknown[] = [];
  const all = async () => {
    for (const work of [
      () => app.get(true), () => app.call('office-access:set-viewer', 'bob', true, 4), () => app.call('office-access:set-live', true, 4), () => app.sync({ chat: 0 }), app.save,
      () => app.call('office-me:save', 'avatar', togetherAvatar('A'), 'alice', 4), () => app.call('office-title:set', 'alice', null, 'alice', 4), app.say, app.read,
      () => Promise.all(fun(app, 'alice')),
    ]) answers.push(await work());
    await pass(60_000);
  };
  await all();
  for (const code of ['', '42501', 'PGRST202', 'PT409', '22023', '22P02']) { app.server.answer = () => fail(code, '서버의 말'); await all(); }
  app.server.answer = () => { throw new Error(`fetch failed ${tokenOf('alice')} ${ROOM}`); };
  await all();
  assert.equal(answers.length, 80);
  assert.ok(app.server.calls.every((call) => call.args.p_session_token === tokenOf('alice')));
  const out = JSON.stringify([answers, app.sent, logs]);
  assert.ok(app.sent.length > 0 && out.includes('"allowed":true'), '볼 것이 있는 글이다');
  assert.equal(out.includes('secret-token'), false);
  assert.equal(out.includes(ROOM), false);
  assert.equal(out.includes('"room"'), false);
  assert.deepEqual(logs, []);
});

// ─── 배선 ───

test('실시간: office-access-changed 신호와, 끊겼다 다시 붙은 첫 순간에 한 번 넘긴다', async () => {
  const states: ((status: string) => void)[] = [], signals = new Map<string, () => void>();
  (globalThis as Record<string, unknown>).__officeServerRealtime = {
    channel: () => ({
      on(type: string, filter: { event?: string }, handler: () => void) { if (type === 'broadcast' && filter.event) signals.set(filter.event, handler); return this; },
      subscribe(callback?: (status: string) => void) { if (callback) states.push(callback); return this; },
      presenceState: () => ({}), track: async () => 'ok',
    }),
    removeChannel() {},
  };
  mock.method(console, 'log', () => {});
  try {
    const result = await build({
      stdin: { contents: "export * from './electron/realtime.ts';", resolveDir: process.cwd() }, bundle: true, format: 'esm', platform: 'node', write: false,
      plugins: [{ name: 'realtime-stubs', setup(builder) {
        builder.onResolve({ filter: /^\.\/(supabase|retry-utils)$/ }, ({ path }) => ({ path, namespace: 'rt' }));
        builder.onLoad({ filter: /./, namespace: 'rt' }, ({ path }) => ({ contents: path === './supabase'
          ? 'export const supabase = globalThis.__officeServerRealtime;' : 'export const createRetryManager = () => ({ schedule: () => true, reset() {}, clear() {} });' }));
      } }],
    });
    const { setupRealtimeSubscription } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
    let asks = 0, habitatChanges = 0;
    const off = () => {};
    const stop = setupRealtimeSubscription({
      onSceneChange: off, onCommentChange: off, onRevisionChange: off, onEpisodeChange: off, onPartChange: off, onCalendarChange: off, onActivityInsert: off, onStatusChange: off,
      onOfficeAccessChange: () => { asks += 1; },
      onHabitatChange: () => { habitatChanges += 1; },
    });
    states[0]('SUBSCRIBED');
    assert.equal(asks, 0, '첫 연결에서는 묻지 않는다(화면이 켜질 때 이미 묻는다)');
    signals.get('office-access-changed')!();
    assert.equal(habitatChanges, 0);
    signals.get('office-habitat-changed')!();
    assert.equal(habitatChanges, 1);
    assert.equal(asks, 1);
    states[0]('CHANNEL_ERROR');
    states[0]('SUBSCRIBED');
    states[0]('SUBSCRIBED');
    assert.equal(asks, 2);
    assert.equal(habitatChanges, 2);
    stop();
  } finally {
    mock.restoreAll();
    delete (globalThis as Record<string, unknown>).__officeServerRealtime;
  }
});

test('배선: main 은 토큰 해석기와 채널과 신호를 잇고, 계정이 바뀌면 기억을 버린다', () => {
  const main = read('electron/main.ts');
  assert.match(main, /setOfficeServerSessionTokenResolver\(\{ tokenFor: \(actorId\) => sessionManager\.getSessionTokenFor\(actorId\) \}\);\nofficeServer = registerOfficeServerIpc\(\{\n {2}getSessionOriginOrThrow,\n {2}packaged: app\.isPackaged,\n/);
  // 본 창(메뉴 · 화면의 문)과, 열려 있으면 사무실 새 창(v1.169.0)이 함께 받는다 — 같은 창이면 한 번
  assert.match(main, /send: \(access\) => \{\n\s*for \(const win of new Set\(\[mainWindow, officeWindows\.screen\(\)\]\)\) if \(win && !win\.isDestroyed\(\)\) win\.webContents\.send\('office-access:changed', access\);\n\s*\},/);
  assert.match(main, /onOfficeAccessChange: \(\) => officeServer\?\.signal\(\),/);
  assert.match(main, /if \(identityChanged\) \{\n\s*try \{ editingPresence\?\.reset\(\); \} catch \{[^\n]*\n[^\n]*\n\s*officeServer\?\.forget\(\);/);
  assert.doesNotMatch(main, /ipcMain\.handle\('office-(access|scene|me|chat|sync-file|live):/);
  // 그 손잡이들에 실시간 통로를 이은 것은 tests/officeLiveMain.test.ts 가 본다.
  for (const file of ['electron/officeServerStore.ts', 'electron/officeServerIpc.ts']) assert.doesNotMatch(read(file), /setInterval|console\./, file);
});

test('배선: preload 는 부를 때의 epoch 를 끝에 싣고, 타입에 적힌 다리를 빠짐없이 놓는다', async () => {
  const { contextBridge, sent, invoked, listeners } = await openPreload();
  const api = contextBridge.electronAPI as Record<string, (...args: any[]) => any>;
  const save = sceneSave(), desk = { items: [] }, file = { version: 1 }, move = { k: 'stop' }, title = { text: '방구대장', tone: 0 };
  const table: [string, unknown[], unknown[]][] = [
    ['habitatRead', ['aquarium', 'alice'], ['habitat:read', 'aquarium', 'alice']],
    ['habitatSave', ['aquarium', 5, file, 'alice'], ['habitat:save', 'aquarium', 5, file, 'alice']],
    ['officeAccessGet', [], ['office-access:get', false]], ['officeAccessGet', [true], ['office-access:get', true]],
    ['officeAccessSetViewer', ['bob', true], ['office-access:set-viewer', 'bob', true]], ['officeAccessSetLive', [false], ['office-access:set-live', false]],
    ['officeSceneSync', [{ scene: 1 }, 'alice'], ['office-scene:sync', { scene: 1 }, 'alice']], ['officeSceneSave', [save, 'alice'], ['office-scene:save', save, 'alice']],
    ['officeMeSave', ['desk', desk, 'alice'], ['office-me:save', 'desk', desk, 'alice']],
    ['officeTitleSet', ['bob', title, 'alice'], ['office-title:set', 'bob', title, 'alice']], ['officeChatSend', [ID, '안녕', 'alice'], ['office-chat:send', ID, '안녕', 'alice']],
    ['officeDoodleSave', ['bob', 2, null, 'alice'], ['office-doodle:save', 'bob', 2, null, 'alice']], ['officeStickyAdd', ['bob', ID, '안녕', 'pink', 'alice'], ['office-sticky:add', 'bob', ID, '안녕', 'pink', 'alice']],
    ['officeStickyRemove', [ID, 'alice'], ['office-sticky:remove', ID, 'alice']], ['officeLooseSet', [['bob', 'mug', 1, 2], { x: 3, z: 4 }, 'alice'], ['office-loose:set', ['bob', 'mug', 1, 2], { x: 3, z: 4 }, 'alice']],
    ['officeCatRead', ['alice'], ['office-cat:read', 'alice']], ['officeCatAdd', [file, 'alice'], ['office-cat:add', file, 'alice']],
    ['officeCatMess', [[file], 3, 5, 'alice'], ['office-cat:mess', [file], 3, 5, 'alice']], ['officeCatMess', [[], null, null, 'alice'], ['office-cat:mess', [], null, null, 'alice']], ['officeCatTune', [[3, 3, 3, 2], 'alice'], ['office-cat:tune', [3, 3, 3, 2], 'alice']],
    ['officeCatMail', ['bob', '점심?', 'pink', 'alice'], ['office-cat:mail', 'bob', '점심?', 'pink', 'alice']], ['officeCatMail', [null, null, null, 'alice'], ['office-cat:mail', null, null, null, 'alice']],
    ['officeCatPost', ['bob', 'alice'], ['office-cat:post', 'bob', 'alice']], ['officeCatDiary', ['alice'], ['office-cat:diary', 'alice']],
    ['officeChatRead', [3, 'alice'], ['office-chat:read', 3, 'alice']], ['officeSyncFileGet', ['alice'], ['office-sync-file:get', 'alice']],
    ['officeSyncFilePut', [file, 'alice'], ['office-sync-file:put', file, 'alice']], ['officeLayoutKeep', [null, 'alice'], ['office-layout:keep', null, 'alice']],
    ['officeArtKeep', [null, 'alice'], ['office-art:keep', null, 'alice']], ['officeLayoutSavedAt', ['alice'], ['office-layout:saved-at', 'alice']],
    ['officeLiveWatch', [true, null], ['office-live:watch', true, null, false]], ['officeLiveWatch', [true, null, true], ['office-live:watch', true, null, true]], ['officeLiveMeter', [], ['office-live:meter']],
    ['crazyLiveOpen', [77], ['crazy-live:open', 77]], ['crazyLiveShare', [], ['crazy-live:share']],
  ];
  for (const [name, args, expected] of table) {
    await api[name](...args);
    assert.deepEqual(invoked.at(-1), [...expected, 0], name);
  }
  await api.officeLiveWatch(true, null, false, 'win.1');
  assert.deepEqual(invoked.at(-1), ['office-live:watch', true, null, false, 0, 'win.1'], '칭호 코드는 세션 번호 뒤의 선택 항목이다');
  // 낙서의 또렷한 판은 같은 통로로, epoch 뒤에 싣는다(옛 앱의 메인은 그 자리를 읽지 않는다 — 넷으로 부른다)
  await api.officeDoodleSaveFine('bob', 2, 'd', 'f', 'alice');
  assert.deepEqual(invoked.at(-1), ['office-doodle:save', 'bob', 2, 'd', 'alice', 0, 'f']);
  api.officeLiveMove(move);
  assert.deepEqual(sent.at(-1), ['office-live:move', move, 0], '움직임은 답을 기다리지 않는다');
  api.officeLiveDeed(move);
  assert.deepEqual(sent.at(-1), ['office-live:deed', move, 0]);
  api.crazyLiveSend(move);
  assert.deepEqual(sent.at(-1), ['crazy-live:send', move, 0]);
  api.crazyLiveClose();
  assert.deepEqual(sent.at(-1), ['crazy-live:close']);
  // 예전부터 있던 저장 둘은 epoch 뒤에 as 를 더 싣는다(안 주면 없는 것이다)
  for (const name of ['officeLayoutPut', 'officeArtPut']) {
    const channel = name === 'officeLayoutPut' ? 'office-layout:put' : 'office-art:put';
    await api[name](file);
    assert.deepEqual(invoked.at(-1), [channel, file, 0, undefined]);
    await api[name](file, 'alice');
    assert.deepEqual(invoked.at(-1), [channel, file, 0, 'alice']);
  }
  for (const [name, channel] of [['onOfficeAccessChanged', 'office-access:changed'], ['onOfficeLive', 'office-live:event'], ['onCrazyLive', 'crazy-live:event']]) {
    const got: unknown[] = [], off = api[name]((value: unknown) => got.push(value));
    listeners.get(channel)!({}, { live: true });
    assert.deepEqual(got, [{ live: true }], '받는 쪽은 내용만 받는다(Electron 의 이벤트는 넘기지 않는다)');
    off();
    assert.equal(listeners.has(channel), false);
  }
  let notified = 0;
  const leave = api.onHabitatChanged((...args: unknown[]) => { assert.deepEqual(args, []); notified++; });
  listeners.get('habitat:changed')!({}, { ignored: 'payload' });
  assert.equal(notified, 1);
  leave();
  assert.equal(listeners.has('habitat:changed'), false);
  const types = read('src/types/index.ts'), from = types.indexOf("사무실 '같이 있기'(2단계)"), names = [...types.slice(from, types.indexOf('onOfficeLive?', from) + 20).matchAll(/^ {2}(o\w+)\?:/gm)].map((match) => match[1]);
  assert.ok(names.length >= 18, `타입의 다리 ${names.length}개`);
  for (const name of names) assert.equal(typeof api[name], 'function', name);
});

/** preload 를 가짜 Electron 위에서 그대로 돌린다. */
async function openPreload() {
  const electron = { contextBridge: {} as Record<string, unknown>, sent: [] as unknown[][], invoked: [] as unknown[][], listeners: new Map<string, (...args: unknown[]) => void>() };
  (globalThis as Record<string, unknown>).__officeServerPreload = electron;
  const result = await build({
    stdin: { contents: "import './electron/preload.ts';", resolveDir: process.cwd() }, bundle: true, format: 'esm', platform: 'node', write: false,
    plugins: [{ name: 'electron-stub', setup(builder) {
      builder.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'stub' }));
      builder.onLoad({ filter: /./, namespace: 'stub' }, () => ({ contents: `
        const at = globalThis.__officeServerPreload;
        export const contextBridge = { exposeInMainWorld: (name, api) => { at.contextBridge[name] = api; } };
        export const ipcRenderer = {
          invoke: async (...args) => { at.invoked.push(args); }, send: (...args) => { at.sent.push(args); },
          on: (channel, listener) => { at.listeners.set(channel, listener); }, once() {}, removeListener: (channel, listener) => { if (at.listeners.get(channel) === listener) at.listeners.delete(channel); },
        };
        export const webUtils = {};` }));
    } }],
  });
  try {
    await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
    return electron;
  } finally {
    delete (globalThis as Record<string, unknown>).__officeServerPreload;
  }
}
