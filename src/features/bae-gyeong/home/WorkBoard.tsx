/**
 * 작업판 (설계 5.1): 재료(접히는 칸) · 지금 할 일 · 그림. 기다리기 · 다 그린 뒤 · 고치기 · 기록 보기를 한 판이 다 맡는다.
 * 그림의 오른쪽 끝과 위쪽 끝은 늘 같은 자리다. 그림의 크기는 창과 재료 칸만 보고 정하고(benchStage.boardLayout), 칸에 든 글은 보지 않는다.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronsLeft, Minimize2, Square } from 'lucide-react';
import { useMotionPref } from '@/hooks/useMotionPref';
import { MOTION_MS, animateEl } from '@/utils/motion';
import { sheetBox } from '../make/sheet/sheetMath';
import { benchPrefs } from '../state/benchPrefs';
import { MatPane } from './MatPane';
import { MendChain } from './MendChain';
import { PictureCard } from './PictureCard';
import { TaskPane } from './TaskPane';
import { BOARD, boardLayout, materialsOpen, needsPicture, type BenchStage } from './benchStage';
import type { BaeBenchActions, BaeBenchView, BaeBookView } from './benchTypes';
import './board.css';

/** 재료 칸을 손으로 접고 편 것을 기억하는 상태 (나머지는 늘 접힌 채 시작한다) */
const KEPT: readonly BenchStage[] = ['fixing', 'mending', 'failed', 'record', 'reviewing'];

export function WorkBoard({ b, a, book }: { b: BaeBenchView; a: BaeBenchActions; book: BaeBookView }) {
  const { reduce } = useMotionPref();
  const root = useRef<HTMLDivElement>(null); const pic = useRef<HTMLDivElement>(null); const task = useRef<HTMLElement>(null);

  // ── 재료 칸: 그림이나 상태가 바뀔 때마다 정하고, 그 사이에는 사람이 접고 편다 ──
  const key = `${b.id}:${b.stage}`; const [mat, setMat] = useState({ key: '', open: false });
  const open = mat.key === key ? mat.open : materialsOpen(mat.open, b.stage, b.by, benchPrefs.get('matOpen'));
  if (mat.key !== key) setMat({ key, open });
  const turned = useRef(false);
  const turn = () => { turned.current = true; setMat({ key, open: !open }); if (KEPT.includes(b.stage)) benchPrefs.set('matOpen', !open); };
  // 누른 단추가 다른 단추로 바뀐다: 포커스를 그리로 옮긴다
  useEffect(() => { if (!turned.current) return; turned.current = false; root.current?.querySelector<HTMLElement>('.bae-pane-mat [aria-expanded]')?.focus({ preventScroll: true }); }, [open]);

  // ── 자리: 화면에서 스크롤 없이 아래 줄까지 보이는 높이 ──
  // 숫자 둘로 둔다: 물건 하나({ w, h })로 두면, 크기 알림으로 온 갱신이 밀려 있는 사이에 같은 값도 새 물건이 되어 '다시 재기'가 끝나지 않는다 (화면이 통째로 멈춘다)
  const [roomW, setRoomW] = useState(1200); const [roomH, setRoomH] = useState(480);
  const read = () => {
    const el = root.current!; const main = el.closest('main') ?? document.documentElement;
    const r = el.getBoundingClientRect(); const top = r.top - main.getBoundingClientRect().top + main.scrollTop;
    setRoomW(Math.floor(r.width)); setRoomH(Math.floor(main.clientHeight - top - BOARD.HEAD - BOARD.PAD - BOARD.UNDER));
  };
  useLayoutEffect(read);   // 위에 한 줄이 생기거나 없어져도 맞춘다
  useEffect(() => {
    const el = root.current!; const ro = new ResizeObserver(read); ro.observe(el); const main = el.closest('main'); if (main) ro.observe(main);
    return () => ro.disconnect();
  }, []);
  const paper = sheetBox(1 / b.pic.aspect); const lay = boardLayout({ w: roomW, h: roomH, open, aspect: paper.w / paper.h });

  // ── 재료 칸이 펼쳐지고 접힐 때: 새 자리로 바로 놓고, 옛 자리에서부터 옮긴다 (오른쪽 위는 움직이지 않는다) ──
  const was = useRef<{ open: boolean; pic: number; task: number } | null>(null);
  useLayoutEffect(() => {
    const p = pic.current; const t = task.current; if (!p || !t) return;
    const now = { open, pic: p.offsetWidth, task: t.offsetLeft }; const old = was.current; was.current = now;
    if (!old || old.open === open || lay.stack) return;
    const how = { duration: MOTION_MS.slow };
    if (old.pic !== now.pic) animateEl(p, [{ transform: `scale(${old.pic / now.pic})` }, { transform: 'none' }], how, reduce);
    if (old.task !== now.task) animateEl(t, [{ transform: `translateX(${old.task - now.task}px)` }, { transform: 'none' }], how, reduce);
  });

  // 한 줄로 쌓은 화면에서는 단추가 그림 아래에 있다: 그림을 봐야 하는 상태로 바뀌면 올려 준다
  const shown = useRef(key);
  useEffect(() => {
    if (shown.current === key) return; shown.current = key;
    if (lay.stack && needsPicture(b.stage, b.by)) root.current?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // 누른 단추가 사라지면 포커스도 갈 곳을 잃는다: 상태가 바뀔 때 지금 할 일의 첫 제목으로 옮긴다 (다른 것을 누르거나 적는 중이면 그대로 둔다)
  const at = useRef(key);
  useEffect(() => {
    if (at.current === key) return; at.current = key;
    const on = document.activeElement; const t = task.current;
    if (!t || document.querySelector('[role="dialog"], dialog[open]') || (on && on !== document.body && !(t.contains(on) && on.matches('.bae-sec-h')))) return;
    const h = t.querySelector<HTMLElement>('.bae-sec-h'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }, [key]);

  const [openId, setOpenId] = useState<string | null>(null); const [hotId, setHotId] = useState<string | null>(null);
  useEffect(() => { setOpenId(null); setHotId(null); }, [b.id, b.stage === 'reviewing']);   // 검수에 찍은 것과 고칠 곳은 다른 책이다
  const fixed = useMemo(() => b.edit?.marks.map(({ n, ...m }) => ({ ...m, id: `e${n}` })) ?? null, [b.edit]);

  const materials = (
    <aside key="mat" className={`bae-pane bae-pane-mat${open ? '' : ' is-fold'}`} aria-label="재료">
      {open ? (
        <>
          <div className="bae-mat-head">
            <h4 className="bae-sec-h">재료</h4>
            <button type="button" className="bae-btn bae-btn-ghost bae-btn-s bae-push" aria-expanded onClick={turn}><ChevronsLeft size={14} aria-hidden="true" />접기</button>
          </div>
          <MatPane b={b} a={a} />
        </>
      ) : <button type="button" className="bae-mat-fold" aria-expanded={false} title="재료 펼치기" onClick={turn}>재료</button>}
    </aside>
  );
  const todo = (
    <section key="task" ref={task} className="bae-pane bae-pane-task" aria-label="지금 할 일">
      <TaskPane b={b} a={a} book={book} fixed={fixed} openId={openId} onOpen={setOpenId} onHot={setHotId} />
    </section>
  );
  const picture = (
    <section key="pic" className="bae-pane bae-pane-pic" aria-label="그림">
      <PictureCard key={b.pic.id} p={b.pic} looks={b.looks} stage={b.stage} box={lay.box} boxRef={pic} book={book} fixed={fixed} openId={openId} hotId={hotId} onOpen={setOpenId} tools={b.tools} saves={b.saves} a={a}
        onAsk={b.gate?.again ? () => { const ask = task.current?.querySelector<HTMLElement>('.bae-gate button'); ask?.focus(); ask?.scrollIntoView({ block: 'nearest' }); } : undefined} />
    </section>
  );
  const busy = b.stage === 'ordering' || b.stage === 'revising' || b.stage === 'drawing' || b.stage === 'mending';
  return (
    <div ref={root} className={`bae-board${lay.stack ? ' is-stack' : ''}`} data-stage={b.stage}>
      <header className="bae-board-head">
        <h3 className="bae-board-title">{b.title}</h3>
        <p className="bae-board-sub">{b.kindLabel !== b.title ? <span>{b.kindLabel}</span> : null}<time>{b.when}</time></p>
        {busy ? (
          <div className="bae-board-busy">
            {a.onFold ? <button type="button" className="bae-btn bae-btn-ghost bae-btn-s" title="한 줄로 접어 두고 다른 일을 해요" onClick={a.onFold}><Minimize2 size={14} aria-hidden="true" />작게 보기</button> : null}
            {a.onStop ? <button type="button" className="bae-btn bae-btn-s" onClick={a.onStop}><Square size={12} aria-hidden="true" />그만두기</button> : null}
          </div>
        ) : null}
      </header>
      <div className="bae-board-cols" style={lay.stack ? undefined : { gridTemplateColumns: `${open ? BOARD.MAT : BOARD.FOLD}px ${lay.task}px minmax(0, 1fr)` }}>
        {lay.stack ? [picture, todo, materials] : [materials, todo, picture]}
      </div>
      {b.chain.length && a.onPick ? <MendChain cards={b.chain} onPick={a.onPick} /> : null}
    </div>
  );
}
