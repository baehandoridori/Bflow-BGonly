/**
 * 캐릭터 그림 — 서 있는 그림 네 장(앞·뒤·왼쪽·오른쪽, 32×48)만 두고, 걷는 그림은 계산으로 만든다.
 * 여기의 기본 캐릭터는 임시 그림이다(도트 편집기 PR 에서 직접 그린 그림으로 바뀐다).
 */
import type { OfficeFacing } from '../../../shared/officeLayout.ts';
import { createOfficePixels, mirrorOfficePixels, officeScaledBrush, officeShade, outlineOfficePixels } from './officePixels.ts';
import type { OfficePixels } from './officePixels.ts';

export const OFFICE_SPRITE_W = 32;
export const OFFICE_SPRITE_H = 48;

export interface OfficePalette {
  hair: string;
  hairHi: string;
  shirt: string;
  shade: string;
  pants: string;
  skin: string;
  blush: string;
}

/** 머리·윗옷·바지·살색 네 가지에서 나머지 색(머리 윤기, 옷 그늘, 볼)을 만든다. */
export function officePalette(hair: string, shirt: string, pants: string, skin: string): OfficePalette {
  return { hair, hairHi: officeShade(hair, 0.22), shirt, shade: officeShade(shirt, -0.18), pants, skin, blush: officeShade(skin, -0.1) };
}

/** 내 캐릭터의 기본 색(맛보기의 '나'). */
export const OFFICE_DEFAULT_PALETTE: OfficePalette = officePalette('#2f2a35', '#6c5ce7', '#3a3d52', '#f1c9a5');

/**
 * 캐릭터를 아직 그리지 않은 사람들의 기본 색 여덟 벌(2단계 '같이 있기'). 머리와 옷의 색만 다르고 생김새와 살색은 같다. 첫 벌은 지금의
 * 기본 그대로다. 윗옷이 서로 다른 색이고, 바닥 · 벽의 색(회색 · 나무색 · 크림색)과 섞이지 않는 것으로 골랐다.
 */
export const OFFICE_DEFAULT_PALETTES: readonly OfficePalette[] = [
  OFFICE_DEFAULT_PALETTE,
  officePalette('#6b3f26', '#e8743b', '#3d4a5c', '#f1c9a5'),
  officePalette('#23252e', '#1f9e8f', '#574a3f', '#f1c9a5'),
  officePalette('#d9a441', '#2f86e0', '#2e3350', '#f1c9a5'),
  officePalette('#8c3b2a', '#3fae4a', '#4b3f57', '#f1c9a5'),
  officePalette('#3a2c25', '#f2c230', '#37506b', '#f1c9a5'),
  officePalette('#2b3a63', '#e35d96', '#463a4f', '#f1c9a5'),
  officePalette('#b9bccb', '#2f3446', '#7a3640', '#f1c9a5'),
];

/** 그 계정의 기본 색: 계정 id 의 글자 번호를 모두 더해 여덟으로 나눈 나머지 번째 벌. 어느 PC 에서 보아도 같다. */
export function officeDefaultPaletteFor(userId: string): OfficePalette {
  let sum = 0;
  for (let i = 0; i < userId.length; i++) sum += userId.charCodeAt(i);
  return OFFICE_DEFAULT_PALETTES[sum % OFFICE_DEFAULT_PALETTES.length];
}

const SHOE = '#2b2d3a';
const EYE = '#1d1b26';

/** 서 있는 그림 한 장. 16×24 기준으로 적고 2배로 키운다. dir 은 D(앞)·U(뒤)·R(오른쪽) — 왼쪽은 오른쪽을 뒤집는다. */
function drawStanding(palette: OfficePalette, dir: 'D' | 'U' | 'R'): OfficePixels {
  const px = createOfficePixels(OFFICE_SPRITE_W, OFFICE_SPRITE_H), r = officeScaledBrush(px, OFFICE_SPRITE_W / 16), p = palette;
  const up = dir === 'U', side = dir === 'R';
  if (side) {
    r(p.pants, 6, 19, 4, 3); r(SHOE, 6, 22, 5, 1);
    r(p.shirt, 5, 12, 6, 7); r(p.shade, 7, 13, 2, 4); r(p.skin, 7, 17, 2, 1);
  } else {
    r(p.pants, 5, 19, 3, 3); r(SHOE, 5, 22, 3, 1); r(p.pants, 8, 19, 3, 3); r(SHOE, 8, 22, 3, 1);
    r(p.shirt, 4, 12, 8, 7); r(p.shirt, 3, 12, 1, 5); r(p.shirt, 12, 12, 1, 5); r(p.skin, 3, 17, 1, 1); r(p.skin, 12, 17, 1, 1);
    if (!up) r(p.shade, 7, 12, 2, 1);
  }
  r(p.hair, 4, 2, 8, 1); r(p.hair, 3, 3, 10, 9);
  if (up) r(p.skin, 6, 11, 4, 1);
  else if (side) { r(p.skin, 7, 6, 6, 6); r(p.hair, 7, 6, 2, 2); r(EYE, 11, 8, 1, 2); }
  else {
    r(p.skin, 4, 6, 8, 6); r(p.hair, 4, 6, 1, 2); r(p.hair, 11, 6, 1, 2); r(EYE, 5, 8, 1, 2); r(EYE, 10, 8, 1, 2);
    r(p.blush, 4, 10, 1, 1); r(p.blush, 11, 10, 1, 1);
  }
  r(p.hairHi, 5, 3, 3, 1);
  outlineOfficePixels(px);
  return px;
}

export type OfficeArt = Record<OfficeFacing, OfficePixels>;

/** 색에서 서 있는 그림 네 장을 만든다. */
export function officeArtFromPalette(palette: OfficePalette): OfficeArt {
  const right = drawStanding(palette, 'R');
  return { D: drawStanding(palette, 'D'), U: drawStanding(palette, 'U'), R: right, L: mirrorOfficePixels(right) };
}

export const OFFICE_FACINGS: readonly OfficeFacing[] = ['D', 'U', 'L', 'R'];

/** 무대는 투명도가 절반을 넘는 점만 그린다(render/officeTexture.ts 의 스프라이트). 그런 점이 하나도 없는 그림이 '빈 그림'이다. */
const SHOWN_ALPHA = 128;

/** 그 방향의 그림이 비었는지: 무대에 그려질 점이 하나도 없다. */
export function officePoseEmpty(pixels: OfficePixels): boolean {
  for (let i = 3; i < pixels.data.length; i += 4) if (pixels.data[i] >= SHOWN_ALPHA) return false;
  return true;
}

/** 빈 방향들(없으면 빈 목록). 그리기 패널이 방향 단추에 표시한다. */
export function officeEmptyPoses(art: OfficeArt): OfficeFacing[] {
  return OFFICE_FACINGS.filter((dir) => officePoseEmpty(art[dir]));
}

let defaultArt: OfficeArt | null = null;
/** 기본 캐릭터의 서 있는 그림 네 장(한 번 만들어 돌려 쓴다 — 고치지 않는다). */
export function officeDefaultArt(): OfficeArt {
  return defaultArt ??= officeArtFromPalette(OFFICE_DEFAULT_PALETTE);
}

/**
 * 무대에 그릴 그림: 어떤 방향의 그림이 통째로 비어 있으면 그 방향만 기본 캐릭터의 같은 방향 그림으로 대신한다.
 * 걷는 그림 · 앉은 모습은 이 네 장에서 나오므로 같은 규칙을 따른다. 받은 그림은 고치지 않는다(저장된 그림은 빈 채로 남는다) —
 * 그릴 때만 대신한다. 빈 방향이 없으면 받은 그 객체를 그대로 돌려준다.
 */
export function officeArtShown(art: OfficeArt, base: OfficeArt = officeDefaultArt()): OfficeArt {
  let shown: OfficeArt | null = null;
  for (const dir of OFFICE_FACINGS) {
    if (!officePoseEmpty(art[dir])) continue;
    shown ??= { ...art };
    shown[dir] = base[dir];
  }
  return shown ?? art;
}

/**
 * 걷는 그림 한 장을 만든다. frame 0 은 서 있는 그림 그대로다.
 * 앞·뒤는 한쪽 다리를 조금 들어 올리고(1 은 왼쪽, 2 는 오른쪽), 옆은 두 다리를 앞뒤로 벌린다. 점 수가 늘면 움직이는 폭도 같이 는다.
 */
export function deriveOfficeWalkFrame(src: OfficePixels, dir: OfficeFacing, frame: 0 | 1 | 2): OfficePixels {
  const { w, h } = src, out = createOfficePixels(w, h), s = src.data, o = out.data;
  if (!frame) { o.set(s); return out; }
  const u = Math.max(1, Math.round(w / 16)), half = w / 2, side = dir === 'L' || dir === 'R';
  const legs = Math.round(h * 19 / 24), knee = Math.round(h * 20 / 24), gap = Math.round(h * 21 / 24);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sx = x, sy = y;
    if (y >= legs) {
      if (side) {
        if (y >= knee) {
          if (y >= gap && x >= half - u && x < half + u) continue;
          sx = x + (x < half ? u : -u);
        }
      } else if ((frame === 1) === (x < half)) sy = y + u;
    }
    if (sx < 0 || sx >= w || sy >= h) continue;
    const si = (sy * w + sx) * 4, oi = (y * w + x) * 4;
    o[oi] = s[si]; o[oi + 1] = s[si + 1]; o[oi + 2] = s[si + 2]; o[oi + 3] = s[si + 3];
  }
  return out;
}

export const OFFICE_FRAME_KEYS = ['D0', 'D1', 'D2', 'U0', 'U1', 'U2', 'L0', 'L1', 'L2', 'R0', 'R1', 'R2'] as const;
export type OfficeFrameKey = typeof OFFICE_FRAME_KEYS[number];

/** 서 있는 그림 네 장에서 열두 장(네 방향 × 서 있음·걷기 둘)을 만든다. */
export function buildOfficeFrames(art: OfficeArt): Record<OfficeFrameKey, OfficePixels> {
  const frames = {} as Record<OfficeFrameKey, OfficePixels>;
  for (const key of OFFICE_FRAME_KEYS) {
    const dir = key[0] as OfficeFacing;
    frames[key] = deriveOfficeWalkFrame(art[dir], dir, Number(key[1]) as 0 | 1 | 2);
  }
  return frames;
}
