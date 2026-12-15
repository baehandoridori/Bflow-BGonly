import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  OFFICE_FIRST_WHITEBOARD_FILE, OFFICE_FIRST_WHITEBOARD_ROOM, OFFICE_MAX_BOARD_NUMBER, OFFICE_SNAPSHOT_FOLDER, OFFICE_SNAPSHOT_LIST_LIMIT, OFFICE_WHITEBOARD_REFUSAL,
  isOfficeBoardNumber, officeBoardNumber, officeBoardTitle, officeNextBoardNumber, officeSnapshotFileName, officeSnapshotOrder, officeSnapshotProblem,
  officeWhiteboardDataProblem, officeWhiteboardFileName, officeWhiteboardMode, officeWhiteboardRoomId, parseOfficeSnapshotName,
} from '../src/shared/officeBoards.ts';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import { createQuitFlushRegistry } from '../electron/rendererQuitFlush.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import {
  OFFICE_WALL_ITEM_SHAPES, OFFICE_WHITEBOARD_SIZES, officeWallItemAdd, officeWallItemRemove, officeWallItemShape, officeWhiteboardResize, officeWhiteboardSizeOf,
} from '../src/features/office/domain/officeRooms.ts';
import {
  OFFICE_BOARD_PREVIEW_KEY, clearPreviewOfficeSnapshots, listPreviewOfficeSnapshots, readPreviewOfficeBoard, readPreviewOfficeSnapshot, savePreviewOfficeSnapshot,
  writePreviewOfficeBoard,
} from '../src/mocks/officePreviewStore.ts';

// The boards on the office wall: which number a whiteboard has and what its room and its file are called (the first board is the
// shared whiteboard the app already has, by its own names), the three sizes, the files main keeps in the shared whiteboard folder
// and the archive of pictures beside them, and the mirror the preview keeps.

const here = new URL('..', import.meta.url);
const source = (path: string) => readFileSync(new URL(path, here), 'utf8');

test('a whiteboard\'s number is the number in its id; the first board keeps the names the app already uses', () => {
  assert.equal(officeBoardNumber('whiteboard-1'), 1);
  assert.equal(officeBoardNumber('whiteboard-12'), 12);
  assert.equal(officeBoardNumber('notice-2', 'notice'), 2);
  for (const id of ['whiteboard-0', 'whiteboard-100', 'whiteboard-01', 'whiteboard-x', 'whiteboard-', 'notice-1', 'whiteboard-1 ', '../whiteboard-1', 'whiteboard-1.5']) {
    assert.equal(officeBoardNumber(id), null, id);
  }
  assert.equal(isOfficeBoardNumber(OFFICE_MAX_BOARD_NUMBER), true);
  for (const bad of [0, 100, 1.5, -1, NaN, '1', null, undefined]) assert.equal(isOfficeBoardNumber(bad), false, String(bad));

  // board 1 is the shared whiteboard as it is: the same room to draw together in, the same file
  assert.equal(officeWhiteboardRoomId(1), 'bflow-whiteboard-shared');
  assert.equal(officeWhiteboardFileName(1), 'whiteboard-public.json');
  // and those two names are the ones the existing whiteboard and main really use
  assert.ok(source('src/components/widgets/whiteboard/WhiteboardModal.tsx').includes(`const ROOM_ID = '${OFFICE_FIRST_WHITEBOARD_ROOM}';`));
  assert.ok(source('electron/main.ts').includes(`const SHARED_WHITEBOARD_FILE = '${OFFICE_FIRST_WHITEBOARD_FILE}';`));
  // more boards: the number is added to both
  assert.equal(officeWhiteboardRoomId(2), 'bflow-whiteboard-shared-2');
  assert.equal(officeWhiteboardFileName(2), 'whiteboard-public-2.json');
  assert.equal(officeWhiteboardFileName(99), 'whiteboard-public-99.json');
  assert.equal(new Set(Array.from({ length: 99 }, (_, i) => officeWhiteboardFileName(i + 1))).size, 99, 'no two boards share a file');
  for (const bad of [0, 100, 1.5, NaN]) {
    assert.throws(() => officeWhiteboardFileName(bad));
    assert.throws(() => officeWhiteboardRoomId(bad));
  }
  assert.equal(officeBoardTitle('whiteboard', 1), '화이트보드');
  assert.equal(officeBoardTitle('whiteboard', 3), '화이트보드 3');
  assert.equal(officeBoardTitle('whiteboard', null), '화이트보드');
  assert.equal(officeBoardTitle('notice'), '공지 게시판');
  assert.equal(officeBoardTitle('calendar'), '일정표');
});

test('every board draws together in a run with the key (v1.164.0); without the key every board is shown only; the preview never joins the team\'s room', () => {
  const RELEASED = { preview: false, key: true }, NO_KEY = { preview: false, key: false };
  // with the key, not in the preview: every number draws together — board 1 as before, and from 2 on as well (before v1.164.0 they were saved only)
  for (const n of [1, 2, 7, 99]) assert.equal(officeWhiteboardMode(n, RELEASED), 'live', String(n));
  // without the key: every number is shown only — writing the file there would put one person's drawing over the picture the team drew together
  for (const n of [1, 2, 99]) assert.equal(officeWhiteboardMode(n, NO_KEY), 'view', String(n));
  // the preview (fake data) never joins a room: every number is saved to the preview's own store, key or no key
  for (const n of [1, 2, 99]) {
    assert.equal(officeWhiteboardMode(n, { preview: true, key: true }), 'file', String(n));
    assert.equal(officeWhiteboardMode(n, { preview: true, key: false }), 'file', String(n));
  }
  // a number that is not a board's opens no room (the file channel refuses it, so nothing is read or written)
  for (const bad of [0, 100, 1.5, NaN, -1]) assert.equal(officeWhiteboardMode(bad, RELEASED), 'file', String(bad));

  // the one place that reads the run and asks the rule: the office screen; the panel opens the board the way it is told
  const view = source('src/features/office/OfficeView.tsx');
  assert.equal(view.match(/officeWhiteboardMode\(/g)?.length, 1);
  assert.ok(view.includes('mode={officeWhiteboardMode(board.number, { preview: isExplicitPlaygroundPreviewMode() && !officeLiveInPreview(), key: !!LIVEBLOCKS_PUBLIC_KEY })}'));
  const panel = source('src/features/office/ui/OfficeWhiteboard.tsx');
  assert.doesNotMatch(panel, /officeWhiteboardMode\(|isExplicitPlaygroundPreviewMode|officeLiveInPreview|number === 1/, 'the panel decides nothing about the mode itself');
  assert.doesNotMatch(panel, /mode === 'live' && /);
});

test('the panel never writes the team\'s board from a run that cannot draw together, and writes nothing before the file was read', () => {
  const panel = source('src/features/office/ui/OfficeWhiteboard.tsx');
  // a board without the live key: shown, not drawn on — saving it would put one person's drawing over the team's picture
  assert.match(panel, /const live = mode === 'live';/);
  assert.match(panel, /const viewOnly = mode === 'view';/);
  assert.match(panel, /const loaded = !live && save !== 'loading' && save !== 'broken';\r?\n\s*const ready = loaded && !viewOnly;/);
  assert.match(panel, /<OfficeWhiteboardCanvas ref=\{canvasRef\} \{\.\.\.canvas\} readOnly=\{!ready\} \/>/);
  // the tools are locked the same way (nothing can be committed before the file was read; a live board from 2 on, before it joined its room)
  assert.match(panel, /const locked = live \? joining : !ready;/);
  // the timed save waits for 'ready'; the save on closing only happens when something was changed after the read
  assert.match(panel, /useEffect\(\(\) => \{\r?\n\s*if \(!ready\) return undefined;/);
  assert.match(panel, /\} else if \(dirtyRef\.current && saveRef\.current !== 'loading' && saveRef\.current !== 'broken'\) \{/);
  // a file that cannot be read or does not look like a whiteboard is never replaced by an empty board
  assert.match(panel, /if \(!data\) \{ setSave\('broken'\); return; \}/);
  // the room is the one the rule names (board 1 = the room the app already uses)
  assert.match(panel, /id=\{liveWhiteboardRoomId\(officeWhiteboardRoomId\(number\)\)\}/);
  // a development or preview run joins a room of its own ('-dev') — tests/officeWhiteboardLive.test.ts
});

test('a board that is saved only is also written before the app quits and when the pointer goes down outside the panel, not only 2.5 s after the last stroke', async () => {
  // found by the review before the release: a stroke drawn less than 2.5 s before 'update now', quitting from the tray or logging out
  // never reached the file.
  const panel = source('src/features/office/ui/OfficeWhiteboard.tsx').replace(/\r\n/g, '\n');
  // one rule for 'write now, if something is unwritten': never the live board, never before the file was read, never over a broken file
  assert.match(panel, /const flush = useCallback\(\(\): Promise<void> => \{\n\s*if \(live \|\| !dirtyRef\.current \|\| saveRef\.current === 'loading' \|\| saveRef\.current === 'broken'\) return Promise\.resolve\(\);\n\s*return write\(\)\.then\(\(\) => setSave\('saved'\), \(\) => setSave\('error'\)\);\n\s*\}, \[live, write\]\);/);
  // the timed save goes through it too — what was already written early is not written a second time 2.5 s later
  assert.ok(panel.includes('const timer = window.setTimeout(() => { void flush(); }, SAVE_DELAY_MS);'));
  assert.equal(panel.match(/SAVE_DELAY_MS\)/g)?.length, 1);

  const hook = panel.slice(panel.indexOf('const offQuit = '), panel.indexOf('// ── 닫힐 때'));
  assert.match(panel, /useEffect\(\(\) => \{\n\s*if \(live\) return undefined;\n\s*const offQuit = /, 'only a board that is saved to a file');
  // quitting ('update now' too): registered on the channel main waits on before it quits, and taken off when the panel closes
  assert.ok(hook.includes('const offQuit = bridge.onBeforeQuitFlush?.(() => flush());'));
  // logging out: the panel is taken down after main's session has ended, and the write on closing is refused then — so it is written
  // the moment the pointer goes down outside the panel (the user menu is outside it; Tab stays inside the panel)
  assert.ok(hook.includes("if (!(event.target as HTMLElement | null)?.closest?.('.office-panel')) void flush();"));
  assert.ok(hook.includes("document.addEventListener('pointerdown', onDown, true);"), 'in the capture phase: before anything can stop it');
  assert.match(hook, /return \(\) => \{\n\s*offQuit\?\.\(\);\n\s*document\.removeEventListener\('pointerdown', onDown, true\);\n\s*\};\n\s*\}, \[bridge, live, flush\]\);/);
  // what that relies on: the panel's own element carries the class, the user menu ends main's session before the screen changes,
  // and main checks the session once, when a write arrives — a write that arrived before the logout is finished
  assert.match(source('src/features/office/ui/OfficeBoardPanel.tsx'), /className=\{`office-panel office-panel--\$\{size\}`\} role="dialog"/);
  assert.match(source('src/components/auth/UserMenu.tsx'), /await logout\(\);\r?\n\s*setCurrentUser\(null\);/);
  assert.ok(source('electron/officeBoardFiles.ts').includes("deps.ipc.handle('office-board:write', async (_event, board, data, requestEpoch) => { check(requestEpoch); await deps.files.write(board, data); });"));

  // the channel itself (the same registry the app's preload uses): quitting waits for the write, a failed write does not hold it up,
  // and a panel that has closed is no longer asked
  const registry = createQuitFlushRegistry();
  let asked = 0, finish: () => void = () => undefined;
  const off = registry.add(() => { asked += 1; return new Promise<void>((done) => { finish = done; }); });
  const offFailing = registry.add(() => Promise.reject(new Error('the shared drive is away')));
  let quit = false;
  const run = registry.run().then(() => { quit = true; });
  await new Promise((done) => setImmediate(done));
  assert.deepEqual([asked, quit], [1, false], 'still writing: the app waits');
  finish();
  await run;
  assert.equal(quit, true);
  off(); offFailing();
  await registry.run();
  assert.equal(asked, 1, 'taken off');

  // the preview's pretend bridge has the channel as well (it gives back the function that takes the listener off), so the panel opens there
  const mock = source('src/mocks/devElectronAPI.ts');
  assert.match(mock, /const noop = \(\) => \(\) => \{\};/);
  assert.match(mock, /\bonBeforeQuitFlush: noop,/);
  assert.match(source('src/types/index.ts'), /onBeforeQuitFlush\?: \(callback: \(\) => Promise<void> \| void\) => \(\) => void;/);
});

test('a new whiteboard takes the lowest free number, so board 1 comes back as board 1', () => {
  assert.equal(officeNextBoardNumber([]), 1);
  assert.equal(officeNextBoardNumber(['whiteboard-1', 'notice-1', 'whiteboard-2']), 3);
  assert.equal(officeNextBoardNumber(['whiteboard-2', 'whiteboard-4']), 1);
  assert.equal(officeNextBoardNumber(['whiteboard-1', 'whiteboard-3']), 2);
  assert.equal(officeNextBoardNumber(Array.from({ length: 99 }, (_, i) => `whiteboard-${i + 1}`)), null);

  const start: OfficeDeco = { layout: { ...DEFAULT_OFFICE_LAYOUT, wallItems: [], props: [] }, mySeat: null };
  const spot = (from: number, width: number) => ({ side: 'N' as const, line: 0, from, to: from + width });
  const one = officeWallItemAdd(start, 'whiteboard', spot(0, 3.5), 'small');
  const two = officeWallItemAdd(one.deco, 'whiteboard', spot(4, 5));
  const three = officeWallItemAdd(two.deco, 'whiteboard', spot(9, 7), 'large');
  assert.deepEqual([one.id, two.id, three.id], ['whiteboard-1', 'whiteboard-2', 'whiteboard-3']);
  // the height follows the chosen size; without one it is the normal size (5 wide, 2.2 tall)
  const heights = three.deco.layout.wallItems.map((item) => [item.to - item.from, item.y0, item.y1]);
  assert.deepEqual(heights, [[3.5, 0.9, 2.6], [5, 0.6, 2.8], [7, 0.4, 2.9]]);
  assert.equal(OFFICE_WHITEBOARD_SIZES.normal.width, 5);
  assert.ok(Math.abs(OFFICE_WHITEBOARD_SIZES.normal.y1 - OFFICE_WHITEBOARD_SIZES.normal.y0 - 2.2) < 1e-9);
  assert.deepEqual(officeWallItemShape('whiteboard'), OFFICE_WHITEBOARD_SIZES.normal);
  assert.equal(OFFICE_WALL_ITEM_SHAPES.whiteboard.width, OFFICE_WHITEBOARD_SIZES.normal.width);
  assert.equal(officeWallItemShape('notice', 'large'), OFFICE_WALL_ITEM_SHAPES.notice, 'only the whiteboard has sizes');
  // board 1 taken off and another one put up: it is board 1 again; then the next free number
  const without = officeWallItemRemove(three.deco, 'whiteboard-1');
  const again = officeWallItemAdd(without, 'whiteboard', spot(0, 3.5), 'small');
  assert.equal(again.id, 'whiteboard-1');
  assert.equal(officeWallItemAdd(officeWallItemRemove(again.deco, 'whiteboard-2'), 'whiteboard', spot(4, 5)).id, 'whiteboard-2');
  // other kinds keep counting up past the largest number
  const notices = officeWallItemAdd(officeWallItemAdd(start, 'notice', spot(0, 2)).deco, 'notice', spot(3, 2));
  assert.equal(officeWallItemAdd(officeWallItemRemove(notices.deco, 'notice-1'), 'notice', spot(6, 2)).id, 'notice-3');
});

test('the three sizes: the first room\'s board is the normal one, and a board on the wall can be made smaller or larger where it fits', () => {
  const first = DEFAULT_OFFICE_LAYOUT.wallItems.find((item) => item.id === 'whiteboard-1')!;
  assert.deepEqual([first.to - first.from, first.y0, first.y1], [5, 0.6, 2.8]);
  assert.equal(officeWhiteboardSizeOf(first), 'normal');
  assert.equal(officeWhiteboardSizeOf({ from: 5.2, to: 8.8 }), 'small', 'the board of a layout saved before this size existed');
  assert.equal(officeWhiteboardSizeOf({ from: 0, to: 7 }), 'large');

  const start: OfficeDeco = { layout: { ...DEFAULT_OFFICE_LAYOUT, props: [] }, mySeat: null }, grid = buildOfficeGrid(start.layout);
  const small = officeWhiteboardResize(grid, start, 'whiteboard-1', 'small')!;
  const made = small.layout.wallItems.find((item) => item.id === 'whiteboard-1')!;
  assert.deepEqual([made.from, made.to, made.y0, made.y1], [6, 9.5, 0.9, 2.6], 'about its middle, on the half-cell step');
  assert.equal(officeWhiteboardResize(grid, start, 'whiteboard-1', 'normal'), start, 'already that size');
  assert.equal(officeWhiteboardResize(grid, start, 'whiteboard-1', 'large'), null, 'the notice board is in the way');
  assert.equal(officeWhiteboardResize(grid, start, 'notice-1', 'small'), null, 'not a whiteboard');
  assert.equal(officeWhiteboardResize(grid, start, 'nothing', 'small'), null);
  // with its neighbours gone the large one fits, pulled inside the wall
  const alone: OfficeDeco = { layout: { ...start.layout, wallItems: [{ ...first, from: 10.5, to: 15.5 }] }, mySeat: null };
  const large = officeWhiteboardResize(buildOfficeGrid(alone.layout), alone, 'whiteboard-1', 'large')!.layout.wallItems[0];
  assert.deepEqual([large.from, large.to], [9, 16]);
});

test('the decorating store: the size is chosen before a whiteboard goes up, and changed afterwards as one undo step', () => {
  const saved: OfficeDeco[] = [];
  const store = new OfficeDecoStore({ initial: { layout: { ...DEFAULT_OFFICE_LAYOUT, wallItems: [], props: [] }, mySeat: null }, canEdit: true, onCommit: (deco) => { saved.push(deco); } });
  store.chooseWallSize('large');
  assert.equal(store.getState().edit.wallSize, 'normal', 'nothing happens outside decorating');
  store.setOn(true); store.setTool('wall'); store.chooseWall('whiteboard');
  store.pointerMove({ x: 4, z: 0.3 });
  assert.deepEqual([store.getWallTarget()!.from, store.getWallTarget()!.to, store.getWallTarget()!.y1], [1.5, 6.5, 2.8]);
  store.chooseWallSize('small');
  assert.deepEqual([store.getWallTarget()!.from, store.getWallTarget()!.to, store.getWallTarget()!.y1], [2.5, 6, 2.6]);
  assert.equal(saved.length, 0, 'choosing a size for the next board is not an edit');
  store.pointerDown({ x: 4, z: 0.3 }); store.pointerUp();
  const board = () => store.getState().deco.layout.wallItems.find((item) => item.kind === 'whiteboard')!;
  assert.deepEqual([board().id, board().from, board().to], ['whiteboard-1', 2.5, 6]);
  // pick the board on the wall and make it large
  store.chooseWall('');
  store.pointerDown({ x: 4, z: 0.3 }); store.pointerUp();
  assert.equal(store.getState().edit.wallId, 'whiteboard-1');
  store.chooseWallSize('large');
  assert.deepEqual([board().from, board().to, board().y0, board().y1], [1, 8, 0.4, 2.9]);
  assert.equal(saved.length, 2);
  store.chooseWallSize('large');
  assert.equal(saved.length, 2, 'already large');
  store.undo();
  assert.deepEqual([board().from, board().to], [2.5, 6]);
});

test('the file of a board must look like a whiteboard and stay within the size limit', () => {
  const data = { version: 1, layers: [{ id: 'layer-1', name: '레이어 1', visible: true, order: 0 }], strokes: [{ id: 's', points: [{ x: 1, y: 2 }] }], canvasWidth: 1920, canvasHeight: 1080, lastModified: 1 };
  assert.equal(officeWhiteboardDataProblem(data), null);
  assert.equal(officeWhiteboardDataProblem({ ...data, strokes: [] }), null);
  for (const bad of [null, [], 'x', { ...data, version: 2 }, { ...data, layers: null }, { ...data, strokes: {} }, { ...data, strokes: [{ id: 's' }] }, { ...data, layers: ['layer-1'] }]) {
    assert.equal(officeWhiteboardDataProblem(bad), OFFICE_WHITEBOARD_REFUSAL.shape);
  }
  const huge = { ...data, strokes: [{ id: 's', points: [], pad: 'x'.repeat(20_000_001) }] };
  assert.equal(officeWhiteboardDataProblem(huge), OFFICE_WHITEBOARD_REFUSAL.size);
});

test('archive names: board, day and time; anything else is not an archive picture', () => {
  const when = new Date(2026, 11, 11, 3, 5, 9);
  assert.equal(officeSnapshotFileName(1, when), 'board-1-20261211-030509.png');
  assert.equal(officeSnapshotFileName(12, when, 3), 'board-12-20261211-030509-3.png');
  assert.throws(() => officeSnapshotFileName(0, when));
  assert.deepEqual(parseOfficeSnapshotName('board-1-20261211-030509.png'), { name: 'board-1-20261211-030509.png', board: 1, at: '2026-12-11 03:05:09' });
  assert.equal(parseOfficeSnapshotName('board-12-20261211-030509-3.png')?.board, 12);
  for (const bad of ['board-0-20261211-030509.png', 'board-1-20261311-030509.png', 'board-1-20261211-250509.png', 'board-1-20261211-030509.jpg', '../board-1-20261211-030509.png',
    'board-1-20261211-030509.png/..', 'board-1-20261211-030509-1.png', 'board-1-20261211-030509-100.png', 'x', '', null, 3]) {
    assert.equal(parseOfficeSnapshotName(bad), null, String(bad));
  }
  const names = ['board-1-20261211-030509.png', 'board-2-20261212-000000.png', 'board-1-20261211-030509-2.png', 'board-1-20251231-235959.png'];
  assert.deepEqual(names.map((name) => parseOfficeSnapshotName(name)!).sort(officeSnapshotOrder).map((info) => info.name),
    ['board-2-20261212-000000.png', 'board-1-20261211-030509-2.png', 'board-1-20261211-030509.png', 'board-1-20251231-235959.png'],
    'the most recent first; within one second the one saved later first');
});

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

test('only a PNG goes into the archive', () => {
  assert.equal(officeSnapshotProblem(PNG), null);
  assert.ok(officeSnapshotProblem(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9])));
  assert.ok(officeSnapshotProblem(new Uint8Array(0)));
  assert.ok(officeSnapshotProblem('png'));
  assert.ok(officeSnapshotProblem(null));
});

let nonce = 0;
async function load(entry: string) {
  const result = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', write: false });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}#${nonce++}`);
}
const board = (strokes: unknown[] = []) => ({ version: 1, layers: [{ id: 'layer-1', name: '레이어 1', visible: true, order: 0 }], strokes, canvasWidth: 1920, canvasHeight: 1080, lastModified: 5 });

test('main keeps one file per board in the shared whiteboard folder, and the archive beside them', async () => {
  const { createOfficeBoardFiles } = await load('electron/officeBoardFiles.ts') as typeof import('../electron/officeBoardFiles.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-board-'));
  try {
    let clock = new Date(2026, 11, 11, 3, 5, 9);
    const files = createOfficeBoardFiles(() => folder, undefined, () => clock);
    assert.equal(await files.read(1), null, 'nothing saved yet');
    await files.write(1, board([{ id: 'a', points: [{ x: 1, y: 1 }] }]));
    await files.write(2, board());
    assert.deepEqual(readdirSync(folder).sort(), ['whiteboard-public-2.json', 'whiteboard-public.json'], 'board 1 is the existing shared file; no temporary file is left');
    assert.deepEqual(await files.read(1), board([{ id: 'a', points: [{ x: 1, y: 1 }] }]));
    assert.deepEqual(JSON.parse(readFileSync(join(folder, 'whiteboard-public-2.json'), 'utf8')), board());
    // two saves in a row: the later one stays
    const first = files.write(2, board([{ id: 'b', points: [] }])), second = files.write(2, board([{ id: 'c', points: [] }]));
    await Promise.all([first, second]);
    assert.deepEqual((await files.read(2) as ReturnType<typeof board>).strokes, [{ id: 'c', points: [] }]);
    // refused: a number that is not a board, a value that is not a whiteboard — and nothing is written
    await assert.rejects(() => files.write(0, board()));
    await assert.rejects(() => files.write('../x', board()));
    await assert.rejects(() => files.read(100));
    await assert.rejects(() => files.write(3, { version: 1 }), new RegExp(OFFICE_WHITEBOARD_REFUSAL.shape));
    assert.equal(existsSync(join(folder, 'whiteboard-public-3.json')), false);
    // a broken file is an error, not an empty board (so that it is not written over)
    writeFileSync(join(folder, 'whiteboard-public-4.json'), '{ broken');
    await assert.rejects(() => files.read(4));

    // the archive: nothing yet, then pictures, the most recent first; the same second does not overwrite
    assert.deepEqual(await files.listSnapshots(), []);
    const a = await files.saveSnapshot(1, PNG), b = await files.saveSnapshot(1, PNG);
    assert.deepEqual([a.name, b.name], ['board-1-20261211-030509.png', 'board-1-20261211-030509-2.png']);
    clock = new Date(2026, 11, 11, 3, 6, 0);
    const c = await files.saveSnapshot(2, PNG);
    assert.deepEqual((await files.listSnapshots()).map((info) => info.name), [c.name, b.name, a.name]);
    assert.equal(c.name, 'board-2-20261211-030600.png');
    assert.deepEqual(readdirSync(join(folder, OFFICE_SNAPSHOT_FOLDER)).sort(), [a.name, b.name, c.name].sort());
    assert.deepEqual(Array.from(await files.readSnapshot(a.name)), Array.from(PNG));
    // other files in that folder are not listed and cannot be read through it; neither can a path out of it
    writeFileSync(join(folder, OFFICE_SNAPSHOT_FOLDER, 'notes.txt'), 'x');
    writeFileSync(join(folder, 'secret.png'), PNG);
    assert.equal((await files.listSnapshots()).length, 3);
    await assert.rejects(() => files.readSnapshot('notes.txt'));
    await assert.rejects(() => files.readSnapshot('../secret.png'));
    await assert.rejects(() => files.readSnapshot('board-1-20991231-000000.png'), 'a well-formed name that is not there');
    await assert.rejects(() => files.saveSnapshot(1, Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8])), 'not a PNG');
    await assert.rejects(() => files.saveSnapshot(0, PNG));
    // the list is capped
    mkdirSync(join(folder, OFFICE_SNAPSHOT_FOLDER), { recursive: true });
    for (let i = 0; i < OFFICE_SNAPSHOT_LIST_LIMIT + 5; i++) writeFileSync(join(folder, OFFICE_SNAPSHOT_FOLDER, officeSnapshotFileName(3, new Date(2027, 0, 1, 0, i % 60, Math.floor(i / 60)))), PNG);
    assert.equal((await files.listSnapshots()).length, OFFICE_SNAPSHOT_LIST_LIMIT);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('the copy a live board leaves on closing goes to its own file, for any number 1–99 (v1.164.0: every board draws together)', async () => {
  const { createOfficeBoardFiles } = await load('electron/officeBoardFiles.ts') as typeof import('../electron/officeBoardFiles.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-board-copy-'));
  try {
    const files = createOfficeBoardFiles(() => folder);
    for (const n of [1, 2, 99]) await files.write(n, board([{ id: `s${n}`, points: [{ x: n, y: n }] }]));
    assert.deepEqual(readdirSync(folder).sort(), ['whiteboard-public-2.json', 'whiteboard-public-99.json', 'whiteboard-public.json']);
    for (const n of [1, 2, 99]) assert.deepEqual((await files.read(n) as ReturnType<typeof board>).strokes, [{ id: `s${n}`, points: [{ x: n, y: n }] }], String(n));
    // still only board numbers: no 0 or 100, no text, no path — and nothing is written for them
    for (const bad of [0, 100, '2', '99', 2.5, '../whiteboard-public-2', null]) await assert.rejects(() => files.write(bad, board()), String(bad));
    assert.equal(readdirSync(folder).length, 3);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  // the panel writes the copy with the number of the board that was open, through the one channel that takes any board number
  assert.match(source('src/features/office/ui/OfficeWhiteboard.tsx'), /bridge\.officeBoardWrite\(number, data\)\.then\(\(\) => \{ savedRef\.current\(number, data\); \}, \(\) => undefined\);/);
});

test('a save never touches another writer\'s temporary file, and a failed save leaves none of its own', async () => {
  const { createOfficeBoardFiles } = await load('electron/officeBoardFiles.ts') as typeof import('../electron/officeBoardFiles.ts');
  const fsp = await import('node:fs/promises');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-board-t-'));
  try {
    // the existing whiteboard saves board 1 through 'whiteboard-public.json.tmp' — as if it were in the middle of a save
    writeFileSync(join(folder, 'whiteboard-public.json.tmp'), 'half written by the other save');
    const temps: string[] = [];
    const spy = { ...fsp, writeFile: ((file: string, ...rest: unknown[]) => { temps.push(String(file)); return (fsp.writeFile as (...args: unknown[]) => Promise<void>)(file, ...rest); }) as typeof fsp.writeFile };
    const files = createOfficeBoardFiles(() => folder, spy);
    await files.write(1, board([{ id: 'a', points: [] }]));
    await files.write(1, board([{ id: 'b', points: [] }]));
    assert.equal(readFileSync(join(folder, 'whiteboard-public.json.tmp'), 'utf8'), 'half written by the other save');
    assert.deepEqual(readdirSync(folder).sort(), ['whiteboard-public.json', 'whiteboard-public.json.tmp']);
    assert.equal(temps.length, 2);
    assert.notEqual(temps[0], temps[1], 'a new temporary name for every save');
    for (const temp of temps) assert.match(temp, /whiteboard-public\.json\.office-\d+-[0-9a-z]+-\d+\.tmp$/);
    // the rename fails (the file is held by another program): the save is refused and its temporary file is removed
    const stuck = createOfficeBoardFiles(() => folder, { ...fsp, rename: async () => { throw Object.assign(new Error('busy'), { code: 'EBUSY' }); } });
    await assert.rejects(() => stuck.write(2, board()), /busy/);
    assert.deepEqual(readdirSync(folder).sort(), ['whiteboard-public.json', 'whiteboard-public.json.tmp']);
    assert.deepEqual((await files.read(1) as ReturnType<typeof board>).strokes, [{ id: 'b', points: [] }], 'the board saved before is untouched');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('reopening a board waits for the save that closing it started', async () => {
  const { createOfficeBoardFiles } = await load('electron/officeBoardFiles.ts') as typeof import('../electron/officeBoardFiles.ts');
  const fsp = await import('node:fs/promises');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-board-r-'));
  try {
    // a slow shared drive: the save's last step waits until we let it go
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let slow = false;
    const files = createOfficeBoardFiles(() => folder, { ...fsp, rename: async (from, to) => { if (slow) await gate; return fsp.rename(from, to); } });
    await files.write(2, board([{ id: 'old', points: [] }]));
    slow = true;
    const saving = files.write(2, board([{ id: 'old', points: [] }, { id: 'new', points: [] }]));
    let answered = false;
    const reading = files.read(2).then((value) => { answered = true; return value as ReturnType<typeof board>; });
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(answered, false, 'the read waits behind the save');
    release();
    await saving;
    assert.deepEqual((await reading).strokes.map((stroke) => stroke.id), ['old', 'new'], 'and sees what was just saved');
    // a failed save does not hold later reads back
    slow = false;
    const stuck = createOfficeBoardFiles(() => folder, { ...fsp, rename: async () => { throw new Error('busy'); } });
    const failed = stuck.write(2, board());
    const after = stuck.read(2);
    await assert.rejects(() => failed, /busy/);
    assert.equal(((await after) as ReturnType<typeof board>).strokes.length, 2);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('the folder is asked for each time, so a shared drive that connects later is used from then on', async () => {
  const { createOfficeBoardFiles } = await load('electron/officeBoardFiles.ts') as typeof import('../electron/officeBoardFiles.ts');
  const one = mkdtempSync(join(tmpdir(), 'bflow-office-board-a-')), two = mkdtempSync(join(tmpdir(), 'bflow-office-board-b-'));
  try {
    let folder = one;
    const files = createOfficeBoardFiles(() => folder);
    await files.write(2, board());
    folder = two;
    assert.equal(await files.read(2), null);
    await files.write(2, board([{ id: 'x', points: [] }]));
    assert.deepEqual(readdirSync(two), ['whiteboard-public-2.json']);
  } finally {
    rmSync(one, { recursive: true, force: true }); rmSync(two, { recursive: true, force: true });
  }
});

test('while the shared drive is away, boards from the second on are neither read nor written; board 1 goes on as before', async () => {
  const { createOfficeBoardFiles } = await load('electron/officeBoardFiles.ts') as typeof import('../electron/officeBoardFiles.ts');
  const shared = mkdtempSync(join(tmpdir(), 'bflow-office-board-s-')), local = mkdtempSync(join(tmpdir(), 'bflow-office-board-l-'));
  try {
    let folder = shared;
    const files = createOfficeBoardFiles(() => folder, undefined, undefined, (asked) => asked === shared);
    await files.write(2, board([{ id: 'team', points: [] }]));
    // the drive goes away: main now names a folder on this PC
    folder = local;
    const away = /공유 폴더에 닿지 않아요\. 구글 드라이브가 켜졌는지 확인한 뒤 보드를 다시 열어 주세요\./;
    await assert.rejects(() => files.read(2), away);
    await assert.rejects(() => files.write(2, board()), away);
    await assert.rejects(() => files.read(99), away);
    await assert.rejects(() => files.saveSnapshot(2, PNG), away, 'nor is its picture kept where the team will never see it');
    assert.deepEqual(readdirSync(local), [], 'nothing of board 2 was put on this PC');
    await assert.rejects(() => files.read(0), /보드 번호/, 'a number that is not a board is still refused as that');
    // board 1 is the shared whiteboard the app already has: as before, it uses whichever folder main names
    assert.equal(await files.read(1), null);
    await files.write(1, board([{ id: 'mine', points: [] }]));
    assert.deepEqual((await files.read(1) as ReturnType<typeof board>).strokes, [{ id: 'mine', points: [] }]);
    const kept = await files.saveSnapshot(1, PNG);
    assert.deepEqual((await files.listSnapshots()).map((info) => info.name), [kept.name]);
    assert.deepEqual(readdirSync(local).sort(), [OFFICE_SNAPSHOT_FOLDER, 'whiteboard-public.json'].sort());
    // the drive is back: board 2 is the team's picture — no empty board was written over it — and it is read and written again
    folder = shared;
    assert.deepEqual((await files.read(2) as ReturnType<typeof board>).strokes, [{ id: 'team', points: [] }]);
    await files.write(2, board([{ id: 'team', points: [] }, { id: 'more', points: [] }]));
    assert.equal((await files.read(2) as ReturnType<typeof board>).strokes.length, 2);
    assert.equal((await files.saveSnapshot(2, PNG)).board, 2);
  } finally {
    rmSync(shared, { recursive: true, force: true }); rmSync(local, { recursive: true, force: true });
  }
  // main: 'shared' is exactly the folder its picker returns when the shared drive is there
  const main = source('electron/main.ts');
  assert.match(main, /function getSharedWhiteboardDir\(\): string \{\r?\n\s*if \(fs\.existsSync\(SHARED_DRIVE_BASE\)\) return SHARED_DRIVE_BASE;\r?\n\s*return path\.join\(getDataPath\(\), 'shared-whiteboard'\);/);
  assert.match(main, /createOfficeBoardFiles\(getSharedWhiteboardDir, undefined, undefined, \(folder\) => folder === SHARED_DRIVE_BASE\)/);
});

test('a board\'s file is written without indentation, and a file written with it before is still read', async () => {
  const { createOfficeBoardFiles } = await load('electron/officeBoardFiles.ts') as typeof import('../electron/officeBoardFiles.ts');
  const folder = mkdtempSync(join(tmpdir(), 'bflow-office-board-i-'));
  try {
    const files = createOfficeBoardFiles(() => folder);
    const drawn = board([{ id: 'a', points: [{ x: 1, y: 2 }, { x: 3, y: 4 }] }]);
    await files.write(2, drawn);
    assert.equal(readFileSync(join(folder, 'whiteboard-public-2.json'), 'utf8'), JSON.stringify(drawn));
    writeFileSync(join(folder, 'whiteboard-public-3.json'), JSON.stringify(drawn, null, 2));
    assert.deepEqual(await files.read(3), drawn);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('the five channels answer only the signed-in session they were asked in', async () => {
  const { registerOfficeBoardIpc } = await load('electron/officeBoardFiles.ts') as typeof import('../electron/officeBoardFiles.ts');
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>();
  const calls: unknown[][] = [];
  let session: { userId: string; epoch: number } | null = { userId: 'u1', epoch: 7 };
  registerOfficeBoardIpc({
    ipc: { handle: (channel, handler) => { handlers.set(channel, handler); } },
    getSessionOriginOrThrow: () => { if (!session) throw new Error('로그인이 필요합니다.'); return session; },
    files: {
      read: async (n) => { calls.push(['read', n]); return null; },
      write: async (n, data) => { calls.push(['write', n, data]); },
      saveSnapshot: async (n) => { calls.push(['save', n]); return { name: 'board-1-20261211-030509.png', board: 1, at: '2026-12-11 03:05:09' }; },
      listSnapshots: async () => { calls.push(['list']); return []; },
      readSnapshot: async (name) => { calls.push(['open', name]); return PNG; },
    },
  });
  assert.deepEqual([...handlers.keys()].sort(), ['office-board:read', 'office-board:snapshot-list', 'office-board:snapshot-read', 'office-board:snapshot-save', 'office-board:write']);
  const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!(null, ...args);
  assert.equal(await call('office-board:read', 2, 7), null);
  await call('office-board:write', 2, board(), 7);
  await call('office-board:snapshot-save', 1, PNG, 7);
  await call('office-board:snapshot-list', 7);
  await call('office-board:snapshot-read', 'board-1-20261211-030509.png', 7);
  assert.deepEqual(calls.map((entry) => entry[0]), ['read', 'write', 'save', 'list', 'open']);
  // a request from before the account changed, a request without the session number, and no session at all
  calls.length = 0;
  for (const epoch of [6, undefined, '7']) {
    await assert.rejects(() => call('office-board:read', 2, epoch));
    await assert.rejects(() => call('office-board:write', 2, board(), epoch));
    await assert.rejects(() => call('office-board:snapshot-save', 1, PNG, epoch));
    await assert.rejects(() => call('office-board:snapshot-list', epoch));
    await assert.rejects(() => call('office-board:snapshot-read', 'board-1-20261211-030509.png', epoch));
  }
  session = null;
  await assert.rejects(() => call('office-board:read', 2, 7));
  assert.deepEqual(calls, []);
  // preload sends the session number with every call
  const preload = source('electron/preload.ts');
  for (const channel of handlers.keys()) assert.match(preload, new RegExp(`invoke\\('${channel}',[^)]*canonicalSessionEpoch\\)|invoke\\('${channel}', canonicalSessionEpoch\\)`), channel);
});

test('the preview keeps the same boards by the same rules: a value per board, the archive in the tab\'s memory', () => {
  const stored = new Map<string, string>();
  const storage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => { stored.set(key, value); }, removeItem: (key: string) => { stored.delete(key); } };
  assert.equal(readPreviewOfficeBoard(storage, 1), null);
  writePreviewOfficeBoard(storage, 1, board([{ id: 'a', points: [] }]));
  writePreviewOfficeBoard(storage, 2, board());
  assert.deepEqual([...stored.keys()].sort(), [`${OFFICE_BOARD_PREVIEW_KEY}1`, `${OFFICE_BOARD_PREVIEW_KEY}2`]);
  assert.deepEqual(readPreviewOfficeBoard(storage, 1), board([{ id: 'a', points: [] }]));
  assert.throws(() => writePreviewOfficeBoard(storage, 0, board()));
  assert.throws(() => writePreviewOfficeBoard(storage, 3, { version: 1 }), new RegExp(OFFICE_WHITEBOARD_REFUSAL.shape));
  assert.throws(() => readPreviewOfficeBoard(storage, 'x'));
  stored.set(`${OFFICE_BOARD_PREVIEW_KEY}4`, '{ broken');
  assert.throws(() => readPreviewOfficeBoard(storage, 4));

  clearPreviewOfficeSnapshots();
  const when = new Date(2026, 11, 11, 3, 5, 9);
  const a = savePreviewOfficeSnapshot(1, PNG, when), b = savePreviewOfficeSnapshot(1, PNG, when), c = savePreviewOfficeSnapshot(2, PNG, new Date(2026, 11, 12));
  assert.deepEqual([a.name, b.name], ['board-1-20261211-030509.png', 'board-1-20261211-030509-2.png']);
  assert.equal(listPreviewOfficeSnapshots()[0].name, c.name);
  assert.equal(listPreviewOfficeSnapshots().length, 3);
  assert.deepEqual(Array.from(readPreviewOfficeSnapshot(a.name)), Array.from(PNG));
  assert.throws(() => readPreviewOfficeSnapshot('board-9-20261211-030509.png'));
  assert.throws(() => savePreviewOfficeSnapshot(1, Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]), when));
  clearPreviewOfficeSnapshots();
  assert.deepEqual(listPreviewOfficeSnapshots(), []);
});
