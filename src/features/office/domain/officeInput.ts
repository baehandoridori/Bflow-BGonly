/**
 * 입력과 그리기 속도의 규칙 — 판단만 한다(이벤트를 붙이는 일은 render/OfficeStage.ts).
 *
 * - 이동키는 키의 위치(event.code)로 읽는다. 한글 입력 상태에서도 WASD 가 먹는다.
 * - 글자를 치는 칸이나 방향키를 직접 쓰는 조절 칸에 포커스가 있으면 이동키를 받지 않는다. Tab 은 건드리지 않는다.
 * - 그리기: 창이 안 보이면 멈춘다. 보이지만 다른 프로그램에서 일하는 중이면 초당 15장. 그 밖에는 모니터에 맞춘다.
 */

/** 이동키 → 방향 [x, z]. z 는 남쪽(화면 아래)이 +. */
export const OFFICE_MOVE_CODES: Readonly<Record<string, readonly [number, number]>> = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

export function isOfficeMoveCode(code: string): boolean {
  return Object.prototype.hasOwnProperty.call(OFFICE_MOVE_CODES, code);
}

/** 누르고 있는 키들에서 걸을 방향을 정한다. 마주 보는 키를 함께 누르면 그 축은 0. */
export function officeKeyDirection(held: Iterable<string>): { x: number; z: number } {
  let x = 0, z = 0;
  for (const code of held) {
    // 이동키가 아닌 이름('toString' 같은 물려받은 이름 포함)은 세지 않는다.
    if (!isOfficeMoveCode(code)) continue;
    const move = OFFICE_MOVE_CODES[code];
    x += move[0]; z += move[1];
  }
  return { x: Math.sign(x), z: Math.sign(z) };
}

/** Ctrl·Alt·Meta 와 함께 누른 키는 앱 단축키(Ctrl+S 등)다. 이동으로 받지 않는다. */
export function isOfficeShortcutChord(event: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): boolean {
  return !!(event.ctrlKey || event.metaKey || event.altKey);
}

/** 내 자리(의자의 가운데)에서 이만큼 안에 서 있으면 F 로 앉을 수 있다(칸). */
export const OFFICE_SEAT_REACH = 1.35;

/** 꾸미기 모드에서 받는 키. */
export type OfficeEditKey = 'undo' | 'redo' | 'rotate' | 'remove' | 'cancel' | 'all' | 'copy';

/**
 * 꾸미기 모드의 키: Ctrl+Z 되돌리기, Ctrl+Y·Ctrl+Shift+Z 다시 하기, R 돌리기, Delete·Backspace 지우기, Esc 그만두기,
 * Ctrl+A 방의 가구 모두 고르기, Ctrl+D 고른 것 복제.
 * 그 밖의 Ctrl·Alt 조합(Ctrl+R 새로 고침 등)은 받지 않는다. 키의 위치(event.code)로 읽는다.
 */
export function officeEditKey(event: { code: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean }): OfficeEditKey | null {
  const ctrl = !!(event.ctrlKey || event.metaKey);
  if (event.altKey) return null;
  if (ctrl) {
    if (event.code === 'KeyZ') return event.shiftKey ? 'redo' : 'undo';
    if (event.shiftKey) return null;
    return event.code === 'KeyY' ? 'redo' : event.code === 'KeyA' ? 'all' : event.code === 'KeyD' ? 'copy' : null;
  }
  if (event.code === 'KeyR') return 'rotate';
  if (event.code === 'Delete' || event.code === 'Backspace') return 'remove';
  return event.code === 'Escape' ? 'cancel' : null;
}

/**
 * 꾸미기 키는 한 번 누르면 한 번만 한다. 누르고 있어 되풀이된 것(repeat)은 삼키기만 하고 일은 하지 않는다(act: false) —
 * 되돌리기 · 돌리기 · 지우기는 한 번이 저장 한 번(파일 쓰기 한 번)이라, 키를 누르고 있는 동안 되풀이하면 안 된다.
 * 꾸미기 키가 아니면 null.
 */
export function officeEditPress(event: Parameters<typeof officeEditKey>[0] & { repeat?: boolean }): { key: OfficeEditKey; act: boolean } | null {
  const key = officeEditKey(event);
  return key ? { key, act: !event.repeat } : null;
}

/**
 * 꾸미기 모드에서 여럿을 고른 가구를 한 칸씩 옮기는 키: 방향키만(WASD 는 늘 걷기다). 다른 키와 함께 누른 것은 받지 않는다.
 * 옮길 방향 [x, z] 를 돌려준다(z 는 남쪽이 +) — 화면에서 본 방향이다. 보는 방향을 돌려 두었으면 쓰는 쪽이 걷기 키와 같은 규칙으로
 * 바닥의 방향으로 바꾼다(domain/officeTurn.ts 의 officeTurnAim).
 */
export function officeNudgeKey(event: { code: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean }): readonly [number, number] | null {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return null;
  return event.code.startsWith('Arrow') && isOfficeMoveCode(event.code) ? OFFICE_MOVE_CODES[event.code] : null;
}

/**
 * 보는 방향을 돌리는 키: Q 왼쪽으로, E 오른쪽으로 90도(이동키 W·A·S·D 의 양옆). 돌릴 쪽을 -1(왼쪽) · 1(오른쪽)로 준다.
 * Ctrl·Alt·Shift 와 함께 누른 것과 누르고 있어 되풀이되는 것은 받지 않는다. 키의 위치(event.code)로 읽는다.
 */
export function officeTurnKey(event: { code: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean; repeat?: boolean }): -1 | 1 | null {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.repeat) return null;
  return event.code === 'KeyQ' ? -1 : event.code === 'KeyE' ? 1 : null;
}

type FocusLike ={ tagName?: string; type?: string; isContentEditable?: boolean; closest?: (selector: string) => unknown } | null | undefined;

/** 방향키나 글자키를 스스로 쓰는 칸들(글자 칸, 고르는 칸, 조절 막대, 목록·메뉴·탭, 그리고 도트 편집기처럼 data-office-keys 를 단 곳). */
const KEY_OWNERS = 'input,textarea,select,[contenteditable=""],[contenteditable="true"],[role="textbox"],[role="combobox"],[role="searchbox"],[role="spinbutton"],[role="slider"],[role="listbox"],[role="menu"],[role="menubar"],[role="tablist"],[role="radiogroup"],[role="tree"],[role="grid"],dialog,[role="dialog"],[data-office-keys]';

/** 지금 포커스가 있는 곳이 키를 직접 쓰는 칸인지. 그렇다면 이동키를 무시한다. */
export function isOfficeTypingTarget(element: FocusLike): boolean {
  if (!element) return false;
  const tag = typeof element.tagName === 'string' ? element.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || element.isContentEditable === true) return true;
  try {
    return typeof element.closest === 'function' && !!element.closest(KEY_OWNERS);
  } catch {
    return false;
  }
}

/** 키 하나의 주인: 열려 있는 것(보드 · 내 자리 화면 · 내 책상 패널), 포커스가 있는 칸, 아니면 무대. */
export type OfficeKeyOwner = 'open' | 'field' | 'stage';

/**
 * 키를 누가 받는가 — 규칙은 이것 하나다(무대의 keydown 이 맨 먼저 이것을 본다):
 *  1) 사무실 위에 무엇이 열려 있으면 그것의 것이다(무대는 보드를 닫는 F 만 본다).
 *  2) 포커스가 키를 스스로 쓰는 칸(글 칸 · 고르는 칸 · 막대 · 방향키로 고르는 묶음 · data-office-keys) 안에 있으면 그 칸의 것이다.
 *  3) 그 밖에는 무대의 것이다 — 포커스가 무대에 있든, 패널의 보통 단추에 있든, 아무 데도 없든. 단추는 Enter · Space 만 쓰고
 *     무대는 그 둘을 쓰지 않으므로, 단추에 포커스를 둔 채 걷기(WASD · 방향키) · 돌려 보기(Q · E) · 꾸미기 키(R · Delete …)가 그대로 먹는다.
 */
export function officeKeyOwner(open: boolean, focused: FocusLike): OfficeKeyOwner {
  return open ? 'open' : isOfficeTypingTarget(focused) ? 'field' : 'stage';
}

/** 글자를 치지 않는 입력 칸(체크 칸·단추·막대 같은 것). 여기에 포커스가 있어도 F 와 Esc 는 패널의 것이다. */
const NOT_TEXT_INPUTS: readonly string[] = ['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image'];

/**
 * 글자를 치는 칸인지(글자 칸·고르는 칸·고칠 수 있는 글). 패널이 열려 있는 동안 F 를 닫기로, Esc 를 돌아가기로 받아도 되는지 볼 때 쓴다.
 * 체크 칸이나 단추 꼴의 입력 칸은 글자를 받지 않으니 세지 않는다(체크를 누른 뒤 Esc 가 먹지 않으면 안 된다).
 */
export function isOfficeTextEntry(element: FocusLike): boolean {
  if (!element) return false;
  const tag = typeof element.tagName === 'string' ? element.tagName.toUpperCase() : '';
  if (tag === 'INPUT') return !NOT_TEXT_INPUTS.includes(typeof element.type === 'string' ? element.type.toLowerCase() : '');
  return tag === 'TEXTAREA' || tag === 'SELECT' || element.isContentEditable === true;
}

/** 창이 다른 프로그램 뒤에 있을 때의 초당 장 수. */
export const OFFICE_UNFOCUSED_FPS = 15;

export interface OfficeDrawPace {
  /** 그려도 되는지. false 면 반복 그리기를 아예 세운다. */
  draw: boolean;
  /** 초당 장 수 상한. 없으면 모니터에 맞춘다. */
  maxFps: number | undefined;
}

/** 창 상태에서 그리기 속도를 정한다. */
export function officeDrawPace(state: { visible: boolean; focused: boolean }): OfficeDrawPace {
  if (!state.visible) return { draw: false, maxFps: undefined };
  return { draw: true, maxFps: state.focused ? undefined : OFFICE_UNFOCUSED_FPS };
}
