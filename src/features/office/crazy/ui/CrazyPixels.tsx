/**
 * 도트 그림 한 장을 화면에 놓는다. 크기는 CSS 가 정한다. 도트를 정수배(up)로 키워 두고 화면이 부드럽게 줄이므로, 배율이 125 · 175%처럼 어중간해도 도트의
 * 크기가 고르다(도트째로 늘리면 한 점짜리와 두 점짜리가 섞인다). up 은 화면에 보일 크기보다 크게 둔다.
 */
import { useEffect, useRef } from 'react';
import type { OfficePixels } from '../../domain/officePixels';
import { officeArtShown } from '../../domain/officeSprite';
import type { OfficeArt } from '../../domain/officeSprite';
import type { CrazyPieceAt } from '../crazyWear';
import { framesOf } from '../render/CrazyBoard';
import { CRAZY_FACE, crazyArt, iconCrop } from '../render/crazyArt';
import type { CrazyArtKey } from '../render/crazyArt';
import { ICON_H, ICON_W, wearIcon } from '../render/wear/icons';

type Crop = readonly [x: number, y: number, w: number, h: number];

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
  return <CrazyPixels px={officeArtShown(art).D} crop={CRAZY_FACE} className="cz-face" />;
}

let drawn: Record<CrazyArtKey, OfficePixels> | null = null;
/** 아이템 · 비상용 그림. */
export function CrazyIcon({ name }: { name: CrazyArtKey }) {
  drawn ??= crazyArt();
  return <CrazyPixels px={drawn[name]} crop={iconCrop(name)} className="cz-icon" />;
}

/** 치장 창에는 그림이 서른두 장이라 한꺼번에 그리면 여는 순간이 멈칫한다. 화면이 한 번 바뀔 때마다 이만큼(ms)씩만 그린다. */
const SPARE = 6;
const waiting = new Set<() => void>();
function paintSome(): void {
  if (waiting.size === 0) return;
  requestAnimationFrame(paintSome);
  const until = performance.now() + SPARE;
  for (const job of waiting) { waiting.delete(job); job(); if (performance.now() > until) return; }
}
/** 차례가 오면 그린다. 돌려준 것을 부르면 그만둔다. */
function later(job: () => void): () => void {
  if (waiting.size === 0) requestAnimationFrame(paintSome);
  waiting.add(job);
  return () => { waiting.delete(job); };
}

/** 치장 한 조각의 그림. art 는 입을 사람이고 hue 는 기본 방귀 줄기의 색이다. filled 가 1 보다 작으면 아직 못 연 것이라 색이 없고, 온 만큼 아래에서부터 내 방귀 색이 차오른다. 제 색은 열어야 나온다. */
export function WearIcon({ at: { set, part }, art, hue, filled = 1, up = 3 }: { at: CrazyPieceAt; art: OfficeArt; hue: number; filled?: number; up?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => later(() => {
    const pic = wearIcon(set, part, framesOf(art), hue), out = canvas.current!.getContext('2d')!, line = Math.round(ICON_H * (1 - filled));
    out.imageSmoothingEnabled = false; out.globalCompositeOperation = 'source-over'; out.clearRect(0, 0, ICON_W * up, ICON_H * up);
    out.filter = filled < 1 ? 'grayscale(1) opacity(.42)' : 'none'; out.drawImage(pic, 0, 0, ICON_W * up, ICON_H * up);
    if (filled >= 1 || line >= ICON_H) return;
    // 차오른 데까지: 조금 더 또렷하게 한 번 더 놓고, 그 위에만 방귀 색을 얹는다.
    const wide = ICON_W * up, top = line * up, tall = (ICON_H - line) * up;
    out.drawImage(pic, 0, line, ICON_W, ICON_H - line, 0, top, wide, tall);
    out.filter = 'none'; out.globalCompositeOperation = 'source-atop'; out.globalAlpha = 0.6; out.fillStyle = getComputedStyle(out.canvas).getPropertyValue('--gas').trim() || '#b9d96a';
    out.fillRect(0, top, wide, tall); out.globalAlpha = 1;
  }), [set, part, art, hue, filled, up]);
  return <canvas ref={canvas} width={ICON_W * up} height={ICON_H * up} className="cz-pixels cz-worn" aria-hidden="true" />;
}
