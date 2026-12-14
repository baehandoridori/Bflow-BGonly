// 사무실 장난(v1.160.0): 던지기 계산 — 같은 값이면 늘 같은 궤적이고, 벽 · 가구 속에서 끝나지 않으며, 연쇄와 휘청이 맛보기의 숫자대로 일어난다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLayout } from '../src/shared/officeLayout.ts';
import { officeDeedDirection, parseOfficeDeed } from '../src/shared/officeDeed.ts';
import type { OfficeLiveDeed, OfficeThrowNear } from '../src/shared/officeDeed.ts';
import { officeFurnitureSolids } from '../src/features/office/domain/officeFurniture.ts';
import { buildOfficeGrid, officeCellWalkable, officeHits } from '../src/features/office/domain/officeGrid.ts';
import { OFFICE_THROW, OFFICE_THROW_THING, officeThrow, officeThrowAt } from '../src/features/office/domain/officeThrow.ts';

type Throw = Extract<OfficeLiveDeed, { k: 't' }>;
const HALL: Pick<OfficeLayout, 'rooms' | 'wallItems'> = { rooms: [{ id: 'r', name: '강당', rects: [{ x: 0, z: 0, w: 30, d: 20 }], floor: '#8a6f5a', wall: '#cfc8ba' }], wallItems: [] };
const hall = buildOfficeGrid(HALL), office = buildOfficeGrid(DEFAULT_OFFICE_LAYOUT, officeFurnitureSolids(DEFAULT_OFFICE_LAYOUT.props));
const deed = (x: number, z: number, i: [number, number], near: OfficeThrowNear[] = [], to = 'm'): Throw => parseOfficeDeed({ v: 1, k: 't', to, x, z, i, near }) as Throw;

test('아무것도 안 부딪히면 8~10칸을 가서 1.7초에 멈추고, 늘 같은 방향으로만 간다', () => {
  const { tracks, sounds } = officeThrow(hall, 'a', deed(5, 10, [1, 0]));
  assert.equal(tracks.length, 1);
  const [track] = tracks, far = track.end.x - 5;
  assert.ok(far > 8 && far < 10, `간 거리 ${far}`);
  assert.ok(track.to > 1.5 && track.to <= 1.75, `멈춘 때 ${track.to}`);
  assert.equal(track.end.z, 10);
  assert.deepEqual(sounds, []);
  assert.deepEqual({ x: officeThrowAt(track, 0).x, z: officeThrowAt(track, 0).z }, { x: 5 + OFFICE_THROW.hand, z: 10 }, '손을 떠나는 자리');
  assert.deepEqual(officeThrowAt(track, 99), { ...track.end, roll: track.path[track.path.length - 2], speed: 0 });
});

test('벽에 부딪히면 62%만 되튀고 쿵 은 한 번이다', () => {
  const { tracks: [track], sounds } = officeThrow(hall, 'a', deed(26, 10, [1, 0]));
  assert.deepEqual(sounds.map(({ u, what }) => [u, what]), [['m', 'thud']]);
  assert.ok(track.end.x < 28 && !officeHits(hall, track.end.x, track.end.z));
  const after = officeThrowAt(track, sounds[0].at + 2 * OFFICE_THROW.step).speed;
  assert.ok(Math.abs(after / OFFICE_THROW.speed - 0.62) < 0.05, `되튄 빠르기 ${after}`);
});

test('연쇄: 맞은 사람이 힘을 넘겨받아 구르고 그 사람이 또 다음 사람을 친다. 나중에 맞은 사람일수록 늦게 움직인다', () => {
  const { tracks, sounds } = officeThrow(hall, 'a', deed(5, 10, [1, 0], [['b', 8, 10, 0], ['c', 10, 10, 0], ['z', 8, 16, 0]]));
  assert.deepEqual(tracks.map((one) => one.u), ['m', 'b', 'c'], '닿지 않은 z 는 움직이지 않는다');
  assert.ok(tracks[0].from === 0 && tracks[0].from < tracks[1].from && tracks[1].from < tracks[2].from);
  assert.deepEqual(sounds.filter((one) => one.what === 'hit').map((one) => one.u), ['b', 'c']);
  assert.ok(tracks[2].end.x > tracks[1].end.x && tracks[1].end.x > 8);
  assert.ok(tracks.every((one) => one.to <= OFFICE_THROW.longest + 1e-9));
  assert.deepEqual({ x: tracks[1].path[0], z: tracks[1].path[1] }, { x: 8, z: 10 }, '맞은 자리에서 시작한다');
  for (const one of tracks) assert.equal(one.path.length / 4 - 1, Math.round((one.to - one.from) / OFFICE_THROW.step), '한 걸음에 하나씩 적었다');
});

test('밀리지 않는 사람은 그 자리에 있고 던져진 사람이 되튄다. 던진 사람은 목록에 있어도 부딪히지 않는다', () => {
  const { tracks, sounds } = officeThrow(hall, 'a', deed(5, 10, [1, 0], [['b', 8, 10, 1], ['a', 6, 10, 0]]));
  assert.deepEqual(tracks.map((one) => one.u), ['m']);
  assert.ok(tracks[0].end.x < 8, '되튀어 돌아온다');
  assert.deepEqual(sounds.map(({ u, what }) => [u, what]), [['b', 'shake']]);
});

test('벽 바로 앞에서 벽 쪽으로 던져도 벽 속에 들어가지 않는다', () => {
  const x = 30 - 0.27, { tracks: [track] } = officeThrow(hall, 'a', deed(x, 10, [1, 0]));
  for (let k = 0; k < track.path.length; k += 4) assert.equal(officeHits(hall, track.path[k], track.path[k + 1]), false);
});

test('기본 사무실 곳곳에서 여덟 방향으로 던져도: 지나는 자리와 끝자리가 늘 설 수 있는 자리이고, 두 번 계산해도 글자까지 같고, 평균 8ms 안이다', () => {
  let worst = 0, spent = 0, count = 0;
  for (let cz = office.z0; cz < office.z0 + office.d; cz += 2) for (let cx = office.x0; cx < office.x0 + office.w; cx += 2) {
    if (!officeCellWalkable(office, cx, cz)) continue;
    for (let n = 0; n < 8; n++) {
      const near: OfficeThrowNear[] = [];
      for (let k = 0; k < 10; k++) {
        const nx = office.x0 + (cx * 3 + k * 5) % office.w, nz = office.z0 + (cz * 2 + k * 3) % office.d;
        near.push([`u${k}`, nx + 0.5, nz + 0.5, officeCellWalkable(office, nx, nz) ? 0 : 1]);
      }
      const one = deed(cx + 0.5, cz + 0.5, [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]][n] as [number, number], near);
      const at = performance.now(), result = officeThrow(office, 'a', one);
      const took = performance.now() - at;
      worst = Math.max(worst, took); spent += took; count++;
      assert.deepEqual(officeThrow(office, 'a', { ...one, near: [...one.near].reverse() }), result, '목록의 차례가 달라도 같다');
      for (const track of result.tracks) {
        assert.equal(officeHits(office, track.end.x, track.end.z), false);
        for (let k = 0; k < track.path.length; k += 4) assert.equal(officeHits(office, track.path[k], track.path[k + 1]), false);
      }
    }
  }
  assert.ok(count > 100, `던진 수 ${count}`);
  console.log(`던지기 ${count}번, 평균 ${(spent / count).toFixed(2)}ms · 가장 오래 걸린 것 ${worst.toFixed(2)}ms`);
  // 다른 시험과 같이 도는 동안 한 번이 튀는 것은 계산의 탓이 아니라서 평균으로 본다.
  assert.ok(spent / count < 8, `평균 ${spent / count}ms`);
});

test('난수와 sin · cos 같은 것을 쓰지 않는다(PC 마다 달라질 수 있다)', () => {
  const source = readFileSync('src/features/office/domain/officeThrow.ts', 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
  assert.deepEqual([...new Set([...source.matchAll(/Math\.(\w+)/g)].map((one) => one[1]))].sort(), ['floor', 'max', 'min', 'round', 'sqrt']);
  assert.ok(officeDeedDirection([3, 4]));
});

test('물건의 성질(v1.162.0)은 따로 준 값이다: 안 주면 사람 던지기와 글자까지 같고, 물건은 더 짧게 날고 화면을 흔들지 않는다', () => {
  for (const one of [deed(5, 10, [1, 0], [['b', 8, 10, 0], ['c', 10, 10, 1]]), deed(26, 10, [0.6, 0.8])]) {
    assert.equal(JSON.stringify(officeThrow(hall, 'a', one)), JSON.stringify(officeThrow(hall, 'a', one, OFFICE_THROW)));
  }
  const man = officeThrow(hall, 'a', deed(5, 10, [1, 0])).tracks[0], thing = officeThrow(hall, 'a', deed(5, 10, [1, 0]), OFFICE_THROW_THING).tracks[0];
  assert.ok(thing.end.x - 5 > 4 && thing.end.x < man.end.x, `${thing.end.x} < ${man.end.x}`);
  const hit = officeThrow(hall, 'a', deed(5, 10, [1, 0], [['b', 8, 10, 1]]), OFFICE_THROW_THING);
  assert.deepEqual([hit.tracks.length, hit.sounds.filter(({ u }) => u === 'b').map(({ what }) => what)], [1, ['shake']], '맞은 사람은 밀리지 않고 휘청만 한다');
});
