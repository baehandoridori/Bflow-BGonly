import test from 'node:test';
import assert from 'node:assert/strict';
import type { OfficeCatAnchor } from '../src/shared/officeCat.ts';
import { catFar } from '../src/features/office/cat/catDice.ts';
import { CAT_CLING, CAT_POSE, CAT_ROD } from '../src/features/office/cat/catOften.ts';
import { CAT_MEET, CAT_MEET_AT } from '../src/features/office/cat/catParcel.ts';
import { cats, idle, keepLuck } from './helpers/officeCatStage.ts';

/**
 * The third turn on the real stage: the kitten beside the black cat (the mouse and F tell them apart), the cat that will not be thrown, the rod, the
 * face before the lens, the letters it carries and the box the kitten came in. What they reckon by is in officeKittenBrain · Day, officeCatRod · Mail ·
 * Parcel; how they look is seen in the app's own engine.
 */
test.after(keepLuck);

type World = Awaited<ReturnType<typeof cats>>;
/** The kitten was met long ago. */
const both = async (options: Parameters<typeof cats>[0] = {}) => {
  const world = await cats({ ...options, home: { met: () => true, ...options?.home } }), { run, dev } = world;
  const kid = () => world.cat().kitten;
  /** The middle of the kitten on the screen. */
  const tummy = () => { const { at, head } = kid(); assert.ok(at && head); const foot = dev.toClient(at.x, at.z, at.y); assert.ok(foot); return { x: (foot.x + head.x) / 2, y: (foot.y + head.y) / 2, button: 0, buttons: 1 }; };
  const near = (far = 0.8) => { const { at } = kid(); assert.ok(at); dev.place(at.x, at.z + far, 'U'); run.pass(50); };
  /** On the floor and still for a while, awake, the black cat well away from it and room to its south. */
  const alone = () => {
    const { at, step, move, act } = kid(), { at: big, now, step: his } = world.cat();
    return !!at && !!big && at.y === 0 && at.z > 1 && at.z < 9.4 && !act && !!step && !step.to && !step.path && !step.kid?.den && !step.kid?.on && step.t1 - now > 5_000 && !!his && his.t1 - now > 5_000 && !his.path && move !== 'curl' && catFar(at.x, at.z, big.x, big.z) > 1.6;
  };
  const mine = () => world.deeds.map((deed) => `${deed.a}${'c' in deed && deed.c ? '*' : ''}`);
  return { ...world, kid, tummy, near, alone, mine };
};

test('before its box was opened nothing on the stage shows or tells of the kitten', async () => {
  const world = await cats(), { run, dev, cat, seen } = world;
  for (let i = 0; i < 40; i++) { run.pass(1_000); const { kitten } = cat(); assert.equal(kitten.visible, false); assert.equal(kitten.pose, null); }
  assert.equal(run.stage.catBook()?.kitten, null);
  assert.equal(seen.kidSay, null);
  assert.equal(dev.cat()?.parcel, null, 'the server has not said that the box is still closed');
  run.stage.dispose();
});

test('a press on the kitten pets it and held it is taken up in the arms; the black cat goes about its day all the while', async () => {
  const world = await both(), { run, dev, earned, did, notes, kid, tummy, near, alone, until, floorOf, mine, cat } = world;
  until(alone); near();
  assert.equal(dev.stats().prompt, 'F 정대준주니어 쓰다듬기 · 꾹 누르면 안기');
  run.press(tummy()); run.pass(120); run.release(tummy()); run.pass(60);
  assert.deepEqual([mine(), earned, did], [['pet*'], ['pet'], [['kid', 1]]]);
  assert.equal(kid().act, 'pet');
  assert.equal(cat().act, null, 'nothing was done to the black cat');

  until(alone); near();
  run.press(tummy()); run.pass(600);
  assert.equal(kid().tie, 'user-a');
  assert.equal(notes.get('held'), '1');
  run.release(tummy()); run.pass(400);
  assert.match(dev.stats().prompt, /^F · Esc 내려놓기/, 'it is not thrown');
  // it goes where I go
  run.key('keydown', { code: 'KeyA' }); run.pass(500); run.key('keyup', { code: 'KeyA' }); run.pass(200);
  const { me } = dev.stats(), { at } = kid();
  assert.ok(at && catFar(at.x, at.z, me.x, me.z) < 0.05);
  run.press(floorOf(me.x + 4, me.z)); run.pass(300);
  assert.equal(kid().tie, null);
  assert.equal(mine().at(-1), 'sit*');
  assert.equal(dev.stats().me.moving, false, 'that press was only to put it down');
  run.stage.dispose();
});

test('with four hearts it rides on my head: my hands are free for the black cat, and it comes down when I sit or press F', async () => {
  const world = await both({ stage: 4 }), { run, dev, did, kid, near, alone, until, mine, cat } = world;
  until(alone); near();
  run.key('keydown', { code: 'KeyF' }); run.pass(600); run.key('keyup', { code: 'KeyF' }); run.pass(300);
  assert.equal(kid().tie, 'user-a');
  assert.ok(did.some(([what]) => what === 'ride'));
  assert.equal(dev.stats().prompt, 'F · Esc 머리에서 내려 주기 · 앉으면 내려와요');
  const { at, head } = kid(), { me } = dev.stats(), foot = dev.toClient(me.x, me.z);
  assert.ok(at && head && foot && foot.y - head.y > 40, 'above my head');
  // the black cat can still be taken up
  dev.catDo('lift'); run.pass(400);
  assert.deepEqual([cat().tie?.kind, kid().tie], ['lift', 'user-a']);
  run.key('keydown', { code: 'Escape' }); run.key('keyup', { code: 'Escape' }); run.pass(100);
  assert.deepEqual([cat().tie, kid().tie], [null, 'user-a'], 'what is in my arms first');
  dev.sitAt('user-a'); run.pass(400);
  assert.equal(kid().tie, null);
  assert.equal(mine().at(-1), 'sit*');
  run.stage.dispose();
});

test('both at hand: F is for the one that is nearer and straight ahead, and the line below says its name; the name over a head is that cat’s', async () => {
  const world = await both({ stage: 4 }), { run, dev, kid, cat, tummy, middle, until, seen } = world;
  until(() => {
    const { at } = kid(), { at: big, now, step, move } = cat();
    return !!at && !!big && at.y === 0 && big.y === 0 && !!step && !step.path && !step.to && step.t1 - now > 6_000 && !kid().step?.path && !kid().step?.to && !kid().step?.kid?.on && !kid().step?.kid?.lean && (kid().step?.t1 ?? 0) - now > 6_000 && catFar(at.x, at.z, big.x, big.z) > 0.6 && catFar(at.x, at.z, big.x, big.z) < 1.5 && big.z > 1 && big.z < 9 && at.z > 1 && at.z < 9 && move !== 'curl';
  });
  for (const [who, name] of [[0, '정대준'], [1, '정대준주니어']] as const) {
    const { at } = who ? kid() : cat();
    assert.ok(at);
    dev.place(at.x, at.z + 0.7, 'U'); run.pass(60);
    assert.equal(dev.stats().prompt, `F ${name} 쓰다듬기 · 꾹 누르면 안기`);
    run.move({ ...(who ? tummy() : middle()), buttons: 0 }); run.pass(80);
    assert.equal(seen.who, who);
    run.move({ x: 5, y: 700 }); run.pass(600);
    assert.equal(seen.tag, null);
  }
  run.stage.dispose();
});

test('held F throws nothing: the cat is on my face, I cannot see where I walk, and one press of F or Esc — or two seconds and a bit — gets it off', async () => {
  for (const off of ['KeyF', 'Escape', null]) {
    const world = await both({ stage: 4 }), { run, dev, did, cat, until, beside, mine } = world;
    until(idle(world)); beside(0.8);
    dev.catDo('lift'); run.pass(400);
    assert.equal(dev.stats().prompt, 'F 내려놓기 · 꾹 누르면 던지기 · 바닥을 누르면 그쪽에');
    run.key('keydown', { code: 'KeyF' }); run.pass(600);
    assert.deepEqual(cat().tie, { kind: 'cling', u: 'user-a' });
    run.key('keyup', { code: 'KeyF' });
    assert.deepEqual([mine().at(-1), did.at(-1)], ['cling', ['cling', 1]]);
    assert.equal(dev.stats().prompt, 'F · Esc 떼어 내기');
    const { me } = dev.stats();
    run.pass(CAT_CLING.wind + CAT_CLING.push + 500);
    assert.equal(dev.stats().me.x, me.x, 'the flailing is only for the eye: where I stand does not change');
    if (off) { run.key('keydown', { code: off }); run.pass(60); run.key('keyup', { code: off }); } else run.pass(CAT_CLING.stuck);
    run.pass(200);
    assert.equal(cat().tie, null, `${off}`);
    const { a, c, m } = world.last() as OfficeCatAnchor;
    assert.deepEqual([a, c, m], ['sit', 0, 2]);
    run.pass(3_000);
    assert.equal(cat().dead, false);
    assert.equal(cat().at?.y, 0);
    run.stage.dispose();
  }
});

test('with the rod in hand a press on the floor swings it there: a cat that sees it comes for it, one far away only sees the line on the screens', async () => {
  const world = await both({ stage: 3 }), { run, dev, cat, until, beside, floorOf, mine, did, deeds } = world, { stage } = run;
  until(idle(world)); beside(1.4);
  assert.equal(stage.takeRod(2), true); run.pass(200);
  assert.equal(cat().rod?.tip, 2);
  assert.match(dev.stats().prompt, /^F 낚싯대 휘두르기/);
  const { me } = dev.stats();
  run.press(floorOf(me.x + 1, me.z)); run.pass(80); run.release(floorOf(me.x + 1, me.z)); run.pass(120);
  const [deed] = deeds as OfficeCatAnchor[];
  assert.deepEqual([deed.a, deed.g, did], ['swing', 2, [['rod', 1]]]);
  assert.ok(deed.to && Math.abs(deed.to[0] - me.x - 1) < 0.4 && Math.abs(deed.to[1] - me.z) < 0.4);
  assert.equal(dev.stats().me.moving, false, 'I stay where I am');
  assert.ok(cat().bait);
  // Esc puts it away, once
  run.key('keydown', { code: 'Escape' }); run.key('keyup', { code: 'Escape' }); run.pass(100);
  assert.equal(cat().rod, null);

  // far from both: nobody jumps, and what is told is only the line
  until(() => { const { at, act } = cat(); return !act && !!at && at.x < 9; });
  dev.place(18.5, 9.5, 'U'); run.pass(100);
  stage.takeRod(0); run.pass(100);
  const before = deeds.length;
  run.key('keydown', { code: 'KeyF' }); run.key('keyup', { code: 'KeyF' }); run.pass(200);
  assert.deepEqual(mine().slice(before), ['cast']);
  // a window that opens does not take it away; taking the cat up does
  stage.setOpen('board'); run.pass(100); assert.equal(cat().rod?.tip, 0); stage.setOpen(null); run.pass(100);
  assert.equal(stage.takeRod(null), true);
  assert.equal(cat().rod, null);
  run.stage.dispose();
});

test('the rod: swung a hundred times and more without a rest, the cat still comes for it', async () => {
  const world = await both({ stage: 3 }), { run, until, beside, mine, deeds } = world, { stage } = run, inner = (stage as unknown as { cat: { rod: { tip: number; count: number; at: number } } }).cat;
  until(idle(world)); beside(1.4);
  assert.equal(stage.takeRod(1), true); run.pass(100);
  const swing = (many: number) => { for (let i = 0; i < 40 && deeds.length < many; i++) { run.key('keydown', { code: 'KeyF' }); run.key('keyup', { code: 'KeyF' }); run.pass(CAT_ROD.every); } };
  swing(1);
  inner.rod = { ...inner.rod, count: 98 };
  swing(4);
  assert.deepEqual([mine(), deeds.map((deed) => (deed as OfficeCatAnchor).i)], [['swing', 'swing', 'swing', 'swing'], [0, 99, 99, 99]]);
  run.stage.dispose();
});

test('the photo mode: the cat comes over for the picture (told once), its face is there when the timer goes off, and it is back beside me after; the face is told to nobody', async () => {
  for (const reduceMotion of [false, true]) {
    const world = await both({ reduceMotion }), { run, dev, cat, until, beside, mine } = world, { stage } = run, face = () => run.texts('office-cat-lens')[0];
    until(idle(world)); beside(1.2);
    stage.photoMode(true); run.pass(100);
    assert.deepEqual(mine(), ['visit']);
    stage.photoCue(3_000); run.pass(2_950);
    assert.equal(face()?.shown, true, 'just before the picture');
    assert.equal(cat().at && cat().visible, true);
    run.pass(100); stage.photoCue(null);
    run.pass(4_000);
    assert.equal(face()?.shown, false);
    const { at } = cat(), { me } = dev.stats();
    assert.ok(at && cat().visible && catFar(at.x, at.z, me.x, me.z) < 1.6, 'it sits beside me');
    // it looks in by itself now and then; leaving the photo mode ends that
    until(() => face().shown, 40);
    stage.photoMode(false); run.pass(100);
    assert.equal(face().shown, false);
    assert.deepEqual(mine(), ['visit']);
    run.stage.dispose();
  }
});

test('the letter: taken from my hand, carried, brought to the desk when its time has come — and only this computer writes it down', async () => {
  const world = await both({ stage: 3 }), { run, dev, cat, until, beside, deeds, posts, mine, home } = world, { stage } = run;
  until(idle(world)); beside(1.2);
  // a minute and a half from now, as the server says
  stage.giveCatMail({ to: 'user-c', g: 1, due: home.now() + 90_000 }); run.pass(100);
  const given = world.last() as OfficeCatAnchor;
  assert.deepEqual([given.a, given.g, given.w, given.p], ['mail', 1, 90, 'desk-n1']);
  assert.equal(stage.catBook()?.doing, '내 쪽지를 받으러 오고 있어요');
  until(() => stage.catBook()?.doing === '쪽지를 물고 딴청을 피우고 있어요', 20);
  assert.deepEqual(posts, []);
  // I go my own way; nobody else is looking
  dev.place(18.5, 9.5, 'D');
  until(() => posts.length > 0, 240);
  assert.deepEqual(posts, ['user-c']);
  const post = deeds.find((one) => one.a === 'post') as OfficeCatAnchor;
  assert.ok(post.t >= given.t + 90_000 - 1_000, 'not before its time');
  assert.equal(post.p, 'desk-n1');
  run.pass(120_000);
  assert.deepEqual([posts.length, mine().filter((a) => a === 'post').length], [1, 1]);
  assert.equal(cat().dead, false);
  run.stage.dispose();
});

test('the letter: held in somebody’s arms it takes none, and tells whose they are; what another computer delivers is only told to the memory', async () => {
  const world = await both({ stage: 3 }), { run, dev, until, beside, posts, came } = world, { stage } = run, at = { v: 1, k: 's', x: 3, z: 8.5, d: 'D' } as const;
  until(idle(world)); beside(0.8);
  assert.equal(stage.catBook()?.bar, null);
  dev.catDo('lift'); run.pass(200);
  assert.deepEqual(stage.catBook()?.bar, { u: 'user-a' });
  dev.catDo('down'); run.pass(6_000);
  dev.applyLive({ t: 'here', people: [{ s: 's2', u: 'user-b', at }] });
  const { at: spot } = world.cat(), now = world.home.now();
  assert.ok(spot);
  dev.applyLive({ t: 'deed', u: 'user-b', deed: { v: 1, k: 'd', a: 'post', c: 0, n: now, t: now, r: 5, x: spot.x, z: spot.z, p: 'desk-n1', g: 2, to: [4.5, 3.5] } });
  until(() => came.length > 0, 40);
  assert.deepEqual([posts, came], [[], ['user-c']]);
  run.stage.dispose();
});

/** The kitten’s box: the server says that it was never opened. */
const boxed = async (options: Parameters<typeof cats>[0] = {}) => {
  let met = false, times = 0;
  const world = await cats({ ...options, home: { met: () => met, parcel: () => !met, meet: () => { met = true; times++; }, ...options?.home } });
  return { ...world, met: () => met, times: () => times };
};

test('the box: it stands in my room where the way is free, says so once, and opens by F or by a press; the kitten climbs out and is met', async () => {
  for (const [how, reduceMotion] of [['F', false], ['mouse', false], ['F', true]] as const) {
    const world = await boxed({ reduceMotion }), { run, dev, cat, told, until, met, times, deeds, floorOf } = world;
    run.pass(1_000);
    const box = cat().parcel;
    assert.ok(box, 'there it is');
    const { me } = dev.stats();
    assert.ok(catFar(box.x, box.z, me.x, me.z) < 7);
    assert.equal(told.filter((one) => one.includes('상자')).length, 1);
    assert.equal(cat().kitten.visible, false);
    if (how === 'F') {
      dev.place(box.x + 1.3, box.z, 'L'); run.pass(100);
      assert.equal(dev.stats().prompt, 'F 상자 열어 보기');
      run.key('keydown', { code: 'KeyF' }); run.key('keyup', { code: 'KeyF' });
    } else {
      dev.place(box.x + 4, box.z + 1, 'L'); run.pass(100);
      const at = floorOf(box.x, box.z); run.press(at); run.pass(60); run.release(at);
    }
    until(() => deeds.length > 0, 12);
    const [meet] = deeds as OfficeCatAnchor[];
    assert.deepEqual([meet.a, meet.c, meet.to], ['meet', 0, [box.x, box.z]]);
    assert.equal(cat().parcel, null, 'it is opened once');
    until(() => cat().kitten.visible, 20);
    assert.equal(met(), false, 'only its ears are out');
    until(met, 12);
    assert.equal(times(), 1);
    const { at } = cat().kitten;
    assert.ok(at && catFar(at.x, at.z, box.x, box.z) < 1.6);
    // the black cat takes the empty box; when he leaves it, it is gone
    until(() => { const { at: big } = cat(); return !!big && catFar(big.x, big.z, box.x + CAT_MEET_AT.in[0], box.z + CAT_MEET_AT.in[1]) < 0.1; }, 12);
    until(() => !cat().meeting, 60);
    assert.deepEqual([cat().parcel, cat().kitten.visible, cat().dead, times()], [null, true, false, 1]);
    run.stage.dispose();
  }
});

test('the box: when I stand where the cats will be — in front of it or to its left — I step to its right first; with a walking key held it opens from where I am', async () => {
  for (const [dx, dz, dir] of [[0, 1.2, 'U'], [-1.2, 0.6, 'R']] as const) {
    const world = await boxed(), { run, dev, cat, until, deeds } = world, tap = () => { run.key('keydown', { code: 'KeyF' }); run.key('keyup', { code: 'KeyF' }); };
    run.pass(1_000);
    const box = cat().parcel;
    assert.ok(box);
    dev.place(box.x + dx, box.z + dz, dir); run.pass(100);
    assert.equal(dev.stats().prompt, 'F 상자 열어 보기');
    tap(); run.pass(100);
    assert.deepEqual(deeds, [], 'not from here');
    until(() => deeds.length > 0, 4);
    const { me } = dev.stats();
    assert.ok(me.x - box.x >= 0.9 && me.z - box.z < 0.6 && catFar(me.x, me.z, box.x, box.z) < 1.75 && me.dir === 'L', JSON.stringify([me, box]));
    run.stage.dispose();
  }
  const { run, dev, cat, deeds } = await boxed();
  run.pass(1_000);
  const box = cat().parcel;
  assert.ok(box);
  dev.place(box.x, box.z + 1.4, 'U'); run.pass(100);
  run.key('keydown', { code: 'KeyW' }); run.pass(60);
  run.key('keydown', { code: 'KeyF' }); run.key('keyup', { code: 'KeyF' }); run.pass(60);
  run.key('keyup', { code: 'KeyW' });
  assert.deepEqual(deeds.map(({ a }) => a), ['meet']);
  run.stage.dispose();
});

test('the box: opened on another computer of mine it is gone from this one too; opened by somebody else, mine stays shut', async () => {
  const { run, dev, cat, until, times, home, told } = await boxed();
  run.pass(1_000);
  const box = cat().parcel, now = home.now();
  assert.ok(box);
  const meet = (n: number) => ({ t: 'deed', u: 'user-b', deed: { v: 1, k: 'd', a: 'meet', c: 0, n, t: n, r: 5, x: cat().at!.x, z: cat().at!.z, to: [box.x, box.z], m: 0, w: 22 } }) as const;
  dev.applyLive(meet(now)); run.pass(500);
  // theirs stands where mine does: mine is out of the way while the black cat is at theirs, and then it is back
  assert.deepEqual([cat().act, cat().parcel, times()], ['meet', null, 0]);
  until(() => cat().act !== 'meet', 120); run.pass(200);
  assert.deepEqual([cat().parcel, times(), told.filter((one) => one.includes('상자')).length], [box, 0, 1]);
  // told again — by my other computer, or by the road when the stage is built anew — it is still theirs
  dev.applyLive({ t: 'deed', u: 'user-a', deed: { ...meet(home.now()).deed, u: 'user-b', again: 1 } }); run.pass(500);
  assert.equal(times(), 0);
  until(() => cat().act !== 'meet', 120); run.pass(200);
  assert.deepEqual([cat().parcel, times()], [box, 0]);
  dev.applyLive({ ...meet(home.now()), u: 'user-a' }); run.pass(500);
  assert.deepEqual([cat().parcel, times()], [null, 1]);
  until(() => cat().kitten.visible, 5);
  run.stage.dispose();
  // and mine is mine whoever tells it again
  const other = await boxed();
  other.run.pass(1_000);
  const mine = other.cat().parcel, { at } = other.cat(), t = other.home.now();
  assert.ok(mine && at);
  other.dev.applyLive({ t: 'deed', u: 'user-b', deed: { v: 1, k: 'd', a: 'meet', c: 0, n: t, t, r: 5, x: at.x, z: at.z, to: [mine.x, mine.z], m: 0, w: 22, u: 'user-a', again: 1 } }); other.run.pass(500);
  assert.deepEqual([other.cat().parcel, other.times()], [null, 1]);
  other.run.stage.dispose();
});

test('two computers of mine: what the other one took up is put down there, not here when I sit, open a window or go away; F here still puts it down', async () => {
  for (const [c, a, more] of [[1, 'lift', { l: 4, m: 1 }], [1, 'lift', { l: 3 }], [0, 'lift', { l: 5 }], [0, 'greet', { l: 5 }]] as const) {
    const world = await both({ stage: 5 }), { run, dev, deeds, cat, home, mine } = world, { stage } = run, name = `${a}${c}`;
    const on = () => (c ? cat().kitten.tie : cat().tie?.u ?? null), { at } = c ? cat().kitten : cat(), now = home.now();
    assert.ok(at);
    run.pass(1_000);
    dev.applyLive({ t: 'deed', u: 'user-a', deed: { v: 1, k: 'd', a, c, n: now, t: now, r: 5, x: at.x, z: at.z, to: [9, 8.5], ...more } });
    for (let i = 0; i < 20 && !on(); i++) run.pass(1_000);
    assert.equal(on(), 'user-a', name);
    dev.sitAt('user-a'); run.pass(1_000);
    stage.setOpen('board'); run.pass(500); stage.setOpen(null); run.pass(500);
    assert.deepEqual([on(), mine()], ['user-a', []], `${name}: it stays with me over there`);
    if (a === 'lift' && !('m' in more)) { run.key('keydown', { code: 'Escape' }); run.key('keyup', { code: 'Escape' }); run.pass(200); assert.deepEqual([on(), deeds.length], [null, 1], `${name}: put down by my own hand`); }
    const told = deeds.length;
    stage.dispose();
    assert.equal(deeds.length, told, `${name}: this computer going away takes nothing from the other`);
  }
});

test('the box: with the black cat in somebody’s arms I open it alone; going away in the middle of it, the kitten is met all the same', async () => {
  const world = await boxed(), { run, dev, cat, until, met, deeds } = world, at = { v: 1, k: 's', x: 3, z: 8.5, d: 'D' } as const;
  until(idle(world));
  dev.applyLive({ t: 'here', people: [{ s: 's2', u: 'user-b', at }] });
  const { at: spot } = cat(), now = world.home.now();
  assert.ok(spot);
  dev.applyLive({ t: 'deed', u: 'user-b', deed: { v: 1, k: 'd', a: 'lift', c: 0, n: now, t: now, r: 5, x: spot.x, z: spot.z, l: 5 } }); run.pass(300);
  assert.equal(cat().tie?.u, 'user-b');
  const box = cat().parcel;
  assert.ok(box);
  dev.place(box.x + 1.3, box.z, 'L'); run.pass(100);
  run.key('keydown', { code: 'KeyF' }); run.key('keyup', { code: 'KeyF' }); run.pass(200);
  assert.deepEqual(deeds, [], 'he is not called away from them');
  assert.equal(cat().meeting, true);
  run.pass(1_500);
  // off to the terrace while the lid flies: the box is out of sight there
  dev.place(9.5, 13.5, 'D');
  run.pass(CAT_MEET.met);
  assert.equal(met(), true);
  until(() => !cat().meeting, 40);
  assert.equal(cat().dead, false);
  run.stage.dispose();
});
