/**
 * 방구 불 · 라이터가 둘레를 비추는 빛(v1.173.1) — 불이 켜진 사무실 · 테라스 · 조명 효과를 끈 어두운 사무실에서.
 * v1.173.0 에는 불 꺼진 실내를 조명 효과로 볼 때만 불빛이 있어, 보통의 밝은 사무실에서는 불이 타도 둘레가 그대로였다(한솔 2026-12-20).
 * 불 꺼진 실내를 조명 효과로 볼 때는 지금처럼 진짜 점광원이 비춘다(render/light/OfficeLighting.ts 의 fires) — 그때는 이 빛을 쓰지 않는다
 * (두 번 비추지 않게. 고르는 곳은 OfficeStage.draw).
 *
 * 그림판을 화면으로 옮겨 그리는 마지막 칸(OfficeTerrace.ts 의 terraceBlit)에서 그림판의 깊이로 그 점의 세계 자리와 면의 방향을 되살려,
 * 불까지의 거리와 면이 불을 보는 정도만큼 고른 색에 따뜻한 빛을 더한다 — 바닥 · 벽 · 가구 · 사람이 함께 받고, 불을 등진 벽면은 덜 받는다.
 * 여러 불빛은 합쳐서 한 번에 다섯 단으로 끊고 단 사이만 도트로 섞는다(테라스의 등 빛과 같은 tlBand — 번진 원형 빛이 아니다,
 * docs/superpowers/specs/2026-12-19-office-terrace-light.md §1 의 7 · 8).
 * 불이 없으면(빛이 0 개) 셰이더가 아무것도 하지 않는다 — 불을 붙인 적이 없는 화면은 예전과 점 하나까지 같다.
 */
import { Vector4 } from 'three';
import { officeColor } from './officeColor.ts';

/** 한 장에 비추는 불빛의 최대 수(불길 하나 · 라이터 둘 · 불씨 하나). */
export const OFFICE_FIRE_GLOW_MAX = 4;

/** 불빛 하나: 자리 · 색 · 세기(가장 가까이서 고른 색에 더하는 몫) · 닿는 거리(칸). */
export interface OfficeFireGlow { x: number; y: number; z: number; color: number; strength: number; reach: number }

export function officeFireGlowUniforms() {
  return {
    fireGlowAt: { value: Array.from({ length: OFFICE_FIRE_GLOW_MAX }, () => new Vector4()) },
    fireGlowTint: { value: Array.from({ length: OFFICE_FIRE_GLOW_MAX }, () => new Vector4()) },
    fireGlowCount: { value: 0 },
    /** 그 뒤에 화면 전체를 곱해 어둡게 하면(조명 효과를 끈 불 꺼진 사무실) 그만큼 미리 키워 둔다. */
    fireGlowLift: { value: 1 },
    /** 얼음땡의 정전(v1.177.0): 불빛을 더하기 앞서 이 색을 곱해 어둡게 한다. 흰색이면 그대로다. 뒤에서 곱하면 불빛도 그만큼 눌려 밝아지지 못한다. */
    fireGlowNight: { value: officeColor(0xffffff) },
  };
}
export type OfficeFireGlowUniforms = ReturnType<typeof officeFireGlowUniforms>;

/** 이번 장의 불빛을 담는다(넷까지). 담은 수를 돌려준다. */
export function setOfficeFireGlow(u: OfficeFireGlowUniforms, glows: readonly OfficeFireGlow[], lift = 1): number {
  const count = Math.min(OFFICE_FIRE_GLOW_MAX, glows.length);
  for (let i = 0; i < count; i++) {
    const glow = glows[i], tint = officeColor(glow.color);
    u.fireGlowAt.value[i].set(glow.x, glow.y, glow.z, Math.max(0.05, glow.reach));
    u.fireGlowTint.value[i].set(tint.r, tint.g, tint.b, Math.max(0, glow.strength));
  }
  u.fireGlowCount.value = count;
  u.fireGlowLift.value = Number.isFinite(lift) && lift > 0 ? lift : 1;
  return count;
}

/**
 * terraceBlit 안에 넣는 글. terraceDepth · inverseViewProjection · screenDots 와 tlBayer · tlBand(terraceLight.ts)를 쓴다.
 * fireGlowLit(지금 색, 고른 색, 투명도, 그림판의 점) — 그림판의 점(dots)은 floor(vUv * screenDots).
 */
export const OFFICE_FIRE_GLOW_GLSL = `
 uniform vec4 fireGlowAt[${OFFICE_FIRE_GLOW_MAX}],fireGlowTint[${OFFICE_FIRE_GLOW_MAX}];
 uniform float fireGlowCount,fireGlowLift;
 uniform vec3 fireGlowNight;
 // 그림판의 한 점의 세계 자리. 깊이가 비었으면(하늘 · 바탕) w = 0.
 vec4 fireGlowPoint(vec2 dots){
  vec2 uv=(dots+.5)/screenDots;
  float d=texture2D(terraceDepth,uv).x;
  vec4 w=inverseViewProjection*vec4(uv*2.-1.,d*2.-1.,1.);
  return vec4(w.xyz/w.w,d<.999999?1.:0.);
 }
 vec3 fireGlowLit(vec3 rgb,vec3 albedo,float alpha,vec2 dots){
  rgb*=fireGlowNight;
  vec4 c=fireGlowPoint(dots);
  if(c.w<.5)return rgb;
  // 면의 방향: 양옆 · 위아래 가운데 이 점과 더 가까운 쪽으로 잰다(경계 너머의 먼 것을 잇지 않게). 보는 쪽을 향하게 뒤집는다.
  vec4 l=fireGlowPoint(dots-vec2(1.,0.)),r=fireGlowPoint(dots+vec2(1.,0.)),b=fireGlowPoint(dots-vec2(0.,1.)),t=fireGlowPoint(dots+vec2(0.,1.));
  vec3 dx=length(r.xyz-c.xyz)<length(c.xyz-l.xyz)?r.xyz-c.xyz:c.xyz-l.xyz;
  vec3 dy=length(t.xyz-c.xyz)<length(c.xyz-b.xyz)?t.xyz-c.xyz:c.xyz-b.xyz;
  vec3 n=cross(dx,dy);
  float nl=length(n);
  n=nl>1e-7?n/nl:vec3(0.,1.,0.);
  vec4 eye=inverseViewProjection*vec4(((dots+.5)/screenDots)*2.-1.,-1.,1.);
  if(dot(n,eye.xyz/eye.w-c.xyz)<0.)n=-n;
  vec3 L=vec3(0.);
  for(int i=0;i<${OFFICE_FIRE_GLOW_MAX};i++){
   if(float(i)>=fireGlowCount)break;
   vec3 to=fireGlowAt[i].xyz-c.xyz;
   float d=length(to),f=clamp(1.-d/fireGlowAt[i].w,0.,1.);
   L+=fireGlowTint[i].rgb*fireGlowTint[i].w*f*f*(.4+.6*max(dot(n,to/max(d,1e-4)),0.));
  }
  if(max(max(L.r,L.g),L.b)<.004)return rgb;
  L=tlBand(L,tlBayer(dots),5.)*fireGlowLift;
  // 고른 색만큼 더한다: 밝은 것(불꽃 자체 · 흰 종이)은 덜 — 하얗게 타지 않게. 아주 어두운 것도 조금은 물든다. 투명한 곳(보드 자리)은 그대로.
  float hi=max(max(albedo.r,albedo.g),albedo.b);
  return rgb+(albedo*(1.-.5*hi)+.06*alpha)*L;
 }
`;
