/**
 * 도트 그림을 three 의 그림(텍스처)과 '세워 둔 그림' 재질로 바꾸는 도우미. 장면(OfficeScene)과 가구(officeFurnitureMesh)가 같이 쓴다.
 * 색 변환은 넣지 않는다(officeColor.ts 의 규칙). DOM 이 없다.
 */
import { CustomBlending, DataTexture, GreaterDepth, NearestFilter, OneFactor, OneMinusSrcAlphaFactor, RepeatWrapping, ShaderMaterial, SrcAlphaFactor, Vector2, ZeroFactor } from 'three';
import type { Texture } from 'three';
import type { OfficePixels } from '../domain/officePixels.ts';

/** 도트 그림판(위에서 아래로 적힌 줄)을 텍스처로 바꾼다. 가장 가까운 점 방식으로만 읽는다. */
export function officePixelTexture(px: OfficePixels, repeat = false): DataTexture {
  const { w, h } = px, row = w * 4, rows = new Uint8Array(w * h * 4);
  // DataTexture 는 아래 줄부터 읽으므로 줄 순서를 뒤집어 담는다.
  for (let y = 0; y < h; y++) rows.set(px.data.subarray(y * row, (y + 1) * row), (h - 1 - y) * row);
  const texture = new DataTexture(rows, w, h);
  texture.magFilter = NearestFilter; texture.minFilter = NearestFilter; texture.generateMipmaps = false;
  if (repeat) { texture.wrapS = RepeatWrapping; texture.wrapT = RepeatWrapping; }
  texture.needsUpdate = true;
  return texture;
}

/** 이미 만든 텍스처에 같은 크기의 그림을 다시 담는다(도트 편집기로 고친 그림). 크기가 다르면 아무 일도 없고 false. */
export function writeOfficePixelTexture(texture: DataTexture, px: OfficePixels): boolean {
  const { w, h } = px, row = w * 4, image = texture.image as { data: Uint8Array | null; width: number; height: number };
  if (!image.data || image.width !== w || image.height !== h) return false;
  for (let y = 0; y < h; y++) image.data.set(px.data.subarray(y * row, (y + 1) * row), (h - 1 - y) * row);
  texture.needsUpdate = true;
  return true;
}

/** 그 사람에게 지금 걸려 있는 그림: 걸친 동작 그림이 있으면 그것, 없으면 걷는 그림(OfficeScene 의 showPerson). */
export function officePersonTexture(person: { acting: { texture: DataTexture } | null; textures: Readonly<Record<string, DataTexture>>; frame: string }): DataTexture {
  return person.acting?.texture ?? person.textures[person.frame];
}

// 도트 스프라이트: 화면을 향해 세우되, 가려짐은 '발밑에 똑바로 선 판'처럼 계산한다(그냥 세우면 뒤에 있는 의자 등받이가
// 사람을 가린다). 점마다 '그 점을 지나는 시선이 그 판과 만나는 자리'의 깊이를 쓴다. 원근이 있으면 그 자리의 높이는 화면의 어디에
// 서 있느냐에 따라 다르다(화면 아래쪽일수록 높다) — 기울기 하나로 정한 높이를 쓰면 화면 아래쪽에서는 바로 뒤에 있는 벽에 허리가
// 묻혔다(시점 62/60 에서 그림의 1/5). 판의 깊이(-1~1)는 화면에서 곧게 변한다(here 에 비례): 귀퉁이의 값을 넘기면 그 사이는 정확하다.
// 판이 카메라의 가까운 한계보다 앞에 나오는 점은 그 한계에 그린다(무엇보다도 앞 — 그 시선에서 판보다 앞에 있는 것은 없다).
// 먼 한계를 넘는 점(발밑보다 아래로 내려간 판)은 그리지 않는다. 카메라는 늘 북쪽을 보므로 판은 남쪽(z)을 향해 선다: feet 는
// 판이 카메라 발밑에서 북쪽으로 떨어진 거리(음수가 북쪽)다. 가장 가파른 시점의 화면 맨 아랫줄에서는 발이 카메라 발밑이거나 그
// 남쪽(화면 밖)에 놓일 수 있다 — 그 판은 어떤 시선과도 만나지 않으므로 통째로 맨 앞에 그린다(그보다 남쪽에 보이는 것은 없다).
// 보는 방향을 돌리면(domain/officeTurn.ts) 판은 그 방향의 카메라 쪽을 향해 선다: toward 는 카메라가 보는 점에서 카메라 쪽을
// 가리키는 수평 방향(세계의 값)이다. 돌리지 않은 화면(카메라가 정확히 남쪽)에서는 예전 식 그대로다 — 한 점도 달라지지 않게.
// rot 은 눕히거나 굴릴 때 쓴다. 도는 축은 판의 가운데에서 axis 칸 아래다 — 넓은 동작 그림(domain/officeWide.ts)은 몸이 판의 가운데 아래에
// 있으므로 0.25 를 주어 몸의 가운데를 축으로 돌고, 나머지는 0 이다. 같은 글을 쓰는 재질은 모두 axis 를 적는다(적지 않으면 앞에 그린
// 재질의 값이 남는다). 색 변환은 넣지 않는다(officeColor.ts).
export const OFFICE_SPRITE_VERTEX = [
  'uniform vec2 size; uniform float rot; uniform float axis; varying vec2 vUv; varying float vDepth;',
  'void main() {',
  '  vUv = uv;',
  '  vec2 q = vec2(position.x * size.x, (position.y - 0.5) * size.y + axis);',
  '  float c = cos(rot), s = sin(rot);',
  '  q = vec2(q.x * c - q.y * s, q.x * s + q.y * c) + vec2(0.0, 0.5 * size.y - axis);',
  '  vec4 a = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
  '  vec4 bb = projectionMatrix * (a + vec4(q, 0.0, 0.0));',
  '  vec3 toward = vec3(viewMatrix[0][2], 0.0, viewMatrix[2][2]);',
  '  vec3 n = toward.x == 0.0 && toward.z > 0.0 ? viewMatrix[2].xyz : mat3(viewMatrix) * normalize(toward);',
  '  float feet = dot(n, a.xyz), here = feet + dot(n.xy, q);',
  '  vDepth = feet > -1e-4 ? -2.0 : -projectionMatrix[2][2] - projectionMatrix[3][2] * here / (feet * a.z);',
  '  gl_Position = vec4(bb.xy, 0.0, bb.w);',
  '}',
].join('\n');
const SPRITE_VERTEX = OFFICE_SPRITE_VERTEX;
/**
 * 얼음땡의 방구 유령(v1.177.0): 그림판의 점을 하나 걸러 비우고 남은 점은 푸르게 물들인다 — 섞지 않으므로 앞뒤(깊이)가 그대로다.
 * ghost 가 0(보통)이면 아무것도 하지 않는다. 빛 재질(light/officeLit.ts)도 같은 글을 쓴다.
 */
export const OFFICE_GHOST_GLSL = (color: string): string =>
  `if (ghost > 0.5) { if (mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) < 1.0) discard; ${color} = mix(${color}, vec3(0.74, 0.92, 1.0), 0.5); }`;
const SPRITE_FRAGMENT = [
  'uniform sampler2D map; uniform float ghost; varying vec2 vUv; varying float vDepth;',
  'void main() {',
  '  vec4 c = texture2D(map, vUv);',
  '  if (c.a < 0.5 || vDepth > 1.0) discard;',
  OFFICE_GHOST_GLSL('c.rgb'),
  '  gl_FragDepth = max(vDepth, -1.0) * 0.5 + 0.5;',
  '  gl_FragColor = c;',
  '}',
].join('\n');

/**
 * 세워 둔 도트 그림의 재질. width·height 는 칸 단위. 가려짐은 카메라가 어디에 있든 그리는 쪽이 스스로 맞춘다(장면에서 받을 값이
 * 없다). 발밑이 원점인 1×1 판(OfficeScene 의 spriteGeometry)에 건다.
 */
export function officeSpriteMaterial(map: Texture, width: number, height: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { map: { value: map }, size: { value: new Vector2(width, height) }, rot: { value: 0 }, axis: { value: 0 }, ghost: { value: 0 } },
    vertexShader: SPRITE_VERTEX, fragmentShader: SPRITE_FRAGMENT,
  });
}

const THROUGH_FRAGMENT = [
  'uniform sampler2D map; uniform float fade; varying vec2 vUv; varying float vDepth;',
  'void main() {',
  '  vec4 c = texture2D(map, vUv);',
  '  if (c.a < 0.5 || vDepth > 1.0) discard;',
  '  gl_FragDepth = max(vDepth, -1.0) * 0.5 + 0.5;',
  '  gl_FragColor = vec4(c.rgb, fade);',
  '}',
].join('\n');

/**
 * 벽 너머로 비춰 보이는 그림의 재질: 같은 세워 둔 그림을, **이미 그려진 것보다 뒤에 있는 점에만**(GreaterDepth) fade 만큼 옅게 섞는다.
 * 깊이는 적지 않는다. 벽을 먼저 그리고 이것을 그 다음에 그리면(OfficeScene 의 그리는 차례) 벽에 가려진 부분만 벽 위에 비친다 —
 * 그 뒤에 그리는 가구는 제 깊이대로 덮는다. 투명한 것들의 차례가 아니라 불투명한 것들 사이에서 그려야 해서 transparent 는 끄고
 * 섞기만 켠다(그림판의 투명도는 건드리지 않는다: 벽이 그려진 점은 이미 1 이다).
 */
export function officeSpriteThroughMaterial(map: Texture, width: number, height: number, fade: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { map: { value: map }, size: { value: new Vector2(width, height) }, rot: { value: 0 }, axis: { value: 0 }, fade: { value: fade } },
    vertexShader: SPRITE_VERTEX, fragmentShader: THROUGH_FRAGMENT,
    depthFunc: GreaterDepth, depthWrite: false,
    blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
  });
}

/** 제 몸이 적어 둔 깊이와 같은 점에 다시 그린다: 계산이 한 끗 달라도 떨어지지 않게 이만큼 앞당긴다(깊이 한 눈금의 열 배쯤). */
const OVER_GLASS_FRAGMENT = THROUGH_FRAGMENT.replace('* 0.5 + 0.5;', '* 0.5 + 0.5 - 0.000001;');

/**
 * 유리 너머로 비춰 보이는 그림의 재질: 같은 그림을 **유리 면을 다 그린 뒤에**, 몸보다 앞에 깊이를 적은 것이 없는 점에만 fade 만큼
 * 옅게 섞는다. 유리 면(젖빛 · 블라인드 포함)은 깊이를 적지 않아 위의 재질(GreaterDepth)로는 그 위에 비치지 않는다 — 짙은 젖빛
 * 유리나 내린 블라인드 뒤에서는 몸이 통째로 묻혔다. 유리가 없는 점에서는 제 몸 위에 제 색을 덧칠할 뿐이라 그림이 달라지지 않고,
 * 몸보다 앞의 가구 · 벽은 깊이로 걸러진다. 투명한 것들의 차례에서 유리 다음에 그린다(OfficeScene 의 그리는 차례).
 */
export function officeSpriteOverGlassMaterial(map: Texture, width: number, height: number, fade: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { map: { value: map }, size: { value: new Vector2(width, height) }, rot: { value: 0 }, axis: { value: 0 }, fade: { value: fade } },
    vertexShader: SPRITE_VERTEX, fragmentShader: OVER_GLASS_FRAGMENT,
    transparent: true, depthWrite: false,
    blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
  });
}
