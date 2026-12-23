// 변기에 던지기(v1.175.0): 누가 빠지는지는 던지기의 계산이 정해 모든 PC 가 같고, 빠진 사람은 빙글빙글 빨려 내려가 사라졌다가 스스로 돌아온다. 변기는 그대로 있다(v1.176.0).
import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import type { OfficeLayout, OfficeProp } from '../src/shared/officeLayout.ts';
import { parseOfficeDeed } from '../src/shared/officeDeed.ts';
import type { OfficeLiveDeed, OfficeThrowNear } from '../src/shared/officeDeed.ts';
import { officeFurnitureSolids } from '../src/features/office/domain/officeFurniture.ts';
import { buildOfficeGrid, officeHits } from '../src/features/office/domain/officeGrid.ts';
import { officeThrow } from '../src/features/office/domain/officeThrow.ts';
import { OFFICE_FLUSH, OFFICE_RISE, officeFlushPose, officeFlushSway, officeRisePose, officeSinks } from '../src/features/office/domain/officeFlush.ts';
import { OfficePlay } from '../src/features/office/domain/officePlay.ts';
import type { OfficePlayPerson } from '../src/features/office/domain/officePlayTypes.ts';

type Throw = Extract<OfficeLiveDeed, { k: 't' }>;
const ROOMS: OfficeLayout['rooms'] = [
  { id: 'r', name: '강당', rects: [{ x: 0, z: 0, w: 20, d: 12 }], floor: '#8a6f5a', wall: '#cfc8ba' },
  { id: 'q', name: '옆방', rects: [{ x: 20, z: 0, w: 8, d: 12 }], floor: '#8a6f5a', wall: '#cfc8ba' },
];
const props = [
  { id: 'wc', kind: 'toilet', x: 10, z: 5, rot: 0 },
  { id: 'next', kind: 'toilet', x: 20, z: 5, rot: 0 },   // 옆방의 벽 바로 뒤
  { id: 'fridge', kind: 'fridge', x: 10, z: 9, rot: 0 },
] as OfficeProp[];
const grid = buildOfficeGrid({ rooms: ROOMS, wallItems: [] }, officeFurnitureSolids(props)), sinks = officeSinks(props);
const deed = (x: number, z: number, i: [number, number], near: OfficeThrowNear[] = [], power?: number): Throw => parseOfficeDeed({ v: 1, k: 't', to: 'm', x, z, i, near, ...(power ? { power } : {}) }) as Throw;

test('던져진 사람이 변기에 닿으면 튕기지 않고 그 자리에서 궤적이 끝난다', () => {
  assert.deepEqual(sinks.map((one) => one.id), ['wc', 'next']);
  const one = deed(7, 5.5, [1, 0], [['b', 8.6, 7.5, 0]]);
  const { tracks: [track] } = officeThrow(grid, 'a', one, undefined, sinks);
  assert.equal(track.sunk, 'wc');
  assert.ok(track.end.x < 9.8 && track.end.x > 9.5 && !officeHits(grid, track.end.x, track.end.z), `닿은 자리 ${track.end.x}`);
  assert.equal(track.path.length / 4 - 1, Math.round(track.to / (1 / 120)));
  assert.deepEqual(officeThrow(grid, 'a', { ...one, near: [...one.near].reverse() }, undefined, sinks).tracks[0], track, '다시 계산해도 같다');
  // 네 쪽 어디서 던져도, 바로 앞에서 던져도 빠진다.
  for (const [x, z, i] of [[13.5, 5.5, [-1, 0]], [10.5, 8, [0, -1]], [10.5, 2.5, [0, 1]], [9.7, 5.5, [1, 0]]] as const) {
    assert.equal(officeThrow(grid, 'a', deed(x, z, [...i]), undefined, sinks).tracks[0].sunk, 'wc', `${x},${z}`);
  }
});

test('변기가 아닌 것 · 벽 너머의 변기 · 반대쪽 · 누가 앉은 변기에는 빠지지 않는다. sinks 를 주지 않으면 예전 계산 그대로다', () => {
  const sunk = (one: Throw) => officeThrow(grid, 'a', one, undefined, sinks).tracks.map((track) => track.sunk);
  assert.deepEqual(sunk(deed(7, 9.5, [1, 0])), [undefined], '냉장고');
  assert.deepEqual(sunk(deed(17, 5.5, [1, 0])), [undefined], '벽 너머');
  assert.deepEqual(sunk(deed(9.7, 5.5, [-1, 0])), [undefined], '변기를 등지고');
  assert.deepEqual(sunk(deed(7, 5.5, [1, 0], [['b', 10.5, 5.6, 1]])), [undefined], '누가 앉아 있다');
  const plain = officeThrow(grid, 'a', deed(7, 5.5, [1, 0]));
  assert.equal(plain.tracks[0].sunk, undefined);
  assert.ok(plain.sounds.some((one) => one.what === 'thud'));
  assert.deepEqual(officeThrow(grid, 'a', deed(7, 9.5, [1, 0])), officeThrow(grid, 'a', deed(7, 9.5, [1, 0]), undefined, sinks));
  // 부딪혀 밀린 사람은 빠지지 않는다(던져진 사람만).
  const chain = officeThrow(grid, 'a', deed(6, 5.5, [1, 0], [['b', 8, 5.5, 0]]), undefined, sinks).tracks;
  assert.equal(chain.find((one) => one.u === 'b')?.sunk, undefined);
});

test('놀이: 닿는 순간 무대에 넘기고, 그 뒤로는 구르지도 일어나지도 않는다 — 그리는 빠르기가 달라도 같은 자리', () => {
  const runs = [1 / 60, 1 / 15].map((frame) => {
    const people: OfficePlayPerson[] = ['a', 'm'].map((u, i) => ({ u, x: 7 + i * 0.5, z: 5.5, dir: 'R', moving: false, walkT: 0, seated: false, plays: true }));
    const flushed: unknown[] = [], placed: string[] = [], said: string[] = [], counted: string[] = [];
    const play = new OfficePlay({
      world: { me: () => 'c', grid: () => grid, people: () => people, free: () => true }, sinks: () => sinks,
      flush: (u, at, sink) => flushed.push([u, at, sink]), send: () => {}, say: (u, text) => said.push(`${u}:${text}`), note: () => {}, tell: () => {},
      place: (u) => placed.push(u), onActivity: (key) => counted.push(key),
    });
    play.hear('m', { v: 1, k: 'y', a: 'lift', to: 'a', ok: 1 });
    play.hear('a', deed(7, 5.5, [1, 0]));
    for (let t = 0; t < 4; t += frame) play.step(frame, false);
    assert.equal(play.poseOf('m'), null);
    assert.deepEqual([placed, said], [[], ['m:어어?', 'm:으아아', 'm:꼬르륵…']]);
    return flushed;
  });
  assert.equal(runs[0].length, 1);
  assert.deepEqual(runs[0], runs[1]);
  assert.equal((runs[0][0] as unknown[])[2], 'wc');
});

test('모습: 거꾸로 꽂혀 돌면서 작아지며 구멍 아래로 사라지고, 변기는 제자리에서 덜컹거리기만 한다', () => {
  const from = { x: 9.7, z: 5.5, roll: 5 }, at = { x: 10.5, z: 5.5 }, pose = (age: number, reduce = false) => officeFlushPose(from, at, age, reduce);
  const start = pose(0);
  assert.deepEqual([start.x, start.z, start.lift, start.roll, start.small], [9.7, 5.5, 0, 5, 1], '닿은 모습에서 이어진다');
  const turns = pose(OFFICE_FLUSH.swirl, true).roll / Math.PI;
  assert.equal(Math.abs(Math.round(turns)) % 2, 1, '거꾸로');
  for (const reduce of [false, true]) {
    let last = pose(0, reduce);
    for (let age = 0; age <= OFFICE_FLUSH.back; age += 0.01) {
      const now = pose(age, reduce);
      assert.ok(Math.abs(now.lift - last.lift) < 0.12 && Math.hypot(now.x - last.x, now.z - last.z) < 0.06 && now.small <= last.small, `뚝 끊기지 않는다 ${age}`);
      last = now;
      assert.equal(now.gone, age >= OFFICE_FLUSH.gone);
      assert.ok(Math.abs(officeFlushSway(age, reduce)) <= (reduce ? 0 : 0.06));
    }
    const end = pose(OFFICE_FLUSH.gone - 0.01, reduce);
    assert.ok(end.lift + 1.5 * end.small < 0.2, '머리끝까지 변기 안으로 들어갔다');
    assert.ok(Math.abs(end.x - at.x) < 0.02);
  }
  assert.equal(officeFlushSway(OFFICE_FLUSH.back, false), 0);
});

test('솟아나기: 변기에서 나와 설 자리에 똑바로 내려선다. 앉아 있던 사람은 작아지지 않고 더 높이 튕긴다', () => {
  const at = { x: 10.5, z: 5.5 }, to = { x: 10.5, z: 6.5, dir: 'D' as const };
  for (const reduce of [false, true]) for (const popped of [false, true]) {
    const long = popped ? OFFICE_RISE.popped : OFFICE_RISE.out, pose = (age: number) => officeRisePose(at, to, age, reduce, popped), end = pose(long);
    assert.ok(Math.abs(end.x - to.x) + Math.abs(end.z - to.z) + Math.abs(end.lift) < 1e-9 && end.small === 1 && !end.gone, `${reduce} ${popped}`);
    assert.ok(Math.abs(Math.sin(end.roll / 2)) < 1e-9, '바로 선다');
    assert.ok(popped ? pose(0).small === 1 : pose(0).small < 0.4);
  }
  const top = (popped: boolean) => Math.max(...Array.from({ length: 50 }, (_, i) => officeRisePose(at, to, i / 40, false, popped).lift));
  assert.ok(top(true) > top(false) + 0.5);
});

test('기록: 던져 넣은 사람과 빠진 사람에게만 한 번씩. 시험용 인물과의 일은 세지 않는다', () => {
  for (const dummy of [false, true]) {
    const people: OfficePlayPerson[] = [6, 7, 15].map((x, i) => ({
      u: 'amc'[i], x, z: 5.5, dir: 'R', moving: false, walkT: 0, seated: false, plays: true, ...(dummy && i === 1 ? { dummy: true as const } : {}),
    }));
    const wire: [string, OfficeLiveDeed][] = [], counted: string[] = [];
    const players = people.map(({ u }) => new OfficePlay({
      world: { me: () => u, grid: () => grid, people: () => people, free: () => true }, sinks: () => sinks,
      flush: () => {}, send: (one) => wire.push([u, one]), say: () => {}, note: () => {}, tell: () => {}, place: () => {}, onActivity: (key) => counted.push(`${u} ${key}`),
    }));
    const pass = () => { for (let one = wire.shift(); one; one = wire.shift()) for (const player of players) player.hear(...one); };
    assert.ok(players[0].ask('lift', 'm')); pass();
    assert.ok(players[0].throwTo(1, 0)); pass();
    for (let t = 0; t < 4; t += 1 / 30) for (const player of players) player.step(1 / 30, false);
    assert.deepEqual(counted.filter((one) => /plumb|sunk/.test(one)).sort(), dummy ? [] : ['a plumb', 'm sunk']);
  }
});

interface Lab {
  frame(w: unknown, people: unknown[], reduced: boolean, editing: boolean): boolean; flush(id: string, from: object, at: object, prop: string): void;
  bowls(): Map<string, number>; hear(id: string, deed: unknown): void; moved(id: string): void; inFlight(id: string): boolean; returnToRoom(): void; dispose(): void;
  readonly flushed: boolean; readonly away: boolean; readonly held: boolean; readonly flight: unknown; readonly flightFrom: unknown;
}
async function labOf(t: TestContext) {
  const out = await build({ entryPoints: ['src/features/office/render/BaePlay.ts'], format: 'esm', platform: 'node', bundle: true, write: false });
  const { BaePlay } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].contents).toString('base64')) as { BaePlay: new (...args: unknown[]) => Lab };
  const clock = { now: 1000 }, sent: Array<{ a: string }> = [];
  t.mock.method(performance, 'now', () => clock.now);
  const before = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ setAttribute() {}, remove() {}, className: '' }) } });
  t.after(() => { if (before) Object.defineProperty(globalThis, 'document', before); else Reflect.deleteProperty(globalThis, 'document'); });
  const lab = new BaePlay({ append() {}, dispatchEvent: () => true }, 'me', () => {}, () => {}, (deed: { a: string }) => sent.push(deed), () => true, () => null);
  t.after(() => lab.dispose());
  const who = (u: string, more = {}) => ({ u, x: 9.7, z: 5.5, dir: 'D', moving: false, walkT: 0, seated: false, plays: true, goal: null, path: [], ...more });
  const people = [who('me'), who('b'), who('d', { dummy: true })];
  const frame = (seconds: number) => { for (let left = seconds; left > 1e-9; left -= 0.05) { clock.now += Math.min(left, 0.05) * 1000; lab.frame(people[0], people, false, false); } };
  return { lab, sent, frame };
}
const FROM = { x: 9.7, z: 5.5, roll: 5 }, AT = { x: 10.5, z: 5.5 };

test('돌아오기: 나는 때가 되면 스스로 — 장외의 화면(거리 · 아무 키)은 뜨지 않는다', async (t) => {
  const { lab, sent, frame } = await labOf(t);
  frame(0.1);
  lab.flush('me', FROM, AT, 'wc');
  frame(1);
  assert.deepEqual([lab.held, lab.inFlight('me'), lab.flushed, lab.away, lab.flight], [true, true, false, false, null]);
  frame(1.5);
  assert.deepEqual([...lab.bowls().keys()], ['wc']);
  frame(1.2);
  assert.deepEqual([lab.flushed, lab.away, lab.flightFrom], [true, false, { x: 9.7, z: 5.5 }]);
  lab.returnToRoom();
  assert.deepEqual([lab.held, lab.bowls().size, sent.map((one) => one.a)], [false, 0, ['back']]);
});

test('돌아오기: 남은 그 사람의 알림(back · 움직임)으로, 놓치면 12초 뒤에, 시험용 인물은 스스로', async (t) => {
  const { lab, frame } = await labOf(t);
  frame(0.1);
  const fall = () => lab.flush('b', FROM, AT, 'wc');
  fall(); frame(0.5); lab.moved('b'); assert.equal(lab.inFlight('b'), true, '빠지기 전의 늦은 소식'); frame(2); lab.moved('b'); assert.equal(lab.inFlight('b'), false);
  fall(); frame(4); assert.equal(lab.inFlight('b'), true); lab.hear('b', { v: 1, k: 'e', a: 'back' }); assert.equal(lab.inFlight('b'), false);
  fall(); frame(11.5); assert.equal(lab.inFlight('b'), true); frame(1); assert.equal(lab.inFlight('b'), false);
  lab.flush('d', FROM, AT, 'wc'); frame(3); assert.equal(lab.inFlight('d'), true); frame(1); assert.equal(lab.inFlight('d'), false);
});
