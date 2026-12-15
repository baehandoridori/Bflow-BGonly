/**
 * 사무실 공지 게시판(PR 1-6): 메인의 저장소(electron/officeNotesStore.ts)와 IPC(electron/officeNotesIpc.ts)의 동작.
 * tests/threadTodoPersistence.test.ts 와 같은 esbuild 로더 — './supabase' 와 'electron' 을 가짜로 바꿔 DB 와 Electron 없이 돈다.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { OFFICE_NOTES_NOT_READY, OFFICE_NOTES_REFUSAL, OFFICE_NOTES_RESPONSE_DISCARDED } from '../src/shared/officeNotes.ts';

let nonce = 0;
/** 시험용 세션 해석기: actor id → 정해진 토큰. 진짜 앱은 SessionManager 가 지금 로그인한 계정에게만 토큰을 준다. */
const sessions = { tokenFor: (actorId: string) => `token-${actorId}` };
const noSession = { tokenFor(): string { throw new Error('로그인 세션이 필요합니다. 다시 로그인해 주세요.'); } };

async function load(entry: string, client?: unknown) {
  const key = `__officeNotesClient${nonce++}`;
  (globalThis as Record<string, unknown>)[key] = client;
  const result = await build({
    stdin: { contents: `export * from './${entry}';`, resolveDir: process.cwd() },
    bundle: true, format: 'esm', platform: 'node', write: false,
    plugins: [{ name: 'no-runtime-io', setup(builder) {
      builder.onResolve({ filter: /^\.\/supabase$/ }, () => ({ path: 'db', namespace: 'stub' }));
      builder.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'stub' }));
      builder.onLoad({ filter: /./, namespace: 'stub' }, ({ path }) => ({ contents: path === 'db'
        ? `export const supabase = globalThis.${key} ?? {rpc(){throw new Error("unexpected database access")}};`
        : 'export const ipcMain = {handle(){throw new Error("inject ipc in tests")}};' }));
    } }],
  });
  try { return await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}#${nonce++}`); }
  finally { delete (globalThis as Record<string, unknown>)[key]; }
}

const ID = '11111111-2222-4333-8444-555555555555';
const row = (over: Record<string, unknown> = {}) => ({
  id: ID, title: '회식', body: '금요일 7시', color: 'pink', pos_x: 0.25, pos_y: 0.75, pinned: false,
  created_by: 'alice', created_by_name: '앨리스', created_at: '2026-12-11T00:00:00+00:00', updated_at: '2026-12-11T00:00:00+00:00', version: 1, ...over,
});
type Call = { name: string; args: Record<string, unknown> };

test('store: 여섯 RPC 는 세션 토큰만 보내고 actor id 는 싣지 않는다(글은 다듬고 자리는 0~1 로 당겨 보낸다)', async () => {
  const { createOfficeNotesStore } = await load('electron/officeNotesStore.ts');
  const calls: Call[] = [];
  const store = createOfficeNotesStore({ rpc: async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    const data = name.endsWith('_list') ? [row(), { id: 'broken' }] : name.endsWith('_delete') ? { ok: true, deleted: true } : row();
    return { data, error: null };
  } }, sessions);
  assert.deepEqual(await store.list('alice'), [row()]);
  assert.deepEqual(await store.add('alice', ID, { title: '  금요일   회식 ', body: ' 7시\r\n\r\n\r\n\r\n강남 \n', color: 'pink' }, 0.25, 1.3), row());
  assert.deepEqual(await store.update('alice', ID, 3, { title: '회식', body: '', color: 'blue' }), row());
  assert.deepEqual(await store.move('alice', ID, -0.2, 0.123456), row());
  assert.deepEqual(await store.setPinned('alice', ID, true), row());
  assert.deepEqual(await store.remove('alice', ID), { ok: true, deleted: true });
  assert.deepEqual(calls.map((call) => call.name), [
    'office_notes_session_list', 'office_notes_session_add', 'office_notes_session_update',
    'office_notes_session_move', 'office_notes_session_set_pinned', 'office_notes_session_delete',
  ]);
  assert.deepEqual(calls[0].args, { p_session_token: 'token-alice' });
  assert.deepEqual(calls[1].args, { p_session_token: 'token-alice', p_id: ID, p_title: '금요일 회식', p_body: '7시\n\n강남', p_color: 'pink', p_x: 0.25, p_y: 1 });
  assert.deepEqual(calls[2].args, { p_session_token: 'token-alice', p_id: ID, p_expected_version: 3, p_title: '회식', p_body: '', p_color: 'blue' });
  assert.deepEqual(calls[3].args, { p_session_token: 'token-alice', p_id: ID, p_x: 0, p_y: 0.1235 });
  assert.deepEqual(calls[4].args, { p_session_token: 'token-alice', p_id: ID, p_pinned: true });
  assert.deepEqual(calls[5].args, { p_session_token: 'token-alice', p_id: ID });
  const wire = JSON.stringify(calls);
  assert.equal(wire.includes('p_actor_id'), false);
  assert.equal(wire.includes('"alice"'), false);
});

test('store: 토큰이 없으면 RPC 를 한 번도 부르지 않고 다시 로그인하라고 답한다', async () => {
  const { createOfficeNotesStore } = await load('electron/officeNotesStore.ts');
  let calls = 0;
  const store = createOfficeNotesStore({ rpc: async () => { calls += 1; return { data: null, error: null }; } }, noSession);
  await assert.rejects(store.list('alice'), /다시 로그인/);
  await assert.rejects(store.add('alice', ID, { title: '메모', body: '', color: 'yellow' }, 0.5, 0.5), /다시 로그인/);
  await assert.rejects(store.remove('alice', ID), /다시 로그인/);
  assert.equal(calls, 0);
});

test('store: 입력 검사는 토큰을 꺼내기 전에 끝난다(빈 메모 · 긴 글 · 모르는 색 · 틀린 id · 숫자가 아닌 자리 → RPC 0회)', async () => {
  const { createOfficeNotesStore } = await load('electron/officeNotesStore.ts');
  let calls = 0;
  const store = createOfficeNotesStore({ rpc: async () => { calls += 1; return { data: null, error: null }; } }, noSession);
  const text = new RegExp(OFFICE_NOTES_REFUSAL.text.slice(0, 12)), request = new RegExp(OFFICE_NOTES_REFUSAL.request);
  await assert.rejects(store.add('alice', ID, { title: '  ', body: '\n', color: 'yellow' }, 0.5, 0.5), text);
  await assert.rejects(store.add('alice', ID, { title: '가'.repeat(41), body: '', color: 'yellow' }, 0.5, 0.5), text);
  await assert.rejects(store.add('alice', ID, { title: '', body: '가'.repeat(301), color: 'yellow' }, 0.5, 0.5), text);
  await assert.rejects(store.add('alice', ID, { title: '메모', body: '', color: 'black' }, 0.5, 0.5), request);
  await assert.rejects(store.add('alice', 'note-1', { title: '메모', body: '', color: 'yellow' }, 0.5, 0.5), request);
  await assert.rejects(store.add('alice', ID, { title: '메모', body: '', color: 'yellow' }, '0.5', 0.5), request);
  await assert.rejects(store.add('alice', ID, null, 0.5, 0.5), request);
  await assert.rejects(store.update('alice', ID, 0, { title: '메모', body: '', color: 'yellow' }), request);
  await assert.rejects(store.update('alice', ID, '1', { title: '메모', body: '', color: 'yellow' }), request);
  await assert.rejects(store.move('alice', ID, Number.NaN, 0.5), request);
  await assert.rejects(store.setPinned('alice', '', true), request);
  await assert.rejects(store.remove('alice', undefined), request);
  assert.equal(calls, 0);
});

test('store: 서버에 표나 함수가 아직 없으면 정해 둔 글(서버 적용 전)로 답하고, 한 번 부른 뒤 다시 부르지 않는다', async () => {
  const { createOfficeNotesStore } = await load('electron/officeNotesStore.ts');
  for (const code of ['PGRST202', '42883', '42P01', 'PGRST205']) {
    let calls = 0;
    const store = createOfficeNotesStore({ rpc: async () => { calls += 1; return { data: null, error: { code, message: 'Could not find the function public.office_notes_session_list' } }; } }, sessions);
    await assert.rejects(store.list('alice'), (error: Error) => error.message === OFFICE_NOTES_NOT_READY);
    await assert.rejects(store.add('alice', ID, { title: '메모', body: '', color: 'yellow' }, 0.5, 0.5), (error: Error) => error.message === OFFICE_NOTES_NOT_READY);
    assert.equal(calls, 2, code);
  }
});

test('store: 서버의 거절은 글과 번호(충돌 PT409 · 권한 42501)를 그대로 넘기고, 모양이 틀린 답은 받지 않는다', async () => {
  const { createOfficeNotesStore } = await load('electron/officeNotesStore.ts');
  const failing = (code: string, message: string) => createOfficeNotesStore({ rpc: async () => ({ data: null, error: { code, message } }) }, sessions);
  await assert.rejects(failing('PT409', OFFICE_NOTES_REFUSAL.conflict).update('alice', ID, 1, { title: '메모', body: '', color: 'yellow' }),
    (error: Error & { code?: string }) => error.message === OFFICE_NOTES_REFUSAL.conflict && error.code === 'PT409');
  await assert.rejects(failing('42501', OFFICE_NOTES_REFUSAL.deleteOthers).remove('alice', ID),
    (error: Error & { code?: string }) => error.message === OFFICE_NOTES_REFUSAL.deleteOthers && error.code === '42501');
  const odd = createOfficeNotesStore({ rpc: async () => ({ data: { id: ID }, error: null }) }, sessions);
  await assert.rejects(odd.move('alice', ID, 0.5, 0.5), /저장 결과가 올바르지 않습니다/);
  const none = createOfficeNotesStore({ rpc: async () => ({ data: null, error: null }) }, sessions);
  assert.deepEqual(await none.list('alice'), []);
  assert.deepEqual(await none.remove('alice', ID), { ok: true, deleted: false });
});

type Handler = (_event: unknown, ...args: unknown[]) => Promise<unknown>;
async function ipcFixture(options: { origin?: () => { userId: string; epoch: number }; store?: Record<string, unknown> } = {}) {
  const { registerOfficeNotesIpc } = await load('electron/officeNotesIpc.ts');
  const handlers = new Map<string, Handler>();
  const log: string[] = [];
  let changed = 0;
  const store = {
    list: async (userId: string) => { log.push(`list:${userId}`); return [row()]; },
    add: async (userId: string, id: unknown) => { log.push(`add:${userId}:${String(id)}`); return row(); },
    update: async (userId: string, id: unknown, version: unknown) => { log.push(`update:${userId}:${String(version)}`); return row({ version: 2 }); },
    move: async (userId: string) => { log.push(`move:${userId}`); return row(); },
    setPinned: async (userId: string, _id: unknown, pinned: unknown) => { log.push(`pin:${userId}:${String(pinned)}`); return row({ pinned: true }); },
    resize: async (userId: string, _id: unknown, size: unknown) => { log.push(`resize:${userId}:${String(size)}`); return row({ size: 1.5 }); },
    remove: async (userId: string) => { log.push(`remove:${userId}`); return { ok: true, deleted: true }; },
    ...options.store,
  };
  registerOfficeNotesIpc({
    getSessionOriginOrThrow: options.origin ?? (() => ({ userId: 'alice', epoch: 7 })),
    onChanged: () => { changed += 1; },
    ipc: { handle: (channel: string, handler: Handler) => { handlers.set(channel, handler); } },
    store,
  });
  const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!(null, ...args);
  return { handlers, log, call, changed: () => changed };
}

test('IPC: 일곱 채널(v1.163.0 크기 포함) — 누구인지는 메인의 세션이 정하고, 바꾸는 일은 끝난 뒤 한 번씩 알린다(읽기는 알리지 않는다)', async () => {
  const { handlers, log, call, changed } = await ipcFixture();
  assert.deepEqual([...handlers.keys()].sort(), ['office-notes:add', 'office-notes:delete', 'office-notes:list', 'office-notes:move', 'office-notes:resize', 'office-notes:set-pinned', 'office-notes:update']);
  assert.deepEqual(await call('office-notes:list', 7), [row()]);
  assert.equal(changed(), 0);
  await call('office-notes:add', ID, { title: '메모', body: '', color: 'yellow' }, 0.5, 0.5, 7);
  await call('office-notes:update', ID, 1, { title: '메모', body: '', color: 'yellow' }, 7);
  await call('office-notes:move', ID, 0.1, 0.2, 7);
  await call('office-notes:set-pinned', ID, true, 7);
  assert.deepEqual(await call('office-notes:resize', ID, 1.5, 7), row({ size: 1.5 }));
  assert.deepEqual(await call('office-notes:delete', ID, 7), { ok: true, deleted: true });
  assert.deepEqual(log, ['list:alice', `add:alice:${ID}`, 'update:alice:1', 'move:alice', 'pin:alice:true', 'resize:alice:1.5', 'remove:alice']);
  assert.equal(changed(), 6);
  await assert.rejects(call('office-notes:resize', ID, 1.2, 6), /로그인 세션이 변경되었습니다/);
  assert.equal(log.length, 7);
});

test('store: 크기 바꾸기(v1.163.0) — 세션 토큰과 0.6~2 로 당긴 크기만 보내고, 서버에 그 함수가 없으면 게시판을 닫지 않는 글로 답한다', async () => {
  const { createOfficeNotesStore } = await load('electron/officeNotesStore.ts');
  const calls: Call[] = [];
  const store = createOfficeNotesStore({ rpc: async (name: string, args: Record<string, unknown>) => { calls.push({ name, args }); return { data: row({ size: args.p_size }), error: null }; } }, sessions);
  assert.deepEqual(await store.resize('alice', ID, 1.456), row({ size: 1.46 }));
  await store.resize('alice', ID, 9);
  await store.resize('alice', ID, 0.1);
  assert.deepEqual(calls, [
    { name: 'office_notes_session_resize', args: { p_session_token: 'token-alice', p_id: ID, p_size: 1.46 } },
    { name: 'office_notes_session_resize', args: { p_session_token: 'token-alice', p_id: ID, p_size: 2 } },
    { name: 'office_notes_session_resize', args: { p_session_token: 'token-alice', p_id: ID, p_size: 0.6 } },
  ]);
  // 입력이 틀리면 토큰을 꺼내기 전에 끝난다.
  let tried = 0;
  const blind = createOfficeNotesStore({ rpc: async () => { tried += 1; return { data: null, error: null }; } }, noSession);
  for (const size of ['1', Number.NaN, null, undefined]) await assert.rejects(blind.resize('alice', ID, size), (error: Error) => error.message === OFFICE_NOTES_REFUSAL.request);
  await assert.rejects(blind.resize('alice', 'note-1', 1), (error: Error) => error.message === OFFICE_NOTES_REFUSAL.request);
  assert.equal(tried, 0);
  // 서버 적용 전: '서버 적용 전'(게시판 전체가 닫힌다)이 아니라 크기만 안 된다고 답한다.
  for (const code of ['PGRST202', '42883']) {
    const old = createOfficeNotesStore({ rpc: async () => ({ data: null, error: { code, message: 'Could not find the function public.office_notes_session_resize' } }) }, sessions);
    await assert.rejects(old.resize('alice', ID, 1.2), (error: Error) => error.message === OFFICE_NOTES_REFUSAL.resizeLater);
  }
  const refused = createOfficeNotesStore({ rpc: async () => ({ data: null, error: { code: '22023', message: OFFICE_NOTES_REFUSAL.resizeOthers } }) }, sessions);
  await assert.rejects(refused.resize('bob', ID, 1.2), (error: Error & { code?: string }) => error.message === OFFICE_NOTES_REFUSAL.resizeOthers && error.code === '22023');
});

test('IPC: 요청의 세션 번호가 지금과 다르면 서버에 가지 않는다. 세션이 없으면 다시 로그인하라고만 답한다', async () => {
  const { log, call } = await ipcFixture();
  await assert.rejects(call('office-notes:list', 6), /로그인 세션이 변경되었습니다/);
  await assert.rejects(call('office-notes:add', ID, {}, 0.5, 0.5, undefined), /로그인 세션이 변경되었습니다/);
  await assert.rejects(call('office-notes:delete', ID, '7'), /로그인 세션이 변경되었습니다/);
  assert.deepEqual(log, []);
  const none = await ipcFixture({ origin: () => { throw new Error('(비공개 일정) 세션 없음'); } });
  await assert.rejects(none.call('office-notes:list', 7), (error: Error) => error.message === '로그인 세션이 필요합니다. 다시 로그인해 주세요.');
  assert.deepEqual(none.log, []);
});

test('IPC: 저장한 뒤 세션이 바뀌었으면 다른 창에는 알리고, 답만 버린다(정해 둔 글)', async () => {
  let epoch = 7, user = 'alice';
  const fixture = await ipcFixture({
    origin: () => ({ userId: user, epoch }),
    store: { add: async () => { epoch = 8; return row(); }, remove: async () => { user = 'bob'; return { ok: true, deleted: true }; } },
  });
  await assert.rejects(fixture.call('office-notes:add', ID, {}, 0.5, 0.5, 7), (error: Error) => error.message === OFFICE_NOTES_RESPONSE_DISCARDED);
  assert.equal(fixture.changed(), 1);
  await assert.rejects(fixture.call('office-notes:delete', ID, 8), (error: Error) => error.message === OFFICE_NOTES_RESPONSE_DISCARDED);
  assert.equal(fixture.changed(), 2);
});

test('IPC: 서버가 거절하면 알리지 않고 그 글을 그대로 넘긴다(서버 적용 전 포함)', async () => {
  const fixture = await ipcFixture({ store: {
    list: async () => { throw new Error(OFFICE_NOTES_NOT_READY); },
    update: async () => { throw Object.assign(new Error(OFFICE_NOTES_REFUSAL.conflict), { code: 'PT409' }); },
  } });
  await assert.rejects(fixture.call('office-notes:list', 7), (error: Error) => error.message === OFFICE_NOTES_NOT_READY);
  await assert.rejects(fixture.call('office-notes:update', ID, 1, {}, 7), (error: Error) => error.message === OFFICE_NOTES_REFUSAL.conflict);
  assert.equal(fixture.changed(), 0);
});
