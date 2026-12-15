/** a8 = 0, h1 = 63. 백은 양수, 흑은 음수. 킹을 잡는 수는 생성하지 않는다. */
import { initial, played } from './types.ts';
import type { ChessState, GameAction, Promotion } from './types.ts';

const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
const VALUES = [0, 1, 3, 3, 5, 9, 0];
const PROMOTE: Record<Promotion, number> = { q: Q, r: R, b: B, n: N };
const NAMES = ['', '폰', '나이트', '비숍', '룩', '퀸', '킹'];
const JUMPS = [[-1,-2],[1,-2],[-2,-1],[2,-1],[-2,1],[2,1],[-1,2],[1,2]];
const LINES = [[0,1],[0,-1],[1,0],[-1,0],[1,1],[1,-1],[-1,1],[-1,-1]];
const step = (i: number, dx: number, dy: number) => {
  const x = i % 8 + dx, y = Math.floor(i / 8) + dy;
  return x < 0 || x > 7 || y < 0 || y > 7 ? -1 : y * 8 + x;
};
const algebraic = (i: number) => 'abcdefgh'[i % 8] + (8 - Math.floor(i / 8));
const kingStart = (side: number) => side > 0 ? 60 : 4;
const sideOf = (turn: number) => turn === 0 ? 1 : -1;
const player = (turn: number) => turn === 0 ? '백' : '흑';

/** 공격받는 칸의 판정은 일반 합법수와 별개다. 핀에 걸린 기물도 그 방향의 킹 이동을 막는다. */
function attacked(board: number[], at: number, by: number) {
  for (const dx of [-1, 1]) if (board[step(at, dx, by)] === by * P) return true;
  for (const [x, y] of JUMPS) if (board[step(at, x, y)] === by * N) return true;
  for (let i = 0; i < 8; i++) {
    const [dx, dy] = LINES[i];
    let pos = step(at, dx, dy);
    if (board[pos] === by * K) return true;
    while (pos >= 0 && !board[pos]) pos = step(pos, dx, dy);
    if (pos >= 0 && (board[pos] === by * Q || board[pos] === by * (i < 4 ? R : B))) return true;
  }
  return false;
}
function inCheck(board: number[], side: number) {
  const king = board.indexOf(side * K);
  return king === -1 || attacked(board, king, -side);
}
function simulate(board: number[], from: number, to: number, promotion?: Promotion): number[] {
  const next = board.slice(), man = board[from], side = Math.sign(man);
  next[from] = 0; next[to] = promotion ? side * PROMOTE[promotion] : man;
  if (Math.abs(man) === P && from % 8 !== to % 8 && !board[to]) next[to + side * 8] = 0;
  if (Math.abs(man) === K && Math.abs(to - from) === 2) {
    const rook = to > from ? from + 3 : from - 4;
    next[(from + to) / 2] = board[rook]; next[rook] = 0;
  }
  return next;
}
/** 캐슬링은 자기 진영의 두 비트(킹 쪽, 퀸 쪽)로 기록한다. */
const right = (at: number) => at === 63 ? 1 : at === 56 ? 2 : at === 7 ? 4 : at === 0 ? 8 : 0;
function canCastle(s: ChessState, side: number, sign: number) {
  const from = kingStart(side), b = s.board, rook = from + (sign === 1 ? 3 : -4);
  if (!(s.castling & right(rook)) || b[rook] !== side * R || b[from] !== side * K) return false;
  for (let i = from + sign; i !== rook; i += sign) if (b[i]) return false;
  return !attacked(b, from, -side) && !inCheck(simulate(b, from, from + sign), side);
}
function passant(s: ChessState, from: number, to: number, side: number) {
  return s.enPassant === to && !s.board[to] && Math.floor(from / 8) === (side > 0 ? 3 : 4)
    && s.board[to + side * 8] === -side * P;
}
export function chessActions(s: ChessState): GameAction[] {
  const side = sideOf(s.turn), b = s.board, result: GameAction[] = [];
  for (let from = 0; from < 64; from++) {
    if (b[from] * side <= 0) continue;
    const kind = Math.abs(b[from]);
    function add(to: number, promotion?: Promotion) {
      if (to === -1 || b[to] * side > 0 || Math.abs(b[to]) === K) return;
      if (inCheck(simulate(b, from, to, promotion), side)) return;
      const castle = kind === K && Math.abs(from - to) === 2;
      const ep = kind === P && from % 8 !== to % 8 && !b[to];
      const label = castle ? (to > from ? '킹 쪽 캐슬링' : '퀸 쪽 캐슬링')
        : NAMES[kind] + ' ' + algebraic(from) + (b[to] || ep ? ' × ' : ' → ') + algebraic(to)
          + (promotion ? ' · ' + NAMES[PROMOTE[promotion]] + ' 승격' : ep ? ' · 앙파상' : '');
      result.push({ type: 'move', from, to, ...(promotion ? { promotion } : {}), label });
    }
    if (kind === P) {
      const pawn = (to: number) => {
        if (to < 8 || to >= 56) for (const p of ['q', 'r', 'b', 'n'] as const) add(to, p);
        else add(to);
      };
      const ahead = step(from, 0, -side), start = Math.floor(from / 8) === (side > 0 ? 6 : 1);
      if (ahead >= 0 && !b[ahead]) {
        pawn(ahead);
        if (start && !b[ahead - 8 * side]) add(ahead - 8 * side);
      }
      for (const dx of [-1, 1]) {
        const to = step(from, dx, -side);
        if (to >= 0 && (b[to] * side < 0 || passant(s, from, to, side))) pawn(to);
      }
    } else if (kind === N) {
      for (const [dx, dy] of JUMPS) add(step(from, dx, dy));
    } else if (kind === K) {
      for (const [dx, dy] of LINES) add(step(from, dx, dy));
      if (from === kingStart(side)) for (const d of [1, -1]) if (canCastle(s, side, d)) add(from + d * 2);
    } else {
      for (let i = kind === B ? 4 : 0; i < (kind === R ? 4 : 8); i++) {
        const [dx, dy] = LINES[i];
        for (let to = step(from, dx, dy); to !== -1; to = step(to, dx, dy)) {
          add(to);
          if (b[to]) break;
        }
      }
    }
  }
  return result;
}

function key(s: ChessState): string {
  // 실제로 잡을 수 없는 앙파상 표식은 동일 국면의 판정에 영향을 주지 않는다.
  let ep = '-';
  if (s.enPassant !== null) {
    const side = sideOf(s.turn), to = s.enPassant;
    for (const dx of [-1, 1]) {
      const from = step(to, dx, side);
      if (s.board[from] === side * P && passant(s, from, to, side) && !inCheck(simulate(s.board, from, to), side)) ep = String(to);
    }
  }
  return s.board.map(n => String.fromCharCode(71 + n)).join('') + '/' + s.turn + '/' + s.castling + '/' + ep;
}
export function newChess(seed: number): ChessState {
  const s: ChessState = { ...initial('chess', seed, 8), castling: 15, enPassant: null, check: false, halfmove: 0, history: [] };
  const rank = [R, N, B, Q, K, B, N, R];
  for (let i = 0; i < 8; i++) {
    s.board[i] = -rank[i]; s.board[8 + i] = -P; s.board[48 + i] = P; s.board[56 + i] = rank[i];
  }
  s.history.push(key(s));
  return s;
}
function insufficient(board: number[]) {
  let bishops = 0, knights = 0, color = -1;
  for (let i = 0; i < 64; i++) {
    const p = Math.abs(board[i]);
    if (!p || p === K) continue;
    if (p === N) { knights++; continue; }
    if (p !== B) return false;
    const square = (i % 8 + Math.floor(i / 8)) % 2;
    if (color !== -1 && color !== square) return false;
    color = square; bishops++;
  }
  return knights === 0 || bishops + knights <= 1;
}
function capture(s: ChessState, a: GameAction): number {
  return Math.abs(s.board[a.to]) || (Math.abs(s.board[a.from!]) === P && a.from! % 8 !== a.to % 8 ? P : 0);
}
function advance(s: ChessState, a: GameAction): ChessState {
  const from = a.from!, to = a.to, kind = Math.abs(s.board[from]), taken = capture(s, a);
  const n = played(s, a);
  n.board = simulate(s.board, from, to, a.promotion);
  n.scores = s.scores.slice(); n.scores[s.turn] += VALUES[taken];
  n.castling &= ~(right(from) | right(to));
  if (kind === K) n.castling &= s.turn === 0 ? 12 : 3;
  n.enPassant = kind === P && Math.abs(to - from) === 16 ? (from + to) / 2 : null;
  n.halfmove = kind === P || taken ? 0 : s.halfmove + 1;
  n.check = inCheck(n.board, sideOf(n.turn));
  return n;
}
export function playChess(s: ChessState, a: GameAction): ChessState {
  const n = advance(s, a), position = key(n);
  n.history = !n.halfmove || s.castling !== n.castling ? [position] : [...s.history, position];
  let reason = '';
  if (!chessActions(n).length) {
    if (n.check) {
      n.winners = [s.turn]; n.message = '체크메이트 · ' + player(s.turn) + ' 승리';
      return n;
    }
    reason = '스테일메이트';
  } else if (insufficient(n.board)) reason = '체크메이트할 기물이 부족해요';
  else if (n.halfmove >= 100) reason = '50수 규칙';
  else if (n.history.filter(p => p === position).length >= 3) reason = '같은 국면 3회';
  if (reason) { n.winners = []; n.message = '무승부 · ' + reason; }
  else if (n.check) n.message = player(n.turn) + ' 킹이 체크 상태예요.';
  return n;
}

/** 한 수 뒤의 즉시 반격까지 살펴 큰 기물을 공짜로 내주지 않는다. */
export function chessValue(s: ChessState, a: GameAction) {
  const n = advance(s, a), replies = chessActions(n);
  if (!replies.length) return n.check ? 1e6 : -1;
  const reward = VALUES[capture(s, a)] + (a.promotion ? VALUES[PROMOTE[a.promotion]] - 1 : 0);
  let danger = 0;
  for (const reply of replies) {
    const loss = VALUES[capture(n, reply)] + (reply.promotion ? VALUES[PROMOTE[reply.promotion]] - 1 : 0);
    danger = Math.max(danger, loss);
  }
  const castle = Math.abs(s.board[a.from!]) === K && Math.abs(a.from! - a.to) === 2;
  const center = (i: number) => 7 - Math.abs(3.5 - i % 8) - Math.abs(3.5 - Math.floor(i / 8));
  const develop = (center(a.to) - center(a.from!)) * .04 + (castle ? .8 : 0);
  return reward - danger + develop + (n.check ? .25 : 0) - replies.length * .006;
}
