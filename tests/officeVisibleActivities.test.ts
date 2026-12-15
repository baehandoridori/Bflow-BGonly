import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

async function loadPlay(){
  const out=await build({entryPoints:['src/features/office/render/BaePlay.ts'],format:'esm',platform:'node',bundle:true,write:false});
  const {BaePlay}=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].contents).toString('base64'));
  return BaePlay;
}

test('다른 공간에서 겹쳐 보이는 사이렌과 운동 기구는 클릭, 편집, F키에서 제외된다', async () => {
  const BaePlay=await loadPlay();
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  try {
    Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({setAttribute(){},remove(){}})}});
    const sent: unknown[]=[];
    let indoor=true;
    const lab=new BaePlay({append(){}},'me',()=>{},()=>{},(d:unknown)=>sent.push(d),(_x:number,z:number)=>indoor?z<11:z>=11);
    lab.setProps([{kind:'siren',x:1,z:10,id:'a',rot:0},{kind:'treadmill',x:5,z:9,id:'b',rot:0}]);
    const p={x:1.5,z:10.5,ray:{ox:1.5,oz:10.5,oy:4,dx:0,dz:0,dy:-1}};
    const t={x:5.5,z:10};
    const alarm=lab.hit(p,false);
    assert.equal(alarm?.kind,'siren');
    assert.equal(lab.hit(t,false)?.kind,'treadmill');
    indoor=false;
    assert.equal(lab.hit(p,false),undefined);
    assert.equal(lab.hit(p,true),undefined);
    assert.equal(lab.nearest({x:1.5,z:11.1}),undefined);
    assert.equal(lab.hit(t,false),undefined);
    assert.equal(lab.interact({x:5.5,z:11.1}),false);
    lab.visit(alarm,()=>true);
    assert.deepEqual(sent,[]);
    indoor=true;
    lab.visit(alarm,()=>true);
    assert.equal(sent.length,1);
    lab.dispose();
  } finally {
    if(previous)Object.defineProperty(globalThis,'document',previous);
    else Reflect.deleteProperty(globalThis,'document');
  }
});

test('장외 던지기: 먼저 떨어진 사람의 복귀 여부와 무관하게 다음 사람의 궤적과 복귀를 따로 처리한다', async t => {
  const BaePlay=await loadPlay(), previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  let now=1000;
  t.mock.method(performance,'now',()=>now);
  try {
    Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({setAttribute(){},remove(){}})}});
    const sent:unknown[]=[];
    const people=['one','two','watch'].map((u,i)=>({u,x:i*4,z:13}));
    const clients=people.map(p=>new BaePlay({append(){},dispatchEvent(){}},p.u,()=>{},()=>{},(d:unknown)=>sent.push(d),()=>true));
    const [one,two,watch]=clients;
    const tick=(time:number)=>{now=time;clients.forEach((lab,i)=>lab.frame(people[i],people,false,false))};
    tick(1000);
    clients.forEach(lab=>assert.ok(lab.launch('one',0,13,0,1,1)));
    tick(4300);
    assert.equal(one.away,true);
    // 관전자 한 명에게만 복귀가 먼저 보인다.
    watch.hear('one',{v:1,k:'e',a:'back'});
    clients.forEach(lab=>assert.ok(lab.launch('two',4,13,0,1,1)));
    tick(4600);
    assert.equal(one.track().target,'one');
    assert.equal(one.away,true);
    assert.equal(two.track().target,'two');
    assert.equal(watch.flight.target,'two');
    assert.ok(one.pose('one',null).lift<0);
    assert.equal(watch.pose('one',null),null);
    const flight=two.pose('two',null);
    assert.ok(flight.lift>0);
    for(const lab of clients)assert.deepEqual(lab.pose('two',null),flight);
    one.returnToRoom();
    two.hear('one',{v:1,k:'e',a:'back'});
    for(const lab of clients){
      assert.equal(lab.airborne('one'),false);
      assert.equal(lab.airborne('two'),true);
      assert.equal(lab.flight.target,'two');
    }
    tick(8500);
    assert.equal(watch.flight,null);
    assert.equal(one.flight,null);
    assert.equal(two.away,true);
    two.returnToRoom();
    assert.equal(two.flight,null);
    assert.deepEqual(sent,[{v:1,k:'e',a:'back'},{v:1,k:'e',a:'back'}]);
    clients.forEach(lab=>lab.dispose());
  } finally {
    if(previous)Object.defineProperty(globalThis,'document',previous);
    else Reflect.deleteProperty(globalThis,'document');
  }
});
