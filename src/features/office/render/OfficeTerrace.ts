import {
 BoxGeometry,CanvasTexture,DataTexture,DoubleSide,Group,Mesh,MeshBasicMaterial,NearestFilter,Vector4,
 PerspectiveCamera,PlaneGeometry,Scene,ShaderMaterial,Vector3,Matrix4,Vector2,
 BufferGeometry,Float32BufferAttribute,Line,LineBasicMaterial,
 Box3,DepthTexture,MeshDepthMaterial,OrthographicCamera,Points,RedFormat,Sprite,UnsignedShortType,WebGLRenderTarget
} from 'three';
import type { Object3D, WebGLRenderer } from 'three';
import {officeColor} from './officeColor.ts';
import {OFFICE_WALL_HEIGHT} from '../../../shared/officeLayout.ts';
import {OFFICE_RAIL_HEIGHT} from '../domain/officeWallSkins.ts';
import type {OfficeGrid} from '../domain/officeGrid.ts';
import type {OfficeSpaces} from '../domain/officeSpaces.ts';
import {buildTerraceDeck,DECK_SCALE} from './terraceDeck.ts';
import {districtLight} from './terraceSky.js';
import {terraceCrown,terraceLeaves} from './terraceCanopy.ts';
import {readOfficeRenderSettings} from './officeRenderSettings.ts';
import {terraceDeckFocus,terraceDepthEnabled,terraceStreetStudy} from './terraceVariant.ts';
import {TerraceView} from './terraceView.ts';
import {TERRACE_FIGURE,TERRACE_LAMP_Y,TERRACE_LIGHT_GLSL,TERRACE_LIGHTS,glNum,glVec,indexTerraceLights,litTerrace,terraceLightUniforms} from './terraceLight.ts';
import {OFFICE_FIRE_GLOW_GLSL} from './officeFireGlow.ts';
import {TerraceTown} from './TerraceTown.ts';
import {TerraceCarpet} from './TerraceCarpet.ts';
import type {TerraceTone} from './terraceSky.js';
import {readWeather,terraceMonthAt,terraceWeekdayAt} from './terraceWeather.ts';
import {routeLength, streetRoute, streetStart} from './terraceJunction.ts';
import { terraceWalkHorizon } from '../domain/officeTerraceWalk.ts';
import { terraceOverhead } from '../domain/officeCamera.ts';
import { streetDepth } from './terraceSite.ts';
import { createVeranda } from './terraceVeranda.ts';
import {TerraceStreet, STREET_Y, TERRACE_WALL, TERRACE_RAIL, TERRACE_DEPTH} from './TerraceStreet.ts';
import type {TerraceInput} from './TerraceStreet.ts';

type Rgb=[number,number,number];
const rgbOf=(hex:string):Rgb=>[parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255];
const ss=(a:number,b:number,v:number)=>{const k=Math.max(0,Math.min(1,(v-a)/(b-a)));return k*k*(3-2*k);};
/** 바깥의 빛 값만(재질에 끼울 것). */
function terraceLightUniformsOf(u:ReturnType<typeof terraceUniforms>){
 const {tlSun,tlSunColor,tlCloud,tlMisc,tlFog,tlFocus,tlLightPos,tlLightCol,tlLightCount,tlLightGrid,tlLightBins,tlShadowMap,tlShadowMatrix,tlShade,tlCut,tlCloudMap}=u;
 return {tlSun,tlSunColor,tlCloud,tlMisc,tlFog,tlFocus,tlLightPos,tlLightCol,tlLightCount,tlLightGrid,tlLightBins,tlShadowMap,tlShadowMatrix,tlShade,tlCut,tlCloudMap};
}
const TERRACE_CENTER=(TERRACE_WALL+TERRACE_RAIL)/2;
/** 테라스 난간의 높이(사무실 장면의 난간과 같다). */
const RAIL_H=OFFICE_RAIL_HEIGHT.toFixed(3);
/** 테라스 벽등의 높이(벽에서 4칸마다). */
const LAMP_Y=glNum(TERRACE_LAMP_Y);
const FIGURE=TERRACE_FIGURE,LAMP=FIGURE.lamp;
/** 해 · 달 그림자 지도의 한 변(점). 빛의 방향이 바뀔 때만 다시 그린다. */
const SHADOW_SIZE=2048;
/**
 * 빛 · 그림자를 만들 때 쓰는 해 · 달의 높이(도). 하늘에 그리는 해는 실제 높이 그대로다.
 * 그림 속 해는 정면 하늘(우리 건물 너머)에 있어서, 실제 높이 그대로 그림자를 드리우면 겨울 한낮(약 29°)에도 우리 건물이
 * 테라스와 앞 골목을 통째로 덮는다(2026-12-19 한솔: "건물 그림자가 테라스를 너무 많이 덮네"). 그래서 지평선 가까이(2° 아래)는
 * 그대로 두어 해 뜰 때 · 질 때의 긴 그림자를 살리고, 14° 위부터는 천정까지 남은 각을 0.6 배로 줄인다 —
 * 겨울 한낮 29° → 53°(벽 3m 의 그림자가 5.4m → 2.3m, 벽 쪽 일부에만), 여름 한낮 76° → 82°.
 */
export function terraceShadeElevation(e:number):number{
 if(!(e>2))return e;
 return 90-(90-e)*(1-.4*ss(2,14,e));
}
/**
 * 먼 풍경이 화면 높이에 몇 배(300줄 단위) 들어가나 — 클수록 한 점이 작고 촘촘하다(terraceView.ts 의 frame).
 * 기본 거리 · 기본 기울기(50°)에서는 예전 그대로 1.16 이고, 위에서 내려다볼수록 조금 촘촘하다(1.36 까지 — 예전 그대로).
 * 멀리 물러날수록(far 배), 기울기를 낮춰 멀리 바라볼수록 더 촘촘해진다 — 2026-12-19 한솔: "크게 축소했을 때 · 기울기를 낮췄을 때
 * 야경이 더 오밀조밀하고 멀리 보여야지. 지금은 반대야"(그 전에는 물러날수록 도트가 굵어져 화면 점 몇 개를 한 점으로 묶었고,
 * 기울기를 낮추면 오히려 굵어졌다). 아주 멀리서도 예전의 2.5 배 촘촘함에서 멈춘다(그 너머로는 도트 그림이 아니라 사진처럼 보인다).
 */
export function terraceOutlookSpan(pitch:number,far:number):number{
 const looking=Math.max(.9,Math.min(1.36,1.16+(pitch-.87)*.92));
 const away=Math.max(1,Number.isFinite(far)?far:1)**.5;
 const level=Math.max(1,1+(.87-pitch)*.9);
 return Math.max(1.16,looking)*Math.min(2.5,away*level);
}

// OfficeStage가 사용한 깊이와 같은 역투영으로 데크만 골라낸다.
// 캐릭터의 색, 포즈나 방구 계산/가스 그림은 바꾸지 않는다.
export function terraceUniforms() {
 return {
  glassRail:{value:0}, lookoutLens:{value:new Vector4()}, skipEmptyDeck:{value:0}, deckFocus:{value:0}, exterior:{value:0}, period:{value:new Vector3()}, rainSnow:{value:new Vector2()}, weatherMore:{value:new Vector4()},
  inverseViewProjection:{value:new Matrix4()}, viewProjection:{value:new Matrix4()}, screenDots:{value:new Vector2()},
  seconds:{value:0}, sunDirection:{value:0},
  deckEdges:{value:null as DataTexture | null}, deckRect:{value:new Vector4()},
  snowSteps:{value:null as CanvasTexture | null},
  ...terraceLightUniforms(),
 };
}
export const terraceBlit = `
 const float deckScale=${DECK_SCALE.toFixed(1)};
 uniform vec4 deckRect;
 uniform sampler2D deckEdges;
 uniform sampler2D map;
 uniform sampler2D terraceDepth;
 uniform sampler2D snowSteps;
 uniform vec4 lookoutLens;
 uniform float glassRail;
 uniform float deckFocus,skipEmptyDeck;
 uniform float exterior,seconds,sunDirection;
 uniform vec3 period;
 uniform vec2 rainSnow,screenDots;
 uniform vec4 weatherMore;
 uniform mat4 inverseViewProjection,viewProjection;
 varying vec2 vUv;
 ${TERRACE_LIGHT_GLSL}
 ${OFFICE_FIRE_GLOW_GLSL}
 float rnd(vec2 p){vec3 k=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));k+=dot(k,k.yzx+33.33);return fract((k.x+k.y)*k.z);}
 float lineStamp(float x,float size){return 1.-smoothstep(size,size+.025,abs(x));}
 // 이 점을 보는 시선의 방향(눈 → 점).
 vec3 eyeRay(vec2 dots){
  vec2 ndc=(dots+.5)/screenDots*2.-1.;
  vec4 a=inverseViewProjection*vec4(ndc,-1.,1.),b=inverseViewProjection*vec4(ndc,1.,1.);
  return normalize(b.xyz/b.w-a.xyz/a.w);
 }
 // 벽의 4칸 간격 등 중 반사광이 닿을 수 있는 가장 가까운 하나만 찾는다.
 float lampGlint(vec3 p,vec3 d,float wallZ){
  vec2 slope=d.xz/max(-d.y,.15);
  float lightX=4.*floor((p.x+slope.x*${LAMP_Y})*.25+.5);
  return tlGlint(vec3(lightX,${LAMP_Y},wallZ+.12)-p,slope);
 }
 // 젖은 바닥에 비친 모습: 이 점을 보는 시선을 바닥에 꺾어 위로 따라가며, 화면에 그려진 것(사람 · 화분 · 유리벽 · 벽등)에
 // 처음 닿는 곳의 색을 가져온다. 닿으면 1에 가까운 값(멀리서 닿을수록 옅게), 못 닿으면 0. wob: 물결에 흔들린 점의 수(가로).
 float mirrorAt(vec3 p,vec3 d,vec2 wob,out vec3 col){
  col=vec3(0.);
  vec3 r=vec3(d.x,-d.y,d.z);
  float reach=3.2/max(r.y,.25);
  for(int i=1;i<=24;i++){
   vec3 q=p+r*(reach*float(i)/24.);
   vec4 c=viewProjection*vec4(q,1.);
   vec3 s=c.xyz/c.w;
   if(c.w<=0.||abs(s.x)>=1.||abs(s.y)>=1.)return 0.;
   vec2 uv=(floor((s.xy*.5+.5)*screenDots)+wob+.5)/screenDots;
   if(uv.x<=0.||uv.x>=1.)return 0.;
   float ds=texture2D(terraceDepth,uv).x;
   if(ds<.999999&&ds<s.z*.5+.5){
    vec4 w=inverseViewProjection*vec4(uv*2.-1.,ds*2.-1.,1.);
    // 바닥 자체나 먼 점을 거울상으로 다시 읽으면 벽과 사람이 아래로 길어진다.
    vec3 hit=w.xyz/w.w;
    if(hit.y>.035&&length(hit-q)<.26){col=texture2D(map,uv).rgb;return 1.-float(i)/32.;}
   }
  }
  return 0.;
 }
 vec3 terraceWeatherAt(vec3 rgb,vec2 dotPos,float bay){
  float n=period.x,rain=rainSnow.x,snow=rainSnow.y;
  float storm=weatherMore.x,mist=weatherMore.y,fall=weatherMore.z;
  // 풍경과 같은 저해상도 픽셀 단위의 앞·뒤 강수층.
  // 안개: 화면을 천천히 흐르는 옅은 결(도트 단으로 끊는다). 먼 것은 이미 빛 계산의 안개에 묻힌다.
  if(mist>0.){
   float wisp=tlNoise(vec2(dotPos.x/150.+seconds*.02,dotPos.y/60.));
   rgb=mix(rgb,tlFog.rgb,floor(mist*(.1+.24*smoothstep(.42,.8,wisp))*6.+bay)/6.);
  }
  if(rain+snow+fall>.5){
   // 비는 세 겹(먼 것은 짧고 옅게, 가까운 것은 길고 진하게), 바람이 셀수록 더 눕는다. 눈은 두 겹.
   for(int k=0;k<3;k++){
    float f=float(k);
    if(rain<.5&&k>1)break;
    float speed=fall>.5?9.+f*7.:mix(18.+f*13.,150.+f*95.,rain)*(1.+.25*storm);
    float slant=rain>.5?.1+.07*tlCloud.w+f*.02+.06*storm:fall>.5?.3+.1*tlCloud.w:.19;
    // 비에는 눈과 꽃잎의 좌우 흔들림이 없다.
    float scroll=seconds*speed*slant;
    if(rain<.5)scroll+=snow*4.*sin(seconds*1.6+f)+fall*7.*sin(seconds*1.1+f*2.);
    vec2 pos=dotPos+floor(vec2(scroll,seconds*speed));
    if(rain>.5)pos.x-=floor(pos.y*slant);
    float len=4.+f*4.;
    vec2 cellSize=rain>.5?floor(vec2(11.+8.*f,22.+16.*f)*(1.-.35*storm)):fall>.5?vec2(36.+13.*f,34.+15.*f):vec2(20.+9.*f,19.+12.*f);
    vec2 id=floor(pos/cellSize)+f*777.;
    vec2 uv=mod(pos,cellSize);
    // 한 칸에서 빗줄기는 한 열에만 생긴다. 나머지 열에서는 세로 위치와 농도를 생략한다.
    float dx=uv.x-(floor(rnd(id)*(cellSize.x-(fall>.5?6.:3.)))+1.);
    if(rain>.5&&dx!=0.)continue;
    float dy=uv.y-(floor(rnd(id+31.)*(cellSize.y-(rain>.5?len+2.:8.)))+1.);
    vec2 q=vec2(dx,dy);
    if(rain>.5){
     // 빗줄기: 위는 옅고 아래(떨어지는 머리)는 진하다. 밤에는 푸르스름하게 어둡다.
     if(q.y>=0.&&q.y<len&&rnd(id-5.)>.22){
      float head=q.y/len;
      rgb=mix(rgb,mix(vec3(.78,.86,.99),vec3(.52,.6,.8),n*.5),(.13+.1*f)*(1.+.4*storm)*(.45+.75*head));
     }
    }else if(fall>.5){
     // 꽃잎 · 낙엽: 납작한 조각이 뒤집히며(가로 · 세로가 바뀌며) 내린다. 가까운 겹일수록 크다. 뒤집힌 쪽은 조금 어둡다.
     // 가장 작은 조각도 3 × 2점(그 전에는 2 × 1점이라 중간 줌에서 먼지처럼 보였다). 칸을 조금 넓혀 수는 비슷하게 둔다.
     // 윗하늘은 드문드문 비우고, 낮아질수록 잎 무리가 모인다. 같은 겹에서도 흔들리는 때가 다르다.
     float sweep=sin(seconds*1.7+rnd(id+11.)*6.28);
     q.x-=floor(1.5*sweep+.5);
     float fade=1.-.86*smoothstep(.36,.91,vUv.y);
     float flip=step(.5,fract(seconds*(.5+rnd(id+4.))+rnd(id+9.)));
     vec2 size=mix(vec2(3.+f,2.+f),vec2(2.+f,3.+f),flip);
     // 네 귀퉁이 한 점씩은 비워 네모가 아니라 잎 모양으로.
     bool corner=(q.x==0.||q.x==size.x)&&(q.y==0.||q.y==size.y);
     if(rnd(id-12.)>.55&&!corner&&q.x>=0.&&q.x<=size.x&&q.y>=0.&&q.y<=size.y){
      float h=rnd(id+21.);
      vec3 pc=fall<1.5?mix(vec3(1.,.76,.84),vec3(1.,.94,.96),h):h<.4?vec3(.86,.34,.16):h<.75?vec3(.94,.56,.18):vec3(.95,.8,.3);
      rgb=mix(rgb,pc*(1.-.18*flip)*mix(vec3(1.),vec3(.55,.6,.85),n),.87*fade*(.85+f*.15));
     }
    }else if(rnd(id-12.)>.34){
     if(q.x>=0.&&q.x<=f&&q.y>=0.&&q.y<=f)rgb=mix(rgb,vec3(1.),.69+f*.28);
    }
   }
  }
  return rgb;
 }
 void main() {
  if(lookoutLens.x>.5&&exterior>.5){
   vec2 pixel=floor(vUv*screenDots);
   vec4 photo=texture2D(map,vUv);
   gl_FragColor=vec4(terraceWeatherAt(photo.rgb,pixel,tlBayer(pixel)),photo.a);
   return;
  }
  vec4 src=texture2D(map,vUv);
  gl_FragColor=src;
  if(exterior<.5){
   // 실내: 방구 불 · 라이터가 둘레를 비춘다(officeFireGlow.ts — 불이 없으면 하지 않는다).
   if(fireGlowCount>0.)gl_FragColor.rgb=fireGlowLit(src.rgb,src.rgb,src.a,floor(vUv*screenDots));
   return;
  }
  float n=period.x, dusk=period.y, over=period.z;
  float rain=rainSnow.x, snow=rainSnow.y;
  float fall=weatherMore.z;
  vec2 dotPos=floor(vUv*screenDots);
  float depth=texture2D(terraceDepth,vUv).x;
  vec3 rgb=src.rgb;
  // 배경을 그린 직후 깊이를 비우므로, 벽과 데크·사람이 그려지지 않은 점만 1이다.
  // 캐릭터 가장자리에서 이웃한 전경의 색을 끌어오지 않는다.
  if(deckFocus>0.&&depth>=.999999){
   vec3 sum=vec3(0.);
   for(int j=0;j<4;j++){
    vec2 stepXY=j==0?vec2(1.,0.):j==1?vec2(-1.,0.):j==2?vec2(0.,1.):vec2(0.,-1.);
    vec2 tap=(dotPos+stepXY+.5)/screenDots;
    sum+=texture2D(terraceDepth,tap).x<.999999?rgb:texture2D(map,tap).rgb;
   }
   rgb=mix(rgb,sum*.25,.6*deckFocus);
   rgb=mix(rgb,vec3(.14,.16,.28),(.09+.07*n)*deckFocus);
  }
  float bay=tlBayer(dotPos);
  // 테라스 밖은 배경색과 강수만 필요하다. 골목에는 데크 반사 탐색과 벽·난간 조명을 계산하지 않는다.
  // 경계 픽셀은 이웃한 데크의 반사 계산과 같은 경로로 둔다.
  float edge=fwidth(depth);
  if(skipEmptyDeck>.5&&depth>=.999999&&edge==0.){
   gl_FragColor=vec4(terraceWeatherAt(rgb,dotPos,bay),src.a);
   return;
  }
  if(depth<.999999) {
   vec4 wp=inverseViewProjection*vec4((dotPos+.5)/screenDots*2.-1.,depth*2.-1.,1.);
   vec3 p=wp.xyz/wp.w;
   float x=p.x,z=p.z;
   vec2 local=p.xz-deckRect.xy;
   vec2 uvDeck=(local*deckScale+1.)/(deckRect.zw*deckScale+2.);
   vec4 edges=floor(texture2D(deckEdges,uvDeck)*255.+.5);
   vec4 edgeDist=vec4(local-edges.xy,edges.zw-local);
   float sideDist=min(abs(edgeDist.x),abs(edgeDist.z));
   float wallZ=deckRect.y+edges.y,railZ=deckRect.y+edges.w;
   bool onDeck=edges.z>.0&&all(greaterThanEqual(edgeDist,vec4(-.02)));
   bool deck=onDeck&&abs(p.y)<.026;
   bool rail=edges.z>.0&&min(abs(edgeDist.w),sideDist)<.18;
   bool wall=edges.z>.0&&abs(edgeDist.y)<.2;
   bool sill=(wall||rail)&&p.y>.0;
   // 데크 위(사람 · 화분 · 난간 · 벽 포함): 구름 그림자 · 번개 · 벽등이 비추는 곳.
   bool above=edges.z>.0&&all(greaterThanEqual(edgeDist,vec4(-.4)));
   // 데크 위에 선 것(사람 · 화분 · 가구) — 바닥 · 벽 · 난간이 아닌 것. 빛은 고른 색(src)에 곱해 받는다.
   bool figure=above&&!deck&&!wall&&!rail&&p.y>0.;
   vec3 albedo=src.rgb;
   if(deck||sill||p.y<0.){
    rgb*=mix(vec3(1.),vec3(.49,.55,.82),n);
    rgb+=vec3(.015,.022,.067)*n;
    rgb=mix(rgb,vec3(.30,.39,.55),over*.22);
    rgb+=vec3(.15,.042,-.012)*dusk;
   }else if(figure){
    // 밤에는 데크처럼 푸르게 어둡다(조금 덜 — 바닥에 묻히지 않게). 노을 · 흐림은 더하지 않고 곱해 물들인다(고른 색이 보이게).
    // v1.172.0 까지는 이 갈래가 없어 밤에도 사람 · 가구가 낮의 색 그대로였다.
    rgb*=mix(vec3(1.),${glVec(FIGURE.night)},n);
    rgb+=${glVec(FIGURE.lift)}*n;
    rgb*=mix(vec3(1.),${glVec(FIGURE.over)},over*${glNum(FIGURE.overcast)});
    rgb*=1.+${glVec(FIGURE.dusk)}*dusk;
   }
   if(deck){
    // 벽등은 벽에서 멀어질수록 약해진다. 난간이 꺾인 곳에서도 조명의 폭을 유지한다.
    float t=clamp((z-wallZ)/3.,0.,1.);
    float railT=clamp(1.-(railZ-z)/3.,0.,1.);
    float power=clamp(n*1.4+dusk*.52+over*.23,0.,1.);
    float center=mod(x+2.,4.)-2.;
    // 벽등이 바닥을 밝히는 둥근 빛. 비가 오면 아래의 비친 등과 합쳐 한 번에 단을 끊는다(따로 끊으면 두 겹으로 보인다).
    vec3 glow=vec3(.30,.17,.048)*exp(-center*center/(.45+1.15*t))*(1.-.9*t);
    vec2 cell=floor(vec2(x*13.,z*34.));
    float grain=rnd(cell);
    if(rain>.0){
     // 물웅덩이: 어둡고 비친 모습이 또렷하다. 젖은 널에도 아주 옅게 비친다. 빗방울 물결에 가끔 한 점씩 흔들린다.
     float pud=smoothstep(.56,.7,tlNoise(p.xz*.55+3.)),pudQ=step(.04+bay*.92,pud);
     rgb=mix(rgb,rgb*.76+vec3(.02,.03,.05),pudQ*.8);
     vec3 eye=eyeRay(dotPos),refl;
     float grainWet=tlWetGrain(p.xz);
     float wave=tlSplash(p+vec3(.3,0.,.7),1.2);
     // 물결이 지난 자리만 한 점 옮긴다. 한 줄 전체를 같은 폭으로 흔들지 않는다.
     float wob=pudQ*step(.1,wave)*sign(grainWet-.6);
     float got=mirrorAt(p,eye,vec2(wob,0.),refl)*mix(.10,.57,pudQ)*(.67+.33*grainWet);
     refl=refl*mix(vec3(.8,.84,.92),vec3(.5,.56,.78),n)+vec3(.01,.015,.03);
     rgb=mix(rgb,refl,got);
     // 젖은 바닥에 비친 벽등: 물 위에서는 덜 퍼지고 더 또렷하게 비친다. 가끔 빗방울이 불빛을 받아 반짝인다.
     float gl=lampGlint(p,eye,wallZ)*grainWet;
     glow=glow*(1.-.4*pud)+vec3(.40,.27,.12)*gl*(.7+.6*pud);
     if(rnd(cell+floor(seconds*5.)*1.7)>.993)rgb+=vec3(.26,.2,.12)*power*min(gl*1.6,1.);
     rgb+=tlBand(glow*power,bay,5.);
     rgb=mix(rgb,vec3(.8,.87,.98),.55*tlSplash(p,2.6));
     if(pud>.5)rgb=mix(rgb,vec3(.75,.84,.97),.36*wave);
    }else rgb+=tlBand(glow*power,bay,4.);
    if(snow>.0){
     float amount=max(smoothstep(.86,.995,railT),1.-smoothstep(.18,.60,min(sideDist,edgeDist.y)));
     rgb=mix(rgb,vec3(.87,.94,.98)-n*.15,clamp(.36+grain*.18+(amount+grain-1.01)*2.5*amount,0.,.93));
     if(grain>.975)rgb+=vec3(.32);
     vec2 footprint=local/deckRect.zw;
     vec4 mark=texture2D(snowSteps,vec2(footprint.x,1.-footprint.y));
     rgb=mix(rgb,mix(vec3(.32,.36,.49),vec3(.97,.99,1.),mark.r)-n*.13,mark.a);
    }
    // 데크에 내려앉은 꽃잎 · 낙엽: 손바닥만 한 칸(17 × 9cm)마다 드문드문, 칸 안의 둥근 자리만 — 널의 작은 칸 크기면 중간 줌에서 점 하나도 안 됐다.
    vec2 leafAt=vec2(x*6.,z*11.),leafCell=floor(leafAt),leafIn=(fract(leafAt)-.5)*vec2(1.,1.5);
    if(fall>0.&&rnd(leafCell*1.31+7.)>.968&&dot(leafIn,leafIn)<.2){
     float h=rnd(leafCell+2.);
     vec3 pc=fall<1.5?mix(vec3(1.,.78,.85),vec3(1.,.93,.95),h):h<.4?vec3(.86,.36,.18):h<.75?vec3(.93,.56,.2):vec3(.93,.78,.3);
     rgb=mix(rgb,pc*mix(vec3(1.),vec3(.5,.56,.82),n),.85);
    }
   }
   if(wall && p.y>.0) {
    // 벽등: 갓 아래로 벽을 쓸어내리는 빛과 또렷한 등 한 점(바닥에 비친 등의 주인이 보이게).
    float sx=mod(x+2.,4.)-2.;
    float light=length(vec2(sx,p.y-${LAMP_Y}));
    float power=clamp(n*1.5+dusk*.8+over*.1,0.,1.);
    float wash=exp(-sx*sx/(.04+max(${LAMP_Y}-p.y,0.)*.22))*smoothstep(1.4,${LAMP_Y},p.y)*step(p.y,${LAMP_Y});
    rgb+=tlBand(vec3(1.,.7,.32)*power*(.42*exp(-4.*light)+.22*wash),bay,6.);
    if(abs(sx)<.2&&abs(p.y-${LAMP_Y})<.07)rgb=mix(rgb,vec3(.2,.17,.15),.8);
    if(abs(sx)<.14&&abs(p.y-${LAMP_Y}+.01)<.045)rgb=mix(rgb,vec3(1.,.91,.65),power);
   }
   if(snow>.0 && ((rail&&p.y>.835)||(p.y>2.98&&sill)))rgb=mix(rgb,vec3(.9,.95,1.),.88);
   if(above){
    // 밤: 데크 위의 사람 · 화분 · 가구도 벽등 빛을 받는다. 등 아래에 서면 고른 색이 따뜻하게 살아나고, 등 사이 · 난간 쪽은 어둡게 남는다.
    // 등(벽에서 4칸마다, 높이 ${LAMP_Y})은 가까운 셋을 더하고 다섯 단으로 끊는다. 난간은 예전처럼 가까운 등 하나만 곱한다.
    if(!deck&&!wall&&p.y>0.&&p.y<2.6){
     float power=clamp(n*${glNum(LAMP.night)}+dusk*${glNum(LAMP.dusk)}+over*${glNum(LAMP.over)},0.,1.);
     float lx=x-(mod(x+2.,4.)-2.);
     if(figure){
      float f=0.;
      for(int k=-1;k<=1;k++){float g=clamp((${glNum(LAMP.far)}-length(p-vec3(lx+float(k)*4.,${LAMP_Y},wallZ+.2)))/${glNum(LAMP.wide)},0.,1.);f+=g*g;}
      rgb+=albedo*tlBand(${glVec(LAMP.color)}*min(f,1.)*${glNum(LAMP.power)}*power,bay,${glNum(LAMP.bands)});
     }else if(p.y>.04){
      float f=max(0.,1.-length(p-vec3(lx,${LAMP_Y},wallZ+.2))/3.4);
      rgb*=1.+tlBand(vec3(1.,.62,.3)*f*f*power,bay,5.)*1.2;
     }
    }
    // 해 · 달빛: 데크 · 벽은 빛 쪽을 보는 만큼, 난간은 거의 늘 볕을 받는다. 우리 건물 · 이웃이 드리운 그림자(그림자 지도),
    // 난간의 그림자(빛이 난간 쪽에서 올 때 — 빛의 방향으로 바로 잰다), 구름 그림자 속은 볕이 없다.
    if(tlSun.w>0.){
     vec3 s=tlSun.xyz,nrm=deck?vec3(0.,1.,0.):wall?vec3(0.,0.,1.):s*.6;
     if(figure){
      // 사람 · 화분 · 가구: 볕에서는 고른 색 그대로(해 · 달의 빛깔만 아주 조금), 그림자 · 구름 그림자 속은 조금 어둡고 푸르게.
      // 바닥처럼 볕에 1.4배를 곱하면 고른 색이 바랬다(v1.172.0 까지 — 기본 캐릭터의 피부 #f1c9a5 가 #fff1d7, 옷 #6c5ce7 이 #8172ff).
      float lit=1.-max(tlShadow(p,bay),tlCast(p,nrm));
      rgb*=mix(vec3(1.),mix(${glVec(FIGURE.shade)},vec3(${glNum(FIGURE.sunlit)})+${glNum(FIGURE.sunColor)}*tlSunColor,lit),tlSun.w);
     }else{
      float k=deck||wall?max(dot(nrm,s),0.):.45+.55*max(s.y,0.);
      if(deck&&s.z>.02&&s.y>.02){
       float tt=(railZ-z)/s.z,h=tt*s.y,hx=x+tt*s.x;
       if(h>0.&&h<${RAIL_H}){
        float bar=max(step(${RAIL_H}-.125,h),step(h,.095));
        float bars=glassRail>.5?lineStamp(fract(hx*.5+.5)-.5,.016):lineStamp(fract(hx*4.)-.5,.09);
        k*=1.-max(bar,bars);
       }
      }
      rgb=tlDirect(rgb,p,nrm,k,bay);
     }
    }
    rgb+=vec3(.7,.75,1.)*tlMisc.x*.25;
   }
  }
  // 테라스에서도 방구 불 · 라이터가 둘레를 비춘다(비 · 눈 · 안개는 그 위에).
  if(fireGlowCount>0.)rgb=fireGlowLit(rgb,src.rgb,src.a,dotPos);
  rgb=terraceWeatherAt(rgb,dotPos,bay);
  gl_FragColor=vec4(rgb,src.a);
 }
`;

function paintMap(w:number,h:number) {
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d')!;ctx.imageSmoothingEnabled=false;
 const map=new CanvasTexture(canvas);map.minFilter=map.magFilter=NearestFilter;map.generateMipmaps=false;
 return {ctx,map};
}
function paintStreet(c:CanvasRenderingContext2D,t:TerraceTone,seogyo:boolean) {
 const {tint,l,snow}=t;
 const box=(x:number,y:number,w:number,h:number,col:string)=>{c.fillStyle=col;c.fillRect(x,y,w,h);};
 // 회색 타일 보도. 앞(난간 너머)은 와우산로23길 — 빨간 포장의 좁은 일방통행 골목이고, 뒤(건물 뒤)는 회색 아스팔트 길이다.
 box(0,0,1024,512,tint('#8f8c94'));
 for(let i=0;i<512;i+=16)for(let j=0;j<1024;j+=16){
   const side=i<224?i%144<110:(512-i)%144<110;
   box(j,i,15,15,tint(side?'#b3afb0':'#a6a3a8'));
 }
 for(const a of [132,300]){
  const front=a===300;
  box(0,a,1024,80,tint(front?'#a4625d':'#58586c'));
  // 서교동의 앞길은 보도와 교차로를 포함한 경사 지형 한 장으로 교체한다.
  if(front&&seogyo)continue;
  if(front)for(let i=0;i<80;i+=10)for(let j=(i/10%2)*12;j<1024;j+=24)box(j,a+i,23,9,tint('#ad6a64'));
  if(!front||!seogyo){box(0,a,1024,2,tint('#e1d4bb'));box(0,a+78,1024,2,tint('#ddd4bd'));}
  if(!front||!seogyo)for(const j of front?[3,4,75,76]:[4,75])box(0,a+j,1024,1,tint('#ffd17a'));
  if(!front)for(let j=0;j<1024;j+=28)box(j,a+40,13,1,tint('#fbf0d9'));
  for(let j=8;j<1024;j+=88){
    box(j,a+2,8,3,tint('#333748'));box(j,a+75,8,3,tint('#303642'));
    if(snow){box(j,a+5,37,2,'#d8e5ee');box(j+28,a+73,54,3,'#d8e5ee');}
    // 등 아래 빛: 번진 원이 아니라 도트로 찍은 두 겹의 납작한 원(바깥은 옅게, 안은 조금 더).
    if(!t.wet&&l>.01&&!(seogyo&&front)){c.fillStyle='#ffd37a';for(const [R,k] of [[26,.17],[14,.2]] as const){
      c.globalAlpha=l*k;
      for(let dy=-R;dy<=R;dy+=2){const w=Math.round(R*Math.sqrt(1-(dy/R)**2));c.fillRect(j-w,a+16+dy,w*2,2);}
    }c.globalAlpha=1;}
  }
 }
 // 뒷길에만 건널목이 있다.
 for(const j of [188,766])for(let k=8;k<76;k+=6)box(j,132+k,18,3,tint('#eee6cf'));
}
// 건물 뒷면(테라스 쪽에서 실내를 비우고 볼 때만 보인다): 콘크리트와 작은 창.
function mkRear(c:CanvasRenderingContext2D,t:TerraceTone) {
 const {tint,l}=t;
 const r=(x:number,y:number,w:number,h:number,color:string)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
 r(0,0,1088,192,tint('#aeaaa2'));
 for(let x=0;x<1088;x+=64)r(x,0,1,192,tint('#a09c94'));
 for(const y of [0,96]){r(0,y,1088,6,tint('#99958d'));r(0,y+6,1088,1,tint('#85817a'));}
 for(const y of [24,120])for(let k=0;k<11;k++){
   const x=40+k*96;
   r(x,y,44,40,tint('#2f3542'));r(x+21,y,2,40,tint('#8a8f98'));
   if((k*3+y)%7<3){c.globalAlpha=.65*l;r(x+2,y+2,40,36,'#f3c98d');c.globalAlpha=1;}
 }
}
// 테라스 아래 두 층 — 우리 건물(MK크리에이티브)의 노출 콘크리트 벽. 2층은 유리 난간 발코니, 1층은 만화 · 굿즈 가게(아키바코믹스)와 뽑기 기계다.
function mkFacade(c:CanvasRenderingContext2D,t:TerraceTone) {
 const {tint,l}=t;
 const r=(x:number,y:number,w:number,h:number,color:string)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
 r(0,0,1088,192,tint('#b9b5ad'));
 for(let x=0;x<1088;x+=64)r(x,0,1,192,tint('#a8a49b'));
 for(let y=0;y<192;y+=32)r(0,y,1088,1,tint('#aaa69d'));
 for(let x=16;x<1088;x+=32)for(let y=8;y<192;y+=16)r(x,y,2,2,tint('#8f8b84'));
 for(const y of [0,96]){r(0,y,1088,6,tint('#a19d95'));r(0,y+6,1088,1,tint('#8b877f'));}
 // 2층: 어두운 유리벽과 유리 난간
 r(64,14,960,74,tint('#3e4a5b'));
 for(let x=64;x<=1024;x+=48)r(x,14,3,74,tint('#2c3340'));
 for(let k=0;k<20;k++){
   const x=64+k*48;
   if([1,2,5,6,9,13,14,17].includes(k)){c.globalAlpha=.6*l;r(x+3,16,45,70,'#f0c487');c.globalAlpha=1;}
   r(x+8,20,6,60,'#ffffff10');
 }
 c.globalAlpha=.55;r(56,52,976,36,tint('#a9cddd'));c.globalAlpha=1;
 r(56,50,976,3,tint('#d6dde2'));r(56,86,976,2,tint('#7d8994'));
 for(let x=56;x<1032;x+=61)r(x,52,2,36,tint('#c4ccd2'));
 // 1층: 아키바코믹스 가게
 const shopL=96,shopR=760;
 r(shopL,104,shopR-shopL,16,'#22232b');
 c.font='bold 12px sans-serif';c.textBaseline='top';
 c.fillStyle=l>.3?'#ffe36a':tint('#f2d34c');c.fillText('아키바코믹스',shopL+14,106);
 c.fillStyle=tint('#e7e3da');c.fillText('AKIBA COMICS',shopL+120,106);
 r(shopL,120,shopR-shopL,72,tint('#2e3039'));
 r(shopL+4,124,shopR-shopL-8,66,tint('#55606f'));
 c.globalAlpha=.25+.55*l;r(shopL+4,124,shopR-shopL-8,66,'#ffd9a0');c.globalAlpha=1;
 const posters=['#ff6f9f','#ffd64a','#56c6ff','#a37bff','#ff8a3d','#4fe0a8','#f4f1ea'];
 for(let k=0;k<18;k++){
   const x=shopL+10+k*34+(k%3)*2,y=128+(k%2)*6;
   r(x,y,22,30,tint(posters[k%posters.length]));r(x+3,y+4,16,3,tint('#2b2b36'));r(x+3,y+20,12,2,tint('#2b2b36'));
 }
 for(let x=shopL+4;x<shopR-4;x+=83)r(x,124,3,66,tint('#2a2c35'));
 // 가게 앞 뽑기 기계
 const caps=['#e8486a','#3fa9f5','#f6c945','#6ad08f','#b07cf0'];
 for(let k=0;k<9;k++){
   const x=shopL+380+k*20;
   r(x,160,17,32,tint(caps[k%caps.length]));r(x+2,164,13,12,'#e9f4ff');
   for(let d=0;d<4;d++)r(x+3+(d%2)*6,166+Math.floor(d/2)*5,4,4,caps[(k+d+1)%caps.length]);
   r(x+6,180,5,5,tint('#2a2a33'));
 }
 // 건물 입구
 r(820,108,64,84,tint('#3a4250'));c.globalAlpha=.3+.4*l;r(824,112,56,80,'#ffe6b8');c.globalAlpha=1;
 r(851,112,2,80,tint('#2a2f39'));
 r(900,124,52,40,tint('#d9d4ca'));c.fillStyle=tint('#3a3a44');c.font='bold 9px sans-serif';c.fillText('MK',914,128);c.fillText('CREATIVE',904,142);
}

export class OfficeTerrace {
 private rooms:OfficeGrid['rooms']|null=null;
 private view:number|null=null;
 private seogyo=terraceStreetStudy();
 setDeck(grid:OfficeGrid,spaces:OfficeSpaces,view:number|null) {
  const street=terraceStreetStudy();
  const layoutChanged=this.rooms!==grid.rooms||this.view!==view;
  if(!layoutChanged&&street===this.seogyo)return;
  if(this.seogyo!==street){this.key='';this.seogyo=street;}
  this.rooms=grid.rooms;this.view=view;
  const deck=buildTerraceDeck(grid,spaces,view);
  if(!deck)return;
  const midX=deck.x0+deck.w/2,midZ=deck.z0+deck.d/2;
  const scaleZ=this.block.scale.z;
  const base=grid.rooms.flatMap((room,i)=>spaces.ofRoom[i]===view?room.rects:[])
    .reduce((a,b)=>a.w*a.d>=b.w*b.d?a:b);
  const inside=grid.rooms.flatMap((room,i)=>spaces.ofRoom[i]===view?[]:room.rects);
  // 배경만 바뀔 때 행인의 위치와 눈 위 발자국, 데크와 옥상은 그대로 둔다.
  if(layoutChanged){
    const {deckEdges,deckRect,snowSteps}=this.uniforms;
    deckEdges.value?.dispose();
    const texture=new DataTexture(deck.data,deck.width,deck.height);
    texture.needsUpdate=true;
    deckEdges.value=texture;
    deckRect.value.set(deck.x0,deck.z0,deck.w,deck.d);
    this.pedestrians.setDeck(deck);
    // 앞뒤 보도와 자동차·가로수를 새 외곽선 너머로 함께 옮긴다.
    this.block.position.set(midX-4,0,midZ-12*scaleZ);
    this.roadOffset=(deck.d-TERRACE_DEPTH)/2/scaleZ;
    this.trees.position.z=this.roadOffset;
    // 길 한가운데만 늘려 양쪽의 차선과 보도 폭은 유지한다.
    const pos=this.plane.getAttribute('position'),uv=this.plane.getAttribute('uv');
    for(let i=0;i<pos.count;i++){
      const y=(uv.getY(i)-.5)*48;
      pos.setY(i,y+Math.sign(y)*this.roadOffset*Math.min(1,Math.abs(y)/3));
    }
    pos.needsUpdate=true;this.plane.computeBoundingSphere();
    // 건물은 가장 넓은 원래 바닥 아래에 둔다. 짧은 돌출부가 하층 전체를 앞으로 밀지 않는다.
    this.face.position.set(4+base.x+base.w/2-midX,-2.84,12+(base.z+base.d/2-midZ)/scaleZ);
    this.face.scale.set(base.w,5.52,Math.max(.4,base.d-1.2)/scaleZ);
    snowSteps.value=this.pedestrians.steps.map;
    this.buildRoof(inside,deck);
  }
  // 길 건너 줄과 양옆 이웃: 건너편 보도 끝(길 모형 23.6 + 보도)과 하층 정면에 맞춘다.
  const ox0=Math.min(base.x,deck.x0,...inside.map(r=>r.x)),ox1=Math.max(base.x+base.w,deck.x0+deck.w,...inside.map(r=>r.x+r.w));
  // 도로·입면·골목을 하나의 좌표계로 유지한다. 사무실과 걸을 수 있는 바닥은 바꾸지 않는다.
  const compression=street?streetDepth:1;
  const town=this.town.group;
  town.scale.z=compression;
  town.position.z=(deck.z0+deck.d)*(1-compression);
  const farZ=this.frontZ,nearZ=base.z+base.d-.6;
  this.roadMat.uniforms.junctionZ.value=street?farZ+streetStart*compression:1e6;
  this.streetScope.value.set(street?1:0,midX-54,farZ+48*compression,0);
  // 모형을 바꿀 때만 분기 입구·횡단보도·내리막에 있던 기본 배치의 가로수와 등주를 비운다.
  for(const part of this.trees.children){
    const x=part.position.x-4;
    part.visible=!street||x>=-15&&Math.abs(x+10.7)>2.42&&(x<19.5||x>27.15);
  }
  const back=Math.min(nearZ-14,...inside.map(r=>r.z),base.z);
  this.town.place(midX,this.streetLocalZ(farZ),this.streetLocalZ(nearZ),ox0,ox1,this.streetLocalZ(back));
  if(this.key&&this.tone)this.town.paint(this.tone,readWeather().minutes);
  // 모형의 바깥 테두리(골목 · 우리 건물 · 이웃 · 길 건너 줄). 먼 풍경의 지평선은 보는 쪽의 이 테두리에 붙는다.
  this.extent={x0:Math.min(midX-54,ox0-34),x1:Math.max(midX+(street?75:48),ox1+33),z0:back,z1:farZ+(street?48*compression:9)};
  // 모형 둘레의 동네: 옆 블록 줄은 앞 골목(빨간 포장)의 선에서 시작한다.
  if(this.depth===terraceDepthEnabled()){
   this.carpet.place(this.extent,this.streetWorldZ(this.block.position.z+(19.9+this.roadOffset)*scaleZ),street?midX:undefined);
   if(this.key&&this.tone)this.carpet.paint(this.tone);
  }
  this.lightUp();
 }
 /** 골목 · 옥상의 빛 없는 재질에 바깥의 빛을 끼우고(불빛 · 전구는 빼고), 밤에 둘레를 비추는 자리를 모은다. */
 private lightUp(){
  const glow=new Set<unknown>([this.roofLamp,this.roofBulb,this.lookup.get('#ffe4a4'),this.lookup.get('#fff5a3'),...this.town.glowing()]);
  const lights=terraceLightUniformsOf(this.uniforms);
  this.back.updateMatrixWorld(true);
  const lamps:Vector3[]=[];
  this.back.traverse(o=>{
   if(o===this.outlook.mesh||!(o instanceof Mesh))return;
   for(const m of Array.isArray(o.material)?o.material:[o.material])if(m instanceof MeshBasicMaterial&&!glow.has(m)&&m.depthWrite)litTerrace(m,lights);
   if(o.visible&&o.material===this.lookup.get('#ffe4a4'))lamps.push(o.getWorldPosition(new Vector3()).add(new Vector3(0,-.15,0)));
  });
  // 그림자를 드리우는 모형의 크기(모형의 테두리 안만 — 큰 바닥 판이 지도를 넓히지 않게).
  const box=this.casters.makeEmpty();
  for(const g of [this.block,this.roof,this.town.group])if(g.visible)box.expandByObject(g);
  const e=this.extent;
  box.min.set(Math.max(box.min.x,e.x0-6),Math.max(box.min.y,STREET_Y-(this.seogyo?2.2:1)),Math.max(box.min.z,e.z0-6));
  box.max.set(Math.min(box.max.x,e.x1+6),Math.min(box.max.y,60),Math.min(box.max.z,e.z1+6));
  this.shadowDirty=true;
  this.spots=[
   ...lamps.map(p=>({p,kind:'lamp' as const,color:[1,.8,.52] as Rgb,reach:6.5,gain:1,street:true})),
   ...this.town.lightSpots().map(s=>({p:new Vector3(s.x,s.y,this.streetWorldZ(s.z)),kind:s.kind,color:rgbOf(s.hue),reach:s.kind==='lamp'?6.5:4.8,gain:1,street:s.kind==='lamp',shop:s.shop})),
   ...this.roofLights.map(r=>({p:r.p,kind:'roof' as const,color:[1,.78,.45] as Rgb,reach:r.reach,gain:r.gain,street:false})),
  ];
  // 골목의 행인도 밤에 가로등 밑을 지날 때 그 빛을 받는다.
  this.pedestrians.setLamps(this.spots.filter(s=>s.kind==='lamp').map(s=>s.p));
 }
 private spots:{p:Vector3;kind:'lamp'|'shop'|'roof';color:Rgb;reach:number;gain:number;street:boolean;shop?:{open:[number,number];sunday?:boolean;neon?:boolean}}[]=[];
 private roofLights:{p:Vector3;reach:number;gain:number}[]=[];
 /** 옥상이 있나(실내가 있는 테라스). 정면에서는 벽 뒤를 치우므로 옥상도 감춘다. */
 private roofOn=false;
 private shadowAt=new Vector2();
 private lastRun=NaN;
 /** 장마다: 해 · 구름 그림자 · 번개 · 안개와 밤의 불빛(차는 달리므로 장마다 자리를 다시 잰다). */
 private shine(renderer:WebGLRenderer,tone:TerraceTone,minutes:number,theta:number,focus:{x:number;z:number},t:number){
  const u=this.uniforms,L=this.outlook.light,n=tone.n;
  // 해가 지면 달이 그 자리를 잇는다: 보름일수록 · 높이 뜰수록 밝고 푸른 빛, 그림자도 달 반대쪽으로 진다.
  const sunK=ss(-1,8,L.e)*(1-tone.over*.85)*(1-L.cover*.72)*(tone.storm?.12:tone.wet||tone.snow?.3:tone.fog?.4:1)*(1-n);
  const moonK=L.moonLit*ss(.4,.9,n)*.5*(tone.storm?.15:tone.wet||tone.snow?.4:tone.fog?.35:1);
  const moon=moonK>sunK;
  const e=terraceShadeElevation(moon?L.moonE:L.e)*Math.PI/180,phi=((moon?L.moonAz:L.az)-153)*Math.PI/180;
  u.tlSun.value.set(Math.cos(e)*Math.cos(phi),Math.sin(e),Math.cos(e)*Math.sin(phi),moon?moonK:sunK);
  if(moon)u.tlSunColor.value.set(.6,.72,1);else u.tlSunColor.value.set(L.sunColor[0],L.sunColor[1],L.sunColor[2]);
  this.castShadows(renderer,u.tlSun.value.w>.01&&e>.02);
  // 구름 그림자는 하늘의 구름과 같은 바람으로, 화면에서 구름이 흐르는 쪽(왼쪽)으로 흐른다.
  const run=L.run,step=Number.isFinite(this.lastRun)&&Math.abs(run-this.lastRun)<200?run-this.lastRun:0;
  this.lastRun=run;
  this.shadowAt.x+=Math.cos(theta)*step*.35;this.shadowAt.y-=Math.sin(theta)*step*.35;
  this.shadowAt.set(this.shadowAt.x%256,this.shadowAt.y%256);
  // z: 그림자를 드리우는 구름의 몫(맑으면 열에 넷, 흐리면 여섯, 비 · 눈이면 거의 모두).
  u.tlCloud.value.set(this.shadowAt.x,this.shadowAt.y,tone.storm?.98:tone.wet?.95:tone.snow?.82:tone.over>.4?.62:.42,L.wind);
  u.tlMisc.value.set(L.flash,tone.wet?1:0,t%600,n);
  // 안개는 1 을 넘겨 '가까이서부터 짙게'를 알린다(terraceLight.ts 의 안개).
  u.tlFog.value.set(L.haze[0],L.haze[1],L.haze[2],tone.fog?1.8:tone.storm?.65:tone.wet?.55:tone.snow?.5:tone.over*.3+.06+n*.1);
  u.tlFocus.value.set(focus.x,focus.z);
  // 밤의 불빛: 가로등 · 옥상 전구 줄 → 달리는 차의 전조등 → 문을 연 가게 앞(1층).
  const lamps=ss(.15,.45,n),cars=Math.max(ss(.2,.5,n),tone.wet||tone.fog?.7:0),shops=ss(.12,.45,n);
  const m=((minutes%1440)+1440)%1440,sunday=terraceWeekdayAt()===0;
  let c=0;
  const pos=u.tlLightPos.value,col=u.tlLightCol.value;
  const put=(x:number,y:number,z:number,reach:number,rgb:Rgb,power:number,shape:-1|0|1)=>{
   if(power<.01||c>=TERRACE_LIGHTS)return;
   pos[c].set(x,y,z,reach);col[c].set(rgb[0]*power,rgb[1]*power,rgb[2]*power,shape);c++;
  };
  for(const s of this.spots)if(s.kind!=='shop')put(s.p.x,s.p.y,s.p.z,s.reach,s.color,lamps*s.gain*(s.kind==='roof'?.85:1),s.street?1:0);
  // 차의 전조등: 차 앞쪽에 길(x)을 따라 길쭉한 빛 — 동그란 빛 웅덩이로 두면 먼 줌에서 분홍 원(블롭)으로 보였다.
  if(cars>.01)for(const g of this.vehicles){
   if(!g.visible)continue;
   g.updateWorldMatrix(true,false);
   const v=g.localToWorld(this.probe.set(4.2,.3,0));
   const rear=u.tlCut.value;
   const bounds=this.streetScope.value;
   const edge=this.seogyo?ss(2,7,g.position.x+50)*ss(2,6,bounds.z-g.matrixWorld.elements[14]):1;
   put(v.x,v.y+.35,v.z,4,[1,.94,.78],cars*.9*(v.z<rear.x?1-rear.z:1)*edge,1);
  }
  for(const s of this.spots){
   if(s.kind!=='shop'||!s.shop)continue;
   const [a,b]=s.shop.open,open=(m>=a&&m<b)||(b>1440&&m<b-1440);
   if(!open||(s.shop.sunday===false&&sunday))continue;
   put(s.p.x,s.p.y,s.p.z,s.reach,s.color,shops*(s.shop.neon?.5:.58),-1);
  }
  u.tlLightCount.value=c;
  indexTerraceLights(u,readOfficeRenderSettings().optimized);
 }
 private probe=new Vector3();
 private veranda?: ReturnType<typeof createVeranda>;
 private streetWorldZ(z:number){return this.town.group.position.z+z*this.town.group.scale.z;}
 private streetLocalZ(z:number){return (z-this.town.group.position.z)/this.town.group.scale.z;}
 get frontZ(){return this.streetWorldZ(this.block.position.z+(26.2+this.roadOffset)*this.block.scale.z);}
 private extent={x0:-40,x1:60,z0:-10,z1:30};
 // ─── 해 · 달 그림자 지도 ─── 빛 쪽에서 내려다본 골목 · 옥상 · 이웃의 깊이. 빛이 0.25° 넘게 움직이거나 모형이 바뀔 때만 다시 그린다.
 private shadowTarget=new WebGLRenderTarget(SHADOW_SIZE,SHADOW_SIZE,{format:RedFormat,depthTexture:new DepthTexture(SHADOW_SIZE,SHADOW_SIZE,UnsignedShortType)});
 private shadowCam=new OrthographicCamera();
 private shadowDepth=new MeshDepthMaterial({side:DoubleSide});
 private shadowFrom=new Vector3();
 private shadowDirty=true;
 private casters=new Box3();
 private castShadows(renderer:WebGLRenderer,on:boolean){
  const u=this.uniforms;
  if(!on){u.tlShade.value.x=0;return;}
  const s=this.probe.set(u.tlSun.value.x,u.tlSun.value.y,u.tlSun.value.z).normalize();
  u.tlShade.value.x=1;
  if(!this.shadowDirty&&this.shadowFrom.angleTo(s)<.0044)return;
  this.shadowDirty=false;this.shadowFrom.copy(s);
  const box=this.casters,cam=this.shadowCam,c=box.getCenter(new Vector3()),r=box.getSize(new Vector3()).length();
  cam.position.copy(c).addScaledVector(s,r);
  cam.up.set(0,Math.abs(s.y)>.98?0:1,Math.abs(s.y)>.98?1:0);
  cam.lookAt(c);cam.updateMatrixWorld();
  // 모형의 여덟 모서리가 모두 들어오게 틀을 맞춘다.
  const lo=new Vector3(Infinity,Infinity,Infinity),hi=new Vector3(-Infinity,-Infinity,-Infinity),v=new Vector3();
  for(let i=0;i<8;i++){
   v.set(i&1?box.max.x:box.min.x,i&2?box.max.y:box.min.y,i&4?box.max.z:box.min.z).applyMatrix4(cam.matrixWorldInverse);
   lo.min(v);hi.max(v);
  }
  cam.left=lo.x;cam.right=hi.x;cam.bottom=lo.y;cam.top=hi.y;cam.near=-hi.z-1;cam.far=-lo.z+1;
  cam.updateProjectionMatrix();
  u.tlShadowMatrix.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
  // 깊이의 여유 · 면에서 띄우는 거리: 지도 한 점의 크기만큼(여드름 같은 얼룩이 생기지 않게, 그림자가 떠 보이지 않게).
  const texel=Math.max(hi.x-lo.x,hi.y-lo.y)/SHADOW_SIZE;
  u.tlShade.value.set(1,(.04+texel)/(cam.far-cam.near),texel*1.5,0);
  // 그림자를 드리우는 것은 단단한 것만: 먼 풍경 · 행인 · 달리는 차 · 반투명 · 선(전깃줄)은 뺀다.
  const hidden:Object3D[]=[];
  const hide=(o:Object3D)=>{if(o.visible){o.visible=false;hidden.push(o);}};
  hide(this.outlook.mesh);hide(this.pedestrians.group);hide(this.carpet.group);for(const g of this.vehicles)hide(g);
  this.back.traverse(o=>{
   if(!o.visible)return;
   if(o instanceof Line||o instanceof Points||o instanceof Sprite)hide(o);
   else if(o instanceof Mesh){const m=Array.isArray(o.material)?o.material[0]:o.material;if(m.transparent||!m.depthWrite)hide(o);}
  });
  // 정면에서 감춘 옥상도 우리 건물이므로 그림자는 드리운다.
  const roofWas=this.roof.visible;this.roof.visible=this.roofOn;
  const before=renderer.getRenderTarget(),override=this.back.overrideMaterial,bg=this.back.background;
  this.back.overrideMaterial=this.shadowDepth;this.back.background=null;
  const standBack=this.town.showAll();
  renderer.setRenderTarget(this.shadowTarget);renderer.clear(true,true,false);
  renderer.render(this.back,cam);
  standBack();this.roof.visible=roofWas;
  renderer.setRenderTarget(before);
  this.back.overrideMaterial=override;this.back.background=bg;
  for(const o of hidden)o.visible=true;
  u.tlShadowMap.value=this.shadowTarget.depthTexture;
 }
 /**
  * 테라스를 보는 동안 실내는 그리지 않는다. 그 자리를 우리 건물의 옥상(초록 방수 바닥 · 실외기 · 물탱크 · 계단실)으로 덮어,
  * 실내 너머로 건물 뒤의 길과 행인이 비쳐 보이지 않게 한다. 옥상 높이는 벽 높이다.
  */
 private buildRoof(inside:{x:number;z:number;w:number;d:number}[],deck:{x0:number;z0:number;w:number;d:number}){
  for(const child of [...this.roof.children])this.roof.remove(child);
  this.roofTop.map.dispose();
  this.roofOn=inside.length>0;
  if(!this.roofOn){this.roof.visible=false;return;}
  this.roof.visible=true;
  const x0=Math.min(deck.x0,...inside.map(r=>r.x))-.5,x1=Math.max(deck.x0+deck.w,...inside.map(r=>r.x+r.w))+.5;
  const z0=Math.min(...inside.map(r=>r.z))-.5,z1=deck.z0;
  const w=x1-x0,d=z1-z0,top=OFFICE_WALL_HEIGHT+.02,h=top-STREET_Y;
  // 바닥 그림: 한 칸에 8점. 초록 우레탄 방수, 이음매, 배수구, 가장자리의 난간벽.
  this.roofTop=paintMap(Math.max(8,Math.round(w*8)),Math.max(8,Math.round(d*8)));
  const roofMat=this.roofParts.get('top')??new MeshBasicMaterial();
  roofMat.defines={...roofMat.defines,TL_RAIN_RECEIVER:1};
  roofMat.map=this.roofTop.map;roofMat.needsUpdate=true;this.roofParts.set('top',roofMat);
  const wall=this.roofMat('#a9a49a');
  const slab=new Mesh(this.unit,[wall,wall,roofMat,wall,wall,wall]);
  slab.scale.set(w,h,d);slab.position.set((x0+x1)/2,STREET_Y+h/2,(z0+z1)/2);this.roof.add(slab);
  const put=(x:number,y:number,z:number,bw:number,bh:number,bd:number,color:string)=>{
   const m=new Mesh(this.unit,this.roofMat(color));m.scale.set(bw,bh,bd);m.position.set(x,top+y+bh/2,z);this.roof.add(m);return m;
  };
  // 난간벽(가장자리 턱)
  put((x0+x1)/2,0,z0+.12,w,.35,.24,'#c9c4b9');
  put(x0+.12,0,(z0+z1)/2,.24,.35,d,'#c9c4b9');put(x1-.12,0,(z0+z1)/2,.24,.35,d,'#c9c4b9');
  // 뒤쪽 가장자리의 계단실(옥탑) · 물탱크 · 실외기 줄 · 환기관 · 스티로폼 텃밭. 벽(테라스) 쪽 3칸은 비워 둔다.
  const back=z0+1.6;
  put(x0+3.2,0,back+.6,3.2,2.3,2.6,'#ddd6c9');put(x0+3.2,2.3,back+.6,3.4,.15,2.8,'#b9b2a6');
  put(x0+2.6,0,back+1.92,.9,1.7,.06,'#4f9a6a');
  this.roofLamp.color.copy(officeColor('#c9c6bb'));
  {const m=new Mesh(this.unit,this.roofLamp);m.scale.set(.34,.14,.1);m.position.set(x0+2.6,top+1.86,back+1.97);this.roof.add(m);}
  // 안테나와 위성 접시
  put(x0+6,0,back-.4,.08,1.6,.08,'#8a8f98');put(x0+6,1.4,back-.4,.9,.05,.05,'#8a8f98');
  put(x0+5.2,0,back+1.4,.1,.5,.1,'#8a8f98');put(x0+5.2,.5,back+1.4,.55,.55,.12,'#e4e6ea');
  put(x0+8,0,back,1.8,.5,1.8,'#8d9096');put(x0+8,.5,back,1.6,1.5,1.6,'#3f77b9');put(x0+8,2,back,1.2,.12,1.2,'#355f97');
  for(let k=0;k<Math.min(8,Math.floor((w-16)/1.4));k++){
   const ax=x0+11+k*1.4;
   put(ax,0,back-.4,1.05,.75,.55,'#e7e3dc');put(ax,.12,back-.12,.7,.5,.04,'#5d636e');
  }
  for(const vx of [x1-4,x1-7.5])if(vx>x0+4){put(vx,0,back+.4,.22,1.2,.22,'#9aa0a8');put(vx,1.2,back+.4,.4,.14,.4,'#7e848c');}
  // 오른쪽 가장자리를 따라 스티로폼 텃밭(상추 · 고추)
  for(let k=0;k*1.3<d-6;k++){const pz=z0+2.2+k*1.3;put(x1-1.1,0,pz,.8,.4,1.1,'#f2f0ea');put(x1-1.1,.4,pz,.7,.18+(k%3)*.08,.95,k%2?'#5e9b55':'#7aa85a');}
  // 가운데: 기울여 놓은 태양광 판 두 줄
  if(w>18&&d>9)for(let row=0;row<2;row++)for(let k=0;k<Math.min(6,Math.floor((w-14)/1.9));k++){
   const m=put(x0+9+k*1.9,.25,z0+d*.4+row*2.2,1.7,.08,1.3,'#2c3a63');m.rotation.x=-.42;
   put(x0+9+k*1.9,0,z0+d*.4+row*2.2+.4,.08,.35,.08,'#8a8f98');
  }
  // 사람 사는 옥상: 평상과 파라솔 · 플라스틱 의자, 그 위로 늘어진 전구 줄(밤에 켜진다), 장독대, 빨래줄, 고무 대야 화분.
  this.roofSpots=[];this.roofAt={x0,z0};this.roofLights=[{p:new Vector3(x0+2.6,top+1.7,z0+1.6+2.4),reach:3.6,gain:1}];
  this.roofLine?.dispose();this.roofLine=null;
  const front=z1-3.2,panelEnd=w>18&&d>9?x0+9+(Math.min(6,Math.floor((w-14)/1.9))-1)*1.9+1:x0;
  if(w>14&&d>8&&(x1-10>panelEnd||d>=14)){
   const px=x1-8.5,pz=Math.min(front-1.4,z0+d*.66);
   put(px,0,pz,2.8,.32,2.1,'#b98a5a');put(px,.32,pz,2.9,.06,2.2,'#a97a4c');
   for(const [ox,oz] of [[-1.2,-.9],[1.2,-.9],[-1.2,.9],[1.2,.9]])put(px+ox,-.0,pz+oz,.12,.32,.12,'#7d5a3a');
   put(px+.4,.38,pz-.2,.7,.04,.5,'#e9e4d8');put(px+.2,.42,pz-.25,.18,.1,.18,'#3d6a4a');put(px+.6,.42,pz-.1,.14,.12,.14,'#e9e4d8');
   put(px+2,0,pz+.4,.08,2.3,.08,'#8a8f98');
   // 파라솔: 빨간 네모 위에 45° 돌린 흰 네모, 꼭지
   {const m=put(px+2,2.05,pz+.4,2.3,.1,2.3,'#d9534f');m.rotation.y=.3;}
   {const m=put(px+2,2.15,pz+.4,1.5,.1,1.5,'#f2efe6');m.rotation.y=.3+Math.PI/4;}
   put(px+2,2.25,pz+.4,.5,.1,.5,'#d9534f');
   for(const [ox,oz,col] of [[2.9,1.5,'#3f8fd6'],[1.1,1.8,'#4fa36a']] as const){put(px+ox,0,pz+oz,.5,.32,.5,col);put(px+ox,.32,pz+oz-.22,.5,.45,.06,col);}
   put(px+2,0,pz+1.6,.6,.42,.6,'#e9e4d8');
   this.roofSpots.push({x:px,z:pz,r:4.5});
   // 전구 줄: 계단실 모서리에서 파라솔 기둥까지 처지게 걸고 전구 열둘
   const from=new Vector3(x0+4.9,top+2.2,back+.6),to=new Vector3(px+2,top+2.15,pz+.4);
   const pts:number[]=[];
   for(let k=0;k<=24;k++){const t=k/24;pts.push(from.x+(to.x-from.x)*t,from.y+(to.y-from.y)*t-1.1*4*t*(1-t),from.z+(to.z-from.z)*t);}
   const geo=this.roofLine=new BufferGeometry();geo.setAttribute('position',new Float32BufferAttribute(pts,3));
   this.roof.add(new Line(geo,this.roofWire));
   for(let k=1;k<12;k++){const t=k/12,b=new Mesh(this.unit,this.roofBulb);b.scale.set(.16,.18,.16);
    b.position.set(from.x+(to.x-from.x)*t,from.y+(to.y-from.y)*t-1.1*4*t*(1-t)-.12,from.z+(to.z-from.z)*t);this.roof.add(b);
    // 전구마다 작은 빛(하나 걸러): 서로 겹쳐 줄을 따라 이어진 옅고 따뜻한 띠가 된다. 큰 빛 하나로 덩어리지지 않게.
    if(k%2===0)this.roofLights.push({p:b.position.clone(),reach:3,gain:1.1});}
  }
  if(w>20&&d>8){
   // 장독대: 낮은 돌 단 위의 항아리 여섯
   const jx=x0+4.2,jz=Math.min(front-1,z0+d*.72);
   put(jx,0,jz,3.4,.16,2.2,'#a7a39b');
   for(let k=0;k<6;k++){const ax=jx-1.1+(k%3)*1.1,az=jz-.5+Math.floor(k/3)*1,s=k===1||k===4?1.12:.9;
    put(ax,.16,az,.62*s,.62*s,.62*s,'#6b3f2a');put(ax,.16+.62*s,az,.46*s,.08,.46*s,'#4a2c1e');}
   this.roofSpots.push({x:jx,z:jz,r:0});
   // 빨래줄: 기둥 둘 사이에 색색의 빨래
   const lx=x0+w*.68,lz=Math.max(z0+2.6,z0+d*.3);
   put(lx-3,0,lz,.08,1.7,.08,'#8a8f98');put(lx+3,0,lz,.08,1.7,.08,'#8a8f98');put(lx,1.66,lz,6,.03,.03,'#d9d6cf');
   ['#e85d75','#f2f2f2','#4b7bd6','#f2c14e','#7fc8a9','#f2f2f2','#c96bd6'].forEach((col,k)=>{put(lx-2.5+k*.82,1.66-.62,lz,.5,.62-(k%3)*.1,.04,col);});
  }
  // 고무 대야 화분(앞쪽 가장자리를 따라 조금)
  const basins=Math.min(5,Math.floor(w/9));
  for(let k=0;k<basins;k++){const bx=x0+3+k*(w-6)/Math.max(1,basins-1),bz=front+.6;
   put(bx,0,bz,.85,.36,.85,'#c0392b');put(bx,.36,bz,.75,.22+(k%2)*.18,.75,k%2?'#5e9b55':'#4f8a4a');}
  this.paintRoof();
 }
 private roofSpots:{x:number;z:number;r:number}[]=[];
 private roofAt={x0:0,z0:0};
 private roofLine:BufferGeometry|null=null;
 private roofBulb=new MeshBasicMaterial({color:officeColor('#f3e6c4')});
 private roofWire=new LineBasicMaterial({color:officeColor('#3a3c46')});
 private paintRoof(){
  const t=this.tone;if(!t||!this.roofOn)return;
  const c=this.roofTop.ctx,W=c.canvas.width,H=c.canvas.height,tint=(h:string)=>t.tint(h,.65);
  const r=(x:number,y:number,w:number,h:number,col:string)=>{c.fillStyle=col;c.fillRect(x,y,w,h);};
  r(0,0,W,H,tint('#5f8f6d'));
  for(let y=0;y<H;y+=24)r(0,y,W,1,tint('#557f62'));
  for(let x=0;x<W;x+=48)r(x,0,1,H,tint('#557f62'));
  for(let k=0;k<W*H/900;k++){const x=(k*137)%W,y=(k*61)%H;r(x,y,3,2,tint(k%3?'#6a9a77':'#4f7a5c'));}
  for(let x=20;x<W;x+=96)r(x,H-10,6,4,tint('#3d4a44'));
  if(t.snow){c.globalAlpha=.85;r(0,0,W,H,'#e3ecf2');c.globalAlpha=1;}
  else if(t.wet){c.globalAlpha=.25;r(0,0,W,H,'#2a3a46');for(let k=0;k<W*H/5000;k++){const h=(n:number)=>{const v=Math.sin(k*12.9898+n*78.233)*43758.5453;return v-Math.floor(v);};
   // 물웅덩이: 옥상 바닥보다 어둡게 고인 자리(불빛은 바깥의 빛이 비춘다). 두 겹으로 둥글게.
   const x=h(1)*(W-30),y=h(2)*(H-14),w=14+h(3)*18,d=6+h(4)*6;c.globalAlpha=.22;r(x+2,y,w-4,d,'#16202a');r(x,y+2,w,d-4,'#16202a');}c.globalAlpha=1;}
  // 밤: 계단실 문 위 등과 실외기 줄의 작은 불이 옥상 바닥을 데운다.
  if(t.n>.2){
   const glow=(x:number,y:number,rad:number,a:number)=>{const g=c.createRadialGradient(x,y,0,x,y,rad);g.addColorStop(0,'#ffd79a');g.addColorStop(1,'#ffd79a00');c.globalAlpha=Math.min(1,t.n)*a;c.fillStyle=g;c.fillRect(x-rad,y-rad,rad*2,rad*2);c.globalAlpha=1;};
   // 계단실 등 · 전구 줄은 바깥의 빛(terraceLight)이 비춘다. 여기는 실외기의 작은 불만.
   for(let k=0;k<3;k++)glow((11+k*4)*8,1.6*8,18,.25);
  }
  this.roofBulb.color.copy(officeColor(t.n>.25?'#ffd27a':tint('#f3e6c4')));
  this.roofWire.color.copy(officeColor(tint('#3a3c46')));
  this.roofTop.map.needsUpdate=true;
  for(const [hex,m] of this.roofParts)if(hex!=='top')m.color.copy(officeColor(t.snow&&hex==='#c9c4b9'?'#e8eef2':tint(hex)));
  this.roofLamp.color.copy(officeColor(t.n>.3?'#ffe4a4':tint('#c9c6bb')));
 }
 private roofMat(hex:string){
  let m=this.roofParts.get(hex);
  if(!m){m=new MeshBasicMaterial({color:officeColor(this.tone?this.tone.tint(hex,.65):hex)});this.roofParts.set(hex,m);}
  return m;
 }
 private camera=new PerspectiveCamera();
 private back=new Scene();
 private block=new Group();
 private face:Mesh;
 private lookup=new Map<string,MeshBasicMaterial>();
 private trees=new Group();
 private crown=terraceCrown();
 private leaves=['#416554','#527969','#598363','#88a474'].map(color=>this.mat(color));
 private roof=new Group();
 private roofTop=paintMap(8,8);
 private roofParts=new Map<string,MeshBasicMaterial>();
 private roofLamp=new MeshBasicMaterial();
 private roadOffset=0;
 private pedestrians=new TerraceStreet();
 // 난간 너머의 360° 풍경(서교동 와우산로23길의 실제 방위 — terraceView.ts).
 private outlook=new TerraceView();
 private town=new TerraceTown();
 private carpet:TerraceCarpet;
 private depth=terraceDepthEnabled();
 private readonly streetPieces: Mesh[]=[];
 private readonly behind: Mesh[]=[];
 private readonly streetScope={value:new Vector4()};
 private readonly groundPoint=new Vector4();
 private street=paintMap(1024,512);
 private lower=paintMap(1088,192);
 private rear=paintMap(1088,192);
 private unit=new BoxGeometry(1,1,1);
 private vehicles:Group[]=[];
 private tone:TerraceTone|null=null;
 private key='';
 // 움직임 '최소'로 바뀐 때의 시각. 그동안 차 · 비와 눈 · 반짝임은 이 시각의 모습으로 서 있다.
 private still:number|null=null;
 private plane=new PlaneGeometry(96,48,1,16);
 private roadMat=new ShaderMaterial({
   defines:{TL_RAIN_RECEIVER:1},
   transparent:true,depthWrite:false,side:DoubleSide,uniforms:{road:{value:this.street.map},junctionZ:{value:1e6}},
   vertexShader:'varying vec2 p;varying vec3 tlW;void main(){p=uv;vec4 w=modelMatrix*vec4(position,1.);tlW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
   fragmentShader:`varying vec2 p;varying vec3 tlW;uniform sampler2D road;uniform float junctionZ;${TERRACE_LIGHT_GLSL}
    void main(){if(tlW.z>=junctionZ)discard;tlCutOut(tlW);vec4 col=texture2D(road,p);col.a=1.-smoothstep(.36,.49,abs(p.x-.5));col.rgb=terraceLit(col.rgb,tlW,vec3(0.,1.,0.),gl_FragCoord.xy);gl_FragColor=col;}`
 });
 private facade=new MeshBasicMaterial({map:this.lower.map});
 private rearFacade=new MeshBasicMaterial({map:this.rear.map});
 private mat(color:string) {
  let v=this.lookup.get(color);
  if(!v){
    v=new MeshBasicMaterial({color:officeColor(color),transparent:true});
    // 멀어질 때 가로수와 차를 인도에 닿는 점 기준으로 함께 흐리게 한다.
    v.onBeforeCompile=shader=>{
     // 차체와 전구, 길에 비친 전조등 모두 같은 시점에 사라진다.
     shader.uniforms.streetRear=this.uniforms.tlCut;
     shader.uniforms.streetScope=this.streetScope;
     shader.vertexShader='uniform vec4 streetRear,streetScope; varying float streetAlpha;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vec4 foot=modelMatrix*vec4(0.,0.,0.,1.);
      foot.y=${STREET_Y};
      vec4 ground=projectionMatrix*viewMatrix*foot;
      streetAlpha=1.-smoothstep(-.19,.015,ground.y/ground.w);
      if(streetScope.x>.5){
        streetAlpha=(1.-smoothstep(.56,.8,ground.y/ground.w))*smoothstep(2.7,7.,foot.x-streetScope.y)*smoothstep(2.5,6.,streetScope.z-foot.z);
      }
      if(foot.z<streetRear.x)streetAlpha*=1.-streetRear.z;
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
  this.carpet=new TerraceCarpet(terraceLightUniformsOf(uniforms));
  this.back.add(this.outlook.mesh,this.block,this.pedestrians.group,this.roof,this.town.group,this.carpet.group);
  this.block.add(this.trees);
  uniforms.snowSteps.value=this.pedestrians.steps.map;
  Object.assign(this.roadMat.uniforms,terraceLightUniformsOf(uniforms));
  const plane=new Mesh(this.plane,this.roadMat);
  plane.rotation.x=-Math.PI/2;plane.position.set(4,-5.65,12);plane.renderOrder=-10;this.block.add(plane);
  const slab=new MeshBasicMaterial({color:officeColor('#393b54')});
  this.lookup.set('#393b54',slab);
  const face=this.face=new Mesh(this.unit,[slab,slab,slab,slab,this.facade,this.rearFacade]);
  face.scale.set(34,5.52,(TERRACE_DEPTH-1.2)/scaleZ);face.position.set(4,-2.84,12);this.block.add(face);
  // 앞 골목(빨간 포장)에는 파란 1톤 트럭 · 승용차 · 배달 스쿠터가 한 방향으로, 뒷길에는 승용차 둘이 오간다.
  for(let k=0;k<7;k++){
   const g=new Group();
   if(k===2||k===4){
    const helmet=k===2?'#e9e6df':'#2b2b33';
    this.box(g,0,.34,0,1.05,.28,.32,k===2?'#d9d9dc':'#c94a3c');
    this.box(g,.42,.62,0,.12,.5,.1,'#3a3a46');
    this.box(g,-.12,.56,0,.48,.1,.3,'#2c2c36');
    for(const ax of [-1,1])this.box(g,ax*.38,.16,0,.3,.3,.12,'#292738');
    this.box(g,-.08,.92,0,.3,.5,.3,k===2?'#4a6fa5':'#2f7d55');
    this.box(g,-.02,1.32,0,.27,.27,.27,helmet);
    if(k===4)this.box(g,-.48,.88,0,.42,.4,.44,'#e2643c');
    this.box(g,.53,.5,0,.06,.12,.14,'#fff5a3');
   }else if(k===0){
    const blue='#3d6fc4';
    this.box(g,0,.2,0,3.3,.16,1.2,'#33343f');
    this.box(g,1.02,.72,0,1.2,1,1.24,blue);
    this.box(g,1.14,.95,0,1.0,.38,1.27,'#2f3446');
    this.box(g,-.62,.48,0,2.05,.18,1.3,'#7c8592');
    for(const side of [-1,1]){this.box(g,-.62,.66,side*.62,2.05,.22,.06,'#8d96a3');this.box(g,1.6,.55,side*.42,.06,.17,.25,'#fff5a3');}
    this.box(g,-.62,.7,0,.06,.24,1.3,'#8d96a3');
    for(const side of [-1,1])for(const ax of [-1,1])this.box(g,ax*1.05,.2,.56*side,.39,.4,.15,'#292738');
   }else{
    const w=2.76,car=['#42947c','#e8e6e2','#d4d3d4','#656383','#567eb0','#edcf96','#d6dbe4'][k];
    this.box(g,.05,.01,.06,w+.1,.018,1.39,'#48475c');
    this.box(g,0,.42,0,w,.65,1.21,car);
    this.box(g,0,.89,0,w-1,.52,1.13,'#35374c');
    this.box(g,0,1.15,0,w-1,.13,1.16,car);
    for(const side of [-1,1]){
     for(const ax of [-1,1])this.box(g,ax*w*.33,.21,.58*side,.39,.4,.15,'#292738');
     this.box(g,w*.5,.55,side*.4,.09,.19,.27,'#fff5a3');
    }
   }
   g.scale.x=.76;
   this.vehicles.push(g);this.block.add(g);
  }
  // 마주 보는 보도와 전봇대, 가로수. 기존 충돌 공간과는 분리된 아래층 지오메트리.
  for(let i=-4;i<=5;i++){
   const z=12+(TERRACE_DEPTH/2+.15)/scaleZ,x=2.3+i*5.5;
   if(i===3||i===-3)continue;
   this.box(this.trees,x,-5.61,z,.85,.1,.91,'#7c7073');
   this.box(this.trees,x,-5.54,z,.7,.08,.76,'#67585e');
   this.box(this.trees,x,-4.41,z,.13,2.55,.15,'#594752');
   const crown=new Mesh(this.crown,this.leaves);
   crown.position.set(x,-2.94,z);
   crown.rotation.y=i*2.4;
   const span=.94+.13*Math.cos(4.1*i);
   crown.scale.set(span,1.08+.15*Math.sin(3.7*i),span*1.25);
   this.trees.add(crown);
   if(i%2===0){
    this.box(this.trees,x+2,-3.91,z,.09,3.4,.09,'#474557');
    this.box(this.trees,x+2,-2.23,z+.42,.12,.12,.85,'#474557');
    this.box(this.trees,x+2,-2.31,z+.77,.38,.12,.45,'#ffe4a4');
   }
  }
  for(const part of [this.trees,...this.vehicles])part.traverse(o=>{if(o instanceof Mesh)this.streetPieces.push(o);});
 }
 /**
  * 다음 장이 이번 장과 달라지나 — 무대는 이것이 참일 때만 테라스 때문에 이어 그린다. 움직임 '최소'가 아니면 차가 늘 달린다.
  * '최소'면 행인이 놀라 있는 동안 · 눈 위 발자국이 옅어지는 동안 · 떨어지는 사람의 그림자가 있는 동안만이다(끝난 모습까지 한 장 더).
  * 분 · 날씨가 바뀐 것은 여기서 묻지 않는다 — 무대가 날씨 소식(subscribeWeather)에 깨어 한 장 그리면 update 가 하늘을 다시 칠한다.
  */
 moving(now:number,reduce:boolean):boolean{
  return !reduce||this.pedestrians.moving(now);
 }
 /**
  * far: 기본 거리보다 몇 배 멀리 물러나 보나(1 = 기본, 가까이 가면 1 아래). dotScale: 도트 하나가 화면의 실제 점 몇 개인지.
  * 둘은 먼 풍경 한 점의 크기에만 쓴다(terraceOutlookSpan).
  */
 update(renderer:WebGLRenderer,source:PerspectiveCamera,focus:{x:number;z:number},yaw:number,width:number,height:number,seconds:number,input?:TerraceInput,reduce=false,far=1,dotScale=1,firstPerson=false){
  const {optimized,depth}=readOfficeRenderSettings();
  if(depth!==this.depth){
   // 중거리 모형만 교체한다. 구름, 바람, 행인과 자동차의 진행 시각은 유지한다.
   this.depth=depth;
   this.back.remove(this.carpet.group);
   this.carpet.dispose();
   this.carpet=new TerraceCarpet(terraceLightUniformsOf(this.uniforms),depth);
   this.carpet.place(this.extent,this.streetWorldZ(this.block.position.z+(19.9+this.roadOffset)*this.block.scale.z),this.seogyo?this.block.position.x+4:undefined);
   if(this.key&&this.tone)this.carpet.paint(this.tone);
   this.back.add(this.carpet.group);
  }
  const w=readWeather(),month=terraceMonthAt();
  // 움직임 '최소': 차 · 행인 · 비와 눈 · 반짝임을 멈춘 한 장으로 그린다. 하늘 · 빛은 분 · 날씨대로 바뀐다(아래 key).
  if(reduce)this.still??=seconds;else this.still=null;
  const t=this.still??seconds;
  const key=[month,w.minutes,w.weather].join('-');
  if(this.key!==key){
    const tone=districtLight(w.minutes,w.weather,month);
    this.tone=tone;this.key=key;
    this.outlook.paint(tone,w.minutes,month,w.weather,seconds);
    paintStreet(this.street.ctx,tone,this.seogyo);paintMapUpdate(this.street.map);
    mkFacade(this.lower.ctx,tone);paintMapUpdate(this.lower.map);
    mkRear(this.rear.ctx,tone);paintMapUpdate(this.rear.map);
    for(const [hex,m] of this.lookup) m.color.copy(officeColor(hex==='#ffe4a4'||hex==='#fff5a3'?hex:tone.tint(hex,.65)));
    const leaves=terraceLeaves(month,tone);
    this.leaves.forEach((m,i)=>m.color.copy(officeColor(tone.tint(leaves[i],.65))));
    this.paintRoof();
    this.town.paint(tone,w.minutes);
    this.carpet.paint(tone);
  }
  const tone=this.tone!,u=this.uniforms;
  // 정면(벽을 마주 볼 때)에서는 벽 뒤를 점으로 녹여 치우고 하늘 · 먼 풍경을 보인다. 돌리면 옥상과 뒷길이 돌아온다.
  const front=firstPerson?0:ss(.6,.95,Math.cos(yaw*Math.PI/2));
  const rearCut=ss(.75,1,front);
  u.tlCut.value.set(u.deckRect.value.y-.02,front,rearCut,0);
  const lookout=u.lookoutLens.value.x>.5;
  this.roof.visible=this.roofOn&&front<.999&&!lookout&&!firstPerson;
  u.skipEmptyDeck.value=optimized?1:0;
  u.deckFocus.value=!firstPerson&&terraceDeckFocus()?1.-ss(2,5,far):0;
  u.period.value.set(tone.n,tone.dusk,tone.over);
  u.rainSnow.value.set(tone.wet?1:0,tone.snow?1:0);
  u.weatherMore.value.set(tone.storm?1:0,tone.fog,tone.fall,0);
  u.screenDots.value.set(width,height);
  u.sunDirection.value=Math.max(-1.15,Math.min(1.15,(750-w.minutes)/252));
  u.seconds.value=t%600;
  u.inverseViewProjection.value.multiplyMatrices(source.matrixWorld,source.projectionMatrixInverse);
  u.viewProjection.value.multiplyMatrices(source.projectionMatrix,source.matrixWorldInverse);
  const theta=yaw*Math.PI/2;
  const pitch=Math.asin(-source.getWorldDirection(new Vector3()).y);
  const heightRatio=Math.max(.9,Math.min(1.36,1.16+(pitch-.87)*.92));
  const arc=Math.min(1.55,Math.max(.54,width/height*heightRatio*.505));
  for(let i=0;i<this.vehicles.length;i++){
    const g=this.vehicles[i];
    if(i<5){
      // 앞 골목: 한 방향. 차는 같은 빠르기로 간격을 두고, 스쿠터는 길 가장자리로 차를 앞지른다.
      const scooter=i===2||i===4,speed=scooter?(i===2?2.7:2.3):1.6,lane=scooter?(i===2?18.7:21.1):19.9;
      if(this.seogyo){
        const s=(t*speed+i*routeLength/5+59)%routeLength;
        g.visible=s>=1.6&&s<142;
        const offset=scooter ?(i===2?-1.02:1.02):0;
        const p=streetRoute(s,offset),q=streetRoute(s+.05,offset);
        // 거리 모형은 깊이를 압축했다. 월드 좌표에서 정한 도로 접선을 모형 안으로 옮긴다.
        const dx=q.x-p.x,dz=streetDepth*(q.z-p.z)/this.block.scale.z,dy=(q.y-p.y)/this.block.scale.y;
        g.rotation.set(0,-Math.atan2(dz,dx),Math.atan2(dy,Math.hypot(dx,dz)),'YXZ');
        g.position.set(4+p.x,-5.58+p.y/this.block.scale.y,(this.frontZ+p.z*streetDepth-this.block.position.z)/this.block.scale.z);
      }else{
        g.visible=true;
        g.rotation.set(0,0,0);
        g.position.set(4+((t*speed+i*18.2+44)%91-45.5),-5.6,lane+this.roadOffset);
      }
    }else{
      // 기존 모형의 뒷길은 서교동의 사무실과 29가길을 가로지른다.
      g.visible=!this.seogyo&&rearCut<1;
      const dir=i%2?1:-1;
      g.rotation.y=dir<0?Math.PI:0;
      g.position.set(4+dir*((t*(2.1+i*.22)+i*14+44)%91-45.5),-5.6,(dir<0?4.1:6.3)-this.roadOffset);
    }
  }
  if(this.veranda)this.veranda.mesh.visible=false;
  this.shine(renderer,tone,w.minutes,theta,focus,t);
  if(lookout && u.lookoutLens.value.w<.5){
    if(!this.veranda){
      this.veranda=createVeranda(this.unit);
      this.back.add(this.veranda.mesh);
    }
    const deck=u.deckRect.value;
    this.veranda.mesh.position.set(deck.x+deck.z*.5,0,deck.y+deck.w);
    // 아주 좁은 사용자 배치에서도 고정된 두 촬영 위치 안으로 양쪽 기둥이 들어오지 않게 한다.
    this.veranda.mesh.scale.x=Math.max(12,deck.z)/34;
    if(this.veranda.mesh.userData.tone!==tone){
      this.veranda.paint(tone);
      this.veranda.mesh.userData.tone=tone;
    }
    this.veranda.mesh.visible=true;
  }
  this.camera.copy(source);
  // 직교에 가까울수록 카메라가 수백 칸 물러난다. 깊이 정밀도를 확보해 차도 위로 밑판이 비치지 않게 한다.
  this.camera.near=Math.max(.12,source.near-160);this.camera.far=source.far+260;
  this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld();
  // 먼 풍경의 지평선은 세계의 한 점 — 보는 쪽으로 모형의 끝(길 건너 줄 뒤, 우리 건물 뒤, 골목 끝), 3층 지붕쯤의 높이 — 이
  // 화면에 놓이는 자리에 붙는다. 줌을 빼도 먼 건물 줄이 모형 바로 뒤에 서고, 그 아래는 안개다.
  // 한 시점이 풍경의 4분의 1을 보고, 걸어가면 아주 조금 따라 움직인다.
  const fx=-Math.sin(theta),fz=-Math.cos(theta),e=this.extent;
  const reach=Math.max(4,Math.min(fx>1e-4?(e.x1-focus.x)/fx:fx<-1e-4?(e.x0-focus.x)/fx:1e9,fz>1e-4?(e.z1-focus.z)/fz:fz<-1e-4?(e.z0-focus.z)/fz:1e9));
  const anchor=new Vector3(focus.x+fx*reach,2.2,focus.z+fz*reach).project(this.camera);
  // 정면은 지평선을 벽 꼭대기 바로 위에 — 데크 뒤로 하늘과 먼 건물 줄, 해 · 달이 화면 위를 채운다.
  const wallTop=new Vector3(focus.x,OFFICE_WALL_HEIGHT+.15,u.deckRect.value.y).project(this.camera);
  // 한 겹의 배경이 모형의 모서리를 따라 펄쩍이지 않게, 먼 거리일수록 카메라와 수평선의 높이를 기준으로 한다.
  const projected=(anchor.y+(wallTop.y-anchor.y)*front+1)/2;
  const away=ss(0,2.5,Math.log2(Math.max(1,far)));
  const skyline=.50-.18*away+.10*(pitch-.87);
  // 정면에서 옥상이 사라진 자리에는 노란 안개 대신 먼 건물 밑동이 데크까지 닿는다.
  const horizon=firstPerson?terraceWalkHorizon(pitch,source.fov):skyline+Math.tanh((projected-skyline)*3)*(.055-.03*away)-.087*away*front;
  this.outlook.frame((.5-arc*.5-yaw+(Math.cos(theta)*focus.x-Math.sin(theta)*(focus.z-TERRACE_CENTER))*.003)/4,horizon,arc/4,terraceOutlookSpan(pitch,far),t,reduce,width,height,dotScale);
  // 뒤쪽 높은 동이 첫 축소 단계에서 잘리지 않게 한다. 더 멀어지면 기존처럼 원경에 섞인다.
  const side=Math.abs(Math.sin(theta));
  const overhead=this.seogyo?terraceOverhead(pitch*180/Math.PI):0;
  this.outlook.capSky(far,height,this.seogyo && fz>0 ? side*ss(.25,.6,side) : side,overhead);
  const skyCalls=this.outlook.prepareSky(renderer,optimized);
  this.carpet.frame(this.outlook.horizonPx+overhead*height,this.outlook.dotPx,height);
  this.carpet.setCulling(this.camera,optimized);
  this.town.cull(this.camera.position.x,this.streetLocalZ(this.camera.position.z),seconds,reduce);
  this.pedestrians.update(this.camera,tone,seconds,input,reduce,rearCut);
  if(optimized){
   // 그림자와 전조등 위치를 계산한 뒤에만, 셰이더가 전부 버릴 거리 물체를 제외한다.
   this.block.updateMatrixWorld();
   for(const item of this.streetPieces){
    if(!item.visible)continue;
    const e=item.matrixWorld.elements;
    const p=this.groundPoint.set(e[12],STREET_Y,e[14],1).applyMatrix4(this.camera.matrixWorldInverse).applyMatrix4(this.camera.projectionMatrix);
    if(p.w>.001&&p.y/p.w>(this.seogyo?.801:.016)){
     this.behind.push(item);item.visible=false;
    }
   }
   try{this.town.withVisibleFaces(this.camera,()=>renderer.render(this.back,this.camera),u.tlCut.value);}
   finally{
    for(const item of this.behind)item.visible=true;
    this.behind.length=0;
   }
  }else renderer.render(this.back,this.camera);
  const calls=renderer.info.render.calls+skyCalls;
  renderer.clearDepth();
  return {tone,calls};
 }
 dispose(){
   this.pedestrians.dispose();this.uniforms.snowSteps.value=null;
   this.uniforms.deckEdges.value?.dispose();this.uniforms.deckEdges.value=null;
   this.outlook.dispose();this.lower.map.dispose();this.street.map.dispose();this.roadMat.dispose();
   this.facade.dispose();this.rearFacade.dispose();this.rear.map.dispose();
   this.roofTop.map.dispose();for(const m of this.roofParts.values())m.dispose();
   this.shadowTarget.depthTexture?.dispose();this.shadowTarget.dispose();this.shadowDepth.dispose();this.uniforms.tlShadowMap.value=null;
   this.uniforms.tlCut.value.set(0,0,0,0);
   this.veranda?.dispose();this.town.dispose();this.carpet.dispose();this.roofLamp.dispose();this.roofBulb.dispose();this.roofWire.dispose();this.roofLine?.dispose();this.plane.dispose();this.unit.dispose();this.crown.dispose();
   for(const m of this.lookup.values())m.dispose();
   this.back.clear();
 }
}
function paintMapUpdate(map:CanvasTexture){map.needsUpdate=true;}
