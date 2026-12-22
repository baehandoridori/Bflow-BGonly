import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus, Undo2 } from 'lucide-react';
import type { OfficeStage } from '../render/OfficeStage';

const clamp = (n: number, min: number) => Math.min(1, Math.max(min, n));
const LENSES = [
  { photo: 0, label: '일반', title: '테라스 정면을 일반 렌즈로 보기' },
  { photo: 1, label: '사진 1', title: '첫 번째 테라스 사진의 구도와 렌즈로 보기' },
  { photo: 2, label: '사진 2', title: '두 번째 테라스 사진의 구도와 렌즈로 보기' },
] as const;
type View = typeof LENSES[number]['photo'] | 'campus';

/** 이 화면을 떠나면 시점도 사라진다. 평소 회전·거리 설정에는 손대지 않는다. */
export function TerraceLookout({ stage, onClose }: { stage: OfficeStage; onClose: () => void }) {
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number } | null>(null);
  const [yaw, setYaw] = useState(0);
  const [zoom, setZoom] = useState(0);
  const [view, setView] = useState<View>(0);
  const campus = view === 'campus';
  const switchView = (next: View) => {
    drag.current = null;
    setYaw(0);
    setZoom(0);
    setView(next);
  };
  const turn = (step: number) => setYaw(value => clamp(value + step, -1));
  const magnify = (step: number) => setZoom(value => clamp(value + step, 0));

  useLayoutEffect(() => {
    const node = area.current!;
    node.focus({ preventScroll: true });
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || !event.deltaY) return;
      event.preventDefault();
      event.stopPropagation();
      const pixels = event.deltaY * (event.deltaMode === 0 ? 1 : event.deltaMode === 1 ? 32 : node.clientHeight);
      setZoom(value => clamp(value - Math.max(-120, Math.min(120, pixels)) / 480, 0));
    };
    node.addEventListener('wheel', wheel, { passive: false });
    return () => {
      node.removeEventListener('wheel', wheel);
      stage.lookout(null);
    };
  }, [stage]);
  useLayoutEffect(() => { stage.lookout(yaw, zoom, campus, campus ? 0 : view); }, [stage, yaw, zoom, campus, view]);

  return (
    <div ref={area} className="office-lookout" role="group" data-office-keys="" tabIndex={-1}
      aria-label={`${campus ? '홍문관과 주차장' : '테라스 난간'}. 좌우로 끌거나 방향키로 회전하고, 휠로 확대하거나 축소합니다. Home으로 정면을 보고 Esc로 사무실로 돌아갑니다.`}
      onContextMenu={event => event.preventDefault()}
      onKeyUp={event => event.stopPropagation()}
      onKeyDown={event => {
        if (event.ctrlKey || event.altKey || event.metaKey) return;
        event.stopPropagation();
        switch (event.code) {
          case 'Escape': onClose(); break;
          case 'KeyQ': case 'ArrowLeft': turn(-.1); break;
          case 'KeyE': case 'ArrowRight': turn(.1); break;
          case 'Home': setYaw(0); break;
          case 'ArrowUp': case 'Equal': case 'NumpadAdd': magnify(.25); break;
          case 'ArrowDown': case 'Minus': case 'NumpadSubtract': magnify(-.25); break;
          default: return;
        }
        event.preventDefault();
      }}
      onPointerDown={event => {
        if (event.target !== event.currentTarget || !event.isPrimary || (event.button !== 0 && event.button !== 2)) return;
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, x: event.clientX };
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (start?.id !== event.pointerId) return;
        turn((start.x - event.clientX) / Math.max(1, event.currentTarget.clientWidth) * (1.5 - zoom * .8));
        start.x = event.clientX;
      }}
      onLostPointerCapture={event => {
        if (event.pointerId === drag.current?.id) drag.current = null;
      }}>
      <div className="office-lookout-controls" onPointerDown={event => {
        if (!(event.target as Element).closest('button')) {
          event.preventDefault();
          area.current?.focus({ preventScroll: true });
        }
      }}>
        <div className="office-lookout-views" role="group" aria-label="시점 선택">
          {LENSES.map(({ photo, label, title }) =>
            <button type="button" key={photo} title={title} aria-pressed={view === photo}
              onClick={() => switchView(photo)}>{label}</button>
          )}
          <i aria-hidden/>
          <button type="button" className="office-lookout-switch" aria-pressed={campus}
            title={campus ? '테라스 일반 시점으로 돌아가기' : '홍문관과 주차장 둘러보기'}
            onClick={() => switchView(campus ? 0 : 'campus')}>홍문관</button>
        </div>
        <span className="office-lookout-hint">좌우 드래그 · 휠로 확대</span>
        <div className="office-lookout-camera" role="group" aria-label="방향과 확대">
          <button type="button" aria-label="이전" title="왼쪽 보기 (←)" aria-disabled={yaw <= -1} onClick={() => turn(-.5)}>
            <ChevronLeft size={18} aria-hidden/>
          </button>
          <button type="button" title="정면 보기 (Home)" onClick={() => setYaw(0)}>정면</button>
          <button type="button" aria-label="다음" title="오른쪽 보기 (→)" aria-disabled={yaw >= 1} onClick={() => turn(.5)}>
            <ChevronRight size={18} aria-hidden/>
          </button>
          <i aria-hidden/>
          <button type="button" aria-label="축소" title="축소 (−)" aria-disabled={zoom <= 0} onClick={() => magnify(-.25)}>
            <Minus size={16} aria-hidden/>
          </button>
          <button type="button" aria-label="확대" title="확대 (+)" aria-disabled={zoom >= 1} onClick={() => magnify(.25)}>
            <Plus size={16} aria-hidden/>
          </button>
        </div>
        <button type="button" className="office-lookout-exit" aria-label="사무실로 돌아가기"
          title="사무실로 돌아가기 (Esc)" onClick={onClose}>
          <Undo2 size={16} aria-hidden/>사무실로 돌아가기<kbd aria-hidden>Esc</kbd>
        </button>
      </div>
    </div>
  );
}
