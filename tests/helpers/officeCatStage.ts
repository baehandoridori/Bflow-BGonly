import assert from 'node:assert/strict';
import type { OfficeCatDeed, OfficeCatStage } from '../../src/shared/officeCat.ts';
import type { OfficeLiveDeed } from '../../src/shared/officeDeed.ts';
import type { OfficeCatHome } from '../../src/features/office/cat/render/OfficeCat.ts';
import type { OfficeStageOptions } from '../../src/features/office/render/OfficeStage.ts';
import { catDice } from '../../src/features/office/cat/catDice.ts';
import { catOffice, catSlotThat } from './officeCatWorld.ts';
import { runOfficeStage } from './officeStageHarness.ts';
import type { OfficeStageRun } from './officeStageHarness.ts';

/**
 * The cats on the real stage, for the tests of what the mouse, F and the clock do to them: a memory made up for the test, everything that is sent or
 * told, and hands to press them with. Used by officeCatStage and officeKittenStage.
 */

/** 2026-12-23, 10 in the morning in Seoul. */
export const TEN = Date.UTC(2026, 11, 23, 1);
/** From then on: when it soon sits still on the floor, in this part of the office. */
export const seated = (x0: number, x1: number) => catSlotThat(({ t0, steps }) => steps.some((step) => step.t0 < t0 + 60_000 && step.t1 - step.t0 > 9_000 && step.y === 0 && !step.to && !step.path && step.move !== 'curl' && step.x > x0 && step.x < x1 && step.z > 1 && step.z < 7.6), TEN);
export const START = seated(2, 14);
const luck = Math.random;
/** Puts the dice back that cats() took (call it when the file is done). */
export const keepLuck = (): void => { Math.random = luck; };

export async function cats({ stage = 3 as OfficeCatStage, home: more = {} as Partial<OfficeCatHome>, start = START, layout = catOffice(), ...options }: { stage?: OfficeCatStage; home?: Partial<OfficeCatHome>; start?: number; layout?: ReturnType<typeof catOffice> } & Partial<OfficeStageOptions> = {}) {
  let run: OfficeStageRun | null = null;
  // the same dice every time: when it comes to see me is a matter of luck
  Math.random = catDice(20261223);
  const deeds: OfficeCatDeed[] = [], others: OfficeLiveDeed[] = [], earned: string[] = [], notes = new Map<string, string>([['greet', String(start)]]), told: string[] = [], did: Array<[string, number]> = [], posts: string[] = [], came: string[] = [], seen = { tag: null as { x: number; y: number } | null, who: null as 0 | 1 | null, tags: 0, say: null as string | null, kidSay: null as string | null };
  const home: OfficeCatHome = {
    now: () => start + (run?.clock() ?? 0), bond: () => ({ stage, warm: 0.5, given: false, gifts: [0, 0, 0, 0, 0, 0, 0, 0] }), earn: (what) => { earned.push(what); }, mess: async () => true,
    recall: (key) => notes.get(key) ?? null, keep: (key, value) => { notes.set(key, value); }, met: () => false, parcel: () => false, meet: () => undefined, did: (what, many = 1) => { did.push([what, many]); }, post: async (to) => { posts.push(to); return true; }, arrived: (to) => { came.push(to); }, loud: false,
    tag: (at, who) => { seen.tag = at; seen.who = at && who; seen.tags++; }, say: (text, _at, who) => { if (who === 0) seen.say = text; else seen.kidSay = text; }, ...more,
  };
  run = await runOfficeStage({ cat: home, myId: 'user-a', userName: '가', onDeed: (deed) => { if (deed.k === 'd') deeds.push(deed); else others.push(deed); }, onNotice: (text) => { told.push(text); }, ...options }, layout);
  // building the stage uses up some luck too (every object of three draws itself a name), and how much is not what is tested here
  Math.random = catDice(20261223);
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
  return { run, dev, deeds, others, earned, notes, told, did, posts, came, seen, home, cat, middle, beside, until, floorOf, last };
}
/** The cat on the floor of the office, awake and still for a while, with room to its south. */
export const idle = ({ cat }: Awaited<ReturnType<typeof cats>>) => () => {
  const { at, move, act, step, now } = cat();
  return !!at && at.y === 0 && at.z > 1 && at.z < 9.6 && !act && !!step && !step.to && !step.path && step.t1 - now > 4_000 && move !== 'curl';
};
