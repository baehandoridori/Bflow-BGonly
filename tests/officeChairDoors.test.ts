import assert from 'node:assert/strict';
import test from 'node:test';
import type { Group } from 'three';
import type { OfficeLayout } from '../src/shared/officeLayout.ts';
import { parseOfficeDeed, type OfficeLiveDeed } from '../src/shared/officeDeed.ts';
import { runOfficeStage, type OfficeStageRun } from './helpers/officeStageHarness.ts';

function office(apart: boolean): OfficeLayout {
  const paint = { floor: '#8a6f5a', wall: '#cfc8ba' };
  return {
    version: 1, spawn: { x: 4.5, z: 3.5, dir: 'D' },
    rooms: [
      { ...paint, id: 'in', name: '사무실', rects: [{ x: 0, z: 0, w: 12, d: 6 }] },
      { ...paint, id: 'out', name: '테라스', kind: 'terrace', rects: [{ x: 0, z: apart ? 8 : 6, w: 12, d: 12 }] },
    ],
    wallItems: [apart
      ? { id: 'terrace-1', kind: 'terrace', side: 'S', line: 6, from: 4, to: 5.5, y0: 0, y1: 2.4 }
      : { id: 'door-1', kind: 'door', side: 'S', line: 6, from: 4, to: 5, y0: 0, y1: 2.2 }],
    props: [{ id: 'p-1', kind: 'chair', x: 4, z: 2, rot: 0, seat: { owner: 'rider' } }],
  };
}

const options = {
  members: ['driver', 'rider'].map(id => ({ id, name: id, desk: null, avatar: null })),
  terracePreview: true, plays: true,
};
function chair(run: OfficeStageRun) {
  const detail = run.stage as unknown as { scene: { propGroups: Map<string, Group> } };
  return detail.scene.propGroups.get('p-1')!;
}
function pressF(run: OfficeStageRun) {
  run.key('keydown', { code: 'KeyF' });
  run.key('keyup', { code: 'KeyF' });
  run.frames(1);
}
function walk(run: OfficeStageRun, frames: number) {
  run.key('keydown', { code: 'KeyS' });
  run.frames(frames);
  run.key('keyup', { code: 'KeyS' });
  run.frames(12);
}

test('붙은 테라스 문을 걸어 넘어도 의자를 끌고, 밀고 나서 복귀 전 같은 의자를 다시 잡을 수 있다', async t => {
  const actions: string[] = [];
  const run = await runOfficeStage({
    ...options, myId: 'driver', onDeed: deed => { if (deed.k === 'j') actions.push(deed.a); },
  }, office(false));
  t.after(() => run.stage.dispose());
  run.stage.applyLive({ t: 'online', ids: ['rider'] });
  run.frames(6);
  const rolled = chair(run);
  pressF(run);
  assert.deepEqual(actions, ['tow']);
  walk(run, 78);
  assert.equal(run.dev.stats().space.view, 1);
  assert.ok(rolled.visible && rolled.position.z > 6, '의자도 같은 문을 따라 넘어간다');
  pressF(run);
  assert.deepEqual(actions, ['tow', 'push']);
  run.frames(105);
  const stopped = rolled.position.z;
  assert.ok(stopped > run.dev.stats().me.z + 4);
  // 의자가 멎은 동안 걸어서 따라잡는다. 돌아가기 직전 F를 누르면 원래 자리로 순간 이동하지 않는다.
  walk(run, 94);
  run.frames(29);
  assert.equal(rolled.position.z, stopped);
  assert.match(run.dev.stats().prompt, /의자 다시 잡기/);
  pressF(run);
  assert.deepEqual(actions, ['tow', 'push', 'tow']);
  run.frames(75);
  assert.ok(Math.abs(rolled.position.z - run.dev.stats().me.z) < 1);
  pressF(run);
  assert.deepEqual(actions, ['tow', 'push', 'tow', 'push']);
  run.frames(510);
  assert.deepEqual(rolled.position.toArray(), [4.5, 0, 2.5]);
  assert.equal(rolled.visible, false, '실내로 복귀한 의자는 테라스에서 보이지 않는다');
});

test('떨어진 테라스 문을 지나면 탑승자 화면도 테라스로 전환하고 복귀 때만 실내로 돌아온다', async t => {
  const layout = office(true);
  const rider = await runOfficeStage({ ...options, myId: 'rider' }, layout);
  t.after(() => rider.stage.dispose());
  assert.ok(rider.dev.sitAt('rider'));
  rider.frames(4);
  const session = 'driver-1';
  rider.stage.applyLive({ t: 'here', people: [{ u: 'driver', s: session, j: 1, at: { v: 1, k: 's', x: layout.spawn.x, z: layout.spawn.z, d: 'D' } }] });
  rider.frames(4);
  function send(message: OfficeLiveDeed) {
    const deed = parseOfficeDeed(message);
    assert.ok(deed);
    rider.stage.applyLive({ t: 'deed', u: 'driver', deed });
  }
  const run = await runOfficeStage({
    ...options, myId: 'driver', onDeed: send, onMove: move => rider.stage.applyLive({ t: 'move', s: session, move }),
  }, layout);
  t.after(() => run.stage.dispose());
  run.stage.applyLive({ t: 'here', people: [{ u: 'rider', s: 'rider-1', j: 1, at: rider.stage.liveSpot() }] });
  run.frames(6);
  assert.equal(run.dev.stats().prompt, 'F rider 님 의자 끌기');
  pressF(run);
  rider.frames(2);
  assert.match(run.dev.stats().prompt, /의자 밀기/);
  walk(run, 22);
  rider.frames(34);
  assert.equal(run.dev.passWay(), true);
  run.frames(24);
  rider.frames(24);
  for (const side of [run, rider]) {
    assert.equal(side.dev.stats().space.view, 1);
    assert.ok(chair(side).visible && chair(side).position.z > 8);
  }
  assert.ok(rider.dev.stats().seated);
  const spot = rider.stage.liveSpot();
  assert.ok(spot.k === 'c' && spot.p === 'p-1', '앉은 자리의 소유 상태는 그대로다');
  pressF(run);
  for (let frame = 0; frame < 480; frame++) {
    run.frames(1);
    rider.frames(1);
    for (const side of [run, rider]) {
      const z = chair(side).position.z;
      assert.ok(z < 6 || z > 8, '빈 땅 위를 미끄러지지 않는다');
      if (frame === 100) assert.ok(z > 11, '문을 지난 뒤에도 밀 수 있다');
    }
  }
  assert.equal(rider.dev.stats().space.view, 0);
  assert.equal(rider.dev.stats().seated, true);
  assert.equal(chair(rider).visible, true);
  assert.deepEqual(chair(rider).position.toArray(), [4.5, 0, 2.5]);
});
