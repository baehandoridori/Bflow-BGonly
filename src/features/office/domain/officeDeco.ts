/**
 * 꾸미기의 규칙 — 어디에 놓을 수 있는지, 자리 세트, 돌리기, 고르기, 배치를 바꾸는 연산, 되돌리기. three 도 DOM 도 없다.
 *
 * - 가구는 반 칸 단위로 맞춰진다.
 * - 놓을 수 없는 곳: 방 밖(바닥이 없거나 두 방에 걸침), 다른 가구와 겹침, 서 있는 사람 위. 러그는 겹쳐도 된다.
 * - 배치(OfficeDeco)는 바꾸지 않는 값으로 다룬다. 연산은 늘 새 값을 돌려주고, 되돌리기는 앞의 값을 그대로 쥐고 있는다.
 */
import { DEFAULT_OFFICE_LAYOUT, DEFAULT_OFFICE_MY_SEAT, isOfficeHexColor, parseOfficeFloorPattern } from '../../../shared/officeLayout.ts';
import type { OfficeFloorPattern, OfficeFloorPatternKind, OfficeFloorPatternSize, OfficeLayout, OfficeProp } from '../../../shared/officeLayout.ts';
import { buildOfficeGrid, officeRoomAt } from './officeGrid.ts';
import type { OfficeGrid, OfficeSolid } from './officeGrid.ts';
import { officeFurniture, officeFurnitureOption, officeLookWith, officePropOption, officePropRect, officePropSize } from './officeFurniture.ts';

/** 꾸미기가 다루는 한 벌: 배치(방 색 포함)와 내 자리로 정한 의자. 되돌리기는 이 한 덩어리를 기억한다. */
export interface OfficeDeco {
  layout: OfficeLayout;
  mySeat: string | null;
}

/** 아직 id 가 없는 가구(놓으려는 것). */
export type OfficeDraftProp = Omit<OfficeProp, 'id'>;
export interface OfficeFloorPoint { x: number; z: number }

/** 맞닿은 가구끼리는 겹친 것이 아니다. */
const TOUCH = 0.01;
/** 서 있는 사람 둘레로 이만큼은 비워 둔다(칸). */
export const OFFICE_STANDER_MARGIN = 0.2;
/** 책상과 의자를 한 번에 놓는 '자리 세트'의 이름(가구 종류가 아니다). */
export const OFFICE_SEAT_SET = 'set';

export const OFFICE_FLOOR_SWATCHES: readonly string[] = ['#8a6f5a', '#b08b63', '#5f4a3f', '#9a9cab', '#4b5d7a', '#5d7a63', '#a8656a', '#d9d3c7'];
export const OFFICE_WALL_SWATCHES: readonly string[] = ['#cfc8ba', '#ece7dc', '#b9c7c0', '#c3cbdc', '#e2c9c0', '#d9cfa8', '#8f93a6', '#4b4a6a'];

export function officeSnapHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

/** 반 칸에 맞추고, 크기 size 의 것이 칸 지도 밖으로 나가지 않게 당긴다. */
function snapInside(value: number, size: number, min: number, max: number): number {
  return Math.max(min, Math.min(max - size, officeSnapHalf(value)));
}

/** 차지하는 칸이 모두 같은 방의 바닥인지. */
export function officePropOnFloor(grid: OfficeGrid, prop: Pick<OfficeProp, 'kind' | 'x' | 'z' | 'rot'>): boolean {
  const rect = officePropRect(prop);
  if (!rect || !Number.isFinite(rect.x0) || !Number.isFinite(rect.z0)) return false;
  const cx0 = Math.floor(rect.x0 + TOUCH), cx1 = Math.ceil(rect.x1 - TOUCH) - 1, cz0 = Math.floor(rect.z0 + TOUCH), cz1 = Math.ceil(rect.z1 - TOUCH) - 1;
  const room = officeRoomAt(grid, cx0, cz0);
  if (room < 0) return false;
  for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) if (officeRoomAt(grid, cx, cz) !== room) return false;
  return true;
}

export interface OfficeFitOptions {
  /** 이 가구는 빼고 본다(옮기거나 돌리는 중인 자기 자신). */
  skipId?: string;
  /** 서 있는 사람들의 자리. 앉아 있는 사람은 넣지 않는다. */
  standers?: readonly OfficeFloorPoint[];
}

/** 이 자리에 놓을 수 있는지. */
export function officePropFits(grid: OfficeGrid, props: readonly OfficeProp[], prop: OfficeDraftProp, options: OfficeFitOptions = {}): boolean {
  const template = officeFurniture(prop.kind), rect = officePropRect(prop);
  if (!template || !rect || !officePropOnFloor(grid, prop)) return false;
  // 러그는 바닥 장식이라 무엇과도 겹쳐도 된다.
  if (template.solid === null) return true;
  const m = OFFICE_STANDER_MARGIN;
  for (const p of options.standers ?? []) if (p.x > rect.x0 - m && p.x < rect.x1 + m && p.z > rect.z0 - m && p.z < rect.z1 + m) return false;
  for (const other of props) {
    if (other.id === options.skipId) continue;
    const otherRect = officePropRect(other);
    if (!otherRect || officeFurniture(other.kind)?.solid === null) continue;
    if (rect.x0 < otherRect.x1 - TOUCH && rect.x1 > otherRect.x0 + TOUCH && rect.z0 < otherRect.z1 - TOUCH && rect.z1 > otherRect.z0 + TOUCH) return false;
  }
  return true;
}

/**
 * 자리 세트: 2×2칸 안에 책상과 의자를 마주 보게 놓는다. 돌린 횟수마다 두 가구의 자리가 정해져 있다
 * (0 의자가 남쪽, 1 동쪽, 2 북쪽, 3 서쪽 — 의자는 늘 책상을 본다).
 */
const SEAT_SET: ReadonlyArray<ReadonlyArray<readonly [kind: string, x: number, z: number]>> = [
  [['desk', 0, 0], ['chair', 0.5, 1]],
  [['desk', 0, 0], ['chair', 1, 0.5]],
  [['chair', 0.5, 0], ['desk', 0, 1]],
  [['chair', 0, 0.5], ['desk', 1, 0]],
];

/** 지금 고른 것을 놓으면 생길 가구들. 자리는 그 묶음의 북서쪽 모서리를 (0, 0) 으로 적는다. w·d 는 묶음이 차지하는 칸. */
export interface OfficePlaceShape {
  parts: OfficeDraftProp[];
  w: number;
  d: number;
}

/**
 * place 는 가구 종류 이름 또는 OFFICE_SEAT_SET. tint 는 고른 색, look 은 고른 모양 옵션(둘 다 자리 세트에서는 책상의 것).
 * 모르는 이름이면 null. 색 · 옵션을 고르지 않았으면 그 칸을 두지 않는다(예전에 놓던 것과 같은 모양).
 */
export function officePlaceShape(place: string, rot: OfficeProp['rot'], tint?: string, look?: OfficeProp['look']): OfficePlaceShape | null {
  const dress = (part: OfficeDraftProp): OfficeDraftProp => {
    if (tint) part.tint = tint;
    if (look && Object.keys(look).length > 0) part.look = look;
    return part;
  };
  if (place === OFFICE_SEAT_SET) {
    const parts = SEAT_SET[rot].map(([kind, x, z]): OfficeDraftProp => (kind === 'desk' ? dress({ kind, x, z, rot }) : { kind, x, z, rot }));
    return { parts, w: 2, d: 2 };
  }
  const template = officeFurniture(place);
  if (!template) return null;
  const turned: OfficeProp['rot'] = template.upright ? 0 : rot, size = officePropSize({ kind: place, rot: turned });
  if (!size) return null;
  return { parts: [dress({ kind: place, x: 0, z: 0, rot: turned })], w: size.w, d: size.d };
}

/** 가리킨 바닥 자리에 묶음의 가운데가 오도록, 반 칸에 맞춘 북서쪽 모서리. */
export function officePlaceOrigin(grid: OfficeGrid, shape: Pick<OfficePlaceShape, 'w' | 'd'>, point: OfficeFloorPoint): OfficeFloorPoint {
  return {
    x: snapInside(point.x - shape.w / 2, shape.w, grid.x0, grid.x0 + grid.w),
    z: snapInside(point.z - shape.d / 2, shape.d, grid.z0, grid.z0 + grid.d),
  };
}

/** 묶음을 origin 에 놓았을 때의 가구들. */
export function officePlaceParts(shape: OfficePlaceShape, origin: OfficeFloorPoint): OfficeDraftProp[] {
  return shape.parts.map((part) => ({ ...part, x: part.x + origin.x, z: part.z + origin.z }));
}

/** 끌어서 옮길 때: 가리킨 자리에서 잡은 곳(offset)을 뺀 자리를 반 칸에 맞춘다. */
export function officeDragSpot(grid: OfficeGrid, prop: Pick<OfficeProp, 'kind' | 'rot'>, x: number, z: number): OfficeFloorPoint | null {
  const size = officePropSize(prop);
  if (!size) return null;
  return { x: snapInside(x, size.w, grid.x0, grid.x0 + grid.w), z: snapInside(z, size.d, grid.z0, grid.z0 + grid.d) };
}

/** 90도 돌린 모습. 가운데를 지키되 반 칸에 맞춘다(2×1 을 돌리면 1×2 가 된다). 세워 둔 그림은 돌릴 수 없어 null. */
export function officeRotatedProp<T extends Pick<OfficeProp, 'kind' | 'x' | 'z' | 'rot'>>(grid: OfficeGrid, prop: T): T | null {
  const template = officeFurniture(prop.kind), before = officePropSize(prop);
  if (!template || !before || template.upright) return null;
  const rot = ((prop.rot + 1) % 4) as OfficeProp['rot'], after = officePropSize({ kind: prop.kind, rot });
  if (!after) return null;
  const cx = prop.x + before.w / 2, cz = prop.z + before.d / 2;
  return {
    ...prop, rot,
    x: snapInside(cx - after.w / 2, after.w, grid.x0, grid.x0 + grid.w),
    z: snapInside(cz - after.d / 2, after.d, grid.z0, grid.z0 + grid.d),
  };
}

/** 가리킨 자리의 가구. 길을 막는 가구가 러그보다 먼저고, 같은 부류에서는 나중에 놓은 것이 먼저다. */
export function officePickProp(props: readonly OfficeProp[], x: number, z: number): OfficeProp | null {
  for (const flat of [false, true]) {
    for (let i = props.length - 1; i >= 0; i--) {
      const prop = props[i], template = officeFurniture(prop.kind), rect = officePropRect(prop);
      if (!template || !rect || (template.solid === null) !== flat) continue;
      if (x >= rect.x0 && x <= rect.x1 && z >= rect.z0 && z <= rect.z1) return prop;
    }
  }
  return null;
}

/** 여러 가구를 함께 두르는 네모. */
export function officePartsBox(parts: ReadonlyArray<Pick<OfficeProp, 'kind' | 'x' | 'z' | 'rot'>>): OfficeSolid | null {
  let box: OfficeSolid | null = null;
  for (const part of parts) {
    const rect = officePropRect(part);
    if (!rect) continue;
    box = box ? { x0: Math.min(box.x0, rect.x0), z0: Math.min(box.z0, rect.z0), x1: Math.max(box.x1, rect.x1), z1: Math.max(box.z1, rect.z1) } : rect;
  }
  return box;
}

// ─── 배치를 바꾸는 연산 (모두 새 값을 돌려준다) ───

function withProps(deco: OfficeDeco, props: OfficeProp[]): OfficeDeco {
  return { ...deco, layout: { ...deco.layout, props } };
}

/** 새 가구의 id. 'p-숫자' 꼴 가운데 가장 큰 수의 다음. */
function nextPropNumber(props: readonly OfficeProp[]): number {
  let max = 0;
  for (const prop of props) {
    const match = /^p-(\d{1,9})$/.exec(prop.id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return max + 1;
}

/** 가구를 더한다(목록의 끝 = 맨 위). 새로 붙인 id 도 돌려준다. */
export function officeDecoAdd(deco: OfficeDeco, parts: readonly OfficeDraftProp[]): { deco: OfficeDeco; ids: string[] } {
  let n = nextPropNumber(deco.layout.props);
  const added = parts.map((part): OfficeProp => ({ ...part, id: `p-${n++}` }));
  return { deco: withProps(deco, [...deco.layout.props, ...added]), ids: added.map((prop) => prop.id) };
}

/** 가구 하나의 자리·돌린 횟수·색을 바꾼다. 없는 id 면 그대로 돌려준다. */
export function officeDecoPatchProp(deco: OfficeDeco, id: string, patch: Partial<Pick<OfficeProp, 'x' | 'z' | 'rot' | 'tint'>>): OfficeDeco {
  if (!deco.layout.props.some((prop) => prop.id === id)) return deco;
  return withProps(deco, deco.layout.props.map((prop) => (prop.id === id ? { ...prop, ...patch } : prop)));
}

/**
 * 가구 하나의 모양 옵션을 고른다(책상의 모니터 수). 기본값과 같은 값은 적지 않고, 남는 옵션이 없으면 look 칸을 아예 없앤다
 * (옵션이 생기기 전의 파일과 같은 모양). 없는 가구 · 그 가구가 받지 않는 옵션 · 고를 수 없는 값 · 이미 그 값이면 그대로 돌려준다.
 */
export function officeDecoPropOption(deco: OfficeDeco, id: string, key: string, value: number): OfficeDeco {
  const prop = deco.layout.props.find((item) => item.id === id);
  if (!prop || !officeFurnitureOption(prop.kind, key) || officePropOption(prop, key) === value) return deco;
  const look = officeLookWith(prop.kind, prop.look, key, value);
  if (look === prop.look) return deco;
  return withProps(deco, deco.layout.props.map((item) => {
    if (item.id !== id) return item;
    const { look: _dropped, ...bare } = item;
    return look ? { ...bare, look } : bare;
  }));
}

/** 가구를 지운다. 내 자리였다면 내 자리도 없어진다. */
export function officeDecoRemove(deco: OfficeDeco, id: string): OfficeDeco {
  if (!deco.layout.props.some((prop) => prop.id === id)) return deco;
  const next = withProps(deco, deco.layout.props.filter((prop) => prop.id !== id));
  return deco.mySeat === id ? { ...next, mySeat: null } : next;
}

/** 한 종류의 가구를 모두 지운다(직접 그린 그림을 지울 때 그 그림으로 놓은 것들). 없으면 그대로 돌려준다. */
export function officeDecoRemoveKind(deco: OfficeDeco, kind: string): OfficeDeco {
  const props = deco.layout.props.filter((prop) => prop.kind !== kind);
  if (props.length === deco.layout.props.length) return deco;
  const next = withProps(deco, props);
  return deco.mySeat !== null && !props.some((prop) => prop.id === deco.mySeat) ? { ...next, mySeat: null } : next;
}

/** 방 하나의 바닥색이나 벽색을 바꾼다. 색 모양이 아니거나 없는 방이면 그대로 돌려준다. */
export function officeDecoRoomColor(deco: OfficeDeco, roomIndex: number, part: 'floor' | 'wall', hex: string): OfficeDeco {
  const room = deco.layout.rooms[roomIndex];
  if (!room || !isOfficeHexColor(hex) || room[part] === hex) return deco;
  const rooms = deco.layout.rooms.map((item, index) => (index === roomIndex ? { ...item, [part]: hex } : item));
  return { ...deco, layout: { ...deco.layout, rooms } };
}

/** 꾸미기의 방 이름 칸이 받는 글자 수(파일은 48자까지 받는다 — 화면의 제목 아래 한 줄에 들어가는 길이로 줄였다). */
export const OFFICE_ROOM_NAME_INPUT = 12;
/** 꾸미기의 자리 이름 칸이 받는 글자 수(파일은 OFFICE_SEAT_NAME_MAX 까지 받는다 — 의자 위의 작은 이름표에 들어가는 길이). */
export const OFFICE_SEAT_NAME_INPUT = 10;

/** 화면에 아무것도 그려지지 않는 글자들(폭 없는 빈칸 · 채움 글자 · 방향 표시 · 꾸밈 표시). 이름 안에 섞인 것은 그대로 둔다(그림 글자를 잇는 데 쓰인다). */
const UNSEEN = /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0\u{e0000}-\u{e0fff}]/gu;

/**
 * 적어 넣은 이름을 다듬는다: 줄 바꿈 같은 조종 글자는 빈칸으로, 이어진 빈칸은 하나로, 앞뒤 빈칸은 떼고, max 글자에서 자른다.
 * 보이는 글자가 하나도 없으면 빈 이름이다(붙여 넣은 '안 보이는 글자'만으로는 이름이 되지 않는다 — 빈 제목 · 빈 이름표를 남기지 않게).
 */
export function officeNameClean(value: string, max: number): string {
  if (typeof value !== 'string') return '';
  const name = Array.from(value.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, max).join('').trim();
  return name.replace(UNSEEN, '').trim() ? name : '';
}

/** 방의 이름을 바꾼다. 다듬고 나서 빈 이름이거나 지금 이름 그대로면(없는 방이어도) 받은 값을 그대로 돌려준다 — 빈 이름은 예전 이름으로 남는다. */
export function officeDecoRoomName(deco: OfficeDeco, roomIndex: number, name: string): OfficeDeco {
  const room = deco.layout.rooms[roomIndex], next = officeNameClean(name, OFFICE_ROOM_NAME_INPUT);
  if (!room || !next || next === room.name) return deco;
  const rooms = deco.layout.rooms.map((item, index) => (index === roomIndex ? { ...item, name: next } : item));
  return { ...deco, layout: { ...deco.layout, rooms } };
}

/**
 * 자리(의자)의 이름표를 적는다. 빈 이름이면 이름을 지운다 — 남은 것이 없으면 seat 칸을 아예 없앤다(예전 파일과 같은 모양).
 * 앉는 가구가 아니거나 없는 id 거나 달라진 것이 없으면 받은 값을 그대로 돌려준다.
 */
export function officeDecoSeatName(deco: OfficeDeco, id: string, name: string): OfficeDeco {
  const prop = deco.layout.props.find((item) => item.id === id);
  if (!prop || !officeFurniture(prop.kind)?.seat) return deco;
  const next = officeNameClean(name, OFFICE_SEAT_NAME_INPUT);
  if ((prop.seat?.name ?? '') === next) return deco;
  const { seat: before, ...bare } = prop;
  const seat = { ...(next ? { name: next } : {}), ...(before?.owner !== undefined ? { owner: before.owner } : {}) };
  const changed: OfficeProp = seat.name === undefined && seat.owner === undefined ? bare : { ...bare, seat };
  return withProps(deco, deco.layout.props.map((item) => (item.id === id ? changed : item)));
}

/** 바닥 무늬를 바꾸는 한 번: 종류를 바꾸거나(둘째 색 · 크기는 그 무늬의 처음 값으로), 지금 무늬의 둘째 색 · 크기를 다듬는다. */
export interface OfficeFloorPatternPatch {
  kind?: OfficeFloorPatternKind;
  /** null 이면 고른 색을 지우고 바탕색에서 계산한 색으로 돌아간다. */
  second?: string | null;
  size?: OfficeFloorPatternSize;
  /** 직접 그린 것(kind 'art')으로 바꿀 때 이어 깔 바닥 그림의 id. */
  art?: string;
}

function samePattern(a: OfficeFloorPattern | undefined, b: OfficeFloorPattern | undefined): boolean {
  return (a?.kind ?? 'wood') === (b?.kind ?? 'wood') && a?.second === b?.second && (a?.size ?? 2) === (b?.size ?? 2) && a?.art === b?.art;
}

/**
 * 방 하나의 바닥 무늬를 바꾼다. 바닥의 모양(rects) · 벽 · 가구는 건드리지 않는다 — 그림만 달라진다.
 * 기본 무늬(나무 널 · 보통 · 둘째 색 없음)가 되면 pattern 칸을 아예 없앤다(예전 파일과 같은 모양).
 * 받을 수 없는 값(모르는 종류, 색 모양이 아닌 둘째 색, 그림 id 가 아닌 art)이거나 달라진 것이 없으면 그대로 돌려준다.
 */
export function officeDecoRoomPattern(deco: OfficeDeco, roomIndex: number, patch: OfficeFloorPatternPatch): OfficeDeco {
  const room = deco.layout.rooms[roomIndex];
  if (!room) return deco;
  const now = room.pattern, kind = patch.kind ?? now?.kind ?? 'wood', fresh = kind !== (now?.kind ?? 'wood');
  if (patch.second !== undefined && patch.second !== null && !isOfficeHexColor(patch.second)) return deco;
  if (patch.size !== undefined && patch.size !== 1 && patch.size !== 2 && patch.size !== 3) return deco;
  const second = patch.second === null ? undefined : patch.second ?? (fresh ? undefined : now?.second);
  const size = patch.size ?? (fresh ? undefined : now?.size);
  const art = kind === 'art' ? patch.art ?? now?.art : undefined;
  const wanted: Record<string, unknown> = { kind };
  if (second !== undefined) wanted.second = second;
  if (size !== undefined) wanted.size = size;
  if (art !== undefined) wanted.art = art;
  const next = parseOfficeFloorPattern(wanted);
  // 읽기 규칙이 받지 않는 무늬(모르는 종류, 그림 없는 그림 무늬)는 적지 않는다. 기본 무늬는 undefined 로 읽힌다 — 그것은 받는다.
  if (!next && !(kind === 'wood' && second === undefined && (size === undefined || size === 2))) return deco;
  if (samePattern(now, next)) return deco;
  const rooms = deco.layout.rooms.map((item, index) => {
    if (index !== roomIndex) return item;
    const { pattern: _dropped, ...bare } = item;
    return next ? { ...bare, pattern: next } : bare;
  });
  return { ...deco, layout: { ...deco.layout, rooms } };
}

/**
 * 그 id 의 방이 지금 몇 번째인지(없으면 -1). 오래 걸리는 일(타일 그리기)이 '어느 방'을 기억할 때는 번호가 아니라 id 로 기억하고
 * 쓸 때 이것으로 찾는다 — 그사이 다른 방이 걷히거나 되돌려지면 번호는 다른 방을 가리킨다.
 */
export function officeDecoRoomIndex(deco: OfficeDeco, roomId: string | undefined): number {
  return roomId === undefined ? -1 : deco.layout.rooms.findIndex((room) => room.id === roomId);
}

/** 지운 바닥 그림을 무늬로 쓰던 방을 나무 널로 돌린다(그림을 지울 때). 그런 방이 없으면 그대로 돌려준다. */
export function officeDecoDropFloorArt(deco: OfficeDeco, artId: string): OfficeDeco {
  if (!deco.layout.rooms.some((room) => room.pattern?.art === artId)) return deco;
  const rooms = deco.layout.rooms.map((room) => {
    if (room.pattern?.art !== artId) return room;
    const { pattern: _dropped, ...bare } = room;
    return bare;
  });
  return { ...deco, layout: { ...deco.layout, rooms } };
}

/** 의자(나 스툴)를 내 자리로 정한다. 내 자리로 정할 수 없는 가구면 그대로 돌려준다. */
export function officeDecoMySeat(deco: OfficeDeco, id: string): OfficeDeco {
  const prop = deco.layout.props.find((item) => item.id === id);
  if (!prop || !officeFurniture(prop.kind)?.seat || deco.mySeat === id) return deco;
  return { ...deco, mySeat: id };
}

/** 코드에 든 처음 배치와 처음 색. */
export function officeDefaultDeco(): OfficeDeco {
  return { layout: DEFAULT_OFFICE_LAYOUT, mySeat: DEFAULT_OFFICE_MY_SEAT };
}

/**
 * 읽어 온 배치를 이 버전이 쓸 수 있게 고른다: 바닥 밖에 놓인 가구는 빼고, 내 자리가 의자가 아니면 비운다.
 * 고칠 것이 없으면 받은 값을 그대로 돌려준다.
 *
 * 이 버전이 모르는 종류의 가구는 목록에 그대로 둔다 — 그리기·충돌·고르기가 모두 건너뛰어 보이지도 막지도 않지만,
 * 다시 저장할 때 파일에서 사라지지 않는다(새 버전에서 놓은 가구가 옛 버전을 한 번 거쳤다고 지워지면 안 된다).
 */
export function sanitizeOfficeDeco(deco: OfficeDeco): OfficeDeco {
  const grid = buildOfficeGrid(deco.layout);
  const props = deco.layout.props.filter((prop) => officeFurniture(prop.kind) === null || officePropOnFloor(grid, prop));
  const seatOk = deco.mySeat !== null && props.some((prop) => prop.id === deco.mySeat && officeFurniture(prop.kind)?.seat === true);
  const mySeat = seatOk ? deco.mySeat : null;
  if (props.length === deco.layout.props.length && mySeat === deco.mySeat) return deco;
  return { layout: { ...deco.layout, props }, mySeat };
}

// ─── 되돌리기·다시 하기 ───

export interface OfficeHistory<T> {
  /** 되돌아갈 수 있는 앞의 값들(끝이 가장 최근). */
  past: readonly T[];
  /** 다시 할 수 있는 값들(끝이 가장 먼저 다시 할 것). */
  future: readonly T[];
}

export const OFFICE_HISTORY_LIMIT = 80;

export function emptyOfficeHistory<T>(): OfficeHistory<T> {
  return { past: [], future: [] };
}

/** 값을 바꾸기 직전에 부른다: 바꾸기 전의 값을 기억하고, 다시 하기는 비운다. 한도를 넘으면 가장 오래된 것부터 잊는다. */
export function officeHistoryPush<T>(history: OfficeHistory<T>, before: T, limit = OFFICE_HISTORY_LIMIT): OfficeHistory<T> {
  return { past: [...history.past, before].slice(-limit), future: [] };
}

/** 한 단계 되돌린다. 되돌릴 것이 없으면 null. */
export function officeHistoryUndo<T>(history: OfficeHistory<T>, current: T): { history: OfficeHistory<T>; state: T } | null {
  if (history.past.length === 0) return null;
  return { history: { past: history.past.slice(0, -1), future: [...history.future, current] }, state: history.past[history.past.length - 1] };
}

/** 되돌린 것을 다시 한다. 다시 할 것이 없으면 null. */
export function officeHistoryRedo<T>(history: OfficeHistory<T>, current: T): { history: OfficeHistory<T>; state: T } | null {
  if (history.future.length === 0) return null;
  return { history: { past: [...history.past, current], future: history.future.slice(0, -1) }, state: history.future[history.future.length - 1] };
}
