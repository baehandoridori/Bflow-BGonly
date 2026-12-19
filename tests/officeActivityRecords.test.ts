import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { build } from 'esbuild';
import { DEFAULT_OFFICE_LAYOUT } from '../src/shared/officeLayout.ts';
import type { OfficeLiveDeed } from '../src/shared/officeDeed.ts';
import { recordActivity, recordDeskActivity } from '../src/features/office/domain/activityRecords.ts';
import { buildOfficeGrid } from '../src/features/office/domain/officeGrid.ts';
import { OfficePlay } from '../src/features/office/domain/officePlay.ts';
import type { OfficePlayPerson } from '../src/features/office/domain/officePlayTypes.ts';
import { runOfficeStage } from './helpers/officeStageHarness.ts';

type Activity = { userId: string; key: string; amount: number };
function install(t: TestContext, key: string, value: unknown) {
  const old = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, value });
  t.after(() => { if (old) Object.defineProperty(globalThis, key, old); else Reflect.deleteProperty(globalThis, key); });
}
function capture() {
  const events: Activity[] = [];
  const bus = new EventTarget();
  bus.addEventListener('baeside:activity', e => events.push((e as CustomEvent<Activity>).detail));
  return { events, dispatchEvent: bus.dispatchEvent.bind(bus) };
}

test('쪽지·낙서는 다른 사람의 책상에 실제로 저장한 때만 사용자·항목·수량을 알린다', t => {
  assert.doesNotThrow(() => recordActivity('me', 'smoke'));
  const bus = capture();
  install(t, 'window', bus);
  recordActivity('', 'smoke');
  recordActivity('me', 'fart', NaN);
  recordActivity('me', 'fart', -1);
  for (const key of ['graffiti', 'note'] as const) {
    recordDeskActivity('me', 'me', key, '');
    recordDeskActivity('me', 'other', key, '저장 실패');
    recordDeskActivity('me', 'other', key, '');
  }
  assert.deepEqual(bus.events, ['graffiti', 'note'].map(key => ({ userId:'me', key, amount:1 })));
});

test('내가 불붙일 때와 방구 성공만 기록하고 의자 끌기·취소는 빼고 밀기만 센다', async t => {
  const run = await runOfficeStage({
    myId:'me', plays:true, terracePreview:true, onDeed() {},
    members:['me','working'].map(id => ({id, name:id, avatar:null, desk:null})),
  }, { ...DEFAULT_OFFICE_LAYOUT, props:[{id:'p-1', kind:'chair', x:3, z:4, rot:0, seat:{ owner:'working' }}] });
  t.after(() => run.stage.dispose());
  const bus = capture();
  Object.assign(run.glass, { dispatchEvent:bus.dispatchEvent });
  run.dev.place(4.5, 4.5, 'R');
  run.stage.applyLive({t:'online', ids:['working']});
  run.frames(6);
  const press = (code:string) => { run.key('keydown',{code}); run.key('keyup',{code}); run.frames(1); };
  press('KeyF'); press('Escape'); press('KeyF');
  assert.equal(bus.events.length, 0);
  press('KeyF');
  assert.ok(run.stage.smoke());
  assert.ok(run.stage.smoke());
  assert.equal(run.stage.smoke(), false);
  assert.ok(run.stage.fart());
  assert.equal(run.stage.fart(), false);
  run.stage.applyLive({ t:'deed', u:'working', deed:{v:1,k:'e',a:'alarm'} });
  assert.deepEqual(bus.events, ['chair', 'smoke', 'fart'].map(key=>({ userId:'me', key, amount:1 })));
});

function throwRoom(out=false, dummy=false) {
  const grid = buildOfficeGrid({ rooms:[{id:'r', name:'홀', rects:[{x:0,z:0,w:30,d:20}], floor:'#8a6f5a', wall:'#cfc8ba'}], wallItems:[] }, []);
  const people: OfficePlayPerson[] = [5,6,9].map((x,i)=>({
    u:['a','b','c'][i], x, z:10, dir:'D', walkT:0, moving:false, seated:false, plays:true, ...(dummy && i===1 ? {dummy:true as const} : {}),
  }));
  const queue: {from:string; deed:OfficeLiveDeed}[] = [], stats:string[] = [];
  const players = people.map(({u}) => new OfficePlay({
    world:{me:()=>u, people:()=>people, grid:()=>grid, free:()=>true},
    send:deed=>queue.push({from:u,deed}), say(){}, note(){}, place(){}, tell(){},
    flyOut:()=>out, onActivity:key=>stats.push(u+' '+key),
  }));
  function pass() {
    while (queue.length) {
      const {from,deed} = queue.shift()!;
      for (const player of players) {
        player.hear(from,deed);
        if (deed.k==='t') player.hear(from,deed);
      }
    }
  }
  const [a] = players;
  assert.ok(a.ask('lift','b'));
  pass();
  assert.ok(a.throwTo(1,0));
  assert.equal(a.throwTo(1,0),false);
  pass();
  return {stats, players, settle:()=>{for (let n=0;n<240;n++)for(const player of players)player.step(1/60,false);}};
}

test('실제 두 참가자에게만 한 차례씩 던지기와 던져짐을 기록하며 장외는 부분 집계한다', () => {
  const ordinary=throwRoom();
  ordinary.settle();
  assert.deepEqual(ordinary.stats, ['a throw','b thrown']);
  const outside=throwRoom(true);
  outside.settle();
  assert.deepEqual(outside.stats, ['a throw','a out','b thrown']);
  for(const out of [false,true]){
    const practice=throwRoom(out,true);
    practice.settle();
    assert.deepEqual(practice.stats, []);
  }
  const canceled=throwRoom();
  canceled.players[0].hear('b',{v:1,k:'l',to:'a'});
  canceled.settle();
  assert.ok(!canceled.stats.includes('a throw'));
});

// 가려진 동안도 운동 시간이다(v1.170.0 결정 6 — 돌려 두기가 의도): 숨긴 5초와 돌아온 첫 장(0.25초)이 내려올 때 더해진다(5.25).
test('운동은 확정된 시간을 모아 전송하고 화면 숨김·기구 변경·종료 때 잔여 시간을 한 번만 더한다', async t=>{
  const bundle=await build({entryPoints:['src/features/office/render/BaePlay.ts'],format:'esm',platform:'node',bundle:true,write:false});
  const {BaePlay}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
  let clock=1000;
  t.mock.method(performance,'now',()=>clock);
  const bus=capture();
  install(t,'window',bus);
  install(t,'document',{createElement:()=>({setAttribute(){},remove(){}})});
  const w={u:'me',x:5.5,z:10,moving:false,goal:null,path:[],seated:false};
  const lab=new BaePlay({append(){},dispatchEvent(){}},w.u,()=>{},()=>{},()=>{},()=>true);
  lab.setProps([{kind:'treadmill',x:5,z:9,id:'run',rot:0},{kind:'benchpress',x:1,z:3,id:'press',rot:0}]);
  const tick=(n:number)=>{for(let i=0;i<n;i++){clock+=250;lab.frame(w,[w],false,false);}};
  tick(1);
  lab.interact(w);
  tick(119);
  assert.equal(bus.events.length,0);
  tick(5);
  lab.pauseExercise(); clock+=5000; tick(1); lab.stop(); lab.stop();
  Object.assign(w,{x:1.5,z:4});
  lab.interact(w);
  tick(3);
  lab.ring(); lab.hear('other',{v:1,k:'e',a:'alarm'});
  lab.dispose();
  assert.deepEqual(bus.events, [
    {userId:'me',key:'runSec',amount:30}, {userId:'me',key:'runSec',amount:1}, {userId:'me',key:'runSec',amount:5.25},
    {userId:'me',key:'alarm',amount:1}, {userId:'me',key:'liftSec',amount:0.75},
  ]);
});
