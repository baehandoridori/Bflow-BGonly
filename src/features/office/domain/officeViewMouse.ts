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
 *  - **휠**: 위로 굴리면 가까이, 아래로 굴리면 멀리 — 시점 패널의 '원근'이다(카메라가 다가올수록 가까운 것이 크게 보인다).
 *    화면이 실제로 달라지는 범위 안에서만 움직인다(officeViewWheel): 막대의 숫자만 오르고 화면은 그대로인 구간에서 헛돌지 않는다.
 *  - **가운데 단추**: 시점 패널의 '처음으로'와 같다 — 기본 시점, 돌리지 않은 방향(officeViewReset).
 *
 * 기울기 · 원근의 한도는 시점 패널의 막대와 같다(domain/officeCamera.ts 의 OFFICE_VIEW_TILT · OFFICE_VIEW_FOV). 끝에 닿으면 멈춘다.
 * 받아도 되는 때는 키의 주인 규칙과 같은 생각이다(officeViewMouseFree).
 */
import { OFFICE_VIEW_DEFAULT, OFFICE_VIEW_FOV, officeViewAngle, officeViewSame } from './officeCamera.ts';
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
/** 움직임 '최소': 옆 방향으로 넘어가는 문턱(45도)을 이만큼(90도 = 1) 더 지나야 넘어간다. */
export const OFFICE_VIEW_DRAG_HOLD = 0.08;
/** 휠을 이만큼 굴리면 한 칸이다(보통 마우스의 한 칸이 100 — 꾸미는 동안의 물러나기와 같은 값). */
export const OFFICE_VIEW_WHEEL_STEP = 60;
/** 휠 한 칸에 원근이 이만큼 바뀐다(막대의 두 눈금). */
export const OFFICE_VIEW_WHEEL_FOV = 4;
/** 끌기를 끝낸 뒤 이 시간(ms) 안에 오는 오른쪽 메뉴는 그 끌기의 것이다(띄우지 않는다). */
export const OFFICE_VIEW_MENU_MS = 500;
/** 시점 패널의 '돌려 보기' 아래 한 줄: 마우스로 쓰는 법. */
export const OFFICE_VIEW_MOUSE_HELP = '무대에서 오른쪽 단추로 끌어도 돌아갑니다(위아래는 기울기). 휠은 원근, 가운데 단추는 처음으로.';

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
 * 각도는 자르지 않는다(몇 바퀴든 돈다 — 손을 뗄 때 officeViewDragEnd 가 접는다). 기울기는 막대의 눈금에 붙이고 끝에서 멈춘다.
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
 * 끄는 동안 '고른 방향'으로 칠 쪽: 지금 방향(held)에서 문턱(45도)을 조금 더 지나기 전에는 그대로이고, 지나면 그 각도에서 가장 가까운
 * 방향이다. 움직임 '최소'에서는 이것이 그리는 방향이고(90도씩 바로 넘어간다), 평소에는 시점 패널의 나침반이 따라가는 방향이다.
 */
export function officeViewDragTurn(held: OfficeTurn, yaw: number): OfficeTurn {
  if (!Number.isFinite(yaw)) return held;
  // held 에서 얼마나 돌아가 있는지(-2 ~ 2, 가까운 쪽으로 잰다).
  let off = (yaw - held) % 4;
  if (off > 2) off -= 4; else if (off < -2) off += 4;
  return Math.abs(off) <= 0.5 + OFFICE_VIEW_DRAG_HOLD ? held : officeTurn(Math.round(yaw));
}

/**
 * 손을 뗐다: 네 방향 가운데 가장 가까운 쪽에 가서 선다 — 끄는 동안 '고른 방향'으로 보이던 바로 그쪽이다(officeViewDragTurn: 문턱
 * 바로 위에서는 넘어가기 전의 방향). turn 은 그 방향(0~3), yaw 는 그리로 가는 각도다(정수 — 지금 각도에서 가까운 쪽으로 간다,
 * 여러 바퀴를 돌렸으면 0~3 밖일 수 있다). 각도가 수가 아니면 held 그대로.
 */
export function officeViewDragEnd(held: OfficeTurn, yaw: number): { turn: OfficeTurn; yaw: number } {
  if (!Number.isFinite(yaw)) return { turn: held, yaw: held };
  const turn = officeViewDragTurn(held, yaw);
  // 그 방향을 가리키는 각도(turn, turn ± 4, …) 가운데 지금 각도에서 가장 가까운 것.
  return { turn, yaw: turn + Math.round((yaw - turn) / 4) * 4 };
}

/**
 * 휠의 굴림(deltaY — 아래로 굴리면 +)을 모아 칸으로 센다. near 는 이번에 움직일 칸: 1 = 가까이(위로 굴렸다), -1 = 멀리, 0 = 아직 한 칸이
 * 안 됐다. rest 는 다음으로 넘길 나머지다(한 칸을 쓰면 0 — 한 번의 굴림에 한 칸까지만 간다).
 */
export function officeViewWheelStep(sum: number, deltaY: number): { near: -1 | 0 | 1; rest: number } {
  const total = finite(sum) + finite(deltaY);
  if (Math.abs(total) < OFFICE_VIEW_WHEEL_STEP) return { near: 0, rest: total };
  return { near: total < 0 ? 1 : -1, rest: 0 };
}

/**
 * 휠로 가까이(near > 0) · 멀리(near < 0) — 원근을 한 칸에 OFFICE_VIEW_WHEEL_FOV 씩 옮긴 시점. 기울기는 그대로다.
 *
 * drawn(원근) 은 그 원근을 골랐을 때 실제로 그려지는 화각이다(무대가 지금의 기울기 · 화면 크기로 넘긴다). 원근 막대에는 숫자만 바뀌고
 * 화면은 그대로인 구간이 둘 있다: 아래 끝(원근 0 은 2도로 흉내 낸다 — 0 과 2 가 같다)과 위 끝(가파른 기울기나 좁은 화면에서는 어느
 * 값부터 화면이 같다 — domain/officeCamera.ts 의 optics). 휠은 그 구간을 건너뛴다: 보이는 범위의 끝에서 멈추고, 끝 너머의 값에서
 * 반대로 굴리면 보이는 끝에서부터 움직인다. drawn 을 안 주면 막대의 범위 전체가 보이는 것으로 친다.
 * 더 갈 데가 없으면 받은 시점을 그대로 돌려준다(같은 객체).
 */
export function officeViewWheel(angle: OfficeViewAngle, near: number, drawn?: (fov: number) => number): OfficeViewAngle {
  if (!Number.isFinite(near) || near === 0) return angle;
  const { min, max, step } = OFFICE_VIEW_FOV, clamp = (value: number) => Math.min(Math.max(value, min), max);
  const low = drawn ? finite(drawn(min)) : min, high = drawn ? finite(drawn(max)) : max;
  // 보이는 범위의 두 끝을 막대의 눈금으로: floor 아래로는 모두 '원근 없음'과 같은 화면, top 위로는 모두 top 과 같은 화면이다.
  const floor = clamp(Math.floor((low + 1e-6) / step) * step), top = clamp(Math.ceil((high - 1e-6) / step) * step);
  // (보이는 범위가 없으면 — 어느 원근이든 같은 화면이면 — 움직일 것이 없다.)
  if (top <= floor || (near > 0 ? angle.fov >= top : angle.fov <= floor)) return angle;
  const next = Math.min(Math.max(angle.fov, floor), top) + Math.sign(near) * Math.max(1, Math.round(Math.abs(near))) * OFFICE_VIEW_WHEEL_FOV;
  // 아래 끝에 닿으면 '원근 없음'(0)으로 적는다 — 같은 화면인 값들 가운데 막대의 끝이다.
  return officeViewAngle(angle.tilt, next >= top ? top : next <= floor ? min : next);
}

/**
 * '처음으로'(시점 패널의 단추 · 무대의 가운데 단추): 기본 시점과 돌리지 않은 방향으로 되돌릴 때 바꿀 것.
 * 이미 그 값인 쪽은 null 이다(바꿀 것이 없다 — 저장도 하지 않는다).
 */
export function officeViewReset(angle: OfficeViewAngle, turn: OfficeTurn): { angle: OfficeViewAngle | null; turn: OfficeTurn | null } {
  return {
    angle: officeViewSame(angle, OFFICE_VIEW_DEFAULT) ? null : { ...OFFICE_VIEW_DEFAULT },
    turn: turn === OFFICE_TURN_DEFAULT ? null : OFFICE_TURN_DEFAULT,
  };
}

/**
 * 무대 위의 마우스 시점 조작(오른쪽 끌기 · 휠 · 가운데 단추)을 받아도 되는가 — 키의 주인 규칙(domain/officeInput.ts 의 officeKeyOwner)과
 * 같은 생각이다: 사무실 위에 무엇이 열려 있으면(보드 · 내 자리 화면 · 내 책상 패널) 받지 않고, 글자를 치는 칸에 포커스가 있어도 받지
 * 않는다(무대를 한 번 눌러 그 칸을 벗어난 뒤에 받는다). 막대 · 단추처럼 글자를 치지 않는 칸은 막지 않는다 — 시점 막대를 키보드로
 * 맞추다가 바로 마우스로 돌릴 수 있다. 패널과 창 위에서는 애초에 무대에 닿지 않는다(무대의 캔버스에만 붙인다).
 */
export function officeViewMouseFree(open: boolean, focused: Parameters<typeof isOfficeTextEntry>[0]): boolean {
  return !open && !isOfficeTextEntry(focused);
}
