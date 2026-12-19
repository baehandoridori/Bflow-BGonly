/**
 * 룩 규칙 · 값의 뜻 · 바꿀 때의 순서: docs/superpowers/specs/2026-12-19-office-terrace-light.md (고치기 전에 §1 과 §9 를 읽는다).
 *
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
import { DataTexture, LinearFilter, Matrix4, RepeatWrapping, Vector2, Vector3, Vector4 } from 'three';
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
    /** 정면에서 벽 뒤를 치우기 — x: 이 z 보다 뒤(작은 쪽), y: 치운 정도(0~1, 점으로 녹아 사라진다). */
    tlCut: { value: new Vector4() },
    /** 구름 그림자 무늬(256칸 = 256m, 이어 붙는다): r 구름 속 깊이, g 그 구름의 차례(하늘을 덮은 만큼만 그림자를 드리운다). */
    tlCloudMap: { value: terraceCloudShadow() as Texture | null },
  };
}

/** 구름 그림자 무늬 한 장의 한 변(칸 = 1m). */
const CLOUD_TILE = 256;
let cloudShadow: DataTexture | null = null;
/**
 * 구름 그림자: 위에서 본 뭉게구름 — 길쭉한 몸통을 따라 부푼 덩이 여럿과 곁에 붙은 작은 덩이. 무늬(노이즈)로 만들면 모양이 흐물흐물해서,
 * 하늘의 도트 구름처럼 덩이를 모아 짓는다. 한 번만 만들어 모든 테라스가 나눠 쓴다(256 × 256 × 4 바이트).
 */
export function terraceCloudShadow(): DataTexture {
  if (cloudShadow) return cloudShadow;
  const N = CLOUD_TILE, field = new Float32Array(N * N), rank = new Uint8Array(N * N);
  let seed = 91;
  const rnd = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const COUNT = 30;
  for (let c = 0; c < COUNT; c++) {
    const cx = rnd() * N, cz = rnd() * N, len = 16 + rnd() * 30, wid = 11 + rnd() * 11, ang = (rnd() - 0.5) * 0.7;
    const order = Math.round((((c * 9) % COUNT) + 0.5) / COUNT * 255);
    const ux = Math.cos(ang), uz = Math.sin(ang), count = Math.max(4, Math.round(len / 3));
    const puffs: [number, number, number][] = [];
    for (let k = 0; k < count; k++) {
      const t = k / (count - 1), a = (t - 0.5) * len, off = (rnd() - 0.5) * wid * 0.3;
      const r = wid * 0.5 * (0.62 + 0.38 * Math.sin(Math.PI * t)) * (0.85 + rnd() * 0.3);
      puffs.push([cx + ux * a - uz * off, cz + uz * a + ux * off, r]);
      if (rnd() < 0.6) { const s = (rnd() < 0.5 ? -1 : 1) * wid * (0.3 + rnd() * 0.22); puffs.push([cx + ux * a - uz * s, cz + uz * a + ux * s, r * (0.5 + rnd() * 0.25)]); }
    }
    for (const [bx, bz, r] of puffs) {
      const R = Math.ceil(r) + 1;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const x = Math.floor(bx) + i, z = Math.floor(bz) + j, v = 1 - Math.hypot(x + 0.5 - bx, z + 0.5 - bz) / r;
        if (v <= 0) continue;
        const k = (((z % N) + N) % N) * N + (((x % N) + N) % N);
        if (v > field[k]) { field[k] = v; rank[k] = order; }
      }
    }
  }
  const out = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) { out[k * 4] = Math.round(Math.min(1, field[k]) * 255); out[k * 4 + 1] = rank[k]; out[k * 4 + 3] = 255; }
  const map = new DataTexture(out, N, N);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return (cloudShadow = map);
}
export type TerraceLightUniforms = ReturnType<typeof terraceLightUniforms>;

export const TERRACE_LIGHT_GLSL = `
 // 안개의 세기를 재질마다 줄일 때(모형 둘레의 동네): 재질의 defines 에 TL_FOG_SCALE 을 둔다.
 #ifndef TL_FOG_SCALE
 #define TL_FOG_SCALE 1.
 #endif
 uniform vec4 tlSun,tlCloud,tlMisc,tlFog;
 uniform vec3 tlSunColor;
 uniform vec2 tlFocus;
 uniform vec4 tlLightPos[${TERRACE_LIGHTS}];
 uniform vec4 tlLightCol[${TERRACE_LIGHTS}];
 uniform float tlLightCount;
 uniform sampler2D tlShadowMap;
 uniform mat4 tlShadowMatrix;
 uniform vec4 tlShade;
 uniform vec4 tlCut;
 uniform sampler2D tlCloudMap;
 const float TL_BAYER[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
 float tlBayer(vec2 p){ivec2 q=ivec2(mod(floor(p),4.));return (TL_BAYER[q.x+q.y*4]+.5)/16.;}
 float tlHash(vec2 p){vec3 k=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));k+=dot(k,k.yzx+33.33);return fract((k.x+k.y)*k.z);}
 float tlNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(tlHash(i),tlHash(i+vec2(1.,0.)),f.x),mix(tlHash(i+vec2(0.,1.)),tlHash(i+vec2(1.,1.)),f.x),f.y);}
 // 구름 그림자(0 = 볕, 1 = 그늘): 바람에 흐르는 뭉게구름. 하늘을 덮은 만큼의 구름만 드리우고, 가장자리 한 단은 옅다.
 float tlShadow(vec3 wp,float bay){
  vec2 c=texture2D(tlCloudMap,(wp.xz+tlCloud.xy)/256.).rg;
  if(c.g>tlCloud.z)return 0.;
  float e=c.r+(bay-.5)*.06;
  return step(.26,e)*(.55+.45*step(.42,e));
 }
 // 정면에서 벽 뒤(우리 옥상 · 뒷길 · 이웃의 뒤쪽)를 점으로 녹여 치운다 — 그 자리에 하늘과 먼 풍경이 보인다.
 void tlCutOut(vec3 wp){if(tlCut.y>0.&&wp.z<tlCut.x&&tlBayer(gl_FragCoord.xy)<tlCut.y)discard;}
 // 값을 단으로 끊는다. 단과 단 사이의 좁은 띠에만 도트 무늬를 섞는다(넓게 섞으면 고른 빛이 바둑판처럼 깨져 보인다).
 float tlStep(float v,float bay,float steps){return floor(v*steps+.5+(bay-.5)*.18)/steps;}
 // 빛의 세기 v 를 단으로 끊을 때 빛에 곱할 값. 여러 빛을 한 번에 끊을 때 쓴다(따로 끊으면 경계가 두 겹으로 보인다).
 float tlShare(float v,float bay,float bands){
  if(v<1e-4)return 0.;
  float q=tlStep(sqrt(v),bay,bands);
  return q*q/v;
 }
 // 빛의 세기를 단으로 끊는다(색조는 그대로, 크기만).
 vec3 tlBand(vec3 L,float bay,float bands){
  return L*tlShare(max(max(L.r,L.g),L.b),bay,bands);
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
  float lean=length(wp.xz-cameraPosition.xz)/max(cameraPosition.y-wp.y,.5);
  for(int i=0;i<${TERRACE_LIGHTS};i++){
   if(float(i)>=tlLightCount)break;
   vec4 lp=tlLightPos[i],lc=tlLightCol[i];
   vec3 d=lp.xyz-wp;float r=length(d);
   if(wet>0.){
    vec2 g=lp.xz-wp.xz;float al=dot(g,vd),ac=abs(g.x*vd.y-g.y*vd.x);
    // 등의 거울상이 보이는 자리(등 높이만큼 보는 쪽으로 떨어진 곳)에서 가장 밝고, 보는 쪽으로 길게 늘어지며 조금씩 넓어진다.
    float h=max(lp.y-wp.y,0.),reach=h*lean,wd=.3+.07*max(al,0.)+.04*h;
    float along=al<reach?exp(-(reach-al)*(reach-al)/(.25+.3*h)):max(0.,1.-(al-reach)*.35/lp.w);
    float rr=exp(-ac*ac/(wd*wd))*along;
    // 불빛보다 낮은 젖은 바닥에만 비친다(높은 옥상에 거리의 등이 비치지 않게).
    // 한 줄기로 길게(물결 무늬로 토막 내지 않는다). 세기만 아주 느리게 일렁인다.
    R+=lc.rgb*rr*step(wp.y,lp.y-.2)*(.88+.12*tlNoise(vec2(ac*2.,al*.35-tlMisc.z*.8)));
   }
   // 가로등(w = 1)은 갓이 길을 따라 빛을 던진다 — 길 방향(x)으로 길쭉하게.
   float f=max(0.,1.-length(d*vec3(lc.w>.5?.6:1.,1.,1.))/lp.w);
   if(f<=0.)continue;
   float face=clamp(dot(nw,d/max(r,1e-3))+.12,0.,1.);
   L+=lc.rgb*f*f*face;
  }
  // 등이 바닥을 밝히는 둥근 빛과 젖은 바닥에 길게 비친 빛을 합친 세기로 한 번에 끊는다 — 둘이 한 겹으로 섞인다.
  // 네 단(웅덩이 둘레 한 겹 + 밝은 가운데). 여섯 단이면 옅은 겹이 여럿 겹쳐 중간 · 먼 줌에서 부드러운 원(블롭)처럼 보였다.
  vec3 Rw=min(R*.42,vec3(.32))*wet;
  float share=tlShare(max(max(L.r,L.g),L.b)*.3+max(max(Rw.r,Rw.g),Rw.b),bay,4.);
  // 밝은 것(흰 간판 · 창)은 덜 밝힌다 — 하얗게 날아가지 않게.
  float lum=max(col.r,max(col.g,col.b));
  col+=(L*(col*1.7+.03)*(1.-lum*.8)+Rw)*share;
  // 번개
  col+=vec3(.7,.75,1.)*tlMisc.x*(.16+.3*max(nw.y,0.));
  // 빗방울
  if(wet>0.)col=mix(col,vec3(.62,.7,.82),.35*tlSplash(wp,2.2));
  // 안개: 테라스에서 멀어질수록(비 · 눈 · 흐림 · 밤의 도시 불빛)
  // 안개 날(tlFog.a 가 1 을 넘는 만큼)은 테라스 가까이서부터 짙어지고 둘레 동네도 거의 묻힌다.
  if(tlFog.a>0.){
   float dense=max(tlFog.a-1.,0.);
   float far=length(wp.xz-tlFocus)-24.*(1.-dense*.9);
   float fq=tlStep(clamp(far/(70.-45.*dense),0.,1.)*min(tlFog.a,1.)*min(1.,TL_FOG_SCALE+dense),bay,6.);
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
      .replace('#include <clipping_planes_fragment>', 'tlCutOut(tlW);\n#include <clipping_planes_fragment>')
      .replace('#include <opaque_fragment>', 'outgoingLight=terraceLit(outgoingLight,tlW,normalize(tlN),gl_FragCoord.xy);\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => `terrace-lit|${beforeKey}`;
  material.needsUpdate = true;
}
