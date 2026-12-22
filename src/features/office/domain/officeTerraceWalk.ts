import { officeWallEdgeKey, type OfficeWallLook } from './officeWallSkins.ts';
import type { OfficeCameraPose } from './officeCamera.ts';
import type { OfficeWallRun } from './officeGrid.ts';
import type { OfficeMoveInput } from './officeMove.ts';

export interface TerraceWalkView {
  /** 평소 사무실의 회전과 같은 단위. 0은 북쪽, 2는 남쪽이다. */
  yaw: number;
  /** 수평선 아래로 내려다보는 각도(도). */
  pitch: number;
}

type Position = { x: number; z: number };
const TO_YAW = { N: 0, W: 1, S: 2, E: 3 };

/** 입장할 때만 현재 방의 실제 외곽 난간을 찾는다. 카메라를 난간까지 옮기지는 않는다. */
export function terraceWalkStart(at: Position, room: number, walls: readonly OfficeWallRun[], looks: ReadonlyMap<string, OfficeWallLook>): TerraceWalkView {
  let yaw = 2, nearest = Infinity;
  for (const wall of walls) {
    if (wall.room !== room || wall.other >= 0) continue;
    const flat = wall.side === 'N' || wall.side === 'S';
    const along = flat ? at.x : at.z, across = flat ? at.z : at.x;
    for (let i = wall.from; i < wall.to; i++) {
      if (looks.get(officeWallEdgeKey(flat ? 'h' : 'v', wall.line, i))?.kind !== 'rail') continue;
      const distance = Math.hypot(across - wall.line, Math.max(0, i - along, along - i - 1));
      if (distance < nearest) { nearest = distance; yaw = TO_YAW[wall.side]; }
    }
  }
  return { yaw, pitch: 8 };
}

/** 보행 카메라를 기준으로 키 방향을 돌린다. 충돌·문 통과는 원래 보행 경로를 사용한다. */
export function terraceWalkInput(view: TerraceWalkView, pressed: OfficeMoveInput): OfficeMoveInput {
  const theta = view.yaw * Math.PI / 2;
  const c = Math.cos(theta), s = Math.sin(theta);
  const clean = (v: number) => Math.abs(v) < 1e-9 ? 0 : v;
  return { x: clean(c * pressed.x + s * pressed.z), z: clean(c * pressed.z - s * pressed.x), relative: true };
}

/** 눈높이 수평선의 화면 높이(아래 0, 위 1). 올려다보면 원경도 아래로 화면을 벗어난다. */
export function terraceWalkHorizon(pitchRadians: number, verticalFovDegrees: number): number {
  const half = Math.tan(verticalFovDegrees * Math.PI / 360);
  return Math.max(-.5, Math.min(1.5, .5 + .5 * Math.tan(pitchRadians) / half));
}

/** 실제 바닥과 난간(높이 0.875칸) 사이에서 본다. 넓은 창에서도 직선 투영을 유지한다. */
export function terraceWalkPose(view: TerraceWalkView, at: Position, aspect: number, lift: number): OfficeCameraPose {
  const theta = view.yaw * Math.PI / 2, y = 1.31 + lift;
  const half = Math.min(.87, 1.23 / Math.max(.1, aspect));
  return {
    position: { x: at.x, y, z: at.z },
    target: { x: at.x - Math.sin(theta), y: y - Math.tan(view.pitch * Math.PI / 180), z: at.z - Math.cos(theta) },
    near: .05, far: 180, fov: Math.atan(half) * 360 / Math.PI,
  };
}
