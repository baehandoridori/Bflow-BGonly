/** 저장 (설계 5.8): 'PNG 저장'은 누르면 바로, 다른 모양은 옆 단추로 그 자리에 펼친다. */
import { useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Download } from 'lucide-react';
import type { BaeSaveKind, BaeSavesView } from '../make/exportPictures';
import { saveItems } from './menuItems';
import { PictureMenu } from './PictureMenu';

export interface SaveButtonsProps {
  saves?: BaeSavesView | null; onSave?(): void; onSaveAs?(kind: BaeSaveKind): void;
  small?: boolean;
  /** 같은 줄 앞에 놓을 단추 */
  children?: ReactNode;
}
export function SaveButtons({ saves, onSave, onSaveAs, small, children }: SaveButtonsProps) {
  const id = useId(); const more = useRef<HTMLButtonElement>(null); const [on, setOn] = useState(false);
  const shut = () => { setOn(false); more.current?.focus({ preventScroll: true }); };
  const items = onSave && onSaveAs && saves ? saveItems(saves, (k) => { shut(); onSaveAs(k); }) : []; const open = on && !!items.length;
  const cls = `bae-btn${small ? ' bae-btn-s' : ''}`; const px = small ? 14 : 16;
  return (
    <>
      <div className="bae-sec-acts">
        {children}
        {onSave ? <button type="button" className={cls} title="원래 크기 그대로 저장해요" onClick={onSave}><Download size={px} aria-hidden="true" />PNG 저장</button> : null}
        {items.length ? <button ref={more} type="button" className={`${cls} bae-more-btn`} aria-expanded={open} aria-controls={id} onClick={() => setOn(!open)}>다른 모양<ChevronDown size={px} aria-hidden="true" /></button> : null}
      </div>
      {open ? <PictureMenu id={id} label="다른 모양으로 저장" items={items} onClose={shut} /> : null}
    </>
  );
}
