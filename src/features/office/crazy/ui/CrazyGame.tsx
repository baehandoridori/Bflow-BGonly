/**
 * 미친놈들 아케이드의 문: 방 ↔ 판을 오간다. 게임방(club/ClubHost.tsx)이 화면 가득 띄우고, 나갈 때 로비로 돌아간다. 화면의 공기는 두 화면에 걸쳐
 * 한 장이고, 판이 열릴 때 준비 단추에서 터진 방귀가 화면을 덮었다가 걷힌다.
 * 서버 · 실시간 통로 · 파일을 쓰지 않는다 — 이 PC 안에서만 돌고, 남기는 것은 조절판 · 각도 · 소리 · 고른 방귀뿐이다(crazyPrefs.ts).
 * 화면에서 눈에 띄는 색 하나는 내 방귀 색이다.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useMotionPref } from '@/hooks/useMotionPref';
import { createSeed } from '../../../playground/arcade/games/prng';
import { OFFICE_DEFAULT_PALETTES, officeArtFromPalette } from '../../domain/officeSprite';
import type { OfficeArt } from '../../domain/officeSprite';
import { loadCrazyPrefs, saveCrazyPrefs } from '../crazyPrefs';
import type { CrazyPrefs } from '../crazyPrefs';
import { changeCrazyRoom, crazyEntry, crazyGoal, crazyRoom } from '../crazyRoom';
import type { CrazyOrder, CrazyRoom } from '../crazyRoom';
import { CRAZY_HUES } from '../crazyStyles';
import type { CrazyLook } from '../render/CrazyBoard';
import type { CrazyAir } from '../render/crazyAir';
import { crazyCast } from '../render/crazyCast';
import { RAINBOW } from '../render/gasHues';
import type { CrazySetup } from '../rules/create';
import { CRAZY_PACES } from '../rules/tune';
import type { CrazyTune } from '../rules/types';
import { CrazyAirLayer } from './CrazyAirLayer';
import { CrazyPlay } from './CrazyPlay';
import { CrazyRoomScreen } from './CrazyRoom';
import './crazy.css';

export interface CrazyGameProps {
  order: CrazyOrder;
  /** drawn: 사무실에서 쓰는 내 캐릭터의 네 방향 그림. custom 이 거짓이면 아직 그리지 않은 기본 캐릭터다. */
  me: { name: string; drawn?: { avatar: OfficeArt; custom: boolean } };
  onExit(): void;
}

interface Game { id: number; setup: CrazySetup; looks: readonly CrazyLook[]; mine: readonly number[] }

const staff = new Map<number, OfficeArt>();
/** 옆 사람과 연습 상대의 모습: 사무실의 기본 캐릭터 여덟 가지. */
function staffArt(look: number): OfficeArt {
  let art = staff.get(look);
  if (!art) staff.set(look, art = officeArtFromPalette(OFFICE_DEFAULT_PALETTES[look]));
  return art;
}

function open(room: CrazyRoom, tune: CrazyTune, artOf: (look: number) => OfficeArt): Game {
  const { people, players, mine } = crazyEntry(room), seed = createSeed();
  return { id: seed, setup: { seed, mode: room.mode, map: room.map, goal: crazyGoal(room), pace: CRAZY_PACES[room.pace], tune, players }, looks: people.map(({ name, look, style }) => ({ name, art: artOf(look), style })), mine };
}

export function CrazyGame({ order, me, onExit }: CrazyGameProps) {
  const [room, change] = useReducer(changeCrazyRoom, null, () => crazyRoom(order, me.name, loadCrazyPrefs().styles));
  const [prefs, setPrefs] = useState(loadCrazyPrefs), [back, setBack] = useState(order.quick), [air, setAir] = useState<CrazyAir | null>(null);
  const { reduce } = useMotionPref(), known = useRef(new Set<number>());
  // 미리보기의 가짜 계정에는 그린 캐릭터가 없다. 그때는 이 PC 의 그림 파일에 든 것을 쓴다(개발 실행에만 들어 있다).
  const { drawn } = me, myArt = useMemo(() => (drawn?.custom ? drawn.avatar : crazyCast.me ?? drawn?.avatar ?? staffArt(0)), [drawn]);
  const artOf = useCallback((look: number) => (look === 0 ? myArt : staffArt(look)), [myArt]);
  const [game, setGame] = useState<Game | null>(() => (order.quick ? open(room, prefs.tune, artOf) : null));
  const keep = useCallback((next: CrazyPrefs) => { setPrefs(next); saveCrazyPrefs(next); }, []);
  const { hue } = room.seats.find((seat) => seat?.kind === 'me')!.style, { dark, light, ink } = CRAZY_HUES[hue];
  useEffect(() => { air?.dye(dark, hue === RAINBOW); }, [air, dark, hue]);
  const start = (x: number, y: number) => {
    const go = () => { setGame(open(room, prefs.tune, artOf)); change({ type: 'start' }); };
    if (air) air.cover(x, y, () => { go(); air.clear(); }); else go();
  };

  return (
    <div className="cz-host" style={{ '--gas-dark': dark, '--gas-light': light, '--gas-deep': ink } as CSSProperties}>
      <CrazyAirLayer reduce={reduce} onAir={setAir} />
      {game
        ? <CrazyPlay
            key={game.id} setup={game.setup} looks={game.looks} mine={game.mine} air={air} known={known.current} skill={room.skill} onSkill={(skill) => change({ type: 'skill', skill })} prefs={prefs} onPrefs={keep}
            onDone={(winner) => change({ type: 'end', winner })} onLeave={() => { setBack(true); setGame(null); }}
          />
        : <CrazyRoomScreen room={room} change={change} artOf={artOf} air={air} back={back} prefs={prefs} onPrefs={keep} onLeave={onExit} onStart={start} />}
    </div>
  );
}
