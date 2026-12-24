/**
 * 방 화면(설계 §7.2): 가운데가 고른 맵의 진짜 판이고, 사람들이 자기 시작 자리에 서서 기다린다(crazyLounge.ts). 왼쪽은 맵과 채팅, 오른쪽은 규칙과
 * 준비다. 무엇이 되고 안 되는지는 crazyRoom.ts 가 정하고, 여기는 그리고 때를 잰다(연습 상대가 하나씩 준비하는 때 · 3 · 2 · 1 · 머리 위 말이 사라지는 때).
 * 인터넷 방(live)이면 맵과 규칙은 방장만 바꾸고 손님은 제 자리의 것만 바꾼다. 연습 상대를 돌보고 판을 여는 것은 방장의 화면 하나가 한다.
 * 채팅은 이 방 사람에게만 가고 어디에도 남지 않는다.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FormEvent, PointerEvent as ReactPointer } from 'react';
import { ArrowLeft, BookOpen, Check, Plus, Shirt, Shuffle, Volume2, VolumeX } from 'lucide-react';
import { useMotionPref } from '@/hooks/useMotionPref';
import { createSeed } from '../../../playground/arcade/games/prng';
import { OfficeFocusPick, isOfficeShortcutChord, isOfficeTextEntry } from '../../domain/officeInput';
import type { OfficeArt } from '../../domain/officeSprite';
import type { CrazySkill } from '../bots/brain';
import type { CrazyCloset } from '../crazyCloset';
import { CRAZY_TEAM_NAMES } from '../crazyHud';
import { crazyKeyNames, crazyOwnsKey } from '../crazyKeys';
import { CrazyLounge } from '../crazyLounge';
import type { CrazyGuest } from '../crazyLounge';
import { flipSound } from '../crazyPrefs';
import type { CrazyPrefs } from '../crazyPrefs';
import { crazyBlocked, crazyEntry, crazyGoal, crazyHire, crazyNext, crazyReady, crazyTalk } from '../crazyRoom';
import type { CrazyLine, CrazyRoom, CrazyRoomAction, CrazySeat } from '../crazyRoom';
import { CrazySound } from '../crazySound';
import { dropSeat, headSpot } from '../crazyStage';
import { CRAZY_HUES, CRAZY_TOOTS, dressed, sameCrazyStyle } from '../crazyStyles';
import type { CrazyStyle } from '../crazyStyles';
import { crazyTuned, tunedChanges, tunedLine } from '../crazyTuned';
import type { CrazyTuned } from '../crazyTuned';
import { JET, crazyOpenPieces, crazyPieceId, crazyPieceName, crazyUnseen, readCrazyWear, wearPiece } from '../crazyWear';
import type { CrazyWear } from '../crazyWear';
import { boardLayout } from '../render/CrazyBoard';
import type { CrazyAir } from '../render/crazyAir';
import { CRAZY_SEAT_COLORS, CRAZY_TEAM_COLORS } from '../render/crazyArt';
import type { CrazyAngle, CrazyArtKey } from '../render/crazyArt';
import { WORN_HUE, gasSwatch } from '../render/gasHues';
import { CRAZY_MAPS, CRAZY_SIDES } from '../rules/maps';
import type { CrazyGoal, CrazyKit, CrazyMapId, CrazyMode } from '../rules/types';
import { CrazyGuide } from './CrazyGuide';
import { Choice, KeyCap, KeyHelp, useBoardFit } from './CrazyParts';
import { CrazyIcon, CrazyPixels } from './CrazyPixels';
import { CRAZY_SKILL_NAMES } from './CrazyTunePanel';
import { CrazyWardrobe } from './CrazyWardrobe';

/** 3 · 2 · 1 의 간격과 머리 위 말이 떠 있는 시간(ms). */
const COUNT = 650, BUBBLE = 4200;
/** 맵 이름을 스치기만 할 때는 판을 바꾸지 않는다(ms). */
const PEEK = 110;
const MODES: readonly { id: CrazyMode; name: string; hint: string }[] = [
  { id: 'solo', name: '개인전', hint: '끝까지 혼자 버티면 이겨요. 구해 줄 사람은 없어요.' },
  { id: 'team', name: '팀전', hint: '갇힌 우리 팀에 닿으면 살려 줘요. 우리 팀 방귀에도 갇혀요.' },
  { id: 'boss', name: '재우기', hint: '모두 한편이 되어 거대 명훈카와를 방귀로 재워요. 떨어질 자리에 풍선을 놓아 두면 두 배로 졸려 해요.' },
];
const GOALS: readonly { id: CrazyGoal['kind']; name: string; hint: string }[] = [
  { id: 'lives', name: '버티기', hint: '끝까지 남은 쪽이 이겨요.' },
  { id: 'time', name: '점수전', hint: '시간 안에 적을 많이 터뜨린 쪽이 이겨요. 제 방귀에 터지면 1점 깎여요.' },
];
/** 목숨이 둘 이상일 때의 말. */
const AGAIN = '터져도 3초 뒤에 다시 나와요. 먹은 것은 다섯 개까지 흘려요.';
const LIVES = [1, 2, 3, 4, 5].map((id) => ({ id, name: String(id), hint: id === 1 ? '한 번 터지면 끝이에요.' : AGAIN }));
const MINUTES = [2, 3, 4, 5].map((id) => ({ id, name: `${id}분`, hint: '몇 번을 터져도 3초 뒤에 다시 나와요.' }));
const PACES = [{ id: 0, name: '느긋', hint: '모든 것이 조금 천천히 움직여요.' }, { id: 1, name: '보통', hint: '모든 것이 제 빠르기로 움직여요.' }, { id: 2, name: '미친', hint: '모든 것이 한 배 반 빨라져요.' }];
const KITS: readonly { id: CrazyKit; name: string; art: CrazyArtKey; hint: string }[] = [
  { id: 'spray', name: '방향제', art: 'spray', hint: '갇혔을 때 뿌리면 혼자 빠져나와요.' },
  { id: 'mask', name: '마스크', art: 'mask', hint: '처음 닿은 방귀를 저절로 막아요. 쓰고 있는 동안은 숨이 차서 조금 느려요.' },
  { id: 'poop', name: '응가 2개', art: 'poopItem', hint: '응가 두 개를 들고 시작해요.' },
  { id: 'sande', name: '산데비스탄', art: 'sande', hint: '한 판에 한 번, 3초 동안 나만 그대로고 남들이 느려져요.' },
];
const KIT_PICKS = KITS.map(({ id, name, art, hint }) => ({ id, hint, name: <span className="cz-kit"><CrazyIcon name={art} />{name}</span> }));
const HUES = CRAZY_HUES.map(({ name, hint }, id) => ({ id, title: name, hint: `${name}. ${hint}`, name: <CrazyPixels px={gasSwatch(id)} className="cz-swatch" /> }));
/** 팀전에서는 고른 색이 나오지 않는다. */
const TEAM_TINT = '팀전에서는 두 팀을 알아보게 팀 색으로 뀌어요.', TEAM_HUES = HUES.map((one) => ({ ...one, hint: `${one.title}. ${TEAM_TINT}` }));
/** 방귀 줄기를 입었으면 색 고르는 줄의 끝에 그 줄기의 색이 하나 더 선다. 번호는 벌의 번호의 음수다. */
const wornHue = (set: number, team: boolean) => { const title = crazyPieceName({ set, part: JET }); return { id: -set, title, hint: `${title}. ${team ? TEAM_TINT : '치장한 방귀 줄기예요. 다른 색을 고르면 벗어요.'}`, name: <CrazyPixels px={gasSwatch(WORN_HUE + set - 1)} className="cz-swatch" /> }; };
const TOOTS = CRAZY_TOOTS.map(({ name, hint }, id) => ({ id, name, hint }));
const SKILLS = CRAZY_SKILL_NAMES.map((name, i) => ({ id: i as CrazySkill, name, hint: ['느리고 자주 실수해요.', '제법 피하고 가끔 가둬요.', '빈틈을 보면 바로 가둬요.'][i] }));
const TEMPERS = CRAZY_SKILL_NAMES.map((name, i) => ({ id: i as CrazySkill, name, hint: ['느릿느릿 뛰고 금세 잠들어요.', '사람을 쫓아 뛰고 응가도 뿌려요.', '쉴 틈 없이 두 번씩 뛰고 잘 안 자요.'][i] }));
const HANDS: readonly { id: 1 | 2; name: string; hint: string }[] = [
  { id: 1, name: '혼자', hint: 'WASD 와 방향키를 모두 써요.' },
  { id: 2, name: '옆 사람과 둘이', hint: '왼쪽은 WASD, 오른쪽은 방향키로 같이 해요.' },
];
/** 인터넷 방에서의 같은 것. 한 키보드로 둘이 하면 동료는 들어오지 못한다. */
const PAIR: typeof HANDS = [HANDS[0], { ...HANDS[1], hint: '이 PC 에서만 하는 방으로 바뀌어요. 다른 PC 의 동료는 들어오지 못해요.' }];
/** 세부 규칙: 조절판에서 바꾼 것으로 할지. 바꾼 것 전부는 가리키는 동안 옆에 뜬다(Changes). */
const TUNE = '세부 규칙', tunedNote = (tuned: CrazyTuned) => `바꾼 규칙: ${tunedLine(tuned, 2)}`;
const tunePicks = (tuned: CrazyTuned) => [{ id: 0, name: '기본', hint: '모두 처음 정한 값으로 해요.' }, { id: 1, name: `${Object.keys(tuned).length}가지 바꿈`, hint: tunedNote(tuned) }];
const ANGLES: readonly { id: CrazyAngle; name: string; title: string }[] = [{ id: 'a', name: 'A', title: '위에서 넓게 보는 각도' }, { id: 'b', name: 'B', title: '비스듬히 보는 각도' }];
const MAPS = Object.keys(CRAZY_MAPS) as CrazyMapId[];

/** 인터넷 방의 지금(online/crazySession.ts). */
export interface CrazyRoomLive {
  leading: boolean;
  /** 방장의 접속 이름. */
  host: string;
  /** 나 말고 와 있는 사람의 수. */
  others: number;
  /** 판이 도는 중이다(나는 방에 와 있다). */
  playing: boolean;
  /** 내 인터넷이 끊긴 것 같다. */
  cut: boolean;
  /** 판이 열렸는데 아직 넘어가지 않았다. */
  opened: boolean;
  /** 방장: 3 · 2 · 1 이 끝났다. */
  onBegin(): void;
  /** 방장이고 아무도 없을 때: 이 PC 에서만 하는 방으로 바꾸고 옆 사람을 부른다. */
  onPair(): void;
}

export interface CrazyRoomScreenProps {
  room: CrazyRoom;
  /** 없으면 이 PC 안에서만 하는 방이다. */
  live?: CrazyRoomLive;
  /** 채팅의 첫 줄에 남겨 둘 안내. */
  notice?: string;
  change(action: CrazyRoomAction): void;
  artOf(seat: CrazySeat): OfficeArt;
  /** 화면의 공기. 없으면 숫자와 넘어가는 장면을 글과 그냥 바뀌는 것으로 대신한다. */
  air: CrazyAir | null;
  /** 판을 하고 돌아왔는지. 연습 상대의 첫마디가 달라진다. */
  back: boolean;
  prefs: CrazyPrefs;
  onPrefs(prefs: CrazyPrefs): void;
  /** 이 계정이 연 치장. */
  closet: CrazyCloset;
  /** 판으로 넘어간다. (x, y)는 화면을 덮을 방귀가 터져 나오는 자리다. 넘어갈 수 없으면 거짓. */
  onStart(x: number, y: number): boolean;
  onLeave(): void;
}

export function CrazyRoomScreen({ room, live, notice, change: send, artOf, air, back, prefs, onPrefs, closet, onStart, onLeave }: CrazyRoomScreenProps) {
  const root = useRef<HTMLElement>(null), body = useRef<HTMLDivElement>(null), table = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const log = useRef<HTMLOListElement>(null), field = useRef<HTMLInputElement>(null), out = useRef<HTMLButtonElement>(null), tank = useRef<HTMLDivElement>(null);
  const lounge = useRef<CrazyLounge | null>(null), marks = useRef(new Map<number, HTMLElement>());
  /** 판으로 넘어가는 장면이 시작됐는지. 그때부터 방은 달라지지 않는다 — 판은 그 순간의 방으로 열리고, 이긴 기록도 그 자리의 사람에게 간다. */
  const gone = useRef(false), change = useCallback((action: CrazyRoomAction) => { if (!gone.current) send(action); }, [send]);
  const sound = useMemo(() => new CrazySound(), []), pick = useMemo(() => new OfficeFocusPick(), []);
  const [count, setCount] = useState(0), [draft, setDraft] = useState(''), [asking, setAsking] = useState<'leave' | 'guide' | 'wear' | null>(null);
  /** 치장 창에서 고른 것(나 · 옆 사람). 창을 닫을 때 방에 한 번 알린다 — 입어 볼 때마다 보내지 않게. */
  const [outfits, setOutfits] = useState<readonly CrazyWear[]>([]);
  const [aloud, setAloud] = useState<readonly CrazyLine[]>([]), [hint, setHint] = useState<string | null>(null);
  /** 스쳐 보는 맵 · 메뉴를 편 사람 · 가리킨 빈자리 · 집어 든 사람과 놓을 자리. */
  const [peek, setPeek] = useState<CrazyMapId | null>(null), [menu, setMenu] = useState<number | null>(null), [vacant, setVacant] = useState<number | null>(null);
  const [held, setHeld] = useState<{ look: number; to: number | 'out' | null } | null>(null), [owner, setOwner] = useState(0);
  const { reduce } = useMotionPref(), { muted, volume, angle } = prefs, map = peek ?? room.map, { name: mapName, hint: mapHint, spawns } = CRAZY_MAPS[map];
  const blocked = crazyBlocked(room), ready = crazyReady(room), next = crazyNext(room, asking !== null), { people } = crazyEntry(room), team = room.mode === 'team';
  const seatsOf = (kind: CrazySeat['kind']) => room.seats.flatMap((seat, at) => (seat?.kind === kind ? [at] : []));
  const mine = [...seatsOf('me'), ...seatsOf('guest')], bots = seatsOf('bot'), layout = boardLayout(angle, CRAZY_MAPS[map]);
  const set = people.filter((seat) => seat.ready).length, fill = set / people.length;
  /** 비상용 · 방귀를 고르는 사람: 둘이면 '누구 것' 에서 고른 쪽. */
  const pad = mine.length > 1 ? owner : 0, own = mine[pad], { look: ownLook, kit, style } = room.seats[own]!, worn = readCrazyWear(style.wear), jet = worn[JET];
  const hues = useMemo(() => { const all = team ? TEAM_HUES : HUES; return jet > 0 ? [...all, wornHue(jet, team)] : all; }, [team, jet]), news = crazyUnseen(closet.counts, prefs.closet);
  /** 이 화면이 방을 돌보는지(연습 상대의 준비와 말). 인터넷 방에서는 방장의 화면 하나다. */
  const keeps = !live || live.leading, guest = live !== undefined && !live.leading, running = live?.playing === true, alone = !live || (live.leading && live.others === 0);
  /** 맵과 규칙을 지금 바꿀 수 없는 까닭. */
  const locked = running ? '판이 끝나면 바꿀 수 있어요.' : guest ? '맵과 규칙은 방장만 바꿀 수 있어요.' : undefined;
  /** 바꾼 세부 규칙: 방이 쓰는 것이 먼저고, 방이 처음 값이면 내 조절판에 남아 있는 것이다(손님의 것은 이 방과 상관없다). */
  const kept = useMemo(() => crazyTuned(prefs.tune), [prefs.tune]), tuned = room.tune ?? (guest ? undefined : kept), tunes = useMemo(() => tuned && tunePicks(tuned), [tuned]);

  useEffect(() => { root.current?.focus({ preventScroll: true }); return () => sound.dispose(); }, [sound]);
  useEffect(() => { sound.setLevel(muted ? 0 : volume); }, [sound, muted, volume]);

  // ── 무대 ──────────────────────────────────────────────────────────────────

  useEffect(() => {
    const made = lounge.current = new CrazyLounge(canvas.current!, room.map);
    made.onMove = (look, x, foot, up) => {
      const style = marks.current.get(look)?.style;
      if (!style) return;
      style.transform = `translate(${x}px, ${foot}px)`;
      for (const [key, value] of [['--x', x], ['--y', foot], ['--up', up]] as const) style.setProperty(key, `${value}px`);
    };
    made.onEvents = (match, events) => sound.hear(match, events, []);
    made.onToot = (toot) => sound.toot(toot, 1);
    return () => { lounge.current = null; made.dispose(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (lounge.current) lounge.current.reduce = reduce; }, [reduce]);
  /** 가리킨 빈자리에 비쳐 보일 사람. 누르면 이 사람이 온다 — 손님에게는 저 자신이다. */
  const hire = vacant === null || room.seats[vacant] || held || running ? null : guest ? { ...room.seats[own]!, look: -1 } : crazyHire(room);
  const guests = useMemo(() => {
    const here: CrazyGuest[] = room.seats.flatMap((seat, at) => (seat ? [{ look: seat.look, at, name: seat.name, art: artOf(seat), style: seat.style, ready: seat.ready, ghost: false, mine: seat.kind === 'me' }] : []));
    return hire ? [...here, { look: hire.look, at: vacant!, name: hire.name, art: artOf({ ...hire, ready: false, wins: 0 }), style: hire.style, ready: false, ghost: true }] : here;
  }, [room, artOf, vacant, hire?.look]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { lounge.current?.show(guests, map, room.mode, angle); }, [guests, map, room.mode, angle]);
  useBoardFit(table, frame, CRAZY_MAPS[map], angle, (width) => lounge.current?.resize(width));

  // 공기: 판의 자리를 비워 두고, 준비 단추를 통으로 삼는다.
  useEffect(() => {
    if (!air) return undefined;
    const host = root.current!, board = frame.current!, glass = tank.current!, rect = (el: HTMLElement) => { const a = host.getBoundingClientRect(), b = el.getBoundingClientRect(); return { x: b.left - a.left, y: b.top - a.top, w: b.width, h: b.height }; };
    const measure = () => { air.around({ x: 0, y: 0, w: host.clientWidth, h: host.clientHeight }, rect(board)); air.tank = { rect: rect(glass), fill: air.tank?.fill ?? 0 }; };
    air.level = 0.2;
    measure();
    const watch = new ResizeObserver(measure);
    for (const el of [host, board, glass]) watch.observe(el);
    return () => { watch.disconnect(); air.tank = null; };
  }, [air]);
  useEffect(() => { if (air?.tank) air.tank.fill = fill; }, [air, fill]);

  // ── 준비와 시작 ───────────────────────────────────────────────────────────

  // 사람이 모두 준비하면 연습 상대가 하나씩 따라 준비한다.
  useEffect(() => {
    if (next.bot < 0 || !keeps) return undefined;
    const timer = setTimeout(() => change({ type: 'ready', at: next.bot }), 160 + Math.random() * 320);
    return () => clearTimeout(timer);
  }, [next.bot, keeps, change]);

  // 모두 준비했으면 3 · 2 · 1. 그 사이에 준비를 풀거나 나가려 하면 멈춘다.
  const middle = (el: HTMLElement) => { const a = root.current!.getBoundingClientRect(), b = el.getBoundingClientRect(); return [b.left - a.left + b.width / 2, b.top - a.top + b.height / 2, b.height] as const; };
  const go = () => { if (gone.current) return; const [x, y] = middle(tank.current!); gone.current = onStart(x, y); };
  const step = useRef<(left: number) => void>(() => undefined);
  useEffect(() => {
    step.current = (left) => {
      if (left <= 0) {
        // 동료가 있으면 판은 방장의 PC 가 열고, 열린 판이 오면 모두 같이 넘어간다. 못 열었으면 다음 박자에 다시 해 본다.
        if (!live || live.others === 0) go(); else { setCount(0); if (live.leading) live.onBegin(); }
        return;
      }
      const [x, y, tall] = middle(frame.current!);
      setCount(left); sound.start(0); air?.write(String(left), x, y, tall * 0.62, 0.26);
    };
  });
  useEffect(() => {
    if (!next.count) return undefined;
    let left = 3;
    const tick = () => { if (!gone.current) step.current(left); left -= 1; };
    tick();
    const timer = setInterval(tick, COUNT);
    return () => { clearInterval(timer); setCount(0); };
  }, [next.count]);
  useEffect(() => { if (live?.opened) go(); }, [live?.opened]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── 채팅 ──────────────────────────────────────────────────────────────────

  // 새로 나온 말은 머리 위에도 잠깐 띄운다. 방에 들어오기 전의 말은 채팅 줄에만 있다.
  const heard = useRef(room.said);
  useEffect(() => {
    const fresh = room.chat.filter((line) => line.id >= heard.current && line.at !== null);
    heard.current = room.said;
    if (fresh.length === 0) return;
    setAloud((old) => [...old, ...fresh]);
    setTimeout(() => setAloud((old) => old.filter((line) => !fresh.includes(line))), BUBBLE);
  }, [room.chat, room.said]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [room.chat]);

  // 연습 상대의 말: 들어왔을 때 한마디, 내가 말하면 가끔 대꾸.
  const crowd = useRef<readonly number[]>([]);
  useEffect(() => { crowd.current = keeps ? bots : []; });
  const chatter = useCallback((kind: Parameters<typeof crazyTalk>[0]) => {
    const list = crowd.current;
    if (list.length > 0) change({ type: 'say', at: list[Math.floor(Math.random() * list.length)], text: crazyTalk(kind, Math.random()) });
  }, [change]);
  useEffect(() => {
    const timer = setTimeout(() => chatter(back ? 'after' : 'hello'), 1400);
    return () => clearTimeout(timer);
  }, [chatter, back]);
  const say = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    change({ type: 'say', at: mine[0], text: draft });
    setDraft('');
    if (Math.random() < 0.6) setTimeout(() => chatter('reply'), 600 + Math.random() * 1100);
  };

  // ── 키 ────────────────────────────────────────────────────────────────────

  useEffect(() => { body.current!.inert = asking !== null; if (asking === 'leave') out.current?.focus(); else if (!asking) root.current?.focus({ preventScroll: true }); }, [asking]);
  const getReady = (pad: number) => { if (running) go(); else if (!blocked) change({ type: 'ready', at: mine[pad] }); };
  /** 창을 연다. 인터넷 방에서는 준비를 푼다 — 창을 보고 있는데 모두가 판으로 넘어가지 않게. */
  const ask = (what: 'leave' | 'guide' | 'wear') => { if (live && !running && room.seats[own]!.ready) change({ type: 'ready', at: own }); if (what === 'wear') setOutfits(mine.map((at) => readCrazyWear(room.seats[at]!.style.wear))); setAsking(what); };
  /** 창을 닫는다. 치장 창이면 바꿔 입은 것을 방에 알리고 이 PC 에 남긴다. */
  const shut = () => {
    if (asking === 'wear') {
      const next = mine.map((at, i) => (outfits[i] ? dressed(room.seats[at]!.style, outfits[i]) : room.seats[at]!.style)), changed = next.map((one, i) => !sameCrazyStyle(one, room.seats[mine[i]]!.style));
      next.forEach((one, i) => { if (changed[i]) change({ type: 'style', at: mine[i], style: one }); });
      onPrefs({ ...prefs, closet: crazyOpenPieces(closet.counts).map(crazyPieceId), styles: prefs.styles.map((one, i) => (changed[i] ? next[i] : one)) });
      if (changed[pad]) { lounge.current?.toot(ownLook); sound.toot(next[pad].toot, 3); }
    }
    setAsking(null);
  };
  /** 받은 키면 참. 풍선 키가 준비다 — 둘이면 저마다 자기 키로 준비한다. */
  const press = (code: string, at: HTMLElement | null): boolean => {
    if (gone.current) return true;
    if (code === 'Escape') {
      if (isOfficeTextEntry(at)) root.current?.focus({ preventScroll: true });
      else if (menu !== null) setMenu(null);
      else if (asking) shut();
      else ask('leave');
      return true;
    }
    if (asking || !crazyOwnsKey(code, at, pick.byKeyboard(at))) return false;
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

  // ── 마우스: 바라보기 · 집어 옮기기 · 맵 스쳐 보기 ────────────────────────

  const grip = useRef<{ look: number; at: number; x: number; y: number; moved: boolean } | null>(null), dragged = useRef(false);
  const under = (e: ReactPointer) => { const box = frame.current!.getBoundingClientRect(); return lounge.current!.cellAt((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height); };
  /** 목덜미를 쥐므로 발은 마우스보다 한 칸 아래다. 손님은 열린 빈자리나 연습 상대의 자리로만 간다. */
  const target = ({ x, z }: { x: number; z: number }) => { const to = dropSeat(map, x, z + 0.9); return guest && (typeof to !== 'number' || to >= room.max || (to !== own && room.seats[to]?.kind === 'net')) ? null : to; };
  /** 이 화면에서 그 사람의 자리를 옮길 수 있는지 · 내보낼 수 있으면 그 말. */
  const movable = (seat: CrazySeat) => !running && (!guest || seat.kind === 'me');
  const farewell = (seat: CrazySeat) => (guest || seat.kind === 'me' || (running && seat.kind !== 'net') ? null : seat.kind === 'net' ? '방에서 내보내기' : '방에서 빼기');
  const hold = (e: ReactPointer<HTMLElement>, look: number, at: number) => {
    dragged.current = false;
    if (e.button !== 0 || !movable(room.seats[at]!)) return;
    grip.current = { look, at, x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const wander = (e: ReactPointer) => {
    const at = under(e), hand = grip.current;
    lounge.current!.look(at);
    if (!hand) return;
    if (!hand.moved) {
      if (Math.hypot(e.clientX - hand.x, e.clientY - hand.y) < 6) return;
      hand.moved = true; setMenu(null); lounge.current!.grab(hand.look, at.x, at.z);
    }
    lounge.current!.drag(at.x, at.z);
    const to = target(at);
    if (held?.look !== hand.look || held.to !== to) setHeld({ look: hand.look, to });
  };
  const release = (e: ReactPointer) => {
    const hand = grip.current, to = hand?.moved ? target(under(e)) : null;
    grip.current = null;
    if (!hand?.moved) return;
    dragged.current = true; setHeld(null); lounge.current!.drop();
    if (e.type === 'pointercancel') return;
    if (to === 'out') change({ type: 'leave', at: hand.at });
    else if (to !== null) change({ type: 'move', at: hand.at, to });
  };
  /** 방귀 색이나 소리를 고르면 그 사람이 바로 뀌어 본다. 색을 고르면 입고 있던 방귀 줄기는 벗는다. */
  const dress = (part: Partial<CrazyStyle>) => {
    const next = dressed({ ...style, ...part }, part.hue === undefined ? worn : wearPiece(worn, { set: 0, part: JET }));
    change({ type: 'style', at: own, style: next }); onPrefs({ ...prefs, styles: prefs.styles.map((one, i) => (i === pad ? next : one)) });
    lounge.current?.toot(ownLook); sound.toot(next.toot, 3);
  };
  /** 그 사람(나 · 옆 사람)의 치장 창을 연다. */
  const wardrobe = (at: number) => { setMenu(null); setOwner(mine.indexOf(at)); ask('wear'); };
  const invite = (at: number) => { change({ type: 'open', at }); change({ type: 'bot', at }); setVacant(null); };
  const glance = useRef<ReturnType<typeof setTimeout>>();
  const peekAt = (id: CrazyMapId | null, wait = PEEK) => { clearTimeout(glance.current); glance.current = setTimeout(() => setPeek(id), wait); };
  useEffect(() => () => clearTimeout(glance.current), []);

  /** 치장 창에 설 사람들: 나와, 한 키보드로 하면 옆 사람. */
  const ownLooks = useMemo(() => mine.map((at) => { const seat = room.seats[at]!; return { name: seat.name, art: artOf(seat), style: seat.style }; }), [room.seats, artOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const colorOf = (at: number) => (team ? CRAZY_TEAM_COLORS[CRAZY_SIDES[at]] : CRAZY_SEAT_COLORS[at]);
  const boss = room.mode === 'boss', timed = crazyGoal(room).kind === 'time', guestAt = seatsOf('guest')[0];
  const free = running ? [] : room.seats.map((_, at) => at).filter((at) => !room.seats[at] && (!guest || at < room.max));
  const late = people.filter((seat) => seat.kind !== 'bot' && !seat.ready).map((seat) => seat.name);
  const status = live?.opened ? '판이 열렸어요.' : running ? '판이 돌고 있어요. 내 자리는 연습 상대가 잇고 있어요.' : live?.cut ? '인터넷이 잠깐 끊겼어요. 다시 잇고 있어요.'
    : blocked ? (live && people.length < 2 ? '혼자서는 시작할 수 없어요. 빈자리를 눌러 연습 상대를 부르거나 동료를 기다려 주세요.' : blocked)
      : count > 0 ? '곧 시작해요. 준비를 풀면 멈춰요.' : ready.people ? '연습 상대가 준비하고 있어요.'
        : live && live.others > 0 ? (room.seats[own]!.ready ? `${late.length > 2 ? `${late[0]} 외 ${late.length - 1}명` : late.join(' · ')} 님을 기다리고 있어요.` : '모두 준비하면 시작해요.')
          : mine.length > 1 ? '두 사람이 모두 준비하면 시작해요.' : '준비하면 모두 따라 준비해요.';
  return (
    <section
      className="cz-screen cz-room" aria-label="미친놈들 아케이드 방" tabIndex={-1} ref={root}
      onPointerDown={(e) => { sound.wake(); if (menu !== null && !(e.target as HTMLElement).closest('.cz-who[data-open]')) setMenu(null); }}
      onPointerMove={wander} onPointerUp={release} onPointerCancel={release} onPointerLeave={() => lounge.current?.look(null)}
    >
      <div className="cz-body" ref={body}>
        <header className="cz-bar">
          <button type="button" className="cz-quiet" onClick={() => ask('leave')}><ArrowLeft size={15} aria-hidden="true" />로비로</button>
          <span className="cz-spring" />
          <Choice label="각도" options={ANGLES} value={angle} onPick={(id) => onPrefs({ ...prefs, angle: id })} />
          {!locked && <button type="button" className="cz-quiet" onClick={() => change({ type: 'shuffle', seed: createSeed() })}><Shuffle size={14} aria-hidden="true" />자리 섞기</button>}
          <button type="button" className="cz-quiet" onClick={() => ask('wear')}><Shirt size={14} aria-hidden="true" />치장{news.length > 0 && <small className="cz-fresh">새로 {news.length}</small>}</button>
          <button type="button" className="cz-quiet" onClick={() => ask('guide')}><BookOpen size={14} aria-hidden="true" />아이템 설명</button>
          <button type="button" className="cz-quiet" aria-label={muted ? '소리 켜기' : '소리 끄기'} title={muted ? '소리 켜기' : '소리 끄기'} onClick={() => onPrefs(flipSound(prefs))}>{muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
        </header>

        <div className="cz-west">
          <p className="cz-label">{room.title}{live && ` · ${people.length}/${Math.max(room.max, people.length)}명`}</p>
          <h2 className="cz-place" key={map}>{mapName}</h2>
          <p className="cz-note">{mapHint}</p>
          <ul className="cz-maps" aria-label="맵 고르기" onPointerLeave={() => peekAt(null, 160)}>
            {MAPS.map((id) => (
              <li key={id}>
                <button type="button" aria-pressed={room.map === id} aria-disabled={locked ? true : undefined} title={locked} onClick={() => { if (locked) return; change({ type: 'map', map: id }); peekAt(null, 0); }} onPointerEnter={() => peekAt(id === room.map ? null : id)} onFocus={() => peekAt(id, 0)} onBlur={() => peekAt(null, 0)}>
                  {CRAZY_MAPS[id].short}<small>{CRAZY_MAPS[id].w}×{CRAZY_MAPS[id].h}</small>
                </button>
              </li>
            ))}
          </ul>
          <section className="cz-chat" aria-label="방 채팅">
            <ol ref={log} role="log">
              {(notice || room.chat.length === 0) && <li>{notice ?? '이 방에서만 보이는 채팅이에요.'}</li>}
              {room.chat.map(({ id, at, name, text }) => <li key={id} data-notice={at === null || undefined}>{at !== null && <b>{name}</b>}{text}</li>)}
            </ol>
            <form onSubmit={say}><input ref={field} value={draft} maxLength={80} onChange={(e) => setDraft(e.target.value)} placeholder="Enter 로 채팅" aria-label="방 채팅에 쓸 말" /></form>
          </section>
        </div>

        <div className="cz-table" ref={table}>
          <div className="cz-frame" ref={frame} data-holding={held ? true : undefined}>
            <canvas ref={canvas} role="img" aria-label={`${mapName}에 모인 사람들`} onPointerDown={(e) => { const { x, z } = under(e); lounge.current!.poke(x, z); }} />
            {free.map((at) => {
              const { left, foot } = headSpot(layout, ...spawns[at]);
              return (
                <button
                  key={`free${at}`} type="button" className="cz-vacant" data-spot={at} data-shut={at >= room.max || undefined} data-aim={held?.to === at || undefined} data-team={team || undefined} aria-label={guest ? `${at + 1}번 자리로 옮기기` : `${at + 1}번 자리에 연습 상대 부르기`}
                  style={{ left: `${left * 100}%`, top: `${foot * 100}%`, '--x': `calc(var(--wide) * ${left})`, '--who': colorOf(at) } as CSSProperties}
                  onPointerEnter={() => setVacant(at)} onPointerLeave={() => setVacant(null)} onFocus={() => setVacant(at)} onBlur={() => setVacant(null)} onClick={() => { if (guest) { change({ type: 'move', at: own, to: at }); setVacant(null); } else invite(at); }}
                ><Plus size={16} aria-hidden="true" />{hire && vacant === at && <span className="cz-tag">{guest ? '여기로' : `${hire.name} 부르기`}</span>}</button>
              );
            })}
            {room.seats.map((seat, at) => seat && (
              <Person
                key={seat.look} seat={seat} at={at} host={live !== undefined && seat.who === live.host} movable={movable(seat)} farewell={farewell(seat)} color={colorOf(at)} team={team} held={held?.look === seat.look} aim={held?.to === at && held.look !== seat.look} edge={spawns[at][0] < 4 ? 'left' : spawns[at][0] > CRAZY_MAPS[map].w - 5 ? 'right' : undefined} low={spawns[at][1] > CRAZY_MAPS[map].h - 5}
                mark={(el) => { if (el) marks.current.set(seat.look, el); else marks.current.delete(seat.look); }} line={aloud.filter((line) => line.at === at && line.name === seat.name).pop()}
                open={menu === seat.look} onHold={(e) => hold(e, seat.look, at)} onPress={() => { if (!dragged.current) setMenu(menu === seat.look ? null : seat.look); dragged.current = false; }}
                change={(action) => { setMenu(null); change(action); }} next={free.find((one) => one > at) ?? free[0]} onDress={mine.includes(at) ? () => wardrobe(at) : undefined}
              />
            ))}
            {count > 0 && <div className="cz-count" role="status" key={count} data-air={air ? true : undefined}>{count}</div>}
          </div>
        </div>

        <aside className="cz-east" aria-label="고르기">
          <div className="cz-picked" data-long={alone ? mine.length - 1 + (tunes ? 1 : 0) || undefined : undefined}>
            <div className="cz-rows">
              <Choice label="방식" options={MODES} value={room.mode} locked={locked} onPick={(mode) => change({ type: 'mode', mode })} onHint={setHint} />
              {!boss && <Choice label="승패" options={GOALS} value={room.goal} locked={locked} onPick={(goal) => change({ type: 'goal', goal })} onHint={setHint} />}
              {timed
                ? <Choice key="time" label="시간" options={MINUTES} value={room.minutes} locked={locked} onPick={(count) => change({ type: 'count', count })} onHint={setHint} />
                : <Choice key="lives" label="목숨" options={LIVES} value={room.lives} locked={locked} onPick={(count) => change({ type: 'count', count })} onHint={setHint} />}
              <Choice label="빠르기" options={PACES} value={room.pace} locked={locked} onPick={(pace) => change({ type: 'pace', pace })} onHint={setHint} />
              <Choice label={boss ? '성깔' : '연습 상대'} options={boss ? TEMPERS : SKILLS} value={room.skill} locked={locked} onPick={(skill) => change({ type: 'skill', skill })} onHint={setHint} />
              {tunes && <Choice label={TUNE} options={tunes} value={room.tune ? 1 : 0} locked={locked} onPick={(on) => change({ type: 'tune', tune: on ? tuned : undefined })} onHint={setHint} />}
            </div>
            <div className="cz-rows">
              {alone && (
                <Choice
                  label="사람" options={live ? PAIR : HANDS} value={mine.length as 1 | 2} onHint={setHint}
                  onPick={(hands) => { if (hands === 1) { if (guestAt !== undefined) change({ type: 'leave', at: guestAt }); } else if (live) live.onPair(); else change({ type: 'guest' }); }}
                />
              )}
              {mine.length > 1 && <Choice label="누구 것" options={mine.map((at, id) => ({ id, name: room.seats[at]!.name }))} value={pad} onPick={(id) => setOwner(id)} />}
              <Choice label="비상용" options={KIT_PICKS} value={kit} onPick={(id) => change({ type: 'kit', at: own, kit: id })} onHint={setHint} />
              <Choice label="방귀 색" options={hues} value={jet > 0 ? -jet : style.hue} onPick={(id) => { if (id >= 0) dress({ hue: id }); }} onHint={setHint} />
              <Choice label="방귀 소리" options={TOOTS} value={style.toot} onPick={(id) => dress({ toot: id })} onHint={setHint} />
            </div>
            <p className="cz-note" data-live={hint ? true : undefined}>{hint ?? (room.tune && tunedNote(room.tune)) ?? locked ?? (timed ? GOALS[1].hint : room.lives > 1 && !boss ? AGAIN : MODES.find(({ id }) => id === room.mode)!.hint)}</p>
          </div>
          {tunes && hint === tunes[1].hint && <Changes tuned={tuned!} />}
          <span className="cz-spring" />
          <KeyHelp names={mine.map((at) => room.seats[at]!.name)} />
          <p className="cz-status" role="status" data-stop={(blocked && !running) || live?.cut ? true : undefined}>{status}</p>
          <div className="cz-tank" ref={tank} style={{ '--fill': fill } as CSSProperties} data-air={air ? true : undefined} data-full={fill === 1 || undefined}>
            {mine.map((at, pad) => {
              const { ready: on, name } = room.seats[at]!;
              return (
                <button key={at} type="button" aria-pressed={running ? undefined : on} aria-disabled={(!running && blocked !== null) || undefined} onClick={() => getReady(pad)}>
                  <span>{mine.length > 1 && <small>{name}</small>}{running ? '판으로 돌아가기' : on ? '준비 풀기' : '준비'}</span>
                  {!running && pad === mine.length - 1 && <output>{set}/{people.length}</output>}
                  <KeyCap name={crazyKeyNames(mine.length, pad).drop} />
                </button>
              );
            })}
          </div>
        </aside>
      </div>
      {asking === 'guide' && <CrazyGuide onClose={shut} />}
      {asking === 'wear' && (
        <CrazyWardrobe
          counts={closet.counts} fresh={news} look={ownLooks[pad]} wear={outfits[pad] ?? worn} onWear={(next) => setOutfits((old) => mine.map((_, i) => (i === pad ? next : old[i])))}
          names={ownLooks.map(({ name }) => name)} pad={pad} onPad={setOwner} team={team} angle={angle} reduce={reduce} onToot={() => sound.toot(style.toot, 1)} onClose={shut}
        />
      )}
      {asking === 'leave' && (
        <div className="cz-cover">
          <div className="cz-card" role="dialog" aria-modal="true" aria-label="로비로 나갈까요?">
            <h2>로비로 나갈까요?</h2>
            <p className="cz-note">{!live ? '이 방의 채팅과 이긴 횟수는 남지 않아요.' : live.others === 0 ? '나가면 방이 닫혀요.' : live.leading ? '나가면 남은 사람 가운데 한 명이 방장을 이어받아요.' : '방이 열려 있는 동안에는 다시 들어올 수 있어요.'}</p>
            <div className="cz-ends">
              <button type="button" onClick={shut}>계속 있기</button>
              <button type="button" className="cz-prime" ref={out} onClick={onLeave}>나가기</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/** 바꾼 세부 규칙의 전부. 그 줄을 가리키는 동안 고르는 칸의 왼쪽에, 줄과 같은 높이로 뜬다. */
function Changes({ tuned }: { tuned: CrazyTuned }) {
  const box = useRef<HTMLTableElement>(null);
  useLayoutEffect(() => {
    const el = box.current!, column = el.parentElement!, row = column.querySelector(`[aria-label="${TUNE}"]`)!;
    el.style.top = `${Math.min(row.getBoundingClientRect().top - column.getBoundingClientRect().top - 6, column.clientHeight - el.offsetHeight)}px`;
  }, [tuned]);
  return (
    <table className="cz-changes" ref={box} aria-label="바꾼 규칙">
      <tbody>{tunedChanges(tuned).map(({ label, from, to }) => <tr key={label}><th scope="row">{label}</th><td>{from && `${from} → `}<b>{to}</b></td></tr>)}</tbody>
    </table>
  );
}

interface PersonProps {
  seat: CrazySeat;
  at: number;
  /** 인터넷 방의 방장인지 · 이 화면에서 자리를 옮길 수 있는지 · 내보낼 수 있으면 그 말. */
  host: boolean;
  movable: boolean;
  farewell: string | null;
  color: string;
  team: boolean;
  /** 마우스가 집어 든 사람인지 · 집어 든 사람이 이 자리로 올 참인지. */
  held: boolean;
  aim: boolean;
  /** 판의 왼쪽 · 오른쪽 끝에 서 있으면 말풍선과 메뉴를 안쪽으로 편다. */
  edge?: 'left' | 'right';
  /** 아래쪽에 서 있으면 메뉴를 위로 편다(화면 아래로 잘리지 않게). */
  low: boolean;
  line: CrazyLine | undefined;
  open: boolean;
  /** 메뉴의 '다음 빈자리로' 가 갈 자리. */
  next: number | undefined;
  mark(el: HTMLElement | null): void;
  onHold(e: ReactPointer<HTMLElement>): void;
  onPress(): void;
  change(action: CrazyRoomAction): void;
  /** 이 화면에서 고르는 사람이면 치장 창을 연다. */
  onDress?: () => void;
}

/** 판에 선 한 사람: 몸을 덮은 단추(누르면 메뉴, 끌면 자리 옮기기) · 이름표 · 말풍선 · 내 곁의 치장 단추. 자리는 무대가 움직일 때마다 옮겨 준다. */
function Person({ seat, at, host, movable, farewell, color, team, held, aim, edge, low, line, open, next, mark, onHold, onPress, change, onDress }: PersonProps) {
  const { kind, name, wins, ready } = seat, side = CRAZY_TEAM_NAMES[CRAZY_SIDES[at]], menu = movable || farewell !== null;
  return (
    <div className="cz-who" ref={mark} data-spot={at} data-mine={kind === 'me' || kind === 'guest' || undefined} data-still={!movable || undefined} data-ready={ready || undefined} data-held={held || undefined} data-aim={aim || undefined} data-open={open || undefined} data-team={team || undefined} data-edge={edge} data-low={low || undefined} style={{ '--who': color } as CSSProperties}>
      <button
        type="button" className="cz-figure" aria-haspopup={menu ? 'menu' : undefined} aria-expanded={menu ? open : undefined} aria-label={`${name}${host ? ', 방장' : ''}${team ? `, ${side}` : ''}${ready ? ', 준비됨' : ''}`}
        onPointerDown={onHold} onClick={() => { if (menu) onPress(); }}
      >
        <span className="cz-tag">{ready ? <Check size={11} strokeWidth={3.5} aria-hidden="true" /> : <i />}{name}{host && <small>방장</small>}{wins > 0 && <small>{wins}승</small>}</span>
      </button>
      {onDress && !open && !held && <button type="button" className="cz-hanger" aria-label={`${name}의 치장 고치기`} onClick={onDress}><Shirt size={14} aria-hidden="true" />치장</button>}
      {line && <p className="cz-say" key={line.id}>{line.text}</p>}
      {open && menu && (
        <div className="cz-menu" role="menu" aria-label={`${name}에게`}>
          {onDress && <button type="button" role="menuitem" onClick={onDress}>치장 고치기</button>}
          {movable && team && <button type="button" role="menuitem" onClick={() => change({ type: 'team', at })}>반대편으로</button>}
          {movable && next !== undefined && <button type="button" role="menuitem" onClick={() => change({ type: 'move', at, to: next })}>다음 빈자리로</button>}
          {farewell && <button type="button" role="menuitem" onClick={() => change({ type: 'leave', at })}>{farewell}</button>}
          {movable && <p>끌어서 옮길 수도 있어요</p>}
        </div>
      )}
    </div>
  );
}
