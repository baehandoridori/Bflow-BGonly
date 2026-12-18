import { regicideJokers } from './cardCast.ts';
import { randomSource, shuffled } from '../board/types.ts';
import type { CardBase } from './cardTypes.ts';

export type RegicideState = CardBase<'regicide'> & {
  hands: number[][];
  /** 각 더미의 첫 장이 맨 위. castle[0]은 지금 상대하는 적. */
  castle: number[];
  inn: number[];
  discard: number[];
  table: number[];
  phase: 'attack' | 'defend' | 'choose';
  damage: number;
  /** 스페이드 적이 막아 둔 보호 효과도 저장한다. 광대가 나중에 풀 수 있다. */
  guard: number;
  disarmed: boolean;
  yields: number;
};

export const regicideRules = [
  '그라니엘 성의 잭 네 명, 퀸 네 명, 킹 네 명을 차례로 쓰러뜨리면 모두 승리해요. 서로의 손패는 비밀이에요.',
  '카드를 한 장 내거나, 같은 숫자 2~4장을 합계 10 이하로 묶어 내세요. A는 1이고 광대 외의 카드 한 장과 짝을 이룰 수 있어요.',
  '함께 낸 숫자의 합만큼 각 문양의 효과가 한 번씩 발동해요. 적과 같은 문양은 효과만 막히고 숫자는 그대로 더해져요.',
  '♥ 버린 카드를 섞어 여관 맨 아래로 돌려요. ♦ 나부터 한 장씩 돌아가며 손패를 채워요. 하트부터 처리해요.',
  '♣ 피해가 두 배가 돼요. ♠ 현재 적이 쓰러질 때까지 반격을 줄여요. 보호는 계속 쌓여요.',
  '적이 살아남으면 공격한 사람이 반격 수치 이상이 되도록 손패를 버려야 해요. 버릴 수 없으면 모두 패배해요.',
  '체력을 딱 맞춰 쓰러뜨리면 적이 여관 맨 위에 합류해요. J는 10, Q는 15, K는 20이에요. 쓰러뜨린 사람이 바로 한 번 더 공격해요.',
  '양보하면 공격은 건너뛰고 반격만 받아요. 전원이 연속으로 양보할 수는 없어요.',
  '3명부터 광대가 등장해요. 단독으로 내면 면역이 풀리고 반격 없이 다음 동료를 골라요. 이전에 막힌 ♠도 되살아나요. 방어에 쓰면 0이에요.',
];

export const regicideSuits = ['♥', '♦', '♣', '♠'] as const;
export { regicideJokers } from './cardCast.ts';
const suit = (card: number) => Math.floor(card / 13);
const rank = (card: number) => card % 13 + 1;
export const regicideValue = (card: number) => card >= 52 ? 0 : rank(card) <= 10 ? rank(card) : (rank(card) - 9) * 5;
export function regicideName(card: number) {
  if (card >= 52) return regicideJokers[card - 52];
  const r = rank(card);
  return regicideSuits[suit(card)] + (r === 1 ? 'A' : r > 10 ? 'JQK'[r - 11] : r);
}
const sum = (cards: number[]) => cards.reduce((n, c) => n + regicideValue(c), 0);
export const regicideLimit = (players: number) => 9 - players;
export const regicideImmune = (s: RegicideState) => s.disarmed || !s.castle.length ? -1 : suit(s.castle[0]);
export const regicideHp = (s: RegicideState) => s.castle.length ? regicideValue(s.castle[0]) * 2 - s.damage : 0;
export const regicideGuard = (s: RegicideState) => regicideImmune(s) === 3 ? 0 : s.guard;
export const regicideCounter = (s: RegicideState) => s.castle.length ? Math.max(0, regicideValue(s.castle[0]) - regicideGuard(s)) : 0;

export function createRegicide(players: number, seed: number): RegicideState {
  if (!Number.isInteger(players) || players < 2 || players > 4) throw new RangeError('2~4명으로 시작해요.');
  const random = randomSource(seed);
  const castle = [10, 11, 12].flatMap(r => shuffled([r, r + 13, r + 26, r + 39], random));
  const inn = shuffled(Array.from({ length: 50 + players }, (_, n) => n)
    .filter(c => c >= 52 || rank(c) <= 10), random);
  const hands = Array.from({ length: players }, () => inn.splice(0, regicideLimit(players)));
  return {
    id: 'regicide', players, seed: seed >>> 0, turn: 0, ply: 0, winners: null, hands,
    castle, inn, discard: [], table: [], phase: 'attack', damage: 0, guard: 0, disarmed: false, yields: 0,
    message: '그라니엘 성의 문이 열렸어요. 첫 공격을 골라 주세요.',
  };
}

function canCombine(cards: number[], total: number) {
  if (cards.length === 1) return true;
  if (cards.some(c => c >= 52)) return false;
  if (cards.some(c => rank(c) === 1)) return cards.length === 2;
  return cards.length >= 2 && cards.length <= 4 && total <= 10 && cards.every(c => rank(c) === rank(cards[0]));
}

/** 손패가 최대 일곱 장이므로 한 번에 낼 카드의 위치를 7비트로 보낸다. 0은 양보. */
export function regicidePlan(s: RegicideState, mask: number) {
  const hand = s.hands[s.turn];
  const cards = hand.filter((_, i) => mask & (1 << i));
  const power = sum(cards);
  const valid = Number.isInteger(mask) && mask >= 0 && mask < (1 << hand.length) && s.winners === null;
  const legal = valid && ((s.phase === 'defend' && power >= regicideCounter(s)) ||
    (s.phase === 'attack' && (mask === 0 ? s.yields < s.players - 1 : canCombine(cards, power))));
  const active = (symbol: number) => s.phase === 'attack' && regicideImmune(s) !== symbol && cards.some(c => suit(c) === symbol);
  const joker = cards.length === 1 && cards[0] >= 52;
  const damage = s.phase === 'attack' ? power * (active(2) ? 2 : 1) : 0;
  const guard = s.phase === 'attack' && cards.some(c => suit(c) === 3) ? power : 0;
  const heal = active(0) ? Math.min(power, s.discard.length) : 0;
  const free = cards.length + s.hands.reduce((n, h) => n + regicideLimit(s.players) - h.length, 0);
  const draw = active(1) ? Math.min(power, s.inn.length + heal, free) : 0;
  const defeat = damage >= regicideHp(s);
  const counter = joker || defeat ? 0 : Math.max(0, regicideCounter(s) - (active(3) ? guard : 0));
  const fatal = legal && s.phase === 'attack' && !draw && counter > sum(hand) - power;
  return { legal, cards, power, damage, guard, heal, draw, joker, defeat, counter, fatal };
}

/**
 * 한 번 누르면 팀이 지는 수(위험한 양보 · 반격에 지는 공격)는 두 번 눌러 보낸다. 첫 누름이 남기는 표이고, 같은 판(ply) · 같은 단계(phase) ·
 * 같은 고른 카드(mask)에서만 이어진다 — 셋 중 하나라도 바뀌면 그 표로 다른 수가 보내지지 않는다.
 */
export interface RegicideArm { ply: number; phase: RegicideState['phase']; mask: number; act: 'yield' | 'attack' }
export function regicideArmed(arm: RegicideArm | null, s: RegicideState, mask: number): RegicideArm['act'] | null {
  return arm && arm.ply === s.ply && arm.phase === s.phase && arm.mask === mask ? arm.act : null;
}

/** 마지막 한 사람마저 카드가 없으면 합법적인 다음 수가 남지 않는다. */
function advance(s: RegicideState, next: number) {
  s.turn = next;
  s.phase = 'attack';
  if (!s.hands[next].length && s.yields >= s.players - 1) {
    s.winners = [];
    s.message = '더는 양보할 수 없고 낼 카드도 없어요. 원정이 끝났어요.';
  }
}

export function playRegicide(s: RegicideState, seat: number, code: number): RegicideState {
  if (s.turn !== seat || s.winners !== null || !Number.isInteger(code) || code < 0) return s;
  if (s.phase === 'choose') {
    // 광대를 낸 사람은 다른 동료 한 명에게 차례를 넘긴다. 좌석 번호에 1을 더해 전송한다.
    const other = code - 1;
    if (other < 0 || other >= s.players || other === seat) return s;
    return { ...s, phase: 'attack', turn: other, ply: s.ply + 1, message: '면역이 풀렸어요. 모든 문양을 쓸 수 있어요.' };
  }
  const plan = regicidePlan(s, code);
  if (!plan.legal) return s;
  const { cards, damage, guard, heal, draw, joker, defeat, counter } = plan;
  const t: RegicideState = {
    ...s, ply: s.ply + 1, hands: s.hands.map(h => h.slice()), inn: s.inn.slice(),
    discard: s.discard.slice(), table: s.table.slice(), castle: s.castle.slice(),
  };
  t.hands[seat] = t.hands[seat].filter((_, i) => !(code & (1 << i)));
  const next = (seat + 1) % s.players;
  if (s.phase === 'defend') {
    t.discard.push(...cards);
    t.message = '카드 ' + cards.length + '장으로 반격을 막았어요.';
    advance(t, next);
    return t;
  }
  t.yields = code === 0 ? s.yields + 1 : 0;
  t.table.push(...cards);
  if (joker) {
    t.disarmed = true;
    t.phase = 'choose';
    t.message = regicideName(cards[0]) + ' 등장! 다음으로 공격할 동료를 고르세요.';
    return t;
  }
  if (heal) {
    t.discard = shuffled(t.discard, randomSource(s.seed + 7919 * t.ply));
    t.inn.push(...t.discard.splice(0, heal));
  }
  // 각자의 빈자리와 여관 잔량을 반영해 미리 계산해 둔 장수만 뽑는다.
  for (let i = seat, left = draw; left > 0; i = (i + 1) % s.players) {
    if (t.hands[i].length === regicideLimit(s.players)) continue;
    t.hands[i].push(t.inn.shift()!);
    left--;
  }
  t.damage += damage;
  t.guard += guard;
  if (defeat) {
    const enemy = t.castle.shift()!;
    const exact = damage === regicideHp(s);
    if (exact) t.inn.unshift(enemy);
    else t.discard.push(enemy);
    t.discard.push(...t.table);
    t.table = [];
    t.damage = t.guard = 0;
    t.disarmed = false;
    t.message = regicideName(enemy) + (exact ? ' 합류! 여관 맨 위에 놓았어요.' : ' 격파! 한 번 더 공격해요.');
    if (!t.castle.length) {
      t.winners = t.hands.map((_, i) => i);
      t.message = '열두 적을 모두 쓰러뜨리고 그라니엘 성을 되찾았어요!';
    }
    return t;
  }
  t.message = [code ? '피해 ' + damage : '공격 양보', heal && '회복 ' + heal + '장', draw && '뽑기 ' + draw + '장',
    counter ? '반격 ' + counter : '반격 없음'].filter(Boolean).join(' · ');
  if (!counter) advance(t, next);
  else if (sum(t.hands[seat]) < counter) {
    t.winners = [];
    t.message = '손패가 부족해 반격을 막지 못했어요. 필요 수치 ' + counter;
  } else t.phase = 'defend';
  return t;
}

/** 연습 상대는 자기 손패와 공개된 정보로만 판단한다. */
export function chooseRegicide(s: RegicideState, seat: number): number | null {
  if (s.winners !== null || seat !== s.turn) return null;
  if (s.phase === 'choose') {
    let picked = (seat + 1) % s.players;
    s.hands.forEach((hand, i) => {
      if (i !== seat && hand.length > s.hands[picked].length) picked = i;
    });
    return picked + 1;
  }
  const hand = s.hands[seat];
  let choice: number | null = null;
  let best = -Infinity;
  for (let mask = 0; mask < (1 << hand.length); mask++) {
    const p = regicidePlan(s, mask);
    if (!p.legal) continue;
    let score: number;
    if (s.phase === 'defend') {
      score = -p.power - p.cards.length * 2 - p.cards.reduce((loss, c) =>
        loss + (c >= 52 ? 20 : rank(c) === 1 ? 9 : suit(c) === 1 || suit(c) === 3 ? 6 : 0), 0);
    } else if (p.joker) {
      score = regicideImmune(s) === 3 && s.guard > 0 ? 30 : s.disarmed ? -2 : 5;
    } else {
      const hp = regicideHp(s);
      const shield = regicideCounter(s) - p.counter;
      const recover = Math.min(8, p.heal) * (s.inn.length < 8 ? 2 : 0.6);
      score = Math.min(hp, p.damage) + (p.defeat ? 40 : shield * 2.6) + (p.damage === hp ? 13 : 0)
        + recover + p.draw * 4 - p.cards.length * 2 - (p.fatal ? 1000 : 0);
    }
    if (score > best) { choice = mask; best = score; }
  }
  return choice;
}
