/**
 * The office seen together: what is saved, what is taken, what is asked (src/features/office/domain/officeSceneSync.ts).
 *
 * The owner spent days on his office. So most of this file asks one question in many ways: can a layout disappear without having been put
 * aside? The small world (a server with the real rules, PCs with a disk, a wire that loses answers, an app that dies between two writes) is
 * tests/helpers/officeTogetherWorld.ts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OFFICE_SYNC_NOTES, decideOfficeScene } from '../src/features/office/domain/officeSceneSync.ts';
import type { OfficeSceneCase, OfficeSceneVerdict } from '../src/features/office/domain/officeSceneSync.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeSavedLayout } from '../src/shared/officeLayout.ts';
import type { OfficeSavedArt } from '../src/shared/officeArt.ts';
import { OFFICE_SCENE_FORMAT } from '../src/shared/officeTogether.ts';
import { togetherAvatar, togetherCases, togetherDeskArt } from './fixtures/office/together-cases.ts';
import { OFFICE_RELEASED_ART, OFFICE_RELEASED_LAYOUT } from './helpers/officeReleased.ts';
import { FakeOfficeServer, LABEL_CHAIR, Pc, World, WorldClock, decoratedOffice, labelOf, randomDays, randomDesks } from './helpers/officeTogetherWorld.ts';
import type { App, ServerCall } from './helpers/officeTogetherWorld.ts';

const OWNER = 'owner-1', GUEST = 'guest-1';
const SECOND = 1_000, MINUTE = 60 * SECOND;
/** A desk or a character goes up this long after the last change. */
const DESK_WAIT = 4 * SECOND;
const read = <T>(text: string | null): T => JSON.parse(text!) as T;
const diskLabel = (pc: Pc): string => labelOf(read<OfficeSavedLayout>(pc.disk.layout).layout);
const keptLabels = (pc: Pc): string[] => pc.disk.others.layout.map((text) => labelOf(read<OfficeSavedLayout>(text).layout));
const serverLabel = (world: World): string => labelOf(world.fake.row?.layout);

/** The owner's PC with an office on disk, opened and uploaded. */
async function together(label = 'one') {
  const world = new World(OWNER), pc = new Pc(world);
  pc.disk.layout = JSON.stringify(decoratedOffice(label));
  const app = await pc.open();
  app.sync.upload();
  await world.settle();
  assert.equal(world.fake.row?.version, 1);
  return { world, pc, app };
}
/** Another PC of the owner that has the office as it is now. */
async function another(world: World): Promise<{ pc: Pc; app: App }> {
  const pc = new Pc(world), app = await pc.open();
  assert.equal(app.label(), serverLabel(world));
  return { pc, app };
}
/** An edit that reached the server. */
async function saved(app: App, label: string): Promise<void> { await app.edit(label); await app.pc.world.pass(10 * SECOND); assert.equal(serverLabel(app.pc.world), label); }
/** Somebody else's hand on the file: an installed older version reads it, changes it and writes it back. */
function olderVersionEdits(pc: Pc, label: string): void {
  const layout = OFFICE_RELEASED_LAYOUT[OFFICE_RELEASED_LAYOUT.length - 1].parse(read(pc.disk.layout)) as OfficeSavedLayout;
  layout.layout.props.find((prop) => prop.id === LABEL_CHAIR)!.seat = { name: label };
  pc.disk.layout = JSON.stringify(layout);
}

const MUG = { kind: 'mug', x: 0, z: 0 } as const, POT = { kind: 'pot', x: 3, z: 1 } as const;
type Desk = { items: { kind: string }[]; arts?: { id: string }[] } | null;
const deskOf = (world: World, id: string): string[] => (world.fake.people.get(id)?.desk as Desk)?.items.map((item) => item.kind) ?? [];
const onDesk = (app: App): string[] => app.desk.getState().items.map((item) => item.kind);
const putOn = async (app: App, ...items: { kind: string; x: number; z: number }[]): Promise<void> => {
  app.desk.receive({ items });
  if (app.pc.isOwner) await app.pc.write(app, 'layout', { ...read<OfficeSavedLayout>(app.pc.disk.layout), myDesk: { items } });
  app.sync.deskChanged();
  await app.pc.world.settle();
};

// ─── the rules of the server, and of the decision ───

test('the server of this world keeps the same table of rules as the SQL and the preview', () => {
  const server = new FakeOfficeServer(OWNER, new WorldClock().now), heard: string[] = [];
  const people = { owner: { id: OWNER, name: '주인' }, alice: { id: 'a-1', name: '가' }, bob: { id: 'b-1', name: '나' }, admin: { id: 'z-1', name: '다' } };
  server.users = new Set(Object.values(people).map(({ id }) => id));
  server.onSignal = (what) => { heard.push(what); };
  const why = { PT409: ['conflict'], '22023': ['refused'], '42501': ['denied', 'sign-in'] };
  let ran = 0;
  for (const chapter of togetherCases(people)) for (const step of chapter.steps) {
    if ('wait' in step || step.call.startsWith('chat')) continue;
    const args = step.args?.() ?? [];
    if (step.call === 'sync' && typeof args[0] === 'object' && args[0] !== null && 'chat' in args[0]) continue;
    const id = step.who === 'stranger' ? 'nobody' : people[step.who].id, answer = server.call(id, step.call as ServerCall, ...args), where = `${chapter.title} / ${step.what}`;
    ran++;
    if (step.fails) {
      assert.equal(answer.ok, false, where);
      if (!answer.ok) { assert.ok(why[step.fails.code].includes(answer.why), where); if (step.fails.says) assert.equal(answer.message, step.fails.says, where); }
    } else {
      assert.equal(answer.ok, true, `${where}: ${answer.ok ? '' : answer.message}`);
      if (answer.ok) step.see?.(answer.value);
    }
    assert.deepEqual(heard.splice(0), step.signals ?? [], where);
  }
  assert.ok(ran > 60, `${ran} steps ran`);
});

test('the decision, line by line', () => {
  const at: OfficeSceneCase = {
    server: 5, serverMark: 'server', synced: 5, syncedMark: 'synced', localMark: 'here', here: 'here', mine: false,
    opened: { stored: true, writable: true, known: true }, isDefault: false, editing: false,
  };
  const lines: [string, Partial<OfficeSceneCase>, OfficeSceneVerdict][] = [
    ['0 the layout file could not be read', { opened: { stored: true, writable: false, known: true } }, 'show-only'],
    ['0 neither file could be read', { opened: { stored: false, writable: false, known: false } }, 'show-only'],
    ['0 only the drawings could not be read: the screen still writes the layout file, so nothing is put on it', { opened: { stored: true, writable: true, known: false }, here: 'server', server: 6 }, 'keep'],
    ['0 and nothing was ever uploaded', { server: 0, opened: { stored: true, writable: false, known: true } }, 'keep'],
    ['1 nothing was ever uploaded', { server: 0, serverMark: null, synced: 0, syncedMark: null }, 'keep'],
    ['1 the server was emptied after we had synced', { server: 0, serverMark: null }, 'keep'],
    ['2 the same content', { here: 'server' }, 'number'],
    ['2 the same content under a new number', { here: 'server', server: 9 }, 'number'],
    ['2 the same number: no body came, our own mark tells', { serverMark: null, here: 'synced' }, 'number'],
    ['2 another number and no body: our own mark tells nothing', { serverMark: null, here: 'synced', server: 6, mine: true, localMark: 'x' }, 'ask'],
    ['3 no layout on this PC', { opened: { stored: false, writable: true, known: true } }, 'take'],
    ['3 the layout of the first day, never synced here', { isDefault: true, synced: 0, syncedMark: null }, 'take'],
    ['3 the layout of the first day, put there by something else', { isDefault: true, localMark: 'other' }, 'take'],
    ['3 "back to the first layout" pressed in this app is an edit', { isDefault: true }, 'send'],
    ['3 while decorating nothing is swapped', { opened: { stored: false, writable: true, known: true }, editing: true }, 'keep'],
    ['4 untouched here, changed there', { here: 'synced', localMark: 'synced', server: 6 }, 'take'],
    ['4 while decorating', { here: 'synced', localMark: 'synced', server: 6, editing: true }, 'keep'],
    ['4 untouched here, and the change there is my own lost save: this PC is newer', { here: 'synced', localMark: 'synced', server: 6, mine: true }, 'send'],
    ['4 a number that went back (the server was restored)', { here: 'synced', localMark: 'synced', server: 3 }, 'take'],
    ['5 an unsent edit of this app', {}, 'send'],
    ['5 an unsent edit on top of my own lost save', { server: 6, mine: true }, 'send'],
    ['5 sending does not wait for decorating to end', { editing: true }, 'send'],
    ['6 an unsent edit, and somebody else changed the server', { server: 6 }, 'ask'],
    ['6 a file this app did not write', { localMark: 'other' }, 'ask'],
    ['6 a file this app did not write, even if the last save was mine', { localMark: 'other', server: 6, mine: true }, 'ask'],
    ['6 two offices that never met', { synced: 0, syncedMark: null, localMark: 'here' }, 'ask'],
  ];
  for (const [line, change, verdict] of lines) assert.equal(decideOfficeScene({ ...at, ...change }), verdict, line);
});

// ─── (a) the owner's real shape ───

test('an office decorated before today is uploaded only when the owner says so, and opening it again is quiet', async () => {
  const world = new World(OWNER), pc = new Pc(world), before = JSON.stringify(decoratedOffice('mine'));
  pc.disk.layout = before;
  let app = await pc.open();
  await world.pass(10 * MINUTE);
  assert.deepEqual([pc.count('scene_save'), pc.count('me_save'), pc.wrote], [0, 0, []], 'nothing leaves and nothing is written before the owner presses the button');
  assert.deepEqual([app.state().phase, app.state().upload, app.state().save, app.state().ask], ['ready', 'ready', 'none', null]);
  app.sync.upload();
  await world.settle();
  const up = world.fake.row!.layout as unknown as OfficeLayout;
  assert.equal(labelOf(up), 'mine');
  assert.deepEqual(up.props.filter((prop) => prop.seat?.owner).map((prop) => [prop.id, prop.seat!.owner]), [['p-34', OWNER]], 'my old seat went up as mine');
  assert.deepEqual([app.state().version, app.state().save, app.state().upload, app.state().note], [1, 'saved', 'done', '']);
  assert.deepEqual((world.fake.people.get(OWNER)!.desk as { items: unknown[] }).items.length, 2, 'and what is on my desk');
  assert.equal(pc.disk.layout, before, 'the file on the PC is not touched by uploading');

  const saves = pc.count('scene_save'), table = pc.disk.sync;
  for (let time = 0; time < 2; time++) {
    app = await pc.open();
    await world.pass(MINUTE);
    assert.deepEqual([app.state().ask, app.state().save, app.label()], [null, 'saved', 'mine']);
  }
  assert.deepEqual([pc.count('scene_save'), pc.count('me_save')], [saves, 1], 'the same thing is not sent again');
  assert.deepEqual([pc.disk.layout, pc.disk.sync, pc.kept], [before, table, []]);
  assert.deepEqual((pc.sent('sync').at(-1)![0] as { scene: number }).scene, 1, 'and its body was not asked for');
});

test('an older version changed the file: both offices stay and the owner is asked', async () => {
  const { world, pc, app } = await together('mine');
  app.close();
  olderVersionEdits(pc, 'by the older version');
  const file = pc.disk.layout, again = await pc.open();
  await world.pass(MINUTE);
  const { ask, save } = again.state();
  assert.ok(ask, 'asked');
  assert.deepEqual([ask.here.props, ask.there.props, save], [42, 42, 'stuck']);
  assert.deepEqual([again.label(), pc.disk.layout, serverLabel(world), pc.count('scene_save')], ['by the older version', file, 'mine', 1]);
});

test('a file somebody else changed before the first upload: uploading makes it mine, and what is decorated next goes by itself', async () => {
  const world = new World(OWNER), pc = new Pc(world);
  pc.disk.layout = JSON.stringify(decoratedOffice('one'));
  let app = await pc.open();
  await app.edit('two');
  app.close();
  olderVersionEdits(pc, 'by the older version');
  app = await pc.open();
  app.sync.upload();
  await world.settle();
  assert.equal(serverLabel(world), 'by the older version');
  await saved(app, 'three');
  assert.deepEqual([app.state().ask, app.state().save], [null, 'saved']);
  app = await pc.open();
  assert.deepEqual([app.state().ask, app.state().save, app.label()], [null, 'saved', 'three']);
});

test('the file is gone: the office comes back from the server — drawings first, the layout next, the table last', async () => {
  const world = new World(OWNER), pc = new Pc(world);
  pc.disk.layout = JSON.stringify(decoratedOffice('mine'));
  let app = await pc.open();
  const art = await app.tile(90);
  app.sync.upload();
  await world.settle();
  assert.deepEqual([...world.fake.arts.keys()], [art]);
  app.close();
  for (const gone of [['layout'], ['layout', 'art'], ['layout', 'art', 'sync']] as const) {
    for (const what of gone) pc.disk[what] = null;
    pc.wrote.length = 0;
    app = await pc.open();
    assert.deepEqual([app.label(), app.state().ask, app.state().save], ['mine', null, 'saved'], gone.join());
    assert.deepEqual(pc.wrote.slice(0, 2), ['art', 'layout'], gone.join());
    // (the table already says so when only the office was gone)
    assert.equal(pc.wrote.indexOf('sync') > 1 || (gone.length < 3 && !pc.wrote.includes('sync')), true, gone.join());
    assert.equal(diskLabel(pc), 'mine');
    assert.equal(read<OfficeSavedArt>(pc.disk.art).arts[0].id, art);
    assert.equal(app.layout().rooms[0].pattern?.art, art);
    assert.deepEqual(app.desk.getState().items.length, 2, 'my desk came back too');
    app.close();
  }
  assert.equal(pc.count('scene_save'), 1, 'the empty PC never overwrote the server');
  const other = await another(world);
  assert.equal(other.app.deco.getState().deco.mySeat, 'p-34', 'a new PC knows my seat from the layout');
});

// ─── receiving ───

test('another PC decorated: an untouched office follows quietly; while decorating it waits', async () => {
  const { world, pc, app } = await together(), b = await another(world);
  await saved(b.app, 'two');
  app.sync.signal();
  await world.pass(299);
  assert.equal(app.label(), 'one');
  await world.pass(1);
  assert.deepEqual([app.label(), diskLabel(pc), app.state().ask, app.state().save], ['two', 'two', null, 'saved']);
  assert.deepEqual(pc.kept, [], 'what was here had been on the server');

  await app.decorate(true);
  await saved(b.app, 'three');
  app.sync.signal();
  await world.pass(MINUTE);
  assert.deepEqual([app.label(), diskLabel(pc)], ['two', 'two'], 'not under the hands');
  await app.decorate(false);
  assert.deepEqual([app.label(), diskLabel(pc)], ['three', 'three']);
  assert.equal(pc.count('scene_save'), 1);
});

test('the office here is gone but its drawings are not: the ones the server never had are put aside before its own arrive', async () => {
  const { world, pc, app } = await together(), shared = await app.tile(10);
  await world.pass(10 * SECOND);
  app.close();
  const art = read<OfficeSavedArt>(pc.disk.art);
  pc.disk.layout = null;
  let again = await pc.open();
  assert.deepEqual([again.label(), pc.disk.others.art], ['one', []], 'the server has them all: nothing to put aside');
  again.close();
  const mine = JSON.stringify({ ...art, arts: [...art.arts, { id: 'art-f11-9', data: art.arts[0].data.replace(/^..../, 'AAAA') }] });
  pc.disk.layout = null; pc.disk.art = mine;
  again = await pc.open();
  assert.deepEqual([again.label(), read<OfficeSavedArt>(pc.disk.art).arts.map(({ id }) => id), pc.disk.others.art], ['one', [shared], [mine]]);
});

test('ten signals are one read, and a signal that arrives while saving is read after the answer', async () => {
  const { world, pc, app } = await together(), before = pc.count('sync');
  for (let n = 0; n < 10; n++) app.sync.signal();
  await world.pass(300);
  assert.equal(pc.count('sync'), before + 1);
  // the echo of my own save comes before its answer
  pc.next('scene_save', 'hold');
  await app.edit('two');
  await world.pass(10 * SECOND);
  assert.equal(serverLabel(world), 'two');
  app.sync.signal();
  await world.pass(SECOND);
  assert.equal(pc.count('sync'), before + 1, 'still waiting for the answer');
  assert.equal(app.state().save, 'sending');
  await pc.release();
  await world.pass(SECOND);
  assert.equal(pc.count('sync'), before + 2);
  assert.deepEqual([app.label(), app.state().save, app.state().ask, pc.count('scene_save'), pc.wrote.filter((what) => what === 'layout').length], ['two', 'saved', null, 2, 1]);
});

test('signals that keep coming are one read every five seconds: the first at once, the last one never lost', async () => {
  const { world, pc, app } = await together(), before = pc.count('sync'), read = () => pc.count('sync') - before;
  app.sync.signal();
  await world.pass(300);
  assert.equal(read(), 1, 'the first one is as quick as ever');
  for (let n = 0; n < 99; n++) { app.sync.signal(); await world.pass(100); } // 9.9 s of signals
  assert.equal(read(), 2);
  await world.pass(5 * SECOND);
  assert.equal(read(), 3, 'what came after the last read is read too');
  await world.pass(MINUTE);
  assert.equal(read(), 3, 'and nothing by itself');
  app.sync.signal();
  await world.pass(300);
  assert.equal(read(), 4, 'after a quiet while the next one is quick again');
  // a clock set back an hour does not make it deaf for an hour
  world.clock.time -= 60 * MINUTE;
  app.sync.signal();
  await world.pass(5 * SECOND);
  assert.equal(read(), 5);
});

test('the app dies while receiving: whichever file was the last one, the next opening loses nothing', async () => {
  for (const after of ['art', 'layout', 'sync'] as const) {
    const { world, pc, app } = await together(), b = await another(world);
    const mine = await b.app.tile(40);
    await saved(b.app, 'two');
    pc.dieAfter = after;
    app.sync.signal();
    await world.pass(SECOND);
    pc.kill();
    let again = await pc.open();
    await world.settle();
    if (after === 'sync') assert.deepEqual([again.label(), again.state().ask], ['two', null], after);
    else if (again.state().ask) {
      assert.equal(serverLabel(world), 'two', `${after}: the server was not overwritten`);
      again.sync.choose('there');
      await world.settle();
      assert.equal(pc.disk.others.layout.length, 1, after);
    }
    assert.deepEqual([again.label(), diskLabel(pc), serverLabel(world)], ['two', 'two', 'two'], after);
    assert.equal(again.layout().rooms[0].pattern?.art, mine);
    again = await pc.open();
    assert.deepEqual([again.state().ask, again.state().save], [null, 'saved'], after);
  }
});

test('a file that cannot be written is said so, and the old office stays on the screen', async () => {
  const { world, pc, app } = await together(), b = await another(world);
  await saved(b.app, 'two');
  const write = pc.write;
  pc.write = async () => { throw new Error('ENOSPC'); };
  app.sync.signal();
  await world.pass(SECOND);
  assert.deepEqual([app.label(), app.state().note], ['one', OFFICE_SYNC_NOTES.applyFailed]);
  pc.write = write;
  app.sync.retry();
  await world.settle();
  assert.deepEqual([app.label(), app.state().note], ['two', '']);
});

test('a drawing the layout uses never came: this PC keeps its office', async () => {
  const { world, pc, app } = await together(), b = await another(world);
  const art = await b.app.tile(40);
  await world.pass(10 * SECOND);
  world.fake.arts.delete(art);
  app.sync.signal();
  await world.pass(SECOND);
  assert.deepEqual([app.label(), app.state().note, pc.wrote.includes('layout')], ['one', OFFICE_SYNC_NOTES.artNotReceived, false]);
  assert.equal(app.layout().rooms[0].pattern?.kind, 'carpet');
});

test('a drawing left out of an answer, even one the layout does not use: read again at once, and never saved over', async () => {
  const start = await together(), { world, pc } = start, { app, b } = await disagree(world, pc, start.app), piece = b.app.art.createArt('floor', 1, 1)!;
  b.app.art.touchArt(piece.id, true);
  await world.settle();
  await world.pass(10 * SECOND);
  assert.deepEqual([...world.fake.arts.keys()], [piece.id]);
  const call = world.fake.call;
  let hurt = Infinity;
  world.fake.call = function (who, what, ...args) {
    const answer = call.call(this, who, what, ...args);
    if (what === 'sync' && answer.ok && hurt-- > 0) (answer.value as { arts: { changed: unknown[] } }).arts.changed = [];
    return answer;
  };
  // it never comes: the office there cannot be put aside whole, so "this PC" does not go over it
  app.sync.choose('here');
  await world.settle();
  assert.deepEqual([serverLabel(world), app.state().note, pc.kept, pc.count('scene_save')], ['theirs', OFFICE_SYNC_NOTES.artNotReceived, [], 1]);
  assert.ok(app.state().ask);
  // left out once: the second reading has it
  hurt = 1;
  const other = await another(world);
  assert.deepEqual(read<OfficeSavedArt>(other.pc.disk.art).arts.map(({ id }) => id), [piece.id]);
  hurt = 1;
  app.sync.choose('here');
  await world.settle();
  assert.deepEqual([serverLabel(world), read<OfficeSavedArt>(pc.disk.others.art[0]).arts.map(({ id }) => id)], ['mine', [piece.id]]);
});

// ─── asking ───

async function disagree(world: World, pc: Pc, app: App) {
  const b = await another(world);
  app.close();
  await saved(b.app, 'theirs');
  olderVersionEdits(pc, 'mine');
  const again = await pc.open();
  assert.ok(again.state().ask);
  return { app: again, b };
}

test('asked, "this PC": the other office is put aside first, then this one goes up', async () => {
  const start = await together(), { world, pc } = start, { app } = await disagree(world, pc, start.app);
  app.sync.choose('here');
  await world.settle();
  assert.deepEqual([serverLabel(world), app.label(), diskLabel(pc), app.state().ask, app.state().save], ['mine', 'mine', 'mine', null, 'saved']);
  assert.deepEqual([keptLabels(pc), pc.disk.others.art.length], [['theirs'], 1]);
  const again = await pc.open();
  await world.pass(MINUTE);
  assert.deepEqual([again.state().ask, again.label()], [null, 'mine']);
});

test('asked, "the one we share": this office is put aside as it was written, then replaced', async () => {
  const start = await together(), { world, pc } = start, { app } = await disagree(world, pc, start.app), file = pc.disk.layout;
  app.sync.choose('there');
  await world.settle();
  assert.deepEqual([serverLabel(world), app.label(), diskLabel(pc), app.state().ask, app.state().save], ['theirs', 'theirs', 'theirs', null, 'saved']);
  assert.deepEqual(pc.disk.others.layout, [file]);
  assert.equal(pc.count('scene_save'), 1);
});

test('asked, "the one we share", when the last edit could not be written: what was on the screen is put aside, not the file before it', async () => {
  const start = await together(), { world, pc } = start, { app } = await disagree(world, pc, start.app), write = pc.write;
  app.art.setGasColor('#112233');
  await world.settle();
  const art = pc.disk.art;
  pc.write = async (who, what, value) => { if (what === 'layout') throw new Error('ENOSPC'); return write.call(pc, who, what, value); };
  await app.edit('unwritten');
  pc.write = write;
  assert.equal(diskLabel(pc), 'mine');
  app.sync.choose('there');
  await world.settle();
  assert.deepEqual([app.label(), diskLabel(pc), keptLabels(pc)], ['theirs', 'theirs', ['unwritten']]);
  assert.equal(pc.disk.others.art[0], art, 'the drawings file as it was: my own colors are only there');
  assert.equal(read<OfficeSavedLayout>(pc.disk.others.layout[0]).myDesk!.items.length, 2);
});

test('asked, "later": nothing moves until it is asked again', async () => {
  const start = await together(), { world, pc } = start, { app, b } = await disagree(world, pc, start.app);
  app.sync.choose('later');
  assert.deepEqual([app.state().ask, app.state().save], [null, 'stuck']);
  await app.edit('mine two');
  assert.equal(app.state().save, 'stuck', 'it is not said to be on its way');
  app.sync.signal();
  await world.pass(5 * MINUTE);
  assert.deepEqual([app.state().ask, serverLabel(world), diskLabel(pc), pc.kept], [null, 'theirs', 'mine two', []], 'edits stay on this PC');
  app.sync.retry();
  await world.settle();
  assert.ok(app.state().ask, 'asked again');
  app.sync.choose('later');
  await saved(b.app, 'theirs two');
  const again = await pc.open();
  assert.ok(again.state().ask, 'and at the next opening');
});

test('what cannot be put aside is not overwritten', async () => {
  for (const which of ['here', 'there'] as const) for (const part of ['layout', 'art'] as const) {
    const start = await together(), { world, pc } = start, { app } = await disagree(world, pc, start.app);
    pc.failKeep = part;
    app.sync.choose(which);
    await world.settle();
    assert.deepEqual([serverLabel(world), app.label(), diskLabel(pc), pc.count('scene_save')], ['theirs', 'mine', 'mine', 1], `${which} ${part}`);
    assert.ok(app.state().ask, 'the question stays');
    assert.equal(app.state().note, OFFICE_SYNC_NOTES.keepFailed);
    pc.failKeep = null;
    app.sync.choose(which);
    await world.settle();
    assert.deepEqual([serverLabel(world), app.label()], which === 'here' ? ['mine', 'mine'] : ['theirs', 'theirs']);
  }
});

test('the answer is given while the line is down, or after the other office changed again', async () => {
  for (const which of ['here', 'there'] as const) {
    const start = await together(), { world, pc } = start, { app, b } = await disagree(world, pc, start.app);
    pc.offline = true;
    app.sync.choose(which);
    await world.settle();
    assert.deepEqual([app.label(), app.state().note, pc.kept], ['mine', OFFICE_SYNC_NOTES.offlineChoice, []], which);
    assert.ok(app.state().ask);
    pc.offline = false;
    await saved(b.app, 'theirs two');
    app.sync.choose(which);
    await world.settle();
    assert.deepEqual([serverLabel(world), app.label()], which === 'here' ? ['mine', 'mine'] : ['theirs two', 'theirs two']);
    assert.deepEqual(keptLabels(pc), which === 'here' ? ['theirs two'] : ['mine'], 'what is put aside is what was there at that moment');
  }
});

test('an unsent edit while another PC saved: asked, and nothing is sent while the question stands', async () => {
  const { world, pc, app } = await together(), b = await another(world);
  await app.edit('mine');
  await b.app.edit('theirs');
  b.app.sync.flush();
  await world.settle();
  assert.equal(serverLabel(world), 'theirs');
  await world.pass(10 * SECOND);
  assert.ok(app.state().ask, 'the save ran into the other one');
  assert.deepEqual([serverLabel(world), app.label(), diskLabel(pc)], ['theirs', 'mine', 'mine']);
  const saves = pc.count('scene_save');
  await app.edit('mine two');
  assert.equal(app.state().save, 'stuck', 'it is not said to be on its way');
  await world.pass(5 * MINUTE);
  assert.equal(pc.count('scene_save'), saves);
  app.sync.choose('here');
  await world.settle();
  assert.deepEqual([serverLabel(world), keptLabels(pc)], ['mine two', ['theirs']]);
  b.app.sync.signal();
  await world.pass(SECOND);
  assert.deepEqual([b.app.label(), b.app.state().ask], ['mine two', null], 'the other PC had no unsent work, so it follows');
});

test('a hand quicker than the rest of the work: what is changed the moment another office is on the screen is an edit, and goes up', async () => {
  const { world, pc, app } = await together(), b = await another(world);
  await saved(b.app, 'theirs');
  pc.quickHand = () => { void app.edit('quick'); };
  app.sync.signal();
  await world.pass(SECOND);
  assert.deepEqual([app.label(), app.state().ask, serverLabel(world)], ['quick', null, 'theirs']);
  await world.pass(10 * SECOND);
  assert.deepEqual([serverLabel(world), diskLabel(pc), app.state().save], ['quick', 'quick', 'saved']);
});

test('a server that was restored to an older day: both are kept, then the server\'s is taken', async () => {
  const { world, pc, app } = await together(), row = structuredClone(world.fake.row);
  await saved(app, 'two');
  await saved(app, 'three');
  world.fake.row = { ...row!, requestId: '00000000-0000-4000-8000-000000000000' };
  app.sync.signal();
  await world.pass(SECOND);
  assert.deepEqual([app.label(), diskLabel(pc), keptLabels(pc), app.state().version], ['one', 'one', ['three'], 1]);
  // emptied altogether: this PC's office stays, and can be uploaded again
  world.fake.row = null; world.fake.people.clear();
  app.sync.signal();
  await world.pass(MINUTE);
  assert.deepEqual([app.label(), app.state().upload, app.state().version, pc.count('scene_save')], ['one', 'ready', 0, 3]);
  app.sync.upload();
  await world.settle();
  assert.deepEqual([serverLabel(world), app.state().save], ['one', 'saved']);
});

// ─── a day when a file could not be read ───

test('the layout cannot be read today: the shared office is only shown, nothing is written or sent', async () => {
  for (const both of [false, true]) {
    const { world, pc, app } = await together(), drawn = await app.tile(20), b = await another(world);
    app.close();
    await world.settle();
    b.app.sync.signal();
    await world.pass(SECOND);
    await saved(b.app, 'two');
    // a drawing that never left this PC
    const art = read<OfficeSavedArt>(pc.disk.art), mine = 'art-f11-9';
    pc.disk.art = JSON.stringify({ ...art, arts: [...art.arts, { id: mine, data: art.arts[0].data.replace(/^..../, 'AAAA') }] });
    const disk = structuredClone(pc.disk), calls = pc.calls.length;
    pc.unreadable = both ? ['layout', 'art'] : ['layout'];
    pc.wrote.length = 0;
    const again = await pc.open();
    assert.equal(again.label(), 'two');
    assert.deepEqual([again.state().save, again.state().upload, again.state().ask], ['none', 'done', null]);
    await again.edit('lost with the window');
    again.sync.flush();
    await world.pass(5 * MINUTE);
    if (!both) {
      // the drawings file is still written today: what is in it stays in it
      assert.equal(again.art.setGasColor('#112233'), true);
      await world.settle();
      const left = read<OfficeSavedArt>(pc.disk.art).arts.map(({ id }) => id);
      assert.deepEqual([left.includes(drawn), left.includes(mine)], [true, true]);
      pc.disk.art = disk.art;
    }
    again.close();
    await world.settle();
    assert.deepEqual([pc.disk, pc.wrote], [disk, both ? [] : ['art']]);
    assert.ok(pc.calls.slice(calls).every((call) => call.what === 'sync'));
    pc.unreadable = [];
    pc.disk.art = JSON.stringify(art);
    const later = await pc.open();
    assert.deepEqual([later.label(), later.state().ask], ['two', null]);
  }
  // before the first upload: the button says why it cannot be pressed
  const world = new World(OWNER), pc = new Pc(world);
  pc.disk.layout = JSON.stringify(decoratedOffice());
  pc.unreadable = ['layout'];
  const app = await pc.open();
  assert.equal(app.state().upload, 'unread');
  app.sync.upload();
  await world.settle();
  assert.equal(pc.count('scene_save'), 0);
});

test('only the drawings cannot be read today: the office here may hold unsent work and is still saved, so nothing is laid over it', async () => {
  const { world, pc, app } = await together(), b = await another(world);
  await app.edit('unsent');
  await putOn(app, MUG);
  pc.kill();
  await saved(b.app, 'two');
  await putOn(b.app, POT, POT);
  await world.pass(2 * SECOND);
  pc.unreadable = ['art'];
  const calls = pc.calls.length, again = await pc.open();
  await world.pass(MINUTE);
  assert.deepEqual([again.label(), onDesk(again), diskLabel(pc)], ['unsent', ['mug'], 'unsent']);
  await again.edit('unsent two');
  await world.pass(MINUTE);
  assert.equal(diskLabel(pc), 'unsent two', 'saved on this PC as on any day');
  assert.ok(pc.calls.slice(calls).every((call) => call.what === 'sync'), 'and not sent');
  pc.unreadable = [];
  const later = await pc.open();
  assert.ok(later.state().ask);
  assert.equal(later.label(), 'unsent two');
  later.sync.choose('there');
  await world.settle();
  assert.deepEqual([later.label(), keptLabels(pc)], ['two', ['unsent two']]);
});

test('the table of this PC cannot be read: nothing is sent, written or swapped until it can', async () => {
  const { world, pc, app } = await together(), b = await another(world);
  await app.edit('unsent');
  pc.kill();
  await saved(b.app, 'two');
  const table = pc.disk.sync, file = pc.disk.layout;
  pc.failSync = 'read';
  const again = await pc.open();
  await world.pass(MINUTE);
  assert.deepEqual([pc.disk.sync, pc.disk.layout, again.label(), again.state().ask, pc.count('scene_save')], [table, file, 'unsent', null, 1]);
  pc.failSync = null;
  again.sync.signal();
  await world.pass(SECOND);
  assert.ok(again.state().ask, 'now it knows');
});

test('the table cannot be written: nothing is sent, because the next opening could not tell whose save it was', async () => {
  const { world, pc, app } = await together();
  pc.failSync = 'write';
  await app.edit('two');
  await world.pass(MINUTE);
  assert.deepEqual([pc.count('scene_save'), app.state().note, app.state().save, diskLabel(pc)], [1, OFFICE_SYNC_NOTES.fileFailed, 'stuck', 'two']);
  pc.failSync = null;
  app.sync.retry();
  await world.settle();
  assert.deepEqual([serverLabel(world), app.state().note, app.state().save], ['two', '', 'saved']);
});

// ─── when it is sent ───

test('one save 10 seconds after the hands stop, 30 seconds at the latest, at once when decorating ends or the owner leaves', async () => {
  const { world, pc, app } = await together(), saves = () => pc.count('scene_save') - 1;
  for (let n = 0; n < 3; n++) { await app.edit(`a${n}`); await world.pass(3 * SECOND); }
  await world.pass(6_999);
  assert.equal(saves(), 0);
  await world.pass(1);
  assert.deepEqual([saves(), serverLabel(world)], [1, 'a2']);
  // hands that never stop
  for (let n = 0; n < 6; n++) { await app.edit(`b${n}`); await world.pass(5 * SECOND); }
  assert.deepEqual([saves(), serverLabel(world)], [2, 'b5']);
  await app.decorate(true);
  await app.edit('c');
  assert.equal(app.state().save, 'waiting');
  await app.decorate(false);
  assert.deepEqual([saves(), serverLabel(world), app.state().save], [3, 'c', 'saved']);
  await app.edit('d');
  app.close();
  await world.settle();
  assert.deepEqual([saves(), serverLabel(world)], [4, 'd'], 'leaving sends what was waiting');
  assert.equal(world.clock.waiting(), 0, 'and leaves no timer behind');
  const again = await pc.open();
  assert.deepEqual([again.state().save, again.state().ask, saves()], ['saved', null, 4]);
  await world.pass(60 * MINUTE);
  assert.equal(world.clock.waiting(), 0, 'nothing ticks while nothing is waiting');
  again.sync.flush(); again.sync.editingEnded();
  await world.settle();
  assert.equal(saves(), 4, 'nothing waiting, nothing sent');
});

test('changed again while sending: one save at a time, and the last content arrives', async () => {
  const { world, pc, app } = await together();
  pc.next('scene_save', 'hold');
  await app.edit('two');
  await world.pass(10 * SECOND);
  await app.edit('three');
  await world.pass(MINUTE);
  assert.deepEqual([pc.count('scene_save'), serverLabel(world)], [2, 'two'], 'the second one waits for the answer of the first');
  await pc.release();
  await world.pass(10 * SECOND);
  assert.deepEqual([pc.count('scene_save'), serverLabel(world), app.state().save, app.state().ask], [3, 'three', 'saved', null]);
  // and back to what was synced, while another is on its way
  pc.next('scene_save', 'hold');
  await app.edit('four');
  await world.pass(10 * SECOND);
  await app.undo();
  assert.equal(app.label(), 'three');
  await pc.release();
  await world.pass(10 * SECOND);
  assert.deepEqual([serverLabel(world), app.label(), app.state().save], ['three', 'three', 'saved']);
});

test('only the drawings that changed travel, and a deleted one is dropped', async () => {
  const { world, pc, app } = await together(), first = await app.tile(10);
  await world.pass(10 * SECOND);
  const second = await app.tile(20);
  await world.pass(10 * SECOND);
  const sent = pc.sent('scene_save').map(([save]) => (save as { arts: { id: string }[]; drop: string[] }));
  assert.deepEqual(sent.slice(1).map((save) => [save.arts.map(({ id }) => id), save.drop]), [[[first], []], [[second], []]]);
  app.art.removeArt(first);
  await world.settle();
  await world.pass(10 * SECOND);
  assert.deepEqual([...world.fake.arts.keys()], [second]);
  assert.equal(app.state().save, 'saved');
});

test('a drawing missing on this PC stops the save: the server keeps its good one', async () => {
  const { world, pc, app } = await together(), art = await app.tile(10);
  await world.pass(10 * SECOND);
  app.close();
  pc.disk.art = null;
  const again = await pc.open();
  await world.pass(MINUTE);
  assert.deepEqual([...world.fake.arts.keys()], [art]);
  assert.equal(pc.count('scene_save'), 2);
  if (again.state().ask) { again.sync.choose('there'); await world.settle(); }
  assert.deepEqual([again.state().save, read<OfficeSavedArt>(pc.disk.art).arts.map(({ id }) => id)], ['saved', [art]], 'and it can come back from there');

  // an office on the screen that uses a drawing nobody has: not sent, and it says why
  const { layout } = again.deco.getState().deco, [room, ...rest] = layout.rooms, saves = pc.count('scene_save');
  again.deco.replace({ layout: { ...layout, rooms: [{ ...room, pattern: { kind: 'art', art: 'art-f11-77' } }, ...rest] }, mySeat: null });
  again.sync.sceneChanged();
  await world.pass(MINUTE);
  assert.deepEqual([pc.count('scene_save'), again.state().note, again.state().save], [saves, OFFICE_SYNC_NOTES.artMissing, 'stuck']);
});

test('refused: the same content is not sent again until it changes', async () => {
  const { world, pc, app } = await together(), call = world.fake.call;
  world.fake.call = function (who, what, ...args) { return what === 'scene_save' ? { ok: false, why: 'refused', message: '안 돼요.' } : call.call(this, who, what, ...args); };
  await app.edit('two');
  for (let n = 0; n < 5; n++) { await world.pass(MINUTE); app.sync.signal(); }
  assert.deepEqual([pc.count('scene_save'), app.state().note, app.state().save], [2, '안 돼요.', 'stuck']);
  await app.edit('three');
  await world.pass(10 * SECOND);
  assert.equal(pc.count('scene_save'), 3);
  world.fake.call = call;
  app.sync.retry();
  await world.settle();
  assert.deepEqual([serverLabel(world), app.state().save, app.state().note], ['three', 'saved', '']);
});

test('the server keeps trading versions: after two tries it waits for the next signal', async () => {
  const { world, pc, app } = await together(), call = world.fake.call;
  world.fake.call = function (who, what, ...args) { return what === 'scene_save' ? { ok: false, why: 'conflict', message: '다른 곳에서 먼저 바뀌었어요.' } : call.call(this, who, what, ...args); };
  await app.edit('two');
  await world.pass(5 * MINUTE);
  assert.ok(pc.count('scene_save') <= 4, `${pc.count('scene_save')} saves`);
  world.fake.call = call;
  app.sync.signal();
  await world.pass(SECOND);
  assert.deepEqual([serverLabel(world), app.state().save], ['two', 'saved']);
});

test('an office saved by a newer version: this one neither takes it apart nor saves over it', async () => {
  const { world, pc, app } = await together();
  world.fake.row = { ...world.fake.row!, version: 2, format: OFFICE_SCENE_FORMAT + 1, requestId: '00000000-0000-4000-8000-000000000000', layout: { ...world.fake.row!.layout, skylights: [1] } };
  app.sync.signal();
  await world.pass(SECOND);
  await app.edit('two');
  app.sync.flush();
  await world.pass(5 * MINUTE);
  assert.deepEqual([pc.count('scene_save'), app.label(), diskLabel(pc), app.state().note, app.state().ask], [1, 'two', 'two', OFFICE_SYNC_NOTES.newer, null]);
  assert.deepEqual(world.fake.row.layout.skylights, [1]);
  // a guest sees what can be read, and is told to update
  world.fake.viewers.add(GUEST);
  const guest = await new Pc(world, GUEST).open();
  assert.deepEqual([guest.label(), guest.state().note], ['one', OFFICE_SYNC_NOTES.guestNewer]);
});

// ─── answers that never came ───

test('the answer was lost: the next save names it, so it is no conflict', async () => {
  const { world, pc, app } = await together();
  pc.next('scene_save', 'lose');
  await app.edit('two');
  await world.pass(10 * SECOND);
  assert.deepEqual([serverLabel(world), app.state().save], ['two', 'stuck']);
  await app.edit('three');
  await world.pass(10 * SECOND);
  assert.deepEqual([serverLabel(world), app.state().save, app.state().ask, pc.kept], ['three', 'saved', null, []]);
  assert.deepEqual(pc.syncFile().pending, []);
  const last = pc.sent('scene_save').at(-1)![0] as { unanswered: string[]; expected: number };
  assert.deepEqual([last.unanswered.length, last.expected], [1, 1]);
});

test('the answer was lost, then the edit was undone: the undone edit does not come back', async () => {
  // rule 4 read literally would take the server's here: it changed, and this PC is as it was when they last agreed
  for (const next of ['signal', 'wait', 'reopen', 'retry'] as const) {
    const { world, pc, app } = await together();
    pc.next('scene_save', 'lose');
    await app.edit('undone');
    await world.pass(10 * SECOND);
    assert.equal(serverLabel(world), 'undone');
    await app.undo();
    let now = app;
    if (next === 'signal') app.sync.signal(); else if (next === 'retry') app.sync.retry(); else if (next === 'reopen') now = await pc.open();
    await world.pass(MINUTE);
    assert.deepEqual([now.label(), serverLabel(world), now.state().ask, now.state().save, pc.kept], ['one', 'one', null, 'saved', []], next);
  }
});

test('the save was late on the road, the edit was undone, and then it landed: it does not stay', async () => {
  for (const lands of ['before the next read', 'after the next read'] as const) {
    const { world, pc, app } = await together();
    pc.next('scene_save', 'late');
    await app.edit('undone');
    await world.pass(10 * SECOND);
    assert.equal(serverLabel(world), 'one');
    if (lands === 'before the next read') await world.land();
    await app.undo();
    await world.pass(10 * SECOND);
    await world.land();
    app.sync.signal();
    await world.pass(MINUTE);
    assert.deepEqual([app.label(), serverLabel(world), app.state().ask, app.state().save], ['one', 'one', null, 'saved'], lands);
    // an unanswered number that stays in the table is no reason to send anything again
    const calls = pc.count('scene_save');
    for (let n = 0; n < 5; n++) { app.sync.signal(); await world.pass(MINUTE); }
    assert.equal(pc.count('scene_save'), calls, lands);
  }
});

test('the app closed with a lost answer or an unsent edit: the next opening finishes it quietly', async () => {
  for (const fault of ['lose', 'drop', 'late'] as const) {
    const { world, pc, app } = await together();
    pc.next('scene_save', fault);
    await app.edit('two');
    await world.pass(10 * SECOND);
    pc.kill();
    const again = await pc.open();
    await world.land();
    await world.pass(MINUTE);
    assert.deepEqual([serverLabel(world), again.label(), again.state().ask, again.state().save], ['two', 'two', null, 'saved'], fault);
  }
  // closed within the ten seconds: the edit is on the PC only
  const { world, pc, app } = await together();
  await app.edit('two');
  pc.kill();
  assert.equal(serverLabel(world), 'one');
  const again = await pc.open();
  await world.settle();
  assert.deepEqual([serverLabel(world), again.state().ask, again.state().save], ['two', null, 'saved']);
});

test('leaving while the save is on its way, and coming back before the answer: no question, nothing twice', async () => {
  const { world, pc, app } = await together();
  pc.next('scene_save', 'stall');
  await app.edit('two');
  app.close();
  const again = await pc.open();
  assert.equal(again.label(), 'two');
  await pc.release();
  await world.pass(MINUTE);
  assert.deepEqual([serverLabel(world), again.state().ask, again.state().save], ['two', null, 'saved']);
  await saved(again, 'three');
  assert.deepEqual(pc.kept, []);
});

test('left while something else was being saved: what the run before still held is not laid over what was put back by hand', async () => {
  const { world, pc, app } = await together();
  pc.next('me_save', 'stall');
  await putOn(app, MUG);
  await world.pass(DESK_WAIT);
  await app.edit('two');
  pc.next('sync', 'stall');
  const again = await pc.open();
  assert.equal(again.label(), 'two');
  await again.edit('one');
  await pc.release(1);
  assert.deepEqual([again.label(), again.state().save, again.state().ask], ['one', 'saved', null]);
  await pc.release();
  await world.pass(MINUTE);
  again.sync.signal();
  await world.pass(MINUTE);
  assert.deepEqual([serverLabel(world), again.label(), diskLabel(pc), again.state().ask, pc.count('scene_save')], ['one', 'one', 'one', null, 1]);
  assert.deepEqual(deskOf(world, OWNER), ['mug']);
});

test('opened and closed before it could read the server: what was being sent before still goes', async () => {
  for (const order of ['the answer first', 'the closing first'] as const) {
    const { world, pc, app } = await together();
    pc.next('me_save', 'stall');
    await putOn(app, MUG);
    await world.pass(DESK_WAIT);
    await app.edit('two');
    pc.next('sync', 'stall');
    const glance = await pc.open();
    if (order === 'the answer first') await pc.release(0, 1);
    assert.equal(serverLabel(world), 'one');
    glance.close();
    if (order === 'the closing first') await pc.release(0, 1);
    await world.settle();
    assert.deepEqual([serverLabel(world), deskOf(world, OWNER)], ['two', ['mug']], order);
    await pc.release();
    const again = await pc.open();
    await world.pass(MINUTE);
    assert.deepEqual([again.state().save, again.state().ask, pc.count('scene_save'), pc.syncFile().pending], ['saved', null, 2, []], order);
  }
});

// ─── the first upload ───

test('what cannot be uploaded: the layout of the first day, and a PC without a layout', async () => {
  const world = new World(OWNER), pc = new Pc(world);
  let app = await pc.open();
  assert.equal(app.state().upload, 'no-file');
  app.sync.upload();
  await world.settle();
  app.close();
  pc.disk.layout = JSON.stringify({ version: 1, layout: DEFAULT_OFFICE_LAYOUT, mySeat: null });
  app = await pc.open();
  assert.equal(app.state().upload, 'default');
  app.sync.upload();
  await world.settle();
  assert.deepEqual([pc.count('scene_save'), world.fake.row], [0, null]);
  app.deco.setOn(true);
  assert.equal(app.deco.setSeatName(app.layout().props.find((prop) => prop.kind === 'chair')!.id, 'decorated'), true);
  await world.settle();
  assert.equal(app.state().upload, 'ready', 'one edit and it can');
  app.sync.upload();
  await world.settle();
  assert.match(JSON.stringify(world.fake.row!.layout), /decorated/);
});

test('uploading without a connection says so and can be pressed again; pressed on two PCs, the second one is asked', async () => {
  const world = new World(OWNER), a = new Pc(world), b = new Pc(world);
  a.disk.layout = JSON.stringify(decoratedOffice('A')); b.disk.layout = JSON.stringify(decoratedOffice('B'));
  const appA = await a.open(), appB = await b.open();
  for (const fault of ['sync', 'scene_save'] as const) {
    a.next(fault, 'drop');
    appA.sync.upload();
    await world.settle();
    assert.deepEqual([appA.state().save, appA.state().note, appA.state().upload], ['stuck', OFFICE_SYNC_NOTES.offlineUpload, 'ready'], fault);
  }
  appA.sync.upload();
  await world.settle();
  assert.deepEqual([serverLabel(world), appA.state().save, appA.state().note], ['A', 'saved', '']);
  appB.sync.upload();
  await world.settle();
  assert.ok(appB.state().ask);
  assert.deepEqual([serverLabel(world), appB.label(), diskLabel(b), b.count('scene_save')], ['A', 'B', 'B', 0]);
});

// ─── my desk and my character ───

async function guestOf(world: World, id = GUEST): Promise<{ pc: Pc; app: App }> {
  world.fake.viewers.add(id);
  const pc = new Pc(world, id), app = await pc.open();
  return { pc, app };
}

test('a guest gets the office from the server and never touches the layout file', async () => {
  const { world, app: owner } = await together(), art = await owner.tile(30);
  await world.pass(10 * SECOND);
  const { pc, app } = await guestOf(world);
  assert.deepEqual([app.state().phase, app.label(), app.layout().rooms[0].pattern?.art, app.state().upload, app.state().save], ['ready', 'one', art, 'off', 'none']);
  // the gate in main lets the first read through later than the re-reads, and knows it by this number
  const held = () => (pc.sent('sync').at(-1)![0] as { scene: number }).scene;
  assert.equal(held(), 0);
  assert.deepEqual([...app.state().people.keys()], [OWNER]);
  assert.deepEqual(app.state().people.get(OWNER)!.desk!.items.length, 2);
  await saved(owner, 'two');
  app.sync.signal();
  await world.pass(SECOND);
  assert.equal(app.label(), 'two');
  assert.ok(held() > 0, 'a re-read says what it already has');
  await putOn(app, MUG);
  await world.pass(DESK_WAIT);
  assert.deepEqual(deskOf(world, GUEST), ['mug']);
  // even a guest who somehow edits sends nothing
  app.sync.sceneChanged(); app.sync.upload(); app.sync.choose('here'); app.sync.editingEnded();
  await world.pass(MINUTE);
  const again = await pc.open();
  assert.deepEqual([again.label(), onDesk(again)], ['two', ['mug']]);
  assert.deepEqual([pc.read.includes('layout'), pc.wrote.includes('layout'), pc.disk.layout, pc.kept, pc.count('scene_save')], [false, false, null, [], 0]);
});

test('a guest without an office yet, or without a line: it says failed, and the next signal opens it', async () => {
  const world = new World(OWNER), { pc, app } = await guestOf(world);
  assert.equal(app.state().phase, 'failed');
  const ownerPc = new Pc(world);
  ownerPc.disk.layout = JSON.stringify(decoratedOffice('one'));
  const owner = await ownerPc.open();
  owner.sync.upload();
  await world.settle();
  app.sync.signal();
  await world.pass(SECOND);
  assert.equal(app.state().phase, 'ready');
  app.close();
  pc.offline = true;
  const off = await pc.open();
  assert.equal(off.state().phase, 'failed');
  pc.offline = false;
  off.sync.retry();
  await world.settle();
  assert.equal(off.state().phase, 'ready');
});

test('the second visit of a guest starts from the copy in memory: only numbers travel', async () => {
  const { world, app: owner } = await together(), { pc, app } = await guestOf(world);
  await putOn(app, MUG);
  await world.pass(DESK_WAIT);
  const copy = app.sync.copy();
  app.close();
  let again = await pc.open({ copy });
  const have = pc.sent('sync').at(-1)![0] as { scene: number; people: Record<string, number[]> };
  assert.deepEqual([have.scene, have.people[OWNER][0], have.people[GUEST][0]], [1, 1, 1]);
  assert.deepEqual([again.label(), onDesk(again), again.state().people.get(OWNER)!.desk!.items.length], ['one', ['mug'], 2]);
  await saved(owner, 'two');
  again = await pc.open({ copy: again.sync.copy() });
  assert.equal(again.label(), 'two');
  // somebody else signed in on this PC: the copy is not theirs
  world.fake.viewers.add('guest-2');
  const other = new Pc(world, 'guest-2'), theirs = await other.open({ copy });
  assert.deepEqual([(other.sent('sync')[0][0] as { scene: number }).scene, theirs.label(), theirs.state().people.has('guest-2')], [0, 'two', false]);
});

test('a desk is sent four seconds after the last change, and an unsent one survives the app', async () => {
  const { world } = await together(), { pc, app } = await guestOf(world);
  await putOn(app, MUG);
  await world.pass(3_500);
  await putOn(app, MUG, POT);
  await world.pass(3_999);
  assert.equal(pc.count('me_save'), 0);
  await world.pass(1);
  assert.deepEqual([pc.count('me_save'), deskOf(world, GUEST)], [1, ['mug', 'pot']]);
  // the line is down, then the power goes
  pc.offline = true;
  await putOn(app, POT);
  await world.pass(MINUTE);
  pc.kill();
  pc.offline = false;
  const again = await pc.open();
  await world.settle();
  assert.deepEqual([onDesk(again), deskOf(world, GUEST), 'unsent' in pc.syncFile().desk], [['pot'], ['pot'], false]);
  // cleared: an empty desk is also news
  await putOn(again);
  await world.pass(DESK_WAIT);
  assert.deepEqual([world.fake.people.get(GUEST)!.desk, pc.count('me_save')], [null, 4]);
});

test('a desk that never rests goes up every twenty seconds at the latest, and the last hand is the one that stays', async () => {
  const { world } = await together(), { pc, app } = await guestOf(world);
  const at = async (x: number): Promise<void> => { await putOn(app, { ...MUG, x }); await world.pass(2 * SECOND); };
  for (let x = 0; x < 10; x++) await at(x);
  assert.equal(pc.count('me_save'), 1, 'twenty seconds after the first of them');
  for (let x = 10; x < 20; x++) await at(x);
  assert.equal(pc.count('me_save'), 2, 'twenty more from the first one after that');
  await at(20);
  await world.pass(DESK_WAIT);
  assert.equal(pc.count('me_save'), 3);
  assert.equal((world.fake.people.get(GUEST)!.desk as { items: { x: number }[] }).items[0].x, 20);
});

test('a panel closed, the window covered, the office left, the app told to quit: what was gathered goes at once', async () => {
  const { world } = await together(), { pc, app } = await guestOf(world);
  await putOn(app, MUG);
  const gone = app.sync.flush();
  assert.ok(gone instanceof Promise, 'the one who quits waits for this');
  await gone;
  assert.deepEqual([pc.count('me_save'), deskOf(world, GUEST)], [1, ['mug']], 'no time has passed');
  await app.sync.flush();
  assert.equal(pc.count('me_save'), 1, 'nothing gathered, nothing sent');
  await putOn(app, POT);
  app.close();
  await world.settle();
  assert.deepEqual([pc.count('me_save'), deskOf(world, GUEST)], [2, ['pot']]);
  assert.equal(app.sync.flush(), undefined, 'and after that there is nothing to wait for');
  // the screen calls it: either panel, the window, and the quit that waits for the screens
  const view = readFileSync(new URL('../src/features/office/OfficeView.tsx', import.meta.url), 'utf8');
  assert.match(view, /useEffect\(\(\) => \{ void sync\?\.flush\(\); \}, \[shown, deskOpen, charOpen, sync\]\);/);
  assert.match(view, /useEffect\(\(\) => window\.electronAPI\?\.onBeforeQuitFlush\?\.\(\(\) => sync\?\.flush\(\)\), \[sync\]\);/);
});

test('the same guest on two PCs: the desk follows, but an unsent one is not overwritten', async () => {
  const { world } = await together(), a = await guestOf(world), b = await guestOf(world);
  await putOn(a.app, MUG);
  await world.pass(DESK_WAIT);
  b.app.sync.signal();
  await world.pass(SECOND);
  assert.deepEqual(onDesk(b.app), ['mug']);
  b.pc.offline = true;
  await putOn(b.app, POT);
  await putOn(a.app, MUG, MUG);
  await world.pass(5 * SECOND);
  b.pc.offline = false;
  b.app.sync.signal();
  await world.pass(5 * SECOND);
  assert.deepEqual([onDesk(b.app), deskOf(world, GUEST)], [['pot'], ['pot']], 'the later hand wins');
});

test('a desk save that lands late is corrected once', async () => {
  const { world } = await together(), { pc, app } = await guestOf(world);
  pc.next('me_save', 'late');
  await putOn(app, MUG);
  await world.pass(DESK_WAIT);
  await putOn(app, POT);
  await world.pass(DESK_WAIT);
  assert.deepEqual(deskOf(world, GUEST), ['pot']);
  await world.land();
  assert.deepEqual(deskOf(world, GUEST), ['mug'], 'the old one covered the new one');
  app.sync.signal();
  await world.pass(5 * SECOND);
  assert.deepEqual([deskOf(world, GUEST), onDesk(app), pc.count('me_save')], [['pot'], ['pot'], 3]);
  for (let n = 0; n < 3; n++) { app.sync.signal(); await world.pass(MINUTE); }
  assert.equal(pc.count('me_save'), 3);
});

/** Puts the n-th desk (a mug, n steps to the side) or the n-th character (its first dot), and tells which one is here, there and was sent. */
function numbered(world: World, pc: Pc, part: 'desk' | 'character') {
  const ofDesk = (desk: unknown): number => (desk as OfficePersonDesk).items[0].x, ofCharacter = (avatar: unknown): number => Buffer.from((avatar as { D: string }).D, 'base64')[0];
  return {
    async put(app: App, n: number): Promise<void> {
      if (part === 'desk') await putOn(app, { ...MUG, x: n }); else { app.art.getState().avatar.D.data[0] = n; app.art.touchAvatar(true); }
      await world.settle();
    },
    here: (app: App): number => (part === 'desk' ? app.desk.getState().items[0].x : app.art.getState().avatar.D.data[0]),
    there(): number { const row = world.fake.people.get(pc.me)!; return part === 'desk' ? ofDesk(row.desk) : ofCharacter(row.avatar); },
    inFile: (): number => (part === 'desk' ? ofDesk(read<OfficeSavedLayout>(pc.disk.layout).myDesk) : ofCharacter(read<OfficeSavedArt>(pc.disk.art).avatar)),
    sent: (): number[] => pc.sent('me_save').filter(([what]) => what === (part === 'desk' ? 'desk' : 'avatar')).map(([, value]) => (part === 'desk' ? ofDesk(value) : ofCharacter(value))),
  };
}

test('a slow save, the office left and opened again, and changed again: the run that left sends nothing more, and the last desk stays', async () => {
  for (const owns of [true, false]) for (const slow of ['hold', 'stall'] as const) for (const part of ['desk', 'character'] as const) {
    const { world, pc: ownerPc, app: ownerApp } = await together(), guest = owns ? null : await guestOf(world), pc = guest?.pc ?? ownerPc, where = `${pc.me}, ${slow}, ${part}`;
    const { put, here, there, inFile, sent } = numbered(world, pc, part);
    await world.settle();
    pc.next('me_save', slow);
    await put(guest?.app ?? ownerApp, 1);
    await world.pass(DESK_WAIT);
    await put(guest?.app ?? ownerApp, 2);
    const before = pc.app!;
    before.close();
    const gone = sent().length, again = await pc.open({ copy: before.sync.copy() });
    assert.equal(here(again), 2, where);
    await put(again, 3);
    await world.pass(DESK_WAIT);
    assert.equal(there(), 3, where);
    await pc.release();
    await world.pass(10 * SECOND);
    assert.deepEqual([here(again), there()], [3, 3], where);
    if (owns || part === 'character') assert.equal(inFile(), 3, where);
    // the new run sent what the one that left still held, then the last one. The old one that reached the server after them was covered once
    assert.deepEqual(sent().slice(gone), slow === 'hold' ? [2, 3] : [2, 3, 3], where);
    // and it is over: nothing more goes out
    const saves = pc.count('me_save');
    again.sync.signal();
    await world.pass(MINUTE);
    assert.equal(pc.count('me_save'), saves, where);
  }
});

test('the answer to a save comes at any moment while the office is being opened again: the save is known for mine', async () => {
  for (const owns of [true, false]) for (let ticks = -30; ticks <= 30; ticks++) {
    const { world, pc: ownerPc, app: ownerApp } = await together(), guest = owns ? null : await guestOf(world), pc = guest?.pc ?? ownerPc, app = guest?.app ?? ownerApp, where = `${pc.me}, ${ticks}`;
    const { put, here, there } = numbered(world, pc, 'character');
    await world.settle();
    pc.next('me_save', 'hold');
    await put(app, 1);
    await world.pass(DESK_WAIT);
    app.close();
    pc.offline = true;
    const copy = app.sync.copy(), moments = async (): Promise<void> => { for (let n = 0; n < Math.abs(ticks); n++) await Promise.resolve(); };
    if (ticks < 0) { void pc.release(); await moments(); }
    const opening = pc.open({ copy });
    if (ticks >= 0) { await moments(); void pc.release(); }
    const again = await opening;
    await put(again, 2);
    await world.pass(DESK_WAIT);
    again.close();
    pc.offline = false;
    const last = await pc.open({ copy: again.sync.copy() });
    await world.pass(MINUTE);
    assert.deepEqual([here(last), there()], [2, 2], where);
  }
});

test('opened again and left again while an old save is still out: the run before it stays left', async () => {
  for (const owns of [true, false]) for (const part of ['desk', 'character'] as const) {
    const { world, pc: ownerPc, app: ownerApp } = await together(), guest = owns ? null : await guestOf(world), pc = guest?.pc ?? ownerPc, app = guest?.app ?? ownerApp, where = `${pc.me}, ${part}`;
    const { put, here, there, sent } = numbered(world, pc, part);
    await world.settle();
    pc.next('me_save', 'hold');
    await put(app, 1);
    await world.pass(DESK_WAIT);
    await put(app, 2);
    app.close();
    const again = await pc.open({ copy: app.sync.copy() });
    await put(again, 3);
    await world.pass(DESK_WAIT);
    again.close();
    const gone = sent().length;
    await pc.release();
    await world.pass(MINUTE);
    assert.deepEqual([there(), sent().length], [3, gone], where);
    const last = await pc.open({ copy: again.sync.copy() });
    await world.pass(MINUTE);
    assert.deepEqual([here(last), there(), sent().length], [3, 3, gone], where);
  }
});

test('a desk save without an answer lands after the office was opened again: corrected once, as if nobody had left', async () => {
  for (const owns of [true, false]) {
    const { world, pc: ownerPc, app: ownerApp } = await together(), guest = owns ? null : await guestOf(world), pc = guest?.pc ?? ownerPc, app = guest?.app ?? ownerApp;
    pc.next('me_save', 'late');
    await putOn(app, MUG);
    await world.pass(DESK_WAIT);
    await putOn(app, POT);
    await world.pass(DESK_WAIT);
    app.close();
    const again = await pc.open({ copy: app.sync.copy() });
    await world.land();
    assert.deepEqual(deskOf(world, pc.me), ['mug'], 'the old one covered the new one');
    again.sync.signal();
    await world.pass(5 * SECOND);
    assert.deepEqual([deskOf(world, pc.me), onDesk(again)], [['pot'], ['pot']], pc.me);
    const saves = pc.count('me_save');
    for (let n = 0; n < 3; n++) { again.sync.signal(); await world.pass(MINUTE); }
    assert.equal(pc.count('me_save'), saves, pc.me);
  }
});

test('which of my saves are still out: each is known when it lands, however the others went', async () => {
  const start = async () => {
    const { world, pc, app } = await together(), desk = numbered(world, pc, 'desk');
    return { world, pc, app, ...desk, again: (): Promise<App> => { pc.app!.close(); return pc.open(); } };
  };
  // covered by an old one, and what corrects it is lost too, and the office is left: the next visit still corrects it
  {
    const { world, pc, app, put, here, there, again } = await start();
    pc.next('me_save', 'late');
    await put(app, 1);
    await world.pass(DESK_WAIT);
    await put(app, 2);
    await world.pass(DESK_WAIT);
    await world.land();
    assert.equal(there(), 1);
    pc.next('me_save', 'drop', 'drop');
    app.sync.signal();
    await world.pass(DESK_WAIT);
    const last = await again();
    last.sync.signal();
    await world.pass(MINUTE);
    assert.deepEqual([here(last), there()], [2, 2]);
  }
  // the same desk went out twice, and only one of the two has landed when it is read
  {
    const { world, pc, app, put, here, there, again } = await start();
    pc.next('me_save', 'stall', 'hold');
    await put(app, 1);
    await world.pass(DESK_WAIT);
    await again();
    await world.pass(DESK_WAIT);
    const last = await again();
    await pc.release(1);
    await put(last, 2);
    await world.pass(DESK_WAIT);
    assert.equal(there(), 2);
    await pc.release();
    await world.pass(MINUTE);
    assert.deepEqual([here(last), there()], [2, 2]);
  }
  // the desk the server still has is sent again without an answer, and lands after a newer one
  {
    const { world, pc, app, put, here, there } = await start();
    await put(app, 1);
    await world.pass(DESK_WAIT);
    pc.next('me_save', 'late', 'late');
    await put(app, 2);
    await world.pass(DESK_WAIT);
    await put(app, 1);
    await world.pass(DESK_WAIT);
    app.sync.signal();
    await world.pass(DESK_WAIT);
    await put(app, 3);
    await world.pass(DESK_WAIT);
    await world.land();
    assert.equal(there(), 1);
    app.sync.signal();
    await world.pass(MINUTE);
    assert.deepEqual([here(app), there()], [3, 3]);
  }
  // another PC saves in between, so the number has gone far ahead: what is still on its way is not taken for landed
  {
    const { world, pc, app, put, here, there, again } = await start();
    pc.next('me_save', 'stall');
    await put(app, 1);
    await world.pass(DESK_WAIT);
    const last = await again();
    for (let n = 5; n < 8; n++) world.fake.call(OWNER, 'me_save', 'desk', { items: [{ ...MUG, x: n }] });
    await put(last, 2);
    await world.pass(DESK_WAIT);
    assert.equal(there(), 2);
    await pc.release();
    await world.pass(MINUTE);
    assert.deepEqual([here(last), there()], [2, 2]);
  }
  // refused after the office was opened again: it never lands, so nothing is sent twice because of it
  {
    const { world, pc, app, put, sent, again } = await start(), call = world.fake.call;
    world.fake.call = function (who, what, ...args) { return what === 'me_save' && (args[1] as Desk).items[0].x === 1 ? { ok: false, why: 'refused', message: '안 돼요.' } : call.call(this, who, what, ...args); };
    pc.next('me_save', 'hold');
    await put(app, 1);
    await world.pass(DESK_WAIT);
    const last = await again();
    await put(last, 2);
    await world.pass(DESK_WAIT);
    await pc.release();
    const saves = sent().length;
    await put(last, 3);
    await put(last, 2);
    await world.pass(MINUTE);
    assert.equal(sent().length, saves);
  }
});

test('an answer that came after the office was opened again is settled: the same desk from another PC is news, not an old save', async () => {
  for (const slow of ['hold', 'stall'] as const) {
    const { world } = await together(), a = await guestOf(world), b = await guestOf(world);
    a.pc.next('me_save', slow);
    await putOn(a.app, MUG);
    await world.pass(DESK_WAIT);
    a.app.close();
    const again = await a.pc.open({ copy: a.app.sync.copy() });
    await putOn(again, POT);
    await world.pass(DESK_WAIT);
    await a.pc.release();
    await world.pass(5 * SECOND);
    assert.deepEqual([deskOf(world, GUEST), onDesk(again)], [['pot'], ['pot']], slow);
    const saves = a.pc.count('me_save');
    b.app.sync.signal();
    await world.pass(SECOND);
    await putOn(b.app, MUG);
    await world.pass(DESK_WAIT);
    again.sync.signal();
    await world.pass(5 * SECOND);
    assert.deepEqual([onDesk(again), deskOf(world, GUEST), a.pc.count('me_save')], [['mug'], ['mug'], saves], slow);
  }
});

test('a guest without the copy never sends the empty desk of a screen that has nothing on it yet', async () => {
  const { world } = await together(), { pc, app } = await guestOf(world);
  pc.next('me_save', 'lose');
  await putOn(app, MUG);
  await world.pass(DESK_WAIT);
  let again = await pc.open();
  again = await pc.open();
  await world.pass(MINUTE);
  assert.deepEqual([onDesk(again), deskOf(world, GUEST)], [['mug'], ['mug']]);
  // the old save covers the new one while nothing here knows the new one any more: the desk there is taken as it is
  pc.next('me_save', 'late');
  await putOn(again, POT);
  await world.pass(DESK_WAIT);
  await putOn(again, MUG, MUG);
  await world.pass(DESK_WAIT);
  again.close();
  await world.land();
  again = await pc.open();
  await world.pass(MINUTE);
  assert.deepEqual([onDesk(again), deskOf(world, GUEST)], [['pot'], ['pot']]);
});

test('a guest whose table cannot be read, or not be written while the line is down: it says so, and the next visit still sends the desk', async () => {
  for (const [fails, offline] of [['read', false], ['write', true]] as const) for (const next of ['a visit', 'a signal'] as const) {
    const { world } = await together(), { pc } = await guestOf(world), where = `${fails}, then ${next}`;
    pc.failSync = fails;
    const app = await pc.open();
    pc.offline = offline;
    assert.equal(app.state().note, '');
    await putOn(app, MUG);
    await world.pass(MINUTE);
    assert.deepEqual([app.state().note, deskOf(world, GUEST)], [OFFICE_SYNC_NOTES.deskNotNoted, []], where);
    pc.failSync = null; pc.offline = false;
    let now = app;
    if (next === 'a signal') app.sync.signal(); else { const copy = app.sync.copy(); app.close(); now = await pc.open({ copy }); }
    await world.pass(5 * SECOND);
    assert.deepEqual([now.state().note, onDesk(now), deskOf(world, GUEST), 'unsent' in pc.syncFile().desk], ['', ['mug'], ['mug'], false], where);
  }
  // the hand puts back what the server has while the table is unreadable: what waits in the table is older than that
  {
    const { world } = await together(), { pc, app } = await guestOf(world);
    await putOn(app, MUG);
    await world.pass(DESK_WAIT);
    pc.offline = true;
    await putOn(app, POT);
    await world.pass(DESK_WAIT);
    app.close();
    pc.failSync = 'read';
    const again = await pc.open({ copy: app.sync.copy() });
    assert.deepEqual(onDesk(again), ['pot']);
    await putOn(again, MUG);
    pc.failSync = null; pc.offline = false;
    again.sync.signal();
    await world.pass(5 * SECOND);
    assert.deepEqual([onDesk(again), deskOf(world, GUEST), again.state().note], [['mug'], ['mug'], '']);
  }
  // written at last, still without a line: the note goes
  {
    const { world } = await together(), { pc } = await guestOf(world);
    pc.failSync = 'write';
    const app = await pc.open();
    pc.offline = true;
    await putOn(app, MUG);
    await world.pass(DESK_WAIT);
    assert.equal(app.state().note, OFFICE_SYNC_NOTES.deskNotNoted);
    pc.failSync = null;
    await putOn(app, POT);
    await world.pass(DESK_WAIT);
    assert.equal(app.state().note, '');
  }
  // the next visit has no line either, but can write again: from then on the desk is in the table, and survives the app
  const { world } = await together(), { pc } = await guestOf(world);
  pc.failSync = 'read';
  const app = await pc.open();
  await putOn(app, MUG);
  await world.pass(MINUTE);
  pc.failSync = null; pc.offline = true;
  app.close();
  const again = await pc.open({ copy: app.sync.copy() });
  assert.deepEqual([onDesk(again), again.state().note], [['mug'], '']);
  pc.kill();
  pc.offline = false;
  const later = await pc.open();
  await world.settle();
  assert.deepEqual([onDesk(later), deskOf(world, GUEST)], [['mug'], ['mug']]);
});

test('a copy that says "not sent yet" is old news when the run that left sent it after all', async () => {
  const { world } = await together(), a = await guestOf(world), b = await guestOf(world);
  await putOn(a.app, MUG);
  const copy = a.app.sync.copy();
  a.app.close();
  await world.settle();
  assert.deepEqual(deskOf(world, GUEST), ['mug']);
  b.app.sync.signal();
  await world.pass(SECOND);
  await putOn(b.app, POT);
  await world.pass(DESK_WAIT);
  const again = await a.pc.open({ copy });
  await world.pass(MINUTE);
  assert.deepEqual([onDesk(again), deskOf(world, GUEST), a.pc.count('me_save')], [['pot'], ['pot'], 1]);
});

test('the copy brings a desk nobody has drawn yet, or the picture of a drawn thing was lost: the screen gets it all the same', async () => {
  const { world } = await together(), { pc } = await guestOf(world), drawn = togetherDeskArt('drawn-1', 'A');
  pc.offline = true;
  // opened without a line: no office, only the desk that waits in the table
  pc.disk.sync = JSON.stringify({ version: 1, scene: null, local: null, pending: [], arts: {}, desk: { version: 0, mark: '', unsent: { items: [{ kind: 'drawn-1', x: 0, z: 0 }], arts: [drawn] } }, avatar: { version: 0, mark: '' } });
  const shut = await pc.open();
  assert.equal(shut.state().phase, 'failed');
  const copy = shut.sync.copy();
  assert.deepEqual([copy.scene, copy.desk?.items.length], [null, 1]);
  pc.offline = false;
  shut.close();
  const app = await pc.open({ copy });
  await world.settle();
  assert.deepEqual([onDesk(app), deskOf(world, GUEST)], [['drawn-1'], ['drawn-1']]);
  // the drawings file of this PC goes away between two visits
  app.close();
  pc.disk.art = null;
  const again = await pc.open({ copy: app.sync.copy() });
  assert.deepEqual([onDesk(again), again.sync.copy().desk?.arts, pc.count('me_save')], [['drawn-1'], [drawn], 1]);
});

test('a refused desk waits for a change; a desk whose drawing is missing is not sent', async () => {
  const { world } = await together(), { pc, app } = await guestOf(world), call = world.fake.call;
  world.fake.call = function (who, what, ...args) { return what === 'me_save' ? { ok: false, why: 'refused', message: '안 돼요.' } : call.call(this, who, what, ...args); };
  await putOn(app, MUG);
  for (let n = 0; n < 3; n++) { await world.pass(MINUTE); app.sync.signal(); }
  assert.deepEqual([pc.count('me_save'), app.state().note, onDesk(app)], [1, '안 돼요.', ['mug']]);
  world.fake.call = call;
  await putOn(app, { kind: 'drawn-1', x: 0, z: 0 });
  await world.pass(MINUTE);
  assert.deepEqual([pc.count('me_save'), app.state().note], [1, OFFICE_SYNC_NOTES.deskArtMissing]);
  await putOn(app, POT);
  await world.pass(MINUTE);
  assert.deepEqual([pc.count('me_save'), app.state().note, deskOf(world, GUEST)], [2, '', ['pot']]);
});

test('the owner\'s desk waits for the first upload, follows between his PCs, and is put aside before a stranger\'s replaces it', async () => {
  const world = new World(OWNER), pc = new Pc(world);
  // the server has no office, only an old desk of mine: nothing on this PC is exchanged for it
  const before = new Pc(world), file = JSON.stringify({ ...decoratedOffice('one'), myDesk: { items: [MUG] } });
  before.disk.layout = file;
  world.fake.people.set(OWNER, { desk: { items: [POT] }, deskVersion: 3, avatar: null, avatarVersion: 0 });
  assert.deepEqual([onDesk(await before.open()), before.disk.layout, before.kept], [['mug'], file, []]);
  before.app!.close();
  world.fake.people.clear();
  pc.disk.layout = JSON.stringify(decoratedOffice('one'));
  const app = await pc.open();
  await putOn(app, MUG);
  await world.pass(MINUTE);
  assert.equal(pc.count('me_save'), 0);
  app.sync.upload();
  await world.settle();
  assert.deepEqual(deskOf(world, OWNER), ['mug']);
  const b = await another(world);
  assert.deepEqual(onDesk(b.app), ['mug']);
  await putOn(b.app, POT, POT);
  await world.pass(DESK_WAIT);
  app.sync.signal();
  await world.pass(SECOND);
  assert.deepEqual([onDesk(app), read<OfficeSavedLayout>(pc.disk.layout).myDesk!.items.length], [['pot', 'pot'], 2]);
  // a PC that never synced and has its own desk: the server's is used, its own file is kept
  const c = new Pc(world), office = { ...read<OfficeSavedLayout>(b.pc.disk.layout), myDesk: { items: [{ ...MUG }] } };
  c.disk.layout = JSON.stringify(office);
  const appC = await c.open();
  await world.pass(MINUTE);
  assert.deepEqual([onDesk(appC), deskOf(world, OWNER)], [['pot', 'pot'], ['pot', 'pot']]);
  assert.deepEqual(c.disk.others.layout, [JSON.stringify(office)]);
});

test('a character is sent when drawn, taken when there is none here, and never emptied by a PC without one', async () => {
  const { world, pc, app } = await together();
  assert.equal(pc.sent('me_save').some(([part]) => part === 'avatar'), false, 'no character was drawn, none is sent');
  app.art.receive({ avatar: togetherAvatar('A') });
  app.sync.avatarChanged();
  await world.pass(DESK_WAIT);
  assert.deepEqual(world.fake.people.get(OWNER)!.avatar, togetherAvatar('A'));
  const b = await another(world);
  assert.deepEqual(read<OfficeSavedArt>(b.pc.disk.art).avatar, togetherAvatar('A'));
  b.app.close();
  b.pc.disk.art = null;
  await b.pc.open();
  await world.pass(MINUTE);
  assert.deepEqual([world.fake.people.get(OWNER)!.avatarVersion, read<OfficeSavedArt>(b.pc.disk.art).avatar], [1, togetherAvatar('A')]);
});

test('the others: only people on the list, unreadable things as nothing, and the same object when nothing changed', async () => {
  const { world, app } = await together(), g = await guestOf(world);
  await putOn(g.app, MUG);
  g.app.art.receive({ deskArts: [togetherDeskArt('drawn-1', 'A')] });
  g.app.sync.deskChanged();
  await world.pass(DESK_WAIT);
  app.sync.signal();
  await world.pass(SECOND);
  const people = app.state().people;
  assert.deepEqual([[...people.keys()], people.get(GUEST)!.desk!.items[0].kind, people.get(GUEST)!.desk!.arts!.length, people.get(GUEST)!.avatar], [[GUEST], 'mug', 1, null]);
  app.sync.signal();
  await world.pass(5 * SECOND);
  assert.equal(app.state().people, people);
  world.fake.people.set(GUEST, { desk: { items: 'nonsense' }, deskVersion: 9, avatar: { D: 'x' }, avatarVersion: 9 });
  app.sync.signal();
  await world.pass(5 * SECOND);
  assert.deepEqual(app.state().people.get(GUEST), { desk: null, avatar: null });
  world.fake.viewers.delete(GUEST);
  app.sync.signal();
  await world.pass(5 * SECOND);
  assert.deepEqual([...app.state().people.keys()], [], 'taken off the list, gone from the office');
});

test('a development run: the owner does nothing at all, a guest only looks', async () => {
  const { world, pc } = await together();
  const disk = structuredClone(pc.disk), calls = pc.calls.length, app = await pc.open({ canSave: false });
  app.sync.upload(); app.sync.signal(); app.sync.retry();
  await world.pass(MINUTE);
  assert.deepEqual([pc.calls.length, pc.disk, app.state().phase, app.label()], [calls, disk, 'ready', 'one']);
  world.fake.viewers.add(GUEST);
  const guest = new Pc(world, GUEST), seen = await guest.open({ canSave: false });
  await putOn(seen, MUG);
  await world.pass(MINUTE);
  seen.close();
  await world.settle();
  assert.deepEqual([seen.label(), guest.count('me_save'), guest.disk.sync], ['one', 0, null]);
});

test('what is taken from the server can still be read by the versions already installed', async () => {
  const { world, app } = await together('mine');
  await app.tile(30);
  await world.pass(10 * SECOND);
  const b = await another(world);
  for (const { version, parse } of OFFICE_RELEASED_LAYOUT) assert.ok(parse(read(b.pc.disk.layout)), version);
  for (const { version, parse } of OFFICE_RELEASED_ART) assert.ok(parse(read(b.pc.disk.art)), version);
});

// ─── (b) days of anything, in any order ───

test('200 random days: no layout ever disappears without having been put aside, and in the end everybody sees the same office', async () => {
  const seen = { edits: 0, asks: 0, kept: 0, taken: 0, lost: 0, steps: 0 };
  for (let seed = 1; seed <= 200; seed++) {
    const day = await randomDays(seed, 40);
    for (const key of Object.keys(seen) as (keyof typeof seen)[]) seen[key] += day[key];
  }
  // the days really had all of it in them
  assert.ok(seen.edits > 1_000 && seen.asks > 50 && seen.kept > 50 && seen.taken > 50 && seen.lost > 100, JSON.stringify(seen));
});

test('200 random days of desks and characters, with slow and lost saves and many short visits: what the hand did last is what stays', async () => {
  const seen = { hands: 0, visits: 0, faults: 0 };
  for (let seed = 1; seed <= 200; seed++) {
    const day = await randomDesks(seed, 60);
    for (const key of Object.keys(seen) as (keyof typeof seen)[]) seen[key] += day[key];
  }
  assert.ok(seen.hands > 3_000 && seen.visits > 1_000 && seen.faults > 1_500, JSON.stringify(seen));
});
