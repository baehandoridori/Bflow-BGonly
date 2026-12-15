import type { OfficePixels } from '../domain/officePixels.ts';
import { Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import type { OfficeProp,OfficeFacing } from '../../../shared/officeLayout.ts';
import type { OfficePlayPerson,OfficePose } from '../domain/officePlayTypes.ts';
import type { OfficeWalker } from '../domain/officeMove.ts';
import { officePropRect } from '../domain/officeFurniture.ts';
import type { OfficeGas } from '../domain/officeGas.ts';
import type { OfficeAim } from '../domain/officeRooms.ts';
import { STREET_Y } from './TerraceStreet.ts';
import type { OfficeLiveDeed } from '../../../shared/officeDeed.ts';
import { officeBoost } from '../domain/officeRemote.ts';
type Action = Extract<OfficeLiveDeed, { k:'e' }>;

type Point = {x:number;z:number};
type Flight = {target:string;start:number;from:Point;ix:number;iz:number};
const IMPACT=1.06, BOUNCE=.38, SETTLE=.21, RECOVER=IMPACT+2, RETURN=RECOVER+.9;
const JUMP=.58;
const parabola=(t:number)=>4*t*(1-t);
// 운동량을 유지한 첫 낙하와 훨씬 짧은 두 번의 튀어오름. 지면 높이는 거리와 공유한다.
function fallAt(f:Flight,age:number,reduced:boolean){
  const t=clamp01(age/IMPACT), a=clamp01((age-IMPACT)/BOUNCE), b=clamp01((age-IMPACT-BOUNCE)/SETTLE);
  const slide=1.9*t+.22*a+.08*b;
  const x=f.from.x+f.ix*slide;
  const z=f.from.z+(14.88+f.iz*.27-f.from.z)*t+.12*a+.04*b;
  const y=1.25*(1-t)+STREET_Y*t+(reduced?1.55:3.08)*parabola(t)+(reduced?0:.56*parabola(a)+.15*parabola(b));
  const roll=(f.ix>=0?-1:1)*Math.PI*(reduced?.5*smooth((t-.7)/.3):2*t+.5*smooth(t)+.22*parabola(a)-.06*parabola(b));
  return {x,y,z,roll,age,target:f.target,impact:age-IMPACT,scale:1-.17*smooth((t-.45)/.55)};
}
type Gym='treadmill'|'benchpress';
type Meter={seconds:number;tier:number};
type Spot={kind:string;id:string;rot:number;x:number;z:number;hw:number;hd:number};
export type BaeHUD={activity:string;progress:number;run:Meter;power:Meter;down:boolean;away:boolean;alarm:boolean;hint:string;outgoing:boolean;};
export const baeStart:BaeHUD={activity:'',progress:0,run:{seconds:0,tier:0},power:{seconds:0,tier:0},down:false,away:false,alarm:false,hint:'',outgoing:false};
const names:Record<string,string>={treadmill:'러닝머신',benchpress:'벤치프레스',siren:'공습경보!!',meetingtable:'회의실'};
const seconds=()=>performance.now()/1000;
const smooth=(p:number)=>{const s=Math.max(0,Math.min(1,p));return s*s*(3-2*s)};
const direction:OfficeFacing[]=['U','L','D','R'];
const range=(p:Point,s:Spot)=>Math.hypot(Math.max(0,Math.abs(p.x-s.x)-s.hw),Math.max(0,Math.abs(p.z-s.z)-s.hd));
export const gymTier=(time:number)=>Math.max(0,Math.min(4,Math.ceil(time/6)));

export class BaePlay {
  private host:HTMLElement;
  private fx:HTMLCanvasElement;
  private me:string;
  private lastTime=0;
  private run=0;
  private power=0;
  private gym:Spot|null=null;
  private charge=0;
  private alarmEnd=0;
  private downSince=-10;
  private resetAir=true;
  private who=new Map<string,OfficePlayPerson>();
  private resting=new Set<string>();
  private puffing:{at:Point;dir:OfficeFacing;start:number}[]=[];
  private trail:{at:Point;start:number}[]=[];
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
  private remoteGym=new Map<string,Spot>();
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
  dispose(){this.fx.remove()}
  setProps(props:readonly OfficeProp[]){
    if(this.props===props)return;
    this.props=props;
    this.spots=props.flatMap(p=>{
      const r=officePropRect(p);
      if(!r || !(p.kind in names))return [];
      return [{kind:p.kind,id:p.id,rot:p.rot,x:(r.x0+r.x1)/2,z:(r.z0+r.z1)/2,hw:(r.x1-r.x0)/2,hd:(r.z1-r.z0)/2}];
    });
    this.stop();
  }
  setMe(id:string){
    if(this.me===id)return;
    this.me=id; this.run=0; this.power=0; this.gym=null; this.flights.clear(); this.pending=null;
    this.jumping.clear(); this.remoteGym.clear();
  }
  stop(){
    if(this.gym)this.send({v:1,k:'e',a:'gym',p:null});
    this.pending=null;this.gym=null;this.charge=0
  }
  get boost(){return gymTier(this.run)}
  get speed(){return officeBoost(this.boost)}
  get strength(){return gymTier(this.power)}
  get held(){return this.gym!==null||this.down||this.flying}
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
  get occupied(){return !!this.gym}
  get travel(){return !!this.pending}
  get active(){
    return this.fading || !!this.gym||this.remoteGym.size>0||!!this.pending||this.run>0||this.power>0||this.alarm||this.now-this.downSince<2||
      this.puffing.length>0||this.trail.length>0||this.flights.size>0||this.jumping.size>0;
  }
  front(s:Spot){
    const r=s.rot;return {x:s.x+(r===1?1:r===3?-1:0)*(s.hw+.5),z:s.z+(r===0?1:r===2?-1:0)*(s.hd+.5)};
  }
  visit(spot:Spot,walk:(x:number,z:number)=>boolean){
    if(!this.visible(spot.x,spot.z))return;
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
    if(this.held)return '';
    const s=this.nearest(w);
    return s?'F '+names[s.kind]+(s.kind==='siren'?' 울리기':' 시작'):'';
  }
  interact(w:OfficeWalker){
    if(this.gym){this.stop();this.wake();return true}
    const s=this.nearest(w);
    if(!s||this.held)return false;
    this.enter(w,s);
    return true;
  }
  private enter(w:OfficeWalker,s:Spot){
    if(s.kind==='siren'){this.ring();return}
    if(s.kind==='meetingtable')return;
    w.goal=null;w.path=[];w.moving=false;
    this.gym=s;this.charge=0;this.pending=null;this.lastTime=seconds();this.wake();
    this.greet();
  }
  greet(){if(this.gym)this.send({v:1,k:'e',a:'gym',p:this.gym.id})}
  hear(id:string,deed:Action){
    if(id===this.me)return;
    if(deed.a==='jump')this.jump(id);
    if(deed.a==='alarm')this.ring(false);
    if(deed.a==='back'&&this.flights.delete(id))this.wake();
    if(deed.a==='gym'){
      const spot=this.spots.find(s=>s.id===deed.p&&(s.kind==='treadmill'||s.kind==='benchpress'));
      if(spot)this.remoteGym.set(id,spot); else this.remoteGym.delete(id);
      this.wake();
    }
  }
  ring(send=true){this.alarmEnd=seconds()+3;this.wake();if(send)this.send({v:1,k:'e',a:'alarm'})}
  quiet(){this.alarmEnd=0;this.wake()}
  puff(p:Point & {dir:OfficeFacing}){
    this.puffing.push({at:{x:p.x,z:p.z},dir:p.dir,start:seconds()});this.wake();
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
  launch(target:string,x:number,z:number,ix:number,iz:number,power:number){
    // 장외 판정에는 던진 순간의 값만 쓴다. 다른 사람의 복귀 시점은 화면마다 다를 수 있다.
    if(!power||iz<.22||z<11||z>14)return false;
    this.startFlight(target,{x,z},ix,iz);
    return true;
  }
  startFlight(target:string,from:Point,ix:number,iz:number){
    if(target===this.me)this.stop();
    this.jumping.delete(target);
    this.flights.set(target,{target,start:seconds(),from:{x:from.x,z:from.z},ix,iz});this.wake();
  }
  returnToRoom(){
    if(!this.flights.delete(this.me))return;
    this.send({v:1,k:'e',a:'back'});this.wake();
  }
  frame(w:OfficeWalker,people:OfficePlayPerson[],reduced:boolean,editing:boolean){
    this.now=seconds();this.reduced=reduced;
    const before=this.active;
    const dt=this.lastTime?Math.min(.25,this.now-this.lastTime):0;
    this.lastTime=this.now;
    this.who.clear();for(const p of people)this.who.set(p.u,p);
    if(editing || (this.gym && !this.visible(this.gym.x,this.gym.z)))this.stop();
    if(this.pending&&!w.moving&&!w.goal&&!w.path.length){
      const s=this.pending;this.pending=null;
      if(this.visible(s.x,s.z)&&range(w,s)<1.12)this.enter(w,s);
    }
    if(this.gym){
      this.charge+=dt;
      if(this.charge>=3){
        this.charge-=3;
        if(this.gym.kind==='treadmill')this.run+=6;else this.power+=6;
      }
    }
    if(this.gym?.kind!=='treadmill')this.run=Math.max(0,this.run-dt);
    if(this.gym?.kind!=='benchpress')this.power=Math.max(0,this.power-dt);
    for(const [id,f] of this.flights){
      if(id!==this.me&&(!this.who.has(id)||this.now-f.start>RETURN))this.flights.delete(id);
    }
    for(const [id,spot] of this.remoteGym){
      const p=this.who.get(id);
      if(!p||p.seated||!this.spots.includes(spot)||range(p,spot)>1.8)this.remoteGym.delete(id);
    }
    for(const [id,start] of this.jumping)if(this.now-start>=JUMP||editing||!this.who.has(id)||this.who.get(id)?.seated)this.jumping.delete(id);
    this.trail=this.trail.filter(t=>this.now-t.start<.34);
    if(this.run>0&&w.moving&&this.now-(this.trail.at(-1)?.start??0)>.037)this.trail.push({at:{x:w.x,z:w.z},start:this.now});
    this.puffing=this.puffing.filter(t=>this.now-t.start<2.45);
    const focus=this.focusedFlight;
    const snap:BaeHUD={activity:this.gym?names[this.gym.kind]:'',progress:Math.floor(this.charge*10)/10,
      run:{seconds:Math.ceil(this.run*10)/10,tier:gymTier(this.run)},power:{seconds:Math.ceil(this.power*10)/10,tier:gymTier(this.power)},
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
      return {x:f.x,z:f.z,dir:'D',moving:false,walkT:0,lift:f.y-.53*smooth((f.age-.84)/.22),roll:f.roll,streetFall:f.z>=14};
    }
    if(this.resting.has(id)&&this.now-this.downSince<2){
      const t=this.now-this.downSince,k=this.reduced?1:smooth(t/.25)*smooth((2-t)/.24);
      return {...p,moving:false,lift:-.25*k,roll:Math.PI*.5*k};
    }
    const s=id===this.me?this.gym:this.remoteGym.get(id);
    if(s&&!base){
      const run=s.kind==='treadmill',u=this.reduced?0:Math.sin(this.now*6.2);
      return {...p,x:s.x,z:s.z+.12,dir:run?direction[s.rot]:'D',moving:run,walkT:this.now*1.7,
        lift:run?.18+Math.abs(u)*.05:.34+u*.095,roll:run?0:Math.PI/2-.08*u};
    }
    const jump=this.jumping.get(id);
    if(jump!==undefined&&!base)return {...(current??p),lift:(this.reduced?.3:.94)*parabola(clamp01((this.now-jump)/JUMP)),roll:0};
    return base;
  }
  draw(camera:PerspectiveCamera,canvas:HTMLCanvasElement,me:OfficeWalker,outside:boolean,pixels:OfficePixels){
    const fx=this.fx;
    if(fx.width!==canvas.width||fx.height!==canvas.height){fx.width=canvas.width;fx.height=canvas.height}
    const ctx=fx.getContext('2d')!;ctx.clearRect(0,0,fx.width,fx.height);
    const project=(p:Point,h=0)=>{
      const v=new Vector3(p.x,h,p.z).project(camera);
      return {x:(v.x+1)*fx.width/2,y:(1-v.y)*fx.height/2};
    };
    const foot=project(me),high=project(me,1.45);
    const size=Math.max(16,Math.hypot(high.x-foot.x,high.y-foot.y));
    const dot=Math.max(1,Math.round(size/29));
    const box=(x:number,y:number,w:number,h:number,color:string,alpha=1)=>{
      ctx.globalAlpha=clamp01(alpha);ctx.fillStyle=color;
      ctx.fillRect(Math.round(x/dot)*dot,Math.round(y/dot)*dot,Math.max(1,Math.round(w/dot))*dot,Math.max(1,Math.round(h/dot))*dot);
    };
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
    for(const puff of this.puffing){
      if(!this.visible(puff.at.x,puff.at.z))continue;
      const t=(this.now-puff.start)/2.45;
      const origin=project(puff.at,1.04);
      for(let i=0;i<9;i++){
        const k=t-i*.041;if(k<0)continue;
        const sign=puff.dir==='L'?-1:1;
        const x=origin.x+sign*size*(.11+k*.37+Math.sin(k*8+i*.36)*.12);
        const y=origin.y-size*(k*1.16+i*.008),r=dot*(1.7+k*4.6);
        const a=(1-k)*.77;
        box(x-r*.6,y-r,1.5*r,2.2*r,'#50546a',a*.52);box(x-r,y-r*.54,r*2,r*1.3,'#b4becc',a);
        box(x-r*.56,y-r,1.3*r,1.35*r,'#f3f5f6',a);
      }
    }
    const tier=gymTier(this.run),rainbow=['#ff616f','#ffaa35','#ffea6c','#7cf9a3','#65d4ff','#9a87ff','#ff91ea'];
    if(tier>=2&&!this.reduced){
      for(const [i,t] of this.trail.entries()){
        if(!this.visible(t.at.x,t.at.z))continue;
        const p=project(t.at),age=(this.now-t.start)/.34,a=1-age;
        const col=tier===4?rainbow[Math.floor(age*7)%7]:'#75cfff';
        if(tier>=3&&age>.18){
          const h=Math.round(size*1.19),w=Math.round(h*pixels.w/pixels.h);
          ctx.imageSmoothingEnabled=false;ctx.globalAlpha=a*.68;
          ctx.drawImage(this.ghost(pixels,col),Math.round(p.x-w/2),Math.round(p.y-h),w,h);
        }
        const flame=(3+Math.sin(i*5+this.now*18)*2)*dot;
        box(p.x-3*dot,p.y-flame,6*dot,flame,'#ff612b',a);box(p.x-dot,p.y-flame*.6,3*dot,flame*.6,'#ffe867',a);
      }
    }
    if(this.gym?.kind==='benchpress'){
      const c=project(this.gym,.95+(this.reduced?0:Math.sin(this.now*6.2)*.27));
      box(c.x-size*.55,c.y,size*1.1,2*dot,'#55627a');
      for(const sign of [-1,1]){
        box(c.x+sign*size*.44-2*dot,c.y-4*dot,dot*4,dot*10,'#22304c');
        box(c.x+sign*size*.44-dot,c.y-3*dot,dot*2,dot*8,'#ff8061');
      }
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
