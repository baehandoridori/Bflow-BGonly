import test from 'node:test';
import assert from 'node:assert/strict';
import { FAR, TankCamera } from '../src/features/habitat/aquarium/camera.ts';
const settle = (c: TankCamera, p?: {x:number;y:number}) => {
  for(let i=0;i<30;i++) c.update(.1, p);
};
test('유리 밖까지 축소한 뒤에도 가운데 수조 좌표를 유지한다', () => {
  const c = new TankCamera();
  c.move(.01,.09,.9); settle(c);
  assert.equal(c.zoom,FAR);
  assert.deepEqual(c.world(.5,.5),{x:.5,y:.5});
  assert.ok(c.world(.1,.1).x < 0);
  c.reset(); settle(c);
  assert.deepEqual(c.world(.25,.25),{x:.25,y:.25});
});
test('포인터 위치에서 확대하고 끝에서 멈추며 관찰 대상이 사라지면 복원한다', () => {
  const c = new TankCamera();
  c.move(2,.25,.75); settle(c);
  assert.ok(Math.abs(c.world(.25,.75).x-.25)<.0001);
  c.pan(-5,7); settle(c);
  assert.ok(c.world(1,0).x<=1 && c.world(1,0).y>=0);
  c.track(4); settle(c,{x:.1,y:.8});
  assert.equal(c.zoom,2.5);
  assert.ok(c.world(0,0).x>=0);
  settle(c); assert.equal(c.follow,0); assert.equal(c.zoom,1);
});
