/**
 * 화이트보드의 획을 캔버스에 그린다 — 패널의 그림판, 벽에 걸린 판, 사진(PNG)이 모두 이 함수 하나로 그린다.
 *
 * 기존 화이트보드(components/widgets/whiteboard/useWhiteboardEngine.ts 의 drawStroke)와 같은 그림이다:
 * 레이어를 아래부터 한 장씩 따로 그려 얹고, 획은 점들을 이은 둥근 선, 점 하나짜리는 원, 지우개는 제 레이어만 지운다.
 * 다른 것은 둘: 종이 밖으로 나간 획은 잘라 내고, 종이와 구분되지 않는 색은 보이는 잉크로 바꿔 그린다(officeShownInk).
 *
 * DOM 을 만들지 않는다 — 지우개가 있는 레이어를 따로 그릴 캔버스(scratch)는 부르는 쪽이 준다.
 */
import { officeShownInk } from '../domain/officeWhiteboard.ts';

/** 화이트보드 한 장에서 읽는 것(types/whiteboard.ts 의 WhiteboardData 와 같은 모양이다. 파일에서 온 값이라 느슨하게 받는다). */
export interface OfficeWhiteboardPicture {
  layers?: ReadonlyArray<{ id?: unknown; visible?: unknown; order?: unknown }>;
  strokes?: ReadonlyArray<{ id?: unknown; points?: unknown; color?: unknown; width?: unknown; layerId?: unknown; tool?: unknown }>;
  canvasWidth?: unknown;
  canvasHeight?: unknown;
}

export interface OfficeWbPaintOptions {
  /** 종이의 색(획의 색을 이 종이에서 보이게 고르는 데 쓴다. 종이를 칠하지는 않는다). */
  bg: string;
  /** 종이의 한 점이 캔버스의 몇 점인지. */
  scale: number;
  /** 종이의 왼쪽 위가 놓이는 캔버스의 자리(점). */
  dx: number;
  dy: number;
  /** 종이의 크기. 그 밖은 그리지 않는다. */
  pageW: number;
  pageH: number;
  /** 가장 가는 선(종이의 점). 멀리서 보는 벽의 판에서 선이 사라지지 않게 할 때 쓴다. */
  minWidth?: number;
  /** 그리지 않을 획의 id(옮기는 중이라 따로 그리는 것). */
  skip?: ReadonlySet<string>;
}

type Stroke = NonNullable<OfficeWhiteboardPicture['strokes']>[number];

function strokeOne(g: CanvasRenderingContext2D, stroke: Stroke, options: OfficeWbPaintOptions): void {
  const points = Array.isArray(stroke.points) ? stroke.points as Array<{ x?: unknown; y?: unknown }> : [];
  const first = points[0];
  if (!first || typeof first.x !== 'number' || typeof first.y !== 'number') return;
  const eraser = stroke.tool === 'eraser';
  const color = eraser ? '#000000' : officeShownInk(stroke.color, options.bg);
  const width = typeof stroke.width === 'number' && stroke.width > 0 ? stroke.width : 4;
  g.globalCompositeOperation = eraser ? 'destination-out' : 'source-over';
  g.strokeStyle = color; g.fillStyle = color;
  g.lineWidth = Math.max(width, options.minWidth ?? 0);
  g.beginPath();
  if (points.length === 1) { g.arc(first.x, first.y, g.lineWidth / 2, 0, Math.PI * 2); g.fill(); return; }
  g.moveTo(first.x, first.y);
  for (let i = 1; i < points.length; i++) { const p = points[i]; if (typeof p?.x === 'number' && typeof p?.y === 'number') g.lineTo(p.x, p.y); }
  g.stroke();
}

function paintLayer(g: CanvasRenderingContext2D, strokes: readonly Stroke[], options: OfficeWbPaintOptions): void {
  g.setTransform(options.scale, 0, 0, options.scale, options.dx, options.dy);
  g.beginPath(); g.rect(0, 0, options.pageW, options.pageH); g.clip();
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const stroke of strokes) strokeOne(g, stroke, options);
}

/**
 * 획들을 g 에 그린다. g 의 바탕(종이)은 부르는 쪽이 미리 칠해 둔다.
 * scratch 는 g 와 같은 크기의 빈 캔버스(와 그 붓) — 지우개 자국이 있는 레이어를 거기에 따로 그려서 얹는다.
 * 없으면 그런 레이어도 g 에 바로 그린다(그때는 지우개가 종이와 아래 레이어까지 지운다 — 쓰지 않는 길이다).
 */
export function paintOfficeWbStrokes(
  g: CanvasRenderingContext2D,
  scratch: { canvas: CanvasImageSource & { width: number; height: number }; g: CanvasRenderingContext2D } | null,
  picture: OfficeWhiteboardPicture | null,
  options: OfficeWbPaintOptions,
): void {
  const all = picture && Array.isArray(picture.strokes) ? picture.strokes : [];
  if (all.length === 0) return;
  const layers = Array.isArray(picture?.layers) ? [...picture.layers].sort((a, b) => Number(a.order) - Number(b.order)) : [];
  // 레이어가 적혀 있지 않은 그림은 한 장으로 본다.
  const order: unknown[] = layers.length ? layers.filter((layer) => layer.visible !== false).map((layer) => layer.id) : [undefined];
  for (const layerId of order) {
    const strokes = all.filter((stroke) => (layerId === undefined || stroke.layerId === layerId) && !(options.skip && typeof stroke.id === 'string' && options.skip.has(stroke.id)));
    if (strokes.length === 0) continue;
    const erasing = strokes.some((stroke) => stroke.tool === 'eraser');
    if (erasing && scratch) {
      const s = scratch.g;
      s.save();
      s.setTransform(1, 0, 0, 1, 0, 0);
      s.globalCompositeOperation = 'source-over';
      s.clearRect(0, 0, scratch.canvas.width, scratch.canvas.height);
      paintLayer(s, strokes, options);
      s.restore();
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'source-over';
      g.drawImage(scratch.canvas, 0, 0);
      g.restore();
    } else {
      g.save();
      paintLayer(g, strokes, options);
      g.restore();
    }
  }
}
