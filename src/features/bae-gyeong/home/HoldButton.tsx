/** 누르고 있는 동안만 켜지는 단추 (러프 비춰 보기 · 깜빡여 보기). 키보드는 Space 나 Enter 를 누르는 동안. */
import type { ReactNode } from 'react';

export function HoldButton({ on, off, title, onHold, children }: { on: boolean; off?: boolean; title: string; onHold(on: boolean): void; children: ReactNode }) {
  return (
    <button
      type="button" className="bae-btn bae-btn-s bae-lamp" aria-pressed={on} disabled={off} title={title}
      onPointerDown={(e) => { if (e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); onHold(true); }}
      onPointerUp={() => onHold(false)} onPointerCancel={() => onHold(false)} onLostPointerCapture={() => onHold(false)} onBlur={() => onHold(false)}
      onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) onHold(true); } }}
      onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onHold(false); } }}
    >{children}</button>
  );
}
