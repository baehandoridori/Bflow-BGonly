/**
 * 사람에게 하는 일의 메뉴 — 상대의 머리 곁에 뜨는 작은 목록(인사 · 하이파이브 · 손잡기 · 들기 가운데 지금 되는 것만, 차례대로 번호).
 *
 * 열고 닫는 것 · 키(숫자키 · 위아래 · Enter · Esc · F)는 모두 무대가 맡는다(render/OfficeStage.ts 의 '사람끼리 하는 일'). 포커스도 무대에 남는다:
 * 이 메뉴는 그리고, 누른 것을 돌려줄 뿐이다. 자리는 카메라와 상대를 따라 자주 바뀌므로 state 가 아니라 작은 신호(OfficeActSignal)로 받아
 * transform 만 바꾼다. 화면 읽기 프로그램에는 열릴 때 한 번 알린다 — 움직이는 목록을 따라 읽지 않게 목록 자체는 읽어 주지 않는다.
 */
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { OFFICE_ACT_NAMES } from '../domain/officeInteract';
import type { OfficeActMenuState } from '../render/OfficeStage';
import { officeTitled } from './OfficeTitle';
import '../office-play.css';

export interface OfficeActSignal {
  menu(): OfficeActMenuState | null;
  setMenu(menu: OfficeActMenuState | null): void;
  /** 상대의 머리 곁(무대 안의 점). */
  at: { x: number; y: number } | null;
  setAt(at: { x: number; y: number }): void;
  subscribe(listener: () => void): () => void;
  /** 자리가 바뀔 때 부를 것(메뉴가 그려져 있는 동안만). */
  onAt: (() => void) | null;
}

export function createOfficeActSignal(): OfficeActSignal {
  let menu: OfficeActMenuState | null = null;
  const listeners = new Set<() => void>();
  const signal: OfficeActSignal = {
    menu: () => menu,
    setMenu: (next) => {
      if (next?.u !== menu?.u) signal.at = null;
      menu = next;
      for (const listener of [...listeners]) listener();
    },
    at: null,
    setAt: (at) => { signal.at = at; signal.onAt?.(); },
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    onAt: null,
  };
  return signal;
}

/** 화면 끝에서 띄우는 만큼(px). */
const EDGE = 8;

export function OfficeActMenu({ signal, onPick, onAim }: { signal: OfficeActSignal; onPick: (index: number) => void; onAim: (index: number) => void }) {
  const menu = useSyncExternalStore(signal.subscribe, signal.menu), box = useRef<HTMLDivElement>(null);
  const open = menu !== null, count = menu?.acts.length ?? 0;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !open) return undefined;
    const place = () => {
      const { at } = signal, room = el.parentElement;
      if (!at || !room) { el.style.visibility = 'hidden'; return; }
      // 오른쪽에 자리가 없으면 왼쪽에 선다. 위아래는 화면 안으로 맞춘다.
      const w = el.offsetWidth, h = el.offsetHeight, flip = at.x + w + EDGE > room.clientWidth;
      const x = Math.max(EDGE, flip ? at.x - w - 56 : at.x), y = Math.min(Math.max(EDGE, at.y), Math.max(EDGE, room.clientHeight - h - EDGE));
      el.style.transform = `translate(${x}px, ${y}px)`;
      el.style.visibility = '';
    };
    signal.onAt = place;
    place();
    return () => { if (signal.onAt === place) signal.onAt = null; };
  }, [signal, open, count]);
  return (
    <>
      <p className="sr-only" role="status">{menu ? `${menu.name} 님에게: ${menu.acts.map((act, i) => `${i + 1} ${OFFICE_ACT_NAMES[act]}`).join(', ')}` : ''}</p>
      {menu && (
        // 누르는 순간 포커스가 단추로 옮겨 가지 않게 한다(키는 계속 무대가 받는다).
        <div ref={box} className="office-act" aria-hidden="true" onMouseDown={(event) => event.preventDefault()}>
          <p className="office-act-who">{officeTitled(menu.title, <>{menu.name} 님에게</>)}</p>
          {menu.acts.map((act, index) => (
            <button key={act} type="button" tabIndex={-1} className="office-act-row" data-on={index === menu.at || undefined} onPointerEnter={() => onAim(index)} onClick={() => onPick(index)}>
              <kbd>{index + 1}</kbd>{OFFICE_ACT_NAMES[act]}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
