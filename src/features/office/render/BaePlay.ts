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
import { officePropRect } from '../domain/officeFurniture.ts';
import type { OfficeGas } from '../domain/officeGas.ts';
import type { OfficeAim } from '../domain/officeRooms.ts';
import { STREET_Y, TERRACE_RAIL } from './TerraceStreet.ts';
import type { OfficeLiveDeed } from '../../../shared/officeDeed.ts';
import { officeBoost } from '../domain/officeRemote.ts';
type Action = Extract<OfficeLiveDeed, { k:'e' }>;

type Point = {x:number;z:number};
type Flight = {target:string;start:number;from:Point;ix:number;iz:number;rail:number};
const IMPACT=1.06, BOUNCE=.38, SETTLE=.21, RECOVER=IMPACT+2, RETURN=RECOVER+.9;
const JUMP=.58;
const parabola=(t:number)=>4*t*(1-t);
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
const GYM_SETTLE=.32, GYM_REPEAT=3, GYM_TIMEOUT=10;
export type BaeHUD={activity:string;progress:number;elapsed:number;run:BaeMeter;power:BaeMeter;down:boolean;away:boolean;alarm:boolean;hint:string;outgoing:boolean;};
const meter=(time:number,duration:number):BaeMeter=>({seconds:Math.ceil(time*10)/10,tier:gymTier(time),duration:time>0?Math.ceil(duration*10)/10:0});
const names:Record<string,string>={treadmill:'러닝머신',benchpress:'벤치프레스',siren:'공습경보!!',meetingtable:'회의실'};
const seconds=()=>performance.now()/1000;
const smooth=(p:number)=>{const s=Math.max(0,Math.min(1,p));return s*s*(3-2*s)};
const direction:OfficeFacing[]=['U','L','D','R'];
const range=(p:Point,s:Spot)=>Math.hypot(Math.max(0,Math.abs(p.x-s.x)-s.hw),Math.max(0,Math.abs(p.z-s.z)-s.hd));
export const gymTier=(time:number)=>Math.max(0,Math.min(4,Math.ceil(time/6)));
export const baeStart:BaeHUD={activity:'',progress:0,elapsed:0,run:meter(0,0),power:meter(0,0),down:false,away:false,alarm:false,hint:'',outgoing:false};

export class BaePlay {
  private host:HTMLElement;
  private fx:HTMLCanvasElement;
  private me:string;
  private lastTime=0;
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
  private smokeFlow = new OfficeSmokeFlow();
  private smokeSheet?: HTMLCanvasElement;
  private trail:Trail=[];
  private peerTrails=new Map<string,Trail>();
  private spots:Spot[]=[];
  private props:readonly OfficeProp[]|null=null;
  private pending:Spot|null=null;
  private lastHUD='';
  private flights=new Map<string,Flight>();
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
  private send:(deed:Action)=>void;
  private wake:()=>void;
  private message:(s:string)=>void;
  private visible:(x:number,z:number)=>boolean;
  constructor(host:HTMLElement,me:string,wake:()=>void,message:(s:string)=>void,send:(deed:Action)=>void, visible:(x:number,z:number)=>boolean){
    this.visible=visible;
    this.send=send;
    this.host=host;this.me=me;this.wake=wake;this.message=message;
    this.fx=document.createElement('canvas');this.fx.className='bae-fx';this.fx.setAttribute('aria-hidden','true');
    host.append(this.fx);
  }
  dispose(){this.disconnect();this.fx.remove()}
  disconnect(){
    this.stop();
    this.remoteGym.clear();this.peerTrails.clear();
    this.gymReleases.clear();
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
    this.me=id; this.run=0; this.power=0; this.flights.clear();this.jumping.clear();
  }
  /** 확정된 개인 운동 시간만 모은다. 열어 둔 동안은 30초 단위로, 내려올 때는 나머지를 알린다. */
  private flushExercise(){
    if(!this.gym || this.elapsed<=this.recorded)return;
    const seconds=Math.round((this.elapsed-this.recorded)*1000)/1000;
    this.recorded=this.elapsed;
    recordActivity(this.me,this.gym.kind==='treadmill'?'runSec':'liftSec',seconds);
  }
  pauseExercise(){
    this.flushExercise();
    // 가려진 동안 흐른 시간을 다시 열린 첫 프레임의 운동 시간으로 더하지 않는다.
    this.lastTime=0;
  }
  stop(){
    this.flushExercise();
    this.recorded=0;
    const request=this.request;
    this.request=null;
    this.pending=null;this.gym=null;this.charge=0;this.elapsed=0;
    request?.release?.();
    if(request&&request.settle!==Infinity)this.send({v:1,k:'e',a:'gym',p:null,t:request.t});
  }
  get boost(){return gymTier(this.run)}
  get speed(){return officeBoost(this.boost)}
  get strength(){return gymTier(this.power)}
  get held(){return this.occupied||this.down||this.flying}
  avoidsChair(id:string){return this.airborne(id)||(id===this.me?this.held:this.remoteGym.has(id))}
  inFlight(id:string){return this.flights.has(id)}
  get flying(){return this.inFlight(this.me)}
  private get myFlightAge(){
    const own=this.flights.get(this.me);
    return own?this.now-own.start:-1;
  }
  get away(){return this.myFlightAge>=RECOVER}
  get landing(){const age=this.myFlightAge;return age>=IMPACT&&age<RECOVER}
  // 카메라는 내 장면을 우선하고, 내가 바닥에 있으면 가장 최근에 던져진 사람을 따른다.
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
  // 카메라 옵션을 저장하거나 돌림 상태를 바꾸지 않고 장외 장면에서만 보도를 따라간다.
  track(){
    const f=this.focusedFlight;
    if(!f || this.reduced)return null;
    const age=Math.max(0,this.now-f.start), end=RETURN;
    const follow=smooth((age-.24)/.96)*(this.flying?1:smooth((end-age)/.56));
    return {...fallAt(f,age,false),follow};
  }
  get down(){return this.resting.has(this.me)&&this.now-this.downSince<2}
  get alarm(){return this.alarmEnd>seconds()}
  get occupied(){return this.request!==null}
  get travel(){return !!this.pending}
  get active(){
    return this.fading || this.occupied||this.remoteGym.size>0||!!this.pending||this.run>0||this.power>0||this.alarm||this.now-this.downSince<2||
      this.smokeFlow.active||this.trail.length>0||this.peerTrails.size>0||this.flights.size>0||this.jumping.size>0;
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
  nearest(p:Point){
    return this.spots.filter(s=>s.kind!=='meetingtable'&&range(p,s)<=1.08&&this.visible(s.x,s.z)).sort((a,b)=>range(p,a)-range(p,b))[0];
  }
  hit(point:Pick<OfficeAim,'x'|'z'|'ray'>,edit:boolean){
    const {ray}=point;
    return this.spots.find(s=>{
      if((edit&&s.kind!=='siren')||s.kind==='meetingtable'||!this.visible(s.x,s.z))return false;
      if(!ray||Math.abs(ray.dy)<.001)return range(point,s)<.04;
      const top=s.kind==='siren'?1.57:s.kind==='benchpress'?1.05:.82;
      for(let y=top;y>=0;y-=.08){
        const t=(y-ray.oy)/ray.dy;
        if(t>0&&range({x:ray.ox+ray.dx*t,z:ray.oz+ray.dz*t},s)<.001)return true;
      }
      return false;
    });
  }
  prompt(w:Point){
    if(this.gym)return 'F 운동 끝내기 · 이동 키로 내려오기';
    if(this.request)return '운동 기구 확인 중 · F 취소';
    if(this.held)return '';
    const s=this.nearest(w);
    if(s&&this.taken(s)) return names[s.kind]+' 사용 중';
    return s?'F '+names[s.kind]+(s.kind==='siren'?' 울리기':' 시작'):'';
  }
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
    this.nextReport=req.settle+GYM_REPEAT+.5;
    this.greet();this.wake();
  }
  private busy(s:Spot){this.message(names[s.kind]+' 사용 중 · 동료가 내려온 뒤에 이용하세요.');this.wake()}
  private taken(s:Spot){
    for(const use of this.remoteGym.values())if(use.spot===s)return true;
    return false;
  }
  greet(){
    const r=this.request;
    if(r&&r.settle!==Infinity)this.send({v:1,k:'e',a:'gym',p:r.spot.id,t:r.t,...(r.spot.kind==='treadmill'&&this.boost?{b:this.boost}:{})});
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
    if(deed.a==='alarm')this.ring(false);
    if(deed.a==='back'&&this.flights.delete(id))this.wake();
    if(deed.a==='gym'){
      this.hearGym(id,deed.p,deed.t??0,deed.b??0);
      this.wake();
    }
  }
  ring(send=true){
    this.alarmEnd=seconds()+3;this.wake();
    if(send){
      recordActivity(this.me,'alarm');
      this.send({v:1,k:'e',a:'alarm'});
    }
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
  returnToRoom(){
    if(!this.flights.delete(this.me))return;
    this.send({v:1,k:'e',a:'back'});this.wake();
  }
  frame(w:OfficeWalker,people:OfficePlayPerson[],reduced:boolean,editing:boolean){
    this.now=seconds();this.reduced=reduced;
    const before=this.active;
    const gap=this.lastTime?this.now-this.lastTime:0;
    const dt=Math.min(.25,gap);
    this.lastTime=this.now;
    this.who.clear();for(const p of people)this.who.set(p.u,p);
    const site=this.request?.spot;
    // 절전 등으로 오래 멈췄다면 이미 다른 사람이 쓸 수 있으므로 지난 요청을 되살리지 않는다.
    if(editing || (site && (gap>GYM_TIMEOUT||!this.visible(site.x,site.z)||this.who.get(this.me)?.seated||range(w,site)>1.8)))this.stop();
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
    let charged=false;
    if(request&&!this.gym&&this.now>=request.settle){
      this.gym=request.spot;this.greet();
    }else if(this.gym){
      this.elapsed+=dt;
      if(this.elapsed-this.recorded>=30)this.flushExercise();
      this.charge+=dt;
      if(this.charge>=3){
        this.charge-=3;charged=true;
        if(this.gym.kind==='treadmill'){this.run+=6;this.runDuration=this.run}
        else{this.power+=6;this.powerDuration=this.power}
      }
    }
    if(this.gym&&(charged||this.now>=this.nextReport)){
      this.nextReport=this.now+GYM_REPEAT+.5;
      if(people.some(p=>p.u!==this.me&&!p.dummy))this.greet();
    }
    // 운동하는 동안 두 효과를 모두 보존한다. 기구까지 걷는 시간은 평소대로 흐른다.
    if(!this.gym){
      this.run=Math.max(0,this.run-dt);
      this.power=Math.max(0,this.power-dt);
    }
    for(const [id,f] of this.flights){
      if(id!==this.me&&(!this.who.has(id)||this.now-f.start>RETURN))this.flights.delete(id);
    }
    for(const [id,start] of this.jumping)if(this.now-start>=JUMP||editing||!this.who.has(id)||this.who.get(id)?.seated)this.jumping.delete(id);
    this.trail=this.trail.filter(t=>this.now-t.start<.34);
    if(this.run>0&&w.moving&&this.now-(this.trail.at(-1)?.start??0)>.037)this.trail.push({at:{x:w.x,z:w.z},start:this.now});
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
      down:this.down||this.landing,alarm:this.alarm,away:this.away, hint:this.pending?names[this.pending.kind]:'',outgoing:!!focus&&!this.flying&&this.now-focus.start<RECOVER};
    const key=JSON.stringify(snap);
    if(this.lastHUD!==key){this.lastHUD=key;this.host.dispatchEvent(new CustomEvent('bae:hud',{detail:snap,bubbles:true}))}
    this.fading=false;
    this.fading=before&&!this.active&&!this.watching;
    this.watching=this.fading;
    return before||this.active;
  }
  pose(id:string,base:OfficePose|null,current?:OfficeWalker):(OfficePose & {streetFall?:boolean})|null{
    const p=this.who.get(id);
    if(!p)return base;
    const flight=this.flights.get(id);
    if(flight){
      // 원래 캐릭터를 그대로 난간 밖으로 보낸다. 누운 그림의 중심과 발밑의 차를 보정한다.
      const f=fallAt(flight,Math.max(0,this.now-flight.start),this.reduced);
      return {x:f.x,z:f.z,dir:'D',moving:false,walkT:0,lift:f.y-.53*smooth((f.age-.84)/.22),roll:f.roll,streetFall:f.z>=f.rail};
    }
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
  draw(camera:PerspectiveCamera,canvas:HTMLCanvasElement,me:OfficeWalker,outside:boolean,pixels:OfficePixels,peerPixels?:(id:string)=>OfficePixels|undefined,spins?:readonly (Point & {angle:number;lift:number;speed:number})[]){
    const fx=this.fx;
    if(fx.width!==canvas.width||fx.height!==canvas.height){fx.width=canvas.width;fx.height=canvas.height}
    const ctx=fx.getContext('2d')!;ctx.clearRect(0,0,fx.width,fx.height);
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
    if(!this.flying&&!this.down)exercise(foot,size,this.gym,this.boost,me.moving,this.trail,pixels);
    // 다른 사람의 불꽃과 잔상은 이동·운동 신호로 여기서 그린다. 궤적을 전송하지 않는다.
    if(peerPixels)for(const [id,p] of this.who){
      if(id===this.me||p.seated||this.flights.has(id)||!this.visible(p.x,p.z)||(this.down&&this.resting.has(id)))continue;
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
