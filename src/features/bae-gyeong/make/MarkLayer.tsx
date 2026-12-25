// 그림 위 번호 층 (설계 5.2 · 5.3): 누르면 번호, 다 그린 그림에서 끌면 동그라미, 그 자리에 한 줄을 적는다.
// 기다리는 동안(drag 'lift')의 끌기는 바깥의 작화지가 받는다. 그림과 같은 상자에 얹고, 모델에는 이 층이 가지 않는다.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { PenLine } from 'lucide-react';
import { BAE_MARK, markFromDrag, markPath, type BaeMark } from '@/shared/bae/edit/marks';
import { newMarkId, type BaeInk } from '../state/useBaeMarks';
import { MARK_POP, QUICK_SAYS, addMark, dropBlank, markKey, markPopAt, sayQuick } from './markPlace';
import './mark-layer.css';

type Pt = [number, number];
export interface MarkLayerProps {
  /** 그림의 너비/높이 */
  aspect: number;
  marks: readonly BaeMark[];
  onChange(next: BaeMark[]): void;
  /** 끌기: 작화지를 들춘다 (번호만 찍는다) / 동그라미를 그린다 */
  drag: 'lift' | 'loop';
  readOnly?: boolean;
  /** 무엇을 적나: 고칠 말(빠른 말 · 지킬 자리가 있다) / 검수하는 말 */
  ask?: 'fix' | 'review';
  openId: string | null;
  onOpen(id: string | null): void;
  /** 그려서 알려 준 것 (kind 'ink' 표시와 짝), 이어 그리기 */
  ink?: BaeInk; onInk?(): void;
  /** 옆 목록에서 가리키는 표시 */
  hotId?: string | null;
  /** 그림이 좁을 때 적는 칸을 놓을 자리 (그림 아래) */
  dock: HTMLElement | null;
}
const STEP: Record<string, Pt> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const unit = (v: number) => Math.min(1, Math.max(0, v));
const W = 1600;

export function MarkLayer(p: MarkLayerProps) {
  const { aspect, marks, drag, readOnly, openId, hotId } = p; const H = W / aspect;
  const root = useRef<HTMLDivElement>(null); const draft = useRef<SVGPathElement>(null);
  const live = useRef(p); live.current = p;
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = root.current!; const read = () => setBox((b) => (b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    read(); const ro = new ResizeObserver(read); ro.observe(el); return () => ro.disconnect();
  }, []);

  const born = useRef(0);
  const add = (m: BaeMark) => {
    const next = addMark(marks, m);
    if (!next) { toast(`한 번에 ${BAE_MARK.MAX}곳까지 찍을 수 있어요`); return; }
    born.current = performance.now(); p.onChange(next); p.onOpen(m.id);
  };
  // 칸이 닫히면(다른 번호를 열어도) 아무것도 안 적은 번호는 사라진다
  const wasOpen = useRef(openId);
  useEffect(() => {
    const was = wasOpen.current; wasOpen.current = openId; if (!was || was === openId) return;
    const { marks: list, onChange } = live.current; const next = dropBlank(list, was); if (next !== list) onChange([...next]);
  }, [openId]);
  // 칸이 열린 채 바깥을 누르면 닫기만 한다. 그 누름으로 새 번호가 찍히지는 않는다
  const shut = useRef(false);
  useEffect(() => {
    if (!openId) return undefined;
    const down = (e: globalThis.PointerEvent) => {
      const t = e.target instanceof Element ? e.target : null; if (t?.closest('[data-mark-keep]')) return;
      shut.current = !!root.current?.contains(t); live.current.onOpen(null);
    };
    window.addEventListener('pointerdown', down, true); return () => window.removeEventListener('pointerdown', down, true);
  }, [openId]);

  // ── 손 ──
  const hand = useRef<{ id: number; x: number; y: number; path: Pt[]; quiet: boolean } | null>(null);
  const spot = (e: PointerEvent): Pt => { const r = root.current!.getBoundingClientRect(); return [unit((e.clientX - r.left) / r.width), unit((e.clientY - r.top) / r.height)]; };
  const paint = (path: Pt[] | null) => draft.current?.setAttribute('d', path && path.length > 1 ? path.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * W).toFixed(1)} ${(y * H).toFixed(1)}`).join('') : '');
  const down = (e: PointerEvent) => {
    const quiet = shut.current; shut.current = false;
    if (readOnly || e.button !== 0 || (e.target as Element).closest('[data-no-lift]')) return;
    setCross(null); hand.current = { id: e.pointerId, x: e.clientX, y: e.clientY, path: [spot(e)], quiet };
    if (drag === 'loop') root.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const h = hand.current; if (!h || h.id !== e.pointerId || drag !== 'loop') return;
    h.path.push(spot(e)); paint(h.path);
  };
  const up = (e: PointerEvent) => {
    const h = hand.current; if (!h || h.id !== e.pointerId) return; hand.current = null; paint(null);
    if (drag === 'lift' && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 6) return;
    const m = markFromDrag(newMarkId(), drag === 'loop' ? h.path : h.path.slice(0, 1), aspect);
    if (m.kind === 'pin' && h.quiet) return;
    add(m);
  };
  const cancel = () => { hand.current = null; paint(null); };

  // ── 키보드: 화살표로 십자선을 옮기고 Enter 로 찍는다 ──
  const [cross, setCross] = useState<Pt | null>(null);
  const key = (e: KeyboardEvent) => {
    if (readOnly || e.target !== root.current) return;
    const s = STEP[e.key];
    if (s) { const k = e.shiftKey ? 0.05 : 0.01; setCross((c) => { const [x, y] = c ?? [0.5, 0.5]; return [unit(x + s[0] * k), unit(y + s[1] * k)]; }); }
    else if (e.key === 'Enter') add(markFromDrag(newMarkId(), [cross ?? [0.5, 0.5]], aspect));
    else if (e.key === 'Escape' && openId) p.onOpen(null);
    else return;
    e.preventDefault(); e.stopPropagation();
  };

  const at = marks.findIndex((m) => m.id === openId); const open = readOnly || at < 0 ? null : marks[at];
  return (
    <div
      ref={root} className={`bae-mk is-${drag}${readOnly ? ' is-read' : ''}`} tabIndex={readOnly ? undefined : 0} role={readOnly ? undefined : 'application'}
      aria-label={readOnly ? undefined : `그림에 ${p.ask === 'review' ? '검수할' : '고칠'} 곳 찍기. 방향키로 자리를 옮기고 Enter 를 누르면 번호가 찍혀요`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onKeyDown={key} onBlur={() => setCross(null)}
      onMouseDown={(e) => { if (!(e.target as Element).closest('.bae-mk-pop')) e.preventDefault(); }}
    >
      {p.ink ? (['paint', 'notes'] as const).map((k) => (p.ink![k] ? <img key={k} className="bae-mk-ink" src={p.ink![k]!} alt="" draggable={false} /> : null)) : null}
      <svg className="bae-mk-art" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        {marks.map((m) => (m.pts || drag === 'loop' || readOnly
          ? <path key={m.id} d={markPath(m, W, H)} className={`${m.keep ? 'is-keep' : ''}${m.id === openId || m.id === hotId ? ' is-on' : ''}`} /> : null))}
        <path ref={draft} className="is-draft" />
      </svg>
      {cross ? <span className="bae-mk-cross" style={{ left: `${cross[0] * 100}%`, top: `${cross[1] * 100}%` }} aria-hidden="true" /> : null}
      {marks.map((m, i) => {
        const say = m.say.trim(); const label = `${i + 1}번 자리${m.keep ? ', 지킬 자리' : ''}${say ? `: ${say}` : ''}`;
        const cls = `bae-mk-tag${m.keep ? ' is-keep' : ''}${m.id === openId || m.id === hotId ? ' is-on' : ''}`; const style = { left: `${m.x * 100}%`, top: `${m.y * 100}%` };
        return readOnly ? <span key={m.id} className={cls} style={style} title={say} aria-label={label} role="img">{i + 1}</span> : (
          <button
            key={m.id} type="button" className={cls} style={style} title={m.id === openId ? undefined : say || '아직 안 적었어요'} aria-label={label} aria-expanded={m.id === openId} data-no-lift data-mark-keep
            onClick={() => { if (performance.now() - born.current >= MARK_POP.QUIET_MS) p.onOpen(m.id === openId ? null : m.id); }}
          >{i + 1}</button>
        );
      })}
      {open && box.w ? (
        <MarkPop
          key={open.id} n={at + 1} mark={open} box={box} dock={p.dock} review={p.ask === 'review'} onInk={p.onInk}
          onSay={(m) => p.onChange(marks.map((x) => (x.id === m.id ? m : x)))}
          onDrop={() => { p.onChange(marks.filter((x) => x.id !== open.id)); p.onOpen(null); }}
          onClose={(byKey) => { p.onOpen(null); if (byKey) root.current?.focus({ preventScroll: true }); }}
        />
      ) : null}
    </div>
  );
}

function MarkPop({ n, mark: m, box, dock, review, onInk, onSay, onDrop, onClose }: { n: number; mark: BaeMark; box: { w: number; h: number }; dock: HTMLElement | null; review: boolean; onInk?(): void; onSay(m: BaeMark): void; onDrop(): void; onClose(byKey: boolean): void }) {
  const pop = useRef<HTMLDivElement>(null); const field = useRef<HTMLInputElement>(null); const [h, setH] = useState(0);
  useLayoutEffect(() => { setH(pop.current!.offsetHeight); }, [box.w]);
  useEffect(() => { field.current?.focus({ preventScroll: true }); }, []);
  const at = markPopAt([m.x * box.w, m.y * box.h], box, h); const below = at === 'dock' && dock;
  const id = `bae-mk-${m.id}`;
  const body = (
    <div
      ref={pop} className={`bae-mk-pop${below ? ' is-dock' : ''}`} role="group" aria-label={`${n}번 자리에 적기`} data-no-lift data-mark-keep
      style={below ? undefined : at === 'dock' ? { left: 6, top: 6 } : { left: at.x, top: at.y }}
      onKeyDown={(e) => {
        e.stopPropagation(); if (e.key === 'Enter' && e.target !== field.current) return;   // 단추 위의 Enter 는 그 단추의 것
        if (markKey({ key: e.key, isComposing: e.nativeEvent.isComposing, keyCode: e.keyCode }) === 'close') { e.preventDefault(); onClose(true); }
      }}
    >
      <label className="bae-mk-q" htmlFor={id}>{review ? `${n}번은 어땠나요?` : `${n}번을 어떻게 할까요?`}</label>
      <input
        ref={field} id={id} className="bae-input" type="text" value={m.say} maxLength={BAE_MARK.SAY} placeholder={review ? '예) 문이 벽보다 커 보여요' : '예) 차를 조금 줄여 줘'} autoComplete="off" spellCheck={false}
        onChange={(e) => onSay({ ...m, say: e.target.value })}
      />
      {review ? null : m.kind === 'ink' ? <div className="bae-mk-quick"><button type="button" className="bae-btn" onClick={() => { onClose(true); onInk?.(); }}><PenLine size={14} aria-hidden="true" />이어 그리기</button></div> : (
        <>
          <div className="bae-mk-quick">
            {QUICK_SAYS.map((q) => <button key={q} type="button" className="bae-btn" aria-pressed={m.say === q} onClick={() => { onSay(sayQuick(m, q)); field.current?.focus({ preventScroll: true }); }}>{q}</button>)}
          </div>
          <button type="button" className="bw-switch" role="switch" aria-checked={!!m.keep} onClick={() => onSay({ ...m, keep: !m.keep })}><span className="bw-switch-track" />지킬 자리 <span className="bae-hint">여기는 바꾸지 않아요</span></button>
        </>
      )}
      <div className="bae-mk-foot">
        <button type="button" className="bae-btn bae-btn-ghost bae-btn-s" onClick={onDrop}>지우기</button>
        <button type="button" className="bae-btn bae-btn-primary bae-btn-s" onClick={() => onClose(false)}>됐어요</button>
      </div>
    </div>
  );
  return below ? createPortal(body, dock) : body;
}
