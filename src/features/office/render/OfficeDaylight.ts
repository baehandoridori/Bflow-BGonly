/** 창가 조명. 방의 원래 좌표 위에 햇빛을 한 장 그린다. 반사광은 가구, 사람, 옆방 위에 칠하지 않는다. */
import { Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import type { Scene, DataTexture } from 'three';
import type { OfficeLayout, OfficeWallItem, OfficeWallSide } from '../../../shared/officeLayout.ts';
import { officeRoomAt } from '../domain/officeGrid.ts';
import type { OfficeGrid } from '../domain/officeGrid.ts';
import { officeWallItemRun } from '../domain/officeRooms.ts';
import { officeVentPixels } from '../domain/officeRoomArt.ts';
import { createOfficePixels, officeHexToRgb } from '../domain/officePixels.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import { officePixelTexture, writeOfficePixelTexture } from './officeTexture.ts';
import { officeColor } from './officeColor.ts';
import type { TerraceTone } from './terraceSky.js';
import { terraceLight } from './terraceWeather.ts';
import type { TerraceSelection } from './terraceWeather.ts';

type Layout = {wallItems:readonly OfficeWallItem[];wallSkins?: OfficeLayout['wallSkins']};
type Source = {side:OfficeWallSide; line:number; from:number; to:number; room:number;
  panes:number; sill:number; glass:number; blind:number; id?:string; wood?:boolean};
type RGB = readonly [number,number,number];
const dots = 16;
const clamp = (n:number) => Math.min(1,Math.max(0,n));
const blend = (a:RGB,b:RGB,t:number):RGB => [
  Math.round(a[0]+(b[0]-a[0])*t),Math.round(a[1]+(b[1]-a[1])*t),Math.round(a[2]+(b[2]-a[2])*t),
];

export function lightSources(grid:OfficeGrid, layout:Layout): Source[] {
  const out: Source[]=[];
  for (const it of layout.wallItems) {
    if (it.kind!=='window' && it.kind!=='terrace') continue;
    const run=officeWallItemRun(grid,it);
    if (!run || grid.rooms[run.room].kind==='terrace') continue;
    out.push({room:run.room,side:it.side,line:it.line,from:it.from,to:it.to,id:it.id,
      panes:it.form?Math.max(2,Math.round(it.to-it.from)):2, sill:it.y0,
      blind:it.blind??0,glass:1,wood:it.leaf==='wood'});
  }
  // 테라스와 맞닿은 벽만. 실내 회의실 칸막이는 햇빛이 들어오는 외벽이 아니다.
  for (const skin of layout.wallSkins??[]) {
    if (skin.kind==='rail') continue;
    const h=skin.dir==='h', line=skin.line;
    for (let a=skin.from;a<skin.to;a++) {
      const first=officeRoomAt(grid,h?a:line-1,h?line-1:a);
      const second=officeRoomAt(grid,h?a:line,h?line:a);
      if(first<0||second<0) continue;
      const left=grid.rooms[first].kind==='terrace', right=grid.rooms[second].kind==='terrace';
      if (left===right) continue;
      const side=h?(left?'N':'S'):(left?'W':'E');
      const door=layout.wallItems.find(it=>it.kind==='door' && (it.side==='N'||it.side==='S')===h &&
        it.line===line && it.from<=a && it.to>=a+1);
      if (door && door.leaf!=='glass' && door.leaf!=='frost') continue;
      const clear=door?door.leaf==='glass':skin.kind==='glass';
      out.push({room:left?second:first,side,line,from:a,to:a+1,panes:1,sill:0,
        blind:skin.blind??0,glass:(clear?.67:.43)*(1-((skin.dim??1)-1)*.16)});
    }
  }
  return out;
}

/** 해의 높이와 입사 방향은 테라스와 같은 월별 일출·일몰 구간을 쓴다. */
export function paintBeams(px:OfficePixels,grid:OfficeGrid,sources:readonly Source[],opened:Set<string>,light:TerraceTone,override:number) {
  const {m,rise,set,n,over,wet,snow,dusk}=light;
  const hour=clamp((m-rise)/(set-rise)), morning=hour<.5;
  const low=1-Math.sin(Math.PI*hour);
  const sunset=morning?[255,216,136] as const:[255,169,80] as const;
  const sun=blend([255,243,182],sunset,clamp(dusk*1.23));
  const day=blend(sun,snow?[221,247,255]:wet?[123,181,233]:[196,215,240],over);
  const color=blend(day,[113,161,244],n);
  const length=(1.65+low*2.75)*(1-.45*n)*(1-.25*over);
  const slant=(hour-.5)*.95*(1-n)+n*.14;
  px.data.fill(0);
  for (const s of sources) {
    const blind=override||s.blind,open=!!s.id&&opened.has(s.id);
    if (blind===2 || (!open && s.wood)) continue;
    const horiz=s.side==='N'||s.side==='S';
    const sign=s.side==='N'||s.side==='W'?1:-1;
    const near=.15+s.sill*(.44+low*.42);
    const depth=length*(s.id?(open?1:.84):.72);
    const width=s.to-s.from,span=width/s.panes;
    const dx=slant*(horiz?1:-.86);
    const power=s.glass*(open ? .64 : s.id ? .31 : .54)*(1-.32*over-.16*n);
    const lo=Math.floor(s.from*dots), hi=Math.ceil(s.to*dots);
    for (let row=0;row<(near+depth)*dots;row++) {
      const d=(row+.5)/dots;
      const v=(d-near)/depth;
      if(v<0)continue;
      const across=s.line+sign*d;
      const shift=Math.round(dx*d*dots);
      const fade=clamp((1-v)*5)*(.98-.32*v);
      const bars=blind===1 && v>.29 && (row%5<2);
      for (let a=lo;a<hi;a++) {
        const origin=(a+.5)/dots;
        const along=(a+shift+.5)/dots;
        const x=horiz?along:across, z=horiz?across:along;
        if (officeRoomAt(grid,Math.floor(x),Math.floor(z))!==s.room) continue;
        const u=origin-s.from, edge=Math.abs(u-Math.round(u/span)*span);
        const frame=edge<.058 || (!!s.id && Math.abs(v-.66)<.022);
        let amount=power*fade*(frame?.15:1)*(bars?.15:1);
        if (open && u<width*.5) amount*=.66;
        if (wet || snow) {
          const grain=((a*17+row*51+(a^row)*13)&127);
          if(grain<6)amount*=1.42;
        }
        const index=4*(Math.floor((z-grid.z0)*dots)*px.w+Math.floor((x-grid.x0)*dots));
        const alpha=Math.round(255*amount);
        if(alpha<=px.data[index+3])continue;
        px.data[index]=color[0];px.data[index+1]=color[1];px.data[index+2]=color[2];px.data[index+3]=alpha;
      }
    }
  }
}

// 창틀·손잡이·블라인드 원화를 유지하고 유리와 열린 틈에만 하늘빛을 옮긴다.
function tintGlass(p:OfficePixels, light:TerraceTone) {
  const {sky,wet,snow,n}=light;
  const top=officeHexToRgb(sky[0]), mid=officeHexToRgb(sky[1]), base=officeHexToRgb(sky[2]);
  const cloud=officeHexToRgb(sky[3]), far=officeHexToRgb(sky[5]);
  const roofColor=blend(far,[38,34,65],.18), distant=blend(far,base,.37);
  const sunY=.23+.25*light.dusk;
  const cx=Math.round(p.w*.82),cy=Math.round(p.h*sunY),radius=Math.max(2,Math.round(p.h*.061));
  for(let y=0;y<p.h;y++){
    const h=y/p.h;
    const v=clamp(h*1.4), skyColor=blend(v<.5?top:mid,v<.5?mid:base,Math.floor((v<.5?v:v-.5)*14)/7);
    const glass=blend(mid,base,.09+.56*Math.floor(h*6)/6);
    const reflection=blend(glass,[247,247,239],.29-.13*n);
    for(let x=0;x<p.w;x++){
      const i=4*(y*p.w+x);
      const pixel=(p.data[i]<<16)|(p.data[i+1]<<8)|p.data[i+2];
      let c:RGB;
      if(pixel===0x9fd3e6 || pixel===0xb9e2ef)c=pixel===0x9fd3e6?glass:reflection;
      else if(pixel===0xffffff)c=cloud;
      else if(pixel===0xdff3fb){
        // 한 창에 들어오는 작은 골목 풍경. 빌딩과 전선, 빛나는 칸은 고정된 점을 쓴다.
        const block=Math.floor(x/12), roof=Math.floor(p.h*(.77-((block*7)%5)*.03));
        const dx=x-cx,dy=y-cy,r2=dx*dx+dy*dy;
        c=skyColor;
        if(!wet&&!snow&&light.over<.5) {
          if(r2<=radius*radius)c=n>.6?[224,233,247]:[255,241,176];
          else if(r2<radius*radius*3)c=blend(c,[255,233,183],.15);
          else if(n>.77&&(x*13+y*83)%193===0)c=[200,211,244];
        }
        if(h>.67-((Math.floor(x/5)*5)%7)*.021)c=distant;
        if(y>=roof){
          c=y===roof || x%12<2 ? roofColor:far;
          if(y>roof+2 && x%5<2 && y%6<3)c=(n+light.dusk>.4 && (block+Math.floor(y/6))%3!==0) ? [255,211,137] : roofColor;
        }
        if(y===Math.floor(p.h*.55-((x-p.w*.74)**2)*.006))c=roofColor;
      } else continue;
      if((snow||wet)&&(((x+Math.floor(y/3))*127+(wet?Math.floor(y/5):y)*31)%211<2)) c=blend(c,[236,247,255],snow?.84:.4);
      p.data[i]=c[0];p.data[i+1]=c[1];p.data[i+2]=c[2];
    }
  }
}

export class OfficeDaylight {
  private world:Scene;
  private opened=new Set<string>();
  private sources:Source[]=[];
  private glass:((tone:TerraceTone|null,blind:number)=>void)[]=[];
  private original:Mesh[]=[];
  private grid:OfficeGrid|null=null;
  private beam:Mesh<PlaneGeometry,MeshBasicMaterial>|null=null;
  private pixels:OfficePixels|null=null;
  private last:TerraceSelection|null=null;
  private active=false;
  private dirty=true;
  private backing:MeshBasicMaterial|null=null;
  /** 불 끈 실내의 동적 조명(v1.172.0)이 창빛을 대신 비추는 동안은 그린 햇빛을 숨긴다. */
  private beamHidden=false;
  constructor(world:Scene){this.world=world;}
  hideBeam(hidden:boolean){
    this.beamHidden=hidden;
    if(this.beam)this.beam.visible=this.active&&!hidden;
  }
  layout(grid:OfficeGrid,layout:Layout,veil:MeshBasicMaterial){
    this.grid=grid; this.sources=lightSources(grid,layout);this.backing=veil;
  }
  originalPatch(mesh:Mesh){ this.original.push(mesh); }
  pane(it:OfficeWallItem,wall:string,shut:DataTexture,wide:DataTexture){
    const kind=it.kind==='window'?'window':'terrace';
    this.glass.push((tone,blind)=>{
      for (const open of [false,true]){
        const look=kind==='window'?{form:it.form,blind:blind===1||blind===2?blind as 1|2:it.blind}:{leaf:it.leaf};
        const p=officeVentPixels(kind,wall,it.to-it.from,it.y1-it.y0,open,look);
        if(tone)tintGlass(p,tone);
        writeOfficePixelTexture(open?wide:shut,p);
      }
    });
  }
  vent(id:string,open:boolean){
    if(this.opened.has(id)===open)return;
    if(open)this.opened.add(id);else this.opened.delete(id);
    this.dirty=true;
  }
  update(state:TerraceSelection,inside:boolean){
    const grid=this.grid, active=inside&&state.enabled;
    if(!grid || (!active&&!this.active) || (active===this.active&&state===this.last&&!this.dirty))return;
    const changed=active!==this.active || state!==this.last;
    this.active=active;this.last=state;this.dirty=false;
    const tone=active?terraceLight(state.minutes,state.weather):null;
    if(changed){
      this.original.forEach(mesh=>{mesh.visible=!active;});
      this.glass.forEach(paint=>paint(tone,active?state.blind:0));
      this.backing?.color.copy(officeColor(tone&&state.blind!==2?tone.sky[1]:'#15121a'));
    }
    if(this.beam)this.beam.visible=active&&!this.beamHidden;
    if(!tone)return;
    if(!this.beam){
      this.pixels=createOfficePixels(grid.w*dots,grid.d*dots);
      const mat=new MeshBasicMaterial({map:officePixelTexture(this.pixels),transparent:true,depthWrite:false,alphaTest:.003});
      const mesh=this.beam=new Mesh(new PlaneGeometry(grid.w,grid.d),mat);
      mesh.rotation.x=-Math.PI/2;
      mesh.position.set(grid.x0+grid.w/2,.008,grid.z0+grid.d/2);
      mesh.visible=!this.beamHidden;
      this.world.add(mesh);
    }
    const px=this.pixels!;
    paintBeams(px,grid,this.sources,this.opened,tone,state.blind);
    writeOfficePixelTexture(this.beam.material.map as DataTexture,px);
  }
  clear(){
    if(this.beam){
      this.world.remove(this.beam); this.beam.geometry.dispose();
      this.beam.material.map?.dispose();this.beam.material.dispose();
    }
    this.grid=null;this.beam=null;this.pixels=null;this.backing=null;
    this.original=[];this.glass=[];this.sources=[];this.opened.clear();
    this.active=false;this.last=null;this.dirty=true;
  }
}
