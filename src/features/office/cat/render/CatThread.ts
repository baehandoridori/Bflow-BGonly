/**
 * 도트로 찍는 가는 것들 — 낚싯대와 그 줄과 끝에 단 것, 캣타워에 매달린 공의 줄. 점 하나가 고양이의 도트 하나이고, 비스듬해도 도트 그림처럼 계단으로
 * 이어진다(render/officeDeskFine.ts 의 officeFineThreadMaterial). 몇 백 점이어도 형상 하나라 그리는 부름은 한 번이다.
 *
 * 쓰는 법: begin 으로 원점을 정하고(도트를 맞추는 자리 — 그리는 것의 가까이), dot 과 line 으로 찍고, end 로 마친다. 나중에 찍은 것이 같은 깊이에서 위에 온다.
 */
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh } from 'three';
import type { Object3D, ShaderMaterial } from 'three';
import { OFFICE_FINE_LAYER, officeFineThreadMaterial } from '../../render/officeDeskFine.ts';
import type { OfficeFineView } from '../../render/officeDeskFine.ts';
import { CAT_DOTS } from '../art/catArt.ts';
import type { CatPlace } from '../catPlan.ts';
import type { CatLook, CatRgb } from './catLight.ts';

/** 점 하나를 화면에서 옮기는 만큼(도트 — 네모의 왼쪽 아래 모서리가 자리에서 이만큼 오른쪽 · 위)과 크기(도트), 카메라 쪽으로 당기는 만큼(칸). */
export interface CatDab { u?: number; v?: number; size?: number; near?: number }

const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
/** 줄의 점 사이(칸): 도트 하나보다 조금 촘촘하다. */
const STEP = 0.9 / CAT_DOTS;

export class CatThread {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private home: CatPlace = { x: 0, y: 0, z: 0 };
  private count = 0;
  private room = 0;
  private at = new Float32Array(0);
  private cell = new Float32Array(0);
  private tint = new Float32Array(0);

  constructor(fine: OfficeFineView, parent: Object3D) {
    this.mesh = new Mesh(new BufferGeometry(), officeFineThreadMaterial(fine));
    this.mesh.layers.set(OFFICE_FINE_LAYER);
    // 장마다 달라지는 형상이라 크기를 재지 않는다.
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  get visible(): boolean { return this.mesh.visible; }

  begin(home: CatPlace): this {
    this.home = { x: home.x, y: home.y, z: home.z };
    this.count = 0;
    return this;
  }

  dot({ x, y, z }: CatPlace, color: CatRgb, { u = 0, v = 0, size = 1, near = 0 }: CatDab = {}): this {
    if (this.count === this.room) this.grow();
    const { home, at, cell, tint } = this, first = this.count * 12;
    CORNERS.forEach(([right, up], i) => {
      const k = first + i * 3;
      at[k] = x - home.x; at[k + 1] = y - home.y; at[k + 2] = z - home.z;
      cell[k] = u + right * size; cell[k + 1] = v + up * size; cell[k + 2] = near;
      tint[k] = color[0] / 255; tint[k + 1] = color[1] / 255; tint[k + 2] = color[2] / 255;
    });
    this.count++;
    return this;
  }

  line(a: CatPlace, b: CatPlace, color: CatRgb, dab?: CatDab): this {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / STEP));
    for (let i = 0; i <= n; i++) { const k = i / n; this.dot({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k }, color, dab); }
    return this;
  }

  /** 찍은 것을 보인다. look 은 그 자리의 빛(없으면 제 빛깔 그대로). */
  end(look: Pick<CatLook, 'mul' | 'add'> | null = null): void {
    const { mesh, home, count } = this, { geometry, material: { uniforms } } = mesh;
    mesh.visible = count > 0;
    if (!count) return;
    for (const name of ['position', 'cell', 'tint']) {
      const one = geometry.getAttribute(name) as BufferAttribute;
      one.clearUpdateRanges(); one.addUpdateRange(0, count * 12); one.needsUpdate = true;
    }
    geometry.setDrawRange(0, count * 6);
    mesh.position.set(home.x, home.y, home.z);
    // 화면만 다시 얹을 때는 자리 계산을 건너뛴다: 여기서 맞춰 둔다.
    mesh.updateMatrixWorld(true);
    uniforms.light.value.set(...(look?.mul ?? [1, 1, 1])); uniforms.lift.value.set(...(look?.add ?? [0, 0, 0]));
  }
  hide(): void { this.mesh.visible = false; }

  private grow(): void {
    const { geometry } = this.mesh, room = Math.max(256, this.room * 2), wider = (had: Float32Array) => { const more = new Float32Array(room * 12); more.set(had); return more; };
    this.at = wider(this.at); this.cell = wider(this.cell); this.tint = wider(this.tint);
    this.room = room;
    const index = new Uint32Array(room * 6);
    for (let i = 0; i < room; i++) index.set([0, 1, 2, 0, 2, 3].map((corner) => i * 4 + corner), i * 6);
    // 이미 그린 형상의 크기는 바꿀 수 없다: 앞의 것을 놓아주고 새로 담는다.
    geometry.dispose();
    for (const [name, data] of [['position', this.at], ['cell', this.cell], ['tint', this.tint]] as const) { const one = new BufferAttribute(data, 3); one.setUsage(DynamicDrawUsage); geometry.setAttribute(name, one); }
    geometry.setIndex(new BufferAttribute(index, 1));
  }

  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
