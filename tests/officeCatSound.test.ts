// 고양이의 소리 — 짓기 · 언제 무엇이 나나 · 때맞춰 한 번만 내기 · 스피커. 어떻게 들리는지는 사람이 들어 봐야 하므로 여기서는 재지 못한다.
import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_CAT_TUNE } from '../src/shared/officeCat.ts';
import type { OfficeCatDeed } from '../src/shared/officeCat.ts';
import { catFar } from '../src/features/office/cat/catDice.ts';
import { catDayOf, catSlotPlan } from '../src/features/office/cat/catDay.ts';
import { buildCatLand } from '../src/features/office/cat/catLand.ts';
import { catFallAt } from '../src/features/office/cat/catMess.ts';
import type { CatFall } from '../src/features/office/cat/catMess.ts';
import type { CatStep } from '../src/features/office/cat/catPlan.ts';
import type { OfficeCatHome } from '../src/features/office/cat/render/OfficeCat.ts';
import { CatChoir } from '../src/features/office/cat/sound/CatChoir.ts';
import { CAT_PICKED, catCuesOf, catCuesOfFall, catHeard, catSinging } from '../src/features/office/cat/sound/catCries.ts';
import type { CatCue, CatHeard } from '../src/features/office/cat/sound/catCries.ts';
import { CatSound } from '../src/features/office/cat/sound/CatSound.ts';
import { CAT_VOICES, CAT_VOICE_RATE, catVoice } from '../src/features/office/cat/sound/catVoice.ts';
import { catOffice, catSlotThat } from './helpers/officeCatWorld.ts';
import { runOfficeStage } from './helpers/officeStageHarness.ts';
import type { OfficeStageRun } from './helpers/officeStageHarness.ts';

const step = (more: Partial<CatStep> = {}): CatStep => ({ t0: 10_000, t1: 15_000, move: 'gaze', x: 3, z: 4, y: 0, dir: 0, ...more });
/** 넣을 수 있는 소리를 모두 넣은 고양이(한솔이 뺀 것도 다시 넣을 수 있다). */
const EVERY = { ...CAT_PICKED, hiss: 'hiss', keys: true, rustle: true } as const;
const cue = (at: number, more: Partial<CatCue> = {}): CatCue => ({ key: `k${at}`, at, from: { x: 0, z: 0 }, voice: 'meowSly', gain: 1, rate: 1, ...more });

// ─── 짓기 ───

test('소리 열여섯: 찢어지지 않고, 조용히 시작해 조용히 끝나며, 어느 PC 에서나 같다', () => {
  const long: Record<string, [number, number]> = { meow: [0.5, 1.3], ask: [0.25, 0.75], hiss: [0.5, 0.9], drop: [0.3, 0.6], keys: [0.8, 1.2], rustle: [0.6, 1.1] };
  for (const name of CAT_VOICES) for (const throat of name.startsWith('meow') || name.startsWith('ask') ? [{ high: 1, rough: 0 }, { high: 1.19, rough: 0.72 }, { high: 0.84, rough: 0.36 }] : [{ high: 1, rough: 0 }]) {
    const data = catVoice(name, throat), top = data.reduce((most, value) => Math.max(most, Math.abs(value)), 0), seconds = data.length / CAT_VOICE_RATE;
    assert.ok(data.every(Number.isFinite), name); assert.ok(top <= 1 && top > 0.15, `${name}: ${top}`);
    if (name.startsWith('purr')) {
      // It goes round and round: the end must run into the beginning.
      const steps = data.slice(1).map((value, i) => Math.abs(value - data[i])).reduce((a, b) => Math.max(a, b), 0);
      assert.ok(Math.abs(data[0] - data[data.length - 1]) <= steps * 1.5 + 1e-6, `${name}: 이음매가 튄다`);
      assert.ok(seconds > 1);
    } else {
      assert.ok(Math.abs(data[0]) < 0.03 && Math.abs(data[data.length - 1]) < 0.03, `${name}: ${data[0]} ${data[data.length - 1]}`);
      const [low, high] = long[Object.keys(long).find((key) => name.startsWith(key)) as string];
      assert.ok(seconds > low && seconds < high, `${name}: ${seconds.toFixed(2)}초`);
    }
    assert.equal(catVoice(name, throat), data, '한 번 지은 것은 담아 둔다');
  }
});

// ─── 언제 무엇이 ───

test('몸짓에서 나는 소리: 울음은 정한 때에, 자판은 글자가 쳐지는 동안, 상자는 닿으면서와 떠나면서', () => {
  assert.deepEqual(catCuesOf(step()), []);
  const cry = catCuesOf(step({ voice: [['ask', 160], ['meow', 900]] }));
  assert.deepEqual(cry.map(({ at, voice }) => [at, voice]), [[10_160, CAT_PICKED.ask], [10_900, CAT_PICKED.meow]]);
  assert.deepEqual(cry[0].from, { x: 3, z: 4 });
  const typed = catCuesOf(step({ move: 'belly', type: 5 }), EVERY);
  assert.ok(typed.length >= 1 && typed.length <= 4 && typed.every(({ voice }) => voice === 'keys'));
  typed.forEach(({ at }, i) => assert.equal(at, 10_000 + i * 1000));
  const box = { id: 'box', kind: 'box' } as NonNullable<CatStep['spot']>, into = catCuesOf(step({ move: 'leap', t1: 10_500, spot: box, to: { x: 4, z: 4, y: 0.3 } }), EVERY), out = catCuesOf(step({ move: 'leap', t1: 10_440, y: 0.3, spot: box, to: { x: 4, z: 5, y: 0 } }), EVERY);
  assert.deepEqual([into[0].voice, into[0].at, out[0].at], ['rustle', 10_460, 10_000]); assert.ok(out[0].gain < into[0].gain);
  assert.deepEqual(catCuesOf(step({ move: 'leap', to: { x: 4, z: 4, y: 0.77 } }), EVERY), [], '책상에 뛰어오를 때는 조용하다');
  // What he took out makes no sound, and what it does stays the same.
  const without = { ...CAT_PICKED, hiss: null, keys: false, rustle: false };
  for (const one of [step({ move: 'belly', type: 5 }), step({ move: 'puff', voice: [['hiss', 460]] }), step({ move: 'leap', spot: box, to: { x: 4, z: 4, y: 0.3 } })]) assert.deepEqual(catCuesOf(one, without), []);
});

test('하루의 소리: 모든 줄에서 저마다 이름이 다르고, 그 줄이 끝나고 1초 안에 시작한다. 밤에는 울지 않는다', () => {
  const world = { land: buildCatLand(catOffice()), tune: OFFICE_CAT_TUNE, sky: () => 'sun' }, day = catDayOf(Date.UTC(2026, 11, 23, 3));
  let many = 0;
  for (let n = day; n < day + 4; n++) for (let k = 0; k < 144; k++) {
    const keys = new Set<string>();
    for (const one of catSlotPlan(world, n, k)?.steps ?? []) for (const { key, at, voice } of catCuesOf(one, EVERY)) {
      assert.equal(keys.has(key), false, key); keys.add(key); many++;
      assert.ok(at >= one.t0 && at < one.t1 + 1000);
      if (k < 48 || k >= 120) assert.fail(`${k / 6}시에 ${voice}`);
    }
  }
  assert.ok(many > 60, `${many}`);
});

test('떨어지는 것: 물건마다 소리가 다르고, 바닥에 닿는 그때 난다. 종이는 떠날 때 한 번이다', () => {
  const fall = (name: string): CatFall => ({ id: name, at: 1000, long: 0.9, from: { x: 0, y: 0.8, z: 0 }, to: { x: 1, z: 1 }, up: 0.1, turn: 0, rest: 0, name } as unknown as CatFall);
  assert.deepEqual([catCuesOfFall(fall('paper')), catCuesOfFall(fall('leaf'))].map((cues) => [cues.length, cues[0].at, cues[0].voice]), [[1, 1000, 'dropPaper'], [1, 1000, 'dropPaper']]);
  for (const [name, voice] of [['pen', 'dropTick'], ['cup', 'dropCup'], ['bookR', 'dropBook'], ['ball', 'dropThing']]) {
    const cues = catCuesOfFall(fall(name));
    assert.deepEqual(cues.map((one) => one.voice), [voice, voice, voice], name);
    assert.ok(cues[0].gain > cues[1].gain && cues[1].gain > cues[2].gain, '튈수록 작다');
    for (const { at, from } of cues) { assert.ok(catFallAt(fall(name), at).y < 0.02, `${name}: 공중에서 소리가 난다`); assert.deepEqual(from, { x: 1, z: 1 }); }
    // Between the sounds it is in the air.
    assert.ok(catFallAt(fall(name), (cues[0].at + cues[1].at) / 2).y > 0.1);
  }
  const thing = { ...fall(''), name: undefined, of: ['user-a', 'books', 0, 1] } as unknown as CatFall;
  assert.equal(catCuesOfFall(thing)[0].voice, 'dropBook');
});

test('우는 입: 소리가 큰 동안 벌어졌다 닫히고, 목을 굴리는 대답은 다문 채이며, 움직임 최소면 살짝만 벌린다', () => {
  const meow = step({ voice: [['meow', 200]] }), at = (ms: number, still = false) => catSinging(meow, 10_000 + ms, still);
  assert.equal(at(0), null); assert.equal(at(199), null);
  const mouths = Array.from({ length: 60 }, (_, i) => at(200 + i * 20)?.mouth), calm = Array.from({ length: 60 }, (_, i) => at(200 + i * 20, true)?.mouth);
  assert.ok(mouths.includes('yawn') && mouths.includes('w')); assert.equal(calm.includes('yawn'), false); assert.ok(calm.includes('tongue'));
  assert.equal(at(200 + 1200), null, '다 울면 원래 얼굴이다');
  assert.ok(Array.from({ length: 20 }, (_, i) => catSinging(step({ voice: [['ask', 0]] }), 10_000 + i * 25, false)?.mouth).every((mouth) => mouth === 'w'));
  assert.equal(catSinging(step(), 10_000, false), null);
});

test('멀수록 작고, 벽 너머면 더 작고, 화면의 그쪽에서 들린다', () => {
  assert.deepEqual(catHeard(0, 0, 'room'), { gain: 1, pan: 0 }); assert.equal(catHeard(1.5, 0, 'room').gain, 1);
  assert.ok(Math.abs(catHeard(6.5, 0, 'room').gain - 0.5) < 1e-9);
  let was = 1;
  for (let far = 1.5; far < 40; far += 0.5) { const { gain } = catHeard(far, 0, 'room'); assert.ok(gain <= was); was = gain; }
  assert.ok(was < 0.05);
  assert.ok(catHeard(3, 0, 'room').gain > catHeard(3, 0, 'wall').gain && catHeard(3, 0, 'wall').gain > catHeard(3, 0, 'glass').gain);
  assert.ok(catHeard(5, 4, 'room').pan > 0 && catHeard(5, -4, 'room').pan < 0); assert.equal(catHeard(30, 30, 'room').pan, 0.7);
});

// ─── 때맞춰 한 번만 ───

/** A speaker that writes down what it is asked. deaf: it is still waking and makes no sound yet. */
function speaker() {
  const log = { level: -1, played: [] as Array<{ name: string; gain: number; pan: number }>, purr: 0, woken: 0, slept: 0, rested: 0, deaf: false };
  const to = {
    setLevel: (level: number) => { log.level = level; }, wake: () => { log.woken++; }, rest: () => { log.rested++; }, sleep: () => { log.slept++; }, dispose: () => undefined,
    play: (name: string, { gain = 1, pan = 0 } = {}) => { if (log.deaf || log.level === 0) return 0; log.played.push({ name, gain, pan }); return 0.5; }, purr: (_: string, gain: number) => { log.purr = gain; },
  };
  return { log, choir: new CatChoir(to as ConstructorParameters<typeof CatChoir>[0], () => 0.5) };
}
const near = (): CatHeard => ({ gain: 1, pan: 0 });

test('제때 한 번만 낸다: 앞이면 기다리고, 몇 장이 지나도 다시 내지 않고, 너무 늦었으면 넘긴다', () => {
  const { log, choir } = speaker(), cues = [cue(1000), cue(1400, { gain: 0.4 }), cue(50)];
  choir.frame(700, true, cues, 0, near);
  assert.deepEqual(log.played, []); assert.equal(choir.next, 300); assert.ok(log.woken > 0, '곧 낼 것이 있으면 미리 깨운다'); assert.equal(log.level, CAT_PICKED.loud);
  for (let now = 990; now < 3000; now += 16) choir.frame(now, true, cues, 0, near);
  assert.deepEqual(log.played.map(({ gain }) => gain), [1, 0.4], '600ms 넘게 지난 것은 내지 않는다');
  assert.equal(choir.next, Infinity);
  const far = speaker();
  far.choir.frame(0, true, [cue(5000)], 0, near);
  assert.equal(far.log.woken, 0, '한참 뒤의 것 때문에 깨우지 않는다');
});

test('껐거나 다른 창을 보는 동안에는 조용하고, 그동안 지나간 소리를 돌아와서 몰아 내지 않는다', () => {
  const { log, choir } = speaker(), cues = [cue(1000), cue(2000), cue(5000)];
  for (let now = 900; now < 4000; now += 50) choir.frame(now, false, cues, 0.8, near);
  assert.deepEqual([log.played.length, log.level, log.purr, log.woken], [0, 0, 0, 0]); assert.equal(choir.next, Infinity);
  for (let now = 4000; now < 5200; now += 50) choir.frame(now, true, cues, 0, near);
  assert.equal(log.played.length, 1);
});

test('막 깨어나는 스피커가 소리를 내지 못하면 다음 장에 다시 하고, 들리지 않을 만큼 먼 것은 내지 않는다', () => {
  const { log, choir } = speaker();
  log.deaf = true;
  choir.frame(1000, true, [cue(1000)], 0, near); choir.frame(1016, true, [cue(1000)], 0, near);
  assert.equal(choir.next, 0); assert.equal(log.played.length, 0);
  log.deaf = false;
  choir.frame(1100, true, [cue(1000)], 0, near); choir.frame(1116, true, [cue(1000)], 0, near);
  assert.equal(log.played.length, 1); assert.equal(choir.next, Infinity);
  choir.frame(2000, true, [cue(2000)], 0, () => ({ gain: 0.01, pan: 0 }));
  assert.equal(log.played.length, 1);
  choir.frame(3000, true, [cue(3000)], 0, () => ({ gain: 0.6, pan: -0.4 }));
  assert.deepEqual(log.played[1], { name: 'meowSly', gain: 0.6, pan: -0.4 });
});

test('골골은 크기를 따라가고, 사무실이 가려지면 바로 잠든다 · 수첩에서 켜면 짧게 대답한다', (t: TestContext) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { log, choir } = speaker();
  choir.frame(0, true, [], 0.5, near); assert.equal(log.purr, 0.5); assert.ok(log.woken > 0);
  choir.frame(16, true, [], 0, near); assert.equal(log.purr, 0);
  choir.hush(); assert.equal(log.slept, 1); assert.equal(choir.next, Infinity);
  choir.say('ask'); assert.deepEqual(log.played.map(({ name }) => name), [CAT_PICKED.ask]);
  // The speaker of a computer that made no sound yet takes a moment.
  log.deaf = true; choir.say('ask'); log.deaf = false;
  assert.equal(log.played.length, 1);
  t.mock.timers.tick(100);
  assert.equal(log.played.length, 2);
  // Some take most of a second. It answers once, and not at all if that takes any longer.
  log.deaf = true; choir.say('ask'); t.mock.timers.tick(100); t.mock.timers.tick(100); t.mock.timers.tick(300); log.deaf = false;
  for (let i = 0; i < 20; i++) t.mock.timers.tick(100);
  assert.equal(log.played.length, 3);
  log.deaf = true; choir.say('ask'); for (let i = 0; i < 20; i++) t.mock.timers.tick(100); log.deaf = false; for (let i = 0; i < 20; i++) t.mock.timers.tick(100);
  assert.equal(log.played.length, 3);
});

// ─── 스피커 ───

/** The browser's sound, without any: what was started, and the clock the test moves. */
class FakeAudio {
  static made: FakeAudio[] = [];
  static broken = false;
  /** The device takes its time: what was asked is done when the test says so, and the last word counts only once it runs. */
  static slow = false;
  state = 'suspended'; currentTime = 0; destination = {}; started: Array<{ at: number; loop: boolean; long: number }> = []; suspends = 0; targets = 0; open: (() => void) | null = null;
  constructor() { if (FakeAudio.broken) throw new Error('no device'); FakeAudio.made.push(this); }
  private value() { return { value: 0, setTargetAtTime: () => { this.targets++; }, cancelScheduledValues: () => undefined }; }
  private node() { const made = { connect: (to: unknown) => to, gain: this.value(), pan: this.value(), playbackRate: this.value(), threshold: this.value(), knee: this.value(), ratio: this.value(), attack: this.value(), release: this.value() }; return made; }
  createGain() { return this.node(); } createDynamicsCompressor() { return this.node(); } createStereoPanner() { return this.node(); }
  createBuffer(_: number, length: number, rate: number) { return { duration: length / rate, copyToChannel: () => undefined }; }
  createBufferSource() { const self = this, one = { ...this.node(), buffer: null as { duration: number } | null, loop: false, start(at?: number) { self.started.push({ at: at ?? self.currentTime, loop: one.loop, long: one.buffer?.duration ?? 0 }); }, stop: () => undefined }; return one; }
  resume() { if (FakeAudio.slow) return new Promise<void>((done) => { this.open = () => { this.open = null; if (this.state !== 'closed') this.state = 'running'; done(); }; }); this.state = 'running'; return Promise.resolve(); }
  suspend() { this.suspends++; if (this.open) return Promise.resolve(); this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
}
function withAudio(t: TestContext, broken = false): typeof FakeAudio {
  const scope = globalThis as { AudioContext?: unknown }, was = scope.AudioContext;
  FakeAudio.made = []; FakeAudio.broken = broken; FakeAudio.slow = false; scope.AudioContext = FakeAudio;
  t.after(() => { scope.AudioContext = was; });
  return FakeAudio;
}

test('스피커: 낼 것이 생기기 전에는 소리 장치를 잡지 않고, 한동안 조용하면 놓는다', (t) => {
  const audio = withAudio(t), sound = new CatSound();
  sound.wake(); sound.rest(); sound.purr('purrSoft', 0.5);
  assert.equal(audio.made.length, 0, '꺼져 있으면 깨우지 않는다'); assert.equal(sound.play('meowSly'), 0);
  sound.setLevel(0.5); assert.equal(audio.made.length, 0);
  sound.wake();
  const [ctx] = audio.made;
  assert.equal(ctx.state, 'running');
  const long = sound.play('meowSly', { gain: 0.8 });
  assert.ok(long > 1 && long < 1.3); assert.equal(ctx.started.length, 1);
  ctx.currentTime = 8; sound.rest(); assert.equal(ctx.suspends, 0, '막 냈다');
  ctx.currentTime = 9.5; sound.rest(); assert.equal(ctx.suspends, 1);
  assert.equal(sound.play('meowSly'), 0, '잠든 동안에는 못 낸다');
  sound.wake(); assert.ok(sound.play('meowSly') > 0); assert.equal(audio.made.length, 1, '소리 장치는 하나다');
});

test('스피커: 골골은 이어서 내는 동안 잠들지 않고, 크기가 그대로면 장마다 다시 맞추지 않는다', (t) => {
  const audio = withAudio(t), sound = new CatSound();
  sound.setLevel(0.5); sound.wake();
  const [ctx] = audio.made;
  for (let i = 0; i < 600; i++) { ctx.currentTime = i / 60; sound.purr('purrSoft', 0.6); sound.rest(); }
  assert.deepEqual([ctx.started.length, ctx.started[0].loop, ctx.suspends], [1, true, 0]);
  assert.ok(ctx.targets < 80, `${ctx.targets}번`);
  sound.purr('purrSoft', 0); ctx.currentTime = 30; sound.rest();
  assert.equal(ctx.suspends, 1);
});

test('스피커: 가려지면 바로 조용해지고 곧 잠들며, 그사이 돌아오면 잠들지 않는다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const audio = withAudio(t), sound = new CatSound();
  sound.setLevel(0.5); sound.wake();
  const [ctx] = audio.made;
  sound.sleep(); assert.equal(sound.play('hiss'), 0);
  t.mock.timers.tick(300); assert.equal(ctx.suspends, 1);
  sound.setLevel(0.5); sound.wake(); sound.sleep(); sound.setLevel(0.5);
  t.mock.timers.tick(300); assert.equal(ctx.suspends, 1);
  sound.dispose(); assert.equal(ctx.state, 'closed'); assert.equal(sound.play('hiss'), 0);
});

test('스피커: 막 깨어나는 사이에 창이 가려져도, 다 깨어난 소리 장치를 켜 둔 채로 두지 않는다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const audio = withAudio(t), sound = new CatSound(), settle = async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); };
  audio.slow = true;
  sound.setLevel(0.5); sound.wake();
  const [ctx] = audio.made;
  // Hidden while the device is still opening; it opens afterwards.
  sound.sleep(); t.mock.timers.tick(300); await settle();
  assert.equal(ctx.state, 'suspended');
  ctx.open?.(); await settle();
  assert.equal(ctx.state, 'suspended', '늦게 깨어났어도 다시 잠든다');
  // Hidden, and it opens before it was to go to sleep.
  sound.setLevel(0.5); sound.wake(); sound.sleep(); ctx.open?.(); await settle(); t.mock.timers.tick(300); await settle();
  assert.equal(ctx.state, 'suspended');
  // Back in time: it stays.
  sound.setLevel(0.5); sound.wake(); sound.sleep(); sound.setLevel(0.5); sound.wake(); ctx.open?.(); await settle(); t.mock.timers.tick(300); await settle();
  assert.equal(ctx.state, 'running');
  sound.dispose();
});

test('스피커: 소리를 낼 수 없는 PC 에서도 오류가 나지 않고, 되풀이해 시도하지 않는다', (t) => {
  withAudio(t, true);
  const sound = new CatSound();
  sound.setLevel(0.5);
  for (let i = 0; i < 5; i++) { sound.wake(); assert.equal(sound.play('meowSly'), 0); sound.purr('purrSoft', 1); sound.rest(); sound.sleep(); sound.setLevel(0.5); }
  sound.dispose();
});

// ─── 무대에서 ───

test('무대: 쓰다듬으면 대답하고 골골거리며, 끄면 조용하고, 켜면 바로 대답하고, 창이 가려지면 잠든다. 소리 때문에 알리는 것은 없다', async (t) => {
  const audio = withAudio(t), start = catSlotThat(({ t0, steps }) => steps.some((one) => one.t0 < t0 + 60_000 && one.t1 - one.t0 > 12_000 && one.y === 0 && !one.to && !one.path && one.move !== 'curl' && one.x > 8 && one.x < 13 && one.z > 1 && one.z < 7.6), Date.UTC(2026, 11, 23, 1));
  let run: OfficeStageRun | null = null;
  const deeds: OfficeCatDeed[] = [], notes = new Map([['greet', String(start)]]), home: OfficeCatHome = {
    now: () => start + (run?.clock() ?? 0), bond: () => ({ stage: 3, warm: 0.5, given: false, gifts: [0, 0, 0, 0, 0, 0, 0, 0] }), earn: () => undefined, mess: async () => true, loud: true,
    recall: (key) => notes.get(key) ?? null, keep: (key, value) => { notes.set(key, value); }, met: () => true, parcel: () => false, meet: () => undefined, did: () => undefined, post: async () => true, arrived: () => undefined, tag: () => undefined, say: () => undefined,
  };
  run = await runOfficeStage({ cat: home, myId: 'user-a', userName: '가', onDeed: (deed) => { if (deed.k === 'd') deeds.push(deed); } }, catOffice());
  const { dev, stage } = run, now = run, seat = () => { const at = dev.cat(); return !!at?.at && at.at.y === 0 && at.at.x > 8 && at.at.x < 13 && at.at.z < 7.6 && !at.act && !!at.step && !at.step.to && !at.step.path && at.step.t1 - at.now > 4000 && at.move !== 'curl'; };
  for (let i = 0; i < 90 && !seat(); i++) now.pass(1000);
  assert.ok(seat());
  const { at } = dev.cat() as { at: { x: number; z: number } };
  dev.place(at.x + 0.9, at.z, 'L'); now.pass(100);
  assert.ok(catFar(dev.stats().me.x, dev.stats().me.z, at.x, at.z) < 1.2);
  const heard = () => audio.made[0]?.started.length ?? 0;
  assert.equal(heard(), 0);
  // Two strokes in three get an answer; the purring is for every one.
  for (let i = 0; i < 4; i++) { assert.ok(dev.catDo('pet')); now.pass(3200); }
  const { started } = audio.made[0], purrs = started.filter((one) => one.loop).length;
  assert.ok(purrs >= 1 && started.length - purrs >= 1, `골골 ${purrs} · 대답 ${started.length - purrs}`);

  now.pass(8000);
  home.loud = false; now.pass(200);
  const before = heard(), told = deeds.length;
  assert.ok(dev.catDo('pet')); now.pass(3000);
  assert.equal(heard(), before, '껐다');
  home.loud = true;
  const cries = () => audio.made[0].started.filter((one) => !one.loop).length, was = cries();
  stage.chirpCat(); now.pass(200);
  assert.equal(cries(), was + 1, '켜면 바로 대답한다');
  assert.ok(deeds.length <= told + 1, '소리는 알리지 않는다');

  // My own screen, the tank or a game table lies over the whole office: what goes on behind it is not heard.
  const petted = () => { const { made: [{ started: all }] } = audio, from = all.length; assert.ok(dev.catDo('pet')); now.pass(3200); return all.length - from; };
  now.pass(20_000);
  assert.ok(petted() > 0);
  for (const cover of [(on: boolean) => stage.setOpen(on ? 'desk' : null), (on: boolean) => stage.setOpen(on ? 'habitat' : null), (on: boolean) => { (stage as unknown as { clubActive: boolean }).clubActive = on; }]) {
    now.pass(20_000);
    assert.ok(dev.catDo('pet')); now.pass(60);
    cover(true);
    const before = heard();
    now.pass(6000);
    assert.equal(heard(), before, '가려진 동안에는 조용하다');
    cover(false);
  }
  now.pass(20_000);
  assert.ok(petted() > 0, '다시 보이면 들린다');

  await now.hide(true); now.pass(1000);
  assert.equal(audio.made[0].state, 'suspended');
  stage.dispose();
  assert.equal(audio.made[0].state, 'closed');
});
