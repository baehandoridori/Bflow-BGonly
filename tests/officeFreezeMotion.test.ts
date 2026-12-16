import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOfficeGrid, officeHits } from '../src/features/office/domain/officeGrid.ts';
import { officeWalkerFrame } from '../src/features/office/domain/officeMove.ts';
import { body, CARRIED, FLYING, ICE, OUT, spawn } from '../src/features/office/club/freezeGame.ts';
import { FreezeMotion } from '../src/features/office/club/freezeMotion.ts';

const layout = { rooms:[{ id:'a', name:'사무실', floor:'#473232', wall:'#727171', rects:[{ x:0,z:0,w:16,d:12 }] }], wallItems:[] };
const gym = buildOfficeGrid(layout);

test('얼음땡은 술래와 도망자 모두 게임 좌표 사이에 발을 바꾸며 걷고, 마지막 좌표를 넘지 않는다',()=>{
  for (const i of [0,1]) {
    const p=spawn({x:1,z:6},i);
    const pose=body(i,p), track=new FreezeMotion(p,0);
    for (let packet=1; packet<=4; packet++) {
      p.x+=1.44;
      p.moving=true;
      p.dir='R';
      const truth={...p}, frames=new Set<string>();
      let moved=0;
      for(let f=0;f<24;f++) {
        const before=pose.x;
        track.draw(gym,pose,p,400*packet+1000*f/60,1/60);
        if(pose.x!==before) moved++;
        assert.ok(pose.x>=before && pose.x<=p.x && pose.x-before<.13);
        frames.add(officeWalkerFrame(pose));
      }
      assert.ok(moved>=20,'한 구간의 24장 중 20장 이상 전진');
      assert.ok(frames.size>=3);
      assert.deepEqual(p,truth,'판정 좌표를 바꾸지 않는다');
    }
    track.draw(gym,pose,p,2500,.1);
    assert.equal(pose.x,p.x);
    assert.equal(pose.moving,false);
  }
});

test('실시간 사무실 걷기는 경기 소식이 뜸할 때도 따라가며 얼거나 잡히면 즉시 판정 좌표를 쓴다',()=>{
  const p=spawn({x:2,z:6},1), pose=body(1,p), track=new FreezeMotion(p,0);
  p.moving=true;
  for(let i=1;i<=15;i++){
    const remote={...p,x:2+.06*i,seated:false};
    track.draw(gym,pose,p,i*1000/60,1/60,remote);
    assert.ok(pose.x>remote.x-.2 && pose.x<=remote.x);
  }
  assert.equal(p.x,2);
  for(const status of [ICE,CARRIED,FLYING,OUT] as const) {
    Object.assign(p,{status,x:p.x+.65,moving:false,walkT:0});
    track.draw(gym,pose,p,300,.016,{...p,x:4,seated:false,moving:true});
    assert.deepEqual(pose,body(1,p));
  }
});

test('가구를 관통하는 보간과 오래된 원격 위치를 배제하고, 창을 다시 열면 즉시 따라간다',()=>{
  const grid=buildOfficeGrid(layout,[{x0:3,z0:5,x1:4,z1:7}]);
  const p=spawn({x:2.5,z:6},1), pose=body(1,p), track=new FreezeMotion(p,0);
  p.moving=true;
  track.draw(grid,pose,p,400,.016,{...p,x:4.5,seated:false});
  assert.equal(pose.x,2.5);
  track.draw(grid,pose,p,430,.016,{...p,x:11,seated:false});
  assert.equal(pose.x,2.5);
  p.x=4.5;
  for(let f=0;f<24;f++){
    track.draw(grid,pose,p,800+1000*f/60,1/60);
    assert.equal(officeHits(grid,pose.x,pose.z),false);
  }
  assert.equal(pose.x,4.5);
  p.x=6;
  track.draw(grid,pose,p,2400,1.2);
  assert.equal(pose.x,6);
});
