/** 고른 그림의 오른쪽 칸 (설계 5.7): 무엇에서 나왔고 무엇을 참고했나, 여기서 무엇이 나왔나, 그리고 거기서 시작하는 다음 일. 좁은 화면에서는 아래에 붙고, 이어진 그림들은 옆으로 넘기는 띠가 된다. */
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ArrowUpRight, CopyPlus, GitBranch, Highlighter, Link2, Maximize2, MonitorCheck, MoveHorizontal, Rotate3d, X } from 'lucide-react';
import type { BaeJob } from '@/shared/bae/jobs';
import { CompareView } from '../home/looks/CompareView';
import type { BaeRecordRowView } from '../home/benchTypes';
import { recSentence, type RecGraph } from './model';
import { recActions, recSide, type RecAct } from './side';
import '../home/looks/looks.css';

export interface RecordSideProps {
  graph: RecGraph;
  /** 고른 그림 (null = 아직 안 골랐다) */
  job: BaeJob | null;
  jobOf(id: string): BaeJob | undefined; rowOf(id: string): BaeRecordRowView | undefined;
  mine: boolean; busy: boolean;
  /** 이 PC 의 원본 (미리보기가 없는 그림에서만 묻는다) */
  local: string | null;
  onPick(id: string): void; onClear(): void; onZoom(src: string, title: string): void;
  onAct(act: Exclude<RecAct, 'compare'>, j: BaeJob): void;
  /** 이름과 문장 사이: 장소 이름 칸 */
  place?: ReactNode;
  /** 목록 밖의 기준을 보여 주는 줄 */
  far?: ReactNode;
}
const ICON: Record<RecAct, typeof X> = { fix: Highlighter, angle: Rotate3d, same: CopyPlus, compare: MoveHorizontal, kin: GitBranch, setBase: Link2, open: ArrowUpRight };
const MANY = 12;

/** 좁은 화면에서는 이 칸이 판의 아래쪽을 덮는다: 키보드로 간 그림이 그 뒤에 숨지 않게, 스크롤되는 칸에 덮은 높이를 알린다. */
function useCover(ref: RefObject<HTMLElement>): void {
  useLayoutEffect(() => {
    const el = ref.current!; const main = el.closest('main'); if (!main) return;
    const tell = () => { const h = getComputedStyle(el).bottom === '0px' ? el.offsetHeight : 0; main.style.setProperty('scroll-padding-bottom', h ? `${h + 24}px` : ''); };
    tell(); const eye = new ResizeObserver(tell); eye.observe(el); return () => { eye.disconnect(); main.style.setProperty('scroll-padding-bottom', ''); };
  }, [ref]);
}

export function RecordSide(p: RecordSideProps) {
  const { graph: g, job: j, jobOf, rowOf } = p; const [pair, setPair] = useState<string | null>(null); const [whole, setWhole] = useState<string | null>(null); const node = j && g.byId.get(j.id); const row = j && rowOf(j.id); const root = useRef<HTMLElement>(null); useCover(root);
  if (!j || !node || !row) return <aside ref={root} className="bae-rs is-empty" aria-label="고른 그림"><p className="bae-hint">그림을 누르면 무엇에서 나왔고 무엇을 참고했는지 여기에 나와요.</p><p className="bae-hint">두 번 누르면 자세히 볼 수 있어요.</p></aside>;
  const near = recSide(g, j.id); const src = j.images.result ?? p.local ?? row.thumb; const live = row.state === 'live' && p.mine; const alone = [...g.family.values()].filter((f) => f === g.family.get(j.id)).length < 2;
  const base = near.base ? jobOf(near.base) : undefined; const acts = recActions(j, { mine: p.mine, busy: p.busy, local: !!p.local }).filter((a) => a.id !== 'compare' || base); const comparing = pair === j.id && !!base && !!src;
  const mini = (id: string, role: string) => { const r = rowOf(id); const name = g.byId.get(id)!.name; return <button key={id} type="button" className="bae-rs-from" onClick={() => p.onPick(id)}>{r?.thumb ? <img src={r.thumb} alt="" draggable={false} /> : <span className="bae-rs-blank" />}<span><small>{role}</small><b>{name}</b></span></button>; };
  const thumbs = (title: string, ids: string[]) => {
    const key = `${j.id} ${title}`; const show = ids.length > MANY && whole !== key ? ids.slice(1 - MANY) : ids; const more = ids.length - show.length; if (!ids.length) return null;
    return (
      <section className="bae-rs-outs" aria-label={title}>
        <h4>{title} <span className="bae-num">{ids.length}</span></h4>
        <div>
          {more ? <button type="button" className="bae-num" aria-label={`${title} ${more}장 더 보기`} title={`${more}장 더 보기`} onClick={() => setWhole(key)}>+{more}</button> : null}
          {show.map((id) => { const r = rowOf(id); const name = g.byId.get(id)!.name; return <button key={id} type="button" aria-label={name} title={name} onClick={() => p.onPick(id)}>{r?.thumb ? <img src={r.thumb} alt="" draggable={false} /> : null}</button>; })}
        </div>
      </section>
    );
  };
  const froms = near.base || near.far || near.refs.length; const links = froms || near.kids.length || near.users.length;
  const size = j.result.w && j.result.h ? `${j.result.w}×${j.result.h}` : '';
  return (
    <aside ref={root} className={`bae-rs${p.place ? ' has-place' : ''}`} aria-label="고른 그림">
      <div className="bae-rs-pic">
        {src ? <img src={src} alt={node.name} draggable={false} /> : null}
        {comparing ? <CompareView was={{ file: { jobId: base.id, name: 'result' }, src: base.images.result ?? null, name: '기준' }} />
          : src ? <button type="button" className="bae-rs-zoom" aria-label="크게 보기" title="크게 보기" onClick={() => p.onZoom(src, node.name)}><Maximize2 size={14} aria-hidden="true" /></button> : null}
      </div>
      <div className="bae-rs-head">
        <h3>{node.name}</h3><button type="button" className="bae-ib bae-rs-x" aria-label="고른 그림 놓기" onClick={p.onClear}><X size={16} aria-hidden="true" /></button>
        <p className="bae-rs-says">{recSentence(j, (id) => g.byId.get(id)?.name ?? null)}</p>
        <p className="bae-hint bae-num bae-rs-facts"><span>{[row.maker, row.kindLabel, row.when, p.place ? '' : node.place].filter(Boolean).join(' · ')}</span><span>{[size, row.took, row.cost].filter(Boolean).join(' · ')}</span></p>
      </div>
      {p.place || links ? (
        <div className="bae-rs-strip">
          {p.place}
          {links ? (
            <div className="bae-rs-links">
              {froms ? <div className="bae-rs-froms">{near.base ? mini(near.base, '기준') : near.far ? p.far : null}{near.refs.map((id) => mini(id, '참고'))}</div> : null}
              {thumbs('여기서 나온 그림', near.kids)}
              {thumbs('이 그림을 참고한 그림', near.users)}
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="bae-rs-acts">
        {live ? <button type="button" className="bae-btn bae-btn-s bae-btn-tint" onClick={() => p.onAct('open', j)}><MonitorCheck size={14} aria-hidden="true" />작업대에서 보기</button> : acts.map((a) => {
          const Icon = ICON[a.id]; const off = a.off ?? (a.id === 'kin' && alone ? (near.far ? '이어진 그림이 목록 밖에 있어요' : '아직 이어진 그림이 없어요') : null);
          return (
            <button
              key={a.id} type="button" className={`bae-btn bae-btn-s${a.id === 'fix' ? ' bae-btn-tint' : ''}`} aria-disabled={!!off || undefined} aria-pressed={a.id === 'compare' ? comparing : undefined} title={off ?? undefined}
              onClick={() => { if (off) return; if (a.id === 'compare') setPair(comparing ? null : j.id); else p.onAct(a.id, j); }}
            ><Icon size={14} aria-hidden="true" />{a.label}</button>
          );
        })}
      </div>
    </aside>
  );
}
