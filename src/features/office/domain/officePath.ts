/**
 * 길찾기 — 칸 지도 위에서 가장 적은 걸음의 길을 찾는다(넓이 우선). 대각선으로도 걷는다.
 * 돌려주는 것은 거쳐 갈 칸 가운데들이고, 출발 칸은 들어 있지 않다.
 */
import { officeCellWalkable, officeHits, officeNearestFree, officeSegmentHits } from './officeGrid.ts';
import type { OfficeGrid } from './officeGrid.ts';

export interface OfficePoint { x: number; z: number }

const STEPS: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** 맞닿은 칸으로 곧게 한 걸음: 도착 칸에 설 수 있고, 가는 중간에도 벽·가구에 닿지 않는다. */
function canStepStraight(grid: OfficeGrid, cx: number, cz: number, dx: number, dz: number): boolean {
  return officeCellWalkable(grid, cx + dx, cz + dz) && !officeHits(grid, cx + 0.5 + dx / 2, cz + 0.5 + dz / 2);
}

/**
 * 한 걸음. 대각선은 양옆의 두 칸을 모두 지나갈 수 있고 그 사이의 꼭짓점에도 설 수 있을 때만 —
 * 벽 모서리(문 둘이 만난 자리의 기둥도)나 가구 귀퉁이를 뚫고 가지 않는다.
 */
export function officeCanStep(grid: OfficeGrid, cx: number, cz: number, dx: number, dz: number): boolean {
  if (!officeCellWalkable(grid, cx, cz)) return false;
  if (!dx || !dz) return canStepStraight(grid, cx, cz, dx, dz);
  return officeCellWalkable(grid, cx + dx, cz + dz)
    && canStepStraight(grid, cx, cz, dx, 0) && canStepStraight(grid, cx, cz, 0, dz)
    && canStepStraight(grid, cx + dx, cz, 0, dz) && canStepStraight(grid, cx, cz + dz, dx, 0)
    && !officeHits(grid, cx + 0.5 + dx / 2, cz + 0.5 + dz / 2);
}

/**
 * (fromX, fromZ) 가 든 칸에서 칸 (toCx, toCz) 까지의 길. 갈 수 없으면 null, 이미 그 칸이면 빈 목록.
 * 출발 자리가 칸 가운데가 아니어서 첫 칸까지 곧게 가다 무엇에 걸리면, 출발 칸의 가운데를 먼저 거친다.
 */
export function findOfficePath(grid: OfficeGrid, fromX: number, fromZ: number, toCx: number, toCz: number): OfficePoint[] | null {
  if (!officeCellWalkable(grid, toCx, toCz)) return null;
  const { x0, z0, w, d } = grid;
  let sx = Math.min(x0 + w - 1, Math.max(x0, Math.floor(fromX))), sz = Math.min(z0 + d - 1, Math.max(z0, Math.floor(fromZ)));
  // 가구 옆에 비켜 서 있어서 내 칸의 가운데에는 설 수 없을 때: 바로 옆의 설 수 있는 칸에서 출발한다.
  let detour = false;
  if (!officeCellWalkable(grid, sx, sz)) {
    const near = officeNearestFree(grid, fromX, fromZ, 1.6);
    if (!near) return null;
    sx = Math.floor(near.x); sz = Math.floor(near.z); detour = true;
  }
  const index = (cx: number, cz: number) => (cz - z0) * w + (cx - x0);
  const start = index(sx, sz), goal = index(toCx, toCz);
  const prev = new Int32Array(w * d).fill(-1);
  const queue = [start];
  prev[start] = start;
  for (let head = 0; head < queue.length; head++) {
    const at = queue[head];
    if (at === goal) break;
    const cx = x0 + (at % w), cz = z0 + Math.floor(at / w);
    for (const [dx, dz] of STEPS) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < x0 || nz < z0 || nx >= x0 + w || nz >= z0 + d) continue;
      const next = index(nx, nz);
      if (prev[next] !== -1 || !officeCanStep(grid, cx, cz, dx, dz)) continue;
      prev[next] = at;
      queue.push(next);
    }
  }
  if (prev[goal] === -1) return null;
  const path: OfficePoint[] = [];
  for (let at = goal; at !== prev[at]; at = prev[at]) path.unshift({ x: x0 + (at % w) + 0.5, z: z0 + Math.floor(at / w) + 0.5 });
  if (detour || (path.length > 0 && officeSegmentHits(grid, fromX, fromZ, path[0].x, path[0].z))) path.unshift({ x: sx + 0.5, z: sz + 0.5 });
  return path;
}
