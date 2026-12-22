import { BoxGeometry, FrontSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial } from 'three';
import type { Material, PerspectiveCamera, Scene } from 'three';

type Batch = {
  members: Mesh[];
  draw: InstancedMesh;
  transforms: Matrix4[];
};

function matches(mats: Material | Material[], face: Material[]): boolean {
  if (!Array.isArray(mats) || mats.length !== face.length) return false;
  for (let i = 0; i < face.length; i++) if (mats[i] !== face[i]) return false;
  return true;
}

/** 가구가 공유하는 불투명 부품만 묶는다. 원본은 조명·편집·충돌 판정에 그대로 남겨 둔다. */
export class OfficeFurnitureBatches {
  private readonly batches: Batch[] = [];
  private readonly group = new Group();
  private readonly hidden: Mesh[] = [];

  build(props: Group): void {
    this.clear();
    const byPart = new Map<string, Mesh[]>();
    for (const prop of props.children) for (const mesh of prop.children) {
      if (!(mesh instanceof Mesh) || !(mesh.geometry instanceof BoxGeometry)
        || mesh.children.length || mesh.renderOrder !== 0 || prop.renderOrder !== 0
        || mesh.layers.mask !== 1 || mesh.morphTargetInfluences || 'isInstancedMesh' in mesh) continue;
      const mats = mesh.material;
      if (!Array.isArray(mats) || mats.length !== 6 || mats.some(m => !(m instanceof MeshBasicMaterial)
        || m.transparent || m.map || m.wireframe || m.side !== FrontSide || !m.depthWrite || !m.colorWrite)) continue;
      const key = mesh.geometry.id + ':' + mats.map(m => m.id).join(',');
      const meshes = byPart.get(key) ?? [];
      meshes.push(mesh);
      byPart.set(key, meshes);
    }
    for (const members of byPart.values()) {
      if (members.length < 4) continue;
      const first = members[0];
      const draw = new InstancedMesh(first.geometry, first.material, members.length);
      draw.frustumCulled = false;
      this.group.add(draw);
      this.batches.push({ members, draw, transforms: [] });
    }
  }

  /** 월드 행렬과 광원이 확정된 후, 색상을 그리는 동안만 동일 부품을 함께 제출한다. */
  apply(world: Scene, camera: PerspectiveCamera): void {
    if (!this.batches.length || !camera.layers.isEnabled(0)) return;
    for (const { members, draw, transforms } of this.batches) {
      draw.visible = false;
      const first = members[0], mats = first.material;
      if (!Array.isArray(mats) || mats.some(m => m.transparent || !m.visible)) continue;
      const start = this.hidden.length;
      let changed = false;
      for (const mesh of members) {
        if (!mesh.visible || !mesh.parent?.visible || !mesh.parent.parent?.visible || mesh.geometry !== draw.geometry
          || mesh.renderOrder !== 0 || mesh.children.length || mesh.parent.renderOrder !== 0
          || mesh.layers.mask !== 1 || mesh.receiveShadow !== first.receiveShadow || !matches(mesh.material, mats)) continue;
        const i = this.hidden.length - start;
        if (!transforms[i]?.equals(mesh.matrixWorld)) {
          if (mesh.matrixWorld.determinant() <= 0) continue;
          (transforms[i] ??= new Matrix4()).copy(mesh.matrixWorld);
          draw.setMatrixAt(i, mesh.matrixWorld);
          changed = true;
        }
        this.hidden.push(mesh);
      }
      if (changed) draw.instanceMatrix.needsUpdate = true;
      const n = this.hidden.length - start;
      if (n < 4) { this.hidden.length = start; continue; }
      for (let i = start; i < this.hidden.length; i++) this.hidden[i].visible = false;
      draw.count = n;
      draw.material = mats;
      draw.receiveShadow = first.receiveShadow;
      draw.visible = true;
    }
    if (this.hidden.length) world.add(this.group);
  }

  restore(): void {
    this.group.removeFromParent();
    for (const mesh of this.hidden) mesh.visible = true;
    this.hidden.length = 0;
  }

  clear(): void {
    this.restore();
    for (const { draw } of this.batches) draw.dispose();
    this.group.clear();
    this.batches.length = 0;
  }
}
