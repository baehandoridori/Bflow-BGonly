/**
 * 벽의 보드를 열었을 때 사무실 위에 뜨는 패널 — 틀(OfficeBoardPanel)과, 일정표의 내용.
 * 화이트보드의 내용은 ui/OfficeWhiteboard.tsx 가, 공지 게시판의 내용은 ui/OfficeNoticeBoard.tsx 가 이 틀 안에 그린다.
 *
 * - 패널은 그 보드가 화면에 보이던 자리에서부터 커진다(OfficeGrow — 카메라가 다가가는 것을 갈음한다. 도트 세계는 정수 배로만
 *   커져서 카메라를 매끄럽게 당길 수 없다). 움직임 '최소'·OS 동작 줄이기에서는 바로 뜬다.
 * - 닫기: Esc · 닫기 단추 · 바깥 누르기 · F(무대가 받는다 — domain/officeInteract.ts 의 순서).
 *   패널 안에 열어 둔 것이 있으면(onEscape) Esc 는 그것부터 닫는다.
 * - 열려 있는 동안 포커스는 패널 안에 머문다(Tab 이 안에서 돈다). 닫으면 열기 전에 있던 곳으로 돌아간다.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import type { OfficeMonth } from '../domain/officeCalendar';
import { isOfficeTextEntry } from '../domain/officeInput';
import type { OfficeScreenRect } from '../render/OfficeStage';

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** from(화면의 네모)에서 target 의 자리까지 커지는 테두리. 내용은 담지 않는다 — 내용을 담은 것에는 transform 을 걸지 않는다. */
export function OfficeGrow({ from, targetRef, reduce }: { from: OfficeScreenRect | null; targetRef: RefObject<HTMLElement | null>; reduce: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current, target = targetRef.current, host = el?.offsetParent as HTMLElement | null;
    if (!el || !target || !host || !from || reduce) return;
    const to = target.getBoundingClientRect(), base = host.getBoundingClientRect();
    if (to.width < 1 || to.height < 1 || from.w < 1 || from.h < 1) return;
    el.style.left = `${to.left - base.left}px`; el.style.top = `${to.top - base.top}px`;
    el.style.width = `${to.width}px`; el.style.height = `${to.height}px`;
    el.style.setProperty('--office-grow-x', `${from.x - to.left}px`);
    el.style.setProperty('--office-grow-y', `${from.y - to.top}px`);
    el.style.setProperty('--office-grow-sx', String(from.w / to.width));
    el.style.setProperty('--office-grow-sy', String(from.h / to.height));
    el.classList.add('is-on');
    // 한 번만 잰다: 열릴 때의 자리에서 한 번 커지면 끝이다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!from || reduce) return null;
  return <div ref={ref} className="office-grow" aria-hidden="true" />;
}

/** 열려 있는 동안 포커스를 안에 두고, 닫히면 열기 전의 자리로 돌려준다. */
export function useOfficeFocusHold(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    return () => {
      if (before && before !== document.body && document.contains(before)) before.focus({ preventScroll: true });
    };
  }, [ref]);
}

/** Tab 이 패널 안에서 돌게 한다('어느 사무실을 쓸까요'도 같은 규칙을 쓴다 — ui/OfficeWhichDialog.tsx). */
export function keepTabInside(event: KeyboardEvent, panel: HTMLElement | null): void {
  if (!panel) return;
  const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE))
    .filter((el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true' && el.getClientRects().length > 0);
  const active = document.activeElement;
  if (items.length === 0) { event.preventDefault(); panel.focus({ preventScroll: true }); return; }
  const first = items[0], last = items[items.length - 1];
  if (!panel.contains(active)) { event.preventDefault(); first.focus(); }
  else if (event.shiftKey && (active === first || active === panel)) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
}

export interface OfficeBoardPanelProps {
  title: string;
  /** 그 보드가 화면에 보이던 자리. 없으면 가운데에서 바로 뜬다. */
  from: OfficeScreenRect | null;
  reduce: boolean;
  onClose: () => void;
  /** 패널의 크기: 화이트보드는 화면 가득(wide), 일정표와 공지 게시판은 중간(mid), 짧은 안내는 작게(small). */
  size: 'wide' | 'mid' | 'small';
  /** 제목 옆의 단추들. */
  actions?: ReactNode;
  /** 제목 아래 한 줄(지금 상태·방금 한 일). */
  status?: ReactNode;
  /** Esc 를 패널 안의 것(열어 둔 쓰는 자리 등)을 닫는 데 먼저 쓴다. 썼으면 true — 그때는 패널을 닫지 않는다. */
  onEscape?: () => boolean;
  children: ReactNode;
}

export function OfficeBoardPanel({ title, from, reduce, onClose, size, actions, status, onEscape, children }: OfficeBoardPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;
  useOfficeFocusHold(panelRef);
  // 포커스를 쥐고 있던 것이 화면에서 사라지면(닫힌 쓰는 자리의 단추, 지운 메모 등) 포커스가 문서 바닥으로 떨어진다 — 패널로 되가져온다.
  useEffect(() => {
    if (document.activeElement === document.body) panelRef.current?.focus({ preventScroll: true });
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Tab') { keepTabInside(event, panelRef.current); return; }
      if (event.key !== 'Escape') return;
      // 글자를 치는 칸에서의 Esc 는 그 칸에서 나오는 데 쓴다. 한 번 더 누르면 닫힌다.
      const active = document.activeElement as HTMLElement | null;
      if (isOfficeTextEntry(active) && panelRef.current?.contains(active)) { active?.blur(); panelRef.current?.focus({ preventScroll: true }); return; }
      event.preventDefault();
      if (escapeRef.current?.()) return;
      closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="office-over" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <OfficeGrow from={from} targetRef={panelRef} reduce={reduce} />
      <div ref={panelRef} className={`office-panel office-panel--${size}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header className="office-panel-head">
          <h2>{title}</h2>
          <div className="office-panel-status" role="status">{status}</div>
          <div className="office-panel-actions">{actions}</div>
          <button type="button" className="office-deco-btn" onClick={onClose}>닫기 <kbd>Esc</kbd></button>
        </header>
        <div className="office-panel-body">{children}</div>
      </div>
    </div>
  );
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
/** 한 날에 보여 주는 일정 수. 더 있으면 '+N'. */
const DAY_ROWS = 3;

/** 일정표: 이번 달의 팀 일정(읽기 전용). 고치는 것은 '캘린더 열기'로 간 기존 캘린더에서 한다. */
export function OfficeCalendarBody({ month }: { month: OfficeMonth | null }) {
  if (!month) return <div className="office-board-empty"><p>일정을 읽는 중이에요…</p></div>;
  return (
    <div className="office-cal">
      <table className="office-cal-grid">
        <caption className="office-cal-cap">
          {month.count > 0 ? `팀이 같이 보는 캘린더의 이번 달 일정 ${month.count}건 · 여기서는 보기만 합니다` : '이번 달에는 팀이 같이 보는 일정이 없어요 · 여기서는 보기만 합니다'}
        </caption>
        <thead>
          <tr>{WEEKDAYS.map((name, i) => <th key={name} scope="col" className={i === 0 ? 'is-sun' : undefined}>{name}</th>)}</tr>
        </thead>
        <tbody>
          {month.weeks.map((week) => (
            <tr key={week[0].date}>
              {week.map((day) => (
                <td key={day.date} className={`${day.inMonth ? '' : 'is-out'}${day.today ? ' is-today' : ''}`} aria-current={day.today ? 'date' : undefined}>
                  <span className={`office-cal-day${day.weekday === 0 ? ' is-sun' : ''}`}>{day.day}</span>
                  <ul className="office-cal-list">
                    {day.events.slice(0, DAY_ROWS).map((event) => (
                      <li key={event.id} title={event.time ? `${event.time} ${event.title}` : event.title}>
                        {/* 일정의 색 그대로(캘린더가 정한 색이다). */}
                        <i style={{ background: event.color }} aria-hidden="true" />
                        <span>{event.time ? `${event.time} ` : ''}{event.title}</span>
                      </li>
                    ))}
                    {day.events.length > DAY_ROWS && <li className="office-cal-more">+{day.events.length - DAY_ROWS}건</li>}
                  </ul>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
