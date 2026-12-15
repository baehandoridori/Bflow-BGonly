/**
 * 공지 게시판 패널 — 코르크 판에 메모지를 붙이고, 고치고, 지우고, 끌어서 옮긴다.
 *
 * - 메모지와 서버에 닿는 일은 domain/officeNoticeBoard.ts 의 OfficeNoticeBoard 가 쥔다(바로 보이고, 실패하면 되돌린다). 이 파일은 그리기와 조작만 한다.
 * - 왼쪽이 게시판, 오른쪽이 한 장을 읽거나 쓰는 자리다. 메모지를 누르면 오른쪽에 전체 글과 단추(고치기·고정·지우기)가 나온다.
 *   단추는 할 수 있는 사람에게만 보인다(고치기 = 붙인 사람, 지우기 = 붙인 사람과 관리자, 고정 = 관리자). 마지막 판정은 서버가 한다.
 * - 옮기기: 마우스로 끌거나, 메모지에 포커스를 두고 방향키(Shift 와 함께면 크게). 끄는 동안에는 transform 만 바꾸고, 놓을 때 한 번 저장한다.
 *   고정된 메모는 관리자만 옮긴다.
 * - Esc: 글자 칸에서는 그 칸에서 나오고, 쓰는 자리가 열려 있으면 그것만 닫고, 그다음에 패널이 닫힌다.
 * - 서버에 아직 적용되지 않았으면 '서버 적용 전'이라고만 보여 준다. '다시 확인'을 누를 때만 한 번 더 읽는다.
 * - 종이의 색은 메모의 색 그대로다(그림의 색 — 인라인). 그 밖의 색은 토큰만 쓴다(office.css).
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, FormEvent, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import {
  OFFICE_NOTE_BODY_MAX, OFFICE_NOTE_COLORS, OFFICE_NOTE_COLOR_NAMES, OFFICE_NOTE_INK, OFFICE_NOTE_SIZE, OFFICE_NOTE_TITLE_MAX, OFFICE_NOTES_MAX, OFFICE_NOTES_REFUSAL, OFFICE_NOTICE_CORK, canDeleteOfficeNote,
  canEditOfficeNote, canMoveOfficeNote, canPinOfficeNote, officeNoteCharCount, officeNotePaper, officeNoteSize, sanitizeOfficeNoteBody, sanitizeOfficeNoteTitle,
} from '@/shared/officeNotes';
import type { OfficeNoteColor, OfficeNoteDraft, OfficeNoteRow } from '@/shared/officeNotes';
import { officeNoteSpot } from '../domain/officeNoticeBoard';
import type { OfficeNoticeBoard } from '../domain/officeNoticeBoard';
import type { OfficeScreenRect } from '../render/OfficeStage';
import { OfficeBoardPanel } from './OfficeBoardPanel';
import './office-sticky.css';

/** 게시판 위의 메모지 한 장의 크기(px)와, 판의 가장자리에서 띄우는 틈. */
const NOTE_W = 132, NOTE_H = 112, EDGE = 4;
/** 이만큼 움직여야 끌기로 본다(누르기와 가르는 턱, px). */
const DRAG_START = 4;
/** 방향키 한 번에 옮기는 거리(판에 대한 비)와, 멈춘 뒤 저장하기까지 기다리는 시간. */
const NUDGE = 0.02, NUDGE_BIG = 0.1, NUDGE_SAVE_MS = 450;

/**
 * 오른쪽 자리에 열어 둔 것. 고치기의 base 는 고치기 시작할 때 본 버전이다 — 쓰는 동안 다른 곳에서 바뀌면 저장할 때 서버가 거절한다.
 * '다른 곳에서 먼저 바뀌었다'는 알림을 받고 다시 열린 자리의 base 는 그 알림과 함께 새로 읽은 버전이다(새 내용을 보고 덮는 것).
 */
type Side = { type: 'read' } | { type: 'add' } | { type: 'edit'; id: string; base: number };
interface Draft { title: string; body: string; color: OfficeNoteColor }
const EMPTY_DRAFT: Draft = { title: '', body: '', color: 'yellow' };

function dayLabel(iso: string): string {
  const at = new Date(iso);
  return Number.isFinite(at.getTime()) ? `${at.getMonth() + 1}월 ${at.getDate()}일` : '';
}

function noteLabel(note: OfficeNoteRow, fresh: boolean): string {
  const head = note.title || note.body.split('\n')[0] || '메모';
  return `${fresh ? '새 메모. ' : ''}${note.pinned ? '고정된 메모. ' : ''}${head} — ${note.created_by_name}`;
}

/**
 * 메모지의 왼쪽 위 자리(판 안으로 당긴다). 벽의 판(render/officeBoardPaint.ts)과 같은 규칙이다.
 * size 는 크기 배율(v1.163.0) — 1 이면 예전과 글자 하나 다르지 않다. 1 이 아니면 글자도 그만큼 키운다(.is-sized, office-sticky.css).
 */
function noteStyle(x: number, y: number, color: string, size = 1): CSSProperties {
  const w = Math.round(NOTE_W * size), h = Math.round(NOTE_H * size);
  return {
    left: `clamp(${EDGE}px, calc(${x * 100}% - ${w / 2}px), calc(100% - ${w + EDGE}px))`,
    top: `clamp(${EDGE}px, calc(${y * 100}% - ${h / 2}px), calc(100% - ${h + EDGE}px))`,
    width: w, height: h, background: officeNotePaper(color), color: OFFICE_NOTE_INK,
    ...(size === 1 ? {} : { '--office-note-scale': size } as CSSProperties),
  };
}

/** 모서리를 끌어 바꾸는 크기: 가운데는 그대로라 모서리는 늘어난 것의 반만 움직인다 — 포인터를 따라가게 두 배로 친다. */
function sizeFromDrag(from: number, dx: number, dy: number): number {
  const grown = from + 2 * Math.max(dx / NOTE_W, dy / NOTE_H);
  return Math.round(Math.min(OFFICE_NOTE_SIZE.max, Math.max(OFFICE_NOTE_SIZE.min, grown)) * 100) / 100;
}
/** 크기 단추 한 번에 바꾸는 만큼. */
const SIZE_STEP = 0.2;

export interface OfficeNoticePanelProps {
  title: string;
  board: OfficeNoticeBoard;
  user: { id: string; role?: string } | null;
  /** 이 시각보다 뒤에 남이 붙인 메모에 '새' 딱지를 단다(패널을 열 때의 '마지막으로 본 때'). 본 적이 없으면 null. */
  freshSince: string | null;
  from: OfficeScreenRect | null;
  reduce: boolean;
  onClose: () => void;
}

export function OfficeNoticePanel({ title, board, user, freshSince, from, reduce, onClose }: OfficeNoticePanelProps) {
  const state = useSyncExternalStore(board.subscribe, board.getState);
  const { status, notes, message } = state;
  const boardRef = useRef<HTMLUListElement>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [side, setSide] = useState<Side>({ type: 'read' });
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  /** 쓰다 만 새 메모. 고치기를 열었다 닫아도 남는다(패널을 닫으면 사라진다). */
  const addDraft = useRef<Draft>(EMPTY_DRAFT);
  /** 고치기를 열 때의 내용. 그대로 저장을 누르면 보내지 않는다(실패해서 다시 열린 자리에서는 null — 그대로 눌러도 보낸다). */
  const editStart = useRef<Draft | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  /** 방향키로 옮기는 중인 자리(아직 저장 전). */
  const [nudge, setNudge] = useState<{ id: string; x: number; y: number } | null>(null);
  const nudgeRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const nudgeTimer = useRef<number | null>(null);
  const drag = useRef<{ id: string; pointer: number; startX: number; startY: number; centerX: number; centerY: number; x: number; y: number; moved: boolean } | null>(null);
  const skipClick = useRef(false);
  /** 모서리를 끄는 중인 크기(놓을 때 한 번 저장한다). */
  const sizing = useRef<{ id: string; pointer: number; startX: number; startY: number; from: number; size: number } | null>(null);
  const [sizeDraft, setSizeDraft] = useState<{ id: string; size: number } | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const boardLive = useRef(board);
  boardLive.current = board;

  const selected = selectedId ? notes.find((note) => note.id === selectedId) ?? null : null;
  const editing = side.type === 'edit' ? notes.find((note) => note.id === side.id) ?? null : null;
  const freshAt = freshSince ? Date.parse(freshSince) : 0;
  const isFresh = (note: OfficeNoteRow) => !!user && note.created_by !== user.id && Date.parse(note.created_at) > (Number.isFinite(freshAt) ? freshAt : 0);

  // 고르거나 고치던 메모가 지워졌으면(남이 지웠거나 되돌려졌으면) 읽는 자리로 돌아간다.
  useEffect(() => {
    if (selectedId && !selected) setSelectedId(null);
    if (side.type === 'edit' && !editing) setSide({ type: 'read' });
    if (confirmId && !notes.some((note) => note.id === confirmId)) setConfirmId(null);
  }, [selectedId, selected, side, editing, confirmId, notes]);

  // 쓰는 자리가 열리면 제목 칸으로 간다.
  const sideKey = side.type === 'edit' ? `edit:${side.id}` : side.type;
  useEffect(() => {
    if (sideKey !== 'read') titleRef.current?.focus({ preventScroll: true });
  }, [sideKey]);

  const commitNudge = useCallback(() => {
    if (nudgeTimer.current !== null) { window.clearTimeout(nudgeTimer.current); nudgeTimer.current = null; }
    const pending = nudgeRef.current;
    if (!pending) return;
    nudgeRef.current = null;
    setNudge(null);
    void boardLive.current.move(pending.id, pending.x, pending.y);
  }, []);
  // 패널이 닫힐 때 방향키로 옮기던 것이 남아 있으면 저장한다.
  useEffect(() => () => {
    if (nudgeTimer.current !== null) window.clearTimeout(nudgeTimer.current);
    const pending = nudgeRef.current;
    nudgeRef.current = null;
    if (pending) void boardLive.current.move(pending.id, pending.x, pending.y);
  }, []);

  const openAdd = () => {
    board.clearMessage();
    setDraft(addDraft.current);
    setSide({ type: 'add' });
  };
  const openEdit = (note: OfficeNoteRow) => {
    board.clearMessage();
    const start: Draft = { title: note.title, body: note.body, color: (OFFICE_NOTE_COLORS as readonly string[]).includes(note.color) ? note.color as OfficeNoteColor : 'yellow' };
    editStart.current = start;
    setDraft(start);
    setSide({ type: 'edit', id: note.id, base: note.version });
  };
  const closeSide = () => {
    if (side.type === 'add') addDraft.current = draft;
    setSide({ type: 'read' });
  };
  const changeDraft = (next: Draft) => {
    setDraft(next);
    if (side.type === 'add') addDraft.current = next;
  };

  const cleanTitle = sanitizeOfficeNoteTitle(draft.title), cleanBody = sanitizeOfficeNoteBody(draft.body);
  const titleCount = officeNoteCharCount(cleanTitle), bodyCount = officeNoteCharCount(cleanBody);
  const draftProblem = titleCount > OFFICE_NOTE_TITLE_MAX ? `제목은 ${OFFICE_NOTE_TITLE_MAX}자까지예요.`
    : bodyCount > OFFICE_NOTE_BODY_MAX ? `글은 ${OFFICE_NOTE_BODY_MAX}자까지예요.`
      : titleCount === 0 && bodyCount === 0 ? '제목이나 글을 적어 주세요.' : '';
  const full = notes.length >= OFFICE_NOTES_MAX;

  const sideLive = useRef(side);
  sideLive.current = side;
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (draftProblem) return;
    const sending: OfficeNoteDraft = { title: draft.title, body: draft.body, color: draft.color }, keep = draft;
    if (side.type === 'add') {
      const spot = officeNoteSpot(notes);
      addDraft.current = EMPTY_DRAFT;
      setSide({ type: 'read' });
      void board.add(sending, spot.x, spot.y).then((result) => {
        // 붙이지 못했으면 쓴 글을 잃지 않게 쓰는 자리를 다시 연다(그 사이 다른 것을 쓰기 시작했으면 그대로 둔다).
        if (result.ok || !alive.current || addDraft.current !== EMPTY_DRAFT) return;
        addDraft.current = keep;
        if (sideLive.current.type === 'read') { setDraft(keep); setSide({ type: 'add' }); }
      });
    } else if (side.type === 'edit') {
      const id = side.id, base = side.base, before = editing, start = editStart.current;
      setSide({ type: 'read' });
      setSelectedId(id);
      // 바꾼 것이 없으면 보내지 않는다(연 그대로이거나, 지금 붙어 있는 내용과 같거나).
      const same = (other: { title: string; body: string; color: string }) => other.title === cleanTitle && other.body === cleanBody && other.color === draft.color;
      if ((start && same(start)) || (before && same(before))) return;
      void board.edit(id, sending, base).then((result) => {
        // 고치지 못했으면 쓴 글을 들고 고치는 자리를 다시 연다. 메모가 사라졌으면 위의 effect 가 닫는다.
        if (result.ok || !alive.current || sideLive.current.type !== 'read') return;
        editStart.current = null;
        setDraft(keep);
        // 다른 곳에서 먼저 바뀌어 거절됐으면 그 알림과 함께 새 내용이 읽혀 있다: 다시 저장하면 그 버전을 보고 덮는 것으로 친다
        // (그 뒤에 또 바뀌면 다시 거절된다). 그 밖의 실패는 처음 본 버전 그대로.
        const shown = result.message === OFFICE_NOTES_REFUSAL.conflict ? boardLive.current.getState().notes.find((note) => note.id === id)?.version : undefined;
        setSide({ type: 'edit', id, base: shown ?? base });
      });
    }
  };

  const remove = (note: OfficeNoteRow) => {
    setConfirmId(null);
    setSelectedId(null);
    void board.remove(note.id);
  };

  // ── 끌어서 옮기기 ──
  const onPaperDown = (event: ReactPointerEvent<HTMLButtonElement>, note: OfficeNoteRow) => {
    if (event.button !== 0 || !canMoveOfficeNote(note, user)) return;
    const host = boardRef.current, paper = event.currentTarget.parentElement;
    if (!host || !paper) return;
    commitNudge();
    const base = host.getBoundingClientRect(), box = paper.getBoundingClientRect();
    drag.current = {
      id: note.id, pointer: event.pointerId, startX: event.clientX, startY: event.clientY,
      centerX: box.left + box.width / 2 - base.left, centerY: box.top + box.height / 2 - base.top, x: note.pos_x, y: note.pos_y, moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPaperMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current, host = boardRef.current, paper = event.currentTarget.parentElement;
    if (!d || d.pointer !== event.pointerId || !host || !paper) return;
    // 끌던 메모지가 그 사이 사라졌으면(남이 지움) 붙잡아 둔 포인터도 풀린다 — 그 끌기를 다른 메모지에 이어 붙이지 않는다.
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) { drag.current = null; return; }
    const dx = event.clientX - d.startX, dy = event.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_START) return;
    d.moved = true;
    const w = host.clientWidth, h = host.clientHeight;
    // 메모지가 판 밖으로 나가지 않게 가운데 점을 안쪽에 둔다.
    const cx = Math.min(w - NOTE_W / 2 - EDGE, Math.max(NOTE_W / 2 + EDGE, d.centerX + dx)), cy = Math.min(h - NOTE_H / 2 - EDGE, Math.max(NOTE_H / 2 + EDGE, d.centerY + dy));
    d.x = w > 0 ? cx / w : d.x; d.y = h > 0 ? cy / h : d.y;
    paper.style.transform = `translate(${cx - d.centerX}px, ${cy - d.centerY}px)`;
    paper.classList.add('is-dragging');
  };
  const endDrag = (event: ReactPointerEvent<HTMLButtonElement>, save: boolean) => {
    const d = drag.current, paper = event.currentTarget.parentElement;
    if (!d || d.pointer !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!d.moved) return;
    skipClick.current = true; // 끌고 놓은 것은 누르기가 아니다
    if (save) void board.move(d.id, d.x, d.y);
    if (paper) { paper.style.transform = ''; paper.classList.remove('is-dragging'); }
  };

  // ── 모서리를 끌어 크기 바꾸기(붙인 사람만 — 고치기와 같다) ──
  const onGripDown = (event: ReactPointerEvent<HTMLSpanElement>, note: OfficeNoteRow) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    commitNudge();
    const from = officeNoteSize(note);
    sizing.current = { id: note.id, pointer: event.pointerId, startX: event.clientX, startY: event.clientY, from, size: from };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onGripMove = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const s = sizing.current;
    if (!s || s.pointer !== event.pointerId) return;
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) { sizing.current = null; setSizeDraft(null); return; }
    s.size = sizeFromDrag(s.from, event.clientX - s.startX, event.clientY - s.startY);
    setSizeDraft({ id: s.id, size: s.size });
  };
  const endGrip = (event: ReactPointerEvent<HTMLSpanElement>, save: boolean) => {
    const s = sizing.current;
    if (!s || s.pointer !== event.pointerId) return;
    sizing.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (save && s.size !== s.from) void board.resize(s.id, s.size);
    setSizeDraft(null);
  };
  const stepSize = (note: OfficeNoteRow, step: number) => {
    const next = Math.round(Math.min(OFFICE_NOTE_SIZE.max, Math.max(OFFICE_NOTE_SIZE.min, officeNoteSize(note) + step)) * 100) / 100;
    if (next !== officeNoteSize(note)) void board.resize(note.id, next);
  };

  const onPaperKey = (event: ReactKeyboardEvent<HTMLButtonElement>, note: OfficeNoteRow) => {
    const step = event.shiftKey ? NUDGE_BIG : NUDGE;
    const move = event.key === 'ArrowLeft' ? [-step, 0] : event.key === 'ArrowRight' ? [step, 0] : event.key === 'ArrowUp' ? [0, -step] : event.key === 'ArrowDown' ? [0, step] : null;
    if (!move || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    if (!canMoveOfficeNote(note, user)) return;
    const at = nudgeRef.current?.id === note.id ? nudgeRef.current : { id: note.id, x: note.pos_x, y: note.pos_y };
    if (nudgeRef.current && nudgeRef.current.id !== note.id) commitNudge();
    const next = { id: note.id, x: Math.min(1, Math.max(0, at.x + move[0])), y: Math.min(1, Math.max(0, at.y + move[1])) };
    nudgeRef.current = next;
    setNudge(next);
    if (nudgeTimer.current !== null) window.clearTimeout(nudgeTimer.current);
    nudgeTimer.current = window.setTimeout(commitNudge, NUDGE_SAVE_MS);
  };

  const headStatus = status === 'ready'
    ? (message || `메모 ${notes.length}장 · 끌어서 옮길 수 있어요`)
    : status === 'not-ready' ? '서버 적용 전' : status === 'error' ? '읽지 못했어요' : '읽는 중…';
  const canAdd = status === 'ready' && !full;

  return (
    <OfficeBoardPanel
      title={title}
      from={from}
      reduce={reduce}
      onClose={onClose}
      size={status === 'not-ready' || status === 'error' ? 'small' : 'mid'}
      onEscape={() => { if (side.type === 'read') return false; closeSide(); return true; }}
      status={<span className={message && status === 'ready' ? 'office-notes-alert' : undefined}>{headStatus}</span>}
      actions={status === 'ready' ? (
        <button type="button" className="office-deco-btn office-deco-btn--main" aria-disabled={!canAdd} title={full ? '게시판이 가득 찼어요. 지난 메모를 지운 뒤에 붙여 주세요.' : undefined} onClick={() => { if (canAdd) openAdd(); }}>
          메모 붙이기
        </button>
      ) : undefined}
    >
      {status === 'loading' && <div className="office-board-empty"><p>메모를 읽는 중이에요…</p></div>}
      {status === 'not-ready' && (
        <div className="office-board-empty">
          <p className="office-board-big">서버 적용 전이에요</p>
          <p>공지 게시판은 서버 준비가 끝나면 열려요. 준비가 끝났다는 안내를 받았다면 아래 단추로 다시 확인해 주세요.</p>
          <button type="button" className="office-deco-btn" onClick={() => board.retry()}>다시 확인</button>
        </div>
      )}
      {status === 'error' && (
        <div className="office-board-empty" role="alert">
          <p className="office-board-big">메모를 읽지 못했어요</p>
          <p>{state.problem}</p>
          <button type="button" className="office-deco-btn" onClick={() => board.retry()}>다시 불러오기</button>
        </div>
      )}
      {status === 'ready' && (
        <div className="office-notes" data-office-keys="">
          <ul ref={boardRef} className="office-notes-board" style={{ background: OFFICE_NOTICE_CORK }} aria-label="게시판에 붙은 메모지. 방향키로 옮길 수 있습니다.">
            {notes.length === 0 && <li className="office-notes-none">아직 붙은 메모가 없어요. 오른쪽 위의 ‘메모 붙이기’로 첫 메모를 붙여 보세요.</li>}
            {notes.map((note) => {
              const at = nudge?.id === note.id ? nudge : { x: note.pos_x, y: note.pos_y }, fresh = isFresh(note), movable = canMoveOfficeNote(note, user);
              const size = sizeDraft?.id === note.id ? sizeDraft.size : officeNoteSize(note), sizable = board.canResize && canEditOfficeNote(note, user);
              return (
                <li key={note.id} className={`office-note${note.id === selectedId ? ' is-selected' : ''}${note.pinned ? ' is-pinned' : ''}${movable ? '' : ' is-fixed'}${size === 1 ? '' : ' is-sized'}${sizeDraft?.id === note.id ? ' is-sizing' : ''}`} style={noteStyle(at.x, at.y, note.color, size)}>
                  <button
                    type="button"
                    className="office-note-paper"
                    aria-pressed={note.id === selectedId}
                    aria-label={noteLabel(note, fresh)}
                    onPointerDown={(event) => onPaperDown(event, note)}
                    onPointerMove={onPaperMove}
                    onPointerUp={(event) => endDrag(event, true)}
                    onPointerCancel={(event) => endDrag(event, false)}
                    onKeyDown={(event) => onPaperKey(event, note)}
                    onBlur={commitNudge}
                    onClick={() => {
                      if (skipClick.current) { skipClick.current = false; return; }
                      setConfirmId(null);
                      setSelectedId(note.id);
                      if (side.type !== 'read') closeSide();
                    }}
                  >
                    {note.pinned && <span className="office-note-pin" aria-hidden="true" />}
                    {fresh && <span className="office-note-new" aria-hidden="true">새</span>}
                    {note.title && <strong className="office-note-title">{note.title}</strong>}
                    {note.body && <span className="office-note-text">{note.body}</span>}
                    <span className="office-note-by">{note.created_by_name}</span>
                  </button>
                  {sizable && (
                    <span
                      className="office-note-grip"
                      aria-hidden="true"
                      title="끌어서 크기 바꾸기"
                      onPointerDown={(event) => onGripDown(event, note)}
                      onPointerMove={onGripMove}
                      onPointerUp={(event) => endGrip(event, true)}
                      onPointerCancel={(event) => endGrip(event, false)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          <aside className="office-notes-side" aria-label={side.type === 'read' ? '고른 메모' : side.type === 'add' ? '새 메모 쓰기' : '메모 고치기'}>
            {side.type === 'read' && !selected && (
              <p className="office-notes-hint">
                메모지를 누르면 여기에서 전체 글을 읽을 수 있어요. 끌어서 옮기고, 내가 붙인 메모는 고치거나 지울 수 있어요.{board.canResize ? ' 내 메모는 오른쪽 아래 모서리를 끌면 크기도 바뀌어요.' : ''}
              </p>
            )}
            {side.type === 'read' && selected && (
              <article className="office-notes-read">
                <div className="office-notes-sheet" style={{ background: officeNotePaper(selected.color), color: OFFICE_NOTE_INK }}>
                  {selected.title && <h3>{selected.title}</h3>}
                  {selected.body && <p>{selected.body}</p>}
                </div>
                <p className="office-notes-meta">
                  {selected.created_by_name} · {dayLabel(selected.created_at)}{selected.version > 1 ? ' · 고침' : ''}{selected.pinned ? ' · 고정됨' : ''}
                </p>
                <div className="office-notes-acts">
                  {canEditOfficeNote(selected, user) && <button type="button" className="office-deco-btn" onClick={() => openEdit(selected)}>고치기</button>}
                  {canPinOfficeNote(user) && (
                    <button type="button" className="office-deco-btn" aria-pressed={selected.pinned} onClick={() => { void board.setPinned(selected.id, !selected.pinned); }}>
                      {selected.pinned ? '고정 풀기' : '고정'}
                    </button>
                  )}
                  {canDeleteOfficeNote(selected, user) && confirmId !== selected.id && (
                    <button type="button" className="office-deco-btn office-deco-btn--danger" onClick={() => setConfirmId(selected.id)}>지우기</button>
                  )}
                </div>
                {board.canResize && canEditOfficeNote(selected, user) && (
                  <div className="office-notes-size" role="group" aria-label="메모 크기">
                    <span>크기</span>
                    <button type="button" className="office-deco-btn" aria-label="작게" aria-disabled={officeNoteSize(selected) <= OFFICE_NOTE_SIZE.min} onClick={() => stepSize(selected, -SIZE_STEP)}>−</button>
                    <output aria-live="polite">{Math.round(officeNoteSize(selected) * 100)}%</output>
                    <button type="button" className="office-deco-btn" aria-label="크게" aria-disabled={officeNoteSize(selected) >= OFFICE_NOTE_SIZE.max} onClick={() => stepSize(selected, SIZE_STEP)}>+</button>
                  </div>
                )}
                {confirmId === selected.id && (
                  <div className="office-notes-confirm" role="alert">
                    <p>이 메모를 지울까요? 지우면 되돌릴 수 없어요.</p>
                    <div className="office-notes-acts">
                      <button type="button" className="office-deco-btn office-deco-btn--danger" onClick={() => remove(selected)}>지우기</button>
                      <button type="button" className="office-deco-btn" onClick={() => setConfirmId(null)}>그만두기</button>
                    </div>
                  </div>
                )}
              </article>
            )}
            {side.type !== 'read' && (
              <form className="office-notes-form" onSubmit={submit}>
                <label className="office-notes-field">
                  <span>제목 <small>{titleCount}/{OFFICE_NOTE_TITLE_MAX}</small></span>
                  <input ref={titleRef} type="text" value={draft.title} onChange={(event) => changeDraft({ ...draft, title: event.target.value })} placeholder="제목" autoComplete="off" spellCheck={false} />
                </label>
                <label className="office-notes-field">
                  <span>글 <small>{bodyCount}/{OFFICE_NOTE_BODY_MAX}</small></span>
                  <textarea value={draft.body} rows={7} onChange={(event) => changeDraft({ ...draft, body: event.target.value })} placeholder="전할 말을 적어 주세요" spellCheck={false} />
                </label>
                <fieldset className="office-notes-colors">
                  <legend>종이 색</legend>
                  {OFFICE_NOTE_COLORS.map((color) => (
                    <label key={color} className="office-notes-color" title={OFFICE_NOTE_COLOR_NAMES[color]}>
                      <input type="radio" name="office-note-color" value={color} checked={draft.color === color} onChange={() => changeDraft({ ...draft, color })} />
                      <span style={{ background: officeNotePaper(color) }} aria-hidden="true" />
                      <span className="office-notes-sr">{OFFICE_NOTE_COLOR_NAMES[color]}</span>
                    </label>
                  ))}
                </fieldset>
                <p className="office-notes-problem" role="status">{titleCount + bodyCount > 0 || side.type === 'edit' ? draftProblem : ''}</p>
                <div className="office-notes-acts">
                  <button type="submit" className="office-deco-btn office-deco-btn--main" aria-disabled={!!draftProblem}>{side.type === 'add' ? '붙이기' : '고친 대로 저장'}</button>
                  <button type="button" className="office-deco-btn" onClick={closeSide}>그만두기</button>
                </div>
              </form>
            )}
          </aside>
        </div>
      )}
    </OfficeBoardPanel>
  );
}
