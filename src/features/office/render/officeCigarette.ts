/**
 * 입에 문 담배의 그림 — 흰 막대와 주황 불씨. 사람과 **같은 자리 · 같은 판**에 한 겹 더 세운다: 낮추고(앉기) 들썩이고 눕혀도 얼굴에서 떨어지지
 * 않고, 벽 · 가구에 가려지는 것도 사람과 같다(render/officeTexture.ts 의 '세워 둔 그림'). 내 것과 남의 것이 같은 길로 그려진다.
 *
 * 입의 자리는 그 사람의 그림에서 읽는다(officeMouths): 직접 그린 캐릭터는 얼굴의 높이와 폭이 저마다 다르다. 그림은 보는 쪽마다 한 장을 모두가
 * 같이 쓰고, 재질이 그것을 입의 자리로 옮긴다(shift).
 */
import { ShaderMaterial, Vector2 } from 'three';
import type { DataTexture } from 'three';
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import { createOfficePixels, fillOfficeRect, outlineOfficePixels } from '../domain/officePixels.ts';
import type { OfficePixels } from '../domain/officePixels.ts';
import { OFFICE_FACINGS, OFFICE_SPRITE_H, OFFICE_SPRITE_W } from '../domain/officeSprite.ts';
import type { OfficeArt } from '../domain/officeSprite.ts';
import { OFFICE_SPRITE_VERTEX } from './officeTexture.ts';

/** 그림판의 크기(점): 사람의 그림과 키는 같고, 얼굴이 그림의 끝까지 찬 캐릭터도 담배가 잘리지 않게 양옆이 넓다. */
const SIZE = OFFICE_SPRITE_H, SIDE = (SIZE - OFFICE_SPRITE_W) / 2;
/** 그림판에서 입이 놓이는 점. */
const AT = SIZE / 2;
/** 머리 꼭대기에서 입까지(점). 기본 캐릭터의 것이고, 키가 작은 그림에서는 키의 절반을 넘지 않는다. */
const MOUTH_DOWN = 18;
const PAPER = '#ffffff', UNDER = '#c9c3ba', FILTER = '#d08a4e', EMBER = '#f0692a', LINE = '#8d8288';
/** 불씨의 점은 투명도를 조금 낮춰 적어 둔다: 재질이 그 점의 밝기만 바꾼다. */
const EMBER_ALPHA = 204;

/** 한 방향의 입: 사람 그림의 점(왼쪽 위가 0). */
export type OfficeMouths = Readonly<Record<OfficeFacing, readonly [x: number, y: number]>>;

const solid = (px: OfficePixels, x: number, y: number) => px.data[(y * px.w + x) * 4 + 3] >= 128;

/** 그림에서 보는 쪽마다 입이 어디인지 읽는다: 앞은 얼굴의 가운데, 옆은 보는 쪽의 얼굴 끝, 뒤는 화면 오른쪽의 머리 끝(옆으로 조금 보인다). */
export function officeMouths(art: OfficeArt): OfficeMouths {
  const mouths = {} as Record<OfficeFacing, readonly [number, number]>;
  for (const dir of OFFICE_FACINGS) {
    const px = art[dir], rows = [...Array(px.h).keys()].filter((y) => { for (let x = 0; x < px.w; x++) if (solid(px, x, y)) return true; return false; });
    const top = rows[0] ?? 0, y = top + Math.min(MOUTH_DOWN, Math.round(((rows.at(-1) ?? px.h - 1) - top) / 2));
    const across = [...Array(px.w).keys()].filter((x) => solid(px, x, y) || (y + 1 < px.h && solid(px, x, y + 1)));
    const left = across[0] ?? px.w / 2, right = across.at(-1) ?? px.w / 2;
    mouths[dir] = [dir === 'D' ? Math.ceil((left + right) / 2) : dir === 'L' ? left : right, y];
  }
  return mouths;
}

/** 보는 쪽마다의 담배 한 개비. 입의 점이 그림판의 가운데(AT)에 오게 그린다. 옆은 얼굴 밖으로 곧게, 앞은 입에서 화면 오른쪽으로 비스듬히. */
export function officeCigarettePixels(dir: OfficeFacing): OfficePixels {
  const px = createOfficePixels(SIZE, SIZE), flip = dir === 'L';
  const put = (hex: string, x: number, y: number, w: number, h: number, alpha = 255) => {
    const x0 = flip ? AT - x - w + 1 : AT + x;
    fillOfficeRect(px, hex, x0, AT + y, w, h);
    for (let yy = AT + y; yy < AT + y + h; yy++) for (let xx = x0; xx < x0 + w; xx++) px.data[(yy * SIZE + xx) * 4 + 3] = alpha;
  };
  if (dir === 'D') {
    put(FILTER, 0, 0, 2, 2);
    put(PAPER, 2, 0, 3, 1); put(UNDER, 2, 1, 3, 1);
    put(PAPER, 4, 1, 3, 1); put(UNDER, 4, 2, 3, 1);
    put(EMBER, 7, 1, 2, 2, EMBER_ALPHA);
    // 앞에서는 얼굴 위에 놓인다: 하얀 캐릭터에서도 보이게 테두리를 두른다.
    outlineOfficePixels(px, LINE);
  } else if (dir === 'U') {
    put(PAPER, 1, 0, 2, 1); put(UNDER, 1, 1, 2, 1);
    put(EMBER, 3, 0, 2, 2, EMBER_ALPHA);
  } else {
    put(FILTER, -1, 0, 2, 2);
    put(PAPER, 1, 0, 4, 1); put(UNDER, 1, 1, 4, 1);
    put(EMBER, 5, 0, 2, 2, EMBER_ALPHA);
  }
  return px;
}

// 사람의 그림과 같은 판이라 깊이가 같다: 제 몸(과 몸 위에 다시 그리는 유리 너머의 그림)보다 이만큼 앞당긴다(render/officeTexture.ts 의 OVER_GLASS).
const FRAGMENT = [
  'uniform sampler2D map; uniform vec2 shift; uniform float ember; varying vec2 vUv; varying float vDepth;',
  'void main() {',
  '  vec4 c = texture2D(map, vUv - shift);',
  '  if (c.a < 0.5 || vDepth > 1.0) discard;',
  '  gl_FragDepth = max(vDepth, -1.0) * 0.5 + 0.5 - 0.000003;',
  '  vec3 lit = ember < 0.0 ? vec3(0.36, 0.34, 0.37) : mix(c.rgb * 0.82, vec3(1.0, 0.86, 0.42), ember);',
  '  gl_FragColor = vec4(c.a < 0.9 ? lit : c.rgb, 1.0);',
  '}',
].join('\n');

/** 담배 그림판의 크기(칸). */
export const OFFICE_CIGARETTE_WIDE = SIZE / OFFICE_SPRITE_W;
/** 담배의 재질. 사람과 같은 1×1 판(OfficeScene 의 spriteGeometry)에 건다. */
export function officeCigaretteMaterial(map: DataTexture): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { map: { value: map }, size: { value: new Vector2(OFFICE_CIGARETTE_WIDE, OFFICE_CIGARETTE_WIDE) }, rot: { value: 0 }, axis: { value: 0 }, shift: { value: new Vector2() }, ember: { value: 0 } },
    vertexShader: OFFICE_SPRITE_VERTEX, fragmentShader: FRAGMENT,
  });
}

/** 그림판을 얼마나 옮기면 담배가 그 입에 오는지(재질의 shift — 그림판의 폭 · 높이를 1 로 본 값, 위가 +). */
export function officeCigaretteShift(mouth: OfficeMouths[OfficeFacing]): { x: number; y: number } {
  return { x: (mouth[0] + SIDE - AT) / SIZE, y: (AT - mouth[1]) / SIZE };
}

/** 숨마다 작은 덩어리가 겹칠 때 결이 남도록, 고정된 여섯 종류의 흐린 도트 가장자리를 한 번만 그린다. */
export const OFFICE_WISP_SIZE = 17;
export function officeSmokeSheet(): HTMLCanvasElement {
  const size = OFFICE_WISP_SIZE;
  const sheet = document.createElement('canvas');
  sheet.width = size * 6;
  sheet.height = size;
  const ctx = sheet.getContext('2d')!;
  for (let v = 0; v < 6; v++) {
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const x = (i - 8) / 8, y = (j - 8) / 8;
      const a = Math.atan2(y, x), r = Math.hypot(x, y);
      const edge = .87 + .093 * Math.sin(3 * a + v * 2.5) + .063 * Math.cos(5 * a - v * 2);
      const haze = edge - r;
      if (haze < 0) continue;
      const light = -y - x * .25;
      const color = light > .4 ? '#ffffff' : light > -.075 ? '#f2f7ff' : light > -.38 ? '#d9e4ee' : '#8493aa';
      ctx.fillStyle = color;
      ctx.globalAlpha = haze > .38 ? .87 : haze > .2 ? .65 : haze > .085 ? .44 : .25;
      ctx.fillRect(v * size + i, j, 1, 1);
    }
  }
  return sheet;
}
