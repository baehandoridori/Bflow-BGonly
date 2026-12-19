import type { LabHudProps } from '../labModeEntry.ts';
import { fireCells as size } from './fireMode.ts';
import type { FireHudState } from './fireMode.ts';

/** 방구 점화의 오른쪽 위 판: 불의 크기 기록 · 내 방의 공기(사무실과 같은 단계) · 단추. */
export function FireHud({ state, send }: LabHudProps<FireHudState>) {
  if (!state) return null;
  return (
    <div className="lab-panel">
      <div className="lab-row">
        <span className="lab-label">{state.burning ? '불붙는 중!' : '방금 불의 넓이'}</span>
        <strong className="lab-big">{size(state.last)}칸</strong>
      </div>
      <div className="lab-row"><span className="lab-label">가장 큰 불</span><strong>{size(state.best)}칸</strong></div>
      <div className="lab-row"><span className="lab-label">터뜨린 횟수</span><strong>{state.total}번</strong></div>
      <div className="lab-sep" />
      <div className="lab-row"><span className="lab-label">공기 · {state.airName}</span><strong>{state.air}%</strong></div>
      <div className="lab-meter"><i style={{ transform: `scaleX(${state.air / 100})` }} /></div>
      <div className="lab-chips">
        <button type="button" className="lab-chip" onClick={() => send('fart')}>방구 <kbd>G</kbd></button>
        <button type="button" className="lab-chip" aria-pressed={state.lighter} disabled={state.noFire} onClick={() => send('lighter')}>라이터 <kbd>L</kbd></button>
        <button type="button" className="lab-chip" aria-pressed={state.pals} onClick={() => send('pals', !state.pals)}>동료 방구</button>
        <button type="button" className="lab-chip" aria-pressed={state.venting} disabled={state.vents === 0} onClick={() => send('vents')}>
          {state.vents === 0 ? '창문 없음' : state.venting ? '창문 닫기' : '창문 열기'}
        </button>
        <button type="button" className="lab-chip" onClick={() => send('clear')}>가스 비우기</button>
      </div>
      <p className="lab-text">
        방구는 사무실 방구 그대로예요(같은 양 · 색 · 퍼지는 빠르기). 몇 번 뀌어 가스를 모은 뒤 그 안에서 라이터를 켜 보세요 — 가스가 넓게
        이어져 있을수록 불이 크게 번지고, 불길 위에 있던 사람은 튀어 올라요. 공기가 100% 가 되면 방 안의 모두가 2초 쓰러져요.
      </p>
      {state.noFire && <p className="lab-text">이 버전의 방구 계산은 불을 붙일 수 없어 방구만 돼요.</p>}
    </div>
  );
}
