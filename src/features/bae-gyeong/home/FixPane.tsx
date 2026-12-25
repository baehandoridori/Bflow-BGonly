/** 고쳐 그리기 (설계 5.3): 어디까지 다시 그릴지, 단추 하나와 드는 돈. 보이는 말은 단추가 하는 일과 같은 계획(fixPlan)에서 온다. */
import { useEffect, useRef } from 'react';
import { AlertTriangle, ChevronDown, Info, PenLine } from 'lucide-react';
import { DrawOpts } from './OrderPane';
import type { BaeFixView } from './benchTypes';
import './order-pane.css';

const SCOPES = [['marks', '표시한 곳만', '표시 밖은 그대로 남아요'], ['all', '그림 전체', '나무와 건물까지 다 새로 그려요']] as const;

export function FixPane({ v, onGo, onInk }: { v: BaeFixView; onGo(): void; onInk?(): void }) {
  const { opts: o } = v; const root = useRef<HTMLDivElement>(null); const reading = !!v.brief; const read = useRef(reading);
  // 누른 단추가 사라지고 보낼 말이 뜬다(또는 접힌다): 키보드로 누른 사람의 자리를 이 칸으로 이어 준다
  useEffect(() => { if (read.current !== reading && document.activeElement === document.body) root.current?.focus({ preventScroll: true }); read.current = reading; }, [reading]);
  const said = [o.tiers.find((t) => t.id === o.tier)?.size.join('×'), o.qualities.find((q) => q.id === o.quality)?.label, o.models.find((m) => m.id === o.model)?.label]
    .map((t) => t?.replace(/\s*\(.*\)$/, '')).filter(Boolean).join(' · ');
  const go = (label: string) => <button type="button" className="bae-btn bae-btn-primary bae-op-go" disabled={!v.go.ok} onClick={onGo}>{label}<span className="bae-op-cost">{v.cost}</span></button>;
  if (v.brief) return (
    <div ref={root} className="bae-fx" role="group" aria-label="이렇게 부탁해요" tabIndex={-1}>
      <p className="bae-label">이렇게 부탁해요</p>
      <ul className="bae-fx-brief">{v.brief.map((t) => <li key={t}>{t}</li>)}</ul>
      {v.note ? <Line {...v.note} /> : null}
      {go('이대로 그리기')}
      <button type="button" className="bae-btn bae-btn-block bae-btn-center" onClick={v.onRewrite}>다시 적기</button>
    </div>
  );
  return (
    <div ref={root} className="bae-fx" tabIndex={-1}>
      {onInk ? <button type="button" className="bae-btn bae-btn-s bae-fx-ink" title="고칠 모양을 그림 위에 대충 그려서 보여 줘요" onClick={onInk}><PenLine size={14} aria-hidden="true" />{v.inked ? '이어 그리기' : '그려서 알려 주기'}</button> : null}
      <div className="bae-seg bae-seg-fill" role="group" aria-label="어디까지 다시 그릴까요">
        {SCOPES.map(([id, label]) => <button key={id} type="button" className="bae-btn bae-btn-s" aria-pressed={v.scope === id} onClick={() => v.onScope(id)}>{label}</button>)}
      </div>
      <p className="bae-hint" role="status">{v.why ?? SCOPES.find(([id]) => id === v.scope)![2]}</p>
      {v.warn ? <Line tone="warn" text={v.warn} /> : null}
      {v.note ? <Line {...v.note} /> : null}
      {v.carried.length ? (
        <div className="bae-op-status is-info bae-fx-carry">
          <Info size={14} aria-hidden="true" />
          <div><p>러프를 바꾸면 앞서 고친 것은 이어지지 않아요.</p><ul>{v.carried.map((t) => <li key={t}>{t}</li>)}</ul></div>
          <button type="button" className="bae-btn bae-btn-s" onClick={v.onCarryIn}>설명에 넣기</button>
        </div>
      ) : null}
      {go(v.go.label)}
      {v.go.hint ? <p className="bae-hint">{v.go.hint}</p> : null}
      <button type="button" className="bw-switch" role="switch" aria-checked={v.first} onClick={() => v.onFirst(!v.first)}><span className="bw-switch-track" />그리기 전에 주문서 보기</button>
      <details className="bae-op-fold">
        <summary><ChevronDown size={14} aria-hidden="true" className="bae-op-chev" /><span className="bae-num">{said}</span></summary>
        <DrawOpts v={o} />
      </details>
    </div>
  );
}
function Line({ tone, text }: { tone: 'info' | 'warn'; text: string }) {
  return <p className={`bae-op-status is-${tone}`} role="status">{tone === 'warn' ? <AlertTriangle size={14} aria-hidden="true" /> : <Info size={14} aria-hidden="true" />}<span>{text}</span></p>;
}
