/**
 * 동작 탭의 키 — 어디에 포커스가 있을 때 무슨 키가 무슨 일인지 이 함수 하나가 정한다(이벤트를 받아 일을 하는 것은 ui/OfficeAnimator.tsx).
 *
 * F5 · F6 · F7 이 플래시(애니메이트)와 같으므로 나머지도 그 손버릇을 따른다. 키는 위치(event.code)로 읽는다 — 한글 입력 상태에서도 듣는다.
 *  - 글을 적는 칸(text): 하나도 듣지 않는다. F5~F7 만 삼킨다(화면이 새로 고쳐지지 않게).
 *  - 그림판(board): Ctrl+C · X · V · Delete · 방향키는 점의 것이다(domain/officePixelEditor.ts). Alt 와 함께면 키의 것이다.
 *  - 시간 줄(time): Ctrl+C · X · V 와 Delete 도 키의 것이다.
 * 그 자리 안에서 무엇 위인가(on)도 본다: 단추 위의 Space 는 그 단추의 것이고, 다른 막대(색 · 굵기 · 길이 · 강도) 위의 Home · End 는 그 막대의 것이다.
 */
export type OfficeAnimatorPlace = 'text' | 'board' | 'time' | 'other';
export type OfficeAnimatorOn = 'button' | 'slider' | null;
export type OfficeAnimatorAct =
  | 'prev' | 'next' | 'prevKey' | 'nextKey' | 'first' | 'last' | 'play'
  | 'hold' | 'pull' | 'key' | 'blank' | 'remove'
  | 'copy' | 'cut' | 'paste' | 'left' | 'right'
  | 'undo' | 'redo';
type KeyLike = { code: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean; repeat?: boolean };

const PLAIN: Record<string, OfficeAnimatorAct> = { Comma: 'prev', Period: 'next', Home: 'first', End: 'last', F5: 'hold', F6: 'key', F7: 'blank', Space: 'play', Delete: 'remove' };
const SHIFT: Record<string, OfficeAnimatorAct> = { Comma: 'prevKey', Period: 'nextKey', F5: 'pull', F6: 'remove' };
const ALT: Record<string, OfficeAnimatorAct> = { KeyC: 'copy', KeyX: 'cut', KeyV: 'paste', ArrowLeft: 'left', ArrowRight: 'right' };
const CTRL: Record<string, OfficeAnimatorAct> = { KeyC: 'copy', KeyX: 'cut', KeyV: 'paste', KeyZ: 'undo', KeyY: 'redo' };
/** 누르고 있어도 한 번만 하는 일. 나머지(훑기 · 늘리기 · 옮기기 · 되돌리기)는 누르고 있으면 이어진다. */
const ONCE: ReadonlySet<OfficeAnimatorAct> = new Set(['copy', 'cut', 'paste', 'remove', 'play']);

/** 이 키로 할 일. 'swallow' 면 아무 일도 하지 않되 브라우저의 기본 동작만 막고, null 이면 건드리지 않고 넘긴다. */
export function officeAnimatorKey(event: KeyLike, place: OfficeAnimatorPlace, on: OfficeAnimatorOn = null): OfficeAnimatorAct | 'swallow' | null {
  const { code, shiftKey: shift, altKey: alt, repeat } = event, ctrl = !!(event.ctrlKey || event.metaKey);
  if (place === 'text') return !ctrl && !alt && /^F[567]$/.test(code) ? 'swallow' : null;
  let act: OfficeAnimatorAct | undefined;
  if (ctrl) {
    if (alt) return null;
    act = shift ? (code === 'KeyZ' ? 'redo' : undefined) : CTRL[code];
    // 그림판 위에서 되돌리기는 이 동작의 기록이지만(칸을 옮겨도 남는다) 복사 · 자르기 · 붙여넣기는 고른 점의 것이다.
    if (place === 'board' && act && ONCE.has(act)) return null;
  } else act = alt ? (shift ? undefined : ALT[code]) : (shift ? SHIFT : PLAIN)[code];
  if (!act) return null;
  if (code === 'Delete' && (place !== 'time' || on === 'slider')) return null;
  if (on === 'button' && act === 'play') return null;
  if (on === 'slider' && (act === 'first' || act === 'last')) return null;
  return repeat && ONCE.has(act) ? 'swallow' : act;
}

/** 시간 줄 옆 ? 에 보이는 표. */
export const OFFICE_ANIMATOR_HELP: readonly { keys: string; does: string }[] = [
  { keys: 'Space', does: '재생 · 정지' },
  { keys: ',  .', does: '이전 · 다음 칸' },
  { keys: 'Shift+,  Shift+.', does: '이전 · 다음 키로' },
  { keys: 'Home  End', does: '처음 · 끝 칸' },
  { keys: 'F5  Shift+F5', does: '칸 늘리기 · 칸 빼기' },
  { keys: 'F6  F7', does: '키프레임 · 빈 키프레임' },
  { keys: 'Shift+F6', does: '키 지우기 (시간 줄에서는 Delete 도)' },
  { keys: 'Alt+C  Alt+X  Alt+V', does: '키 복사 · 자르기 · 붙여넣기 (시간 줄에서는 Ctrl 도)' },
  { keys: 'Alt+←  Alt+→', does: '고른 키를 한 칸씩 옮기기' },
  { keys: 'Ctrl+Z  Ctrl+Y', does: '되돌리기 · 다시 하기' },
];
