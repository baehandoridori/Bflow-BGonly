/**
 * 룩 규칙 · 값의 뜻 · 바꿀 때의 순서: docs/superpowers/specs/2026-12-19-office-terrace-light.md (고치기 전에 §1 과 §9 를 읽는다).
 *
 * 테라스 바깥의 빛 — 실험실(동적 조명)과 같은 도트 명암: 빛의 세기를 몇 단으로 끊고, 단 사이를 4×4 바이어 무늬로 섞는다.
 *
 *  - 해 · 달빛: 빛 쪽을 보는 면은 밝고(낮게 뜬 해는 주황, 달빛은 푸르게), 반대쪽과 그늘은 푸르스름하게 어둡다 — 세 단. 방위는 실제 서울의
 *    해 · 달(terraceSun)이고, 건물 · 옥상이 빛 반대쪽으로 그림자를 드리운다(그림자 지도 — 빛의 방향이 바뀔 때만 다시 그린다).
 *  - 구름 그림자: 하늘의 구름과 같은 바람으로 골목 · 옥상 · 테라스 위를 지나간다. 해가 구름에 가리면 햇빛이 통째로 약해진다.
 *  - 밤의 불빛: 가로등 · 가게 앞 · 옥상 전구 줄 · 달리는 차의 전조등이 둘레를 밝힌다(다섯 단). 비에 젖은 노면과 옥상에는 불빛이 짧게 비친다.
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
const LIGHT_COLS = 12, LIGHT_ROWS = 6;

/** 테라스 벽등의 높이(벽에서 4칸마다). */
export const TERRACE_LAMP_Y = 2.91;

/**
 * 데크 위에 선 것(사람 · 화분 · 가구)이 받는 테라스의 빛. 옮겨 그리는 칸(OfficeTerrace.ts 의 figure)과, 그 칸을 지나지 않는 또렷한 층의
 * 고양이(cat/render/catLight.ts)가 같은 숫자를 쓴다 — 여기만 고치면 둘이 함께 바뀐다.
 */
export const TERRACE_FIGURE = {
  /** 밤: 곱하고 조금 더한다. 흐림(over 에 overcast 만큼)과 노을은 곱해 물들인다. */
  night: [0.5, 0.56, 0.83], lift: [0.01, 0.014, 0.04], over: [0.82, 0.87, 0.95], overcast: 0.45, dusk: [0.24, 0.07, -0.05],
  /** 벽등: 켜진 정도(밤 · 노을 · 흐림의 몫), 닿는 거리와 옅어지는 폭, 빛깔과 세기, 끊는 단. */
  lamp: { night: 1.4, dusk: 0.52, over: 0.23, far: 4.6, wide: 2.6, color: [1, 0.64, 0.32], power: 0.4, bands: 5 },
  /** 볕: 고른 색 그대로(해 · 달의 빛깔만 아주 조금) · 그림자 속. */
  sunlit: 0.93, sunColor: 0.09, shade: [0.8, 0.84, 0.97],
} as const;

/** 숫자를 셰이더의 글로(0.5 → .5, 1 → 1.). */
export const glNum = (value: number): string => (Number.isInteger(value) ? `${value}.` : String(value).replace(/^(-?)0\./, '$1.'));
export const glVec = (values: readonly number[]): string => `vec3(${values.map(glNum).join(',')})`;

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
    /** rgb: 불빛, w: 가로등 · 전조등 1, 옥상 전구 0, 가게 -1. */
    tlLightCol: { value: Array.from({ length: TERRACE_LIGHTS }, () => new Vector4()) },
    tlLightCount: { value: 0 },
    /** xy: 조명 구역 원점, zw: 한 칸 너비와 깊이의 역수. */
    tlLightGrid: { value: new Vector4() },
    tlLightBins: { value: new Int32Array(LIGHT_COLS * LIGHT_ROWS * 4) },
    /** 해 · 달 쪽에서 본 깊이(건물 · 옥상이 드리우는 그림자). */
    tlShadowMap: { value: null as Texture | null },
    tlShadowMatrix: { value: new Matrix4() },
    /** x: 그림자 지도를 쓰나(0/1), y: 깊이의 여유, z: 면에서 띄우는 거리. */
    tlShade: { value: new Vector4() },
    /** 정면에서 벽 뒤를 치우기 — x: 이 z 보다 뒤(작은 쪽), y: 치운 정도(0~1, 점으로 녹아 사라진다). */
    tlCut: { value: new Vector4() },
    /** 구름 그림자 한 장. RG는 높은 층, BA는 낮은 층의 두께와 날씨별 등장 순서. */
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
  const N = CLOUD_TILE, out = new Uint8Array(N * N * 4);
  let seed = 91;
  const rnd = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  // 둥근 머리와 바람에 끌려가는 얇은 꼬리. 두 높이를 따로 그려도 GPU에는 한 장만 올린다.
  function puff(channel: number, cx: number, cz: number, radius: number, aspect: number, order: number) {
    const R = Math.ceil(radius);
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const x = Math.floor(cx) + dx, z = Math.floor(cz) + dz;
      const u = (x + .5 - cx) / radius, v = (z + .5 - cz) / (radius * aspect);
      const depth = 1 - u*u - v*v;
      if (depth <= 0) continue;
      const offset = (((z + N) % N) * N + ((x + N) % N)) * 4 + channel;
      // 구름이 겹친 자리에 비어 보이는 구멍이 생기지 않게 먼저 보이는 층의 순서를 남긴다.
      const old = out[offset];
      out[offset] = Math.max(old, Math.round(depth * 255));
      out[offset + 1] = old ? Math.min(out[offset + 1], order) : order;
    }
  }
  for (const channel of [0, 2]) {
    const low = channel === 2, count = low ? 88 : 48;
    for (let i = 0; i < count; i++) {
      const x = rnd() * N, z = rnd() * N, span = low ? 8 + rnd()*16 : 23 + rnd()*25;
      const height = low ? 4 + rnd()*5 : 7 + rnd()*7;
      const slope = (rnd() - .5) * .72, order = Math.round(255 * ((i * 13) % count + .5) / count);
      const parts = Math.ceil(span / 3);
      for (let k = 0; k <= parts; k++) {
        const t = k / parts, a = (t - .5) * span;
        const b = z + a * slope + (rnd() - .5) * height * .48;
        const r = height * (.34 + .66 * Math.sin(t * 2.8)) * (.83 + .31*rnd());
        puff(channel, x + a, b, r, low ? .8 : .62, order);
        if (rnd() < .48) puff(channel, x + a, b + (rnd() < .5 ? -.81 : .81)*r, r * .48, .82, order);
      }
    }
  }
  const map = new DataTexture(out, N, N);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return (cloudShadow = map);
}
export type TerraceLightUniforms = ReturnType<typeof terraceLightUniforms>;

/** 도로·지붕 위의 같은 칸은 직접광과 젖은 노면 반사 후보를 공유한다.
 * 칸마다 ivec4 하나. 정수마다 6비트씩 4등, 마지막 정수의 상위 8비트에는 개수.
 * 한 칸에 16등을 넘길 때는 그 칸에서만 모든 등을 원래 순서대로 검사한다.
 */
export function indexTerraceLights(u: TerraceLightUniforms, optimized: boolean): void {
  const count = u.tlLightCount.value;
  if (!count) return;
  const grid = u.tlLightGrid.value, bins = u.tlLightBins.value;
  // 광원이 적거나 최적화를 끈 경우에는 0번 칸 하나에 모두 보낸다.
  if (!optimized || count <= 4) {
    grid.set(0, 0, 0, 0);
    bins[3] = -1;
    return;
  }
  const positions = u.tlLightPos.value, colors = u.tlLightCol.value;
  // 가로등·전조등은 x방향 1/.6배, 빗길 반사는 모든 방향으로 1.25배.
  // GPU에서의 반올림을 감안해 영향권과 정수 경계 모두 살짝 넓힌다.
  const wet = u.tlMisc.value.y > 0, reach = wet ? 1.251 : 1.001;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < count; i++) {
    const { x, z, w } = positions[i];
    const dx = w * (colors[i].w > .5 ? 1.67 : reach), dz = w * reach;
    x0 = Math.min(x0, x - dx); x1 = Math.max(x1, x + dx);
    z0 = Math.min(z0, z - dz); z1 = Math.max(z1, z + dz);
  }
  const sx = LIGHT_COLS / (x1 - x0), sz = LIGHT_ROWS / (z1 - z0);
  grid.set(x0, z0, sx, sz);
  bins.fill(0);
  for (let i = 0; i < count; i++) {
    const { x, z, w } = positions[i];
    const dx = w * (colors[i].w > .5 ? 1.67 : reach), dz = w * reach;
    const left = Math.max(0, Math.floor((x - dx - x0) * sx - .001));
    const right = Math.min(LIGHT_COLS - 1, Math.floor((x + dx - x0) * sx + .001));
    const top = Math.max(0, Math.floor((z - dz - z0) * sz - .001));
    const bottom = Math.min(LIGHT_ROWS - 1, Math.floor((z + dz - z0) * sz + .001));
    for (let row = top; row <= bottom; row++) for (let col = left; col <= right; col++) {
      const base = 4 * (row * LIGHT_COLS + col), n = bins[base + 3] >>> 24;
      if (n >= 16) { bins[base + 3] = -1; continue; }
      bins[base + (n >> 2)] |= i << (6 * (n & 3));
      bins[base + 3] += 1 << 24;
    }
  }
}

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
 uniform vec4 tlLightGrid;
 uniform highp ivec4 tlLightBins[${LIGHT_COLS * LIGHT_ROWS}];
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
  // 같은 햇살 위의 지붕·벽·바닥은 같은 그늘을 받도록 지면에 투영한다.
  vec2 p=wp.xz-wp.y*tlSun.xz/max(tlSun.y,.28);
  vec2 high=texture2D(tlCloudMap,(p+tlCloud.xy+vec2(37.,-5.))/256.).rg;
  vec2 low=texture2D(tlCloudMap,(p*1.6+2.*tlCloud.xy+vec2(-1.,-20.))/256.).ba;
  // 두 층의 속도 차이. 이동량이 256에서 돌아와도 같은 곳을 읽는다.
  float a=smoothstep(.04,.88,high.x)*(1.-smoothstep(tlCloud.z-.08,tlCloud.z+.08,high.y));
  float b=smoothstep(.07,.85,low.x)*(1.-smoothstep(tlCloud.z-.1,tlCloud.z+.1,low.y));
  float shade=1.-(1.-.58*a)*(1.-.84*b);
  return floor(shade*5.+.5+(bay-.5)*.18)*.2;
 }
 // 정면에서 벽 뒤(우리 옥상 · 뒷길 · 이웃의 뒤쪽)를 점으로 녹여 치운다 — 그 자리에 하늘과 먼 풍경이 보인다.
 // 정면으로 돌면 뒤쪽부터 가린다. 화면 전체에 격자무늬가 걸리지 않도록 경계에만 점을 섞는다.
 void tlCutOut(vec3 wp){
  if(tlCut.y<=0.||wp.z>=tlCut.x)return;
  float edge=clamp(1.+(wp.z-tlCut.x)/34.,0.,1.);
  float mask=smoothstep(edge*.78,edge*.78+.22,tlCut.y);
  if(tlBayer(gl_FragCoord.xy)<mask)discard;
 }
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
  // 그늘진 면은 구름과 그림자 지도를 조회해도 햇빛이 0이다.
  float lit=kq>0.?kq*(1.-max(tlShadow(wp,bay),tlCast(wp,nw))):0.;
  col*=mix(vec3(1.),vec3(.80,.84,.97),tlSun.w);
  col*=1.+tlSun.w*lit*.42*tlSunColor;
  return col+tlSunColor*tlSun.w*lit*.03;
 }
 // 반사광은 시선을 바닥에서 꺾어 광원 높이까지 따라간 자리에서만 보인다.
 // 빛의 도달 거리와 반사 자국의 크기를 분리한다. 가장 비스듬한 시점에서도 중심에서 1.4칸까지만.
 float tlGlint(vec3 lightDelta,vec2 slope){
  vec2 miss=lightDelta.xz-slope*lightDelta.y;
  float lean=length(slope);
  float along=dot(miss,slope)/max(lean,.001);
  float width=.19+.05*min(lightDelta.y,4.);
  float stretch=min(1.+lean*1.9,3.5);
  float side2=max(0.,dot(miss,miss)-along*along);
  float weight=max(0.,1.-(side2+along*along/(stretch*stretch))/(width*width));
  return weight*weight;
 }
 // 영업 중인 점포는 선반과 간판의 폭을 따라 짧고 끊긴 색띠로 비친다.
 // 한 번 그린 가게를 다시 그리지 않고, 기존 가게 조명의 자리와 빛깔을 받는다.
 float tlShopGlint(vec3 lightDelta,vec2 slope){
  vec2 miss=abs(lightDelta.xz-slope*lightDelta.y);
  float strip=(1.-smoothstep(.8,1.2,miss.x))*(1.-smoothstep(.08,.45,miss.y));
  return strip*(.52+.48*step(.42,tlHash(floor(miss*vec2(5.,9.)))));
 }
 // 물이 고인 자리는 바닥 좌표에 붙이고 좁은 빛의 결만 천천히 일렁인다.
 float tlWetGrain(vec2 p){
  float near=1.-smoothstep(.06,.19,length(fwidth(p)));
  if(near<=0.)return .7;
  vec2 cells=floor(p*vec2(3.,15.));
  float silk=tlHash(cells);
  float shift=fract(tlMisc.z*.25+silk);
  return mix(.7,.22+.78*smoothstep(.25,.78,silk+.14*abs(2.*shift-1.)),near);
 }
 // 비: 위를 보는 면에 잠깐 튀는 물방울(세계의 작은 칸마다 제때).
 float tlSplash(vec3 wp,float scale){
  vec2 s=wp.xz*scale;
  // 미분은 분기 전에 구한다. 먼 물결이나 이미 사라진 물방울은 중심과 반지름이 필요 없다.
  float near=1.-smoothstep(.1,.25,length(fwidth(s)));
  if(near<=0.)return 0.;
  vec2 ci=floor(s);
  float cycle=tlMisc.z*1.1+tlHash(ci)*11.,age=fract(cycle);
  if(age>=.28)return 0.;
  vec2 key=ci+floor(cycle)*vec2(.731,1.297);
  if(tlHash(key+5.3)<=.55)return 0.;
  vec2 c0=(vec2(tlHash(key+3.7),tlHash(key+9.1))-.5)*.36;
  float d=length(fract(s)-.5-c0);
  return step(abs(d-age),.05)*(1.-age/.28)*near;
 }
 vec3 terraceLit(vec3 col,vec3 wp,vec3 nw,vec2 dotXY){
  float bay=tlBayer(dotXY);
  // 해 · 달: 빛 쪽을 보는 면은 밝게, 반대쪽과 그림자 속은 어둡게.
  col=tlDirect(col,wp,nw,max(dot(nw,tlSun.xyz),0.),bay);
  vec3 L=vec3(0.),R=vec3(0.);
  float wet=tlMisc.y*step(.7,nw.y);
  // 반사는 도로와 우리 옥상의 방수 바닥에만. 자동차 지붕이나 담장 윗면으로 넘어가지 않는다.
  #ifdef TL_RAIN_RECEIVER
   vec2 slope=(wp.xz-cameraPosition.xz)/max(cameraPosition.y-wp.y,.5);
   float film=0.;
   if(wet>0.){
    float pool=smoothstep(.48,.76,tlNoise(wp.xz*vec2(.8,1.7)));
    film=(.70+.3*pool)*tlWetGrain(wp.xz);
    col=mix(col,col*vec3(.71,.8,.95)+vec3(.01,.018,.03),.42+.28*pool);
   }
  #endif
  // 같은 칸의 광원만 원래 순서로 더한다. 목록이 넘치면 전체 광원으로 되돌아간다.
  vec2 cell=floor((wp.xz-tlLightGrid.xy)*tlLightGrid.zw);
  if(tlLightCount>0.&&all(greaterThanEqual(cell,vec2(0.)))&&all(lessThan(cell,vec2(${LIGHT_COLS}.,${LIGHT_ROWS}.)))){
   ivec4 ids=tlLightBins[int(cell.y)*${LIGHT_COLS}+int(cell.x)];
   int count=ids.w<0?int(tlLightCount):(ids.w>>24);
   for(int j=0;j<count;j++){
    int i=j;
    if(ids.w>=0)i=(ids[j>>2]>>((j&3)*6))&63;
    vec4 lp=tlLightPos[i],lc=tlLightCol[i];
    vec3 d=lp.xyz-wp;float r=length(d);
    #ifdef TL_RAIN_RECEIVER
     // 다른 층의 전구는 받지 않는다. 사거리 밖은 자국을 끌지 않고 반사 자체가 약해진다.
     if(wet>0.&&d.y>.12&&d.y<lp.w&&r<lp.w*1.25){
      float glint=lc.w<-.5?tlShopGlint(d,slope):tlGlint(d,slope);
      R+=lc.rgb*glint*(1.-smoothstep(lp.w*.84,lp.w*1.25,r));
     }
    #endif
    // 가로등(w = 1)은 갓이 길을 따라 빛을 던진다 — 길 방향(x)으로 길쭉하게.
    float f=max(0.,1.-length(d*vec3(lc.w>.5?.6:1.,1.,1.))/lp.w);
    if(f<=0.)continue;
    float face=clamp(dot(nw,d/max(r,1e-3))+.12,0.,1.);
    L+=lc.rgb*f*f*face;
   }
  }
  #ifdef TL_RAIN_RECEIVER
   R*=film;
   L*=mix(vec3(1.),vec3(1.,.8,.54)*(.89+.15*film),wet);
  #endif
  // 등이 바닥을 밝히는 빛과 물에 비친 빛을 합친 세기로 한 번에 끊는다.
  // 네 단(웅덩이 둘레 한 겹 + 밝은 가운데). 여섯 단이면 옅은 겹이 여럿 겹쳐 중간 · 먼 줌에서 부드러운 원(블롭)처럼 보였다.
  vec3 Rw=min(R*.54,vec3(.34))*wet;
  float share=tlShare(max(max(L.r,L.g),L.b)*.3+max(max(Rw.r,Rw.g),Rw.b),bay,4.);
  // 밝은 것(흰 간판 · 창)은 덜 밝힌다 — 하얗게 날아가지 않게.
  float lum=max(col.r,max(col.g,col.b));
  #ifdef TL_SHOPFRONT
   // 간판·진열창은 이미 빛을 머금고 있다. 가게 앞 등은 남은 밝기 안에서만 보탠다.
   col+=min((L*(col*.65+.03)+Rw)*share,max(vec3(0.),vec3(.96)-col)*.62);
  #else
   col+=(L*(col*1.7+.03)*(1.-lum*.8)+Rw)*share;
  #endif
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
