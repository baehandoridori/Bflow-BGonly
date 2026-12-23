import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeWallItem } from '../src/shared/officeLayout.ts';
import { officeBuildMonth, officeCalendarNeedsLoad, officeMonthOf, officeMonthRange, officeSharedEvents, officeTodayKey } from '../src/features/office/domain/officeCalendar.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { isOfficeTextEntry, isOfficeTypingTarget } from '../src/features/office/domain/officeInput.ts';
import {
  OFFICE_BOARD_REACH, OFFICE_QUICK_TARGETS, OFFICE_VENT_REACH, officeActKey, officeBoardAimed, officeBoardInReach, officeFAction, officeFPrompt, officeNearerOnWall,
  officeNumberKey, officePlayNoteText, officeQuickBoard, officeQuickTarget, officeVentAimed, officeVentInReach, officeVentName,
} from '../src/features/office/domain/officeInteract.ts';
import type { OfficeFState } from '../src/features/office/domain/officeInteract.ts';

// What F does, in order; which board F and the mouse reach; the number keys; and the month the wall calendar shows.

const idle: OfficeFState = { open: null, holding: null, seated: false, seatIsMine: false, facing: 'D', board: null, vent: null, person: null, nearMySeat: false };
const f = (patch: Partial<OfficeFState>) => officeFAction({ ...idle, ...patch });

test('사무실 옵션을 열 때 이동과 달리기를 해제하고 뒤의 가구에 F를 전달하지 않는다', () => {
  const view = readFileSync(new URL('../src/features/office/OfficeView.tsx', import.meta.url), 'utf8');
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  const dialog = readFileSync(new URL('../src/features/office/ui/OfficeOptions.tsx', import.meta.url), 'utf8');
  // W + Shift를 누른 채 톱니바퀴를 누르면 키를 놓기 전부터 대화창이 입력을 소유한다.
  assert.ok(/const openType = optionsOpen \? 'options' : open\?\.type \?\? null;[\s\S]*?setOpen\(openType\)/.test(view));
  assert.ok(/setOpen\(open: OfficeOpenKind[^]*?this\.open = open;\s*(?:\/\/[^\n]*\n\s*)?this\.dropKeys\(\);/.test(stage));
  assert.ok(/private dropKeys\(\): void \{\s*this\.keys\.clear\(\);\s*this\.running = false;/.test(stage));
  assert.ok(!dialog.includes('onKeyUp='), '옵션 안에서 키를 놓아도 무대가 해제 이벤트를 받는다');
  assert.equal(f({ open: 'options', board: 'whiteboard-1' }), null);
});

test('F, in order: close what is open, let go or throw, the desk screen or standing up, a person or a board, then the seat', () => {
  // everything at once: each step is taken away in turn and the next one shows
  const all: Partial<OfficeFState> = { open: 'board', holding: 'carry', seated: true, seatIsMine: true, board: 'whiteboard-1', person: 'u2', nearMySeat: true };
  assert.deepEqual(f(all), { type: 'close' });
  assert.deepEqual(f({ ...all, open: null }), { type: 'throw' });
  assert.deepEqual(f({ ...all, open: null, holding: 'hand' }), { type: 'release' });
  assert.deepEqual(f({ ...all, open: null, holding: null }), { type: 'desk' }, 'seated at my own desk: my desk screen');
  assert.deepEqual(f({ ...all, open: null, holding: null, seatIsMine: false }), { type: 'stand' }, 'seated on a chair that is not mine: stand up');
  assert.deepEqual(f({ ...all, open: null, holding: null, seated: false }), { type: 'person', id: 'u2' });
  assert.deepEqual(f({ ...all, open: null, holding: null, seated: false, person: null }), { type: 'board', id: 'whiteboard-1' });
  assert.deepEqual(f({ nearMySeat: true }), { type: 'sit' });
  assert.equal(f({}), null);
});

test('a person and a board both in reach: the one I am facing wins — the board only when I face the wall', () => {
  const both = { board: 'whiteboard-1', person: 'u2' };
  assert.deepEqual(f({ ...both, facing: 'U' }), { type: 'board', id: 'whiteboard-1' });
  for (const facing of ['D', 'L', 'R'] as const) assert.deepEqual(f({ ...both, facing }), { type: 'person', id: 'u2' }, facing);
  // phase 1 has nobody else: the board opens whichever way I face
  for (const facing of ['D', 'U', 'L', 'R'] as const) assert.deepEqual(f({ board: 'notice-1', facing }), { type: 'board', id: 'notice-1' }, facing);
  // a board in reach comes before sitting down
  assert.deepEqual(f({ board: 'calendar-1', nearMySeat: true }), { type: 'board', id: 'calendar-1' });
});

test('with my desk screen open F does nothing (the dashboard owns the letter keys); a board panel closes with F', () => {
  assert.equal(f({ open: 'desk', seated: true, seatIsMine: true }), null);
  assert.equal(f({ open: 'desk', board: 'whiteboard-1' }), null);
  assert.deepEqual(f({ open: 'board', seated: true, seatIsMine: true }), { type: 'close' });
});

test('the cat right in front of me comes after what F did before it, and before chairs, sofas and desks; in my arms F only puts it down', () => {
  const near: Partial<OfficeFState> = { cat: 'hold', aquarium: { id: 'tank-1', name: '수족관' }, club: 'table-1', gym: 'mill-1', lounge: 'sofa-1', walkway: true, spot: 'u3', chair: 'u4', siren: 'siren-1' } as Partial<OfficeFState>;
  assert.deepEqual(f(near), { type: 'cat', does: 'hold' });
  assert.deepEqual(f({ ...near, cat: 'gift' }), { type: 'cat', does: 'gift' });
  assert.deepEqual(f({ ...near, cat: null }), { type: 'aquarium', id: 'tank-1' });
  // what was there before it keeps F
  assert.deepEqual(f({ ...near, nearMySeat: true }), { type: 'sit' });
  assert.deepEqual(f({ ...near, person: 'u2' }), { type: 'person', id: 'u2' });
  assert.deepEqual(f({ ...near, board: 'whiteboard-1' }), { type: 'board', id: 'whiteboard-1' });
  assert.deepEqual(f({ ...near, thing: 'mug' }), { type: 'thing', id: 'mug' });
  assert.deepEqual(f({ ...near, seated: true }), { type: 'stand' });
  // in my arms: down, whatever else is there; an open window still closes first
  // a cat that came and sits at my side while I look elsewhere: F is for it only when F has nothing else to do
  assert.deepEqual(f({ catBeside: 'hold' }), { type: 'cat', does: 'hold' });
  assert.deepEqual(f({ catBeside: 'hold', siren: 'siren-1' }), { type: 'siren', id: 'siren-1' });
  assert.deepEqual(f({ catBeside: 'hold', spot: 'u3' }), { type: 'spot', id: 'u3' });
  const held: Partial<OfficeFState> = { ...near, holding: 'cat', person: 'u2', board: 'whiteboard-1', nearMySeat: true };
  assert.deepEqual(f(held), { type: 'catDown' });
  assert.deepEqual(f({ ...held, open: 'board' }), { type: 'close' });
  assert.deepEqual(([{ type: 'cat', does: 'pet' }, { type: 'cat', does: 'hold' }, { type: 'cat', does: 'gift' }, { type: 'catDown' }] as const).map((one) => officeFPrompt(one)),
    ['F 정대준 쓰다듬기', 'F 정대준 쓰다듬기 · 꾹 누르면 안기', 'F 정대준의 선물 받기', 'F · Esc 내려놓기 · 바닥을 누르면 그쪽에']);
});

test('the one line under the stage says what F will do', () => {
  assert.equal(officeFPrompt(null), '');
  assert.equal(officeFPrompt({ type: 'board', id: 'whiteboard-2' }, { board: '화이트보드 2' }), 'F 화이트보드 2 보기');
  assert.equal(officeFPrompt({ type: 'board', id: 'x' }), 'F 보드 보기');
  assert.equal(officeFPrompt({ type: 'sit' }), 'F 내 자리에 앉기');
  assert.equal(officeFPrompt({ type: 'stand' }), 'F 일어나기');
  assert.match(officeFPrompt({ type: 'desk' }), /^F 내 자리 화면 열기/);
  assert.equal(officeFPrompt({ type: 'person', id: 'u2' }, { person: '이혜민', acts: ['hi', 'five', 'hand', 'lift'] }), 'F 이혜민 님과 인사 · 손잡기 · 들기');
  assert.equal(officeFPrompt({ type: 'person', id: 'u2' }, { person: '이혜민', acts: ['hi'] }), 'F 이혜민 님에게 인사', 'somebody sitting down, or on the old version');
  assert.equal(officeFPrompt({ type: 'throw' }), 'F 던지기 · 바닥을 누르면 그쪽으로 · Esc 내려놓기');
  for (const type of ['close', 'release', 'throw'] as const) assert.match(officeFPrompt({ type }), /^F /);
  // 들린 쪽은 내려오기, 손을 잡은 쪽 · 잡힌 쪽은 손 놓기 — 둘 다 F 와 Esc 가 한다는 것을 아래 줄이 알린다(이동키로는 빠져나오지 않는다).
  assert.equal(officeFPrompt({ type: 'release' }, { carried: true }), 'F · Esc 내려오기');
  assert.equal(officeFPrompt({ type: 'release' }), 'F · Esc 손 놓기');
});

test('while somebody has me, F does nothing but get me down or let go of the hand; the menu has its own keys, and what happened is told in one line', () => {
  assert.equal(f({ held: 'tumble', board: 'whiteboard-1', nearMySeat: true }), null, 'rolling: nothing');
  for (const held of ['carried', 'led'] as const) assert.deepEqual(f({ held, board: 'whiteboard-1', nearMySeat: true }), { type: 'release' }, held);
  assert.deepEqual(f({ open: 'board', held: 'led' }), { type: 'close' });
  const key = (code: string, more = {}) => officeActKey({ code, ...more });
  assert.deepEqual(['Digit1', 'Numpad4', 'Digit5', 'ArrowUp', 'ArrowDown', 'Enter', 'Escape', 'KeyF', 'KeyW'].map((code) => key(code)), [0, 3, null, 'up', 'down', 'enter', 'close', 'close', null]);
  assert.deepEqual([key('Digit1', { ctrlKey: true }), key('Enter', { isComposing: true }), key('Enter', { keyCode: 229 })], [null, null, null]);
  assert.deepEqual((['hi', 'lifted', 'led'] as const).map((kind) => officePlayNoteText(kind, '이혜민')),
    ['이혜민 님이 인사했어요', '이혜민 님이 들었어요. Esc 로 내려와요', '이혜민 님이 손을 잡았어요. Esc 로 놓아요']);
  assert.deepEqual((['lift', 'hand', 'five'] as const).map((asked) => officePlayNoteText('no', '이혜민', asked)),
    ['지금은 이혜민 님을 들 수 없어요', '지금은 이혜민 님의 손을 잡을 수 없어요', '지금은 이혜민 님에게 할 수 없어요']);
  assert.equal(officePlayNoteText('hi', ''), '동료 님이 인사했어요');
});

const board = (id: string, kind: OfficeWallItem['kind'], line: number, from: number, to: number, y0 = 1, y1 = 2.5): OfficeWallItem => ({ id, kind, side: 'N', line, from, to, y0, y1 });

test('F reaches a board on the north wall of the room I stand in, from in front of it', () => {
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), items = DEFAULT_OFFICE_LAYOUT.wallItems;
  assert.equal(officeBoardInReach(grid, items, { x: 7.5, z: 1.2 })?.id, 'whiteboard-1');
  assert.equal(officeBoardInReach(grid, items, { x: 7.5, z: OFFICE_BOARD_REACH - 0.01 })?.id, 'whiteboard-1');
  assert.equal(officeBoardInReach(grid, items, { x: 7.5, z: OFFICE_BOARD_REACH + 0.2 }), null, 'too far from the wall');
  assert.equal(officeBoardInReach(grid, items, { x: 11.5, z: 1 })?.id, 'notice-1');
  assert.equal(officeBoardInReach(grid, items, { x: 13.7, z: 1 })?.id, 'calendar-1');
  // between two boards (the whiteboard ends at 10, the notice board starts at 10.5): the one I am less to the side of
  assert.equal(officeBoardInReach(grid, items, { x: 10.2, z: 1 })?.id, 'whiteboard-1');
  assert.equal(officeBoardInReach(grid, items, { x: 10.35, z: 1 })?.id, 'notice-1');
  // the terrace door and the window are not boards
  assert.equal(officeBoardInReach(grid, items, { x: 3.3, z: 1 }), null);
  assert.equal(officeBoardInReach(grid, items, { x: 15.6, z: 1 }), null);
  assert.equal(officeBoardInReach(grid, items, { x: 40, z: 1 }), null, 'not on the floor at all');
});

/** Two rooms, one above the other, with a door between them; a board on the outer north wall and one on the wall between. */
const twoRooms: OfficeLayout = {
  version: 1,
  rooms: [
    { id: 'north', name: 'north', rects: [{ x: 0, z: 0, w: 8, d: 2 }], floor: '#8a6f5a', wall: '#cfc8ba' },
    { id: 'south', name: 'south', rects: [{ x: 0, z: 2, w: 8, d: 6 }], floor: '#8a6f5a', wall: '#cfc8ba' },
  ],
  wallItems: [
    board('whiteboard-1', 'whiteboard', 0, 1, 4.5, 0.3), board('whiteboard-2', 'whiteboard', 2, 1, 4.5),
    { id: 'door-1', kind: 'door', side: 'N', line: 2, from: 6, to: 7, y0: 0, y1: 2.2 },
  ],
  props: [], spawn: { x: 4, z: 5, dir: 'U' },
};

test('a board in the next room is out of reach even when its wall is close, and a wall dropped in front of me hides its board', () => {
  const grid = buildOfficeGrid(twoRooms), items = twoRooms.wallItems;
  // in the south room, by the wall between the rooms: its board, not the one two cells further north
  assert.equal(officeBoardInReach(grid, items, { x: 3, z: 3 })?.id, 'whiteboard-2');
  // in the north room (only two cells deep): the outer wall's board; the wall between the rooms is behind me and lowered
  assert.equal(officeBoardInReach(grid, items, { x: 3, z: 1 })?.id, 'whiteboard-1');
  assert.equal(officeBoardInReach(grid, items, { x: 3, z: 1.9 })?.id, 'whiteboard-1');
  // the room's own number of the board does not matter for reach; boards that lost their wall do not count
  const stray = [...items, board('whiteboard-3', 'whiteboard', 5, 1, 4.5)];
  assert.equal(officeBoardInReach(grid, stray, { x: 3, z: 5.5 }), null, 'there is no wall on line 5');
});

/** A ray from the camera (south of the room, above it, looking north and down) through the point (x, y) on the plane z = line. */
function through(x: number, y: number, line: number) {
  const o = { x, y: y + 12, z: line + 10 }, len = Math.hypot(12, 10);
  return { x, z: line + 0.5, ray: { ox: o.x, oy: o.y, oz: o.z, dx: 0, dy: -12 / len, dz: -10 / len } };
}

test('the mouse opens the board whose face it points at; a standing wall nearer the camera is in the way', () => {
  const grid = buildOfficeGrid(twoRooms), items = twoRooms.wallItems, far = { x: 4, z: 7 };
  assert.equal(officeBoardAimed(grid, items, through(3, 1.8, 2), far)?.id, 'whiteboard-2');
  assert.equal(officeBoardAimed(grid, items, through(3, 0.5, 2), far), null, 'below the board: the wall, not the board');
  assert.equal(officeBoardAimed(grid, items, through(5.5, 1.8, 2), far), null, 'beside the board');
  assert.equal(officeBoardAimed(grid, items, { x: 3, z: 2.4 }, far), null, 'the floor at the foot of the wall is for walking');
  // the outer wall's board, seen over the wall between the rooms (two cells nearer, three cells high): its top shows, its foot does not
  assert.equal(officeBoardAimed(grid, items, through(3, 1.2, 0), far)?.id, 'whiteboard-1');
  assert.equal(officeBoardAimed(grid, items, through(3, 0.5, 0), far), null, 'hidden behind the wall between the rooms');
  assert.equal(officeBoardAimed(grid, items, through(6.5, 0.5, 0), far), null, 'no board there (and the doorway does not count as a gap)');
  // standing in the north room that wall is lowered, and the same point is the board
  assert.equal(officeBoardAimed(grid, items, through(3, 0.5, 0), { x: 3, z: 1 })?.id, 'whiteboard-1');
  // …while its own board (hung on the lowered wall) cannot be opened
  assert.equal(officeBoardAimed(grid, items, through(3, 1.8, 2), { x: 3, z: 1 }), null);
  // the nearest board along the ray wins when two overlap on screen
  const one = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT);
  assert.equal(officeBoardAimed(one, DEFAULT_OFFICE_LAYOUT.wallItems, through(7.5, 1.7, 0), { x: 7.5, z: 8 })?.id, 'whiteboard-1');
  assert.equal(officeBoardAimed(one, DEFAULT_OFFICE_LAYOUT.wallItems, through(15.3, 1.7, 0), { x: 7.5, z: 8 }), null, 'the window');
});

test('number keys: 1 whiteboard, 2 notice board, 3 calendar — no key for my desk screen (sit at my seat and press F) — by key position, never with a modifier', () => {
  assert.deepEqual(OFFICE_QUICK_TARGETS.map((entry) => [entry.key, entry.target]), [['1', 'whiteboard'], ['2', 'notice'], ['3', 'calendar']]);
  assert.equal(officeQuickTarget({ code: 'Digit1' }), 'whiteboard');
  assert.equal(officeQuickTarget({ code: 'Digit2' }), 'notice');
  assert.equal(officeQuickTarget({ code: 'Numpad3' }), 'calendar');
  for (const code of ['Digit4', 'Numpad4', 'Digit5', 'Digit0', 'KeyA', 'F1', 'Tab', 'Numpad9']) assert.equal(officeQuickTarget({ code }), null, code);
  for (const mod of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey']) assert.equal(officeQuickTarget({ code: 'Digit1', [mod]: true }), null, mod);
});

test('who gets a number key on the stage: the F menu while it is open, nothing while I play with somebody or the menu just closed by itself, else the board', () => {
  const at = (more: Partial<{ menu: boolean; playing: boolean; resting: boolean }> = {}) => ({ menu: false, playing: false, resting: false, ...more });
  // 메뉴가 열려 있으면 1~9 모두 메뉴의 차례다(4 는 들기) — 보드 · 내 자리 화면을 열지 않는다. 놀이 중이어도 메뉴가 먼저다.
  for (const [code, index] of [['Digit1', 0], ['Digit4', 3], ['Numpad2', 1], ['Digit7', 6]] as const) {
    assert.deepEqual(officeNumberKey({ code }, at({ menu: true })), { to: 'act', index }, code);
    assert.deepEqual(officeNumberKey({ code }, at({ menu: true, playing: true })), { to: 'act', index }, `${code} while playing`);
  }
  // 들고 있다 · 손을 잡았다 · 들렸다 …: 숫자키는 아무것도 열지 않는다(든 사람을 놓치지 않게). 메뉴가 막 저절로 닫혔을 때도.
  for (const code of ['Digit1', 'Digit2', 'Numpad3']) {
    assert.deepEqual(officeNumberKey({ code }, at({ playing: true })), { to: 'rest' }, code);
    assert.deepEqual(officeNumberKey({ code }, at({ resting: true })), { to: 'rest' }, code);
  }
  // 그 밖에는 바로 열기. 4 이상은 무대가 쓰지 않는다.
  assert.deepEqual(['Digit1', 'Digit2', 'Digit3'].map((code) => officeNumberKey({ code }, at())), [{ to: 'quick', target: 'whiteboard' }, { to: 'quick', target: 'notice' }, { to: 'quick', target: 'calendar' }]);
  for (const code of ['Digit4', 'Digit9', 'KeyW', 'Escape']) assert.equal(officeNumberKey({ code }, at()), null, code);
  for (const code of ['Digit4', 'KeyW']) assert.equal(officeNumberKey({ code }, at({ playing: true })), null, `${code} while playing`);
  for (const mod of ['ctrlKey', 'metaKey', 'altKey']) assert.equal(officeNumberKey({ code: 'Digit1', [mod]: true }, at({ menu: true })), null, mod);
  assert.equal(officeNumberKey({ code: 'Digit1', shiftKey: true }, at()), null, 'Shift with a number opens nothing');
});

test('a number key opens the lowest-numbered board of its kind that is really on a wall', () => {
  const grid = buildOfficeGrid(twoRooms);
  const items = [board('whiteboard-3', 'whiteboard', 0, 5, 7.5), ...twoRooms.wallItems.filter((item) => item.id !== 'whiteboard-1'), board('whiteboard-1', 'whiteboard', 9, 1, 4.5)];
  assert.equal(officeQuickBoard(grid, items, 'whiteboard')?.id, 'whiteboard-2', 'board 1 has no wall under it');
  assert.equal(officeQuickBoard(grid, twoRooms.wallItems, 'whiteboard')?.id, 'whiteboard-1');
  assert.equal(officeQuickBoard(grid, twoRooms.wallItems, 'notice'), null);
  assert.equal(officeQuickBoard(buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), DEFAULT_OFFICE_LAYOUT.wallItems, 'calendar')?.id, 'calendar-1');
});

test('the wall calendar: this month in whole weeks from Sunday, today marked, each day with what falls on it', () => {
  assert.equal(officeTodayKey(new Date('2026-12-10T15:30:00Z')), '2026-12-11', 'Korean time');
  assert.deepEqual(officeMonthOf('2026-12-11'), { year: 2026, month: 12 });
  assert.equal(officeMonthOf('2026-13-01'), null);
  assert.equal(officeMonthOf('12/11'), null);
  assert.deepEqual(officeMonthRange(2026, 12), { from: '2026-11-29', to: '2027-01-02' });
  assert.deepEqual(officeMonthRange(2026, 2), { from: '2026-02-01', to: '2026-02-28' }, 'a month that fills four weeks exactly');
  const events = [
    { id: 'a', title: '납품', startDate: '2026-12-18', endDate: '2026-12-18', color: '#6c5ce7' },
    { id: 'b', title: '회의', startDate: '2026-12-11', endDate: '2026-12-11', color: '#2aa198', time: '14:00' },
    { id: 'c', title: '워크숍', startDate: '2026-12-10', endDate: '2026-12-12', color: '#e0675a' },
    { id: 'd', title: '아침 회의', startDate: '2026-12-11', endDate: '2026-12-11', color: '#2aa198', time: '09:30' },
    { id: 'e', title: '지난 달', startDate: '2026-11-01', endDate: '2026-11-03', color: '#888888' },
    { id: 'f', title: '거꾸로', startDate: '2026-12-20', endDate: '2026-12-19', color: '#888888' },
    { id: 'g', title: '꼴이 틀림', startDate: '12/20', endDate: '12/20', color: '#888888' },
  ];
  const month = officeBuildMonth(2026, 12, '2026-12-11', events);
  assert.equal(month.title, '2026년 12월');
  assert.equal(month.weeks.length, 5);
  assert.ok(month.weeks.every((week) => week.length === 7 && week[0].weekday === 0 && week[6].weekday === 6));
  assert.deepEqual([month.weeks[0][0].date, month.weeks[0][0].inMonth, month.weeks[0][2].date, month.weeks[0][2].inMonth], ['2026-11-29', false, '2026-12-01', true]);
  assert.equal(month.weeks[4][6].date, '2027-01-02');
  const days = month.weeks.flat(), day = (date: string) => days.find((cell) => cell.date === date)!;
  assert.deepEqual(days.filter((cell) => cell.today).map((cell) => cell.date), ['2026-12-11']);
  // all-day first, then by time
  assert.deepEqual(day('2026-12-11').events.map((event) => event.id), ['c', 'd', 'b']);
  assert.deepEqual(day('2026-12-10').events.map((event) => event.id), ['c']);
  assert.deepEqual(day('2026-12-13').events, []);
  assert.equal(month.count, 4, 'the four that touch December; the broken ones and last month\'s are left out');
  assert.equal(officeBuildMonth(2027, 2, '2026-12-11', []).weeks.length, 5);
  assert.equal(officeBuildMonth(2026, 8, '2026-12-11', []).weeks.length, 6, 'a month that needs six weeks');
});

test('only the calendars the team shares go on the wall', () => {
  const calendars = [
    { id: 'team', visibility: 'team', isPersonal: false }, { id: 'group', visibility: 'members', isPersonal: false },
    { id: 'mine', visibility: 'private', isPersonal: true }, { id: 'odd', visibility: 'team', isPersonal: true },
  ];
  const base = { title: 't', startDate: '2026-12-11', endDate: '2026-12-11', color: '#6c5ce7' };
  const events = [
    { ...base, id: 'a', calendarId: 'team', source: 'bflow' },
    { ...base, id: 'b', calendarId: 'group', allDay: false, startTime: '14:00' },
    { ...base, id: 'c', calendarId: 'mine' },
    { ...base, id: 'd', source: 'google' },
    { ...base, id: 'e', calendarId: 'gone' },
    { ...base, id: 'f', calendarId: 'team', source: 'ics' },
    { ...base, id: 'g', calendarId: 'odd' },
    { ...base, id: 'h', calendarId: 'team', allDay: true, startTime: '10:00' },
  ];
  const shared = officeSharedEvents(events, calendars);
  assert.deepEqual(shared.map((event) => event.id), ['a', 'b', 'h']);
  assert.deepEqual(shared.map((event) => event.time), [undefined, '14:00', undefined]);
  assert.deepEqual(officeSharedEvents(events, []), [], 'the calendar list has not been read yet');
});

test('the stage asks the rules: F through officeFAction, nothing but F-closes-the-board while something is open, number keys not while decorating', () => {
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  // F does what the rule says, and the line under the stage is the same rule's words
  assert.match(stage, /private interact\(\): void \{\r?\n\s*const action = this\.fAction\(\);/);
  assert.match(stage, /return officeFAction\(\{/);
  assert.match(stage, /const prompt = officeFPrompt\(action, /);
  // while a panel or my desk screen is open the stage takes no key at all — except F closing a board panel, and never from a text field
  // (whose key it is — open, a field, the stage — is one rule: officeKeyOwner, tests/officeInput.test.ts)
  // (the first line skips an Esc a panel already used — its own test is below; it makes this window a little wider)
  assert.match(stage, /private readonly onKeyDown = \(event: KeyboardEvent\): void => \{[\s\S]{0,600}?if \(owner === 'open'\) \{[\s\S]{0,700}?this\.fAction\(\)\?\.type === 'close'[\s\S]{0,200}?\r?\n\s*return;\r?\n\s*\}\r?\n\s*if \(owner !== 'stage'\) return;/);
  assert.match(stage, /!isOfficeTextEntry\(document\.activeElement as HTMLElement \| null\)/);
  // the number keys: after the typing check and the app-shortcut check, and not while decorating
  assert.match(stage, /const quick = editing \? null : officeQuickTarget\(event\);/);
  // …and before them the people's keys hand every number key to the one rule (menu · playing · the board): officeNumberKey
  assert.match(stage, /const number = officeNumberKey\(event, \{ menu: !!menu, playing: /);
  assert.match(stage, /if \(this\.disposed \|\| this\.lost \|\| this\.open \|\| this\.deco\.getState\(\)\.edit\.on\) return false;/, 'nor does the edge button open anything then');
  // decorating: no board and no desk screen (one panel at a time) — seated, F stands up as before
  assert.match(stage, /const board = seated \|\| editing \? null : officeBoardInReach\(/);
  assert.match(stage, /seatIsMine: seated && !editing && this\.seatId === deco\.mySeat/);
  // a click on a board's face opens it instead of walking; decorating clicks never reach that line
  // …and a click on a window or the terrace door opens or shuts it, also instead of walking
  // (boardAimed · ventAimed ask officeBoardAimed · officeVentAimed in the frame the room is turned to — tests/officeTurn.test.ts)
  assert.match(stage, /const board = this\.open \? null : this\.boardAimed\(point\);\r?\n\s*if \(board\) \{ this\.openBoard\(board\); return; \}\r?\n\s*const vent = this\.open \? null : this\.ventAimed\(point\);\r?\n\s*if \(vent\) \{ this\.toggleVent\(vent\.id\); return; \}/);
  // …a click on a door that leads to another space (the terrace) walks to the front of that door, and a click on the floor of a
  // space that is not shown does nothing — both before the walk (3차 3-2, tests/officeSpaces.test.ts)
  // (from the front of that door — where F reaches — the same click goes through it: the mouse alone can cross. Only the door that was clicked.)
  assert.match(stage, /const way = this\.open \? null : this\.wayAimed\(point\);\r?\n\s*if \(way\) \{\r?\n\s*if \(this\.passWay\(way\.id\)\) return;[\s\S]{0,220}?this\.walkTo\(spot\.x, spot\.z\);\r?\n\s*return;\r?\n\s*\}/);
  // (through an ordinary door to a space that is not shown, the click walks to the front of that door — and from beside that door, where the
  // line under the stage names it, on through it to the front on the other side; anywhere else there it does nothing)
  assert.match(stage, /if \(this\.scene && !this\.scene\.spaceShows\(point\.x, point\.z\)\) \{\r?\n\s*const view = this\.viewSpace, door = view === null \? null : officeSpaceDoorNear\(this\.spaceDoors, view, point, 0\.9, 2\.6\);\r?\n\s*if \(door && view !== null\) \{\r?\n\s*const beside = officeSpaceDoorNear\(this\.spaceDoors, view, this\.walker, 1, 1\.4\)\?\.door === door\.door;\r?\n\s*const spot = beside \? door\.beyond : door\.front;\r?\n\s*if \(this\.seatId\) this\.standUp\(\);\r?\n\s*this\.walkTo\(spot\.x, spot\.z\);\r?\n\s*\}\r?\n\s*return;\r?\n\s*\}/);
  // …and a click on my desk opens the my-desk panel (piece 3-5) — after the board and the window, so a board on the wall behind a desk still
  // opens, and after the check of the space, so a desk that is not drawn (seen from the terrace) is not clicked
  assert.match(stage, /if \(vent\) \{ this\.toggleVent\(vent\.id\); return; \}[\s\S]{0,1600}?if \(this\.scene && !this\.scene\.spaceShows\(point\.x, point\.z\)\) \{[\s\S]{0,600}?return;\r?\n\s*\}\r?\n\s*\/\/[^\n]*\r?\n\s*if \(this\.pressDesk\(point\)\) return;/);
  // …but its monitors come first of all: the eye meets them before the wall, the door or the floor seen past them
  const press = stage.slice(stage.indexOf('private readonly onPointerDown'), stage.indexOf('private readonly onPointerMove'));
  assert.match(press, /if \(!editing && !this\.open && this\.onPlayPress\(event, point\)\) return;[\s\S]*?this\.gameTable\(point\)[\s\S]*?this\.lab\.hit\(point,editing\)[\s\S]*?if \(!this\.open && this\.deskAimed\(point\)\?\.screen && this\.pressDesk\(point\)\) return;/);
  // …and the walk itself goes to a cell of the space that is shown (a click on the sky does not walk indoors); with one space, to the point as before
  assert.match(stage, /const spot = this\.viewSpace === null \? point : officeNearestFreeShown\(this\.grid, this\.spaces, this\.viewSpace, point\.x, point\.z, OFFICE_CLICK_REACH\);\r?\n\s*if \(!spot\) return;\r?\n\s*if \(this\.seatId\) this\.standUp\(\);\r?\n\s*this\.walkTo\(spot\.x, spot\.z\);/);
  // what the mouse can aim at on a wall is only what is drawn: nothing hung in a space that is not shown
  assert.match(stage, /private seenRoom\(\): OfficeTurnedRoom \{\r?\n\s*const items = this\.aimItems\(\), kept = this\.seen;/);
  assert.match(stage, /return !run \|\| officeSpaceShown\(view, officeSpaceOfRoom\(this\.spaces, run\.room\)\);/);
  // …and a wall of a space that is not shown does not stand in the way of the mouse either
  assert.match(stage, /walls: turned\.grid\.walls\.filter\(\(run\) => stands\(run\.room\) \|\| stands\(run\.other\)\)/);
  // the boards' pictures are made anew when the room is rebuilt, and only the changed ones are painted again
  assert.match(stage, /this\.faces\.clear\(\);[\s\S]{0,200}?scene\.setRoom\(this\.grid, \{ wallItems: this\.shownItems, wallSkins: layout\.wallSkins \}, this\.wayIds\);/);
  assert.match(stage, /if \(face\.kind === 'calendar'\) \{ if \(before\.month === content\.month\) continue; \}/);
});

test('a text field keeps F for itself; a panel as a whole does not', () => {
  const inside = (tagName: string, extra: Record<string, unknown> = {}) => ({ tagName, closest: (selector: string) => (selector.includes('[role="dialog"]') ? {} : null), ...extra });
  for (const tag of ['INPUT', 'TEXTAREA', 'SELECT', 'input']) assert.equal(isOfficeTextEntry(inside(tag)), true, tag);
  assert.equal(isOfficeTextEntry(inside('DIV', { isContentEditable: true })), true);
  // a button or the panel itself inside a dialog: the stage's walking keys are off (typing target), but F may still close the panel
  for (const tag of ['BUTTON', 'DIV', 'CANVAS']) {
    assert.equal(isOfficeTextEntry(inside(tag)), false, tag);
    assert.equal(isOfficeTypingTarget(inside(tag)), true, tag);
  }
  // a checkbox or a slider takes no letters: after ticking 'open this screen first', Esc must still go back
  for (const type of ['checkbox', 'radio', 'range', 'button', 'CHECKBOX']) assert.equal(isOfficeTextEntry(inside('INPUT', { type })), false, type);
  for (const type of ['text', 'search', 'number', 'password', '']) assert.equal(isOfficeTextEntry(inside('INPUT', { type })), true, type);
  assert.equal(isOfficeTextEntry(null), false);
  assert.equal(isOfficeTextEntry(undefined), false);
});

test('the wall calendar asks the server once, only in a run that has no events yet', () => {
  const fresh = { listLoaded: false, cached: 0, primed: false, tried: false };
  assert.equal(officeCalendarNeedsLoad(fresh), true, 'nobody opened the calendar or its widget in this run');
  assert.equal(officeCalendarNeedsLoad({ ...fresh, listLoaded: true }), true, 'the list was read but no event is held');
  assert.equal(officeCalendarNeedsLoad({ ...fresh, cached: 4 }), true, 'events without the calendar list cannot be told apart');
  assert.equal(officeCalendarNeedsLoad({ ...fresh, listLoaded: true, cached: 4 }), false, 'already held: the app keeps it current');
  assert.equal(officeCalendarNeedsLoad({ ...fresh, primed: true }), false, 'the office already got them in this run');
  assert.equal(officeCalendarNeedsLoad({ ...fresh, tried: true }), false, 'one try per visit — a failure is not repeated');
  // the screen: one guarded call, no timer, and the calendar is rebuilt by whichever effect is current when the answer comes
  const view = readFileSync(new URL('../src/features/office/OfficeView.tsx', import.meta.url), 'utf8');
  assert.equal(view.match(/loadBflowEvents\(/g)?.length, 1);
  assert.match(view, /if \(!alive \|\| !officeCalendarNeedsLoad\(state\)\) return undefined;\r?\n\s*calendarTried\.current = userId;/);
  assert.match(view, /return loadBflowEvents\(\{ broadcast: false \}\)\.then\(\(ok\) => \{ if \(ok\) \{ calendarPrimedFor = userId; refreshMonth\.current\(\); \} \}\);/);
  assert.doesNotMatch(view, /setInterval/);
});

// ─── windows and the terrace door ───

const vent = (id: string, kind: 'window' | 'terrace', side: OfficeWallItem['side'], line: number, from: number, to: number): OfficeWallItem => ({ id, kind, side, line, from, to, y0: kind === 'window' ? 1.05 : 0, y1: 2.4 });

test('F opens and shuts a window or the terrace door: after a board, before a person unless I face its wall, before the seat', () => {
  const window = { id: 'window-1', side: 'N' as const };
  assert.deepEqual(f({ vent: window }), { type: 'vent', id: 'window-1' });
  assert.deepEqual(f({ vent: window, nearMySeat: true }), { type: 'vent', id: 'window-1' });
  assert.deepEqual(f({ vent: window, board: 'calendar-1' }), { type: 'board', id: 'calendar-1' }, 'the stage hands over only the nearer of the two; if both come, the board');
  assert.deepEqual(f({ vent: window, person: 'u2', facing: 'U' }), { type: 'vent', id: 'window-1' });
  assert.deepEqual(f({ vent: window, person: 'u2', facing: 'D' }), { type: 'person', id: 'u2' });
  // on a side wall, facing that wall is what counts
  assert.deepEqual(f({ vent: { id: 'window-w', side: 'W' }, person: 'u2', facing: 'L' }), { type: 'vent', id: 'window-w' });
  assert.deepEqual(f({ vent: { id: 'window-w', side: 'W' }, person: 'u2', facing: 'U' }), { type: 'person', id: 'u2' });
  // seated, or with something open, the earlier rules still come first
  assert.deepEqual(f({ vent: window, seated: true, seatIsMine: true }), { type: 'desk' });
  assert.deepEqual(f({ vent: window, open: 'board' }), { type: 'close' });
  assert.equal(officeFPrompt({ type: 'vent', id: 'window-1' }, { vent: '창문', ventOpen: false }), 'F 창문 열기');
  assert.equal(officeFPrompt({ type: 'vent', id: 'terrace-1' }, { vent: '테라스 문', ventOpen: true }), 'F 테라스 문 닫기');
  assert.equal(officeFPrompt({ type: 'vent', id: 'x' }), 'F 창문 열기');
  assert.deepEqual([officeVentName('window'), officeVentName('terrace')], ['창문', '테라스 문']);
});

test('F reaches a window or the terrace door from in front of it, on any outer wall of the room I stand in', () => {
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), items = DEFAULT_OFFICE_LAYOUT.wallItems;
  assert.equal(officeVentInReach(grid, items, { x: 3.3, z: 1 })?.id, 'terrace-1');
  assert.equal(officeVentInReach(grid, items, { x: 15.3, z: 1 })?.id, 'window-1');
  assert.equal(officeVentInReach(grid, items, { x: 15.3, z: OFFICE_VENT_REACH - 0.01 })?.id, 'window-1');
  assert.equal(officeVentInReach(grid, items, { x: 15.3, z: OFFICE_VENT_REACH + 0.1 }), null, 'too far from the wall');
  assert.equal(officeVentInReach(grid, items, { x: 2.2, z: 1 })?.id, 'terrace-1', 'half a cell to the side still reaches');
  assert.equal(officeVentInReach(grid, items, { x: 1.9, z: 1 }), null);
  assert.equal(officeVentInReach(grid, items, { x: 7.5, z: 1 }), null, 'in front of the whiteboard there is no window');
  assert.equal(officeVentInReach(grid, items, { x: 40, z: 1 }), null);
  // between the calendar and the window both are in reach: the nearer one, sideways, is the one F takes
  const at = { x: 14.6, z: 1 }, calendar = officeBoardInReach(grid, items, at), window = officeVentInReach(grid, items, at);
  assert.deepEqual([calendar?.id, window?.id], ['calendar-1', 'window-1']);
  assert.equal(officeNearerOnWall(at, calendar, window), 'vent');
  assert.equal(officeNearerOnWall({ x: 14.2, z: 1 }, calendar, window), 'board');
  assert.equal(officeNearerOnWall(at, calendar, null), 'board');
  assert.equal(officeNearerOnWall(at, null, window), 'vent');
  assert.equal(officeNearerOnWall(at, null, null), null);
  // the other three walls, and only from inside the room that wall belongs to
  const sides = [vent('w', 'window', 'W', 0, 3, 5), vent('e', 'window', 'E', 8, 3, 5), vent('s', 'terrace', 'S', 8, 2, 4), vent('inner', 'window', 'N', 2, 2, 4)];
  const two = buildOfficeGrid({ ...twoRooms, wallItems: [...twoRooms.wallItems, ...sides] });
  const reach = (x: number, z: number) => officeVentInReach(two, [...twoRooms.wallItems, ...sides], { x, z })?.id ?? null;
  assert.equal(reach(1, 4), 'w');
  assert.equal(reach(2.5, 4), null, 'too far from the west wall');
  assert.equal(reach(7, 4), 'e');
  assert.equal(reach(3, 7), 's');
  assert.equal(reach(3, 5), null);
  assert.equal(reach(3, 2.5), null, 'a window on the wall between rooms is not one that opens');
  assert.equal(reach(1, 1), null, 'the north room has none of its own');
});

test('the mouse opens and shuts the window it points at, unless a standing wall nearer the camera is in the way', () => {
  const grid = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT), items = DEFAULT_OFFICE_LAYOUT.wallItems, far = { x: 7.5, z: 8 };
  assert.equal(officeVentAimed(grid, items, through(15.3, 1.7, 0), far)?.id, 'window-1');
  assert.equal(officeVentAimed(grid, items, through(15.3, 0.6, 0), far), null, 'under the window is wall');
  assert.equal(officeVentAimed(grid, items, through(3.3, 0.6, 0), far)?.id, 'terrace-1', 'the terrace door reaches the floor');
  assert.equal(officeVentAimed(grid, items, through(7.5, 1.7, 0), far), null, 'the whiteboard');
  assert.equal(officeVentAimed(grid, items, { x: 15.3, z: 0.4 }, far), null, 'no ray, no aim');
  // two rooms: the foot of a terrace door on the outer north wall is hidden behind the standing wall between the rooms
  const more = [vent('terrace-n', 'terrace', 'N', 0, 5, 7), vent('s', 'window', 'S', 8, 2, 4), vent('inner', 'window', 'N', 2, 2, 4)];
  const layout = { ...twoRooms, wallItems: [...twoRooms.wallItems, ...more] }, two = buildOfficeGrid(layout), south = { x: 4, z: 7 };
  assert.equal(officeVentAimed(two, layout.wallItems, through(6, 2.2, 0), south)?.id, 'terrace-n');
  assert.equal(officeVentAimed(two, layout.wallItems, through(6, 0.4, 0), south), null, 'behind the wall between the rooms');
  assert.equal(officeVentAimed(two, layout.wallItems, through(6, 0.4, 0), { x: 4, z: 1 })?.id, 'terrace-n', 'that wall is lowered while I stand in the north room');
  assert.equal(officeVentAimed(two, layout.wallItems, through(3, 1.8, 2), south), null, 'a window between rooms does not open');
  // on the south kerb it is the strip of glass on top of the kerb that is pointed at
  assert.equal(officeVentAimed(two, layout.wallItems, through(3, 0.4, 8), south)?.id, 's');
  assert.equal(officeVentAimed(two, layout.wallItems, through(3, 1.6, 8), south), null);
});

test('the stage: G farts once per press and never while something is open or while decorating; the gas follows the room', () => {
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  // G comes after the typing check and the app-shortcut check, like F; a held key does not repeat
  // (between them: photo mode skipping F and the board keys, and the lab's keys — so the window is wider than the lines it once held)
  assert.match(stage, /if \(isOfficeShortcutChord\(event\)\) return;[\s\S]{0,800}?if \(event\.code === 'KeyG' && !editing\) \{\r?\n\s*event\.preventDefault\(\);\r?\n\s*if \(!event\.repeat\) this\.fart\(\);/);
  assert.match(stage, /fart\(\): boolean \{\r?\n\s*const gas = this\.gas;\r?\n\s*if \(this\.disposed \|\| this\.lost \|\| this\.open \|\| this\.deco\.getState\(\)\.edit\.on \|\| !gas\) return false;/);
  assert.match(stage, /if \(now - this\.lastFart < OFFICE_FART_COOLDOWN \* 1000\) return false;/);
  // nothing farts on its own: the only callers are the key, the button (through fart()) and the check handle — and, for somebody else's, the line (hearFart)
  assert.equal(stage.match(/gas\.fart\(/g)?.length, 2);
  assert.equal(stage.match(/this\.fart\(\)/g)?.length, 2);
  // a new gas grid whenever the rooms or what is on the walls change, taking over what was open
  // (a door that leads to another space is not a vent: the gas is given the wall items without it — 3차 3-2)
  assert.match(stage, /scene\.setRoom\(this\.grid, \{ wallItems: this\.shownItems, wallSkins: layout\.wallSkins \}, this\.wayIds\);[\s\S]{0,400}?new OfficeGas\(this\.grid, this\.ventItems, this\.gas \?\? undefined\);/);
  assert.match(stage, /this\.ventItems = doors\.size \? items\.filter\(\(item\) => !doors\.has\(item\.id\)\) : items;/);
  // while only gas moves, a frame is drawn only when the calculation ran; the loop rests once the cloud is gone
  assert.match(stage, /const requested = this\.mustDraw \|\| active \|\| this\.wasActive \|\| gasChanged;\s*let draw = requested;\s*if \(outside\)/);
  // A terrace frame may be deferred, but a changed grid must remain owed until it is drawn.
  assert.match(stage, /this\.mustDraw = requested && !draw;\s*if \(draw\) \{ this\.draw\(\); \}/);
  assert.match(stage, /if \(sky \|\| this\.mustDraw\) this\.busy = true;/);
  assert.match(stage, /this\.busy = active \|\| \(!!gas && gas\.live\) \|\| \(this\.shownAir\?\.level \?\? 0\) > 0;/);
  // the time the loop slept is made up on the next frame, without a timer of the stage's own
  assert.match(stage, /if \(this\.gasClock > 0 && slept > 0\.25\) gas\.settle\(slept\);/);
});

test('the air on screen: a small sign that follows the stage without redrawing the whole view, in theme colours, never in the way of the mouse', () => {
  const view = readFileSync(new URL('../src/features/office/OfficeView.tsx', import.meta.url), 'utf8');
  const hud = readFileSync(new URL('../src/features/office/ui/OfficeAirHud.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/features/office/office.css', import.meta.url), 'utf8');
  // the stage's air goes into a small signal, not into the view's own state; leaving the stage clears it
  assert.match(view, /const airSignal = useMemo\(\(\) => createOfficeAirSignal\(\), \[\]\);/);
  assert.match(view, /onAir: airSignal\.set,/);
  assert.match(view, /airSignal\.set\(null\);/);
  assert.match(view, /\{problem === 'none' && <OfficeAirHud signal=\{airSignal\} \/>\}/);
  assert.match(hud, /const air = useSyncExternalStore\(signal\.subscribe, signal\.get\);/);
  // the button does what G does, through the stage's one fart()
  assert.match(view, /className="office-quick-btn office-toot" onClick=\{\(event\) => \{ pressed\(event\); stageRef\.current\?\.fart\(\); \}\}><kbd>G<\/kbd>방구<\/button>/);
  // what is read out is the words: the level, 'airing', and the hint when it is foul and something can be opened
  assert.match(hud, /<div className="office-air" role="status" data-level=\{air\.level\}>/);
  assert.match(hud, /const tip = air\.level >= 2 && !air\.venting && air\.ventable;/);
  assert.match(hud, /<div className="office-haze" aria-hidden="true" style=\{\{ opacity: air\.haze \}\} \/>/);
  assert.match(hud, /<span className="office-air-bar" aria-hidden="true">/);
  // the new rules: theme tokens only, nothing catches the mouse over the floor, and the bar has a real width (the app's engine
  // does not count flex-basis when it sizes the pill)
  const from = css.indexOf('/* ── 방구와 환기 ──'), to = css.indexOf("/* 움직임 '최소'·OS 동작 줄이기", from);
  assert.ok(from > 0 && to > from);
  const rules = css.slice(from, to);
  assert.doesNotMatch(rules, /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d/);
  for (const name of ['office-air', 'office-haze', 'office-bubble']) assert.match(rules, new RegExp(`\\.${name} \\{[^}]*pointer-events:none;`), name);
  assert.match(rules, /\.office-air-bar \{ width:64px;/);
  assert.match(css.slice(to), /\.office-haze, \.office-air-bar > i \{ transition:none; \}/, "with motion set to minimal the haze and the bar do not slide");
});

test('내 의자에 남이 앉아 있을 때(F4): 내 자리 곁의 F 는 그 사람에게 인사가 아니라 내 자리 화면이다 — 서서 열고, 일어날 것이 없다고 적는다', () => {
  const near = { ...idle, nearMySeat: true, person: 'u2' };
  assert.deepEqual(officeFAction(near), { type: 'person', id: 'u2' }, '비어 있으면 예전 그대로(앉기보다 사람이 먼저)');
  assert.deepEqual(officeFAction({ ...near, mySeatTaken: true }), { type: 'desk', standing: true });
  assert.deepEqual(officeFAction({ ...idle, nearMySeat: true, mySeatTaken: true }), { type: 'desk', standing: true }, '앉지 않는다(그 사람 위에 겹쳐 앉지 않게)');
  assert.deepEqual(officeFAction({ ...idle, nearMySeat: false, mySeatTaken: true, person: 'u2' }), { type: 'person', id: 'u2' }, '내 자리 곁이 아니면 예전 그대로');
  assert.deepEqual(officeFAction({ ...near, mySeatTaken: true, held: 'carried' }), { type: 'release' }, '들려 있으면 내려오기가 먼저');
  assert.equal(officeFPrompt({ type: 'desk', standing: true }), 'F 내 자리 화면 열기');
  assert.equal(officeFPrompt({ type: 'desk', standing: true }, { myDesk: true, left: true }), 'F 내 자리 화면 열기 · 책상을 누르면 온 것 보기');
  assert.equal(officeFPrompt({ type: 'desk' }, { myDesk: true }), 'F 내 자리 화면 열기 · 책상을 누르면 책상 꾸미기 · 움직이면 일어납니다', '앉아서 여는 글은 그대로');
});

test('F 의 한 차례(v1.169.0): 하던 일이 먼저이고, 의자 끌기 · 보드게임 테이블 · 운동 기구 · 사이렌은 있던 일 사이에 끼어 그것을 가리지 않는다', () => {
  // 2. 하던 일: 끄는 의자는 밀고, 운동 기구 위에서는 내려온다 — 앉기 · 보드 · 사람보다 먼저
  const all: Partial<OfficeFState> = { seated: true, seatIsMine: true, board: 'whiteboard-1', person: 'u2', nearMySeat: true, club: 't-1', gym: 'run', siren: 's-1', chair: 'u3' };
  assert.deepEqual(f({ ...all, towing: true }), { type: 'push' });
  assert.deepEqual(f({ ...all, exercising: true }), { type: 'gymOff' });
  // …그래도 열린 것 · 들림 · 든 것 다음이다
  assert.deepEqual(f({ open: 'board', towing: true }), { type: 'close' });
  assert.deepEqual(f({ held: 'carried', towing: true, exercising: true }), { type: 'release' });
  assert.deepEqual(f({ holding: 'thing', exercising: true }), { type: 'toss' });
  // 앉아 있으면 내 자리 화면 · 일어나기 — 곁의 의자 · 기구가 아니다
  const plays: Partial<OfficeFState> = { club: 't-1', gym: 'run', siren: 's-1', chair: 'u3', spot: 'u4', spotFace: 'U' };
  assert.deepEqual(f({ ...plays, seated: true, seatIsMine: true }), { type: 'desk' });
  assert.deepEqual(f({ ...plays, seated: true }), { type: 'stand' });
  // 보드 · 다른 공간으로 가는 문 · 창문이 그 놀이들보다 먼저다
  assert.deepEqual(f({ ...plays, board: 'whiteboard-1' }), { type: 'board', id: 'whiteboard-1' });
  assert.deepEqual(f({ ...plays, way: 'terrace-1' }), { type: 'way', id: 'terrace-1' });
  assert.deepEqual(f({ ...plays, vent: { id: 'window-1', side: 'N' } }), { type: 'vent', id: 'window-1' });
  // 내 자리 곁(동료의 의자 · 보드게임 테이블 · 빈 기구 · 사이렌이 함께 닿아도): 앉는다. 내 의자에 남이 앉아 있으면 서서 내 자리 화면
  assert.deepEqual(f({ ...plays, nearMySeat: true }), { type: 'sit' });
  assert.deepEqual(f({ ...plays, nearMySeat: true, mySeatTaken: true }), { type: 'desk', standing: true });
  // 닿는 사람이 바로 그 닿는 의자에 앉아 있는 동료면 의자다(v1.168.0 처럼 — 인사는 그 사람을 눌러서). 끝 쪽(13)이라 앞의 일들은 그대로 이긴다
  assert.deepEqual(f({ siren: 's-1', chair: 'u3', person: 'u3' }), { type: 'chair', id: 'u3' });
  assert.deepEqual(f({ ...plays, person: 'u3', nearMySeat: true }), { type: 'sit' });
  assert.deepEqual(f({ ...plays, person: 'u3' }), { type: 'club', id: 't-1' });
  assert.deepEqual(f({ chair: 'u3', person: 'u3', board: 'whiteboard-1', facing: 'D' }), { type: 'board', id: 'whiteboard-1' }, '보드를 보고 있지 않아도 보드다(사람이 없는 것과 같다)');
  assert.deepEqual(f({ chair: 'u3', person: 'u3', way: 'terrace-1' }), { type: 'way', id: 'terrace-1' });
  assert.deepEqual(f({ chair: 'u3', person: 'u3', thing: 'mug', thingFirst: false }), { type: 'thing', id: 'mug' }, '바닥의 물건도 그 의자보다 먼저다');
  // 다른 사람이 닿거나(의자의 동료와 다른 사람) · 닿는 의자가 없으면(놀이가 꺼졌다 · 잡을 수 없는 의자) 앉은 동료도 사람이다: 인사
  assert.deepEqual(f({ ...plays, person: 'u2' }), { type: 'person', id: 'u2' });
  assert.deepEqual(f({ person: 'u3' }), { type: 'person', id: 'u3' });
  // 남이 쓰고 있는 운동 기구는 넣지 않는다(gym 이 없다): 그 위의 사람에게 인사가 된다
  assert.deepEqual(f({ person: 'u5', siren: null, gym: null }), { type: 'person', id: 'u5' });
  // 바닥의 물건 → 내 자리 → 보드게임 테이블 → 빈 운동 기구 → 소파 · 스툴
  assert.deepEqual(f({ ...plays, thing: 'mug', nearMySeat: true }), { type: 'thing', id: 'mug' });
  assert.deepEqual(f({ ...plays, nearSeat: true }), { type: 'club', id: 't-1' });
  assert.deepEqual(f({ ...plays, club: null, nearSeat: true }), { type: 'gym', id: 'run' });
  assert.deepEqual(f({ ...plays, club: null, gym: null, nearSeat: true }), { type: 'rest' });
  // 사이렌은 맨 끝이다: 곁의 걸어서 넘는 문 · 남의 책상 · 동료의 의자가 먼저다
  assert.deepEqual(f({ siren: 's-1', door: 'door-1' }), { type: 'walk', id: 'door-1' });
  assert.deepEqual(f({ siren: 's-1', door: 'door-1', walkedThrough: true }), { type: 'siren', id: 's-1' });
  assert.deepEqual(f({ siren: 's-1', spot: 'u4', spotFace: 'U' }), { type: 'spot', id: 'u4' });
  assert.deepEqual(f({ siren: 's-1', chair: 'u3' }), { type: 'chair', id: 'u3' });
  assert.deepEqual(f({ siren: 's-1' }), { type: 'siren', id: 's-1' });
  // 새 칸이 없는 상태(옛 부르는 쪽)는 예전 차례 그대로다
  assert.deepEqual(f({ spot: 'u4' }), { type: 'spot', id: 'u4' });
  assert.equal(f({}), null);
});

test('남의 책상과 동료의 의자가 둘 다 닿으면 보고 있는 쪽이다: 그 책상을 보고 있으면 책상 보기, 아니면 의자 끌기', () => {
  assert.deepEqual(f({ spot: 'u4', spotFace: 'U', chair: 'u3', facing: 'U' }), { type: 'spot', id: 'u4' });
  for (const facing of ['D', 'L', 'R'] as const) assert.deepEqual(f({ spot: 'u4', spotFace: 'U', chair: 'u3', facing }), { type: 'chair', id: 'u3' }, facing);
  // 하나만 닿으면 어느 쪽을 보든 그것이다
  for (const facing of ['D', 'U', 'L', 'R'] as const) {
    assert.deepEqual(f({ spot: 'u4', spotFace: 'U', facing }), { type: 'spot', id: 'u4' }, facing);
    assert.deepEqual(f({ chair: 'u3', facing }), { type: 'chair', id: 'u3' }, facing);
  }
});

test('새 놀이의 안내 줄도 같은 판단(officeFPrompt)에서 나오고, 다른 줄과 같은 말씨다', () => {
  assert.equal(officeFPrompt({ type: 'chair', id: 'u3' }, { person: '장삐쭈' }), 'F 장삐쭈 님 의자 끌기');
  assert.equal(officeFPrompt({ type: 'chair', id: 'u3' }, { person: '장삐쭈', again: true }), 'F 장삐쭈 님 의자 다시 잡기');
  assert.equal(officeFPrompt({ type: 'chair', id: 'u3' }), 'F 동료 님 의자 끌기');
  assert.equal(officeFPrompt({ type: 'push' }), 'F 의자 밀기 · Esc 제자리로');
  assert.equal(officeFPrompt({ type: 'push' }, { power: 2 }), 'F 의자 밀기 · 힘 2단계 · Esc 제자리로');
  assert.equal(officeFPrompt({ type: 'club', id: 't-1' }), 'F 보드게임 열기');
  assert.equal(officeFPrompt({ type: 'gym', id: 'run' }, { machine: '러닝머신' }), 'F 러닝머신 시작');
  assert.equal(officeFPrompt({ type: 'siren', id: 's-1' }, { machine: '빨간 사이렌' }), 'F 빨간 사이렌 울리기');
  assert.equal(officeFPrompt({ type: 'siren', id: 's-1' }), 'F 빨간 사이렌 울리기');
  assert.equal(officeFPrompt({ type: 'gymOff' }), 'F 운동 끝내기 · 이동 키로 내려오기');
  assert.equal(officeFPrompt({ type: 'gymOff' }, { checking: true }), '운동 기구 확인 중 · F 취소');
  // 남이 쓰고 있는 기구는 F 가 할 일이 없을 때만 알린다
  assert.equal(officeFPrompt(null, { busy: '러닝머신' }), '러닝머신 사용 중');
  assert.equal(officeFPrompt({ type: 'sit' }, { busy: '러닝머신' }), 'F 내 자리에 앉기');
  // 무대는 그 줄 위에 따로 얹는 안내가 없고, F 는 무대의 F 한 곳에서만 받는다(실험실의 키 · 창에서 먼저 받는 키에는 F 가 없다)
  const stage = readFileSync(new URL('../src/features/office/render/OfficeStage.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(stage, /chairHint|exerciseHint|lab\.prompt\(|chairTarget/);
  assert.match(stage, /const line = lab\?\.flying \? '' : this\.acting \? '숫자키나 화살표로 골라요 · Esc 닫기' : prompt;/);
  const between = (from: string, to: string) => { const at = stage.indexOf(from); assert.ok(at > 0, from); return stage.slice(at, stage.indexOf(to, at)); };
  assert.doesNotMatch(between('private onPreviewKey(', 'private readonly onKeyDown'), /KeyF/);
  assert.doesNotMatch(between('private readonly onPreviewCapture', 'private gameKey('), /KeyF/);
  // 새 일들은 무대의 interact 가 한다
  const act = between('private interact(): void {', 'private boardTarget(');
  for (const type of ['push', 'chair', 'gymOff', 'gym', 'siren', 'club']) assert.match(act, new RegExp(`action\\.type === '${type}'`), type);
});
