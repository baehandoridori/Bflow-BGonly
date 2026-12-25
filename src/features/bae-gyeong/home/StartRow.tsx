/** 시작 줄 (설계 5.1): 새로 그리는 길 둘과, 앱 밖의 그림을 손보는 길 하나. 도구는 그림을 고른 뒤에 묻는다 (ImportPick). */
import { CopyPlus, FolderOpen, Plus } from 'lucide-react';
import type { BaeStartKind } from './benchTypes';

export function StartRow({ onStart }: { onStart(kind: BaeStartKind): void }) {
  return (
    <section className="bae-start" aria-label="시작하기">
      <button type="button" className="bae-btn bae-btn-primary" onClick={() => onStart('new')}><Plus size={16} aria-hidden="true" />새 배경 만들기</button>
      <button type="button" className="bae-btn bae-btn-tint bae-tool bae-tool-same" onClick={() => onStart('same')}><CopyPlus size={16} aria-hidden="true" />같은 장소 다른 컷</button>
      <button type="button" className="bae-btn" onClick={() => onStart('import')}><FolderOpen size={16} aria-hidden="true" />불러온 그림 손보기</button>
    </section>
  );
}
