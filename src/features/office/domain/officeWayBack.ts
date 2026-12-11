/**
 * 꾸미다가 내가 걸어 나갈 길을 끊었는가 — 꾸미기를 **끝낼 때 한 번** 보는 것. three 도 DOM 도 없다.
 *
 * 테라스에 서서 꾸미기를 켜고 테라스로 가는 문을 떼거나 그 방을 실내로 되돌리면, 끝낸 뒤 걸어서 돌아올 길이 없다(공간 사이의
 * 문은 걸어서가 아니라 지나가는 것이라 문이 없어지면 그 방은 섬이 된다). 실내에서 내 둘레를 벽 · 가구로 막아도 같다.
 * 꾸미기를 시작할 때는 내가 선 자리에서 시작 자리까지 갈 수 있었는데 끝낼 때는 갈 수 없게 됐으면, 무대가 나를 처음 들어올 때처럼
 * 시작 자리에 세운다(render/OfficeStage.ts). 시작할 때부터 갈 수 없던 자리면 그대로 둔다 — 원래 그런 배치다.
 *
 * 길찾기(officePath.ts) · 공간 사이의 문(officeSpaces.ts) · 들어올 때 서는 자리의 규칙(officeMove.ts)은 있는 것을 그대로 쓴다.
 * 배치 파일에도 되돌리기 기록에도 아무것도 적지 않는다 — 내가 선 자리는 저장되는 것이 아니다.
 */
import { officeHits, officeNearestFree, officeRoomAt } from './officeGrid.ts';
import type { OfficeGrid } from './officeGrid.ts';
import { findOfficePath } from './officePath.ts';
import type { OfficePoint } from './officePath.ts';
import { OFFICE_PORTAL_F_REACH, officePortalWay } from './officeSpaces.ts';
import type { OfficePortal } from './officeSpaces.ts';

/** 길이 끊겨 시작 자리로 옮겼을 때 무대 아래에 한 줄로 알리는 말. */
export const OFFICE_WAY_CUT_NOTICE = '길이 끊겨서 시작 자리로 옮겼어요.';

/**
 * 사무실에 처음 들어올 때 서는 자리: 시작 자리(spawn), 거기가 막혀 있으면 가장 가까운 빈칸.
 * 들어온 첫 장에 stepOfficeWalker 가 고르는 칸과 같다(막힌 자리에 서 있으면 officeNearestFree 로 빠져나온다).
 */
export function officeEntrySpot(grid: OfficeGrid, spawn: OfficePoint): OfficePoint {
  return officeHits(grid, spawn.x, spawn.z) ? officeNearestFree(grid, spawn.x, spawn.z) ?? spawn : spawn;
}

/** at 에서 걸어서 이 문의 한쪽 앞(front — room 안에서 F 가 닿는 칸)에 설 수 있는가. */
function reachesFront(grid: OfficeGrid, at: OfficePoint, room: number, front: OfficePoint): boolean {
  const reach = OFFICE_PORTAL_F_REACH;
  for (let cz = Math.floor(front.z - reach); cz <= Math.floor(front.z + reach); cz++) for (let cx = Math.floor(front.x - reach); cx <= Math.floor(front.x + reach); cx++) {
    if (officeRoomAt(grid, cx, cz) !== room || Math.hypot(cx + 0.5 - front.x, cz + 0.5 - front.z) > reach) continue;
    if (findOfficePath(grid, at.x, at.z, cx, cz)) return true;
  }
  return false;
}

/**
 * at(내가 선 자리 — 앉아 있으면 일어나 설 자리)에서 시작 자리(officeEntrySpot)까지 갈 수 있는가: 걸어서(방 사이의 보통 문을 지나),
 * 그리고 다른 공간으로 가는 문(portals — officePortals 가 센 것)을 지나서. 문은 그 앞까지 걸어갈 수 있어야 지나고,
 * 건너가 서는 자리는 지날 때와 같다(officePortalWay).
 */
export function officeWayOpen(grid: OfficeGrid, portals: readonly OfficePortal[], at: OfficePoint, spawn: OfficePoint): boolean {
  const goal = officeEntrySpot(grid, spawn), gx = Math.floor(goal.x), gz = Math.floor(goal.z);
  const stops: OfficePoint[] = [at], passed = new Set<string>();
  for (let index = 0; index < stops.length; index++) {
    const here = stops[index];
    if (findOfficePath(grid, here.x, here.z, gx, gz)) return true;
    for (const portal of portals) for (const front of [portal.near, portal.far]) {
      const way = officePortalWay(grid, portal, front), key = `${portal.id}>${way?.toRoom}`;
      if (!way || passed.has(key)) continue;
      if (!reachesFront(grid, here, way.toRoom === portal.otherRoom ? portal.room : portal.otherRoom, way.from)) continue;
      passed.add(key);
      stops.push(way.to);
    }
  }
  return false;
}
