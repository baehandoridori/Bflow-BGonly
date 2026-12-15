import { cellName, initial, played, sideName } from './types.ts';
import type { GameAction, GomokuState, OthelloState } from './types.ts';

type Stones = GomokuState | OthelloState;
const axes = [[1, 0], [0, 1], [1, 1], [1, -1]] as const;
export function newGomoku(seed: number): GomokuState {
  return { ...initial('gomoku', seed, 15), line: [] };
}
export function newOthello(seed: number): OthelloState {
  const start = initial('othello', seed, 8);
  start.board[27] = start.board[36] = 2;
  start.board[28] = start.board[35] = 1;
  return { ...start, scores: [2, 2], flipped: [], passed: null };
}
function ray(s: Stones, start: number, dx: number, dy: number, color: number) {
  const n = s.size, stones: number[] = [];
  let x = start % n + dx, y = Math.floor(start / n) + dy;
  while (x >= 0 && y >= 0 && x < n && y < n) {
    const i = y * n + x;
    if (s.board[i] !== color) return { stones, end: s.board[i] };
    stones.push(i);
    x += dx; y += dy;
  }
  return { stones, end: -1 };
}
function flips(s: OthelloState, start: number): number[] {
  const cells: number[] = [];
  for (const [dx, dy] of axes) for (const sign of [-1, 1]) {
    const r = ray(s, start, dx * sign, dy * sign, 2 - s.turn);
    if (r.end === 1 + s.turn) cells.push(...r.stones);
  }
  return cells;
}
export function stoneActions(s: Stones): GameAction[] {
  const options: GameAction[] = [];
  for (let i = 0; i < s.board.length; i++) {
    if (s.board[i]) continue;
    const count = s.id === 'othello' ? flips(s, i).length : 0;
    if (s.id === 'othello' && !count) continue;
    options.push({ type: 'place', to: i, label: cellName(i, s.size) + (count ? ' · ' + count + '개 뒤집기' : '') });
  }
  return options;
}
export function playGomoku(s: GomokuState, action: GameAction): GomokuState {
  const next = played(s, action), color = s.turn + 1;
  next.board = s.board.slice(); next.board[action.to] = color;
  next.scores = s.scores.slice(); next.scores[s.turn]++;
  for (const [dx, dy] of axes) {
    const a = ray(s, action.to, dx, dy, color), b = ray(s, action.to, -dx, -dy, color);
    if (a.stones.length + b.stones.length >= 4) {
      next.line = [...a.stones.reverse(), action.to, ...b.stones];
      next.winners = [s.turn]; next.message = sideName(s.turn) + ' 승리 · 다섯 돌을 이었어요.';
      return next;
    }
  }
  if (!next.board.includes(0)) { next.winners = []; next.message = '빈칸이 없어 비겼어요.'; }
  return next;
}
export function playOthello(s: OthelloState, action: GameAction): OthelloState {
  const next = played(s, action);
  next.board = s.board.slice(); next.flipped = flips(s, action.to); next.passed = null;
  for (const cell of [action.to, ...next.flipped]) next.board[cell] = s.turn + 1;
  next.scores = [1, 2].map(color => next.board.filter(v => v === color).length);
  if (!stoneActions(next).length) {
    next.turn = s.turn;
    if (stoneActions(next).length) {
      next.passed = 1 - s.turn;
      next.message = sideName(next.passed) + '이 둘 곳이 없어 차례를 넘겼어요.';
    } else {
      const [a, b] = next.scores;
      next.winners = a === b ? [] : [a > b ? 0 : 1];
      next.message = '흑 ' + a + '개 · 백 ' + b + '개 · ' + (a === b ? '무승부' : sideName(next.winners[0]) + ' 승리');
    }
  }
  return next;
}
export function gomokuValue(s: GomokuState, a: GameAction) {
  let weight = 10 - Math.hypot(a.to % 15 - 7, Math.floor(a.to / 15) - 7);
  for (const color of [s.turn + 1, 2 - s.turn]) for (const [dx, dy] of axes) {
    const l = ray(s, a.to, dx, dy, color), r = ray(s, a.to, -dx, -dy, color);
    const length = l.stones.length + r.stones.length + 1;
    const open = Number(l.end === 0) + Number(r.end === 0);
    if (length >= 5) return color === s.turn + 1 ? 1e8 : 1e7;
    if (open) weight += [0, 0, 18, 220, 2700][length] * (open === 2 ? 4 : 1) * (color === s.turn + 1 ? 1.2 : 1);
  }
  return weight;
}
export function othelloValue(s: OthelloState, a: GameAction) {
  const n = playOthello(s, a);
  if (n.winners) return n.winners.length ? n.winners[0] === s.turn ? 10000 : -10000 : 0;
  const x = a.to % 8, y = Math.floor(a.to / 8);
  const cx = Math.min(x, 7 - x), cy = Math.min(y, 7 - y);
  const corner = (x < 4 ? 0 : 7) + (y < 4 ? 0 : 56);
  const position = cx + cy === 0 ? 400 : cx <= 1 && cy <= 1 && !s.board[corner] ? -100 : !cx || !cy ? 16 : 0;
  return position + n.flipped.length * (s.ply > 45 ? 5 : 1) + (n.passed !== null ? 80 : -2 * stoneActions(n).length);
}
