import type { LabHudProps } from '../labModeEntry.ts';
import { SEEK_GHOST_KINDS, SEEK_GHOST_NAMES } from './seekHaunt.ts';
import type { SeekHudState } from './seekMode.ts';
import { SEEK_SCARES, SEEK_SCARE_NAMES } from './seekScares.ts';

/** 숨바꼭질의 오른쪽 위 판: 배터리 · 남은 시간 · 찾은 수 · 빛 폭 · 다시 하기. */
export function SeekHud({ state, send }: LabHudProps<SeekHudState>) {
  if (!state) return null;
  const battery = Math.round(state.battery);
  const low = battery < 20;
  const minutes = Math.floor(state.timeLeft / 60), seconds = Math.floor(state.timeLeft % 60);
  return (
    <div className="lab-panel">
      {state.phase === 'hiding' && <div className="lab-row"><span className="lab-label">동료들이 숨는 중</span><strong className="lab-big">{Math.ceil(state.countdown)}</strong></div>}
      <div className="lab-row">
        <span className="lab-label">찾은 동료</span>
        <strong className="lab-big">{state.found} / {state.total}</strong>
      </div>
      <div className="lab-row">
        <span className="lab-label">남은 시간</span>
        <strong>{minutes}:{String(seconds).padStart(2, '0')}</strong>
      </div>
      <div className="lab-row">
        <span className="lab-label">손전등 배터리</span>
        <strong style={{ color: low ? '#ff6b6b' : undefined }}>{battery}%</strong>
      </div>
      <div className="lab-meter" role="meter" aria-label="손전등 배터리" aria-valuemin={0} aria-valuemax={100} aria-valuenow={battery}>
        <i style={{ transform: `scaleX(${battery / 100})`, background: low ? '#ff6b6b' : undefined }} />
      </div>
      <div className="lab-row">
        <span className="lab-label">빛 폭</span>
        <input className="lab-range" type="range" min={0} max={1} step={0.02} value={state.beam} onChange={(e) => send('beam', Number(e.target.value))} aria-label="손전등 빛 폭" />
      </div>
      <p className="lab-text">좁은 빛은 멀리 세게 비추지만 배터리가 빨리 닳아요. 휠로도 바꿔요.</p>
      <div className="lab-sep" />
      <p className="lab-text">
        손전등을 비추면 진짜 물건은 <b>물건 그림자</b>가, 물건으로 변한 동료는 <b>사람 그림자</b>가 져요. 수상한 물건을 가까이서 누르면 찾기 — 틀리면 배터리가 조금 줄어요.
      </p>
      <p className="lab-text">
        모니터 화면을 가까이서 누르거나 곁에서 <kbd>F</kbd> — 켜고 꺼요. 켜진 모니터 빛에도 그림자가 져요. 가끔 저절로 번쩍이기도 하고요…
      </p>
      {state.result && <p className="lab-text" style={{ color: 'rgb(var(--color-text-primary))' }}>{state.result}</p>}
      <div className="lab-row">
        <span className="lab-label">숨는 사람</span>
        <div className="lab-chips">
          {[3, 4, 5, 6].map((count) => (
            <button key={count} type="button" className="lab-chip" aria-pressed={state.count === count} onClick={() => send('count', count)}>{count}명</button>
          ))}
        </div>
      </div>
      <div className="lab-chips">
        <button type="button" className="lab-chip" onClick={() => send('restart')}>다시 하기 <kbd>N</kbd></button>
        <button type="button" className="lab-chip" aria-pressed={state.sound} onClick={() => send('sound', !state.sound)}>작은 소리 {state.sound ? '켜짐' : '꺼짐'}</button>
        <button type="button" className="lab-chip" aria-pressed={state.scares} onClick={() => send('scares', !state.scares)}>무서운 일 {state.scares ? '켜짐' : '꺼짐'}</button>
      </div>
      <details className="lab-text">
        <summary>바로 보기(시험)</summary>
        <div className="lab-chips">
          {SEEK_SCARES.map((id) => <button key={id} type="button" className="lab-chip" onClick={() => send('scare', id)}>{SEEK_SCARE_NAMES[id]}</button>)}
        </div>
        <div className="lab-chips">
          {SEEK_GHOST_KINDS.map((kind) => <button key={kind} type="button" className="lab-chip" onClick={() => send('ghost', kind)}>{SEEK_GHOST_NAMES[kind]}</button>)}
          <button type="button" className="lab-chip" onClick={() => send('clean')}>자국 지우기</button>
        </div>
      </details>
    </div>
  );
}
