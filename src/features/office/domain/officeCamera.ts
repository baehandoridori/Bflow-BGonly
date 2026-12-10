/**
 * 카메라 계산 — 숫자만 다룬다(three 없음). 내려다보는 기울기 50도, 원근 26 이 기본이다(한솔이 맛보기에서 승인).
 *
 * - 도트 굵기: 정수 배만 쓴다(2~6). 화면에 옮길 때는 화면의 실제 점(기기 픽셀)의 정수 배로 맞춘다.
 * - 보는 점: 방이 화면에 다 들어오면 가운데에 고정하고, 넘칠 때만 캐릭터를 따라간다.
 * - 가까운·먼 한계는 무대에 바짝 붙인다 — 낮은 해상도 그림판의 깊이 정밀도를 벽과 보드에 몰아 쓴다.
 * - 벽 가림: 가로 벽 뒤의 가려지는 자리에 내 캐릭터가 서면 그 벽이 낮은 턱으로 내려간다(officeWallHides).
 * - 꾸미는 동안의 물러나기: 휠 한 칸에 도트 굵기를 한 단계씩 줄이고, 1배 아래로는 2배·4배로 줄여 그린다(officeZoomView).
 */
import { OFFICE_TEXEL, OFFICE_WALL_HEIGHT } from '../../../shared/officeLayout.ts';

export const OFFICE_CAMERA_TILT_DEG = 50;
export const OFFICE_CAMERA_FOV_DEG = 26;
export const OFFICE_DOT_SCALE_MIN = 2;
export const OFFICE_DOT_SCALE_MAX = 6;
/** 카메라가 보는 점을 따라가는 빠르기(1초에 남은 거리의 몇 배를 좁히는지). */
const FOLLOW_RATE = 7;
/** 보는 점이 목표에 이만큼 가까워지면 딱 붙이고 멈춘다(칸). 도트 하나(1/32칸)보다 훨씬 작다. */
const SETTLE_DISTANCE = 0.002;

/** 칸 지도의 테두리(칸). */
export interface OfficeBounds { x0: number; z0: number; x1: number; z1: number }

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * 도트 굵기(화면 배율을 뺀 크기 기준): 방 전체가 화면에 들어오는 가장 굵은 정수 배. 화면이 작아 2배로도 넘치면 2배로 두고
 * 카메라가 따라간다. width·height 는 CSS 픽셀이다(맛보기와 같은 기준 — 높이 800 에서 2배).
 */
export function officeDotScale(width: number, height: number, bounds: OfficeBounds, texel = OFFICE_TEXEL): number {
  const cellsW = Math.max(1, bounds.x1 - bounds.x0 - 0.2), cellsD = Math.max(1, bounds.z1 - bounds.z0 + 0.2);
  const fit = Math.floor(Math.min(width / (cellsW * texel), height / (cellsD * texel)));
  return clamp(Number.isFinite(fit) ? fit : OFFICE_DOT_SCALE_MIN, OFFICE_DOT_SCALE_MIN, OFFICE_DOT_SCALE_MAX);
}

/**
 * 도트 하나를 화면의 실제 점(기기 픽셀) 몇 개로 그릴지. 늘 정수다 — 화면 배율이 150% 면 2배 도트는 실제 점 3개,
 * 125% 면 3개(2.5 를 올림)로 그려서 도트가 고르게 나온다.
 */
export function officeDeviceDotScale(dotScale: number, devicePixelRatio: number): number {
  const ratio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.max(1, Math.round(dotScale * ratio));
}

/**
 * 낮은 해상도 그림판의 크기와, 그것을 화면에 정수 배로 옮겨 그릴 자리.
 * 화면이 배수로 나누어떨어지지 않으면 그림판을 한 점 더 크게 잡고 가장자리가 화면 밖으로 조금 나가게 둔다(띠가 남지 않게).
 * offsetX·offsetY 는 0 이하이고, 왼쪽 아래 기준의 기기 픽셀이다.
 */
export function officeLowResView(deviceWidth: number, deviceHeight: number, scale: number): { lowW: number; lowH: number; offsetX: number; offsetY: number } {
  const lowW = Math.max(1, Math.ceil(deviceWidth / scale)), lowH = Math.max(1, Math.ceil(deviceHeight / scale));
  // 0 에서 빼서 -0 이 나오지 않게 한다.
  return { lowW, lowH, offsetX: 0 - Math.floor((lowW * scale - deviceWidth) / 2), offsetY: 0 - Math.floor((lowH * scale - deviceHeight) / 2) };
}

/** 화면에 담아야 하는 바닥의 범위와, 지금 화면이 바닥에서 덮는 절반 폭·절반 깊이. */
function officeViewSpan(bounds: OfficeBounds, halfHeight: number, aspect: number, tiltDeg: number) {
  const tilt = tiltDeg * Math.PI / 180;
  return {
    halfWidth: halfHeight * aspect,
    // 바닥에서 화면 세로가 덮는 깊이의 절반. 북쪽 벽은 서 있으므로 그 높이만큼 더 북쪽까지 담아야 한다.
    groundDepth: halfHeight / Math.sin(tilt),
    xMin: bounds.x0 - 0.6, xMax: bounds.x1 + 0.6,
    zMin: bounds.z0 - OFFICE_WALL_HEIGHT / Math.tan(tilt) - 0.4, zMax: bounds.z1 + 0.6,
  };
}

/** 카메라가 볼 바닥의 점. halfHeight 는 화면 세로의 절반이 담는 높이(칸), aspect 는 가로÷세로. */
export function officeCameraFocus(bounds: OfficeBounds, me: { x: number; z: number }, halfHeight: number, aspect: number, tiltDeg = OFFICE_CAMERA_TILT_DEG): { x: number; z: number } {
  const { halfWidth, groundDepth, xMin, xMax, zMin, zMax } = officeViewSpan(bounds, halfHeight, aspect, tiltDeg);
  return {
    x: halfWidth * 2 >= xMax - xMin ? (xMin + xMax) / 2 : clamp(me.x, xMin + halfWidth, xMax - halfWidth),
    z: groundDepth * 2 >= zMax - zMin ? (zMin + zMax) / 2 : clamp(me.z, zMin + groundDepth, zMax - groundDepth),
  };
}

/** 사무실이 지금 화면에 통째로 들어오는지. 들어오면 더 물러날 것이 없다. */
export function officeViewFits(bounds: OfficeBounds, halfHeight: number, aspect: number, tiltDeg = OFFICE_CAMERA_TILT_DEG): boolean {
  const { halfWidth, groundDepth, xMin, xMax, zMin, zMax } = officeViewSpan(bounds, halfHeight, aspect, tiltDeg);
  return halfWidth * 2 >= xMax - xMin && groundDepth * 2 >= zMax - zMin;
}

/** 테두리를 사방으로 margin 칸 넓힌다(바닥을 까는 동안 사무실 바깥의 빈 땅까지 보이게). */
export function officeExpandBounds(bounds: OfficeBounds, margin: number): OfficeBounds {
  return { x0: bounds.x0 - margin, z0: bounds.z0 - margin, x1: bounds.x1 + margin, z1: bounds.z1 + margin };
}

/** 1배 도트에서 더 물러날 때의 가장 큰 축소 배수. */
export const OFFICE_ZOOM_MINIFY_MAX = 4;

/** 물러날 수 있는 가장 먼 단계. */
export function officeZoomMaxStep(deviceScale: number): number {
  return Math.max(0, Math.floor(deviceScale) - 1) + Math.log2(OFFICE_ZOOM_MINIFY_MAX);
}

/**
 * 꾸미는 동안 휠로 물러난 단계(0 = 물러나지 않음)에서의 도트 굵기와 축소 배수.
 * 먼저 도트 굵기를 한 단계씩 줄이고(정수 배 그대로), 1배가 된 뒤로는 같은 그림판에 2배·4배 넓은 범위를 줄여 그린다
 * (전체를 훑어보는 용도라 도트가 고르지 않아도 된다. 그림판을 키우지 않아 그래픽 메모리를 더 쓰지 않는다).
 */
export function officeZoomView(deviceScale: number, step: number): { scale: number; minify: number } {
  const base = Math.max(1, Math.floor(deviceScale)), s = clamp(Math.floor(Number.isFinite(step) ? step : 0), 0, officeZoomMaxStep(base));
  const extra = s - (base - 1);
  return { scale: Math.max(1, base - s), minify: extra > 0 ? 2 ** extra : 1 };
}

/** 가로 벽이 낮은 턱으로 내려가고 다시 올라오는 데 걸리는 시간(초). 앱의 '보통' 빠르기(180ms)와 같다. */
export const OFFICE_WALL_DROP_SECONDS = 0.18;
/**
 * 가로 벽 뒤(북쪽)로 이 거리 안에 선 사람은 벽에 가려진다(칸): 벽 높이 ÷ tan(기울기) ≈ 2.5.
 * 설계의 제안은 1.5칸이었는데, 그러면 1.5~2.5칸에서 다리가 벽에 가려진 채로 남아 가려지는 끝까지 넓혔다.
 */
export const OFFICE_WALL_HIDE_REACH = OFFICE_WALL_HEIGHT / Math.tan(OFFICE_CAMERA_TILT_DEG * Math.PI / 180);
/** 벽 구간의 양 끝에서 옆으로 이만큼 벗어나 있어도 가려진 것으로 본다(칸 — 몸의 폭과 원근 때문에). */
export const OFFICE_WALL_HIDE_SIDE = 0.6;

/**
 * 벽 가림을 정하는 자리: 이 가로 벽(z = line 선 위, x 는 from~to)이 내 캐릭터를 가리는지.
 * 가리면 그 벽을 낮은 턱으로 내린다(render/OfficeScene.ts 의 stepWalls).
 */
export function officeWallHides(wall: { line: number; from: number; to: number }, me: { x: number; z: number }): boolean {
  const behind = wall.line - me.z;
  return behind > 0 && behind <= OFFICE_WALL_HIDE_REACH && me.x >= wall.from - OFFICE_WALL_HIDE_SIDE && me.x <= wall.to + OFFICE_WALL_HIDE_SIDE;
}

/** 보는 점을 목표 쪽으로 옮긴다. instant(움직임 '최소')이면 바로 붙는다. settled 면 더 움직일 것이 없다. */
export function easeOfficeFocus(current: { x: number; z: number }, target: { x: number; z: number }, dt: number, instant: boolean): { x: number; z: number; settled: boolean } {
  const e = instant ? 1 : Math.min(1, Math.max(0, dt) * FOLLOW_RATE);
  const x = current.x + (target.x - current.x) * e, z = current.z + (target.z - current.z) * e;
  if (Math.abs(target.x - x) < SETTLE_DISTANCE && Math.abs(target.z - z) < SETTLE_DISTANCE) return { x: target.x, z: target.z, settled: true };
  return { x, z, settled: false };
}

export interface OfficeCameraPose {
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  /** 세로 화각(도). */
  fov: number;
  near: number;
  far: number;
  /** 세워 둔 도트 그림의 가려짐을 '발밑에 똑바로 선 판'으로 계산할 때 쓰는 늘림 값. */
  stretch: number;
}

/** 보는 점에서 카메라의 자리·화각·가까운 한계·먼 한계를 정한다. 원근 0 은 아주 좁은 화각(2도)으로 흉내 낸다. */
export function officeCameraPose(focus: { x: number; z: number }, halfHeight: number, bounds: OfficeBounds, tiltDeg = OFFICE_CAMERA_TILT_DEG, fovDeg = OFFICE_CAMERA_FOV_DEG): OfficeCameraPose {
  const tilt = tiltDeg * Math.PI / 180, fov = Math.max(fovDeg, 2);
  const sin = Math.sin(tilt), cos = Math.cos(tilt);
  const distance = halfHeight / Math.tan(fov * Math.PI / 360);
  // 무대(바닥 아래 받침 ~ 벽 위 여유)에서 카메라에 가장 가까운 점과 가장 먼 점. 카메라는 x 축으로 기울지 않아 x 는 깊이와 무관하다.
  const nearest = (OFFICE_WALL_HEIGHT + 2) * sin + (bounds.z1 + 1 - focus.z) * cos;
  const farthest = -1.5 * sin + (bounds.z0 - 1 - focus.z) * cos;
  return {
    position: { x: focus.x, y: sin * distance, z: focus.z + cos * distance },
    target: { x: focus.x, y: 0, z: focus.z },
    fov,
    near: Math.max(0.5, distance - nearest - 0.5),
    far: distance - farthest + 0.5,
    stretch: Math.min(3, 1 / Math.max(0.01, cos)),
  };
}
