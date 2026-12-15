import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout, OfficeProp } from '../src/shared/officeLayout.ts';
import { parseOfficeMove } from '../src/shared/officeLive.ts';
import {
  closestClubSeat, clubTaken, officeClubTableKey, officeClubTables, planClubSeats, temporaryClubTable, withClubTable,
} from '../src/features/office/domain/officeClubSeats.ts';
import { officeFurnitureSolids } from '../src/features/office/domain/officeFurniture.ts';
import { buildOfficeGrid, officeCellWalkable, officeHits } from '../src/features/office/domain/officeGrid.ts';
import { createOfficeWalker } from '../src/features/office/domain/officeMove.ts';
import { OfficeMoveReporter, applyOfficeMove, createOfficeRemote } from '../src/features/office/domain/officeRemote.ts';

const board = (id: string, x: number, rot: OfficeProp['rot'] = 0): OfficeProp => ({ id, kind: 'gameboard', x, z: 1, rot });
const a = board('a', 1), b = board('b', 9, 3), tables = officeClubTables([a, b]);
const key = officeClubTableKey(b.id), seats = tables.find(t => t.key === key)!.seats;
const human = (id: string) => ({ id, bot: false });
const player = human('player'), peer = human('peer'), bot = { id: 'bot-1', bot: true };
const mapOf = (layout: OfficeLayout) => buildOfficeGrid(layout, officeFurnitureSolids(layout.props));

test('게임 단추는 먼 탁자까지 이동하고 가까운 빈 의자부터 고른다. F는 사거리 안에서만 가능하다', () => {
  const far = { x: 30, z: 5 };
  const chosen = closestClubSeat(tables, far, new Set());
  assert.ok(chosen && seats.includes(chosen));
  assert.equal(closestClubSeat(tables, far, new Set(), 1.45), undefined);
  assert.equal(closestClubSeat(tables, chosen, new Set(), 1.45), chosen);
  assert.notEqual(closestClubSeat(tables, chosen, new Set([chosen.id])), chosen);
  const full = new Set(seats.map(s => s.id));
  assert.ok(closestClubSeat(tables, far, full)?.id.startsWith('a#'));
  assert.equal(closestClubSeat([], far, full), undefined);
});

test('방장의 탁자에 실참가자를 먼저 앉히고 봇은 남는 자리에 앉힌다. 두 PC의 가구 순서와 현 위치는 무관하다', () => {
  const roster = [player, bot, peer];
  const occupied = [{ id: 'guest', seat: seats[0].id }];
  const mine = planClubSeats(tables, key, roster, [...occupied, { id: peer.id, seat: seats[1].id }], player.id, 'a#1');
  const theirs = planClubSeats(officeClubTables([b, a]), key, roster, [...occupied, { id: player.id, seat: 'a#1' }], peer.id, seats[1].id);
  assert.deepEqual(mine, theirs);
  assert.deepEqual([...mine.keys()], [player.id, peer.id, bot.id]);
  assert.deepEqual([...mine.values()], seats.slice(1, 4));
  const crowded = seats.slice(2).map(s => ({ id: s.id, seat: s.id }));
  const overflow = planClubSeats(tables, key, roster, crowded, player.id, null);
  assert.ok(overflow.get(bot.id)?.id.startsWith('a#'));
  const last = planClubSeats(officeClubTables([b]), key, roster, crowded, player.id, null);
  assert.equal(last.size, 2);
  assert.equal(last.has(bot.id), false);
});

test('동시에 한 자리에 앉아도 양쪽이 서로 같은 방향으로 계속 비키지 않는다', () => {
  const seat = seats[0].id;
  assert.equal(clubTaken([{ id: 'z', seat }], 'a', seat).has(seat), false);
  assert.equal(clubTaken([{ id: 'a', seat }], 'z', seat).has(seat), true);
  assert.equal(clubTaken([{ id: 'z', seat }], 'a', null).has(seat), true);
  const roster = [player, peer];
  for (const outsider of ['a', 'z']) {
    const occupied = { id: outsider, seat };
    const mine = planClubSeats(tables, key, roster, [occupied], player.id, seat);
    const theirs = planClubSeats(tables, key, roster, [occupied, { id: player.id, seat }], peer.id, null);
    assert.deepEqual(mine, theirs);
    assert.equal(mine.get(player.id)?.id === seat, outsider === 'z');
  }
});

test('기본 배치에는 이용 중에만 3×3 임시 탁자가 생긴다. 원래 배치와 지도에는 손대지 않는다', () => {
  const layout = DEFAULT_OFFICE_LAYOUT, grid = mapOf(layout), saved = structuredClone(layout);
  const prop = temporaryClubTable(layout, grid);
  assert.ok(prop);
  assert.deepEqual(prop, temporaryClubTable(structuredClone(layout), mapOf(layout)));
  const occupied = withClubTable(grid, prop);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const x = prop.x + i, z = prop.z + j;
    assert.equal(officeCellWalkable(grid, x, z), true);
    assert.equal(officeCellWalkable(occupied, x, z), false);
    assert.equal(officeHits(occupied, x + .5, z + .5), true);
  }
  assert.equal(officeHits(occupied, layout.spawn.x, layout.spawn.z), false);
  assert.deepEqual(layout, saved);
  assert.equal(temporaryClubTable({ ...layout, props: [a] }, grid), null);
  const tiny: OfficeLayout = { ...layout, rooms: [{ ...layout.rooms[0], rects: [{ x: 0, z: 0, w: 2, d: 2 }] }], props: [], wallItems: [] };
  const outdoor: OfficeLayout = { ...layout, rooms: layout.rooms.map(room => ({ ...room, kind: 'terrace' })) };
  for (const invalid of [tiny, outdoor]) assert.equal(temporaryClubTable(invalid, mapOf(invalid)), null);
});

test('임시 탁자가 다른 방의 문을 가릴 수밖에 없다면 설치하지 않는다', () => {
  const base = DEFAULT_OFFICE_LAYOUT, room = base.rooms[0];
  const layout: OfficeLayout = {
    ...base, spawn: { x: .5, z: .5, dir: 'D' }, props: [], wallItems: [],
    rooms: [
      { ...room, rects: [{ x: 0, z: 0, w: 3, d: 4 }] },
      { ...room, id: 'side', rects: [{ x: 0, z: 4, w: 3, d: 2 }] },
    ],
  };
  assert.ok(temporaryClubTable(layout, mapOf(layout)));
  layout.wallItems = [{ id: 'door', kind: 'door', side: 'N', line: 4, from: 1, to: 2, y0: 0, y1: 2.2 }];
  assert.equal(temporaryClubTable(layout, mapOf(layout)), null);
});

test('원거리 착석과 나가기는 OfficeLive의 기존 앉기·서기 패킷을 통해 다른 사무실 화면에도 전달된다', () => {
  const layout = DEFAULT_OFFICE_LAYOUT, grid = mapOf(layout);
  const table = temporaryClubTable(layout, grid)!;
  const chairs = officeClubTables([table])[0].seats;
  const walker = createOfficeWalker(layout.spawn), reporter = new OfficeMoveReporter();
  const remote = createOfficeRemote({ s: 'session1', u: 'player' }, reporter.stand({ walker, seat: null }, 0));
  for (const chair of chairs) {
    Object.assign(walker, { x: chair.x, z: chair.z, dir: chair.face });
    const sit = reporter.stand({ walker, seat: chair.id }, 1000);
    const message = parseOfficeMove(JSON.parse(JSON.stringify(sit)));
    assert.ok(message && message.k === 'c');
    applyOfficeMove(remote, message, grid, chairs);
    assert.equal(remote.seat, chair.id);
    assert.equal(remote.walker.dir, chair.face);
    Object.assign(walker, layout.spawn);
    const stand = reporter.stand({ walker, seat: null }, 2000);
    assert.equal(stand.k, 's');
    applyOfficeMove(remote, stand, grid, chairs);
    assert.equal(remote.seat, null);
  }
});
