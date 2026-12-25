/**
 * 그림 칸 (설계 5.1 · 5.2): 그림 상자(작화지 또는 완성 그림 + 번호 층) → 문구와 시계 → 여기까지 온 그림 → 러프 비춰 보기와 결과 도구.
 * 상자의 크기는 WorkBoard 가 정한다. 그림 위에는 번호 말고 아무것도 얹지 않는다 (문구 · 시계 · 크게 보기는 그림 밖).
 */
import { useState, type Ref } from 'react';
import { CopyPlus, Download, Layers, Maximize2, Rotate3d, ScanEye, Scaling } from 'lucide-react';
import { useMotionPref } from '@/hooks/useMotionPref';
import type { BaeMark } from '@/shared/bae/edit/marks';
import { WaitWords } from '../make/CutPaper';
import { MarkLayer } from '../make/MarkLayer';
import { SHEET, sheetBox } from '../make/sheet/sheetMath';
import { SheetStage } from '../make/sheet/SheetStage';
import type { StripCell } from '../make/strip';
import { benchPrefs } from '../state/benchPrefs';
import { InlineFacts, ResultTools } from './BenchParts';
import type { BaeBenchActions, BaeBookView, BaePictureView, BaeResultToolsView } from './benchTypes';

export interface PictureCardProps {
  p: BaePictureView;
  box: { w: number; h: number };
  boxRef: Ref<HTMLDivElement>;
  book: BaeBookView;
  /** 고쳐 그리는 중이면 이번에 고치는 자리 (보기만) */
  fixed: BaeMark[] | null;
  openId: string | null; hotId: string | null; onOpen(id: string | null): void;
  tools: BaeResultToolsView | null;
  /** PNG 저장을 여기에 두나 (다 그린 직후에는 지금 할 일 칸에 있다) */
  save: boolean;
  a: BaeBenchActions;
}

export function PictureCard({ p, box, boxRef, book, fixed, openId, hotId, onOpen, tools, save, a }: PictureCardProps) {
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
            {fixed ? <MarkLayer aspect={p.aspect} marks={fixed} onChange={() => undefined} drag="lift" readOnly openId={null} onOpen={() => undefined} hotId={hotId} dock={null} />
              : p.canMark && a.onBook ? (
                <MarkLayer aspect={p.aspect} marks={book.marks} onChange={(marks) => a.onBook!({ marks }, marks.length > book.marks.length)} drag={p.waiting ? 'lift' : 'loop'} openId={openId} onOpen={onOpen} hotId={hotId} dock={dock} />
              ) : a.onZoom && !p.waiting ? <button type="button" className="bae-hit" aria-label="그림 크게 보기" onClick={() => a.onZoom!(now.src)} /> : null}
          </SheetStage>
        ) : <div className="bae-pic-none"><p className="bae-empty-text">주문서대로 그린 그림이 여기에 와요.</p></div>}
        {tight ? null : zoom}
      </div>
      <div ref={setDock} />

      <div className="bae-pic-line">
        {p.words.length ? <WaitWords words={p.words} calm={reduce} /> : <InlineFacts facts={p.facts} />}
        {p.clock ? <span className="bae-pic-clock bae-num">{p.clock}</span> : null}
        {a.onBig ? <button type="button" className="bae-btn bae-btn-s bae-tool bae-tool-upscale" title="이 그림을 4K로 키운 그림을 작업판에 올려요" onClick={a.onBig}><Scaling size={14} aria-hidden="true" />4K 그림 열기</button> : null}
        {p.sheets.length > 1 ? <LampButton name={p.under} on={lamp} off={!below} onHold={setLamp} /> : null}
        {tight ? zoom : null}
      </div>
      <div className="bae-pic-low">
        {p.strip.length ? (
          <div className="bae-strip" role="group" aria-label="여기까지 온 그림">
            {p.strip.map((c) => (c.src ? (
              <button key={c.id} type="button" className="bae-strip-cell" aria-pressed={idOf(c) === now?.id} onClick={() => { const id = idOf(c); setShow(!id || id === top?.id ? null : { n: p.sheets.length, id }); }}>
                <span className="bae-strip-pic"><img src={c.src} alt="" draggable={false} /></span><span>{c.label}</span>
              </button>
            ) : <span key={c.id} className="bae-strip-cell is-none"><span className="bae-strip-pic">{c.note}</span><span>{c.label}</span></span>))}
          </div>
        ) : null}
        <div className="bae-pic-acts">
          {tools ? (
            <>
              <ResultTools tools={tools} onNoise={a.onNoise} onLock={a.onLock} onUpscale={a.onUpscale} />
              {a.onLayers ? <button type="button" className="bae-btn bae-btn-s bae-tool bae-tool-layers" title="물건을 찾아 레이어 세 층으로 나누고 PSD로 저장해요" onClick={a.onLayers}><Layers size={14} aria-hidden="true" />레이어로 나누기</button> : null}
              {a.onAngle ? <button type="button" className="bae-btn bae-btn-s bae-tool bae-tool-angle" title="같은 곳을 다른 카메라에서 다시 그려요" onClick={a.onAngle}><Rotate3d size={14} aria-hidden="true" />다른 각도로</button> : null}
              {a.onUseBase ? <button type="button" className="bae-btn bae-btn-s bae-tool bae-tool-same" title="이 그림을 기준 배경 칸에 넣어서, 같은 장소의 다른 컷을 그려요" onClick={a.onUseBase}><CopyPlus size={14} aria-hidden="true" />기준 배경으로 새 컷</button> : null}
              {save && a.onSave ? <button type="button" className="bae-btn bae-btn-s" onClick={a.onSave}><Download size={14} aria-hidden="true" />PNG 저장</button> : null}
            </>
          ) : null}
        </div>
      </div>
      {tools?.note ? <p className="bae-res-note" role="note">{tools.note}</p> : null}
    </div>
  );
}

/** 누르고 있는 동안만 맨 아래 러프가 비친다 (키보드는 Space 를 누르는 동안). */
function LampButton({ name, on, off, onHold }: { name: string; on: boolean; off: boolean; onHold(on: boolean): void }) {
  return (
    <button
      type="button" className="bae-btn bae-btn-s bae-lamp" aria-pressed={on} disabled={off} title="누르고 있는 동안만 비쳐 보여요"
      onPointerDown={(e) => { if (e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); onHold(true); }}
      onPointerUp={() => onHold(false)} onPointerCancel={() => onHold(false)} onLostPointerCapture={() => onHold(false)} onBlur={() => onHold(false)}
      onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) onHold(true); } }}
      onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onHold(false); } }}
    ><ScanEye size={14} aria-hidden="true" />{name} 비춰 보기</button>
  );
}
