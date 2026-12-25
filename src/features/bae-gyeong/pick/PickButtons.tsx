/** 그림을 넣는 자리마다 늘 보이는 단추 둘 (설계 5.5): 내 그림에서 고르기 · 파일에서 넣기. */
import { useRef } from 'react';
import { FolderOpen, LayoutGrid } from 'lucide-react';

export function PickButtons({ onPick, onFiles, label, many = true, off = false, narrow = false }: { onPick(): void; onFiles(f: File[]): void; /** 무엇을 넣는 자리인지 (읽어 주는 글) */ label?: string; many?: boolean; off?: boolean; /** 좁은 칸: 짧은 글로 한 줄에 */ narrow?: boolean }) {
  const file = useRef<HTMLInputElement>(null); const to = label ? `${label}: ` : '';
  return (
    <div className="bae-pick-two">
      <button type="button" className="bae-btn bae-btn-s" aria-label={`${to}내 그림에서 고르기`} disabled={off} onClick={onPick}><LayoutGrid size={14} aria-hidden="true" />내 그림에서{narrow ? '' : ' 고르기'}</button>
      <button type="button" className="bae-btn bae-btn-s" aria-label={`${to}파일에서 넣기`} disabled={off} onClick={() => file.current?.click()}><FolderOpen size={14} aria-hidden="true" />파일에서{narrow ? '' : ' 넣기'}</button>
      <input ref={file} className="bae-vh" type="file" accept="image/*" multiple={many} tabIndex={-1} aria-hidden="true" onChange={(e) => { const list = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/')); e.target.value = ''; if (list.length) onFiles(list); }} />
    </div>
  );
}
