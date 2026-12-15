/** 사무실 보드게임의 순수 규칙. 시간·화면·저장소에 의존하지 않는다. */
import { randomSource, sideName } from './types.ts';
import type { GameAction, GameInput, GameId, GameState } from './types.ts';
import { chessActions, chessValue, newChess, playChess } from './chess.ts';
import { gomokuValue, newGomoku, newOthello, othelloValue, playGomoku, playOthello, stoneActions } from './stones.ts';
export type * from './types.ts';


export function createGame<I extends GameId>(id: I, players?: number, seed?: number): Extract<GameState, {id: I}>;
export function createGame(id: GameId, _players = 2, seed = 1): GameState {
  switch (id) {
    case 'gomoku': return newGomoku(seed);
    case 'othello': return newOthello(seed);
    case 'chess': return newChess(seed);
    default: throw new RangeError('지원하지 않는 게임이에요.');
  }
}

export function legalActions(s: GameState): GameAction[] {
  if (s.winners !== null) return [];
  switch (s.id) {
    case 'gomoku': case 'othello': return stoneActions(s);
    case 'chess': return chessActions(s);
  }
}

/** 표시 문구는 판정에 쓰지 않는다. 승격 종류를 생략하면 퀸을 선택한다. */
export function applyAction<S extends GameState>(s: S, input: GameInput): S;
export function applyAction(s: GameState, input: GameInput): GameState {
  if (!input || !Number.isInteger(input.to)) return s;
  const action = legalActions(s).find(a => a.type === input.type && a.from === input.from && a.to === input.to
    && (a.promotion === input.promotion || (a.promotion === 'q' && input.promotion === undefined)));
  if (!action) return s;
  switch (s.id) {
    case 'gomoku': return playGomoku(s, action);
    case 'othello': return playOthello(s, action);
    case 'chess': return playChess(s, action);
  }
}

export function chooseAction(s: GameState): GameAction | null {
  const random = randomSource(s.seed + 7919 * s.ply);
  let choice: GameAction | null = null, best = -Infinity;
  for (const action of legalActions(s)) {
    const value = s.id === 'gomoku' ? gomokuValue(s, action) : s.id === 'othello' ? othelloValue(s, action)
      : chessValue(s, action);
    const weighted = value + random(1000) / 100000;
    if (weighted > best) { choice = action; best = weighted; }
  }
  return choice;
}
export function gameStatus(s: GameState): string {
  if (s.winners !== null) return s.message;
  switch (s.id) {
    case 'gomoku': case 'othello': return sideName(s.turn) + ' 차례';
    case 'chess': return (s.turn ? '흑' : '백') + ' 차례' + (s.check ? ' · 체크' : '');
  }
}
export function gameRules(id: GameId): string[] {
  switch (id) {
    case 'gomoku': return ['흑부터 빈칸에 돌을 하나씩 놓아요.', '가로, 세로, 대각선으로 다섯 개 이상 이으면 이겨요.', '금수 없이 두며, 빈칸이 없어지면 비겨요.'];
    case 'othello': return ['흑부터 내 돌 사이에 상대 돌을 가두는 칸에 놓아요.', '여덟 방향에서 가둔 돌을 모두 뒤집어요. 둘 곳이 없으면 자동으로 차례를 넘겨요.', '두 사람 모두 둘 곳이 없을 때 내 돌이 더 많으면 이겨요.'];
    case 'chess': return ['백부터 기물과 이동할 칸을 차례로 고르세요. 상대 킹이 체크를 피할 수 없으면 이겨요.', '킹을 두 칸 옮겨 캐슬링해요. 앙파상은 상대 폰이 두 칸 전진한 직후에만 가능해요.', '폰은 끝줄에서 퀸, 룩, 비숍, 나이트로 승격해요. 종류를 생략하면 퀸이 돼요.', '스테일메이트, 기물 부족, 같은 국면 3회, 50수 규칙은 자동으로 무승부가 돼요.'];
  }
}
