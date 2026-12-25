/**
 * 그림 고르는 창 (설계 5.5). 그림을 넣는 모든 자리가 이 창 하나를 쓴다. 상태는 usePick, 묶기와 찾기는 pickModel, 줄을 만드는 곳은 PickLayer.
 * 재료 창 위에 겹쳐 뜬다: Esc 와 바깥 누르기는 이 창만 닫고, 끌어다 놓기와 붙여넣기는 떠 있는 동안 이 창이 모두 받는다.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { AlertTriangle, Check, FileImage, FolderOpen, Image as ImageIcon, Info, LayoutGrid, Loader2, Search, Upload, Users } from 'lucide-react';
import { BaeWindow } from '../windows/BaeWindow';
import { benchPrefs } from '../state/benchPrefs';
import { pickGroups, type PickRow } from './pickModel';
import { addPickFiles, choosePick, closePick, goPick, setPickTab, takePick, usePick, type PickTab } from './usePick';
import './pick.css';

/** note = 목록에 다 보이지 않는 까닭과 다 보는 단추 */
/** onMore = 더 받기 (null = 다 받았다), error = 받지 못한 까닭과 다시 부르기 */
export interface PickSource { rows: readonly PickRow[]; loading: boolean; onMore: (() => void) | null; error?: { text: string; onRetry(): void } | null; note?: { text: string; act: string; onAct(): void } | null }
const TAB: Record<PickTab, { name: string; icon: JSX.Element }> = {
  mine: { name: '내 그림', icon: <ImageIcon size={14} aria-hidden="true" /> }, team: { name: '팀 그림', icon: <Users size={14} aria-hidden="true" /> }, file: { name: '파일', icon: <FolderOpen size={14} aria-hidden="true" /> },
};
const SIZE = { min: 104, max: 300, step: 4 };
const itemOf = (r: PickRow) => ({ id: r.id, name: r.name, src: r.thumb });
/** 화면에 보이는 자리로 위 · 아래 줄의 가장 가까운 카드 (묶음이 바뀌면 줄마다 칸 수가 다르다) */
function rowStep(list: HTMLElement[], from: HTMLElement, down: boolean): HTMLElement | null {
  const a = from.getBoundingClientRect(); const mid = a.left + a.width / 2; let best: HTMLElement | null = null; let low = Infinity;
  for (const el of list) { const b = el.getBoundingClientRect(); const dy = down ? b.top - a.top : a.top - b.top; if (dy < 8) continue; const v = dy * 4 + Math.abs(b.left + b.width / 2 - mid); if (v < low) { low = v; best = el; } }
  return best;
}

export function PickWindow({ tabs, mine, team }: { tabs: PickTab[]; mine: PickSource; team: PickSource }) {
  const s = usePick(); const o = s.open!;
  const [q, setQ] = useState(''); const [size, setSize] = useState(() => benchPrefs.get('pickSize')); const [over, setOver] = useState(false);
  const [at, setAt] = useState<string | null>(null);   // Tab 으로 들어갈 카드 하나. 나머지는 화살표로 간다
  const body = useRef<HTMLDivElement>(null); const find = useRef<HTMLInputElement>(null); const file = useRef<HTMLInputElement>(null);
  const files = useMemo<PickRow[]>(() => s.files.map((f, i) => ({ id: f.id, name: f.name, place: null, kind: '파일', by: '', said: '', at: -i, thumb: f.src })), [s.files]);
  const src: PickSource = s.tab === 'mine' ? mine : s.tab === 'team' ? team : { rows: files, loading: false, onMore: null };
  const groups = useMemo(() => pickGroups(src.rows, { q, here: o.here ?? null, exclude: o.exclude }), [src.rows, q, o.here, o.exclude]);
  const shown = groups.flatMap((g) => g.rows); const stop = shown.some((r) => r.id === at) ? at : shown[0]?.id;

  useEffect(() => {
    const paste = (e: ClipboardEvent) => { const list = Array.from(e.clipboardData?.files ?? []); if (!list.length) return; e.preventDefault(); e.stopPropagation(); addPickFiles(list); };
    const drag = (e: DragEvent) => {
      if (!Array.from(e.dataTransfer?.types ?? []).includes('Files')) return; e.preventDefault(); e.stopPropagation();
      setOver(e.type === 'dragover' || (e.type === 'dragleave' && !!e.relatedTarget)); if (e.type === 'drop') addPickFiles(Array.from(e.dataTransfer!.files));
    };
    window.addEventListener('paste', paste, true); for (const t of ['dragenter', 'dragover', 'dragleave', 'drop'] as const) window.addEventListener(t, drag, true);
    return () => { window.removeEventListener('paste', paste, true); for (const t of ['dragenter', 'dragover', 'dragleave', 'drop'] as const) window.removeEventListener(t, drag, true); };
  }, []);

  const cards = () => Array.from(body.current?.querySelectorAll<HTMLElement>('.bae-pick-card') ?? []);
  const onKey = (e: KeyboardEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.bae-pick-card'); if (!el) return;
    if (e.key === 'Enter') { e.preventDefault(); const r = shown.find((x) => x.id === el.dataset.id); if (r) void takePick(itemOf(r)); return; }
    const list = cards(); const i = list.indexOf(el);
    const to = e.key === 'ArrowLeft' ? list[i - 1] : e.key === 'ArrowRight' ? list[i + 1] : e.key === 'ArrowUp' || e.key === 'ArrowDown' ? rowStep(list, el, e.key === 'ArrowDown') : undefined;
    if (to === undefined && !e.key.startsWith('Arrow')) return;
    e.preventDefault(); if (to) to.focus(); else if (e.key === 'ArrowUp') find.current?.focus();
  };
  const many = o.max > 1; const n = s.sel.length; const far = s.sel.some((id) => s.far.includes(id));
  const told = s.error ? { tone: 'warn', text: s.error } : far ? { tone: 'info', text: `${many && n > 1 ? '원본이 이 PC 에 없는 그림은 ' : '원본이 이 PC 에 없어서 '}미리보기(긴 변 1600)로 들어가요` } : null;

  return (
    <BaeWindow
      tool="make" className={`bae-pop-pick${over ? ' is-over' : ''}`} icon={<LayoutGrid size={18} aria-hidden="true" />} title={o.title} sub={many ? `${o.max}장까지 고를 수 있어요` : '한 장을 골라요. 두 번 누르면 바로 들어가요'} initialFocus={find} onClose={closePick}
      footNote={(
        <span className="bae-pick-on">
          {s.sel.map((id) => <img key={id} src={s.known[id]?.src} alt="" draggable={false} />)}
          <span role="status">{told ? <span className={`bae-op-status is-${told.tone}`}>{told.tone === 'warn' ? <AlertTriangle size={14} aria-hidden="true" /> : <Info size={14} aria-hidden="true" />}<span>{told.text}</span></span> : n ? (n > 1 ? `${n}장 골랐어요` : s.known[s.sel[0]]?.name) : '아직 고르지 않았어요'}</span>
        </span>
      )}
      footActions={(
        <>
          {o.none ? <button type="button" className="bae-btn bae-btn-ghost" onClick={() => { const { act } = o.none!; closePick(); act(); }}>{o.none.label}</button> : null}
          <button type="button" className="bae-btn" onClick={closePick}>그만두기</button>
          <button type="button" className="bae-btn bae-btn-primary" disabled={!n || s.busy} aria-busy={s.busy || undefined} onClick={() => { void goPick(); }}>{s.busy ? <Loader2 size={16} className="bae-spin" aria-hidden="true" /> : null}{n > 1 ? `${n}장 ` : ''}{o.go}</button>
        </>
      )}
    >
      <div className="bae-pick-top">
        <div className="bae-seg" role="group" aria-label="어디에서">
          {tabs.map((t) => <button key={t} type="button" className="bae-btn bae-btn-s" aria-pressed={s.tab === t} onClick={() => setPickTab(t)}>{TAB[t].icon}{TAB[t].name}</button>)}
        </div>
        <label className="bae-pick-find">
          <Search size={14} aria-hidden="true" /><span className="bae-vh">그림 찾기</span>
          <input ref={find} className="bae-input" type="search" value={q} placeholder="이름, 장소, 적은 말로 찾기" autoComplete="off" onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'ArrowDown') { e.preventDefault(); cards()[0]?.focus(); } else if (e.key === 'Escape' && q) { e.stopPropagation(); setQ(''); }   // 찾던 말부터 지우고, 한 번 더 누르면 창이 닫힌다
            }} />
        </label>
        <label className="bae-pick-size" title="그림 크기">
          <ImageIcon size={12} aria-hidden="true" /><span className="bae-vh">그림 크기</span>
          <input className="bae-range" type="range" {...SIZE} value={size} onChange={(e) => { const v = Number(e.target.value); setSize(v); benchPrefs.set('pickSize', v); }} />
          <ImageIcon size={18} aria-hidden="true" />
        </label>
      </div>
      <div ref={body} className="bae-pick-body" style={{ '--bae-pick': `${size}px` } as React.CSSProperties} onKeyDown={onKey}>
        {s.tab === 'file' ? (
          <div className="bae-pick-drop">
            <Upload size={24} aria-hidden="true" /><p>여기에 끌어다 놓거나 Ctrl+V로 붙여 넣어요</p>
            <button type="button" className="bae-btn bae-btn-s" onClick={() => file.current?.click()}><FileImage size={14} aria-hidden="true" />파일 고르기</button>
            <input ref={file} data-pick="window" className="bae-vh" type="file" accept="image/*" multiple={many} tabIndex={-1} aria-hidden="true" onChange={(e) => { const list = Array.from(e.target.files ?? []); e.target.value = ''; if (list.length) addPickFiles(list); }} />
          </div>
        ) : null}
        {src.note ? <p className="bae-hint bae-pick-note">{src.note.text} <button type="button" className="bae-link" onClick={src.note.onAct}>{src.note.act}</button></p> : null}
        {groups.map((g) => (
          <section key={g.title} aria-label={g.title}>
            {s.tab === 'file' ? null : <h3 className="bae-pick-h">{g.here ? o.here : g.title}{g.here ? <span>지금 장소</span> : null}</h3>}
            <ul className="bae-pick-grid">
              {g.rows.map((r) => {
                const i = s.sel.indexOf(r.id);
                return (
                  <li key={r.id}>
                    <button type="button" className="bae-pick-card" data-id={r.id} aria-pressed={i >= 0} tabIndex={r.id === stop ? 0 : -1} onFocus={() => setAt(r.id)} onClick={() => choosePick(itemOf(r))} onDoubleClick={() => { if (!many) void takePick(itemOf(r)); }}>
                      <span className="bae-pick-pic"><img src={r.thumb} alt="" loading="lazy" draggable={false} />{i >= 0 ? <span className="bae-pick-n bae-num">{many ? i + 1 : <Check size={14} aria-hidden="true" />}</span> : null}</span>
                      <span className="bae-pick-name">{r.name}</span><span className="bae-pick-sub">{[r.kind, r.by].filter(Boolean).join(' · ')}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {!shown.length && s.tab !== 'file' ? (
          <div className="bae-pick-none">
            <p>{src.loading ? '그림을 불러오는 중이에요' : src.error ? `기록을 불러오지 못했어요. ${src.error.text}` : q.trim() ? `“${q.trim()}”에 맞는 그림이 없어요` : '아직 그림이 없어요'}</p>
            {src.error && !src.loading ? <button type="button" className="bae-btn bae-btn-s" onClick={src.error.onRetry}>다시 불러오기</button> : q.trim() ? <button type="button" className="bae-btn bae-btn-s" onClick={() => { setQ(''); find.current?.focus(); }}>찾기 지우기</button> : null}
          </div>
        ) : null}
        {src.onMore ? <button type="button" className="bae-btn bae-btn-s bae-pick-more" disabled={src.loading} onClick={src.onMore}>{s.tab === 'mine' ? '더 오래된 그림 불러오기' : '더 보기'}</button> : null}
      </div>
    </BaeWindow>
  );
}
