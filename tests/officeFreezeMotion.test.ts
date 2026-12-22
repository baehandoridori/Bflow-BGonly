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

test('달리는 사람은 한참 늦은 게임 소식의 자리로 끌려가지 않고, 걸음의 소식이 끊기면 게임 소식으로 돌아간다(v1.175.0)',()=>{
  // 초당 6.3칸으로 달리는데 게임 소식은 0.45초마다, 0.6초 묵은 자리로 온다 — 3.8칸 뒤다.
  const p=spawn({x:1,z:6},1), pose=body(1,p), track=new FreezeMotion(p,0), speed=6.3, late=600;
  p.moving=true;p.dir='R';
  const at=(ms:number)=>1+speed*Math.max(0,ms)/1000;
  let back=0,jump=0;
  for(let f=1;f<=130;f++){
    const now=f*1000/60;
    if(Math.floor(now/450)>Math.floor((now-1000/60)/450))p.x=at(now-late);
    const before=pose.x;
    track.draw(gym,pose,p,now,1/60,{...p,x:at(now),seated:false,moving:true});
    if(pose.x<before-1e-9)back++;
    if(Math.abs(pose.x-before)>.4)jump++;
  }
  assert.deepEqual([back,jump],[0,0]);
  assert.ok(at(130*1000/60)-pose.x<.1,'지금 달리고 있는 자리에 그린다');
  // 걸음의 소식이 끊겨 그 자리에 선 채인데 게임 소식은 다른 데로 가고 있다.
  const stuck={...p,x:pose.x,seated:false,moving:false};
  p.x=3;p.z=6;
  for(let f=1;f<=180;f++){
    const now=2167+f*1000/60;
    if(f%27===0)p.x=Math.max(1,p.x-.5);
    track.draw(gym,pose,p,now,1/60,stuck);
  }
  assert.ok(Math.abs(pose.x-p.x)<.6,`게임 소식의 자리로: ${pose.x} / ${p.x}`);
});
