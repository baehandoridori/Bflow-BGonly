import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  OFFICE_WB_SHAPES, officeDefaultPen, officeWbApply, officeWbErase, officeWbFinishFreehand, officeWbLift, officeWbMoved, officeWbSeats, officeWbSelectable,
  officeWbShapePoints, officeWbStroke,
} from '../src/features/office/domain/officeWhiteboard.ts';
import { paintOfficeWbStrokes } from '../src/features/office/render/officeWhiteboardPaint.ts';
import { officeWhiteboardDataProblem } from '../src/shared/officeBoards.ts';
import { thinWhiteboardPoints } from '../src/shared/whiteboardLive.ts';
import type { WhiteboardLayer, WhiteboardStroke } from '../src/types/whiteboard.ts';
import { drawStroke, drawStrokePreview, paintWhiteboard, readRemoteStrokes, strokeToLb } from './fixtures/office/whiteboardReleased.ts';

// The versions already on the team's PCs draw the same boards. Here their drawing code itself (tests/fixtures/office/whiteboardReleased.ts,
// copied from the released source) is run on what this version puts on a board, and what they save is read back by this version.

const here = new URL('..', import.meta.url);
const source = (path: string) => readFileSync(new URL(path, here), 'utf8').replace(/\r\n/g, '\n');
const body = (text: string, start: string, end = '\n}\n') => { const i = text.indexOf(start); assert.ok(i >= 0, start); return text.slice(i, text.indexOf(end, i) + end.length); };

const LAYER: WhiteboardLayer = { id: 'layer-1', name: '레이어 1', visible: true, order: 0 };
const PEN = { color: '#E5484D', width: 4, layerId: 'layer-1', userId: 'u1', userName: '한솔' };
const NINE = ['color', 'id', 'layerId', 'points', 'timestamp', 'tool', 'userId', 'userName', 'width'];
function ids(prefix = 'n') {
  let n = 0;
  return () => `${prefix}${++n}`;
}

/** a 2D context that writes down what was drawn (enough of it for the released code) */
class Recorder {
  log: Array<{ op: string; style?: unknown; width?: number; mode?: string; path?: number[][]; text?: string }> = [];
  path: number[][] = [];
  strokeStyle: unknown = '';
  fillStyle: unknown = '';
  lineWidth = 1;
  lineCap = '';
  lineJoin = '';
  globalCompositeOperation = 'source-over';
  font = '';
  textAlign = '';
  textBaseline = '';
  depth = 0;
  save() { this.depth += 1; }
  restore() { this.depth -= 1; }
  setTransform() { /* placement is not looked at here */ }
  translate() { /* same */ }
  scale() { /* same */ }
  clip() { /* same */ }
  rect() { /* same */ }
  beginPath() { this.path = []; }
  moveTo(x: number, y: number) { this.path.push([x, y]); }
  lineTo(x: number, y: number) { this.path.push([x, y]); }
  arc(x: number, y: number, r: number) { this.path.push([x, y, r]); }
  stroke() { this.log.push({ op: 'stroke', style: this.strokeStyle, width: this.lineWidth, mode: this.globalCompositeOperation, path: this.path }); }
  fill() { this.log.push({ op: 'fill', style: this.fillStyle, width: this.lineWidth, mode: this.globalCompositeOperation, path: this.path }); }
  fillRect() { this.log.push({ op: 'rect', style: this.fillStyle }); }
  clearRect() { this.log.push({ op: 'clear' }); }
  drawImage() { this.log.push({ op: 'image' }); }
  fillText(text: string) { this.log.push({ op: 'text', text }); }
  measureText(text: string) { return { width: text.length * 8 }; }
  drawn() { return this.log.filter((item) => item.op === 'stroke' || item.op === 'fill'); }
}
const asG = (pen: Recorder) => pen as unknown as CanvasRenderingContext2D;

/** everything the office can put on a board: a pen line, a dot, the four shapes, strokes moved, cut by the eraser, and lifted off an old eraser mark */
function officeMade(): WhiteboardStroke[] {
  const next = ids('m');
  const made: WhiteboardStroke[] = [
    officeWbStroke('pen', officeWbFinishFreehand([{ x: 1, y: 1 }, { x: 30.26, y: 44.04 }, { x: 80, y: 20 }, { x: 140.5, y: 61.75 }], 1), 'brush', { ...PEN, color: officeDefaultPen('#FFFFFF') }, 5),
    officeWbStroke('dot', [{ x: 5, y: 5 }], 'brush', PEN, 6),
    ...OFFICE_WB_SHAPES.map((shape, i) => officeWbStroke(shape, officeWbShapePoints(shape, { x: 10, y: 10 }, { x: 300, y: 200 }, 4), 'brush', PEN, 7 + i)),
  ];
  made.push(...officeWbMoved(made.slice(0, 3), 12.34, -7, next));
  made.push(...officeWbErase(made, 'layer-1', [{ x: 150, y: 0 }, { x: 150, y: 400 }], 20, next).added);
  const mark: WhiteboardStroke = { id: 'old-mark', points: [{ x: 0, y: 100 }, { x: 400, y: 100 }], color: '#FFFFFF', width: 30, layerId: 'layer-1', tool: 'eraser', userId: 'old', userName: '옛 버전', timestamp: 99 };
  made.push(...officeWbLift([...made, mark], made.slice(2, 6), next));
  return made;
}

test('the fixture is the released code: the same lines are still in the widget this branch ships', () => {
  const fixture = source('tests/fixtures/office/whiteboardReleased.ts');
  // the widget's drawing code is not touched by the office work — the copy and the source agree word for word
  const engine = source('src/components/widgets/whiteboard/useWhiteboardEngine.ts');
  assert.equal(body(fixture, 'function drawStroke('), body(engine, 'function drawStroke('));
  const widget = source('src/components/widgets/whiteboard/WhiteboardWidget.tsx');
  assert.equal(body(fixture, 'function drawStrokePreview('), body(widget, 'function drawStrokePreview('));
  // the bridge of this branch differs from the released one in one thing: it thins the points before it sends them (shared/whiteboardLive.ts).
  // The copy stays what the released versions run — below, what this branch sends is put through the released reader and painter.
  const bridge = source('src/components/widgets/whiteboard/LiveWhiteboardSync.tsx');
  const sender = body(bridge, 'function strokeToLb(');
  assert.ok(sender.includes('for (const p of thinWhiteboardPoints(s.points)) points.push(p.x, p.y);'));
  assert.equal(body(fixture, 'function strokeToLb('), sender.replace('thinWhiteboardPoints(s.points)', 's.points'));
  const loop = body(bridge, "    storage.get('strokes').forEach((s) => {", '\n    });\n');
  assert.ok(loop.includes("s.get('points')") && fixture.includes(loop), 'the lines that read strokes back from the service');
  // the office wall board of v1.154.0 was replaced on this branch (it now uses the shared painter) — the copy is what that version runs
  assert.ok(fixture.includes("lg.globalCompositeOperation = eraser ? 'destination-out' : 'source-over';"));
});

test('the fixture has not been edited since it was copied: its bytes are the ones that were compared with the released source', () => {
  // The test above holds the copy to this branch's files. For what no longer exists on this branch (the office wall board of v1.154.0)
  // and for anything a later change might touch in both places at once, the whole file is pinned instead. When this hash was taken
  // (2026-12-11) every piece of the copy — drawStroke, drawStrokePreview, strokeToLb, the lines that read strokes back, paintWhiteboard
  // and its three helpers and its picture type — was compared with `git show c16537d7:<path>` (origin/main, v1.154.0) and found equal,
  // apart from the word `export`. Line ends are counted as LF. A new released version to test against gets a new fixture file beside this one.
  const fixture = source('tests/fixtures/office/whiteboardReleased.ts');
  assert.equal(fixture.includes('\r'), false);
  assert.equal(createHash('sha256').update(fixture, 'utf8').digest('hex'), '20966f8cebef2bbc5dcf76d1fd78ff4aa109773b8ad2ed85d5eb4f9e967f9d35');
});

test('the released drawing code draws every stroke the office makes — as a plain line, without an error', () => {
  const made = officeMade();
  assert.ok(made.length > 14);
  for (const draw of [drawStroke, drawStrokePreview]) {
    for (const item of made) {
      const g = new Recorder();
      assert.doesNotThrow(() => draw(asG(g), item), item.id);
      assert.equal(g.depth, 0, 'save and restore are paired');
      const marks = g.drawn();
      assert.equal(marks.length, 1, `${item.id}: one line or one dot`);
      const [mark] = marks;
      assert.equal(mark.mode, 'source-over', 'never an eraser mark');
      assert.equal(mark.style, item.color);
      assert.equal(mark.width, item.width);
      if (item.points.length === 1) {
        assert.equal(mark.op, 'fill');
        assert.deepEqual(mark.path, [[item.points[0].x, item.points[0].y], [item.points[0].x, item.points[0].y, item.width / 2]]);
      } else {
        assert.equal(mark.op, 'stroke');
        assert.deepEqual(mark.path, item.points.map((p) => [p.x, p.y]), 'the very points that were saved');
      }
    }
  }
  // the shapes are the shapes: a box is its five corners, a circle comes back to where it began, a line is two points
  const g = new Recorder();
  for (const item of made.slice(2, 6)) drawStroke(asG(g), item);
  const [line, arrow, rect, ellipse] = g.drawn().map((item) => item.path as number[][]);
  assert.deepEqual(line, [[10, 10], [300, 200]]);
  assert.equal(arrow.length, 5);
  assert.deepEqual(rect, [[10, 10], [300, 10], [300, 200], [10, 200], [10, 10]]);
  assert.deepEqual(ellipse[0], ellipse[ellipse.length - 1]);
  // the default pen is the old white pen: on the widget's dark board it is the white line it always was
  assert.equal(made[0].color, '#FFFFFF');
});

test('the released office wall board (v1.154.0) paints a board this version saved', () => {
  const made = officeMade();
  const layers = [LAYER, { id: 'layer-2', name: '레이어 2', visible: true, order: 1 }, { id: 'hidden', name: '숨김', visible: false, order: 2 }];
  const strokes = [...made, { ...made[3], id: 'on-2', layerId: 'layer-2' }, { ...made[4], id: 'on-hidden', layerId: 'hidden' }];
  // what the panel writes to the board's file — read back the way main hands it over (plain JSON)
  const saved = JSON.parse(JSON.stringify({ version: 1, layers, strokes, canvasWidth: 1920, canvasHeight: 1080, lastModified: 1 }));
  const g = new Recorder(), sheet = new Recorder();
  const scope = globalThis as { document?: unknown };
  const before = scope.document;
  scope.document = { createElement: () => ({ width: 0, height: 0, getContext: () => sheet }) };
  try {
    assert.doesNotThrow(() => paintWhiteboard(asG(g), 960, 540, '화이트보드 2', saved, '#1A1D27'));
  } finally {
    scope.document = before;
  }
  // every stroke on a shown layer, in the order saved, layer by layer; nothing from the hidden one
  const shown = [...strokes.filter((item) => item.layerId === 'layer-1'), ...strokes.filter((item) => item.layerId === 'layer-2')];
  assert.equal(sheet.drawn().length, shown.length);
  sheet.drawn().forEach((mark, i) => {
    assert.equal(mark.mode, 'source-over');
    assert.equal(mark.style, shown[i].color);
    // seen from afar the old wall board keeps a least width of a dot and a half of the board
    assert.equal(mark.width, Math.max(shown[i].width, 3));
    assert.deepEqual((mark.path as number[][])[0].slice(0, 2), [shown[i].points[0].x, shown[i].points[0].y]);
  });
  assert.equal(g.log.filter((item) => item.op === 'image').length, 2, 'one sheet per shown layer');
  assert.deepEqual(g.log.filter((item) => item.op === 'text').map((item) => item.text), ['화이트보드 2']);
});

test('through the drawing-together service and back, as the released bridge sends and reads: the same nine fields, the same numbers', () => {
  const made = officeMade();
  const sent = made.map((item) => strokeToLb(item));
  for (const item of sent) {
    assert.deepEqual(Object.keys(item).sort(), NINE);
    assert.ok(Array.isArray(item.points) && item.points.every((n) => typeof n === 'number' && Number.isFinite(n)), 'points travel as flat numbers');
    assert.equal(item.tool, 'brush');
  }
  // the service keeps plain data (here: a trip through JSON), each stroke under its id
  const kept = new Map<string, Record<string, unknown>>(sent.map((item) => [item.id, JSON.parse(JSON.stringify(item)) as Record<string, unknown>]));
  const storage = { get: () => ({ forEach: (each: (s: { get: (key: string) => unknown }) => void) => kept.forEach((value) => each({ get: (key: string) => value[key] })) }) };
  const back = readRemoteStrokes(storage);
  assert.deepEqual(back, made, 'an older version holds exactly what was drawn here');
  // and what it holds, it draws
  for (const item of back) assert.doesNotThrow(() => drawStroke(asG(new Recorder()), item));

  // this branch thins the points on the way out (the one line the first test pins). What an older version then reads is still a stroke of
  // the same nine fields that it draws as the same line: the ends stay, a dot stays a dot, and no point it dropped was more than a tenth away
  // (with them a line as the team widget draws it on the same board: every mouse point, raw numbers — that one does get thinner)
  const raw: WhiteboardStroke = { ...made[0], id: 'raw', points: Array.from({ length: 240 }, (_, i) => ({ x: 100 + i * 1.3333333, y: 300 + Math.sin(i / 17) * 41.777 + (i % 3) * 0.031 })) };
  made.push(raw);
  const thinned = made.map((item) => strokeToLb({ ...item, points: thinWhiteboardPoints(item.points) }));
  assert.ok(thinned[thinned.length - 1].points.length / 2 < raw.points.length / 2, 'the raw line is sent with fewer points');
  const keptThin = new Map<string, Record<string, unknown>>(thinned.map((item) => [item.id, JSON.parse(JSON.stringify(item)) as Record<string, unknown>]));
  const backThin = readRemoteStrokes({ get: () => ({ forEach: (each: (s: { get: (key: string) => unknown }) => void) => keptThin.forEach((value) => each({ get: (key: string) => value[key] })) }) });
  assert.equal(backThin.length, made.length);
  const off = (p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) => {
    const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
    const t = len > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  };
  backThin.forEach((item, i) => {
    const was = made[i];
    assert.deepEqual(Object.keys(item).sort(), NINE);
    assert.deepEqual({ ...item, points: [] }, { ...was, points: [] }, 'everything but the points is untouched');
    assert.equal(item.points.length >= Math.min(was.points.length, 2), true, `${was.id}: a line stays a line, a dot stays a dot`);
    const first = item.points[0], last = item.points[item.points.length - 1], end = was.points[was.points.length - 1];
    assert.ok(Math.hypot(first.x - was.points[0].x, first.y - was.points[0].y) < 0.08 && Math.hypot(last.x - end.x, last.y - end.y) < 0.08, `${was.id}: the ends`);
    for (const p of was.points) {
      let near = Infinity;
      for (let k = 0; k < item.points.length; k++) near = Math.min(near, off(p, item.points[Math.max(0, k - 1)], item.points[k]));
      assert.ok(near <= 0.18, `${was.id}: a point ${near.toFixed(3)} off the line that was sent`);
    }
    const g = new Recorder();
    assert.doesNotThrow(() => drawStroke(asG(g), item));
    assert.equal(g.drawn().length, 1);
  });

  // nothing but strokes of those nine fields is ever handed to the board: the steps (and the seats they remember) stay in the panel
  let board: WhiteboardStroke[] = [];
  for (const item of made.slice(0, 6)) board = officeWbApply(board, { removed: [], added: [item] }, true);
  const erase = officeWbErase(board, 'layer-1', [{ x: 150, y: 0 }, { x: 150, y: 400 }], 20, ids('e'));
  const seats = officeWbSeats(board, erase.removed);
  assert.ok(seats.size > 0);
  board = officeWbApply(board, erase, true);
  board = officeWbApply(board, { removed: erase.added, added: erase.removed, before: seats }, true);
  for (const item of board) assert.deepEqual(Object.keys(item).sort(), NINE);
  assert.ok(!JSON.stringify(board).includes('before'));
});

test('what an older version saves again is read, drawn and edited by this version', () => {
  const made = officeMade();
  // a teammate on an older version adds to the board: the old white pen with raw numbers, an eraser mark, a stroke on a layer they made
  const older: WhiteboardStroke[] = [
    { id: 'old-pen', points: [{ x: 100.123456, y: 300.5 }, { x: 220.987654, y: 310.25 }, { x: 400, y: 305.3333333 }], color: '#FFFFFF', width: 3, layerId: 'layer-1', tool: 'brush', userId: 'old', userName: '옛 버전', timestamp: 100 },
    { id: 'old-mark', points: [{ x: 250, y: 250 }, { x: 250, y: 350 }], color: '#FFFFFF', width: 20, layerId: 'layer-1', tool: 'eraser', userId: 'old', userName: '옛 버전', timestamp: 101 },
    { id: 'old-dot', points: [{ x: 50.5, y: 60.25 }], color: '#00B894', width: 12, layerId: 'layer-old', tool: 'brush', userId: 'old', userName: '옛 버전', timestamp: 102 },
  ];
  const layers = [LAYER, { id: 'layer-old', name: '레이어 2', visible: true, order: 1 }];
  // the file the widget and the v1.154.0 office write (services/whiteboardService.ts)
  const file = JSON.parse(JSON.stringify({ version: 1, layers, strokes: [...made, ...older], canvasWidth: 1920, canvasHeight: 1080, lastModified: 1765400000000 }));
  assert.equal(officeWhiteboardDataProblem(file), null, 'the board file check accepts it');
  const strokes = file.strokes as WhiteboardStroke[];

  // drawn: every brush stroke as it is (the white pen in the paper's ink), the old mark digging only into its own layer
  const main = new Recorder(), side = new Recorder();
  assert.doesNotThrow(() => paintOfficeWbStrokes(asG(main), { canvas: { width: 100, height: 50 } as unknown as HTMLCanvasElement, g: asG(side) }, file, { scale: 1, dx: 0, dy: 0, pageW: 1920, pageH: 1080, bg: '#FFFFFF' }));
  const onLayer1 = strokes.filter((item) => item.layerId === 'layer-1');
  assert.deepEqual(side.drawn().map((item) => item.mode), onLayer1.map((item) => (item.tool === 'eraser' ? 'destination-out' : 'source-over')));
  assert.deepEqual(main.drawn().map((item) => item.style), ['#00B894']);

  // edited: the mark cannot be chosen; the old pen line can be cut — its pieces are plain strokes of that teammate, short numbers, no gap filled in
  assert.ok(!officeWbSelectable(strokes, layers).some((item) => item.tool === 'eraser'));
  const cut = officeWbErase(strokes, 'layer-1', [{ x: 150, y: 280 }, { x: 150, y: 330 }], 10, ids('c'));
  assert.deepEqual(cut.removed.map((item) => item.id), ['old-pen']);
  assert.ok(cut.added.length >= 3, 'cut by my eraser and by the old mark that came after it');
  for (const piece of cut.added) {
    assert.deepEqual(Object.keys(piece).sort(), NINE);
    assert.deepEqual([piece.tool, piece.userId, piece.color, piece.width, piece.timestamp], ['brush', 'old', '#FFFFFF', 3, 100]);
    for (const p of piece.points) assert.equal(p.x, Math.round(p.x * 10) / 10);
    assert.ok(piece.points.every((p) => Math.abs(p.x - 250) >= 11.4 && Math.abs(p.x - 150) >= 6.4), 'nothing inside either eraser');
  }
  // and that result goes back through the released code like anything else
  const after = officeWbApply(strokes, cut, true);
  assert.equal(officeWhiteboardDataProblem({ ...file, strokes: after }), null);
  for (const item of after) assert.doesNotThrow(() => drawStroke(asG(new Recorder()), item));
  // the old mark stays where it was, and the pieces sit after it (a mark digs into what comes before it)
  assert.ok(after.findIndex((item) => item.id === 'old-mark') < after.findIndex((item) => item.id === 'c1'));
});
