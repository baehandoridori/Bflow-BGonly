/**
 * 옆 패널을 크게 보는 부품(4차 4-3) — '크게 보기' 단추와 왼쪽 가장자리의 손잡이. 지금은 꾸미기 패널이 쓴다.
 * 다른 옆 패널(시점 · 내 캐릭터 · 내 책상)에 붙일 때도 이것을 쓴다:
 *
 *   const sizing = useOfficePanelSizing({ size, onSize, spec });         size 는 기억해 둔 크기, onSize 는 사람이 바꿨을 때 한 번 불린다.
 *   <OfficePanelFitContext.Provider value={sizing.fit}>                  안의 부품이 '크게 보는 중'을 읽는다(견본의 배율 · 칸의 수).
 *     <OfficePanelGrip sizing={sizing} />                                aside 바로 앞에(사무실 화면의 같은 줄에 선다).
 *     <aside className={sizing.className('office-deco')} style={sizing.style}>
 *       <DecoHead id="…" title="…"><OfficePanelSizeButton sizing={sizing} /></DecoHead>
 *
 * 규칙(수)은 domain/officePanelSize.ts 에 있다: 보통 폭 · 크게 볼 때의 가장 좁은 폭 · 창이 주는 가장 넓은 폭(사무실 화면 가로의 절반).
 * 크게 볼 때 무엇이 커지는지는 office.css 의 .office-deco--roomy 와 OfficePanelFitContext 를 읽는 부품들이 정한다.
 *
 *  - 폭이 바뀔 때 미끄러지는 움직임이 없다(폭은 레이아웃 속성이다 — 움직임 설정이 무엇이든 바로 바뀐다).
 *  - 끄는 동안에는 화면의 폭만 바꾸고, 손을 뗄 때 한 번 알린다(onSize — 설정 파일은 그때 한 번 쓴다).
 *  - 손잡이는 마우스 왼쪽 단추만 쓴다(오른쪽 · 가운데 단추와 휠은 건드리지 않는다). 포커스를 받지 않는다 — 키보드로는 단추로 바꾼다.
 *  - 단추를 마우스로 눌러도 포커스가 옮겨 가지 않는다: 무대에서 걷던 키 · 그림판의 키가 그대로 듣는다.
 *  - 내려 둔 채 폭을 바꿔도 보던 것이 그 높이에 남는다.
 *  - 타이머가 없다. 창(사무실 화면)의 크기가 바뀔 때만 가장 넓은 폭을 다시 잰다.
 */
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import {
  OFFICE_DECO_PANEL, OFFICE_PANEL_BOARD, officePanelCanWiden, officePanelDragWidth, officePanelFit, officePanelGripMoved, officePanelSizeDragged, officePanelSizeToggled, officePanelWidth,
} from '../domain/officePanelSize';
import type { OfficePanelFit, OfficePanelSize, OfficePanelSpec } from '../domain/officePanelSize';

const FIT_NORMAL: OfficePanelFit = { roomy: false, four: false, board: OFFICE_PANEL_BOARD };

/** 패널이 크게 보는 중인지와 그에 따른 놓임. 패널 밖(이 부품을 쓰지 않는 패널)에서는 보통 크기다. */
export const OfficePanelFitContext = createContext<OfficePanelFit>(FIT_NORMAL);
export function useOfficePanelFit(): OfficePanelFit {
  return useContext(OfficePanelFitContext);
}

export interface OfficePanelSizing {
  /** 지금 보이는 폭(화면 점). 끄는 동안에는 끌고 있는 폭. */
  width: number;
  /** 크게 보는 중인가(보통 폭보다 넓다). */
  wide: boolean;
  /** 이 창에서 크게 볼 수 있는가. 못 하면 단추는 흐려지고 손잡이는 사라진다. */
  canWiden: boolean;
  /** 손잡이를 끌고 있는가. */
  dragging: boolean;
  fit: OfficePanelFit;
  /** 사무실 화면(패널과 무대가 나란히 선 줄)의 세로(화면 점). 재기 전에는 0. 패널 안의 것이 화면 높이에 맞출 때 읽는다(동작 탭의 그림판). */
  viewHeight: number;
  /** aside 에 줄 폭. 보통 폭이면 없다(office.css 의 폭 그대로다). */
  style: CSSProperties | undefined;
  /** aside 의 클래스: 크게 보는 중이면 office-deco--roomy 가 붙는다. */
  className: (base: string) => string;
  /** 보통 ↔ 크게. */
  toggle: () => void;
  gripRef: RefObject<HTMLDivElement>;
  grip: {
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
    onMouseDown: (event: ReactMouseEvent<HTMLDivElement>) => void;
    onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
    onPointerUp: () => void;
    onPointerCancel: () => void;
    onLostPointerCapture: () => void;
    onDoubleClick: () => void;
  };
}

export function useOfficePanelSizing({ size, onSize, spec = OFFICE_DECO_PANEL }: {
  /** 기억해 둔 크기(이 PC 의 설정에서 읽은 것). */
  size: OfficePanelSize;
  /** 사람이 크기를 바꿨다(단추 · 끌고 놓기 · 손잡이 두 번 누르기). 한 번에 한 번만 불린다. */
  onSize: (next: OfficePanelSize) => void;
  spec?: OfficePanelSpec;
}): OfficePanelSizing {
  const gripRef = useRef<HTMLDivElement>(null);
  // 사무실 화면(패널과 무대가 나란히 선 줄)의 가로 · 세로. 재기 전에는 0 — 그때는 상한만 본다.
  const [viewWidth, setViewWidth] = useState(0);
  const [viewHeight, setViewHeight] = useState(0);
  useLayoutEffect(() => {
    const view = gripRef.current?.parentElement;
    if (!view) return undefined;
    const measure = () => { setViewWidth(view.clientWidth); setViewHeight(view.clientHeight); };
    measure();
    // 창이나 사이드바가 바뀔 때만 온다(패널을 끄는 동안에는 이 줄의 크기가 그대로라 오지 않는다).
    const observer = new ResizeObserver(measure);
    observer.observe(view);
    return () => observer.disconnect();
  }, []);
  // 끌고 있는 폭(null 이면 끌고 있지 않다).
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const drag = useRef<{ x: number; from: number; to: number; moved: boolean } | null>(null);
  const canWiden = officePanelCanWiden(viewWidth, spec);
  const shown = officePanelWidth(size, viewWidth, spec);
  const width = dragWidth ?? shown;
  const wide = width > spec.base;
  const fit = useMemo(() => officePanelFit(width, spec, viewHeight), [width, spec, viewHeight]);

  // 패널을 내려 둔 채 폭이 바뀌면 위쪽 목록이 다시 놓이면서 보던 것이 밀려난다(브라우저의 자리 지키기는 폭이 바뀐 상자에서는 쉰다).
  // 그래서 바꾸기 전에 맨 위에 보이던 것을 붙잡아 두고, 폭이 바뀔 때마다 그것을 같은 높이에 되돌려 놓는다. 맨 위까지 올라가 있으면 그대로 맨 위다.
  const anchor = useRef<{ el: Element; top: number } | null>(null);
  const holdView = useCallback(() => {
    anchor.current = null;
    const panel = gripRef.current?.nextElementSibling;
    if (!panel || panel.scrollTop === 0) return;
    const edge = panel.getBoundingClientRect(), at = document.elementFromPoint(edge.left + 40, edge.top + 16);
    const el = at && at !== panel && panel.contains(at) ? at : Array.from(panel.children).find((child) => child.getBoundingClientRect().bottom > edge.top + 16);
    if (el) anchor.current = { el, top: el.getBoundingClientRect().top };
  }, []);
  useLayoutEffect(() => {
    const held = anchor.current, panel = gripRef.current?.nextElementSibling;
    if (!held || !panel) return;
    panel.scrollTop += held.el.getBoundingClientRect().top - held.top;
    if (!drag.current) anchor.current = null;
  }, [width]);

  const finish = useCallback((commit: boolean) => {
    const held = drag.current;
    if (!held) return;
    drag.current = null;
    setDragWidth(null);
    // 끌던 폭 그대로 놓았으면 더 바뀔 것이 없다. 끊겨서 돌아가는 것이면 한 번 더 자리를 맞춘다.
    if (commit || held.to === held.from) anchor.current = null;
    if (commit && held.to !== held.from) onSize(officePanelSizeDragged(size, held.to, spec));
  }, [onSize, size, spec]);

  const grip = useMemo<OfficePanelSizing['grip']>(() => ({
    onPointerDown: (event) => {
      // 왼쪽 단추만. 오른쪽 · 가운데 단추는 무대의 시점 조작이 쓴다 — 여기서 먹지 않는다.
      if (event.button !== 0 || !canWiden) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      holdView();
      drag.current = { x: event.clientX, from: shown, to: shown, moved: false };
      setDragWidth(shown);
    },
    // 글자가 골라지거나 포커스가 옮겨 가지 않게. 포인터 사건에서 막지 않는다 — 그러면 mousedown 이 아예 오지 않아, 손잡이에 떠 있던
    // 앱의 말풍선(누르면 닫힌다)이 끄는 내내 패널 위에 남는다.
    onMouseDown: (event) => event.preventDefault(),
    onPointerMove: (event) => {
      const held = drag.current;
      if (!held) return;
      // 왼쪽 단추가 벌써 떨어져 있다(놓는 것을 듣지 못했거나 다른 단추와 함께 눌렀다): 지금 폭에서 끝낸다 — 누르지 않았는데 따라다니지 않게.
      if ((event.buttons & 1) === 0) { finish(true); return; }
      // 누르다 손이 조금 흔들린 것은 끌기가 아니다(두 번 눌러 보통 크기로 갈 때마다 기억한 폭이 조금씩 달라지지 않게).
      if (!officePanelGripMoved(event.clientX - held.x, held.moved)) return;
      held.moved = true;
      // 패널은 오른쪽에 붙어 있다: 왼쪽으로 끈 만큼 넓어진다. (마우스 움직임은 한 장에 한 번 온다 — 따로 모으지 않는다.)
      held.to = officePanelDragWidth(held.from + (held.x - event.clientX), viewWidth, spec);
      setDragWidth(held.to);
    },
    onPointerUp: () => finish(true),
    // 끌다가 끊기면(창이 가려짐 등) 끌기 전의 폭으로 돌아간다. 놓은 뒤에 오는 '붙잡기 풀림'은 이미 끝난 뒤라 아무 일도 없다.
    onPointerCancel: () => finish(false),
    onLostPointerCapture: () => finish(false),
    onDoubleClick: () => { if (shown > spec.base) { holdView(); onSize({ wide: false, width: size.width }); } },
  }), [canWiden, shown, viewWidth, spec, finish, holdView, onSize, size.width]);

  const toggle = useCallback(() => { if (canWiden) { holdView(); onSize(officePanelSizeToggled({ wide, width: size.width })); } }, [canWiden, holdView, onSize, wide, size.width]);
  const style = useMemo<CSSProperties | undefined>(() => (width === spec.base ? undefined : { flexBasis: width, width }), [width, spec.base]);
  const className = useCallback((base: string) => (fit.roomy ? `${base} office-deco--roomy` : base), [fit.roomy]);

  return { width, wide, canWiden, dragging: dragWidth !== null, fit, viewHeight, style, className, toggle, gripRef, grip };
}

/**
 * 패널 왼쪽 가장자리의 손잡이: 끌어서 폭을 맞추고, 두 번 누르면 보통 폭으로 돌아간다. 평소에는 보이지 않고(가는 띠), 올리면
 * 커서가 바뀌고 가장자리에 줄이 선다. aside 바로 앞에 둔다 — 폭이 없는 칸이라 줄의 놓임을 바꾸지 않는다.
 * 마우스로만 쓰는 것이라 화면 읽기 프로그램에는 알리지 않는다(같은 일을 '크게 보기' 단추가 한다).
 */
export function OfficePanelGrip({ sizing }: { sizing: OfficePanelSizing }) {
  return (
    <div ref={sizing.gripRef} className="office-panel-grip" data-dragging={sizing.dragging ? '' : undefined} data-off={sizing.canWiden ? undefined : ''} aria-hidden="true">
      <div className="office-panel-grip-bar" title="끌어서 폭 맞추기 · 두 번 누르면 보통 크기" {...sizing.grip} />
    </div>
  );
}

/**
 * '크게 보기' 단추(패널 머리에 둔다): 보통 ↔ 크게. 눌려 있으면 크게 보는 중이다. 창이 좁아 크게 볼 수 없으면 흐려진다
 * (꺼 두지는 않는다 — 꺼진 단추는 포커스를 문서 바닥으로 떨어뜨린다).
 */
export function OfficePanelSizeButton({ sizing }: { sizing: OfficePanelSizing }) {
  return (
    <button
      type="button" className="office-deco-btn office-panel-size" aria-pressed={sizing.wide} aria-disabled={!sizing.canWiden}
      title={sizing.canWiden ? '패널을 크게 봅니다. 왼쪽 가장자리를 끌어 폭을 맞출 수도 있어요.' : '창이 좁아서 지금은 크게 볼 수 없어요.'}
      // 마우스로 눌러도 포커스가 옮겨 가지 않게(걷던 키 · 그림판의 키가 그대로 듣는다). 키보드로는 Tab 으로 와서 Enter · Space.
      onMouseDown={(event) => event.preventDefault()}
      onClick={sizing.toggle}
    >
      크게 보기
    </button>
  );
}
