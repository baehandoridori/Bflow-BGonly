/**
 * 고양이의 상자를 또렷한 층에 세운다 — 벽 넷 · 바닥 · 잘린 단면 · 펄럭이는 날개 셋, 바닥의 그림자, 걸을 때 밑으로 나오는 앞발 둘. 진짜 입체라 앞벽이 안에 든
 * 고양이를 저절로 가리고(눈만 보인다), 화면을 돌리면 옆과 뒤도 있다. 어디에 어떤 모습으로 둘지는 CatBoxView 로 받는다(정하는 것은 catCrateView.ts).
 *
 * 그리는 재질은 책상 소품과 같다(officeDeskModelMaterial): 형상 하나 · 그림 한 장이라 그리는 부름은 한 번이다.
 */
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, PlaneGeometry, Sphere, Vector3 } from 'three';
import type { DataTexture, ShaderMaterial } from 'three';
import { createOfficePixels, officeHexToRgb } from '../../domain/officePixels.ts';
import type { OfficePixels } from '../../domain/officePixels.ts';
import { OFFICE_FINE_LAYER, officeDeskModelMaterial, officeFineCatMaterial, officeFineFace, officeFineFloorShadeMaterial, officeFineTexture } from '../../render/officeDeskFine.ts';
import type { OfficeFineView } from '../../render/officeDeskFine.ts';
import { CAT_DOTS } from '../art/catArt.ts';
import { CAT_BOX, CAT_BOX_PAW, CAT_BOX_PLAIN, catBoxPictures } from '../art/catBox.ts';
import type { CatBoxFace } from '../art/catBox.ts';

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

type P = readonly [x: number, y: number, z: number];
const { half: W, deep: D, high: H, thick: T, flap: L } = CAT_BOX, D1 = 1 / CAT_DOTS;

/** 면 하나: 밖에서 볼 때 왼쪽 위에서 시계 방향의 네 귀. 그림이 없으면 한 빛깔이다. */
interface Side { at: readonly [P, P, P, P]; art?: CatBoxFace; color?: string }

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
function flap(a: P, b: P, out: readonly [number, number], angle: number, art: CatBoxFace): Side[] {
  const o = Math.sin(angle), u = Math.cos(angle), along = [(b[0] - a[0]), (b[2] - a[2])], far = Math.hypot(along[0], along[1]), slim = 2.5 / far;
  const tip = (at: P, way: number, more = 0): P => [at[0] + out[0] * o * L + along[0] * slim * way - out[0] * u * more, at[1] + u * L + o * more, at[2] + out[1] * o * L + along[1] * slim * way - out[1] * u * more];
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

/** 면들의 꼭짓점 자리(칸). */
const cornersOf = (sides: readonly Side[]): number[] => sides.flatMap(({ at: [a, b, c, d] }) => [a, b, d, c].flatMap((p) => p.map((v) => v * D1)));

/** 그림들을 한 장에 모은다. 둘레 여백은 가장자리의 색으로 채운다(줄여 볼 때 옆 그림이 섞이지 않게 8점). */
const PAD = 8;
function atlasOf(pictures: Record<CatBoxFace, OfficePixels>): { atlas: OfficePixels; at: Map<CatBoxFace, { x: number; y: number; px: OfficePixels }> } {
  const at = new Map<CatBoxFace, { x: number; y: number; px: OfficePixels }>(), wide = 144;
  let x = PAD * 2, y = 0, tall = PAD * 2;
  for (const [name, px] of Object.entries(pictures) as Array<[CatBoxFace, OfficePixels]>) {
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

const pawPixels = (): OfficePixels => {
  const { colors, rows } = CAT_BOX_PAW, px = createOfficePixels(rows[0].length, rows.length);
  rows.forEach((row, y) => [...row].forEach((dot, x) => { if (dot !== '.') px.data.set([...officeHexToRgb(colors[dot]), 255], (y * px.w + x) * 4); }));
  return px;
};

export class CatBox {
  readonly group = new Group();
  private readonly body: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly shade: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly paws: Mesh<BufferGeometry, ShaderMaterial>[];
  private readonly map: DataTexture;
  private readonly pawMap: DataTexture;
  private readonly pawFace = officeFineFace();
  /** 날개의 꼭짓점이 시작하는 번호. */
  private readonly from = SIDES.length * 4 * 3;
  private spread = '';

  constructor(fine: OfficeFineView) {
    const rest: CatBoxView['flaps'] = [1, 1.7, 1.7], sides = [...SIDES, ...flapsOf(rest)], { atlas, at } = atlasOf(catBoxPictures());
    const uv: number[] = [], tint: number[] = [], index: number[] = [];
    sides.forEach(({ art, color }, i) => {
      const place = art ? at.get(art) : undefined, [x0, y0, x1, y1] = place ? [place.x, place.y, place.x + place.px.w, place.y + place.px.h] : [4, 4, 4, 4], [r, g, b] = color ? officeHexToRgb(color).map((v) => v / 255) : [1, 1, 1];
      for (const [px, py] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) { uv.push(px / atlas.w, 1 - py / atlas.h); tint.push(r, g, b); }
      index.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 2, i * 4 + 3, i * 4 + 1);
    });
    const shape = new BufferGeometry();
    shape.setAttribute('position', new Float32BufferAttribute(cornersOf(sides), 3));
    shape.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    shape.setAttribute('tint', new Float32BufferAttribute(tint, 3));
    shape.setIndex(index);
    shape.boundingSphere = new Sphere(new Vector3(0, 0.3, 0), 1.1);
    this.map = officeFineTexture(atlas);
    this.body = new Mesh(shape, officeDeskModelMaterial(this.map, fine));
    this.body.rotation.order = 'ZXY';
    this.shade = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), officeFineFloorShadeMaterial((W * 2 + 8) * D1, (D * 2 + 8) * D1, fine));
    this.shade.scale.set((W * 2 + 8) * D1, 1, (D * 2 + 8) * D1);
    this.pawMap = officeFineTexture(pawPixels());
    this.paws = [0, 1].map(() => { const paw = new Mesh(this.pawFace, officeFineCatMaterial(this.pawMap, fine)); paw.material.uniforms.size.value.set(CAT_BOX_PAW.rows[0].length * D1, CAT_BOX_PAW.rows.length * D1); return paw; });
    for (const mesh of [this.body, this.shade, ...this.paws]) mesh.layers.set(OFFICE_FINE_LAYER);
    this.group.add(this.body, this.shade, ...this.paws);
    this.group.visible = false;
  }

  /** 이 모습으로 맞춘다. null 이면 치운다. */
  show(view: CatBoxView | null): void {
    this.group.visible = !!view;
    if (!view) return;
    const { body, shade } = this, spread = view.flaps.map((angle) => angle.toFixed(3)).join();
    this.group.position.set(view.x, 0, view.z);
    body.position.set(0, view.lift + 0.002, 0);
    body.rotation.set(view.pitch, 0, view.roll);
    body.scale.set(1, view.press, 1);
    shade.position.y = 0.004;
    shade.material.uniforms.ink.value = 0.3 - Math.min(0.12, view.lift);
    if (spread !== this.spread) {
      this.spread = spread;
      const { position } = body.geometry.attributes;
      (position.array as Float32Array).set(cornersOf(flapsOf(view.flaps)), this.from);
      position.needsUpdate = true;
    }
    this.paws.forEach((paw, i) => {
      const step = view.paws?.[i];
      paw.visible = !!step;
      if (step) paw.position.set(step.x, step.up, step.z);
    });
  }

  dispose(): void {
    this.group.removeFromParent();
    this.body.geometry.dispose(); this.shade.geometry.dispose(); this.pawFace.dispose(); this.map.dispose(); this.pawMap.dispose();
    for (const { material } of [this.body, this.shade, ...this.paws]) material.dispose();
  }
}
