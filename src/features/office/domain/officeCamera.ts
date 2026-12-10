/**
 * 카메라 계산 — 숫자만 다룬다(three 없음). 내려다보는 기울기 50도, 원근 26 이 기본이다(한솔이 맛보기에서 승인).
 *
 * - 도트 굵기: 정수 배만 쓴다(2~6). 화면에 옮길 때는 화면의 실제 점(기기 픽셀)의 정수 배로 맞춘다.
 * - 보는 점: 방이 화면에 다 들어오면 가운데에 고정하고, 넘칠 때만 캐릭터를 따라간다.
 * - 가까운·먼 한계는 무대에 바짝 붙인다 — 낮은 해상도 그림판의 깊이 정밀도를 벽과 보드에 몰아 쓴다.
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

/** 카메라가 볼 바닥의 점. halfHeight 는 화면 세로의 절반이 담는 높이(칸), aspect 는 가로÷세로. */
export function officeCameraFocus(bounds: OfficeBounds, me: { x: number; z: number }, halfHeight: number, aspect: number, tiltDeg = OFFICE_CAMERA_TILT_DEG): { x: number; z: number } {
  const tilt = tiltDeg * Math.PI / 180, halfWidth = halfHeight * aspect;
  // 바닥에서 화면 세로가 덮는 깊이의 절반. 북쪽 벽은 서 있으므로 그 높이만큼 더 북쪽까지 담아야 한다.
  const groundDepth = halfHeight / Math.sin(tilt);
  const zMin = bounds.z0 - OFFICE_WALL_HEIGHT / Math.tan(tilt) - 0.4, zMax = bounds.z1 + 0.6;
  const xMin = bounds.x0 - 0.6, xMax = bounds.x1 + 0.6;
  return {
    x: halfWidth * 2 >= xMax - xMin ? (xMin + xMax) / 2 : clamp(me.x, xMin + halfWidth, xMax - halfWidth),
    z: groundDepth * 2 >= zMax - zMin ? (zMin + zMax) / 2 : clamp(me.z, zMin + groundDepth, zMax - groundDepth),
  };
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
