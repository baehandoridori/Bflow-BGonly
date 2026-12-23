import type { OfficeFacing, OfficeProp } from '../../../shared/officeLayout.ts';
import type { Visitor } from '../../habitat/aquarium/visitors.ts';
import type { OfficeFrameKey, OfficeArt } from './officeSprite.ts';
import type { OfficeGrid } from './officeGrid.ts';
import type { OfficeAim } from './officeRooms.ts';
import { officeRayIntoBox, officeRoomAt, officeSameRoom } from './officeGrid.ts';
import { officePropPoint } from './officeFurniture.ts';
import { officeTurn, officeTurnFacing, officeTurnFacingBack, officeTurnPoint, type OfficeTurn } from './officeTurn.ts';

type Position = {x:number; z:number};
export type AquariumStand = Position & { id:string; rot:OfficeTurn };
export type OutsidePerson = Position & { art:OfficeArt; frame:string; lift:number; userId?:string };

/** 기존 배치는 그대로 둔다. 전용 가구가 없을 때도 메뉴로 공동 수조를 볼 수 있다. */
export function officeAquaria(grid:OfficeGrid, props:readonly OfficeProp[]): AquariumStand[] {
  const tanks: AquariumStand[] = [];
  for (const prop of props) {
    if (prop.kind !== 'aquarium') continue;
    const center = officePropPoint(prop, 0, 0);
    if (!center || officeRoomAt(grid, Math.floor(center.x), Math.floor(center.z)) < 0) continue;
    tanks.push({ id: prop.id, rot: prop.rot, ...center });
  }
  return tanks;
}

export function officeAquariumAimed(tanks:readonly AquariumStand[], aim:OfficeAim, visible:(stand:AquariumStand)=>boolean) {
  if (!aim.ray) return;
  let nearest: AquariumStand | undefined, best = Infinity;
  for (const tank of tanks) {
    if (!visible(tank)) continue;
    const w = tank.rot%2 ? .42:.96, d = tank.rot%2 ? .96:.42;
    const t = officeRayIntoBox(aim.ray,tank.x-w,tank.x+w,0,1.74,tank.z-d,tank.z+d);
    if (t < best) { best=t; nearest=tank; }
  }
  return nearest;
}

export function officeAquariumNear(tanks:readonly AquariumStand[], grid:OfficeGrid, me:Position) {
  let nearest: AquariumStand | undefined, best = 1.1;
  for (const tank of tanks) {
    const local = officeTurnPoint(tank.rot, me.x-tank.x, me.z-tank.z);
    const distance = Math.hypot(Math.max(0,Math.abs(local.x)-.95), Math.max(0,Math.abs(local.z)-.4));
    if (distance < best && officeSameRoom(grid,tank,me)) { best=distance; nearest=tank; }
  }
  return nearest;
}

/** 수조를 바로 보고 있을 때만 그 뒤의 벽붙이보다 먼저 연다. */
export function officeFacesAquarium(tank:AquariumStand, me:Position & {dir:OfficeFacing}) {
  const { x, z } = officeTurnPoint(tank.rot, me.x-tank.x, me.z-tank.z);
  const face = officeTurnFacing(tank.rot, me.dir);
  if (Math.abs(x) <= 1) return face === (z > 0 ? 'U':'D');
  return Math.abs(z) <= .5 && face === (x > 0 ? 'L':'R');
}

/** 화면에서 오른쪽을 보는 눈이 어항에서는 어느 쪽인가: 유리 너머로 마주 보면 좌우가 뒤집히고, 화면이 어항의 뒤쪽에서 보고 있으면 그대로다. */
export const officeGlassGaze = (tank:Pick<AquariumStand,'rot'>, camera:OfficeTurn): 1 | -1 => officeTurn(tank.rot-camera) === 2 ? 1 : -1;

/** 화면을 돌려도 수조의 축은 가구와 함께 돈다. 앞과 뒤에서 각각 유리 너머로 마주보는 모습으로 바꾼다. */
export function officeThroughGlass(grid:OfficeGrid, tank:AquariumStand, person:OutsidePerson, camera:OfficeTurn): Visitor | null {
  if (!/^[UDLR][012]$/.test(person.frame) || !officeSameRoom(grid, tank, person)) return null;
  const x = person.x-tank.x, z = person.z-tank.z;
  const local = officeTurnPoint(tank.rot,x,z);
  const distance = Math.abs(local.z);
  if (distance >= 3.7) return null;
  // 바깥을 보는 수조의 좌우 축을 고정한다. 옆면을 지나 앞뒤로 걸을 때 반대 끝으로 순간이동하지 않는다.
  const u = .5 - local.x / (2.55 + distance*.68);
  if (u <= -.32 || u >= 1.32) return null;
  // 오목한 방의 벽 너머는 차단한다.
  const steps = Math.ceil(Math.hypot(x,z)*4);
  for (let i=1; i<steps; i++) {
    if (!officeSameRoom(grid,tank,{ x:tank.x+x*i/steps, z:tank.z+z*i/steps })) return null;
  }
  const facing = officeTurnFacingBack(camera,person.frame[0] as OfficeFacing);
  const dir = officeTurnFacing(officeTurn(tank.rot+2), facing);
  const shown = local.z < 0 ? (dir === 'U' ? 'D' : dir === 'D' ? 'U' : dir) : dir;
  return { u, distance, lift:person.lift, art:person.art, frame:(shown+person.frame[1]) as OfficeFrameKey,
    ...(person.userId ? {userId:person.userId} : {}) };
}
