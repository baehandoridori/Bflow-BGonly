/**
 * 도트 그림 한 장을 화면에 놓는다. 크기는 CSS 가 정한다. 도트를 정수배(up)로 키워 두고 화면이 부드럽게 줄이므로, 배율이 125 · 175%처럼 어중간해도 도트의
 * 크기가 고르다(도트째로 늘리면 한 점짜리와 두 점짜리가 섞인다). up 은 화면에 보일 크기보다 크게 둔다.
 */
import { useEffect, useRef } from 'react';
import type { OfficePixels } from '../../domain/officePixels';
import { officeArtShown } from '../../domain/officeSprite';
import type { OfficeArt } from '../../domain/officeSprite';
import { crazyArt } from '../render/crazyArt';
import type { CrazyArtKey } from '../render/crazyArt';

type Crop = readonly [x: number, y: number, w: number, h: number];
/** 캐릭터 그림(32×48)에서 얼굴만. */
const FACE: Crop = [3, 3, 26, 26];

export function CrazyPixels({ px, crop, up = 4, className = '' }: { px: OfficePixels; crop?: Crop; up?: number; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), [x, y, w, h] = crop ?? [0, 0, px.w, px.h];
  useEffect(() => {
    const flat = document.createElement('canvas'), out = canvas.current!.getContext('2d')!;
    flat.width = w; flat.height = h;
    flat.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.w, px.h), -x, -y);
    out.imageSmoothingEnabled = false; out.clearRect(0, 0, w * up, h * up); out.drawImage(flat, 0, 0, w * up, h * up);
  }, [px, x, y, w, h, up]);
  return <canvas ref={canvas} width={w * up} height={h * up} className={`cz-pixels ${className}`} aria-hidden="true" />;
}

export function CrazyFace({ art }: { art: OfficeArt }) {
  return <CrazyPixels px={officeArtShown(art).D} crop={FACE} className="cz-face" />;
}

let drawn: Record<CrazyArtKey, OfficePixels> | null = null;
/** 아이템 · 비상용 그림. 탈것은 얼굴만 보인다. */
export function CrazyIcon({ name }: { name: CrazyArtKey }) {
  drawn ??= crazyArt();
  return <CrazyPixels px={drawn[name]} crop={name === 'mh' || name === 'pirate' ? FACE : undefined} className="cz-icon" />;
}
