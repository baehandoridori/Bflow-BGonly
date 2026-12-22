import { BoxGeometry, BufferAttribute, FrontSide, Material, Matrix4, Vector3 } from 'three';
import type { Mesh, PerspectiveCamera } from 'three';

// 재질도 상자도 여러 물체가 함께 쓴다. 재질 자체를 끄면 보이는 이웃 면까지 지워지므로
// 그리는 동안만 물체별 배열에서 해당 칸을 바꾼다. Three는 visible=false인 칸을 목록에 넣지 않는다.
const hidden = new Material();
hidden.visible = false;

type Entry = {
  mesh: Mesh;
  geometry: BoxGeometry;
  positions: BufferAttribute;
  filtered: Material[];
  original?: Material[];
};

/** 표준 상자의 +X, -X, +Y, -Y, +Z, -Z 중 GPU가 뒷면으로 버릴 면은 그리기 요청 자체를 생략한다. */
export class BoxFaceCuller {
  private readonly boxes: Entry[] = [];
  private readonly inverse = new Matrix4();
  private readonly eye = new Vector3();

  add(mesh: Mesh): void {
    const { geometry, material } = mesh;
    if (!(geometry instanceof BoxGeometry) || !Array.isArray(material) || material.length !== 6
      || 'isInstancedMesh' in mesh || 'isSkinnedMesh' in mesh || mesh.morphTargetInfluences
      || geometry.groups.length !== 6 || geometry.groups.some((g, i) => g.materialIndex !== i)) return;
    const positions = geometry.getAttribute('position');
    const { width, height, depth } = geometry.parameters;
    // 기하 자체를 옮기거나 뒤집은 상자는 생성 당시 크기로 앞뒤를 판정할 수 없다.
    if (!(positions instanceof BufferAttribute) || positions.version !== 0 || geometry.index?.version !== 0
      || !(width > 0 && height > 0 && depth > 0)) return;
    this.boxes.push({ mesh, geometry, positions, filtered: material.slice() });
  }

  clear(): void {
    this.restore();
    this.boxes.length = 0;
  }

  /** 카메라와 물체의 matrixWorld를 갱신한 다음, 원근 카메라로 색을 그리는 동안만 쓴다. */
  apply(camera: PerspectiveCamera): void {
    const { inverse, eye } = this;
    for (let i = 0; i < this.boxes.length; i++) {
      const entry = this.boxes[i], { mesh, geometry, filtered } = entry;
      const mats = mesh.material;
      if (!mesh.visible || !mesh.layers.test(camera.layers) || !Array.isArray(mats) || mats.length !== 6 || entry.original
        || mesh.geometry !== geometry || entry.positions.version !== 0 || geometry.index?.version !== 0) continue;
      // 사무실에서는 보이지 않는 방의 가구가 더 많다. 그 방 전체에 대해 역행렬과 재질 교체를 건너뛴다.
      let parent = mesh.parent;
      while (parent?.visible) parent = parent.parent;
      if (parent) continue;
      // 부모의 회전·늘이기까지 역으로 풀면 눈이 각 면의 평면보다 어느 쪽인지 바로 알 수 있다.
      inverse.copy(mesh.matrixWorld).invert();
      if (!inverse.elements[15]) continue;
      eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse);
      const { width, height, depth } = geometry.parameters;
      // 모서리를 스치는 시점은 반올림에 따라 한 점이 보일 수 있으므로 GPU에 맡긴다.
      const epsilon = Math.max(1e-4, Math.abs(eye.x) * 1e-6, Math.abs(eye.y) * 1e-6, Math.abs(eye.z) * 1e-6);
      for (let f = 0; f < 6; f++) {
        const d = f < 2 ? eye.x : f < 4 ? eye.y : eye.z;
        const span = f < 2 ? width : f < 4 ? height : depth;
        const material = mats[f];
        const back = (f % 2 ? -d : d) < span / 2 - epsilon;
        filtered[f] = back && material?.side === FrontSide && !('wireframe' in material && material.wireframe)
          ? hidden : material;
      }
      entry.original = mats;
      mesh.material = filtered;
    }
  }

  restore(): void {
    for (let i = 0; i < this.boxes.length; i++) {
      const entry = this.boxes[i];
      if (!entry.original) continue;
      entry.mesh.material = entry.original;
      entry.original = undefined;
    }
  }

  withVisibleFaces(camera: PerspectiveCamera, draw: () => void): void {
    try {
      this.apply(camera);
      draw();
    } finally {
      this.restore();
    }
  }
}
