/**
 * 사무실 화이트보드의 그림판 — 종이 한 장(1920×1080)을 화면에 맞춰 보여 주고, 그 위에 그린다.
 *
 * 기존 화이트보드의 그림판(components/widgets/whiteboard/WhiteboardCanvas.tsx)을 고치지 않고 따로 둔다(팀 위젯은 그대로다).
 * 획의 자료와 같이 그리기는 기존 것을 그대로 쓴다 — 여기는 손을 뗄 때 '이 획들을 빼고 이 획들을 더한다'(OfficeWbOp)만 내놓는다.
 *
 * - 종이가 다 보이게 맞춘다(창 크기가 바뀌면 다시 맞춘다. 직접 확대하거나 옮긴 뒤에는 그대로 둔다). 종이 밖은 그려지지 않는다.
 * - 그리는 일은 바뀔 때만 한다: 다 그린 획(아래 캔버스)은 획 · 레이어 · 보이는 자리가 바뀔 때만, 그리는 중인 것(위 캔버스)은
 *   마우스가 움직일 때만. 가만히 있으면 아무것도 그리지 않는다.
 * - 펜: 손떨림을 조금 줄이고(officeWbSmooth), 손을 떼면 점을 다듬어(officeWbFinishFreehand) 한 번 내놓는다.
 *   펜 태블릿과 빠른 마우스가 한 화면 사이에 보낸 점들(getCoalescedEvents)도 받아 빠른 글씨가 각지지 않는다.
 * - 지우개: 긋는 동안은 종이색으로 덮어 보여 주고, 손을 떼면 닿은 획을 잘라 남은 토막으로 바꾼다(officeWbErase).
 *   지금 레이어의 획만 지운다. 펜 태블릿의 펜을 뒤집어 그으면 어느 도구에서든 지우개다.
 * - 도형(직선 · 화살표 · 네모 · 원): 끌어서 그린다. Shift 를 누르면 반듯하게. 브러시 획의 점들로 풀어 내놓는다.
 * - 고르기: 획을 누르거나 네모로 끌어 고르고, 고른 것을 끌어 옮긴다(옮긴 획은 새 id 를 받는다 — domain/officeWhiteboard.ts).
 * - 화면: 휠 = 마우스 자리를 붙잡고 확대 · 축소, Space 를 누른 채 끌기 · 휠 단추로 끌기 = 옮기기.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import type { StrokePoint, WhiteboardLayer, WhiteboardStroke } from '@/types/whiteboard';
import { createUuid } from '@/utils/createUuid';
import { isOfficeTextEntry } from '../domain/officeInput';
import {
  OFFICE_WB_PAGE, isOfficeWbShape, officeInkOn, officeShownInk, officeWbBounds, officeWbConstrain, officeWbFinishFreehand, officeWbFit,
  officeWbErase, officeWbInRect, officeWbLift, officeWbMove, officeWbPick, officeWbPresent, officeWbRectOf, officeWbShapePoints, officeWbSmooth, officeWbStroke,
  officeWbToPage, officeWbZoomAt,
} from '../domain/officeWhiteboard';
import type { OfficeWbOp, OfficeWbRect, OfficeWbShape, OfficeWbTool, OfficeWbView } from '../domain/officeWhiteboard';
import { paintOfficeWbStrokes } from '../render/officeWhiteboardPaint';

export interface OfficeWhiteboardCanvasHandle {
  /** 종이가 다 보이게 맞춘다. */
  fit: () => void;
  /** 화면 가운데를 붙잡고 한 단계 확대(+1) · 축소(-1). */
  zoomBy: (step: number) => void;
  /** 하던 것(그리던 획 · 도형 · 옮기기 · 네모 고르기)을 그만둔다. 그만둔 것이 있으면 true. */
  cancel: () => boolean;
}

export interface OfficeWhiteboardCanvasProps {
  strokes: WhiteboardStroke[];
  layers: WhiteboardLayer[];
  activeLayerId: string;
  /** 종이의 색. */
  bg: string;
  tool: OfficeWbTool;
  /** 펜의 색(저장하는 값). */
  color: string;
  /** 지금 도구의 굵기(종이의 점). */
  width: number;
  /** 지우개의 굵기 — 펜을 뒤집어(펜 뒤의 지우개) 그을 때 쓴다. */
  eraserWidth: number;
  userId: string;
  userName: string;
  /** 보기만 한다(옮기기 · 확대는 된다). */
  readOnly?: boolean;
  selection: ReadonlySet<string>;
  onSelect: (ids: string[]) => void;
  /** 한 번의 일을 내놓는다. select 가 있으면 그 획들을 고른 것으로 한다(옮긴 뒤). */
  onCommit: (op: OfficeWbOp, select?: string[]) => void;
  /** 보이는 자리가 바뀌었다(배율 표시와 다른 사람의 커서 자리에 쓴다). */
  onView: (view: OfficeWbView) => void;
  onNotice?: (text: string) => void;
  /** 내 커서의 자리(종이의 점) — 같이 그리는 보드에서 다른 사람에게 보여 준다. */
  onCursorMove?: (x: number, y: number) => void;
  onCursorLeave?: () => void;
  /** 그림판 위에 얹는 것(다른 사람의 커서). */
  overlay?: ReactNode;
}

type Gesture =
  | { kind: 'pan'; x: number; y: number }
  | { kind: 'draw'; tool: 'brush' | 'eraser'; width: number; points: StrokePoint[]; tip: StrokePoint }
  | { kind: 'shape'; shape: OfficeWbShape; a: StrokePoint; b: StrokePoint }
  | { kind: 'move'; strokes: WhiteboardStroke[]; lifted: WhiteboardStroke[]; from: StrokePoint; dx: number; dy: number; moved: boolean }
  | { kind: 'marquee'; a: StrokePoint; b: StrokePoint; add: boolean };

/** 손을 뗀 뒤, 내놓은 획이 목록에 들어와 아래 캔버스에 그려질 때까지 위 캔버스에 남겨 두는 것(한 장 깜빡이지 않게). */
type Settle = { points: StrokePoint[]; color: string; width: number } | { strokes: WhiteboardStroke[] } | null;

const WHEEL_STEP = 1.2;

/** 점검용 손잡이(개발 실행에서만 window.__bflowOfficeWb 로 열린다). */
interface OfficeWbDevHandle {
  stats: () => { strokes: number; points: number; selected: number; view: OfficeWbView | null; mainPaints: number; topPaints: number; lastMainMs: number; frames: number };
}
declare global {
  interface Window { __bflowOfficeWb?: OfficeWbDevHandle }
}

function cssColor(el: Element, name: string, alpha = 1): string {
  const value = getComputedStyle(el).getPropertyValue(name).trim();
  return value ? `rgb(${value} / ${alpha})` : `rgb(128 128 128 / ${alpha})`;
}

export const OfficeWhiteboardCanvas = forwardRef<OfficeWhiteboardCanvasHandle, OfficeWhiteboardCanvasProps>(function OfficeWhiteboardCanvas(props, ref) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLCanvasElement>(null);
  const topRef = useRef<HTMLCanvasElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const scratchRef = useRef<{ canvas: HTMLCanvasElement; g: CanvasRenderingContext2D } | null>(null);
  // 이벤트 안에서는 늘 가장 새 값을 본다.
  const propsRef = useRef(props);
  propsRef.current = props;
  const viewRef = useRef<OfficeWbView | null>(null);
  /** 종이를 화면에 맞춘 채인지(직접 확대하거나 옮기면 꺼진다). */
  const autoFitRef = useRef(true);
  const sizeRef = useRef({ w: 0, h: 0, dpr: 1 });
  const gestureRef = useRef<Gesture | null>(null);
  const settleRef = useRef<Settle>(null);
  /** 아래 캔버스에서 빼고 그릴 획(옮기는 중인 것). */
  const skipRef = useRef<ReadonlySet<string> | null>(null);
  const needRef = useRef({ main: true, top: true });
  const rafRef = useRef(0);
  const spaceRef = useRef(false);
  const pointerRef = useRef<{ x: number; y: number; inside: boolean }>({ x: 0, y: 0, inside: false });
  /** 펜 태블릿의 펜을 쓴 적이 있는지. 그 뒤로는 손바닥(터치)이 닿아도 그려지지 않는다. */
  const penSeenRef = useRef(false);
  /** 그린 횟수와 걸린 시간(점검용). */
  const tallyRef = useRef({ mainPaints: 0, topPaints: 0, lastMainMs: 0, frames: 0 });

  // ── 그리기 ──

  const paintMain = useCallback(() => {
    const main = mainRef.current, wrap = wrapRef.current, view = viewRef.current;
    const g = main?.getContext('2d');
    if (!main || !wrap || !g || !view) return;
    const { strokes, layers, bg } = propsRef.current, dpr = sizeRef.current.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, main.width, main.height);
    const scale = view.zoom * dpr, dx = view.panX * dpr, dy = view.panY * dpr, pw = OFFICE_WB_PAGE.w * scale, ph = OFFICE_WB_PAGE.h * scale;
    // 종이의 가장자리는 화면의 점에 딱 맞춘다(반쯤 걸친 점이 회색 줄로 보이지 않게).
    const x0 = Math.round(dx), y0 = Math.round(dy), x1 = Math.round(dx + pw), y1 = Math.round(dy + ph);
    g.fillStyle = bg; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    let scratch = scratchRef.current;
    if (strokes.some((stroke) => stroke.tool === 'eraser')) {
      // 지우개 자국이 있을 때만 레이어를 따로 그릴 캔버스를 둔다.
      if (!scratch) {
        const canvas = document.createElement('canvas'), sg = canvas.getContext('2d');
        if (sg) scratch = scratchRef.current = { canvas, g: sg };
      }
      if (scratch && (scratch.canvas.width !== main.width || scratch.canvas.height !== main.height)) { scratch.canvas.width = main.width; scratch.canvas.height = main.height; }
    }
    paintOfficeWbStrokes(g, scratch, { layers, strokes }, { bg, scale, dx, dy, pageW: OFFICE_WB_PAGE.w, pageH: OFFICE_WB_PAGE.h, skip: skipRef.current ?? undefined });
    // 종이의 가장자리(흰 종이와 밝은 화면이 붙어 보이지 않게).
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.strokeStyle = cssColor(wrap, '--color-bg-border'); g.lineWidth = 1;
    g.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
  }, []);

  /** 종이의 점으로 된 선 하나를 위 캔버스에 그린다(그리는 중인 획 · 도형). */
  const trace = useCallback((g: CanvasRenderingContext2D, points: StrokePoint[], color: string, width: number) => {
    const view = viewRef.current;
    if (!view || points.length === 0) return;
    const dpr = sizeRef.current.dpr;
    g.save();
    g.setTransform(view.zoom * dpr, 0, 0, view.zoom * dpr, view.panX * dpr, view.panY * dpr);
    g.beginPath(); g.rect(0, 0, OFFICE_WB_PAGE.w, OFFICE_WB_PAGE.h); g.clip();
    g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = width; g.strokeStyle = color; g.fillStyle = color;
    g.beginPath();
    if (points.length === 1) { g.arc(points[0].x, points[0].y, width / 2, 0, Math.PI * 2); g.fill(); }
    else {
      g.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) g.lineTo(points[i].x, points[i].y);
      g.stroke();
    }
    g.restore();
  }, []);

  const paintTop = useCallback(() => {
    const top = topRef.current, wrap = wrapRef.current, view = viewRef.current;
    const g = top?.getContext('2d');
    if (!top || !wrap || !g || !view) return;
    const { strokes, layers, bg, color, width, selection } = propsRef.current, dpr = sizeRef.current.dpr;
    const gesture = gestureRef.current, settle = settleRef.current;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, top.width, top.height);
    const scale = view.zoom * dpr, dx = view.panX * dpr, dy = view.panY * dpr;
    const page = { pageW: OFFICE_WB_PAGE.w, pageH: OFFICE_WB_PAGE.h };
    /** 종이의 네모 → 캔버스의 네모(점). */
    const box = (rect: OfficeWbRect, pad = 0) => ({ x: Math.round(rect.x0 * scale + dx - pad) + 0.5, y: Math.round(rect.y0 * scale + dy - pad) + 0.5, w: Math.round((rect.x1 - rect.x0) * scale + pad * 2), h: Math.round((rect.y1 - rect.y0) * scale + pad * 2) });

    if (gesture?.kind === 'draw') {
      // 지우개는 종이색으로 덮어 보여 준다(손을 떼면 그 레이어에서 진짜로 지워진다).
      trace(g, gesture.points, gesture.tool === 'eraser' ? bg : officeShownInk(color, bg), gesture.width);
    } else if (gesture?.kind === 'shape') {
      trace(g, officeWbShapePoints(gesture.shape, gesture.a, gesture.b, width), officeShownInk(color, bg), width);
    } else if (settle && 'points' in settle) {
      trace(g, settle.points, settle.color, settle.width);
    }

    // 고른 획: 옮기는 중이면 옮긴 자리에 그린다.
    const moving = gesture?.kind === 'move' && gesture.moved ? gesture : null;
    const ghost = moving ? moving.lifted : settle && 'strokes' in settle ? settle.strokes : null;
    if (ghost) {
      const ox = moving ? moving.dx * scale : 0, oy = moving ? moving.dy * scale : 0;
      paintOfficeWbStrokes(g, null, { layers, strokes: ghost }, { bg, scale, dx: dx + ox, dy: dy + oy, ...page });
    }
    const chosen = ghost ?? (selection.size > 0 ? strokes.filter((stroke) => selection.has(stroke.id)) : []);
    const bounds = officeWbBounds(chosen);
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (bounds) {
      const shifted = moving ? { x0: bounds.x0 + moving.dx, y0: bounds.y0 + moving.dy, x1: bounds.x1 + moving.dx, y1: bounds.y1 + moving.dy } : bounds;
      const b = box(shifted, 5 * dpr);
      g.strokeStyle = cssColor(wrap, '--color-accent'); g.lineWidth = Math.max(1, Math.round(dpr));
      g.setLineDash([5 * dpr, 4 * dpr]);
      g.strokeRect(b.x, b.y, b.w, b.h);
      g.setLineDash([]);
    }
    if (gesture?.kind === 'marquee') {
      const b = box(officeWbRectOf(gesture.a, gesture.b));
      g.fillStyle = cssColor(wrap, '--color-accent', 0.1); g.fillRect(b.x, b.y, b.w, b.h);
      g.strokeStyle = cssColor(wrap, '--color-accent'); g.lineWidth = Math.max(1, Math.round(dpr));
      g.strokeRect(b.x, b.y, b.w, b.h);
    }
  }, [trace]);

  /** 캔버스의 크기를 자리와 화면 배율에 맞춘다. 바뀌었으면 true. */
  const fitCanvases = useCallback((): boolean => {
    const wrap = wrapRef.current, main = mainRef.current, top = topRef.current;
    if (!wrap || !main || !top) return false;
    const w = wrap.clientWidth, h = wrap.clientHeight, dpr = window.devicePixelRatio || 1;
    const size = sizeRef.current;
    if (w === size.w && h === size.h && dpr === size.dpr) return false;
    sizeRef.current = { w, h, dpr };
    for (const canvas of [main, top]) { canvas.width = Math.max(1, Math.round(w * dpr)); canvas.height = Math.max(1, Math.round(h * dpr)); }
    return true;
  }, []);

  const draw = useCallback(() => {
    rafRef.current = 0;
    if (fitCanvases()) {
      const { w, h } = sizeRef.current;
      if (w > 0 && h > 0 && (autoFitRef.current || !viewRef.current)) { viewRef.current = officeWbFit(w, h); propsRef.current.onView(viewRef.current); }
      needRef.current = { main: true, top: true };
    }
    const need = needRef.current, tally = tallyRef.current;
    needRef.current = { main: false, top: false };
    tally.frames += 1;
    if (need.main) { const t0 = performance.now(); paintMain(); tally.lastMainMs = performance.now() - t0; tally.mainPaints += 1; }
    if (need.top) { paintTop(); tally.topPaints += 1; }
  }, [fitCanvases, paintMain, paintTop]);

  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    const handle: OfficeWbDevHandle = {
      stats: () => ({
        strokes: propsRef.current.strokes.length, points: propsRef.current.strokes.reduce((n, stroke) => n + stroke.points.length, 0),
        selected: propsRef.current.selection.size, view: viewRef.current, ...tallyRef.current,
      }),
    };
    window.__bflowOfficeWb = handle;
    return () => { if (window.__bflowOfficeWb === handle) delete window.__bflowOfficeWb; };
  }, []);

  const invalidate = useCallback((main: boolean, top = true) => {
    if (main) needRef.current.main = true;
    if (top) needRef.current.top = true;
    if (!rafRef.current) rafRef.current = requestAnimationFrame(draw);
  }, [draw]);

  /** 펜 · 지우개의 굵기를 보여 주는 동그라미. */
  const placeRing = useCallback(() => {
    const ring = ringRef.current, view = viewRef.current, pointer = pointerRef.current;
    if (!ring) return;
    const { tool, width, readOnly } = propsRef.current, gesture = gestureRef.current;
    const show = !!view && pointer.inside && !readOnly && (tool === 'pen' || tool === 'eraser') && !spaceRef.current && gesture?.kind !== 'pan';
    if (!show || !view) { ring.style.opacity = '0'; return; }
    const size = Math.max(5, width * view.zoom);
    ring.style.opacity = '1';
    ring.style.width = `${size}px`; ring.style.height = `${size}px`;
    ring.style.transform = `translate(${pointer.x - size / 2}px, ${pointer.y - size / 2}px)`;
  }, []);

  const setCursor = useCallback((hover?: boolean) => {
    const top = topRef.current;
    if (!top) return;
    const { tool, readOnly } = propsRef.current, gesture = gestureRef.current;
    top.style.cursor = gesture?.kind === 'pan' ? 'grabbing' : spaceRef.current ? 'grab' : readOnly ? 'default'
      : tool === 'pen' || tool === 'eraser' ? 'none' : tool === 'select' ? (hover || gesture?.kind === 'move' ? 'move' : 'default') : 'crosshair';
  }, []);

  const applyView = useCallback((view: OfficeWbView, byUser: boolean) => {
    viewRef.current = view;
    if (byUser) autoFitRef.current = false;
    propsRef.current.onView(view);
    invalidate(true);
    placeRing();
  }, [invalidate, placeRing]);

  const cancel = useCallback((): boolean => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.kind === 'pan') return false;
    gestureRef.current = null;
    const hadSkip = !!skipRef.current;
    skipRef.current = null;
    invalidate(hadSkip);
    setCursor();
    return true;
  }, [invalidate, setCursor]);

  useImperativeHandle(ref, () => ({
    fit: () => {
      const { w, h } = sizeRef.current;
      if (w <= 0 || h <= 0) return;
      autoFitRef.current = true;
      applyView(officeWbFit(w, h), false);
    },
    zoomBy: (step: number) => {
      const view = viewRef.current, { w, h } = sizeRef.current;
      if (view) applyView(officeWbZoomAt(view, view.zoom * (step > 0 ? WHEEL_STEP : 1 / WHEEL_STEP), w / 2, h / 2), true);
    },
    cancel,
  }), [applyView, cancel]);

  // ── 크기: 자리가 바뀌면 캔버스를 맞추고, 맞춘 채였다면 종이를 다시 맞춘다. ──
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;
    const observer = new ResizeObserver(() => invalidate(true));
    observer.observe(wrap);
    invalidate(true);
    return () => { observer.disconnect(); if (rafRef.current) cancelAnimationFrame(rafRef.current); rafRef.current = 0; };
  }, [invalidate]);

  // ── 앱의 테마(밝은 화면 · 강조색)가 바뀌면 다시 그린다 — 종이의 가장자리와 고른 것의 테두리가 테마의 색을 쓴다. ──
  useEffect(() => {
    const observer = new MutationObserver(() => invalidate(true));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-color-mode'] });
    return () => observer.disconnect();
  }, [invalidate]);

  // ── 획 · 레이어 · 종이색이 바뀌면 아래 캔버스를 다시 그린다. 내놓은 획이 들어왔으니 위 캔버스에 남겨 둔 것은 치운다. ──
  const { strokes, layers, bg, selection, tool, width, readOnly } = props;
  useEffect(() => {
    settleRef.current = null;
    const gesture = gestureRef.current;
    if (gesture?.kind === 'move') {
      // 끄는 동안 목록이 바뀌었다(같이 그리는 사람): 그사이 지워졌거나 잘려 바뀐 획은 옮기던 것에서 빼고, 파인 곳도 다시 본다.
      const alive = officeWbPresent(strokes, gesture.strokes);
      gesture.strokes = alive;
      gesture.lifted = officeWbLift(strokes, alive, createUuid);
      if (skipRef.current) skipRef.current = new Set(alive.map((stroke) => stroke.id));
    } else skipRef.current = null;
    invalidate(true);
  }, [strokes, layers, bg, invalidate]);
  useEffect(() => { invalidate(false); }, [selection, invalidate]);
  useEffect(() => { placeRing(); setCursor(); }, [tool, width, readOnly, placeRing, setCursor]);

  // ── 좌표 ──
  const local = useCallback((event: { clientX: number; clientY: number }) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  }, []);
  const toPage = useCallback((event: { clientX: number; clientY: number }): StrokePoint => {
    const at = local(event);
    return officeWbToPage(viewRef.current as OfficeWbView, at.x, at.y);
  }, [local]);

  /** 고른 획들의 네모 안인지(그 안을 잡고 끌면 옮긴다). */
  const insideSelection = useCallback((p: StrokePoint): boolean => {
    const { strokes: all, selection: chosen } = propsRef.current, view = viewRef.current;
    if (chosen.size === 0 || !view) return false;
    const bounds = officeWbBounds(all.filter((stroke) => chosen.has(stroke.id)));
    const pad = 5 / view.zoom;
    return !!bounds && p.x >= bounds.x0 - pad && p.x <= bounds.x1 + pad && p.y >= bounds.y0 - pad && p.y <= bounds.y1 + pad;
  }, []);

  // ── 마우스 · 펜 ──

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    const view = viewRef.current;
    if (!view) return;
    // 키가 그림판의 것이 되게 포커스를 여기로(도구 막대의 단추에 남아 있으면 Space 가 그 단추를 누른다).
    wrapRef.current?.focus({ preventScroll: true });
    const target = event.currentTarget;
    if (spaceRef.current || event.button === 1) {
      event.preventDefault();
      gestureRef.current = { kind: 'pan', x: event.clientX, y: event.clientY };
      target.setPointerCapture(event.pointerId);
      setCursor(); placeRing();
      return;
    }
    const { tool: now, readOnly: locked, layers: allLayers, activeLayerId, strokes: all, selection: chosen, onSelect, onNotice, width: toolWidth, eraserWidth } = propsRef.current;
    if (event.pointerType === 'pen') penSeenRef.current = true;
    else if (event.pointerType === 'touch' && penSeenRef.current) return;
    // 펜 뒤의 지우개(button 5)는 어느 도구를 쥐고 있든 지우개다.
    const flipped = event.pointerType === 'pen' && event.button === 5;
    if ((event.button !== 0 && !flipped) || locked) return;
    settleRef.current = null;
    const p = toPage(event);
    if (now === 'select' && !flipped) {
      const slack = 6 / view.zoom;
      const hit = event.shiftKey || !insideSelection(p) ? officeWbPick(all, allLayers, p, slack) : null;
      let ids = [...chosen];
      if (hit) {
        ids = event.shiftKey ? (chosen.has(hit) ? ids.filter((id) => id !== hit) : [...ids, hit]) : [hit];
        onSelect(ids);
      }
      if (hit ? ids.includes(hit) : !event.shiftKey && insideSelection(p)) {
        const set = new Set(ids), picked = all.filter((stroke) => set.has(stroke.id));
        // 옮길 것은 '지금 보이는 모양'이다(옛 지우개 자국에 파인 곳은 빼고).
        gestureRef.current = { kind: 'move', strokes: picked, lifted: officeWbLift(all, picked, createUuid), from: p, dx: 0, dy: 0, moved: false };
      } else if (!hit) {
        gestureRef.current = { kind: 'marquee', a: p, b: p, add: event.shiftKey };
      }
    } else {
      const layer = allLayers.find((item) => item.id === activeLayerId);
      if (layer && layer.visible === false) { onNotice?.('숨긴 레이어에는 그릴 수 없어요. 레이어를 켜거나 다른 레이어를 골라 주세요.'); return; }
      if (isOfficeWbShape(now) && !flipped) gestureRef.current = { kind: 'shape', shape: now, a: p, b: p };
      else if (flipped || now === 'eraser') gestureRef.current = { kind: 'draw', tool: 'eraser', width: flipped ? eraserWidth : toolWidth, points: [p], tip: p };
      else gestureRef.current = { kind: 'draw', tool: 'brush', width: toolWidth, points: [p], tip: p };
    }
    if (gestureRef.current) target.setPointerCapture(event.pointerId);
    setCursor();
    invalidate(false);
  }, [insideSelection, invalidate, placeRing, setCursor, toPage]);

  const onPointerMove = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    const view = viewRef.current;
    if (!view) return;
    const at = local(event), p = officeWbToPage(view, at.x, at.y);
    pointerRef.current = { x: at.x, y: at.y, inside: true };
    // 다른 사람에게 보내는 내 커서의 자리는 정수로 충분하다(보내는 글자 수가 준다).
    propsRef.current.onCursorMove?.(Math.round(p.x), Math.round(p.y));
    placeRing();
    const gesture = gestureRef.current;
    if (!gesture) {
      if (propsRef.current.tool === 'select' && !propsRef.current.readOnly) {
        setCursor(insideSelection(p) || officeWbPick(propsRef.current.strokes, propsRef.current.layers, p, 6 / view.zoom) !== null);
      }
      return;
    }
    if (gesture.kind === 'pan') {
      const next = { zoom: view.zoom, panX: view.panX + event.clientX - gesture.x, panY: view.panY + event.clientY - gesture.y };
      gesture.x = event.clientX; gesture.y = event.clientY;
      applyView(next, true);
      return;
    }
    if (gesture.kind === 'draw') {
      // 한 화면 사이에 들어온 점들을 모두 받는다(펜 태블릿 · 빠른 마우스). 없으면 이 한 점.
      const native = event.nativeEvent;
      const batch = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
      const minStep = 0.7 / view.zoom;
      for (const sample of batch.length > 0 ? batch : [native]) {
        gesture.tip = officeWbSmooth(gesture.tip, toPage(sample));
        const last = gesture.points[gesture.points.length - 1];
        if (Math.hypot(gesture.tip.x - last.x, gesture.tip.y - last.y) >= minStep) gesture.points.push(gesture.tip);
      }
    } else if (gesture.kind === 'shape') {
      gesture.b = event.shiftKey ? officeWbConstrain(gesture.shape, gesture.a, p) : p;
    } else if (gesture.kind === 'move') {
      gesture.dx = p.x - gesture.from.x; gesture.dy = p.y - gesture.from.y;
      if (!gesture.moved && Math.hypot(gesture.dx, gesture.dy) * view.zoom >= 3) {
        gesture.moved = true;
        skipRef.current = new Set(gesture.strokes.map((stroke) => stroke.id));
        invalidate(true);
      }
    } else {
      gesture.b = p;
    }
    invalidate(false);
  }, [applyView, insideSelection, invalidate, local, placeRing, setCursor, toPage]);

  /** 손을 뗐다(commit 이 false 면 그만둔 것 — 도형 · 옮기기 · 네모는 버리고, 그리던 획만 살린다). */
  const finish = useCallback((event: ReactPointerEvent<HTMLCanvasElement>, commit: boolean) => {
    const gesture = gestureRef.current, view = viewRef.current;
    gestureRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!gesture || !view) { setCursor(); return; }
    const { color, width: lineWidth, bg: paper, activeLayerId, layers: allLayers, userId, userName, strokes: all, selection: chosen, onCommit, onSelect } = propsRef.current;
    const layerId = allLayers.some((layer) => layer.id === activeLayerId) ? activeLayerId : allLayers[allLayers.length - 1]?.id ?? activeLayerId;
    const pen = { color, width: lineWidth, layerId, userId, userName };
    if (gesture.kind === 'draw') {
      // 붓끝이 손보다 조금 늦게 오므로, 뗀 자리까지 이어 준다.
      if (commit) gesture.points.push(toPage(event));
      const points = officeWbFinishFreehand(gesture.points, view.zoom);
      if (gesture.tool === 'eraser') {
        const op = officeWbErase(all, layerId, points, gesture.width, createUuid, Math.max(0.5, Math.min(2, 1 / view.zoom)));
        if (op.removed.length > 0) {
          settleRef.current = { points, color: paper, width: gesture.width };
          onCommit(op);
        }
      } else if (points.length > 0) {
        const stroke = officeWbStroke(createUuid(), points, 'brush', { ...pen, width: gesture.width }, Date.now());
        settleRef.current = { points, color: officeShownInk(color, paper), width: stroke.width };
        onCommit({ removed: [], added: [stroke] });
      }
    } else if (gesture.kind === 'shape' && commit) {
      if (Math.hypot(gesture.b.x - gesture.a.x, gesture.b.y - gesture.a.y) * view.zoom >= 3) {
        const points = officeWbShapePoints(gesture.shape, gesture.a, gesture.b, lineWidth);
        const stroke = officeWbStroke(createUuid(), points, 'brush', pen, Date.now());
        settleRef.current = { points, color: officeShownInk(color, paper), width: stroke.width };
        onCommit({ removed: [], added: [stroke] });
      }
    } else if (gesture.kind === 'move') {
      // 끄는 동안 다른 사람이 지웠거나 잘라 바꾼 획은 옮기지 않는다 — 지워진 그림이 옮긴 자리에 되살아나지 않게.
      // 옮길 모양(옛 지우개 자국에 파인 곳을 뺀 것)도 지금의 목록으로 다시 본다.
      const alive = officeWbPresent(all, gesture.strokes);
      if (commit && gesture.moved && alive.length > 0) {
        // 옮긴 획마다 어느 획에서 나왔는지도 함께 적힌다(파일에 쓰는 보드에서 저마다 제자리에 들어간다 — domain 의 officeWbMove).
        const op = officeWbMove(all, alive, gesture.dx, gesture.dy, createUuid);
        const moved = op.added;
        // 옮긴 획이 목록에 들어올 때까지 위 캔버스에 그려 두고, 옛 자리의 획은 계속 빼 둔다.
        settleRef.current = { strokes: moved };
        onCommit(op, moved.map((stroke) => stroke.id));
      } else if (skipRef.current) { skipRef.current = null; invalidate(true); }
    } else if (gesture.kind === 'marquee' && commit) {
      const rect = officeWbRectOf(gesture.a, gesture.b);
      const big = Math.max(rect.x1 - rect.x0, rect.y1 - rect.y0) * view.zoom >= 3;
      const ids = big ? officeWbInRect(all, allLayers, rect) : [];
      onSelect(gesture.add ? [...new Set([...chosen, ...ids])] : ids);
    }
    setCursor(); placeRing();
    invalidate(false);
  }, [invalidate, placeRing, setCursor, toPage]);

  const onPointerLeave = useCallback(() => {
    pointerRef.current = { ...pointerRef.current, inside: false };
    placeRing();
    propsRef.current.onCursorLeave?.();
  }, [placeRing]);

  // ── 휠: 마우스 자리를 붙잡고 확대 · 축소(스크롤을 막아야 해서 직접 붙인다). ──
  useEffect(() => {
    const top = topRef.current;
    if (!top) return undefined;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const view = viewRef.current;
      if (!view || event.deltaY === 0) return;
      const at = local(event);
      // 터치패드의 두 손가락 벌리기(ctrl + 작은 값)는 값만큼, 마우스 휠은 한 칸에 한 단계.
      const factor = event.ctrlKey && Math.abs(event.deltaY) < 50 ? Math.exp(-event.deltaY * 0.01) : event.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP;
      applyView(officeWbZoomAt(view, view.zoom * factor, at.x, at.y), true);
    };
    top.addEventListener('wheel', onWheel, { passive: false });
    return () => top.removeEventListener('wheel', onWheel);
  }, [applyView, local]);

  // ── Space: 누르고 있는 동안 끌어서 옮긴다. 글자 칸과 단추에 포커스가 있을 때는 그쪽의 Space 다. ──
  useEffect(() => {
    const onDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (isOfficeTextEntry(target) || target?.tagName === 'BUTTON') return;
      event.preventDefault();
      spaceRef.current = true;
      setCursor(); placeRing();
    };
    const onUp = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || !spaceRef.current) return;
      spaceRef.current = false;
      setCursor(); placeRing();
    };
    const onBlur = () => { spaceRef.current = false; setCursor(); placeRing(); };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => { window.removeEventListener('keydown', onDown); window.removeEventListener('keyup', onUp); window.removeEventListener('blur', onBlur); };
  }, [placeRing, setCursor]);

  // 굵기 동그라미의 색은 종이의 것이다(종이 위에 놓인다): 그 종이의 잉크색 테두리에, 반대색 한 겹.
  const ink = officeInkOn(bg), halo = officeInkOn(ink);
  return (
    <div ref={wrapRef} className="office-wb-stage" tabIndex={-1} role="group" aria-label="그림판">
      <canvas ref={mainRef} className="office-wb-layer" />
      <canvas
        ref={topRef}
        className="office-wb-layer"
        style={{ touchAction: 'none' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => finish(event, true)}
        onPointerCancel={(event) => finish(event, false)}
        onPointerLeave={onPointerLeave}
        onContextMenu={(event) => event.preventDefault()}
      />
      <div ref={ringRef} className="office-wb-ring" aria-hidden="true" style={{ borderColor: ink, boxShadow: `0 0 0 1px ${halo}` }} />
      {props.overlay}
    </div>
  );
});
