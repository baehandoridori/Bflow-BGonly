import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { OfficeLiveRoom, officeKoreanDay, parseOfficeClubFrame } from '../src/shared/officeLive.ts';
import type { OfficeLiveEvent, OfficeClubFrame } from '../src/shared/officeLive.ts';
import { changeRoom, newRoom } from '../src/features/office/club/clubRules.ts';
import type { ClubRoom, Member } from '../src/features/office/club/clubRules.ts';
import { roomFrames, RoomDecoder, frame } from '../src/features/office/club/clubWire.ts';
import { ClubNetwork } from '../src/features/office/club/clubNetwork.ts';
import { freezeFrame, readFreeze } from '../src/features/office/club/freezeWire.ts';
import { legalActions } from '../src/features/office/board/index.ts';

const people:Member[] = ['a','b','c','d'].map((id,i)=>({id,name:'사람'+i,bot:false}));
const [a,b,c,d]=people;
const make = (game:ClubRoom['game']='gomoku',quick=false)=>newRoom({type:'create',game,title:'오후 대국',max:8,quick},a);
const join = (r:ClubRoom,user=b)=>changeRoom(r,{type:'join'},user)!;
const start = (r:ClubRoom)=>changeRoom(r,{type:'start'},a)!;
const play = (r:ClubRoom,idx=0)=>({type:'play' as const,started:r.started,ply:r.state!.ply,action:legalActions(r.state!)[idx]});

test('선택한 테이블이 대기부터 경기까지 유지되고 잘못된 번호는 받지 않는다',()=>{
  const waiting=newRoom({type:'create',title:'테이블',game:'chess',max:2,table:2**32},a);
  const waitingPacket=roomFrames(waiting)[0];
  assert.equal(parseOfficeClubFrame(waitingPacket)?.table,2**32);
  const decoder=new RoomDecoder();
  const before=decoder.read(a.id,waitingPacket,people)!;
  assert.equal(before.table,2**32);
  const packet=roomFrames(start(join(waiting)))[0];
  assert.equal(decoder.read(a.id,packet,people,before)?.table,2**32);
  assert.equal(decoder.read(a.id,{...packet,table:12},people,before),null);
  for(const table of [0,-1,1.25,'1',2**32+1])assert.equal(parseOfficeClubFrame({...packet,table}),null);
  assert.equal(parseOfficeClubFrame({...frame([0]),table:1}),null);
  assert.equal(parseOfficeClubFrame({...roomFrames(make('freeze'))[0],table:1}),null);
});

test('사무실에서 로비를 열지 않아도 참가자만 표시하고 종료·퇴장 뒤 표식을 지운다',async()=>{
  const prev=Object.getOwnPropertyDescriptor(globalThis,'window');
  let hear:(e:OfficeLiveEvent)=>void=()=>{};
  const api={onOfficeLive:(cb:typeof hear)=>{hear=cb;return ()=>{hear=()=>{}}}};
  Object.defineProperty(globalThis,'window',{configurable:true,value:Object.assign(new EventTarget(),{electronAPI:api})});
  try{
    const {watchClubPlayers,clientId}=await import('../src/features/office/club/rooms.ts');
    let labels:ReadonlyMap<string,string>=new Map(), frozen:string[]=[];
    let invites:ReadonlyMap<string,import('../src/features/office/club/clubInvite.ts').ClubInvite>=new Map();
    const status=watchClubPlayers('local',(ice,board,rooms)=>{frozen=ice;labels=board;invites=rooms});
    const waiting=make('chess'),room=join(waiting);
    const push=(r:ClubRoom)=>hear({t:'club',u:a.id,frame:roomFrames(r)[0]});
    hear({t:'here',people:people.map(({id})=>({s:'s'+id,u:id,at:{v:1,x:0,z:0,k:'s',d:'D'}}))});
    push(waiting);
    const {invitationError}=await import('../src/features/office/club/clubInvite.ts');
    const invitation=invites.get(a.id)!;
    assert.deepEqual(invitation,{host:a.id,id:waiting.id,game:'체스',title:'오후 대국',count:1,max:2,mine:false});
    assert.equal(invitationError(invitation,waiting),'');
    assert.match(invitationError(invitation,room),/마지막/);
    assert.match(invitationError(invitation,{...waiting,host:b.id}),/방장/);
    push(room);
    assert.equal(invites.get(a.id)?.count,2);
    assert.equal(labels.get(a.id),'체스 대기 중');
    const playing=changeRoom(start(room),{type:'spectate'},c)!;
    push(playing);push(room);
    assert.equal(invites.size,0);
    assert.deepEqual([...labels],[[a.id,'체스 플레이 중'],[b.id,'체스 플레이 중']]);
    hear({t:'club',u:a.id,frame:frame([2,Number(room.id)])});
    push(playing);
    assert.equal(labels.size,0);
    status.update(newRoom({type:'create',title:'연습',game:'othello',max:2,quick:true},{...a,id:clientId}));
    assert.equal(labels.get('local'),'오셀로 플레이 중');
    status.update();
    assert.equal(labels.size,0);
    push(start(join(make('freeze'))));
    assert.deepEqual(frozen,[a.id,b.id]);
    hear({t:'here',people:[]});
    assert.deepEqual(frozen,[]);
    status.stop();
  }finally{
    if(prev)Object.defineProperty(globalThis,'window',prev);
    else Reflect.deleteProperty(globalThis,'window');
  }
});

test('방장 권한, 정원, 중복 참가 금지, 관전자의 대국·기권 제한, 봇 대리 착수 거부',()=>{
  const room=make();
  assert.equal(room.max,2);
  assert.throws(()=>join(room,a));
  assert.throws(()=>start(room));
  const pair=join(room);
  assert.throws(()=>join(pair,c));
  assert.throws(()=>changeRoom(pair,{type:'bot'},b));
  assert.throws(()=>changeRoom(pair,{type:'start'},b));
  const running=start(pair);
  assert.throws(()=>changeRoom(running,play(running),b));
  const watching=changeRoom(running,{type:'spectate'},c)!;
  assert.equal(watching.spectators[0].id,c.id);
  assert.throws(()=>changeRoom(watching,play(running),c));
  assert.throws(()=>changeRoom(watching,{type:'reset'},c));
  assert.equal(changeRoom(watching,{type:'leave'},c)!.phase,'play');
  assert.equal(changeRoom(watching,{type:'leave'},b)!.phase,'result');
  assert.equal(changeRoom(watching,{type:'leave'},a),null);
  const practice=make('othello',true);
  const moved=changeRoom(practice,play(practice),a)!;
  assert.equal(changeRoom(moved,play(practice),a),moved);
  assert.throws(()=>changeRoom(moved,play(moved),a));
  assert.equal(changeRoom(moved,{...play(moved),action:undefined},a)!.state!.ply,2);
  const tag=start(join(make('freeze')));
  assert.throws(()=>changeRoom(tag,{type:'spectate'},c));
  assert.throws(()=>changeRoom(tag,{type:'finish',winner:'hunter'},b));
  const clean=newRoom({type:'create',title:'  방\n제목\u202e1234567890123456789',game:'chess',max:2},a);
  assert.equal(clean.title.length,20);
  assert.ok(!/[\r\n\u202e]/.test(clean.title));
});

test('통로는 현재 명단으로 발신자를 정하며 이름·채팅·보낸 쪽의 계정 주장은 전달하지 않는다',()=>{
  const events:OfficeLiveEvent[]=[], sent:unknown[]=[];
  const usage:{day:string;sent:number;received:number;billed:number;requests:number;game?:number}={day:officeKoreanDay(Date.now()),sent:0,received:0,billed:0,requests:0};
  const live=new OfficeLiveRoom({me:'a',event:e=>events.push(e),out:p=>sent.push(p),usage});
  live.setPeople(['a','b']);
  live.enter('00000001');
  const own=live.hello();
  live.presence({'00000001':[own],'00000002':[{...own,u:'b'}],'00000003':[{...own,u:'c'}]});
  const ask={...frame([0]),u:'a',title:'금지',message:'금지'};
  live.deed(ask);
  assert.deepEqual(sent,[{v:1,k:'b',q:[0],s:'00000001'}]);
  // 게임 소식은 걷기와 따로 센 게임 몫에 든다(v1.170.0 — 결정 9).
  assert.equal(usage.billed,0);
  assert.equal(usage.game,2);
  live.message({...ask,s:'00000003'});
  live.message({...ask,s:'00000002'});
  assert.deepEqual(events.filter(e=>e.t==='club'),[{t:'club',u:'b',frame:frame([0])}]);
  live.setPeople(['a']);
  live.message({...ask,s:'00000002'});
  assert.equal(events.filter(e=>e.t==='club').length,1);
  for(const q of [[NaN],[1,0],[2,1.5],[10,2],Array(151).fill(1)])assert.equal(parseOfficeClubFrame(frame(q)),null);
  live.dispose();
});

test('세 보드게임의 기보를 같은 상태로 복원하며 임의 발신·불법수·옛 정보 거절',()=>{
  for(const id of ['gomoku','othello','chess'] as const){
    let r=start(join(make(id)));
    const decoder=new RoomDecoder();
    const initial=roomFrames(r)[0];
    assert.equal(decoder.read(b.id,initial,people),null);
    let replica=decoder.read(a.id,initial,people)!;
    assert.equal(replica.title,r.title);
    for(let i=0;i<12&&r.phase==='play';i++){
      r=changeRoom(r,play(r),r.players[r.state!.turn])!;
      const packet=roomFrames(r)[0];
      assert.ok(parseOfficeClubFrame(packet));
      replica=decoder.read(a.id,packet,people,replica)!;
      assert.deepEqual(replica.state,r.state);
      assert.equal(decoder.read(a.id,initial,people,replica),null);
    }
    const final=roomFrames(r)[0];
    assert.deepEqual(decoder.read(a.id,final,people)!.state,r.state);
    final.q[final.q.length-1]=32767;
    assert.equal(decoder.read(a.id,final,people),null);
  }
});

test('긴 오목은 전송 크기를 지키고 여러 묶음이 뒤집혀 와도 온전히 복원한다',()=>{
  let r=start(join(make()));
  const next=[[],[]] as [number[],number[]];
  for(let i=0;i<225;i++)next[(Math.floor(i/15)+Math.floor(i%15/2))%2].push(i);
  for(let j=0;j<155;j++){
    const to=next[r.state!.turn].shift()!;
    const cmd={...play(r),action:{type:'place' as const,to,label:''}};
    r=changeRoom(r,cmd,r.players[r.state!.turn])!;
  }
  const parts=roomFrames(r);
  assert.equal(parts.length,2);
  assert.ok(parts.every(p=>!!parseOfficeClubFrame(p)));
  const receiver=new RoomDecoder();
  assert.equal(receiver.read(a.id,parts[1],people),null);
  assert.deepEqual(receiver.read(a.id,parts[0],people)?.state,r.state);
});

test('얼음땡은 참가자 위치만 방장에게, 전체 신호는 방장에게서만 받고 오래된 판·비참가자 거절',()=>{
  const r=start(join(make('freeze')));
  const now=Date.now();
  const pose={x:1.5,z:2.5,index:1,moving:true,walkT:3.25,dir:'R'};
  const walk={type:'walk',id:b.id,started:r.started,seq:now,pose,ice:3};
  const q=freezeFrame(r,b.id,walk)!.q;
  assert.deepEqual(readFreeze(r,a.id,b.id,q),walk);
  assert.equal(readFreeze(r,a.id,c.id,q),null);
  assert.equal(readFreeze({...r,started:now+2},a.id,b.id,q),null);
  const player={...pose,ice:0,used:0,status:4,safeUntil:0,since:now,launch:{x:1,z:1,dir:'D'}};
  const state={type:'state',id:a.id,started:r.started,seq:now,at:now,end:now+60000,players:[{...player,index:0},player]};
  const packet=freezeFrame(r,a.id,state)!;
  assert.ok(parseOfficeClubFrame(packet));
  assert.deepEqual(readFreeze(r,b.id,a.id,packet.q),state);
  assert.equal(readFreeze(r,b.id,b.id,packet.q),null);
  assert.equal(freezeFrame(r,b.id,state),null);
  const bad=q.slice();bad[4]=500000;
  assert.equal(readFreeze(r,a.id,b.id,bad),null);
});

test('독립된 통로 네 개에서 동시 참가, 관전·퇴장, 일시 끊김과 기보 복원',async t=>{
  const sockets=new Map<string,(event:OfficeLiveEvent)=>void>();
  const available=new Set(people.map(p=>p.id));
  const send=(id:string,packet:OfficeClubFrame)=>{
    for(const [peer,receive] of sockets)if(id!==peer && available.has(peer)&&available.has(id)){
      receive({t:'club',u:id,frame:structuredClone(packet)});
    }
  };
  const clients=people.map(me=>new ClubNetwork(me,people,{
    meter:async()=>({on:true,here:[...available]}),
    listen:receive=>{sockets.set(me.id,receive);return ()=>{sockets.delete(me.id)}},
    send:p=>send(me.id,p),
  }));
  function presence(){
    for(const [id,fn] of sockets)fn({t:'here',people:available.has(id)?[...available].filter(p=>p!==id).map(u=>({
      s:'0000000'+u,u,at:{v:1,k:'s',x:0,z:0,d:'D'},
    })):[]});
  }
  clients.forEach(n=>n.open());
  t.after(()=>clients.forEach(n=>n.dispose()));
  const [host,guest,viewer,other]=clients;
  await delay(10);
  assert.equal(await host.update('',{type:'create',title:'오목',game:'gomoku',max:2}),'');
  await delay(100);
  const room=()=>host.read()[0];
  const id=room().id;
  assert.equal(guest.read()[0].id,id);
  const answers=await Promise.all([guest.update(id,{type:'join'}),other.update(id,{type:'join'})]);
  assert.equal(answers.filter(s=>!s).length,1);
  assert.equal(room().players.length,2);
  assert.equal(await host.update(id,{type:'start'}),'');
  await delay(100);
  assert.equal(await viewer.update(id,{type:'spectate'}),'');
  assert.equal(room().spectators.length,1);
  assert.ok(await viewer.update(id,play(room())));
  assert.equal(await host.update(id,play(room())),'');
  await delay(100);
  assert.deepEqual(viewer.read()[0].state,room().state);
  const player=room().players[1].id==='b'?guest:other;
  assert.equal(await player.update(id,play(room())),'');
  assert.equal(room().state!.ply,2);
  available.delete(room().players[1].id);presence();
  assert.equal(room().players[1].offline,true);
  await host.update(id,play(room()));
  await delay(100);
  assert.equal(player.read()[0].state!.ply,2);
  available.add(room().players[1].id);presence();
  await delay(100);
  assert.equal(room().players[1].offline,false);
  assert.deepEqual(player.read()[0].state,room().state);
  assert.equal(await viewer.update(id,{type:'leave'}),'');
  assert.equal(room().phase,'play');
  assert.equal(room().spectators.length,0);
  assert.equal(await player.update(id,{type:'leave'}),'');
  assert.equal(room().phase,'result');
  assert.equal(await host.update(id,{type:'reset'}),'');
  assert.equal(await host.update(id,{type:'leave'}),'');
  assert.equal(viewer.read().length,0);
});

test('사무실만 온라인인 방장 · 닫는 신호를 놓친 뒤 복귀와 퇴장, 늦은 광고 차단',async t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:Date.UTC(2026,11,15)});
  const listeners=new Map<string,(e:OfficeLiveEvent)=>void>();
  const bridge=(me:Member,peer:Member)=>new ClubNetwork(me,people,{
    meter:async()=>({on:true,here:[me.id,peer.id]}),
    listen:fn=>{listeners.set(me.id,fn);return()=>{listeners.delete(me.id)}},
    send:packet=>listeners.get(peer.id)?.({t:'club',u:me.id,frame:structuredClone(packet)}),
  });
  const host=bridge(a,b),guest=bridge(b,a);
  const tick=(ms=100)=>t.mock.timers.tick(ms);
  const enter=async()=>{guest.open();await Promise.resolve();tick()};
  t.after(()=>{guest.dispose();host.dispose();t.mock.timers.reset()});
  const create={type:'create' as const,game:'gomoku' as const,title:'참가 확인',max:2};
  host.open();await enter();
  await host.update('',create);tick();
  const id=host.read()[0].id;
  const joining=guest.update(id,{type:'join'});tick();assert.equal(await joining,'');
  await host.update(id,{type:'start'});tick();
  assert.equal(guest.read()[0].phase,'play');
  // 같은 판을 확인해 준 방장과는 연결이 끊기지 않는다.
  guest.dispose();await enter();tick(6000);
  assert.equal(guest.read()[0].phase,'play');
  const stale=roomFrames(host.read()[0])[0];
  const late=()=>listeners.get(b.id)?.({t:'club',u:a.id,frame:stale});
  // 닫는 방송을 놓치고 사무실에는 방장이 계속 보여도, 나가기 완료 후 새 방을 열 수 있다.
  guest.dispose();await host.update(id,{type:'leave'});host.dispose();
  await enter();
  const leaving=guest.update(id,{type:'leave'});
  tick(1500);tick(1750);tick(2000);
  assert.equal(await leaving,'');
  assert.equal(guest.read().length,0);
  late();assert.equal(guest.read().length,0);
  assert.equal(await guest.update('',create),'');
  const next=guest.read()[0].id;
  late();assert.equal(guest.read()[0].id,next);
  await guest.update(next,{type:'leave'});
  // 나가기 단추를 누르지 않아도 방 자체의 응답이 없으면 복귀를 끝낸다.
  host.open();await Promise.resolve();await host.update('',create);tick();
  const second=host.read()[0].id;
  const again=guest.update(second,{type:'join'});tick();assert.equal(await again,'');
  guest.dispose();await host.update(second,{type:'leave'});host.dispose();
  await enter();tick(6000);
  assert.deepEqual(guest.read(),[]);
  assert.equal(await guest.update('',create),'');
});

test('미리보기 두 탭 같은 저장소와 Web Locks에서 역할을 지킨다',async()=>{
  const store=new Map<string,string>();
  const oldWindow=globalThis.window, oldStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  Object.defineProperty(globalThis,'window',{configurable:true,value:new EventTarget()});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,String(v)),removeItem:(k:string)=>store.delete(k),
  }});
  let tail=Promise.resolve('');
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request:(_k:string,fn:()=>string)=>tail=tail.then(fn)}}});
  try{
    const path='../src/features/office/club/rooms.ts?tab=';
    const [me,peer,watch]=await Promise.all(['1','2','3'].map(i=>import(path+i)));
    await me.updateRoom('',{type:'create',game:'chess',title:'둘이서',max:2},'테스트');
    const {id}=me.readRooms()[0];
    const answers=await Promise.all([peer.updateRoom(id,{type:'join'},'둘'),watch.updateRoom(id,{type:'join'},'셋')]);
    assert.equal(answers.filter(x=>!x).length,1);
    await me.updateRoom(id,{type:'start'},'테스트');
    assert.equal(await watch.updateRoom(id,{type:'spectate'},'셋'),'');
    assert.equal(me.readRooms()[0].spectators.length,1);
    assert.equal(await me.updateRoom(id,play(me.readRooms()[0]),'테스트'),'');
    assert.equal(peer.readRooms()[0].state.ply,1);
  }finally{
    Object.defineProperty(globalThis,'window',{configurable:true,value:oldWindow});
    if(oldStorage)Object.defineProperty(globalThis,'localStorage',oldStorage);
    else Reflect.deleteProperty(globalThis,'localStorage');
    if(previous)Object.defineProperty(globalThis,'navigator',previous);
  }
});
