import type { OfficeLayout, OfficeProp } from '../../../shared/officeLayout.ts';
import { officePropSolid, officeSeats } from './officeFurniture.ts';
import type { OfficeSeat } from './officeFurniture.ts';
import { officeCellWalkable, officeEdgePassable, officeRoomAt } from './officeGrid.ts';
import type { OfficeGrid } from './officeGrid.ts';

type Point = {x:number;z:number};
export type ClubSeatPlayer = {id:string;bot:boolean};
export type ClubSeatOccupant = {id:string;seat:string};
export type ClubTable = {prop:OfficeProp; key:number; seats:OfficeSeat[]};

/** 배치 순서 대신 가구 ID로 각 PC에서 같은 테이블을 찾는다. 0은 지정하지 않은 방. */
export function officeClubTableKey(id:string) {
  let n=2166136261;
  for(let i=0;i<id.length;i++)n=Math.imul(n^id.charCodeAt(i),16777619);
  return (n>>>0)+1;
}

export function officeClubTables(props:readonly OfficeProp[]):ClubTable[] {
  return props.filter(p=>p.kind==='gameboard').map(prop=>({
    prop,key:officeClubTableKey(prop.id),seats:officeSeats([prop])
  })).sort((a,b)=>a.key-b.key);
}

/** 버튼은 거리에 상관없이 가장 가까운 빈 의자, 마우스는 누른 탁자, F는 닿는 의자만 고른다. */
export function closestClubSeat(tables:readonly ClubTable[], at:Point, taken:ReadonlySet<string>, reach=Infinity) {
  let chosen:OfficeSeat|undefined;
  for (const table of tables) for (const s of table.seats) {
    const distance=Math.hypot(s.x-at.x,s.z-at.z);
    if(distance<reach&&!taken.has(s.id)){chosen=s;reach=distance}
  }
  return chosen;
}

/**
 * 판을 시작할 때 쓸 탁자(위쪽 메뉴로 연 방 — v1.170.0, 한솔 결정 13): 아무도 앉지 않은 탁자 가운데 내게서 가장 가까운 것, 모두 누가 앉아 있으면
 * 가장 가까운 것. 탁자가 없으면 0(지정하지 않은 방 — 앞 버전처럼 첫 탁자를 쓴다).
 */
export function nearestFreeClubTable(tables:readonly ClubTable[], at:Point, busy:ReadonlySet<string>):number {
  const far=(t:ClubTable)=>Math.min(Math.hypot(t.prop.x-at.x,t.prop.z-at.z),...t.seats.map(s=>Math.hypot(s.x-at.x,s.z-at.z)));
  const sorted=tables.slice().sort((a,b)=>far(a)-far(b)||a.key-b.key);
  return (sorted.find(t=>!t.seats.some(s=>busy.has(s.id)))??sorted[0])?.key??0;
}

/** 두 사람이 동시에 같은 자리를 골랐을 때 한 명만 옮긴다. 양쪽이 다음 자리로 함께 옮겨 다니는 상황을 막는다. */
export function clubTaken(occupants:readonly ClubSeatOccupant[],mine:string,current:string|null) {
  return new Set(occupants.filter(o=>o.id!==mine && (o.seat!==current || o.id<mine)).map(o=>o.seat));
}

/** 방장의 탁자부터 참가 순서대로, 실참가자 우선. 명단 속 사람의 이전 자리는 다시 분배한다. */
export function planClubSeats(tables:readonly ClubTable[], tableKey:number, members:readonly ClubSeatPlayer[],
  occupants:readonly ClubSeatOccupant[], mine:string, current:string|null) {
  const primary=tables.find(t=>t.key===tableKey)??tables[0];
  const assigned=new Map<string,OfficeSeat>();
  if(!primary)return assigned;
  const ids=new Set(members.filter(m=>!m.bot).map(m=>m.id));
  // 방 밖 사람과 같은 틱에 앉은 경우, 내 의자도 명단에 합쳐 어느 PC에서든 같은 쪽에 우선권을 준다.
  const claims=new Map<string,string>();
  if(current)claims.set(current,mine);
  for(const {id,seat} of occupants){
    const owner=claims.get(seat);
    if(owner===undefined||id<owner)claims.set(seat,id);
  }
  const blocked=new Set<string>();
  for(const [seat,id] of claims)if(id!==mine&&!ids.has(id))blocked.add(seat);
  const dist=(t:ClubTable)=>Math.hypot(t.prop.x-primary.prop.x,t.prop.z-primary.prop.z);
  const free=tables.slice().sort((a,b)=>dist(a)-dist(b)).flatMap(t=>t.seats).filter(s=>!blocked.has(s.id));
  const humans=members.filter(m=>!m.bot), bots=members.filter(m=>m.bot);
  for(const person of [...humans,...bots]){
    const seat=free.shift();
    if(!seat)break;
    assigned.set(person.id,seat);
  }
  return assigned;
}

/** 탁자가 없는 배치에만 쓰는 임시 가구. 배치나 저장 데이터는 바꾸지 않는다.
 * 3×3 실내 바닥, 입구·책상과 겹치지 않고 일어설 곳이 있는 자리 중 가장 트인 곳을 고른다. */
export function temporaryClubTable(layout:OfficeLayout,grid:OfficeGrid):OfficeProp|null {
  if(layout.props.some(p=>p.kind==='gameboard'))return null;
  const {x0,z0,w,d}=grid, {spawn}=layout;
  const roomAt=(x:number,z:number)=>officeRoomAt(grid,x,z);
  const spawnRoom=roomAt(Math.floor(spawn.x),Math.floor(spawn.z));
  let best:Point|undefined,score=-Infinity;
  for(let z=z0;z<=z0+d-3;z++) candidate:for(let x=x0;x<=x0+w-3;x++){
    const room=roomAt(x,z);
    if(room<0||grid.rooms[room].kind==='terrace')continue;
    if(spawn.x>x-.3&&spawn.x<x+3.3&&spawn.z>z-.3&&spawn.z<z+3.3)continue;
    for(let i=0;i<3;i++)for(let j=0;j<3;j++){
      if(roomAt(x+i,z+j)!==room||!officeCellWalkable(grid,x+i,z+j))continue candidate;
    }
    if(grid.solids.some(s=>s.x0<x+3&&s.x1>x&&s.z0<z+3&&s.z1>z))continue;
    let clear=0;
    for(let i=0;i<3;i++)for(const [a,b] of [[x+i,z-1],[x+i,z+3],[x-1,z+i],[x+3,z+i]]){
      const other=roomAt(a,b);
      if(other===room&&officeCellWalkable(grid,a,b))clear++;
      // 문이 있는 벽 앞은 비워 둔다. 문 너머에서 넘어오면 탁자 안에 서게 된다.
      if(other>=0&&other!==room&&officeEdgePassable(grid,Math.max(a,x),Math.max(b,z),a<x||a>=x+3))continue candidate;
    }
    if(!clear)continue;
    const rank=(room===spawnRoom?20:0)+clear-Math.hypot(x+1.5-spawn.x,z+1.5-spawn.z)*.05;
    if(rank>score){score=rank;best={x,z}}
  }
  if(!best)return null;
  let id='club:temporary';
  while(layout.props.some(p=>p.id===id))id+='_';
  return {...best,id,kind:'gameboard',rot:0};
}

/** 이용 중인 임시 테이블도 실제 가구와 똑같이 길찾기와 충돌 처리에 포함한다. */
export function withClubTable(grid:OfficeGrid,prop:OfficeProp):OfficeGrid {
  const solid=officePropSolid(prop);
  if(!solid)return grid;
  const walkable=grid.walkable.slice();
  for(let x=prop.x;x<prop.x+3;x++)for(let z=prop.z;z<prop.z+3;z++)walkable[(z-grid.z0)*grid.w+x-grid.x0]=0;
  return {...grid,walkable,solids:[...grid.solids,solid]};
}
