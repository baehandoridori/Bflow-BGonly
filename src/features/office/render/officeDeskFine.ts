/**
 * 책상 소품의 또렷한 층 — 도트 세계(낮은 그림판) 위에, 책상 소품만 화면의 실제 점 그대로 그린다. DOM 이 없다.
 *
 * 한 장에서 하는 일(OfficeStage 의 drawFine):
 *   1. 도트 세계를 그릴 때 소품은 빠진다(OFFICE_FINE_LAYER — 보통의 카메라는 그 층을 보지 않는다). 대신 그림판의 깊이가 그림으로 남는다.
 *   2. 그림판을 화면에 옮긴 뒤 소품만 화면에 바로 그린다. 점마다 '그 자리의 도트 세계가 얼마나 앞인지'를 그 깊이 그림에서 읽어, 사람 ·
 *      벽 · 모니터가 더 앞이면 그리지 않는다. 소품끼리의 앞뒤는 화면의 깊이다. 그린 점에는 스텐실에 1 을 적어 둔다.
 *   3. 유리 · 가스 · 꾸미기 표시처럼 깊이를 적지 않는 반투명한 것(OFFICE_OVER_LAYER)은 1 에서 이미 소품 **없이** 칠해졌다. 스텐실이 1 인
 *      점에서만 한 번 더 그린다 — 거기서는 소품이 맨 앞의 불투명한 것이라 보통의 깊이 견주기가 그대로 맞는다.
 *
 * 그림판의 한 점은 화면의 여러 점이다. 그 점 하나의 깊이만 쓰면 소품의 발밑이 한 점 단위로 파먹히거나 뜬다. 이웃한 점과의 차이로 그 면이
 * 화면에서 얼마나 기울었는지 읽어, 화면의 그 자리까지 이어 잰다(평평한 면의 깊이는 화면에서 곧게 변한다). 그래도 남는 어긋남은 그림판의 반
 * 점쯤 소품 쪽에 너그럽게 본다(OFFICE_STAGE_DEPTH).
 *
 * 상자로 지은 소품은 종류마다 형상 하나 · 그림 한 장이다(officeDeskModel): 상자가 마흔 개여도 그리는 부름은 한 번이다. 면마다의 색은
 * 꼭짓점에, 붙이는 그림은 한 장에 모아 담는다.
 */
import {
  AlwaysStencilFunc, BoxGeometry, BufferGeometry, CustomBlending, DataTexture, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter, OneFactor, OneMinusSrcAlphaFactor,
  PlaneGeometry, ReplaceStencilOp, ShaderMaterial, Sphere, SrcAlphaFactor, Vector2, Vector3, ZeroFactor,
} from 'three';
import type { Texture } from 'three';
import { createOfficePixels, officeHexToRgb } from '../domain/officePixels.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import { officeColor } from './officeColor.ts';
import type { OfficeFace, OfficeFurniturePen } from './officeFurnitureMesh.ts';
import { OFFICE_SPRITE_VERTEX } from './officeTexture.ts';

/** 책상 소품이 사는 층. 도트 세계를 그리는 카메라(0번 층)에는 보이지 않는다. */
export const OFFICE_FINE_LAYER = 1;
/** 소품 위에 한 번 더 그릴 반투명한 것(유리 · 가스 · 꾸미기 표시). 0번 층에도 그대로 있다. */
export const OFFICE_OVER_LAYER = 2;
/** 소품을 그린 점의 스텐실 값. */
export const OFFICE_FINE_MARK = 1;
/** 첫 비트는 반투명 덧칠용이다. 직접 조명을 받은 유리에는 둘째 비트도 남겨 방 밝기를 두 번 곱하지 않는다. */
export const OFFICE_LIT_GLASS_MARK = OFFICE_FINE_MARK | 2;

/** 또렷한 층의 재질이 같이 보는 값. 무대가 채운다. */
export interface OfficeFineView {
  /** 낮은 그림판의 깊이. */
  readonly low: { value: Texture | null };
  /** 그림판이 화면에 놓인 자리(왼쪽 아래의 점)와 그림판 한 점이 화면의 몇 점인지. */
  readonly lens: { value: Vector3 };
  /** 이보다 옅은 점은 그리지 않는다. 가장자리를 다듬어 그리는 화면(MSAA)에서는 낮고, 아니면 절반이다. */
  readonly hard: { value: number };
  /** 지금 그리는 곳에서 도트 하나의 자리와 크기: 그림판에서는 (0, 0, 1), 화면에서는 lens 와 같다. 점을 걸러 찍는 가스의 무늬가 본다. */
  readonly dots: { value: Vector3 };
}

export function createOfficeFineView(): OfficeFineView {
  return { low: { value: null }, lens: { value: new Vector3(0, 0, 1) }, hard: { value: 0.5 }, dots: { value: new Vector3(0, 0, 1) } };
}

// 깊이의 단위를 옮기는 값: vCell 은 1칸만큼의 깊이가 화면의 깊이(0~1)로 얼마인지, vDot 은 화면 세로 전체가 그 거리에서 몇 칸인지.
const SPAN_VARYING = 'varying float vCell; varying float vDot;';
const SPAN = '  vCell = -0.5 * projectionMatrix[3][2] / (gl_Position.w * gl_Position.w); vDot = 2.0 * gl_Position.w / projectionMatrix[1][1];';

/** 화면의 이 점에서 도트 세계가 어느 깊이에 있는지(0~1, 작을수록 앞). 소품은 이보다 앞일 때만 그린다. */
const OFFICE_STAGE_DEPTH = `uniform sampler2D low; uniform vec3 lens;
${SPAN_VARYING}
float officeStageDepth() {
  ivec2 last = textureSize(low, 0) - 1;
  vec2 at = (gl_FragCoord.xy - lens.xy) / lens.z;
  ivec2 c = clamp(ivec2(floor(at)), ivec2(0), last);
  float d = texelFetch(low, c, 0).r;
  float l = d - texelFetch(low, max(c - ivec2(1, 0), ivec2(0)), 0).r, r = texelFetch(low, min(c + ivec2(1, 0), last), 0).r - d;
  float b = d - texelFetch(low, max(c - ivec2(0, 1), ivec2(0)), 0).r, t = texelFetch(low, min(c + ivec2(0, 1), last), 0).r - d;
  vec2 slope = vec2(abs(l) < abs(r) ? l : r, abs(b) < abs(t) ? b : t), off = at - vec2(c) - 0.5;
  float px = vDot / float(last.y + 1), reach = vCell * px * 3.0;
  return d + clamp(slope.x * off.x + slope.y * off.y, -reach, reach) + vCell * (min(px * 0.6, 0.03) + 0.002);
}`;

/**
 * 그림을 읽는 법: 커 보일 때는 점의 경계만 화면 한 점 폭으로 다듬어 또렷하게, 작아 보일 때는 줄여 둔 그림(밉맵)으로 부드럽게.
 * deep 은 쓸 수 있는 밉맵의 끝이다(한 장에 모은 그림은 그 너머에서 옆 그림이 섞인다).
 */
const OFFICE_CRISP = `uniform sampler2D map; varying vec2 vUv;
vec4 officeCrisp(float deep) {
  vec2 size = vec2(textureSize(map, 0)), at = vUv * size, dx = dFdx(at), dy = dFdy(at);
  vec2 wide = clamp(vec2(length(vec2(dx.x, dy.x)), length(vec2(dx.y, dy.y))), 1e-5, 1.0), seam = floor(at + 0.5);
  float lod = clamp(0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-8)), 0.0, deep);
  return textureLod(map, (seam + clamp((at - seam) / wide, -0.5, 0.5)) / size, lod);
}`;

// 깊이는 실제로 덮인 자리에서 읽는다(centroid). gl_FragCoord.z 는 점의 한가운데 값이라, 거의 옆에서 본 면의 가장자리에서는 면 밖으로 이어
// 잰 엉뚱한 깊이가 되어 앞의 것을 뚫고 한 줄이 비친다.
const MODEL_VERTEX = `attribute vec3 tint; varying vec3 vTint; varying vec2 vUv; centroid varying vec2 vAt;
${SPAN_VARYING}
void main() {
  vUv = uv; vTint = tint;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vAt = gl_Position.zw;
${SPAN}
}`;
const MODEL_FRAGMENT = `varying vec3 vTint; centroid varying vec2 vAt;
${OFFICE_STAGE_DEPTH}
${OFFICE_CRISP}
void main() {
  vec3 c = officeCrisp(float(OFFICE_ATLAS_DEEP)).rgb * vTint;
  if (vAt.x / vAt.y * 0.5 + 0.5 > officeStageDepth()) discard;
  gl_FragColor = vec4(c, 1.0);
}`;

// 세운 그림은 사람 · 화분과 같은 꼭짓점 계산이다(officeTexture.ts): 자리 · 크기 · 늘 화면을 보는 것 · 발밑에 똑바로 선 판의 깊이.
const ART_VERTEX = `${SPAN_VARYING}\n${OFFICE_SPRITE_VERTEX.replace(/\}\s*$/, `${SPAN}\n}`)}`;
// 그림에는 투명도를 이미 곱해 담았다(officeFineTexture): 나누면 빈 점의 색이 섞이지 않은 제 색이다. 옅은 가장자리는 점의 덮인 정도로 낸다.
const ART_FRAGMENT = `varying float vDepth; uniform float hard;
${OFFICE_STAGE_DEPTH}
${OFFICE_CRISP}
void main() {
  vec4 c = officeCrisp(8.0);
  float at = max(vDepth, -1.0) * 0.5 + 0.5;
  if (c.a < hard || vDepth > 1.0 || at > officeStageDepth()) discard;
  gl_FragDepth = at;
  gl_FragColor = vec4(c.rgb / c.a, c.a);
}`;

const STAMP = { stencilWrite: true, stencilFunc: AlwaysStencilFunc, stencilRef: OFFICE_FINE_MARK, stencilZPass: ReplaceStencilOp } as const;

/** 조명을 받는 수조 유리도 일반 소품과 똑같은 깊이 검사와 선명한 그림 읽기를 쓴다.
 * Lambert의 표면색과 자체 발광에 같은 점을 한 번만 읽어 넣는다. */
export function officeFineGlassShader(shader: {
  uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string;
}, view: OfficeFineView): void {
  shader.uniforms.low = view.low;
  shader.uniforms.lens = view.lens;
  shader.vertexShader = `${SPAN_VARYING}
centroid varying vec2 vAt;
${shader.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
    vAt = gl_Position.zw;
    ${SPAN}`);
  // map과 vMapUv는 Lambert 재질이 이미 선언한다.
  const crisp = OFFICE_CRISP.slice(OFFICE_CRISP.indexOf('vec4 officeCrisp')).replace(/\bvUv\b/g, 'vMapUv');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <map_pars_fragment>', `#include <map_pars_fragment>
      centroid varying vec2 vAt;
      ${OFFICE_STAGE_DEPTH}
      ${crisp}`)
    .replace('#include <map_fragment>', `vec4 pane = officeCrisp(3.0);
      if (vAt.x / vAt.y * 0.5 + 0.5 > officeStageDepth()) discard;
      diffuseColor *= pane;`)
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= pane.rgb;');
}

/**
 * 상자로 지은 소품의 재질. 그림은 종류마다 한 장(officeDeskModel 의 atlas)이다. deep 은 쓸 수 있는 밉맵의 끝(모은 그림은 ATLAS_DEEP —
 * 그 너머에서 옆 그림이 섞인다. 한 장짜리 그림은 더 깊이 써도 된다).
 */
export function officeDeskModelMaterial(map: Texture, view: OfficeFineView, deep = ATLAS_DEEP): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { map: { value: map }, low: view.low, lens: view.lens }, defines: { OFFICE_ATLAS_DEEP: deep },
    vertexShader: MODEL_VERTEX, fragmentShader: MODEL_FRAGMENT, ...STAMP,
  });
}

/**
 * 또렷한 세운 그림의 재질(width · height 는 칸). officeFineFace 의 판에 건다. 투명도는 점의 덮인 정도(alphaToCoverage)로만 쓰고 화면에는 적지
 * 않는다(화면의 것을 그대로 둔다): 적으면 옅은 가장자리로 캔버스 뒤의 앱 바탕색이 비쳐, 밝은 화면에서 그림 둘레에 흰 테가 생긴다.
 */
export function officeFineArtMaterial(map: Texture, width: number, height: number, view: OfficeFineView): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { map: { value: map }, size: { value: new Vector2(width, height) }, rot: { value: 0 }, axis: { value: 0 }, low: view.low, lens: view.lens, hard: view.hard },
    vertexShader: ART_VERTEX, fragmentShader: ART_FRAGMENT, alphaToCoverage: true,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: ZeroFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor, ...STAMP,
  });
}

/** 세운 그림의 1×1 판(발밑이 원점). 늘 화면을 보고 서므로, 화면 밖인지는 발에서 사방 한 칸으로 본다. */
export function officeFineFace(): PlaneGeometry {
  const face = new PlaneGeometry(1, 1);
  face.translate(0, 0.5, 0);
  face.boundingSphere = new Sphere(new Vector3(), 1);
  return face;
}

// ─── 고양이(cat/render/CatSprite.ts) ───
//
// 세운 그림과 같은 자리 · 깊이 계산에 둘을 더한다.
//   shift   그림을 화면의 판 안에서 옮긴 만큼(칸). 고양이의 그림은 발보다 아래(앞으로 나온 발 · 꼬리)까지 있고, 하트는 머리 위에 있다.
//   vGround 발밑을 지나는 수평면의 깊이. 발보다 아래의 점은 세운 판이면 바닥 속이 되므로 둘 가운데 앞의 것을 쓴다. 카메라가 그 높이보다 낮으면
//           (1인칭에서 책장 위를 볼 때) 쓰지 않는다.
const CAT_VERTEX = `uniform vec2 size, shift; varying vec2 vUv; varying float vDepth, vGround;
${SPAN_VARYING}
void main() {
  vUv = uv;
  vec2 q = vec2(position.x * size.x, position.y * size.y) + shift;
  vec4 a = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0), bb = projectionMatrix * (a + vec4(q, 0.0, 0.0));
  vec3 toward = vec3(viewMatrix[0][2], 0.0, viewMatrix[2][2]), up = viewMatrix[1].xyz;
  vec3 n = toward.x == 0.0 && toward.z > 0.0 ? viewMatrix[2].xyz : mat3(viewMatrix) * normalize(toward);
  float feet = dot(n, a.xyz), under = dot(up, a.xyz), near = -projectionMatrix[2][2], far = projectionMatrix[3][2] / a.z;
  vDepth = feet > -1e-4 ? -2.0 : near - far * (feet + dot(n.xy, q)) / feet;
  vGround = under > -1e-4 ? 2.0 : near - far * (under + dot(up.xy, q)) / under;
  gl_Position = vec4(bb.xy, 0.0, bb.w);
${SPAN}
}`;
// lead 는 카메라 쪽으로 당긴 만큼(칸), fade 는 1 이 또렷한 것(옅으면 점의 덮인 정도로 낸다), light · lift 는 테라스의 빛(곱하고 더한다).
const CAT_AT = `varying float vDepth, vGround; uniform float lead, fade;
${OFFICE_STAGE_DEPTH}
float catAt(float more) { return clamp(max(min(vDepth, vGround), -1.0) * 0.5 + 0.5 - vCell * (lead + more), 0.0, 1.0); }`;
const CAT_FRAGMENT = `${CAT_AT}
uniform float hard; uniform vec3 light, lift;
${OFFICE_CRISP}
void main() {
  vec4 c = officeCrisp(8.0);
  float at = catAt(0.0);
  if (c.a * fade < hard || at >= 1.0 || at > officeStageDepth()) discard;
  gl_FragDepth = at;
  gl_FragColor = vec4(c.rgb / c.a * light + lift, c.a * fade);
}`;
// 눈빛 · 물빛: 투명도가 있는 점은 갈아 끼우고(눈), 0 인 점은 더한다(물빛). 몸보다 아주 조금 앞이다.
const CAT_GLOW_FRAGMENT = `${CAT_AT}
uniform float power;
${OFFICE_CRISP}
void main() {
  vec4 c = officeCrisp(8.0) * power * fade;
  float at = catAt(0.004);
  if (max(c.a, max(c.r, max(c.g, c.b))) < 0.004 || at >= 1.0 || at > officeStageDepth()) discard;
  gl_FragDepth = at;
  gl_FragColor = c;
}`;
// 발밑의 그림자: 바닥에 누운 타원(size 의 안쪽)을 고양이의 점 단위로 끊어 그린다. 스텐실을 찍지 않는다 — 방의 어둠을 소품에 한 번 더 곱할 때
// 바닥까지 어두워진다. 몸보다 아주 조금 뒤라 발을 덮지 않는다.
const CAT_SHADE_FRAGMENT = `varying float vDepth, vGround; varying vec2 vUv; uniform vec2 size; uniform float ink;
${OFFICE_STAGE_DEPTH}
void main() {
  vec2 at = (floor((vUv - 0.5) * size * 64.0) + 0.5) / (size * 32.0);
  float deep = max(vGround, -1.0) * 0.5 + 0.5;
  if (dot(at, at) > 1.0 || deep >= 1.0 || deep > officeStageDepth()) discard;
  gl_FragDepth = min(1.0, deep + vCell * 0.004);
  gl_FragColor = vec4(0.071, 0.039, 0.063, ink);
}`;

// 바닥에 누운 네모의 그림자(고양이의 상자): 고양이의 점 단위로 끊고 바깥 두 점은 옅다. 고양이의 그림자처럼 스텐실을 찍지 않는다.
const FLOOR_SHADE_VERTEX = `varying vec2 vUv; centroid varying vec2 vAt;
${SPAN_VARYING}
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vAt = gl_Position.zw;
${SPAN}
}`;
const FLOOR_SHADE_FRAGMENT = `varying vec2 vUv; centroid varying vec2 vAt; uniform vec2 size; uniform float ink;
${OFFICE_STAGE_DEPTH}
void main() {
  vec2 all = size * 64.0, at = floor(vUv * all), side = min(at, all - 1.0 - at);
  if (side.x + side.y < 3.0 || vAt.x / vAt.y * 0.5 + 0.5 > officeStageDepth()) discard;
  gl_FragColor = vec4(0.071, 0.039, 0.063, min(side.x, side.y) < 2.0 ? ink * 0.5 : ink);
}`;

// 바닥이나 소파에 드는 볕 한 조각(고양이가 누운 데): 벽에서 멀어질수록 lean 만큼 옆으로 밀린 네모이고, 창살 하나가 가운데를 가른다. 점의 크기는 바닥의
// 햇빛(OfficeDaylight.ts)의 절반이다. 고양이의 몸과 그림자보다 아주 조금 뒤에 놓는다.
const SUN_FRAGMENT = `varying vec2 vUv; centroid varying vec2 vAt; uniform vec2 size, ray; uniform float lean, ink;
${OFFICE_STAGE_DEPTH}
void main() {
  vec2 at = floor((vUv - 0.5) * size * 32.0) + 0.5;
  at.x = abs(at.x - floor(lean * at.y + 0.5));
  vec2 side = ray * 16.0 - vec2(at.x, abs(at.y));
  if (side.x < 0.0 || side.y < 0.0 || side.x + side.y < 1.5 || vAt.x / vAt.y * 0.5 + 0.5 > officeStageDepth()) discard;
  float pane = at.x < 1.0 ? 0.25 : 1.0, edge = min(side.x, side.y) < 1.0 ? 0.55 : 1.0;
  gl_FragDepth = min(1.0, vAt.x / vAt.y * 0.5 + 0.5 + vCell * 0.012);
  gl_FragColor = vec4(1.0, 0.9, 0.62, ink * pane * edge);
}`;

// 도트로 찍는 가는 것(낚싯대와 그 줄 · 매달린 공의 줄 — cat/render/CatThread.ts): 점마다 세계의 자리 하나와, 거기서 화면의 도트로 옮긴 네모(cell 의 xy)다.
// 메시의 원점을 지나는 판의 도트에 맞춰 끊으므로 비스듬한 줄도 고양이의 그림처럼 계단으로 보인다. cell 의 z 는 카메라 쪽으로 당긴 만큼(칸).
const THREAD_VERTEX = `attribute vec3 tint, cell; varying vec3 vTint; varying float vNear; centroid varying vec2 vAt;
${SPAN_VARYING}
void main() {
  vTint = tint; vNear = cell.z;
  vec4 home = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0), at = modelViewMatrix * vec4(position, 1.0);
  float k = home.z < -0.2 && at.z < -0.05 ? home.z / at.z : 1.0;
  at.xy = (home.xy + (floor((at.xy * k - home.xy) * 64.0 + 0.5) + cell.xy) / 64.0) / k;
  gl_Position = projectionMatrix * at;
  vAt = gl_Position.zw;
${SPAN}
}`;
const THREAD_FRAGMENT = `varying vec3 vTint; varying float vNear; centroid varying vec2 vAt; uniform vec3 light, lift;
${OFFICE_STAGE_DEPTH}
void main() {
  float at = clamp(vAt.x / vAt.y * 0.5 + 0.5 - vCell * vNear, 0.0, 1.0);
  if (at > officeStageDepth()) discard;
  gl_FragDepth = at;
  gl_FragColor = vec4(vTint * light + lift, 1.0);
}`;

/** 고양이와 그 곁의 작은 그림. officeFineFace 의 판에 건다. 바꾸는 값은 uniforms 에 그대로 적는다(size · shift 는 칸). */
export function officeFineCatMaterial(map: Texture | null, view: OfficeFineView): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      map: { value: map }, size: { value: new Vector2(1, 1) }, shift: { value: new Vector2() }, lead: { value: 0 }, fade: { value: 1 },
      light: { value: new Vector3(1, 1, 1) }, lift: { value: new Vector3() }, low: view.low, lens: view.lens, hard: view.hard,
    },
    vertexShader: CAT_VERTEX, fragmentShader: CAT_FRAGMENT, alphaToCoverage: true,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: ZeroFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor, ...STAMP,
  });
}

/** 어두운 방에서 방의 어둠을 곱한 뒤 따로 얹는 눈빛 · 물빛. 자리와 크기는 몸의 것을 같이 쓴다. */
export function officeFineCatGlowMaterial(map: Texture | null, body: ShaderMaterial, view: OfficeFineView): ShaderMaterial {
  const { size, shift, lead, fade } = body.uniforms;
  return new ShaderMaterial({
    uniforms: { map: { value: map }, size, shift, lead, fade, power: { value: 1 }, low: view.low, lens: view.lens },
    vertexShader: CAT_VERTEX, fragmentShader: CAT_GLOW_FRAGMENT, transparent: true, depthWrite: false,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
  });
}

/** 발밑의 그림자. size 는 타원의 가로 · 세로(칸)이고 shift 의 y 는 그 절반만큼 내린다. */
export function officeFineCatShadeMaterial(view: OfficeFineView): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { size: { value: new Vector2(1, 1) }, shift: { value: new Vector2() }, ink: { value: 0.28 }, low: view.low, lens: view.lens },
    vertexShader: CAT_VERTEX, fragmentShader: CAT_SHADE_FRAGMENT, transparent: true, depthWrite: false,
    blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
  });
}

/** 바닥에 눕힌 1x1 판에 거는 네모 그림자. 가로 · 세로(칸)는 판을 늘인 크기와 같게 준다. */
export function officeFineFloorShadeMaterial(width: number, depth: number, view: OfficeFineView): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { size: { value: new Vector2(width, depth) }, ink: { value: 0.28 }, low: view.low, lens: view.lens },
    vertexShader: FLOOR_SHADE_VERTEX, fragmentShader: FLOOR_SHADE_FRAGMENT, transparent: true, depthWrite: false,
    blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
  });
}

/** 바닥에 눕힌 1x1 판에 거는 볕 한 조각. size 는 판을 늘인 크기, ray 는 볕의 폭과 길이(칸), lean 은 판의 위쪽(uv 의 +y)으로 한 칸 갈 때 옆으로 밀리는 만큼이다. */
export function officeFineSunMaterial(view: OfficeFineView): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { size: { value: new Vector2(1, 1) }, ray: { value: new Vector2(1, 1) }, lean: { value: 0 }, ink: { value: 0 }, low: view.low, lens: view.lens },
    vertexShader: FLOOR_SHADE_VERTEX, fragmentShader: SUN_FRAGMENT, transparent: true, depthWrite: false,
    blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
  });
}

/** 도트로 찍는 가는 것. light · lift 는 테라스의 빛(곱하고 더한다)이다. */
export function officeFineThreadMaterial(view: OfficeFineView): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { light: { value: new Vector3(1, 1, 1) }, lift: { value: new Vector3() }, low: view.low, lens: view.lens },
    vertexShader: THREAD_VERTEX, fragmentShader: THREAD_FRAGMENT, ...STAMP,
  });
}

/** 줄 순서를 뒤집고(텍스처는 아래 줄부터다) 투명도를 미리 곱해 담는다: 줄여 볼 때 빈 점의 색이 가장자리에 번지지 않게. */
function fineRows(px: OfficePixels, into: Uint8Array): Uint8Array {
  const { w, h, data } = px;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const from = (y * w + x) * 4, to = ((h - 1 - y) * w + x) * 4, a = data[from + 3];
    for (let i = 0; i < 3; i++) into[to + i] = a === 255 ? data[from + i] : Math.round(data[from + i] * a / 255);
    into[to + 3] = a;
  }
  return into;
}

/** 또렷한 그림(과 소품의 모은 그림)을 텍스처로 바꾼다. 작아 보일 때를 위해 줄여 둔 그림도 함께 만든다. */
export function officeFineTexture(px: OfficePixels): DataTexture {
  const texture = new DataTexture(fineRows(px, new Uint8Array(px.w * px.h * 4)), px.w, px.h);
  texture.magFilter = LinearFilter; texture.minFilter = LinearMipmapLinearFilter; texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/**
 * 종이(paper) 위의 그림 — 모니터의 낙서. 빈 점은 종이의 색이고, 줄여 둔 그림(밉맵)은 손으로 만든다: 네 점 가운데 그린 점이 하나라도 있으면
 * 그린 점들만의 평균, 없으면 종이. 보통의 평균이면 1점 선이 멀리서 종이색에 묻혀 흐려지는데, 이렇게 하면 작아 보여도 선이 제 색으로 남는다.
 */
export function officeInkTexture(px: OfficePixels, paper: string): DataTexture {
  const [pr, pg, pb] = officeHexToRgb(paper);
  let w = px.w, h = px.h, rgb = new Uint8Array(w * h * 4), ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // 텍스처는 아래 줄부터다.
    const from = (y * w + x) * 4, at = (h - 1 - y) * w + x, on = px.data[from + 3] === 255;
    ink[at] = on ? 1 : 0;
    rgb.set(on ? [px.data[from], px.data[from + 1], px.data[from + 2], 255] : [pr, pg, pb, 255], at * 4);
  }
  const levels: { data: Uint8Array; width: number; height: number }[] = [{ data: rgb, width: w, height: h }];
  while (w > 1 || h > 1) {
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), next = new Uint8Array(nw * nh * 4), mark = new Uint8Array(nw * nh);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let n = 0, r = 0, g = 0, b = 0;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const sx = Math.min(w - 1, x * 2 + dx), sy = Math.min(h - 1, y * 2 + dy), at = sy * w + sx;
        if (!ink[at]) continue;
        n++; r += rgb[at * 4]; g += rgb[at * 4 + 1]; b += rgb[at * 4 + 2];
      }
      const to = (y * nw + x) * 4;
      mark[y * nw + x] = n > 0 ? 1 : 0;
      next.set(n > 0 ? [Math.round(r / n), Math.round(g / n), Math.round(b / n), 255] : [pr, pg, pb, 255], to);
    }
    levels.push({ data: next, width: nw, height: nh });
    rgb = next; ink = mark; w = nw; h = nh;
  }
  const texture = new DataTexture(levels[0].data, levels[0].width, levels[0].height);
  texture.mipmaps = levels as unknown as DataTexture['mipmaps'];
  texture.magFilter = LinearFilter; texture.minFilter = LinearMipmapLinearFilter; texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** 이미 만든 텍스처에 같은 크기의 그림을 다시 담는다. 크기가 다르면 아무 일도 없고 false. */
export function writeOfficeFineTexture(texture: DataTexture, px: OfficePixels): boolean {
  const image = texture.image as { data: Uint8Array | null; width: number; height: number };
  if (!image.data || image.width !== px.w || image.height !== px.h) return false;
  fineRows(px, image.data);
  texture.needsUpdate = true;
  return true;
}

// ─── 상자들을 형상 하나로 ───

/** 모은 그림에서 그림마다 둘레에 두는 여백(점). 가장자리의 색으로 채운다. 8점이면 1/8 로 줄인 그림(3단)까지 옆 그림이 섞이지 않는다. */
const ATLAS_PAD = 8, ATLAS_DEEP = 3;
const eights = (n: number) => Math.ceil(n / ATLAS_PAD) * ATLAS_PAD;

export interface OfficeDeskModel {
  geometry: BufferGeometry;
  /** 붙이는 그림들을 모은 한 장. 왼쪽 끝은 색만 칠한 면이 쓰는 흰 자리다. */
  atlas: OfficePixels;
  boxes: number;
}

/**
 * 붓으로 그린 상자들을 형상 하나로 모은다. 면마다 무엇을 입히는지는 가구의 상자(OfficeFurnitureKit.box)와 같다: 2 위 · 4 앞 · 나머지는
 * 옆의 색이고, faces 가 있으면 그 면만 그것으로. 색은 꼭짓점에(tint), 그림은 atlas 의 제자리를 가리키는 그림 좌표로 담는다.
 */
export function officeDeskModel(draw: (pen: OfficeFurniturePen<null>) => void): OfficeDeskModel {
  const position: number[] = [], uv: number[] = [], tint: number[] = [], index: number[] = [], painted: Array<{ at: number; key: string }> = [];
  const pictures = new Map<string, { px: OfficePixels; x: number }>();
  let boxes = 0, wide = ATLAS_PAD * 2, tall = ATLAS_PAD * 2;
  const wear = (face: OfficeFace) => {
    const first = tint.length / 3;
    if (typeof face === 'string') { const { r, g, b } = officeColor(face); for (let i = 0; i < 4; i++) tint.push(r, g, b); return; }
    for (let i = 0; i < 4; i++) tint.push(1, 1, 1);
    painted.push({ at: first, key: face.key });
    if (pictures.has(face.key)) return;
    const px = face.paint();
    pictures.set(face.key, { px, x: wide + ATLAS_PAD });
    wide += eights(px.w + ATLAS_PAD * 2); tall = Math.max(tall, eights(px.h + ATLAS_PAD * 2));
  };
  draw({
    box(_parent, w, h, d, x, y, z, top, front, side, faces) {
      const shape = new BoxGeometry(w, h, d).translate(x, y + h / 2, z), base = position.length / 3;
      // 상자의 꼭짓점은 면마다 넷씩이다: +x, -x, +y, -y, +z, -z.
      for (const face of [side, side, top, side, front, side].map((own, at) => faces?.[at] ?? own)) wear(face);
      position.push(...shape.getAttribute('position').array); uv.push(...shape.getAttribute('uv').array);
      for (const corner of shape.getIndex()!.array) index.push(base + corner);
      boxes++;
    },
    // 책상 소품은 상자로만 짓는다(tests/officeDeskTop.test.ts).
    flat() {}, upright() {},
  });
  // 그림마다 제 자리와 그 둘레의 여백을 채운다. 나머지(흰 자리 포함)는 희다.
  const atlas = createOfficePixels(wide, tall);
  atlas.data.fill(255);
  for (const { px, x } of pictures.values()) {
    for (let ay = 0; ay < tall; ay++) for (let ax = x - ATLAS_PAD; ax < x - ATLAS_PAD + eights(px.w + ATLAS_PAD * 2); ax++) {
      const sx = Math.min(px.w - 1, Math.max(0, ax - x)), sy = Math.min(px.h - 1, Math.max(0, ay - ATLAS_PAD)), from = (sy * px.w + sx) * 4, to = (ay * wide + ax) * 4;
      atlas.data[to] = px.data[from]; atlas.data[to + 1] = px.data[from + 1]; atlas.data[to + 2] = px.data[from + 2];
    }
  }
  const places = new Map(painted.map(({ at, key }) => [at, pictures.get(key)!]));
  for (let at = 0; at < uv.length / 2; at += 4) {
    const place = places.get(at);
    for (let i = at; i < at + 4; i++) {
      uv[i * 2] = (place ? place.x + uv[i * 2] * place.px.w : ATLAS_PAD) / wide;
      uv[i * 2 + 1] = 1 - (place ? ATLAS_PAD + (1 - uv[i * 2 + 1]) * place.px.h : ATLAS_PAD) / tall;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setAttribute('tint', new Float32BufferAttribute(tint, 3));
  geometry.setIndex(index);
  return { geometry, atlas, boxes };
}
