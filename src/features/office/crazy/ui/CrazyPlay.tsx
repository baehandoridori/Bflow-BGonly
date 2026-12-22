/**
 * 판 화면(설계 §7.3): 왼쪽에 판을 크게, 오른쪽 한 칸에 시간 · 사람 · 내 아이템 · 단추. 판은 crazyRunner.ts 가 돌리고, 여기는 보일 것이 달라졌다는 말을 들을 때만 다시 그린다.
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
import { boardLayout } from '../render/CrazyBoard';
import type { CrazyLook } from '../render/CrazyBoard';
import { CRAZY_ANGLES, CRAZY_SEAT_COLORS, CRAZY_TEAM_COLORS } from '../render/crazyArt';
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
    const area = table.current!, box = frame.current!, { w, h } = boardLayout(angle, CRAZY_MAPS[setup.map]);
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
  }, [angle, setup.map]);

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

  const tips = hud.tips.map((tip) => <p key={tip} className="cz-tip">{tip}</p>);
  return (
    <section className="cz-screen cz-play" data-tuner={panel || undefined} aria-label="미친놈들 아케이드" tabIndex={-1} ref={root} onPointerDown={() => sound.wake()}>
      <div className="cz-stage">
        <div className="cz-table" ref={table}>
          <div className="cz-frame" ref={frame}>
            <canvas ref={canvas} role="img" aria-label="놀이판" />
            {shout && <span key={shout} className="cz-shout" data-go={shout === 'go' || undefined} role="status">{shout === 'go' ? '시작!' : '준비!'}</span>}
            <div className="cz-strip" role="status" data-low={hud.mine.some(({ state }) => state === 'out') || undefined}>
              {phase === 'ready' ? mine.map((seat, pad) => <KeyHelp key={seat} keys={crazyKeyNames(people, pad)} name={people > 1 ? names[seat] : null} />) : tips}
              {hud.watching && <button type="button" aria-pressed={fast} onClick={() => setFast(!fast)}><FastForward size={15} aria-hidden="true" />빨리 감기 ×4<kbd>F</kbd></button>}
            </div>
          </div>
        </div>
        {phase === 'paused' && (
          <div className="cz-cover">
            <div className="cz-card" role="dialog" aria-label="잠깐 멈췄어요">
              <h2>잠깐 멈췄어요</h2>
              <p>다른 창에 다녀와도 저절로 멈춰요.</p>
              {mine.map((seat, pad) => <KeyHelp key={seat} keys={crazyKeyNames(people, pad)} name={people > 1 ? names[seat] : null} />)}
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

      <div className="cz-side">
        <header className="cz-logo"><b>미친놈들 아케이드</b><span>{team ? '팀전' : '개인전'} · {CRAZY_MAPS[setup.map].name}</span></header>
        <div className="cz-panel cz-clock" data-hurry={hud.clock.hurry || undefined}><small>{hud.clock.label}</small>{hud.clock.time && <b>{hud.clock.time}</b>}</div>
        <section className="cz-panel cz-people" aria-label="사람">
          {groups.map((seats, side) => (
            <div key={side} className="cz-group" data-team={team || undefined} style={team ? { '--who': CRAZY_TEAM_COLORS[side as 0 | 1] } as CSSProperties : undefined}>
              {team && <h3>{CRAZY_TEAM_NAMES[side as 0 | 1]}<small>{seats.filter((seat) => hud.states[seat] !== 'out').length}명 남음</small></h3>}
              <ul>
                {seats.map((seat) => (
                  <li key={seat} data-state={hud.states[seat]} data-mine={mine.includes(seat) || undefined} title={names[seat]} style={team ? undefined : { '--who': CRAZY_SEAT_COLORS[seat] } as CSSProperties}>
                    <CrazyFace art={looks[seat].art} /><span>{names[seat]}</span>{STATE_WORD[hud.states[seat]] && <small>{STATE_WORD[hud.states[seat]]}</small>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        {hud.mine.map((one, pad) => <Bag key={one.seat} one={one} keys={crazyKeyNames(people, pad)} name={people > 1 ? names[one.seat] : null} color={team ? CRAZY_TEAM_COLORS[setup.players[one.seat].team] : CRAZY_SEAT_COLORS[one.seat]} />)}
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
          <button type="button" aria-pressed={panel} onClick={() => onPrefs({ ...prefs, panel: !panel })}><SlidersHorizontal size={14} aria-hidden="true" />조절판</button>
          <button type="button" onClick={onLeave}><ArrowLeft size={15} aria-hidden="true" />방으로</button>
          <button type="button" className="cz-hold" aria-disabled={phase === 'over' || undefined} title="Esc 로도 멈춰요" onClick={toggle}>{phase === 'paused' ? <><Play size={14} aria-hidden="true" />이어 하기</> : <><Pause size={14} aria-hidden="true" />멈춤</>}</button>
        </div>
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

interface SlotProps {
  art: CrazyArtKey;
  /** 칸 아래의 이름과, 마우스를 올렸을 때의 설명. */
  label: string;
  title: string;
  /** 오른쪽 아래의 숫자. 늘어나면 그림이 통 튄다. */
  count: number;
  /** 숫자 대신 적을 글(최대 · 남은 초). */
  text?: string;
  /** 쓰는 키. */
  use?: string;
  /** 쓸 수 없는 것(없거나 아직 잠긴 것)은 흐리게. */
  dim?: boolean;
  full?: boolean;
}

/** 아이템 한 칸. */
function Slot({ art, label, title, count, text, use, dim, full }: SlotProps) {
  const before = useRef(count), [pops, setPops] = useState(0);
  useEffect(() => { if (count > before.current) setPops((n) => n + 1); before.current = count; }, [count]);
  return (
    <li className="cz-slot" data-dim={dim || undefined} data-full={full || undefined} title={title}>
      <span key={pops} className="cz-slot-art" data-pop={pops > 0 || undefined}><CrazyIcon name={art} /></span>
      {use && <KeyCap name={use} />}
      {(text || count > 0) && <b data-long={text ? true : undefined}>{text ?? count}</b>}
      <small>{label}{full && ' 최대'}</small>
    </li>
  );
}

/** 한 사람이 가진 것: 위 줄은 몸에 밴 것(길이 · 풍선 · 속도), 아래 줄은 쓰는 것(응가 · 비상용 · 탈것). 둘이 하면 이름을 달고 한 줄로 좁게 선다. */
function Bag({ one, keys, name, color }: { one: CrazyMine; keys: CrazyKeyNames; name: string | null; color: string }) {
  const { reach, cap, slippers, poops, lock, kit, ride } = one, { maxReach, maxCap, maxSlippers, maxPoops } = CRAZY_FIXED, locked = poops > 0 && lock > 0, spare = kit === 'spray' || kit === 'mask' ? kit : null;
  return (
    <section className="cz-panel cz-bag" data-small={name !== null || undefined} aria-label={name === null ? '내 아이템' : `${name}의 아이템`} style={{ '--who': color } as CSSProperties}>
      <h3>{name ?? '내 아이템'}</h3>
      <ul>
        <Slot art="beaker" label="길이" title={`방귀 길이 ${reach}칸`} count={reach} full={reach >= maxReach} />
        <Slot art="potato" label="풍선" title={`한꺼번에 놓을 수 있는 풍선 ${cap}개`} count={cap} full={cap >= maxCap} use={keys.drop} />
        <Slot art="slipper" label="속도" title={`슬리퍼 ${slippers}개`} count={slippers} full={slippers >= maxSlippers} dim={slippers === 0} />
        {/* 처음 얼마 동안은 던질 수 없다. 그동안은 남은 초를 센다. */}
        <Slot art="poopItem" label="응가" title={locked ? `응가 ${poops}개 — ${lock}초 뒤부터 던질 수 있어요` : `응가 ${poops}개`} count={poops} text={locked ? `${lock}초` : undefined} full={poops >= maxPoops} dim={poops === 0 || locked} use={keys.toss} />
        <Slot art={spare ?? 'spray'} label={spare === 'mask' ? '마스크' : spare === 'spray' ? '방향제' : '비상용'} title={spare === 'mask' ? '마스크: 처음 닿은 방귀를 저절로 막아요' : spare === 'spray' ? `방향제: 갇혔을 때 ${keys.use} 를 눌러요` : '비상용이 없어요'} count={spare ? 1 : 0} dim={!spare} use={spare === 'spray' ? keys.use : undefined} />
        <Slot art={ride === 2 ? 'pirate' : 'mh'} label={ride === 2 ? '해적' : ride ? '명훈카와' : '탈것'} title={ride ? '타고 있는 동안은 방귀에 한 번 맞아도 살아요' : '탈것이 없어요'} count={ride ? 1 : 0} dim={!ride} />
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
