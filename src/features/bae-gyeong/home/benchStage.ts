/**
 * 작업대의 뼈대 (설계 5.1): 지금이 어느 상태인지, 재료 칸을 펼지, 그림을 얼마나 크게 놓을지. 셈만 한다 (화면 · '@/' 없음).
 * 그림의 오른쪽 끝과 위쪽 끝은 어느 상태에서나 같은 자리다. 그래서 크기는 창과 재료 칸만 보고 정하고, 칸에 든 글은 보지 않는다.
 */
import { RATIOS } from '../../../shared/bae/order/constants.ts';
import type { BaeEditRecord } from '../../../shared/bae/edit/marks';

export type BenchStage = 'empty' | 'ordering' | 'ordered' | 'revising' | 'drawing' | 'done' | 'fixing' | 'mending' | 'failed' | 'record' | 'reviewing';

/** job = 지금 작업 (revising = 주문서만 고치는 중), fixing = 다 그린 그림에서 고치기를 열었다, record = 기록에서 고른 그림을 보는 중, reviewing = 검수 칸을 열었다 (다 그린 그림과 기록에서만). */
export function benchStage(s: { job: { phase: string; edit: BaeEditRecord | null; revising: boolean } | null; fixing: boolean; record: boolean; reviewing?: boolean }): BenchStage {
  if (s.reviewing && (s.record || s.job?.phase === 'done')) return 'reviewing';
  if (s.record) return 'record';
  switch (s.job?.phase) {
    case undefined: return 'empty';
    case 'ordering': return 'ordering';
    case 'ordered': return 'ordered';
    case 'revising': return s.job!.revising ? 'revising' : 'mending';
    case 'drawing': return s.job!.edit ? 'mending' : 'drawing';
    case 'done': return s.fixing ? 'fixing' : 'done';
    default: return 'failed';
  }
}

/** 상태가 to 로 바뀔 때 재료 칸이 펼쳐져 있나. by = 고치기로 들어온 길, kept = 사람이 마지막에 둔 대로 (null = 아직 안 만졌다). */
export function materialsOpen(prev: boolean, to: BenchStage, by: 'button' | 'picture' | 'auto', kept: boolean | null): boolean {
  switch (to) {
    case 'fixing': return by === 'button' ? kept !== false : prev;   // 그림을 눌러 들어왔으면 그림을 움직이지 않는다
    case 'mending': case 'failed': case 'reviewing': return prev;
    case 'record': return kept ?? true;
    default: return false;
  }
}

/** 한 줄로 쌓은 화면에서는 단추가 그림 아래에 있다. 이 상태로 바뀌면 그림이 보이게 올린다: 그리기 시작할 때와, 그림에 찍어야 하는 칸을 단추로 열었을 때 (그림을 눌러 들어온 고치기는 누르는 사이에 화면이 움직이면 안 된다). */
export const needsPicture = (to: BenchStage, by: 'button' | 'picture' | 'auto'): boolean => to === 'drawing' || to === 'mending' || to === 'reviewing' || (to === 'fixing' && by === 'button');

/** 자리 안에 들어가는 가장 큰 상자. aspect = 너비 / 높이. */
export function pictureBox(room: { w: number; h: number }, aspect: number): { w: number; h: number } {
  const w = Math.min(room.w, room.h * aspect);
  return { w: Math.round(w), h: Math.round(w / aspect) };
}

/** 칸의 너비(펼친 재료 · 접은 재료 · 지금 할 일과 그 끝), 위 줄의 높이, 그림 칸의 여백, 이 너비부터 쌓기, 그림 아래 줄들의 높이, 그림의 가장 낮은 높이 */
export const BOARD = { MAT: 250, FOLD: 44, TASK: 300, TASK_MAX: 400, HEAD: 45, PAD: 16, STACK: 1020, UNDER: 164, MIN_H: 240 } as const;
/** 작업대 상자의 너비 w 와 그림이 쓸 수 있는 높이 h → 쌓을지, 그림 상자(작화지의 여백까지)의 크기, 지금 할 일 칸의 너비(그림이 다 못 쓰는 자리를 조금 받는다). */
export function boardLayout(o: { w: number; h: number; open: boolean; aspect: number }): { stack: boolean; task: number; box: { w: number; h: number } } {
  const stack = o.w <= BOARD.STACK;
  const w = Math.max(120, o.w - BOARD.PAD * 2 - (stack ? 0 : (o.open ? BOARD.MAT : BOARD.FOLD) + BOARD.TASK));
  const box = pictureBox({ w, h: Math.max(BOARD.MIN_H, o.h + (stack ? BOARD.UNDER : 0)) }, o.aspect);   // 쌓으면 그림만 한 화면에
  return { stack, task: Math.floor(Math.min(BOARD.TASK_MAX, BOARD.TASK + Math.max(0, w - box.w))), box };
}

const NAMED = Object.values(RATIOS).map((r) => r.sizes.m[0] / r.sizes.m[1]);
/** 그림의 비율. 기울인 컷은 돌려 자른 크기가 한두 점 달라서, 정해 둔 비율이면 그 값으로 맞춘다 (완성 앞뒤에 그림이 움직이지 않게). */
export function pictureAspect(w: number, h: number): number {
  const a = w / Math.max(1, h);
  return NAMED.find((n) => Math.abs(a / n - 1) < 0.01) ?? a;
}

/** 글의 첫 문장과 나머지. */
export function firstSentence(text: string): [string, string] {
  const t = text.trim(); const m = /[.!?…]\s+|\n+/.exec(t);
  if (!m) return [t, ''];
  const end = m.index + (m[0].startsWith('\n') ? 0 : 1);
  return [t.slice(0, end), t.slice(m.index + m[0].length)];
}
