/** 기록의 그림 한 장 (설계 5.7). 세 보기가 같은 카드를 쓴다: 놓이는 자리와 이름의 자리만 다르다. 누른 것은 판(RecordBoard)이 한곳에서 듣는다. */
import { memo, useState, type CSSProperties } from 'react';
import { Image as ImageIcon, Tag } from 'lucide-react';
import type { BaeRecordRowView } from '../home/benchTypes';
import type { RecBox, RecView } from './layout';
import type { RecCol, recRole } from './boardMath';
import { Seal } from './Seal';

export interface RecordCardProps {
  row: BaeRecordRowView; box: RecBox; view: RecView;
  /** 받침 위에 놓였다 */
  tray: boolean;
  /** 기준이 된 그림의 이름과 작은 그림, 참고한 그림들의 이름 (목록의 칸, 이름 아래의 작은 기준 그림) */
  base: string; baseThumb: string | null; refs: string;
  /** 기준이 받은 목록 밖에 있다 */
  far: boolean;
  /** 목록에서 이름 곁에 서는 칸들 (boardMath 의 recCols, 'base refs when'). 빠진 칸의 때와 만든 사람은 이름 아래 줄에, 도장은 그림 위에 보인다 */
  cols: string;
  src: string | null;
  /** 마우스나 펜을 올린 카드: 러프를 보인다 (그때 처음 받는다) */
  peek: boolean;
  on: boolean; role: ReturnType<typeof recRole>; dim: boolean;
  /** 이름 아래에 기준 그림을 작게 붙인다 (이어진 것끼리 모으지 않았을 때) */
  tail: boolean;
  /** Tab 으로 들어오는 자리 */
  stop: boolean;
  label: string;
  /** 여러 건 고르기 (null = 고를 수 없는 줄) */
  checked: boolean | null;
  /** null = 이름을 붙일 수 없는 줄 (남의 그림, 아직 만드는 중) */
  naming: boolean | null;
}
const ROLE = { base: '기준', ref: '참고', first: '처음' } as const;
const Fresh = () => <span className="bae-fresh" title="새로 온 도장이에요">새 도장</span>;

export const RecordCard = memo(function RecordCard({ row: r, box: b, view, tray, base, baseThumb, refs, far, cols, src, peek, on, role, dim, tail, stop, label, checked, naming }: RecordCardProps) {
  const name = r.name || r.title; const list = view === 'list'; const mini = !list && b.h - b.ih < 30; const pile = b.pile !== undefined; const has = (c: RecCol) => list && cols.split(' ').includes(c); const tag = role && role !== 'near' ? ROLE[role] : '';
  const sub = list ? [has('maker') ? '' : r.maker, r.kindLabel, has('when') ? '' : r.when, r.took, r.cost] : [far ? '기준이 목록 밖' : '', r.maker || r.kindLabel, r.when];
  const small = mini || (list && !has('stamp')); const stamp = r.stamp ? <span className={`bae-rc-stamp bae-stamp is-${r.stamp.tone}`}><Seal />{small ? <span className="bae-vh">{r.stamp.label}</span> : r.stamp.label}</span> : null;
  const cls = ['bae-rc', list ? 'is-list' : '', tray ? 'on-tray' : '', mini ? 'is-mini' : '', small ? 'has-dot' : '', on ? 'is-on' : role ? 'is-near' : '', dim ? 'is-dim' : '', pile ? 'is-pile' : '', (b.pile ?? 0) > 2 ? 'is-under' : ''].filter(Boolean).join(' ');
  return (
    <div className={cls} data-c={r.id} style={{ left: b.x, top: b.y, width: b.w, height: b.h, '--ih': `${b.ih}px`, zIndex: pile ? 3 - Math.min(2, b.pile!) : undefined } as CSSProperties} aria-hidden={pile || undefined}>
      <button type="button" className="bae-rc-btn" data-k={`card:${r.id}`} tabIndex={stop && !pile ? 0 : -1} aria-pressed={on} aria-label={label} title={r.name && r.title === r.kindLabel ? undefined : r.title}>
        <span className="bae-rc-pic">
          {src ? <img src={src} alt="" loading="lazy" decoding="async" draggable={false} /> : <ImageIcon size={20} aria-hidden="true" />}
          {peek && r.thumbAlt && r.thumbAlt !== src ? <img className="bae-rc-rough" src={r.thumbAlt} alt="" draggable={false} /> : null}
          {tag || r.stateLabel ? <span className="bae-rc-tags">{tag ? <span className={`is-${role}`}>{tag}</span> : null}{r.stateLabel ? <span className={`is-${r.state}`}>{r.stateLabel}</span> : null}</span> : null}
          {has('stamp') ? null : stamp}
        </span>
        <span className="bae-rc-cap" hidden={!!naming}>
          <span className="bae-rc-name"><span>{name}</span>{r.fresh ? <Fresh /> : null}</span>
          {mini ? null : (
            <span className="bae-rc-sub">
              {tail && baseThumb ? <img src={baseThumb} alt="" loading="lazy" draggable={false} /> : null}
              <span>{(r.state === 'failed' && r.sub ? [r.sub] : sub).filter(Boolean).join(' · ')}</span>
            </span>
          )}
        </span>
        {has('base') ? <span className="bae-rc-col">{baseThumb ? <img src={baseThumb} alt="" loading="lazy" draggable={false} /> : null}<span>{base}</span></span> : null}
        {has('refs') ? <span className="bae-rc-col"><span>{refs}</span></span> : null}
        {has('maker') ? <span className="bae-rc-col"><span>{r.maker}</span></span> : null}
        {has('when') ? <span className="bae-rc-col bae-num"><span>{r.when}</span></span> : null}
        {has('stamp') ? <span className="bae-rc-col">{stamp}</span> : null}
      </button>
      {checked === null ? null : <input type="checkbox" className="bae-pick bae-rc-check" data-check tabIndex={stop ? 0 : -1} checked={checked} readOnly aria-label={`${name} 고르기 (확인함)`} />}
      {naming === null || pile ? null : naming ? <NameInput was={r.name} /> : (
        <button type="button" className="bae-rc-tag" data-name tabIndex={stop ? 0 : -1} aria-label={`${name} ${r.name ? '이름 고치기' : '이름 붙이기'}`} title={r.name ? '이름 고치기' : '이름 붙이기'}><Tag size={14} aria-hidden="true" /></button>
      )}
    </div>
  );
});
/** 이름을 적는 동안의 글은 여기서만 든다. 남기고 그만두는 것은 판이 듣는다. */
function NameInput({ was }: { was: string }) {
  const [v, setV] = useState(was);
  return <input className="bae-minput bae-rc-input" type="text" autoFocus maxLength={80} value={v} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setV(e.target.value)} placeholder="이 그림의 이름" aria-label="그림 이름" />;
}
