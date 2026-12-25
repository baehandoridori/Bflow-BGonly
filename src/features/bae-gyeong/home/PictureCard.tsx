/**
 * 그림 칸 (설계 5.1 · 5.2 · 5.3): 그림 상자(작화지 또는 완성 그림 + 번호 층이나 보는 법) → 문구와 시계, 다 그린 뒤에는 보는 법 넷 → 여기까지 온 그림과 그 보는 법의 말 · 더 하기.
 * 상자의 크기는 WorkBoard 가 정한다. 그림 위에는 번호와 고른 보는 법 말고 아무것도 얹지 않는다 (문구 · 시계 · 크게 보기는 그림 밖).
 */
import { useEffect, useId, useRef, useState, type Ref } from 'react';
import { ChevronDown, Download, Maximize2, ScanEye } from 'lucide-react';
import { useMotionPref } from '@/hooks/useMotionPref';
import type { BaeMark } from '@/shared/bae/edit/marks';
import { WaitWords } from '../make/CutPaper';
import { MarkLayer } from '../make/MarkLayer';
import { SHEET, sheetBox } from '../make/sheet/sheetMath';
import { SheetStage } from '../make/sheet/SheetStage';
import type { StripCell } from '../make/strip';
import { benchPrefs } from '../state/benchPrefs';
import { InlineFacts } from './BenchParts';
import type { BenchStage } from './benchStage';
import type { BaeBenchActions, BaeBookView, BaeLooksView, BaePictureView, BaeResultToolsView } from './benchTypes';
import { HoldButton } from './HoldButton';
import { LookBar } from './LookBar';
import { CompareView } from './looks/CompareView';
import { DiffView, useDiff } from './looks/DiffView';
import { lookWords, type BaeLook } from './looks/looks';
import { ROUGH_PEN, RoughKnobs, RoughView } from './looks/RoughView';
import type { BaeSavesView } from '../make/exportPictures';
import { moreItems, saveItems } from './menuItems';
import { PictureMenu } from './PictureMenu';
import './looks/looks.css';

export interface PictureCardProps {
  p: BaePictureView;
  looks: BaeLooksView;
  stage: BenchStage;
  box: { w: number; h: number };
  boxRef: Ref<HTMLDivElement>;
  book: BaeBookView;
  /** 고쳐 그리는 중이면 이번에 고치는 자리 (보기만) */
  fixed: BaeMark[] | null;
  openId: string | null; hotId: string | null; onOpen(id: string | null): void;
  tools: BaeResultToolsView | null; saves: BaeSavesView | null;
  /** 바로 고칠 수 없는 그림을 눌렀을 때 (4K 그림: 키우기 전 그림을 고칠지 묻는 자리로). 없으면 크게 보기 */
  onAsk?: () => void;
  a: BaeBenchActions;
}
/** 다 고친 그림은 종이가 내려앉고 조금 뒤에 앞뒤 비교로 넘어간다 */
const COMPARE_AFTER_MS = SHEET.DROP_MS + 280;

export function PictureCard({ p, looks, stage, box, boxRef, book, fixed, openId, hotId, onOpen, tools, saves, onAsk, a }: PictureCardProps) {
  const { reduce } = useMotionPref();
  const [still] = useState(p.still);   // 그리는 동안 들어온 화면은 다 그린 뒤에도 작화지 그대로 (마지막 장이 내려오게)
  const [hint] = useState(() => !benchPrefs.get('lifted'));
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const [lamp, setLamp] = useState(false);
  // 띠에서 고른 장. 새 장이 오면 맨 위로 돌아온다
  const [show, setShow] = useState<{ n: number; id: string } | null>(null);
  const top = p.sheets[p.sheets.length - 1]; const picked = show?.n === p.sheets.length ? p.sheets.find((s) => s.id === show.id) : undefined; const now = picked ?? top;
  const idOf = (c: StripCell) => p.sheets.find((s) => s.src === c.src)?.id;
  const below = !!now && now.id !== p.sheets[0].id;   // 밑에 비춰 볼 그림이 있다

  // ── 보는 법: 막 고친 그림은 앞뒤 비교로 열리고, 고치기로 넘어가면 다시 그림으로 ──
  const { canDiff } = lookWords(looks.before);   // 앞 그림이 고치기 전 그림이다 (다른 각도의 밑그림이 아니라)
  const bar = !!tools && !p.waiting; const [look, setLook] = useState<BaeLook>(() => (still && stage === 'done' && canDiff ? 'compare' : 'fix'));
  const at: BaeLook = !bar || (look === 'rough' ? !looks.under : look === 'diff' ? !canDiff : look === 'compare' && !looks.before) ? 'fix' : look;
  const mended = bar && !still && stage === 'done' && canDiff; const touched = useRef(false);
  useEffect(() => {
    if (!mended || touched.current) return undefined;
    const t = window.setTimeout(() => { touched.current = true; setLook('compare'); }, reduce ? 0 : COMPARE_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [mended, reduce]);
  const reviewing = stage === 'reviewing';
  useEffect(() => { if (stage === 'fixing' || reviewing) { touched.current = true; setLook('fix'); } }, [stage, reviewing]);
  useEffect(() => { if (p.tint) { touched.current = true; setLook('fix'); } }, [p.tint]);   // 바꾼 시간대의 색은 '고치기'에서만 얹힌다
  const turn = (l: BaeLook) => { touched.current = true; setLook(l); setShow(null); if (l !== 'fix') onOpen(null); };
  const [pen, setPen] = useState(ROUGH_PEN); const diff = useDiff(at === 'diff', looks, top?.src ?? null, p.id);
  // 띠 자리에 펼치는 메뉴는 하나뿐: '더 하기' 아니면 저장의 '다른 모양'
  const [menu, setMenu] = useState<'more' | 'save' | null>(null); const menuId = useId(); const from = useRef<HTMLButtonElement | null>(null);
  const shut = () => { setMenu(null); from.current?.focus({ preventScroll: true }); };
  const items = bar && tools ? moreItems(tools, a, !!looks.share) : []; const canSave = bar && !!a.onSave && stage !== 'done'; const shapes = canSave && saves && a.onSaveAs ? saveItems(saves, (k) => { shut(); a.onSaveAs!(k); }) : [];
  const list = menu === 'more' ? items : menu === 'save' ? shapes : []; const open = !!list.length;
  const turner = (which: 'more' | 'save', name: string) => <button type="button" className="bae-btn bae-btn-s bae-more-btn" aria-expanded={open && menu === which} aria-controls={menuId} onClick={(e) => { from.current = e.currentTarget; setMenu(menu === which ? null : which); }}>{name}<ChevronDown size={14} aria-hidden="true" /></button>;

  const band = box.w * (SHEET.PAD.t / sheetBox(1 / p.aspect).w); const tight = band < 30; const zoomH = Math.min(32, band - 6);
  // 그림 위쪽 여백에 두고, 그림이 작아 여백이 모자라면 그림 아래 줄로 내린다
  const zoom = now && a.onZoom ? (
    <button type="button" className={`bae-btn bae-btn-s${tight ? '' : ' bae-pic-zoom'}`} title="지금 보이는 그림을 크게 봐요 (휠로 확대, 끌어서 옮기기)" style={tight ? undefined : { height: zoomH, top: (band - zoomH) / 2 }} onClick={() => a.onZoom!(now.src)}>
      <Maximize2 size={14} aria-hidden="true" />크게 보기
    </button>
  ) : null;

  return (
    <div className="bae-pic">
      <div ref={boxRef} className="bae-pic-box" style={{ width: box.w, height: box.h }}>
        {now ? (
          <SheetStage
            aspect={p.aspect} sheets={p.sheets} show={now.id} lamp={lamp && below} liftable={p.waiting} still={still} hint={hint} label={p.alt}
            onLifted={() => benchPrefs.set('lifted', true)}
          >
            {p.tint && at === 'fix' && now.id === top?.id ? <div className={`bae-tint is-${p.tint}`} aria-hidden="true" /> : null}
            {at === 'compare' ? <CompareView was={looks.before!} /> : at === 'rough' ? <RoughView v={looks.under!} pen={pen} /> : at === 'diff' ? <DiffView d={diff} />
              : fixed ? <MarkLayer aspect={p.aspect} marks={fixed} ink={p.ink} onChange={() => undefined} drag="lift" readOnly openId={null} onOpen={() => undefined} hotId={hotId} dock={null} />
              : p.canMark && a.onBook ? (
                <MarkLayer aspect={p.aspect} marks={book.marks} ink={book.ink} onInk={a.onInk} onChange={(marks) => a.onBook!({ marks }, marks.length > book.marks.length)} drag={p.waiting ? 'lift' : 'loop'} ask={reviewing ? 'review' : 'fix'} openId={openId} onOpen={onOpen} hotId={hotId} dock={dock} />
              ) : onAsk ? <button type="button" className="bae-hit" aria-label="이 그림 고치기" onClick={onAsk} />
              : a.onZoom && !p.waiting ? <button type="button" className="bae-hit" aria-label="그림 크게 보기" onClick={() => a.onZoom!(now.src)} /> : null}
          </SheetStage>
        ) : <div className="bae-pic-none"><p className="bae-empty-text">주문서대로 그린 그림이 여기에 와요.</p></div>}
        {tight ? null : zoom}
      </div>
      <div ref={setDock} />

      <div className="bae-pic-line">
        {bar ? <LookBar look={at} onLook={turn} v={looks} canMark={p.canMark && !!a.onBook} review={reviewing} /> : p.words.length ? <WaitWords words={p.words} calm={reduce} /> : <InlineFacts facts={p.facts} />}
        {bar || !p.clock ? null : <span className="bae-pic-clock bae-num">{p.clock}</span>}
        {!bar && p.sheets.length > 1 ? <HoldButton on={lamp} off={!below} title="누르고 있는 동안만 비쳐 보여요" onHold={setLamp}><ScanEye size={14} aria-hidden="true" />{p.under} 비춰 보기</HoldButton> : null}
        {tight ? zoom : null}
        {canSave ? <button type="button" className="bae-btn bae-btn-s" title="원래 크기 그대로 저장해요" onClick={a.onSave}><Download size={14} aria-hidden="true" />PNG 저장</button> : null}
        {shapes.length ? turner('save', '다른 모양') : null}
        {items.length ? turner('more', '더 하기') : null}
      </div>
      <div className="bae-pic-low">
        {open ? <PictureMenu key={menu} id={menuId} label={menu === 'save' ? '다른 모양으로 저장' : undefined} items={list} onClose={shut} /> : p.strip.length ? (
          <div className="bae-strip" role="group" aria-label="여기까지 온 그림">
            {p.strip.map((c) => (c.src ? (
              <button key={c.id} type="button" className="bae-strip-cell" aria-pressed={idOf(c) === now?.id} onClick={() => { const id = idOf(c); if (bar) turn('fix'); setShow(!id || id === top?.id ? null : { n: p.sheets.length, id }); }}>
                <span className="bae-strip-pic"><img src={c.src} alt="" draggable={false} /></span><span>{c.label}</span>
              </button>
            ) : <span key={c.id} className="bae-strip-cell is-none"><span className="bae-strip-pic">{c.note}</span><span>{c.label}</span></span>))}
          </div>
        ) : null}
        {bar && !open ? (
          <div className="bae-pic-say">
            {at === 'compare' ? <p className="bae-hint">{lookWords(looks.before).compare}.</p> : at === 'rough' ? <RoughKnobs v={looks.under!} pen={pen} onPen={setPen} />
              : at === 'diff' ? <p className="bae-hint bae-num" role="status">{diff.say}</p>
              : <>{p.words.length ? <WaitWords words={p.words} calm={reduce} /> : null}<InlineFacts facts={p.facts} />{p.clock ? <span className="bae-pic-clock bae-num">{p.clock}</span> : null}</>}
          </div>
        ) : null}
      </div>
      {tools?.note ? <p className="bae-res-note" role="note">{tools.note}</p> : null}
    </div>
  );
}
