import type { OfficeClubFrame } from '../../../shared/officeLive.ts';
import type { ClubRoom } from './clubRules.ts';
import {frame} from './clubWire.ts';
import { MARKS_MAX } from './freezeGame.ts';
import type { Mark, Packet, Player } from './freezeGame.ts';

const directions = ['D','U','L','R'] as const;
type Point = {x:number;z:number;dir:typeof directions[number]};
type Pose = Point & {index:number;moving:boolean;walkT:number};
const point = (p:Point) => [Math.round(100*p.x),Math.round(100*p.z),directions.indexOf(p.dir)];
const pose = (p:Pose) => [...point(p),Number(p.moving),Math.round(1000*p.walkT)];
const player = (v:Player) => [...pose(v),v.status,Math.round(v.safeUntil),Math.round(v.since),v.ice,...(v.launch?point(v.launch):[0,0,-1])];

/*
 * 두 벌이다. 8(걸음) · 9(판)는 v1.176.0 까지의 것 그대로이고, 기믹이 있는 판(room.tricks — 모두가 v1.177.0 이상)은 11 · 12 를 쓴다.
 *  11 [방, 시작, 번호, 자세 5, 요청 번호, 무엇(ACT)]
 *  12 [방, 시작, 번호, 끝, 지금, 콜록이 끝나는 때, 자국 수, 사람마다 13(9 의 열둘 + 쓴 것), 자국마다 4(종류 · x · z · 때)]
 * 여덟 명에 자국 아홉이면 숫자 148개다(한도 150 — src/shared/officeLive.ts 의 parseOfficeClubFrame).
 */
export function freezeFrame(r:ClubRoom, me:string, packet:unknown):OfficeClubFrame|null {
  const p=packet as Packet;
  if (!p||p.id!==me||p.started!==r.started||r.phase!=='play'||r.game!=='freeze')return null;
  const head=[Number(r.id),r.started,Math.round(p.seq)];
  if (p.type==='walk' && me!==r.host) return frame(r.tricks?[11,...head,...pose(p.pose),p.ice,p.act??0]:[8,...head,...pose(p.pose),p.ice]);
  if (p.type!=='state'||me!==r.host||p.players.length!==r.players.length)return null;
  if (r.tricks) {
    const marks=(p.marks??[]).slice(-MARKS_MAX);
    return frame([12,...head,Math.round(p.end),Math.round(p.at),Math.round(p.slow??0),marks.length,...p.players.flatMap(v=>[...player(v),v.used]),
      ...marks.flatMap(m=>[m.kind,Math.round(100*m.x),Math.round(100*m.z),Math.round(m.at)])]);
  }
  return frame([9,...head,Math.round(p.end),Math.round(p.at),...p.players.flatMap(player)]);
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
  const tricks=!!r.tricks;
  if(type===(tricks?11:8)&&me===r.host&&index>0&&q.length===(tricks?11:10)&&q[9]>=0){
    const pose=body(index,4);
    return pose?{type:'walk',started,seq,id:from,pose,ice:q[9],...(tricks?{act:q[10]}:{})}:null;
  }
  const first=tricks?8:6,each=tricks?13:12,count=tricks?q[7]:0,after=first+r.players.length*each;
  if(type!==(tricks?12:9)||me===r.host||from!==r.host||count<0||count>MARKS_MAX||q.length!==after+count*4)return null;
  const players:Player[]=[];
  for(let i=0;i<r.players.length;i++){
    const n=first+i*each;
    const pos=body(i,n),status=q[n+5],safeUntil=q[n+6],since=q[n+7],ice=q[n+8],used=tricks?q[n+12]:0;
    const launch=q[n+11]===-1?undefined:pt(n+9);
    if (!pos||status<0||status>(tricks?6:4)||ice<0||launch===null||used<0||used>3)return null;
    players.push({...pos,status:status as Player['status'],safeUntil,since,ice,used,...(launch?{launch}:{})});
  }
  if(!tricks)return {type:'state',started,seq,id:from,players,end:q[4],at:q[5]};
  const marks:Mark[]=[];
  for(let n=after;n<q.length;n+=4){
    if(q[n]<0||q[n]>2||Math.abs(q[n+1])>108800||Math.abs(q[n+2])>108800)return null;
    marks.push({kind:q[n] as Mark['kind'],x:q[n+1]/100,z:q[n+2]/100,at:q[n+3]});
  }
  return {type:'state',started,seq,id:from,players,end:q[4],at:q[5],slow:q[6],marks};
}
