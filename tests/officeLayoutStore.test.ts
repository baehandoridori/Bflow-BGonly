import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, readdirSync, readFileSync, renameSync, writeFileSync, mkdirSync } from 'node:fs';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, OFFICE_SAVED_LAYOUT, OFFICE_SAVED_LAYOUT_REFUSAL, officeLayoutFileName, officeSavedLayoutProblem,
  parseOfficeSavedLayout,
} from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeSavedLayout } from '../src/shared/officeLayout.ts';
import { officeArtFileName } from '../src/shared/officeArt.ts';
import { OFFICE_DECO_NOTES, loadOfficeDeco, officeDecoToSaved, saveOfficeDeco } from '../src/features/office/officeDecoFile.ts';
import { OFFICE_PREVIEW_KEY, readPreviewOfficeLayout, writePreviewOfficeLayout } from '../src/mocks/officePreviewStore.ts';
import { OFFICE_RELEASED_LAYOUT } from './helpers/officeReleased.ts';

// The office layout this PC keeps (phase 1): the checks and the file name of the shared module; the store of main in a
// temporary folder (never the app's own folder), on the real file functions wrapped so that each call is written down and can
// be made to fail as a file held for a moment by antivirus software does; its two channels with a stand-in session; what main
// waits for as it quits; the mirror the preview keeps; and the way the screen reads and writes through them.
// Main's module names its own modules without an extension, as its build does: it is bundled here first, and nothing of the
// app is started. The shape follows tests/backgroundKeptEdits.test.ts.

let nonce = 0;
async function load(entry: string) {
  const result = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}#${nonce++}`);
}

const saved = (patch: Partial<OfficeSavedLayout> = {}): OfficeSavedLayout => ({ version: 1, layout: DEFAULT_OFFICE_LAYOUT, mySeat: DEFAULT_OFFICE_MY_SEAT, ...patch });
const withProps = (props: OfficeLayout['props']): OfficeLayout => ({ ...DEFAULT_OFFICE_LAYOUT, props });
const one = saved({ layout: withProps([{ id: 'p-1', kind: 'desk', x: 4, z: 4, rot: 0 }]), mySeat: null });
const two = saved({ layout: withProps([{ id: 'p-1', kind: 'sofa', x: 6, z: 2, rot: 1, tint: '#55597a' }]), mySeat: null });
/** The error of a file another program holds for a moment: a code, and nothing else to speak of. */
const locked = (code: string) => Object.assign(new Error(code), { code });

type FileStep = 'readFile' | 'open' | 'rename' | 'mkdir' | 'writeFile' | 'sync' | 'close';
type Fail = Partial<Record<FileStep, (count: number) => unknown>>;
/** The four file functions the store takes, each call written down in `log` before it is made; `fail` makes a call fail, or wait. */
function wrapped(log: unknown[][], fail: Fail = {}) {
  const counts = new Map<FileStep, number>();
  async function call(name: FileStep, args: unknown[]) {
    log.push([name, ...args]);
    const count = (counts.get(name) ?? 0) + 1;
    counts.set(name, count);
    const answer = fail[name]?.(count);
    if (answer instanceof Error) throw answer;
    await answer;
  }
  return {
    readFile: async (file: string, encoding: 'utf8') => { await call('readFile', [file, encoding]); return fs.readFile(file, encoding); },
    open: async (file: string, flags: string) => {
      await call('open', [file, flags]);
      const handle = await fs.open(file, flags);
      return {
        writeFile: async (text: string, encoding: 'utf8') => { await call('writeFile', [text, encoding]); return handle.writeFile(text, encoding); },
        sync: async () => { await call('sync', []); return handle.sync(); },
        close: async () => { await call('close', []); return handle.close(); },
      };
    },
    rename: async (from: string, to: string) => { await call('rename', [from, to]); return fs.rename(from, to); },
    mkdir: async (folder: string, options: { recursive: true }) => { await call('mkdir', [folder, options]); return fs.mkdir(folder, options); },
  };
}
const named = (log: unknown[][]) => log.map(([name]) => name);
/** Beside each file main keeps the last line this version wrote (OL-8); what it sets aside carries a time. */
const KEEP_LAST = '.last-v1156', KEEP_ASIDE = '.kept-';
const lastOf = (name: string) => `${name}${KEEP_LAST}`;

test('OL-1: the shared module — the shape of the file, what may be written, and one file per account', () => {
  assert.deepEqual(OFFICE_SAVED_LAYOUT, { version: 1, maxChars: 200_000 });
  // the layout (room colours in it) and my seat, nothing else; what is read is a copy with the known keys only
  const parsed = parseOfficeSavedLayout({ ...saved(), token: 'x', layout: { ...DEFAULT_OFFICE_LAYOUT, extra: 1 } });
  assert.deepEqual(parsed, saved());
  assert.notEqual(parsed!.layout, DEFAULT_OFFICE_LAYOUT);
  assert.deepEqual(Object.keys(parsed!), ['version', 'layout', 'mySeat']);
  assert.equal(officeSavedLayoutProblem(saved()), null);
  assert.equal(officeSavedLayoutProblem(saved({ mySeat: null })), null);
  // a furniture kind this version does not know is still a file of the right shape (the screen skips the piece)
  assert.equal(officeSavedLayoutProblem(saved({ layout: withProps([{ id: 'p-1', kind: 'hammock', x: 1, z: 1, rot: 0 }]) })), null);
  // another version, no layout, a layout of the wrong shape, a seat that is no id: each is refused for its shape
  const wrong: unknown[] = [
    null, undefined, 'x', [], {},
    { ...saved(), version: 2 },
    { ...saved(), version: '1' },
    { version: 1, mySeat: null },
    { ...saved(), layout: null },
    { ...saved(), layout: { ...DEFAULT_OFFICE_LAYOUT, version: 2 } },
    { ...saved(), layout: { ...DEFAULT_OFFICE_LAYOUT, rooms: [] } },
    { ...saved(), layout: { ...DEFAULT_OFFICE_LAYOUT, rooms: [{ ...DEFAULT_OFFICE_LAYOUT.rooms[0], floor: 'red' }] } },
    { ...saved(), layout: withProps([{ id: 'p-1', kind: 'desk', x: 4, z: 4, rot: 5 as never }]) },
    { ...saved(), layout: withProps([{ id: 'p-1', kind: 'desk', x: 4, z: 4, rot: 0 }, { id: 'p-1', kind: 'chair', x: 6, z: 4, rot: 0 }]) },
    { ...saved(), layout: withProps([{ id: 'p-1', kind: 'desk', x: 4, z: 4, rot: 0, tint: '#FFF' }]) },
    { version: 1, layout: DEFAULT_OFFICE_LAYOUT },
    { ...saved(), mySeat: 17 },
    { ...saved(), mySeat: '' },
    { ...saved(), mySeat: 'x'.repeat(49) },
  ];
  for (const value of wrong) {
    assert.equal(parseOfficeSavedLayout(value), null, JSON.stringify(value)?.slice(0, 120));
    assert.equal(officeSavedLayoutProblem(value), OFFICE_SAVED_LAYOUT_REFUSAL.shape, JSON.stringify(value)?.slice(0, 120));
  }
  // too big: only a layout with every slot filled with its longest value gets there; a thousand ordinary pieces do not
  const many = (id: (n: number) => string, kind: string, x: number) => withProps(Array.from({ length: 1024 }, (_, n) => ({ id: id(n), kind, x, z: 1, rot: 0 as const, tint: '#55597a' })));
  const ordinary = saved({ layout: many((n) => `p-${n + 1}`, 'desk', 4.5), mySeat: null });
  assert.ok(JSON.stringify(ordinary).length < 100_000);
  assert.equal(officeSavedLayoutProblem(ordinary), null);
  const rooms = Array.from({ length: 64 }, (_, n) => ({ ...DEFAULT_OFFICE_LAYOUT.rooms[0], id: `room-${n}`, rects: Array.from({ length: 32 }, () => ({ x: 0, z: 0, w: 64, d: 64 })) }));
  const stuffed = saved({ layout: { ...many((n) => String(n).padStart(48, 'x'), 'k'.repeat(48), 1.2345678901234567), rooms }, mySeat: null });
  assert.ok(parseOfficeSavedLayout(stuffed), 'its shape is fine');
  assert.ok(JSON.stringify(stuffed).length > OFFICE_SAVED_LAYOUT.maxChars);
  assert.equal(officeSavedLayoutProblem(stuffed), OFFICE_SAVED_LAYOUT_REFUSAL.size);
  // one file per account: an id of lower-case letters, digits, - and _ as it is; any other in the hex of its UTF-8 bytes,
  // so no id reaches out of the folder, and two ids that differ only in case never share a file
  for (const id of ['fcc4b438-2696-4e88-a03f-d6f34e73e08f', '1']) assert.equal(officeLayoutFileName(id), `office-layout.${id}.json`);
  assert.equal(officeLayoutFileName('a.b'), 'office-layout.=612e62.json');
  assert.equal(officeLayoutFileName('../x'), 'office-layout.=2e2e2f78.json');
  assert.equal(officeLayoutFileName('A'), 'office-layout.=41.json');
  assert.equal(officeLayoutFileName('a'), 'office-layout.a.json');
  assert.equal(officeLayoutFileName('가'), 'office-layout.=eab080.json');
});

test('OL-2a: the store keeps one line of JSON per account, written whole, in the order the writes were sent', async () => {
  const { createOfficeLayoutStore } = await load('electron/officeLayoutStore.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const store = createOfficeLayoutStore(folder), fileOf = (userId: string) => join(folder, officeLayoutFileName(userId));
    // nothing saved yet: null (the screen starts from the layout in the code), and no file appears by reading
    assert.equal(await store.get('1'), null);
    assert.deepEqual(readdirSync(folder), []);
    await store.put('1', one);
    assert.deepEqual(await store.get('1'), one);
    // two accounts, two files, and neither sees the other's
    await store.put('2', two);
    assert.deepEqual(readdirSync(folder).sort(), ['1', '2'].flatMap((id) => [officeLayoutFileName(id), lastOf(officeLayoutFileName(id))]).sort());
    assert.deepEqual(await store.get('1'), one);
    assert.deepEqual(await store.get('2'), two);
    // one line with no indent, the known keys only
    await store.put('1', { ...one, token: 'x', layout: { ...one.layout, extra: [1, 2, 3] } });
    const text = readFileSync(fileOf('1'), 'utf8');
    assert.ok(!text.includes('\n'), text.slice(0, 80));
    assert.equal(text, JSON.stringify(one));
    // writes sent with no wait between them land in the order sent: the last one stays
    await Promise.all([store.put('1', two), store.put('1', one), store.put('1', two)]);
    assert.deepEqual(await store.get('1'), two);
    await Promise.all([store.put('1', two), store.put('1', one)]);
    assert.deepEqual(await store.get('1'), one);
    assert.deepEqual(readdirSync(folder).filter((name) => name.endsWith('.tmp')), []);
    // how a write goes: to a temporary name, down to the disk, closed, and only then given the file's name
    const log: unknown[][] = [], watched = createOfficeLayoutStore(folder, wrapped(log));
    await watched.put('1', two);
    assert.deepEqual(log, [
      ['mkdir', folder, { recursive: true }],
      ['open', `${fileOf('1')}.tmp`, 'w'],
      ['writeFile', JSON.stringify(two), 'utf8'],
      ['sync'],
      ['close'],
      ['rename', `${fileOf('1')}.tmp`, fileOf('1')],
    ]);
    // what may not be written is refused before any file is touched, and the file stays as it was
    const quiet: unknown[][] = [], refusing = createOfficeLayoutStore(folder, wrapped(quiet));
    await assert.rejects(refusing.put('1', { ...one, version: 2 }), /모양/);
    await assert.rejects(refusing.put('1', null), /모양/);
    await assert.rejects(refusing.put('1', { ...one, layout: withProps(Array.from({ length: 1025 }, (_, n) => ({ id: `p-${n}`, kind: 'desk', x: 1, z: 1, rot: 0 as const }))) }), /모양/);
    assert.deepEqual(quiet, []);
    assert.deepEqual(await store.get('1'), two);
    // a folder that is not there yet is made
    const deep = createOfficeLayoutStore(join(folder, 'not', 'yet'));
    await deep.put('1', one);
    assert.deepEqual(await deep.get('1'), one);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('OL-2b: a file of the wrong shape is put aside and the first layout is used; a file that cannot be read is left alone', async () => {
  const { createOfficeLayoutStore } = await load('electron/officeLayoutStore.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const file = join(folder, officeLayoutFileName('1'));
    const store = createOfficeLayoutStore(folder, fs, () => 1700000000000);
    // broken text, another version, a layout of the wrong shape: each is moved aside under a name of its own, and reads as nothing
    const bad = ['{"version":1,"layout":', JSON.stringify({ ...one, version: 2 }), JSON.stringify({ ...one, layout: { ...one.layout, rooms: [] } }), '[]', ''];
    for (const [index, text] of bad.entries()) {
      writeFileSync(file, text);
      assert.equal(await store.get('1'), null, text.slice(0, 40));
      assert.deepEqual(readdirSync(folder).sort(), Array.from({ length: index + 1 }, (_, n) => `${officeLayoutFileName('1')}.broken-1700000000000-${n + 1}`));
      assert.equal(readFileSync(`${file}.broken-1700000000000-${index + 1}`, 'utf8'), text, 'kept as it was');
    }
    // and the next save starts a new file
    await store.put('1', one);
    assert.deepEqual(await store.get('1'), one);
    // an unknown furniture kind is not a wrong shape: the file is kept and handed out as it is
    const future = saved({ layout: withProps([{ id: 'p-1', kind: 'hammock', x: 1, z: 1, rot: 0 }, { id: 'p-2', kind: 'desk', x: 4, z: 4, rot: 0 }]), mySeat: null });
    await store.put('1', future);
    assert.deepEqual(await store.get('1'), future);
    assert.equal(readdirSync(folder).filter((name) => name.includes('.broken-')).length, bad.length);
    // a file held for a moment (antivirus) is waited for: the third try reads it
    for (const code of ['EBUSY', 'EPERM', 'EACCES']) {
      const log: unknown[][] = [], held = createOfficeLayoutStore(folder, wrapped(log, { readFile: (count) => (count < 3 ? locked(code) : undefined) }));
      assert.deepEqual(await held.get('1'), future, code);
      assert.deepEqual(named(log), ['readFile', 'readFile', 'readFile']);
    }
    // held for good: the read fails — it is not taken for 'no file', and nothing is moved or written
    {
      const log: unknown[][] = [], held = createOfficeLayoutStore(folder, wrapped(log, { readFile: () => locked('EBUSY') }));
      await assert.rejects(held.get('1'), /EBUSY/);
      assert.deepEqual(named(log), ['readFile', 'readFile', 'readFile']);
      assert.equal(readFileSync(file, 'utf8'), JSON.stringify(future));
    }
    // a failure does not stop what comes after it in the line
    {
      const held = createOfficeLayoutStore(folder, wrapped([], { readFile: (count) => (count <= 3 ? locked('EBUSY') : undefined) }));
      const first = held.get('1'), second = held.get('1');
      await assert.rejects(first, /EBUSY/);
      assert.deepEqual(await second, future);
    }
    // a folder where the file should be: also a failure, not 'no file'
    mkdirSync(join(folder, officeLayoutFileName('3')));
    await assert.rejects(store.get('3'));
    // a write whose sync fails: the handle is closed, nothing takes the file's place, and the put is refused
    {
      const log: unknown[][] = [], failing = createOfficeLayoutStore(folder, wrapped(log, { sync: () => new Error('the disk did not answer') }));
      await assert.rejects(failing.put('1', one), /the disk did not answer/);
      assert.deepEqual(named(log), ['mkdir', 'open', 'writeFile', 'sync', 'close']);
      assert.equal(readFileSync(file, 'utf8'), JSON.stringify(future));
    }
    // a rename held for a moment is tried again
    {
      const log: unknown[][] = [], held = createOfficeLayoutStore(folder, wrapped(log, { rename: (count) => (count === 1 ? locked('EPERM') : undefined) }));
      await held.put('1', one);
      assert.deepEqual(named(log).filter((name) => name === 'rename').length, 2);
      assert.equal(readFileSync(file, 'utf8'), JSON.stringify(one));
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('OL-3: the two channels — the epoch of the page, the account of the main session, and an answer whose session changed is dropped', async () => {
  const { createOfficeLayoutStore, registerOfficeLayoutIpc } = await load('electron/officeLayoutStore.ts');
  type Handler = (_event: unknown, ...args: unknown[]) => Promise<unknown>;
  function channels(store: unknown, session: { origin: { userId: string; epoch: number } | null }) {
    const handlers = new Map<string, Handler>();
    registerOfficeLayoutIpc({
      ipc: { handle: (name: string, handler: Handler) => { handlers.set(name, handler); } },
      getSessionOriginOrThrow: () => { if (!session.origin) throw new Error('로그인이 필요합니다'); return session.origin; },
      store,
    });
    return { names: [...handlers.keys()], get: handlers.get('office-layout:get')!, put: handlers.get('office-layout:put')! };
  }
  const asked: unknown[][] = [];
  const counting = { get: async (...args: unknown[]) => { asked.push(['get', ...args]); return null; }, put: async (...args: unknown[]) => { asked.push(['put', ...args]); }, flush: async () => {} };
  const page = channels(counting, { origin: { userId: '1', epoch: 3 } });
  assert.deepEqual(page.names, ['office-layout:get', 'office-layout:put']);
  // a page of another session, or one that sends none: refused, and the store is never asked
  for (const epoch of [2, 4, '3', undefined, null, 3.5]) {
    await assert.rejects(page.get(undefined, epoch), /세션/);
    await assert.rejects(page.put(undefined, one, epoch), /세션/);
  }
  // nobody logged in: refused
  const nobody = channels(counting, { origin: null });
  await assert.rejects(nobody.get(undefined, 3), /로그인/);
  await assert.rejects(nobody.put(undefined, one, 3), /로그인/);
  assert.deepEqual(asked, []);
  // the account is the session's: the page names none (it cannot), and another login reads its own file
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const session = { origin: { userId: '1', epoch: 1 } }, real = channels(createOfficeLayoutStore(folder), session);
    await real.put(undefined, one, 1);
    assert.deepEqual(await real.get(undefined, 1), one);
    session.origin = { userId: '2', epoch: 2 };
    assert.equal(await real.get(undefined, 2), null);
    assert.deepEqual(readdirSync(folder).sort(), [officeLayoutFileName('1'), lastOf(officeLayoutFileName('1'))]);
    // what the page sends is checked by main too
    await assert.rejects(real.put(undefined, { ...one, version: 9 }, 2), /모양/);
    assert.deepEqual(readdirSync(folder).sort(), [officeLayoutFileName('1'), lastOf(officeLayoutFileName('1'))]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  // the session changes while the file is read (the same account logs in again, or another one does): that answer is dropped
  for (const next of [{ userId: '1', epoch: 4 }, { userId: '2', epoch: 4 }]) {
    let answer: (value: unknown) => void = () => {};
    const session = { origin: { userId: '1', epoch: 3 } };
    const slow = channels({ ...counting, get: () => new Promise((done) => { answer = done; }) }, session);
    const reading = slow.get(undefined, 3);
    session.origin = next;
    answer(one);
    await assert.rejects(reading, /사무실 배치 응답/);
  }
  // two saves sent one after the other reach the store in that order, before either is waited for
  const order: unknown[][] = [];
  const putting = channels({ ...counting, put: async (...args: unknown[]) => { order.push(args); } }, { origin: { userId: '1', epoch: 3 } });
  const first = putting.put(undefined, one, 3), second = putting.put(undefined, two, 3);
  assert.deepEqual(order, [['1', one], ['1', two]]);
  await Promise.all([first, second]);
});

test('OL-4: before quitting — what main still writes is waited for, two seconds at most', async () => {
  const { createOfficeLayoutStore } = await load('electron/officeLayoutStore.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const file = join(folder, officeLayoutFileName('1'));
    // a slow disk: the write sent just before quitting is on the disk once flush returns
    {
      const store = createOfficeLayoutStore(folder, wrapped([], { rename: () => new Promise((done) => setTimeout(done, 50)) }));
      const sent = store.put('1', one);
      await store.flush();
      assert.equal(readFileSync(file, 'utf8'), JSON.stringify(one));
      assert.deepEqual(readdirSync(folder).filter((name) => name.endsWith('.tmp')), []);
      await sent;
    }
    // nothing pending: returns at once; a failed write does not make it throw
    {
      const store = createOfficeLayoutStore(folder, wrapped([], { sync: () => new Error('the disk did not answer') }));
      await store.flush();
      const sent = store.put('1', two);
      await assert.doesNotReject(store.flush());
      await assert.rejects(sent);
    }
    // a rename that never ends: main still exits once maxMs is over (two seconds in the app, 100 ms here)
    {
      const store = createOfficeLayoutStore(folder, wrapped([], { rename: () => new Promise(() => {}) }));
      void store.put('1', two);
      const started = Date.now();
      let guard: ReturnType<typeof setTimeout> | undefined;
      const outcome = await Promise.race([store.flush(100).then(() => 'returned'), new Promise((done) => { guard = setTimeout(() => done('still waiting'), 1000); })]);
      clearTimeout(guard);
      const took = Date.now() - started;
      assert.equal(outcome, 'returned');
      assert.ok(took >= 95 && took < 1000, `returned after ${took} ms`);
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  // main: one store in the app's data folder, its channels behind the session, and the flush as the last step before the update is applied
  const main = readFileSync(new URL('../electron/main.ts', import.meta.url), 'utf8');
  assert.match(main, /const officeLayouts = createOfficeLayoutStore\(getDataPath\(\)\);\r?\nregisterOfficeLayoutIpc\(\{ ipc: ipcMain, getSessionOriginOrThrow, store: officeLayouts \}\);/);
  assert.match(main, /await finishKeptEditsBeforeExit\([^\n]*\r?\n[^\n]*\r?\n\s*await Promise\.all\(\[officeLayouts\.flush\(\), officeArts\.flush\(\)\]\);/);
  // the page reaches them only through the preload, with the epoch it was opened under and no account of its own
  const preload = readFileSync(new URL('../electron/preload.ts', import.meta.url), 'utf8');
  assert.match(preload, /officeLayoutGet: \(\) => ipcRenderer\.invoke\('office-layout:get', canonicalSessionEpoch\)/);
  assert.match(preload, /officeLayoutPut: \(saved: unknown\) => ipcRenderer\.invoke\('office-layout:put', saved, canonicalSessionEpoch\)/);
  const types = readFileSync(new URL('../src/types/index.ts', import.meta.url), 'utf8');
  assert.match(types, /officeLayoutGet: \(\) => Promise<import\('\.\.\/shared\/officeLayout'\)\.OfficeSavedLayout \| null>;/);
  assert.match(types, /officeLayoutPut: \(saved: import\('\.\.\/shared\/officeLayout'\)\.OfficeSavedLayout\) => Promise<void>;/);
  // the layout stays on this PC: main's store knows no server, and the screen saves through the bridge alone
  const storeSource = readFileSync(new URL('../electron/officeLayoutStore.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(storeSource, /supabase|fetch\(|https?:/i);
  const view = readFileSync(new URL('../src/features/office/OfficeView.tsx', import.meta.url), 'utf8');
  assert.match(view, /loadOfficeDeco\(bridge\)/);
  assert.match(view, /saveOfficeDeco\(bridge, deco\)/);
  assert.doesNotMatch(view, /localStorage|supabase/i);
});

test('OL-5: the mirror of the preview — the login, one value per account, the same checks, and a value of the wrong shape put aside', async () => {
  // the two functions on a stand-in storage
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
  assert.equal(readPreviewOfficeLayout(storage, '1'), null);
  assert.equal(values.size, 0);
  writePreviewOfficeLayout(storage, '1', { ...one, token: 'x' });
  assert.equal(values.get(`${OFFICE_PREVIEW_KEY}1`), JSON.stringify(one), 'the same line main writes');
  assert.deepEqual(readPreviewOfficeLayout(storage, '1'), one);
  assert.equal(readPreviewOfficeLayout(storage, '2'), null);
  assert.throws(() => writePreviewOfficeLayout(storage, '1', { ...one, version: 2 }), /모양/);
  assert.equal(values.get(`${OFFICE_PREVIEW_KEY}1`), JSON.stringify(one));
  values.set(`${OFFICE_PREVIEW_KEY}1`, '{"version":1,');
  assert.equal(readPreviewOfficeLayout(storage, '1'), null);
  assert.deepEqual([...values.keys()], [`${OFFICE_PREVIEW_KEY}1.broken`]);
  values.clear();

  // through the preview's own bridge
  const bundle = await build({ entryPoints: ['src/mocks/devElectronAPI.ts'], bundle: true, format: 'cjs', platform: 'browser', target: 'es2022', write: false });
  type Api = {
    officeLayoutGet(): Promise<unknown>;
    officeLayoutPut(saved: unknown): Promise<void>;
    loginCanonicalSession(input: { name: string; password: string; rememberMe: boolean }): Promise<unknown>;
  };
  const window = { electronAPI: undefined as Api | undefined, location: { protocol: 'http:' }, localStorage: storage };
  const document = { documentElement: { dataset: {} }, createElement: () => ({ width: 0, height: 0, getContext: () => ({ fillStyle: '', font: '', fillRect() {}, fillText() {}, drawImage() {} }),
    toDataURL: () => 'data:image/webp;base64,UklGRg==' }) };
  const module = { exports: {} as { installDevElectronAPI(): void } };
  new Function('module', 'exports', 'window', 'document', 'navigator', 'Image', 'BroadcastChannel', 'fetch', bundle.outputFiles[0].text)(
    module, module.exports, window, document, {}, undefined, undefined, () => { throw new Error('No external requests in preview'); },
  );
  module.exports.installDevElectronAPI();
  const api = window.electronAPI!;
  const officeKeys = () => [...values.keys()].filter((key) => key.startsWith(OFFICE_PREVIEW_KEY)).sort();
  // no login: nothing is read or written
  await assert.rejects(api.officeLayoutGet(), /로그인/);
  await assert.rejects(api.officeLayoutPut(one), /로그인/);
  assert.deepEqual(officeKeys(), []);
  // one value per account, in the shape of main's file
  await api.loginCanonicalSession({ name: '배한솔', password: '1234', rememberMe: false });
  assert.equal(await api.officeLayoutGet(), null);
  await api.officeLayoutPut(one);
  assert.deepEqual(officeKeys(), [`${OFFICE_PREVIEW_KEY}1`]);
  assert.equal(values.get(`${OFFICE_PREVIEW_KEY}1`), JSON.stringify(one));
  assert.deepEqual(await api.officeLayoutGet(), one);
  await assert.rejects(api.officeLayoutPut({ ...one, mySeat: 3 }), /모양/);
  assert.deepEqual(await api.officeLayoutGet(), one);
  // another account has its own, and the first is left as it was
  await api.loginCanonicalSession({ name: '장삐쭈', password: '1234', rememberMe: false });
  assert.equal(await api.officeLayoutGet(), null);
  await api.officeLayoutPut(two);
  assert.equal(officeKeys().length, 2);
  assert.equal(values.get(`${OFFICE_PREVIEW_KEY}1`), JSON.stringify(one));
  assert.deepEqual(await api.officeLayoutGet(), two);
});

test('OL-6: the screen reads what was saved as someone else\'s data, and never writes over a file it could not read', async () => {
  // an older build without the two functions: the first layout, and nothing is saved
  for (const bridge of [null, undefined, {}, { officeLayoutGet: async () => null }]) {
    const loaded = await loadOfficeDeco(bridge);
    assert.equal(loaded.deco.layout, DEFAULT_OFFICE_LAYOUT);
    assert.deepEqual([loaded.writable, loaded.note], [false, OFFICE_DECO_NOTES.unavailable]);
  }
  const bridgeOf = (get: () => Promise<unknown>) => {
    const puts: unknown[] = [];
    return { puts, officeLayoutGet: get, officeLayoutPut: async (value: OfficeSavedLayout) => { puts.push(value); } };
  };
  // nothing saved: the first layout with its first seat, and changes will be saved
  const fresh = await loadOfficeDeco(bridgeOf(async () => null));
  assert.deepEqual([fresh.deco.layout, fresh.deco.mySeat, fresh.writable, fresh.note], [DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, true, '']);
  // what was saved comes back; a seat that was cleared stays cleared
  const kept = await loadOfficeDeco(bridgeOf(async () => one));
  assert.deepEqual(kept.deco, { layout: one.layout, mySeat: null });
  assert.equal(kept.writable, true);
  // a piece off the floor is dropped and a seat that is no chair is cleared; a kind this version does not know stays in the
  // list (it is not drawn), so the next save does not delete it
  const mixed = saved({
    layout: withProps([{ id: 'a', kind: 'hammock', x: 1, z: 1, rot: 0 }, { id: 'b', kind: 'desk', x: 4, z: 4, rot: 0 }, { id: 'c', kind: 'sofa', x: 15, z: 4, rot: 0 }, { id: 'd', kind: 'chair', x: 4.5, z: 5, rot: 0 }]),
    mySeat: 'b',
  });
  const cleaned = await loadOfficeDeco(bridgeOf(async () => mixed));
  assert.deepEqual(cleaned.deco.layout.props.map((prop) => prop.id), ['a', 'b', 'd']);
  assert.deepEqual(officeDecoToSaved(cleaned.deco).layout.props[0], { id: 'a', kind: 'hammock', x: 1, z: 1, rot: 0 });
  assert.equal(cleaned.deco.mySeat, null);
  assert.equal((await loadOfficeDeco(bridgeOf(async () => ({ ...mixed, mySeat: 'd' })))).deco.mySeat, 'd');
  // an answer of the wrong shape (the bridge is checked again on this side): the first layout
  for (const answer of [{ ...one, version: 2 }, 'x', 3, { layout: one.layout }]) {
    const loaded = await loadOfficeDeco(bridgeOf(async () => answer));
    assert.deepEqual([loaded.deco.layout, loaded.writable], [DEFAULT_OFFICE_LAYOUT, true]);
  }
  // the file could not be read: the first layout is shown, and saving is off so the unread file is not replaced by it
  const unread = await loadOfficeDeco(bridgeOf(async () => { throw new Error('EBUSY'); }));
  assert.deepEqual([unread.deco.layout, unread.writable, unread.note], [DEFAULT_OFFICE_LAYOUT, false, OFFICE_DECO_NOTES.unreadable]);
  // saving: the layout and my seat under the version, through the bridge; a refusal is passed on
  const bridge = bridgeOf(async () => null);
  await saveOfficeDeco(bridge, { layout: one.layout, mySeat: null });
  assert.deepEqual(bridge.puts, [one]);
  assert.deepEqual(officeDecoToSaved({ layout: DEFAULT_OFFICE_LAYOUT, mySeat: 'p-12' }), saved({ mySeat: 'p-12' }));
  await assert.rejects(saveOfficeDeco({ officeLayoutGet: async () => null, officeLayoutPut: async () => { throw new Error('the disk is full'); } }, kept.deco), /the disk is full/);
  await assert.rejects(saveOfficeDeco(null, kept.deco));
  // the view saves only when the read said it may
  const view = readFileSync(new URL('../src/features/office/OfficeView.tsx', import.meta.url), 'utf8');
  assert.match(view, /const onCommit = loaded\.writable\s*\?/);
});

test('OL-7: floor patterns — main\'s file, the preview\'s mirror and the screen all keep them; a file without them is written as it always was', async () => {
  const { createOfficeLayoutStore } = await load('electron/officeLayoutStore.ts');
  const base = DEFAULT_OFFICE_LAYOUT.rooms[0];
  const second = { id: 'room-2', name: '방 2', rects: [{ x: 0, z: 11, w: 6, d: 3 }], floor: '#b08b63', wall: '#ece7dc' };
  const patterned = saved({
    layout: {
      ...DEFAULT_OFFICE_LAYOUT, props: [{ id: 'p-1', kind: 'sofa', x: 6, z: 2, rot: 0, tint: '#123456' }], wallItems: [],
      rooms: [{ ...base, pattern: { kind: 'tile', second: '#445566', size: 3 } }, { ...second, pattern: { kind: 'art', art: 'art-f11-2' } }],
    },
    mySeat: null,
  });
  const plain = saved({ layout: { ...patterned.layout, rooms: [base, second] }, mySeat: null });
  // what comes in odd: that key alone is dropped, the room and everything else in the file stays
  const odd = (pattern: unknown) => ({ ...patterned, layout: { ...patterned.layout, rooms: [{ ...base, pattern }, second] } });
  const ODD: unknown[] = [{ kind: 'lava' }, { kind: 'art' }, { kind: 'art', art: 'art-s11-1' }, { kind: 'wood' }, { kind: 'wood', size: 2 }, 'tile', 3, null, [], { second: '#112233' }];
  const tidy: Array<[unknown, unknown]> = [
    [{ kind: 'check', second: 'red', size: 9, glow: true }, { kind: 'check' }],
    [{ kind: 'tile', second: '#AABBCC' }, { kind: 'tile' }],
    [{ kind: 'carpet', size: 2, art: 'art-f11-1' }, { kind: 'carpet' }],
    [{ kind: 'wood', size: 1 }, { kind: 'wood', size: 1 }],
  ];

  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    // main: the pattern is in the line it writes, and comes back as it went in
    const store = createOfficeLayoutStore(folder), file = join(folder, officeLayoutFileName('1'));
    await store.put('1', patterned);
    assert.equal(readFileSync(file, 'utf8'), JSON.stringify(patterned));
    assert.deepEqual(await store.get('1'), patterned);
    assert.deepEqual((await store.get('1')).layout.rooms.map((room: { pattern?: unknown }) => room.pattern), [{ kind: 'tile', second: '#445566', size: 3 }, { kind: 'art', art: 'art-f11-2' }]);
    // a layout with no pattern is the very line a build before patterns wrote: no new key, not even an empty one
    await store.put('1', plain);
    assert.equal(readFileSync(file, 'utf8'), JSON.stringify(plain));
    assert.ok(!readFileSync(file, 'utf8').includes('pattern'));
    for (const pattern of ODD) {
      await store.put('1', odd(pattern));
      assert.equal(readFileSync(file, 'utf8'), JSON.stringify(plain), `written without ${JSON.stringify(pattern)}`);
    }
    for (const [given, kept] of tidy) {
      await store.put('1', odd(given));
      assert.deepEqual((await store.get('1')).layout.rooms[0], { ...base, pattern: kept }, JSON.stringify(given));
    }
    // a file on disk with an odd pattern in it (written by hand, or by a later build): read without it, never put aside as broken
    writeFileSync(file, JSON.stringify(odd({ kind: 'parquet-2030', size: 7 })));
    assert.deepEqual(await store.get('1'), plain);
    assert.deepEqual(readdirSync(folder).sort(), [officeLayoutFileName('1'), lastOf(officeLayoutFileName('1'))], 'the file is still the file');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }

  // the preview's mirror: the same line, the same care
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
  writePreviewOfficeLayout(storage, '1', patterned);
  assert.equal(values.get(`${OFFICE_PREVIEW_KEY}1`), JSON.stringify(patterned));
  assert.deepEqual(readPreviewOfficeLayout(storage, '1'), patterned);
  for (const pattern of ODD) {
    writePreviewOfficeLayout(storage, '1', odd(pattern));
    assert.equal(values.get(`${OFFICE_PREVIEW_KEY}1`), JSON.stringify(plain), JSON.stringify(pattern));
  }
  assert.deepEqual([...values.keys()], [`${OFFICE_PREVIEW_KEY}1`], 'nothing was put aside as broken');

  // the screen: read through the bridge with the patterns on, and saved with them
  const puts: unknown[] = [];
  const bridge = { officeLayoutGet: async () => patterned, officeLayoutPut: async (value: unknown) => { puts.push(value); } };
  const loaded = await loadOfficeDeco(bridge);
  assert.deepEqual([loaded.deco.layout, loaded.writable], [patterned.layout, true]);
  await saveOfficeDeco(bridge, loaded.deco);
  assert.deepEqual(puts, [patterned]);
  assert.equal(officeSavedLayoutProblem(patterned), null);
  assert.equal(OFFICE_SAVED_LAYOUT.version, 1, 'the file\'s version did not move: patterns are a key a room may have');
});

// OL-8 (v1.156.0): the copy main keeps of what it wrote last, and what it sets aside when something else has saved over the file.
// The versions that are out (1.154.0, 1.155.0) drop the fields they do not know — wall materials, door leaves, window shapes,
// blinds, desk options, seat names — and write the whole file back the first time anything is moved in them. They cannot be
// changed any more, so this version leaves the last whole file in the folder where it can be put back by hand.
const NEW_FIELDS = ['wallSkins', 'look', 'seat', 'leaf', 'form', 'blind'];
const asideIn = (folder: string, name: string) => readdirSync(folder).filter((entry) => entry.startsWith(`${name}${KEEP_ASIDE}`)).sort();
const moved = (x: number) => saved({ layout: withProps([{ id: 'p-1', kind: 'desk', x, z: 4, rot: 0 }]), mySeat: null });

/** A layout with every field round three added (the shapes of tests/officeReleasedRead.test.ts), and my seat on a stool. */
function decorated(): OfficeSavedLayout {
  const file = JSON.parse(JSON.stringify(saved())) as Record<string, any>;
  file.layout.wallSkins = [{ dir: 'h', line: 0, from: 0, to: 2, kind: 'glass', dim: 3, blind: 2 }, { dir: 'v', line: 16, from: 2, to: 6, kind: 'rail' }];
  file.layout.wallItems.find((item: { kind: string }) => item.kind === 'terrace').leaf = 'glass';
  file.layout.wallItems.push({ id: 'window-2', kind: 'window', side: 'W', line: 0, from: 2, to: 10, y0: 0.12, y1: 2.88, form: 'full', blind: 2 });
  file.layout.props.find((prop: { kind: string }) => prop.kind === 'desk').look = { screens: 3 };
  file.layout.props.find((prop: { kind: string }) => prop.kind === 'chair').seat = { name: '한솔' };
  file.layout.props.push({ id: 'p-906', kind: 'stool', x: 9, z: 1, rot: 3 });
  file.mySeat = 'p-906';
  const parsed = parseOfficeSavedLayout(file);
  assert.deepEqual(parsed, file, 'this version keeps every one of them');
  return parsed!;
}

/** What a released app does once a piece is moved in it: reads the file by its own rules, changes one thing, writes all of it back. */
function releasedAppSaves(file: string, version: string): string {
  const reader = OFFICE_RELEASED_LAYOUT.find((released) => released.version === version);
  assert.ok(reader, `the frozen reader of v${version}`);
  const read = reader.parse(JSON.parse(readFileSync(file, 'utf8'))) as OfficeSavedLayout | null;
  assert.ok(read, `v${version} reads the file`);
  read.layout.props[0].x += 0.5;
  read.mySeat = null; // a stool is no seat to it
  const text = JSON.stringify(read);
  writeFileSync(file, text);
  return text;
}

type KeepStep = 'readFile' | 'writeFile' | 'rename' | 'readdir' | 'unlink';
/** The five file functions of the copy's side, on the real ones; `fail` picks the calls that are refused. */
function keeping(fail: (step: KeepStep, args: string[]) => boolean, log: string[][] = []) {
  function call<T>(step: KeepStep, args: string[], work: () => Promise<T>): Promise<T> {
    log.push([step, ...args]);
    return fail(step, args) ? Promise.reject(locked('EPERM')) : work();
  }
  return {
    readFile: (file: string, encoding: 'utf8') => call('readFile', [file], () => fs.readFile(file, encoding)),
    writeFile: (file: string, text: string, encoding: 'utf8') => call('writeFile', [file], () => fs.writeFile(file, text, encoding)),
    rename: (from: string, to: string) => call('rename', [from, to], () => fs.rename(from, to)),
    readdir: (folder: string) => call('readdir', [folder], () => fs.readdir(folder)),
    unlink: (file: string) => call('unlink', [file], () => fs.unlink(file)),
  };
}

test('OL-8a: beside the file main keeps the last thing this version wrote; reading writes nothing, and a first save sets nothing aside', async () => {
  const { createOfficeLayoutStore } = await load('electron/officeLayoutStore.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const name = officeLayoutFileName('1'), file = join(folder, name);
    const store = createOfficeLayoutStore(folder);
    const first = decorated(), second = { ...first, mySeat: null };
    // two ordinary saves: the file and its copy are the same line, and nothing carries a time
    await store.put('1', first);
    assert.equal(readFileSync(`${file}${KEEP_LAST}`, 'utf8'), JSON.stringify(first));
    await store.put('1', second);
    assert.deepEqual(readdirSync(folder).sort(), [name, lastOf(name)]);
    assert.equal(readFileSync(file, 'utf8'), JSON.stringify(second));
    assert.equal(readFileSync(`${file}${KEEP_LAST}`, 'utf8'), readFileSync(file, 'utf8'));
    for (let n = 0; n < 3; n++) assert.deepEqual(await store.get('1'), second);
    assert.deepEqual(readdirSync(folder).sort(), [name, lastOf(name)], 'reading leaves the folder as it was');
    // a save that is refused, or whose write fails, leaves the copy at what did reach the file
    await assert.rejects(store.put('1', { ...first, version: 2 }), /모양/);
    const failing = createOfficeLayoutStore(folder, wrapped([], { sync: () => new Error('the disk did not answer') }));
    await assert.rejects(failing.put('1', first), /the disk did not answer/);
    assert.equal(readFileSync(file, 'utf8'), JSON.stringify(second));
    assert.equal(readFileSync(`${file}${KEEP_LAST}`, 'utf8'), JSON.stringify(second));
    assert.deepEqual(asideIn(folder, name), []);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  // where Hansol's PC is on the day of this release: a file a released version wrote, and no copy yet
  const fresh = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const name = officeLayoutFileName('1'), file = join(fresh, name);
    writeFileSync(file, JSON.stringify(one));
    const store = createOfficeLayoutStore(fresh);
    assert.deepEqual(await store.get('1'), one);
    assert.deepEqual(readdirSync(fresh), [name], 'reading alone makes no copy');
    await store.put('1', two);
    assert.deepEqual(readdirSync(fresh).sort(), [name, lastOf(name)], 'the copy, and nothing set aside');
    assert.equal(readFileSync(`${file}${KEEP_LAST}`, 'utf8'), JSON.stringify(two));
  } finally {
    rmSync(fresh, { recursive: true, force: true });
  }
});

test('OL-8b: a released version saves over the file — the whole line from before is set aside under a name with the time, and can be put back', async () => {
  const { createOfficeLayoutStore } = await load('electron/officeLayoutStore.ts');
  for (const version of ['1.154.0', '1.155.0']) {
    const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
    try {
      const name = officeLayoutFileName('1'), file = join(folder, name);
      let clock = 1765450000000;
      const store = createOfficeLayoutStore(folder, fs, () => clock);
      const whole = decorated();
      await store.put('1', whole);
      const before = readFileSync(file, 'utf8');
      // the released app: every new field is gone from the file, and nothing in the folder says so
      const stripped = releasedAppSaves(file, version);
      for (const key of NEW_FIELDS) assert.ok(before.includes(`"${key}"`) && !stripped.includes(`"${key}"`), `${key} (v${version})`);
      // this version opens the office again: it reads what is there, and moves nothing yet
      const read = await store.get('1');
      assert.equal(JSON.stringify(read), stripped);
      assert.deepEqual(readdirSync(folder).sort(), [name, lastOf(name)]);
      // its next save: the copy from before the released app saved goes aside, whole, and the save itself is as ever
      clock = 1765450060000;
      const next = { ...read, mySeat: DEFAULT_OFFICE_MY_SEAT };
      await store.put('1', next);
      const aside = `${name}${KEEP_ASIDE}1765450060000-1`;
      assert.deepEqual(readdirSync(folder).sort(), [name, aside, lastOf(name)].sort());
      assert.equal(readFileSync(join(folder, aside), 'utf8'), before, 'the very line this version wrote last');
      const kept = parseOfficeSavedLayout(JSON.parse(readFileSync(join(folder, aside), 'utf8'))) as Record<string, any>;
      assert.deepEqual(kept, whole);
      assert.equal(kept.layout.wallSkins.length, 2);
      assert.deepEqual(kept.layout.props.find((prop: { look?: unknown }) => prop.look).look, { screens: 3 });
      assert.deepEqual(kept.layout.props.find((prop: { seat?: unknown }) => prop.seat).seat, { name: '한솔' });
      assert.equal(kept.layout.wallItems.find((item: { leaf?: unknown }) => item.leaf).leaf, 'glass');
      assert.deepEqual(kept.layout.wallItems.filter((item: { form?: unknown }) => item.form).map((item: { form: string; blind: number }) => [item.form, item.blind]), [['full', 2]]);
      assert.equal(kept.mySeat, 'p-906');
      assert.equal(readFileSync(file, 'utf8'), JSON.stringify(next));
      assert.equal(readFileSync(`${file}${KEEP_LAST}`, 'utf8'), JSON.stringify(next));
      // a save with nothing in between sets nothing more aside
      await store.put('1', { ...next, mySeat: null });
      assert.deepEqual(asideIn(folder, name), [aside]);
      // putting it back by hand (the app closed): the file under the main name reads as the whole layout again
      renameSync(join(folder, aside), file);
      assert.deepEqual(await createOfficeLayoutStore(folder).get('1'), whole);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }
  // something else broke the file: the read moves it aside as it always did, and the save that follows keeps the last whole line
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const name = officeLayoutFileName('1'), file = join(folder, name);
    const store = createOfficeLayoutStore(folder, fs, () => 1765450000000);
    const whole = decorated();
    await store.put('1', whole);
    writeFileSync(file, '{"version":1,"layout":');
    assert.equal(await store.get('1'), null);
    await store.put('1', one);
    assert.deepEqual(readdirSync(folder).sort(), [name, `${name}.broken-1765450000000-1`, `${name}${KEEP_ASIDE}1765450000000-1`, lastOf(name)].sort());
    assert.equal(readFileSync(join(folder, `${name}${KEEP_ASIDE}1765450000000-1`), 'utf8'), JSON.stringify(whole));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('OL-8c: the five newest are kept — each account by itself, and the pictures\' file by the same rule', async () => {
  const { createOfficeLayoutStore, createOfficeArtFileStore } = await load('electron/officeLayoutStore.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    let clock = 1765450000000;
    const store = createOfficeLayoutStore(folder, fs, () => clock), arts = createOfficeArtFileStore(folder, fs, () => clock);
    // the pictures: saved, saved over by something else, saved again — the first is set aside beside the pictures' file
    const artName = officeArtFileName('1'), artFile = join(folder, artName);
    const artOne = { version: 1, avatar: null, arts: [], colors: ['#123456'] }, artTwo = { ...artOne, colors: ['#123456', '#654321'] };
    await arts.put('1', artOne);
    assert.equal(readFileSync(`${artFile}${KEEP_LAST}`, 'utf8'), JSON.stringify(artOne));
    await arts.put('1', artTwo);
    assert.deepEqual(asideIn(folder, artName), [], 'two ordinary saves');
    writeFileSync(artFile, JSON.stringify({ ...artOne, colors: [] }));
    await arts.put('1', artOne);
    assert.deepEqual(asideIn(folder, artName), [`${artName}${KEEP_ASIDE}1765450000000-1`]);
    assert.equal(readFileSync(join(folder, asideIn(folder, artName)[0]), 'utf8'), JSON.stringify(artTwo));
    assert.equal(readFileSync(`${artFile}${KEEP_LAST}`, 'utf8'), JSON.stringify(artOne));

    // account 1, six times over, a minute apart: the first one set aside is the one that goes
    const name = officeLayoutFileName('1'), file = join(folder, name);
    for (let round = 1; round <= 6; round++) {
      await store.put('1', moved(round));
      releasedAppSaves(file, '1.155.0');
      clock += 60_000;
    }
    await store.put('1', moved(7));
    const kept = asideIn(folder, name);
    assert.deepEqual(kept, [2, 3, 4, 5, 6].map((round) => `${name}${KEEP_ASIDE}${1765450000000 + round * 60_000}-${round}`));
    assert.deepEqual(kept.map((entry) => readFileSync(join(folder, entry), 'utf8')), [2, 3, 4, 5, 6].map((round) => JSON.stringify(moved(round))));
    // account 11 (its file name starts like account 1's), all in the same millisecond: told apart by the count, and counted by itself
    const other = officeLayoutFileName('11'), otherFile = join(folder, other);
    for (let round = 1; round <= 6; round++) {
      await store.put('11', moved(round + 10));
      releasedAppSaves(otherFile, '1.154.0');
    }
    await store.put('11', moved(17));
    assert.deepEqual(asideIn(folder, other).map((entry) => readFileSync(join(folder, entry), 'utf8')).sort(), [12, 13, 14, 15, 16].map((round) => JSON.stringify(moved(round))).sort());
    assert.deepEqual(asideIn(folder, name), kept, 'account 1 still has its five');
    assert.equal(asideIn(folder, artName).length, 1, 'and the pictures\' one');
    assert.deepEqual(readdirSync(folder).filter((entry) => entry.endsWith('.tmp')), []);
    // a name of that look that is not one of main's is left where it is
    writeFileSync(join(folder, `${name}${KEEP_ASIDE}mine`), 'by hand');
    releasedAppSaves(file, '1.155.0');
    clock += 60_000;
    await store.put('1', moved(8));
    assert.equal(readFileSync(join(folder, `${name}${KEEP_ASIDE}mine`), 'utf8'), 'by hand');
    assert.equal(asideIn(folder, name).length, 6, 'five of main\'s and the one by hand');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('OL-8d: whatever fails on the copy\'s side, the save itself goes through, by the same six steps', async () => {
  const { createOfficeLayoutStore } = await load('electron/officeLayoutStore.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const name = officeLayoutFileName('1'), file = join(folder, name);
    const steps = (text: string) => [
      ['mkdir', folder, { recursive: true }], ['open', `${file}.tmp`, 'w'], ['writeFile', text, 'utf8'], ['sync'], ['close'], ['rename', `${file}.tmp`, file],
    ];
    await createOfficeLayoutStore(folder).put('1', moved(1));
    releasedAppSaves(file, '1.155.0');
    // setting the copy aside is refused (and so is giving the new copy its name): the save is not
    {
      const log: unknown[][] = [], tried: string[][] = [];
      const store = createOfficeLayoutStore(folder, wrapped(log), () => 1765450000000, keeping((step) => step === 'rename', tried));
      await store.put('1', moved(2));
      assert.deepEqual(log, steps(JSON.stringify(moved(2))));
      assert.equal(readFileSync(file, 'utf8'), JSON.stringify(moved(2)));
      assert.deepEqual(tried.filter(([step]) => step === 'rename').map(([, from]) => from), [`${file}${KEEP_LAST}`, `${file}${KEEP_LAST}.tmp`], 'each tried once, with no waiting');
      assert.deepEqual(asideIn(folder, name), []);
      assert.equal(readFileSync(`${file}${KEEP_LAST}`, 'utf8'), JSON.stringify(moved(1)), 'the copy stays at the last one that was made');
    }
    // every call of the copy's side is refused, or throws before it starts: the same
    for (const keep of [keeping(() => true), { readFile() { throw new Error('no'); }, writeFile() { throw new Error('no'); }, rename() { throw new Error('no'); }, readdir() { throw new Error('no'); }, unlink() { throw new Error('no'); } }]) {
      const log: unknown[][] = [], store = createOfficeLayoutStore(folder, wrapped(log), () => 1765450000000, keep);
      await store.put('1', moved(3));
      assert.deepEqual(log, steps(JSON.stringify(moved(3))));
      assert.equal(readFileSync(file, 'utf8'), JSON.stringify(moved(3)));
      assert.deepEqual(await store.get('1'), moved(3));
    }
    // once the folder answers again the copy that was left is set aside (it is not the file) and a new one is made
    let clock = 1765450000000;
    const healthy = createOfficeLayoutStore(folder, fs, () => clock);
    await healthy.put('1', moved(4));
    assert.deepEqual(asideIn(folder, name).map((entry) => readFileSync(join(folder, entry), 'utf8')), [JSON.stringify(moved(1))]);
    assert.equal(readFileSync(`${file}${KEEP_LAST}`, 'utf8'), JSON.stringify(moved(4)));
    // thinning out is refused: more than five stay for now, the save goes through, and the next thinning catches up
    const stuck = createOfficeLayoutStore(folder, fs, () => clock, keeping((step) => step === 'readdir' || step === 'unlink'));
    for (let round = 5; round <= 10; round++) {
      releasedAppSaves(file, '1.155.0');
      clock += 1000;
      await stuck.put('1', moved(round));
      assert.equal(readFileSync(file, 'utf8'), JSON.stringify(moved(round)));
    }
    assert.equal(asideIn(folder, name).length, 7);
    releasedAppSaves(file, '1.155.0');
    clock += 1000;
    await healthy.put('1', moved(11));
    assert.deepEqual(asideIn(folder, name).map((entry) => readFileSync(join(folder, entry), 'utf8')), [6, 7, 8, 9, 10].map((round) => JSON.stringify(moved(round))));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
