/** 기록을 보는 모양 고르기 (설계 5.7): 보기 셋 · 그림 크기 · 모으기 · 정렬 · 포개기. */
import { ChevronsDownUp, ChevronsUpDown, GitBranch, Image as ImageIcon, LayoutGrid, List } from 'lucide-react';
import { REC, type RecView } from './layout';
import type { RecBy, RecSort } from './model';

export const REC_VIEWS: readonly { id: RecView; name: string; icon: typeof List }[] = [{ id: 'frames', name: '액자', icon: LayoutGrid }, { id: 'tree', name: '이어진 그림', icon: GitBranch }, { id: 'list', name: '목록', icon: List }];
export const REC_BYS: readonly { id: RecBy; name: string }[] = [{ id: 'kin', name: '이어진 것끼리' }, { id: 'place', name: '장소' }, { id: 'sky', name: '시간대' }, { id: 'when', name: '만든 때' }, { id: 'none', name: '안 모으기' }];
export const REC_SORTS: readonly { id: RecSort; name: string }[] = [{ id: 'new', name: '최근 먼저' }, { id: 'old', name: '오래된 것 먼저' }, { id: 'name', name: '이름순' }, { id: 'kin', name: '많이 이어진 것 먼저' }];

export function RecordViews({ view, onView, size, onSize, label }: { view: RecView; onView(v: RecView): void; size: number; onSize(n: number): void; label: string }) {
  return (
    <>
      <div className="bae-seg" role="group" aria-label={`${label}을 보는 방식`}>
        {REC_VIEWS.map((v) => <button key={v.id} type="button" className="bae-btn bae-btn-s" aria-pressed={view === v.id} onClick={() => onView(v.id)}><v.icon size={14} aria-hidden="true" />{v.name}</button>)}
      </div>
      <label className="bae-pick-size bae-rec-size" title="그림 크기">
        <ImageIcon size={12} aria-hidden="true" /><span className="bae-vh">그림 크기</span>
        <input className="bae-range" type="range" min={REC.MIN} max={REC.MAX} step={2} value={size} onChange={(e) => onSize(Number(e.target.value))} />
        <ImageIcon size={18} aria-hidden="true" />
      </label>
    </>
  );
}

const Line = ({ dots }: { dots?: boolean }) => <svg className="bae-rec-lines" width={26} height={6} aria-hidden="true"><path className={dots ? 'is-ref' : 'is-lit'} d="M3 3H23" /></svg>;
/** by = null 이면 모으기를 고르지 않는 보기 (이어진 그림은 늘 장소와 갈래로 놓는다) */
export function RecordTools({ by, onBy, sort, onSort, folded, onFoldAll, lines, note }: { by: RecBy | null; onBy(v: RecBy): void; sort: RecSort; onSort(v: RecSort): void; /** null = 포갤 묶음이 없다 */ folded: boolean | null; onFoldAll(): void; lines: boolean; note: string }) {
  return (
    <div className="bae-rec-bar">
      {by ? (
        <div className="bae-rec-by">
          <span className="bae-label" aria-hidden="true">모으기</span>
          <div className="bae-seg" role="group" aria-label="모으기">{REC_BYS.map((b) => <button key={b.id} type="button" className="bae-btn bae-btn-s" aria-pressed={by === b.id} onClick={() => onBy(b.id)}>{b.name}</button>)}</div>
        </div>
      ) : null}
      <label className="bae-filter"><span className="bae-label">정렬</span><select className="bae-select" value={sort} onChange={(e) => onSort(e.target.value as RecSort)}>{REC_SORTS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      {folded === null ? null : <button type="button" className="bae-btn bae-btn-ghost bae-btn-s" onClick={onFoldAll}>{folded ? <ChevronsUpDown size={14} aria-hidden="true" /> : <ChevronsDownUp size={14} aria-hidden="true" />}{folded ? '모두 펼치기' : '모두 포개기'}</button>}
      <span className="bae-rec-end">{lines ? <span className="bae-rec-key"><span><Line />기준</span><span><Line dots />참고 (고른 그림만)</span></span> : null}<span className="bae-hint bae-num" role="status">{note}</span></span>
    </div>
  );
}
