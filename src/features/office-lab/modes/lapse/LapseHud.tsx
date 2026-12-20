import type { LabHudProps } from '../labModeEntry.ts';
import { lapseClock, lapseSpan } from './lapsePlan.ts';
import type { LapseHudState } from './lapseMode.ts';
import type { LapseHappeningKind } from './lapsePlan.ts';

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

const KIND_MARK: Record<LapseHappeningKind, string> = { chat: '💬', fart: '💨', gym: '🏃', throw: '🤾' };
const KIND_NAME: Record<LapseHappeningKind, string> = { chat: '수다', fart: '방구', gym: '운동', throw: '던지기' };

/**
 * 오늘의 하루의 오른쪽 위 판: 큰 시계 · 하루 막대(출근 ▲ · 퇴근 ▼ 표시) · 멈춤 · 빠르기 · 다시 보기 · 보기(전체 · 확대) ·
 * 하루의 일 기록(누르면 그곳을 확대) · 끝난 뒤 정리.
 */
export function LapseHud({ state, send }: LabHudProps<LapseHudState>) {
  if (!state) return null;
  const span = state.end - state.start;
  const pct = (at: number) => `${Math.max(0, Math.min(100, ((at - state.start) / span) * 100))}%`;
  const summary = state.summary;
  return (
    <div className="lab-panel">
      <div className="lab-row">
        <span className="lab-label">오늘의 하루</span>
        <span className="lab-label">사무실에 {state.present}명</span>
      </div>
      <strong className="lab-clock" style={{ fontSize: 34, lineHeight: 1.1 }}>{lapseClock(state.clock)}</strong>
      <div style={{ position: 'relative', height: 30 }} aria-label={`하루 막대, 지금 ${lapseClock(state.clock)}`}>
        <div className="lab-meter" style={{ position: 'absolute', left: 0, right: 0, top: 11 }}>
          <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, (state.clock - state.start) / span))})` }} />
        </div>
        {state.markers.map((marker, i) => (
          <span key={`${marker.name}-${marker.kind}-${i}`} title={`${lapseClock(marker.at)} ${marker.name} ${marker.kind === 'in' ? '출근' : '퇴근'}`}
            style={{
              position: 'absolute', left: pct(marker.at), top: marker.kind === 'in' ? 0 : 20, width: 0, height: 0, transform: 'translateX(-4px)',
              borderLeft: '4px solid transparent', borderRight: '4px solid transparent',
              ...(marker.kind === 'in' ? { borderTop: `8px solid ${hex(marker.color)}` } : { borderBottom: `8px solid ${hex(marker.color)}` }),
              opacity: marker.at <= state.clock ? 1 : 0.35,
            }} />
        ))}
      </div>
      <div className="lab-row" style={{ fontSize: 11 }}>
        <span className="lab-label">{lapseClock(state.start)}</span>
        <span className="lab-label">▼ 출근 · ▲ 퇴근</span>
        <span className="lab-label">{lapseClock(state.end)}</span>
      </div>
      <p className="lab-text">첫 출근 <strong>{lapseClock(state.first.at)} {state.first.name}</strong></p>
      <p className="lab-text">마지막 퇴근 <strong>{lapseClock(state.last.at)} {state.last.name}</strong></p>
      <div className="lab-chips">
        <button type="button" className="lab-chip" aria-pressed={state.playing} onClick={() => send('play', !state.playing)}>{state.done ? '다시 보기' : state.playing ? '멈춤 Space' : '재생 Space'}</button>
        {[1, 2, 4].map((speed) => (
          <button key={speed} type="button" className="lab-chip" aria-pressed={state.speed === speed} onClick={() => send('speed', speed)}>{speed}배</button>
        ))}
        <button type="button" className="lab-chip" onClick={() => send('restart')}>처음부터</button>
      </div>
      {state.flow && <p className="lab-text">위쪽 줄의 '흐르게'가 켜져 있어 1배로 흘러요.</p>}
      <p className="lab-text">커피 {state.coffee}잔 · 시험용 동료 {state.total}명의 하루예요(진짜 출퇴근 기록이 아니에요).</p>
      <div className="lab-sep" />
      <div className="lab-row">
        <span className="lab-label">{state.view === 'whole' ? '사무실 전체' : '한곳 확대 중'}</span>
        <button type="button" className="lab-chip" aria-pressed={state.view === 'whole'} onClick={() => send('whole')}>전체 보기{state.view === 'part' ? ' Esc' : ''}</button>
      </div>
      <p className="lab-text">두 번 누르면 그곳을 확대 · 끌어서 둘러보기 · 위쪽 줄에서 줌 · 돌리기(Q · E) · 시각을 옮기면 그 시각으로 건너뛰어요.</p>
      <div className="lab-row" style={{ fontSize: 11 }}>
        {(Object.keys(KIND_NAME) as LapseHappeningKind[]).map((kind) => (
          <span key={kind} className="lab-label">{KIND_MARK[kind]} {KIND_NAME[kind]} {state.happened[kind]}</span>
        ))}
      </div>
      {state.log.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 180, overflow: 'auto' }} aria-label="하루의 일 기록">
          {state.log.map((item) => (
            <button key={item.id} type="button" className="lab-link" data-kind={item.kind} style={{ textAlign: 'left', color: 'rgb(var(--color-text-primary))' }}
              title="누르면 그곳을 확대해요" onClick={() => send('zoom-to', { x: item.x, z: item.z })}>
              <span className="lab-label">{lapseClock(item.at)}</span> {KIND_MARK[item.kind]} {item.text}
            </button>
          ))}
        </div>
      )}
      {summary && (
        <>
          <div className="lab-sep" />
          <strong>오늘 하루 정리</strong>
          <p className="lab-text">첫 출근 {lapseClock(summary.first.at)} {summary.first.name}</p>
          <p className="lab-text">마지막 퇴근 {lapseClock(summary.last.at)} {summary.last.name}</p>
          <p className="lab-text">가장 오래 있던 사람 {summary.longest.name} ({lapseSpan(summary.longest.minutes)})</p>
          <p className="lab-text">커피 {summary.coffee}잔 · 점심 나간 사람 {summary.lunch}명</p>
          <p className="lab-text">수다 {summary.happened.chat}번 · 방구 {summary.happened.fart}번 · 운동 {summary.happened.gym}번 · 던지기 {summary.happened.throw}번</p>
        </>
      )}
    </div>
  );
}
