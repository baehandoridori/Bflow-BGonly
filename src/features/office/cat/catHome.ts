/**
 * 고양이가 무대 밖에서 기대는 것 — 서버의 기억, 서버에 맞춘 시계, 이 PC 의 기억, 이름표와 말풍선의 자리. 계정마다 하나다(cat/useOfficeCat.tsx 가 세운다).
 *
 * 서버를 읽는 때는 무대가 설 때 · 수첩을 열 때 · 끊겼던 통로가 다시 이어졌을 때뿐이고, 적는 것은 1분에 한 번으로 모은다(되풀이해 묻는 시계는 없다).
 * 부르지 못해도 고양이는 이 PC 의 시계로 그대로 산다: 하루의 일은 시각만으로 정해지고, 기억만 쉰다.
 */
import { OFFICE_CAT_TUNE } from '../../../shared/officeCat.ts';
import type { OfficeCatDone, OfficeCatMe, OfficeCatMessRow, OfficeCatRead, OfficeCatTune } from '../../../shared/officeCat.ts';
import type { OfficeAnswer } from '../../../shared/officeTogether.ts';
import { CAT_SAVE, CatBond } from './catBond.ts';
import type { OfficeCatHome, OfficeCatState } from './render/OfficeCat.ts';

type Spot = { x: number; y: number };

/** 메인으로 가는 길 넷(window.electronAPI 의 officeCat…). */
export interface CatHomeBridge {
  read(): Promise<OfficeAnswer<OfficeCatRead>>;
  add(done: OfficeCatDone): Promise<OfficeAnswer<OfficeCatMe>>;
  mess(rows: OfficeCatMessRow[], index: number | null, count: number | null): Promise<OfficeAnswer<{ ok: boolean; n: number }>>;
  tune(tune: OfficeCatTune): Promise<OfficeAnswer<{ ok: true; tune: OfficeCatTune }>>;
}
/** 무대(render/OfficeStage.ts)에서 쓰는 것. */
export interface CatHomeStage { setCat(state: OfficeCatState): void; tuneCat(tune: OfficeCatTune): void }

/** 이만큼(ms) 안에 읽은 것이면 다시 읽지 않는다: 무대가 서고 곧이어 통로가 이어질 때 한 번이면 된다. */
const FRESH = 15_000;

export class CatHome implements OfficeCatHome {
  /** 나와의 사이(수첩이 이것을 읽는다). */
  readonly memory: CatBond;
  /** 이름표의 자리와 말풍선. 자리는 브라우저 좌표이고 머리 위의 점이다. */
  label: Spot | null = null;
  words: { text: string; at: Spot | null } | null = null;
  /** 위의 둘이 달라질 때마다 부른다. */
  onMark: (() => void) | null = null;
  private readonly me: string;
  private readonly bridge: CatHomeBridge | null;
  private readonly shelf: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** 이번 접속에 적은 것. 저장소에 적지 못하는 PC 에서도 하루에 한 번뿐인 일이 되풀이되지 않는다. */
  private readonly kept = new Map<string, string>();
  /** 고양이의 소리를 켜 두었나. 이 PC 에만 적고, 처음에는 켜져 있다. */
  loud: boolean;
  private stage: CatHomeStage | null = null;
  private state: OfficeCatState = { tune: OFFICE_CAT_TUNE, used: 0, usedAt: null, spilled: 0 };
  /** performance.now() 에 더하면 서버의 지금이 된다. 서버를 읽기 전에는 이 PC 의 시계다. */
  private shift = Date.now() - performance.now();
  private readAt = -Infinity;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(me: string, bridge: CatHomeBridge | null, shelf: Pick<Storage, 'getItem' | 'setItem'> | null) {
    this.me = me; this.bridge = bridge; this.shelf = shelf;
    this.loud = this.recall('sound') !== '0';
    this.memory = new CatBond({ now: () => this.now(), read: () => this.ask((to) => to.read()), add: (done) => this.ask((to) => to.add(done)) });
  }

  // ─── 화면이 부르는 것 ───

  /** 무대를 세운 바로 뒤(stage)와 치우기 바로 앞(null). */
  attach(stage: CatHomeStage | null): void {
    this.stage = stage;
    if (!stage) return;
    stage.setCat(this.state);
    this.catchUp();
  }

  /** 놓친 것이 있을 수 있다(무대가 새로 섰다 · 통로가 다시 이어졌다). */
  catchUp(): void { if (performance.now() - this.readAt > FRESH) void this.read(); }

  /** 서버에서 읽는다: 나와의 사이 · 조절판 · 오늘의 우당탕탕 · 서버의 시계. */
  read(): Promise<void> {
    const from = this.readAt = performance.now();
    return this.memory.load(({ now, tune, used, usedAt, spilled }) => {
      // 오가는 데 걸린 시간의 절반까지는 잴 수 없다: 그 안에서만 다르면 그대로 둔다(읽을 때마다 고양이가 조금씩 튀지 않게).
      const to = performance.now(), slack = (to - from) / 2, off = now + slack - (to + this.shift);
      if (Math.abs(off) > slack) this.shift += off;
      this.state = { tune, used, usedAt, spilled };
      this.stage?.setCat(this.state);
    });
  }

  /** 모아 둔 것을 바로 보낸다(창이 가려졌다 · 사무실을 떠난다 · 앱을 끈다). */
  flush(): Promise<void> {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    return this.memory.flush(true);
  }

  /** 주인이 조절판을 바꿨다: 서버에 적은 다음에 모두에게 알린다. 적지 못했으면 false 이고 아무것도 달라지지 않는다. */
  async retune(tune: OfficeCatTune): Promise<boolean> {
    const said = await this.ask((to) => to.tune(tune));
    if (!said) return false;
    this.state = { ...this.state, tune: said.tune };
    this.stage?.tuneCat(said.tune);
    return true;
  }

  /** 소리를 켜고 끈다(이 PC 의 기억). */
  setLoud(on: boolean): void { this.loud = on; this.keep('sound', on ? '1' : '0'); }

  // ─── 무대의 고양이가 부르는 것 ───

  now(): number { return Math.round(performance.now() + this.shift); }
  bond(): CatBond { return this.memory; }
  earn(what: 'pet' | 'call' | 'lap' | 'gift', gift = 0): void {
    this.memory.earn(what, gift);
    this.timer ??= setTimeout(() => { void this.flush(); }, CAT_SAVE);
  }
  mess(rows: OfficeCatMessRow[], index: number | null, count: number | null): Promise<boolean | null> {
    return this.ask((to) => to.mess(rows, index, count)).then((said) => said && said.ok);
  }
  recall(key: string): string | null {
    const mine = this.kept.get(key);
    if (mine !== undefined) return mine;
    try { return this.shelf?.getItem(this.name(key)) ?? null; } catch { return null; }
  }
  keep(key: string, value: string): void {
    this.kept.set(key, value);
    try { this.shelf?.setItem(this.name(key), value); } catch { /* 자리가 없다: 이번 접속 동안만 기억한다 */ }
  }
  tag(at: Spot | null): void { this.label = at; this.onMark?.(); }
  say(text: string | null, at: Spot | null): void { this.words = text === null ? null : { text, at }; this.onMark?.(); }

  private name(key: string): string { return `bflow.officeCat.${this.me}.${key}`; }
  /** 메인에 묻는다. 거절되었거나 닿지 못했으면 null. */
  private ask<T>(run: (to: CatHomeBridge) => Promise<OfficeAnswer<T>>): Promise<T | null> {
    return this.bridge ? run(this.bridge).then((answer) => (answer.ok ? answer.value : null), () => null) : Promise.resolve(null);
  }
}
