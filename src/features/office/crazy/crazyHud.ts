/** 판 둘레에 보일 것을 규칙의 상태에서 고른다(설계 §7.3). 화면(ui/CrazyPlay.tsx)은 이 답이 달라질 때만 다시 그린다. */
import { crazyKeyNames } from './crazyKeys.ts';
import type { CrazyKeyNames } from './crazyKeys.ts';
import { crazyPressure } from './crazyStage.ts';
import { crossBoss } from './rules/boss.ts';
import { closeTick, lastRing, ringTick } from './rules/gas.ts';
import { goalTick, teamScore } from './rules/lives.ts';
import { handAt, poopWait } from './rules/poop.ts';
import { CRAZY_TPS, CURSE } from './rules/types.ts';
import type { CrazyKit, CrazyMatch, CrazyPlayer } from './rules/types.ts';
import { dragOf } from './rules/walk.ts';

/** 이 키보드로 하는 한 사람. */
export interface CrazyMine {
  seat: number;
  state: CrazyPlayer['state'];
  reach: number;
  cap: number;
  slippers: number;
  boot: boolean;
  glove: boolean;
  /** 손에 든 것과, 그 가운데 지금 쓸 것의 번째(없으면 -1). */
  hand: readonly number[];
  next: number;
  /** 응가를 던질 수 있게 되기까지 남은 초. 0 이면 던질 수 있다. */
  lock: number;
  kit: CrazyKit;
  /** 비상용 키가 지금 듣는지. 방향제는 갇혔을 때, 산데비스탄은 걸어 다닐 때다. */
  ready: boolean;
  ride: CrazyPlayer['ride'];
  spells: readonly CrazySpell[];
}

/** 잠깐 걸려 있는 것(sande 는 내가 켠 산데비스탄, slow 는 남이 켜서 느려진 것). left 는 남은 초이고, 소리 없는 방귀는 남은 풍선의 수다. */
export interface CrazySpell { kind: 'sande' | 'slow' | 'cola' | 'turn' | 'leak' | 'clog' | 'hush'; left: number }
const CURSES = { [CURSE.turn]: 'turn', [CURSE.leak]: 'leak', [CURSE.clog]: 'clog' } as const;

export interface CrazyHud {
  clock: { label: string; time: string; hurry: boolean };
  /** 자리마다의 상태. 끝난 판에서는 이긴 편이 모두 won 이다(먼저 터진 우리 팀도). */
  states: readonly (CrazyPlayer['state'] | 'won')[];
  /** 자리마다 터지기까지 남은 몫(1 → 0). 갇히지 않았으면 1 이다. */
  breath: readonly number[];
  /** 자리마다 적을 수: 남은 목숨이나 점수. 목숨이 하나뿐인 판이면 null 이다. */
  counts: readonly (number | null)[];
  /** 팀전이면 두 팀의 합. 적을 수가 없으면 null. */
  sums: readonly number[] | null;
  /** 재우기에서 거대 명훈카와: 졸린 몫(0~1)과 지금의 기분(보통 · 짜증 남 · 자빠짐 · 잠듦). */
  boss: { part: number; mood: 'calm' | 'cross' | 'flop' | 'sleep' } | null;
  /** 판 바깥의 공기가 찬 정도(0~1). */
  air: number;
  mine: readonly CrazyMine[];
  /** 갇혔거나 떠나 있는 사람이 지금 당장 알아야 할 것. */
  alerts: readonly string[];
  /** 진 사람이 할 수 있는 일. */
  tips: readonly string[];
  /** 이 키보드의 사람이 모두 져서 구경만 한다. */
  watching: boolean;
}

/** 틱을 실제 초로 고친다. 빠른 판의 초는 그만큼 빨리 간다. */
const secondsOf = (match: CrazyMatch, ticks: number): number => Math.ceil(ticks / CRAZY_TPS / match.pace);
const clockFace = (left: number): string => `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;

function clockOf(match: CrazyMatch): CrazyHud['clock'] {
  if (match.over) return { label: '판이 끝났어요', time: '', hurry: false };
  if (match.goal.kind === 'time') { const left = secondsOf(match, goalTick(match) - match.tick); return { label: '남은 시간', time: clockFace(left), hurry: left <= 10 }; }
  const next = Array.from({ length: lastRing(match) + 1 }, (_, ring) => ringTick(match, ring)).find((at) => at > match.tick);
  if (next === undefined) return { label: '방귀가 끝까지 찼어요', time: '', hurry: true };
  const left = secondsOf(match, next - match.tick), waiting = match.tick < ringTick(match, 0);
  return { label: waiting ? '방귀가 조여 오기까지' : '다음 칸이 차기까지', time: clockFace(left), hurry: !waiting || left <= 10 };
}

/** 그 사람을 느려지게 한 사람. 여럿이면 가장 늦게 풀리는 쪽이고, 느려지지 않았으면 null. */
function quickest(match: CrazyMatch, p: CrazyPlayer): CrazyPlayer | null {
  if (match.over || p.state !== 'on' || dragOf(match, p.seat) === 1) return null;
  return match.players.reduce((a, b) => (b.sandeUntil > a.sandeUntil ? b : a));
}

function alertOf(match: CrazyMatch, p: CrazyPlayer, keys: CrazyKeyNames, names: readonly string[]): string | null {
  if (p.state === 'away') return `${secondsOf(match, p.backAt - match.tick)}초 뒤에 다시 나와요${match.goal.kind === 'lives' ? `. 남은 목숨은 ${p.lives}개예요` : ''}`;
  if (p.state === 'on') { const quick = quickest(match, p); return quick && `${names[quick.seat]}의 산데비스탄! ${secondsOf(match, quick.sandeUntil - match.tick)}초 동안 느려져요`; }
  if (p.state !== 'caught') return null;
  if (p.kit === 'spray') return `${keys.use} 를 누르면 방향제로 바로 빠져나와요`;
  const friend = match.players.some((q) => q !== p && q.team === p.team && q.state === 'on');
  if (match.mode === 'solo') return '개인전이라 구해 줄 사람이 없어요. 적에게 닿지 않게 버텨 보세요';
  if (match.closing && match.tick >= closeTick(match, Math.round(p.x), Math.round(p.z))) return '조여 온 방귀 속이라 우리 팀도 구할 수 없어요';
  if (match.boss) return friend ? `우리 편이 와서 닿으면 살아요${crossBoss(match.boss) ? '. 짜증 난 명훈카와가 깔아뭉개러 와요' : ''}` : '구해 줄 사람이 없어요';
  return friend ? '우리 팀이 와서 닿으면 살아요' : '구해 줄 우리 팀이 없어요. 적에게 닿지 않게 버텨 보세요';
}

/** 진 사람의 안내. 둘이 하면 두 줄이 나란히 서므로 짧게 적는다. */
const tipOf = (match: CrazyMatch, p: CrazyPlayer, keys: CrazyKeyNames, _names: readonly string[], pair: boolean): string | null =>
  (p.state !== 'out' || !match.tune.puffs ? null : pair ? `${keys.turn} 창문, ${keys.drop} 방구` : `${keys.turn} 로 창문을 고르고 ${keys.drop} 로 방구를 뀌어 넣어요`);

function spellsOf(match: CrazyMatch, p: CrazyPlayer): CrazySpell[] {
  const left = (until: number) => secondsOf(match, until - match.tick), out: CrazySpell[] = [], quick = quickest(match, p);
  if (match.tick < p.sandeUntil) out.push({ kind: 'sande', left: left(p.sandeUntil) });
  else if (quick) out.push({ kind: 'slow', left: left(quick.sandeUntil) });
  if (match.tick < p.colaUntil) out.push({ kind: 'cola', left: left(p.colaUntil) });
  if (p.curse !== CURSE.none) out.push({ kind: CURSES[p.curse], left: left(p.curseUntil) });
  if (p.hush > 0) out.push({ kind: 'hush', left: p.hush });
  return out;
}

/** 그 사람에게 적을 수. */
const countOf = (match: CrazyMatch, p: CrazyPlayer): number | null => (match.goal.kind === 'time' ? p.tally.score : match.goal.count > 1 ? p.lives : null);

export function crazyHud(match: CrazyMatch, mine: readonly number[], names: readonly string[]): CrazyHud {
  const over = match.over !== null, people = mine.map((seat) => match.players[seat]), lock = secondsOf(match, poopWait(match)), counts = match.players.map((p) => countOf(match, p));
  const say = (pick: typeof tipOf) => (over ? [] : people.flatMap((p, pad) => {
    const text = pick(match, p, crazyKeyNames(people.length, pad), names, people.length > 1);
    return text === null ? [] : [people.length > 1 ? `${names[p.seat]}: ${text}` : text];
  }));
  return {
    clock: clockOf(match),
    states: match.players.map((p) => (match.over?.winner === p.team ? 'won' : p.state)),
    breath: match.players.map((p) => (p.state === 'caught' ? Math.ceil(20 * Math.max(0, (p.popAt - match.tick) / Math.max(1, p.popAt - p.caughtAt))) / 20 : 1)),
    counts,
    sums: match.mode !== 'team' || counts.includes(null) ? null : [0, 1].map((team) => match.players.reduce((sum, p, i) => sum + (p.team === team ? counts[i]! : 0), 0)),
    boss: match.boss && { part: match.boss.drowsy / match.boss.full, mood: match.boss.act === 'sleep' || match.boss.act === 'flop' ? match.boss.act : crossBoss(match.boss) ? 'cross' : 'calm' },
    air: crazyPressure(match),
    mine: people.map((p) => {
      const { seat, state, reach, cap, slippers, boot, glove, hand, kit, ride } = p;
      return { seat, state, reach, cap, slippers, boot, glove, hand: [...hand], next: handAt(match, p), lock, kit, ready: kit === 'spray' ? state === 'caught' : kit === 'sande' && state === 'on' && p.slide === 0, ride, spells: spellsOf(match, p) };
    }),
    alerts: say(alertOf),
    tips: say(tipOf),
    watching: !over && people.every((p) => p.state === 'out'),
  };
}

/** 팀전의 두 팀. 색은 render/crazyArt.ts 의 CRAZY_TEAM_COLORS 와 짝이다. */
export const CRAZY_TEAM_NAMES = ['파랑 팀', '빨강 팀'] as const;

/** 점수전의 결과: 높은 쪽부터(개인전이면 셋까지) 적고, 점수가 같은데 이긴 쪽이 있으면 까닭을 붙인다. */
function scoreLine(match: CrazyMatch, names: readonly string[]): string {
  const { winner } = match.over!, teams = [...new Set(match.players.map((p) => p.team))].map((team) => ({ team, score: teamScore(match, team) }));
  teams.sort((a, b) => b.score - a.score || Number(b.team === winner) - Number(a.team === winner) || a.team - b.team);
  const line = teams.slice(0, 3).map(({ team, score }) => `${match.mode === 'team' ? CRAZY_TEAM_NAMES[team as 0 | 1] : names[team]} ${score}점`).join(' · ');
  return teams.length > 1 && teams[0].score === teams[1].score ? `${line}. 덜 터진 쪽이 이겼어요` : line;
}

export interface CrazyVerdict { tone: 'win' | 'lose' | 'draw'; title: string; sub: string }

/** 끝난 판의 말. 한 키보드의 두 사람이 갈렸으면 '이겼어요' 대신 누가 이겼는지 말한다. */
export function crazyVerdict(match: CrazyMatch, mine: readonly number[], names: readonly string[]): CrazyVerdict {
  const winner = match.over?.winner ?? -1;
  if (match.boss) {
    const seconds = Math.round(match.over!.at / CRAZY_TPS / match.pace), minutes = Math.floor(seconds / 60);
    if (winner === 0) return { tone: 'win', title: '재웠어요!', sub: `${minutes > 0 ? `${minutes}분 ` : ''}${seconds % 60}초 만에 잠들었어요` };
    return { tone: 'lose', title: '졌어요', sub: `졸음이 ${Math.floor((100 * match.boss.drowsy) / match.boss.full)}%까지 찼어요` };
  }
  const timed = match.goal.kind === 'time';
  if (winner < 0) return { tone: 'draw', title: '비겼어요', sub: timed ? '점수도 터진 수도 같아요' : '마지막 사람들이 한꺼번에 터졌어요' };
  const won = match.players.filter((p) => p.team === winner).map((p) => p.seat), ours = mine.filter((seat) => won.includes(seat));
  const who = won.map((seat) => names[seat]).join(' · '), side = match.mode === 'team' ? CRAZY_TEAM_NAMES[winner as 0 | 1] : who;
  // 마지막 사람들이 한꺼번에 터지면 적을 더 많이 가둔 쪽이 이긴다(rules/step.ts 의 judge). 그때는 버틴 사람이 없다.
  const last = won.some((seat) => match.players[seat].state !== 'out');
  return {
    tone: ours.length > 0 ? 'win' : 'lose',
    title: ours.length === 0 ? '졌어요' : ours.length === mine.length ? '이겼어요!' : `${side} 승리!`,
    sub: timed ? scoreLine(match, names) : !last ? `한꺼번에 터졌어요. 적을 더 많이 가둔 ${match.mode === 'team' ? '팀' : '사람'}: ${side}`
      : match.mode === 'team' ? `${side}: ${who}` : `끝까지 버틴 사람: ${who}`,
  };
}

/**
 * 고른 글자 밑의 줄: 폭이 PICK_LINE 인 조각을 글자만 하게 줄여 놓는다.
 * 1점짜리를 늘리지 않는다 — 배율 150% 화면에서는 그 1점이 먼저 2점으로 맞춰진 뒤 늘어나 글자보다 길어진다.
 */
export const PICK_LINE = 100;
export const pickLine = (left: number, bottom: number, width: number): string => `translate(${left}px, ${bottom}px) scaleX(${width / PICK_LINE})`;
