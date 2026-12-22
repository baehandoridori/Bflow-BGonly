/** 얼음땡의 기믹(v1.177.0): 방구 가속 · 유령 · 컬링 · 도미노 땡 · 변기 비상구 · 변기 감옥과, 그것을 싣는 소식(11 · 12) · 켜는 조건(tricks). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import type { OfficeSink } from '../src/features/office/domain/officeFlush.ts';
import {
  ACT, CARRIED, CLOG, DASHED, FLYING, GHOST_SMOG, ICE, MARKS_MAX, OUT, PIPE, PIPED, RUN, SLIDE, SMOG, TRICK, FreezeRequest, aimsAtToilet, eventOf, flightAt, freeze,
  freezeOutcome, isIndoor, perform, pipeAt, roams, spawn, stepFreeze, toiletNear, type Packet, type Player, type Tricks,
} from '../src/features/office/club/freezeGame.ts';
import { freezeFrame, readFreeze } from '../src/features/office/club/freezeWire.ts';
import { roomFrames, RoomDecoder } from '../src/features/office/club/clubWire.ts';
import { changeRoom, newRoom, type ClubRoom } from '../src/features/office/club/clubRules.ts';
import { parseOfficeClubFrame } from '../src/shared/officeLive.ts';

const floor = { rooms: [{ id: 'a', name: '사무실', floor: '#473232', wall: '#727171', rects: [{ x: 0, z: 0, w: 24, d: 12 }] }], wallItems: [] };
const near: OfficeSink = { id: 'near', x0: 3, z0: 1, x1: 4, z1: 2 }, far: OfficeSink = { id: 'far', x0: 20, z0: 1, x1: 21, z1: 2 };
const open = buildOfficeGrid(floor), bath = buildOfficeGrid(floor, [near, far]);
const group = (...xs: number[]) => xs.map((x, i) => spawn({ x, z: 6 }, i));
const none = (): Tricks => ({ marks: [], slow: -10_000 });
const kinds = (all: Player[], now: number, tricks: Tricks | null, grid = open, sinks: OfficeSink[] = []) => stepFreeze(grid, all, now, tricks, sinks).map((e) => e.who + e.kind);

test('방구 가속: 한 판에 한 번이고, 구름을 밟은 술래만 2초 콜록거리며 나온 뒤 한동안은 다시 걸리지 않는다', () => {
  const all = group(1, 5, 9), tricks = none();
  assert.deepEqual(perform(open, all, 1, ACT.dash, 1000, tricks), { who: 1, kind: '뿡!' });
  assert.equal(all[1].used, DASHED);
  assert.deepEqual(tricks.marks, [{ kind: SMOG, x: 5, z: 6, at: 1000 }]);
  assert.equal(perform(open, all, 1, ACT.dash, 1500, tricks), null);
  all[1].x = 12;
  assert.deepEqual(kinds(all, 1100, tricks), []);
  all[0].x = 4.4;
  assert.deepEqual(kinds(all, 1200, tricks), ['0콜록!']);
  assert.equal(tricks.slow, 1200 + TRICK.cough);
  assert.deepEqual(kinds(all, tricks.slow + 100, tricks), []);
  assert.deepEqual(kinds(all, tricks.slow + TRICK.relief, tricks), ['0콜록!']);
  assert.deepEqual(kinds(all, 1000 + TRICK.stink, tricks), []);
  assert.equal(tricks.marks.length, 0);
});

test('방구 유령: 잠깐 누웠다 일어나 돌아다니고, 정한 간격으로만 뿌리며, 아무에게도 닿지 않는다', () => {
  const all = group(1, 1.5, 9), tricks = none();
  assert.deepEqual(kinds(all, 100, tricks), ['1잡힘!']);
  assert.equal(roams(all[1], 100 + TRICK.ghost - 1, true), false);
  assert.equal(perform(open, all, 1, ACT.puff, 200, tricks), null);
  assert.equal(tricks.marks.length, 0);
  const up = 100 + TRICK.ghost;
  assert.equal(roams(all[1], up, true), true);
  assert.equal(roams(all[1], up, false), false);
  perform(open, all, 1, ACT.puff, up, tricks);
  perform(open, all, 1, ACT.puff, up + 1000, tricks);
  assert.deepEqual(tricks.marks.map((m) => m.kind), [GHOST_SMOG]);
  // 유령은 얼음을 풀지 못한다.
  freeze(all[2], up);
  all[1].x = 9;
  assert.deepEqual(kinds(all, up + 2000, tricks).filter((e) => e !== '0콜록!'), []);
  assert.equal(all[2].status, ICE);
  assert.equal(freezeOutcome(all, 1000)?.winner, 'hunter');
});

test('얼음 컬링: 밀린 얼음은 술래의 반대쪽으로 쭉 미끄러지고, 뛰는 동료에 닿으면 그 자리에서 풀린다', () => {
  const all = group(1, 2, 20), tricks = none();
  freeze(all[1], 0);
  assert.deepEqual(perform(open, all, 0, ACT.push, 1000, tricks), { who: 1, kind: '밀기' });
  assert.equal(all[1].status, SLIDE);
  assert.equal(all[1].launch?.dir, 'R');
  for (let t = 1000; t < 4000; t += 33) assert.deepEqual(kinds(all, t, tricks), []);
  assert.equal(all[1].status, ICE);
  assert.ok(all[1].x > 6 && all[1].x < 12, String(all[1].x));
  const again = group(1, 2, 6);
  freeze(again[1], 0);
  perform(open, again, 0, ACT.push, 1000, tricks);
  let freed = '';
  for (let t = 1000; t < 4000 && !freed; t += 33) freed = kinds(again, t, tricks)[0] ?? '';
  assert.equal(freed, '1땡!');
  assert.ok(again[1].x > 5 && again[1].x < 6);
});

test('도미노 땡: 나란한 얼음은 한 명만 닿아도 차례로 풀리고, 떨어진 얼음은 그대로다', () => {
  const all = group(1, 9, 10, 11, 12, 15), tricks = none();
  for (const p of all.slice(2)) freeze(p, 0);
  all[1].x = 9.4;
  const seen: string[] = [];
  for (let t = 1000; t < 2000; t += 33) seen.push(...kinds(all, t, tricks));
  assert.deepEqual(seen, ['2땡!', '3땡!', '4땡!']);
  assert.equal(all[5].status, ICE);
  // 기믹이 없는 판에서는 닿은 사람만 풀린다.
  const plain = group(1, 9.4, 10, 11.5);
  for (const p of plain.slice(2)) freeze(p, 0);
  assert.deepEqual(stepFreeze(open, plain, 1000).map((e) => e.who), [2]);
  assert.equal(plain[3].thawAt, undefined);
});

test('변기 비상구: 술래에게서 먼 다른 변기로 솟고, 한 판에 한 번이며, 쓴 변기는 30초 막힌다', () => {
  const all = [spawn({ x: 8, z: 4 }, 0), spawn({ x: 3.5, z: 2.4 }, 1), spawn({ x: 3.4, z: 2.5 }, 2)], tricks = none(), sinks = [near, far];
  assert.deepEqual(perform(bath, all, 1, ACT.dive, 1000, tricks, sinks, null), { who: 1, kind: '변기로!' });
  const p = all[1];
  assert.equal(p.status, PIPE);
  assert.equal(p.used, PIPED);
  assert.ok(isIndoor(bath, p) && p.x > 18, String(p.x));
  assert.ok((pipeAt(p, 1000 + TRICK.dunk - 50).small ?? 1) < .5);
  assert.deepEqual([pipeAt(p, 1000 + TRICK.dunk + 100).x, pipeAt(p, 1000 + TRICK.dunk + 100).gone], [p.x, false]);
  assert.equal(freezeOutcome(all, 1000), null);
  // 막힌 변기에는 다음 사람이 뛰어들지 못한다. 30초가 지나면 풀린다.
  assert.equal(toiletNear(all[2], sinks, tricks.marks, 2000)?.clogged, true);
  assert.equal(perform(bath, all, 2, ACT.dive, 2000, tricks, sinks, null), null);
  assert.deepEqual(kinds(all, 1000 + TRICK.pipe, tricks, bath, sinks), ['1푸하!']);
  assert.equal(p.status, RUN);
  assert.equal(perform(bath, all, 1, ACT.dive, 9000, tricks, sinks, null), null);
  assert.equal(toiletNear(all[2], sinks, tricks.marks, 1000 + TRICK.clog)?.clogged, false);
});

test('변기 비상구: 변기가 하나뿐이면 입구로 솟고, 변기에서 멀면 뛰어들 수 없다', () => {
  const grid = buildOfficeGrid(floor, [near]), all = [spawn({ x: 8, z: 4 }, 0), spawn({ x: 3.5, z: 2.4 }, 1)];
  assert.equal(toiletNear({ x: 3.5, z: 4 }, [near], [], 0), null);
  perform(grid, all, 1, ACT.dive, 1000, none(), [near], { x: 12.5, z: 10.5 });
  assert.ok(Math.hypot(all[1].x - 12.5, all[1].z - 10.5) < 1);
});

test('변기 감옥: 들고 변기에 던져 넣으면 빨려 내려간 뒤에 탈락하고, 빗나가면 예전처럼 얼음이다', () => {
  const all = [spawn({ x: 2.7, z: 3.2 }, 0), spawn({ x: 2.7, z: 3.2 }, 1), spawn({ x: 15, z: 9 }, 2)], tricks = none(), sinks = [near, far];
  all[0].dir = 'U';
  freeze(all[1], 0);
  assert.equal(perform(bath, all, 0, ACT.main, 1000, tricks, sinks)?.kind, '들기');
  assert.equal(all[1].status, CARRIED);
  // 반 칸 비켜 서 있어도 구멍에 맞춰 준다.
  assert.equal(aimsAtToilet(bath, all[0], sinks), true);
  assert.equal(perform(bath, all, 0, ACT.main, 2000, tricks, sinks)?.kind, '던지기');
  assert.equal(all[1].status, FLYING);
  assert.equal(all[1].launch?.x, 3.5);
  const seen: string[] = [];
  for (let t = 2000; t < 5000; t += 33) seen.push(...kinds(all, t, tricks, bath, sinks));
  assert.deepEqual(seen, ['1퐁당!']);
  assert.equal(all[1].status, OUT);
  assert.ok(isIndoor(bath, all[1]));
  const away = [spawn({ x: 10, z: 8 }, 0), spawn({ x: 10, z: 8 }, 1), spawn({ x: 15, z: 2 }, 2)];
  freeze(away[1], 0);
  perform(bath, away, 0, ACT.main, 1000, tricks, sinks);
  assert.equal(aimsAtToilet(bath, away[0], sinks), false);
  perform(bath, away, 0, ACT.main, 2000, tricks, sinks);
  for (let t = 2000; t < 5000; t += 33) assert.deepEqual(kinds(away, t, tricks, bath, sinks), []);
  assert.equal(away[1].status, ICE);
});

test('들고 가는 술래: 손이 없어 잡지 못하고, 도망자가 닿으면 떨어뜨린다. 떨어진 얼음은 곧 풀어 줄 수 있다', () => {
  const all = group(5, 5, 5.4), tricks = none();
  freeze(all[1], 0);
  all[1].status = CARRIED;
  assert.deepEqual(kinds(all, 1000, tricks), ['1놓침!']);
  assert.equal(all[1].status, ICE);
  assert.equal(all[2].status, RUN);
  assert.deepEqual(kinds(all, 1200, tricks), []);
  assert.deepEqual(kinds(all, 1400, tricks), ['1땡!']);
  // 둘이 한꺼번에 구하러 와도 둘 다 산다.
  const pair = group(5, 5, 5.4, 4.6);
  freeze(pair[1], 0);
  pair[1].status = CARRIED;
  assert.deepEqual(kinds(pair, 1000, none()), ['1놓침!']);
  assert.deepEqual(pair.map((p) => p.status), [RUN, ICE, RUN, RUN]);
  // 기믹이 없는 판(옛 앱이 낀 방)에서는 들고 있어도 닿으면 잡힌다.
  const plain = group(5, 5, 5.4);
  plain[1].status = CARRIED;
  assert.deepEqual(stepFreeze(open, plain, 1000).map((e) => e.who + e.kind), ['2잡힘!']);
});

test('유령으로 청한 일은 방장이 받을 때까지 기다리고, 산 채로 청한 일은 탈락하면 버린다', () => {
  const out = { ...spawn({ x: 1, z: 1 }, 1), status: OUT } as Player, ghost = new FreezeRequest(), alive = new FreezeRequest();
  ghost.begin(0, true);
  assert.equal(ghost.accept(out), false);
  assert.equal(ghost.number, 1);
  assert.equal(ghost.accept({ ...out, ice: 1 }), true);
  alive.begin(0);
  assert.equal(alive.accept(out), true);
});

test('기믹이 꺼진 판에서는 F 말고는 아무 일도 일어나지 않는다', () => {
  const all = group(1, 2, 9);
  freeze(all[1], 0);
  for (const act of [ACT.dash, ACT.dive, ACT.push, ACT.puff]) for (const i of [0, 2]) assert.equal(perform(bath, all, i, act, 1000, null, [near, far]), null);
  assert.deepEqual(all.map((p) => p.used), [0, 0, 0]);
  assert.equal(perform(open, all, 0, ACT.main, 1000, null)?.kind, '들기');
});

test('모습이 달라진 까닭: 방장의 판을 받은 화면도 같은 소식을 띄운다', () => {
  const p = (status: Player['status'], used = 0): Player => ({ ...spawn({ x: 1, z: 1 }, 3), status, used });
  const say = (a: Player, b: Player) => eventOf(a, b)?.kind ?? null;
  assert.equal(say(p(RUN), p(ICE)), '얼음!');
  assert.equal(say(p(RUN), p(OUT)), '잡힘!');
  assert.equal(say(p(FLYING), p(OUT)), '퐁당!');
  assert.equal(say(p(CARRIED), p(ICE)), '놓침!');
  assert.equal(say(p(FLYING), p(ICE)), null);
  assert.equal(say(p(SLIDE), p(ICE)), null);
  assert.equal(say(p(SLIDE), p(RUN)), '땡!');
  assert.equal(say(p(PIPE), p(RUN)), '푸하!');
  assert.equal(say(p(RUN), p(RUN, DASHED)), '뿡!');
  assert.equal(say(p(RUN, DASHED), p(RUN, DASHED)), null);
  assert.equal(eventOf({ ...p(RUN), index: 0 }, { ...p(RUN, 1), index: 0 }), null);
});

function freezeRoom(count: number): ClubRoom {
  let room = newRoom({ type: 'create', game: 'freeze', title: '얼음땡', max: 8 }, { id: 'host-id', name: '방장' });
  for (let i = 1; i < count; i++) room = changeRoom(room, { type: 'join' }, { id: 'user-' + i, name: '손님' + i })!;
  return room;
}

test('소식: 여덟 명에 자국 아홉까지 한 소식에 담기고 그대로 돌아온다', () => {
  const room = changeRoom(freezeRoom(8), { type: 'start', tricks: true }, { id: 'host-id', name: '방장' })!;
  assert.equal(room.tricks, true);
  const at = 1_800_000_000_000, players = room.players.map((_, i) => ({ ...spawn({ x: 100.25 + i, z: -20.75 }, i), used: i % 4, status: (i === 2 ? SLIDE : i === 3 ? PIPE : RUN) as Player['status'],
    since: at, safeUntil: at, ice: 12, ...(i === 2 || i === 3 ? { launch: { x: 101.5, z: -20.5, dir: 'L' as const } } : {}) }));
  const marks = Array.from({ length: MARKS_MAX }, (_, i) => ({ kind: (i % 3) as 0 | 1 | 2, x: 100.5 + i, z: -20.25, at: at - i }));
  const packet: Packet = { type: 'state', started: room.started, seq: at, id: 'host-id', players, end: at + 5000, at, marks, slow: at + 900 };
  const frame = parseOfficeClubFrame(JSON.parse(JSON.stringify(freezeFrame(room, 'host-id', packet))));
  assert.ok(frame);
  assert.equal(frame.q[0], 12);
  assert.equal(frame.q.length, 148);
  assert.deepEqual(readFreeze(room, 'user-1', 'host-id', frame.q), packet);
  const walk: Packet = { type: 'walk', started: room.started, seq: at, id: 'user-1', ice: 3, act: ACT.dive, pose: { index: 1, x: 100.25, z: -20.75, dir: 'L', moving: true, walkT: .5 } };
  const step = parseOfficeClubFrame(JSON.parse(JSON.stringify(freezeFrame(room, 'user-1', walk))));
  assert.equal(step?.q[0], 11);
  assert.deepEqual(readFreeze(room, 'host-id', 'user-1', step!.q), walk);
  // 기믹이 없는 방은 8 · 9 만 읽는다(섞이면 버린다).
  const plain = { ...room, tricks: undefined };
  assert.equal(readFreeze(plain, 'user-1', 'host-id', frame.q), null);
  assert.equal(freezeFrame(plain, 'user-1', walk)!.q[0], 8);
  assert.equal(parseOfficeClubFrame({ ...frame, q: frame.q.slice(0, -1) }), null);
});

test('켜는 조건: 방장이 켠 판만 기믹이 있고, 방 광고로 모두에게 전해지며, 다시 모이면 지워진다', () => {
  const me = { id: 'host-id', name: '방장' }, plain = changeRoom(freezeRoom(3), { type: 'start' }, me)!;
  assert.equal(plain.tricks, undefined);
  const room = changeRoom(freezeRoom(3), { type: 'start', tricks: true }, me)!;
  const read = (r: ClubRoom) => {
    const decoder = new RoomDecoder();
    let got: ClubRoom | null = null;
    for (const frame of roomFrames(r)) {
      const parsed = parseOfficeClubFrame(JSON.parse(JSON.stringify(frame)));
      assert.ok(parsed);
      got = decoder.read('host-id', parsed, r.players) ?? got;
    }
    return got;
  };
  assert.equal(read(room)?.tricks, true);
  assert.equal(read(plain)?.tricks, undefined);
  const over = changeRoom(room, { type: 'finish', winner: 'runners' }, me)!;
  assert.equal(changeRoom(over, { type: 'reset' }, me)!.tricks, undefined);
});
