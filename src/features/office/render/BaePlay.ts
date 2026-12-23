import { recordActivity } from '../domain/activityRecords.ts';
import { OfficeSmokeFlow } from '../domain/officeSmokeFlow.ts';
import { officeSmokeSheet, OFFICE_WISP_SIZE } from './officeCigarette.ts';
import type { OfficeTurn } from '../domain/officeTurn.ts';
import type { OfficePerson } from './OfficeScene.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import { Vector3 } from 'three';
import type { PerspectiveCamera, ShaderMaterial } from 'three';
import type { OfficeProp,OfficeFacing } from '../../../shared/officeLayout.ts';
import type { OfficePlayPerson,OfficePose } from '../domain/officePlayTypes.ts';
import type { OfficeWalker } from '../domain/officeMove.ts';
import { OFFICE_FLUSH, OFFICE_RISE, officeFlushPose, officeFlushSway, officeRisePose } from '../domain/officeFlush.ts';
import { officePropRect } from '../domain/officeFurniture.ts';
import type { OfficeGas } from '../domain/officeGas.ts';
import type { OfficeAim } from '../domain/officeRooms.ts';
import { STREET_Y, TERRACE_RAIL } from './TerraceStreet.ts';
import type { OfficeLiveDeed } from '../../../shared/officeDeed.ts';
import { officeBoost } from '../domain/officeRemote.ts';
type Action = Extract<OfficeLiveDeed, { k:'e' }>;

type Point = {x:number;z:number};
type Flight = {target:string;start:number;from:Point;ix:number;iz:number;rail:number};
/** 변기에 빠진 사람(domain/officeFlush.ts). from 은 닿은 자리와 각, at 은 변기의 가운데, prop 은 그 변기의 id. */
type Drain = {start:number;from:Point&{roll:number};at:Point;prop:string};
const IMPACT=1.06, BOUNCE=.38, SETTLE=.21, RECOVER=IMPACT+2, RETURN=RECOVER+.9;
const JUMP=.58;
/**
 * 방구 불(render/OfficeFire.ts — v1.173.0)에 튀어 오른 사람: SCORCH_AIR 초 날며 빙글 돌다 엎어져 SCORCH_LIE 초 누웠다가 SCORCH_UP 초에 일어난다.
 * 그동안은 공기 100% 쓰러짐과 같이 down 이다(걷지 못하고 키를 받지 않는다). 자리는 옮기지 않는다 — 누가 튀었는지는 PC 마다 정하는 꾸밈이다.
 */
const SCORCH_AIR=.75, SCORCH_LIE=1.1, SCORCH_UP=.25, SCORCH_END=SCORCH_AIR+SCORCH_LIE+SCORCH_UP;
const parabola=(t:number)=>4*t*(1-t);
/** 튀어 오른 지 t 초의 높이와 돌린 각. spin 은 도는 쪽(±1). */
function scorchAt(t:number,spin:number,reduced:boolean){
  if(t<SCORCH_AIR){
    const u=t/SCORCH_AIR;
    return reduced?{lift:.35*parabola(u),roll:spin*Math.PI*.5*smooth(u)}:{lift:1.3*parabola(u)-.25*smooth((u-.8)/.2),roll:spin*Math.PI*(2*u+.5*smooth(u))};
  }
  const up=reduced?1:smooth((SCORCH_END-t)/SCORCH_UP);
  return {lift:-.25*up,roll:spin*Math.PI*.5*up};
}
// 운동량을 유지한 첫 낙하와 훨씬 짧은 두 번의 튀어오름. 지면 높이는 거리와 공유한다.
function fallAt(f:Flight,age:number,reduced:boolean){
  const t=clamp01(age/IMPACT), a=clamp01((age-IMPACT)/BOUNCE), b=clamp01((age-IMPACT-BOUNCE)/SETTLE);
  const slide=1.9*t+.22*a+.08*b;
  const x=f.from.x+f.ix*slide;
  const z=f.from.z+(f.rail+.88+f.iz*.27-f.from.z)*t+.12*a+.04*b;
  const y=1.25*(1-t)+STREET_Y*t+(reduced?1.55:3.08)*parabola(t)+(reduced?0:.56*parabola(a)+.15*parabola(b));
  const roll=(f.ix>=0?-1:1)*Math.PI*(reduced?.5*smooth((t-.7)/.3):2*t+.5*smooth(t)+.22*parabola(a)-.06*parabola(b));
  return {x,y,z,roll,age,rail:f.rail,target:f.target,impact:age-IMPACT,scale:1-.17*smooth((t-.45)/.55)};
}
type Gym='treadmill'|'benchpress';
export type BaeMeter={seconds:number;tier:number;duration:number};
type Spot={kind:string;id:string;rot:number;x:number;z:number;hw:number;hd:number};
type GymRequest={spot:Spot;t:number;settle:number;release?:()=>void};
type GymUse={spot:Spot;t:number;seen:number;since:number;tier:number};
type Trail={at:Point;start:number}[];
// 실제 접속자가 함께 있을 때만 짧게 양보를 기다린다. 누락된 내려오기 신호는 갱신 만료로 회복한다.
// 기구 위의 소식(k:'e' 의 gym)은 GYM_REPEAT 초마다 한 번이고, 속도 단계(b)가 바뀌면 그때 바로 한 번 더 나간다. 받는 쪽은 GYM_TIMEOUT 초 동안 소식이
// 없으면 그 사람을 기구에서 내린다 — 이 기준은 v1.165.0 ~ v1.169.0 의 앱도 똑같이 10초다(그 앱들의 frame 의 remoteGym 정리). 그래서 간격은 늘 그보다
// 넉넉히 짧게 둔다(전에는 3초 — 켜 둔 채 자리를 비우면 하루 몫을 크게 썼다).
//
// **돌려 두기가 의도다(v1.170.0 한솔 결정 6)**: 운동 기구는 다른 프로그램으로 일하는 동안 돌려 두라고 있는 것이다. 창이 가려지거나(숨김 · 최소화 ·
// 다 덮임 · 사무실 새 창이 뒤에 있음) 포커스를 잃어도 기구에서 내려오지 않고, 가려진 시간도 운동 시간으로 센다(효과에 상한이 없다).
// v1.169.0 이 넣었던 '포커스를 잃고 2분이면 내려오기' · '10초 넘게 가려졌다 돌아오면 내려오기'를 다시 넣지 않는다.
//  - 그동안의 소식은 GYM_AWAY_REPEAT 초마다로 드물게 보낸다(하루 몫을 아끼려고. 받는 쪽 기준 10초보다 2초 짧다 — 옛 앱이 나를 내리지 않는 가장
//    느린 간격에 여유를 둔 값이다). 다 가려져 그리지 않는 동안에는 타이머가 보낸다(armAway). 나 말고 보는 사람이 없으면 보내지 않는 것은 그대로다.
//  - 겹침: 가려졌다 돌아온 첫 장, 또는 아무도 듣지 못한 채 GYM_TIMEOUT 이 지난 뒤 보는 사람이 생기면 새 요청 시각으로 다시 올라선다(reclaim).
//    남의 화면은 그사이 나를 내렸을 수 있고(메인은 가려지고 20초 뒤 통로를 내려놓는다 — electron/officeLiveChannel.ts), 그 틈에 그 기구에 올라선
//    사람이 있으면 모든 화면이 같은 순서(hearGym — 요청 시각이 이른 쪽)로 그 사람을 남기고 나는 '사용 중'으로 내려온다. 옛 요청 시각으로 돌아오면
//    한참 운동하던 그 사람이 쫓겨난다(v1.169.0 이 가려진 뒤 내려오기를 넣은 까닭). 아무도 올라서지 않았으면 새 시각이어도 그대로 이어진다.
const GYM_SETTLE=.32, GYM_REPEAT=6.5, GYM_AWAY_REPEAT=8, GYM_TIMEOUT=10;
/** 내가 사이렌을 다시 울릴 수 있기까지(초). 보내는 쪽에서만 센다 — 받는 쪽이 거르면 옛 앱과 화면이 갈린다. */
const SIREN_GAP=30;
/**
 * 남의 장외 비행을 남겨 두는 가장 긴 시간(초). 그 사람의 'back' · 다음 움직임 소식 · 떠남이 먼저 오면 그때 끝난다 — 이것은 그 소식을 모두 놓쳤을
 * 때 영영 누워 있지 않게 하는 상한이다.
 */
const FLIGHT_KEEP=60;
/** 효과 표시(ui/BaeStatus.tsx)에 알리는 것. alarmBy 는 경보를 울린 동료의 이름(내가 울렸으면 ''). */
export type BaeHUD={activity:string;progress:number;elapsed:number;run:BaeMeter;power:BaeMeter;down:boolean;away:boolean;alarm:boolean;hint:string;outgoing:boolean;alarmBy:string;};
const meter=(time:number,duration:number):BaeMeter=>({seconds:Math.ceil(time*10)/10,tier:gymTier(time),duration:time>0?Math.ceil(duration*10)/10:0});
const names:Record<string,string>={treadmill:'러닝머신',benchpress:'벤치프레스',siren:'공습경보!!',meetingtable:'회의실'};
const seconds=()=>performance.now()/1000;
const smooth=(p:number)=>{const s=Math.max(0,Math.min(1,p));return s*s*(3-2*s)};
const direction:OfficeFacing[]=['U','L','D','R'];
const range=(p:Point,s:Spot)=>Math.hypot(Math.max(0,Math.abs(p.x-s.x)-s.hw),Math.max(0,Math.abs(p.z-s.z)-s.hd));
export const gymTier=(time:number)=>Math.max(0,Math.min(4,Math.ceil(time/6)));
export const baeStart:BaeHUD={activity:'',progress:0,elapsed:0,run:meter(0,0),power:meter(0,0),down:false,away:false,alarm:false,hint:'',outgoing:false,alarmBy:''};

export class BaePlay {
  private host:HTMLElement;
  private fx:HTMLCanvasElement;
  private me:string;
  private lastTime=0;
  /**
   * 창이 가려졌다(pauseExercise). 다시 그리는 첫 장은 그 공백을 운동 시간에는 더하고(돌려 두기가 의도), 효과가 줄어드는 것 같은 다른 시간에는
   * 더하지 않는다. 기구 위였으면 그 장부터 보는 사람이 있을 때 새 요청 시각으로 다시 올라선다(lapsed — reclaim).
   */
  private paused=false;
  private run=0;
  private power=0;
  private gym:Spot|null=null;
  private charge=0;
  private elapsed=0;
  private recorded=0;
  private runDuration=0;
  private powerDuration=0;
  private alarmEnd=0;
  private downSince=-10;
  private resetAir=true;
  private who=new Map<string,OfficePlayPerson>();
  private resting=new Set<string>();
  /** 방구 불에 튀어 오른 사람(계정 id) → 튄 때(초)와 도는 쪽. */
  private scorched=new Map<string,{start:number;spin:number}>();
  private smokeFlow = new OfficeSmokeFlow();
  private smokeSheet?: HTMLCanvasElement;
  private trail:Trail=[];
  private peerTrails=new Map<string,Trail>();
  private spots:Spot[]=[];
  private props:readonly OfficeProp[]|null=null;
  private pending:Spot|null=null;
  private lastHUD='';
  private flights=new Map<string,Flight>();
  private drains=new Map<string,Drain>();
  private jumping=new Map<string,number>();
  private now=0;
  private fading=false;
  private reduced=false;
  private watching=false;
  private masks=new WeakMap<OfficePixels,Map<string,HTMLCanvasElement>>();
  private ghost(pixels:OfficePixels,tint:string){
    let colors=this.masks.get(pixels);
    if(!colors){colors=new Map();this.masks.set(pixels,colors)}
    const ready=colors.get(tint);if(ready)return ready;
    const mask=document.createElement('canvas');mask.width=pixels.w;mask.height=pixels.h;
    const ctx=mask.getContext('2d')!,image=ctx.createImageData(pixels.w,pixels.h);
    image.data.set(pixels.data);ctx.putImageData(image,0,0);
    ctx.globalCompositeOperation='source-atop';ctx.globalAlpha=.78;ctx.fillStyle=tint;ctx.fillRect(0,0,pixels.w,pixels.h);
    colors.set(tint,mask);return mask;
  }
  private remoteGym=new Map<string,GymUse>();
  private gymReleases=new Map<string,number>();
  private request:GymRequest|null=null;
  private lastRequest=0;
  private nextReport=0;
  /** 마지막으로 알린 속도 단계(b). 바뀌면 다음 장에 바로 한 번 알린다. */
  private toldTier=-1;
  /** 마지막으로 기구 위의 소식을 보는 사람에게 보낸 때(초). 이보다 GYM_TIMEOUT 넘게 지났으면 남의 화면은 나를 이미 내렸다. */
  private toldAt=0;
  /** 가려졌다 돌아와 아직 다시 올라서지 않았다(보는 사람이 생기면 그 장에 reclaim). */
  private lapsed=false;
  /** 다 가려져 그리지 않는 동안 기구 위의 소식을 보내는 타이머(armAway). */
  private awayTimer:ReturnType<typeof setTimeout>|null=null;
  /** 내가 사이렌을 다시 울릴 수 있는 때(초). */
  private nextRing=0;
  /** 지금 울리는 경보를 울린 동료의 이름(내가 울렸으면 ''). */
  private alarmBy='';
  private send:(deed:Action)=>void;
  private wake:()=>void;
  private message:(s:string)=>void;
  private visible:(x:number,z:number)=>boolean;
  private nameOf:(id:string)=>string|null|undefined;
  /** name 은 동료의 이름(경보를 울린 사람을 알릴 때). 없으면 '동료'라고 적는다. */
  constructor(host:HTMLElement,me:string,wake:()=>void,message:(s:string)=>void,send:(deed:Action)=>void, visible:(x:number,z:number)=>boolean, name?:(id:string)=>string|null|undefined){
    this.visible=visible;
    this.send=send;
    this.nameOf=name??(()=>null);
    this.host=host;this.me=me;this.wake=wake;this.message=message;
    this.fx=document.createElement('canvas');this.fx.className='bae-fx';this.fx.setAttribute('aria-hidden','true');
    host.append(this.fx);
  }
  dispose(){this.disconnect();this.fx.remove()}
  disconnect(){
    this.stop();
    this.offline();
  }
  /**
   * 통로가 끊겼다(가려지고 20초가 지나 메인이 내려놓음 · 연결이 끊김 — OfficeStage 의 applyLive 의 status). 남의 기구 · 자취만 잊고, **내 운동은
   * 이어진다(돌려 두기가 의도 — 위의 GYM_ 머리말)**. 다시 붙어 보는 사람이 생기면 그 장에 새 요청 시각으로 다시 올라선다(lapsed — reclaim).
   */
  offline(){
    this.remoteGym.clear();this.peerTrails.clear();
    this.gymReleases.clear();
    for(const id of [...this.who.keys()])if(id!==this.me)this.who.delete(id);
    if(this.gym)this.lapsed=true;
  }
  setProps(props:readonly OfficeProp[]){
    if(this.props===props)return;
    this.props=props;
    const old=new Map(this.spots.map(spot=>[spot.id,spot]));
    this.spots=props.flatMap(p=>{
      const r=officePropRect(p);
      if(!r || !(p.kind in names))return [];
      const prev=old.get(p.id), x=(r.x0+r.x1)/2,z=(r.z0+r.z1)/2;
      // 다른 가구가 바뀌어도 제자리에 있는 기구의 이용자는 그대로 둔다.
      if(prev&&prev.kind===p.kind&&prev.rot===p.rot&&prev.x===x&&prev.z===z)return [prev];
      return [{kind:p.kind,id:p.id,rot:p.rot,x,z,hw:(r.x1-r.x0)/2,hd:(r.z1-r.z0)/2}];
    });
    const goal=this.request?.spot??this.pending;
    if(goal&&!this.spots.includes(goal))this.stop();
    for(const [id,use] of this.remoteGym)if(!this.spots.includes(use.spot))this.removeUse(id,use.t);
  }
  setMe(id:string){
    if(this.me===id)return;
    this.disconnect();
    this.me=id; this.run=0; this.power=0; this.flights.clear();this.drains.clear();this.rises.clear();this.pours=[];this.jumping.clear();
  }
  /** 확정된 개인 운동 시간만 모은다. 열어 둔 동안은 30초 단위로, 내려올 때는 나머지를 알린다. */
  private flushExercise(){
    if(!this.gym || this.elapsed<=this.recorded)return;
    const seconds=Math.round((this.elapsed-this.recorded)*1000)/1000;
    this.recorded=this.elapsed;
    recordActivity(this.me,this.gym.kind==='treadmill'?'runSec':'liftSec',seconds);
  }
  /**
   * 창이 가려져 그리기가 멈춘다. **기구에서 내려오지 않는다(돌려 두기가 의도 — 위의 GYM_ 머리말)**: 쌓인 운동 시간을 적어 두고, 그동안의 소식은
   * 타이머가 GYM_AWAY_REPEAT 초마다 보낸다. 지난 장의 시각(lastTime)은 그대로 둔다 — 다시 그리는 첫 장이 가려져 있던 시간을 운동 시간에 더한다.
   */
  pauseExercise(){
    this.flushExercise();
    this.paused=true;
    if(this.gym)this.lapsed=true;
    this.armAway();
  }
  /**
   * 다 가려진 동안의 기구 위 소식. frame 이 오지 않으니 타이머로 보낸다: 마지막 소식에서 GYM_AWAY_REPEAT 초 뒤에 한 번, 그 뒤로 그 간격마다. 보는
   * 사람은 가려지기 전의 장에서 본 그대로다. 메인이 통로를 내려놓은 뒤(가려지고 20초)의 소식은 나가지 않는다 — 그래서 돌아온 첫 장은 새 시각으로
   * 다시 올라선다(lapsed).
   */
  private armAway(){
    this.clearAway();
    if(!this.paused||!this.gym)return;
    const wait=Math.max(0,this.toldAt+GYM_AWAY_REPEAT-seconds());
    this.awayTimer=setTimeout(()=>{
      this.awayTimer=null;
      if(!this.paused||!this.gym)return;
      if([...this.who.values()].some(p=>p.u!==this.me&&!p.dummy))this.greet();
      else this.toldAt=seconds();
      this.armAway();
    },wait*1000);
  }
  private clearAway(){
    if(this.awayTimer!==null)clearTimeout(this.awayTimer);
    this.awayTimer=null;
  }
  /**
   * 소식이 끊겼던 뒤 보는 사람에게 다시 알린다: 요청 시각을 새로 잡아 올라선 것으로 알린다(위의 GYM_ 머리말의 '겹침'). 그사이 그 기구에 먼저 올라선
   * 사람이 있으면 그 사람의 소식(이나 내 소식을 들은 그 사람의 답)이 오는 대로 hearGym 이 나를 '사용 중'으로 내린다 — 모든 화면이 같은 순서다.
   */
  private reclaim(every:number){
    const r=this.request;
    if(!r)return;
    r.t=Math.max(Date.now(),this.lastRequest+1);
    this.lastRequest=r.t;
    this.lapsed=false;
    this.nextReport=this.now+every;
    this.greet();
  }
  stop(){
    this.clearAway();
    this.lapsed=false;
    this.flushExercise();
    this.recorded=0;
    const request=this.request;
    this.request=null;
    this.pending=null;this.gym=null;this.charge=0;this.elapsed=0;
    request?.release?.();
    if(request&&request.settle!==Infinity)this.send({v:1,k:'e',a:'gym',p:null,t:request.t});
  }
  /** 얼음땡의 방구 가속 중(무대가 장마다 맞춘다): 발의 불꽃과 잔상만 켠다 — 속도와 알리는 단계는 무대가 정한다. */
  rush=0;
  get boost(){return gymTier(this.run)}
  get speed(){return officeBoost(this.boost)}
  get strength(){return gymTier(this.power)}
  get held(){return this.occupied||this.down||this.flying}
  avoidsChair(id:string){return this.airborne(id)||(id===this.me?this.held:this.remoteGym.has(id))}
  /** 장외로 날아갔거나 변기에 빠져 아직 돌아오지 않았다. */
  inFlight(id:string){return this.flights.has(id)||this.draining(id)}
  /** 변기에 빠져 있거나, 변기에서 솟아 아직 내려서지 않았다. */
  draining(id:string){return this.drains.has(id)||this.rises.has(id)}
  /** 내가 빠진 변기(가구 id). 아니면 null. */
  get sunkIn(){return this.drains.get(this.me)?.prop??null}
  /** 내가 변기에서 돌아올 때가 됐다 — 장외와 달리 키를 기다리지 않는다. */
  get flushed(){const own=this.drains.get(this.me);return !!own&&this.now-own.start>=OFFICE_FLUSH.back}
  flush(id:string,from:Drain['from'],at:Point,prop:string){
    if(id===this.me)this.stop();
    this.jumping.delete(id);this.scorched.delete(id);
    this.drains.set(id,{start:seconds(),from,at,prop});this.wake();
  }
  /** 시험용 인물이 빠졌다 돌아올 때가 됐다(id · 빠진 변기). 돌아올 곳은 무대가 정한다. */
  surfaced:((id:string,prop:string)=>void)|null=null;
  /** 변기에서 솟는 사람 · 앉아 있다 튕겨 오른 사람(popped). 내려설 곳은 그 사람이 지금 서 있는 자리다. */
  private rises=new Map<string,{start:number;at:Point;popped:boolean}>();
  rise(id:string,at:Point,popped=false){
    if(id===this.me)this.stop();
    this.jumping.delete(id);this.scorched.delete(id);
    this.rises.set(id,{start:seconds(),at,popped});this.wake();
  }
  /** 사람 없이 물만 도는 자리(얼음땡 — 변기로 뛰어들기 · 던져 넣기 · 솟아나기). prop 이 비었으면 변기가 없는 곳이다. 나이는 빠르기(rate)를 곱해 센다. */
  private pours:{start:number;rate:number;at:Point;prop:string}[]=[];
  pour(at:Point,prop:string,rate=1,from=0){
    this.pours.push({start:seconds()-from/rate,rate,at,prop});this.wake();
  }
  private *waters():Generator<{age:number;at:Point;prop:string}>{
    for(const d of this.drains.values())yield {age:this.now-d.start,at:d.at,prop:d.prop};
    for(const p of this.pours)yield {age:(this.now-p.start)*p.rate,at:p.at,prop:p.prop};
  }
  /** 물이 도는 변기들(가구 id → 옆으로 흔들린 거리). 무대가 그 가구를 옮겨 그린다. */
  bowls(){
    const bowls=new Map<string,number>();
    for(const d of this.waters())if(d.prop)bowls.set(d.prop,officeFlushSway(Math.max(0,d.age),this.reduced));
    return bowls;
  }
  get flying(){return this.inFlight(this.me)}
  /** 내가 장외로 날아갔다(변기에 빠진 것은 빼고). 테라스 풍경과 거리의 끝은 이것만 본다. */
  get overboard(){return this.flights.has(this.me)}
  /** 내가 장외로 던져진 자리(날아가기 시작한 곳). 날아가고 있지 않으면 null. 돌아올 자리를 고를 때 쓴다(OfficeStage 의 backFromFlight). */
  get flightFrom():Point|null{
    const own=this.flights.get(this.me)??this.drains.get(this.me);
    return own?{x:own.from.x,z:own.from.z}:null;
  }
  private get myFlightAge(){
    const own=this.flights.get(this.me);
    return own?this.now-own.start:-1;
  }
  /** 다시 그려야 하는 비행이 있는지: 내 것은 돌아올 때까지, 남의 것은 떨어져 누울 때(RETURN)까지 움직인다. 그 뒤의 남은 누운 채 그대로다. */
  private get flightsMoving(){
    for(const [id,f] of this.flights)if(id===this.me||this.now-f.start<RETURN)return true;
    return this.drains.size>0||this.rises.size>0;
  }
  get away(){return this.myFlightAge>=RECOVER}
  get landing(){const age=this.myFlightAge;return age>=IMPACT&&age<RECOVER}
  // 보도 그림자와 알림용. 다른 사람이 날아가도 내 카메라는 움직이지 않는다.
  private get focusedFlight(){
    const own=this.flights.get(this.me);
    if(own)return own;
    let latest:Flight|undefined;
    for(const f of this.flights.values())if(!latest||f.start>=latest.start)latest=f;
    return latest;
  }
  get flight(){
    const f=this.focusedFlight;
    return f?fallAt(f,Math.max(0,this.now-f.start),this.reduced):null;
  }
  airborne(id:string){return this.jumping.has(id)||this.inFlight(id)}
  jump(id=this.me){
    if(this.airborne(id)||(id===this.me&&this.held))return;
    this.jumping.set(id,seconds());
    if(id===this.me)this.send({v:1,k:'e',a:'jump'});
    this.wake();
  }
  // 내 장외 연출에만 보도를 따라간다. 동료의 낙하는 그 사람이 복귀할 때까지 남아 있을 수 있다.
  track(){
    const f=this.flights.get(this.me);
    if(!f || this.reduced)return null;
    const age=Math.max(0,this.now-f.start);
    const follow=smooth((age-.24)/.96);
    return {...fallAt(f,age,false),follow};
  }
  get down(){return (this.resting.has(this.me)&&this.now-this.downSince<2)||this.scorching(this.me)}
  private scorching(id:string){const s=this.scorched.get(id);return !!s&&this.now-s.start<SCORCH_END}
  /** 방구 불에 튀어 오른다(위의 SCORCH_). 장외로 날아가는 중이거나 이미 튀는 중이면 false. */
  scorch(id:string){
    this.now=seconds();
    if(this.inFlight(id)||this.scorching(id))return false;
    this.scorched.set(id,{start:this.now,spin:Math.random()<.5?-1:1});
    this.jumping.delete(id);
    if(id===this.me)this.stop();
    this.wake();
    return true;
  }
  get alarm(){return this.alarmEnd>seconds()}
  get occupied(){return this.request!==null}
  /** 그 운동 기구(배치의 가구 id)를 지금 누가 — 나든 동료든 — 쓰고 있나. */
  using(id:string){return this.request?.spot.id===id||[...this.remoteGym.values()].some(use=>use.spot.id===id)}
  get travel(){return !!this.pending}
  get active(){
    return this.fading || this.occupied||this.remoteGym.size>0||!!this.pending||this.run>0||this.power>0||this.alarm||this.now-this.downSince<2||
      this.smokeFlow.active||this.trail.length>0||this.peerTrails.size>0||this.flightsMoving||this.pours.length>0||this.jumping.size>0||this.scorched.size>0;
  }
  front(s:Spot){
    const r=s.rot;return {x:s.x+(r===1?1:r===3?-1:0)*(s.hw+.5),z:s.z+(r===0?1:r===2?-1:0)*(s.hd+.5)};
  }
  visit(spot:Spot,walk:(x:number,z:number)=>boolean){
    if(!this.visible(spot.x,spot.z)||!this.spots.includes(spot))return;
    if(this.taken(spot)){this.busy(spot);return}
    this.stop();
    if(spot.kind==='siren'){this.ring();return}
    const dest=this.front(spot);
    if(walk(dest.x,dest.z)){this.pending=spot;this.message(names[spot.kind]+'까지 걸어가는 중')}
    else this.message('가구 앞에 빈자리가 필요해요.');
  }
  /** 닿는 기구들(가까운 차례). 회의 탁자와 다른 공간에서 겹쳐 보이는 것은 뺀다. */
  private inReach(p:Point){
    return this.spots.filter(s=>s.kind!=='meetingtable'&&range(p,s)<=1.08&&this.visible(s.x,s.z)).sort((a,b)=>range(p,a)-range(p,b));
  }
  nearest(p:Point){
    return this.inReach(p)[0];
  }
  /**
   * F 의 차례(domain/officeInteract.ts 의 officeFAction)에 넣을 것: 닿는 비어 있는 운동 기구(gym) · 사이렌(siren), 그리고 남이 쓰고 있는
   * 기구(busy — F 를 잡지 않고 할 일이 없을 때의 안내에만 쓴다). 저마다 가장 가까운 것 하나의 가구 id 와 종류다. 기구 위에 있거나 쓰러져
   * 있거나 날아가는 동안에는 모두 없다(그때의 F 는 기구의 일이거나 아무 일도 없다).
   */
  reach(p:Point){
    const near=this.held?[]:this.inReach(p);
    const pick=(test:(s:Spot)=>boolean)=>{const s=near.find(test);return s?{id:s.id,kind:s.kind}:null};
    return {
      gym:pick(s=>s.kind!=='siren'&&!this.taken(s)),
      siren:pick(s=>s.kind==='siren'),
      busy:pick(s=>s.kind!=='siren'&&this.taken(s)),
    };
  }
  /** F 로 그 기구(가구 id)를 쓴다: 운동 기구면 올라서기를 청하고, 사이렌이면 울린다. 닿지 않거나 무엇을 하는 중이면 false. */
  use(w:OfficeWalker,id:string){
    const s=this.held?undefined:this.inReach(w).find(spot=>spot.id===id);
    if(!s)return false;
    this.enter(w,s);
    return true;
  }
  /** 올라선 운동 기구가 정해졌는지(아직 확인받는 중이면 false — occupied 는 둘 다 참이다). */
  get exercising(){return this.gym!==null}
  hit(point:Pick<OfficeAim,'x'|'z'|'ray'>,edit:boolean){
    const {ray}=point;
    return this.spots.find(s=>{
      // 꾸미는 동안에는 어느 기구도(사이렌도) 누르기를 받지 않는다 — 다른 가구처럼 고르기만 한다.
      if(edit||s.kind==='meetingtable'||!this.visible(s.x,s.z))return false;
      if(!ray||Math.abs(ray.dy)<.001)return range(point,s)<.04;
      const top=s.kind==='siren'?1.57:s.kind==='benchpress'?1.05:.82;
      for(let y=top;y>=0;y-=.08){
        const t=(y-ray.oy)/ray.dy;
        if(t>0&&range({x:ray.ox+ray.dx*t,z:ray.oz+ray.dz*t},s)<.001)return true;
      }
      return false;
    });
  }
  /**
   * 기구 위면 내려오고(확인받는 중이면 그만두고), 아니면 가장 가까운 기구를 쓴다. 무대의 F 는 기구 위에서만 이것을 부르고, 기구에 오르기 ·
   * 사이렌 울리기는 use 로 한다 — F 의 차례는 domain/officeInteract.ts 의 officeFAction 하나가 정한다.
   */
  interact(w:OfficeWalker){
    if(this.occupied){this.stop();this.wake();return true}
    const s=this.nearest(w);
    if(!s||this.held)return false;
    this.enter(w,s);
    return true;
  }
  private enter(w:OfficeWalker,s:Spot){
    if(s.kind==='siren'){this.ring();return}
    if(s.kind==='meetingtable')return;
    this.pending=null;
    // 걸어오는 사이에 먼저 올라선 사람도 다시 확인한다.
    if(this.taken(s)){this.busy(s);return}
    w.goal=null;w.path=[];w.moving=false;
    const req:GymRequest={spot:s,t:Math.max(Date.now(),this.lastRequest+1),settle:Infinity};
    this.request=req;
    this.lastRequest=req.t;
    this.wake();
    // 브라우저 시안은 같은 계정으로 여러 탭을 열 수 있다. 같은 계정의 방송은 자신에게 되돌아오지 않는다.
    const locks=typeof window!=='undefined'&&'__bflowMockOffice' in window ? window.navigator?.locks : undefined;
    if(!locks){this.reserve(req);return}
    void locks.request('bflow:preview:office-gym:'+s.id,{ifAvailable:true},lock=>{
      if(this.request!==req)return;
      if(!lock){this.stop();this.busy(s);return}
      return new Promise<void>(release=>{req.release=release;this.reserve(req)});
    }).catch(()=>{if(this.request===req){this.stop();this.message('운동 기구를 확인하지 못했어요. 다시 시도해 주세요.');this.wake()}});
  }
  private reserve(req:GymRequest){
    const now=seconds();
    const together=Array.from(this.who.values()).some(person=>person.u!==this.me&&!person.dummy);
    req.settle=now+(together?GYM_SETTLE:0);
    if(!together)this.gym=req.spot;
    this.lastTime=now;
    this.nextReport=req.settle+GYM_REPEAT;
    this.greet();this.wake();
  }
  private busy(s:Spot){this.message(names[s.kind]+' 사용 중 · 동료가 내려온 뒤에 이용하세요.');this.wake()}
  private taken(s:Spot){
    for(const use of this.remoteGym.values())if(use.spot===s)return true;
    return false;
  }
  /** 지금 알릴 속도 단계(러닝머신이면 그 단계, 아니면 0). 기구 위의 소식(greet)이 싣는 b 와 같은 값이다. */
  private get reportTier(){return this.request?.spot.kind==='treadmill'?this.boost:0}
  greet(){
    const r=this.request;
    if(!r||r.settle===Infinity)return;
    this.toldTier=this.reportTier;
    this.toldAt=seconds();
    this.send({v:1,k:'e',a:'gym',p:r.spot.id,t:r.t,...(r.spot.kind==='treadmill'&&this.boost?{b:this.boost}:{})});
  }
  private removeUse(id:string,t:number){
    this.remoteGym.delete(id);
    if(t>0)this.gymReleases.set(id,t);
  }
  private hearGym(id:string,prop:string|null,t:number,tier:number){
    const prev=this.remoteGym.get(id);
    if(t&&((prev&&prev.t>t)||t<=(this.gymReleases.get(id)??0)))return;
    const spot=this.spots.find(s=>s.id===prop&&(s.kind==='treadmill'||s.kind==='benchpress'));
    if(!spot){this.removeUse(id,t);return}
    // 동시에 요청하면 모든 화면이 같은 순서(요청 시각, 같으면 계정 id)로 한 명만 남긴다.
    const earlier=(stamp:number,who:string)=>stamp<t||(stamp===t&&who<id);
    const local=this.request;
    if(local?.spot===spot){
      if(local.settle!==Infinity&&earlier(local.t,this.me)){
        this.removeUse(id,t);
        this.greet();
        return;
      }
      this.stop();this.busy(spot);
    }
    for(const [other,use] of this.remoteGym){
      if(other===id||use.spot!==spot)continue;
      if(earlier(use.t,other)){this.removeUse(id,t);return}
      this.removeUse(other,use.t);
    }
    const now=seconds();
    this.remoteGym.set(id,{spot,t,tier,seen:now,since:prev?.t===t&&prev.spot===spot?prev.since:now});
  }
  hear(id:string,deed:Action){
    if(id===this.me)return;
    if(deed.a==='jump')this.jump(id);
    // 남이 울린 경보는 거르지 않고 울린다(간격은 보내는 쪽만 센다). 누가 울렸는지는 보낸 사람(id)으로 안다 — 소식에 새 칸을 싣지 않는다.
    if(deed.a==='alarm')this.ring(false,this.nameOf(id)||'동료');
    if(deed.a==='back'){const flown=this.flights.delete(id);if(this.drains.delete(id)||flown)this.wake()}
    if(deed.a==='gym'){
      this.hearGym(id,deed.p,deed.t??0,deed.b??0);
      this.wake();
    }
  }
  /**
   * 날아간 남(id)이 다시 움직였다는 소식이 왔다(같은 소식이 한 번 더 온 것은 아니다 — OfficeStage 의 applyLive): 그 사람의 'back' 을 놓쳤어도
   * 돌아온 것이다. 떨어지는 동안(IMPACT 전)에 닿은 것은 던져지기 전의 늦은 소식일 수 있어 넘긴다 — 날아가는 사람은 돌아올 때까지 움직임을 보내지 않는다.
   */
  moved(id:string){
    const f=this.flights.get(id)??this.drains.get(id);
    if(id===this.me||!f||seconds()-f.start<IMPACT)return;
    this.flights.delete(id);this.drains.delete(id);this.wake();
  }
  /**
   * 경보를 울린다. send 면 내가 사이렌을 울린 것이다: 앞서 울린 뒤 SIREN_GAP 초가 지나지 않았으면 울리지 않고 남은 시간만 알린다(그때는 기록 ·
   * 소식도 없다). by 는 남이 울린 경보의 그 사람 이름(덮개에 적는다).
   */
  ring(send=true,by=''){
    const now=seconds();
    if(send){
      if(now<this.nextRing){this.message(`사이렌은 ${Math.ceil(this.nextRing-now)}초 뒤에 다시 울릴 수 있어요.`);this.wake();return}
      this.nextRing=now+SIREN_GAP;
      recordActivity(this.me,'alarm');
      this.send({v:1,k:'e',a:'alarm'});
    }
    this.alarmEnd=now+3;this.alarmBy=send?'':by;this.wake();
  }
  quiet(){this.alarmEnd=0;this.wake()}
  puff(person: OfficePerson) {
    this.smokeFlow.begin(person, this.now);
    this.wake();
  }
  smoke(person: OfficePerson, turn: OfficeTurn) {
    if (!person.mesh.visible) return;
    const dir = person.frame[0] as OfficeFacing;
    const { x, y, z } = person.mesh.position;
    const roll = (person.mesh.material as ShaderMaterial).uniforms.rot.value;
    this.smokeFlow.sample(person, { x, y, z, dir, turn, roll, mouth: person.mouths[dir] }, this.now, this.reduced);
  }
  collapse(force=false,gas?:OfficeGas){
    this.downSince=seconds();this.resting.clear();
    for(const [id,p] of this.who){
      const air=gas?.airAt(p.x,p.z);
      if(force || (air && air.pct===100&&!air.venting&&!air.smoky))this.resting.add(id);
    }
    if(this.resting.has(this.me))this.stop();
    this.wake();
  }
  checkGas(gas:OfficeGas){
    if(!gas.live){this.resetAir=true;return}
    let full=false, clear=true;
    for(const p of this.who.values()){
      const air=gas.airAt(p.x,p.z);
      if(air.smoky||air.venting)continue;
      if(air.pct>=100)full=true;
      if(air.pct>76)clear=false;
    }
    if(clear)this.resetAir=true;
    if(this.resetAir&&full){this.resetAir=false;this.collapse(false,gas)}
  }
  launch(target:string,x:number,z:number,ix:number,iz:number,power:number,rail=TERRACE_RAIL){
    // 장외 판정에는 던진 순간의 값만 쓴다. 다른 사람의 복귀 시점은 화면마다 다를 수 있다.
    if(!power||iz<.22)return false;
    this.startFlight(target,{x,z},ix,iz,rail);
    return true;
  }
  startFlight(target:string,from:Point,ix:number,iz:number,rail:number){
    if(target===this.me)this.stop();
    this.jumping.delete(target);
    this.flights.set(target,{target,start:seconds(),from:{x:from.x,z:from.z},ix,iz,rail});this.wake();
  }
  returnToRoom(prop?:string){
    const flown=this.flights.delete(this.me);
    if(!this.drains.delete(this.me)&&!flown)return;
    this.send({v:1,k:'e',a:'back',...(prop?{p:prop}:{})});this.wake();
  }
  /**
   * 한 장. unfocused 는 창이 보이지만 포커스를 잃은 때다(OfficeStage 가 알린다 — 없으면 포커스가 있는 것으로 친다): 기구 위의 소식을
   * GYM_AWAY_REPEAT 초마다로 드물게 보낸다. **포커스를 잃었다고 · 오래 가려졌었다고 기구에서 내리지 않는다(돌려 두기가 의도 — 위의 GYM_ 머리말)**.
   */
  frame(w:OfficeWalker,people:OfficePlayPerson[],reduced:boolean,editing:boolean,unfocused=false){
    this.now=seconds();this.reduced=reduced;
    const before=this.active;
    const gap=this.lastTime?this.now-this.lastTime:0;
    // 기구 위의 시간(work)은 가려진 동안도 · 느린 장도 그대로 센다(효과에 상한이 없다). 그 밖의 시간(dt — 효과가 줄어드는 것 · 그림)은 한 장에
    // 0.25초까지이고 가려진 동안은 흐르지 않는다(예전 그대로).
    const dt=this.paused?0:Math.min(.25,gap), work=gap;
    this.lastTime=this.now;this.paused=false;
    this.clearAway();
    this.who.clear();for(const p of people)this.who.set(p.u,p);
    for(const [id,s] of this.scorched)if(this.now-s.start>=SCORCH_END||!this.who.has(id))this.scorched.delete(id);
    const site=this.request?.spot;
    // 기구에서 내려오는 것은 꾸미기 · 기구가 안 보이는 공간 · 앉음 · 기구에서 멀어짐뿐이다. 오래 멈췄던 장(가려짐 · 절전)도 내리지 않고, 보는 사람이
    // 있으면 새 요청 시각으로 다시 올라선다(아래의 reclaim — 그사이 올라선 사람이 있으면 그 사람이 먼저다).
    if(editing || (site && (!this.visible(site.x,site.z)||this.who.get(this.me)?.seated||range(w,site)>1.8)))this.stop();
    for(const [id,{spot,seen,since}] of this.remoteGym){
      const p=this.who.get(id);
      if(!p||this.now-seen>GYM_TIMEOUT)this.remoteGym.delete(id);
      // 시작 방송이 실제 이동보다 먼저 도착할 수 있다.
      else if(this.now-since>1&&(p.seated||range(p,spot)>1.8))this.remoteGym.delete(id);
    }
    for(const id of this.gymReleases.keys())if(!this.who.has(id))this.gymReleases.delete(id);
    if(this.pending&&!w.moving&&!w.goal&&!w.path.length){
      const s=this.pending;this.pending=null;
      if(this.visible(s.x,s.z)&&range(w,s)<1.12)this.enter(w,s);
    }
    const request=this.request;
    if(request&&!this.gym&&this.now>=request.settle){
      this.gym=request.spot;this.greet();
    }else if(this.gym){
      this.elapsed+=work;
      if(this.elapsed-this.recorded>=30)this.flushExercise();
      // 3초마다 한 칸 — 가려져 있던 장은 그동안의 칸을 한꺼번에 채운다.
      this.charge+=work;
      while(this.charge>=3){
        this.charge-=3;
        if(this.gym.kind==='treadmill'){this.run+=6;this.runDuration=this.run}
        else{this.power+=6;this.powerDuration=this.power}
      }
    }
    // 기구 위의 소식(보는 사람이 있을 때만): 소식이 끊겼던 뒤(가려졌다 돌아옴 · 아무도 듣지 못한 채 GYM_TIMEOUT 이 지남)면 그 장에 새 요청 시각으로
    // 다시 올라서고, 아니면 GYM_REPEAT 초(포커스를 잃었으면 GYM_AWAY_REPEAT 초)마다, 그리고 속도 단계가 바뀐 장에 바로 한 번(충전이 찼다고 보내지는
    // 않는다 — 단계가 그대로면 같은 소식이다).
    if(this.gym){
      const every=unfocused?GYM_AWAY_REPEAT:GYM_REPEAT, seen=people.some(p=>p.u!==this.me&&!p.dummy);
      if(seen&&(this.lapsed||this.now-this.toldAt>GYM_TIMEOUT))this.reclaim(every);
      else if(this.reportTier!==this.toldTier||this.now>=this.nextReport){
        this.nextReport=this.now+every;
        if(seen)this.greet();
        else this.toldTier=this.reportTier;
      }
    }
    // 운동하는 동안 두 효과를 모두 보존한다. 기구까지 걷는 시간은 평소대로 흐른다.
    if(!this.gym){
      this.run=Math.max(0,this.run-dt);
      this.power=Math.max(0,this.power-dt);
    }
    // 남의 비행은 그 사람의 'back'(hear) · 다음 움직임(moved) · 떠남 가운데 먼저 오는 것까지 남긴다 — 그때까지 그 사람은 거리에 누워 있다(그 사람의
    // 화면과 같다. 전에는 떨어진 뒤 바로 지워 남의 화면에서만 테라스에 다시 서 있었다). 그 소식을 모두 놓쳐도 FLIGHT_KEEP 초가 지나면 끝난다.
    for(const [id,f] of this.flights){
      if(id!==this.me&&(!this.who.has(id)||this.now-f.start>FLIGHT_KEEP))this.flights.delete(id);
    }
    // 변기에 빠진 사람도 같다. 시험용 인물은 알려 올 사람이 없으므로 때가 되면 스스로 돌아온다.
    for(const [id,d] of this.drains){
      const p=this.who.get(id),age=this.now-d.start;
      if(id===this.me||p&&age<=(p.dummy?OFFICE_FLUSH.back:OFFICE_FLUSH.keep))continue;
      this.drains.delete(id);
      if(p?.dummy)this.surfaced?.(id,d.prop);
    }
    for(const [id,r] of this.rises)if(!this.who.has(id)||this.now-r.start>=(r.popped?OFFICE_RISE.popped:OFFICE_RISE.out))this.rises.delete(id);
    this.pours=this.pours.filter(p=>(this.now-p.start)*p.rate<OFFICE_FLUSH.burp+.7);
    for(const [id,start] of this.jumping)if(this.now-start>=JUMP||editing||!this.who.has(id)||this.who.get(id)?.seated)this.jumping.delete(id);
    this.trail=this.trail.filter(t=>this.now-t.start<.34);
    if((this.run>0||this.rush>0)&&w.moving&&this.now-(this.trail.at(-1)?.start??0)>.037)this.trail.push({at:{x:w.x,z:w.z},start:this.now});
    for(const [id,trail] of this.peerTrails){
      while(trail.length&&this.now-trail[0].start>=.34)trail.shift();
      if(!trail.length||!this.who.has(id))this.peerTrails.delete(id);
    }
    for(const p of people){
      if(!p.boost||!p.moving||p.u===this.me||!this.visible(p.x,p.z)||this.remoteGym.has(p.u))continue;
      const trail=this.peerTrails.get(p.u)??[];
      if(this.now-(trail.at(-1)?.start??-1)>.037)trail.push({at:{x:p.x,z:p.z},start:this.now});
      this.peerTrails.set(p.u,trail);
    }
    this.smokeFlow.advance(this.now, this.reduced);
    const focus=this.focusedFlight;
    const snap:BaeHUD={activity:this.gym?names[this.gym.kind]:'',progress:Math.floor(this.charge*10)/10,elapsed:Math.floor(this.elapsed),
      run:meter(this.run,this.runDuration),power:meter(this.power,this.powerDuration),
      down:this.down||this.landing,alarm:this.alarm,away:this.away, hint:this.pending?names[this.pending.kind]:'',outgoing:!!focus&&!this.flying&&this.now-focus.start<RECOVER,
      alarmBy:this.alarm?this.alarmBy:''};
    const key=JSON.stringify(snap);
    if(this.lastHUD!==key){this.lastHUD=key;this.host.dispatchEvent(new CustomEvent('bae:hud',{detail:snap,bubbles:true}))}
    this.fading=false;
    this.fading=before&&!this.active&&!this.watching;
    this.watching=this.fading;
    return before||this.active;
  }
  /**
   * 그 사람이 여기서 무엇을 하는지 — 그린 동작을 고르는 데만 쓴다(차례는 아래의 pose 와 같다). posed: 사람끼리의 놀이가 이미 모습을 정했다.
   * keep: 장외 · 변기 · 불에 튀어 오름 · 공기 100% 쓰러짐은 몸을 눕히고 돌리는 계산이 장면이라 그린 동작을 쓰지 않는다.
   */
  sceneOf(id:string,posed:boolean):{scene:'keep'|'treadmill'|'bench'|null;jump:boolean}{
    if(!this.who.has(id))return {scene:null,jump:false};
    if(this.inFlight(id)||this.scorching(id)||(this.resting.has(id)&&this.now-this.downSince<2))return {scene:'keep',jump:false};
    const spot=posed?undefined:id===this.me?this.gym:this.remoteGym.get(id)?.spot;
    return spot?{scene:spot.kind==='treadmill'?'treadmill':'bench',jump:false}:{scene:null,jump:!posed&&this.jumping.has(id)};
  }
  pose(id:string,base:OfficePose|null,current?:OfficeWalker):(OfficePose & {streetFall?:boolean;gone?:boolean;small?:number})|null{
    const p=this.who.get(id);
    if(!p)return base;
    const flight=this.flights.get(id);
    if(flight){
      // 원래 캐릭터를 그대로 난간 밖으로 보낸다. 누운 그림의 중심과 발밑의 차를 보정한다.
      const f=fallAt(flight,Math.max(0,this.now-flight.start),this.reduced);
      return {x:f.x,z:f.z,dir:'D',moving:false,walkT:0,lift:f.y-.53*smooth((f.age-.84)/.22),roll:f.roll,streetFall:f.z>=f.rail};
    }
    const drain=this.drains.get(id);
    if(drain)return officeFlushPose(drain.from,drain.at,Math.max(0,this.now-drain.start),this.reduced);
    const rise=this.rises.get(id);
    if(rise)return officeRisePose(rise.at,current??p,Math.max(0,this.now-rise.start),this.reduced,rise.popped);
    const burnt=this.scorched.get(id);
    if(burnt&&this.now-burnt.start<SCORCH_END)return {...p,moving:false,...scorchAt(this.now-burnt.start,burnt.spin,this.reduced)};
    if(this.resting.has(id)&&this.now-this.downSince<2){
      const t=this.now-this.downSince,k=this.reduced?1:smooth(t/.25)*smooth((2-t)/.24);
      return {...p,moving:false,lift:-.25*k,roll:Math.PI*.5*k};
    }
    const s=id===this.me?this.gym:this.remoteGym.get(id)?.spot;
    if(s&&!base){
      const run=s.kind==='treadmill',u=this.reduced?0:Math.sin(this.now*6.2);
      return {...p,x:s.x,z:s.z+.12,dir:run?direction[s.rot]:'D',moving:run,walkT:this.now*1.7,
        lift:run?.18+Math.abs(u)*.05:.34+u*.095,roll:run?0:Math.PI/2-.08*u};
    }
    const jump=this.jumping.get(id);
    if(jump!==undefined&&!base)return {...(current??p),lift:(this.reduced?.3:.94)*parabola(clamp01((this.now-jump)/JUMP)),roll:0};
    return base;
  }
  draw(camera:PerspectiveCamera,canvas:HTMLCanvasElement,me:OfficeWalker,outside:boolean,pixels:OfficePixels,peerPixels?:(id:string)=>OfficePixels|undefined,spins?:readonly (Point & {angle:number;lift:number;speed:number})[],firstPerson=false){
    const fx=this.fx;
    if(fx.width!==canvas.width||fx.height!==canvas.height){fx.width=canvas.width;fx.height=canvas.height}
    const ctx=fx.getContext('2d')!;ctx.clearRect(0,0,fx.width,fx.height);
    // 눈높이에서는 발이 카메라 바로 밑에 있어 화면상 키로 효과 크기를 계산할 수 없다.
    if(firstPerson)return;
    const project=(p:Point,h=0,up=0)=>{
      const v=new Vector3(p.x,h,p.z).applyMatrix4(camera.matrixWorldInverse);
      v.y+=up;v.applyMatrix4(camera.projectionMatrix);
      return {x:(v.x+1)*fx.width/2,y:(1-v.y)*fx.height/2};
    };
    // 캐릭터 그림은 월드 수직축이 아닌 화면의 위쪽으로 1.5칸 선다. 위에서 봐도 같은 비율로 맞춘다.
    const actor=this.gym?{x:this.gym.x,z:this.gym.z+.12}:me;
    const h=this.gym?.kind==='treadmill'?.22:this.gym?.kind==='benchpress'?.34:0;
    const foot=project(actor,h),high=project(actor,h,1.5);
    const size=Math.max(16,foot.y-high.y);
    if(this.gym&&fx.width&&fx.height){
      const anchor=this.host.parentElement?.style;
      anchor?.setProperty('--bae-gym-x',(foot.x/fx.width*100).toFixed(2)+'%');
      anchor?.setProperty('--bae-gym-y',((high.y+(this.gym.kind==='benchpress'?size*.18:0))/fx.height*100).toFixed(2)+'%');
    }
    const dot=Math.max(1,Math.round(size/29));
    const brush=(dot:number)=>(x:number,y:number,w:number,h:number,color:string,alpha=1)=>{
      ctx.globalAlpha=clamp01(alpha);ctx.fillStyle=color;
      ctx.fillRect(Math.round(x/dot)*dot,Math.round(y/dot)*dot,Math.max(1,Math.round(w/dot))*dot,Math.max(1,Math.round(h/dot))*dot);
    };
    const box=brush(dot);
    // 의자 바퀴 양옆에 반 바퀴씩 엇갈리는 짧은 도트 궤적. 회전이 느려질 때 함께 사라진다.
    if (!this.reduced && spins?.length) {
      ctx.save();
      for (const spin of spins) {
        if (!this.visible(spin.x,spin.z)) continue;
        const center=project(spin,spin.lift,.16);
        const scale=(center.y-project(spin,spin.lift,1.16).y)*.49;
        const fade=clamp01(spin.speed*.42);
        for (let arc=0;arc<2;arc++) for (let j=0;j<15;j++) {
          const a=spin.angle+arc*Math.PI-Math.sign(spin.angle)*j*.077;
          const r=scale*(1+j*.012);
          box(center.x+Math.sin(a)*r,center.y+Math.cos(a)*r*.35,dot*1.5,dot,
            arc?'#fff6d1':'#caf6ff',fade*(1-j/15)*.95);
        }
      }
      ctx.restore();
    }
    if(outside)for(const f of this.flights.values()){
      if(!this.visible(f.from.x,f.from.z))continue;
      const age=Math.max(0,this.now-f.start), drop=fallAt(f,age,this.reduced);
      // 궤적도 과거의 월드 위치를 현재 카메라로 투영하므로 회전·확대 중에 점이 떠다니지 않는다.
      if(!this.reduced&&age<IMPACT+.25)for(let i=1;i<8;i++){
        const at=age-i*.045;
        if(at<0||at>IMPACT)continue;
        const p=fallAt(f,at,false),q=project(p,p.y+.75);
        const w=(i<4?3:2)*dot;
        box(q.x-w/2,q.y-w/2,w,w,i%2?'#ffe6a5':'#fff9e9',(8-i)*.096);
      }
      const hit=project(drop,STREET_Y);
      if(!this.reduced&&drop.impact>0&&drop.impact<.52){
        const k=drop.impact/.52;
        for(let i=0;i<12;i++){
          const d=i%2?1:-1, x=hit.x+d*size*(.41+(i%6)*.14*k);
          const y=hit.y-size*parabola(k)*(.16+(i%5)*.08);
          box(x-2*dot,y,4*dot,3*dot,i%3?'#fff1d2':'#ffb750',1-k);
        }
      }
      if(age>=IMPACT&&age<RECOVER){
        const head=project(drop,drop.y);
        for(let i=0;i<3;i++){
          const th=(this.reduced?0:this.now*4)+2.094*i;
          const x=head.x+size*(Math.cos(th)*.38+(f.ix>=0?.33:-.33)),y=head.y-size*(.69+Math.sin(th)*.13);
          box(x-dot,y-2*dot,2*dot,5*dot,'#ffb72d');box(x-2*dot,y,5*dot,2*dot,'#ffeb84');box(x,y,dot,dot,'#fff');
        }
      }
    }
    // 변기: 꽂힐 때와 꿀럭 넘칠 때 물이 튀고, 도는 동안 구멍 둘레로 물이 감긴다. 다 내려간 뒤에는 물방울만 보글거린다.
    for(const d of this.waters()){
      if(!this.visible(d.at.x,d.at.z))continue;
      const {age}=d,{dive,swirl,gone,burp}=OFFICE_FLUSH,rim=project(d.at,.44),unit=rim.y-project(d.at,.44,1).y;
      const splash=(k:number,count:number,high:number)=>{
        if(k<=0||k>=1)return;
        for(let i=0;i<count;i++){
          const side=(i%2?1:-1)*(.14+(i%5)*.13);
          box(rim.x+side*unit*(.35+k),rim.y-unit*parabola(k)*high*(.55+(i%4)*.17)+unit*k*k*.25,(i%3?2:3)*dot,(i%3?2:3)*dot,i%4===0?'#f4fbff':i%2?'#8fd0f2':'#5fb0df',1.3-k);
        }
      };
      if(!this.reduced){
        splash((age-dive*.8)/.6,18,1.05);
        splash((age-burp)/.65,14,.8);
        if(age>dive&&age<gone){
          const mid=rim,wide=unit*.42*(1-.5*smooth((age-swirl)/(gone-swirl)));
          const fade=Math.min(1,(age-dive)/.2)*(1-smooth((age-gone+.2)/.2));
          for(let i=0;i<20;i++){
            const th=age*11-i*.27,near=1-(i%10)*.055;
            box(mid.x+Math.cos(th+(i>9?Math.PI:0))*wide*near,mid.y+Math.sin(th+(i>9?Math.PI:0))*wide*.42*near,(i%10<4?3:2)*dot,2*dot,i%10<3?'#f4fbff':i%2?'#8fd0f2':'#5fb0df',fade*(1-(i%10)*.07));
          }
        }
      }
      if(age>gone-.1&&age<burp+.65){
        for(let i=0;i<5;i++){
          const k=this.reduced?.4:((age*1.7+i*.37)%1),r=(1+(i%3))*dot;
          box(rim.x+(i-2)*unit*.1-r,rim.y-unit*.5*k-r,2*r,2*r,i%2?'#bfe6fb':'#8fd0f2',(1-k)*(1-smooth((age-burp)/.65)));
        }
      }
    }
    if (this.smokeFlow.active) {
      const sheet = this.smokeSheet ??= officeSmokeSheet();
      const n = OFFICE_WISP_SIZE;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      this.smokeFlow.draw(this.now, this.visible, mark => {
        const center = project(mark, mark.y, mark.up);
        const scale = center.y - project(mark, mark.y, mark.up + 1).y;
        const unit = Math.max(1, Math.round(scale / 32));
        const diameter = Math.max(2, Math.round(mark.radius * scale * 2 / unit)) * unit;
        const x = Math.round((center.x - diameter / 2) / unit) * unit;
        const y = Math.round((center.y - diameter / 2) / unit) * unit;
        ctx.globalAlpha = mark.alpha;
        ctx.drawImage(sheet, n * mark.variant, 0, n, n, x, y, diameter, diameter);
      });
      ctx.restore();
    }
    const exercise=(foot:{x:number;y:number},size:number,gym:Spot|null,tier:number,walking:boolean,trail:Trail,art:OfficePixels)=>{
      const dot=Math.max(1,Math.round(size/29)),box=brush(dot);
      const training=gym?.kind==='treadmill';
      if((tier>0||training)&&(!gym||training)){
        const rainbow=['#fa75c7','#ae86ff','#59e7ff','#63ffc0','#fff384','#ff964e'];
        const blue=tier===3, gold=tier===4;
        const rim=blue?'#3476e8':gold?'#ff5d7a':'#eb491f';
        const core=blue?'#5feaff':gold?'#ffd24b':'#ffac25';
        const shine=blue?'#c5ffff':'#fff89c';
        const moving=walking||training;
        const clock=this.reduced?0:Math.floor(this.now*11);
        const flame=(x:number,y:number,side:number,phase:number,power:number,opacity:number)=>{
          const u=dot, tall=(phase%3)+power;
          // 층이 진 불꽃. 발에 붙은 흰 심지와 옆으로 갈라지는 불씨를 따로 그린다.
          box(x-2*u,y-3*u,4*u,3*u,rim,opacity);
          box(x-u,y-(4+tall)*u,2*u,(4+tall)*u,rim,opacity);
          box(x+(side>0?1:-2)*u,y-(5+tall)*u,u,3*u,rim,opacity);
          box(x+(side>0?2:-3)*u,y-(3+phase%2)*u,u,3*u,core,opacity);
          box(x-u,y-(3+tall*.5)*u,2*u,(3+tall*.5)*u,core,opacity);
          box(x-u,y-2*u,2*u,2*u,shine,opacity);
          box(x,y-u,u,u,'#fff',opacity);
          if(power>0)box(x+side*2*u,y-(7+tall)*u,u,u,shine,opacity);
        };
        // 잔상은 이전 프레임의 실제 발 위치에 다시 투영한다. 본체를 덮는 샘플은 생략한다.
        if(!training&&tier&&trail.length){
          const life=this.reduced?.14:.16+tier*.055;
          const tail=trail.filter(t=>this.now-t.start<life&&this.visible(t.at.x,t.at.z));
          const width=Math.round(size*2/3);
          let prev=foot;
          for(let i=tail.length-1;i>=0;i--){
            const t=tail[i],p=project(t.at),age=(this.now-t.start)/life;
            const gap=Math.hypot(foot.x-p.x,foot.y-p.y);
            if(gap>size*4||Math.hypot(p.x-prev.x,p.y-prev.y)<size*.21)continue;
            prev=p;
            const col=gold?rainbow[Math.floor(age*rainbow.length)]:'#64ecff';
            if(gap>size*.35){
              ctx.imageSmoothingEnabled=false;ctx.globalAlpha=(1-age)*(this.reduced?.25:.42+tier*.075);
              ctx.drawImage(this.ghost(art,col),Math.round(p.x-width/2),Math.round(p.y-size),width,Math.round(size));
            }
            if(!this.reduced){
              const side=i%2?1:-1;
              const sx=p.x+side*.13*size,sy=p.y-dot;
              box(sx-3*dot,sy,6*dot,dot,col,1-age);
              box(sx,sy-3*dot,dot,dot,shine,1-age);
              if(tier>=2)box(p.x-3*dot,p.y-size*.46,6*dot,dot,col,(1-age)*.75);
            }
          }
        }
        if(moving){
          for(const side of [-1,1]){
            const step=side===1?clock:clock+1;
            const x=foot.x+side*size*.164, y=foot.y-dot*(this.reduced?0:step%2);
            flame(x,y,side,step,tier,1);
            if(tier&&!this.reduced){
              const offset=(step%4)*dot;
              box(x+side*3*dot,y-4*dot-offset,2*dot,dot,'#fff5a2',.9);
              box(x+side*4*dot,y-2*dot-offset,dot,dot,gold?'#ef73ed':'#71eeff',.92);
            }
          }
        }
      }
      if(gym?.kind==='benchpress'){
        const c=project(gym,.95+(this.reduced?0:Math.sin(this.now*6.2)*.27));
        box(c.x-size*.55,c.y,size*1.1,2*dot,'#55627a');
        for(const sign of [-1,1]){
          box(c.x+sign*size*.44-2*dot,c.y-4*dot,dot*4,dot*10,'#22304c');
          box(c.x+sign*size*.44-dot,c.y-3*dot,dot*2,dot*8,'#ff8061');
        }
      }
    };
    if(!this.flying&&!this.down)exercise(foot,size,this.gym,this.rush||this.boost,me.moving,this.trail,pixels);
    // 다른 사람의 불꽃과 잔상은 이동·운동 신호로 여기서 그린다. 궤적을 전송하지 않는다.
    if(peerPixels)for(const [id,p] of this.who){
      if(id===this.me||p.seated||this.inFlight(id)||!this.visible(p.x,p.z)||(this.down&&this.resting.has(id)))continue;
      const use=this.remoteGym.get(id),trail=this.peerTrails.get(id);
      if(!use&&!p.boost&&!trail)continue;
      const art=peerPixels(id);
      if(!art)continue;
      const gym=use?.spot??null,at=gym?{x:gym.x,z:gym.z+.12}:p;
      const lift=gym?.kind==='treadmill'?.22:gym?.kind==='benchpress'?.34:0;
      const base=project(at,lift),height=Math.max(16,base.y-project(at,lift,1.5).y);
      exercise(base,height,gym,use?.tier??p.boost??(trail?1:0),p.moving&&!!p.boost,trail??[],art);
    }
    if(this.now-this.downSince<2)for(const id of this.resting){
      const p=this.who.get(id);if(!p||!this.visible(p.x,p.z))continue;
      const head=project(p,.9);
      for(let i=0;i<3;i++){
        const angle=(this.reduced?0:this.now*4)+i*2.094,x=head.x+Math.cos(angle)*size*.34,y=head.y+Math.sin(angle)*size*.1;
        box(x-dot,y-2*dot,2*dot,5*dot,'#ffc548');box(x-2*dot,y,5*dot,dot,'#fff3a6');
      }
    }
    ctx.globalAlpha=1;
  }
  capture(canvas:HTMLCanvasElement){
    const shot=document.createElement('canvas');shot.width=canvas.width;shot.height=canvas.height;
    const ctx=shot.getContext('2d')!;ctx.drawImage(canvas,0,0);ctx.drawImage(this.fx,0,0);
    return shot;
  }
}
const clamp01=(x:number)=>Math.min(1,Math.max(0,x));
