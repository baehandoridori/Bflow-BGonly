/**
 * 마우스로 시점 조작 — 판단만 한다(숫자만 다룬다. 이벤트를 붙이는 일은 render/OfficeStage.ts 의 '마우스 시점' 묶음).
 *
 *  - **오른쪽 단추로 끌기**: 좌우로 끌면 보는 방향이 손을 따라 돌고, 위아래로 끌면 내려다보는 기울기가 바뀐다(officeViewDrag).
 *    잡고 돌리는 느낌이다 — 오른쪽으로 끌면 화면의 가까운 쪽(아래쪽) 바닥이 손을 따라 오른쪽으로 가고, 아래로 끌면 바닥이 내 쪽으로
 *    기울어 위에서 내려다보게 된다(지도 · 3D 보기에서 흔한 방향이다).
 *    누르고 문턱(OFFICE_VIEW_DRAG_START) 안에서 뗀 것은 끈 것이 아니다: 아무 일도 하지 않는다.
 *    손을 떼면 네 방향 가운데 가장 가까운 쪽에 가서 선다(officeViewDragEnd) — 저장되는 방향, 벽을 낮추는 규칙, 보드가 걸리는 벽은
 *    여전히 네 방향이다(domain/officeTurn.ts). 끄는 동안의 어중간한 각도는 Q · E 로 돌 때 지나가는 각도와 같은 길로 그린다.
 *    설정 '움직임: 최소'와 OS 동작 줄이기에서는 어중간한 각도를 그리지 않는다: 끈 거리가 문턱을 넘을 때마다 Q · E 처럼 90도씩 바로
 *    넘어간다(officeViewDragTurn — 문턱 위에서 손이 떨려도 왔다 갔다 하지 않게 조금 더 가야 넘어간다).
 *  - **휠**: 위로 굴리면 가까이, 아래로 굴리면 멀리 — 시점 패널의 '거리'다(domain/officeCamera.ts 의 officeNearStep).
 *  - **가운데 단추**: 시점 패널의 '처음으로'와 같다 — 기본 시점, 돌리지 않은 방향, 기본 거리(officeViewReset).
 *
 * 기울기 · 거리의 한도는 시점 패널과 같다. 끝에 닿으면 멈춘다.
 * 받아도 되는 때는 키의 주인 규칙과 같은 생각이다(officeViewMouseFree).
 */
import { OFFICE_VIEW_DEFAULT, officeViewAngle, officeViewSame } from './officeCamera.ts';
import type { OfficeViewAngle } from './officeCamera.ts';
import { isOfficeTextEntry } from './officeInput.ts';
import { OFFICE_TURN_DEFAULT, officeTurn } from './officeTurn.ts';
import type { OfficeTurn } from './officeTurn.ts';

/** 누른 자리에서 이만큼(px) 움직여야 끈 것이다. 그 안에서 뗀 것은 그냥 누른 것이다. */
export const OFFICE_VIEW_DRAG_START = 4;
/** 좌우로 이만큼(px) 끌면 90도 돈다. 절반을 넘겨 놓으면 옆 방향에 가서 선다. */
export const OFFICE_VIEW_DRAG_TURN_PX = 180;
/** 좌우로 이만큼(px)까지는 돌지 않는다 — 위아래로 끌 때 손이 옆으로 조금 흐르는 것을 받아 준다. */
export const OFFICE_VIEW_DRAG_TURN_SLACK = 6;
/** 위아래로 이만큼(px) 끌면 기울기가 1도 바뀐다. */
export const OFFICE_VIEW_DRAG_TILT_PX = 4;
/**
 * 위아래로 이만큼(px)까지는 기울기가 바뀌지 않는다 — 옆으로 돌릴 때 손이 위아래로 조금 흐르는 것을 받아 준다.
 * 방향은 손을 떼면 네 방향에 붙어 조금 흐른 것이 지워지지만, 기울기는 흐른 만큼 남으므로 더 넉넉히 둔다.
 */
export const OFFICE_VIEW_DRAG_TILT_SLACK = 14;
/** 끄는 동안 고른 방향을 바꾸려면 두 방향의 한가운데(45도)를 이만큼(90도 = 1) 더 지나야 한다. */
export const OFFICE_VIEW_DRAG_HOLD = 0.08;
/** 휠을 이만큼 굴리면 한 칸이다(보통 마우스의 한 칸이 100 — 꾸미는 동안의 물러나기와 같은 값). */
export const OFFICE_VIEW_WHEEL_STEP = 60;
/** 끌기를 끝낸 뒤 이 시간(ms) 안에 오는 오른쪽 메뉴는 그 끌기의 것이다(띄우지 않는다). */
export const OFFICE_VIEW_MENU_MS = 500;
/** 시점 패널의 '돌려 보기 · 거리' 아래 한 줄: 마우스로 쓰는 법. */
export const OFFICE_VIEW_MOUSE_HELP = '마우스 오른쪽 끌기로 돌려 보기와 기울이기 · 휠로 가까이, 멀리 · 휠 버튼으로 처음 모습';

const finite = (value: number) => (Number.isFinite(value) ? value : 0);
/** 여유(slack)를 넘은 만큼만. 여유 안이면 0. */
const past = (value: number, slack: number) => (Math.abs(value) <= slack ? 0 : value - Math.sign(value) * slack);

/** 끌기를 시작할 때의 값: 그리던 각도(90도 = 1, 정수가 아닐 수 있다)와 고른 기울기(도). */
export interface OfficeViewDragFrom { yaw: number; tilt: number }
/** 끄는 중의 값. moved 가 거짓이면 아직 끈 것이 아니다(yaw · tilt 는 시작할 때 그대로). */
export interface OfficeViewDragAt { moved: boolean; yaw: number; tilt: number }

/**
 * 누른 자리에서 (dx, dy) 만큼 끌었을 때의 각도와 기울기. dx 는 화면의 오른쪽, dy 는 아래쪽이 +(px).
 * moved 는 이 끌기가 이미 문턱을 넘었는지 — 한 번 넘으면 누른 자리로 되돌아와도 끈 것이다(그 자리의 값은 시작할 때와 같다).
 * 각도는 자르지 않는다(몇 바퀴든 돈다 — 손을 뗀 뒤 다 돌면 무대가 접는다). 기울기는 막대의 눈금에 붙이고 끝에서 멈춘다.
 */
export function officeViewDrag(from: OfficeViewDragFrom, dx: number, dy: number, moved = false): OfficeViewDragAt {
  const x = finite(dx), y = finite(dy);
  if (!moved && Math.hypot(x, y) < OFFICE_VIEW_DRAG_START) return { moved: false, yaw: from.yaw, tilt: from.tilt };
  return {
    moved: true,
    yaw: from.yaw - past(x, OFFICE_VIEW_DRAG_TURN_SLACK) / OFFICE_VIEW_DRAG_TURN_PX,
    tilt: officeViewAngle(from.tilt + past(y, OFFICE_VIEW_DRAG_TILT_SLACK) / OFFICE_VIEW_DRAG_TILT_PX, OFFICE_VIEW_DEFAULT.fov).tilt,
  };
}

/**
 * 끄는 동안 '고른 방향'으로 칠 쪽: 지금 방향(held)에서 한가운데(45도)를 조금 더 지나기 전에는 그대로이고, 지나면 그 각도에서 가장
 * 가까운 방향이다. 벽은 이 방향의 것으로 짓고(문턱 위에서 손이 떨려도 거듭 짓지 않는다), 시점 패널의 나침반도 이것을 가리킨다.
 * 움직임 '최소'에서는 이것이 그리는 방향이다(90도씩 바로 넘어간다).
 */
export function officeViewDragTurn(held: OfficeTurn, yaw: number): OfficeTurn {
  if (!Number.isFinite(yaw)) return held;
  // held 에서 얼마나 돌아가 있는지(-2 ~ 2, 가까운 쪽으로 잰다).
  let off = (yaw - held) % 4;
  if (off > 2) off -= 4; else if (off < -2) off += 4;
  return Math.abs(off) <= 0.5 + OFFICE_VIEW_DRAG_HOLD ? held : officeTurn(Math.round(yaw));
}

/**
 * 손을 뗐다: 네 방향 가운데 가장 가까운 쪽에 가서 선다. turn 은 그 방향(0~3), yaw 는 그리로 가는 각도다(정수 — 여러 바퀴를 돌렸으면
 * 0~3 밖일 수 있다. 지금 각도에서 반 바퀴를 되돌아가지 않게 접지 않고 준다).
 */
export function officeViewDragEnd(yaw: number): { turn: OfficeTurn; yaw: number } {
  // (0 을 더해 -0 이 나오지 않게 한다.)
  const to = Math.round(finite(yaw)) + 0;
  return { turn: officeTurn(to), yaw: to };
}

/**
 * 휠의 굴림(deltaY — 아래로 굴리면 +)을 모아 칸으로 센다. near 는 이번에 움직일 칸: 1 = 가까이(위로 굴렸다), -1 = 멀리, 0 = 아직 한 칸이
 * 안 됐다. rest 는 다음으로 넘길 나머지다(한 칸을 쓰면 0 — 한 번의 굴림에 한 칸까지만 간다). 거꾸로 굴리기 시작하면 앞의 나머지는 버린다.
 */
export function officeViewWheelStep(sum: number, deltaY: number, deltaMode = 0): { near: -1 | 0 | 1; rest: number } {
  // 브라우저가 줄이나 페이지로 보고하는 휠도 한 눈금으로 센다. 픽셀 단위의 미세한 굴림은 누적한다.
  const delta = finite(deltaY) * (deltaMode === 1 || deltaMode === 2 ? OFFICE_VIEW_WHEEL_STEP : 1), kept = finite(sum), total = kept * delta < 0 ? delta : kept + delta;
  if (Math.abs(total) < OFFICE_VIEW_WHEEL_STEP) return { near: 0, rest: total };
  return { near: total < 0 ? 1 : -1, rest: 0 };
}

/**
 * '처음으로'(시점 패널의 단추 · 무대의 가운데 단추): 기본 시점 · 돌리지 않은 방향 · 기본 거리로 되돌릴 때 바꿀 것.
 * 이미 그 값인 쪽은 null 이다(바꿀 것이 없다 — 저장도 하지 않는다).
 */
export function officeViewReset(angle: OfficeViewAngle, turn: OfficeTurn, near: number): { angle: OfficeViewAngle | null; turn: OfficeTurn | null; near: number | null } {
  return {
    angle: officeViewSame(angle, OFFICE_VIEW_DEFAULT) ? null : { ...OFFICE_VIEW_DEFAULT },
    turn: turn === OFFICE_TURN_DEFAULT ? null : OFFICE_TURN_DEFAULT,
    near: near === 0 ? null : 0,
  };
}

/**
 * 무대 위의 마우스 시점 조작(오른쪽 끌기 · 휠 · 가운데 단추)을 받아도 되는가 — 키의 주인 규칙(domain/officeInput.ts 의 officeKeyOwner)과
 * 같은 생각이다: 사무실 위에 무엇이 열려 있으면(보드 · 내 자리 화면 · 내 책상 패널) 받지 않고, 글자를 치는 칸에 포커스가 있어도 받지
 * 않는다. 막대 · 단추 · 목록에서 고르는 칸처럼 글자를 치지 않는 칸은 막지 않는다 — 시점 막대를 키보드로 맞추다가, 꾸미기에서 방을
 * 고르다가 바로 마우스로 돌릴 수 있다(키는 다르다: 고르는 칸의 방향키 · 글자키는 그 칸의 것이다).
 * 패널과 창 위에서는 애초에 무대에 닿지 않는다(무대의 캔버스에만 붙인다).
 *
 * 언제 묻는가: 무대를 누르면 포커스가 무대로 온다(치던 글은 그때 칸을 떠나며 적용된다). 그래서 누르는 것 — 오른쪽 끌기와 가운데 단추 — 은
 * 포커스가 온 **뒤에** 묻는다(끌기는 문턱을 넘을 때). 누르기 전의 칸으로 물으면 칸을 만진 바로 뒤의 첫 끌기가 조용히 버려진다.
 * 휠은 포커스를 옮기지 않으므로 굴릴 때 그대로 묻는다: 글자를 치는 동안에는 받지 않는다.
 */
export function officeViewMouseFree(open: boolean, focused: Parameters<typeof isOfficeTextEntry>[0]): boolean {
  return !open && (!isOfficeTextEntry(focused) || focused?.tagName?.toUpperCase() === 'SELECT');
}
