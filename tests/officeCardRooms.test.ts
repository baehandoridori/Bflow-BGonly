import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {parseOfficeClubFrame, type OfficeLiveEvent} from '../src/shared/officeLive.ts';
import {changeRoom,newRoom,type ClubRoom,type Member} from '../src/features/office/club/clubRules.ts';
import {ClubNetwork} from '../src/features/office/club/clubNetwork.ts';
import {roomFrames,RoomDecoder} from '../src/features/office/club/clubWire.ts';
import {chooseRegicide} from '../src/features/office/cards/regicide.ts';
import {gangAction} from '../src/features/office/cards/gang.ts';

const people:Member[]=Array.from({length:7},(_,i)=>({id:'u'+i,bot:false,name:'팀원 '+i}));
const [host,guest,third,viewer]=people;
function move(room:ClubRoom,to:number) {
  return {type:'play' as const,started:room.started,ply:room.cards!.ply,action:{type:'place' as const,label:'',to}};
}
function setup(game:'gang'|'regicide',count:number) {
  let r=newRoom({type:'create',game,title:'카드 모임',max:count},host);
  for(const m of people.slice(1,count))r=changeRoom(r,{type:'join'},m)!;
  return changeRoom(r,{type:'start'},host)!;
}
test('거지갱스터 3인 이상 · 참가자와 관전자 분리 · 좌석 조작과 이전 판 입력은 무시한다',()=>{
  assert.throws(()=>setup('gang',2));
  let r=setup('gang',3);
  r=changeRoom(r,{type:'spectate'},viewer)!;
  assert.throws(()=>changeRoom(r,move(r,1),viewer));
  assert.throws(()=>changeRoom(r,move(r,4097),guest));
  const cmd=move(r,1);
  r=changeRoom(r,cmd,third)!;
  assert.equal(changeRoom(r,cmd,third),r);
  assert.equal(r.moves[0],2*4096+1);
  assert.equal(changeRoom(r,{...move(r,2),started:r.started-1},host),r);
  r=changeRoom(r,{type:'leave'},viewer)!;
  assert.equal(r.phase,'play');
  r=changeRoom(r,{type:'leave'},guest)!;
  assert.equal(r.cards,undefined);
  assert.equal(r.phase,'result');
});
test('두 협동 게임은 최종 결과와 장기 수순까지 다시 만들 수 있다',()=>{
  for(const id of ['gang','regicide'] as const){
    let r=setup(id,id==='gang'?6:4);
    const decode=new RoomDecoder();
    for(let i=0;i<400&&r.phase==='play';i++){
      const s=r.cards!;
      let seat=Math.max(0,s.turn), code:number;
      if(s.id==='gang'){
        if(s.phase==='reveal')code=gangAction.flip;
        else if(s.phase==='report')code=gangAction.next;
        else {seat=s.chips[s.round].findIndex(v=>!v);code=seat+1}
      }else code=chooseRegicide(s,seat)!;
      r=changeRoom(r,move(r,code),people[seat])!;
      if(i%11===0||r.phase==='result'){
        let restored:ClubRoom|null=null;
        for(const f of roomFrames(r).reverse()){
          const packet=parseOfficeClubFrame(f);
          assert.ok(packet);
          restored=decode.read(host.id,packet,people);
        }
        assert.deepEqual(restored?.cards,r.cards);
        assert.equal(restored?.result,r.result);
      }
    }
    assert.equal(r.phase,'result');
    assert.match(r.result,/승리|패배/);
    const again=changeRoom(r,{type:'reset'},host)!;
    assert.equal(again.cards,undefined);
  }
});
test('여섯 좌석 기보가 여러 묶음일 때 순서가 바뀌어도 복원하고 틀린 좌석은 거부한다',()=>{
  let r=setup('gang',6);
  for(let i=0;i<150;i++)r=changeRoom(r,move(r,1),people[5])!;
  const parts=roomFrames(r);
  assert.equal(parts.length,2);
  const d=new RoomDecoder();
  assert.equal(d.read(host.id,parts[1],people),null);
  assert.deepEqual(d.read(host.id,parts[0],people)?.cards,r.cards);
  const wrong=setup('gang',3);
  wrong.moves=[4096*7+1];
  assert.equal(d.read(host.id,roomFrames(wrong)[0],people),null);
});
test('세 참가자 기기와 관전자가 사무실 통로로 칩을 교환하고 한 판을 함께 본다',async t=>{
  const peers=people.slice(0,4);
  const listeners=new Map<string,(e:OfficeLiveEvent)=>void>();
  const clients=peers.map(user=>new ClubNetwork(user,peers,{
    meter:async()=>({on:true,here:peers.map(p=>p.id)}),
    listen:receive=>{listeners.set(user.id,receive);return()=>{listeners.delete(user.id)}},
    send:frame=>{for(const [id,fn] of listeners)if(id!==user.id)fn({t:'club',u:user.id,frame:structuredClone(frame)})}
  }));
  clients.forEach(c=>c.open()); t.after(()=>clients.forEach(c=>c.dispose()));
  await delay(20);
  const [a,b,c,d]=clients;
  const read=()=>a.read()[0];
  await a.update('',{type:'create',game:'gang',max:3,title:'같이 털자'});
  await delay(140);
  const id=read().id;
  assert.equal(await b.update(id,{type:'join'}),'');
  assert.equal(await c.update(id,{type:'join'}),'');
  assert.equal(await a.update(id,{type:'start'}),'');
  await delay(140);
  assert.equal(await d.update(id,{type:'spectate'}),'');
  assert.ok(await d.update(id,move(read(),1)));
  for(const [i,p] of [b,c,a].entries()){
    assert.equal(await p.update(id,move(read(),i+1)),'');
    await delay(120);
    for(const client of clients)assert.deepEqual(client.read()[0].cards,read().cards);
  }
  // 판의 첫 수는 '칩을 바꿀 시간을 둔다'(v1.175.0) — 다 골라도 방장이 넘길 때까지 흰 칩 그대로다.
  assert.deepEqual(read().moves,[gangAction.wait,4097,8194,3]);
  const table=()=>{const s=read().cards;assert.ok(s?.id==='gang');return s};
  assert.equal(table().round,0);
  assert.ok(await b.update(id,move(read(),gangAction.settle)),'참가자가 대신 넘길 수 없다');
  await delay(120);
  assert.equal(await c.update(id,move(read(),1)),'');
  await delay(120);
  assert.deepEqual(table().chips[0],[3,0,1],'다 고른 뒤에도 남의 칩을 가져올 수 있다');
  assert.equal(await b.update(id,move(read(),2)),'');
  await delay(120);
  assert.equal(await a.update(id,move(read(),gangAction.settle)),'');
  await delay(120);
  assert.equal(table().round,1);
  for(const client of clients)assert.deepEqual(client.read()[0].cards,read().cards);
});
