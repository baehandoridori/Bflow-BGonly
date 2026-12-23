import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, OFFICE_SAVED_LAYOUT, OFFICE_SAVED_LAYOUT_REFUSAL, officeLayoutFileName, officeSavedLayoutProblem,
  parseOfficeSavedLayout,
} from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeSavedLayout } from '../src/shared/officeLayout.ts';
import { officeArtFileName, officeBytesToBase64, parseOfficeSavedArt } from '../src/shared/officeArt.ts';
import type { OfficeSavedArt } from '../src/shared/officeArt.ts';
import { emptyOfficeSyncFile, officeSyncFileName } from '../src/shared/officeTogether.ts';
import { OFFICE_DECO_NOTES, loadOfficeDeco, officeDecoToSaved, saveOfficeDeco } from '../src/features/office/officeDecoFile.ts';
import { OFFICE_PREVIEW_KEY, readPreviewOfficeLayout, writePreviewOfficeLayout } from '../src/mocks/officePreviewStore.ts';
import { OFFICE_RELEASED_ART, OFFICE_RELEASED_LAYOUT } from './helpers/officeReleased.ts';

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
/** Beside each file main keeps the last line it wrote (OL-8), under a name no version has in it; what it sets aside carries a time. */
const KEEP_LAST = '.last', KEEP_ASIDE = '.kept-';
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
  assert.match(main, /await finishKeptEditsBeforeExit\([^\n]*\r?\n[^\n]*\r?\n\s*await Promise\.all\(\[officeLayouts\.flush\(\), officeArts\.flush\(\), officeSyncs\.flush\(\), officeActsFiles\.flush\(\)\]\);/);
  // the page reaches them only through the preload, with the epoch it was opened under and no account of its own
  const preload = readFileSync(new URL('../electron/preload.ts', import.meta.url), 'utf8');
  assert.match(preload, /officeLayoutGet: \(\) => ipcRenderer\.invoke\('office-layout:get', canonicalSessionEpoch\)/);
  assert.match(preload, /officeLayoutPut: \(saved: unknown, as\?: string\) => ipcRenderer\.invoke\('office-layout:put', saved, canonicalSessionEpoch, as\)/);
  const types = readFileSync(new URL('../src/types/index.ts', import.meta.url), 'utf8');
  assert.match(types, /officeLayoutGet: \(\) => Promise<import\('\.\.\/shared\/officeLayout'\)\.OfficeSavedLayout \| null>;/);
  assert.match(types, /officeLayoutPut: \(saved: import\('\.\.\/shared\/officeLayout'\)\.OfficeSavedLayout, as\?: string\) => Promise<void>;/);
  // the layout stays on this PC: main's store knows no server, and the screen saves through the bridge alone
  const storeSource = readFileSync(new URL('../electron/officeLayoutStore.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(storeSource, /supabase|fetch\(|https?:/i);
  // (reading and saving moved from the view into officeOpening.ts — phase 2)
  const view = readFileSync(new URL('../src/features/office/OfficeView.tsx', import.meta.url), 'utf8'), opening = readFileSync(new URL('../src/features/office/officeOpening.ts', import.meta.url), 'utf8');
  assert.match(opening, /loadOfficeDeco\(bridge\)/);
  // (the layout and what I did to my desk — piece 3-5 — are one file: both are sent together, through the same bridge)
  assert.match(opening, /saveOfficeDeco\(bridge, deco\.getState\(\)\.deco, desk\.getState\(\), as\)/);
  assert.doesNotMatch(view + opening, /localStorage|supabase/i);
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
    assert.deepEqual([loaded.writable, loaded.note, loaded.stored], [false, OFFICE_DECO_NOTES.unavailable, false]);
  }
  const bridgeOf = (get: () => Promise<unknown>) => {
    const puts: unknown[] = [];
    return { puts, officeLayoutGet: get, officeLayoutPut: async (value: OfficeSavedLayout) => { puts.push(value); } };
  };
  // nothing saved: the first layout with its first seat, and changes will be saved
  const fresh = await loadOfficeDeco(bridgeOf(async () => null));
  assert.deepEqual([fresh.deco.layout, fresh.deco.mySeat, fresh.writable, fresh.note], [DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, true, '']);
  assert.equal(fresh.stored, false, 'the office on the screen is the first one, not one that was read');
  // what was saved comes back; a seat that was cleared stays cleared
  const kept = await loadOfficeDeco(bridgeOf(async () => one));
  assert.deepEqual(kept.deco, { layout: one.layout, mySeat: null });
  assert.deepEqual([kept.writable, kept.stored], [true, true]);
  assert.equal((await loadOfficeDeco(bridgeOf(async () => ({ ...one, myDesk: { items: [{ kind: 'mug', x: 0, z: 0 }] } })))).stored, true);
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
    assert.deepEqual([loaded.deco.layout, loaded.writable, loaded.stored], [DEFAULT_OFFICE_LAYOUT, true, false]);
  }
  // the file could not be read: the first layout is shown, and saving is off so the unread file is not replaced by it
  const unread = await loadOfficeDeco(bridgeOf(async () => { throw new Error('EBUSY'); }));
  assert.deepEqual([unread.deco.layout, unread.writable, unread.note, unread.stored], [DEFAULT_OFFICE_LAYOUT, false, OFFICE_DECO_NOTES.unreadable, false]);
  // saving: the layout and my seat under the version, through the bridge; a refusal is passed on
  const bridge = bridgeOf(async () => null);
  await saveOfficeDeco(bridge, { layout: one.layout, mySeat: null });
  assert.deepEqual(bridge.puts, [one]);
  assert.deepEqual(officeDecoToSaved({ layout: DEFAULT_OFFICE_LAYOUT, mySeat: 'p-12' }), saved({ mySeat: 'p-12' }));
  await assert.rejects(saveOfficeDeco({ officeLayoutGet: async () => null, officeLayoutPut: async () => { throw new Error('the disk is full'); } }, kept.deco), /the disk is full/);
  await assert.rejects(saveOfficeDeco(null, kept.deco));
  // what is opened saves only when the read said it may (tests/officeOpening.test.ts opens it)
  const opening = readFileSync(new URL('../src/features/office/officeOpening.ts', import.meta.url), 'utf8');
  assert.match(opening, /const writable: Record<Part, boolean> = \{ layout: !!mine\?\.writable, art: artLoaded\.writable \};/);
  assert.match(opening, /if \(!writable\[part\]\) \{ tell\(\); return; \}/);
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

// OL-8 (v1.156.0): what main leaves in the folder before a save writes over something that cannot be made again.
// The file is always written whole, and every version drops the fields it does not know when it reads. Two rules:
//  A (OL-8a to 8e) — an older version saved over what this one wrote. The versions that are out (1.154.0, 1.155.0) drop wall
//    materials, door leaves, window shapes, blinds, desk options and seat names, and write the whole file back the first time
//    anything is moved in them. So main keeps a copy of the last line it wrote beside the file (<file>.last), and sets that copy
//    aside (<file>.kept-<time>-<count>) when the file is no longer the copy.
//  B (OL-8f to 8h) — this version is about to save over a line with something in it that it does not know (a later version
//    wrote it). If reading the file and writing it again, as this version does, does not give the very same text, the text is
//    copied to <file>.kept-… first. The name of the copy has no version in it, and no version has to remember to change it.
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

/**
 * My desk as this version writes it (1.157.0): several things with their places at the two ends of the range and a monitor
 * choice; all a desk can hold; the monitor choice alone (no thing on the desk — `items` is written empty); things alone.
 */
const DESKS: ReadonlyArray<NonNullable<OfficeSavedLayout['myDesk']>> = [
  { items: [{ kind: 'mug', x: 64, z: -64 }, { kind: 'drawn-12', x: -64, z: 64 }, { kind: 'pot', x: 0, z: 0 }, { kind: 'later-thing-2', x: -1, z: 1 }], look: { screens: 2 } },
  { items: Array.from({ length: 10 }, (_, n) => ({ kind: n % 2 ? 'laptop' : `drawn-${n + 1}`, x: n * 7 - 32, z: 5 - n })), look: { alpha: 99, screens: 0 } },
  { items: [], look: { screens: 3 } },
  { items: [{ kind: 'lamp', x: -3, z: 4 }] },
];

/**
 * `decorated()` with every field the second half of round three added (1.157.0): a room that is a terrace on a deck, another a
 * few cells away, the outdoor tiles, a terrace door between, and my desk.
 */
function outdoors(desk: OfficeSavedLayout['myDesk'] | null = DESKS[0]): OfficeSavedLayout {
  const file = JSON.parse(JSON.stringify(decorated())) as Record<string, any>;
  file.layout.rooms[0].pattern = { kind: 'paver', second: '#445566', size: 3 };
  file.layout.rooms.push(
    { id: 'room-2', name: '테라스', rects: [{ x: 0, z: 11, w: 16, d: 3 }], floor: '#8a7a6a', wall: '#cfc8ba', pattern: { kind: 'deck' }, kind: 'terrace' },
    { id: 'room-3', name: '옥상', rects: [{ x: 20, z: -2, w: 4, d: 4 }, { x: 24, z: 0, w: 2, d: 2 }], floor: '#777777', wall: '#cfc8ba', kind: 'terrace' },
  );
  file.layout.wallItems.push({ id: 'terrace-2', kind: 'terrace', side: 'S', line: 11, from: 6, to: 7.5, y0: 0, y1: 2.4, leaf: 'frost' });
  file.layout.wallSkins.push({ dir: 'h', line: 14, from: 0, to: 16, kind: 'rail' });
  if (desk) file.myDesk = JSON.parse(JSON.stringify(desk));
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
  // something else broke the file: the read moves it aside as it always did, and then there is no file. The save that follows
  // has nothing to save over, so it moves nothing — and it leaves the copy alone, which still holds the last whole line.
  // (A file that is not there is told from one that differs: the whole line goes aside one save later, and is in the folder
  // all the while.)
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const name = officeLayoutFileName('1'), file = join(folder, name);
    const store = createOfficeLayoutStore(folder, fs, () => 1765450000000);
    const whole = decorated();
    await store.put('1', whole);
    writeFileSync(file, '{"version":1,"layout":');
    assert.equal(await store.get('1'), null);
    await store.put('1', one);
    assert.deepEqual(readdirSync(folder).sort(), [name, `${name}.broken-1765450000000-1`, lastOf(name)].sort());
    assert.equal(readFileSync(file, 'utf8'), JSON.stringify(one));
    assert.equal(readFileSync(`${file}${KEEP_LAST}`, 'utf8'), JSON.stringify(whole), 'the copy is left as it was');
    // the next save finds a file that is not the copy: the whole line goes aside, and the copy follows the file again
    await store.put('1', two);
    assert.deepEqual(readdirSync(folder).sort(), [name, `${name}.broken-1765450000000-1`, `${name}${KEEP_ASIDE}1765450000000-1`, lastOf(name)].sort());
    assert.equal(readFileSync(join(folder, `${name}${KEEP_ASIDE}1765450000000-1`), 'utf8'), JSON.stringify(whole));
    assert.equal(readFileSync(`${file}${KEEP_LAST}`, 'utf8'), JSON.stringify(two));
    // the file taken away by hand (no read in between): the same — nothing is moved, the copy is left, and the save goes through
    rmSync(file);
    await store.put('1', one);
    assert.equal(asideIn(folder, name).length, 1);
    assert.equal(readFileSync(`${file}${KEEP_LAST}`, 'utf8'), JSON.stringify(two));
    assert.equal(readFileSync(file, 'utf8'), JSON.stringify(one));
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
    // setting the copy aside is refused (every rename of the copy's side is): the save is not. The move is tried once, with no
    // waiting, and since it did not go through no new copy is started — the copy stays at the last one that was made (OL-8e)
    {
      const log: unknown[][] = [], tried: string[][] = [];
      const store = createOfficeLayoutStore(folder, wrapped(log), () => 1765450000000, keeping((step) => step === 'rename', tried));
      await store.put('1', moved(2));
      assert.deepEqual(log, steps(JSON.stringify(moved(2))));
      assert.equal(readFileSync(file, 'utf8'), JSON.stringify(moved(2)));
      assert.deepEqual(tried.filter(([step]) => step !== 'readFile'), [['rename', `${file}${KEEP_LAST}`, `${file}${KEEP_ASIDE}1765450000000-1`]]);
      assert.deepEqual(readdirSync(folder).sort(), [name, lastOf(name)]);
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

/** The six steps of a save of main's own, in order (OL-2a). Nothing of the copy's side is among them. */
const saveSteps = (folder: string, file: string, text: string) => [
  ['mkdir', folder, { recursive: true }], ['open', `${file}.tmp`, 'w'], ['writeFile', text, 'utf8'], ['sync'], ['close'], ['rename', `${file}.tmp`, file],
];
const LATER_KEYS = ['"laterThing"', '"kind":"veranda"', '"glow"'];
/**
 * The line a later version would write: all that is in `base`, and three things this version does not know — a key at the
 * top, a kind of room (this version knows the key since 1.157.0, and no kind but 'terrace') and a key on a piece. This version
 * reads it, without the three. None of them is a field this version has: my desk (`myDesk`) and a terrace are its own now, and
 * a line with those in it is one it writes again letter for letter (OL-8h).
 */
function laterLine(base: OfficeSavedLayout, mark = 1): string {
  const file = JSON.parse(JSON.stringify(base)) as Record<string, any>;
  file.laterThing = { items: [{ id: `d-${mark}`, kind: 'mug', x: 3, y: 2 }] };
  file.layout.rooms[0].kind = 'veranda';
  file.layout.props[0].glow = mark;
  const text = JSON.stringify(file);
  for (const key of LATER_KEYS) assert.ok(text.includes(key), key);
  assert.deepEqual(parseOfficeSavedLayout(JSON.parse(text)), base, 'this version reads it, and drops the three');
  return text;
}
const dots = (bytes: number, at: number) => { const data = new Uint8Array(bytes); data[at] = 200; data[at + 3] = 255; return officeBytesToBase64(data); };
/** A pictures' file with all it can hold: the four poses, two drawn pictures, my colours, my gas colour. */
const pictures = (): OfficeSavedArt => ({
  version: 1, avatar: { D: dots(6144, 0), U: dots(6144, 4), L: dots(6144, 8), R: dots(6144, 12) },
  arts: [{ id: 'art-s11-1', data: dots(4096, 0) }, { id: 'art-f22-3', data: dots(16384, 8) }], colors: ['#123456', '#abcdef'], gas: '#55aa33',
});
/** The same file with the small pictures drawn for my desk in it (1.157.0): `count` of them — twelve is all it can hold. */
const deskPictures = (count = 12): OfficeSavedArt => ({
  ...pictures(), deskArts: Array.from({ length: count }, (_, n) => ({ id: `drawn-${n === 11 ? 9999 : n + 1}`, data: dots(1024, n * 4) })),
});

test('OL-8e: a copy that could not be set aside is not written over — the whole line waits in it for a save that can move it', async () => {
  const { createOfficeLayoutStore } = await load('electron/officeLayoutStore.ts');
  // Another program holds the copy for a moment. Either the one rename that would set it aside is refused, or the copy cannot
  // even be read (held, not missing: what is in it is not known, so it is not taken for 'no copy'). Nothing else is refused —
  // writing the new copy would go through, and would leave no whole line anywhere in the folder.
  const refusals: Array<[string, (last: string) => (step: KeepStep, args: string[]) => boolean]> = [
    ['the move is refused', (last) => (step, args) => step === 'rename' && args[0] === last],
    ['the copy cannot be read', (last) => (step, args) => step === 'readFile' && args[0] === last],
    ['neither the copy nor the file can be read', () => (step) => step === 'readFile'],
  ];
  for (const [what, refuse] of refusals) {
    const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
    try {
      const name = officeLayoutFileName('1'), file = join(folder, name), last = `${file}${KEEP_LAST}`;
      let clock = 1765450000000;
      const whole = decorated();
      await createOfficeLayoutStore(folder).put('1', whole);
      const before = readFileSync(file, 'utf8');
      const stripped = releasedAppSaves(file, '1.155.0');
      for (const key of NEW_FIELDS) assert.ok(before.includes(`"${key}"`) && !stripped.includes(`"${key}"`), key);
      // this version saves: the save goes through by its six steps, and the copy's side stops where it was refused
      const log: unknown[][] = [], tried: string[][] = [];
      const held = createOfficeLayoutStore(folder, wrapped(log), () => clock, keeping(refuse(last), tried));
      const next = { ...(JSON.parse(stripped) as OfficeSavedLayout), mySeat: DEFAULT_OFFICE_MY_SEAT };
      await held.put('1', next);
      assert.deepEqual(log, saveSteps(folder, file, JSON.stringify(next)), what);
      assert.equal(readFileSync(file, 'utf8'), JSON.stringify(next), what);
      assert.deepEqual(readdirSync(folder).sort(), [name, lastOf(name)], what);
      assert.equal(readFileSync(last, 'utf8'), before, `${what}: the whole line is still in the folder`);
      assert.deepEqual(tried.filter(([step]) => step === 'writeFile' || step === 'unlink'), [], `${what}: no new copy was started`);
      assert.equal(tried.filter(([step]) => step === 'rename').length, what === 'the move is refused' ? 1 : 0, `${what}: one try, no waiting`);
      // a second save while it is still held: the same
      await held.put('1', { ...next, mySeat: null });
      assert.equal(readFileSync(last, 'utf8'), before, what);
      assert.deepEqual(readdirSync(folder).sort(), [name, lastOf(name)], what);
      // the folder answers again: the next save sets the whole line aside, and only then starts a new copy
      clock += 60_000;
      await createOfficeLayoutStore(folder, fs, () => clock).put('1', next);
      const aside = `${name}${KEEP_ASIDE}${clock}-1`;
      assert.deepEqual(readdirSync(folder).sort(), [name, aside, lastOf(name)].sort(), what);
      assert.equal(readFileSync(join(folder, aside), 'utf8'), before, what);
      assert.deepEqual(parseOfficeSavedLayout(JSON.parse(readFileSync(join(folder, aside), 'utf8'))), whole, what);
      assert.equal(readFileSync(last, 'utf8'), JSON.stringify(next), what);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }
  // the other way round: the copy can be read and the file cannot (held for a moment — it is there). Whether they differ is
  // not known, so the copy is set aside to be safe: a line too many in the folder rather than one too few
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const name = officeLayoutFileName('1'), file = join(folder, name), last = `${file}${KEEP_LAST}`;
    await createOfficeLayoutStore(folder).put('1', moved(1));
    const log: unknown[][] = [];
    await createOfficeLayoutStore(folder, wrapped(log), () => 1765450000000, keeping((step, args) => step === 'readFile' && args[0] === file)).put('1', moved(2));
    assert.deepEqual(log, saveSteps(folder, file, JSON.stringify(moved(2))));
    const aside = `${name}${KEEP_ASIDE}1765450000000-1`;
    assert.deepEqual(readdirSync(folder).sort(), [name, aside, lastOf(name)].sort());
    assert.equal(readFileSync(join(folder, aside), 'utf8'), JSON.stringify(moved(1)));
    assert.deepEqual([readFileSync(file, 'utf8'), readFileSync(last, 'utf8')], [JSON.stringify(moved(2)), JSON.stringify(moved(2))]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('OL-8f: a line with something in it this version does not know is copied aside before it is saved over — once, and never by reading', async () => {
  const { createOfficeLayoutStore, createOfficeArtFileStore } = await load('electron/officeLayoutStore.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const name = officeLayoutFileName('1'), file = join(folder, name), last = `${file}${KEEP_LAST}`;
    let clock = 1765450000000;
    const store = createOfficeLayoutStore(folder, fs, () => clock);
    const texts = () => asideIn(folder, name).map((entry) => readFileSync(join(folder, entry), 'utf8'));
    // a later version wrote the file, and its copy beside it (it keeps one as this version does). The copy is the file, so
    // rule A sees nothing: the name of the copy says nothing of versions
    const whole = decorated(), later = laterLine(whole);
    writeFileSync(file, later);
    writeFileSync(last, later);
    // reading: what this version does not know is left out of what it hands on, and nothing in the folder moves
    for (let n = 0; n < 3; n++) assert.deepEqual(await store.get('1'), whole);
    assert.deepEqual(readdirSync(folder).sort(), [name, lastOf(name)]);
    assert.deepEqual([readFileSync(file, 'utf8'), readFileSync(last, 'utf8')], [later, later]);
    // the first save: the later version's line is copied aside as it stood, and the save itself is the same six steps
    const log: unknown[][] = [], next = { ...whole, mySeat: null };
    await createOfficeLayoutStore(folder, wrapped(log), () => clock).put('1', next);
    assert.deepEqual(log, saveSteps(folder, file, JSON.stringify(next)));
    const aside = `${name}${KEEP_ASIDE}${clock}-1`;
    assert.deepEqual(readdirSync(folder).sort(), [name, aside, lastOf(name)].sort());
    assert.equal(readFileSync(join(folder, aside), 'utf8'), later, 'the very text, with what this version cannot write');
    assert.equal(readFileSync(file, 'utf8'), JSON.stringify(next));
    assert.equal(readFileSync(last, 'utf8'), JSON.stringify(next));
    for (const key of LATER_KEYS) assert.ok(!readFileSync(file, 'utf8').includes(key), `${key} is not in what this version wrote`);
    // from here on the file is a line this version wrote, and that it can write again: nothing more is set aside
    for (let round = 1; round <= 4; round++) {
      clock += 60_000;
      await store.put('1', { ...next, mySeat: round % 2 ? 'p-906' : null });
      for (let n = 0; n < 2; n++) await store.get('1');
    }
    assert.deepEqual(asideIn(folder, name), [aside]);
    // put back by hand (the app closed), the later version finds each of its three again
    const back = JSON.parse(texts()[0]);
    assert.deepEqual([back.laterThing.items[0].kind, back.layout.rooms[0].kind, back.layout.props[0].glow], ['mug', 'veranda', 1]);
    // the later version saves once more, and this version after it: that line too, under a later name
    const second = laterLine(whole, 2);
    writeFileSync(file, second);
    writeFileSync(last, second);
    clock += 60_000;
    await store.put('1', next);
    assert.deepEqual(texts(), [later, second]);
    // a line that reads the same but is not written the way this version writes (spaced out by hand) cannot be made again
    // letter for letter either: it is set aside once as well
    const spaced = JSON.stringify(next, null, 2);
    writeFileSync(file, spaced);
    writeFileSync(last, spaced);
    clock += 60_000;
    await store.put('1', next);
    assert.deepEqual(texts(), [later, second, spaced]);
    // what this version cannot read at all is not for this rule to keep (reading puts such a file aside as broken — OL-2b)
    for (const text of ['{"version":1,"layout":', JSON.stringify({ ...next, version: 2, laterThing: {} }), JSON.stringify({ ...next, layout: { ...next.layout, rooms: [] } }), '']) {
      writeFileSync(file, text);
      writeFileSync(last, text);
      clock += 60_000;
      await store.put('1', next);
      assert.deepEqual(texts(), [later, second, spaced], text.slice(0, 30));
      assert.equal(readFileSync(file, 'utf8'), JSON.stringify(next));
    }
    assert.deepEqual(readdirSync(folder).filter((entry) => entry.endsWith('.tmp') || entry.includes('.broken-')), []);

    // the pictures' file by the same rule: a key at the top this version does not know (pictures of a kind a later version
    // has — not the pictures for my desk, `deskArts`, which are this version's own)
    const arts = createOfficeArtFileStore(folder, fs, () => clock);
    const artName = officeArtFileName('1'), artFile = join(folder, artName);
    const mine = pictures(), laterArt = JSON.stringify({ ...mine, laterPictures: [{ id: 'later-1', data: 'AAAA' }] });
    assert.ok(laterArt.includes('"laterPictures"') && !JSON.stringify(parseOfficeSavedArt(JSON.parse(laterArt))).includes('laterPictures'));
    writeFileSync(artFile, laterArt);
    writeFileSync(`${artFile}${KEEP_LAST}`, laterArt);
    assert.deepEqual(await arts.get('1'), mine);
    assert.deepEqual(asideIn(folder, artName), [], 'reading sets nothing aside');
    await arts.put('1', { ...mine, colors: ['#000000'] });
    assert.deepEqual(asideIn(folder, artName), [`${artName}${KEEP_ASIDE}${clock}-1`]);
    assert.equal(readFileSync(join(folder, asideIn(folder, artName)[0]), 'utf8'), laterArt);
    assert.equal(readFileSync(`${artFile}${KEEP_LAST}`, 'utf8'), JSON.stringify({ ...mine, colors: ['#000000'] }));
    for (let n = 0; n < 2; n++) await arts.put('1', mine);
    assert.equal(asideIn(folder, artName).length, 1);
    assert.equal(asideIn(folder, name).length, 3, 'the layout\'s are counted by themselves');
    assert.deepEqual(readdirSync(folder).filter((entry) => entry.endsWith('.tmp')), []);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('OL-8g: both rules in one save set two different lines aside, each once; the five are counted together; and the copy\'s side cannot fail the save', async () => {
  const { createOfficeLayoutStore } = await load('electron/officeLayoutStore.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const name = officeLayoutFileName('1'), file = join(folder, name), last = `${file}${KEEP_LAST}`;
    let clock = 1765450000000;
    const store = createOfficeLayoutStore(folder, fs, () => clock);
    const texts = () => asideIn(folder, name).map((entry) => readFileSync(join(folder, entry), 'utf8'));
    const mine = (round: number) => JSON.stringify(moved(round)), theirs = (round: number) => laterLine(moved(round + 50), round);
    // a build that knows more and keeps no copy (a development run of a later branch) saves over the file, and this version
    // saves next. The copy is not the file (rule A), and the file is not a line this version could write (rule B): the copy
    // is moved aside first, then the file's line is copied after it
    await store.put('1', moved(0));
    for (let round = 1; round <= 3; round++) {
      writeFileSync(file, theirs(round));
      clock += 60_000;
      await store.put('1', moved(round));
      assert.deepEqual([readFileSync(file, 'utf8'), readFileSync(last, 'utf8')], [mine(round), mine(round)]);
      if (round > 1) continue;
      assert.deepEqual(asideIn(folder, name), [`${name}${KEEP_ASIDE}${clock}-1`, `${name}${KEEP_ASIDE}${clock}-2`]);
      assert.deepEqual(texts(), [mine(0), theirs(1)], 'what this version wrote last, then what was saved over it');
    }
    // six were set aside in all: the five newest stay, whichever rule put them there
    assert.deepEqual(texts(), [theirs(1), mine(1), theirs(2), mine(2), theirs(3)]);
    // the newest line set aside is copied back over the file by hand (copied, so the folder has it twice), and this version
    // saves: its own last line goes aside (rule A), and the line that is aside already is not set aside a second time (rule B)
    writeFileSync(file, theirs(3));
    clock += 60_000;
    await store.put('1', moved(4));
    assert.deepEqual(texts(), [mine(1), theirs(2), mine(2), theirs(3), mine(3)]);
    // a later version wrote the file and its copy; this version sets the line aside and then its own write fails. The tries
    // that follow find the line aside already: it does not fill the five by being copied each time
    const later = laterLine(decorated(), 9);
    writeFileSync(file, later);
    writeFileSync(last, later);
    clock += 60_000;
    const failing = createOfficeLayoutStore(folder, wrapped([], { sync: () => new Error('the disk did not answer') }), () => clock);
    for (let tries = 0; tries < 3; tries++) await assert.rejects(failing.put('1', moved(5)), /the disk did not answer/);
    assert.deepEqual(texts(), [theirs(2), mine(2), theirs(3), mine(3), later]);
    assert.deepEqual([readFileSync(file, 'utf8'), readFileSync(last, 'utf8')], [later, later], 'neither was written');
    await store.put('1', moved(5));
    assert.deepEqual(texts(), [theirs(2), mine(2), theirs(3), mine(3), later]);
    assert.deepEqual([readFileSync(file, 'utf8'), readFileSync(last, 'utf8')], [mine(5), mine(5)]);

    // nothing on the copy's side can fail the save or add to its six steps — and a line that could not be set aside is not
    // lost for it: the copy, which holds the same line, is left as it is, and the next save that can sets it aside (rule A)
    const refusals: Array<[string, (step: KeepStep, args: string[]) => boolean]> = [
      ['every call is refused', () => true],
      ['the line cannot be copied', (step) => step === 'writeFile'],
      ['the copied line cannot be given its name', (step, args) => step === 'rename' && args[0].endsWith(`${KEEP_ASIDE}new.tmp`)],
      ['the folder cannot be listed', (step) => step === 'readdir'],
    ];
    for (const [index, [what, refuse]] of refusals.entries()) {
      const line = laterLine(decorated(), 10 + index), before = asideIn(folder, name);
      writeFileSync(file, line);
      writeFileSync(last, line);
      clock += 60_000;
      const log: unknown[][] = [];
      await createOfficeLayoutStore(folder, wrapped(log), () => clock, keeping(refuse)).put('1', moved(6));
      assert.deepEqual(log, saveSteps(folder, file, mine(6)), what);
      assert.equal(readFileSync(file, 'utf8'), mine(6), what);
      assert.deepEqual(readdirSync(folder).filter((entry) => entry.endsWith('.tmp')), [], what);
      const listed = what !== 'the folder cannot be listed';
      if (listed) {
        assert.deepEqual(asideIn(folder, name), before, what);
        assert.equal(readFileSync(last, 'utf8'), line, `${what}: the copy still holds the line`);
      } else {
        // not being able to look at what is aside already is no reason not to keep the line: it is copied (the sixth for
        // now — the thinning could not list the folder either, and catches up the next time something is set aside)
        assert.equal(asideIn(folder, name).length, 6, what);
        assert.equal(readFileSync(last, 'utf8'), mine(6), what);
      }
      clock += 60_000;
      await createOfficeLayoutStore(folder, fs, () => clock).put('1', moved(7));
      assert.equal(texts().filter((text) => text === line).length, 1, `${what}: the line is in the folder, once`);
      assert.equal(asideIn(folder, name).length, listed ? 5 : 6, what);
      assert.equal(readFileSync(last, 'utf8'), mine(7), what);
    }
    // the sixth goes the next time a line is set aside
    releasedAppSaves(file, '1.155.0');
    clock += 60_000;
    await store.put('1', moved(8));
    assert.equal(asideIn(folder, name).length, 5);
    assert.equal(texts().at(-1), mine(7));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('OL-8h: what this version writes it reads and writes again letter for letter — its own saves, and a released version\'s, set nothing aside', async () => {
  const { createOfficeLayoutStore, createOfficeArtFileStore } = await load('electron/officeLayoutStore.ts');
  // Rule B leans on this. If a line this version wrote did not come back the same, every save would set one aside and the
  // five would fill with lines nobody needs, pushing out the one that is needed.
  const again = (parse: (value: unknown) => unknown, text: string) => JSON.stringify(parse(JSON.parse(text)));
  const base = DEFAULT_OFFICE_LAYOUT.rooms[0];
  const patterned = saved({
    layout: {
      ...DEFAULT_OFFICE_LAYOUT,
      rooms: [{ ...base, pattern: { kind: 'tile', second: '#445566', size: 3 } }, { id: 'room-2', name: '방 2', rects: [{ x: 0, z: 11, w: 6, d: 3 }], floor: '#b08b63', wall: '#ece7dc', pattern: { kind: 'art', art: 'art-f11-2' } }],
    },
    mySeat: null,
  });
  // numbers and letters that are awkward to write down: minus zero, long fractions, the smallest number, quotes, a line break,
  // a face, half of a pair; options in no order
  const awkward = saved({
    layout: {
      ...DEFAULT_OFFICE_LAYOUT, rooms: [{ ...base, name: 'a"b\\c\n 😀\ud800' }], spawn: { x: 5e-324, z: 1 / 3, dir: 'D' },
      props: [{ id: 'p-1', kind: 'desk', x: -0, z: 0.1 + 0.2, rot: 0, look: { zeta: 1, alpha: 2 } }, { id: 'p-2', kind: 'hammock', x: 1e-7, z: -1087.999999999, rot: 3, tint: '#0a0b0c', seat: { name: '한 솔' } }],
    },
    mySeat: 'p-2',
  });
  // the saved layout that is in the repository (the office as it stood in December): the file itself is such a line
  const december = readFileSync(new URL('./fixtures/office/layout-split-rooms-2026-12.json', import.meta.url), 'utf8');
  assert.equal(again(parseOfficeSavedLayout, december), december);
  // the second half of round three (1.157.0): a room that is a terrace, the outdoor floors and my desk — every shape of desk
  // this version writes, on the first layout and on the December one with one of its rooms made a terrace
  const decemberOutdoors = JSON.parse(december) as Record<string, any>;
  Object.assign(decemberOutdoors.layout.rooms[1], { pattern: { kind: 'deck', second: '#3a3d52' }, kind: 'terrace' });
  decemberOutdoors.myDesk = DESKS[0];
  // what a screen may hand over and is not written as it came: places that are minus zero, things of the wrong shape and an
  // eleventh thing, options in no order and one out of range; a desk with nothing on it and no option (no desk is written);
  // a room with its keys in another order, a kind of room this version does not know, a floor with a size and a picture it has no use for
  const awkwardDesk = { ...outdoors(), myDesk: { look: { zeta: 1, alpha: 2, bad: 100 }, items: [{ z: -0, x: -0, kind: 'mug', id: 'x' }, { kind: 'Mug', x: 1, z: 1 }, { kind: 'pot', x: 65, z: 0 }, { kind: 'pot', x: 1.5, z: 0 }, ...DESKS[1].items] } };
  const emptyDesk = { ...outdoors(), myDesk: { items: [] } };
  const awkwardRooms = JSON.parse(JSON.stringify(outdoors())) as Record<string, any>;
  const { id, name: roomName, rects, floor, wall } = awkwardRooms.layout.rooms[1];
  awkwardRooms.layout.rooms[1] = { kind: 'terrace', pattern: { art: 'art-f11-2', size: 2, second: '#112233', kind: 'paver' }, wall, floor, rects, name: roomName, id };
  awkwardRooms.layout.rooms[2].kind = 'garden';
  const layouts: Array<[string, string]> = [['the layout saved in December', december]];
  // the values under a name in `loose` are not written as they came (the others are, letter for letter)
  const loose = new Set(['awkward values', 'an awkward desk', 'a desk with nothing on it', 'awkward rooms']);
  for (const [what, value] of [
    ['the first layout', saved()], ['every field of round three', decorated()], ['floor patterns', patterned], ['awkward values', awkward],
    ['a terrace, the outdoor floors and my desk', outdoors()], ['all a desk can hold', outdoors(DESKS[1])], ['the monitor choice alone', outdoors(DESKS[2])],
    ['things on the desk and no choice', outdoors(DESKS[3])], ['a terrace and no desk', outdoors(null)], ['my desk on the first layout', saved({ myDesk: DESKS[0] })],
    ['the December layout with a terrace and my desk', decemberOutdoors], ['an awkward desk', awkwardDesk], ['a desk with nothing on it', emptyDesk], ['awkward rooms', awkwardRooms],
  ] as Array<[string, unknown]>) {
    const written = again(parseOfficeSavedLayout, JSON.stringify(value));
    assert.notEqual(written, 'null', `${what}: this version reads it`);
    if (!loose.has(what)) assert.equal(written, JSON.stringify(value), `${what}: nothing is lost in the writing`);
    layouts.push([what, written]);
  }
  const lineOf = (what: string) => layouts.find(([name]) => name === what)![1];
  assert.equal(lineOf('a desk with nothing on it'), lineOf('a terrace and no desk'), 'a desk with nothing on it is no desk in the file');
  assert.ok(lineOf('an awkward desk').includes('"myDesk":{"items":[{"kind":"mug","x":0,"z":0},') && lineOf('an awkward desk').endsWith('"look":{"alpha":2,"zeta":1}}}'));
  assert.equal((JSON.parse(lineOf('an awkward desk')) as OfficeSavedLayout).myDesk!.items.length, 10);
  assert.ok(lineOf('awkward rooms').includes('"pattern":{"kind":"paver","second":"#112233"},"kind":"terrace"}') && !lineOf('awkward rooms').includes('garden'));
  for (const [what, text] of layouts) {
    assert.equal(again(parseOfficeSavedLayout, text), text, `${what}: read and written again, the very text`);
    // what each released version writes from it is such a line too: the first save after an older version adds nothing by rule B
    for (const { version, parse } of OFFICE_RELEASED_LAYOUT) {
      const theirs = again(parse, text);
      assert.notEqual(theirs, 'null', `${what}: v${version} reads it`);
      assert.equal(again(parseOfficeSavedLayout, theirs), theirs, `${what}, as v${version} writes it`);
    }
  }
  // the pictures' file: an empty one, a full one, and the pictures drawn for my desk (1.157.0) — one, all twelve, and a list
  // that is not written as it came (one twice, one of the wrong size, one with no such name, a thirteenth)
  const small = dots(1024, 0);
  const looseDeskArts = { ...pictures(), deskArts: [{ data: small, id: 'drawn-3' }, { id: 'drawn-3', data: dots(1024, 4) }, { id: 'drawn-4', data: 'AAAA' }, { id: 'desk-1', data: small }, { id: 'drawn-20', data: small }, ...deskPictures().deskArts!] };
  const artLines: string[] = [];
  for (const [what, value] of [
    ['an empty file', { version: 1, avatar: null, arts: [], colors: [] }], ['a full file', pictures()], ['one picture for my desk', deskPictures(1)],
    ['twelve pictures for my desk', deskPictures()], ['pictures for my desk and nothing else', { version: 1, avatar: null, arts: [], colors: [], deskArts: deskPictures(2).deskArts }],
    ['an empty list of them', { ...pictures(), deskArts: [] }], ['a list not written as it came', looseDeskArts],
  ] as Array<[string, unknown]>) {
    const written = again(parseOfficeSavedArt, JSON.stringify(value));
    assert.notEqual(written, 'null', `${what}: this version reads it`);
    if (what !== 'an empty list of them' && what !== 'a list not written as it came') assert.equal(written, JSON.stringify(value), `${what}: nothing is lost in the writing`);
    artLines.push(written);
  }
  assert.equal(artLines[5], artLines[1], 'an empty list is no list in the file');
  assert.deepEqual((JSON.parse(artLines[6]) as OfficeSavedArt).deskArts!.map((art) => art.id), ['drawn-3', 'drawn-20', 'drawn-1', 'drawn-2', ...Array.from({ length: 8 }, (_, n) => `drawn-${n + 4}`)]);
  for (const text of artLines) {
    assert.equal(again(parseOfficeSavedArt, text), text);
    for (const { version, parse } of OFFICE_RELEASED_ART) {
      const theirs = again(parse, text);
      assert.notEqual(theirs, 'null', `v${version} reads the pictures`);
      assert.equal(again(parseOfficeSavedArt, theirs), theirs, `pictures, as v${version} writes them`);
    }
  }

  // through the store, on real files: ten saves of a layout with every field of round three (a terrace and my desk among
  // them) and of a pictures' file with the pictures for my desk, each a value made anew and saved by a store made anew (the
  // app started again) — the folder never holds more than the two files and their copies
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const name = officeLayoutFileName('1'), artName = officeArtFileName('1');
    // the same line twice over; each shape of desk; the desk cleared, then none; the terrace gone; and back
    const rounds: Array<() => unknown> = [
      () => outdoors(), () => outdoors(), () => outdoors(DESKS[1]), () => outdoors(DESKS[2]), () => outdoors(DESKS[3]),
      () => ({ ...outdoors(), myDesk: { items: [] } }), () => outdoors(null), () => decorated(), () => ({ ...outdoors(), myDesk: awkwardDesk.myDesk }), () => outdoors(),
    ];
    assert.equal(rounds.length, 10);
    for (const [round, make] of rounds.entries()) {
      const whole = make() as OfficeSavedLayout, drawn = [12, 12, 1, 0, 5][round % 5], art = drawn ? deskPictures(drawn) : pictures();
      whole.layout.props[0].x = round % 3; // moved, moved again, put back
      art.colors = art.colors.slice(0, 1 + (round % 2));
      await createOfficeLayoutStore(folder).put('1', whole);
      await createOfficeArtFileStore(folder).put('1', art);
      assert.deepEqual(readdirSync(folder).sort(), [name, lastOf(name), artName, lastOf(artName)].sort(), `save ${round + 1}`);
      assert.deepEqual([asideIn(folder, name), asideIn(folder, artName)], [[], []], `save ${round + 1}: nothing set aside`);
      if (round < 5) assert.ok(readFileSync(join(folder, name), 'utf8').includes('"kind":"terrace"},') && readFileSync(join(folder, name), 'utf8').includes('"myDesk":{"items":['), `save ${round + 1}: the new fields are in the file`);
      if (drawn) assert.equal((JSON.parse(readFileSync(join(folder, artName), 'utf8')) as OfficeSavedArt).deskArts!.length, drawn, `save ${round + 1}`);
    }
    assert.equal(again(parseOfficeSavedLayout, readFileSync(join(folder, name), 'utf8')), readFileSync(join(folder, name), 'utf8'));
    assert.equal(again(parseOfficeSavedArt, readFileSync(join(folder, artName), 'utf8')), readFileSync(join(folder, artName), 'utf8'));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  // a PC on the day it is updated: the file as each released version wrote it — with no copy beside it (1.154.0 and 1.155.0
  // keep none), and with the copy the versions from 1.156.0 on keep. Reading, the first save and the second set nothing aside
  // (the line a released version writes is one this version writes the same)
  for (const { version, parse } of OFFICE_RELEASED_LAYOUT) for (const [what, text] of layouts) for (const copy of [false, true]) {
    const fresh = mkdtempSync(join(tmpdir(), 'bflow-office-'));
    try {
      const name = officeLayoutFileName('1'), file = join(fresh, name), theirs = again(parse, text), label = `${what} (v${version}${copy ? ', with its copy' : ''})`;
      writeFileSync(file, theirs);
      if (copy) writeFileSync(`${file}${KEEP_LAST}`, theirs);
      const store = createOfficeLayoutStore(fresh), read = await store.get('1') as OfficeSavedLayout;
      assert.equal(JSON.stringify(read), theirs, label);
      assert.deepEqual(readdirSync(fresh).sort(), copy ? [name, lastOf(name)] : [name], `${label}: reading`);
      for (const mySeat of [null, read.mySeat]) {
        await store.put('1', { ...read, mySeat });
        assert.deepEqual(readdirSync(fresh).sort(), [name, lastOf(name)], `${label}: saving`);
      }
      assert.equal(readFileSync(file, 'utf8'), theirs, `${label}: saved back as it was`);
      // and the first thing this version adds to it — a terrace, my desk — is saved with nothing set aside either
      const added = JSON.parse(theirs) as Record<string, any>;
      added.layout.rooms[0].kind = 'terrace';
      added.myDesk = DESKS[0];
      for (let n = 0; n < 2; n++) await createOfficeLayoutStore(fresh).put('1', JSON.parse(JSON.stringify(added)));
      assert.deepEqual(readdirSync(fresh).sort(), [name, lastOf(name)], `${label}: a terrace and my desk added`);
      assert.ok(readFileSync(file, 'utf8').endsWith(`,"myDesk":${JSON.stringify(DESKS[0])}}`), label);
    } finally {
      rmSync(fresh, { recursive: true, force: true });
    }
  }
  // the pictures' file the same way
  for (const { version, parse } of OFFICE_RELEASED_ART) for (const [index, text] of artLines.entries()) for (const copy of [false, true]) {
    const fresh = mkdtempSync(join(tmpdir(), 'bflow-office-'));
    try {
      const name = officeArtFileName('1'), file = join(fresh, name), theirs = again(parse, text), label = `pictures ${index + 1} (v${version}${copy ? ', with its copy' : ''})`;
      writeFileSync(file, theirs);
      if (copy) writeFileSync(`${file}${KEEP_LAST}`, theirs);
      const read = await createOfficeArtFileStore(fresh).get('1') as OfficeSavedArt;
      assert.equal(JSON.stringify(read), theirs, label);
      for (let n = 0; n < 2; n++) await createOfficeArtFileStore(fresh).put('1', JSON.parse(theirs));
      await createOfficeArtFileStore(fresh).put('1', { ...read, deskArts: deskPictures(3).deskArts });
      await createOfficeArtFileStore(fresh).put('1', { ...read, deskArts: deskPictures(4).deskArts });
      assert.deepEqual(readdirSync(fresh).sort(), [name, lastOf(name)], `${label}: saved as it was, then with pictures for my desk`);
      assert.equal((JSON.parse(readFileSync(file, 'utf8')) as OfficeSavedArt).deskArts!.length, 4, label);
    } finally {
      rmSync(fresh, { recursive: true, force: true });
    }
  }
});

test('OL-6b: a layout is saved under the name of the account it belongs to, when the screen gives it', async () => {
  const calls: unknown[][] = [], bridge = { officeLayoutGet: async () => null, officeLayoutPut: async (...args: unknown[]) => { calls.push(args); } };
  const deco = { layout: DEFAULT_OFFICE_LAYOUT, mySeat: null };
  await saveOfficeDeco(bridge, deco);
  await saveOfficeDeco(bridge, deco, null, 'u-1');
  assert.deepEqual(calls.map((args) => args.slice(1)), [[], ['u-1']], 'without it the call is the one it always was');
});

// ─── 'Being together' (phase 2): the side that was not chosen, and the table of what this PC has matched with the server ───

const OTHER_ASIDE = '.other-';
const othersIn = (folder: string, name: string) => readdirSync(folder).filter((entry) => entry.startsWith(`${name}${OTHER_ASIDE}`)).sort();

test('OL-9a: the side not chosen is kept beside the file — the file as it is, or the value as the file would be written', async () => {
  const { createOfficeLayoutStore, createOfficeArtFileStore } = await load('electron/officeLayoutStore.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const clock = 1765450000000, name = officeLayoutFileName('1'), file = join(folder, name);
    const store = createOfficeLayoutStore(folder, fs, () => clock), arts = createOfficeArtFileStore(folder, fs, () => clock);
    // no file: nothing would be lost, and nothing is written
    assert.equal(await store.keepOther('1', null), true);
    assert.deepEqual(readdirSync(folder), []);
    // the file as it is, to the letter — a newer version's key and all (this version's reading would drop it)
    const line = `${JSON.stringify(one).slice(0, -1)},"later":{"a":1}}\n`;
    writeFileSync(file, line);
    assert.equal(await store.keepOther('1', null), true);
    assert.deepEqual(othersIn(folder, name), [`${name}${OTHER_ASIDE}${clock}-1`]);
    assert.equal(readFileSync(join(folder, othersIn(folder, name)[0]), 'utf8'), line);
    assert.equal(readFileSync(file, 'utf8'), line, 'the file itself is left as it was');
    // a value from the server: checked, and written as the file would be — with the keys this version knows
    assert.equal(await store.keepOther('1', { ...two, token: 'x' }), true);
    assert.equal(readFileSync(join(folder, `${name}${OTHER_ASIDE}${clock}-2`), 'utf8'), JSON.stringify(two));
    for (const wrong of [undefined, {}, { ...two, version: 2 }, 'x']) assert.equal(await store.keepOther('1', wrong), false);
    assert.equal(othersIn(folder, name).length, 2);
    // the same thing again is there already
    assert.equal(await store.keepOther('1', two), true);
    assert.equal(othersIn(folder, name).length, 2);
    // a save already sent is waited for, so what is kept is what the file holds after it
    const saving = store.put('1', one), keeping_ = store.keepOther('1', null);
    await saving;
    assert.equal(await keeping_, true);
    assert.equal(readFileSync(join(folder, `${name}${OTHER_ASIDE}${clock}-3`), 'utf8'), JSON.stringify(one));
    // the pictures' file by the same rule, under its own name
    const art = { version: 1, avatar: null, arts: [], colors: ['#123456'] };
    assert.equal(await arts.keepOther('1', art), true);
    assert.equal(await arts.keepOther('1', one), false, 'a layout is no pictures file');
    assert.deepEqual(othersIn(folder, officeArtFileName('1')).map((entry) => readFileSync(join(folder, entry), 'utf8')), [JSON.stringify(art)]);
    assert.deepEqual(readdirSync(folder).filter((entry) => entry.endsWith('.tmp')), []);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('OL-9b: the three newest are kept — and neither they nor the five set aside count or remove the other', async () => {
  const { createOfficeLayoutStore } = await load('electron/officeLayoutStore.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    let clock = 1765450000000;
    const store = createOfficeLayoutStore(folder, fs, () => clock), name = officeLayoutFileName('1'), file = join(folder, name);
    for (let round = 1; round <= 6; round++) {
      await store.put('1', moved(round));
      releasedAppSaves(file, '1.155.0');
      clock += 60_000;
    }
    await store.put('1', moved(7));
    const kept = asideIn(folder, name), stranger = join(folder, `${name}${OTHER_ASIDE}mine`);
    assert.equal(kept.length, 5);
    writeFileSync(stranger, 'by hand');
    assert.equal(await store.keepOther('11', moved(99)), true);
    for (let round = 11; round <= 15; round++) { clock += 60_000; assert.equal(await store.keepOther('1', moved(round)), true); }
    const others = othersIn(folder, name).filter((entry) => !entry.endsWith('mine'));
    assert.deepEqual(others.map((entry) => readFileSync(join(folder, entry), 'utf8')), [13, 14, 15].map((round) => JSON.stringify(moved(round))));
    assert.deepEqual(asideIn(folder, name), kept, 'the five set aside are still there');
    assert.equal(readFileSync(stranger, 'utf8'), 'by hand', 'a name that is not one of main\'s is left');
    assert.equal(othersIn(folder, officeLayoutFileName('11')).length, 1, 'another account has its own three');
    // and the other way round: more set aside, the three stay
    releasedAppSaves(file, '1.155.0');
    clock += 60_000;
    await store.put('1', moved(8));
    assert.equal(asideIn(folder, name).length, 5);
    assert.notDeepEqual(asideIn(folder, name), kept);
    assert.deepEqual(othersIn(folder, name).filter((entry) => !entry.endsWith('mine')), others);
    // a clock set back: the one just kept is not the one that goes
    clock = 1;
    assert.equal(await store.keepOther('1', moved(16)), true);
    const after = othersIn(folder, name).filter((entry) => !entry.endsWith('mine')).map((entry) => readFileSync(join(folder, entry), 'utf8'));
    assert.equal(after.length, 3);
    assert.ok(after.includes(JSON.stringify(moved(16))));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('OL-9c: whatever stops the keeping answers false, and leaves the file and the older ones as they were', async () => {
  const { createOfficeLayoutStore } = await load('electron/officeLayoutStore.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const name = officeLayoutFileName('1'), file = join(folder, name);
    await createOfficeLayoutStore(folder).put('1', one);
    assert.equal(await createOfficeLayoutStore(folder, fs, () => 5).keepOther('1', two), true);
    const before = readdirSync(folder).sort();
    const refusals: Fail[] = [
      { open: () => locked('ENOSPC') }, { writeFile: () => locked('ENOSPC') }, { sync: () => locked('EIO') }, { rename: () => locked('EPERM') }, { mkdir: () => locked('EACCES') },
      { readFile: () => locked('EBUSY') },
    ];
    for (const fail of refusals) {
      const store = createOfficeLayoutStore(folder, wrapped([], fail));
      assert.equal(await store.keepOther('1', null), false, Object.keys(fail)[0]);
      assert.deepEqual(readdirSync(folder).sort(), before, Object.keys(fail)[0]);
      assert.equal(readFileSync(file, 'utf8'), JSON.stringify(one));
    }
    // held for a moment only: waited out
    assert.equal(await createOfficeLayoutStore(folder, wrapped([], { rename: (count) => (count === 1 ? locked('EPERM') : undefined) })).keepOther('1', null), true);
    assert.equal(othersIn(folder, name).length, 2);
    // the older ones cannot be listed or removed: what was kept is kept, so the answer is still true
    for (const step of ['readdir', 'unlink'] as const) {
      const store = createOfficeLayoutStore(folder, fs, Date.now, keeping((name_) => name_ === step));
      for (let n = 0; n < 3; n++) assert.equal(await store.keepOther('1', moved(20 + n)), true, step);
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('OL-9d: the table of what is matched — one file per account, written whole, with no copies; a broken one is quietly none', async () => {
  const { createOfficeSyncFileStore } = await load('electron/officeLayoutStore.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const store = createOfficeSyncFileStore(folder), name = officeSyncFileName('1'), file = join(folder, name);
    const table = { ...emptyOfficeSyncFile(), scene: { version: 3, mark: 'aa' }, local: 'bb', pending: ['11111111-2222-4333-8444-555555555555'], desk: { version: 1, mark: 'cc', unsent: { items: [{ kind: 'mug', x: 1, z: 0 }] } } };
    assert.equal(await store.get('1'), null);
    await store.put('1', table);
    await store.put('1', { ...table, local: 'dd', extra: 1 });
    assert.deepEqual(await store.get('1'), { ...table, local: 'dd' });
    assert.equal(await store.get('2'), null, 'another account has its own');
    assert.deepEqual(readdirSync(folder), [name], 'no .last, nothing set aside, and no .tmp left');
    for (const broken of ['{"version":1', 'null', '{"version":2}', '']) {
      writeFileSync(file, broken);
      assert.equal(await store.get('1'), null, broken);
      assert.deepEqual(readdirSync(folder), [name], 'left where it is');
    }
    await store.put('1', table);
    assert.deepEqual([await store.get('1'), readdirSync(folder)], [table, [name]], 'and written over');
    await assert.rejects(store.put('1', { version: 2 }), /맞춤 표/);
    assert.deepEqual(await store.get('1'), table);
    // written whole: under another name first, down to the disk, then renamed — and one that cannot be read is not taken for none
    const log: unknown[][] = [];
    await createOfficeSyncFileStore(folder, wrapped(log)).put('1', table);
    assert.deepEqual(named(log), ['mkdir', 'open', 'writeFile', 'sync', 'close', 'rename']);
    await assert.rejects(createOfficeSyncFileStore(folder, wrapped([], { readFile: () => locked('EBUSY') })).get('1'), /EBUSY/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('OL-9e: the channels — whose it is must match the session; a save that does not say so is as it always was', async () => {
  const { createOfficeLayoutStore, createOfficeArtFileStore, createOfficeSyncFileStore, registerOfficeLayoutIpc, registerOfficeArtIpc, registerOfficeTogetherFilesIpc } = await load('electron/officeLayoutStore.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-'));
  try {
    const handlers = new Map<string, (...args: unknown[]) => Promise<any>>(), session: { origin: { userId: string; epoch: number } | null } = { origin: { userId: '1', epoch: 3 } };
    const ipc = { handle: (name: string, handler: (...args: unknown[]) => Promise<any>) => { assert.equal(handlers.has(name), false); handlers.set(name, handler); } };
    const getSessionOriginOrThrow = () => { if (!session.origin) throw new Error('로그인이 필요합니다'); return session.origin; };
    const layouts = createOfficeLayoutStore(folder), arts = createOfficeArtFileStore(folder), syncs = createOfficeSyncFileStore(folder);
    registerOfficeLayoutIpc({ ipc, getSessionOriginOrThrow, store: layouts });
    registerOfficeArtIpc({ ipc, getSessionOriginOrThrow, store: arts });
    registerOfficeTogetherFilesIpc({ ipc, getSessionOriginOrThrow, layouts, arts, syncs });
    assert.deepEqual([...handlers.keys()].slice(4), ['office-sync-file:get', 'office-sync-file:put', 'office-layout:keep', 'office-art:keep', 'office-layout:saved-at']);
    const call = (name: string, ...args: unknown[]) => handlers.get(name)!(undefined, ...args);
    const art = { version: 1, avatar: null, arts: [], colors: ['#123456'] }, table = emptyOfficeSyncFile();
    // the two saves: without an `as` as before, with the session's own it goes through, with anyone else's nothing is written
    await call('office-layout:put', one, 3);
    await call('office-art:put', art, 3);
    for (const as of ['2', '', null, 1]) {
      await assert.rejects(call('office-layout:put', two, 3, as), /세션/, String(as));
      await assert.rejects(call('office-art:put', { ...art, colors: [] }, 3, as), /세션/, String(as));
    }
    assert.deepEqual([await call('office-layout:get', 3), await call('office-art:get', 3)], [one, art]);
    await call('office-layout:put', two, 3, '1');
    await call('office-art:put', { ...art, colors: [] }, 3, '1');
    assert.deepEqual([await call('office-layout:get', 3), (await call('office-art:get', 3)).colors], [two, []]);
    // the new ones always say whose, and the epoch comes last
    assert.equal(await call('office-sync-file:get', '1', 3), null);
    await call('office-sync-file:put', table, '1', 3);
    assert.deepEqual(await call('office-sync-file:get', '1', 3), table);
    assert.equal(await call('office-layout:saved-at', '1', 3), statSync(join(folder, officeLayoutFileName('1'))).mtime.toISOString());
    assert.deepEqual([await call('office-layout:keep', null, '1', 3), await call('office-art:keep', art, '1', 3)], [true, true]);
    const before = readdirSync(folder).sort();
    for (const [as, epoch] of [['2', 3], [undefined, 3], ['1', 2], ['1', undefined]] as const) {
      await assert.rejects(call('office-sync-file:get', as, epoch), /세션/);
      await assert.rejects(call('office-sync-file:put', { ...table, local: 'x' }, as, epoch), /세션/);
      await assert.rejects(call('office-layout:saved-at', as, epoch), /세션/);
      assert.equal(await call('office-layout:keep', one, as, epoch), false, 'not kept, so the page does not write over anything');
      assert.equal(await call('office-art:keep', null, as, epoch), false);
    }
    // a development run never writes the table: what it changed stays a file the app does not know, and the owner is asked
    const dev = new Map<string, (...args: unknown[]) => Promise<any>>();
    registerOfficeTogetherFilesIpc({ ipc: { handle: (name: string, handler: (...args: unknown[]) => Promise<any>) => { dev.set(name, handler); } }, getSessionOriginOrThrow, layouts, arts, syncs, canWrite: false });
    await assert.rejects(dev.get('office-sync-file:put')!(undefined, { ...table, local: 'x' }, '1', 3), /개발 실행/);
    assert.deepEqual(await dev.get('office-sync-file:get')!(undefined, '1', 3), table);
    session.origin = null;
    assert.equal(await call('office-layout:keep', one, '1', 3), false);
    assert.deepEqual(readdirSync(folder).sort(), before);
    // an answer whose session changed while the file was read is dropped
    for (const channel of ['office-sync-file:get', 'office-layout:saved-at']) {
      session.origin = { userId: '1', epoch: 3 };
      const reading = call(channel, '1', 3);
      session.origin = { userId: '2', epoch: 4 };
      await assert.rejects(reading, /폐기/, channel);
    }
    // no file of this account: no time
    assert.equal(await call('office-layout:saved-at', '2', 4), null);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  const main = readFileSync(new URL('../electron/main.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(main, /const officeSyncs = createOfficeSyncFileStore\(getDataPath\(\)\);\nregisterOfficeTogetherFilesIpc\(\{ ipc: ipcMain, getSessionOriginOrThrow, layouts: officeLayouts, arts: officeArts, syncs: officeSyncs, canWrite: officeMayWrite\(app\.isPackaged\) \}\);/);
});
