/**
 * 칸 지도 — 배치 자료(방 = 네모 묶음)에서 바닥 칸, 벽 구간, 충돌 지도를 만든다. three 도 DOM 도 없다.
 *
 * - 바닥: 방의 네모들이 덮은 칸. 두 방이 겹치면 목록에서 앞선 방의 것이다.
 * - 벽: 직접 그리지 않는다. 바닥 칸과 '같은 방이 아닌 칸'(바닥 없음 또는 다른 방) 사이의 칸 경계에 선다.
 * - 문(door)은 방과 방 사이의 벽 구간 하나 안에, 칸에 딱 맞게 놓였을 때만 그 칸 경계들을 뚫는다(officeDoorRun).
 *   그리는 쪽(domain/officeWalls.ts → render/OfficeScene.ts)도 같은 함수로 문 자리를 비운다 — 보이는 것과 지나가는 것이 한 규칙이다.
 * - 가구처럼 길을 막는 것은 네모(solid) 목록으로 받는다(이 PR 에서는 비어 있다).
 */
import type { OfficeLayout, OfficeRoom, OfficeWallItem, OfficeWallSide } from '../../../shared/officeLayout.ts';

/** 캐릭터 몸의 반지름(칸). 벽·가구와 이만큼 떨어진다. */
export const OFFICE_BODY_RADIUS = 0.27;
/** 북쪽 벽 앞에서는 조금 더 떨어진다 — 발이 걸레받이 밑으로 들어가 보이지 않게. */
export const OFFICE_NORTH_PAD = 0.12;

/** 길을 막는 네모(칸 단위, 소수 가능). */
export interface OfficeSolid { x0: number; z0: number; x1: number; z1: number }

/** 벽 구간 하나. room 쪽에서 본 방향(side)의 벽이 line 선 위에 from~to 만큼 서 있다. */
export interface OfficeWallRun {
  side: OfficeWallSide;
  /** N·S 벽이면 z, W·E 벽이면 x. */
  line: number;
  /** N·S 벽이면 x 구간, W·E 벽이면 z 구간. */
  from: number;
  to: number;
  /** 이 벽을 가진 방의 번호(grid.rooms 의 순서). */
  room: number;
  /** 벽 건너편 방의 번호. 바깥이면 -1. */
  other: number;
}

export interface OfficeGrid {
  /** 칸 지도가 덮는 범위(칸). 바닥이 있는 칸을 모두 담는 가장 작은 네모다. */
  x0: number;
  z0: number;
  w: number;
  d: number;
  rooms: readonly OfficeRoom[];
  /** 칸마다 방 번호. 바닥이 없으면 -1. 순서는 (cz - z0) * w + (cx - x0). */
  cells: Int16Array;
  walls: readonly OfficeWallRun[];
  solids: readonly OfficeSolid[];
  /** 문으로 뚫린 칸 경계(edgeKey). */
  openEdges: ReadonlySet<number>;
  /** 칸 가운데에 서 있을 수 있는지(바닥이고 벽·가구에 닿지 않는다). 길찾기가 쓴다. */
  walkable: Uint8Array;
}

export function officeRoomAt(grid: OfficeGrid, cx: number, cz: number): number {
  const x = cx - grid.x0, z = cz - grid.z0;
  if (x < 0 || z < 0 || x >= grid.w || z >= grid.d) return -1;
  return grid.cells[z * grid.w + x];
}

/**
 * 칸 경계의 이름표. vertical 이면 칸 (cx-1, cz) 와 (cx, cz) 사이(x = cx 선), 아니면 (cx, cz-1) 과 (cx, cz) 사이(z = cz 선).
 * 지도 바깥 한 줄까지 담도록 (w+1)×(d+1) 로 센다.
 */
function edgeKey(grid: Pick<OfficeGrid, 'x0' | 'z0' | 'w'>, cx: number, cz: number, vertical: boolean): number {
  return ((cz - grid.z0) * (grid.w + 1) + (cx - grid.x0)) * 2 + (vertical ? 1 : 0);
}

/**
 * 맞닿은 두 칸 사이를 몸이 걸칠 수 있는지: 같은 방이거나, 문으로 뚫린 경계다. 가스도 같은 규칙으로 번진다(domain/officeGas.ts).
 * vertical 이면 칸 (cx-1, cz) 와 (cx, cz) 사이, 아니면 (cx, cz-1) 과 (cx, cz) 사이다.
 */
export function officeEdgePassable(grid: OfficeGrid, cx: number, cz: number, vertical: boolean): boolean {
  const a = vertical ? officeRoomAt(grid, cx - 1, cz) : officeRoomAt(grid, cx, cz - 1);
  const b = officeRoomAt(grid, cx, cz);
  if (a < 0 || b < 0) return false;
  return a === b || grid.openEdges.has(edgeKey(grid, cx, cz, vertical));
}

/**
 * 칸의 꼭짓점 (vx, vz) 에서 가로 벽과 세로 벽이 만나는지 — 벽이 꺾이거나 서로 닿는 모서리다. 문으로 뚫린 벽도 벽으로 센다.
 * 그런 모서리에는 벽 조각이나 기둥이 서 있어서(domain/officeWalls.ts), 양쪽 벽이 모두 문이어도 모서리를 가로질러 갈 수는 없다.
 */
export function officeWallCorner(grid: OfficeGrid, vx: number, vz: number): boolean {
  const nw = officeRoomAt(grid, vx - 1, vz - 1), ne = officeRoomAt(grid, vx, vz - 1), sw = officeRoomAt(grid, vx - 1, vz), se = officeRoomAt(grid, vx, vz);
  return (nw !== sw || ne !== se) && (nw !== ne || sw !== se);
}

/**
 * 이 자리에 몸(반지름 radius 의 네모)을 두면 벽·바닥 없는 곳·가구에 닿는지.
 * 가장자리에 딱 붙은 것은 닿은 것이 아니다(벽에서 정확히 radius 만큼 떨어진 자리는 설 수 있다).
 */
export function officeHits(grid: OfficeGrid, x: number, z: number, radius = OFFICE_BODY_RADIUS): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return true;
  const eps = 1e-9;
  const cx0 = Math.floor(x - radius + eps), cx1 = Math.ceil(x + radius - eps) - 1;
  const czBody = Math.floor(z - radius + eps), cz1 = Math.ceil(z + radius - eps) - 1;
  // 북쪽으로는 조금 더 내다본다. 그 칸이 같은 방으로 이어져 있으면 닿은 것이 아니다.
  const czPad = Math.floor(z - radius - OFFICE_NORTH_PAD + eps);
  for (let cz = czBody; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) if (officeRoomAt(grid, cx, cz) < 0) return true;
  for (let cz = czBody; cz <= cz1; cz++) for (let cx = cx0 + 1; cx <= cx1; cx++) if (!officeEdgePassable(grid, cx, cz, true)) return true;
  for (let cz = czPad + 1; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) if (!officeEdgePassable(grid, cx, cz, false)) return true;
  // 몸 안에 든 벽 모서리: 맞닿은 벽이 모두 문으로 뚫려 있을 때만 여기까지 온다(문 둘이 모서리에서 만난 자리의 기둥).
  for (let vz = czBody + 1; vz <= cz1; vz++) for (let vx = cx0 + 1; vx <= cx1; vx++) if (officeWallCorner(grid, vx, vz)) return true;
  for (const s of grid.solids) if (x > s.x0 - radius && x < s.x1 + radius && z > s.z0 - radius && z < s.z1 + radius) return true;
  return false;
}

/** 선(마우스의 시선)이 상자에 들어가는 자리(선 위의 거리). 만나지 않거나 상자가 뒤에 있으면 Infinity. */
export function officeRayIntoBox(ray: { ox: number; oy: number; oz: number; dx: number; dy: number; dz: number }, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): number {
  let near = 0, far = Infinity;
  for (const [o, d, lo, hi] of [[ray.ox, ray.dx, x0, x1], [ray.oy, ray.dy, y0, y1], [ray.oz, ray.dz, z0, z1]]) {
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return Infinity; continue; }
    const a = (lo - o) / d, b = (hi - o) / d;
    near = Math.max(near, Math.min(a, b)); far = Math.min(far, Math.max(a, b));
    if (near > far) return Infinity;
  }
  return near > 0 ? near : Infinity;
}

/** 두 자리를 잇는 곧은 길에 걸리는 것이 있는지. 몸의 폭보다 촘촘히 찍어 본다. */
export function officeSegmentHits(grid: OfficeGrid, ax: number, az: number, bx: number, bz: number): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (officeHits(grid, ax + (bx - ax) * t, az + (bz - az) * t)) return true;
  }
  return false;
}

export function officeCellWalkable(grid: OfficeGrid, cx: number, cz: number): boolean {
  const x = cx - grid.x0, z = cz - grid.z0;
  return x >= 0 && z >= 0 && x < grid.w && z < grid.d && grid.walkable[z * grid.w + x] === 1;
}

/** 가장 가까운 설 수 있는 칸의 가운데. 가구가 내 위에 놓였을 때나 벽 속을 눌렀을 때 쓴다. 없으면 null. */
export function officeNearestFree(grid: OfficeGrid, x: number, z: number, maxDistance = Infinity): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null, bestDistance = maxDistance;
  for (let cz = grid.z0; cz < grid.z0 + grid.d; cz++) for (let cx = grid.x0; cx < grid.x0 + grid.w; cx++) {
    if (!officeCellWalkable(grid, cx, cz)) continue;
    const distance = Math.hypot(cx + 0.5 - x, cz + 0.5 - z);
    if (distance < bestDistance) { bestDistance = distance; best = { x: cx + 0.5, z: cz + 0.5 }; }
  }
  return best;
}

/** 두 곳이 같은 방 안인지. 어느 쪽이든 바닥 밖이면 아니다. 자리에 앉을 때 쓴다 — 벽 너머의 자리는 가까워도 닿지 않는다. */
export function officeSameRoom(grid: OfficeGrid, a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  const room = officeRoomAt(grid, Math.floor(a.x), Math.floor(a.z));
  return room >= 0 && room === officeRoomAt(grid, Math.floor(b.x), Math.floor(b.z));
}

/**
 * 자리(seat)에서 일어나 설 곳: 그 앞(step 만큼 떨어진 곳)에서 가장 가까운 설 수 있는 칸의 가운데 — 자리가 있는 방 안에서 찾는다.
 * officeNearestFree 는 벽을 가리지 않아, 벽을 보고(또는 등지고) 놓인 자리에서 일어나면 벽 너머 옆방에 서게 된다.
 *
 * 고르는 칸은 **걸어서 닿는 칸**이다: 설 수 있는 칸을 걸어서 이어진 것끼리 묶고(길찾기와 같은 한 걸음 — 벽 · 가구를 뚫지 않는다),
 * 그 방에 걸친 묶음 가운데 가장 큰 것(사무실의 걷는 바닥)에서만 고른다. 가구에 둘러싸여 드나들 수 없는 칸에는 서지 않는다.
 * (돌려 본 화면에서는 '화면의 아래쪽'이 책상 쪽이어서, 책상과 벽 사이에 갇힌 칸이 가장 가까운 칸이 되곤 했다.)
 * 똑같이 가까운 칸이 여럿이면 자리에서 가까운 칸이다. 예전에 고르던 칸이 걸어서 닿는 칸이었으면(남쪽으로 일어설 때) 같은 칸이다. 그 방에 설 칸이 하나도 없거나(가구로 꽉 찼다) 자리가 바닥 밖이면 방을 가리지 않는다. 없으면 null.
 */
export function officeStandSpot(grid: OfficeGrid, seat: { x: number; z: number }, step: { x: number; z: number }): { x: number; z: number } | null {
  const room = officeRoomAt(grid, Math.floor(seat.x), Math.floor(seat.z)), x = seat.x + step.x, z = seat.z + step.z;
  let best: { x: number; z: number } | null = null, bestDistance = Infinity, bestFromSeat = Infinity;
  if (room >= 0) {
    const { x0, z0, w, d } = grid, group = new Int32Array(w * d).fill(-1);
    // 걸어서 이어진 칸의 묶음들. 그 방에 걸친 묶음 가운데 칸이 가장 많은 것이 그 방의 걷는 바닥이다.
    let main = -1, mainSize = 0, groups = 0;
    for (let start = 0; start < w * d; start++) {
      if (group[start] !== -1 || !officeCellWalkable(grid, x0 + (start % w), z0 + Math.floor(start / w))) continue;
      const id = groups++, queue = [start];
      let touches = false;
      group[start] = id;
      for (let head = 0; head < queue.length; head++) {
        const at = queue[head], cx = x0 + (at % w), cz = z0 + Math.floor(at / w);
        if (officeRoomAt(grid, cx, cz) === room) touches = true;
        for (const [dx, dz] of STRAIGHT) {
          const nx = cx + dx, nz = cz + dz;
          if (nx < x0 || nz < z0 || nx >= x0 + w || nz >= z0 + d) continue;
          const next = (nz - z0) * w + (nx - x0);
          // 맞닿은 칸으로 곧게 한 걸음(officePath.ts 의 규칙): 도착 칸에 설 수 있고, 가는 중간에도 벽 · 가구에 닿지 않는다.
          if (group[next] !== -1 || !officeCellWalkable(grid, nx, nz) || officeHits(grid, cx + 0.5 + dx / 2, cz + 0.5 + dz / 2)) continue;
          group[next] = id;
          queue.push(next);
        }
      }
      if (touches && queue.length > mainSize) { main = id; mainSize = queue.length; }
    }
    if (main >= 0) for (let cz = z0; cz < z0 + d; cz++) for (let cx = x0; cx < x0 + w; cx++) {
      if (group[(cz - z0) * w + (cx - x0)] !== main || officeRoomAt(grid, cx, cz) !== room) continue;
      const distance = Math.hypot(cx + 0.5 - x, cz + 0.5 - z), fromSeat = Math.hypot(cx + 0.5 - seat.x, cz + 0.5 - seat.z);
      // 똑같이 가까운 칸이 둘이면 자리에서 가까운 쪽: 앞이 책상 두 줄로 막혔을 때 책상 너머가 아니라 의자 뒤에 선다.
      if (distance < bestDistance - TIE || (distance <= bestDistance + TIE && fromSeat < bestFromSeat - TIE)) {
        bestDistance = distance; bestFromSeat = fromSeat; best = { x: cx + 0.5, z: cz + 0.5 };
      }
    }
  }
  return best ?? officeNearestFree(grid, x, z);
}

const STRAIGHT: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const TIE = 1e-9;

function wallRuns(grid: Pick<OfficeGrid, 'x0' | 'z0' | 'w' | 'd' | 'cells'>): OfficeWallRun[] {
  const at = (cx: number, cz: number): number => {
    const x = cx - grid.x0, z = cz - grid.z0;
    return x < 0 || z < 0 || x >= grid.w || z >= grid.d ? -1 : grid.cells[z * grid.w + x];
  };
  const runs: OfficeWallRun[] = [];
  // 한 줄을 따라가며 같은 (방, 건너편) 짝이 이어지는 동안 한 구간으로 묶는다.
  const scan = (side: OfficeWallSide, line: number, length: number, start: number, pair: (i: number) => [number, number]) => {
    let open: OfficeWallRun | null = null;
    for (let i = start; i <= start + length; i++) {
      const [room, other] = i < start + length ? pair(i) : [-1, -1];
      const wall = room >= 0 && other !== room;
      if (open && (!wall || open.room !== room || open.other !== other)) { open.to = i; runs.push(open); open = null; }
      if (wall && !open) open = { side, line, from: i, to: i, room, other };
    }
  };
  for (let cz = grid.z0; cz < grid.z0 + grid.d; cz++) {
    scan('N', cz, grid.w, grid.x0, (cx) => [at(cx, cz), at(cx, cz - 1)]);
    scan('S', cz + 1, grid.w, grid.x0, (cx) => [at(cx, cz), at(cx, cz + 1)]);
  }
  for (let cx = grid.x0; cx < grid.x0 + grid.w; cx++) {
    scan('W', cx, grid.d, grid.z0, (cz) => [at(cx, cz), at(cx - 1, cz)]);
    scan('E', cx + 1, grid.d, grid.z0, (cz) => [at(cx, cz), at(cx + 1, cz)]);
  }
  return runs;
}

const RUN_EPS = 1e-6;

/** 이 자리(side·line·from~to)를 통째로 담은 벽 구간. 없으면 null. */
export function officeWallRunAt(walls: readonly OfficeWallRun[], spot: Pick<OfficeWallItem, 'side' | 'line' | 'from' | 'to'>): OfficeWallRun | null {
  if (!(spot.to > spot.from)) return null;
  for (const run of walls) {
    if (run.side === spot.side && run.line === spot.line && spot.from >= run.from - RUN_EPS && spot.to <= run.to + RUN_EPS) return run;
  }
  return null;
}

/**
 * 이 문이 뚫는 벽 구간: 방과 방 사이의 구간 하나 안에 통째로 들어가고, 칸에 딱 맞아야 한다. 아니면 null(뚫지 않는다).
 * 걷는 길(openEdges)과 그리는 벽의 문 자리가 둘 다 이 함수 하나로 정해진다.
 */
export function officeDoorRun(walls: readonly OfficeWallRun[], door: Pick<OfficeWallItem, 'side' | 'line' | 'from' | 'to'>): OfficeWallRun | null {
  const run = officeWallRunAt(walls, door);
  if (!run || run.other < 0) return null;
  if (Math.abs(door.from - Math.round(door.from)) > RUN_EPS || Math.abs(door.to - Math.round(door.to)) > RUN_EPS) return null;
  return run;
}

/** 배치 자료에서 칸 지도를 만든다. 바닥이 하나도 없으면 1×1 의 빈 지도가 된다. */
export function buildOfficeGrid(layout: Pick<OfficeLayout, 'rooms' | 'wallItems'>, solids: readonly OfficeSolid[] = []): OfficeGrid {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const room of layout.rooms) for (const r of room.rects) {
    minX = Math.min(minX, r.x); minZ = Math.min(minZ, r.z); maxX = Math.max(maxX, r.x + r.w); maxZ = Math.max(maxZ, r.z + r.d);
  }
  if (!Number.isFinite(minX)) { minX = 0; minZ = 0; maxX = 1; maxZ = 1; }
  const x0 = minX, z0 = minZ, w = maxX - minX, d = maxZ - minZ;
  const cells = new Int16Array(w * d).fill(-1);
  layout.rooms.forEach((room, index) => {
    for (const r of room.rects) for (let cz = r.z; cz < r.z + r.d; cz++) for (let cx = r.x; cx < r.x + r.w; cx++) {
      const i = (cz - z0) * w + (cx - x0);
      if (cells[i] < 0) cells[i] = index;
    }
  });
  const base = { x0, z0, w, d, cells };
  const walls = wallRuns(base);
  const openEdges = new Set<number>();
  for (const item of layout.wallItems) {
    // 벽을 뚫는 문만 길을 연다: 방 사이의 벽 구간 하나 안에, 칸에 딱 맞게 놓인 문(그리는 쪽과 같은 규칙).
    if (item.kind !== 'door' || !officeDoorRun(walls, item)) continue;
    const vertical = item.side === 'W' || item.side === 'E';
    for (let i = Math.round(item.from); i + 1 <= Math.round(item.to); i++) {
      openEdges.add(edgeKey(base, vertical ? item.line : i, vertical ? i : item.line, vertical));
    }
  }
  const grid: OfficeGrid = { ...base, rooms: layout.rooms, walls, solids, openEdges, walkable: new Uint8Array(w * d) };
  for (let cz = z0; cz < z0 + d; cz++) for (let cx = x0; cx < x0 + w; cx++) {
    if (!officeHits(grid, cx + 0.5, cz + 0.5)) grid.walkable[(cz - z0) * w + (cx - x0)] = 1;
  }
  return grid;
}
