/**
 * 기록 목록의 틀 (설계 5.7): 머리(제목 · 보기 · 크기 · 찾기 · 전체 기록 · 내보내기), 모으기 줄, 판, 더 보기. 작업대 아래 · 기록 탭 · 팀 기록이 같이 쓴다.
 * 보는 모양은 이 PC 에 기억하고(benchPrefs), 포갠 묶음은 앱을 켜 둔 동안 기억한다. 찾기는 내 기록이면 여기서, 팀 기록이면 서버가 한다.
 */
import { useCallback, useId, useMemo } from 'react';
import { AlertTriangle, Loader2, Search } from 'lucide-react';
import type { BaeRecordListProps } from '../home/benchTypes';
import { pickMatch } from '../pick/pickModel';
import { foldAny, foldFlip, foldOpen, type RecFold } from './boardMath';
import { FeedbackExportButton } from './FeedbackExport';
import { recGroups } from './model';
import { RecordBoard } from './RecordBoard';
import { RecordTools, RecordViews } from './RecordTools';
import { useRecLook } from './useRecLook';
import '../home/bench.css';
import '../pick/pick.css';
import './review.css';
import './records.css';

const every = () => true;

export function RecordList(p: BaeRecordListProps) {
  const headId = `${useId()}-h`; const title = p.title ?? '내 기록'; const team = !!p.maker; const { rows, graph } = p; const total = graph.nodes.length;
  const look = useRecLook(); const { recView: view, recSort: sort, put } = look; const q = team ? '' : p.query.trim();

  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]); const rowOf = useCallback((id: string) => byId.get(id), [byId]);
  const words = useMemo(() => new Map(rows.map((r) => [r.id, { id: r.id, name: r.name, place: graph.byId.get(r.id)?.place ?? null, kind: r.kindLabel, by: r.maker ?? '', said: `${r.title} ${r.sub} ${r.said ?? ''}`, at: 0, thumb: '' }])), [rows, graph]);
  const find = useCallback((id: string) => { const w = words.get(id); return !!w && pickMatch(w, q); }, [words, q]); const hit = q ? find : every;   // 찾지 않는 동안에는 줄이 바뀌어도 자리를 다시 셈하지 않는다
  // 한두 장이면 모을 것도 정렬할 것도 없다: 이어졌을 때만 받침을 깐다
  const few = total < 3; const want = view === 'tree' ? 'kin' : look.recBy[view]; const by = few && !graph.nodes.some((n) => n.base) ? 'none' : want;
  const groups = useMemo(() => recGroups(graph, { by, sort, hit }), [graph, by, sort, hit]); const shown = useMemo(() => graph.nodes.filter((n) => hit(n.id)).length, [graph, hit]);

  const mode = `${team ? 'team' : 'mine'}:${view === 'tree' ? 'tree' : by}`; const fold = look.folds[mode]; const refold = (f: RecFold) => look.refold(mode, f);
  const open = useCallback((id: string) => !!q || foldOpen(fold, id), [q, fold]);

  let body;
  if (p.loading) body = <div className="bae-rec-wait" aria-hidden="true" style={{ '--bae-rec': `${look.recSize}px` } as React.CSSProperties}>{Array.from({ length: 8 }, (_, i) => <span key={i} className="bae-sk bae-sk-stage" />)}</div>;
  else if (p.error) body = (
    <div className="bae-log-msg bae-log-err" role="alert">
      <AlertTriangle size={20} aria-hidden="true" />
      <p className="bae-msg-title">기록을 불러오지 못했어요</p>
      <p className="bae-msg-text">{p.error}</p>
      {p.onRetry ? <button type="button" className="bae-btn bae-btn-s" onClick={p.onRetry}>다시 시도</button> : null}
    </div>
  );
  else if (!total) body = <div className="bae-log-msg"><p className="bae-msg-title">{p.emptyTitle ?? '아직 만든 그림이 없어요'}</p><p className="bae-msg-text">{p.emptyText ?? '위의 새 배경 만들기로 시작하면 여기에 쌓여요.'}</p></div>;
  else {
    const main = shown ? (
      <>{view === 'list' ? <div className={`bae-rec-cols${team ? ' has-maker' : ''}`} aria-hidden="true"><span>그림</span><span>기준</span><span className="is-refs">참고</span>{team ? <span className="is-maker">만든 사람</span> : null}<span className="is-when">만든 때</span><span>도장</span></div> : null}
      <RecordBoard
        graph={graph} groups={groups} view={view} by={by} sort={sort} size={look.recSize} query={q} hit={hit} open={open} fold={q ? '' : JSON.stringify(fold ?? '')} onFold={(id) => refold(foldFlip(fold, id))}
        picked={p.picked ?? null} quiet={p.quiet} label={title} pickLabel={p.pickLabel} rowOf={rowOf} onPick={p.onPick} onOpen={p.onOpen} onClear={p.onClear} onRename={p.onRename} onRough={p.onRough} select={p.select}
        seek={look.seek} onSought={() => useRecLook.setState({ seek: null })}
      /></>
    ) : <div className="bae-log-msg"><p className="bae-msg-text">찾는 기록이 없어요. 다른 말로 찾아 보세요.</p><button type="button" className="bae-btn bae-btn-s" onClick={() => p.onQuery('')}>찾기 지우기</button></div>;
    const more = p.more ? (
      <div className="bae-rec-more">
        <button type="button" className="bae-btn bae-btn-s" disabled={p.more.loading} onClick={p.more.onMore}>{p.more.loading ? <Loader2 size={14} className="bae-spin" aria-hidden="true" /> : null}{p.more.label ?? '더 보기'}</button>
      </div>
    ) : null;
    body = p.side ? <div className="bae-rec-split"><div className="bae-rec-main">{main}{more}</div>{p.side}</div> : <>{main}{more}</>;
  }

  return (
    <section className="bae-log" aria-labelledby={headId}>
      <div className="bae-log-head">
        <h2 className={p.scope ? 'bae-vh' : 'bae-h2'} id={headId}>{title}</h2>
        {p.scope}
        <div className="bae-log-tools">
          <RecordViews view={view} onView={(v) => put('recView', v)} size={look.recSize} onSize={(v) => put('recSize', v)} label={title} />
          <span className="bae-search"><Search size={16} aria-hidden="true" /><input className="bae-search-input" type="search" autoComplete="off" aria-label={`${title}에서 찾기`} placeholder={p.searchLabel ?? '이름, 장소, 적은 말로 찾기'} value={p.query} onChange={(e) => p.onQuery(e.target.value)} /></span>
          {p.onAll ? <button type="button" className="bae-btn bae-btn-ghost bae-btn-s" onClick={p.onAll}>전체 기록</button> : null}
          {/* 피드백 내보내기는 '기록' 탭의 내 기록에만: 작업대 아래 목록은 '전체 기록'(onAll)이 있고, 팀 기록은 만든 사람 칸(maker)이 있다 */}
          {!team && !p.onAll ? <FeedbackExportButton /> : null}
        </div>
      </div>
      {p.toolbar}
      {few || p.loading || p.error ? null : (
        <RecordTools
          by={view === 'tree' ? null : want} onBy={(v) => { if (view !== 'tree') put('recBy', { ...look.recBy, [view]: v }); }} sort={sort} onSort={(v) => put('recSort', v)}
          folded={q || by === 'none' ? null : foldAny(fold)} onFoldAll={() => refold({ all: !foldAny(fold), but: [] })} lines={view !== 'list'} note={`${p.recent ? '최근 ' : ''}${total}장${q ? ` 가운데 ${shown}장` : ''}`}
        />
      )}
      {body}
    </section>
  );
}
