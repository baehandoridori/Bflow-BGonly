/** 앞뒤 비교 (설계 5.3 · 5.6): 왼쪽이 앞 그림(다른 각도로 그린 그림이면 보낸 밑그림). 그림 아무 데나 좌우로 끌거나, 손잡이에서 화살표 · Home · End. 움직이는 것은 transform 뿐이다. */
import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { MoveHorizontal } from 'lucide-react';
import type { BaeLookPic } from '../benchTypes';
import { compareKey, lookWords } from './looks';
import { useLookSrc } from './useLookSrc';

export function CompareView({ was }: { was: BaeLookPic }) {
  const { src } = useLookSrc(was); const words = lookWords(was); const name = was.name ?? '앞 그림'; const root = useRef<HTMLDivElement>(null); const [at, setAt] = useState(50);
  const pull = (e: PointerEvent) => { const r = root.current!.getBoundingClientRect(); setAt(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100))); };
  return (
    <div
      ref={root} className="bae-cmp" style={{ '--at': `${at}%` } as CSSProperties}
      onPointerDown={(e) => { if (e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); pull(e); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) pull(e); }}
    >
      {src ? <div className="bae-cmp-was"><img src={src} alt={name} draggable={false} /></div> : null}
      <span className="bae-cmp-tag" hidden={at < 14}>{words.was}</span><span className="bae-cmp-tag is-now" hidden={at > 86}>{words.now}</span>
      <div className="bae-cmp-bar">
        <button
          type="button" role="slider" className="bae-cmp-knob" aria-label="앞뒤를 가르는 자리" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(at)} aria-valuetext={`왼쪽 ${Math.round(at)}%가 ${name}`}
          onKeyDown={(e) => { const to = compareKey(at, e.key); if (to === null) return; e.preventDefault(); setAt(to); }}
        ><MoveHorizontal size={16} aria-hidden="true" /></button>
      </div>
    </div>
  );
}
