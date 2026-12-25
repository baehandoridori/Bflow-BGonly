import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// 그림마다 남기는 재료 한 벌(<작업 폴더>/kit)과, 끝나면 저절로 저장할 폴더. 시험 폴더는 OS 임시 폴더 아래에 새로 만든다.
let nonce = 0;
async function load(entry: string) {
  const r = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false, external: ['electron'] });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}#${nonce++}`);
}
const { createBaeLocalStore } = await load('electron/bae/localStore.ts');
const { createBaeSaveFolders } = await load('electron/bae/saveFolder.ts');
const { registerBaeJobsIpc } = await load('electron/bae/baeJobsIpc.ts');

const ID = '0f6f1c2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f';
const AT = '2026-12-25T05:00:00Z';
const bytes = (fill: number, n = 8) => new Uint8Array(n).fill(fill);
const plain = (b: Uint8Array | null) => (b ? new Uint8Array(b) : null);
const plainKit = (k: { data: unknown; images: Record<string, Uint8Array> } | null) => k && { data: k.data, images: Object.fromEntries(Object.entries(k.images).map(([n, b]) => [n, plain(b)])) };
const temp = (name: string) => mkdtempSync(join(tmpdir(), name));
function fresh() { const root = join(temp('bae-kit-'), 'bae'); return { root, store: createBaeLocalStore({ root }), kitDir: join(root, 'jobs', '2026-12', ID, 'kit') }; }

test('재료 한 벌을 남기고 그대로 읽는다. 미리보기를 덮지 않는다', async () => {
  const { store } = fresh();
  await store.saveJobFile(ID, AT, 'base_1.jpg', bytes(1));
  await store.saveKit(ID, AT, { data: { v: 1, request: '골목' }, images: { 'board_paint.png': bytes(2), 'base_1.jpg': bytes(3) } });
  assert.deepEqual(plainKit(await store.loadKit(ID)), { data: { v: 1, request: '골목' }, images: { 'board_paint.png': bytes(2), 'base_1.jpg': bytes(3) } });
  assert.deepEqual(plain(await store.readJobFile(ID, 'base_1.jpg')), bytes(1));
  assert.equal(await store.loadKit('1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'), null);
});

test('그림만 적힌 채 꺼졌으면 한 벌이 없는 것이다', async () => {
  const { store, kitDir } = fresh();
  await store.saveKit(ID, AT, { data: { v: 1 }, images: { 'board_paint.png': bytes(2) } });
  rmSync(join(kitDir, 'draft.json'));
  assert.equal(await store.loadKit(ID), null);
  // 적힌 그림이 하나라도 없으면 반쪽짜리 재료로 다시 그리지 않는다
  await store.saveKit(ID, AT, { data: { v: 1 }, images: { 'board_paint.png': bytes(2) } });
  rmSync(join(kitDir, 'board_paint.png'));
  assert.equal(await store.loadKit(ID), null);
});

test('다시 남기다 꺼져도 앞의 글과 새 그림이 섞이지 않는다', async () => {
  const { store, kitDir } = fresh();
  await store.saveKit(ID, AT, { data: { n: 1 }, images: { 'ref_1.jpg': bytes(1) } });
  // 그림 이름 자리에 폴더가 있어 둘째 저장이 그림에서 멈춘다
  mkdirSync(join(kitDir, 'ref_2.jpg'));
  await assert.rejects(store.saveKit(ID, AT, { data: { n: 2 }, images: { 'ref_1.jpg': bytes(9), 'ref_2.jpg': bytes(9) } }));
  assert.equal(await store.loadKit(ID), null);
});

test('초안에 없는 이름은 거절한다', async () => {
  const { store, root } = fresh();
  await assert.rejects(store.saveKit(ID, AT, { data: {}, images: { '../x.png': bytes(1) } }), { name: 'BaeLocalPathError' });
  assert.equal(existsSync(root), false, '아무것도 적지 않는다');
});

test('보관함 크기에 재료 한 벌도 든다', async () => {
  const { store, kitDir } = fresh();
  await store.saveJobFile(ID, AT, 'result.png', bytes(1, 1000));
  const before = await store.usageBytes();
  await store.saveKit(ID, AT, { data: {}, images: { 'board_paint.png': bytes(2, 500) } });
  const kit = readdirSync(kitDir).reduce((s, n) => s + statSync(join(kitDir, n)).size, 0);
  assert.ok(kit > 500);
  assert.equal(await store.usageBytes(), before + kit);
  assert.equal((await store.listLocalJobs())[0].bytes, before + kit);
});

test('다른 계정의 한 벌은 주지 않는다', async () => {
  const { store } = fresh(); const handlers = new Map<string, (...a: unknown[]) => Promise<any>>();
  let who = { userId: 'u1', epoch: 3 };
  registerBaeJobsIpc({ ipc: { handle: (c: string, h: any) => handlers.set(c, h) }, getSessionOriginOrThrow: () => who, canUse: async () => true,
    jobs: {}, local: store, folders: {}, flushOutbox() {}, saveAs: async () => null });
  const call = (channel: string, ...a: unknown[]) => handlers.get(channel)!(null, ...a);
  assert.equal(await call('bae:kit-save', ID, AT, { data: { request: '골목' }, images: { 'board_paint.png': bytes(2), junk: 'not bytes' } }, 3), true);
  assert.deepEqual(plainKit(await call('bae:kit-load', ID, 3)), { data: { request: '골목' }, images: { 'board_paint.png': bytes(2) } });
  await assert.rejects(call('bae:kit-save', 'nope', AT, { data: {}, images: {} }, 3), /작업 번호/);
  await assert.rejects(call('bae:kit-save', ID, 'nope', { data: {}, images: {} }, 3), /작업 시각/);
  who = { userId: 'u2', epoch: 4 };
  assert.equal(await call('bae:kit-load', ID, 4), null);
  await assert.rejects(call('bae:kit-load', ID, 3), /세션이 바뀌었어요/);
});

function folders(picked: string | null) {
  const file = join(temp('bae-folders-'), 'save-folders.json');
  let next = picked;
  return { file, set: (p: string | null) => { next = p; }, f: createBaeSaveFolders({ file, pick: async () => next }) };
}

test('같은 이름이면 번호를 붙이고, 폴더 이름만 돌려준다', async () => {
  const dir = join(temp('bae-pick-'), '배경'); mkdirSync(dir);
  const { f, file, set } = folders(dir);
  assert.equal(await f.get('u1'), null);
  assert.equal(await f.pick('u1'), '배경'); assert.equal(await f.get('u1'), '배경'); assert.equal(await f.get('u2'), null);
  assert.deepEqual([await f.save('u1', 'BAE경_골목.png', bytes(1)), await f.save('u1', 'BAE경_골목.png', bytes(2)), await f.save('u1', 'BAE경_골목.png', bytes(3))],
    ['BAE경_골목.png', 'BAE경_골목 (2).png', 'BAE경_골목 (3).png']);
  assert.deepEqual(new Uint8Array(readFileSync(join(dir, 'BAE경_골목.png'))), bytes(1));
  assert.deepEqual(new Uint8Array(readFileSync(join(dir, 'BAE경_골목 (3).png'))), bytes(3));
  // 고르다 그만두면 앞서 고른 폴더가 남고, 앱을 다시 켜도 기억한다
  set(null);
  assert.equal(await f.pick('u1'), null); assert.equal(await f.get('u1'), '배경');
  assert.equal(await createBaeSaveFolders({ file, pick: async () => null }).get('u1'), '배경');
});

test('폴더가 없어졌거나 고른 적이 없으면 알려 준다', async () => {
  const dir = join(temp('bae-pick-'), '배경'); mkdirSync(dir);
  const { f } = folders(dir);
  const lost = /저장할 폴더를 찾지 못했어요. 폴더를 다시 골라 주세요./;
  await assert.rejects(f.save('u1', 'a.png', bytes(1)), lost);
  await f.pick('u1'); rmSync(dir, { recursive: true });
  await assert.rejects(f.save('u1', 'a.png', bytes(1)), lost);
});

test('기억한 폴더 파일이 깨졌어도 다시 고를 수 있다', async () => {
  const dir = join(temp('bae-pick-'), '배경'); mkdirSync(dir);
  const { f, file } = folders(dir);
  writeFileSync(file, '{"v":1,"folders":');
  assert.equal(await f.get('u1'), null);
  assert.equal(await f.pick('u1'), '배경'); assert.equal(await f.get('u1'), '배경');
});

test('저절로 저장: 그 작업의 지금 그림을 고른 폴더에, 이름은 저장 창과 같은 규칙으로', async () => {
  const { store } = fresh(); const handlers = new Map<string, (...a: unknown[]) => Promise<any>>();
  const dir = join(temp('bae-pick-'), '배경'); mkdirSync(dir);
  const { f } = folders(dir);
  registerBaeJobsIpc({ ipc: { handle: (c: string, h: any) => handlers.set(c, h) }, getSessionOriginOrThrow: () => ({ userId: 'u1', epoch: 3 }), canUse: async () => true,
    jobs: {}, local: store, folders: f, flushOutbox() {}, saveAs: async () => null });
  const call = (channel: string, ...a: unknown[]) => handlers.get(channel)!(null, ...a);
  assert.equal(await call('bae:save-folder', 'get', 3), null);
  assert.equal(await call('bae:save-folder', 'pick', 3), '배경');
  await assert.rejects(call('bae:save-folder', 'open', 3), /올바르지 않아요/);
  await assert.rejects(call('bae:save-auto', ID, 'BAE경_골목.png', 3), /원본이 없어요/);
  await store.saveJobFile(ID, AT, 'result.png', bytes(7));
  assert.equal(await call('bae:save-auto', ID, 'BAE경_골목.png', 3), 'BAE경_골목.png');
  assert.equal(await call('bae:save-auto', ID, '..\\밖.png', 3), 'BAE경.png');
  assert.deepEqual(readdirSync(dir).sort(), ['BAE경.png', 'BAE경_골목.png']);
  assert.deepEqual(new Uint8Array(readFileSync(join(dir, 'BAE경_골목.png'))), bytes(7));
});
