/**
 * 지금 할 일 칸 (설계 5.1 의 표). 상태마다 할 일만 놓는다. 토막마다 열쇠가 있어서, 주문서가 오거나 다 그려지는 순간에도 적던 칸이 그대로 남는다.
 */
import { useEffect, useRef } from 'react';
import { Wrench } from 'lucide-react';
import { fixCount, type BaeMark } from '@/shared/bae/edit/marks';
import { AfterDone, AfterPick } from './AfterPick';
import { FixedNote } from './FixedNote';
import { MarkList } from './MarkList';
import { FixPane } from './FixPane';
import { AutoDraw, OrderAsk, OrderSheet, PdRead } from './OrderPane';
import { ReviewDoor, ReviewTask } from './ReviewTask';
import { SaveButtons } from './SaveButtons';
import type { BaeBenchActions, BaeBenchView, BaeBookView } from './benchTypes';

export interface TaskPaneProps {
  b: BaeBenchView; a: BaeBenchActions; book: BaeBookView;
  /** 고쳐 그리는 중이거나 그러다 멈췄으면 이번에 고치는 자리 */
  fixed: BaeMark[] | null;
  openId: string | null; onOpen(id: string | null): void; onHot(id: string | null): void;
}

export function TaskPane({ b, a, book, fixed, openId, onOpen, onHot }: TaskPaneProps) {
  const s = b.stage; const v = b.orderPane; const root = useRef<HTMLDivElement>(null);
  const fixing = s === 'fixing' || s === 'record'; const n = fixCount(book.marks);
  const asking = !!v && (s === 'ordered' || s === 'revising' || (s === 'failed' && !!v.draw));
  // 단추로 고치기를 열었으면 적을 칸으로 (그 단추는 사라진다)
  useEffect(() => { if (s === 'fixing' && b.by === 'button') root.current?.querySelector<HTMLElement>('.bae-ml input, .bae-ml-whole input')?.focus({ preventScroll: true }); }, [b.id, s, b.by]);

  const list = { marks: book.marks, openId, onOpen, onHot, onChange: (next: { marks?: BaeMark[]; whole?: string }) => a.onBook?.(next, false) };
  const summary = v?.summary ?? b.read?.summary ?? ''; const notes = v?.notes ?? b.read?.notes ?? [];
  const pending = s === 'ordering' ? '러프를 읽고 있어요. 주문서가 나오면 여기에 먼저 보여요.' : '';
  const read = summary || notes.length || pending ? <PdRead key="read" summary={summary} notes={notes} pending={pending} readyAt={s === 'ordered' ? v?.readyAt : 0}>{s === 'ordering' && b.auto ? <AutoDraw v={b.auto} /> : null}</PdRead> : null;
  const marks = !b.pic.canMark || !a.onBook ? null : fixing ? (
    <section key="marks" className="bae-sec" aria-label="고칠 곳">
      <h4 className="bae-sec-h">고칠 곳</h4>
      <MarkList {...list} whole={book.whole} empty="그림을 누르면 번호가 붙고, 끌면 동그라미가 그려져요. 거기에 무엇을 바꿀지 적어요." />
      {b.mend && a.onMend ? <FixPane v={b.mend} onGo={a.onMend} onInk={a.onInk} /> : null}
    </section>
  ) : s === 'mending' || (s !== 'ordering' && s !== 'drawing' && !book.marks.length) ? null : (
    <section key="marks" className="bae-sec" aria-label="다음에 고칠 것">
      <h4 className="bae-sec-h">다음에 고칠 것</h4>
      <MarkList {...list} empty="그림을 누르면 번호가 붙어요. 끝나면 그대로 고치기로 넘어가요." />
    </section>
  );

  if (s === 'reviewing' && b.review?.draft && a.review) return <div ref={root} className="bae-task"><ReviewTask v={b.review} a={a.review} openId={openId} onOpen={onOpen} onHot={onHot} /></div>;
  return (
    <div ref={root} className="bae-task">
      {s === 'done' ? (
        <section key="done" className="bae-sec is-done" aria-label={b.fixed?.title ?? '다 그렸어요'}>
          <h4 className="bae-sec-h">{b.fixed?.title ?? '다 그렸어요'}</h4>
          {b.fixed ? <FixedNote v={b.fixed} /> : null}
          {b.pic.clock ? <p className="bae-hint bae-num">{b.pic.clock}</p> : null}
          <SaveButtons saves={b.saves} onSave={a.onSave} onSaveAs={a.onSaveAs}>
            {b.pic.canMark && a.onFix ? <button type="button" className={`bae-btn${n ? ' bae-btn-primary' : ' bae-btn-tint'}`} onClick={a.onFix}><Wrench size={16} aria-hidden="true" />{n ? `찍어 둔 ${n}곳 고치기` : '여기서 바로 고치기'}</button> : null}
          </SaveButtons>
        </section>
      ) : null}
      {s !== 'done' && b.fixed ? (
        <section key="fixed" className="bae-sec" aria-label={b.fixed.title}>
          <h4 className="bae-sec-h">{b.fixed.title}</h4>
          <FixedNote v={b.fixed} />
        </section>
      ) : null}
      {b.gate && a.onGate ? (
        <section key="gate" className="bae-sec bae-gate" aria-label="고치기">
          <h4 className="bae-sec-h">고치기</h4>
          <p className="bae-sec-p">{b.gate.text}</p>
          <div className="bae-sec-acts"><button type="button" className={`bae-btn ${b.gate.again ? 'bae-btn-primary' : 'bae-btn-tint'}`} onClick={a.onGate}>{b.gate.act}</button></div>
        </section>
      ) : null}
      {b.failed ? (
        <section key="fail" className="bae-sec is-fail" role="alert">
          <h4 className="bae-sec-h">{b.failed.title}</h4>
          {b.failed.text ? <p className="bae-sec-p">{b.failed.text}</p> : null}
          {b.failed.act && a.onRetry ? <div className="bae-sec-acts"><button type="button" className="bae-btn bae-btn-s" onClick={a.onRetry}>{b.failed.act}</button>{b.failed.hint ? <span className="bae-hint">{b.failed.hint}</span> : null}</div> : null}
        </section>
      ) : null}
      {b.edit ? (
        <section key="edit" className="bae-sec" aria-label="이번에 고치는 것">
          <h4 className="bae-sec-h">이번에 고치는 것</h4>
          <MarkList marks={fixed ?? []} whole={b.edit.whole} empty="" readOnly onHot={onHot} />
          {b.edit.changed?.length ? <p className="bae-sec-p"><span className="bae-hint">바꾼 재료</span> {b.edit.changed.join(' · ')}</p> : null}
        </section>
      ) : null}
      {fixing ? [marks, read] : [read, asking ? <OrderAsk key="ask" v={v!} auto={s === 'ordered' ? b.auto : null} onBack={b.rewind ? a.onRewind : undefined} /> : null, marks]}
      {s === 'ordering' || s === 'drawing' || s === 'mending' ? <AfterPick key="after" scope={s === 'mending' ? b.edit?.scope ?? null : null} />
        : s === 'done' || fixing ? <AfterDone key={'after-' + b.id} jobId={b.id} running={fixing} /> : null}
      {v ? <OrderSheet key="sheet" v={v} revise={!asking} /> : null}
      {b.review && a.review ? <ReviewDoor key="review" v={b.review} onOpen={a.review.onOpen} /> : null}
    </div>
  );
}
