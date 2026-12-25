/** 고쳐 그리기 (설계 5.3): 찍고 적은 것을 단추 한 번으로. 누르면 PD 가 주문서를 고치고 이어서 그린다. */
import { AlertTriangle, ChevronDown, Info } from 'lucide-react';
import { fixCount } from '@/shared/bae/edit/marks';
import { DrawOpts } from './OrderPane';
import type { BaeBookView, BaeMendView } from './benchTypes';
import './order-pane.css';

export function MendGo({ v, book, onGo }: { v: BaeMendView; book: BaeBookView; onGo(): void }) {
  const n = fixCount(book.marks); const { opts: o } = v;
  const said = [o.tiers.find((t) => t.id === o.tier)?.size.join('×'), o.qualities.find((q) => q.id === o.quality)?.label, o.models.find((m) => m.id === o.model)?.label]
    .map((t) => t?.replace(/\s*\(.*\)$/, '')).filter(Boolean).join(' · ');
  return (
    <>
      {v.note ? (
        <p className={`bae-op-status is-${v.note.tone}`} role="status">{v.note.tone === 'warn' ? <AlertTriangle size={14} aria-hidden="true" /> : <Info size={14} aria-hidden="true" />}<span>{v.note.text}</span></p>
      ) : null}
      <button type="button" className="bae-btn bae-btn-primary bae-op-go" disabled={v.blocked || (!n && !book.whole.trim())} onClick={onGo}>{n ? `${n}곳 고쳐 그리기` : '전체 다시 그리기'}<span className="bae-op-cost">{v.cost}</span></button>
      <p className="bae-hint">그림 전체를 새로 그려서, 말하지 않은 곳도 조금 달라질 수 있어요. 지금 그림은 기록에 남아요.</p>
      <details className="bae-op-fold">
        <summary><ChevronDown size={14} aria-hidden="true" className="bae-op-chev" /><span className="bae-num">{said}</span></summary>
        <DrawOpts v={o} />
      </details>
    </>
  );
}
