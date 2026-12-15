/** 좌석과 칸은 0부터 시작한다. 저장 상태는 JSON으로 왕복 가능한 값만 갖는다. */
export type GameId = 'gomoku' | 'othello' | 'chess';
export type Promotion = 'q' | 'r' | 'b' | 'n';
export interface GameAction {
  type: 'place' | 'move';
  to: number;
  from?: number;
  promotion?: Promotion;
  label: string;
}
export type GameInput = Omit<GameAction, 'label'> & { label?: string };
export interface GameBase<I extends GameId> {
  id: I;
  players: number;
  turn: number;
  ply: number;
  seed: number;
  size: number;
  board: number[];
  /** null 진행 중, [] 무승부, 그 외는 이긴 좌석들. */
  winners: number[] | null;
  scores: number[];
  message: string;
  last: GameAction | null;
}
export interface GomokuState extends GameBase<'gomoku'> { line: number[] }
export interface OthelloState extends GameBase<'othello'> { flipped: number[]; passed: number | null }
export interface ChessState extends GameBase<'chess'> {
  castling: number;
  enPassant: number | null;
  halfmove: number;
  history: string[];
  check: boolean;
}
export type GameState = GomokuState | OthelloState | ChessState;

export function initial<I extends GameId>(id: I, seed: number, size: number, players = 2): GameBase<I> {
  return {
    id, players, seed: seed >>> 0, size, board: Array(size * size).fill(0), turn: 0, ply: 0,
    scores: Array(players).fill(0), message: '', last: null, winners: null,
  };
}

/** 한 행동마다 별도 난수열을 사용한다. 시드와 수순이 같으면 새로고침 후에도 같은 결과다. */
export function randomSource(seed: number) {
  let word = seed >>> 0;
  return (limit: number) => {
    word = (word + 0x9e3779b9) >>> 0;
    let x = Math.imul(word ^ (word >>> 16), 0x21f0aaad);
    x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
    return Math.floor(((x ^ (x >>> 15)) >>> 0) / 4294967296 * limit);
  };
}
export function shuffled<T>(values: readonly T[], random: (limit: number) => number): T[] {
  const out = values.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
export function played<S extends GameState>(s: S, action: GameAction): S {
  return { ...s, turn: (s.turn + 1) % s.players, ply: s.ply + 1, last: { ...action }, message: '' };
}
export const cellName = (cell: number, size: number) => String.fromCharCode(65 + cell % size) + (size - Math.floor(cell / size));
export const sideName = (turn: number) => turn === 0 ? '흑' : '백';
