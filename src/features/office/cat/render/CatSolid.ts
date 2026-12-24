/**
 * 판지 상자를 입체로 짓는 도구 — 면들을 형상 하나 · 그림 한 장으로 모아 또렷한 층에 세운다(그리는 부름은 한 번이다). 재질은 책상 소품과 같다
 * (officeDeskModelMaterial). 고양이의 상자(CatBox.ts)와 첫 만남의 상자(CatParcel.ts)가 쓴다.
 */
import { BufferGeometry, Float32BufferAttribute, Mesh, Sphere, Vector3 } from 'three';
import type { DataTexture, ShaderMaterial } from 'three';
import { createOfficePixels, officeHexToRgb } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';
import { OFFICE_FINE_LAYER, officeDeskModelMaterial, officeFineTexture } from '../../render/officeDeskFine.ts';
import type { OfficeFineView } from '../../render/officeDeskFine.ts';
import { CAT_DOTS } from '../art/catArt.ts';

export type CatCorner = readonly [x: number, y: number, z: number];
/** 면 하나: 밖에서 볼 때 왼쪽 위에서 시계 방향의 네 귀(도트). 그림이 없으면 한 빛깔이다. */
export interface CatSide<Face extends string> { at: readonly [CatCorner, CatCorner, CatCorner, CatCorner]; art?: Face; color?: string }

/** 면들의 꼭짓점 자리(칸). */
const cornersOf = (sides: ReadonlyArray<CatSide<string>>): number[] => sides.flatMap(({ at: [a, b, c, d] }) => [a, b, d, c].flatMap((p) => p.map((v) => v / CAT_DOTS)));

/** 그림들을 한 장에 모은다. 둘레 여백은 가장자리의 색으로 채운다(줄여 볼 때 옆 그림이 섞이지 않게 8점). */
const PAD = 8;
type Place = { x: number; y: number; px: OfficePixels };
function atlasOf<Face extends string>(pictures: Record<Face, OfficePixels>, wide: number): { atlas: OfficePixels; at: Map<Face, Place> } {
  const at = new Map<Face, Place>();
  let x = PAD * 2, y = 0, tall = PAD * 2;
  for (const [name, px] of Object.entries(pictures) as Array<[Face, OfficePixels]>) {
    if (x + px.w + PAD * 2 > wide) { x = 0; y += tall; tall = 0; }
    at.set(name, { x: x + PAD, y: y + PAD, px });
    x += Math.ceil((px.w + PAD * 2) / PAD) * PAD; tall = Math.max(tall, Math.ceil((px.h + PAD * 2) / PAD) * PAD);
  }
  const atlas = createOfficePixels(wide, y + tall);
  atlas.data.fill(255);
  for (const { x: ox, y: oy, px } of at.values()) for (let ay = oy - PAD; ay < oy + px.h + PAD; ay++) for (let ax = ox - PAD; ax < ox + px.w + PAD; ax++) {
    const sx = Math.min(px.w - 1, Math.max(0, ax - ox)), sy = Math.min(px.h - 1, Math.max(0, ay - oy)), from = (sy * px.w + sx) * 4;
    if (ax < wide && ay < atlas.h) atlas.data.set(px.data.subarray(from, from + 3), (ay * wide + ax) * 4);
  }
  return { atlas, at };
}

export class CatSolid<Face extends string> {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly map: DataTexture;
  private readonly atlas: OfficePixels;
  private readonly places: Map<Face, Place>;

  /** reach 는 가운데(높이 mid)에서 가장 먼 귀까지(칸): 이만큼이 화면 밖이면 그리지 않는다. wide 는 모은 그림의 너비. */
  constructor(sides: ReadonlyArray<CatSide<Face>>, pictures: Record<Face, OfficePixels>, fine: OfficeFineView, { mid, reach, wide }: { mid: number; reach: number; wide: number }) {
    const { atlas, at } = atlasOf(pictures, wide), shape = new BufferGeometry(), uv: number[] = [], tint: number[] = [], index: number[] = [];
    this.atlas = atlas; this.places = at;
    sides.forEach(({ art, color }, i) => {
      const [r, g, b] = color ? officeHexToRgb(color).map((v) => v / 255) : [1, 1, 1];
      uv.push(...this.uvOf(art));
      for (let k = 0; k < 4; k++) tint.push(r, g, b);
      index.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 2, i * 4 + 3, i * 4 + 1);
    });
    shape.setAttribute('position', new Float32BufferAttribute(cornersOf(sides), 3));
    shape.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    shape.setAttribute('tint', new Float32BufferAttribute(tint, 3));
    shape.setIndex(index);
    shape.boundingSphere = new Sphere(new Vector3(0, mid, 0), reach);
    this.map = officeFineTexture(atlas);
    this.mesh = new Mesh(shape, officeDeskModelMaterial(this.map, fine));
    this.mesh.layers.set(OFFICE_FINE_LAYER);
  }

  private uvOf(art: Face | undefined): number[] {
    const { atlas } = this, place = art ? this.places.get(art) : undefined, [x0, y0, x1, y1] = place ? [place.x, place.y, place.x + place.px.w, place.y + place.px.h] : [4, 4, 4, 4];
    return [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].flatMap(([x, y]) => [x / atlas.w, 1 - y / atlas.h]);
  }

  /** from 번째 면부터 귀의 자리를 바꾼다(날개가 펄럭인다). */
  move(from: number, sides: ReadonlyArray<CatSide<Face>>): void {
    const { position } = this.mesh.geometry.attributes;
    (position.array as Float32Array).set(cornersOf(sides), from * 4 * 3);
    position.needsUpdate = true;
  }
  /** 그 면의 그림을 바꾼다. */
  paint(side: number, art: Face): void {
    const { uv } = this.mesh.geometry.attributes;
    (uv.array as Float32Array).set(this.uvOf(art), side * 4 * 2);
    uv.needsUpdate = true;
  }

  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.map.dispose(); }
}
