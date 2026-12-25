/** 그림 아래 '더 하기' (설계 5.3)와 저장의 '다른 모양' (5.8): 이름과 한 줄 설명이 든 칸들. 띠 자리에 펼치므로 그림을 덮지 않는다. */
import { useEffect, useRef } from 'react';
import { Columns2, CopyPlus, Eraser, Layers, Loader2, Minimize2, Pipette, Rotate3d, Scaling, X } from 'lucide-react';
import type { PicMenuItem } from './menuItems';

const ICON: Record<PicMenuItem['id'], typeof X> = { upscale: Scaling, big: Scaling, noise: Eraser, lock: Pipette, layers: Layers, angle: Rotate3d, same: CopyPlus, fhd: Minimize2, side: Columns2 };
const TOOL: Partial<Record<PicMenuItem['id'], string>> = { upscale: 'upscale', big: 'upscale', noise: 'denoise', layers: 'layers', angle: 'angle', same: 'same' };

export function PictureMenu({ id, label = '더 하기', items, onClose }: { id: string; label?: string; items: PicMenuItem[]; onClose(): void }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => { root.current?.querySelector<HTMLButtonElement>('.bae-more-item:not(:disabled)')?.focus({ preventScroll: true }); }, []);
  return (
    <div ref={root} id={id} className="bae-more" role="group" aria-label={label} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <ul>
        {items.map((i) => {
          const Icon = i.busy ? Loader2 : ICON[i.id];
          return (
            <li key={i.id}>
              <button type="button" className={`bae-more-item bae-tool${TOOL[i.id] ? ` bae-tool-${TOOL[i.id]}` : ''}`} aria-pressed={i.on} aria-busy={!!i.busy || undefined} disabled={i.off} onClick={i.go}>
                <Icon size={16} className={i.busy ? 'bae-spin' : undefined} aria-hidden="true" /><b>{i.name}{i.on ? <i>켜짐</i> : null}</b><span>{i.busy || i.text}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="bae-ml-x" aria-label={`${label} 닫기`} onClick={onClose}><X size={16} aria-hidden="true" /></button>
    </div>
  );
}
