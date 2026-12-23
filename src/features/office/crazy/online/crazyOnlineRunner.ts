/**
 * 인터넷 판을 화면에 잇는다. 이 PC 안에서 도는 판(crazyRunner.ts)과 바깥 모양이 같지만, 틱과 규칙은 판(crazyGame.ts)이 방장의 시계로 돌린다.
 * 여기서는 화면 한 장마다 그 시계를 지금까지 넘기고, 내 키를 건네고, 다듬은 판(crazyShow.ts)을 그리고 들려준다. 멈추거나 되돌릴 수 없다.
 */
import { crazyHud } from '../crazyHud.ts';
import { CrazyKeys } from '../crazyKeys.ts';
import { LINGER, LULLABY } from '../crazyRunner.ts';
import type { CrazyPhase, CrazyRunnerOptions } from '../crazyRunner.ts';
import { CrazyBoard } from '../render/CrazyBoard.ts';
import type { CrazyAngle } from '../render/crazyArt.ts';
import { CRAZY_MAPS } from '../rules/maps.ts';
import type { CrazyMatch } from '../rules/types.ts';
import type { CrazyGame, CrazyWatcher } from './crazyGame.ts';
import type { CrazySession } from './crazySession.ts';
import { CrazyShow } from './crazyShow.ts';
import { packInput } from './crazyWire.ts';

/** 한꺼번에 이만큼(틱) 넘게 따라잡을 때(창이 가려졌다 돌아왔다)는 그사이의 일을 보이지도 들려주지도 않는다. */
const BEHIND = 20;
/** 내 자리가 연습 상대의 손에 있다고 알리기까지(ms). 돌아오자마자 돌려받는 동안에는 알리지 않는다. */
const LOST = 700;

export interface CrazyOnlineOptions extends Pick<CrazyRunnerOptions, 'canvas' | 'looks' | 'mine' | 'sound' | 'onHud' | 'onPhase' | 'onPick' | 'onEvents'> {
  session: CrazySession;
  game: CrazyGame;
  /** 제 사람이 비워서 연습 상대가 잇고 있는 자리들. */
  onStood(seats: readonly number[]): void;
}

export class CrazyOnlineRunner {
  readonly keys = new CrazyKeys(1);
  /** 흔들림과 깜빡임을 뺀다. */
  reduce = false;
  /** 창을 열어 두고 있는 동안: 아무 키도 누르지 않은 것으로 한다. */
  idle = false;
  private readonly options: CrazyOnlineOptions;
  private readonly board: CrazyBoard;
  private readonly show: CrazyShow;
  private readonly names: readonly string[];
  private handle = 0;
  /** 지금 넘기는 화면의 때 · 건너뛰는 중인지. */
  private at = 0;
  private skipping = false;
  private told = '';
  private phase: CrazyPhase | null = null;
  private lostAt: number | null = null;
  private stood = '';

  constructor(options: CrazyOnlineOptions) {
    const { canvas, looks, mine, session, game } = options;
    this.options = options; this.names = looks.map((look) => look.name);
    this.board = new CrazyBoard(canvas, looks, CRAZY_MAPS[game.sync.show.map]);
    this.board.mine = mine;
    this.show = new CrazyShow(game.sync.show, (seat) => seat === game.mine || (session.view.leading && game.owners[seat] === null));
    this.handle = requestAnimationFrame(this.frame);
  }

  dispose(): void { cancelAnimationFrame(this.handle); this.board.dispose(); }

  /** 보이는 판. 끝이 확정된 뒤에는 확정된 판이다. */
  get match(): CrazyMatch { const { sure } = this.options.game.sync; return sure.over ? sure : this.show.shown; }

  /** 누르고 있던 키를 뗀 것으로 한다. 판은 서지 않는다. */
  pause(): void { this.keys.clear(); }
  setAngle(angle: CrazyAngle): void { this.board.setAngle(angle); }
  resize(width: number): void { this.board.resize(width, window.devicePixelRatio); }

  private readonly press = (): number => (this.idle ? 0 : packInput(this.keys.input(0)));

  private readonly watcher: CrazyWatcher = {
    mended: (replayed) => this.show.mended(this.options.game.sync.show, replayed),
    stepped: (events) => {
      const { board, show, options: { game, sound, mine, onPick, onEvents } } = this, { sync } = game;
      if (game.time(this.at) - sync.show.tick > BEHIND) { this.skipping = true; show.stepped(sync.show, events, sync.sure.over); return; }
      if (this.skipping) { this.skipping = false; board.reset(); }
      board.beforeStep(show.shown);
      const seen = show.stepped(sync.show, events, sync.sure.over);
      board.afterStep(show.shown, seen);
      sound.hear(show.shown, seen, mine);
      for (const e of seen) if (e.t === 'pick' && mine.includes(e.seat)) onPick(e.item);
      onEvents?.(show.shown, seen);
    },
  };

  private readonly frame = (now: number): void => {
    this.handle = requestAnimationFrame(this.frame);
    const { session, game } = this.options;
    this.at = now;
    // 기다리는 동안 톡 친 키는 버린다.
    if (this.phase === 'ready' && game.time(now) >= 0) this.keys.settle();
    if (!session.done && session.view.game === game) session.frame(now, this.press, this.watcher);
    this.board.paint(this.show.shown, game.part, this.reduce);
    this.tell(now);
  };

  /** 달라진 것만 알린다. */
  private tell(now: number): void {
    const { options: { game, mine, sound, onHud, onPhase, onStood } } = this, hud = crazyHud(this.match, mine, this.names), text = JSON.stringify(hud);
    if (text !== this.told) { this.told = text; onHud(hud); }
    this.lostAt = game.driving || game.over ? null : this.lostAt ?? now;
    const lost = this.lostAt !== null && now - this.lostAt >= LOST, seats = game.over ? [] : game.people.flatMap(({ who }, seat) => ((seat === game.mine ? lost : who !== null && game.owners[seat] === null) ? [seat] : []));
    if (seats.join() !== this.stood) { this.stood = seats.join(); onStood(seats); }
    const { sure, show } = game.sync, phase = sure.over && show.tick - sure.over.at >= (sure.boss ? LULLABY : LINGER) ? 'over' : game.time(now) < 0 ? 'ready' : 'play';
    if (phase === this.phase) return;
    if (phase === 'ready') sound.start(0); else if (this.phase === 'ready' && phase === 'play') sound.start(1);
    this.phase = phase;
    onPhase(phase);
  }
}
