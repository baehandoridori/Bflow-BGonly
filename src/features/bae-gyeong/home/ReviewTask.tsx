/**
 * 그 자리에서 검수하기 (설계 5.8): 지금 할 일 칸이 검수로 바뀌고, 그림을 누르면 고치기와 똑같이 번호와 동그라미가 찍힌다.
 * 적던 것은 useBaeReviews 에 남아 다른 그림을 보고 와도 그대로다. 관리자의 확인 도장과는 따로다.
 */
import { useId } from 'react';
import { ClipboardCheck, Wrench } from 'lucide-react';
import { isBlankMark, type BaeMark } from '@/shared/bae/edit/marks';
import { BAE_REVIEW_SAY, isBlankReview } from '../state/useBaeReviews';
import { MarkList } from './MarkList';
import type { BaeReviewActions, BaeReviewPaneView, BaeReviewRate, BaeReviewView } from './benchTypes';

const RATES: readonly BaeReviewRate[] = ['좋음', '보통', '다시'];
/** '좋음 · 표시 2곳'. 말만 적었으면 어느 칸에 적었는지 */
export const reviewLine = (v: BaeReviewView): string => [v.rate, v.marks.length ? `표시 ${v.marks.length}곳` : ''].filter(Boolean).join(' · ') || [v.good && '좋았던 점', v.bad && '아쉬운 점'].filter(Boolean).join(' · ');

const doorSay = (v: BaeReviewPaneView): string => (v.draft ? '이어서 검수하기' : v.saved ? '검수 고치기' : '검수 남기기');

/** 검수하는 중의 칸 */
export function ReviewTask({ v, a, openId, onOpen, onHot }: { v: BaeReviewPaneView; a: BaeReviewActions; openId: string | null; onOpen(id: string | null): void; onHot(id: string | null): void }) {
  const id = useId(); const d = v.draft!; const put = a.onEdit; const blank = !v.saved && isBlankReview(d); const marks = (next: { marks?: BaeMark[] }) => { if (next.marks) put({ marks: next.marks }); };
  return (
    <section className="bae-sec bae-review" aria-labelledby={`${id}h`}>
      <h4 className="bae-sec-h" id={`${id}h`}>검수</h4>
      <p className="bae-hint">이 그림이 어땠는지 남겨요. 관리자의 확인 도장과는 따로예요.</p>
      <div className="bae-seg bae-seg-fill" role="group" aria-labelledby={`${id}h`}>
        {RATES.map((r) => <button key={r} type="button" className="bae-btn bae-btn-s" aria-pressed={d.rate === r} onClick={() => put({ rate: d.rate === r ? '' : r })}>{r}</button>)}
      </div>
      <div className="bae-review-marks">
        <p className="bae-label">표시한 곳</p>
        <MarkList marks={d.marks} review empty="그림을 누르면 번호가 붙고, 끌면 동그라미가 그려져요. 거기가 어땠는지 적어요." openId={openId} onOpen={onOpen} onHot={onHot} onChange={marks} />
      </div>
      {([['good', '좋았던 점'], ['bad', '아쉬운 점']] as const).map(([k, name]) => (
        <div key={k} className="bae-field"><label className="bae-label" htmlFor={id + k}>{name}</label><textarea className="bae-textarea bae-review-text" id={id + k} rows={2} maxLength={BAE_REVIEW_SAY} value={d[k]} onChange={(e) => put({ [k]: e.target.value })} /></div>
      ))}
      <div className="bae-sec-acts">
        <button type="button" className="bae-btn bae-btn-primary" aria-disabled={blank} title={blank ? '고르거나 적은 것이 아직 없어요' : undefined} onClick={a.onSave}>저장</button>
        <button type="button" className="bae-btn bae-btn-ghost" onClick={a.onStop}>그만두기</button>
      </div>
      {a.onFix && d.marks.some((m) => !isBlankMark(m)) ? <button type="button" className="bae-btn bae-btn-tint bae-btn-block" title="표시한 곳을 고칠 곳으로 옮겨요. 돈은 들지 않아요" onClick={a.onFix}><Wrench size={16} aria-hidden="true" />이 표시로 고치기</button> : null}
    </section>
  );
}

/** 검수로 들어가는 자리: 남긴 것 한 줄과 단추 */
export function ReviewDoor({ v, onOpen }: { v: BaeReviewPaneView; onOpen(): void }) {
  const id = useId();
  return (
    <section className="bae-sec bae-review" aria-labelledby={id}>
      <h4 className="bae-sec-h" id={id}>검수 <span className="bae-opt">선택</span></h4>
      <p className="bae-hint">{v.draft ? '적던 검수가 있어요. 이어서 적을 수 있어요.' : v.saved ? `남긴 검수: ${reviewLine(v.saved)}. 언제든 고칠 수 있어요.` : '원할 때만 남겨요. 남기지 않아도 저장하고 이어서 만들 수 있어요.'}</p>
      <div className="bae-sec-acts"><button type="button" className="bae-btn bae-btn-s" onClick={onOpen}><ClipboardCheck size={14} aria-hidden="true" />{doorSay(v)}</button></div>
    </section>
  );
}

/** 한 건 보기의 검수: 남긴 말과 표시(보기만). 고치는 곳은 작업대다 */
export function ReviewNote({ v, onEdit, shown, onShow, onHot }: { v: BaeReviewPaneView; onEdit(): void; shown: boolean; onShow(on: boolean): void; onHot(id: string | null): void }) {
  const id = useId(); const r = v.saved;
  return (
    <section className="bae-review-note" aria-labelledby={id}>
      <h3 className="bae-side-title" id={id}>검수</h3>
      <p className="bae-hint">{r ? reviewLine(r) : '원할 때만 남겨요. 남기지 않아도 저장하고 이어서 만들 수 있어요.'}</p>
      {r?.good ? <p className="bae-sec-p"><b>좋았던 점</b>{r.good}</p> : null}
      {r?.bad ? <p className="bae-sec-p"><b>아쉬운 점</b>{r.bad}</p> : null}
      {r?.marks.length ? (
        <>
          <MarkList marks={r.marks} empty="" review readOnly onHot={onHot} />
          <button type="button" className="bw-switch" role="switch" aria-checked={shown} onClick={() => onShow(!shown)}><span className="bw-switch-track" />그림에 표시 보기</button>
        </>
      ) : null}
      <button type="button" className="bae-btn bae-btn-s" onClick={onEdit}><ClipboardCheck size={14} aria-hidden="true" />{doorSay(v)}</button>
    </section>
  );
}
