import test from 'node:test';
import assert from 'node:assert/strict';
import { GreetingSchool } from '../src/features/habitat/aquarium/greeting.ts';
import aquarium, { type Swimmer } from '../src/features/habitat/aquarium/model.ts';
import { samples } from '../src/features/habitat/aquarium/painting.ts';
import type { Visitor } from '../src/features/habitat/aquarium/visitors.ts';
import { officeDefaultArt } from '../src/features/office/domain/officeSprite.ts';

const base = aquarium.create(643,'reef').fish[5];
const avatar = officeDefaultArt();
const fish = (id=1, artistId='a'): Swimmer => ({
  ...base,id,x:.83,y:.70,vx:0,vy:0,face:1,art:samples[0].art,artist:'동명이인',artistId,
});
const visitor = (u=.24,userId='a'):Visitor => ({
  art:avatar,userId,u,distance:1.6,lift:0,frame:'D0',
});

test('그린 사람과 계정이 같은 가까운 방문자에게만 반응한다',()=>{
  const school = new GreetingSchool();
  const f = fish(), v = visitor();
  const swimmers = [f, {...fish(2),artistId:undefined}, {...fish(3),art:undefined}, fish(4,' ')];
  const absent = [
    visitor(.25,'동명이인'), visitor(.24,'b'), visitor(.24,' '),
    {...v,userId:undefined}, {...v,distance:3.1}, {...v,u:1.3}, {...v,visibility:0},
  ];
  assert.equal(school.update(swimmers,absent,0,2).size,0);
  const nearby=school.update(swimmers,[...absent,v],.1,2);
  assert.deepEqual([...nearby.keys()],[1]);
  assert.equal(nearby.get(1)?.greeting,true);
  assert.equal(school.update([fish(1,'b')],[v],.15,2).size,0);
  assert.equal(school.update(swimmers,[],.2,2).size,0);
});

test('같은 계정의 가까운 위치를 따르고 수조 거리 경계에서 만남을 계속 다시 시작하지 않는다',()=>{
  const school=new GreetingSchool();
  const f=fish(), near=visitor(.22), far={...visitor(.85),distance:2.4};
  assert.equal(school.update([f],[far],81,2).size,0);
  const people=[far,near];
  school.update([f],people,81.01,2);
  const together=school.update([f],people,83.5,2).get(f.id)!;
  assert.ok(Math.abs(together.x-near.u)<.09);
  near.distance=2.4;
  assert.ok(school.update([f],[near],83.6,2).get(f.id)?.greeting);
  near.visibility=0;
  assert.equal(school.update([f],[near],83.7,2).get(f.id)?.greeting,false);
});

test('만나러 가고 도착하면 하트가 떠오르며 원본 좌표와 방문자는 그대로 둔다',()=>{
  const school = new GreetingSchool();
  const f=fish(), v=visitor();
  const before=structuredClone([f,v]);
  let previousX=f.x, previousHeart=0, pulses=0;
  for (let i=0;i<=320;i++) {
    const p=school.update([f],[v],i/40,2).get(f.id)!;
    assert.ok(p.greeting);
    assert.ok(Math.abs(p.x-previousX)<.04);
    assert.ok(p.heart>=0 && p.heart<=1);
    if (i<10) assert.equal(p.heart,0);
    if (i===12) assert.ok(p.x < f.x-.1 && p.face<0);
    if (i>60) assert.ok(Math.abs(p.x-v.u)<.09 && Math.abs(p.y-.44)<.10);
    if (p.heart>0 && previousHeart===0) {
      assert.ok(Math.abs(p.x-v.u)<.11);
      pulses++;
    }
    if (previousHeart>0 && p.heart>0) assert.ok(p.heart>previousHeart);
    previousX=p.x;
    previousHeart=p.heart;
  }
  assert.ok(pulses>=2);
  assert.deepEqual([f,v],before);
});

test('걷는 사람을 따라 방향을 바꾸다가 멀어지면 현재 수조의 헤엄으로 부드럽게 돌아간다',()=>{
  const school=new GreetingSchool();
  const f=fish(), v=visitor();
  for (let i=0;i<=60;i++) school.update([f],[v],i/30,2);
  for (let i=1;i<=30;i++) {
    v.u=.24+.48*i/30;
    const p=school.update([f],[v],2+i/30,2).get(f.id)!;
    if (i>=20) assert.ok(p.face>0);
  }
  const together=school.update([f],[v],3.05,2).get(f.id)!;
  assert.ok(Math.abs(together.x-v.u)<.15);
  v.distance=3.2;
  let previous=together;
  for(let i=1;i<=60;i++) {
    f.x=.12+i*.001;
    const p=school.update([f],[v],3.05+i/30,2).get(f.id);
    if (!p) {
      assert.ok(Math.abs(previous.x-f.x)<.01 && Math.abs(previous.y-f.y)<.01);
      break;
    }
    assert.equal(p.greeting,false);
    assert.equal(p.heart,0);
    assert.ok(Math.abs(p.x-previous.x)<.05);
    previous=p;
  }
  assert.equal(school.update([f],[v],5.1,2).size,0);
});

test('여러 사람의 물고기가 수조 가장자리에 몰려도 자리를 나누고 화면 안에 머문다',()=>{
  const swimmers=Array.from({length:40},(_,i)=>fish(i+1,i%2?'a':'b'));
  for (const [aspect,u] of [[2,0],[2,.5],[2.8,.96],[.7,.24]]) {
    const school=new GreetingSchool();
    const people=[visitor(u,'a'),visitor(u,'b')];
    school.update(swimmers,people,0,aspect);
    const poses=[...school.update(swimmers,people,3,aspect).values()];
    assert.equal(poses.length,swimmers.length);
    poses.forEach((p,i)=>{
      assert.ok(p.x>.025 && p.x<.975 && p.y>.08 && p.y<.84);
      for (const q of poses.slice(0,i)) {
        assert.ok(Math.abs(p.x-q.x)>.05 || Math.abs(p.y-q.y)>.095);
      }
    });
    assert.equal(school.update([],people,3.1,aspect).size,0);
  }
});

test('여섯 사람이 흩어져 서서 수조가 가득 찬 경우에도 남은 틈을 찾는다',()=>{
  const swimmers=Array.from({length:40},(_,i)=>fish(i+1,String(i%6)));
  for (let step=0;step<20;step++) {
    const people=Array.from({length:6},(_,i)=>visitor((step/20 + i*.241)%1,String(i)));
    const school=new GreetingSchool();
    school.update(swimmers,people,0,2);
    const poses=[...school.update(swimmers,people,2,2).values()];
    assert.equal(poses.length,40);
    poses.forEach((p,i)=>{
      for (const q of poses.slice(0,i)) assert.ok(Math.hypot(2*(p.x-q.x),p.y-q.y)>.1);
    });
  }
});

test('화면 갱신 빈도와 관계없이 기다리던 방문자에게 도착하고 오래 자리를 비운 뒤에 흔적을 지운다',()=>{
  const atRate=(rate:number)=>{
    const school=new GreetingSchool();
    const f=fish(), v=visitor();
    const frames=[];
    for (let i=0;i<=2*rate;i++) {
      const p=school.update([f],[v],i/rate,2).get(f.id)!;
      if (i%(rate/2)===0) frames.push(p.x);
    }
    assert.equal(school.update([f],[],80,2).size,0);
    return frames;
  };
  const a=atRate(20), b=atRate(60);
  a.forEach((x,i)=>assert.ok(Math.abs(x-b[i])<.025));
});
