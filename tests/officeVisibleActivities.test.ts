import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Group,PerspectiveCamera} from 'three';
import {FreezeIce} from '../src/features/office/club/freezeIce.ts';

async function loadPlay(){
  const out=await build({entryPoints:['src/features/office/render/BaePlay.ts'],format:'esm',platform:'node',bundle:true,write:false});
  const {BaePlay}=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].contents).toString('base64'));
  return BaePlay;
}

test('러닝머신 1~4단계: 운동 시간, 속도 잔여량과 모든 단계의 발 불꽃·잔상이 화면에 표시된다', async t=>{
  const BaePlay=await loadPlay(), previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  let now=1000;
  t.mock.method(performance,'now',()=>now);
  const strokes:string[]=[], heights:number[]=[];
  const ctx={fillStyle:'',clearRect(){},fillRect(){strokes.push(this.fillStyle)},
    createImageData:(w:number,h:number)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){},
    drawImage(_c:unknown,_x:number,_y:number,_w:number,h:number){heights.push(h)}};
  const camera=new PerspectiveCamera(45,1,.1,80);
  camera.position.set(5.5,6,11);camera.lookAt(5.5,0,10);camera.updateMatrixWorld();
  try {
    Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({setAttribute(){},remove(){},getContext:()=>ctx})}});
    for(const tier of [1,2,3,4]){
      let hud;
      const host={append(){},dispatchEvent(e:CustomEvent){hud=e.detail}};
      const w={x:5.5,z:10,moving:false}, pixels={w:2,h:3,data:new Uint8ClampedArray(24)};
      const lab=new BaePlay(host,'me',()=>{},()=>{},()=>{},()=>true);
      const step=(ms:number,reduced=false)=>{now+=ms;lab.frame(w,[{...w,u:'me'}],reduced,false)};
      const draw=()=>lab.draw(camera,{width:600,height:600},w,false,pixels);
      lab.setProps([{kind:'treadmill',x:5,z:9,id:'b',rot:0},{kind:'benchpress',x:1,z:3,id:'p',rot:0}]);
      assert.ok(lab.interact(w));
      for(let i=0;i<tier*12+1;i++)step(250);
      assert.equal(hud.elapsed,tier*3);
      assert.equal(hud.run.tier,tier);
      assert.equal(hud.run.duration,tier*6);
      assert.ok(hud.progress>0);
      lab.stop();w.moving=true;
      for(let i=0;i<4;i++){step(50);w.x+=.28}
      strokes.length=0;heights.length=0;draw();
      assert.ok(strokes.includes('#fff'));
      assert.ok(heights.some(h=>h>100),'위에서 보는 시점도 잔상은 실제 인물 크기를 따른다');
      assert.ok(hud.run.seconds<hud.run.duration);
      assert.equal(hud.elapsed,0);
      strokes.length=0;step(50,true);draw();
      assert.ok(strokes.includes('#fff'),'움직임 최소에서도 발의 표식은 남는다');
      Object.assign(w,{x:1.5,z:4,moving:false});
      const runLeft=hud.run.seconds;
      assert.ok(lab.interact(w));
      for(let i=0;i<13;i++)step(250);
      assert.equal(hud.run.seconds,runLeft,'벤치프레스 중에는 속도 효과가 줄지 않는다');
      assert.equal(hud.power.seconds,6);
      assert.equal(hud.power.tier,1);
      lab.stop();
      Object.assign(w,{x:5.5,z:10});
      assert.ok(lab.interact(w));
      for(let i=0;i<13;i++)step(250);
      assert.equal(hud.power.seconds,6,'러닝머신 중에는 힘 효과도 유지된다');
      assert.equal(hud.run.seconds,runLeft+6);
      lab.stop();step(250);
      assert.ok(hud.power.seconds<6 && hud.run.seconds<runLeft+6,'내려오면 두 효과 모두 흐른다');
      lab.dispose();

      const peer=new BaePlay(host,'watch',()=>{},()=>{},()=>{},()=>true);
      peer.setProps([{kind:'treadmill',x:5,z:9,id:'b',rot:0}]);
      const remote={...w,u:'runner',boost:tier,moving:true};
      const renderPeer=()=>{
        strokes.length=0;heights.length=0;
        peer.draw(camera,{width:600,height:600},w,false,pixels,(id:string)=>id==='runner'?pixels:undefined);
      };
      for(let i=0;i<6;i++){now+=50;remote.x+=.28;peer.frame(w,[remote],false,false)}
      renderPeer();
      assert.ok(strokes.includes('#fff')&&heights.length>0,'보는 사람은 운동하지 않아도 동료의 불꽃과 잔상이 보인다');
      now+=400;peer.frame(w,[],false,false);renderPeer();
      assert.equal(strokes.length+heights.length,0);
      Object.assign(remote,{x:5.5,boost:0,moving:false});
      peer.frame(w,[remote],false,false);
      peer.hear('runner',{v:1,k:'e',a:'gym',p:'b',t:10,b:tier});
      renderPeer();
      assert.ok(strokes.includes(tier===4?'#ff5d7a':tier===3?'#3476e8':'#eb491f'),'기구에 있는 동료도 단계별 불꽃');
      peer.dispose();
    }
  } finally {
    if(previous)Object.defineProperty(globalThis,'document',previous);
    else Reflect.deleteProperty(globalThis,'document');
  }
});

test('얼음 결정은 한 판 동안 형상을 공유하며 던질 때 위치와 회전이 따로 바뀐다',()=>{
  const ice=new FreezeIce(),scene=new Group();
  ice.show(scene,1,true,5,6,0,0,true);
  ice.show(scene,2,true,9,8,1.25,.32,true);
  const [first,second]=scene.children;
  assert.equal(first.children[0].geometry,second.children[0].geometry);
  assert.equal(first.children[0].geometry.getAttribute('color').itemSize,4);
  assert.ok(first.children[0].geometry.getAttribute('position').count>100);
  assert.ok(second.position.y>first.position.y);
  assert.equal(second.rotation.z,.32);
  ice.show(scene,1,false,5,6,0,0);
  assert.equal(first.visible,false);
  assert.equal(second.visible,true);
  ice.dispose();
  assert.equal(scene.children.length,0);
});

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
    assert.equal(watch.track(),null,'다른 사람의 낙하는 관전자 카메라를 옮기지 않는다');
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
    assert.equal(one.track(),null,'본인이 복귀하면 다른 사람을 대신 따라가지 않는다');
    tick(8500);
    assert.equal(watch.track(),null,'다른 사람이 복귀를 기다리는 동안에도 카메라는 자유롭다');
    // 떨어진 뒤에도 남의 화면에서 'two' 는 돌아올 때까지 거리에 누워 있다 — 그 사람의 화면과 같다(play-02: 전에는 떨어진 뒤 3.96초에 지워
    // 남의 화면에서만 테라스에 다시 서 있었다). 끝은 그 사람의 'back' · 다음 움직임 · 떠남(tests/officeAuditPlayLab.test.ts).
    for(const lab of [one,watch]){
      assert.equal(lab.flight.target,'two');
      assert.equal(lab.airborne('two'),true);
      assert.equal(lab.pose('two',null).streetFall,true);
    }
    assert.equal(two.away,true);
    two.returnToRoom();
    assert.equal(two.flight,null);
    for(const lab of [one,watch])lab.hear('two',{v:1,k:'e',a:'back'});
    for(const lab of clients)assert.equal(lab.flight,null);
    assert.deepEqual(sent,[{v:1,k:'e',a:'back'},{v:1,k:'e',a:'back'}]);
    clients.forEach(lab=>lab.dispose());
  } finally {
    if(previous)Object.defineProperty(globalThis,'document',previous);
    else Reflect.deleteProperty(globalThis,'document');
  }
});
