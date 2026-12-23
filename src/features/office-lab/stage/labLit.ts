/**
 * 실험실 — 사무실 장면의 재질을 '빛을 받는' 재질로 바꿔 끼운다.
 *
 * 사무실(OfficeScene)은 빛이 없는 재질(MeshBasicMaterial, 세워 둔 그림의 ShaderMaterial)로 짓는다. 실험실은 그 장면을 그대로 지은 뒤
 * 장마다 훑어, 각 재질의 '쌍둥이'(MeshLambertMaterial)를 만들어 끼운다. 사무실 코드는 자기 재질을 계속 만지므로(벽 내리기 · 걷는 그림 ·
 * 문 열기), 쌍둥이와 원래 재질 사이를 장마다 맞춘다 — 어느 쪽에서 바뀌었든 바뀐 쪽을 따른다.
 *
 * 도트다운 빛:
 *  - 직접광(손전등 · 창빛 · 모니터 등)의 세기를 몇 단으로 끊고(bands), 단 사이는 4×4 바이어 무늬로 점을 섞는다(dither). 그림판이 낮은
 *    해상도라 무늬 한 칸이 도트 한 칸이다 — 손으로 찍은 도트 명암처럼 보인다. 주변광 · 하늘빛은 끊지 않는다(어두운 방이 점 없이 매끈하다).
 *  - 세워 둔 그림(사람 · 화분)은 그림에서 뽑은 노멀 맵(labNormals.ts)으로 옆에서 온 빛에 둥글게 밝아진다.
 *  - 세워 둔 그림의 그림자는 **빛 쪽을 보고 선 판**으로 그린다: 손전등이 옆에서 비춰도 납작한 선이 아니라 사람 모양 그림자가 진다.
 *    숨바꼭질에서 '물건으로 변한 사람'은 보이는 모습은 물건, 그림자는 이 사람 판(labSpriteMesh 의 shadowOnly)으로 만든다.
 */
import {
  DoubleSide, MeshBasicMaterial, MeshDepthMaterial, MeshDistanceMaterial, MeshLambertMaterial, Mesh, PlaneGeometry, ShaderChunk, ShaderMaterial, Vector2,
} from 'three';
import type { Color, Material, Object3D, Side, Texture } from 'three';
import { OFFICE_SPRITE_VERTEX } from '../../office/render/officeTexture.ts';
import { LabNormalCache } from './labNormals.ts';
import { officeColor } from '../../office/render/officeColor.ts';
import { LAB_LOOK_DEFAULT } from '../labLook.ts';

/** 모든 빛 재질이 같이 쓰는 값(장면 전체의 도트 명암 설정). */
export interface LabLook {
  /** 빛의 단 수. 0 이면 끊지 않는다(매끈한 빛). */
  bands: { value: number };
  /** 단 사이 점 섞기의 세기(0~1.5). */
  dither: { value: number };
}

/** 실험실이 만든 빛 재질(장마다 바꿔 끼울 대상이 아니다). */
const LAB_MADE = new WeakSet<Material>();

export function createLabLook(): LabLook {
  return { bands: { value: LAB_LOOK_DEFAULT.bands }, dither: { value: LAB_LOOK_DEFAULT.dither } };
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

function injectBands(shader: Shader, look: LabLook): void {
  shader.uniforms.labBands = look.bands;
  shader.uniforms.labDither = look.dither;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${BAYER}`)
    .replace('#include <aomap_fragment>', BANDS);
}

/** 실험실의 평범한 빛 재질(바닥 · 벽 · 상자 · 모드가 만드는 물체). */
export function labLitMaterial(look: LabLook, params: ConstructorParameters<typeof MeshLambertMaterial>[0] = {}): MeshLambertMaterial {
  const material = new MeshLambertMaterial(params);
  material.onBeforeCompile = (shader) => injectBands(shader as unknown as Shader, look);
  material.customProgramCacheKey = () => 'lab-flat';
  LAB_MADE.add(material);
  return material;
}

// ─── 세워 둔 그림 ───────────────────────────────────────────────────────────────────────────────

/** 세워 둔 그림의 판: 발밑이 원점, 가로 -0.5~0.5, 세로 0~1(사무실의 spriteGeometry 와 같다). */
export function labSpriteGeometry(): PlaneGeometry {
  return new PlaneGeometry(1, 1).translate(0, 0.5, 0);
}

export interface LabSpriteUniforms {
  map: { value: Texture | null };
  size: { value: Vector2 };
  rot: { value: number };
  axis?: { value: number };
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
  'varying float vLabDepth; varying vec3 vLabRight; varying vec3 vLabUp;',
  '#ifdef LAB_NORMALS', 'uniform sampler2D labNormal;', '#endif',
].join('\n');

const SPRITE_DEPTH = [
  '#include <alphatest_fragment>',
  'if (vLabDepth > 1.0) discard;',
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

export interface LabSpriteMaterials {
  lit: MeshLambertMaterial & { uniforms: LabSpriteUniforms };
  depth: MeshDepthMaterial;
  distance: MeshDistanceMaterial;
  uniforms: LabSpriteUniforms;
  normal: { value: Texture | null };
}

/**
 * 세워 둔 그림의 빛 재질 세 벌(보이는 것 · 손전등 같은 빛의 그림자 · 점광원의 그림자). uniforms 를 주면 그것을 같이 쓴다(사무실
 * 재질의 uniforms — 사무실이 걷는 그림을 바꾸면 그대로 따라온다).
 */
export function labSpriteMaterials(look: LabLook, uniforms: LabSpriteUniforms): LabSpriteMaterials {
  const normal = { value: null as Texture | null };
  const lit = new MeshLambertMaterial({ map: uniforms.map.value, alphaTest: 0.5, side: DoubleSide }) as MeshLambertMaterial & { uniforms: LabSpriteUniforms };
  // 사무실 코드는 (mesh.material as ShaderMaterial).uniforms.map / rot 을 고친다 — 같은 객체를 달아 둔다.
  lit.uniforms = uniforms;
  lit.onBeforeCompile = (raw) => {
    const shader = raw as unknown as Shader;
    shader.uniforms.size = uniforms.size;
    shader.uniforms.rot = uniforms.rot;
    shader.uniforms.axis = uniforms.axis ?? { value: 0 };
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
  lit.customProgramCacheKey = () => (normal.value ? 'lab-sprite-n' : 'lab-sprite');
  if (lit.defines === undefined) lit.defines = {};
  const depth = new MeshDepthMaterial({ map: uniforms.map.value, alphaTest: 0.5, side: DoubleSide });
  depth.onBeforeCompile = (raw) => {
    const shader = raw as unknown as Shader;
    shader.uniforms.size = uniforms.size; shader.uniforms.rot = uniforms.rot; shader.uniforms.axis = uniforms.axis ?? { value: 0 };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${SHADOW_HEAD}`).replace('#include <project_vertex>', SHADOW_PROJECT);
  };
  depth.customProgramCacheKey = () => 'lab-sprite-depth';
  const distance = new MeshDistanceMaterial({ map: uniforms.map.value, alphaTest: 0.5, side: DoubleSide });
  distance.onBeforeCompile = (raw) => {
    const shader = raw as unknown as Shader;
    shader.uniforms.size = uniforms.size; shader.uniforms.rot = uniforms.rot; shader.uniforms.axis = uniforms.axis ?? { value: 0 };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${SHADOW_HEAD}`)
      .replace('#include <project_vertex>', SHADOW_PROJECT).replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(labWorldP, 1.0);');
  };
  distance.customProgramCacheKey = () => 'lab-sprite-distance';
  LAB_MADE.add(lit);
  return { lit, depth, distance, uniforms, normal };
}

/** 노멀 맵을 켜고 끈다(켜고 끌 때만 재질을 다시 짓는다). */
function setSpriteNormal(set: LabSpriteMaterials, normal: Texture | null): void {
  const had = set.normal.value !== null;
  set.normal.value = normal;
  const defines = set.lit.defines as Record<string, string>;
  if (normal && !had) { defines.LAB_NORMALS = ''; set.lit.needsUpdate = true; }
  if (!normal && had) { delete defines.LAB_NORMALS; set.lit.needsUpdate = true; }
}

export interface LabSpriteOptions {
  /** 보이지 않고 그림자만 진다(숨바꼭질의 '물건으로 변한 사람'). */
  shadowOnly?: boolean;
  castShadow?: boolean;
}

/** 모드가 쓰는 세워 둔 그림 한 장(고양이 · 숨은 사람의 그림자 · 종이비행기 등). 그림과 크기(칸)는 나중에 바꿔도 된다. */
export class LabSprite {
  readonly mesh: Mesh;
  readonly set: LabSpriteMaterials;
  private readonly normals: LabNormalCache;

  constructor(look: LabLook, normals: LabNormalCache, geometry: PlaneGeometry, map: Texture, width: number, height: number, options: LabSpriteOptions = {}) {
    this.normals = normals;
    const uniforms: LabSpriteUniforms = { map: { value: map }, size: { value: new Vector2(width, height) }, rot: { value: 0 } };
    this.set = labSpriteMaterials(look, uniforms);
    if (options.shadowOnly) {
      this.set.lit.colorWrite = false;
      this.set.lit.depthWrite = false;
    }
    this.mesh = new Mesh(geometry, this.set.lit);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = options.castShadow ?? true;
    this.mesh.receiveShadow = !options.shadowOnly;
    this.mesh.customDepthMaterial = this.set.depth;
    this.mesh.customDistanceMaterial = this.set.distance;
    this.setMap(map);
  }

  setMap(map: Texture): void {
    this.set.uniforms.map.value = map;
    this.set.lit.map = map; this.set.depth.map = map; this.set.distance.map = map;
    if (this.set.lit.colorWrite) setSpriteNormal(this.set, this.normals.normalOf(map));
  }

  setSize(width: number, height: number): void { this.set.uniforms.size.value.set(width, height); }
  setRoll(rad: number): void { this.set.uniforms.rot.value = rad; }

  dispose(): void {
    this.set.lit.dispose(); this.set.depth.dispose(); this.set.distance.dispose();
  }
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

const SHADER_KEYS = ['map', 'opacity', 'transparent', 'visible', 'alphaTest', 'depthWrite', 'depthTest', 'colorWrite', 'side'] as const;

function isSpriteShader(material: Material): material is ShaderMaterial & { uniforms: LabSpriteUniforms } {
  const shader = material as ShaderMaterial;
  return !!shader.isShaderMaterial && shader.vertexShader === OFFICE_SPRITE_VERTEX && !!shader.uniforms?.map && !!shader.uniforms?.size && shader.fragmentShader.includes('c.a < 0.5') && !shader.fragmentShader.includes('fade');
}

function isPunchShader(material: Material): boolean {
  const shader = material as ShaderMaterial;
  return !!shader.isShaderMaterial && shader.fragmentShader.includes('gl_FragColor = vec4(0.0)');
}

/**
 * 사무실 장면을 장마다 훑어 재질을 빛 재질로 바꿔 끼우고 맞춘다. 모르는 ShaderMaterial(가스 같은 것)은 그대로 둔다(빛을 받지 않는다).
 */
export class LabLighting {
  readonly normals = new LabNormalCache();
  private readonly twinOf = new WeakMap<Material, Material>();
  private readonly sourceOf = new WeakMap<Material, Material>();
  private readonly snaps = new WeakMap<Material, FlatSnap>();
  private readonly sprites = new WeakMap<Material, LabSpriteMaterials>();
  private readonly made = new Set<Material>();
  private punch: MeshLambertMaterial | null = null;
  /** 바꿔 끼우지 못한(모르는) 재질 수 — 확인용. */
  unknown = 0;

  constructor(private readonly look: LabLook) {}

  sync(root: Object3D): void {
    let unknown = 0;
    root.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh || mesh.userData.labSkip) return;
      const current = mesh.material;
      if (!Array.isArray(current) && LAB_MADE.has(current) && !this.sourceOf.has(current)) return;
      if (Array.isArray(current)) {
        // 면마다 다른 재질(상자 — 벽 · 가구): 묶음째 쌍둥이 묶음으로 바꾼다.
        let sources = this.arrays.get(current);
        if (!sources) {
          const twins = current.map((material) => this.twinFor(material) ?? material);
          if (twins.every((twin, i) => twin === current[i])) { unknown += 1; return; }
          sources = [...current];
          this.arrays.set(twins, sources);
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
          if (twins[i] !== sources[i]) this.match(sources[i], twins[i], mesh, false);
        }
      } else {
        let source = this.sourceOf.get(current);
        let twin: Material | undefined = current;
        if (!source) {
          source = current;
          twin = this.twinFor(source);
          if (!twin) { unknown += 1; return; }
          mesh.material = twin;
          this.dress(mesh, source, twin);
        }
        this.match(source, twin, mesh, true);
      }
      if (mesh.userData.labNoCast) mesh.castShadow = false;
    });
    this.unknown = unknown;
  }

  /** 쌍둥이 묶음 → 원본 묶음(의 사본). */
  private readonly arrays = new WeakMap<Material[], Material[]>();

  private twinFor(source: Material): Material | undefined {
    const known = this.twinOf.get(source);
    if (known) return known;
    let twin: Material | undefined;
    if ((source as MeshBasicMaterial).isMeshBasicMaterial) {
      const basic = source as MeshBasicMaterial;
      const lit = labLitMaterial(this.look, {
        map: basic.map, color: basic.color, transparent: basic.transparent, opacity: basic.opacity, alphaTest: basic.alphaTest,
        side: basic.side, depthWrite: basic.depthWrite, depthTest: basic.depthTest, colorWrite: basic.colorWrite, visible: basic.visible,
      });
      lit.polygonOffset = basic.polygonOffset; lit.polygonOffsetFactor = basic.polygonOffsetFactor; lit.polygonOffsetUnits = basic.polygonOffsetUnits;
      this.snaps.set(lit, flatSnap(basic));
      twin = lit;
    } else if (isSpriteShader(source)) {
      const set = labSpriteMaterials(this.look, (source as ShaderMaterial & { uniforms: LabSpriteUniforms }).uniforms);
      this.sprites.set(set.lit, set);
      twin = set.lit;
      this.made.add(set.depth); this.made.add(set.distance);
    } else if (isPunchShader(source)) {
      // 보드(화이트보드 · 공지 · 일정표)의 구멍: 사무실은 그 자리에 또렷한 보드를 따로 그리지만 실험실은 그리지 않으므로, 빛을 받는 흰 판으로 둔다.
      this.punch ??= labLitMaterial(this.look, { color: officeColor(0xdfe3e8) });
      twin = this.punch;
    }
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
  private match(source: Material, twin: Material, mesh: Mesh, single: boolean): void {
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
    const last = this.snaps.get(twin);
    if (!last) return;
    const from = source as MeshBasicMaterial, to = twin as MeshLambertMaterial;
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
    this.snaps.set(twin, next);
  }

  dispose(): void {
    for (const material of this.made) material.dispose();
    this.made.clear();
    this.normals.dispose();
  }
}
