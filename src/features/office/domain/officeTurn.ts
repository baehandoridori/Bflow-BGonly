/**
 * 보는 방향 — 사무실을 90도씩 돌려 본다(네 방향). 숫자만 다룬다(three 없음).
 *
 * 방향(OfficeTurn)은 0~3: 화면을 오른쪽으로(시계 방향으로) 돌린 횟수다. 0 은 지금까지의 모습 — 카메라가 남쪽에서 북쪽을 본다
 * (화면 위 = 북). 1 이면 북쪽이 화면의 오른쪽(카메라는 동쪽), 2 면 아래(카메라는 북쪽), 3 이면 왼쪽(카메라는 서쪽)이다.
 * 기울기·원근처럼 보는 사람의 것이다: 방의 배치도 걷는 규칙도 가스도 방향을 모른다(세계의 좌표는 그대로다).
 *
 * **'화면에서 본 틀'**: 카메라가 남쪽에서 북쪽을 본다고 굳혀 둔 계산이 여럿이다 — 카메라가 담는 범위(officeCameraFocus),
 * 벽 가림(officeWallHides), 벽의 평면도(낮은 턱은 카메라 쪽 바깥벽), 마우스로 보드·창문 가리키기. 그 계산들을 고치지 않고,
 * 세계를 방향만큼 돌려 놓은 좌표(화면 위 = -z, 화면 오른쪽 = +x)를 넘겨 그대로 쓴다. 여기의 함수들이 그 옮김이다:
 *  - officeTurnPoint · officeTurnBounds · officeTurnAim · officeTurnEye: 세계 → 화면에서 본 틀. …Back 은 거꾸로.
 *  - officeTurnSide · officeTurnFacing: 세계의 벽 방향·보는 쪽이 화면에서는 어느 쪽인지.
 *  - officeTurnedRoom: 칸 지도와 벽붙이를 통째로 돌린 것. 방의 순서(번호)·색·벽붙이의 id 는 그대로다.
 * 방향 0 에서는 모두 받은 값을 그대로 돌려준다(같은 객체) — 돌리지 않은 화면은 예전과 한 점도 다르지 않다.
 *
 * **보이기·가리기를 정하는 자리는 이 틀 하나다**: 어느 벽이 낮은 턱인지, 어느 벽이 내려가는지, 어느 벽의 보드·창이 그려지고
 * 눌리는지는 모두 officeTurnedRoom 이 돌려준 칸 지도에서 정해진다(render/OfficeScene.ts 의 setRoom · stepWalls,
 * render/OfficeStage.ts 의 aimed). 방의 종류에 따라 그리지 않을 것을 더할 때도 이 틀의 칸 지도를 걸러 넘긴다.
 */
import type { OfficeFacing, OfficeLayout, OfficeRect, OfficeRoom, OfficeWallItem, OfficeWallSide, OfficeWallSkin } from '../../../shared/officeLayout.ts';
import type { OfficeBounds, OfficeEye } from './officeCamera.ts';
import { buildOfficeGrid } from './officeGrid.ts';
import type { OfficeGrid } from './officeGrid.ts';
import type { OfficeAim } from './officeRooms.ts';

/** 화면을 오른쪽으로(시계 방향으로) 90도씩 돌린 횟수. */
export type OfficeTurn = 0 | 1 | 2 | 3;

export const OFFICE_TURNS: readonly OfficeTurn[] = [0, 1, 2, 3];
/** 돌리지 않은 방향: 화면 위가 북쪽. */
export const OFFICE_TURN_DEFAULT: OfficeTurn = 0;
/** 한 번(90도) 돌아가는 데 걸리는 시간(초). 앱의 '느림' 빠르기(260ms)와 같다. */
export const OFFICE_TURN_SECONDS = 0.26;

/** 정수를 0~3 으로 접는다(-1 → 3, 5 → 1). 정수가 아니면 0. */
export function officeTurn(value: number): OfficeTurn {
  if (!Number.isInteger(value)) return 0;
  return (((value % 4) + 4) % 4) as OfficeTurn;
}

/** 저장해 둔 방향을 읽는다. 0~3 의 정수가 아니면(없음 · 글자 · 소수 · 범위 밖) 돌리지 않은 방향. */
export function parseOfficeTurn(value: unknown): OfficeTurn {
  return value === 1 || value === 2 || value === 3 ? value : 0;
}

/** 화면에서 북쪽이 어느 쪽인지. */
export const OFFICE_TURN_NORTH: Readonly<Record<OfficeTurn, string>> = { 0: '위', 1: '오른쪽', 2: '아래', 3: '왼쪽' };

/** 세계의 (x, z) 를 화면에서 본 틀로. */
export function officeTurnPoint(turn: OfficeTurn, x: number, z: number): { x: number; z: number } {
  // 0 에서 빼서 -0 이 나오지 않게 한다.
  return turn === 1 ? { x: 0 - z, z: x } : turn === 2 ? { x: 0 - x, z: 0 - z } : turn === 3 ? { x: z, z: 0 - x } : { x, z };
}

/** 화면에서 본 틀의 (x, z) 를 세계로. */
export function officeTurnPointBack(turn: OfficeTurn, x: number, z: number): { x: number; z: number } {
  return officeTurnPoint(officeTurn(4 - turn), x, z);
}

const SIDES: readonly OfficeWallSide[] = ['N', 'E', 'S', 'W'];
const FACINGS: readonly OfficeFacing[] = ['U', 'R', 'D', 'L'];

/** 세계의 벽 방향이 화면에서는 어느 쪽 벽인지(N = 카메라를 마주 보는 먼 벽, S = 카메라 쪽 벽). */
export function officeTurnSide(turn: OfficeTurn, side: OfficeWallSide): OfficeWallSide {
  return turn === 0 ? side : SIDES[(SIDES.indexOf(side) + turn) % 4];
}

/** 화면에서 그쪽인 벽이 세계에서는 어느 방향의 벽인지. officeTurnSideBack(turn, 'N') 이 카메라를 마주 보는 벽이다. */
export function officeTurnSideBack(turn: OfficeTurn, side: OfficeWallSide): OfficeWallSide {
  return officeTurnSide(officeTurn(4 - turn), side);
}

/** 세계에서 그쪽을 보는 사람이 화면에서는 어느 쪽을 보는지(U = 등을 보인다, D = 얼굴을 보인다). */
export function officeTurnFacing(turn: OfficeTurn, dir: OfficeFacing): OfficeFacing {
  return turn === 0 ? dir : FACINGS[(FACINGS.indexOf(dir) + turn) % 4];
}

/** 화면에서 그쪽을 보려면 세계에서는 어느 쪽을 봐야 하는지. */
export function officeTurnFacingBack(turn: OfficeTurn, dir: OfficeFacing): OfficeFacing {
  return officeTurnFacing(officeTurn(4 - turn), dir);
}

/** 테두리를 화면에서 본 틀로. */
export function officeTurnBounds(turn: OfficeTurn, bounds: OfficeBounds): OfficeBounds {
  if (turn === 0) return bounds;
  const a = officeTurnPoint(turn, bounds.x0, bounds.z0), b = officeTurnPoint(turn, bounds.x1, bounds.z1);
  return { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) };
}

/** 칸 네모를 화면에서 본 틀로. */
export function officeTurnRect(turn: OfficeTurn, rect: OfficeRect): OfficeRect {
  if (turn === 0) return rect;
  const a = officeTurnPoint(turn, rect.x, rect.z), b = officeTurnPoint(turn, rect.x + rect.w, rect.z + rect.d);
  return { x: Math.min(a.x, b.x), z: Math.min(a.z, b.z), w: Math.abs(b.x - a.x), d: Math.abs(b.z - a.z) };
}

/**
 * 벽 위의 자리(벽붙이, 벽 구간)를 화면에서 본 틀로: 방향 · 벽 선 · 구간만 바뀌고 나머지 칸(id · 종류 · 높이, 뒤에 더해질 칸)은 그대로다.
 * 문은 방 사이 벽에 북 · 서로 적는 규칙이라, 돌린 뒤에 남 · 동이 됐으면 같은 벽의 북 · 서로 고쳐 적는다(벽 선은 같다).
 */
export function officeTurnWallItem<T extends Pick<OfficeWallItem, 'side' | 'line' | 'from' | 'to'> & { kind?: string }>(turn: OfficeTurn, item: T): T {
  if (turn === 0) return item;
  const flat = item.side === 'N' || item.side === 'S';
  let side = officeTurnSide(turn, item.side);
  const level = side === 'N' || side === 'S';
  /** 벽을 따라 v 인 자리가 돌린 뒤에는 어디인지. */
  const at = (v: number) => (flat ? officeTurnPoint(turn, v, item.line) : officeTurnPoint(turn, item.line, v));
  const along = (v: number) => (level ? at(v).x : at(v).z);
  const origin = at(0), line = level ? origin.z : origin.x;
  // 벽을 따라 재는 방향이 뒤집히면 두 끝을 바꿔 적는다(큰 쪽이 to 라는 뜻이 아니라, from 쪽 끝이 from 으로 남는다는 뜻으로).
  const reversed = along(1) < along(0);
  if (item.kind === 'door') side = side === 'S' ? 'N' : side === 'E' ? 'W' : side;
  return { ...item, side, line, from: along(reversed ? item.to : item.from), to: along(reversed ? item.from : item.to) };
}

/**
 * 벽의 재질(유리 · 난간) 구간을 화면에서 본 틀로: 선 위의 두 끝을 옮기면 가로 벽이 세로 벽이 되기도 한다. 재질과 옵션은 그대로다.
 * 방향 0 이면 받은 것을 그대로 돌려준다. 순서는 맞추지 않는다 — 벽의 평면도는 변마다 찾아 쓴다(officeWallLooks).
 */
export function officeTurnWallSkins(turn: OfficeTurn, skins: readonly OfficeWallSkin[] | undefined): readonly OfficeWallSkin[] | undefined {
  if (turn === 0 || !skins) return skins;
  return skins.map((skin) => {
    const flat = skin.dir === 'h';
    const a = flat ? officeTurnPoint(turn, skin.from, skin.line) : officeTurnPoint(turn, skin.line, skin.from);
    const b = flat ? officeTurnPoint(turn, skin.to, skin.line) : officeTurnPoint(turn, skin.line, skin.to);
    const level = a.z === b.z;
    return level
      ? { ...skin, dir: 'h' as const, line: a.z, from: Math.min(a.x, b.x), to: Math.max(a.x, b.x) }
      : { ...skin, dir: 'v' as const, line: a.x, from: Math.min(a.z, b.z), to: Math.max(a.z, b.z) };
  });
}

/** 마우스가 가리키는 곳(바닥의 자리와 마우스에서 뻗은 선)을 화면에서 본 틀로. */
export function officeTurnAim(turn: OfficeTurn, aim: OfficeAim): OfficeAim {
  if (turn === 0) return aim;
  const at = officeTurnPoint(turn, aim.x, aim.z), ray = aim.ray;
  if (!ray) return { x: at.x, z: at.z };
  const o = officeTurnPoint(turn, ray.ox, ray.oz), d = officeTurnPoint(turn, ray.dx, ray.dz);
  return { x: at.x, z: at.z, ray: { ox: o.x, oy: ray.oy, oz: o.z, dx: d.x, dy: ray.dy, dz: d.z } };
}

/** 카메라의 자리를 화면에서 본 틀로. */
export function officeTurnEye(turn: OfficeTurn, eye: OfficeEye | null | undefined): OfficeEye | null {
  if (!eye) return null;
  if (turn === 0) return eye;
  const at = officeTurnPoint(turn, eye.x, eye.z);
  return { x: at.x, y: eye.y, z: at.z };
}

/** 화면에서 본 틀로 돌린 방: 칸 지도(가구가 막는 자리는 없다 — 벽과 벽붙이를 정하는 데만 쓴다)와 벽붙이. */
export interface OfficeTurnedRoom {
  turn: OfficeTurn;
  grid: OfficeGrid;
  wallItems: readonly OfficeWallItem[];
}

/**
 * 방을 화면에서 본 틀로 돌린다. 방의 순서(번호) · 이름 · 색 · 무늬, 벽붙이의 순서 · id 는 그대로이고 자리만 돈다.
 * 방향 0 이면 받은 칸 지도와 벽붙이를 그대로 돌려준다.
 */
export function officeTurnedRoom(grid: OfficeGrid, wallItems: readonly OfficeWallItem[], turn: OfficeTurn): OfficeTurnedRoom {
  if (turn === 0) return { turn, grid, wallItems };
  const rooms: OfficeRoom[] = grid.rooms.map((room) => ({ ...room, rects: room.rects.map((rect) => officeTurnRect(turn, rect)) }));
  const items = wallItems.map((item) => officeTurnWallItem(turn, item));
  const layout: Pick<OfficeLayout, 'rooms' | 'wallItems'> = { rooms, wallItems: items };
  return { turn, grid: buildOfficeGrid(layout, []), wallItems: items };
}
