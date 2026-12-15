/**
 * A small world for the 'together' tests of the office: one server, a few PCs with a disk each, and the office opened on them.
 *
 * - The server (FakeOfficeServer) keeps the rules of DEVLOG/migrations/2026-12-14-office-together.sql that matter to the sync: versions,
 *   request ids, unanswered requests, "the last save was mine", drawings by number, desks and avatars by number. It answers in raw server
 *   JSON (keys in JSONB order) and the PC reads it with the app's own readers (src/shared/officeTogether.ts).
 *   tests/officeSceneSync.test.ts runs the shared table of rules (tests/fixtures/office/together-cases.ts) against it.
 * - The wire can lose an answer, lose a request, deliver a request late, or hold an answer back.
 * - The disk is three files per account (layout, drawings, sync table) plus the copies put aside. The app can die between two writes.
 * - The app opens its files and its stores with the real modules; only the few lines that tie them to the sync are written here.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DEFAULT_OFFICE_LAYOUT, officeSavedLayoutProblem } from '../../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeMyDesk, OfficeProp, OfficeSavedLayout } from '../../src/shared/officeLayout.ts';
import { officeArtOut, officeSavedArtProblem } from '../../src/shared/officeArt.ts';
import type { OfficeSavedArt, OfficeSavedArtPiece, OfficeSavedAvatar } from '../../src/shared/officeArt.ts';
import { readOfficeSceneSaved, readOfficeSync } from '../../src/shared/officeTogether.ts';
import type { OfficeAnswer, OfficePersonDesk, OfficeSceneSave, OfficeSyncFile, OfficeSyncHave, OfficeWhy } from '../../src/shared/officeTogether.ts';
import { loadOfficeArt, officeDecoWithArt, saveOfficeArt } from '../../src/features/office/officeArtFile.ts';
import { loadOfficeDeco, saveOfficeDeco } from '../../src/features/office/officeDecoFile.ts';
import { OfficeArtStore, officeArtLibraryToSaved } from '../../src/features/office/domain/officeArtStore.ts';
import { OfficeDecoStore } from '../../src/features/office/domain/officeDecoStore.ts';
import { OfficeDeskStore } from '../../src/features/office/domain/officeDeskStore.ts';
import { OfficeSceneSync } from '../../src/features/office/domain/officeSceneSync.ts';
import type { OfficeSceneBridge, OfficeSceneCopy, OfficeSceneHost, OfficeSyncClock, OfficeSyncLines } from '../../src/features/office/domain/officeSceneSync.ts';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** What a JSONB column gives back: keys by length, then by letter; no undefined. */
export function jsonb<T>(value: T): T {
  const text = JSON.stringify(value, (_key, item: unknown) => (isRecord(item)
    ? Object.fromEntries(Object.keys(item).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map((key) => [key, item[key]])) : item));
  return text === undefined ? (null as T) : JSON.parse(text) as T;
}
const same = (a: unknown, b: unknown): boolean => JSON.stringify(jsonb(a)) === JSON.stringify(jsonb(b));

// ─── the server ───

export type ServerCall = 'sync' | 'scene_save' | 'me_save';
export interface OfficeServer {
  /** The raw answer of the server function, or why it refused. */
  call(who: string, what: ServerCall, ...args: unknown[]): Promise<OfficeAnswer<unknown>> | OfficeAnswer<unknown>;
  /** Called after something changed there. */
  onSignal?: ((what: ServerSignal) => void) | null;
}
class Refusal extends Error {
  readonly why: OfficeWhy;
  constructor(why: OfficeWhy, message: string) { super(message); this.why = why; }
}
const refuse = (message: string): never => { throw new Refusal('refused', message); };

/** The signals of the database: no content, only that something changed. */
export type ServerSignal = 'access' | 'scene';

export class FakeOfficeServer implements OfficeServer {
  row: null | { version: number; requestId: string; format: number; layout: Record<string, unknown>; savedAt: string } = null;
  /** side · back: a standing drawing's side and back (v1.164.0), only when there. */
  arts = new Map<string, { version: number; data: string; side?: string; back?: string }>();
  people = new Map<string, { desk: unknown; deskVersion: number; avatar: unknown; avatarVersion: number }>();
  viewers = new Set<string>();
  live = true;
  room = randomUUID().replace(/-/g, '');
  /** Who has an account. null: anybody the test names. */
  users: ReadonlySet<string> | null = null;
  onSignal: ((what: ServerSignal) => void) | null = null;
  readonly owner: string;
  private readonly now: () => number;
  constructor(owner: string, now: () => number) { this.owner = owner; this.now = now; }

  /** One call is one transaction: refused means nothing was written, and the signal goes out after it. */
  call(who: string, what: ServerCall | 'access' | 'viewer_set' | 'live_set', ...args: unknown[]): OfficeAnswer<unknown> {
    const told: ServerSignal[] = [];
    let answer: OfficeAnswer<unknown>;
    try { answer = { ok: true, value: jsonb(this.run(who, what, jsonb(args), (signal) => { told.push(signal); })) }; } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      return { ok: false, why: error.why, message: error.message };
    }
    for (const signal of told) this.onSignal?.(signal);
    return answer;
  }

  private run(who: string, what: string, args: unknown[], signal: (what: ServerSignal) => void): unknown {
    if (this.users && !this.users.has(who)) throw new Refusal('sign-in', '로그인 세션이 필요합니다. 다시 로그인해 주세요.');
    const inside = who === this.owner || (this.viewers.has(who) && this.row !== null);
    if (what === 'access') return inside ? this.access(who) : { allowed: false };
    if (!inside) throw new Refusal('denied', '지금은 사무실을 볼 수 없어요.');
    if (what === 'sync') return this.sync(who, args[0] as OfficeSyncHave);
    if (what === 'me_save') return this.meSave(who, args[0], args[1] ?? null, signal);
    if (who !== this.owner) throw new Refusal('denied', '사무실의 주인만 할 수 있어요.');
    if (what === 'scene_save') return this.sceneSave(args[0] as OfficeSceneSave, signal);
    if (what === 'viewer_set') {
      const [id, on] = args as [string, unknown];
      if (typeof on !== 'boolean' || id === this.owner) return refuse('고를 사람이 올바르지 않아요.');
      if (on && !this.viewers.has(id)) {
        if (this.users && !this.users.has(id)) return refuse('없는 사용자예요.');
        this.viewers.add(id); signal('access');
      } else if (!on && this.viewers.delete(id)) { this.room = randomUUID().replace(/-/g, ''); signal('access'); }
      return this.access(who);
    }
    if (typeof args[0] !== 'boolean') return refuse('켤지 끌지가 올바르지 않아요.');
    if (this.live !== args[0]) { this.live = args[0]; signal('access'); }
    return this.access(who);
  }

  private access(who: string) {
    return {
      allowed: true, owner: who === this.owner, live: this.live, room: this.room, version: this.row?.version ?? 0, savedAt: this.row?.savedAt ?? null,
      people: [this.owner, ...this.viewers].sort(),
    };
  }

  private sync(who: string, have: OfficeSyncHave) {
    if (!isRecord(have) || JSON.stringify(have).length > 40_000) return refuse('사무실 읽기 요청이 올바르지 않아요.');
    const { row } = this, changed = (part: 'desk' | 'avatar') => Object.fromEntries([...this.people].filter(([id, one]) => {
      const version = one[`${part}Version`];
      return version > 0 && have.people?.[id]?.[part === 'desk' ? 0 : 1] !== version;
    }).map(([id, one]) => [id, one[part]]));
    return {
      access: this.access(who),
      scene: row ? { version: row.version, format: row.format, savedAt: row.savedAt, mine: (have.pending ?? []).includes(row.requestId), ...(have.scene !== row.version ? { layout: row.layout } : {}) } : { version: 0 },
      arts: { now: this.numbers(), changed: [...this.arts].filter(([id, art]) => have.arts?.[id] !== art.version).map(([id, art]) => ({ id, data: art.data, ...(art.side !== undefined && { side: art.side }), ...(art.back !== undefined && { back: art.back }) })) },
      people: { now: Object.fromEntries([...this.people].map(([id, one]) => [id, [one.deskVersion, one.avatarVersion]])), desks: changed('desk'), avatars: changed('avatar') },
      chat: this.live && typeof have.chat === 'number' ? { day: '2026-12-14', lines: [] } : null,
    };
  }
  private numbers() { return Object.fromEntries([...this.arts].map(([id, art]) => [id, art.version])); }

  private sceneSave(save: OfficeSceneSave, signal: (what: ServerSignal) => void) {
    const cur = this.row, layout = save.layout as OfficeLayout;
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(save.requestId ?? '') || save.unanswered.length > 20 || !isRecord(layout) || layout.version !== 1
      || !Array.isArray(layout.rooms) || layout.rooms.length < 1 || !Array.isArray(layout.props) || JSON.stringify(layout).length > 400_000) return refuse('저장할 사무실 배치의 모양이 올바르지 않아요.');
    if (cur?.requestId !== save.requestId) {
      if ((cur?.version ?? 0) !== save.expected && !(cur && save.unanswered.includes(cur.requestId))) throw new Refusal('conflict', '다른 곳에서 먼저 바뀌었어요.');
      if (cur && cur.format > save.format) return refuse('더 새로운 버전에서 저장한 사무실이에요. 앱을 업데이트한 뒤에 꾸며 주세요.');
      const version = (cur?.version ?? 0) + 1, arts = new Map(this.arts);
      let changed = !cur || cur.format !== save.format || !same(cur.layout, layout) || save.unanswered.length > 0;
      for (const art of save.arts) {
        const { id, data } = art;
        if (!/^art-[sf][12][12]-[1-9][0-9]{0,5}$/.test(id) || data.length !== Math.ceil(Number(id[5]) * Number(id[6]) * 4096 / 3) * 4) return refuse('저장할 그림의 모양이 올바르지 않아요.');
        // side · back as the server writes them (2026-12-18-office-guest-art.sql): a key that is there is the value (null clears it); no key (the old app)
        // keeps the face only while the front is the same.
        const was = arts.get(id), faces: { side?: string; back?: string } = {};
        for (const face of ['side', 'back'] as const) {
          const given = face in art ? (art as Record<string, unknown>)[face] : was?.data === data ? was[face] : undefined;
          if (given === undefined || given === null) continue;
          if (typeof given !== 'string' || id[4] !== 's' || given.length !== data.length) return refuse('저장할 그림의 모양이 올바르지 않아요.');
          faces[face] = given;
        }
        if (was?.data !== data || was.side !== faces.side || was.back !== faces.back) { arts.set(id, { version, data, ...faces }); changed = true; }
      }
      for (const id of save.drop) if (arts.delete(id)) changed = true;
      if (arts.size > 60) return refuse('그림은 60개까지 만들 수 있어요.');
      if (changed) {
        this.arts = arts;
        this.row = { version, requestId: save.requestId, format: save.format, layout: save.layout as Record<string, unknown>, savedAt: new Date(this.now()).toISOString() };
        signal(cur ? 'scene' : 'access');
      }
    }
    return { version: this.row!.version, savedAt: this.row!.savedAt, arts: this.numbers() };
  }

  private meSave(who: string, part: unknown, value: unknown, signal: (what: ServerSignal) => void) {
    if ((part !== 'desk' && part !== 'avatar') || (value !== null && !isRecord(value))) return refuse('저장할 내용의 모양이 올바르지 않아요.');
    if (part === 'desk' && value) {
      const { items, arts = [] } = value as { items: unknown; arts?: unknown };
      if (!Array.isArray(items) || items.length > 10 || !Array.isArray(arts) || arts.length > 12 || arts.some((art) => art.data?.length !== 1368) || JSON.stringify(value).length > 24_000) return refuse('저장할 책상의 모양이 올바르지 않아요.');
    }
    if (part === 'avatar' && value && ['D', 'U', 'L', 'R'].some((pose) => typeof value[pose] !== 'string' || (value[pose] as string).length !== 8192)) return refuse('저장할 캐릭터의 모양이 올바르지 않아요.');
    // a character is its four pictures; anything else in it is left out
    if (part === 'avatar' && value) value = { D: value.D, L: value.L, R: value.R, U: value.U };
    const row = this.people.get(who) ?? { desk: null, deskVersion: 0, avatar: null, avatarVersion: 0 }, number = `${part}Version` as const;
    if (row[number] === 0 || !same(row[part], value)) { row[number]++; row[part] = value; this.people.set(who, row); signal('scene'); }
    return { version: row[number] };
  }
}

// ─── time ───

export class WorldClock implements OfficeSyncClock {
  time = Date.parse('2026-12-14T06:00:00.000Z');
  private next = 1;
  private timers = new Map<number, { at: number; run: () => void }>();
  readonly now = (): number => this.time;
  setTimeout(run: () => void, ms: number): unknown { const id = this.next++; this.timers.set(id, { at: this.time + ms, run }); return id; }
  clearTimeout(id: unknown): void { this.timers.delete(id as number); }
  waiting(): number { return this.timers.size; }
  /** The next timer due by then, taken off the list. */
  take(by: number): { at: number; run: () => void } | null {
    let first: [number, { at: number; run: () => void }] | null = null;
    for (const entry of this.timers) if (entry[1].at <= by && (!first || entry[1].at < first[1].at)) first = entry;
    if (first) this.timers.delete(first[0]);
    return first?.[1] ?? null;
  }
}

// ─── the world ───

/**
 * lose: the server did it, the answer never came · drop: the request never arrived · late: no answer now, the request arrives when the
 * world says so (land) · hold: the server did it, the answer waits for release() · stall: the request itself waits for release().
 */
export type Fault = 'lose' | 'drop' | 'late' | 'hold' | 'stall';

export class World {
  readonly clock = new WorldClock();
  readonly server: OfficeServer;
  readonly owner: string;
  /** Requests still on their way (a 'late' one). */
  readonly late: (() => Promise<void>)[] = [];
  busy = 0;
  constructor(owner: string, server?: (clock: WorldClock) => OfficeServer) {
    this.owner = owner;
    this.server = server ? server(this.clock) : new FakeOfficeServer(owner, this.clock.now);
  }
  get fake(): FakeOfficeServer { return this.server as FakeOfficeServer; }

  /** Until nothing moves any more without time passing. */
  async settle(): Promise<void> {
    for (let quiet = 0, turns = 0; quiet < 3; turns++) {
      assert.ok(turns < 5_000, 'the world comes to rest (nothing is resent over and over)');
      await new Promise((resolve) => setImmediate(resolve));
      quiet = this.busy > 0 ? 0 : quiet + 1;
    }
  }
  async pass(ms: number): Promise<void> {
    const until = this.clock.time + ms;
    await this.settle();
    for (let due = this.clock.take(until); due; due = this.clock.take(until)) {
      this.clock.time = Math.max(this.clock.time, due.at);
      due.run();
      await this.settle();
    }
    this.clock.time = until;
    await this.settle();
  }
  async land(): Promise<void> { for (const run of this.late.splice(0)) await run(); await this.settle(); }
}

export interface Disk {
  layout: string | null;
  art: string | null;
  sync: string | null;
  layoutAt: number;
  others: { layout: string[]; art: string[] };
}

const NEVER = new Promise<never>(() => {});
const offline = { ok: false, why: 'offline', message: '' } as const;

export class Pc {
  readonly world: World;
  readonly me: string;
  readonly disk: Disk = { layout: null, art: null, sync: null, layoutAt: 0, others: { layout: [], art: [] } };
  /** Everything ever put aside (the disk keeps the newest three). */
  readonly kept: { what: 'layout' | 'art'; text: string }[] = [];
  readonly calls: { what: ServerCall; args: unknown[] }[] = [];
  readonly wrote: string[] = [];
  readonly read: string[] = [];
  offline = false;
  failKeep: 'layout' | 'art' | null = null;
  failSync: 'read' | 'write' | null = null;
  unreadable: ('layout' | 'art')[] = [];
  /** The app dies right after this file is written. */
  dieAfter: 'layout' | 'art' | 'sync' | null = null;
  /** Runs once, right after an office that came is on the screen: a hand quicker than the work that follows. */
  quickHand: (() => void) | null = null;
  app: App | null = null;
  /** What the runs of the office share while the app stays on: forgotten when it dies. */
  lines: OfficeSyncLines = new Map();
  private readonly faults: Record<ServerCall, Fault[]> = { sync: [], scene_save: [], me_save: [] };
  private readonly held: (() => void)[] = [];
  private opened: App[] = [];

  constructor(world: World, me: string = world.owner) { this.world = world; this.me = me; }
  get isOwner(): boolean { return this.me === this.world.owner; }

  next(what: ServerCall, ...faults: Fault[]): void { this.faults[what].push(...faults); }
  heal(): void { for (const list of Object.values(this.faults)) list.length = 0; }
  /** What was held back goes on: all of it, or count of them from the first one named. */
  async release(first = 0, count = this.held.length): Promise<void> { for (const go of this.held.splice(first, count)) go(); await this.world.settle(); }
  count(what: ServerCall): number { return this.calls.filter((call) => call.what === what).length; }
  sent(what: ServerCall): unknown[][] { return this.calls.filter((call) => call.what === what).map((call) => call.args); }
  syncFile(): OfficeSyncFile { assert.ok(this.disk.sync, 'the sync table is written'); return JSON.parse(this.disk.sync) as OfficeSyncFile; }

  /** A server call through this PC's wire. */
  async wire(app: App, what: ServerCall, ...args: unknown[]): Promise<OfficeAnswer<unknown>> {
    if (app.dead) return NEVER;
    const sent = jsonb(args), { world } = this;
    this.calls.push({ what, args: sent });
    const fault = this.offline ? 'drop' : this.faults[what].shift(), run = async () => world.server.call(this.me, what, ...sent);
    world.busy++;
    let answer: OfficeAnswer<unknown>;
    try {
      if (fault === 'late') { world.late.push(async () => { await run(); }); return offline; }
      if (fault === 'drop') return offline;
      if (fault === 'stall') { world.busy--; try { await new Promise<void>((go) => { this.held.push(go); }); } finally { world.busy++; } }
      answer = await run();
      if (fault === 'lose') return offline;
      if (fault === 'hold') { world.busy--; try { await new Promise<void>((go) => { this.held.push(go); }); } finally { world.busy++; } }
    } finally { world.busy--; }
    return app.dead ? NEVER : answer;
  }

  async write(app: App | null, what: 'layout' | 'art' | 'sync', value: unknown): Promise<void> {
    if (app?.dead) return NEVER;
    if (what === 'sync' && this.failSync === 'write') throw new Error('EACCES');
    this.disk[what] = JSON.stringify(value);
    this.wrote.push(what);
    if (what === 'layout') this.disk.layoutAt = this.world.clock.time;
    if (app && this.dieAfter === what) { this.dieAfter = null; app.dead = true; return NEVER; }
  }

  keep(what: 'layout' | 'art', saved: unknown | null): boolean {
    if (this.failKeep === what) return false;
    const text = saved === null ? this.disk[what] : JSON.stringify(saved);
    if (text === null) return true;
    if (saved !== null && (what === 'layout' ? officeSavedLayoutProblem(saved) : officeSavedArtProblem(saved)) !== null) return false;
    const list = this.disk.others[what];
    if (list[list.length - 1] !== text) list.push(text);
    if (list.length > 3) list.shift();
    this.kept.push({ what, text });
    return true;
  }

  async open(options: OpenOptions = {}): Promise<App> {
    if (this.app?.dead) this.kill();
    this.app?.close();
    const app = new App(this, options);
    this.opened.push(app);
    this.app = app;
    await app.open();
    await this.world.settle();
    return app;
  }
  /** The power goes: whatever was on its way to the disk or the server stops where it is. */
  kill(): void { for (const app of this.opened) app.dead = true; this.opened = []; this.app = null; this.lines = new Map(); }
}

export interface OpenOptions { canSave?: boolean; copy?: OfficeSceneCopy | null; start?: boolean }

/** The office opened on one PC: the real files, the real stores, and the sync between them. */
export class App {
  dead = false;
  deco!: OfficeDecoStore;
  art!: OfficeArtStore;
  desk!: OfficeDeskStore;
  sync!: OfficeSceneSync;
  decorating = false;
  note = '';
  readonly pc: Pc;
  private readonly options: OpenOptions;
  private writes: Promise<void> = Promise.resolve();
  /** What a guest was given before there were stores. */
  private given: { layout: OfficeLayout; arts: readonly OfficeSavedArtPiece[] } | null = null;
  private givenDesk: OfficePersonDesk | null = null;

  constructor(pc: Pc, options: OpenOptions) { this.pc = pc; this.options = options; }

  private get fileBridge() {
    const { pc } = this, get = (what: 'layout' | 'art') => async () => {
      pc.read.push(what);
      if (pc.unreadable.includes(what)) throw new Error('EBUSY');
      const text = pc.disk[what];
      return text === null ? null : JSON.parse(text) as never;
    };
    return {
      officeLayoutGet: get('layout'), officeArtGet: get('art'),
      officeLayoutPut: (saved: OfficeSavedLayout) => pc.write(this, 'layout', saved), officeArtPut: (saved: OfficeSavedArt) => pc.write(this, 'art', saved),
    };
  }

  private bridge(): OfficeSceneBridge {
    const { pc } = this, canSave = this.options.canSave !== false;
    return {
      sync: async (have) => {
        const raw = await pc.wire(this, 'sync', have);
        if (!raw.ok) return raw;
        const read = readOfficeSync(raw.value);
        assert.ok(read, 'the app can read the answer');
        const { room: _room, ...access } = read.access;
        return { ok: true, value: { ...read, access: { ...access, canSave } } };
      },
      saveScene: async (save) => {
        // what main sends (electron/officeServerStore.ts): a standing drawing always carries side and back, null when there is none
        const raw = await pc.wire(this, 'scene_save', { ...save, arts: save.arts.map((art) => officeArtOut(art) ?? art) });
        if (!raw.ok) return raw;
        const saved = readOfficeSceneSaved(raw.value);
        assert.ok(saved);
        return { ok: true, value: saved };
      },
      saveMe: async (part, value) => await pc.wire(this, 'me_save', part, value) as OfficeAnswer<{ version: number }>,
      readFile: async () => {
        if (this.dead) return NEVER;
        if (pc.failSync === 'read') throw new Error('EBUSY');
        return pc.disk.sync === null ? null : JSON.parse(pc.disk.sync) as OfficeSyncFile;
      },
      writeFile: (file) => pc.write(this, 'sync', file),
      keepOther: async (what, saved) => (this.dead ? NEVER : pc.keep(what, saved)),
      localSavedAt: async () => (pc.disk.layout === null ? null : new Date(pc.disk.layoutAt).toISOString()),
    };
  }

  private host(): OfficeSceneHost {
    const { pc } = this, owner = pc.isOwner, files = this.fileBridge;
    const inLine = (run: () => Promise<void>): Promise<void> => { const turn = this.writes.then(run); this.writes = turn.catch(() => undefined); return turn; };
    return {
      scene: () => ({ layout: this.layout(), arts: officeArtLibraryToSaved(this.art.library()).arts }),
      me: () => {
        const saved = officeArtLibraryToSaved(this.art.library()), desk = this.desk?.getState() ?? this.givenDesk ?? { items: [] };
        return { desk: { items: desk.items, ...(desk.look ? { look: { ...desk.look } } : {}), ...(saved.deskArts ? { arts: saved.deskArts } : {}) }, avatar: saved.avatar };
      },
      // the drawings file, then the layout file, then the screen
      applyScene: (layout, arts) => inLine(async () => {
        if (!owner) { if (this.deco) { this.art.receive({ arts }); this.deco.replace({ layout, mySeat: null }); } else this.given = { layout, arts }; return; }
        if (this.art.writable && this.canWrite) {
          await files.officeArtPut({ ...officeArtLibraryToSaved(this.art.library()), arts: [...arts] });
          await saveOfficeDeco(files, { layout, mySeat: null }, this.desk.getState());
        }
        this.art.receive({ arts }); this.deco.replace({ layout, mySeat: null });
        const hand = pc.quickHand;
        pc.quickHand = null; hand?.();
      }),
      applyMe: (part, value) => inLine(async () => {
        const next = officeArtLibraryToSaved(this.art.library());
        if (part === 'avatar') next.avatar = value as OfficeSavedAvatar | null;
        else { delete next.deskArts; if ((value as OfficePersonDesk | null)?.arts) next.deskArts = (value as OfficePersonDesk).arts; }
        if (this.art.writable && this.canWrite) await files.officeArtPut({ ...next, arts: owner ? next.arts : [] });
        if (part === 'avatar') { this.art.receive({ avatar: value as OfficeSavedAvatar | null }); return; }
        const desk = value as OfficePersonDesk | null, mine: OfficeMyDesk = { items: desk?.items ?? [], ...(desk?.look ? { look: desk.look } : {}) };
        if (owner && this.canWrite) await saveOfficeDeco(files, this.deco.getState().deco, mine);
        this.art.receive({ deskArts: desk?.arts ?? [] });
        if (this.desk) this.desk.receive(mine); else this.givenDesk = mine;
      }),
      editing: () => this.decorating,
    };
  }

  private canWrite = true;

  async open(): Promise<void> {
    const { pc, options } = this, files = this.fileBridge, owner = pc.isOwner;
    const told = () => { this.sync.sceneChanged(); this.sync.deskChanged(); this.sync.avatarChanged(); };
    const save = (run: () => Promise<void>) => { this.writes = this.writes.then(run).then(told, () => undefined); };
    const artLoaded = await loadOfficeArt(files);
    const onArt = () => { if (artLoaded.writable) save(() => (owner ? saveOfficeArt(files, this.art.library()) : files.officeArtPut({ ...officeArtLibraryToSaved(this.art.library()), arts: [] }))); else told(); };
    const common = { bridge: this.bridge(), me: pc.me, owner, canSave: options.canSave !== false, clock: pc.world.clock, copy: options.copy ?? null, newId: () => randomUUID(), lines: pc.lines };
    this.art = new OfficeArtStore({ initial: artLoaded.library, writable: artLoaded.writable, onCommit: onArt });
    if (owner) {
      const loaded = officeDecoWithArt(await loadOfficeDeco(files), artLoaded);
      this.canWrite = loaded.writable;
      const write = () => { if (loaded.writable) save(() => saveOfficeDeco(files, this.deco.getState().deco, this.desk.getState())); else told(); };
      this.deco = new OfficeDecoStore({ initial: loaded.deco, canEdit: true, me: pc.me, onCommit: write });
      this.desk = new OfficeDeskStore({ initial: loaded.myDesk ?? null, onCommit: write });
      this.sync = new OfficeSceneSync({ ...common, host: this.host(), opened: { stored: loaded.stored, writable: loaded.writable, known: artLoaded.known } });
      if (options.start !== false) void this.sync.start();
      return;
    }
    this.sync = new OfficeSceneSync({ ...common, host: this.host(), opened: { stored: false, writable: true, known: artLoaded.known } });
    if (options.copy?.scene) { this.given = options.copy.scene; this.givenDesk = options.copy.desk; }
    await this.sync.start();
    this.enter();
  }
  /** A guest's stores are made of what came. */
  enter(): void {
    if (this.deco || !this.given) return;
    this.art.receive({ arts: this.given.arts });
    this.deco = new OfficeDecoStore({ initial: { layout: this.given.layout, mySeat: null }, canEdit: false, me: this.pc.me });
    this.desk = new OfficeDeskStore({ initial: this.givenDesk as OfficeMyDesk | null, onCommit: () => { this.sync.deskChanged(); } });
  }

  close(): void { if (this.dead) return; this.sync.dispose(); if (this.pc.app === this) this.pc.app = null; }

  layout(): OfficeLayout { return this.deco.getState().deco.layout; }
  label(): string { return labelOf(this.layout()); }
  state() { return this.sync.getState(); }

  /** One edit of the layout, with content nobody else has. */
  async edit(label: string): Promise<void> {
    this.deco.setOn(true);
    assert.equal(this.deco.setSeatName(LABEL_CHAIR, label), true, `the edit ${label} changed something`);
    if (!this.decorating) this.deco.setOn(false);
    await this.pc.world.settle();
  }
  async undo(): Promise<void> {
    this.deco.setOn(true); this.deco.undo();
    if (!this.decorating) this.deco.setOn(false);
    await this.pc.world.settle();
  }
  /** Draw a floor tile and lay it in the first room. */
  async tile(shade: number): Promise<string> {
    const piece = this.art.createArt('floor', 1, 1);
    assert.ok(piece);
    piece.pixels.data.fill(shade);
    this.art.touchArt(piece.id, true);
    this.deco.setOn(true); this.deco.setRoomPattern(0, { kind: 'art', art: piece.id });
    if (!this.decorating) this.deco.setOn(false);
    await this.pc.world.settle();
    return piece.id;
  }
  async decorate(on: boolean): Promise<void> {
    this.decorating = on; this.deco.setOn(on);
    if (!on) this.sync.editingEnded();
    await this.pc.world.settle();
  }
}

// ─── layouts ───

export const LABEL_CHAIR = 'p-2';
export const labelOf = (layout: unknown): string => (layout as OfficeLayout).props.find((prop) => prop.id === LABEL_CHAIR)?.seat?.name ?? '';

/**
 * The shape of a layout decorated before seats had owners: rows of desks, 21 chairs, not one owner written, and my seat kept beside the
 * layout ('p-34'). No names, nothing of anybody's real office.
 */
export function decoratedOffice(label = ''): OfficeSavedLayout {
  const props: OfficeProp[] = [];
  let number = 1;
  for (let row = 0; row < 3; row++) for (let col = 0; col < 7; col++) {
    const x = 1 + col * 3, z = 1 + row * 4;
    props.push({ id: `p-${number++}`, kind: 'desk', x, z, rot: 0 });
    props.push({ id: `p-${number++}`, kind: 'chair', x: x + 0.5, z: z + 1, rot: 0 });
  }
  if (label) props.find((prop) => prop.id === LABEL_CHAIR)!.seat = { name: label };
  return {
    version: 1,
    layout: {
      ...DEFAULT_OFFICE_LAYOUT, props, wallItems: [],
      rooms: [
        { id: 'room-1', name: '사무실', rects: [{ x: 0, z: 0, w: 24, d: 14 }], floor: '#8a6f5a', wall: '#cfc8ba', pattern: { kind: 'carpet' } },
        { id: 'room-7', name: '테라스', rects: [{ x: 24, z: 0, w: 6, d: 10 }], floor: '#b08b63', wall: '#ece7dc', kind: 'terrace', pattern: { kind: 'deck' } },
      ],
    },
    mySeat: 'p-34',
    myDesk: { items: [{ kind: 'mug', x: 8, z: 3 }, { kind: 'laptop', x: -10, z: 4 }], look: { screens: 2 } },
  };
}

// ─── random days ───

function diceOf(seed: number) {
  let state = seed * 2_654_435_761 >>> 0;
  const random = (): number => { state = state + 0x6d2b79f5 >>> 0; let t = Math.imul(state ^ state >>> 15, 1 | state); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4_294_967_296; };
  return { random, pick: <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] };
}

/** What lies on my desk and the first dot of my character, as one line of text. */
const mineOf = (desk: unknown, shade: number): string => `${((desk as OfficePersonDesk | null)?.items ?? []).map(({ kind, x, z }) => `${kind} ${x},${z}`).join()} / ${shade}`;

/**
 * The owner and a guest, one PC each, change their own desks and characters while the saves are lost, late, slow or held, and leave the office and
 * come back in between (the app stays on). Nobody else changes them: whatever the hand did last must be there in the end — on the screen, in the
 * files of the owner and on the server.
 */
export async function randomDesks(seed: number, steps: number): Promise<{ hands: number; visits: number; faults: number }> {
  const { random, pick } = diceOf(seed), world = new World('owner-1'), owner = new Pc(world), guest = new Pc(world, 'guest-1'), all = [owner, guest];
  const counts = { hands: 0, visits: 0, faults: 0 }, log: string[] = [], last = new Map<Pc, string>();
  owner.disk.layout = JSON.stringify({ ...decoratedOffice('start'), myDesk: { items: [{ kind: 'mug', x: 0, z: 0 }] } });
  (await owner.open()).sync.upload();
  await world.settle();
  world.fake.viewers.add(guest.me);
  (await guest.open()).desk.add('mug', 1);
  await world.settle();
  world.server.onSignal = () => { for (const pc of all) if (pc.app && !pc.offline && random() < 0.7) pc.app.sync.signal(); };
  const shown = (app: App): string => mineOf(app.desk.getState(), app.art.getState().avatar.D.data[0]);
  for (const pc of all) last.set(pc, shown(pc.app!));
  for (let step = 1; step <= steps; step++) {
    const pc = pick(all), app = pc.app!, dice = random();
    if (dice < 0.35) {
      counts.hands++;
      if (random() < 0.7) app.desk.move(0, step % 17 - 8, step % 5, 1); else { app.art.getState().avatar.D.data[0] = step; app.art.touchAvatar(true); }
      last.set(pc, shown(app)); log.push(`${pc.me}: ${last.get(pc)}`);
      await world.settle();
    } else if (dice < 0.55) { const ms = pick([300, 2_000, 5_000]); log.push(`${ms}ms pass`); await world.pass(ms); } else if (dice < 0.72) {
      const fault = pick(['lose', 'drop', 'late', 'hold', 'stall'] as const), what = pick(['me_save', 'me_save', 'me_save', 'sync'] as const);
      counts.faults++; log.push(`${pc.me}: the next ${what} will ${fault}`); pc.next(what, what === 'sync' && fault !== 'stall' ? 'drop' : fault);
    } else if (dice < 0.78) { log.push('what was late lands'); await world.land(); } else if (dice < 0.84) { log.push(`${pc.me}: held answers come`); await pc.release(0, 1); } else if (dice < 0.97) {
      counts.visits++; log.push(`${pc.me} leaves and comes back`);
      app.close();
      // (a guest whose first read is held back waits outside: let it in)
      const back = pc.open({ copy: app.sync.copy() });
      for (let n = 0; n < 20; n++) await new Promise((resolve) => setImmediate(resolve));
      if (!pc.isOwner) await pc.release();
      await back;
    } else { pc.offline = !pc.offline; log.push(`${pc.me} ${pc.offline ? 'offline' : 'online'}`); if (!pc.offline) app.sync.signal(); }
  }
  for (const pc of all) { pc.offline = false; pc.heal(); await pc.release(); }
  await world.land();
  for (let round = 0; round < 3; round++) { for (const pc of all) pc.app!.sync.retry(); await world.pass(60_000); }
  for (const pc of all) {
    const { desk, avatar } = world.fake.people.get(pc.me)!, first = (text: unknown): number => Buffer.from(String(text), 'base64')[0];
    const drawn = avatar ? first((avatar as OfficeSavedAvatar).D) : pc.app!.art.getState().avatar.D.data[0], where = `seed ${seed}, ${pc.me}\n${log.join('\n')}`;
    assert.equal(shown(pc.app!), last.get(pc), `on the screen: ${where}`);
    assert.equal(mineOf(desk, drawn), last.get(pc), `on the server: ${where}`);
    if (pc.isOwner) assert.equal(mineOf((JSON.parse(pc.disk.layout!) as OfficeSavedLayout).myDesk, pc.disk.art && (JSON.parse(pc.disk.art) as OfficeSavedArt).avatar ? first((JSON.parse(pc.disk.art) as OfficeSavedArt).avatar!.D) : drawn), last.get(pc), `in the files: ${where}`);
  }
  const calls = all.map((pc) => pc.calls.length);
  await world.pass(3_600_000);
  assert.deepEqual(all.map((pc) => pc.calls.length), calls, `quiet in the end, seed ${seed}`);
  return counts;
}

/**
 * Two PCs of the owner and one guest do anything in any order: edit, draw, undo, wait, lose an answer, send a save late, hear a signal, close,
 * lose power between two files, open the file with an older version, go offline, answer the question or put it off.
 *
 * Every edit has content of its own and remembers what it was made on. After every step each piece of work nobody built upon — and nobody
 * undid — must still be somewhere: on the server, in a layout file, or among the copies put aside; so must every drawing. In the end, with everything working again
 * and the questions answered, all of them see the same office and nothing is sent any more.
 */
export async function randomDays(seed: number, steps: number, server?: (clock: WorldClock) => OfficeServer, has?: (world: World) => Promise<{ label: string; drawings: string[] }>) {
  const { random, pick } = diceOf(seed);
  const world = new World('owner-1', server), pcs = [new Pc(world), new Pc(world)], counts = { edits: 0, asks: 0, kept: 0, taken: 0, lost: 0, steps: 0 };
  const there = has ?? (async () => ({ label: labelOf(world.fake.row?.layout ?? { props: [] }), drawings: [...world.fake.arts.values()].map(({ data }) => data) }));
  const madeOn = new Map<string, string>(), undone = new Set<string>(), chosen = new Set<string>(), drawn = new Map<string, string>(), log: string[] = [];
  // some days both PCs are busy, some days one of them mostly looks on
  const main = 0.5 + random() * 0.45;
  let number = 0;
  // the owner answers the question. What he picks he wants, also when it holds an edit that was undone on the other PC
  const answer = async (app: App, which: 'here' | 'there' | 'later'): Promise<void> => {
    counts.asks++;
    if (which !== 'later') chosen.add(which === 'here' ? app.label() : (await there(world)).label);
    app.sync.choose(which);
    await world.settle();
  };
  pcs[0].disk.layout = JSON.stringify(decoratedOffice('start'));
  madeOn.set('start', '');
  (await pcs[0].open()).sync.upload();
  await world.settle();
  await pcs[1].open();
  const guest = new Pc(world, 'guest-1');
  if (!server) world.fake.viewers.add('guest-1');
  await guest.open();
  const all = [...pcs, guest];
  const listen = () => { for (const pc of all) if (pc.app && !pc.app.dead && !pc.offline && random() < 0.7) pc.app.sync.signal(); };
  world.server.onSignal = listen;

  const nothingLost = async (): Promise<void> => {
    const server = await there(world), built = new Set([...madeOn].filter(([label]) => !undone.has(label)).map(([, on]) => on)), held = new Set([server.label]), pictures = new Set(server.drawings);
    const look = (text: string | null) => { for (const { data } of text ? (JSON.parse(text) as OfficeSavedArt).arts : []) pictures.add(data); };
    for (const pc of pcs) {
      if (pc.disk.layout) held.add(labelOf((JSON.parse(pc.disk.layout) as OfficeSavedLayout).layout));
      look(pc.disk.art);
      for (const { what, text } of pc.kept) if (what === 'art') look(text); else held.add(labelOf((JSON.parse(text) as OfficeSavedLayout).layout));
    }
    for (const [data, name] of drawn) assert.ok(pictures.has(data), `seed ${seed}: the drawing ${name} is gone\n${log.join('\n')}`);
    for (const label of madeOn.keys()) assert.ok(undone.has(label) || built.has(label) || held.has(label), `seed ${seed}: ${label} is gone\n${log.join('\n')}`);
  };

  for (let step = 0; step < steps; step++) {
    counts.steps++;
    const pc = random() < main ? pcs[0] : pcs[1], which = `PC ${pcs.indexOf(pc) + 1}`;
    if (!pc.app || pc.app.dead) { log.push(`${which} opens`); await pc.open(); }
    const app = pc.app!, dice = random(), before = pcs.map((one) => (one.app && !one.app.dead ? one.app.label() : null));
    let hands = 0;
    if (app.dead) continue;
    if (dice < 0.22) {
      const label = `s${++number}`;
      madeOn.set(label, app.label()); counts.edits++; hands = 1;
      log.push(`${which} edits ${app.label()} -> ${label}`);
      await app.edit(label);
    } else if (dice < 0.26) {
      const label = `s${++number}`, on = app.label(), id = await app.tile(10 + drawn.size);
      const { data } = officeArtLibraryToSaved(app.art.library()).arts.find((piece) => piece.id === id)!;
      drawn.set(data, `${id} (${which}, step ${step})`); hands = 1;
      log.push(`${which} draws ${id}, lays it and edits ${on} -> ${label}`);
      // it died with the drawing but without the new label: what is called by the old one now has work of its own in it
      if (app.dead) { undone.delete(on); continue; }
      madeOn.set(label, on); counts.edits++;
      await app.edit(label);
    } else if (dice < 0.31) {
      const label = app.label();
      await app.undo();
      if (app.label() !== label) { hands = 1; undone.add(label); log.push(`${which} undoes ${label} -> ${app.label()}`); }
    } else if (dice < 0.54) {
      const ms = pick([500, 3_000, 11_000, 40_000]);
      log.push(`${ms}ms pass`);
      await world.pass(ms);
    } else if (dice < 0.64) {
      const fault = pick(['lose', 'drop', 'late', 'hold', 'stall'] as const), what = pick(['scene_save', 'scene_save', 'sync'] as const);
      if (what === 'scene_save' || fault === 'drop') { counts.lost++; log.push(`${which}: the next ${what} will ${fault}`); pc.next(what, fault); }
    } else if (dice < 0.68) { log.push('what was late lands'); await world.land(); } else if (dice < 0.72) { log.push(`${which}: held answers come`); await pc.release(); } else if (dice < 0.76) {
      log.push(`${which} closes and opens`); await pc.open();
    } else if (dice < 0.8) { log.push(`${which} loses power`); pc.kill(); await pc.release(); await pc.open(); } else if (dice < 0.83) {
      const file = pick(['art', 'layout', 'sync'] as const);
      log.push(`${which} will lose power after writing ${file}`); pc.dieAfter = file;
    } else if (dice < 0.86) {
      app.close();
      await world.settle();
      const saved = JSON.parse(pc.disk.layout!) as OfficeSavedLayout, label = `s${++number}`;
      madeOn.set(label, labelOf(saved.layout)); counts.edits++; hands = 1;
      log.push(`${which}: an older version edits ${labelOf(saved.layout)} -> ${label}`);
      saved.layout.props.find((prop) => prop.id === LABEL_CHAIR)!.seat = { name: label };
      pc.disk.layout = JSON.stringify(saved);
      await pc.open();
    } else if (dice < 0.9) { pc.offline = !pc.offline; log.push(`${which} ${pc.offline ? 'offline' : 'online'}`); if (!pc.offline) app.sync.signal(); } else if (dice < 0.94) {
      log.push(`${which} ${app.decorating ? 'ends' : 'starts'} decorating`); await app.decorate(!app.decorating);
    } else if (dice < 0.96) { pc.failKeep = pc.failKeep ? null : pick(['layout', 'art'] as const); log.push(`${which}: putting aside ${pc.failKeep ? 'fails' : 'works'}`); } else { log.push(`${which}: again`); app.sync.retry(); await world.settle(); }
    if (pc.app && !pc.app.dead && pc.app.state().ask && random() < 0.5) {
      const choice = pick(['here', 'there', 'later'] as const);
      log.push(`${which} answers ${choice}`);
      await answer(pc.app, choice);
    }
    // offices that changed without anybody's hand on them
    counts.taken += Math.max(0, pcs.filter((one, n) => before[n] !== null && one.app && !one.app.dead && one.app.label() !== before[n]).length - hands);
    await nothingLost();
  }

  log.push('everything works again');
  for (const pc of all) { pc.offline = false; pc.failKeep = null; pc.dieAfter = null; pc.heal(); await pc.release(); if (!pc.app || pc.app.dead) await pc.open(); if (pc.app!.decorating) await pc.app!.decorate(false); }
  await world.land();
  for (let round = 0; round < 6; round++) for (const pc of all) {
    pc.app!.sync.retry();
    await world.pass(60_000);
    if (pc.app!.state().ask) await answer(pc.app!, round % 2 ? 'there' : 'here');
    for (const one of all) one.app!.sync.signal();
    await world.pass(60_000);
    await nothingLost();
  }
  const { label } = await there(world), where = `seed ${seed}\n${log.join('\n')}`, saves = pcs.map((pc) => pc.count('scene_save'));
  assert.ok(!undone.has(label) || chosen.has(label), `${label} was undone and came back by itself, ${where}`);
  for (const pc of all) {
    assert.deepEqual([pc.app!.label(), pc.app!.state().ask, pc.app!.state().phase], [label, null, 'ready'], where);
    if (pc.isOwner) { assert.equal(labelOf((JSON.parse(pc.disk.layout!) as OfficeSavedLayout).layout), label, where); assert.equal(pc.app!.state().save, 'saved', where); }
    pc.app!.sync.signal();
  }
  await world.pass(60_000);
  assert.deepEqual(pcs.map((pc) => pc.count('scene_save')), saves, `still sending, ${where}`);
  assert.deepEqual([guest.disk.layout, guest.kept, guest.read.includes('layout')], [null, [], false], where);
  counts.kept = pcs[0].kept.length + pcs[1].kept.length;
  return counts;
}
