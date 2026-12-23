/** 아이템 설명: 열네 가지가 무엇을 하는지. 방에서 연다. */
import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { CRAZY_ITEMS } from '../crazyItems';
import { CrazyIcon } from './CrazyPixels';

export function CrazyGuide({ onClose }: { onClose(): void }) {
  const shut = useRef<HTMLButtonElement>(null);
  useEffect(() => { shut.current?.focus({ preventScroll: true }); }, []);
  return (
    <div className="cz-cover" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cz-card cz-guide" role="dialog" aria-modal="true" aria-label="아이템 설명">
        <header><h2>아이템</h2><p className="cz-note">상자를 터뜨리면 나오고, 상자가 얼마 남지 않으면 빈 곳에도 떨어져요. 방귀에 닿으면 타 버리니 식은 뒤에 주워요.</p><button type="button" className="cz-quiet" ref={shut} onClick={onClose} aria-label="닫기" title="닫기"><X size={16} /></button></header>
        <ul>
          {[...CRAZY_ITEMS].map(([item, { art, name, about }]) => <li key={item}><CrazyIcon name={art} /><div><b>{name}</b><p>{about}</p></div></li>)}
        </ul>
      </div>
    </div>
  );
}
