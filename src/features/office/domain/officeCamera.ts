/**
 * 카메라 계산 — 숫자만 다룬다(three 없음). 내려다보는 기울기 50도, 원근 26 이 기본이다(한솔이 맛보기에서 승인).
 *
 * - 시점: 기울기와 원근은 보는 사람이 고른다(OfficeViewAngle — 미리 정한 셋과 막대). 방의 것이 아니라 보는 사람의 것이라
 *   배치 파일이 아니라 이 PC 의 설정에 적는다. 아래의 계산은 모두 그 두 값을 받는다.
 * - 도트 굵기: 정수 배만 쓴다(2~6). 화면에 옮길 때는 화면의 실제 점(기기 픽셀)의 정수 배로 맞춘다. 시점과 무관하게 정한다
 *   (막대를 끄는 동안 그림판의 크기가 바뀌지 않게).
 * - 보는 점: 방이 화면에 다 들어오면 가운데에 고정하고, 넘칠 때만 캐릭터를 따라간다. 원근이 있으면 가까운(남쪽) 바닥은 크게,
 *   먼(북쪽) 바닥은 작게 보이므로 화면이 바닥에서 덮는 범위를 원근까지 넣어 계산한다(officeScreenPoint 가 그 식이다).
 *   꾸미다가 옆 패널을 넓혀 무대가 좁아졌을 때는, 보이던 '고른 가구'가 화면에 남는 만큼만 그 점을 비킨다(officeFocusShowing).
 * - 가까운·먼 한계는 무대에 바짝 붙인다 — 낮은 해상도 그림판의 깊이 정밀도를 벽과 보드에 몰아 쓴다.
 * - 벽 가림: 가로 벽 뒤의 가려지는 자리에 내 캐릭터가 서면 그 벽이 낮은 턱으로 내려간다(officeWallHides). 어디까지 가려지는지는
 *   카메라가 있는 자리에서 내 발까지 그은 선으로 정한다 — 기울기가 낮을수록, 원근이 셀수록 벽은 더 먼 데까지 가린다.
 * - 꾸미는 동안의 물러나기: 휠 한 칸에 도트 굵기를 한 단계씩 줄이고, 1배 아래로는 2배·4배로 줄여 그린다(officeZoomView).
 * - 거리: 걷는 동안의 휠은 보는 사람의 거리를 바꾼다 — 같은 단계로 멀어지고, 도트를 한 단계씩 굵게 해 가까워진다(officeNearView).
 * - 보는 방향: 90도씩 네 방향으로 돌려 본다(domain/officeTurn.ts). 아래의 계산은 '카메라가 남쪽에서 북쪽을 본다'로 적혀 있고,
 *   돌린 방향에서는 세계를 그만큼 돌려 놓은 좌표를 넣어 같은 식을 쓴다 — 보는 점(officeCameraFocus)·다 들어오는지(officeViewFits)·
 *   카메라의 자리(officeCameraPose)는 방향을 받아 스스로 옮기고, 벽 가림(officeWallHides)은 부르는 쪽이 돌린 값을 넘긴다.
 */
import { OFFICE_TEXEL, OFFICE_WALL_HEIGHT } from '../../../shared/officeLayout.ts';
import { officeTurn, officeTurnBounds, officeTurnPoint, officeTurnPointBack } from './officeTurn.ts';
import type { OfficeTurn } from './officeTurn.ts';
import { OFFICE_WALL_THICKNESS } from './officeWalls.ts';

export const OFFICE_CAMERA_TILT_DEG = 50;
export const OFFICE_CAMERA_FOV_DEG = 26;
export const OFFICE_DOT_SCALE_MIN = 2;
export const OFFICE_DOT_SCALE_MAX = 6;
/** 카메라가 보는 점을 따라가는 빠르기(1초에 남은 거리의 몇 배를 좁히는지). 시점이 옮겨 가는 빠르기도 같다. */
const FOLLOW_RATE = 7;
/** 보는 점이 목표에 이만큼 가까워지면 딱 붙이고 멈춘다(칸). 도트 하나(1/32칸)보다 훨씬 작다. */
const SETTLE_DISTANCE = 0.002;
/** 원근 0 은 아주 좁은 화각(도)으로 흉내 낸다 — 멀리서 당겨 보는 것. */
const FOV_FLOOR_DEG = 2;
/** 사무실의 동서 끝에서 이만큼 더 담는다(칸 — 바깥벽의 두께와 조금의 여유). */
const SIDE_MARGIN = 0.6;
/** 서 있는 사람의 키와 몸의 반 폭(칸). 사무실의 끝에 선 사람이 머리까지 화면에 담기는지 볼 때 쓴다. */
const BODY_HEIGHT = 1.3;
const BODY_SIDE = 0.3;
/**
 * 사람 그림은 화면을 향해 서 있어서, 기울기가 어떻든 발에서 화면의 위쪽으로 같은 키(1.5칸)다. 그 위에 말풍선(0.4칸)까지가 PERSON_TOP.
 * PERSON_INSET 은 북쪽 벽에 붙어 선 사람의 발이 화면에 담는 북쪽 끝(벽 바깥 0.4칸)에서 남쪽으로 떨어진 거리(몸의 반 깊이를 더해 0.65칸).
 */
const PERSON_TOP = 1.9;
const PERSON_INSET = 0.65;
/** 카메라는 바닥에서 적어도 이만큼 위에 있다(칸): 벽 높이의 두 배. 그래야 벽 꼭대기도 바닥의 두 배보다 크게 보이지 않는다. */
const CAMERA_HEIGHT_MIN = OFFICE_WALL_HEIGHT * 2;

/** 칸 지도의 테두리(칸). */
export interface OfficeBounds { x0: number; z0: number; x1: number; z1: number }

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

// ─── 시점(보는 사람이 고르는 기울기와 원근) ───

/** 시점: 위에서 내려다보는 기울기(도. 클수록 정수리가 보인다)와 원근(0 = 없음. 클수록 가까운 것이 크다). */
export interface OfficeViewAngle { tilt: number; fov: number }

export const OFFICE_VIEW_TILT = { min: 30, max: 80, step: 1 } as const;
export const OFFICE_VIEW_FOV = { min: 0, max: 60, step: 2 } as const;
/** 고르지 않았을 때의 시점(맛보기에서 승인한 모습). */
export const OFFICE_VIEW_DEFAULT: Readonly<OfficeViewAngle> = { tilt: OFFICE_CAMERA_TILT_DEG, fov: OFFICE_CAMERA_FOV_DEG };

export type OfficeViewPresetId = 'flat' | 'dp' | 'deep';
/** 미리 정한 시점 셋(맛보기의 '시점' 탭 그대로). */
export const OFFICE_VIEW_PRESETS: ReadonlyArray<Readonly<{ id: OfficeViewPresetId; name: string } & OfficeViewAngle>> = [
  { id: 'flat', name: '납작 탑뷰', tilt: 62, fov: 0 },
  { id: 'dp', name: 'DP식 2.5D', tilt: OFFICE_CAMERA_TILT_DEG, fov: OFFICE_CAMERA_FOV_DEG },
  { id: 'deep', name: '깊은 원근', tilt: 40, fov: 46 },
];

const snap = (value: number, range: { min: number; max: number; step: number }) =>
  clamp(range.min + Math.round((value - range.min) / range.step) * range.step, range.min, range.max);

/** 기울기와 원근을 고를 수 있는 값으로 맞춘다: 범위 밖은 끝값으로 자르고, 막대의 눈금에 붙인다. 수가 아니면 그 값만 기본으로. */
export function officeViewAngle(tilt: number, fov: number): OfficeViewAngle {
  return {
    tilt: Number.isFinite(tilt) ? snap(tilt, OFFICE_VIEW_TILT) : OFFICE_VIEW_DEFAULT.tilt,
    fov: Number.isFinite(fov) ? snap(fov, OFFICE_VIEW_FOV) : OFFICE_VIEW_DEFAULT.fov,
  };
}

/** 저장해 둔 시점을 읽는다. 모양이 틀렸으면(없음 · 수가 아님 · 한쪽만 있음) 기본 시점. 범위 밖의 수는 끝값으로 자른다. */
export function parseOfficeViewAngle(value: unknown): OfficeViewAngle {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { ...OFFICE_VIEW_DEFAULT };
  const { tilt, fov } = value as { tilt?: unknown; fov?: unknown };
  if (typeof tilt !== 'number' || typeof fov !== 'number' || !Number.isFinite(tilt) || !Number.isFinite(fov)) return { ...OFFICE_VIEW_DEFAULT };
  return officeViewAngle(tilt, fov);
}

export function officeViewSame(a: OfficeViewAngle, b: OfficeViewAngle): boolean {
  return a.tilt === b.tilt && a.fov === b.fov;
}

/** 이 시점이 미리 정한 셋 가운데 하나면 그 이름표. 막대로 따로 맞춘 값이면 null. */
export function officeViewPresetOf(view: OfficeViewAngle): OfficeViewPresetId | null {
  return OFFICE_VIEW_PRESETS.find((preset) => officeViewSame(preset, view))?.id ?? null;
}

/** 시점이 목표에 이만큼 가까워지면 딱 붙이고 멈춘다(도). */
const VIEW_SETTLE_DEG = 0.05;

/**
 * 지금 그리는 시점을 고른 시점 쪽으로 옮긴다(미리 정한 시점을 눌렀을 때 부드럽게). instant(막대를 끄는 중, 움직임 '최소')이면
 * 바로 붙는다. 원근은 흉내의 바닥(2도) 아래로는 화면이 같으므로 그 위에서만 옮긴다 — 보이지 않는 구간을 그리며 기다리지 않게.
 */
export function easeOfficeViewAngle(current: OfficeViewAngle, target: OfficeViewAngle, dt: number, instant: boolean): OfficeViewAngle & { settled: boolean } {
  const e = instant ? 1 : Math.min(1, Math.max(0, dt) * FOLLOW_RATE);
  const from = Math.max(current.fov, FOV_FLOOR_DEG), to = Math.max(target.fov, FOV_FLOOR_DEG);
  const tilt = current.tilt + (target.tilt - current.tilt) * e, fov = from + (to - from) * e;
  if (Math.abs(target.tilt - tilt) < VIEW_SETTLE_DEG && Math.abs(to - fov) < VIEW_SETTLE_DEG) return { tilt: target.tilt, fov: target.fov, settled: true };
  return { tilt, fov, settled: false };
}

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

/**
 * 기울기와 원근에서 계산에 쓰는 값: 기울기의 sin·cos, 화각 절반의 tan(persp — 원근이 얼마나 센지. 0 에 가까우면 원근이 없다),
 * 그리고 실제로 쓰는 화각(도).
 *
 * 원근이 셀수록 카메라는 가까이 온다(보는 점까지의 거리 = halfHeight ÷ persp). 화면이 담는 범위가 좁은데(작은 창, 굵은 도트)
 * 원근까지 세면 카메라가 벽 높이까지 내려와 가까운 벽이 잘리고 그 속이 보인다. 그래서 카메라가 바닥에서 CAMERA_HEIGHT_MIN 보다
 * 낮아지지 않는 데까지만 원근을 준다 — 그 너머로는 원근 막대를 올려도 화면이 같다.
 *
 * 위에서 내려다볼수록도 원근을 덜 준다: 기울기에 화각의 절반을 더한 것이 90도를 넘으면 화면 아래쪽에 카메라의 발밑보다 남쪽 바닥이
 * 들어온다. 그 바닥은 북쪽에서 돌아보는 셈이라 거기 선 벽이 보는 사람 쪽(화면 아래)으로 누워 그 앞에 선 사람을 덮고(그 벽은
 * 내려가지도 않는다 — officeWallHides 는 카메라가 남쪽에 있다고 본다), 화면 위쪽으로 세워 그리는 사람·화분과도 앞뒤가 어긋난다.
 * 그래서 화면의 맨 아래 줄이 카메라의 바로 밑을 넘지 않는 데까지만 준다(tan(화각 ÷ 2) ≤ cos ÷ sin): 기울기 60 까지는 원근 막대의
 * 끝(60)까지 그대로이고, 70 에서 40, 80 에서 20 까지다.
 */
function optics(tiltDeg: number, fovDeg: number, halfHeight: number): { sin: number; cos: number; persp: number; fov: number } {
  const tilt = tiltDeg * Math.PI / 180, sin = Math.sin(tilt), cos = Math.cos(tilt);
  const asked = Math.max(fovDeg, FOV_FLOOR_DEG), wide = Math.tan(asked * Math.PI / 360);
  const height = halfHeight * sin / CAMERA_HEIGHT_MIN, floor = Math.tan(FOV_FLOOR_DEG * Math.PI / 360);
  // 발밑 한계는 흉내의 바닥(2도)보다 좁아지지 않는다(똑바로 위에서 보는 값이 들어와도 카메라가 끝없이 멀어지지 않게).
  const under = sin > 1e-9 ? Math.max(cos / sin, floor) : Infinity;
  const limit = height > 0 ? Math.min(height, under) : under;
  return wide <= limit ? { sin, cos, persp: wide, fov: asked } : { sin, cos, persp: limit, fov: Math.atan(limit) * 360 / Math.PI };
}

/**
 * 보는 점에서 동쪽으로 dx · 남쪽으로 dz · 높이 y 만큼 떨어진 점이 화면의 어디에 보이는지. u·v 는 화면 가운데가 0, 오른쪽 끝과
 * 위 끝이 +1 이다(둘 다 -1~1 이면 화면 안). 카메라 뒤의 점은 null. 무대의 카메라(officeCameraPose)와 같은 식이다 —
 * tests/officeViewAngle.test.ts 가 three 의 카메라와 견준다.
 */
export function officeScreenPoint(point: { dx: number; y: number; dz: number }, halfHeight: number, aspect: number, tiltDeg = OFFICE_CAMERA_TILT_DEG, fovDeg = OFFICE_CAMERA_FOV_DEG): { u: number; v: number } | null {
  const { sin, cos, persp } = optics(tiltDeg, fovDeg, halfHeight);
  // 그 점의 깊이에서 화면 세로의 절반이 담는 높이(칸). 보는 점에서는 halfHeight 이고, 카메라에 가까울수록 작다.
  const reach = halfHeight - (point.y * sin + point.dz * cos) * persp;
  if (!(reach > 0)) return null;
  return { u: point.dx / (reach * aspect), v: (point.y * cos - point.dz * sin) / reach };
}

/** officeScreenPoint 의 거꾸로: 화면의 (u, v) 가 가리키는 바닥의 점(보는 점에서 동쪽 dx · 남쪽 dz). 바닥을 가리키지 않으면(지평선 위) null. */
export function officeFloorPoint(screen: { u: number; v: number }, halfHeight: number, aspect: number, tiltDeg = OFFICE_CAMERA_TILT_DEG, fovDeg = OFFICE_CAMERA_FOV_DEG): { dx: number; dz: number } | null {
  const { sin, cos, persp } = optics(tiltDeg, fovDeg, halfHeight);
  const slope = sin - screen.v * persp * cos;
  if (!(slope > 1e-9)) return null;
  const dz = -screen.v * halfHeight / slope;
  return { dx: screen.u * (halfHeight - dz * cos * persp) * aspect, dz };
}

/**
 * 화면에 담아야 하는 범위와, 보는 점이 설 수 있는 남북의 두 끝.
 * - 남쪽 끝(southStop): 보는 점이 여기 있으면 사무실의 남쪽 가장자리가 화면 아래 끝에 걸린다. 더 남쪽으로 갈 까닭이 없다.
 * - 북쪽 끝(northStop): 보는 점이 여기 있으면 서 있는 북쪽 벽의 윗선(위에서 내려다보는 시점에서는 그 벽에 붙어 선 사람의 머리)이
 *   화면 위 끝에 걸린다. 더 북쪽으로 갈 까닭이 없다.
 * 두 끝이 엇갈리지 않으면(southStop ≤ northStop) 남북이 화면에 다 들어온다.
 */
function officeViewSpan(bounds: OfficeBounds, halfHeight: number, aspect: number, tiltDeg: number, fovDeg: number) {
  const { sin, cos, persp } = optics(tiltDeg, fovDeg, halfHeight), wall = OFFICE_WALL_HEIGHT;
  const zNorth = bounds.z0 - 0.4, zSouth = bounds.z1 + 0.6;
  // 화면 아래 끝이 닿는 바닥은 보는 점에서 남쪽으로 이만큼. 원근이 있으면 가까운 쪽은 덜 담긴다.
  const southReach = halfHeight / (sin + persp * cos);
  // 북쪽 벽의 윗선이 화면 위 끝에 걸릴 때 그 벽은 보는 점에서 북쪽으로 이만큼. 화면 위 끝이 지평선에 닿는 시점(기울기 = 화각의 절반)
  // 에서는 끝없이 멀어도 담기므로 아주 큰 값으로 둔다.
  // 위에서 내려다볼수록 벽은 화면에서 낮아지는데, 사람은 화면을 향해 선 그림이라 키가 그대로다. 그래서 북쪽 벽에 붙어 선 사람의
  // 머리(와 말풍선)가 벽의 윗선보다 위로 올라온다 — 그때는 그 머리가 화면 위 끝에 걸리는 데가 북쪽 끝이다.
  const slope = Math.max(sin - persp * cos, 1e-4);
  const northReach = Math.min((halfHeight - wall * (cos + persp * sin)) / slope, PERSON_INSET + (halfHeight - PERSON_TOP) / slope);
  const southStop = zSouth - southReach, northStop = zNorth + northReach;
  /**
   * 보는 점이 z 에 있을 때, 사무실의 동서 끝이 화면 가운데에서 이만큼(칸)까지 떨어져 있어도 화면에 담긴다. 화면에 보이는 가장
   * 남쪽 바닥 줄(원근 때문에 가장 크게 보이는 줄)에서 잰다: 바닥은 끝에서 SIDE_MARGIN 만큼 더, 그 끝에 선 사람은 머리 높이까지
   * (높은 것은 카메라에 가까워 더 크게 보인다) 몸의 반 폭만큼 더 담겨야 한다. 둘 가운데 더 빠듯한 쪽이다.
   */
  const halfWidthAt = (z: number) => {
    const floorReach = halfHeight - Math.min(zSouth - z, southReach) * cos * persp;
    return Math.min(floorReach * aspect - SIDE_MARGIN, (floorReach - BODY_HEIGHT * sin * persp) * aspect - BODY_SIDE);
  };
  let restZ = (southStop + northStop) / 2;
  if (southStop <= northStop) {
    // 다 들어올 때 설 자리: 화면에서 북쪽 벽의 윗선(또는 그 벽에 붙어 선 사람의 머리 — 더 높은 쪽) 위로 남는 여백과 남쪽
    // 가장자리 아래로 남는 여백이 같은 곳. 원근 때문에 두 끝의 한가운데가 아니다(먼 쪽이 작게 보인다). 남쪽으로 갈수록 값이
    // 커지는 식이라 반씩 좁혀 찾는다.
    const offCentre = (z: number) => {
      const north = z - zNorth, south = zSouth - z, person = north - PERSON_INSET;
      const wallTop = (wall * cos + north * sin) / Math.max(1e-9, halfHeight - (wall * sin - north * cos) * persp);
      const personTop = (PERSON_TOP + person * sin) / Math.max(1e-9, halfHeight + person * cos * persp);
      const bottom = south * sin / Math.max(1e-9, halfHeight - south * cos * persp);
      return Math.max(wallTop, personTop) - bottom;
    };
    let lo = southStop, hi = northStop;
    for (let i = 0; i < 48; i++) { const mid = (lo + hi) / 2; if (offCentre(mid) < 0) lo = mid; else hi = mid; }
    restZ = (lo + hi) / 2;
  }
  return { southStop, northStop, restZ, halfWidthAt };
}

/** 보는 점의 동서 자리: 동서가 다 담기면 가운데, 넘치면 캐릭터를 따라가되 사무실의 끝이 화면 끝에 걸리는 데서 멈춘다. */
function focusX(bounds: OfficeBounds, meX: number, halfWidth: number): number {
  return halfWidth * 2 >= bounds.x1 - bounds.x0 ? (bounds.x0 + bounds.x1) / 2 : clamp(meX, bounds.x0 + halfWidth, bounds.x1 - halfWidth);
}

/**
 * 카메라가 볼 바닥의 점. halfHeight 는 보는 점의 깊이에서 화면 세로의 절반이 담는 높이(칸), aspect 는 가로÷세로.
 * 남북이 다 들어오면 화면 가운데에 오게 고정하고, 넘치면 캐릭터를 따라가되 사무실의 끝에서 멈춘다. 동서도 같다 — 화면 맨 아래에
 * 보이는 바닥 줄(원근 때문에 가장 넓게 보이는 줄)이 화면에 다 들어오는지로 정한다.
 */
export function officeCameraFocus(bounds: OfficeBounds, me: { x: number; z: number }, halfHeight: number, aspect: number, tiltDeg = OFFICE_CAMERA_TILT_DEG, fovDeg = OFFICE_CAMERA_FOV_DEG, turn: OfficeTurn = 0): { x: number; z: number } {
  if (turn !== 0) {
    // 돌린 방향: 화면에서 본 틀(화면 위 = -z)로 옮겨 같은 식으로 정하고, 세계로 되돌린다.
    const seen = officeCameraFocus(officeTurnBounds(turn, bounds), officeTurnPoint(turn, me.x, me.z), halfHeight, aspect, tiltDeg, fovDeg);
    return officeTurnPointBack(turn, seen.x, seen.z);
  }
  const { southStop, northStop, restZ, halfWidthAt } = officeViewSpan(bounds, halfHeight, aspect, tiltDeg, fovDeg);
  const z = southStop <= northStop ? restZ : clamp(me.z, northStop, southStop);
  return { x: focusX(bounds, me.x, halfWidthAt(z)), z };
}

/**
 * value 를 두 끝(a · b) 사이로 들인다. 벌써 안이면 그대로다. 들일 때는 들어온 만큼(많아야 SIDE_MARGIN) 더 안으로 들여 끝에 딱 붙지 않게
 * 한다 — 벗어난 만큼에 이어져 커지는 값이라, 창의 폭을 끄는 동안 화면이 튀지 않고 폭을 되돌리면 처음 자리로 돌아온다.
 */
function bringWithin(value: number, a: number, b: number): number {
  const lo = Math.min(a, b), hi = Math.max(a, b);
  if (value < lo) return Math.min(hi, lo + Math.min(SIDE_MARGIN, lo - value));
  return value > hi ? Math.max(lo, hi - Math.min(SIDE_MARGIN, value - hi)) : value;
}

/**
 * 보는 점을, 바닥의 네모(box — 고른 가구의 자리)가 화면에 다 들어오는 만큼만 옮긴다. 벌써 다 들어와 있으면 그대로 돌려준다.
 * 옆 패널이 넓어져 무대가 좁아졌을 때 고른 것이 패널 밑으로 사라지지 않게 하는 데 쓴다(render/OfficeStage.ts 의 kept).
 * 화면보다 큰 네모는 다 담을 수 없다: 그때는 화면이 그 네모로 채워지는 데까지만 옮긴다.
 */
export function officeFocusShowing(focus: { x: number; z: number }, box: OfficeBounds, halfHeight: number, aspect: number, tiltDeg = OFFICE_CAMERA_TILT_DEG, fovDeg = OFFICE_CAMERA_FOV_DEG, turn: OfficeTurn = 0): { x: number; z: number } {
  if (turn !== 0) {
    const seen = officeFocusShowing(officeTurnPoint(turn, focus.x, focus.z), officeTurnBounds(turn, box), halfHeight, aspect, tiltDeg, fovDeg);
    return officeTurnPointBack(turn, seen.x, seen.z);
  }
  const { sin, cos, persp } = optics(tiltDeg, fovDeg, halfHeight);
  // 남북: 네모의 남쪽 끝이 화면 아래 끝에, 북쪽 끝이 화면 위 끝에 걸리는 두 자리 사이.
  const southReach = halfHeight / (sin + persp * cos), northReach = halfHeight / Math.max(sin - persp * cos, 1e-4);
  const z = bringWithin(focus.z, box.z1 - southReach, box.z0 + northReach);
  // 동서: 원근 때문에 화면이 가장 좁게 담는 줄(네모의 보이는 남쪽 끝)에서 잰다.
  const halfWidth = (halfHeight - Math.min(box.z1 - z, southReach) * cos * persp) * aspect;
  return { x: bringWithin(focus.x, box.x1 - halfWidth, box.x0 + halfWidth), z };
}

/** 사무실이 지금 화면에 통째로 들어오는지. 들어오면 더 물러날 것이 없다. */
export function officeViewFits(bounds: OfficeBounds, halfHeight: number, aspect: number, tiltDeg = OFFICE_CAMERA_TILT_DEG, fovDeg = OFFICE_CAMERA_FOV_DEG, turn: OfficeTurn = 0): boolean {
  if (turn !== 0) return officeViewFits(officeTurnBounds(turn, bounds), halfHeight, aspect, tiltDeg, fovDeg);
  const { southStop, northStop, restZ, halfWidthAt } = officeViewSpan(bounds, halfHeight, aspect, tiltDeg, fovDeg);
  return southStop <= northStop && halfWidthAt(restZ) * 2 >= bounds.x1 - bounds.x0;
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

// ─── 거리(보는 사람이 고른다 — 걷는 동안의 휠, 시점 패널의 '거리') ───

/**
 * 거리(near): 기본 거리에서 몇 단계 가까이(+) · 멀리(-) 갔는지의 정수. 0 이면 예전 그대로다(화면에 맞춰 자동으로 고른 도트 굵기).
 * 한 단계 가까이 가면 도트 하나가 화면의 실제 점 하나만큼 굵어지고, 멀리 가면 officeZoomView 와 같은 단계로 가늘어진다 — 1배까지는 도트가
 * 정수 배라 고르고, 그보다 멀면 2배 · 4배로 줄여 그린다(도트가 고르지 않다 — 꾸미는 동안의 물러나기와 같다).
 * 원근(fov)과는 다른 것이다: 원근은 가까운 것과 먼 것의 크기 차이라 내 캐릭터의 크기는 그대로이고, 거리는 모든 것이 함께 커지고 작아진다.
 * 기울기 · 원근처럼 보는 사람의 것이라 이 PC 의 설정에 적는다(officeViewPrefs.ts).
 *
 * 아래는 저장해 두는 거리의 한도다(이 밖의 값은 잘못 적힌 것이다). 실제로 갈 수 있는 끝은 화면마다 다르다(officeNearRange).
 */
export const OFFICE_NEAR_LIMIT = 24;

/** 저장해 둔 거리를 읽는다. 한도 안의 정수가 아니면(없음 · 글자 · 소수 · 너무 큰 수) 기본 거리. */
export function parseOfficeNear(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value !== 0 && Math.abs(value) <= OFFICE_NEAR_LIMIT ? value : 0;
}

/** 이 화면에서 갈 수 있는 거리의 두 끝. base 는 기본 거리의 도트 굵기, thickest 는 가장 굵은 도트(둘 다 화면의 실제 점 수). */
export function officeNearRange(base: number, thickest: number): { min: number; max: number } {
  return { min: 0 - officeZoomMaxStep(base), max: Math.max(0, Math.floor(thickest) - Math.max(1, Math.floor(base))) };
}

/** 위에서 길을 내려다볼 때 구도와 원경에 같은 가중치를 쓴다. */
export function terraceOverhead(tilt: number): number {
  const t = clamp((tilt - 55) / 23, 0, 1);
  return t * t * (3 - 2 * t);
}

/** 기본 거리에서는 이동을 우선한다. 화면이 넓어질수록 뒷면의 옥상 대신 도시를 담는다.
 * 거리 한 단계가 두 배일 수 있어 배율의 로그를 쓰고, 회전 중에는 실제 각도를 쓴다.
 * feetV 는 이동 중인 인물 발의 화면 높이(중앙 0, 맨 아래 -1). 이름표와 조작 영역을 위해 여백을 둔다. */
export function officeTerraceLift(far: number, yaw: number, tilt: number, feetV: number, street = false): number {
  if (!Number.isFinite(far) || far <= 0 || !Number.isFinite(feetV)) return 0;
  const t = clamp(Math.log2(far) / 2.4, 0, 1);
  const rear = (1 - Math.cos(yaw * Math.PI / 2)) / 2;
  const lookingOut = clamp((55 - tilt) / 25, 0, 1);
  const shift = t * t * (3 - 2 * t) * (0.227 + 0.073 * rear + 0.021 * lookingOut);
  // 맞은편 상가를 볼 때 아래쪽 지붕 대신 길과 상층부가 보이게 한다.
  // 시점을 돌리거나 캐릭터에 다가가면 완만하게 줄이고 발밑 16%는 남긴다.
  const facade = street ? .174 * rear ** 3 * Math.min(1,far) : 0;
  const lift = Math.max(0, Math.min(Math.max(shift, Math.min(facade, .34 + feetV*.5)), .40 + feetV * .5));
  return street ? lift * (1 - terraceOverhead(tilt)) : lift;
}

/** 이 거리에서의 도트 굵기와 축소 배수. 0 이면 officeZoomView(base, 0) 과 같다. */
export function officeNearView(base: number, near: number): { scale: number; minify: number } {
  return near > 0 ? { scale: Math.max(1, Math.floor(base)) + Math.floor(near), minify: 1 } : officeZoomView(base, 0 - near);
}

/**
 * 한 단계 가까이(step > 0) · 멀리(step < 0) 간 거리. 끝에 닿으면 멈추고, 사무실이 이미 화면에 다 보이면(fits) 더 멀어지지 않는다.
 * 저장해 둔 거리가 지금 화면에서 갈 수 있는 끝을 넘으면(작은 창 · 다른 모니터) 보이는 끝에서부터 센다.
 */
export function officeNearStep(near: number, step: number, range: { min: number; max: number }, fits: boolean): number {
  const at = clamp(near, range.min, range.max);
  return step < 0 && fits ? at : clamp(at + Math.sign(step), range.min, range.max);
}

/** 거리를 바꾼 뒤 새 거리로 옮겨 가는 빠르기(1초에 남은 만큼의 몇 배를 좁히는지 — 0.2초 남짓에 다 간다). */
const NEAR_RATE = 14;

/** 테라스는 급하게 휠을 다시 돌려도 현재 화면 폭에서 이어 간다. 첫 장의 이동량도 제한한다. */
export function terraceZoomSpan(span: number, elapsed: number): number {
  if (elapsed >= .58 || !Number.isFinite(span) || span <= 0) return 1;
  const t = Math.max(0, elapsed) / .58;
  return Math.exp(Math.log(span) * (1 - t) ** 3 * (1 + 3 * t));
}

/**
 * 거리를 바꾸면 도트 굵기는 바로 새 값이 되고(정수 배), 화면이 담는 범위는 옛 범위에서 새 범위로 옮겨 간다. span 은 지금 담는 범위 ÷
 * 새 거리가 담는 범위: 1 보다 크면 아직 덜 다가갔고 작으면 덜 물러났다. 다 왔으면 1 이다. instant(움직임 '최소')면 바로 1.
 */
export function easeOfficeNear(span: number, dt: number, instant: boolean): number {
  if (instant || !(span > 0) || !Number.isFinite(span)) return 1;
  const next = span ** (1 - Math.min(1, Math.max(0, dt) * NEAR_RATE));
  return Math.abs(Math.log(next)) < 0.004 ? 1 : next;
}

/** 가로 벽이 낮은 턱으로 내려가고 다시 올라오는 데 걸리는 시간(초). 앱의 '보통' 빠르기(180ms)와 같다. */
export const OFFICE_WALL_DROP_SECONDS = 0.18;
/**
 * 카메라의 자리를 모를 때 쓰는 값: 가로 벽 뒤(북쪽)로 이 거리 안에 선 사람은 벽에 가려진다(칸) — 벽 높이 ÷ tan(기본 기울기) ≈ 2.5.
 * 설계의 제안은 1.5칸이었는데, 그러면 1.5~2.5칸에서 다리가 벽에 가려진 채로 남아 가려지는 끝까지 넓혔다.
 * 무대는 카메라의 자리(OfficeEye)를 넘겨 시점에 맞는 거리로 정한다.
 */
export const OFFICE_WALL_HIDE_REACH = OFFICE_WALL_HEIGHT / Math.tan(OFFICE_CAMERA_TILT_DEG * Math.PI / 180);
/** 벽 구간의 양 끝에서 옆으로 이만큼 벗어나 있어도 가려진 것으로 본다(칸 — 몸의 폭 때문에). */
export const OFFICE_WALL_HIDE_SIDE = 0.6;

/** 카메라가 있는 자리(칸). officeCameraPose 의 position 이다. */
export interface OfficeEye { x: number; y: number; z: number }

/**
 * 벽 가림을 정하는 자리: 이 가로 벽(z = line 선 위, x 는 from~to)이 내 캐릭터를 가리는지.
 * 가리면 그 벽을 낮은 턱으로 내린다(render/OfficeScene.ts 의 stepWalls).
 *
 * eye(카메라의 자리)가 있으면 거기서 내 발까지 그은 선이 벽을 지나는지로 정한다: 발이 가려지면 가려진 것이다(발이 보이면 몸은
 * 그보다 위에 보인다). 기울기가 낮거나 원근이 세면 벽은 더 먼 데까지 가리고, 화면의 먼 쪽(북쪽)에 있는 벽일수록 그렇다.
 * 벽에는 두께가 있어서 발을 먼저 가리는 것은 벽의 내 쪽(북쪽) 윗모서리다 — 그 모서리는 벽 선에서 많아야 벽 두께만큼 북쪽에
 * 있다(바깥벽은 선의 북쪽에 통째로, 방 사이 벽은 선 위에 반씩 선다). 높이는 거기서 잰다: 선에서 재면 그 두께만큼의 구간에서
 * 벽이 서 있는 채로 발목이 벽 꼭대기에 가려진다. 방 사이 벽도 같은 값으로 본다(반 두께만큼 일찍 내려갈 뿐이다) — 보드를 누르는
 * 쪽(officeInteract.ts)과 그리는 쪽이 벽 구간만 보고 같은 답을 내야 해서다.
 * eye 가 없으면 기본 시점의 거리(OFFICE_WALL_HIDE_REACH)로 정한다.
 * height 는 가리는 것의 높이다(안 주면 벽 높이). 벽보다 낮은 것 — 문짝 — 이 나를 가리는지도 같은 잣대로 잰다(render/OfficeScene.ts 의 stepDoors).
 */
export function officeWallHides(wall: { line: number; from: number; to: number }, me: { x: number; z: number }, eye?: OfficeEye | null, height: number = OFFICE_WALL_HEIGHT): boolean {
  const behind = wall.line - me.z;
  if (!(behind > 0)) return false;
  // (높이를 안 주면 height / OFFICE_WALL_HEIGHT 는 정확히 1 이다: 벽의 답은 예전과 한 치도 다르지 않다.)
  if (!eye) return behind <= OFFICE_WALL_HIDE_REACH * (height / OFFICE_WALL_HEIGHT) && me.x >= wall.from - OFFICE_WALL_HIDE_SIDE && me.x <= wall.to + OFFICE_WALL_HIDE_SIDE;
  // 발에서 카메라로 가는 선이 벽 선(z = line)에 닿는 데까지의 비율. 카메라가 벽보다 북쪽이면 그 벽은 화면에 없다.
  const span = eye.z - me.z;
  if (!(span > behind)) return false;
  const along = behind / span, x = me.x + (eye.x - me.x) * along;
  // 그 선이 벽의 내 쪽 면을 지날 때의 높이(벽 속에 서 있을 수는 없지만, 그런 값이 와도 0 아래로 내려가지 않게).
  const y = eye.y * Math.max(0, behind - OFFICE_WALL_THICKNESS) / span;
  return y <= height && x >= wall.from - OFFICE_WALL_HIDE_SIDE && x <= wall.to + OFFICE_WALL_HIDE_SIDE;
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
}

/**
 * 보는 점에서 카메라의 자리·화각·가까운 한계·먼 한계를 정한다. 원근 0 은 아주 좁은 화각(2도)으로 흉내 낸다.
 * 화면이 담는 범위가 좁을 때는 고른 원근보다 약한 화각이 나올 수 있다(optics — 카메라가 벽 높이까지 내려오지 않게).
 *
 * quarter 는 보는 방향(오른쪽으로 90도씩 돌린 횟수 — domain/officeTurn.ts). 0 이면 카메라가 보는 점의 남쪽에 있고(예전 그대로),
 * 1 이면 동쪽, 2 면 북쪽, 3 이면 서쪽이다. 정수가 아닌 값은 돌아가는 도중이다(0.5 = 남동쪽).
 */
export function officeCameraPose(focus: { x: number; z: number }, halfHeight: number, bounds: OfficeBounds, tiltDeg = OFFICE_CAMERA_TILT_DEG, fovDeg = OFFICE_CAMERA_FOV_DEG, quarter = 0): OfficeCameraPose {
  if (quarter !== 0) return turnedPose(focus, halfHeight, bounds, tiltDeg, fovDeg, quarter);
  const { sin, cos, persp, fov } = optics(tiltDeg, fovDeg, halfHeight);
  const distance = halfHeight / persp;
  // 무대(바닥 아래 받침 ~ 벽 위 여유)에서 카메라에 가장 가까운 점과 가장 먼 점. 카메라는 x 축으로 기울지 않아 x 는 깊이와 무관하다.
  // (세워 둔 그림의 가려짐은 발밑에 똑바로 선 판으로 계산한다 — 위에서 내려다볼수록 그 판은 키가 커져 이 한계보다 앞으로 나올 수
  // 있다. 그런 점은 그리는 쪽이 가까운 한계에 그린다: render/officeTexture.ts.)
  const nearest = (OFFICE_WALL_HEIGHT + 2) * sin + (bounds.z1 + 1 - focus.z) * cos;
  const farthest = -1.5 * sin + (bounds.z0 - 1 - focus.z) * cos;
  return {
    position: { x: focus.x, y: sin * distance, z: focus.z + cos * distance },
    target: { x: focus.x, y: 0, z: focus.z },
    fov,
    near: Math.max(0.5, distance - nearest - 0.5),
    far: distance - farthest + 0.5,
  };
}

/** 돌린 방향의 카메라. 딱 90도씩이면 화면에서 본 틀에서 예전 식 그대로 정해 세계로 되돌리고, 돌아가는 도중이면 그 각도에서 직접 정한다. */
function turnedPose(focus: { x: number; z: number }, halfHeight: number, bounds: OfficeBounds, tiltDeg: number, fovDeg: number, quarter: number): OfficeCameraPose {
  if (Number.isInteger(quarter)) {
    const turn = officeTurn(quarter);
    if (turn === 0) return officeCameraPose(focus, halfHeight, bounds, tiltDeg, fovDeg);
    const seen = officeTurnPoint(turn, focus.x, focus.z), pose = officeCameraPose(seen, halfHeight, officeTurnBounds(turn, bounds), tiltDeg, fovDeg);
    const at = officeTurnPointBack(turn, pose.position.x, pose.position.z);
    return { ...pose, position: { x: at.x, y: pose.position.y, z: at.z }, target: { x: focus.x, y: 0, z: focus.z } };
  }
  const { sin, cos, persp, fov } = optics(tiltDeg, fovDeg, halfHeight), distance = halfHeight / persp;
  // 보는 점에서 카메라 쪽을 가리키는 수평 방향. 0 이면 남쪽(+z), 1 이면 동쪽(+x).
  const angle = Number.isFinite(quarter) ? quarter * Math.PI / 2 : 0, ax = Math.sin(angle), az = Math.cos(angle);
  // 무대의 네 귀퉁이(1칸 여유) 가운데 카메라 쪽으로 가장 나온 것과 가장 먼 것.
  let front = -Infinity, back = Infinity;
  for (const x of [bounds.x0 - 1, bounds.x1 + 1]) for (const z of [bounds.z0 - 1, bounds.z1 + 1]) {
    const along = (x - focus.x) * ax + (z - focus.z) * az;
    front = Math.max(front, along); back = Math.min(back, along);
  }
  const nearest = (OFFICE_WALL_HEIGHT + 2) * sin + front * cos, farthest = -1.5 * sin + back * cos;
  return {
    position: { x: focus.x + ax * cos * distance, y: sin * distance, z: focus.z + az * cos * distance },
    target: { x: focus.x, y: 0, z: focus.z },
    fov,
    near: Math.max(0.5, distance - nearest - 0.5),
    far: distance - farthest + 0.5,
  };
}
