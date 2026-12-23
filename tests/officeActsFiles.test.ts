/** 액팅의 이 PC 파일(electron/officeActsFiles.ts)과 미리보기의 흉내: 계정마다 · 조각마다 한 파일, 지우면 한 벌 남김, 남의 세션은 거절. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readPreviewOfficeActs, writePreviewOfficeActs } from '../src/mocks/officePreviewStore.ts';

const bundle = await build({ entryPoints: ['electron/officeActsFiles.ts'], bundle: true, format: 'esm', platform: 'node', write: false });
const { createOfficeActsFiles, registerOfficeActsFilesIpc } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`) as typeof import('../electron/officeActsFiles.ts');

const inFolder = async (run: (folder: string) => Promise<void>) => {
  const folder = mkdtempSync(join(tmpdir(), 'office-acts-'));
  try { await run(folder); } finally { rmSync(folder, { recursive: true, force: true }); }
};

test('조각마다 한 파일이고, 비슷한 이름의 계정과 섞이지 않는다', () => inFolder(async (folder) => {
  const store = createOfficeActsFiles(folder);
  assert.deepEqual(await store.all('kim'), {});
  await store.put('kim', 'o-first', '{"a":1}');
  await store.put('kim', 'look', '{"b":2}');
  await store.put('kim.x', 'o-first', '{"c":3}');
  await store.put('KIM', 'o-first', '{"d":4}');
  writeFileSync(join(folder, 'office-acts.kim.note.json'), '{}');
  writeFileSync(join(folder, 'office-acts.kim.o-first.json.tmp'), '{"반쯤');
  assert.deepEqual(await store.all('kim'), { look: '{"b":2}', 'o-first': '{"a":1}' });
  assert.deepEqual(await store.all('KIM'), { 'o-first': '{"d":4}' });
  assert.deepEqual(await store.all('kim.x'), { 'o-first': '{"c":3}' });
}));

test('지우면 한 벌을 옆에 남기고 다섯 개까지만 둔다. 없는 것을 지워도 탈이 없다', () => inFolder(async (folder) => {
  const store = createOfficeActsFiles(folder, fs, () => 1000);
  await store.put('kim', 'o-none', null);
  for (let i = 1; i <= 7; i++) { await store.put('kim', `o-a${i}`, `{"n":${i}}`); await store.put('kim', `o-a${i}`, null); }
  assert.deepEqual(await store.all('kim'), {});
  const kept = readdirSync(folder).sort();
  assert.equal(kept.length, 5);
  assert.ok(kept.every((name) => name.includes('.json.kept-')));
  assert.equal(readFileSync(join(folder, kept.at(-1)!), 'utf8'), '{"n":7}');
}));

test('읽지 못하는 파일이 있으면 빈 것으로 알리지 않고, 쓰다 실패해도 앞의 글이 남는다', () => inFolder(async (folder) => {
  await createOfficeActsFiles(folder).put('kim', 'look', '{"a":1}');
  const locked = async () => { throw Object.assign(new Error('잠김'), { code: 'EBUSY' }); };
  await assert.rejects(createOfficeActsFiles(folder, { ...fs, readFile: locked } as never).all('kim'));
  await assert.rejects(createOfficeActsFiles(folder, { ...fs, rename: locked } as never).put('kim', 'look', '{"a":2}'));
  assert.deepEqual(await createOfficeActsFiles(folder).all('kim'), { look: '{"a":1}' });
}));

test('채널: 세션이 정한 계정에만 쓰고, 모양이 틀린 조각은 거절한다', () => inFolder(async (folder) => {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>();
  let origin = { userId: 'kim', epoch: 3 };
  registerOfficeActsFilesIpc({ ipc: { handle: (name, handler) => { handlers.set(name, handler); } }, getSessionOriginOrThrow: () => origin, store: createOfficeActsFiles(folder) });
  const call = (name: string, ...args: unknown[]) => handlers.get(name)!({}, ...args);
  await call('office-acts:put', 'o-a', '{"n":1}', 'kim', 3);
  assert.deepEqual(await call('office-acts:all', 'kim', 3), { 'o-a': '{"n":1}' });
  await assert.rejects(call('office-acts:put', '../o-a', '{}', 'kim', 3));
  await assert.rejects(call('office-acts:put', 'o-a', 'x', 'kim', 3));
  origin = { userId: 'lee', epoch: 4 };
  await assert.rejects(call('office-acts:put', 'o-a', '{"n":2}', 'kim', 3));
  await assert.rejects(call('office-acts:all', 'kim', 4));
  assert.deepEqual(await call('office-acts:all', 'lee', 4), {});
}));

test('미리보기의 흉내도 같은 규칙이다', () => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); }, key: (i: number) => [...values.keys()][i] ?? null, get length() { return values.size; } };
  writePreviewOfficeActs(storage, 'kim', 'o-a', '{"n":1}');
  writePreviewOfficeActs(storage, 'kim:x', 'look', '{"n":2}');
  assert.deepEqual(readPreviewOfficeActs(storage, 'kim'), { 'o-a': '{"n":1}' });
  assert.throws(() => writePreviewOfficeActs(storage, 'kim', 'nope', '{}'));
  writePreviewOfficeActs(storage, 'kim', 'o-a', null);
  assert.deepEqual(readPreviewOfficeActs(storage, 'kim'), {});
});
