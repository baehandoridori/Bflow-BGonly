import test, {type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {parseOfficeDeed} from '../src/shared/officeDeed.ts';

const bundle=await build({entryPoints:['src/features/office/render/BaePlay.ts'],format:'esm',platform:'node',bundle:true,write:false});
const {BaePlay}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const props=[{kind:'treadmill',x:5,z:9,id:'run',rot:0},{kind:'benchpress',x:1,z:3,id:'press',rot:0}];
const gym=(p:string|null,t?:number)=>({v:1,k:'e',a:'gym',p,...(t===undefined?{}:{t})});

function install(t:TestContext,key:string,value:unknown){
  const prev=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{configurable:true,value});
  t.after(()=>{if(prev)Object.defineProperty(globalThis,key,prev);else Reflect.deleteProperty(globalThis,key)});
}
function room(t:TestContext){
  let now=1000;
  t.mock.method(performance,'now',()=>now);
  t.mock.method(Date,'now',()=>1700000000000+now);
  install(t,'document',{createElement:()=>({setAttribute(){},remove(){}})});
  const people=['a','b','c','d'].map(u=>({u,x:5.5,z:10,moving:false,goal:null,path:[],seated:false}));
  const clients=people.map(w=>{
    const notes:string[]=[], sent:ReturnType<typeof gym>[]=[];
    const lab=new BaePlay({append(){},dispatchEvent(){}},w.u,()=>{},(s:string)=>notes.push(s),(msg:ReturnType<typeof gym>)=>sent.push(msg),()=>true);
    lab.setProps(props);
    t.after(()=>lab.dispose());
    return {lab,w,notes,sent,enter:()=>lab.interact(w)};
  });
  /** 시계를 옮기고 화면마다 한 장. awake 에 든 화면만 그린다(절전으로 멈춘 PC 는 빼고 — 없으면 모두). */
  function tick(ms:number,online=people,awake=clients){
    now+=ms;
    for(const {lab,w} of awake)lab.frame(w,online,false,false);
  }
  tick(0);
  return {clients,tick,people};
}

test('운동 기구 신호는 시작·종료에 같은 시각을 전달하고 이전 버전 신호도 받는다',()=>{
  for(const p of ['run',null]){
    for(const stamp of [undefined,1700000000000])assert.deepEqual(parseOfficeDeed({...gym(p,stamp),unknown:1}),gym(p,stamp));
    for(const stamp of [0,-1,.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,'1',null])assert.equal(parseOfficeDeed({...gym(p),t:stamp}),null);
  }
});

test('같은 기구는 F와 클릭 모두 막고 다른 기구는 함께 쓸 수 있다',t=>{
  const {clients:[a,b,c],tick}=room(t);
  a.enter();
  b.lab.hear('a',a.sent[0]);
  // 남이 쓰는 기구는 F 를 잡지 않고(그 위의 사람에게 인사가 된다) 할 일이 없을 때 'OO 사용 중'만 알린다.
  assert.deepEqual(b.lab.reach(b.w),{gym:null,siren:null,busy:{id:'run',kind:'treadmill'}});
  assert.ok(b.enter());
  b.lab.visit(b.lab.nearest(b.w),()=>assert.fail('사용 중인 기구까지 걸어가지 않는다'));
  assert.equal(b.notes.filter(s=>s.includes('사용 중')).length,2);
  assert.equal(b.lab.held,false);
  assert.equal(b.sent.length,0);
  Object.assign(b.w,{x:1.5,z:4});
  Object.assign(c.w,{x:1.5,z:4});
  b.enter();
  c.lab.hear('b',b.sent[0]);
  c.enter();
  assert.match(c.notes.at(-1)!,/벤치프레스 사용 중/);
  for(let i=0;i<15;i++)tick(250);
  assert.equal(a.lab.boost,1);
  assert.equal(b.lab.strength,1);
  assert.equal(c.lab.strength,0);
  b.enter();
  c.lab.hear('b',b.sent.at(-1));
  c.enter();
  assert.equal(c.sent[0].p,'press');
});

test('걸어가는 도중에 동료가 먼저 이용한 기구에 자동으로 올라가지 않는다',t=>{
  const {clients:[a,b],tick}=room(t);
  b.lab.visit(b.lab.nearest(b.w),()=>true);
  a.enter();
  b.lab.hear('a',a.sent[0]);
  tick(20);
  assert.equal(b.lab.travel,false);
  assert.equal(b.lab.held,false);
  assert.match(b.notes.at(-1)!,/사용 중/);
});

test('같은 밀리초의 요청을 반대로 받아도 관전자와 당사자 모두 한 명만 운동한다',t=>{
  const {clients,tick}=room(t),[a,b,c,d]=clients;
  b.enter();a.enter();
  assert.equal(a.sent[0].t,b.sent[0].t);
  assert.equal(a.lab.pose('a',null),null);
  assert.equal(b.lab.pose('b',null),null);
  for(const user of [a,c]){user.lab.hear('a',a.sent[0]);user.lab.hear('b',b.sent[0])}
  for(const user of [b,d]){user.lab.hear('b',b.sent[0]);user.lab.hear('a',a.sent[0])}
  for(let i=0;i<15;i++)tick(250);
  for(const {lab} of clients){
    assert.equal(lab.pose('b',null),null);
    assert.ok(lab.pose('a',null)?.moving);
  }
  assert.equal(b.lab.held,false);
  assert.equal(b.lab.boost,0);
  assert.equal(a.lab.boost,1);
  assert.ok(a.sent.length>=3,'사용 중에 최초 요청 시각으로 점유 갱신');
  assert.equal(a.sent.at(-1)?.t,a.sent[0].t);
  assert.equal(b.sent.at(-1)?.p,null);
  assert.match(b.notes.at(-1)!,/사용 중/);
});

test('지연된 신호가 새 사용을 끝내거나 이미 끝난 운동을 되살리지 않는다',t=>{
  const {clients:[a,b],tick,people}=room(t);
  const hear=(p:string|null,stamp?:number)=>b.lab.hear('a',gym(p,stamp));
  const busy=()=>b.lab.reach(b.w).busy!==null;
  hear('run',100);hear(null,100);hear('run',100);
  assert.equal(busy(),false);
  hear('run',101);hear(null,100);
  assert.ok(busy());
  tick(10010);
  assert.equal(busy(),false);
  hear('run',102);
  tick(10,people.slice(1));
  assert.equal(busy(),false);
  hear('run');
  assert.ok(busy());
  a.w.seated=true;tick(1050);
  assert.equal(busy(),false);
  hear('run',103);
  b.lab.disconnect();
  assert.equal(busy(),false);
});

test('관련 없는 가구 변경은 운동을 유지하고 기구 이동, 사용자 변경, 오프라인은 즉시 반환한다',t=>{
  const {clients:[a,b,c],tick}=room(t);
  a.enter();tick(450);
  b.lab.hear('a',a.sent[0]);
  const next=[{...props[0]},{...props[1],x:2}];
  a.lab.setProps(next);b.lab.setProps(next);
  assert.ok(a.lab.occupied);
  assert.equal(b.lab.reach(b.w).busy?.id,'run');
  const moved=[{...props[0],x:9}];
  a.lab.setProps(moved);b.lab.setProps(moved);
  assert.equal(a.lab.held,false);
  assert.deepEqual(a.sent.at(-1),gym(null,a.sent[0].t));
  assert.equal(b.lab.pose('a',null),null);
  c.enter();c.lab.setMe('new');
  assert.equal(c.sent.at(-1)?.p,null);
  c.enter();c.lab.disconnect();
  assert.equal(c.sent.at(-1)?.p,null);
  assert.equal(c.lab.occupied,false);
});

// v1.170.0 결정 6(돌려 두기가 의도): 오래 멈췄던 장(절전 · 가려짐)에도 기구에서 내리지 않는다. 대신 새 요청 시각으로 다시 올라서므로
// 그사이 올라선 동료가 있으면 모든 화면에서 그 동료가 남는다(전에는 멈췄던 쪽이 그 장에서 내려왔다).
test('절전 중 임대가 만료되면 기존 이용자가 새로 탑승한 동료를 밀어내지 않는다 — 내려오지 않고 새 시각으로 다시 올라서 양보한다',t=>{
  const {clients:[a,b],tick,people}=room(t);
  a.enter();tick(450);
  const first=a.sent.at(-1)!;
  b.lab.hear('a',first);
  assert.equal(b.lab.reach(b.w).busy?.id,'run');
  // a 의 PC 만 11초 멈췄다: b 의 화면은 10초 못 들은 a 를 내렸고, b 가 올라섰다.
  for(let i=0;i<44;i++)tick(250,people,[b]);
  assert.ok(b.enter());
  for(let i=0;i<4;i++)tick(250,people,[b]);
  assert.equal(b.lab.exercising,true);
  const theirs=b.sent.at(-1)!;
  // a 가 깨어난 첫 장: 내려오지 않고 새 시각으로 다시 알린다(내려왔다는 소식 p:null 은 없다).
  const before=a.sent.length;
  tick(0,people,[a]);
  assert.equal(a.lab.occupied,true);
  const again=a.sent.slice(before);
  assert.equal(again.length,1);
  assert.equal(again[0].p,'run');
  assert.ok(again[0].t!>theirs.t!,'a new claim, later than the colleague who got on meanwhile');
  // 서로의 소식을 들으면 둘 다 같은 결론: b 가 남고 a 는 '사용 중'으로 내려온다.
  b.lab.hear('a',again[0]);
  a.lab.hear('b',b.sent.at(-1)!);
  assert.equal(b.lab.occupied,true);
  assert.equal(a.lab.occupied,false);
  assert.match(a.notes.at(-1)!,/러닝머신 사용 중/);
  assert.equal(a.sent.at(-1)?.p,null);
});

test('아무도 올라서지 않았으면 오래 멈췄다 깨어나도 기구 위 그대로다(결정 6)',t=>{
  const {clients:[a],tick}=room(t);
  a.enter();tick(450);tick(11000);
  assert.equal(a.lab.occupied,true);
  assert.equal(a.sent.filter(deed=>deed.p===null).length,0);
});

test('시안에서 같은 계정으로 두 탭을 열어도 한 기구의 잠금은 하나만 유지한다',async t=>{
  const {clients:[a,b]}=room(t);
  const inUse=new Set<string>();
  const locks={async request(key:string,opts:LockOptions,cb:LockGrantedCallback){
    assert.ok(opts.ifAvailable);
    await Promise.resolve();
    if(inUse.has(key))return cb(null);
    inUse.add(key);
    try{await cb({mode:'exclusive',name:key})}finally{inUse.delete(key)}
  }};
  install(t,'window',{__bflowMockOffice:true,navigator:{locks}});
  const flush=()=>new Promise<void>(resolve=>setImmediate(resolve));
  b.lab.setMe('a');
  a.enter();b.enter();
  await flush();
  assert.equal(inUse.size,1);
  assert.equal(b.lab.held,false);
  assert.match(b.notes.at(-1)!,/사용 중/);
  a.lab.disconnect();
  await flush();
  assert.equal(inUse.size,0);
  b.enter();b.lab.stop();
  await flush();
  assert.equal(inUse.size,0);
  assert.equal(b.sent.length,0);
  b.enter();await flush();
  assert.ok(b.lab.occupied);
  b.lab.dispose();await flush();
  assert.equal(inUse.size,0);
});
