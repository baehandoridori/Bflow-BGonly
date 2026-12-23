/**
 * 사무실 불을 끈 실내(v1.172.0) — 사무실 장면의 재질을 '빛을 받는' 재질로 바꿔 끼운다. 밤 사무실 실험실(office-lab/stage/labLit.ts)에서 옮겨 왔다.
 *
 * 사무실(OfficeScene)은 빛이 없는 재질(MeshBasicMaterial, 세워 둔 그림의 ShaderMaterial)로 짓는다. 불이 꺼진 동안만 장마다 훑어, 각 재질의
 * '쌍둥이'(MeshLambertMaterial)를 만들어 끼운다(sync). 사무실 코드는 자기 재질을 계속 만지므로(벽 내리기 · 걷는 그림 · 문 열기), 쌍둥이와
 * 원래 재질 사이를 장마다 맞춘다 — 어느 쪽에서 바뀌었든 바뀐 쪽을 따른다. 불이 켜지면 원래 재질을 그대로 되돌려 끼운다(restore) — 그 뒤의
 * 사무실은 불을 끈 적이 없는 사무실과 같은 재질 · 같은 그림이다.
 *
 * 도트다운 빛:
 *  - 직접광(손전등 · 창빛 · 모니터)의 세기를 몇 단으로 끊고(bands), 단 사이는 4×4 바이어 무늬로 점을 섞는다(dither). 그림판이 낮은
 *    해상도라 무늬 한 칸이 도트 한 칸이다 — 손으로 찍은 도트 명암처럼 보인다. 주변광 · 하늘빛은 끊지 않는다(어두운 방이 점 없이 매끈하다).
 *  - 세워 둔 그림(사람 · 화분)은 그림에서 뽑은 노멀 맵(officeLitNormals.ts)으로 옆에서 온 빛에 둥글게 밝아진다.
 *  - 세워 둔 그림의 그림자는 **빛 쪽을 보고 선 판**으로 그린다: 손전등이 옆에서 비춰도 납작한 선이 아니라 사람 모양 그림자가 진다.
 */
import {
  AlwaysStencilFunc, DoubleSide, MeshBasicMaterial, MeshDepthMaterial, MeshDistanceMaterial, MeshLambertMaterial, ReplaceStencilOp, ShaderChunk,
} from 'three';
import type { Color, Material, Mesh, Object3D, ShaderMaterial, Side, Texture, Vector2 } from 'three';
import { OFFICE_SPRITE_VERTEX, OFFICE_GHOST_GLSL } from '../officeTexture.ts';
import { readOfficeRenderSettings } from '../officeRenderSettings.ts';
import { OFFICE_LIT_GLASS_MARK, officeFineGlassShader, type OfficeFineView } from '../officeDeskFine.ts';
import { OfficeLitNormals } from './officeLitNormals.ts';
import { OFFICE_LIGHT_LOOK } from '../../domain/officeLightSky.ts';

/** 모든 빛 재질이 같이 쓰는 값(장면 전체의 도트 명암 설정). */
export interface OfficeLightLook {
  /** 빛의 단 수. 0 이면 끊지 않는다(매끈한 빛). */
  bands: { value: number };
  /** 단 사이 점 섞기의 세기(0~1.5). */
  dither: { value: number };
}

/** 실험실이 만든 빛 재질(장마다 바꿔 끼울 대상이 아니다). */
const LIT_MADE = new WeakSet<Material>();

export function createOfficeLightLook(): OfficeLightLook {
  return { bands: { value: OFFICE_LIGHT_LOOK.bands }, dither: { value: OFFICE_LIGHT_LOOK.dither } };
}

const BAYER = [
  'uniform float labBands; uniform float labDither;',
  'const float LAB_BAYER[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);',
  'float labBayer4(vec2 p) { ivec2 q = ivec2(mod(floor(p), 4.0)); return (LAB_BAYER[q.x + q.y * 4] + 0.5) / 16.0; }',
].join('\n');

// 직접광(손전등 · 창빛 · 모니터 · 불 같은 점 · 스포트 빛)의 세기만 단으로 끊는다. 색(빛의 색조)은 그대로 두고 크기만 끊는다.
// 주변광 · 하늘빛은 끊지 않고 그대로 더한다 — 고르게 어두운 방이 단 사이에 걸리면 화면 전체가 점 무늬가 되기 때문이다
// (한솔 2026-12-19 '형광등 껐을 때 전체적으로 도트가 나와서 징그럽다'). 그래서 단 경계와 점 섞기는 빛 웅덩이의 가장자리에만 생긴다.
//
// 노출 누르기: 받은 빛 전체(직접광 + 주변광, 1 = 빛 없는 그림과 같은 밝기)가 1 을 넘으면 1.55 쪽으로 부드럽게 눌러 담는다 — 불 ·
// 한낮 해 · 창빛 두 개가 겹친 곳이 하얗게 타 버리지 않고 바닥의 색이 남게(한솔 2026-12-19). 1 까지는 그대로라 형광등 100% 의
// 원래 색은 바뀌지 않는다.
const BANDS = [
  '#include <aomap_fragment>',
  '{',
  '  vec3 labBase = max(diffuseColor.rgb, vec3(0.015)) * RECIPROCAL_PI;',
  '  vec3 labIrr = reflectedLight.directDiffuse / labBase / PI;',
  '  vec3 labAmb = reflectedLight.indirectDiffuse / labBase / PI;',
  '  vec3 labSum = labIrr + labAmb;',
  '  float labT = max(max(labSum.r, labSum.g), labSum.b);',
  '  if (labT > 1.0) {',
  '    float labK = (1.0 + 0.55 * (1.0 - exp(-(labT - 1.0) / 0.55))) / labT;',
  '    labIrr *= labK; labAmb *= labK;',
  '    reflectedLight.indirectDiffuse = labAmb * PI * labBase;',
  '  }',
  '  float labL = max(max(labIrr.r, labIrr.g), labIrr.b);',
  '  if (labBands > 0.5 && labL > 1e-5) {',
  '    vec3 labHue = labIrr / labL;',
  '    float labS = sqrt(labL);',
  '    float labD = (labBayer4(gl_FragCoord.xy) - 0.5) * labDither;',
  '    float labQ = max(floor(labS * labBands + 0.5 + labD) / labBands, 0.0);',
  '    labIrr = labHue * labQ * labQ;',
  '  }',
  '  reflectedLight.directDiffuse = labIrr * PI * labBase;',
  '}',
].join('\n');

type Shader = { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string };

function injectBands(shader: Shader, look: OfficeLightLook): void {
  shader.uniforms.labBands = look.bands;
  shader.uniforms.labDither = look.dither;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${BAYER}`)
    .replace('#include <aomap_fragment>', BANDS);
}

/** 실험실의 평범한 빛 재질(바닥 · 벽 · 상자 · 모드가 만드는 물체). */
export function officeLitMaterial(look: OfficeLightLook, params: ConstructorParameters<typeof MeshLambertMaterial>[0] = {}): MeshLambertMaterial {
  const material = new MeshLambertMaterial(params);
  material.onBeforeCompile = (shader) => injectBands(shader as unknown as Shader, look);
  material.customProgramCacheKey = () => 'office-lit-flat';
  LIT_MADE.add(material);
  return material;
}

/** 소등한 사무실의 발광 유리. 일반 가구와 같은 빛·명암·그림자에 소품의 가림 검사만 더한다. */
export function officeLitTankMaterial(look: OfficeLightLook, source: MeshBasicMaterial, view: OfficeFineView): MeshLambertMaterial {
  const material = officeLitMaterial(look, {
    map: source.map, color: source.color, emissiveMap: source.map,
    stencilWrite: true, stencilFunc: AlwaysStencilFunc, stencilRef: OFFICE_LIT_GLASS_MARK, stencilZPass: ReplaceStencilOp,
  });
  material.emissive.setScalar(source.userData.officeEmission);
  material.onBeforeCompile = shader => {
    injectBands(shader, look);
    officeFineGlassShader(shader, view);
  };
  material.customProgramCacheKey = () => 'office-lit-tank';
  return material;
}

// ─── 세워 둔 그림 ───────────────────────────────────────────────────────────────────────────────

export interface OfficeLitSpriteUniforms {
  map: { value: Texture | null };
  size: { value: Vector2 };
  rot: { value: number };
  axis?: { value: number };
  ghost?: { value: number };
}

const SPRITE_VERTEX_HEAD = 'uniform vec2 size; uniform float rot; uniform float axis; varying float vLabDepth; varying vec3 vLabRight; varying vec3 vLabUp;';

// 세워 둔 판의 기준: 카메라의 오른쪽(수평) · 위 · 카메라 쪽을 보는 면. 빛 계산은 이 판 위의 점에서 한다.
const SPRITE_NORMAL = [
  'vec3 labRightW = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]) + vec3(1e-6, 0.0, 0.0));',
  'vec3 labNormalW = cross(labRightW, vec3(0.0, 1.0, 0.0));',
  'vec3 transformedNormal = normalize(mat3(viewMatrix) * labNormalW);',
  'vLabRight = normalize(mat3(viewMatrix) * labRightW);',
  'vLabUp = normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0));',
].join('\n');

// 사무실 스프라이트와 같은 자리 · 같은 깊이(OFFICE_SPRITE_VERTEX 를 옮겨 적음) + 빛 계산용 세계 자리.
const SPRITE_PROJECT = [
  'vec2 labQ = vec2(position.x * size.x, (position.y - 0.5) * size.y + axis);',
  'float labC = cos(rot), labSn = sin(rot);',
  'labQ = vec2(labQ.x * labC - labQ.y * labSn, labQ.x * labSn + labQ.y * labC) + vec2(0.0, 0.5 * size.y - axis);',
  'vec4 labA = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
  'vec4 labBB = projectionMatrix * (labA + vec4(labQ, 0.0, 0.0));',
  'vec3 labToward = vec3(viewMatrix[0][2], 0.0, viewMatrix[2][2]);',
  'vec3 labN = labToward.x == 0.0 && labToward.z > 0.0 ? viewMatrix[2].xyz : mat3(viewMatrix) * normalize(labToward);',
  'float labFeet = dot(labN, labA.xyz), labHere = labFeet + dot(labN.xy, labQ);',
  'vLabDepth = labFeet > -1e-4 ? -2.0 : -projectionMatrix[2][2] - projectionMatrix[3][2] * labHere / (labFeet * labA.z);',
  'vec3 labAnchorW = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;',
  'vec3 labWorldP = labAnchorW + labRightW * labQ.x + vec3(0.0, 1.0, 0.0) * labQ.y + labNormalW * 0.02;',
  // 빛은 사람 하나를 한 덩어리로 비춘다: 빛의 거리 · 원뿔은 판 가운데(허리 높이) 한 점에서 잰다 — 원뿔 끝이나 가까운 빛이 몸을
  // 반만 비추지 않게. 그림자는 세로로만 달리 보고(앞의 책상이 다리를 가리는 것), 가로로는 판 가운데 · 조금 카메라 쪽에서 본다 —
  // 빛 쪽을 보고 선 내 그림자 판에 내 몸의 반이 가려지지 않게.
  'vec3 labLightP = labAnchorW + vec3(0.0, 0.5 * size.y - axis, 0.0) + labNormalW * 0.15;',
  // 발 언저리는 바닥과 너무 가까워 바닥에 가린 것으로 잘못 읽힌다 — 무릎 높이(0.4칸) 아래는 무릎 높이에서 본다.
  'vec3 labShadowP = labAnchorW + vec3(0.0, max(labQ.y, 0.4), 0.0) + labNormalW * 0.15;',
  'vec4 mvPosition = viewMatrix * vec4(labLightP, 1.0);',
  'gl_Position = vec4(labBB.xy, 0.0, labBB.w);',
].join('\n');

// 세워 둔 그림은 앞에서 온 빛이든 등 뒤에서 온 빛이든 밝아진다(옆에서 오면 반). 빛 받는 면이 늘 카메라 쪽이라 — 손전등 빛 속에 서
// 있으면 어느 쪽에서 비추든 몸 전체가 보이게.
// 허리 높이 한 점에서 재므로 바닥보다 빛에 가깝다 — 그만큼(0.6) 덜어 정면으로 비춰도 하얗게 날아가지 않게.
const SPRITE_LAMBERT = ShaderChunk.lights_lambert_pars_fragment.replace(
  'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
  'float dotNL = 0.6 * saturate( abs( dot( geometryNormal, directLight.direction ) ) * 0.5 + 0.5 );',
);

const SPRITE_FRAGMENT_HEAD = [
  'uniform float ghost; varying float vLabDepth; varying vec3 vLabRight; varying vec3 vLabUp;',
  '#ifdef LAB_NORMALS', 'uniform sampler2D labNormal;', '#endif',
].join('\n');

const SPRITE_DEPTH = [
  '#include <alphatest_fragment>',
  'if (vLabDepth > 1.0) discard;',
  OFFICE_GHOST_GLSL('diffuseColor.rgb'),
  'gl_FragDepth = max(vLabDepth, -1.0) * 0.5 + 0.5;',
].join('\n');

const SPRITE_NORMAL_MAP = [
  '#ifdef LAB_NORMALS',
  '  vec3 labNm = texture2D(labNormal, vMapUv).xyz * 2.0 - 1.0;',
  '  normal = normalize(vLabRight * labNm.x + vLabUp * labNm.y + normal * max(labNm.z, 0.2));',
  '#endif',
].join('\n');

// 그림자 판: 빛(그림자를 그리는 카메라) 쪽을 보고 선다. 그래서 그림자는 늘 그 그림의 모양이다.
const SHADOW_HEAD = 'uniform vec2 size; uniform float rot; uniform float axis;';
const SHADOW_PROJECT = [
  'vec3 labAnchorW = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;',
  'vec3 labTo = cameraPosition - labAnchorW;',
  'vec2 labH = labTo.xz; float labHl = length(labH); labH = labHl > 1e-4 ? labH / labHl : vec2(0.0, 1.0);',
  'vec3 labRightW = vec3(labH.y, 0.0, -labH.x);',
  'vec2 labQ = vec2(position.x * size.x, (position.y - 0.5) * size.y + axis);',
  'float labC = cos(rot), labSn = sin(rot);',
  'labQ = vec2(labQ.x * labC - labQ.y * labSn, labQ.x * labSn + labQ.y * labC) + vec2(0.0, 0.5 * size.y - axis);',
  // 그림자 판은 빛에서 조금 먼 쪽(0.3칸)에 세운다 — 빛이 등 뒤에서 와도 그 사람 자신은 자기 그림자에 가리지 않게.
  'vec3 labWorldP = labAnchorW + labRightW * labQ.x + vec3(0.0, 1.0, 0.0) * labQ.y - vec3(labH.x, 0.0, labH.y) * 0.3;',
  'vec4 mvPosition = viewMatrix * vec4(labWorldP, 1.0);',
  'gl_Position = projectionMatrix * mvPosition;',
].join('\n');

export interface OfficeLitSpriteMaterials {
  lit: MeshLambertMaterial & { uniforms: OfficeLitSpriteUniforms };
  depth: MeshDepthMaterial;
  distance: MeshDistanceMaterial;
  uniforms: OfficeLitSpriteUniforms;
  normal: { value: Texture | null };
}

/**
 * 세워 둔 그림의 빛 재질 세 벌(보이는 것 · 손전등 같은 빛의 그림자 · 점광원의 그림자). uniforms 를 주면 그것을 같이 쓴다(사무실
 * 재질의 uniforms — 사무실이 걷는 그림을 바꾸면 그대로 따라온다).
 */
export function officeLitSpriteMaterials(look: OfficeLightLook, uniforms: OfficeLitSpriteUniforms): OfficeLitSpriteMaterials {
  const normal = { value: null as Texture | null };
  const lit = new MeshLambertMaterial({ map: uniforms.map.value, alphaTest: 0.5, side: DoubleSide }) as MeshLambertMaterial & { uniforms: OfficeLitSpriteUniforms };
  // 사무실 코드는 (mesh.material as ShaderMaterial).uniforms.map / rot 을 고친다 — 같은 객체를 달아 둔다.
  lit.uniforms = uniforms;
  lit.onBeforeCompile = (raw) => {
    const shader = raw as unknown as Shader;
    shader.uniforms.size = uniforms.size;
    shader.uniforms.rot = uniforms.rot;
    shader.uniforms.axis = uniforms.axis ?? { value: 0 };
    shader.uniforms.ghost = uniforms.ghost ?? { value: 0 };
    shader.uniforms.labNormal = normal;
    injectBands(shader, look);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SPRITE_VERTEX_HEAD}`)
      .replace('#include <defaultnormal_vertex>', SPRITE_NORMAL)
      .replace('#include <project_vertex>', SPRITE_PROJECT)
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(labShadowP, 1.0);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SPRITE_FRAGMENT_HEAD}`)
      .replace('#include <lights_lambert_pars_fragment>', SPRITE_LAMBERT)
      .replace('#include <alphatest_fragment>', SPRITE_DEPTH)
      .replace('#include <normal_fragment_maps>', SPRITE_NORMAL_MAP);
  };
  lit.customProgramCacheKey = () => (normal.value ? 'office-lit-sprite-n' : 'office-lit-sprite');
  if (lit.defines === undefined) lit.defines = {};
  const depth = new MeshDepthMaterial({ map: uniforms.map.value, alphaTest: 0.5, side: DoubleSide });
  depth.onBeforeCompile = (raw) => {
    const shader = raw as unknown as Shader;
    shader.uniforms.size = uniforms.size; shader.uniforms.rot = uniforms.rot; shader.uniforms.axis = uniforms.axis ?? { value: 0 };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${SHADOW_HEAD}`).replace('#include <project_vertex>', SHADOW_PROJECT);
  };
  depth.customProgramCacheKey = () => 'office-lit-sprite-depth';
  const distance = new MeshDistanceMaterial({ map: uniforms.map.value, alphaTest: 0.5, side: DoubleSide });
  distance.onBeforeCompile = (raw) => {
    const shader = raw as unknown as Shader;
    shader.uniforms.size = uniforms.size; shader.uniforms.rot = uniforms.rot; shader.uniforms.axis = uniforms.axis ?? { value: 0 };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${SHADOW_HEAD}`)
      .replace('#include <project_vertex>', SHADOW_PROJECT).replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(labWorldP, 1.0);');
  };
  distance.customProgramCacheKey = () => 'office-lit-sprite-distance';
  LIT_MADE.add(lit);
  return { lit, depth, distance, uniforms, normal };
}

/** 노멀 맵을 켜고 끈다(켜고 끌 때만 재질을 다시 짓는다). */
function setSpriteNormal(set: OfficeLitSpriteMaterials, normal: Texture | null): void {
  const had = set.normal.value !== null;
  set.normal.value = normal;
  const defines = set.lit.defines as Record<string, string>;
  if (normal && !had) { defines.LAB_NORMALS = ''; set.lit.needsUpdate = true; }
  if (!normal && had) { delete defines.LAB_NORMALS; set.lit.needsUpdate = true; }
}

// ─── 사무실 재질 바꿔 끼우기 ────────────────────────────────────────────────────────────────────

interface FlatSnap {
  map: Texture | null; color: number; opacity: number; transparent: boolean; visible: boolean; alphaTest: number;
  depthWrite: boolean; depthTest: boolean; colorWrite: boolean; side: Side;
}

function flatSnap(material: MeshBasicMaterial | MeshLambertMaterial): FlatSnap {
  return {
    map: material.map, color: material.color.getHex(), opacity: material.opacity, transparent: material.transparent, visible: material.visible,
    alphaTest: material.alphaTest, depthWrite: material.depthWrite, depthTest: material.depthTest, colorWrite: material.colorWrite, side: material.side,
  };
}

// 같은 재질이 여러 가구의 여섯 면에 반복된다. 바뀌지 않았을 때는 두 색을 매번
// 16진수로 변환하고 두 재질의 상태를 새로 복사하지 않고, 직전 원색과 속성을 바로 비교한다.
type MatchState = { last: FlatSnap; r: number; g: number; b: number; frame: number };
function unchanged(m: MeshBasicMaterial | MeshLambertMaterial, state: MatchState): boolean {
  const s = state.last;
  return m.color.r === state.r && m.color.g === state.g && m.color.b === state.b &&
    m.map === s.map && m.opacity === s.opacity && m.transparent === s.transparent && m.visible === s.visible &&
    m.alphaTest === s.alphaTest && m.depthWrite === s.depthWrite && m.depthTest === s.depthTest &&
    m.colorWrite === s.colorWrite && m.side === s.side;
}

const SHADER_KEYS = ['map', 'opacity', 'transparent', 'visible', 'alphaTest', 'depthWrite', 'depthTest', 'colorWrite', 'side'] as const;

function isSpriteShader(material: Material): material is ShaderMaterial & { uniforms: OfficeLitSpriteUniforms } {
  const shader = material as ShaderMaterial;
  return !!shader.isShaderMaterial && shader.vertexShader === OFFICE_SPRITE_VERTEX && !!shader.uniforms?.map && !!shader.uniforms?.size && shader.fragmentShader.includes('c.a < 0.5') && !shader.fragmentShader.includes('fade');
}

/**
 * 사무실 장면을 장마다 훑어 재질을 빛 재질로 바꿔 끼우고 맞춘다. 모르는 ShaderMaterial(가스 같은 것)은 그대로 둔다(빛을 받지 않는다).
 */
export class OfficeLitSwap {
  readonly normals = new OfficeLitNormals();
  private readonly twinOf = new WeakMap<Material, Material>();
  private readonly sourceOf = new WeakMap<Material, Material>();
  private readonly snaps = new WeakMap<Material, MatchState>();
  private frame = 0;
  private readonly sprites = new WeakMap<Material, OfficeLitSpriteMaterials>();
  private readonly made = new Set<Material>();
  /** 바꿔 끼우지 못한(모르는) 재질 수 — 확인용. */
  unknown = 0;

  private readonly look: OfficeLightLook;
  constructor(look: OfficeLightLook) { this.look = look; }

  sync(root: Object3D): void {
    const frame = readOfficeRenderSettings().optimized ? ++this.frame : 0;
    let unknown = 0;
    root.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh || mesh.userData.labSkip) return;
      const current = mesh.material;
      if (!Array.isArray(current) && LIT_MADE.has(current) && !this.sourceOf.has(current)) return;
      if (Array.isArray(current)) {
        // 면마다 다른 재질(상자 — 벽 · 가구): 묶음째 쌍둥이 묶음으로 바꾼다.
        let sources = this.arrays.get(current);
        if (!sources) {
          const twins = current.map((material) => this.twinFor(material) ?? material);
          if (twins.every((twin, i) => twin === current[i])) { unknown += 1; return; }
          sources = [...current];
          this.arrays.set(twins, sources);
          this.origins.set(twins, current);
          this.remember(mesh);
          mesh.material = twins;
          mesh.receiveShadow = true;
          mesh.castShadow = sources.some((material) => !material.transparent && material.colorWrite !== false && material.visible);
          return;
        }
        const twins = current;
        for (let i = 0; i < twins.length; i++) {
          // 사무실이 묶음의 한 칸을 새 재질로 바꿔 끼웠으면 그것을 원본으로 삼는다.
          if (!this.sourceOf.has(twins[i]) && twins[i] !== sources[i]) {
            const fresh = this.twinFor(twins[i]);
            if (fresh) { sources[i] = twins[i]; twins[i] = fresh; }
          }
          if (twins[i] !== sources[i]) this.match(sources[i], twins[i], mesh, false, frame);
        }
      } else {
        let source = this.sourceOf.get(current);
        let twin: Material | undefined = current;
        if (!source) {
          source = current;
          twin = this.twinFor(source);
          if (!twin) { unknown += 1; return; }
          this.remember(mesh);
          mesh.material = twin;
          this.dress(mesh, source, twin);
        }
        this.match(source, twin, mesh, true, frame);
      }
      if (mesh.userData.labNoCast) mesh.castShadow = false;
    });
    this.unknown = unknown;
  }

  /** 쌍둥이 묶음 → 원본 묶음(의 사본). */
  private readonly arrays = new WeakMap<Material[], Material[]>();
  /** 쌍둥이 묶음 → 사무실이 끼워 두었던 그 묶음 객체(되돌릴 때 같은 객체를 다시 끼운다 — 사무실이 그 묶음을 쥐고 있을 수 있다). */
  private readonly origins = new WeakMap<Material[], Material[]>();
  /** 원래 재질을 끼울 때 함께 되돌릴 그림자 설정(처음 끼우기 전의 것). */
  private readonly before = new WeakMap<Mesh, { cast: boolean; receive: boolean; depth: Material | undefined; distance: Material | undefined }>();

  /**
   * 끼운 쌍둥이를 모두 원래 재질로 되돌린다(불이 켜졌다). 쌍둥이는 버리지 않고 기억해 둔다 — 다시 불을 끄면 그대로 다시 끼운다(재질을 새로
   * 짓지 않아 멈칫하지 않는다). 쌍둥이에 생긴 바뀜(사무실이 끼운 쪽을 고친 것)은 되돌리기 전에 원래 재질로 옮겨 둔다.
   */
  restore(root: Object3D): void {
    root.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      const current = mesh.material;
      if (Array.isArray(current)) {
        const sources = this.arrays.get(current);
        if (!sources) return;
        for (let i = 0; i < current.length; i++) if (current[i] !== sources[i]) this.match(sources[i], current[i], mesh, false);
        const origin = this.origins.get(current) ?? [];
        sources.forEach((material, i) => { origin[i] = material; });
        origin.length = sources.length;
        mesh.material = origin;
      } else {
        const source = this.sourceOf.get(current);
        if (!source) return;
        this.match(source, current, mesh, true);
        mesh.material = source;
      }
      const was = this.before.get(mesh);
      if (was) {
        mesh.castShadow = was.cast; mesh.receiveShadow = was.receive;
        mesh.customDepthMaterial = was.depth; mesh.customDistanceMaterial = was.distance;
        this.before.delete(mesh);
      }
    });
  }

  /** 처음 끼우기 바로 앞의 그림자 설정을 적어 둔다(되돌릴 때 쓴다). */
  private remember(mesh: Mesh): void {
    if (!this.before.has(mesh)) this.before.set(mesh, { cast: mesh.castShadow, receive: mesh.receiveShadow, depth: mesh.customDepthMaterial, distance: mesh.customDistanceMaterial });
  }

  private twinFor(source: Material): Material | undefined {
    const known = this.twinOf.get(source);
    if (known) return known;
    let twin: Material | undefined;
    if ((source as MeshBasicMaterial).isMeshBasicMaterial) {
      const basic = source as MeshBasicMaterial;
      const lit = officeLitMaterial(this.look, {
        map: basic.map, color: basic.color, vertexColors: basic.vertexColors, transparent: basic.transparent, opacity: basic.opacity, alphaTest: basic.alphaTest,
        side: basic.side, depthWrite: basic.depthWrite, depthTest: basic.depthTest, colorWrite: basic.colorWrite, visible: basic.visible,
      });
      // 수조 유리는 안쪽 조명에 비친 본래 색을 남기고, 바깥에서 오는 빛을 그 위에 받는다.
      if (basic.map && basic.userData.officeEmission) {
        lit.emissiveMap = basic.map;
        lit.emissive.setScalar(basic.userData.officeEmission);
      }
      lit.polygonOffset = basic.polygonOffset; lit.polygonOffsetFactor = basic.polygonOffsetFactor; lit.polygonOffsetUnits = basic.polygonOffsetUnits;
      const { r, g, b } = basic.color;
      this.snaps.set(lit, { last: flatSnap(basic), r, g, b, frame: 0 });
      twin = lit;
    } else if (isSpriteShader(source)) {
      const set = officeLitSpriteMaterials(this.look, (source as ShaderMaterial & { uniforms: OfficeLitSpriteUniforms }).uniforms);
      this.sprites.set(set.lit, set);
      twin = set.lit;
      this.made.add(set.depth); this.made.add(set.distance);
    }
    // 보드(화이트보드 · 공지 · 일정표)의 구멍은 그대로 둔다(모르는 재질): 사무실은 그 자리에 또렷한 보드를 따로 그리고, 무대가 방의 밝기만큼 어둡게 곱한다.
    if (!twin) return undefined;
    this.twinOf.set(source, twin);
    this.sourceOf.set(twin, source);
    this.made.add(twin);
    return twin;
  }

  /** 처음 끼울 때: 그림자를 드리우고 받을지. */
  private dress(mesh: Mesh, source: Material, twin: Material): void {
    const sprite = this.sprites.get(twin);
    if (sprite) {
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.customDepthMaterial = sprite.depth; mesh.customDistanceMaterial = sprite.distance;
      return;
    }
    const basic = source as MeshBasicMaterial;
    mesh.receiveShadow = true;
    mesh.castShadow = !basic.transparent && basic.colorWrite !== false;
  }

  /** 원래 재질과 쌍둥이를 맞춘다. 바뀐 쪽을 따른다. */
  private match(source: Material, twin: Material, mesh: Mesh, single: boolean, frame = 0): void {
    const sprite = this.sprites.get(twin);
    if (sprite) {
      const map = sprite.uniforms.map.value;
      if (sprite.lit.map !== map) {
        sprite.lit.map = map; sprite.depth.map = map; sprite.distance.map = map;
      }
      setSpriteNormal(sprite, this.normals.normalOf(map));
      // 원래 재질의 보이기 · 쓰기 설정(사무실이 벽 너머 비침 등에 쓴다)을 따른다.
      for (const key of SHADER_KEYS) if (key !== 'map' && key !== 'alphaTest' && key !== 'side') (sprite.lit as unknown as Record<string, unknown>)[key] = (source as unknown as Record<string, unknown>)[key];
      return;
    }
    const state = this.snaps.get(twin);
    if (!state) return;
    const last = state.last;
    const from = source as MeshBasicMaterial, to = twin as MeshLambertMaterial;
    if (frame) {
      if (state.frame === frame) return;
      state.frame = frame;
      if (unchanged(from, state) && unchanged(to, state)) return;
    }
    const s = flatSnap(from), t = flatSnap(to);
    let rebuild = false;
    const next = { ...last };
    for (const key of Object.keys(last) as Array<keyof FlatSnap>) {
      if (s[key] !== last[key]) {
        if (key === 'color') to.color.copy(from.color as Color); else (to as unknown as Record<string, unknown>)[key] = s[key];
        (next as Record<string, unknown>)[key] = s[key];
      } else if (t[key] !== last[key]) {
        if (key === 'color') from.color.copy(to.color); else (from as unknown as Record<string, unknown>)[key] = t[key];
        (next as Record<string, unknown>)[key] = t[key];
      } else continue;
      if (key === 'transparent' || key === 'side' || key === 'alphaTest' || (key === 'map' && (last.map === null) !== (next.map === null))) rebuild = true;
    }
    if (rebuild) {
      to.needsUpdate = true;
      if (single) mesh.castShadow = !to.transparent && to.colorWrite !== false;
    }
    state.last = next;
    state.r = from.color.r; state.g = from.color.g; state.b = from.color.b;
  }

  dispose(): void {
    for (const material of this.made) material.dispose();
    this.made.clear();
    this.normals.dispose();
  }
}
