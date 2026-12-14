/**
 * 가스를 그리는 두 겹 — 무릎 높이(0.5칸)와 머리 높이(1칸)에 바닥과 나란한 판을 하나씩 놓고, 가스 계산(domain/officeGas.ts)이
 * 채워 주는 그림(가스 칸마다 농도와 색)을 펴서 그린다. 위의 판은 짙은 곳만 보여서, 짙은 구름일수록 두껍게 솟아 보인다.
 *
 * 도트 그림답게: 농도를 세 단으로 끊어 칠하고, 가장자리는 점을 하나 걸러 찍는다(낮은 해상도 그림판의 점 단위).
 * 사람·가구·벽과의 앞뒤는 깊이로 맞는다 — 판 앞에 선 사람은 가스를 가리고, 판 뒤에 선 사람은 가스에 잠겨 보인다.
 * 색은 그림에 든 값 그대로 쓴다(다른 재질과 같다: render/officeColor.ts).
 *
 * 설정 '움직임: 최소'(calm): 일렁이지 않고, 옅게만 그린다.
 */
import { BufferGeometry, DataTexture, Float32BufferAttribute, Group, LinearFilter, Mesh, NearestFilter, RGBAFormat, ShaderMaterial, UnsignedByteType } from 'three';
import type { Vector3 } from 'three';
import type { OfficeGas } from '../domain/officeGas.ts';
import { OFFICE_OVER_LAYER } from './officeDeskFine.ts';

/** 두 겹의 높이(칸)와, 그 겹이 보이기 시작하는 농도를 올려 잡는 값. */
export const OFFICE_GAS_LAYERS: ReadonlyArray<{ y: number; lift: number }> = [{ y: 0.5, lift: 0 }, { y: 1, lift: 0.3 }];
/** 가스가 그려지는 순서. 바닥의 표시(갈 곳, 햇빛)보다 뒤, 꾸미기 표시 네모(5·6)보다 앞이다. */
const RENDER_ORDER = 3;

const VERTEX = `varying vec2 vUv;
varying vec2 vAt;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vAt = world.xz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = `uniform sampler2D map;
uniform sampler2D mask;
uniform float time;
uniform float lift;
uniform float calm;
uniform vec3 dots;
varying vec2 vUv;
varying vec2 vAt;
void main() {
  if (texture2D(mask, vUv).a < 0.5) discard;
  vec4 t = texture2D(map, vUv);
  float n = sin(vAt.x * 2.3 + time * 0.9) * sin(vAt.y * 2.9 - time * 0.7) * 0.6 + sin((vAt.x + vAt.y) * 4.1 + time * 1.3) * 0.4;
  float d = t.a * (1.0 + 0.2 * n * (1.0 - calm)) - lift;
  if (d < 0.16) discard;
  vec2 at = floor((gl_FragCoord.xy - dots.xy) / dots.z);
  if (d < 0.2 && mod(at.x + at.y, 2.0) < 1.0) discard;
  vec3 col = t.rgb / max(t.a, 0.001);
  float al = d < 0.33 ? 0.2 : (d < 0.56 ? 0.36 : 0.52);
  if (d >= 0.56) col *= 0.88;
  gl_FragColor = vec4(col, al * (1.0 - 0.45 * calm));
}`;

export class OfficeGasLayer {
  readonly group = new Group();
  private readonly gas: OfficeGas;
  private readonly geometry: BufferGeometry;
  private readonly texture: DataTexture;
  private readonly materials: ShaderMaterial[] = [];
  /** 큰 칸마다 '여기의 가스를 그린다'(255) · '그리지 않는다'(0). 보이지 않는 공간(실내에서 본 테라스, 그 반대)의 가스를 가린다. */
  private readonly mask: DataTexture;
  private rev = -1;
  private masked = false;

  /** dots 는 걸러 찍는 무늬의 한 점이 그리는 곳의 어디서 시작해 몇 점인지다(OfficeFineView.dots). */
  constructor(gas: OfficeGas, dots: { value: Vector3 }) {
    this.gas = gas;
    this.rev = gas.rev;
    // 가스 계산이 쓰는 바로 그 바이트를 그림으로 쓴다(복사하지 않는다). 첫 줄이 북쪽이다.
    const texture = new DataTexture(gas.pixels, gas.nx, gas.nz, RGBAFormat, UnsignedByteType);
    texture.magFilter = LinearFilter; texture.minFilter = LinearFilter; texture.generateMipmaps = false;
    texture.needsUpdate = true;
    this.texture = texture;
    const x0 = gas.x0, z0 = gas.z0, x1 = x0 + gas.w, z1 = z0 + gas.d;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([x0, 0, z0, x1, 0, z0, x0, 0, z1, x1, 0, z1], 3));
    geometry.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    geometry.setIndex([0, 2, 1, 1, 2, 3]);
    this.geometry = geometry;
    const mask = new DataTexture(new Uint8Array(gas.w * gas.d * 4).fill(255), gas.w, gas.d, RGBAFormat, UnsignedByteType);
    mask.magFilter = NearestFilter; mask.minFilter = NearestFilter; mask.generateMipmaps = false;
    mask.needsUpdate = true;
    this.mask = mask;
    OFFICE_GAS_LAYERS.forEach((layer, index) => {
      const material = new ShaderMaterial({
        uniforms: { map: { value: texture }, mask: { value: mask }, time: { value: 0 }, lift: { value: layer.lift }, calm: { value: 0 }, dots },
        vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
      });
      const mesh = new Mesh(geometry, material);
      mesh.position.y = layer.y; mesh.renderOrder = RENDER_ORDER + index; mesh.frustumCulled = false;
      // 책상 소품은 도트 세계를 옮긴 뒤에 그린다: 그 위를 덮는 구름은 거기서 한 번 더 그린다.
      mesh.layers.enable(OFFICE_OVER_LAYER);
      this.materials.push(material);
      this.group.add(mesh);
    });
    this.group.visible = false;
  }

  /** 가스의 지금 모습을 그림에 옮긴다. 화면에 보이는 것이 달라졌으면 true(다시 그려야 한다). */
  sync(calm: boolean): boolean {
    const gas = this.gas, show = gas.live;
    let changed = this.group.visible !== show;
    this.group.visible = show;
    if (gas.rev !== this.rev) { this.rev = gas.rev; this.texture.needsUpdate = true; changed = true; }
    for (const material of this.materials) { material.uniforms.time.value = gas.time; material.uniforms.calm.value = calm ? 1 : 0; }
    return changed;
  }

  /**
   * 어느 칸의 가스를 그릴지 정한다. shown 은 (칸 x, 칸 z) → 그릴지. null 이면 모두 그린다(꾸미는 중, 공간이 하나뿐일 때).
   * 가스의 계산은 그대로다 — 가려진 공간의 가스도 제 방에서 흐르고 옅어진다.
   */
  setMask(shown: ((cx: number, cz: number) => boolean) | null): void {
    if (!shown && !this.masked) return;
    const gas = this.gas, data = this.mask.image.data as Uint8Array;
    for (let z = 0, k = 0; z < gas.d; z++) for (let x = 0; x < gas.w; x++, k += 4) data[k + 3] = !shown || shown(gas.x0 + x, gas.z0 + z) ? 255 : 0;
    this.masked = !!shown;
    this.mask.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.texture.dispose();
    this.mask.dispose();
    for (const material of this.materials) material.dispose();
  }
}
