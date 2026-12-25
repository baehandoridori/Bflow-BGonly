/**
 * BAE경 '다른 각도로': 그림을 잡고 끄는 손 → 다음 카메라 (설계 5.6). 순수 계산 — DOM 도 WebGL 도 없다.
 * 입체 판의 계산(engine.ts)은 그대로 쓴다. 여기서는 '얼마나 끌었나'를 카메라로 바꾸기만 하고, 모든 길은 방 밖으로 나가지 않게 fixCam 을 거친다
 * (투시만 바꾸기는 vpCam 이 스스로 막는다).
 */
import { ANG, type AngleCam, type AngleInfo, type AnglePose, type AngleSet, type Vec3 } from './engine';

/** 그림을 끌면 하는 일: 돌아가며 보기 · 고개 돌리기 · 옆으로 옮기기 · 투시만 */
export type AngleDragMode = 'orbit' | 'look' | 'move' | 'vp';
export const ANGLE_DRAG = {
  /** 그림 너비만큼 끌면 도는 각도, 높이만큼 끌면 오르내리는 미터 */
  DEG_PER_W: 120, M_PER_H: 3.4,
  /** 돌기 ±110°, 거리 25~250%, 고개 −60~40°. 손으로 갈 수 있는 끝이지, 도면에서 더 멀리 놓은 카메라를 옮기는 규칙이 아니다 (그때의 끝은 지금 자리). */
  ORBIT: 110, DIST: [0.25, 2.5], PITCH: [-60, 40],
  WHEEL: 0.0011, FLY_MS: 700, PICK_PX: 9,
} as const;
/** 잡은 순간. want = 사람이 정한 거리 (원래 카메라 = 1): 돌다가 벽에 막혀 가까워져도 잊지 않는다. */
export interface AngleGrab { cam: AngleCam; info: AngleInfo; want: number }

const D2R = Math.PI / 180;
const clamp = (v: number, [a, b]: readonly [number, number] | readonly number[]) => Math.min(Math.max(v, a), b);
const flat = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(b[0] - a[0], b[2] - a[2]);
const plus = (a: ArrayLike<number>, b: ArrayLike<number>): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** 보는 곳을 가운데 두고 돈다. 늘 want 거리에서 시작하므로 벽에 막히는 동안에만 가까워지고, 돌아오면 다시 멀어진다. */
export function turnCam(S: AngleSet, cam: AngleCam, deg: number, want: number): AngleCam {
  const t = cam.target, a = Math.max(1e-6, Math.hypot(t[0], t[2])), end = Math.max(ANGLE_DRAG.ORBIT, Math.abs(ANG.info(S, cam).orbit));
  return ANG.setOrbit(S, { pos: [t[0], cam.pos[1], t[2] + a * want], target: t.slice() as Vec3, preset: null }, clamp(deg, [-end, end]));
}
/** 선 자리에서 고개만 돌린다. 보는 점이 방 밖이라 눌리면 방향이 틀어지므로, 같은 방향으로 눌리지 않는 데까지만 멀리 둔다. */
function lookCam(S: AngleSet, cam: AngleCam, dYaw: number, dPitch: number): AngleCam {
  const p = cam.pos, t = cam.target, far = flat(p, t);
  const yaw = Math.atan2(t[0] - p[0], -(t[2] - p[2])) + dYaw * D2R, tan = Math.tan(clamp(Math.atan2(t[1] - p[1], far) / D2R + dPitch, ANGLE_DRAG.PITCH) * D2R);
  const at = (d: number): Vec3 => [p[0] + Math.sin(yaw) * d, p[1] + tan * d, p[2] - Math.cos(yaw) * d];
  for (let d = far; d > 0.6; d *= 0.9) { const goal = at(d), c = ANG.fixCam(S, { pos: p, target: goal }); if (c.target.every((v, i) => Math.abs(v - goal[i]) < 1e-9)) return c; }
  return ANG.fixCam(S, { pos: p, target: at(0.6) });
}
/** 보는 방향은 그대로, 카메라와 보는 점을 함께 옮긴다. 둘이 갈 수 있는 데가 다르므로 축마다 덜 간 쪽을 따른다. */
function slideCam(S: AngleSet, cam: AngleCam, dx: number, dy: number): AngleCam {
  const V = ANG.camView(S, cam, 160, 90), d = Math.hypot(...cam.target.map((v, i) => v - cam.pos[i]));
  const by = (m: Vec3) => ANG.fixCam(S, { pos: plus(cam.pos, m), target: plus(cam.target, m) });
  const c = by([-V.r[0] * dx * 2 * d * V.tx, dy * 2 * d * V.ty, -V.r[2] * dx * 2 * d * V.tx]);
  const less = (i: number) => { const p = c.pos[i] - cam.pos[i], q = c.target[i] - cam.target[i]; return Math.abs(p) < Math.abs(q) ? p : q; };
  return by([less(0), less(1), less(2)]);
}
const vpBy = (S: AngleSet, cam: AngleCam, dx: number, dy: number) => ANG.vpCam(S, [(cam.shift?.[0] ?? 0) + dx, (cam.shift?.[1] ?? 0) + dy]);
/** 보는 곳까지의 거리를 k 배로 (원래 카메라 = 1) */
export function distCam(S: AngleSet, cam: AngleCam, k: number): AngleCam {
  const now = ANG.info(S, cam).dist, [near, far] = ANGLE_DRAG.DIST; return ANG.setDist(S, cam, clamp(k, [Math.min(near, now), Math.max(far, now)]));
}

/** 잡은 자리에서 (dx, dy) 만큼 끌었을 때의 카메라. dx · dy 는 그림 너비 · 높이의 몫. */
export function dragCam(S: AngleSet, g: AngleGrab, mode: AngleDragMode, dx: number, dy: number): AngleCam {
  if (mode === 'vp') return vpBy(S, g.cam, dx * 2, -dy * 2);
  if (mode === 'look') return lookCam(S, g.cam, -dx * S.hfov, dy * S.vfov);
  if (mode === 'move') return slideCam(S, g.cam, dx, dy);
  return ANG.setHeight(S, turnCam(S, g.cam, g.info.orbit - dx * ANGLE_DRAG.DEG_PER_W, g.want), g.info.floorH + dy * ANGLE_DRAG.M_PER_H);
}
export const wheelCam = (S: AngleSet, cam: AngleCam, deltaY: number): AngleCam => distCam(S, cam, ANG.info(S, cam).dist * Math.exp(deltaY * ANGLE_DRAG.WHEEL));
/** 두 손가락: ratio = 지금 벌어진 거리 ÷ 잡을 때의 거리 */
export const pinchCam = (S: AngleSet, g: AngleGrab, ratio: number): AngleCam => distCam(S, g.cam, g.info.dist / Math.max(0.05, ratio));

const ARROW: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
/** 방향키 · + · −. 듣지 않는 키면 null. */
export function keyCam(S: AngleSet, cam: AngleCam, mode: AngleDragMode, key: string, shift: boolean, want = ANG.info(S, cam).dist): AngleCam | null {
  const a = ARROW[key], i = ANG.info(S, cam);
  if (mode === 'vp') return a ? vpBy(S, cam, a[0] * 0.03, a[1] * 0.03) : null;
  if (key === '+' || key === '=') return distCam(S, cam, i.dist * 0.95);
  if (key === '-' || key === '_') return distCam(S, cam, i.dist * 1.05);
  if (!a) return null;
  if (shift || mode === 'look') return lookCam(S, cam, a[0] * 2, a[1] * 2);
  if (mode === 'move') return slideCam(S, cam, -a[0] * 0.03, a[1] * 0.03);
  return a[0] ? turnCam(S, cam, i.orbit + a[0] * 2, want) : ANG.setHeight(S, cam, i.floorH + a[1] * 0.1);
}
/** 두 번 누른 물건을 본다: 누른 곳 둘레 9px 안에서 카메라에 가장 가까운 점. 아무것도 없으면 null. more = 더한 그림의 판. */
export function pickCam(S: AngleSet, cam: AngleCam, at: [number, number], view: { w: number; h: number }, more: ReadonlyArray<{ S: AngleSet; pose: AnglePose }> = []): AngleCam | null {
  const V = ANG.camView(S, cam, view.w, view.h); let best: Vec3 | null = null, near = Infinity;
  const scan = (P: Float32Array, place: (p: Vec3) => Vec3) => {
    for (let i = 0; i < P.length; i += 6) {
      const q = place([P[i], P[i + 1], P[i + 2]]), p = V.project(q);
      if (p && p[2] < near && Math.abs(p[0] - at[0]) < ANGLE_DRAG.PICK_PX && Math.abs(p[1] - at[1]) < ANGLE_DRAG.PICK_PX) { near = p[2]; best = q; }
    }
  };
  scan(S.pos, (p) => p); for (const e of more) scan(e.S.pos, (p) => ANG.toRoom(e.pose, p));
  return best && ANG.fixCam(S, { pos: cam.pos, target: best });
}
/** 날아가기 0~1: 천천히 떠서 천천히 앉는다. */
export function flyAt(S: AngleSet, a: AngleCam, b: AngleCam, t: number): AngleCam {
  if (t >= 1) return b.shift ? b : ANG.fixCam(S, b);
  const k = t <= 0 ? 0 : t < 0.5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2;
  const mix = (p: ArrayLike<number>, q: ArrayLike<number>) => Array.from(p, (v, i) => v + (q[i] - v) * k);
  const pos = mix(a.pos, b.pos) as Vec3, target = mix(a.target, b.target) as Vec3;
  return a.shift || b.shift ? { pos, target, preset: null, shift: mix(a.shift ?? [0, 0], b.shift ?? [0, 0]) as [number, number] } : ANG.fixCam(S, { pos, target });
}

/** 더한 그림이 바라보는 벽 (원래 카메라가 보는 쪽이 정면) */
export type AngleWall = 'front' | 'right' | 'back' | 'left';
export function wallPose(S: AngleSet, wall: AngleWall): AnglePose {
  const w = S.xmax - S.xmin, mid = (S.xmin + S.xmax) / 2, z = S.Zback;
  if (wall === 'right') return { pos: [S.xmin + 0.241 * w, 0, -0.471 * z], yaw: 90 };
  if (wall === 'left') return { pos: [S.xmax - 0.241 * w, 0, -0.471 * z], yaw: -90 };
  return wall === 'back' ? { pos: [mid, 0, -0.76 * z], yaw: 180 } : { pos: [mid, 0, -0.1 * z], yaw: 0 };
}
/** 그 방향이 어느 벽 쪽인가 (도면에서 돌려 놓았어도) */
export function wallOfYaw(yaw: number): AngleWall {
  const y = ((yaw + 540) % 360 + 360) % 360 - 180;
  return Math.abs(y) <= 45 ? 'front' : Math.abs(y) >= 135 ? 'back' : y > 0 ? 'right' : 'left';
}
