/** 판 둘레에 보일 것을 규칙의 상태에서 고른다(설계 §7.3). 화면(ui/CrazyPlay.tsx)은 이 답이 달라질 때만 다시 그린다. */
import { crazyKeyNames } from './crazyKeys.ts';
import { closeTick, lastRing, ringTick } from './rules/gas.ts';
import { poopWait } from './rules/poop.ts';
import { CRAZY_TPS } from './rules/types.ts';
import type { CrazyKit, CrazyMatch, CrazyPlayer } from './rules/types.ts';

/** 이 키보드로 하는 한 사람. */
export interface CrazyMine {
  seat: number;
  state: CrazyPlayer['state'];
  reach: number;
  cap: number;
  slippers: number;
  poops: number;
  /** 응가를 던질 수 있게 되기까지 남은 초. 0 이면 던질 수 있다. */
  lock: number;
  kit: CrazyKit;
  ride: CrazyPlayer['ride'];
}

export interface CrazyHud {
  clock: { label: string; time: string; hurry: boolean };
  /** 자리마다의 상태. 끝난 판에서는 이긴 편이 모두 won 이다(먼저 터진 우리 팀도). */
  states: readonly (CrazyPlayer['state'] | 'won')[];
  mine: readonly CrazyMine[];
  /** 지금 할 수 있는 일의 안내. */
  tips: readonly string[];
  /** 이 키보드의 사람이 모두 져서 구경만 한다. */
  watching: boolean;
}

function clockOf(match: CrazyMatch): CrazyHud['clock'] {
  if (match.over) return { label: '판이 끝났어요', time: '', hurry: false };
  const next = Array.from({ length: lastRing(match) + 1 }, (_, ring) => ringTick(match, ring)).find((at) => at > match.tick);
  if (next === undefined) return { label: '방귀가 끝까지 찼어요', time: '', hurry: true };
  const left = Math.ceil((next - match.tick) / CRAZY_TPS), waiting = match.tick < ringTick(match, 0);
  return { label: waiting ? '방귀가 조여 오기까지' : '다음 칸이 차기까지', time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, hurry: !waiting || left <= 10 };
}

function tipOf(match: CrazyMatch, p: CrazyPlayer, people: number, pad: number): string | null {
  const keys = crazyKeyNames(people, pad);
  if (p.state === 'out') return match.tune.puffs ? `${keys.turn} 로 창문을 고르고 ${keys.drop} 로 방구를 뀌어 넣어요` : null;
  if (p.state !== 'caught') return null;
  if (p.kit === 'spray') return `${keys.use} 를 누르면 방향제로 바로 빠져나와요`;
  if (match.mode === 'solo') return '개인전이라 구해 줄 사람이 없어요. 적에게 닿지 않게 버텨 보세요';
  if (match.closing && match.tick >= closeTick(match, Math.round(p.x), Math.round(p.z))) return '조여 온 방귀 속이라 우리 팀도 구할 수 없어요';
  return match.players.some((q) => q.team === p.team && q.state === 'on') ? '우리 팀이 와서 닿으면 살아요' : '구해 줄 우리 팀이 없어요. 적에게 닿지 않게 버텨 보세요';
}

export function crazyHud(match: CrazyMatch, mine: readonly number[], names: readonly string[]): CrazyHud {
  const over = match.over !== null, people = mine.map((seat) => match.players[seat]), lock = Math.ceil(poopWait(match) / CRAZY_TPS);
  return {
    clock: clockOf(match),
    states: match.players.map((p) => (match.over?.winner === p.team ? 'won' : p.state)),
    mine: people.map(({ seat, state, reach, cap, slippers, poops, kit, ride }) => ({ seat, state, reach, cap, slippers, poops, lock, kit, ride })),
    tips: over ? [] : people.flatMap((p, pad) => {
      const tip = tipOf(match, p, people.length, pad);
      return tip === null ? [] : [people.length > 1 ? `${names[p.seat]}: ${tip}` : tip];
    }),
    watching: !over && people.every((p) => p.state === 'out'),
  };
}

/** 팀전의 두 팀. 색은 render/crazyArt.ts 의 CRAZY_TEAM_COLORS 와 짝이다. */
export const CRAZY_TEAM_NAMES = ['파랑 팀', '빨강 팀'] as const;

export interface CrazyVerdict { tone: 'win' | 'lose' | 'draw'; title: string; sub: string }

/** 끝난 판의 말. 한 키보드의 두 사람이 갈렸으면 '이겼어요' 대신 누가 이겼는지 말한다. */
export function crazyVerdict(match: CrazyMatch, mine: readonly number[], names: readonly string[]): CrazyVerdict {
  const winner = match.over?.winner ?? -1;
  if (winner < 0) return { tone: 'draw', title: '비겼어요', sub: '마지막 사람들이 한꺼번에 터졌어요' };
  const won = match.players.filter((p) => p.team === winner).map((p) => p.seat), ours = mine.filter((seat) => won.includes(seat));
  const who = won.map((seat) => names[seat]).join(' · '), side = match.mode === 'team' ? CRAZY_TEAM_NAMES[winner as 0 | 1] : who;
  // 마지막 사람들이 한꺼번에 터지면 적을 더 많이 가둔 쪽이 이긴다(rules/step.ts 의 judge). 그때는 버틴 사람이 없다.
  const last = won.some((seat) => match.players[seat].state !== 'out');
  return {
    tone: ours.length > 0 ? 'win' : 'lose',
    title: ours.length === 0 ? '졌어요' : ours.length === mine.length ? '이겼어요!' : `${side} 승리!`,
    sub: !last ? `한꺼번에 터졌어요. 적을 더 많이 가둔 ${match.mode === 'team' ? '팀' : '사람'}: ${side}`
      : match.mode === 'team' ? `${side}: ${who}` : `끝까지 버틴 사람: ${who}`,
  };
}
