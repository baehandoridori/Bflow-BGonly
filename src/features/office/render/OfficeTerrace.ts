import {
 BoxGeometry,CanvasTexture,Color,DoubleSide,Group,Mesh,MeshBasicMaterial,NearestFilter,
 PerspectiveCamera,PlaneGeometry,RepeatWrapping,Scene,ShaderMaterial,Vector3,Matrix4,Vector2
} from 'three';
import type { WebGLRenderer } from 'three';
import {officeColor} from './officeColor.ts';
import {makeDistrict} from './terraceSky.js';
import type {TerraceTone} from './terraceSky.js';
import {readWeather} from './terraceWeather.ts';
import {TerraceStreet, STREET_Y, TERRACE_WALL, TERRACE_RAIL, TERRACE_DEPTH} from './TerraceStreet.ts';
import type {TerraceInput} from './TerraceStreet.ts';

const TERRACE_CENTER=(TERRACE_WALL+TERRACE_RAIL)/2;

// OfficeStage가 사용한 깊이와 같은 역투영으로 데크만 골라낸다.
// 캐릭터의 색, 포즈나 방구 계산/가스 그림은 바꾸지 않는다.
export function terraceUniforms() {
 return {
  exterior:{value:0}, period:{value:new Vector3()}, rainSnow:{value:new Vector2()},
  inverseViewProjection:{value:new Matrix4()}, screenDots:{value:new Vector2()},
  seconds:{value:0}, sunDirection:{value:0},
  snowSteps:{value:null as CanvasTexture | null},
 };
}
export const terraceBlit = `
 const float wallZ=${TERRACE_WALL.toFixed(1)}, railZ=${TERRACE_RAIL.toFixed(1)};
 uniform sampler2D map;
 uniform sampler2D terraceDepth;
 uniform sampler2D snowSteps;
 uniform float exterior,seconds,sunDirection;
 uniform vec3 period;
 uniform vec2 rainSnow,screenDots;
 uniform mat4 inverseViewProjection;
 varying vec2 vUv;
 float rnd(vec2 p){vec3 k=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));k+=dot(k,k.yzx+33.33);return fract((k.x+k.y)*k.z);}
 float lineStamp(float x,float size){return 1.-smoothstep(size,size+.025,abs(x));}
 void main() {
  vec4 src=texture2D(map,vUv);
  gl_FragColor=src;
  if(exterior<.5)return;
  float n=period.x, dusk=period.y, over=period.z;
  float rain=rainSnow.x, snow=rainSnow.y;
  vec2 dotPos=floor(vUv*screenDots);
  float depth=texture2D(terraceDepth,vUv).x;
  vec3 rgb=src.rgb;
  if(depth<.999999) {
   vec4 wp=inverseViewProjection*vec4((dotPos+.5)/screenDots*2.-1.,depth*2.-1.,1.);
   vec3 p=wp.xyz/wp.w;
   float x=p.x,z=p.z;
   bool deck=abs(p.y)<.026 && z>=wallZ-.01 && z<railZ+.001;
   bool sill=(abs(z-wallZ)<.2 || abs(z-railZ)<.18) && p.y>.0;
   if(deck||sill||p.y<0.){
    rgb*=mix(vec3(1.),vec3(.49,.55,.82),n);
    rgb+=vec3(.015,.022,.067)*n;
    rgb=mix(rgb,vec3(.30,.39,.55),over*.22);
    rgb+=vec3(.15,.042,-.012)*dusk;
   }
   if(deck){
    float t=clamp((z-wallZ)/(railZ-wallZ),0.,1.);
    float power=clamp(n*1.4+dusk*.52+over*.23,0.,1.);
    float center=mod(x+2.+sunDirection*t*.24,4.)-2.;
    float pool=exp(-center*center/(.45+1.15*t))*(1.-.9*t);
    float shade=lineStamp(fract((x-sunDirection*(railZ-z))*4.)-.5,.07);
    float railMask=smoothstep(.56,.67,t);
    rgb*=1.-.19*max(shade*railMask,lineStamp(t-.67,.023))*(1.-over)*(1.-n);
    rgb+=vec3(.30,.17,.048)*power*pool;
    vec2 cell=floor(vec2(x*13.,z*34.));
    float grain=rnd(cell);
    if(rain>.0){
     float glint=(.18+.36*grain+.44*rnd(vec2(cell.y,floor(seconds*9.))));
     rgb+=vec3(.36,.24,.11)*glint*power*exp(-abs(center)*1.9);
     float drip=rnd(floor(vec2(x*11.,z*24.))+floor(seconds*5.));
     rgb+=vec3(.25,.32,.36)*step(.982,drip);
    }
    if(snow>.0){
     float amount=max(smoothstep(.86,.995,t),1.-smoothstep(.06,.20,t));
     rgb=mix(rgb,vec3(.87,.94,.98)-n*.15,clamp(.36+grain*.18+(amount+grain-1.01)*2.5*amount,0.,.93));
     if(grain>.975)rgb+=vec3(.32);
     if(x>=-13. && x<=21.){
      vec4 mark=texture2D(snowSteps,vec2((x+13.)/34.,1.-t));
      rgb=mix(rgb,mix(vec3(.32,.36,.49),vec3(.97,.99,1.),mark.r)-n*.13,mark.a);
     }
    }
   }
   if(sill && abs(z-wallZ)<.2 && p.y>2.52) {
    float sx=mod(x+2.,4.)-2.;
    float light=length(vec2(sx,p.y-2.91));
    float power=clamp(n*1.5+dusk*.8+over*.1,0.,1.);
    rgb+=vec3(1.,.7,.32)*power*.48*exp(-6.*light);
    if(abs(sx)<.13&&abs(p.y-2.91)<.043)rgb=mix(rgb,vec3(1.,.91,.65),power);
   }
   if(snow>.0 && ((abs(z-railZ)<.15&&p.y>.835)||(p.y>2.98&&sill)))rgb=mix(rgb,vec3(.9,.95,1.),.88);
  }
  // 풍경과 같은 저해상도 픽셀 단위의 앞·뒤 강수층.
  if(rain+snow>.5){
   for(int k=0;k<2;k++){
    float f=float(k);
    float speed=mix(18.+f*13.,165.+f*107.,rain);
    vec2 pos=dotPos+floor(vec2(seconds*speed*.19+snow*4.*sin(seconds*1.6+f),seconds*speed));
    if(rain>.5)pos.x-=floor(pos.y*.19);
    vec2 cellSize=vec2(20.+9.*f,19.+12.*f);
    vec2 id=floor(pos/cellSize)+f*777.;
    vec2 uv=mod(pos,cellSize);
    vec2 offset=floor(vec2(rnd(id),rnd(id+31.))*(cellSize-vec2(3.,8.)))+1.;
    vec2 q=uv-offset;
    if(rain>.5){
     if(q.x==0.&&q.y>=0.&&q.y<4.+f*3.)rgb=mix(rgb,vec3(.75,.85,.99),.24+.16*f);
    }else if(rnd(id-12.)>.34){
     if(q.x>=0.&&q.x<=f&&q.y>=0.&&q.y<=f)rgb=mix(rgb,vec3(1.),.69+f*.28);
    }
   }
  }
  gl_FragColor=vec4(rgb,src.a);
 }
`;

function paintMap(w:number,h:number) {
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d')!;ctx.imageSmoothingEnabled=false;
 const map=new CanvasTexture(canvas);map.minFilter=map.magFilter=NearestFilter;map.generateMipmaps=false;
 return {ctx,map};
}
function paintStreet(c:CanvasRenderingContext2D,t:TerraceTone) {
 const {tint,l,snow}=t;
 const box=(x:number,y:number,w:number,h:number,col:string)=>{c.fillStyle=col;c.fillRect(x,y,w,h);};
 box(0,0,1024,512,tint('#706f83'));
 for(let i=0;i<512;i+=16)for(let j=0;j<1024;j+=16){
   const side=i<224?i%144<110:(512-i)%144<110;
   box(j,i,15,15,tint(side?'#b0a8ab':'#a9a4ab'));
 }
 for(const a of [132,300]){
  box(0,a,1024,80,tint('#58586c'));
  box(0,a,1024,2,tint('#e1d4bb'));box(0,a+78,1024,2,tint('#ddd4bd'));
  for(const j of [4,75])box(0,a+j,1024,1,tint('#ffd17a'));
  for(let j=0;j<1024;j+=28)box(j,a+40,13,1,tint('#fbf0d9'));
  for(let j=112;j<1024;j+=242)for(let k=8;k<76;k+=6)box(j,a+k,18,3,tint('#eee6cf'));
  for(let j=8;j<1024;j+=88){
    box(j,a+2,8,3,tint('#333748'));box(j,a+75,8,3,tint('#303642'));
    if(snow){box(j,a+5,37,2,'#d8e5ee');box(j+28,a+73,54,3,'#d8e5ee');}
    const grad=c.createRadialGradient(j,a+16,0,j,a+16,28);
    grad.addColorStop(0,'#ffd37a');grad.addColorStop(1,'#ffd78a00');
    c.globalAlpha=l*.37;c.fillStyle=grad;c.fillRect(j-28,a-12,56,56);c.globalAlpha=1;
  }
 }
 // 사거리와 보행자 통로.
 for(const j of [188,766]){
   box(j,0,54,512,tint('#58586c'));
   for(let k=0;k<512;k+=27)box(j+26,k,1,14,tint('#f6de91'));
   for(const y of [121,214,285,385])for(let i=4;i<52;i+=5)box(j+i,y,3,11,tint('#f4e5d0'));
 }
}
function windows(c:CanvasRenderingContext2D,t:TerraceTone) {
 const {tint,l}=t;
 const r=(x:number,y:number,w:number,h:number,color:string)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
 r(0,0,1088,192,tint('#48495d'));
 for(let z=0;z<2;z++){
   const y=z*96;
   r(0,y,1088,5,tint('#39394c'));r(0,y+5,1088,1,tint('#828590'));
   for(let k=0;k<34;k++){
    const x=k*32;
    const warm=[0,1,5,8,9].includes((k+z*2)%12);
    r(x+1,y+14,29,72,tint('#717687'));r(x+1,y+16,29,8,tint('#4f556c'));
    if(warm){c.globalAlpha=.54*l;r(x+1,y+16,29,65,'#edb06d');c.globalAlpha=1;}
    r(x+4,y+21,22,3,warm&&l>.45?'#f6ce98':tint('#85889b'));
    r(x+1,y+37,29,2,tint('#545870'));r(x+1,y+73,29,1,tint('#575a6d'));
    r(x+3,y+41,5,26,'#ffffff0c');
    if(k%5===0){r(x+5,y+52,22,15,'#201f3644');r(x+14,y+67,3,7,'#2c304448');}
   }
 }
}

export class OfficeTerrace {
 private camera=new PerspectiveCamera();
 private back=new Scene();
 private block=new Group();
 private pedestrians=new TerraceStreet();
 private district=makeDistrict();
 private sky:CanvasTexture|null=null;
 private street=paintMap(1024,512);
 private lower=paintMap(1088,192);
 private lookup=new Map<string,MeshBasicMaterial>();
 private unit=new BoxGeometry(1,1,1);
 private vehicles:Group[]=[];
 private tone:TerraceTone|null=null;
 private key='';
 private plane=new PlaneGeometry(96,48);
 private roadMat=new ShaderMaterial({
   transparent:true,depthWrite:false,side:DoubleSide,uniforms:{road:{value:this.street.map}},
   vertexShader:'varying vec2 p; varying vec4 screen;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);screen=gl_Position;}',
   fragmentShader:'varying vec2 p; varying vec4 screen;uniform sampler2D road;void main(){vec4 col=texture2D(road,p);col.a=1.-smoothstep(-.13,.16,screen.y/screen.w);gl_FragColor=col;}'
 });
 private facade=new MeshBasicMaterial({map:this.lower.map});
 private mat(color:string) {
  let v=this.lookup.get(color);
  if(!v){
    v=new MeshBasicMaterial({color:officeColor(color),transparent:true});
    // 멀어질 때 가로수와 차를 인도에 닿는 점 기준으로 함께 흐리게 한다.
    v.onBeforeCompile=shader=>{
     shader.vertexShader='varying float streetAlpha;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vec4 foot=modelMatrix*vec4(0.,0.,0.,1.);
      foot.y=${STREET_Y};
      vec4 ground=projectionMatrix*viewMatrix*foot;
      streetAlpha=1.-smoothstep(-.19,.015,ground.y/ground.w);
     `);
     shader.fragmentShader='varying float streetAlpha;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      if(streetAlpha<.005)discard;
      diffuseColor.a*=streetAlpha;
      #include <opaque_fragment>
     `);
    };
    this.lookup.set(color,v);
  }
  return v;
 }
 private box(parent:Group|Scene,x:number,y:number,z:number,w:number,h:number,d:number,color:string) {
   const ob=new Mesh(this.unit,this.mat(color));ob.position.set(x,y,z);ob.scale.set(w,h,d);parent.add(ob);return ob;
 }
 constructor(readonly uniforms:ReturnType<typeof terraceUniforms>){
  // 테라스보다 작은 축척으로 아래 두 층과 거리 전체를 함께 그린다.
  // 거리 모형은 z=12 기준의 로컬 좌표다. 데크 중앙에 맞추고 하층 양 벽은 가장자리에서 0.6칸 안으로 둔다.
  const scaleZ=.61;
  this.block.scale.set(1,-STREET_Y/5.65,scaleZ);
  this.block.position.z=TERRACE_CENTER-12*scaleZ;
  this.back.add(this.block,this.pedestrians.group);
  uniforms.snowSteps.value=this.pedestrians.steps.map;
  const plane=new Mesh(this.plane,this.roadMat);
  plane.rotation.x=-Math.PI/2;plane.position.set(4,-5.65,12);plane.renderOrder=-10;this.block.add(plane);
  const slab=new MeshBasicMaterial({color:officeColor('#393b54')});
  this.lookup.set('#393b54',slab);
  const face=new Mesh(this.unit,[slab,slab,slab,slab,this.facade,this.facade]);
  face.scale.set(34,5.52,(TERRACE_DEPTH-1.2)/scaleZ);face.position.set(4,-2.84,12);this.block.add(face);
  for(let k=0;k<7;k++){
   const bus=k===0||k===4;
   const g=new Group(),w=bus?4.65:2.76;
   const car=['#42947c','#e29e67','#d4d3d4','#656383','#567eb0','#edcf96','#d6dbe4'][k];
   this.box(g,.05,.01,.06,w+.1,.018,1.39,'#48475c');
   this.box(g,0,.42,0,w,.65,1.21,car);
   this.box(g,0,bus?1.02:.89,0,w-(bus?.2:1),.52,1.13,'#35374c');
   this.box(g,0,bus?1.36:1.15,0,w-(bus?.19:1),.13,1.16,car);
   for(const side of [-1,1]){
    for(const ax of [-1,1])this.box(g,ax*w*.33,.21,.58*side,.39,.4,.15,'#292738');
    this.box(g,w*.5,.55,side*.4,.09,.19,.27,'#fff5a3');
   }
   if(bus)for(let i=0;i<5;i++)this.box(g,(i-2)*.78,1.02,0,.07,.55,1.15,car);
   g.scale.x=.76;
   this.vehicles.push(g);this.block.add(g);
  }
  // 마주 보는 보도와 전봇대, 가로수. 기존 충돌 공간과는 분리된 아래층 지오메트리.
  for(let i=-4;i<=5;i++){
   const z=12+(TERRACE_DEPTH/2+.15)/scaleZ,x=2.3+i*5.5;
   if(i===3||i===-3)continue;
   this.box(this.block,x,-5.61,z,.85,.1,.91,'#7c7073');
   this.box(this.block,x,-5.54,z,.7,.08,.76,'#67585e');
   this.box(this.block,x,-4.41,z,.13,2.55,.15,'#594752');
   const leaf=i%2?'#598363':'#527969';
   this.box(this.block,x,-2.94,z,.96,1.22,1.06,leaf);
   this.box(this.block,x-.09,-3.11,z,1.18,.75,1.42,'#416554');
   this.box(this.block,x,-2.24,z,.66,.33,.71,'#88a474');
   this.box(this.block,x+.29,-2.48,z+.13,.51,.36,.87,'#70925e');
   if(i%2===0){
    this.box(this.block,x+2,-3.91,z,.09,3.4,.09,'#474557');
    this.box(this.block,x+2,-2.23,z+.42,.12,.12,.85,'#474557');
    this.box(this.block,x+2,-2.31,z+.77,.38,.12,.45,'#ffe4a4');
   }
  }
 }
 update(renderer:WebGLRenderer,source:PerspectiveCamera,focus:{x:number;z:number},yaw:number,width:number,height:number,seconds:number,input?:TerraceInput){
  const w=readWeather(),month=new Date(Date.now()+32400000).getUTCMonth();
  const key=[month,w.minutes,w.weather].join('-');
  if(this.key!==key){
    const {canvas,tone}=this.district.draw(w.minutes,w.weather,month);
    this.tone=tone;this.key=key;
    if(!this.sky){
      this.sky=new CanvasTexture(canvas);this.sky.minFilter=this.sky.magFilter=NearestFilter;
      this.sky.generateMipmaps=false;this.sky.wrapS=RepeatWrapping;
      this.back.background=this.sky;
    }
    this.sky.needsUpdate=true;
    paintStreet(this.street.ctx,tone);paintMapUpdate(this.street.map);
    windows(this.lower.ctx,tone);paintMapUpdate(this.lower.map);
    for(const [hex,m] of this.lookup) m.color.copy(officeColor(hex==='#ffe4a4'||hex==='#fff5a3'?hex:tone.tint(hex,.65)));
  }
  const tone=this.tone!,u=this.uniforms;
  u.period.value.set(tone.n,tone.dusk,tone.over);
  u.rainSnow.value.set(tone.wet?1:0,tone.snow?1:0);
  u.screenDots.value.set(width,height);
  u.sunDirection.value=Math.max(-1.15,Math.min(1.15,(750-w.minutes)/252));
  u.seconds.value=seconds%600;
  u.inverseViewProjection.value.multiplyMatrices(source.matrixWorld,source.projectionMatrixInverse);
  const theta=yaw*Math.PI/2,sky=this.sky!;
  const pitch=Math.asin(-source.getWorldDirection(new Vector3()).y);
  const heightRatio=Math.max(.9,Math.min(1.36,1.16+(pitch-.87)*.92));
  const arc=Math.min(1.55,Math.max(.54,width/height*heightRatio*.505));
  sky.repeat.set(arc/4,heightRatio);
  sky.offset.set((.5-arc*.5-yaw+(Math.cos(theta)*focus.x-Math.sin(theta)*(focus.z-TERRACE_CENTER))*.011)/4,1-heightRatio);
  sky.updateMatrix();
  for(let i=0;i<this.vehicles.length;i++){
    const g=this.vehicles[i],dir=i%2?1:-1;
    g.rotation.y=dir<0?Math.PI:0;
    g.position.set(4+dir*((seconds*(2.1+i*.22)+i*14+44)%91-45.5),-5.6,i<5?(dir<0?17.5:21.4):(dir<0?4.1:6.3));
  }
  this.camera.copy(source);
  this.camera.near=.12;this.camera.far=source.far+260;
  this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld();
  this.pedestrians.update(this.camera,tone,seconds,input);
  renderer.render(this.back,this.camera);
  const calls=renderer.info.render.calls;
  renderer.clearDepth();
  return {tone,calls};
 }
 dispose(){
   this.pedestrians.dispose();this.uniforms.snowSteps.value=null;
   this.sky?.dispose();this.lower.map.dispose();this.street.map.dispose();this.roadMat.dispose();
   this.facade.dispose();this.plane.dispose();this.unit.dispose();
   for(const m of this.lookup.values())m.dispose();
   this.back.clear();
 }
}
function paintMapUpdate(map:CanvasTexture){map.needsUpdate=true;}
