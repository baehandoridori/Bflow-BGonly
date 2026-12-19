/**
 * 오늘의 하루 — 오래 노출한 사진처럼 바닥에 남는 빛 줄기. 걸어간 길을 짧은 막대 조각으로 깔고, 시간이 지나면 흐려진다.
 * 조각은 한 묶음(InstancedMesh)으로 그리고, 빛을 더하는 방식이라 겹칠수록 밝다. 빛을 받지 않는다(labSkip).
 */
import {
  AdditiveBlending, Color, DynamicDrawUsage, InstancedMesh, LinearSRGBColorSpace, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3,
} from 'three';

const MAX = 3200;
const WIDTH = 0.15;

export class LapseTrails {
  readonly mesh: InstancedMesh;
  private readonly geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly material = new MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: AdditiveBlending, depthWrite: false });
  private readonly born = new Float32Array(MAX).fill(-1e9);
  private readonly hue: number[] = new Array(MAX).fill(0xffffff);
  private head = 0;
  private readonly tmpColor = new Color();
  private readonly matrix = new Matrix4();
  private readonly quat = new Quaternion();
  private readonly up = new Vector3(0, 1, 0);
  private readonly pos = new Vector3();
  private readonly scale = new Vector3();

  constructor() {
    this.mesh = new InstancedMesh(this.geometry, this.material, MAX);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.userData.labSkip = true;
    this.mesh.userData.labNoCast = true;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    const zero = new Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) {
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, this.tmpColor.setRGB(0, 0, 0));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.setUsage(DynamicDrawUsage);
  }

  /** (x0, z0) → (x1, z1) 한 조각을 깐다. at 은 깐 때(게임 분). */
  add(x0: number, z0: number, x1: number, z1: number, color: number, at: number): void {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    if (len < 1e-3) return;
    const i = this.head;
    this.head = (this.head + 1) % MAX;
    this.born[i] = at;
    this.hue[i] = color;
    this.quat.setFromAxisAngle(this.up, -Math.atan2(dz, dx));
    this.pos.set((x0 + x1) / 2, 0.07, (z0 + z1) / 2);
    this.scale.set(len + WIDTH * 0.6, 1, WIDTH);
    this.matrix.compose(this.pos, this.quat, this.scale);
    this.mesh.setMatrixAt(i, this.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** 지금(게임 분) 기준으로 흐리기. life 분이 지나면 사라진다. strength 는 밤낮에 따른 밝기. */
  update(now: number, life: number, strength: number): void {
    for (let i = 0; i < MAX; i++) {
      const age = now - this.born[i];
      if (age < 0 || age > life) {
        if (this.born[i] > -1e8) {
          this.born[i] = -1e9;
          this.mesh.setColorAt(i, this.tmpColor.setRGB(0, 0, 0));
        }
        continue;
      }
      const f = Math.pow(1 - age / life, 1.6) * strength;
      this.mesh.setColorAt(i, this.tmpColor.setHex(this.hue[i], LinearSRGBColorSpace).multiplyScalar(f));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear(): void {
    const zero = new Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) {
      this.born[i] = -1e9;
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, this.tmpColor.setRGB(0, 0, 0));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.head = 0;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
