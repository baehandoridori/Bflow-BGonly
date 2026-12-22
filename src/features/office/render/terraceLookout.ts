import { PerspectiveCamera } from 'three';
import { streetDepth } from './terraceSite.ts';
import { campus } from './terraceHongmun.ts';
import type { Vector4 } from 'three';

const limit = (v: number, min: number) => Number.isFinite(v) ? Math.max(min, Math.min(1, v)) : 0;

/** 난간 사진의 가운데와 오른쪽 골목을 기준으로 잡은 감상 전용 시점.
 * 이동 카메라와 저장된 각도·줌을 건드리지 않고 같은 거리 장면을 한 번만 그린다. */
export class TerraceLookoutCamera {
  readonly camera = new PerspectiveCamera(80, 1, .08, 180);
  private angle = 0;
  private zoom = 0;
  private toAngle = 0;
  private toZoom = 0;
  yaw = 2;
  campus = false;
  photo: 0 | 1 | 2 = 0;
  readonly focus = { x: 0, z: 0 };

  aim(yaw: number, zoom: number, instant = false) {
    this.toAngle = limit(yaw, -1);
    this.toZoom = limit(zoom, 0);
    if (instant) this.step(0, true);
  }

  step(dt: number, reduce: boolean) {
    const k = reduce ? 1 : 1 - Math.exp(-10.5 * Math.max(0, dt));
    const slide = (x: number, goal: number) => Math.abs(x - goal) < .00015 ? goal : x + (goal - x) * k;
    const changed = this.toAngle !== this.angle || this.toZoom !== this.zoom;
    this.angle = slide(this.angle, this.toAngle);
    this.zoom = slide(this.zoom, this.toZoom);
    return changed;
  }

  place(deck: Vector4, aspect: number, lens: Vector4, frontZ: number) {
    const { camera, angle, zoom } = this;
    const center = deck.x + deck.z * .5;
    const fromGate = this.campus;
    const dist = 28.4 - zoom * 25.8;
    const [eyeX, inset, eyeY, half, rise] = [
      [.74, .34, 1.18, .989, -.091],
      [1.32, .093, 1.21, .966, -.042],
      [.78, .113, 1.16, .702, -.087],
    ][this.photo];
    // 카메라와 같은 비율로 출력한다. 세 구도 모두 직선 투영이고 렌즈 후처리가 없다.
    const pan = fromGate ? Math.PI/2 + Math.atan(streetDepth*Math.tan(campus.yaw)) - .76*angle : -angle*1.16;
    const x = center + (fromGate ? campus.x - dist*Math.cos(campus.yaw) : eyeX - .37*angle);
    const z = fromGate ? frontZ + (campus.z + dist*Math.sin(campus.yaw))*streetDepth
      : deck.y + deck.w - inset + (inset + .295)*Math.sin(1.57*Math.abs(angle))**2;
    const y = fromGate ? 2.14 - 1.66*zoom : eyeY;
    const tilt = fromGate ? .174 - .361*zoom : rise - .214*angle*angle - .035*zoom;
    const halfY = fromGate ? .678 - .16*zoom : half*(1-.545*zoom)*Math.max(1,1.16/aspect);
    this.yaw = 2 + pan * 2 / Math.PI;
    this.focus.x = x;
    this.focus.z = z;
    camera.position.set(x, y, z);
    camera.aspect = aspect;
    camera.fov = Math.atan(halfY) * 360 / Math.PI;
    camera.updateProjectionMatrix();
    camera.lookAt(x + Math.sin(pan), y + Math.tan(tilt), z + Math.cos(pan));
    camera.updateMatrixWorld();
    lens.set(1, 0, 0, fromGate ? 1 : 0);
  }
}
