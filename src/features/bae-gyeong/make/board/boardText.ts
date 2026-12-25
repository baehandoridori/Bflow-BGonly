/**
 * 그림판의 글자 (설계 5.4). 도구는 누가 보는지로 묶고, 이름 옆의 설명 한 줄은 무엇을 하는 도구인지 말한다.
 * 도구의 값(BoardTool)은 초안과 엔진이 쓰므로 그대로다. was = 이름이 바뀐 도구의 예전 이름 (설명 뒤에 붙는다).
 */
import type { BoardTool } from './Board';

export const TOOL_TEXT: Record<BoardTool, { name: string; was: string | null; desc: string }> = {
  pen: { name: '펜', was: null, desc: '손으로 그려요. 그린 선이 그대로 그림의 구도가 돼요.' },
  line: { name: '직선', was: null, desc: '끌어서 곧은 선을 그려요. Shift를 누르면 반듯하게 그어져요.' },
  rect: { name: '네모', was: null, desc: '끌어서 네모를 그려요. Shift를 누르면 정사각형이 돼요.' },
  ellipse: { name: '동그라미', was: null, desc: '끌어서 동그라미를 그려요. Shift를 누르면 동그란 원이 돼요.' },
  fill: { name: '면 채우기', was: '페인트통', desc: '선으로 둘러싸인 곳을 누르면 색이 차요. 색은 그 자리의 색 힌트로 전해져요.' },
  eraser: { name: '지우개', was: null, desc: '그린 선과 색을 지워요. 빨간 메모는 안 지워져요.' },
  picker: { name: '색 집기', was: '스포이드', desc: '그림에서 누른 자리의 색을 그대로 써요.' },
  arrow: { name: '빨간 화살표', was: '화살표', desc: '“여기”, “이쪽으로”처럼 가리켜요. 그림에는 안 나와요.' },
  text: { name: '빨간 글씨', was: '글씨', desc: '누른 자리에 말을 적어요. 그림에는 안 나와요.' },
  mark: { name: '빨간 펜', was: '메모 펜', desc: '빨갛게 동그라미 치고 적어요. 그림에는 안 나와요.' },
  select: { name: '메모 고르기', was: '메모', desc: '빨간 메모를 눌러 고른 뒤 끌어서 옮겨요. 고른 메모는 지울 수 있어요.' },
  guide: { name: '투시선 옮기기', was: '가이드', desc: '지평선과 소실점을 끌어 옮겨요. 종이 밖 소실점은 가장자리의 파란 점을 끌면 돼요.' },
};
export type BoardAct = 'undo' | 'redo' | 'clearPaint' | 'clearNotes' | 'clearAll';
export const ACT_TEXT: Record<BoardAct, { name: string; desc: string }> = {
  undo: { name: '되돌리기', desc: '방금 한 것을 되돌려요 (Ctrl+Z).' },
  redo: { name: '다시 하기', desc: '되돌린 것을 다시 해요 (Ctrl+Shift+Z).' },
  clearPaint: { name: '그림만', desc: '그린 선과 색만 지워요. 빨간 메모와 불러온 그림은 남아요.' },
  clearNotes: { name: '메모만', desc: '빨간 메모만 지워요.' },
  clearAll: { name: '전부', desc: '그린 것, 빨간 메모, 불러온 그림을 모두 지워요. 되돌리기로 살릴 수 있어요.' },
};
/** 지금 그림 위에 그려서 알려 줄 때는 러프가 아니다: 뜻이 달라지는 설명만 */
const INK_DESC: Partial<Record<BoardTool | BoardAct, string>> = {
  pen: '손으로 그려요. 바꾸고 싶은 모양을 대충 그리면 돼요.',
  fill: '선으로 둘러싸인 곳을 누르면 색이 차요. 그 색으로 바꿔 달라는 뜻이 돼요.',
  eraser: '여기서 그린 선과 색을 지워요. 지금 그림과 빨간 메모는 안 지워져요.',
  clearPaint: '여기서 그린 선과 색만 지워요. 빨간 메모는 남아요.',
  clearAll: '여기서 그린 것과 빨간 메모를 모두 지워요. 지금 그림은 그대로예요.',
};
export const toldOf = (k: BoardTool | BoardAct, ink: boolean): string => (ink && INK_DESC[k]) || (k in TOOL_TEXT ? TOOL_TEXT[k as BoardTool] : ACT_TEXT[k as BoardAct]).desc;
export const TOOL_GROUPS: { title: string; tools: BoardTool[]; acts: BoardAct[] }[] = [
  { title: '그림에 들어가요', tools: ['pen', 'line', 'rect', 'ellipse', 'fill', 'eraser', 'picker'], acts: [] },
  { title: 'PD만 읽어요', tools: ['arrow', 'text', 'mark'], acts: [] },
  { title: '옮기기', tools: ['select', 'guide'], acts: [] },
  { title: '되돌리기', tools: [], acts: ['undo', 'redo'] },
  { title: '지우기', tools: [], acts: ['clearPaint', 'clearNotes', 'clearAll'] },
];
export const NOTE_TOOLS: BoardTool[] = ['arrow', 'text', 'mark'];

/** 고른 도구에 쓰이는 옵션만 (굵기는 빨간 메모의 선과 글씨 크기도 바꾼다) */
export function toolOptions(t: BoardTool): ('width' | 'fillMode' | 'gap')[] {
  if (t === 'fill') return ['gap'];
  if (t === 'picker' || t === 'select' || t === 'guide') return [];
  return t === 'rect' || t === 'ellipse' ? ['width', 'fillMode'] : ['width'];
}
export const WIDTHS: [number, string][] = [[4, '가늘게'], [10, '보통'], [24, '굵게']];
export const FILLS: ['fill' | 'stroke', string][] = [['stroke', '테두리만'], ['fill', '안쪽도 채우기']];
export const GAPS: [number, string][] = [[0, '끔'], [4, '조금'], [10, '많이']];

/** 투시가 '자동'이면 옮길 선이 없다 */
export const GUIDE_AUTO_HINT = '투시를 고르면 지평선과 소실점이 나와요.';
/** 불러온 그림을 어떻게 쓰나 */
export const MODE_TEXT = {
  rough: { name: '러프 스케치', hint: '선으로 그린 러프예요. 선과 손글씨는 그리지 않고 배치만 따라가요.' },
  guide: { name: '사진으로 구도만', hint: '디테일이 많은 그림이나 사진이에요. 흐리게 바꿔서 넣어야 따라 그리지 않고 새로 그려요.' },
} as const;
export const TILT_HINT = '파란 점선이 러프의 지평선과 나란해지게 맞춰 주세요. 앱이 러프를 수평으로 돌려서 그리게 한 뒤, 다 그린 그림을 이 각도로 다시 돌려서 잘라요.';
export const PHOTO_HINT = '사진이나 AI 그림 같아요. 흐리게 처리해서 보내야 원본 그림체를 덜 따라가요.';
export const PHOTO_SWITCH = '사진으로 구도만 쓰기';
export const PHOTO_TOAST = '구도만 쓰는 사진으로 바꿨어요. 흐리게 처리해서 보내요.';
export const CLEAR_TOAST = '모두 지웠어요. 되돌리기로 살릴 수 있어요.';
