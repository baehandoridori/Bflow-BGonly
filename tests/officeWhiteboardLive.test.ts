import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  WHITEBOARD_BACKGROUND_KEEP_ALIVE_MIN_MS, WHITEBOARD_BACKGROUND_KEEP_ALIVE_MS, WHITEBOARD_CLOSE_ROOM_FULL, WHITEBOARD_CURSOR_GREET_MS, WHITEBOARD_POINT_TOLERANCE,
  canSaveWhiteboardCopy, createWhiteboardCursorSender, planWhiteboardLayerPush, planWhiteboardStrokePush, startWhiteboardCopyGate, stepWhiteboardCopyGate,
  thinWhiteboardPoints, whiteboardBackgroundKeepAliveMs, whiteboardCopyPicture, whiteboardCursorUpdate, whiteboardLiveRoomId, whiteboardRefusalText,
  WHITEBOARD_FIRST_LAYER, whiteboardRoomSeed,
} from '../src/shared/whiteboardLive.ts';
import type { WhiteboardCopyEvent, WhiteboardCopyGate, WhiteboardCursor, WhiteboardLayerShape } from '../src/shared/whiteboardLive.ts';
import { officeWhiteboardRoomId } from '../src/shared/officeBoards.ts';

// Drawing together (Liveblocks): which room a run joins, when a hidden window lets go, what the cursor sends, how a new stroke is
// thinned before it goes to the room, what the board pushes to the room and what it never deletes, and when closing may write the copy.

const here = new URL('..', import.meta.url);
const source = (path: string) => readFileSync(new URL(path, here), 'utf8');
const RELEASED = { dev: false, preview: false };
const RUNS_APART = [{ dev: true, preview: false }, { dev: false, preview: true }, { dev: true, preview: true }];

test('the released app joins the rooms it always joined; a development or preview run joins a room of its own', () => {
  // these are the names on origin/main — the team's installed apps are in these rooms, so a released build must not move
  assert.equal(whiteboardLiveRoomId('bflow-whiteboard-shared', RELEASED), 'bflow-whiteboard-shared');
  assert.equal(officeWhiteboardRoomId(1), 'bflow-whiteboard-shared');
  assert.equal(whiteboardLiveRoomId(officeWhiteboardRoomId(1), RELEASED), 'bflow-whiteboard-shared');
  assert.equal(whiteboardLiveRoomId(officeWhiteboardRoomId(2), RELEASED), 'bflow-whiteboard-shared-2');
  assert.equal(whiteboardLiveRoomId(officeWhiteboardRoomId(99), RELEASED), 'bflow-whiteboard-shared-99');
  for (const run of RUNS_APART) {
    assert.equal(whiteboardLiveRoomId('bflow-whiteboard-shared', run), 'bflow-whiteboard-shared-dev');
    assert.equal(whiteboardLiveRoomId(officeWhiteboardRoomId(1), run), 'bflow-whiteboard-shared-dev');
    assert.equal(whiteboardLiveRoomId(officeWhiteboardRoomId(7), run), 'bflow-whiteboard-shared-7-dev');
  }
  // no released room can be mistaken for a development room, and the other way round
  const released = new Set(Array.from({ length: 99 }, (_, i) => officeWhiteboardRoomId(i + 1)));
  for (let n = 1; n <= 99; n++) assert.equal(released.has(whiteboardLiveRoomId(officeWhiteboardRoomId(n), RUNS_APART[0])), false, String(n));
  // the office rule itself names only the released rooms — the development ending is added where the room is opened
  assert.doesNotMatch(source('src/shared/officeBoards.ts'), /-dev|whiteboardLive/);

  // the two places that open a room ask this rule, with the run read in one place
  const modal = source('src/components/widgets/whiteboard/WhiteboardModal.tsx');
  assert.ok(modal.includes("const ROOM_ID = 'bflow-whiteboard-shared';"), 'the widget keeps its room name');
  assert.match(modal, /id=\{liveWhiteboardRoomId\(ROOM_ID\)\}/);
  assert.equal(modal.match(/id=\{/g)?.length, 1, 'one room in the widget');
  assert.match(source('src/features/office/ui/OfficeWhiteboard.tsx'), /id=\{liveWhiteboardRoomId\(officeWhiteboardRoomId\(number\)\)\}/);
  const run = source('src/components/widgets/whiteboard/liveRun.ts');
  // 'dev' is the build's own flag (false in a released build, where the bundler removes the branch); 'preview' needs the fake data installed
  assert.match(run, /return \{ dev: import\.meta\.env\.DEV === true, preview: isExplicitPlaygroundPreviewMode\(\) \};/);
  assert.match(run, /return whiteboardLiveRoomId\(base, whiteboardLiveRun\(\)\);/);
  // the switch that lets a preview run open the office board live is a development-only switch
  assert.match(run, /return import\.meta\.env\.DEV === true && readTestValue\(OFFICE_LIVE_IN_PREVIEW_TEST_KEY\) === '1';/);
});

test('a hidden window lets go after five minutes; only a development or preview run may shorten that, and never below what the SDK takes', () => {
  assert.equal(WHITEBOARD_BACKGROUND_KEEP_ALIVE_MS, 300_000);
  assert.equal(WHITEBOARD_BACKGROUND_KEEP_ALIVE_MIN_MS, 15_000);
  assert.equal(whiteboardBackgroundKeepAliveMs(RELEASED), 300_000);
  assert.equal(whiteboardBackgroundKeepAliveMs(RELEASED, '15000'), 300_000, 'a released build ignores the test value');
  assert.equal(whiteboardBackgroundKeepAliveMs(RELEASED, 20_000), 300_000);
  for (const run of RUNS_APART) {
    assert.equal(whiteboardBackgroundKeepAliveMs(run), 300_000);
    assert.equal(whiteboardBackgroundKeepAliveMs(run, '15000'), 15_000);
    assert.equal(whiteboardBackgroundKeepAliveMs(run, 20_000.9), 20_000);
    for (const bad of ['14999', 0, -1, 'abc', '', ' ', null, undefined, NaN, Infinity, {}, true]) assert.equal(whiteboardBackgroundKeepAliveMs(run, bad), 300_000, String(bad));
  }
  // both providers take the value from the one place
  for (const path of ['src/components/widgets/whiteboard/WhiteboardModal.tsx', 'src/features/office/ui/OfficeWhiteboard.tsx']) {
    assert.match(source(path), /<LiveblocksProvider publicApiKey=\{LIVEBLOCKS_PUBLIC_KEY\} backgroundKeepAliveTimeout=\{liveWhiteboardKeepAliveMs\(\)\}>/, path);
  }
  assert.match(source('src/components/widgets/whiteboard/liveRun.ts'), /whiteboardBackgroundKeepAliveMs\(run, run\.dev \|\| run\.preview \? readTestValue\(WHITEBOARD_KEEP_ALIVE_TEST_KEY\) : undefined\)/);
});

test('the cursor: nothing is sent to an empty room, whole pixels only, and not for a move under two pixels', () => {
  // alone: nothing — and nothing to clear either
  assert.equal(whiteboardCursorUpdate(null, 0, { x: 10.4, y: 20.6 }), undefined);
  assert.equal(whiteboardCursorUpdate(null, 0, null), undefined);
  // someone is there: whole pixels
  assert.deepEqual(whiteboardCursorUpdate(null, 1, { x: 10.4, y: 20.6 }), { x: 10, y: 21 });
  // a move under two pixels is skipped; two pixels is sent
  const sent = { x: 10, y: 21 };
  assert.equal(whiteboardCursorUpdate(sent, 3, { x: 11.2, y: 21.3 }), undefined);
  assert.equal(whiteboardCursorUpdate(sent, 3, { x: 11, y: 22 }), undefined, 'a diagonal of 1.41');
  assert.deepEqual(whiteboardCursorUpdate(sent, 3, { x: 12, y: 21 }), { x: 12, y: 21 });
  assert.equal(whiteboardCursorUpdate(sent, 3, { x: 8.6, y: 22.4 }), undefined, 'rounded first: (9, 22) is 1.41 away');
  assert.deepEqual(whiteboardCursorUpdate(sent, 3, { x: 8.4, y: 21 }), { x: 8, y: 21 });
  // leaving the canvas clears it once
  assert.equal(whiteboardCursorUpdate(sent, 3, null), null);
  assert.equal(whiteboardCursorUpdate(null, 3, null), undefined);
  // the others left while my cursor was known to the room: it is cleared once, so that whoever comes next does not see a stopped cursor
  assert.equal(whiteboardCursorUpdate(sent, 0, { x: 300, y: 300 }), null);
  assert.equal(whiteboardCursorUpdate(null, 0, { x: 301, y: 300 }), undefined);
  // and when someone comes in, the next move is sent
  assert.deepEqual(whiteboardCursorUpdate(null, 1, { x: 301, y: 300 }), { x: 301, y: 300 });
  for (const bad of [{ x: NaN, y: 1 }, { x: 1, y: Infinity }]) assert.equal(whiteboardCursorUpdate(null, 2, bad), undefined);

  const overlay = source('src/components/widgets/whiteboard/CursorsOverlay.tsx');
  // the hook asks the rule through the sender below, every time with the number of others in the room at that moment
  assert.doesNotMatch(overlay, /whiteboardCursorUpdate\(/);
  assert.equal(overlay.match(/sender\.tell\(room\.getOthers\(\)\.length\)/g)?.length, 3, 'a move, leaving the board, and a change of who is in the room');
  assert.match(source('src/shared/whiteboardLive.ts'), /const cursor = whiteboardCursorUpdate\(sent, others, latest\);/);
  assert.doesNotMatch(overlay, /60fps/, 'the old comment said the 16 ms gate limits what is sent; the SDK batches sends by 0.1 s');
});

test('the cursor: someone who comes in sees a cursor that is resting on the board, without waiting for it to move', () => {
  // found by the independent check of 2-5: alone, nothing was sent (right) — but then the place the mouse rests at was forgotten, so a
  // newcomer saw no cursor until the mouse moved again. The released version shows a resting cursor to whoever comes in.
  const told: Array<WhiteboardCursor | null> = [];
  const sender = createWhiteboardCursorSender((cursor) => told.push(cursor));
  // alone: the mouse moves over the board and comes to rest — nothing goes out
  for (const x of [100.2, 140.7, 180.4]) { sender.at({ x, y: 50.5 }); sender.tell(0); }
  assert.deepEqual(told, []);
  // someone comes in while the mouse rests: the place it rests at goes out once, with no move
  sender.tell(1);
  assert.deepEqual(told, [{ x: 180, y: 51 }]);
  sender.tell(1); sender.tell(2); sender.tell(1);
  assert.equal(told.length, 1, 'asking again says nothing new');
  // moving on is as before: whole pixels, two pixels or more
  sender.at({ x: 181, y: 51 }); sender.tell(1);
  assert.equal(told.length, 1);
  sender.at({ x: 190.4, y: 51 }); sender.tell(1);
  assert.deepEqual(told[1], { x: 190, y: 51 });
  // a move the 16 ms gate did not pass on is still remembered: it is what the next question sends
  sender.at({ x: 300, y: 300 });
  sender.tell(1);
  assert.deepEqual(told[2], { x: 300, y: 300 });
  // the last of the others leaves: the cursor the room knew is taken back once, then nothing while alone
  sender.tell(0);
  assert.deepEqual(told.slice(3), [null]);
  sender.at({ x: 400, y: 300 }); sender.tell(0); sender.tell(0);
  assert.equal(told.length, 4);
  // someone comes in again: where the mouse is now, not where it was when the room last heard
  sender.tell(1);
  assert.deepEqual(told.slice(4), [{ x: 400, y: 300 }]);
  // the mouse leaves the board: cleared once — and a newcomer after that is told nothing
  sender.at(null); sender.tell(1);
  assert.deepEqual(told.slice(5), [null]);
  sender.tell(0); sender.tell(3);
  assert.equal(told.length, 6);
  // a second sender starts clean (a new room does not inherit what the old room heard)
  const other: Array<WhiteboardCursor | null> = [];
  const fresh = createWhiteboardCursorSender((cursor) => other.push(cursor));
  fresh.tell(4); fresh.at(null); fresh.tell(4);
  assert.deepEqual(other, []);

  // the hook: the place is written down before the 16 ms gate, and a change of who is in the room asks again — a little later, so that
  // the SDK's own first message to the newcomer (my presence as it was the moment they came in) has gone out before the cursor follows
  const overlay = source('src/components/widgets/whiteboard/CursorsOverlay.tsx').replace(/\r\n/g, '\n');
  const move = overlay.slice(overlay.indexOf('const updateCursor = useCallback('), overlay.indexOf('const clearCursor = useCallback('));
  assert.ok(move.indexOf('sender.at({ x: canvasX, y: canvasY });') > 0 && move.indexOf('sender.at({ x: canvasX, y: canvasY });') < move.indexOf('< 16) return;'), 'written down before the gate');
  assert.match(overlay, /room\.subscribe\('others', \(_others, event\) => \{\n\s+if \(event\.type === 'update'\) return;/, 'another cursor moving is not a change of who is here');
  assert.match(overlay, /setTimeout\(\(\) => \{\n\s+timer = null;\n\s+sender\.tell\(room\.getOthers\(\)\.length\);\n\s+\}, WHITEBOARD_CURSOR_GREET_MS\)/);
  assert.match(overlay, /return \(\) => \{\n\s+unsubscribe\(\);\n\s+if \(timer !== null\) clearTimeout\(timer\);\n\s+\};/, 'nothing is left waiting when the board closes');
  assert.match(overlay, /useMemo\(\(\) => createWhiteboardCursorSender\(/, 'one sender for a room');
  // longer than the SDK's batching (0.1 s by default — neither provider changes it)
  assert.ok(WHITEBOARD_CURSOR_GREET_MS > 100 && WHITEBOARD_CURSOR_GREET_MS <= 300, String(WHITEBOARD_CURSOR_GREET_MS));
  for (const path of ['src/components/widgets/whiteboard/WhiteboardModal.tsx', 'src/features/office/ui/OfficeWhiteboard.tsx']) {
    assert.doesNotMatch(source(path), /<LiveblocksProvider[^>]*\bthrottle=/, path);
  }
});

const flat = (points: readonly { x: number; y: number }[]) => points.map((p) => `${p.x},${p.y}`).join(' ');
/** The largest distance from any of the original points to the thinned line. */
function worstMiss(original: readonly { x: number; y: number }[], thinned: readonly { x: number; y: number }[]): number {
  let worst = 0;
  for (const p of original) {
    let best = Infinity;
    for (let i = 0; i + 1 < thinned.length || i === 0; i++) {
      const a = thinned[i], b = thinned[Math.min(i + 1, thinned.length - 1)];
      const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
      const t = len > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
      best = Math.min(best, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)));
    }
    worst = Math.max(worst, best);
  }
  return worst;
}

test('a new stroke is thinned on its way to the room: one decimal, no point left out by more than the tolerance, ends and corners kept', () => {
  // 0.1: measured in the app engine — larger tolerances change what is drawn (see the constant's note)
  assert.equal(WHITEBOARD_POINT_TOLERANCE, 0.1);
  // one decimal
  assert.equal(flat(thinWhiteboardPoints([{ x: 12.3456789, y: 7.0000001 }, { x: 40.96, y: 9.94 }])), '12.3,7 41,9.9');
  // a dot stays a dot; a click that made two points on one spot stays as it was
  assert.equal(flat(thinWhiteboardPoints([{ x: 5, y: 5 }])), '5,5');
  assert.equal(flat(thinWhiteboardPoints([{ x: 5, y: 5 }, { x: 5.01, y: 5.02 }])), '5,5 5,5');
  assert.deepEqual(thinWhiteboardPoints([]), []);
  // a straight run keeps its two ends; points on one spot are dropped
  const line = Array.from({ length: 50 }, (_, i) => ({ x: 10 + i * 3, y: 20 + i * 1.5 }));
  assert.equal(flat(thinWhiteboardPoints([...line, line[49], line[49]])), '10,20 157,93.5');
  // a rectangle drawn as a line through its corners (with every side cut into many points) comes out as its corners, closed
  const side = (ax: number, ay: number, bx: number, by: number) => Array.from({ length: 40 }, (_, i) => ({ x: ax + (bx - ax) * i / 40, y: ay + (by - ay) * i / 40 }));
  const rect = [...side(100, 100, 500, 100), ...side(500, 100, 500, 300), ...side(500, 300, 100, 300), ...side(100, 300, 100, 100), { x: 100, y: 100 }];
  assert.equal(flat(thinWhiteboardPoints(rect)), '100,100 500,100 500,300 100,300 100,100');
  // a line that goes out and comes back along itself keeps the far end
  assert.equal(flat(thinWhiteboardPoints([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 0 }, { x: 1, y: 0 }])), '0,0 100,0 1,0');
  // a corner inside one pixel is kept (small writing drawn zoomed in)
  const hook = [{ x: 0, y: 0 }, { x: 0.3, y: 0 }, { x: 0.6, y: 0 }, { x: 0.6, y: 0.4 }, { x: 0.6, y: 0.8 }];
  assert.equal(flat(thinWhiteboardPoints(hook)), '0,0 0.6,0 0.6,0.8');

  // a curve: far fewer points, and none of the original points is further from the thinned line than the tolerance (plus the rounding)
  const circle = Array.from({ length: 400 }, (_, i) => ({ x: 300 + 80 * Math.cos(i / 400 * 2 * Math.PI) + Math.sin(i * 12.9898) * 0.04, y: 300 + 80 * Math.sin(i / 400 * 2 * Math.PI) }));
  const thin = thinWhiteboardPoints(circle);
  assert.ok(thin.length < circle.length / 4 && thin.length >= 16, `${thin.length} of ${circle.length}`);
  assert.ok(worstMiss(circle, thin) <= WHITEBOARD_POINT_TOLERANCE + 0.08, String(worstMiss(circle, thin)));
  assert.deepEqual(thin[0], { x: 380, y: 300 });
  assert.deepEqual(thin[thin.length - 1], { x: Math.round(circle[399].x * 10) / 10, y: Math.round(circle[399].y * 10) / 10 });
  // a hand-drawn zigzag keeps every turn
  const zig = Array.from({ length: 21 }, (_, i) => ({ x: i * 10, y: i % 2 === 0 ? 0 : 6 }));
  assert.equal(thinWhiteboardPoints(zig).length, 21);
  // thinning again changes nothing, the input is not touched, and a very long stroke does not run out of stack
  assert.deepEqual(thinWhiteboardPoints(thin), thin);
  const before = JSON.stringify(circle);
  thinWhiteboardPoints(circle);
  assert.equal(JSON.stringify(circle), before);
  const long = Array.from({ length: 60_000 }, (_, i) => ({ x: i * 0.7, y: Math.sin(i / 40) * 30 }));
  const longThin = thinWhiteboardPoints(long);
  assert.ok(longThin.length > 100 && longThin.length < long.length / 3);
  // a larger tolerance thins more; zero only rounds and drops points on one spot
  assert.ok(thinWhiteboardPoints(circle, 0.5).length < thin.length);
  assert.equal(thinWhiteboardPoints(line, 0).length, 50);
  // the other fields of a point (pressure and so on) stay with it
  const pressed = thinWhiteboardPoints([{ x: 1.26, y: 2, pressure: 0.5 }, { x: 9, y: 9.04, pressure: 0.9 }]);
  assert.deepEqual(pressed, [{ x: 1.3, y: 2, pressure: 0.5 }, { x: 9, y: 9, pressure: 0.9 }]);

  // only what goes to the room is thinned: the bridge to the room calls it, and nothing else in the whiteboard does
  const sync = source('src/components/widgets/whiteboard/LiveWhiteboardSync.tsx');
  assert.match(sync, /for \(const p of thinWhiteboardPoints\(s\.points\)\) points\.push\(p\.x, p\.y\);/);
  for (const path of ['useWhiteboardEngine.ts', 'WhiteboardCanvas.tsx', 'WhiteboardModal.tsx', 'WhiteboardWidget.tsx']) {
    assert.doesNotMatch(source(`src/components/widgets/whiteboard/${path}`), /thinWhiteboardPoints/, path);
  }
  assert.doesNotMatch(source('src/features/office/ui/OfficeWhiteboard.tsx'), /thinWhiteboardPoints/);
  assert.doesNotMatch(source('src/services/whiteboardService.ts'), /thinWhiteboardPoints/);
});

const ids = (...list: string[]) => new Set(list);
const strokes = (...list: string[]) => list.map((id) => ({ id }));
const room = (...list: string[]) => { const set = new Set(list); return (id: string) => set.has(id); };

// 'base' is what my board would show had I done nothing: the room's picture when it has just been put on my board, otherwise my board
// as it was at the last look. What I did is the difference between the base and my board now — only that goes to the room.

test('board → room: only my new stroke is sent, only what I took off my board is deleted', () => {
  // I drew M
  assert.deepEqual(planWhiteboardStrokePush({ base: ids('a', 'b'), current: strokes('a', 'b', 'M'), inRoom: room('a', 'b') }), { add: [{ id: 'M' }], remove: [] });
  // the room's picture (with someone else's new stroke R) has just been put on my board: the base is that picture, nothing goes back
  assert.deepEqual(planWhiteboardStrokePush({ base: ids('a', 'R'), current: strokes('a', 'R'), inRoom: room('a', 'R') }), { add: [], remove: [] });
  // I undid M: deleted in the room
  assert.deepEqual(planWhiteboardStrokePush({ base: ids('a', 'M'), current: strokes('a'), inRoom: room('a', 'M') }), { add: [], remove: ['M'] });
  // and redid it: sent again
  assert.deepEqual(planWhiteboardStrokePush({ base: ids('a'), current: strokes('a', 'M'), inRoom: room('a') }), { add: [{ id: 'M' }], remove: [] });
  // 'clear all' on my board: everything my board showed goes
  assert.deepEqual(planWhiteboardStrokePush({ base: ids('a', 'b'), current: [], inRoom: room('a', 'b') }), { add: [], remove: ['a', 'b'] });
  // nothing changed
  assert.deepEqual(planWhiteboardStrokePush({ base: ids('a'), current: strokes('a'), inRoom: room('a') }), { add: [], remove: [] });
  // the same stroke twice on the board is sent once; one that is already in the room is not sent again
  assert.deepEqual(planWhiteboardStrokePush({ base: ids(), current: strokes('M', 'M'), inRoom: room() }).add, [{ id: 'M' }]);
  assert.deepEqual(planWhiteboardStrokePush({ base: ids('a'), current: strokes('a', 'M'), inRoom: room('a', 'M') }), { add: [], remove: [] });
});

test('board → room: a stroke that has come down but is not on my board yet is never taken for one I deleted', () => {
  // R is in the room, but my board has not drawn it yet when I lift my pen (a window comes back and the room's changes and my own
  // stroke land together). The base is my board as it was — R was never on it, so it is not 'deleted by me'.
  // The old bridge compared my board with 'what the room had' and deleted R from the room.
  assert.deepEqual(planWhiteboardStrokePush({ base: ids('a'), current: strokes('a', 'M'), inRoom: room('a', 'R') }), { add: [{ id: 'M' }], remove: [] });
  // then my board takes the room's picture in (base = that picture, read before M went up): M is already in the room, nothing to do
  assert.deepEqual(planWhiteboardStrokePush({ base: ids('a', 'R'), current: strokes('a', 'R', 'M'), inRoom: room('a', 'R', 'M') }), { add: [], remove: [] });
  // the room's picture arriving for the first time over what my board showed before (my own tab's drawing): the base is the room's
  // picture, so my own tab's strokes are neither sent nor 'deleted', and the room's strokes are not sent back
  assert.deepEqual(planWhiteboardStrokePush({ base: ids('a', 'b'), current: strokes('a', 'b'), inRoom: room('a', 'b') }), { add: [], remove: [] });
  // and if I drew in that same instant, only that stroke is mine
  assert.deepEqual(planWhiteboardStrokePush({ base: ids('a', 'b'), current: strokes('a', 'b', 'M'), inRoom: room('a', 'b') }), { add: [{ id: 'M' }], remove: [] });
});

test('board → room: a stroke the room has already lost is not brought back from my board\'s older picture', () => {
  // X was deleted in the room by someone else; my board still shows it for a moment while I draw M
  assert.deepEqual(planWhiteboardStrokePush({ base: ids('a', 'X'), current: strokes('a', 'X', 'M'), inRoom: room('a') }), { add: [{ id: 'M' }], remove: [] });
  // R came down and was put on my board, and was deleted in the room before the bridge looked: it was in the base, so it is not mine to send
  assert.deepEqual(planWhiteboardStrokePush({ base: ids('a', 'R'), current: strokes('a', 'R'), inRoom: room('a') }), { add: [], remove: [] });
  // I undo a stroke the room has already lost: nothing to delete
  assert.deepEqual(planWhiteboardStrokePush({ base: ids('a', 'M'), current: strokes('a'), inRoom: room('a') }), { add: [], remove: [] });
});

const layer = (id: string, order: number, more: Partial<WhiteboardLayerShape> = {}): WhiteboardLayerShape => ({ id, name: id, visible: true, order, ...more });
const layerMap = (...list: WhiteboardLayerShape[]) => new Map(list.map((l) => [l.id, l]));
const nothing = { add: [], update: [], remove: [], order: null };

test('layers → room: only what I changed is sent — the layer I added, the one field I changed, the one I deleted', () => {
  const one = layer('layer-1', 0), two = layer('layer-2', 1);
  // I added layer-2
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one), current: [one, two], room: layerMap(one), roomOrder: ['layer-1'] }),
    { add: [two], update: [], remove: [], order: ['layer-1', 'layer-2'] });
  // I hid layer-1: one field of one layer, and the order list is left alone
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one, two), current: [layer('layer-1', 0, { visible: false }), two], room: layerMap(one, two), roomOrder: ['layer-1', 'layer-2'] }),
    { add: [], update: [{ id: 'layer-1', visible: false }], remove: [], order: null });
  // I renamed layer-2
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one, two), current: [one, layer('layer-2', 1, { name: '선' })], room: layerMap(one, two), roomOrder: ['layer-1', 'layer-2'] }),
    { add: [], update: [{ id: 'layer-2', name: '선' }], remove: [], order: null });
  // I moved layer-2 under layer-1 (the two 'order' numbers swap)
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one, two), current: [layer('layer-2', 0), layer('layer-1', 1)], room: layerMap(one, two), roomOrder: ['layer-1', 'layer-2'] }),
    { add: [], update: [{ id: 'layer-2', order: 0 }, { id: 'layer-1', order: 1 }], remove: [], order: ['layer-2', 'layer-1'] });
  // I deleted layer-2
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one, two), current: [one], room: layerMap(one, two), roomOrder: ['layer-1', 'layer-2'] }),
    { add: [], update: [], remove: ['layer-2'], order: ['layer-1'] });
  // the room's layers have just been put on my board (someone renamed one, someone added one): the base is that, nothing goes back
  const renamed = layer('layer-1', 0, { name: '밑그림' }), theirs = layer('layer-9', 1);
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(renamed, theirs), current: [renamed, theirs], room: layerMap(renamed, theirs), roomOrder: ['layer-1', 'layer-9'] }), nothing);
  // nothing changed
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one), current: [one], room: layerMap(one), roomOrder: ['layer-1'] }), nothing);
});

test('layers → room: a layer that is in the room but not on my board yet is neither deleted nor overwritten', () => {
  const one = layer('layer-1', 0), two = layer('layer-2', 1), theirs = layer('layer-9', 1);
  // someone added layer-9 (with strokes on it); before my board shows it I rename layer-1. The old bridge deleted every layer of the
  // room that my board did not have — layer-9 and every stroke on it.
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one), current: [layer('layer-1', 0, { name: '선' })], room: layerMap(one, theirs), roomOrder: ['layer-1', 'layer-9'] }),
    { add: [], update: [{ id: 'layer-1', name: '선' }], remove: [], order: null });
  // someone renamed layer-1 in the room; before my board shows that I hide layer-2: only layer-2 is touched
  const renamed = layer('layer-1', 0, { name: '밑그림' });
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one, two), current: [one, layer('layer-2', 1, { visible: false })], room: layerMap(renamed, two), roomOrder: ['layer-1', 'layer-2'] }),
    { add: [], update: [{ id: 'layer-2', visible: false }], remove: [], order: null });
  // … and if it is layer-1 itself that I hide, their name stays (only the field I changed goes)
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one, two), current: [layer('layer-1', 0, { visible: false }), two], room: layerMap(renamed, two), roomOrder: ['layer-1', 'layer-2'] }),
    { add: [], update: [{ id: 'layer-1', visible: false }], remove: [], order: null });
  // a field the room already has as I set it is not sent again
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one), current: [renamed], room: layerMap(renamed), roomOrder: ['layer-1'] }), nothing);
  // a layer the room has lost is not brought back from my board's older picture, and a change to it goes nowhere
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one, two), current: [one, layer('layer-2', 1, { visible: false })], room: layerMap(one), roomOrder: ['layer-1'] }), nothing);
  // I add a layer while the room has one my board has not shown yet: mine goes in after the layer it sits on, theirs keeps its place
  const added = layer('layer-3', 1);
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one), current: [one, added], room: layerMap(one, theirs), roomOrder: ['layer-1', 'layer-9'] }),
    { add: [added], update: [], remove: [], order: ['layer-1', 'layer-3', 'layer-9'] });
  // someone moved the layers in the room; before my board shows that I rename one: their order stays
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one, two), current: [layer('layer-1', 0, { name: '선' }), two], room: layerMap(layer('layer-1', 1), layer('layer-2', 0)), roomOrder: ['layer-2', 'layer-1'] }),
    { add: [], update: [{ id: 'layer-1', name: '선' }], remove: [], order: null });
  // I move two of my layers while the room has a third between them that my board has not shown: theirs keeps its place
  const three = layer('layer-3', 2);
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one, two), current: [layer('layer-2', 0), layer('layer-1', 1)], room: layerMap(one, two, three), roomOrder: ['layer-1', 'layer-3', 'layer-2'] }).order,
    ['layer-2', 'layer-3', 'layer-1']);
  // I delete a layer the room has already lost: nothing to delete
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one, two), current: [one], room: layerMap(one), roomOrder: ['layer-1'] }), nothing);
});

test('layers → room: a room left with no layer at all is mended with mine when I next change a layer', () => {
  const one = layer('layer-1', 0), two = layer('layer-2', 1);
  // (two people each deleted a different layer at the same moment) — I look without changing anything: nothing
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one), current: [one], room: layerMap(), roomOrder: [] }), nothing);
  // I add a layer: all of mine go in, in my order
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one), current: [one, two], room: layerMap(), roomOrder: [] }),
    { add: [one, two], update: [], remove: [], order: ['layer-1', 'layer-2'] });
  // a list that names one layer twice is written once when I next change a layer
  assert.deepEqual(planWhiteboardLayerPush({ base: layerMap(one), current: [one, two], room: layerMap(one), roomOrder: ['layer-1', 'layer-1'] }).order, ['layer-1', 'layer-2']);
});

test('the bridge knows which of the room\'s pictures the drawn board holds, and sends nothing before the first one is on the board', () => {
  const sync = source('src/components/widgets/whiteboard/LiveWhiteboardSync.tsx');
  // putting the room's picture on the board and raising the number are called together, so React draws them in one pass
  assert.match(sync, /engineRef\.current\.setStrokes\(data\.strokes\);\r?\n\s*if \(data\.layers\.length > 0\) engineRef\.current\.setLayers\(data\.layers\);\r?\n\s*setApplied\(count\);/);
  // the base: that picture if the number went up since the last look, otherwise the board as it was
  assert.match(sync, /const read = applied !== seen\.applied \? readsRef\.current\.get\(applied\) : undefined;/);
  assert.match(sync, /const baseStrokes = read \? idsOf\(read\.strokes\) : seen\.strokes;/);
  assert.match(sync, /const baseLayers = read && read\.layers\.length > 0 \? layersOf\(read\.layers\) : seen\.layers;/);
  // before the room's first picture is on the board, the board holds my own tab's drawing: nothing is sent
  assert.match(sync, /if \(applied === 0\) return;\r?\n\s*pushToLb\(baseStrokes, strokes, baseLayers, layers\);/);
  // the two plans are the only way to the room, and the order list is edited in place (not cleared and rewritten)
  assert.match(sync, /planWhiteboardStrokePush\(\{ base: baseStrokes, current: strokes, inRoom: \(id\) => strokeMap\.has\(id\) \}\)/);
  assert.match(sync, /planWhiteboardLayerPush\(\{ base: baseLayers, current: layers, room: roomLayers, roomOrder: storage\.get\('layerOrder'\)\.toArray\(\) \}\)/);
  assert.doesNotMatch(sync, /layerOrder\.delete\(0\)|\.clear\(\)/);
  assert.equal(sync.match(/strokeMap\.delete\(/g)?.length, 2, 'strokes are deleted in two places: my own removals, and the strokes of a layer I deleted');
  assert.equal(sync.match(/strokeMap\.set\(/g)?.length, 1);
});

type CopyPicture = { strokes: Array<{ id: string }>; layers: Array<{ id: string }> };
const copyPicture = (...strokeIds: string[]): CopyPicture => ({ strokes: strokeIds.map((id) => ({ id })), layers: [{ id: 'layer-1' }] });
const status = (value: string): WhiteboardCopyEvent<CopyPicture> => ({ type: 'status', status: value });
const walk = (gate: WhiteboardCopyGate<CopyPicture>, ...events: Array<WhiteboardCopyEvent<CopyPicture>>) => events.reduce((at, event) => stepWhiteboardCopyGate(at, event), gate);
/** what closing at this moment would write as the released app: the picture, or null for nothing */
const written = (gate: WhiteboardCopyGate<CopyPicture>): CopyPicture | null => {
  const picture = whiteboardCopyPicture(gate);
  return canSaveWhiteboardCopy(picture, RELEASED) ? picture : null;
};

test('the copy is the room\'s picture only while joined and received since joining: taken back when the connection drops, given again once the room has come down again', () => {
  // found by the review before the release: a hidden window lets go after five minutes and joins again when it is shown; for the second or
  // two until the room has come down again it still holds the picture from before it was hidden. Closed in that moment, it wrote that
  // old picture over the copy everyone's preview reads.
  const before = copyPicture('a'), same = copyPicture('a'), changed = copyPicture('a', 'theirs');

  // before the first connection: nothing, whatever the board shows
  let gate = startWhiteboardCopyGate<CopyPicture>();
  assert.equal(written(gate), null);
  for (const early of ['initial', 'connecting']) { gate = walk(gate, status(early)); assert.equal(written(gate), null, early); }
  // joined, but the room has not come down yet (closing right after 'connected')
  gate = walk(gate, status('connected'));
  assert.equal(written(gate), null, 'joined, not received');
  // received: the picture read at that moment
  gate = walk(gate, { type: 'received', picture: before });
  assert.equal(written(gate), before, 'received');
  // while joined, every later read of the room is the copy
  const later = copyPicture('a', 'b');
  assert.equal(written(walk(gate, { type: 'read', picture: later })), later);
  // the same status told again changes nothing (the very same gate comes back)
  assert.equal(walk(gate, status('connected')), gate);

  // the connection drops (a hidden window after five minutes: the SDK says 'reconnecting'): taken back at once
  const dropped = walk(gate, status('reconnecting'));
  assert.equal(written(dropped), null, 'disconnected');
  assert.equal(dropped.picture, before, 'the old picture is still held — it is just not given out');
  // what I scribble while cut off is read from my own copy of the room — not a copy to write
  assert.equal(written(walk(dropped, { type: 'read', picture: copyPicture('a', 'offline') })), null);
  // shown again: joining ('reconnecting' still), then joined — but the room has not come down again. This is the gap.
  const rejoined = walk(dropped, status('reconnecting'), status('connected'));
  assert.equal(written(rejoined), null, 'joined again, not received again');
  // the room comes down again and nothing had changed in it: given again (it must not wait for a change that never comes)
  assert.equal(written(walk(rejoined, { type: 'received', picture: same })), same, 'received again, nothing changed');
  // … or something had changed: the new picture, never the one from before
  assert.equal(written(walk(rejoined, { type: 'received', picture: changed })), changed, 'received again, changed');
  assert.notEqual(written(walk(rejoined, { type: 'received', picture: changed })), before);
  // every drop asks for the room again, however short
  const flap = walk(rejoined, { type: 'received', picture: changed }, status('reconnecting'), status('connected'));
  assert.equal(written(flap), null);
  assert.equal(written(walk(flap, { type: 'received', picture: changed })), changed);
  // 'disconnected' (given up, or refused) takes it back too
  assert.equal(written(walk(gate, status('disconnected'))), null);

  // refused (the room is full — 4005): the SDK goes from 'connecting' to 'disconnected' and never says 'connected'. Nothing is written,
  // whatever is drawn on that board, and a 'received' that could not have happened does not open the gate either
  assert.equal(WHITEBOARD_CLOSE_ROOM_FULL, 4005);
  let refused = walk(startWhiteboardCopyGate<CopyPicture>(), status('connecting'), status('disconnected'));
  assert.equal(written(refused), null, 'refused');
  refused = walk(refused, { type: 'read', picture: copyPicture('doodle') }, { type: 'received', picture: copyPicture('doodle') });
  assert.equal(written(refused), null, 'refused, then drawn on');
  // an empty room that was received is still not written (the rule below), and a development run never writes
  const empty = walk(startWhiteboardCopyGate<CopyPicture>(), status('connected'), { type: 'received', picture: { strokes: [], layers: [{ id: 'layer-1' }] } });
  assert.deepEqual(whiteboardCopyPicture(empty), { strokes: [], layers: [{ id: 'layer-1' }] });
  assert.equal(written(empty), null);
  assert.equal(canSaveWhiteboardCopy(whiteboardCopyPicture(gate), { dev: true, preview: false }), false);
  // a step never changes the gate it was given
  const frozen = Object.freeze({ ...gate });
  for (const event of [status('reconnecting'), { type: 'received', picture: same } as const, { type: 'read', picture: same } as const]) stepWhiteboardCopyGate(frozen, event);
  assert.deepEqual(frozen, gate);
});

test('the bridge steps that gate from what the SDK tells it and hands the result to both boards; closing writes what was handed over', () => {
  const sync = source('src/components/widgets/whiteboard/LiveWhiteboardSync.tsx').replace(/\r\n/g, '\n');
  // one gate for a room; the listener is told only when what may be written changes
  assert.ok(sync.includes('const copyGateRef = useRef<WhiteboardCopyGate<LiveWhiteboardPicture>>(startWhiteboardCopyGate());'));
  assert.match(sync, /const held = whiteboardCopyPicture\(copyGateRef\.current\);\n\s*copyGateRef\.current = stepWhiteboardCopyGate\(copyGateRef\.current, event\);\n\s*const now = whiteboardCopyPicture\(copyGateRef\.current\);\n\s*if \(now !== held\) onRoomPictureRef\.current\?\.\(now\);/);
  // the three things it is told: the connection's status (now, and every change), the room having come down (read on the spot — before
  // React has drawn anything), and every later read of the room
  const gate = sync.slice(sync.indexOf('const quietly = '), sync.indexOf('// ── 엔진 → Liveblocks'));
  assert.ok(gate.includes("quietly(() => ({ type: 'status', status: room.getStatus() }));"));
  assert.ok(gate.includes("const offStatus = room.events.status.subscribe((status) => quietly(() => ({ type: 'status', status })));"));
  assert.ok(gate.includes("const offReceived = room.events.storageDidLoad.subscribe(() => quietly(() => ({ type: 'received', picture: readRemoteData() })));"));
  assert.ok(sync.includes("tellCopy({ type: 'read', picture: data });"));
  // called from inside the SDK's own notifying: an error must not get out
  assert.ok(gate.includes('try { tellCopy(event()); } catch {'));
  // leaving the room (the tab, the panel, or a new room object) takes the picture back and starts the gate over
  assert.match(gate, /return \(\) => \{\n\s*offStatus\(\);\n\s*offReceived\(\);\n[^\n]*\n\s*copyGateRef\.current = startWhiteboardCopyGate\(\);\n\s*onRoomPictureRef\.current\?\.\(null\);\n\s*\};\n\s*\}, \[room, readRemoteData, tellCopy\]\);/);
  assert.equal(sync.match(/onRoomPictureRef\.current\?\.\(/g)?.length, 2, 'the listener hears from the gate and from leaving — nowhere else');
  // the gate only listens and reads: nothing in it goes to the room
  assert.doesNotMatch(gate, /pushToLb|strokeMap|layerMap|\.set\(|\.delete\(|updateMyPresence/);

  // the widget: the handler keeps exactly what it is handed (null included), and it is handed to the bridge
  const modal = source('src/components/widgets/whiteboard/WhiteboardModal.tsx');
  assert.ok(modal.includes('const handleRoomPicture = useCallback((picture: LiveWhiteboardPicture | null) => { roomPictureRef.current = picture; }, []);'));
  assert.equal(modal.match(/onRoomPicture=\{handleRoomPicture\}/g)?.length, 1);
  assert.ok(modal.includes('<LiveWhiteboardSync engine={engine} userId={userId} userName={userName} onRoomPicture={onRoomPicture} />'));
  assert.equal(modal.match(/roomPictureRef\.current/g)?.length, 2, 'set by the handler, read on closing');
  // the office board: the same — it used to keep the last picture when handed null, which is the gap itself
  const panel = source('src/features/office/ui/OfficeWhiteboard.tsx').replace(/\r\n/g, '\n');
  assert.ok(panel.includes('const onRoomPicture = useCallback((picture: LiveWhiteboardPicture | null) => { roomPictureRef.current = picture; }, []);'));
  assert.doesNotMatch(panel, /if \(picture\) roomPictureRef\.current = picture;/);
  assert.match(panel, /<LiveArea [^\n]* onRoomPicture=\{onRoomPicture\} \/>/);
  assert.ok(panel.includes('<LiveWhiteboardSync engine={engine} userId={userId} userName={userName} onRoomPicture={onRoomPicture} />'));
  // … and it picks the picture up while the screen is being taken down (a layout clean-up), which is always before the bridge's own
  // clean-up hands it null for leaving the room
  assert.match(panel, /useLayoutEffect\(\(\) => \(\) => \{\n\s*if \(live\) \{\n\s*const room = roomPictureRef\.current;\n\s*if \(room && canSaveWhiteboardCopy\(room, whiteboardLiveRun\(\)\)\) \{/);
  assert.match(sync, /useEffect\(\(\) => \{\n\s*const quietly = /, 'the bridge leaves in an ordinary effect clean-up');
});

test('closing writes the shared copy only from a room that is joined and has been received, and never an empty board', () => {
  const picture = { strokes: [{ id: 's' }], layers: [{ id: 'layer-1' }] };
  assert.equal(canSaveWhiteboardCopy(null, RELEASED), false, 'not joined, or not received since joining: full room, quota used up, offline, closed while connecting, just back from hidden');
  assert.equal(canSaveWhiteboardCopy(undefined, RELEASED), false);
  assert.equal(canSaveWhiteboardCopy({ strokes: [], layers: [{ id: 'layer-1' }] }, RELEASED), false, 'the copy is also what is left after a mistaken clear-all');
  assert.equal(canSaveWhiteboardCopy({ strokes: [{ id: 's' }], layers: [] }, RELEASED), false, 'a picture with no layer is drawn as an empty board by whoever reads the file');
  assert.equal(canSaveWhiteboardCopy(picture, RELEASED), true);
  // a development run draws in the '-dev' room, but the copy file is the team's real one: it is never written from there.
  // The preview writes to its own pretend storage, so it may.
  assert.equal(canSaveWhiteboardCopy(picture, { dev: true, preview: false }), false);
  assert.equal(canSaveWhiteboardCopy(picture, { dev: true, preview: true }), true);
  assert.equal(canSaveWhiteboardCopy(picture, { dev: false, preview: true }), true);

  // the widget: what is written on closing is the room's last picture — not whatever the board happens to show (it shows the
  // personal tab's drawing until the room arrives)
  const modal = source('src/components/widgets/whiteboard/WhiteboardModal.tsx');
  assert.match(modal, /const room = tabRef\.current === 'public' \? roomPictureRef\.current : null;\r?\n\s*if \(room && canSaveWhiteboardCopy\(room, whiteboardLiveRun\(\)\)\) \{/);
  assert.match(modal, /layers: room\.layers,\r?\n\s*strokes: room\.strokes,/);
  const close = modal.slice(modal.indexOf('const handleClose = useCallback'), modal.indexOf('const userId = '));
  assert.doesNotMatch(close, /engineRef|eng\.state/, 'closing does not read the board');
  assert.equal(modal.match(/saveSharedWhiteboard\(/g)?.length, 1, 'and that is the only place the widget writes the shared copy');
  // the office board: the same
  const panel = source('src/features/office/ui/OfficeWhiteboard.tsx');
  assert.match(panel, /if \(live\) \{\r?\n\s*const room = roomPictureRef\.current;\r?\n\s*if \(room && canSaveWhiteboardCopy\(room, whiteboardLiveRun\(\)\)\) \{/);
  assert.equal(panel.match(/canSaveWhiteboardCopy\(/g)?.length, 1, 'one place in the office panel writes the copy');
  // which picture that is — the room's, and only while joined and received — is the gate above
});

test('a refused connection: a full room is named, anything else keeps the old words', () => {
  assert.equal(WHITEBOARD_CLOSE_ROOM_FULL, 4005);
  assert.equal(whiteboardRefusalText(4005), '지금 자리가 다 찼어요. 잠시 뒤 다시 열어 주세요.');
  for (const other of [4001, 4003, 4006, -1, 1006, undefined, null, '4005']) assert.equal(whiteboardRefusalText(other), null, String(other));
  // only the office board says it; the team's widget keeps its words
  assert.match(source('src/features/office/ui/OfficeWhiteboard.tsx'), /refusal \?\? '연결이 끊겼어요\. 닫았다가 다시 열어 주세요\.'/);
  const modal = source('src/components/widgets/whiteboard/WhiteboardModal.tsx');
  assert.doesNotMatch(modal, /whiteboardRefusalText|useErrorListener/);
  for (const words of ['연결 중...', '재연결 중...', '연결 끊김 — 개인 탭으로 전환해주세요', '실시간 화이트보드 연결 중...', '실시간 동기화']) assert.ok(modal.includes(words), words);
});

test('choosing a layer survives the room\'s updates; the first layer is chosen only when the chosen one is gone', () => {
  const engine = source('src/components/widgets/whiteboard/useWhiteboardEngine.ts');
  assert.match(engine, /const setLayers = useCallback\(\(layers: WhiteboardLayer\[\]\) => \{\r?\n\s*setState\(\(s\) => \(\{ \.\.\.s, layers, activeLayerId: layers\.some\(\(l\) => l\.id === s\.activeLayerId\) \? s\.activeLayerId : \(layers\[0\]\?\.id \?\? s\.activeLayerId\) \}\)\);/);
});

// ─── v1.164.0: every office board draws together; a board from 2 on starts its room from its file ───

test('a board from 2 on starts its room from the picture in its file: the nine fields, thinned points, its layers in order', () => {
  const stroke = (id: string, layerId = 'layer-1', points = [{ x: 0, y: 0 }, { x: 5.04, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]) => ({
    id, points, color: '#123456', width: 3, layerId, tool: 'brush' as const, userId: 'u1', userName: '한솔', timestamp: 1700000000000,
  });
  const file = {
    strokes: [stroke('a'), stroke('b', 'layer-2', [{ x: 1, y: 1 }])],
    layers: [{ id: 'layer-2', name: '위', visible: false, order: 1 }, { id: 'layer-1', name: '레이어 1', visible: true, order: 0 }],
  };
  const seed = whiteboardRoomSeed(file);
  // the stroke as the room keeps it: the nine fields and nothing else, the points flat (x, y, x, y …) and thinned like a new stroke
  assert.deepEqual(seed.strokes[0], {
    id: 'a', points: thinWhiteboardPoints(file.strokes[0].points).flatMap((p) => [p.x, p.y]), color: '#123456', width: 3, layerId: 'layer-1',
    tool: 'brush', userId: 'u1', userName: '한솔', timestamp: 1700000000000,
  });
  assert.deepEqual(seed.strokes[0].points, [0, 0, 10, 0, 10, 10], 'the point on the straight part is dropped');
  assert.deepEqual(Object.keys(seed.strokes[0]).sort(), ['color', 'id', 'layerId', 'points', 'timestamp', 'tool', 'userId', 'userName', 'width']);
  assert.deepEqual(seed.strokes[1].points, [1, 1], 'a dot stays a dot');
  // the layers as they are; the order list from the lowest order up
  assert.deepEqual(seed.layers, file.layers);
  assert.deepEqual(seed.layerOrder, ['layer-1', 'layer-2']);
  // the file itself is not touched
  assert.equal(file.strokes[0].points.length, 4);

  // no file (a new board): the room starts as the team's first board started — one empty layer
  assert.deepEqual(whiteboardRoomSeed(null), { strokes: [], layers: [{ id: 'layer-1', name: '레이어 1', visible: true, order: 0 }], layerOrder: ['layer-1'] });
  assert.deepEqual(WHITEBOARD_FIRST_LAYER, { id: 'layer-1', name: '레이어 1', visible: true, order: 0 });
  // and that is the very start the widget gives the team's room (the same layer, the same order list, the same page)
  const modal = source('src/components/widgets/whiteboard/WhiteboardModal.tsx');
  assert.match(modal, /\['layer-1', new LiveObject\(\{ id: 'layer-1', name: '레이어 1', visible: true, order: 0 \}\)\],\r?\n\s*\]\),\r?\n\s*layerOrder: new LiveList\(\['layer-1'\]\),\r?\n\s*canvasWidth: 1920,\r?\n\s*canvasHeight: 1080,/);
  // a file whose layers are all gone still starts with a layer (a room with none is drawn as an empty board)
  assert.deepEqual(whiteboardRoomSeed({ strokes: [stroke('a')], layers: [] }).layers, [WHITEBOARD_FIRST_LAYER]);

  // what the room cannot keep is left out (a hand-edited file); the first of two strokes or layers with the same id stays
  const odd = whiteboardRoomSeed({
    strokes: [stroke('a'), { ...stroke('a'), color: '#000000' }, { ...stroke('c'), color: undefined }, { ...stroke('d'), points: [{ x: NaN, y: 0 }] }, { ...stroke('e'), tool: 'pen' }, null, 'x', stroke('f')],
    layers: [{ id: 'layer-1', name: 'A', visible: true, order: 0 }, { id: 'layer-1', name: 'B', visible: true, order: 1 }, { id: 'layer-3' }, null],
  });
  assert.deepEqual(odd.strokes.map((s) => [s.id, s.color]), [['a', '#123456'], ['f', '#123456']]);
  assert.deepEqual(odd.layers.map((l) => l.name), ['A']);
});

test('the room is started from the file only when the room is made: the SDK fills a key only while the room does not have it', () => {
  // The start (RoomProvider's initialStorage) is the only way the file's picture goes into the room. The SDK writes it only for a key
  // the room's storage does not have — that is, when the room is first made. A room that has a picture keeps it, and a room someone
  // has cleared stays clear (the file still holds the old picture: an empty board is never written to the file). This is the line in
  // the installed SDK that does that; if an update of the SDK changes it, this fails before the app is built.
  const sdk = readFileSync(new URL('node_modules/@liveblocks/core/dist/index.js', here), 'utf8').replace(/\r\n/g, '\n');
  assert.match(sdk, /for \(const key in context\.initialStorage\) \{\n\s*if \(context\.root\.get\(key\) === void 0\) \{\n\s*if \(canWrite\) \{\n\s*context\.root\.set\(key, cloneLson\(context\.initialStorage\[key\]\)\);/);
  assert.equal(JSON.parse(readFileSync(new URL('node_modules/@liveblocks/core/package.json', here), 'utf8')).version, '3.14.1');

  const panel = source('src/features/office/ui/OfficeWhiteboard.tsx').replace(/\r\n/g, '\n');
  // the start is handed to the room as its initial storage, and nothing else puts the file's picture into the room
  assert.match(panel, /initialStorage=\{roomStart\}/);
  assert.equal(panel.match(/whiteboardRoomSeed\(/g)?.length, 1);
  assert.match(panel, /const start = whiteboardRoomSeed\(seed\);/);
  // from 2 on, the file is read before the room is joined; board 1 is not read (its room is the team's room from long ago)
  assert.match(panel, /const seeded = live && number > 1;/);
  assert.match(panel, /const joining = seeded && seed === null;/);
  assert.match(panel, /if \(live && !seeded\) return undefined;/);
  assert.match(panel, /if \(live\) \{ setSeed\(data\); setSave\('saved'\); return; \}/);
  // a file that cannot be read (the shared drive is away, a broken file) is not taken as an empty board: the room is not joined at all,
  // so a room that does not exist yet is not made empty over the picture in the file
  assert.match(panel, /\{live && roomStart && !joining \? \(\n\s*<LiveblocksProvider/);
  assert.match(panel, /if \(!data\) \{ setSave\('broken'\); return; \}/);
  assert.equal(panel.match(/setSeed\(/g)?.length, 1, 'only a picture that was read becomes the start');
  // the file's picture is not put on the board itself (the room's picture comes up there) — it is only the room's start
  const read = panel.slice(panel.indexOf('bridge.officeBoardRead(number)'), panel.indexOf('/** 같이 그리는 방의 처음 저장소.'));
  assert.ok(read.indexOf('setSeed(data)') < read.indexOf('engineRef.current.loadData(data)'));
});

test('every board keeps to the same live rules: one room at a time, the same keep-alive, the copy on closing written to that board\'s file', () => {
  const panel = source('src/features/office/ui/OfficeWhiteboard.tsx').replace(/\r\n/g, '\n');
  // one provider, one room, named by the board's number; the hidden-window rule comes from the one place, whatever the number
  assert.equal(panel.match(/<LiveblocksProvider /g)?.length, 1);
  assert.equal(panel.match(/<RoomProvider\n/g)?.length, 1);
  assert.match(panel, /id=\{liveWhiteboardRoomId\(officeWhiteboardRoomId\(number\)\)\}/);
  assert.doesNotMatch(panel, /number === 1|number !== 1/, 'nothing in the live part is for board 1 only');
  // the copy on closing goes to the file of the board that was open
  assert.match(panel, /bridge\.officeBoardWrite\(number, data\)\.then\(\(\) => \{ savedRef\.current\(number, data\); \}, \(\) => undefined\);/);
  // the office opens one board at a time, a new panel for each board (and closing the panel leaves its room)
  const view = source('src/features/office/OfficeView.tsx').replace(/\r\n/g, '\n');
  assert.equal(view.match(/<OfficeWhiteboard\n/g)?.length, 1);
  assert.match(view, /<OfficeWhiteboard\n\s*key=\{board\.id\}\n\s*number=\{board\.number\}/);
  // the wall reads the file of every board on it, by number
  assert.match(view, /numbers\.map\(\(n\) => bridge\.officeBoardRead\(n\)\.then\(/);
  // the widget's shared tab is the same as before: its own room, its own start, no file read
  const modal = source('src/components/widgets/whiteboard/WhiteboardModal.tsx');
  assert.doesNotMatch(modal, /whiteboardRoomSeed|officeBoard/);
});

test('the key\'s comment says what it is: not a secret, but whoever has it can enter the room', () => {
  const config = source('src/liveblocks.config.ts');
  assert.doesNotMatch(config, /보안 문제 없음/);
  assert.match(config, /비밀 열쇠가 아닐 뿐/);
  assert.match(config, /export const LIVEBLOCKS_PUBLIC_KEY = 'pk_dev_/, 'the key itself is not changed');
});
