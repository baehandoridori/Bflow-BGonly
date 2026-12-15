/** 로컬 캐릭터의 동작 재생기. 걸음용 텍스처는 두고 현재 방향의 서 있는 한 장만 교체한다. */
import { officeAnimation, OFFICE_ANIMATION_FPS } from '../domain/officeAnimation.ts';
import type { OfficePerson } from './OfficeScene.ts';
import { eyeStore, eyesPixels } from '../domain/eyeStore.ts';
import { deriveOfficeWalkFrame, officeArtShown } from '../domain/officeSprite.ts';
import type { OfficeArt, OfficeFrameKey } from '../domain/officeSprite.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import { writeOfficePixelTexture } from './officeTexture.ts';

export class BaeMotion {
  private slot=0;
  private start=0;
  private written:{key:OfficeFrameKey;pixels:OfficePixels}|null=null;
  private timer:number|undefined;
  private base:OfficeArt|null=null;
  private source:OfficeArt|null=null;
  private wake:()=>void;
  private unsubscribe:()=>void;
  private unwatchEye:()=>void;
  private walking=new Map<OfficeFrameKey,OfficePixels>();
  private cursor:{x:number;y:number}|null=null;
  private readonly point=(e:PointerEvent)=>{
    if(!eyeStore.getState().enabled||e.pointerType==='touch')return;
    this.cursor={x:e.clientX,y:e.clientY};this.wake();
  }
  private readonly center=()=>{
    if(this.cursor){this.cursor=null;this.wake()}
  }
  get tracksEyes(){return eyeStore.getState().enabled&&!!this.cursor}
  private normal(key:OfficeFrameKey){
    const dir=key[0] as OfficeFacing;
    if(key[1]==='0')return this.base![dir];
    let pose=this.walking.get(key);
    if(!pose){
      pose=deriveOfficeWalkFrame(this.base![dir],dir,key[1]==='1'?1:2);
      this.walking.set(key,pose);
    }
    return pose;
  }
  constructor(wake:()=>void){
    this.wake=wake;
    this.unwatchEye=eyeStore.subscribe(()=>{if(!eyeStore.getState().enabled)this.cursor=null;this.wake()});
    window.addEventListener('pointermove',this.point,{passive:true,capture:true});
    document.documentElement.addEventListener('pointerleave',this.center);
    window.addEventListener('blur',this.center);
    this.unsubscribe=officeAnimation.subscribe(()=>{this.slot=0;this.start=0;this.wake()});
  }
  dispose(){
    this.unsubscribe();this.unwatchEye();window.clearTimeout(this.timer);
    window.removeEventListener('pointermove',this.point,true);
    document.documentElement.removeEventListener('pointerleave',this.center);
    window.removeEventListener('blur',this.center);
  }
  trigger(index:number){
    if(!officeAnimation.getState().slots[index]?.enabled)return false;
    this.slot=index;this.start=performance.now();this.wake();
    window.dispatchEvent(new CustomEvent('bae:motion',{detail:index}));return true;
  }
  step(me:OfficePerson,avatar:OfficeArt,available:boolean,head:{x:number;y:number}|null){
    if(this.source!==avatar){this.source=avatar;this.base=officeArtShown(avatar);this.walking.clear();this.written=null}
    const base=this.base!;
    const slots=officeAnimation.getState().slots;
    const now=performance.now();
    if(!available||me.frame[1]!=='0'){this.slot=0;this.start=0}
    else if(!this.start)this.start=now;
    const elapsed=()=>Math.floor((now-this.start)*OFFICE_ANIMATION_FPS/1000);
    if(this.slot&&elapsed()>=slots[this.slot].length){this.slot=0;this.start=now}
    const slot=slots[this.slot];
    const dir=me.frame[0] as OfficeFacing;
    const key=me.frame as OfficeFrameKey;
    const active=!!this.start&&slot.enabled;
    let changed=false;
    if(this.written&&this.written.key!==key){
      const before=this.written.key;
      writeOfficePixelTexture(me.textures[before],this.normal(before));
      this.written=null;changed=true;
    }
    const frame=active?elapsed():0;
    const normal=this.normal(key);
    const pixels=active?officeAnimation.pixels(this.slot,dir,frame%slot.length,base):normal;
    let drawn=pixels;
    if(eyeStore.getState().enabled){
      const dx=head&&this.cursor?this.cursor.x-head.x:0,dy=head&&this.cursor?this.cursor.y-head.y:0;
      const length=Math.max(70,Math.hypot(dx,dy));
      drawn=eyesPixels(pixels,dir,dx/length,dy/length);
    }
    if((this.written?.pixels??normal)!==drawn){
      writeOfficePixelTexture(me.textures[key],drawn);
      this.written=drawn===normal?null:{key,pixels:drawn};changed=true;
    }
    if(!active){window.clearTimeout(this.timer);this.timer=undefined;return changed}
    // 멈춘 사무실에서는 초당 12번만 확인하고 홀드 프레임은 다시 그리지 않는다.
    if(this.timer===undefined)this.timer=window.setTimeout(()=>{
      this.timer=undefined;this.wake();
    },Math.ceil((frame+1)*1000/OFFICE_ANIMATION_FPS-(now-this.start)));
    return changed;
  }
}
