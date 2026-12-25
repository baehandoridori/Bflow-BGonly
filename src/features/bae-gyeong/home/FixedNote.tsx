/** 고친 그림이 어떻게 됐나 (설계 5.3 '끝나면'): 표시 밖이 얼마나 바뀌었는지, PD 가 알아들은 말, 0원으로 하는 것 둘. 작업대와 한 건 보기가 같이 쓴다. */
import { AlertTriangle, Loader2 } from 'lucide-react';
import type { BaeFixedView } from './benchTypes';

export function FixedNote({ v }: { v: BaeFixedView }) {
  const { inset, swap } = v;
  return (
    <>
      {v.why ? <p className="bae-op-status is-warn" role="status"><AlertTriangle size={14} aria-hidden="true" /><span>{v.why}</span></p> : null}
      {v.text ? <p className="bae-sec-p bae-num">{v.text}</p> : null}
      {v.heard ? <p className="bae-hint"><b>PD가 알아들은 말</b> {v.heard}</p> : null}
      {inset ? <div className="bae-sec-acts"><button type="button" className="bae-btn bae-btn-primary" disabled={inset.busy} onClick={inset.onGo}>{inset.busy ? <Loader2 size={16} className="bae-spin" aria-hidden="true" /> : null}{inset.busy ? '이어 붙이는 중' : '표시한 곳만 이어 붙이기'}</button><span className="bae-hint">0원</span></div> : null}
      {swap ? (
        <div className="bae-seg bae-seg-fill" role="group" aria-label="어느 그림을 볼까요 (0원)" title="0원으로 바꿔 볼 수 있어요">
          {([[true, '표시한 곳만'], [false, '새 그림 전체']] as const).map(([on, label]) => (
            <button key={label} type="button" className="bae-btn bae-btn-s" aria-pressed={swap.on === on} disabled={swap.busy} onClick={() => { if (swap.on !== on) swap.onSwap(); }}>{label}</button>
          ))}
        </div>
      ) : null}
    </>
  );
}
