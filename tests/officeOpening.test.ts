import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_REASK_MS, officeMembersFrom, openOffice, reaskOffice } from '../src/features/office/officeOpening.ts';
import type { OfficeBridge, OfficeOpened, OfficeOpening } from '../src/features/office/officeOpening.ts';
import { OFFICE_AVATAR_H, OFFICE_AVATAR_W } from '../src/shared/officeArt.ts';
import { OFFICE_ACCESS_CLOSED } from '../src/shared/officeTogether.ts';
import type { OfficeAccess, OfficeAnswer, OfficeSyncAnswer, OfficeSyncHave } from '../src/shared/officeTogether.ts';
import { LABEL_CHAIR, decoratedOffice, labelOf } from './helpers/officeTogetherWorld.ts';

// Opening the office: the owner from the files of this PC without waiting for anybody, a guest from the shared office without touching the
// layout file of this PC. The sync itself is tested in officeSceneSync.test.ts; here is only what ties it to the files and the screen.

const ACCESS: OfficeAccess = { ...OFFICE_ACCESS_CLOSED, allowed: true, owner: true, canSave: true, people: ['owner-1', 'guest-1', 'guest-2'] };
const GUEST: OfficeAccess = { ...ACCESS, owner: false };
const settle = async (): Promise<void> => { for (let n = 0; n < 6; n++) await new Promise((done) => { setImmediate(done); }); };
const later = <T>() => { let give!: (value: T) => void; const promise = new Promise<T>((done) => { give = done; }); return { promise, give }; };

/** A PC: its files and everything that was asked of the bridge, in order. */
function pc(layout: object | null = null, given: { version: number; label: string } | null = null) {
  let shared = given && { version: given.version, layout: decoratedOffice(given.label).layout as unknown };
  const calls: string[] = [], files: Record<string, unknown> = { layout, art: null, sync: null };
  const answer = (have: OfficeSyncHave): OfficeAnswer<OfficeSyncAnswer> => ({
    ok: true,
    value: {
      access: GUEST, arts: { now: {}, changed: [] }, people: { now: {}, desks: {}, avatars: {} },
      scene: !shared ? { version: 0, format: 0, savedAt: null, mine: false }
        : { version: shared.version, format: 1, savedAt: '2026-12-14T06:20:00.000Z', mine: false, ...(have.scene === shared.version ? {} : { layout: structuredClone(shared.layout) }) },
      chat: have.chat === undefined ? null : { day: '2026-12-14', lines: [] },
    },
  });
  const at = {
    calls, files, asked: [] as OfficeSyncHave[], server: (have: OfficeSyncHave) => Promise.resolve(answer(have)), writing: null as Promise<void> | null,
    answer,
  };
  const read = (what: string) => async () => { calls.push(`read ${what}`); return structuredClone(files[what]); };
  const write = (what: string) => async (value: unknown) => { calls.push(`write ${what}`); const copy = structuredClone(value); if (at.writing) await at.writing; files[what] = copy; };
  const plain: OfficeBridge = { officeLayoutGet: read('layout'), officeArtGet: read('art'), officeLayoutPut: write('layout'), officeArtPut: write('art') };
  const bridge: OfficeBridge = {
    ...plain,
    officeSceneSync: (have) => { calls.push('sync'); at.asked.push(structuredClone(have)); return at.server(have); },
    officeSceneSave: async (save) => { calls.push('save scene'); shared = { version: save.expected + 1, layout: structuredClone(save.layout) }; return { ok: true, value: { version: shared.version, savedAt: '2026-12-14T07:00:00.000Z', arts: {} } }; },
    officeMeSave: async (part) => { calls.push(`save ${part}`); return { ok: true, value: { version: 1 } }; },
    officeSyncFileGet: read('sync'), officeSyncFilePut: write('sync'), officeLayoutKeep: async () => true, officeArtKeep: async () => true, officeLayoutSavedAt: async () => null,
  };
  return { ...at, at, plain, bridge, shared: () => shared, wrote: (what: string) => calls.filter((call) => call === `write ${what}`).length };
}
const opening = (bridge: OfficeBridge, more: Partial<OfficeOpening> = {}): OfficeOpening =>
  ({ bridge, me: 'owner-1', owner: true, canEdit: true, access: ACCESS, onNote: () => {}, onArtNote: () => {}, ...more });
const guest = (bridge: OfficeBridge, more: Partial<OfficeOpening> = {}): OfficeOpening => opening(bridge, { me: 'guest-1', owner: false, canEdit: false, access: GUEST, ...more });
const label = (opened: { deco: { getState(): { deco: { layout: unknown } } } }): string => labelOf(opened.deco.getState().deco.layout);

test('the owner opens from the files of this PC, however slow or broken the server is, and opening and leaving write no office file', async () => {
  for (const server of [() => new Promise<never>(() => {}), async () => ({ ok: false, why: 'offline', message: '' }) as const, () => Promise.reject(new Error('gone'))]) {
    const here = pc(decoratedOffice('mine'));
    here.at.server = server;
    const opened = await openOffice(opening(here.bridge));
    assert.deepEqual([label(opened), opened.failed, opened.sync !== null], ['mine', false, true]);
    await settle();
    opened.dispose();
    await settle();
    assert.deepEqual([here.wrote('layout'), here.wrote('art')], [0, 0]);
  }
});

test('the desk-fun calls (doodle, sticky, loose thing) reach the bridge with the account the screen knows, and a program without them just cannot do them', async () => {
  for (const there of [true, false]) {
    const here = pc(null, { version: 1, label: 'shared' }), got: unknown[][] = [], paper = { id: 'n1', by: 'guest-1', text: 'hi', color: 'pink', at: '2026-12-16T00:00:00.000Z' };
    here.at.server = async (have) => { const answer = here.answer(have); return !answer.ok ? answer : { ok: true, value: { ...answer.value, doodles: { now: {}, changed: {} }, stickies: { now: {}, changed: {} }, loose: [] } }; };
    const bridge: OfficeBridge = !there ? here.bridge : {
      ...here.bridge,
      officeDoodleSave: async (...args) => { got.push(['doodle', ...args]); return { ok: true, value: { version: 1, at: null } }; }, officeStickyAdd: async (...args) => { got.push(['add', ...args]); return { ok: true, value: paper }; },
      officeStickyRemove: async (...args) => { got.push(['remove', ...args]); return { ok: true, value: { id: args[0] } }; }, officeLooseSet: async (...args) => { got.push(['loose', ...args]); return { ok: true, value: { ok: true } }; },
    };
    const opened = await openOffice(guest(bridge)), sync = opened.sync!;
    await settle();
    const said = [await sync.eraseDoodle('owner-1'), await sync.stick('owner-1', 'hi', 'pink'), await sync.unstick('n1'), await sync.setLoose(['owner-1', 'mug', 1, 2], { x: 3, z: 4 })];
    assert.deepEqual(said.map((text) => text === ''), [there, there, there, there]);
    assert.deepEqual(got, there ? [['doodle', 'owner-1', 0, null, 'guest-1'], ['add', 'owner-1', got[1]?.[2], 'hi', 'pink', 'guest-1'], ['remove', 'n1', 'guest-1'], ['loose', ['owner-1', 'mug', 1, 2], { x: 3, z: 4 }, 'guest-1']] : []);
    opened.dispose();
    await settle();
  }
});

test('without the together bridge or a saving app the owner has the office of before: same calls in the same order, nothing else', async () => {
  for (const more of [{ access: null }, { access: { ...ACCESS, canSave: false } }, { access: ACCESS, plain: true }]) {
    const here = pc(decoratedOffice('mine')), notes: string[] = [];
    const opened = await openOffice(opening('plain' in more ? here.plain : here.bridge, { access: more.access, onNote: (text) => notes.push(text) }));
    assert.equal(opened.sync, null);
    opened.deco.setOn(true);
    opened.deco.setSeatName(LABEL_CHAIR, 'changed');
    assert.deepEqual(here.calls, ['read layout', 'read art', 'write layout'], 'the save leaves in the very press that made it');
    await settle();
    opened.desk.add('mug', 1);
    await settle();
    // (while nobody knows who may come in, the sync table is looked at; with nothing in it nothing is written)
    assert.deepEqual([here.calls.filter((call) => call !== 'read sync').slice(3), notes, here.wrote('sync')], [['write layout'], ['', ''], 0]);
    assert.equal(labelOf((here.files.layout as { layout: unknown }).layout), 'changed');
    const calls = here.calls.length;
    assert.equal(here.calls.includes('read sync'), more.access === null);
    opened.dispose();
    await settle();
    assert.equal(here.calls.length, calls);
  }
});

test('an access answer that comes late joins the office that is already open, and what was changed meanwhile is nobody else’s file', async () => {
  const here = pc(decoratedOffice('start')), before = await openOffice(opening(here.bridge));
  await settle();
  before.sync!.upload();
  await settle();
  before.dispose();
  await settle();

  const opened = await openOffice(opening(here.bridge, { access: null }));
  assert.equal(opened.sync, null);
  opened.deco.setOn(true); opened.deco.setSeatName(LABEL_CHAIR, 'newer'); opened.deco.setOn(false);
  await settle();
  const sync = opened.join(ACCESS);
  assert.ok(sync);
  assert.equal(opened.join(ACCESS), sync, 'once');
  await settle();
  assert.deepEqual([sync.getState().ask, label(opened)], [null, 'newer'], 'nothing is asked and nothing is taken');
  opened.dispose();
});

test('decorated and left before the access answer came: the next opening sends it without asking; a file somebody else changed is still asked about', async () => {
  const rename = (opened: OfficeOpened, to: string) => { opened.deco.setOn(true); opened.deco.setSeatName(LABEL_CHAIR, to); opened.deco.setOn(false); };
  for (const how of ['left at leisure', 'left at once', 'twice', 'another hand']) {
    const here = pc(decoratedOffice('start')), before = await openOffice(opening(here.bridge));
    await settle();
    before.sync!.upload();
    await settle();
    before.dispose();
    await settle();
    if (how === 'another hand') here.files.layout = decoratedOffice('older app');
    const table = structuredClone(here.files.sync);

    const alone = await openOffice(opening(here.bridge, { access: null }));
    rename(alone, 'alone');
    if (how !== 'left at once') await settle();
    if (how === 'twice') { rename(alone, 'alone two'); await settle(); }
    alone.dispose();
    const again = await openOffice(opening(here.bridge));
    await settle();
    const at = again.sync!.getState(), wants = how === 'twice' ? 'alone two' : 'alone';
    assert.equal(label(again), wants, how);
    if (how === 'another hand') assert.deepEqual([at.ask !== null, at.save, here.files.sync], [true, 'stuck', table], how);
    else assert.deepEqual([at.ask, at.save, labelOf(here.shared()!.layout)], [null, 'saved', wants], how);
    again.dispose();
    await settle();
  }
});

test('a guest waits for the shared office and never touches the layout file of this PC', async () => {
  const here = pc(decoratedOffice('not this one'), { version: 4, label: 'shared' }), wait = later<OfficeAnswer<OfficeSyncAnswer>>();
  here.at.server = () => wait.promise;
  let done = false;
  const promise = openOffice(guest(here.bridge)).then((opened) => { done = true; return opened; });
  await settle();
  assert.equal(done, false);
  wait.give(here.answer({ scene: 0, pending: [], arts: {}, people: {} }));
  const opened = await promise;
  assert.deepEqual([label(opened), opened.failed], ['shared', false]);
  opened.deco.setOn(true);
  assert.equal(opened.deco.getState().edit.on, false, 'a guest cannot decorate');
  opened.desk.add('mug', 1);
  await settle();
  opened.dispose();
  await settle();
  assert.equal(here.calls.filter((call) => call.endsWith('layout')).length, 0);

  // coming back: the office of a moment ago first, then only what changed
  here.at.server = () => new Promise(() => {});
  const again = await openOffice(guest(here.bridge));
  assert.equal(label(again), 'shared');
  assert.deepEqual(again.desk.getState().items.map(({ kind }) => kind), ['mug']);
  await settle();
  assert.equal(here.asked.at(-1)!.scene, 4, 'the number it already has');
  again.dispose();
  // another account does not get that copy
  const other = openOffice(guest(here.bridge, { me: 'guest-2' }));
  assert.equal(await Promise.race([other.then(() => 'opened'), settle().then(() => 'waiting')]), 'waiting');
});

test('a guest who gets nothing is told so instead of shown an empty office, and nothing throws', async () => {
  const here = pc(null, null);
  here.at.server = async () => ({ ok: false, why: 'offline', message: '' });
  const opened = await openOffice(guest(here.bridge, { me: 'guest-9' }));
  assert.deepEqual([opened.failed, opened.sync?.getState().phase], [true, 'failed']);
  opened.dispose();
  assert.equal((await openOffice(guest(here.plain, { me: 'guest-9' }))).failed, true, 'an old app has nothing to ask with');
});

test('the first question waits for what it is told to wait for and carries its number; the owner is open long before', async () => {
  const here = pc(decoratedOffice('mine')), joined = later<number | undefined>(), pages: string[] = [];
  const opened = await openOffice(opening(here.bridge, { beforeSync: () => joined.promise, onChat: (page) => pages.push(page.day) }));
  await settle();
  assert.deepEqual([here.asked.length, label(opened)], [0, 'mine']);
  joined.give(12);
  await settle();
  assert.deepEqual([here.asked.map(({ chat }) => chat), pages], [[12], ['2026-12-14']]);
  opened.dispose();
  // what it waits for may fail; leaving before it is done asks nothing
  const lost = pc(decoratedOffice('mine')), open = await openOffice(opening(lost.bridge, { beforeSync: () => Promise.reject(new Error('no')) }));
  await settle();
  assert.deepEqual(lost.asked.map(({ chat }) => chat), [undefined]);
  open.dispose();
  const left = pc(decoratedOffice('mine')), slow = later<number | undefined>(), gone = await openOffice(opening(left.bridge, { beforeSync: () => slow.promise }));
  gone.dispose(); slow.give(1);
  await settle();
  assert.equal(left.asked.length, 0);
});

test('while a received office is being written, decorating does not start and a touch of my desk is written after it, not over it', async () => {
  const here = pc(null, { version: 2, label: 'shared' }), disk = later<void>();
  here.at.writing = disk.promise;
  const opened = await openOffice(opening(here.bridge));
  await settle();
  assert.deepEqual([here.wrote('art'), here.wrote('layout')], [1, 0], 'the drawings go first');
  opened.deco.setOn(true);
  assert.equal(opened.deco.getState().edit.on, false);
  opened.desk.add('mug', 1);
  assert.equal(here.wrote('layout'), 0);
  here.at.writing = null; disk.give();
  await settle();
  assert.equal(label(opened), 'shared');
  const saved = here.files.layout as { layout: unknown; myDesk?: { items: unknown[] } };
  assert.deepEqual([labelOf(saved.layout), saved.myDesk?.items.length], ['shared', 1]);
  opened.deco.setOn(true);
  assert.equal(opened.deco.getState().edit.on, true);
  opened.dispose();
});

test('an edit made in the last moment before leaving is known as mine when the office is opened again', async () => {
  const here = pc(decoratedOffice('start')), first = await openOffice(opening(here.bridge));
  await settle();
  first.sync!.upload();
  await settle();
  first.deco.setOn(true); first.deco.setSeatName(LABEL_CHAIR, 'at last');
  first.dispose();
  await settle();
  const again = await openOffice(opening(here.bridge));
  await settle();
  assert.deepEqual([label(again), again.sync!.getState().ask, again.sync!.getState().save], ['at last', null, 'saved']);
  again.dispose();
});

test('the people on the stage: allowed, on the team, not me, with the name of the team list; the same character is the same picture', () => {
  const users = [{ id: 'owner-1', name: '가나' }, { id: 'guest-1', name: '다라' }, { id: 'stranger', name: '마바' }];
  const pose = Buffer.alloc(OFFICE_AVATAR_W * OFFICE_AVATAR_H * 4).toString('base64'), avatar = { D: pose, U: pose, L: pose, R: pose } as never;
  const people = new Map([['guest-1', { desk: { items: [] }, avatar }], ['stranger', { desk: null, avatar: null }]]);
  const of = () => officeMembersFrom(ACCESS.people, users, people, 'owner-1');
  assert.deepEqual(of().map(({ id, name }) => [id, name]), [['guest-1', '다라']]);
  assert.equal(of()[0].avatar, of()[0].avatar);
  assert.deepEqual(officeMembersFrom([], users, people, 'owner-1'), []);
});

test('cut off: asked again after 30 seconds, 2 minutes and 10 minutes, then no more; reached or left, it stops', async () => {
  const run = async (reachedAt: number, stopAt = Infinity) => {
    let timer: { run: () => void; ms: number } | null = null;
    const waits: number[] = [];
    const stop = reaskOffice(async () => waits.length >= reachedAt, { setTimeout: (go, ms) => { timer = { run: go, ms }; return timer; }, clearTimeout: () => { timer = null; } });
    for (let n = 0; n < 6 && timer; n++) {
      if (waits.length === stopAt) { stop(); break; }
      const now: { run: () => void; ms: number } = timer;
      timer = null; waits.push(now.ms); now.run();
      await settle();
    }
    return [waits, timer] as const;
  };
  assert.deepEqual(await run(Infinity), [[...OFFICE_REASK_MS], null]);
  assert.deepEqual(await run(2), [[30_000, 120_000], null]);
  assert.deepEqual(await run(Infinity, 1), [[30_000], null]);
});
