/**
 * 작업대 (BAE경의 메인 화면): 시작 줄 → (다른 그림을 보거나 작게 접어 둔 동안) 지금 작업 한 줄 → 작업판 하나 → 내 기록.
 * 기다리기 · 다 그린 뒤 · 고치기 · 기록 보기를 모두 작업판(WorkBoard)이 맡는다 (설계 5.1).
 * 보여 주기만 한다: 글자 · 숫자는 상태 쪽이 만들어 넘기고, 누른 것은 actions 로 알린다.
 */
import { ClipboardPaste, ImageDown, Pencil, Upload } from 'lucide-react';
import type { BaeStartKind, BaeWorkbenchProps } from './benchTypes';
import { DropZones } from './DropZones';
import { NowLine } from './NowLine';
import { StartRow } from './StartRow';
import { WorkBoard } from './WorkBoard';
import { RecordList } from '../records/RecordList';
import './bench.css';
import './board.css';
import '../windows/bae-stage3.css';

export type { BaeStartKind } from './benchTypes';

export function Workbench({ onStart, bench, loading, now, folded, actions, book, log, drop }: BaeWorkbenchProps) {
  return (
    <>
      <StartRow onStart={onStart} />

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
