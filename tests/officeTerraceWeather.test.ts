import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { setTimeout as delay } from 'node:timers/promises';
import { OFFICE_OWNER_USER_ID } from '../src/shared/officeTogether.ts';
import { OfficeLiveRoom } from '../src/shared/officeLive.ts';
import type { OfficeLiveEvent } from '../src/shared/officeLive.ts';
import { parseOfficeDeed } from '../src/shared/officeDeed.ts';
import { changeWeather, readWeather, shareTerraceWeather, terraceSkyAt } from '../src/features/office/render/terraceWeather.ts';

test('서울 시간 30분 단위가 고정되고 자동을 재선택해도 재추첨하지 않는다',()=>{
  const midnight=Date.parse('2026-12-31T15:00:00Z');
  const seen=new Set<string>();
  for(let i=0;i<144;i++){
    const block=midnight+i*1800000;
    const sky=terraceSkyAt(block);
    seen.add(sky);
    assert.equal(terraceSkyAt(block+1799999),sky);
  }
  assert.deepEqual([...seen].sort(),['cloud','rain','snow','sun']);
  const sky=terraceSkyAt(Date.now());
  for(let i=0;i<12;i++){
    changeWeather({mode:i%2?'rain':'snow'});
    changeWeather({mode:'auto'});
    assert.equal(readWeather().weather,sky);
  }
});

test('개인 시간이 바뀌어도 하늘 한 칸만 전송, 새 접속에 한 번 안내하고 받는 사람은 되쏘지 않음',async()=>{
  let hear:(e:OfficeLiveEvent)=>void=()=>{};
  const sent:unknown[]=[];
  const api={
    onOfficeLive:(cb:typeof hear)=>{hear=cb;return ()=>{hear=()=>{}}},
    officeLiveDeed:(deed:unknown)=>sent.push(deed),
  };
  const guest={s:'ABCDEFG1',u:'guest',at:{v:1 as const,x:0,z:0,k:'s' as const,d:'D' as const}};
  const off=shareTerraceWeather(true,api);
  try {
    changeWeather({mode:'rain'});
    changeWeather({live:false,minutes:100,blind:2});
    assert.deepEqual(sent,[{v:1,k:'z',m:3}]);
    hear({t:'here',people:[guest]});hear({t:'here',people:[guest]});
    await delay(500);
    assert.equal(sent.length,2);
    changeWeather({mode:'auto'});
    assert.deepEqual(sent[2],{v:1,k:'z',m:0});
  }finally{off?.()}
  const guestOff=shareTerraceWeather(false,api);
  try {
    hear({t:'weather',u:OFFICE_OWNER_USER_ID,mode:4});
    assert.equal(readWeather().weather,'snow');
    assert.equal(readWeather().minutes,100);
    assert.equal(readWeather().blind,2);
    assert.equal(sent.length,3);
    hear({t:'here',people:[]});
    assert.equal(readWeather().mode,'auto');
  }finally{guestOff?.();changeWeather({live:true,blind:0,mode:'auto'})}
});

test('받는 쪽도 명단과 실시간 접속을 확인해 주인 외의 날씨 변경을 거절한다',()=>{
  const events:OfficeLiveEvent[]=[], sent:unknown[]=[];
  const live=new OfficeLiveRoom({
    me:'guest',weatherOwner:OFFICE_OWNER_USER_ID,canSetWeather:()=>true,
    event:e=>events.push(e),out:p=>sent.push(p),usage:{day:'',sent:0,received:0,billed:0,requests:0},
  });
  live.setPeople(['guest','other',OFFICE_OWNER_USER_ID]);
  live.enter('guest001');
  const mine=live.hello();
  live.presence({guest001:[mine],other001:[{...mine,u:'other'}],owner001:[{...mine,u:OFFICE_OWNER_USER_ID}]});
  const switcher={v:1,k:'z',m:2};
  live.deed(switcher);
  assert.deepEqual(sent,[]);
  for(const m of [null,undefined,1.5,'auto',-1,5])assert.equal(parseOfficeDeed({...switcher,m}),null);
  live.message({...switcher,s:'other001',u:OFFICE_OWNER_USER_ID});
  live.message({...switcher,s:'owner001',m:77});
  live.message({...switcher,s:'owner001'});
  assert.deepEqual(events.filter(e=>e.t==='weather'),[{t:'weather',mode:2,u:OFFICE_OWNER_USER_ID}]);
  live.dispose();
});

test('Electron 통로는 서버 출입 답의 owner, 현재 로그인 번호, 열린 방, 주인 계정이 모두 맞아야 보낸다',async()=>{
  const bundle=await build({entryPoints:['electron/officeLiveChannel.ts'],platform:'node',format:'esm',bundle:true,write:false});
  const {createOfficeLiveChannel}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
  const sent:unknown[]=[];
  const now={userId:OFFICE_OWNER_USER_ID,epoch:3,room:'test',access:{owner:false,allowed:true,live:true,people:[OFFICE_OWNER_USER_ID,'guest']}};
  const presence:Record<string,unknown[]>={};
  const channel={
    on(){return channel},
    subscribe(fn:(status:string)=>void){fn('SUBSCRIBED');return channel},
    async track(data:unknown){presence[key]=[data];return 'ok'},
    presenceState:()=>presence,
    async send(data:unknown){sent.push(data)},
  };
  let key='',sync=()=>{};
  const live=createOfficeLiveChannel({
    access:()=>now,refresh:async()=>true,usage:{of:()=>({day:'',sent:0,received:0,billed:0,requests:0}),flush:()=>{},touch:()=>{}},
    requestBudget:3000,dev:true,event:()=>{},
    client:{channel:(_name:string,options:{config:{presence:{key:string}}})=>{
      key=options.config.presence.key;
      return {...channel,on:(type:string,_filter:unknown,fn:()=>void)=>{if(type==='presence')sync=fn;return channel}};
    },removeChannel:async()=>{},realtime:{isConnected:()=>true}},
  });
  try{
    live.mainStatus('SUBSCRIBED');
    live.watch({userId:now.userId,epoch:3});
    presence.guest001=[{v:1,u:'guest',x:0,z:0,d:'D'}];
    sync();
    const action={v:1,k:'z',m:4};
    live.deed(action,3);
    now.access.owner=true;
    live.deed(action,2);
    now.room='another';
    live.deed(action,3);
    now.room='test';
    now.access.allowed=false;
    live.deed(action,3);
    now.access.allowed=true;
    assert.deepEqual(sent,[]);
    live.deed(action,3);
    assert.deepEqual(sent,[{type:'broadcast',event:'m',payload:{...action,s:key}}]);
  }finally{live.dispose()}
});
