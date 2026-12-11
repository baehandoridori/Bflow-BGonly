import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  EMPTY_OFFICE_WB_HISTORY, OFFICE_INK_DARK, OFFICE_INK_LIGHT, OFFICE_LEGACY_PEN, OFFICE_WB_ERASER_WIDTHS, OFFICE_WB_HISTORY_LIMIT, OFFICE_WB_PAGE, OFFICE_WB_SEAT_END,
  OFFICE_WB_PEN_WIDTHS, OFFICE_WB_SHAPES, OFFICE_WB_WIDTH, OFFICE_WB_ZOOM_MAX, OFFICE_WB_ZOOM_MIN, OFFICE_WHITEBOARD_PAPER, isOfficeWbShape, officeContrast,
  officeDefaultPen, officeInkOn, officeInkSwatches, officeSameColor, officeShownInk, officeWbApply, officeWbBounds, officeWbConstrain, officeWbCut, officeWbErase,
  officeWbFinishFreehand, officeWbFit, officeWbHistoryPush, officeWbHistoryRedo, officeWbHistorySwap, officeWbHistoryUndo, officeWbHit, officeWbInRect, officeWbInvert,
  officeWbKey, officeWbLift, officeWbLiftSwaps, officeWbMove, officeWbMoved, officeWbPick, officeWbPresent, officeWbRectOf, officeWbSeats, officeWbSelectable, officeWbShapePoints, officeWbSimplify,
  officeWbSmooth, officeWbStepWidth,
  officeWbStroke, officeWbToPage, officeWbZoomAt, officeWhiteboardPaper,
} from '../src/features/office/domain/officeWhiteboard.ts';
import type { OfficeWbOp } from '../src/features/office/domain/officeWhiteboard.ts';
import { paintOfficeWbStrokes } from '../src/features/office/render/officeWhiteboardPaint.ts';
import { officeWhiteboardDataProblem } from '../src/shared/officeBoards.ts';
import { planWhiteboardStrokePush, thinWhiteboardPoints } from '../src/shared/whiteboardLive.ts';
import type { StrokePoint, WhiteboardLayer, WhiteboardStroke } from '../src/types/whiteboard.ts';

// The office whiteboard: white paper and the ink that shows on it, fitting the page to the panel, what a pen stroke, a shape,
// a move and an erase put on the board (always the brush strokes the older versions already draw), undo, the keys, and the painter.

const here = new URL('..', import.meta.url);
const source = (path: string) => readFileSync(new URL(path, here), 'utf8').replace(/\r\n/g, '\n');

const LAYER: WhiteboardLayer = { id: 'layer-1', name: '레이어 1', visible: true, order: 0 };
const PEN = { color: '#E5484D', width: 4, layerId: 'layer-1', userId: 'u1', userName: '한솔' };
/** the nine fields of a whiteboard stroke — what the bridge sends and the older versions read */
const NINE = ['color', 'id', 'layerId', 'points', 'timestamp', 'tool', 'userId', 'userName', 'width'];

function stroke(id: string, points: Array<[number, number]>, more: Partial<WhiteboardStroke> = {}): WhiteboardStroke {
  return { id, points: points.map(([x, y]) => ({ x, y })), color: '#E5484D', width: 4, layerId: 'layer-1', tool: 'brush', userId: 'u1', userName: '한솔', timestamp: 1000, ...more };
}
function ids(prefix = 'n') {
  let n = 0;
  return () => `${prefix}${++n}`;
}
const near = (a: number, b: number, slack = 0.11) => Math.abs(a - b) <= slack;

// ─── paper and ink ─────────────────────────────────────────────

test('the paper is white unless a background colour was chosen in the settings', () => {
  assert.equal(OFFICE_WHITEBOARD_PAPER, '#FFFFFF');
  for (const none of [undefined, null, '', '   ', 'white', '#fff', '#12345', 12, {}, 'rgb(0,0,0)']) assert.equal(officeWhiteboardPaper(none), '#FFFFFF', String(none));
  // a colour somebody chose wins — also the old dark default, when it was chosen on purpose
  assert.equal(officeWhiteboardPaper('#1A1D27'), '#1A1D27');
  assert.equal(officeWhiteboardPaper(' #f5f5f5 '), '#f5f5f5');

  const view = source('src/features/office/OfficeView.tsx');
  assert.ok(view.includes('const [whiteboardBg, setWhiteboardBg] = useState(OFFICE_WHITEBOARD_PAPER);'));
  assert.ok(view.includes('setWhiteboardBg(officeWhiteboardPaper(prefs?.whiteboardBgColor));'));
  assert.ok(!view.includes("'#1A1D27'"), 'the office no longer falls back to the dark board');
  // the wall board before anything was read is white as well
  assert.ok(source('src/features/office/render/officeBoardPaint.ts').includes('whiteboardBg: OFFICE_WHITEBOARD_PAPER,'));
});

test('the team\'s whiteboard widget keeps its own dark default and its own pen', () => {
  const canvas = source('src/components/widgets/whiteboard/WhiteboardCanvas.tsx');
  assert.ok(canvas.includes("'#1A1D27'"), 'the widget canvas still falls back to the dark background');
  const engine = source('src/components/widgets/whiteboard/useWhiteboardEngine.ts');
  assert.ok(engine.includes("color: '#FFFFFF',"), 'the widget pen still starts white');
  assert.equal(OFFICE_LEGACY_PEN, '#FFFFFF');
  // the office panel uses its own canvas and bar; the widget's are not touched by it
  const panel = source('src/features/office/ui/OfficeWhiteboard.tsx');
  for (const name of ['WhiteboardCanvas', 'WhiteboardToolbar', 'WhiteboardLayerPanel']) {
    assert.ok(!new RegExp(`from '@/components/widgets/whiteboard/${name}'`).test(panel), name);
  }
  // the one thing added to the shared engine only adds a way to change the list from its newest state
  assert.ok(engine.includes('mutateStrokes: (change: (strokes: WhiteboardStroke[]) => WhiteboardStroke[]) => void;'));
});

test('a stroke that cannot be told from the paper is drawn in the paper\'s ink; every other colour is drawn as it is', () => {
  assert.equal(officeInkOn('#FFFFFF'), OFFICE_INK_DARK);
  assert.equal(officeInkOn('#F5F5F5'), OFFICE_INK_DARK);
  assert.equal(officeInkOn('#1A1D27'), OFFICE_INK_LIGHT);
  assert.equal(officeInkOn('#0F1117'), OFFICE_INK_LIGHT);
  assert.equal(officeInkOn('not a colour'), OFFICE_INK_DARK);
  // the old white pen on white paper — the drawings made on the dark board do not vanish
  assert.equal(officeShownInk('#FFFFFF', '#FFFFFF'), OFFICE_INK_DARK);
  assert.equal(officeShownInk('#ffffff', '#FFFFFF'), OFFICE_INK_DARK);
  assert.equal(officeShownInk('#FAFAFA', '#FFFFFF'), OFFICE_INK_DARK);
  // and the same stroke on the dark board of a teammate stays white
  assert.equal(officeShownInk('#FFFFFF', '#1A1D27'), '#FFFFFF');
  // a dark stroke on a dark board
  assert.equal(officeShownInk('#000000', '#0F1117'), OFFICE_INK_LIGHT);
  assert.equal(officeShownInk('#1A1D27', '#1A1D27'), OFFICE_INK_LIGHT);
  // colours that show are left alone
  for (const color of ['#E5484D', '#2F6FE4', '#000000', '#FDCB6E', '#74B9FF']) assert.equal(officeShownInk(color, '#FFFFFF'), color);
  // a colour that cannot be read is left to the canvas; nothing at all becomes ink
  assert.equal(officeShownInk('red', '#FFFFFF'), 'red');
  assert.equal(officeShownInk(undefined, '#FFFFFF'), OFFICE_INK_DARK);
  assert.equal(officeShownInk('', '#1A1D27'), OFFICE_INK_LIGHT);
});

test('the first pen is saved as the old white pen where that shows, so a teammate on the dark board still sees the line', () => {
  // on white paper the saved value is the widget's white: dark ink here, a white line on the old dark board
  assert.equal(officeDefaultPen('#FFFFFF'), OFFICE_LEGACY_PEN);
  assert.equal(officeShownInk(officeDefaultPen('#FFFFFF'), '#FFFFFF'), OFFICE_INK_DARK);
  assert.equal(officeDefaultPen('#1A1D27'), OFFICE_LEGACY_PEN);
  assert.equal(officeDefaultPen('#0F1117'), OFFICE_LEGACY_PEN);
  // a pale grey board: white would be faint and is not swapped, so the pen is the dark ink itself
  assert.equal(officeDefaultPen('#C0C0C0'), OFFICE_INK_DARK);
  for (const bg of ['#FFFFFF', '#F5F5F5', '#C0C0C0', '#808080', '#1A1D27', '#0F1117', '#FFF8E1']) {
    assert.ok((officeContrast(officeShownInk(officeDefaultPen(bg), bg), bg) as number) >= 3, bg);
  }
});

test('the few colours on the bar all show on white paper and on the dark boards', () => {
  for (const bg of ['#FFFFFF', '#F5F5F5', '#1A1D27', '#0F1117']) {
    const swatches = officeInkSwatches(bg);
    assert.equal(swatches.length, 6);
    assert.equal(swatches[0].color, officeDefaultPen(bg));
    assert.equal(new Set(swatches.map((item) => item.color.toLowerCase())).size, 6);
    assert.equal(new Set(swatches.map((item) => item.name)).size, 6);
    for (const item of swatches) {
      assert.match(item.color, /^#[0-9A-F]{6}$/i);
      assert.ok((officeContrast(officeShownInk(item.color, bg), bg) as number) >= 2.5, `${item.name} on ${bg}`);
    }
  }
  assert.equal(officeSameColor('#e5484d', ' #E5484D'), true);
  assert.equal(officeSameColor('#E5484D', '#E5484E'), false);
});

// ─── the page and the view ─────────────────────────────────────

test('the whole page is fitted into the panel and centred; zooming holds the point under the cursor', () => {
  assert.deepEqual(OFFICE_WB_PAGE, { w: 1920, h: 1080 });
  for (const [w, h] of [[1174, 529], [1398, 709], [894, 415], [300, 900], [2400, 600]]) {
    const view = officeWbFit(w, h);
    const left = view.panX, top = view.panY, right = view.panX + 1920 * view.zoom, bottom = view.panY + 1080 * view.zoom;
    assert.ok(left >= 13.9 && top >= 13.9 && right <= w - 13.9 && bottom <= h - 13.9, `inside ${w}x${h}`);
    assert.ok(near(left, w - right, 0.001) && near(top, h - bottom, 0.001), 'centred');
    assert.ok(near(left, 14, 0.001) || near(top, 14, 0.001), 'as large as fits');
  }
  // a panel too small for anything still gives a usable view
  assert.equal(officeWbFit(0, 0).zoom, OFFICE_WB_ZOOM_MIN);

  const view = officeWbFit(1174, 529);
  const at = officeWbToPage(view, 400, 300);
  const closer = officeWbZoomAt(view, view.zoom * 3, 400, 300);
  const still = officeWbToPage(closer, 400, 300);
  assert.ok(near(at.x, still.x, 1e-6) && near(at.y, still.y, 1e-6));
  assert.ok(near(closer.zoom, view.zoom * 3, 1e-9));
  assert.equal(officeWbZoomAt(view, 1000, 0, 0).zoom, OFFICE_WB_ZOOM_MAX);
  assert.equal(officeWbZoomAt(view, 0.0001, 0, 0).zoom, OFFICE_WB_ZOOM_MIN);
  assert.equal(officeWbZoomAt(view, NaN, 0, 0).zoom, 1);
});

// ─── strokes ───────────────────────────────────────────────────

test('a hand-drawn line is thinned without leaving its shape, and its numbers are kept short', () => {
  assert.deepEqual(officeWbSmooth({ x: 0, y: 0 }, { x: 10, y: 20 }, 0.5), { x: 5, y: 10 });
  assert.deepEqual(officeWbSmooth({ x: 0, y: 0 }, { x: 10, y: 20 }, 1), { x: 10, y: 20 });

  // a straight run of a hundred points is two points
  const straight = Array.from({ length: 100 }, (_, i) => ({ x: i * 3, y: i * 1.5 }));
  assert.deepEqual(officeWbSimplify(straight, 0.5), [straight[0], straight[99]]);
  // a wavy line keeps what it needs: every point left out is within the tolerance of what remains
  const wavy = Array.from({ length: 400 }, (_, i) => ({ x: i, y: Math.sin(i / 18) * 40 + Math.sin(i / 3) * 0.2 }));
  for (const tolerance of [0.5, 2]) {
    const thin = officeWbSimplify(wavy, tolerance);
    assert.ok(thin.length < wavy.length / 4, `${thin.length} points at ${tolerance}`);
    assert.deepEqual([thin[0], thin[thin.length - 1]], [wavy[0], wavy[399]]);
    for (const p of wavy) {
      let best = Infinity;
      for (let i = 1; i < thin.length; i++) {
        const a = thin[i - 1], b = thin[i], dx = b.x - a.x, dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
        best = Math.min(best, Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t));
      }
      assert.ok(best <= tolerance + 1e-9);
    }
  }
  assert.deepEqual(officeWbSimplify([{ x: 1, y: 1 }], 1), [{ x: 1, y: 1 }]);
  assert.equal(officeWbSimplify(wavy, 0).length, 400, 'no tolerance, nothing dropped');

  // finished: one decimal, no repeated point, nothing that is not a number
  const done = officeWbFinishFreehand([{ x: 1.234, y: 5.678 }, { x: 1.24, y: 5.68 }, { x: NaN, y: 1 }, { x: 50.05, y: 9.96 }], 1);
  assert.deepEqual(done, [{ x: 1.2, y: 5.7 }, { x: 50.1, y: 10 }]);
  // drawn while zoomed out, a line may be thinned more (it was never seen that closely)
  assert.ok(officeWbFinishFreehand(wavy, 0.25).length < officeWbFinishFreehand(wavy, 2).length);
  // far fewer numbers than the raw line, and each of them short
  const raw = JSON.stringify(wavy).length, sent = JSON.stringify(officeWbFinishFreehand(wavy, 0.46)).length;
  assert.ok(sent < raw / 8, `${sent} of ${raw}`);
});

test('a line, an arrow, a box and a circle are brush strokes: points an older version draws as the same shape', () => {
  assert.deepEqual([...OFFICE_WB_SHAPES], ['line', 'arrow', 'rect', 'ellipse']);
  assert.equal(isOfficeWbShape('rect'), true);
  for (const tool of ['pen', 'eraser', 'select', 'text', '']) assert.equal(isOfficeWbShape(tool), false, tool);

  const a = { x: 100.04, y: 200 }, b = { x: 400, y: 320.06 };
  assert.deepEqual(officeWbShapePoints('line', a, b), [{ x: 100, y: 200 }, { x: 400, y: 320.1 }]);

  // an arrow is one stroke: the shaft, then both barbs from the tip
  const arrow = officeWbShapePoints('arrow', { x: 0, y: 0 }, { x: 200, y: 0 }, 4);
  assert.equal(arrow.length, 5);
  assert.deepEqual([arrow[0], arrow[1], arrow[3]], [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 0 }]);
  for (const barb of [arrow[2], arrow[4]]) {
    assert.ok(near(Math.hypot(barb.x - 200, barb.y), 18, 0.2), 'barb length');
    assert.ok(barb.x < 200, 'the barbs point back');
  }
  assert.ok(near(arrow[2].y, -arrow[4].y), 'one barb on each side');
  // a short arrow has a head no longer than half of it; no length at all is a dot
  assert.ok(Math.hypot(officeWbShapePoints('arrow', { x: 0, y: 0 }, { x: 10, y: 0 })[2].x - 10, officeWbShapePoints('arrow', { x: 0, y: 0 }, { x: 10, y: 0 })[2].y) <= 5.1);
  assert.deepEqual(officeWbShapePoints('arrow', a, a), [{ x: 100, y: 200 }]);

  // a box goes round its corners back to the start, whichever way it was dragged
  const box = [{ x: 10, y: 20 }, { x: 110, y: 20 }, { x: 110, y: 80 }, { x: 10, y: 80 }, { x: 10, y: 20 }];
  assert.deepEqual(officeWbShapePoints('rect', { x: 10, y: 20 }, { x: 110, y: 80 }), box);
  assert.deepEqual(officeWbShapePoints('rect', { x: 110, y: 80 }, { x: 10, y: 20 }), box);

  // a circle is a closed ring of points on the ellipse
  for (const [w, h] of [[20, 20], [400, 280], [1800, 1000]]) {
    const ring = officeWbShapePoints('ellipse', { x: 0, y: 0 }, { x: w, y: h });
    assert.ok(ring.length >= 25 && ring.length <= 97, `${ring.length} points`);
    assert.deepEqual(ring[0], ring[ring.length - 1]);
    for (const p of ring) assert.ok(near(((p.x - w / 2) / (w / 2)) ** 2 + ((p.y - h / 2) / (h / 2)) ** 2, 1, 0.02));
  }

  // with Shift: a line snaps to 45 degrees, a box and a circle are as wide as tall
  const flat = officeWbConstrain('line', { x: 0, y: 0 }, { x: 100, y: 9 });
  assert.ok(near(flat.y, 0, 1e-9) && near(flat.x, Math.hypot(100, 9), 1e-9));
  const diagonal = officeWbConstrain('arrow', { x: 0, y: 0 }, { x: 60, y: -50 });
  assert.ok(near(diagonal.x, -diagonal.y, 1e-9));
  assert.deepEqual(officeWbConstrain('rect', { x: 10, y: 10 }, { x: 110, y: 40 }), { x: 110, y: 110 });
  assert.deepEqual(officeWbConstrain('ellipse', { x: 10, y: 10 }, { x: -20, y: 90 }), { x: -70, y: 90 });
});

test('whatever the office puts on the board is a stroke of the nine old fields — nothing an older version has not seen', () => {
  const next = ids();
  const made: WhiteboardStroke[] = [
    officeWbStroke('pen', officeWbFinishFreehand([{ x: 1, y: 1 }, { x: 30, y: 44 }, { x: 80, y: 20 }], 1), 'brush', PEN, 5),
    officeWbStroke('dot', [{ x: 5, y: 5 }], 'brush', PEN, 5),
    ...OFFICE_WB_SHAPES.map((shape) => officeWbStroke(shape, officeWbShapePoints(shape, { x: 10, y: 10 }, { x: 300, y: 200 }, 4), 'brush', PEN, 6)),
  ];
  made.push(...officeWbMoved(made.slice(0, 2), 12, -7, next));
  made.push(...officeWbErase(made, 'layer-1', [{ x: 150, y: 0 }, { x: 150, y: 400 }], 20, next).added);
  made.push(...officeWbLift([...made, stroke('old-eraser', [[0, 100], [400, 100]], { tool: 'eraser', width: 30 })], made.slice(2, 6), next));
  assert.ok(made.length > 12);
  for (const item of made) {
    assert.deepEqual(Object.keys(item).sort(), NINE, item.id);
    assert.equal(item.tool, 'brush');
    assert.ok(item.points.length >= 1);
    for (const p of item.points) {
      assert.deepEqual(Object.keys(p).sort(), ['x', 'y']);
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
      assert.equal(p.x, Math.round(p.x * 10) / 10, 'one decimal');
    }
    assert.ok(item.width >= OFFICE_WB_WIDTH.min && item.width <= OFFICE_WB_WIDTH.max);
    assert.equal(typeof item.color, 'string');
  }
  // a width out of range is brought back in
  assert.equal(officeWbStroke('w', [{ x: 0, y: 0 }], 'brush', { ...PEN, width: 400 }, 1).width, 50);
  assert.equal(officeWbStroke('w', [{ x: 0, y: 0 }], 'brush', { ...PEN, width: 0 }, 1).width, 1);
  // the board's file check (main refuses anything that does not look like a whiteboard) accepts them
  assert.equal(officeWhiteboardDataProblem({ version: 1, layers: [LAYER], strokes: made, canvasWidth: 1920, canvasHeight: 1080, lastModified: 1 }), null);

  // these are the nine fields the drawing-together bridge copies, and the only ones
  const bridge = source('src/components/widgets/whiteboard/LiveWhiteboardSync.tsx');
  assert.ok(bridge.includes(`  return {
    id: s.id, points, color: s.color, width: s.width,
    layerId: s.layerId, tool: s.tool,
    userId: s.userId, userName: s.userName, timestamp: s.timestamp,
  };`));
  assert.ok(source('src/liveblocks.config.ts').includes("  tool: 'brush' | 'eraser';"));
  // the bridge notices ids coming and going, nothing else — so a moved or cut stroke has to arrive under a new id
  // (what it sends is decided by ids alone: shared/whiteboardLive.ts, tests/officeWhiteboardLive.test.ts)
  assert.ok(bridge.includes('const strokePlan = planWhiteboardStrokePush({ base: baseStrokes, current: strokes, inRoom: (id) => strokeMap.has(id) });'));
  assert.deepEqual(
    planWhiteboardStrokePush({ base: new Set([made[0].id]), current: [{ ...made[0], points: [{ x: 9, y: 9 }] }], inRoom: () => true }),
    { add: [], remove: [] },
    'new points under an old id are not sent',
  );
  assert.ok(bridge.includes('return ids.sort().join(\',\');'));
  // on its way to the room a stroke is thinned (a point left out is within 0.1 of the line that stays). What the office makes comes
  // through with its shape: a line keeps both ends, an arrow all five points, a box its corners, a circle stays closed and within 0.1.
  for (const shape of OFFICE_WB_SHAPES) {
    const points = officeWbShapePoints(shape, { x: 10, y: 10 }, { x: 300, y: 200 }, 4);
    const sent = thinWhiteboardPoints(points);
    assert.deepEqual(sent[0], points[0], shape);
    assert.deepEqual(sent[sent.length - 1], points[points.length - 1], shape);
    if (shape !== 'ellipse') assert.deepEqual(sent, points, shape);
    else {
      assert.ok(sent.length >= 24 && sent.length <= points.length, `ellipse keeps ${sent.length} of ${points.length}`);
      for (const p of points) {
        let near = Infinity;
        for (let i = 0; i + 1 < sent.length; i++) {
          const a = sent[i], b = sent[i + 1], dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
          const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
          near = Math.min(near, Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t));
        }
        assert.ok(near <= 0.1 + 1e-9, `ellipse point ${p.x},${p.y} is ${near} away`);
      }
    }
  }
  // a pen stroke the office has already tidied loses nothing more that can be seen: every point left out is within 0.1
  const pen = officeWbFinishFreehand(Array.from({ length: 120 }, (_, i) => ({ x: 100 + i * 3, y: 300 + 40 * Math.sin(i / 9) })), 1);
  const penSent = thinWhiteboardPoints(pen);
  assert.ok(penSent.length <= pen.length && penSent.length >= 2);
  assert.deepEqual([penSent[0], penSent[penSent.length - 1]], [pen[0], pen[pen.length - 1]]);

  // the office canvas only ever builds brush strokes, and only when the pointer is let go
  const canvas = source('src/features/office/ui/OfficeWhiteboardCanvas.tsx');
  const builds = canvas.match(/officeWbStroke\(createUuid\(\), points, '[a-z]+'/g) ?? [];
  assert.deepEqual(builds, ["officeWbStroke(createUuid(), points, 'brush'", "officeWbStroke(createUuid(), points, 'brush'"]);
  const beforeLettingGo = canvas.slice(0, canvas.indexOf('const finish = useCallback('));
  assert.ok(beforeLettingGo.length > 1000 && !beforeLettingGo.includes('onCommit('), 'nothing is put on the board while the pointer is down');
});

test('an older version draws these strokes as the same lines', () => {
  // the drawing code of the versions the team runs, as it is in the shared engine (checked here so this copy stays honest)
  const engine = source('src/components/widgets/whiteboard/useWhiteboardEngine.ts');
  for (const line of [
    "  if (stroke.points.length === 0) return;",
    "  if (stroke.tool === 'eraser') {\n    ctx.globalCompositeOperation = 'destination-out';",
    "    ctx.globalCompositeOperation = 'source-over';\n    ctx.strokeStyle = stroke.color;",
    "  if (stroke.points.length === 1) {",
    "    ctx.arc(first.x, first.y, stroke.width / 2, 0, Math.PI * 2);",
    "    for (let i = 1; i < stroke.points.length; i++) {\n      ctx.lineTo(stroke.points[i].x, stroke.points[i].y);\n    }\n    ctx.stroke();",
  ]) assert.ok(engine.includes(line), line);
  const oldDraw = (item: WhiteboardStroke) => {
    const out: { mode: string; color: string; width: number; dot: boolean; path: StrokePoint[] } = {
      mode: item.tool === 'eraser' ? 'destination-out' : 'source-over', color: item.tool === 'eraser' ? 'rgba(0,0,0,1)' : item.color, width: item.width, dot: item.points.length === 1, path: [],
    };
    for (const p of item.points) out.path.push({ x: p.x, y: p.y });
    return out;
  };
  // a box drawn in the office: the old code walks the same five corners with the pen it already has
  const box = officeWbStroke('box', officeWbShapePoints('rect', { x: 10, y: 20 }, { x: 110, y: 80 }), 'brush', PEN, 1);
  assert.deepEqual(oldDraw(box), { mode: 'source-over', color: '#E5484D', width: 4, dot: false, path: [{ x: 10, y: 20 }, { x: 110, y: 20 }, { x: 110, y: 80 }, { x: 10, y: 80 }, { x: 10, y: 20 }] });
  // the default pen is the old white pen: on the old dark board it is the white line it always was
  const pen = officeWbStroke('pen', [{ x: 1, y: 1 }, { x: 9, y: 9 }], 'brush', { ...PEN, color: officeDefaultPen('#FFFFFF') }, 1);
  assert.equal(oldDraw(pen).color, '#FFFFFF');
  // what the eraser leaves is brush strokes too — no eraser mark is added for the old code to punch holes with
  const erased = officeWbErase([box], 'layer-1', [{ x: 60, y: 0 }, { x: 60, y: 40 }], 12, ids());
  assert.ok(erased.added.length >= 1 && erased.added.every((item) => oldDraw(item).mode === 'source-over'));
});

// ─── choosing and moving ───────────────────────────────────────

test('choosing: the topmost stroke under the pointer, the strokes a dragged box touches — never an eraser mark or a hidden layer', () => {
  const layers: WhiteboardLayer[] = [LAYER, { id: 'layer-2', name: '레이어 2', visible: true, order: 1 }, { id: 'layer-3', name: '숨김', visible: false, order: 2 }];
  const list = [
    stroke('top-layer', [[0, 0], [100, 0]], { layerId: 'layer-2' }),
    stroke('first', [[0, 0], [100, 0]]),
    stroke('second', [[50, -50], [50, 50]]),
    stroke('mark', [[0, 0], [100, 0]], { tool: 'eraser', width: 30 }),
    stroke('hidden', [[0, 0], [100, 0]], { layerId: 'layer-3' }),
    stroke('dot', [[300, 300]], { width: 10 }),
  ];
  assert.deepEqual(officeWbSelectable(list, layers).map((item) => item.id), ['first', 'second', 'dot', 'top-layer']);
  assert.equal(officeWbPick(list, layers, { x: 50, y: 0 }), 'top-layer', 'the upper layer is on top');
  assert.equal(officeWbPick(list, layers, { x: 50, y: 30 }), 'second');
  assert.equal(officeWbPick(list, layers, { x: 50, y: 53 }), null);
  assert.equal(officeWbPick(list, layers, { x: 50, y: 53 }, 2), 'second', 'a little slack for the hand');
  assert.equal(officeWbPick(list, layers, { x: 304, y: 300 }), 'dot');
  assert.equal(officeWbPick(list, layers, { x: 306, y: 300 }), null);
  assert.equal(officeWbPick(list, [layers[0], { ...layers[1], visible: false }], { x: 20, y: 0 }), 'first');
  assert.equal(officeWbHit(stroke('none', []), { x: 0, y: 0 }, 99), false);

  // a box picks what it touches: a point inside, or a line crossing it without a point inside
  assert.deepEqual(officeWbInRect(list, layers, officeWbRectOf({ x: 60, y: 10 }, { x: 40, y: -10 })), ['first', 'second', 'top-layer']);
  assert.deepEqual(officeWbInRect(list, layers, officeWbRectOf({ x: 290, y: 290 }, { x: 310, y: 310 })), ['dot']);
  assert.deepEqual(officeWbInRect(list, layers, officeWbRectOf({ x: 200, y: 200 }, { x: 250, y: 250 })), []);

  assert.deepEqual(officeWbBounds([list[1], list[5]]), { x0: -2, y0: -2, x1: 305, y1: 305 });
  assert.equal(officeWbBounds([]), null);
});

test('moving a stroke takes it off and puts a copy under a new id — the bridge would not send a change to the same id', () => {
  const next = ids('m');
  const from = [stroke('a', [[10, 10], [20, 25.04]], { userId: 'someone', userName: '다른 사람', color: '#2F6FE4', width: 8, timestamp: 77 }), stroke('b', [[5, 5]])];
  const moved = officeWbMoved(from, 100.02, -3.33, next);
  assert.deepEqual(moved.map((item) => item.id), ['m1', 'm2']);
  assert.deepEqual(moved[0].points, [{ x: 110, y: 6.7 }, { x: 120, y: 21.7 }]);
  // still the same person's stroke, same pen, same layer, same time
  assert.deepEqual({ ...moved[0], id: 'a', points: from[0].points }, from[0]);
  assert.deepEqual(from[0].points, [{ x: 10, y: 10 }, { x: 20, y: 25.04 }], 'the original is not changed');
});

// ─── the eraser ────────────────────────────────────────────────

test('the eraser cuts the strokes it touches and leaves the rest of them as strokes', () => {
  const line = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
  // a 20-wide eraser on the middle of a 4-wide line: gone wherever the eraser's edge reached the ink (10 + 2 on each side)
  const cut = officeWbCut(line, 4, [{ x: 50, y: 0 }], 20) as StrokePoint[][];
  assert.equal(cut.length, 2);
  assert.deepEqual(cut[0][0], { x: 0, y: 0 });
  assert.ok(near(cut[0][1].x, 38) && cut[0][1].y === 0, JSON.stringify(cut[0]));
  assert.ok(near(cut[1][0].x, 62) && cut[1][0].y === 0, JSON.stringify(cut[1]));
  assert.deepEqual(cut[1][1], { x: 100, y: 0 });
  // dragged across: the same, wherever the path crosses
  const across = officeWbCut(line, 4, [{ x: 30, y: -40 }, { x: 30, y: 40 }], 10) as StrokePoint[][];
  assert.ok(near(across[0][1].x, 23) && near(across[1][0].x, 37));
  // a coarser look along the line finds the same edge (the edge is searched for, not taken from the nearest sample)
  const coarse = officeWbCut(line, 4, [{ x: 30, y: -40 }, { x: 30, y: 40 }], 10, 2) as StrokePoint[][];
  assert.ok(near(coarse[0][1].x, 23) && near(coarse[1][0].x, 37));

  // not touched: nothing to do. Wholly covered: nothing left. One end: one piece
  assert.equal(officeWbCut(line, 4, [{ x: 50, y: 13 }], 20), null);
  assert.equal(officeWbCut(line, 4, [{ x: 500, y: 500 }, { x: 600, y: 500 }], 100), null);
  assert.deepEqual(officeWbCut(line, 4, [{ x: -10, y: 0 }, { x: 110, y: 0 }], 12), []);
  const end = officeWbCut(line, 4, [{ x: 100, y: 0 }], 20) as StrokePoint[][];
  assert.equal(end.length, 1);
  assert.ok(near(end[0][end[0].length - 1].x, 88));
  // a dot is there or gone
  assert.deepEqual(officeWbCut([{ x: 5, y: 5 }], 6, [{ x: 8, y: 5 }], 10), []);
  assert.equal(officeWbCut([{ x: 5, y: 5 }], 6, [{ x: 40, y: 5 }], 10), null);
  assert.equal(officeWbCut([], 4, [{ x: 0, y: 0 }], 10), null);
  assert.equal(officeWbCut(line, 4, [], 10), null);

  // a bent line keeps its corners in the pieces
  const bent = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  const pieces = officeWbCut(bent, 2, [{ x: 100, y: 50 }], 20) as StrokePoint[][];
  assert.equal(pieces.length, 2);
  assert.deepEqual(pieces[0].slice(0, 2), [{ x: 0, y: 0 }, { x: 100, y: 0 }]);
  assert.ok(near(pieces[0][2].y, 39) && pieces[0][2].x === 100);
  assert.ok(near(pieces[1][0].y, 61));
  assert.deepEqual(pieces[1].slice(1), [{ x: 100, y: 100 }, { x: 0, y: 100 }]);
  // a crumb shorter than half a point is not left behind
  assert.deepEqual(officeWbCut([{ x: 0, y: 0 }, { x: 12.3, y: 0 }], 4, [{ x: 0, y: 0 }], 20), []);
});

test('erasing is one step that takes the touched strokes off and puts their pieces on, only on the layer being drawn on', () => {
  const next = ids('p');
  const list = [
    stroke('a', [[0, 0], [100, 0]], { userId: 'someone', userName: '다른 사람', color: '#2F6FE4', width: 4, timestamp: 77 }),
    stroke('far', [[0, 300], [100, 300]]),
    stroke('other-layer', [[0, 0], [100, 0]], { layerId: 'layer-2' }),
    stroke('gone', [[45, -5], [55, 5]]),
  ];
  const op = officeWbErase(list, 'layer-1', [{ x: 50, y: -30 }, { x: 50, y: 30 }], 20, next);
  assert.deepEqual(op.removed.map((item) => item.id), ['a', 'gone']);
  assert.deepEqual(op.added.map((item) => item.id), ['p1', 'p2']);
  // the pieces are still that person's stroke with that pen
  for (const piece of op.added) assert.deepEqual({ ...piece, id: 'a', points: list[0].points }, list[0]);
  assert.ok(near(op.added[0].points[1].x, 38) && near(op.added[1].points[0].x, 62));
  // nothing touched: an empty step (nothing is saved, nothing is sent)
  assert.deepEqual(officeWbErase(list, 'layer-1', [{ x: 500, y: 500 }], 20, next), { removed: [], added: [] });
  assert.deepEqual(officeWbErase(list, 'layer-1', [], 20, next), { removed: [], added: [] });
  assert.deepEqual(officeWbErase(list, 'layer-9', [{ x: 50, y: 0 }], 20, next), { removed: [], added: [] });

  const after = officeWbApply(list, op);
  assert.deepEqual(after.map((item) => item.id), ['far', 'other-layer', 'p1', 'p2']);
  assert.ok(after.every((item) => item.tool === 'brush'), 'no eraser mark is added');
});

test('an eraser mark left by an older version: what it dug out stays out when the stroke is moved, cut or brought back', () => {
  const line = stroke('a', [[0, 0], [100, 0]]);
  const mark = stroke('mark', [[50, -30], [50, 30]], { tool: 'eraser', width: 20 });
  const next = ids('l');
  // the mark comes after the line: the line is seen with a gap, and that is what is lifted
  const lifted = officeWbLift([line, mark], [line], next);
  assert.deepEqual(lifted.map((item) => item.id), ['l1', 'l2']);
  assert.ok(near(lifted[0].points[1].x, 38) && near(lifted[1].points[0].x, 62));
  // a mark before the line, or on another layer, digs nothing out of it: the stroke itself comes back
  assert.deepEqual(officeWbLift([mark, line], [line], next), [line]);
  assert.deepEqual(officeWbLift([line, { ...mark, layerId: 'layer-2' }], [line], next), [line]);
  assert.deepEqual(officeWbLift([line, { ...mark, points: [{ x: 50, y: 200 }] }], [line], next), [line]);
  // marks themselves and strokes that are not on the board are handed back as they are
  assert.deepEqual(officeWbLift([line, mark], [mark, stroke('elsewhere', [[0, 0], [9, 9]])], next).map((item) => item.id), ['mark', 'elsewhere']);

  // cutting it somewhere else: the pieces go to the end of the list, after the mark — the old gap must still be a gap
  const op = officeWbErase([line, mark], 'layer-1', [{ x: 10, y: 0 }], 10, ids('c'));
  assert.deepEqual(op.removed, [line]);
  assert.equal(op.added.length, 3);
  assert.ok(near(op.added[0].points[1].x, 3) && near(op.added[1].points[0].x, 17) && near(op.added[1].points[1].x, 38) && near(op.added[2].points[0].x, 62));
  // the mark itself is never cut or removed by the eraser
  assert.ok(!op.removed.includes(mark));
});

// ─── undo ──────────────────────────────────────────────────────

test('one step takes strokes off and puts strokes on, by id; undo and redo walk the steps I made in this panel', () => {
  const a = stroke('a', [[0, 0], [1, 1]]), b = stroke('b', [[2, 2], [3, 3]]), c = stroke('c', [[4, 4]]);
  const list = [a, b];
  // nothing to change: the very same list (so nothing is saved or sent)
  assert.equal(officeWbApply(list, { removed: [], added: [] }), list);
  assert.equal(officeWbApply(list, { removed: [c], added: [a] }), list);
  assert.deepEqual(officeWbApply(list, { removed: [a], added: [c] }), [b, c]);
  assert.deepEqual(officeWbApply(list, { removed: [], added: [c, c] }).map((item) => item.id), ['a', 'b', 'c', 'c'].slice(0, 4));
  assert.deepEqual(officeWbInvert({ removed: [a], added: [c] }), { removed: [c], added: [a] });

  let history = EMPTY_OFFICE_WB_HISTORY;
  const draw: OfficeWbOp = { removed: [], added: [c] };
  history = officeWbHistoryPush(history, draw);
  assert.equal(officeWbHistoryPush(history, { removed: [], added: [] }), history, 'an empty step is not remembered');
  let board = officeWbApply(list, draw);
  // undo takes my stroke off again; somebody else's strokes that arrived meanwhile stay
  const d = stroke('d', [[9, 9]], { userId: 'someone' });
  board = [...board, d];
  let step = officeWbHistoryUndo(history);
  history = step.history;
  board = officeWbApply(board, step.apply as OfficeWbOp);
  assert.deepEqual(board.map((item) => item.id), ['a', 'b', 'd']);
  assert.equal(officeWbHistoryUndo(history).apply, null);
  step = officeWbHistoryRedo(history);
  history = step.history;
  board = officeWbApply(board, step.apply as OfficeWbOp);
  assert.deepEqual(board.map((item) => item.id), ['a', 'b', 'd', 'c']);
  assert.equal(officeWbHistoryRedo(history).apply, null);
  // undoing a stroke somebody else already removed changes nothing
  assert.equal(officeWbApply([a, b], officeWbInvert(draw)).length, 2);
  // a new step forgets what could be redone
  history = officeWbHistoryUndo(history).history;
  history = officeWbHistoryPush(history, { removed: [a], added: [] });
  assert.equal(history.redo.length, 0);

  // a step whose undo is not its mirror (a stroke dug out by an old eraser mark comes back as its pieces)
  const pieces = [stroke('a1', [[0, 0], [0.4, 0.4]]), stroke('a2', [[0.6, 0.6], [1, 1]])];
  let two = officeWbHistoryPush(EMPTY_OFFICE_WB_HISTORY, { removed: [a], added: [] }, { removed: [], added: pieces });
  let now = officeWbApply([a, b], { removed: [a], added: [] });
  const back = officeWbHistoryUndo(two);
  two = back.history;
  now = officeWbApply(now, back.apply as OfficeWbOp);
  assert.deepEqual(now.map((item) => item.id), ['b', 'a1', 'a2']);
  const again = officeWbHistoryRedo(two);
  now = officeWbApply(now, again.apply as OfficeWbOp);
  assert.deepEqual(now.map((item) => item.id), ['b'], 'redo takes off what undo put back');

  // only the last hundred steps are kept
  let long = EMPTY_OFFICE_WB_HISTORY;
  for (let i = 0; i < OFFICE_WB_HISTORY_LIMIT + 20; i++) long = officeWbHistoryPush(long, { removed: [], added: [stroke(`s${i}`, [[i, i]])] });
  assert.equal(long.undo.length, OFFICE_WB_HISTORY_LIMIT);
  assert.equal(long.undo[long.undo.length - 1].op.added[0].id, `s${OFFICE_WB_HISTORY_LIMIT + 19}`);
});

test('drawing with others: a stroke somebody removed while I dragged it is not moved, and is not brought back by my undo', () => {
  const a = stroke('a', [[0, 0], [10, 0]]), b = stroke('b', [[0, 5], [10, 5]]), c = stroke('c', [[0, 9], [10, 9]]);
  const dragged = [a, b];
  // everything still there: the very same array (nothing to recompute)
  assert.equal(officeWbPresent([a, b, c], dragged), dragged);
  // somebody removed b (or cut it into pieces under new ids) while it was dragged: only a is still mine to move
  assert.deepEqual(officeWbPresent([a, c, stroke('b-piece', [[0, 5], [4, 5]])], dragged), [a]);
  assert.deepEqual(officeWbPresent([c], dragged), []);
  assert.deepEqual(officeWbPresent([], []), []);

  // the canvas asks again at the moment the pointer is released, and while the list changes under a drag
  const canvas = source('src/features/office/ui/OfficeWhiteboardCanvas.tsx');
  assert.match(canvas, /const alive = officeWbPresent\(all, gesture\.strokes\);\n\s*if \(commit && gesture\.moved && alive\.length > 0\) \{\n[^\n]*\n\s*const op = officeWbMove\(all, alive, gesture\.dx, gesture\.dy, createUuid\);\n\s*const moved = op\.added;/);
  assert.match(canvas, /onCommit\(op, moved\.map\(\(stroke\) => stroke\.id\)\);/);
  // (officeWbMove takes the shape as it looks now and takes off exactly the strokes it was given)
  const gone = stroke('gone', [[0, 0], [10, 0]]);
  const moveOp = officeWbMove([a, c], [a], 3, 4, ids('v'));
  assert.deepEqual([moveOp.removed, moveOp.added.map((item) => [item.id, item.points])], [[a], [['v1', [{ x: 3, y: 4 }, { x: 13, y: 4 }]]]]);
  assert.deepEqual(officeWbMove([c], [], 3, 4, ids('w')).added, []);
  assert.ok(!officeWbApply([a, c], officeWbMove([a, c], officeWbPresent([a, c], [a, gone]), 1, 1, ids('x'))).some((item) => item.id === 'gone'));
  assert.match(canvas, /const alive = officeWbPresent\(strokes, gesture\.strokes\);\n\s*gesture\.strokes = alive;\n\s*gesture\.lifted = officeWbLift\(strokes, alive, createUuid\);/);
  assert.ok(!canvas.includes('officeWbMoved(gesture.lifted'), 'what is put on the board is not the shape taken when the drag began');
  // the panel does not write down as "taken off by me" a stroke that was already gone
  const panel = source('src/features/office/ui/OfficeWhiteboard.tsx');
  assert.match(panel, /const gone = officeWbPresent\(now, op\.removed\);\n\s*const done: OfficeWbOp = gone === op\.removed \? op : \{ \.\.\.op, removed: gone \};\n\s*if \(done\.removed\.length === 0 && done\.added\.length === 0\) return;/);
  assert.match(panel, /engineRef\.current\.mutateStrokes\(\(list\) => officeWbApply\(list, done, inPlace\)\);\n\s*historyRef\.current = officeWbHistoryPush\(historyRef\.current, done, back\);/);
});

test('a stroke I drew, dug out by an older version\'s eraser, then erased by me: undoing twice leaves none of it on the board', () => {
  // 1. I draw a line.
  const line = stroke('a', [[0, 0], [100, 0]]);
  const draw: OfficeWbOp = { removed: [], added: [line] };
  let history = officeWbHistoryPush(EMPTY_OFFICE_WB_HISTORY, draw);
  let board = officeWbApply([], draw);
  // 2. A teammate on an older version rubs an eraser mark across its middle.
  const mark = stroke('mark', [[50, -30], [50, 30]], { tool: 'eraser', width: 20, userId: 'someone' });
  board = [...board, mark];
  // 3. I erase its left end. What my undo will bring back is the line as it looked: two pieces under new ids.
  const erase = officeWbErase(board, 'layer-1', [{ x: 10, y: 0 }], 10, ids('p'));
  const { lifted, swaps } = officeWbLiftSwaps(board, erase.removed, ids('f'));
  assert.deepEqual(lifted.map((item) => item.id), ['f1', 'f2']);
  assert.deepEqual([...swaps.keys()], ['a']);
  assert.deepEqual(swaps.get('a'), lifted);
  assert.deepEqual(officeWbLift(board, erase.removed, ids('f')), lifted, 'the plain lift is the same pieces');
  // the earlier step remembered the line by its old id: it is rewritten to the pieces, where it added and where its undo removes
  history = officeWbHistorySwap(history, swaps);
  assert.deepEqual(history.undo[0].op.added.map((item) => item.id), ['f1', 'f2']);
  assert.deepEqual(history.undo[0].back.removed.map((item) => item.id), ['f1', 'f2']);
  history = officeWbHistoryPush(history, erase, { removed: erase.added, added: lifted });
  board = officeWbApply(board, erase);
  assert.deepEqual(board.map((item) => item.id), ['mark', 'p1', 'p2', 'p3']);

  // undo the erase: the two pieces are back
  let step = officeWbHistoryUndo(history);
  history = step.history; board = officeWbApply(board, step.apply as OfficeWbOp);
  assert.deepEqual(board.map((item) => item.id), ['mark', 'f1', 'f2']);
  // undo the drawing: nothing of my line is left (before the rewrite the old id was looked for, and the pieces stayed)
  step = officeWbHistoryUndo(history);
  history = step.history; board = officeWbApply(board, step.apply as OfficeWbOp);
  assert.deepEqual(board.map((item) => item.id), ['mark']);
  // redo, twice: the line as it looked, then my erase again
  step = officeWbHistoryRedo(history);
  history = step.history; board = officeWbApply(board, step.apply as OfficeWbOp);
  assert.deepEqual(board.map((item) => item.id), ['mark', 'f1', 'f2']);
  step = officeWbHistoryRedo(history);
  history = step.history; board = officeWbApply(board, step.apply as OfficeWbOp);
  assert.deepEqual(board.map((item) => item.id), ['mark', 'p1', 'p2', 'p3']);

  // nothing to rewrite: the very same history; a stroke nobody dug into has no entry
  assert.equal(officeWbHistorySwap(history, new Map()), history);
  assert.equal(officeWbHistorySwap(history, new Map([['not-here', [line]]])), history);
  assert.equal(officeWbLiftSwaps([line], [line], ids('x')).swaps.size, 0);
  // steps waiting to be redone are rewritten the same way
  const waiting = officeWbHistoryUndo(officeWbHistoryPush(EMPTY_OFFICE_WB_HISTORY, draw)).history;
  assert.deepEqual(officeWbHistorySwap(waiting, swaps).redo[0].op.added.map((item) => item.id), ['f1', 'f2']);

  // the panel rewrites the steps before it writes the new one
  const panel = source('src/features/office/ui/OfficeWhiteboard.tsx');
  assert.match(panel, /const \{ lifted, swaps \} = officeWbLiftSwaps\(now, done\.removed, createUuid\);\n\s*restored = lifted;\n[^\n]*\n\s*historyRef\.current = officeWbHistorySwap\(historyRef\.current, swaps\);/);
});

// ─── the stacking order ────────────────────────────────────────

test('a board kept in a file: pieces, moved strokes and strokes brought back sit where the stroke was — the writing stays on top of the band', () => {
  const id = (item: WhiteboardStroke) => item.id;
  // a thick band, writing across it, and something drawn later (three moments, as strokes drawn by hand always are)
  const band = stroke('band', [[0, 0], [200, 0]], { width: 40, color: '#FDCB6E', timestamp: 1 });
  const text = stroke('text', [[20, -5], [180, 5]], { timestamp: 2 });
  const later = stroke('later', [[0, 50], [10, 50]], { timestamp: 3 });
  const list = [band, text, later];

  // rubbing out the right end of the band
  const erase = officeWbErase(list, 'layer-1', [{ x: 190, y: 0 }], 10, ids('p'));
  assert.deepEqual(erase.removed, [band]);
  assert.deepEqual(erase.added.map(id), ['p1']);
  assert.deepEqual([...(erase.before ?? [])], [['p1', 'text']], 'the step says where the piece belongs: in front of what came after the band');
  // the board drawn on together: the piece goes to the end, as every newly arrived stroke does there
  assert.deepEqual(officeWbApply(list, erase).map(id), ['text', 'later', 'p1']);
  // a board in a file: the piece is where the band was — it does not come up over the writing
  const erased = officeWbApply(list, erase, true);
  assert.deepEqual(erased.map(id), ['p1', 'text', 'later']);
  // undo: the band is back under the writing (the list is what it was), redo: the piece again in that place
  const seats = officeWbSeats(list, erase.removed);
  assert.deepEqual([...seats], [['band', 'text']]);
  let history = officeWbHistoryPush(EMPTY_OFFICE_WB_HISTORY, erase, { removed: erase.added, added: erase.removed, before: seats });
  let step = officeWbHistoryUndo(history);
  history = step.history;
  const undone = officeWbApply(erased, step.apply as OfficeWbOp, true);
  assert.deepEqual(undone, list);
  assert.deepEqual(officeWbApply(erased, step.apply as OfficeWbOp).map(id), ['text', 'later', 'band'], 'without the seat it would land on top');
  step = officeWbHistoryRedo(history);
  assert.deepEqual(officeWbApply(undone, step.apply as OfficeWbOp, true).map(id), ['p1', 'text', 'later']);

  // cut in two (the eraser nicks the band's edge, clear of the writing): both pieces in the band's place, in their order
  const middle = officeWbErase(list, 'layer-1', [{ x: 100, y: 22 }], 10, ids('q'));
  assert.deepEqual(middle.removed, [band]);
  assert.deepEqual(officeWbApply(list, middle, true).map(id), ['q1', 'q2', 'text', 'later']);
  // two strokes cut by one rub: each one's pieces in that stroke's own place
  const both = officeWbErase(list, 'layer-1', [{ x: 100, y: -30 }, { x: 100, y: 30 }], 4, ids('r'));
  assert.deepEqual(both.removed.map(id), ['band', 'text']);
  assert.deepEqual(officeWbApply(list, both, true).map((item) => [item.id, item.timestamp]), [['r1', 1], ['r2', 1], ['r3', 2], ['r4', 2], ['later', 3]]);

  // moving the band: the copy (a new id) keeps the band's place; undo puts the band itself back there
  const moved = officeWbMoved([band], 5, 5, ids('m'));
  const move: OfficeWbOp = { removed: [band], added: moved };
  const afterMove = officeWbApply(list, move, true);
  assert.deepEqual(afterMove.map(id), ['m1', 'text', 'later']);
  assert.deepEqual(officeWbApply(afterMove, { removed: moved, added: [band], before: officeWbSeats(list, [band]) }, true), list);

  // taking strokes off and bringing them back: each returns in front of the stroke that came after it
  const off: OfficeWbOp = { removed: [band, text], added: [] };
  const offSeats = officeWbSeats(list, off.removed);
  assert.deepEqual([...offSeats], [['band', 'later'], ['text', 'later']], 'written in the order of the list');
  assert.deepEqual(officeWbApply(officeWbApply(list, off, true), { removed: [], added: [band, text], before: offSeats }, true), list);
  // whatever order they were chosen in (and are handed back in): side by side again as they were
  assert.deepEqual(officeWbApply([later], { removed: [], added: [text, band], before: officeWbSeats(list, [text, band]) }, true), list);
  // the last stroke has nothing after it: its seat is the end
  assert.deepEqual([...officeWbSeats(list, [later])], [['later', OFFICE_WB_SEAT_END]]);
  assert.deepEqual(officeWbApply([band, text], { removed: [], added: [later], before: officeWbSeats(list, [later]) }, true), list);
  // a seat whose neighbour is gone meanwhile: the stroke still comes back (at the end), nothing is lost
  assert.deepEqual(officeWbApply([text], { removed: [], added: [band], before: new Map([['band', 'not-here']]) }, true).map(id), ['text', 'band']);

  // a new stroke is always on top, and a step that changes nothing still hands back the very same list
  const fresh = stroke('fresh', [[1, 1], [2, 2]], { timestamp: 4 });
  assert.deepEqual(officeWbApply(list, { removed: [], added: [fresh] }, true).map(id), ['band', 'text', 'later', 'fresh']);
  assert.equal(officeWbApply(list, { removed: [], added: [] }, true), list);
  assert.equal(officeWbApply(list, { removed: [fresh], added: [band] }, true), list);

  // a stroke that comes back as pieces (dug out by an old eraser mark): every piece gets the seat
  const mark = stroke('mark', [[50, -30], [50, 30]], { tool: 'eraser', width: 20, timestamp: 5 });
  const dug = officeWbLiftSwaps([band, text, mark], [band], ids('f'));
  assert.deepEqual([...officeWbSeats([band, text, mark], [band], dug.swaps)], [['f1', 'text'], ['f2', 'text']]);
});

test('a board kept in a file: pieces of one stroke that lie apart in the list each keep their own place (a board edited before, or a copy of the shared one)', () => {
  const id = (item: WhiteboardStroke) => item.id;
  // a band was cut in two, writing went over it, and the second piece was cut again when cut pieces still went to the end of the list:
  // three pieces of one stroke (same person, same moment, same colour and width), one under the writing and two over it
  const kin = { width: 40, color: '#FDCB6E', timestamp: 1 };
  const f1 = stroke('f1', [[0, 0], [90, 0]], kin), f2 = stroke('f2', [[110, 0], [150, 0]], kin), f3 = stroke('f3', [[170, 0], [260, 0]], kin);
  const text = stroke('text', [[20, -5], [180, 5]], { timestamp: 2 });
  const list = [f1, text, f2, f3];

  // all three moved at once (chosen in another order than they lie in): each copy takes the place of its own stroke
  const chosen = [f3, f1, f2];
  const move = officeWbMove(list, chosen, 0, 20, ids('m'));
  assert.equal(move.removed, chosen);
  assert.deepEqual([...(move.before ?? [])], [['m2', 'text'], ['m3', OFFICE_WB_SEAT_END], ['m1', OFFICE_WB_SEAT_END]], 'each copy: in front of what came after its own stroke');
  const moved = officeWbApply(list, move, true);
  assert.deepEqual(moved.map(id), ['m2', 'text', 'm3', 'm1'], 'the writing is still between them');
  // without the note of where each belongs they would all gather where the first one was — the two upper pieces would sink under the writing
  assert.deepEqual(officeWbApply(list, { removed: move.removed, added: move.added }, true).map(id), ['m1', 'm2', 'm3', 'text']);
  // undo: the three are back exactly where they were (the last two had nothing after them — their seat is the end, in their old order)
  const seats = officeWbSeats(list, move.removed);
  assert.deepEqual([...seats], [['f1', 'text'], ['f2', OFFICE_WB_SEAT_END], ['f3', OFFICE_WB_SEAT_END]]);
  let history = officeWbHistoryPush(EMPTY_OFFICE_WB_HISTORY, move, { removed: move.added, added: chosen, before: seats });
  let step = officeWbHistoryUndo(history);
  history = step.history;
  const undone = officeWbApply(moved, step.apply as OfficeWbOp, true);
  assert.deepEqual(undone, list);
  // redo: the same picture as after the move
  step = officeWbHistoryRedo(history);
  assert.deepEqual(officeWbApply(undone, step.apply as OfficeWbOp, true), moved);

  // one rub across two of the pieces: the pieces of each stay where that one was
  const rub = officeWbErase(list, 'layer-1', [{ x: 50, y: -30 }, { x: 50, y: 30 }, { x: 215, y: 30 }, { x: 215, y: -30 }], 4, ids('r'));
  assert.deepEqual(rub.removed.map(id), ['f1', 'text', 'f3']);
  const rubbed = officeWbApply(list, rub, true);
  const of = (piece: WhiteboardStroke) => (piece.timestamp === 2 ? 'text' : piece.points[0].x < 100 ? 'f1' : piece.points[0].x < 170 ? 'f2' : 'f3');
  assert.deepEqual(rubbed.map(of), ['f1', 'f1', 'text', 'text', 'f2', 'f3', 'f3']);
  assert.ok(rubbed.includes(f2));
  assert.deepEqual(officeWbApply(rubbed, { removed: rub.added, added: rub.removed, before: officeWbSeats(list, rub.removed) }, true), list);
  // (the same rub with the note taken away: the pieces of the last one would drop down to where the first one was)
  assert.deepEqual(officeWbApply(list, { removed: rub.removed, added: rub.added }, true).map(of), ['f1', 'f1', 'f3', 'f3', 'text', 'text', 'f2']);

  // taking off the two upper pieces and a later undo: back at the end, in their order — not down where the first piece lies
  const off = [f3, f2];
  const offSeats = officeWbSeats(list, off);
  assert.deepEqual(officeWbApply([f1, text], { removed: [], added: off, before: offSeats }, true), list);

  // a step rewritten because one of its strokes will come back as pieces: every piece gets that stroke's seat, in its place in the order
  const parts = [stroke('m2a', [[0, 20], [40, 20]], kin), stroke('m2b', [[60, 20], [90, 20]], kin)];
  const rewritten = officeWbHistorySwap(officeWbHistoryPush(EMPTY_OFFICE_WB_HISTORY, move, { removed: move.added, added: chosen, before: seats }), new Map([['m2', parts]]));
  assert.deepEqual([...(rewritten.undo[0].op.before ?? [])], [['m2a', 'text'], ['m2b', 'text'], ['m3', OFFICE_WB_SEAT_END], ['m1', OFFICE_WB_SEAT_END]]);
  assert.deepEqual(officeWbApply(list, rewritten.undo[0].op, true).map(id), ['m2a', 'm2b', 'text', 'm3', 'm1']);
  assert.equal([...(move.before ?? [])].length, 3, 'the step that was handed in is not changed');
  // and when the stroke a seat points at will come back as pieces, the seat points at the first of them
  const anchored = officeWbHistorySwap(officeWbHistoryPush(EMPTY_OFFICE_WB_HISTORY, move, { removed: move.added, added: chosen, before: seats }), new Map([['text', [stroke('t1', [[20, -5], [90, 0]], { timestamp: 2 }), stroke('t2', [[110, 0], [180, 5]], { timestamp: 2 })]]]));
  assert.deepEqual([...(anchored.undo[0].op.before ?? [])][0], ['m2', 't1']);
  assert.deepEqual([...(anchored.undo[0].back.before ?? [])][0], ['f1', 't1']);

  // a stroke dug out by an old eraser mark is moved as its visible pieces: each piece gets that stroke's seat
  const line = stroke('line', [[0, 0], [100, 0]], { timestamp: 1 }), mark = stroke('mark', [[50, -30], [50, 30]], { tool: 'eraser', width: 20, timestamp: 2 });
  const lifted = officeWbMove([line, mark, text], [line, text], 0, 10, ids('n'));
  assert.equal(lifted.added.length, 3);
  assert.deepEqual([...(lifted.before ?? [])].map(([, neighbour]) => neighbour), ['mark', 'mark', OFFICE_WB_SEAT_END]);
  // a redo puts the copies where the step says, whatever the undo brought back (here: the visible pieces, under new ids)
  const back = officeWbLiftSwaps([line, mark, text], [line], ids('k'));
  let steps = officeWbHistoryPush(EMPTY_OFFICE_WB_HISTORY, lifted, { removed: lifted.added, added: [...back.lifted, text], before: officeWbSeats([line, mark, text], [line, text], back.swaps) });
  const undoing = officeWbHistoryUndo(steps);
  steps = undoing.history;
  const restored = officeWbApply(officeWbApply([line, mark, text], lifted, true), undoing.apply as OfficeWbOp, true);
  assert.deepEqual(restored.map(id), ['mark', 'k1', 'k2', 'text']);
  const redoing = officeWbHistoryRedo(steps);
  assert.deepEqual(officeWbApply(restored, redoing.apply as OfficeWbOp, true), officeWbApply([line, mark, text], lifted, true));
});

test('a board kept in a file, with an eraser mark of an older version on it: what is put back goes after the mark, never where the mark would dig into it again', () => {
  const id = (item: WhiteboardStroke) => item.id;
  const line = stroke('line', [[0, 0], [100, 0]], { timestamp: 1 });
  const mark = stroke('mark', [[50, -30], [50, 30]], { tool: 'eraser', width: 20, timestamp: 2 });
  const top = stroke('top', [[0, 20], [100, 20]], { timestamp: 3 });
  const elsewhere = stroke('elsewhere', [[0, 0], [100, 0]], { layerId: 'layer-2', timestamp: 4 });
  const list = [line, mark, top, elsewhere];
  // the line is moved across the mark: what is moved is the line as it looked (two pieces), and it lands after the mark —
  // in the line's own place the mark would punch a new hole into it
  const moved = officeWbMoved(officeWbLift(list, [line], ids('l')), 0, 10, ids('m'));
  assert.equal(moved.length, 2);
  const after = officeWbApply(list, { removed: [line], added: moved }, true);
  assert.deepEqual(after.map(id), ['mark', 'm1', 'm2', 'top', 'elsewhere'], 'after the mark, still under what was drawn later');
  // a mark on another layer pushes nothing
  const other = stroke('other', [[0, 0], [9, 9]], { layerId: 'layer-2', timestamp: 6 });
  const copy = officeWbMoved([elsewhere], 1, 1, ids('e'));
  assert.deepEqual(officeWbApply([elsewhere, mark, other], { removed: [elsewhere], added: copy }, true).map(id), ['e1', 'mark', 'other']);
  // the mark itself is never moved or dropped by any of this
  assert.ok(after.includes(mark));
});

test('the stacking order: only boards kept in a file are placed in place; rewriting a step keeps its seats', () => {
  const panel = source('src/features/office/ui/OfficeWhiteboard.tsx');
  // the board drawn on together is ordered by the service (the bridge refills the list in its order) — there the steps append, as before
  assert.ok(panel.includes('const inPlace = !live;'));
  assert.ok(panel.includes('seats = officeWbSeats(now, done.removed, swaps);'));
  assert.ok(panel.includes('{ removed: done.added, added: restored, before: seats }'));
  // nothing of this is saved or sent: the seats live on the step, and a step is never part of the board
  assert.ok(!source('src/components/widgets/whiteboard/LiveWhiteboardSync.tsx').includes('before'));
  assert.ok(!source('src/types/whiteboard.ts').includes('before'));

  // officeWbHistorySwap rewrites ids in earlier steps — the seats written on those steps go along.
  // The step: x was moved (it became b); both belong in front of a. Undo takes b off and puts x back there.
  const x = stroke('x', [[0, 9], [10, 9]], { timestamp: 1 }), a = stroke('a', [[0, 0], [10, 0]], { timestamp: 2 }), b = stroke('b', [[0, 5], [10, 5]], { timestamp: 1 });
  const forth = new Map([['b', 'a']]), seats = new Map([['x', 'a']]);
  const first = officeWbHistoryPush(EMPTY_OFFICE_WB_HISTORY, { removed: [x], added: [b], before: forth }, { removed: [b], added: [x], before: seats });
  const history = officeWbHistoryPush(first, { removed: [], added: [stroke('c', [[1, 1], [2, 2]], { timestamp: 3 })] });
  // b will come back as two pieces: the step now adds (and its undo takes off) the pieces, each with b's seat; where x returns is untouched
  const bParts = [stroke('b1', [[0, 5], [4, 5]], { timestamp: 1 }), stroke('b2', [[6, 5], [10, 5]], { timestamp: 1 })];
  const swapped = officeWbHistorySwap(history, new Map([['b', bParts]]));
  assert.deepEqual(swapped.undo[0].op.added.map((item) => item.id), ['b1', 'b2']);
  assert.deepEqual(swapped.undo[0].back.removed.map((item) => item.id), ['b1', 'b2']);
  assert.deepEqual([...(swapped.undo[0].op.before ?? [])], [['b1', 'a'], ['b2', 'a']]);
  assert.equal(swapped.undo[0].back.before, seats, 'the seat of what the undo brings back is kept');
  assert.equal(swapped.undo[1], history.undo[1], 'a step that names none of the rewritten strokes is the same step');
  // a seat that points at a stroke which will come back as pieces now points at the first piece (and is dropped when no piece is left)
  const aParts = [stroke('a1', [[0, 0], [4, 0]], { timestamp: 2 }), stroke('a2', [[6, 0], [10, 0]], { timestamp: 2 })];
  const pointed = officeWbHistorySwap(history, new Map([['a', aParts]]));
  assert.deepEqual([...(pointed.undo[0].back.before ?? [])], [['x', 'a1']]);
  assert.deepEqual([...(pointed.undo[0].op.before ?? [])], [['b', 'a1']]);
  assert.deepEqual(pointed.undo[0].back.added.map((item) => item.id), ['x'], 'what the step brings back is not renamed');
  assert.deepEqual([...(officeWbHistorySwap(history, new Map([['a', []]])).undo[0].back.before ?? [])], []);
  assert.equal(history.undo[0].back.before, seats, 'the step that was handed in is not changed');
  assert.equal(history.undo[0].op.before, forth);
  // with the neighbour back as its pieces, the stroke is put in front of the first of them
  assert.deepEqual(officeWbApply([aParts[0], aParts[1]], { removed: [], added: [x], before: pointed.undo[0].back.before }, true).map((item) => item.id), ['x', 'a1', 'a2']);
  // a redo hands the step's own seats on
  const undone = officeWbHistoryUndo(history).history;
  assert.equal(officeWbHistoryRedo(undone).apply?.before, undefined, 'a plain drawing step has none');
  assert.equal(officeWbHistoryRedo(officeWbHistoryUndo(undone).history).apply?.before, forth);
});

// ─── keys ──────────────────────────────────────────────────────

test('the keys of the panel: tools by letter, undo, delete, widths, zoom — and nothing that belongs to the office or the app', () => {
  const key = (code: string, more: object = {}) => officeWbKey({ code, ...more });
  assert.deepEqual(key('KeyP'), { type: 'tool', tool: 'pen' });
  assert.deepEqual(key('KeyB'), { type: 'tool', tool: 'pen' });
  assert.deepEqual(key('KeyE'), { type: 'tool', tool: 'eraser' });
  assert.deepEqual(key('KeyL'), { type: 'tool', tool: 'line' });
  assert.deepEqual(key('KeyA'), { type: 'tool', tool: 'arrow' });
  assert.deepEqual(key('KeyR'), { type: 'tool', tool: 'rect' });
  assert.deepEqual(key('KeyO'), { type: 'tool', tool: 'ellipse' });
  assert.deepEqual(key('KeyV'), { type: 'tool', tool: 'select' });
  assert.deepEqual(key('KeyZ', { ctrlKey: true }), { type: 'undo' });
  assert.deepEqual(key('KeyZ', { metaKey: true }), { type: 'undo' });
  assert.deepEqual(key('KeyZ', { ctrlKey: true, shiftKey: true }), { type: 'redo' });
  assert.deepEqual(key('KeyY', { ctrlKey: true }), { type: 'redo' });
  assert.deepEqual(key('KeyA', { ctrlKey: true }), { type: 'select-all' });
  assert.deepEqual(key('Delete'), { type: 'remove' });
  assert.deepEqual(key('Backspace'), { type: 'remove' });
  assert.deepEqual(key('BracketLeft'), { type: 'width', step: -1 });
  assert.deepEqual(key('BracketRight'), { type: 'width', step: 1 });
  assert.deepEqual(key('Equal'), { type: 'zoom', step: 1 });
  assert.deepEqual(key('Equal', { shiftKey: true }), { type: 'zoom', step: 1 }, 'the + on the same key');
  assert.deepEqual(key('Minus'), { type: 'zoom', step: -1 });
  assert.deepEqual(key('Digit0'), { type: 'fit' });
  assert.deepEqual(key('Digit0', { ctrlKey: true }), { type: 'fit' });
  // F closes the board (the office's key), the walking keys and the number keys of the office are left alone,
  // and so are reload, copy and the rest of the app's Ctrl keys
  for (const code of ['KeyF', 'KeyW', 'KeyS', 'KeyD', 'KeyG', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'ArrowUp', 'Space', 'Escape', 'Enter', 'Tab']) assert.equal(key(code), null, code);
  for (const code of ['KeyR', 'KeyC', 'KeyV', 'KeyS', 'KeyP', 'KeyE']) assert.equal(key(code, { ctrlKey: true }), null, `Ctrl+${code}`);
  for (const code of ['KeyP', 'KeyE', 'KeyZ', 'Delete']) assert.equal(key(code, { altKey: true }), null, `Alt+${code}`);
  assert.equal(key('KeyP', { shiftKey: true }), null);

  // the panel does not take keys while somebody types (a layer's name), and the office leaves the panel its keys
  const panel = source('src/features/office/ui/OfficeWhiteboard.tsx');
  assert.ok(panel.includes('if (event.defaultPrevented || isOfficeTextEntry(event.target as HTMLElement | null)) return;'));
  assert.ok(panel.includes('<div className="office-wb" data-office-keys>'));
  assert.ok(source('src/features/office/domain/officeInput.ts').includes('[data-office-keys]'));
  // Delete with nothing chosen does nothing at all (and is not swallowed)
  assert.ok(panel.includes("if (key.type === 'remove' && chosen.size === 0) return;"));

  // the widths: four steps on the bar, [ and ] in between, within what the board allows
  assert.deepEqual([...OFFICE_WB_PEN_WIDTHS], [2, 4, 8, 16]);
  assert.deepEqual([...OFFICE_WB_ERASER_WIDTHS], [12, 28, 56, 100]);
  assert.equal(officeWbStepWidth(4, 1, 'brush'), 5);
  assert.equal(officeWbStepWidth(4, -1, 'brush'), 3);
  assert.equal(officeWbStepWidth(1, -1, 'brush'), 1);
  assert.equal(officeWbStepWidth(6, 1, 'brush'), 8);
  assert.equal(officeWbStepWidth(6, -1, 'brush'), 5);
  assert.equal(officeWbStepWidth(20, 1, 'brush'), 26);
  assert.equal(officeWbStepWidth(48, 1, 'brush'), 50);
  assert.equal(officeWbStepWidth(118, 1, 'eraser'), 120);
  let w = 1;
  for (let i = 0; i < 60; i++) w = officeWbStepWidth(w, 1, 'brush');
  assert.equal(w, 50);
  for (let i = 0; i < 60; i++) w = officeWbStepWidth(w, -1, 'brush');
  assert.equal(w, 1);
});

// ─── the painter ───────────────────────────────────────────────

/** a canvas pen that writes down what it was asked to draw */
class Pen {
  log: Array<{ op: string; style?: unknown; width?: number; mode?: string; path?: number[][]; transform?: number[] }> = [];
  path: number[][] = [];
  transform: number[] = [1, 0, 0, 1, 0, 0];
  strokeStyle: unknown = '';
  fillStyle: unknown = '';
  lineWidth = 1;
  lineCap = '';
  lineJoin = '';
  globalCompositeOperation = 'source-over';
  save() { /* not needed here */ }
  restore() { /* not needed here */ }
  clip() { this.log.push({ op: 'clip', path: this.path, transform: this.transform }); }
  setTransform(...m: number[]) { this.transform = m; }
  beginPath() { this.path = []; }
  rect(x: number, y: number, w: number, h: number) { this.path.push([x, y, w, h]); }
  moveTo(x: number, y: number) { this.path.push([x, y]); }
  lineTo(x: number, y: number) { this.path.push([x, y]); }
  arc(x: number, y: number, r: number) { this.path.push([x, y, r]); }
  stroke() { this.log.push({ op: 'stroke', style: this.strokeStyle, width: this.lineWidth, mode: this.globalCompositeOperation, path: this.path, transform: this.transform }); }
  fill() { this.log.push({ op: 'fill', style: this.fillStyle, width: this.lineWidth, mode: this.globalCompositeOperation, path: this.path }); }
  clearRect() { this.log.push({ op: 'clear' }); }
  drawImage() { this.log.push({ op: 'image' }); }
  drawn() { return this.log.filter((item) => item.op === 'stroke' || item.op === 'fill'); }
}
const asG = (pen: Pen) => pen as unknown as CanvasRenderingContext2D;
const PAGE = { scale: 0.5, dx: 20, dy: 10, pageW: 1920, pageH: 1080 };

test('the painter: the old white pen is dark ink on white paper and white on a dark board; the page clips; lines stay round', () => {
  const picture = { layers: [LAYER], strokes: [stroke('white', [[0, 0], [10, 10]], { color: '#FFFFFF' }), stroke('red', [[5, 5], [6, 6], [7, 9]]), stroke('dot', [[3, 3]], { color: '#000000', width: 10 })] };
  const onWhite = new Pen();
  paintOfficeWbStrokes(asG(onWhite), null, picture, { ...PAGE, bg: '#FFFFFF' });
  assert.deepEqual(onWhite.drawn().map((item) => [item.op, item.style, item.width, item.mode]), [
    ['stroke', OFFICE_INK_DARK, 4, 'source-over'], ['stroke', '#E5484D', 4, 'source-over'], ['fill', '#000000', 10, 'source-over'],
  ]);
  assert.deepEqual(onWhite.drawn()[1].path, [[5, 5], [6, 6], [7, 9]]);
  assert.deepEqual(onWhite.drawn()[2].path, [[3, 3, 5]], 'a single point is a round dot as wide as the pen');
  // drawn in page units, placed and scaled by the view, and nothing outside the page
  assert.deepEqual(onWhite.drawn()[0].transform, [0.5, 0, 0, 0.5, 20, 10]);
  assert.deepEqual(onWhite.log[0], { op: 'clip', path: [[0, 0, 1920, 1080]], transform: [0.5, 0, 0, 0.5, 20, 10] });
  assert.deepEqual([onWhite.lineCap, onWhite.lineJoin], ['round', 'round']);

  const onDark = new Pen();
  paintOfficeWbStrokes(asG(onDark), null, picture, { ...PAGE, bg: '#1A1D27' });
  assert.deepEqual(onDark.drawn().map((item) => item.style), ['#FFFFFF', '#E5484D', OFFICE_INK_LIGHT]);

  // the wall board is seen from far away: lines do not get thinner than the least width
  const wall = new Pen();
  paintOfficeWbStrokes(asG(wall), null, picture, { ...PAGE, bg: '#FFFFFF', minWidth: 7 });
  assert.deepEqual(wall.drawn().map((item) => item.width), [7, 7, 10]);
  // a stroke being dragged is left out (it is drawn on the top canvas)
  const without = new Pen();
  paintOfficeWbStrokes(asG(without), null, picture, { ...PAGE, bg: '#FFFFFF', skip: new Set(['red']) });
  assert.deepEqual(without.drawn().map((item) => item.style), [OFFICE_INK_DARK, '#000000']);
  // nothing to draw, or a file that is not a picture: nothing happens
  const empty = new Pen();
  paintOfficeWbStrokes(asG(empty), null, null, { ...PAGE, bg: '#FFFFFF' });
  paintOfficeWbStrokes(asG(empty), null, { layers: [LAYER], strokes: [] }, { ...PAGE, bg: '#FFFFFF' });
  paintOfficeWbStrokes(asG(empty), null, { strokes: [{ id: 'x', points: 'no' }, { id: 'y', points: [{ x: 'a', y: 1 }] }] }, { ...PAGE, bg: '#FFFFFF' });
  assert.deepEqual(empty.drawn(), []);
});

test('the painter: layers from the bottom up, hidden ones left out, and an old eraser mark only digs into its own layer', () => {
  const layers = [{ id: 'top', visible: true, order: 2 }, { id: 'bottom', visible: true, order: 0 }, { id: 'hidden', visible: false, order: 1 }];
  const strokes = [
    stroke('t', [[0, 0], [9, 9]], { layerId: 'top', color: '#2F6FE4' }),
    stroke('h', [[0, 0], [9, 9]], { layerId: 'hidden' }),
    stroke('b', [[0, 0], [9, 9]], { layerId: 'bottom', color: '#1F9D6B' }),
    stroke('mark', [[4, 0], [4, 9]], { layerId: 'bottom', tool: 'eraser', width: 30 }),
  ];
  const main = new Pen(), side = new Pen();
  paintOfficeWbStrokes(asG(main), { canvas: { width: 100, height: 50 } as unknown as HTMLCanvasElement, g: asG(side) }, { layers, strokes }, { ...PAGE, bg: '#FFFFFF' });
  // the bottom layer has a mark: it is drawn on the side canvas (cleared first), dug out there, and laid on as one picture
  assert.deepEqual(side.log.filter((item) => item.op !== 'clip').map((item) => [item.op, item.style, item.mode]), [
    ['clear', undefined, undefined], ['stroke', '#1F9D6B', 'source-over'], ['stroke', '#000000', 'destination-out'],
  ]);
  // then the top layer straight onto the paper; the hidden layer not at all
  assert.deepEqual(main.log.filter((item) => item.op !== 'clip').map((item) => [item.op, item.style]), [['image', undefined], ['stroke', '#2F6FE4']]);

  // a picture without layers is one sheet
  const flat = new Pen();
  paintOfficeWbStrokes(asG(flat), null, { strokes: strokes.slice(0, 3) }, { ...PAGE, bg: '#FFFFFF' });
  assert.equal(flat.drawn().length, 3);
});

test('the panel, the wall board and the photo are drawn by the same painter, on white unless a colour was chosen', () => {
  const wall = source('src/features/office/render/officeBoardPaint.ts');
  assert.ok(wall.includes("import { paintOfficeWbStrokes } from './officeWhiteboardPaint.ts';"));
  assert.ok(wall.includes('paintOfficeWbStrokes(g, lg ? { canvas: layer, g: lg } : null, picture, {'));
  const canvas = source('src/features/office/ui/OfficeWhiteboardCanvas.tsx');
  assert.ok(canvas.includes('paintOfficeWbStrokes(g, scratch, { layers, strokes },'));
  // the canvas draws when something changed, not every frame: one frame is asked for at a time, and only from 'invalidate'
  assert.equal((canvas.match(/requestAnimationFrame\(/g) ?? []).length, 1);
  assert.ok(canvas.includes('if (!rafRef.current) rafRef.current = requestAnimationFrame(draw);'));
  // the photo and the saved file keep the page size the whiteboard always had
  const panel = source('src/features/office/ui/OfficeWhiteboard.tsx');
  assert.ok(panel.includes('canvasWidth: OFFICE_WB_PAGE.w, canvasHeight: OFFICE_WB_PAGE.h'));
  assert.ok(panel.includes('renderOfficeWhiteboardPng(dataOf(engineRef.current), bg)'));
});

test('clearing the board asks first and can be undone; changes go through the newest list so nobody\'s fresh stroke is dropped', () => {
  const panel = source('src/features/office/ui/OfficeWhiteboard.tsx');
  // every change is 'take these off, put these on' applied to the list as it is at that moment
  assert.ok(panel.includes('engineRef.current.mutateStrokes((list) => officeWbApply(list, done, inPlace));'));
  assert.ok(panel.includes('engineRef.current.mutateStrokes((list) => officeWbApply(list, apply, inPlace));'));
  for (const old of ['engine.undo', 'engine.redo', 'engine.clearAll', '.setStrokes(']) assert.ok(!panel.includes(old), old);
  // clear all: through the same step (so Ctrl+Z brings it back), behind a question on the bar
  assert.ok(panel.includes('commit({ removed: all, added: [] }, undefined, all);'));
  const bar = source('src/features/office/ui/OfficeWhiteboardBar.tsx');
  assert.ok(bar.includes('role="alertdialog" aria-label="모두 지우기"'));
  assert.ok(bar.includes("onClick={() => { props.onMenu(null); props.onClear(); }}"));
  // buttons that cannot be used are marked, not disabled (a disabled button drops the focus and the keys with it)
  for (const attribute of [' disabled=', ' disabled>', ' disabled />']) assert.ok(!bar.includes(attribute), attribute);
  assert.ok(bar.includes('aria-disabled={off || undefined}'));
});
