/**
 * 판 화면(설계 §7.3): 가운데 판을 크게, 왼쪽에 시간과 사람, 오른쪽에 내 아이템. 판은 crazyRunner.ts(인터넷 판이면 online/crazyOnlineRunner.ts)가
 * 돌리고, 여기는 보일 것이 달라졌다는 말을 들을 때만 다시 그린다. 판이 끝나 갈수록 바깥의 공기(CrazyAirLayer.tsx)가 짙어진다.
 *
 * 키는 창에서 먼저 받는다(capture). 멈춤 창과 결과 창이 떠 있는 동안 걷기 · 풍선 키는 판으로 가지 않는다. 다른 창으로 가면 저절로 멈춘다 —
 * 멈추면서 누르고 있던 키를 모두 뗀 것으로 하므로 돌아왔을 때 혼자 걷지 않는다. 인터넷 판은 멈추지 않는다: Esc 는 작은 창만 열고, 조절판 · 빨리 감기 ·
 * 처음부터 다시가 없다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { ArrowLeft, FastForward, Menu, Pause, Play, Shirt, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { useMotionPref } from '@/hooks/useMotionPref';
import { createSeed } from '../../../playground/arcade/games/prng';
import { OfficeFocusPick, isOfficeShortcutChord } from '../../domain/officeInput';
import type { CrazySkill } from '../bots/brain';
import type { CrazyCloset } from '../crazyCloset';
import { CrazyFeats } from '../crazyFeats';
import { CRAZY_TEAM_NAMES, crazyHud, crazyVerdict } from '../crazyHud';
import type { CrazyHud } from '../crazyHud';
import { CRAZY_ITEMS } from '../crazyItems';
import { crazyKeyNames, crazyOwnsKey, crazyPlayKey } from '../crazyKeys';
import { flipSound } from '../crazyPrefs';
import type { CrazyPrefs } from '../crazyPrefs';
import { CrazyRunner } from '../crazyRunner';
import type { CrazyPhase } from '../crazyRunner';
import { CrazySound } from '../crazySound';
import { crazyPieceName } from '../crazyWear';
import type { CrazyPieceAt } from '../crazyWear';
import type { CrazyGame } from '../online/crazyGame';
import { CrazyOnlineRunner } from '../online/crazyOnlineRunner';
import type { CrazySession } from '../online/crazySession';
import type { CrazyLook } from '../render/CrazyBoard';
import type { CrazyAir } from '../render/crazyAir';
import { CRAZY_ANGLES, CRAZY_SEAT_COLORS, CRAZY_TEAM_COLORS } from '../render/crazyArt';
import { gasHues, styleHue } from '../render/gasHues';
import { createCrazyMatch } from '../rules/create';
import type { CrazySetup } from '../rules/create';
import { CRAZY_MAPS } from '../rules/maps';
import type { CrazyEvent, CrazyGoal, CrazyMatch, CrazyTune } from '../rules/types';
import { CrazyBag } from './CrazyBag';
import { KeyHelp, useBoardFit } from './CrazyParts';
import { CrazyFace, CrazyIcon } from './CrazyPixels';
import { CrazyResult } from './CrazyResult';
import { CrazyTunePanel } from './CrazyTunePanel';

export interface CrazyPlayProps {
  /** 판이 도는 동안에는 바뀌지 않는다. 새 판은 부르는 쪽이 key 를 바꿔 새로 연다. */
  setup: CrazySetup;
  looks: readonly CrazyLook[];
  /** 이 키보드로 하는 사람의 자리. 첫째가 왼쪽 키다. */
  mine: readonly number[];
  air: CrazyAir | null;
  /** 이미 설명한 아이템. 게임을 켜 둔 동안 처음 주운 것만 무엇을 하는지 알려 준다. */
  known: Set<number>;
  /** 이 계정이 연 치장. 판에서 한 일을 여기에 더한다. */
  closet: CrazyCloset;
  skill: CrazySkill;
  onSkill(skill: CrazySkill): void;
  prefs: CrazyPrefs;
  onPrefs(prefs: CrazyPrefs): void;
  /** 조절판의 값: 이 방의 규칙이다. */
  tune: CrazyTune;
  onTune(tune: CrazyTune): void;
  /** 인터넷 판이면 그 판과, 내 인터넷이 끊긴 것 같은지. */
  online?: { session: CrazySession; game: CrazyGame; cut: boolean };
  /** 이 PC 안에서 판을 하는 사이에 방에 들어온 동료의 수. */
  visitors?: number;
  /** 바로 다시 하려 한다. 그새 동료가 들어왔으면 거짓이고, 방으로 간다. */
  onAgain?(): boolean;
  /** 방으로 돌아간다(한 판 더 · 나가기). */
  onLeave(): void;
  /** 이 PC 안의 판이 끝난 순간(판마다 한 번). 이긴 편의 번호, 비기면 -1. */
  onDone(winner: number): void;
}

/** 졸음 막대 옆에 적는 거대 명훈카와의 기분. */
const MOOD_WORD = { calm: '', cross: '짜증 났어요', flop: '자빠졌어요', sleep: '잠들었어요' } as const;
const STATE_WORD = { on: '', caught: '갇힘', away: '', out: '탈락', won: '승리' } as const;
/** 처음 주운 아이템의 설명과 새로 열린 치장의 이름이 떠 있는 시간(ms). */
const LESSON = 3200;

/** 이름 옆에 적는 것: 갇힘 · 탈락 · 승리, 아니면 남은 목숨(막대)이나 점수. 점수전이 끝나면 이긴 사람도 점수로 보인다. */
function Standing({ hud, seat, goal }: { hud: CrazyHud; seat: number; goal: CrazyGoal }) {
  const state = hud.states[seat], count = hud.counts[seat], timed = goal.kind === 'time';
  if (STATE_WORD[state] && !(timed && state === 'won')) return <small>{STATE_WORD[state]}</small>;
  if (count === null) return null;
  if (timed) return <b data-top={(count > 0 && count === Math.max(...hud.counts.map(Number))) || undefined}>{count}</b>;
  return <span className="cz-lives" role="img" aria-label={`목숨 ${count}개`}>{Array.from({ length: goal.count }, (_, i) => <i key={i} data-on={i < count || undefined} />)}</span>;
}

export function CrazyPlay({ setup, looks, mine, air, known, closet, skill, onSkill, prefs, onPrefs, tune, onTune, online, visitors = 0, onAgain, onLeave, onDone }: CrazyPlayProps) {
  const root = useRef<HTMLElement>(null), table = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null), resume = useRef<HTMLButtonElement>(null), done = useRef(onDone);
  /** 도는 판. solo 는 이 PC 안의 판일 때만 있다 — 멈추기 · 조절판 · 빨리 감기 · 다시 하기는 그쪽에만 있다. */
  const runner = useRef<CrazyRunner | CrazyOnlineRunner | null>(null), solo = useRef<CrazyRunner | null>(null);
  const names = useMemo(() => looks.map((look) => look.name), [looks]);
  const sound = useMemo(() => new CrazySound(), []), pick = useMemo(() => new OfficeFocusPick(), []);
  const [hud, setHud] = useState(() => crazyHud(online ? online.game.sync.show : createCrazyMatch(setup), mine, names));
  // 도는 판으로 돌아온 것이면 '준비' 를 거치지 않는다.
  const [phase, setPhase] = useState<CrazyPhase>(() => (online && online.game.sync.show.tick > 0 ? 'play' : 'ready')), [fast, setFast] = useState(false), [shout, setShout] = useState<'준비' | '시작!' | null>(null), [lesson, setLesson] = useState<number | null>(null);
  /** 인터넷 판: Esc 로 연 창 · 제 사람이 비워서 연습 상대가 잇고 있는 자리들. */
  const [asking, setAsking] = useState(false), [stood, setStood] = useState<readonly number[]>([]);
  /** 치장을 여는 일을 세는 것(판마다 하나) · 이 판에서 새로 열린 조각들 · 그 가운데 지금 판 위에 알리고 있는 것. */
  const feats = useRef<CrazyFeats | null>(null), [gained, setGained] = useState<readonly CrazyPieceAt[]>([]), [news, setNews] = useState<readonly CrazyPieceAt[]>([]);
  const counting = () => new CrazyFeats(mine[0], (key, n) => { const got = closet.add(key, n); if (got.length > 0) { setGained((old) => [...old, ...got]); setNews((old) => [...old, ...got]); } });
  const { reduce } = useMotionPref(), { angle, volume, muted } = prefs, panel = prefs.panel && !online, watching = hud.watching && !online, held = phase === 'paused' || (asking && phase !== 'over');

  useEffect(() => { done.current = onDone; }, [onDone]);

  // 판은 이 화면이 열릴 때 한 번 만든다.
  useEffect(() => {
    const options = { canvas: canvas.current!, looks, mine, sound, onHud: setHud, onPhase: setPhase, onPick: (item: number) => { if (!known.has(item)) { known.add(item); setLesson(item); } }, onEvents: (match: CrazyMatch, events: readonly CrazyEvent[]) => feats.current!.hear(match, events) };
    feats.current = counting();
    const run = runner.current = online ? new CrazyOnlineRunner({ ...options, session: online.session, game: online.game, onStood: setStood })
      : solo.current = new CrazyRunner({ ...options, setup, skill, onOver: (winner) => done.current(winner) });
    sound.toots = looks.map((look) => look.style?.toot ?? 1);
    // 결과가 뜨기 전에 나가도 끝난 판은 센다.
    return () => { feats.current!.over(run.match); runner.current = solo.current = null; run.dispose(); sound.dispose(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { sound.setLevel(muted ? 0 : volume); sound.wake(); }, [sound, muted, volume]);
  useEffect(() => { solo.current?.setTune(tune); }, [tune]);
  useEffect(() => { solo.current?.setSkill(skill); }, [skill]);
  useEffect(() => { if (runner.current) runner.current.reduce = reduce; }, [reduce]);
  useEffect(() => { if (solo.current) solo.current.fast = fast; }, [fast]);
  useEffect(() => { const run = runner.current; if (run instanceof CrazyOnlineRunner) { run.idle = asking; run.pause(); } }, [asking]);
  // 빨리 감기는 구경하는 동안만이다. 판이 끝나거나 처음부터 다시 하면 꺼진다.
  useEffect(() => { if (!hud.watching) setFast(false); }, [hud.watching]);
  useEffect(() => {
    if (lesson === null) return undefined;
    const timer = setTimeout(() => setLesson(null), LESSON);
    return () => clearTimeout(timer);
  }, [lesson]);
  useEffect(() => {
    if (news.length === 0) return undefined;
    const timer = setTimeout(() => setNews([]), LESSON);
    return () => clearTimeout(timer);
  }, [news]);
  useEffect(() => { if (phase === 'over') feats.current!.over(runner.current!.match); }, [phase]);

  // 공기는 판의 둘레에만 머물고 판이 끝나 갈수록 짙어진다. 이기면 맑아지고, 지면 판 위까지 자욱해진다.
  const over = phase === 'over' ? runner.current?.match.over ?? null : null, tone = over && crazyVerdict(runner.current!.match, mine, names).tone, won = tone === 'win', lost = tone === 'lose';
  const surround = useCallback(() => {
    if (!air) return;
    const host = root.current!, a = host.getBoundingClientRect(), { left, top, width, height } = frame.current!.getBoundingClientRect(), half = lost ? 0.5 : 0;
    air.around({ x: 0, y: 0, w: host.clientWidth, h: host.clientHeight }, { x: left - a.left + width * half, y: top - a.top + height * half, w: width * (1 - 2 * half), h: height * (1 - 2 * half) });
  }, [air, lost]);
  useEffect(() => { runner.current?.setAngle(angle); }, [angle]);
  useBoardFit(table, frame, CRAZY_MAPS[setup.map], angle, (width) => { runner.current?.resize(width); surround(); });
  useEffect(surround, [surround]);
  useEffect(() => { if (air) air.level = won ? 0 : lost ? 0.8 : hud.air; }, [air, hud.air, won, lost]);
  // 진 판은 이긴 쪽의 방귀로 물든다. 다시 하거나 방으로 가면 내 색으로 돌아온다.
  const foe = lost ? runner.current!.match.players.findIndex((p) => p.team === over!.winner) : -1;
  useEffect(() => {
    if (!air || foe < 0) return undefined;
    const picks = looks.map((look) => styleHue(look.style));
    air.dye(gasHues(runner.current!.match, picks)[foe]);
    return () => air.dye(picks[mine[0]]);
  }, [air, foe]); // eslint-disable-line react-hooks/exhaustive-deps

  const toBoard = useCallback(() => { root.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { if (held) resume.current?.focus({ preventScroll: true }); else if (phase === 'ready' || (online && phase === 'play')) toBoard(); }, [held, phase, toBoard]); // eslint-disable-line react-hooks/exhaustive-deps
  const from = useRef<CrazyPhase | null>(null);
  useEffect(() => {
    const started = from.current === 'ready' && phase === 'play';
    from.current = phase;
    if (!started) { setShout(phase === 'ready' ? '준비' : null); return undefined; }
    if (air) {
      const a = root.current!.getBoundingClientRect(), b = frame.current!.getBoundingClientRect();
      setShout(null); air.write('시작!', b.left - a.left + b.width / 2, b.top - a.top + b.height / 2, Math.min(b.width * 0.26, b.height * 0.36), 0.22);
      return undefined;
    }
    setShout('시작!');
    const timer = setTimeout(() => setShout(null), 650);
    return () => clearTimeout(timer);
  }, [phase, air]);

  // 다른 창으로 가거나 창이 가려지면 멈춘다(인터넷 판은 누르던 키만 뗀다). 방에서 3 · 2 · 1 을 세는 사이에 떠났으면 멈춘 채로 열린다.
  useEffect(() => {
    const away = () => runner.current?.pause(), hidden = () => { if (document.hidden) away(); };
    if (document.hidden || !document.hasFocus()) away();
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);
    return () => { window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden); };
  }, []);

  const again = () => {
    if (onAgain && !onAgain()) { onLeave(); return; }
    feats.current = counting(); setGained([]); setNews([]);
    solo.current?.restart(createSeed());
  };
  /** 조절판의 단추로 판을 바꾼다. 그 판은 치장의 도전과제로 세지 않는다. */
  const meddle = (work: (run: CrazyRunner) => void) => { if (!solo.current) return; feats.current!.spoil(); work(solo.current); };
  const toggle = () => { if (online) setAsking(!asking); else if (phase === 'paused') solo.current?.resume(); else solo.current?.pause(); };

  /** 받은 키면 참. */
  const press = (code: string, repeat: boolean): boolean => {
    const key = crazyPlayKey(code, held ? 'paused' : phase, watching);
    if (key === null) return false;
    if (key === 'board') return runner.current!.keys.down(code);
    if (repeat) return true;
    if (key === 'room') onLeave();
    if (key === 'hold') toggle();
    if (key === 'angle') onPrefs({ ...prefs, angle: angle === 'a' ? 'b' : 'a' });
    if (key === 'fast') setFast(!fast);
    return true;
  };
  const latest = useRef(press);
  useEffect(() => { latest.current = press; });
  useEffect(() => {
    const focused = (e: FocusEvent) => pick.enter(e.target as HTMLElement);
    const down = (e: KeyboardEvent) => {
      const at = document.activeElement as HTMLElement | null;
      sound.wake();
      if (isOfficeShortcutChord(e) || !crazyOwnsKey(e.code, at, pick.byKeyboard(at)) || !latest.current(e.code, e.repeat)) return;
      e.preventDefault(); e.stopImmediatePropagation();
    };
    const up = (e: KeyboardEvent) => runner.current?.keys.up(e.code);
    document.addEventListener('focusin', focused);
    window.addEventListener('keydown', down, true); window.addEventListener('keyup', up, true);
    return () => {
      document.removeEventListener('focusin', focused);
      window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true);
    };
  }, [pick, sound]);

  const { goal = { kind: 'lives', count: 1 } } = setup, timed = goal.kind === 'time', team = setup.mode === 'team', groups = team ? ([0, 1] as const).map((side) => setup.players.flatMap((p, seat) => (p.team === side ? [seat] : []))) : [setup.players.map((_, seat) => seat)];
  const people = mine.length, colorOf = (seat: number) => { const { team: side, spot = seat } = setup.players[seat]; return team ? CRAZY_TEAM_COLORS[side] : CRAZY_SEAT_COLORS[spot]; };
  const keys = <KeyHelp names={mine.map((seat) => names[seat])} />, taught = lesson === null ? null : CRAZY_ITEMS.get(lesson)!, menu = online ? '메뉴' : phase === 'paused' ? '이어 하기' : '멈춤';
  /** 판 위에 알릴 것: 인터넷이 먼저고, 그다음이 갇혔거나 떠나 있는 내 사정이다. */
  const alerts = online?.cut ? ['인터넷이 잠깐 끊겼어요. 다시 잇고 있어요'] : stood.includes(mine[0]) ? ['내 자리는 연습 상대가 잇고 있어요'] : hud.alerts;
  return (
    <section className="cz-screen cz-play" data-pair={people > 1 || undefined} data-tuner={panel || undefined} data-over={over ? true : undefined} aria-label="미친놈들 아케이드" tabIndex={-1} ref={root} onPointerDown={() => sound.wake()}>
      <div className="cz-west">
        <div className="cz-head">
          <button type="button" className="cz-quiet" onClick={onLeave}><ArrowLeft size={15} aria-hidden="true" />방으로</button>
          <div className="cz-clock" data-hurry={hud.clock.hurry || undefined}><span>{hud.clock.label}</span>{hud.clock.time && <b>{hud.clock.time}</b>}</div>
        </div>
        {hud.boss && (
          <section className="cz-plate cz-nap" data-mood={hud.boss.mood} style={{ '--part': hud.boss.part } as CSSProperties}>
            <h3>거대 명훈카와<small>{MOOD_WORD[hud.boss.mood]}</small></h3>
            <div role="meter" aria-label="졸음" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(hud.boss.part * 100)}><i /></div>
            <p><span>졸음</span><b>{Math.floor(hud.boss.part * 100)}%</b></p>
          </section>
        )}
        <section className="cz-plate cz-folks" aria-label="사람">
          {groups.map((seats, side) => (
            <div key={side} className="cz-group" style={team ? { '--who': CRAZY_TEAM_COLORS[side as 0 | 1] } as CSSProperties : undefined}>
              {team && <h3>{CRAZY_TEAM_NAMES[side as 0 | 1]}{timed ? <b>{hud.sums![side]}</b> : <small>{hud.sums ? `목숨 ${hud.sums[side]}개` : `${seats.filter((seat) => hud.states[seat] !== 'out').length}명 남음`}</small>}</h3>}
              <ul>
                {seats.map((seat) => (
                  <li key={seat} data-state={hud.states[seat]} data-mine={mine.includes(seat) || undefined} title={stood.includes(seat) ? `${names[seat]} — 자리를 비워서 연습 상대가 잇고 있어요` : names[seat]} style={{ '--who': colorOf(seat), '--breath': hud.breath[seat] } as CSSProperties}>
                    <CrazyFace art={looks[seat].art} /><span>{names[seat]}</span>{stood.includes(seat) && hud.states[seat] !== 'out' && <small data-stood>비움</small>}<Standing hud={hud} seat={seat} goal={goal} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        {(hud.tips.length > 0 || watching) && (
          <div className="cz-aside" role="status">
            {hud.tips.map((tip) => <p key={tip} className="cz-note">{tip}</p>)}
            {watching && <button type="button" aria-pressed={fast} onClick={() => setFast(!fast)}><FastForward size={15} aria-hidden="true" />네 배로 빨리 감기<kbd>F</kbd></button>}
          </div>
        )}
      </div>

      <div className="cz-table" ref={table}>
        <div className="cz-frame" ref={frame}>
          <canvas ref={canvas} role="img" aria-label="놀이판" />
          {shout && <span key={shout} className="cz-shout" role="status" data-air={air ? true : undefined}>{shout}</span>}
          <div className="cz-strip" role="status">
            {phase === 'ready' && keys}
            {phase === 'play' && alerts.map((alert) => <p key={alert} data-alert>{alert}</p>)}
            {phase === 'play' && news.length > 0 && <p><Shirt size={15} aria-hidden="true" /><b>{news.map(crazyPieceName).join(' · ')}</b>새 치장이 열렸어요</p>}
            {phase === 'play' && taught && <p key={lesson}><CrazyIcon name={taught.art} /><b>{taught.name}</b>{taught.about}</p>}
          </div>
        </div>
      </div>

      <div className="cz-east">
        {hud.mine.map((one, pad) => <CrazyBag key={one.seat} one={one} keys={crazyKeyNames(people, pad)} name={people > 1 ? names[one.seat] : null} color={colorOf(one.seat)} />)}
        <span className="cz-spring" />
        <div className="cz-tools">
          <button type="button" className="cz-quiet" title={`${CRAZY_ANGLES[angle].name} 보기 — 누르거나 V 를 누르면 바뀌어요`} onClick={() => onPrefs({ ...prefs, angle: angle === 'a' ? 'b' : 'a' })}>각도 {angle.toUpperCase()}</button>
          <button type="button" className="cz-quiet" aria-label={muted ? '소리 켜기' : '소리 끄기'} title={muted ? '소리 켜기' : '소리 끄기'} onClick={() => onPrefs(flipSound(prefs))}>{muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
          {!online && <button type="button" className="cz-quiet" aria-pressed={panel} aria-label="규칙 조절판" title="규칙 조절판" onClick={() => onPrefs({ ...prefs, panel: !panel })}><SlidersHorizontal size={16} /></button>}
          <button type="button" className="cz-quiet" aria-disabled={phase === 'over' || undefined} aria-label={menu} title={`${menu} — Esc`} onClick={toggle}>{online ? <Menu size={16} /> : phase === 'paused' ? <Play size={16} /> : <Pause size={16} />}</button>
        </div>
      </div>

      {panel && (
        <CrazyTunePanel
          tune={tune} onTune={onTune} boss={hud.boss !== null} skill={skill} onSkill={onSkill} onRelease={toBoard}
          onGive={(items, times) => meddle((run) => run.give(items, times))} onRain={() => meddle((run) => run.rain())} onCloseIn={timed ? null : () => meddle((run) => run.closeIn())} onClose={() => { onPrefs({ ...prefs, panel: false }); toBoard(); }}
        />
      )}
      {held && (
        <div className="cz-cover" data-running={online ? true : undefined}>
          <div className="cz-card cz-pause" role="dialog" aria-labelledby="cz-held">
            <h2 id="cz-held">{online ? '판은 계속 돌고 있어요' : '잠깐 멈췄어요'}</h2>
            {online && <p className="cz-note">방으로 가면 내 자리는 연습 상대가 이어 해요. 끝나기 전이면 다시 돌아올 수 있어요.</p>}
            <div className="cz-rows">
              <button type="button" className="cz-prime" ref={resume} onClick={toggle}>이어 하기<kbd>Esc</kbd></button>
              {!online && <button type="button" onClick={again}>처음부터 다시</button>}
              <button type="button" onClick={onLeave}>방으로</button>
            </div>
            <label className="cz-volume">소리<input type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume} aria-label="소리 크기" onChange={(e) => onPrefs({ ...prefs, volume: Number(e.target.value), muted: Number(e.target.value) === 0 })} /></label>
            {keys}
          </div>
        </div>
      )}
      {over && <CrazyResult match={runner.current!.match} looks={looks} mine={mine} gained={gained} note={visitors > 0 ? '방에 동료가 들어와 있어요.' : undefined} onRoom={onLeave} onAgain={online || visitors > 0 ? undefined : again} />}
    </section>
  );
}
