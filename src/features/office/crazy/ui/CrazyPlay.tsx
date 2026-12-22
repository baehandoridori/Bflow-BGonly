/**
 * 판 화면(설계 §7.3): 가운데에 판, 둘레에 최소한의 정보. 판은 crazyRunner.ts 가 돌리고, 여기는 보일 것이 달라졌다는 말을 들을 때만 다시 그린다.
 *
 * 키는 창에서 먼저 받는다(capture). 멈춤 창과 결과 창이 떠 있는 동안 걷기 · 풍선 키는 판으로 가지 않는다. 다른 창으로 가면 저절로 멈춘다 —
 * 멈추면서 누르고 있던 키를 모두 뗀 것으로 하므로 돌아왔을 때 혼자 걷지 않는다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { ArrowLeft, FastForward, Pause, Play, RotateCcw, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { useMotionPref } from '@/hooks/useMotionPref';
import { createSeed } from '../../../playground/arcade/games/prng';
import { OfficeFocusPick, isOfficeShortcutChord } from '../../domain/officeInput';
import type { CrazySkill } from '../bots/brain';
import { CRAZY_TEAM_NAMES, crazyHud } from '../crazyHud';
import type { CrazyMine } from '../crazyHud';
import { crazyKeyNames, crazyOwnsKey, crazyPlayKey } from '../crazyKeys';
import type { CrazyKeyNames } from '../crazyKeys';
import type { CrazyPrefs } from '../crazyPrefs';
import { CrazyRunner } from '../crazyRunner';
import type { CrazyPhase } from '../crazyRunner';
import { CrazySound } from '../crazySound';
import { CRAZY_TEAM_COLORS, boardLayout } from '../render/CrazyBoard';
import type { CrazyLook } from '../render/CrazyBoard';
import { CRAZY_ANGLES, CRAZY_SEAT_COLORS } from '../render/crazyArt';
import type { CrazyArtKey } from '../render/crazyArt';
import { createCrazyMatch } from '../rules/create';
import type { CrazySetup } from '../rules/create';
import { CRAZY_MAPS } from '../rules/maps';
import { CRAZY_FIXED } from '../rules/tune';
import { CrazyFace, CrazyIcon } from './CrazyPixels';
import { CrazyResult } from './CrazyResult';
import { CrazyTunePanel } from './CrazyTunePanel';

export interface CrazyPlayProps {
  /** 판이 도는 동안에는 바뀌지 않는다. 새 판은 부르는 쪽이 key 를 바꿔 새로 연다. */
  setup: CrazySetup;
  looks: readonly CrazyLook[];
  /** 이 키보드로 하는 사람의 자리. 첫째가 왼쪽 키다. */
  mine: readonly number[];
  skill: CrazySkill;
  onSkill(skill: CrazySkill): void;
  prefs: CrazyPrefs;
  onPrefs(prefs: CrazyPrefs): void;
  /** 방으로 돌아간다(한 판 더 · 나가기). */
  onLeave(): void;
  /** 판이 끝난 순간(판마다 한 번). 이긴 편의 번호, 비기면 -1. */
  onDone(winner: number): void;
}

const IDLE_NET = { second: 0, minute: 0, minutesPerDay: null };
const STATE_WORD = { on: '', caught: '갇힘', out: '탈락', won: '승리' } as const;

export function CrazyPlay({ setup, looks, mine, skill, onSkill, prefs, onPrefs, onLeave, onDone }: CrazyPlayProps) {
  const root = useRef<HTMLElement>(null), table = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null), runner = useRef<CrazyRunner | null>(null), resume = useRef<HTMLButtonElement>(null), done = useRef(onDone);
  const names = useMemo(() => looks.map((look) => look.name), [looks]);
  const sound = useMemo(() => new CrazySound(), []), pick = useMemo(() => new OfficeFocusPick(), []);
  const [hud, setHud] = useState(() => crazyHud(createCrazyMatch(setup), mine, names));
  const [phase, setPhase] = useState<CrazyPhase>('ready');
  const [fast, setFast] = useState(false);
  const [shout, setShout] = useState<'ready' | 'go' | null>(null);
  const { reduce } = useMotionPref(), { angle, tune, volume, muted, panel } = prefs;

  useEffect(() => { done.current = onDone; }, [onDone]);

  // 판은 이 화면이 열릴 때 한 번 만든다.
  useEffect(() => {
    const run = new CrazyRunner({
      canvas: canvas.current!, setup, looks, mine, skill, sound, onHud: setHud, onPhase: setPhase,
      onOver: (winner) => done.current(winner),
    });
    runner.current = run;
    return () => { runner.current = null; run.dispose(); sound.dispose(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { sound.setLevel(muted ? 0 : volume); sound.wake(); }, [sound, muted, volume]);
  useEffect(() => { runner.current?.setTune(tune); }, [tune]);
  useEffect(() => { runner.current?.setSkill(skill); }, [skill]);
  useEffect(() => { if (runner.current) runner.current.reduce = reduce; }, [reduce]);
  useEffect(() => { if (runner.current) runner.current.fast = fast; }, [fast]);
  // 빨리 감기는 구경하는 동안만이다. 판이 끝나거나 처음부터 다시 하면 꺼진다.
  useEffect(() => { if (!hud.watching) setFast(false); }, [hud.watching]);

  // 판의 비율을 지키며 칸에 꽉 차게.
  useEffect(() => {
    const area = table.current!, box = frame.current!, { w, h } = boardLayout(angle);
    const fit = () => {
      const width = Math.floor(Math.min(area.clientWidth, (area.clientHeight * w) / h));
      Object.assign(box.style, { width: `${width}px`, height: `${Math.round((width * h) / w)}px` });
      runner.current?.resize(width);
    };
    runner.current?.setAngle(angle);
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(area);
    return () => watch.disconnect();
  }, [angle]);

  const toBoard = useCallback(() => { root.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { if (phase === 'paused') resume.current?.focus({ preventScroll: true }); else if (phase === 'ready') toBoard(); }, [phase, toBoard]);
  useEffect(() => {
    setShout(phase === 'ready' ? 'ready' : phase === 'play' ? 'go' : null);
    if (phase !== 'play') return undefined;
    const timer = setTimeout(() => setShout(null), 650);
    return () => clearTimeout(timer);
  }, [phase]);

  // 다른 창으로 가거나 창이 가려지면 멈춘다.
  useEffect(() => {
    const away = () => runner.current?.pause(), hidden = () => { if (document.hidden) away(); };
    window.addEventListener('blur', away); document.addEventListener('visibilitychange', hidden);
    return () => { window.removeEventListener('blur', away); document.removeEventListener('visibilitychange', hidden); };
  }, []);

  const again = () => runner.current?.restart(createSeed());
  const toggle = () => { if (phase === 'paused') runner.current?.resume(); else runner.current?.pause(); };

  /** 받은 키면 참. */
  const press = (code: string, repeat: boolean): boolean => {
    const key = crazyPlayKey(code, phase, hud.watching);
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

  const report = useCallback(() => runner.current?.net.report() ?? IDLE_NET, []);
  const team = setup.mode === 'team', groups = team ? ([0, 1] as const).map((side) => setup.players.flatMap((p, seat) => (p.team === side ? [seat] : []))) : [setup.players.map((_, seat) => seat)];
  const people = mine.length;

  return (
    <section className="cz-screen cz-play" data-tuner={panel || undefined} aria-label="미친놈들 아케이드" tabIndex={-1} ref={root} onPointerDown={() => sound.wake()}>
      <header className="cz-top">
        <button type="button" onClick={onLeave}><ArrowLeft size={15} aria-hidden="true" />방으로</button>
        <div className="cz-title"><b>미친놈들 아케이드</b><span>{team ? '팀전' : '개인전'} · {CRAZY_MAPS[setup.map].name}</span></div>
        <div className="cz-clock" data-hurry={hud.clock.hurry || undefined}><small>{hud.clock.label}</small>{hud.clock.time && <b>{hud.clock.time}</b>}</div>
        <div className="cz-tools">
          <div className="cz-seg" role="group" aria-label="보는 각도">
            {(['a', 'b'] as const).map((id) => (
              <button key={id} type="button" aria-pressed={angle === id} title={`${CRAZY_ANGLES[id].name} 보기 — V 로도 바꿔요`} onClick={() => onPrefs({ ...prefs, angle: id })}>{id.toUpperCase()} {CRAZY_ANGLES[id].name}</button>
            ))}
          </div>
          <div className="cz-volume">
            <button type="button" className="cz-square" aria-label={muted ? '소리 켜기' : '소리 끄기'} title={muted ? '소리 켜기' : '소리 끄기'} onClick={() => onPrefs({ ...prefs, muted: !muted })}>{muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
            <input type="range" min={0.05} max={1} step={0.05} value={volume} aria-label="소리 크기" title="소리 크기" onChange={(e) => onPrefs({ ...prefs, volume: Number(e.target.value), muted: false })} onPointerUp={toBoard} />
          </div>
          <button type="button" className="cz-hold" aria-disabled={phase === 'over' || undefined} title="Esc 로도 멈춰요" onClick={toggle}>{phase === 'paused' ? <><Play size={14} aria-hidden="true" />이어 하기</> : <><Pause size={14} aria-hidden="true" />멈춤</>}</button>
          <button type="button" aria-pressed={panel} onClick={() => onPrefs({ ...prefs, panel: !panel })}><SlidersHorizontal size={14} aria-hidden="true" />조절판</button>
        </div>
      </header>

      <div className="cz-side">
        <section className="cz-people" aria-label="사람">
          {groups.map((seats, side) => (
            <div key={side} className="cz-group">
              {team && <h3 style={{ '--who': CRAZY_TEAM_COLORS[side as 0 | 1] } as CSSProperties}><i />{CRAZY_TEAM_NAMES[side as 0 | 1]}</h3>}
              <ul>
                {seats.map((seat) => (
                  <li key={seat} data-state={hud.states[seat]} data-mine={mine.includes(seat) || undefined} title={names[seat]} style={{ '--who': team ? CRAZY_TEAM_COLORS[side as 0 | 1] : CRAZY_SEAT_COLORS[seat] } as CSSProperties}>
                    <CrazyFace art={looks[seat].art} /><span>{names[seat]}</span>{STATE_WORD[hud.states[seat]] && <small>{STATE_WORD[hud.states[seat]]}</small>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        {hud.mine.map((one, pad) => <Bag key={one.seat} one={one} keys={crazyKeyNames(people, pad)} name={people > 1 ? names[one.seat] : null} />)}
      </div>

      <div className="cz-stage">
        <div className="cz-table" ref={table}>
          <div className="cz-frame" ref={frame}>
            <canvas ref={canvas} role="img" aria-label="놀이판" />
            {shout && <span key={shout} className="cz-shout" data-go={shout === 'go' || undefined} role="status">{shout === 'go' ? '시작!' : '준비!'}</span>}
          </div>
        </div>
        <footer className="cz-foot">
          <div role="status">{hud.tips.map((tip) => <p key={tip} className="cz-tip">{tip}</p>)}</div>
          {hud.watching && <button type="button" aria-pressed={fast} onClick={() => setFast(!fast)}><FastForward size={15} aria-hidden="true" />빨리 감기 ×4<kbd>F</kbd></button>}
          {hud.tips.length === 0 && !hud.watching && mine.map((seat, pad) => <KeyHelp key={seat} keys={crazyKeyNames(people, pad)} name={people > 1 ? names[seat] : null} />)}
        </footer>
        {phase === 'paused' && (
          <div className="cz-cover">
            <div className="cz-card" role="dialog" aria-label="잠깐 멈췄어요">
              <h2>잠깐 멈췄어요</h2>
              <p>다른 창에 다녀와도 저절로 멈춰요.</p>
              <div className="cz-buttons cz-column">
                <button type="button" className="cz-prime" ref={resume} onClick={toggle}><Play size={15} aria-hidden="true" />이어 하기<kbd>Esc</kbd></button>
                <button type="button" onClick={again}><RotateCcw size={15} aria-hidden="true" />처음부터 다시</button>
                <button type="button" onClick={onLeave}><ArrowLeft size={15} aria-hidden="true" />방으로</button>
              </div>
            </div>
          </div>
        )}
        {phase === 'over' && <CrazyResult match={runner.current!.match} looks={looks} mine={mine} onRoom={onLeave} onAgain={again} />}
      </div>

      {panel && (
        <CrazyTunePanel
          tune={tune} onTune={(next) => onPrefs({ ...prefs, tune: next })} skill={skill} onSkill={onSkill} report={report} onRelease={toBoard}
          onGive={(items, times) => runner.current?.give(items, times)} onCloseIn={() => runner.current?.closeIn()} onClose={() => { onPrefs({ ...prefs, panel: false }); toBoard(); }}
        />
      )}
    </section>
  );
}

/** 키보드에 적힌 글자. 점 하나로는 알아보기 어려운 셋은 자판처럼 위 글자도 적는다. */
const CAPS: Readonly<Record<string, string>> = { '/': '/ ?', '.': '. >', ',': ', <' };
export const KeyCap = ({ name }: { name: string }) => <kbd>{CAPS[name] ?? name}</kbd>;
const most = (have: number, limit: number) => (have >= limit ? '최대' : undefined);

/** 한 사람이 가진 것. 둘이 하면 이름을 달고 좁게 선다. */
function Bag({ one, keys, name }: { one: CrazyMine; keys: CrazyKeyNames; name: string | null }) {
  const small = name !== null, locked = one.poops > 0 && one.lock > 0;
  const rows: readonly { art: CrazyArtKey; label: string; value: string; note?: string; use?: string; empty?: boolean }[] = [
    { art: 'beaker', label: '방귀 길이', value: `${one.reach}칸`, note: most(one.reach, CRAZY_FIXED.maxReach) },
    { art: 'potato', label: '풍선', value: `${one.cap}개`, note: most(one.cap, CRAZY_FIXED.maxCap), use: keys.drop },
    { art: 'slipper', label: '슬리퍼', value: `${one.slippers}개`, note: most(one.slippers, CRAZY_FIXED.maxSlippers), empty: one.slippers === 0 },
    // 처음 얼마 동안은 던질 수 없다. 그동안은 남은 초를 센다.
    { art: 'poopItem', label: '응가', value: locked && small ? `${one.lock}초` : `${one.poops}개`, note: locked ? `${one.lock}초 뒤부터` : most(one.poops, CRAZY_FIXED.maxPoops), use: keys.toss, empty: one.poops === 0 || locked },
    ...(one.kit === 'spray' || one.kit === 'mask' ? [{ art: one.kit, label: one.kit === 'spray' ? '방향제' : '마스크', value: '1개', use: one.kit === 'spray' ? keys.use : undefined }] : []),
  ];
  return (
    <section className="cz-bag" data-small={small || undefined} aria-label={name === null ? '내 아이템' : `${name}의 아이템`}>
      <h3>{name ?? '내 아이템'}</h3>
      <ul>
        {rows.map(({ art, label, value, note, use, empty }) => (
          <li key={art} data-empty={empty || undefined} title={`${label} ${value}${note ? ` (${note})` : ''}`}>
            <CrazyIcon name={art} /><span>{label}</span><b>{value}</b>{note && <em>{note}</em>}{use && <KeyCap name={use} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 키 안내 한 줄. 방(CrazyRoom.tsx)에서도 보인다. */
export function KeyHelp({ keys, name }: { keys: CrazyKeyNames; name: string | null }) {
  return (
    <p className="cz-keys">
      {name && <b>{name}</b>}
      <span><KeyCap name={keys.walk} />걷기</span><span><KeyCap name={keys.drop} />방귀풍선</span><span><KeyCap name={keys.toss} />응가 — 꾹 누르면 멀리</span><span><KeyCap name={keys.use} />비상용</span>
    </p>
  );
}
