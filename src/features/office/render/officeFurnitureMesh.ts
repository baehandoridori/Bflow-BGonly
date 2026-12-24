/**
 * 가구를 그리는 법 — 템플릿마다 상자 몇 개와 도트 그림으로 짓는다(임시 그림). DOM 이 없다.
 *
 * 상자의 면은 역할로 칠한다: 윗면(top) · 앞면(front, +z) · 나머지 옆면(side). 가구를 돌려도 면의 색은 그대로다.
 * 같은 색·같은 크기·같은 그림은 한 번만 만들어 돌려 쓴다(OfficeFurnitureKit). 장면이 사라질 때 한꺼번에 치운다.
 *
 * 가구를 더하는 법은 domain/officeFurniture.ts 머리말에 있다. 색은 officeColor() 로만 만든다(officeColor.ts).
 *
 * 직접 그린 그림(종류 이름이 그림의 id)은 표에 없다: setArt 로 받은 그림으로 세워 두거나(화분처럼) 바닥에 깐다(러그처럼).
 * 그림마다 텍스처 하나를 쥐고, 편집기로 고치면 그 텍스처에 다시 담는다 — 놓아 둔 것을 다시 짓지 않아도 함께 바뀐다.
 * 받은 적 없는 그림으로 놓은 가구는 건너뛴다.
 */
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import type { DataTexture, Material, Object3D, ShaderMaterial } from 'three';
import { OFFICE_DESK_ART_SIZE, OFFICE_DESK_FINE_DRAW, OFFICE_DESK_FINE_PHOTO, officeArtShape } from '../../../shared/officeArt.ts';
import type { OfficeArtShape } from '../../../shared/officeArt.ts';
import type { OfficeProp } from '../../../shared/officeLayout.ts';
import { officeDeskArtKind } from '../domain/officeDeskTop.ts';
import { officeArtOfKey, officeFurniture, officeFurnitureInk, officeFurnitureRaise, officePropOption, officePropSize, officePropTint } from '../domain/officeFurniture.ts';
import {
  officeBasinPixels, officeCabinetPixels, officeCoffeePixels, officeCounterPixels, officeDrawerPixels, officeFridgePixels, officeMicrowavePixels, officeMirrorPixels,
  officeParasolPixels, officePlantPixels, officePrinterPixels, officeRugPixels, officeScreenPixels, officeShelfPixels, officeShowcasePixels, officeToiletSeatPixels,
  officeTreePixels, officeWaterPixels, officeTreadmillPixels, officeMeetingTopPixels, officeAquariumPixels, officeAquariumSurface,
} from '../domain/officeFurnitureArt.ts';
import { CAT_FURNITURE_BUILDERS } from '../cat/art/catFurniture.ts';
import { officeArtFaceFor } from '../domain/officeArtFace.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import { mirrorOfficePixels, officeShade } from '../domain/officePixels.ts';
import { readOfficeBlocks } from '../domain/officeBlocks.ts';
import { readOfficeParts } from '../domain/officeParts.ts';
import { blockGeometry, blockMaterial } from './officeBlockMesh.ts';
import { partsGeometry } from './officePartsMesh.ts';
import { officeColor } from './officeColor.ts';
import {
  OFFICE_FINE_LAYER, officeDeskModel, officeDeskModelMaterial, officeFineArtMaterial, officeFineFace, officeFineTexture, officeInkTexture, writeOfficeFineTexture,
} from './officeDeskFine.ts';
import type { OfficeFineView } from './officeDeskFine.ts';
import { officePixelTexture, officeSpriteMaterial, writeOfficePixelTexture } from './officeTexture.ts';
import { officeLitTankMaterial, type OfficeLightLook } from './light/officeLit.ts';

interface Disposable { dispose(): void }

/** 종이 위의 그림(picture 의 paper)이 쓰는 밉맵의 끝: 한 장짜리라 옆 그림이 섞일 일이 없다 — 256점 판을 멀리서 16점까지 줄여 본다. */
const INK_DEEP = 4;

/** 앞뒤 한 장, 양옆 한 장을 모든 수조가 공유한다. */
const TANK_FRONT = 'aquarium:glass', TANK_SIDE = 'aquarium:side';
/** 상자가 많아 처음부터 한 덩이로 짓는 가구: 그리는 부름이 하나다(kit.molded). */
const MOLDED: ReadonlySet<string> = new Set(['cattower', 'catbed']);
/** 유리 상자의 크기와 바닥 중심. 화면에 보이는지 검사할 때도 이 값을 쓴다. */
export const OFFICE_TANK_BOX = [1.76, .75, .64, 0, .91, -.05] as const;
export interface OfficeTankPane { glass: Mesh; basic: Material[]; fine: Material[]; lit?: Material[]; shadow?: Mesh }

type FixedBox = Mesh<BoxGeometry, MeshBasicMaterial[]>;

/** 몸체 상자의 단색 면은 하나로 모으고 그림(모니터, 수납장, 수면)은 원래의 재질마다 나눠 둔다.
 * 각 상자는 위치만 다르며, 가구의 회전과 이동은 부모 묶음이 맡는다. */
function fixedBody(boxes: FixedBox[], pictures: MeshBasicMaterial[]): BufferGeometry {
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], colors: number[] = [];
  const batches: number[][] = [[], ...pictures.map(() => [])];
  for (const { geometry, material, position } of boxes) {
    const offset = positions.length / 3, vertices = geometry.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
      positions.push(vertices.getX(i) + position.x, vertices.getY(i) + position.y, vertices.getZ(i) + position.z);
    }
    normals.push(...geometry.getAttribute('normal').array);
    uvs.push(...geometry.getAttribute('uv').array);
    // BoxGeometry의 면끼리는 꼭짓점을 공유하지 않는다. officeColor로 이미 정한 색을 그대로 옮긴다.
    for (const face of geometry.groups) {
      const paint = material[face.materialIndex!];
      const batch = batches[pictures.indexOf(paint) + 1];
      for (let i = face.start; i < face.start + face.count; i++) {
        const index = offset + geometry.index!.getX(i);
        batch.push(index);
        paint.color.toArray(colors, index * 3);
      }
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new Float32BufferAttribute(positions, 3));
  shape.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  shape.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  shape.setAttribute('color', new Float32BufferAttribute(colors, 3));
  shape.setIndex(batches.flat());
  let first = 0;
  batches.forEach((indices, i) => {
    shape.addGroup(first, indices.length, i);
    first += indices.length;
  });
  return shape;
}

/** 면 하나를 칠하는 것: 색('#rrggbb') 또는 이름 붙은 도트 그림. */
export type OfficeFace = string | { key: string; paint: () => OfficePixels; emission?: number };

/**
 * 세운 그림의 옆면 · 뒷면(v1.164.0 — 그린 것만, 크기는 앞면과 같다). 없거나 null 이면 그쪽에서도 앞면이 보인다.
 * side 는 그림의 오른쪽에서 본 모습이다(왼쪽에서는 좌우를 뒤집어 그린다 — domain/officeArtFace.ts).
 */
export interface OfficeArtFacesGiven { side?: OfficePixels | null; back?: OfficePixels | null }

/** 무대에 지은 세운 그림이 몸에 적어 두는 것(보는 방향이 바뀌면 이것으로 면을 다시 고른다). */
export const OFFICE_ART_MESH = 'officeArt';
export interface OfficeArtMeshNote { id: string; rot: number }

/** 세운 그림의 한 면: 텍스처와 그것을 그리는 재질. */
interface ArtFace { texture: DataTexture; material: ShaderMaterial }
/** 직접 그린 그림 한 장의 무대 쪽 몫. */
interface ArtHeld { shape: OfficeArtShape; texture: DataTexture; material: Material; side: ArtFace | null; flip: ArtFace | null; back: ArtFace | null;
  model?: { geometry: BufferGeometry; material: MeshBasicMaterial };
}

export interface OfficeFurnitureKitParts {
  /** 새로 만든 것을 장면에 맡긴다(장면이 사라질 때 치운다). */
  own: <T extends Disposable>(thing: T) => T;
  /** 맡겼던 것을 지금 치운다(지운 그림의 텍스처와 재질). */
  release: (thing: Disposable) => void;
  /** 발밑이 원점인 1×1 판(세워 둔 그림용)과 그림자. 장면이 사람과 같이 쓴다. */
  spriteGeometry: BufferGeometry;
  shadowGeometry: BufferGeometry;
  shadowMaterial: Material;
  /** 책상 소품의 또렷한 층이 같이 보는 값(officeDeskFine.ts). */
  fine: OfficeFineView;
}

/** 가구를 짓는 도구. 재질과 모양을 이름으로 기억해 두고 돌려 쓴다. 가구를 그리는 법(OfficeFurniturePen)의 붓이다. */
export class OfficeFurnitureKit {
  private readonly parts: OfficeFurnitureKitParts;
  /** 색 · 그림마다의 재질(그림이면 그 텍스처도). 이름은 색('#rrggbb') 또는 `map:그림 이름`. */
  private readonly paints = new Map<string, { material: MeshBasicMaterial; texture: DataTexture | null; fine?: ShaderMaterial; lit?: Material; housing?: BufferGeometry }>();
  private paneCap: MeshBasicMaterial | null = null;
  private paneShadow: MeshBasicMaterial | null = null;
  private readonly boxes = new Map<string, BoxGeometry>();
  private readonly planes = new Map<string, PlaneGeometry>();
  private readonly sprites = new Map<string, { material: ShaderMaterial; texture: DataTexture }>();
  /**
   * 직접 그린 그림: id → 텍스처와 재질(세워 두기는 스프라이트, 바닥에 깔기는 빈 점을 도려낸 판).
   * 세워 두기는 그린 옆면(그대로 · 뒤집은 것)과 뒷면도 쥔다 — 그리지 않은 면은 null 이고 재질도 만들지 않는다(앞면만 있는 그림은 예전과 같다).
   */
  private readonly arts = new Map<string, ArtHeld>();
  /** 세운 그림의 면을 고를 때 쓰는 보는 방향(OfficeTurn). 장면이 방향을 바꿀 때 함께 바꾼다(setTurn). */
  private turn = 0;
  /** 책상 위의 직접 그린 소품: 열쇠(내 것은 `drawn-번호`, 남의 것은 `사람 id/drawn-번호` — officeDeskArtKey) → 텍스처와 재질(늘 화면을 보는 작은 그림). */
  private readonly deskArts = new Map<string, { size: number; texture: DataTexture; material: ShaderMaterial }>();
  /** 미리 그려 둔 책상 소품: 종류 → 상자들을 모은 형상 하나와 그 재질 · 그림(officeDeskModel). 같은 종류는 나눠 쓴다. */
  private readonly models = new Map<string, { geometry: BufferGeometry; texture: DataTexture; material: ShaderMaterial }>();
  /** 앞을 보게 세운 또렷한 그림(모니터의 낙서 · 휴가 팻말): 열쇠 → 텍스처와 재질(picture). */
  private readonly pictures = new Map<string, { texture: DataTexture; material: ShaderMaterial }>();
  /** 또렷한 세운 그림의 판(처음 쓸 때 만든다). */
  private fineFace: PlaneGeometry | null = null;
  /** 지금 짓는 묶음(가구 전체 또는 미리 보기)이 쓴 재질의 이름을 모으는 곳. */
  private used: Set<string> | null = null;

  constructor(parts: OfficeFurnitureKitParts) {
    this.parts = parts;
  }

  /**
   * 이제부터 짓는 것이 쓰는 재질의 이름을 into 에 모은다(null 이면 그만 모은다). 장면이 가구 전체와 미리 보기를 따로 모아 두고,
   * 둘 다 쓰지 않는 색은 sweep 으로 치운다 — 색 고르기 창에서 끄는 동안 지나간 색들이 쌓이지 않게.
   */
  collect(into: Set<string> | null): void {
    this.used = into;
  }

  /** keep 이 아니라고 한 색 · 그림의 재질과 텍스처를 치운다. 치운 개수를 돌려준다. 모양(상자 · 판)은 가짓수가 적어 그대로 둔다. */
  sweep(keep: (key: string) => boolean): number {
    let dropped = 0;
    for (const [key, held] of this.paints) {
      if (keep(key)) continue;
      this.paints.delete(key);
      this.parts.release(held.material);
      if (held.housing) this.parts.release(held.housing);
      if (held.fine) this.parts.release(held.fine);
      if (held.lit) this.parts.release(held.lit);
      if (held.texture) this.parts.release(held.texture);
      dropped++;
    }
    for (const [key, held] of this.sprites) {
      if (keep(`sprite:${key}`)) continue;
      this.sprites.delete(key);
      this.parts.release(held.material);
      this.parts.release(held.texture);
      dropped++;
    }
    for (const [key, held] of this.models) {
      if (keep(`model:${key}`)) continue;
      this.models.delete(key);
      for (const thing of [held.material, held.texture, held.geometry]) this.parts.release(thing);
      dropped++;
    }
    for (const [key, held] of this.pictures) {
      if (keep(`picture:${key}`)) continue;
      this.pictures.delete(key);
      this.parts.release(held.material);
      this.parts.release(held.texture);
      dropped++;
    }
    return dropped;
  }

  /** 쥐고 있는 색 · 그림 재질의 수(점검용). */
  paintCount(): number {
    return this.paints.size + this.sprites.size + this.models.size + this.pictures.size;
  }

  /** 불을 끄면 같은 텍스처가 발광 지도도 겸한다. 놓인 가구나 재질은 다시 만들지 않는다. */
  writeAquarium(front: OfficePixels, side: OfficePixels): boolean {
    const a = this.paints.get(`map:${TANK_FRONT}`)?.texture, b = this.paints.get(`map:${TANK_SIDE}`)?.texture;
    return !!a && !!b && writeOfficeFineTexture(a, front) && writeOfficeFineTexture(b, side);
  }

  /** 수조의 몸체(테두리 · 뚜껑 · 받침)만 한 덩이로 묶는다. 움직이는 유리와 미리보기는 따로 남긴다.
   *  책상 · 의자처럼 여러 개 놓는 가구는 OfficeFurnitureBatches 가 묶으므로 여기서 다루지 않는다. */
  batchBody(group: Group, prop: Pick<OfficeProp, 'kind' | 'tint'>): void {
    if (prop.kind !== 'aquarium') return;
    const boxes = group.children.filter((mesh): mesh is FixedBox =>
      mesh.name !== TANK_FRONT && mesh instanceof Mesh && mesh.geometry instanceof BoxGeometry && Array.isArray(mesh.material));
    if (!boxes.length) return;
    const pictures = [...new Set(boxes.flatMap(box => box.material.filter(face => face.map)))];
    // 같은 색끼리 공유하고, 마지막 수조가 사라지면 sweep에서 해제한다.
    const key = `body:${prop.kind}:${officePropTint(prop)}`;
    this.used?.add(key);
    let frame = this.paints.get(key);
    if (!frame) {
      frame = { material: this.parts.own(new MeshBasicMaterial({ vertexColors: true })), texture: null,
        housing: this.parts.own(fixedBody(boxes, pictures)) };
      this.paints.set(key, frame);
    }
    group.remove(...boxes);
    group.add(new Mesh(frame.housing, [frame.material, ...pictures]));
  }

  /** 상자 여럿을 형상 하나와 그림 한 장으로 짓는다. 같은 종류 · 같은 색은 나눠 쓴다. */
  molded(group: Group, key: string, draw: (pen: OfficeFurniturePen<null>) => void): void {
    const name = `body:${key}`;
    this.used?.add(name);
    let held = this.paints.get(name);
    if (!held) {
      const { geometry, atlas } = officeDeskModel(draw), texture = this.parts.own(officePixelTexture(atlas));
      geometry.setAttribute('color', geometry.getAttribute('tint')).deleteAttribute('tint').computeVertexNormals();
      held = { material: this.parts.own(new MeshBasicMaterial({ map: texture, vertexColors: true })), texture, housing: this.parts.own(geometry) };
      this.paints.set(name, held);
    }
    group.add(new Mesh(held.housing, held.material));
  }

  /** 같은 유리 상자를 또렷한 층에 그릴 때 쓰는 재질. 양끝은 불투명한 테두리에 가려진다. */
  aquariumPane(group: Group): OfficeTankPane | null {
    const glass = group.getObjectByName(TANK_FRONT) as Mesh | undefined;
    const a = this.paints.get(`map:${TANK_FRONT}`), b = this.paints.get(`map:${TANK_SIDE}`);
    if (!glass || !Array.isArray(glass.material) || !a?.texture || !b?.texture) return null;
    a.fine ??= this.parts.own(officeDeskModelMaterial(a.texture, this.parts.fine));
    b.fine ??= this.parts.own(officeDeskModelMaterial(b.texture, this.parts.fine));
    const cap = this.paneCap ??= this.parts.own(new MeshBasicMaterial({ visible: false }));
    const geometry = glass.geometry;
    if (!geometry.hasAttribute('tint')) {
      const colors = new Float32Array(geometry.getAttribute('position').count * 3).fill(1);
      geometry.setAttribute('tint', new Float32BufferAttribute(colors, 3));
    }
    return { glass, basic: glass.material, fine: [b.fine, b.fine, cap, cap, a.fine, a.fine] };
  }

  /** 소등 시에도 유리의 같은 그림을 같은 광원으로 비춘다. 그림자를 드리우는 상자는 사무실 층에 남긴다. */
  lightAquarium(pane: OfficeTankPane, look: OfficeLightLook): void {
    if (pane.lit) return;
    const a = this.paints.get(`map:${TANK_FRONT}`)!, b = this.paints.get(`map:${TANK_SIDE}`)!;
    a.lit ??= this.parts.own(officeLitTankMaterial(look, a.material, this.parts.fine));
    b.lit ??= this.parts.own(officeLitTankMaterial(look, b.material, this.parts.fine));
    pane.lit = [b.lit, b.lit, pane.fine[2], pane.fine[3], a.lit, a.lit];
    const material = this.paneShadow ??= this.parts.own(new MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    const shadow = new Mesh(pane.glass.geometry, material);
    shadow.position.copy(pane.glass.position);
    shadow.castShadow = true;
    shadow.userData.labSkip = true;
    pane.glass.parent!.add(shadow);
    pane.shadow = shadow;
  }

  private material(face: OfficeFace): MeshBasicMaterial {
    const key = typeof face === 'string' ? face : `map:${face.key}`;
    this.used?.add(key);
    let held = this.paints.get(key);
    if (!held) {
      const fine = typeof face !== 'string' && (face.key === TANK_FRONT || face.key === TANK_SIDE);
      const texture = typeof face === 'string' ? null : this.parts.own(fine ? officeFineTexture(face.paint()) : officePixelTexture(face.paint()));
      held = { material: this.parts.own(new MeshBasicMaterial(texture ? { map: texture } : { color: officeColor(face as string) })), texture };
      if (typeof face !== 'string' && face.emission) held.material.userData.officeEmission = face.emission;
      this.paints.set(key, held);
    }
    return held.material;
  }

  /**
   * 직접 그린 그림을 받는다. 처음이면 텍스처와 재질을 만들고, 이미 있으면 그 텍스처에 다시 담는다(놓아 둔 것이 함께 바뀐다).
   * 크기가 id 에 적힌 규격과 정확히 같을 때만 받는다. id 는 열쇠다 — 손님이 그린 그림은 `<사람>/<그림 id>`(officeGuestArtKey)라 사무실의 그림과 겹치지 않는다.
   * faces: 세운 그림의 옆면 · 뒷면(v1.164.0). 주지 않으면 앞면만 있는 그림이다(예전 그대로). 크기가 앞면과 다른 면은 없는 것으로 본다.
   * 그린 면이 생기거나 없어지면 놓아 둔 것의 재질을 다시 골라야 한다 — 장면이 artFaceSet 을 견주어 relayArt 를 부른다.
   */
  setArt(id: string, pixels: OfficePixels, faces?: OfficeArtFacesGiven): boolean {
    const shape = officeArtShape(officeArtOfKey(id));
    if (!shape || pixels.w !== shape.w || pixels.h !== shape.h) return false;
    let held = this.arts.get(id);
    if (held) { if (!writeOfficePixelTexture(held.texture, pixels)) return false; } else {
      const texture = this.parts.own(officePixelTexture(pixels));
      const material = this.parts.own(shape.kind === 'stand'
        ? officeSpriteMaterial(texture, shape.tw, shape.th)
        : new MeshBasicMaterial({ map: texture, alphaTest: 0.5 }));
      held = { shape, texture, material, side: null, flip: null, back: null };
      this.arts.set(id, held);
    }
    if (shape.kind !== 'stand') return true;
    const fits = (face: OfficePixels | null | undefined): OfficePixels | null => (face && face.w === shape.w && face.h === shape.h ? face : null);
    const side = fits(faces?.side), back = fits(faces?.back);
    const projection = { pixels, side, back };
    const model = readOfficeParts(projection);
    const blocks = model ? null : readOfficeBlocks(projection);
    const geometry = model ? partsGeometry(model) : blocks ? blockGeometry(blocks) : null;
    if (held.model) this.parts.release(held.model.geometry);
    if (geometry) {
      const material = held.model?.material ?? this.parts.own(blockMaterial());
      held.model = { geometry: this.parts.own(geometry), material };
    } else if (held.model) {
      this.parts.release(held.model.material);
      delete held.model;
    }
    held.side = this.artFace(held.side, geometry ? null : side, shape);
    held.flip = this.artFace(held.flip, !geometry && side ? mirrorOfficePixels(side) : null, shape);
    held.back = this.artFace(held.back, geometry ? null : back, shape);
    return true;
  }

  /** 세운 그림의 한 면을 받은 점으로: 없던 면이면 만들고, 있던 면이면 그 텍스처에 다시 담고, 점이 없으면 치운다. */
  private artFace(held: ArtFace | null, pixels: OfficePixels | null, shape: OfficeArtShape): ArtFace | null {
    if (!pixels) { if (held) { this.parts.release(held.material); this.parts.release(held.texture); } return null; }
    if (held && writeOfficePixelTexture(held.texture, pixels)) return held;
    if (held) { this.parts.release(held.material); this.parts.release(held.texture); }
    const texture = this.parts.own(officePixelTexture(pixels));
    return { texture, material: this.parts.own(officeSpriteMaterial(texture, shape.tw, shape.th)) };
  }

  /** 그 그림의 그린 면(장면이 받기 전후를 견준다): '' 앞면만 · 's' 옆 · 'b' 뒤 · 'sb' 둘 다. 없는 그림도 ''. */
  artFaceSet(id: string): string {
    const held = this.arts.get(id);
    // 배치와 미리 보기는 같은 형상을 참조한다. 형상이 바뀌면 두 곳에 새 참조를 연결한다.
    if (held?.model) return 'model-' + held.model.geometry.id;
    return held ? `${held.side ? 's' : ''}${held.back ? 'b' : ''}` : '';
  }

  /** 세운 그림의 면을 고를 보는 방향을 바꾼다. 이미 지은 것은 장면이 relayArt 로 다시 고른다. */
  setTurn(turn: number): void {
    this.turn = turn;
  }

  /** 지금 보는 방향에서 그 그림(놓인 방향 rot)을 그릴 재질. 바닥 그림이나 앞면만 있는 그림은 늘 앞면의 재질이다. */
  private artMaterial(held: ArtHeld, rot: number): Material {
    if (held.model) return held.model.material;
    if (held.shape.kind !== 'stand' || (!held.side && !held.back)) return held.material;
    const face = officeArtFaceFor(this.turn, rot, { side: !!held.side, back: !!held.back });
    return (face === 'side' ? held.side : face === 'sideFlip' ? held.flip : face === 'back' ? held.back : null)?.material ?? held.material;
  }

  /**
   * root 아래에 지은 세운 그림의 재질을 지금 방향 · 지금 면에 맞게 다시 고른다(id 를 주면 그 그림만). 보는 방향이 바뀌었을 때와
   * 그린 면이 생기거나 없어졌을 때만 부른다 — 텍스처를 새로 만들지 않고 재질만 바꿔 끼운다.
   */
  relayArt(root: Object3D, id?: string): void {
    root.traverse((child) => {
      const note = child.userData[OFFICE_ART_MESH] as OfficeArtMeshNote | undefined;
      if (!note || (id !== undefined && note.id !== id)) return;
      const held = this.arts.get(note.id);
      if (held) {
        const mesh = child as Mesh;
        mesh.geometry = held.model?.geometry ?? this.parts.spriteGeometry;
        mesh.material = this.artMaterial(held, note.rot);
        mesh.rotation.y = held.model ? note.rot * Math.PI / 2 : 0;
      }
    });
  }

  /** 지운 그림의 텍스처와 재질을 치운다(옆면 · 뒷면까지). 그 그림으로 놓은 가구는 부르는 쪽이 먼저 치운다. */
  dropArt(id: string): void {
    const held = this.arts.get(id);
    if (!held) return;
    this.arts.delete(id);
    if (held.model) {
      this.parts.release(held.model.geometry);
      this.parts.release(held.model.material);
    }
    this.parts.release(held.material);
    this.parts.release(held.texture);
    for (const face of [held.side, held.flip, held.back]) if (face) { this.parts.release(face.material); this.parts.release(face.texture); }
  }

  hasArt(id: string): boolean {
    return this.arts.has(id);
  }

  hasModel(id: string): boolean {
    return !!this.arts.get(id)?.model;
  }

  /**
   * 직접 그린 그림을 가구처럼 짓는다: 세워 두기는 그림과 발밑 그림자, 바닥에 깔기는 납작한 판. 받은 적 없는 그림이면 false.
   * rot 은 그 가구가 놓인 방향이다 — 세워 두기는 이것과 보는 방향을 견주어 앞 · 옆 · 뒤 가운데 보일 면을 고른다(그린 면이 있을 때만).
   */
  art(parent: Group, id: string, lift: number, rot = 0): boolean {
    const held = this.arts.get(id);
    if (!held) return false;
    const { shape, material } = held;
    if (shape.kind === 'stand') {
      const blob = new Mesh(this.parts.shadowGeometry, this.parts.shadowMaterial);
      blob.rotation.x = -Math.PI / 2;
      blob.scale.set(0.28 * shape.tw, 0.28 * shape.tw * 0.75, 1);
      blob.position.set(0, 0.02, 0);
      const mesh = new Mesh(held.model?.geometry ?? this.parts.spriteGeometry, this.artMaterial(held, rot));
      // 세운 그림의 묶음은 회전하지 않는다. 입체일 때만 실제 형상을 돌려 놓는다.
      if (held.model) mesh.rotation.y = rot * Math.PI / 2;
      mesh.frustumCulled = false;
      mesh.userData[OFFICE_ART_MESH] = { id, rot } satisfies OfficeArtMeshNote;
      parent.add(blob, mesh);
      return true;
    }
    const key = `${shape.tw}|${shape.th}`;
    let geometry = this.planes.get(key);
    if (!geometry) { geometry = this.parts.own(new PlaneGeometry(shape.tw, shape.th)); this.planes.set(key, geometry); }
    const mesh = new Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, 0.011 + lift, 0);
    parent.add(mesh);
    return true;
  }

  /**
   * 책상 위의 직접 그린 소품(한 변이 16 · 64 · 128점인 정사각형)을 받는다. cells 는 그 그림이 서는 크기(칸 — 가로 · 세로 같고, 점이 몇 개든
   * 같다). 처음이거나 점의 수가 달라졌으면 텍스처와 재질을 새로 만들고('new' — 올려 둔 것은 부르는 쪽이 다시 짓는다), 같은 크기면 그
   * 텍스처에 다시 담는다('same' — 올려 둔 것이 함께 바뀐다). 이름이나 크기가 규격과 다르면 받지 않는다(null — 앞의 그림이 남는다).
   * 16점은 도트 세계에, 64 · 128점은 또렷한 층에 그린다(officeDeskFine.ts).
   * id 는 열쇠다(officeDeskArtKey) — 두 사람의 `drawn-1` 은 서로 다른 그림이다.
   */
  setDeskArt(id: string, pixels: OfficePixels, cells: number): 'new' | 'same' | null {
    const size = pixels.w, fine = size === OFFICE_DESK_FINE_DRAW || size === OFFICE_DESK_FINE_PHOTO;
    if (officeDeskArtKind(id) === null || pixels.h !== size || (size !== OFFICE_DESK_ART_SIZE && !fine)) return null;
    const held = this.deskArts.get(id);
    if (held?.size === size) return (fine ? writeOfficeFineTexture : writeOfficePixelTexture)(held.texture, pixels) ? 'same' : null;
    if (held) this.dropDeskArt(id);
    const texture = this.parts.own(fine ? officeFineTexture(pixels) : officePixelTexture(pixels));
    const material = this.parts.own(fine ? officeFineArtMaterial(texture, cells, cells, this.parts.fine) : officeSpriteMaterial(texture, cells, cells));
    this.deskArts.set(id, { size, texture, material });
    return 'new';
  }

  /** 지운 소품 그림의 텍스처와 재질을 치운다. 그 그림으로 올려 둔 소품은 부르는 쪽이 먼저 치운다. */
  dropDeskArt(id: string): void {
    const held = this.deskArts.get(id);
    if (!held) return;
    this.deskArts.delete(id);
    this.parts.release(held.material);
    this.parts.release(held.texture);
  }

  /**
   * 책상 위의 직접 그린 소품을 (x, y, z) 에 세운다(그 묶음의 좌표 — 그림의 아래쪽 가운데가 그 자리다). 늘 화면을 보고, 가려짐은
   * 사람 · 화분과 같은 방식이다. 책상 위의 작은 것이라 그림자는 두지 않는다. 받은 적 없는 그림이면 false.
   */
  deskArt(parent: Group, id: string, x: number, y: number, z: number): boolean {
    const held = this.deskArts.get(id);
    if (!held) return false;
    if (held.size !== OFFICE_DESK_ART_SIZE) {
      this.fine(parent, this.fineFace ??= this.parts.own(officeFineFace()), held.material, x, y, z);
      return true;
    }
    const mesh = new Mesh(this.parts.spriteGeometry, held.material);
    mesh.frustumCulled = false;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return true;
  }

  /**
   * 미리 그려 둔 책상 소품 하나를 (x, y, z) 에 놓는다(그 묶음의 좌표 — 소품의 발밑 가운데). draw 는 원점에 놓인 그 소품의 상자들을 붓으로
   * 그린다. 종류마다 한 번만 불려 형상 하나 · 그림 한 장으로 모이고, 같은 종류는 그것을 나눠 쓴다.
   */
  deskModel(parent: Group, kind: string, draw: (pen: OfficeFurniturePen<null>) => void, x: number, y: number, z: number): void {
    this.used?.add(`model:${kind}`);
    let held = this.models.get(kind);
    if (!held) {
      const { geometry, atlas } = officeDeskModel(draw), texture = this.parts.own(officeFineTexture(atlas));
      held = { geometry: this.parts.own(geometry), texture, material: this.parts.own(officeDeskModelMaterial(texture, this.parts.fine)) };
      this.models.set(kind, held);
    }
    this.fine(parent, held.geometry, held.material, x, y, z);
  }

  /**
   * 또렷한 그림 한 장을 (x, y, z) 에 앞(+z)을 보게 세운다(가운데가 그 자리). key 가 같으면 같은 그림이다. 빈 점은 미리 채워서 준다 — 이 재질은
   * 투명도를 보지 않는다. paper 를 주면 종이 위의 그림이다(모니터의 낙서 — officeInkTexture: 빈 점은 그 색이고, 멀리서도 선이 남는다).
   */
  picture(parent: Group, key: string, pixels: () => OfficePixels, x: number, y: number, z: number, w: number, h: number, paper?: string): void {
    this.used?.add(`picture:${key}`);
    let held = this.pictures.get(key);
    if (!held) {
      const texture = this.parts.own(paper === undefined ? officeFineTexture(pixels()) : officeInkTexture(pixels(), paper));
      held = { texture, material: this.parts.own(paper === undefined ? officeDeskModelMaterial(texture, this.parts.fine) : officeDeskModelMaterial(texture, this.parts.fine, INK_DEEP)) };
      this.pictures.set(key, held);
    }
    const size = `picture|${w}|${h}`;
    let geometry = this.planes.get(size);
    if (!geometry) {
      geometry = this.parts.own(new PlaneGeometry(w, h));
      geometry.setAttribute('tint', new Float32BufferAttribute(new Array<number>(12).fill(1), 3));
      this.planes.set(size, geometry);
    }
    this.fine(parent, geometry, held.material, x, y, z);
  }

  /** 또렷한 층의 물체 하나. 도트 세계를 그리는 카메라에는 보이지 않는다. */
  private fine(parent: Group, geometry: BufferGeometry, material: Material, x: number, y: number, z: number): void {
    const mesh = new Mesh(geometry, material);
    mesh.layers.set(OFFICE_FINE_LAYER);
    mesh.position.set(x, y, z);
    parent.add(mesh);
  }

  /** 바닥(y)에 놓인 상자. faces 는 면 번호(0 동, 1 서, 2 위, 3 아래, 4 남 = 앞, 5 북 = 뒤)로 따로 칠할 면. */
  box(parent: Group, w: number, h: number, d: number, x: number, y: number, z: number, top: OfficeFace, front: OfficeFace, side: OfficeFace, faces?: Readonly<Record<number, OfficeFace>>): void {
    const key = `${w}|${h}|${d}`, sideMaterial = this.material(side);
    let geometry = this.boxes.get(key);
    if (!geometry) { geometry = this.parts.own(new BoxGeometry(w, h, d)); this.boxes.set(key, geometry); }
    const list: Material[] = [sideMaterial, sideMaterial, this.material(top), sideMaterial, this.material(front), sideMaterial];
    if (faces) for (const index of Object.keys(faces)) list[Number(index)] = this.material(faces[Number(index)]);
    const mesh = new Mesh(geometry, list);
    if (typeof front !== 'string' && front.key === TANK_FRONT) mesh.name = TANK_FRONT;
    mesh.position.set(x, y + h / 2, z);
    parent.add(mesh);
  }

  /** 바닥에 납작하게 깔린 판(러그). */
  flat(parent: Group, w: number, d: number, y: number, face: OfficeFace): void {
    const key = `${w}|${d}`;
    let geometry = this.planes.get(key);
    if (!geometry) { geometry = this.parts.own(new PlaneGeometry(w, d)); this.planes.set(key, geometry); }
    const mesh = new Mesh(geometry, this.material(face));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, y, 0);
    parent.add(mesh);
  }

  /** 세워 둔 도트 그림(가로 w칸 × 세로 h칸)과 그 발밑의 그림자. 사람과 같은 방식으로 가려진다. */
  upright(parent: Group, key: string, paint: () => OfficePixels, w: number, h: number, shadow: number): void {
    this.used?.add(`sprite:${key}`);
    let held = this.sprites.get(key);
    if (!held) {
      const texture = this.parts.own(officePixelTexture(paint()));
      held = { material: this.parts.own(officeSpriteMaterial(texture, w, h)), texture };
      this.sprites.set(key, held);
    }
    const blob = new Mesh(this.parts.shadowGeometry, this.parts.shadowMaterial);
    blob.rotation.x = -Math.PI / 2;
    blob.scale.set(shadow, shadow * 0.75, 1);
    blob.position.set(0, 0.02, 0);
    const mesh = new Mesh(this.parts.spriteGeometry, held.material);
    mesh.frustumCulled = false;
    parent.add(blob, mesh);
  }
}

const DARK = ['#3a3d52', '#2b2d3a', '#1c1e27'] as const;
/** 고른 색을 따르지 않는 것의 색(윗면 · 앞면 · 옆면): 쇠, 흰 것(도기 · 잔), 조리대의 돌 상판. */
const STEEL = ['#c9ccd4', '#a9adba', '#8a8e9c'] as const;
const WHITE = ['#f1efe9', '#dcd9d1', '#c4c1b9'] as const;
const STONE = ['#d9d6cf', '#bcb9b1', '#a3a098'] as const;

/**
 * 가구를 짓는 데 쓰는 붓 셋. 장면은 OfficeFurnitureKit(three 의 메시를 만든다)을, 꾸미기 패널의 견본 그림은
 * render/officeFurnitureSketch.ts 의 붓(상자를 받아 적어 작은 도트 그림으로 옮긴다)을 넘긴다 — 같은 그리는 법으로 둘 다 나온다.
 */
export interface OfficeFurniturePen<G> {
  box(parent: G, w: number, h: number, d: number, x: number, y: number, z: number, top: OfficeFace, front: OfficeFace, side: OfficeFace, faces?: Readonly<Record<number, OfficeFace>>): void;
  flat(parent: G, w: number, d: number, y: number, face: OfficeFace): void;
  upright(parent: G, key: string, paint: () => OfficePixels, w: number, h: number, shadow: number): void;
}

/**
 * 가구 하나를 자기 자리의 가운데(바닥)를 원점으로 짓는다. tint 는 고른 색, lift 는 바닥 장식을 살짝 띄우는 높이,
 * opt 는 그 가구의 모양 옵션 값(domain/officeFurniture.ts 의 officePropOption — 책상의 `screens`).
 * 모두 상자에 면마다 색 · 그림을 입혀 짓는다: 어느 쪽에서 봐도 뒷면 · 옆면이 있다(시점을 돌려도 된다).
 */
export type OfficeFurnitureBuilder = <G>(kit: OfficeFurniturePen<G>, group: G, tint: string, lift: number, opt: (key: string) => number) => void;

/** 둥근 것을 상자 둘을 열십자로 겹쳐 흉내 낸다(스툴의 방석 · 쓰레기통 · 둥근 탁자). 가로 · 세로 w, 깎인 쪽은 w − 2·cut. */
function round<G>(kit: OfficeFurniturePen<G>, g: G, w: number, h: number, cut: number, x: number, y: number, z: number, top: OfficeFace, front: OfficeFace, side: OfficeFace): void {
  kit.box(g, w, h, w - cut * 2, x, y, z, top, front, side);
  kit.box(g, w - cut * 2, h, w, x, y, z, top, front, side);
}

/** 조리대 한 칸: 아래 장(고른 색, 문 한 짝)과 돌 상판. 전자레인지 · 커피 머신이 그 위에 놓인다. */
function counter<G>(kit: OfficeFurniturePen<G>, g: G, c: string): void {
  kit.box(g, 0.9, 0.8, 0.8, 0, 0, -0.05, c, { key: `counter:0.9:0.8:1:${c}`, paint: () => officeCounterPixels(c, 0.9, 0.8, 1) }, officeShade(c, -0.48));
  kit.box(g, 0.94, 0.06, 0.88, 0, 0.8, -0.03, STONE[0], STONE[1], STONE[2]);
}

/** 책상 위 모니터 한 대: 받침, 목, 화면(가로 w칸 × 세로 h칸, show 는 띄운 화면). 모니터가 하나뿐이던 때의 것과 같은 치수다. */
function monitor<G>(kit: OfficeFurniturePen<G>, g: G, x: number, w: number, h: number, show: number): void {
  kit.box(g, Math.min(0.26, w * 0.4), 0.04, 0.18, x, 0.77, -0.3, DARK[1], DARK[1], DARK[2]);
  kit.box(g, 0.06, 0.16, 0.05, x, 0.81, -0.3, DARK[1], DARK[1], DARK[2]);
  kit.box(g, w, h, 0.05, x, 0.95, -0.3, DARK[0], { key: `screen:${w}:${h}:${show}`, paint: () => officeScreenPixels(w, h, show) }, DARK[2], { 5: DARK[1] });
}

export const OFFICE_FURNITURE_BUILDERS: Readonly<Record<string, OfficeFurnitureBuilder>> = {
  desk(kit, g, c, _lift, opt) {
    const f = officeShade(c, -0.17), s = officeShade(c, -0.29), l = officeShade(c, -0.4);
    kit.box(g, 1.92, 0.07, 0.94, 0, 0.7, 0, c, f, s);
    kit.box(g, 0.07, 0.7, 0.86, -0.9, 0, 0, s, f, l);
    kit.box(g, 0.07, 0.7, 0.86, 0.9, 0, 0, s, f, l);
    const screens = opt('screens');
    // 모니터가 없는 책상은 윗면을 비워 둔다(키보드 · 마우스도 없다).
    if (screens <= 0) return;
    if (screens === 1) {
      // 모니터(받침, 목, 화면). 옵션이 생기기 전의 책상과 상자 하나 다르지 않다(tests/officeFurniture.test.ts 가 고정).
      kit.box(g, 0.26, 0.04, 0.18, 0, 0.77, -0.3, DARK[1], DARK[1], DARK[2]);
      kit.box(g, 0.06, 0.16, 0.05, 0, 0.81, -0.3, DARK[1], DARK[1], DARK[2]);
      kit.box(g, 0.86, 0.52, 0.05, 0, 0.95, -0.3, DARK[0], { key: 'screen', paint: officeScreenPixels }, DARK[2], { 5: DARK[1] });
    } else if (screens === 2) {
      monitor(kit, g, -0.45, 0.86, 0.52, 0);
      monitor(kit, g, 0.45, 0.86, 0.52, 1);
    } else {
      // 셋은 좁은 화면으로 책상 폭(1.92칸) 안에 나란히 세운다.
      monitor(kit, g, -0.62, 0.6, 0.44, 2);
      monitor(kit, g, 0, 0.6, 0.44, 0);
      monitor(kit, g, 0.62, 0.6, 0.44, 1);
    }
    // 키보드, 마우스.
    kit.box(g, 0.5, 0.03, 0.16, 0, 0.77, 0.14, '#e4ded2', '#bdb5a7', '#a39b8e');
    kit.box(g, 0.08, 0.03, 0.12, 0.4, 0.77, 0.15, '#e4ded2', '#bdb5a7', '#a39b8e');
  },
  chair(kit, g, c) {
    const f = officeShade(c, -0.2), s = officeShade(c, -0.32);
    kit.box(g, 0.36, 0.04, 0.36, 0, 0, 0, DARK[0], DARK[1], DARK[2]);
    kit.box(g, 0.08, 0.4, 0.08, 0, 0, 0, DARK[1], DARK[1], DARK[2]);
    kit.box(g, 0.5, 0.08, 0.5, 0, 0.4, 0, c, f, s);
    kit.box(g, 0.5, 0.5, 0.08, 0, 0.48, 0.24, c, f, s);
  },
  sofa(kit, g, c) {
    const f = officeShade(c, -0.22), s = officeShade(c, -0.36), hi = officeFurnitureRaise(c, 0.12);
    kit.box(g, 2.9, 0.42, 0.9, 0, 0, 0, c, f, s);
    kit.box(g, 2.9, 0.5, 0.22, 0, 0.42, -0.36, hi, f, s);
    kit.box(g, 0.22, 0.2, 0.9, -1.34, 0.42, 0, hi, f, s);
    kit.box(g, 0.22, 0.2, 0.9, 1.34, 0.42, 0, hi, f, s);
    // 방석 사이의 골.
    kit.box(g, 0.03, 0.012, 0.66, -0.41, 0.42, 0.1, s, s, s);
    kit.box(g, 0.03, 0.012, 0.66, 0.41, 0.42, 0.1, s, s, s);
  },
  table(kit, g, c) {
    kit.box(g, 0.9, 0.06, 0.9, 0, 0.36, 0, c, officeShade(c, -0.17), officeShade(c, -0.29));
    kit.box(g, 0.12, 0.36, 0.12, 0, 0, 0, officeShade(c, -0.4), officeShade(c, -0.45), officeShade(c, -0.5));
  },
  shelf(kit, g, c) {
    kit.box(g, 1.9, 2.2, 0.7, 0, 0, -0.1, c, { key: `shelf:${c}`, paint: () => officeShelfPixels(c) }, officeShade(c, -0.28));
  },
  cabinet(kit, g, c) {
    kit.box(g, 1.9, 0.85, 0.8, 0, 0, -0.05, c, { key: `cabinet:${c}`, paint: () => officeCabinetPixels(c) }, officeShade(c, -0.48));
    // 위에 올려 둔 기계 하나.
    kit.box(g, 0.5, 0.55, 0.4, -0.4, 0.85, -0.08, DARK[0], DARK[1], DARK[2]);
    kit.box(g, 0.1, 0.1, 0.04, -0.4, 1.16, 0.14, '#e0675a', '#e0675a', '#e0675a');
  },
  partition(kit, g, c) {
    kit.box(g, 1.96, 1.25, 0.14, 0, 0, 0, officeFurnitureRaise(c, 0.15), c, officeShade(c, -0.2));
    kit.box(g, 1.9, 0.1, 0.22, 0, 0, 0, DARK[1], DARK[1], DARK[2]);
  },
  plant(kit, g, c) {
    kit.upright(g, `plant:${c}`, () => officePlantPixels(c), 1, 1.5, 0.3);
  },
  rug(kit, g, c, lift) {
    kit.flat(g, 4, 4, 0.011 + lift, { key: `rug:${c}`, paint: () => officeRugPixels(c) });
  },

  // ─── 휴게 ───
  sofa2(kit, g, c) {
    const f = officeShade(c, -0.22), s = officeShade(c, -0.36), hi = officeFurnitureRaise(c, 0.12);
    kit.box(g, 1.9, 0.42, 0.9, 0, 0, 0, c, f, s);
    kit.box(g, 1.9, 0.5, 0.22, 0, 0.42, -0.36, hi, f, s);
    kit.box(g, 0.22, 0.2, 0.9, -0.84, 0.42, 0, hi, f, s);
    kit.box(g, 0.22, 0.2, 0.9, 0.84, 0.42, 0, hi, f, s);
    kit.box(g, 0.03, 0.012, 0.66, 0, 0.42, 0.1, s, s, s);
  },
  armchair(kit, g, c) {
    const f = officeShade(c, -0.22), s = officeShade(c, -0.36), hi = officeFurnitureRaise(c, 0.12);
    kit.box(g, 0.9, 0.42, 0.9, 0, 0, 0, c, f, s);
    kit.box(g, 0.9, 0.5, 0.22, 0, 0.42, -0.34, hi, f, s);
    kit.box(g, 0.16, 0.2, 0.68, -0.37, 0.42, 0.11, hi, f, s);
    kit.box(g, 0.16, 0.2, 0.68, 0.37, 0.42, 0.11, hi, f, s);
  },
  stool(kit, g, c) {
    // 쇠 받침과 기둥, 둥근 방석(고른 색).
    round(kit, g, 0.36, 0.04, 0.06, 0, 0, 0, DARK[0], DARK[1], DARK[2]);
    kit.box(g, 0.07, 0.42, 0.07, 0, 0.04, 0, DARK[1], DARK[1], DARK[2]);
    round(kit, g, 0.46, 0.1, 0.08, 0, 0.46, 0, c, officeShade(c, -0.2), officeShade(c, -0.32));
  },
  lowtable(kit, g, c) {
    const f = officeShade(c, -0.17), s = officeShade(c, -0.29), l = officeShade(c, -0.4);
    kit.box(g, 1.7, 0.06, 0.7, 0, 0.3, 0, c, f, s);
    kit.box(g, 1.5, 0.03, 0.5, 0, 0.1, 0, s, l, l);
    for (const x of [-0.78, 0.78]) for (const z of [-0.28, 0.28]) kit.box(g, 0.08, 0.3, 0.08, x, 0, z, l, officeShade(c, -0.45), officeShade(c, -0.5));
  },
  bartable(kit, g, c) {
    kit.box(g, 1.9, 0.07, 0.6, 0, 0.97, 0, c, officeShade(c, -0.17), officeShade(c, -0.29));
    for (const x of [-0.66, 0.66]) {
      kit.box(g, 0.44, 0.04, 0.44, x, 0, 0, DARK[0], DARK[1], DARK[2]);
      kit.box(g, 0.09, 0.93, 0.09, x, 0.04, 0, DARK[1], DARK[1], DARK[2]);
    }
    // 발을 올리는 가로대.
    kit.box(g, 1.32, 0.04, 0.05, 0, 0.26, 0, DARK[0], DARK[1], DARK[2]);
  },

  // ─── 사무 ───
  drawer(kit, g, c) {
    kit.box(g, 0.86, 0.62, 0.84, 0, 0, 0, c, { key: `drawer:${c}`, paint: () => officeDrawerPixels(c) }, officeShade(c, -0.48));
  },
  printer(kit, g, c) {
    // 몸통만 고른 색이다: 용지함, 종이가 나오는 틈, 읽는 판과 덮개, 누름판.
    const f = officeShade(c, -0.17), s = officeShade(c, -0.3), hi = officeFurnitureRaise(c, 0.1);
    kit.box(g, 0.8, 0.55, 0.72, 0, 0, 0, c, { key: `printer:${c}`, paint: () => officePrinterPixels(c) }, s);
    kit.box(g, 0.7, 0.1, 0.62, 0, 0.55, 0, DARK[1], DARK[2], DARK[2]);
    kit.box(g, 0.4, 0.02, 0.3, -0.08, 0.56, 0.22, WHITE[0], WHITE[1], WHITE[2]);
    kit.box(g, 0.8, 0.2, 0.72, 0, 0.65, 0, c, f, s);
    kit.box(g, 0.7, 0.06, 0.46, 0, 0.85, -0.1, hi, f, s);
    kit.box(g, 0.28, 0.05, 0.14, 0.22, 0.85, 0.27, DARK[0], DARK[1], DARK[2]);
    kit.box(g, 0.12, 0.062, 0.08, 0.2, 0.85, 0.27, '#86cfe6', '#5fb3d1', '#5fb3d1');
  },

  // ─── 탕비 ───
  fridge(kit, g, c) {
    kit.box(g, 0.86, 1.9, 0.8, 0, 0, -0.02, officeShade(c, -0.06), { key: `fridge:${c}`, paint: () => officeFridgePixels(c) }, officeShade(c, -0.26), { 5: officeShade(c, -0.34) });
  },
  showcase(kit, g, c) {
    kit.box(g, 0.86, 1.9, 0.8, 0, 0, -0.02, officeShade(c, -0.06), { key: `showcase:${c}`, paint: () => officeShowcasePixels(c) }, officeShade(c, -0.26), { 5: officeShade(c, -0.34) });
  },
  sink(kit, g, c) {
    kit.box(g, 1.9, 0.8, 0.8, 0, 0, -0.05, c, { key: `counter:1.9:0.8:3:${c}`, paint: () => officeCounterPixels(c, 1.9, 0.8, 3) }, officeShade(c, -0.48));
    kit.box(g, 1.94, 0.06, 0.88, 0, 0.8, -0.03, STONE[0], STONE[1], STONE[2]);
    // 개수대(쇠 테와 안쪽), 수전, 오른쪽의 도마와 잔.
    kit.box(g, 0.86, 0.012, 0.56, -0.42, 0.86, 0.02, STEEL[0], STEEL[1], STEEL[2]);
    kit.box(g, 0.74, 0.024, 0.44, -0.42, 0.86, 0.02, '#6f7482', '#6f7482', '#6f7482');
    kit.box(g, 0.06, 0.3, 0.06, -0.42, 0.86, -0.34, STEEL[0], STEEL[1], STEEL[2]);
    kit.box(g, 0.06, 0.05, 0.22, -0.42, 1.11, -0.26, STEEL[0], STEEL[1], STEEL[2]);
    kit.box(g, 0.5, 0.03, 0.34, 0.5, 0.86, 0.04, '#c49a6c', '#a9744f', '#8f6444');
    kit.box(g, 0.11, 0.13, 0.11, 0.8, 0.86, -0.28, WHITE[0], WHITE[1], WHITE[2]);
  },
  microwave(kit, g, c) {
    counter(kit, g, c);
    kit.box(g, 0.7, 0.4, 0.5, 0, 0.86, -0.1, STONE[0], { key: 'microwave', paint: officeMicrowavePixels }, STONE[2]);
  },
  coffee(kit, g, c) {
    counter(kit, g, c);
    // 커피 머신, 물받이, 쌓아 둔 잔.
    kit.box(g, 0.4, 0.5, 0.4, -0.18, 0.86, -0.14, DARK[0], { key: 'coffee', paint: officeCoffeePixels }, DARK[2]);
    kit.box(g, 0.36, 0.03, 0.16, -0.18, 0.86, 0.14, STEEL[0], STEEL[1], STEEL[2]);
    kit.box(g, 0.12, 0.16, 0.12, 0.26, 0.86, -0.12, WHITE[0], WHITE[1], WHITE[2]);
    kit.box(g, 0.1, 0.1, 0.1, 0.28, 0.86, 0.14, '#c49a6c', '#a9744f', '#8f6444');
  },
  water(kit, g, c) {
    // 몸통(고른 색)과 위에 얹은 물통.
    kit.box(g, 0.44, 1.1, 0.44, 0, 0, 0, officeFurnitureRaise(c, 0.08), { key: `water:${c}`, paint: () => officeWaterPixels(c) }, officeShade(c, -0.26));
    kit.box(g, 0.3, 0.36, 0.3, 0, 1.1, 0, '#c3e0f0', '#9cc9e6', '#7fb4d6');
    kit.box(g, 0.18, 0.05, 0.18, 0, 1.46, 0, '#9cc9e6', '#7fb4d6', '#6aa3c8');
  },
  bin(kit, g, c) {
    // 몸통과 테두리는 고른 색, 안쪽은 어둡게 뚫려 보인다.
    round(kit, g, 0.44, 0.5, 0.07, 0, 0, 0, officeShade(c, -0.1), officeShade(c, -0.17), officeShade(c, -0.3));
    round(kit, g, 0.48, 0.05, 0.07, 0, 0.5, 0, officeFurnitureRaise(c, 0.1), c, officeShade(c, -0.14));
    kit.box(g, 0.28, 0.012, 0.28, 0, 0.55, 0, DARK[2], DARK[2], DARK[2]);
  },

  // ─── 화장실 ───
  toilet(kit, g, c) {
    // 도기만 고른 색이다: 받침, 앉는 자리(안쪽의 물이 보인다), 물탱크와 쇠 단추.
    const f = officeShade(c, -0.14), s = officeShade(c, -0.26);
    kit.box(g, 0.36, 0.3, 0.5, 0, 0, 0.08, s, officeShade(c, -0.22), officeShade(c, -0.34));
    kit.box(g, 0.5, 0.12, 0.66, 0, 0.3, 0.1, { key: `toilet:${c}`, paint: () => officeToiletSeatPixels(c) }, f, s);
    kit.box(g, 0.62, 0.52, 0.24, 0, 0.36, -0.34, c, f, s);
    kit.box(g, 0.66, 0.05, 0.28, 0, 0.88, -0.34, officeFurnitureRaise(c, 0.06), f, s);
    kit.box(g, 0.1, 0.02, 0.08, 0, 0.93, -0.34, STEEL[0], STEEL[1], STEEL[2]);
  },
  washbasin(kit, g, c) {
    // 아래 장(고른 색), 흰 대야와 수전, 뒤에 세운 거울.
    kit.box(g, 0.86, 0.74, 0.6, 0, 0, -0.12, c, { key: `counter:0.86:0.74:2:${c}`, paint: () => officeCounterPixels(c, 0.86, 0.74, 2) }, officeShade(c, -0.48));
    kit.box(g, 0.9, 0.1, 0.66, 0, 0.74, -0.1, { key: 'basin', paint: officeBasinPixels }, WHITE[1], WHITE[2]);
    kit.box(g, 0.06, 0.18, 0.06, 0, 0.84, -0.36, STEEL[0], STEEL[1], STEEL[2]);
    kit.box(g, 0.06, 0.04, 0.16, 0, 0.98, -0.29, STEEL[0], STEEL[1], STEEL[2]);
    kit.box(g, 0.74, 0.36, 0.04, 0, 0.84, -0.44, officeShade(c, -0.2), officeShade(c, -0.36), officeShade(c, -0.48));
    kit.box(g, 0.7, 0.8, 0.05, 0, 1.2, -0.44, STEEL[1], { key: 'mirror', paint: officeMirrorPixels }, STEEL[2], { 5: DARK[1] });
  },

  // ─── 야외 ───
  bench(kit, g, c) {
    // 나무 널(고른 색)과 쇠 다리. 앉는 널 셋, 등받이 널 둘.
    const f = officeShade(c, -0.2), s = officeShade(c, -0.32);
    for (const x of [-0.82, 0.82]) {
      kit.box(g, 0.06, 0.38, 0.62, x, 0, 0.04, DARK[0], DARK[1], DARK[2]);
      kit.box(g, 0.06, 0.52, 0.06, x, 0.38, -0.27, DARK[0], DARK[1], DARK[2]);
    }
    for (const z of [-0.12, 0.08, 0.28]) kit.box(g, 1.84, 0.05, 0.17, 0, 0.38, z, c, f, s);
    for (const y of [0.56, 0.76]) kit.box(g, 1.84, 0.14, 0.05, 0, y, -0.22, officeFurnitureRaise(c, 0.1), f, s);
  },
  patiotable(kit, g, c) {
    round(kit, g, 0.5, 0.04, 0.1, 0, 0, 0, DARK[0], DARK[1], DARK[2]);
    kit.box(g, 0.08, 0.64, 0.08, 0, 0.04, 0, DARK[1], DARK[1], DARK[2]);
    round(kit, g, 0.88, 0.05, 0.14, 0, 0.68, 0, c, officeShade(c, -0.17), officeShade(c, -0.29));
  },
  parasol(kit, g, c) {
    // 무거운 받침과 기둥은 쇠, 지붕만 고른 색(흰 천과 번갈아). 지붕은 세 단으로 좁아지며 솟는다.
    const f = officeShade(c, -0.2), s = officeShade(c, -0.32);
    round(kit, g, 0.46, 0.08, 0.08, 0, 0, 0, DARK[0], DARK[1], DARK[2]);
    kit.box(g, 0.07, 2.12, 0.07, 0, 0.08, 0, STEEL[0], STEEL[1], STEEL[2]);
    for (const [size, y, h] of [[1.9, 2.1, 0.08], [1.3, 2.18, 0.1], [0.66, 2.28, 0.1]] as const) {
      kit.box(g, size, h, size, 0, y, 0, { key: `parasol:${size}:${c}`, paint: () => officeParasolPixels(c, size) }, f, s);
    }
    kit.box(g, 0.1, 0.08, 0.1, 0, 2.38, 0, STEEL[0], STEEL[1], STEEL[2]);
  },
  ashtray(kit, g, c) {
    // 받침 · 기둥 · 그릇(고른 색), 그릇 안의 모래와 꽁초 하나.
    const f = officeShade(c, -0.17), s = officeShade(c, -0.3);
    round(kit, g, 0.3, 0.03, 0.05, 0, 0, 0, s, s, officeShade(c, -0.4));
    kit.box(g, 0.06, 0.68, 0.06, 0, 0.03, 0, f, f, s);
    round(kit, g, 0.34, 0.1, 0.06, 0, 0.71, 0, '#bdb5a7', f, s);
    kit.box(g, 0.08, 0.015, 0.03, 0.03, 0.81, 0.02, WHITE[0], WHITE[1], WHITE[2]);
    kit.box(g, 0.02, 0.015, 0.03, 0.08, 0.81, 0.02, '#e0a340', '#e0a340', '#e0a340');
  },
  tree(kit, g, c) {
    kit.upright(g, `tree:${c}`, () => officeTreePixels(c), 1.5, 2.5, 0.42);
  },
};

// 미리보기의 여섯 가구와 고양이의 가구. 목록 그림과 무대가 같은 상자와 도트 면을 쓴다.
const PREVIEW_BUILDERS: Readonly<Record<string, OfficeFurnitureBuilder>> = {
  ...CAT_FURNITURE_BUILDERS,
  treadmill(kit, g, c) {
    const edge = officeShade(c, -.28);
    kit.box(g, .94, .13, 1.9, 0, .02, 0, ...DARK);
    kit.box(g, .72, .02, 1.63, 0, .15, .1, { key: 'belt:' + c, paint: () => officeTreadmillPixels(false, c) }, DARK[1], DARK[2]);
    kit.box(g, .92, .14, .29, 0, .15, -.79, DARK[0], DARK[1], DARK[2]);
    for (const x of [-.412, .412]) {
      kit.box(g, .09, .055, 1.62, x, .15, .102, c, edge, edge);
      kit.box(g, .088, .97, .105, x, .2, -.58, ...STEEL);
      kit.box(g, .096, .085, .69, x, .94, -.32, ...DARK);
      kit.box(g, .1, .09, .09, x, .938, .012, c, c, edge);
    }
    kit.box(g, .9, .08, .15, 0, 1.11, -.58, ...DARK);
    kit.box(g, .76, .28, .13, 0, 1.19, -.61, DARK[0],
      { key: 'dash:' + c, paint: () => officeTreadmillPixels(true, c) }, DARK[2]);
    kit.box(g, .16, .045, .09, 0, 1.12, -.46, '#fa634e', '#c03f45', '#993747');
  },
  benchpress(kit, g, c) {
    const f = officeShade(c, -.17), s = officeShade(c, -.34);
    for (const z of [-.54, .62]) {
      kit.box(g, z > 0 ? .72 : 1.24, .07, .15, 0, 0, z, ...DARK);
      kit.box(g, .14, .3, .13, 0, .07, z, ...STEEL);
    }
    kit.box(g, .18, .1, 1.42, 0, .29, .04, ...DARK);
    kit.box(g, .54, .1, 1.21, 0, .38, -.225, c, f, s);
    kit.box(g, .54, .1, .44, 0, .38, .63, c, f, s);
    for (const sign of [-1, 1]) {
      kit.box(g, .1, 1.13, .12, sign * .56, .07, -.54, ...STEEL);
      kit.box(g, .15, .075, .205, sign * .56, 1.085, -.49, ...DARK);
      kit.box(g, .14, .089, .09, sign * .365, 1.155, -.47, ...DARK);
      // 3단으로 깎은 원판 두 장과 바깥쪽의 색 띠.
      kit.box(g, .19, .49, .29, sign * .76, .955, -.47, ...DARK);
      kit.box(g, .19, .29, .49, sign * .76, 1.055, -.47, ...DARK);
      kit.box(g, .12, .33, .33, sign * .877, 1.035, -.47, c, f, s);
    }
    kit.box(g, 1.96, .07, .07, 0, 1.165, -.47, ...STEEL);
  },
  aquarium(kit, g, c) {
    kit.box(g, 1.9, .85, .8, 0, 0, -.05, c, { key: `cabinet:${c}`, paint: () => officeCabinetPixels(c) }, officeShade(c,-.48));
    const glass = { key: TANK_FRONT, paint: () => officeAquariumPixels(), emission: .53 };
    const side = { key: TANK_SIDE, paint: () => officeAquariumPixels(true), emission: .42 };
    const water = { key: 'aquarium:surface', paint: officeAquariumSurface, emission: .56 };
    kit.box(g, 1.82, .06, .72, 0, .85, -.05, ...DARK);
    kit.box(g, ...OFFICE_TANK_BOX, '#91efff', glass, side, { 3: DARK[2], 5: glass });
    kit.box(g, 1.82, .06, .72, 0, 1.66, -.05, '#756377', '#453955', '#352e45');
    kit.box(g, 1.56, .015, .5, 0, 1.72, -.05, water, '#a3ffff', '#447eaf');
    kit.box(g, .15, .05, .025, .66, 1.665, .315, '#80e7ec', '#94ffc2', '#478694');
  },
  siren(kit, g, c) {
    const f = officeShade(c, -.18), s = officeShade(c, -.32);
    round(kit, g, .55, .075, .08, 0, 0, 0, c, f, s);
    kit.box(g, .15, .8, .15, 0, .075, 0, ...STEEL);
    kit.box(g, .33, .29, .27, 0, .69, 0, c, f, s);
    kit.box(g, .17, .12, .035, 0, .78, .15, '#ffe3ab', '#fc5947', '#bc3543');
    round(kit, g, .57, .14, .09, 0, .98, 0, c, f, s);
    round(kit, g, .5, .055, .08, 0, 1.12, 0, '#ffdc7c', '#efa646', '#c97c39');
    round(kit, g, .46, .3, .07, 0, 1.175, 0, '#ff6256', '#ef343f', '#c0223f');
    round(kit, g, .36, .072, .055, 0, 1.475, 0, '#ff8971', '#fa594e', '#e93547');
    kit.box(g, .075, .16, .018, -.095, 1.288, .233, '#fff1d2', '#ffdeb7', '#ffa18d');
    kit.box(g, .06, .036, .16, -.072, 1.535, .012, '#ffdfbb', '#ffb59d', '#ffb59d');
  },
  gameboard(kit,g,c){
    const wood=['#b27c50','#885136','#663929'] as const;
    for(const x of [-.63,.63])for(const z of [-.63,.63])kit.box(g,.14,.69,.14,x,0,z,...wood);
    kit.box(g,1.84,.16,1.84,0,.65,0,...wood);
    kit.box(g,1.68,.035,1.68,0,.81,0,c,c,c);
    for(const [x,z] of officeFurniture('gameboard')?.rest?.spots ?? []){
      kit.box(g,.34,.38,.34,x,0,z,...wood);
      kit.box(g,.54,.11,.54,x,.38,z,'#cf9250','#9e633c','#83422a');
      kit.box(g,.48,.04,.48,x,.49,z,c,c,c);
    }
    kit.box(g,1.21,.04,1.21,0,.845,0,'#ebc999','#997149','#6b422a');
    for(let i=0;i<6;i++)for(let j=i%2;j<6;j+=2)kit.box(g,.18,.016,.18,(i-2.5)*.18,.886,(j-2.5)*.18,'#724f46','#604034','#664637');
    for(const s of [-1,1]){
      for(const n of [-2,-1,1,2]){
        const a=s>0?'#fff2cd':'#38394a',b=s>0?'#d0b791':'#242837';
        const x=n*.18+.09,z=s*.43;
        kit.box(g,.128,.04,.128,x,.904,z,a,b,b);
        kit.box(g,.074,.11,.074,x,.944,z,a,b,b);
        kit.box(g,.106,.055,.106,x,1.04,z,a,b,b);
      }
    }
    for(let j=0;j<2;j++)kit.box(g,.19,.048,.31,j?.7:-.7,.87,j?-.36:.35,j?'#ffd470':'#fc897a','#f6e0be','#e4caa7');
  },
  meetingtable(kit, g, c) {
    for (const x of [-1.07, 1.07]) {
      kit.box(g, .21, .055, 1.43, x, 0, 0, ...DARK);
      kit.box(g, .13, .61, 1.01, x, .055, 0, ...STEEL);
      kit.box(g, .25, .06, 1.43, x, .645, 0, ...DARK);
    }
    kit.box(g, 2.23, .14, .18, 0, .51, 0, ...DARK);
    kit.box(g, 2.94, .07, 1.72, 0, .7, 0, { key: 'meeting:' + c, paint: () => officeMeetingTopPixels(c) },
      officeShade(c, -.18), officeShade(c, -.29));
  },
  meetingchair(kit, g, c) {
    const f = officeShade(c, -.19), s = officeShade(c, -.33);
    for (const x of [-.278, .278]) {
      kit.box(g, .048, .054, .62, x, 0, 0, ...DARK);
      kit.box(g, .048, .405, .052, x, .05, .246, ...STEEL);
      kit.box(g, .048, .76, .052, x, .05, -.27, ...STEEL);
      kit.box(g, .054, .05, .43, x, .625, -.085, ...DARK);
    }
    kit.box(g, .55, .1, .53, 0, .38, .027, c, f, s);
    kit.box(g, .59, .405, .09, 0, .577, -.286, officeFurnitureRaise(c, .12), c, f, { 5: s });
    kit.box(g, .43, .035, .028, 0, .695, -.239, f, f, f);
  },
  monitor(kit, g, c, _lift, opt) {
    const f = officeShade(c, -.17), s = officeShade(c, -.29), show = opt('display');
    for (const x of [-.285, .285]) {
      kit.box(g, .085, .08, .52, x, .05, 0, c, f, s);
      for (const z of [-.19, .19]) kit.box(g, .1, .074, .1, x, 0, z, ...DARK);
    }
    kit.box(g, .61, .08, .11, 0, .067, 0, c, f, s);
    kit.box(g, .106, 1.09, .085, 0, .14, -.065, ...STEEL);
    kit.box(g, .53, .05, .33, 0, .627, .045, c, f, s);
    kit.box(g, .956, .6, .095, 0, .93, .025, c, f, s, { 5: f });
    kit.box(g, .91, .55, .018, 0, .955, .078, DARK[0], { key: 'mobile:' + show, paint: () => officeScreenPixels(.91, .55, show) }, DARK[2]);
    kit.box(g, .26, .22, .08, 0, 1.12, -.071, c, f, s);
  },
};

export function officeFurnitureBuilder(kind: string): OfficeFurnitureBuilder | null {
  if (Object.prototype.hasOwnProperty.call(PREVIEW_BUILDERS, kind)) return PREVIEW_BUILDERS[kind];
  return Object.prototype.hasOwnProperty.call(OFFICE_FURNITURE_BUILDERS, kind) ? OFFICE_FURNITURE_BUILDERS[kind] : null;
}

/**
 * 가구 하나를 지어 parent 에 넣는다. 모르는 종류면 아무것도 넣지 않고 null.
 * lift 는 바닥 장식(러그)을 나중에 놓은 것일수록 조금 더 띄우는 높이다 — 같은 높이면 겹친 곳이 깜빡인다.
 */
export function buildOfficeProp(kit: OfficeFurnitureKit, prop: Pick<OfficeProp, 'kind' | 'x' | 'z' | 'rot' | 'tint' | 'look'>, parent: Group, lift = 0): Group | null {
  const template = officeFurniture(prop.kind), size = officePropSize(prop);
  const build = officeFurnitureBuilder(prop.kind);
  // 직접 그린 그림은 표에 그리는 법이 없다: 받아 둔 그림이 있을 때만 짓는다.
  if (!template || !size || (!build && !kit.hasArt(prop.kind))) return null;
  const group = new Group();
  group.position.set(prop.x + size.w / 2, 0, prop.z + size.d / 2);
  if (!template.upright) group.rotation.y = prop.rot * Math.PI / 2;
  // 아주 어두운 색은 면이 갈리게 조금 올려 그린다(officeFurnitureInk). 저장된 색은 그대로다.
  const ink = officeFurnitureInk(officePropTint(prop)), opt = (key: string) => officePropOption(prop, key);
  if (build && MOLDED.has(prop.kind)) kit.molded(group, `${prop.kind}:${ink}`, (pen) => build<null>(pen, null, ink, lift, opt)); else if (build) build<Group>(kit, group, ink, lift, opt); else kit.art(group, prop.kind, lift, prop.rot);
  parent.add(group);
  return group;
}
