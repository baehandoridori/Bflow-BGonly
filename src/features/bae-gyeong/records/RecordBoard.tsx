/**
 * 기록의 판 (설계 5.7): 액자 · 이어진 그림 · 목록. 카드는 한 벌만 두고 자리만 바꾼다. 자리는 layout.ts, 선은 lines.ts 가 정하고 여기서는 그리고 움직이고 듣기만 한다.
 * 모으기 · 정렬 · 포개기 · 찾기가 바뀌면 카드가 새 자리로 옮겨 가고(그동안 선은 감춘다), 창 너비나 그림 크기가 바뀌면 바로 새 자리에 있다.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from 'react';
import { ChevronDown } from 'lucide-react';
import { useMotionPref } from '@/hooks/useMotionPref';
import { EASE_CSS, MOTION_MS, animateEl } from '@/utils/motion';
import type { BaeRecordRowView } from '../home/benchTypes';
import { itemKey, pictureSize, recCols, recFlights, recOnTray, recReveal, recRole, recStep, recStop, recTracks, type RecCol } from './boardMath';
import { layFrames, layList, layTree, type RecLayout, type RecView } from './layout';
import { linePath, recLines } from './lines';
import { recChain, type RecBy, type RecGraph, type RecGroup, type RecSort } from './model';
import { RecordCard } from './RecordCard';

export interface RecordBoardProps {
  graph: RecGraph; groups: readonly RecGroup[]; view: RecView; by: RecBy; sort: RecSort; size: number;
  /** 찾는 말 (없으면 '') 과 맞는 그림 */
  query: string; hit(id: string): boolean;
  /** 펼친 묶음인가. fold = 포갠 모양을 알아보는 글 (바뀌면 카드가 옮겨 간다) */
  open(groupId: string): boolean; fold: string; onFold(groupId: string): void;
  picked: string | null;
  /** 고른 그림과 상관없는 그림을 흐리지 않는다 (작업대 아래: 늘 한 장이 골라져 있다) */
  quiet?: boolean;
  label: string; pickLabel: string;
  /** 만든 사람 칸이 있다 (팀 기록) */
  maker?: boolean;
  rowOf(id: string): BaeRecordRowView | undefined;
  onPick(id: string): void; onOpen?(id: string): void; onClear?(): void; onRename?(id: string, name: string): void; onRough?(src: string): void;
  select?: { picked: ReadonlySet<string>; onToggle(id: string): void } | null;
  /** 이 그림이 화면 가운데 오게 굴린다 */
  seek?: string | null; onSought?(): void;
}

const COL_NAME: Record<RecCol, string> = { base: '기준', refs: '참고', maker: '만든 사람', when: '만든 때', stamp: '도장' };

function useWidth(ref: RefObject<HTMLElement>): number {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current!; const read = () => setW(el.clientWidth); read(); const eye = new ResizeObserver(read); eye.observe(el); return () => eye.disconnect();
  }, [ref]);
  return w;
}
/** key 가 바뀌면 보이는 카드를 앞 자리에서 새 자리로 옮긴다. 옮기는 동안 true. */
function useFlights(root: RefObject<HTMLElement>, lay: RecLayout | null, key: string, calm: boolean): boolean {
  const last = useRef<{ lay: RecLayout; key: string } | null>(null); const [on, setOn] = useState(false); const timer = useRef(0);
  useLayoutEffect(() => {
    const was = last.current; if (!lay) return; last.current = { lay, key }; if (!was || was.key === key || calm) return;
    const el = root.current!; const { top } = el.getBoundingClientRect(); const cards = new Map([...el.querySelectorAll<HTMLElement>('[data-c]')].map((x) => [x.dataset.c!, x]));
    for (const f of recFlights(was.lay, lay, -top - 200, window.innerHeight - top + 200)) {
      const card = cards.get(f.id)!; let { dx, dy } = f; const moving = card.getAnimations();
      if (moving.length) { const m = new DOMMatrixReadOnly(getComputedStyle(card).transform); dx += m.e; dy += m.f; for (const a of moving) a.cancel(); }   // 옮기던 중이면 보이던 자리에서 잇는다
      const fade = f.fade === 'in' ? [0, 1] : f.fade === 'out' ? [1, 0] : null;
      animateEl(card, [{ transform: `translate(${dx}px, ${dy}px)`, ...(fade ? { opacity: fade[0] } : {}) }, { transform: 'none', ...(fade ? { opacity: fade[1] } : {}) }], { duration: MOTION_MS.slow, easing: EASE_CSS.out }, false);
    }
    setOn(true); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setOn(false), MOTION_MS.slow);
  }, [root, lay, key, calm]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return on;
}

export function RecordBoard(p: RecordBoardProps) {
  const { graph: g, groups, view, by, sort, size, hit, open, picked, rowOf } = p;
  const { reduce } = useMotionPref(); const root = useRef<HTMLDivElement>(null); const width = useWidth(root);
  const lay = useMemo(() => {
    if (!width) return null; const o = { width, size, open }; return view === 'tree' ? layTree(g, { ...o, hit, sort }) : view === 'list' ? layList(g, groups, o) : layFrames(g, groups, o);
  }, [width, size, open, view, g, hit, sort, groups]);
  const lines = useMemo(() => (lay && view !== 'list' ? recLines(g, lay, view, by, picked) : []), [g, lay, view, by, picked]);
  const flying = useFlights(root, lay, [view, by, sort, p.fold, p.query].join('|'), reduce);
  useLayoutEffect(() => {
    const b = p.seek ? lay?.boxes.get(p.seek) : undefined; const main = root.current?.closest('main'); if (!b || !main) return;
    const top = root.current!.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop + b.y; const to = recReveal(top, b.h, { top: main.scrollTop, height: main.clientHeight, cover: parseFloat(getComputedStyle(main).scrollPaddingBottom) || 0 }); if (to !== null) main.scrollTo({ top: to });
    p.onSought?.();
  }, [p.seek, lay]); // eslint-disable-line react-hooks/exhaustive-deps
  const chain = useMemo(() => new Set(picked && g.byId.has(picked) ? recChain(g, picked) : []), [g, picked]);
  const facts = useMemo(() => {
    const name = (id: string) => g.byId.get(id)!.name;
    return new Map(g.nodes.map((n) => [n.id, { base: n.base ? name(n.base) : n.far ? '목록 밖의 그림' : '', far: !!n.far, baseThumb: (n.base && rowOf(n.base)?.thumb) || null, refs: n.refs.map(name).join(', ') }]));
  }, [g, rowOf]);
  const [at, setAt] = useState<string | null>(null); const [peek, setPeek] = useState<string | null>(null); const [naming, setNaming] = useState<string | null>(null); const asked = useRef<string | null>(null);   // Enter 로 남긴 뒤 칸이 사라지며 한 번 더 남기지 않게
  const stop = recStop(lay, at, picked);
  const { cols, pic } = useMemo(() => {   // 목록의 칸은 판 전체에서 한 번만 정한다
    const rows = lay?.view === 'list' ? [...lay.boxes.values()] : []; const pic = rows.length ? Math.round((rows[0].ih * 16) / 9) : 0; return { pic, cols: rows.length ? recCols(lay!.width, pic, Math.max(...rows.map((b) => b.x)), !!p.maker) : [] };
  }, [lay, p.maker]);

  const cardOf = (e: { target: EventTarget }) => (e.target as HTMLElement).closest<HTMLElement>('[data-c]')?.dataset.c ?? null; const within = (e: { target: EventTarget }, sel: string) => (e.target as HTMLElement).closest<HTMLElement>(sel);
  const focus = (key: string) => { for (const el of root.current!.querySelectorAll<HTMLElement>('[data-k]')) if (el.dataset.k === key) { el.focus(); return; } };
  const ask = (id: string | null) => { asked.current = id; setNaming(id); }; const name = (v: string | null) => { const id = asked.current; if (!id) return; ask(null); if (v !== null && v.trim() !== (rowOf(id)?.name ?? '')) p.onRename?.(id, v.trim()); };
  const onClick = (e: MouseEvent) => {
    const id = cardOf(e);
    if (within(e, '[data-check]')) { if (id) p.select?.onToggle(id); } else if (within(e, '[data-name]')) ask(id); else if (within(e, '.bae-rc-btn')) { if (id) p.onPick(id); } else if (e.target === root.current || within(e, '.bae-rec-tray')) p.onClear?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return; const field = within(e, '.bae-rc-input') as HTMLInputElement | null; const id = cardOf(e);
    if (field) { if (e.key !== 'Enter' && e.key !== 'Escape') return; e.preventDefault(); e.stopPropagation(); name(e.key === 'Enter' ? field.value : null); requestAnimationFrame(() => focus(`card:${id}`)); return; }
    const key = within(e, '[data-k]')?.dataset.k; if (!key || !lay) return;
    if (e.key === 'Enter' && e.shiftKey && id) { e.preventDefault(); p.onOpen?.(id); return; }
    if (e.key === 'Escape' && picked && p.onClear) { e.preventDefault(); p.onClear(); return; }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault(); const to = recStep(lay, key, e.key); if (to) focus(to);
  };
  const onOver = (e: PointerEvent) => { if (e.pointerType !== 'touch') setPeek(within(e, '.bae-rc-pic') ? cardOf(e) : null); };

  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio; const finding = !!p.query.trim(); const roughs = new Map(lay?.roughs.map((r) => [r.id, r])); const heads = new Map(lay?.heads.map((h) => [h.id, h]));
  const roughSrc = (key: string, group: string) => { for (const n of g.nodes) if (n.rough === key && g.family.get(n.id) === group) { const src = rowOf(n.id)?.thumbAlt; if (src) return src; } return null; };
  const lit = (l: { from: string; to: string }) => chain.has(l.to) && (chain.has(l.from) || l.from.startsWith('rough:')); const draw = (list: typeof lines) => list.map((l) => linePath(l.kind === 'ref' && l.to === picked ? [...l.pts].reverse() : l.pts)).join('');
  const solid = lines.filter((l) => l.kind === 'base');
  return (
    <>
    {cols.length ? <div className="bae-rec-cols" aria-hidden="true" style={{ gridTemplateColumns: recTracks(cols) }}><span>그림</span>{cols.map((c) => <span key={c}>{COL_NAME[c]}</span>)}</div> : null}
    <div
      ref={root} className={`bae-rec is-${view}${flying ? ' is-flying' : ''}`} role="group" aria-label={p.label} style={{ height: lay?.height ?? 0, '--bae-row': `${pic}px ${recTracks(cols)}` } as CSSProperties}
      onClick={onClick} onDoubleClick={(e) => { const id = cardOf(e); if (id && within(e, '.bae-rc-btn')) p.onOpen?.(id); }} onKeyDown={onKey} onPointerOver={onOver} onPointerLeave={() => setPeek(null)}
      onBlur={(e) => { const f = within(e, '.bae-rc-input') as HTMLInputElement | null; if (f) name(f.value); }}
      onFocus={(e) => { const k = within(e, '[data-k]')?.dataset.k; if (k) setAt(k); }}
    >
      {lay?.trays.map((t) => <div key={t.id} className="bae-rec-tray" style={{ left: t.x, top: t.y, width: t.w, height: t.h }} />)}
      {lay && lines.length ? (
        <svg className="bae-rec-lines" width={lay.width} height={lay.height} aria-hidden="true">
          <path d={draw(solid.filter((l) => !lit(l)))} /><path className="is-lit" d={draw(solid.filter(lit))} /><path className="is-ref" d={draw(lines.filter((l) => l.kind === 'ref'))} />
        </svg>
      ) : null}
      {lay?.items.map((i) => {
        const key = itemKey(i); const tab = key === stop ? 0 : -1;
        if (i.kind === 'head') {
          const h = heads.get(i.id)!; const pic = (h.w * 9) / 16;
          return h.pile ? (
            <button key={key} type="button" className="bae-rec-pile" data-k={key} tabIndex={tab} aria-expanded={false} title="펼치기" style={{ left: h.x, top: h.y, width: h.w, height: h.h, paddingTop: pic + 6 }} onClick={() => p.onFold(h.id)}>
              <span><b>{h.title}</b><small>{h.note}</small></span>{h.h - pic < 30 ? null : <small>{h.span}</small>}
            </button>
          ) : (
            <button key={key} type="button" className={`bae-rec-h${recOnTray(lay, h) ? ' on-tray' : ''}`} data-k={key} tabIndex={tab} aria-expanded={h.open} style={{ left: h.x, top: h.y, maxWidth: h.w, height: h.h }} onClick={() => p.onFold(h.id)}>
              <ChevronDown size={16} aria-hidden="true" /><b>{h.title}</b><small>{h.note}</small>{h.span ? <small className="is-span">{h.span}</small> : null}
            </button>
          );
        }
        if (i.kind === 'rough') {
          const r = roughs.get(i.id)!; const src = roughSrc(r.key, r.id);
          return <button key={key} type="button" className="bae-rec-rough" data-k={key} tabIndex={tab} aria-label="이 그림들의 러프 크게 보기" title="러프 크게 보기" disabled={!src} style={{ left: r.x, top: r.y, width: r.w, height: r.h }} onClick={() => { if (src) p.onRough?.(src); }}><span style={{ height: r.ih }}>{src ? <img src={src} alt="" loading="lazy" draggable={false} /> : null}</span><b>러프</b></button>;
        }
        const row = rowOf(i.id); const box = lay.boxes.get(i.id)!; if (!row) return null; const role = recRole(g, picked, i.id); const on = i.id === picked;
        return (
          <RecordCard
            key={key} row={row} box={box} view={view} tray={recOnTray(lay, box)} {...facts.get(i.id)!} cols={cols.join(' ')} src={pictureSize(box.w, dpr) === 'large' && view !== 'list' ? row.large ?? row.thumb : row.thumb} peek={peek === i.id} on={on} role={role}
            dim={finding ? !hit(i.id) : view !== 'list' && !p.quiet && !!picked && g.byId.has(picked) && !on && !role} tail={view === 'frames' && by !== 'kin'} stop={key === stop}
            label={[row.name || row.title, row.maker ? `(${row.maker})` : '', role && role !== 'near' ? { base: '기준', ref: '참고', first: '처음' }[role] : '', g.byId.get(i.id)?.far ? '기준이 목록 밖에 있음' : '', p.pickLabel].filter(Boolean).join(' ')}
            checked={p.select && row.pickable ? p.select.picked.has(i.id) : null} naming={p.onRename && row.state !== 'live' ? naming === i.id : null}
          />
        );
      })}
    </div>
    </>
  );
}
