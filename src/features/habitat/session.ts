import type { Action, Frame, Kind, Model, StageFactory } from './types';
import { TankCamera } from './aquarium/camera';
import { fresh, restore, SharedWorld, step, type Repository, type World } from './world';
import { practiceKey } from './repository';

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
export class Session<S> {
  private readonly model: Model<S>;
  private readonly key: string;
  private readonly refresh: () => void;
  private local?: World<S>;
  private undoStack: World<S>[] = [];
  private savedTick = -1;
  private lastSave: string | null = null;
  private ownsSlot = false;
  temporary = false;
  private lastInput = '';
  private groupTime = -Infinity;
  private until = 0;
  private lastFrame = 0;
  private lastUI = 0;
  private shown = '';
  private remainder = 0;
  private message = '';
  readonly team?: SharedWorld<S>;
  readonly kind: Kind;
  readonly view: Frame;
  private stage?: ReturnType<StageFactory<S>>;
  warning = '';
  broken = false;

  constructor(model: Model<S>, kind: Kind, userId: string, repo: Repository | undefined, refresh: () => void, officePreview = false) {
    this.model = model;
    this.kind = kind;
    this.refresh = refresh;
    this.key = practiceKey(kind, userId, officePreview);
    if (repo) this.team = new SharedWorld(model, kind, repo, refresh);
    else {
      try {
        const data = localStorage.getItem(this.key);
        this.lastSave = data;
        if (data) this.local = restore(model, kind, JSON.parse(data));
      } catch {
        this.broken = true;
        this.warning = '저장본을 열 수 없어요. 새 연습장을 선택하면 기존 저장본을 교체해요.';
      }
      this.local ??= fresh(model, kind, newSeed());
    }
    this.view = { speed: 1, tool:'', time:0, pixel:2, now:0, tankCamera:new TankCamera() };
  }

  get world() { return this.team?.world ?? this.local; }
  get feedback() { return performance.now() < this.until ? this.message : ''; }
  get canUndo() { return this.undoStack.length > 0; }
  get status() { return this.world ? this.model.status(this.world.state) : ''; }
  get tools() { return this.world ? this.model.tools(this.world.state) : []; }
  get stats() { return this.world ? this.model.stats(this.world.state) : []; }

  tell = (message: string) => {
    this.message = message;
    this.until = performance.now() + 3000;
    this.refresh();
  };

  private checkpoint(before = this.local && structuredClone(this.local)) {
    if (!before) return;
    if (this.undoStack.length >= 24) this.undoStack.shift();
    this.undoStack.push(before);
    this.lastInput = '';
  }

  undo() {
    const old = this.undoStack.pop();
    if (!old) return;
    this.local = old;
    this.remainder = 0;
    this.stage?.resetView?.();
    this.lastInput = '';
    this.savedTick = -1;
    this.tell('직전 동작 전으로 돌아갔어요.');
  }

  start(preset: string) {
    if (this.team) return;
    this.checkpoint();
    this.local = fresh(this.model, this.kind, newSeed(), preset);
    this.broken = false;
    this.warning = '';
    this.view.speed = 1;
    this.view.tool = this.tools[0].id;
    this.remainder = 0;
    this.stage?.resetView?.();
    this.savedTick = -1;
    this.store();
    this.tell(this.model.presets.find(p => p.id === preset)?.hint ?? '');
  }

  private store = () => {
    if (!this.local || !this.ownsSlot || this.temporary || this.broken || this.savedTick === this.local.tick) return;
    try {
      if (localStorage.getItem(this.key) !== this.lastSave) {
        this.temporary = true;
        this.refresh();
        return;
      }
      const data = JSON.stringify(this.local);
      localStorage.setItem(this.key, data);
      this.lastSave = data;
      this.savedTick = this.local.tick;
      this.warning = '';
    } catch {
      this.warning = '이 기기에 저장하지 못했어요. 창을 닫으면 새 동작이 사라져요.';
    }
  };

  act = (action: Action) => {
    const world = this.world;
    if (!world) return;
    if (action.tool === 'inspect') {
      this.tell(this.model.act(world.state, action));
      return;
    }
    if (this.team) {
      this.tell(this.team.change(action));
    } else {
      const now = performance.now();
      const checkpoint = this.lastInput !== action.tool || now - this.groupTime > 420
        || ['rename','adopt','paint','release'].includes(action.tool)
        || this.tools.some(tool => tool.id === action.tool && tool.immediate);
      const before = checkpoint && this.local ? structuredClone(this.local) : null;
      const message = this.model.act(world.state, action);
      if (before) {
        if (JSON.stringify(before.state) === JSON.stringify(world.state)) {
          this.tell(message);
          return;
        }
        this.checkpoint(before);
      }
      this.lastInput = action.tool;
      this.groupTime = now;
      this.savedTick = -1;
      this.tell(message);
    }
  };

  select(tool: string) {
    this.view.tool = tool;
    this.until = 0;
    this.refresh();
  }

  skip() {
    if (!this.local) return;
    this.checkpoint();
    step(this.model, this.local, 300);
    this.tell('30초가 지났어요. ' + this.status);
  }

  /** 화면의 글과 단추에 드러나는 값만 모은 글. 0.2초마다 견주어 달라졌을 때만 화면을 다시 그린다(물고기 정보는 1초에 한 번). */
  private signature() {
    const v = this.view, lens = v.tankCamera, team = this.team, cell = v.floorCell;
    return [
      this.world && Math.floor(this.world.tick / 10), this.status, this.feedback, this.warning, this.temporary, this.undoStack.length,
      ...this.stats.map(s => s.value), ...this.tools.map(t => `${t.active}${t.disabled}`),
      v.tool, v.speed, v.pixel, v.floorRow, v.floorLevel, cell && `${cell.row}/${cell.col}`,
      lens && [Math.round(lens.zoom * 100), lens.follow, lens.cinema, lens.labels].join(),
      v.greetings?.map(g => `${g.id}${g.greeting}`).join(),
      team && [team.notice, team.error, team.dirty, team.resting, team.record?.revision, team.addingFish, team.confirmedSerial].join('|'),
    ].join('\n');
  }

  private render(now: number) {
    const world = this.world;
    if (!world) return;
    this.view.tool ||= this.tools[0].id;
    this.view.now = now / 1000;
    this.view.resting = this.team?.resting;
    if (this.team?.addingFish && this.view.tankCamera?.follow) this.view.tankCamera.reset();
    this.view.time = world.tick / 10 + (this.team ? this.team.renderFraction : this.remainder / 1000);
    this.stage?.draw(world.state, this.view);
  }

  private advance(ms: number) {
    if (!this.local || !Number.isFinite(ms) || ms < 0) return;
    this.remainder += ms;
    const ticks = Math.min(6000, Math.floor(this.remainder / 100));
    this.remainder %= 100;
    step(this.model, this.local, ticks);
  }

  attach(canvas: HTMLCanvasElement, factory: StageFactory<S>, failed: (reason: string) => void, test: boolean) {
    let running = true;
    let handle = 0;
    const frame = (now: number) => {
      try {
        if (!document.hidden && this.world) {
          if (this.team) this.team.advance();
          else if (this.lastFrame) this.advance(Math.min(500, now - this.lastFrame) * this.view.speed);
          this.render(now);
          if (now - this.lastUI > 200) {
            this.lastUI = now;
            const shown = this.signature();
            if (shown !== this.shown) { this.shown = shown; this.refresh(); }
          }
        }
        this.lastFrame = now;
        handle = requestAnimationFrame(frame);
      } catch (error) { failed('그림을 표시할 수 없어요. ' + String(error)); }
    };
    const hidden = () => {
      this.lastFrame = 0;
      if (document.hidden) { this.store(); void this.team?.flush(); }
      else if (this.team && !this.team.dirty) void this.team.retry();
    };
    const lost = (event: Event) => {
      event.preventDefault();
      if (running) {
        cancelAnimationFrame(handle);
        failed('그래픽 연결이 끊어졌어요. 화면을 다시 열어 주세요.');
      }
    };
    this.stage = factory(canvas, this.act, this.tell);
    let unlock: (() => void) | undefined;
    if (this.local) {
      // Only the first practice tab auto-saves. Other tabs can still try tools or join the team.
      if (navigator.locks) {
        // StrictMode may mount and dispose a preview in one turn. That discarded
        // instance must not take the real board's non-blocking writer lock.
        queueMicrotask(() => {
          if (!running) return;
          void navigator.locks.request(this.key, { ifAvailable: true }, lock => {
            if (!running) return;
            if (!lock) { this.temporary = true; this.refresh(); return; }
            this.ownsSlot = true;
            this.store();
            return new Promise<void>(resolve => { unlock = resolve; });
          }).catch(() => { if (running) { this.temporary = true; this.refresh(); } });
        });
      } else this.ownsSlot = true;
    }
    void this.team?.open();
    const flush = () => {
      this.store();
      return this.team?.flushNow();
    };
    const offQuit = window.electronAPI?.onBeforeQuitFlush?.(flush);
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', flush);
    canvas.addEventListener('webglcontextlost', lost);
    const saving = this.local ? setInterval(this.store, 2000) : undefined;
    const api = window as Window & { render_game_to_text?: () => string; advanceTime?: (ms:number) => void };
    if (test) {
      api.render_game_to_text = () => JSON.stringify({
        mode: this.kind, team: !!this.team, saving: this.team?.dirty, revision: this.team?.record?.revision,
        feedback: this.team?.notice || this.feedback, status: this.status, tick: this.world?.tick, ...this.view,
        scene: this.world && this.model.describe(this.world.state),
      });
      api.advanceTime = ms => {
        this.advance(ms);
        this.lastFrame = 0;
        this.render(performance.now());
        this.refresh();
      };
    }
    handle = requestAnimationFrame(frame);
    return () => {
      running = false;
      cancelAnimationFrame(handle);
      clearInterval(saving);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', flush);
      canvas.removeEventListener('webglcontextlost', lost);
      if (test) { delete api.render_game_to_text; delete api.advanceTime; }
      this.store();
      unlock?.();
      this.team?.stop();
      if (this.team?.dirty && offQuit) void this.team.flushNow().finally(offQuit);
      else offQuit?.();
      this.stage?.dispose();
      this.stage = undefined;
    };
  }
}
