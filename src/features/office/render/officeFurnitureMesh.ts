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
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import type { BufferGeometry, DataTexture, Material, ShaderMaterial } from 'three';
import { officeArtShape } from '../../../shared/officeArt.ts';
import type { OfficeArtShape } from '../../../shared/officeArt.ts';
import type { OfficeProp } from '../../../shared/officeLayout.ts';
import { officeFurniture, officeFurnitureInk, officeFurnitureRaise, officePropSize, officePropTint } from '../domain/officeFurniture.ts';
import { officeCabinetPixels, officePlantPixels, officeRugPixels, officeScreenPixels, officeShelfPixels } from '../domain/officeFurnitureArt.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import { officeShade } from '../domain/officePixels.ts';
import { officeColor } from './officeColor.ts';
import { officePixelTexture, officeSpriteMaterial, writeOfficePixelTexture } from './officeTexture.ts';

interface Disposable { dispose(): void }

/** 면 하나를 칠하는 것: 색('#rrggbb') 또는 이름 붙은 도트 그림. */
export type OfficeFace = string | { key: string; paint: () => OfficePixels };

export interface OfficeFurnitureKitParts {
  /** 새로 만든 것을 장면에 맡긴다(장면이 사라질 때 치운다). */
  own: <T extends Disposable>(thing: T) => T;
  /** 맡겼던 것을 지금 치운다(지운 그림의 텍스처와 재질). */
  release: (thing: Disposable) => void;
  /** 발밑이 원점인 1×1 판(세워 둔 그림용)과 그림자. 장면이 사람과 같이 쓴다. */
  spriteGeometry: BufferGeometry;
  shadowGeometry: BufferGeometry;
  shadowMaterial: Material;
  /** 세워 둔 그림의 가려짐 계산에 쓰는 값(장면의 stretch). */
  stretch: { value: number };
}

/** 가구를 짓는 도구. 재질과 모양을 이름으로 기억해 두고 돌려 쓴다. */
export class OfficeFurnitureKit {
  private readonly parts: OfficeFurnitureKitParts;
  /** 색 · 그림마다의 재질(그림이면 그 텍스처도). 이름은 색('#rrggbb') 또는 `map:그림 이름`. */
  private readonly paints = new Map<string, { material: MeshBasicMaterial; texture: DataTexture | null }>();
  private readonly boxes = new Map<string, BoxGeometry>();
  private readonly planes = new Map<string, PlaneGeometry>();
  private readonly sprites = new Map<string, { material: ShaderMaterial; texture: DataTexture }>();
  /** 직접 그린 그림: id → 텍스처와 재질(세워 두기는 스프라이트, 바닥에 깔기는 빈 점을 도려낸 판). */
  private readonly arts = new Map<string, { shape: OfficeArtShape; texture: DataTexture; material: Material }>();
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
    return dropped;
  }

  /** 쥐고 있는 색 · 그림 재질의 수(점검용). */
  paintCount(): number {
    return this.paints.size + this.sprites.size;
  }

  private material(face: OfficeFace): MeshBasicMaterial {
    const key = typeof face === 'string' ? face : `map:${face.key}`;
    this.used?.add(key);
    let held = this.paints.get(key);
    if (!held) {
      const texture = typeof face === 'string' ? null : this.parts.own(officePixelTexture(face.paint()));
      held = { material: this.parts.own(new MeshBasicMaterial(texture ? { map: texture } : { color: officeColor(face as string) })), texture };
      this.paints.set(key, held);
    }
    return held.material;
  }

  /**
   * 직접 그린 그림을 받는다. 처음이면 텍스처와 재질을 만들고, 이미 있으면 그 텍스처에 다시 담는다(놓아 둔 것이 함께 바뀐다).
   * 크기가 id 에 적힌 규격과 정확히 같을 때만 받는다.
   */
  setArt(id: string, pixels: OfficePixels): boolean {
    const shape = officeArtShape(id);
    if (!shape || pixels.w !== shape.w || pixels.h !== shape.h) return false;
    const held = this.arts.get(id);
    if (held) return writeOfficePixelTexture(held.texture, pixels);
    const texture = this.parts.own(officePixelTexture(pixels));
    const material = this.parts.own(shape.kind === 'stand'
      ? officeSpriteMaterial(texture, shape.tw, shape.th, this.parts.stretch)
      : new MeshBasicMaterial({ map: texture, alphaTest: 0.5 }));
    this.arts.set(id, { shape, texture, material });
    return true;
  }

  /** 지운 그림의 텍스처와 재질을 치운다. 그 그림으로 놓은 가구는 부르는 쪽이 먼저 치운다. */
  dropArt(id: string): void {
    const held = this.arts.get(id);
    if (!held) return;
    this.arts.delete(id);
    this.parts.release(held.material);
    this.parts.release(held.texture);
  }

  hasArt(id: string): boolean {
    return this.arts.has(id);
  }

  /** 직접 그린 그림을 가구처럼 짓는다: 세워 두기는 그림과 발밑 그림자, 바닥에 깔기는 납작한 판. 받은 적 없는 그림이면 false. */
  art(parent: Group, id: string, lift: number): boolean {
    const held = this.arts.get(id);
    if (!held) return false;
    const { shape, material } = held;
    if (shape.kind === 'stand') {
      const blob = new Mesh(this.parts.shadowGeometry, this.parts.shadowMaterial);
      blob.rotation.x = -Math.PI / 2;
      blob.scale.set(0.28 * shape.tw, 0.28 * shape.tw * 0.75, 1);
      blob.position.set(0, 0.02, 0);
      const mesh = new Mesh(this.parts.spriteGeometry, material);
      mesh.frustumCulled = false;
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

  /** 바닥(y)에 놓인 상자. faces 는 면 번호(0 동, 1 서, 2 위, 3 아래, 4 남 = 앞, 5 북 = 뒤)로 따로 칠할 면. */
  box(parent: Group, w: number, h: number, d: number, x: number, y: number, z: number, top: OfficeFace, front: OfficeFace, side: OfficeFace, faces?: Readonly<Record<number, OfficeFace>>): void {
    const key = `${w}|${h}|${d}`, sideMaterial = this.material(side);
    let geometry = this.boxes.get(key);
    if (!geometry) { geometry = this.parts.own(new BoxGeometry(w, h, d)); this.boxes.set(key, geometry); }
    const list: Material[] = [sideMaterial, sideMaterial, this.material(top), sideMaterial, this.material(front), sideMaterial];
    if (faces) for (const index of Object.keys(faces)) list[Number(index)] = this.material(faces[Number(index)]);
    const mesh = new Mesh(geometry, list);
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
      held = { material: this.parts.own(officeSpriteMaterial(texture, w, h, this.parts.stretch)), texture };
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

/** 가구 하나를 자기 자리의 가운데(바닥)를 원점으로 짓는다. tint 는 고른 색, lift 는 바닥 장식을 살짝 띄우는 높이. */
export type OfficeFurnitureBuilder = (kit: OfficeFurnitureKit, group: Group, tint: string, lift: number) => void;

export const OFFICE_FURNITURE_BUILDERS: Readonly<Record<string, OfficeFurnitureBuilder>> = {
  desk(kit, g, c) {
    const f = officeShade(c, -0.17), s = officeShade(c, -0.29), l = officeShade(c, -0.4);
    kit.box(g, 1.92, 0.07, 0.94, 0, 0.7, 0, c, f, s);
    kit.box(g, 0.07, 0.7, 0.86, -0.9, 0, 0, s, f, l);
    kit.box(g, 0.07, 0.7, 0.86, 0.9, 0, 0, s, f, l);
    // 모니터(받침, 목, 화면)와 키보드, 마우스.
    kit.box(g, 0.26, 0.04, 0.18, 0, 0.77, -0.3, DARK[1], DARK[1], DARK[2]);
    kit.box(g, 0.06, 0.16, 0.05, 0, 0.81, -0.3, DARK[1], DARK[1], DARK[2]);
    kit.box(g, 0.86, 0.52, 0.05, 0, 0.95, -0.3, DARK[0], { key: 'screen', paint: officeScreenPixels }, DARK[2], { 5: DARK[1] });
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
};

/**
 * 가구 하나를 지어 parent 에 넣는다. 모르는 종류면 아무것도 넣지 않고 null.
 * lift 는 바닥 장식(러그)을 나중에 놓은 것일수록 조금 더 띄우는 높이다 — 같은 높이면 겹친 곳이 깜빡인다.
 */
export function buildOfficeProp(kit: OfficeFurnitureKit, prop: Pick<OfficeProp, 'kind' | 'x' | 'z' | 'rot' | 'tint'>, parent: Group, lift = 0): Group | null {
  const template = officeFurniture(prop.kind), size = officePropSize(prop);
  const build = Object.prototype.hasOwnProperty.call(OFFICE_FURNITURE_BUILDERS, prop.kind) ? OFFICE_FURNITURE_BUILDERS[prop.kind] : null;
  // 직접 그린 그림은 표에 그리는 법이 없다: 받아 둔 그림이 있을 때만 짓는다.
  if (!template || !size || (!build && !kit.hasArt(prop.kind))) return null;
  const group = new Group();
  group.position.set(prop.x + size.w / 2, 0, prop.z + size.d / 2);
  if (!template.upright) group.rotation.y = prop.rot * Math.PI / 2;
  // 아주 어두운 색은 면이 갈리게 조금 올려 그린다(officeFurnitureInk). 저장된 색은 그대로다.
  if (build) build(kit, group, officeFurnitureInk(officePropTint(prop)), lift); else kit.art(group, prop.kind, lift);
  parent.add(group);
  return group;
}
