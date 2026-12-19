import type { LabHudProps } from '../labModeEntry.ts';
import { CAT_COAT_PRESETS, CAT_PATTERNS, hexOf, hexText } from './catCoat.ts';
import type { CatAct, CatHudState } from './catMode.ts';
import type { CatCoat } from './catPixels.ts';

const METERS: Array<[keyof Pick<CatHudState, 'excite' | 'sleepy' | 'joy'>, string]> = [['excite', '신남'], ['sleepy', '졸림'], ['joy', '만족']];

/** 행동 시험 단추: 누르면 바로 그 행동을 한다(필요하면 걸어가고 뛰어오른다). */
const ACTS: Array<[CatAct, string]> = [
  ['desk', '책상 위로 점프'], ['swat', '물건 툭툭'], ['drop', '물건 떨어뜨리기'], ['climb', '가구 타고 오르기'], ['down', '내려오기'],
  ['sit', '앉기'], ['groom', '그루밍'], ['stretch', '기지개'], ['sleep', '자기'], ['laser', '레이저 쫓기'],
];

const COLORS: Array<[keyof Omit<CatCoat, 'pattern'>, string]> = [['body', '몸'], ['mark', '줄무늬 · 얼룩'], ['belly', '배 · 발'], ['eyes', '눈']];

/** 고양이 놀이의 오른쪽 판: 이름 · 지금 하는 일 · 기분 셋 · 레이저 · 간식 · 행동 시험 · 털색. */
export function CatHud({ state, send }: LabHudProps<CatHudState>) {
  if (!state) return null;
  const coat = state.coat;
  return (
    <div className="lab-panel">
      <div className="lab-row">
        <strong className="lab-big">{state.name}</strong>
        <span className="lab-label">잡은 점 {state.caught}번</span>
      </div>
      <p className="lab-text">{state.doing}{state.perch ? ` · ${state.perch} 위` : ''}</p>
      {METERS.map(([key, label]) => (
        <div key={key}>
          <div className="lab-row"><span className="lab-label">{label}</span><strong>{Math.round(state[key] * 100)}%</strong></div>
          <div className="lab-meter"><i style={{ transform: `scaleX(${state[key]})` }} /></div>
        </div>
      ))}
      <div className="lab-sep" />
      <div className="lab-chips">
        <button type="button" className="lab-chip" aria-pressed={state.laser} onClick={() => send('laser', !state.laser)}>레이저 <kbd>Space</kbd></button>
        <button type="button" className="lab-chip" onClick={() => send('snack')}>간식 주기 <kbd>T</kbd></button>
        <button type="button" className="lab-chip" onClick={() => send('pet')}>쓰다듬기</button>
      </div>

      <div className="lab-sep" />
      <div className="lab-row"><span className="lab-label">행동 시험</span><span className="lab-label">물건 {state.things - state.fallen}/{state.things}</span></div>
      <div className="lab-chips">
        {ACTS.map(([act, label]) => (
          <button key={act} type="button" className="lab-chip lab-chip-small" aria-pressed={act === 'laser' ? state.autoLaser : undefined} onClick={() => send('act', act)}>{label}</button>
        ))}
      </div>
      <div className="lab-chips">
        <button type="button" className="lab-chip lab-chip-small" disabled={!state.fallen} onClick={() => send('collect')}>떨어진 물건 다 올려놓기{state.fallen ? ` (${state.fallen})` : ''}</button>
        <button type="button" className="lab-chip lab-chip-small" aria-pressed={state.autoActs} onClick={() => send('auto', !state.autoActs)}>혼자서도 하기</button>
      </div>
      <p className="lab-text">떨어진 물건은 바닥에서 반짝여요. 가까이 가서 <kbd>F</kbd> 를 누르거나 물건을 누르면 주워서 제자리에 올려놓아요.</p>

      <div className="lab-sep" />
      <span className="lab-label">털색</span>
      <div className="lab-chips">
        {CAT_COAT_PRESETS.map((preset) => (
          <button key={preset.id} type="button" className="lab-chip lab-chip-small" aria-pressed={state.preset === preset.id} onClick={() => send('preset', preset.id)}>
            <span aria-hidden style={{ display: 'inline-block', width: 9, height: 9, marginRight: 4, borderRadius: 999, verticalAlign: -1, border: '1px solid rgb(0 0 0 / 0.35)', background: preset.coat.pattern === 'patches' ? `linear-gradient(90deg, ${hexText(preset.coat.body)} 50%, ${hexText(preset.coat.mark)} 50%)` : hexText(preset.coat.body) }} />
            {preset.name}
          </button>
        ))}
      </div>
      <div className="lab-chips">
        {CAT_PATTERNS.map((pattern) => (
          <button key={pattern.id} type="button" className="lab-chip lab-chip-small" aria-pressed={coat.pattern === pattern.id} onClick={() => send('coat', { pattern: pattern.id })}>{pattern.name}</button>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        {COLORS.map(([key, label]) => (
          <label key={key} className="lab-row" style={{ justifyContent: 'flex-start', gap: 6 }}>
            <input
              type="color"
              value={hexText(coat[key])}
              onChange={(event) => { const hex = hexOf(event.currentTarget.value); if (hex !== null) send('coat', { [key]: hex }); }}
              style={{ width: 26, height: 20, padding: 0, border: 'none', background: 'none', cursor: 'pointer' }}
            />
            <span className="lab-label">{label}</span>
          </label>
        ))}
      </div>

      <div className="lab-sep" />
      <p className="lab-text">
        마우스를 움직이면 빨간 점이 따라가요. 천천히 움직이면 살금살금 다가와 엉덩이를 씰룩이다 덮치고, 휙 움직이면 전속력으로 쫓아와요.
        벽에 비추면 뛰어오르고, 고양이를 누르면 쓰다듬어요. 졸리면 방석에 가서 자요. 혼자 있을 때는 가끔 책상에 올라 물건을 건드려요.
      </p>
    </div>
  );
}
