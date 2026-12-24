import assert from 'node:assert/strict';
import { DEFAULT_OFFICE_LAYOUT } from '../../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp, OfficeRoom } from '../../src/shared/officeLayout.ts';
import { OFFICE_CAT_TUNE, parseOfficeCatDeed } from '../../src/shared/officeCat.ts';
import type { OfficeCatDeed, OfficeCatMessRow, OfficeCatStage, OfficeCatTune } from '../../src/shared/officeCat.ts';
import { officeThingKeyOf } from '../../src/shared/officeDeed.ts';
import type { OfficeThingKey } from '../../src/shared/officeDeed.ts';
import { CatBrain } from '../../src/features/office/cat/catBrain.ts';
import { KittenBrain } from '../../src/features/office/cat/kittenBrain.ts';
import type { CatHost, CatSelf } from '../../src/features/office/cat/catBrain.ts';
import { catDayOf, catSlotOf, catSlotPlan } from '../../src/features/office/cat/catDay.ts';
import { catDice, catFar } from '../../src/features/office/cat/catDice.ts';
import { buildCatLand } from '../../src/features/office/cat/catLand.ts';
import type { CatLand, CatPoint } from '../../src/features/office/cat/catLand.ts';
import type { CatLetter } from '../../src/features/office/cat/catMail.ts';
import type { CatDeskThing, CatFall } from '../../src/features/office/cat/catMess.ts';
import { CAT_SLOT } from '../../src/features/office/cat/catOften.ts';
import { catSeenAt } from '../../src/features/office/cat/catPlan.ts';
import type { CatPlan, CatStep } from '../../src/features/office/cat/catPlan.ts';
import { officeHits } from '../../src/features/office/domain/officeGrid.ts';
import { terraceSkyAt } from '../../src/features/office/render/terraceWeather.ts';

/**
 * An office for the cat and six computers that look at it. The office has what the timetable asks for (rows of desks with owners, shelves, a
 * sofa, a tank, a lounge, a toilet, a terrace with rails). CatNet is the whole company in one test: every computer runs its own CatBrain, and
 * what they tell each other goes through a road that delays, swaps and drops, with clocks that do not agree.
 */

const paint = { floor: '#8a6f5a', wall: '#cfc8ba' };
export const CAT_PEOPLE = ['user-a', 'user-b', 'user-c', 'user-d', 'user-e', 'user-f'] as const;

export function catOffice(change: Partial<OfficeLayout> = {}): OfficeLayout {
  const desks: OfficeProp[] = [2, 4, 6].flatMap((x, i) => [
    { id: `desk-n${i}`, kind: 'desk', x, z: 4, rot: 2 as const }, { id: `desk-s${i}`, kind: 'desk', x, z: 5, rot: 0 as const },
    { id: `chair-n${i}`, kind: 'chair', x: x + 0.5, z: 3, rot: 2 as const, seat: { owner: CAT_PEOPLE[i * 2] } }, { id: `chair-s${i}`, kind: 'chair', x: x + 0.5, z: 6, rot: 0 as const, seat: { owner: CAT_PEOPLE[i * 2 + 1] } },
  ]);
  return {
    ...DEFAULT_OFFICE_LAYOUT,
    rooms: [
      { ...paint, id: 'office', name: '사무실', rects: [{ x: 0, z: 0, w: 20, d: 11 }] },
      { ...paint, id: 'lounge', name: '휴게실', rects: [{ x: 0, z: -7, w: 10, d: 7 }] },
      { ...paint, id: 'toilet', name: '화장실', rects: [{ x: 10, z: -7, w: 4, d: 7 }] },
      { ...paint, id: 'deck', name: '테라스', kind: 'terrace', rects: [{ x: 0, z: 11, w: 20, d: 6 }] },
    ],
    wallItems: [
      { id: 'door-1', kind: 'door', side: 'N', line: 0, from: 5, to: 6, y0: 0, y1: 2.2 }, { id: 'door-2', kind: 'door', side: 'N', line: 0, from: 12, to: 13, y0: 0, y1: 2.2 },
      { id: 'door-3', kind: 'door', side: 'N', line: 11, from: 9, to: 10, y0: 0, y1: 2.2, leaf: 'glass' }, { id: 'window-1', kind: 'window', side: 'E', line: 20, from: 3, to: 6, y0: 0.12, y1: 2.88 },
    ],
    wallSkins: [{ dir: 'h', line: 17, from: 0, to: 20, kind: 'rail' }],
    props: [
      ...desks,
      { id: 'shelf-1', kind: 'shelf', x: 0, z: 0, rot: 0 }, { id: 'shelf-2', kind: 'shelf', x: 2, z: 0, rot: 0 }, { id: 'tank-1', kind: 'aquarium', x: 14, z: 0, rot: 0 },
      { id: 'sofa-1', kind: 'sofa', x: 13, z: 6, rot: 0 }, { id: 'rug-1', kind: 'rug', x: 12, z: 6, rot: 0 }, { id: 'plant-1', kind: 'plant', x: 19, z: 10, rot: 0 },
      { id: 'mill-1', kind: 'treadmill', x: 18, z: 1, rot: 0 }, { id: 'sofa-2', kind: 'sofa2', x: 1, z: -6, rot: 0 }, { id: 'fridge-1', kind: 'fridge', x: 8, z: -7, rot: 0 },
      { id: 'low-1', kind: 'lowtable', x: 1, z: -4, rot: 0 }, { id: 'toilet-1', kind: 'toilet', x: 11, z: -7, rot: 0 }, { id: 'bench-1', kind: 'bench', x: 14, z: 14, rot: 0 },
    ],
    spawn: { x: 9.5, z: 8.5, dir: 'U' },
    ...change,
  };
}

/** The same office with light from every side: windows west, north and east, and a wall of glass to the terrace. */
export function catSunOffice(): OfficeLayout {
  const office = catOffice();
  return catOffice({
    wallItems: [...office.wallItems, { id: 'window-w', kind: 'window', side: 'W', line: 0, from: 6, to: 10, y0: 0.9, y1: 2.3 }, { id: 'window-n', kind: 'window', side: 'N', line: -7, from: 4, to: 8, y0: 0.9, y1: 2.3 }],
    wallSkins: [...office.wallSkins ?? [], { dir: 'h', line: 11, from: 0, to: 20, kind: 'glass' }],
  });
}

/**
 * When the first ten minutes begin whose timetable has what a test needs. The day is dealt out anew whenever a rule of it changes (CAT_RULES), so a
 * test asks for what the cat should be doing instead of for an hour of the clock.
 */
export function catSlotThat(fits: (plan: CatPlan) => boolean, from: number): number {
  const world = { land: buildCatLand(catOffice()), tune: OFFICE_CAT_TUNE, sky: terraceSkyAt };
  for (let at = from; at < from + 3 * 86_400_000; at += CAT_SLOT) { const plan = catSlotPlan(world, catDayOf(at), catSlotOf(at)); if (plan && fits(plan)) return plan.t0; }
  throw new Error('no such ten minutes in three days');
}

/** A made-up office: one to four rooms in a row with doors between them and things strewn about. */
export function randomCatOffice(seed: number): OfficeLayout {
  const dice = catDice(seed), rooms: OfficeRoom[] = [], wallItems: OfficeLayout['wallItems'] = [], props: OfficeProp[] = [], taken = new Set<string>();
  let x = Math.floor(dice() * 20) - 10;
  for (let i = 1 + Math.floor(dice() * 4); i > 0; i--) {
    const w = 5 + Math.floor(dice() * 10), d = 5 + Math.floor(dice() * 8), n = rooms.length;
    rooms.push({ ...paint, id: `room-${n}`, name: `방 ${n}`, rects: [{ x, z: 0, w, d }], ...(n > 0 && dice() < 0.3 ? { kind: 'terrace' as const } : {}) });
    if (n > 0) { const at = 1 + Math.floor(dice() * 3); wallItems.push({ id: `door-${n}`, kind: 'door', side: 'W', line: x, from: at, to: at + 1, y0: 0, y1: 2.2 }); taken.add(`${x - 1},${at}`); taken.add(`${x},${at}`); }
    for (let tries = 0; tries < 26; tries++) {
      const kind = ['desk', 'chair', 'shelf', 'sofa', 'plant', 'cabinet', 'aquarium', 'table', 'bench', 'fridge'][Math.floor(dice() * 10)], wide = ({ desk: 2, shelf: 2, cabinet: 2, aquarium: 2, bench: 2, sofa: 3 } as Record<string, number>)[kind] ?? 1, rot = Math.floor(dice() * 4) as 0 | 1 | 2 | 3;
      const pw = rot % 2 ? 1 : wide, pd = rot % 2 ? wide : 1, px = x + Math.floor(dice() * Math.max(1, w - pw + 1)), pz = Math.floor(dice() * Math.max(1, d - pd + 1)), cells = Array.from({ length: pw * pd }, (_, c) => `${px + c % pw},${pz + Math.floor(c / pw)}`);
      if (cells.some((cell) => taken.has(cell))) continue;
      cells.forEach((cell) => taken.add(cell));
      props.push({ id: `p-${n}-${tries}`, kind, x: px, z: pz, rot });
    }
    x += w;
  }
  return { ...DEFAULT_OFFICE_LAYOUT, rooms, wallItems, props };
}

const seenOn = (step: CatStep, t: number) => catSeenAt({ t0: step.t0, t1: step.t1, steps: [step] }, t);
/** Every line begins where the one before ended, and nothing on the floor stands in a wall or a piece of furniture. */
export function checkCatPlan(land: CatLand, plan: CatPlan, name: string): void {
  let was: CatStep | null = null;
  for (const step of plan.steps) {
    assert.ok(step.t1 > step.t0, `${name}: a line of no time (${step.move})`);
    if (was) {
      assert.ok(Math.abs(step.t0 - was.t1) < 0.01, `${name}: a hole in time before ${step.move}`);
      const a = seenOn(was, was.t1), b = seenOn(step, step.t0);
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y) < 0.02, `${name}: ${was.move} ends elsewhere than ${step.move} begins`);
    }
    if (step.path && step.y === 0) for (let i = 0; i <= 24; i++) {
      const at = seenOn(step, step.t0 + (step.t1 - step.t0) * i / 24);
      // Its body (0.24) may brush a corner between two looks of the path finder; the middle of it never does.
      assert.ok(!officeHits(land.grid, at.x, at.z, 0.17), `${name}: walks through something at ${at.x.toFixed(2)}, ${at.z.toFixed(2)}`);
    }
    if (!step.path && !step.to && step.y === 0) assert.ok(land.clear(step.x, step.z) || land.ground(Math.floor(step.x), Math.floor(step.z)), `${name}: ${step.move} inside something at ${step.x}, ${step.z}`);
    was = step;
  }
}

export interface CatPc {
  u: string; brain: CatBrain; kid: KittenBrain; on: boolean;
  /** The window is out of sight: nothing is reckoned any more, but for twenty seconds the others still see this person in the office. */
  hid?: boolean;
  /** How far this computer's clock is off (ms). */
  skew: number;
  self: CatSelf & { since: number };
  bond: { stage: OfficeCatStage; warm: number; given: boolean; gifts: number[] };
  floor: Map<string, { of: OfficeThingKey; at: CatPoint }>;
  falls: CatFall[]; notes: Map<string, string>;
  patted: number; twitched: number; stroked: number;
  /** Letters somebody else delivered while this one looked on · what has no points. */
  came: string[]; did: Array<[string, number]>;
}
export interface CatNetOptions {
  layout?: OfficeLayout; people?: number; seed?: number; tune?: OfficeCatTune; start?: number; sky?: (at: number) => string;
  /** Part of what is sent that never arrives, and the longest way (ms). */
  lost?: number; late?: number;
  /** The server does not answer. */
  dead?: boolean;
  /** Clocks agree. */
  exact?: boolean;
}

/** Things lying on a desk: five, in a line along its width. */
const KINDS = ['mug', 'pot', 'books', 'figure', 'snack'];

export class CatNet {
  clock: number;
  readonly dice: () => number;
  readonly pcs: CatPc[];
  /** What went through the road: one for every message, and what it costs (itself and every other computer that hears it). */
  sent: Array<{ at: number; u: string; deed: OfficeCatDeed }> = [];
  billed = 0;
  readonly server = { used: 0, usedAt: -Infinity, loose: new Map<string, OfficeCatMessRow>(), calls: 0, spilled: 0, mail: new Map<string, CatLetter>(), posts: [] as Array<{ by: string; to: string; at: number; found: number }> };
  readonly land: CatLand;
  /** Gym machines somebody is on. */
  readonly gyms = new Set<string>();
  private queue: Array<{ when: number; run: () => void }> = [];
  private readonly options: CatNetOptions;

  constructor(options: CatNetOptions = {}) {
    this.options = options;
    const layout = options.layout ?? catOffice(), { people = 6 } = options;
    this.clock = options.start ?? Date.UTC(2026, 11, 23, 1);
    this.dice = catDice(options.seed ?? 1);
    this.land = buildCatLand(layout);
    this.pcs = Array.from({ length: people }, (_, i) => this.make(CAT_PEOPLE[i] ?? `user-x${i}`, i, buildCatLand(layout)));
  }

  private make(u: string, i: number, land: CatLand): CatPc {
    const { options } = this, pc = {
      u, on: true, skew: options.exact ? 0 : (this.dice() - 0.5) * 600, self: { x: 9.5 + i * 0.6, z: 8.5, seat: null, sat: 0, lap: false, gym: false, plays: true, ready: true, active: false, since: 0 },
      bond: { stage: (1 + i % 5) as OfficeCatStage, warm: 0.5, given: false, gifts: [0, 0, 0, 0, 0, 0, 0, 0] }, floor: new Map(), falls: [], notes: new Map(), patted: 0, twitched: 0, stroked: 0, came: [], did: [],
    } as unknown as CatPc;
    const things = (id: string): CatDeskThing[] => {
      const desk = land.desks.find((one) => one.id === id);
      return !desk?.owner ? [] : KINDS.map((kind, n) => ({ of: [desk.owner as string, kind, n - 2, 1] as OfficeThingKey, x: desk.x0 + 0.2 + n * (desk.x1 - desk.x0 - 0.4) / 4, z: (desk.z0 + desk.z1) / 2, y: desk.y })).filter((one) => !pc.floor.has(one.of.join('|')));
    };
    const host: CatHost = {
      me: u, now: () => this.clock + pc.skew, random: this.dice,
      self: () => ({ ...pc.self, sat: pc.self.seat ? this.clock - pc.self.since : 0 }),
      others: () => this.pcs.filter((one) => one !== pc && one.on).map((one) => ({ u: one.u, x: one.self.x, z: one.self.z, seat: one.self.seat })),
      gym: (id) => this.gyms.has(id), owner: (id) => id === CAT_PEOPLE[0], slow: () => false, send: (deed) => this.send(pc, deed), things, floor: () => [...pc.floor.values()],
      fall: (fall) => { pc.falls.push(fall); const of = fall.of as OfficeThingKey; pc.floor.set(of.join('|'), { of, at: fall.to }); },
      tidy: (of) => { for (const key of of) pc.floor.delete(key.join('|')); }, mess: (rows, index, count) => this.mess(rows, index, count),
      shown: () => {
        const t = this.clock + pc.skew, tie = pc.brain.tie(t), who = tie && this.pcs.find((one) => one.u === tie.u);
        if (who) return { x: who.self.x, z: who.self.z, y: 0 };
        const seen = pc.brain.seen(t);
        return seen && { x: seen.x, z: seen.z, y: seen.y };
      },
      bond: () => pc.bond, earn: (what) => { if (what === 'gift') pc.bond.given = true; }, recall: (key) => pc.notes.get(key) ?? null, keep: (key, value) => { pc.notes.set(key, value); },
      twitch: () => { pc.twitched++; }, patted: () => { pc.patted++; }, beside: () => pc.kid.resting(this.clock + pc.skew), post: (to) => this.post(pc, to), arrived: (to) => { pc.came.push(to); },
    };
    pc.brain = new CatBrain(host);
    pc.kid = new KittenBrain({
      me: u, now: host.now, random: this.dice, self: host.self, others: host.others, send: host.send, stage: () => pc.bond.stage, earn: host.earn, did: (what, many = 1) => { pc.did.push([what, many]); }, patted: () => { pc.stroked++; },
      shown: () => {
        // On a person or behind them the screen knows where it is: where that person stands.
        const t = this.clock + pc.skew, on = pc.kid.bound(t) ?? pc.brain.bound(t), who = this.pcs.find((one) => one.u === on);
        return who ? { x: who.self.x, z: who.self.z } : pc.kid.seen(t);
      },
    }, pc.brain);
    pc.brain.setLand(land, options.sky ?? (() => 'sun'));
    pc.brain.setTune(options.tune ?? OFFICE_CAT_TUNE);
    return pc;
  }

  private send(from: CatPc, deed: OfficeCatDeed): void {
    const text = JSON.stringify(deed), read = parseOfficeCatDeed(JSON.parse(text), officeThingKeyOf);
    if (!read) throw new Error(`the other side cannot read ${text}`);
    if (text.length > 1500) throw new Error(`too long: ${text.length}`);
    const to = this.pcs.filter((one) => one !== from && one.on);
    // Nobody else is looking: the real road sends nothing at all.
    if (!to.length) return;
    this.sent.push({ at: this.clock, u: from.u, deed: read });
    this.billed += 1 + to.length;
    const { lost = 0, late = 300 } = this.options;
    for (const one of to) if (this.dice() >= lost) this.queue.push({ when: this.clock + 40 + this.dice() * late, run: () => { if (one.on) this.hear(one, from.u, JSON.parse(text)); } });
  }

  /** Each cat hears its own, as render/OfficeCat.ts passes it on. */
  private hear(pc: CatPc, from: string, deed: OfficeCatDeed): void {
    if (deed.a === 'cast') return;
    if (deed.a === 'kpat' || ('c' in deed && deed.c === 1)) pc.kid.hear(from, deed); else pc.brain.hear(from, deed);
  }

  /** What office_session_cat_mess does: one number once, twenty-five minutes, and no more than twenty-eight on the floor. */
  private mess(rows: OfficeCatMessRow[], index: number | null, count: number | null): Promise<boolean | null> {
    const { server } = this;
    server.calls++;
    return new Promise((done) => this.queue.push({ when: this.clock + 60 + this.dice() * 200, run: () => {
      if (this.options.dead) { done(null); return; }
      if (index !== null) {
        if (index <= server.used || this.clock - server.usedAt < 25 * 60_000) { done(false); return; }
        server.used = index; server.usedAt = this.clock; server.spilled += count ?? 0;
      }
      for (const row of rows) {
        const key = [row.o, row.k, row.x, row.z].join('|');
        if (row.ax === undefined) server.loose.delete(key); else if (!server.loose.has(key) && server.loose.size < 28) server.loose.set(key, row);
      }
      done(true);
    } }));
  }

  /** office_session_cat_mail: the server keeps the letter of this person, and the cat comes for it. minutes is how long it is carried. */
  mail(pc: CatPc, to: string, g: number, minutes: number): CatLetter {
    const letter = { to, g, due: this.clock + minutes * 60_000 };
    this.server.mail.set(pc.u, letter);
    pc.brain.giveMail(letter);
    return letter;
  }
  /** office_session_cat_mail with nothing in it: the letter is handed back. */
  unmail(pc: CatPc): void { const letter = this.server.mail.get(pc.u); this.server.mail.delete(pc.u); if (letter) pc.brain.takeMail(letter); }
  /** office_session_cat_post: what has come due (or will within a minute) for that desk is on it. */
  private post(pc: CatPc, to: string): Promise<boolean> {
    return new Promise((done) => this.queue.push({ when: this.clock + 60 + this.dice() * 200, run: () => {
      if (this.options.dead) { done(false); return; }
      const due = [...this.server.mail].filter(([, one]) => one.to === to && one.due <= this.clock + 60_000);
      for (const [from] of due) this.server.mail.delete(from);
      this.server.posts.push({ by: pc.u, to, at: this.clock, found: due.length });
      done(true);
    } }));
  }

  /** Time goes on by ms, in steps of `step`; `each` runs before every step. */
  async run(ms: number, each: (net: CatNet) => void = () => undefined, step = 100): Promise<void> {
    for (const end = this.clock + ms; this.clock < end;) {
      this.clock += step;
      const due = this.queue.filter((one) => one.when <= this.clock).sort((a, b) => a.when - b.when);
      this.queue = this.queue.filter((one) => one.when > this.clock);
      for (const one of due) one.run();
      await null; await null;
      each(this);
      for (const pc of this.pcs) if (pc.on && !pc.hid) { pc.brain.tick(); pc.kid.tick(); }
    }
  }

  /** A computer closes the office, or opens it (a fresh one, as after a new start). */
  leave(pc: CatPc): void { pc.kid.letGo(); pc.brain.letGo(); pc.on = false; }
  hide(pc: CatPc): void { pc.kid.letGo(); pc.brain.letGo(); pc.hid = true; }
  join(pc: CatPc): void {
    pc.on = true;
    const fresh = this.make(pc.u, this.pcs.indexOf(pc), buildCatLand(this.options.layout ?? catOffice()));
    pc.floor.clear();
    for (const row of this.server.loose.values()) pc.floor.set([row.o, row.k, row.x, row.z].join('|'), { of: [row.o, row.k, row.x, row.z], at: { x: row.ax as number, z: row.az as number } });
    // The new brain keeps the old record (floor, person), so that what it asks for is what this computer has.
    Object.assign(fresh, { floor: pc.floor, self: pc.self, bond: pc.bond, notes: pc.notes, on: true });
    this.pcs[this.pcs.indexOf(pc)] = fresh;
    fresh.brain.setBig(this.server.used, Number.isFinite(this.server.usedAt) ? this.server.usedAt : null, this.server.spilled);
    fresh.brain.setMail([...this.server.mail.values()]);
    for (const one of this.pcs) if (one !== fresh && one.on) { one.brain.welcome(); one.kid.welcome(); }
  }

  /** How far apart the cats on the screens are (a cat that hangs on a person is where that person is). */
  apart(): number {
    const at = this.pcs.filter((one) => one.on).map((one) => { const tie = one.brain.tie(this.clock), seen = one.brain.seen(this.clock); return tie ? { x: 900 + CAT_PEOPLE.indexOf(tie.u as never) * 9, z: 0 } : seen ?? { x: -900, z: 0 }; });
    return Math.max(0, ...at.map((one) => catFar(one.x, one.z, at[0].x, at[0].z)));
  }
  /** The same for the kitten. While the cat hangs on a person, every screen has the kitten follow by itself. */
  strayed(): number {
    const at = this.pcs.filter((one) => one.on).map((one) => {
      const t = this.clock, on = one.kid.bound(t), heel = one.kid.heeling(t), seen = one.kid.seen(t);
      return on ? { x: 900 + CAT_PEOPLE.indexOf(on as never) * 9, z: 0 } : heel ? { x: -500, z: 0 } : seen ?? { x: -900, z: 0 };
    });
    return Math.max(0, ...at.map((one) => catFar(one.x, one.z, at[0].x, at[0].z)));
  }
  count(a: string): number { return this.sent.filter((one) => one.deed.a === a).length; }
}
