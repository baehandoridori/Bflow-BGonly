/**
 * 미친놈들 아케이드의 문: 방 ↔ 판을 오간다. 게임방(club/ClubHost.tsx)이 화면 가득 띄우고, 나갈 때 로비로 돌아간다. 화면의 공기는 두 화면에 걸쳐
 * 한 장이고, 판이 열릴 때 준비 단추에서 터진 방귀가 화면을 덮었다가 걷힌다. 화면에서 눈에 띄는 색 하나는 내 방귀 색이다.
 *
 * 방은 두 가지다. 로비에서 만들거나 들어간 방은 **인터넷 방**이라(online/crazySession.ts) 동료가 들어올 수 있고, 둘 이상이면 판도 인터넷으로 한다.
 * '바로 시작' 이거나 · 한 키보드로 둘이 하거나 · 통로를 쓸 수 없으면 **이 PC 안에서만 하는 방**이고 아무것도 보내지 않는다. 혼자 연습 상대와 하는
 * 판은 인터넷 방에서도 이 PC 안에서만 돈다. 새 방은 먼저 이 PC 안의 방으로 보이고, 통로가 열리면 그 방이 그대로 인터넷 방이 된다.
 * 이 PC 에 남기는 것은 조절판 · 각도 · 소리 · 고른 방귀와 치장이다(crazyPrefs.ts). 치장을 여는 일의 셈만 사무실 기록에 더한다(crazyCloset.ts).
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { useMotionPref } from '@/hooks/useMotionPref';
import { createSeed } from '../../../playground/arcade/games/prng';
import { OFFICE_DEFAULT_PALETTES, officeArtFromPalette, officeDefaultPaletteFor } from '../../domain/officeSprite';
import type { OfficeArt, OfficePalette } from '../../domain/officeSprite';
import { CrazyCloset } from '../crazyCloset';
import { loadCrazyPrefs, saveCrazyPrefs } from '../crazyPrefs';
import type { CrazyPrefs } from '../crazyPrefs';
import { changeCrazyRoom, crazyCompany, crazyEntry, crazyRoom, crazySetup, crazyUnplug } from '../crazyRoom';
import type { CrazyOrder, CrazyRoom, CrazyRoomAction, CrazySeat } from '../crazyRoom';
import { CRAZY_HUES, dressed } from '../crazyStyles';
import { crazyTuned } from '../crazyTuned';
import { JET, crazySetOf, openedWear, readCrazyWear } from '../crazyWear';
import type { CrazyGame as CrazyNetGame } from '../online/crazyGame';
import type { CrazyAd } from '../online/crazyRooms';
import { CRAZY_END_WORDS, CrazySession, crazyPort } from '../online/crazySession';
import type { CrazySessionEnd, CrazySessionOptions, CrazySessionView } from '../online/crazySession';
import type { CrazyLook } from '../render/CrazyBoard';
import type { CrazyAir } from '../render/crazyAir';
import { crazyCast } from '../render/crazyCast';
import { styleHue } from '../render/gasHues';
import type { CrazySetup } from '../rules/create';
import { readCrazyTune } from '../rules/tune';
import type { CrazyTune } from '../rules/types';
import { CrazyAirLayer } from './CrazyAirLayer';
import { CrazyPlay } from './CrazyPlay';
import { CrazyRoomScreen } from './CrazyRoom';
import type { CrazyRoomLive } from './CrazyRoom';
import './crazy.css';

export interface CrazyGameProps {
  /** 새로 만들 방, 또는 들어갈 남의 방. */
  order: CrazyOrder | CrazyAd;
  /** user: 내 계정. 없으면 이 PC 안에서만 한다. drawn: 사무실에서 쓰는 내 캐릭터의 네 방향 그림. custom 이 거짓이면 아직 그리지 않은 기본 캐릭터다. */
  me: { name: string; user?: string; drawn?: { avatar: OfficeArt; custom: boolean } };
  /** 그 계정의 동료가 사무실에서 쓰는 캐릭터. 아직 그리지 않았으면 없다. 부를 때마다 같은 함수여야 한다. */
  artOf?(user: string): OfficeArt | undefined;
  /** 로비로 나간다. why 는 내가 나간 것이 아닐 때의 까닭이다. */
  onExit(why?: string): void;
}

/** 화면에 띄운 판. net 이 있으면 인터넷 판이다. */
interface Game { id: string; setup: CrazySetup; looks: readonly CrazyLook[]; mine: readonly number[]; net?: CrazyNetGame }

const plains = new Map<OfficePalette, OfficeArt>();
/** 캐릭터를 그리지 않은 사람의 모습. */
function plainArt(palette: OfficePalette): OfficeArt {
  let art = plains.get(palette);
  if (!art) plains.set(palette, art = officeArtFromPalette(palette));
  return art;
}
/** 옆 사람과 연습 상대의 모습: 사무실의 기본 캐릭터 여덟 가지. */
const staffArt = (look: number): OfficeArt => plainArt(OFFICE_DEFAULT_PALETTES[look]);

const NOWHERE: CrazySessionView = { room: null, leading: false, host: '', others: 0, playing: false, game: null, cut: false, pace: 'normal' };
const noWatch = () => () => undefined, noLook = () => NOWHERE;
/** 동료가 들어올 수 없게 된 방의 채팅 첫 줄. */
const CLOSED = { spent: CRAZY_END_WORDS.spent, off: '동료가 들어올 수 없는 방이에요. 사무실 같이 있기가 꺼져 있어서 연습 상대와만 할 수 있어요.', pair: '이 PC 에서만 하는 방이에요. 옆 사람이 나가면 다시 동료가 들어올 수 있어요.' };

export function CrazyGame({ order, me, artOf: friend, onExit }: CrazyGameProps) {
  const joining = 'room' in order, quick = 'quick' in order && order.quick;
  const [prefs, setPrefs] = useState(loadCrazyPrefs), [air, setAir] = useState<CrazyAir | null>(null), [notice, setNotice] = useState<string>();
  const [port] = useState(() => (me.user && !quick ? crazyPort() : null));
  /** 이 계정이 연 치장과, 그 가운데 이 PC 에서 입어 둔 차림(이 계정이 아직 못 연 조각은 벗긴다). */
  const [closet] = useState(() => new CrazyCloset(me.user)), styles = prefs.styles.map((style) => dressed(style, openedWear(closet.counts, readCrazyWear(style.wear))));
  /** 이 PC 안의 방. 남의 방에 들어가는 동안에는 없다. */
  const [local, setLocal] = useState<CrazyRoom | null>(() => ('room' in order ? null : crazyRoom(order, me.name, styles, port ? 0 : undefined, crazyTuned(prefs.tune))));
  /** 열거나 들어갈 인터넷 방. 이 PC 안에서만 하면 null 이다. */
  const [door, setDoor] = useState<'new' | CrazyAd | null>(() => ('room' in order ? order : port ? 'new' : null)), [session, setSession] = useState<CrazySession | null>(null);
  const view = useSyncExternalStore(session?.watch ?? noWatch, session?.look ?? noLook, session?.look ?? noLook), room = session ? view.room : local;
  const { reduce } = useMotionPref(), known = useRef(new Set<number>());

  // 미리보기의 가짜 계정에는 그린 캐릭터가 없다. 그때는 이 PC 의 그림 파일에 든 것을 쓴다(개발 실행에만 들어 있다).
  const myArt = useMemo(() => (me.drawn?.custom ? me.drawn.avatar : crazyCast.me ?? me.drawn?.avatar ?? staffArt(0)), [me.drawn]);
  const portrait = useCallback((mine: boolean, user: string | null | undefined, look: number) => (mine ? myArt : user ? friend?.(user) ?? plainArt(officeDefaultPaletteFor(user)) : staffArt(look)), [myArt, friend]);
  const artOf = useCallback(({ kind, user, look }: CrazySeat) => portrait(kind === 'me', user, look), [portrait]);
  /** 이 PC 안에서 돌 판. */
  const solo = (from: CrazyRoom): Game => {
    const { people, mine } = crazyEntry(from), seed = createSeed();
    return { id: String(seed), setup: crazySetup(from, seed), looks: people.map((seat) => ({ name: seat.name, art: artOf(seat), style: seat.style })), mine };
  };
  const shared = (net: CrazyNetGame): Game => {
    const { mode, map, goal, pace, tune, players } = net.sync.sure, { mine } = net;
    return {
      id: `net${net.g}`, net, mine: [mine], setup: { seed: 0, mode, map, goal, pace, tune, players: players.map(({ team, kit, spot }) => ({ team: team as 0 | 1, kit, spot })) },
      looks: net.people.map(({ name, user, look, style }, i) => ({ name, art: portrait(i === mine, user, look), style })),
    };
  };
  const [back, setBack] = useState(quick), [game, setGame] = useState<Game | null>(() => (quick ? solo(local!) : null));
  /** 두고 방으로 나온 판 · 넘어가려던 판이 그새 없어졌을 때 방 화면을 새로 여는 수. */
  const [away, setAway] = useState<CrazyNetGame | null>(null), [turn, setTurn] = useState(0);

  const latest = useRef({ local, onExit });
  useEffect(() => { latest.current = { local, onExit }; });
  useEffect(() => {
    if (!door) return undefined;
    let gone = false, made: CrazySession | null = null;
    const end = (why: CrazySessionEnd) => {
      if (gone) return;
      gone = true;
      // 나만 있던 방이면 쫓아내지 않는다. 그 방 그대로 이 PC 안에서 이어 한다.
      const last = made?.view, mine = last ? last.leading && last.others === 0 : door === 'new';
      if (!mine) { latest.current.onExit(CRAZY_END_WORDS[why]); return; }
      setLocal((old) => crazyCompany(last?.room ? crazyUnplug(last.room, styles[1]) : old!));
      setSession(null); setDoor(null); setNotice(why === 'spent' ? CLOSED.spent : CLOSED.off);
      setGame((old) => (old?.net ? null : old));
    };
    if (!port || !me.user) { end('off'); return undefined; }
    const options: CrazySessionOptions = { port, me: { user: me.user, name: me.name, kit: 'spray', style: styles[0] }, onEnd: end };
    void (door === 'new' ? CrazySession.open(options, () => latest.current.local!) : CrazySession.join(options, door.room, door.rules)).then((got) => {
      if (typeof got === 'string') end(got);
      else if (gone) got.leave();
      else { made = got; setSession(got); }
    });
    return () => { gone = true; made?.leave(); };
  }, [door]); // eslint-disable-line react-hooks/exhaustive-deps
  // 통로가 열리기 전에 연습 상대와 시작했으면, 열린 방도 판이 도는 중으로 둔다.
  useEffect(() => { if (session && game && !game.net) session.alone(true); }, [session, game]);
  // 창이 가려진 동안 인터넷 판의 내 자리는 연습 상대가 잇는다.
  useEffect(() => {
    if (!session) return undefined;
    const look = () => session.cover(document.hidden);
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [session]);

  const keep = useCallback((next: CrazyPrefs) => { setPrefs(next); saveCrazyPrefs(next); }, []);
  const change = useCallback((action: CrazyRoomAction) => {
    if (session) { session.act(action); return; }
    setLocal((old) => old && changeCrazyRoom(old, action));
    if (port && action.type === 'leave' && latest.current.local?.seats[action.at]?.kind === 'guest') { setNotice(undefined); setDoor('new'); }
  }, [session, port]);
  /** 조절판에서 바꾼 값은 이 방의 세부 규칙이 되고, 다음에 여는 방에도 쓰게 이 PC 에 남는다. */
  const tune = useMemo(() => readCrazyTune(room?.tune), [room?.tune]);
  const retune = (next: CrazyTune) => { keep({ ...prefs, tune: next }); change({ type: 'tune', tune: crazyTuned(next) }); };
  /** 옆 사람을 부른다. 한 키보드로 둘이 하면 이 PC 안에서만 하는 방이다. */
  const pair = () => { setLocal(changeCrazyRoom(crazyUnplug(view.room!, styles[1]), { type: 'guest' })); setSession(null); setDoor(null); setNotice(CLOSED.pair); };

  const own = room?.seats.find((seat) => seat?.kind === 'me')?.style ?? styles[0], hue = styleHue(own), { dark, light, ink } = crazySetOf(own.wear, JET) ?? CRAZY_HUES[own.hue];
  useEffect(() => { air?.dye(hue); }, [air, hue]);

  /** 지금 도는, 내 자리가 있는 인터넷 판. */
  const open = view.playing && view.game && !view.game.over && view.game.mine >= 0 ? view.game : null, opened = open !== null && open !== away;
  /** 판으로 넘어간다. 동료가 있는데 아직 열린 판이 없으면 넘어갈 수 없다 — 판은 방장이 열고, 열리면 모두 같이 넘어간다. */
  const start = (x: number, y: number): boolean => {
    if (open) { session!.stray(false); setAway(null); } else if (session) {
      session.alone(true);
      if (session.view.others > 0 || !session.view.playing) return false;
    }
    const from = (session ? session.view.room : room)!, go = () => {
      if (open && (session!.done || session!.view.game !== open)) { setTurn((n) => n + 1); return; }
      setGame(open ? shared(open) : solo(from));
      if (!session) change({ type: 'start' });
    };
    if (air) air.cover(x, y, () => { go(); air.clear(); }); else go();
    return true;
  };
  /** 판에서 방으로. 도는 인터넷 판이면 내 자리는 연습 상대가 잇고, 끝나기 전이면 돌아갈 수 있다. */
  const toRoom = () => {
    if (game?.net) { if (!game.net.over) setAway(game.net); session?.stray(true); } else session?.alone(false);
    setBack(true); setGame(null);
  };
  // 보고 있던 인터넷 판이 새 판으로 바뀌었거나, 모두 방으로 나가서 접혔다.
  useEffect(() => {
    if (!game?.net || view.game === game.net) return;
    if (open) setGame(shared(open)); else if (!game.net.over) { setBack(true); setGame(null); }
  }, [view.game]); // eslint-disable-line react-hooks/exhaustive-deps

  const live: CrazyRoomLive | undefined = session ? {
    leading: view.leading, host: view.host, others: view.others, cut: view.cut, opened, playing: view.playing && !opened && (!view.leading || view.game !== null),
    onBegin: () => session.start(createSeed()), onPair: pair,
  } : undefined;
  return (
    <div className="cz-host" style={{ '--gas-dark': dark, '--gas-light': light, '--gas-deep': ink } as CSSProperties}>
      <CrazyAirLayer reduce={reduce} onAir={setAir} />
      {game
        ? <CrazyPlay
            key={game.id} setup={game.setup} looks={game.looks} mine={game.mine} air={air} known={known.current} closet={closet} skill={room?.skill ?? 1} onSkill={(skill) => change({ type: 'skill', skill })} prefs={prefs} onPrefs={keep} tune={tune} onTune={retune}
            online={game.net && session ? { session, game: game.net, cut: view.cut } : undefined} visitors={game.net ? 0 : view.others}
            onAgain={() => { session?.alone(true); return !session || session.view.playing; }} onLeave={toRoom}
            onDone={(winner) => { if (session) session.settle(winner); else change({ type: 'end', winner }); }}
          />
        : room?.seats.some((seat) => seat?.kind === 'me')
          ? <CrazyRoomScreen key={turn} room={room} live={live} notice={notice} change={change} artOf={artOf} air={air} back={back} prefs={prefs} onPrefs={keep} closet={closet} onLeave={() => onExit()} onStart={start} />
          : <Waiting name={joining ? order.title : ''} onStop={() => onExit()} />}
    </div>
  );
}

/** 남의 방에 들어가는 동안. 대개 눈 깜짝할 사이라 글은 조금 뒤에 나타난다. */
function Waiting({ name, onStop }: { name: string; onStop(): void }) {
  const stop = useRef(onStop);
  useEffect(() => { stop.current = onStop; });
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); stop.current(); } };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  }, []);
  return (
    <section className="cz-screen cz-wait" aria-label="미친놈들 아케이드">
      <p role="status"><b>{name}</b>방에 들어가고 있어요</p>
      <button type="button" onClick={onStop}>그만두기<kbd>Esc</kbd></button>
    </section>
  );
}
