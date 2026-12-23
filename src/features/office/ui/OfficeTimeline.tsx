/**
 * 동작 탭의 시간 줄 — 48칸을 눌러 보고, 고르고, 끌어 옮긴다. 그림을 고치는 일은 하지 않는다(부른 쪽 ui/OfficeAnimator.tsx 가 한다).
 *
 *  - 칸을 누르면 그 칸으로 간다. 키를 눌렀다 떼면 그 키를 고른 것이다.
 *  - Shift 를 누른 채 누르거나 끌면 구간을 고른다.
 *  - **고른 키**를 끌면 고른 키들이 함께 옮겨 간다(끄는 동안은 갈 자리만 비추고, 놓을 때 한 번 옮긴다 — 되돌리기 한 단계).
 *  - 고르지 않은 칸에서 끌거나 위의 초 눈금에서 끌면 예전처럼 훑는다 — 훑으려다 키가 옮겨지지 않게.
 * 안의 막대(input)는 키보드와 화면 읽기의 것이다. 마우스는 칸이 직접 받는다.
 */
import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import type { OfficeAnimationKind } from '../domain/officeAnimation';

/** 고른 칸들. from 은 고르기 시작한 칸, to 는 끝 칸이다(순서는 바뀔 수 있다). */
export interface OfficePicked { from: number; to: number }
export type OfficeTimelineKind = OfficeAnimationKind | 'future';

const inside = ({ from, to }: OfficePicked, at: number) => at >= Math.min(from, to) && at <= Math.max(from, to);

export function OfficeTimeline({ kinds, current, picked, label, begins = false, lost, onSeek, onPick, onMove }: {
  kinds: readonly OfficeTimelineKind[];
  current: number;
  picked: OfficePicked | null;
  /** 지금 칸을 읽어 주는 말. */
  label: string;
  /** 누르거나 움직여서 시작하는 행동이다: 첫 칸에 그 순간의 표시를 단다. */
  begins?: boolean;
  /** 표정과 모자를 놓을 머리를 못 찾은 키들(점의 색이 다르다 — ui/OfficeWearRows.tsx). */
  lost?: ReadonlySet<number>;
  onSeek: (frame: number) => void;
  /** 고른 칸이 바뀌었다. at: 보는 칸. */
  onPick: (picked: OfficePicked, at: number) => void;
  /** 고른 키들을 이만큼 옮긴다. */
  onMove: (by: number) => void;
}) {
  const frames = useRef<HTMLDivElement>(null), bar = useRef<HTMLInputElement>(null);
  const drag = useRef<{ mode: 'scrub' | 'range' | 'move'; id: number; from: number; at: number; moved: boolean; cells: boolean; carry: number; picked: OfficePicked | null } | null>(null);
  /** 고른 키를 끄는 동안 옮겨 갈 칸 수(놓기 전에는 비추기만 한다). */
  const [carry, setCarry] = useState(0);
  const last = kinds.length - 1;
  const isKey = (at: number) => kinds[at] === 'key' || kinds[at] === 'blank';
  const chosen = picked ? kinds.flatMap((_, at) => (inside(picked, at) && isKey(at) ? [at] : [])) : [];
  const landing = new Set(carry ? chosen.map((at) => at + carry) : []);

  const frameAt = (event: PointerEvent) => {
    const { left, width } = frames.current!.getBoundingClientRect();
    return Math.max(0, Math.min(last, Math.floor((event.clientX - left) / Math.max(1, width) * kinds.length)));
  };
  const cancel = () => { drag.current = null; setCarry(0); };
  /** 키를 끄는 동안 키보드로 다른 일을 해 고른 것이 바뀌었다: 그 끌기는 없던 일이다(엉뚱한 키를 옮기지 않게). */
  const dropped = (held: { mode: string; picked: OfficePicked | null }) => held.mode === 'move' && held.picked !== picked;
  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    bar.current?.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    const at = frameAt(event), cells = frames.current!.contains(event.target as Node);
    const grab = picked && !event.shiftKey && inside(picked, at) && isKey(at) && cells;
    const from = event.shiftKey && cells ? picked?.from ?? current : at;
    drag.current = { mode: grab ? 'move' : event.shiftKey && cells ? 'range' : 'scrub', id: event.pointerId, from, at, moved: false, cells, carry: 0, picked };
    if (drag.current.mode === 'range') onPick({ from, to: at }, at);
    else if (!grab) onSeek(at);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current;
    if (!held || held.id !== event.pointerId) return;
    if (dropped(held)) { cancel(); return; }
    const at = frameAt(event);
    if (at === held.at) return;
    held.at = at;
    held.moved = true;
    if (held.mode === 'range') onPick({ from: held.from, to: at }, at);
    else if (held.mode === 'scrub') onSeek(at);
    else setCarry(held.carry = Math.max(-chosen[0], Math.min(last - chosen[chosen.length - 1], at - held.from)));
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current;
    if (!held || held.id !== event.pointerId) return;
    cancel();
    if (dropped(held)) return;
    if (held.moved) { if (held.carry) onMove(held.carry); }
    else if (held.mode !== 'range' && held.cells && isKey(held.at)) onPick({ from: held.at, to: held.at }, held.at);
  };
  return (
    <div className="office-anim-track" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onLostPointerCapture={cancel}>
      <div className="office-anim-ruler" aria-hidden>{[0, 1, 2, 3, 4].map((n) => <span key={n}>{n}초</span>)}</div>
      <div ref={frames} className="office-anim-frames" aria-hidden data-carrying={carry !== 0 || undefined} data-begins={begins || undefined}>
        {kinds.map((kind, at) => (
          <i key={at} data-kind={kind} data-current={current === at || undefined}
            data-picked={(picked && inside(picked, at)) || undefined} data-landing={landing.has(at) || undefined} data-lost={lost?.has(at) || undefined} />
        ))}
      </div>
      <input ref={bar} type="range" min={0} max={last} step={1} value={current} aria-label="시간 스크럽"
        aria-valuetext={label} onChange={(event) => onSeek(event.currentTarget.valueAsNumber)} />
    </div>
  );
}
