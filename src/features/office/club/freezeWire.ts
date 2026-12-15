import type { OfficeClubFrame } from '../../../shared/officeLive.ts';
import type { ClubRoom } from './clubRules.ts';
import {frame} from './clubWire.ts';
import type { Packet, Player } from './freezeGame.ts';

const directions = ['D','U','L','R'] as const;
type Point = {x:number;z:number;dir:typeof directions[number]};
type Pose = Point & {index:number;moving:boolean;walkT:number};
const point = (p:Point) => [Math.round(100*p.x),Math.round(100*p.z),directions.indexOf(p.dir)];
const pose = (p:Pose) => [...point(p),Number(p.moving),Math.round(1000*p.walkT)];

export function freezeFrame(r:ClubRoom, me:string, packet:unknown):OfficeClubFrame|null {
  const p=packet as Packet;
  if (!p||p.id!==me||p.started!==r.started||r.phase!=='play'||r.game!=='freeze')return null;
  const head=[Number(r.id),r.started,Math.round(p.seq)];
  if (p.type==='walk' && me!==r.host) return frame([8,...head,...pose(p.pose),p.ice]);
  if (p.type!=='state'||me!==r.host||p.players.length!==r.players.length)return null;
  return frame([9,...head,Math.round(p.end),Math.round(p.at),...p.players.flatMap(v=>[
    ...pose(v),v.status,Math.round(v.safeUntil),Math.round(v.since),v.ice,...(v.launch?point(v.launch):[0,0,-1]),
  ])]);
}
export function readFreeze(r:ClubRoom, me:string, from:string, q:number[]):Packet|null {
  const [type,id,started,seq]=q;
  const index=r.players.findIndex(m=>m.id===from&&!m.bot);
  if(r.game!=='freeze'||r.phase!=='play'||index<0||id!==Number(r.id)||started!==r.started||seq<0)return null;
  const pt = (offset:number) => {
    const x=q[offset]/100,z=q[offset+1]/100,dir=directions[q[offset+2]];
    return dir && Math.abs(x)<=1088&&Math.abs(z)<=1088?{x,z,dir}:null;
  };
  const body = (i:number,offset:number) => {
    const pos=pt(offset), step=q[offset+4];
    return pos && (q[offset+3]===0||q[offset+3]===1) && Math.abs(step)<1e10 ?
      {...pos,index:i,moving:!!q[offset+3],walkT:step/1000}:null;
  };
  if(type===8&&me===r.host&&index>0&&q.length===10&&q[9]>=0){
    const pose=body(index,4);
    return pose?{type:'walk',started,seq,id:from,pose,ice:q[9]}:null;
  }
  if(type!==9||me===r.host||from!==r.host||q.length!==6+r.players.length*12)return null;
  const players:Player[]=[];
  for(let i=0;i<r.players.length;i++){
    const n=6+i*12;
    const pos=body(i,n),status=q[n+5],safeUntil=q[n+6],since=q[n+7],ice=q[n+8];
    const launch=q[n+11]===-1?undefined:pt(n+9);
    if (!pos||status<0||status>4||ice<0||launch===null)return null;
    players.push({...pos,status:status as Player['status'],safeUntil,since,ice,...(launch?{launch}:{})});
  }
  return {type:'state',started,seq,id:from,players,end:q[4],at:q[5]};
}
