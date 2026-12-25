/**
 * 작업대 (BAE경의 메인 화면): 시작 줄 → (다른 그림을 보거나 작게 접어 둔 동안) 지금 작업 한 줄 → 작업판 하나 → 내 기록.
 * 기다리기 · 다 그린 뒤 · 고치기 · 기록 보기를 모두 작업판(WorkBoard)이 맡는다 (설계 5.1).
 * 보여 주기만 한다: 글자 · 숫자는 상태 쪽이 만들어 넘기고, 누른 것은 actions 로 알린다.
 */
import { ClipboardPaste, CopyPlus, Eraser, ImageDown, Layers, Pencil, Plus, Rotate3d, Scaling, Upload } from 'lucide-react';
import type { BaeStartKind, BaeWorkbenchProps } from './benchTypes';
import { DropZones } from './DropZones';
import { NowLine } from './NowLine';
import { WorkBoard } from './WorkBoard';
import { RecordList } from '../records/RecordList';
import './bench.css';
import './board.css';
import '../windows/bae-stage3.css';

export type { BaeStartKind } from './benchTypes';

export function Workbench({ onStart, bench, loading, now, folded, actions, book, log, drop }: BaeWorkbenchProps) {
  return (
    <>
      <section className="bae-start" aria-label="시작하기">
        <div className="bae-start-group">
          <button type="button" className="bae-btn bae-btn-primary" onClick={() => onStart('new')}><Plus size={16} aria-hidden="true" />새 배경 만들기</button>
          <button type="button" className="bae-btn bae-btn-tint bae-tool bae-tool-same" onClick={() => onStart('same')}><CopyPlus size={16} aria-hidden="true" />같은 장소 다른 컷</button>
        </div>
        <div className="bae-start-group bae-push" role="group" aria-labelledby="bae-tools-label">
          <span className="bae-group-label" id="bae-tools-label">그림 불러와 도구만</span>
          <button type="button" className="bae-btn bae-btn-tool bae-tool bae-tool-layers" onClick={() => onStart('layers')}><Layers size={16} aria-hidden="true" />레이어로 나누기</button>
          <button type="button" className="bae-btn bae-btn-tool bae-tool bae-tool-angle" onClick={() => onStart('angle')}><Rotate3d size={16} aria-hidden="true" />다른 각도로</button>
          <button type="button" className="bae-btn bae-btn-tool bae-tool bae-tool-upscale" onClick={() => onStart('upscale')}><Scaling size={16} aria-hidden="true" />4K로 키우기</button>
          <button type="button" className="bae-btn bae-btn-tool bae-tool bae-tool-denoise" onClick={() => onStart('denoise')}><Eraser size={16} aria-hidden="true" />노이즈 제거</button>
        </div>
      </section>

      {now ? <NowLine now={now} /> : null}
      {folded && !drop ? null : (
        <section className="bae-bench" aria-labelledby="bae-bench-h">
          <h2 className="bae-vh" id="bae-bench-h">작업판</h2>
          {drop ? <DropZones drop={drop} /> : bench ? <WorkBoard b={bench} a={actions} book={book} /> : <BlankBoard loading={loading} onStart={onStart} />}
        </section>
      )}

      <RecordList {...log} />
    </>
  );
}

/** 빈 작업대: 시작하는 세 길. 그림을 끌어다 놓으면 놓는 자리 여섯 칸이 뜬다 (DropZones). */
function BlankBoard({ loading, onStart }: { loading: boolean; onStart(kind: BaeStartKind): void }) {
  if (loading) return <div className="bae-blank" aria-busy="true"><div className="bae-pane" /><div className="bae-pane bae-pane-pic"><span className="bae-sk bae-sk-stage" /></div></div>;
  return (
    <div className="bae-blank">
      <section className="bae-pane" aria-label="지금 할 일">
        <div className="bae-sec">
          <h3 className="bae-sec-h">러프로 시작해요</h3>
          <p className="bae-hint">러프를 그리거나 넣으면 PD가 읽고 주문서를 써요.</p>
          <button type="button" className="bae-btn bae-btn-block" onClick={() => onStart('new')}><Pencil size={16} aria-hidden="true" />러프 그리기</button>
          <button type="button" className="bae-btn bae-btn-block" onClick={() => onStart('new')}><ClipboardPaste size={16} aria-hidden="true" />그림 붙여넣기</button>
          <button type="button" className="bae-btn bae-btn-block" onClick={() => onStart('new')}><Upload size={16} aria-hidden="true" />파일 고르기</button>
        </div>
      </section>
      <div className="bae-pane bae-pane-pic">
        <div className="bae-blank-well">
          <ImageDown size={24} aria-hidden="true" />
          <p className="bae-sec-h">그림을 여기로 끌어다 놓아도 돼요</p>
          <p className="bae-hint">러프로 쓸지, 이 그림에서 새 컷을 만들지, 도구만 쓸지 놓을 때 골라요.</p>
        </div>
      </div>
    </div>
  );
}
