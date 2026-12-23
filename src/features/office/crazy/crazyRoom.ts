/**
 * 방: 누가 어느 자리에 있고, 무엇을 골랐고, 언제 시작할 수 있는가(설계 §7.2). 그리는 일과 때를 재는 일은 ui/CrazyRoom.tsx 가 한다.
 * 일(action) 하나에 새 방 하나가 나오고, 달라진 것이 없으면 받은 방을 그대로 준다. 인터넷으로 같이 하는 방에서는 방장의 PC 가 이 일들을
 * 차례대로 하고, 손님은 방장에게 부탁한다(online/crazyParty.ts).
 */
import { nextRandom } from '../../playground/arcade/games/prng.ts';
import type { CrazySkill } from './bots/brain.ts';
import { CRAZY_TEAM_NAMES } from './crazyHud.ts';
import { CRAZY_STYLES } from './crazyStyles.ts';
import type { CrazyStyle } from './crazyStyles.ts';
import type { CrazyTuned } from './crazyTuned.ts';
import type { CrazySetup } from './rules/create.ts';
import { CRAZY_SIDES } from './rules/maps.ts';
import { CRAZY_PACES, readCrazyTune } from './rules/tune.ts';
import type { CrazyGoal, CrazyKit, CrazyMapId, CrazyMode } from './rules/types.ts';

/** 로비에서 정한 것. quick 이면 방을 건너뛰고 정원을 채워 바로 판으로 간다. */
export interface CrazyOrder { title: string; max: number; quick: boolean }

/** 방에 있는 한 사람. 몇 번째 자리에 있는지가 곧 판의 시작 자리이고, 팀전이면 편이다(rules/maps.ts 의 CRAZY_SIDES). */
export interface CrazySeat {
  /** 나 · 같은 키보드의 옆 사람 · 인터넷으로 온 사람 · 연습 상대. */
  kind: 'me' | 'guest' | 'net' | 'bot';
  name: string;
  /** 생김새의 번호(0~7). 방 안에서 겹치지 않고, 이 PC 안에서만 하는 방에서는 0 이 나다. */
  look: number;
  kit: CrazyKit;
  style: CrazyStyle;
  ready: boolean;
  wins: number;
  /** 인터넷 방의 사람에게만: 접속 이름과 계정. */
  who?: string;
  user?: string;
}

/** 채팅 한 줄. at 은 말한 사람의 자리이고, 방이 알리는 말이면 null 이다. */
export interface CrazyLine { id: number; at: number | null; name: string; text: string }

export interface CrazyRoom {
  title: string;
  /** 열린 자리의 수. 자리는 맵의 시작 자리 여덟이고, 앞에서부터 이만큼 열려 있다. */
  max: number;
  mode: CrazyMode;
  /** 승패와, 저마다 고른 목숨의 수 · 분. 오갔다 와도 고른 수가 남는다. */
  goal: CrazyGoal['kind'];
  lives: number;
  minutes: number;
  /** 판의 빠르기(rules/tune.ts 의 CRAZY_PACES 의 번째). */
  pace: number;
  map: CrazyMapId;
  /** 연습 상대의 실력. 재우기에서는 거대 명훈카와의 성깔이다. */
  skill: CrazySkill;
  /** 세부 규칙: 방장이 조절판에서 바꾼 것. 없으면 모두 처음 값이다. */
  tune?: CrazyTuned;
  seats: readonly (CrazySeat | null)[];
  /** 옆 사람이 오면 쓸 방귀 색과 소리. */
  guest: CrazyStyle;
  chat: readonly CrazyLine[];
  /** 지금까지 오간 말의 수. 다음 말의 번호가 된다. */
  said: number;
}

export type CrazyRoomAction =
  | { type: 'bot' | 'leave' | 'open' | 'team' | 'ready'; at: number }
  /** 자리를 옮긴다. 거기에 누가 있으면 서로 바꾸고, 닫힌 자리면 연다. */
  | { type: 'move'; at: number; to: number }
  | { type: 'shuffle'; seed: number }
  /** start: 판에 들어간다. fold: 모두 판을 두고 방으로 나와서 그 판을 접었다(인터넷 방). */
  | { type: 'guest' | 'start' | 'fold' }
  | { type: 'kit'; at: number; kit: CrazyKit }
  | { type: 'style'; at: number; style: CrazyStyle }
  | { type: 'map'; map: CrazyMapId }
  | { type: 'mode'; mode: CrazyMode }
  | { type: 'goal'; goal: CrazyGoal['kind'] }
  /** 목숨의 수나 분. 지금 고른 승패의 것이다. */
  | { type: 'count'; count: number }
  | { type: 'pace'; pace: number }
  | { type: 'skill'; skill: CrazySkill }
  | { type: 'tune'; tune?: CrazyTuned }
  | { type: 'say'; at: number; text: string }
  /** 인터넷으로 한 사람이 들어온다. 빈자리가 없으면 연습 상대가 비켜 준다. */
  | { type: 'join'; who: string; user: string; name: string; kit: CrazyKit; style: CrazyStyle }
  /**
   * 판이 끝났다. winner 는 이긴 편의 번호(개인전이면 판에 들어간 차례, 재우기면 재웠을 때 0), 비기면 -1. 판이 도는 사이에 방이 달라질 수 있는
   * 인터넷 방에서는 이긴 사람들(won)을 함께 준다.
   */
  | { type: 'end'; winner: number; won?: readonly { look: number; name: string }[] };

export const CRAZY_SEATS = 8;
const CHAT_KEEP = 50, CHAT_LONG = 80;
/** 처음에 넣어 두는 연습 상대. */
const FIRST_BOTS = 3;
/** 연습 상대. 생김새의 번호는 1부터 이 차례다. */
const STAFF: readonly (readonly [name: string, kit: CrazyKit, hue: number, toot: number])[] = [
  ['뿡대리', 'mask', 0, 0], ['가스과장', 'sande', 2, 2], ['구린내차장', 'poop', 3, 3], ['뿌직인턴', 'mask', 1, 3], ['방구부장', 'spray', 0, 1], ['트림주임', 'mask', 4, 2], ['똥실장', 'poop', 3, 1],
];

/** styles 는 나와 옆 사람의 방귀 색과 소리, bots 는 처음에 넣어 둘 연습 상대의 수(바로 판으로 가면 정원까지 채운다), tune 은 이 PC 의 조절판에서 바꿔 둔 것이다. */
export function crazyRoom(order: CrazyOrder, me: string, styles: readonly CrazyStyle[] = CRAZY_STYLES, bots = FIRST_BOTS, tune?: CrazyTuned): CrazyRoom {
  let room: CrazyRoom = {
    title: order.title, max: order.max, mode: 'solo', goal: 'lives', lives: 1, minutes: 3, pace: 1, map: 'office', skill: 1, tune, chat: [], said: 0, guest: styles[1],
    seats: Array.from({ length: CRAZY_SEATS }, (_, at) => (at === 0 ? { kind: 'me', name: me, look: 0, kit: 'spray', style: styles[0], ready: false, wins: 0 } : null)),
  };
  for (let at = 1; at < (order.quick ? order.max : Math.min(order.max, bots + 1)); at++) room = hire(room, at);
  return room;
}

const sit = (room: CrazyRoom, at: number, seat: CrazySeat | null): CrazyRoom => ({ ...room, seats: room.seats.map((old, i) => (i === at ? seat : old)) });
const unready = (room: CrazyRoom, who = (_: CrazySeat) => true): CrazyRoom => ({ ...room, seats: room.seats.map((seat) => (seat?.ready && who(seat) ? { ...seat, ready: false } : seat)) });
const teamSize = (room: CrazyRoom, side: 0 | 1): number => room.seats.filter((seat, at) => seat && CRAZY_SIDES[at] === side).length;
const newcomer = (room: CrazyRoom, at: number, who: Omit<CrazySeat, 'ready' | 'wins'>): CrazyRoom => sit(room, at, { ...who, ready: false, wins: 0 });
const freeLooks = (room: CrazyRoom): number[] => STAFF.map((_, i) => i + 1).filter((look) => !room.seats.some((seat) => seat?.look === look));
/** 새 사람이 앉을 자리: 열린 빈자리, 없으면 마지막 연습 상대의 자리. 둘 다 없으면 -1. */
function seatFor(room: CrazyRoom): number {
  const free = room.seats.findIndex((one, i) => !one && i < room.max);
  return free >= 0 ? free : room.seats.map((one) => one?.kind).lastIndexOf('bot');
}

/** 다음에 부르면 올 연습 상대. 여덟이 다 차 있으면 null. */
export function crazyHire(room: CrazyRoom): Omit<CrazySeat, 'ready' | 'wins'> | null {
  const [look] = freeLooks(room);
  if (look === undefined) return null;
  const [name, kit, hue, toot] = STAFF[look - 1];
  return { kind: 'bot', name, look, kit, style: { hue, toot } };
}

const hire = (room: CrazyRoom, at: number): CrazyRoom => { const who = crazyHire(room); return who ? newcomer(room, at, who) : room; };

function move(room: CrazyRoom, at: number, to: number): CrazyRoom {
  if (at === to || !room.seats[at]) return room;
  return unready({ ...room, max: Math.max(room.max, to + 1), seats: room.seats.map((seat, i) => (i === at ? room.seats[to] : i === to ? room.seats[at] : seat)) });
}

function speak(room: CrazyRoom, at: number | null, name: string, text: string): CrazyRoom {
  return { ...room, said: room.said + 1, chat: [...room.chat, { id: room.said, at, name, text }].slice(-CHAT_KEEP) };
}

export function changeCrazyRoom(room: CrazyRoom, action: CrazyRoomAction): CrazyRoom {
  const seat = 'at' in action ? room.seats[action.at] : null;
  switch (action.type) {
    case 'bot': return seat || action.at >= room.max ? room : unready(hire(room, action.at));
    case 'guest': {
      if (room.seats.some((one) => one?.kind === 'guest')) return room;
      const at = seatFor(room), cleared = sit(room, at, null), looks = freeLooks(cleared);
      return unready(newcomer(cleared, at, { kind: 'guest', name: '옆 사람', look: looks[looks.length - 1], kit: 'spray', style: room.guest }));
    }
    case 'join': {
      const at = seatFor(room);
      if (at < 0) return room;
      const { who, user, name, kit, style } = action, cleared = sit(room, at, null), looks = freeLooks(cleared);
      return unready(newcomer(cleared, at, { kind: 'net', name, look: looks[looks.length - 1] ?? 0, kit, style, who, user }));
    }
    case 'leave': return !seat || seat.kind === 'me' ? room : unready(sit(room, action.at, null));
    case 'open': return action.at < room.max ? room : { ...room, max: action.at + 1 };
    case 'move': return move(room, action.at, action.to);
    case 'team': {
      const over = room.seats.flatMap((one, i) => (CRAZY_SIDES[i] !== CRAZY_SIDES[action.at] ? [{ one, i }] : []));
      const to = over.find(({ one }) => !one) ?? over.find(({ one }) => one?.kind === 'bot');
      return to ? move(room, action.at, to.i) : room;
    }
    case 'shuffle': {
      const here = room.seats.flatMap((one, i) => (one ? [i] : [])), people = here.map((i) => room.seats[i]);
      let rng = action.seed | 0;
      for (let i = people.length - 1; i > 0; i--) {
        const { value, next } = nextRandom(rng), j = Math.floor(value * (i + 1));
        rng = next; [people[i], people[j]] = [people[j], people[i]];
      }
      return unready({ ...room, seats: room.seats.map((one, i) => one && people[here.indexOf(i)]) });
    }
    case 'ready': {
      if (!seat) return room;
      const next = sit(room, action.at, { ...seat, ready: !seat.ready });
      // 사람이 준비를 풀면 연습 상대도 푼다.
      return seat.ready && seat.kind !== 'bot' ? unready(next, (one) => one.kind === 'bot') : next;
    }
    case 'kit': return !seat || seat.kit === action.kit ? room : sit(room, action.at, { ...seat, kit: action.kit });
    case 'style': {
      const { style } = action;
      if (!seat || (seat.style.hue === style.hue && seat.style.toot === style.toot)) return room;
      return sit(seat.kind === 'guest' ? { ...room, guest: style } : room, action.at, { ...seat, style });
    }
    case 'map': return room.map === action.map ? room : unready({ ...room, map: action.map });
    case 'mode': return room.mode === action.mode ? room : unready({ ...room, mode: action.mode });
    case 'goal': return room.goal === action.goal ? room : unready({ ...room, goal: action.goal });
    case 'count': { const { kind, count } = crazyGoal(room); return count === action.count ? room : unready({ ...room, [kind === 'time' ? 'minutes' : 'lives']: action.count }); }
    case 'pace': return room.pace === action.pace ? room : unready({ ...room, pace: action.pace });
    case 'skill': return room.skill === action.skill ? room : { ...room, skill: action.skill };
    case 'tune': return JSON.stringify(room.tune) === JSON.stringify(action.tune) ? room : unready({ ...room, tune: action.tune });
    // 판에 들어갈 때 푼다. 도중에 방으로 돌아와도 저절로 다시 시작하지 않는다.
    case 'start': return unready(room);
    case 'fold': return speak(unready(room), null, '', '모두 방으로 나와서 판을 접었어요');
    case 'say': {
      const text = [...action.text.trim()].slice(0, CHAT_LONG).join('');
      return seat && text ? speak(room, action.at, seat.name, text) : room;
    }
    case 'end': {
      const { people } = crazyEntry(room), { winner } = action, { mode } = room, first = action.won ? action.won[0] : people[winner];
      const won = (one: CrazySeat, at: number) => (action.won ? action.won.some(({ look, name }) => look === one.look && name === one.name)
        : mode === 'boss' ? winner === 0 : mode === 'team' ? CRAZY_SIDES[at] === winner : people[winner] === one);
      const word = winner < 0 ? '비겼어요' : mode === 'boss' ? `거대 명훈카와${winner === 0 ? '를 재웠어요' : '에게 졌어요'}` : `${mode === 'team' ? CRAZY_TEAM_NAMES[winner as 0 | 1] : first?.name ?? '?'} 승리`;
      return speak({ ...room, seats: room.seats.map((one, at) => one && { ...one, ready: false, wins: one.wins + Number(won(one, at)) }) }, null, '', `지난 판 — ${word}`);
    }
  }
}

/** 판에 넘길 승패. 재우기는 늘 목숨이다(고른 점수전은 다른 방식으로 돌아올 때까지 남아 있다). */
export function crazyGoal(room: CrazyRoom): CrazyGoal {
  const kind = room.mode === 'boss' ? 'lives' : room.goal;
  return { kind, count: kind === 'time' ? room.minutes : room.lives };
}

/** 시작할 수 없는 까닭. 시작할 수 있으면 null. */
export function crazyBlocked(room: CrazyRoom): string | null {
  if (room.mode !== 'boss' && room.seats.filter(Boolean).length < 2) return '혼자서는 시작할 수 없어요. 연습 상대나 옆 사람을 넣어 주세요.';
  return room.mode === 'team' && Math.min(teamSize(room, 0), teamSize(room, 1)) === 0 ? '한쪽 팀이 비어 있어요. 사람을 반대편으로 옮겨 주세요.' : null;
}

/** people: 사람이 모두 준비했는지. all: 연습 상대까지 모두 준비해 시작할 수 있는지. */
export function crazyReady(room: CrazyRoom): { people: boolean; all: boolean } {
  const here = room.seats.flatMap((seat) => (seat ? [seat] : []));
  return { people: here.every((seat) => seat.kind === 'bot' || seat.ready), all: crazyBlocked(room) === null && here.every((seat) => seat.ready) };
}

/**
 * 가만히 두면 방이 스스로 할 일. bot: 다음에 준비할 연습 상대의 자리(없으면 -1), count: 3 · 2 · 1 을 세는지. 나갈지 묻는(asking) 동안에는 아무것도
 * 하지 않는다 — 묻는 창이 떠 있는데 판이 열리면, 나가려던 사람이 판에 끌려 들어간다.
 */
export function crazyNext(room: CrazyRoom, asking: boolean): { bot: number; count: boolean } {
  if (asking || crazyBlocked(room) !== null) return { bot: -1, count: false };
  const { people, all } = crazyReady(room);
  return { bot: people ? room.seats.findIndex((seat) => seat?.kind === 'bot' && !seat.ready) : -1, count: all };
}

/** 판에 들어갈 사람들(선 자리의 차례). mine 은 이 키보드로 하는 사람의 번호이고 첫째가 왼쪽 키다. */
export function crazyEntry(room: CrazyRoom): { people: readonly CrazySeat[]; players: CrazySetup['players']; mine: readonly number[] } {
  const here = room.seats.flatMap((seat, spot) => (seat ? [{ seat, spot }] : [])), people = here.map(({ seat }) => seat);
  const mine = (['me', 'guest'] as const).map((kind) => people.findIndex((seat) => seat.kind === kind)).filter((at) => at >= 0);
  return { people, players: here.map(({ seat, spot }) => ({ team: CRAZY_SIDES[spot], kit: seat.kit, spot })), mine };
}

/** 인터넷 방을 이 PC 안에서만 하는 방으로 바꾼다. 인터넷으로 와 있던 사람의 자리는 빈다. */
export function crazyUnplug({ title, max, mode, goal, lives, minutes, pace, map, skill, tune, seats, chat, said }: CrazyRoom, guest: CrazyStyle): CrazyRoom {
  return {
    title, max, mode, goal, lives, minutes, pace, map, skill, tune, chat, said, guest,
    seats: seats.map((seat) => (!seat || seat.kind === 'net' ? null : { kind: seat.kind, name: seat.name, look: seat.kind === 'me' ? 0 : seat.look, kit: seat.kit, style: seat.style, ready: false, wins: seat.wins })),
  };
}

/** 나밖에 없는 방이면 처음처럼 연습 상대를 넣는다. */
export const crazyCompany = (room: CrazyRoom): CrazyRoom => (room.seats.filter(Boolean).length > 1 ? room
  : room.seats.reduce((next, _, at) => (next.seats.filter(Boolean).length > FIRST_BOTS ? next : changeCrazyRoom(next, { type: 'bot', at })), room));

/** 그 방에서 시작할 판. */
export const crazySetup = (room: CrazyRoom, seed: number): CrazySetup =>
  ({ seed, mode: room.mode, map: room.map, goal: crazyGoal(room), pace: CRAZY_PACES[room.pace], tune: readCrazyTune(room.tune), players: crazyEntry(room).players });

const TALK = {
  hello: ['안녕하세요, 점심에 고구마 먹고 왔어요', '저 오늘 진짜 많이 참았어요', '누가 벌써 뀌었어요?', '창문부터 열고 시작할까요?', '냄새로는 안 져요'],
  reply: ['ㅋㅋㅋㅋ', '저는 다 준비됐어요', '말하다가 샐 뻔했어요', '봐주기 없기예요', '방금 그 소리 저 아니에요', '뿌웅', '네, 부장님', '일단 가둬 놓고 얘기해요', '지금 배에서 신호 와요'],
  after: ['한 판 더 해요', '아까 그건 무효예요', '속이 다 시원하네요', '옷에 냄새 뱄어요…', '이번엔 안 봐줘요', '방금 누가 저 터뜨렸어요?'],
} as const;

/** 연습 상대의 말. pick 은 0 이상 1 미만의 무작위 값이다. */
export function crazyTalk(kind: keyof typeof TALK, pick: number): string {
  return TALK[kind][Math.floor(pick * TALK[kind].length)];
}
