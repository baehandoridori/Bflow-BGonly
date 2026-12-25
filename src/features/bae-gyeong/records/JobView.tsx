// 한 건 보기 (시안 Zoom 바탕): 결과 그림을 크게, 그 아래 재료와 PD 글을 모두, 오른쪽에 숫자 · 만든 때 · 검수 · 내보내기.
// 기록에서 한 건을 누르거나 작업대의 '크게 보기'로 연다. 보여 주기만 하고 바뀐 것은 콜백으로 알린다.
// 결과 그림을 누르거나 '크게 보기'를 누르면 그림 크게 보기(확대 · 옮기기 · 길잡이 · 원본 크기)가 창 전체로 뜬다.
// 코멘트는 오른쪽 가장자리의 접는 칸 — 기본은 접힘, 손잡이에 코멘트 수가 보이고, 알림으로 들어오면 저절로 펼친다.
import { useState } from 'react';
import { AlertTriangle, ArrowLeft, CopyPlus, FolderOpen, Layers, Loader2, Maximize2, Rotate3d } from 'lucide-react';
import { isBaeCommentJobId } from '@/shared/bae/comments';
import type { BaeJobViewProps } from '../home/benchTypes';
import { FactsDl, InlineFacts, MaterialsBlock, OrderBlock, ResultFrame, ResultTools } from '../home/BenchParts';
import { FixedNote } from '../home/FixedNote';
import { MarkList } from '../home/MarkList';
import { OrderPane } from '../home/OrderPane';
import { ReviewNote } from '../home/ReviewTask';
import { SaveButtons } from '../home/SaveButtons';
import { MarkLayer } from '../make/MarkLayer';
import { StampPanel } from './StampPanel';
import { BaeJobCommentsDock } from '../comments/BaeJobCommentsDock';
import { ImageViewer } from '../view/ImageViewer';
import '../home/bench.css';
import '../windows/bae-stage3.css';

export function JobView(p: BaeJobViewProps) {
  const pd = p.pd;
  const dirPair = !!pd?.director && pd.director.en.length === pd.director.ko.length;
  // 코멘트 칸이 붙을 자리 — 칸은 이 화면의 자식이라 ref 객체 대신 요소를 state 로 넘긴다(처음 그릴 때도 잴 수 있게).
  const [viewEl, setViewEl] = useState<HTMLElement | null>(null);
  const [zoom, setZoom] = useState(false);
  // 내 검수에 찍은 표시: 그림 위에 보기만 (끌 수 있다)
  const marks = p.review?.v.saved?.marks ?? []; const [shown, setShown] = useState(true); const [hot, setHot] = useState<string | null>(null);
  return (
    <section ref={setViewEl} className="bae-view bae-jv" aria-labelledby="bae-jv-h">
      <div className="bae-view-head">
        <button type="button" className="bae-btn bae-btn-s" onClick={p.onBack}><ArrowLeft size={14} aria-hidden="true" />{p.backLabel}</button>
        <h2 className="bae-view-title" id="bae-jv-h">{p.title}</h2>
        <p className="bae-job"><span>{p.kindLabel}</span><time>{p.when}</time></p>
      </div>
      <div className="bae-view-main">
        <div className="bae-view-left">
          {p.failed && !p.result ? (
            <div className="bae-stage bae-well bae-msg bae-jv-fail" role="alert">
              <AlertTriangle size={20} aria-hidden="true" />
              <p className="bae-msg-title">{p.failed.title}</p>
              <p className="bae-msg-text">{p.failed.text}</p>
            </div>
          ) : (
            <div className="bae-stage">
              {p.result ? (
                <ResultFrame aspect={p.result.aspect} boxAspect={16 / 9}>
                  <img className="bae-shot" src={p.result.src} alt={p.result.alt} />
                  {marks.length && shown ? <div className="bae-jv-marks" aria-hidden="true"><MarkLayer aspect={p.result.aspect} marks={marks} onChange={() => undefined} drag="loop" readOnly openId={null} onOpen={() => undefined} hotId={hot} dock={null} /></div> : null}
                  <button type="button" className="bae-hit" aria-label="결과 그림 크게 보기" title="눌러서 크게 보기" onClick={() => setZoom(true)}>
                    <span className="bae-hit-chip"><Maximize2 size={14} aria-hidden="true" /></span>
                  </button>
                </ResultFrame>
              ) : (
                <div className="bae-well bae-stage-empty">
                  {p.live ? <p className="bae-writing" role="status"><Loader2 size={16} className="bae-spin" aria-hidden="true" /><span>{p.live.main}</span></p> : null}
                  <p className="bae-empty-text">{p.live ? p.live.sub : '주문서대로 그린 그림이 여기에 와요.'}</p>
                </div>
              )}
            </div>
          )}

          {p.result && p.half ? (
            <section className="bae-jv-sec" aria-label={p.half.title}>
              <h3 className="bae-side-title">{p.half.title}</h3>
              <FixedNote v={p.half} />
              <p className="bae-hint">이어 붙인 뒤에 저장하거나 이어서 만들 수 있어요.</p>
            </section>
          ) : null}
          {p.result ? (
            <div className="bae-jv-tools">
              <div className="bae-tool-group" role="group" aria-labelledby="bae-jv-see">
                <p className="bae-tool-name" id="bae-jv-see">보기</p>
                <div className="bae-tool-row">
                  <button type="button" className="bae-btn bae-btn-s" title="확대하고 옮겨 가며 자세히 봐요" onClick={() => setZoom(true)}><Maximize2 size={14} aria-hidden="true" />크게 보기</button>
                </div>
              </div>
              {p.result.tools ? (
                <div className="bae-tool-group" role="group" aria-labelledby="bae-jv-trim">
                  <p className="bae-tool-name" id="bae-jv-trim">다듬기</p>
                  <div className="bae-tool-row">
                    <ResultTools tools={p.result.tools} onNoise={p.onNoise} onLock={p.onLock} onUpscale={p.onUpscale} />
                  </div>
                </div>
              ) : null}
              {p.onLayers || p.onAngle || p.onUseBase ? (
                <div className="bae-tool-group" role="group" aria-labelledby="bae-jv-next">
                  <p className="bae-tool-name" id="bae-jv-next">이어서 만들기</p>
                  <div className="bae-tool-row">
                    {p.onLayers ? <button type="button" className="bae-btn bae-btn-s bae-tool bae-tool-layers" title="물건을 찾아 레이어 세 층으로 나누고 PSD로 저장해요" onClick={p.onLayers}><Layers size={14} aria-hidden="true" />레이어로 나누기</button> : null}
                    {p.onAngle ? <button type="button" className="bae-btn bae-btn-s bae-tool bae-tool-angle" title="같은 곳을 다른 카메라에서 다시 그려요" onClick={p.onAngle}><Rotate3d size={14} aria-hidden="true" />다른 각도로</button> : null}
                    {p.onUseBase ? <button type="button" className="bae-btn bae-btn-s bae-tool bae-tool-same" onClick={p.onUseBase}><CopyPlus size={14} aria-hidden="true" />기준 배경으로 새 컷</button> : null}
                  </div>
                </div>
              ) : null}
              {p.result.tools?.note ? <p className="bae-res-note" role="note">{p.result.tools.note}</p> : null}
            </div>
          ) : null}

          <div className="bae-jv-cols">
            <section className="bae-jv-sec" aria-labelledby="bae-jv-mat-h">
              <h3 className="bae-side-title" id="bae-jv-mat-h">재료</h3>
              <MaterialsBlock mat={p.mat} full />
            </section>
            <div className="bae-jv-sec bae-jv-words">
              {p.fix ? (
                <section className="bae-jv-sec" aria-labelledby="bae-jv-fix-h">
                  <div className="bae-jv-sec-head">
                    <h3 className="bae-side-title" id="bae-jv-fix-h">고친 곳</h3>
                    <span className="bae-hint">{p.fix.title}</span>
                  </div>
                  <MarkList marks={p.fix.marks} whole={p.fix.whole} empty="" readOnly />
                  {p.fix.changed.length ? <p className="bae-sec-p"><b>바꾼 재료</b> {p.fix.changed.join(' · ')}</p> : null}
                  {p.fix.heard ? <p className="bae-hint"><b>PD가 알아들은 말</b> {p.fix.heard}</p> : null}
                  {p.orderPane ? null : <Prompt name="그림 모델에게 보낸 영어 글 보기" text={pd?.prompt} />}
                </section>
              ) : null}
              {p.fix && !p.orderPane ? null : (
                <section className="bae-jv-sec" aria-labelledby="bae-jv-pd-h">
                  <div className="bae-jv-sec-head">
                    <h3 className="bae-side-title" id="bae-jv-pd-h">PD 글</h3>
                    {pd ? <InlineFacts facts={pd.head} /> : null}
                  </div>
                  {p.orderPane ? <OrderPane v={p.orderPane} /> : pd ? (
                    <>
                      <OrderBlock order={pd} />
                      {pd.director && pd.director.ko.length ? (
                        <div className="bae-jv-dir">
                          <p className="bae-jv-dir-h">꼭 지킬 말 · 매뉴얼과 고정 문장보다 먼저 따랐어요</p>
                          <ol className="bae-jv-dir-list">
                            {pd.director.ko.map((t, i) => <li key={i}><span>{t}</span>{dirPair ? <span className="bae-jv-dir-en">{pd.director!.en[i]}</span> : null}</li>)}
                          </ol>
                        </div>
                      ) : null}
                      {pd.revisions.length ? (
                        <div className="bae-jv-block">
                          <p className="bae-label">고친 기록</p>
                          <ol className="bae-jv-revs">{pd.revisions.map((t, i) => <li key={i}>{t}</li>)}</ol>
                        </div>
                      ) : null}
                      <Prompt name="영어 주문서 보기" text={pd.prompt} />
                    </>
                  ) : <p className="bae-empty-text">재료를 넣으면 PD가 한국어 요약과 주문서를 여기에 써요.</p>}
                </section>
              )}
            </div>
          </div>
        </div>

        <div className="bae-view-side">
          <FactsDl facts={p.facts} />
          {p.stamp ? <StampPanel v={p.stamp} /> : null}
          {p.review ? <ReviewNote v={p.review.v} onEdit={p.review.onEdit} shown={shown} onShow={setShown} onHot={setHot} /> : null}
          {(p.onSave || p.onShowPsd) && p.result ? (
            <div className="bae-tool-group bae-end" role="group" aria-labelledby="bae-jv-out">
              <p className="bae-tool-name" id="bae-jv-out">내보내기</p>
              <SaveButtons small saves={p.saves} onSave={p.onSave} onSaveAs={p.onSaveAs}>
                {p.onShowPsd ? <button type="button" className="bae-btn bae-btn-s bae-tool bae-tool-layers" onClick={p.onShowPsd}><FolderOpen size={14} aria-hidden="true" />PSD가 있는 폴더 열기</button> : null}
              </SaveButtons>
            </div>
          ) : null}
        </div>
      </div>

      {p.comments && isBaeCommentJobId(p.comments.jobId) ? (
        <BaeJobCommentsDock key={p.comments.jobId} anchor={viewEl} jobId={p.comments.jobId} jobName={p.comments.jobName} focusCommentId={p.comments.focusCommentId ?? null} />
      ) : null}
      {zoom && p.result ? (
        <ImageViewer key={p.result.src} src={p.result.src} alt={p.result.alt} title={p.title} onClose={() => setZoom(false)} />
      ) : null}
    </section>
  );
}

/** 그림 모델에게 보낸 영어 글 (접어 둔다) */
function Prompt({ name, text }: { name: string; text?: string }) {
  return text ? (
    <details className="bae-jv-prompt">
      <summary>{name}</summary>
      <pre className="bae-jv-prompt-text">{text}</pre>
    </details>
  ) : null;
}
