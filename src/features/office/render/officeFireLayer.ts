/**
 * 방구 점화의 그림(v1.173.0, 밤 사무실 실험실의 modes/fire/fireLayers.ts 에서 옮겨 옴) — 불꽃 · 연기 · 불똥을 그리는 알갱이 묶음.
 * 알갱이 하나는 카메라를 보는 작은 판이고, 한 묶음은 한 번에 그린다. 장마다 begin → push … → end 로 다시 채운다(render/OfficeFire.ts).
 *
 * 도트 느낌: 투명도를 다섯 단으로 끊고 단 사이를 4×4 바이어 무늬로 섞는다 — 낮은 그림판의 점 하나가 무늬 한 칸이다.
 * 불 꺼진 실내의 빛 재질로 바뀌지 않게 labSkip 을 단다(스스로 보이는 것들이다 — render/light/officeLit.ts).
 */
import { AddEquation, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, OneFactor, OneMinusSrcAlphaFactor, OneMinusSrcColorFactor, PlaneGeometry, ShaderMaterial } from 'three';

const VERTEX = [
  'attribute vec3 iPos; attribute float iSize; attribute vec4 iColor; attribute float iSeed;',
  'varying vec2 vUv; varying vec4 vColor; varying float vSeed;',
  'void main() {',
  '  vUv = uv; vColor = iColor; vSeed = iSeed;',
  '  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);',
  '  mv.xy += position.xy * iSize;',
  '  gl_Position = projectionMatrix * mv;',
  '}',
].join('\n');

const BAYER = [
  'const float OFFICE_FIRE_BAYER[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);',
  'float officeFireBayer(vec2 p) { ivec2 q = ivec2(mod(floor(p), 4.0)); return (OFFICE_FIRE_BAYER[q.x + q.y * 4] + 0.5) / 16.0; }',
].join('\n');

// 몽글몽글한 구름(가스 · 연기): 가장자리가 울퉁불퉁한 동그라미.
const SOFT_FRAGMENT = [
  'varying vec2 vUv; varying vec4 vColor; varying float vSeed;',
  BAYER,
  'void main() {',
  '  vec2 p = vUv * 2.0 - 1.0;',
  '  float ang = atan(p.y, p.x);',
  '  float wob = 0.13 * sin(ang * 3.0 + vSeed * 6.2831) + 0.07 * sin(ang * 5.0 - vSeed * 11.0);',
  '  float r = length(p) / (0.86 + wob);',
  '  float a = vColor.a * (1.0 - smoothstep(0.4, 1.0, r));',
  '  float q = floor(a * 5.0 + officeFireBayer(gl_FragCoord.xy)) / 5.0;',
  '  if (q <= 0.0) discard;',
  '  gl_FragColor = vec4(vColor.rgb, min(q, 1.0));',
  '}',
].join('\n');

// 불꽃: 아래가 둥글고 위로 갈수록 가는 물방울 모양. '스크린'으로 겹친다(밝기 × 투명도를 내보내고 바탕은 1 - 그 값만큼 남긴다) —
// 겹칠수록 밝아지되 1 을 넘지 않고 천천히 다가가서, 불이 넓게 번져도 하얗게 타 버리지 않고 주황 · 노랑이 남는다(한솔 2026-12-19).
// 예전처럼 그냥 더하면 불혀 넷만 겹쳐도 하얗게 날아갔다.
// 사무실(v1.173.0): 스크린은 어두운 바탕에서만 빛나 보이고 밝은 바닥 위에서는 거의 하얗게 묻힌다 — 불이 켜진 사무실에서는 같은 글을 '덮기'(바탕을
// 투명도만큼만 남긴다)로 겹쳐 주황 · 노랑이 그대로 보이게 한다(setGlow).
const FLAME_FRAGMENT = [
  'varying vec2 vUv; varying vec4 vColor; varying float vSeed;',
  BAYER,
  'void main() {',
  '  vec2 p = vUv * 2.0 - 1.0;',
  '  float up = clamp(p.y * 0.5 + 0.5, 0.0, 1.0);',
  '  float sway = sin(p.y * 3.0 + vSeed * 6.2831) * 0.12 * up;',
  '  float w = mix(1.0, 0.25, up * up);',
  '  float r = length(vec2((p.x - sway) / w, p.y * 0.9 + 0.1));',
  '  float a = vColor.a * (1.0 - smoothstep(0.35, 1.0, r));',
  '  float q = floor(a * 5.0 + officeFireBayer(gl_FragCoord.xy)) / 5.0;',
  '  if (q <= 0.0) discard;',
  '  gl_FragColor = vec4(vColor.rgb * min(q, 1.0), min(q, 1.0));',
  '}',
].join('\n');

export class OfficeFireLayer {
  readonly mesh: Mesh;
  private readonly geometry: InstancedBufferGeometry;
  private readonly material: ShaderMaterial;
  private readonly base: PlaneGeometry;
  private readonly pos: Float32Array;
  private readonly size: Float32Array;
  private readonly color: Float32Array;
  private readonly seed: Float32Array;
  private readonly attrs: InstancedBufferAttribute[];
  private count = 0;
  private readonly kind: 'soft' | 'flame';

  constructor(readonly capacity: number, kind: 'soft' | 'flame', renderOrder: number) {
    this.kind = kind;
    this.base = new PlaneGeometry(1, 1);
    this.geometry = new InstancedBufferGeometry();
    this.geometry.index = this.base.index;
    this.geometry.setAttribute('position', this.base.getAttribute('position'));
    this.geometry.setAttribute('uv', this.base.getAttribute('uv'));
    this.pos = new Float32Array(capacity * 3);
    this.size = new Float32Array(capacity);
    this.color = new Float32Array(capacity * 4);
    this.seed = new Float32Array(capacity);
    const make = (array: Float32Array, n: number) => { const attr = new InstancedBufferAttribute(array, n); attr.setUsage(DynamicDrawUsage); return attr; };
    this.attrs = [make(this.pos, 3), make(this.size, 1), make(this.color, 4), make(this.seed, 1)];
    this.geometry.setAttribute('iPos', this.attrs[0]);
    this.geometry.setAttribute('iSize', this.attrs[1]);
    this.geometry.setAttribute('iColor', this.attrs[2]);
    this.geometry.setAttribute('iSeed', this.attrs[3]);
    this.geometry.instanceCount = 0;
    this.material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: kind === 'soft' ? SOFT_FRAGMENT : FLAME_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: kind === 'soft' ? NormalBlending : CustomBlending,
    });
    if (kind === 'flame') {
      this.material.blendEquation = AddEquation;
      this.material.blendSrc = OneFactor;
      this.material.blendDst = OneMinusSrcColorFactor;
    }
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.mesh.userData.labSkip = true;
    this.mesh.userData.labNoCast = true;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
  }

  /** 불꽃 묶음의 겹치는 법: true 면 스크린(어두운 실내에서 빛난다), false 면 덮기(밝은 사무실에서 색이 남는다). 그리는 때마다 읽혀 셰이더를 다시 짓지 않는다. */
  setGlow(on: boolean): void {
    if (this.kind === 'flame') this.material.blendDst = on ? OneMinusSrcColorFactor : OneMinusSrcAlphaFactor;
  }

  begin(): void { this.count = 0; }

  push(x: number, y: number, z: number, size: number, r: number, g: number, b: number, a: number, seed: number): void {
    if (this.count >= this.capacity || a <= 0.004 || size <= 0.01) return;
    const i = this.count++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.size[i] = size;
    this.color[i * 4] = r; this.color[i * 4 + 1] = g; this.color[i * 4 + 2] = b; this.color[i * 4 + 3] = a;
    this.seed[i] = seed;
  }

  end(): void {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    for (const attr of this.attrs) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.count * attr.itemSize);
      attr.needsUpdate = true;
    }
  }

  get used(): number { return this.count; }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.base.dispose();
    this.material.dispose();
  }
}
