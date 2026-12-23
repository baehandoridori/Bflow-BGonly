/**
 * 그리지 않고 고르거나 끄는 판 — 머리 자리 맞추기 · 기본 그림에서 떼어 오기(ui/OfficeWearTab.tsx), 동작 칸의 머리 자리(ui/OfficeWearRows.tsx).
 * 도트 그림판(ui/OfficePixelPane.tsx)과 같은 모양이고, 누르고 끈 자리를 넓은 그림(64×64)의 점으로 바꿔 넘기기만 한다.
 */
import { useEffect, useRef } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import type { OfficePixelRect } from '../domain/officePixelEdit';
import type { OfficePixels } from '../domain/officePixels';
import { OFFICE_WIDE } from '../domain/officeWide';
import { paintOfficeCanvas } from './OfficePixelPane';
import './office-wear.css';

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function OfficeWearBoard({ pixels, tint = null, view, side, label, grab = false, boxes = [], onPress, onDrag, onDrop, onArrow, onEsc }: {
  /** 보일 그림(64×64). */
  pixels: OfficePixels;
  /** 그 위에 비칠 것(고른 점). */
  tint?: OfficePixels | null;
  /** 이 네모만 크게 보인다. */
  view: OfficePixelRect;
  /** 판의 가장 큰 크기(화면 점). */
  side: number;
  label: string;
  /** 끌어 옮기는 판이다(손 모양). */
  grab?: boolean;
  boxes?: readonly OfficePixelRect[];
  onPress: (x: number, y: number) => void;
  onDrag: (x: number, y: number) => void;
  /** 끌기가 끝났다. kept: 거짓이면 중간에 끊겼다. */
  onDrop: (kept: boolean) => void;
  onArrow?: (dx: number, dy: number) => void;
  onEsc: () => void;
}) {
  const host = useRef<HTMLDivElement>(null), picture = useRef<HTMLCanvasElement>(null), over = useRef<HTMLCanvasElement>(null), held = useRef<number | null>(null);
  const cell = Math.max(2, Math.floor(side / view.w));
  useEffect(() => { paintOfficeCanvas(picture.current, pixels); }, [pixels]);
  useEffect(() => { paintOfficeCanvas(over.current, tint); }, [tint]);
  // 열리면 포커스를 둔다: 방향키와 Esc 가 바로 듣고, 누르던 키가 사무실 무대로 새지 않는다.
  useEffect(() => { host.current?.focus({ preventScroll: true }); }, []);
  const at = (event: PointerEvent<HTMLDivElement>): [number, number] => {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    return [view.x + Math.floor((event.clientX - left) / Math.max(1, width) * view.w), view.y + Math.floor((event.clientY - top) / Math.max(1, height) * view.h)];
  };
  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || held.current !== null) return;
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    held.current = event.pointerId;
    onPress(...at(event));
  };
  const move = (event: PointerEvent<HTMLDivElement>) => { if (held.current === event.pointerId) onDrag(...at(event)); };
  const drop = (kept: boolean) => (event: PointerEvent<HTMLDivElement>) => {
    if (held.current !== event.pointerId) return;
    held.current = null;
    onDrop(kept);
  };
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const by = onArrow && ARROWS[event.code];
    if (!by && event.code !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    if (by) onArrow(...by); else onEsc();
  };
  const place = (rect: OfficePixelRect): CSSProperties => ({ left: rect.x * cell, top: rect.y * cell, width: rect.w * cell, height: rect.h * cell });
  return (
    <div className="office-px-frame office-wear-frame">
      <div ref={host} className="office-px-board" data-grab={grab || undefined} role="application" tabIndex={0} aria-label={label}
        style={{ width: view.w * cell, height: view.h * cell, '--office-px-cell': `${cell}px` } as CSSProperties}
        onPointerDown={down} onPointerMove={move} onPointerUp={drop(true)} onPointerCancel={drop(false)} onLostPointerCapture={drop(false)} onKeyDown={key}>
        <div className="office-px-sheet" style={{ left: -view.x * cell, top: -view.y * cell, width: OFFICE_WIDE * cell, height: OFFICE_WIDE * cell }}>
          <canvas ref={picture} className="office-px-layer" width={OFFICE_WIDE} height={OFFICE_WIDE} aria-hidden="true" />
          <canvas ref={over} className="office-px-layer office-wear-tint" width={OFFICE_WIDE} height={OFFICE_WIDE} aria-hidden="true" />
          <div className="office-px-grid" data-wide={cell < 7 || undefined} aria-hidden="true" />
          {boxes.map((box, n) => <div key={n} className="office-px-sel" style={place(box)} aria-hidden="true" />)}
        </div>
      </div>
    </div>
  );
}
