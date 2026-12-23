/**
 * 판 하나를 돌린다: 입력(키보드 · 연습 상대) → 규칙 → 그림 · 소리. 화면(ui/CrazyPlay.tsx)은 이것을 만들고, 보일 것이 달라졌다는 말만 듣는다.
 * 규칙은 1/60초마다 한 틱이고 그림은 모니터에 맞춘다. 멈추면 틱만 서고 그림은 다시 그린다(멈춘 채로 각도와 창 크기를 바꿀 수 있다).
 * 나중에 인터넷 상대가 생기면 inputs() 의 갈래 하나로 들어온다(설계 §9).
 */
import { advanceFixedStep } from '../../playground/arcade/games/loop.ts';
import { createCrazyBot } from './bots/brain.ts';
import type { CrazyBot, CrazySkill } from './bots/brain.ts';
import { crazyHud } from './crazyHud.ts';
import type { CrazyHud } from './crazyHud.ts';
import { CrazyKeys } from './crazyKeys.ts';
import { CrazyNet } from './crazyNet.ts';
import type { CrazySound } from './crazySound.ts';
import { CrazyBoard } from './render/CrazyBoard.ts';
import type { CrazyLook } from './render/CrazyBoard.ts';
import type { CrazyAngle } from './render/crazyArt.ts';
import { createCrazyMatch } from './rules/create.ts';
import type { CrazySetup } from './rules/create.ts';
import { startClosing } from './rules/gas.ts';
import { CRAZY_MAPS } from './rules/maps.ts';
import { grantCrazy, rainCrazy, stepCrazy } from './rules/step.ts';
import { CRAZY_TPS } from './rules/types.ts';
import type { CrazyEvent, CrazyInput, CrazyMatch, CrazyTune } from './rules/types.ts';

const STEP = 1000 / CRAZY_TPS;
/** 판을 시작할 때와 이어 할 때 '준비' 로 서 있는 시간(ms). */
const READY = 1500, RESUME = 700;
/** 끝난 뒤 결과를 띄우기까지의 틱. 마지막 터짐과 이긴 사람의 춤을, 재우기에서는 잠든 얼굴까지 보여 준다. */
const LINGER = 110, LULLABY = 190;
/** 빨리 감기의 배수. */
const FAST = 4;
const REST: CrazyInput = { dir: 0, alt: 0, drop: false, toss: false, use: false };

export type CrazyPhase = 'ready' | 'play' | 'paused' | 'over';

export interface CrazyRunnerOptions {
  canvas: HTMLCanvasElement;
  setup: CrazySetup;
  looks: readonly CrazyLook[];
  /** 이 키보드로 하는 사람의 자리. 첫째가 왼쪽 키다. 나머지 자리는 연습 상대다. */
  mine: readonly number[];
  /** 연습 상대의 실력. 재우기에서는 거대 명훈카와의 성깔이고, 같은 편인 연습 상대는 늘 보통 맛이다. */
  skill: CrazySkill;
  sound: CrazySound;
  onHud(hud: CrazyHud): void;
  onPhase(phase: CrazyPhase): void;
  /** 판이 끝난 순간(판마다 한 번). 이긴 편의 번호, 비기면 -1. */
  onOver(winner: number): void;
  /** 이 키보드의 사람이 아이템을 주웠다. */
  onPick(item: number): void;
}

export class CrazyRunner {
  match: CrazyMatch;
  net = new CrazyNet();
  /** 흔들림과 깜빡임을 뺀다. */
  reduce = false;
  /** 사람이 모두 진 뒤의 빨리 감기. */
  fast = false;
  readonly keys: CrazyKeys;
  private readonly options: CrazyRunnerOptions;
  private readonly board: CrazyBoard;
  private readonly names: readonly string[];
  private skill: CrazySkill;
  private bots = new Map<number, CrazyBot>();
  private paused = false;
  private hold = READY;
  private owed = 0;
  private last = performance.now();
  private handle = 0;
  private told = '';
  private phase: CrazyPhase | null = null;

  constructor(options: CrazyRunnerOptions) {
    const { canvas, setup, looks, mine, skill } = options;
    this.options = options; this.skill = skill;
    this.names = looks.map((look) => look.name);
    this.keys = new CrazyKeys(mine.length === 1 ? 1 : 2);
    this.board = new CrazyBoard(canvas, looks, CRAZY_MAPS[setup.map]);
    this.board.mine = mine;
    this.match = createCrazyMatch({ ...setup, temper: skill });
    this.hire(setup.seed);
    this.handle = requestAnimationFrame(this.frame);
  }

  dispose(): void { cancelAnimationFrame(this.handle); this.board.dispose(); }

  /** 같은 사람 · 같은 설정으로 새 판을 시작한다. 조절판과 실력은 지금의 것이다. */
  restart(seed: number): void {
    this.match = createCrazyMatch({ ...this.options.setup, seed, tune: this.match.tune, temper: this.skill });
    this.hire(seed);
    this.board.reset(); this.keys.clear();
    this.net = new CrazyNet();
    this.paused = false; this.fast = false; this.hold = READY; this.owed = 0;
  }

  /** 멈춘다. 누르고 있던 키는 뗀 것으로 한다 — 다른 창에 갔다 와도 혼자 걷지 않는다. */
  pause(): void {
    this.keys.clear();
    if (!this.match.over) this.paused = true;
  }

  resume(): void {
    if (!this.paused) return;
    this.keys.clear();
    this.paused = false; this.hold = Math.max(this.hold, RESUME);
  }

  setAngle(angle: CrazyAngle): void { this.board.setAngle(angle); }
  resize(width: number): void { this.board.resize(width, window.devicePixelRatio); }
  setTune(tune: CrazyTune): void { Object.assign(this.match.tune, tune); }
  setSkill(skill: CrazySkill): void {
    if (skill === this.skill) return;
    this.skill = skill;
    if (this.match.boss) this.match.boss.temper = skill;
    else this.hire(this.match.rng);
  }
  /** 지금부터 방귀가 조여 온다. */
  closeIn(): void { startClosing(this.match); }
  /** 지금 빈 칸에 아이템을 한 차례 뿌린다. */
  rain(): void { this.show(rainCrazy(this.match)); }
  /** 이 키보드의 사람 모두에게 아이템을 times 번씩 준다. 여러 번 받아도 한 번 받은 것처럼 보이고 들린다. */
  give(items: readonly number[], times: number): void {
    for (let i = 0; i < times; i++) {
      const events = this.options.mine.flatMap((seat) => items.flatMap((item) => grantCrazy(this.match, seat, item)));
      if (i === 0) this.show(events);
    }
  }

  private hire(seed: number): void {
    const seats = this.match.players.map((p) => p.seat).filter((seat) => !this.options.mine.includes(seat)), skill = this.match.boss ? 1 : this.skill;
    this.bots = new Map(seats.map((seat) => [seat, createCrazyBot(seat, { skill, seed: seed + seat * 7919 })]));
  }

  private inputs(): CrazyInput[] {
    const { match, options: { mine } } = this;
    return match.players.map(({ seat }) => {
      if (match.over) return REST;
      const pad = mine.indexOf(seat);
      if (pad < 0) return this.bots.get(seat)!.think(match);
      const input = this.keys.input(pad as 0 | 1);
      this.net.note(Math.round((match.tick + 1) / match.pace), seat, input); // 판이 빠르면 1초에 도는 틱이 많다
      return input;
    });
  }

  private readonly step = (): void => {
    const { match } = this, inputs = this.inputs();
    this.board.beforeStep(match);
    const events = stepCrazy(match, inputs);
    // 빨리 감는 동안에는 터질 때의 흔들림과 소리를 뺀다.
    this.show(this.fast ? events.filter((e) => e.t !== 'boom' && e.t !== 'slam') : events);
    if (!events.some((e) => e.t === 'over')) return;
    this.fast = false;
    this.options.onOver(match.over!.winner);
  };

  private show(events: readonly CrazyEvent[]): void {
    this.board.afterStep(this.match, events);
    this.options.sound.hear(this.match, events, this.options.mine);
    for (const e of events) if (e.t === 'pick' && this.options.mine.includes(e.seat)) this.options.onPick(e.item);
  }

  private readonly frame = (now: number): void => {
    this.handle = requestAnimationFrame(this.frame);
    // 화면이 오래 밀렸어도 0.1초까지만 따라간다.
    const delta = Math.min(100, Math.max(0, now - this.last));
    this.last = now;
    if (this.paused) { /* 그림만 다시 그린다 */ } else if (this.hold > 0) {
      this.hold -= delta;
      if (this.hold <= 0) this.keys.settle();
    } else {
      const speed = this.match.pace * (this.fast ? FAST : 1);
      this.owed = Math.min(STEP, advanceFixedStep(this.owed, delta * speed, () => STEP, this.step, Math.ceil(6 * speed)));
    }
    this.board.paint(this.match, this.owed / STEP, this.reduce);
    this.tell();
  };

  /** 달라진 것만 알린다. */
  private tell(): void {
    const { match, options } = this, hud = crazyHud(match, options.mine, this.names), text = JSON.stringify(hud);
    if (text !== this.told) { this.told = text; options.onHud(hud); }
    const phase = match.over && match.tick - match.over.at >= (match.boss ? LULLABY : LINGER) ? 'over' : this.paused ? 'paused' : this.hold > 0 ? 'ready' : 'play';
    if (phase === this.phase) return;
    if (phase === 'ready') options.sound.start(0);
    else if (this.phase === 'ready' && phase === 'play') options.sound.start(1);
    this.phase = phase;
    options.onPhase(phase);
  }
}
