/** 그림 위 번호의 셈 (설계 5.2 · 5.3): 적는 칸이 놓이는 자리, 닫는 키, 빠른 말, 열두 곳 한도. 화면 없음. */
import { BAE_KEEP_SAY, BAE_MARK, isBlankMark, type BaeMark } from '../../../shared/bae/edit/marks.ts';

/** 적는 칸의 너비, 번호와의 사이, 그림이 이보다 좁으면 아래로, 막 찍은 번호가 누름을 무시하는 시간(터치의 겹침) */
export const MARK_POP = { W: 292, GAP: 22, DOCK_BELOW: 560, QUIET_MS: 450 } as const;
/** 마지막 말은 지킬 자리로 만든다 */
export const QUICK_SAYS = ['지워 줘', '줄여 줘', '늘려 줘', '색을 바꿔 줘', BAE_KEEP_SAY] as const;
const EDGE = 6;
const within = (v: number, max: number) => Math.min(Math.max(EDGE, v), Math.max(EDGE, max - EDGE));

/** 번호의 자리(px)와 그림 상자, 적는 칸의 높이 → 칸의 왼쪽 위. 좁은 그림이면 'dock' (그림 아래). */
export function markPopAt(at: readonly [number, number], box: { w: number; h: number }, popH: number): { x: number; y: number } | 'dock' {
  if (box.w < MARK_POP.DOCK_BELOW) return 'dock';
  const right = at[0] + MARK_POP.GAP;
  return { x: within(right + MARK_POP.W > box.w ? at[0] - MARK_POP.GAP - MARK_POP.W : right, box.w - MARK_POP.W), y: within(at[1] - popH / 2, box.h - popH) };
}

/** 적는 칸을 닫는 키. 한글을 조합하는 중의 Enter 는 글자를 마치는 것이다. */
export function markKey(e: { key: string; isComposing: boolean; keyCode?: number }): 'close' | null {
  if (e.isComposing || e.keyCode === 229) return null;
  return e.key === 'Enter' || e.key === 'Escape' ? 'close' : null;
}

export const sayQuick = (m: BaeMark, say: string): BaeMark => ({ ...m, say, keep: say === BAE_KEEP_SAY });
/** 하나 더. 열두 곳이 찼으면 null. */
export const addMark = (list: readonly BaeMark[], m: BaeMark): BaeMark[] | null => (list.length >= BAE_MARK.MAX ? null : [...list, m]);
/** 칸을 닫을 때: 아무것도 안 적은 번호는 사라진다. 바뀐 것이 없으면 그 목록 그대로. */
export function dropBlank(list: readonly BaeMark[], id: string): readonly BaeMark[] {
  const m = list.find((x) => x.id === id);
  return m && isBlankMark(m) ? list.filter((x) => x !== m) : list;
}
