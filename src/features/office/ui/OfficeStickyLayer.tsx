/**
 * 모니터 위의 쪽지(v1.163.0) — 책상 하나의 창(OfficeSpotPanel.tsx)의 모니터 그림 위에 쪽지를 붙이고, 끌어서 옮기고, 모서리로 크기를 바꾸고,
 * 눌러서 크게 읽고, 뗀다. 오른쪽 칸에는 다섯 색의 쪽지 묶음(끌어서 모니터에 놓는다)과 키보드로 붙이는 '붙이기' 단추가 있다.
 *
 * - 자리는 모니터 그림 안의 비(0~1)와 크기 배율(0.6~2)이다(shared/officeTogether.ts 의 OfficeSticky x · y · size). 자리가 없는 쪽지
 *   (v1.162.0 이 붙인 것)는 위 가장자리에 차례대로 놓인다(domain/officeSpot.ts 의 officeStickyPlaces).
 * - 옮기기 · 크기 · 떼기는 받은 사람 · 붙인 사람 · 사무실의 주인(officeCanUnstick). 마지막 판정은 서버가 한다.
 * - 끄는 동안에는 화면에서만 움직이고, 놓을 때 한 번 저장한다. 저장이 끝날 때까지 그 자리에 두고, 되지 않으면 돌아간다.
 * - 모니터 그림의 자리는 창의 '.office-spot-face' 의 첫 아이(그림이나 빈 판)를 재서 안다 — 낙서 쪽(Screen)의 속은 건드리지 않는다.
 * - 내 자리 화면(OfficeDeskMine.tsx)은 이 파일의 StickyFace · StickyReader 를 그대로 쓴다.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { OFFICE_NOTE_COLORS, OFFICE_NOTE_COLOR_NAMES, OFFICE_NOTE_INK, officeNoteCharCount, officeNotePaper } from '@/shared/officeNotes';
import type { OfficeNoteColor } from '@/shared/officeNotes';
import { OFFICE_STICKY, officeStickyClean } from '@/shared/officeTogether';
import type { OfficeSticky, OfficeStickyPlace } from '@/shared/officeTogether';
import {
  OFFICE_STICKY_SIDE, officeCanUnstick, officeSpotTime, officeStickFull, officeStickyFit, officeStickyFree, officeStickyPlaces, officeStickySame,
} from '../domain/officeSpot';
import './office-sticky.css';

/** 이만큼 움직여야 끌기로 본다(누르기와 가르는 턱, px). */
const DRAG_START = 4;
/** 쓰는 쪽지의 가장 작은 한 변(px) — 모니터가 작게 보여도 쓸 수 있게. */
const DRAFT_MIN = 128;
/** 저장이 끝난 뒤 화면의 자리를 서버의 것으로 넘기기까지(새 쪽지 목록이 먼저 닿게). */
const SETTLE_MS = 80;

export interface StickyHands {
  me: string;
  person: string;
  nameOf(id: string): string;
  host: boolean;
  canSave: boolean;
  papers: readonly OfficeSticky[];
  /** 됐으면 '' · 안 됐으면 까닭 한 줄. */
  onStick(text: string, color: string, place: OfficeStickyPlace): Promise<string>;
  onUnstick(id: string): Promise<string>;
  onMove(id: string, place: OfficeStickyPlace): Promise<string>;
}

interface Box { left: number; top: number; width: number; height: number }
interface Draft { color: OfficeNoteColor; place: OfficeStickyPlace; text: string; sending: boolean }
type Hold = { id: string; pointer: number; startX: number; startY: number; width: number; height: number; from: OfficeStickyPlace; place: OfficeStickyPlace; size: boolean; moved: boolean };
type Pad = { color: OfficeNoteColor; pointer: number; startX: number; startY: number; moved: boolean };

/** 그림의 자리(틀 안의 비 — transform 에 흔들리지 않게 offset 으로 잰다). */
function boxIn(picture: HTMLElement, root: HTMLElement): Box {
  let left = 0, top = 0, at: HTMLElement | null = picture;
  while (at && at !== root) {
    left += at.offsetLeft; top += at.offsetTop;
    const parent = at.offsetParent as HTMLElement | null;
    if (parent && parent !== root && !root.contains(parent)) break;
    at = parent;
  }
  return { left, top, width: picture.offsetWidth, height: picture.offsetHeight };
}

/** 쪽지 한 장의 왼쪽 위와 한 변(px). */
export function stickyRect(place: OfficeStickyPlace, width: number, height: number, sideMax = Infinity): { left: number; top: number; side: number } {
  const side = Math.min(OFFICE_STICKY_SIDE * width, sideMax) * place.size;
  return { left: place.x * width - side / 2, top: place.y * height - side / 2, side };
}
const fontOf = (side: number) => Math.max(8, Math.min(15, Math.round(side * 0.11)));
/** 줄의 높이(글자 크기의 배 — office-sticky.css 의 .office-sticky-paper line-height 와 같다)와 글 칸의 세로 비(위아래 여백 9% 씩을 뺀 것 — 같은 곳의 padding). */
const LINE = 1.3, ROOM = 0.82;
/** 쪽지 한 장에 들어가는 줄 수: 넘치면 마지막 줄 끝이 말줄임이다(글자 가운데서 잘리지 않게 — 줄 단위로 자른다). */
export const stickyLines = (side: number): number => Math.max(1, Math.floor((side * ROOM) / (fontOf(side) * LINE) + 1e-6));
const whoOf = (paper: OfficeSticky, me: string, nameOf: (id: string) => string) => (paper.by === me ? '나' : nameOf(paper.by));

/** 붙은 쪽지 한 장의 겉(글이 넘치면 잘린다 — 눌러서 크게 읽는다). */
export function StickyFace({ paper, side, label, className, style, children, ...hand }: {
  paper: OfficeSticky; side: number; label: string; className?: string; style?: CSSProperties; children?: ReactNode;
  onClick?(): void; onPointerDown?(event: ReactPointerEvent<HTMLButtonElement>): void; onPointerMove?(event: ReactPointerEvent<HTMLButtonElement>): void;
  onPointerUp?(event: ReactPointerEvent<HTMLButtonElement>): void; onPointerCancel?(event: ReactPointerEvent<HTMLButtonElement>): void;
}) {
  return (
    <div className={`office-sticky${className ? ` ${className}` : ''}`} style={{ ...style, width: side, height: side, background: officeNotePaper(paper.color), color: OFFICE_NOTE_INK }}>
      <button type="button" className="office-sticky-paper" aria-label={label} style={{ fontSize: fontOf(side) }} {...hand}>
        <span className="office-sticky-text" style={{ WebkitLineClamp: stickyLines(side) }}>{paper.text}</span>
      </button>
      {children}
    </div>
  );
}

/**
 * 읽는 자리의 포커스: 열리면 그 자리의 첫 단추로 옮기고, 돌려주는 함수(닫힐 때)는 열기 전에 포커스가 있던 곳(누른 쪽지)으로 되돌린다. 닫힐 때
 * 포커스가 그 자리 밖의 다른 것으로 이미 옮겨 갔으면(다른 것을 눌렀다) 건드리지 않는다. 열기 전의 것이 사라졌으면(떼었다) 되돌릴 곳이 없다.
 */
export function officeStickyReaderFocus(here: HTMLElement | null, doc: Pick<Document, 'activeElement' | 'body'>): () => void {
  const from = doc.activeElement as HTMLElement | null;
  here?.querySelector<HTMLElement>('button')?.focus();
  return () => {
    const now = doc.activeElement;
    if (from && from !== doc.body && from.isConnected && (!now || now === doc.body || !!here?.contains(now))) from.focus();
  };
}

/**
 * 묶음에서 쪽지를 끄는 사이 그 손을 떼거나 놓치면(pointerup · pointercancel) done — 창(window)이 받는다. 끄는 사이 책상이 차면(남이 붙였다) 묶음의
 * 단추가 사라져 그 단추의 손 떼기가 오지 않으므로, 그림자는 이것으로 치운다. 다른 손가락의 것은 넘긴다. 돌려주는 함수가 듣기를 그만둔다.
 */
export function officeStickyWatchRelease(target: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>, pointer: () => number | null, done: () => void): () => void {
  const drop = (event: Event) => {
    const id = pointer();
    if (id !== null && (event as PointerEvent).pointerId !== id) return;
    done();
  };
  target.addEventListener('pointerup', drop);
  target.addEventListener('pointercancel', drop);
  return () => { target.removeEventListener('pointerup', drop); target.removeEventListener('pointercancel', drop); };
}

/**
 * 크게 읽는 자리: 쪽지의 글 전부, 붙인 사람과 때, 떼기 · 닫기. 열리면 포커스가 이 자리의 첫 단추로 오고, 닫히면 누른 쪽지로 돌아간다 — 키보드로
 * 쪽지를 읽고 Esc 로 닫아도 제자리다(officeStickyReaderFocus).
 */
export function StickyReader({ paper, me, nameOf, canTake, busy, problem, onTake, onClose }: {
  paper: OfficeSticky; me: string; nameOf(id: string): string; canTake: boolean; busy: boolean; problem: string; onTake(): void; onClose(): void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => officeStickyReaderFocus(root.current, document), []);
  return (
    <div ref={root} className="office-sticky-read" role="group" aria-label="쪽지 읽기">
      <div className="office-sticky-sheet" style={{ background: officeNotePaper(paper.color), color: OFFICE_NOTE_INK }}>
        <p>{paper.text}</p>
        <small>{[paper.by === me ? '내가 붙임' : `${nameOf(paper.by)} 님이 붙임`, officeSpotTime(paper.at, Date.now())].filter(Boolean).join(' · ')}</small>
      </div>
      {problem && <p className="office-notes-problem" role="alert">{problem}</p>}
      <div className="office-notes-acts">
        {canTake && <button type="button" className="office-deco-btn office-deco-btn--danger" aria-disabled={busy} onClick={() => { if (!busy) onTake(); }}>떼기</button>}
        <button type="button" className="office-deco-btn" onClick={onClose}>닫기</button>
      </div>
    </div>
  );
}

export interface OfficeStickies {
  /** 모니터 쪽(낙서의 Screen)을 감싸는 틀에 단다. */
  monitorRef: RefObject<HTMLDivElement>;
  /** 모니터 그림 위에 얹는 층(틀 안에 그린다). */
  layer: ReactNode;
  /** 오른쪽 칸의 쪽지 묶음. */
  pads: ReactNode;
  /** 쓰는 쪽지나 크게 읽는 자리가 열려 있으면 닫고 참. */
  escape(): boolean;
}

/** shown: 모니터 쪽이 그려져 있는지(그리는 동안에는 없다). */
export function useOfficeStickies(hands: StickyHands, shown: boolean): OfficeStickies {
  const { me, person, nameOf, host, canSave, papers } = hands;
  const live = useRef(hands);
  live.current = hands;
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  // ── 모니터 그림의 자리 ──
  const monitorRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  useLayoutEffect(() => {
    const monitor = monitorRef.current, face = monitor?.querySelector<HTMLElement>('.office-spot-face');
    if (!shown || !monitor || !face) { setBox(null); return undefined; }
    const fit = () => {
      const picture = face.firstElementChild;
      setBox((before) => {
        const next = picture instanceof HTMLElement ? boxIn(picture, monitor) : null;
        return before && next && before.left === next.left && before.top === next.top && before.width === next.width && before.height === next.height ? before : next;
      });
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(face);
    return () => watch.disconnect();
  }, [shown]);
  const pictureRect = () => monitorRef.current?.querySelector('.office-spot-face')?.firstElementChild?.getBoundingClientRect() ?? null;

  // ── 쪽지들의 자리(저장을 기다리는 것과 끄는 중인 것은 화면의 자리) ──
  const [over, setOver] = useState<ReadonlyMap<string, OfficeStickyPlace>>(() => new Map());
  const [moving, setMoving] = useState<{ id: string; place: OfficeStickyPlace } | null>(null);
  const spots = useMemo(() => officeStickyPlaces(papers).map((spot) => {
    const place = moving?.id === spot.paper.id ? moving.place : over.get(spot.paper.id);
    return place ? { ...spot, ...place } : spot;
  }), [papers, over, moving]);
  const [problem, setProblem] = useState('');
  const [reading, setReading] = useState<string | null>(null);
  const [taking, setTaking] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [color, setColor] = useState<OfficeNoteColor>('yellow');
  const read = reading ? papers.find((paper) => paper.id === reading) ?? null : null;
  // 읽던 쪽지가 떨어졌으면(남이 뗐거나 열나흘이 지났다) 닫는다.
  useEffect(() => { if (reading && !read) setReading(null); }, [reading, read]);
  const full = officeStickFull(me, person, papers);
  const canStick = canSave && !full;
  const movable = (paper: OfficeSticky) => canSave && officeCanUnstick(me, host, person, paper);

  const settle = (id: string, place: OfficeStickyPlace, wait: number) => {
    window.setTimeout(() => { if (alive.current) setOver((before) => { if (before.get(id) !== place) return before; const next = new Map(before); next.delete(id); return next; }); }, wait);
  };
  const save = (id: string, place: OfficeStickyPlace) => {
    setOver((before) => new Map(before).set(id, place));
    setProblem('');
    void live.current.onMove(id, place).then((failed) => {
      if (!alive.current) return;
      if (failed) setProblem(failed);
      settle(id, place, failed ? 0 : SETTLE_MS);
    });
  };

  // ── 붙은 쪽지를 끌기(옮기기 · 모서리로 크기) ──
  const hold = useRef<Hold | null>(null), skipClick = useRef(false);
  const onHoldDown = (event: ReactPointerEvent<HTMLElement>, spot: (typeof spots)[number], size: boolean) => {
    if (event.button !== 0 || !movable(spot.paper)) return;
    if (size) event.stopPropagation();
    const rect = pictureRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const from = { x: spot.x, y: spot.y, size: spot.size };
    hold.current = { id: spot.paper.id, pointer: event.pointerId, startX: event.clientX, startY: event.clientY, width: rect.width, height: rect.height, from, place: from, size, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onHoldMove = (event: ReactPointerEvent<HTMLElement>) => {
    const h = hold.current;
    if (!h || h.pointer !== event.pointerId) return;
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) { hold.current = null; setMoving(null); return; }
    const dx = event.clientX - h.startX, dy = event.clientY - h.startY;
    if (!h.moved && Math.hypot(dx, dy) < DRAG_START) return;
    h.moved = true;
    // 크기: 가운데는 그대로라 모서리는 늘어난 것의 반만 움직인다 — 포인터를 따라가게 두 배로 친다.
    h.place = h.size
      ? officeStickyFit(h.from.x, h.from.y, h.from.size + (2 * Math.max(dx, dy)) / (OFFICE_STICKY_SIDE * h.width))
      : officeStickyFit(h.from.x + dx / h.width, h.from.y + dy / h.height, h.from.size);
    setMoving({ id: h.id, place: h.place });
  };
  const onHoldUp = (event: ReactPointerEvent<HTMLElement>, keep: boolean) => {
    const h = hold.current;
    if (!h || h.pointer !== event.pointerId) return;
    hold.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    setMoving(null);
    if (!h.moved) return;
    skipClick.current = !h.size; // 끌고 놓은 것은 누르기가 아니다(모서리는 쪽지 밖이라 누르기가 없다)
    if (keep && !officeStickySame(h.place, h.from)) save(h.id, h.place);
  };

  // ── 쓰는 쪽지 ──
  const startDraft = (one: OfficeNoteColor, place: OfficeStickyPlace) => {
    setReading(null);
    setProblem('');
    setColor(one);
    setDraft((before) => ({ color: one, place, text: before?.text ?? '', sending: false }));
  };
  const words = draft ? draft.text.replace(/\s+/g, ' ').trim() : '', count = officeNoteCharCount(words), tooLong = count > OFFICE_STICKY.text;
  const submit = async () => {
    const now = draft;
    if (!now || now.sending) return;
    const text = officeStickyClean(now.text);
    if (!text) { setDraft(null); return; } // 빈 쪽지는 붙지 않는다
    if (tooLong) return;
    setDraft({ ...now, sending: true });
    setProblem('');
    const failed = await live.current.onStick(text, now.color, now.place);
    if (!alive.current) return;
    if (failed) { setDraft((before) => (before ? { ...before, sending: false } : before)); setProblem(failed); } else setDraft(null);
  };
  const onWriteKey = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    // 쪽지는 한 줄이다: Enter 는 붙이기. Esc 는 그만두기(창이 닫히지 않게 여기서 쓴다).
    if (event.key === 'Enter') { event.preventDefault(); void submit(); }
    else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!draft?.sending) setDraft(null); }
  };

  // ── 오른쪽 칸의 묶음에서 한 장 떼어 끌기 ──
  const pad = useRef<Pad | null>(null), skipPad = useRef(false);
  const [ghost, setGhost] = useState<{ color: OfficeNoteColor; x: number; y: number; side: number } | null>(null);
  // 끄는 사이 책상이 차면(남이 붙였다) 묶음의 단추가 사라져 그 단추의 손 떼기가 오지 않는다: 손을 떼는 것은 창(window)이 받아 그림자를 치운다.
  // 단추가 있으면 단추의 것(onPadUp)이 먼저 돌아 끝내 두므로 여기서는 할 일이 없다.
  const dragging = ghost !== null;
  useEffect(() => (dragging ? officeStickyWatchRelease(window, () => pad.current?.pointer ?? null, () => { pad.current = null; setGhost(null); }) : undefined), [dragging]);
  const onPadDown = (event: ReactPointerEvent<HTMLButtonElement>, one: OfficeNoteColor) => {
    if (event.button !== 0 || !canStick) return;
    pad.current = { color: one, pointer: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPadMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const p = pad.current;
    if (!p || p.pointer !== event.pointerId) return;
    if (!p.moved && Math.hypot(event.clientX - p.startX, event.clientY - p.startY) < DRAG_START) return;
    p.moved = true;
    const rect = pictureRect();
    setGhost({ color: p.color, x: event.clientX, y: event.clientY, side: Math.max(24, (rect?.width ?? 0) * OFFICE_STICKY_SIDE) });
  };
  const onPadUp = (event: ReactPointerEvent<HTMLButtonElement>, keep: boolean) => {
    const p = pad.current;
    if (!p || p.pointer !== event.pointerId) return;
    pad.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    setGhost(null);
    if (!p.moved) return;
    skipPad.current = true;
    const rect = pictureRect();
    // 모니터 그림 위에 놓았을 때만 붙는다(밖에 놓으면 묶음으로 돌아간다).
    if (!keep || !rect || event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) return;
    startDraft(p.color, officeStickyFit((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height, 1));
  };

  const take = async (id: string) => {
    setTaking(true);
    setProblem('');
    const failed = await live.current.onUnstick(id);
    if (!alive.current) return;
    setTaking(false);
    if (failed) setProblem(failed); else setReading(null);
  };

  // ── 그리기 ── 쪽지는 그림 위의 층(area)에, 크게 읽는 자리는 모니터 쪽 가운데에(그림이 작아도 들어가게).
  const layer = shown && box ? (
    <>
    <div className="office-sticky-area" style={{ left: box.left, top: box.top, width: box.width, height: box.height }}>
      {spots.map((spot) => {
        const { left, top, side } = stickyRect(spot, box.width, box.height), can = movable(spot.paper), lifted = moving?.id === spot.paper.id;
        return (
          <StickyFace
            key={spot.paper.id} paper={spot.paper} side={side} style={{ left, top }}
            className={`${can ? 'is-movable' : ''}${lifted ? ' is-lifted' : ''}${reading === spot.paper.id ? ' is-open' : ''}`}
            label={`${whoOf(spot.paper, me, nameOf)}의 쪽지: ${spot.paper.text}`}
            onPointerDown={(event) => onHoldDown(event, spot, false)} onPointerMove={onHoldMove}
            onPointerUp={(event) => onHoldUp(event, true)} onPointerCancel={(event) => onHoldUp(event, false)}
            onClick={() => { if (skipClick.current) { skipClick.current = false; return; } setProblem(''); setReading(spot.paper.id); }}
          >
            {can && (
              <span className="office-sticky-grip" aria-hidden="true" title="끌어서 크기 바꾸기"
                onPointerDown={(event) => onHoldDown(event, spot, true)} onPointerMove={onHoldMove}
                onPointerUp={(event) => onHoldUp(event, true)} onPointerCancel={(event) => onHoldUp(event, false)} />
            )}
          </StickyFace>
        );
      })}
      {draft && (() => {
        const at = stickyRect(draft.place, box.width, box.height), side = Math.max(at.side, DRAFT_MIN);
        const left = box.width >= side ? Math.min(box.width - side, Math.max(0, at.left + (at.side - side) / 2)) : (box.width - side) / 2;
        const top = box.height >= side ? Math.min(box.height - side, Math.max(0, at.top + (at.side - side) / 2)) : (box.height - side) / 2;
        return (
          <div className="office-sticky is-draft" style={{ left, top, width: side, height: side, background: officeNotePaper(draft.color), color: OFFICE_NOTE_INK }}>
            <textarea
              className="office-sticky-write" aria-label="쪽지에 쓸 말(Enter 붙이기, Esc 그만두기)" value={draft.text} readOnly={draft.sending} autoFocus spellCheck={false}
              onChange={(event) => { const text = event.target.value; setDraft((before) => (before ? { ...before, text } : before)); setProblem(''); }}
              onKeyDown={onWriteKey}
              onBlur={() => setDraft((before) => (before && !before.sending && !officeStickyClean(before.text) ? null : before))}
            />
            <small className={`office-sticky-count${tooLong ? ' is-over' : ''}`}>{draft.sending ? '붙이는 중…' : `${count}/${OFFICE_STICKY.text} · Enter 붙이기`}</small>
          </div>
        );
      })()}
    </div>
    {read && (
      <>
        <div className="office-sticky-veil" onPointerDown={() => setReading(null)} />
        <StickyReader paper={read} me={me} nameOf={nameOf} canTake={movable(read)} busy={taking} problem={problem} onTake={() => void take(read.id)} onClose={() => setReading(null)} />
      </>
    )}
    </>
  ) : null;

  const pads = (
    <section className="office-spot-group" aria-labelledby="office-spot-papers">
      <h3 id="office-spot-papers">쪽지{papers.length > 0 && ` ${papers.length}장`}</h3>
      <p className="office-notes-hint">{papers.length === 0 ? '붙은 쪽지가 없어요.' : '모니터의 쪽지를 누르면 크게 읽어요.'}</p>
      {canSave && full && <p className="office-notes-hint">{full}</p>}
      {canSave && !full && (
        <>
          <div className="office-sticky-pads" role="group" aria-label="쪽지 색">
            {OFFICE_NOTE_COLORS.map((one) => (
              <button
                key={one} type="button" className="office-sticky-pad" aria-pressed={color === one} aria-label={`${OFFICE_NOTE_COLOR_NAMES[one]} 쪽지`} title="끌어서 모니터에 붙여요"
                style={{ background: officeNotePaper(one) }}
                onPointerDown={(event) => onPadDown(event, one)} onPointerMove={onPadMove}
                onPointerUp={(event) => onPadUp(event, true)} onPointerCancel={(event) => onPadUp(event, false)}
                onClick={() => { if (skipPad.current) { skipPad.current = false; return; } setColor(one); }}
              />
            ))}
          </div>
          <p className="office-notes-meta">쪽지를 끌어 모니터에 붙이고, 그 위에 바로 써요. 사무실에 들어온 사람은 누구나 읽을 수 있고, {OFFICE_STICKY.days}일 뒤 저절로 떨어져요.</p>
          <div className="office-spot-send">
            <span />
            <button type="button" className="office-deco-btn office-deco-btn--main" aria-disabled={!!draft} onClick={() => { if (!draft) startDraft(color, officeStickyFree(spots)); }}>붙이기</button>
          </div>
        </>
      )}
      {problem && !read && <p className="office-notes-problem" role="alert">{problem}</p>}
      {ghost && createPortal(
        <div className="office-sticky-ghost" aria-hidden="true" style={{ left: ghost.x - ghost.side / 2, top: ghost.y - ghost.side / 2, width: ghost.side, height: ghost.side, background: officeNotePaper(ghost.color) }} />,
        document.body,
      )}
    </section>
  );

  const escape = () => {
    if (draft) { if (!draft.sending) setDraft(null); return true; }
    if (reading) { setReading(null); return true; }
    return false;
  };
  return { monitorRef, layer, pads, escape };
}
