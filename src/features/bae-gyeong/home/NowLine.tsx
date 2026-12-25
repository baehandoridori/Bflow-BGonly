/** 지금 작업 한 줄 (설계 5.2): 다른 그림을 보거나 작게 접어 둔 동안 '그리는 중 18초째 · 돌아가기 · 그만두기'. 그동안 끝나면 '보기'. */
import { useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import type { BaeNowView } from './benchTypes';

export function NowLine({ now }: { now: BaeNowView }) {
  // '작게 보기'를 눌러 그 단추가 사라졌으면 여기로 이어 준다 (키보드로 쓰는 사람)
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (document.activeElement === document.body) back.current?.focus({ preventScroll: true }); }, []);
  return (
    <div className="bae-now">
      {now.busy ? <Loader2 size={16} className="bae-spin" aria-hidden="true" /> : null}
      <span role="status">{now.text}</span>
      {now.sec ? <span className="bae-now-sec bae-num" aria-hidden="true">{now.sec}</span> : null}
      <button ref={back} type="button" className={`bae-btn bae-btn-s bae-push${now.busy ? '' : ' bae-btn-tint'}`} onClick={now.onBack}>{now.busy ? '돌아가기' : '보기'}</button>
      {now.onStop ? <button type="button" className="bae-btn bae-btn-ghost bae-btn-s" onClick={now.onStop}>그만두기</button> : null}
    </div>
  );
}
