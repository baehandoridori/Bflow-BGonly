/** 러프 겹치기 (설계 5.3): 그린 그림 위에 러프(다른 각도면 밑그림)를 얹는다. 진하기 · 선만 보기 · 누르고 있으면 깜빡이기. */
import { useEffect, useState } from 'react';
import { ScanEye } from 'lucide-react';
import { useMotionPref } from '@/hooks/useMotionPref';
import type { BaeLooksView } from '../benchTypes';
import { HoldButton } from '../HoldButton';

type Under = NonNullable<BaeLooksView['under']>;
export interface RoughPen { at: number; lines: boolean; off: boolean }
export const ROUGH_PEN: RoughPen = { at: 70, lines: true, off: false };
const BLINK_MS = 320;

export function RoughView({ v, pen }: { v: Under; pen: RoughPen }) {
  return <img className={`bae-under${v.lines && pen.lines ? ' is-lines' : ''}`} src={v.src} alt={v.name} draggable={false} style={{ opacity: pen.off ? 0 : pen.at / 100 }} />;
}
/** onPen 은 늘 같은 함수여야 한다 (useState 의 것) */
export function RoughKnobs({ v, pen, onPen }: { v: Under; pen: RoughPen; onPen(next: (p: RoughPen) => RoughPen): void }) {
  const { reduce } = useMotionPref(); const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!held) return undefined;
    let off = true; const put = () => { const now = off; onPen((p) => ({ ...p, off: now })); }; put();
    const t = reduce ? 0 : window.setInterval(() => { off = !off; put(); }, BLINK_MS);
    return () => { window.clearInterval(t); onPen((p) => ({ ...p, off: false })); };
  }, [held, reduce, onPen]);
  return (
    <div className="bae-knobs">
      <label className="bae-knob">진하기<input className="bae-range" type="range" min={5} max={100} step={5} value={pen.at} aria-valuetext={`${pen.at}%`} onChange={(e) => { const at = Number(e.target.value); onPen((p) => ({ ...p, at })); }} /><span className="bae-num">{pen.at}%</span></label>
      {v.lines ? <button type="button" className="bw-switch" role="switch" aria-checked={pen.lines} onClick={() => onPen((p) => ({ ...p, lines: !p.lines }))}><span className="bw-switch-track" />선만 보기</button> : null}
      <HoldButton on={held} title="그린 그림과 번갈아 봐요" onHold={setHeld}><ScanEye size={14} aria-hidden="true" />{reduce ? '누르고 있으면 사라져요' : '누르고 있으면 깜빡여요'}</HoldButton>
    </div>
  );
}
