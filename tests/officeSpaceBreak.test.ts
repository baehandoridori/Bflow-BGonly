/**
 * 독립 검증(2차 2-1): 붙여 깐 바닥 · 합친 방 · 걷어 낸 바닥을 '깨뜨리려는' 장면들.
 * 만든 쪽의 테스트(officeFloorJoin · officeWalls · officeFloorFuzz)가 이미 덮은 것은 뺐고, 덮지 못한 것만 남겼다.
 * 앞의 넷은 실제로 깨졌던 것의 가장 작은 재현이다(이 파일과 함께 고쳤다).
 *
 * 편집은 화면이 쓰는 길 그대로(OfficeDecoStore 에 마우스를 눌러 끌고 떼기) 하고, 결과는 tests/helpers/officeSpaceProbe.ts 의
 * 자로 잰다 — 따로 셈한 칸 지도와, 장면에 실제로 선 벽 상자 · 걷기 · 가스를 견준다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_OFFICE_LAYOUT, OFFICE_MAX_RECTS_PER_ROOM, officeSavedLayoutProblem, parseOfficeSavedLayout } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp, OfficeRect, OfficeWallItem } from '../src/shared/officeLayout.ts';
import { officeDefaultDeco, officePropFits } from '../src/features/office/domain/officeDeco.ts';
import type { OfficeDeco } from '../src/features/office/domain/officeDeco.ts';
import { OfficeDecoStore } from '../src/features/office/domain/officeDecoStore.ts';
import { officeFurnitureSolids } from '../src/features/office/domain/officeFurniture.ts';
import { OfficeGas, officeFart } from '../src/features/office/domain/officeGas.ts';
import { OFFICE_BODY_RADIUS, buildOfficeGrid, officeHits } from '../src/features/office/domain/officeGrid.ts';
import { createOfficeWalker, sendOfficeWalker, stepOfficeWalker } from '../src/features/office/domain/officeMove.ts';
import { findOfficePath } from '../src/features/office/domain/officePath.ts';
import { OFFICE_FLOOR_REFUSAL, officeFloorErase, officeFloorPaint, officeRoomNeighbors, officeRoomsMerge } from '../src/features/office/domain/officeRooms.ts';
import { bodyClear, createProbeScene, modelComponents, ownerAt, probeOffice, spaceModel } from './helpers/officeSpaceProbe.ts';

const scene = createProbeScene();
/** 씨앗이 정해진 난수(xorshift32). */
function randomOf(seed: number): () => number {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 0x100000000; };
}

function decoOf(rooms: OfficeRect[][], wallItems: OfficeWallItem[] = [], props: OfficeProp[] = []): OfficeDeco {
  const first = rooms[0][0];
  const layout: OfficeLayout = {
    version: 1,
    rooms: rooms.map((rects, i) => ({ id: `room-${i + 1}`, name: i === 0 ? '사무실' : `방 ${i + 1}`, rects, floor: i % 2 ? '#b08b63' : '#8a6f5a', wall: i % 2 ? '#ece7dc' : '#cfc8ba' })),
    wallItems, props, spawn: { x: first.x + 0.5, z: first.z + 0.5, dir: 'D' },
  };
  return { layout, mySeat: null };
}

/** 한솔의 배치 사본(사무실과, 붙여 깔았는데 '방 2'가 된 바닥). */
function hansolDeco(): OfficeDeco {
  const file = parseOfficeSavedLayout(JSON.parse(readFileSync(new URL('./fixtures/office/layout-split-rooms-2026-12.json', import.meta.url), 'utf8')));
  assert.ok(file);
  return { layout: file.layout, mySeat: file.mySeat };
}

interface Session { store: OfficeDecoStore; saved: () => OfficeDeco | null; commits: () => number }

function open(initial: OfficeDeco, stander?: { x: number; z: number }): Session {
  let saved: OfficeDeco | null = null, commits = 0;
  const store = new OfficeDecoStore({ initial, canEdit: true, onCommit: (deco) => { saved = deco; commits += 1; } });
  if (stander) store.setStanders(() => [stander]);
  store.setOn(true);
  return { store, saved: () => saved, commits: () => commits };
}

const at = (cx: number, cz: number) => ({ x: cx + 0.5, z: cz + 0.5 });

/** 바닥 도구로 칸 (ax, az) 에서 (bx, bz) 까지 끈다. */
function paint(store: OfficeDecoStore, ax: number, az: number, bx: number, bz: number, mode: 'join' | 'new' = 'join'): string {
  store.setTool('floor'); store.setFloorMode(mode);
  store.pointerDown(at(ax, az)); store.pointerMove(at(bx, bz)); store.pointerUp();
  return store.getState().edit.message;
}

function erase(store: OfficeDecoStore, ax: number, az: number, bx: number, bz: number): string {
  store.setTool('erase');
  store.pointerDown(at(ax, az)); store.pointerMove(at(bx, bz)); store.pointerUp();
  return store.getState().edit.message;
}

function click(store: OfficeDecoStore, cx: number, cz: number): string {
  store.setTool('floor'); store.setFloorMode('join');
  store.pointerDown(at(cx, cz)); store.pointerUp();
  return store.getState().edit.message;
}

/** 벽에 하나 붙인다: 그 벽의 발치를 누른다. */
function hang(store: OfficeDecoStore, kind: OfficeWallItem['kind'], x: number, z: number): string {
  store.setTool('wall');
  if (store.getState().edit.wallKind !== kind) store.chooseWall(kind);
  store.pointerMove({ x, z }); store.pointerDown({ x, z }); store.pointerUp();
  return store.getState().edit.message;
}

const layoutOf = (store: OfficeDecoStore) => store.getState().deco.layout;
const pathBetween = (layout: OfficeLayout, a: [number, number], b: [number, number]) => findOfficePath(buildOfficeGrid(layout), a[0] + 0.5, a[1] + 0.5, b[0], b[1]);

/** 이 배치가 약속을 모두 지키는지(tests/helpers/officeSpaceProbe.ts 의 ①~⑧). */
function sound(layout: OfficeLayout, seed = 1): void {
  assert.deepEqual(probeOffice(layout, randomOf(seed), { scene }), []);
}

/** 저장 파일로 적었다 읽어도 같은 배치인지. */
function roundTrips(deco: OfficeDeco): void {
  const file = { version: 1, layout: deco.layout, mySeat: deco.mySeat };
  assert.equal(officeSavedLayoutProblem(file), null);
  assert.deepEqual(parseOfficeSavedLayout(JSON.parse(JSON.stringify(file))), file);
}

// ─── 실제로 깨졌던 것 ───

test('방 안에서 끌기 시작해 옆방을 건너 그 너머 빈 땅까지 깔면, 새 바닥은 실제로 닿은 방에 벽 없이 붙는다(시작한 방의 떨어진 섬이 되지 않는다)', () => {
  // 방 1(위) | 방 2(아래). 방 1 안에서 아래로 끌어 방 2 를 지나 그 아래 빈 땅 두 줄까지 잡는다.
  // 고치기 전: 새 바닥이 '사무실'의 것이 돼, 닿아 있는 방 2 와는 벽으로 갈리고 사무실에서는 걸어갈 수 없는 섬이 됐다.
  const { store } = open(decoOf([[{ x: 0, z: 0, w: 4, d: 3 }], [{ x: 0, z: 3, w: 4, d: 3 }]]), { x: 0.5, z: 0.5 });
  const message = paint(store, 1, 1, 2, 7);
  const layout = layoutOf(store), model = spaceModel(layout);
  assert.equal(ownerAt(model, 1, 6), 1, `새 바닥은 닿은 방(방 2)의 것이다 — ${message}`);
  assert.ok(pathBetween(layout, [1, 4], [2, 7]), '방 2 에서 새 바닥으로 걸어간다');
  assert.equal(modelComponents(model).count, 2, '방은 여전히 둘(사이 벽은 그대로), 섬은 없다');
  assert.equal(message, '넓혔어요: 방 2(4칸).');
  assert.equal(store.getState().edit.roomIndex, 1, '넓어진 방이 골라진다');
  sound(layout, 22);

  // 한솔의 배치: 사무실의 통로에서 끌기 시작해 '방 2'를 지나 그 아래까지.
  // 이 끌기는 두 덩어리를 깐다 — 통로 옆의 빈칸 하나(사무실에 닿음)와 방 2 아래의 네 칸(방 2 에만 닿음). 덩어리마다 닿은 방에 붙는다.
  const before = hansolDeco(), hansol = open(before, { x: 7.5, z: 8.5 });
  const both = paint(hansol.store, 3, 11, 4, 15);
  const after = layoutOf(hansol.store), afterModel = spaceModel(after);
  assert.equal(ownerAt(afterModel, 4, 11), 0, '통로 옆의 빈칸은 사무실');
  assert.deepEqual([ownerAt(afterModel, 3, 14), ownerAt(afterModel, 4, 15)], [1, 1], '방 2 아래의 칸은 방 2');
  assert.match(both, /^넓혔어요: 사무실 · 방 2\(5칸\)\./);
  assert.ok(pathBetween(after, [6, 13], [4, 15]));
  assert.equal(modelComponents(afterModel).count, 2);
  assert.equal(hansol.store.getState().edit.roomIndex, 0, '고른 방은 끌기 시작한 방');
  roundTrips(hansol.store.getState().deco);
  sound(after, 23);
  hansol.store.undo();
  assert.deepEqual(layoutOf(hansol.store), before.layout, '되돌리기 한 번으로 두 방 모두 돌아온다');

  // 빈 땅에서 시작해 두 방을 가로질러 반대쪽 빈 땅까지: 양쪽 덩어리가 저마다 닿은 방에 붙는다.
  const across = open(decoOf([[{ x: 0, z: 0, w: 3, d: 3 }], [{ x: 3, z: 0, w: 3, d: 3 }]]));
  const crossed = paint(across.store, -2, 1, 7, 1);
  const crossedModel = spaceModel(layoutOf(across.store));
  assert.deepEqual([ownerAt(crossedModel, -2, 1), ownerAt(crossedModel, 7, 1)], [0, 1], crossed);
  assert.equal(modelComponents(crossedModel).count, 2);
  sound(layoutOf(across.store), 25);

  // 달라지지 않은 것: 새로 깔린 칸이 시작한 방에 닿으면 그 방의 것이고(다른 방과는 벽), '새 방으로'는 덩어리가 나뉘어도 방 하나다.
  const start = decoOf([[{ x: 0, z: 0, w: 4, d: 4 }], [{ x: 6, z: 0, w: 4, d: 4 }]]);
  const inside = officeFloorPaint(start, { x: 3, z: 0, w: 3, d: 4 }, 0, { start: { x: 3, z: 0 } });
  assert.deepEqual(inside.ok && [inside.room, inside.joined, inside.walled], [0, [0], [1]]);
  const fresh = officeFloorPaint(decoOf([[{ x: 0, z: 0, w: 3, d: 3 }]]), { x: -2, z: 1, w: 7, d: 1 }, -1, { mode: 'new' });
  assert.deepEqual(fresh.ok && [fresh.created, fresh.room, fresh.joined, fresh.cells], [true, 1, [1], 4]);
});

test('문 둘을 나란히 붙여 달면 넓은 문 하나가 된다: 사이에 기둥이 서지 않고 한가운데로 걸어 지나간다', () => {
  // 고치기 전: 문과 문 사이에 문틀 기둥 둘이 서 있었고, 캐릭터는 그 기둥을 뚫고 지나갔다(보이는데 막지 않는 것).
  const { store } = open(decoOf([[{ x: 0, z: 0, w: 6, d: 3 }], [{ x: 0, z: 3, w: 6, d: 3 }]]), { x: 0.5, z: 0.5 });
  for (const x of [1.5, 2.5, 3.5]) assert.match(hang(store, 'door', x, 3.2), /붙였어요: 문/);
  const layout = layoutOf(store), grid = buildOfficeGrid(layout);
  assert.equal(layout.wallItems.length, 3);
  for (const x of [2, 3]) assert.equal(officeHits(grid, x, 3), false, `문 사이 x=${x} 에 설 수 있다`);
  // 거기에 보이는 상자가 없다(④ 보이는 벽 속에는 설 수 없다), 세 칸 문의 양 끝에는 기둥이 있다.
  sound(layout, 26);
  const me = createOfficeWalker({ x: 2, z: 1.5, dir: 'D' });
  for (let frame = 0; frame < 120; frame++) stepOfficeWalker(me, grid, { x: 0, z: 1 }, 1 / 60);
  assert.ok(me.z > 4 && Math.abs(me.x - 2) < 1e-9, `문 사이로 곧장 내려간다 — (${me.x}, ${me.z})`);
});

test('겹쳐 적힌 옛 배치(두 방의 네모가 겹침)에서 걷어 낸 칸은 뒤 방의 바닥으로 되살아나지 않는다', () => {
  // 손으로 고친 파일에서만 나오는 모양: 방 2 의 네모가 방 1 과 두 줄 겹친다. 겹친 칸은 앞선 방(방 1)의 것이다.
  // 고치기 전: 방 1 의 칸만 지워져, 걷어 냈다는 그 칸이 방 2 의 바닥으로 그대로 남았다.
  const deco = decoOf([[{ x: 0, z: 0, w: 4, d: 4 }], [{ x: 0, z: 2, w: 4, d: 4 }]]);
  assert.equal(ownerAt(spaceModel(deco.layout), 1, 3), 0);
  const result = officeFloorErase(deco, { x: 0, z: 2, w: 4, d: 2 }, []);
  assert.ok(result.ok);
  const model = spaceModel(result.deco.layout);
  for (let cx = 0; cx < 4; cx++) for (const cz of [2, 3]) assert.equal(ownerAt(model, cx, cz), -1, `걷어 낸 칸 (${cx}, ${cz})`);
  assert.equal(result.cells, 8);
  assert.deepEqual(result.deco.layout.rooms.map((room) => room.rects), [[{ x: 0, z: 0, w: 4, d: 2 }], [{ x: 0, z: 4, w: 4, d: 2 }]]);
  sound(result.deco.layout, 24);
  // 겹친 자리 밖을 걷어 낼 때는 뒤 방의 네모를 건드리지 않는다(읽은 그대로 둔다).
  const elsewhere = officeFloorErase(deco, { x: 0, z: 0, w: 4, d: 1 }, []);
  assert.ok(elsewhere.ok);
  assert.equal(elsewhere.deco.layout.rooms[1], deco.layout.rooms[1]);
});

test('방 모양의 한도에 걸려 한 칸을 못 붙였을 때는 그 까닭을 알린다(“한 번 눌러도 붙는다”고 하지 않는다)', () => {
  // 빗 모양: 등뼈 한 줄에 한 칸짜리 이를 하나 걸러 하나씩 눌러 단다. 이 하나가 네모 하나다.
  const { store } = open(decoOf([[{ x: 0, z: 0, w: 64, d: 1 }]]), { x: 0.5, z: 0.5 });
  let teeth = 0, refusal = '';
  for (let x = 0; x < 64; x += 2) {
    const before = layoutOf(store), message = click(store, x, 1);
    if (layoutOf(store) === before) { refusal = message; break; }
    teeth += 1;
  }
  assert.equal(teeth, OFFICE_MAX_RECTS_PER_ROOM - 1);
  assert.equal(layoutOf(store).rooms[0].rects.length, OFFICE_MAX_RECTS_PER_ROOM);
  assert.equal(refusal, OFFICE_FLOOR_REFUSAL.complex);
  roundTrips(store.getState().deco);
  // 바닥에서 떨어진 빈칸을 누른 것은 여전히 '끌어서 잡아 주세요'다.
  assert.match(click(store, 10, 5), /끌어서 네모를 잡아 주세요/);
});

// ─── 깨지지 않았지만, 만든 쪽의 테스트가 보지 않은 것 ───

test('보드가 붙은 바깥벽 너머로 이어 깔기: 벽이 없어진 구간에 붙어 있던 것만 떼어지고, 되돌리면 돌아온다', () => {
  const { store } = open(officeDefaultDeco(), { x: 7.5, z: 8.5 });
  // 화이트보드(x 5~10) 뒤쪽에만 깐다: 그 구간의 북쪽 벽이 없어진다.
  const message = paint(store, 5, -3, 9, -1);
  assert.match(message, /이어 붙였어요: 사무실\(15칸\)/);
  assert.match(message, /붙어 있던 것 1개는 뗐어요/);
  const layout = layoutOf(store);
  assert.deepEqual(layout.wallItems.map((item) => item.id), ['terrace-1', 'notice-1', 'calendar-1', 'window-1']);
  assert.ok(pathBetween(layout, [7, 8], [7, -3]), '보드가 있던 자리를 지나 새 바닥으로 걸어간다');
  sound(layout, 12);
  store.undo();
  assert.deepEqual(layoutOf(store), DEFAULT_OFFICE_LAYOUT);
});

test('가구와 벽: 두 방에 걸친 자리에는 가구를 놓을 수 없고, 합친 뒤에는 옛 벽 자리 위에 놓을 수 있다', () => {
  const { store } = open(decoOf([[{ x: 0, z: 0, w: 4, d: 4 }], [{ x: 4, z: 0, w: 4, d: 4 }]]), { x: 0.5, z: 0.5 });
  const sofa = { kind: 'sofa', x: 3, z: 1, rot: 0 as const };
  assert.equal(officePropFits(store.getGrid(), [], sofa), false, '벽을 가로지르는 자리');
  store.pickRoom(0); store.mergeRoom(1);
  assert.equal(officePropFits(store.getGrid(), [], sofa), true);
  store.setTool('prop'); store.choose('sofa');
  store.pointerMove({ x: 4, z: 1.5 }); store.pointerDown({ x: 4, z: 1.5 }); store.pointerUp();
  assert.equal(layoutOf(store).props.length, 1);
  // 합치기를 되돌리려면 가구 놓기부터 되돌려진다 — 벽이 가구를 지나가는 배치는 생기지 않는다.
  store.undo();
  assert.deepEqual([layoutOf(store).props.length, layoutOf(store).rooms.length], [0, 1]);
  store.undo();
  assert.equal(layoutOf(store).rooms.length, 2);
  store.redo(); store.redo();
  const grid = buildOfficeGrid(layoutOf(store), officeFurnitureSolids(layoutOf(store).props));
  assert.equal(layoutOf(store).props.length, 1);
  assert.equal(officeHits(grid, 4, 1.5), true, '가구가 선 자리는 막힌다');
  sound(layoutOf(store), 15);
});

test('벽이 되살아날 때: 합친 자리(옛 벽 선 위)에 서 있다가 되돌려도 벽 속에 갇히지 않는다', () => {
  const me = createOfficeWalker({ x: 0.5, z: 0.5, dir: 'D' });
  const { store } = open(decoOf([[{ x: 0, z: 0, w: 4, d: 4 }], [{ x: 0, z: 4, w: 4, d: 4 }], [{ x: 4, z: 0, w: 4, d: 8 }]]), me);
  store.pickRoom(0); store.mergeRoom(1); store.pickRoom(0); store.mergeRoom(1);
  assert.equal(layoutOf(store).rooms.length, 1);
  // 세 방이 만나던 꼭짓점 바로 위에 선다.
  me.x = 4; me.z = 4;
  assert.equal(officeHits(store.getGrid(), me.x, me.z), false);
  store.undo(); store.undo();
  assert.equal(officeHits(store.getGrid(), me.x, me.z), true, '되살아난 벽 한가운데');
  // 무대는 배치가 바뀌면 찍어 둔 길을 버리고 다음 장에서 걷게 한다.
  me.path = []; me.goal = null;
  stepOfficeWalker(me, store.getGrid(), { x: 0, z: 0 }, 1 / 60);
  assert.equal(officeHits(store.getGrid(), me.x, me.z), false);
  assert.equal(bodyClear(spaceModel(layoutOf(store)), me.x, me.z), true);
  // 발밑 바닥이 '다시 하기'로 사라져도 같다.
  const solo = open(decoOf([[{ x: 0, z: 0, w: 6, d: 3 }]]), me);
  me.x = 0.5; me.z = 0.5;
  erase(solo.store, 4, 0, 5, 2);
  solo.store.undo();
  me.x = 5.5; me.z = 1.5;
  solo.store.redo();
  assert.equal(ownerAt(spaceModel(layoutOf(solo.store)), 5, 1), -1);
  me.path = []; me.goal = null;
  stepOfficeWalker(me, solo.store.getGrid(), { x: 0, z: 0 }, 1 / 60);
  assert.equal(bodyClear(spaceModel(layoutOf(solo.store)), me.x, me.z), true);
});

test('세 방이 만나는 곳에서 둘만 합치기: 방 번호가 밀려도 남은 벽·문·고른 방·공기가 맞는다', () => {
  const three = () => decoOf([[{ x: 0, z: 0, w: 4, d: 4 }], [{ x: 4, z: 0, w: 4, d: 4 }], [{ x: 0, z: 4, w: 8, d: 4 }]]);
  const { store } = open(three(), { x: 0.5, z: 0.5 });
  assert.match(hang(store, 'door', 1.5, 4.2), /붙였어요: 문/);
  assert.match(hang(store, 'door', 5.5, 4.2), /붙였어요: 문/);
  assert.match(hang(store, 'door', 4.2, 2.5), /붙였어요: 문/);
  sound(layoutOf(store), 19);
  // 가운데 방(1)을 고르고 앞 방(0)을 들인다: 합쳐진 방은 앞자리(0)에 놓이고 이름은 고른 방 것이다. 남쪽 방은 2 → 1 로 밀린다.
  store.setTool('floor'); store.pickRoom(1); store.mergeRoom(0);
  const after = layoutOf(store);
  assert.deepEqual(after.rooms.map((room) => room.name), ['방 2', '방 3']);
  assert.equal(store.getState().edit.roomIndex, 0);
  assert.deepEqual(officeRoomNeighbors(after.rooms, 0), [1]);
  assert.deepEqual(after.wallItems.map((item) => `${item.side}${item.line}:${item.from}`), ['N4:1', 'N4:5'], '남쪽 방으로 난 문 둘은 남고, 사라진 벽의 문만 떼어진다');
  assert.ok(pathBetween(after, [0, 0], [7, 7]));
  sound(after, 20);
  // 공기: 남쪽 방에서 뀐 것은 방 번호가 밀려도 그 방의 공기로 남고, 합쳐진 북쪽 방은 맑다.
  const gas0 = new OfficeGas(buildOfficeGrid(three().layout), []);
  gas0.fart(officeFart({ x: 4, z: 6.5, dir: 'D' }, '#b5d568'));
  for (let i = 0; i < 300; i++) gas0.tick(1 / 30);
  const south = gas0.airAt(4, 6.5).air;
  assert.ok(south > 0);
  const merged = officeRoomsMerge(three(), 1, 0);
  assert.ok(merged.ok);
  const gas1 = new OfficeGas(buildOfficeGrid(merged.deco.layout), [], gas0);
  assert.ok(Math.abs(gas1.airAt(4, 6.5).air - south) < 1e-9, '남쪽 방의 공기는 그대로');
  assert.equal(gas1.airAt(2, 2).air, 0, '합쳐진 북쪽 방은 맑다');
});

test('걷는 동안: 키로 벽을 따라 밀고 가도, 눌러서 먼 칸으로 가도 몸이 벽이나 빈 땅에 걸치지 않는다(한솔의 배치, 합치기 전과 뒤)', () => {
  const raw = hansolDeco();
  for (const merged of [false, true]) {
    const deco = merged ? (() => { const m = officeRoomsMerge(raw, 0, 1); assert.ok(m.ok); return m.deco; })() : raw;
    const grid = buildOfficeGrid(deco.layout, officeFurnitureSolids(deco.layout.props)), model = spaceModel(deco.layout), random = randomOf(merged ? 77 : 78);
    const me = createOfficeWalker(deco.layout.spawn);
    let reached = 0;
    for (let trip = 0; trip < 60; trip++) {
      if (trip % 2) {
        const input = { x: Math.floor(random() * 3) - 1, z: Math.floor(random() * 3) - 1 };
        for (let frame = 0; frame < 90; frame++) {
          stepOfficeWalker(me, grid, input, 1 / 60);
          assert.ok(bodyClear(model, me.x, me.z), `키 ${input.x},${input.z} 로 걷다가 (${me.x}, ${me.z})`);
        }
      } else {
        const tx = model.x0 + random() * model.w, tz = model.z0 + random() * model.d;
        if (!sendOfficeWalker(me, grid, tx, tz)) continue;
        reached += 1;
        for (let frame = 0; frame < 2000 && (me.goal || me.path.length); frame++) {
          stepOfficeWalker(me, grid, { x: 0, z: 0 }, 1 / 60);
          // 눌러서 가는 첫 구간은 0.25칸마다 찍어서만 살피므로(1차부터) 모서리를 몇 cm 스칠 수 있다. 0.1칸 넘게 들어가면 잡는다.
          assert.ok(bodyClear(model, me.x, me.z, OFFICE_BODY_RADIUS - 0.1), `(${tx}, ${tz}) 로 가다가 (${me.x}, ${me.z})`);
        }
        assert.ok(bodyClear(model, me.x, me.z), `(${tx}, ${tz}) 에 다 와서 (${me.x}, ${me.z})`);
      }
    }
    assert.ok(reached > 5);
    if (merged) {
      // 합친 뒤: 통로(3.5, 11.5)에서 아래 방향키만 눌러 옛 벽 자리(z = 13)를 지나 맨 아래 줄까지 간다.
      me.x = 3.5; me.z = 11.5; me.path = []; me.goal = null;
      for (let frame = 0; frame < 120; frame++) stepOfficeWalker(me, grid, { x: 0, z: 1 }, 1 / 60);
      assert.ok(me.z > 13.5, `아래로 걸어 z ${me.z}`);
    }
  }
});
