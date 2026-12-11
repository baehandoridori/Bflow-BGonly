/**
 * 3차 3-8c: 옛 버전이 만든 겹침을 새 버전이 읽어도 걷기 · 앉기 · 고르기 · 옮기기가 깨지지 않는다.
 *
 * v1.155.0 은 3차의 새 가구(서랍장 · 스툴 · 냉장고 · 벤치 · 안락의자 …)를 모른다 — 그리지도 막지도 않고, 그 자리에 제가 아는 가구를
 * 놓게 둔다. 그렇게 저장된 파일을 새 버전이 읽으면 둘이 같은 칸에 겹쳐 있다(sanitizeOfficeDeco 는 바닥 위인지만 본다 — 풀어 놓지 않는다:
 * 어느 쪽을 옮기든 사용자가 놓은 자리를 말없이 바꾸는 것이다). 풀지는 않되, 겹친 채로도 다음이 성립해야 한다.
 *  - 읽기: 한 점도 바꾸지 않고 읽는다. 배포된 버전도 다시 읽는다.
 *  - 걷기: 겹친 더미는 그냥 막힌 칸이다. 그 옆까지 길이 있고, 더미를 향해 걸어도 그 안으로 들어가지 않는다.
 *  - 앉기: 다른 가구에 묻힌 자리에도 앉을 수 있고, 일어나면 같은 방의 빈 칸에 선다.
 *  - 고르기: 누르면 위의 것(나중에 놓인 것)이 잡히고, 그것을 끌어내면 아래 것이 잡힌다.
 *  - 옮기기: 더미에서 하나를 빈 자리로 끌어낼 수 있다(겹친 채로는 못 돌린다 — 까닭을 알린다). 네모로 둘을 함께 잡으면 겹친 채로
 *    함께 옮기고 돌리고 복제한다(덩어리 안의 사이는 따지지 않는다). 다른 가구를 더미 위에 새로 겹쳐 놓을 수는 없다.
 * 무작위로 흔드는 것은 officeMixedFuzz.test.ts 의 둘째 시험이 한다. 화면(앱 엔진)에서도 같은 배치로 확인했다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOfficeSavedLayout } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp } from '../src/shared/officeLayout.ts';
import { officeDecoToSaved } from '../src/features/office/officeDecoFile.ts';
import { officePickProp, sanitizeOfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { officeMyDeskOf } from '../src/features/office/domain/officeDeskTop.ts';
import { officeFurnitureSolids, officePropRect, officeSeats } from '../src/features/office/domain/officeFurniture.ts';
import { buildOfficeGrid, officeCellWalkable, officeHits, officeNearestFree, officeRoomAt, officeStandSpot } from '../src/features/office/domain/officeGrid.ts';
import { createOfficeWalker, sendOfficeWalker, stepOfficeWalker } from '../src/features/office/domain/officeMove.ts';
import { findOfficePath } from '../src/features/office/domain/officePath.ts';
import { checkOffice } from './helpers/officeInvariants.ts';
import { assertReleasedReadLayout } from './helpers/officeReleased.ts';

/** 겹친 더미 넷(새 가구 + 옛 가구)과 멀쩡한 책상 자리 하나. 실내 12×8, 그 남쪽에 맞닿은 테라스 12×3. */
const LAYOUT: OfficeLayout = {
  version: 1,
  rooms: [
    { id: 'room-1', name: '사무실', rects: [{ x: 0, z: 0, w: 12, d: 8 }], floor: '#8a6f5a', wall: '#cfc8ba' },
    { id: 'room-2', name: '테라스', rects: [{ x: 0, z: 8, w: 12, d: 3 }], floor: '#9a8468', wall: '#cfc8ba', pattern: { kind: 'paver' }, kind: 'terrace' },
  ],
  wallItems: [{ id: 'door-1', kind: 'door', side: 'N', line: 8, from: 5, to: 6, y0: 0, y1: 2.2 }],
  props: [
    { id: 'p-1', kind: 'drawer', x: 2, z: 2, rot: 0 }, { id: 'p-2', kind: 'plant', x: 2, z: 2, rot: 0 },
    { id: 'p-3', kind: 'bench', x: 5, z: 2, rot: 0 }, { id: 'p-4', kind: 'desk', x: 6, z: 2, rot: 0 },
    { id: 'p-5', kind: 'stool', x: 8, z: 5, rot: 0 }, { id: 'p-6', kind: 'table', x: 8, z: 5, rot: 0 },
    { id: 'p-7', kind: 'fridge', x: 3, z: 5, rot: 0 }, { id: 'p-8', kind: 'chair', x: 3, z: 5, rot: 0 },
    { id: 'p-9', kind: 'armchair', x: 2, z: 9, rot: 0 }, { id: 'p-10', kind: 'sofa', x: 1, z: 9, rot: 0 },
    { id: 'p-11', kind: 'desk', x: 9, z: 1, rot: 0 }, { id: 'p-12', kind: 'chair', x: 9.5, z: 2, rot: 0 },
  ],
  spawn: { x: 6.5, z: 6.5, dir: 'U' },
};
const START: OfficeDeco = { layout: LAYOUT, mySeat: 'p-5' };
const PILES: ReadonlyArray<readonly [string, string]> = [['p-1', 'p-2'], ['p-3', 'p-4'], ['p-5', 'p-6'], ['p-7', 'p-8'], ['p-9', 'p-10']];

const rectOf = (prop: OfficeProp) => officePropRect(prop)!;
const centre = (prop: OfficeProp) => { const r = rectOf(prop); return { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 }; };
const overlap = (a: OfficeProp, b: OfficeProp) => { const p = rectOf(a), q = rectOf(b); return p.x0 < q.x1 - 0.01 && p.x1 > q.x0 + 0.01 && p.z0 < q.z1 - 0.01 && p.z1 > q.z0 + 0.01; };
const piles = (props: readonly OfficeProp[]) => { let n = 0; for (let i = 0; i < props.length; i++) for (let j = i + 1; j < props.length; j++) if (overlap(props[i], props[j])) n += 1; return n; };

function open(): { store: OfficeDecoStore; saves: OfficeDeco[]; get: (id: string) => OfficeProp; press: (x: number, z: number, add?: boolean) => void; drag: (ax: number, az: number, bx: number, bz: number) => void } {
  const saves: OfficeDeco[] = [];
  const store = new OfficeDecoStore({ initial: START, canEdit: true, onCommit: (deco) => { saves.push(deco); } });
  store.setOn(true);
  return {
    store, saves,
    get: (id) => store.getState().deco.layout.props.find((prop) => prop.id === id)!,
    press: (x, z, add = false) => { store.pointerMove({ x, z }); store.pointerDown({ x, z }, { add }); store.pointerUp(); },
    drag: (ax, az, bx, bz) => { store.pointerMove({ x: ax, z: az }); store.pointerDown({ x: ax, z: az }); store.pointerMove({ x: bx, z: bz }); store.pointerUp(); },
  };
}

test('reading: the overlapped file is taken as it is — nothing is moved apart, nothing is dropped — and released versions read it back', () => {
  assert.equal(sanitizeOfficeDeco(START), START, 'nothing to repair: every piece is on its room\'s floor');
  for (const [a, b] of PILES) assert.ok(overlap(LAYOUT.props.find((p) => p.id === a)!, LAYOUT.props.find((p) => p.id === b)!), `${a} and ${b} stand in each other`);
  const text = JSON.stringify(officeDecoToSaved(START));
  const read = parseOfficeSavedLayout(JSON.parse(text))!;
  assert.deepEqual(read.layout, LAYOUT);
  assert.equal(JSON.stringify(officeDecoToSaved({ layout: read.layout, mySeat: read.mySeat })), text, 'read and written again: the same letters');
  checkOffice(START);
  assertReleasedReadLayout(JSON.parse(text), 'overlapped by an old version');
});

test('walking: a pile is just blocked floor — there is a way to stand beside each one, and walking at a pile never ends inside it', () => {
  const grid = buildOfficeGrid(LAYOUT, officeFurnitureSolids(LAYOUT.props));
  assert.equal(officeHits(grid, LAYOUT.spawn.x, LAYOUT.spawn.z), false, 'the spawn is free');
  for (const [a, b] of PILES) {
    const at = centre(LAYOUT.props.find((p) => p.id === a)!), cx = Math.floor(at.x), cz = Math.floor(at.z), room = officeRoomAt(grid, cx, cz);
    assert.equal(officeCellWalkable(grid, cx, cz), false, `${a}+${b}: the pile's cell is blocked`);
    // 더미를 누르면: 닿는 가까운 빈 칸으로 걸어간다(같은 방이면 길이 있다)
    const free = officeNearestFree(grid, at.x, at.z)!;
    assert.ok(free && officeCellWalkable(grid, Math.floor(free.x), Math.floor(free.z)), `${a}+${b}: a free cell next to the pile`);
    const from = room === 0 ? LAYOUT.spawn : { x: 6.5, z: 9.5 };
    assert.ok(findOfficePath(grid, from.x, from.z, Math.floor(free.x), Math.floor(free.z)), `${a}+${b}: there is a way to the cell beside it`);
    // 더미를 향해 3초 걷는다(키) — 더미 안에 서지 않는다
    const walker = createOfficeWalker({ x: free.x, z: free.z, dir: 'U' });
    const toward = { x: Math.sign(Math.round(at.x - free.x)), z: Math.sign(Math.round(at.z - free.z)) };
    for (let i = 0; i < 180; i++) { stepOfficeWalker(walker, grid, toward, 1 / 60); assert.equal(officeHits(grid, walker.x, walker.z), false, `${a}+${b}: walked into the pile at step ${i}`); }
    // 더미를 눌러 걸어간다(길 찾기) — 끝난 자리도 빈 칸이다
    const sent = sendOfficeWalker(walker, grid, at.x, at.z);
    if (sent) for (let i = 0; i < 600 && (walker.goal || walker.path.length); i++) stepOfficeWalker(walker, grid, { x: 0, z: 0 }, 1 / 60);
    assert.equal(officeHits(grid, walker.x, walker.z), false);
  }
  // 누가 더미 안에 서 있게 되면(가구가 내 위에 놓였을 때와 같다) 가까운 빈 칸으로 빠져나온다
  const stuck = createOfficeWalker({ x: 2.5, z: 2.5, dir: 'D' });
  stepOfficeWalker(stuck, grid, { x: 0, z: 0 }, 1 / 60);
  assert.equal(officeHits(grid, stuck.x, stuck.z), false, 'standing in a pile, one is put on free floor');
});

test('sitting: a seat buried in another piece is still a seat, and standing up from it lands on free floor of the same room', () => {
  const grid = buildOfficeGrid(LAYOUT, officeFurnitureSolids(LAYOUT.props)), seats = officeSeats(LAYOUT.props);
  // 스툴(테이블에 묻힘) · 의자(냉장고에 묻힘) · 벤치 두 자리(책상에 묻힘) · 안락의자와 소파(서로 묻힘) · 멀쩡한 의자
  for (const id of ['p-5', 'p-8', 'p-12', 'p-9']) assert.ok(seats.some((seat) => seat.id === id), `${id} is a seat`);
  assert.ok(seats.filter((seat) => seat.id.startsWith('p-3#')).length >= 2 && seats.some((seat) => seat.id.startsWith('p-10#')));
  for (const seat of seats) {
    const room = officeRoomAt(grid, Math.floor(seat.x), Math.floor(seat.z));
    assert.ok(room >= 0, `${seat.id} is on a floor`);
    for (const step of [{ x: 0, z: -1 }, { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }]) {
      const spot = officeStandSpot(grid, seat, step)!;
      assert.ok(spot, `${seat.id}: a place to stand up to`);
      assert.equal(officeHits(grid, spot.x, spot.z), false, `${seat.id}: one stands up onto free floor`);
      assert.equal(officeRoomAt(grid, Math.floor(spot.x), Math.floor(spot.z)), room, `${seat.id}: in the room of the seat (not behind a wall)`);
    }
  }
  // 내 자리(테이블에 묻힌 스툴)에는 내 책상이 없다 — 테이블은 책상이 아니다. 없다는 것일 뿐 던지지 않는다.
  assert.equal(officeMyDeskOf(LAYOUT.props, 'p-5', grid), null);
  assert.equal(officeMyDeskOf(LAYOUT.props, 'p-12', grid)?.id, 'p-11', 'the untouched chair still finds its desk');
});

test('picking and moving: the top piece is picked and dragged out, then the one underneath; a pile cannot be turned in place but says why', () => {
  const { store, saves, get, press, drag } = open();
  const before = piles(LAYOUT.props);
  assert.equal(before, 5);
  // 서랍장 + 화분: 위의 것은 나중에 놓인 화분
  press(2.5, 2.5);
  assert.equal(store.getState().edit.selectedId, 'p-2');
  assert.equal(officePickProp(LAYOUT.props, 2.5, 2.5)?.id, 'p-2');
  drag(2.5, 2.5, 1.5, 4.5);
  assert.deepEqual([get('p-2').x, get('p-2').z], [1, 4], 'the plant is dragged out to free floor');
  assert.equal(saves.length, 1);
  assert.equal(piles(store.getState().deco.layout.props), before - 1, 'one pile fewer');
  press(2.5, 2.5);
  assert.equal(store.getState().edit.selectedId, 'p-1', 'now the drawer that was underneath is picked');
  // 냉장고 + 의자: 겹친 채로는 돌리지 못한다(까닭을 알린다). 끌어내면 돌릴 수 있다.
  press(3.5, 5.5);
  assert.equal(store.getState().edit.selectedId, 'p-8');
  store.rotate();
  assert.equal(get('p-8').rot, 0);
  assert.match(store.getState().edit.message, /겹쳐요/);
  assert.equal(saves.length, 1, 'a refused turn saves nothing');
  drag(3.5, 5.5, 5.5, 5.5);
  assert.deepEqual([get('p-8').x, get('p-8').z], [5, 5]);
  store.rotate();
  assert.equal(get('p-8').rot, 1, 'out of the pile it turns');
  // 겹친 자리로 되돌려 놓을 수는 없다: 새로 겹치게 두지 않는다
  const moved = get('p-8');
  drag(5.5, 5.5, 3.5, 5.5);
  assert.equal(get('p-8'), moved, 'it cannot be dropped back onto the fridge');
  assert.match(store.getState().edit.message, /겹쳐요|놓을 수 없/);
  // 다른 가구를 더미 위에 놓을 수도 없다
  store.cancel(); store.choose('bin');
  const count = store.getState().deco.layout.props.length;
  press(8.5, 5.5);
  assert.equal(store.getState().deco.layout.props.length, count, 'nothing new goes onto the stool+table pile');
  store.cancel();
  checkOffice(store.getState().deco);
  // 끝까지 되돌리면 읽은 그대로
  while (store.getState().canUndo) store.undo();
  assert.equal(JSON.stringify(store.getState().deco), JSON.stringify(START));
});

test('a pile picked together moves, turns and is copied as one — still one on the other — and my seat in it stays mine', () => {
  const { store, saves, get, drag } = open();
  // 네모로 스툴 + 테이블을 함께 잡는다(빈 바닥에서 끌기 시작한다)
  drag(7.2, 4.4, 9.6, 6.6);
  assert.deepEqual([...store.getState().picked].sort(), ['p-5', 'p-6']);
  assert.equal(store.nudge(1, 0), true);
  assert.deepEqual([get('p-5').x, get('p-6').x], [9, 9], 'both moved one cell');
  assert.ok(overlap(get('p-5'), get('p-6')), 'still one on the other');
  assert.equal(store.getState().deco.mySeat, 'p-5');
  store.rotate();
  assert.match(store.getState().edit.message, /^돌렸어요/);
  assert.ok(overlap(get('p-5'), get('p-6')), 'turned as one');
  const count = store.getState().deco.layout.props.length;
  store.duplicateSelected();
  const made = store.getState().deco.layout.props.slice(count);
  assert.equal(made.length, 2, 'copied as one');
  assert.ok(overlap(made[0], made[1]), 'the copy is the same pile');
  assert.ok(!made.some((prop) => overlap(prop, get('p-5')) || overlap(prop, get('p-6'))), 'beside the original, not on it');
  assert.equal(store.getState().deco.mySeat, 'p-5', 'my seat stays the stool I chose');
  assert.equal(saves.length, 3);
  checkOffice(store.getState().deco);
  const text = JSON.stringify(officeDecoToSaved(store.getState().deco));
  assertReleasedReadLayout(JSON.parse(text), 'overlapped, then edited');
  for (let i = 0; i < 3; i++) store.undo();
  assert.equal(JSON.stringify(store.getState().deco), JSON.stringify(START));
  assert.equal(store.getState().canUndo, false);
});
