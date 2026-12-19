import { useEffect, useRef } from 'react';
import type { LabHudProps } from '../labModeEntry.ts';
import { LIGHT_PAD_H, LIGHT_PAD_W } from './lightMode.ts';
import type { LightHudState } from './lightMode.ts';

const INKS = ['#000000', '#ffffff', '#ff4d6d', '#ffd36a', '#5ad1a0', '#6aa8ff', '#b28cff'];

/** 빛 놀이의 오른쪽 위 판: 손전등 · 프로젝터 그림판 · 무대 조명(시각 · 형광등 · 도트 단계는 위쪽 줄에). */
export function LightHud({ state, send }: LabHudProps<LightHudState>) {
  const padHost = useRef<HTMLDivElement>(null);
  const ink = useRef(INKS[0]);
  const drawing = useRef(false);
  const pad = state?.pad;

  useEffect(() => {
    const host = padHost.current;
    if (!host || !pad) return;
    pad.className = 'lab-pad-canvas';
    host.appendChild(pad);
    const g = pad.getContext('2d');
    const dot = (event: PointerEvent) => {
      const rect = pad.getBoundingClientRect();
      const x = Math.floor((event.clientX - rect.left) / rect.width * LIGHT_PAD_W), y = Math.floor((event.clientY - rect.top) / rect.height * LIGHT_PAD_H);
      if (!g || x < 0 || y < 0 || x >= LIGHT_PAD_W || y >= LIGHT_PAD_H) return;
      g.fillStyle = ink.current;
      g.fillRect(x, y, 1, 1);
      send('pad');
    };
    const down = (event: PointerEvent) => { drawing.current = true; pad.setPointerCapture(event.pointerId); dot(event); };
    const move = (event: PointerEvent) => { if (drawing.current) dot(event); };
    const up = () => { drawing.current = false; };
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
  return (
    <div className="lab-panel">
      <div className="lab-chips">
        <button type="button" className="lab-chip" aria-pressed={state.flashlight} onClick={() => send('flashlight', !state.flashlight)}>손전등 F</button>
        <button type="button" className="lab-chip" aria-pressed={state.projector} onClick={() => send('projector', !state.projector)}>프로젝터 P</button>
        <button type="button" className="lab-chip" aria-pressed={state.stage} onClick={() => send('stage', !state.stage)}>무대 조명</button>
        <button type="button" className="lab-chip" aria-pressed={state.puppets} onClick={() => send('puppets', !state.puppets)}>그림자 배우</button>
      </div>
      <div className="lab-row">
        <span className="lab-label">빛 폭</span>
        <input className="lab-range" type="range" min={0} max={1} step={0.02} value={state.beam} onChange={(e) => send('beam', Number(e.target.value))} aria-label="손전등 빛 폭" />
      </div>
      <div className="lab-sep" />
      <div className="lab-row"><span className="lab-label">프로젝터 그림판</span><button type="button" className="lab-link" onClick={() => send('pad-clear')}>지우기</button></div>
      <div className="lab-pad" ref={padHost} />
      <div className="lab-inks">
        {INKS.map((color) => (
          <button key={color} type="button" className="lab-ink" style={{ background: color }} aria-label={`색 ${color}`} onClick={() => { ink.current = color; }} />
        ))}
      </div>
    </div>
  );
}
