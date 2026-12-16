import test from 'node:test';
import assert from 'node:assert/strict';
import { CurlChair } from '../src/features/office/domain/officeCurling.ts';
import { buildOfficeGrid, officeHits } from '../src/features/office/domain/officeGrid.ts';
import type { OfficeRoom, OfficeSpawn } from '../src/shared/officeLayout.ts';

const room = (x = 0, w = 24): OfficeRoom => ({
  id: String(x), name: '사무실', rects: [{ x, z: 0, w, d: 20 }], floor: '#8a6f5a', wall: '#cfc8ba',
});
const hall = { rooms: [room()], wallItems: [] };
const home: OfficeSpawn = { x: 9.5, z: 9.5, dir: 'U' };
const driver: OfficeSpawn = { x: 10.5, z: 9.5, dir: 'R' };
const seat = { x0: 9.2, z0: 9.2, x1: 9.8, z1: 9.8 };
const grid = buildOfficeGrid(hall, [seat]);
const original = { ...home, angle: 0, roll: 0, lift: 0 };
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} ≠ ${b}`);

test('의자를 잡자마자 순간 이동하지 않고 걸어가는 사람을 따라간다. 원래 가구 지도는 유지한다', () => {
  const chair = new CurlChair(home), person = { ...driver };
  assert.ok(chair.towing);
  assert.deepEqual(chair.pose, original);
  chair.step(1 / 60, grid, person, false);
  assert.ok(chair.pose.x > home.x && chair.pose.x < home.x + 0.1);
  for (let i = 0; i < 80; i++) {
    person.x += 3.6 / 60;
    const before = chair.pose.x;
    assert.ok(chair.step(1 / 60, grid, person, false));
    assert.ok(chair.pose.x > before && chair.pose.x < person.x);
  }
  const gap = person.x - chair.pose.x;
  assert.ok(gap > 0.5 && gap < 1.25);
  assert.ok(officeHits(grid, home.x, home.z));
  assert.deepEqual(grid.solids, [seat]);
});

test('네 방향으로 밀면 빠르게 회전하며 약 6칸 이동하고, 서서히 멈춘 뒤 원래 자리·방향으로 돌아온다', () => {
  for (const [dir, dx, dz] of [['D', 0, 1], ['U', 0, -1], ['R', 1, 0], ['L', -1, 0]] as const) {
    const chair = new CurlChair(home);
    const at = { x: home.x + dx, z: home.z + dz, dir };
    chair.step(0.8, grid, at, false);
    const start = { ...chair.pose };
    chair.launch(at);
    assert.ok(!chair.towing);
    assert.deepEqual(chair.pose, start);
    const faces = new Set();
    const moved = () => dx * (chair.pose.x - at.x) + dz * (chair.pose.z - at.z);
    for (let i = 0; i < 30; i++) {
      chair.step(1 / 60, grid, driver, false);
      faces.add(chair.pose.dir);
    }
    const fast = moved();
    assert.ok(fast > 2.7);
    assert.equal(faces.size, 4);
    assert.ok(Math.abs(chair.pose.angle) > Math.PI * 2);
    chair.step(0.5, grid, driver, false);
    const later = moved();
    assert.ok(later > fast && later - fast < fast);
    chair.step(0.45, grid, driver, false);
    const rest = { ...chair.pose };
    assert.ok(moved() > 5 && moved() < 7);
    close(dz * (chair.pose.x - at.x) - dx * (chair.pose.z - at.z), 0);
    // 회전이 끝난 뒤 총 3초 머물고 나서 움직여야 한다.
    chair.step(2.90, grid, driver, false);
    assert.deepEqual(chair.pose, rest);
    let ended = false;
    for (let i = 0; i < 150; i++) {
      const before = moved();
      const active = chair.step(1 / 60, grid, driver, false);
      assert.ok(Math.abs(moved() - before) < 0.22);
      if (!active) { ended = true; break; }
    }
    assert.ok(ended);
    assert.deepEqual(chair.pose, original);
    assert.equal(chair.step(5, grid, driver, false), false);
  }
});

test('발사 기준 좌표는 끌어온 경로나 프레임 간격과 무관하며, 움직임 최소화는 회전·기울기·들썩임만 뺀다', () => {
  const a = new CurlChair(home), b = new CurlChair(home), still = new CurlChair(home);
  a.step(0.2, grid, driver, false);
  b.step(0.4, grid, { ...driver, x: 10.1, z: 9.7 }, false);
  for (const chair of [a, b, still]) chair.launch(driver);
  for (let i = 1; i <= 24; i++) {
    a.step(1 / 15, grid, driver, false);
    for (let n = 0; n < 8; n++) b.step(1 / 120, grid, home, false);
    still.step(1 / 15, grid, home, true);
    if (i >= 2) {
      close(a.pose.x, b.pose.x); close(a.pose.z, b.pose.z);
      close(a.pose.x, still.pose.x); close(a.pose.z, still.pose.z);
      assert.equal(a.pose.angle, b.pose.angle);
    }
    assert.deepEqual([still.pose.lift, still.pose.roll, still.pose.angle, still.pose.dir], [0, 0, 0, home.dir]);
  }
  for (const chair of [a, b, still]) {
    assert.equal(chair.step(7, grid, driver, true), false);
    assert.deepEqual(chair.pose, original);
  }
});

test('가느다란 칸막이와 방 사이 벽을 뚫지 않고 살짝 튕긴다. 벽 너머의 발사 좌표로 이동하지 않는다', () => {
  const split = buildOfficeGrid({ rooms: [room(0, 13), room(13, 11)], wallItems: [] });
  const partition = buildOfficeGrid(hall, [{ x0: 13, x1: 13.06, z0: 9, z1: 10 }]);
  for (const map of [split, partition]) {
    const chair = new CurlChair(home);
    chair.launch(driver);
    let farthest = home.x;
    for (let i = 0; i < 90; i++) {
      chair.step(1 / 60, map, driver, false);
      farthest = Math.max(farthest, chair.pose.x);
      assert.ok(!officeHits(map, chair.pose.x, chair.pose.z, 0.22));
    }
    assert.ok(farthest > 12.6 && farthest < 13);
    assert.ok(chair.pose.x < farthest - 0.25 && chair.pose.x > driver.x);
    const blocked = new CurlChair(home);
    blocked.launch({ ...driver, x: 15 });
    for (let i = 0; i < 160; i++) {
      blocked.step(1 / 60, map, driver, false);
      assert.ok(blocked.pose.x < 13);
    }
  }
});

test('책상을 돌아간 뒤 복귀할 때도 지나온 길의 꺾임을 지킨다', () => {
  const map = buildOfficeGrid(hall, [{ x0: 11, z0: 7, x1: 13, z1: 11 }]);
  const chair = new CurlChair(home), at = { ...driver };
  for (const [x, z, dir] of [[10.5, 11.5, 'D'], [13.5, 11.5, 'R'], [13.5, 9.5, 'U']] as const) {
    const from = { ...at };
    const steps = Math.hypot(x - from.x, z - from.z) * 30;
    for (let i = 1; i <= steps; i++) {
      at.x = from.x + (x - from.x) * i / steps;
      at.z = from.z + (z - from.z) * i / steps;
      at.dir = dir;
      chair.step(1 / 120, map, at, false);
      assert.ok(!officeHits(map, chair.pose.x, chair.pose.z, 0.22));
    }
  }
  assert.ok(chair.pose.x > 13);
  chair.launch(at);
  for (let i = 0; i < 1080; i++) {
    const active = chair.step(1 / 120, map, at, false);
    assert.ok(!officeHits(map, chair.pose.x, chair.pose.z, 0.22));
    if (!active) break;
  }
  assert.deepEqual(chair.pose, original);
});

test('벤치 0~4단계마다 출발 속도와 거리가 늘고 가장 강하게 밀어도 칸막이를 넘지 않는다', () => {
  const hall = buildOfficeGrid({ rooms: [room(0, 42)], wallItems: [] });
  let speed = 0, length = 0;
  for (let level = 0; level <= 4; level++) {
    const chair = new CurlChair(home);
    chair.launch(driver, level);
    assert.equal(chair.catchable, false);
    assert.deepEqual(chair.velocity, { x: 0, z: 0 });
    chair.step(16 / 120, hall, driver, false);
    assert.ok(chair.velocity.x > speed);
    speed = chair.velocity.x;
    chair.step(0.4, hall, driver, false);
    assert.ok(chair.velocity.x > 0 && chair.velocity.x < speed);
    chair.step(1.2, hall, driver, false);
    assert.ok(chair.pose.x - driver.x > length + 1);
    length = chair.pose.x - driver.x;
    assert.equal(chair.velocity.x, 0);
    const rest = { ...chair.pose };
    chair.step(2.6, hall, driver, false);
    assert.deepEqual(chair.pose, rest);
    assert.equal(chair.catchable, true);
    chair.step(0.4, hall, driver, false);
    assert.equal(chair.catchable, false);
    chair.retake();
    assert.equal(chair.towing, false);
    assert.equal(chair.step(5, hall, driver, false), false);
    assert.deepEqual(chair.pose, original);
  }
  assert.ok(length > 12);
  const thin = buildOfficeGrid({ rooms: [room()], wallItems: [] }, [{ x0: 12, x1: 12.001, z0: 2, z1: 14 }]);
  const strong = new CurlChair(home);
  strong.launch(driver, 4);
  let bounced = false;
  for (let i = 0; i < 120; i++) {
    strong.step(1 / 60, thin, driver, false);
    assert.ok(strong.pose.x <= 12 - .22);
    if (strong.velocity.x < 0) bounced = true;
  }
  assert.ok(bounced);
});

test('회전 중과 3초 대기 중 현위치에서 다시 잡아 방향을 바꿔 밀어도 첫 자리로 복귀한다', () => {
  const chair = new CurlChair(home);
  chair.launch(driver);
  for (const [time, dir] of [[0.5, 'D'], [4.2, 'L']] as const) {
    chair.step(time, grid, driver, false);
    assert.ok(chair.catchable);
    const { x, z } = chair.pose;
    chair.retake();
    assert.ok(chair.towing && !chair.catchable);
    assert.deepEqual(chair.velocity, { x: 0, z: 0 });
    close(x, chair.pose.x); close(z, chair.pose.z);
    const next = { x, z, dir };
    chair.step(0.3, grid, next, false);
    chair.launch(next);
    assert.equal(chair.catchable, false);
  }
  chair.step(4, grid, driver, false);
  assert.ok(chair.pose.z > home.z + 6 && chair.pose.x < home.x);
  assert.ok(chair.catchable);
  assert.equal(chair.step(8, grid, driver, false), false);
  assert.deepEqual(chair.pose, original);
});

test('부딪힌 의자는 대각선으로 즉시 밀리고 감속하며 재충돌 때 그 자리에서 새 속도를 받는다', () => {
  const chair = new CurlChair(home), slow = new CurlChair(home);
  for (const a of [chair, slow]) {
    a.impact(6, -8);
    assert.ok(a.catchable);
    assert.deepEqual(a.velocity, { x: 6, z: -8 });
  }
  chair.step(0.4, grid, home, false);
  for (let i = 0; i < 48; i++) slow.step(1 / 120, grid, driver, true);
  close(chair.pose.x, slow.pose.x);
  close(chair.pose.z, slow.pose.z);
  assert.equal(slow.pose.angle, 0);
  assert.ok(chair.velocity.x < 6 && chair.velocity.x > 0);
  const { x, z } = chair.pose;
  close((x - home.x) / (z - home.z), -0.75);
  chair.impact(-2, 0);
  close(x, chair.pose.x); close(z, chair.pose.z);
  chair.step(0.4, grid, home, false);
  assert.ok(chair.pose.x < x);
  close(z, chair.pose.z);
  assert.equal(chair.step(8, grid, home, false), false);
  assert.deepEqual(chair.pose, original);
});

test('한 칸 문을 지나자마자 옆으로 방향을 바꿀 때도 벽에 걸리지 않고 복귀한다', () => {
  const map = buildOfficeGrid({
    rooms: [room(0, 12), room(12, 12)],
    wallItems: [{ id: 'door', kind: 'door', side: 'E', line: 12, from: 9, to: 10, y0: 0, y1: 2.2 }],
  });
  for (const fps of [15, 60, 120]) {
    const chair = new CurlChair(home), at = { ...driver };
    for (const [x, z, dir] of [[12.3, 9.5, 'R'], [12.3, 4.5, 'U']] as const) {
      const from = { ...at };
      const steps = Math.ceil(Math.hypot(x - from.x, z - from.z) * fps / 6);
      for (let i = 1; i <= steps; i++) {
        at.x = from.x + (x - from.x) * i / steps;
        at.z = from.z + (z - from.z) * i / steps;
        at.dir = dir;
        chair.step(1 / fps, map, at, false);
        assert.ok(!officeHits(map, chair.pose.x, chair.pose.z, .22));
      }
    }
    chair.step(0.35, map, at, false);
    assert.ok(chair.pose.x > 12.22 && chair.pose.z < 5.5, String(fps) + ' fps ' + JSON.stringify(chair.pose));
    chair.launch({ ...at, dir: 'R' });
    for (let i = 0; i < 1080; i++) {
      const active = chair.step(1 / 120, map, at, false);
      assert.ok(!officeHits(map, chair.pose.x, chair.pose.z, .22));
      if (!active) break;
    }
    assert.deepEqual(chair.pose, original);
  }
});

test('떨어진 테라스 문은 복귀할 때도 문 앞 두 지점 사이만 건너뛴다', () => {
  const map = buildOfficeGrid({ rooms: [room(0, 12), room(15, 14)], wallItems: [] });
  const from = { ...driver, x: 11.5 }, to = { ...driver, x: 15.5 };
  const chair = new CurlChair(home);
  chair.step(0.7, map, from, false);
  chair.throughDoor(from, to);
  close(chair.pose.x, to.x);
  chair.step(0.5, map, { ...to, x: 17 }, false);
  chair.launch({ ...to, x: 17 });
  let jumped = 0;
  for (let i = 0; i < 1080; i++) {
    const old = chair.pose.x;
    const active = chair.step(1 / 120, map, to, false);
    assert.ok(!officeHits(map, chair.pose.x, chair.pose.z, .22));
    if (old - chair.pose.x > 1) {
      jumped++;
      assert.ok(Math.abs(old - to.x) < .13 && Math.abs(chair.pose.x - from.x) < .13);
    }
    if (!active) break;
  }
  assert.equal(jumped, 1);
  assert.deepEqual(chair.pose, original);
});

test('최고 속도로 문을 지나 꺾자마자 밀어도 발사자가 선 쪽 방에서 미끄러진다', () => {
  const map = buildOfficeGrid({
    rooms: [room(0, 12), room(12, 12)],
    wallItems: [{ id: 'door', kind: 'door', side: 'E', line: 12, from: 9, to: 10, y0: 0, y1: 2.2 }],
  });
  const chair = new CurlChair({ x: 2, z: 9.5, dir: 'R' });
  const at: OfficeSpawn = { x: 3, z: 9.5, dir: 'R' };
  for (let i = 1; i <= 84; i++) {
    at.x = 3 + 9.27 * i / 84;
    chair.step(1 / 120, map, at, false);
  }
  at.dir = 'D';
  for (let i = 1; i <= 12; i++) {
    at.z = 9.5 + 1.3 * i / 12;
    chair.step(1 / 120, map, at, false);
  }
  chair.launch(at, 4);
  for (let i = 0; i < 16; i++) {
    chair.step(1 / 120, map, at, false);
    assert.ok(!officeHits(map, chair.pose.x, chair.pose.z, .22));
  }
  close(chair.pose.x, at.x); close(chair.pose.z, at.z);
  assert.ok(chair.velocity.z > 17);
});
