/** 빠른 각도와 카메라 손잡이 넷 (설계 5.6). 그림을 끌어도 같은 숫자가 움직인다. */
import { useId, type ReactNode } from 'react';
import type { AnglePreset } from '@/shared/bae/angle/order';
import type { AngleController, AngleUi } from '../../angle/controller';
import { ANGLE_DRAG } from '../../angle/drag';

const QUICK: [AnglePreset, string, string][] = [
  ['orig', '정면', '원래 카메라로 돌아가요'], ['left20', '왼쪽 20°', '보는 곳은 그대로 두고 왼쪽으로 돌아가요'], ['right20', '오른쪽 20°', '보는 곳은 그대로 두고 오른쪽으로 돌아가요'],
  ['high', '높이서', '같은 자리에서 천장 가까이 올라가 가운데를 내려다봐요'], ['low', '낮게', '같은 자리에서 무릎 높이로 내려가 살짝 올려다봐요'],
];
/** 누르면 그 각도로 날아가는 단추들 */
export function AngleQuick({ c, u, label, list, children }: { c: AngleController; u: AngleUi; label: string; list: [AnglePreset, string, string][]; children?: ReactNode }) {
  return (
    <div className="bae-ag-quick" role="group" aria-label={label}>
      <span className="bae-label" aria-hidden="true">{label}</span>
      {list.map(([k, name, title]) => <button key={k} type="button" className="bae-btn bae-btn-s bae-lamp" aria-pressed={u.preset === k} disabled={!u.ready || u.drawing} title={title} onClick={() => c.fly(k)}>{name}</button>)}
      {children}
    </div>
  );
}

/** more = 줄 끝에 놓을 '자세히' 단추 */
export function AngleHands({ c, u, more }: { c: AngleController; u: AngleUi; more?: ReactNode }) {
  const id = useId(); const [far, near] = [ANGLE_DRAG.DIST[1] * 100, ANGLE_DRAG.DIST[0] * 100];
  const hand = (label: string, now: string, at: { min: number; max: number; step: number; value: number }, title: string, go: (v: number) => void) => (
    <div className="bae-ag-hand">
      <label className="bae-ag-l" htmlFor={id + label}><span className="bae-label">{label}</span><span className="bae-num">{now}</span></label>
      <input id={id + label} className="bae-ag-range" type="range" {...at} disabled={!u.ready || u.drawing} title={title} aria-valuetext={now} onChange={(e) => go(Number(e.target.value))} />
    </div>
  );
  return (
    <>
      <AngleQuick c={c} u={u} label="빠른 각도" list={QUICK}>{more}</AngleQuick>
      <div className={`bae-ag-hands${u.mode === 'vp' ? ' is-vp' : ''}`}>
        {hand('돌기', u.orbitText, { min: -ANGLE_DRAG.ORBIT, max: ANGLE_DRAG.ORBIT, step: 1, value: u.orbit }, '보는 곳을 가운데 두고 돌아요. 벽에 닿으면 그동안만 가까워져요', (v) => c.orbit(v))}
        {hand('거리', u.distText, { min: near, max: far, step: 1, value: u.dist }, '보는 곳까지의 거리예요. 100%보다 크면 원래 자리보다 뒤로 물러나요', (v) => c.dist(v))}
        {hand('카메라 높이', u.heightText, { min: 0.15, max: u.heightMax, step: 0.05, value: u.height }, '바닥에서 카메라까지의 높이예요. 보는 곳은 그대로라 높이면 내려다봐요', (v) => c.height(v))}
        {hand('고개', u.pitchText, { min: ANGLE_DRAG.PITCH[0], max: ANGLE_DRAG.PITCH[1], step: 1, value: u.pitch }, '고개를 들거나 숙여요', (v) => c.pitch(v))}
      </div>
    </>
  );
}
