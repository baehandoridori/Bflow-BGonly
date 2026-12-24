/**
 * 고양이의 상자를 또렷한 층에 세운다 — 벽 넷 · 바닥 · 잘린 단면 · 펄럭이는 날개 셋, 바닥의 그림자, 걸을 때 밑으로 나오는 앞발 둘. 진짜 입체라 앞벽이 안에 든
 * 고양이를 저절로 가리고(눈만 보인다), 화면을 돌리면 옆과 뒤도 있다. 어디에 어떤 모습으로 둘지는 CatBoxView 로 받는다(정하는 것은 catCrateView.ts).
 *
 * 면들을 형상 하나로 짓는 것은 CatSolid.ts 다.
 */
import { Group, Mesh, PlaneGeometry } from 'three';
import type { BufferGeometry, DataTexture, ShaderMaterial } from 'three';
import { createOfficePixels, officeHexToRgb } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';
import { OFFICE_FINE_LAYER, officeFineCatMaterial, officeFineFace, officeFineFloorShadeMaterial, officeFineTexture } from '../../render/officeDeskFine.ts';
import type { OfficeFineView } from '../../render/officeDeskFine.ts';
import { CAT_DOTS } from '../art/catArt.ts';
import { CAT_BOX, CAT_BOX_PAW, CAT_BOX_PLAIN, catBoxPictures } from '../art/catBox.ts';
import type { CatBoxFace } from '../art/catBox.ts';
import { CatSolid } from './CatSolid.ts';
import type { CatCorner, CatSide } from './CatSolid.ts';

/** 상자의 모습. 자리는 바닥의 가운데(칸). */
export interface CatBoxView {
  x: number; z: number;
  /** 바닥에서 들린 높이(칸). */
  lift: number;
  /** 기운 정도(라디안): 옆으로(roll) · 앞뒤로(pitch). 바닥의 가운데가 축이다. */
  roll: number; pitch: number;
  /** 눌린 정도(1 이 제 높이). */
  press: number;
  /** 날개가 벌어진 각도(라디안, 0 이 곧추선 것 · π/2 가 바깥으로 편 것): 뒤 · 왼쪽 · 오른쪽. */
  flaps: readonly [back: number, left: number, right: number];
  /** 밑으로 나온 앞발 둘: 상자의 가운데에서 떨어진 자리(칸)와 든 높이. 걷지 않으면 null. */
  paws: readonly CatBoxPaw[] | null;
}
export interface CatBoxPaw { x: number; z: number; up: number }

type Side = CatSide<CatBoxFace>;
const { half: W, deep: D, high: H, thick: T, flap: L } = CAT_BOX, D1 = 1 / CAT_DOTS;

const SIDES: readonly Side[] = [
  { at: [[-W, H, D], [W, H, D], [W, 0, D], [-W, 0, D]], art: 'front' },
  { at: [[W, H, -D], [-W, H, -D], [-W, 0, -D], [W, 0, -D]], art: 'back' },
  { at: [[W, H, D], [W, H, -D], [W, 0, -D], [W, 0, D]], art: 'side' },
  { at: [[-W, H, -D], [-W, H, D], [-W, 0, D], [-W, 0, -D]], art: 'side' },
  { at: [[-W + T, H, -D + T], [W - T, H, -D + T], [W - T, 1, -D + T], [-W + T, 1, -D + T]], art: 'inLong' },
  { at: [[W - T, H, D - T], [-W + T, H, D - T], [-W + T, 1, D - T], [W - T, 1, D - T]], art: 'inLong' },
  { at: [[W - T, H, -D + T], [W - T, H, D - T], [W - T, 1, D - T], [W - T, 1, -D + T]], art: 'inShort' },
  { at: [[-W + T, H, D - T], [-W + T, H, -D + T], [-W + T, 1, -D + T], [-W + T, 1, D - T]], art: 'inShort' },
  { at: [[-W + T, 1, -D + T], [W - T, 1, -D + T], [W - T, 1, D - T], [-W + T, 1, D - T]], color: CAT_BOX_PLAIN.floor },
  { at: [[-W, H, D - T], [W, H, D - T], [W, H, D], [-W, H, D]], color: CAT_BOX_PLAIN.rim },
  { at: [[-W, H, -D], [W, H, -D], [W, H, -D + T], [-W, H, -D + T]], color: CAT_BOX_PLAIN.rim },
  { at: [[-W, H, -D], [-W + T, H, -D], [-W + T, H, D], [-W, H, D]], color: CAT_BOX_PLAIN.rim },
  { at: [[W - T, H, -D], [W, H, -D], [W, H, D], [W - T, H, D]], color: CAT_BOX_PLAIN.rim },
];
/** 날개 하나의 세 면(윗면 · 아랫면 · 끝의 단면). a · b 는 접힌 데의 두 끝(윗면을 볼 때 왼쪽 · 오른쪽), out 은 벌어지는 쪽, angle 은 벌어진 각도. */
function flap(a: CatCorner, b: CatCorner, out: readonly [number, number], angle: number, art: CatBoxFace): Side[] {
  const o = Math.sin(angle), u = Math.cos(angle), along = [(b[0] - a[0]), (b[2] - a[2])], far = Math.hypot(along[0], along[1]), slim = 2.5 / far;
  const tip = (at: CatCorner, way: number, more = 0): CatCorner => [at[0] + out[0] * o * L + along[0] * slim * way - out[0] * u * more, at[1] + u * L + o * more, at[2] + out[1] * o * L + along[1] * slim * way - out[1] * u * more];
  const thick = 1, a1 = tip(a, 1), b1 = tip(b, -1), a2 = tip(a, 1, -thick), b2 = tip(b, -1, -thick);
  return [
    { at: [a1, b1, b, a], art },
    { at: [b2, a2, a, b], color: CAT_BOX_PLAIN.under },
    { at: [a2, b2, b1, a1], color: CAT_BOX_PLAIN.rim },
  ];
}
const flapsOf = ([back, left, right]: CatBoxView['flaps']): Side[] => [
  ...flap([-W, H, -D], [W, H, -D], [0, -1], back, 'flapLong'),
  ...flap([-W, H, D], [-W, H, -D], [-1, 0], left, 'flapShort'),
  ...flap([W, H, -D], [W, H, D], [1, 0], right, 'flapShort'),
];

const pawPixels = (): OfficePixels => {
  const { colors, rows } = CAT_BOX_PAW, px = createOfficePixels(rows[0].length, rows.length);
  rows.forEach((row, y) => [...row].forEach((dot, x) => { if (dot !== '.') px.data.set([...officeHexToRgb(colors[dot]), 255], (y * px.w + x) * 4); }));
  return px;
};

export class CatBox {
  readonly group = new Group();
  private readonly body: CatSolid<CatBoxFace>;
  private readonly shade: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly paws: Mesh<BufferGeometry, ShaderMaterial>[];
  private readonly pawMap: DataTexture;
  private readonly pawFace = officeFineFace();
  private spread = '';

  constructor(fine: OfficeFineView) {
    this.body = new CatSolid([...SIDES, ...flapsOf([1, 1.7, 1.7])], catBoxPictures(), fine, { mid: 0.3, reach: 1.1, wide: 144 });
    this.body.mesh.rotation.order = 'ZXY';
    this.shade = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), officeFineFloorShadeMaterial((W * 2 + 8) * D1, (D * 2 + 8) * D1, fine));
    this.shade.scale.set((W * 2 + 8) * D1, 1, (D * 2 + 8) * D1);
    this.pawMap = officeFineTexture(pawPixels());
    this.paws = [0, 1].map(() => { const paw = new Mesh(this.pawFace, officeFineCatMaterial(this.pawMap, fine)); paw.material.uniforms.size.value.set(CAT_BOX_PAW.rows[0].length * D1, CAT_BOX_PAW.rows.length * D1); return paw; });
    for (const mesh of [this.shade, ...this.paws]) mesh.layers.set(OFFICE_FINE_LAYER);
    this.group.add(this.body.mesh, this.shade, ...this.paws);
    this.group.visible = false;
  }

  /** 이 모습으로 맞춘다. null 이면 치운다. */
  show(view: CatBoxView | null): void {
    this.group.visible = !!view;
    if (!view) return;
    const { body: { mesh }, shade } = this, spread = view.flaps.map((angle) => angle.toFixed(3)).join();
    this.group.position.set(view.x, 0, view.z);
    mesh.position.set(0, view.lift + 0.002, 0);
    mesh.rotation.set(view.pitch, 0, view.roll);
    mesh.scale.set(1, view.press, 1);
    shade.position.y = 0.004;
    shade.material.uniforms.ink.value = 0.3 - Math.min(0.12, view.lift);
    if (spread !== this.spread) {
      this.spread = spread;
      this.body.move(SIDES.length, flapsOf(view.flaps));
    }
    this.paws.forEach((paw, i) => {
      const step = view.paws?.[i];
      paw.visible = !!step;
      if (step) paw.position.set(step.x, step.up, step.z);
    });
  }

  dispose(): void {
    this.group.removeFromParent();
    this.body.dispose(); this.shade.geometry.dispose(); this.pawFace.dispose(); this.pawMap.dispose();
    for (const { material } of [this.shade, ...this.paws]) material.dispose();
  }
}
