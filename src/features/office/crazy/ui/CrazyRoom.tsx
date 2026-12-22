/**
 * 방 화면(설계 §7.2): 여덟 자리 · 맵과 방식 · 비상용 · 준비 · 채팅. 무엇이 되고 안 되는지는 crazyRoom.ts 가 정하고, 여기는 그리고 때를 잰다
 * (연습 상대가 하나씩 준비하는 때 · 3 · 2 · 1 · 머리 위 말이 사라지는 때). 채팅은 이 방 안에만 있고 어디로도 보내지 않는다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { ArrowLeft, DoorClosed, Plus, SendHorizontal, UserRoundPlus, Volume2, VolumeX, X } from 'lucide-react';
import { OfficeFocusPick, isOfficeShortcutChord, isOfficeTextEntry } from '../../domain/officeInput';
import { officeArtShown } from '../../domain/officeSprite';
import type { OfficeArt } from '../../domain/officeSprite';
import type { CrazySkill } from '../bots/brain';
import { CRAZY_TEAM_NAMES } from '../crazyHud';
import { crazyKeyNames, crazyOwnsKey } from '../crazyKeys';
import type { CrazyKeyNames } from '../crazyKeys';
import type { CrazyPrefs } from '../crazyPrefs';
import { crazyBlocked, crazyEntry, crazyNext, crazyReady, crazyTalk } from '../crazyRoom';
import type { CrazyLine, CrazyRoom, CrazyRoomAction, CrazySeat } from '../crazyRoom';
import { CrazySound } from '../crazySound';
import { CRAZY_SEAT_COLORS, CRAZY_TEAM_COLORS } from '../render/crazyArt';
import type { CrazyArtKey } from '../render/crazyArt';
import { CRAZY_MAPS } from '../rules/maps';
import type { CrazyKit, CrazyMapId, CrazyMode } from '../rules/types';
import { CrazyIcon, CrazyMapPhoto, CrazyMapPicture, CrazyPixels } from './CrazyPixels';
import { KeyCap, KeyHelp } from './CrazyPlay';
import { CRAZY_SKILL_NAMES } from './CrazyTunePanel';

/** 3 · 2 · 1 의 간격과 머리 위 말이 떠 있는 시간(ms). */
const COUNT = 650, BUBBLE = 4200;
const MODES: readonly { id: CrazyMode; name: string; hint: string }[] = [
  { id: 'solo', name: '개인전', hint: '끝까지 혼자 버티면 이겨요. 구해 줄 사람은 없어요.' },
  { id: 'team', name: '팀전', hint: '갇힌 우리 팀에 닿으면 살려 줘요. 우리 팀 방귀에도 갇혀요.' },
];
const KITS: readonly { id: CrazyKit; name: string; art: CrazyArtKey; hint: string }[] = [
  { id: 'spray', name: '방향제', art: 'spray', hint: '갇혔을 때 뿌리면 혼자 빠져나와요' },
  { id: 'mask', name: '마스크', art: 'mask', hint: '처음 닿은 방귀를 저절로 막아요' },
  { id: 'poop', name: '응가 2개', art: 'poopItem', hint: '응가 두 개를 들고 시작해요' },
];
const SKILLS = CRAZY_SKILL_NAMES.map((name, i) => ({ id: i as CrazySkill, name }));
const kitOf = (kit: CrazyKit) => KITS.find(({ id }) => id === kit);

export interface CrazyRoomScreenProps {
  room: CrazyRoom;
  change(action: CrazyRoomAction): void;
  artOf(look: number): OfficeArt;
  /** 판을 하고 돌아왔는지. 연습 상대의 첫마디가 달라진다. */
  back: boolean;
  prefs: CrazyPrefs;
  onPrefs(prefs: CrazyPrefs): void;
  onStart(): void;
  onLeave(): void;
}

export function CrazyRoomScreen({ room, change, artOf, back, prefs, onPrefs, onStart, onLeave }: CrazyRoomScreenProps) {
  const root = useRef<HTMLElement>(null), body = useRef<HTMLDivElement>(null), log = useRef<HTMLOListElement>(null), field = useRef<HTMLInputElement>(null), out = useRef<HTMLButtonElement>(null);
  const sound = useMemo(() => new CrazySound(), []), pick = useMemo(() => new OfficeFocusPick(), []);
  const [count, setCount] = useState(0), [draft, setDraft] = useState(''), [leaving, setLeaving] = useState(false);
  const [aloud, setAloud] = useState<readonly CrazyLine[]>([]);
  const { muted, volume } = prefs, blocked = crazyBlocked(room), ready = crazyReady(room), next = crazyNext(room, leaving), { people } = crazyEntry(room), team = room.mode === 'team';
  const seatsOf = (kind: CrazySeat['kind']) => room.seats.flatMap((seat, at) => (seat?.kind === kind ? [at] : []));
  const mine = [...seatsOf('me'), ...seatsOf('guest')], bots = seatsOf('bot');

  useEffect(() => { root.current?.focus({ preventScroll: true }); return () => sound.dispose(); }, [sound]);
  useEffect(() => { sound.setLevel(muted ? 0 : volume); }, [sound, muted, volume]);

  // 사람이 모두 준비하면 연습 상대가 하나씩 따라 준비한다.
  useEffect(() => {
    if (next.bot < 0) return undefined;
    const timer = setTimeout(() => change({ type: 'ready', at: next.bot }), 160 + Math.random() * 320);
    return () => clearTimeout(timer);
  }, [next.bot, change]);

  // 모두 준비했으면 3 · 2 · 1. 그 사이에 준비를 풀거나 나가려 하면 멈춘다.
  const start = useRef(onStart);
  useEffect(() => { start.current = onStart; });
  useEffect(() => {
    if (!next.count) return undefined;
    let left = 3;
    const tick = () => {
      if (left === 0) { start.current(); return; }
      setCount(left); sound.start(0); left -= 1;
    };
    tick();
    const timer = setInterval(tick, COUNT);
    return () => { clearInterval(timer); setCount(0); };
  }, [next.count, sound]);

  // 새로 나온 말은 머리 위에도 잠깐 띄운다. 방에 들어오기 전의 말은 채팅 줄에만 있다.
  const heard = useRef(room.said);
  useEffect(() => {
    const fresh = room.chat.filter((line) => line.id >= heard.current && line.at !== null);
    heard.current = room.said;
    if (fresh.length === 0) return;
    setAloud((old) => [...old, ...fresh]);
    setTimeout(() => setAloud((old) => old.filter((line) => !fresh.includes(line))), BUBBLE);
  }, [room.chat, room.said]);

  // 옆 사람이 들어오면 채팅 칸이 낮아진다. 그때도 마지막 말이 보이게.
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [room.chat, mine.length]);

  // 연습 상대의 말: 들어왔을 때 한마디, 내가 말하면 가끔 대꾸.
  const crowd = useRef(bots);
  useEffect(() => { crowd.current = bots; });
  const chatter = useCallback((kind: Parameters<typeof crazyTalk>[0]) => {
    const list = crowd.current;
    if (list.length > 0) change({ type: 'say', at: list[Math.floor(Math.random() * list.length)], text: crazyTalk(kind, Math.random()) });
  }, [change]);
  useEffect(() => {
    const timer = setTimeout(() => chatter(back ? 'after' : 'hello'), 900);
    return () => clearTimeout(timer);
  }, [chatter, back]);
  const say = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    change({ type: 'say', at: mine[0], text: draft });
    setDraft('');
    if (Math.random() < 0.6) setTimeout(() => chatter('reply'), 600 + Math.random() * 1100);
  };

  useEffect(() => { body.current!.inert = leaving; if (leaving) out.current?.focus(); else root.current?.focus({ preventScroll: true }); }, [leaving]);

  const getReady = (pad: number) => { if (!blocked) change({ type: 'ready', at: mine[pad] }); };
  /** 받은 키면 참. 풍선 키가 준비다 — 둘이면 저마다 자기 키로 준비한다. */
  const press = (code: string, at: HTMLElement | null): boolean => {
    if (code === 'Escape') { if (isOfficeTextEntry(at)) root.current?.focus({ preventScroll: true }); else setLeaving(!leaving); return true; }
    if (leaving || !crazyOwnsKey(code, at, pick.byKeyboard(at))) return false;
    if (code === 'Space') getReady(0);
    else if (code === 'Slash' && mine.length > 1) getReady(1);
    else if (code === 'Enter' || code === 'NumpadEnter') field.current?.focus();
    else return false;
    return true;
  };
  const latest = useRef(press);
  useEffect(() => { latest.current = press; });
  useEffect(() => {
    const focused = (e: FocusEvent) => pick.enter(e.target as HTMLElement);
    const down = (e: KeyboardEvent) => {
      sound.wake();
      // 한글을 조합하는 중의 키는 글자 칸의 것이다.
      if (e.isComposing || e.keyCode === 229 || isOfficeShortcutChord(e)) return;
      const at = document.activeElement as HTMLElement | null;
      // 누르고 있어 되풀이된 것은 세지 않는다(글자 칸에서는 글자가 이어져야 하니 그대로 둔다).
      if (e.repeat ? isOfficeTextEntry(at) : !latest.current(e.code, at)) return;
      e.preventDefault(); e.stopImmediatePropagation();
    };
    document.addEventListener('focusin', focused); window.addEventListener('keydown', down, true);
    return () => { document.removeEventListener('focusin', focused); window.removeEventListener('keydown', down, true); };
  }, [pick, sound]);

  const colorOf = (seat: CrazySeat) => (team ? CRAZY_TEAM_COLORS[seat.team] : CRAZY_SEAT_COLORS[people.indexOf(seat)]);
  return (
    <section className="cz-screen" aria-label="미친놈들 아케이드 방" tabIndex={-1} ref={root} onPointerDown={() => sound.wake()}>
      <div className="cz-room" ref={body}>
        <header className="cz-top">
          <button type="button" onClick={() => setLeaving(true)}><ArrowLeft size={15} aria-hidden="true" />로비로</button>
          <div className="cz-logo"><b>{room.title}</b><span>미친놈들 아케이드 · {people.length}/{room.max}명</span></div>
          <button type="button" className="cz-square" aria-label={muted ? '소리 켜기' : '소리 끄기'} title={muted ? '소리 켜기' : '소리 끄기'} onClick={() => onPrefs({ ...prefs, muted: !muted })}>{muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
        </header>

        <div className="cz-lounge">
          <ol className="cz-seats" aria-label="자리">
            {room.seats.map((seat, at) => (
              <Seat
                key={at} seat={seat} at={at} open={at < room.max} team={team} change={change} color={seat ? colorOf(seat) : ''} px={seat && officeArtShown(artOf(seat.look)).D}
                line={seat ? aloud.filter((line) => line.at === at && line.name === seat.name).pop() : undefined}
              />
            ))}
          </ol>
          {count > 0 && <div className="cz-count" role="status" key={count}>{count}</div>}
        </div>

        <section className="cz-panel cz-chat" aria-label="방 채팅">
          <ol ref={log} role="log">
            {room.chat.length === 0 && <li className="cz-hint">이 방에서만 보이는 채팅이에요. 사무실에는 보이지 않아요.</li>}
            {room.chat.map(({ id, at, name, text }) => <li key={id} data-notice={at === null || undefined}>{at !== null && <b>{name}</b>}<span>{text}</span></li>)}
          </ol>
          <form onSubmit={say}>
            <input ref={field} value={draft} maxLength={80} onChange={(e) => setDraft(e.target.value)} placeholder="Enter 로 채팅" aria-label="방 채팅에 쓸 말" />
            <button type="submit" className="cz-square" aria-label="보내기" title="보내기"><SendHorizontal size={15} /></button>
          </form>
        </section>
        <div className="cz-gears">
          {mine.map((at, pad) => <Gear key={at} seat={room.seats[at]!} at={at} keys={crazyKeyNames(mine.length, pad)} shared={mine.length > 1} change={change} />)}
        </div>

        <aside className="cz-rules" aria-label="고르기">
          <section className="cz-panel cz-mapbox" aria-label="맵">
            <div className="cz-photo"><CrazyMapPhoto map={room.map} /><p><b>{CRAZY_MAPS[room.map].name}</b><span>{CRAZY_MAPS[room.map].hint}</span></p></div>
            <div className="cz-maps" role="group" aria-label="맵 고르기">
              {(Object.keys(CRAZY_MAPS) as CrazyMapId[]).map((id) => (
                <button key={id} type="button" aria-pressed={room.map === id} title={`${CRAZY_MAPS[id].name} — ${CRAZY_MAPS[id].hint}`} onClick={() => change({ type: 'map', map: id })}><CrazyMapPicture map={id} /><span>{CRAZY_MAPS[id].short}</span></button>
              ))}
            </div>
          </section>
          <section className="cz-panel cz-options" aria-label="규칙">
            <Choice label="방식" hint={MODES.find(({ id }) => id === room.mode)!.hint} options={MODES} value={room.mode} onPick={(mode) => change({ type: 'mode', mode })} />
            <Choice label="연습 상대" options={SKILLS} value={room.skill} onPick={(skill) => change({ type: 'skill', skill })} />
            {mine.length < 2 && <button type="button" className="cz-beside" onClick={() => change({ type: 'guest' })}><UserRoundPlus size={16} aria-hidden="true" />옆 사람 넣기<small>한 키보드로 둘이</small></button>}
          </section>
          <div className="cz-gos">
            {mine.map((at, pad) => {
              const { ready: set, name } = room.seats[at]!;
              return <button key={at} type="button" className="cz-go" data-set={set || undefined} aria-disabled={blocked !== null || undefined} onClick={() => getReady(pad)}><span>{mine.length > 1 && <small>{name}</small>}{set ? '준비 풀기' : '준비'}</span><KeyCap name={crazyKeyNames(mine.length, pad).drop} /></button>;
            })}
            <p role="status">{blocked ?? (count > 0 ? '곧 시작해요. 준비를 풀면 멈춰요.' : ready.people ? '연습 상대가 준비하고 있어요.' : mine.length > 1 ? '두 사람이 모두 준비하면 시작해요.' : '준비하면 시작해요.')}</p>
          </div>
        </aside>
      </div>
      {leaving && (
        <div className="cz-cover">
          <div className="cz-card" role="dialog" aria-modal="true" aria-label="로비로 나갈까요?">
            <h2>로비로 나갈까요?</h2>
            <p>이 방의 채팅과 이긴 횟수는 남지 않아요.</p>
            <div className="cz-buttons">
              <button type="button" onClick={() => setLeaving(false)}>계속 있기</button>
              <button type="button" className="cz-prime" ref={out} onClick={onLeave}>나가기</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

interface SeatProps {
  seat: CrazySeat | null;
  at: number;
  open: boolean;
  team: boolean;
  color: string;
  px: ReturnType<typeof officeArtShown>['D'] | null;
  line: CrazyLine | undefined;
  change(action: CrazyRoomAction): void;
}

function Seat({ seat, at, open, team, color, px, line, change }: SeatProps) {
  if (!seat || !px) {
    return (
      <li className="cz-seat" data-empty={open ? 'open' : 'closed'}>
        {open
          ? <button type="button" onClick={() => change({ type: 'bot', at })}><Plus size={15} aria-hidden="true" />연습 상대</button>
          : <button type="button" onClick={() => change({ type: 'open', at })}><DoorClosed size={15} aria-hidden="true" />자리 열기</button>}
      </li>
    );
  }
  const { kind, name, kit, wins, ready } = seat, gear = kitOf(kit);
  return (
    <li className="cz-seat" data-ready={ready || undefined} data-mine={kind !== 'bot' || undefined} style={{ '--who': color } as CSSProperties}>
      <div className="cz-seat-top">
        {team && <button type="button" className="cz-side-chip" onClick={() => change({ type: 'team', at })} title="누르면 팀이 바뀌어요" aria-label={`${name} — ${CRAZY_TEAM_NAMES[seat.team]}, 팀 바꾸기`}>{CRAZY_TEAM_NAMES[seat.team]}</button>}
        {wins > 0 && <small>{wins}승</small>}
        {kind !== 'me' && <button type="button" className="cz-close" aria-label={`${name} 빼기`} title={`${name} 빼기`} onClick={() => change({ type: 'leave', at })}><X size={14} /></button>}
      </div>
      <div className="cz-stand">
        <CrazyPixels key={ready ? 'hop' : 'rest'} px={px} className="cz-doll" />
        {ready && <strong>준비!</strong>}
        {line && <p className="cz-say" key={line.id}>{line.text}</p>}
      </div>
      <div className="cz-name">{gear && <span title={gear.name}><CrazyIcon name={gear.art} /></span>}<b title={name}>{name}</b>{kind === 'me' && <small>나</small>}</div>
    </li>
  );
}

interface GearProps { seat: CrazySeat; at: number; keys: CrazyKeyNames; shared: boolean; change(action: CrazyRoomAction): void }

/** 한 사람의 비상용 고르기와 키 안내. */
function Gear({ seat, at, keys, shared, change }: GearProps) {
  return (
    <section className="cz-panel cz-gear" data-shared={shared || undefined} aria-label={shared ? `${seat.name}의 비상용` : '비상용'}>
      <h3>{shared ? seat.name : '비상용'}<small>{shared ? kitOf(seat.kit)?.hint : '하나를 골라 들고 시작해요'}</small></h3>
      <div className="cz-kits" role="group" aria-label="비상용 고르기">
        {KITS.map(({ id, name, art, hint }) => (
          <button key={id} type="button" aria-pressed={seat.kit === id} title={hint} onClick={() => change({ type: 'kit', at, kit: id })}><CrazyIcon name={art} /><b>{name}</b>{!shared && <small>{hint}</small>}</button>
        ))}
      </div>
      <KeyHelp keys={keys} name={null} />
    </section>
  );
}

interface ChoiceProps<T> { label: string; hint?: string; options: readonly { id: T; name: string }[]; value: T; onPick(value: T): void }

/** 이름 하나와 나란한 단추들. */
function Choice<T extends string | number>({ label, hint, options, value, onPick }: ChoiceProps<T>) {
  return (
    <div className="cz-choice" role="group" aria-label={label}>
      <h3>{label}</h3>
      <div className="cz-seg">{options.map(({ id, name }) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onPick(id)}>{name}</button>)}</div>
      {hint && <p className="cz-hint">{hint}</p>}
    </div>
  );
}
