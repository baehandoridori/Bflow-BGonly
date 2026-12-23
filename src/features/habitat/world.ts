import type { HabitatRecord } from '../../shared/habitat.ts';
import type { Action, Kind, Model } from './types.ts';

export type World<S> = { version: 1; kind: Kind; tick: number; state: S };
export interface Repository {
  read(): Promise<HabitatRecord>;
  save(revision: number, snapshot: object): Promise<HabitatRecord>;
  watch(callback: () => void): () => void;
}

export function restore<S>(model: Model<S>, kind: Kind, raw: unknown): World<S> {
  const w = raw as World<S> | null;
  if (!w || w.version !== 1 || w.kind !== kind || !Number.isSafeInteger(w.tick)
      || w.tick < 0 || w.tick > 1e12 || !model.valid(w.state)) {
    throw new Error('저장된 수조를 읽을 수 없어요. 원본을 보호하려고 저장을 멈췄어요.');
  }
  return w;
}

export function fresh<S>(model: Model<S>, kind: Kind, seed: number, preset = model.presets[0].id): World<S> {
  return { version: 1, kind, tick: 0, state: model.create(seed, preset) };
}

export function step<S>(model: Model<S>, world: World<S>, ticks: number) {
  for (let i = 0; i < ticks; i++) {
    model.tick(world.state);
    world.tick++;
  }
}

// Each new intervention wakes a shared habitat. Bounded catch-up also keeps an unattended tank safe.
// All viewers stop at the same tick, including a viewer who arrives long after everyone left.
export const REST_TICKS = 6000;
// 입장 전 가구에도 첫 입장과 같은 물고기를 보여 준다. 실제 첫 저장은 입장할 때만 한다.
export const SHARED_SEED = 81723;

export class SharedWorld<S> {
  world?: World<S>;
  record?: HabitatRecord;
  error = '';
  notice = '';
  private pending: Action[] = [];
  private reading = false;
  private saving = false;
  private stale = false;
  private due = 0;
  private readAfter = 0;
  private anchor = 0;
  private stopped = false;
  private readonly waiters = new Set<() => void>();
  private timer?: ReturnType<typeof setTimeout>;
  private unwatch?: () => void;

  private readonly model: Model<S>;
  private readonly kind: Kind;
  private readonly repo: Repository;
  private readonly refresh: () => void;
  private readonly now: () => number;
  private readonly interval: number;

  constructor(model: Model<S>, kind: Kind, repo: Repository, refresh: () => void,
              now = () => performance.now(), interval = 2600) {
    this.model = model;
    this.kind = kind;
    this.repo = repo;
    this.refresh = refresh;
    this.now = now;
    this.interval = interval;
  }

  get dirty() { return this.pending.length > 0 || this.saving; }
  get addingFish() { return this.pending.some(action => action.tool === 'paint' || action.tool === 'adopt'); }
  get confirmedSerial() {
    const state = (this.record?.snapshot as World<S> | null | undefined)?.state;
    return state && typeof state === 'object' && 'serial' in state && typeof state.serial === 'number' ? state.serial : 0;
  }
  // Only rendering uses the fraction between two authoritative simulation ticks.
  get renderFraction() {
    const elapsed = Math.max(0, this.now()-this.anchor);
    return elapsed >= REST_TICKS*100 ? 0 : (elapsed % 100)/1000;
  }
  get resting() { return this.now() - this.anchor >= REST_TICKS * 100 && !this.dirty; }

  async open() {
    this.unwatch = this.repo.watch(() => {
      if (this.stale || this.stopped) return;
      this.stale = true;
      this.schedule(Math.max(400, this.readAfter - this.now()));
    });
    await this.read();
  }

  private schedule(delay: number) {
    if (this.stopped || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.flush();
    }, delay);
  }

  private adopt(record: HabitatRecord, source: 'remote' | 'saved' | 'rollback' = 'remote') {
    const previousSerial = this.confirmedSerial;
    const loaded = restore(this.model, this.kind, structuredClone(record.snapshot));
    this.record = record;
    this.world = loaded;
    // On rollback record.now is the clock from the last read. Reusing it as
    // today's server time would rewind growth, hunger and the resting timer.
    if (source !== 'rollback') this.anchor = this.now() - Math.max(0, record.now - record.savedAt);
    this.advance();
    // A competing painter may have taken the last slot, or the selected fish may
    // have been released. Keep only edits that still apply to the new snapshot.
    const stableThrough = source === 'saved' ? this.confirmedSerial : previousSerial;
    this.pending = this.pending.filter(change => {
      // A hatchling exists locally before the next save. Another client can
      // independently assign that same ID to an entirely different fish.
      if ((change.tool === 'rename' || change.tool === 'release') && change.id !== undefined && change.id > stableThrough) {
        this.notice = '수조가 바뀌었어요. 물고기를 다시 선택해 주세요.';
        return false;
      }
      const before = JSON.stringify(loaded.state);
      const message = this.model.act(loaded.state, change);
      if (JSON.stringify(loaded.state) !== before) return true;
      this.notice = message || '공동 수조가 바뀌어 이 동작을 적용하지 못했어요.';
      return false;
    });
    this.error = '';
  }

  advance() {
    if (!this.world || !this.record) return;
    const elapsed = Math.max(0, Math.min(REST_TICKS, Math.floor((this.now() - this.anchor) / 100)));
    const target = (this.record.snapshot as World<S>).tick + elapsed;
    step(this.model, this.world, target - this.world.tick);
  }

  private async read() {
    if (this.reading || this.saving || this.stopped) return;
    this.reading = true;
    this.stale = false;
    this.readAfter = this.now() + this.interval;
    try {
      let r = await this.repo.read();
      if (this.stopped) return;
      if (r.revision === 0) {
        // Two first visitors race safely. Both get the actual first save back.
        r = await this.repo.save(0, fresh(this.model, this.kind, SHARED_SEED));
      }
      if (!this.record || r.revision > this.record.revision || (this.error && r.revision === this.record.revision)) this.adopt(r);
      this.error = '';
    } catch (reason) {
      this.error = reason instanceof Error ? reason.message : '공동 공간에 연결하지 못했어요.';
    } finally {
      this.reading = false;
      this.finish();
    }
  }

  change(action: Action) {
    if (!this.world || this.error || this.stopped) return '';
    this.notice = '';
    // New fish get a serial on the winning snapshot. A command against a
    // provisional serial could otherwise rename or release the winner's fish.
    if (this.addingFish && (action.tool === 'rename' || action.tool === 'release')) {
      return '새 식구를 저장 중이에요. 저장 후 다시 시도해 주세요.';
    }
    this.advance();
    // A rejected command must never take effect later on someone else's edited terrain.
    const before = JSON.stringify(this.world.state);
    const result = this.model.act(this.world.state, action);
    if (JSON.stringify(this.world.state) === before) return result;
    this.pending.push({ ...action });
    if (this.pending.length === 1) {
      this.schedule(120);
      this.refresh();
    }
    return result;
  }

  private finish() {
    if (!this.stopped) this.refresh();
    if (!this.dirty && this.waiters.size) {
      for (const done of this.waiters) done();
      this.waiters.clear();
    }
    if (this.pending.length || this.stale) {
      if (this.stopped || this.waiters.size) void this.flush();
      else this.schedule(Math.max(300, (this.pending.length ? this.due : this.readAfter) - this.now()));
    }
  }

  /** The app's quit hook must wait for the in-flight save and edits made while it ran. */
  flushNow(): Promise<void> {
    if (!this.dirty) return Promise.resolve();
    return new Promise<void>(done => {
      this.waiters.add(done);
      void this.flush();
    });
  }

  async flush() {
    if (this.reading || this.saving) return;
    if (!this.pending.length || !this.world || !this.record) {
      if (this.stale && !this.stopped) {
        if (this.now() < this.readAfter) this.schedule(this.readAfter - this.now());
        else await this.read();
      }
      return;
    }
    if (!this.stopped && !this.waiters.size && this.now() < this.due) {
      this.schedule(this.due - this.now());
      return;
    }
    this.saving = true;
    this.due = this.now() + this.interval;
    this.stale = false;
    try {
      // Retry one confirmed conflict. Never resubmit commands from a doubly rejected
      // batch after the user has seen the rollback, even if a slot opens later.
      for (let attempt = 0; attempt < 2; attempt++) {
        const actions = this.pending.length;
        const result = await this.repo.save(this.record.revision, structuredClone(this.world));
        if (!result.conflict || attempt === 1) this.pending.splice(0, actions);
        if (result.conflict && attempt === 1) this.notice = '공동 수조가 계속 바뀌어 저장하지 못했어요. 다시 시도해 주세요.';
        this.adopt(result, result.conflict ? 'remote' : 'saved');
        if (!result.conflict || !this.pending.length) break;
        this.due += this.interval;
      }
      this.readAfter = this.due;
    } catch {
      this.pending = [];
      this.adopt(this.record, 'rollback');
      this.error = '동기화가 끊겨 마지막 저장 상태로 돌아갔어요. 다시 연결해 주세요.';
    } finally {
      this.saving = false;
      this.finish();
    }
  }

  retry() { return this.read(); }
  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.unwatch?.();
    void this.flush();
  }
}
