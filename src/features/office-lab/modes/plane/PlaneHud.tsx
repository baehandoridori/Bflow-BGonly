import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LabHudProps } from '../labModeEntry.ts';
import { PAD_H, PAD_W } from './planePaper.ts';
import type { PlaneDue, PlaneHudState, PlaneReading } from './planeMode.ts';

const INKS = ['#2b2b3a', '#e2574c', '#3f7fd6', '#3aa36f', '#f0a830', '#b28cff'];
const DUES: Array<[PlaneDue, string]> = [['now', '지금'], ['1m', '1분 뒤'], ['5m', '5분 뒤'], ['at', '직접']];

/** 종이비행기의 오른쪽 위 판: 쪽지 쓰기 · 낙서 · 받는 사람 · 도착 시각 · 접어서 날리기, 날아오는 것과 도착한 것. */
export function PlaneHud({ state, send }: LabHudProps<PlaneHudState>) {
  const padHost = useRef<HTMLDivElement>(null);
  const ink = useRef<string | null>(INKS[0]);
  const drawing = useRef(false);
  const [memo, setMemo] = useState('');
  const [to, setTo] = useState('아무나');
  const [due, setDue] = useState<PlaneDue>('now');
  const [at, setAt] = useState('');
  const [pen, setPen] = useState<string | null>(INKS[0]);
  const pad = state?.pad;
  const sent = state?.sent ?? 0;

  useEffect(() => { setMemo(''); }, [sent]);

  useEffect(() => {
    const host = padHost.current;
    if (!host || !pad) return;
    pad.className = 'lab-pad-canvas';
    pad.style.background = '#f6f1e3';
    host.appendChild(pad);
    const g = pad.getContext('2d');
    let last: [number, number] | null = null;
    const dot = (event: PointerEvent) => {
      const rect = pad.getBoundingClientRect();
      const x = Math.floor((event.clientX - rect.left) / rect.width * PAD_W), y = Math.floor((event.clientY - rect.top) / rect.height * PAD_H);
      if (!g) return;
      // 빠르게 그어도 끊기지 않게 지난 점과 이어 찍는다.
      const from = last ?? [x, y];
      const steps = Math.max(Math.abs(x - from[0]), Math.abs(y - from[1]), 1);
      for (let i = 0; i <= steps; i++) {
        const px = Math.round(from[0] + (x - from[0]) * i / steps), py = Math.round(from[1] + (y - from[1]) * i / steps);
        if (px < 0 || py < 0 || px >= PAD_W || py >= PAD_H) continue;
        if (ink.current) { g.fillStyle = ink.current; g.fillRect(px, py, 1, 1); } else g.clearRect(px - 1, py - 1, 3, 3);
      }
      last = [x, y];
      send('pad');
    };
    const down = (event: PointerEvent) => { drawing.current = true; last = null; pad.setPointerCapture(event.pointerId); dot(event); };
    const move = (event: PointerEvent) => { if (drawing.current) dot(event); };
    const up = () => { drawing.current = false; last = null; };
    pad.addEventListener('pointerdown', down);
    pad.addEventListener('pointermove', move);
    pad.addEventListener('pointerup', up);
    pad.addEventListener('pointercancel', up);
    return () => {
      pad.removeEventListener('pointerdown', down);
      pad.removeEventListener('pointermove', move);
      pad.removeEventListener('pointerup', up);
      pad.removeEventListener('pointercancel', up);
      pad.remove();
    };
  }, [pad, send]);

  if (!state) return null;
  const ready = !state.busy && (memo.trim().length > 0 || state.padDirty) && (due !== 'at' || /^\d{1,2}:\d{2}$/.test(at));
  const host = typeof document !== 'undefined' ? document.querySelector('.lab-view') : null;

  return (
    <div className="lab-panel">
      <div className="lab-row"><strong>쪽지 쓰기</strong><span className="lab-label">{memo.length}/80</span></div>
      <textarea className="lab-input" rows={3} maxLength={80} value={memo} placeholder="하고 싶은 말을 적어요" onChange={(e) => setMemo(e.target.value)} aria-label="쪽지 글" />
      <div className="lab-row"><span className="lab-label">낙서</span><button type="button" className="lab-link" onClick={() => send('pad-clear')}>지우기</button></div>
      <div className="lab-pad" ref={padHost} />
      <div className="lab-inks">
        {INKS.map((color) => (
          <button key={color} type="button" className="lab-ink" style={{ background: color, outline: pen === color ? '2px solid rgb(var(--color-accent))' : undefined }} aria-label={`색 ${color}`}
            onClick={() => { ink.current = color; setPen(color); }} />
        ))}
        <button type="button" className="lab-chip" aria-pressed={pen === null} onClick={() => { ink.current = null; setPen(null); }}>지우개</button>
      </div>
      <div className="lab-row">
        <span className="lab-label">받는 사람</span>
        <input className="lab-input" style={{ width: 150 }} maxLength={20} value={to} onChange={(e) => setTo(e.target.value)} aria-label="받는 사람" />
      </div>
      <span className="lab-label">언제 도착할까요</span>
      <div className="lab-chips">
        {DUES.map(([id, name]) => (
          <button key={id} type="button" className="lab-chip" aria-pressed={due === id} onClick={() => setDue(id)}>{name}</button>
        ))}
      </div>
      {due === 'at' && <input className="lab-input" type="time" value={at} onChange={(e) => setAt(e.target.value)} aria-label="도착 시각" />}
      {/* 날리기는 테라스에서만(한솔 2026-12-19). 쪽지는 어디서나 쓰고, 테라스에 나가면 단추가 켜진다. */}
      <button type="button" className="lab-chip" style={{ padding: '7px 12px', fontWeight: 600 }} disabled={!ready || !state.onTerrace}
        onClick={() => send('throw', { memo, to, due, at })}>
        {state.busy ? '접는 중…' : '접어서 날리기'}
      </button>
      {!state.onTerrace && (
        <p className="lab-text">{state.terrace ? '종이비행기는 테라스에서만 날릴 수 있어요.' : '종이비행기는 테라스에서만 날릴 수 있어요. 이 사무실에는 아직 테라스가 없어요.'}</p>
      )}
      {state.terrace && (
        <div className="lab-chips">
          <button type="button" className="lab-chip" onClick={() => send('terrace', !state.onTerrace)}>{state.onTerrace ? '사무실로 들어가기' : '테라스로 나가기'}</button>
        </div>
      )}

      <div className="lab-sep" />
      <p className="lab-text">
        {state.pending ? `하늘을 나는 중 ${state.pending}개 · 다음 도착 ${state.next ?? ''}` : '날아오는 비행기가 없어요.'}
      </p>
      <div className="lab-row"><strong>도착한 종이비행기</strong><span className="lab-label">{state.arrived.length}개</span></div>
      {state.arrived.length === 0 && <p className="lab-text">아직 없어요. 가끔 시험용 동료도 날려 보내요.</p>}
      {state.arrived.map((item) => (
        <div key={item.id} style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '6px 8px', borderRadius: 8, border: '1px solid rgb(var(--color-bg-border))', opacity: item.read ? 0.75 : 1 }}>
          <div className="lab-row">
            <span>{item.read ? '' : '● '}{item.from}</span>
            <span className="lab-label">{item.when}</span>
          </div>
          {item.memo && <span className="lab-label" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.read ? item.memo : '접힌 채로 와 있어요'}</span>}
          <div className="lab-chips">
            <button type="button" className="lab-chip" onClick={() => send('goto', item.id)}>{item.here ? '가서 펼치기' : '테라스로 가서 펼치기'}</button>
            <button type="button" className="lab-chip" onClick={() => send('clear', item.id)}>치우기</button>
          </div>
        </div>
      ))}
      <button type="button" className="lab-link" style={{ alignSelf: 'flex-start' }} onClick={() => send('test')}>시험용 동료에게 하나 보내 달라고 하기</button>
      {state.reading && host && createPortal(<PlaneCard reading={state.reading} send={send} />, host)}
    </div>
  );
}

/** 펼친 쪽지. */
function PlaneCard({ reading, send }: { reading: PlaneReading; send: LabHudProps<PlaneHudState>['send'] }) {
  return (
    <div className="lab-dialog" role="dialog" aria-label="펼친 종이비행기" style={{ width: 'min(360px, calc(100% - 32px))' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 10, background: '#f6f1e3', color: '#2b2b3a',
        backgroundImage: 'repeating-linear-gradient(transparent 0 23px, #dfe6f2 23px 24px)' }}>
        {reading.doodle && <img src={reading.doodle} alt="낙서" style={{ width: '100%', aspectRatio: '3 / 2', imageRendering: 'pixelated', borderRadius: 4 }} />}
        {reading.memo && <p style={{ margin: 0, fontSize: 15, lineHeight: '24px', whiteSpace: 'pre-wrap', wordBreak: 'keep-all' }}>{reading.memo}</p>}
        <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 10px', fontSize: 12, color: '#5a5f76' }}>
          <span>보낸 사람</span><span>{reading.from}{reading.test ? ' (시험용)' : ''}</span>
          <span>받는 사람</span><span>{reading.to}</span>
          <span>보낸 시각</span><span>{reading.sent}</span>
          <span>도착 시각</span><span>{reading.arrived}</span>
        </div>
      </div>
      <div className="lab-chips" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="lab-chip" onClick={() => send('clear', reading.id)}>치우기</button>
        <button type="button" className="lab-chip" aria-pressed onClick={() => send('close')} autoFocus>닫기</button>
      </div>
    </div>
  );
}
