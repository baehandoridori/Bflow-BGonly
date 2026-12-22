import test from 'node:test';
import assert from 'node:assert/strict';
import type { PerspectiveCamera } from 'three';
import { DEFAULT_OFFICE_LAYOUT, type OfficeLayout } from '../src/shared/officeLayout.ts';
import { officeWallLooks } from '../src/features/office/domain/officeWallSkins.ts';
import { terraceWalkHorizon, terraceWalkInput, terraceWalkPose, terraceWalkStart } from '../src/features/office/domain/officeTerraceWalk.ts';
import { runOfficeStage, type OfficeStageRun } from './helpers/officeStageHarness.ts';

const office: OfficeLayout = {
  ...DEFAULT_OFFICE_LAYOUT,
  rooms: [...DEFAULT_OFFICE_LAYOUT.rooms, { id: 'out', name: '테라스', kind: 'terrace',
    rects: [{ x: 0, z: 12, w: 16, d: 3 }], floor: '#5d7a63', wall: '#d9cfa8' }],
  wallItems: [...DEFAULT_OFFICE_LAYOUT.wallItems, { id: 'terrace-2', kind: 'terrace', side: 'S', line: 11, from: 7, to: 8.5, y0: 0, y1: 2.4 }],
  wallSkins: [{ dir: 'h', line: 15, from: 0, to: 16, kind: 'rail' }],
};
const deck = { x: 7.5, z: 13, dir: 'D' as const };
const start = async (z = deck.z) => {
  const changes: boolean[] = [];
  const run = await runOfficeStage({ enterAt: { ...deck, z }, onFirstPerson: on => changes.push(on) }, office);
  const state = run.stage as unknown as { camera: PerspectiveCamera; me: { mesh: {visible:boolean} }; firstPerson: unknown };
  return { run, state, changes };
};
function hold(run: OfficeStageRun, code: string, count: number) {
  run.key('keydown', { code }); run.frames(count);
  run.key('keyup', { code }); run.frames(2);
}

test('실내와 꾸미기·사진·옵션 화면에서는 최대 확대를 넘어도 1인칭이 되지 않는다', async () => {
  const changes: boolean[] = [];
  const run = await runOfficeStage({onFirstPerson: on => changes.push(on)}, office);
  for (let i=0;i<12;i++) run.wheel(-100);
  run.stage.setFirstPerson(true);
  assert.deepEqual(changes, []);
  run.stage.dispose();
  const outdoor = await start();
  outdoor.run.deco.setOn(true); outdoor.run.stage.setFirstPerson(true); outdoor.run.deco.setOn(false);
  outdoor.run.stage.setOpen('options'); outdoor.run.stage.setFirstPerson(true); outdoor.run.stage.setOpen(null);
  outdoor.run.stage.photoMode(true); outdoor.run.stage.setFirstPerson(true); outdoor.run.stage.photoMode(false);
  assert.deepEqual(outdoor.changes, []);
  outdoor.run.stage.dispose();
});

test('테라스에서 최대 확대 다음 눈금에 실제 캐릭터 눈높이로 진입하고 휠로 돌아온다', async () => {
  const {run, state, changes} = await start();
  const max = run.stage.photoNearRange()!.max;
  for (let i=0;i<max;i++) run.wheel(-100);
  run.frames(60);
  const before = run.stage.photoView();
  assert.equal(before.near, max);
  assert.deepEqual(changes, []);
  run.wheel(-100);
  run.frames(2);
  assert.deepEqual(changes,[true]);
  assert.equal(state.me.mesh.visible,false);
  assert.equal(state.camera.position.x,run.dev.stats().me.x);
  assert.equal(state.camera.position.z,run.dev.stats().me.z);
  assert.equal(state.camera.position.y,1.31);
  assert.equal(run.dev.toClient(deck.x,deck.z - 1,1.31),null);
  assert.ok(run.dev.toClient(deck.x,deck.z + 1,1.31));
  run.wheel(-100);
  run.wheel(100); run.frames(2);
  assert.deepEqual(changes,[true,false]);
  assert.equal(state.me.mesh.visible,true);
  assert.deepEqual(run.stage.photoView(),before);
  assert.equal(run.dev.stats().scale,6);
  run.stage.dispose();
});

test('난간 시점 WASD는 난간을 통과하지 않고, 옆을 보거나 드래그해도 저장 시점이 바뀌지 않는다', async () => {
  const {run, state, changes} = await start();
  const before = run.stage.photoView();
  run.stage.setFirstPerson(true); run.frames(1);
  hold(run, 'KeyW', 70);
  const at = run.dev.stats().me;
  assert.ok(at.z > 14 && at.z < 15);
  assert.equal(at.z,state.camera.position.z);
  hold(run, 'KeyS', 8); assert.ok(run.dev.stats().me.z < at.z);
  hold(run, 'KeyD', 8); assert.ok(run.dev.stats().me.x < at.x);
  hold(run, 'KeyA', 8); assert.ok(Math.abs(run.dev.stats().me.x-at.x)<.001);
  hold(run, 'KeyE', 2); hold(run, 'KeyW', 8);
  assert.ok(run.dev.stats().me.x < at.x);
  const rotation = state.camera.quaternion.clone();
  run.sweep({x:600,y:400},{x:670,y:440}); run.release({x:670,y:440}); run.frames(2);
  assert.ok(rotation.angleTo(state.camera.quaternion) > .1);
  hold(run, 'Escape', 3);
  assert.deepEqual(changes,[true,false]);
  assert.deepEqual(run.stage.photoView(),before);
  assert.equal(run.told.filter(([event])=>event==='mouse'||event==='turn').length,0);
  run.stage.dispose();
});

test('테라스 문으로 실내에 들어가는 즉시 1인칭을 종료하며 다시 켜지지 않는다', async () => {
  const {run, changes} = await start(12.5);
  run.stage.setFirstPerson(true); run.frames(1);
  assert.equal(run.dev.passWay(),true);
  run.frames(2);
  assert.equal(run.dev.stats().space.here,0);
  run.stage.setFirstPerson(true);
  assert.deepEqual(changes,[true,false]);
  run.stage.dispose();
});

test('직접 칠하지 않아도 테라스 옆면의 자동 난간을 바라본다', async () => {
  const run = await runOfficeStage({ enterAt: { ...deck, x: .6 } }, { ...office, wallSkins: [] });
  try {
    run.stage.setFirstPerson(true);
    run.frames(2);
    hold(run, 'KeyW', 4);
    assert.ok(run.dev.stats().me.x < .6);
    assert.equal(run.dev.stats().me.z, deck.z);
  } finally { run.stage.dispose(); }
});

test('동료 장외 중에도 내 위치·회전·투영이 유지되고 복귀 전부터 마지막 단계까지 축소한다', async t => {
  const run = await runOfficeStage({
    myId: 'me', terracePreview: true, plays: true,
    members: ['me', 'peer'].map(id => ({ id, name: id, desk: null, avatar: null })),
  }, office);
  t.after(() => run.stage.dispose());
  // 장면을 그리는 작업만 생략한다. 카메라 계산, 장외 상태, 시계, 휠은 실제 무대를 사용한다.
  const stage = run.stage as unknown as {
    camera: PerspectiveCamera;
    draw(): void;
    lab: {
      launch(id: string, x: number, z: number, dx: number, dz: number, power: number): boolean;
      flight: { target: string } | null;
      track(): { target: string } | null;
    };
  };
  stage.draw = () => {};
  run.dev.place(deck.x, deck.z, deck.dir);
  run.frames(2);
  run.stage.applyLive({ t:'here', people: [{ s: 'peer0000', u: 'peer', j: 1, at: { ...run.stage.liveSpot(), x: 3 } }] });
  const zoomOut = () => {
    for (let i = 0; i < 12; i++) run.wheel(100);
    run.frames(100);
    return run.stage.photoView().near;
  };
  const camera = () => [...stage.camera.matrixWorld.elements, ...stage.camera.projectionMatrix.elements];
  const min = run.stage.photoNearRange()!.min;
  assert.equal(zoomOut(), min);
  const before = camera();
  assert.ok(stage.lab.launch('peer', 3, deck.z, 0, 1, 1));
  run.frames(60);
  assert.equal(stage.lab.flight?.target, 'peer');
  assert.deepEqual(camera(), before);
  run.frames(240);
  assert.equal(stage.lab.flight?.target, 'peer');
  assert.deepEqual(camera(), before);
  run.stage.setViewNear(0, true);
  assert.equal(zoomOut(), min);
  run.stage.setFirstPerson(true);
  run.frames(3);
  assert.equal(stage.camera.position.y, 1.31);
  assert.ok(stage.lab.launch('me', deck.x, deck.z, 0, 1, 1));
  run.frames(80);
  assert.equal(stage.lab.track()?.target, 'me');
  assert.notDeepEqual(camera(), before);
  assert.notEqual(stage.camera.position.y, 1.31);
});

test('1인칭에서 하늘과 바닥을 바라보면 먼 풍경도 화면 밖으로 이동한다', () => {
  const {fov} = terraceWalkPose({ yaw: 2, pitch: 0 }, deck, 16/9, 0);
  assert.equal(terraceWalkHorizon(0, fov), .5);
  assert.ok(terraceWalkHorizon(-Math.PI / 4, fov) < 0);
  assert.ok(terraceWalkHorizon(68 * Math.PI / 180, fov) > 1);
});

test('문 앞에서 약간 비스듬히 옆으로 걸으면 남고, 문을 향해 걸으면 한 번만 통과한다', async () => {
  const changes: boolean[] = [];
  const run = await runOfficeStage({ enterAt: { ...deck, x: 8.2, z: 12.5 }, onFirstPerson: on => changes.push(on) }, office);
  try {
    run.stage.setFirstPerson(true);
    run.frames(1);
    run.sweep({x:600,y:400},{x:609,y:400});
    run.release({x:609,y:400});
    hold(run, 'KeyD', 15);
    assert.deepEqual(changes, [true]);
    assert.ok(run.dev.stats().me.z < 12.5);
    run.key('keydown', { code: 'KeyS' });
    run.frames(18);
    assert.equal(run.dev.stats().space.here, 0);
    const inside = run.dev.stats().me.z;
    run.key('keydown', { code: 'KeyS', repeat: true });
    run.frames(24);
    run.key('keyup', { code: 'KeyS' });
    assert.equal(run.dev.stats().me.z, inside);
    assert.deepEqual(changes, [true, false]);
  } finally { run.stage.dispose(); }
});

test('기본 방향은 현재 방 외곽의 실제 난간이며 대각선 시야와 이동 방향이 일치한다', () => {
  const start = terraceWalkStart(deck, 2, [
    { room: 2, other: -1, side: 'E', line: 8, from: 10, to: 14 },
    { room: 2, other: -1, side: 'S', line: 15, from: 0, to: 16 },
  ], officeWallLooks([{ dir:'v', line:8, from:11, to:14, kind:'rail' }, ...office.wallSkins!]));
  assert.equal(start.yaw,3);
  for(const yaw of [0,.25,1,1.9,2,3,3.75]) {
    const view={yaw,pitch:10}, pose=terraceWalkPose(view,deck,16/9,0);
    const w=terraceWalkInput(view,{x:0,z:-1});
    assert.ok(Math.hypot(deck.x+w.x-pose.target.x,deck.z+w.z-pose.target.z)<1e-6);
  }
});
