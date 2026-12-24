/**
 * 고양이가 무대 밖에서 기대는 것 — 서버의 기억, 서버에 맞춘 시계, 이 PC 의 기억, 이름표와 말풍선의 자리. 계정마다 하나다(cat/useOfficeCat.tsx 가 세운다).
 *
 * 서버를 읽는 때는 무대가 설 때 · 수첩을 열 때 · 끊겼던 통로가 다시 이어졌을 때뿐이고, 적는 것은 1분에 한 번으로 모은다(되풀이해 묻는 시계는 없다).
 * 부르지 못해도 고양이는 이 PC 의 시계로 그대로 산다: 하루의 일은 시각만으로 정해지고, 기억만 쉰다. 쪽지와 일기는 그때 쓸 수 없다고 알린다.
 */
import { OFFICE_CAT_TUNE } from '../../../shared/officeCat.ts';
import type { OfficeCatDiary, OfficeCatDid, OfficeCatDone, OfficeCatMail, OfficeCatMe, OfficeCatMessRow, OfficeCatPaper, OfficeCatRead, OfficeCatTune } from '../../../shared/officeCat.ts';
import type { OfficeAnswer } from '../../../shared/officeTogether.ts';
import { CAT_SAVE, CatBond } from './catBond.ts';
import type { CatWho, OfficeCatHome, OfficeCatState } from './render/OfficeCat.ts';

type Spot = { x: number; y: number };
export interface CatWords { text: string; at: Spot | null }

/** 메인으로 가는 길(window.electronAPI 의 officeCat…). 아래 셋은 옛 실행 파일에 없다. */
export interface CatHomeBridge {
  read(): Promise<OfficeAnswer<OfficeCatRead>>;
  add(done: OfficeCatDone): Promise<OfficeAnswer<OfficeCatMe>>;
  mess(rows: OfficeCatMessRow[], index: number | null, count: number | null): Promise<OfficeAnswer<{ ok: boolean; n: number }>>;
  tune(tune: OfficeCatTune): Promise<OfficeAnswer<{ ok: true; tune: OfficeCatTune }>>;
  /** 쪽지를 맡긴다. 셋이 모두 null 이면 맡긴 것을 되돌려 받는다. */
  mail?(to: string | null, text: string | null, color: OfficeCatPaper | null): Promise<OfficeAnswer<{ mail: OfficeCatMail | null }>>;
  post?(to: string): Promise<OfficeAnswer<{ n: number }>>;
  diary?(): Promise<OfficeAnswer<OfficeCatDiary>>;
}
/** 무대(render/OfficeStage.ts)에서 쓰는 것. */
export interface CatHomeStage { setCat(state: OfficeCatState): void; tuneCat(tune: OfficeCatTune): void }

/** 이만큼(ms) 안에 읽은 것이면 다시 읽지 않는다: 무대가 서고 곧이어 통로가 이어질 때 한 번이면 된다. */
const FRESH = 15_000;
/** 서버에 닿지 못했을 때의 말. */
const LOST = '지금은 서버에 닿지 않아요. 잠시 뒤에 다시 해 주세요.';

export class CatHome implements OfficeCatHome {
  /** 나와의 사이(수첩이 이것을 읽는다). */
  readonly memory: CatBond;
  /** 이름표의 자리와 말풍선(두 마리가 하나씩). 자리는 브라우저 좌표이고 머리 위의 점이다. */
  label: { at: Spot; who: CatWho } | null = null;
  readonly words: [CatWords | null, CatWords | null] = [null, null];
  /** 위의 둘이 달라질 때마다 부른다. */
  onMark: (() => void) | null = null;
  /** 수첩에서 쓰다 만 쪽지(이번 접속 동안만). */
  draft: { to: string; text: string; color: OfficeCatPaper } = { to: '', text: '', color: 'yellow' };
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
  /** 이 PC 에서 아기 고양이를 만난 적이 있다(서버를 읽지 못하는 날에도 아기 고양이는 있다). */
  private known: boolean;

  constructor(me: string, bridge: CatHomeBridge | null, shelf: Pick<Storage, 'getItem' | 'setItem'> | null) {
    this.me = me; this.bridge = bridge; this.shelf = shelf;
    this.loud = this.recall('sound') !== '0';
    this.known = this.recall('met') === '1';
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
    return this.memory.load(({ now, tune, used, usedAt, spilled, mail, me }) => {
      // 오가는 데 걸린 시간의 절반까지는 잴 수 없다: 그 안에서만 다르면 그대로 둔다(읽을 때마다 고양이가 조금씩 튀지 않게).
      const to = performance.now(), slack = (to - from) / 2, off = now + slack - (to + this.shift);
      if (Math.abs(off) > slack) this.shift += off;
      this.state = { tune, used, usedAt, spilled, ...(mail ? { mail } : {}) };
      this.stage?.setCat(this.state);
      // 만난 것은 이 PC 와 서버 둘 다 안다. 한쪽만 알면(적기 전에 꺼졌다 · 다른 PC 에서 만났다) 모르는 쪽에 적는다.
      if (me.met) this.know(); else if (me.met === null && this.known) this.meet();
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

  /** 고양이가 물고 있는 쪽지들(내가 맡긴 것에는 글이 있다). 쪽지를 맡길 수 없는 서버나 실행 파일이면 null. */
  get letters(): readonly OfficeCatMail[] | null { return this.bridge?.mail && this.bridge.post ? this.state.mail ?? null : null; }
  /** 쪽지를 맡긴다. 서버가 받아 주지 않으면 그 까닭이 글로 온다. */
  async give(to: string, text: string, color: OfficeCatPaper): Promise<{ mail: OfficeCatMail } | { problem: string }> {
    const said = await this.said((bridge) => bridge.mail?.(to, text, color));
    if ('problem' in said) return said;
    if (!said.value.mail) return { problem: LOST };
    this.state = { ...this.state, mail: [...(this.state.mail ?? []), said.value.mail] };
    return { mail: said.value.mail };
  }
  /** 맡긴 쪽지를 되돌려 받는다. 되었으면 null, 아니면 까닭. */
  async takeBack(): Promise<string | null> {
    const said = await this.said((bridge) => bridge.mail?.(null, null, null));
    if ('problem' in said) return said.problem;
    this.state = { ...this.state, mail: this.state.mail?.filter((one) => one.text === undefined) };
    return null;
  }
  /** 아기 고양이의 일기장. 이 PC 가 모아 둔 것부터 적고 읽는다. 읽지 못했으면 null. */
  async diary(): Promise<OfficeCatDiary | null> {
    await this.flush();
    return this.ask((to) => to.diary?.());
  }

  /** 소리를 켜고 끈다(이 PC 의 기억). */
  setLoud(on: boolean): void { this.loud = on; this.keep('sound', on ? '1' : '0'); }

  // ─── 무대의 고양이가 부르는 것 ───

  now(): number { return Math.round(performance.now() + this.shift); }
  bond(): CatBond { return this.memory; }
  earn(what: 'pet' | 'call' | 'lap' | 'gift', gift = 0): void { this.memory.earn(what, gift); this.later(); }
  did(what: OfficeCatDid, many = 1): void { this.memory.note(what, many); this.later(); }
  /** 때가 된 쪽지를 그 사람의 책상에 붙인다. */
  post(to: string): Promise<boolean> {
    return this.ask((bridge) => bridge.post?.(to)).then((said) => {
      if (said) this.arrived(to);
      return said !== null;
    });
  }
  arrived(to: string): void { this.state = { ...this.state, mail: this.state.mail?.filter((one) => one.to !== to || one.due > this.now() + 60_000) }; }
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
  /** 아기 고양이를 만났나 · 그 상자를 내놓을 때인가(서버가 아직이라고 했을 때만 — 읽지 못했으면 만났는지 알 수 없다) · 상자에서 나왔다. */
  met(): boolean { return this.known || this.memory.met !== null; }
  parcel(): boolean { return this.memory.unmet && !this.known; }
  meet(): void { this.memory.meet(); this.know(); this.later(); }
  tag(at: Spot | null, who: CatWho): void { this.label = at && { at, who }; this.onMark?.(); }
  say(text: string | null, at: Spot | null, who: CatWho): void { this.words[who] = text === null ? null : { text, at }; this.onMark?.(); }

  private know(): void { if (!this.known) { this.known = true; this.keep('met', '1'); } }
  /** 1분 뒤에 모아 보낸다. */
  private later(): void { this.timer ??= setTimeout(() => { void this.flush(); }, CAT_SAVE); }
  private name(key: string): string { return `bflow.officeCat.${this.me}.${key}`; }
  /** 메인에 묻는다. 거절되었거나 닿지 못했으면(그 길이 없는 실행 파일이면) null. */
  private ask<T>(run: (to: CatHomeBridge) => Promise<OfficeAnswer<T>> | undefined): Promise<T | null> {
    return this.said(run).then((answer) => ('value' in answer ? answer.value : null));
  }
  /** 메인에 묻는다. 서버가 거절했으면 그 말이 까닭이다. */
  private async said<T>(run: (to: CatHomeBridge) => Promise<OfficeAnswer<T>> | undefined): Promise<{ value: T } | { problem: string }> {
    try {
      const answer = await (this.bridge ? run(this.bridge) : undefined);
      return !answer ? { problem: LOST } : answer.ok ? { value: answer.value } : { problem: answer.message || LOST };
    } catch { return { problem: LOST }; }
  }
}
