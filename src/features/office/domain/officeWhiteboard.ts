/**
 * 사무실 화이트보드의 규칙 — 종이와 잉크, 화면에 맞추기, 획 만들기(손그림 다듬기 · 도형), 고르기 · 옮기기, 되돌리기.
 * 판단만 한다(DOM 도 React 도 모른다). 그리는 일은 render/officeWhiteboardPaint.ts, 화면은 ui/OfficeWhiteboard*.tsx.
 *
 * 꼭 지키는 것 — 옛 버전과 같이 보는 그림이다:
 * - 1번 보드는 팀 대시보드의 화이트보드 위젯과 같은 그림이고, 팀원 PC 의 옛 버전도 그 그림을 그린다. 그래서 획의 모양은
 *   기존 그대로다: { id, points[{x,y}], color, width, layerId, tool: 'brush' | 'eraser', userId, userName, timestamp }.
 *   새 종류도 새 칸도 넣지 않는다(같이 그리기 다리 LiveWhiteboardSync 는 이 아홉 칸만 보내고, 옛 그리기는 이 칸만 읽는다).
 * - 직선 · 화살표 · 네모 · 원은 '브러시 획의 점들'로 풀어 저장한다 — 옛 버전은 그냥 손으로 그린 선으로 본다.
 * - 같이 그리기 다리는 획의 id 가 늘고 줄어드는 것만 알아챈다(같은 id 의 내용이 바뀌어도 보내지 않는다).
 *   그래서 획을 옮기는 일은 '옛 획을 지우고, 새 id 로 옮긴 획을 더하기'다(officeWbMoved).
 * - 보내는 양은 늘리지 않는다: 획은 손을 뗄 때 한 번만 내놓고, 점은 다듬어 줄이고(officeWbSimplify) 소수 한 자리로 적는다.
 * - 지우개는 '지우개 자국'을 더하지 않는다. 닿은 획을 잘라 남은 토막으로 바꾼다(officeWbErase) — 다 지운 획은 보드에서 사라지고,
 *   옮기거나 되돌려도 지운 곳이 되살아나지 않는다. 옛 버전에게는 그냥 짧아진 브러시 획이다. 옛 버전이 남긴 지우개 자국
 *   (tool: 'eraser', 그 레이어에서 먼저 그린 획을 파낸다)은 그대로 그린다. 그런 자국에 파인 획을 옮기거나 되살릴 때는 파인 곳을
 *   뺀 토막으로 바꿔 낸다(officeWbLift) — 새로 더하는 획은 그 자국들보다 뒤에 놓여, 그러지 않으면 파였던 곳이 다시 보인다.
 * - 겹친 순서: 획은 목록의 순서대로 그려진다(뒤의 것이 위). 파일에 쓰는 보드(미리보기 실행의 보드 — v1.163.0 까지는 2번부터도)에서는 자른 토막 ·
 *   옮긴 획 · 되살린 획을 원래 획의 자리에 넣는다(officeWbApply 의 inPlace — 자리는 일을 만드는 쪽이 officeWbSeats 로 일의 before 에
 *   적는다: officeWbErase · officeWbMove · 패널의 commit) — 띠 위에 쓴 글씨가 띠를 조금 지웠다고
 *   띠 밑으로 내려가지 않고, 되돌리면 그림이 전과 같다. 같이 그리는 보드(v1.164.0 부터 모든 번호)는 순서를 같이 그리기 서비스가 정한다(새로 온 획이 맨 위,
 *   다리가 그 순서로 목록을 다시 채운다). 그래서 거기서는 지금까지처럼 끝에 붙는다 — 자리를 보내려면 획에 새 칸이 있어야 한다.
 *
 * 종이와 잉크:
 * - 사무실의 화이트보드는 흰 종이가 기본이다. 설정에서 바탕색을 직접 고른 적이 있으면 그 색을 따른다(officeWhiteboardPaper).
 * - 바탕색은 보드의 것이 아니라 보는 사람의 설정이다. 그래서 같은 획을 누구는 흰 종이에서, 누구는 어두운 종이에서 본다.
 *   종이와 구분되지 않는 색의 획은 그 종이에서 보이는 잉크색으로 바꿔 그린다(officeShownInk) — 어두운 바탕에서 흰 펜으로
 *   그려 둔 옛 그림이 흰 종이에서 사라지지 않게.
 * - 기본 펜은 기존 화이트보드의 기본 펜과 같은 값(흰색)으로 저장한다(officeDefaultPen). 흰 종이에서는 위 규칙대로 어두운 잉크로
 *   보이고, 어두운 바탕을 쓰는 팀원의 옛 버전에서는 지금까지처럼 흰 선으로 보인다. 어두운 잉크색을 그대로 저장하면 그 팀원들에게는
 *   거의 보이지 않는다.
 */
import type { StrokePoint, WhiteboardLayer, WhiteboardStroke } from '@/types/whiteboard';

// ─── 종이와 잉크 ───────────────────────────────────────────────

/** 사무실 화이트보드의 기본 바탕: 흰 종이. */
export const OFFICE_WHITEBOARD_PAPER = '#FFFFFF';
/** 밝은 종이에서 쓰는 잉크(마커의 검정). */
export const OFFICE_INK_DARK = '#20232B';
/** 어두운 종이에서 쓰는 잉크. */
export const OFFICE_INK_LIGHT = '#FFFFFF';
/** 기존 화이트보드의 기본 펜(useWhiteboardEngine 의 처음 색). */
export const OFFICE_LEGACY_PEN = '#FFFFFF';
/** 종이와의 대비가 이보다 낮은 색은 보이지 않는 것으로 본다(WCAG 대비 비). */
export const OFFICE_INK_MIN_CONTRAST = 1.3;

const HEX6 = /^#[0-9a-f]{6}$/i;

/** 설정에 적힌 바탕색을 읽는다. 고른 적이 없거나 읽을 수 없는 값이면 흰 종이. */
export function officeWhiteboardPaper(saved: unknown): string {
  if (typeof saved !== 'string') return OFFICE_WHITEBOARD_PAPER;
  const value = saved.trim();
  return HEX6.test(value) ? value : OFFICE_WHITEBOARD_PAPER;
}

/** 색의 밝기(WCAG 상대 휘도, 0~1). '#rrggbb' 가 아니면 null. */
export function officeLuminance(color: unknown): number | null {
  if (typeof color !== 'string' || !HEX6.test(color.trim())) return null;
  const n = parseInt(color.trim().slice(1), 16);
  const lin = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

/** 두 색의 대비 비(1~21). 읽을 수 없는 색이 끼면 null. */
export function officeContrast(a: unknown, b: unknown): number | null {
  const la = officeLuminance(a), lb = officeLuminance(b);
  if (la === null || lb === null) return null;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** 이 종이에서 쓰는 잉크: 밝은 종이면 어두운 잉크, 어두운 종이면 흰 잉크. */
export function officeInkOn(bg: string): string {
  const l = officeLuminance(bg);
  // 0.179 = 흰 잉크와 검은 잉크의 대비가 같아지는 밝기.
  return l !== null && l < 0.179 ? OFFICE_INK_LIGHT : OFFICE_INK_DARK;
}

/** 이 종이에서 이 획을 무슨 색으로 그릴지. 종이와 구분되지 않는 색은 그 종이의 잉크로 바꾼다. 읽을 수 없는 색 이름은 그대로 둔다. */
export function officeShownInk(color: unknown, bg: string): string {
  if (typeof color !== 'string' || !color) return officeInkOn(bg);
  const ratio = officeContrast(color, bg);
  return ratio !== null && ratio < OFFICE_INK_MIN_CONTRAST ? officeInkOn(bg) : color;
}

/**
 * 처음 잡히는 펜으로 저장할 색. 기존 기본 펜(흰색)이 이 종이에서 또렷하게 보이면(흰 종이에서는 어두운 잉크로 바뀌어 보인다)
 * 그 값을 그대로 쓴다 — 옛 버전의 어두운 바탕에서도 보이는 값이다. 어중간한 바탕색이라 흐리면 그 종이의 잉크를 쓴다.
 */
export function officeDefaultPen(bg: string): string {
  const shown = officeShownInk(OFFICE_LEGACY_PEN, bg);
  return (officeContrast(shown, bg) ?? 21) >= 3 ? OFFICE_LEGACY_PEN : officeInkOn(bg);
}

export interface OfficeInkSwatch {
  /** 저장하는 값. */
  color: string;
  name: string;
}

/** 자주 쓰는 색 몇 개(흰 종이와 어두운 바탕 어느 쪽에서도 보이는 값으로 골랐다). 첫 칸이 처음 잡히는 펜이다. */
const MARKERS: readonly OfficeInkSwatch[] = [
  { color: '#E5484D', name: '빨강' },
  { color: '#2F6FE4', name: '파랑' },
  { color: '#1F9D6B', name: '초록' },
  { color: '#DE7A2D', name: '주황' },
  { color: '#7A8090', name: '회색' },
];

export function officeInkSwatches(bg: string): OfficeInkSwatch[] {
  return [{ color: officeDefaultPen(bg), name: '잉크' }, ...MARKERS];
}

/** 같은 색인지(대소문자를 가리지 않는다). */
export function officeSameColor(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

// ─── 종이의 크기와 화면 ────────────────────────────────────────

/** 화이트보드 한 장의 크기(획의 좌표가 쓰는 단위). 기존 화이트보드와 같다. */
export const OFFICE_WB_PAGE = { w: 1920, h: 1080 } as const;
export const OFFICE_WB_ZOOM_MIN = 0.1;
export const OFFICE_WB_ZOOM_MAX = 8;
/** 종이를 화면에 맞출 때 둘레에 남기는 여백(화면의 점). */
export const OFFICE_WB_FIT_MARGIN = 14;

/** 화면에 보이는 모습: 종이의 (x, y) 는 화면의 (x * zoom + panX, y * zoom + panY) 에 놓인다. */
export interface OfficeWbView { zoom: number; panX: number; panY: number }

function clampZoom(zoom: number): number {
  return Math.max(OFFICE_WB_ZOOM_MIN, Math.min(OFFICE_WB_ZOOM_MAX, Number.isFinite(zoom) ? zoom : 1));
}

/** 종이 한 장이 다 보이게 가운데에 맞춘다. */
export function officeWbFit(viewW: number, viewH: number, margin = OFFICE_WB_FIT_MARGIN): OfficeWbView {
  const w = Math.max(1, viewW - margin * 2), h = Math.max(1, viewH - margin * 2);
  const zoom = clampZoom(Math.min(w / OFFICE_WB_PAGE.w, h / OFFICE_WB_PAGE.h));
  return { zoom, panX: (viewW - OFFICE_WB_PAGE.w * zoom) / 2, panY: (viewH - OFFICE_WB_PAGE.h * zoom) / 2 };
}

/** 화면의 한 점(sx, sy)을 붙잡고 배율을 바꾼다 — 그 점 아래의 그림이 제자리에 머문다. */
export function officeWbZoomAt(view: OfficeWbView, zoom: number, sx: number, sy: number): OfficeWbView {
  const next = clampZoom(zoom);
  const px = (sx - view.panX) / view.zoom, py = (sy - view.panY) / view.zoom;
  return { zoom: next, panX: sx - px * next, panY: sy - py * next };
}

/** 화면의 점 → 종이의 점. */
export function officeWbToPage(view: OfficeWbView, sx: number, sy: number): StrokePoint {
  return { x: (sx - view.panX) / view.zoom, y: (sy - view.panY) / view.zoom };
}

// ─── 획 만들기 ────────────────────────────────────────────────

/** 좌표는 소수 한 자리까지만 적는다(보내고 저장하는 양을 줄인다. 0.1 은 화면에서 구분되지 않는다). */
export function officeWbRound(value: number): number {
  return Math.round(value * 10) / 10;
}

function roundPoint(p: StrokePoint): StrokePoint {
  return { x: officeWbRound(p.x), y: officeWbRound(p.y) };
}

/** 손떨림 줄이기: 붓끝이 손을 조금 늦게 따라온다(amount 1 = 그대로, 작을수록 더 매끄럽고 더 늦다). */
export function officeWbSmooth(prev: StrokePoint, raw: StrokePoint, amount = 0.7): StrokePoint {
  return { x: prev.x + (raw.x - prev.x) * amount, y: prev.y + (raw.y - prev.y) * amount };
}

function segmentDistance2(p: StrokePoint, a: StrokePoint, b: StrokePoint): number {
  const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
  if (len2 === 0) return (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return (p.x - a.x - dx * t) ** 2 + (p.y - a.y - dy * t) ** 2;
}

/**
 * 선의 모양을 지키면서 점을 줄인다(Ramer–Douglas–Peucker). 뺀 점은 남은 선에서 tolerance 안에 있다.
 * 처음과 끝 점은 늘 남는다.
 */
export function officeWbSimplify(points: readonly StrokePoint[], tolerance: number): StrokePoint[] {
  const n = points.length;
  if (n <= 2 || !(tolerance > 0)) return points.slice();
  const keep = new Uint8Array(n);
  keep[0] = 1; keep[n - 1] = 1;
  const tol2 = tolerance * tolerance, stack: Array<[number, number]> = [[0, n - 1]];
  while (stack.length > 0) {
    const [from, to] = stack.pop() as [number, number];
    let worst = -1, far = tol2;
    for (let i = from + 1; i < to; i++) {
      const d = segmentDistance2(points[i], points[from], points[to]);
      if (d > far) { far = d; worst = i; }
    }
    if (worst > 0) { keep[worst] = 1; stack.push([from, worst], [worst, to]); }
  }
  const out: StrokePoint[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(points[i]);
  return out;
}

/**
 * 손으로 그린 획을 내놓기 전에 다듬는다: 화면에서 반 점쯤의 어긋남 안에서 점을 줄이고, 좌표를 소수 한 자리로 맞추고,
 * 겹친 점을 뺀다. zoom 은 그릴 때의 배율이다(작게 보며 그린 선은 그만큼 거칠게 줄여도 티가 나지 않는다).
 */
export function officeWbFinishFreehand(points: readonly StrokePoint[], zoom: number): StrokePoint[] {
  const tolerance = Math.max(0.25, Math.min(2, 0.5 / (zoom > 0 ? zoom : 1)));
  const out: StrokePoint[] = [];
  for (const p of officeWbSimplify(points, tolerance)) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const q = roundPoint(p), last = out[out.length - 1];
    if (!last || last.x !== q.x || last.y !== q.y) out.push(q);
  }
  return out;
}

export const OFFICE_WB_SHAPES = ['line', 'arrow', 'rect', 'ellipse'] as const;
export type OfficeWbShape = typeof OFFICE_WB_SHAPES[number];
export type OfficeWbTool = 'pen' | 'eraser' | OfficeWbShape | 'select';

export function isOfficeWbShape(tool: string): tool is OfficeWbShape {
  return (OFFICE_WB_SHAPES as readonly string[]).includes(tool);
}

/** Shift 를 누른 채 끌 때: 선과 화살표는 45도 단위로, 네모와 원은 가로세로가 같게. */
export function officeWbConstrain(shape: OfficeWbShape, a: StrokePoint, b: StrokePoint): StrokePoint {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (shape === 'line' || shape === 'arrow') {
    const length = Math.hypot(dx, dy), step = Math.PI / 4, angle = Math.round(Math.atan2(dy, dx) / step) * step;
    return { x: a.x + Math.cos(angle) * length, y: a.y + Math.sin(angle) * length };
  }
  const side = Math.max(Math.abs(dx), Math.abs(dy));
  return { x: a.x + (dx < 0 ? -side : side), y: a.y + (dy < 0 ? -side : side) };
}

/**
 * 도형을 브러시 획의 점들로 푼다. a 에서 b 까지 끈 것이다.
 * - line: 두 점.  - arrow: 몸통 뒤에 화살촉을 한 붓으로(a → b → 왼쪽 깃 → b → 오른쪽 깃).
 * - rect: 네 모서리를 돌아 처음으로.  - ellipse: 둘레를 따라 잘게 나눈 점들(처음으로 돌아와 닫는다).
 * 옛 버전은 이 점들을 이은 선으로 그린다(같은 모양이다).
 */
export function officeWbShapePoints(shape: OfficeWbShape, a: StrokePoint, b: StrokePoint, width = 4): StrokePoint[] {
  if (shape === 'line') return [roundPoint(a), roundPoint(b)];
  if (shape === 'arrow') {
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    if (length === 0) return [roundPoint(a)];
    const head = Math.min(length * 0.5, Math.max(14, width * 4.5)), angle = Math.atan2(dy, dx), spread = Math.PI / 7;
    const barb = (turn: number): StrokePoint => ({ x: b.x - Math.cos(angle + turn) * head, y: b.y - Math.sin(angle + turn) * head });
    return [a, b, barb(spread), b, barb(-spread)].map(roundPoint);
  }
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  if (shape === 'rect') return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }, { x: x0, y: y0 }].map(roundPoint);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
  // 둘레를 6점쯤마다 나눈다(작은 원 24각, 큰 원 96각까지).
  const around = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const count = Math.max(24, Math.min(96, Math.round(around / 6)));
  const points: StrokePoint[] = [];
  for (let i = 0; i <= count; i++) {
    const t = (i % count) / count * Math.PI * 2;
    points.push(roundPoint({ x: cx + Math.cos(t) * rx, y: cy + Math.sin(t) * ry }));
  }
  return points;
}

/** 획을 누가 어떤 펜으로 그렸는지. */
export interface OfficeWbPen { color: string; width: number; layerId: string; userId: string; userName: string }

/** 획의 굵기 범위(기존 화이트보드의 조절 막대와 같다 — 지우개만 더 굵게까지). */
export const OFFICE_WB_WIDTH = { min: 1, max: 50, eraserMax: 120 } as const;

/** 기존 화이트보드의 획 한 개(아홉 칸, 그 밖의 칸은 없다). */
export function officeWbStroke(id: string, points: StrokePoint[], tool: 'brush' | 'eraser', pen: OfficeWbPen, timestamp: number): WhiteboardStroke {
  const max = tool === 'eraser' ? OFFICE_WB_WIDTH.eraserMax : OFFICE_WB_WIDTH.max;
  return {
    id, points, color: pen.color, width: Math.max(OFFICE_WB_WIDTH.min, Math.min(max, pen.width)),
    layerId: pen.layerId, tool, userId: pen.userId, userName: pen.userName, timestamp,
  };
}

// ─── 고르기 · 옮기기 ───────────────────────────────────────────

export interface OfficeWbRect { x0: number; y0: number; x1: number; y1: number }

export function officeWbRectOf(a: StrokePoint, b: StrokePoint): OfficeWbRect {
  return { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
}

/** 획들을 감싸는 네모(선의 굵기까지). 획이 없으면 null. */
export function officeWbBounds(strokes: Iterable<WhiteboardStroke>): OfficeWbRect | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const stroke of strokes) {
    const half = stroke.width / 2;
    for (const p of stroke.points) {
      if (p.x - half < x0) x0 = p.x - half;
      if (p.y - half < y0) y0 = p.y - half;
      if (p.x + half > x1) x1 = p.x + half;
      if (p.y + half > y1) y1 = p.y + half;
    }
  }
  return x0 <= x1 && y0 <= y1 ? { x0, y0, x1, y1 } : null;
}

/** 이 점이 획 위인지(선에서 굵기의 반 + slack 안). */
export function officeWbHit(stroke: WhiteboardStroke, p: StrokePoint, slack = 0): boolean {
  const reach = stroke.width / 2 + slack, reach2 = reach * reach, points = stroke.points;
  if (points.length === 0) return false;
  if (points.length === 1) return (p.x - points[0].x) ** 2 + (p.y - points[0].y) ** 2 <= reach2;
  for (let i = 1; i < points.length; i++) if (segmentDistance2(p, points[i - 1], points[i]) <= reach2) return true;
  return false;
}

/** 고를 수 있는 획: 보이는 레이어의 브러시 획(지우개 자국은 고르지 않는다). 아래 레이어부터, 먼저 그린 것부터. */
export function officeWbSelectable(strokes: readonly WhiteboardStroke[], layers: readonly WhiteboardLayer[]): WhiteboardStroke[] {
  const order = new Map<string, number>();
  for (const layer of layers) if (layer.visible !== false) order.set(layer.id, layer.order);
  const picked = strokes.map((stroke, index) => ({ stroke, index })).filter(({ stroke }) => stroke.tool !== 'eraser' && order.has(stroke.layerId));
  picked.sort((a, b) => (order.get(a.stroke.layerId) as number) - (order.get(b.stroke.layerId) as number) || a.index - b.index);
  return picked.map(({ stroke }) => stroke);
}

/** 이 점에 있는 획 가운데 맨 위의 것. 없으면 null. */
export function officeWbPick(strokes: readonly WhiteboardStroke[], layers: readonly WhiteboardLayer[], p: StrokePoint, slack = 0): string | null {
  const list = officeWbSelectable(strokes, layers);
  for (let i = list.length - 1; i >= 0; i--) if (officeWbHit(list[i], p, slack)) return list[i].id;
  return null;
}

function segmentsCross(a: StrokePoint, b: StrokePoint, c: StrokePoint, d: StrokePoint): boolean {
  const side = (p: StrokePoint, q: StrokePoint, r: StrokePoint) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = side(c, d, a), d2 = side(c, d, b), d3 = side(a, b, c), d4 = side(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function touchesRect(stroke: WhiteboardStroke, rect: OfficeWbRect): boolean {
  const inside = (p: StrokePoint) => p.x >= rect.x0 && p.x <= rect.x1 && p.y >= rect.y0 && p.y <= rect.y1;
  const points = stroke.points;
  if (points.some(inside)) return true;
  const corners: StrokePoint[] = [{ x: rect.x0, y: rect.y0 }, { x: rect.x1, y: rect.y0 }, { x: rect.x1, y: rect.y1 }, { x: rect.x0, y: rect.y1 }];
  for (let i = 1; i < points.length; i++) {
    for (let k = 0; k < 4; k++) if (segmentsCross(points[i - 1], points[i], corners[k], corners[(k + 1) % 4])) return true;
  }
  return false;
}

/** 네모로 끌어 고르기: 네모에 걸친 획들의 id. */
export function officeWbInRect(strokes: readonly WhiteboardStroke[], layers: readonly WhiteboardLayer[], rect: OfficeWbRect): string[] {
  return officeWbSelectable(strokes, layers).filter((stroke) => touchesRect(stroke, rect)).map((stroke) => stroke.id);
}

/**
 * 획들을 (dx, dy) 만큼 옮긴 새 획들. id 는 새로 받는다 — 같이 그리기 다리는 id 가 늘고 줄어드는 것만 보내므로,
 * 같은 id 로 점만 바꾸면 다른 사람의 화면이 바뀌지 않는다. 그린 사람 · 색 · 굵기 · 레이어 · 시각은 그대로다.
 */
export function officeWbMoved(strokes: readonly WhiteboardStroke[], dx: number, dy: number, newId: () => string): WhiteboardStroke[] {
  return strokes.map((stroke) => ({
    id: newId(),
    points: stroke.points.map((p) => roundPoint({ x: p.x + dx, y: p.y + dy })),
    color: stroke.color, width: stroke.width, layerId: stroke.layerId, tool: stroke.tool,
    userId: stroke.userId, userName: stroke.userName, timestamp: stroke.timestamp,
  }));
}

// ─── 지우개 ───────────────────────────────────────────────────

function lerpPoint(a: StrokePoint, b: StrokePoint, t: number): StrokePoint {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** 점에서 꺾은선까지의 거리의 제곱(점 하나짜리 선도 된다). */
function pathDistance2(p: StrokePoint, path: readonly StrokePoint[]): number {
  if (path.length === 1) return (p.x - path[0].x) ** 2 + (p.y - path[0].y) ** 2;
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const d = segmentDistance2(p, path[i - 1], path[i]);
    if (d < best) best = d;
  }
  return best;
}

/** 잘라 낸 토막을 내놓을 모양으로: 좌표를 소수 한 자리로, 겹친 점은 빼고. 너무 짧은 부스러기(반 점 미만)는 null. */
function tidyRun(run: readonly StrokePoint[]): StrokePoint[] | null {
  const out: StrokePoint[] = [];
  let length = 0;
  for (const p of run) {
    const q = roundPoint(p), last = out[out.length - 1];
    if (last && last.x === q.x && last.y === q.y) continue;
    if (last) length += Math.hypot(q.x - last.x, q.y - last.y);
    out.push(q);
  }
  return out.length >= 2 && length >= 0.5 ? out : null;
}

/**
 * 획 하나를 지우개가 지나간 길로 자른다. 지우개의 둘레가 선에 닿은 곳(선의 가운데가 지우개 반지름 + 선 굵기의 반 안에 든 곳)을
 * 빼고, 남은 토막들을 돌려준다. 다 지워졌으면 빈 배열, 닿지 않았으면 null.
 * step 은 선을 따라가며 살피는 간격(종이의 점)이다 — 경계는 그 사이를 다시 좁혀 찾는다.
 */
export function officeWbCut(points: readonly StrokePoint[], width: number, eraser: readonly StrokePoint[], eraserWidth: number, step = 1): StrokePoint[][] | null {
  if (points.length === 0 || eraser.length === 0) return null;
  const reach = Math.max(0, eraserWidth) / 2 + Math.max(0, width) / 2, reach2 = reach * reach;
  // 지우개가 닿을 수 있는 네모 — 그 밖의 마디는 따져 보지 않는다.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of eraser) {
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
  }
  x0 -= reach; y0 -= reach; x1 += reach; y1 += reach;
  const near = (a: StrokePoint, b: StrokePoint) => Math.max(a.x, b.x) >= x0 && Math.min(a.x, b.x) <= x1 && Math.max(a.y, b.y) >= y0 && Math.min(a.y, b.y) <= y1;
  const gone = (p: StrokePoint) => pathDistance2(p, eraser) <= reach2;
  if (points.length === 1) return near(points[0], points[0]) && gone(points[0]) ? [] : null;
  const size = step > 0 ? step : 1;
  const runs: StrokePoint[][] = [];
  let prev = points[0], prevGone = near(prev, prev) && gone(prev), touched = prevGone;
  let run: StrokePoint[] | null = prevGone ? null : [prev];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], close = near(a, b);
    const count = close ? Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / size)) : 1;
    for (let j = 1; j <= count; j++) {
      const q = j === count ? b : lerpPoint(a, b, j / count), qGone = close && gone(q);
      if (qGone !== prevGone) {
        touched = true;
        // 남는 쪽과 지워지는 쪽 사이의 경계를 좁혀 찾는다(lo = 앞 점의 쪽, hi = 이 점의 쪽).
        let lo = prev, hi = q;
        for (let k = 0; k < 10; k++) {
          const mid = lerpPoint(lo, hi, 0.5);
          if (gone(mid) === prevGone) lo = mid; else hi = mid;
        }
        if (prevGone) run = [hi];
        else if (run) { run.push(lo); runs.push(run); run = null; }
      }
      if (!qGone && j === count && run) run.push(b);
      prev = q; prevGone = qGone;
    }
  }
  if (run) runs.push(run);
  if (!touched) return null;
  const out: StrokePoint[][] = [];
  for (const item of runs) {
    const tidy = tidyRun(item);
    if (tidy) out.push(tidy);
  }
  return out;
}

function pieceOf(stroke: WhiteboardStroke, id: string, points: StrokePoint[]): WhiteboardStroke {
  return {
    id, points, color: stroke.color, width: stroke.width, layerId: stroke.layerId, tool: stroke.tool,
    userId: stroke.userId, userName: stroke.userName, timestamp: stroke.timestamp,
  };
}

/** 옛 지우개 자국을 레이어마다, 목록에서의 자리와 함께 모은다. 자국은 그 레이어에서 자기보다 앞에 있는 획만 파낸다. */
function eraserMarks(strokes: readonly WhiteboardStroke[]): (stroke: WhiteboardStroke) => WhiteboardStroke[] {
  const at = new Map<string, number>(), marks = new Map<string, Array<{ index: number; stroke: WhiteboardStroke }>>();
  strokes.forEach((stroke, index) => {
    at.set(stroke.id, index);
    if (stroke.tool !== 'eraser') return;
    const list = marks.get(stroke.layerId);
    if (list) list.push({ index, stroke }); else marks.set(stroke.layerId, [{ index, stroke }]);
  });
  return (stroke) => {
    const index = at.get(stroke.id), list = marks.get(stroke.layerId);
    if (index === undefined || !list || stroke.tool === 'eraser') return [];
    return list.filter((mark) => mark.index > index).map((mark) => mark.stroke);
  };
}

/** 토막들을 지우개 자국들로 더 자른다. 하나도 닿지 않았으면 받은 배열 그대로. */
function cutByMarks(pieces: StrokePoint[][], width: number, marks: readonly WhiteboardStroke[]): StrokePoint[][] {
  let now = pieces;
  for (const mark of marks) {
    let changed = false;
    const next: StrokePoint[][] = [];
    for (const piece of now) {
      const cut = officeWbCut(piece, width, mark.points, mark.width);
      if (cut) { changed = true; next.push(...cut); } else next.push(piece);
    }
    if (changed) now = next;
  }
  return now;
}

/**
 * 획들을 '지금 보이는 모양'으로 떼어 낸다: 옛 지우개 자국에 파인 곳이 있는 획은 그곳을 뺀 토막들(새 id)로, 없는 획은 그대로.
 * 옮기거나 지웠다가 되살릴 때 쓴다 — 다시 더하는 획은 목록의 끝에 붙어 그 자국들보다 뒤에 오므로, 파인 곳을 미리 빼 두지 않으면
 * 지워졌던 곳이 다시 보인다. strokes 는 지금의 목록(자리를 본다), targets 는 떼어 낼 획들.
 */
export function officeWbLift(strokes: readonly WhiteboardStroke[], targets: readonly WhiteboardStroke[], newId: () => string): WhiteboardStroke[] {
  return officeWbLiftSwaps(strokes, targets, newId).lifted;
}

/**
 * officeWbLift 와 같되, 토막으로 바뀐 획마다 '원래 id → 그 토막들'(swaps)을 함께 준다. 바뀌지 않은 획은 swaps 에 없다.
 * 되돌리기 기록이 원래 id 를 기억하고 있을 때 그 자리를 토막들로 바꿔 적는 데 쓴다(officeWbHistorySwap).
 */
export function officeWbLiftSwaps(
  strokes: readonly WhiteboardStroke[], targets: readonly WhiteboardStroke[], newId: () => string,
): { lifted: WhiteboardStroke[]; swaps: Map<string, WhiteboardStroke[]> } {
  const after = eraserMarks(strokes);
  const lifted: WhiteboardStroke[] = [], swaps = new Map<string, WhiteboardStroke[]>();
  for (const target of targets) {
    const marks = after(target), whole = [target.points];
    const pieces = marks.length > 0 ? cutByMarks(whole, target.width, marks) : whole;
    if (pieces === whole) { lifted.push(target); continue; }
    const parts = pieces.map((points) => pieceOf(target, newId(), points));
    swaps.set(target.id, parts);
    lifted.push(...parts);
  }
  return { lifted, swaps };
}

/**
 * 이 획들 가운데 지금도 목록에 있는 것만. 끌어 옮기는 동안이나 손을 떼기 직전에 다른 사람이 지웠거나 잘라 바꾼 획은 빠진다 —
 * 그런 획까지 옮겨 내놓으면 지워진 그림이 옮긴 자리에 되살아난다. 모두 있으면 받은 배열 그대로.
 */
export function officeWbPresent(strokes: readonly WhiteboardStroke[], targets: WhiteboardStroke[]): WhiteboardStroke[] {
  const ids = new Set<string>();
  for (const stroke of strokes) ids.add(stroke.id);
  const alive = targets.filter((target) => ids.has(target.id));
  return alive.length === targets.length ? targets : alive;
}

/**
 * 지우개가 지나갔다: 이 레이어에서 닿은 브러시 획을 빼고, 남은 토막들을 더하는 일을 만든다(닿은 것이 없으면 빈 일).
 * 토막은 새 id 를 받고, 그린 사람 · 색 · 굵기 · 시각은 원래 획의 것이다. 지우개 자국(tool: 'eraser')은 만들지 않는다.
 */
export function officeWbErase(
  strokes: readonly WhiteboardStroke[], layerId: string, eraser: readonly StrokePoint[], eraserWidth: number, newId: () => string, step = 1,
): OfficeWbOp {
  const removed: WhiteboardStroke[] = [], added: WhiteboardStroke[] = [];
  if (eraser.length === 0) return { removed, added };
  const after = eraserMarks(strokes), pieces = new Map<string, WhiteboardStroke[]>();
  for (const stroke of strokes) {
    if (stroke.tool === 'eraser' || stroke.layerId !== layerId) continue;
    const cut = officeWbCut(stroke.points, stroke.width, eraser, eraserWidth, step);
    if (!cut) continue;
    removed.push(stroke);
    const parts = cutByMarks(cut, stroke.width, after(stroke)).map((points) => pieceOf(stroke, newId(), points));
    pieces.set(stroke.id, parts);
    added.push(...parts);
  }
  // 토막마다 제자리(제 원래 획의 뒤 이웃)를 적는다 — 파일에 쓰는 보드에서 그 자리에 들어간다.
  return added.length > 0 ? { removed, added, before: officeWbSeats(strokes, removed, pieces) } : { removed, added };
}

/**
 * 옮기는 일: 고른 획들을 '지금 보이는 모양'으로 떼어(officeWbLift) (dx, dy) 만큼 옮긴 새 획으로 바꾼다.
 * 옮긴 획마다 제자리(제 원래 획의 뒤 이웃)를 적는다 — 파일에 쓰는 보드에서 저마다 그 자리에 들어간다.
 */
export function officeWbMove(
  strokes: readonly WhiteboardStroke[], targets: WhiteboardStroke[], dx: number, dy: number, newId: () => string,
): OfficeWbOp {
  const { lifted, swaps } = officeWbLiftSwaps(strokes, targets, newId);
  const added = officeWbMoved(lifted, dx, dy, newId), moved = new Map<string, WhiteboardStroke[]>();
  let next = 0;
  for (const target of targets) {
    const count = swaps.get(target.id)?.length ?? 1;
    moved.set(target.id, added.slice(next, next + count));
    next += count;
  }
  return added.length > 0 ? { removed: targets, added, before: officeWbSeats(strokes, targets, moved) } : { removed: targets, added };
}

// ─── 되돌리기 ─────────────────────────────────────────────────

/**
 * 한 번의 일: 이 획들을 빼고 이 획들을 더했다(그리기 = 더하기만, 지우기 = 빼기만, 옮기기 = 둘 다).
 * before 는 더할 획의 제자리다: '더할 획의 id → 그 획 바로 뒤에 남는 획의 id'(뒤에 아무것도 없으면 OFFICE_WB_SEAT_END) — officeWbSeats.
 * 일을 만드는 쪽이 적는다: 자른 토막 · 옮긴 획은 제 원래 획의 뒤 이웃(officeWbErase · officeWbMove), 되살릴 획은 뺄 때의 뒤 이웃
 * (패널의 commit). 제자리에 넣는 보드(파일에 쓰는 보드)에서만 본다.
 * 이 기록은 패널을 연 동안 메모리에만 있다 — 파일에도 같이 그리기에도 나가지 않는다.
 */
export interface OfficeWbOp { removed: WhiteboardStroke[]; added: WhiteboardStroke[]; before?: ReadonlyMap<string, string> }

/** before 에 적는 '끝': 그 획 뒤에 남는 획이 없었다(획의 id 는 빈 글이 아니다). */
export const OFFICE_WB_SEAT_END = '';

/** 한 획에서 나온 것들(토막 · 옮긴 것 · 되살린 것)이 함께 지니는 것: 레이어 · 그린 사람 · 시각 · 색 · 굵기 · 도구(pieceOf · officeWbMoved). */
function kinOf(stroke: WhiteboardStroke): string {
  return `${stroke.layerId}\n${stroke.userId}\n${stroke.timestamp}\n${stroke.color}\n${stroke.width}\n${stroke.tool}`;
}

/**
 * 더할 획들을 제자리에 넣은 목록. 자리는 (1) 적어 둔 뒤 이웃(before)의 앞 — '끝'이라고 적혀 있으면 끝, (2) 적혀 있지 않거나 그 이웃이
 * 지금 없으면 이번에 빠지는 한 핏줄의 획 가운데 맨 앞의 것이 있던 곳, (3) 그것도 없으면 끝이다.
 * (2)는 before 없이 손으로 만든 일을 위한 것이다 — 한 획에서 나온 토막들이 목록의 여러 곳에 흩어져 있으면(이 규칙이 생기기 전에
 * 고친 보드, 같이 그리던 보드의 사본) 한곳으로 모이므로, 일을 만드는 쪽은 before 를 적는다.
 * 같은 자리에 들어갈 획들은 before 에 적힌 순서(원래 목록의 순서 — officeWbSeats)대로, 나머지는 받은 순서대로 놓는다.
 * 그 레이어에 옛 지우개 자국이 남아 있으면 마지막 자국의 뒤로 민다 — 자국은 제 앞의 획을 파내므로,
 * 그 앞에 넣으면 옮겨 온 획이 자국에 다시 파인다(더하는 획은 이미 '보이는 모양'이다 — officeWbLift). 모두 끝에 붙을 것이면 null.
 */
function placedInList(
  strokes: readonly WhiteboardStroke[], drop: ReadonlySet<string>, fresh: readonly WhiteboardStroke[], before?: ReadonlyMap<string, string>,
): WhiteboardStroke[] | null {
  const end = strokes.length;
  const at = new Map<string, number>(), kin = new Map<string, number>(), floor = new Map<string, number>();
  strokes.forEach((stroke, index) => {
    at.set(stroke.id, index);
    if (drop.has(stroke.id)) {
      const key = kinOf(stroke);
      if (!kin.has(key)) kin.set(key, index);
    } else if (stroke.tool === 'eraser') floor.set(stroke.layerId, index + 1);
  });
  const rank = new Map<string, number>();
  if (before) for (const id of before.keys()) rank.set(id, rank.size);
  const seats = new Map<number, WhiteboardStroke[]>();
  for (const stroke of fresh) {
    const neighbour = before?.get(stroke.id);
    const want = (neighbour === undefined ? undefined : neighbour === OFFICE_WB_SEAT_END ? end : at.get(neighbour))
      ?? kin.get(kinOf(stroke)) ?? end;
    const seat = Math.max(want, floor.get(stroke.layerId) ?? 0);
    const list = seats.get(seat);
    if (list) list.push(stroke); else seats.set(seat, [stroke]);
  }
  if (seats.size === 1 && seats.has(end) && rank.size === 0) return null;
  if (rank.size > 0) {
    const last = Number.MAX_SAFE_INTEGER;
    for (const list of seats.values()) if (list.length > 1) list.sort((a, b) => (rank.get(a.id) ?? last) - (rank.get(b.id) ?? last));
  }
  const out: WhiteboardStroke[] = [];
  for (let i = 0; i <= end; i++) {
    const here = seats.get(i);
    if (here) out.push(...here);
    if (i < end && !drop.has(strokes[i].id)) out.push(strokes[i]);
  }
  return out;
}

/**
 * 지금의 획 목록에 한 번의 일을 적용한다. id 로만 본다 — 그사이 다른 사람이 지운 획은 건너뛰고, 이미 있는 획은 다시 더하지 않는다.
 * 바뀐 것이 없으면 받은 목록을 그대로 돌려준다.
 * 더하는 획은 목록의 끝에 붙는다(같이 그리는 보드: 다른 사람의 화면에서도 새로 온 획은 끝에 붙고, 순서는 그쪽이 정한다).
 * inPlace 를 켜면(파일에 쓰는 보드 — 목록의 순서가 그대로 저장되고 그려진다) 자른 토막 · 옮긴 획 · 되살린 획이 원래 획의 자리에
 * 들어간다. 그래야 굵은 띠 위에 쓴 글씨가, 띠를 조금 지웠다고 띠 밑으로 내려가지 않는다. 새로 그린 획은 어느 쪽이든 끝(맨 위)이다.
 */
export function officeWbApply(strokes: WhiteboardStroke[], op: OfficeWbOp, inPlace = false): WhiteboardStroke[] {
  const drop = new Set(op.removed.map((stroke) => stroke.id));
  const kept = drop.size > 0 ? strokes.filter((stroke) => !drop.has(stroke.id)) : strokes;
  const have = new Set(kept.map((stroke) => stroke.id));
  const fresh = op.added.filter((stroke) => !have.has(stroke.id));
  if (fresh.length === 0) return kept.length === strokes.length ? strokes : kept;
  return (inPlace ? placedInList(strokes, drop, fresh, op.before) : null) ?? [...kept, ...fresh];
}

/**
 * 빼는 획마다 제자리를 적는다: 그 획 바로 뒤에 남는 획의 id(뒤에 남는 획이 없으면 OFFICE_WB_SEAT_END — 끝이 제자리다).
 * swaps('뺄 획의 id → 그 자리에 들어갈 획들')가 있으면 그 획들마다 적는다: 되살아날 토막(officeWbLiftSwaps), 지우개가 남긴 토막,
 * 옮긴 획. 적는 순서는 목록의 순서다(같은 자리에 들어갈 획들이 원래 순서대로 놓인다 — placedInList). 일의 before 로 쓴다.
 */
export function officeWbSeats(
  strokes: readonly WhiteboardStroke[], removed: readonly WhiteboardStroke[], swaps?: ReadonlyMap<string, WhiteboardStroke[]>,
): Map<string, string> {
  if (removed.length === 0) return new Map();
  const drop = new Set(removed.map((stroke) => stroke.id));
  const found: Array<[string, string]> = [];
  let next = OFFICE_WB_SEAT_END;
  for (let i = strokes.length - 1; i >= 0; i--) {
    const stroke = strokes[i];
    if (!drop.has(stroke.id)) { next = stroke.id; continue; }
    const parts = swaps?.get(stroke.id) ?? [stroke];
    for (let k = parts.length - 1; k >= 0; k--) found.push([parts[k].id, next]);
  }
  return new Map(found.reverse());
}

export function officeWbInvert(op: OfficeWbOp): OfficeWbOp {
  return { removed: op.added, added: op.removed };
}

/**
 * 기록 한 칸: 한 일(op)과 그것을 되돌리는 일(back). back 은 보통 op 의 반대지만, 뺀 획이 옛 지우개 자국에 파여 있었다면
 * 되살릴 것이 '파인 곳을 뺀 토막들'(officeWbLift)이라 따로 적는다.
 */
export interface OfficeWbStep { op: OfficeWbOp; back: OfficeWbOp }
/** 되돌리기 기록(이 패널을 연 동안 내가 한 일만). */
export interface OfficeWbHistory { undo: OfficeWbStep[]; redo: OfficeWbStep[] }
export const OFFICE_WB_HISTORY_LIMIT = 100;
export const EMPTY_OFFICE_WB_HISTORY: OfficeWbHistory = { undo: [], redo: [] };

/** 새로 한 일을 적는다. 다시 하기 기록은 비운다. */
export function officeWbHistoryPush(history: OfficeWbHistory, op: OfficeWbOp, back: OfficeWbOp = officeWbInvert(op)): OfficeWbHistory {
  if (op.removed.length === 0 && op.added.length === 0) return history;
  return { undo: [...history.undo, { op, back }].slice(-OFFICE_WB_HISTORY_LIMIT), redo: [] };
}

/**
 * 기록 속의 획을 바꿔 적는다: 어떤 획이 되살아날 때 토막들(새 id)로 나오게 됐다면, 앞선 일들이 그 획을 '더했다'고 적어 둔 자리
 * (op.added)와 '되돌릴 때 뺀다'고 적어 둔 자리(back.removed)를 그 토막들로 바꾼다. 바꾸지 않으면 앞선 일을 되돌릴 때
 * 이미 없는 옛 id 를 빼려다 토막들이 보드에 남는다. 적어 둔 자리(op.before · back.before)도 따라 고친다 — 그 획을 뒤 이웃으로
 * 가리키고 있으면 첫 토막으로, 그 획의 자리였으면 토막마다 같은 자리로. 바뀐 것이 없으면 받은 기록 그대로.
 */
export function officeWbHistorySwap(history: OfficeWbHistory, swaps: ReadonlyMap<string, WhiteboardStroke[]>): OfficeWbHistory {
  if (swaps.size === 0) return history;
  const swapList = (list: WhiteboardStroke[]): WhiteboardStroke[] => {
    if (!list.some((stroke) => swaps.has(stroke.id))) return list;
    return list.flatMap((stroke) => swaps.get(stroke.id) ?? [stroke]);
  };
  // 적어 둔 자리(before)도 따라 고친다: 뒤 이웃이 토막으로 바뀌었으면 그 첫 토막을 가리키게 하고(토막이 하나도 없으면 자리를 지운다 —
  // 한 핏줄의 자리나 끝으로 간다), 자리의 주인이 토막으로 바뀌었으면 토막마다 같은 자리를 적는다(적힌 순서는 그대로).
  const swapSeats = (before: ReadonlyMap<string, string> | undefined): ReadonlyMap<string, string> | undefined => {
    if (!before) return before;
    let touched = false;
    const next = new Map<string, string>();
    for (const [id, neighbour] of before) {
      const anchor = swaps.get(neighbour), parts = swaps.get(id);
      if (!anchor && !parts) { next.set(id, neighbour); continue; }
      touched = true;
      const to = anchor ? anchor[0]?.id : neighbour;
      if (to === undefined) continue;
      if (parts) for (const part of parts) next.set(part.id, to); else next.set(id, to);
    }
    return touched ? next : before;
  };
  const swapStep = (step: OfficeWbStep): OfficeWbStep => {
    const added = swapList(step.op.added), removed = swapList(step.back.removed);
    const forth = swapSeats(step.op.before), before = swapSeats(step.back.before);
    if (added === step.op.added && removed === step.back.removed && forth === step.op.before && before === step.back.before) return step;
    return {
      op: forth ? { ...step.op, added, before: forth } : { ...step.op, added },
      back: before ? { ...step.back, removed, before } : { ...step.back, removed },
    };
  };
  const undo = history.undo.map(swapStep), redo = history.redo.map(swapStep);
  const same = (a: OfficeWbStep[], b: OfficeWbStep[]) => a.every((step, i) => step === b[i]);
  return same(undo, history.undo) && same(redo, history.redo) ? history : { undo, redo };
}

/** 되돌리기: 마지막 일을 꺼내, 획 목록에 적용할 것(그 일을 되돌리는 일)을 함께 돌려준다. */
export function officeWbHistoryUndo(history: OfficeWbHistory): { history: OfficeWbHistory; apply: OfficeWbOp | null } {
  const step = history.undo[history.undo.length - 1];
  if (!step) return { history, apply: null };
  return { history: { undo: history.undo.slice(0, -1), redo: [...history.redo, step] }, apply: step.back };
}

/** 다시 하기: 되돌리며 되살린 획을 다시 빼고, 그 일이 더했던 획을 다시 더한다(그 일에 적어 둔 자리로). */
export function officeWbHistoryRedo(history: OfficeWbHistory): { history: OfficeWbHistory; apply: OfficeWbOp | null } {
  const step = history.redo[history.redo.length - 1];
  if (!step) return { history, apply: null };
  const again: OfficeWbOp = { removed: step.back.added, added: step.op.added };
  if (step.op.before) again.before = step.op.before;
  return { history: { undo: [...history.undo, step], redo: history.redo.slice(0, -1) }, apply: again };
}

// ─── 단축키 ───────────────────────────────────────────────────

export type OfficeWbKey =
  | { type: 'tool'; tool: OfficeWbTool }
  | { type: 'undo' } | { type: 'redo' } | { type: 'remove' } | { type: 'select-all' }
  | { type: 'width'; step: number } | { type: 'zoom'; step: number } | { type: 'fit' };

const TOOL_KEYS: Readonly<Record<string, OfficeWbTool>> = {
  KeyP: 'pen', KeyB: 'pen', KeyE: 'eraser', KeyL: 'line', KeyA: 'arrow', KeyR: 'rect', KeyO: 'ellipse', KeyV: 'select',
};

/**
 * 화이트보드 패널의 키. 키의 위치(event.code)로 읽어 한글 입력 상태에서도 먹는다. 글자를 치는 칸에서는 부르지 않는다(부르는 쪽이 거른다).
 * F 는 쓰지 않는다 — 사무실이 '보드 닫기'로 쓴다. Alt 조합과 그 밖의 Ctrl 조합(Ctrl+R 등)은 받지 않는다.
 */
export function officeWbKey(event: { code: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean }): OfficeWbKey | null {
  if (event.altKey) return null;
  if (event.ctrlKey || event.metaKey) {
    if (event.code === 'KeyZ') return event.shiftKey ? { type: 'redo' } : { type: 'undo' };
    if (event.code === 'KeyY' && !event.shiftKey) return { type: 'redo' };
    if (event.code === 'KeyA' && !event.shiftKey) return { type: 'select-all' };
    if (event.code === 'Digit0' && !event.shiftKey) return { type: 'fit' };
    return null;
  }
  if (event.code === 'Equal' || event.code === 'NumpadAdd') return { type: 'zoom', step: 1 };
  if (event.code === 'Minus' || event.code === 'NumpadSubtract') return { type: 'zoom', step: -1 };
  if (event.shiftKey) return null;
  if (event.code === 'Digit0' || event.code === 'Numpad0') return { type: 'fit' };
  if (event.code === 'Delete' || event.code === 'Backspace') return { type: 'remove' };
  if (event.code === 'BracketLeft') return { type: 'width', step: -1 };
  if (event.code === 'BracketRight') return { type: 'width', step: 1 };
  const tool = Object.prototype.hasOwnProperty.call(TOOL_KEYS, event.code) ? TOOL_KEYS[event.code] : null;
  return tool ? { type: 'tool', tool } : null;
}

/** 굵기 단계(도구 막대의 네 칸). */
export const OFFICE_WB_PEN_WIDTHS = [2, 4, 8, 16] as const;
export const OFFICE_WB_ERASER_WIDTHS = [12, 28, 56, 100] as const;

/** [ ] 키로 굵기를 한 칸 바꾼다(가는 선은 1씩, 굵은 선은 크게). */
export function officeWbStepWidth(width: number, step: number, tool: 'brush' | 'eraser'): number {
  const max = tool === 'eraser' ? OFFICE_WB_WIDTH.eraserMax : OFFICE_WB_WIDTH.max;
  const by = width < 6 || (width === 6 && step < 0) ? 1 : width < 20 || (width === 20 && step < 0) ? 2 : 6;
  return Math.max(OFFICE_WB_WIDTH.min, Math.min(max, width + (step < 0 ? -by : by)));
}
