/**
 * 화면 위의 공기 표시와, 공기가 독해지면 화면을 덮는 누런 기운(담배 연기가 절반을 넘으면 회색).
 *
 * 무대(render/OfficeStage.ts)가 알려 주는 값은 가스가 있는 동안 자주 바뀐다. 그래서 OfficeView 의 state 가 아니라 작은 신호
 * (OfficeAirSignal)에 담아, 이 컴포넌트만 다시 그린다.
 *
 * 읽어 주는 것은 글자뿐이다: 단계 이름(상쾌함 → 꿉꿉함 → 독함 → 숨 못 쉼, 담배 연기면 매캐함 → 자욱함), '환기 중', 그리고 독한데 닫혀 있을 때의 안내.
 * 막대와 누런 기운은 같은 정보를 눈으로 보여 주는 것이라 읽어 주지 않는다.
 */
import { useSyncExternalStore } from 'react';
import { OFFICE_AIR_NAMES, OFFICE_SMOKE_AIR_NAMES } from '../domain/officeGas';
import type { OfficeAir } from '../domain/officeGas';

export interface OfficeAirSignal {
  get(): OfficeAir | null;
  set(air: OfficeAir | null): void;
  subscribe(listener: () => void): () => void;
}

export function createOfficeAirSignal(): OfficeAirSignal {
  let value: OfficeAir | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (air) => { value = air; for (const listener of [...listeners]) listener(); },
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

export function OfficeAirHud({ signal }: { signal: OfficeAirSignal }) {
  const air = useSyncExternalStore(signal.subscribe, signal.get);
  if (!air) return null;
  // 여닫을 창문·테라스 문이 없는 방에서는 열어 보라고 하지 않는다.
  const tip = air.level >= 2 && !air.venting && air.ventable;
  // 테라스(바깥)는 늘 환기 중이다: '환기 중' 대신 바깥이라고만 알린다.
  const vent = air.outdoor ? '바깥' : air.venting ? '환기 중' : '';
  return (
    <>
      {air.smoky
        ? <div className="office-haze office-haze--smoke" aria-hidden="true" style={{ opacity: air.haze }} />
        : <div className="office-haze" aria-hidden="true" style={{ opacity: air.haze }} />}
      <div className="office-air" role="status" data-level={air.level}>
        <span className="office-air-label">공기</span>
        <b className="office-air-name">{(air.smoky ? OFFICE_SMOKE_AIR_NAMES : OFFICE_AIR_NAMES)[air.level]}</b>
        <span className="office-air-bar" aria-hidden="true"><i style={{ transform: `scaleX(${air.pct / 100})` }} /></span>
        {vent && <span className="office-air-vent">{vent}</span>}
        {tip && <span className="office-air-tip">창문이나 테라스 문을 열어 보세요</span>}
      </div>
    </>
  );
}
