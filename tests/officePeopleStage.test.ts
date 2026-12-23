// 사무실 4차 B2: 무대의 다른 사람들 — 진짜 무대를 화면 없이 돌려(tests/helpers/officeStageHarness.ts) 통로의 소식이 들어가면 누가 서고, 걷고,
// 앉고, 말하는지를 본다. 걷는 계산과 규칙은 domain/officeRemote.ts(tests/officeRemote.test.ts)에, 그림은 화면 밖 창으로 따로 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp } from '../src/shared/officeLayout.ts';
import { OfficeLiveRoom, parseOfficeMove } from '../src/shared/officeLive.ts';
import type { OfficeLiveEvent, OfficeLiveMove, OfficeLiveRoomOptions } from '../src/shared/officeLive.ts';
import type { OfficeLiveDeed } from '../src/shared/officeDeed.ts';
import { OFFICE_FART_AMOUNT } from '../src/features/office/domain/officeGas.ts';
import { officeArtFromPalette, officeDefaultArt, officeDefaultPaletteFor } from '../src/features/office/domain/officeSprite.ts';
import { officeTurnPointBack } from '../src/features/office/domain/officeTurn.ts';
import type { OfficeSeatLabel } from '../src/features/office/domain/officeNames.ts';
import type { OfficeScene } from '../src/features/office/render/OfficeScene.ts';
import type { OfficeMember, OfficeStageOptions } from '../src/features/office/render/OfficeStage.ts';
import { OFFICE_SAY_SECONDS, officeStackSpeeches } from '../src/features/office/render/officePeople.ts';

/** The default office with these chairs given to these people, and a terrace one empty row below it (a door at x 7..8.5 leads there). */
const office = (owners: Record<string, string> = {}): OfficeLayout => ({
  ...DEFAULT_OFFICE_LAYOUT,
  rooms: [...DEFAULT_OFFICE_LAYOUT.rooms, { id: 'out', name: '테라스', kind: 'terrace', rects: [{ x: 0, z: 12, w: 16, d: 3 }], floor: '#5d7a63', wall: '#d9cfa8' }],
  wallItems: [...DEFAULT_OFFICE_LAYOUT.wallItems, { id: 'terrace-2', kind: 'terrace', side: 'S', line: 11, from: 7, to: 8.5, y0: 0, y1: 2.4 }],
  props: DEFAULT_OFFICE_LAYOUT.props.map((prop) => (owners[prop.id] ? { ...prop, seat: { owner: owners[prop.id] } } : prop)),
});
const member = (id: string, name: string, more: Partial<OfficeMember> = {}): OfficeMember => ({ id, name, desk: null, avatar: null, ...more });
const ME = 'u1', TEAM = [member(ME, '나'), member('u2', '장삐쭈'), member('u3', '허혜원')];
const start = (more: Partial<OfficeStageOptions> = {}, layout = office()) => runOfficeStage({ myId: ME, members: TEAM, ...more }, layout);
const still = (x: number, z: number, d: 'D' | 'U' | 'L' | 'R' = 'D'): OfficeLiveMove => ({ v: 1, x, z, k: 's', d });
const go = (x: number, z: number, ix: number, iz: number): OfficeLiveMove => ({ v: 1, x, z, k: 'g', i: [ix, iz] });
const to = (x: number, z: number, tx: number, tz: number): OfficeLiveMove => ({ v: 1, x, z, k: 'p', t: [tx, tz] });
const sit = (p: string, x: number, z: number): OfficeLiveMove => ({ v: 1, x, z, k: 'c', d: 'U', p });
const here = (...people: Array<[s: string, u: string, at: OfficeLiveMove]>): OfficeLiveEvent => ({ t: 'here', people: people.map(([s, u, at]) => ({ s: s.padEnd(8, '0'), u, at })) });
const moved = (s: string, move: OfficeLiveMove): OfficeLiveEvent => ({ t: 'move', s: s.padEnd(8, '0'), move });
const online = (...ids: string[]): OfficeLiveEvent => ({ t: 'online', ids });
const tell = (run: OfficeStageRun, ...events: OfficeLiveEvent[]) => { for (const event of events) run.stage.applyLive(event); run.frames(1); };
const people = (run: OfficeStageRun) => run.dev.stats().people;
const who = (run: OfficeStageRun) => people(run).map(({ id, as, seat, name }) => [id, as, seat, name]);
const sceneOf = (run: OfficeStageRun) => (run.stage as unknown as { scene: OfficeScene }).scene;
const apart = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const rest = (run: OfficeStageRun) => { run.frames(600); assert.equal(run.asks(), false, 'and then the stage rests'); };

test('nobody to show: no word from the line, or one about nobody I know, leaves the stage as it is — not one drawing, nothing put over it', async () => {
  const run = await start({}, office({ 'p-14': 'u2' })), { draws } = run.dev.stats(), actors = sceneOf(run).actors.children.length;
  for (const event of [{ t: 'signal', what: 'chat' }, { t: 'status', on: true, pace: 'normal' }, { t: 'status', on: false, pace: 'normal' }] as const) { run.stage.applyLive(event); assert.equal(run.asks(), false, event.t); }
  // the app is on at somebody's who is not on the list, and at somebody's who has no chair; a link nobody has introduced
  tell(run, here(['a', 'stranger', still(5, 8)]), online('stranger', 'u3', ME), moved('zzz', go(5, 8, 1, 0)), moved('a', go(5, 8, 1, 0)));
  rest(run);
  assert.deepEqual(people(run), []);
  assert.deepEqual([run.dev.stats().draws, sceneOf(run).actors.children.length], [draws, actors]);
  assert.deepEqual([run.texts('office-people'), run.texts('office-person-name')], [[], []]);
});

test('two real stages: the keys and presses on one walk the same person across the other — a wall, the terrace door, a sofa — and both rest', async () => {
  const line: OfficeLiveMove[] = [], all: OfficeLiveMove[] = [];
  const mine = await start({ onMove: (move) => { line.push(move); all.push(move); } }, office());
  const other = await runOfficeStage({ myId: 'u2', members: TEAM }, office());
  tell(other, here(['mine', ME, mine.stage.liveSpot()]));
  assert.deepEqual(all, [], 'where I stand is asked for, not told');
  const pass = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      mine.frames(1);
      for (const move of line.splice(0)) other.stage.applyLive(moved('mine', parseOfficeMove(JSON.parse(JSON.stringify(move)))!));
      other.frames(1);
    }
  };
  const same = (what: string) => {
    const at = people(other)[0], me = mine.dev.stats().me;
    assert.ok(apart(at, me) <= 0.05, `${what}: ${at.x} ${at.z}, not ${me.x} ${me.z}`);
    assert.deepEqual([at.moving, mine.asks(), other.asks()], [false, false, false], what);
  };
  const hold = (code: string, frames: number) => { mine.key('keydown', { code }); pass(frames); mine.key('keyup', { code }); pass(90); };
  hold('KeyD', 40); same('walked to the right');
  hold('KeyW', 120); same('up against a desk');
  // turned views: the keys are the screen's, what is told is the world's
  mine.stage.setViewTurn(1); pass(90);
  const told = all.length;
  hold('ArrowUp', 30); same('walked up the turned screen');
  const up = officeTurnPointBack(1, 0, -1), first = all[told];
  assert.ok(first.k === 'g' && first.i[0] === up.x && first.i[1] === up.z && up.x !== 0, JSON.stringify(first));
  mine.stage.setViewTurn(0); pass(90);
  mine.dev.walkTo(7.5, 10.5); pass(400); same('pressed on the floor by the terrace door');
  assert.equal(people(other)[0].shown, true);
  // pushing on through the door: told as a jump, and from indoors a person on the terrace is not seen
  hold('KeyS', 60); same('out on the terrace');
  assert.ok(mine.dev.stats().me.z > 12);
  assert.deepEqual([people(other)[0].shown, people(other)[0].name], [false, '']);
  mine.dev.walkTo(12.5, 13.5); pass(400); same('along the terrace');
  mine.dev.walkTo(7.5, 12.5); pass(400);
  mine.key('keydown', { code: 'KeyF' }); pass(120); same('back in with F');
  assert.ok(mine.dev.stats().me.z < 11);
  mine.dev.walkTo(13.5, 7.5); pass(400);
  mine.key('keydown', { code: 'KeyF' }); pass(90); same('sat down on the sofa');
  assert.equal(people(other)[0].seat, 'p-18#2');
  mine.key('keydown', { code: 'KeyF' }); pass(90); same('stood up');
  assert.equal(people(other)[0].seat, null);
  assert.ok(all.length < 40, `${all.length} messages for all of it`);
});

test('looking at the office: they walk about, with their name over the head; the app alone: in their own chair under the chair\'s label; gone: gone', async () => {
  const run = await start({ seatNames: true }, office({ 'p-14': 'u2', 'p-15': 'u3' })), scene = sceneOf(run), before = scene.actors.children.length;
  tell(run, here(['a', 'u2', still(5, 8)]), online('u2', 'u3'));
  assert.deepEqual(who(run), [['u2', 'walk', null, '장삐쭈'], ['u3', 'seat', 'p-15', '']]);
  assert.deepEqual(run.texts('office-person-name').map(({ text, shown }) => [text, shown]), [['장삐쭈', true]]);
  // two more people: a picture and a shadow each
  assert.equal(scene.actors.children.length, before + 4);
  rest(run);
  // u2 closes the office, the app stays on: back to the chair; then u3's app closes
  tell(run, here());
  assert.deepEqual(who(run), [['u2', 'seat', 'p-14', ''], ['u3', 'seat', 'p-15', '']]);
  assert.equal(run.texts('office-person-name').some(({ shown }) => shown), false);
  tell(run, online('u2'));
  assert.deepEqual(who(run), [['u2', 'seat', 'p-14', '']]);
  rest(run);
  let { draws } = run.dev.stats();
  // the same again: nothing to draw
  tell(run, online('u2')); rest(run);
  assert.equal(run.dev.stats().draws, draws);
  // the chair is given to somebody else while they sit there; and they leave: both are seen
  const { deco } = run.deco.getState(), give = (id: string) => run.deco.replace({ ...deco, layout: { ...deco.layout, props: deco.layout.props.map((prop) => (prop.seat ? { ...prop, seat: undefined } : prop.id === id ? { ...prop, seat: { owner: 'u2' } } : prop)) } });
  give('p-12'); run.frames(2);
  assert.deepEqual(who(run), [['u2', 'seat', 'p-12', '']]);
  rest(run);
  ({ draws } = run.dev.stats());
  tell(run, online());
  assert.deepEqual([who(run).length, run.dev.stats().draws], [0, draws + 1]);
  // the line is cut: nobody walks; off the list: not shown whatever the line says
  tell(run, here(['a', 'u2', go(5, 8, 1, 0)], ['b', 'u3', still(6, 8)]));
  assert.equal(who(run).length, 2);
  tell(run, { t: 'status', on: false, pace: 'spent' }, online());
  assert.deepEqual(who(run), []);
  tell(run, here(['a', 'u2', still(5, 8)]));
  run.stage.setMembers([TEAM[0], TEAM[2]]); run.frames(1);
  assert.deepEqual(who(run), []);
  assert.equal(scene.actors.children.length, before);
  assert.equal(run.texts('office-person-name').length, 0);
});

test('my own picture is never put up a second time, even when I am on the list', async () => {
  const run = await start({ members: [], myId: '' }, office({ 'p-14': ME }));
  run.stage.setPeople([{ id: ME, name: '나', avatar: null }, { id: 'u2', name: '둘', avatar: null }]);
  tell(run, here(['a', 'u2', still(5, 8)]), online(ME));
  assert.deepEqual(people(run).map(({ id }) => id).sort(), [ME, 'u2']);
  run.stage.setMyId(ME);
  // (setMembers and setPeople feed the same list: the last one counts)
  run.stage.setPeople([{ id: ME, name: '나', avatar: null }, { id: 'u2', name: '둘', avatar: null }]);
  run.frames(1);
  assert.deepEqual(people(run).map(({ id }) => id), ['u2']);
});

test('19 walking peers share one canvas read per label pass and follow the current canvas offset', async t => {
  const peers = Array.from({ length: 19 }, (_, i) => member('crowd' + i, '동료 ' + i));
  const run = await start({ members: [TEAM[0], ...peers] });
  t.after(() => run.stage.dispose());
  tell(run, here(...peers.map(({ id }, i): [string, string, OfficeLiveMove] =>
    [String(i).padStart(8, '0'), id, go(2 + i % 7, 7.5 + Math.floor(i / 7), 1, 0)])));
  const labels = () => run.texts('office-person-name').filter(label => label.shown);
  const first = labels();
  assert.equal(first.length, peers.length);
  const { people } = run.stage as unknown as { people: { layTags(dt: number): boolean } };
  let reads = 0, x = 13;
  const previous = run.canvas.getBoundingClientRect as () => DOMRect;
  run.canvas.getBoundingClientRect = () => {
    reads++;
    const rect = previous();
    return { ...rect, left: rect.left + x, right: rect.right + x };
  };
  const shifted = (at: string) => at.replace(/^translate\((-?\d+)px/, (_, left) => 'translate(' + (Number(left) + x) + 'px');
  for (x of [13, -11]) {
    reads = 0;
    assert.equal(people.layTags(0), false);
    assert.equal(reads, 1);
    assert.deepEqual(labels(), first.map(label => ({ ...label, at: shifted(label.at) })));
  }
  run.stage.sayOf(peers[7].id, '같이 걸어요');
  reads = 0;
  assert.equal(people.layTags(0), true);
  assert.equal(reads, 1);
  run.frames(10);
  assert.ok(labels().every((label, i) => label.at !== shifted(first[i].at)));
  run.stage.setMembers([TEAM[0], member(peers[7].id, '새 이름')]);
  run.frames(2);
  assert.deepEqual(labels().map(label => label.text), ['새 이름']);
});

test('two links of the same person are one person, the one that moved last; a list that repeats what is known moves nobody', async () => {
  const run = await start();
  tell(run, here(['a', 'u2', still(5, 8)], ['b', 'u2', still(12, 9)]));
  assert.deepEqual(people(run).map(({ id }) => id), ['u2']);
  tell(run, moved('a', go(5, 8, 1, 0))); run.frames(30);
  const walked = people(run)[0];
  assert.ok(walked.x > 6 && walked.x < 7.5 && walked.moving, JSON.stringify(walked));
  // somebody else came: the list is told anew, with each link's last word — the walker does not go back to where that was said
  tell(run, here(['a', 'u2', go(5, 8, 1, 0)], ['b', 'u2', still(12, 9)], ['c', 'u3', still(2, 8)]));
  const on = people(run).find(({ id }) => id === 'u2')!.x;
  assert.ok(on > walked.x && on < walked.x + 0.2, `${walked.x} → ${on}`);
  tell(run, moved('b', still(12, 9, 'L')));
  assert.equal(people(run)[0].x, 12);
  // (a move that was missed comes with the list: that counts as having moved last, too)
  tell(run, here(['a', 'u2', still(4, 8)], ['b', 'u2', still(12, 9, 'L')]));
  assert.equal(people(run)[0].x, 4);
  tell(run, moved('b', still(12, 9, 'R')));
  assert.equal(people(run)[0].x, 12);
  // the link that moved last leaves: the other one is still there
  tell(run, here(['a', 'u2', go(5, 8, 1, 0)], ['c', 'u3', still(2, 8)]));
  assert.ok(people(run)[0].x < 12);
});

test('a third person comes in while somebody walks: the line tells the walker\'s last word again, and whoever already watched does not see them start over', async (t) => {
  for (const how of ['the keys', 'a press on the floor']) {
    const heard: OfficeLiveMove[] = [], mine = await start({ onMove: (move) => rooms.mine.send(move) }), other = await runOfficeStage({ myId: 'u2', members: TEAM }, office());
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_700_000_000_000 });
    // the line itself (shared/officeLive.ts), the way the app runs it, with nothing between the two ends
    const join = (me: string, more: Partial<OfficeLiveRoomOptions>) => {
      const room = new OfficeLiveRoom({ me, usage: { day: '', sent: 0, received: 0, billed: 0, requests: 0 }, random: () => 0.5, out() {}, event() {}, ...more });
      room.setPeople(TEAM.map(({ id }) => id));
      return room;
    };
    const rooms = {
      mine: join(ME, { out: (payload) => rooms.other.message(JSON.parse(JSON.stringify(payload))) }),
      other: join('u2', { event: (event) => { if (event.t === 'move') heard.push(event.move); other.stage.applyLive(event); } }),
    };
    mine.dev.place(1.5, 8.5, 'R'); mine.frames(2);
    rooms.mine.send(mine.stage.liveSpot());
    rooms.mine.enter('mine0000'); rooms.other.enter('other000');
    const state: Record<string, unknown[]> = { mine0000: [rooms.mine.hello()], other000: [rooms.other.hello()] }, seen = () => { for (const room of Object.values(rooms)) room.presence({ ...state }); };
    seen();
    let was = people(other)[0]?.x ?? 1.5, most = 0;
    const pass = (frames: number) => {
      for (let i = 0; i < frames; i++) {
        t.mock.timers.tick(1000 / 60); mine.frames(1); other.frames(1);
        const { x } = people(other)[0];
        most = Math.max(most, Math.abs(x - was)); was = x;
      }
    };
    pass(10);
    if (how === 'the keys') mine.key('keydown', { code: 'KeyD' }); else mine.dev.walkTo(13.5, 8.5);
    pass(80);
    state.third000 = [{ v: 1, u: 'u3', x: 7.5, z: 9.5, d: 'D' }]; seen();
    pass(60);
    const words = heard.filter(({ k }) => k !== 's');
    assert.deepEqual([words.length, words[0]], [2, words[1]], `${how}: the same word came twice`);
    mine.key('keyup', { code: 'KeyD' }); pass(200);
    assert.deepEqual(people(other).map(({ id }) => id).sort(), [ME, 'u3']);
    assert.ok(most < 0.15, `${how}: ${most} cells in one frame`);
    const at = people(other).find(({ id }) => id === ME)!, me = mine.dev.stats().me;
    assert.ok(me.x > 8 && apart(at, me) <= 0.05, `${how}: ${at.x} ${at.z}, not ${me.x} ${me.z}`);
    for (const room of Object.values(rooms)) room.dispose();
    t.mock.timers.reset();
  }
});

test('the same word once more is a sign of life and nothing else: the twelve seconds start anew, the link does not count as having moved', async () => {
  const run = await start(), west = go(5, 8, -1, 0);
  tell(run, here(['a', 'u2', still(5, 8)]), moved('a', west));
  run.frames(600);
  const { x } = people(run)[0];
  assert.ok(x < 1, `up against the wall: ${x}`);
  tell(run, moved('a', west));
  run.frames(300);
  assert.deepEqual([people(run)[0].x, people(run)[0].moving], [x, true], 'fifteen seconds after the first word, five after the second');
  run.frames(460);
  assert.equal(people(run)[0].moving, false);
  // two links of one person, and somebody comes in: both say again what they last said. The one that moved last is still the one that did
  tell(run, here(['a', 'u2', west], ['b', 'u2', still(12, 9)]), moved('b', still(12, 9, 'L')));
  assert.equal(people(run)[0].x, 12);
  rest(run);
  for (const event of [moved('b', still(12, 9, 'L')), moved('a', west)]) { run.stage.applyLive(event); assert.equal(run.asks(), false, 'nothing to look at'); }
  tell(run, online('u2'));
  assert.equal(people(run)[0].x, 12);
});

test('their own drawing, and the default look that is theirs when they have none; a new drawing is put on the same person', async () => {
  const run = await start(), scene = sceneOf(run), given: unknown[] = [], changed: unknown[] = [];
  const add = scene.addPerson.bind(scene), set = scene.setPersonArt.bind(scene);
  scene.addPerson = (art, see) => { given.push(art); return add(art, see); };
  scene.setPersonArt = (person, art) => { changed.push(art); set(person, art); };
  tell(run, here(['a', 'u2', still(5, 8)], ['b', 'u3', still(6, 8)]));
  assert.deepEqual(given, [officeArtFromPalette(officeDefaultPaletteFor('u2')), officeArtFromPalette(officeDefaultPaletteFor('u3'))]);
  const drawn = officeDefaultArt();
  run.stage.setMembers([TEAM[0], { ...TEAM[1], avatar: drawn }, TEAM[2]]); run.frames(1);
  assert.deepEqual(changed, [drawn]);
  // the same picture read again from the server is a new object of the same dots: nothing is painted
  run.stage.setMembers([TEAM[0], { ...TEAM[1], avatar: structuredClone(drawn) }, TEAM[2]]); run.frames(1);
  assert.equal(changed.length, 1);
  assert.equal(given.length, 2);
});

test('the stage stays awake while somebody walks and rests when all stand; someone walking on the terrace costs no drawing indoors', async () => {
  const run = await start();
  tell(run, here(['a', 'u2', still(2.5, 8)]));
  rest(run);
  tell(run, moved('a', to(2.5, 8, 9.5, 8.5)));
  let { draws } = run.dev.stats();
  run.frames(30);
  assert.ok(run.asks() && run.dev.stats().draws >= draws + 29, 'every frame is drawn');
  run.frames(200);
  assert.deepEqual([people(run)[0].x, people(run)[0].z, people(run)[0].moving], [9.5, 8.5, false]);
  rest(run);
  tell(run, moved('a', still(2.5, 13.5))); run.frames(5); rest(run);
  ({ draws } = run.dev.stats());
  tell(run, moved('a', to(2.5, 13.5, 12.5, 13.5))); run.frames(30);
  assert.deepEqual([run.asks(), run.dev.stats().draws], [true, draws]);
  assert.ok(people(run)[0].x > 3.5 && !people(run)[0].shown);
  rest(run);
  assert.equal(run.dev.stats().draws, draws);
  // I go out: there they are
  run.dev.walkTo(7.5, 10.5); run.frames(400);
  run.key('keydown', { code: 'KeyF' }); run.frames(60);
  assert.deepEqual([people(run)[0].shown, people(run)[0].name], [true, '장삐쭈']);
});

test('doors open for whoever walks up to them, not for someone whose app is merely on', async () => {
  const run = await start({}, office({ 'p-15': 'u3' })), scene = sceneOf(run), asked: Array<ReadonlyArray<{ x: number; z: number }>> = [], step = scene.stepDoors.bind(scene);
  scene.stepDoors = (walkers, ...more) => { asked.push(walkers.map(({ x, z }) => ({ x, z }))); return step(walkers, ...more); };
  tell(run, here(['a', 'u2', still(5, 8)]), online('u3'));
  const { x, z } = run.dev.stats().me;
  assert.equal(people(run).length, 2);
  assert.deepEqual(asked.at(-1), [{ x, z }, { x: 5, z: 8 }], 'me first');
});

test('a seat somebody sits in is passed over: F takes the next one; a chair whose owner is away but sat in by me is not given to the picture of the owner', async () => {
  const run = await start({ onMove: () => {} }, office({ 'p-18': 'u3' }));
  run.dev.walkTo(13.5, 7.5); run.frames(200);
  tell(run, here(['a', 'u2', sit('p-18#2', 13.5, 6.6)]));
  assert.equal(people(run)[0].seat, 'p-18#2');
  run.key('keydown', { code: 'KeyF' }); run.frames(30);
  const spot = run.stage.liveSpot();
  assert.ok(spot.k === 'c' && spot.p !== 'p-18#2' && spot.p.startsWith('p-18#'), JSON.stringify(spot));
  // and alone there again it is the nearest one once more
  run.key('keydown', { code: 'KeyF' }); run.frames(30);
  run.dev.place(13.5, 7.5, 'U');
  tell(run, here()); run.frames(5);
  run.key('keydown', { code: 'KeyF' }); run.frames(30);
  const alone = run.stage.liveSpot();
  assert.ok(alone.k === 'c' && alone.p === 'p-18#2', JSON.stringify(alone));
  // a stool with an owner: anybody's while they are away, theirs while their app is on
  const { deco } = run.deco.getState(), stool: OfficeProp = { id: 'p-90', kind: 'stool', x: 9, z: 9, rot: 0, seat: { owner: 'u3' } };
  run.key('keydown', { code: 'KeyF' }); run.frames(5);
  run.deco.replace({ ...deco, layout: { ...deco.layout, props: [...deco.layout.props.filter(({ id }) => id !== 'p-18'), stool] } });
  run.dev.place(9.5, 10.5, 'U'); tell(run, online('u3')); run.frames(5);
  assert.deepEqual(who(run), [['u3', 'seat', 'p-90', '']]);
  run.key('keydown', { code: 'KeyF' }); run.frames(5);
  assert.equal(run.dev.stats().seated, false);
  tell(run, online()); run.frames(5);
  run.key('keydown', { code: 'KeyF' }); run.frames(5);
  assert.equal(run.dev.stats().seated, true);
});

test('my chair is taken: somebody whose app is on is not drawn where I, or a walker, already sit', async () => {
  const run = await start({}, office({ 'p-14': 'u2' }));
  tell(run, online('u2'));
  assert.deepEqual(who(run), [['u2', 'seat', 'p-14', '']]);
  tell(run, here(['b', 'u3', sit('p-14', 3, 6.5)]));
  assert.deepEqual(who(run), [['u3', 'walk', 'p-14', '허혜원']]);
  tell(run, here());
  assert.deepEqual(who(run), [['u2', 'seat', 'p-14', '']]);
  // their chair is mine now (I chose it as my seat) and I sit down
  run.deco.replace({ ...run.deco.getState().deco, mySeat: 'p-14' });
  run.dev.walkTo(3.5, 7.5); run.frames(300);
  assert.deepEqual(who(run), [['u2', 'seat', 'p-14', '']], 'until I sit');
  run.key('keydown', { code: 'KeyF' }); run.frames(30);
  assert.equal(run.dev.stats().seated, true);
  assert.deepEqual(who(run), []);
});

test('the labels of the chairs: lifted over whoever sits there; hidden where the same name already stands over a head, but not while decorating', async () => {
  const run = await start({ seatNames: true }, office()), name = (id: string, text: string): OfficeProp => ({ ...DEFAULT_OFFICE_LAYOUT.props.find((prop) => prop.id === id)!, seat: { name: text, owner: id === 'p-14' ? 'u2' : 'u3' } });
  const { deco } = run.deco.getState();
  run.deco.replace({ ...deco, layout: { ...deco.layout, props: deco.layout.props.map((prop) => (prop.id === 'p-14' || prop.id === 'p-15' ? name(prop.id, prop.id === 'p-14' ? '장삐쭈' : '허혜원') : prop)) } });
  run.frames(5);
  const layer = (run.stage as unknown as { seatLabels: { set(list: readonly OfficeSeatLabel[], shown: boolean): boolean } }).seatLabels, set = layer.set.bind(layer);
  let last: readonly OfficeSeatLabel[] = [];
  layer.set = (list, shown) => { last = list; return set(list, shown); };
  const label = (id: string) => last.find((one) => one.id === id);
  const labels = () => run.dev.stats().seatLabels.filter((text) => text === '장삐쭈' || text === '허혜원').sort();
  assert.deepEqual(labels(), ['장삐쭈', '허혜원']);
  tell(run, online('u2', 'u3')); run.frames(2);
  assert.deepEqual(labels(), ['장삐쭈', '허혜원'], 'the app is on: the label is their name');
  assert.ok(label('p-14')!.lift! > 0 && label('p-15')!.lift! > 0, 'over their heads');
  tell(run, here(['a', 'u2', sit('p-14', 3, 6.5)])); run.frames(2);
  assert.deepEqual([labels(), people(run).find(({ id }) => id === 'u2')!.name], [['허혜원'], '장삐쭈']);
  run.deco.setOn(true); run.frames(2);
  assert.deepEqual(labels(), ['장삐쭈', '허혜원']);
  // I have a chair in my hand when somebody gets up elsewhere: its label stays in my hand with it
  const at = label('p-15')!.x;
  run.deco.setTool('prop'); run.deco.pointerDown({ x: 5, z: 6.5 }); run.deco.pointerMove({ x: 7, z: 8.5 }); run.frames(2);
  const held = label('p-15')!.x;
  assert.notEqual(held, at);
  tell(run, moved('a', still(3.5, 7.5))); run.frames(2);
  assert.equal(label('p-15')!.x, held);
  tell(run, moved('a', sit('p-14', 3, 6.5)));
  run.deco.cancel(); run.deco.setOn(false); run.frames(2);
  assert.deepEqual(labels(), ['허혜원']);
  tell(run, moved('a', still(3.5, 7.5))); run.frames(2);
  assert.deepEqual(labels(), ['장삐쭈', '허혜원'], 'stood up: the chair has its label back');
});

test('the layout changes: a walker goes round what was put in the way, a sitter moves with the chair', async () => {
  const run = await start();
  const put = (change: (props: readonly OfficeProp[]) => OfficeProp[]) => { const { deco } = run.deco.getState(); run.deco.replace({ ...deco, layout: { ...deco.layout, props: change(deco.layout.props) } }); };
  tell(run, here(['a', 'u2', to(1.5, 8.5, 10.5, 8.5)], ['b', 'u3', sit('p-14', 3, 6.5)])); run.frames(20);
  const before = people(run).find(({ id }) => id === 'u3')!;
  put((props) => [...props.map((prop) => (prop.id === 'p-14' ? { ...prop, x: prop.x - 1 } : prop)), ...[7, 8, 9].map((z, n): OfficeProp => ({ id: `new-${n}`, kind: 'cabinet', x: 5, z, rot: 0 }))]);
  run.frames(400);
  const [walker, sitter] = ['u2', 'u3'].map((id) => people(run).find((one) => one.id === id)!);
  assert.deepEqual([walker.x, walker.z], [10.5, 8.5], 'there all the same, round the cabinets');
  assert.equal(sitter.x, before.x - 1);
});

// ─── what is said ───

test('a bubble stands over the speaker for five seconds, a newer one stacks over it and each goes on its own time; mine too, and it goes before the little ones', async () => {
  const away: unknown[] = [], run = await start({ onSpeechAway: (...said) => away.push(said) });
  tell(run, here(['a', 'u2', still(5, 8)], ['b', 'u3', still(9, 8.5)]));
  rest(run);
  const { draws } = run.dev.stats(), says = () => run.texts('office-person-say').map(({ text, shown }) => [text, shown]);
  run.stage.sayOf('u2', '안녕하세요');
  assert.deepEqual(says(), [['안녕하세요', true]]);
  assert.match(run.texts('office-person-say')[0].at, /^translate\(-?\d+px, -?\d+px\) translate\(-50%, -100%\)$/, 'in its place at once');
  run.frames(60);
  assert.deepEqual([run.asks(), run.dev.stats().draws], [true, draws], 'time passes, and the office under it is not drawn again');
  run.stage.sayOf('u2', '두 번째'); run.stage.sayOf('u3', '네');
  assert.deepEqual(says(), [['안녕하세요', true], ['두 번째', true], ['네', true]]);
  run.frames(OFFICE_SAY_SECONDS * 60 - 5);
  assert.deepEqual(says().map(([text]) => text), ['두 번째', '네'], 'the first went on its own time');
  run.frames(10);
  assert.deepEqual(says(), []);
  assert.equal(run.asks(), false);
  run.stage.sayOf(ME, '나도 안녕'); run.frames(1);
  assert.deepEqual(says(), [['나도 안녕', true]]);
  const up = () => run.texts('office-bubble').filter(({ shown }) => shown).map(({ text }) => text);
  run.stage.fart(); run.frames(2);
  assert.deepEqual(up(), ['나도 안녕']);
  run.frames(OFFICE_SAY_SECONDS * 60);
  run.stage.fart(); run.frames(2);
  assert.deepEqual(up(), ['뿡~']);
  run.stage.sayOf(ME, '앗'); run.frames(1);
  assert.deepEqual(up(), ['앗'], 'what I say takes its place');
  assert.deepEqual(away, []);
});

test('lines said one after another stack over the speaker — the newest by the head, three at most, none covering another — and each goes on its own time', async () => {
  const run = await start();
  run.page.letters = { w: 12, h: 20 };
  tell(run, here(['a', 'u2', still(5, 8)]));
  rest(run);
  const boxes = () => run.texts('office-person-say').filter(({ shown }) => shown).map(({ text, at }) => {
    const [, x, y] = /^translate\((-?\d+)px, (-?\d+)px\)/.exec(at)!.map(Number);
    return { text, x, y, h: 20 };
  }).sort((p, q) => q.y - p.y);
  const up = () => boxes().map(({ text }) => text);
  run.stage.sayOf('u2', '하나'); run.frames(1);
  const [alone] = boxes();
  run.frames(29); run.stage.sayOf('u2', '둘입니다'); run.frames(30); run.stage.sayOf('u2', '셋'); run.frames(1);
  assert.deepEqual(up(), ['셋', '둘입니다', '하나'], 'from the head up');
  const [c, b, a] = boxes();
  assert.equal(c.y, alone.y, 'the newest stands where a single one stands (over the name)');
  assert.deepEqual([b.y, a.y], [c.y - c.h - 4, c.y - c.h - 4 - b.h - 4], 'one over the other, the gap the bubbles keep');
  assert.ok(a.x === b.x && b.x === c.x);
  run.stage.sayOf('u2', '넷'); run.frames(1);
  assert.deepEqual(up(), ['넷', '셋', '둘입니다'], 'a fourth takes the oldest away');
  // '둘입니다' was said first of those three (32 frames ago): it goes first, and the rest settle down by the head
  run.frames(OFFICE_SAY_SECONDS * 60 - 30);
  assert.deepEqual(up(), ['넷', '셋']);
  assert.equal(boxes()[0].y, alone.y);
  run.frames(40);
  assert.deepEqual(up(), []);
  rest(run);
});

// ─── once-only things: a fart, a window ───

const did = (u: string, deed: OfficeLiveDeed): OfficeLiveEvent => ({ t: 'deed', u, deed });
const fartAt = (x: number, z: number, h = '#f0a6c8'): OfficeLiveDeed => ({ v: 1, k: 'f', x, z, d: 'D', h });
const opened = (run: OfficeStageRun) => run.dev.stats().gas.open;
const bubbles = (run: OfficeStageRun) => run.texts('office-bubble').filter(({ shown }) => shown).map(({ text }) => text);
const gasOf = (run: OfficeStageRun) => (run.stage as unknown as { gas: { fart(fart: object): boolean } }).gas;

test('a fart is told once, in my colour and from where I stand, and comes out the same on the other screen; not every cloud they claim is let in', async () => {
  const mine: OfficeLiveDeed[] = [], a = await start({ onDeed: (deed) => mine.push(deed) }), b = await start({ myId: 'u2' });
  a.dev.place(5.123, 8.456, 'L');
  assert.equal(a.stage.fart(), true);
  a.stage.fart();
  assert.deepEqual(mine, [{ v: 1, k: 'f', x: 5.123, z: 8.456, d: 'L', h: '#b5d568' }], 'the second press within 0.8 seconds is nothing at all');
  const got: object[] = [], gas = gasOf(b), fart = gas.fart.bind(gas);
  gas.fart = (one) => { got.push(one); return fart(one); };
  tell(b, here(['a', ME, still(5, 8)]));
  rest(b);
  tell(b, did(ME, fartAt(5, 8)));
  assert.deepEqual(got, [{ x: 5, z: 8, dir: 'D', color: '#f0a6c8', amount: OFFICE_FART_AMOUNT }], 'in their colour, not mine');
  assert.deepEqual([b.dev.stats().gas.live, bubbles(b)], [true, ['뿡~']]);
  const person = sceneOf(b).actors.children, up = () => Math.max(...person.map((one) => one.position.y));
  b.frames(5);
  assert.ok(up() > 0.1, 'a little hop');
  b.frames(20);
  assert.ok(up() < 0.05);
  // the word is gone after a moment, and what they say goes before it
  b.frames(90);
  assert.deepEqual(bubbles(b), []);
  b.stage.sayOf(ME, '미안');
  tell(b, did(ME, fartAt(5, 8)));
  assert.deepEqual([bubbles(b), got.length], [['미안'], 2]);
  for (let i = 0; i < 10; i++) tell(b, did(ME, fartAt(5, 8)));
  assert.equal(got.length, 2, 'twice a second at most, from each of them');
  tell(b, did('u3', fartAt(9, 8.5)));
  assert.equal(got.length, 3);
});

test('a fart from one who is not here, with motion off, or while the window is hidden: no hop, nothing saved up for later', async () => {
  const run = await start({ reduceMotion: true });
  tell(run, here(['a', 'u2', still(5, 8)]));
  tell(run, did('u2', fartAt(5, 8)));
  run.frames(5);
  assert.deepEqual([bubbles(run), Math.max(...sceneOf(run).actors.children.map((one) => one.position.y)) < 0.05], [['뿡~'], true]);
  const other = await start();
  tell(other, did('u2', fartAt(5, 8)));
  assert.deepEqual([other.dev.stats().gas.live, bubbles(other)], [true, []], 'the cloud is there, with nobody to say the word');
  const hidden = await start();
  tell(hidden, here(['a', 'u2', still(5, 8)]));
  await hidden.hide(true);
  hidden.stage.applyLive(did('u2', fartAt(5, 8)));
  await hidden.hide(false); hidden.frames(5);
  assert.deepEqual([hidden.dev.stats().gas.live, bubbles(hidden)], [false, []]);
});

test('a window opened on one screen opens on the other, and is not told back; one this office does not have is passed over', async () => {
  const mine: OfficeLiveDeed[] = [], a = await start({ onDeed: (deed) => mine.push(deed) }), back: OfficeLiveDeed[] = [], b = await start({ myId: 'u2', onDeed: (deed) => back.push(deed) });
  tell(b, here(['a', ME, still(5, 8)]));
  assert.equal(a.dev.toggleVent('window-1'), true);
  assert.equal(a.dev.toggleVent('no-such'), false);
  assert.deepEqual(mine, [{ v: 1, k: 'w', p: 'window-1', o: 1 }]);
  tell(b, did(ME, mine[0]));
  assert.deepEqual(opened(b), ['window-1']);
  rest(b);
  const { draws } = b.dev.stats();
  tell(b, did(ME, mine[0]), did(ME, { v: 1, k: 'w', p: 'no-such', o: 1 }));
  b.frames(30);
  assert.deepEqual([opened(b), b.dev.stats().draws], [['window-1'], draws], 'already so: nothing is drawn again');
  tell(b, did(ME, { v: 1, k: 'n', w: ['terrace-1', 'no-such'] }));
  assert.deepEqual(opened(b), ['terrace-1'], 'the whole of what is open: the rest is shut');
  a.dev.toggleVent('window-1');
  assert.deepEqual([mine.at(-1), back], [{ v: 1, k: 'w', p: 'window-1', o: 0 }, []]);
});

test('whoever comes in later is told which windows are open: by one of those already here, once, and only if somebody has touched a window', async () => {
  const plays = (event: OfficeLiveEvent): OfficeLiveEvent => (event.t === 'here' ? { ...event, people: event.people.map((one) => ({ ...one, j: 1 as const })) } : event);
  const at = still(5, 8), on: OfficeLiveEvent = { t: 'status', on: true, pace: 'normal' }, said: OfficeLiveDeed[] = [];
  const run = await start({ onDeed: (deed) => said.push(deed) }), vents = () => said.splice(0).filter((deed) => deed.k === 'n');
  // (the clock here only moves while the stage is awake: a word over my head keeps it so)
  const wait = (one: OfficeStageRun, me: string) => { one.stage.sayOf(me, '...'); one.frames(240); };
  tell(run, on, plays(here(['a', 'u2', at])));
  wait(run, ME);
  tell(run, plays(here(['a', 'u2', at], ['b', 'u3', at])));
  assert.deepEqual(vents(), [], 'nobody has touched one');
  run.dev.toggleVent('window-1');
  said.length = 0;
  tell(run, plays(here(['a', 'u2', at])));
  assert.deepEqual(vents(), [], 'somebody left');
  tell(run, plays(here(['a', 'u2', at], ['c', 'u3', at])));
  assert.deepEqual(vents(), [{ v: 1, k: 'n', w: ['window-1'] }]);
  tell(run, plays(here(['a', 'u2', at], ['c', 'u3', at])));
  assert.deepEqual(vents(), []);
  // not the first of those here: the first one does it — but an old app cannot (no j), so then it is me
  const last: OfficeLiveDeed[] = [], other = await start({ myId: 'u3', onDeed: (deed) => last.push(deed) });
  tell(other, on, plays(here(['a', ME, at])), did(ME, { v: 1, k: 'n', w: ['window-1'] }));
  wait(other, 'u3');
  tell(other, plays(here(['a', ME, at], ['b', 'u2', at])));
  assert.deepEqual(last, []);
  tell(other, here(['a', ME, at]), here(['a', ME, at], ['c', 'u2', at]));
  assert.deepEqual(last, [{ v: 1, k: 'n', w: ['window-1'] }]);
  // back on the line after a break: those who stayed are not newcomers, they know better than I do
  tell(other, { t: 'status', on: false, pace: 'normal' }, on, plays(here(['x', 'u2', at])), plays(here(['x', 'u2', at], ['y', ME, at])));
  assert.equal(last.length, 1);
});

test('다른 공간·미접속자는 아래 로그로 넘기고, 같은 공간의 화면 밖 동료는 방향 말풍선을 띄운다', async () => {
  const away: Array<[string, string]> = [], run = await start({ onSpeechAway: (id, text) => away.push([id, text]) });
  tell(run, here(['a', 'u2', still(5, 13.5)]));
  run.stage.sayOf('u2', '밖이에요'); run.stage.sayOf('u3', '앱만 켜 뒀어요');
  assert.deepEqual(away.splice(0), [['u2', '밖이에요'], ['u3', '앱만 켜 뒀어요']]);
  assert.deepEqual(run.texts('office-person-say'), []);
  tell(run, moved('a', still(5, 8)));
  run.stage.sayOf('u2', '들어왔어요');
  assert.deepEqual([away.length, run.texts('office-person-say').length], [0, 1]);
  // they walk out while it is up: it is not left hanging in the office
  tell(run, moved('a', still(5, 13.5)));
  assert.deepEqual(run.texts('office-person-say').map(({ shown }) => shown), [false]);
  // past the edge: a small window, me in one corner and them in the other
  tell(run, moved('a', still(14.5, 9.5)));
  run.resize(300, 200); run.dev.place(0.5, 1.5, 'D'); run.frames(120);
  run.stage.sayOf('u2', '저 끝이에요');
  assert.deepEqual(away, []);
  const edge = run.texts('office-person-say').find(one=>one.text==='저 끝이에요');
  assert.ok(edge?.shown);
  const [,edgeX,edgeY]=/translate\((\d+)px, (\d+)px\)/.exec(edge.at)!.map(Number);
  assert.ok(edgeX>=0&&edgeX<=300&&edgeY>=0&&edgeY<=200);
  // (I am out of sight only while decorating far away from myself; my own words are in the chat)
  (run.stage as unknown as { project(): null }).project = () => null;
  run.stage.sayOf(ME, '나'); run.stage.sayOf('u2', '또');
  assert.deepEqual(away, [['u2', '또']]);
});

test('a hidden window keeps no bubbles: what was said long ago does not come up on the way back', async () => {
  const away: unknown[] = [], run = await start({ onSpeechAway: (...said) => away.push(said) });
  tell(run, here(['a', 'u2', still(5, 8)]));
  run.stage.sayOf('u2', '잠깐만요'); run.frames(5);
  await run.hide(true);
  assert.deepEqual(run.texts('office-person-say'), []);
  run.stage.sayOf('u2', '안 보이는 동안');
  await run.hide(false); run.frames(3);
  assert.deepEqual([run.texts('office-person-say'), away], [[], []]);
  assert.equal(people(run).length, 1, 'and they still stand there');
  run.stage.sayOf('u2', '다시'); assert.equal(run.texts('office-person-say').length, 1);
});

test('bubbles that would cover each other are stacked: the one nearer the bottom keeps its place', () => {
  const box = (x: number, y: number, w = 100, h = 24) => ({ x, y, w, h });
  assert.deepEqual(officeStackSpeeches([]), []);
  assert.deepEqual(officeStackSpeeches([box(0, 100), box(300, 100)]), [100, 100], 'apart: where they are');
  const two = officeStackSpeeches([box(0, 90), box(40, 100)]);
  assert.equal(two[1], 100);
  assert.ok(two[0] <= 100 - 24, 'clear of the one below');
  // five people in one spot, and a tall one among them: no two overlap
  const crowd = [box(0, 100), box(10, 96, 160, 70), box(-20, 104), box(30, 99), box(5, 60, 90, 40)], bottoms = officeStackSpeeches(crowd);
  for (let a = 0; a < crowd.length; a++) for (let b = 0; b < a; b++) assert.ok(bottoms[a] <= bottoms[b] - crowd[b].h || bottoms[b] <= bottoms[a] - crowd[a].h, `${a} and ${b}: ${bottoms}`);
});

// ─── coming in, and Enter ───

test('where I start: the place given for coming in, or the layout\'s own start', async () => {
  const given = await start({ enterAt: { x: 5.5, z: 9.5, dir: 'R' } });
  assert.deepEqual(given.stage.liveSpot(), still(5.5, 9.5, 'R'));
  assert.deepEqual((await start()).stage.liveSpot(), still(7.5, 8.5, 'U'));
  // where I start is told when the line is joined, not here — unless I could not stay there (a desk was put on the spot)
  const told: OfficeLiveMove[] = [], onMove = (move: OfficeLiveMove) => { told.push(move); };
  await start({ onMove });
  assert.deepEqual(told, []);
  const out = await start({ onMove, enterAt: { x: 3, z: 4.5, dir: 'D' } }), { x, z } = out.dev.stats().me;
  assert.ok(apart({ x, z }, { x: 3, z: 4.5 }) > 0.5);
  assert.deepEqual(told, [still(x, z)]);
});

test('Enter in the stage: asks for the chat and lets go of the keys; left alone when nobody wants it, over a field, while decorating, with a panel open', async () => {
  let wanted = 0, on = true;
  const told: OfficeLiveMove[] = [], run = await start({ onChatKey: () => { wanted += 1; return on; }, onMove: (move) => { told.push(move); } });
  const enter = () => run.key('keydown', { code: 'Enter' }).defaultPrevented;
  // (as the engine answers: a button pressed with the mouse is not 'visible' when the focus comes, and is from the next key on)
  const button = (visible: boolean) => { const one = { tagName: 'BUTTON', visible, closest: (selector: string) => (selector.split(',').includes('button') ? {} : null), matches: () => one.visible }; return one; };
  run.key('keydown', { code: 'KeyD' }); run.frames(10);
  assert.deepEqual([enter(), wanted], [true, 1]);
  run.frames(10);
  assert.deepEqual([run.dev.stats().me.moving, told.at(-1)?.k], [false, 's'], 'the keyup will go to the chat field: I do not walk on');
  const pressed = button(false);
  run.focus(pressed); pressed.visible = true;
  assert.deepEqual([enter(), wanted], [true, 2], 'a button pressed with the mouse');
  run.focus(null); run.focus(pressed);
  assert.deepEqual([enter(), wanted], [false, 2], 'the same button again, with Tab this time');
  run.focus(button(true));
  assert.deepEqual([enter(), wanted], [false, 2], 'a button picked with the keyboard');
  run.focus({ tagName: 'INPUT', type: 'text' });
  assert.deepEqual([enter(), wanted], [false, 2], 'a field');
  run.focus(null);
  run.deco.setOn(true);
  assert.deepEqual([enter(), wanted], [false, 2], 'decorating');
  run.deco.setOn(false);
  run.stage.setOpen('whiteboard');
  assert.deepEqual([enter(), wanted], [false, 2], 'a panel is open');
  run.stage.setOpen(null);
  // the shared office is switched off, or there is no chat at all: the key goes on as it always did
  on = false;
  run.key('keydown', { code: 'KeyD' }); run.frames(5);
  assert.deepEqual([enter(), wanted], [false, 3]);
  run.frames(5);
  assert.equal(run.dev.stats().me.moving, true, 'and I walk on');
  const alone = await start();
  assert.equal(alone.key('keydown', { code: 'Enter' }).defaultPrevented, false);
});

test('a hundred come and go: the stage holds no more than before, and leaving takes everything along', async () => {
  const run = await start({}, office({ 'p-14': 'u2' })), scene = sceneOf(run), owned = (scene as unknown as { owned: Set<unknown> }).owned, before = owned.size;
  for (let n = 0; n < 100; n++) {
    tell(run, here([`a${n}`, 'u2', go(5, 8, 1, 0)], [`b${n}`, 'u3', still(6, 8)]));
    run.stage.sayOf('u2', '안녕'); run.frames(2);
    assert.equal(people(run).length, 2);
    tell(run, here(), online(n % 2 ? 'u2' : 'u3'));
  }
  tell(run, online());
  assert.deepEqual([owned.size, people(run).length, run.texts('office-person-name').length, run.texts('office-person-say').length], [before, 0, 0, 0]);
  tell(run, here(['a', 'u2', still(5, 8)])); run.stage.sayOf('u2', '안녕');
  run.stage.dispose();
  assert.deepEqual([run.texts('office-people'), run.texts('office-person-name'), run.texts('office-person-say')], [[], [], []]);
  run.stage.applyLive(here(['a', 'u2', still(5, 8)])); run.stage.sayOf('u2', '안녕'); run.stage.setPeople([]);
});
