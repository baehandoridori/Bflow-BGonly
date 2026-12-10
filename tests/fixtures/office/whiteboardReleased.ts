// The whiteboard drawing code of the released versions, copied as it is. Do not edit — these are the versions on the team's PCs.
// Source: origin/main at c16537d7 (v1.154.0, 2026-12-11). The widget's code (drawStroke · drawStrokePreview · the bridge) last changed
// in 2026-06 (git log), so every version still in use runs it; paintWhiteboard is the office wall board of v1.154.0.
// Changes made to the copies: the word `export` in front of each function, and readRemoteStrokes wraps the lines the bridge runs
// inside its hook (marked below). Nothing else.
// Used by tests/officeWhiteboardReleased.test.ts: what the office puts on a board must go through this code as plain lines.
import type { LbStroke } from '../../../src/liveblocks.config.ts';
import type { StrokePoint, WhiteboardStroke } from '../../../src/types/whiteboard.ts';

// ─── src/components/widgets/whiteboard/useWhiteboardEngine.ts ───

export function drawStroke(ctx: CanvasRenderingContext2D, stroke: WhiteboardStroke) {
  if (stroke.points.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = stroke.width;

  if (stroke.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = stroke.color;
  }

  ctx.beginPath();
  const first = stroke.points[0];
  ctx.moveTo(first.x, first.y);

  if (stroke.points.length === 1) {
    // 점 하나 → 원 그리기
    ctx.arc(first.x, first.y, stroke.width / 2, 0, Math.PI * 2);
    ctx.fillStyle = stroke.tool === 'eraser' ? 'rgba(0,0,0,1)' : stroke.color;
    ctx.fill();
  } else {
    for (let i = 1; i < stroke.points.length; i++) {
      ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
    }
    ctx.stroke();
  }

  ctx.restore();
}

// ─── src/components/widgets/whiteboard/WhiteboardWidget.tsx ───

export function drawStrokePreview(ctx: CanvasRenderingContext2D, stroke: WhiteboardStroke) {
  if (stroke.points.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = stroke.width;

  if (stroke.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = stroke.color;
  }

  ctx.beginPath();
  ctx.moveTo(stroke.points[0].x, stroke.points[0].y);

  if (stroke.points.length === 1) {
    ctx.arc(stroke.points[0].x, stroke.points[0].y, stroke.width / 2, 0, Math.PI * 2);
    ctx.fillStyle = stroke.tool === 'eraser' ? 'rgba(0,0,0,1)' : stroke.color;
    ctx.fill();
  } else {
    for (let i = 1; i < stroke.points.length; i++) {
      ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
    }
    ctx.stroke();
  }

  ctx.restore();
}

// ─── src/components/widgets/whiteboard/LiveWhiteboardSync.tsx ───

export function strokeToLb(s: WhiteboardStroke): LbStroke {
  const points: number[] = [];
  for (const p of s.points) points.push(p.x, p.y);
  return {
    id: s.id, points, color: s.color, width: s.width,
    layerId: s.layerId, tool: s.tool,
    userId: s.userId, userName: s.userName, timestamp: s.timestamp,
  };
}

/** The lines of readRemoteData that turn what the service holds back into strokes (the wrapper is not the old code; the body is). */
export function readRemoteStrokes(storage: { get: (key: 'strokes') => { forEach: (each: (s: { get: (key: string) => any }) => void) => void } }): WhiteboardStroke[] {
    const strokes: WhiteboardStroke[] = [];
    storage.get('strokes').forEach((s) => {
      const flat = s.get('points');
      const points: StrokePoint[] = [];
      for (let i = 0; i < flat.length; i += 2) {
        points.push({ x: flat[i], y: flat[i + 1] });
      }
      strokes.push({
        id: s.get('id'), points, color: s.get('color'), width: s.get('width'),
        layerId: s.get('layerId'), tool: s.get('tool'),
        userId: s.get('userId'), userName: s.get('userName'), timestamp: s.get('timestamp'),
      });
    });
    return strokes;
}

// ─── src/features/office/render/officeBoardPaint.ts (v1.154.0) ───

export interface OfficeWhiteboardPicture {
  layers?: ReadonlyArray<{ id?: unknown; visible?: unknown; order?: unknown }>;
  strokes?: ReadonlyArray<{ points?: unknown; color?: unknown; width?: unknown; layerId?: unknown; tool?: unknown }>;
  canvasWidth?: unknown;
  canvasHeight?: unknown;
}

let uiFont = '';
/** 앱의 글꼴(본문의 글꼴 그대로). */
function fontFamily(): string {
  if (!uiFont) {
    try { uiFont = getComputedStyle(document.body).fontFamily || 'sans-serif'; } catch { uiFont = 'sans-serif'; }
  }
  return uiFont;
}

/** 색의 밝기(0~1). 읽지 못하면 어두운 것으로 본다. */
function luminance(color: string): number {
  const hex = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!hex) return 0;
  const n = parseInt(hex[1], 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

function fitText(g: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (g.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && g.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut}…`;
}

export function paintWhiteboard(g: CanvasRenderingContext2D, w: number, h: number, title: string, picture: OfficeWhiteboardPicture | null, bg: string): void {
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const light = luminance(bg) > 0.55, ink = light ? 'rgba(20,22,30,' : 'rgba(255,255,255,';
  const strokes = picture && Array.isArray(picture.strokes) ? picture.strokes : [];
  if (strokes.length > 0) {
    // 레이어마다 따로 그린 뒤 얹는다(기존 화이트보드와 같다) — 지우개 획은 제 레이어만 지우고, 바탕색과 아래 레이어는 남는다.
    const layer = document.createElement('canvas');
    layer.width = w; layer.height = h;
    const lg = layer.getContext('2d');
    if (lg) {
      const cw = typeof picture?.canvasWidth === 'number' && picture.canvasWidth > 0 ? picture.canvasWidth : 1920;
      const ch = typeof picture?.canvasHeight === 'number' && picture.canvasHeight > 0 ? picture.canvasHeight : 1080;
      const scale = Math.min(w / cw, h / ch);
      const layers = Array.isArray(picture?.layers) ? [...picture.layers].sort((a, b) => Number(a.order) - Number(b.order)) : [];
      const order = layers.length ? layers.filter((item) => item.visible !== false).map((item) => item.id) : [undefined];
      for (const layerId of order) {
        lg.setTransform(1, 0, 0, 1, 0, 0);
        lg.globalCompositeOperation = 'source-over';
        lg.clearRect(0, 0, w, h);
        lg.translate((w - cw * scale) / 2, (h - ch * scale) / 2); lg.scale(scale, scale);
        lg.lineCap = 'round'; lg.lineJoin = 'round';
        for (const stroke of strokes) {
          if (layerId !== undefined && stroke.layerId !== layerId) continue;
          const points = Array.isArray(stroke.points) ? stroke.points as Array<{ x?: unknown; y?: unknown }> : [];
          const width = typeof stroke.width === 'number' && stroke.width > 0 ? stroke.width : 4;
          if (points.length === 0 || typeof points[0]?.x !== 'number' || typeof points[0]?.y !== 'number') continue;
          const eraser = stroke.tool === 'eraser', color = typeof stroke.color === 'string' ? stroke.color : '#ffffff';
          lg.globalCompositeOperation = eraser ? 'destination-out' : 'source-over';
          lg.strokeStyle = eraser ? '#000000' : color; lg.fillStyle = eraser ? '#000000' : color;
          // 멀리서도 선이 사라지지 않게 가장 가는 선도 판의 점 하나 반은 되게 한다.
          lg.lineWidth = Math.max(width, 1.5 / scale);
          lg.beginPath();
          if (points.length === 1) { lg.arc(points[0].x as number, points[0].y as number, lg.lineWidth / 2, 0, Math.PI * 2); lg.fill(); continue; }
          lg.moveTo(points[0].x as number, points[0].y as number);
          for (let i = 1; i < points.length; i++) { const p = points[i]; if (typeof p?.x === 'number' && typeof p?.y === 'number') lg.lineTo(p.x, p.y); }
          lg.stroke();
        }
        g.drawImage(layer, 0, 0);
      }
    }
  } else {
    g.fillStyle = `${ink}0.38)`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `500 ${Math.round(h * 0.075)}px ${fontFamily()}`;
    g.fillText('아직 빈 보드예요 · 눌러서 그리기', w / 2, h / 2);
  }
  // 왼쪽 위의 이름표.
  const size = Math.max(14, Math.round(h * 0.07));
  g.font = `700 ${size}px ${fontFamily()}`; g.textAlign = 'left'; g.textBaseline = 'top';
  g.fillStyle = `${ink}0.72)`;
  g.fillText(title, size * 0.7, size * 0.6);
}
