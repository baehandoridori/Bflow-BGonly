import test from 'node:test';
import assert from 'node:assert/strict';
import { runOfficeStage, type OfficeStageRun } from './helpers/officeStageHarness.ts';
import {speechPlacement} from '../src/features/office/club/speechPlacement.ts';
import { officeBoardLabels, officeStackMemory, officeStackSpeeches, type OfficePeople } from '../src/features/office/render/officePeople.ts';

test('6명이 한 탁자에 모이면 위쪽 이름표부터 두 줄씩 양쪽으로 벌려서 얼굴을 비킨다', () => {
  const labels = [[417,270],[486,270],[381,321],[524,321],[417,372],[488,372]]
    .map(([x,y])=>({x,y,w:96,h:38,face:40}));
  const faces = labels.map(({x,y,face})=>({x,y:y+face,w:face,h:face}));
  const result = officeBoardLabels(labels,768);
  for (const label of result) {
    const touches = (other:typeof label)=>Math.abs(label.x-other.x)<(label.w+other.w)/2 &&
      label.y>other.y-other.h && label.y-label.h<other.y;
    assert.ok(!faces.some(touches));
    assert.ok(!result.some(b=>b!==label && touches(b)));
  }
});

test('게임판을 돌리거나 확대해도 상대 옆 말풍선과 꼬리가 시점 버튼과 화면 경계를 비킨다', () => {
  const table = {width:700,height:360}, bubble = {width:240,height:38};
  const at = (x:number,y:number)=>speechPlacement(table,bubble,{x,y,half:15},48,60);
  assert.deepEqual(at(350,72),{x:375,y:53,tail:'left'});
  assert.deepEqual(at(530,72),{x:265,y:53,tail:'right'});
  assert.deepEqual(at(-200,-300),{x:8,y:48,tail:'left'});
  assert.deepEqual(at(1300,550),{x:400,y:314,tail:'right'});
});

const cast = (run: OfficeStageRun) => (run.stage as unknown as {people: OfficePeople}).people;
const names = (run: OfficeStageRun) => run.texts('office-person-name').filter(t => t.shown);
const seated = {v:1, x:3, z:6.5, k:'c', d:'U', p:'p-14'} as const;
const standing = {v:1, x:6, z:8, k:'s', d:'U'} as const;
const start = () => runOfficeStage({
  myId:'u1', userName:'한솔',
  members:[{id:'u2', name:'동료', desk:null, avatar:null, title:{text:'기사', tone:2}}]
});

test('보드게임을 기다리거나 시작할 때 내 이름과 동료 칭호를 표시하고, 대화는 상태보다 위에 놓인다', async () => {
  const run = await start();
  try {
    const people = cast(run);
    run.page.letters = {w: 9, h: 35};
    run.stage.applyLive({t:'here',people:[{u:'u2',s:'remote01',at:seated}]});
    run.frames(3);
    assert.deepEqual(names(run).map(n=>n.text),['기사동료']);
    const waiting = new Map([['u1','오목 대기 중'],['u2','오목 대기 중']]);
    people.setBoardPlayers(waiting,'한솔');
    people.layTags(0);
    assert.deepEqual(names(run).map(n=>n.text).sort(),['오목 대기 중기사동료','오목 대기 중한솔'].sort());
    const get = () => names(run).find(n=>n.text.endsWith('동료'))!;
    people.setBoardPlayers(new Map([['u1','체스 플레이 중'],['u2','체스 플레이 중']]),'한솔');
    people.layTags(0);
    assert.equal(get().text,'체스 플레이 중기사동료');
    const still = get().at;
    run.stage.sayOf('u2','둘 준비됐어요');
    run.frames(2);
    const bottom = (at:string) => Number(/, (-?\d+)px/.exec(at)![1]);
    const chat = run.texts('office-person-say').find(t=>t.shown)!;
    assert.equal(chat.text,'둘 준비됐어요');
    assert.equal(still,get().at);
    assert.ok(bottom(chat.at)<=bottom(still)-35-4);
    people.setBoardPlayers(new Map());
    people.layTags(0);
    assert.deepEqual(names(run).map(n=>n.text),['기사동료']);
    run.frames(400);
    assert.equal(run.asks(),false);
  } finally { run.stage.dispose(); }
});

test('연습 상대는 임시로 앉아 이름만 표시하고 실제 좌석을 점유하지 않는다', async () => {
  const run = await start();
  try {
    const people = cast(run);
    const bot = {id:'bot-1',name:'연습 상대',x:6,z:8,dir:'D'} as const;
    people.setBoardPlayers(new Map([[bot.id,'치이카와사이드 플레이 중']]));
    people.setClubBots([bot]);
    people.step(1/60); people.layTags(0);
    assert.equal(people.stats().find(p=>p.id===bot.id)?.as,'seat');
    assert.deepEqual(names(run).map(n=>n.text),['치이카와사이드 플레이 중연습 상대']);
    assert.equal(people.clubOccupants().length,0);
    assert.equal(people.seatsTaken().size,0);
    assert.equal(people.walkers().length,0);
    people.setClubBots([{...bot,x:5}]);
    people.step(1/60);
    assert.equal(people.shownAt(bot.id)?.x,5);
    people.setClubBots([]);
    people.step(1/60); people.layTags(0);
    assert.equal(people.shownAt(bot.id),null);
    assert.deepEqual(names(run),[]);
  } finally { run.stage.dispose(); }
});

test('게임 테이블의 점유자는 보이는 접속 한 곳의 실제 자리만 센다', async () => {
  const run = await start();
  try {
    run.stage.applyLive({t:'here',people:[
      {u:'u2',s:'remote01',at:seated},{u:'u2',s:'remote02',at:seated},
      {u:'u1',s:'myself01',at:seated},{u:'u3',s:'unknown1',at:seated},
    ]});
    run.frames(2);
    assert.deepEqual(cast(run).clubOccupants(),[{id:'u2',seat:'p-14'}]);
    run.stage.applyLive({t:'move',s:'remote01',move:standing});
    run.frames(2);
    assert.deepEqual(cast(run).clubOccupants(),[]);
  } finally { run.stage.dispose(); }
});

test('화면 밖 대화는 네 방향에 맞춰 캐릭터를 가리키고 같은 방향에서 겹치지 않는다',async()=>{
  const {officeEdgeSpeech}=await import('../src/features/office/render/officeEdgeSpeech.ts');
  const outside=(x:number,y:number)=>officeEdgeSpeech(820,560,{x,y},144,50,[]);
  assert.equal(outside(410,-100).side,'top');
  assert.equal(outside(410,720).side,'bottom');
  assert.equal(outside(-50,240).side,'left');
  const first=outside(930,280);
  assert.equal(first.side,'right');
  const second=officeEdgeSpeech(820,560,{x:930,y:285},144,50,[first]);
  assert.ok(Math.abs(first.y-second.y)>=50);
  for(const box of [first,second])assert.ok(box.x+72<820&&box.y<560&&box.y>50);
});

test('대화 세 줄은 한 개의 닫힌 곡선으로 그리고 이름은 첫 줄 왼쪽 위에 둔다',async()=>{
  const {speechCloud}=await import('../src/features/office/render/speechCloud.ts');
  for(const tail of ['top','bottom','left','right','none'] as const){
    const rows=[{w:85,h:44},{w:180,h:23},{w:92,h:38}];
    const cloud=speechCloud(rows,tail);
    assert.equal(cloud.w,180);
    assert.equal(cloud.h,113);
    assert.match(cloud.d,/^M [^MZ]+ Z$/);
    assert.doesNotMatch(cloud.d,/NaN|Infinity/);
    assert.ok(cloud.label>=4&&cloud.label<cloud.w/4);
    assert.notEqual(cloud.d,speechCloud(rows.slice(1),tail).d);
  }
});

test('걸어 다니며 겹치는 표시는 한 점 차이로 위아래가 뒤바뀌지 않고, 올라간 것은 넉넉히 비켜야 내려온다(v1.175.0)',()=>{
  const memory=officeStackMemory();
  const lay=(ay:number,by:number,bx=40)=>officeStackSpeeches([{id:'a',x:0,y:ay,w:100,h:24},{id:'b',x:bx,y:by,w:100,h:24}],[],memory);
  assert.deepEqual(lay(101,100),[101,101-24-2].map((v,i)=>i?lay(101,100)[1]:v),'a 가 아래');
  const up=lay(101,100)[1];
  assert.ok(up<=101-24);
  for(const by of [102,99,108,100,115])assert.ok(lay(101,by)[0]===101&&lay(101,by)[1]===up,`${by}: 순서가 그대로다`);
  assert.equal(lay(101,130)[1],130,'뚜렷하게 앞서면 바꾼다');
  // 옆으로 스칠 때: 겹침이 막 풀린 자리에서 오르내리지 않는다.
  const side=officeStackMemory(), at=(bx:number)=>officeStackSpeeches([{id:'a',x:0,y:101,w:100,h:24},{id:'b',x:bx,y:100,w:100,h:24}],[],side)[1];
  const lifted=at(95);assert.ok(lifted<100);
  assert.equal(at(103),lifted);assert.equal(at(97),lifted);assert.equal(at(116),100);assert.equal(at(103),100,'내려온 뒤에는 정말 겹칠 때만 올라간다');
  // 기억을 주지 않으면 예전 그대로다.
  assert.equal(officeStackSpeeches([{x:0,y:101,w:100,h:24},{x:103,y:100,w:100,h:24}])[1],100);
});

test('이름표와 말풍선은 무대 위에 떠 있는 단추 줄 밑에 깔리지 않고, 새 자리로는 미끄러진다(v1.175.0)',async()=>{
  const run=await start();
  try{
    const people=cast(run) as unknown as {options:{covers?:()=>object[]};setBoardPlayers:OfficePeople['setBoardPlayers'];layTags:OfficePeople['layTags']};
    run.page.letters={w:9,h:35};
    run.stage.applyLive({t:'here',people:[{u:'u2',s:'remote01',at:standing}]});
    run.frames(3);
    run.stage.sayOf('u2','여기예요');
    run.frames(3);
    const say=()=>run.texts('office-person-say').find(t=>t.shown)!.at,read=(at:string)=>/translate\((-?\d+)px, (-?\d+)px/.exec(at)!.slice(1).map(Number);
    const [,y]=read(say());
    people.options.covers=()=>[{left:0,right:5000,top:y-20,bottom:y+6}];
    people.layTags(.51);people.layTags(.016);
    const [,mid]=read(say());
    for(let i=0;i<60;i++)people.layTags(.016);
    const [,low]=read(say());
    assert.ok(low-35>=y+6,`떠 있는 것 밑이다 ${low}`);
    assert.ok(mid>=y&&mid<=low,'한 번에 튀지 않고 옮겨 간다');
    people.options.covers=()=>[];
    people.layTags(.51);
    for(let i=0;i<60;i++)people.layTags(.016);
    assert.equal(read(say())[1],y,'치우면 제자리로');
  }finally{run.stage.dispose()}
});
