/** 불러온 그림 손보기 (설계 5.1): 고른 그림을 보여 주고 무엇을 할지 묻는 작은 창. 고치기는 작업판에 올리고, 나머지 넷은 놓는 자리(DropZones)의 도구와 같다. */
import { useEffect, useState } from 'react';
import { FolderOpen, Wrench } from 'lucide-react';
import { BaeWindow } from '../windows/BaeWindow';
import { ZONES } from './DropZones';
import './import-pick.css';

export type ImportTool = 'fix' | 'upscale' | 'denoise' | 'layers' | 'angle';
const TOOLS = ['upscale', 'denoise', 'layers', 'angle'] as const;

export function ImportPick({ file, onTool, onClose }: { file: File; onTool(t: ImportTool): void; onClose(): void }) {
  const [pic, setPic] = useState<{ url: string; size: string; bad: boolean } | null>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file); setPic({ url, size: '', bad: false });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <BaeWindow tool="make" icon={<FolderOpen size={18} />} title="이 그림으로 무엇을 할까요?" sub={[file.name, pic?.size].filter(Boolean).join(' · ')} onClose={onClose} className="bae-pop-import">
      <div className="bae-import">
        <div className="bae-import-pic">
          {pic?.bad ? <p className="bae-empty-text" role="alert">이 파일은 그림으로 열 수 없어요. 다른 파일을 골라 주세요.</p>
            : pic ? <img src={pic.url} alt="고른 그림" draggable={false} onLoad={(e) => { const { naturalWidth: w, naturalHeight: h } = e.currentTarget; setPic((p) => p && { ...p, size: `${w}×${h}` }); }} onError={() => setPic((p) => p && { ...p, bad: true })} /> : null}
        </div>
        <div className="bae-import-tools">
          <button type="button" className="bae-import-tool bae-import-fix bae-tool" disabled={pic?.bad} onClick={() => onTool('fix')}>
            <Wrench size={18} aria-hidden="true" /><span className="bae-zone-name">고치기</span><span className="bae-zone-text">바꿀 곳을 찍고 적으면 그 자리만 다시 그려요</span>
          </button>
          {TOOLS.map((t) => (
            <button key={t} type="button" className={`bae-import-tool bae-tool ${ZONES[t].tool}`} disabled={pic?.bad} onClick={() => onTool(t)}>
              {ZONES[t].icon}<span className="bae-zone-name">{ZONES[t].name}</span><span className="bae-zone-text">{ZONES[t].text}</span>
            </button>
          ))}
        </div>
      </div>
    </BaeWindow>
  );
}
