/** 도트 그림 한 장을 화면에 놓는다. 크기는 CSS 가 정하고 도트는 또렷하게 키운다. */
import { useEffect, useRef } from 'react';
import type { OfficePixels } from '../../domain/officePixels';
import { officeArtShown } from '../../domain/officeSprite';
import type { OfficeArt } from '../../domain/officeSprite';
import { crazyArt, crazyMapArt, crazyMapPhoto } from '../render/crazyArt';
import type { CrazyArtKey } from '../render/crazyArt';
import type { CrazyMapId } from '../rules/types';

type Crop = readonly [x: number, y: number, w: number, h: number];
/** 캐릭터 그림(32×48)에서 얼굴만. */
const FACE: Crop = [3, 3, 26, 26];

export function CrazyPixels({ px, crop, className = '' }: { px: OfficePixels; crop?: Crop; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), [x, y, w, h] = crop ?? [0, 0, px.w, px.h];
  useEffect(() => { canvas.current?.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.w, px.h), -x, -y); }, [px, x, y, w, h]);
  return <canvas ref={canvas} width={w} height={h} className={`cz-pixels ${className}`} aria-hidden="true" />;
}

export function CrazyFace({ art }: { art: OfficeArt }) {
  return <CrazyPixels px={officeArtShown(art).D} crop={FACE} className="cz-face" />;
}

let drawn: Record<CrazyArtKey, OfficePixels> | null = null;
/** 아이템 · 비상용 그림. 탈것은 얼굴만 보인다. */
export function CrazyIcon({ name }: { name: CrazyArtKey }) {
  drawn ??= crazyArt('a');
  return <CrazyPixels px={drawn[name]} crop={name === 'mh' || name === 'pirate' ? FACE : undefined} className="cz-icon" />;
}

const maps = new Map<CrazyMapId, OfficePixels>();
/** 맵을 위에서 본 작은 그림. */
export function CrazyMapPicture({ map }: { map: CrazyMapId }) {
  let px = maps.get(map);
  if (!px) maps.set(map, px = crazyMapArt(map));
  return <CrazyPixels px={px} className="cz-map" />;
}

/** 맵의 큰 그림(실제 판 그대로). 두 배로 또렷하게 키워 두고 CSS 로 줄인다 — 도트의 크기가 들쭉날쭉해 보이지 않는다. */
export function CrazyMapPhoto({ map }: { map: CrazyMapId }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const px = crazyMapPhoto(map), from = document.createElement('canvas'), to = canvas.current!;
    from.width = px.w; from.height = px.h; to.width = px.w * 2; to.height = px.h * 2;
    from.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.w, px.h), 0, 0);
    const g = to.getContext('2d')!;
    g.imageSmoothingEnabled = false; g.drawImage(from, 0, 0, to.width, to.height);
  }, [map]);
  return <canvas ref={canvas} aria-hidden="true" />;
}
