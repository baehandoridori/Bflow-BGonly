/**
 * 테라스 바깥의 빛 — 실험실(동적 조명)과 같은 도트 명암: 빛의 세기를 몇 단으로 끊고, 단 사이를 4×4 바이어 무늬로 섞는다.
 *
 *  - 해 · 달빛: 빛 쪽을 보는 면은 밝고(낮게 뜬 해는 주황, 달빛은 푸르게), 반대쪽과 그늘은 푸르스름하게 어둡다 — 세 단. 방위는 실제 서울의
 *    해 · 달(terraceSun)이고, 건물 · 옥상이 빛 반대쪽으로 그림자를 드리운다(그림자 지도 — 빛의 방향이 바뀔 때만 다시 그린다).
 *  - 구름 그림자: 하늘의 구름과 같은 바람으로 골목 · 옥상 · 테라스 위를 지나간다. 해가 구름에 가리면 햇빛이 통째로 약해진다.
 *  - 밤의 불빛: 가로등 · 가게 앞 · 옥상 전구 줄 · 달리는 차의 전조등이 둘레를 밝힌다(다섯 단). 비에 젖은 바닥에는 불빛이 길게 비친다.
 *  - 번개: 하늘이 번쩍이면 골목도 같이 밝아진다. 비가 오면 위를 보는 면에 물방울이 튄다. 비 · 눈 · 흐림은 먼 건물을 안개에 묻는다.
 *
 * 테라스 뒤 장면(골목 · 옥상)의 빛 없는 재질(MeshBasicMaterial)에 litTerrace 로 끼워 넣는다 — 재질의 색과 그림은 그대로 두고, 마지막에
 * 나가는 색만 바꾼다. 테라스 데크 위(사무실 장면)는 화면 옮기기(terraceBlit)가 같은 함수로 그림자 · 번개를 더한다.
 * 모든 재질이 같은 값(uniform)을 나눠 쓰므로 장마다 한 번만 바꾼다.
 */
import { Matrix4, Vector2, Vector3, Vector4 } from 'three';
import type { Material, MeshBasicMaterial, Texture, WebGLProgramParametersWithUniforms } from 'three';

/** 한 번에 비추는 불빛의 수(가로등 · 가게 · 옥상 · 차). */
export const TERRACE_LIGHTS = 40;

export function terraceLightUniforms() {
  return {
    /** xyz: 빛 쪽(세계 — 낮은 해, 밤은 달), w: 그 빛의 세기(0~1, 구름에 가리면 줄어든다). */
    tlSun: { value: new Vector4(0, 1, 0, 0) },
    tlSunColor: { value: new Vector3(1, 0.95, 0.85) },
    /** xy: 구름 그림자 무늬의 자리(바람에 흐른다), z: 하늘을 덮은 정도. */
    tlCloud: { value: new Vector4(0, 0, 0.4, 0) },
    /** x: 번개, y: 젖음, z: 시각(초), w: 밤. */
    tlMisc: { value: new Vector4() },
    /** rgb: 안개의 빛, a: 짙기. */
    tlFog: { value: new Vector4() },
    /** 테라스 가운데(안개는 여기서 멀수록 짙다). */
    tlFocus: { value: new Vector2() },
    tlLightPos: { value: Array.from({ length: TERRACE_LIGHTS }, () => new Vector4()) },
    tlLightCol: { value: Array.from({ length: TERRACE_LIGHTS }, () => new Vector4()) },
    tlLightCount: { value: 0 },
    /** 해 · 달 쪽에서 본 깊이(건물 · 옥상이 드리우는 그림자). */
    tlShadowMap: { value: null as Texture | null },
    tlShadowMatrix: { value: new Matrix4() },
    /** x: 그림자 지도를 쓰나(0/1), y: 깊이의 여유, z: 면에서 띄우는 거리. */
    tlShade: { value: new Vector4() },
  };
}
export type TerraceLightUniforms = ReturnType<typeof terraceLightUniforms>;

export const TERRACE_LIGHT_GLSL = `
 uniform vec4 tlSun,tlCloud,tlMisc,tlFog;
 uniform vec3 tlSunColor;
 uniform vec2 tlFocus;
 uniform vec4 tlLightPos[${TERRACE_LIGHTS}];
 uniform vec4 tlLightCol[${TERRACE_LIGHTS}];
 uniform float tlLightCount;
 uniform sampler2D tlShadowMap;
 uniform mat4 tlShadowMatrix;
 uniform vec4 tlShade;
 const float TL_BAYER[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
 float tlBayer(vec2 p){ivec2 q=ivec2(mod(floor(p),4.));return (TL_BAYER[q.x+q.y*4]+.5)/16.;}
 float tlHash(vec2 p){vec3 k=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));k+=dot(k,k.yzx+33.33);return fract((k.x+k.y)*k.z);}
 float tlNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(tlHash(i),tlHash(i+vec2(1.,0.)),f.x),mix(tlHash(i+vec2(0.,1.)),tlHash(i+vec2(1.,1.)),f.x),f.y);}
 // 구름 그림자(0 = 볕, 1 = 그늘): 바람에 흐르는 큰 무늬. 가장자리는 도트 무늬로 섞는다.
 float tlShadow(vec3 wp,float bay){
  vec2 q=wp.xz*.042+tlCloud.xy;
  float c=tlNoise(q)*.64+tlNoise(q*2.3+5.1)*.36;
  return step(1.-tlCloud.z,c+(bay-.5)*.07);
 }
 // 값을 단으로 끊는다. 단과 단 사이의 좁은 띠에만 도트 무늬를 섞는다(넓게 섞으면 고른 빛이 바둑판처럼 깨져 보인다).
 float tlStep(float v,float bay,float steps){return floor(v*steps+.5+(bay-.5)*.18)/steps;}
 // 빛의 세기를 단으로 끊는다(색조는 그대로, 크기만).
 vec3 tlBand(vec3 L,float bay,float bands){
  float l=max(max(L.r,L.g),L.b);
  if(l<1e-4)return vec3(0.);
  float q=tlStep(sqrt(l),bay,bands);
  return L/l*q*q;
 }
 // 해 · 달 그림자(0 = 빛, 1 = 그림자): 빛 쪽에서 본 깊이 지도보다 멀면 무언가에 가렸다.
 float tlCast(vec3 wp,vec3 nw){
  if(tlShade.x<.5)return 0.;
  vec4 s=tlShadowMatrix*vec4(wp+nw*tlShade.z,1.);
  vec3 q=s.xyz/s.w*.5+.5;
  if(q.x<0.||q.x>1.||q.y<0.||q.y>1.||q.z>1.)return 0.;
  return step(texture2D(tlShadowMap,q.xy).x+tlShade.y,q.z);
 }
 // 해 · 달빛 한 면: 빛 쪽을 보는 정도(세 단) · 구름 그림자 · 건물 그림자. 그늘은 푸르스름하게 가라앉고, 볕은 빛의 색으로 데운다.
 vec3 tlDirect(vec3 col,vec3 wp,vec3 nw,float k,float bay){
  if(tlSun.w<=0.)return col;
  float kq=k>.02?tlStep(min(.35+k*1.3,1.),bay,3.):0.;
  float lit=kq*(1.-max(tlShadow(wp,bay),tlCast(wp,nw)));
  col*=mix(vec3(1.),vec3(.80,.84,.97),tlSun.w);
  col*=1.+tlSun.w*lit*.42*tlSunColor;
  return col+tlSunColor*tlSun.w*lit*.03;
 }
 // 비: 위를 보는 면에 잠깐 튀는 물방울(세계의 작은 칸마다 제때).
 float tlSplash(vec3 wp,float scale){
  vec2 s=wp.xz*scale,ci=floor(s),cf=fract(s)-.5;
  float age=fract(tlMisc.z*1.9+tlHash(ci)*11.);
  vec2 c0=(vec2(tlHash(ci+3.7),tlHash(ci+9.1))-.5)*.5;
  float d=length(cf-c0);
  // 멀리 있어 물결이 한 점보다 작으면 그리지 않는다(멀리서는 눈송이처럼 보인다).
  float near=1.-smoothstep(.1,.25,length(fwidth(s)));
  return age<.12&&tlHash(ci+5.3)>.45?step(abs(d-age*2.6),.07)*(1.-age*8.)*near:0.;
 }
 vec3 terraceLit(vec3 col,vec3 wp,vec3 nw,vec2 dotXY){
  float bay=tlBayer(dotXY);
  // 해 · 달: 빛 쪽을 보는 면은 밝게, 반대쪽과 그림자 속은 어둡게.
  col=tlDirect(col,wp,nw,max(dot(nw,tlSun.xyz),0.),bay);
  // 밤의 불빛 + 젖은 바닥에 길게 비친 불빛
  vec3 L=vec3(0.),R=vec3(0.);
  float wet=tlMisc.y*step(.7,nw.y);
  vec2 vd=normalize(wp.xz-cameraPosition.xz+vec2(1e-4));
  for(int i=0;i<${TERRACE_LIGHTS};i++){
   if(float(i)>=tlLightCount)break;
   vec4 lp=tlLightPos[i],lc=tlLightCol[i];
   vec3 d=lp.xyz-wp;float r=length(d);
   if(wet>0.){
    vec2 g=lp.xz-wp.xz;float al=dot(g,vd),ac=abs(g.x*vd.y-g.y*vd.x);
    float rr=max(0.,1.-length(vec2(ac*1.7,max(al,0.)*.3))/lp.w);
    // 불빛보다 낮은 젖은 바닥에만 비친다(높은 옥상에 거리의 등이 비치지 않게).
    // 한 줄기로 길게(물결 무늬로 토막 내지 않는다). 세기만 아주 느리게 일렁인다.
    R+=lc.rgb*rr*rr*step(0.,al)*step(wp.y,lp.y-.2)*(.88+.12*tlNoise(vec2(ac*2.,al*.35-tlMisc.z*.8)));
   }
   float f=max(0.,1.-r/lp.w);
   if(f<=0.)continue;
   float face=clamp(dot(nw,d/max(r,1e-3))+.12,0.,1.);
   L+=lc.rgb*f*f*face;
  }
  L=tlBand(L,bay,5.);
  // 밝은 것(흰 간판 · 창)은 덜 밝힌다 — 하얗게 날아가지 않게.
  float lum=max(col.r,max(col.g,col.b));
  col+=L*(col*1.7+.05)*(1.-lum*.65)+tlBand(min(R*.42,vec3(.32)),bay,6.)*wet;
  // 번개
  col+=vec3(.7,.75,1.)*tlMisc.x*(.16+.3*max(nw.y,0.));
  // 빗방울
  if(wet>0.)col=mix(col,vec3(.62,.7,.82),.35*tlSplash(wp,2.2));
  // 안개: 테라스에서 멀어질수록(비 · 눈 · 흐림 · 밤의 도시 불빛)
  if(tlFog.a>0.){
   float far=length(wp.xz-tlFocus)-24.;
   float fq=tlStep(clamp(far/70.,0.,1.)*tlFog.a,bay,6.);
   col=mix(col,tlFog.rgb,fq);
  }
  return col;
 }
`;

const LIT = new WeakSet<Material>();

/**
 * 빛 없는 재질 하나에 테라스의 빛을 끼운다(한 번만). 재질에 이미 있던 고침(onBeforeCompile)은 먼저 하고, 그 뒤에 나가는 색을 바꾼다.
 * 빛의 값은 uniforms 를 그대로 나눠 쓰므로 장마다 다시 끼울 일이 없다.
 */
export function litTerrace(material: MeshBasicMaterial, uniforms: TerraceLightUniforms): void {
  if (LIT.has(material)) return;
  LIT.add(material);
  const before = material.onBeforeCompile;
  const beforeKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 tlW;\nvarying vec3 tlN;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 tlP=vec4(transformed,1.);vec3 tlNo=normal;
      #ifdef USE_INSTANCING
       tlP=instanceMatrix*tlP;tlNo=mat3(instanceMatrix)*tlNo;
      #endif
      tlW=(modelMatrix*tlP).xyz;tlN=normalize(mat3(modelMatrix)*tlNo);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 tlW;\nvarying vec3 tlN;\n${TERRACE_LIGHT_GLSL}`)
      .replace('#include <opaque_fragment>', 'outgoingLight=terraceLit(outgoingLight,tlW,normalize(tlN),gl_FragCoord.xy);\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => `terrace-lit|${beforeKey}`;
  material.needsUpdate = true;
}
