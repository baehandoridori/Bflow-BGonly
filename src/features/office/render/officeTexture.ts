/**
 * 도트 그림을 three 의 그림(텍스처)과 '세워 둔 그림' 재질로 바꾸는 도우미. 장면(OfficeScene)과 가구(officeFurnitureMesh)가 같이 쓴다.
 * 색 변환은 넣지 않는다(officeColor.ts 의 규칙). DOM 이 없다.
 */
import { DataTexture, NearestFilter, RepeatWrapping, ShaderMaterial, Vector2 } from 'three';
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

// 도트 스프라이트: 화면을 향해 세우되, 가려짐은 '발밑에 똑바로 선 판'처럼 계산한다(그냥 세우면 뒤에 있는 의자 등받이가
// 사람을 가린다). rot 은 눕히거나 굴릴 때 쓴다. 색 변환은 넣지 않는다(officeColor.ts).
const SPRITE_VERTEX = [
  'uniform vec2 size; uniform float stretch; uniform float rot; varying vec2 vUv;',
  'void main() {',
  '  vUv = uv;',
  '  vec2 q = vec2(position.x * size.x, (position.y - 0.5) * size.y);',
  '  float c = cos(rot), s = sin(rot);',
  '  q = vec2(q.x * c - q.y * s, q.x * s + q.y * c) + vec2(0.0, 0.5 * size.y);',
  '  vec4 a = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
  '  vec4 bb = projectionMatrix * (a + vec4(q, 0.0, 0.0));',
  '  vec4 up = projectionMatrix * viewMatrix * modelMatrix * vec4(q.x, q.y * stretch, 0.0, 1.0);',
  '  gl_Position = vec4(bb.xy, up.z / up.w * bb.w, bb.w);',
  '}',
].join('\n');
const SPRITE_FRAGMENT = 'uniform sampler2D map; varying vec2 vUv;\nvoid main() { vec4 c = texture2D(map, vUv); if (c.a < 0.5) discard; gl_FragColor = c; }';

/**
 * 세워 둔 도트 그림의 재질. width·height 는 칸 단위. stretch 는 장면이 쥔 값을 그대로 넘긴다(카메라 기울기가 바뀌면
 * 모든 스프라이트가 함께 따라간다). 발밑이 원점인 1×1 판(OfficeScene 의 spriteGeometry)에 건다.
 */
export function officeSpriteMaterial(map: Texture, width: number, height: number, stretch: { value: number }): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { map: { value: map }, size: { value: new Vector2(width, height) }, stretch, rot: { value: 0 } },
    vertexShader: SPRITE_VERTEX, fragmentShader: SPRITE_FRAGMENT,
  });
}
