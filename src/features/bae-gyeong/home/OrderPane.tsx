/**
 * 주문서 (2026-11-18 한솔 피드백: 주문서가 다 되면 창 없이 작업대에서, HTML '2 주문서 확인'처럼). 보여 주기만 한다: 글자와 동작은 baeViewModel 이 만든다.
 * 작업대에서는 셋으로 나뉜다: PdRead(PD가 이해한 내용) · OrderAsk(읽고 나서 할 일: 고쳐 달라고 하기, 크기 · 품질 · 모델, 그림 만들기) · OrderSheet(나머지, 접어 둔다).
 * 한 건 보기는 OrderPane 하나로 펼쳐 본다.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, ChevronDown, Info, Loader2, Sparkles, Wand2 } from 'lucide-react';
import { firstSentence } from './benchStage';
import type { BaeBenchView, BaeDrawOptsView, BaeOrderPaneView } from './benchTypes';
import '../windows/bae-windows.css';
import './order-pane.css';

const FRESH_MS = 2400;
/** 주문서가 막 다 됐으면 잠깐 참 (글이 올라오는 움직임). */
function useFresh(at: number): boolean {
  const [on, setOn] = useState(() => at > 0 && Date.now() - at < FRESH_MS);
  useEffect(() => {
    const left = at ? FRESH_MS - (Date.now() - at) : 0; setOn(left > 0); if (left <= 0) return undefined;
    const t = window.setTimeout(() => setOn(false), left);
    return () => window.clearTimeout(t);
  }, [at]);
  return on;
}

/** PD가 이해한 내용: 첫 문장과 '더 보기', PD 메모는 줄이지 않는다. pending = 아직 없을 때의 글, readyAt = 막 나온 때 (읽을 글로 눈길을 옮긴다). */
export function PdRead({ summary, notes, pending = '', readyAt = 0, children }: { summary: string; notes: string[]; pending?: string; readyAt?: number; children?: ReactNode }) {
  const [first, rest] = firstSentence(summary); const [open, setOpen] = useState(false);
  const fresh = useFresh(readyAt); const head = useRef<HTMLHeadingElement>(null); const id = useId();
  useEffect(() => {
    if (!readyAt || Date.now() - readyAt > FRESH_MS) return;
    // 고칠 곳을 적는 중이거나 창이 떠 있으면 손대지 않는다
    if (!document.activeElement?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) head.current?.focus({ preventScroll: true });
  }, [readyAt]);
  return (
    <section className={`bae-sec${fresh ? ' is-fresh' : ''}`} aria-labelledby={id}>
      <h4 className="bae-sec-h" id={id} ref={head} tabIndex={-1}>PD가 이해한 내용</h4>
      {first ? (
        <p className="bae-sec-p">{open ? summary : first}{rest ? <> <button type="button" className="bae-link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '접기' : '더 보기'}</button></> : null}</p>
      ) : pending ? <p className="bae-hint">{pending}</p> : null}
      <PdNotes notes={notes} />
      {children}
    </section>
  );
}

function PdNotes({ notes }: { notes: string[] }) {
  return notes.length ? <ul className="bae-op-notes" aria-label="PD 메모">{notes.map((n, i) => <li key={i}>{n}</li>)}</ul> : null;
}

/** 주문서가 오면 바로 그리기 (주문서를 쓰는 동안과 온 뒤에. 켜 두면 다음부터 '주문서 만들기' 한 번에 그림까지 간다) */
export function AutoDraw({ v }: { v: NonNullable<BaeBenchView['auto']> }) {
  return (
    <div className="bae-after-row">
      <button type="button" className="bw-switch" role="switch" aria-checked={v.on} onClick={() => v.onTurn(!v.on)}><span className="bw-switch-track" />주문서가 오면 바로 그리기</button>
      <span className="bae-hint bae-num">{v.cost}</span>
    </div>
  );
}

/** 크기 · 품질 · 그림 모델 고르기 */
export function DrawOpts({ v }: { v: BaeDrawOptsView }) {
  return (
    <>
      <div className="bae-op-opts">
        {v.tiers.length ? <Pick label="크기" num value={v.tier} onPick={v.onTier} list={v.tiers.map((t) => ({ id: t.id, label: `${t.label} · ${t.size[0]}×${t.size[1]}`, note: t.note }))} /> : null}
        <Pick label="품질" value={v.quality} onPick={v.onQuality} list={v.qualities} />
        <Pick label="그림 모델" value={v.model} onPick={v.onModel} list={v.models} />
      </div>
      {v.hint ? <p className="bae-hint">{v.hint}</p> : null}
    </>
  );
}

/** 읽고 나서 할 일: 어긋났다는 알림 · 한국어로 고쳐 달라고 하기 · 크기 · 품질 · 모델 · 그림 만들기. */
export function OrderAsk({ v, auto, onBack }: { v: BaeOrderPaneView; auto: BaeBenchView['auto']; /** 고치다가 그리기 전에 멈췄을 때 앞 그림으로 */ onBack?(): void }) {
  const { draw: d, revise: r } = v; const warn = v.state === 'error' || v.state === 'misfit' || v.state === 'stale';
  return (
    <section className="bae-sec" aria-label="주문서대로 그리기">
      {warn && v.statusText ? (
        <p className={`bae-op-status is-${v.state === 'error' ? 'error' : 'warn'}`} role={v.state === 'error' ? 'alert' : 'status'}>
          <AlertTriangle size={14} aria-hidden="true" /><span>{v.statusText}</span>
          {r?.onRemake && v.state !== 'error' ? <button type="button" className="bae-btn bae-btn-s" onClick={r.onRemake}>주문서 다시 만들기 ({r.remakeCost ?? r.cost})</button> : null}
        </p>
      ) : null}
      {r ? <ReviseLine r={r} /> : null}
      {d ? (
        <>
          <DrawOpts v={d} />
          <button type="button" className="bae-btn bae-btn-primary bae-op-go" disabled={!d.canDraw} onClick={d.onDraw}>{onBack ? '이대로 그리기' : d.go}<span className="bae-op-cost">{d.cost}</span></button>
          {onBack ? <button type="button" className="bae-btn bae-btn-block bae-btn-center" onClick={onBack}>다시 적기</button> : null}
          {auto ? <AutoDraw v={auto} /> : null}
        </>
      ) : null}
    </section>
  );
}
function Pick({ label, value, list, onPick, num }: { label: string; value: string; list: { id: string; label: string; note?: string }[]; onPick(id: string): void; num?: boolean }) {
  return (
    <label className="bae-op-opt">
      <span className="bae-label">{label}</span>
      <span className="bw-sel">
        <select className={`bw-select${num ? ' bae-num' : ''}`} value={value} onChange={(e) => onPick(e.target.value)}>
          {list.map((t) => <option key={t.id} value={t.id} title={t.note || undefined}>{t.label}</option>)}
        </select>
        <ChevronDown size={14} aria-hidden="true" />
      </span>
    </label>
  );
}

/** 한국어로 고쳐 달라고 하기 (PD 를 한 번 부른다. 고치는 중이면 초와 '그만두기'). */
function ReviseLine({ r }: { r: NonNullable<BaeOrderPaneView['revise']> }) {
  const id = useId();
  return (
    <div className="bae-op-revise">
      <label className="bae-op-h" htmlFor={id}>한국어로 고쳐 달라고 하기</label>
      {r.note ? (
        <p className={`bae-op-status is-${r.note.tone}`} role="status">
          {r.note.tone === 'warn' ? <AlertTriangle size={14} aria-hidden="true" /> : <Info size={14} aria-hidden="true" />}<span>{r.note.text}</span>
        </p>
      ) : null}
      {r.busySec != null ? (
        <p className="bae-op-busy" role="status">
          <Loader2 size={14} className="bae-spin" aria-hidden="true" /><span className="bae-num">PD가 고치는 중, {r.busySec}초째</span>
          <button type="button" className="bae-btn bae-btn-s bae-push" onClick={r.onStop}>그만두기</button>
        </p>
      ) : (
        <form className="bae-op-revise-row" onSubmit={(e) => { e.preventDefault(); if (!r.blocked) r.onRevise(); }}>
          <input id={id} className="bae-input" value={r.text} placeholder="예) 소파를 조금 더 크게, 커튼은 빼줘 · {꼭 지킬 말}" onChange={(e) => r.onText(e.target.value)} />
          <button type="submit" className="bae-btn bae-btn-s" disabled={!r.text.trim() || !!r.blocked}><Wand2 size={14} aria-hidden="true" />주문서 고치기</button>
        </form>
      )}
      {r.busySec == null ? <p className="bae-hint">{r.again ? `주문서만 먼저 고쳐요 (${r.cost}). 읽어 보고 새 그림을 그려요. 지금 그림은 기록에 남아요.` : `주문서만 고쳐요 (${r.cost})`}</p> : null}
    </div>
  );
}

/** 주문서 보기 (접어 둔다): 보내는 그림 순서 · 고른 예시 · 꼭 지킬 말과 뺀 고정 문장 · 고친 기록 · 영어 주문서. revise 면 여기서 주문서만 고칠 수도 있다. */
export function OrderSheet({ v, revise }: { v: BaeOrderPaneView; revise: boolean }) {
  return (
    <details className="bae-sec bae-op-sheet">
      <summary><ChevronDown size={14} aria-hidden="true" className="bae-op-chev" />주문서 보기</summary>
      <div className="bae-op">
        {v.state === 'ready' && v.statusText ? <p className="bae-hint">{v.statusText}</p> : null}
        <SendList list={v.sendList} />
        {v.style ? <p className="bae-hint">{v.style}</p> : null}
        <Directions d={v.director} />
        <Revisions list={v.revisions} />
        {revise && v.revise ? <ReviseLine r={v.revise} /> : null}
        {v.prompt ? (
          <section aria-label="영어 주문서"><p className="bae-op-h">영어 주문서</p><pre className="bae-op-prompt-text">{v.prompt}</pre>{v.promptCount ? <p className="bae-hint bae-num">{v.promptCount}</p> : null}</section>
        ) : null}
      </div>
    </details>
  );
}
function SendList({ list }: { list: BaeOrderPaneView['sendList'] }) {
  return list.length ? (
    <section className="bae-op-send" aria-label="보내는 그림 순서">
      <p className="bae-op-h">보내는 그림 순서<span className="bae-op-h-sub">이 순서대로 그림 모델에 들어가요</span></p>
      <ol className="bae-op-send-list">
        {list.map((it, i) => (
          <li key={i} className="bae-op-send-item">
            <span className="bae-op-send-pic"><img src={it.src} alt="" loading="lazy" decoding="async" /></span>
            <span className="bae-op-send-label" title={it.label}>{it.label}</span>
          </li>
        ))}
      </ol>
    </section>
  ) : null;
}
function Directions({ d }: { d: BaeOrderPaneView['director'] }) {
  if (!d?.ko.length) return null;
  const pair = d.en.length === d.ko.length;
  return (
    <section className="bae-op-dir" aria-label="꼭 지킬 말">
      <p className="bae-op-h">꼭 지킬 말<span className="bae-op-h-sub">매뉴얼과 고정 문장보다 먼저 따라요</span></p>
      <ol className="bae-op-dir-list">{d.ko.map((t, i) => <li key={i}><span>{t}</span>{pair ? <span className="bae-op-dir-en">{d.en[i]}</span> : null}</li>)}</ol>
      {d.replacedKo.length ? <p className="bae-hint">꼭 지킬 말 때문에 뺀 고정 문장: {d.replacedKo.join(' · ')}</p> : null}
    </section>
  );
}
function Revisions({ list }: { list: string[] }) {
  return list.length ? <section className="bae-op-revs" aria-label="고친 기록"><p className="bae-op-h">고친 기록</p><ol className="bae-op-rev-list">{list.map((t, i) => <li key={i}>{t}</li>)}</ol></section> : null;
}

/** 한 건 보기의 PD 글 (보기만): 다 펼쳐 놓는다. */
export function OrderPane({ v }: { v: BaeOrderPaneView }) {
  return (
    <div className="bae-op">
      <section className="bae-op-card" aria-label="PD가 이렇게 이해했어요">
        <p className="bae-op-card-h"><Sparkles size={14} aria-hidden="true" />PD가 이렇게 이해했어요</p>
        <p className="bae-op-card-text">{v.summary || 'PD 요약이 없어요.'}</p>
        {v.style ? <p className="bae-op-card-style">{v.style}</p> : null}
      </section>
      <PdNotes notes={v.notes} />
      <Directions d={v.director} />
      <Revisions list={v.revisions} />
      {v.prompt ? (
        <details className="bae-op-prompt">
          <summary><ChevronDown size={14} aria-hidden="true" className="bae-op-chev" />영어 주문서 보기</summary>
          <pre className="bae-op-prompt-text">{v.prompt}</pre>
          {v.promptCount ? <p className="bae-hint bae-num">{v.promptCount}</p> : null}
        </details>
      ) : null}
    </div>
  );
}
