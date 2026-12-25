/** 자세히: 자주 안 쓰는 손잡이 (설계 5.6 '남기는 것'). 앞 버전 창에 있던 것은 하나도 빠지지 않는다. */
import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown } from 'lucide-react';
import type { AnglePreset } from '@/shared/bae/angle/order';
import type { AngleController, AngleUi } from '../../angle/controller';
import { AngleQuick } from './AngleHands';

const BIG: [AnglePreset, string, string][] = [['left45', '왼쪽 45°', '왼쪽으로 크게 돌아가요. 벽에 닿으면 그만큼 다가가요'], ['right45', '오른쪽 45°', '오른쪽으로 크게 돌아가요. 벽에 닿으면 그만큼 다가가요']];

interface RangeProps { label: string; now: string; say(v: number): string; min: number; max: number; step: number; value: number; off: boolean; title: string; onCommit(v: number): void }
/** 손을 뗄 때만 값을 정하는 손잡이: 화각 · 더한 그림의 크기 · 눈높이는 입체 판을 다시 만든다. 끄는 동안의 값은 여기서 들고 있는다. */
function CommitRange(p: RangeProps) {
  const id = useId(); const ref = useRef<HTMLInputElement>(null); const cb = useRef(p); cb.current = p; const [live, setLive] = useState<number | null>(null); const now = live === null ? p.now : p.say(live);
  useEffect(() => { const el = ref.current!; const on = () => { cb.current.onCommit(Number(el.value)); setLive(null); }; el.addEventListener('change', on); return () => el.removeEventListener('change', on); }, []);
  return (
    <div className="bae-ag-hand">
      <label className="bae-ag-l" htmlFor={id}><span className="bae-label">{p.label}</span><span className="bae-num">{now}</span></label>
      <input ref={ref} id={id} className="bae-ag-range" type="range" min={p.min} max={p.max} step={p.step} value={live ?? p.value} disabled={p.off} title={p.title} aria-valuetext={now} onChange={(e) => setLive(Number(e.target.value))} />
    </div>
  );
}

export function AngleMoreButton({ id, open, onOpen }: { id: string; open: boolean; onOpen(v: boolean): void }) {
  return <button type="button" className="bae-link bae-ag-moreb" aria-expanded={open} aria-controls={id} onClick={() => onOpen(!open)}>자세히<ChevronDown size={14} aria-hidden="true" /></button>;
}
export function AngleMore({ c, u, id }: { c: AngleController; u: AngleUi; id?: string }) {
  const on = u.ready && !u.drawing; const e = u.exSel;
  return (
    <div id={id} className="bae-ag-more">
      <AngleQuick c={c} u={u} label="크게 돌기" list={BIG}>
        <span className="bae-label bae-ag-gapl" aria-hidden="true">어떤 곳</span>
        <span className="bae-seg" role="group" aria-label="어떤 곳">
          {(['interior', 'exterior'] as const).map((k) => <button key={k} type="button" className="bae-btn bae-btn-s" aria-pressed={u.kind === k} disabled={!on} onClick={() => c.setKind(k)}>{k === 'interior' ? '실내' : '실외'}</button>)}
        </span>
        {u.back ? <button type="button" className="bae-btn bae-btn-s" title={`이 그림은 '${u.back}'에서 돌려 그린 것이에요. 그 그림을 기준으로, 이 카메라 자리에서 다시 시작해요`} disabled={u.drawing} onClick={() => { void c.goBack(); }}><ArrowLeft size={14} aria-hidden="true" />원래 그림 기준으로</button> : null}
      </AngleQuick>
      <div className="bae-ag-hands">
        <CommitRange label="원래 그림 화각" now={u.fovText} say={(v) => `${v}°`} min={35} max={80} step={1} value={u.fov} off={!on} title="원근이 센 그림이면 크게, 망원 같은 그림이면 작게" onCommit={(v) => c.fovChange(v)} />
        {e ? (
          <>
            <CommitRange label={`${e.n}번 그림 크기`} now={e.sizeText} say={(v) => `${v}%`} min={70} max={130} step={1} value={e.size} off={!e.enabled} title="마주 보는 벽까지의 거리로 크기를 맞춰요" onCommit={(v) => c.exSize(v)} />
            <CommitRange label={`${e.n}번 그림 눈높이`} now={e.eyeText} say={(v) => `${v.toFixed(2)}m`} min={0.15} max={e.eyeMax} step={0.05} value={e.eye} off={!e.enabled} title="그 그림을 그린 카메라의 눈높이" onCommit={(v) => c.exEye(v)} />
          </>
        ) : null}
      </div>
      <p className="bae-hint">깊이는 이 PC가 재요. Depth Anything V2 Small, 처음 한 번 약 99MB.</p>
    </div>
  );
}
