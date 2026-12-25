/**
 * 재료 칸의 안 (설계 5.3 '재료'). 지금 재료가 이 그림의 것이면 창 없이 바로 고치고, 아니면 그릴 때의 재료를 보기만 하고 '이 재료로 이어서'.
 * 보여 주기만 한다: 값과 동작은 matView 가 만든다. 가끔 쓰는 것(비율 · 투시 · 부품 자르기 · 그림체 기준)은 '모두 보기'로 재료 창에서.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Info, Loader2, PenLine, Pencil, Plus, X } from 'lucide-react';
import '../windows/bae-windows.css';
import { InlineFacts, MaterialsBlock } from './BenchParts';
import type { BaeBenchActions, BaeBenchView, BaeMatEditView, BaeMatPaneView, BaeMatPicView } from './benchTypes';
import './mat-pane.css';

export function MatPane({ b, a }: { b: BaeBenchView; a: BaeBenchActions }) {
  const { edit, resume, say, onUndo } = b.matPane; const box = useRef<HTMLDivElement>(null);
  // 누른 단추가 사라지므로 이어받은 · 되돌린 뒤에는 그 자리에 새로 나온 단추로 포커스를 옮긴다
  const went = useRef(false); const on = !!edit;
  useEffect(() => { if (!went.current) return; went.current = false; box.current?.querySelector<HTMLElement>('.bae-mp-undo, .bae-mp-resume')?.focus({ preventScroll: true }); }, [on]);
  const go = (act: () => void) => () => { went.current = true; act(); };
  return (
    <div ref={box} className="bae-mp">
      {edit ? <MatEdit v={edit} onUndo={onUndo ? go(onUndo) : null} /> : (
        <>
          {b.matAct && a.onEditMat && !resume ? <button type="button" className="bae-btn bae-btn-s bae-btn-block bae-btn-center" onClick={a.onEditMat}><Pencil size={14} aria-hidden="true" />{b.matAct}</button> : null}
          {resume || say ? <Resume key={b.id} say={say} r={resume} onGo={go} /> : null}
          <MaterialsBlock mat={b.mat} onOpenStyle={a.onOpenStyle} big />
        </>
      )}
    </div>
  );
}

/** 그릴 때의 재료로 이어서 하기. 아직 그리지 않은 것이 있으면 그 자리에서 한 번 묻는다. */
function Resume({ say, r, onGo }: { say: string; r: BaeMatPaneView['resume']; onGo(act: () => void): () => void }) {
  const [asking, setAsking] = useState(false); const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (asking) yes.current?.focus({ preventScroll: true }); }, [asking]);
  if (!r) return <p className="bae-hint bae-mp-say">{say}</p>;
  if (asking && r.ask) {
    return (
      <div className="bae-mp-ask" role="group" aria-label="지금 재료를 바꿀까요">
        <p className="bae-op-status is-warn" role="alert"><AlertTriangle size={14} aria-hidden="true" /><span>{r.ask}</span></p>
        <div className="bae-sec-acts">
          <button ref={yes} type="button" className="bae-btn bae-btn-tint bae-btn-s bae-mp-resume" disabled={r.busy} onClick={onGo(r.onGo)}>{r.busy ? <Loader2 size={14} className="bae-spin" aria-hidden="true" /> : null}바꾸기</button>
          <button type="button" className="bae-btn bae-btn-s" onClick={() => setAsking(false)}>그대로 두기</button>
        </div>
      </div>
    );
  }
  return (
    <div className="bae-mp-ask">
      <button type="button" className="bae-btn bae-btn-s bae-btn-block bae-btn-center bae-mp-resume" disabled={r.busy} onClick={() => { if (r.ask) setAsking(true); else onGo(r.onGo)(); }}>
        {r.busy ? <Loader2 size={14} className="bae-spin" aria-hidden="true" /> : <Pencil size={14} aria-hidden="true" />}이 재료로 이어서
      </button>
      <p className="bae-hint">{say} 이어서 하면 여기서 바로 고칠 수 있어요.</p>
    </div>
  );
}

function MatEdit({ v, onUndo }: { v: BaeMatEditView; onUndo: (() => void) | null }) {
  const id = useId();
  return (
    <>
      {onUndo ? <p className="bae-op-status is-info bae-mp-told" role="status"><Info size={14} aria-hidden="true" /><span>이 그림의 재료로 바꿨어요. <button type="button" className="bae-link bae-mp-undo" onClick={onUndo}>되돌리기</button></span></p> : null}
      <button type="button" className="bae-mp-rough" title="그림판에서 고치기" onClick={v.rough.onOpen}>
        <span className="bae-mrough-pic">{v.rough.src ? <img src={v.rough.src} alt="지금 러프" /> : <span className="bae-mp-bare">러프가 비어 있어요</span>}</span>
        <span className="bae-mp-cap"><span className="bae-mname">러프</span>{v.rough.sub ? <span className="bae-msub">{v.rough.sub}</span> : null}<span className="bae-mp-open"><PenLine size={12} aria-hidden="true" />{v.rough.src ? '고치기' : '그리기'}</span></span>
      </button>

      <Group name="참고 그림" count={`${v.refs.length}/${v.refMax}`} full={v.refs.length >= v.refMax} onFiles={v.onAddRefs}>
        {v.refs.map((r) => (
          <Pic key={r.id} r={r} hint="참고할 점" onNote={(t) => v.onRefNote(r.id, t)} onRemove={() => v.onRemoveRef(r.id)} onOpen={() => v.onEditRef(r.id)}>
            {r.fresh ? <span className="bae-mp-tag">이번에 보내요</span> : null}
          </Pic>
        ))}
      </Group>

      {v.bases.length || v.lost ? (
        <Group name="기준 배경" count={`${v.bases.length}/${v.baseMax}`} full={v.bases.length >= v.baseMax} onFiles={v.onAddBases} label={v.lost ? '고르기' : undefined}
          extra={v.lost ? <button type="button" className="bae-btn bae-btn-ghost bae-btn-s" onClick={v.onDropLost}>빼기</button> : null}>
          {v.lost ? <li><p className="bae-op-status is-warn" role="status"><AlertTriangle size={14} aria-hidden="true" /><span>기준 배경을 다시 골라 주세요. 부품으로 잘라 쓴 것은 되살릴 수 없어요.</span></p></li> : null}
          {v.bases.map((r) => (
            <Pic key={r.id} r={r} hint="예) 소파 쪽" onNote={(t) => v.onBaseNote(r.id, t)} onRemove={() => v.onRemoveBase(r.id)}>
              {r.parts ? <span className="bae-mp-tag">부품 {r.parts}개</span> : null}
            </Pic>
          ))}
        </Group>
      ) : null}

      <div className="bae-mp-field">
        <label className="bae-label" htmlFor={`${id}n`}>장소 이름</label>
        <input id={`${id}n`} className="bae-input" value={v.placeName} maxLength={40} placeholder="예) 편의점 앞, 거실" title="기록에서 같은 곳끼리 모아 볼 때 써요" onChange={(e) => v.onPlaceName(e.target.value)} onBlur={v.onPlaceNameDone}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }} />
      </div>
      <div className="bae-mp-field">
        <span className="bae-label" id={`${id}p`}>실내 · 실외</span>
        <div className="bae-seg bae-seg-fill" role="group" aria-labelledby={`${id}p`}>
          {v.places.map((p) => <button key={p.id} type="button" className="bae-btn bae-btn-s" aria-pressed={v.place === p.id} onClick={() => v.onPlace(p.id)}>{p.label}</button>)}
        </div>
      </div>
      <div className="bae-mp-field">
        <span className="bae-label" id={`${id}t`}>시간대</span>
        <div className="bae-mp-times" role="group" aria-labelledby={`${id}t`}>
          {v.times.map((t) => (
            <button key={t.id} type="button" className="bae-mp-time" aria-pressed={v.time === t.id} onClick={() => v.onTime(t.id)}><span className={`bae-mp-sky${t.flat ? ' is-flat' : ''}`} style={{ backgroundColor: t.sky }} aria-hidden="true" />{t.label}</button>
          ))}
        </div>
        {v.timeSay ? <p className="bae-hint" role="status">{v.timeSay}</p> : null}
      </div>
      <div className="bae-mp-field">
        <label className="bae-label" htmlFor={`${id}d`}>설명</label>
        <textarea id={`${id}d`} className="bae-textarea" rows={4} value={v.request} placeholder="어떤 곳인지, 무엇이 어디에 있는지" onChange={(e) => v.onRequest(e.target.value)} />
      </div>
      <div className="bae-mp-all">
        <button type="button" className="bae-btn bae-btn-s bae-btn-block bae-btn-center" title="비율 · 투시 · 부품 자르기 · 그림체 기준은 재료 창에서 고쳐요" onClick={v.onAll}>모두 보기</button>
        <InlineFacts facts={v.facts} />
      </div>
    </>
  );
}

/** 그림 묶음 한 토막: 이름 · 장수 · 넣기, 그 아래 그림마다 한 줄 */
function Group({ name, count, full, onFiles, label = '넣기', extra, children }: { name: string; count: string; full: boolean; onFiles(files: File[]): void; label?: string; extra?: ReactNode; children: ReactNode }) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <section className="bae-mgroup" aria-label={name}>
      <div className="bae-mhead">
        <p className="bae-mhead-name">{name}</p><span className="bae-mcount bae-num">{count}</span>
        <button type="button" className="bae-btn bae-btn-ghost bae-btn-s bae-push" disabled={full} aria-label={`${name} ${label}`} onClick={() => file.current?.click()}><Plus size={14} aria-hidden="true" />{label}</button>
        {extra}
        <input ref={file} className="bae-vh" type="file" accept="image/*" multiple tabIndex={-1} aria-hidden="true" onChange={(e) => { const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith('image/')); e.target.value = ''; if (files.length) onFiles(files); }} />
      </div>
      <ul className="bae-mp-pics">{children}</ul>
    </section>
  );
}
function Pic({ r, hint, onNote, onRemove, onOpen, children }: { r: BaeMatPicView; hint: string; onNote(t: string): void; onRemove(): void; onOpen?(): void; children?: ReactNode }) {
  const img = <img src={r.src} alt={onOpen ? '' : r.alt} draggable={false} />;
  return (
    <li className="bae-mp-pic">
      {onOpen ? <button type="button" className="bae-mthumb bae-mp-thumb" aria-label={`${r.alt} 고치기`} title="눌러서 그림 고치기" onClick={onOpen}>{img}</button> : <span className="bae-mthumb bae-mp-thumb">{img}</span>}
      <span className="bae-mp-note"><input className="bae-minput" value={r.note} placeholder={hint} aria-label={`${r.alt} 메모`} onChange={(e) => onNote(e.target.value)} />{children}</span>
      <button type="button" className="bae-ib" aria-label={`${r.alt} 빼기`} title="빼기" onClick={onRemove}><X size={14} aria-hidden="true" /></button>
    </li>
  );
}
