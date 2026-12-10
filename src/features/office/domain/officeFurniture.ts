/**
 * 가구 템플릿 표 — 종류마다 이름, 차지하는 칸, 길을 막는 모양, 고를 수 있는 색. three 도 DOM 도 없다.
 *
 * 가구 하나(OfficeProp)는 종류 이름·자리(x, z = 차지한 네모의 북서쪽 모서리)·돌린 횟수·색만 담는다. 나머지는 여기서 정한다.
 * 템플릿은 자기 자리의 가운데를 원점으로, +z(남쪽)를 '앞'(사람이 다가서는 쪽)으로 그린다. 한 번 돌리면 앞이 동쪽을 본다.
 *
 * 가구를 더하는 법: ① 이 표에 한 줄(OFFICE_FURNITURE)과 목록 순서(OFFICE_FURNITURE_KINDS), ② 그리는 법을
 * render/officeFurnitureMesh.ts 의 OFFICE_FURNITURE_BUILDERS 에 같은 이름으로. tests/officeFurniture.test.ts 가 둘이 짝인지 본다.
 *
 * 직접 그린 그림도 가구다: 종류 이름이 그 그림의 id(`art-s12-3`)이고, 차지하는 칸은 id 에 적힌 종류와 크기에서 나온다
 * (shared/officeArt.ts). 세워 두기는 가로 칸 수 × 1칸을 차지하고 돌릴 수 없으며 지나갈 수 없다. 바닥에 깔기는 러그처럼
 * 밟고 지나가고 돌릴 수 있다. 그림 자체는 장면이 따로 받는다(OfficeScene.setArt) — 받은 적 없는 그림은 그리지 않는다.
 */
import { officeArtShape } from '../../../shared/officeArt.ts';
import type { OfficeFacing, OfficeProp } from '../../../shared/officeLayout.ts';
import type { OfficeSolid } from './officeGrid.ts';

/**
 * 길을 막는 모양. 'full' 차지한 칸 전부, 'thin' 가운데의 얇은 띠(칸막이), 'slim' 세워 둔 그림의 발밑, 숫자는 가운데에서
 * 그만큼(의자·탁자·화분), null 은 밟고 지나가는 바닥 장식(러그).
 */
export type OfficeFurnitureSolid = 'full' | 'thin' | 'slim' | number | null;

export interface OfficeFurnitureTemplate {
  kind: string;
  name: string;
  /** 돌리지 않았을 때 차지하는 칸(가로 × 세로). */
  w: number;
  d: number;
  solid: OfficeFurnitureSolid;
  /** 앉을 수 있다(의자). */
  seat?: true;
  /** 세워 둔 도트 그림이라 늘 화면을 본다. 돌릴 수 없다(화분). */
  upright?: true;
  /** 고를 수 있는 색. 첫 색이 기본이다. */
  colors: readonly string[];
}

const WOOD = ['#d8b98f', '#e9e4d8', '#8a6f5a', '#55597a'] as const;

export const OFFICE_FURNITURE: Readonly<Record<string, OfficeFurnitureTemplate>> = {
  desk: { kind: 'desk', name: '책상', w: 2, d: 1, solid: 'full', colors: WOOD },
  chair: { kind: 'chair', name: '의자', w: 1, d: 1, solid: 0.3, seat: true, colors: ['#55597a', '#7a70d8', '#b9684a', '#2f8f86'] },
  sofa: { kind: 'sofa', name: '소파', w: 3, d: 1, solid: 'full', colors: ['#7a70d8', '#b9684a', '#4f8a5b', '#55597a'] },
  table: { kind: 'table', name: '탁자', w: 1, d: 1, solid: 0.45, colors: WOOD },
  shelf: { kind: 'shelf', name: '책장', w: 2, d: 1, solid: 'full', colors: ['#7d6858', '#d8b98f', '#55597a'] },
  cabinet: { kind: 'cabinet', name: '수납장', w: 2, d: 1, solid: 'full', colors: ['#d8b98f', '#e9e4d8', '#8a6f5a'] },
  partition: { kind: 'partition', name: '칸막이', w: 2, d: 1, solid: 'thin', colors: ['#bdb5a7', '#7a70d8', '#4b4a6a', '#2f8f86'] },
  plant: { kind: 'plant', name: '화분', w: 1, d: 1, solid: 0.3, upright: true, colors: ['#b9684a', '#e9e4d8', '#55597a'] },
  rug: { kind: 'rug', name: '러그', w: 4, d: 4, solid: null, colors: ['#4b4a6a', '#7b5a4a', '#3c6f49', '#55597a'] },
};

/** 꾸미기 목록에 보이는 순서. */
export const OFFICE_FURNITURE_KINDS: readonly string[] = ['desk', 'chair', 'sofa', 'table', 'shelf', 'cabinet', 'partition', 'plant', 'rug'];

/** 직접 그린 그림의 템플릿. 종류·크기마다 하나씩 만들어 두고 돌려 쓴다(여덟 가지뿐이다). 고를 색은 없다. */
const ART_TEMPLATES = new Map<string, OfficeFurnitureTemplate>();
function officeArtFurniture(id: string): OfficeFurnitureTemplate | null {
  const shape = officeArtShape(id);
  if (!shape) return null;
  const key = `${shape.kind}${shape.tw}${shape.th}`;
  let template = ART_TEMPLATES.get(key);
  if (!template) {
    template = shape.kind === 'stand'
      ? { kind: 'art', name: '세운 그림', w: shape.tw, d: 1, solid: 'slim', upright: true, colors: [] }
      : { kind: 'art', name: '바닥 그림', w: shape.tw, d: shape.th, solid: null, colors: [] };
    ART_TEMPLATES.set(key, template);
  }
  return template;
}

/** 종류 이름으로 템플릿을 찾는다. 직접 그린 그림의 id 도 받는다. 모르는 이름('toString' 같은 물려받은 이름 포함)이면 null. */
export function officeFurniture(kind: unknown): OfficeFurnitureTemplate | null {
  if (typeof kind !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(OFFICE_FURNITURE, kind) ? OFFICE_FURNITURE[kind] : officeArtFurniture(kind);
}

type PlacedProp = Pick<OfficeProp, 'kind' | 'x' | 'z' | 'rot'>;

/** 가구의 색. 고른 색이 없으면 템플릿의 첫 색. */
export function officePropTint(prop: Pick<OfficeProp, 'kind' | 'tint'>): string {
  return prop.tint ?? officeFurniture(prop.kind)?.colors[0] ?? '#8a8c9a';
}

/** 돌린 횟수를 반영한 차지하는 칸. 홀수 번 돌리면 가로와 세로가 바뀐다(2×1 ↔ 1×2). 모르는 종류면 null. */
export function officePropSize(prop: Pick<OfficeProp, 'kind' | 'rot'>): { w: number; d: number } | null {
  const template = officeFurniture(prop.kind);
  if (!template) return null;
  return prop.rot % 2 ? { w: template.d, d: template.w } : { w: template.w, d: template.d };
}

/** 차지하는 네모(칸 단위). 모르는 종류면 null. */
export function officePropRect(prop: PlacedProp): OfficeSolid | null {
  const size = officePropSize(prop);
  return size ? { x0: prop.x, z0: prop.z, x1: prop.x + size.w, z1: prop.z + size.d } : null;
}

/** 길을 막는 네모. 러그와 모르는 종류는 null(막지 않는다). */
export function officePropSolid(prop: PlacedProp): OfficeSolid | null {
  const template = officeFurniture(prop.kind), rect = officePropRect(prop);
  if (!template || !rect || template.solid === null) return null;
  const cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2;
  if (template.solid === 'full') return { x0: rect.x0 + 0.02, z0: rect.z0 + 0.02, x1: rect.x1 - 0.02, z1: rect.z1 - 0.02 };
  if (template.solid === 'thin') {
    return prop.rot % 2
      ? { x0: cx - 0.1, z0: rect.z0 + 0.02, x1: cx + 0.1, z1: rect.z1 - 0.02 }
      : { x0: rect.x0 + 0.02, z0: cz - 0.1, x1: rect.x1 - 0.02, z1: cz + 0.1 };
  }
  if (template.solid === 'slim') {
    // 세워 둔 그림의 발밑: 가로는 그림 폭에서 조금 안쪽, 앞뒤로는 얇게.
    const half = Math.max(0.3, (rect.x1 - rect.x0) / 2 - 0.2);
    return { x0: cx - half, z0: cz - 0.2, x1: cx + half, z1: cz + 0.2 };
  }
  return { x0: cx - template.solid, z0: cz - template.solid, x1: cx + template.solid, z1: cz + template.solid };
}

/** 가구 목록 → 칸 지도에 넘길 '길을 막는 네모' 목록(buildOfficeGrid 의 solids). */
export function officeFurnitureSolids(props: readonly PlacedProp[]): OfficeSolid[] {
  const solids: OfficeSolid[] = [];
  for (const prop of props) {
    const solid = officePropSolid(prop);
    if (solid) solids.push(solid);
  }
  return solids;
}

/** 의자를 돌린 횟수별로 앉은 사람이 보는 쪽. 돌리지 않은 의자는 등받이가 남쪽이라 북쪽(책상 쪽)을 본다. */
export const OFFICE_SEAT_FACES: readonly OfficeFacing[] = ['U', 'L', 'D', 'R'];

export interface OfficeSeat {
  /** 의자의 가구 id. */
  id: string;
  /** 앉는 자리(의자의 가운데). */
  x: number;
  z: number;
  face: OfficeFacing;
}

/** 가구 목록에서 앉을 수 있는 자리들. */
export function officeSeats(props: readonly OfficeProp[]): OfficeSeat[] {
  const seats: OfficeSeat[] = [];
  for (const prop of props) {
    const template = officeFurniture(prop.kind), rect = officePropRect(prop);
    if (template?.seat && rect) seats.push({ id: prop.id, x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2, face: OFFICE_SEAT_FACES[prop.rot] });
  }
  return seats;
}
