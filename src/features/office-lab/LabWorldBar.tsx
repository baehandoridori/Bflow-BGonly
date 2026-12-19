/**
 * 실험실 위쪽 줄 — 모든 놀이가 같이 쓰는 조작: 형광등(켜기 · 세기), 시각, 줌, 보는 방향, 전체 보기.
 * 형광등 세기는 이 PC 에 기억해 둔다(놀이를 바꿔도, 다시 열어도 그대로). 도트 명암(단 · 점 섞기)은 설정 화면의 '밤 사무실' 탭으로 옮겼다(한솔 2026-12-19).
 */
import type { LabStage } from './stage/LabStage';
import type { LabWorld } from './stage/labTypes';
import { hourLabel } from './modes/labUtil';
import { saveLabLook } from './labLook';

const HOURS: Array<[string, number]> = [['아침', 7], ['낮', 13], ['노을', 18.3], ['밤', 22.5], ['새벽', 3]];
const TURN_NAMES = ['남쪽에서', '서쪽에서', '북쪽에서', '동쪽에서'];

interface Props {
  world: LabWorld;
  stage: LabStage | null;
}

export function LabWorldBar({ world, stage }: Props) {
  const set = (patch: Partial<Omit<LabWorld, 'hourLock' | 'turn'>>) => {
    if (!stage) return;
    stage.setWorld(patch);
    if ('lightLevel' in patch) saveLabLook({ lightLevel: stage.world.lightLevel });
  };
  const locked = world.hourLock;
  return (
    <div className="lab-bar" role="toolbar" aria-label="공통 조작">
      <div className="lab-bar-group" title="사무실 천장의 형광등">
        <button type="button" className="lab-chip" aria-pressed={world.lightsOn} onClick={() => set({ lightsOn: !world.lightsOn })}>
          형광등 {world.lightsOn ? '켜짐' : '꺼짐'}
        </button>
        <input className="lab-bar-range" type="range" min={0} max={2} step={0.05} value={world.lightLevel} disabled={!world.lightsOn}
          onChange={(e) => set({ lightLevel: Number(e.target.value) })} aria-label="형광등 세기" />
        <span className="lab-bar-num">{Math.round(world.lightLevel * 100)}%</span>
      </div>

      <div className="lab-bar-group" title={locked ?? '시각 — 해와 하늘, 창으로 드는 빛이 바뀌어요'}>
        <strong className="lab-bar-clock">{hourLabel(world.hour)}</strong>
        <input className="lab-bar-range" type="range" min={0} max={23.95} step={0.05} value={world.hour} disabled={!!locked}
          onChange={(e) => set({ hour: Number(e.target.value) })} aria-label="시각" />
        {HOURS.map(([name, hour]) => (
          <button key={name} type="button" className="lab-chip lab-chip-small" disabled={!!locked} onClick={() => set({ hour })}>{name}</button>
        ))}
        <button type="button" className="lab-chip lab-chip-small" aria-pressed={world.flow} disabled={!!locked} onClick={() => set({ flow: !world.flow })}>흐르게</button>
        {locked && <span className="lab-bar-label">{locked}</span>}
      </div>

      <div className="lab-bar-group" title="줌(Ctrl + 휠) · 보는 방향(Q · E) · 가운데 단추로 끌어 둘러보기">
        <button type="button" className="lab-chip lab-chip-small" onClick={() => set({ zoom: world.zoom / 1.25 })} aria-label="멀리">−</button>
        <input className="lab-bar-range lab-bar-short" type="range" min={0.5} max={3} step={0.05} value={world.zoom}
          onChange={(e) => set({ zoom: Number(e.target.value) })} aria-label="줌" />
        <button type="button" className="lab-chip lab-chip-small" onClick={() => set({ zoom: world.zoom * 1.25 })} aria-label="가까이">+</button>
        <span className="lab-bar-num">×{world.zoom.toFixed(2)}</span>
        <button type="button" className="lab-chip lab-chip-small" onClick={() => stage?.turnBy(-1)} aria-label="왼쪽으로 돌리기">⟲ Q</button>
        <button type="button" className="lab-chip lab-chip-small" onClick={() => stage?.turnBy(1)} aria-label="오른쪽으로 돌리기">E ⟳</button>
        <span className="lab-bar-num">{TURN_NAMES[world.turn] ?? ''}</span>
        <button type="button" className="lab-chip lab-chip-small" onClick={() => stage?.recenter()}>가운데로</button>
        <button type="button" className="lab-chip lab-chip-small" aria-pressed={world.showAll} onClick={() => set({ showAll: !world.showAll })}>테라스까지 다 보기</button>
      </div>
    </div>
  );
}
