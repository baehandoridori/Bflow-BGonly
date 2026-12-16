import test from 'node:test';
import assert from 'node:assert/strict';
import { changeRoom, newRoom, type ClubRoom, type Member } from '../src/features/office/club/clubRules.ts';
import { roomFrames } from '../src/features/office/club/clubWire.ts';
import { ClubNetwork } from '../src/features/office/club/clubNetwork.ts';
import { matchRecord, type MatchRecord } from '../src/features/office/club/matchRecords.ts';
import type { OfficeLiveEvent } from '../src/shared/officeLive.ts';

const roster: Member[] = ['a','b','c'].map(id => ({id,name:'팀원 '+id,bot:false}));
const [a,b,c] = roster;
function setup(game:ClubRoom['game'], players=roster.slice(0,2)) {
  let room=newRoom({type:'create',game,title:'전적 확인',max:players.length},players[0]);
  for(const p of players.slice(1))room=changeRoom(room,{type:'join'},p)!;
  return changeRoom(room,{type:'start'},players[0])!;
}
const move=(r:ClubRoom,to:number)=>({type:'play' as const,started:r.started,ply:r.state!.ply,
  action:{type:'place' as const,to,label:''}});

test('대전은 내 관점으로 승·무·패를 기록하고 대기, 관전, 중도 퇴장은 제외한다',()=>{
  for(const game of ['gomoku','chess','othello'] as const) {
    const play=setup(game);
    assert.equal(matchRecord(play,a.id),null);
    assert.equal(matchRecord(changeRoom(play,{type:'leave'},b)!,a.id),null);
    const end:ClubRoom={...play,phase:'result',spectators:[c],state:{...play.state!,winners:[1]}};
    assert.equal(matchRecord(end,c.id),null);
    assert.deepEqual(matchRecord(end,b.id),{
      id:`a:${play.id}:${play.started}`,game,practice:false,outcome:'win',cooperative:false,
      peers:[{id:'a',name:a.name,outcome:'win'}],
    });
    assert.equal(matchRecord(end,a.id)?.outcome,'loss');
    end.state!.winners=[];
    assert.equal(matchRecord(end,a.id)?.peers[0].outcome,'draw');
    const again=changeRoom(end,{type:'reset'},a)!;
    assert.equal(matchRecord(again,a.id),null);
    const next=changeRoom(again,{type:'start'},a)!;
    assert.notEqual(matchRecord({...end,started:next.started},a.id)?.id,matchRecord(end,a.id)?.id);
  }
});

test('협동 카드 게임의 빈 승자 목록은 동료와 함께 패배한 판이다',()=>{
  for(const game of ['gang','regicide'] as const) {
    const r=setup(game,roster);
    r.phase='result';
    assert.equal(matchRecord(r,a.id),null);
    r.cards!.winners=[];
    assert.equal(matchRecord(r,a.id)?.cooperative,true);
    assert.deepEqual(matchRecord(r,a.id)?.peers,[b,c].map(p=>({id:p.id,name:p.name,outcome:'loss'})));
    r.cards!.winners=[0,1,2];
    assert.equal(matchRecord(r,b.id)?.outcome,'win');
  }
});

test('얼음땡의 도망자에게는 술래만, 술래에게는 모든 도망자가 상대다',()=>{
  const r=setup('freeze',roster);
  for(const message of ['술래 승리!', '도망자 승리!']){
    const end=changeRoom(r,{type:'finish',message},a)!;
    const hostWins=message.startsWith('술래');
    assert.deepEqual(matchRecord(end,a.id)?.peers,[b,c].map(p=>({id:p.id,name:p.name,outcome:hostWins?'win':'loss'})));
    assert.deepEqual(matchRecord(end,c.id)?.peers,[{id:a.id,name:a.name,outcome:hostWins?'loss':'win'}]);
  }
});

test('봇과 함께한 판, 같은 계정으로 연 미리보기는 연습에만 포함한다',()=>{
  const mixed=setup('freeze',[a,b,{id:'bot-1',name:'연습 상대 1',bot:true}]);
  const end=changeRoom(mixed,{type:'finish',message:'술래 승리!'},a)!;
  assert.equal(matchRecord(end,'bot-1'),null);
  assert.equal(matchRecord(end,b.id)?.practice,true);
  assert.deepEqual(matchRecord(end,b.id)?.peers,[]);
  const preview=setup('freeze',[{...a,officeId:'user'},{...b,officeId:'user'}]);
  const done=changeRoom(preview,{type:'finish',message:'술래 승리!'},a)!;
  assert.equal(matchRecord(done,a.id)?.practice,true);
  assert.equal(matchRecord(done,b.id),null);
});

test('마지막 돌이 내 화면에 먼저 보이더라도 방장이 확인할 때까지 기록하지 않는다',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const listeners=new Map<string,(event:OfficeLiveEvent)=>void>();
  const records:MatchRecord[][]=[[],[],[]];
  const clients=roster.map((p,i)=>new ClubNetwork(p,roster,{
    listen:fn=>{listeners.set(p.id,fn);return()=>{listeners.delete(p.id)}},
    meter:async()=>({on:true,here:roster.map(m=>m.id)}),
    send:frame=>{for(const [id,receive] of listeners)if(id!==p.id)receive({t:'club',u:p.id,frame})},
    match:result=>records[i].push(result),
  }));
  t.after(()=>clients.forEach(client=>client.dispose()));
  const [host,guest,viewer]=clients;
  clients.forEach(client=>client.open());
  await Promise.resolve();
  const tick=()=>t.mock.timers.tick(100);
  await host.update('',{type:'create',game:'gomoku',title:'다섯 돌',max:2});
  tick();
  const read=()=>host.read()[0];
  const id=read().id;
  const join=guest.update(id,{type:'join'});tick();assert.equal(await join,'');
  await host.update(id,{type:'start'});tick();
  const watch=viewer.update(id,{type:'spectate'});tick();assert.equal(await watch,'');
  for(const to of [15,0,16,1,17,2,18,3,24]){
    const play=clients[read().state!.turn].update(id,move(read(),to));tick();assert.equal(await play,'');
  }
  const last=guest.update(id,move(read(),4));
  assert.equal(guest.read()[0].phase,'result');
  assert.deepEqual(records.map(r=>r.length),[1,0,0]);
  tick();assert.equal(await last,'');
  assert.equal(records[0][0].outcome,'loss');
  assert.equal(records[1][0].outcome,'win');
  assert.equal(records[0][0].id,records[1][0].id);
  listeners.get(b.id)!({t:'club',u:a.id,frame:roomFrames(read())[0]});
  const leave=viewer.update(id,{type:'leave'});tick();assert.equal(await leave,'');
  assert.deepEqual(records.map(r=>r.length),[1,1,0]);
});

test('미리보기 두 탭은 방의 탭 ID 대신 계정 ID로 기록하고 이전 저장 알림은 한 번만 센다',async t=>{
  const target=Object.assign(new EventTarget(),{__bflowMockOffice:true,setInterval,clearInterval});
  const store=new Map<string,string>();
  const storage={
    getItem:(k:string)=>store.get(k)??null,
    setItem:(k:string,v:string)=>store.set(k,v),
    removeItem:(k:string)=>store.delete(k),
  };
  for(const [key,value] of Object.entries({window:target,localStorage:storage})){
    const before=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{if(before)Object.defineProperty(globalThis,key,before);else Reflect.deleteProperty(globalThis,key)});
  }
  const path='../src/features/office/club/rooms.ts?tab=';
  const [host,guest]:typeof import('../src/features/office/club/rooms.ts')[]=
    await Promise.all([import(path+'host'),import(path+'guest')]);
  host.configureClub(a,roster);guest.configureClub(b,roster);
  const matches:{userId:string;match:MatchRecord}[]=[];
  target.addEventListener('baeside:match',e=>matches.push((e as CustomEvent).detail));
  const off=guest.watchRooms(()=>{});
  try {
    await host.updateRoom('',{type:'create',game:'freeze',max:2,title:'추격전'},a.name);
    const id=host.readRooms()[0].id;
    assert.equal(await guest.updateRoom(id,{type:'join'},b.name),'');
    await host.updateRoom(id,{type:'start'},a.name);
    assert.equal(matches.length,0);
    await host.updateRoom(id,{type:'finish',message:'술래 승리!'},a.name);
    const key='bflow:preview:office-club:v1';
    const newValue=store.get(key);
    await host.updateRoom(id,{type:'reset'},a.name);
    for(let i=0;i<2;i++)target.dispatchEvent(Object.assign(new Event('storage'),{key,newValue}));
    assert.deepEqual(matches.map(m=>[m.userId,m.match.outcome,m.match.peers[0].id]),[['a','win','b'],['b','loss','a']]);
    assert.equal(matches[0].match.id,matches[1].match.id);
  } finally {off()}
});
