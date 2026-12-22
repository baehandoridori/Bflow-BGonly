import assert from 'node:assert/strict';
import test from 'node:test';
import { aquariumWalkRoom, WALKERS } from '../src/features/office/domain/aquariumWalk.ts';
import { officeHits } from '../src/features/office/domain/officeGrid.ts';
import { officeKeyDirection } from '../src/features/office/domain/officeInput.ts';
import { sendOfficeWalker, walkOffice } from '../src/features/office/domain/officeMove.ts';

test('두 화면의 시선은 마주 보고 왼쪽·오른쪽 걸음과 방향은 나란히 따라간다',()=>{
  const room = aquariumWalkRoom();
  const me = room.start(), middle = room.through(me)!;
  assert.equal(middle.frame,'D0');
  assert.equal(middle.u,.5);
  assert.equal(middle.art,WALKERS[0].art);
  walkOffice(me,room.grid,officeKeyDirection(['KeyA']),.09);
  assert.ok(room.through(me)!.u < .5);
  assert.equal(room.through(me)!.frame,'L1');
  walkOffice(me,room.grid,officeKeyDirection(['ArrowRight']),.2);
  assert.ok(room.through(me)!.u > .5);
  assert.equal(room.through(me)!.frame,'R2');
  walkOffice(me,room.grid,officeKeyDirection([]),.2);
  assert.equal(room.through(me)!.frame,'R0');
  assert.equal(room.through(room.start())!.u,.5);
});

test('체험판에서 하루와 나루를 바꾸면 걷던 위치와 걸음은 유지하고 그림과 계정이 함께 바뀐다',()=>{
  const room = aquariumWalkRoom(), me = room.start();
  walkOffice(me,room.grid,officeKeyDirection(['ArrowRight']),.1);
  const first = room.through(me)!;
  const guest = room.through(me,WALKERS[1])!;
  assert.equal(first.userId,'demo');
  assert.equal(guest.userId,'demo-guest');
  assert.equal(guest.frame,first.frame);
  assert.equal(guest.u,first.u);
  assert.equal(guest.distance,first.distance);
  for (const dir of ['U','D','L','R'] as const) assert.notDeepEqual(first.art[dir].data,guest.art[dir].data);
  assert.deepEqual(room.through(me,WALKERS[0]),first);
});

test('유리 가까이 걸으면 수조 앞에서 멈추고 방 안쪽까지 걸어가면 사라진다',()=>{
  const room = aquariumWalkRoom(), me = room.start();
  const middle = room.through(me)!;
  walkOffice(me,room.grid,officeKeyDirection(['ArrowUp']),1);
  assert.ok(room.through(me)!.distance < middle.distance);
  assert.ok(me.z > 1);
  assert.equal(officeHits(room.grid,me.x,me.z),false);
  assert.ok(sendOfficeWalker(me,room.grid,3.5,5.5));
  walkOffice(me,room.grid,officeKeyDirection([]),2);
  assert.equal(me.moving,false);
  assert.equal(room.through(me),null);
  assert.ok(sendOfficeWalker(me,room.grid,room.tank.x,room.tank.z+1));
  walkOffice(me,room.grid,officeKeyDirection([]),2);
  assert.ok(room.through(me));
});
