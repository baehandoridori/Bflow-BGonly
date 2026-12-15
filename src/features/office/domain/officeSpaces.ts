/**
 * 공간 — 실내와 테라스(바깥)는 서로 다른 '공간'이다. 한 공간에 있으면 다른 공간은 그려지지 않는다. three·DOM 이 없다.
 *
 *  - 공간 번호: 0 은 실내(종류가 없는 방 모두), 1 부터는 바깥 — 벽을 맞대고 붙은 테라스 방끼리 한 공간이다.
 *  - **무엇을 그릴지는 officeSpaceShown 하나가 정한다**: 보는 사람이 있는 공간(view)과 그것이 놓인 공간이 같을 때만 그린다.
 *    꾸미는 중이면 view 가 null 이고 모두 그린다. 방 · 벽 · 가구 · 사람(officePersonShown) · 가스 · 이름표가 모두 이 함수를 거친다
 *    — 2단계에서 다른 사람을 그릴 때도 이 함수에 그 사람의 자리를 넘겨 정한다.
 *  - 실내와 테라스를 잇는 길 둘: ① 맞닿아 있으면 보통 문(door)으로 걸어서 넘는다. ② 떨어져 있으면(빈 땅이 OFFICE_PORTAL_REACH 칸
 *    까지) 바깥벽의 테라스 문(terrace)이 건너편 공간을 곧게 마주 볼 때 '그 공간으로 가는 문'(OfficePortal)이 된다 — 문 앞에서 F 로
 *    건너편 문 앞에 선다. 건너편 벽에는 짝이 되는 문(twin)을 그려 준다(저장하지 않는다 — 배치 파일에는 문 하나만 있다).
 *  - 테라스 바깥 둘레의 기본 모습은 난간이다(officeWallLooksShown): 칠한 재질이 있으면 그것이, 무엇이 걸려 있거나 건물(실내)을
 *    가까이 마주 보는 변이면 보통 벽이 선다. 기본값일 뿐이라 파일에는 적지 않는다.
 *
 * 걷는 규칙 · 벽이 서는 자리 · 칸 지도는 방의 종류를 모른다(테라스도 방이다). 달라지는 것은 보이는 것과 공기뿐이다.
 */
import type { OfficeRoom, OfficeWallItem, OfficeWallSide, OfficeWallSkin } from '../../../shared/officeLayout.ts';
import { officeCellWalkable, officeDoorRun, officeHits, officeRoomAt, officeSameRoom, officeWallRunAt } from './officeGrid.ts';
import type { OfficeGrid } from './officeGrid.ts';
import { officeWallEdgeKey, officeWallLooks } from './officeWallSkins.ts';
import type { OfficeWallLook } from './officeWallSkins.ts';

/** 실내의 공간 번호. */
export const OFFICE_INDOOR = 0;
/** 떨어진 두 공간을 문 하나로 이을 수 있는 거리: 사이의 빈 땅이 이 칸 수까지. */
export const OFFICE_PORTAL_REACH = 3;
/** 건너편 벽에 그려 주는 짝 문의 id 꼬리. 꾸미기가 만드는 id(종류-번호)와 겹치지 않는다. 짝 문은 저장하지 않는다. */
export const OFFICE_PORTAL_TWIN = '~out';
/** 문 앞에서 F 가 닿는 거리(칸). */
export const OFFICE_PORTAL_F_REACH = 1.3;

const EPS = 1e-6;

export function officeRoomIsTerrace(room: Pick<OfficeRoom, 'kind'> | undefined): boolean {
  return room?.kind === 'terrace';
}

export interface OfficeSpaces {
  /** 방 번호 → 공간 번호. */
  ofRoom: readonly number[];
  /** 공간의 수(실내 하나 + 바깥). 테라스가 없으면 1. */
  count: number;
}

const ONE_SPACE: OfficeSpaces = { ofRoom: [], count: 1 };

/** 방들을 공간으로 나눈다. 테라스가 하나도 없으면 모두 실내다. */
export function officeSpaces(grid: Pick<OfficeGrid, 'rooms' | 'walls'>): OfficeSpaces {
  const rooms = grid.rooms;
  if (!rooms.some(officeRoomIsTerrace)) return rooms.length ? { ofRoom: rooms.map(() => OFFICE_INDOOR), count: 1 } : ONE_SPACE;
  // 벽을 맞댄 테라스 방끼리 묶는다.
  const head = rooms.map((_, index) => index);
  const find = (index: number): number => { while (head[index] !== index) { head[index] = head[head[index]]; index = head[index]; } return index; };
  for (const run of grid.walls) {
    if (run.other < 0 || !officeRoomIsTerrace(rooms[run.room]) || !officeRoomIsTerrace(rooms[run.other])) continue;
    const a = find(run.room), b = find(run.other);
    if (a !== b) head[Math.max(a, b)] = Math.min(a, b);
  }
  const ofRoom: number[] = [], named = new Map<number, number>();
  let count = 1;
  for (let index = 0; index < rooms.length; index++) {
    if (!officeRoomIsTerrace(rooms[index])) { ofRoom.push(OFFICE_INDOOR); continue; }
    const key = find(index);
    let space = named.get(key);
    if (space === undefined) { space = count; count += 1; named.set(key, space); }
    ofRoom.push(space);
  }
  return { ofRoom, count };
}

/** 그 공간이 바깥(테라스)인지. */
export function officeSpaceOutdoor(space: number): boolean {
  return space > OFFICE_INDOOR;
}

/** 방 번호의 공간. 방이 아니면 -1. */
export function officeSpaceOfRoom(spaces: OfficeSpaces, room: number): number {
  return room >= 0 ? spaces.ofRoom[room] ?? OFFICE_INDOOR : -1;
}

/** 그 자리(칸, 소수)의 공간. 바닥이 아니면 -1. */
export function officeSpaceAt(grid: OfficeGrid, spaces: OfficeSpaces, x: number, z: number): number {
  return officeSpaceOfRoom(spaces, officeRoomAt(grid, Math.floor(x), Math.floor(z)));
}

/**
 * 그릴지: 보는 사람이 있는 공간(view)에서, 공간 space 에 놓인 것이 보이는가. view 가 null 이면(꾸미는 중) 모두 보인다.
 * 어느 공간에도 놓이지 않은 것(space < 0)은 늘 보인다.
 */
export function officeSpaceShown(view: number | null, space: number): boolean {
  return view === null || space < 0 || space === view;
}

/** 그 자리에 선 사람을 그릴지. 사람을 그리는 곳은 모두 이 함수로 정한다(지금은 나, 2단계에서는 다른 사람도). */
export function officePersonShown(grid: OfficeGrid, spaces: OfficeSpaces, view: number | null, at: { x: number; z: number }): boolean {
  return officeSpaceShown(view, officeSpaceAt(grid, spaces, at.x, at.z));
}

/**
 * 칸 (cx, cz) 의 가스를 그릴지: 보는 공간(view)의 방 안일 때만. view 가 null 이면(꾸미는 중, 공간이 하나) 모두 그린다.
 * 방이 아닌 칸(빈 땅)도 그리지 않는다 — 가스는 방 안에만 있지만 그 그림은 가스 칸 반 개(1/8칸)만큼 부드럽게 번져서, 가려진 방의
 * 바깥 가장자리 너머 빈 땅에 가는 줄로 비친다(테라스에서 보면 하늘에 뜬 연두색 실선).
 */
export function officeGasCellShown(grid: OfficeGrid, spaces: OfficeSpaces, view: number | null, cx: number, cz: number): boolean {
  return view === null || officeSpaceOfRoom(spaces, officeRoomAt(grid, cx, cz)) === view;
}

/**
 * 눌러서 걸어갈 자리: (x, z) 에서 가장 가까운 설 수 있는 칸의 가운데 — 지금 보이는 공간(view)의 칸에서만 찾는다.
 * officeNearestFree 는 벽도 공간도 가리지 않아, 하늘 · 빈 땅 · 벽 · 가구를 누르면 보이지 않는 공간의 칸이 잡혀 그리로 걸어 들어간다.
 * view 가 null 이면(꾸미는 중 · 공간이 하나) officeNearestFree 와 같은 답이다. 없으면 null.
 */
export function officeNearestFreeShown(
  grid: OfficeGrid, spaces: OfficeSpaces, view: number | null, x: number, z: number, maxDistance = Infinity,
): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null, bestDistance = maxDistance;
  for (let cz = grid.z0; cz < grid.z0 + grid.d; cz++) for (let cx = grid.x0; cx < grid.x0 + grid.w; cx++) {
    if (!officeCellWalkable(grid, cx, cz)) continue;
    if (view !== null && !officeSpaceShown(view, officeSpaceOfRoom(spaces, officeRoomAt(grid, cx, cz)))) continue;
    const distance = Math.hypot(cx + 0.5 - x, cz + 0.5 - z);
    if (distance < bestDistance) { bestDistance = distance; best = { x: cx + 0.5, z: cz + 0.5 }; }
  }
  return best;
}

/**
 * 그 공간의 방들을 모두 담는 가장 작은 네모(칸). 그 공간에 방이 없으면 null. 카메라가 이 안에 머문다.
 * portals · doors 를 주면 다른 공간으로 가는 문 바로 바깥의 한 칸까지 담는다 — 문이 화면 가장자리에 붙어 가려지지 않게.
 */
export function officeSpaceBounds(
  grid: Pick<OfficeGrid, 'rooms'>, spaces: OfficeSpaces, space: number, portals: readonly OfficePortal[] = [], doors: readonly OfficeSpaceDoor[] = [],
): { x0: number; z0: number; x1: number; z1: number } | null {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  grid.rooms.forEach((room, index) => {
    if (officeSpaceOfRoom(spaces, index) !== space) return;
    for (const rect of room.rects) {
      x0 = Math.min(x0, rect.x); z0 = Math.min(z0, rect.z); x1 = Math.max(x1, rect.x + rect.w); z1 = Math.max(z1, rect.z + rect.d);
    }
  });
  if (!(x0 < x1 && z0 < z1)) return null;
  for (const portal of portals) {
    // 문 앞에서 건너편 쪽으로 한 칸: 문이 붙은 쪽이면 near 에서, 건너편이면 far 에서.
    const from = portal.space === space ? portal.near : portal.otherSpace === space ? portal.far : null;
    if (!from) continue;
    const to = from === portal.near ? portal.far : portal.near;
    const cx = Math.floor(from.x + Math.sign(to.x - from.x)), cz = Math.floor(from.z + Math.sign(to.z - from.z));
    x0 = Math.min(x0, cx); z0 = Math.min(z0, cz); x1 = Math.max(x1, cx + 1); z1 = Math.max(z1, cz + 1);
  }
  for (const door of doors) {
    // 걸어서 넘는 문도 같다: 건너편 문 앞의 한 칸까지.
    if (!door.sides.some((side) => side.space === space)) continue;
    for (const side of door.sides) {
      if (side.space === space) continue;
      const cx = Math.floor(side.front.x), cz = Math.floor(side.front.z);
      x0 = Math.min(x0, cx); z0 = Math.min(z0, cz); x1 = Math.max(x1, cx + 1); z1 = Math.max(z1, cz + 1);
    }
  }
  return { x0, z0, x1, z1 };
}

const flatSide = (side: OfficeWallSide) => side === 'N' || side === 'S';
/** 벽에서 바깥으로 한 칸: 북 · 서는 -1, 남 · 동은 +1. */
const outward = (side: OfficeWallSide) => (side === 'N' || side === 'W' ? -1 : 1);
const OPPOSITE: Readonly<Record<OfficeWallSide, OfficeWallSide>> = { N: 'S', S: 'N', W: 'E', E: 'W' };

/**
 * 바깥벽의 한 구간(side · line · from~to)에서 곧게 바깥으로 나가며 처음 만나는 바닥. 사이의 빈 땅은 reach 칸까지다.
 * 구간의 폭 전체가 같은 방의 바닥에 닿아야 한다(일부만 닿거나 두 방에 걸치면 null). across 는 그 바닥 칸의 줄(가로 벽이면 z).
 */
function facing(grid: OfficeGrid, side: OfficeWallSide, line: number, from: number, to: number, reach: number): { room: number; across: number } | null {
  const flat = flatSide(side), out = outward(side), first = out < 0 ? line - 1 : line;
  const c0 = Math.floor(from + EPS), c1 = Math.ceil(to - EPS) - 1;
  for (let step = 1; step <= reach; step++) {
    const across = first + out * step;
    let room = -2;
    for (let c = c0; c <= c1; c++) {
      const here = flat ? officeRoomAt(grid, c, across) : officeRoomAt(grid, across, c);
      if (room === -2) room = here; else if (here !== room) return null;
    }
    if (room >= 0) return { room, across };
  }
  return null;
}

/** 떨어진 두 공간을 잇는 문. */
export interface OfficePortal {
  /** 저장된 테라스 문(벽붙이)의 id. */
  id: string;
  door: OfficeWallItem;
  /** 건너편 벽에 그려 주는 짝. 건너편에도 마주 보는 테라스 문이 이미 붙어 있으면 null(그 문이 짝이다). */
  twin: OfficeWallItem | null;
  /** 문이 붙은 방과 건너편 방(번호), 그 공간. */
  room: number;
  otherRoom: number;
  space: number;
  otherSpace: number;
  /** 문 앞에 서는 자리: 문이 붙은 쪽(near)과 건너편(far). */
  near: { x: number; z: number };
  far: { x: number; z: number };
}

/**
 * 공간을 잇는 문들: 바깥벽에 붙은 테라스 문 가운데, 곧게 바깥으로 OFFICE_PORTAL_REACH 칸 안에 **다른 공간**의 바닥이 있는 것.
 * 건너편 벽의 그 자리에 다른 것(창문 따위)이 붙어 있으면 잇지 않는다.
 */
export function officePortals(grid: OfficeGrid, wallItems: readonly OfficeWallItem[], spaces: OfficeSpaces = officeSpaces(grid)): OfficePortal[] {
  if (spaces.count < 2) return [];
  const portals: OfficePortal[] = [];
  for (const door of wallItems) {
    if (door.kind !== 'terrace') continue;
    const run = officeWallRunAt(grid.walls, door);
    if (!run || run.other >= 0) continue;
    const hit = facing(grid, door.side, door.line, door.from, door.to, OFFICE_PORTAL_REACH);
    if (!hit) continue;
    const space = officeSpaceOfRoom(spaces, run.room), otherSpace = officeSpaceOfRoom(spaces, hit.room);
    if (space === otherSpace) continue;
    const flat = flatSide(door.side), out = outward(door.side);
    const twin: OfficeWallItem = { ...door, id: door.id + OFFICE_PORTAL_TWIN, side: OPPOSITE[door.side], line: out > 0 ? hit.across : hit.across + 1 };
    const twinRun = officeWallRunAt(grid.walls, twin);
    if (!twinRun || twinRun.other >= 0 || twinRun.room !== hit.room) continue;
    const over = wallItems.filter((item) => flatSide(item.side) === flat && item.line === twin.line && item.from < twin.to - EPS && item.to > twin.from + EPS);
    if (over.some((item) => item.kind !== 'terrace')) continue;
    const mid = (door.from + door.to) / 2, inside = door.line - out * 0.5, beyond = hit.across + 0.5;
    portals.push({
      id: door.id, door, twin: over.length ? null : twin, room: run.room, otherRoom: hit.room, space, otherSpace,
      near: flat ? { x: mid, z: inside } : { x: inside, z: mid },
      far: flat ? { x: mid, z: beyond } : { x: beyond, z: mid },
    });
  }
  return portals;
}

/** 그 방 안에서 at 에 가장 가까운, 설 수 있는 칸의 가운데(reach 칸 안에서). 없으면 null. */
function standIn(grid: OfficeGrid, room: number, at: { x: number; z: number }, reach: number): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null, bestDistance = reach;
  const x0 = Math.floor(at.x - reach), x1 = Math.ceil(at.x + reach), z0 = Math.floor(at.z - reach), z1 = Math.ceil(at.z + reach);
  for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
    if (officeRoomAt(grid, cx, cz) !== room || !officeCellWalkable(grid, cx, cz)) continue;
    const distance = Math.hypot(cx + 0.5 - at.x, cz + 0.5 - at.z);
    if (distance < bestDistance) { bestDistance = distance; best = { x: cx + 0.5, z: cz + 0.5 }; }
  }
  return best;
}

/** 문을 지나는 한 번: 어느 쪽 문 앞에서(from) 어느 쪽 문 앞으로(to — 설 수 있는 칸의 가운데), 어느 공간으로 가는지. */
export interface OfficePortalWay {
  portal: OfficePortal;
  /** 지금 서 있는 쪽의 문 앞. */
  from: { x: number; z: number };
  /** 건너가서 설 자리. 문 앞이 가구로 막혀 있으면 그 방 안의 가까운 빈 칸이다. */
  to: { x: number; z: number };
  toRoom: number;
  toSpace: number;
  /** 건너간 뒤 보는 쪽(문을 등진다). */
  dir: 'U' | 'D' | 'L' | 'R';
}

/**
 * 서 있는 자리(at)에서 이 문을 지나면 어디로 가는지. 문이 붙은 방에 있으면 건너편으로, 건너편 방에 있으면 이쪽으로 온다.
 * 둘 다 아니거나, 건너가서 설 자리가 없으면(가구로 꽉 막혔다) null.
 */
export function officePortalWay(grid: OfficeGrid, portal: OfficePortal, at: { x: number; z: number }): OfficePortalWay | null {
  const room = officeRoomAt(grid, Math.floor(at.x), Math.floor(at.z));
  const out = room === portal.room ? true : room === portal.otherRoom ? false : null;
  if (out === null) return null;
  const to = standIn(grid, out ? portal.otherRoom : portal.room, out ? portal.far : portal.near, 2.5);
  if (!to) return null;
  const side = portal.door.side, away: Record<OfficeWallSide, 'U' | 'D' | 'L' | 'R'> = { N: 'U', S: 'D', W: 'L', E: 'R' };
  // 나갈 때는 문 바깥쪽을 보고, 들어올 때는 그 반대쪽을 본다.
  return {
    portal, from: out ? portal.near : portal.far, to, toRoom: out ? portal.otherRoom : portal.room, toSpace: out ? portal.otherSpace : portal.space,
    dir: out ? away[side] : away[OPPOSITE[side]],
  };
}

/** 서 있는 자리에서 F 가 닿는 문(가장 가까운 것)과 그 길. 없으면 null. */
export function officePortalInReach(grid: OfficeGrid, portals: readonly OfficePortal[], at: { x: number; z: number }, reach = OFFICE_PORTAL_F_REACH): OfficePortalWay | null {
  let best: OfficePortalWay | null = null, bestDistance = reach;
  for (const portal of portals) {
    const way = officePortalWay(grid, portal, at);
    if (!way) continue;
    const distance = Math.hypot(way.from.x - at.x, way.from.z - at.z);
    if (distance <= bestDistance) { bestDistance = distance; best = way; }
  }
  return best;
}

/** 맞닿은 두 공간 사이의 보통 문(걸어서 넘는다). */
export interface OfficeSpaceDoor {
  id: string;
  /** 가로 벽(동서로 뻗음)의 문인지, 벽 선, 문의 가운데(벽을 따라 잰 값). */
  flat: boolean;
  line: number;
  mid: number;
  /** 문 양쪽의 공간과, 그쪽에서 문 앞에 서는 자리. */
  sides: ReadonlyArray<{ space: number; front: { x: number; z: number } }>;
}

/** 서로 다른 공간의 두 방 사이에 난 보통 문들. 공간이 하나뿐이면 없다. */
export function officeSpaceDoors(grid: OfficeGrid, wallItems: readonly OfficeWallItem[], spaces: OfficeSpaces = officeSpaces(grid)): OfficeSpaceDoor[] {
  if (spaces.count < 2) return [];
  const doors: OfficeSpaceDoor[] = [];
  for (const item of wallItems) {
    if (item.kind !== 'door') continue;
    const run = officeDoorRun(grid.walls, item);
    if (!run || run.other < 0) continue;
    const here = officeSpaceOfRoom(spaces, run.room), there = officeSpaceOfRoom(spaces, run.other);
    if (here === there) continue;
    // 벽이 적힌 쪽(run.side)의 방은 벽에서 안쪽으로, 건너편 방은 그 반대쪽으로 반 칸.
    const flat = flatSide(run.side), mid = (item.from + item.to) / 2, inward = -outward(run.side) * 0.5;
    const spot = (across: number) => (flat ? { x: mid, z: across } : { x: across, z: mid });
    doors.push({ id: item.id, flat, line: item.line, mid, sides: [{ space: here, front: spot(item.line + inward) }, { space: there, front: spot(item.line - inward) }] });
  }
  return doors;
}

/**
 * at 가까이에 있는, 공간 from 에서 다른 공간으로 넘어가는 보통 문. 문에서 벽을 따라 along 칸, 벽에서 across 칸 안이어야 한다.
 * 돌려주는 것은 그 문과, 건너편 공간 · 이쪽에서 문 앞에 서는 자리(front) · 문을 지나 건너편에서 문 앞에 서는 자리(beyond). 없으면 null.
 */
export function officeSpaceDoorNear(
  doors: readonly OfficeSpaceDoor[], from: number, at: { x: number; z: number }, along: number, across: number,
): { door: OfficeSpaceDoor; to: number; front: { x: number; z: number }; beyond: { x: number; z: number } } | null {
  let best: { door: OfficeSpaceDoor; to: number; front: { x: number; z: number }; beyond: { x: number; z: number } } | null = null, bestDistance = Infinity;
  for (const door of doors) {
    const mine = door.sides.find((side) => side.space === from), other = door.sides.find((side) => side.space !== from);
    if (!mine || !other) continue;
    const off = Math.abs((door.flat ? at.x : at.z) - door.mid), away = Math.abs((door.flat ? at.z : at.x) - door.line);
    if (off > along || away > across) continue;
    const distance = Math.hypot(off, away);
    if (distance < bestDistance) { bestDistance = distance; best = { door, to: other.space, front: mine.front, beyond: other.front }; }
  }
  return best;
}

/** 걸어서 넘는 문의 '곁': 문의 가운데에서 벽을 따라 이만큼, 벽에서 이만큼 안(칸). */
export const OFFICE_SPACE_DOOR_ALONG = 1;
export const OFFICE_SPACE_DOOR_ACROSS = 1.4;

/**
 * F 로 걸어서 지날 수 있는 문: 곁에 서 있고, 내가 선 방에 난 문이고, 문 양쪽의 바로 앞 칸이 비어 있는 것 가운데 가장 가까운 것.
 * 가구로 막아 둔 문이나 벽 건너 옆방의 문은 F 를 눌러도 나갈 수 없으므로 'F 테라스로'라고 알리지 않는다.
 */
export function officeSpaceDoorBeside(grid: OfficeGrid, doors: readonly OfficeSpaceDoor[], from: number, at: { x: number; z: number }): ReturnType<typeof officeSpaceDoorNear> {
  return officeSpaceDoorNear(doors.filter((door) => {
    const mine = door.sides.find((side) => side.space === from);
    if (!mine || !officeSameRoom(grid, at, mine.front)) return false;
    // 문 자리의 가운데 칸(폭이 짝수면 가운데에 닿은 두 칸 가운데 하나라도)이 양쪽 모두 비어 있어야 한다.
    return [-EPS, EPS].some((off) => door.sides.every(({ front }) => officeCellWalkable(grid, Math.floor(front.x + (door.flat ? off : 0)), Math.floor(front.z + (door.flat ? 0 : off)))));
  }), from, at, OFFICE_SPACE_DOOR_ALONG, OFFICE_SPACE_DOOR_ACROSS);
}

/** 그 공간으로 가는 길의 이름: 바깥이면 '테라스', 실내면 '실내'. 안내 글('F 테라스로')에 쓴다. */
export function officeSpaceName(space: number): string {
  return officeSpaceOutdoor(space) ? '테라스' : '실내';
}

const RAIL: OfficeWallLook = { kind: 'rail', dim: 1, blind: 0 };

/** 바닥에 놓인 작은 물건이 난간에서 떨어지는 거리(칸): 난간(OFFICE_RAIL_HEIGHT)이 기본 시점에서 덮는 바닥만큼 — 더 가까우면 난간에 가려 보이지 않는다. */
export const OFFICE_RAIL_CLEAR = 1;

/**
 * 물건이 놓일 자리를 난간에서 떼어 놓는다(looks 는 officeWallLooksShown). 난간은 어느 쪽에서 보느냐에 따라 카메라 앞에 서므로 네 쪽을 다 본다.
 * 옮긴 자리가 벽 · 가구에 걸리면(좁은 테라스) 받은 자리 그대로다.
 */
export function officeOffRail(grid: OfficeGrid, looks: ReadonlyMap<string, OfficeWallLook>, at: { x: number; z: number }): { x: number; z: number } {
  const room = officeRoomAt(grid, Math.floor(at.x), Math.floor(at.z)), to = { x: at.x, z: at.z };
  for (const { side, line, from, to: end, room: of } of room < 0 ? [] : grid.walls) {
    const flat = flatSide(side), along = flat ? at.x : at.z, axis = flat ? 'z' : 'x', inward = side === 'N' || side === 'W' ? 1 : -1;
    if (of !== room || along < from || along >= end || (at[axis] - line) * inward >= OFFICE_RAIL_CLEAR) continue;
    if (looks.get(officeWallEdgeKey(flat ? 'h' : 'v', line, Math.floor(along)))?.kind === 'rail') to[axis] = line + inward * OFFICE_RAIL_CLEAR;
  }
  return officeHits(grid, to.x, to.z) ? at : to;
}

/**
 * 화면에 보이는 벽의 재질(변마다): 칠한 것(wallSkins)에, 테라스 바깥 둘레의 기본 난간을 더한 것. 벽의 평면도(officeWallPlan)가 쓴다.
 * 테라스의 바깥벽 변은 — 칠한 재질이 없고, 걸린 것(창문 · 문 · 짝 문)이 없고, 건물(실내 방)을 OFFICE_PORTAL_REACH 칸 안에서 마주
 * 보지 않으면 — 난간이다. 테라스가 없으면 칠한 것 그대로다(officeWallLooks 와 같은 내용).
 */
export function officeWallLooksShown(grid: OfficeGrid, wallItems: readonly OfficeWallItem[], skins: readonly OfficeWallSkin[] | undefined): Map<string, OfficeWallLook> {
  const looks = officeWallLooks(skins);
  if (!grid.rooms.some(officeRoomIsTerrace)) return looks;
  const spaces = officeSpaces(grid);
  for (const run of grid.walls) {
    if (run.other >= 0 || !officeRoomIsTerrace(grid.rooms[run.room])) continue;
    const flat = flatSide(run.side), dir = flat ? 'h' : 'v';
    for (let at = run.from; at < run.to; at++) {
      const key = officeWallEdgeKey(dir, run.line, at);
      if (looks.has(key)) continue;
      if (wallItems.some((item) => flatSide(item.side) === flat && item.line === run.line && item.from < at + 1 - EPS && item.to > at + EPS)) continue;
      const hit = facing(grid, run.side, run.line, at, at + 1, OFFICE_PORTAL_REACH);
      if (hit && officeSpaceOfRoom(spaces, hit.room) === OFFICE_INDOOR) continue;
      looks.set(key, RAIL);
    }
  }
  return looks;
}
