/**
 * 시점 패널 — 사무실을 어떤 각도로 볼지 고른다: 미리 정한 시점 셋, 기울기 막대, 원근 막대, '처음으로'.
 * 내 화면에만 먹고(방의 배치가 아니다), 고른 값은 이 PC 의 설정에 저장된다(OfficeView 가 맡는다).
 *
 * 막대를 끄는 동안에는 화면이 바로 따라온다(onChange 의 둘째 값 true). 미리 정한 시점과 '처음으로'는 부드럽게 옮겨 간다(false).
 * 막대는 input 이라, 포커스가 여기 있는 동안에는 사무실 무대가 키를 쓰지 않는다(방향키는 막대를 움직인다 — domain/officeInput.ts).
 * 마우스로 끌고 놓으면 onSettle 로 알려 포커스를 무대에 돌려주게 한다(바로 WASD 로 걸을 수 있게). 키보드로 맞추는 동안에는 그대로 둔다.
 *
 * 돌려 보기: 왼쪽 · 오른쪽으로 90도씩 네 방향(domain/officeTurn.ts). 무대에서는 Q · E 키다. 작은 나침반의 표시가 북쪽이 화면의
 * 어느 쪽인지 가리키고, 같은 것을 글로도 적는다(읽어 주는 것은 글이다). 표시는 움직이지 않고 바로 그쪽을 가리킨다 — 도는 것은
 * 사무실이다. '처음으로'는 시점과 방향을 함께 되돌린다.
 */
import { useId } from 'react';
import { OFFICE_VIEW_DEFAULT, OFFICE_VIEW_FOV, OFFICE_VIEW_PRESETS, OFFICE_VIEW_TILT, officeViewPresetOf, officeViewSame } from '../domain/officeCamera';
import type { OfficeViewAngle } from '../domain/officeCamera';
import { OFFICE_TURN_NORTH, officeTurn } from '../domain/officeTurn';
import type { OfficeTurn } from '../domain/officeTurn';
import { OfficeSettleContext } from './OfficeDecoBits';
import { DecoGroup, DecoHelp, DecoRow, DecoSteps } from './OfficeDecoKit';

interface OfficeViewPanelProps {
  angle: OfficeViewAngle;
  /** 보는 방향(오른쪽으로 90도씩 돌린 횟수). */
  turn: OfficeTurn;
  /** instant: 막대를 끄는 중이라 바로 그 시점으로(true), 아니면 부드럽게 옮겨 간다. */
  onChange: (next: OfficeViewAngle, instant: boolean) => void;
  onTurn: (next: OfficeTurn) => void;
  /** '자리 이름 보기': 걸어 다니는 동안에도 의자 위에 이름표를 보일지. 이것도 내 화면의 것이라 이 PC 에 저장된다. */
  seatNames: boolean;
  onSeatNames: (on: boolean) => void;
  /** 마우스로 막대를 끌고 놓았다. */
  onSettle: () => void;
  onClose: () => void;
}

const SEAT_NAME_STEPS = [{ value: 1, name: '켬' }, { value: 0, name: '끔' }] as const;

/** 원근의 값을 읽는 글. 0 은 '없음'. */
export function officeFovLabel(fov: number): string {
  return fov <= 0 ? '없음' : String(fov);
}

export function OfficeViewPanel({ angle, turn, onChange, onTurn, seatNames, onSeatNames, onSettle, onClose }: OfficeViewPanelProps) {
  const id = useId(), picked = officeViewPresetOf(angle), isDefault = officeViewSame(angle, OFFICE_VIEW_DEFAULT) && turn === 0;
  return (
    <aside className="office-deco office-view-panel" aria-label="시점">
      <section aria-labelledby={`${id}-presets`}>
        <div className="office-px-head">
          <h2 id={`${id}-presets`}>시점</h2>
          <button type="button" className="office-deco-btn" onClick={onClose}>닫기</button>
        </div>
        <div className="office-view-presets">
          {OFFICE_VIEW_PRESETS.map((preset) => (
            <button
              key={preset.id} type="button" className="office-deco-item office-view-preset" aria-pressed={picked === preset.id}
              onClick={() => onChange({ tilt: preset.tilt, fov: preset.fov }, false)}
            >
              <b>{preset.name}</b>
              <span>기울기 {preset.tilt}° · 원근 {officeFovLabel(preset.fov)}</span>
            </button>
          ))}
        </div>
      </section>
      <section aria-labelledby={`${id}-turn`}>
        <div className="office-px-head">
          <h2 id={`${id}-turn`}>돌려 보기</h2>
          <span className="office-view-facing">
            <span className="office-view-compass" aria-hidden="true"><i style={{ transform: `rotate(${turn * 90}deg)` }} /></span>
            <span className="office-view-north" role="status">북쪽이 {OFFICE_TURN_NORTH[turn]}</span>
          </span>
        </div>
        <div className="office-deco-row office-view-turn">
          <button type="button" className="office-deco-btn" aria-keyshortcuts="Q" onClick={() => onTurn(officeTurn(turn - 1))}>왼쪽으로 <kbd>Q</kbd></button>
          <button type="button" className="office-deco-btn" aria-keyshortcuts="E" onClick={() => onTurn(officeTurn(turn + 1))}>오른쪽으로 <kbd>E</kbd></button>
        </div>
      </section>
      <section aria-labelledby={`${id}-dials`}>
        <h2 id={`${id}-dials`}>직접 맞추기</h2>
        <div className="office-view-dial">
          <div className="office-view-dial-head">
            <label htmlFor={`${id}-tilt`}>기울기</label>
            <output htmlFor={`${id}-tilt`}>{angle.tilt}°</output>
          </div>
          <input
            id={`${id}-tilt`} type="range" className="office-view-range" min={OFFICE_VIEW_TILT.min} max={OFFICE_VIEW_TILT.max} step={OFFICE_VIEW_TILT.step}
            value={angle.tilt} aria-valuetext={`${angle.tilt}도`}
            onChange={(event) => onChange({ tilt: Number(event.target.value), fov: angle.fov }, true)} onPointerUp={onSettle}
          />
          <p className="office-deco-help">클수록 위에서 내려다봅니다.</p>
        </div>
        <div className="office-view-dial">
          <div className="office-view-dial-head">
            <label htmlFor={`${id}-fov`}>원근</label>
            <output htmlFor={`${id}-fov`}>{officeFovLabel(angle.fov)}</output>
          </div>
          <input
            id={`${id}-fov`} type="range" className="office-view-range" min={OFFICE_VIEW_FOV.min} max={OFFICE_VIEW_FOV.max} step={OFFICE_VIEW_FOV.step}
            value={angle.fov} aria-valuetext={angle.fov <= 0 ? '원근 없음' : `원근 ${angle.fov}`}
            onChange={(event) => onChange({ tilt: angle.tilt, fov: Number(event.target.value) }, true)} onPointerUp={onSettle}
          />
          <p className="office-deco-help">클수록 가까운 것이 크게 보입니다.</p>
        </div>
        <div className="office-deco-row office-view-foot">
          <button
            type="button" className="office-deco-btn" aria-disabled={isDefault}
            onClick={() => { if (!isDefault) onChange({ ...OFFICE_VIEW_DEFAULT }, false); if (turn !== 0) onTurn(0); }}
          >
            처음으로
          </button>
        </div>
      </section>
      {/* 보기 옵션: 자리 이름표. 꾸미기 패널과 같은 부품이다(ui/OfficeDecoKit.tsx). 마우스로 고르면 포커스를 무대에 돌려준다. */}
      <OfficeSettleContext.Provider value={onSettle}>
        <DecoGroup id={`${id}-show`} title="보기">
          <DecoRow label="자리 이름" labelId={`${id}-seat`}>
            <DecoSteps labelledBy={`${id}-seat`} options={SEAT_NAME_STEPS} value={seatNames ? 1 : 0} onPick={(value) => onSeatNames(value === 1)} />
          </DecoRow>
          <DecoHelp>켜면 걸어 다닐 때도 의자 위에 자리 이름표가 보입니다. 이름은 꾸미기에서 의자를 골라 적습니다.</DecoHelp>
        </DecoGroup>
      </OfficeSettleContext.Provider>
      <p className="office-deco-help office-view-note">내 화면에만 적용되고, 이 PC에 저장됩니다.</p>
    </aside>
  );
}
