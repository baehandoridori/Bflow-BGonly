/**
 * 그려서 알려 주기 (설계 5.4): 고칠 모양을 지금 그림 위에 그린다. 러프 초안과 섞이지 않게 그림판 엔진을 하나 더 띄운다.
 * 칠한 것은 그림 모델이 받는 그림에 그대로, 빨간 것은 PD 가 읽는 그림에만 들어간다. '됐어요'를 누르면 그린 자리가 고칠 곳 하나가 된다.
 * 창을 그냥 닫아도(Esc · 바깥 · X) 그린 것은 남긴다. 버리는 것은 '그만두기' 하나다.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Loader2, PenLine } from 'lucide-react';
import { toast } from 'sonner';
import { inkLoop } from '@/shared/bae/edit/ink';
import { mendGrid } from '@/shared/bae/edit/mendGrid';
import { BoardView, createBoard, type Board } from '../make/board';
import { BoardPreviews } from '../make/board/BoardPreviews';
import { fileToDataUrl, makeCanvas, toBlob } from '../make/board/image';
import { baeDataUrlBytes } from '../state/baeBases';
import type { BaeInk } from '../state/useBaeMarks';
import { BaeWindow } from '../windows/BaeWindow';

const NO_MEMORY = { get: (_k: string, d: unknown) => d, set: () => undefined };
/** 종이는 고칠 그림의 비율 그대로, 긴 변 1536 (비율 목록에 없는 그림도 있다) */
const paperOf = (w: number, h: number): [number, number] => { const k = 1536 / Math.max(w, h); return [Math.round(w * k), Math.round(h * k)]; };
/** 칠한 것과 빨간 것이 닿은 자리를 감싼 고리. 아무것도 안 그렸으면 null */
function loopOf(layers: HTMLCanvasElement[], w: number, h: number) {
  const g = mendGrid(w, h); const x = makeCanvas(g.w, g.h).getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high';
  for (const l of layers) x.drawImage(l, 0, 0, g.w, g.h);
  const d = x.getImageData(0, 0, g.w, g.h).data; const on = new Uint8Array(g.w * g.h); for (let i = 0; i < on.length; i++) on[i] = d[i * 4 + 3] > 6 ? 1 : 0;
  return inkLoop(on, g);
}
const paintBlob = (u: string | null) => { const d = u ? baeDataUrlBytes(u) : null; return d ? new Blob([d.bytes as BlobPart], { type: 'image/png' }) : null; };

export interface InkBoardProps {
  /** 고칠 그림 */
  pic: { src: string; w: number; h: number };
  /** 앞서 그려 둔 것 (이어 그린다) */
  start: BaeInk | null;
  /** 그린 것 한 벌과 그 자리. 다 지웠으면 null */
  onDone(r: (BaeInk & { loop: [number, number][] }) | null): void;
  onClose(): void;
}
export function InkBoard({ pic, start, onDone, onClose }: InkBoardProps) {
  const ref = useRef<Board | null>(null); if (!ref.current) ref.current = createBoard({ size: paperOf(pic.w, pic.h), memory: NO_MEMORY, onToast: (t) => toast(t) });
  const board = ref.current; const u = useSyncExternalStore(board.subscribe, board.ui, board.ui); const [busy, setBusy] = useState(false);
  const from = useRef(start ? null : board.rev());   // 처음 모습 (이어 그릴 것을 아직 못 폈으면 null)
  useEffect(() => {
    let off = false; let url = '';
    void (async () => {
      if (start) { await board.restore({ paint: paintBlob(start.paint), notes: structuredClone(start.items) }); if (off) return; from.current = board.rev(); }
      // 서버 미리보기도 이 화면의 그림으로 바꿔 깐다: 다른 곳의 그림이면 색 집기가 색을 읽지 못한다
      const b = await (await fetch(pic.src)).blob(); if (off) return; url = URL.createObjectURL(b); await board.setUnder(url, 1);
    })().catch(() => { if (!off) { toast.error('지금 그림을 열지 못했어요. 잠시 뒤에 다시 눌러 주세요.'); onClose(); } });
    return () => { off = true; if (url) URL.revokeObjectURL(url); };
    // 처음 열 때 한 번만: 그리는 사이 값이 바뀌어도 그리던 것을 덮지 않는다
  }, [board]); // eslint-disable-line react-hooks/exhaustive-deps
  const keep = async () => {
    if (busy) return; board.setTool(board.ui().tool);   // 적던 빨간 글씨를 마친다
    if (from.current === null || board.rev() === from.current) { onClose(); return; }   // 바꾼 것이 없다
    setBusy(true);
    try {
      const paint = board.exportLayer('paint'); const notes = board.exportLayer('notes'); const loop = loopOf([paint, notes], pic.w, pic.h); if (!loop) { onDone(null); return; }
      const d = await board.serialize(); const url = async (b: Blob | null) => (b ? fileToDataUrl(b) : null);
      onDone({ paint: await url(d.paint), notes: await url(d.notes.length ? await toBlob(notes) : null), items: d.notes, loop });
    } catch { setBusy(false); toast.error('그린 것을 담지 못했어요. 다시 눌러 주세요.'); }
  };
  return (
    <BaeWindow
      className="bae-pop-board" tool="make" icon={<PenLine size={18} aria-hidden="true" />} title="그려서 알려 주기" sub="고칠 모양을 그림 위에 대충 그려요. 그린 자리가 고칠 곳 하나가 돼요" onClose={() => { void keep(); }}
      headActions={(
        <>
          <button type="button" className="bae-btn bae-btn-s" title="이번에 그린 것을 버리고 닫아요" onClick={onClose}>그만두기</button>
          <button type="button" className="bae-btn bae-btn-primary bae-btn-s" disabled={busy || (!start && !u.painted && !u.noteCount)} aria-busy={busy || undefined} onClick={() => { void keep(); }}>{busy ? <Loader2 size={14} className="bae-spin" aria-hidden="true" /> : null}됐어요</button>
        </>
      )}
    >
      <div className="bb-win"><BoardView board={board} ink side={<BoardPreviews board={board} ink />} /></div>
    </BaeWindow>
  );
}
