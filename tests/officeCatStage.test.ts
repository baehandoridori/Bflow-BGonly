import test from 'node:test';
import assert from 'node:assert/strict';
import type { OfficeCatDeed, OfficeCatStage } from '../src/shared/officeCat.ts';
import type { OfficeLiveDeed } from '../src/shared/officeDeed.ts';
import type { OfficeCatHome } from '../src/features/office/cat/render/OfficeCat.ts';
import type { OfficeStageOptions } from '../src/features/office/render/OfficeStage.ts';
import { catDice } from '../src/features/office/cat/catDice.ts';
import type { CatStep } from '../src/features/office/cat/catPlan.ts';
import { OFFICE_THINGS } from '../src/features/office/domain/officeThings.ts';
import { catOffice, catSlotThat } from './helpers/officeCatWorld.ts';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';

/**
 * The cat on the real stage: what the mouse and F do to it, when it is put down by itself, and what the stage draws while nothing but the cat
 * moves. The cat's own reckoning is in officeCatBrain · Day · Mess, its pictures in officeCatRender.
 */

/** 2026-12-23, 10 in the morning in Seoul. */
const TEN = Date.UTC(2026, 11, 23, 1);
/** From then on: when it soon sits still on the floor, in this part of the office. */
const seated = (x0: number, x1: number) => catSlotThat(({ t0, steps }) => steps.some((step) => step.t0 < t0 + 60_000 && step.t1 - step.t0 > 9_000 && step.y === 0 && !step.to && !step.path && step.move !== 'curl' && step.x > x0 && step.x < x1 && step.z > 1 && step.z < 7.6), TEN);
const START = seated(2, 14);
const luck = Math.random;
test.after(() => { Math.random = luck; });

async function cats({ stage = 3 as OfficeCatStage, home: more = {} as Partial<OfficeCatHome>, start = START, layout = catOffice(), ...options }: { stage?: OfficeCatStage; home?: Partial<OfficeCatHome>; start?: number; layout?: ReturnType<typeof catOffice> } & Partial<OfficeStageOptions> = {}) {
  let run: OfficeStageRun | null = null;
  // the same dice every time: when it comes to see me is a matter of luck
  Math.random = catDice(20261223);
  const deeds: OfficeCatDeed[] = [], others: OfficeLiveDeed[] = [], earned: string[] = [], notes = new Map<string, string>([['greet', String(start)]]), told: string[] = [], seen = { tag: null as { x: number; y: number } | null, tags: 0, say: null as string | null };
  const home: OfficeCatHome = {
    now: () => start + (run?.clock() ?? 0), bond: () => ({ stage, warm: 0.5, given: false, gifts: [0, 0, 0, 0, 0, 0, 0, 0] }), earn: (what) => { earned.push(what); }, mess: async () => true,
    recall: (key) => notes.get(key) ?? null, keep: (key, value) => { notes.set(key, value); }, tag: (at) => { seen.tag = at; seen.tags++; }, say: (text) => { seen.say = text; }, ...more,
  };
  run = await runOfficeStage({ cat: home, myId: 'user-a', userName: '가', onDeed: (deed) => { if (deed.k === 'd') deeds.push(deed); else others.push(deed); }, onNotice: (text) => { told.push(text); }, ...options }, layout);
  const { dev } = run, now = run;
  const cat = () => { const at = dev.cat(); assert.ok(at, 'there is a cat'); return at; };
  /** The middle of the cat's body on the screen. */
  const middle = () => { const { at, head } = cat(); assert.ok(at && head); const foot = dev.toClient(at.x, at.z, at.y); assert.ok(foot); return { x: foot.x, y: foot.y - (foot.y - head.y) * 0.35, button: 0, buttons: 1 }; };
  /** Stands me this far south of the cat, looking at it. Not when it lies on something with no floor there. */
  const beside = (far = 0.9) => { const { at } = cat(); assert.ok(at); dev.place(at.x, at.z + far, 'U'); now.pass(50); };
  /** Waits until the cat is where the test can use it. */
  const until = (fits: () => boolean, most = 600) => { for (let i = 0; i < most; i++) { if (fits()) return; now.pass(1000); } assert.fail('never came'); };
  const floorOf = (x: number, z: number) => { const at = dev.toClient(x, z); assert.ok(at); return { ...at, button: 0, buttons: 1 }; };
  const last = () => deeds[deeds.length - 1];
  return { run, dev, deeds, others, earned, notes, told, seen, cat, middle, beside, until, floorOf, last };
}
/** The cat on the floor of the office, awake and still for a while, with room to its south. */
const idle = ({ cat }: Awaited<ReturnType<typeof cats>>) => () => {
  const { at, move, act, step, now } = cat();
  return !!at && at.y === 0 && at.z > 1 && at.z < 9.6 && !act && !!step && !step.to && !step.path && step.t1 - now > 4_000 && move !== 'curl';
};

test('without a cat there is none: the stage goes to sleep as it always did', async () => {
  const run = await runOfficeStage({ myId: 'user-a' }, catOffice());
  assert.equal(run.dev.cat(), null);
  assert.equal(run.asks(), false);
  const { draws } = run.dev.stats();
  run.pass(5_000);
  assert.equal(run.dev.stats().draws, draws);
  run.stage.dispose();
});

test('while only the cat moves the office is not drawn again: the last picture is put on the screen with the cat on it', async () => {
  const start = catSlotThat(({ t0, steps }) => steps.reduce((sum, step) => sum + (step.path && step.t1 < t0 + 240_000 ? step.t1 - step.t0 : 0), 0) > 12_000, TEN);
  const world = await cats({ start }), { run, dev, cat } = world;
  let whole = 0, light = 0, walked = 0;
  for (let i = 0; i < 240; i++) {
    const before = dev.stats().draws, reused = cat().reused, { at } = cat();
    run.pass(1000);
    const more = cat().reused - reused, all = dev.stats().draws - before;
    whole += all - more; light += more;
    // never more than thirty a second, whatever it does
    assert.ok(more <= 31, `${more}`);
    if (at && cat().at && Math.hypot(at.x - (cat().at?.x ?? 0), at.z - (cat().at?.z ?? 0)) > 0.3) walked++;
  }
  assert.ok(walked > 5, 'it walked about');
  // whole pictures only for doors that open and shut before it
  assert.ok(light > 600 && whole < light / 8, `${whole} of ${light + whole}`);
  run.stage.dispose();
});

test('a door opens for the cat, and shuts behind it', async () => {
  const office = catOffice(), world = await cats({ layout: { ...office, wallItems: office.wallItems.map((item) => (item.kind === 'door' ? { ...item, leaf: 'glass' as const } : item)) } }), { run, dev, until } = world;
  assert.equal(dev.stats().doors.length, 3);
  // I am in the lounge, well away from any door, and call it over
  dev.place(3.5, -2.5, 'D'); run.pass(100);
  assert.deepEqual(dev.stats().doors, [0, 0, 0]);
  dev.sayOf('user-a', '대준아');
  let most = 0;
  for (let i = 0; i < 200; i++) { run.pass(100); most = Math.max(most, dev.stats().doors[0]); }
  assert.equal(most, 1);
  assert.ok((world.cat().at?.z ?? 1) < 0, 'it came through');
  until(() => dev.stats().doors.every((open) => open === 0));
  run.stage.dispose();
});

test('it lies down and gets up by way of a crouch; with motion at its least it just does', async () => {
  for (const reduce of [false, true]) {
    const world = await cats({ stage: 5, reduceMotion: reduce }), { run, dev, cat, until, beside } = world, seen: string[] = [];
    until(idle(world));
    beside();
    const look = (ms: number) => { for (let i = 0; i < ms / 40; i++) { run.pass(40); const move = String(cat().frame).split('|')[0]; if (seen[seen.length - 1] !== move) seen.push(move); } };
    look(200); seen.length = 0;
    assert.ok(dev.catDo('pet')); look(7000);
    const lay = seen.indexOf('belly');
    assert.ok(lay >= 0, seen.join(' '));
    assert.equal(seen[lay - 1] === 'loaf', !reduce, seen.join(' ')); assert.equal(seen[lay + 1] === 'loaf', !reduce, seen.join(' '));
    run.stage.dispose();
  }
});

test('a press on the cat pets it; held, it is taken up; a press on the floor puts it down on that side', async () => {
  const world = await cats(), { run, deeds, earned, cat, middle, beside, until, floorOf, last, notes } = world;
  until(idle(world));
  beside();
  run.press(middle()); run.pass(120); run.release(middle()); run.pass(60);
  assert.deepEqual(deeds.map((one) => one.a), ['pet']);
  assert.deepEqual(earned, ['pet']);
  run.pass(9_000);

  run.press(middle()); run.pass(300);
  assert.equal(cat().tie, null);
  run.pass(300);
  assert.deepEqual(cat().tie, { kind: 'lift', u: 'user-a' });
  assert.equal(last().a, 'lift');
  // the first time is remembered: the name tag stops telling how
  assert.equal(notes.get('held'), '1');
  run.release(middle()); run.pass(500);
  assert.equal(cat().tie?.kind, 'lift');
  const me = run.dev.stats().me;
  // it goes where I go
  run.key('keydown', { code: 'KeyA' }); run.pass(600); run.key('keyup', { code: 'KeyA' }); run.pass(300);
  const after = run.dev.stats().me;
  assert.ok(after.x < me.x - 0.5);
  assert.ok(Math.abs((cat().at?.x ?? 0) - after.x) < 0.02 && Math.abs((cat().at?.z ?? 0) - after.z) < 0.02);

  run.press(floorOf(after.x + 4, after.z)); run.pass(400);
  assert.equal(cat().tie, null);
  const sat = last();
  assert.ok(sat.a === 'sit' && sat.x > after.x + 0.5 && Math.abs(sat.z - after.z) < 0.6);
  // that press was only that: I did not walk there
  assert.equal(run.dev.stats().me.moving, false);
  run.stage.dispose();
});

test('from afar I walk up to it first; a key of my own ends that', async () => {
  const world = await cats(), { run, dev, deeds, cat, middle, until } = world;
  until(idle(world));
  const at = cat().at as { x: number; z: number };
  dev.place(at.x < 14 ? at.x + 4 : at.x - 4, 8.5, 'U'); run.pass(50);
  run.press(middle()); run.pass(50); run.release(middle()); run.pass(50);
  assert.equal(cat().errand, 'pet');
  assert.deepEqual(deeds, []);
  until(() => deeds.length > 0, 8);
  assert.equal(deeds[0].a, 'pet');
  assert.ok(Math.hypot(dev.stats().me.x - at.x, dev.stats().me.z - at.z) <= 1.3);
  run.pass(12_000);

  until(idle(world));
  const spot = cat().at as { x: number; z: number };
  dev.place(spot.x < 14 ? spot.x + 4 : spot.x - 4, 8.5, 'U'); run.pass(50);
  run.press(middle()); run.pass(50); run.release(middle()); run.pass(50);
  assert.equal(cat().errand, 'pet');
  run.key('keydown', { code: 'KeyS' }); run.pass(50);
  assert.equal(cat().errand, null);
  run.key('keyup', { code: 'KeyS' });
  run.stage.dispose();
});

test('coming from the front I go round to its side, so that I do not hide it; and there F is already at hand', async () => {
  // east of the desks, where I have room to stand before it
  const world = await cats({ start: seated(8, 13) }), { run, dev, deeds, cat, until } = world;
  until(() => { const { at } = cat(); return idle(world)() && !!at && at.z < 7.6 && at.x > 8 && at.x < 13; });
  const at = cat().at as { x: number; z: number };
  dev.place(at.x, at.z + 3, 'U'); run.pass(50);
  run.stage.visitCat();
  until(() => cat().errand === null, 12); run.pass(500);
  const { me, prompt } = dev.stats();
  assert.ok(Math.abs(me.x - at.x) >= 0.6 && Math.abs(me.z - at.z) <= 1, `beside it, not before it: ${me.x - at.x}, ${me.z - at.z}`);
  assert.equal(prompt, 'F 정대준 쓰다듬기 · 꾹 누르면 안기');
  assert.deepEqual(deeds, []);
  run.stage.dispose();
});

test('F: a tap pets, held it takes the cat up, F and Esc put it down', async () => {
  const world = await cats({ stage: 4 }), { run, dev, deeds, cat, beside, until, last } = world;
  until(idle(world));
  beside(0.8);
  assert.equal(dev.stats().prompt, 'F 정대준 쓰다듬기 · 꾹 누르면 안기');
  run.key('keydown', { code: 'KeyF' }); run.pass(100);
  assert.deepEqual(deeds, [], 'not before the key is let go');
  run.key('keyup', { code: 'KeyF' }); run.pass(60);
  assert.deepEqual(deeds.map((one) => one.a), ['pet']);
  run.pass(300);
  for (const put of [{ code: 'KeyF' }, { code: 'Escape' }]) {
    until(() => { beside(0.8); return dev.stats().prompt.startsWith('F 정대준'); }, 60);
    run.key('keydown', { code: 'KeyF' }); run.pass(600); run.key('keyup', { code: 'KeyF' });
    assert.equal(cat().tie?.kind, 'lift');
    assert.equal(dev.stats().prompt, 'F · Esc 내려놓기 · 바닥을 누르면 그쪽에');
    run.key('keydown', put); run.pass(50); run.key('keyup', put); run.pass(200);
    assert.equal(cat().tie, null);
    assert.equal(last().a, 'sit');
    run.pass(6_000);
  }
  run.stage.dispose();
});

test('the line below follows the cat while I only stand there: what F does changes when it slips out of my arms, and when it walks away', async () => {
  const world = await cats({ stage: 1 }), { run, dev, cat, beside, until } = world;
  until(idle(world));
  beside(0.8);
  dev.catDo('lift'); run.pass(300);
  assert.equal(cat().tie?.kind, 'lift');
  assert.equal(dev.stats().prompt, 'F · Esc 내려놓기 · 바닥을 누르면 그쪽에');
  // four seconds is all it bears from someone it hardly knows
  until(() => cat().tie === null, 6); run.pass(100);
  assert.notEqual(dev.stats().prompt, 'F · Esc 내려놓기 · 바닥을 누르면 그쪽에');
  until(() => { const { at } = cat(), { me } = dev.stats(); return !!at && Math.hypot(at.x - me.x, at.z - me.z) > 2; });
  assert.equal(dev.stats().prompt, '');
  run.stage.dispose();
});

test('a present by my feet: F takes it, and right after that F is for the cat again', async () => {
  const world = await cats({ stage: 4 }), { run, dev, deeds, cat, beside, until } = world;
  until(idle(world));
  beside(0.8);
  const brain = (run.stage as unknown as { cat: { brain: { act(a: string, more: object): unknown } } }).cat.brain, { me } = dev.stats();
  brain.act('gift', { l: 4, to: [me.x, me.z], g: 3 });
  until(() => dev.stats().prompt === 'F 정대준의 선물 받기', 20);
  run.key('keydown', { code: 'KeyF' }); run.key('keyup', { code: 'KeyF' });
  // I may have to walk the last steps to it
  until(() => cat().act === 'took', 5); run.pass(200);
  assert.equal(deeds.at(-1)?.a, 'took');
  assert.equal(dev.stats().prompt, 'F 정대준 쓰다듬기 · 꾹 누르면 안기');
  run.stage.dispose();
});

test('a cat that came to me sits at my side: F is for it although I look elsewhere', async () => {
  const world = await cats({ stage: 4 }), { run, dev, earned, cat, beside, until } = world;
  until(idle(world));
  beside(0.8);
  // away from desks and chairs, so that F has nothing else to do; I look away from where it sits
  const brain = (run.stage as unknown as { cat: { brain: { act(a: string, more: object): unknown } } }).cat.brain, free = { x: 10.5, z: 5.5 };
  dev.place(free.x, free.z, 'U'); run.pass(100);
  assert.equal(dev.stats().prompt, '', 'nothing for F here');
  brain.act('visit', { l: 4, to: [free.x, free.z], w: 25 });
  until(() => { const { at, act, move } = cat(); return act === 'visit' && !!at && Math.hypot(at.x - free.x, at.z - free.z) < 1.3 && (move === 'gaze' || move === 'sit'); }, 40);
  const { at } = cat();
  assert.ok(at);
  dev.place(free.x, free.z, at.x > free.x ? 'L' : 'R'); run.pass(200);
  assert.equal(dev.stats().prompt, 'F 정대준 쓰다듬기 · 꾹 누르면 안기');
  const pets = earned.length;
  run.key('keydown', { code: 'KeyF' }); run.key('keyup', { code: 'KeyF' });
  until(() => earned.length > pets, 5);
  assert.equal(earned.at(-1), 'pet');
  run.stage.dispose();
});

test('it is put down by itself when a window opens, when I sit, decorate, play, or the office is no longer seen', async () => {
  const world = await cats({ stage: 5 }), { run, dev, deeds, cat, last, beside, until } = world, { stage } = run;
  const take = () => { until(() => { const { at, act } = cat(); return !act && !!at && at.y === 0; }); beside(0.8); dev.catDo('lift'); run.pass(400); assert.equal(cat().tie?.kind, 'lift'); return deeds.length; };
  const down = (why: string, before: number) => { run.pass(100); assert.equal(cat().tie, null, why); assert.ok(deeds.length > before && last().a === 'sit', why); };
  let sent = take();
  stage.setOpen('board'); down('a board is opened', sent);
  stage.setOpen(null); run.pass(7_000);
  sent = take();
  run.deco.setOn(true); down('decorating', sent);
  // what is being decorated cannot be pressed, the cat among it
  sent = deeds.length;
  run.press(world.middle()); run.pass(700); run.release(world.middle());
  assert.equal(deeds.length, sent);
  run.deco.setOn(false); run.pass(7_000);
  sent = take();
  await run.hide(true); down('hidden', sent);
  await run.hide(false); run.pass(7_000);
  sent = take();
  // leaving the office: it stays behind, on the floor
  stage.dispose();
  assert.ok(deeds.length > sent && last().a === 'sit');
});

test('someone called its name: the ears for all, coming for the one who called', async () => {
  const world = await cats(), { run, dev, deeds, earned, cat, until } = world;
  until(idle(world));
  dev.sayOf('user-b', '정대준 어디 있어?'); run.pass(100);
  assert.deepEqual([deeds.length, earned.length], [0, 0]);
  dev.sayOf('user-a', '대준아 이리 와'); run.pass(100);
  assert.deepEqual(earned, ['call']);
  assert.equal(cat().act, 'call');
  dev.sayOf('user-a', '정대준주니어'); run.pass(100);
  assert.equal(earned.length, 1, 'that is the kitten');
  run.stage.dispose();
});

test('I fart near it: it comes and buries that, and only my computer tells; what someone else did is theirs to tell', async () => {
  const world = await cats(), { run, dev, deeds, others, cat, beside, until } = world;
  until(idle(world));
  beside(2);
  dev.applyLive({ t: 'here', people: [{ s: 's2', u: 'user-b', at: { v: 1, k: 's', x: 6.5, z: 8.5, d: 'D' } }] });
  dev.applyLive({ t: 'deed', u: 'user-b', deed: { v: 1, k: 'f', x: 6.5, z: 8.5, d: 'D', h: '#88aa44' } }); run.pass(300);
  assert.deepEqual(deeds, []);
  const { me } = dev.stats();
  assert.equal(dev.fart(), true); run.pass(300);
  assert.equal(others.length, 1, 'the fart itself goes as it always did');
  assert.deepEqual(deeds.map((one) => one.a), ['bury']);
  const { to } = deeds[0] as { to?: readonly number[] };
  assert.ok(to && Math.hypot(to[0] - me.x, to[1] - me.z) < 0.6);
  assert.equal(cat().act, 'bury');
  until(() => cat().move === 'dig', 12);
  const { at } = cat();
  assert.ok(at && Math.hypot(at.x - to[0], at.z - to[1]) < 1.5);
  // Who takes no pranks is left alone by the cat too, until they stroke it.
  run.stage.setPlays(false);
  run.pass(40_000); until(idle(world)); beside(2);
  assert.equal(dev.fart(), true); run.pass(300);
  assert.deepEqual(deeds.filter((one) => one.a === 'bury').length, 1);
  beside(); assert.ok(dev.catDo('pet')); run.pass(100);
  assert.equal(world.last().a, 'pet');
  run.stage.dispose();
});

test('the red siren: every hair on end, away sideways, then a wash as if nothing had been — and not a word of it to anyone', async () => {
  const world = await cats({ terracePreview: true }), { run, deeds, cat, until } = world, frame = () => String(cat().frame).split('|')[0];
  until(idle(world));
  const was = cat().at as { x: number; z: number }, { lab } = run.stage as unknown as { lab: { ring(send: boolean, by: string): void } };
  lab.ring(false, '나'); run.pass(400);
  assert.equal(frame(), 'puff');
  run.pass(2_000);
  const far = cat().at as { x: number; z: number };
  assert.ok(Math.hypot(far.x - was.x, far.z - was.z) > 0.25, `${far.x - was.x}, ${far.z - was.z}`);
  until(() => frame() === 'groom', 5);
  run.pass(12_000);
  assert.notEqual(frame(), 'puff');
  assert.deepEqual(deeds, []);
  run.stage.dispose();
});

test('the siren goes off as it is about to jump into its box: it stands on the floor until it is over, and then is in the box', async () => {
  const found: CatStep[] = [];
  catSlotThat(({ steps }) => { const step = steps.find((one: CatStep) => one.spot?.kind === 'box' && !!one.to && one.to.y > one.y); if (step) found.push(step); return !!step; }, TEN);
  const [{ t0, to: box }] = found;
  assert.ok(box);
  const world = await cats({ start: t0 - 12_000, terracePreview: true }), { run, cat } = world, { lab } = run.stage as unknown as { lab: { ring(send: boolean, by: string): void } };
  for (let i = 0; i < 260 && cat().move !== 'wiggle'; i++) run.pass(50);
  const { move } = cat();
  lab.ring(false, '나');
  let puffed = 0;
  const low: number[] = [];
  // All through the fright, the washing after it and the moment it goes from there: it has its feet on the floor, wherever its day is by now.
  for (let i = 0; i < 300; i++) { run.pass(33); const { at, frame } = cat(); if (!at || Math.hypot(at.x - box.x, at.z - box.z) > 0.3) low.push(at?.y ?? -9); if (String(frame).startsWith('puff')) puffed++; }
  const { step } = cat();
  run.stage.dispose();
  assert.equal(move, 'wiggle'); assert.ok(puffed > 20, `${puffed}`);
  assert.ok(Math.min(...low) >= 0, `it sank to ${Math.min(...low)}`);
  assert.equal(step?.spot?.kind, 'box');
});

test('over the cat the name comes up, and stays while the mouse is on the name', async () => {
  const world = await cats(), { run, seen, middle, until } = world;
  until(idle(world));
  assert.equal(seen.tag, null);
  run.move({ ...middle(), buttons: 0 }); run.pass(100);
  assert.ok(seen.tag);
  assert.equal(run.canvas.style.cursor, 'pointer');
  // off the cat, on to the name
  run.move({ x: 5, y: 700 }); run.pass(100);
  assert.ok(seen.tag);
  run.stage.holdCatTag(true); run.pass(1_000);
  assert.ok(seen.tag);
  run.stage.holdCatTag(false); run.pass(600);
  assert.equal(seen.tag, null);
  run.stage.dispose();
});

test('a thing the cat knocked off a desk goes back with one press; one a person dropped is picked up as before', async () => {
  const desk = { items: [{ kind: 'mug', x: 0, z: 4 }] }, member = { id: 'user-b', name: '나', desk, avatar: null };
  const world = await cats({ members: [member] }), { run, dev, deeds, others, floorOf } = world, of = ['user-b', 'mug', 0, 4] as [string, string, number, number];
  run.stage.setLoose([], true);
  dev.place(12.5, 8.5, 'U'); run.pass(100);
  const here = { s: 's2', u: 'user-b', at: { v: 1, k: 's', x: 3, z: 9, d: 'D' } } as const, drop = (r: number) => { dev.applyLive({ t: 'deed', u: 'user-b', deed: { v: 1, k: 'd', a: 'drop', t: START + run.clock(), r, of: [of] } }); run.pass(4_000); };
  // someone who takes no pranks: their desk is left alone
  dev.applyLive({ t: 'here', people: [here] });
  drop(6);
  assert.equal(dev.looseItems().length, 0);
  dev.applyLive({ t: 'here', people: [{ ...here, j: 1 }] });
  drop(7);
  const lying = dev.looseItems();
  assert.equal(lying.length, 1);
  run.press(floorOf(lying[0].x, lying[0].z)); run.pass(200);
  assert.equal(dev.looseItems().length, 0);
  assert.deepEqual(deeds.map((one) => one.a), ['tidy']);
  assert.equal(others.filter((one) => one.k === 'o').length, 0);

  // later a person put it somewhere else (what this computer did itself is trusted for a while)
  run.pass(OFFICE_THINGS.trust + 1_000);
  run.stage.setLoose([['user-b', 'mug', 0, 4, 13.5, 9.5]], true);
  run.pass(200);
  assert.equal(dev.looseItems().length, 1);
  run.press(floorOf(13.5, 9.5)); run.pass(2_500);
  assert.equal(deeds.length, 1, 'nothing more of the cat');
  assert.deepEqual(others.flatMap((one) => (one.k === 'o' ? [one.a] : [])), ['up']);
  run.stage.dispose();
});

test('a clock that was minutes ahead is put right: the cat goes on with its day, not waiting for what was done back then', async () => {
  let ahead = 180_000, run: OfficeStageRun | null = null;
  const world = await cats({ home: { now: () => START + ahead + (run?.clock() ?? 0) } }), { dev, cat, beside, until } = world;
  run = world.run;
  until(idle(world));
  beside(); dev.catDo('pet'); run.pass(300);
  assert.equal(cat().act, 'pet');
  ahead = 0; run.pass(1_500);
  const { act, step, now } = cat();
  assert.equal(act, null);
  assert.ok(step && step.t0 <= now && now < step.t1);
  run.stage.dispose();
});

test('if the cat’s own code breaks only the cat goes away', async () => {
  let broken = false;
  const calls = console.error; const heard: unknown[][] = []; console.error = (...words) => { heard.push(words); };
  try {
    const world = await cats({ home: { bond: () => { if (broken) throw new Error('broken'); return { stage: 1, warm: 0, given: false, gifts: [] }; } } }), { run, dev, cat, middle, until, seen } = world;
    until(idle(world));
    const at = middle();
    broken = true;
    run.press(at); run.pass(100); run.release(at); run.pass(12_000);
    assert.deepEqual([cat().dead, cat().visible, seen.tag], [true, false, null]);
    assert.equal(heard.length, 1);
    // the rest goes on
    const before = dev.stats().me;
    run.key('keydown', { code: 'KeyA' }); run.pass(500); run.key('keyup', { code: 'KeyA' }); run.pass(100);
    assert.ok(dev.stats().me.x < before.x);
    run.press(at); run.release(at); run.pass(100);
    run.stage.dispose();
  } finally { console.error = calls; }
});
